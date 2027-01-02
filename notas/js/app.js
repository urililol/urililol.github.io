/**
 * UniNotas — Main Application Controller & Interactive UI
 * Features:
 *  - Normal Mode ("Solo Notas": Excel-clean clarity, weights & structure protected)
 *  - Edit Mode ("Modo Edición": full CRUD for quarters, subjects, weights, infinite sub-grades & colors)
 *  - Integrated Finals Calculator inside every Quarter + dedicated Simulator tab
 *  - Customizable Finals Calculator Colors & Thresholds
 *  - Per-subject Difficulty Color tagging (migrated from Excel Q3 highlights)
 */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'uninotas_state_v1';
  var THEME_KEY = 'uninotas_theme_v1';
  var OFFLINE_CACHE_KEY = 'uninotas_offline_cache_v1';
  var DATED_SNAPSHOTS_KEY = 'uninotas_dated_snapshots_v1';
  var MAX_DATED_SNAPSHOTS = 14;
  var Engine = global.UniEngine;
  var Charts = global.UniCharts;
  var DefaultData = global.UniDefaultData;

  var state = null;
  var undoStack = [];
  var activeView = 'global'; // 'global' | 'finals' | 'quarter:<id>'
  var appMode = 'normal';    // 'normal' (Solo Notas / Bloqueado) | 'edit' (Edición Desbloqueada)
  var showSubnotesDefault = false;
  var collapsedSubjects = {};
  var collapsedGroups = {};
  var finalsBoxExpandedOverride = {}; // { [quarterId]: boolean }
  var highlightSubjectId = null;

  // Cloud / Firebase session & Offline Read-Only state
  var cloudActive = false;
  var cloudUser = null;
  var cloudProfile = null;
  var cloudSyncState = 'local'; // 'local' | 'saving' | 'synced' | 'error'
  var cloudSaveTimer = null;
  var adminBadgeCounts = { pendingUsers: 0, openBugs: 0 };
  var authFormTab = 'login'; // 'login' | 'request' | 'reset'
  var offlineReadOnly = false;
  var offlineCacheMeta = null;
  var cloudCorruptedInfo = null;

  // Draft grade changes in Normal ("Solo Notas") mode — not persisted until user clicks "Guardar"
  var draftGrades = {}; // { [subjectId]: { [nodeId]: number|null, [nodeId+'__recu']: number|null } }

  // Finals calculator & What-If Simulator UI state
  var finalsFilter = 'pending';
  var showCustomTarget = false;
  var customTargetGrade = 7.0;
  var targetSelectionBySubject = {};
  var simOverrides = {};
  var finalsCardTab = {};    // { [subjectId]: 'sim' | 'cond' }
  var conditionalState = {}; // { [subjectId]: { givenKey, solveKey, givenScore, otherScores, otherTouched } }

  // =========================================================================
  // Utilities, Colors & Persistence
  // =========================================================================

  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function safeJsonParse(raw) {
    return JSON.parse(raw, function (key, value) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        return undefined;
      }
      return value;
    });
  }

  function safeHex(val, fallback) {
    if (typeof val === 'string') {
      var trimmed = val.trim();
      if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
      if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
        return ('#' + trimmed[1] + trimmed[1] + trimmed[2] + trimmed[2] + trimmed[3] + trimmed[3]).toLowerCase();
      }
    }
    return fallback !== undefined ? fallback : null;
  }

  function safeId(val, prefix) {
    if (typeof val === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(val)) return val;
    return uid(prefix || 'id');
  }

  function safeCssAttrVal(val) {
    var s = String(val == null ? '' : val);
    if (global.CSS && typeof global.CSS.escape === 'function') return global.CSS.escape(s);
    return s.replace(/["'\\\[\]\(\):;.#]/g, '');
  }

  function clone(obj) {
    return safeJsonParse(JSON.stringify(obj));
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function parseDecimal(raw) {
    if (raw == null) return null;
    var cleaned = String(raw).trim().replace(',', '.');
    if (cleaned === '') return null;
    var n = Number(cleaned);
    return isNaN(n) || !isFinite(n) ? null : n;
  }

  function fmt(num, digits) {
    var d = digits == null ? 2 : digits;
    if (!Engine.isNum(num)) return '—';
    return num.toFixed(d);
  }

  var ROUNDING_OPTIONS = [
    { value: 'normal', label: 'Normal (0.00)' },
    { value: 'ceil_dec', label: 'Arriba (↑ 0.00)' },
    { value: 'ceil_int', label: 'Entero arriba (↑ 0)' },
    { value: 'round_int', label: 'Entero normal (0)' }
  ];

  function getSubjectRoundingMode(sub) {
    return (sub && sub.finalsRoundingMode) || 'normal';
  }

  function fmtReq(num, subject) {
    if (!Engine.isNum(num)) return '—';
    var mode = getSubjectRoundingMode(subject);
    var dec = (mode === 'ceil_int' || mode === 'round_int') ? 0 : 2;
    var factor = Math.pow(10, dec);
    var val;
    if (mode === 'ceil_dec' || mode === 'ceil_int') {
      val = Math.ceil((num - 1e-7) * factor) / factor;
    } else {
      val = Math.round((num + 1e-9) * factor) / factor;
    }
    val = Math.max(0, Math.min(10, val));
    return val.toFixed(dec);
  }

  function renderSubjectRoundingSelect(sub) {
    var cur = getSubjectRoundingMode(sub);
    var opts = '';
    for (var i = 0; i < ROUNDING_OPTIONS.length; i++) {
      var o = ROUNDING_OPTIONS[i];
      opts += '<option value="' + o.value + '" ' + (cur === o.value ? 'selected' : '') + '>' + esc(o.label) + '</option>';
    }
    return '<select class="form-control" style="padding:3px 7px;font-size:0.76rem;width:auto;min-width:128px;" data-sub-rounding="' + esc(sub.id) + '" title="Tipo de redondeo en finales para ' + esc(sub.name) + '">' + opts + '</select>';
  }

  function parseHex(hex) {
    var valid = safeHex(hex, null);
    if (!valid) return { r: 79, g: 70, b: 229 };
    var clean = valid.slice(1);
    return {
      r: parseInt(clean.slice(0, 2), 16) || 0,
      g: parseInt(clean.slice(2, 4), 16) || 0,
      b: parseInt(clean.slice(4, 6), 16) || 0
    };
  }

  function hexToRgba(hex, alpha) {
    var c = parseHex(hex);
    return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + alpha + ')';
  }

  function isDarkTheme() {
    return document.documentElement.getAttribute('data-theme') === 'dark';
  }

  /**
   * Produces a high-contrast foreground color from any hex for pill text in light/dark themes.
   */
  function readableFg(hex) {
    var safe = safeHex(hex, '#4f46e5');
    var c = parseHex(safe);
    var lum = (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255;
    if (isDarkTheme()) {
      // Lighten dark hues so text pops on dark translucent bg
      var r = Math.min(255, Math.round(c.r + (255 - c.r) * (lum < 0.55 ? 0.42 : 0.15)));
      var g = Math.min(255, Math.round(c.g + (255 - c.g) * (lum < 0.55 ? 0.42 : 0.15)));
      var b = Math.min(255, Math.round(c.b + (255 - c.b) * (lum < 0.55 ? 0.42 : 0.15)));
      return 'rgb(' + r + ',' + g + ',' + b + ')';
    }
    // Darken overly bright hues (e.g. yellow/lime) for crisp readability on light bg
    if (lum > 0.52) {
      var dr = Math.round(c.r * 0.62);
      var dg = Math.round(c.g * 0.62);
      var db = Math.round(c.b * 0.62);
      return 'rgb(' + dr + ',' + dg + ',' + db + ')';
    }
    return safe;
  }

  function getFinalsColors() {
    var def = DefaultData.getDefaultFinalsColors();
    var src = (state && state.settings && state.settings.finalsColors) || {};
    return {
      achieved: safeHex(src.achieved, def.achieved),
      compensable: safeHex(src.compensable, def.compensable),
      easy: safeHex(src.easy, def.easy),
      medium: safeHex(src.medium, def.medium),
      hard: safeHex(src.hard, def.hard),
      veryHard: safeHex(src.veryHard, def.veryHard),
      impossible: safeHex(src.impossible, def.impossible),
      easyMax: Engine.isNum(src.easyMax) ? Engine.clamp(src.easyMax, 0.5, 9.5) : def.easyMax,
      mediumMax: Engine.isNum(src.mediumMax) ? Engine.clamp(src.mediumMax, 1, 9.5) : def.mediumMax,
      hardMax: Engine.isNum(src.hardMax) ? Engine.clamp(src.hardMax, 1.5, 9.9) : def.hardMax
    };
  }

  function pillStyleFromHex(hex) {
    var bgAlpha = isDarkTheme() ? 0.2 : 0.14;
    var borderAlpha = isDarkTheme() ? 0.42 : 0.34;
    return 'background:' + hexToRgba(hex, bgAlpha) + ';color:' + readableFg(hex) + ';border-color:' + hexToRgba(hex, borderAlpha) + ';';
  }

  function resolveFinalsHex(req, kind, alreadyPassed, fc) {
    if (alreadyPassed && kind === 'comp') return fc.achieved;
    if (req.status === 'achieved') return kind === 'comp' ? fc.compensable : fc.achieved;
    if (req.status === 'impossible') return fc.impossible;
    var v = req.required;
    if (v <= fc.easyMax) return fc.easy;
    if (v <= fc.mediumMax) return fc.medium;
    if (v <= fc.hardMax) return fc.hard;
    return fc.veryHard;
  }

  function sanitizeNodeDeep(raw, validIds, depth, counter) {
    if (!raw || typeof raw !== 'object' || depth > 8 || counter.n >= 220) return null;
    counter.n += 1;
    var nodeId = safeId(raw.id, 'n');
    validIds[nodeId] = true;

    var cleanChildren = [];
    if (Array.isArray(raw.children) && depth < 8) {
      for (var i = 0; i < raw.children.length && counter.n < 220; i++) {
        var ch = sanitizeNodeDeep(raw.children[i], validIds, depth + 1, counter);
        if (ch) cleanChildren.push(ch);
      }
    }

    var score = Engine.isNum(raw.score) ? Engine.clamp(raw.score, 0, 10) : null;
    var recScore = Engine.isNum(raw.recoveryScore) ? Engine.clamp(raw.recoveryScore, 0, 10) : null;
    var w = Engine.isNum(raw.weight) ? Engine.clamp(raw.weight, 0, 100) : 0;

    return {
      id: nodeId,
      name: String(raw.name == null ? '' : raw.name).trim().slice(0, 120) || 'Evaluación',
      weight: w,
      score: cleanChildren.length > 0 ? null : score,
      isFinal: Boolean(raw.isFinal),
      isBonus: Boolean(raw.isBonus),
      isExpected: Boolean(raw.isExpected) && cleanChildren.length === 0 && score !== null,
      hasRecovery: Boolean(raw.hasRecovery) && cleanChildren.length === 0,
      recoveryScore: (Boolean(raw.hasRecovery) && cleanChildren.length === 0) ? recScore : null,
      liftRule: (raw.liftRule && typeof raw.liftRule === 'object') ? {
        sourceNodeId: safeId(raw.liftRule.sourceNodeId, 'missing'),
        triggerMin: Engine.isNum(raw.liftRule.triggerMin) ? Engine.clamp(raw.liftRule.triggerMin, 0, 10) : 5,
        liftTo: Engine.isNum(raw.liftRule.liftTo) ? Engine.clamp(raw.liftRule.liftTo, 0, 10) : 5
      } : null,
      calcMode: raw.calcMode === 'average' ? 'average' : 'weighted',
      averageEmptyAsZero: Boolean(raw.averageEmptyAsZero),
      children: cleanChildren
    };
  }

  function pruneBadLiftRefs(list, validIds) {
    for (var i = 0; i < list.length; i++) {
      var n = list[i];
      if (n.liftRule && (!validIds[n.liftRule.sourceNodeId] || n.liftRule.sourceNodeId === n.id)) {
        n.liftRule = null;
      }
      if (n.children && n.children.length) pruneBadLiftRefs(n.children, validIds);
    }
  }

  function sanitizeStateDeep(parsed) {
    var def = DefaultData.getDefaultData();
    var defFc = DefaultData.getDefaultFinalsColors();
    var rs = (parsed && parsed.settings && typeof parsed.settings === 'object') ? parsed.settings : {};
    var rfc = (rs.finalsColors && typeof rs.finalsColors === 'object') ? rs.finalsColors : {};

    var passG = Engine.isNum(rs.passGrade) ? Engine.clamp(rs.passGrade, 1, 10) : 5.0;
    var compG = Engine.isNum(rs.compMinGrade) ? Engine.clamp(rs.compMinGrade, 0, passG) : 4.0;

    var cleanSettings = {
      degreeName: String(rs.degreeName == null ? '' : rs.degreeName).trim().slice(0, 120) || def.settings.degreeName,
      totalCredits: Engine.isNum(rs.totalCredits) ? Engine.clamp(Math.round(rs.totalCredits), 30, 500) : 240,
      passGrade: passG,
      compMinGrade: compG,
      includeLastQuarterInGPA: Boolean(rs.includeLastQuarterInGPA),
      phase1MaxComp: Engine.isNum(rs.phase1MaxComp) ? Engine.clamp(Math.round(rs.phase1MaxComp), 0, 20) : 2,
      phase2MaxCompLow: Engine.isNum(rs.phase2MaxCompLow) ? Engine.clamp(Math.round(rs.phase2MaxCompLow), 0, 20) : 2,
      phase2MaxCompHigh: Engine.isNum(rs.phase2MaxCompHigh) ? Engine.clamp(Math.round(rs.phase2MaxCompHigh), 0, 20) : 3,
      phase2HighThreshold: Engine.isNum(rs.phase2HighThreshold) ? Engine.clamp(rs.phase2HighThreshold, 0, 10) : 5.5,
      finalsColors: {
        achieved: safeHex(rfc.achieved, defFc.achieved),
        compensable: safeHex(rfc.compensable, defFc.compensable),
        easy: safeHex(rfc.easy, defFc.easy),
        medium: safeHex(rfc.medium, defFc.medium),
        hard: safeHex(rfc.hard, defFc.hard),
        veryHard: safeHex(rfc.veryHard, defFc.veryHard),
        impossible: safeHex(rfc.impossible, defFc.impossible),
        easyMax: Engine.isNum(rfc.easyMax) ? Engine.clamp(rfc.easyMax, 0.5, 9.5) : defFc.easyMax,
        mediumMax: Engine.isNum(rfc.mediumMax) ? Engine.clamp(rfc.mediumMax, 1, 9.5) : defFc.mediumMax,
        hardMax: Engine.isNum(rfc.hardMax) ? Engine.clamp(rfc.hardMax, 1.5, 9.9) : defFc.hardMax
      }
    };

    var cleanExtras = [];
    var rawExtras = Array.isArray(parsed && parsed.extraCredits) ? parsed.extraCredits.slice(0, 50) : [];
    for (var ei = 0; ei < rawExtras.length; ei++) {
      var ex = rawExtras[ei];
      if (!ex || typeof ex !== 'object') continue;
      var exName = String(ex.name == null ? '' : ex.name).trim().slice(0, 120);
      if (exName && Engine.isNum(ex.credits) && ex.credits > 0 && ex.credits <= 60) {
        cleanExtras.push({ id: safeId(ex.id, 'ec'), name: exName, credits: ex.credits });
      }
    }

    var cleanQuarters = [];
    var rawQ = Array.isArray(parsed && parsed.quarters) ? parsed.quarters.slice(0, 30) : [];
    for (var qi = 0; qi < rawQ.length; qi++) {
      var q = rawQ[qi];
      if (!q || typeof q !== 'object') continue;
      var cleanSubs = [];
      var rawSubs = Array.isArray(q.subjects) ? q.subjects.slice(0, 40) : [];
      for (var si = 0; si < rawSubs.length; si++) {
        var sub = rawSubs[si];
        if (!sub || typeof sub !== 'object') continue;
        var validIds = {};
        var counter = { n: 0 };
        var cleanItems = [];
        if (Array.isArray(sub.items)) {
          for (var ii = 0; ii < sub.items.length && counter.n < 220; ii++) {
            var sn = sanitizeNodeDeep(sub.items[ii], validIds, 0, counter);
            if (sn) cleanItems.push(sn);
          }
        }
        pruneBadLiftRefs(cleanItems, validIds);
        cleanSubs.push({
          id: safeId(sub.id, 'sub'),
          name: String(sub.name == null ? '' : sub.name).trim().slice(0, 120) || ('Asignatura ' + (cleanSubs.length + 1)),
          credits: Engine.isNum(sub.credits) && sub.credits > 0 ? Engine.clamp(sub.credits, 0.5, 60) : 6,
          enrollments: Engine.isNum(sub.enrollments) ? Engine.clamp(Math.round(sub.enrollments), 1, 10) : 1,
          compensated: Boolean(sub.compensated),
          category: ['obligatoria', 'optativa', 'proyecto'].indexOf(sub.category) !== -1 ? sub.category : 'obligatoria',
          difficultyColor: safeHex(sub.difficultyColor, null),
          finalsRoundingMode: ['normal', 'ceil_dec', 'ceil_int', 'round_int'].indexOf(sub.finalsRoundingMode) !== -1 ? sub.finalsRoundingMode : 'normal',
          sortByWeight: ['none', 'desc', 'asc'].indexOf(sub.sortByWeight) !== -1 ? sub.sortByWeight : 'none',
          manualGrade: Engine.isNum(sub.manualGrade) ? Engine.clamp(sub.manualGrade, 0, 10) : null,
          manualGradeNote: String(sub.manualGradeNote == null ? '' : sub.manualGradeNote).trim().slice(0, 200),
          calcMode: sub.calcMode === 'average' ? 'average' : 'weighted',
          averageEmptyAsZero: Boolean(sub.averageEmptyAsZero),
          bonusPoints: Engine.isNum(sub.bonusPoints) ? Engine.clamp(sub.bonusPoints, 0, 5) : 0,
          bonusActive: Boolean(sub.bonusActive),
          items: cleanItems
        });
      }
      cleanQuarters.push({
        id: safeId(q.id, 'q'),
        name: String(q.name == null ? '' : q.name).trim().slice(0, 60) || ('Q' + (cleanQuarters.length + 1)),
        phase: q.phase === 2 ? 2 : 1,
        subjects: cleanSubs
      });
    }

    if (cleanQuarters.length === 0) {
      cleanQuarters.push({ id: uid('q'), name: 'Q1', phase: 1, subjects: [] });
    }

    return {
      version: 3,
      settings: cleanSettings,
      extraCredits: cleanExtras,
      quarters: cleanQuarters
    };
  }

  function migrateState(parsed) {
    if (!parsed || typeof parsed !== 'object') return DefaultData.getDefaultData();
    // Backfill default Q3 difficulty colors if upgrading from v1
    if (!parsed.version || parsed.version < 2) {
      var defaultColors = {
        q3_ampliacio: '#ef4444',
        q3_estadistica: '#ef4444',
        q3_fisica3: '#10b981',
        q3_termo: '#84cc16',
        q3_vehicles: '#10b981'
      };
      (parsed.quarters || []).forEach(function (q) {
        (q.subjects || []).forEach(function (sub) {
          if (typeof sub.difficultyColor === 'undefined') {
            sub.difficultyColor = defaultColors[sub.id] || null;
          }
        });
      });
    }

    // Backfill Estadistica integer ceil rounding (Excel Q3!B26) if upgrading to v3
    if (!parsed.version || parsed.version < 3) {
      (parsed.quarters || []).forEach(function (q) {
        (q.subjects || []).forEach(function (sub) {
          if (sub.id === 'q3_estadistica' && !sub.finalsRoundingMode) {
            sub.finalsRoundingMode = 'ceil_int';
          }
        });
      });
      parsed.version = 3;
    }
    return sanitizeStateDeep(parsed);
  }

  function getStorageKey() {
    if (cloudActive && cloudUser && cloudUser.uid) {
      return STORAGE_KEY + '_' + cloudUser.uid;
    }
    return STORAGE_KEY;
  }

  function loadLocalCache(keyOverride) {
    try {
      var saved = localStorage.getItem(keyOverride || getStorageKey());
      if (saved) {
        var parsed = safeJsonParse(saved);
        if (parsed && Array.isArray(parsed.quarters) && parsed.settings) {
          return migrateState(parsed);
        }
      }
    } catch (e) {
      console.warn('Could not load saved state:', e);
    }
    return null;
  }

  function loadState() {
    return loadLocalCache(STORAGE_KEY) || DefaultData.getDefaultData();
  }

  function parseScoreInput(raw) {
    if (raw == null) return { value: null, forceExpected: false };
    var str = String(raw).trim();
    if (str === '') return { value: null, forceExpected: false };
    var forceExpected = false;
    if (str.indexOf('~') !== -1 || str.indexOf('?') !== -1) {
      forceExpected = true;
      str = str.replace(/[~?]/g, '').trim();
    }
    var n = parseDecimal(str);
    return { value: n, forceExpected: forceExpected };
  }

  function sameScore(a, b) {
    var an = Engine.isNum(a);
    var bn = Engine.isNum(b);
    if (!an && !bn) return true;
    if (!an || !bn) return false;
    return Math.abs(a - b) < 1e-9;
  }

  function countDraftChanges() {
    var total = 0;
    Object.keys(draftGrades).forEach(function (sid) {
      if (draftGrades[sid]) total += Object.keys(draftGrades[sid]).length;
    });
    return total;
  }

  function setDraftValue(subjectId, nodeId, val, isRecu) {
    var found = findSubjectById(subjectId);
    if (!found) return;
    var ref = Engine.findNodeRef(found.subject.items, nodeId);
    if (!ref) return;
    var savedVal = isRecu ? ref.node.recoveryScore : ref.node.score;
    var key = isRecu ? (nodeId + '__recu') : nodeId;

    if (sameScore(val, savedVal)) {
      if (draftGrades[subjectId]) {
        delete draftGrades[subjectId][key];
        if (Object.keys(draftGrades[subjectId]).length === 0) delete draftGrades[subjectId];
      }
    } else {
      if (!draftGrades[subjectId]) draftGrades[subjectId] = {};
      draftGrades[subjectId][key] = val;
    }
    updateSaveStatusIndicator();
  }

  function setDraftExpected(subjectId, nodeId, isExp) {
    var found = findSubjectById(subjectId);
    if (!found) return;
    var ref = Engine.findNodeRef(found.subject.items, nodeId);
    if (!ref) return;
    var savedExp = Boolean(ref.node.isExpected);
    var key = nodeId + '__exp';
    var nextExp = Boolean(isExp);

    if (nextExp === savedExp) {
      if (draftGrades[subjectId]) {
        delete draftGrades[subjectId][key];
        if (Object.keys(draftGrades[subjectId]).length === 0) delete draftGrades[subjectId];
      }
    } else {
      if (!draftGrades[subjectId]) draftGrades[subjectId] = {};
      draftGrades[subjectId][key] = nextExp;
    }
    updateSaveStatusIndicator();
  }

  function getDraftDisplayExpected(subjectId, node) {
    var map = draftGrades[subjectId];
    var key = node.id + '__exp';
    if (map && Object.prototype.hasOwnProperty.call(map, key)) {
      return { value: Boolean(map[key]), isDraft: true };
    }
    return { value: Boolean(node.isExpected), isDraft: false };
  }

  function resetDraftKey(subjectId, nodeId, isRecu) {
    var key = isRecu ? (nodeId + '__recu') : nodeId;
    if (draftGrades[subjectId]) {
      delete draftGrades[subjectId][key];
      if (!isRecu) delete draftGrades[subjectId][nodeId + '__exp'];
      if (Object.keys(draftGrades[subjectId]).length === 0) delete draftGrades[subjectId];
    }
    render();
    showToast('Nota restaurada al último valor guardado');
  }

  function resetAllDrafts() {
    if (countDraftChanges() === 0) return;
    draftGrades = {};
    render();
    showToast('Todas las notas de prueba reiniciadas a las guardadas');
  }

  function commitAllDrafts() {
    var n = countDraftChanges();
    if (n === 0) return;
    pushUndo();
    Object.keys(draftGrades).forEach(function (sid) {
      var found = findSubjectById(sid);
      if (!found) return;
      var map = draftGrades[sid];
      Object.keys(map).forEach(function (key) {
        var isRecu = key.slice(-6) === '__recu';
        var isExp = key.slice(-5) === '__exp';
        var nid = isRecu ? key.slice(0, -6) : (isExp ? key.slice(0, -5) : key);
        var ref = Engine.findNodeRef(found.subject.items, nid);
        if (!ref || !ref.node) return;
        if (isRecu) ref.node.recoveryScore = map[key];
        else if (isExp) ref.node.isExpected = Boolean(map[key]);
        else ref.node.score = map[key];
      });
    });
    draftGrades = {};
    saveState(true);
    render();
    showToast('Cambios guardados definitivamente', 'success', 'Deshacer', undo);
  }

  function getDraftDisplayScore(subjectId, node) {
    var map = draftGrades[subjectId];
    if (map && Object.prototype.hasOwnProperty.call(map, node.id)) {
      return { value: map[node.id], isDraft: true, saved: node.score };
    }
    return { value: node.score, isDraft: false, saved: node.score };
  }

  function getDraftDisplayRecu(subjectId, node) {
    var map = draftGrades[subjectId];
    var key = node.id + '__recu';
    if (map && Object.prototype.hasOwnProperty.call(map, key)) {
      return { value: map[key], isDraft: true, saved: node.recoveryScore };
    }
    return { value: node.recoveryScore, isDraft: false, saved: node.recoveryScore };
  }

  function computeCloudSummary(targetState) {
    var ev = Engine.evaluateAll(targetState || state);
    return {
      quartersCount: (targetState || state).quarters ? (targetState || state).quarters.length : 0,
      subjectsCount: ev.totalSubjectsCount || 0,
      approvedCredits: ev.totalApprovedCredits || 0
    };
  }

  function computeStateHash(str) {
    var h = 5381;
    for (var i = 0; i < str.length; i++) {
      h = ((h << 5) + h) ^ str.charCodeAt(i);
    }
    return (h >>> 0).toString(36) + '_' + str.length;
  }

  function formatIsoDate(isoStr) {
    if (!isoStr) return '—';
    var d = new Date(isoStr);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' +
      d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  }

  function readOfflineCache() {
    try {
      var raw = localStorage.getItem(OFFLINE_CACHE_KEY);
      if (!raw) return null;
      var parsed = safeJsonParse(raw);
      if (!parsed || !parsed.state || !Array.isArray(parsed.state.quarters) || !parsed.state.settings) return null;
      return parsed;
    } catch (e) {
      return null;
    }
  }

  function persistOfflineCache(stateObj, themeStr, profileObj, userObj) {
    try {
      var payload = {
        uid: (userObj && userObj.uid) || (profileObj && profileObj.uid) || null,
        email: (profileObj && profileObj.email) || (userObj && userObj.email) || '',
        displayName: (profileObj && profileObj.displayName) || (userObj && userObj.displayName) || 'Estudiante',
        role: (profileObj && profileObj.role) || 'user',
        theme: themeStr === 'dark' ? 'dark' : 'light',
        savedAt: new Date().toISOString(),
        state: stateObj
      };
      localStorage.setItem(OFFLINE_CACHE_KEY, JSON.stringify(payload));
      return payload;
    } catch (e) {
      console.warn('Could not persist offline device cache:', e);
      return null;
    }
  }

  function readDatedSnapshots() {
    try {
      var raw = localStorage.getItem(DATED_SNAPSHOTS_KEY);
      if (!raw) return [];
      var list = safeJsonParse(raw);
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  }

  function writeDatedSnapshots(list) {
    var trimmed = list.slice();
    while (trimmed.length > MAX_DATED_SNAPSHOTS) {
      // Prefer pruning oldest auto 'cloud_sync' snapshots before 'offline' or 'manual' copies
      var pruneIdx = -1;
      for (var i = trimmed.length - 1; i >= 0; i--) {
        if (trimmed[i].reason === 'cloud_sync') { pruneIdx = i; break; }
      }
      if (pruneIdx === -1) pruneIdx = trimmed.length - 1;
      trimmed.splice(pruneIdx, 1);
    }
    for (var attempt = 0; attempt < 5; attempt++) {
      try {
        localStorage.setItem(DATED_SNAPSHOTS_KEY, JSON.stringify(trimmed));
        return trimmed;
      } catch (e) {
        if (trimmed.length <= 1) break;
        trimmed.pop();
      }
    }
    return trimmed;
  }

  function saveDatedSnapshot(stateObj, themeStr, reason, metaExtra) {
    try {
      var serialized = JSON.stringify(stateObj);
      var hash = computeStateHash(serialized);
      var nowIso = new Date().toISOString();
      var list = readDatedSnapshots();
      var extra = metaExtra || {};
      var snapUid = extra.uid || (cloudUser && cloudUser.uid) || (offlineCacheMeta && offlineCacheMeta.uid) || null;
      var snapEmail = extra.email || (cloudProfile && cloudProfile.email) || (offlineCacheMeta && offlineCacheMeta.email) || '';
      var srcDate = extra.sourceDate || nowIso;

      if (reason === 'offline') {
        var latestOffline = list.find(function (x) { return x.reason === 'offline'; });
        if (latestOffline && latestOffline.stateHash === hash && latestOffline.sourceDate === srcDate) {
          return latestOffline;
        }
      } else if (reason === 'cloud_sync') {
        var latestCloud = list.find(function (x) { return x.reason === 'cloud_sync' && (!snapUid || x.uid === snapUid); });
        if (latestCloud && latestCloud.stateHash === hash) {
          return latestCloud;
        }
        if (latestCloud) {
          var prevMs = new Date(latestCloud.savedAt).getTime();
          var sameDay = String(latestCloud.savedAt || '').slice(0, 10) === nowIso.slice(0, 10);
          if (sameDay && (Date.now() - prevMs) < 10 * 60 * 1000) {
            return latestCloud;
          }
        }
      }

      var snap = {
        id: uid('snap'),
        savedAt: nowIso,
        sourceDate: srcDate,
        reason: reason || 'manual',
        uid: snapUid,
        email: snapEmail,
        theme: themeStr === 'dark' ? 'dark' : 'light',
        summary: computeCloudSummary(stateObj),
        stateHash: hash,
        state: clone(stateObj)
      };

      list.unshift(snap);
      writeDatedSnapshots(list);
      return snap;
    } catch (e) {
      console.warn('Could not save dated snapshot:', e);
      return null;
    }
  }

  function deleteDatedSnapshot(snapId) {
    var list = readDatedSnapshots().filter(function (x) { return x.id !== snapId; });
    writeDatedSnapshots(list);
  }

  function getVisibleSnapshots() {
    var list = readDatedSnapshots();
    var activeUid = (cloudUser && cloudUser.uid) || (offlineCacheMeta && offlineCacheMeta.uid) || null;
    if (!activeUid) return list;
    return list.filter(function (s) { return !s.uid || s.uid === activeUid; });
  }

  function scheduleCloudSync(immediate) {
    if (!cloudActive || !global.UniCloud || offlineReadOnly) return;
    if (cloudSaveTimer) {
      clearTimeout(cloudSaveTimer);
      cloudSaveTimer = null;
    }
    cloudSyncState = 'saving';
    updateSaveStatusIndicator();

    var runSync = function () {
      var theme = document.documentElement.getAttribute('data-theme') || 'light';
      global.UniCloud.saveUserData(state, theme, computeCloudSummary(state))
        .then(function () {
          cloudSyncState = 'synced';
          persistOfflineCache(state, theme, cloudProfile, cloudUser);
          saveDatedSnapshot(state, theme, 'cloud_sync');
          updateSaveStatusIndicator();
        })
        .catch(function (err) {
          console.error('Cloud sync failed:', err);
          cloudSyncState = 'error';
          updateSaveStatusIndicator();
        });
    };

    if (immediate) runSync();
    else cloudSaveTimer = setTimeout(runSync, 550);
  }

  function updateSaveStatusIndicator() {
    var el = document.getElementById('save-status');
    if (!el) return;
    if (offlineReadOnly) {
      el.innerHTML = '<span class="status-dot" style="background:var(--warning);box-shadow:0 0 0 3px var(--warning-bg);"></span><span style="color:var(--warning);font-weight:600;">📡 Sin conexión (Solo lectura)</span>';
      return;
    }
    var n = countDraftChanges();
    if (n > 0) {
      el.innerHTML = '<span class="status-dot" style="background:var(--accent);box-shadow:0 0 0 3px var(--accent-soft);"></span><span style="color:var(--accent);font-weight:600;">' + n + (n === 1 ? ' cambio sin guardar' : ' cambios sin guardar') + '</span>';
      return;
    }
    if (cloudActive) {
      if (cloudSyncState === 'saving') {
        el.innerHTML = '<span class="status-dot" style="background:var(--warning);box-shadow:0 0 0 3px var(--warning-bg);"></span><span>Sincronizando en la nube…</span>';
      } else if (cloudSyncState === 'error') {
        el.innerHTML = '<span class="status-dot" style="background:var(--danger);box-shadow:0 0 0 3px var(--danger-bg);"></span><span style="color:var(--danger);">Error al sincronizar</span>';
      } else {
        el.innerHTML = '<span class="status-dot"></span><span>☁️ Sincronizado en la nube</span>';
      }
      return;
    }
    el.innerHTML = '<span class="status-dot"></span><span>Guardado localmente</span>';
  }

  function mergeOverrides(baseMap, extraMap) {
    var out = {};
    Object.keys(baseMap || {}).forEach(function (sid) {
      out[sid] = Object.assign({}, baseMap[sid]);
    });
    Object.keys(extraMap || {}).forEach(function (sid) {
      out[sid] = Object.assign(out[sid] || {}, extraMap[sid]);
    });
    return out;
  }

  function saveState(immediateCloud) {
    if (offlineReadOnly) {
      showToast('📡 Modo sin conexión (solo lectura): reconecta para guardar cambios.', 'warning');
      return;
    }
    if (cloudActive) {
      // Cloud is always the single source of truth when connected; offline cache updates after cloud confirms
      scheduleCloudSync(Boolean(immediateCloud));
    } else {
      try {
        localStorage.setItem(getStorageKey(), JSON.stringify(state));
      } catch (e) {
        console.warn('Could not save local state:', e);
      }
      updateSaveStatusIndicator();
    }
  }

  function pushUndo() {
    undoStack.push(clone(state));
    if (undoStack.length > 35) undoStack.shift();
    updateUndoButton();
  }

  function undo() {
    if (!undoStack.length) return;
    state = undoStack.pop();
    saveState();
    updateUndoButton();
    render();
    showToast('Cambio deshecho', 'info');
  }

  function updateUndoButton() {
    var btn = document.getElementById('btn-undo');
    if (btn) btn.disabled = undoStack.length === 0;
  }

  function showToast(message, type, actionLabel, onAction) {
    var container = document.getElementById('toast-container');
    if (!container) return;
    var t = document.createElement('div');
    t.className = 'toast ' + (type || '');
    t.innerHTML = '<span>' + esc(message) + '</span>';
    if (actionLabel && onAction) {
      var btn = document.createElement('button');
      btn.className = 'btn btn-xs btn-secondary';
      btn.style.marginLeft = '6px';
      btn.textContent = actionLabel;
      btn.onclick = function () {
        onAction();
        t.remove();
      };
      t.appendChild(btn);
    }
    container.appendChild(t);
    setTimeout(function () {
      if (t.parentNode) t.remove();
    }, 3400);
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem(THEME_KEY, theme); } catch (e) {}
    var label = document.getElementById('theme-label');
    if (label) label.textContent = theme === 'dark' ? 'Claro' : 'Oscuro';
  }

  function toggleTheme() {
    var cur = document.documentElement.getAttribute('data-theme') || 'light';
    applyTheme(cur === 'dark' ? 'light' : 'dark');
    if (cloudActive && !offlineReadOnly) scheduleCloudSync(false);
    render();
  }

  function updateLockControlsUI() {
    var lockIcon = document.getElementById('lock-icon-wrap');
    var lockTitle = document.getElementById('lock-title');
    var lockSub = document.getElementById('lock-sub');
    var fabIcon = document.getElementById('fab-lock-icon');
    var fabLabel = document.getElementById('fab-lock-label');

    var unlockedSvg = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/></svg>';
    var lockedSvg = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>';

    if (offlineReadOnly) {
      if (lockIcon) lockIcon.innerHTML = lockedSvg;
      if (lockTitle) lockTitle.textContent = 'Solo lectura (Sin conexión)';
      if (lockSub) lockSub.textContent = 'Reconecta a internet para editar';
      if (fabIcon) fabIcon.textContent = '📡';
      if (fabLabel) fabLabel.textContent = 'Solo lectura (offline)';
      return;
    }

    if (lockIcon) lockIcon.innerHTML = appMode === 'edit' ? unlockedSvg : lockedSvg;
    if (lockTitle) lockTitle.textContent = appMode === 'edit' ? 'Edición Desbloqueada' : 'Solo Notas (Bloqueado)';
    if (lockSub) {
      var curQ = state && state.quarters.length ? state.quarters[state.quarters.length - 1].name : 'actual';
      lockSub.textContent = appMode === 'edit'
        ? 'Pulsa para volver a bloquear'
        : 'Solo notas en ' + curQ + ' · pulsa para editar todo';
    }
    if (fabIcon) fabIcon.textContent = appMode === 'edit' ? '🔓' : '🔒';
    if (fabLabel) fabLabel.textContent = appMode === 'edit' ? 'Edición desbloqueada' : 'Desbloquear edición';
  }

  function setAppMode(mode, forceSwitch) {
    var nextMode = mode === 'edit' ? 'edit' : 'normal';
    if (offlineReadOnly && nextMode === 'edit') {
      showToast('📡 Sin conexión: solo lectura. Reconecta a la nube para editar.', 'warning');
      return;
    }
    if (nextMode === 'edit' && !forceSwitch && countDraftChanges() > 0) {
      openUnsavedDraftsModal();
      return;
    }

    appMode = nextMode;
    document.body.setAttribute('data-mode', appMode);
    updateLockControlsUI();
    render();
  }

  function isCurrentQuarter(quarterId) {
    if (!state || !state.quarters.length) return false;
    return state.quarters[state.quarters.length - 1].id === quarterId;
  }

  function canEditGradesInQuarter(quarterId) {
    if (offlineReadOnly) return false;
    return appMode === 'edit' || isCurrentQuarter(quarterId);
  }

  function getQuarterById(qid) {
    return state.quarters.find(function (q) { return q.id === qid; }) || null;
  }

  function findSubjectById(sid) {
    for (var i = 0; i < state.quarters.length; i++) {
      var q = state.quarters[i];
      for (var j = 0; j < q.subjects.length; j++) {
        if (q.subjects[j].id === sid) {
          return { quarter: q, subject: q.subjects[j], index: j };
        }
      }
    }
    return null;
  }

  function hasActiveSimulation() {
    var keys = Object.keys(simOverrides);
    for (var i = 0; i < keys.length; i++) {
      var m = simOverrides[keys[i]];
      if (m && Object.keys(m).length > 0) return true;
    }
    return false;
  }

  function getSubjectDifficultyLabel(color) {
    if (!color) return '';
    var preset = DefaultData.SUBJECT_COLOR_PRESETS.find(function (p) {
      return p.color && p.color.toLowerCase() === color.toLowerCase();
    });
    return preset ? preset.label : 'Color personalizado';
  }

  // =========================================================================
  // Modal Engine
  // =========================================================================

  function openModal(html, onBind, isWide) {
    var overlay = document.getElementById('modal-overlay');
    var dialog = document.getElementById('modal-dialog');
    dialog.classList.toggle('modal-wide', Boolean(isWide));
    dialog.innerHTML = html;
    overlay.classList.add('open');
    overlay.setAttribute('aria-hidden', 'false');
    if (onBind) onBind(dialog);
    var firstInput = dialog.querySelector('input:not([type="checkbox"]):not([type="color"]), select');
    if (firstInput) setTimeout(function () { firstInput.focus(); }, 30);
  }

  function closeModal() {
    var overlay = document.getElementById('modal-overlay');
    var dialog = document.getElementById('modal-dialog');
    if (dialog) dialog.classList.remove('modal-wide');
    overlay.classList.remove('open');
    overlay.setAttribute('aria-hidden', 'true');
  }

  // =========================================================================
  // Shared Components (Finals Pills, Legend, Edit Banner)
  // =========================================================================

  function renderOfflineBanner() {
    var html = '';
    if (offlineReadOnly) {
      var savedLabel = offlineCacheMeta && offlineCacheMeta.savedAt ? formatIsoDate(offlineCacheMeta.savedAt) : 'este dispositivo';
      var who = offlineCacheMeta && offlineCacheMeta.email ? (' (' + esc(offlineCacheMeta.email) + ')') : '';
      html +=
        '<div class="offline-readonly-banner">' +
          '<div><strong>📡 Modo sin conexión (Solo lectura):</strong> estás viendo la copia guardada en este dispositivo del <strong class="num">' + esc(savedLabel) + '</strong>' + who + '. También se ha guardado una copia con fecha para recuperación. Reconecta para editar y usar los datos de la nube.</div>' +
          '<div style="display:flex;gap:7px;flex-wrap:wrap;">' +
            '<button type="button" class="btn btn-xs btn-secondary" data-open-snapshots>🕒 Ver copias</button>' +
            '<button type="button" class="btn btn-xs btn-primary" data-retry-cloud>🔄 Reconectar</button>' +
          '</div>' +
        '</div>';
    }
    if (cloudCorruptedInfo) {
      html +=
        '<div class="alert-banner danger" style="justify-content:space-between;flex-wrap:wrap;gap:10px;">' +
          '<div><strong>⚠️ Error al leer los datos de la nube:</strong> ' + esc(cloudCorruptedInfo) + ' Puedes recuperar una copia local con fecha desde Backup.</div>' +
          '<button type="button" class="btn btn-xs btn-primary" data-open-snapshots>♻️ Recuperar copia</button>' +
        '</div>';
    }
    return html;
  }

  function renderEditBanner() {
    if (appMode !== 'edit' || offlineReadOnly) return '';
    return (
      '<div class="edit-mode-banner">' +
        '<div><strong>🔓 Edición total desbloqueada:</strong> puedes editar cualquier cuatrimestre, compensaciones, pesos, subnotas y colores.</div>' +
        '<button class="btn btn-xs btn-secondary" id="btn-exit-edit-mode">🔒 Volver a bloquear</button>' +
      '</div>'
    );
  }

  function renderDraftBanner() {
    var n = countDraftChanges();
    if (n === 0) return '';
    return (
      '<div class="draft-bar">' +
        '<div class="draft-bar-title">' +
          '<span class="draft-dot"></span>' +
          '<span><strong>Modo prueba:</strong> ' + n + (n === 1 ? ' nota modificada' : ' notas modificadas') + ' sin guardar — tus notas reales siguen intactas hasta confirmar.</span>' +
        '</div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
          '<button type="button" class="btn btn-sm btn-secondary" data-draft-reset-all>↺ Reiniciar</button>' +
          '<button type="button" class="btn btn-sm btn-primary" data-draft-save-all>💾 Guardar (' + n + ')</button>' +
        '</div>' +
      '</div>'
    );
  }

  function renderFinalsColorLegend(fc) {
    return (
      '<div class="finals-legend-strip">' +
        '<span style="font-weight:700;color:var(--text-secondary);">Colores finales:</span>' +
        '<span class="color-pill" style="font-size:0.71rem;padding:2px 7px;' + pillStyleFromHex(fc.achieved) + '">Aprobada</span>' +
        '<span class="color-pill" style="font-size:0.71rem;padding:2px 7px;' + pillStyleFromHex(fc.compensable) + '">Compensable</span>' +
        '<span class="color-pill" style="font-size:0.71rem;padding:2px 7px;' + pillStyleFromHex(fc.easy) + '">≤ ' + fmt(fc.easyMax, 1) + '</span>' +
        '<span class="color-pill" style="font-size:0.71rem;padding:2px 7px;' + pillStyleFromHex(fc.medium) + '">' + fmt(fc.easyMax, 1) + '–' + fmt(fc.mediumMax, 1) + '</span>' +
        '<span class="color-pill" style="font-size:0.71rem;padding:2px 7px;' + pillStyleFromHex(fc.hard) + '">' + fmt(fc.mediumMax, 1) + '–' + fmt(fc.hardMax, 1) + '</span>' +
        '<span class="color-pill" style="font-size:0.71rem;padding:2px 7px;' + pillStyleFromHex(fc.veryHard) + '">&gt; ' + fmt(fc.hardMax, 1) + '</span>' +
        '<span class="color-pill" style="font-size:0.71rem;padding:2px 7px;' + pillStyleFromHex(fc.impossible) + '">&gt;10</span>' +
        '<button class="btn btn-xs btn-secondary" data-open-finals-colors style="margin-left:auto;">🎨 Personalizar colores</button>' +
      '</div>'
    );
  }

  function formatReqPill(req, kind, alreadyPassed, fc, subjectOverride) {
    var hex = resolveFinalsHex(req, kind, alreadyPassed, fc);
    var style = pillStyleFromHex(hex);
    if (alreadyPassed && kind === 'comp') {
      return '<span class="color-pill" style="' + style + '">Aprobada ✓</span>';
    }
    if (req.status === 'achieved') {
      if (kind === 'comp') return '<span class="color-pill" style="' + style + '">Compensada ✓</span>';
      return '<span class="color-pill" style="' + style + '">Aprobada ✓</span>';
    }
    if (req.status === 'impossible') {
      return '<span class="color-pill" style="' + style + '">&gt;10 (máx ' + fmt(req.maxGrade, 2) + ')</span>';
    }
    return '<span class="color-pill" style="' + style + '">' + fmtReq(req.required, subjectOverride) + '</span>';
  }

  function renderTargetBox(label, req, kind, alreadyPassed, fc, subjectOverride) {
    var hex = resolveFinalsHex(req, kind, alreadyPassed, fc);
    var style = pillStyleFromHex(hex);
    var valHtml = '';
    var subHtml = '';

    if (alreadyPassed && kind === 'comp') {
      valHtml = '✓';
      subHtml = 'Ya aprobada';
    } else if (req.status === 'achieved') {
      valHtml = kind === 'comp' ? 'Lista' : '✓';
      subHtml = kind === 'comp' ? 'Ya compensable' : 'Ya conseguida';
    } else if (req.status === 'impossible') {
      valHtml = '>10';
      subHtml = 'Máx: ' + fmt(req.maxGrade, 2);
    } else {
      valHtml = fmtReq(req.required, subjectOverride);
      subHtml = 'sobre 10';
    }

    return (
      '<div class="target-box" style="' + style + '">' +
        '<span class="target-box-label">' + esc(label) + '</span>' +
        '<span class="target-box-value">' + valHtml + '</span>' +
        '<span class="target-box-sub">' + esc(subHtml) + '</span>' +
      '</div>'
    );
  }

  function gradeTintClass(val) {
    if (!Engine.isNum(val)) return '';
    var s = (state && state.settings) || {};
    var compMin = Engine.isNum(s.compMinGrade) ? s.compMinGrade : 4.0;
    var passG = Engine.isNum(s.passGrade) ? s.passGrade : 5.0;
    if (val < compMin - 1e-6) return 'grade-tint-red';
    if (val < passG - 1e-6) return 'grade-tint-yellow';
    return 'grade-tint-green';
  }

  function getCategoryInfo(cat) {
    var val = cat || 'obligatoria';
    var list = DefaultData.SUBJECT_CATEGORIES || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].value === val) return list[i];
    }
    return { value: 'obligatoria', label: 'Obligatoria', short: 'Oblig.' };
  }

  function renderCategoryBadge(cat, compact) {
    var info = getCategoryInfo(cat);
    var txt = compact ? info.short : info.label;
    return '<span class="badge badge-cat-' + esc(info.value) + '" style="font-size:0.66rem;padding:1px 6px;" title="Tipo: ' + esc(info.label) + '">' + esc(txt) + '</span>';
  }

  function renderStatusBadge(sr) {
    if (sr.status === 'passed') {
      if (sr.eval && !sr.eval.isDefinitive) {
        return '<span class="badge badge-success-progress" title="Aprobada por nota acumulada, pero aún en curso (quedan evaluaciones pendientes o notas esperadas)">Aprobada</span>';
      }
      return '<span class="badge badge-success">Aprobada</span>';
    }
    if (sr.status === 'compensated') {
      if (sr.eval && !sr.eval.isDefinitive) {
        return '<span class="badge badge-comp-progress" title="Compensada por nota acumulada, pero aún en curso (quedan evaluaciones pendientes o notas esperadas)">Compensada</span>';
      }
      return '<span class="badge badge-comp">Compensada</span>';
    }
    if (sr.status === 'pending') return '<span class="badge badge-warning">En curso</span>';
    return '<span class="badge badge-danger">Suspensa</span>';
  }

  function renderDiffDot(color, interactiveSubId) {
    var validColor = safeHex(color, null);
    var title = validColor ? ('Dificultad: ' + getSubjectDifficultyLabel(validColor) + ' (pulsa para cambiar color)') : 'Sin color (pulsa para asignar color de dificultad)';
    if (interactiveSubId) {
      return (
        '<button type="button" class="diff-dot-btn" data-pick-sub-color="' + esc(interactiveSubId) + '" title="' + esc(title) + '">' +
          '<span class="diff-dot" style="background:' + (validColor || 'transparent') + ';border-style:' + (validColor ? 'solid' : 'dashed') + ';border-color:' + (validColor ? 'rgba(15,23,42,0.2)' : 'var(--text-muted)') + ';"></span>' +
        '</button>'
      );
    }
    if (!validColor) return '';
    return '<span class="diff-dot" style="background:' + validColor + ';" title="Dificultad: ' + esc(getSubjectDifficultyLabel(validColor)) + '"></span>';
  }

  // =========================================================================
  // Sidebar Rendering
  // =========================================================================

  function renderSidebar(evalData) {
    var degreeLabel = document.getElementById('sidebar-degree-name');
    if (degreeLabel) degreeLabel.textContent = state.settings.degreeName || 'Expediente Universitario';

    var pendingBadge = document.getElementById('nav-pending-count');
    if (pendingBadge) {
      var finalsRelevantCount = 0;
      for (var pi = 0; pi < evalData.quarters.length; pi++) {
        var pqr = evalData.quarters[pi];
        for (var ps = 0; ps < pqr.subjects.length; ps++) {
          var psr = pqr.subjects[ps];
          if ((psr.eval.hasPending || psr.eval.hasExpected) && !psr.eval.hasManualGrade) {
            finalsRelevantCount++;
          }
        }
      }
      pendingBadge.textContent = String(finalsRelevantCount);
      pendingBadge.style.display = finalsRelevantCount > 0 ? 'inline-flex' : 'none';
    }

    document.querySelectorAll('.sidebar-nav > .nav-item').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-view') === activeView);
    });

    var list = document.getElementById('nav-quarters-list');
    if (!list) return;

    var html = '';
    for (var i = 0; i < evalData.quarters.length; i++) {
      var qr = evalData.quarters[i];
      var viewKey = 'quarter:' + qr.quarter.id;
      var isActive = activeView === viewKey;
      var badgeCls = qr.gpa >= state.settings.passGrade ? 'pass' : 'warn';

      var isPast = i < evalData.quarters.length - 1;
      html +=
        '<button class="nav-item ' + (isActive ? 'active' : '') + '" data-view="' + esc(viewKey) + '">' +
          '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>' +
          '<span>' + esc(qr.quarter.name) + '</span>' +
          (isPast && appMode === 'normal' ? '<span title="Cuatrimestre cerrado (solo lectura)" style="font-size:0.7rem;opacity:0.65;">🔒</span>' : '<span class="phase-pill-xs">F' + qr.quarter.phase + '</span>') +
          '<span class="nav-badge ' + badgeCls + '">' + fmt(qr.gpa, 2) + '</span>' +
        '</button>';
    }
    list.innerHTML = html;

    list.querySelectorAll('.nav-item').forEach(function (btn) {
      btn.addEventListener('click', function () {
        activeView = btn.getAttribute('data-view');
        closeMobileSidebar();
        render();
      });
    });
  }

  function closeMobileSidebar() {
    var sb = document.getElementById('sidebar');
    var bd = document.getElementById('sidebar-backdrop');
    if (sb) sb.classList.remove('open');
    if (bd) bd.classList.remove('open');
  }

  // =========================================================================
  // VIEW 1: Global Dashboard
  // =========================================================================

  function renderGlobalView(evalData) {
    var s = state.settings;
    var lastQ = evalData.quarters.length > 0 ? evalData.quarters[evalData.quarters.length - 1].quarter.name : '';
    var barColor = evalData.anyCompExceeded ? 'var(--danger)' : Engine.progressColor(evalData.degreeProgress);
    var pctStr = (evalData.degreeProgress * 100).toFixed(2) + '%';

    var bannersHtml = renderOfflineBanner() + renderEditBanner() + renderDraftBanner();
    if (evalData.anyCompExceeded) {
      bannersHtml +=
        '<div class="alert-banner danger">' +
          '<div><strong>DEMASIADAS COMPENSACIONES:</strong> Has superado el límite permitido (' +
          (evalData.phase1CompExceeded ? 'Fase 1: ' + evalData.phase1CompUsed + '/' + evalData.phase1CompMax + ' ' : '') +
          (evalData.phase2CompExceeded ? 'Fase 2: ' + evalData.phase2CompUsed + '/' + evalData.phase2CompMax : '') +
          ').</div>' +
        '</div>';
    }
    if (evalData.degreeComplete) {
      bannersHtml +=
        '<div class="alert-banner celebrate">🎉 ¡POR FIN!! Has completado los ' + evalData.totalDegreeCredits + ' créditos del grado (' + evalData.totalApprovedCredits.toFixed(1) + ' ECTS).</div>';
    }

    var tableRowsHtml = '';
    for (var qi = 0; qi < evalData.quarters.length; qi++) {
      var qr = evalData.quarters[qi];
      tableRowsHtml +=
        '<tr style="background:var(--accent-soft);">' +
          '<td colspan="7" style="padding:6px 10px;font-weight:700;color:var(--accent);font-size:0.79rem;">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;">' +
              '<span>' + esc(qr.quarter.name) + ' · ' + (qr.quarter.phase === 1 ? 'Fase Inicial' : 'Fase Final') + '</span>' +
              '<button class="btn btn-xs btn-ghost" data-jump-quarter="' + esc(qr.quarter.id) + '" style="color:var(--accent);">Abrir ' + esc(qr.quarter.name) + ' →</button>' +
            '</div>' +
          '</td>' +
        '</tr>';

      for (var si = 0; si < qr.subjects.length; si++) {
        var sr = qr.subjects[si];
        var compDisabled = !sr.isCompensableRange && !sr.subject.compensated;
        var gradeColor = sr.status === 'passed' ? 'var(--success)' : (sr.status === 'compensated' ? 'var(--comp)' : (sr.status === 'pending' ? 'var(--warning)' : 'var(--danger)'));
        var globalGradeWeightCls = sr.eval.isDefinitive ? 'is-definitive' : 'is-provisional';
        var globalGradeTitle = sr.eval.hasManualGrade
          ? ('Nota definitiva modificada por el profesor · Calculada por porcentajes: ' + fmt(sr.eval.calculatedGrade, 2))
          : (sr.eval.isDefinitive
            ? 'Nota final definitiva'
            : (sr.eval.hasExpected ? 'Nota provisional (incluye notas esperadas)' : 'Nota provisional (asignatura en curso)'));

        tableRowsHtml +=
          '<tr>' +
            '<td>' +
              '<button class="subject-link-btn" data-jump-subject="' + esc(sr.subject.id) + '" data-jump-q="' + esc(qr.quarter.id) + '">' +
                renderDiffDot(sr.subject.difficultyColor, null) +
                '<span>' + esc(sr.subject.name) + '</span>' +
              '</button>' +
              ' ' + renderCategoryBadge(sr.subject.category, true) +
              (sr.compInvalid ? ' <span class="badge badge-danger" style="font-size:0.64rem;padding:1px 5px;">No compensable</span>' : '') +
            '</td>' +
            '<td class="num global-grade-cell ' + globalGradeWeightCls + '" style="color:' + gradeColor + ';" title="' + esc(globalGradeTitle) + '">' +
              fmt(sr.grade, 2) +
              (sr.eval.hasManualGrade ? ' <span class="badge badge-bonus" style="font-size:0.62rem;padding:1px 5px;">Profe</span>' : '') +
            '</td>' +
            '<td style="text-align:center;">' +
              (appMode === 'edit'
                ? '<input type="checkbox" data-toggle-comp="' + esc(sr.subject.id) + '" ' + (sr.subject.compensated ? 'checked' : '') + ' ' + (compDisabled ? 'disabled title="Compensable entre ' + s.compMinGrade + ' y ' + s.passGrade + '"' : 'title="Compensar asignatura"') + ' style="width:15px;height:15px;accent-color:var(--comp);cursor:' + (compDisabled ? 'not-allowed' : 'pointer') + ';" />'
                : (sr.subject.compensated
                    ? '<span class="badge badge-comp" style="font-size:0.68rem;padding:1px 6px;" title="Desbloquea el candado inferior para editar compensaciones">✓</span>'
                    : '<span style="color:var(--text-muted);" title="Desbloquea el candado inferior para editar compensaciones">—</span>')) +
            '</td>' +
            '<td class="num">' + sr.credits + '</td>' +
            '<td>' + renderStatusBadge(sr) + '</td>' +
            '<td class="num">' + sr.approvedCredits + '</td>' +
            '<td class="num" style="text-align:center;">' +
              ((sr.subject.enrollments || 1) >= 2
                ? '<span class="badge badge-danger num" title="Repetición (' + sr.subject.enrollments + 'ª matrícula)">' + sr.subject.enrollments + 'ª</span>'
                : '<span style="color:var(--text-muted);">1</span>') +
            '</td>' +
          '</tr>';
      }

      var hasRepeatsInQ = qr.subjects.some(function (x) { return (x.subject.enrollments || 1) >= 2; });
      tableRowsHtml +=
        '<tr class="quarter-summary-row">' +
          '<td>Resumen ' + esc(qr.quarter.name) + '</td>' +
          '<td class="num">' + fmt(qr.gpa, 2) + '</td>' +
          '<td class="num" style="text-align:center;">' + qr.compCount + '</td>' +
          '<td class="num">' + qr.totalCredits + '</td>' +
          '<td class="num">' + qr.passedCount + '/' + qr.totalSubjects + '</td>' +
          '<td class="num">' + qr.approvedCredits + '</td>' +
          '<td class="num" style="text-align:center;' + (hasRepeatsInQ ? 'color:var(--danger);' : '') + '">' + qr.enrollments + '</td>' +
        '</tr>';
    }

    function renderCompSlots(used, max) {
      var totalSlots = Math.max(used, max, 1);
      var sHtml = '<div class="comp-slots">';
      if (max === 0 && used === 0) {
        sHtml += '<span style="font-size:0.74rem;color:var(--text-muted);">Bloqueadas hasta media de fase ≥ ' + s.passGrade.toFixed(1) + '</span>';
      } else {
        for (var i = 0; i < totalSlots; i++) {
          var cls = i < used ? (i >= max ? 'over' : 'used') : '';
          sHtml += '<div class="comp-slot ' + cls + '"></div>';
        }
      }
      sHtml += '</div>';
      return sHtml;
    }

    var extrasHtml = '';
    if (!state.extraCredits.length) {
      extrasHtml = '<div style="font-size:0.81rem;color:var(--text-muted);padding:6px 0;">Sin créditos extra añadidos.</div>';
    } else {
      for (var i = 0; i < state.extraCredits.length; i++) {
        var ec = state.extraCredits[i];
        extrasHtml +=
          '<div class="extra-credit-row">' +
            '<span>' + esc(ec.name) + '</span>' +
            '<div style="display:flex;align-items:center;gap:6px;">' +
              '<span class="badge badge-bonus num">+' + ec.credits + ' cr</span>' +
              '<button class="icon-btn danger edit-only-control" data-del-extra="' + esc(ec.id) + '" title="Eliminar crédito extra" style="width:24px;height:24px;">✕</button>' +
            '</div>' +
          '</div>';
      }
    }

    return (
      '<div class="page-header">' +
        '<div class="page-title-group">' +
          '<h1>Resumen Global</h1>' +
          '<p class="page-subtitle">Medias ponderadas, progreso del grado, compensaciones y estado de cada cuatrimestre.</p>' +
        '</div>' +
        '<div class="page-actions">' +
          '<label class="toggle-pill" title="Si está desactivado, el último cuatrimestre (' + esc(lastQ) + ') no penaliza tu media consolidada mientras está en curso">' +
            '<input type="checkbox" id="toggle-include-last-q" ' + (s.includeLastQuarterInGPA ? 'checked' : '') + ' />' +
            '<span class="switch"></span>' +
            '<span>Incluir último Q (' + esc(lastQ || '—') + ')</span>' +
          '</label>' +
          '<button class="btn btn-secondary btn-sm" id="btn-go-finals">Calculadora Finales</button>' +
          '<button class="btn btn-primary btn-sm edit-only-control" id="btn-global-add-subject">+ Añadir Asignatura</button>' +
        '</div>' +
      '</div>' +

      bannersHtml +

      '<div class="kpi-grid">' +
        '<div class="kpi-card hero">' +
          '<div class="kpi-label"><span>Media Ponderada</span><span class="num" style="opacity:0.85;font-size:0.71rem;">' + (s.includeLastQuarterInGPA ? 'Con ' + esc(lastQ) : 'Sin ' + esc(lastQ)) + '</span></div>' +
          '<div class="kpi-value">' + fmt(evalData.globalGPA, 3) + '</div>' +
          '<div class="kpi-sub"><span>F. Inicial: <strong class="num">' + fmt(evalData.phase1GPA, 3) + '</strong></span><span>·</span><span>F. Final: <strong class="num">' + fmt(evalData.phase2GPA, 3) + '</strong></span></div>' +
        '</div>' +

        '<div class="kpi-card">' +
          '<div class="kpi-label"><span>Créditos Aprobados</span><span class="badge badge-bonus num">' + pctStr + '</span></div>' +
          '<div class="kpi-value">' + (evalData.anyCompExceeded ? '--' : evalData.totalApprovedCredits.toFixed(1)) + '<span style="font-size:0.95rem;color:var(--text-muted);font-weight:500;"> / ' + evalData.totalDegreeCredits + '</span></div>' +
          '<div class="kpi-sub"><span>' + evalData.totalSubjectApprovedCredits + ' asig.</span><span>+</span><span>' + evalData.extraCreditsSum + ' extra</span></div>' +
        '</div>' +

        '<div class="kpi-card">' +
          '<div class="kpi-label"><span>Asignaturas Aprobadas</span></div>' +
          '<div class="kpi-value">' + evalData.totalPassedSubjects + '<span style="font-size:0.95rem;color:var(--text-muted);font-weight:500;"> / ' + evalData.totalSubjectsCount + '</span></div>' +
          '<div class="kpi-sub">' +
            (evalData.pendingSubjectsCount > 0
              ? '<span class="badge badge-warning">' + evalData.pendingSubjectsCount + ' en curso</span>'
              : '<span class="badge badge-success">Todas evaluadas</span>') +
          '</div>' +
        '</div>' +

        '<div class="kpi-card">' +
          '<div class="kpi-label"><span>Compensaciones</span></div>' +
          '<div class="kpi-value">' + (evalData.phase1CompUsed + evalData.phase2CompUsed) + '<span style="font-size:0.95rem;color:var(--text-muted);font-weight:500;"> / ' + (evalData.phase1CompMax + evalData.phase2CompMax) + '</span></div>' +
          '<div class="kpi-sub"><span>F1: <strong class="num">' + evalData.phase1CompUsed + '/' + evalData.phase1CompMax + '</strong></span><span>·</span><span>F2: <strong class="num">' + evalData.phase2CompUsed + '/' + evalData.phase2CompMax + '</strong></span></div>' +
        '</div>' +
      '</div>' +

      '<div class="card progress-card">' +
        '<div class="progress-header">' +
          '<h2 class="card-title">Progreso del Grado (' + evalData.totalDegreeCredits + ' ECTS)</h2>' +
          '<span class="num" style="font-weight:700;font-size:0.92rem;color:' + barColor + ';">' +
            (evalData.anyCompExceeded ? 'Bloqueado (exceso compensaciones)' : evalData.totalApprovedCredits.toFixed(1) + ' / ' + evalData.totalDegreeCredits + ' cr (' + pctStr + ')') +
          '</span>' +
        '</div>' +
        '<div class="progress-track-lg">' +
          '<div class="progress-fill-lg" style="width:' + (evalData.anyCompExceeded ? '100' : (evalData.degreeProgress * 100).toFixed(2)) + '%;background:' + barColor + ';"></div>' +
        '</div>' +
        '<div class="progress-scale"><span>0%</span><span>25%</span><span>50%</span><span>75%</span><span>100%</span></div>' +
      '</div>' +

      '<div class="dashboard-two-col">' +
        '<div class="card">' +
          '<div class="card-header">' +
            '<h2 class="card-title">Expediente por Cuatrimestre</h2>' +
            '<span style="font-size:0.76rem;color:var(--text-muted);">Pulsa una asignatura para ir a sus notas</span>' +
          '</div>' +
          '<div class="global-table-wrap">' +
            '<table class="data-table">' +
              '<thead><tr><th>Asignatura</th><th>Nota</th><th style="text-align:center;">Comp.</th><th>Cr.</th><th>Estado</th><th>Apr.</th><th>M</th></tr></thead>' +
              '<tbody>' + tableRowsHtml + '</tbody>' +
            '</table>' +
          '</div>' +
        '</div>' +

        '<div style="display:flex;flex-direction:column;gap:16px;">' +
          '<div class="card">' +
            '<div class="card-header">' +
              '<h2 class="card-title">Compensaciones</h2>' +
              '<span class="badge badge-comp">Nota ≥ ' + s.compMinGrade.toFixed(1) + '</span>' +
            '</div>' +
            '<div class="comp-box ' + (evalData.phase1CompExceeded ? 'error' : '') + '">' +
              '<div class="comp-box-head"><strong style="font-size:0.84rem;">Fase Inicial (F1)</strong><span class="num" style="font-weight:700;">' + evalData.phase1CompUsed + ' / ' + evalData.phase1CompMax + '</span></div>' +
              '<div style="font-size:0.74rem;color:var(--text-secondary);">Media F1: <strong class="num">' + fmt(evalData.phase1GPA, 3) + '</strong></div>' +
              renderCompSlots(evalData.phase1CompUsed, evalData.phase1CompMax) +
            '</div>' +
            '<div class="comp-box ' + (evalData.phase2CompExceeded ? 'error' : '') + '" style="margin-bottom:0;">' +
              '<div class="comp-box-head"><strong style="font-size:0.84rem;">Fase Final (F2)</strong><span class="num" style="font-weight:700;">' + evalData.phase2CompUsed + ' / ' + evalData.phase2CompMax + '</span></div>' +
              '<div style="font-size:0.74rem;color:var(--text-secondary);">Media F2: <strong class="num">' + fmt(evalData.phase2GPA, 3) + '</strong></div>' +
              renderCompSlots(evalData.phase2CompUsed, evalData.phase2CompMax) +
            '</div>' +
          '</div>' +

          '<div class="card">' +
            '<div class="card-header">' +
              '<h2 class="card-title">Créditos Extra</h2>' +
              '<button class="btn btn-xs btn-secondary edit-only-control" id="btn-add-extra-credit">+ Añadir</button>' +
            '</div>' +
            extrasHtml +
          '</div>' +

          '<div class="card">' +
            '<div class="card-header"><h2 class="card-title">Distribución de Créditos</h2></div>' +
            Charts.renderCreditsDonut(evalData) +
            '<div class="cat-credits-strip">' +
              '<span class="badge badge-cat-obligatoria num">Obligatorias: ' + (evalData.creditsByCategory.obligatoria || 0) + ' cr</span>' +
              '<span class="badge badge-cat-optativa num">Optativas: ' + (evalData.creditsByCategory.optativa || 0) + ' cr</span>' +
              '<span class="badge badge-cat-proyecto num">Proyecto: ' + (evalData.creditsByCategory.proyecto || 0) + ' cr</span>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div class="charts-grid">' +
        '<div class="card">' +
          '<div class="card-header">' +
            '<h2 class="card-title">Notas por Asignatura</h2>' +
            '<div style="display:flex;gap:10px;font-size:0.73rem;color:var(--text-muted);">' +
              '<span style="color:var(--comp);">--- ' + s.compMinGrade + ' Comp.</span>' +
              '<span style="color:var(--success);">--- ' + s.passGrade + ' Aprob.</span>' +
            '</div>' +
          '</div>' +
          '<div class="chart-box">' + Charts.renderSubjectsBarChart(evalData, s) + '</div>' +
        '</div>' +
        '<div class="card">' +
          '<div class="card-header"><h2 class="card-title">Evolución por Cuatrimestre</h2></div>' +
          '<div class="chart-box">' + Charts.renderQuarterEvolutionChart(evalData) + '</div>' +
        '</div>' +
      '</div>'
    );
  }

  // =========================================================================
  // VIEW 2: Finals Calculator & What-If Simulator (with Custom Colors!)
  // =========================================================================

  function renderSimBannerHtml() {
    if (!hasActiveSimulation()) return '';
    var stateWithLast = clone(state);
    stateWithLast.settings.includeLastQuarterInGPA = true;
    var realAll = Engine.evaluateAll(stateWithLast);
    var simAll = Engine.evaluateAll(stateWithLast, simOverrides);
    var lastRealQ = realAll.quarters[realAll.quarters.length - 1];
    var lastSimQ = simAll.quarters[simAll.quarters.length - 1];
    var gpaDelta = simAll.globalGPA - realAll.globalGPA;

    return (
      '<div class="sim-banner">' +
        '<div>' +
          '<div style="font-weight:700;color:var(--accent);font-size:0.88rem;margin-bottom:5px;">🧪 Simulador activo (notas reales sin modificar)</div>' +
          '<div class="sim-impact-metrics">' +
            (lastSimQ ? '<div class="sim-metric"><span>Media ' + esc(lastSimQ.quarter.name) + '</span><strong>' + fmt(lastRealQ.gpa, 2) + ' → <span style="color:var(--accent);">' + fmt(lastSimQ.gpa, 2) + '</span></strong></div>' : '') +
            '<div class="sim-metric"><span>Media Global</span><strong>' + fmt(realAll.globalGPA, 3) + ' → <span style="color:var(--accent);">' + fmt(simAll.globalGPA, 3) + '</span> <small style="font-size:0.74rem;color:' + (gpaDelta >= 0 ? 'var(--success)' : 'var(--danger)') + ';">(' + (gpaDelta >= 0 ? '+' : '') + fmt(gpaDelta, 3) + ')</small></strong></div>' +
            '<div class="sim-metric"><span>Créditos Apr.</span><strong>' + realAll.totalApprovedCredits.toFixed(1) + ' → <span style="color:var(--success);">' + simAll.totalApprovedCredits.toFixed(1) + '</span></strong></div>' +
            '<div class="sim-metric"><span>Comp. F2</span><strong>' + simAll.phase2CompUsed + ' / ' + simAll.phase2CompMax + '</strong></div>' +
          '</div>' +
        '</div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
          '<button class="btn btn-sm btn-secondary" id="btn-sim-reset">Resetear</button>' +
          (offlineReadOnly ? '' : '<button class="btn btn-sm btn-primary" id="btn-sim-apply">Guardar como reales</button>') +
        '</div>' +
      '</div>'
    );
  }

  function computeFinalsCardData(srItem, subSim, passG, compG) {
    var sub = srItem.subject;
    var resolved = resolveSubjectTarget(srItem);
    var otherSim = Object.assign({}, draftGrades[sub.id] || {});
    Object.keys(subSim || {}).forEach(function (nid) {
      otherSim[nid] = subSim[nid];
    });
    resolved.leafIds.forEach(function (tid) {
      delete otherSim[tid];
    });
    return {
      resolved: resolved,
      reqPass: Engine.solveRequiredScore(sub, resolved.leafIds, passG, otherSim),
      reqComp: Engine.solveRequiredScore(sub, resolved.leafIds, compG, otherSim),
      reqCustom: showCustomTarget ? Engine.solveRequiredScore(sub, resolved.leafIds, customTargetGrade, otherSim) : null
    };
  }

  function renderFinalsSummaryRowCells(srItem, calc, fc) {
    var sub = srItem.subject;
    return (
      '<td>' +
        '<button class="subject-link-btn" data-jump-subject="' + esc(sub.id) + '" data-jump-q="' + esc(srItem.quarterId) + '">' +
          renderDiffDot(sub.difficultyColor, null) +
          '<span>' + esc(sub.name) + '</span>' +
          '<span class="badge badge-neutral" style="font-size:0.67rem;">' + esc(srItem.quarterName) + '</span>' +
        '</button>' +
      '</td>' +
      '<td class="num global-grade-cell ' + (srItem.eval.isDefinitive ? 'is-definitive' : 'is-provisional') + '">' + fmt(srItem.grade, 2) + '</td>' +
      '<td style="font-size:0.79rem;color:var(--text-secondary);">' + esc(calc.resolved.label) + '</td>' +
      '<td>' + formatReqPill(calc.reqPass, 'pass', false, fc, sub) + '</td>' +
      '<td>' + formatReqPill(calc.reqComp, 'comp', calc.reqPass.status === 'achieved', fc, sub) + '</td>' +
      (showCustomTarget ? '<td>' + formatReqPill(calc.reqCustom, 'custom', false, fc, sub) + '</td>' : '') +
      '<td>' + renderSubjectRoundingSelect(sub) + '</td>' +
      '<td class="num" style="color:var(--text-muted);">' + fmt(srItem.maxPossible, 2) + '</td>'
    );
  }

  function renderFinalsCardGradeInner(srItem, simSr, subSim, passG, compG) {
    var displayGrade = simSr.grade;
    var gradeCls = displayGrade >= passG ? 'pass' : (displayGrade >= compG ? 'comp' : (srItem.eval.hasPending ? 'warn' : 'fail'));
    var hasSubSim = Object.keys(subSim || {}).length > 0;
    return (
      '<span class="subject-grade-val ' + gradeCls + ' ' + ((!hasSubSim && srItem.eval.isDefinitive) ? 'is-definitive' : 'is-provisional') + '">' + fmt(displayGrade, 2) + '</span>' +
      (hasSubSim ? '<span class="subject-grade-sub" style="color:var(--accent);">simulada</span>' : '<span class="subject-grade-sub">/ 10</span>')
    );
  }

  function renderFinalsCardTargetsInner(sub, calc, fc, passG, compG) {
    return (
      renderTargetBox('Compensar (' + compG.toFixed(1) + ')', calc.reqComp, 'comp', calc.reqPass.status === 'achieved', fc, sub) +
      renderTargetBox('Aprobar (' + passG.toFixed(1) + ')', calc.reqPass, 'pass', false, fc, sub) +
      (showCustomTarget ? renderTargetBox('Objetivo (' + customTargetGrade.toFixed(1) + ')', calc.reqCustom, 'custom', false, fc, sub) : '')
    );
  }

  function renderFinalsView(realEval) {
    var s = state.settings;
    var fc = getFinalsColors();
    var isSim = hasActiveSimulation();
    var combinedOverrides = mergeOverrides(draftGrades, simOverrides);
    var simEval = isSim ? Engine.evaluateAll(state, combinedOverrides) : realEval;
    var passG = s.passGrade;
    var compG = s.compMinGrade;

    var subjectsList = [];
    for (var qi = 0; qi < realEval.quarters.length; qi++) {
      var qr = realEval.quarters[qi];
      for (var si = 0; si < qr.subjects.length; si++) {
        var sr = qr.subjects[si];
        if (finalsFilter === 'pending') {
          if (sr.eval.hasPending || sr.eval.hasExpected) subjectsList.push(sr);
        } else if (finalsFilter === 'last') {
          if (qi === realEval.quarters.length - 1) subjectsList.push(sr);
        } else if (finalsFilter === 'all') {
          subjectsList.push(sr);
        } else if (finalsFilter.indexOf('quarter:') === 0) {
          if (qr.quarter.id === finalsFilter.slice(8)) subjectsList.push(sr);
        }
      }
    }

    if (finalsFilter === 'pending' && subjectsList.length === 0 && realEval.quarters.length > 0) {
      subjectsList = realEval.quarters[realEval.quarters.length - 1].subjects.slice();
    }

    var filterOpts =
      '<option value="pending" ' + (finalsFilter === 'pending' ? 'selected' : '') + '>Pendientes y previstas (I)</option>' +
      '<option value="last" ' + (finalsFilter === 'last' ? 'selected' : '') + '>Último Q (' + esc(realEval.quarters.length ? realEval.quarters[realEval.quarters.length - 1].quarter.name : '') + ')</option>' +
      '<option value="all" ' + (finalsFilter === 'all' ? 'selected' : '') + '>Todas las asignaturas</option>';
    for (var i = 0; i < state.quarters.length; i++) {
      var q = state.quarters[i];
      var val = 'quarter:' + q.id;
      filterOpts += '<option value="' + esc(val) + '" ' + (finalsFilter === val ? 'selected' : '') + '>Solo ' + esc(q.name) + '</option>';
    }

    var simBannerHtml = '<div id="sim-banner-host">' + renderSimBannerHtml() + '</div>';

    var summaryRows = '';
    var cardsHtml = '';

    for (var idx = 0; idx < subjectsList.length; idx++) {
      var srItem = subjectsList[idx];
      var sub = srItem.subject;
      var simSr = simEval.subjectMap[sub.id] || srItem;
      var subSim = simOverrides[sub.id] || {};
      var leaves = srItem.eval.leaves;
      var pendingLeaves = srItem.eval.pendingLeaves;

      var calc = computeFinalsCardData(srItem, subSim, passG, compG);
      summaryRows += '<tr data-finals-summary-row="' + esc(sub.id) + '">' + renderFinalsSummaryRowCells(srItem, calc, fc) + '</tr>';

      var targetOptsHtml = buildTargetSelectOptions(srItem, calc.resolved.sel);
      var pendingRecs = srItem.eval.pendingRecoveries || [];
      var expectedLeaves = getExpectedLeaves(srItem);
      var condChoices = getConditionalChoices(srItem);
      var hasConditional = condChoices.length >= 2;
      var cardTab = hasConditional ? (finalsCardTab[sub.id] || 'sim') : 'sim';

      var sliderEntries = [];
      if (pendingLeaves.length > 0 || expectedLeaves.length > 0 || pendingRecs.length > 0) {
        pendingLeaves.forEach(function (pl) {
          sliderEntries.push({ key: pl.node.id, label: pl.label, weight: pl.node.weight, baseVal: pl.node.score, isExpected: false, isRecu: false });
        });
        expectedLeaves.forEach(function (el) {
          sliderEntries.push({ key: el.node.id, label: el.label, weight: el.node.weight, baseVal: el.baseScore, isExpected: true, isRecu: false });
        });
        pendingRecs.forEach(function (pr) {
          sliderEntries.push({ key: pr.key, label: pr.label, weight: pr.node.weight, baseVal: pr.node.recoveryScore, isExpected: false, isRecu: true });
        });
      } else if (leaves.length > 0) {
        var lastL = leaves[leaves.length - 1];
        sliderEntries.push({ key: lastL.node.id, label: lastL.label, weight: lastL.node.weight, baseVal: lastL.node.score, isExpected: false, isRecu: false });
      }

      var slidersHtml = '';
      for (var sli = 0; sli < sliderEntries.length; sli++) {
        var sl = sliderEntries[sli];
        var hasSimVal = Object.prototype.hasOwnProperty.call(subSim, sl.key) && Engine.isNum(subSim[sl.key]);
        var curVal = hasSimVal ? subSim[sl.key] : (Engine.isNum(sl.baseVal) ? sl.baseVal : 0);
        var valLabelHtml = hasSimVal
          ? '<span class="num sim-val-readout" style="color:var(--accent);">' + fmt(curVal, 1) + '</span>'
          : (sl.isExpected && Engine.isNum(sl.baseVal)
            ? '<span class="num sim-val-readout" style="color:var(--text-muted);font-style:italic;">Prev. ' + fmt(sl.baseVal, 1) + '</span>'
            : '<span class="num sim-val-readout" style="color:var(--text-muted);">Sin simular</span>');
        slidersHtml +=
          '<div class="sim-row">' +
            '<div class="sim-row-head">' +
              '<span style="display:inline-flex;align-items:center;gap:5px;flex-wrap:wrap;">' +
                '<span>Simular: ' + esc(sl.label) + '</span>' +
                (sl.isExpected ? '<span class="cond-tag cond-tag-exp" title="Nota prevista (I)"><i>I</i></span>' : '') +
                (sl.weight ? '<small style="color:var(--text-muted);">(' + sl.weight + '%)</small>' : '') +
              '</span>' +
              valLabelHtml +
            '</div>' +
            '<input type="range" class="sim-range" min="0" max="10" step="0.1" value="' + curVal + '" data-sim-sub="' + esc(sub.id) + '" data-sim-node="' + esc(sl.key) + '" />' +
          '</div>';
      }

      var bottomToolHtml = '';
      if (hasConditional) {
        bottomToolHtml =
          '<div class="card-mode-tabs">' +
            '<button type="button" class="card-mode-tab ' + (cardTab === 'sim' ? 'active' : '') + '" data-card-tab="sim" data-card-sub="' + esc(sub.id) + '">🎚️ Simulador</button>' +
            '<button type="button" class="card-mode-tab ' + (cardTab === 'cond' ? 'active' : '') + '" data-card-tab="cond" data-card-sub="' + esc(sub.id) + '">🔀 Nota condicionada' + (condChoices.length > 2 ? ' <span class="tab-mini-count">' + condChoices.length + '</span>' : '') + '</button>' +
          '</div>' +
          (cardTab === 'cond'
            ? renderConditionalPanel(srItem, condChoices, subSim, fc, passG, compG)
            : (slidersHtml ? '<div class="sim-slider-block">' + slidersHtml + '</div>' : ''));
      } else if (slidersHtml) {
        bottomToolHtml = '<div class="sim-slider-block">' + slidersHtml + '</div>';
      }

      var safeSubColor = safeHex(sub.difficultyColor, null);
      var subColorStyle = safeSubColor ? '--sub-color:' + safeSubColor + ';' : '';

      cardsHtml +=
        '<div class="final-card" style="' + subColorStyle + '">' +
          '<div class="final-card-head">' +
            '<div>' +
              '<div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">' +
                renderDiffDot(sub.difficultyColor, sub.id) +
                '<button class="subject-link-btn" style="font-size:1.02rem;font-family:var(--font-display);font-weight:700;" data-jump-subject="' + esc(sub.id) + '" data-jump-q="' + esc(srItem.quarterId) + '">' + esc(sub.name) + '</button>' +
                '<span class="badge badge-neutral">' + esc(srItem.quarterName) + ' · ' + sub.credits + ' cr</span>' +
              '</div>' +
              '<div style="font-size:0.75rem;color:var(--text-muted);margin-top:3px;">Acumulada: <strong class="num">' + fmt(srItem.grade, 2) + '</strong> · Mín: <strong class="num">' + fmt(srItem.minGuaranteed, 2) + '</strong> · Máx: <strong class="num">' + fmt(srItem.maxPossible, 2) + '</strong></div>' +
            '</div>' +
            '<div class="subject-grade-box" data-finals-card-grade="' + esc(sub.id) + '">' +
              renderFinalsCardGradeInner(srItem, simSr, subSim, passG, compG) +
            '</div>' +
          '</div>' +

          '<div style="display:flex;gap:8px;align-items:center;">' +
            '<select class="form-control" style="padding:5px 9px;font-size:0.8rem;flex:1;min-width:0;" data-target-select="' + esc(sub.id) + '">' + targetOptsHtml + '</select>' +
            renderSubjectRoundingSelect(sub) +
          '</div>' +

          '<div class="final-targets-grid ' + (showCustomTarget ? '' : 'two-cols') + '" data-finals-card-targets="' + esc(sub.id) + '">' +
            renderFinalsCardTargetsInner(sub, calc, fc, passG, compG) +
          '</div>' +

          bottomToolHtml +
        '</div>';
    }

    return (
      '<div class="page-header">' +
        '<div class="page-title-group">' +
          '<h1>Calculadora de Finales y Simulador</h1>' +
          '<p class="page-subtitle">Comprueba qué nota necesitas para compensar (' + compG.toFixed(1) + '), aprobar (' + passG.toFixed(1) + ') o llegar a tu objetivo.</p>' +
        '</div>' +
        '<div class="page-actions">' +
          '<select class="form-control" id="finals-filter-select" style="width:auto;min-width:195px;">' + filterOpts + '</select>' +
          '<label class="toggle-pill" title="Mostrar columna de nota objetivo personalizada">' +
            '<input type="checkbox" id="toggle-custom-target" ' + (showCustomTarget ? 'checked' : '') + ' />' +
            '<span class="switch"></span>' +
            '<span>Objetivo</span>' +
          '</label>' +
          (showCustomTarget
            ? '<div style="display:flex;align-items:center;gap:5px;background:var(--bg-surface);border:1px solid var(--border-default);padding:4px 9px;border-radius:9px;">' +
                '<span style="font-size:0.77rem;color:var(--text-secondary);font-weight:600;">Nota:</span>' +
                '<input type="number" id="custom-target-input" min="0" max="10" step="0.5" value="' + customTargetGrade + '" class="inline-num-input" style="width:44px;text-align:center;" />' +
              '</div>'
            : '') +
        '</div>' +
      '</div>' +

      renderOfflineBanner() +
      renderEditBanner() +
      renderDraftBanner() +
      renderFinalsColorLegend(fc) +
      simBannerHtml +

      (subjectsList.length === 0
        ? '<div class="card empty-state"><h3>No hay asignaturas en este filtro</h3><p>Cambia el filtro superior para ver otras asignaturas.</p></div>'
        : (
          '<div class="card" style="margin-bottom:18px;">' +
            '<div class="card-header">' +
              '<h2 class="card-title">Tabla Resumen — Notas Finales</h2>' +
            '</div>' +
            '<div class="global-table-wrap">' +
              '<table class="data-table">' +
                '<thead><tr><th>Asignatura</th><th>Actual</th><th>Evaluación</th><th>Aprobar (' + passG.toFixed(1) + ')</th><th>Compensar (' + compG.toFixed(1) + ')</th>' + (showCustomTarget ? '<th>Para ' + customTargetGrade.toFixed(1) + '</th>' : '') + '<th>Redondeo</th><th>Máx.</th></tr></thead>' +
                '<tbody>' + summaryRows + '</tbody>' +
              '</table>' +
            '</div>' +
          '</div>' +
          '<div class="finals-grid">' + cardsHtml + '</div>'
        )
      )
    );
  }

  /**
   * Collect all leaf evaluations currently marked as expected/forecast (`I`),
   * respecting unsaved draft changes in Normal Mode.
   */
  function getExpectedLeaves(sr) {
    var out = [];
    var leaves = sr.eval.leaves || [];
    var nodeMeta = sr.eval.nodeMeta || {};
    var subDraft = draftGrades[sr.subject.id] || {};
    for (var i = 0; i < leaves.length; i++) {
      var l = leaves[i];
      var meta = nodeMeta[l.node.id];
      if (meta && meta.isExpected) {
        var rawLeaf = Object.prototype.hasOwnProperty.call(subDraft, l.node.id) ? subDraft[l.node.id] : l.node.score;
        var baseScore = Engine.isNum(rawLeaf) ? rawLeaf : meta.rawScore;
        if (Engine.isNum(baseScore)) {
          out.push({
            node: l.node,
            path: l.path,
            label: l.label,
            baseScore: baseScore
          });
        }
      }
    }
    return out;
  }

  /**
   * Collect all pending items, expected (`I`) items, and pending recoveries
   * eligible for conditional grade analysis.
   */
  function getConditionalChoices(sr) {
    var choices = [];
    var finalIds = {};
    function markF(list, inF) {
      for (var i = 0; i < list.length; i++) {
        var n = list[i];
        var f = Boolean(inF || n.isFinal);
        if (n.children && n.children.length) markF(n.children, f);
        else if (f) finalIds[n.id] = true;
      }
    }
    markF(sr.subject.items || [], false);

    // 1. Pending leaves (not yet graded)
    (sr.eval.pendingLeaves || []).forEach(function (pl) {
      choices.push({
        key: pl.node.id,
        label: pl.label,
        shortLabel: pl.node.name,
        parentLabel: (pl.path && pl.path.length > 1) ? pl.path.slice(0, -1).join(' › ') : '',
        weight: pl.node.weight || 0,
        isFinal: Boolean(finalIds[pl.node.id]),
        isRecu: false,
        isExpected: false,
        baseScore: null
      });
    });

    // 2. Expected (I) leaves (tentative / forecast scores marked with I)
    getExpectedLeaves(sr).forEach(function (el) {
      choices.push({
        key: el.node.id,
        label: el.label,
        shortLabel: el.node.name,
        parentLabel: (el.path && el.path.length > 1) ? el.path.slice(0, -1).join(' › ') : '',
        weight: el.node.weight || 0,
        isFinal: Boolean(finalIds[el.node.id]),
        isRecu: false,
        isExpected: true,
        baseScore: el.baseScore
      });
    });

    // 3. Pending recoveries
    (sr.eval.pendingRecoveries || []).forEach(function (pr) {
      choices.push({
        key: pr.key,
        label: pr.label,
        shortLabel: pr.node.name + ' (Recu)',
        parentLabel: (pr.path && pr.path.length > 1) ? pr.path.slice(0, -1).join(' › ') : '',
        weight: pr.node.weight || 0,
        isFinal: false,
        isRecu: true,
        isExpected: false,
        baseScore: null
      });
    });

    // Disambiguate displayName if two choices share the same shortLabel across groups
    var nameCounts = {};
    choices.forEach(function (c) { nameCounts[c.shortLabel] = (nameCounts[c.shortLabel] || 0) + 1; });
    choices.forEach(function (c) {
      c.displayName = (nameCounts[c.shortLabel] > 1 && c.parentLabel) ? c.label : c.shortLabel;
    });

    return choices;
  }

  function ensureConditionalState(subId, choices, subSim) {
    var cur = conditionalState[subId];
    var keys = choices.map(function (c) { return c.key; });
    var st = cur;

    if (!st || keys.indexOf(st.givenKey) === -1 || keys.indexOf(st.solveKey) === -1 || st.givenKey === st.solveKey) {
      // Default solveKey (B): pending Final > expected Final > highest-weight pending > highest-weight
      var solveChoice = choices.find(function (c) { return c.isFinal && !c.isExpected; })
        || choices.find(function (c) { return c.isFinal; })
        || choices.slice().sort(function (a, b) {
          if (a.isExpected !== b.isExpected) return a.isExpected ? 1 : -1;
          return (b.weight || 0) - (a.weight || 0);
        })[0];

      // Default givenKey (A): pending Recu > highest-weight expected (I) > highest-weight other
      var others = choices.filter(function (c) { return c.key !== solveChoice.key; });
      var givenChoice = others.find(function (c) { return c.isRecu; })
        || others.filter(function (c) { return c.isExpected; }).sort(function (a, b) { return (b.weight || 0) - (a.weight || 0); })[0]
        || others.slice().sort(function (a, b) { return (b.weight || 0) - (a.weight || 0); })[0];

      var initScore = 7.0;
      if (subSim && Engine.isNum(subSim[givenChoice.key])) {
        initScore = Engine.clamp(subSim[givenChoice.key], 0, 10);
      } else if (givenChoice.isExpected && Engine.isNum(givenChoice.baseScore)) {
        initScore = Engine.clamp(givenChoice.baseScore, 0, 10);
      }

      st = {
        givenKey: givenChoice.key,
        solveKey: solveChoice.key,
        givenScore: initScore,
        otherScores: {},
        otherTouched: {}
      };
      conditionalState[subId] = st;
    }

    if (!st.otherScores || typeof st.otherScores !== 'object') st.otherScores = {};
    if (!st.otherTouched || typeof st.otherTouched !== 'object') st.otherTouched = {};

    // Remove keys that are no longer among eligible choices
    var validSet = {};
    choices.forEach(function (c) { validSet[c.key] = true; });
    Object.keys(st.otherScores).forEach(function (k) {
      if (!validSet[k]) {
        delete st.otherScores[k];
        delete st.otherTouched[k];
      }
    });

    // Keep untouched extra items synced to Simulator or their expected (I) score
    choices.forEach(function (c) {
      if (c.key === st.givenKey || c.key === st.solveKey) return;
      if (!st.otherTouched[c.key]) {
        if (subSim && Engine.isNum(subSim[c.key])) {
          st.otherScores[c.key] = Engine.clamp(subSim[c.key], 0, 10);
        } else if (c.isExpected && Engine.isNum(c.baseScore)) {
          st.otherScores[c.key] = Engine.clamp(c.baseScore, 0, 10);
        } else {
          st.otherScores[c.key] = null;
        }
      }
    });

    return st;
  }

  function renderCondChoiceTags(c) {
    var html = '';
    if (c.isFinal) html += '<span class="cond-tag cond-tag-final">FINAL</span>';
    if (c.isExpected) html += '<span class="cond-tag cond-tag-exp" title="Nota prevista (marcada con I)"><i>I</i> ' + fmt(c.baseScore, 1) + '</span>';
    else if (c.isRecu) html += '<span class="cond-tag cond-tag-recu">Recu</span>';
    else html += '<span class="cond-tag cond-tag-pend">Pend.</span>';
    if (c.weight) html += '<span class="cond-tag cond-tag-weight">' + c.weight + '%</span>';
    return html;
  }

  function formatCondOptionText(c) {
    var base = c.parentLabel ? (c.parentLabel + ' › ' + c.shortLabel) : c.shortLabel;
    var suffix = [];
    if (c.weight) suffix.push(c.weight + '%');
    if (c.isExpected) suffix.push('I ' + fmt(c.baseScore, 1));
    return suffix.length ? (base + ' (' + suffix.join(' · ') + ')') : base;
  }

  function renderConditionalOutputHtml(sr, choices, st, subSim, fc, passG, compG) {
    var sub = sr.subject;
    var givenChoice = choices.find(function (c) { return c.key === st.givenKey; }) || choices[0];
    var solveChoice = choices.find(function (c) { return c.key === st.solveKey; }) || choices[1];
    var otherChoices = choices.filter(function (c) { return c.key !== st.givenKey && c.key !== st.solveKey; });

    function buildBaseOvFor(givenVal) {
      var ov = Object.assign({}, draftGrades[sub.id] || {});
      Object.keys(subSim || {}).forEach(function (k) {
        if (k !== st.givenKey && k !== st.solveKey) ov[k] = subSim[k];
      });
      // Apply every extra evaluation's simulated value (number or explicit null = pending)
      otherChoices.forEach(function (oc) {
        var v = st.otherScores[oc.key];
        ov[oc.key] = Engine.isNum(v) ? v : null;
      });
      ov[st.givenKey] = givenVal;
      delete ov[st.solveKey];
      return ov;
    }

    var liveOv = buildBaseOvFor(st.givenScore);
    var cReqPass = Engine.solveRequiredScore(sub, [st.solveKey], passG, liveOv);
    var cReqComp = Engine.solveRequiredScore(sub, [st.solveKey], compG, liveOv);
    var cReqCustom = showCustomTarget ? Engine.solveRequiredScore(sub, [st.solveKey], customTargetGrade, liveOv) : null;

    var fixedExtrasList = [];
    otherChoices.forEach(function (oc) {
      var val = st.otherScores[oc.key];
      if (Engine.isNum(val)) {
        fixedExtrasList.push('<strong>' + esc(oc.displayName) + ' = ' + fmt(val, 1) + '</strong>');
      }
    });

    // Dynamic natural-language summary of the exact scenario being evaluated
    var extrasSummaryHtml = '';
    if (fixedExtrasList.length > 0) {
      extrasSummaryHtml = ' <span class="cond-sentence-extras">con ' + fixedExtrasList.join(', ') + '</span>';
    } else if (otherChoices.length > 0) {
      extrasSummaryHtml = ' <span class="cond-sentence-extras">(resto pendientes)</span>';
    }

    var sentenceBannerHtml =
      '<div class="cond-sentence-banner">' +
        'Si sacas <strong class="num cond-hl-score">' + fmt(st.givenScore, 1) + '</strong> en <strong>' + esc(givenChoice.displayName) + '</strong>' +
        extrasSummaryHtml +
        ' <span class="cond-arrow">→</span> en <strong>' + esc(solveChoice.displayName) + '</strong> necesitas:' +
      '</div>';

    // Insight strip when Item B (solveChoice) ALREADY has an expected (I) grade!
    var solveExpectedInsightHtml = '';
    if (solveChoice.isExpected && Engine.isNum(solveChoice.baseScore)) {
      var expB = solveChoice.baseScore;
      if (cReqPass.status === 'achieved') {
        solveExpectedInsightHtml =
          '<div class="cond-expected-insight good">✨ Con este escenario ya apruebas incluso con un 0 en <strong>' + esc(solveChoice.displayName) + '</strong> (tu prevista <i>I</i>: <strong class="num">' + fmt(expB, 1) + '</strong>).</div>';
      } else if (cReqPass.status === 'impossible') {
        solveExpectedInsightHtml =
          '<div class="cond-expected-insight warn">⚠️ Con este escenario no llegas al ' + passG.toFixed(1) + ' ni con un 10 en <strong>' + esc(solveChoice.displayName) + '</strong> (máx. <strong class="num">' + fmt(cReqPass.maxGrade, 2) + '</strong>).</div>';
      } else {
        var deltaB = expB - cReqPass.required;
        if (deltaB >= -1e-6) {
          solveExpectedInsightHtml =
            '<div class="cond-expected-insight good">✅ Tu prevista <i>I</i> en <strong>' + esc(solveChoice.displayName) + '</strong> (<strong class="num">' + fmt(expB, 1) + '</strong>) alcanza el <strong class="num">' + fmtReq(cReqPass.required, sub) + '</strong> necesario <span class="num">(+' + fmt(Math.max(0, deltaB), 2) + ')</span>.</div>';
        } else {
          solveExpectedInsightHtml =
            '<div class="cond-expected-insight warn">📉 Tu prevista <i>I</i> en <strong>' + esc(solveChoice.displayName) + '</strong> (<strong class="num">' + fmt(expB, 1) + '</strong>) queda a <strong class="num">' + fmt(-deltaB, 2) + ' pts</strong> del <strong class="num">' + fmtReq(cReqPass.required, sub) + '</strong> para aprobar.</div>';
        }
      }
    }

    // Build 0..10 scenario matrix (0, 2, 4, 5, 6, 7, 8, 9, 10)
    var steps = [0, 2, 4, 5, 6, 7, 8, 9, 10];
    var headCols = '';
    var passCols = '';
    var compCols = '';
    var customCols = '';

    for (var i = 0; i < steps.length; i++) {
      var gv = steps[i];
      var stepOv = buildBaseOvFor(gv);
      var sPass = Engine.solveRequiredScore(sub, [st.solveKey], passG, stepOv);
      var sComp = Engine.solveRequiredScore(sub, [st.solveKey], compG, stepOv);
      var sCust = showCustomTarget ? Engine.solveRequiredScore(sub, [st.solveKey], customTargetGrade, stepOv) : null;
      var isAct = Math.abs(st.givenScore - gv) < 0.05;
      var colCls = isAct ? ' cond-col-active' : '';

      headCols += '<th class="' + colCls.trim() + '"><button type="button" class="cond-step-btn ' + (isAct ? 'active' : '') + '" data-cond-step="' + gv + '" data-cond-sub="' + esc(sub.id) + '">' + gv + '</button></th>';

      var pHex = resolveFinalsHex(sPass, 'pass', false, fc);
      var cHex = resolveFinalsHex(sComp, 'comp', sPass.status === 'achieved', fc);
      var pText = sPass.status === 'achieved' ? '✓' : (sPass.status === 'impossible' ? '>10' : fmtReq(sPass.required, sub));
      var cText = (sPass.status === 'achieved' || sComp.status === 'achieved') ? '✓' : (sComp.status === 'impossible' ? '>10' : fmtReq(sComp.required, sub));

      passCols += '<td class="cond-cell-clickable' + colCls + '" data-cond-step="' + gv + '" data-cond-sub="' + esc(sub.id) + '" style="' + pillStyleFromHex(pHex) + '" title="Si sacas ' + gv + ' en ' + esc(givenChoice.displayName) + ' → necesitas ' + pText + ' en ' + esc(solveChoice.displayName) + ' para aprobar">' + pText + '</td>';
      compCols += '<td class="cond-cell-clickable' + colCls + '" data-cond-step="' + gv + '" data-cond-sub="' + esc(sub.id) + '" style="' + pillStyleFromHex(cHex) + '" title="Si sacas ' + gv + ' en ' + esc(givenChoice.displayName) + ' → necesitas ' + cText + ' en ' + esc(solveChoice.displayName) + ' para compensar">' + cText + '</td>';

      if (showCustomTarget && sCust) {
        var uHex = resolveFinalsHex(sCust, 'custom', false, fc);
        var uText = sCust.status === 'achieved' ? '✓' : (sCust.status === 'impossible' ? '>10' : fmtReq(sCust.required, sub));
        customCols += '<td class="cond-cell-clickable' + colCls + '" data-cond-step="' + gv + '" data-cond-sub="' + esc(sub.id) + '" style="' + pillStyleFromHex(uHex) + '" title="Si sacas ' + gv + ' en ' + esc(givenChoice.displayName) + ' → necesitas ' + uText + ' en ' + esc(solveChoice.displayName) + ' para llegar a ' + customTargetGrade.toFixed(1) + '">' + uText + '</td>';
      }
    }

    var applySolveVal = cReqPass.status === 'achieved' ? 0 : (cReqPass.status === 'needed' ? Math.round(cReqPass.required * 100) / 100 : 10);

    return (
      '<div class="cond-result-section">' +
        sentenceBannerHtml +
        '<div class="cond-results-row ' + (showCustomTarget ? 'three-cols' : '') + '">' +
          renderTargetBox('Compensar (' + compG.toFixed(1) + ')', cReqComp, 'comp', cReqPass.status === 'achieved', fc, sub) +
          renderTargetBox('Aprobar (' + passG.toFixed(1) + ')', cReqPass, 'pass', false, fc, sub) +
          (showCustomTarget ? renderTargetBox('Objetivo (' + customTargetGrade.toFixed(1) + ')', cReqCustom, 'custom', false, fc, sub) : '') +
        '</div>' +
        solveExpectedInsightHtml +
      '</div>' +

      '<div class="cond-matrix-section">' +
        '<div class="cond-matrix-caption">📊 Escenarios rápidos · pulsa una nota de <strong>' + esc(givenChoice.displayName) + '</strong> para probarla:</div>' +
        '<div class="cond-matrix-wrap">' +
          '<table class="cond-matrix">' +
            '<thead><tr><th class="cond-th-corner">Si ' + esc(givenChoice.displayName.slice(0, 12)) + '</th>' + headCols + '</tr></thead>' +
            '<tbody>' +
              '<tr><td class="cond-row-label">Aprobar (' + passG.toFixed(0) + ')</td>' + passCols + '</tr>' +
              '<tr><td class="cond-row-label">Comp. (' + compG.toFixed(0) + ')</td>' + compCols + '</tr>' +
              (showCustomTarget ? '<tr><td class="cond-row-label">Obj. (' + customTargetGrade.toFixed(1) + ')</td>' + customCols + '</tr>' : '') +
            '</tbody>' +
          '</table>' +
        '</div>' +
      '</div>' +

      '<div class="cond-footer-bar">' +
        '<button type="button" class="btn btn-xs btn-primary cond-sim-handoff-btn" data-cond-to-sim="' + esc(sub.id) + '" data-cond-bv="' + applySolveVal + '" title="Cargar esta combinación completa en el Simulador para ver su efecto en tu media global y créditos">' +
          '🧪 Cargar escenario en Simulador →' +
        '</button>' +
      '</div>'
    );
  }

  function renderConditionalPanel(sr, choices, subSim, fc, passG, compG) {
    var sub = sr.subject;
    var st = ensureConditionalState(sub.id, choices, subSim);
    var givenChoice = choices.find(function (c) { return c.key === st.givenKey; }) || choices[0];
    var solveChoice = choices.find(function (c) { return c.key === st.solveKey; }) || choices[1];
    var otherChoices = choices.filter(function (c) { return c.key !== st.givenKey && c.key !== st.solveKey; });

    var optsA = '';
    var optsB = '';
    choices.forEach(function (c) {
      var txt = formatCondOptionText(c);
      optsA += '<option value="' + esc(c.key) + '" ' + (c.key === st.givenKey ? 'selected' : '') + '>' + esc(txt) + '</option>';
      optsB += '<option value="' + esc(c.key) + '" ' + (c.key === st.solveKey ? 'selected' : '') + '>' + esc(txt) + '</option>';
    });

    // Quick preset chips for Item A (including Expected I chip if applicable!)
    var presetVals = [4, 5, 6, 7, 8, 9, 10];
    var presetsHtml = '';
    if (givenChoice.isExpected && Engine.isNum(givenChoice.baseScore)) {
      var expActive = Math.abs(st.givenScore - givenChoice.baseScore) < 0.05;
      presetsHtml +=
        '<button type="button" class="cond-chip cond-chip-exp ' + (expActive ? 'active' : '') + '" data-cond-step="' + givenChoice.baseScore + '" data-cond-sub="' + esc(sub.id) + '" title="Usar tu nota prevista actual">' +
          '<i>I</i> Prevista (' + fmt(givenChoice.baseScore, 1) + ')' +
        '</button>';
    }
    for (var pi = 0; pi < presetVals.length; pi++) {
      var pv = presetVals[pi];
      var pAct = Math.abs(st.givenScore - pv) < 0.05;
      presetsHtml +=
        '<button type="button" class="cond-chip ' + (pAct ? 'active' : '') + '" data-cond-step="' + pv + '" data-cond-sub="' + esc(sub.id) + '">' + pv + '</button>';
    }

    // Extra evaluations block (shown automatically when there are 3+ pending/expected/recu items)
    var othersHtml = '';
    if (otherChoices.length > 0) {
      var anyOtherTouched = false;
      var fixedCount = 0;
      var otherRowsHtml = '';

      otherChoices.forEach(function (oc) {
        var val = st.otherScores[oc.key];
        var hasVal = Engine.isNum(val);
        if (hasVal) fixedCount++;
        var defVal = (oc.isExpected && Engine.isNum(oc.baseScore)) ? oc.baseScore : null;
        if (st.otherTouched[oc.key] && (hasVal !== (defVal !== null) || (hasVal && defVal !== null && Math.abs(val - defVal) > 0.01))) {
          anyOtherTouched = true;
        }
        var tint = hasVal ? gradeTintClass(val) : '';
        var sliderVal = hasVal ? val : (oc.isExpected && Engine.isNum(oc.baseScore) ? oc.baseScore : 5);

        otherRowsHtml +=
          '<div class="cond-other-row ' + (hasVal ? 'is-fixed' : 'is-pending') + '">' +
            '<div class="cond-other-top">' +
              '<div class="cond-other-info">' +
                '<span class="cond-other-name">' +
                  (oc.parentLabel && oc.displayName === oc.shortLabel ? '<span class="cond-other-parent">' + esc(oc.parentLabel) + ' › </span>' : '') +
                  esc(oc.displayName) +
                '</span>' +
                '<div class="cond-tag-row">' + renderCondChoiceTags(oc) + '</div>' +
              '</div>' +
              '<div class="cond-other-value-group">' +
                '<input type="text" inputmode="decimal" class="cond-other-num num ' + tint + '" value="' + (hasVal ? fmt(val, 1) : '') + '" placeholder="Pend." data-cond-other-num="' + esc(sub.id) + '" data-cond-other-key="' + esc(oc.key) + '" aria-label="Nota simulada en ' + esc(oc.displayName) + '" />' +
                (hasVal
                  ? '<button type="button" class="cond-other-action-btn" data-cond-other-clear="' + esc(sub.id) + '" data-cond-other-key="' + esc(oc.key) + '" title="Dejar como pendiente (vacío)">✕</button>'
                  : (oc.isExpected && Engine.isNum(oc.baseScore)
                    ? '<button type="button" class="cond-other-restore-btn" data-cond-other-restore="' + esc(sub.id) + '" data-cond-other-key="' + esc(oc.key) + '" data-cond-restore-val="' + oc.baseScore + '" title="Restaurar nota prevista (' + fmt(oc.baseScore, 1) + ')"><i>I</i> ' + fmt(oc.baseScore, 1) + '</button>'
                    : '')) +
              '</div>' +
            '</div>' +
            '<input type="range" class="sim-range cond-other-slider ' + (hasVal ? '' : 'is-unset') + '" min="0" max="10" step="0.1" value="' + sliderVal + '" data-cond-other-slider="' + esc(sub.id) + '" data-cond-other-key="' + esc(oc.key) + '" title="Desliza para fijar una nota simulada en ' + esc(oc.displayName) + '" />' +
          '</div>';
      });

      var statusLabel = fixedCount === 0
        ? 'sin fijar (pendientes)'
        : (fixedCount === otherChoices.length
          ? (fixedCount === 1 ? '1 fijada' : fixedCount + ' fijadas')
          : (fixedCount + ' de ' + otherChoices.length + ' fijadas'));

      othersHtml =
        '<div class="cond-others-box" data-cond-others-box="' + esc(sub.id) + '">' +
          '<div class="cond-others-head">' +
            '<div class="cond-others-title">' +
              '<span>📌 Otras notas en juego</span>' +
              '<span class="cond-others-pill" data-cond-others-pill="' + esc(sub.id) + '">' + esc(statusLabel) + '</span>' +
            '</div>' +
            (anyOtherTouched
              ? '<button type="button" class="cond-mini-btn" data-cond-others-reset="' + esc(sub.id) + '" title="Restaurar las demás notas a sus previstas / pendientes">↺ Por defecto</button>'
              : '') +
          '</div>' +
          '<div class="cond-others-hint">Fija una nota a las demás evaluaciones para incluirlas en el cálculo (vacío = pendiente).</div>' +
          '<div class="cond-others-list">' + otherRowsHtml + '</div>' +
        '</div>';
    }

    var givenTint = gradeTintClass(st.givenScore);

    return (
      '<div class="cond-panel" data-cond-panel="' + esc(sub.id) + '">' +
        '<div class="cond-pair-row">' +
          '<div class="cond-role-box role-given">' +
            '<div class="cond-role-head">' +
              '<span class="cond-step-badge">1</span>' +
              '<span class="cond-role-title">Si saco en</span>' +
              '<div class="cond-tag-row">' + renderCondChoiceTags(givenChoice) + '</div>' +
            '</div>' +
            '<select class="form-control cond-select" data-cond-given-sel="' + esc(sub.id) + '">' + optsA + '</select>' +
          '</div>' +
          '<button type="button" class="cond-swap-btn" data-cond-swap="' + esc(sub.id) + '" title="Invertir: cambiar cuál supones y cuál calculas">⇄</button>' +
          '<div class="cond-role-box role-solve">' +
            '<div class="cond-role-head">' +
              '<span class="cond-step-badge solve">2</span>' +
              '<span class="cond-role-title">Necesito en</span>' +
              '<div class="cond-tag-row">' + renderCondChoiceTags(solveChoice) + '</div>' +
            '</div>' +
            '<select class="form-control cond-select" data-cond-solve-sel="' + esc(sub.id) + '">' + optsB + '</select>' +
          '</div>' +
        '</div>' +

        '<div class="cond-given-control">' +
          '<div class="cond-given-head">' +
            '<span class="cond-given-label">Supón que en <strong>' + esc(givenChoice.displayName) + '</strong> sacas:</span>' +
            '<div class="cond-num-wrap">' +
              '<input type="text" inputmode="decimal" class="cond-num-input num ' + givenTint + '" value="' + fmt(st.givenScore, 1) + '" data-cond-num="' + esc(sub.id) + '" aria-label="Nota supuesta en ' + esc(givenChoice.displayName) + '" />' +
              '<span class="cond-num-unit">/ 10</span>' +
            '</div>' +
          '</div>' +
          '<input type="range" class="sim-range" min="0" max="10" step="0.1" value="' + st.givenScore + '" data-cond-slider="' + esc(sub.id) + '" />' +
          '<div class="cond-presets-row" data-cond-presets="' + esc(sub.id) + '">' + presetsHtml + '</div>' +
        '</div>' +

        othersHtml +

        '<div class="cond-live-output" data-cond-live-output="' + esc(sub.id) + '">' +
          renderConditionalOutputHtml(sr, choices, st, subSim, fc, passG, compG) +
        '</div>' +
      '</div>'
    );
  }

  function resolveSubjectTarget(sr) {
    var sub = sr.subject;
    var leaves = sr.eval.leaves;
    var pendingLeaves = sr.eval.pendingLeaves;
    var pendingRecs = sr.eval.pendingRecoveries || [];
    var totalPendingCount = pendingLeaves.length + pendingRecs.length;
    var sel = targetSelectionBySubject[sub.id];

    if (!sel) {
      if (sr.primaryTarget && sr.primaryTarget.leafIds.length === 1) {
        sel = sr.primaryTarget.leafIds[0];
      } else if (totalPendingCount > 1) {
        sel = '__all_pending__';
      } else if (pendingRecs.length === 1) {
        sel = pendingRecs[0].key;
      } else if (sr.primaryTarget && sr.primaryTarget.leafIds.length > 0) {
        sel = sr.primaryTarget.leafIds[0];
      } else {
        sel = '';
      }
    }

    var leafIds = [];
    var label = 'Evaluación';
    if (sel === '__all_pending__' && totalPendingCount > 0) {
      leafIds = pendingLeaves.map(function (l) { return l.node.id; })
        .concat(pendingRecs.map(function (r) { return r.key; }));
      label = 'Todos los pendientes (' + totalPendingCount + ')';
    } else {
      var recMatch = pendingRecs.find(function (r) { return r.key === sel; });
      if (recMatch) {
        leafIds = [recMatch.key];
        label = recMatch.label + (recMatch.node.weight ? ' (' + recMatch.node.weight + '%)' : '');
      } else {
        var match = leaves.find(function (l) { return l.node.id === sel; });
        if (match) {
          leafIds = [match.node.id];
          label = match.label + (match.node.weight ? ' (' + match.node.weight + '%)' : '');
        }
      }
    }
    return { sel: sel, leafIds: leafIds, label: label };
  }

  function buildTargetSelectOptions(sr, sel) {
    var leaves = sr.eval.leaves;
    var pendingLeaves = sr.eval.pendingLeaves;
    var pendingRecs = sr.eval.pendingRecoveries || [];
    var totalPendingCount = pendingLeaves.length + pendingRecs.length;
    var opts = '';
    if (totalPendingCount > 1) {
      opts += '<option value="__all_pending__" ' + (sel === '__all_pending__' ? 'selected' : '') + '>Todos los pendientes (' + totalPendingCount + ')</option>';
    }
    for (var ri = 0; ri < pendingRecs.length; ri++) {
      var r = pendingRecs[ri];
      opts +=
        '<option value="' + esc(r.key) + '" ' + (sel === r.key ? 'selected' : '') + '>' +
          esc(r.label) + (r.node.weight ? ' (' + r.node.weight + '%)' : '') + ' · Pend.' +
        '</option>';
    }
    var nodeMeta = sr.eval.nodeMeta || {};
    for (var i = 0; i < leaves.length; i++) {
      var l = leaves[i];
      var meta = nodeMeta[l.node.id];
      var isExp = Boolean(meta && meta.isExpected);
      var isPend = !Engine.isNum(l.node.score) && !(l.node.hasRecovery && Engine.isNum(l.node.recoveryScore)) && !(meta && Engine.isNum(meta.rawScore));
      var suffix = isPend
        ? ' · Pend.'
        : (isExp ? (' · Prev. ' + fmt(meta.rawScore, 1) + ' (I)') : (' · ' + (meta && Engine.isNum(meta.rawScore) ? meta.rawScore : l.node.score)));
      opts +=
        '<option value="' + esc(l.node.id) + '" ' + (sel === l.node.id ? 'selected' : '') + '>' +
          esc(l.label) + (l.node.weight ? ' (' + l.node.weight + '%)' : '') + suffix +
        '</option>';
    }
    return opts;
  }

  // =========================================================================
  // VIEW 3: Quarter Detail View (Excel-Clear Tables + Integrated Finals!)
  // =========================================================================

  /**
   * Returns subjects in a quarter where ONLY the final exam note(s) remain pending
   * (used to detect "Periodo de exámenes" and auto-expand Cálculo de Finales).
   */
  function getExamPeriodSubjects(qr) {
    var out = [];
    for (var i = 0; i < qr.subjects.length; i++) {
      var sr = qr.subjects[i];
      var pending = sr.eval.pendingLeaves || [];
      if (pending.length === 0) continue;

      // Collect leaf IDs inside any node marked isFinal
      var finalLeafIds = {};
      var hasExplicitFinal = false;
      function markFinals(list, inFinal) {
        for (var j = 0; j < list.length; j++) {
          var n = list[j];
          var f = Boolean(inFinal || n.isFinal);
          if (n.isFinal) hasExplicitFinal = true;
          if (n.children && n.children.length > 0) {
            markFinals(n.children, f);
          } else if (f) {
            finalLeafIds[n.id] = true;
          }
        }
      }
      markFinals(sr.subject.items || [], false);

      if (hasExplicitFinal) {
        var onlyFinalPending = pending.every(function (l) { return Boolean(finalLeafIds[l.node.id]); });
        if (onlyFinalPending) out.push(sr);
      } else if (pending.length === 1 && sr.eval.leaves.length > 1) {
        out.push(sr);
      }
    }
    return out;
  }

  function isQuarterFinalsExpanded(qr, isCurrent, examPeriodSubs) {
    var qid = qr.quarter.id;
    if (Object.prototype.hasOwnProperty.call(finalsBoxExpandedOverride, qid)) {
      return Boolean(finalsBoxExpandedOverride[qid]);
    }
    if (!isCurrent) return false;
    return examPeriodSubs.length > 0;
  }

  function renderQuarterView(evalData, quarterId) {
    var qr = evalData.quarters.find(function (x) { return x.quarter.id === quarterId; });
    if (!qr) {
      activeView = 'global';
      return renderGlobalView(evalData);
    }
    var q = qr.quarter;
    var s = state.settings;
    var fc = getFinalsColors();
    var isCurrent = isCurrentQuarter(q.id);
    var canEditGrades = canEditGradesInQuarter(q.id);
    var examPeriodSubs = isCurrent ? getExamPeriodSubjects(qr) : [];
    var isExamPeriod = isCurrent && examPeriodSubs.length > 0;
    var isFinalsExpanded = isQuarterFinalsExpanded(qr, isCurrent, examPeriodSubs);

    var subjectsLayoutHtml = '';
    if (!qr.subjects.length) {
      subjectsLayoutHtml =
        '<div class="card empty-state">' +
          '<h3>Este cuatrimestre aún no tiene asignaturas</h3>' +
          '<p>Desbloquea el candado inferior para añadir tu primera asignatura.</p>' +
          '<button class="btn btn-primary edit-only-control" id="btn-empty-add-subject" style="margin-top:8px;">+ Añadir Asignatura</button>' +
        '</div>';
    } else {
      // Gap-free 2-column masonry (colLeft: even indices, colRight: odd indices; CSS order preserves exact sequence in single-col / mobile / edit mode!)
      var colLeft = '';
      var colRight = '';
      for (var i = 0; i < qr.subjects.length; i++) {
        var cardHtml = renderSubjectCard(qr.subjects[i], s, fc, i, canEditGrades);
        if (i % 2 === 0) colLeft += cardHtml;
        else colRight += cardHtml;
      }
      var singleCls = qr.subjects.length === 1 ? ' single-col' : '';
      subjectsLayoutHtml =
        '<div class="subjects-masonry' + singleCls + '">' +
          '<div class="subjects-col">' + colLeft + '</div>' +
          (colRight ? '<div class="subjects-col">' + colRight + '</div>' : '') +
        '</div>';
    }

    var pastLockedBanner = (!offlineReadOnly && !isCurrent && appMode === 'normal')
      ? '<div class="quarter-locked-notice">' +
          '<span>🔒 <strong>' + esc(q.name) + ' es un cuatrimestre anterior (solo lectura).</strong> Para evitar cambios accidentales, solo se pueden introducir notas en el cuatrimestre actual.</span>' +
          '<button class="btn btn-xs btn-secondary" data-toggle-app-mode>🔓 Desbloquear edición</button>' +
        '</div>'
      : '';

    // Integrated Finals Calculation Table right inside the Quarter (just like Excel Q3!A24:E29!)
    var qFinalsRows = '';
    for (var fi = 0; fi < qr.subjects.length; fi++) {
      var sr = qr.subjects[fi];
      var sub = sr.subject;
      var resolved = resolveSubjectTarget(sr);
      var subDraftOther = Object.assign({}, draftGrades[sub.id] || {});
      resolved.leafIds.forEach(function (tid) { delete subDraftOther[tid]; });
      var reqPass = Engine.solveRequiredScore(sub, resolved.leafIds, s.passGrade, subDraftOther);
      var reqComp = Engine.solveRequiredScore(sub, resolved.leafIds, s.compMinGrade, subDraftOther);
      var falta5 = s.passGrade - sr.grade;
      var falta4 = s.compMinGrade - sr.grade;

      qFinalsRows +=
        '<tr>' +
          '<td>' +
            '<div style="display:flex;align-items:center;gap:7px;">' +
              renderDiffDot(sub.difficultyColor, sub.id) +
              '<strong>' + esc(sub.name) + '</strong>' +
            '</div>' +
          '</td>' +
          '<td class="num global-grade-cell ' + (sr.eval.isDefinitive ? 'is-definitive' : 'is-provisional') + '">' + fmt(sr.grade, 2) + '</td>' +
          '<td>' +
            (sr.eval.leaves.length > 0
              ? '<select class="form-control" style="padding:3px 7px;font-size:0.78rem;width:auto;max-width:210px;" data-target-select="' + esc(sub.id) + '">' + buildTargetSelectOptions(sr, resolved.sel) + '</select>'
              : '<span style="color:var(--text-muted);font-size:0.78rem;">—</span>') +
          '</td>' +
          '<td>' + formatReqPill(reqPass, 'pass', false, fc, sub) + '</td>' +
          '<td>' + formatReqPill(reqComp, 'comp', reqPass.status === 'achieved', fc, sub) + '</td>' +
          '<td>' + renderSubjectRoundingSelect(sub) + '</td>' +
          '<td class="num" style="font-size:0.79rem;color:' + (falta5 <= 0 ? 'var(--success)' : 'var(--text-secondary)') + ';">' + (falta5 <= 0 ? '✓ (+' + fmt(-falta5, 2) + ')' : fmt(falta5, 2)) + '</td>' +
          '<td class="num" style="font-size:0.79rem;color:' + (falta4 <= 0 ? 'var(--comp)' : 'var(--text-secondary)') + ';">' + (falta4 <= 0 ? '✓' : fmt(falta4, 2)) + '</td>' +
        '</tr>';
    }

    var examNamesText = examPeriodSubs.map(function (x) { return x.subject.name; }).join(', ');
    var integratedFinalsHtml = qr.subjects.length > 0
      ? (
        '<section class="card quarter-finals-section" id="quarter-finals-box">' +
          '<div class="card-header" style="margin-bottom:' + (isFinalsExpanded ? '14px' : '0') + ';">' +
            '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
              '<button type="button" class="finals-collapse-trigger" data-toggle-q-finals="' + esc(q.id) + '" title="' + (isFinalsExpanded ? 'Plegar cálculo de finales' : 'Desplegar cálculo de finales') + '">' +
                '<span>📊 Cálculo de Finales — ' + esc(q.name) + '</span>' +
                '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" style="transform:' + (isFinalsExpanded ? 'none' : 'rotate(-90deg)') + ';transition:transform 0.15s;color:var(--text-muted);"><polyline points="6 9 12 15 18 9"/></svg>' +
              '</button>' +
              (isExamPeriod ? '<span class="exam-period-pill" title="Solo queda la nota del final en: ' + esc(examNamesText) + '">📝 Periodo de exámenes</span>' : '') +
            '</div>' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">' +
              '<button type="button" class="btn btn-xs btn-secondary" data-toggle-q-finals="' + esc(q.id) + '">' + (isFinalsExpanded ? 'Plegar' : 'Desplegar') + '</button>' +
              '<button class="btn btn-xs btn-primary" id="btn-open-q-simulator">Abrir Simulador →</button>' +
            '</div>' +
          '</div>' +
          (isFinalsExpanded
            ? (
              (isExamPeriod
                ? '<div class="exam-period-note">📝 <span>Periodo de exámenes — ' + examPeriodSubs.length + (examPeriodSubs.length === 1 ? ' asignatura solo pendiente' : ' asignaturas solo pendientes') + ' del examen final (' + esc(examNamesText) + ').</span></div>'
                : '') +
              renderFinalsColorLegend(fc) +
              '<div class="global-table-wrap">' +
                '<table class="data-table">' +
                  '<thead><tr><th>Asignatura</th><th>Nota actual</th><th>Evaluación objetivo</th><th>Para Aprobar (' + s.passGrade.toFixed(1) + ')</th><th>Para Compensar (' + s.compMinGrade.toFixed(1) + ')</th><th>Redondeo</th><th>Falta para ' + s.passGrade.toFixed(0) + '</th><th>Falta para ' + s.compMinGrade.toFixed(0) + '</th></tr></thead>' +
                  '<tbody>' + qFinalsRows + '</tbody>' +
                '</table>' +
              '</div>'
            )
            : '') +
        '</section>'
      )
      : '';

    var allSortedDesc = qr.subjects.length > 0 && qr.subjects.every(function (sr) { return sr.subject.sortByWeight === 'desc'; });
    var allSortedAsc = qr.subjects.length > 0 && qr.subjects.every(function (sr) { return sr.subject.sortByWeight === 'asc'; });
    var qSortLabel = allSortedDesc ? 'Peso ↓' : (allSortedAsc ? 'Peso ↑' : 'Ordenar por peso');
    var draftCount = countDraftChanges();

    var normalSaveControls = (!offlineReadOnly && appMode === 'normal' && isCurrent)
      ? '<button type="button" class="btn btn-secondary btn-sm" data-draft-reset-all ' + (draftCount === 0 ? 'disabled' : '') + ' title="Devolver las notas modificadas a las últimas guardadas">↺ Reiniciar</button>' +
        '<button type="button" class="btn btn-sm ' + (draftCount > 0 ? 'btn-primary' : 'btn-secondary') + '" data-draft-save-all ' + (draftCount === 0 ? 'disabled' : '') + ' title="Confirmar y guardar las notas probadas">💾 Guardar' + (draftCount > 0 ? ' (' + draftCount + ')' : '') + '</button>'
      : '';

    return (
      '<div class="page-header">' +
        '<div class="page-title-group">' +
          '<h1>' +
            esc(q.name) +
            '<span class="badge ' + (q.phase === 1 ? 'badge-neutral' : 'badge-bonus') + '">' + (q.phase === 1 ? 'Fase Inicial' : 'Fase Final') + '</span>' +
            (isExamPeriod ? '<span class="exam-period-pill" title="Solo queda la nota del final en: ' + esc(examNamesText) + '">📝 Periodo de exámenes</span>' : '') +
          '</h1>' +
          '<p class="page-subtitle">' +
            (offlineReadOnly
              ? 'Modo sin conexión — vista de solo lectura (copia guardada en este dispositivo).'
              : (appMode === 'edit'
                ? 'Edición total desbloqueada — modifica asignaturas, colores, compensaciones, pesos y subnotas.'
                : (isCurrent
                  ? 'Modo prueba seguro — prueba notas libremente y pulsa Guardar solo cuando quieras confirmarlas.'
                  : 'Cuatrimestre anterior — vista protegida de solo lectura.'))) +
          '</p>' +
        '</div>' +
        '<div class="page-actions">' +
          normalSaveControls +
          (qr.subjects.length > 0 ? '<button class="btn btn-secondary btn-sm" id="btn-sort-quarter-weight" title="Alternar orden por peso en todas las asignaturas de ' + esc(q.name) + '">↕ ' + qSortLabel + '</button>' : '') +
          '<button class="btn btn-secondary btn-sm" id="btn-toggle-all-subnotes">' + (showSubnotesDefault ? 'Plegar subnotas' : 'Desplegar subnotas') + '</button>' +
          (qr.subjects.length > 0 ? '<button type="button" class="btn btn-secondary btn-sm" id="btn-jump-q-finals">↓ Cálculo Finales</button>' : '') +
          '<button class="btn btn-secondary btn-sm edit-only-control" id="btn-edit-quarter">⚙ ' + esc(q.name) + '</button>' +
          '<button class="btn btn-primary btn-sm edit-only-control" id="btn-q-add-subject">+ Asignatura</button>' +
        '</div>' +
      '</div>' +

      renderOfflineBanner() +
      renderEditBanner() +
      renderDraftBanner() +
      pastLockedBanner +

      '<div class="quarter-strip">' +
        '<div class="kpi-card">' +
          '<div class="kpi-label"><span>Media ' + esc(q.name) + '</span></div>' +
          '<div class="kpi-value" style="color:' + (qr.gpa >= s.passGrade ? 'var(--success)' : 'var(--warning)') + ';">' + fmt(qr.gpa, 2) + '</div>' +
          '<div class="kpi-sub">Ponderada por créditos</div>' +
        '</div>' +
        '<div class="kpi-card">' +
          '<div class="kpi-label"><span>Créditos Aprobados</span></div>' +
          '<div class="kpi-value">' + qr.approvedCredits + '<span style="font-size:0.95rem;color:var(--text-muted);font-weight:500;"> / ' + qr.totalCredits + '</span></div>' +
          '<div class="kpi-sub">ECTS en ' + esc(q.name) + '</div>' +
        '</div>' +
        '<div class="kpi-card">' +
          '<div class="kpi-label"><span>Aprobadas</span></div>' +
          '<div class="kpi-value">' + qr.passedCount + '<span style="font-size:0.95rem;color:var(--text-muted);font-weight:500;"> / ' + qr.totalSubjects + '</span></div>' +
          '<div class="kpi-sub">Incluye compensadas</div>' +
        '</div>' +
        '<div class="kpi-card">' +
          '<div class="kpi-label"><span>Compensadas</span></div>' +
          '<div class="kpi-value" style="color:var(--comp);">' + qr.compCount + '</div>' +
          '<div class="kpi-sub">F' + q.phase + ': ' + (q.phase === 1 ? evalData.phase1CompUsed + '/' + evalData.phase1CompMax : evalData.phase2CompUsed + '/' + evalData.phase2CompMax) + ' usadas</div>' +
        '</div>' +
      '</div>' +

      subjectsLayoutHtml +

      integratedFinalsHtml
    );
  }

  function renderSubjectCard(sr, settings, fc, orderIndex, canEditGrades) {
    var sub = sr.subject;
    var ev = sr.eval;
    var isEdit = appMode === 'edit';
    var isCollapsed = Boolean(collapsedSubjects[sub.id]);
    var isHighlighted = highlightSubjectId === sub.id;
    var gradeCls = sr.status === 'passed' ? 'pass' : (sr.status === 'compensated' ? 'comp' : (sr.status === 'pending' ? 'warn' : 'fail'));

    // Difficulty color styling + CSS order for single-column mobile/edit order preservation
    var diffColor = safeHex(sub.difficultyColor, null);
    var cardStyle = 'order:' + (orderIndex || 0) + ';';
    if (diffColor) {
      var tintAlpha = isDarkTheme() ? 0.16 : 0.12;
      cardStyle += '--sub-color:' + diffColor + ';--sub-tint:' + hexToRgba(diffColor, tintAlpha) + ';';
    }

    var isWeighted = (sub.calcMode || 'weighted') === 'weighted';
    var wSum = Math.round(ev.weightSum * 100) / 100;
    var weightOk = Math.abs(wSum - 100) < 0.01;

    // Flat bonus toggle (only editable when unlocked!)
    var flatBonusHtml = '';
    if (Engine.isNum(sub.bonusPoints) && sub.bonusPoints !== 0) {
      if (isEdit) {
        flatBonusHtml =
          '<label class="badge badge-bonus" style="cursor:pointer;">' +
            '<input type="checkbox" data-toggle-flat-bonus="' + esc(sub.id) + '" ' + (sub.bonusActive ? 'checked' : '') + ' style="margin:0;accent-color:var(--bonus);" />' +
            '<span>+' + sub.bonusPoints + ' bonus</span>' +
          '</label>';
      } else if (sub.bonusActive) {
        flatBonusHtml = '<span class="badge badge-bonus">+' + sub.bonusPoints + ' bonus</span>';
      }
    }

    // Compensada checkbox: ONLY editable when unlocked (appMode === 'edit')!
    var compToggleHtml = '';
    if (isEdit && (sr.isCompensableRange || sub.compensated)) {
      compToggleHtml =
        '<label class="badge ' + (sr.compInvalid ? 'badge-danger' : 'badge-comp') + '" style="cursor:pointer;">' +
          '<input type="checkbox" data-toggle-comp="' + esc(sub.id) + '" ' + (sub.compensated ? 'checked' : '') + ' style="margin:0;accent-color:var(--comp);" />' +
          '<span>' + (sr.compInvalid ? 'No comp.' : 'Compensada') + '</span>' +
        '</label>';
    }

    // Edit-mode structural subbar
    var editSubbarHtml = '';
    if (isEdit && !isCollapsed) {
      var weightInfoHtml = isWeighted
        ? ('<span class="badge ' + (weightOk ? 'badge-success' : 'badge-warning') + ' num">Pesos: ' + wSum + '%' + (ev.bonusWeightSum > 0 ? ' (+' + ev.bonusWeightSum + '% extra)' : '') + '</span>' +
           (!weightOk && sub.items.length > 0 ? '<button class="btn btn-xs btn-secondary" data-normalize-sub="' + esc(sub.id) + '">Ajustar a 100%</button>' : ''))
        : ('<span class="badge badge-bonus">Media general</span>' +
           '<label style="display:inline-flex;align-items:center;gap:4px;font-size:0.73rem;color:var(--text-muted);cursor:pointer;">' +
             '<input type="checkbox" data-toggle-sub-empty-zero="' + esc(sub.id) + '" ' + (sub.averageEmptyAsZero ? 'checked' : '') + ' style="accent-color:var(--accent);" />' +
             '<span>Vacíos = 0</span>' +
           '</label>');

      editSubbarHtml =
        '<div class="edit-subbar">' +
          '<div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">' +
            '<div class="mode-segmented">' +
              '<button class="mode-seg-btn ' + (isWeighted ? 'active' : '') + '" data-sub-mode="' + esc(sub.id) + '" data-mode="weighted">Ponderada %</button>' +
              '<button class="mode-seg-btn ' + (!isWeighted ? 'active' : '') + '" data-sub-mode="' + esc(sub.id) + '" data-mode="average">Media</button>' +
            '</div>' +
            weightInfoHtml +
          '</div>' +
          '<button class="btn btn-xs btn-secondary" data-add-root-node="' + esc(sub.id) + '">+ Añadir evaluación</button>' +
        '</div>';
    }

    // Footer strip with instant Finals info (colored with user's custom Finals Colors!)
    var finalsStripHtml = '';
    if (!ev.hasManualGrade && ev.hasPending && sr.primaryTarget) {
      finalsStripHtml =
        '<div class="subject-finals-strip">' +
          '<span style="color:var(--text-secondary);">En <strong>' + esc(sr.primaryTarget.label) + '</strong>:</span>' +
          '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
            '<span style="font-size:0.73rem;color:var(--text-muted);">Aprobar:</span>' +
            formatReqPill(sr.reqPass, 'pass', false, fc, sub) +
            '<span style="font-size:0.73rem;color:var(--text-muted);margin-left:3px;">Comp.:</span>' +
            formatReqPill(sr.reqComp, 'comp', sr.reqPass.status === 'achieved', fc, sub) +
          '</div>' +
        '</div>';
    } else {
      var falta5 = settings.passGrade - sr.grade;
      finalsStripHtml =
        '<div class="subject-finals-strip">' +
          '<span style="color:var(--text-muted);">' + (falta5 <= 0 ? 'Margen sobre ' + settings.passGrade : 'Falta para ' + settings.passGrade) + '</span>' +
          '<strong class="num" style="color:' + (falta5 <= 0 ? 'var(--success)' : 'var(--danger)') + ';">' + (falta5 <= 0 ? '+' + fmt(-falta5, 2) + ' pts' : fmt(falta5, 2) + ' pts') + '</strong>' +
        '</div>';
    }

    var rowsHtml = renderFlatTreeRows(sub, sub.items || [], sub.calcMode || 'weighted', ev.nodeMeta, 0, canEditGrades);
    var sortMode = sub.sortByWeight || 'none';
    var sortIcon = sortMode === 'desc' ? '↓' : (sortMode === 'asc' ? '↑' : '↕');
    var sortTitle = sortMode === 'desc'
      ? 'Ordenado de mayor a menor peso (pulsa para menor a mayor)'
      : (sortMode === 'asc'
        ? 'Ordenado de menor a mayor peso (pulsa para orden original)'
        : 'Pulsa para ordenar las filas por peso (mayor a menor)');

    var profNoticeHtml = '';
    if (ev.hasManualGrade) {
      var deltaStr = (ev.manualDelta >= 0 ? '+' : '') + fmt(ev.manualDelta, 2);
      var customComment = sub.manualGradeNote ? (' · "' + esc(sub.manualGradeNote) + '"') : '';
      profNoticeHtml =
        '<div class="prof-override-note">' +
          '<span>🎓 <strong>Nota modificada por el profesor</strong> · Calculada según porcentajes: <strong class="num">' + fmt(ev.calculatedGrade, 2) + '</strong> <span class="num" style="opacity:0.85;">(' + deltaStr + ')</span>' + customComment + '</span>' +
          (canEditGrades ? '<button type="button" class="btn btn-xs btn-ghost" data-edit-prof-grade="' + esc(sub.id) + '" style="color:var(--accent);font-weight:700;">Editar / Quitar</button>' : '') +
        '</div>';
    }

    var gradeWeightCls = ev.isDefinitive ? 'is-definitive' : 'is-provisional';
    var showMinMax = !ev.hasManualGrade && (ev.hasPending || !ev.isDefinitive);
    var gradeWeightTip = ev.hasManualGrade
      ? 'Nota final definitiva (modificada por el profesor)'
      : (ev.isDefinitive && !ev.hasPending
        ? 'Nota final definitiva (todas las evaluaciones completadas)'
        : ('Nota provisional · Mínima asegurada (solo definitivas): ' + fmt(sr.minGuaranteed, 2) + ' · Máxima posible: ' + fmt(sr.maxPossible, 2)));

    var gradeSubText = ev.hasManualGrade
      ? '🎓 nota profe'
      : (showMinMax
        ? ('mín ' + fmt(sr.minGuaranteed, 2) + ' · máx ' + fmt(sr.maxPossible, 2))
        : '/ 10');

    var gradeDisplayHtml =
      '<div class="subject-grade-box" title="' + esc(gradeWeightTip) + '">' +
        '<span class="subject-grade-val ' + gradeCls + ' ' + gradeWeightCls + '" data-live-sub-grade="' + esc(sub.id) + '">' + fmt(sr.grade, 2) + '</span>' +
        '<span class="subject-grade-sub" data-live-sub-range="' + esc(sub.id) + '">' + gradeSubText + '</span>' +
      '</div>';

    var catInfo = getCategoryInfo(sub.category);

    return (
      '<article class="subject-card ' + (diffColor ? 'has-diff-color ' : '') + (isHighlighted ? 'highlight-flash' : '') + '" id="subject-card-' + esc(sub.id) + '" style="' + cardStyle + '">' +
        '<div class="subject-header">' +
          '<div class="subject-header-left">' +
            '<button class="icon-btn" data-collapse-sub="' + esc(sub.id) + '" style="width:24px;height:24px;" title="' + (isCollapsed ? 'Expandir' : 'Contraer') + '">' +
              '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" style="transform:' + (isCollapsed ? 'rotate(-90deg)' : 'none') + ';transition:transform 0.15s;"><polyline points="6 9 12 15 18 9"/></svg>' +
            '</button>' +
            renderDiffDot(diffColor, sub.id) +
            '<div style="min-width:0;">' +
              '<h2 class="subject-name">' +
                '<span>' + esc(sub.name) + '</span>' +
                '<span class="subject-cat-inline cat-' + esc(catInfo.value) + '">· ' + esc(catInfo.label) + '</span>' +
              '</h2>' +
              '<div class="subject-meta-line">' +
                '<span class="badge badge-neutral num" style="font-size:0.68rem;">' + sub.credits + ' cr</span>' +
                ((sub.enrollments || 1) >= 2 ? '<span class="badge badge-danger num" style="font-size:0.67rem;" title="Asignatura repetida (' + sub.enrollments + 'ª matrícula)">' + sub.enrollments + 'ª mat.</span>' : '') +
                renderStatusBadge(sr) +
                compToggleHtml +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="subject-header-right">' +
            flatBonusHtml +
            (canEditGrades
              ? '<button type="button" class="subject-grade-btn" data-edit-prof-grade="' + esc(sub.id) + '" title="Pulsa para asignar o quitar una nota final modificada por el profesor">' + gradeDisplayHtml + '</button>'
              : gradeDisplayHtml) +
            '<button class="btn btn-xs btn-secondary edit-only-control" data-edit-prof-grade="' + esc(sub.id) + '" title="Asignar nota final del profesor">🎓 Nota</button>' +
            '<button class="btn btn-xs btn-secondary edit-only-control" data-pick-sub-color="' + esc(sub.id) + '" title="Elegir color de dificultad">🎨 Color</button>' +
            '<button class="icon-btn edit-only-control" data-edit-subject="' + esc(sub.id) + '" title="Editar asignatura">✎</button>' +
            '<button class="icon-btn danger edit-only-control" data-delete-subject="' + esc(sub.id) + '" title="Eliminar asignatura">🗑</button>' +
          '</div>' +
        '</div>' +

        profNoticeHtml +
        editSubbarHtml +

        (!isCollapsed
          ? (
            '<div class="grade-sheet">' +
              '<div class="grade-sheet-head">' +
                '<span>Evaluación</span>' +
                '<button type="button" class="col-sort-btn ' + (sortMode !== 'none' ? 'active' : '') + '" data-cycle-weight-sort="' + esc(sub.id) + '" title="' + esc(sortTitle) + '">Peso <span>' + sortIcon + '</span></button>' +
                '<span style="text-align:center;">Nota</span>' +
                '<span style="text-align:center;">Aporte</span>' +
                (isEdit ? '<span style="text-align:right;">Acciones</span>' : '') +
              '</div>' +
              (rowsHtml || '<div style="text-align:center;padding:16px;color:var(--text-muted);font-size:0.82rem;">Sin evaluaciones todavía.</div>') +
            '</div>'
          )
          : '') +

        finalsStripHtml +
      '</article>'
    );
  }

  /**
   * Renders the recursive grade tree as ultra-clean spreadsheet-like rows!
   * In Normal Mode: crisp readable text + ONLY score inputs.
   * In Edit Mode: full inline editing + infinite +Sub + mode switchers + options.
   */
  function sortItemsForDisplay(items, parentMode, sortMode) {
    if (!sortMode || sortMode === 'none' || parentMode === 'average') {
      return items;
    }
    return items.slice().sort(function (a, b) {
      var wa = Engine.isNum(a.weight) ? a.weight : 0;
      var wb = Engine.isNum(b.weight) ? b.weight : 0;
      if (wa !== wb) {
        return sortMode === 'desc' ? (wb - wa) : (wa - wb);
      }
      // On equal weight, put items tagged FINAL strictly ahead of any non-final item
      if (Boolean(a.isFinal) !== Boolean(b.isFinal)) {
        return a.isFinal ? -1 : 1;
      }
      // On remaining ties, keep regular items before bonus items
      if (Boolean(a.isBonus) !== Boolean(b.isBonus)) {
        return a.isBonus ? 1 : -1;
      }
      return 0;
    });
  }

  function renderFlatTreeRows(subject, items, parentMode, nodeMetaMap, depth, canEditGrades) {
    var isEdit = appMode === 'edit';
    var ordered = sortItemsForDisplay(items, parentMode, subject.sortByWeight || 'none');
    var html = '';

    for (var i = 0; i < ordered.length; i++) {
      var n = ordered[i];
      var meta = nodeMetaMap[n.id] || {};
      var isGroup = Boolean(n.children && n.children.length > 0);
      var isGroupCollapsed = Object.prototype.hasOwnProperty.call(collapsedGroups, n.id)
        ? collapsedGroups[n.id]
        : !showSubnotesDefault;
      var showWeight = parentMode === 'weighted' || n.isBonus;
      var depthCls = depth > 0 ? ('depth-' + Math.min(depth, 3)) : '';

      // Compact tags
      var tagsHtml = '';
      if (n.isFinal) tagsHtml += '<span class="node-tag final">Final</span>';
      if (n.isBonus) tagsHtml += '<span class="node-tag bonus">Bonus</span>';
      if (meta.lifted) tagsHtml += '<span class="node-tag rule" title="Subida automática aplicada (original: ' + fmt(meta.rawScore, 2) + ')">↑' + fmt(meta.effectiveScore, 1) + '</span>';
      else if (isEdit && n.liftRule && n.liftRule.sourceNodeId) tagsHtml += '<span class="node-tag rule">Regla</span>';
      if (n.hasRecovery && isEdit) tagsHtml += '<span class="node-tag recu">Recu</span>';

      // Column 1: Name — branch marker only for nested children; chevron AFTER the name so all siblings align identically!
      var branchHtml = depth > 0 ? '<span class="tree-branch">└</span>' : '';
      var chevronAfterHtml = isGroup
        ? '<button type="button" class="group-chevron-btn" data-collapse-group="' + esc(n.id) + '" title="' + (isGroupCollapsed ? 'Desplegar subnotas' : 'Plegar subnotas') + '">' +
            '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="transform:' + (isGroupCollapsed ? 'rotate(-90deg)' : 'none') + ';transition:transform 0.14s;"><polyline points="6 9 12 15 18 9"/></svg>' +
          '</button>'
        : '';

      var nameColHtml =
        '<div class="row-name-cell">' +
          branchHtml +
          (isEdit
            ? '<input type="text" class="inline-text-input" data-node-name="' + esc(n.id) + '" data-sub-id="' + esc(subject.id) + '" value="' + esc(n.name) + '" aria-label="Nombre" />'
            : (isGroup
                ? '<button type="button" class="row-name-text" data-collapse-group="' + esc(n.id) + '" style="background:none;border:none;padding:0;text-align:left;font-weight:600;" title="' + (isGroupCollapsed ? 'Pulsa para desplegar subnotas' : 'Pulsa para plegar subnotas') + '">' + esc(n.name) + '</button>'
                : '<span class="row-name-text" title="' + esc(n.name) + '">' + esc(n.name) + '</span>')) +
          chevronAfterHtml +
          tagsHtml +
        '</div>';

      // Column 2: Weight
      var weightColHtml = '';
      if (isEdit) {
        if (showWeight) {
          weightColHtml =
            '<div class="inline-num-wrap">' +
              (n.isBonus ? '<span class="input-suffix" style="margin:0 2px 0 0;color:var(--bonus);">+</span>' : '') +
              '<input type="text" inputmode="decimal" class="inline-num-input" data-node-weight="' + esc(n.id) + '" data-sub-id="' + esc(subject.id) + '" value="' + (Engine.isNum(n.weight) ? n.weight : 0) + '" aria-label="Peso %" />' +
              '<span class="input-suffix">%</span>' +
            '</div>';
        } else {
          weightColHtml = '<div class="row-weight-text" style="text-align:center;"><span class="badge badge-neutral" style="font-size:0.68rem;">Media</span></div>';
        }
      } else {
        weightColHtml = showWeight
          ? '<div class="row-weight-text">' + (n.isBonus ? '+' : '') + (Engine.isNum(n.weight) ? n.weight : 0) + '%</div>'
          : '<div class="row-weight-text" style="color:var(--text-muted);">media</div>';
      }

      // Column 3: Score (bold = definitive, non-bold = incomplete/provisional group, italic = expected leaf!)
      var scoreColHtml = '';
      if (isGroup) {
        var scoreDisp = Engine.isNum(meta.effectiveScore) ? fmt(meta.effectiveScore, 2) : '—';
        var grpTint = gradeTintClass(meta.effectiveScore);
        var grpIsProvisional = Engine.isNum(meta.effectiveScore) && !meta.isDefinitive;
        var grpWeightCls = grpIsProvisional ? 'score-provisional' : '';
        var grpReason = meta.isDefinitive
          ? ('Nota definitiva (todas las subnotas confirmadas)')
          : (meta.hasExpected
            ? 'Nota provisional (contiene alguna subnota esperada sin confirmar)'
            : 'Nota provisional (faltan subnotas por completar)');
        var subMeta = (n.calcMode || 'weighted') === 'average'
          ? (meta.gradedCount + '/' + meta.totalRegularCount)
          : (Math.round((meta.weightSum || 0) * 10) / 10 + '%');
        scoreColHtml =
          '<div class="score-computed-pill ' + grpTint + (grpIsProvisional ? ' is-provisional' : '') + '" title="' + esc(grpReason) + '">' +
            '<span class="' + grpWeightCls + '">' + scoreDisp + '</span><small>' + subMeta + '</small>' +
          '</div>';
      } else if (!canEditGrades) {
        var roVal = Engine.isNum(n.score) ? fmt(n.score, 2) : '—';
        var roTint = gradeTintClass(n.score);
        var roExpCls = (Engine.isNum(n.score) && n.isExpected) ? 'score-expected' : '';
        var roRecuTint = gradeTintClass(n.recoveryScore);
        scoreColHtml =
          '<div class="score-cell-controls">' +
            '<div class="score-readonly-val ' + roTint + ' ' + roExpCls + '" style="flex:1;min-width:0;" title="' + (n.isExpected ? 'Nota esperada (no confirmada)' : 'Nota definitiva · abre el candado inferior para editar') + '">' + roVal + '</div>' +
            (n.hasRecovery && Engine.isNum(n.recoveryScore)
              ? '<div class="score-readonly-val ' + roRecuTint + '" style="width:46px;flex:0 0 46px;font-size:0.74rem;" title="Recuperación">' + fmt(n.recoveryScore, 2) + '</div>'
              : '') +
          '</div>';
      } else {
        var dispScore = isEdit ? { value: n.score, isDraft: false, saved: n.score } : getDraftDisplayScore(subject.id, n);
        var dispExp = isEdit ? { value: Boolean(n.isExpected), isDraft: false } : getDraftDisplayExpected(subject.id, n);
        var dispRecu = isEdit ? { value: n.recoveryScore, isDraft: false, saved: n.recoveryScore } : getDraftDisplayRecu(subject.id, n);
        var isPend = !Engine.isNum(dispScore.value);
        var isExpectedNow = !isPend && dispExp.value;
        var hasAnyDraft = dispScore.isDraft || dispExp.isDraft;
        var valStr = isPend ? '' : String(dispScore.value);
        var inpTint = isPend ? 'is-pending' : gradeTintClass(dispScore.value);
        var expCls = isExpectedNow ? 'score-expected' : '';
        var recuTint = Engine.isNum(dispRecu.value) ? gradeTintClass(dispRecu.value) : '';
        var savedScoreLabel = Engine.isNum(dispScore.saved) ? fmt(dispScore.saved, 2) : 'Pendiente';
        var savedRecuLabel = Engine.isNum(dispRecu.saved) ? fmt(dispRecu.saved, 2) : 'Vacío';

        scoreColHtml =
          '<div class="score-cell-controls">' +
            '<input type="text" inputmode="decimal" class="score-cell-input ' + inpTint + ' ' + expCls + (hasAnyDraft ? ' is-draft' : '') + '" data-node-score="' + esc(n.id) + '" data-sub-id="' + esc(subject.id) + '" value="' + esc(valStr) + '" placeholder="Pend." title="' + (isExpectedNow ? 'Nota esperada (en cursiva, sin confirmar) · escribe ~nota o pulsa I' : 'Nota definitiva · escribe ~nota o pulsa I para marcar como esperada') + '" aria-label="Nota de ' + esc(n.name) + '" />' +
            (!isPend
              ? '<button type="button" class="expected-toggle-btn ' + (isExpectedNow ? 'active' : '') + '" data-toggle-expected="' + esc(n.id) + '" data-sub-id="' + esc(subject.id) + '" title="' + (isExpectedNow ? 'Nota esperada (en cursiva) · pulsa para marcar como definitiva' : 'Marcar como nota esperada (en cursiva, pendiente de confirmar)') + '">I</button>'
              : '') +
            (hasAnyDraft
              ? '<button type="button" class="node-reset-btn" data-reset-node="' + esc(n.id) + '" data-sub-id="' + esc(subject.id) + '" title="Reiniciar a la última nota guardada (' + savedScoreLabel + ')">↺</button>'
              : '') +
            (n.hasRecovery
              ? '<input type="text" inputmode="decimal" class="score-cell-input is-recu ' + recuTint + (dispRecu.isDraft ? ' is-draft' : '') + '" data-node-recu="' + esc(n.id) + '" data-sub-id="' + esc(subject.id) + '" value="' + (Engine.isNum(dispRecu.value) ? esc(String(dispRecu.value)) : '') + '" placeholder="Recu" title="Nota de recuperación (se toma el máximo)" />' +
                (dispRecu.isDraft
                  ? '<button type="button" class="node-reset-btn" data-reset-node-recu="' + esc(n.id) + '" data-sub-id="' + esc(subject.id) + '" title="Reiniciar recuperación a ' + savedRecuLabel + '">↺</button>'
                  : '')
              : '') +
          '</div>';
      }

      // Column 4: Contribution
      var contribColHtml =
        '<div class="row-contrib-text">' +
          (Engine.isNum(meta.effectiveScore)
            ? (depth === 0 ? ('+' + fmt(meta.contribution, 2)) : fmt(meta.contribution, 2))
            : '—') +
        '</div>';

      // Column 5: Actions (Edit mode only!)
      var actionsColHtml = isEdit
        ? '<div class="node-actions">' +
            '<button class="btn btn-xs btn-ghost" data-add-subnode="' + esc(n.id) + '" data-sub-id="' + esc(subject.id) + '" title="Añadir subnota" style="color:var(--accent);font-weight:700;">+Sub</button>' +
            '<button class="icon-btn" data-config-node="' + esc(n.id) + '" data-sub-id="' + esc(subject.id) + '" title="Opciones avanzadas" style="width:26px;height:26px;">⚙</button>' +
            '<button class="icon-btn danger" data-del-node="' + esc(n.id) + '" data-sub-id="' + esc(subject.id) + '" title="Eliminar" style="width:26px;height:26px;">✕</button>' +
          '</div>'
        : '';

      html +=
        '<div class="grade-row ' + depthCls + (isGroup ? ' is-group-row' : '') + (n.isFinal && depth === 0 ? ' is-final-row' : '') + '">' +
          nameColHtml +
          weightColHtml +
          scoreColHtml +
          contribColHtml +
          actionsColHtml +
        '</div>';

      // Children block when expanded
      if (isGroup && !isGroupCollapsed) {
        var gMode = n.calcMode || 'weighted';
        if (isEdit) {
          var gWSum = Math.round((meta.weightSum || 0) * 100) / 100;
          var gWOk = Math.abs(gWSum - 100) < 0.01;
          html +=
            '<div class="group-edit-strip">' +
              '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
                '<div class="mode-segmented">' +
                  '<button class="mode-seg-btn ' + (gMode === 'weighted' ? 'active' : '') + '" data-node-mode="' + esc(n.id) + '" data-sub-id="' + esc(subject.id) + '" data-mode="weighted">Ponderada %</button>' +
                  '<button class="mode-seg-btn ' + (gMode === 'average' ? 'active' : '') + '" data-node-mode="' + esc(n.id) + '" data-sub-id="' + esc(subject.id) + '" data-mode="average">Media</button>' +
                '</div>' +
                (gMode === 'weighted'
                  ? '<span class="badge ' + (gWOk ? 'badge-success' : 'badge-warning') + ' num" style="font-size:0.67rem;">' + gWSum + '%</span>' +
                    (!gWOk ? '<button class="btn btn-xs btn-ghost" data-normalize-node="' + esc(n.id) + '" data-sub-id="' + esc(subject.id) + '" style="color:var(--accent);">Ajustar 100%</button>' : '')
                  : '<label style="display:inline-flex;align-items:center;gap:4px;font-size:0.71rem;color:var(--text-secondary);cursor:pointer;">' +
                      '<input type="checkbox" data-toggle-empty-zero="' + esc(n.id) + '" data-sub-id="' + esc(subject.id) + '" ' + (n.averageEmptyAsZero ? 'checked' : '') + ' style="accent-color:var(--accent);" />' +
                      '<span>Vacíos = 0</span>' +
                    '</label>') +
              '</div>' +
              '<button class="btn btn-xs btn-ghost" data-add-subnode="' + esc(n.id) + '" data-sub-id="' + esc(subject.id) + '" style="color:var(--accent);font-weight:700;">+ Subnota en ' + esc(n.name) + '</button>' +
            '</div>';
        }
        html += renderFlatTreeRows(subject, n.children, gMode, nodeMetaMap, depth + 1, canEditGrades);
      }
    }
    return html;
  }

  // =========================================================================
  // Master Render & Event Binders
  // =========================================================================

  function render() {
    var evalData = Engine.evaluateAll(state, countDraftChanges() > 0 ? draftGrades : null);
    renderSidebar(evalData);
    updateUndoButton();
    updateSaveStatusIndicator();

    var main = document.getElementById('main-content');
    if (!main) return;

    if (activeView === 'global') {
      main.innerHTML = renderGlobalView(evalData);
      bindCommonEvents();
      bindGlobalEvents();
    } else if (activeView === 'finals') {
      main.innerHTML = renderFinalsView(evalData);
      bindCommonEvents();
      bindFinalsEvents();
    } else if (activeView.indexOf('quarter:') === 0) {
      var qid = activeView.slice(8);
      main.innerHTML = renderQuarterView(evalData, qid);
      bindCommonEvents();
      bindQuarterEvents(qid);
    }

    if (highlightSubjectId) {
      var target = document.getElementById('subject-card-' + highlightSubjectId);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      highlightSubjectId = null;
    }
  }

  function bindCommonEvents() {
    var exitEdit = document.getElementById('btn-exit-edit-mode');
    if (exitEdit) exitEdit.addEventListener('click', function () { setAppMode('normal'); });

    document.querySelectorAll('[data-toggle-app-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setAppMode(appMode === 'normal' ? 'edit' : 'normal');
      });
    });

    document.querySelectorAll('[data-draft-save-all]').forEach(function (btn) {
      btn.addEventListener('click', commitAllDrafts);
    });

    document.querySelectorAll('[data-draft-reset-all]').forEach(function (btn) {
      btn.addEventListener('click', resetAllDrafts);
    });

    document.querySelectorAll('[data-open-snapshots]').forEach(function (btn) {
      btn.addEventListener('click', openBackupModal);
    });

    document.querySelectorAll('[data-retry-cloud]').forEach(function (btn) {
      btn.addEventListener('click', attemptReconnectToCloud);
    });

    document.querySelectorAll('[data-open-finals-colors]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (offlineReadOnly) { showToast('📡 Modo sin conexión (solo lectura): reconecta para personalizar colores.', 'warning'); return; }
        openFinalsColorsModal();
      });
    });

    document.querySelectorAll('[data-sub-rounding]').forEach(function (sel) {
      sel.addEventListener('change', function () {
        if (offlineReadOnly) {
          showToast('📡 Modo sin conexión (solo lectura): reconecta para cambiar el redondeo.', 'warning');
          render();
          return;
        }
        var found = findSubjectById(sel.getAttribute('data-sub-rounding'));
        if (!found) return;
        found.subject.finalsRoundingMode = sel.value;
        saveState();
        render();
      });
    });

    document.querySelectorAll('[data-pick-sub-color]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (offlineReadOnly) { showToast('📡 Modo sin conexión (solo lectura).', 'warning'); return; }
        openSubjectColorModal(btn.getAttribute('data-pick-sub-color'));
      });
    });

    document.querySelectorAll('[data-jump-subject]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var sid = btn.getAttribute('data-jump-subject');
        var qid = btn.getAttribute('data-jump-q');
        collapsedSubjects[sid] = false;
        highlightSubjectId = sid;
        activeView = 'quarter:' + qid;
        render();
      });
    });

    document.querySelectorAll('[data-target-select]').forEach(function (sel) {
      sel.addEventListener('change', function () {
        targetSelectionBySubject[sel.getAttribute('data-target-select')] = sel.value;
        render();
      });
    });
  }

  function bindGlobalEvents() {
    var incToggle = document.getElementById('toggle-include-last-q');
    if (incToggle) {
      incToggle.addEventListener('change', function () {
        if (offlineReadOnly) {
          state.settings.includeLastQuarterInGPA = incToggle.checked;
          render();
          return;
        }
        pushUndo();
        state.settings.includeLastQuarterInGPA = incToggle.checked;
        saveState();
        render();
      });
    }

    var goFinals = document.getElementById('btn-go-finals');
    if (goFinals) goFinals.addEventListener('click', function () { activeView = 'finals'; render(); });

    var addSubBtn = document.getElementById('btn-global-add-subject');
    if (addSubBtn) {
      addSubBtn.addEventListener('click', function () {
        var lastQId = state.quarters.length ? state.quarters[state.quarters.length - 1].id : null;
        openSubjectModal(lastQId, null);
      });
    }

    var addExtraBtn = document.getElementById('btn-add-extra-credit');
    if (addExtraBtn) addExtraBtn.addEventListener('click', openExtraCreditModal);

    document.querySelectorAll('[data-del-extra]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-del-extra');
        pushUndo();
        state.extraCredits = state.extraCredits.filter(function (x) { return x.id !== id; });
        saveState();
        render();
        showToast('Crédito extra eliminado', 'info', 'Deshacer', undo);
      });
    });

    document.querySelectorAll('[data-jump-quarter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        activeView = 'quarter:' + btn.getAttribute('data-jump-quarter');
        render();
      });
    });

    bindCompCheckboxes();
  }

  function bindFinalsEvents() {
    var filterSel = document.getElementById('finals-filter-select');
    if (filterSel) {
      filterSel.addEventListener('change', function () {
        finalsFilter = filterSel.value;
        render();
      });
    }

    var customToggle = document.getElementById('toggle-custom-target');
    if (customToggle) {
      customToggle.addEventListener('change', function () {
        showCustomTarget = customToggle.checked;
        render();
      });
    }

    var customInput = document.getElementById('custom-target-input');
    if (customInput) {
      customInput.addEventListener('change', function () {
        var v = parseDecimal(customInput.value);
        if (Engine.isNum(v)) {
          customTargetGrade = Engine.clamp(v, 0, 10);
          render();
        }
      });
    }

    function applyTintClass(el, val) {
      if (!el) return;
      el.classList.remove('grade-tint-red', 'grade-tint-yellow', 'grade-tint-green');
      var cls = gradeTintClass(val);
      if (cls) el.classList.add(cls);
    }

    function bindSimBannerActions() {
      var resetBtn = document.getElementById('btn-sim-reset');
      if (resetBtn) {
        resetBtn.addEventListener('click', function () {
          simOverrides = {};
          render();
          showToast('Simulación reiniciada');
        });
      }

      var applyBtn = document.getElementById('btn-sim-apply');
      if (applyBtn) {
        applyBtn.addEventListener('click', function () {
          var skippedLocked = 0;
          var appliedCount = 0;
          pushUndo();
          Object.keys(simOverrides).forEach(function (sid) {
            var found = findSubjectById(sid);
            if (!found) return;
            if (!canEditGradesInQuarter(found.quarter.id)) {
              skippedLocked++;
              return;
            }
            var map = simOverrides[sid];
            Object.keys(map).forEach(function (key) {
              if (!Engine.isNum(map[key])) return;
              var isRecu = key.slice(-6) === '__recu';
              var nid = isRecu ? key.slice(0, -6) : key;
              var ref = Engine.findNodeRef(found.subject.items, nid);
              if (ref && ref.node) {
                var val = Math.round(map[key] * 100) / 100;
                if (isRecu) {
                  ref.node.recoveryScore = val;
                } else {
                  ref.node.score = val;
                  ref.node.isExpected = false;
                }
                if (draftGrades[sid]) {
                  delete draftGrades[sid][key];
                  delete draftGrades[sid][nid + '__exp'];
                  if (Object.keys(draftGrades[sid]).length === 0) delete draftGrades[sid];
                }
                appliedCount++;
              }
            });
          });
          simOverrides = {};
          saveState();
          render();
          if (skippedLocked > 0 && appliedCount === 0) {
            showToast('Cuatrimestre anterior bloqueado: desbloquea el candado inferior para sobrescribirlo', 'warning');
          } else if (skippedLocked > 0) {
            showToast('Notas del Q actual guardadas (' + skippedLocked + ' de Qs anteriores bloqueadas)', 'warning', 'Deshacer', undo);
          } else {
            showToast('Notas simuladas guardadas como reales', 'success', 'Deshacer', undo);
          }
        });
      }
    }

    // Live in-place DOM update while dragging a Simulador slider (NEVER destroys the dragged <input type="range">)
    function updateFinalsSimLive(sid, sliderEl, val) {
      var s = state.settings;
      var fc = getFinalsColors();
      var realEval = Engine.evaluateAll(state, draftGrades);
      var srItem = realEval.subjectMap[sid];
      if (!srItem) return;
      var combined = mergeOverrides(draftGrades, simOverrides);
      var simEval = Engine.evaluateAll(state, combined);
      var simSr = simEval.subjectMap[sid] || srItem;
      var subSim = simOverrides[sid] || {};

      // 1. Update slider value readout in place
      var simRow = sliderEl.closest('.sim-row');
      var readout = simRow ? simRow.querySelector('.sim-val-readout') : null;
      if (readout) {
        readout.textContent = fmt(val, 1);
        readout.style.color = 'var(--accent)';
        readout.style.fontStyle = 'normal';
      }

      // 2. Update top simulation impact banner in place
      var bannerHost = document.getElementById('sim-banner-host');
      if (bannerHost) {
        bannerHost.innerHTML = renderSimBannerHtml();
        bindSimBannerActions();
      }

      // 3. Update subject grade badge & target boxes on this card in place
      var safeSid = safeCssAttrVal(sid);
      var gradeBox = document.querySelector('[data-finals-card-grade="' + safeSid + '"]');
      if (gradeBox) {
        gradeBox.innerHTML = renderFinalsCardGradeInner(srItem, simSr, subSim, s.passGrade, s.compMinGrade);
      }

      var calc = computeFinalsCardData(srItem, subSim, s.passGrade, s.compMinGrade);
      var targetsBox = document.querySelector('[data-finals-card-targets="' + safeSid + '"]');
      if (targetsBox) {
        targetsBox.innerHTML = renderFinalsCardTargetsInner(srItem.subject, calc, fc, s.passGrade, s.compMinGrade);
      }

      // 4. Update summary table row in place
      var sumRow = document.querySelector('[data-finals-summary-row="' + safeSid + '"]');
      if (sumRow) {
        sumRow.innerHTML = renderFinalsSummaryRowCells(srItem, calc, fc);
      }
    }

    function bindCondOutputEvents(scopeEl) {
      if (!scopeEl) return;
      scopeEl.querySelectorAll('[data-cond-step]').forEach(function (el) {
        el.addEventListener('click', function () {
          var sid = el.getAttribute('data-cond-sub');
          var val = parseFloat(el.getAttribute('data-cond-step'));
          if (!conditionalState[sid] || isNaN(val)) return;
          conditionalState[sid].givenScore = Engine.clamp(val, 0, 10);
          render();
        });
      });

      scopeEl.querySelectorAll('[data-cond-to-sim]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var sid = btn.getAttribute('data-cond-to-sim');
          var bVal = parseFloat(btn.getAttribute('data-cond-bv'));
          var st = conditionalState[sid];
          if (!st) return;
          if (!simOverrides[sid]) simOverrides[sid] = {};
          var count = 0;
          if (Engine.isNum(st.givenScore)) {
            simOverrides[sid][st.givenKey] = st.givenScore;
            count++;
          }
          if (!isNaN(bVal)) {
            simOverrides[sid][st.solveKey] = bVal;
            count++;
          }
          Object.keys(st.otherScores || {}).forEach(function (okey) {
            if (okey === st.givenKey || okey === st.solveKey) return;
            var ov = st.otherScores[okey];
            if (Engine.isNum(ov)) {
              simOverrides[sid][okey] = ov;
              count++;
            } else if (Object.prototype.hasOwnProperty.call(simOverrides[sid], okey)) {
              delete simOverrides[sid][okey];
            }
          });
          finalsCardTab[sid] = 'sim';
          render();
          showToast('Escenario cargado en el Simulador (' + count + (count === 1 ? ' nota' : ' notas') + ')', 'success');
        });
      });
    }

    // Live in-place DOM update while dragging ANY Conditional slider (NEVER destroys the dragged <input type="range">)
    function updateConditionalLive(sid) {
      var st = conditionalState[sid];
      if (!st) return;
      var s = state.settings;
      var fc = getFinalsColors();
      var realEval = Engine.evaluateAll(state, draftGrades);
      var srItem = realEval.subjectMap[sid];
      if (!srItem) return;
      var choices = getConditionalChoices(srItem);
      if (choices.length < 2) return;
      var subSim = simOverrides[sid] || {};

      var safeSid = safeCssAttrVal(sid);
      var liveHost = document.querySelector('[data-cond-live-output="' + safeSid + '"]');
      if (liveHost) {
        liveHost.innerHTML = renderConditionalOutputHtml(srItem, choices, st, subSim, fc, s.passGrade, s.compMinGrade);
        bindCondOutputEvents(liveHost);
      }
    }

    document.querySelectorAll('[data-sim-sub]').forEach(function (slider) {
      slider.addEventListener('input', function () {
        var sid = slider.getAttribute('data-sim-sub');
        var nid = slider.getAttribute('data-sim-node');
        var val = parseFloat(slider.value);
        if (isNaN(val)) return;
        if (!simOverrides[sid]) simOverrides[sid] = {};
        simOverrides[sid][nid] = val;
        updateFinalsSimLive(sid, slider, val);
      });
      slider.addEventListener('change', function () {
        // Re-sync full view cleanly once user releases the drag
        render();
      });
    });

    // Helper: pick sensible score when switching conditional Item A
    function adoptScoreForGivenKey(sid, st, key) {
      if (st.otherScores && Engine.isNum(st.otherScores[key])) {
        st.givenScore = Engine.clamp(st.otherScores[key], 0, 10);
        return;
      }
      var found = findSubjectById(sid);
      if (!found) return;
      var subDraft = draftGrades[sid] || {};
      var ref = Engine.findNodeRef(found.subject.items, key);
      if (ref && ref.node) {
        var expKey = key + '__exp';
        var isExp = Object.prototype.hasOwnProperty.call(subDraft, expKey) ? Boolean(subDraft[expKey]) : Boolean(ref.node.isExpected);
        var raw = Object.prototype.hasOwnProperty.call(subDraft, key) ? subDraft[key] : ref.node.score;
        if (isExp && Engine.isNum(raw)) {
          st.givenScore = Engine.clamp(raw, 0, 10);
        }
      }
    }

    // Conditional grade tab & controls
    document.querySelectorAll('[data-card-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        finalsCardTab[btn.getAttribute('data-card-sub')] = btn.getAttribute('data-card-tab');
        render();
      });
    });

    document.querySelectorAll('[data-cond-given-sel]').forEach(function (sel) {
      sel.addEventListener('change', function () {
        var sid = sel.getAttribute('data-cond-given-sel');
        var st = conditionalState[sid];
        if (!st) return;
        var nextGiven = sel.value;
        if (nextGiven === st.solveKey) {
          st.solveKey = st.givenKey;
        }
        st.givenKey = nextGiven;
        adoptScoreForGivenKey(sid, st, nextGiven);
        render();
      });
    });

    document.querySelectorAll('[data-cond-solve-sel]').forEach(function (sel) {
      sel.addEventListener('change', function () {
        var sid = sel.getAttribute('data-cond-solve-sel');
        var st = conditionalState[sid];
        if (!st) return;
        var nextSolve = sel.value;
        if (nextSolve === st.givenKey) {
          st.givenKey = st.solveKey;
          adoptScoreForGivenKey(sid, st, st.givenKey);
        }
        st.solveKey = nextSolve;
        render();
      });
    });

    document.querySelectorAll('[data-cond-swap]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var sid = btn.getAttribute('data-cond-swap');
        var st = conditionalState[sid];
        if (!st) return;
        var tmp = st.givenKey;
        st.givenKey = st.solveKey;
        st.solveKey = tmp;
        adoptScoreForGivenKey(sid, st, st.givenKey);
        render();
      });
    });

    document.querySelectorAll('[data-cond-slider]').forEach(function (slider) {
      slider.addEventListener('input', function () {
        var sid = slider.getAttribute('data-cond-slider');
        var st = conditionalState[sid];
        var val = parseFloat(slider.value);
        if (!st || isNaN(val)) return;
        st.givenScore = val;

        // Update sibling numeric box & preset chips without rebuilding the slider!
        var safeSid = safeCssAttrVal(sid);
        var numEl = document.querySelector('[data-cond-num="' + safeSid + '"]');
        if (numEl) {
          numEl.value = fmt(val, 1);
          applyTintClass(numEl, val);
        }
        var presetsEl = document.querySelector('[data-cond-presets="' + safeSid + '"]');
        if (presetsEl) {
          presetsEl.querySelectorAll('[data-cond-step]').forEach(function (chip) {
            var sv = parseFloat(chip.getAttribute('data-cond-step'));
            chip.classList.toggle('active', !isNaN(sv) && Math.abs(val - sv) < 0.05);
          });
        }
        updateConditionalLive(sid);
      });
    });

    document.querySelectorAll('[data-cond-num]').forEach(function (inp) {
      var commitNum = function () {
        var sid = inp.getAttribute('data-cond-num');
        var st = conditionalState[sid];
        if (!st) return;
        var v = parseDecimal(inp.value);
        if (Engine.isNum(v)) {
          st.givenScore = Math.round(Engine.clamp(v, 0, 10) * 100) / 100;
        }
        render();
      };
      inp.addEventListener('change', commitNum);
      inp.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          commitNum();
        }
      });
    });

    // Extra evaluations controls (when subject has 3+ pending / expected / recovery items)
    document.querySelectorAll('[data-cond-other-slider]').forEach(function (slider) {
      slider.addEventListener('input', function () {
        var sid = slider.getAttribute('data-cond-other-slider');
        var okey = slider.getAttribute('data-cond-other-key');
        var st = conditionalState[sid];
        var val = parseFloat(slider.value);
        if (!st || isNaN(val)) return;
        if (!st.otherScores) st.otherScores = {};
        if (!st.otherTouched) st.otherTouched = {};
        st.otherScores[okey] = val;
        st.otherTouched[okey] = true;

        // Update sibling numeric input, row highlight, and fixed count badge in place!
        slider.classList.remove('is-unset');
        var row = slider.closest('.cond-other-row');
        if (row) {
          row.classList.add('is-fixed');
          row.classList.remove('is-pending');
          var numEl = row.querySelector('[data-cond-other-num]');
          if (numEl) {
            numEl.value = fmt(val, 1);
            applyTintClass(numEl, val);
          }
        }
        var safeSid = safeCssAttrVal(sid);
        var boxEl = document.querySelector('[data-cond-others-box="' + safeSid + '"]');
        var pillEl = document.querySelector('[data-cond-others-pill="' + safeSid + '"]');
        if (boxEl && pillEl) {
          var totalRows = boxEl.querySelectorAll('.cond-other-row').length;
          var fixedRows = boxEl.querySelectorAll('.cond-other-row.is-fixed').length;
          pillEl.textContent = fixedRows === 0
            ? 'sin fijar (pendientes)'
            : (fixedRows === totalRows
              ? (fixedRows === 1 ? '1 fijada' : fixedRows + ' fijadas')
              : (fixedRows + ' de ' + totalRows + ' fijadas'));
        }
        updateConditionalLive(sid);
      });
      slider.addEventListener('change', function () {
        // After releasing drag, sync action buttons (✕ clear / ↺ Por defecto) cleanly
        render();
      });
    });

    document.querySelectorAll('[data-cond-other-num]').forEach(function (inp) {
      var commitOther = function () {
        var sid = inp.getAttribute('data-cond-other-num');
        var okey = inp.getAttribute('data-cond-other-key');
        var st = conditionalState[sid];
        if (!st) return;
        if (!st.otherScores) st.otherScores = {};
        if (!st.otherTouched) st.otherTouched = {};
        var raw = String(inp.value || '').trim();
        if (raw === '') {
          st.otherScores[okey] = null;
          st.otherTouched[okey] = true;
        } else {
          var v = parseDecimal(raw);
          if (Engine.isNum(v)) {
            st.otherScores[okey] = Math.round(Engine.clamp(v, 0, 10) * 100) / 100;
            st.otherTouched[okey] = true;
          }
        }
        render();
      };
      inp.addEventListener('change', commitOther);
      inp.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          commitOther();
        }
      });
    });

    document.querySelectorAll('[data-cond-other-clear]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var sid = btn.getAttribute('data-cond-other-clear');
        var okey = btn.getAttribute('data-cond-other-key');
        var st = conditionalState[sid];
        if (!st) return;
        if (!st.otherScores) st.otherScores = {};
        if (!st.otherTouched) st.otherTouched = {};
        st.otherScores[okey] = null;
        st.otherTouched[okey] = true;
        render();
      });
    });

    document.querySelectorAll('[data-cond-other-restore]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var sid = btn.getAttribute('data-cond-other-restore');
        var okey = btn.getAttribute('data-cond-other-key');
        var val = parseFloat(btn.getAttribute('data-cond-restore-val'));
        var st = conditionalState[sid];
        if (!st || isNaN(val)) return;
        if (!st.otherScores) st.otherScores = {};
        if (!st.otherTouched) st.otherTouched = {};
        st.otherScores[okey] = Engine.clamp(val, 0, 10);
        delete st.otherTouched[okey];
        render();
      });
    });

    document.querySelectorAll('[data-cond-others-reset]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var sid = btn.getAttribute('data-cond-others-reset');
        var st = conditionalState[sid];
        if (!st) return;
        st.otherScores = {};
        st.otherTouched = {};
        render();
      });
    });

    // Bind quick chips, matrix cells & Simulator handoff buttons across all conditional panels
    bindCondOutputEvents(document.getElementById('main-content'));
    bindSimBannerActions();
  }

  function bindCompCheckboxes() {
    document.querySelectorAll('[data-toggle-comp]').forEach(function (cb) {
      cb.addEventListener('change', function () {
        if (appMode !== 'edit') return;
        var found = findSubjectById(cb.getAttribute('data-toggle-comp'));
        if (!found) return;
        pushUndo();
        found.subject.compensated = cb.checked;
        saveState();
        render();
      });
    });
  }

  function bindQuarterEvents(quarterId) {
    var addBtn = document.getElementById('btn-q-add-subject') || document.getElementById('btn-empty-add-subject');
    if (addBtn) addBtn.addEventListener('click', function () { openSubjectModal(quarterId, null); });

    var editQBtn = document.getElementById('btn-edit-quarter');
    if (editQBtn) editQBtn.addEventListener('click', function () { openQuarterModal(quarterId); });

    var sortQBtn = document.getElementById('btn-sort-quarter-weight');
    if (sortQBtn) {
      sortQBtn.addEventListener('click', function () {
        var q = getQuarterById(quarterId);
        if (!q || !q.subjects.length) return;
        var allDesc = q.subjects.every(function (s) { return s.sortByWeight === 'desc'; });
        var allAsc = q.subjects.every(function (s) { return s.sortByWeight === 'asc'; });
        var nextMode = allDesc ? 'asc' : (allAsc ? 'none' : 'desc');
        q.subjects.forEach(function (s) { s.sortByWeight = nextMode; });
        if (!offlineReadOnly) saveState();
        render();
      });
    }

    document.querySelectorAll('[data-cycle-weight-sort]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var found = findSubjectById(btn.getAttribute('data-cycle-weight-sort'));
        if (!found) return;
        var cur = found.subject.sortByWeight || 'none';
        found.subject.sortByWeight = cur === 'none' ? 'desc' : (cur === 'desc' ? 'asc' : 'none');
        if (!offlineReadOnly) saveState();
        render();
      });
    });

    var toggleSubBtn = document.getElementById('btn-toggle-all-subnotes');
    if (toggleSubBtn) {
      toggleSubBtn.addEventListener('click', function () {
        showSubnotesDefault = !showSubnotesDefault;
        collapsedGroups = {};
        render();
      });
    }

    var openSimBtn = document.getElementById('btn-open-q-simulator');
    if (openSimBtn) {
      openSimBtn.addEventListener('click', function () {
        finalsFilter = 'quarter:' + quarterId;
        activeView = 'finals';
        render();
      });
    }

    document.querySelectorAll('[data-toggle-q-finals]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var qid = btn.getAttribute('data-toggle-q-finals');
        var evalNow = Engine.evaluateAll(state, countDraftChanges() > 0 ? draftGrades : null);
        var qrNow = evalNow.quarters.find(function (x) { return x.quarter.id === qid; });
        if (!qrNow) return;
        var isCur = isCurrentQuarter(qid);
        var curExpanded = isQuarterFinalsExpanded(qrNow, isCur, isCur ? getExamPeriodSubjects(qrNow) : []);
        finalsBoxExpandedOverride[qid] = !curExpanded;
        render();
      });
    });

    var jumpFinalsBtn = document.getElementById('btn-jump-q-finals');
    if (jumpFinalsBtn) {
      jumpFinalsBtn.addEventListener('click', function () {
        finalsBoxExpandedOverride[quarterId] = true;
        render();
        var box = document.getElementById('quarter-finals-box');
        if (box) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }

    bindCompCheckboxes();

    document.querySelectorAll('[data-collapse-sub]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var sid = btn.getAttribute('data-collapse-sub');
        collapsedSubjects[sid] = !collapsedSubjects[sid];
        render();
      });
    });

    document.querySelectorAll('[data-collapse-group]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var nid = btn.getAttribute('data-collapse-group');
        var currentlyCollapsed = Object.prototype.hasOwnProperty.call(collapsedGroups, nid)
          ? collapsedGroups[nid]
          : !showSubnotesDefault;
        collapsedGroups[nid] = !currentlyCollapsed;
        render();
      });
    });

    document.querySelectorAll('[data-toggle-flat-bonus]').forEach(function (cb) {
      cb.addEventListener('change', function () {
        var found = findSubjectById(cb.getAttribute('data-toggle-flat-bonus'));
        if (!found) return;
        pushUndo();
        found.subject.bonusActive = cb.checked;
        saveState();
        render();
      });
    });

    document.querySelectorAll('[data-edit-prof-grade]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openProfessorGradeModal(btn.getAttribute('data-edit-prof-grade'));
      });
    });

    document.querySelectorAll('[data-edit-subject]').forEach(function (btn) {
      btn.addEventListener('click', function () { openSubjectModal(quarterId, btn.getAttribute('data-edit-subject')); });
    });

    document.querySelectorAll('[data-delete-subject]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var found = findSubjectById(btn.getAttribute('data-delete-subject'));
        if (!found) return;
        pushUndo();
        found.quarter.subjects.splice(found.index, 1);
        saveState();
        render();
        showToast('Asignatura "' + found.subject.name + '" eliminada', 'info', 'Deshacer', undo);
      });
    });

    document.querySelectorAll('[data-sub-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var found = findSubjectById(btn.getAttribute('data-sub-mode'));
        var mode = btn.getAttribute('data-mode');
        if (!found || found.subject.calcMode === mode) return;
        pushUndo();
        found.subject.calcMode = mode;
        saveState();
        render();
      });
    });

    document.querySelectorAll('[data-toggle-sub-empty-zero]').forEach(function (cb) {
      cb.addEventListener('change', function () {
        var found = findSubjectById(cb.getAttribute('data-toggle-sub-empty-zero'));
        if (!found) return;
        pushUndo();
        found.subject.averageEmptyAsZero = cb.checked;
        saveState();
        render();
      });
    });

    document.querySelectorAll('[data-normalize-sub]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var found = findSubjectById(btn.getAttribute('data-normalize-sub'));
        if (!found) return;
        pushUndo();
        normalizeWeights(found.subject.items);
        saveState();
        render();
        showToast('Pesos ajustados al 100%', 'success');
      });
    });

    document.querySelectorAll('[data-normalize-node]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var found = findSubjectById(btn.getAttribute('data-sub-id'));
        if (!found) return;
        var ref = Engine.findNodeRef(found.subject.items, btn.getAttribute('data-normalize-node'));
        if (!ref) return;
        pushUndo();
        normalizeWeights(ref.node.children);
        saveState();
        render();
        showToast('Subpesos ajustados al 100%', 'success');
      });
    });

    document.querySelectorAll('[data-add-root-node]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var found = findSubjectById(btn.getAttribute('data-add-root-node'));
        if (!found) return;
        pushUndo();
        var regularSum = found.subject.items
          .filter(function (x) { return !x.isBonus; })
          .reduce(function (a, b) { return a + (b.weight || 0); }, 0);
        var rem = Math.max(0, Math.round((100 - regularSum) * 100) / 100);
        var newNode = DefaultData.createNode(uid('n'), 'Nueva evaluación', {
          weight: rem > 0 ? rem : 20,
          score: null
        });
        found.subject.items.push(newNode);
        saveState();
        render();
        focusNodeName(newNode.id);
      });
    });

    document.querySelectorAll('[data-add-subnode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var found = findSubjectById(btn.getAttribute('data-sub-id'));
        if (!found) return;
        var ref = Engine.findNodeRef(found.subject.items, btn.getAttribute('data-add-subnode'));
        if (!ref) return;
        pushUndo();
        var parent = ref.node;
        collapsedGroups[parent.id] = false;
        if (!parent.children) parent.children = [];

        var focusId = null;
        if (parent.children.length === 0) {
          if (Engine.isNum(parent.score)) {
            var f1 = DefaultData.createNode(uid('n'), 'Parte 1', { weight: 50, score: parent.score });
            var f2 = DefaultData.createNode(uid('n'), 'Parte 2', { weight: 50, score: null });
            parent.score = null;
            parent.children.push(f1, f2);
            focusId = f2.id;
          } else {
            var s1 = DefaultData.createNode(uid('n'), 'Subnota 1', { weight: 50, score: null });
            var s2 = DefaultData.createNode(uid('n'), 'Subnota 2', { weight: 50, score: null });
            parent.children.push(s1, s2);
            focusId = s1.id;
          }
        } else {
          var idx = parent.children.length + 1;
          var regularSum = parent.children
            .filter(function (x) { return !x.isBonus; })
            .reduce(function (a, b) { return a + (b.weight || 0); }, 0);
          var rem = Math.max(0, Math.round((100 - regularSum) * 100) / 100);
          var child = DefaultData.createNode(uid('n'), 'Subnota ' + idx, {
            weight: parent.calcMode === 'weighted' ? (rem > 0 ? rem : 20) : 0,
            score: null
          });
          parent.children.push(child);
          focusId = child.id;
        }
        saveState();
        render();
        if (focusId) focusNodeName(focusId);
      });
    });

    document.querySelectorAll('[data-node-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var found = findSubjectById(btn.getAttribute('data-sub-id'));
        if (!found) return;
        var ref = Engine.findNodeRef(found.subject.items, btn.getAttribute('data-node-mode'));
        var mode = btn.getAttribute('data-mode');
        if (!ref || ref.node.calcMode === mode) return;
        pushUndo();
        ref.node.calcMode = mode;
        if (mode === 'weighted' && ref.node.children.length > 0) {
          var sum = ref.node.children.reduce(function (a, c) { return a + (c.weight || 0); }, 0);
          if (sum === 0) {
            var each = Math.round((100 / ref.node.children.length) * 100) / 100;
            ref.node.children.forEach(function (c) { c.weight = each; });
          }
        }
        saveState();
        render();
      });
    });

    document.querySelectorAll('[data-toggle-empty-zero]').forEach(function (cb) {
      cb.addEventListener('change', function () {
        var found = findSubjectById(cb.getAttribute('data-sub-id'));
        if (!found) return;
        var ref = Engine.findNodeRef(found.subject.items, cb.getAttribute('data-toggle-empty-zero'));
        if (!ref) return;
        pushUndo();
        ref.node.averageEmptyAsZero = cb.checked;
        saveState();
        render();
      });
    });

    document.querySelectorAll('[data-config-node]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openNodeConfigModal(btn.getAttribute('data-sub-id'), btn.getAttribute('data-config-node'));
      });
    });

    document.querySelectorAll('[data-del-node]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var found = findSubjectById(btn.getAttribute('data-sub-id'));
        if (!found) return;
        var ref = Engine.findNodeRef(found.subject.items, btn.getAttribute('data-del-node'));
        if (!ref) return;
        pushUndo();
        var name = ref.node.name;
        ref.list.splice(ref.index, 1);
        saveState();
        render();
        showToast('Evaluación "' + name + '" eliminada', 'info', 'Deshacer', undo);
      });
    });

    document.querySelectorAll('[data-node-name]').forEach(function (inp) {
      inp.addEventListener('change', function () {
        var found = findSubjectById(inp.getAttribute('data-sub-id'));
        if (!found) return;
        var ref = Engine.findNodeRef(found.subject.items, inp.getAttribute('data-node-name'));
        if (!ref) return;
        var val = inp.value.trim() || 'Sin nombre';
        if (ref.node.name !== val) {
          pushUndo();
          ref.node.name = val;
          saveState();
          render();
        }
      });
    });

    document.querySelectorAll('[data-node-weight]').forEach(function (inp) {
      inp.addEventListener('change', function () {
        var found = findSubjectById(inp.getAttribute('data-sub-id'));
        if (!found) return;
        var ref = Engine.findNodeRef(found.subject.items, inp.getAttribute('data-node-weight'));
        if (!ref) return;
        var val = parseDecimal(inp.value);
        pushUndo();
        ref.node.weight = Engine.isNum(val) ? Math.max(0, Math.min(200, val)) : 0;
        saveState();
        render();
      });
    });

    // Toggle "Nota esperada" (italic / provisional vs definitive bold)
    document.querySelectorAll('[data-toggle-expected]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var sid = btn.getAttribute('data-sub-id');
        var nid = btn.getAttribute('data-toggle-expected');
        var found = findSubjectById(sid);
        if (!found) return;
        var ref = Engine.findNodeRef(found.subject.items, nid);
        if (!ref) return;
        if (appMode === 'normal') {
          var cur = getDraftDisplayExpected(sid, ref.node).value;
          setDraftExpected(sid, nid, !cur);
          render();
        } else {
          pushUndo();
          ref.node.isExpected = !ref.node.isExpected;
          saveState();
          render();
        }
      });
    });

    // Individual grade reset buttons (in Normal draft mode)
    document.querySelectorAll('[data-reset-node]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        resetDraftKey(btn.getAttribute('data-sub-id'), btn.getAttribute('data-reset-node'), false);
      });
    });

    document.querySelectorAll('[data-reset-node-recu]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        resetDraftKey(btn.getAttribute('data-sub-id'), btn.getAttribute('data-reset-node-recu'), true);
      });
    });

    // Score editing: in Normal mode writes to non-destructive draftGrades (until Guardar!); in Edit mode saves directly.
    document.querySelectorAll('[data-node-score]').forEach(function (inp) {
      var focusSnap = null;
      inp.addEventListener('focus', function () {
        if (appMode === 'edit') focusSnap = clone(state);
      });
      inp.addEventListener('input', function () {
        var sid = inp.getAttribute('data-sub-id');
        var nid = inp.getAttribute('data-node-score');
        var found = findSubjectById(sid);
        if (!found) return;
        var ref = Engine.findNodeRef(found.subject.items, nid);
        if (!ref) return;
        var parsed = parseScoreInput(inp.value);
        var clamped = Engine.isNum(parsed.value) ? Engine.clamp(parsed.value, 0, 10) : null;

        if (appMode === 'normal') {
          setDraftValue(sid, nid, clamped, false);
          if (parsed.forceExpected && Engine.isNum(clamped)) setDraftExpected(sid, nid, true);
          else if (!Engine.isNum(clamped)) setDraftExpected(sid, nid, false);
          var isExpNow = Engine.isNum(clamped) && getDraftDisplayExpected(sid, ref.node).value;
          inp.classList.remove('is-pending', 'grade-tint-red', 'grade-tint-yellow', 'grade-tint-green', 'is-draft', 'score-expected');
          inp.classList.add(Engine.isNum(clamped) ? gradeTintClass(clamped) : 'is-pending');
          if (isExpNow) inp.classList.add('score-expected');
          if (!sameScore(clamped, ref.node.score) || isExpNow !== Boolean(ref.node.isExpected)) inp.classList.add('is-draft');
          var evDraft = Engine.evaluateSubject(found.subject, draftGrades[sid] || null);
          var pillDraft = document.querySelector('[data-live-sub-grade="' + safeCssAttrVal(sid) + '"]');
          if (pillDraft) {
            pillDraft.textContent = fmt(evDraft.grade, 2);
            pillDraft.classList.toggle('is-definitive', Boolean(evDraft.isDefinitive));
            pillDraft.classList.toggle('is-provisional', !evDraft.isDefinitive);
          }
          var rangeDraft = document.querySelector('[data-live-sub-range="' + safeCssAttrVal(sid) + '"]');
          if (rangeDraft && !evDraft.hasManualGrade) {
            if (evDraft.hasPending || !evDraft.isDefinitive) {
              var minD = Engine.computeMinGuaranteed(found.subject, draftGrades[sid] || null);
              var maxD = Engine.computeMaxPossible(found.subject, draftGrades[sid] || null);
              rangeDraft.textContent = 'mín ' + fmt(minD, 2) + ' · máx ' + fmt(maxD, 2);
            } else {
              rangeDraft.textContent = '/ 10';
            }
          }
        } else {
          ref.node.score = clamped;
          if (parsed.forceExpected && Engine.isNum(clamped)) ref.node.isExpected = true;
          else if (!Engine.isNum(clamped)) ref.node.isExpected = false;
          inp.classList.remove('is-pending', 'grade-tint-red', 'grade-tint-yellow', 'grade-tint-green', 'score-expected');
          inp.classList.add(Engine.isNum(ref.node.score) ? gradeTintClass(ref.node.score) : 'is-pending');
          if (Engine.isNum(ref.node.score) && ref.node.isExpected) inp.classList.add('score-expected');
          var ev = Engine.evaluateSubject(found.subject);
          var pill = document.querySelector('[data-live-sub-grade="' + safeCssAttrVal(sid) + '"]');
          if (pill) {
            pill.textContent = fmt(ev.grade, 2);
            pill.classList.toggle('is-definitive', Boolean(ev.isDefinitive));
            pill.classList.toggle('is-provisional', !ev.isDefinitive);
          }
          var rangeEl = document.querySelector('[data-live-sub-range="' + safeCssAttrVal(sid) + '"]');
          if (rangeEl && !ev.hasManualGrade) {
            if (ev.hasPending || !ev.isDefinitive) {
              var minE = Engine.computeMinGuaranteed(found.subject);
              var maxE = Engine.computeMaxPossible(found.subject);
              rangeEl.textContent = 'mín ' + fmt(minE, 2) + ' · máx ' + fmt(maxE, 2);
            } else {
              rangeEl.textContent = '/ 10';
            }
          }
          saveState();
        }
      });
      inp.addEventListener('change', function () {
        var sid = inp.getAttribute('data-sub-id');
        var nid = inp.getAttribute('data-node-score');
        var found = findSubjectById(sid);
        if (!found) return;
        var ref = Engine.findNodeRef(found.subject.items, nid);
        if (!ref) return;
        var parsed = parseScoreInput(inp.value);
        var clamped = Engine.isNum(parsed.value) ? Engine.clamp(parsed.value, 0, 10) : null;

        if (appMode === 'normal') {
          setDraftValue(sid, nid, clamped, false);
          if (parsed.forceExpected && Engine.isNum(clamped)) setDraftExpected(sid, nid, true);
          else if (!Engine.isNum(clamped)) setDraftExpected(sid, nid, false);
          render();
        } else {
          if (focusSnap) {
            undoStack.push(focusSnap);
            if (undoStack.length > 35) undoStack.shift();
            updateUndoButton();
            focusSnap = null;
          }
          ref.node.score = clamped;
          if (parsed.forceExpected && Engine.isNum(clamped)) ref.node.isExpected = true;
          else if (!Engine.isNum(clamped)) ref.node.isExpected = false;
          saveState();
          render();
        }
      });
    });

    document.querySelectorAll('[data-node-recu]').forEach(function (inp) {
      inp.addEventListener('change', function () {
        var sid = inp.getAttribute('data-sub-id');
        var nid = inp.getAttribute('data-node-recu');
        var found = findSubjectById(sid);
        if (!found) return;
        var ref = Engine.findNodeRef(found.subject.items, nid);
        if (!ref) return;
        var rawVal = parseDecimal(inp.value);
        var clamped = Engine.isNum(rawVal) ? Engine.clamp(rawVal, 0, 10) : null;
        if (appMode === 'normal') {
          setDraftValue(sid, nid, clamped, true);
          render();
        } else {
          pushUndo();
          ref.node.recoveryScore = clamped;
          saveState();
          render();
        }
      });
    });
  }

  function focusNodeName(nodeId) {
    var inp = document.querySelector('[data-node-name="' + nodeId + '"]');
    if (inp) { inp.focus(); inp.select(); }
  }

  function normalizeWeights(items) {
    var regulars = items.filter(function (x) { return !x.isBonus; });
    if (!regulars.length) return;
    var sum = regulars.reduce(function (a, b) { return a + (b.weight || 0); }, 0);
    if (sum <= 0) {
      var each = Math.round((100 / regulars.length) * 100) / 100;
      regulars.forEach(function (x) { x.weight = each; });
    } else {
      var running = 0;
      for (var i = 0; i < regulars.length; i++) {
        if (i === regulars.length - 1) {
          regulars[i].weight = Math.round((100 - running) * 100) / 100;
        } else {
          var w = Math.round(((regulars[i].weight / sum) * 100) * 100) / 100;
          regulars[i].weight = w;
          running += w;
        }
      }
    }
  }

  // =========================================================================
  // Modals: Subject Difficulty Color, Finals Color Customizer, Quarter, Subject, Node, Settings, Backup
  // =========================================================================

  function openUnsavedDraftsModal() {
    var n = countDraftChanges();
    var html =
      '<div class="modal-header">' +
        '<h3 class="modal-title">Notas de prueba sin guardar</h3>' +
        '<button class="icon-btn" id="m-close">✕</button>' +
      '</div>' +
      '<p style="font-size:0.86rem;color:var(--text-secondary);margin-top:0;">Tienes <strong>' + n + (n === 1 ? ' nota modificada' : ' notas modificadas') + '</strong> en modo prueba. ¿Qué quieres hacer antes de desbloquear la edición total?</p>' +
      '<div style="display:flex;flex-direction:column;gap:9px;margin-top:14px;">' +
        '<button type="button" class="btn btn-primary" id="ud-save">💾 Guardar notas y desbloquear edición</button>' +
        '<button type="button" class="btn btn-danger-soft" id="ud-discard">↺ Descartar notas de prueba y desbloquear</button>' +
        '<button type="button" class="btn btn-secondary" id="m-cancel">Cancelar</button>' +
      '</div>';

    openModal(html, function (dialog) {
      dialog.querySelector('#m-close').onclick = closeModal;
      dialog.querySelector('#m-cancel').onclick = closeModal;
      dialog.querySelector('#ud-save').onclick = function () {
        commitAllDrafts();
        closeModal();
        setAppMode('edit', true);
      };
      dialog.querySelector('#ud-discard').onclick = function () {
        draftGrades = {};
        closeModal();
        setAppMode('edit', true);
      };
    });
  }

  /**
   * Find unapproved subjects across the degree that have never been passed yet,
   * so we can suggest them as 1-click retakes when adding a new subject!
   */
  function getFailedSubjectsForRetake() {
    var baseEval = Engine.evaluateAll(state);
    var byName = {};

    baseEval.quarters.forEach(function (qr) {
      qr.subjects.forEach(function (sr) {
        var key = sr.subject.name.trim().toLowerCase();
        if (!byName[key]) {
          byName[key] = {
            everApproved: false,
            maxEnroll: 0,
            latestUnapproved: null
          };
        }
        var entry = byName[key];
        if (sr.isApproved) entry.everApproved = true;
        var enr = sr.subject.enrollments || 1;
        if (enr > entry.maxEnroll) entry.maxEnroll = enr;
        if (!sr.isApproved) {
          entry.latestUnapproved = sr;
        }
      });
    });

    var suggestions = [];
    Object.keys(byName).forEach(function (key) {
      var e = byName[key];
      if (!e.everApproved && e.latestUnapproved) {
        suggestions.push({
          sr: e.latestUnapproved,
          nextEnrollments: e.maxEnroll + 1
        });
      }
    });
    return suggestions;
  }

  /**
   * Deep-clone a subject's item tree for retaking: fresh unique IDs, empty scores,
   * and remapped liftRule sourceNodeIds!
   */
  function cloneStructureWithoutScores(items) {
    var idMap = {};
    function assignIds(list) {
      return (list || []).map(function (n) {
        var newId = uid('n');
        idMap[n.id] = newId;
        var copy = clone(n);
        copy.id = newId;
        copy.score = null;
        copy.isExpected = false;
        copy.recoveryScore = null;
        copy.children = assignIds(n.children || []);
        return copy;
      });
    }
    function remapRules(list) {
      list.forEach(function (n) {
        if (n.liftRule && n.liftRule.sourceNodeId && idMap[n.liftRule.sourceNodeId]) {
          n.liftRule.sourceNodeId = idMap[n.liftRule.sourceNodeId];
        }
        if (n.children && n.children.length) remapRules(n.children);
      });
    }
    var cloned = assignIds(items);
    remapRules(cloned);
    return cloned;
  }

  function openProfessorGradeModal(subjectId) {
    if (offlineReadOnly) {
      showToast('📡 Modo sin conexión (solo lectura): reconecta para editar la nota.', 'warning');
      return;
    }
    var found = findSubjectById(subjectId);
    if (!found) return;
    var sub = found.subject;
    var ev = Engine.evaluateSubject(sub, draftGrades[sub.id] || null);
    var hasManual = Engine.isNum(sub.manualGrade);

    var html =
      '<div class="modal-header">' +
        '<h3 class="modal-title">🎓 Nota final del profesor — ' + esc(sub.name) + '</h3>' +
        '<button class="icon-btn" id="m-close">✕</button>' +
      '</div>' +
      '<div style="padding:10px 13px;border-radius:10px;background:var(--bg-surface-subtle);border:1px solid var(--border-subtle);margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;">' +
        '<span style="font-size:0.83rem;color:var(--text-secondary);">Nota calculada según porcentajes:</span>' +
        '<strong class="num" style="font-size:1.1rem;">' + fmt(ev.calculatedGrade, 2) + ' / 10</strong>' +
      '</div>' +
      '<form id="m-prof-form">' +
        '<div class="form-group">' +
          '<label class="form-label">Nota final asignada por el profesor (deja vacío para usar la calculada)</label>' +
          '<input type="text" inputmode="decimal" class="form-control num" id="mp-grade" value="' + (hasManual ? esc(String(sub.manualGrade)) : '') + '" placeholder="Ej: 5.00" />' +
        '</div>' +
        '<div class="form-group">' +
          '<label class="form-label">Motivo / comentario (opcional)</label>' +
          '<input type="text" class="form-control" id="mp-note" value="' + esc(sub.manualGradeNote || '') + '" placeholder="Ej: Subida en revisión / ajuste de actas" />' +
        '</div>' +
        '<div class="modal-footer" style="justify-content:space-between;">' +
          (hasManual
            ? '<button type="button" class="btn btn-sm btn-danger-soft" id="mp-clear">Quitar nota del profe</button>'
            : '<span></span>') +
          '<div style="display:flex;gap:8px;">' +
            '<button type="button" class="btn btn-secondary" id="m-cancel">Cancelar</button>' +
            '<button type="submit" class="btn btn-primary">Guardar nota</button>' +
          '</div>' +
        '</div>' +
      '</form>';

    openModal(html, function (dialog) {
      dialog.querySelector('#m-close').onclick = closeModal;
      dialog.querySelector('#m-cancel').onclick = closeModal;
      var clearBtn = dialog.querySelector('#mp-clear');
      if (clearBtn) {
        clearBtn.onclick = function () {
          pushUndo();
          sub.manualGrade = null;
          sub.manualGradeNote = '';
          saveState();
          closeModal();
          render();
          showToast('Se volvió a usar la nota calculada por porcentajes', 'info', 'Deshacer', undo);
        };
      }
      dialog.querySelector('#m-prof-form').onsubmit = function (e) {
        e.preventDefault();
        var val = parseDecimal(dialog.querySelector('#mp-grade').value);
        var note = dialog.querySelector('#mp-note').value.trim();
        pushUndo();
        if (Engine.isNum(val)) {
          sub.manualGrade = Engine.clamp(val, 0, 10);
          sub.manualGradeNote = note;
        } else {
          sub.manualGrade = null;
          sub.manualGradeNote = '';
        }
        saveState();
        closeModal();
        render();
        showToast(Engine.isNum(sub.manualGrade) ? ('Nota del profesor fijada en ' + fmt(sub.manualGrade, 2)) : 'Nota del profesor eliminada', 'success', 'Deshacer', undo);
      };
    });
  }

  function openSubjectColorModal(subjectId) {
    var found = findSubjectById(subjectId);
    if (!found) return;
    var sub = found.subject;
    var currentColor = sub.difficultyColor || null;

    var swatchesHtml = '';
    DefaultData.SUBJECT_COLOR_PRESETS.forEach(function (p) {
      var isSel = (currentColor || null) === p.color || (currentColor && p.color && currentColor.toLowerCase() === p.color.toLowerCase());
      swatchesHtml +=
        '<button type="button" class="swatch-btn ' + (isSel ? 'selected' : '') + '" data-swatch-color="' + esc(p.color || '') + '">' +
          '<span class="diff-dot" style="background:' + (p.color || 'transparent') + ';border-style:' + (p.color ? 'solid' : 'dashed') + ';"></span>' +
          '<span>' + esc(p.label) + '</span>' +
        '</button>';
    });

    var html =
      '<div class="modal-header">' +
        '<h3 class="modal-title">🎨 Color de dificultad — ' + esc(sub.name) + '</h3>' +
        '<button class="icon-btn" id="m-close">✕</button>' +
      '</div>' +
      '<p style="font-size:0.82rem;color:var(--text-secondary);margin-top:0;">Marca visualmente cómo de difícil ves esta asignatura (se verá en su tarjeta, en Resumen Global y en la Calculadora de Finales).</p>' +
      '<div class="color-swatches-grid" style="margin-bottom:16px;">' + swatchesHtml + '</div>' +
      '<div class="color-config-row">' +
        '<span><strong>Color libre personalizado</strong></span>' +
        '<input type="color" class="color-input-native" id="sc-custom-picker" value="' + esc(currentColor || '#ef4444') + '" />' +
        '<button type="button" class="btn btn-sm btn-primary" id="sc-apply-custom">Usar este</button>' +
      '</div>' +
      '<div class="modal-footer">' +
        '<button type="button" class="btn btn-secondary" id="m-cancel">Cerrar</button>' +
      '</div>';

    openModal(html, function (dialog) {
      dialog.querySelector('#m-close').onclick = closeModal;
      dialog.querySelector('#m-cancel').onclick = closeModal;

      dialog.querySelectorAll('[data-swatch-color]').forEach(function (btn) {
        btn.onclick = function () {
          var c = btn.getAttribute('data-swatch-color') || null;
          pushUndo();
          sub.difficultyColor = c;
          saveState();
          closeModal();
          render();
          showToast('Color actualizado para ' + sub.name, 'success');
        };
      });

      dialog.querySelector('#sc-apply-custom').onclick = function () {
        var c = dialog.querySelector('#sc-custom-picker').value;
        pushUndo();
        sub.difficultyColor = c;
        saveState();
        closeModal();
        render();
        showToast('Color personalizado aplicado', 'success');
      };
    });
  }

  function openFinalsColorsModal() {
    var fc = clone(getFinalsColors());

    var presetsHtml = '';
    DefaultData.FINALS_COLOR_PRESETS.forEach(function (p, idx) {
      presetsHtml +=
        '<button type="button" class="btn btn-xs btn-secondary" data-fc-preset="' + idx + '">' +
          '<span class="diff-dot" style="background:' + p.colors.easy + ';"></span>' +
          '<span class="diff-dot" style="background:' + p.colors.medium + ';"></span>' +
          '<span class="diff-dot" style="background:' + p.colors.veryHard + ';"></span>' +
          ' ' + esc(p.name) +
        '</button>';
    });

    var html =
      '<div class="modal-header">' +
        '<h3 class="modal-title">🎨 Personalizar Colores de Calculadora de Finales</h3>' +
        '<button class="icon-btn" id="m-close">✕</button>' +
      '</div>' +
      '<p style="font-size:0.81rem;color:var(--text-secondary);margin-top:0;">Elige qué color y umbrales usar según la nota que necesites sacar en el examen final.</p>' +

      '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px;">' + presetsHtml + '</div>' +

      '<div id="fc-preview-bar" class="finals-legend-strip" style="margin-bottom:14px;"></div>' +

      '<form id="m-fc-form">' +
        '<div class="color-config-row"><span><strong>Ya aprobada / conseguida</strong></span><span></span><input type="color" class="color-input-native" id="fc-achieved" value="' + esc(fc.achieved) + '" /></div>' +
        '<div class="color-config-row"><span><strong>Ya compensable</strong></span><span></span><input type="color" class="color-input-native" id="fc-compensable" value="' + esc(fc.compensable) + '" /></div>' +
        '<div class="color-config-row">' +
          '<span><strong>Fácil</strong> (0 hasta umbral)</span>' +
          '<div class="inline-num-wrap" style="width:74px;"><input type="number" step="0.5" min="0.5" max="9" class="inline-num-input" id="fc-easyMax" value="' + fc.easyMax + '" /></div>' +
          '<input type="color" class="color-input-native" id="fc-easy" value="' + esc(fc.easy) + '" />' +
        '</div>' +
        '<div class="color-config-row">' +
          '<span><strong>Media</strong> (hasta umbral)</span>' +
          '<div class="inline-num-wrap" style="width:74px;"><input type="number" step="0.5" min="1" max="9.5" class="inline-num-input" id="fc-mediumMax" value="' + fc.mediumMax + '" /></div>' +
          '<input type="color" class="color-input-native" id="fc-medium" value="' + esc(fc.medium) + '" />' +
        '</div>' +
        '<div class="color-config-row">' +
          '<span><strong>Difícil</strong> (hasta umbral)</span>' +
          '<div class="inline-num-wrap" style="width:74px;"><input type="number" step="0.5" min="1.5" max="10" class="inline-num-input" id="fc-hardMax" value="' + fc.hardMax + '" /></div>' +
          '<input type="color" class="color-input-native" id="fc-hard" value="' + esc(fc.hard) + '" />' +
        '</div>' +
        '<div class="color-config-row"><span><strong>Muy difícil</strong> (por encima del umbral)</span><span></span><input type="color" class="color-input-native" id="fc-veryHard" value="' + esc(fc.veryHard) + '" /></div>' +
        '<div class="color-config-row"><span><strong>Imposible</strong> (&gt; 10)</span><span></span><input type="color" class="color-input-native" id="fc-impossible" value="' + esc(fc.impossible) + '" /></div>' +

        '<div class="modal-footer" style="justify-content:space-between;">' +
          '<button type="button" class="btn btn-sm btn-ghost" id="fc-reset-def">↺ Por defecto</button>' +
          '<div style="display:flex;gap:8px;">' +
            '<button type="button" class="btn btn-secondary" id="m-cancel">Cancelar</button>' +
            '<button type="submit" class="btn btn-primary">Guardar colores</button>' +
          '</div>' +
        '</div>' +
      '</form>';

    openModal(html, function (dialog) {
      dialog.querySelector('#m-close').onclick = closeModal;
      dialog.querySelector('#m-cancel').onclick = closeModal;

      function readDraft() {
        return {
          achieved: dialog.querySelector('#fc-achieved').value,
          compensable: dialog.querySelector('#fc-compensable').value,
          easy: dialog.querySelector('#fc-easy').value,
          medium: dialog.querySelector('#fc-medium').value,
          hard: dialog.querySelector('#fc-hard').value,
          veryHard: dialog.querySelector('#fc-veryHard').value,
          impossible: dialog.querySelector('#fc-impossible').value,
          easyMax: parseFloat(dialog.querySelector('#fc-easyMax').value) || 4.0,
          mediumMax: parseFloat(dialog.querySelector('#fc-mediumMax').value) || 6.5,
          hardMax: parseFloat(dialog.querySelector('#fc-hardMax').value) || 8.5
        };
      }

      function updatePreview() {
        var d = readDraft();
        var box = dialog.querySelector('#fc-preview-bar');
        box.innerHTML =
          '<span style="font-weight:700;color:var(--text-secondary);">Vista previa:</span>' +
          '<span class="color-pill" style="font-size:0.72rem;' + pillStyleFromHex(d.achieved) + '">Aprobada ✓</span>' +
          '<span class="color-pill" style="font-size:0.72rem;' + pillStyleFromHex(d.compensable) + '">Compensada</span>' +
          '<span class="color-pill" style="font-size:0.72rem;' + pillStyleFromHex(d.easy) + '">' + fmt(Math.max(0.5, d.easyMax - 1), 2) + '</span>' +
          '<span class="color-pill" style="font-size:0.72rem;' + pillStyleFromHex(d.medium) + '">' + fmt((d.easyMax + d.mediumMax) / 2, 2) + '</span>' +
          '<span class="color-pill" style="font-size:0.72rem;' + pillStyleFromHex(d.hard) + '">' + fmt((d.mediumMax + d.hardMax) / 2, 2) + '</span>' +
          '<span class="color-pill" style="font-size:0.72rem;' + pillStyleFromHex(d.veryHard) + '">' + fmt(Math.min(9.9, d.hardMax + 0.8), 2) + '</span>' +
          '<span class="color-pill" style="font-size:0.72rem;' + pillStyleFromHex(d.impossible) + '">&gt;10</span>';
      }

      function applyToInputs(obj) {
        ['achieved', 'compensable', 'easy', 'medium', 'hard', 'veryHard', 'impossible'].forEach(function (k) {
          if (obj[k]) dialog.querySelector('#fc-' + k).value = obj[k];
        });
        if (Engine.isNum(obj.easyMax)) dialog.querySelector('#fc-easyMax').value = obj.easyMax;
        if (Engine.isNum(obj.mediumMax)) dialog.querySelector('#fc-mediumMax').value = obj.mediumMax;
        if (Engine.isNum(obj.hardMax)) dialog.querySelector('#fc-hardMax').value = obj.hardMax;
        updatePreview();
      }

      dialog.querySelectorAll('input').forEach(function (inp) {
        inp.addEventListener('input', updatePreview);
      });

      dialog.querySelectorAll('[data-fc-preset]').forEach(function (btn) {
        btn.onclick = function () {
          var preset = DefaultData.FINALS_COLOR_PRESETS[parseInt(btn.getAttribute('data-fc-preset'), 10)];
          if (preset) applyToInputs(preset.colors);
        };
      });

      dialog.querySelector('#fc-reset-def').onclick = function () {
        applyToInputs(DefaultData.getDefaultFinalsColors());
      };

      dialog.querySelector('#m-fc-form').onsubmit = function (e) {
        e.preventDefault();
        var d = readDraft();
        // Ensure ascending thresholds
        if (d.mediumMax < d.easyMax) d.mediumMax = d.easyMax;
        if (d.hardMax < d.mediumMax) d.hardMax = d.mediumMax;
        pushUndo();
        state.settings.finalsColors = d;
        saveState();
        closeModal();
        render();
        showToast('Colores de finales guardados', 'success');
      };

      updatePreview();
    });
  }

  function openQuarterModal(quarterId) {
    var q = quarterId ? getQuarterById(quarterId) : null;
    var nextNum = state.quarters.length + 1;
    var defaultName = q ? q.name : ('Q' + nextNum);
    var defaultPhase = q ? q.phase : (nextNum <= 2 ? 1 : 2);

    var html =
      '<div class="modal-header">' +
        '<h3 class="modal-title">' + (q ? 'Editar Cuatrimestre' : 'Nuevo Cuatrimestre') + '</h3>' +
        '<button class="icon-btn" id="m-close">✕</button>' +
      '</div>' +
      '<form id="m-quarter-form">' +
        '<div class="form-group">' +
          '<label class="form-label">Nombre del cuatrimestre</label>' +
          '<input type="text" class="form-control" id="mq-name" value="' + esc(defaultName) + '" required placeholder="Ej: Q4, Q5..." />' +
        '</div>' +
        '<div class="form-group">' +
          '<label class="form-label">Fase académica</label>' +
          '<select class="form-control" id="mq-phase">' +
            '<option value="1" ' + (defaultPhase === 1 ? 'selected' : '') + '>Fase Inicial (Fase 1)</option>' +
            '<option value="2" ' + (defaultPhase === 2 ? 'selected' : '') + '>Fase Final (Fase 2)</option>' +
          '</select>' +
        '</div>' +
        '<div class="modal-footer" style="justify-content:space-between;">' +
          (q && state.quarters.length > 1
            ? '<button type="button" class="btn btn-danger-soft btn-sm" id="mq-delete">Eliminar ' + esc(q.name) + '</button>'
            : '<span></span>') +
          '<div style="display:flex;gap:8px;">' +
            '<button type="button" class="btn btn-secondary" id="m-cancel">Cancelar</button>' +
            '<button type="submit" class="btn btn-primary">' + (q ? 'Guardar' : 'Crear') + '</button>' +
          '</div>' +
        '</div>' +
      '</form>';

    openModal(html, function (dialog) {
      dialog.querySelector('#m-close').onclick = closeModal;
      dialog.querySelector('#m-cancel').onclick = closeModal;
      var delBtn = dialog.querySelector('#mq-delete');
      if (delBtn && q) {
        delBtn.onclick = function () {
          if (!confirm('¿Eliminar ' + q.name + ' y todas sus asignaturas?')) return;
          pushUndo();
          state.quarters = state.quarters.filter(function (x) { return x.id !== q.id; });
          activeView = 'global';
          saveState();
          closeModal();
          render();
          showToast('Cuatrimestre eliminado', 'info', 'Deshacer', undo);
        };
      }
      dialog.querySelector('#m-quarter-form').onsubmit = function (e) {
        e.preventDefault();
        var name = dialog.querySelector('#mq-name').value.trim();
        var phase = parseInt(dialog.querySelector('#mq-phase').value, 10) || 2;
        if (!name) return;
        pushUndo();
        if (q) {
          q.name = name;
          q.phase = phase;
        } else {
          var newQ = { id: uid('q'), name: name, phase: phase, subjects: [] };
          state.quarters.push(newQ);
          activeView = 'quarter:' + newQ.id;
        }
        saveState();
        closeModal();
        render();
        showToast(q ? 'Cuatrimestre actualizado' : 'Cuatrimestre "' + name + '" creado', 'success');
      };
    });
  }

  function openSubjectModal(defaultQuarterId, subjectId) {
    var found = subjectId ? findSubjectById(subjectId) : null;
    var sub = found ? found.subject : null;
    var currentQId = found ? found.quarter.id : (defaultQuarterId || (state.quarters[0] && state.quarters[0].id));
    var selectedDiffColor = sub ? (sub.difficultyColor || '') : '';
    var retakeSourceSub = null;

    var retakeSuggestions = !sub ? getFailedSubjectsForRetake() : [];
    var retakeBoxHtml = '';
    if (retakeSuggestions.length > 0) {
      var chipsHtml = '';
      retakeSuggestions.forEach(function (item, idx) {
        var rSub = item.sr.subject;
        var statusTxt = item.sr.status === 'failed' ? 'Susp.' : 'No aprob.';
        chipsHtml +=
          '<button type="button" class="retake-chip" data-retake-idx="' + idx + '" title="Rellenar datos y copiar estructura de ' + esc(rSub.name) + ' como ' + item.nextEnrollments + 'ª matrícula">' +
            '<span>↺ ' + esc(rSub.name) + '</span>' +
            '<span class="num" style="opacity:0.85;font-size:0.72rem;">' + fmt(item.sr.grade, 2) + ' (' + esc(item.sr.quarterName) + ' · ' + statusTxt + ') → ' + item.nextEnrollments + 'ª mat.</span>' +
          '</button>';
      });
      retakeBoxHtml =
        '<div class="retake-box">' +
          '<div class="retake-box-title">↺ Sugerencias para recursar (asignaturas suspendidas / no aprobadas)</div>' +
          '<div class="retake-chips">' + chipsHtml + '</div>' +
        '</div>';
    }

    var qOpts = '';
    state.quarters.forEach(function (q) {
      qOpts += '<option value="' + esc(q.id) + '" ' + (q.id === currentQId ? 'selected' : '') + '>' + esc(q.name) + ' (Fase ' + q.phase + ')</option>';
    });

    var colorSwatchesHtml = '';
    DefaultData.SUBJECT_COLOR_PRESETS.forEach(function (p) {
      var val = p.color || '';
      var isSel = selectedDiffColor.toLowerCase() === val.toLowerCase();
      colorSwatchesHtml +=
        '<button type="button" class="swatch-btn ' + (isSel ? 'selected' : '') + '" data-ms-swatch="' + esc(val) + '">' +
          '<span class="diff-dot" style="background:' + (p.color || 'transparent') + ';border-style:' + (p.color ? 'solid' : 'dashed') + ';"></span>' +
          '<span>' + esc(p.label) + '</span>' +
        '</button>';
    });

    var html =
      '<div class="modal-header">' +
        '<h3 class="modal-title">' + (sub ? 'Editar Asignatura' : 'Nueva Asignatura') + '</h3>' +
        '<button class="icon-btn" id="m-close">✕</button>' +
      '</div>' +
      retakeBoxHtml +
      '<form id="m-sub-form">' +
        '<div class="form-group">' +
          '<label class="form-label">Nombre de la asignatura</label>' +
          '<input type="text" class="form-control" id="ms-name" value="' + esc(sub ? sub.name : '') + '" required placeholder="Ej: Mecánica de Fluidos..." />' +
        '</div>' +
        '<div class="form-row">' +
          '<div class="form-group">' +
            '<label class="form-label">Cuatrimestre</label>' +
            '<select class="form-control" id="ms-quarter">' + qOpts + '</select>' +
          '</div>' +
          '<div class="form-group">' +
            '<label class="form-label">Créditos (ECTS)</label>' +
            '<input type="number" step="0.5" min="0.5" max="30" class="form-control" id="ms-credits" value="' + (sub ? sub.credits : 6) + '" required />' +
          '</div>' +
        '</div>' +
        '<div class="form-group">' +
          '<label class="form-label">Tipo de asignatura</label>' +
          '<select class="form-control" id="ms-category">' +
            (DefaultData.SUBJECT_CATEGORIES || []).map(function (c) {
              var curCat = (sub && sub.category) || 'obligatoria';
              return '<option value="' + esc(c.value) + '" ' + (curCat === c.value ? 'selected' : '') + '>' + esc(c.label) + '</option>';
            }).join('') +
          '</select>' +
        '</div>' +
        '<div class="form-group">' +
          '<label class="form-label">Color de dificultad (opcional)</label>' +
          '<div class="color-swatches-grid" style="margin-bottom:6px;">' + colorSwatchesHtml + '</div>' +
          '<div style="display:flex;align-items:center;gap:8px;font-size:0.78rem;color:var(--text-secondary);">' +
            '<span>O color libre:</span>' +
            '<input type="color" class="color-input-native" id="ms-color-custom" value="' + esc(selectedDiffColor || '#10b981') + '" />' +
            '<input type="hidden" id="ms-color-val" value="' + esc(selectedDiffColor) + '" />' +
          '</div>' +
        '</div>' +
        '<div class="form-row">' +
          '<div class="form-group">' +
            '<label class="form-label">Matrícula (M)</label>' +
            '<input type="number" step="1" min="1" max="6" class="form-control" id="ms-enroll" value="' + (sub ? (sub.enrollments || 1) : 1) + '" />' +
          '</div>' +
          '<div class="form-group">' +
            '<label class="form-label">Bonus fijo (+pts, opcional)</label>' +
            '<input type="number" step="0.05" min="0" max="5" class="form-control" id="ms-bonus" value="' + (sub && sub.bonusPoints ? sub.bonusPoints : 0) + '" />' +
          '</div>' +
        '</div>' +
        '<div class="form-group">' +
          '<label class="form-label">Redondeo en Cálculo de Finales</label>' +
          '<select class="form-control" id="ms-rounding">' +
            ROUNDING_OPTIONS.map(function (o) {
              return '<option value="' + o.value + '" ' + (getSubjectRoundingMode(sub) === o.value ? 'selected' : '') + '>' + esc(o.label) + '</option>';
            }).join('') +
          '</select>' +
        '</div>' +
        (!sub
          ? '<div class="form-group">' +
              '<label class="form-label">Plantilla inicial de evaluaciones</label>' +
              '<select class="form-control" id="ms-template">' +
                '<option value="copy_retake" id="ms-opt-copy-retake" style="display:none;">Copiar evaluaciones y pesos de la convocatoria anterior (notas vacías)</option>' +
                '<option value="standard" selected>Estándar (Parcial 30% + Continua 20% + Final 50%)</option>' +
                '<option value="two_partials">Dos Parciales + Lab (P1 40% + P2 40% + Lab 20%)</option>' +
                '<option value="average">Media simple (3 entregas iguales)</option>' +
                '<option value="empty">Vacía</option>' +
              '</select>' +
            '</div>'
          : '') +
        '<div class="modal-footer">' +
          '<button type="button" class="btn btn-secondary" id="m-cancel">Cancelar</button>' +
          '<button type="submit" class="btn btn-primary">' + (sub ? 'Guardar' : 'Crear asignatura') + '</button>' +
        '</div>' +
      '</form>';

    openModal(html, function (dialog) {
      dialog.querySelector('#m-close').onclick = closeModal;
      dialog.querySelector('#m-cancel').onclick = closeModal;

      var hiddenColor = dialog.querySelector('#ms-color-val');
      var customPicker = dialog.querySelector('#ms-color-custom');

      function selectSwatchColor(c) {
        hiddenColor.value = c || '';
        if (c) customPicker.value = c;
        dialog.querySelectorAll('[data-ms-swatch]').forEach(function (b) {
          var v = b.getAttribute('data-ms-swatch') || '';
          b.classList.toggle('selected', v.toLowerCase() === (c || '').toLowerCase());
        });
      }

      dialog.querySelectorAll('[data-retake-idx]').forEach(function (chip) {
        chip.onclick = function () {
          var item = retakeSuggestions[parseInt(chip.getAttribute('data-retake-idx'), 10)];
          if (!item) return;
          retakeSourceSub = item.sr.subject;
          dialog.querySelectorAll('[data-retake-idx]').forEach(function (c) { c.classList.remove('selected'); });
          chip.classList.add('selected');

          dialog.querySelector('#ms-name').value = retakeSourceSub.name;
          dialog.querySelector('#ms-credits').value = retakeSourceSub.credits;
          dialog.querySelector('#ms-category').value = retakeSourceSub.category || 'obligatoria';
          dialog.querySelector('#ms-enroll').value = item.nextEnrollments;
          dialog.querySelector('#ms-bonus').value = retakeSourceSub.bonusPoints || 0;
          dialog.querySelector('#ms-rounding').value = getSubjectRoundingMode(retakeSourceSub);
          selectSwatchColor(retakeSourceSub.difficultyColor || '#ef4444');

          var copyOpt = dialog.querySelector('#ms-opt-copy-retake');
          var tplSel = dialog.querySelector('#ms-template');
          if (copyOpt && tplSel) {
            copyOpt.style.display = '';
            copyOpt.textContent = 'Copiar estructura y pesos de "' + retakeSourceSub.name + '" (notas vacías)';
            tplSel.value = 'copy_retake';
          }
        };
      });

      dialog.querySelectorAll('[data-ms-swatch]').forEach(function (btn) {
        btn.onclick = function () {
          selectSwatchColor(btn.getAttribute('data-ms-swatch') || '');
        };
      });

      customPicker.addEventListener('input', function () {
        dialog.querySelectorAll('[data-ms-swatch]').forEach(function (b) { b.classList.remove('selected'); });
        hiddenColor.value = customPicker.value;
      });

      dialog.querySelector('#m-sub-form').onsubmit = function (e) {
        e.preventDefault();
        var name = dialog.querySelector('#ms-name').value.trim();
        var qid = dialog.querySelector('#ms-quarter').value;
        var credits = parseFloat(dialog.querySelector('#ms-credits').value) || 6;
        var category = dialog.querySelector('#ms-category').value || 'obligatoria';
        var enroll = parseInt(dialog.querySelector('#ms-enroll').value, 10) || 1;
        var bonusPts = parseFloat(dialog.querySelector('#ms-bonus').value) || 0;
        var roundingMode = dialog.querySelector('#ms-rounding').value || 'normal';
        var diffCol = hiddenColor.value || null;
        if (!name) return;

        pushUndo();
        if (sub) {
          sub.name = name;
          sub.credits = credits;
          sub.category = category;
          sub.enrollments = enroll;
          sub.difficultyColor = diffCol;
          sub.finalsRoundingMode = roundingMode;
          sub.bonusPoints = bonusPts;
          if (bonusPts > 0 && !sub.bonusActive) sub.bonusActive = true;
          if (found.quarter.id !== qid) {
            var destQ = getQuarterById(qid);
            if (destQ) {
              found.quarter.subjects.splice(found.index, 1);
              destQ.subjects.push(sub);
            }
          }
        } else {
          var tpl = dialog.querySelector('#ms-template').value;
          var items = [];
          var calcMode = 'weighted';
          if (tpl === 'copy_retake' && retakeSourceSub) {
            items = cloneStructureWithoutScores(retakeSourceSub.items || []);
            calcMode = retakeSourceSub.calcMode || 'weighted';
          } else if (tpl === 'standard') {
            items = [
              DefaultData.createNode(uid('n'), 'Parcial', { weight: 30, score: null }),
              DefaultData.createNode(uid('n'), 'Continua', { weight: 20, score: null }),
              DefaultData.createNode(uid('n'), 'Final', { weight: 50, score: null, isFinal: true })
            ];
          } else if (tpl === 'two_partials') {
            items = [
              DefaultData.createNode(uid('n'), 'Parcial 1', { weight: 40, score: null }),
              DefaultData.createNode(uid('n'), 'Parcial 2', { weight: 40, score: null, isFinal: true }),
              DefaultData.createNode(uid('n'), 'Laboratorio', { weight: 20, score: null })
            ];
          } else if (tpl === 'average') {
            calcMode = 'average';
            items = [
              DefaultData.createNode(uid('n'), 'Entrega 1', { score: null }),
              DefaultData.createNode(uid('n'), 'Entrega 2', { score: null }),
              DefaultData.createNode(uid('n'), 'Entrega 3', { score: null, isFinal: true })
            ];
          }
          var destQ2 = getQuarterById(qid);
          var newSub = {
            id: uid('sub'),
            name: name,
            credits: credits,
            category: category,
            enrollments: enroll,
            compensated: false,
            difficultyColor: diffCol,
            finalsRoundingMode: roundingMode,
            bonusPoints: bonusPts,
            bonusActive: bonusPts > 0,
            bonusLabel: bonusPts > 0 ? 'Bonus' : '',
            calcMode: calcMode,
            items: items
          };
          if (destQ2) {
            destQ2.subjects.push(newSub);
            activeView = 'quarter:' + destQ2.id;
            highlightSubjectId = newSub.id;
          }
        }

        saveState();
        closeModal();
        render();
        showToast(sub ? 'Asignatura actualizada' : 'Asignatura "' + name + '" añadida', 'success');
      };
    });
  }

  function openNodeConfigModal(subjectId, nodeId) {
    var found = findSubjectById(subjectId);
    if (!found) return;
    var ref = Engine.findNodeRef(found.subject.items, nodeId);
    if (!ref) return;
    var n = ref.node;
    var isGroup = Boolean(n.children && n.children.length > 0);
    var allNodes = Engine.collectAllNodes(found.subject.items).filter(function (x) { return x.node.id !== n.id; });

    var sourceOpts = '<option value="">— Ninguna —</option>';
    allNodes.forEach(function (x) {
      var sel = n.liftRule && n.liftRule.sourceNodeId === x.node.id ? 'selected' : '';
      sourceOpts += '<option value="' + esc(x.node.id) + '" ' + sel + '>' + esc(x.label) + '</option>';
    });

    var html =
      '<div class="modal-header">' +
        '<h3 class="modal-title">Opciones de "' + esc(n.name) + '"</h3>' +
        '<button class="icon-btn" id="m-close">✕</button>' +
      '</div>' +
      '<form id="m-node-form">' +
        '<div class="form-row">' +
          '<div class="form-group">' +
            '<label class="form-label">Nombre</label>' +
            '<input type="text" class="form-control" id="mn-name" value="' + esc(n.name) + '" required />' +
          '</div>' +
          '<div class="form-group">' +
            '<label class="form-label">Peso (%)</label>' +
            '<input type="number" step="0.5" min="0" max="200" class="form-control" id="mn-weight" value="' + (n.weight || 0) + '" />' +
          '</div>' +
        '</div>' +
        '<label class="checkbox-row"><input type="checkbox" id="mn-final" ' + (n.isFinal ? 'checked' : '') + ' /><span><strong>Marcar como Examen Final</strong> (objetivo por defecto en el cálculo de finales)</span></label>' +
        '<label class="checkbox-row"><input type="checkbox" id="mn-bonus" ' + (n.isBonus ? 'checked' : '') + ' /><span><strong>Es Bonus / Extra (+%)</strong> (suma sobre el 100%, ej. PAC)</span></label>' +
        (!isGroup
          ? '<label class="checkbox-row"><input type="checkbox" id="mn-expected" ' + (n.isExpected ? 'checked' : '') + ' /><span><strong>Nota esperada (en cursiva)</strong> — nota estimada pendiente de confirmación oficial</span></label>' +
            '<label class="checkbox-row"><input type="checkbox" id="mn-recu" ' + (n.hasRecovery ? 'checked' : '') + ' /><span><strong>Activar Recuperación</strong> — MAX(nota, recu)</span></label>'
          : '<div class="form-group" style="margin-top:8px;"><label class="form-label">Modo de cálculo de subnotas</label><select class="form-control" id="mn-mode"><option value="weighted" ' + ((n.calcMode || 'weighted') === 'weighted' ? 'selected' : '') + '>Ponderada (%)</option><option value="average" ' + (n.calcMode === 'average' ? 'selected' : '') + '>Media general</option></select></div>') +
        '<div style="margin-top:12px;padding:11px 13px;border-radius:10px;background:var(--bg-surface-subtle);border:1px solid var(--border-subtle);">' +
          '<div style="font-size:0.8rem;font-weight:700;margin-bottom:7px;">Regla de subida automática (como Cálculo II / Expresión Gráfica)</div>' +
          '<div class="form-group" style="margin-bottom:9px;"><label class="form-label">Si esta otra evaluación llega al mínimo:</label><select class="form-control" id="mn-lift-src">' + sourceOpts + '</select></div>' +
          '<div class="form-row">' +
            '<div class="form-group" style="margin-bottom:0;"><label class="form-label">Nota mínima en esa prueba</label><input type="number" step="0.1" min="0" max="10" class="form-control" id="mn-lift-trig" value="' + (n.liftRule ? n.liftRule.triggerMin : 5) + '" /></div>' +
            '<div class="form-group" style="margin-bottom:0;"><label class="form-label">Subir esta nota a</label><input type="number" step="0.1" min="0" max="10" class="form-control" id="mn-lift-to" value="' + (n.liftRule ? n.liftRule.liftTo : 5) + '" /></div>' +
          '</div>' +
        '</div>' +
        '<div class="modal-footer">' +
          '<button type="button" class="btn btn-secondary" id="m-cancel">Cancelar</button>' +
          '<button type="submit" class="btn btn-primary">Guardar</button>' +
        '</div>' +
      '</form>';

    openModal(html, function (dialog) {
      dialog.querySelector('#m-close').onclick = closeModal;
      dialog.querySelector('#m-cancel').onclick = closeModal;
      dialog.querySelector('#m-node-form').onsubmit = function (e) {
        e.preventDefault();
        pushUndo();
        n.name = dialog.querySelector('#mn-name').value.trim() || n.name;
        n.weight = parseFloat(dialog.querySelector('#mn-weight').value) || 0;
        n.isFinal = dialog.querySelector('#mn-final').checked;
        n.isBonus = dialog.querySelector('#mn-bonus').checked;
        if (!isGroup) {
          n.isExpected = dialog.querySelector('#mn-expected').checked;
          n.hasRecovery = dialog.querySelector('#mn-recu').checked;
          if (!n.hasRecovery) n.recoveryScore = null;
        } else {
          n.calcMode = dialog.querySelector('#mn-mode').value;
        }
        var srcId = dialog.querySelector('#mn-lift-src').value;
        if (srcId) {
          n.liftRule = {
            sourceNodeId: srcId,
            triggerMin: parseFloat(dialog.querySelector('#mn-lift-trig').value) || 5,
            liftTo: parseFloat(dialog.querySelector('#mn-lift-to').value) || 5
          };
        } else {
          n.liftRule = null;
        }
        saveState();
        closeModal();
        render();
        showToast('Opciones actualizadas', 'success');
      };
    });
  }

  function openExtraCreditModal() {
    var html =
      '<div class="modal-header"><h3 class="modal-title">Añadir Crédito Extra</h3><button class="icon-btn" id="m-close">✕</button></div>' +
      '<form id="m-ec-form">' +
        '<div class="form-group"><label class="form-label">Actividad / Concepto</label><input type="text" class="form-control" id="mec-name" required placeholder="Ej: Deportes, Idiomas, Delegación..." /></div>' +
        '<div class="form-group"><label class="form-label">Créditos ECTS</label><input type="number" step="0.5" min="0.5" max="18" class="form-control" id="mec-credits" value="1" required /></div>' +
        '<div class="modal-footer"><button type="button" class="btn btn-secondary" id="m-cancel">Cancelar</button><button type="submit" class="btn btn-primary">Añadir</button></div>' +
      '</form>';

    openModal(html, function (dialog) {
      dialog.querySelector('#m-close').onclick = closeModal;
      dialog.querySelector('#m-cancel').onclick = closeModal;
      dialog.querySelector('#m-ec-form').onsubmit = function (e) {
        e.preventDefault();
        var name = dialog.querySelector('#mec-name').value.trim();
        var credits = parseFloat(dialog.querySelector('#mec-credits').value) || 0;
        if (!name || credits <= 0) return;
        pushUndo();
        state.extraCredits.push({ id: uid('ec'), name: name, credits: credits });
        saveState();
        closeModal();
        render();
        showToast('Crédito extra añadido', 'success');
      };
    });
  }

  function openSettingsModal(initialTab, initialAdminSubtab) {
    var activeTab = initialTab || 'academic';
    var adminSubtab = initialAdminSubtab || 'requests';
    var isAdmin = Boolean(cloudActive && global.UniCloud && global.UniCloud.isAdmin());
    if (activeTab === 'admin' && !isAdmin) activeTab = 'academic';
    if (activeTab === 'account' && !cloudActive) activeTab = 'academic';

    var totalAlerts = (adminBadgeCounts.pendingUsers || 0) + (adminBadgeCounts.openBugs || 0);

    var tabsHtml =
      '<div class="modal-tabs">' +
        '<button type="button" class="modal-tab-btn ' + (activeTab === 'academic' ? 'active' : '') + '" data-set-tab="academic">⚙️ Académico</button>' +
        (cloudActive ? '<button type="button" class="modal-tab-btn ' + (activeTab === 'account' ? 'active' : '') + '" data-set-tab="account">👤 Mi Cuenta</button>' : '') +
        (isAdmin ? '<button type="button" class="modal-tab-btn ' + (activeTab === 'admin' ? 'active' : '') + '" data-set-tab="admin">🛡️ Panel Admin ' + (totalAlerts > 0 ? '<span class="admin-alert-dot">' + totalAlerts + '</span>' : '') + '</button>' : '') +
      '</div>';

    var bodyHtml = '';
    if (activeTab === 'academic') {
      var s = state.settings;
      bodyHtml =
        '<form id="m-set-form">' +
          '<div class="form-group"><label class="form-label">Nombre del Grado</label><input type="text" class="form-control" id="st-degree" value="' + esc(s.degreeName) + '" /></div>' +
          '<div class="form-row">' +
            '<div class="form-group"><label class="form-label">Créditos totales</label><input type="number" step="1" min="60" max="400" class="form-control" id="st-total" value="' + s.totalCredits + '" /></div>' +
            '<div class="form-group"><label class="form-label">Nota aprobado</label><input type="number" step="0.1" min="1" max="10" class="form-control" id="st-pass" value="' + s.passGrade + '" /></div>' +
          '</div>' +
          '<div class="form-row">' +
            '<div class="form-group"><label class="form-label">Mínimo compensar</label><input type="number" step="0.1" min="0" max="10" class="form-control" id="st-comp" value="' + s.compMinGrade + '" /></div>' +
            '<div class="form-group"><label class="form-label">Máx. comp. Fase 1</label><input type="number" step="1" min="0" max="10" class="form-control" id="st-p1" value="' + s.phase1MaxComp + '" /></div>' +
          '</div>' +
          '<div class="form-row">' +
            '<div class="form-group"><label class="form-label">Comp. F2 (media baja)</label><input type="number" step="1" min="0" max="10" class="form-control" id="st-p2lo" value="' + s.phase2MaxCompLow + '" /></div>' +
            '<div class="form-group"><label class="form-label">Comp. F2 (media alta)</label><input type="number" step="1" min="0" max="10" class="form-control" id="st-p2hi" value="' + s.phase2MaxCompHigh + '" /></div>' +
          '</div>' +
          '<div class="form-group"><label class="form-label">Umbral media alta F2</label><input type="number" step="0.1" min="0" max="10" class="form-control" id="st-p2th" value="' + s.phase2HighThreshold + '" /></div>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">' +
            '<button type="button" class="btn btn-sm btn-secondary" id="st-open-colors" ' + (offlineReadOnly ? 'disabled' : '') + '>🎨 Colores de Finales</button>' +
            '<button type="button" class="btn btn-sm btn-secondary" id="st-import-excel" ' + (offlineReadOnly ? 'disabled' : '') + '>📊 Importar desde Excel (.xlsx / .ods)</button>' +
          '</div>' +
          (offlineReadOnly ? '<p style="font-size:0.78rem;color:var(--warning);margin:10px 0 0;">📡 Estás en modo sin conexión (solo lectura). Reconecta a internet para modificar ajustes.</p>' : '') +
          '<div class="modal-footer"><button type="button" class="btn btn-secondary" id="m-cancel">Cerrar</button>' + (offlineReadOnly ? '' : '<button type="submit" class="btn btn-primary">Guardar ajustes</button>') + '</div>' +
        '</form>';
    } else if (activeTab === 'account') {
      var prof = cloudProfile || {};
      bodyHtml =
        '<div class="admin-item-card" style="margin-bottom:14px;">' +
          '<div class="admin-item-head">' +
            '<div>' +
              '<div style="font-weight:700;font-size:0.95rem;">' + esc(prof.displayName || 'Estudiante') + (isAdmin ? ' <span class="badge badge-comp">Admin</span>' : '') + '</div>' +
              '<div style="font-size:0.8rem;color:var(--text-muted);">' + esc(prof.email || (cloudUser && cloudUser.email) || '') + '</div>' +
            '</div>' +
            '<span class="badge badge-success">☁️ Cuenta activa</span>' +
          '</div>' +
        '</div>' +
        '<form id="m-acc-name-form" style="margin-bottom:16px;">' +
          '<div class="form-group">' +
            '<label class="form-label">Nombre visible</label>' +
            '<div style="display:flex;gap:8px;">' +
              '<input type="text" class="form-control" id="acc-display-name" value="' + esc(prof.displayName || '') + '" maxlength="80" required />' +
              '<button type="submit" class="btn btn-secondary btn-sm">Actualizar</button>' +
            '</div>' +
          '</div>' +
        '</form>' +
        '<div style="display:flex;flex-direction:column;gap:8px;">' +
          '<button type="button" class="btn btn-secondary" id="acc-sync-now">☁️ Forzar sincronización en la nube ahora</button>' +
          '<button type="button" class="btn btn-secondary" id="acc-open-snapshots">🕒 Copias locales con fecha / Recuperación</button>' +
          '<button type="button" class="btn btn-secondary" id="acc-open-bug">🐞 Enviar reporte de bug / sugerencia</button>' +
          '<button type="button" class="btn btn-danger-soft" id="acc-signout">Cerrar sesión</button>' +
        '</div>' +
        '<div class="modal-footer"><button type="button" class="btn btn-secondary" id="m-cancel">Cerrar</button></div>';
    } else if (activeTab === 'admin') {
      bodyHtml =
        '<div class="admin-subtabs">' +
          '<button type="button" class="btn btn-sm ' + (adminSubtab === 'requests' ? 'btn-primary' : 'btn-secondary') + '" data-admin-sub="requests">Solicitudes ' + (adminBadgeCounts.pendingUsers > 0 ? '(' + adminBadgeCounts.pendingUsers + ')' : '') + '</button>' +
          '<button type="button" class="btn btn-sm ' + (adminSubtab === 'users' ? 'btn-primary' : 'btn-secondary') + '" data-admin-sub="users">Usuarios</button>' +
          '<button type="button" class="btn btn-sm ' + (adminSubtab === 'bugs' ? 'btn-primary' : 'btn-secondary') + '" data-admin-sub="bugs">Reportes y Bugs ' + (adminBadgeCounts.openBugs > 0 ? '(' + adminBadgeCounts.openBugs + ')' : '') + '</button>' +
          '<button type="button" class="btn btn-sm btn-ghost" id="admin-refresh-btn" style="margin-left:auto;">↻ Actualizar</button>' +
        '</div>' +
        '<div id="admin-panel-body"><div class="spinner-ring"></div></div>' +
        '<div class="modal-footer"><button type="button" class="btn btn-secondary" id="m-cancel">Cerrar</button></div>';
    }

    var html =
      '<div class="modal-header"><h3 class="modal-title">Ajustes</h3><button class="icon-btn" id="m-close">✕</button></div>' +
      tabsHtml +
      bodyHtml;

    openModal(html, function (dialog) {
      dialog.querySelector('#m-close').onclick = closeModal;
      var cancelBtn = dialog.querySelector('#m-cancel');
      if (cancelBtn) cancelBtn.onclick = closeModal;

      dialog.querySelectorAll('[data-set-tab]').forEach(function (btn) {
        btn.onclick = function () {
          openSettingsModal(btn.getAttribute('data-set-tab'), adminSubtab);
        };
      });

      if (activeTab === 'academic') {
        var s = state.settings;
        dialog.querySelector('#st-open-colors').onclick = openFinalsColorsModal;
        var stExcelBtn = dialog.querySelector('#st-import-excel');
        if (stExcelBtn) stExcelBtn.onclick = function () { triggerExcelFilePicker(false); };
        dialog.querySelector('#m-set-form').onsubmit = function (e) {
          e.preventDefault();
          if (offlineReadOnly) {
            showToast('📡 Modo sin conexión (solo lectura).', 'warning');
            return;
          }
          pushUndo();
          s.degreeName = dialog.querySelector('#st-degree').value.trim() || 'Grado Universitario';
          s.totalCredits = parseFloat(dialog.querySelector('#st-total').value) || 240;
          s.passGrade = parseFloat(dialog.querySelector('#st-pass').value) || 5.0;
          s.compMinGrade = parseFloat(dialog.querySelector('#st-comp').value) || 4.0;
          s.phase1MaxComp = parseInt(dialog.querySelector('#st-p1').value, 10);
          s.phase2MaxCompLow = parseInt(dialog.querySelector('#st-p2lo').value, 10);
          s.phase2MaxCompHigh = parseInt(dialog.querySelector('#st-p2hi').value, 10);
          s.phase2HighThreshold = parseFloat(dialog.querySelector('#st-p2th').value) || 5.5;
          saveState(true);
          closeModal();
          render();
          showToast('Configuración guardada', 'success');
        };
      } else if (activeTab === 'account') {
        dialog.querySelector('#m-acc-name-form').onsubmit = function (e) {
          e.preventDefault();
          var newName = dialog.querySelector('#acc-display-name').value.trim();
          global.UniCloud.updateOwnDisplayName(newName)
            .then(function () {
              showToast('Nombre actualizado', 'success');
              openSettingsModal('account');
            })
            .catch(function (err) { showToast(err.message, 'warning'); });
        };
        dialog.querySelector('#acc-sync-now').onclick = function () {
          scheduleCloudSync(true);
          showToast('Sincronizando expediente en Firebase…', 'info');
        };
        dialog.querySelector('#acc-open-snapshots').onclick = function () {
          openBackupModal();
        };
        dialog.querySelector('#acc-open-bug').onclick = function () {
          openBugReportModal();
        };
        dialog.querySelector('#acc-signout').onclick = function () {
          closeModal();
          handleSignOut();
        };
      } else if (activeTab === 'admin') {
        dialog.querySelectorAll('[data-admin-sub]').forEach(function (btn) {
          btn.onclick = function () {
            openSettingsModal('admin', btn.getAttribute('data-admin-sub'));
          };
        });
        var refBtn = dialog.querySelector('#admin-refresh-btn');
        if (refBtn) refBtn.onclick = function () { loadAdminPanelContent(dialog, adminSubtab); };
        loadAdminPanelContent(dialog, adminSubtab);
      }
    }, activeTab === 'admin');
  }

  function formatFirestoreDate(ts) {
    if (!ts) return '—';
    var d = typeof ts.toDate === 'function' ? ts.toDate() : (ts instanceof Date ? ts : null);
    if (!d) return '—';
    return d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' +
      d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  }

  function loadAdminPanelContent(dialog, subtab) {
    var box = dialog.querySelector('#admin-panel-body');
    if (!box || !global.UniCloud) return;
    box.innerHTML = '<div class="spinner-ring"></div>';

    if (subtab === 'requests' || subtab === 'users') {
      Promise.all([
        global.UniCloud.adminListUsers(),
        global.UniCloud.adminListAccessRequests().catch(function () { return []; })
      ])
        .then(function (results) {
          var users = results[0] || [];
          var accessReqs = results[1] || [];
          var legacyPending = users.filter(function (u) { return u.status === 'pending'; });
          var newPending = accessReqs.filter(function (r) { return r.status === 'pending'; });
          var userEmailsSet = {};
          users.forEach(function (u) { if (u.email) userEmailsSet[String(u.email).toLowerCase()] = true; });
          var awaitingFirstLogin = accessReqs.filter(function (r) {
            return r.status === 'approved' && !userEmailsSet[String(r.email || '').toLowerCase()];
          });
          var rejectedReqs = accessReqs.filter(function (r) { return r.status === 'rejected'; });

          adminBadgeCounts.pendingUsers = legacyPending.length + newPending.length;
          updateAdminBadgeUI();

          if (subtab === 'requests') {
            if (!newPending.length && !legacyPending.length && !awaitingFirstLogin.length && !rejectedReqs.length) {
              box.innerHTML = '<div class="empty-state"><h3>Sin solicitudes pendientes</h3><p>No hay nuevos usuarios esperando aprobación ahora mismo.</p></div>';
              return;
            }
            var reqHtml = '';

            if (newPending.length > 0) {
              newPending.forEach(function (r) {
                reqHtml +=
                  '<div class="admin-item-card">' +
                    '<div class="admin-item-head">' +
                      '<div>' +
                        '<strong>' + esc(r.displayName || 'Sin nombre') + '</strong> <span class="badge badge-warning">Pendiente</span>' +
                        '<div style="font-size:0.79rem;color:var(--text-secondary);">' + esc(r.email) + ' · Solicitado: ' + esc(formatFirestoreDate(r.createdAt)) + '</div>' +
                        (r.reason ? '<div style="font-size:0.8rem;margin-top:5px;padding:6px 9px;border-radius:7px;background:var(--bg-surface);border:1px solid var(--border-subtle);">"' + esc(r.reason) + '"</div>' : '') +
                      '</div>' +
                      '<div class="admin-item-actions">' +
                        '<button type="button" class="btn btn-sm btn-primary" data-req-approve="' + esc(r.email) + '" data-req-name="' + esc(r.displayName || '') + '">✓ Aprobar y enviar correo</button>' +
                        '<button type="button" class="btn btn-sm btn-danger-soft" data-req-reject="' + esc(r.email) + '">✕ Denegar</button>' +
                      '</div>' +
                    '</div>' +
                  '</div>';
              });
            }

            if (legacyPending.length > 0) {
              legacyPending.forEach(function (u) {
                reqHtml +=
                  '<div class="admin-item-card">' +
                    '<div class="admin-item-head">' +
                      '<div>' +
                        '<strong>' + esc(u.displayName || 'Sin nombre') + '</strong> <span class="badge badge-warning">Pendiente</span>' +
                        '<div style="font-size:0.79rem;color:var(--text-secondary);">' + esc(u.email) + ' · Solicitado: ' + esc(formatFirestoreDate(u.createdAt)) + '</div>' +
                        (u.reason ? '<div style="font-size:0.8rem;margin-top:5px;padding:6px 9px;border-radius:7px;background:var(--bg-surface);border:1px solid var(--border-subtle);">"' + esc(u.reason) + '"</div>' : '') +
                      '</div>' +
                      '<div class="admin-item-actions">' +
                        '<button type="button" class="btn btn-sm btn-primary" data-adm-approve="' + esc(u.uid) + '">✓ Aprobar</button>' +
                        '<button type="button" class="btn btn-sm btn-danger-soft" data-adm-reject="' + esc(u.uid) + '">✕ Denegar</button>' +
                      '</div>' +
                    '</div>' +
                  '</div>';
              });
            }

            if (awaitingFirstLogin.length > 0) {
              reqHtml += '<div style="font-size:0.75rem;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:var(--text-muted);margin:14px 0 8px;">📧 Invitados (esperando que creen su contraseña)</div>';
              awaitingFirstLogin.forEach(function (r) {
                reqHtml +=
                  '<div class="admin-item-card">' +
                    '<div class="admin-item-head">' +
                      '<div>' +
                        '<strong>' + esc(r.displayName || 'Usuario') + '</strong> <span class="badge badge-success">Aprobado</span>' +
                        '<div style="font-size:0.78rem;color:var(--text-secondary);">' + esc(r.email) + ' · Invitación enviada: ' + esc(formatFirestoreDate(r.inviteSentAt || r.updatedAt)) + '</div>' +
                      '</div>' +
                      '<div class="admin-item-actions">' +
                        '<button type="button" class="btn btn-xs btn-secondary" data-req-resend="' + esc(r.email) + '">📧 Reenviar correo</button>' +
                        '<button type="button" class="icon-btn danger" data-req-delete="' + esc(r.email) + '" title="Eliminar solicitud" style="width:26px;height:26px;">🗑</button>' +
                      '</div>' +
                    '</div>' +
                  '</div>';
              });
            }

            if (rejectedReqs.length > 0) {
              reqHtml += '<div style="font-size:0.75rem;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:var(--text-muted);margin:14px 0 8px;">Denegadas</div>';
              rejectedReqs.forEach(function (r) {
                reqHtml +=
                  '<div class="admin-item-card">' +
                    '<div class="admin-item-head">' +
                      '<div>' +
                        '<strong>' + esc(r.displayName || 'Usuario') + '</strong> <span class="badge badge-danger">Denegada</span>' +
                        '<div style="font-size:0.78rem;color:var(--text-secondary);">' + esc(r.email) + '</div>' +
                      '</div>' +
                      '<div class="admin-item-actions">' +
                        '<button type="button" class="btn btn-xs btn-primary" data-req-approve="' + esc(r.email) + '" data-req-name="' + esc(r.displayName || '') + '">✓ Aprobar ahora</button>' +
                        '<button type="button" class="icon-btn danger" data-req-delete="' + esc(r.email) + '" title="Eliminar solicitud" style="width:26px;height:26px;">🗑</button>' +
                      '</div>' +
                    '</div>' +
                  '</div>';
              });
            }

            box.innerHTML = reqHtml;
          } else {
            var nonPending = users.filter(function (u) { return u.status !== 'pending'; });
            if (!nonPending.length) {
              box.innerHTML = '<div class="empty-state"><h3>Sin usuarios registrados</h3></div>';
              return;
            }
            var uHtml = '';
            nonPending.forEach(function (u) {
              var isSelf = cloudUser && u.uid === cloudUser.uid;
              var stBadge = u.role === 'admin'
                ? '<span class="badge badge-comp">Admin</span>'
                : (u.status === 'approved'
                  ? '<span class="badge badge-success">Aprobado</span>'
                  : (u.status === 'banned'
                    ? '<span class="badge badge-danger">Expulsado</span>'
                    : '<span class="badge badge-warning">Denegado</span>'));
              var sum = u.summary || {};
              var statsTxt = (sum.quartersCount || 0) + ' Q · ' + (sum.subjectsCount || 0) + ' asig. · ' + (sum.approvedCredits || 0) + ' cr';

              uHtml +=
                '<div class="admin-item-card">' +
                  '<div class="admin-item-head">' +
                    '<div>' +
                      '<strong>' + esc(u.displayName || 'Usuario') + '</strong> ' + stBadge + (isSelf ? ' <span class="badge badge-neutral">Tú</span>' : '') +
                      '<div style="font-size:0.78rem;color:var(--text-secondary);">' + esc(u.email) + '</div>' +
                      '<div style="font-size:0.74rem;color:var(--text-muted);margin-top:2px;">Datos: <strong class="num">' + esc(statsTxt) + '</strong> · Última actividad: ' + esc(formatFirestoreDate(u.lastSeenAt || u.updatedAt)) + '</div>' +
                    '</div>' +
                    (!isSelf
                      ? '<div class="admin-item-actions">' +
                          (u.status !== 'approved'
                            ? '<button type="button" class="btn btn-xs btn-primary" data-adm-approve="' + esc(u.uid) + '">✓ Readmitir</button>'
                            : '<button type="button" class="btn btn-xs btn-secondary" data-adm-wipe="' + esc(u.uid) + '" data-adm-name="' + esc(u.displayName || u.email) + '" title="Borrar todas las notas guardadas de este usuario">🧹 Borrar datos</button>' +
                              '<button type="button" class="btn btn-xs btn-danger-soft" data-adm-ban="' + esc(u.uid) + '" data-adm-name="' + esc(u.displayName || u.email) + '" title="Revocar acceso y expulsar usuario">🚫 Echar</button>') +
                          '<button type="button" class="btn btn-xs btn-ghost" data-adm-deluser="' + esc(u.uid) + '" data-adm-name="' + esc(u.displayName || u.email) + '" style="color:var(--danger);" title="Eliminar perfil y datos de Firestore">🗑</button>' +
                        '</div>'
                      : '') +
                  '</div>' +
                '</div>';
            });
            box.innerHTML = uHtml;
          }

          box.querySelectorAll('[data-req-approve]').forEach(function (b) {
            b.onclick = function () {
              var email = b.getAttribute('data-req-approve');
              var name = b.getAttribute('data-req-name') || '';
              b.disabled = true;
              b.textContent = 'Enviando…';
              global.UniCloud.adminApproveAccessRequest({ email: email, displayName: name })
                .then(function () {
                  showToast('✓ Aprobado y correo enviado a ' + email + ' para crear contraseña', 'success');
                  loadAdminPanelContent(dialog, subtab);
                })
                .catch(function (e) {
                  b.disabled = false;
                  b.textContent = '✓ Aprobar y enviar correo';
                  showToast(e.message, 'warning');
                });
            };
          });
          box.querySelectorAll('[data-req-resend]').forEach(function (b) {
            b.onclick = function () {
              var email = b.getAttribute('data-req-resend');
              b.disabled = true;
              global.UniCloud.adminResendInviteEmail(email)
                .then(function () { showToast('Correo de creación de contraseña reenviado a ' + email, 'success'); loadAdminPanelContent(dialog, subtab); })
                .catch(function (e) { b.disabled = false; showToast(e.message, 'warning'); });
            };
          });
          box.querySelectorAll('[data-req-reject]').forEach(function (b) {
            b.onclick = function () {
              global.UniCloud.adminRejectAccessRequest(b.getAttribute('data-req-reject'))
                .then(function () { showToast('Solicitud denegada', 'info'); loadAdminPanelContent(dialog, subtab); })
                .catch(function (e) { showToast(e.message, 'warning'); });
            };
          });
          box.querySelectorAll('[data-req-delete]').forEach(function (b) {
            b.onclick = function () {
              if (!confirm('¿Eliminar esta solicitud de acceso?')) return;
              global.UniCloud.adminDeleteAccessRequest(b.getAttribute('data-req-delete'))
                .then(function () { showToast('Solicitud eliminada', 'info'); loadAdminPanelContent(dialog, subtab); })
                .catch(function (e) { showToast(e.message, 'warning'); });
            };
          });

          box.querySelectorAll('[data-adm-approve]').forEach(function (b) {
            b.onclick = function () {
              global.UniCloud.adminSetUserStatus(b.getAttribute('data-adm-approve'), 'approved')
                .then(function () { showToast('Usuario aprobado', 'success'); loadAdminPanelContent(dialog, subtab); })
                .catch(function (e) { showToast(e.message, 'warning'); });
            };
          });
          box.querySelectorAll('[data-adm-reject]').forEach(function (b) {
            b.onclick = function () {
              global.UniCloud.adminSetUserStatus(b.getAttribute('data-adm-reject'), 'rejected')
                .then(function () { showToast('Solicitud denegada', 'info'); loadAdminPanelContent(dialog, subtab); })
                .catch(function (e) { showToast(e.message, 'warning'); });
            };
          });
          box.querySelectorAll('[data-adm-wipe]').forEach(function (b) {
            b.onclick = function () {
              var nm = b.getAttribute('data-adm-name');
              if (!confirm('¿Borrar TODOS los datos académicos en la nube de "' + nm + '"? Seguirá pudiendo entrar pero con el expediente vacío.')) return;
              global.UniCloud.adminDeleteUserData(b.getAttribute('data-adm-wipe'))
                .then(function () { showToast('Datos borrados correctamente', 'success'); loadAdminPanelContent(dialog, subtab); })
                .catch(function (e) { showToast(e.message, 'warning'); });
            };
          });
          box.querySelectorAll('[data-adm-ban]').forEach(function (b) {
            b.onclick = function () {
              var nm = b.getAttribute('data-adm-name');
              if (!confirm('¿Expulsar a "' + nm + '" y borrar sus datos en la nube? Se le revocará el acceso inmediatamente.')) return;
              global.UniCloud.adminBanAndWipeUser(b.getAttribute('data-adm-ban'), true)
                .then(function () { showToast('Usuario expulsado y datos eliminados', 'success'); loadAdminPanelContent(dialog, subtab); })
                .catch(function (e) { showToast(e.message, 'warning'); });
            };
          });
          box.querySelectorAll('[data-adm-deluser]').forEach(function (b) {
            b.onclick = function () {
              var nm = b.getAttribute('data-adm-name');
              if (!confirm('¿Eliminar completamente el registro y datos en Firestore de "' + nm + '"?')) return;
              global.UniCloud.adminRemoveUserCompletely(b.getAttribute('data-adm-deluser'))
                .then(function () { showToast('Usuario eliminado de Firestore', 'info'); loadAdminPanelContent(dialog, subtab); })
                .catch(function (e) { showToast(e.message, 'warning'); });
            };
          });
        })
        .catch(function (err) {
          box.innerHTML = '<div class="auth-error">' + esc(err.message || 'Error al cargar usuarios.') + '</div>';
        });
    } else if (subtab === 'bugs') {
      global.UniCloud.adminListBugReports()
        .then(function (reports) {
          adminBadgeCounts.openBugs = reports.filter(function (r) { return r.status === 'open'; }).length;
          updateAdminBadgeUI();

          if (!reports.length) {
            box.innerHTML = '<div class="empty-state"><h3>Sin reportes de bugs</h3><p>Todavía nadie ha enviado ningún reporte o sugerencia.</p></div>';
            return;
          }
          var bHtml = '';
          reports.forEach(function (r) {
            var catBadge = r.category === 'bug'
              ? '<span class="badge badge-danger">🐞 Bug</span>'
              : (r.category === 'sugerencia' ? '<span class="badge badge-bonus">💡 Sugerencia</span>' : '<span class="badge badge-neutral">💬 Otro</span>');

            bHtml +=
              '<div class="admin-item-card" data-bug-card="' + esc(r.id) + '">' +
                '<div class="admin-item-head">' +
                  '<div>' +
                    catBadge + ' <strong>' + esc(r.title) + '</strong>' +
                    '<div style="font-size:0.76rem;color:var(--text-muted);margin-top:2px;">Por ' + esc(r.displayName) + ' (' + esc(r.email) + ') · ' + esc(formatFirestoreDate(r.createdAt)) + '</div>' +
                  '</div>' +
                  '<button type="button" class="icon-btn danger" data-adm-del-bug="' + esc(r.id) + '" title="Eliminar reporte">🗑</button>' +
                '</div>' +
                '<div style="font-size:0.83rem;white-space:pre-wrap;padding:8px 10px;border-radius:8px;background:var(--bg-surface);border:1px solid var(--border-subtle);">' + esc(r.description) + '</div>' +
                (r.appInfo ? '<div style="font-size:0.7rem;color:var(--text-muted);font-family:var(--font-mono);">' + esc(r.appInfo) + '</div>' : '') +
                '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">' +
                  '<select class="form-control" style="width:auto;padding:5px 9px;font-size:0.79rem;" data-bug-status="' + esc(r.id) + '">' +
                    '<option value="open" ' + (r.status === 'open' ? 'selected' : '') + '>🔴 Abierto</option>' +
                    '<option value="in_progress" ' + (r.status === 'in_progress' ? 'selected' : '') + '>🟡 En revisión</option>' +
                    '<option value="resolved" ' + (r.status === 'resolved' ? 'selected' : '') + '>🟢 Resuelto</option>' +
                    '<option value="dismissed" ' + (r.status === 'dismissed' ? 'selected' : '') + '>⚪ Descartado</option>' +
                  '</select>' +
                  '<input type="text" class="form-control" style="flex:1;min-width:160px;padding:5px 9px;font-size:0.79rem;" data-bug-note="' + esc(r.id) + '" value="' + esc(r.adminNote || '') + '" placeholder="Nota de respuesta para el usuario..." />' +
                  '<button type="button" class="btn btn-xs btn-primary" data-adm-save-bug="' + esc(r.id) + '">💾 Guardar</button>' +
                '</div>' +
              '</div>';
          });
          box.innerHTML = bHtml;

          box.querySelectorAll('[data-adm-save-bug]').forEach(function (b) {
            b.onclick = function () {
              var id = b.getAttribute('data-adm-save-bug');
              var st = box.querySelector('[data-bug-status="' + id + '"]').value;
              var nt = box.querySelector('[data-bug-note="' + id + '"]').value;
              global.UniCloud.adminUpdateBugReport(id, { status: st, adminNote: nt })
                .then(function () { showToast('Reporte actualizado', 'success'); refreshAdminBadges(); })
                .catch(function (e) { showToast(e.message, 'warning'); });
            };
          });
          box.querySelectorAll('[data-adm-del-bug]').forEach(function (b) {
            b.onclick = function () {
              if (!confirm('¿Eliminar este reporte permanentemente?')) return;
              global.UniCloud.adminDeleteBugReport(b.getAttribute('data-adm-del-bug'))
                .then(function () { showToast('Reporte eliminado'); loadAdminPanelContent(dialog, 'bugs'); })
                .catch(function (e) { showToast(e.message, 'warning'); });
            };
          });
        })
        .catch(function (err) {
          box.innerHTML = '<div class="auth-error">' + esc(err.message || 'Error al cargar reportes.') + '</div>';
        });
    }
  }

  function openBugReportModal(initialTab) {
    var tab = initialTab || 'new';
    var html =
      '<div class="modal-header"><h3 class="modal-title">🐞 Reportar Bug o Sugerencia</h3><button class="icon-btn" id="m-close">✕</button></div>' +
      '<div class="modal-tabs">' +
        '<button type="button" class="modal-tab-btn ' + (tab === 'new' ? 'active' : '') + '" data-br-tab="new">Nuevo reporte</button>' +
        '<button type="button" class="modal-tab-btn ' + (tab === 'mine' ? 'active' : '') + '" data-br-tab="mine">Mis reportes</button>' +
      '</div>' +
      (tab === 'new'
        ? '<form id="m-bug-form">' +
            '<div class="form-group"><label class="form-label">Categoría</label><select class="form-control" id="br-cat"><option value="bug">🐞 Error / Bug</option><option value="sugerencia">💡 Sugerencia de mejora</option><option value="otro">💬 Otro</option></select></div>' +
            '<div class="form-group"><label class="form-label">Título breve</label><input type="text" class="form-control" id="br-title" required minlength="3" maxlength="120" placeholder="Ej: No se calcula bien una subnota al..." /></div>' +
            '<div class="form-group"><label class="form-label">Descripción</label><textarea class="form-control" id="br-desc" rows="4" required minlength="5" maxlength="2000" placeholder="Cuéntame qué ocurrió o qué mejora te gustaría ver..."></textarea></div>' +
            '<div class="modal-footer"><button type="button" class="btn btn-secondary" id="m-cancel">Cancelar</button><button type="submit" class="btn btn-primary" id="br-submit">Enviar reporte</button></div>' +
          '</form>'
        : '<div id="my-bugs-list"><div class="spinner-ring"></div></div><div class="modal-footer"><button type="button" class="btn btn-secondary" id="m-cancel">Cerrar</button></div>');

    openModal(html, function (dialog) {
      dialog.querySelector('#m-close').onclick = closeModal;
      dialog.querySelector('#m-cancel').onclick = closeModal;
      dialog.querySelectorAll('[data-br-tab]').forEach(function (b) {
        b.onclick = function () { openBugReportModal(b.getAttribute('data-br-tab')); };
      });

      if (tab === 'new') {
        dialog.querySelector('#m-bug-form').onsubmit = function (e) {
          e.preventDefault();
          var btn = dialog.querySelector('#br-submit');
          btn.disabled = true;
          btn.textContent = 'Enviando…';
          var appInfo = 'Vista: ' + activeView + ' · Tema: ' + (document.documentElement.getAttribute('data-theme') || 'light') + ' · ' + window.innerWidth + 'x' + window.innerHeight;
          global.UniCloud.submitBugReport({
            category: dialog.querySelector('#br-cat').value,
            title: dialog.querySelector('#br-title').value,
            description: dialog.querySelector('#br-desc').value,
            appInfo: appInfo
          })
            .then(function () {
              showToast('Reporte enviado al administrador. ¡Gracias!', 'success');
              refreshAdminBadges();
              openBugReportModal('mine');
            })
            .catch(function (err) {
              btn.disabled = false;
              btn.textContent = 'Enviar reporte';
              showToast(err.message, 'warning');
            });
        };
      } else {
        var box = dialog.querySelector('#my-bugs-list');
        global.UniCloud.listMyBugReports()
          .then(function (list) {
            if (!list.length) {
              box.innerHTML = '<div class="empty-state"><h3>Aún no has enviado reportes</h3><p>Si detectas algún fallo o tienes una idea, envíala desde la pestaña anterior.</p></div>';
              return;
            }
            var out = '';
            list.forEach(function (r) {
              var stMap = {
                open: '<span class="badge badge-danger">Abierto</span>',
                in_progress: '<span class="badge badge-warning">En revisión</span>',
                resolved: '<span class="badge badge-success">Resuelto</span>',
                dismissed: '<span class="badge badge-neutral">Descartado</span>'
              };
              out +=
                '<div class="admin-item-card">' +
                  '<div class="admin-item-head"><strong>' + esc(r.title) + '</strong>' + (stMap[r.status] || '') + '</div>' +
                  '<div style="font-size:0.8rem;color:var(--text-secondary);white-space:pre-wrap;">' + esc(r.description) + '</div>' +
                  (r.adminNote ? '<div style="font-size:0.79rem;padding:6px 9px;border-radius:7px;background:var(--accent-soft);color:var(--accent);"><strong>Respuesta Admin:</strong> ' + esc(r.adminNote) + '</div>' : '') +
                  '<div style="font-size:0.71rem;color:var(--text-muted);">' + esc(formatFirestoreDate(r.createdAt)) + '</div>' +
                '</div>';
            });
            box.innerHTML = out;
          })
          .catch(function (err) {
            box.innerHTML = '<div class="auth-error">' + esc(err.message) + '</div>';
          });
      }
    });
  }

  function downloadJsonObject(obj, filename) {
    var blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function openBackupModal() {
    var snaps = getVisibleSnapshots();
    var cache = readOfflineCache();
    var cacheInfoText = cache && cache.savedAt
      ? ('Última copia sin conexión guardada en este dispositivo: <strong class="num">' + esc(formatIsoDate(cache.savedAt)) + '</strong>.')
      : 'Aún no hay copia sin conexión en este dispositivo.';

    var reasonBadge = function (reason) {
      if (reason === 'offline') return '<span class="badge badge-warning">📡 Sin conexión</span>';
      if (reason === 'manual') return '<span class="badge badge-bonus">📌 Manual</span>';
      return '<span class="badge badge-success">☁️ Nube</span>';
    };

    var snapsHtml = '';
    if (!snaps.length) {
      snapsHtml = '<div style="font-size:0.81rem;color:var(--text-muted);padding:10px 12px;border-radius:9px;background:var(--bg-surface-subtle);border:1px solid var(--border-subtle);">Todavía no hay copias con fecha guardadas en este dispositivo. Se crean automáticamente al sincronizar o al abrir sin conexión.</div>';
    } else {
      snapsHtml = '<div class="snapshot-list">';
      snaps.forEach(function (sn) {
        var sum = sn.summary || {};
        var detail = (sum.quartersCount || 0) + ' cuatris · ' + (sum.subjectsCount || 0) + ' asig. · ' + (Engine.isNum(sum.approvedCredits) ? sum.approvedCredits.toFixed(1) : '0.0') + ' cr';
        if (sn.reason === 'offline' && sn.sourceDate && sn.sourceDate !== sn.savedAt) {
          detail += ' · Datos del ' + formatIsoDate(sn.sourceDate);
        }
        snapsHtml +=
          '<div class="snapshot-item">' +
            '<div class="snapshot-meta">' +
              '<div class="snapshot-date"><span>' + esc(formatIsoDate(sn.savedAt)) + '</span>' + reasonBadge(sn.reason) + '</div>' +
              '<div class="snapshot-sub">' + esc(detail) + '</div>' +
            '</div>' +
            '<div class="snapshot-actions">' +
              '<button type="button" class="btn btn-xs btn-secondary" data-snap-download="' + esc(sn.id) + '" title="Descargar esta copia como archivo JSON">⬇ JSON</button>' +
              (!offlineReadOnly
                ? '<button type="button" class="btn btn-xs btn-primary" data-snap-restore="' + esc(sn.id) + '" title="Restaurar esta copia y subirla a la nube">♻️ Recuperar</button>' +
                  '<button type="button" class="icon-btn danger" data-snap-delete="' + esc(sn.id) + '" title="Eliminar esta copia local" style="width:26px;height:26px;">🗑</button>'
                : '') +
            '</div>' +
          '</div>';
      });
      snapsHtml += '</div>';
    }

    var html =
      '<div class="modal-header"><h3 class="modal-title">Copia de Seguridad y Recuperación</h3><button class="icon-btn" id="m-close">✕</button></div>' +
      '<p style="font-size:0.83rem;color:var(--text-secondary);margin-top:0;">' +
        (cloudActive
          ? 'Cuando estás conectado, la web <strong>siempre usa los datos de la nube</strong>. Además guarda copias locales con fecha en este dispositivo para consultar sin conexión (solo lectura) o recuperar tu expediente si ocurriese algún problema.'
          : (offlineReadOnly
            ? 'Estás en <strong>modo sin conexión (solo lectura)</strong>. Puedes descargar cualquiera de tus copias JSON; cuando vuelvas a tener internet podrás recuperar una copia a la nube si hace falta.'
            : 'Tus notas y colores se guardan en este navegador. Exporta un JSON para hacer copia o pasar tus datos a otro dispositivo.')) +
      '</p>' +
      '<div style="font-size:0.78rem;color:var(--text-muted);margin-bottom:12px;">' + cacheInfoText + '</div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
        '<button type="button" class="btn btn-primary btn-sm" id="bk-export">⬇ Exportar actual (.json)</button>' +
        (!offlineReadOnly ? '<button type="button" class="btn btn-secondary btn-sm" id="bk-import-excel">📊 Importar Excel (.xlsx / .ods)</button>' : '') +
        (!offlineReadOnly ? '<button type="button" class="btn btn-secondary btn-sm" id="bk-save-snap">📌 Guardar copia con fecha aquí</button>' : '') +
        (!offlineReadOnly ? '<button type="button" class="btn btn-secondary btn-sm" id="bk-import">⬆ Importar JSON</button>' : '') +
        (!offlineReadOnly && (!cloudActive || (global.UniCloud && global.UniCloud.isAdmin()))
          ? '<button type="button" class="btn btn-danger-soft btn-sm" id="bk-reset">↺ Restaurar Excel original</button>'
          : '') +
      '</div>' +

      '<div class="snapshot-section">' +
        '<div class="snapshot-section-head">' +
          '<strong style="font-size:0.86rem;">🕒 Copias locales con fecha en este dispositivo (' + snaps.length + ')</strong>' +
          (offlineReadOnly ? '<span class="badge badge-warning" style="font-size:0.68rem;">Recuperación disponible al reconectar</span>' : '<span style="font-size:0.73rem;color:var(--text-muted);">Por si se corrompe la web o la nube</span>') +
        '</div>' +
        snapsHtml +
      '</div>' +

      '<div class="modal-footer"><button type="button" class="btn btn-secondary" id="m-cancel">Cerrar</button></div>';

    openModal(html, function (dialog) {
      dialog.querySelector('#m-close').onclick = closeModal;
      dialog.querySelector('#m-cancel').onclick = closeModal;

      dialog.querySelector('#bk-export').onclick = function () {
        downloadJsonObject(state, 'uninotas-backup-' + new Date().toISOString().slice(0, 10) + '.json');
        showToast('Copia descargada', 'success');
      };

      var excelBtn = dialog.querySelector('#bk-import-excel');
      if (excelBtn) {
        excelBtn.onclick = function () {
          triggerExcelFilePicker(false);
        };
      }

      var saveSnapBtn = dialog.querySelector('#bk-save-snap');
      if (saveSnapBtn) {
        saveSnapBtn.onclick = function () {
          var theme = document.documentElement.getAttribute('data-theme') || 'light';
          saveDatedSnapshot(state, theme, 'manual');
          showToast('Copia con fecha guardada en este dispositivo', 'success');
          openBackupModal();
        };
      }

      var importBtn = dialog.querySelector('#bk-import');
      if (importBtn) {
        importBtn.onclick = function () {
          var fi = document.getElementById('import-file-input');
          fi.value = '';
          fi.click();
        };
      }

      var resetBtn = dialog.querySelector('#bk-reset');
      if (resetBtn) {
        resetBtn.onclick = function () {
          if (!confirm('¿Restaurar todos los datos exactamente como estaban en tu Excel original?')) return;
          pushUndo();
          state = DefaultData.getDefaultData();
          draftGrades = {};
          simOverrides = {};
          activeView = 'global';
          cloudCorruptedInfo = null;
          saveState(true);
          closeModal();
          render();
          showToast('Datos originales restaurados', 'success', 'Deshacer', undo);
        };
      }

      dialog.querySelectorAll('[data-snap-download]').forEach(function (btn) {
        btn.onclick = function () {
          var id = btn.getAttribute('data-snap-download');
          var found = snaps.find(function (x) { return x.id === id; });
          if (!found) return;
          var dt = String(found.savedAt || '').replace(/[:.]/g, '-').slice(0, 16);
          downloadJsonObject(found.state, 'uninotas-copia-' + dt + '.json');
          showToast('Copia del ' + formatIsoDate(found.savedAt) + ' descargada', 'success');
        };
      });

      dialog.querySelectorAll('[data-snap-restore]').forEach(function (btn) {
        btn.onclick = function () {
          if (offlineReadOnly) return;
          var id = btn.getAttribute('data-snap-restore');
          var found = snaps.find(function (x) { return x.id === id; });
          if (!found || !found.state) return;
          var dateTxt = formatIsoDate(found.savedAt);
          if (!confirm('¿Recuperar la copia del ' + dateTxt + '? Esto sustituirá tus datos actuales' + (cloudActive ? ' en la nube' : '') + ' por esa versión.')) return;
          pushUndo();
          state = migrateState(clone(found.state));
          if (found.theme === 'dark' || found.theme === 'light') {
            applyTheme(found.theme);
          }
          draftGrades = {};
          simOverrides = {};
          activeView = 'global';
          cloudCorruptedInfo = null;
          saveState(true);
          closeModal();
          render();
          showToast('Copia del ' + dateTxt + ' recuperada' + (cloudActive ? ' y subida a la nube' : ''), 'success', 'Deshacer', undo);
        };
      });

      dialog.querySelectorAll('[data-snap-delete]').forEach(function (btn) {
        btn.onclick = function () {
          if (!confirm('¿Eliminar esta copia local con fecha del dispositivo?')) return;
          deleteDatedSnapshot(btn.getAttribute('data-snap-delete'));
          openBackupModal();
        };
      });
    }, true);
  }

  // =========================================================================
  // Resilient Excel Importer UI & First-Login Onboarding
  // =========================================================================

  var excelImportFromOnboarding = false;

  function triggerExcelFilePicker(fromOnboarding) {
    if (offlineReadOnly) {
      showToast('📡 Modo sin conexión (solo lectura): reconecta para importar un Excel.', 'warning');
      return;
    }
    if (!global.UniExcelImporter) {
      showToast('El importador de Excel no está disponible.', 'warning');
      return;
    }
    excelImportFromOnboarding = Boolean(fromOnboarding);
    var fi = document.getElementById('import-excel-input');
    if (!fi) return;
    fi.value = '';
    fi.click();
  }

  function openFirstLoginWelcomeModal() {
    var name = (cloudProfile && cloudProfile.displayName) ? cloudProfile.displayName : 'Estudiante';
    var html =
      '<div class="modal-header">' +
        '<h3 class="modal-title">🎓 ¡Bienvenido a UniNotas, ' + esc(name) + '!</h3>' +
        '<button class="icon-btn" id="m-close">✕</button>' +
      '</div>' +
      '<p style="font-size:0.86rem;color:var(--text-secondary);margin-top:0;">Tu cuenta ya está aprobada y sincronizada en la nube. ¿Cómo quieres empezar tu expediente?</p>' +
      '<div class="welcome-options-grid">' +
        '<div class="welcome-option-card featured">' +
          '<div>' +
            '<div style="font-size:1.35rem;margin-bottom:4px;">📊</div>' +
            '<strong style="font-size:0.94rem;">Importar desde Excel (.xlsx / .ods)</strong>' +
            '<p style="font-size:0.79rem;color:var(--text-secondary);margin:6px 0 0;">¿Usabas el Excel de notas? Súbelo aquí y pasaremos tus cuatrimestres, asignaturas, créditos, pesos y subnotas automáticamente — aunque hayas modificado columnas o falten notas.</p>' +
          '</div>' +
          '<button type="button" class="btn btn-primary" id="wl-import-excel" style="width:100%;margin-top:8px;">Subir mi Excel</button>' +
        '</div>' +
        '<div class="welcome-option-card">' +
          '<div>' +
            '<div style="font-size:1.35rem;margin-bottom:4px;">✨</div>' +
            '<strong style="font-size:0.94rem;">Empezar desde cero</strong>' +
            '<p style="font-size:0.79rem;color:var(--text-secondary);margin:6px 0 0;">Empieza con un Q1 vacío y añade tus asignaturas poco a poco. Siempre podrás importar un Excel más adelante desde <strong>Ajustes</strong>.</p>' +
          '</div>' +
          '<button type="button" class="btn btn-secondary" id="wl-start-blank" style="width:100%;margin-top:8px;">Empezar vacío</button>' +
        '</div>' +
      '</div>';

    openModal(html, function (dialog) {
      dialog.querySelector('#m-close').onclick = closeModal;
      dialog.querySelector('#wl-start-blank').onclick = function () {
        closeModal();
        showToast('¡Listo! Desbloquea el candado inferior para añadir tus primeras asignaturas.', 'success');
      };
      dialog.querySelector('#wl-import-excel').onclick = function () {
        triggerExcelFilePicker(true);
      };
    }, true);
  }

  function handleExcelFileSelected(file) {
    if (!file) return;
    if (offlineReadOnly) {
      showToast('📡 Modo sin conexión (solo lectura): reconecta para importar.', 'warning');
      return;
    }

    openModal(
      '<div class="modal-header"><h3 class="modal-title">📊 Analizando archivo Excel…</h3></div>' +
      '<div class="spinner-ring"></div>' +
      '<p style="text-align:center;font-size:0.84rem;color:var(--text-secondary);margin:8px 0 6px;">Leyendo hojas, pesos, subnotas y fórmulas de <strong>' + esc(file.name) + '</strong>…</p>',
      null,
      false
    );

    global.UniExcelImporter.importFromFile(file, state ? state.settings : null)
      .then(function (result) {
        openExcelPreviewModal(result, excelImportFromOnboarding);
      })
      .catch(function (err) {
        var msg = (err && err.message) ? err.message : 'No se pudo leer el archivo Excel.';
        openModal(
          '<div class="modal-header"><h3 class="modal-title">⚠️ No se pudo importar el Excel</h3><button class="icon-btn" id="m-close">✕</button></div>' +
          '<div class="auth-error">' + esc(msg) + '</div>' +
          '<p style="font-size:0.82rem;color:var(--text-secondary);">Consejo: si usas Google Sheets, descárgalo como <strong>Archivo → Descargar → Microsoft Excel (.xlsx)</strong> y vuelve a subirlo aquí.</p>' +
          '<div class="modal-footer">' +
            '<button type="button" class="btn btn-secondary" id="m-cancel">Cerrar</button>' +
            '<button type="button" class="btn btn-primary" id="ex-retry">Elegir otro archivo</button>' +
          '</div>',
          function (dialog) {
            dialog.querySelector('#m-close').onclick = closeModal;
            dialog.querySelector('#m-cancel').onclick = closeModal;
            dialog.querySelector('#ex-retry').onclick = function () { triggerExcelFilePicker(excelImportFromOnboarding); };
          },
          false
        );
      });
  }

  function openExcelPreviewModal(result, fromOnboarding) {
    var impState = result.state;
    var ev = result.evalSummary || Engine.evaluateAll(impState);
    var st = result.stats;
    var existingSubsCount = (state && state.quarters)
      ? state.quarters.reduce(function (a, q) { return a + (q.subjects ? q.subjects.length : 0); }, 0)
      : 0;
    var showModeChoice = !fromOnboarding && existingSubsCount > 0;

    var quartersHtml = '';
    ev.quarters.forEach(function (qr) {
      var rows = '';
      qr.subjects.forEach(function (sr) {
        var sub = sr.subject;
        var countLeaves = (sr.eval.leaves || []).length;
        var tags = '';
        if (sub.compensated) tags += ' <span class="badge badge-comp" style="font-size:0.65rem;padding:1px 5px;">Comp.</span>';
        if (sub.bonusPoints > 0) tags += ' <span class="badge badge-bonus" style="font-size:0.65rem;padding:1px 5px;">+' + sub.bonusPoints + '</span>';
        if (sub.finalsRoundingMode === 'ceil_int') tags += ' <span class="badge badge-neutral" style="font-size:0.65rem;padding:1px 5px;">↑ entero</span>';
        rows +=
          '<div class="excel-preview-subrow">' +
            '<span><strong>' + esc(sub.name) + '</strong> <span style="color:var(--text-muted);font-size:0.74rem;">· ' + sub.credits + ' cr · ' + countLeaves + ' notas</span>' + tags + '</span>' +
            '<strong class="num" style="color:' + (sr.grade >= 5 ? 'var(--success)' : 'var(--warning)') + ';">' + fmt(sr.grade, 2) + '</strong>' +
          '</div>';
      });
      quartersHtml +=
        '<div class="excel-preview-quarter">' +
          '<div class="excel-preview-qhead">' +
            '<span>' + esc(qr.quarter.name) + ' (Fase ' + qr.quarter.phase + ')</span>' +
            '<span class="num" style="color:var(--text-secondary);">' + qr.totalSubjects + ' asig. · media ' + fmt(qr.gpa, 2) + '</span>' +
          '</div>' +
          rows +
        '</div>';
    });

    var warningsHtml = '';
    if (result.warnings && result.warnings.length > 0) {
      var wItems = result.warnings.slice(0, 8).map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('');
      if (result.warnings.length > 8) {
        wItems += '<li>… y ' + (result.warnings.length - 8) + ' avisos menores más.</li>';
      }
      warningsHtml =
        '<div class="excel-warnings-box">' +
          '<strong>ℹ️ Notas del análisis (todo es seguro, puedes completar lo que falte después):</strong>' +
          '<ul>' + wItems + '</ul>' +
        '</div>';
    }

    var modeHtml = showModeChoice
      ? '<div class="excel-mode-choice">' +
          '<strong style="font-size:0.8rem;">Ya tienes ' + existingSubsCount + ' asignaturas en tu cuenta. ¿Cómo quieres importar?</strong>' +
          '<label><input type="radio" name="ex-mode" value="replace" checked style="accent-color:var(--accent);" /><span><strong>Sustituir</strong> mi expediente actual por el del Excel (se guardará una copia local de seguridad antes)</span></label>' +
          '<label><input type="radio" name="ex-mode" value="append" style="accent-color:var(--accent);" /><span><strong>Añadir</strong> los cuatrimestres del Excel al final de los que ya tengo</span></label>' +
        '</div>'
      : '';

    var html =
      '<div class="modal-header">' +
        '<h3 class="modal-title">📊 Vista previa del Excel — ' + esc(result.fileName || 'Excel') + '</h3>' +
        '<button class="icon-btn" id="m-close">✕</button>' +
      '</div>' +
      '<div style="display:flex;gap:7px;flex-wrap:wrap;margin-bottom:12px;">' +
        '<span class="badge badge-success">' + st.quartersCount + (st.quartersCount === 1 ? ' cuatrimestre' : ' cuatrimestres') + '</span>' +
        '<span class="badge badge-bonus">' + st.subjectsCount + ' asignaturas</span>' +
        '<span class="badge badge-neutral">' + st.evaluationsCount + ' evaluaciones/subnotas</span>' +
        (st.pendingNodesCount > 0 ? '<span class="badge badge-warning">' + st.pendingNodesCount + ' notas pendientes</span>' : '') +
        (st.extraCreditsCount > 0 ? '<span class="badge badge-comp">+' + st.extraCreditsCount + ' crédito extra</span>' : '') +
      '</div>' +
      '<div class="excel-preview-list">' + quartersHtml + '</div>' +
      warningsHtml +
      modeHtml +
      '<div class="modal-footer" style="justify-content:space-between;">' +
        '<button type="button" class="btn btn-sm btn-secondary" id="ex-choose-other">Elegir otro archivo</button>' +
        '<div style="display:flex;gap:8px;">' +
          '<button type="button" class="btn btn-secondary" id="m-cancel">Cancelar</button>' +
          '<button type="button" class="btn btn-primary" id="ex-confirm">✓ Importar datos</button>' +
        '</div>' +
      '</div>';

    openModal(html, function (dialog) {
      dialog.querySelector('#m-close').onclick = closeModal;
      dialog.querySelector('#m-cancel').onclick = closeModal;
      dialog.querySelector('#ex-choose-other').onclick = function () { triggerExcelFilePicker(fromOnboarding); };

      dialog.querySelector('#ex-confirm').onclick = function () {
        var modeEl = dialog.querySelector('input[name="ex-mode"]:checked');
        var importMode = modeEl ? modeEl.value : 'replace';

        // Safety dated snapshot of existing data before overwriting
        if (existingSubsCount > 0) {
          var curTheme = document.documentElement.getAttribute('data-theme') || 'light';
          saveDatedSnapshot(state, curTheme, 'manual');
        }

        pushUndo();
        if (importMode === 'append' && existingSubsCount > 0) {
          impState.quarters.forEach(function (q) {
            state.quarters.push(clone(q));
          });
          if (impState.extraCredits && impState.extraCredits.length) {
            impState.extraCredits.forEach(function (ec) {
              state.extraCredits.push(clone(ec));
            });
          }
        } else {
          state = migrateState(clone(impState));
        }

        draftGrades = {};
        simOverrides = {};
        collapsedSubjects = {};
        collapsedGroups = {};
        activeView = 'global';
        cloudCorruptedInfo = null;
        saveState(true);
        closeModal();
        render();
        showToast('📊 Excel importado: ' + st.quartersCount + ' cuatris y ' + st.subjectsCount + ' asignaturas', 'success', 'Deshacer', undo);
      };
    }, true);
  }

  // =========================================================================
  // Auth Gate, Sidebar Account Widget & Cloud Lifecycle
  // =========================================================================

  function showAuthGate(innerHtml, onBind) {
    var gate = document.getElementById('auth-gate');
    var card = document.getElementById('auth-card');
    if (!gate || !card) return;
    document.body.setAttribute('data-auth-pending', 'true');
    card.innerHTML = innerHtml;
    gate.classList.add('open');
    gate.setAttribute('aria-hidden', 'false');
    if (onBind) onBind(card);
  }

  function hideAuthGate() {
    var gate = document.getElementById('auth-gate');
    document.body.removeAttribute('data-auth-pending');
    if (!gate) return;
    gate.classList.remove('open');
    gate.setAttribute('aria-hidden', 'true');
  }

  function renderAuthBrandHeader(subtitle) {
    return (
      '<div class="auth-brand">' +
        '<div class="brand-logo">' +
          '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>' +
        '</div>' +
        '<div class="brand-text">' +
          '<span class="brand-title" style="font-size:1.2rem;">UniNotas</span>' +
          '<span class="brand-sub">' + esc(subtitle || 'Control de expediente universitario') + '</span>' +
        '</div>' +
      '</div>'
    );
  }

  function renderLoginGate(errMsg, infoMsg) {
    var tab = authFormTab;
    var alertHtml = (errMsg ? '<div class="auth-error">' + esc(errMsg) + '</div>' : '') +
      (infoMsg ? '<div class="auth-info">' + esc(infoMsg) + '</div>' : '');

    var formHtml = '';
    if (tab === 'login') {
      formHtml =
        '<form id="auth-login-form">' +
          '<div class="form-group"><label class="form-label">Correo electrónico</label><input type="email" class="form-control" id="al-email" required autocomplete="email" placeholder="tu@correo.com" /></div>' +
          '<div class="form-group"><label class="form-label">Contraseña</label><input type="password" class="form-control" id="al-pass" required autocomplete="current-password" placeholder="••••••••" /></div>' +
          '<button type="submit" class="btn btn-primary" id="al-submit" style="width:100%;margin-top:4px;">Iniciar sesión</button>' +
          '<div style="text-align:center;margin-top:12px;"><button type="button" class="btn btn-xs btn-ghost" id="al-forgot">¿Olvidaste tu contraseña?</button></div>' +
        '</form>';
    } else if (tab === 'request') {
      formHtml =
        '<form id="auth-req-form">' +
          '<div class="form-group"><label class="form-label">Tu nombre</label><input type="text" class="form-control" id="ar-name" required maxlength="80" placeholder="Ej: Marc" /></div>' +
          '<div class="form-group"><label class="form-label">Correo electrónico</label><input type="email" class="form-control" id="ar-email" required autocomplete="email" placeholder="tu@correo.com" /></div>' +
          '<div class="form-group"><label class="form-label">Motivo / Grado (opcional)</label><input type="text" class="form-control" id="ar-reason" maxlength="300" placeholder="Ej: Compañero de clase, Aeroespacial..." /></div>' +
          '<p style="font-size:0.76rem;color:var(--text-muted);margin:0 0 12px;">No necesitas contraseña todavía. Cuando el administrador apruebe tu solicitud, recibirás un correo para elegir tu contraseña y entrar.</p>' +
          '<button type="submit" class="btn btn-primary" id="ar-submit" style="width:100%;">Enviar solicitud de acceso</button>' +
        '</form>';
    } else {
      formHtml =
        '<form id="auth-reset-form">' +
          '<p style="font-size:0.83rem;color:var(--text-secondary);margin-top:0;">Introduce tu correo y te enviaremos un enlace para restablecer tu contraseña.</p>' +
          '<div class="form-group"><label class="form-label">Correo electrónico</label><input type="email" class="form-control" id="ares-email" required autocomplete="email" placeholder="tu@correo.com" /></div>' +
          '<button type="submit" class="btn btn-primary" id="ares-submit" style="width:100%;">Enviar correo de recuperación</button>' +
          '<div style="text-align:center;margin-top:10px;"><button type="button" class="btn btn-xs btn-ghost" id="ares-back">← Volver a iniciar sesión</button></div>' +
        '</form>';
    }

    var html =
      renderAuthBrandHeader('Tu expediente sincronizado en la nube') +
      (tab !== 'reset'
        ? '<div class="auth-tabs">' +
            '<button type="button" class="auth-tab ' + (tab === 'login' ? 'active' : '') + '" data-auth-tab="login">Iniciar sesión</button>' +
            '<button type="button" class="auth-tab ' + (tab === 'request' ? 'active' : '') + '" data-auth-tab="request">Solicitar acceso</button>' +
          '</div>'
        : '') +
      alertHtml +
      formHtml;

    showAuthGate(html, function (card) {
      card.querySelectorAll('[data-auth-tab]').forEach(function (b) {
        b.onclick = function () {
          authFormTab = b.getAttribute('data-auth-tab');
          renderLoginGate();
        };
      });

      if (tab === 'login') {
        card.querySelector('#al-forgot').onclick = function () {
          authFormTab = 'reset';
          renderLoginGate();
        };
        card.querySelector('#auth-login-form').onsubmit = function (e) {
          e.preventDefault();
          var btn = card.querySelector('#al-submit');
          btn.disabled = true;
          btn.textContent = 'Entrando…';
          global.UniCloud.signIn(card.querySelector('#al-email').value, card.querySelector('#al-pass').value)
            .catch(function (err) {
              renderLoginGate(err.message);
            });
        };
      } else if (tab === 'request') {
        card.querySelector('#auth-req-form').onsubmit = function (e) {
          e.preventDefault();
          var btn = card.querySelector('#ar-submit');
          btn.disabled = true;
          btn.textContent = 'Enviando solicitud…';
          global.UniCloud.submitAccessRequest({
            displayName: card.querySelector('#ar-name').value,
            email: card.querySelector('#ar-email').value,
            reason: card.querySelector('#ar-reason').value
          })
            .then(function (res) {
              authFormTab = 'login';
              renderLoginGate(
                null,
                '¡Solicitud enviada para ' + res.email + '! Cuando el administrador la apruebe, recibirás un correo con el enlace para crear tu contraseña y entrar.'
              );
            })
            .catch(function (err) {
              renderLoginGate(err.message);
            });
        };
      } else {
        card.querySelector('#ares-back').onclick = function () {
          authFormTab = 'login';
          renderLoginGate();
        };
        card.querySelector('#auth-reset-form').onsubmit = function (e) {
          e.preventDefault();
          var btn = card.querySelector('#ares-submit');
          btn.disabled = true;
          global.UniCloud.sendPasswordReset(card.querySelector('#ares-email').value)
            .then(function () {
              authFormTab = 'login';
              renderLoginGate(null, 'Te hemos enviado un enlace de recuperación a tu correo.');
            })
            .catch(function (err) {
              renderLoginGate(err.message);
            });
        };
      }
    });
  }

  function renderPasswordSetupActionGate(oobCode) {
    showAuthGate(
      renderAuthBrandHeader('Activación de cuenta') +
      '<div class="spinner-ring"></div>' +
      '<p style="text-align:center;font-size:0.84rem;color:var(--text-muted);margin:8px 0 0;">Verificando enlace seguro…</p>'
    );

    global.UniCloud.verifyResetCode(oobCode)
      .then(function (email) {
        function renderForm(errMsg) {
          var html =
            renderAuthBrandHeader('Crea tu contraseña') +
            '<div class="auth-status-icon">🔐</div>' +
            '<h2 style="margin:0 0 6px;font-family:var(--font-display);font-size:1.2rem;">Elige tu contraseña</h2>' +
            '<p style="font-size:0.84rem;color:var(--text-secondary);margin:0 0 14px;">Cuenta: <strong>' + esc(email) + '</strong></p>' +
            (errMsg ? '<div class="auth-error">' + esc(errMsg) + '</div>' : '') +
            '<form id="action-pw-form">' +
              '<div class="form-group"><label class="form-label">Nueva contraseña (mín. 6 caracteres)</label><input type="password" class="form-control" id="ap-pass1" required minlength="6" autocomplete="new-password" placeholder="Escribe tu contraseña" /></div>' +
              '<div class="form-group"><label class="form-label">Repite la contraseña</label><input type="password" class="form-control" id="ap-pass2" required minlength="6" autocomplete="new-password" placeholder="Vuelve a escribirla" /></div>' +
              '<button type="submit" class="btn btn-primary" id="ap-submit" style="width:100%;margin-top:4px;">✓ Guardar contraseña y entrar</button>' +
            '</form>' +
            '<div style="text-align:center;margin-top:12px;"><button type="button" class="btn btn-xs btn-ghost" id="ap-cancel">Ir al inicio de sesión</button></div>';

          showAuthGate(html, function (card) {
            var cancelBtn = card.querySelector('#ap-cancel');
            if (cancelBtn) {
              cancelBtn.onclick = function () {
                global.UniCloud.setActionHandlerActive(false);
                global.UniCloud.init(handleCloudEvent);
              };
            }
            card.querySelector('#action-pw-form').onsubmit = function (e) {
              e.preventDefault();
              var p1 = card.querySelector('#ap-pass1').value;
              var p2 = card.querySelector('#ap-pass2').value;
              if (p1.length < 6) {
                renderForm('La contraseña debe tener al menos 6 caracteres.');
                return;
              }
              if (p1 !== p2) {
                renderForm('Las dos contraseñas no coinciden.');
                return;
              }
              var btn = card.querySelector('#ap-submit');
              btn.disabled = true;
              btn.textContent = 'Guardando y entrando…';
              global.UniCloud.completePasswordSetup(oobCode, email, p1)
                .then(function () {
                  // Ensure auth listener is attached & loads the newly signed-in account
                  global.UniCloud.init(handleCloudEvent);
                })
                .catch(function (err) {
                  renderForm(err.message);
                });
            };
          });
        }
        renderForm(null);
      })
      .catch(function (err) {
        showAuthGate(
          renderAuthBrandHeader('Enlace no disponible') +
          '<div class="auth-status-icon danger">⚠️</div>' +
          '<h2 style="margin:0 0 8px;font-family:var(--font-display);font-size:1.18rem;">Enlace caducado o ya usado</h2>' +
          '<p style="font-size:0.84rem;color:var(--text-secondary);margin-top:0;">' + esc(err.message) + '</p>' +
          '<div style="display:flex;flex-direction:column;gap:8px;margin-top:16px;">' +
            '<button type="button" class="btn btn-primary" id="ap-go-login">Ir a iniciar sesión</button>' +
          '</div>',
          function (card) {
            card.querySelector('#ap-go-login').onclick = function () {
              global.UniCloud.setActionHandlerActive(false);
              global.UniCloud.init(handleCloudEvent);
            };
          }
        );
      });
  }

  function renderVerifyEmailActionGate(oobCode) {
    showAuthGate(
      renderAuthBrandHeader('Verificando correo') +
      '<div class="spinner-ring"></div>' +
      '<p style="text-align:center;font-size:0.84rem;color:var(--text-muted);margin:8px 0 0;">Confirmando tu dirección de correo…</p>'
    );

    global.UniCloud.completeEmailVerification(oobCode)
      .then(function () {
        showAuthGate(
          renderAuthBrandHeader('Correo verificado') +
          '<div class="auth-status-icon">✅</div>' +
          '<h2 style="margin:0 0 8px;font-family:var(--font-display);font-size:1.2rem;">¡Correo verificado!</h2>' +
          '<p style="font-size:0.85rem;color:var(--text-secondary);margin-top:0;">Tu correo se ha verificado correctamente. Ya puedes entrar a tu cuenta de UniNotas.</p>' +
          '<div style="display:flex;flex-direction:column;gap:8px;margin-top:16px;">' +
            '<button type="button" class="btn btn-primary" id="av-enter">Entrar a UniNotas</button>' +
          '</div>',
          function (card) {
            card.querySelector('#av-enter').onclick = function () {
              global.UniCloud.setActionHandlerActive(false);
              global.UniCloud.init(handleCloudEvent);
            };
          }
        );
      })
      .catch(function (err) {
        showAuthGate(
          renderAuthBrandHeader('Verificación de correo') +
          '<div class="auth-status-icon danger">⚠️</div>' +
          '<h2 style="margin:0 0 8px;font-family:var(--font-display);font-size:1.18rem;">No se pudo verificar el enlace</h2>' +
          '<p style="font-size:0.84rem;color:var(--text-secondary);margin-top:0;">' + esc(err.message) + '</p>' +
          '<div style="display:flex;flex-direction:column;gap:8px;margin-top:16px;">' +
            '<button type="button" class="btn btn-primary" id="av-go-login">Ir a UniNotas</button>' +
          '</div>',
          function (card) {
            card.querySelector('#av-go-login').onclick = function () {
              global.UniCloud.setActionHandlerActive(false);
              global.UniCloud.init(handleCloudEvent);
            };
          }
        );
      });
  }

  function renderAccountStatusGate(evt) {
    var html = '';
    if (evt.phase === 'verify_admin_email') {
      html =
        renderAuthBrandHeader('Verificación de administrador') +
        '<div class="auth-status-icon">📧</div>' +
        '<h2 style="margin:0 0 8px;font-family:var(--font-display);font-size:1.2rem;">Verifica tu correo de Admin</h2>' +
        '<p style="font-size:0.85rem;color:var(--text-secondary);margin-top:0;">Por seguridad, confirma el correo de verificación enviado a <strong>' + esc(evt.user.email) + '</strong> para activar tus permisos de administrador.</p>' +
        '<div id="ag-msg"></div>' +
        '<div style="display:flex;flex-direction:column;gap:8px;margin-top:16px;">' +
          '<button type="button" class="btn btn-primary" id="ag-recheck">✓ Ya verifiqué mi correo, entrar</button>' +
          '<button type="button" class="btn btn-secondary" id="ag-resend">Reenviar correo de verificación</button>' +
          '<button type="button" class="btn btn-ghost" id="ag-logout">Cerrar sesión</button>' +
        '</div>';
    } else if (evt.phase === 'pending') {
      html =
        renderAuthBrandHeader('Solicitud recibida') +
        '<div class="auth-status-icon warn">⏳</div>' +
        '<h2 style="margin:0 0 8px;font-family:var(--font-display);font-size:1.2rem;">Pendiente de aprobación</h2>' +
        '<p style="font-size:0.85rem;color:var(--text-secondary);margin-top:0;">Tu solicitud con <strong>' + esc(evt.user.email) + '</strong> ha sido enviada. En cuanto el administrador la apruebe, esta pantalla se abrirá automáticamente.</p>' +
        '<div style="display:flex;flex-direction:column;gap:8px;margin-top:16px;">' +
          '<button type="button" class="btn btn-secondary" id="ag-logout">Cerrar sesión</button>' +
        '</div>';
    } else if (evt.phase === 'rejected' || evt.phase === 'banned') {
      var isBan = evt.phase === 'banned';
      html =
        renderAuthBrandHeader('Acceso restringido') +
        '<div class="auth-status-icon danger">🚫</div>' +
        '<h2 style="margin:0 0 8px;font-family:var(--font-display);font-size:1.2rem;">' + (isBan ? 'Cuenta revocada' : 'Solicitud denegada') + '</h2>' +
        '<p style="font-size:0.85rem;color:var(--text-secondary);margin-top:0;">' +
          (isBan
            ? 'El administrador ha revocado el acceso a tu cuenta (' + esc(evt.user.email) + ').'
            : 'Tu solicitud de registro (' + esc(evt.user.email) + ') no ha sido aprobada por el administrador.') +
        '</p>' +
        '<div style="display:flex;flex-direction:column;gap:8px;margin-top:16px;">' +
          '<button type="button" class="btn btn-secondary" id="ag-logout">Cerrar sesión</button>' +
        '</div>';
    } else if (evt.phase === 'not_approved') {
      html =
        renderAuthBrandHeader('Cuenta sin aprobación') +
        '<div class="auth-status-icon warn">🔒</div>' +
        '<h2 style="margin:0 0 8px;font-family:var(--font-display);font-size:1.2rem;">Acceso no aprobado todavía</h2>' +
        '<p style="font-size:0.85rem;color:var(--text-secondary);margin-top:0;">' + esc(evt.error || 'Tu cuenta aún no ha sido aprobada por el administrador. Pide acceso primero desde la pestaña "Solicitar acceso".') + '</p>' +
        '<div style="display:flex;flex-direction:column;gap:8px;margin-top:16px;">' +
          '<button type="button" class="btn btn-secondary" id="ag-logout">Volver al inicio de sesión</button>' +
        '</div>';
    } else {
      html =
        renderAuthBrandHeader('Error de conexión') +
        '<div class="auth-status-icon danger">⚠️</div>' +
        '<h2 style="margin:0 0 8px;font-family:var(--font-display);font-size:1.15rem;">No se pudo cargar la sesión</h2>' +
        '<p style="font-size:0.84rem;color:var(--text-secondary);margin-top:0;">' + esc(evt.error || 'Error inesperado con Firebase.') + '</p>' +
        '<div style="display:flex;flex-direction:column;gap:8px;margin-top:16px;">' +
          '<button type="button" class="btn btn-primary" id="ag-retry">Reintentar</button>' +
          '<button type="button" class="btn btn-secondary" id="ag-logout">Cerrar sesión</button>' +
        '</div>';
    }

    showAuthGate(html, function (card) {
      var retryBtn = card.querySelector('#ag-retry');
      if (retryBtn) retryBtn.onclick = function () { window.location.reload(); };

      var logoutBtn = card.querySelector('#ag-logout');
      if (logoutBtn) logoutBtn.onclick = handleSignOut;

      var recheckBtn = card.querySelector('#ag-recheck');
      if (recheckBtn) {
        recheckBtn.onclick = function () {
          recheckBtn.disabled = true;
          recheckBtn.textContent = 'Comprobando…';
          global.UniCloud.recheckAuth().then(function (ok) {
            if (!ok) {
              recheckBtn.disabled = false;
              recheckBtn.textContent = '✓ Ya verifiqué mi correo, entrar';
              var msg = card.querySelector('#ag-msg');
              if (msg) msg.innerHTML = '<div class="auth-error">Todavía aparece sin verificar. Asegúrate de pulsar el enlace en tu email (revisa Spam).</div>';
            }
          });
        };
      }

      var resendBtn = card.querySelector('#ag-resend');
      if (resendBtn) {
        resendBtn.onclick = function () {
          resendBtn.disabled = true;
          global.UniCloud.resendVerificationEmail()
            .then(function () {
              var msg = card.querySelector('#ag-msg');
              if (msg) msg.innerHTML = '<div class="auth-info">Correo de verificación reenviado. Revisa tu bandeja de entrada.</div>';
            })
            .catch(function (err) {
              var msg = card.querySelector('#ag-msg');
              if (msg) msg.innerHTML = '<div class="auth-error">' + esc(err.message) + '</div>';
            })
            .finally(function () { resendBtn.disabled = false; });
        };
      }
    });
  }

  function updateAccountSidebarUI() {
    var card = document.getElementById('account-mini-card');
    var bugBtn = document.getElementById('btn-bug-report');
    if (!card) return;

    if (offlineReadOnly && offlineCacheMeta) {
      var offName = offlineCacheMeta.displayName || 'Copia local';
      var offEmail = offlineCacheMeta.email || 'Modo sin conexión';
      var offInitial = offName.trim().charAt(0).toUpperCase() || 'U';
      card.style.display = 'flex';
      card.innerHTML =
        '<div class="account-mini-left">' +
          '<span class="account-avatar" style="background:linear-gradient(135deg,#d97706,#f59e0b);">' + esc(offInitial) + '</span>' +
          '<div class="account-meta">' +
            '<span class="account-name">' + esc(offName) + ' <span class="badge badge-warning" style="font-size:0.58rem;padding:0 4px;">Offline</span></span>' +
            '<span class="account-email" title="' + esc(offEmail) + '">' + esc(offEmail) + '</span>' +
          '</div>' +
        '</div>' +
        '<button type="button" class="icon-btn" id="btn-sidebar-reconnect" title="Reintentar conexión con la nube" style="width:26px;height:26px;">🔄</button>';
      card.querySelector('#btn-sidebar-reconnect').onclick = attemptReconnectToCloud;
      if (bugBtn) bugBtn.style.display = 'none';
      return;
    }

    if (!cloudActive || !cloudProfile) {
      card.style.display = 'none';
      if (bugBtn) bugBtn.style.display = 'none';
      return;
    }

    var name = cloudProfile.displayName || 'Estudiante';
    var email = cloudProfile.email || '';
    var initial = name.trim().charAt(0).toUpperCase() || 'U';
    var isAdmin = cloudProfile.role === 'admin';

    card.style.display = 'flex';
    card.innerHTML =
      '<div class="account-mini-left">' +
        '<span class="account-avatar">' + esc(initial) + '</span>' +
        '<div class="account-meta">' +
          '<span class="account-name">' + esc(name) + (isAdmin ? ' <span class="badge badge-comp" style="font-size:0.6rem;padding:0 4px;">Admin</span>' : '') + '</span>' +
          '<span class="account-email" title="' + esc(email) + '">' + esc(email) + '</span>' +
        '</div>' +
      '</div>' +
      '<button type="button" class="icon-btn" id="btn-sidebar-signout" title="Cerrar sesión" style="width:26px;height:26px;">' +
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>' +
      '</button>';

    card.querySelector('#btn-sidebar-signout').onclick = handleSignOut;
    if (bugBtn) bugBtn.style.display = 'flex';
  }

  function updateAdminBadgeUI() {
    var badge = document.getElementById('settings-admin-badge');
    if (!badge) return;
    var total = (adminBadgeCounts.pendingUsers || 0) + (adminBadgeCounts.openBugs || 0);
    if (cloudActive && global.UniCloud && global.UniCloud.isAdmin() && total > 0) {
      badge.textContent = String(total);
      badge.style.display = 'inline-flex';
    } else {
      badge.style.display = 'none';
    }
  }

  function refreshAdminBadges() {
    if (!cloudActive || !global.UniCloud || !global.UniCloud.isAdmin()) return;
    global.UniCloud.adminGetBadgeCounts().then(function (counts) {
      adminBadgeCounts = counts;
      updateAdminBadgeUI();
    });
  }

  function enterOfflineReadOnlyMode(reasonText) {
    var cache = readOfflineCache();
    if (!cache || !cache.state) {
      offlineReadOnly = false;
      offlineCacheMeta = null;
      document.body.removeAttribute('data-offline');
      renderAccountStatusGate({
        phase: 'error',
        error: (reasonText || 'Sin conexión a internet.') + ' Aún no hay ninguna copia guardada en este dispositivo. Conéctate una vez e inicia sesión para activar el modo sin conexión.'
      });
      return false;
    }

    offlineReadOnly = true;
    cloudActive = false;
    appMode = 'normal';
    draftGrades = {};
    simOverrides = {};
    undoStack = [];
    document.body.setAttribute('data-mode', 'normal');
    document.body.setAttribute('data-offline', 'true');

    state = migrateState(clone(cache.state));
    if (cache.theme === 'dark' || cache.theme === 'light') {
      applyTheme(cache.theme);
    }

    offlineCacheMeta = {
      uid: cache.uid || null,
      email: cache.email || '',
      displayName: cache.displayName || 'Estudiante',
      savedAt: cache.savedAt || null,
      reasonText: reasonText || 'Sin conexión a internet'
    };

    // Persist a permanent dated recovery snapshot on offline opening (deduplicated per cache version)
    saveDatedSnapshot(state, cache.theme || 'light', 'offline', {
      uid: cache.uid,
      email: cache.email,
      sourceDate: cache.savedAt
    });

    updateLockControlsUI();
    updateAccountSidebarUI();
    updateAdminBadgeUI();
    render();
    hideAuthGate();
    showToast('📡 Modo sin conexión (solo lectura) — copia del ' + formatIsoDate(cache.savedAt), 'warning');
    return true;
  }

  function attemptReconnectToCloud() {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      showToast('Sigues sin conexión a internet.', 'warning');
      return;
    }
    showToast('🔄 Reconectando con la nube…', 'info');
    if (global.UniCloud) {
      global.UniCloud.retryConnection();
    } else {
      window.location.reload();
    }
  }

  function handleSignOut() {
    if (countDraftChanges() > 0) {
      if (!confirm('Tienes notas de prueba sin guardar. ¿Cerrar sesión de todas formas?')) return;
    }
    draftGrades = {};
    simOverrides = {};
    cloudActive = false;
    offlineReadOnly = false;
    offlineCacheMeta = null;
    cloudCorruptedInfo = null;
    cloudUser = null;
    cloudProfile = null;
    adminBadgeCounts = { pendingUsers: 0, openBugs: 0 };
    document.body.removeAttribute('data-offline');
    try { localStorage.removeItem(OFFLINE_CACHE_KEY); } catch (e) {}
    updateLockControlsUI();
    updateAccountSidebarUI();
    updateAdminBadgeUI();
    if (global.UniCloud) {
      global.UniCloud.signOut();
    }
  }

  function handleCloudEvent(evt) {
    if (evt.phase === 'unconfigured') {
      cloudActive = false;
      offlineReadOnly = false;
      document.body.removeAttribute('data-offline');
      state = loadState();
      updateLockControlsUI();
      updateAccountSidebarUI();
      render();
      hideAuthGate();
      return;
    }

    if (evt.phase === 'offline_error') {
      enterOfflineReadOnlyMode(evt.error || 'No se pudo conectar con Firebase.');
      return;
    }

    if (evt.phase === 'signed_out') {
      cloudActive = false;
      offlineReadOnly = false;
      offlineCacheMeta = null;
      cloudCorruptedInfo = null;
      cloudUser = null;
      cloudProfile = null;
      draftGrades = {};
      simOverrides = {};
      document.body.removeAttribute('data-offline');
      updateLockControlsUI();
      updateAccountSidebarUI();
      updateAdminBadgeUI();
      renderLoginGate();
      return;
    }

    if (evt.phase === 'verify_admin_email' || evt.phase === 'pending' || evt.phase === 'rejected' || evt.phase === 'banned' || evt.phase === 'not_approved' || evt.phase === 'error') {
      if (evt.phase === 'error' && readOfflineCache() && (typeof navigator !== 'undefined' && navigator.onLine === false)) {
        enterOfflineReadOnlyMode(evt.error);
        return;
      }
      cloudActive = false;
      offlineReadOnly = false;
      document.body.removeAttribute('data-offline');
      cloudUser = evt.user || null;
      cloudProfile = evt.profile || null;
      updateAccountSidebarUI();
      renderAccountStatusGate(evt);
      return;
    }

    if (evt.phase === 'profile_updated') {
      cloudProfile = evt.profile;
      updateAccountSidebarUI();
      return;
    }

    if (evt.phase === 'approved') {
      var wasOffline = offlineReadOnly;
      offlineReadOnly = false;
      offlineCacheMeta = null;
      document.body.removeAttribute('data-offline');

      cloudActive = true;
      cloudUser = evt.user;
      cloudProfile = evt.profile;
      draftGrades = {};
      simOverrides = {};
      undoStack = [];
      activeView = 'global';

      var showFirstTimeOnboarding = false;
      if (evt.cloudData && evt.cloudData.corrupted) {
        cloudCorruptedInfo = evt.cloudData.rawError || 'Los datos en la nube no tienen un formato válido.';
        state = DefaultData.getBlankUserData();
        cloudSyncState = 'error';
      } else if (evt.cloudData && evt.cloudData.state) {
        // Cloud ALWAYS takes precedence over local device cache when online
        cloudCorruptedInfo = null;
        state = migrateState(evt.cloudData.state);
        var cloudTheme = (evt.cloudData.theme === 'dark' || evt.cloudData.theme === 'light')
          ? evt.cloudData.theme
          : (document.documentElement.getAttribute('data-theme') || 'light');
        applyTheme(cloudTheme);
        cloudSyncState = 'synced';
        persistOfflineCache(state, cloudTheme, cloudProfile, cloudUser);
        saveDatedSnapshot(state, cloudTheme, 'cloud_sync');
        if (wasOffline) {
          showToast('☁️ Reconectado — usando los datos actualizados de la nube', 'success');
        }
      } else {
        cloudCorruptedInfo = null;
        if (evt.profile.role === 'admin') {
          state = loadLocalCache(STORAGE_KEY) || DefaultData.getDefaultData();
          showToast('☁️ Subiendo tu expediente inicial (Q1–Q3) a tu cuenta en la nube…', 'success');
        } else {
          state = DefaultData.getBlankUserData();
          showFirstTimeOnboarding = true;
        }
        saveState(true);
      }

      updateLockControlsUI();
      updateAccountSidebarUI();
      refreshAdminBadges();
      render();
      hideAuthGate();

      if (cloudCorruptedInfo) {
        openBackupModal();
      } else if (showFirstTimeOnboarding) {
        openFirstLoginWelcomeModal();
      }
    }
  }

  // =========================================================================
  // Initialization
  // =========================================================================

  function init() {
    state = loadState();
    document.body.setAttribute('data-mode', appMode);

    var savedTheme = 'light';
    try {
      var t = localStorage.getItem(THEME_KEY);
      if (t === 'dark' || t === 'light') savedTheme = t;
    } catch (e) {}
    applyTheme(savedTheme);

    var toggleLock = function () {
      setAppMode(appMode === 'normal' ? 'edit' : 'normal');
    };
    document.getElementById('btn-master-lock').addEventListener('click', toggleLock);
    document.getElementById('btn-floating-lock').addEventListener('click', toggleLock);

    var curQName = state.quarters.length ? state.quarters[state.quarters.length - 1].name : 'actual';
    var lockSubInit = document.getElementById('lock-sub');
    if (lockSubInit) lockSubInit.textContent = 'Solo notas en ' + curQName + ' · pulsa para editar todo';

    document.querySelectorAll('.sidebar-nav > .nav-item').forEach(function (btn) {
      btn.addEventListener('click', function () {
        activeView = btn.getAttribute('data-view');
        closeMobileSidebar();
        render();
      });
    });

    document.getElementById('btn-add-quarter').addEventListener('click', function () { openQuarterModal(null); });
    document.getElementById('btn-undo').addEventListener('click', undo);
    document.getElementById('btn-theme').addEventListener('click', toggleTheme);
    document.getElementById('mobile-theme-btn').addEventListener('click', toggleTheme);
    document.getElementById('btn-settings').addEventListener('click', function () { openSettingsModal('academic'); });
    document.getElementById('btn-backup').addEventListener('click', openBackupModal);
    document.getElementById('btn-bug-report').addEventListener('click', function () { openBugReportModal('new'); });

    document.getElementById('mobile-menu-btn').addEventListener('click', function () {
      document.getElementById('sidebar').classList.add('open');
      document.getElementById('sidebar-backdrop').classList.add('open');
    });
    document.getElementById('close-sidebar-btn').addEventListener('click', closeMobileSidebar);
    document.getElementById('sidebar-backdrop').addEventListener('click', closeMobileSidebar);

    document.getElementById('modal-overlay').addEventListener('click', function (e) {
      if (e.target.id === 'modal-overlay') closeModal();
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeModal();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
        e.preventDefault();
        undo();
      }
    });

    document.getElementById('import-file-input').addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      if (offlineReadOnly) {
        showToast('📡 Modo sin conexión (solo lectura): reconecta para importar.', 'warning');
        return;
      }
      if (typeof file.size === 'number' && file.size > 1024 * 1024) {
        showToast('El archivo JSON supera el tamaño máximo permitido (1 MB).', 'warning');
        return;
      }
      var reader = new FileReader();
      reader.onload = function (evt) {
        try {
          var parsed = safeJsonParse(evt.target.result);
          if (!parsed || !Array.isArray(parsed.quarters) || !parsed.settings) throw new Error('Formato inválido');
          pushUndo();
          state = migrateState(parsed);
          draftGrades = {};
          simOverrides = {};
          activeView = 'global';
          saveState(true);
          closeModal();
          render();
          showToast('Copia importada correctamente', 'success');
        } catch (err) {
          showToast('Error al importar el JSON', 'warning');
        }
      };
      reader.readAsText(file);
    });

    var excelInput = document.getElementById('import-excel-input');
    if (excelInput) {
      excelInput.addEventListener('change', function (e) {
        var file = e.target.files && e.target.files[0];
        if (!file) return;
        handleExcelFileSelected(file);
      });
    }

    var cfg = global.UNINOTAS_FIREBASE_CONFIG;
    var hasKeys = Boolean(cfg && cfg.apiKey && cfg.projectId && cfg.appId && cfg.authDomain);

    // Register network-first Service Worker so GitHub Pages can open offline too
    if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('./sw.js').catch(function (err) {
        console.warn('SW registration skipped:', err);
      });
    }

    if (hasKeys && window.location.protocol !== 'file:') {
      window.addEventListener('online', function () {
        if (offlineReadOnly) {
          showToast('🌐 Conexión recuperada — cargando datos de la nube…', 'info');
          attemptReconnectToCloud();
        }
      });

      window.addEventListener('offline', function () {
        if (cloudActive) {
          var themeNow = document.documentElement.getAttribute('data-theme') || 'light';
          var existingCache = readOfflineCache();
          if (existingCache && existingCache.state) {
            saveDatedSnapshot(existingCache.state, existingCache.theme || themeNow, 'offline', {
              uid: existingCache.uid,
              email: existingCache.email,
              sourceDate: existingCache.savedAt
            });
          }
          enterOfflineReadOnlyMode('Se perdió la conexión a internet');
        }
      });

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        enterOfflineReadOnlyMode('Sin conexión a internet');
        return;
      }

      // Detect custom Firebase Auth email action links (?mode=resetPassword&oobCode=... or ?mode=verifyEmail&oobCode=...)
      var urlParams = new URLSearchParams(window.location.search || '');
      var actionMode = urlParams.get('mode');
      var actionOobCode = urlParams.get('oobCode');
      var hasEmailAction = Boolean((actionMode === 'resetPassword' || actionMode === 'verifyEmail') && actionOobCode);
      if (hasEmailAction) {
        // Strip single-use oobCode from URL bar immediately for security hygiene
        try {
          window.history.replaceState({}, document.title, window.location.pathname);
        } catch (e) {}
      }

      var cloudBooted = false;
      var bootCloud = function () {
        if (cloudBooted) return;
        cloudBooted = true;
        if (!global.UniCloud) return;
        if (hasEmailAction) {
          global.UniCloud.setActionHandlerActive(true);
          if (actionMode === 'resetPassword') renderPasswordSetupActionGate(actionOobCode);
          else renderVerifyEmailActionGate(actionOobCode);
          return;
        }
        global.UniCloud.init(handleCloudEvent);
      };
      if (global.UniCloud) {
        bootCloud();
      } else {
        window.addEventListener('unicloud:ready', bootCloud, { once: true });
        setTimeout(function () {
          if (!cloudBooted && !global.UniCloud) {
            if (!enterOfflineReadOnlyMode('No se pudo conectar con Firebase')) {
              renderAccountStatusGate({
                phase: 'error',
                error: 'No se pudo cargar el SDK de Firebase (comprueba tu conexión a internet o recarga la página).'
              });
            }
          }
        }, 10000);
      }
    } else {
      render();
      hideAuthGate();
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
