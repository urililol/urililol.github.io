/**
 * UniNotas — Pure Recursive Academic Calculation Engine
 * Handles unlimited nesting depth (weighted or simple average), bonus items,
 * MAX recoveries, cross-node lift rules, compensation quotas, GPA, and exact
 * required-final-exam solving.
 */
(function (global) {
  'use strict';

  const MAX_TREE_DEPTH = 10;

  function isNum(v) {
    return typeof v === 'number' && !isNaN(v) && isFinite(v);
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  /**
   * Collect all leaf nodes in a subject's item tree (with breadcrumb path).
   */
  function collectLeaves(items, path, depth) {
    const out = [];
    const d = depth || 0;
    if (!Array.isArray(items) || d > MAX_TREE_DEPTH) return out;
    const prefix = path || [];
    for (let i = 0; i < items.length; i++) {
      const n = items[i];
      if (!n || typeof n !== 'object') continue;
      const nextPath = prefix.concat([n.name]);
      if (n.children && n.children.length > 0 && d < MAX_TREE_DEPTH) {
        out.push.apply(out, collectLeaves(n.children, nextPath, d + 1));
      } else {
        out.push({ node: n, path: nextPath, label: nextPath.join(' › ') });
      }
    }
    return out;
  }

  /**
   * Collect all nodes (groups + leaves) flat list for dropdown selectors (e.g. liftRule source).
   */
  function collectAllNodes(items, path, depth) {
    const out = [];
    const d = depth || 0;
    if (!Array.isArray(items) || d > MAX_TREE_DEPTH) return out;
    const prefix = path || [];
    for (let i = 0; i < items.length; i++) {
      const n = items[i];
      if (!n || typeof n !== 'object') continue;
      const nextPath = prefix.concat([n.name]);
      out.push({ node: n, label: nextPath.join(' › ') });
      if (n.children && n.children.length > 0 && d < MAX_TREE_DEPTH) {
        out.push.apply(out, collectAllNodes(n.children, nextPath, d + 1));
      }
    }
    return out;
  }

  /**
   * Find a node and its parent container array by id.
   */
  function findNodeRef(items, targetId, parentNode, depth) {
    const d = depth || 0;
    if (!Array.isArray(items) || d > MAX_TREE_DEPTH) return null;
    for (let i = 0; i < items.length; i++) {
      const n = items[i];
      if (!n || typeof n !== 'object') continue;
      if (n.id === targetId) {
        return { node: n, list: items, index: i, parent: parentNode || null };
      }
      if (n.children && n.children.length > 0 && d < MAX_TREE_DEPTH) {
        const found = findNodeRef(n.children, targetId, n, d + 1);
        if (found) return found;
      }
    }
    return null;
  }

  /**
   * Recursive 2-pass subject evaluation.
   * overrides: optional map { [nodeId]: number | null } used for solver & What-If simulator.
   */
  function evaluateSubject(subject, overrides) {
    const ov = overrides || {};
    const rawValues = {};
    const nodeMeta = {};

    function evalLeafRaw(n) {
      const baseScore = Object.prototype.hasOwnProperty.call(ov, n.id) ? ov[n.id] : n.score;
      const recKey = n.id + '__recu';
      const rawRec = Object.prototype.hasOwnProperty.call(ov, recKey) ? ov[recKey] : n.recoveryScore;
      const recScore = n.hasRecovery && isNum(rawRec) ? rawRec : null;
      if (!isNum(baseScore) && !isNum(recScore)) return null;
      if (isNum(baseScore) && isNum(recScore)) return Math.max(baseScore, recScore);
      return isNum(baseScore) ? baseScore : recScore;
    }

    function evalContainer(children, mode, averageEmptyAsZero, passMap, isSecondPass, depth) {
      const d = depth || 0;
      let regularWeightSum = 0;
      let bonusWeightSum = 0;
      let gradedCount = 0;
      let totalRegularCount = 0;
      let weightedAccum = 0;
      let avgSum = 0;
      let avgDenom = 0;
      let hasAnyGraded = false;
      let allRegularDefinitive = true;
      let anyChildExpected = false;
      let missingRegularCount = 0;

      if (!Array.isArray(children) || d > MAX_TREE_DEPTH) {
        return { score: null, regularWeightSum: 0, bonusWeightSum: 0, gradedCount: 0, totalRegularCount: 0, hasAnyGraded: false, isDefinitive: false, hasExpected: false, missingRegularCount: 0 };
      }

      for (let i = 0; i < children.length; i++) {
        const child = children[i];
        if (!child || typeof child !== 'object') continue;
        const childScore = evalNode(child, passMap, isSecondPass, d);
        const w = isNum(child.weight) ? child.weight : 0;

        if (isSecondPass && nodeMeta[child.id]) {
          if (nodeMeta[child.id].isExpected || nodeMeta[child.id].hasExpected) {
            anyChildExpected = true;
          }
        }

        if (child.isBonus) {
          bonusWeightSum += w;
          if (isNum(childScore)) {
            const contrib = (childScore * w) / 100;
            weightedAccum += contrib;
            if (isSecondPass && nodeMeta[child.id]) {
              nodeMeta[child.id].contribution = contrib;
            }
          } else if (isSecondPass && nodeMeta[child.id]) {
            nodeMeta[child.id].contribution = 0;
          }
          continue;
        }

        totalRegularCount++;
        regularWeightSum += w;

        if (isSecondPass && nodeMeta[child.id]) {
          if (!nodeMeta[child.id].isDefinitive) {
            allRegularDefinitive = false;
          }
          if (!isNum(childScore)) {
            missingRegularCount++;
          }
        }

        if (mode === 'average') {
          if (isNum(childScore)) {
            avgSum += childScore;
            avgDenom++;
            gradedCount++;
            hasAnyGraded = true;
          } else if (averageEmptyAsZero) {
            avgDenom++;
          }
        } else {
          if (isNum(childScore)) {
            const contrib = (childScore * w) / 100;
            weightedAccum += contrib;
            gradedCount++;
            hasAnyGraded = true;
            if (isSecondPass && nodeMeta[child.id]) {
              nodeMeta[child.id].contribution = contrib;
            }
          } else if (isSecondPass && nodeMeta[child.id]) {
            nodeMeta[child.id].contribution = 0;
          }
        }
      }

      const containerDefinitive = totalRegularCount > 0 && allRegularDefinitive && !anyChildExpected;

      if (mode === 'average') {
        const finalAvg = avgDenom > 0 ? (avgSum / avgDenom) + weightedAccum : (weightedAccum > 0 ? weightedAccum : null);
        if (isSecondPass) {
          for (let i = 0; i < children.length; i++) {
            const c = children[i];
            if (!c.isBonus && nodeMeta[c.id]) {
              const sc = nodeMeta[c.id].effectiveScore;
              nodeMeta[c.id].contribution = (isNum(sc) && avgDenom > 0) ? sc / avgDenom : 0;
            }
          }
        }
        return {
          score: finalAvg,
          regularWeightSum: regularWeightSum,
          bonusWeightSum: bonusWeightSum,
          gradedCount: gradedCount,
          totalRegularCount: totalRegularCount,
          hasAnyGraded: hasAnyGraded,
          isDefinitive: containerDefinitive,
          hasExpected: anyChildExpected,
          missingRegularCount: missingRegularCount
        };
      }

      return {
        score: hasAnyGraded || weightedAccum > 0 ? weightedAccum : null,
        regularWeightSum: regularWeightSum,
        bonusWeightSum: bonusWeightSum,
        gradedCount: gradedCount,
        totalRegularCount: totalRegularCount,
        hasAnyGraded: hasAnyGraded,
        isDefinitive: containerDefinitive,
        hasExpected: anyChildExpected,
        missingRegularCount: missingRegularCount
      };
    }

    function evalNode(n, passMap, isSecondPass, depth) {
      const d = depth || 0;
      let score = null;
      let lifted = false;
      let containerInfo = null;
      const isGroup = Boolean(n.children && n.children.length > 0 && d < MAX_TREE_DEPTH);

      if (isGroup) {
        containerInfo = evalContainer(
          n.children,
          n.calcMode || 'weighted',
          Boolean(n.averageEmptyAsZero),
          passMap,
          isSecondPass,
          d + 1
        );
        score = containerInfo.score;
      } else {
        score = evalLeafRaw(n);
      }

      const rawScore = score;

      if (isSecondPass && n.liftRule && n.liftRule.sourceNodeId && isNum(score)) {
        const srcVal = rawValues[n.liftRule.sourceNodeId];
        const triggerMin = isNum(n.liftRule.triggerMin) ? n.liftRule.triggerMin : 5;
        const liftTo = isNum(n.liftRule.liftTo) ? n.liftRule.liftTo : 5;
        if (isNum(srcVal) && srcVal >= triggerMin && score < liftTo) {
          score = liftTo;
          lifted = true;
        }
      }

      passMap[n.id] = score;

      if (isSecondPass) {
        const expKey = n.id + '__exp';
        const leafExpected = !isGroup && isNum(score) && (Object.prototype.hasOwnProperty.call(ov, expKey) ? Boolean(ov[expKey]) : Boolean(n.isExpected));
        const nodeDefinitive = isGroup
          ? Boolean(containerInfo && containerInfo.isDefinitive && isNum(score))
          : (isNum(score) && !leafExpected);

        nodeMeta[n.id] = {
          id: n.id,
          isGroup: isGroup,
          rawScore: rawScore,
          effectiveScore: score,
          lifted: lifted,
          contribution: 0,
          weightSum: containerInfo ? containerInfo.regularWeightSum : null,
          bonusWeightSum: containerInfo ? containerInfo.bonusWeightSum : null,
          gradedCount: containerInfo ? containerInfo.gradedCount : null,
          totalRegularCount: containerInfo ? containerInfo.totalRegularCount : null,
          isPending: !isNum(score),
          isExpected: leafExpected,
          hasExpected: isGroup ? Boolean(containerInfo && containerInfo.hasExpected) : leafExpected,
          isDefinitive: nodeDefinitive,
          missingRegularCount: containerInfo ? containerInfo.missingRegularCount : (!isNum(score) ? 1 : 0)
        };
      }

      return score;
    }

    // Pass 1: compute raw values so liftRules can inspect any sibling/cousin node regardless of order
    evalContainer(subject.items || [], subject.calcMode || 'weighted', Boolean(subject.averageEmptyAsZero), rawValues, false);

    // Pass 2: compute effective values with liftRules applied
    const finalMap = {};
    const rootRes = evalContainer(subject.items || [], subject.calcMode || 'weighted', Boolean(subject.averageEmptyAsZero), finalMap, true);

    const flatBonus = (subject.bonusActive && isNum(subject.bonusPoints)) ? subject.bonusPoints : 0;
    const baseGrade = isNum(rootRes.score) ? rootRes.score : 0;
    const calculatedGrade = baseGrade + flatBonus;
    const hasManualGrade = isNum(subject.manualGrade);
    const finalGrade = hasManualGrade ? subject.manualGrade : calculatedGrade;

    // Identify pending leaves AND pending recoveries (for maxPossible, solver & simulator)
    const leaves = collectLeaves(subject.items || []);
    const pendingLeaves = [];
    const pendingRecoveries = [];
    for (let i = 0; i < leaves.length; i++) {
      const l = leaves[i];
      const val = Object.prototype.hasOwnProperty.call(ov, l.node.id) ? ov[l.node.id] : l.node.score;
      const recKey = l.node.id + '__recu';
      const rawRec = Object.prototype.hasOwnProperty.call(ov, recKey) ? ov[recKey] : l.node.recoveryScore;
      const rec = l.node.hasRecovery && isNum(rawRec) ? rawRec : null;
      if (!isNum(val) && !isNum(rec)) {
        pendingLeaves.push(l);
      } else if (l.node.hasRecovery && !isNum(rawRec)) {
        pendingRecoveries.push({
          node: l.node,
          key: recKey,
          path: l.path,
          label: l.label + ' (Recu)'
        });
      }
    }

    return {
      grade: finalGrade,
      calculatedGrade: calculatedGrade,
      hasManualGrade: hasManualGrade,
      manualDelta: hasManualGrade ? (finalGrade - calculatedGrade) : 0,
      isDefinitive: hasManualGrade ? true : Boolean(rootRes.isDefinitive),
      hasExpected: Boolean(rootRes.hasExpected),
      baseGrade: baseGrade,
      flatBonus: flatBonus,
      hasAnyGraded: rootRes.hasAnyGraded,
      weightSum: rootRes.regularWeightSum,
      bonusWeightSum: rootRes.bonusWeightSum,
      nodeMeta: nodeMeta,
      leaves: leaves,
      pendingLeaves: pendingLeaves,
      pendingRecoveries: pendingRecoveries,
      hasPending: pendingLeaves.length > 0 || pendingRecoveries.length > 0
    };
  }

  /**
   * Compute the true maximum achievable grade of a subject considering:
   *  - All pending leaf evaluations AND expected (unconfirmed) leaves set to 10
   *  - All pending recovery slots (hasRecovery && recoveryScore == null) set to 10
   *  - Any automatic liftRules triggered by those exams reaching >= triggerMin
   *  - Any optional flat bonus points configured while pending/provisional
   */
  function computeMaxPossible(subject, baseOverrides) {
    const ov = Object.assign({}, baseOverrides || {});
    const evNow = evaluateSubject(subject, ov);
    if (evNow.hasManualGrade) return evNow.grade;

    // 1. Set every pending OR expected (I) leaf to 10
    for (let i = 0; i < evNow.leaves.length; i++) {
      const node = evNow.leaves[i].node;
      const val = Object.prototype.hasOwnProperty.call(ov, node.id) ? ov[node.id] : node.score;
      const expKey = node.id + '__exp';
      const isExp = Object.prototype.hasOwnProperty.call(ov, expKey) ? Boolean(ov[expKey]) : Boolean(node.isExpected);
      const recKey = node.id + '__recu';
      const rawRec = Object.prototype.hasOwnProperty.call(ov, recKey) ? ov[recKey] : node.recoveryScore;
      const hasRec = node.hasRecovery && isNum(rawRec);
      if ((!isNum(val) && !hasRec) || isExp) {
        ov[node.id] = 10;
        ov[expKey] = false;
      }
    }

    // 2. Set every pending recovery slot (hasRecovery && recoveryScore == null) to 10
    for (let i = 0; i < evNow.pendingRecoveries.length; i++) {
      ov[evNow.pendingRecoveries[i].key] = 10;
    }

    // Evaluating via evaluateSubject automatically triggers all Pass-2 liftRules from updated Pass-1 values!
    const evMax = evaluateSubject(subject, ov);
    let maxVal = Math.max(evNow.calculatedGrade, evMax.calculatedGrade);
    // If subject still has pending/unconfirmed items and has an optional flat bonus configured but not yet activated, include it in potential max
    if ((evNow.hasPending || !evNow.isDefinitive) && !subject.bonusActive && isNum(subject.bonusPoints) && subject.bonusPoints > 0) {
      maxVal += subject.bonusPoints;
    }
    return maxVal;
  }

  /**
   * Compute the minimum guaranteed grade already secured in a subject:
   *  - Keeps every DEFINITIVE leaf score (including definitive subnotes inside weighted/average subgroups)
   *  - Ignores/zeroes out every missing (pending) leaf AND every expected/unconfirmed (`I`) leaf
   *    so average subgroups reflect worst-case denominator if pending/expected subnotes score 0
   *  - Keeps definitive recoveries (MAX) and active earned flat bonus
   *  - Triggers liftRules only if the source exam is already definitively >= triggerMin
   */
  function computeMinGuaranteed(subject, baseOverrides) {
    const ov = Object.assign({}, baseOverrides || {});
    const evNow = evaluateSubject(subject, ov);
    if (evNow.hasManualGrade) return evNow.grade;

    const minOv = Object.assign({}, ov);
    for (let i = 0; i < evNow.leaves.length; i++) {
      const node = evNow.leaves[i].node;
      const val = Object.prototype.hasOwnProperty.call(ov, node.id) ? ov[node.id] : node.score;
      const expKey = node.id + '__exp';
      const isExp = Object.prototype.hasOwnProperty.call(ov, expKey) ? Boolean(ov[expKey]) : Boolean(node.isExpected);
      const recKey = node.id + '__recu';
      const rawRec = Object.prototype.hasOwnProperty.call(ov, recKey) ? ov[recKey] : node.recoveryScore;
      const hasDefRec = node.hasRecovery && isNum(rawRec);

      if (!isNum(val) || isExp) {
        minOv[node.id] = 0;
        minOv[expKey] = false;
        if (!hasDefRec && node.hasRecovery) {
          minOv[recKey] = 0;
        }
      }
    }

    const evMin = evaluateSubject(subject, minOv);
    return Math.max(0, evMin.calculatedGrade);
  }

  /**
   * Pick the primary target leaf node(s) for "Nota necesaria en el final"
   * Priority:
   *  1. Pending leaf marked isFinal (or inside a group marked isFinal)
   *  2. Any pending leaf with highest weight
   *  3. Any pending recovery slot (e.g. Parcial 1 Recu when all base exams are done)
   *  4. Fallback: already-graded final leaf
   */
  function pickPrimaryTargetLeaf(subject, evalResult) {
    const leaves = evalResult.leaves;
    const pendingRecs = evalResult.pendingRecoveries || [];
    if (!leaves.length) return null;

    // Check which nodes are marked isFinal (or descendants of isFinal)
    const finalIds = {};
    function markFinals(items, parentIsFinal) {
      for (let i = 0; i < items.length; i++) {
        const n = items[i];
        const f = Boolean(n.isFinal || parentIsFinal);
        if (f) finalIds[n.id] = true;
        if (n.children && n.children.length > 0) markFinals(n.children, f);
      }
    }
    markFinals(subject.items || [], false);

    // 1. Pending leaf inside isFinal
    const pendingFinals = evalResult.pendingLeaves.filter(function (l) { return finalIds[l.node.id]; });
    if (pendingFinals.length === 1) return { mode: 'single', leafIds: [pendingFinals[0].node.id], label: pendingFinals[0].label };
    if (pendingFinals.length > 1) return { mode: 'multi', leafIds: pendingFinals.map(function (l) { return l.node.id; }), label: 'Evaluación Final' };

    // 2. Any pending leaf (prefer highest weight)
    if (evalResult.pendingLeaves.length > 0) {
      const sorted = evalResult.pendingLeaves.slice().sort(function (a, b) {
        return (b.node.weight || 0) - (a.node.weight || 0);
      });
      return { mode: 'single', leafIds: [sorted[0].node.id], label: sorted[0].label };
    }

    // 3. Pending recovery slot (prefer highest weight)
    if (pendingRecs.length > 0) {
      const sortedRec = pendingRecs.slice().sort(function (a, b) {
        return (b.node.weight || 0) - (a.node.weight || 0);
      });
      return { mode: 'single', leafIds: [sortedRec[0].key], label: sortedRec[0].label };
    }

    // 4. Fallback: already-graded final leaf
    const gradedFinals = leaves.filter(function (l) { return finalIds[l.node.id]; });
    if (gradedFinals.length >= 1) {
      return { mode: 'single', leafIds: [gradedFinals[0].node.id], label: gradedFinals[0].label };
    }

    return { mode: 'single', leafIds: [leaves[leaves.length - 1].node.id], label: leaves[leaves.length - 1].label };
  }

  /**
   * Solve the minimum score x in [0, 10] required on leafIds to reach targetGrade.
   * Uses monotonic evaluation + binary search so arbitrary nesting, simple averages,
   * MAX recoveries, and step liftRules (e.g. Calcul II) are ALL solved accurately.
   */
  function solveRequiredScore(subject, leafIds, targetGrade, baseOverrides) {
    if (!leafIds || leafIds.length === 0) {
      const cur = evaluateSubject(subject, baseOverrides).grade;
      return {
        status: cur >= targetGrade ? 'achieved' : 'impossible',
        required: null,
        minGrade: cur,
        maxGrade: cur
      };
    }

    function gradeAt(x) {
      const ov = Object.assign({}, baseOverrides || {});
      for (let i = 0; i < leafIds.length; i++) {
        ov[leafIds[i]] = x;
      }
      return evaluateSubject(subject, ov).grade;
    }

    const g0 = gradeAt(0);
    const g10 = gradeAt(10);
    const EPS = 1e-6;

    if (g0 >= targetGrade - EPS) {
      return { status: 'achieved', required: 0, minGrade: g0, maxGrade: g10 };
    }

    if (g10 < targetGrade - EPS) {
      // Compute unconstrained linear estimate just for informative display
      const slope = (g10 - g0) / 10;
      const linearReq = slope > 1e-9 ? (targetGrade - g0) / slope : Infinity;
      return {
        status: 'impossible',
        required: linearReq,
        minGrade: g0,
        maxGrade: g10
      };
    }

    // Binary search on [0, 10] for exact threshold
    let lo = 0;
    let hi = 10;
    for (let iter = 0; iter < 54; iter++) {
      const mid = (lo + hi) / 2;
      if (gradeAt(mid) >= targetGrade - 1e-12) {
        hi = mid;
      } else {
        lo = mid;
      }
    }

    return {
      status: 'needed',
      required: clamp(hi, 0, 10),
      minGrade: g0,
      maxGrade: g10
    };
  }

  /**
   * Full academic state evaluation (replicates & extends Sheet `Global`).
   * simOverrides: optional { [subjectId]: { [nodeId]: number } } for What-If Simulator.
   */
  function evaluateAll(state, simOverrides) {
    const s = state.settings;
    const passGrade = isNum(s.passGrade) ? s.passGrade : 5.0;
    const compMinGrade = isNum(s.compMinGrade) ? s.compMinGrade : 4.0;
    const totalDegreeCredits = isNum(s.totalCredits) && s.totalCredits > 0 ? s.totalCredits : 240;
    const quarters = state.quarters || [];
    const sim = simOverrides || {};

    const quarterResults = [];
    const subjectResultMap = {};

    // First evaluate all subjects & quarters
    for (let qi = 0; qi < quarters.length; qi++) {
      const q = quarters[qi];
      const subResults = [];
      let qWeightedSum = 0;
      let qCreditsSum = 0;
      let qApprovedCredits = 0;
      let qPassedCount = 0;
      let qCompCount = 0;
      let qEnrollments = 0;

      for (let si = 0; si < q.subjects.length; si++) {
        const sub = q.subjects[si];
        const subSim = sim[sub.id] || null;
        const ev = evaluateSubject(sub, subSim);
        const grade = ev.grade;

        const isCompensableRange = grade >= compMinGrade - 1e-6 && grade < passGrade - 1e-6;
        const compInvalid = Boolean(sub.compensated && !isCompensableRange);
        const compValid = Boolean(sub.compensated && isCompensableRange);

        const isPassedDirect = grade >= passGrade - 1e-6;
        const isApproved = isPassedDirect || compValid;
        const credits = isNum(sub.credits) ? sub.credits : 0;
        const approvedCredits = isApproved ? credits : 0;

        let status = 'failed';
        if (isPassedDirect) status = 'passed';
        else if (compValid) status = 'compensated';
        else if (ev.hasPending) status = 'pending';

        const targetInfo = pickPrimaryTargetLeaf(sub, ev);
        const targetIds = targetInfo ? targetInfo.leafIds : [];
        const reqPass = solveRequiredScore(sub, targetIds, passGrade, subSim);
        const reqComp = solveRequiredScore(sub, targetIds, compMinGrade, subSim);
        const maxPossible = computeMaxPossible(sub, subSim);
        const minGuaranteed = computeMinGuaranteed(sub, subSim);

        const subRes = {
          subject: sub,
          quarterId: q.id,
          quarterName: q.name,
          phase: q.phase,
          eval: ev,
          grade: grade,
          credits: credits,
          isCompensableRange: isCompensableRange,
          compInvalid: compInvalid,
          compValid: compValid,
          isPassedDirect: isPassedDirect,
          isApproved: isApproved,
          approvedCredits: approvedCredits,
          status: status,
          missingForPass: passGrade - grade,
          missingForComp: compMinGrade - grade,
          primaryTarget: targetInfo,
          reqPass: reqPass,
          reqComp: reqComp,
          maxPossible: maxPossible,
          minGuaranteed: minGuaranteed
        };

        subResults.push(subRes);
        subjectResultMap[sub.id] = subRes;

        qWeightedSum += grade * credits;
        qCreditsSum += credits;
        qApprovedCredits += approvedCredits;
        if (isApproved) qPassedCount++;
        if (compValid) qCompCount++;
        qEnrollments += isNum(sub.enrollments) ? sub.enrollments : 1;
      }

      const qGPA = qCreditsSum > 0 ? qWeightedSum / qCreditsSum : 0;

      quarterResults.push({
        quarter: q,
        index: qi,
        subjects: subResults,
        gpa: qGPA,
        totalCredits: qCreditsSum,
        approvedCredits: qApprovedCredits,
        passedCount: qPassedCount,
        totalSubjects: subResults.length,
        compCount: qCompCount,
        enrollments: qEnrollments
      });
    }

    // Decide which quarters count toward GPA (replicates Global!L13 "Inclou ultim Q")
    const includeLast = Boolean(s.includeLastQuarterInGPA);
    const lastIdx = quarterResults.length - 1;

    function computeWeightedGPA(filterFn) {
      let sum = 0;
      let cred = 0;
      for (let i = 0; i < quarterResults.length; i++) {
        const qr = quarterResults[i];
        if (!filterFn(qr, i)) continue;
        for (let j = 0; j < qr.subjects.length; j++) {
          const sr = qr.subjects[j];
          sum += sr.grade * sr.credits;
          cred += sr.credits;
        }
      }
      return cred > 0 ? sum / cred : 0;
    }

    const isIncludedInGPA = function (qr, idx) {
      if (quarterResults.length <= 1) return true;
      if (!includeLast && idx === lastIdx) return false;
      return true;
    };

    const globalGPA = computeWeightedGPA(isIncludedInGPA);
    const phase1GPA = computeWeightedGPA(function (qr, idx) {
      return qr.quarter.phase === 1 && isIncludedInGPA(qr, idx);
    });
    const phase2GPA = computeWeightedGPA(function (qr, idx) {
      return qr.quarter.phase === 2 && isIncludedInGPA(qr, idx);
    });

    // Compensation quotas (exact Excel formulas: P3 & P5)
    let phase1CompUsed = 0;
    let phase2CompUsed = 0;
    let totalSubjectApprovedCredits = 0;
    let totalEnrolledCredits = 0;
    let totalPassedSubjects = 0;
    let totalSubjectsCount = 0;
    let pendingSubjectsCount = 0;
    const creditsByCategory = { obligatoria: 0, optativa: 0, proyecto: 0 };

    for (let i = 0; i < quarterResults.length; i++) {
      const qr = quarterResults[i];
      totalSubjectApprovedCredits += qr.approvedCredits;
      totalEnrolledCredits += qr.totalCredits;
      totalPassedSubjects += qr.passedCount;
      totalSubjectsCount += qr.totalSubjects;
      if (qr.quarter.phase === 1) phase1CompUsed += qr.compCount;
      else phase2CompUsed += qr.compCount;

      for (let j = 0; j < qr.subjects.length; j++) {
        const srj = qr.subjects[j];
        if (srj.eval.hasPending && !srj.eval.hasManualGrade) pendingSubjectsCount++;
        const cat = srj.subject.category || 'obligatoria';
        if (!Object.prototype.hasOwnProperty.call(creditsByCategory, cat)) creditsByCategory[cat] = 0;
        creditsByCategory[cat] += srj.approvedCredits;
      }
    }

    const phase1CompMax = phase1GPA < passGrade ? 0 : (isNum(s.phase1MaxComp) ? s.phase1MaxComp : 2);
    const phase2HighThresh = isNum(s.phase2HighThreshold) ? s.phase2HighThreshold : 5.5;
    const phase2CompMax = phase2GPA < passGrade
      ? 0
      : (phase2GPA < phase2HighThresh
        ? (isNum(s.phase2MaxCompLow) ? s.phase2MaxCompLow : 2)
        : (isNum(s.phase2MaxCompHigh) ? s.phase2MaxCompHigh : 3));

    const phase1CompExceeded = phase1CompUsed > phase1CompMax;
    const phase2CompExceeded = phase2CompUsed > phase2CompMax;
    const anyCompExceeded = phase1CompExceeded || phase2CompExceeded;

    // Extra credits
    let extraCreditsSum = 0;
    const extras = state.extraCredits || [];
    for (let i = 0; i < extras.length; i++) {
      if (isNum(extras[i].credits)) extraCreditsSum += extras[i].credits;
    }

    const totalApprovedCredits = totalSubjectApprovedCredits + extraCreditsSum;
    const degreeProgress = clamp(totalApprovedCredits / totalDegreeCredits, 0, 1);
    const degreeComplete = totalApprovedCredits >= totalDegreeCredits && !anyCompExceeded;

    return {
      quarters: quarterResults,
      subjectMap: subjectResultMap,
      globalGPA: globalGPA,
      phase1GPA: phase1GPA,
      phase2GPA: phase2GPA,
      phase1CompUsed: phase1CompUsed,
      phase1CompMax: phase1CompMax,
      phase1CompExceeded: phase1CompExceeded,
      phase2CompUsed: phase2CompUsed,
      phase2CompMax: phase2CompMax,
      phase2CompExceeded: phase2CompExceeded,
      anyCompExceeded: anyCompExceeded,
      extraCreditsSum: extraCreditsSum,
      totalSubjectApprovedCredits: totalSubjectApprovedCredits,
      totalApprovedCredits: totalApprovedCredits,
      totalEnrolledCredits: totalEnrolledCredits,
      totalDegreeCredits: totalDegreeCredits,
      degreeProgress: degreeProgress,
      degreeComplete: degreeComplete,
      totalPassedSubjects: totalPassedSubjects,
      totalSubjectsCount: totalSubjectsCount,
      pendingSubjectsCount: pendingSubjectsCount,
      creditsByCategory: creditsByCategory
    };
  }

  /**
   * Interpolate Red -> Amber -> Green matching Excel Global!O21 formula.
   */
  function progressColor(pct) {
    const p = clamp(pct, 0, 1);
    const r = Math.round(clamp(255 * (1 - p) * 2, 0, 235));
    const g = Math.round(clamp(255 * p * 2, 0, 185));
    const b = Math.round(p > 0.5 ? (p - 0.5) * 140 : 45);
    return 'rgb(' + r + ', ' + g + ', ' + b + ')';
  }

  global.UniEngine = {
    isNum: isNum,
    clamp: clamp,
    collectLeaves: collectLeaves,
    collectAllNodes: collectAllNodes,
    findNodeRef: findNodeRef,
    evaluateSubject: evaluateSubject,
    pickPrimaryTargetLeaf: pickPrimaryTargetLeaf,
    computeMaxPossible: computeMaxPossible,
    computeMinGuaranteed: computeMinGuaranteed,
    solveRequiredScore: solveRequiredScore,
    evaluateAll: evaluateAll,
    progressColor: progressColor
  };
})(window);
