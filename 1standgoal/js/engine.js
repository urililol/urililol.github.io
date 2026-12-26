// ============================================================================
// 1st & Goal — Complete Official R&R Games Rules Engine (16-page Rulebook)
// Canonical Field Coordinates: 0 = HOME Goal Line, 100 = AWAY Goal Line
// ============================================================================

const GameEngine = (() => {
  const { DICE_DEFS, OFFENSE_MAP, DEFENSE_MAP, MATCHUP_MATRIX, createDeck, shuffle } = window.GAME_DATA;

  let forcedRolls = [];

  function setForcedRolls(list) {
    forcedRolls = Array.isArray(list) ? list.slice() : [];
  }

  function clearForcedRolls() {
    forcedRolls = [];
  }

  function rollDie(dieId) {
    const def = DICE_DEFS[dieId];
    if (forcedRolls.length > 0) {
      const idxFound = forcedRolls.findIndex(entry => {
        if (entry && typeof entry === 'object') {
          return entry.dieId === dieId && def.faces.includes(entry.value);
        }
        return def.faces.includes(entry);
      });
      if (idxFound >= 0) {
        const [picked] = forcedRolls.splice(idxFound, 1);
        const value = picked && typeof picked === 'object' ? picked.value : picked;
        return { dieId, value, cssClass: def.cssClass, name: def.name };
      }
    }
    const idx = Math.floor(Math.random() * def.faces.length);
    return { dieId, value: def.faces[idx], cssClass: def.cssClass, name: def.name };
  }

  function createInitialState(config) {
    return {
      mode: config.mode || '1p',
      difficulty: config.difficulty || 'medium',
      humanTeam: config.humanTeam || 'home',
      teamNames: {
        home: (config.homeName || 'HOME').trim().slice(0, 14).toUpperCase(),
        away: (config.awayName || 'AWAY').trim().slice(0, 14).toUpperCase(),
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
      breakawayActive: false,
      breakawayAccumYards: 0,
      breakawayLastYards: 0,
      pendingSubEvent: null,
      pendingNetYards: 0,
      pendingWasPass: false,
      pendingPenalty: null, // { againstTeam, deciderTeam, refVal, penStr, actualYds, isAutoFirst, rawNetYards, wasPass }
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

  function canCallHailMary(state) {
    const t = state.teams[state.offenseTeam];
    return state.half <= 2 && t.deck.length === 0 && t.hand.length >= 1 && t.hand.length <= 2 && yardsToGoal(state) <= 65;
  }

  function canCallQBSneak(state) {
    return !state.isTwoPointTry && !state.fakeNoDefenseDie && yardsToFirst(state) === 1;
  }

  function canCallQBKneel(state) {
    const t = state.teams[state.offenseTeam];
    return !state.isTwoPointTry && t.deck.length === 0 && t.hand.length >= 1;
  }

  function canKickFG(state) {
    return !state.isTwoPointTry && cardsTotal(state, state.offenseTeam) >= 1 && yardsToGoal(state) <= 45;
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
    const oldRemaining = state.teams[oldOff].deck.length + state.teams[oldOff].hand.length;

    state.offenseTeam = newOffTeam;
    const targetTotal = Math.max(0, Math.min(60, oldRemaining));
    const trimmedOff = createDeck('offense').slice(0, targetTotal);

    const newDefTeam = oldOff;
    state.teams[newOffTeam].deck = trimmedOff;
    state.teams[newOffTeam].hand = [];
    state.teams[newOffTeam].discard = [];

    state.teams[newDefTeam].deck = createDeck('defense');
    state.teams[newDefTeam].hand = [];
    state.teams[newDefTeam].discard = [];

    drawCards(state, newOffTeam, 8);
    drawCards(state, newDefTeam, 8);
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
      t.discard.push(t.deck.pop());
      return true;
    }
    if (t.hand.length > 0) {
      t.discard.push(t.hand.pop());
      return true;
    }
    return false;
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
    const r = rollDie('R');
    const br = rollDie('Br');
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
      const pos = moveBall(state, Math.max(10, yards), state.kickingTeam);
      setFirstDown(state, pos, state.receivingTeam);
      state.lastRollSummary = { total: yards, label: 'ONSIDE FALLIDO', breakdown: `${r.value} + ${br.value} = ${yards} yds (necesitaba ≥10 y T)` };
      setCallout(state, 'ONSIDE FALLIDO', `${state.teamNames[state.receivingTeam]} recibe`, 'info');
      addLog(state, `Onside kick fallido (${yards} yds, T=${hasT ? 'Sí' : 'No'}). ${state.teamNames[state.receivingTeam]} toma posesión en ${formatYardLine(state.ballPos, state)}.`, 'info');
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

  // Official Kickoff Return (p.7): Red + Ivory + Brown + Blue + Play from goal line!
  // X on Play die = Touchback at 20.
  function resolveKickoffReturn(state) {
    swapPossessionDecks(state, state.receivingTeam);
    const r = rollDie('R');
    const iv = rollDie('Iv');
    const br = rollDie('Br');
    const bl = rollDie('Bl');
    const p = rollDie('P');
    state.lastRolls = [r, iv, br, bl, p];

    if (p.value === 'X') {
      setFirstDown(state, ownYardLine(state.receivingTeam, 20), state.receivingTeam);
      state.lastRollSummary = { total: 20, label: 'TOUCHBACK (X)', breakdown: 'X en Dado de Jugada → inicio en yarda 20' };
      setCallout(state, 'TOUCHBACK (X)', 'Balón en yarda 20', 'info');
      addLog(state, `X en el retorno de kickoff: Touchback automático en la yarda 20.`, 'info');
      state.phase = 'POST_SPECIAL_READY';
      state.pendingNextPhase = 'NEXT_PLAY';
      return;
    }

    let retYards = r.value + iv.value + br.value + bl.value;
    let extra = '';
    if (p.value === 'BREAKAWAY') {
      const b1 = rollDie('R'), b2 = rollDie('Iv'), b3 = rollDie('Br'), b4 = rollDie('Bl');
      const bonus = b1.value + b2.value + b3.value + b4.value;
      retYards += bonus;
      state.lastRolls.push(b1, b2, b3, b4);
      extra = ` + Breakaway (+${bonus})`;
    }

    const pos = ownYardLine(state.receivingTeam, retYards);
    if (retYards >= 100) {
      state.ballPos = state.receivingTeam === 'home' ? 100 : 0;
      state.scores[state.receivingTeam] += 6;
      state.stats[state.receivingTeam].tds += 1;
      state.lastRollSummary = { total: retYards, label: '¡KICKOFF RETURN TD!', breakdown: `${r.value}+${iv.value}+${br.value}+${bl.value}${extra}` };
      setCallout(state, '¡TOUCHDOWN!', 'Retorno de Kickoff', 'td');
      addLog(state, `¡INCREÍBLE! ¡Touchdown en retorno de kickoff para ${state.teamNames[state.receivingTeam]}! (+6 pts)`, 'td');
      state.phase = 'PAT_CHOICE';
      return;
    }

    setFirstDown(state, pos, state.receivingTeam);
    state.lastRollSummary = {
      total: retYards,
      label: `RETORNO +${retYards} YDS`,
      breakdown: `${r.value}+${iv.value}+${br.value}+${bl.value}${extra} → ${formatYardLine(state.ballPos, state)}`,
    };
    setCallout(state, `+${retYards} YDS`, formatYardLine(state.ballPos, state), 'info');
    addLog(state, `${state.teamNames[state.receivingTeam]} retorna el kickoff hasta ${formatYardLine(state.ballPos, state)}.`, 'info');
    state.phase = 'POST_SPECIAL_READY';
    state.pendingNextPhase = 'NEXT_PLAY';
  }

  // ---- Start Next Regular Play ----
  function beginNextPlay(state) {
    state.selectedOffCard = null;
    state.selectedDefCard = null;
    state.pendingDicePool = [];
    state.breakawayActive = false;
    state.breakawayAccumYards = 0;
    state.breakawayLastYards = 0;
    state.pendingSubEvent = null;
    state.pendingPenalty = null;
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

  // ---- Official Punt Options A & B (p.8) ----
  function resolvePunt(state, option) {
    const usePlayDie = option === 'B';
    const iv = usePlayDie ? null : rollDie('Iv');
    const br = rollDie('Br');
    const y = rollDie('Y');
    const bl = rollDie('Bl');
    const g = rollDie('G');
    const p = usePlayDie ? rollDie('P') : null;

    let dist = (iv ? iv.value : 0) + br.value + y.value + bl.value + g.value + state.fakeKickBonusYds;
    state.lastRolls = usePlayDie ? [br, y, bl, g, p] : [iv, br, y, bl, g];

    const kickTeam = state.offenseTeam;
    const recv = oppOf(kickTeam);
    let noReturn = false;

    if (p) {
      if (p.value === 'X') {
        // Blocked punt!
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
        const extraR = rollDie('R');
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
          const cap = Math.max(1, Math.floor(yardsToGoal(state, dir) / 2));
          const actual = Math.min(penYds, cap);
          state.ballPos = Math.max(1, Math.min(99, moveBall(state, actual, dir)));
          if (pen.value === '5A' && ref.value === 'D') {
            setFirstDown(state, state.ballPos, kickTeam);
            state.phase = 'POST_SPECIAL_READY';
            state.pendingNextPhase = 'NEXT_PLAY';
          } else {
            state.phase = 'PUNT_OPTION';
          }
          state.lastRollSummary = { total: actual, label: `🚩 FALTA ${ref.value} (${pen.value})`, breakdown: `Se repite desde ${formatYardLine(state.ballPos, state)}` };
          setCallout(state, '¡PENALIZACIÓN!', `${ref.value} · ${actual} yds`, 'penalty');
          addLog(state, `Penalización en el punt (${ref.value} ${pen.value}). Nuevo punto: ${formatYardLine(state.ballPos, state)}.`, 'penalty');
          return;
        }
      } else if (p.value === 'HAIL' || p.value === 'MARY') {
        noReturn = true;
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
      state.lastRollSummary = { total: dist, label: `PUNT FUERA (${dist} YDS)`, breakdown: 'Hail/Mary: sin retorno permitido' };
      setCallout(state, 'SIN RETORNO', formatYardLine(landPos, state), 'info');
      addLog(state, `Punt fuera / Fair Catch automático (${dist} yds) en ${formatYardLine(landPos, state)}.`, 'info');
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

    if (!doReturn) {
      setFirstDown(state, state.puntLandPos, recv);
      state.lastRollSummary = { total: 0, label: 'FAIR CATCH', breakdown: `Inicio en ${formatYardLine(state.ballPos, state)}` };
      setCallout(state, 'FAIR CATCH', formatYardLine(state.ballPos, state), 'info');
      addLog(state, `Fair Catch. ${state.teamNames[recv]} inicia en ${formatYardLine(state.ballPos, state)}.`, 'info');
      state.phase = 'POST_SPECIAL_READY';
      state.pendingNextPhase = 'NEXT_PLAY';
      return;
    }

    // Official Punt Return: Green + Play
    const g = rollDie('G');
    const p = rollDie('P');
    let ret = g.value;
    state.lastRolls = [g, p];

    if (p.value === 'T') {
      const ref = rollDie('REF');
      state.lastRolls.push(ref);
      if (ref.value === 'T') {
        const kickTeam = oppOf(recv);
        swapPossessionDecks(state, kickTeam);
        setFirstDown(state, state.puntLandPos, kickTeam);
        state.stats[recv].turnovers += 1;
        state.lastRollSummary = { total: 0, label: '¡MUFFED PUNT!', breakdown: 'T + REF T — El equipo pateador recupera' };
        setCallout(state, '¡FUMBLE EN PUNT!', `Recupera ${state.teamNames[kickTeam]}`, 'turnover');
        addLog(state, `¡Muffed punt! ${state.teamNames[kickTeam]} recupera en ${formatYardLine(state.ballPos, state)}.`, 'turnover');
        state.phase = 'POST_SPECIAL_READY';
        state.pendingNextPhase = 'NEXT_PLAY';
        return;
      }
    }

    if (p.value === 'BREAKAWAY') {
      const b = rollDie('G');
      ret += b.value;
      state.lastRolls.push(b);
    } else if (p.value === 'X') {
      ret = 0;
    }

    const pos = moveBall(state, ret, recv);
    if (yardsToGoal({ ...state, ballPos: pos }, recv) <= 0) {
      state.ballPos = recv === 'home' ? 100 : 0;
      state.scores[recv] += 6;
      state.stats[recv].tds += 1;
      state.lastRollSummary = { total: ret, label: '¡PUNT RETURN TD!', breakdown: `Retorno de ${ret} yds para Touchdown` };
      setCallout(state, '¡TOUCHDOWN!', 'Retorno de Punt', 'td');
      addLog(state, `¡TOUCHDOWN en retorno de punt para ${state.teamNames[recv]}! (+6 pts)`, 'td');
      state.phase = 'PAT_CHOICE';
      return;
    }

    setFirstDown(state, pos, recv);
    state.lastRollSummary = { total: ret, label: `RETORNO +${ret} YDS`, breakdown: `Desde despeje → ${formatYardLine(state.ballPos, state)}` };
    setCallout(state, `+${ret} YDS`, formatYardLine(state.ballPos, state), 'info');
    addLog(state, `${state.teamNames[recv]} retorna el punt ${ret} yds hasta ${formatYardLine(state.ballPos, state)}.`, 'info');
    state.phase = 'POST_SPECIAL_READY';
    state.pendingNextPhase = 'NEXT_PLAY';
  }

  // ---- Official Field Goal (p.7): burn 1 card, block P+REF (double X), kick Iv+Br+Y+G ----
  function resolveFieldGoal(state) {
    const needed = yardsToGoal(state);
    const scorer = state.offenseTeam;

    // Official rule: burn 1 Offense card on every FG attempt
    burnClockCard(state, scorer);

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

    const iv = rollDie('Iv');
    const br = rollDie('Br');
    const y = rollDie('Y');
    const g = rollDie('G');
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
      if (state.half === 3) {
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

    if (state.half === 3) {
      finishGame(state, scorer, '¡Touchdown de oro en la prórroga!');
      return;
    }

    state.postPATKickTeam = scorer;
    state.phase = 'POST_SPECIAL_READY';
    state.pendingNextPhase = isHalfOver(state) ? 'END_HALF' : 'KICKOFF';
  }

  function startTwoPointConversion(state) {
    const scorer = state.offenseTeam;
    if (state.half === 3) {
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
        const actual = Math.min(rawPen, Math.max(1, Math.floor(yardsToGoal(state, moveDir) / 2)));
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

  // ---- Timeout Mechanic ----
  function callTimeout(state, team, action, recoverCardUid = null) {
    const t = state.teams[team];
    if (t.timeouts <= 0) return false;
    t.timeouts -= 1;

    if (action === 'recover' && recoverCardUid) {
      const idx = t.discard.findIndex(c => c.uid === recoverCardUid);
      if (idx >= 0) {
        const [card] = t.discard.splice(idx, 1);
        t.hand.push(card);
        addLog(state, `⏱️ Tiempo muerto de ${state.teamNames[team]}: recupera ${card.side === 'offense' ? OFFENSE_MAP[card.playId].name : DEFENSE_MAP[card.playId].name} del descarte (+1 al reloj).`, 'info');
      }
    } else if (action === 'refresh') {
      t.deck = shuffle(t.deck.concat(t.hand));
      t.hand = [];
      drawCards(state, team, 8);
      addLog(state, `⏱️ Tiempo muerto de ${state.teamNames[team]}: baraja su mano y roba 8 cartas nuevas.`, 'info');
    }
    setCallout(state, 'TIEMPO MUERTO', `${state.teamNames[team]} (${t.timeouts} rest.)`, 'info');
    return true;
  }

  // ---- Core Play Dice Roll & Resolution ----
  function rollPlayDice(state) {
    const offPlay = OFFENSE_MAP[state.selectedOffCard.playId];
    const defPlay = DEFENSE_MAP[state.selectedDefCard.playId];
    const pool = state.pendingDicePool;

    const rolled = pool.map(id => rollDie(id));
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
        const totalSoFar = state.breakawayAccumYards + rawNet;
        const testPos = moveBall(state, totalSoFar);
        if (yardsToGoal({ ...state, ballPos: testPos }) <= 0) {
          state.lastRollSummary = { total: totalSoFar, label: '⚡ ¡BREAKAWAY TOUCHDOWN!', breakdown: breakdownBase + defNote };
          finalizePlayYards(state, totalSoFar, offPlay.type === 'pass', false);
          return;
        }
        state.breakawayAccumYards = totalSoFar;
        state.lastRollSummary = { total: totalSoFar, label: `⚡ ¡OTRO BREAKAWAY! (+${totalSoFar})`, breakdown: breakdownBase + defNote + ' — ¡Vuelve a lanzar!' };
        setCallout(state, '⚡ ¡BREAKAWAY!', '¡Sigue avanzando!', 'breakaway');
        state.phase = 'READY_TO_ROLL';
        return;
      }
      const totalYards = state.breakawayAccumYards + rawNet;
      state.lastRollSummary = {
        total: totalYards,
        label: totalYards >= 0 ? `+${totalYards} YARDAS` : `${totalYards} YARDAS`,
        breakdown: breakdownBase + defNote + ` (+${state.breakawayAccumYards} Breakaway)`,
      };
      finalizePlayYards(state, totalYards, offPlay.type === 'pass', true);
      return;
    }

    // 1) X — Broken up! 0 yards
    if (pDie && pDie.value === 'X') {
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
      state.lastRollSummary = { total: rawNet, label: '⚠️ ¡POSIBLE TURNOVER!', breakdown: breakdownBase + defNote + ' — Lanza Árbitro (¿T?)' };
      setCallout(state, '¡POSIBLE PÉRDIDA!', 'Lanza Árbitro', 'warn');
      addLog(state, `¡Riesgo de Turnover (T)! Lanza el dado de Árbitro.`, 'warn');
      state.phase = 'CHALLENGE_ROLL';
      return;
    }

    // 4) BREAKAWAY — Move & reroll!
    if (pDie && pDie.value === 'BREAKAWAY') {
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
      state.lastRollSummary = { total: rawNet, label: `⚡ ¡BREAKAWAY! (+${rawNet})`, breakdown: breakdownBase + defNote + ' — ¡Vuelve a lanzar para seguir!' };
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
      finalizePlayYards(state, state.breakawayAccumYards, state.pendingWasPass, false);
    } else {
      state.breakawayActive = true;
      state.breakawayAccumYards = 0;
      state.phase = 'READY_TO_ROLL';
      addLog(state, `El ataque elige volver a lanzar el Breakaway.`, 'breakaway');
    }
  }

  // Official Penalty Rules (p.6-7): includes ACCEPT vs DECLINE choice!
  function resolvePenaltyCheck(state) {
    const ref = rollDie('REF');
    const pen = rollDie('PEN');
    state.lastRolls = state.lastRolls.concat([ref, pen]);

    if (ref.value === 'O' || ref.value === 'D') {
      const againstTeam = ref.value === 'O' ? state.offenseTeam : oppOf(state.offenseTeam);
      const deciderTeam = oppOf(againstTeam);
      const penStr = pen.value;
      const isAutoFirst = penStr === '5A' && ref.value === 'D';
      const rawPenYds = parseInt(penStr, 10);
      const moveDir = ref.value === 'D' ? state.offenseTeam : oppOf(state.offenseTeam);
      const distGoal = yardsToGoal(state, moveDir);
      // Half the distance rounded up, no farther than 1-yard line!
      const actualYds = Math.min(rawPenYds, Math.max(0, Math.min(distGoal - 1, Math.ceil(distGoal / 2))));

      state.pendingPenalty = {
        againstTeam,
        deciderTeam,
        refVal: ref.value,
        penStr,
        actualYds,
        isAutoFirst,
        rawNetYards: state.pendingNetYards,
        wasPass: state.pendingWasPass,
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
    const ref = rollDie('REF');
    state.lastRolls = state.lastRolls.concat([ref]);

    if (ref.value === 'T') {
      let newPos = moveBall(state, state.pendingNetYards);
      const oldOff = state.offenseTeam;
      const newOff = oppOf(oldOff);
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

      const kindLabel = state.pendingWasPass ? '¡INTERCEPCIÓN!' : '¡FUMBLE!';
      state.lastRollSummary = {
        total: state.pendingNetYards,
        label: inOppEndzone ? `${kindLabel} (TOUCHBACK)` : kindLabel,
        breakdown: `Árbitro: T — ${state.teamNames[newOff]} inicia en ${formatYardLine(state.ballPos, state)}`,
      };
      setCallout(state, kindLabel, `Balón para ${state.teamNames[newOff]}`, 'turnover');
      addLog(state, `¡${kindLabel} ${state.teamNames[newOff]} recupera en ${formatYardLine(state.ballPos, state)}.`, 'turnover');
      state.breakawayActive = false;
      state.breakawayAccumYards = 0;
      state.phase = 'POST_SPECIAL_READY';
      state.pendingNextPhase = isHalfOver(state) ? 'END_HALF' : 'NEXT_PLAY';
      return;
    }

    state.lastRollSummary = {
      total: state.pendingNetYards,
      label: 'BALÓN ASEGURADO',
      breakdown: `Árbitro: ${ref.value} — No hay pérdida (${state.pendingNetYards >= 0 ? '+' : ''}${state.pendingNetYards} yds)`,
    };
    setCallout(state, '¡SIN TURNOVER!', 'Se mantiene la posesión', 'info');
    addLog(state, `¡Salvado! No hay turnover (${ref.value}).`, 'info');
    finalizePlayYards(state, state.pendingNetYards, state.pendingWasPass, true);
  }

  function finalizePlayYards(state, yards, wasPass, allowPassBurn, skipRunBurn = false) {
    const offTeam = state.offenseTeam;
    const defTeam = oppOf(offTeam);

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
    if (!wasPass && !skipRunBurn) {
      burnClockCard(state, offTeam);
    }

    // Touchdown!
    if (yardsToGoal({ ...state, ballPos: newPos }) <= 0) {
      state.ballPos = offTeam === 'home' ? 100 : 0;
      state.scores[offTeam] += 6;
      state.stats[offTeam].tds += 1;
      setCallout(state, '¡TOUCHDOWN!', `+6 pts para ${state.teamNames[offTeam]}`, 'td');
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
      if (state.half === 3) {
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

    if (isHalfOver(state)) {
      state.phase = 'POST_SPECIAL_READY';
      state.pendingNextPhase = 'END_HALF';
      return;
    }

    if (wasPass && allowPassBurn && yards > 0 && state.teams[offTeam].deck.length > 0) {
      state.phase = 'PASS_CLOCK_BURN';
      return;
    }

    state.phase = 'POST_SPECIAL_READY';
    state.pendingNextPhase = 'NEXT_PLAY';
  }

  function resolvePassClockBurn(state, burnIt) {
    if (burnIt) {
      burnClockCard(state, state.offenseTeam);
      addLog(state, `⏱️ ${state.teamNames[state.offenseTeam]} deja correr el reloj (descarta 1 carta).`, 'info');
    } else {
      addLog(state, `El reloj se detiene.`, 'info');
    }
    state.phase = 'POST_SPECIAL_READY';
    state.pendingNextPhase = isHalfOver(state) ? 'END_HALF' : 'NEXT_PLAY';
  }

  // Official Hail Mary (p.10): last play of half (1-2 cards left, on/past own 35)
  // TD if BOTH 'HAIL' and 'MARY' appear on P + REF!
  function resolveHailMary(state, attempt) {
    if (!attempt) {
      endHalf(state);
      return;
    }
    const p = rollDie('P');
    const ref = rollDie('REF');
    state.lastRolls = [p, ref];
    const success = (p.value === 'MARY' && ref.value === 'HAIL') || (p.value === 'HAIL' && ref.value === 'MARY');
    if (success) {
      state.scores[state.offenseTeam] += 6;
      state.stats[state.offenseTeam].tds += 1;
      state.ballPos = state.offenseTeam === 'home' ? 100 : 0;
      state.lastRollSummary = { total: yardsToGoal(state), label: '🙌 ¡HAIL MARY TOUCHDOWN!', breakdown: '¡HAIL + MARY!' };
      setCallout(state, '¡HAIL MARY TD!', '¡MILAGRO!', 'td');
      addLog(state, `¡IMPOSIBLE! ¡HAIL MARY ATRAPADO EN LA ENDZONE POR ${state.teamNames[state.offenseTeam]}!`, 'td');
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
    } else if (state.half === 2) {
      if (state.scores.home === state.scores.away) {
        state.half = 3;
        window.BotAI.resetHalfMemory(state.botMemory);
        const otReceiver = Math.random() < 0.5 ? 'home' : 'away';
        setupHalfDecks(state, otReceiver);
        state.receivingTeam = otReceiver;
        state.kickingTeam = oppOf(otReceiver);
        state.phase = 'OVERTIME';
        setCallout(state, '¡PRÓRROGA!', 'Muerte súbita', 'breakaway');
        addLog(state, `🔥 ¡EMPATE ${state.scores.home}-${state.scores.away}! Vamos a PRÓRROGA. ${state.teamNames[otReceiver]} recibe.`, 'breakaway');
      } else {
        finishGame(state, state.scores.home > state.scores.away ? 'home' : 'away', '¡Final del partido!');
      }
    } else {
      if (state.scores.home === state.scores.away) finishGame(state, null, '¡Empate épico tras prórroga!');
      else finishGame(state, state.scores.home > state.scores.away ? 'home' : 'away', '¡Final de la prórroga!');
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
    rollDie,
    setForcedRolls,
    clearForcedRolls,
    revealPassDevice,
    performCoinToss,
    startKickoff,
    chooseKickoffDeep,
    resolveOnsideKick,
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
    rollPlayDice,
    resolveBreakawayChoice,
    resolvePenaltyCheck,
    applyPenaltyDecision,
    resolveTurnoverCheck,
    resolvePassClockBurn,
    resolveHailMary,
    continueFromHalftime,
    continueFromPostSpecial,
    endHalf,
  };
})();

window.GameEngine = GameEngine;
