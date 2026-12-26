// ============================================================================
// 1st & Goal — UI Controller, Animations, Playbook Chalkboard & Bot Scheduler
// ============================================================================

(() => {
  const {
    DICE_DEFS,
    OFFENSE_PLAYS,
    DEFENSE_PLAYS,
    OFFENSE_MAP,
    DEFENSE_MAP,
    MATCHUP_MATRIX,
    PLAYBOOK,
  } = window.GAME_DATA;

  const E = window.GameEngine;
  const AI = window.BotAI;
  const S = window.SoundEngine;

  let state = null;
  let lastConfig = null;
  let selectedHandCardUid = null;
  let botTimer = null;
  let calloutTimer = null;
  let rollingAnimActive = false;
  let currentPbSide = 'offense';
  let currentPbPlayId = 'HB_DIVE';
  let activeTimeoutTeam = null;

  // 3D Dice Inspector state
  const DICE_ORDER = ['R', 'Iv', 'Br', 'Y', 'Bl', 'G', 'D', 'P', 'REF', 'PEN'];
  const DICE_INFO = {
    R:   { cat: 'Carrera (Bajo)', desc: 'Dado ofensivo de carrera corta. Ganancias conservadoras y bajo riesgo.' },
    Iv:  { cat: 'Carrera (Medio-Bajo)', desc: 'Dado de carrera equilibrado para avanzar entre 2 y 6 yardas.' },
    Br:  { cat: 'Carrera (Alto)', desc: 'El mejor dado terrestre. También se usa en intentos de Onside Kick.' },
    Y:   { cat: 'Pase (Medio)', desc: 'Dado de pase intermedio. También forma parte de Field Goal y Punt.' },
    Bl:  { cat: 'Pase (Alto)', desc: 'Gran potencial aéreo. Se usa además en Kickoff Return, Punt y Field Goal.' },
    G:   { cat: 'Pase (Máximo)', desc: 'El dado más explosivo del juego (hasta 16 yardas). También en Punt Return y Field Goal.' },
    D:   { cat: 'Defensa', desc: 'Dado negro que siempre resta yardas al ataque. Si salen 2 dados D, solo cuenta el peor.' },
    P:   { cat: 'Especial', desc: 'Dado de Jugada (P): X (jugada rota), ⚡ Breakaway, T (posible Turnover), 🚩 Penalización, Hail y Mary.' },
    REF: { cat: 'Especial', desc: 'Dado de Árbitro: resuelve a quién va la falta (O/D), confirma Turnovers (T), bloqueos (X), Hail y Mary.' },
    PEN: { cat: 'Especial', desc: 'Dado de Penalización: 5, 5, 5A (1º down auto si es contra la defensa), 10, 15, 15.' },
  };
  const FACE_SNAP_ANGLES = [
    [0, 0],     // 0: front
    [0, -90],   // 1: right
    [0, 180],   // 2: back
    [0, 90],    // 3: left
    [-90, 0],   // 4: top
    [90, 0],    // 5: bottom
  ];
  let inspectorDieId = 'R';
  let inspectorFaceIdx = 0;
  let cubeRotX = -20;
  let cubeRotY = 30;
  let cubeDragging = false;
  let cubeDragLastX = 0;
  let cubeDragLastY = 0;
  let cubeAutoSpin = false;
  let cubeSpinRaf = null;

  // Shortcut DOM getter
  const $ = id => document.getElementById(id);

  // ---- Init Static Board Elements ----
  function buildYardLines() {
    const layer = $('yard-lines-layer');
    layer.innerHTML = '';
    for (let y = 5; y < 100; y += 5) {
      const line = document.createElement('div');
      line.className = 'yard-line' + (y === 50 ? ' mid' : y % 10 === 0 ? '' : ' minor');
      line.style.left = `${y}%`;
      layer.appendChild(line);

      if (y % 10 === 0) {
        const label = y <= 50 ? y : 100 - y;
        const numTop = document.createElement('div');
        numTop.className = 'yard-num top';
        numTop.style.left = `${y}%`;
        numTop.textContent = label;
        const numBot = document.createElement('div');
        numBot.className = 'yard-num bot';
        numBot.style.left = `${y}%`;
        numBot.textContent = label;
        layer.appendChild(numTop);
        layer.appendChild(numBot);
      }
    }
    for (let y = 1; y < 100; y++) {
      if (y % 5 === 0) continue;
      const h1 = document.createElement('div');
      h1.className = 'yard-hash';
      h1.style.left = `${y}%`;
      const h2 = document.createElement('div');
      h2.className = 'yard-hash low';
      h2.style.left = `${y}%`;
      layer.appendChild(h1);
      layer.appendChild(h2);
    }
  }

  function buildLedDigits() {
    const tens = [10, 20, 30, 40, 50, 60, 70, 80, 90];
    const ones = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    ['home', 'away'].forEach(team => {
      const tEl = $(`led-tens-${team}`);
      const oEl = $(`led-ones-${team}`);
      tEl.innerHTML = tens.map(n => `<span class="led-digit" data-v="${n}">${n}</span>`).join('');
      oEl.innerHTML = ones.map(n => `<span class="led-digit" data-v="${n}">${n}</span>`).join('');
    });
  }

  function updateLedScore(team, score) {
    const tVal = Math.floor(score / 10) * 10;
    const oVal = score % 10;
    $(`led-tens-${team}`).querySelectorAll('.led-digit').forEach(el => {
      el.classList.toggle('lit', Number(el.dataset.v) === tVal && tVal > 0);
    });
    $(`led-ones-${team}`).querySelectorAll('.led-digit').forEach(el => {
      el.classList.toggle('lit', Number(el.dataset.v) === oVal && oVal > 0);
    });
  }

  function updateTimeoutPegs(team, count) {
    const wrap = $(`to-pegs-${team}`);
    wrap.querySelectorAll('.to-peg').forEach(el => {
      el.classList.toggle('active', Number(el.dataset.n) === count);
    });
  }

  // ---- Screen Switching ----
  function showScreen(screenId) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    $(screenId).classList.add('active');
  }

  function clearBotTimer() {
    if (botTimer) {
      clearTimeout(botTimer);
      botTimer = null;
    }
  }

  function scheduleBot(fn, ms = 720) {
    clearBotTimer();
    botTimer = setTimeout(() => {
      botTimer = null;
      if (!state) return;
      fn();
    }, ms);
  }

  // ---- Dice & Card HTML Builders ----
  function formatDieFaceValue(dieId, value) {
    if (value === 6 || value === 9 || value === 16) {
      return `<span class="under">${value}</span>`;
    }
    if (value === 'BREAKAWAY') return `<span class="die-face-bolt" title="Breakaway">⚡</span>`;
    if (value === 'FLAG') return `<span class="die-face-flag" title="Posible Penalización">🚩</span>`;
    if (value === 'X') return `<span class="die-face-x">X</span>`;
    if (value === 'T') return `<span class="die-face-t">T</span>`;
    if (value === 'MARY') return `<span class="die-face-mary">Mary</span>`;
    if (value === 'HAIL') return `<span class="die-face-mary">Hail</span>`;
    if (dieId === 'REF' && (value === 'O' || value === 'D')) {
      return `<span class="die-face-ref">${value}</span>`;
    }
    if (dieId === 'PEN') {
      return `<span class="die-face-pen">${value}</span>`;
    }
    return `<span>${value}</span>`;
  }

  function renderDieCube(dieId, value = null, isPreview = false, isRolling = false) {
    const def = DICE_DEFS[dieId];
    const cls = ['die-cube', def.cssClass];
    if (isPreview) cls.push('preview');
    if (isRolling) cls.push('rolling');
    const content = isPreview
      ? `<span class="die-face-text-sm">${def.short}</span>`
      : formatDieFaceValue(dieId, value);
    return `<div class="${cls.join(' ')}" title="${def.name}">${content}</div>`;
  }

  function buildCardElement(side, playId, options = {}) {
    const {
      uid = null,
      compact = false,
      selected = false,
      highlightMatchId = null,
      interactive = false,
      restricted = false,
    } = options;

    const play = side === 'offense' ? OFFENSE_MAP[playId] : DEFENSE_MAP[playId];
    const opponents = side === 'offense' ? DEFENSE_PLAYS : OFFENSE_PLAYS;

    const card = document.createElement('div');
    card.className = `fg-card ${side}`
      + (compact ? ' compact' : '')
      + (selected ? ' selected' : '')
      + (restricted ? ' restricted' : '');
    if (uid) card.dataset.uid = uid;
    card.dataset.playId = playId;

    const leftBadge = side === 'offense'
      ? (play.burnClock
          ? `<span class="burn-ico" title="Quema 1 carta extra del reloj">🔥</span>`
          : play.redZoneLimit
            ? `<span class="rz-badge" title="Prohibida a ≤${play.redZoneLimit} yds de la endzone rival">${play.redZoneLimit}</span>`
            : '')
      : '';

    const rowsHtml = opponents.map(opp => {
      const dice = side === 'offense'
        ? MATCHUP_MATRIX[playId][opp.id]
        : MATCHUP_MATRIX[opp.id][playId];
      const pips = dice.map(d => {
        const def = DICE_DEFS[d];
        const letter = d === 'D' ? 'D' : d === 'P' ? 'P' : '';
        return `<span class="pip ${def.badgeClass}" title="${def.name}">${letter}</span>`;
      }).join('');
      const isMatch = highlightMatchId === opp.id;
      return `<div class="fg-row${isMatch ? ' match-row' : ''}">
        <span class="fg-row-name">${opp.name}</span>
        <span class="fg-pips">${pips}</span>
      </div>`;
    }).join('');

    card.innerHTML = `
      <div class="fg-card-inner">
        <div class="fg-card-head">
          ${leftBadge}
          <button type="button" class="card-info-btn" title="Ver explicación en la vida real" aria-label="Info ${play.name}">i</button>
          <div class="fg-card-title">${play.name}</div>
          <div class="fg-card-sub">${play.subtitle} · ${play.subtitleEs}</div>
        </div>
        <div class="fg-rows">${rowsHtml}</div>
      </div>
    `;

    // Info button ALWAYS opens Playbook without selecting card!
    const infoBtn = card.querySelector('.card-info-btn');
    infoBtn.addEventListener('click', e => {
      e.stopPropagation();
      S.playClick();
      openPlaybook(side, playId);
    });

    if (interactive && uid && !restricted) {
      card.addEventListener('click', () => {
        S.playClick();
        selectedHandCardUid = uid;
        renderHand();
      });
    }

    return card;
  }

  // ---- Render Main Game View ----
  function render() {
    if (!state) return;

    // HUD
    $('hud-home-name').textContent = state.teamNames.home;
    $('hud-away-name').textContent = state.teamNames.away;
    $('hud-home-score').textContent = state.scores.home;
    $('hud-away-score').textContent = state.scores.away;
    $('ez-home-label').textContent = state.teamNames.home;
    $('ez-away-label').textContent = state.teamNames.away;

    $('poss-home').classList.toggle('active', state.offenseTeam === 'home');
    $('poss-away').classList.toggle('active', state.offenseTeam === 'away');

    const halfLabel = state.half === 1 ? '1ª MITAD' : state.half === 2 ? '2ª MITAD' : 'PRÓRROGA';
    $('hud-half').textContent = halfLabel;
    $('hud-down').textContent = E.formatDownDistance(state);

    const clockCount = E.cardsTotal(state, state.offenseTeam);
    $('hud-clock').textContent = clockCount;
    $('hud-to-home').textContent = state.teams.home.timeouts;
    $('hud-to-away').textContent = state.teams.away.timeouts;

    // Sideline LED scoreboards & Timeouts
    updateLedScore('home', state.scores.home);
    updateLedScore('away', state.scores.away);
    updateTimeoutPegs('home', state.teams.home.timeouts);
    updateTimeoutPegs('away', state.teams.away.timeouts);
    $('yard-banner').textContent = E.formatYardLine(state.ballPos, state);

    // Down lanes highlight
    document.querySelectorAll('.down-lane').forEach(el => {
      el.classList.toggle('active-lane', Number(el.dataset.down) === state.down);
    });

    // Position LOS line, 1st down chain marker & football token
    const ballPct = Math.max(0.5, Math.min(99.5, state.ballPos));
    const showScrimmage = !['COIN_TOSS', 'KICKOFF_CHOICE', 'KICKOFF_RETURN_CHOICE', 'HALFTIME', 'OVERTIME', 'GAME_OVER'].includes(state.phase);
    $('los-line').style.left = `${ballPct}%`;
    $('los-line').style.opacity = showScrimmage ? '1' : '0';

    const marker = $('first-down-marker');
    marker.style.opacity = showScrimmage ? '1' : '0';
    if (state.isGoalToGo) {
      if (state.offenseTeam === 'home') {
        const start = Math.max(0, Math.min(100, state.ballPos));
        marker.style.left = `${start}%`;
        marker.style.width = `${Math.max(1.5, 100 - start)}%`;
      } else {
        const end = Math.max(0, Math.min(100, state.ballPos));
        marker.style.left = `0%`;
        marker.style.width = `${Math.max(1.5, end)}%`;
      }
    } else if (state.offenseTeam === 'home') {
      const start = Math.max(0, Math.min(100, state.firstDownLine - 10));
      const end = Math.max(start, Math.min(100, state.firstDownLine));
      marker.style.left = `${start}%`;
      marker.style.width = `${Math.max(1.5, end - start)}%`;
    } else {
      const start = Math.max(0, Math.min(100, state.firstDownLine));
      const end = Math.max(start, Math.min(100, state.firstDownLine + 10));
      marker.style.left = `${start}%`;
      marker.style.width = `${Math.max(1.5, end - start)}%`;
    }

    // Football vertical lane (maps 1..4 down cleanly inside gridiron 22px..calc(100%-22px))
    const ballEl = $('ball-token');
    const laneTopPct = 24 + (Math.min(4, Math.max(1, state.down)) - 0.5) * 13;
    ballEl.style.left = `${ballPct}%`;
    ballEl.style.top = `${laneTopPct}%`;

    // Commentary & Log
    $('commentary-text').textContent = state.commentary;
    renderLog();

    // Callout overlay
    showLatestCallout();

    // Reveal Slots
    renderRevealSlots();

    // Dice Tray & Result
    renderDicePanel();

    // Hand Dock
    renderHand();

    // Privacy Overlay (2P Pass & Play)
    renderPrivacyOverlay();

    // Game Over Modal
    if (state.phase === 'GAME_OVER') {
      openGameOver();
    }

    // Notify TutorialManager if active
    if (window.TutorialManager && window.TutorialManager.isActive()) {
      window.TutorialManager.onRender(state);
    }

    // Trigger Bot actions when it's Bot's turn!
    maybeTriggerBot();
  }

  function showLatestCallout() {
    if (!state.callout) {
      clearTimeout(calloutTimer);
      $('field-callout').classList.add('hidden');
      return;
    }
    if (state.callout._shown) return;
    state.callout._shown = true;

    const el = $('field-callout');
    el.className = `field-callout ${state.callout.type || 'info'}`;
    $('callout-main').textContent = state.callout.text;
    $('callout-sub').textContent = state.callout.sub || '';
    el.classList.remove('hidden');

    // Pop ball animation on big moves
    const ball = $('ball-token');
    ball.classList.remove('pop-anim');
    void ball.offsetWidth;
    ball.classList.add('pop-anim');

    clearTimeout(calloutTimer);
    calloutTimer = setTimeout(() => {
      el.classList.add('hidden');
    }, 1750);
  }

  function renderLog() {
    const logEl = $('play-log');
    if (logEl.classList.contains('hidden')) return;
    logEl.innerHTML = state.log.map(row => `
      <div class="log-row ${row.tag}">
        <span class="log-meta">[M${row.half} ${row.score}]</span>
        <span>${row.text}</span>
      </div>
    `).join('');
  }

  function renderRevealSlots() {
    const offBody = $('slot-off-body');
    const defBody = $('slot-def-body');
    offBody.innerHTML = '';
    defBody.innerHTML = '';

    const revealBoth = !['PLAY_SELECT_OFF', 'PLAY_SELECT_DEF', 'PASS_DEVICE'].includes(state.phase);

    if (state.selectedOffCard) {
      if (revealBoth) {
        offBody.appendChild(buildCardElement('offense', state.selectedOffCard.playId, {
          compact: true,
          highlightMatchId: state.selectedDefCard ? state.selectedDefCard.playId : null,
        }));
      } else {
        offBody.innerHTML = `<div class="slot-locked"><span>🃏</span><span>Jugada lista</span></div>`;
      }
    } else {
      offBody.innerHTML = `<div class="slot-placeholder">Esperando jugada...</div>`;
    }

    if (state.selectedDefCard) {
      if (revealBoth) {
        defBody.appendChild(buildCardElement('defense', state.selectedDefCard.playId, {
          compact: true,
          highlightMatchId: state.selectedOffCard ? state.selectedOffCard.playId : null,
        }));
      } else {
        defBody.innerHTML = `<div class="slot-locked"><span>🛡️</span><span>Defensa lista</span></div>`;
      }
    } else {
      defBody.innerHTML = `<div class="slot-placeholder">Esperando defensa...</div>`;
    }
  }

  function renderDicePanel() {
    const tray = $('dice-tray');
    const resBar = $('roll-result-bar');
    const ctrl = $('context-controls');
    ctrl.innerHTML = '';

    // Show dice preview or rolled dice
    if (state.lastRolls && state.lastRolls.length > 0 && state.phase !== 'READY_TO_ROLL') {
      tray.innerHTML = state.lastRolls.map(r => renderDieCube(r.dieId, r.value, false, rollingAnimActive)).join('');
    } else if (state.phase === 'READY_TO_ROLL' && state.pendingDicePool.length > 0) {
      tray.innerHTML = state.pendingDicePool.map(id => renderDieCube(id, null, true, false)).join('');
    } else if (state.phase === 'KICKOFF_CHOICE') {
      tray.innerHTML = ['R', 'Iv', 'Br', 'Bl', 'P'].map(id => renderDieCube(id, null, true)).join('');
    } else if (state.phase === 'PUNT_OPTION') {
      tray.innerHTML = ['Iv', 'Br', 'Y', 'Bl', 'G'].map(id => renderDieCube(id, null, true)).join('');
    } else if (state.phase === 'PUNT_RETURN_CHOICE') {
      tray.innerHTML = ['G', 'P'].map(id => renderDieCube(id, null, true)).join('');
    } else {
      tray.innerHTML = `<div class="dice-empty-hint">Los dados de la jugada aparecerán aquí</div>`;
    }

    if (state.lastRollSummary && state.phase !== 'COIN_TOSS' && state.phase !== 'PLAY_SELECT_OFF' && state.phase !== 'PLAY_SELECT_DEF') {
      resBar.classList.remove('hidden');
      $('res-label').textContent = state.lastRollSummary.label;
      $('res-breakdown').textContent = state.lastRollSummary.breakdown || '';
    } else {
      resBar.classList.add('hidden');
    }

    // Contextual action buttons based on exact game phase
    const p = state.phase;

    if (p === 'COIN_TOSS') {
      addCtrlBtn(ctrl, '🪙 LANZAR MONEDA (INICIAR)', 'btn-gold btn-lg', () => {
        S.playDiceRoll();
        E.performCoinToss(state);
        render();
      });
    } else if (p === 'KICKOFF_CHOICE') {
      if (E.isBot(state, state.kickingTeam)) {
        ctrl.innerHTML = `<div class="dice-empty-hint">🤖 ${state.teamNames[state.kickingTeam]} decide el Kickoff...</div>`;
      } else {
        addCtrlBtn(ctrl, '🦵 KICKOFF PROFUNDO', 'btn-primary', () => {
          S.playWhistle();
          E.chooseKickoffDeep(state);
          render();
        });
        addCtrlBtn(ctrl, '🔥 ONSIDE KICK (R+M+P+REF)', 'btn-danger', () => {
          S.playDiceRoll();
          rollingAnimActive = true;
          E.resolveOnsideKick(state);
          playSoundForLastEvent();
          render();
          rollingAnimActive = false;
        });
      }
    } else if (p === 'KICKOFF_RETURN_CHOICE') {
      if (E.isBot(state, state.receivingTeam)) {
        ctrl.innerHTML = `<div class="dice-empty-hint">🤖 ${state.teamNames[state.receivingTeam]} decide si retorna...</div>`;
      } else {
        addCtrlBtn(ctrl, '🏃 RETORNAR (R+I+M+A+P)', 'btn-primary', () => {
          S.playDiceRoll();
          rollingAnimActive = true;
          E.resolveKickoffReturn(state);
          playSoundForLastEvent();
          render();
          rollingAnimActive = false;
        });
        addCtrlBtn(ctrl, '🛡️ TOUCHBACK (YARDA 20)', 'btn-outline', () => {
          S.playWhistle();
          E.resolveKickoffTouchback(state);
          render();
        });
      }
    } else if (p === 'FOURTH_DOWN_CHOICE') {
      if (E.isBot(state, state.offenseTeam)) {
        ctrl.innerHTML = `<div class="dice-empty-hint">🤖 ${state.teamNames[state.offenseTeam]} evalúa su 4º down...</div>`;
      } else {
        const toGoal = E.yardsToGoal(state);
        addCtrlBtn(ctrl, '🔥 JUGARLA (GO FOR IT)', 'btn-primary', () => {
          S.playClick();
          E.chooseFourthDown(state, 'go');
          render();
        });
        addCtrlBtn(ctrl, '🦶 PUNT (DESPEJE)', 'btn-blue', () => {
          S.playDiceRoll();
          rollingAnimActive = true;
          E.chooseFourthDown(state, 'punt');
          playSoundForLastEvent();
          render();
          rollingAnimActive = false;
        });
        if (E.canKickFG(state)) {
          addCtrlBtn(ctrl, `🎯 FIELD GOAL (${toGoal + 10} yds)`, 'btn-gold', () => {
            S.playClick();
            E.chooseFourthDown(state, 'fg');
            render();
          });
        }
      }
    } else if (p === 'FAKE_KICK_OFF') {
      if (E.isBot(state, state.offenseTeam)) {
        ctrl.innerHTML = `<div class="dice-empty-hint">🤖 ${state.teamNames[state.offenseTeam]} elige Kick o Fake...</div>`;
      } else {
        addCtrlBtn(ctrl, '🥾 KICK (PATADA REAL)', 'btn-primary', () => {
          S.playCardFlip();
          E.submitFakeKickOff(state, 'kick');
          render();
        });
        addCtrlBtn(ctrl, '🎭 FAKE (FINTA)', 'btn-danger', () => {
          S.playCardFlip();
          E.submitFakeKickOff(state, 'fake');
          render();
        });
      }
    } else if (p === 'FAKE_KICK_DEF') {
      if (E.isBot(state, E.oppOf(state.offenseTeam))) {
        ctrl.innerHTML = `<div class="dice-empty-hint">🤖 Defensa elige Kick o Fake...</div>`;
      } else {
        addCtrlBtn(ctrl, '🥾 DEFENDER KICK', 'btn-blue', () => {
          S.playDiceRoll();
          rollingAnimActive = true;
          E.submitFakeKickDef(state, 'kick');
          playSoundForLastEvent();
          render();
          rollingAnimActive = false;
        });
        addCtrlBtn(ctrl, '🎭 DEFENDER FAKE', 'btn-gold', () => {
          S.playDiceRoll();
          rollingAnimActive = true;
          E.submitFakeKickDef(state, 'fake');
          playSoundForLastEvent();
          render();
          rollingAnimActive = false;
        });
      }
    } else if (p === 'PUNT_OPTION') {
      if (E.isBot(state, state.offenseTeam)) {
        ctrl.innerHTML = `<div class="dice-empty-hint">🤖 ${state.teamNames[state.offenseTeam]} ejecuta el Punt...</div>`;
      } else {
        addCtrlBtn(ctrl, '🅰️ SEGURO (I+M+Y+A+V)', 'btn-primary', () => {
          S.playDiceRoll();
          rollingAnimActive = true;
          E.resolvePunt(state, 'A');
          playSoundForLastEvent();
          render();
          rollingAnimActive = false;
        });
        addCtrlBtn(ctrl, '🅱️ CON DADO P (M+Y+A+V+P)', 'btn-gold', () => {
          S.playDiceRoll();
          rollingAnimActive = true;
          E.resolvePunt(state, 'B');
          playSoundForLastEvent();
          render();
          rollingAnimActive = false;
        });
      }
    } else if (p === 'PENALTY_DECISION') {
      const info = state.pendingPenalty;
      if (info && E.isBot(state, info.deciderTeam)) {
        ctrl.innerHTML = `<div class="dice-empty-hint">🤖 ${state.teamNames[info.deciderTeam]} decide si acepta o declina...</div>`;
      } else {
        addCtrlBtn(ctrl, '✅ ACEPTAR PENALIZACIÓN', 'btn-gold', () => {
          S.playWhistle();
          E.applyPenaltyDecision(state, true);
          render();
        });
        addCtrlBtn(ctrl, '❌ DECLINAR (Mantener)', 'btn-outline', () => {
          S.playClick();
          E.applyPenaltyDecision(state, false);
          render();
        });
      }
    } else if (p === 'PLAY_SELECT_OFF' && !E.isBot(state, state.offenseTeam)) {
      if (E.canCallQBSneak(state)) {
        addCtrlBtn(ctrl, '🏃 QB SNEAK (1 yd)', 'btn-blue btn-sm', () => {
          S.playDiceRoll();
          rollingAnimActive = true;
          E.resolveQBSneak(state);
          playSoundForLastEvent();
          render();
          rollingAnimActive = false;
        });
      }
      if (E.canCallQBKneel(state)) {
        addCtrlBtn(ctrl, '🧎 QB KNEEL (-1 yd)', 'btn-outline btn-sm', () => {
          S.playWhistle();
          E.resolveQBKneel(state);
          render();
        });
      }
      if (E.canCallHailMary(state)) {
        addCtrlBtn(ctrl, '🙌 HAIL MARY (P+REF)', 'btn-gold btn-sm', () => {
          S.playDiceRoll();
          rollingAnimActive = true;
          E.resolveHailMary(state, true);
          playSoundForLastEvent();
          render();
          rollingAnimActive = false;
        });
      }
      if (E.canKickFG(state)) {
        addCtrlBtn(ctrl, `🎯 FG (${E.yardsToGoal(state) + 10} yds)`, 'btn-gold btn-sm', () => {
          S.playClick();
          E.initiateKick(state, 'fg');
          render();
        });
      }
    } else if (p === 'PUNT_RETURN_CHOICE') {
      if (E.isBot(state, state.receivingTeam)) {
        ctrl.innerHTML = `<div class="dice-empty-hint">🤖 ${state.teamNames[state.receivingTeam]} decide recepción...</div>`;
      } else {
        addCtrlBtn(ctrl, '🏃 RETORNAR PUNT (V+P)', 'btn-primary', () => {
          S.playDiceRoll();
          rollingAnimActive = true;
          E.resolvePuntReturn(state, true);
          playSoundForLastEvent();
          render();
          rollingAnimActive = false;
        });
        addCtrlBtn(ctrl, '✋ FAIR CATCH (SEGURO)', 'btn-outline', () => {
          S.playWhistle();
          E.resolvePuntReturn(state, false);
          render();
        });
      }
    } else if (p === 'READY_TO_ROLL') {
      const label = state.breakawayActive ? '⚡ ¡VOLVER A LANZAR (BREAKAWAY)!' : '🎲 ¡LANZAR DADOS!';
      addCtrlBtn(ctrl, label, state.breakawayActive ? 'btn-gold btn-lg' : 'btn-primary btn-lg', () => {
        S.playDiceRoll();
        rollingAnimActive = true;
        E.rollPlayDice(state);
        playSoundForLastEvent();
        render();
        rollingAnimActive = false;
      });
    } else if (p === 'BREAKAWAY_PROMPT') {
      if (E.isBot(state, state.offenseTeam)) {
        ctrl.innerHTML = `<div class="dice-empty-hint">🤖 El bot decide sobre el Breakaway...</div>`;
      } else {
        addCtrlBtn(ctrl, '✋ QUEDARME EN EL SUELO', 'btn-outline', () => {
          S.playWhistle();
          E.resolveBreakawayChoice(state, true);
          render();
        });
        addCtrlBtn(ctrl, '⚡ RE-LANZAR BREAKAWAY', 'btn-gold', () => {
          S.playClick();
          E.resolveBreakawayChoice(state, false);
          render();
        });
      }
    } else if (p === 'PENALTY_ROLL') {
      addCtrlBtn(ctrl, '🚩 LANZAR ÁRBITRO + PENALIZACIÓN', 'btn-gold btn-lg', () => {
        S.playDiceRoll();
        rollingAnimActive = true;
        E.resolvePenaltyCheck(state);
        playSoundForLastEvent();
        render();
        rollingAnimActive = false;
      });
    } else if (p === 'CHALLENGE_ROLL') {
      addCtrlBtn(ctrl, '⚖️ LANZAR DADO DE ÁRBITRO (¿T?)', 'btn-danger btn-lg', () => {
        S.playDiceRoll();
        rollingAnimActive = true;
        E.resolveTurnoverCheck(state);
        playSoundForLastEvent();
        render();
        rollingAnimActive = false;
      });
    } else if (p === 'PASS_CLOCK_BURN') {
      if (E.isBot(state, state.offenseTeam)) {
        ctrl.innerHTML = `<div class="dice-empty-hint">🤖 El bot gestiona el reloj...</div>`;
      } else {
        addCtrlBtn(ctrl, '⏱️ CORRER RELOJ (-1 carta)', 'btn-gold', () => {
          S.playClick();
          E.resolvePassClockBurn(state, true);
          render();
        });
        addCtrlBtn(ctrl, '▶️ SEGUIR (GUARDAR CARTA)', 'btn-primary', () => {
          S.playClick();
          E.resolvePassClockBurn(state, false);
          render();
        });
      }
    } else if (p === 'HAIL_MARY_PROMPT') {
      if (E.isBot(state, state.offenseTeam)) {
        ctrl.innerHTML = `<div class="dice-empty-hint">🤖 ¡El bot intenta el Hail Mary!</div>`;
      } else {
        addCtrlBtn(ctrl, '🙌 ¡LANZAR HAIL MARY! (P+REF)', 'btn-gold btn-lg', () => {
          S.playDiceRoll();
          rollingAnimActive = true;
          E.resolveHailMary(state, true);
          playSoundForLastEvent();
          render();
          rollingAnimActive = false;
        });
        addCtrlBtn(ctrl, 'FIN DE MITAD', 'btn-outline', () => {
          S.playHorn();
          E.resolveHailMary(state, false);
          render();
        });
      }
    } else if (p === 'PAT_CHOICE') {
      if (E.isBot(state, state.offenseTeam)) {
        ctrl.innerHTML = `<div class="dice-empty-hint">🤖 ${state.teamNames[state.offenseTeam]} elige conversión...</div>`;
      } else {
        addCtrlBtn(ctrl, '🎯 PUNTO EXTRA (+1) [P+REF]', 'btn-primary', () => {
          S.playDiceRoll();
          rollingAnimActive = true;
          E.resolveExtraPoint(state);
          playSoundForLastEvent();
          render();
          rollingAnimActive = false;
        });
        addCtrlBtn(ctrl, '🔥 CONVERSIÓN DE 2 PTS (Y2)', 'btn-gold', () => {
          S.playWhistle();
          E.startTwoPointConversion(state);
          render();
        });
      }
    } else if (p === 'POST_SPECIAL_READY') {
      const nextLabel = state.pendingNextPhase === 'END_HALF'
        ? '🔔 FINALIZAR MITAD'
        : state.pendingNextPhase === 'KICKOFF'
          ? '🦵 SIGUIENTE KICKOFF'
          : '▶️ SIGUIENTE JUGADA';
      addCtrlBtn(ctrl, nextLabel, 'btn-primary btn-lg', () => {
        S.playClick();
        E.continueFromPostSpecial(state);
        render();
      });
    } else if (p === 'HALFTIME') {
      addCtrlBtn(ctrl, '▶️ COMENZAR 2ª MITAD', 'btn-gold btn-lg', () => {
        S.playHorn();
        E.continueFromHalftime(state);
        render();
      });
    } else if (p === 'OVERTIME') {
      addCtrlBtn(ctrl, '🔥 INICIAR PRÓRROGA', 'btn-danger btn-lg', () => {
        S.playHorn();
        E.continueFromHalftime(state);
        render();
      });
    }
  }

  function addCtrlBtn(container, label, cls, onClick) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `btn ${cls}`;
    btn.textContent = label;
    btn.addEventListener('click', onClick);
    container.appendChild(btn);
  }

  function playSoundForLastEvent() {
    if (!state.callout) return;
    const t = state.callout.type;
    if (t === 'td') S.playTouchdown();
    else if (t === 'fg') S.playFieldGoalGood();
    else if (t === 'turnover') S.playTurnover();
    else if (t === 'penalty') S.playPenalty();
    else if (t === 'firstdown') S.playFirstDown();
    else if (t === 'breakaway') S.playBreakaway();
    else if (t === 'loss' || t === 'warn') S.playTackle();
  }

  // ---- Hand Dock Rendering ----
  function renderHand() {
    const carousel = $('hand-carousel');
    const roleBadge = $('hand-role-badge');
    const titleEl = $('hand-title');
    const countEl = $('hand-count');
    const confirmBtn = $('btn-confirm-card');
    const toBtn = $('btn-call-timeout');

    carousel.innerHTML = '';

    let activeTeam = null;
    let activeSide = null;
    if (state.phase === 'PLAY_SELECT_OFF') {
      activeTeam = state.offenseTeam;
      activeSide = 'offense';
    } else if (state.phase === 'PLAY_SELECT_DEF') {
      activeTeam = E.oppOf(state.offenseTeam);
      activeSide = 'defense';
    }

    if (!activeTeam) {
      roleBadge.textContent = 'MESA';
      roleBadge.className = 'hand-role-badge';
      titleEl.textContent = 'Resolución en curso';
      countEl.textContent = '';
      confirmBtn.disabled = true;
      toBtn.disabled = true;
      carousel.innerHTML = `<div class="hand-empty-msg">Sigue las indicaciones en el área de dados arriba.</div>`;
      return;
    }

    if (E.isBot(state, activeTeam)) {
      roleBadge.textContent = activeSide === 'offense' ? 'ATAQUE' : 'DEFENSA';
      roleBadge.className = 'hand-role-badge' + (activeSide === 'defense' ? ' def' : '');
      titleEl.textContent = `Turno del Bot (${state.teamNames[activeTeam]})`;
      countEl.textContent = '';
      confirmBtn.disabled = true;
      toBtn.disabled = true;
      carousel.innerHTML = `<div class="hand-empty-msg">🤖 El bot está analizando sus cartas y eligiendo jugada...</div>`;
      return;
    }

    const teamData = state.teams[activeTeam];
    activeTimeoutTeam = activeTeam;
    roleBadge.textContent = activeSide === 'offense' ? 'ATAQUE' : 'DEFENSA';
    roleBadge.className = 'hand-role-badge' + (activeSide === 'defense' ? ' def' : '');
    titleEl.textContent = `Mano de ${state.teamNames[activeTeam]}`;
    countEl.textContent = `(${teamData.hand.length} cartas · ${teamData.deck.length} en mazo)`;

    toBtn.disabled = teamData.timeouts <= 0;
    toBtn.textContent = `⏱ Tiempo muerto (${teamData.timeouts})`;

    if (selectedHandCardUid && !teamData.hand.some(c => c.uid === selectedHandCardUid && E.isCardPlayable(state, c))) {
      selectedHandCardUid = null;
    }

    teamData.hand.forEach(cardObj => {
      const restricted = activeSide === 'offense' && !E.isCardPlayable(state, cardObj);
      const el = buildCardElement(activeSide, cardObj.playId, {
        uid: cardObj.uid,
        selected: selectedHandCardUid === cardObj.uid,
        interactive: true,
        restricted,
      });
      carousel.appendChild(el);
    });

    confirmBtn.disabled = !selectedHandCardUid;
  }

  function renderPrivacyOverlay() {
    const ov = $('privacy-overlay');
    if (state.phase === 'PASS_DEVICE') {
      $('privacy-role-badge').textContent = state.privacyTargetRole || 'TURNO';
      $('privacy-heading').textContent = `Pasa el dispositivo a ${state.teamNames[state.privacyTargetTeam]}`;
      ov.classList.remove('hidden');
    } else {
      ov.classList.add('hidden');
    }
  }

  // ---- Automated Bot Turn Execution ----
  function maybeTriggerBot() {
    clearBotTimer();
    if (!state || state.mode !== '1p') return;
    const p = state.phase;
    const d = state.difficulty;

    if (p === 'PLAY_SELECT_OFF' && E.isBot(state, state.offenseTeam)) {
      scheduleBot(() => {
        const tutPlay = window.TutorialManager && window.TutorialManager.getScriptedBotPlay(state);
        if (!tutPlay) {
          const toDecision = AI.shouldCallTimeout(state.offenseTeam, state, d, state.botMemory);
          if (toDecision) {
            E.callTimeout(state, state.offenseTeam, toDecision.action, toDecision.cardUid);
          }
        }
        const hand = state.teams[state.offenseTeam].hand;
        const pick = (tutPlay && hand.find(c => c.playId === tutPlay))
          || AI.chooseOffenseCard(hand, state, d, state.botMemory);
        if (pick) {
          S.playCardFlip();
          E.selectOffenseCard(state, pick.uid);
          render();
        }
      }, 650);
    } else if (p === 'PLAY_SELECT_DEF' && E.isBot(state, E.oppOf(state.offenseTeam))) {
      scheduleBot(() => {
        const defTeam = E.oppOf(state.offenseTeam);
        const tutPlay = window.TutorialManager && window.TutorialManager.getScriptedBotPlay(state);
        if (!tutPlay) {
          const toDecision = AI.shouldCallTimeout(defTeam, state, d, state.botMemory);
          if (toDecision) {
            E.callTimeout(state, defTeam, toDecision.action, toDecision.cardUid);
          }
        }
        const hand = state.teams[defTeam].hand;
        const pick = (tutPlay && hand.find(c => c.playId === tutPlay))
          || AI.chooseDefenseCard(hand, state, d, state.botMemory);
        if (pick) {
          S.playCardFlip();
          E.selectDefenseCard(state, pick.uid);
          render();
        }
      }, 650);
    } else if (p === 'KICKOFF_CHOICE' && E.isBot(state, state.kickingTeam)) {
      scheduleBot(() => {
        const kt = AI.chooseKickoffType(state, d);
        if (kt === 'onside') {
          S.playDiceRoll();
          rollingAnimActive = true;
          E.resolveOnsideKick(state);
          playSoundForLastEvent();
          render();
          rollingAnimActive = false;
        } else {
          S.playWhistle();
          E.chooseKickoffDeep(state);
          render();
        }
      }, 800);
    } else if (p === 'KICKOFF_RETURN_CHOICE' && E.isBot(state, state.receivingTeam)) {
      scheduleBot(() => {
        const choice = AI.chooseKickoffReturn(state, d);
        if (choice === 'return') {
          S.playDiceRoll();
          rollingAnimActive = true;
          E.resolveKickoffReturn(state);
          playSoundForLastEvent();
          render();
          rollingAnimActive = false;
        } else {
          S.playWhistle();
          E.resolveKickoffTouchback(state);
          render();
        }
      }, 800);
    } else if (p === 'FOURTH_DOWN_CHOICE' && E.isBot(state, state.offenseTeam)) {
      scheduleBot(() => {
        const act = AI.chooseFourthDownAction(state, d);
        if (act === 'go') S.playClick(); else S.playCardFlip();
        E.chooseFourthDown(state, act);
        render();
      }, 850);
    } else if (p === 'FAKE_KICK_OFF' && E.isBot(state, state.offenseTeam)) {
      scheduleBot(() => {
        S.playCardFlip();
        E.submitFakeKickOff(state, AI.chooseFakeKick(state, 'offense', d));
        render();
      }, 650);
    } else if (p === 'FAKE_KICK_DEF' && E.isBot(state, E.oppOf(state.offenseTeam))) {
      scheduleBot(() => {
        S.playDiceRoll();
        rollingAnimActive = true;
        E.submitFakeKickDef(state, AI.chooseFakeKick(state, 'defense', d));
        playSoundForLastEvent();
        render();
        rollingAnimActive = false;
      }, 700);
    } else if (p === 'PUNT_OPTION' && E.isBot(state, state.offenseTeam)) {
      scheduleBot(() => {
        S.playDiceRoll();
        rollingAnimActive = true;
        E.resolvePunt(state, AI.choosePuntOption(state, d));
        playSoundForLastEvent();
        render();
        rollingAnimActive = false;
      }, 750);
    } else if (p === 'PENALTY_DECISION' && state.pendingPenalty && E.isBot(state, state.pendingPenalty.deciderTeam)) {
      scheduleBot(() => {
        S.playWhistle();
        E.applyPenaltyDecision(state, AI.choosePenaltyDecision(state, state.pendingPenalty, d));
        render();
      }, 750);
    } else if (p === 'PUNT_RETURN_CHOICE' && E.isBot(state, state.receivingTeam)) {
      scheduleBot(() => {
        const ownDist = state.receivingTeam === 'home' ? state.puntLandPos : 100 - state.puntLandPos;
        const doRet = AI.choosePuntReturn(state, ownDist, d) === 'return';
        if (doRet) S.playDiceRoll(); else S.playWhistle();
        rollingAnimActive = doRet;
        E.resolvePuntReturn(state, doRet);
        playSoundForLastEvent();
        render();
        rollingAnimActive = false;
      }, 800);
    } else if (p === 'PAT_CHOICE' && E.isBot(state, state.offenseTeam)) {
      scheduleBot(() => {
        const pat = AI.choosePAT(state, d);
        if (pat === '2pt') {
          S.playWhistle();
          E.startTwoPointConversion(state);
        } else {
          S.playDiceRoll();
          rollingAnimActive = true;
          E.resolveExtraPoint(state);
          playSoundForLastEvent();
        }
        render();
        rollingAnimActive = false;
      }, 900);
    } else if (p === 'BREAKAWAY_PROMPT' && E.isBot(state, state.offenseTeam)) {
      scheduleBot(() => {
        const keep = AI.chooseBreakawayKeepDown(state.breakawayAccumYards, d);
        E.resolveBreakawayChoice(state, keep);
        render();
      }, 800);
    } else if (p === 'PASS_CLOCK_BURN' && E.isBot(state, state.offenseTeam)) {
      scheduleBot(() => {
        const burn = AI.choosePassClockBurn(state, d);
        E.resolvePassClockBurn(state, burn);
        render();
      }, 650);
    } else if (p === 'HAIL_MARY_PROMPT' && E.isBot(state, state.offenseTeam)) {
      scheduleBot(() => {
        S.playDiceRoll();
        rollingAnimActive = true;
        E.resolveHailMary(state, true);
        playSoundForLastEvent();
        render();
        rollingAnimActive = false;
      }, 900);
    }
  }

  // ---- Playbook Chalkboard Modal (Animated SVG) ----
  function openPlaybook(side = 'offense', playId = null) {
    currentPbSide = side;
    currentPbPlayId = playId || (side === 'offense' ? OFFENSE_PLAYS[0].id : DEFENSE_PLAYS[0].id);
    updatePlaybookUI();
    $('playbook-modal').classList.remove('hidden');
    if (window.TutorialManager && window.TutorialManager.isActive()) {
      window.TutorialManager.onPlaybookViewed();
    }
  }

  function updatePlaybookUI() {
    document.querySelectorAll('.pb-tab').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.pbSide === currentPbSide);
    });

    const list = currentPbSide === 'offense' ? OFFENSE_PLAYS : DEFENSE_PLAYS;
    const sel = $('pb-selector');
    sel.innerHTML = '';
    list.forEach(p => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'pb-chip' + (p.id === currentPbPlayId ? ' active' : '');
      chip.textContent = p.name;
      chip.addEventListener('click', () => {
        S.playClick();
        currentPbPlayId = p.id;
        updatePlaybookUI();
      });
      sel.appendChild(chip);
    });

    const meta = currentPbSide === 'offense' ? OFFENSE_MAP[currentPbPlayId] : DEFENSE_MAP[currentPbPlayId];
    const pb = PLAYBOOK[currentPbPlayId];
    $('pb-title').textContent = meta.name;
    $('pb-subtitle').textContent = `${meta.subtitleEs} (${meta.subtitle}) · ${pb.titleEs}`;
    $('pb-what').textContent = pb.what;
    $('pb-how').textContent = pb.how;
    $('pb-when').textContent = pb.when;
    $('pb-strengths').textContent = pb.strengths;
    $('pb-weaknesses').textContent = pb.weaknesses;

    renderPlayDiagram(currentPbPlayId);
  }

  function renderPlayDiagram(playId) {
    const svg = $('pb-svg');
    const pb = PLAYBOOK[playId];
    const d = pb.diagram;

    // Build SVG defs (arrow markers) + field markings
    let html = `
      <defs>
        <marker id="arr-yellow" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
          <path d="M0,1 L7,4 L0,7 z" fill="#facc15" />
        </marker>
        <marker id="arr-blue" markerWidth="7" markerHeight="7" refX="5" refY="3.5" orient="auto">
          <path d="M0,0.8 L6,3.5 L0,6.2 z" fill="#38bdf8" />
        </marker>
        <marker id="arr-red" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
          <path d="M0,1 L7,4 L0,7 z" fill="#ef4444" />
        </marker>
        <marker id="arr-orange" markerWidth="7" markerHeight="7" refX="5" refY="3.5" orient="auto">
          <path d="M0,0.8 L6,3.5 L0,6.2 z" fill="#f97316" />
        </marker>
      </defs>
      <!-- Grass field stripes -->
      <rect x="0" y="0" width="400" height="230" fill="#154722" />
      <rect x="0" y="0" width="400" height="34" fill="#1a562a" />
      <rect x="0" y="68" width="400" height="34" fill="#1a562a" />
      <rect x="0" y="138" width="400" height="34" fill="#1a562a" />
      <!-- Yard lines & hashes -->
      <line x1="0" y1="38" x2="400" y2="38" stroke="#ffffff33" stroke-width="1" />
      <line x1="0" y1="88" x2="400" y2="88" stroke="#ffffff33" stroke-width="1" />
      <line x1="0" y1="188" x2="400" y2="188" stroke="#ffffff26" stroke-width="1" />
      <!-- Line of Scrimmage -->
      <line x1="0" y1="${d.los}" x2="400" y2="${d.los}" stroke="#38bdf8" stroke-width="2" stroke-dasharray="6 4" opacity="0.8" />
      <text x="8" y="${d.los - 4}" fill="#7dd3fc" font-size="8" font-weight="700" font-family="Inter, sans-serif">LOS</text>
    `;

    // Coverage Zones
    (d.zones || []).forEach(z => {
      html += `<ellipse cx="${z.cx}" cy="${z.cy}" rx="${z.rx}" ry="${z.ry}" fill="${z.color}" fill-opacity="0.18" stroke="${z.color}" stroke-width="1.5" stroke-dasharray="4 3" />`;
    });

    // Blocking lines (T-bars)
    (d.blocks || []).forEach(b => {
      const dx = b.x2 - b.x1;
      const dy = b.y2 - b.y1;
      const len = Math.hypot(dx, dy) || 1;
      const px = (-dy / len) * 6;
      const py = (dx / len) * 6;
      html += `
        <line x1="${b.x1}" y1="${b.y1}" x2="${b.x2}" y2="${b.y2}" stroke="#e2e8f0" stroke-width="2" opacity="0.85" />
        <line x1="${b.x2 - px}" y1="${b.y2 - py}" x2="${b.x2 + px}" y2="${b.y2 + py}" stroke="#e2e8f0" stroke-width="2.2" stroke-linecap="round" />
      `;
    });

    // Run paths (solid yellow)
    (d.runs || []).forEach(r => {
      html += `<path d="${r.d}" fill="none" stroke="${r.color}" stroke-width="${r.width}" stroke-linecap="round" class="route-anim" marker-end="url(#arr-yellow)" />`;
    });

    // Pass routes (dashed cyan / orange ball arc)
    (d.passes || []).forEach(p => {
      const isBall = p.color === '#f97316';
      const marker = isBall ? 'url(#arr-orange)' : p.color === '#facc15' ? 'url(#arr-yellow)' : 'url(#arr-blue)';
      html += `<path d="${p.d}" fill="none" stroke="${p.color}" stroke-width="${p.width}" stroke-linecap="round" ${p.dash ? `stroke-dasharray="${p.dash}"` : 'class="route-anim"'} marker-end="${marker}" />`;
    });

    // Blitz arrows (red)
    (d.blitz || []).forEach(bl => {
      const marker = bl.color === '#38bdf8' ? 'url(#arr-blue)' : 'url(#arr-red)';
      html += `<path d="${bl.d}" fill="none" stroke="${bl.color}" stroke-width="${bl.width}" stroke-linecap="round" class="route-anim" marker-end="${marker}" />`;
    });

    // Offense players (circles)
    (d.off || []).forEach(p => {
      const fill = p.star ? '#facc15' : '#1d6fe8';
      const stroke = p.star ? '#111' : '#fff';
      const textCol = p.star ? '#111' : '#fff';
      html += `
        <g>
          <circle cx="${p.x}" cy="${p.y}" r="${p.star ? 10 : 8.5}" fill="${fill}" stroke="${stroke}" stroke-width="1.6" />
          <text x="${p.x}" y="${p.y + 2.8}" text-anchor="middle" fill="${textCol}" font-size="6.4" font-weight="800" font-family="Inter, sans-serif">${p.role}</text>
        </g>
      `;
    });

    // Defense players (X / squares)
    (d.def || []).forEach(p => {
      const fill = p.star ? '#ef4444' : '#7f1d1d';
      const stroke = p.star ? '#fef08a' : '#fca5a5';
      html += `
        <g>
          <rect x="${p.x - 8.5}" y="${p.y - 8.5}" width="17" height="17" rx="4" fill="${fill}" stroke="${stroke}" stroke-width="1.4" />
          <text x="${p.x}" y="${p.y + 2.6}" text-anchor="middle" fill="#fff" font-size="6.2" font-weight="800" font-family="Inter, sans-serif">${p.role}</text>
        </g>
      `;
    });

    svg.innerHTML = html;
  }

  // ---- Timeout Modal ----
  function openTimeoutModal() {
    if (!state || !activeTimeoutTeam) return;
    const t = state.teams[activeTimeoutTeam];
    if (t.timeouts <= 0) return;

    $('to-modal-desc').textContent = `${state.teamNames[activeTimeoutTeam]} — Te quedan ${t.timeouts} tiempos muertos esta mitad.`;
    $('btn-to-refresh').disabled = t.deck.length + t.hand.length === 0;

    const list = $('to-discard-list');
    list.innerHTML = '';
    if (t.discard.length === 0) {
      list.innerHTML = `<span class="dice-empty-hint">Aún no hay cartas descartadas para recuperar.</span>`;
    } else {
      t.discard.slice().reverse().forEach(c => {
        const meta = c.side === 'offense' ? OFFENSE_MAP[c.playId] : DEFENSE_MAP[c.playId];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-sm btn-outline';
        btn.textContent = `+ ${meta.name}`;
        btn.addEventListener('click', () => {
          S.playWhistle();
          E.callTimeout(state, activeTimeoutTeam, 'recover', c.uid);
          $('timeout-modal').classList.add('hidden');
          render();
        });
        list.appendChild(btn);
      });
    }

    $('timeout-modal').classList.remove('hidden');
  }

  // ---- Game Over Modal ----
  function openGameOver() {
    const title = state.winner
      ? `🏆 ¡Victoria de ${state.teamNames[state.winner]}!`
      : '🤝 ¡Empate Final!';
    $('go-title').textContent = title;
    $('go-home-name').textContent = state.teamNames.home;
    $('go-away-name').textContent = state.teamNames.away;
    $('go-home-score').textContent = state.scores.home;
    $('go-away-score').textContent = state.scores.away;
    $('go-reason').textContent = state.endedReason;

    const sh = state.stats.home;
    const sa = state.stats.away;
    $('go-stats-table').innerHTML = `
      <tr><th>${state.teamNames.home}</th><th>Estadística</th><th>${state.teamNames.away}</th></tr>
      <tr><td>${sh.yards}</td><td>Yardas totales</td><td>${sa.yards}</td></tr>
      <tr><td>${sh.runYards}</td><td>Yardas carrera</td><td>${sa.runYards}</td></tr>
      <tr><td>${sh.passYards}</td><td>Yardas pase</td><td>${sa.passYards}</td></tr>
      <tr><td>${sh.firstDowns}</td><td>Primeros downs</td><td>${sa.firstDowns}</td></tr>
      <tr><td>${sh.tds}</td><td>Touchdowns</td><td>${sa.tds}</td></tr>
      <tr><td>${sh.fgs}</td><td>Field Goals</td><td>${sa.fgs}</td></tr>
      <tr><td>${sh.turnovers}</td><td>Pérdidas</td><td>${sa.turnovers}</td></tr>
      <tr><td>${sh.penalties}</td><td>Penalizaciones</td><td>${sa.penalties}</td></tr>
    `;
    $('gameover-modal').classList.remove('hidden');
  }

  // ---- Start Game Helper ----
  function startGame(config) {
    lastConfig = config;
    selectedHandCardUid = null;
    clearBotTimer();
    $('gameover-modal').classList.add('hidden');
    $('play-log').classList.add('hidden');
    state = E.createInitialState(config);
    showScreen('game-screen');
    S.playHorn();
    render();
  }

  // ---- Wire All Events ----
  function bindEvents() {
    // Segmented selectors on menu
    document.querySelectorAll('.segmented').forEach(seg => {
      seg.querySelectorAll('.seg-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          S.playClick();
          seg.querySelectorAll('.seg-btn').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
        });
      });
    });

    // Mode 1: 1P vs Bot
    $('btn-start-1p').addEventListener('click', () => {
      const diff = $('difficulty-selector').querySelector('.seg-btn.active').dataset.value;
      const side = $('team-side-selector').querySelector('.seg-btn.active').dataset.value;
      const diffLabel = diff === 'easy' ? 'FÁCIL' : diff === 'hard' ? 'DIFÍCIL' : 'MEDIO';
      startGame({
        mode: '1p',
        difficulty: diff,
        humanTeam: side,
        homeName: side === 'home' ? 'TÚ' : `BOT ${diffLabel}`,
        awayName: side === 'away' ? 'TÚ' : `BOT ${diffLabel}`,
      });
    });

    // Mode 2: 2P Pass & Play
    $('btn-start-2p').addEventListener('click', () => {
      startGame({
        mode: '2p',
        homeName: $('input-home-name').value || 'HOME',
        awayName: $('input-away-name').value || 'AWAY',
      });
    });

    // Mode 3: Online Coming Soon
    $('btn-online-info').addEventListener('click', () => {
      S.playClick();
      $('online-modal').classList.remove('hidden');
    });

    // Menu links
    $('btn-menu-playbook').addEventListener('click', () => {
      S.playClick();
      openPlaybook('offense', 'HB_DIVE');
    });
    $('btn-menu-dice').addEventListener('click', () => {
      S.playClick();
      openDiceInspector('R');
    });
    $('btn-menu-rules').addEventListener('click', () => {
      S.playClick();
      $('rules-modal').classList.remove('hidden');
    });
    $('btn-menu-sound').addEventListener('click', () => {
      const m = S.toggleMute();
      updateSoundButtons(m);
    });

    // Menu & HUD tutorial buttons
    $('btn-start-tutorial').addEventListener('click', () => {
      S.playClick();
      window.TutorialManager.start();
    });
    $('btn-hud-tutorial').addEventListener('click', () => {
      S.playClick();
      window.TutorialManager.start();
    });

    // In-game header buttons
    $('btn-open-dice').addEventListener('click', () => {
      S.playClick();
      openDiceInspector('R');
    });
    $('btn-open-playbook').addEventListener('click', () => {
      S.playClick();
      const side = state && state.phase === 'PLAY_SELECT_DEF' ? 'defense' : 'offense';
      openPlaybook(side);
    });
    $('btn-open-rules').addEventListener('click', () => {
      S.playClick();
      $('rules-modal').classList.remove('hidden');
    });
    $('btn-toggle-sound').addEventListener('click', () => {
      const m = S.toggleMute();
      updateSoundButtons(m);
    });
    $('btn-return-menu').addEventListener('click', () => {
      S.playClick();
      if (window.TutorialManager && window.TutorialManager.isActive()) {
        window.TutorialManager.exit(null);
      }
      clearBotTimer();
      E.clearForcedRolls();
      state = null;
      showScreen('menu-screen');
    });

    // Confirm selected card
    $('btn-confirm-card').addEventListener('click', () => {
      if (!state || !selectedHandCardUid) return;
      S.playCardFlip();
      const uid = selectedHandCardUid;
      selectedHandCardUid = null;
      if (state.phase === 'PLAY_SELECT_OFF') {
        E.selectOffenseCard(state, uid);
      } else if (state.phase === 'PLAY_SELECT_DEF') {
        E.selectDefenseCard(state, uid);
      }
      render();
    });

    // Timeout
    $('btn-call-timeout').addEventListener('click', () => {
      S.playClick();
      openTimeoutModal();
    });
    $('btn-to-refresh').addEventListener('click', () => {
      if (!state || !activeTimeoutTeam) return;
      S.playWhistle();
      E.callTimeout(state, activeTimeoutTeam, 'refresh');
      $('timeout-modal').classList.add('hidden');
      render();
    });

    // Privacy Shield
    $('btn-privacy-reveal').addEventListener('click', () => {
      if (!state) return;
      S.playClick();
      E.revealPassDevice(state);
      render();
    });

    // Log toggle
    $('btn-toggle-log').addEventListener('click', () => {
      S.playClick();
      $('play-log').classList.toggle('hidden');
      renderLog();
    });

    // Playbook tabs & replay animation
    document.querySelectorAll('.pb-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        S.playClick();
        currentPbSide = btn.dataset.pbSide;
        currentPbPlayId = currentPbSide === 'offense' ? OFFENSE_PLAYS[0].id : DEFENSE_PLAYS[0].id;
        updatePlaybookUI();
      });
    });
    $('btn-replay-anim').addEventListener('click', () => {
      S.playClick();
      renderPlayDiagram(currentPbPlayId);
    });

    // Generic modal close triggers
    document.querySelectorAll('[data-close]').forEach(el => {
      el.addEventListener('click', () => {
        S.playClick();
        const targetId = el.dataset.close;
        $(targetId).classList.add('hidden');
        if (targetId === 'dice-inspector-modal') stopAutoSpin();
      });
    });

    // 3D Dice Inspector buttons & pointer drag
    initDiceInspectorControls();

    // Game Over buttons
    $('btn-rematch').addEventListener('click', () => {
      if (lastConfig) startGame(lastConfig);
    });
    $('btn-go-menu').addEventListener('click', () => {
      S.playClick();
      $('gameover-modal').classList.add('hidden');
      clearBotTimer();
      state = null;
      showScreen('menu-screen');
    });

    // Close modals with Escape
    window.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        ['playbook-modal', 'rules-modal', 'timeout-modal', 'online-modal', 'dice-inspector-modal'].forEach(id => {
          $(id).classList.add('hidden');
        });
        stopAutoSpin();
      }
    });
  }

  // ---- 3D Dice Inspector Logic ----
  function getSpecialFaceLabel(dieId, val) {
    if (dieId === 'P') {
      const map = {
        X: 'Jugada rota (0 yds)',
        BREAKAWAY: 'Avanzas y relanzas',
        T: '¿Turnover? (tira REF)',
        FLAG: '¿Falta? (REF+PEN)',
        HAIL: 'Hail Mary (últ. jug.)',
        MARY: 'Hail Mary (últ. jug.)',
      };
      return map[val] || '';
    }
    if (dieId === 'REF') {
      const map = {
        O: 'Falta del Ataque',
        D: 'Falta de Defensa',
        T: 'Turnover confirmado',
        X: 'Bloqueo (en PAT/FG)',
        HAIL: 'Hail Mary (con Mary)',
        MARY: 'Hail Mary (con Hail)',
      };
      return map[val] || '';
    }
    if (dieId === 'PEN') {
      if (val === '5A') return '5 yds + 1st Down Def.';
      return `${val} yardas`;
    }
    return `1/6 (16.7%)`;
  }

  function applyCubeTransform(smooth = false) {
    const cube = $('cube-3d');
    if (!cube) return;
    cube.classList.toggle('smooth-snap', smooth);
    cube.style.transform = `rotateX(${cubeRotX}deg) rotateY(${cubeRotY}deg)`;
  }

  function stopAutoSpin() {
    cubeAutoSpin = false;
    if (cubeSpinRaf) {
      cancelAnimationFrame(cubeSpinRaf);
      cubeSpinRaf = null;
    }
    const btn = $('btn-dice-autospin');
    if (btn) btn.classList.remove('active-spin');
  }

  function spinStep() {
    if (!cubeAutoSpin) return;
    if (!cubeDragging) {
      cubeRotY += 0.55;
      cubeRotX = -18 + Math.sin(cubeRotY * 0.015) * 14;
      applyCubeTransform(false);
    }
    cubeSpinRaf = requestAnimationFrame(spinStep);
  }

  function toggleAutoSpin() {
    if (cubeAutoSpin) {
      stopAutoSpin();
    } else {
      cubeAutoSpin = true;
      $('btn-dice-autospin').classList.add('active-spin');
      cubeSpinRaf = requestAnimationFrame(spinStep);
    }
  }

  function snapCubeToFace(faceIdx, extraSpin = false) {
    inspectorFaceIdx = faceIdx;
    const [tx, ty] = FACE_SNAP_ANGLES[faceIdx] || [0, 0];
    if (extraSpin) {
      cubeRotX = tx + 360 * (1 + Math.floor(Math.random() * 2));
      cubeRotY = ty + 360 * (1 + Math.floor(Math.random() * 2));
    } else {
      cubeRotX = tx;
      cubeRotY = ty;
    }
    applyCubeTransform(true);
    $('di-faces-grid').querySelectorAll('.di-face-btn').forEach((b, i) => {
      b.classList.toggle('active', i === faceIdx);
    });
  }

  function testRollInspectorCube() {
    stopAutoSpin();
    S.playDiceRoll();
    const target = Math.floor(Math.random() * 6);
    // Quick wind-up offset so repeated clicks visibly spin
    cubeRotX = cubeRotX % 360;
    cubeRotY = cubeRotY % 360;
    applyCubeTransform(false);
    void $('cube-3d').offsetWidth;
    snapCubeToFace(target, true);
  }

  function renderInspectorStrip() {
    const strip = $('dice-sel-strip');
    strip.innerHTML = '';
    DICE_ORDER.forEach(id => {
      const def = DICE_DEFS[id];
      const shortChipName = def.name
        .replace('Dado de ', '')
        .replace(' (Negro)', '')
        .replace('Penalización', 'Penaliz.');
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'die-chip' + (id === inspectorDieId ? ' active' : '');
      chip.innerHTML = `<span class="die-chip-dot ${def.badgeClass}"></span><span>${shortChipName}</span>`;
      chip.addEventListener('click', () => {
        S.playClick();
        selectInspectorDie(id);
      });
      strip.appendChild(chip);
    });
  }

  function selectInspectorDie(dieId) {
    inspectorDieId = dieId;
    inspectorFaceIdx = 0;
    const def = DICE_DEFS[dieId];
    const info = DICE_INFO[dieId] || { cat: 'Dado', desc: '' };

    renderInspectorStrip();
    $('di-name').textContent = def.name.startsWith('Dado') ? def.name : `Dado ${def.name}`;
    $('di-category').textContent = info.cat;
    $('di-desc').textContent = info.desc;

    // Update 6 cube faces
    const cube = $('cube-3d');
    cube.querySelectorAll('.cube-face').forEach((faceEl, idx) => {
      faceEl.className = `cube-face ${['face-front', 'face-right', 'face-back', 'face-left', 'face-top', 'face-bottom'][idx]} ${def.cssClass}`;
      faceEl.innerHTML = formatDieFaceValue(dieId, def.faces[idx]);
    });

    // Stats pills
    const statsEl = $('di-stats');
    if (def.kind === 'yardage' || def.kind === 'defense') {
      const sum = def.faces.reduce((a, b) => a + b, 0);
      const avg = (sum / def.faces.length).toFixed(2);
      const min = Math.min(...def.faces);
      const max = Math.max(...def.faces);
      statsEl.innerHTML = `
        <div class="di-stat-pill"><span>Media</span><strong>${avg >= 0 ? '+' : ''}${avg} yds</strong></div>
        <div class="di-stat-pill"><span>Mínimo</span><strong>${min} yds</strong></div>
        <div class="di-stat-pill"><span>Máximo</span><strong>${max >= 0 ? '+' : ''}${max} yds</strong></div>
      `;
    } else {
      statsEl.innerHTML = `
        <div class="di-stat-pill"><span>Tipo</span><strong>Dado Especial</strong></div>
        <div class="di-stat-pill"><span>Caras</span><strong>6 símbolos</strong></div>
        <div class="di-stat-pill"><span>Prob./cara</span><strong>16.7%</strong></div>
      `;
    }

    // 6 clickable face buttons
    const grid = $('di-faces-grid');
    grid.innerHTML = '';
    def.faces.forEach((val, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'di-face-btn' + (idx === 0 ? ' active' : '');
      const valText = val === 'BREAKAWAY' ? '⚡' : val === 'FLAG' ? '🚩' : val === 'NORMAL' ? 'OK' : val === 'NONE' ? '—' : val;
      btn.innerHTML = `<span class="di-face-val">${valText}</span><span class="di-face-sub">${getSpecialFaceLabel(dieId, val)}</span>`;
      btn.addEventListener('click', () => {
        S.playClick();
        stopAutoSpin();
        cubeRotX = cubeRotX % 360;
        cubeRotY = cubeRotY % 360;
        applyCubeTransform(false);
        void $('cube-3d').offsetWidth;
        snapCubeToFace(idx, false);
      });
      grid.appendChild(btn);
    });

    // Give a nice 3/4 isometric view initially
    cubeRotX = -20;
    cubeRotY = 30;
    applyCubeTransform(true);
  }

  function openDiceInspector(dieId = 'R') {
    selectInspectorDie(dieId);
    $('dice-inspector-modal').classList.remove('hidden');
  }

  function initDiceInspectorControls() {
    const stage = $('cube-stage');
    stage.addEventListener('pointerdown', e => {
      cubeDragging = true;
      cubeDragLastX = e.clientX;
      cubeDragLastY = e.clientY;
      stage.setPointerCapture?.(e.pointerId);
      $('cube-3d').classList.remove('smooth-snap');
    });
    stage.addEventListener('pointermove', e => {
      if (!cubeDragging) return;
      const dx = e.clientX - cubeDragLastX;
      const dy = e.clientY - cubeDragLastY;
      cubeDragLastX = e.clientX;
      cubeDragLastY = e.clientY;
      cubeRotY += dx * 0.75;
      cubeRotX -= dy * 0.75;
      applyCubeTransform(false);
    });
    const endDrag = () => { cubeDragging = false; };
    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('pointercancel', endDrag);

    $('btn-dice-test-roll').addEventListener('click', testRollInspectorCube);
    $('btn-dice-autospin').addEventListener('click', () => {
      S.playClick();
      toggleAutoSpin();
    });
  }

  function updateSoundButtons(muted) {
    $('btn-toggle-sound').textContent = muted ? '🔇' : '🔊';
    $('btn-menu-sound').textContent = muted ? '🔇 Sonido: OFF' : '🔊 Sonido: ON';
  }

  // ---- Boot ----
  function init() {
    buildYardLines();
    buildLedDigits();
    bindEvents();
    updateSoundButtons(S.isMuted());
    // Expose clean API for TutorialManager
    window.GameUI = {
      startTutorialState(cfg) {
        selectedHandCardUid = null;
        clearBotTimer();
        $('gameover-modal').classList.add('hidden');
        $('play-log').classList.add('hidden');
        state = E.createInitialState(cfg);
        showScreen('game-screen');
        S.playWhistle();
      },
      getState() { return state; },
      render,
      openPlaybook,
      startQuickEasyMatch() {
        startGame({
          mode: '1p',
          difficulty: 'easy',
          humanTeam: 'home',
          homeName: 'TÚ',
          awayName: 'BOT FÁCIL',
        });
      },
      returnToMenu() {
        clearBotTimer();
        E.clearForcedRolls();
        state = null;
        showScreen('menu-screen');
      },
    };
  }

  document.addEventListener('DOMContentLoaded', init);
})();
