// ============================================================================
// 1st & Goal — Complete Official R&R Games Rules Engine (16-page Rulebook)
// Canonical Field Coordinates: 0 = HOME Goal Line, 100 = AWAY Goal Line
// ============================================================================

const GameEngine = (() => {
  const { DICE_DEFS, OFFENSE_MAP, DEFENSE_MAP, MATCHUP_MATRIX, TEAM_DICE_IDS, getTeamById, createDeck, shuffle } = window.GAME_DATA;

  let forcedRolls = [];
  let stagedRolls = [];

  function setForcedRolls(list) {
    forcedRolls = Array.isArray(list) ? list.slice() : [];
  }

  function clearForcedRolls() {
    forcedRolls = [];
  }

  function setStagedRolls(list) {
    stagedRolls = Array.isArray(list) ? list.slice() : [];
  }

  function clearStagedRolls() {
    stagedRolls = [];
  }

  function rollDie(dieId, ownerTeam = null, state = null) {
    const def = DICE_DEFS[dieId];
    const useTeamFaces =
      state &&
      ownerTeam &&
      TEAM_DICE_IDS &&
      TEAM_DICE_IDS.includes(dieId) &&
      state.teamProfiles &&
      state.teamProfiles[ownerTeam] &&
      state.teamProfiles[ownerTeam].dice &&
      state.teamProfiles[ownerTeam].dice[dieId];
    const faces = useTeamFaces ? state.teamProfiles[ownerTeam].dice[dieId] : def.faces;

    if (stagedRolls.length > 0) {
      const isTeamDie = TEAM_DICE_IDS && TEAM_DICE_IDS.includes(dieId);
      const sIdx = stagedRolls.findIndex(entry =>
        entry &&
        entry.dieId === dieId &&
        (!isTeamDie || entry.ownerTeam === undefined || entry.ownerTeam === null || ownerTeam === null || entry.ownerTeam === ownerTeam)
      );
      if (sIdx >= 0) {
        const [picked] = stagedRolls.splice(sIdx, 1);
        return { dieId, value: picked.value, cssClass: def.cssClass, name: def.name, ownerTeam };
      }
    }

    if (forcedRolls.length > 0) {
      const idxFound = forcedRolls.findIndex(entry => {
        if (entry && typeof entry === 'object') {
          return entry.dieId === dieId && faces.includes(entry.value);
        }
        return faces.includes(entry);
      });
      if (idxFound >= 0) {
        const [picked] = forcedRolls.splice(idxFound, 1);
        const value = picked && typeof picked === 'object' ? picked.value : picked;
        return { dieId, value, cssClass: def.cssClass, name: def.name, ownerTeam };
      }
    }
    const idx = Math.floor(Math.random() * faces.length);
    return { dieId, value: faces[idx], cssClass: def.cssClass, name: def.name, ownerTeam };
  }

  function createInitialState(config) {
    const homeProfile = getTeamById(config.homeTeamId || 'DEFAULT');
    const awayProfile = getTeamById(config.awayTeamId || 'DEFAULT');
    const defaultHomeName = homeProfile.id !== 'DEFAULT' ? homeProfile.name.toUpperCase() : 'HOME';
    const defaultAwayName = awayProfile.id !== 'DEFAULT' ? awayProfile.name.toUpperCase() : 'AWAY';

    return {
      mode: config.mode || '1p',
      difficulty: config.difficulty || 'medium',
      humanTeam: config.humanTeam || 'home',
      teamProfiles: {
        home: homeProfile,
        away: awayProfile,
      },
      teamNames: {
        home: (config.homeName || defaultHomeName).trim().slice(0, 14).toUpperCase(),
        away: (config.awayName || defaultAwayName).trim().slice(0, 14).toUpperCase(),
      },
      phase: 'COIN_TOSS',
      half: 1,
      scores: { home: 0, away: 0 },
      offenseTeam: 'home',
      kickingTeam: 'away',
      receivingTeam: 'home',
      ballPos: 30,
      firstDownLine: 40,
      down: 1,
      isGoalToGo: false,

      teams: {
        home: { deck: [], hand: [], discard: [], timeouts: 3 },
        away: { deck: [], hand: [], discard: [], timeouts: 3 },
      },

      selectedOffCard: null,
      selectedDefCard: null,
      pendingDicePool: [],
      lastRolls: [],
      lastRollSummary: null,

      // Sub-states
      optRules: {
        turnovers: !!(config.optRules && config.optRules.turnovers),
        breakawayTD: !!(config.optRules && config.optRules.breakawayTD),
        squibKick: !!(config.optRules && config.optRules.squibKick),
        advancedBrokenPlays: !!(config.optRules && config.optRules.advancedBrokenPlays),
        d20SpecialTeams: !!(config.optRules && config.optRules.d20SpecialTeams),
      },
      breakawayActive: false,
      breakawayAccumYards: 0,
      breakawayLastYards: 0,
      breakawayStreak: 0,
      pendingSubEvent: null,
      pendingNetYards: 0,
      pendingWasPass: false,
      pendingPenalty: null, // { againstTeam, deciderTeam, refVal, penStr, actualYds, isAutoFirst, rawNetYards, wasPass, isReturn }
      pendingReturnContext: null, // { kind: 'kickoff' | 'punt', recvTeam, startPos, retYards, useD20 }
      lastBurnedRunCard: null, // { team, card, fromHand }
      pendingTimeout: null, // { callerTeam, responderTeam, resumePhase, isPostPlayBurnStop }
      fakeKickKind: null, // 'punt' | 'fg'
      fakeKickOffChoice: null, // 'kick' | 'fake'
      fakeKickDefChoice: null, // 'kick' | 'fake'
      fakeKickBonusYds: 0,
      fakeNoDefenseDie: false,
      isTwoPointTry: false,
      isSafetyPunt: false,
      puntLandPos: 20,

      coinResult: null,
      coinWinner: null,
      firstHalfReceiver: 'home',
      callout: null,
      commentary: '¡Bienvenidos a 1st & Goal! Lanza la moneda para empezar.',
      log: [],
      pendingNextPhase: null,
      postPATKickTeam: null,
      privacyTargetTeam: null,
      privacyTargetRole: null,
      privacyResumePhase: null,

      stats: {
        home: { yards: 0, passYards: 0, runYards: 0, firstDowns: 0, turnovers: 0, tds: 0, fgs: 0, penalties: 0 },
        away: { yards: 0, passYards: 0, runYards: 0, firstDowns: 0, turnovers: 0, tds: 0, fgs: 0, penalties: 0 },
      },
      botMemory: window.BotAI.createMemory(),
      winner: null,
      endedReason: '',
    };
  }

  // ---- Helpers ----
  function oppOf(team) { return team === 'home' ? 'away' : 'home'; }
  function isBot(state, team) { return state.mode === '1p' && team !== state.humanTeam; }
  function yardsToGoal(state, team = state.offenseTeam) {
    return team === 'home' ? Math.max(0, 100 - state.ballPos) : Math.max(0, state.ballPos);
  }
  function moveBall(state, yards, team = state.offenseTeam) {
    return team === 'home' ? state.ballPos + yards : state.ballPos - yards;
  }
  function yardsToFirst(state) {
    const raw = state.offenseTeam === 'home'
      ? state.firstDownLine - state.ballPos
      : state.ballPos - state.firstDownLine;
    return Math.max(1, raw);
  }
  function cardsTotal(state, team) {
    return state.teams[team].deck.length + state.teams[team].hand.length;
  }
  function ownYardLine(team, yard) {
    return team === 'home' ? yard : 100 - yard;
  }
  function formatYardLine(pos, state) {
    const clamped = Math.max(0, Math.min(100, Math.round(pos)));
    if (clamped === 50) return 'YARDA 50';
    if (clamped < 50) return `${state.teamNames.home} ${clamped}`;
    return `${state.teamNames.away} ${100 - clamped}`;
  }
  function formatDownDistance(state) {
    if (state.phase === 'COIN_TOSS') return 'SORTEO';
    if (state.phase === 'KICKOFF_CHOICE' || state.phase === 'KICKOFF_RETURN_CHOICE') return 'KICKOFF';
    if (state.phase === 'FAKE_KICK_OFF' || state.phase === 'FAKE_KICK_DEF') {
      return state.fakeKickKind === 'fg' ? 'FAKE/FG' : 'FAKE/PUNT';
    }
    if (state.phase === 'PUNT_OPTION') return 'PUNT';
    if (state.phase === 'PUNT_RETURN_CHOICE') return 'PUNT RET.';
    if (state.phase === 'PAT_CHOICE') return 'PUNTO EXTRA';
    if (state.phase === 'HALFTIME') return 'DESCANSO';
    if (state.phase === 'OVERTIME') return 'PRÓRROGA';
    if (state.phase === 'GAME_OVER') return 'FINAL';
    const ordinals = { 1: '1ST', 2: '2ND', 3: '3RD', 4: '4TH' };
    const ord = ordinals[state.down] || `${state.down}TH`;
    if (state.isGoalToGo) return `${ord} & GOAL`;
    return `${ord} & ${yardsToFirst(state)}`;
  }

  function isCardPlayable(state, cardObj) {
    if (!cardObj || cardObj.side !== 'offense') return true;
    const play = OFFENSE_MAP[cardObj.playId];
    if (!play) return false;
    if (play.redZoneLimit && yardsToGoal(state) <= play.redZoneLimit) return false;
    return true;
  }

  function rollD20() {
    if (stagedRolls.length > 0) {
      const sIdx = stagedRolls.findIndex(entry => entry && entry.dieId === 'D20');
      if (sIdx >= 0) {
        const [picked] = stagedRolls.splice(sIdx, 1);
        return { dieId: 'D20', value: picked.value, cssClass: 'die-d20', name: 'Dado d20', ownerTeam: null };
      }
    }
    if (forcedRolls.length > 0) {
      const idxFound = forcedRolls.findIndex(entry => entry && typeof entry === 'object' && entry.dieId === 'D20' && entry.value >= 1 && entry.value <= 20);
      if (idxFound >= 0) {
        const [picked] = forcedRolls.splice(idxFound, 1);
        return { dieId: 'D20', value: picked.value, cssClass: 'die-d20', name: 'Dado d20', ownerTeam: null };
      }
    }
    const val = Math.floor(Math.random() * 20) + 1;
    return { dieId: 'D20', value: val, cssClass: 'die-d20', name: 'Dado d20', ownerTeam: null };
  }

  function computePenaltyYards(state, rawPenYds, moveTowardTeam) {
    const distGoal = yardsToGoal(state, moveTowardTeam);
    // Official rule (p.7): ONLY apply half-the-distance (rounded up, capped at 1-yd line)
    // if the penalty would move the ball INTO the endzone.
    if (rawPenYds >= distGoal) {
      return Math.max(0, Math.min(distGoal - 1, Math.ceil(distGoal / 2)));
    }
    return rawPenYds;
  }

  function canCallHailMary(state) {
    const t = state.teams[state.offenseTeam];
    return t.deck.length === 0 && t.hand.length >= 1 && t.hand.length <= 2 && yardsToGoal(state) <= 65;
  }

  function canCallQBSneak(state) {
    return !state.isTwoPointTry && !state.fakeNoDefenseDie && yardsToFirst(state) === 1;
  }

  function canCallQBKneel(state) {
    const t = state.teams[state.offenseTeam];
    return !state.isTwoPointTry && t.deck.length === 0 && t.hand.length >= 1;
  }

  function canKickFG(state) {
    // Official rule (p.9): no artificial distance cap; needs at least 1 down & 1 card remaining
    return !state.isTwoPointTry && cardsTotal(state, state.offenseTeam) >= 1;
  }

  function canDefenseStopRunBurn(state) {
    if (state.phase !== 'POST_SPECIAL_READY' || !state.lastBurnedRunCard) return false;
    const defTeam = oppOf(state.lastBurnedRunCard.team);
    return state.teams[defTeam].timeouts > 0;
  }

  function addLog(state, text, tag = 'info') {
    state.commentary = text;
    state.log.unshift({ text, tag, half: state.half, score: `${state.scores.home}-${state.scores.away}` });
    if (state.log.length > 40) state.log.pop();
  }

  function setCallout(state, text, sub = '', type = 'info') {
    state.callout = { text, sub, type, ts: Date.now() };
  }

  function drawCards(state, team, targetCount = 8) {
    const t = state.teams[team];
    while (t.hand.length < targetCount && t.deck.length > 0) {
      t.hand.push(t.deck.pop());
    }
  }

  function setupHalfDecks(state, offenseTeam) {
    const defTeam = oppOf(offenseTeam);
    state.offenseTeam = offenseTeam;
    state.teams[offenseTeam].deck = createDeck('offense');
    state.teams[offenseTeam].hand = [];
    state.teams[offenseTeam].discard = [];
    state.teams[offenseTeam].timeouts = 3;

    state.teams[defTeam].deck = createDeck('defense');
    state.teams[defTeam].hand = [];
    state.teams[defTeam].discard = [];
    state.teams[defTeam].timeouts = 3;

    drawCards(state, offenseTeam, 8);
    drawCards(state, defTeam, 8);
  }

  function swapPossessionDecks(state, newOffTeam) {
    const oldOff = state.offenseTeam;
    if (oldOff === newOffTeam) return;
    // Official rule (p.5 "CHANGING HANDS"): Each player shuffles their hand into the
    // remainder of their own deck, then passes that deck to the opponent. Discard piles stay.
    const oldOffDeck = shuffle(state.teams[oldOff].deck.concat(state.teams[oldOff].hand));
    const oldOffDiscard = state.teams[oldOff].discard;
    const oldDefDeck = shuffle(state.teams[newOffTeam].deck.concat(state.teams[newOffTeam].hand));
    const oldDefDiscard = state.teams[newOffTeam].discard;

    state.offenseTeam = newOffTeam;
    state.teams[newOffTeam].deck = oldOffDeck;
    state.teams[newOffTeam].discard = oldOffDiscard;
    state.teams[newOffTeam].hand = [];

    state.teams[oldOff].deck = oldDefDeck;
    state.teams[oldOff].discard = oldDefDiscard;
    state.teams[oldOff].hand = [];

    drawCards(state, newOffTeam, 8);
    drawCards(state, oldOff, 8);
  }

  function setFirstDown(state, ballPos, team = state.offenseTeam) {
    state.ballPos = Math.max(1, Math.min(99, ballPos));
    state.down = 1;
    const toGoal = yardsToGoal(state, team);
    if (toGoal <= 10) {
      state.isGoalToGo = true;
      state.firstDownLine = team === 'home' ? 100 : 0;
    } else {
      state.isGoalToGo = false;
      state.firstDownLine = team === 'home' ? state.ballPos + 10 : state.ballPos - 10;
    }
  }

  function burnClockCard(state, team) {
    const t = state.teams[team];
    if (t.deck.length > 0) {
      const card = t.deck.pop();
      t.discard.push(card);
      return { card, fromHand: false };
    }
    if (t.hand.length > 0) {
      const card = t.hand.pop();
      t.discard.push(card);
      return { card, fromHand: true };
    }
    return null;
  }

  function burnFromHandFirst(state, team) {
    // Official Field Goal rule (p.7): discard 1 card from hand first
    const t = state.teams[team];
    if (t.hand.length > 0) {
      const card = t.hand.pop();
      t.discard.push(card);
      return { card, fromHand: true };
    }
    if (t.deck.length > 0) {
      const card = t.deck.pop();
      t.discard.push(card);
      return { card, fromHand: false };
    }
    return null;
  }

  function discardPlayedCard(state, team, cardObj) {
    if (!cardObj) return;
    const t = state.teams[team];
    t.hand = t.hand.filter(c => c.uid !== cardObj.uid);
    t.discard.push(cardObj);
  }

  function returnPlayedCardToHand(state, team, cardObj) {
    if (!cardObj) return;
    const t = state.teams[team];
    if (!t.hand.some(c => c.uid === cardObj.uid)) t.hand.push(cardObj);
    t.discard = t.discard.filter(c => c.uid !== cardObj.uid);
  }

  function replenishHands(state) {
    drawCards(state, state.offenseTeam, 8);
    drawCards(state, oppOf(state.offenseTeam), 8);
  }

  function isHalfOver(state) {
    return cardsTotal(state, state.offenseTeam) === 0;
  }

  // Official Unplayable Hand rule (p.10): if all cards in Offense hand are Red Zone restricted,
  // discard 1-2 and redraw; repeat until playable or deck empty (ends half).
  function handleUnplayableHand(state) {
    const offTeam = state.offenseTeam;
    const t = state.teams[offTeam];
    let guard = 0;
    while (t.hand.length > 0 && t.hand.every(c => !isCardPlayable(state, c)) && guard++ < 12) {
      const dropCount = Math.min(2, t.hand.length);
      for (let i = 0; i < dropCount; i++) {
        t.discard.push(t.hand.pop());
      }
      if (t.deck.length === 0) {
        addLog(state, `Mano injugable por restricción de Red Zone y mazo vacío. Fin de la mitad.`, 'warn');
        endHalf(state);
        return false;
      }
      drawCards(state, offTeam, 8);
      addLog(state, `⚠️ Mano injugable en Red Zone: descarta ${dropCount} carta(s) restringida(s) y roba de nuevo.`, 'warn');
    }
    return true;
  }

  function routeToPhase(state, targetPhase, targetTeam, targetRole) {
    if (state.mode === '2p' && targetTeam) {
      state.phase = 'PASS_DEVICE';
      state.privacyTargetTeam = targetTeam;
      state.privacyTargetRole = targetRole;
      state.privacyResumePhase = targetPhase;
    } else {
      state.phase = targetPhase;
    }
  }

  function revealPassDevice(state) {
    if (state.phase !== 'PASS_DEVICE') return;
    state.phase = state.privacyResumePhase;
    state.privacyResumePhase = null;
  }

  // ---- Coin Toss & Kickoff ----
  function performCoinToss(state) {
    const winner = Math.random() < 0.5 ? 'home' : 'away';
    state.coinResult = winner === 'home' ? 'CARA' : 'CRUZ';
    state.coinWinner = winner;
    state.firstHalfReceiver = winner;
    state.receivingTeam = winner;
    state.kickingTeam = oppOf(winner);
    setupHalfDecks(state, winner);
    state.ballPos = ownYardLine(state.kickingTeam, 30);
    state.firstDownLine = state.ballPos;
    state.down = 1;
    state.isGoalToGo = false;
    state.phase = 'KICKOFF_CHOICE';
    addLog(state, `${state.teamNames[winner]} gana el sorteo (RFL Coin) y recibe el kickoff inicial.`, 'info');
    setCallout(state, `¡${state.teamNames[winner]}!`, 'Recibe el balón', 'info');
  }

  function startKickoff(state, kickingTeam) {
    state.kickingTeam = kickingTeam;
    state.receivingTeam = oppOf(kickingTeam);
    state.selectedOffCard = null;
    state.selectedDefCard = null;
    state.lastRolls = [];
    state.lastRollSummary = null;
    state.fakeNoDefenseDie = false;
    state.fakeKickBonusYds = 0;
    state.isSafetyPunt = false;
    state.ballPos = ownYardLine(kickingTeam, 30);
    state.down = 1;
    state.isGoalToGo = false;
    state.phase = 'KICKOFF_CHOICE';
    addLog(state, `${state.teamNames[kickingTeam]} se prepara para el Kickoff desde su yarda 30.`, 'info');
  }

  function chooseKickoffDeep(state) {
    state.ballPos = ownYardLine(state.receivingTeam, 20);
    state.phase = 'KICKOFF_RETURN_CHOICE';
    addLog(state, `Kickoff profundo hacia ${state.teamNames[state.receivingTeam]}. ¿Touchback o Retorno (R+I+M+A+P)?`, 'info');
  }

  // Official Onside Kick (p.8): R + Br + P + REF from kicking team's 30
  // Successful if sum >= 10 AND at least one 'T' on white dice!
  function resolveOnsideKick(state) {
    const r = rollDie('R', state.kickingTeam, state);
    const br = rollDie('Br', state.kickingTeam, state);
    const p = rollDie('P');
    const ref = rollDie('REF');
    const yards = r.value + br.value;
    state.lastRolls = [r, br, p, ref];

    const hasT = p.value === 'T' || ref.value === 'T';
    const recovered = yards >= 10 && hasT;
    if (recovered) {
      swapPossessionDecks(state, state.kickingTeam);
      const pos = moveBall(state, yards, state.kickingTeam);
      setFirstDown(state, pos, state.kickingTeam);
      state.lastRollSummary = { total: yards, label: '¡ONSIDE RECUPERADO!', breakdown: `${r.value} + ${br.value} = ${yards} yds + T` };
      setCallout(state, '¡ONSIDE RECUPERADO!', `${state.teamNames[state.kickingTeam]} retiene el balón`, 'turnover');
      addLog(state, `¡Milagro! ${state.teamNames[state.kickingTeam]} recupera el onside kick en ${formatYardLine(state.ballPos, state)}.`, 'turnover');
    } else {
      swapPossessionDecks(state, state.receivingTeam);
      // Official rule (p.8): Ball advances exact rolled yards (no forced min 10)
      const pos = moveBall(state, yards, state.kickingTeam);
      setFirstDown(state, pos, state.receivingTeam);
      state.lastRollSummary = { total: yards, label: 'ONSIDE FALLIDO', breakdown: `${r.value} + ${br.value} = ${yards} yds (necesitaba ≥10 y T)` };
      setCallout(state, 'ONSIDE FALLIDO', `${state.teamNames[state.receivingTeam]} recibe`, 'info');
      addLog(state, `Onside kick fallido (${yards} yds, T=${hasT ? 'Sí' : 'No'}). ${state.teamNames[state.receivingTeam]} toma posesión en ${formatYardLine(state.ballPos, state)}.`, 'info');
    }
    state.phase = 'POST_SPECIAL_READY';
    state.pendingNextPhase = 'NEXT_PLAY';
  }

  // Optional Rule: Squib Kick (p.11) — From kicking team's 30: R + Iv + Y + Bl + G, no return
  function resolveSquibKick(state) {
    const kTeam = state.kickingTeam;
    const recv = state.receivingTeam;
    const r = rollDie('R', kTeam, state);
    const iv = rollDie('Iv', kTeam, state);
    const y = rollDie('Y', kTeam, state);
    const bl = rollDie('Bl', kTeam, state);
    const g = rollDie('G', kTeam, state);
    const yards = r.value + iv.value + y.value + bl.value + g.value;
    state.lastRolls = [r, iv, y, bl, g];

    const landPos = moveBall(state, yards, kTeam);
    const inOppEndzone = kTeam === 'home' ? landPos >= 100 : landPos <= 0;
    swapPossessionDecks(state, recv);
    if (inOppEndzone) {
      setFirstDown(state, ownYardLine(recv, 20), recv);
      state.lastRollSummary = { total: yards, label: 'SQUIB TOUCHBACK', breakdown: `${r.value}+${iv.value}+${y.value}+${bl.value}+${g.value} = ${yards} yds → TB (Y20)` };
      setCallout(state, 'TOUCHBACK', 'Squib en endzone', 'info');
      addLog(state, `Squib kick de ${yards} yds llega a la endzone. Touchback en yarda 20.`, 'info');
    } else {
      setFirstDown(state, landPos, recv);
      state.lastRollSummary = { total: yards, label: `SQUIB KICK (${yards} YDS)`, breakdown: `${r.value}+${iv.value}+${y.value}+${bl.value}+${g.value} — Sin retorno` };
      setCallout(state, `SQUIB ${yards} YDS`, formatYardLine(state.ballPos, state), 'info');
      addLog(state, `Squib kick de ${yards} yds (sin retorno). ${state.teamNames[recv]} inicia en ${formatYardLine(state.ballPos, state)}.`, 'info');
    }
    state.phase = 'POST_SPECIAL_READY';
    state.pendingNextPhase = 'NEXT_PLAY';
  }

  function resolveKickoffTouchback(state) {
    swapPossessionDecks(state, state.receivingTeam);
    setFirstDown(state, ownYardLine(state.receivingTeam, 20), state.receivingTeam);
    state.lastRolls = [];
    state.lastRollSummary = { total: 20, label: 'TOUCHBACK', breakdown: 'Inicio seguro en la yarda 20' };
    setCallout(state, 'TOUCHBACK', 'Balón en yarda 20', 'info');
    addLog(state, `Touchback. ${state.teamNames[state.receivingTeam]} inicia en su yarda 20.`, 'info');
    state.phase = 'POST_SPECIAL_READY';
    state.pendingNextPhase = 'NEXT_PLAY';
  }

  function finishReturnPlacement(state, kind, recv, retYards, baseBreakdown, startPosOverride = null) {
    const startPos = startPosOverride !== null ? startPosOverride : ownYardLine(recv, 0);
    const pos = kind === 'kickoff'
      ? ownYardLine(recv, retYards)
      : moveBall({ ...state, ballPos: startPos }, retYards, recv);

    const scoredTD = kind === 'kickoff'
      ? retYards >= 100
      : yardsToGoal({ ...state, ballPos: pos }, recv) <= 0;

    if (scoredTD) {
      state.ballPos = recv === 'home' ? 100 : 0;
      state.scores[recv] += 6;
      state.stats[recv].tds += 1;
      state.lastRollSummary = { total: retYards, label: kind === 'kickoff' ? '¡KICKOFF RETURN TD!' : '¡PUNT RETURN TD!', breakdown: baseBreakdown };
      setCallout(state, '¡TOUCHDOWN!', kind === 'kickoff' ? 'Retorno de Kickoff' : 'Retorno de Punt', 'td');
      addLog(state, `¡INCREÍBLE! ¡Touchdown en retorno de ${kind === 'kickoff' ? 'kickoff' : 'punt'} para ${state.teamNames[recv]}! (+6 pts)`, 'td');
      if (state.half >= 3) {
        finishGame(state, recv, '¡Touchdown de oro en la prórroga!');
        return;
      }
      state.phase = 'PAT_CHOICE';
      return;
    }

    setFirstDown(state, pos, recv);
    state.lastRollSummary = {
      total: retYards,
      label: `RETORNO +${retYards} YDS`,
      breakdown: `${baseBreakdown} → ${formatYardLine(state.ballPos, state)}`,
    };
    setCallout(state, `+${retYards} YDS`, formatYardLine(state.ballPos, state), 'info');
    addLog(state, `${state.teamNames[recv]} retorna el ${kind} hasta ${formatYardLine(state.ballPos, state)}.`, 'info');
    state.phase = 'POST_SPECIAL_READY';
    state.pendingNextPhase = 'NEXT_PLAY';
  }

  // Official Kickoff Return (p.7 + p.16 d20 option): Red + Ivory + Brown + Blue + Play from goal line!
  // Handles X (TB 20), chained Breakaway (all 5 dice), T (interactive REF), FLAG (interactive REF+PEN).
  function resolveKickoffReturn(state) {
    const recv = state.receivingTeam;
    swapPossessionDecks(state, recv);
    state.pendingReturnContext = null;
    state.breakawayStreak = 0;

    // Optional Rule p.16: 1d20 Kickoff Return table
    if (state.optRules.d20SpecialTeams) {
      const d1 = rollD20();
      state.lastRolls = [d1];
      if (d1.value === 20) {
        const d2 = rollD20();
        state.lastRolls.push(d2);
        if (d2.value === 20) {
          finishReturnPlacement(state, 'kickoff', recv, 100, 'd20: ¡20 + 20 = TOUCHDOWN!');
          return;
        }
        const totalYds = 10 + 20 + d2.value;
        finishReturnPlacement(state, 'kickoff', recv, totalYds, `d20: 20 + ${d2.value} desde yarda 10 = ${totalYds} yds`);
        return;
      }
      const totalYds = 10 + d1.value;
      finishReturnPlacement(state, 'kickoff', recv, totalYds, `d20: ${d1.value} desde yarda 10 = Y${totalYds}`);
      return;
    }

    const r = rollDie('R', recv, state);
    const iv = rollDie('Iv', recv, state);
    const br = rollDie('Br', recv, state);
    const bl = rollDie('Bl', recv, state);
    const p = rollDie('P');
    state.lastRolls = [r, iv, br, bl, p];

    if (p.value === 'X') {
      setFirstDown(state, ownYardLine(recv, 20), recv);
      state.lastRollSummary = { total: 20, label: 'TOUCHBACK (X)', breakdown: 'X en Dado de Jugada → inicio en yarda 20' };
      setCallout(state, 'TOUCHBACK (X)', 'Balón en yarda 20', 'info');
      addLog(state, `X en el retorno de kickoff: Touchback automático en la yarda 20.`, 'info');
      state.phase = 'POST_SPECIAL_READY';
      state.pendingNextPhase = 'NEXT_PLAY';
      return;
    }

    let retYards = r.value + iv.value + br.value + bl.value;
    let breakdown = `${r.value}+${iv.value}+${br.value}+${bl.value}`;

    if (p.value === 'BREAKAWAY') {
      let streak = 1;
      while (streak < 12) {
        if (state.optRules.breakawayTD && streak >= 3) {
          finishReturnPlacement(state, 'kickoff', recv, 100, `${breakdown} · ⚡×3 BREAKAWAY TD!`);
          return;
        }
        const b1 = rollDie('R', recv, state);
        const b2 = rollDie('Iv', recv, state);
        const b3 = rollDie('Br', recv, state);
        const b4 = rollDie('Bl', recv, state);
        const bp = rollDie('P');
        const bonus = b1.value + b2.value + b3.value + b4.value;
        retYards += bonus;
        state.lastRolls.push(b1, b2, b3, b4, bp);
        breakdown += ` + ⚡(${bonus})`;
        if (retYards >= 100 || bp.value !== 'BREAKAWAY') break;
        streak += 1;
      }
      finishReturnPlacement(state, 'kickoff', recv, retYards, breakdown);
      return;
    }

    if (p.value === 'T') {
      state.pendingReturnContext = { kind: 'kickoff', recvTeam: recv, startPos: ownYardLine(recv, 0), retYards, breakdown };
      state.pendingNetYards = retYards;
      state.pendingWasPass = false;
      state.pendingSubEvent = 'RETURN_TURNOVER';
      state.lastRollSummary = { total: retYards, label: '⚠️ ¡POSIBLE TURNOVER EN RETORNO!', breakdown: `${breakdown} — Lanza Árbitro (¿T?)` };
      setCallout(state, '¡POSIBLE PÉRDIDA!', 'Lanza Árbitro', 'warn');
      addLog(state, `Riesgo de fumble en el retorno de kickoff (${retYards} yds). Lanza el Árbitro.`, 'warn');
      state.phase = 'CHALLENGE_ROLL';
      return;
    }

    if (p.value === 'FLAG') {
      state.pendingReturnContext = { kind: 'kickoff', recvTeam: recv, startPos: ownYardLine(recv, 0), retYards, breakdown };
      state.pendingNetYards = retYards;
      state.pendingWasPass = false;
      state.pendingSubEvent = 'RETURN_PENALTY';
      state.lastRollSummary = { total: retYards, label: '🚩 ¡POSIBLE FALTA EN RETORNO!', breakdown: `${breakdown} — Lanza Árbitro y Penalización` };
      setCallout(state, '🚩 ¡PAÑUELO!', 'Lanza Árbitro', 'penalty');
      addLog(state, `Pañuelo en el retorno de kickoff. Lanza Árbitro y Penalización.`, 'penalty');
      state.phase = 'PENALTY_ROLL';
      return;
    }

    finishReturnPlacement(state, 'kickoff', recv, retYards, breakdown);
  }

  // ---- Start Next Regular Play ----
  function beginNextPlay(state) {
    state.selectedOffCard = null;
    state.selectedDefCard = null;
    state.pendingDicePool = [];
    state.breakawayActive = false;
    state.breakawayAccumYards = 0;
    state.breakawayLastYards = 0;
    state.breakawayStreak = 0;
    state.pendingSubEvent = null;
    state.pendingPenalty = null;
    state.pendingReturnContext = null;
    state.lastBurnedRunCard = null;
    state.fakeNoDefenseDie = false;
    state.fakeKickBonusYds = 0;

    if (isHalfOver(state)) {
      endHalf(state);
      return;
    }

    replenishHands(state);

    if (state.down === 4) {
      state.phase = 'FOURTH_DOWN_CHOICE';
      addLog(state, `4º Down (${formatDownDistance(state)}) en ${formatYardLine(state.ballPos, state)}. Elige: Jugar, Punt o Field Goal.`, 'info');
      return;
    }

    if (!handleUnplayableHand(state)) return;
    routeToPhase(state, 'PLAY_SELECT_OFF', state.offenseTeam, 'ATAQUE');
    addLog(state, `${formatDownDistance(state)} en ${formatYardLine(state.ballPos, state)}. ${state.teamNames[state.offenseTeam]} elige jugada.`, 'info');
  }

  // ---- Fake / Kick Mechanic (Official p.11) ----
  function initiateKick(state, kind) {
    // kind: 'punt' | 'fg'
    state.fakeKickKind = kind;
    state.fakeKickOffChoice = null;
    state.fakeKickDefChoice = null;
    state.fakeKickBonusYds = 0;
    state.fakeNoDefenseDie = false;
    routeToPhase(state, 'FAKE_KICK_OFF', state.offenseTeam, kind === 'fg' ? 'KICK / FAKE FG' : 'KICK / FAKE PUNT');
    addLog(state, `Carta Fake/Kick: ${state.teamNames[state.offenseTeam]} elige en secreto entre patear o intentar finta.`, 'info');
  }

  function submitFakeKickOff(state, choice) {
    state.fakeKickOffChoice = choice;
    routeToPhase(state, 'FAKE_KICK_DEF', oppOf(state.offenseTeam), 'DEFENSA KICK/FAKE');
  }

  function submitFakeKickDef(state, choice) {
    state.fakeKickDefChoice = choice;
    const o = state.fakeKickOffChoice;
    const d = choice;

    if (o === 'kick' && d === 'kick') {
      state.fakeKickBonusYds = 0;
      addLog(state, `Ambos eligieron KICK → ${state.fakeKickKind === 'fg' ? 'Field Goal' : 'Punt'} normal.`, 'info');
      proceedAfterFakeKick(state);
    } else if (o === 'kick' && d === 'fake') {
      state.fakeKickBonusYds = 5;
      addLog(state, `La defensa esperó FAKE y fue KICK → ¡+5 yardas extra para la patada!`, 'firstdown');
      setCallout(state, '+5 YARDAS', 'Defensa esperaba Fake', 'firstdown');
      proceedAfterFakeKick(state);
    } else if (o === 'fake' && d === 'kick') {
      // Official p.11: Fake succeeds! Run normal play WITHOUT black defense die!
      state.fakeNoDefenseDie = true;
      state.lastRolls = [];
      state.lastRollSummary = { total: 0, label: '¡FINTA EXITOSA!', breakdown: 'Se juega una carta normal SIN dado negro (D)' };
      setCallout(state, '¡FAKE EXITOSO!', '¡Sin dado negro D!', 'breakaway');
      addLog(state, `¡FINTA EXITOSA! La defensa se la tragó. Jugada normal SIN dado negro (D).`, 'breakaway');
      if (!handleUnplayableHand(state)) return;
      routeToPhase(state, 'PLAY_SELECT_OFF', state.offenseTeam, 'ATAQUE (FAKE)');
    } else {
      // FAKE vs FAKE -> turnover at spot!
      const newTeam = oppOf(state.offenseTeam);
      state.stats[state.offenseTeam].turnovers += 1;
      swapPossessionDecks(state, newTeam);
      setFirstDown(state, state.ballPos, newTeam);
      state.lastRolls = [];
      state.lastRollSummary = { total: 0, label: '¡FINTA CAZADA!', breakdown: 'Fake vs Fake — Pérdida de balón en el sitio' };
      setCallout(state, '¡FAKE CAZADO!', `Turnover → ${state.teamNames[newTeam]}`, 'turnover');
      addLog(state, `¡Finta cazada (Fake vs Fake)! ${state.teamNames[newTeam]} recupera el balón en ${formatYardLine(state.ballPos, state)}.`, 'turnover');
      state.phase = 'POST_SPECIAL_READY';
      state.pendingNextPhase = isHalfOver(state) ? 'END_HALF' : 'NEXT_PLAY';
    }
  }

  function proceedAfterFakeKick(state) {
    if (state.fakeKickKind === 'fg') {
      resolveFieldGoal(state);
    } else {
      state.phase = 'PUNT_OPTION';
      addLog(state, `Punt: elige Opción A (5 dados seguros) u Opción B (cambia Marfil por Dado P).`, 'info');
    }
  }

  function chooseFourthDown(state, action) {
    if (action === 'go') {
      if (!handleUnplayableHand(state)) return;
      routeToPhase(state, 'PLAY_SELECT_OFF', state.offenseTeam, 'ATAQUE');
      addLog(state, `¡${state.teamNames[state.offenseTeam]} se la juega en 4º down!`, 'info');
    } else if (action === 'punt') {
      initiateKick(state, 'punt');
    } else if (action === 'fg') {
      initiateKick(state, 'fg');
    }
  }

  // ---- Official Punt Options A & B (p.8) + Optional d20 Punt (p.16) ----
  function resolvePunt(state, option, replaceDieId = 'Iv') {
    const kickTeam = state.offenseTeam;
    const recv = oppOf(kickTeam);
    let dist = 0;
    let noReturn = false;

    // Optional Rule p.16: 1d20 Punt table
    if (state.optRules.d20SpecialTeams) {
      const d = rollD20();
      state.lastRolls = [d];
      dist = 35 + d.value + state.fakeKickBonusYds;
      noReturn = d.value <= 10;
    } else {
      const usePlayDie = option === 'B';
      const puntDiceIds = ['Iv', 'Br', 'Y', 'Bl', 'G'];
      const keptIds = usePlayDie
        ? puntDiceIds.filter(id => id !== (puntDiceIds.includes(replaceDieId) ? replaceDieId : 'Iv'))
        : puntDiceIds;
      const rolledPunt = keptIds.map(id => rollDie(id, kickTeam, state));
      const p = usePlayDie ? rollDie('P') : null;
      dist = rolledPunt.reduce((sum, r) => sum + r.value, 0) + state.fakeKickBonusYds;
      state.lastRolls = p ? rolledPunt.concat([p]) : rolledPunt;

      if (p) {
        if (p.value === 'X') {
          state.isSafetyPunt = false;
          swapPossessionDecks(state, recv);
          setFirstDown(state, state.ballPos, recv);
          state.lastRollSummary = { total: 0, label: '¡PUNT BLOQUEADO!', breakdown: 'X en Dado P — El rival toma el balón' };
          setCallout(state, '¡PUNT BLOQUEADO!', formatYardLine(state.ballPos, state), 'turnover');
          addLog(state, `¡Punt bloqueado (X)! ${state.teamNames[recv]} toma el balón en ${formatYardLine(state.ballPos, state)}.`, 'turnover');
          state.phase = 'POST_SPECIAL_READY';
          state.pendingNextPhase = 'NEXT_PLAY';
          return;
        }
        if (p.value === 'BREAKAWAY') {
          const extraR = rollDie('R', kickTeam, state);
          dist += extraR.value;
          state.lastRolls.push(extraR);
        } else if (p.value === 'T') {
          const ref = rollDie('REF');
          state.lastRolls.push(ref);
          if (ref.value === 'T') {
            const spot = Math.max(1, Math.min(99, moveBall(state, dist, kickTeam)));
            setFirstDown(state, spot, kickTeam);
            state.isSafetyPunt = false;
            state.lastRollSummary = { total: dist, label: '¡RECUPERA EL PATEADOR!', breakdown: `T + REF T — ${state.teamNames[kickTeam]} mantiene posesión` };
            setCallout(state, '¡FUMBLE EN PUNT!', `Retiene ${state.teamNames[kickTeam]}`, 'turnover');
            addLog(state, `¡Sorpresa! ${state.teamNames[kickTeam]} recupera el punt en ${formatYardLine(state.ballPos, state)}.`, 'turnover');
            state.phase = 'POST_SPECIAL_READY';
            state.pendingNextPhase = 'NEXT_PLAY';
            return;
          }
        } else if (p.value === 'FLAG') {
          const ref = rollDie('REF');
          const pen = rollDie('PEN');
          state.lastRolls.push(ref, pen);
          if (ref.value === 'O' || ref.value === 'D') {
            const penYds = parseInt(pen.value, 10);
            const dir = ref.value === 'D' ? kickTeam : recv;
            const actual = computePenaltyYards(state, penYds, dir);
            state.ballPos = Math.max(1, Math.min(99, moveBall(state, actual, dir)));
            const crossedFirst = ref.value === 'D' && !state.isGoalToGo && (
              kickTeam === 'home' ? state.ballPos >= state.firstDownLine : state.ballPos <= state.firstDownLine
            );
            if (ref.value === 'D' && (pen.value === '5A' || crossedFirst)) {
              setFirstDown(state, state.ballPos, kickTeam);
              state.phase = 'POST_SPECIAL_READY';
              state.pendingNextPhase = 'NEXT_PLAY';
            } else {
              state.phase = 'PUNT_OPTION';
            }
            state.lastRollSummary = {
              total: actual,
              label: `🚩 FALTA ${ref.value} (${pen.value})`,
              breakdown: ref.value === 'D' && (pen.value === '5A' || crossedFirst)
                ? `¡1st Down para ${state.teamNames[kickTeam]} en ${formatYardLine(state.ballPos, state)}!`
                : `Se repite el punt desde ${formatYardLine(state.ballPos, state)}`,
            };
            setCallout(state, '¡PENALIZACIÓN!', `${ref.value} · ${actual} yds`, 'penalty');
            addLog(state, `Penalización en el punt (${ref.value} ${pen.value}). Nuevo punto: ${formatYardLine(state.ballPos, state)}.`, 'penalty');
            return;
          }
        } else if (p.value === 'HAIL' || p.value === 'MARY') {
          noReturn = true;
        }
      }
    }

    state.isSafetyPunt = false;
    const landPos = moveBall(state, dist, kickTeam);
    const recvDistToOwnGoal = kickTeam === 'home' ? 100 - landPos : landPos;

    if (recvDistToOwnGoal <= 0) {
      swapPossessionDecks(state, recv);
      setFirstDown(state, ownYardLine(recv, 20), recv);
      state.lastRollSummary = { total: dist, label: 'PUNT TOUCHBACK', breakdown: `Despeje de ${dist} yds → Touchback (Y20)` };
      setCallout(state, 'TOUCHBACK', 'Punt en la endzone', 'info');
      addLog(state, `Punt de ${dist} yds hasta la zona de anotación. Touchback en yarda 20.`, 'info');
      state.phase = 'POST_SPECIAL_READY';
      state.pendingNextPhase = 'NEXT_PLAY';
      return;
    }

    if (noReturn) {
      swapPossessionDecks(state, recv);
      setFirstDown(state, landPos, recv);
      const reasonTxt = state.optRules.d20SpecialTeams ? 'd20 ≤ 10: Fair Catch automático' : 'Hail/Mary: sin retorno permitido';
      state.lastRollSummary = { total: dist, label: `PUNT SIN RETORNO (${dist} YDS)`, breakdown: reasonTxt };
      setCallout(state, 'SIN RETORNO', formatYardLine(landPos, state), 'info');
      addLog(state, `Punt sin retorno (${dist} yds) en ${formatYardLine(landPos, state)}.`, 'info');
      state.phase = 'POST_SPECIAL_READY';
      state.pendingNextPhase = 'NEXT_PLAY';
      return;
    }

    state.puntLandPos = landPos;
    state.receivingTeam = recv;
    state.lastRollSummary = { total: dist, label: `PUNT DE ${dist} YDS`, breakdown: `Hasta ${formatYardLine(landPos, state)}${state.fakeKickBonusYds ? ' (+5 fake)' : ''}` };
    setCallout(state, `PUNT ${dist} YDS`, formatYardLine(landPos, state), 'info');
    addLog(state, `Despeje de ${dist} yardas hasta ${formatYardLine(landPos, state)}. ¿Fair Catch o Retorno?`, 'info');
    state.phase = 'PUNT_RETURN_CHOICE';
  }

  function resolvePuntReturn(state, doReturn) {
    const recv = state.receivingTeam;
    swapPossessionDecks(state, recv);
    state.pendingReturnContext = null;
    state.breakawayStreak = 0;

    if (!doReturn) {
      setFirstDown(state, state.puntLandPos, recv);
      state.lastRollSummary = { total: 0, label: 'FAIR CATCH', breakdown: `Inicio en ${formatYardLine(state.ballPos, state)}` };
      setCallout(state, 'FAIR CATCH', formatYardLine(state.ballPos, state), 'info');
      addLog(state, `Fair Catch. ${state.teamNames[recv]} inicia en ${formatYardLine(state.ballPos, state)}.`, 'info');
      state.phase = 'POST_SPECIAL_READY';
      state.pendingNextPhase = 'NEXT_PLAY';
      return;
    }

    const useD20 = state.optRules.d20SpecialTeams;
    const rollBase = () => (useD20 ? rollD20() : rollDie('G', recv, state));
    const first = rollBase();
    const p = rollDie('P');
    state.lastRolls = [first, p];

    if (p.value === 'X') {
      finishReturnPlacement(state, 'punt', recv, 0, `${useD20 ? 'd20' : 'V'}: ${first.value} · X = 0 yds`, state.puntLandPos);
      return;
    }

    let retYards = first.value;
    let breakdown = `${useD20 ? 'd20' : 'V'}: ${first.value}`;

    if (p.value === 'BREAKAWAY') {
      let streak = 1;
      while (streak < 12) {
        if (state.optRules.breakawayTD && streak >= 3) {
          finishReturnPlacement(state, 'punt', recv, 100, `${breakdown} · ⚡×3 BREAKAWAY TD!`, state.puntLandPos);
          return;
        }
        const bDie = rollBase();
        const bp = rollDie('P');
        retYards += bDie.value;
        state.lastRolls.push(bDie, bp);
        breakdown += ` + ⚡(${bDie.value})`;
        const testPos = moveBall({ ...state, ballPos: state.puntLandPos }, retYards, recv);
        if (yardsToGoal({ ...state, ballPos: testPos }, recv) <= 0 || bp.value !== 'BREAKAWAY') break;
        streak += 1;
      }
      finishReturnPlacement(state, 'punt', recv, retYards, breakdown, state.puntLandPos);
      return;
    }

    if (p.value === 'T') {
      state.pendingReturnContext = { kind: 'punt', recvTeam: recv, startPos: state.puntLandPos, retYards, breakdown };
      state.pendingNetYards = retYards;
      state.pendingWasPass = false;
      state.pendingSubEvent = 'RETURN_TURNOVER';
      state.lastRollSummary = { total: retYards, label: '⚠️ ¡POSIBLE MUFFED PUNT!', breakdown: `${breakdown} — Lanza Árbitro (¿T?)` };
      setCallout(state, '¡POSIBLE FUMBLE!', 'Lanza Árbitro', 'warn');
      addLog(state, `Riesgo de fumble en el retorno de punt. Lanza el Árbitro.`, 'warn');
      state.phase = 'CHALLENGE_ROLL';
      return;
    }

    if (p.value === 'FLAG') {
      state.pendingReturnContext = { kind: 'punt', recvTeam: recv, startPos: state.puntLandPos, retYards, breakdown };
      state.pendingNetYards = retYards;
      state.pendingWasPass = false;
      state.pendingSubEvent = 'RETURN_PENALTY';
      state.lastRollSummary = { total: retYards, label: '🚩 ¡POSIBLE FALTA EN PUNT RET.!', breakdown: `${breakdown} — Lanza Árbitro y Penalización` };
      setCallout(state, '🚩 ¡PAÑUELO!', 'Lanza Árbitro', 'penalty');
      addLog(state, `Pañuelo en el retorno de punt. Lanza Árbitro y Penalización.`, 'penalty');
      state.phase = 'PENALTY_ROLL';
      return;
    }

    finishReturnPlacement(state, 'punt', recv, retYards, breakdown, state.puntLandPos);
  }

  // ---- Official Field Goal (p.7): discard 1 card from HAND, block P+REF (double X), kick Iv+Br+Y+G ----
  function resolveFieldGoal(state) {
    const needed = yardsToGoal(state);
    const scorer = state.offenseTeam;

    // Official rule (p.7): Offense must discard one card FROM THEIR HAND
    burnFromHandFirst(state, scorer);

    // Defense attempts block with Play + Referee (blocked ONLY on double X!)
    const blkP = rollDie('P');
    const blkR = rollDie('REF');
    if (blkP.value === 'X' && blkR.value === 'X') {
      state.lastRolls = [blkP, blkR];
      const newTeam = oppOf(scorer);
      swapPossessionDecks(state, newTeam);
      setFirstDown(state, state.ballPos, newTeam);
      state.lastRollSummary = { total: 0, label: '¡FIELD GOAL BLOQUEADO!', breakdown: 'Defensa sacó doble X en P+REF' };
      setCallout(state, '¡BLOQUEADO!', 'Doble X defensivo', 'turnover');
      addLog(state, `¡BLOQUEADO! La defensa sacó doble X. ${state.teamNames[newTeam]} toma el balón en ${formatYardLine(state.ballPos, state)}.`, 'turnover');
      state.phase = 'POST_SPECIAL_READY';
      state.pendingNextPhase = isHalfOver(state) ? 'END_HALF' : 'NEXT_PLAY';
      return;
    }

    const iv = rollDie('Iv', scorer, state);
    const br = rollDie('Br', scorer, state);
    const y = rollDie('Y', scorer, state);
    const g = rollDie('G', scorer, state);
    const total = iv.value + br.value + y.value + g.value + state.fakeKickBonusYds;
    state.lastRolls = [blkP, blkR, iv, br, y, g];

    if (total >= needed) {
      state.scores[scorer] += 3;
      state.stats[scorer].fgs += 1;
      state.lastRollSummary = {
        total,
        label: '¡FIELD GOAL VÁLIDO! (+3)',
        breakdown: `${iv.value}+${br.value}+${y.value}+${g.value}${state.fakeKickBonusYds ? '+5' : ''} = ${total} ≥ ${needed} yds`,
      };
      setCallout(state, '¡IT\'S GOOD!', `Field Goal +3 pts (${needed + 10} yds)`, 'fg');
      addLog(state, `¡FIELD GOAL DE ${needed + 10} YARDAS! ${state.teamNames[scorer]} suma 3 puntos.`, 'fg');
      if (state.half >= 3) {
        finishGame(state, scorer, '¡Victoria en prórroga con un Field Goal!');
        return;
      }
      state.postPATKickTeam = scorer;
      state.phase = 'POST_SPECIAL_READY';
      state.pendingNextPhase = isHalfOver(state) ? 'END_HALF' : 'KICKOFF';
    } else {
      const newTeam = oppOf(scorer);
      swapPossessionDecks(state, newTeam);
      setFirstDown(state, state.ballPos, newTeam);
      state.lastRollSummary = {
        total,
        label: 'FIELD GOAL FALLADO',
        breakdown: `${iv.value}+${br.value}+${y.value}+${g.value}${state.fakeKickBonusYds ? '+5' : ''} = ${total} < ${needed} yds`,
      };
      setCallout(state, '¡NO GOOD!', `Corto (${total}/${needed})`, 'turnover');
      addLog(state, `Field Goal fallado (${total} < ${needed} yds). ${state.teamNames[newTeam]} toma posesión en el sitio.`, 'turnover');
      state.phase = 'POST_SPECIAL_READY';
      state.pendingNextPhase = isHalfOver(state) ? 'END_HALF' : 'NEXT_PLAY';
    }
  }

  // ---- PAT (Extra Point +1 or 2-Point Conversion +2) ----
  function resolveExtraPoint(state) {
    const p = rollDie('P');
    const ref = rollDie('REF');
    state.lastRolls = [p, ref];
    const blocked = p.value === 'X' && ref.value === 'X';
    const scorer = state.offenseTeam;

    if (!blocked) {
      state.scores[scorer] += 1;
      state.lastRollSummary = { total: 1, label: '¡PUNTO EXTRA VÁLIDO! (+1)', breakdown: `Play: ${p.value} / Ref: ${ref.value}` };
      setCallout(state, '¡+1 PUNTO!', 'Punto extra bueno', 'fg');
      addLog(state, `¡Punto extra válido para ${state.teamNames[scorer]}!`, 'fg');
    } else {
      state.lastRollSummary = { total: 0, label: 'PUNTO EXTRA BLOQUEADO', breakdown: 'Doble X en Play y Referee' };
      setCallout(state, '¡BLOQUEADO!', 'Doble X', 'turnover');
      addLog(state, `¡Punto extra bloqueado (doble X)!`, 'turnover');
    }

    if (state.half >= 3) {
      finishGame(state, scorer, '¡Touchdown de oro en la prórroga!');
      return;
    }

    state.postPATKickTeam = scorer;
    state.phase = 'POST_SPECIAL_READY';
    state.pendingNextPhase = isHalfOver(state) ? 'END_HALF' : 'KICKOFF';
  }

  function startTwoPointConversion(state) {
    const scorer = state.offenseTeam;
    if (state.half >= 3) {
      finishGame(state, scorer, '¡Touchdown de oro en la prórroga!');
      return;
    }
    state.ballPos = ownYardLine(oppOf(scorer), 2);
    state.firstDownLine = scorer === 'home' ? 100 : 0;
    state.down = 1;
    state.isGoalToGo = true;
    state.isTwoPointTry = true;
    state.postPATKickTeam = scorer;
    replenishHands(state);
    if (!handleUnplayableHand(state)) return;
    routeToPhase(state, 'PLAY_SELECT_OFF', scorer, 'ATAQUE (2 PTS)');
    addLog(state, `¡Conversión de 2 puntos desde la yarda 2! ${state.teamNames[scorer]} elige jugada.`, 'info');
  }

  // ---- Official QB Sneak (p.11) ----
  function resolveQBSneak(state) {
    const p = rollDie('P');
    state.lastRolls = [p];
    if (p.value === 'HAIL' || p.value === 'MARY' || p.value === 'BREAKAWAY') {
      state.lastRollSummary = { total: 1, label: '¡QB SNEAK EXITOSO! (+1)', breakdown: `Play: ${p.value} — +1 yd y 1st Down` };
      finalizePlayYards(state, 1, false, false);
    } else if (p.value === 'X' || p.value === 'T') {
      state.lastRollSummary = { total: 0, label: 'QB SNEAK FRENADO', breakdown: `Play: ${p.value} — 0 yardas, pierde 1 down` };
      setCallout(state, 'FRENADO', 'QB Sneak sin ganancia', 'loss');
      finalizePlayYards(state, 0, false, false);
    } else {
      // FLAG -> roll REF & PEN
      const ref = rollDie('REF');
      const pen = rollDie('PEN');
      state.lastRolls.push(ref, pen);
      if (ref.value === 'O' || ref.value === 'D') {
        const moveDir = ref.value === 'D' ? state.offenseTeam : oppOf(state.offenseTeam);
        const rawPen = parseInt(pen.value, 10);
        const actual = computePenaltyYards(state, rawPen, moveDir);
        state.ballPos = Math.max(1, Math.min(99, moveBall(state, actual, moveDir)));
        if (pen.value === '5A' && ref.value === 'D') setFirstDown(state, state.ballPos, state.offenseTeam);
        state.lastRollSummary = { total: ref.value === 'D' ? actual : -actual, label: `🚩 FALTA EN SNEAK (${ref.value} ${pen.value})`, breakdown: 'Se repite el down' };
        setCallout(state, '¡PENALIZACIÓN!', `${ref.value} · ${actual} yds`, 'penalty');
        state.phase = 'POST_SPECIAL_READY';
        state.pendingNextPhase = 'NEXT_PLAY';
      } else {
        state.lastRollSummary = { total: 0, label: 'QB SNEAK FRENADO', breakdown: `Árbitro: ${ref.value} — Sin falta, pierde 1 down` };
        finalizePlayYards(state, 0, false, false);
      }
    }
  }

  // ---- Official QB Kneel (p.10) ----
  function resolveQBKneel(state) {
    const offTeam = state.offenseTeam;
    const t = state.teams[offTeam];
    if (t.hand.length > 0) t.discard.push(t.hand.pop());
    state.lastRolls = [];
    state.lastRollSummary = { total: -1, label: 'QB KNEEL (-1 YD)', breakdown: 'Descarta 1 carta para consumir reloj' };
    setCallout(state, 'QB KNEEL', '-1 yd · Reloj corre', 'info');
    addLog(state, `${state.teamNames[offTeam]} pone rodilla en tierra (-1 yd, quema 1 carta).`, 'info');
    state.ballPos = Math.max(1, Math.min(99, moveBall(state, -1, offTeam)));
    state.down += 1;
    if (isHalfOver(state)) {
      state.phase = 'POST_SPECIAL_READY';
      state.pendingNextPhase = 'END_HALF';
      return;
    }
    if (state.down > 4) {
      const defTeam = oppOf(offTeam);
      swapPossessionDecks(state, defTeam);
      setFirstDown(state, state.ballPos, defTeam);
      addLog(state, `Pérdida por downs tras kneel.`, 'turnover');
    }
    state.phase = 'POST_SPECIAL_READY';
    state.pendingNextPhase = 'NEXT_PLAY';
  }

  // ---- Card Selection & Reveal ----
  function selectOffenseCard(state, cardUid) {
    const card = state.teams[state.offenseTeam].hand.find(c => c.uid === cardUid);
    if (!card || !isCardPlayable(state, card)) return false;
    state.selectedOffCard = card;
    routeToPhase(state, 'PLAY_SELECT_DEF', oppOf(state.offenseTeam), 'DEFENSA');
    return true;
  }

  function selectDefenseCard(state, cardUid) {
    const defTeam = oppOf(state.offenseTeam);
    const card = state.teams[defTeam].hand.find(c => c.uid === cardUid);
    if (!card) return false;
    state.selectedDefCard = card;

    let pool = MATCHUP_MATRIX[state.selectedOffCard.playId][state.selectedDefCard.playId].slice();
    // Official Fake/Kick rule: if Fake succeeded against Kick, remove ALL Black D dice!
    if (state.fakeNoDefenseDie) {
      pool = pool.filter(d => d !== 'D');
    }
    state.pendingDicePool = pool;
    state.lastRolls = [];
    state.lastRollSummary = null;
    state.phase = 'READY_TO_ROLL';
    const offName = OFFENSE_MAP[state.selectedOffCard.playId].name;
    const defName = DEFENSE_MAP[state.selectedDefCard.playId].name;
    addLog(state, `${offName} vs ${defName}${state.fakeNoDefenseDie ? ' (¡FAKE sin D!)' : ''}. ¡Toca LANZAR DADOS!`, 'info');
    return true;
  }

  // ---- Timeout Mechanic (Official p.4 & p.10: both players act, exact same hand count) ----
  function executeTimeoutAction(state, team, action, recoverCardUid = null) {
    const t = state.teams[team];
    if (action === 'recover' && recoverCardUid) {
      const idx = t.discard.findIndex(c => c.uid === recoverCardUid);
      if (idx >= 0) {
        const [card] = t.discard.splice(idx, 1);
        t.hand.push(card);
        addLog(state, `⏱️ ${state.teamNames[team]} recupera ${card.side === 'offense' ? OFFENSE_MAP[card.playId].name : DEFENSE_MAP[card.playId].name} del descarte.`, 'info');
      }
    } else if (action === 'refresh') {
      const prevCount = t.hand.length;
      t.deck = shuffle(t.deck.concat(t.hand));
      t.hand = [];
      drawCards(state, team, prevCount);
      addLog(state, `⏱️ ${state.teamNames[team]} baraja su mano en el mazo y roba ${prevCount} carta(s) nuevas.`, 'info');
    } else {
      addLog(state, `⏱️ ${state.teamNames[team]} mantiene su mano actual.`, 'info');
    }
  }

  function finishTimeoutAndResume(state, resumePhase) {
    state.pendingTimeout = null;
    if (resumePhase === 'PLAY_SELECT_OFF') {
      routeToPhase(state, 'PLAY_SELECT_OFF', state.offenseTeam, 'ATAQUE');
    } else if (resumePhase === 'PLAY_SELECT_DEF') {
      routeToPhase(state, 'PLAY_SELECT_DEF', oppOf(state.offenseTeam), 'DEFENSA');
    } else if (resumePhase === 'NEXT_PLAY') {
      beginNextPlay(state);
    } else {
      state.phase = resumePhase || 'PLAY_SELECT_OFF';
    }
  }

  function callTimeout(state, team, action, recoverCardUid = null) {
    const t = state.teams[team];
    if (t.timeouts <= 0) return false;
    t.timeouts -= 1;

    const resumePhase = state.phase;
    executeTimeoutAction(state, team, action, recoverCardUid);
    setCallout(state, 'TIEMPO MUERTO', `${state.teamNames[team]} (${t.timeouts} rest.)`, 'info');

    // Official rule (p.4): BOTH players may recover a card or shuffle/redraw equal count!
    const responder = oppOf(team);
    state.pendingTimeout = {
      callerTeam: team,
      responderTeam: responder,
      resumePhase,
      isPostPlayBurnStop: false,
    };
    routeToPhase(state, 'TIMEOUT_RESPONSE', responder, 'TIEMPO MUERTO');
    return true;
  }

  function resolveTimeoutResponse(state, action, recoverCardUid = null) {
    const pt = state.pendingTimeout;
    if (!pt) return;
    executeTimeoutAction(state, pt.responderTeam, action, recoverCardUid);
    finishTimeoutAndResume(state, pt.resumePhase);
  }

  function defenseStopClockBurnWithTimeout(state, defAction = 'keep', defRecoverUid = null) {
    const info = state.lastBurnedRunCard;
    if (!info) return false;
    const offTeam = info.team;
    const defTeam = oppOf(offTeam);
    if (state.teams[defTeam].timeouts <= 0) return false;

    // Undo burned running play card!
    const ot = state.teams[offTeam];
    ot.discard = ot.discard.filter(c => c.uid !== info.card.uid);
    if (info.fromHand) ot.hand.push(info.card);
    else ot.deck.push(info.card);
    state.lastBurnedRunCard = null;

    state.teams[defTeam].timeouts -= 1;
    addLog(state, `⏱️ ${state.teamNames[defTeam]} pide TIEMPO MUERTO e impide que ${state.teamNames[offTeam]} queme carta de reloj.`, 'info');
    executeTimeoutAction(state, defTeam, defAction, defRecoverUid);
    setCallout(state, 'TIEMPO MUERTO', '¡Reloj detenido! Sin quema', 'info');

    state.pendingTimeout = {
      callerTeam: defTeam,
      responderTeam: offTeam,
      resumePhase: 'NEXT_PLAY',
      isPostPlayBurnStop: true,
    };
    routeToPhase(state, 'TIMEOUT_RESPONSE', offTeam, 'TIEMPO MUERTO');
    return true;
  }

  // ---- Core Play Dice Roll & Resolution ----
  function rollPlayDice(state) {
    const offPlay = OFFENSE_MAP[state.selectedOffCard.playId];
    const defPlay = DEFENSE_MAP[state.selectedDefCard.playId];
    const pool = state.pendingDicePool;

    const defTeam = oppOf(state.offenseTeam);
    const rolled = pool.map(id => {
      if (id === 'D') return rollDie(id, defTeam, state);
      if (DICE_DEFS[id].kind === 'yardage') return rollDie(id, state.offenseTeam, state);
      return rollDie(id);
    });
    state.lastRolls = rolled;

    const yardDice = rolled.filter(r => DICE_DEFS[r.dieId].kind === 'yardage');
    const defDice = rolled.filter(r => r.dieId === 'D');
    const pDie = rolled.find(r => r.dieId === 'P');

    const offSum = yardDice.reduce((s, r) => s + r.value, 0);
    // Official rule: if 2 or 3 Black D dice are rolled, only count the SINGLE WORST (most negative) roll!
    const defVal = defDice.length > 0 ? Math.min(...defDice.map(r => r.value)) : 0;
    const rawNet = offSum + defVal;

    if (!state.breakawayActive) {
      window.BotAI.recordPlay(state.botMemory, offPlay.id, defPlay.id, state);
      discardPlayedCard(state, state.offenseTeam, state.selectedOffCard);
      discardPlayedCard(state, oppOf(state.offenseTeam), state.selectedDefCard);
    }

    const yardParts = yardDice.map(r => r.value);
    const breakdownBase = yardParts.length > 0
      ? `${yardParts.join(' + ')} ${defVal >= 0 ? '+ ' + defVal : '- ' + Math.abs(defVal)} = ${rawNet >= 0 ? '+' : ''}${rawNet}`
      : `Sin dados de ataque | D: ${defVal >= 0 ? '+' + defVal : defVal} = ${rawNet >= 0 ? '+' : ''}${rawNet}`;
    const defNote = defDice.length > 1 ? ` (peor D de ${defDice.map(d => d.value).join(', ')})` : '';

    // During Breakaway re-rolls, ignore effects of other icons (official p.6)!
    if (state.breakawayActive) {
      if (pDie && pDie.value === 'BREAKAWAY') {
        state.breakawayStreak += 1;
        const totalSoFar = state.breakawayAccumYards + rawNet;
        if (state.optRules.breakawayTD && state.breakawayStreak >= 3) {
          const tdYds = yardsToGoal(state);
          state.lastRollSummary = { total: tdYds, label: '⚡×3 ¡BREAKAWAY TOUCHDOWN!', breakdown: breakdownBase + defNote + ' — ¡3 Breakaways seguidos = TD!' };
          finalizePlayYards(state, tdYds, offPlay.type === 'pass', false);
          return;
        }
        const testPos = moveBall(state, totalSoFar);
        if (yardsToGoal({ ...state, ballPos: testPos }) <= 0) {
          state.lastRollSummary = { total: totalSoFar, label: '⚡ ¡BREAKAWAY TOUCHDOWN!', breakdown: breakdownBase + defNote };
          finalizePlayYards(state, totalSoFar, offPlay.type === 'pass', false);
          return;
        }
        state.breakawayAccumYards = totalSoFar;
        if (totalSoFar < 0) {
          state.breakawayLastYards = totalSoFar;
          state.pendingWasPass = offPlay.type === 'pass';
          state.lastRollSummary = { total: totalSoFar, label: '⚡ BREAKAWAY NEGATIVO', breakdown: breakdownBase + defNote + ' — ¿Re-lanzar o declararse caído?' };
          setCallout(state, '⚡ BREAKAWAY', '¿Re-lanzar o parar?', 'breakaway');
          state.phase = 'BREAKAWAY_PROMPT';
          return;
        }
        state.lastRollSummary = { total: totalSoFar, label: `⚡ ¡OTRO BREAKAWAY! (+${totalSoFar})`, breakdown: breakdownBase + defNote + ` — Racha ${state.breakawayStreak}${state.optRules.breakawayTD ? '/3' : ''}` };
        setCallout(state, '⚡ ¡BREAKAWAY!', '¡Sigue avanzando!', 'breakaway');
        state.phase = 'READY_TO_ROLL';
        return;
      }
      const totalYards = state.breakawayAccumYards + rawNet;
      state.lastRollSummary = {
        total: totalYards,
        label: totalYards >= 0 ? `+${totalYards} YARDAS` : `${totalYards} YARDAS`,
        breakdown: breakdownBase + defNote + ` (${state.breakawayAccumYards >= 0 ? '+' : ''}${state.breakawayAccumYards} Breakaway)`,
      };
      state.breakawayStreak = 0;
      finalizePlayYards(state, totalYards, offPlay.type === 'pass', true);
      return;
    }

    // 1) X — Broken up! (Optional rule p.11: Advanced Broken Plays on Running play = dice count with -3)
    if (pDie && pDie.value === 'X') {
      if (state.optRules.advancedBrokenPlays && offPlay.type === 'run') {
        const advNet = rawNet - 3;
        state.lastRollSummary = {
          total: advNet,
          label: `JUGADA ROTA (${advNet >= 0 ? '+' : ''}${advNet} YDS)`,
          breakdown: `Avanzada (carrera): ${breakdownBase} - 3 = ${advNet >= 0 ? '+' : ''}${advNet} yds`,
        };
        setCallout(state, '¡ROTA (-3)!', `${advNet >= 0 ? '+' : ''}${advNet} yds`, 'warn');
        addLog(state, `Advanced Broken Play (X en carrera): ${rawNet} - 3 = ${advNet} yds.`, 'warn');
        finalizePlayYards(state, advNet, false, false);
        return;
      }
      state.lastRollSummary = { total: 0, label: '¡JUGADA ROTA! (X)', breakdown: 'X en Dado de Jugada — Sin ganancia' };
      setCallout(state, '¡INCOMPLETO / ROTO!', 'X — 0 yardas', 'warn');
      addLog(state, `¡Jugada rota por la defensa (X)! 0 yardas.`, 'warn');
      finalizePlayYards(state, 0, offPlay.type === 'pass', false);
      return;
    }

    // 2) FLAG — Potential Penalty
    if (pDie && pDie.value === 'FLAG') {
      state.pendingNetYards = rawNet;
      state.pendingWasPass = offPlay.type === 'pass';
      state.pendingSubEvent = 'PENALTY_CHECK';
      state.lastRollSummary = { total: rawNet, label: '🚩 ¡POSIBLE PENALIZACIÓN!', breakdown: breakdownBase + defNote + ' — Lanza Árbitro y Penalización' };
      setCallout(state, '🚩 ¡PAÑUELO!', 'Lanza Árbitro', 'penalty');
      addLog(state, `¡Pañuelo amarillo! Lanza los dados de Árbitro y Penalización.`, 'penalty');
      state.phase = 'PENALTY_ROLL';
      return;
    }

    // 3) T — Potential Turnover
    if (pDie && pDie.value === 'T') {
      state.pendingNetYards = rawNet;
      state.pendingWasPass = offPlay.type === 'pass';
      state.pendingSubEvent = 'TURNOVER_CHECK';
      const extraHint = state.optRules.turnovers ? 'Lanza Árbitro y Penalización' : 'Lanza Árbitro (¿T?)';
      state.lastRollSummary = { total: rawNet, label: '⚠️ ¡POSIBLE TURNOVER!', breakdown: breakdownBase + defNote + ` — ${extraHint}` };
      setCallout(state, '¡POSIBLE PÉRDIDA!', extraHint, 'warn');
      addLog(state, `¡Riesgo de Turnover (T)! ${extraHint}.`, 'warn');
      state.phase = 'CHALLENGE_ROLL';
      return;
    }

    // 4) BREAKAWAY — Move & reroll!
    if (pDie && pDie.value === 'BREAKAWAY') {
      state.breakawayStreak = 1;
      if (rawNet < 0) {
        state.breakawayLastYards = rawNet;
        state.breakawayAccumYards = rawNet;
        state.pendingWasPass = offPlay.type === 'pass';
        state.lastRollSummary = { total: rawNet, label: '⚡ BREAKAWAY NEGATIVO', breakdown: breakdownBase + defNote + ' — ¿Re-lanzar o declararse caído?' };
        setCallout(state, '⚡ BREAKAWAY', '¿Re-lanzar o parar?', 'breakaway');
        state.phase = 'BREAKAWAY_PROMPT';
        return;
      }
      const testPos = moveBall(state, rawNet);
      if (yardsToGoal({ ...state, ballPos: testPos }) <= 0) {
        state.lastRollSummary = { total: rawNet, label: '⚡ ¡BREAKAWAY TOUCHDOWN!', breakdown: breakdownBase + defNote };
        finalizePlayYards(state, rawNet, offPlay.type === 'pass', false);
        return;
      }
      state.breakawayActive = true;
      state.breakawayAccumYards = rawNet;
      state.lastRollSummary = { total: rawNet, label: `⚡ ¡BREAKAWAY! (+${rawNet})`, breakdown: breakdownBase + defNote + ` — ¡Vuelve a lanzar!${state.optRules.breakawayTD ? ' (1/3)' : ''}` };
      setCallout(state, '⚡ ¡BREAKAWAY!', '¡Avanzas y vuelves a lanzar!', 'breakaway');
      addLog(state, `¡BREAKAWAY! +${rawNet} yds y vuelves a lanzar (se ignoran otros iconos).`, 'breakaway');
      state.phase = 'READY_TO_ROLL';
      return;
    }

    // 5) HAIL / MARY — Normal result on regular play
    state.lastRollSummary = {
      total: rawNet,
      label: rawNet >= 0 ? `+${rawNet} YARDAS` : `${rawNet} YARDAS`,
      breakdown: breakdownBase + defNote,
    };
    finalizePlayYards(state, rawNet, offPlay.type === 'pass', true);
  }

  function resolveBreakawayChoice(state, keepDown) {
    if (keepDown) {
      state.breakawayActive = false;
      state.breakawayStreak = 0;
      finalizePlayYards(state, state.breakawayAccumYards, state.pendingWasPass, false);
    } else {
      // Official rule (p.6): Keep accumulated negative yards when choosing to reroll!
      state.breakawayActive = true;
      state.phase = 'READY_TO_ROLL';
      addLog(state, `El ataque elige volver a lanzar el Breakaway (acumulado: ${state.breakawayAccumYards} yds).`, 'breakaway');
    }
  }

  // Official Penalty Rules (p.6-7): includes ACCEPT vs DECLINE choice, Return Penalties & 2-pt rule!
  function resolvePenaltyCheck(state) {
    const ref = rollDie('REF');
    const pen = rollDie('PEN');
    state.lastRolls = state.lastRolls.concat([ref, pen]);

    const isReturn = state.pendingSubEvent === 'RETURN_PENALTY' && !!state.pendingReturnContext;

    if (ref.value === 'O' || ref.value === 'D') {
      // Official 2-Point Conversion rule (p.9): if Offensive Penalty occurs, NOTHING is scored!
      if (state.isTwoPointTry && ref.value === 'O') {
        state.isTwoPointTry = false;
        state.stats[state.offenseTeam].penalties += 1;
        state.lastRollSummary = {
          total: 0,
          label: `🚩 FALTA OFENSIVA (${pen.value}) — CONVERSIÓN FALLIDA`,
          breakdown: 'En intento de 2 pts, una falta ofensiva anula la conversión (0 pts)',
        };
        setCallout(state, 'CONVERSIÓN FALLIDA', `Falta ataque (${pen.value})`, 'turnover');
        addLog(state, `Falta ofensiva (${pen.value}) en conversión de 2 puntos: 0 puntos y kickoff.`, 'turnover');
        state.phase = 'POST_SPECIAL_READY';
        state.pendingNextPhase = isHalfOver(state) ? 'END_HALF' : 'KICKOFF';
        return;
      }

      const againstTeam = ref.value === 'O' ? state.offenseTeam : oppOf(state.offenseTeam);
      const deciderTeam = oppOf(againstTeam);
      const penStr = pen.value;
      const isAutoFirst = !isReturn && penStr === '5A' && ref.value === 'D';
      const rawPenYds = parseInt(penStr, 10);
      const moveDir = ref.value === 'D' ? state.offenseTeam : oppOf(state.offenseTeam);
      const actualYds = computePenaltyYards(state, rawPenYds, moveDir);

      state.pendingPenalty = {
        againstTeam,
        deciderTeam,
        refVal: ref.value,
        penStr,
        actualYds,
        isAutoFirst,
        rawNetYards: state.pendingNetYards,
        wasPass: state.pendingWasPass,
        isReturn,
      };
      state.lastRollSummary = {
        total: ref.value === 'D' ? actualYds : -actualYds,
        label: `🚩 PENALIZACIÓN ${ref.value === 'O' ? 'ATAQUE' : 'DEFENSA'} (${penStr})`,
        breakdown: `${state.teamNames[deciderTeam]} decide: Aceptar (${actualYds} yds${isAutoFirst ? ' + 1ST' : ''}) o Declinar (${state.pendingNetYards >= 0 ? '+' : ''}${state.pendingNetYards} yds)`,
      };
      setCallout(state, '¡PENALIZACIÓN!', `${ref.value === 'O' ? 'Ataque' : 'Defensa'} · ${penStr}`, 'penalty');
      addLog(state, `🚩 Falta contra ${state.teamNames[againstTeam]} (${penStr}). ${state.teamNames[deciderTeam]} decide si Acepta o Declina.`, 'penalty');
      state.phase = 'PENALTY_DECISION';
      return;
    }

    if (isReturn) {
      const ctx = state.pendingReturnContext;
      state.pendingReturnContext = null;
      finishReturnPlacement(state, ctx.kind, ctx.recvTeam, ctx.retYards, `${ctx.breakdown} (Sin falta: ${ref.value})`, ctx.startPos);
      return;
    }

    state.lastRollSummary = {
      total: state.pendingNetYards,
      label: 'SIN PENALIZACIÓN',
      breakdown: `Árbitro: ${ref.value} — La jugada es válida (${state.pendingNetYards >= 0 ? '+' : ''}${state.pendingNetYards} yds)`,
    };
    setCallout(state, 'SIN FALTA', 'La jugada cuenta', 'info');
    addLog(state, `Sin penalización (${ref.value}). La jugada de ${state.pendingNetYards >= 0 ? '+' : ''}${state.pendingNetYards} yds cuenta.`, 'info');
    finalizePlayYards(state, state.pendingNetYards, state.pendingWasPass, true);
  }

  function applyPenaltyDecision(state, accept) {
    const info = state.pendingPenalty;
    state.pendingPenalty = null;
    if (!info) return;

    // Handle Kickoff / Punt Return penalties
    if (info.isReturn && state.pendingReturnContext) {
      const ctx = state.pendingReturnContext;
      state.pendingReturnContext = null;
      if (!accept) {
        finishReturnPlacement(state, ctx.kind, ctx.recvTeam, ctx.retYards, `${ctx.breakdown} (Falta declinada)`, ctx.startPos);
        return;
      }
      state.stats[info.againstTeam].penalties += 1;
      const moveDir = info.refVal === 'D' ? ctx.recvTeam : oppOf(ctx.recvTeam);
      const baseSpot = ctx.kind === 'kickoff'
        ? ownYardLine(ctx.recvTeam, ctx.retYards)
        : moveBall({ ...state, ballPos: ctx.startPos }, ctx.retYards, ctx.recvTeam);
      const clampedBase = Math.max(1, Math.min(99, baseSpot));
      const actual = computePenaltyYards({ ...state, ballPos: clampedBase }, parseInt(info.penStr, 10), moveDir);
      const finalPos = Math.max(1, Math.min(99, moveBall({ ...state, ballPos: clampedBase }, actual, moveDir)));
      setFirstDown(state, finalPos, ctx.recvTeam);
      addLog(state, `🚩 Falta en retorno aceptada (${info.penStr}, ${actual} yds). Inicio en ${formatYardLine(state.ballPos, state)}.`, 'penalty');
      state.phase = 'POST_SPECIAL_READY';
      state.pendingNextPhase = 'NEXT_PLAY';
      return;
    }

    if (!accept) {
      // Official rule: even if declined, penalty stops clock so DO NOT burn an Offense card!
      addLog(state, `${state.teamNames[info.deciderTeam]} declina la penalización. Se mantiene la jugada (${info.rawNetYards >= 0 ? '+' : ''}${info.rawNetYards} yds).`, 'info');
      finalizePlayYards(state, info.rawNetYards, info.wasPass, false, true);
      return;
    }

    // Accepted: ignore yardage rolled, DO NOT adjust down (unless 5A auto 1st), return cards to hands!
    returnPlayedCardToHand(state, state.offenseTeam, state.selectedOffCard);
    returnPlayedCardToHand(state, oppOf(state.offenseTeam), state.selectedDefCard);
    const moveDir = info.refVal === 'D' ? state.offenseTeam : oppOf(state.offenseTeam);
    state.ballPos = Math.max(1, Math.min(99, moveBall(state, info.actualYds, moveDir)));
    state.stats[info.againstTeam].penalties += 1;

    if (info.isAutoFirst) {
      setFirstDown(state, state.ballPos, state.offenseTeam);
    } else if (info.refVal === 'D' && !state.isGoalToGo) {
      const crossed = state.offenseTeam === 'home'
        ? state.ballPos >= state.firstDownLine
        : state.ballPos <= state.firstDownLine;
      if (crossed) setFirstDown(state, state.ballPos, state.offenseTeam);
    }

    addLog(state, `🚩 Penalización aceptada: ${info.actualYds} yds${info.isAutoFirst ? ' + 1º down automático' : ''}. Cartas devueltas y se repite el down.`, 'penalty');
    state.fakeNoDefenseDie = false;
    state.phase = 'POST_SPECIAL_READY';
    state.pendingNextPhase = 'NEXT_PLAY';
  }

  function resolveTurnoverCheck(state) {
    const isReturn = state.pendingSubEvent === 'RETURN_TURNOVER' && !!state.pendingReturnContext;
    const oldOff = state.offenseTeam;
    const newOff = oppOf(oldOff);

    const ref = rollDie('REF');
    const pen = state.optRules.turnovers ? rollDie('PEN') : null;
    state.lastRolls = pen ? state.lastRolls.concat([ref, pen]) : state.lastRolls.concat([ref]);

    const isPassTurnover = state.optRules.turnovers && !isReturn && state.pendingWasPass;
    const confirmed = ref.value === 'T' || (isPassTurnover && pen && pen.value === '15');

    if (confirmed) {
      // Official 2-Point Conversion rule (p.9): Turnover fails conversion (0 pts, kickoff)
      if (state.isTwoPointTry) {
        state.isTwoPointTry = false;
        state.stats[oldOff].turnovers += 1;
        state.lastRollSummary = {
          total: 0,
          label: 'CONVERSIÓN FALLIDA (TURNOVER)',
          breakdown: `Árbitro: ${ref.value}${pen ? ` / Pen: ${pen.value}` : ''} — 0 puntos`,
        };
        setCallout(state, 'CONVERSIÓN FALLIDA', 'Turnover en 2 pts', 'turnover');
        addLog(state, `Turnover en conversión de 2 puntos: 0 puntos y kickoff.`, 'turnover');
        state.phase = 'POST_SPECIAL_READY';
        state.pendingNextPhase = isHalfOver(state) ? 'END_HALF' : 'KICKOFF';
        return;
      }

      // Compute recovery spot
      let newPos;
      let extraShiftTxt = '';
      if (isReturn) {
        const ctx = state.pendingReturnContext;
        state.pendingReturnContext = null;
        newPos = ctx.kind === 'kickoff'
          ? ownYardLine(ctx.recvTeam, ctx.retYards)
          : moveBall({ ...state, ballPos: ctx.startPos }, ctx.retYards, ctx.recvTeam);
      } else {
        // Official rule (p.5): Running plays burn 1 clock card when revealed (even on turnover!)
        if (!state.pendingWasPass) {
          burnClockCard(state, oldOff);
        }
        newPos = moveBall(state, state.pendingNetYards);
      }

      // Optional Rule p.11: On turnover, roll Red (off) + Black (def) to see recovery spot
      if (state.optRules.turnovers) {
        const recR = rollDie('R', oldOff, state);
        const recD = rollDie('D', newOff, state);
        state.lastRolls.push(recR, recD);
        const shift = recR.value + recD.value;
        newPos = oldOff === 'home' ? newPos + shift : newPos - shift;
        extraShiftTxt = ` · Recuperación R(${recR.value})+D(${recD.value})=${shift >= 0 ? '+' : ''}${shift} yds`;
      }

      // Official rule (p.6): Turnovers in opponent's endzone result in a touchback on new team's 20!
      const inOppEndzone = oldOff === 'home' ? newPos >= 100 : newPos <= 0;
      if (inOppEndzone) {
        newPos = ownYardLine(newOff, 20);
      } else {
        newPos = Math.max(1, Math.min(99, newPos));
      }
      state.stats[oldOff].turnovers += 1;
      swapPossessionDecks(state, newOff);
      setFirstDown(state, newPos, newOff);

      const kindLabel = isReturn ? '¡FUMBLE EN RETORNO!' : (state.pendingWasPass ? '¡INTERCEPCIÓN!' : '¡FUMBLE!');
      const triggerTxt = ref.value === 'T' ? 'Árbitro: T' : 'Pen: 15 (INT opc.)';
      state.lastRollSummary = {
        total: state.pendingNetYards,
        label: inOppEndzone ? `${kindLabel} (TOUCHBACK)` : kindLabel,
        breakdown: `${triggerTxt}${extraShiftTxt} — ${state.teamNames[newOff]} inicia en ${formatYardLine(state.ballPos, state)}`,
      };
      setCallout(state, kindLabel, `Balón para ${state.teamNames[newOff]}`, 'turnover');
      addLog(state, `¡${kindLabel} ${state.teamNames[newOff]} recupera en ${formatYardLine(state.ballPos, state)}.`, 'turnover');
      state.breakawayActive = false;
      state.breakawayAccumYards = 0;
      state.breakawayStreak = 0;
      state.phase = 'POST_SPECIAL_READY';
      state.pendingNextPhase = isHalfOver(state) ? 'END_HALF' : 'NEXT_PLAY';
      return;
    }

    if (isReturn) {
      const ctx = state.pendingReturnContext;
      state.pendingReturnContext = null;
      finishReturnPlacement(state, ctx.kind, ctx.recvTeam, ctx.retYards, `${ctx.breakdown} (Sin fumble: ${ref.value})`, ctx.startPos);
      return;
    }

    state.lastRollSummary = {
      total: state.pendingNetYards,
      label: 'BALÓN ASEGURADO',
      breakdown: `Árbitro: ${ref.value}${pen ? ` / Pen: ${pen.value}` : ''} — No hay pérdida (${state.pendingNetYards >= 0 ? '+' : ''}${state.pendingNetYards} yds)`,
    };
    setCallout(state, '¡SIN TURNOVER!', 'Se mantiene la posesión', 'info');
    addLog(state, `¡Salvado! No hay turnover (${ref.value}).`, 'info');
    finalizePlayYards(state, state.pendingNetYards, state.pendingWasPass, true);
  }

  function finalizePlayYards(state, yards, wasPass, allowPassBurn, skipRunBurn = false) {
    const offTeam = state.offenseTeam;
    const defTeam = oppOf(offTeam);
    state.lastBurnedRunCard = null;

    state.stats[offTeam].yards += yards;
    if (wasPass) state.stats[offTeam].passYards += yards;
    else state.stats[offTeam].runYards += yards;

    // 2-Point Conversion resolution
    if (state.isTwoPointTry) {
      state.isTwoPointTry = false;
      const newPos = moveBall(state, yards);
      if (yardsToGoal({ ...state, ballPos: newPos }) <= 0) {
        state.scores[offTeam] += 2;
        state.ballPos = offTeam === 'home' ? 100 : 0;
        setCallout(state, '¡CONVERSIÓN +2!', 'Jugada exitosa', 'td');
        addLog(state, `¡CONVERSIÓN DE 2 PUNTOS EXITOSA para ${state.teamNames[offTeam]}!`, 'td');
      } else {
        setCallout(state, 'CONVERSIÓN FALLIDA', 'Sin puntos extra', 'turnover');
        addLog(state, `Conversión de 2 puntos fallida.`, 'turnover');
      }
      state.phase = 'POST_SPECIAL_READY';
      state.pendingNextPhase = isHalfOver(state) ? 'END_HALF' : 'KICKOFF';
      return;
    }

    const newPos = moveBall(state, yards);

    // Running plays burn 1 extra card (unless penalty stopped clock!)
    let burnedRun = null;
    if (!wasPass && !skipRunBurn) {
      burnedRun = burnClockCard(state, offTeam);
    }

    // Touchdown!
    if (yardsToGoal({ ...state, ballPos: newPos }) <= 0) {
      state.ballPos = offTeam === 'home' ? 100 : 0;
      state.scores[offTeam] += 6;
      state.stats[offTeam].tds += 1;
      setCallout(state, '¡TOUCHDOWN!', `+6 pts para ${state.teamNames[offTeam]}`, 'td');
      // Official Overtime rule (p.10): First team to score wins immediately!
      if (state.half >= 3) {
        finishGame(state, offTeam, '¡Touchdown de oro en la prórroga!');
        return;
      }
      addLog(state, `🎉 ¡TOUCHDOWN de ${state.teamNames[offTeam]}! (+6 pts). Elige Punto Extra (+1) o Conversión (+2).`, 'td');
      state.phase = 'PAT_CHOICE';
      return;
    }

    // Official Safety rule (p.9): +2 pts to Defense, Offense punts from own 20-yard line!
    const ownEnd = offTeam === 'home' ? newPos <= 0 : newPos >= 100;
    if (ownEnd) {
      state.ballPos = ownYardLine(offTeam, 20);
      state.scores[defTeam] += 2;
      state.isSafetyPunt = true;
      setCallout(state, '¡SAFETY!', `+2 pts para ${state.teamNames[defTeam]}`, 'turnover');
      addLog(state, `¡SAFETY! +2 pts para ${state.teamNames[defTeam]}. ${state.teamNames[offTeam]} despejará (Punt) desde su yarda 20.`, 'turnover');
      if (state.half >= 3) {
        finishGame(state, defTeam, '¡Safety decisivo en la prórroga!');
        return;
      }
      state.phase = 'POST_SPECIAL_READY';
      state.pendingNextPhase = isHalfOver(state) ? 'END_HALF' : 'SAFETY_PUNT';
      return;
    }

    state.ballPos = newPos;
    const gotFirst = !state.isGoalToGo && (
      offTeam === 'home' ? state.ballPos >= state.firstDownLine : state.ballPos <= state.firstDownLine
    );

    if (gotFirst) {
      setFirstDown(state, state.ballPos, offTeam);
      state.stats[offTeam].firstDowns += 1;
      setCallout(state, '¡1ST DOWN!', `${yards >= 0 ? '+' : ''}${yards} yds · ${formatYardLine(state.ballPos, state)}`, 'firstdown');
      addLog(state, `¡FIRST DOWN para ${state.teamNames[offTeam]}! (${yards >= 0 ? '+' : ''}${yards} yds → ${formatYardLine(state.ballPos, state)})`, 'firstdown');
    } else {
      state.down += 1;
      if (state.down > 4) {
        swapPossessionDecks(state, defTeam);
        setFirstDown(state, state.ballPos, defTeam);
        state.stats[offTeam].turnovers += 1;
        setCallout(state, 'TURNOVER ON DOWNS', `Balón para ${state.teamNames[defTeam]}`, 'turnover');
        addLog(state, `¡No llega en 4º down! Pérdida por downs. ${state.teamNames[defTeam]} toma el balón en ${formatYardLine(state.ballPos, state)}.`, 'turnover');
      } else {
        setCallout(state, `${yards >= 0 ? '+' : ''}${yards} YDS`, `${formatDownDistance(state)}`, yards >= 0 ? 'gain' : 'loss');
        addLog(state, `${yards >= 0 ? 'Ganancia' : 'Pérdida'} de ${Math.abs(yards)} yds. Ahora ${formatDownDistance(state)} en ${formatYardLine(state.ballPos, state)}.`, yards >= 0 ? 'info' : 'warn');
      }
    }

    // Track burned running card so Defense can stop clock burn with a Timeout (p.10)
    if (burnedRun && state.offenseTeam === offTeam && !isHalfOver(state)) {
      state.lastBurnedRunCard = { team: offTeam, card: burnedRun.card, fromHand: burnedRun.fromHand };
    }

    if (isHalfOver(state)) {
      state.phase = 'POST_SPECIAL_READY';
      state.pendingNextPhase = 'END_HALF';
      return;
    }

    // Official rule (p.10): Any completed pass (not X, not sacked <0, not turnover) allows running clock
    if (wasPass && allowPassBurn && yards >= 0 && state.teams[offTeam].deck.length > 0) {
      state.phase = 'PASS_CLOCK_BURN';
      return;
    }

    state.phase = 'POST_SPECIAL_READY';
    state.pendingNextPhase = 'NEXT_PLAY';
  }

  function resolvePassClockBurn(state, burnIt) {
    if (burnIt) {
      const defTeam = oppOf(state.offenseTeam);
      // Official rule (p.10): Defense can prevent pass clock burn by calling a Timeout immediately!
      if (state.teams[defTeam].timeouts > 0) {
        state.phase = 'DEF_PASS_BURN_PROMPT';
        addLog(state, `${state.teamNames[state.offenseTeam]} intenta correr el reloj. ¿${state.teamNames[defTeam]} pide Tiempo Muerto para impedirlo?`, 'info');
        return;
      }
      burnClockCard(state, state.offenseTeam);
      addLog(state, `⏱️ ${state.teamNames[state.offenseTeam]} deja correr el reloj (descarta 1 carta).`, 'info');
    } else {
      addLog(state, `El reloj se detiene.`, 'info');
    }
    state.phase = 'POST_SPECIAL_READY';
    state.pendingNextPhase = isHalfOver(state) ? 'END_HALF' : 'NEXT_PLAY';
  }

  function resolveDefPassBurnPrompt(state, callTimeoutToStop, defAction = 'keep', defRecoverUid = null) {
    const offTeam = state.offenseTeam;
    const defTeam = oppOf(offTeam);
    if (callTimeoutToStop && state.teams[defTeam].timeouts > 0) {
      state.teams[defTeam].timeouts -= 1;
      addLog(state, `⏱️ ${state.teamNames[defTeam]} pide TIEMPO MUERTO e impide quemar carta de reloj.`, 'info');
      executeTimeoutAction(state, defTeam, defAction, defRecoverUid);
      setCallout(state, 'TIEMPO MUERTO', '¡Reloj detenido! Sin quema', 'info');
      state.pendingTimeout = {
        callerTeam: defTeam,
        responderTeam: offTeam,
        resumePhase: 'NEXT_PLAY',
        isPostPlayBurnStop: true,
      };
      routeToPhase(state, 'TIMEOUT_RESPONSE', offTeam, 'TIEMPO MUERTO');
      return;
    }
    burnClockCard(state, offTeam);
    addLog(state, `⏱️ ${state.teamNames[offTeam]} deja correr el reloj (descarta 1 carta).`, 'info');
    state.phase = 'POST_SPECIAL_READY';
    state.pendingNextPhase = isHalfOver(state) ? 'END_HALF' : 'NEXT_PLAY';
  }

  // Official Hail Mary (p.10): last play of half (1-2 cards left, on/past own 35)
  // Empties remaining hand when thrown! TD if BOTH 'HAIL' and 'MARY' appear on P + REF!
  function resolveHailMary(state, attempt) {
    if (!attempt) {
      endHalf(state);
      return;
    }
    const offTeam = state.offenseTeam;
    const t = state.teams[offTeam];
    // Official rule: Hail Mary is the absolute last play — discard remaining cards in hand
    if (t.hand.length > 0) {
      t.discard.push(...t.hand);
      t.hand = [];
    }
    const p = rollDie('P');
    const ref = rollDie('REF');
    state.lastRolls = [p, ref];
    const success = (p.value === 'MARY' && ref.value === 'HAIL') || (p.value === 'HAIL' && ref.value === 'MARY');
    if (success) {
      state.scores[offTeam] += 6;
      state.stats[offTeam].tds += 1;
      state.ballPos = offTeam === 'home' ? 100 : 0;
      state.lastRollSummary = { total: yardsToGoal(state), label: '🙌 ¡HAIL MARY TOUCHDOWN!', breakdown: '¡HAIL + MARY!' };
      setCallout(state, '¡HAIL MARY TD!', '¡MILAGRO!', 'td');
      if (state.half >= 3) {
        finishGame(state, offTeam, '¡Hail Mary de oro en la prórroga!');
        return;
      }
      addLog(state, `¡IMPOSIBLE! ¡HAIL MARY ATRAPADO EN LA ENDZONE POR ${state.teamNames[offTeam]}!`, 'td');
      state.phase = 'PAT_CHOICE';
    } else {
      state.lastRollSummary = { total: 0, label: 'HAIL MARY INCOMPLETO', breakdown: `Play: ${p.value} / Ref: ${ref.value}` };
      setCallout(state, 'INCOMPLETO', 'Fin de la mitad', 'warn');
      addLog(state, `Hail Mary incompleto (${p.value} / ${ref.value}). Suena la bocina.`, 'info');
      state.phase = 'POST_SPECIAL_READY';
      state.pendingNextPhase = 'END_HALF';
    }
  }

  function endHalf(state) {
    if (state.half === 1) {
      state.half = 2;
      window.BotAI.resetHalfMemory(state.botMemory);
      const secondHalfReceiver = oppOf(state.firstHalfReceiver || 'home');
      const secondHalfKicker = oppOf(secondHalfReceiver);
      setupHalfDecks(state, secondHalfReceiver);
      state.receivingTeam = secondHalfReceiver;
      state.kickingTeam = secondHalfKicker;
      state.phase = 'HALFTIME';
      setCallout(state, 'DESCANSO', `${state.scores.home} - ${state.scores.away}`, 'info');
      addLog(state, `🔔 ¡FINAL DE LA 1ª MITAD! Marcador: ${state.teamNames.home} ${state.scores.home} - ${state.scores.away} ${state.teamNames.away}.`, 'info');
    } else {
      // Half 2 or OT (p.10): keep playing fresh sudden-death overtime halves until someone scores!
      if (state.scores.home === state.scores.away) {
        state.half = Math.max(3, state.half + 1);
        window.BotAI.resetHalfMemory(state.botMemory);
        const otReceiver = Math.random() < 0.5 ? 'home' : 'away';
        setupHalfDecks(state, otReceiver);
        state.receivingTeam = otReceiver;
        state.kickingTeam = oppOf(otReceiver);
        state.phase = 'OVERTIME';
        setCallout(state, '¡PRÓRROGA!', `Muerte súbita · OT${state.half - 2}`, 'breakaway');
        addLog(state, `🔥 ¡EMPATE ${state.scores.home}-${state.scores.away}! Prórroga (OT${state.half - 2}). ${state.teamNames[otReceiver]} recibe.`, 'breakaway');
      } else {
        finishGame(state, state.scores.home > state.scores.away ? 'home' : 'away', state.half >= 3 ? '¡Final de la prórroga!' : '¡Final del partido!');
      }
    }
  }

  function continueFromHalftime(state) {
    startKickoff(state, state.kickingTeam);
  }

  function continueFromPostSpecial(state) {
    const next = state.pendingNextPhase;
    state.pendingNextPhase = null;
    if (next === 'END_HALF') endHalf(state);
    else if (next === 'KICKOFF') startKickoff(state, state.postPATKickTeam || state.offenseTeam);
    else if (next === 'SAFETY_PUNT') {
      state.fakeKickKind = 'punt';
      state.fakeKickBonusYds = 0;
      state.phase = 'PUNT_OPTION';
      addLog(state, `Safety Punt desde la yarda 20 de ${state.teamNames[state.offenseTeam]}. Elige Opción A o B.`, 'info');
    } else beginNextPlay(state);
  }

  function finishGame(state, winner, reason) {
    state.winner = winner;
    state.endedReason = reason;
    state.phase = 'GAME_OVER';
    if (winner) {
      setCallout(state, '¡VICTORIA!', state.teamNames[winner], 'td');
      addLog(state, `🏆 ${reason} Ganador: ${state.teamNames[winner]} (${state.scores.home}-${state.scores.away}).`, 'td');
    } else {
      setCallout(state, 'EMPATE', `${state.scores.home}-${state.scores.away}`, 'info');
      addLog(state, `🤝 ${reason} (${state.scores.home}-${state.scores.away}).`, 'info');
    }
  }

  return {
    createInitialState,
    oppOf,
    isBot,
    yardsToGoal,
    yardsToFirst,
    cardsTotal,
    formatYardLine,
    formatDownDistance,
    isCardPlayable,
    canCallHailMary,
    canCallQBSneak,
    canCallQBKneel,
    canKickFG,
    canDefenseStopRunBurn,
    computePenaltyYards,
    rollDie,
    rollSinglePreviewDie: (dieId, ownerTeam = null, s = null) => rollDie(dieId, ownerTeam, s),
    rollD20,
    setForcedRolls,
    clearForcedRolls,
    setStagedRolls,
    clearStagedRolls,
    revealPassDevice,
    performCoinToss,
    startKickoff,
    chooseKickoffDeep,
    resolveOnsideKick,
    resolveSquibKick,
    resolveKickoffTouchback,
    resolveKickoffReturn,
    beginNextPlay,
    initiateKick,
    submitFakeKickOff,
    submitFakeKickDef,
    chooseFourthDown,
    resolvePunt,
    resolvePuntReturn,
    resolveFieldGoal,
    resolveExtraPoint,
    startTwoPointConversion,
    resolveQBSneak,
    resolveQBKneel,
    selectOffenseCard,
    selectDefenseCard,
    callTimeout,
    resolveTimeoutResponse,
    defenseStopClockBurnWithTimeout,
    rollPlayDice,
    resolveBreakawayChoice,
    resolvePenaltyCheck,
    applyPenaltyDecision,
    resolveTurnoverCheck,
    resolvePassClockBurn,
    resolveDefPassBurnPrompt,
    resolveHailMary,
    continueFromHalftime,
    continueFromPostSpecial,
    endHalf,
  };
})();

window.GameEngine = GameEngine;
