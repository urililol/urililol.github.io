// ============================================================================
// 1st & Goal — 3-Difficulty Tactical AI Bot (Easy / Medium / Hard)
// Exact dice distributions (including 1, 2, or 3 Black Defense dice!),
// Red Zone restrictions, Fake/Kick, Punt Option A/B, Penalty decisions
// ============================================================================

const BotAI = (() => {
  const { DICE_DEFS, OFFENSE_PLAYS, DEFENSE_PLAYS, OFFENSE_MAP, DEFENSE_MAP, MATCHUP_MATRIX } = window.GAME_DATA;

  const CELL_STATS = {};
  const MATCHUP_STATS_CACHE = new Map();

  function convolve(distA, distB) {
    const out = new Map();
    for (const [valA, pA] of distA) {
      for (const [valB, pB] of distB) {
        const s = valA + valB;
        out.set(s, (out.get(s) || 0) + pA * pB);
      }
    }
    return out;
  }

  function singleDieDist(faces) {
    const m = new Map();
    const p = 1 / faces.length;
    for (const f of faces) m.set(f, (m.get(f) || 0) + p);
    return m;
  }

  // Generalized exact distribution of min(k rolls of Black Defense die) for k = 1, 2, 3!
  function minOfKBlackDist(faces, k) {
    const m = new Map();
    if (k <= 0) {
      m.set(0, 1);
      return m;
    }
    const total = Math.pow(faces.length, k);
    const p = 1 / total;
    function rec(depth, curMin) {
      if (depth === k) {
        m.set(curMin, (m.get(curMin) || 0) + p);
        return;
      }
      for (const f of faces) {
        rec(depth + 1, depth === 0 ? f : Math.min(curMin, f));
      }
    }
    rec(0, 0);
    return m;
  }

  function computeMatrixStats(offDiceMap, defFaceArr) {
    const table = {};
    for (const off of OFFENSE_PLAYS) {
      table[off.id] = {};
      for (const def of DEFENSE_PLAYS) {
        const dice = MATCHUP_MATRIX[off.id][def.id];
        const yardDice = dice.filter(d => DICE_DEFS[d].kind === 'yardage');
        const defCount = dice.filter(d => d === 'D').length;

        let dist = new Map([[0, 1]]);
        for (const yd of yardDice) {
          const faces = (offDiceMap && offDiceMap[yd]) ? offDiceMap[yd] : DICE_DEFS[yd].faces;
          dist = convolve(dist, singleDieDist(faces));
        }
        if (defCount > 0) {
          const dFaces = defFaceArr || DICE_DEFS.D.faces;
          dist = convolve(dist, minOfKBlackDist(dFaces, defCount));
        }

        let ev = 0;
        let e2 = 0;
        const entries = [];
        for (const [v, prob] of dist) {
          ev += v * prob;
          e2 += v * v * prob;
          entries.push([v, prob]);
        }
        const variance = Math.max(0, e2 - ev * ev);
        table[off.id][def.id] = { ev, std: Math.sqrt(variance), entries };
      }
    }
    return table;
  }

  function initStats() {
    const base = computeMatrixStats(null, null);
    for (const k of Object.keys(base)) CELL_STATS[k] = base[k];
  }

  function getMatchupStats(state) {
    if (!state || !state.teamProfiles) return CELL_STATS;
    const offProfile = state.teamProfiles[state.offenseTeam];
    const defTeam = state.offenseTeam === 'home' ? 'away' : 'home';
    const defProfile = state.teamProfiles[defTeam];
    if (!offProfile || !defProfile) return CELL_STATS;
    if (offProfile.id === 'DEFAULT' && defProfile.id === 'DEFAULT') return CELL_STATS;

    const key = `${offProfile.id}__${defProfile.id}`;
    if (!MATCHUP_STATS_CACHE.has(key)) {
      MATCHUP_STATS_CACHE.set(key, computeMatrixStats(offProfile.dice, defProfile.dice.D));
    }
    return MATCHUP_STATS_CACHE.get(key);
  }

  function probAtLeastFromStats(cellStats, offId, defId, target) {
    const st = cellStats[offId][defId];
    let p = 0;
    for (const [v, prob] of st.entries) {
      if (v >= target) p += prob;
    }
    return p;
  }

  function probAtLeast(offId, defId, target) {
    return probAtLeastFromStats(CELL_STATS, offId, defId, target);
  }

  function getStats(offId, defId) {
    return CELL_STATS[offId][defId];
  }

  initStats();

  // ---- Memory / Tendency Tracker ----
  function createMemory() {
    return {
      seenOffCards: {},
      seenDefCards: {},
      tendencies: {
        first: { run: 1, pass: 1 },
        short: { run: 2, pass: 1 },
        long: { run: 1, pass: 2 },
        redzone: { run: 1.5, pass: 1.2 },
        overall: { run: 1, pass: 1 },
      },
      defTypes: { run: 1, pass: 1 },
      lastDefPlay: null,
      lastOffPlay: null,
    };
  }

  function getSituationBucket(state) {
    const toGoal = state.offenseTeam === 'home' ? 100 - state.ballPos : state.ballPos;
    const toFirst = state.down === 1 ? 10 : Math.max(1,
      state.offenseTeam === 'home'
        ? state.firstDownLine - state.ballPos
        : state.ballPos - state.firstDownLine
    );
    if (toGoal <= 15) return 'redzone';
    if (toFirst <= 3) return 'short';
    if (toFirst >= 7) return 'long';
    return 'first';
  }

  function recordPlay(memory, offPlayId, defPlayId, stateBeforePlay) {
    if (!memory) return;
    if (offPlayId) {
      memory.seenOffCards[offPlayId] = (memory.seenOffCards[offPlayId] || 0) + 1;
      const play = OFFENSE_MAP[offPlayId];
      if (play) {
        const b = getSituationBucket(stateBeforePlay);
        memory.tendencies[b][play.type] += 1;
        memory.tendencies.overall[play.type] += 1;
      }
      memory.lastOffPlay = offPlayId;
    }
    if (defPlayId) {
      memory.seenDefCards[defPlayId] = (memory.seenDefCards[defPlayId] || 0) + 1;
      const dplay = DEFENSE_MAP[defPlayId];
      if (dplay) {
        memory.defTypes[dplay.type] = (memory.defTypes[dplay.type] || 0) + 1;
      }
      memory.lastDefPlay = defPlayId;
    }
  }

  function resetHalfMemory(memory) {
    if (!memory) return;
    memory.seenOffCards = {};
    memory.seenDefCards = {};
    for (const k of Object.keys(memory.tendencies)) {
      memory.tendencies[k].run = 1 + (memory.tendencies[k].run - 1) * 0.55;
      memory.tendencies[k].pass = 1 + (memory.tendencies[k].pass - 1) * 0.55;
    }
  }

  function softmaxPick(scoredItems, temperature = 1.0) {
    if (scoredItems.length === 1) return scoredItems[0].item;
    const maxS = Math.max(...scoredItems.map(x => x.score));
    const weights = scoredItems.map(x => Math.exp((x.score - maxS) / Math.max(0.05, temperature)));
    const sum = weights.reduce((a, b) => a + b, 0);
    let r = Math.random() * sum;
    for (let i = 0; i < scoredItems.length; i++) {
      r -= weights[i];
      if (r <= 0) return scoredItems[i].item;
    }
    return scoredItems[scoredItems.length - 1].item;
  }

  function isOffPlayLegal(playId, toGoal) {
    const p = OFFENSE_MAP[playId];
    if (!p) return false;
    if (p.redZoneLimit && toGoal <= p.redZoneLimit) return false;
    return true;
  }

  function getRemainingDist(side, seenMap, memory, state) {
    const plays = side === 'offense' ? OFFENSE_PLAYS : DEFENSE_PLAYS;
    const copies = window.GAME_DATA.COPIES_PER_PLAY;
    const weights = {};
    let total = 0;

    const toGoal = state.offenseTeam === 'home' ? 100 - state.ballPos : state.ballPos;
    const toFirst = state.down === 1 ? 10 : Math.max(1,
      state.offenseTeam === 'home'
        ? state.firstDownLine - state.ballPos
        : state.ballPos - state.firstDownLine
    );
    const scoreDiff = state.scores[state.offenseTeam] - state.scores[state.offenseTeam === 'home' ? 'away' : 'home'];
    const offCardsLeft = state.teams[state.offenseTeam].deck.length + state.teams[state.offenseTeam].hand.length;
    const isLate = state.half >= 2 && offCardsLeft <= 10;

    for (const p of plays) {
      if (side === 'offense' && !isOffPlayLegal(p.id, toGoal)) {
        weights[p.id] = 0;
        continue;
      }
      let rem = Math.max(0.15, copies - (seenMap[p.id] || 0));

      if (side === 'offense' && memory) {
        const b = getSituationBucket(state);
        const t = memory.tendencies[b];
        const runShare = t.run / (t.run + t.pass);
        const passShare = t.pass / (t.run + t.pass);
        if (p.type === 'run') rem *= (0.5 + runShare);
        if (p.type === 'pass') rem *= (0.5 + passShare);
        if (toFirst <= 2 && (p.id === 'HB_DIVE' || p.id === 'OFF_TACKLE' || p.id === 'FB_STRONG')) rem *= 1.45;
        if (toFirst >= 8 && (p.id === 'SHORT_PASS' || p.id === 'MEDIUM_PASS' || p.id === 'BOMB')) rem *= 1.4;
        if (isLate && scoreDiff < 0 && p.type === 'pass') rem *= 1.5;
        if (isLate && scoreDiff > 0 && p.type === 'run') rem *= 1.5;
        if (toGoal <= 5 && p.type === 'run') rem *= 1.3;
      } else if (side === 'defense' && memory) {
        const dt = memory.defTypes;
        const sumD = dt.run + dt.pass;
        rem *= 0.6 + 0.8 * (dt[p.type] / sumD);
        if (toFirst <= 2 && (p.id === 'GOAL_LINE' || p.id === 'SHORT_RUN_DEF' || p.id === 'STRONG_SAFETY')) rem *= 1.5;
        if (toFirst >= 8 && (p.id === 'COVER_3' || p.id === 'NICKEL' || p.id === 'DIME' || p.id === 'PREVENT')) rem *= 1.45;
        if (isLate && scoreDiff < 0 && (p.id === 'DIME' || p.id === 'PREVENT' || p.id === 'SAFETY_BLITZ')) rem *= 1.45;
      }

      weights[p.id] = rem;
      total += rem;
    }

    if (total <= 0) {
      for (const p of plays) weights[p.id] = 1 / plays.length;
      return weights;
    }
    for (const k of Object.keys(weights)) weights[k] /= total;
    return weights;
  }

  // ---- Offense Card Selection (filters Red Zone restricted cards!) ----
  function chooseOffenseCard(hand, state, difficulty, memory) {
    if (!hand || hand.length === 0) return null;
    const toGoal = state.offenseTeam === 'home' ? 100 - state.ballPos : state.ballPos;
    const playable = hand.filter(c => isOffPlayLegal(c.playId, toGoal));
    if (playable.length === 0) return null;

    if (difficulty === 'easy') {
      return playable[Math.floor(Math.random() * playable.length)];
    }

    const toFirst = Math.min(toGoal, Math.max(1,
      state.offenseTeam === 'home'
        ? state.firstDownLine - state.ballPos
        : state.ballPos - state.firstDownLine
    ));
    const oppTeam = state.offenseTeam === 'home' ? 'away' : 'home';
    const scoreDiff = state.scores[state.offenseTeam] - state.scores[oppTeam];
    const cardsLeft = state.teams[state.offenseTeam].deck.length + hand.length;
    const isLate = state.half >= 2 && cardsLeft <= 12;

    const defDist = difficulty === 'hard'
      ? getRemainingDist('defense', memory ? memory.seenDefCards : {}, memory, state)
      : Object.fromEntries(DEFENSE_PLAYS.map(dp => [dp.id, 1 / DEFENSE_PLAYS.length]));
    const cellStats = getMatchupStats(state);

    const scored = playable.map(card => {
      const pid = card.playId;
      const play = OFFENSE_MAP[pid];
      let expEV = 0, expStd = 0, expFirst = 0, expTD = 0;

      for (const dp of DEFENSE_PLAYS) {
        const w = defDist[dp.id] || 0;
        const st = cellStats[pid][dp.id];
        expEV += w * Math.min(toGoal, st.ev);
        expStd += w * st.std;
        expFirst += w * probAtLeastFromStats(cellStats, pid, dp.id, toFirst);
        expTD += w * probAtLeastFromStats(cellStats, pid, dp.id, toGoal);
      }

      let score = expEV;
      if (difficulty === 'hard') {
        score = expEV * 0.65 + expFirst * 8.5 + expTD * 10.0;
        if (isLate && scoreDiff < 0 && play.type === 'pass') score += 3.2;
        if (isLate && scoreDiff < 0) score += expStd * 0.45;
        if (isLate && scoreDiff > 0 && play.type === 'run') score += 3.0;
        if (isLate && scoreDiff > 0) score -= expStd * 0.25;
        if (state.half === 3) score += expTD * 4.5 + expFirst * 2.5;
        if (toFirst <= 3 && state.down >= 3) score += expFirst * 5.0;
      } else {
        score = expEV * 0.8 + expFirst * 3.5;
        if (isLate && scoreDiff < 0 && play.type === 'pass') score += 1.4;
        if (isLate && scoreDiff > 0 && play.type === 'run') score += 1.2;
      }

      return { item: card, score };
    });

    return softmaxPick(scored, difficulty === 'hard' ? 1.15 : 2.8);
  }

  // ---- Defense Card Selection ----
  function chooseDefenseCard(hand, state, difficulty, memory) {
    if (!hand || hand.length === 0) return null;
    if (difficulty === 'easy') {
      return hand[Math.floor(Math.random() * hand.length)];
    }

    const toGoal = state.offenseTeam === 'home' ? 100 - state.ballPos : state.ballPos;
    const toFirst = Math.min(toGoal, Math.max(1,
      state.offenseTeam === 'home'
        ? state.firstDownLine - state.ballPos
        : state.ballPos - state.firstDownLine
    ));
    const oppTeam = state.offenseTeam === 'home' ? 'away' : 'home';
    const defScoreDiff = state.scores[oppTeam] - state.scores[state.offenseTeam];
    const offCardsLeft = state.teams[state.offenseTeam].deck.length + state.teams[state.offenseTeam].hand.length;
    const isLate = state.half >= 2 && offCardsLeft <= 10;

    const offDist = difficulty === 'hard'
      ? getRemainingDist('offense', memory ? memory.seenOffCards : {}, memory, state)
      : (() => {
          const legal = OFFENSE_PLAYS.filter(p => isOffPlayLegal(p.id, toGoal));
          return Object.fromEntries(OFFENSE_PLAYS.map(op => [op.id, isOffPlayLegal(op.id, toGoal) ? 1 / legal.length : 0]));
        })();
    const cellStats = getMatchupStats(state);

    const scored = hand.map(card => {
      const pid = card.playId;
      let expAllowed = 0, expFirstAllowed = 0, expTDAllowed = 0;

      for (const op of OFFENSE_PLAYS) {
        const w = offDist[op.id] || 0;
        if (w === 0) continue;
        const st = cellStats[op.id][pid];
        expAllowed += w * st.ev;
        expFirstAllowed += w * probAtLeastFromStats(cellStats, op.id, pid, toFirst);
        expTDAllowed += w * probAtLeastFromStats(cellStats, op.id, pid, toGoal);
      }

      let score = -expAllowed;
      if (difficulty === 'hard') {
        score = -expAllowed * 0.7 - expFirstAllowed * 8.0 - expTDAllowed * 12.0;
        if (isLate && defScoreDiff > 0 && (pid === 'PREVENT' || pid === 'DIME' || pid === 'SAFETY_BLITZ')) {
          score += 2.2;
        }
        if (toGoal <= 3 && (pid === 'GOAL_LINE' || pid === 'SHORT_RUN_DEF')) {
          score += 2.2;
        }
      } else {
        score = -expAllowed * 0.85 - expFirstAllowed * 2.5;
      }

      return { item: card, score };
    });

    return softmaxPick(scored, difficulty === 'hard' ? 1.1 : 2.6);
  }

  // ---- Special Teams & Rulebook Decisions ----
  function chooseFourthDownAction(state, difficulty) {
    const toGoal = state.offenseTeam === 'home' ? 100 - state.ballPos : state.ballPos;
    const toFirst = Math.min(toGoal, Math.max(1,
      state.offenseTeam === 'home'
        ? state.firstDownLine - state.ballPos
        : state.ballPos - state.firstDownLine
    ));
    const oppTeam = state.offenseTeam === 'home' ? 'away' : 'home';
    const diff = state.scores[state.offenseTeam] - state.scores[oppTeam];
    const cardsLeft = state.teams[state.offenseTeam].deck.length + state.teams[state.offenseTeam].hand.length;
    // Calculate offense team's actual FG average (Iv + Br + Y + G)
    const offProfile = state.teamProfiles && state.teamProfiles[state.offenseTeam];
    const fgDiceIds = ['Iv', 'Br', 'Y', 'G'];
    const fgAvg = fgDiceIds.reduce((sum, id) => {
      const faces = (offProfile && offProfile.dice && offProfile.dice[id]) ? offProfile.dice[id] : DICE_DEFS[id].faces;
      return sum + faces.reduce((a, b) => a + b, 0) / faces.length;
    }, 0);
    const maxFGRange = Math.round(fgAvg + 10);
    const goodFGRange = Math.round(fgAvg + (difficulty === 'hard' ? 2 : -1));
    const canFG = toGoal <= maxFGRange && cardsLeft >= 1;

    if (difficulty === 'easy') {
      if (canFG && toGoal <= Math.round(fgAvg - 4) && Math.random() < 0.75) return 'fg';
      if (toFirst <= 2 && toGoal <= 50 && Math.random() < 0.65) return 'go';
      if (toGoal <= 42) return Math.random() < 0.5 ? 'go' : 'punt';
      return 'punt';
    }

    if (state.half === 2 && cardsLeft <= 5 && diff < -3) return 'go';
    if (state.half === 2 && cardsLeft <= 5 && diff < 0 && diff >= -3 && canFG && toGoal <= Math.round(fgAvg + 4)) return 'fg';
    if (state.half === 3 && canFG && toGoal <= Math.round(fgAvg + 5)) return 'fg';

    if (toFirst <= 1 && toGoal <= 4) return 'go';
    if (canFG && toGoal <= goodFGRange && (toFirst >= 3 || toGoal > 10)) return 'fg';
    if (difficulty === 'hard' && toFirst <= 2 && toGoal <= 55) return 'go';
    if (difficulty === 'medium' && toFirst <= 2 && toGoal <= 40) return 'go';
    if (toGoal <= 36 && !canFG) return 'go';
    return 'punt';
  }

  function chooseFakeKick(state, role, difficulty) {
    // role: 'offense' | 'defense'
    if (difficulty === 'easy') return Math.random() < 0.14 ? 'fake' : 'kick';
    if (role === 'offense') {
      const toGoal = state.offenseTeam === 'home' ? 100 - state.ballPos : state.ballPos;
      if (state.fakeKickKind === 'fg' && toGoal > 36) return Math.random() < 0.35 ? 'fake' : 'kick';
      return Math.random() < (difficulty === 'hard' ? 0.18 : 0.1) ? 'fake' : 'kick';
    }
    // Defense: watch out for fake on long FG or aggressive teams
    return Math.random() < (difficulty === 'hard' ? 0.22 : 0.12) ? 'fake' : 'kick';
  }

  function choosePuntOption(state, difficulty) {
    if (difficulty === 'easy') return Math.random() < 0.5 ? 'A' : 'B';
    // Option A averages 4+6+8+10+12 = 40 yds cleanly; Option B risks Blocked Punt (1/6 X)
    // Hard prefers safe Option A unless pinned very deep inside own 20
    const toGoal = state.offenseTeam === 'home' ? 100 - state.ballPos : state.ballPos;
    if (toGoal >= 80 && difficulty === 'hard') return Math.random() < 0.35 ? 'B' : 'A';
    return 'A';
  }

  function choosePuntReplaceDie(state, difficulty) {
    const toGoal = state.offenseTeam === 'home' ? 100 - state.ballPos : state.ballPos;
    // Near opponent 35-45, replace a big die (G or Bl) to avoid touchback; otherwise replace Iv
    if (difficulty === 'hard' && toGoal <= 42) return 'G';
    if (difficulty === 'hard' && toGoal <= 48) return 'Bl';
    return 'Iv';
  }

  function choosePenaltyDecision(state, penaltyInfo, difficulty) {
    // penaltyInfo: { againstTeam, deciderTeam, penYds, isAutoFirst, rawNetYards }
    // Return true = ACCEPT penalty, false = DECLINE penalty
    if (difficulty === 'easy') return Math.random() < 0.8;
    const isOffDecider = penaltyInfo.deciderTeam === state.offenseTeam;
    if (isOffDecider) {
      // Offense decides on Defensive penalty: accept if penalty beats play gain or grants 1st down!
      if (penaltyInfo.isAutoFirst && state.down >= 2) return true;
      return penaltyInfo.actualYds >= penaltyInfo.rawNetYards;
    } else {
      // Defense decides on Offensive penalty: accept if play gained positive yards or pushes offense further back
      return penaltyInfo.rawNetYards >= -penaltyInfo.actualYds + 1;
    }
  }

  function chooseKickoffType(state, difficulty) {
    const team = state.kickingTeam;
    const opp = team === 'home' ? 'away' : 'home';
    const diff = state.scores[team] - state.scores[opp];
    const offCards = state.teams[team].deck.length + state.teams[team].hand.length;
    if (difficulty === 'hard' && state.half === 2 && diff < 0 && offCards <= 8) return 'onside';
    if (difficulty === 'medium' && state.half === 2 && diff < -3 && offCards <= 5) return 'onside';
    if (state.optRules && state.optRules.squibKick && state.half >= 2 && diff > 0 && offCards <= 8) {
      if (difficulty === 'hard' && Math.random() < 0.55) return 'squib';
      if (difficulty === 'medium' && Math.random() < 0.35) return 'squib';
    }
    if (difficulty === 'easy' && Math.random() < 0.08) return 'onside';
    return 'deep';
  }

  function chooseKickoffReturn(state, difficulty) {
    // d20 kickoff return averages 10 + 10.5 = 20.5 + reroll on 20; standard R+Iv+Br+Bl+P avg 22 (X=TB 20)
    if (difficulty === 'easy') return Math.random() < 0.7 ? 'return' : 'touchback';
    if (state.optRules && state.optRules.d20SpecialTeams && difficulty === 'medium') {
      return Math.random() < 0.8 ? 'return' : 'touchback';
    }
    return 'return';
  }

  function choosePuntReturn(state, landYardsFromGoal, difficulty) {
    if (difficulty === 'easy') return Math.random() < 0.65 ? 'return' : 'faircatch';
    if (landYardsFromGoal <= 5) return 'faircatch';
    return 'return';
  }

  function choosePAT(state, difficulty) {
    const team = state.offenseTeam;
    const opp = team === 'home' ? 'away' : 'home';
    const diff = state.scores[team] - state.scores[opp];
    if (difficulty === 'easy') return Math.random() < 0.2 ? '2pt' : '1pt';
    if (difficulty === 'hard' && [-5, -2, 1, 4, -8, -1].includes(diff) && state.half >= 2) return '2pt';
    if (difficulty === 'medium' && state.half === 2 && (diff === -2 || diff === 1)) return '2pt';
    return '1pt';
  }

  function choosePassClockBurn(state, difficulty) {
    const team = state.offenseTeam;
    const opp = team === 'home' ? 'away' : 'home';
    const diff = state.scores[team] - state.scores[opp];
    const cardsLeft = state.teams[team].deck.length + state.teams[team].hand.length;
    if (difficulty === 'easy') return Math.random() < 0.25;
    if (state.half === 2 && diff > 0 && cardsLeft > 2) return true;
    return false;
  }

  function chooseBreakawayKeepDown(totalYards, difficulty) {
    if (totalYards < 0) {
      if (difficulty === 'easy') return Math.random() < 0.4;
      return true;
    }
    return false;
  }

  function shouldCallTimeout(team, state, difficulty) {
    if (difficulty === 'easy') return null;
    const t = state.teams[team];
    if (t.timeouts <= 0 || t.discard.length === 0) return null;
    const isOff = team === state.offenseTeam;
    const opp = team === 'home' ? 'away' : 'home';
    const diff = state.scores[team] - state.scores[opp];
    const offCardsLeft = state.teams[state.offenseTeam].deck.length;

    if (difficulty === 'hard' && state.half === 2 && diff < 0 && offCardsLeft <= 4 && isOff) {
      const best = t.discard.find(c => OFFENSE_MAP[c.playId].type === 'pass') || t.discard[t.discard.length - 1];
      return { action: 'recover', cardUid: best.uid };
    }
    if (difficulty === 'hard' && isOff && state.down >= 3 && t.deck.length >= 8 && Math.random() < 0.12) {
      return { action: 'refresh' };
    }
    if (difficulty === 'medium' && state.half === 2 && diff < 0 && offCardsLeft <= 2 && isOff) {
      return { action: 'recover', cardUid: t.discard[t.discard.length - 1].uid };
    }
    return null;
  }

  function chooseTimeoutResponse(team, state, difficulty) {
    const t = state.teams[team];
    if (difficulty === 'easy') return { action: 'keep', cardUid: null };
    const isOff = team === state.offenseTeam;
    if (t.discard.length > 0 && Math.random() < (difficulty === 'hard' ? 0.65 : 0.45)) {
      let best = t.discard[t.discard.length - 1];
      if (isOff) {
        best = t.discard.find(c => OFFENSE_MAP[c.playId] && OFFENSE_MAP[c.playId].type === 'pass') || best;
      }
      return { action: 'recover', cardUid: best.uid };
    }
    if (difficulty === 'hard' && t.deck.length >= 8 && Math.random() < 0.25) {
      return { action: 'refresh', cardUid: null };
    }
    return { action: 'keep', cardUid: null };
  }

  function shouldDefenseTimeoutStopBurn(state, difficulty) {
    if (difficulty === 'easy') return false;
    const defTeam = state.offenseTeam === 'home' ? 'away' : 'home';
    const t = state.teams[defTeam];
    if (t.timeouts <= 0) return false;
    const diff = state.scores[defTeam] - state.scores[state.offenseTeam];
    const offCardsLeft = state.teams[state.offenseTeam].deck.length + state.teams[state.offenseTeam].hand.length;
    if (state.half === 2 && diff < 0 && offCardsLeft <= (difficulty === 'hard' ? 14 : 9)) {
      return true;
    }
    if (state.half >= 3 && diff <= 0 && offCardsLeft <= 8) {
      return true;
    }
    return false;
  }

  return {
    CELL_STATS,
    getMatchupStats,
    getStats,
    probAtLeast,
    probAtLeastFromStats,
    isOffPlayLegal,
    createMemory,
    recordPlay,
    resetHalfMemory,
    chooseOffenseCard,
    chooseDefenseCard,
    chooseFourthDownAction,
    chooseFakeKick,
    choosePuntOption,
    choosePuntReplaceDie,
    choosePenaltyDecision,
    chooseKickoffType,
    chooseKickoffReturn,
    choosePuntReturn,
    choosePAT,
    choosePassClockBurn,
    chooseBreakawayKeepDown,
    shouldCallTimeout,
    chooseTimeoutResponse,
    shouldDefenseTimeoutStopBurn,
  };
})();

window.BotAI = BotAI;
