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
    TEAM_DICE_IDS,
    DEFAULT_TEAM,
    NFL_TEAMS,
    NFL_DIVISIONS,
    getTeamById,
    getRandomNflTeam,
    getTeamDieFaces,
  } = window.GAME_DATA;

  const E = window.GameEngine;
  const AI = window.BotAI;
  const S = window.SoundEngine;
  const ONL = window.OnlineManager;

  let state = null;
  let lastConfig = null;
  let selectedHandCardUid = null;
  let botTimer = null;
  let calloutTimer = null;
  let rollingAnimActive = false;
  let currentPbSide = 'offense';
  let currentPbPlayId = 'HB_DIVE';
  let activeTimeoutTeam = null;

  // Interactive Dice Roll Mode ('all' | 'one') & Step-by-Step Staging
  const ROLL_MODE_KEY = 'fg_roll_mode_v1';
  let rollMode = (() => {
    try {
      const saved = localStorage.getItem(ROLL_MODE_KEY);
      return saved === 'one' ? 'one' : 'all';
    } catch (_) {
      return 'all';
    }
  })();
  let activeStage = null;
  let rollAnimLock = false;
  let rollTimers = [];
  let rollIntervals = [];

  function setRollMode(mode) {
    rollMode = mode === 'one' ? 'one' : 'all';
    try { localStorage.setItem(ROLL_MODE_KEY, rollMode); } catch (_) {}
    renderDicePanel();
  }

  function clearRollTimers() {
    rollTimers.forEach(id => clearTimeout(id));
    rollIntervals.forEach(id => clearInterval(id));
    rollTimers = [];
    rollIntervals = [];
    rollAnimLock = false;
  }

  function resetDiceStage() {
    clearRollTimers();
    activeStage = null;
    if (E && E.clearStagedRolls) E.clearStagedRolls();
  }

  function ensureRollModeBar() {
    const tray = $('dice-tray');
    if (!tray || !tray.parentElement) return null;
    let bar = $('roll-mode-bar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'roll-mode-bar';
      bar.className = 'roll-mode-bar';
      bar.innerHTML = `
        <span class="rmb-label">Modo tirada:</span>
        <div class="rmb-toggle" role="group" aria-label="Modo de lanzamiento de dados">
          <button type="button" class="rmb-btn" data-roll-mode="all">⚡ Todos</button>
          <button type="button" class="rmb-btn" data-roll-mode="one">👆 Uno a uno</button>
        </div>
        <span class="rmb-hint"></span>
      `;
      tray.parentElement.insertBefore(bar, tray);
      bar.querySelectorAll('.rmb-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          S.playClick();
          setRollMode(btn.dataset.rollMode);
        });
      });
    }
    bar.querySelectorAll('.rmb-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.rollMode === rollMode);
    });
    const hint = bar.querySelector('.rmb-hint');
    if (hint) {
      hint.textContent = activeStage
        ? 'Toca cualquier dado para elegir el orden'
        : (rollMode === 'one' ? 'Elige el orden tocando cada dado' : 'Lanza todos en cascada 3D');
    }
    return bar;
  }

  function getDiePoolOwner(dieId) {
    if (!state) return null;
    if (dieId === 'D') return E.oppOf(state.offenseTeam);
    if (DICE_DEFS[dieId] && DICE_DEFS[dieId].kind === 'yardage') return state.offenseTeam;
    return null;
  }

  function getDieMood(dieId, value, ownerTeam = null) {
    if (dieId === 'P') {
      if (value === 'BREAKAWAY' || value === 'HAIL' || value === 'MARY') return 'gold';
      if (value === 'X' || value === 'T' || value === 'FLAG') return 'danger';
      return 'normal';
    }
    if (dieId === 'REF') {
      if (value === 'T' || value === 'X' || value === 'O') return 'danger';
      if (value === 'D' || value === 'HAIL' || value === 'MARY') return 'good';
      return 'normal';
    }
    if (dieId === 'PEN') {
      if (value === '15') return 'danger';
      return 'normal';
    }
    if (dieId === 'D') {
      if (value <= -4) return 'danger';
      if (value >= 0) return 'good';
      return 'normal';
    }
    if (dieId === 'D20') {
      if (value === 20) return 'gold';
      if (value >= 15) return 'good';
      if (value <= 4) return 'danger';
      return 'normal';
    }
    if (typeof value === 'number' && DICE_DEFS[dieId]) {
      const faces = getTeamDieFaces(ownerTeam || 'DEFAULT', dieId);
      const maxVal = Math.max(...faces);
      if (value === maxVal && maxVal >= 7) return 'gold';
      if (value === maxVal) return 'good';
    }
    return 'normal';
  }

  function makeStageKey() {
    if (!state) return '';
    return [
      state.phase,
      state.half,
      state.down,
      state.ballPos,
      state.offenseTeam,
      state.breakawayActive ? 1 : 0,
      state.breakawayStreak || 0,
      state.pendingDicePool ? state.pendingDicePool.join(',') : '',
      state.selectedOffCard ? state.selectedOffCard.uid : '',
      state.selectedDefCard ? state.selectedDefCard.uid : '',
    ].join('|');
  }

  function buildStageForCurrentPhase() {
    if (!state) return null;
    if (state.phase === 'READY_TO_ROLL' && state.pendingDicePool && state.pendingDicePool.length > 0) {
      return {
        key: makeStageKey(),
        label: state.breakawayActive ? 'BREAKAWAY' : 'JUGADA',
        canShowPartialYards: true,
        items: state.pendingDicePool.map(dieId => ({
          dieId,
          ownerTeam: getDiePoolOwner(dieId),
          rolled: false,
          value: null,
          animState: 'idle',
          mood: 'normal',
        })),
        commitFn: () => E.rollPlayDice(state),
      };
    }
    if (state.phase === 'PENALTY_ROLL') {
      return {
        key: makeStageKey(),
        label: 'PENALIZACIÓN',
        canShowPartialYards: false,
        items: ['REF', 'PEN'].map(dieId => ({
          dieId, ownerTeam: null, rolled: false, value: null, animState: 'idle', mood: 'normal',
        })),
        commitFn: () => E.resolvePenaltyCheck(state),
      };
    }
    if (state.phase === 'CHALLENGE_ROLL') {
      const pool = state.optRules && state.optRules.turnovers ? ['REF', 'PEN'] : ['REF'];
      return {
        key: makeStageKey(),
        label: '¿TURNOVER?',
        canShowPartialYards: false,
        items: pool.map(dieId => ({
          dieId, ownerTeam: null, rolled: false, value: null, animState: 'idle', mood: 'normal',
        })),
        commitFn: () => E.resolveTurnoverCheck(state),
      };
    }
    return null;
  }

  function createManualStage(label, dieIds, ownerOverride, canShowPartialYards, commitFn) {
    clearRollTimers();
    activeStage = {
      key: makeStageKey(),
      manual: true,
      label,
      canShowPartialYards,
      items: dieIds.map(dieId => {
        const isTeamDie = TEAM_DICE_IDS && TEAM_DICE_IDS.includes(dieId);
        const owner = !isTeamDie
          ? null
          : (ownerOverride !== undefined ? ownerOverride : getDiePoolOwner(dieId));
        return {
          dieId,
          ownerTeam: owner,
          rolled: false,
          value: null,
          animState: 'idle',
          mood: 'normal',
        };
      }),
      commitFn,
    };
    renderDicePanel();
  }

  function startSpecialRoll(label, dieIds, ownerOverride, canShowPartialYards, commitFn) {
    createManualStage(label, dieIds, ownerOverride, canShowPartialYards, commitFn);
    if (rollMode === 'all' && activeStage) {
      const allIdxs = activeStage.items.map((_, i) => i);
      launchStageIndices(allIdxs);
    }
  }

  function computeStageSummary(stage) {
    if (!stage) return null;
    const rolledItems = stage.items.filter(it => it.rolled);
    const pendingCount = stage.items.length - rolledItems.length;
    if (rolledItems.length === 0) return null;

    if (!stage.canShowPartialYards) {
      const parts = rolledItems.map(it => `${DICE_DEFS[it.dieId] ? DICE_DEFS[it.dieId].short : it.dieId}: ${it.value}`);
      return {
        label: `${stage.label} (${rolledItems.length}/${stage.items.length})`,
        breakdown: `${parts.join(' · ')}${pendingCount > 0 ? ` — Faltan ${pendingCount} dado(s)` : ''}`,
      };
    }

    const yardItems = rolledItems.filter(it => it.dieId === 'D20' || (DICE_DEFS[it.dieId] && DICE_DEFS[it.dieId].kind === 'yardage'));
    const defItems = rolledItems.filter(it => it.dieId === 'D');
    const offSum = yardItems.reduce((s, it) => s + it.value, 0);
    const defVal = defItems.length > 0 ? Math.min(...defItems.map(it => it.value)) : 0;
    const breakBonus = (state.phase === 'READY_TO_ROLL' && state.breakawayActive) ? (state.breakawayAccumYards || 0) : 0;
    const net = offSum + defVal + breakBonus;

    const pDie = rolledItems.find(it => it.dieId === 'P');
    const refDie = rolledItems.find(it => it.dieId === 'REF');
    const pNote = pDie ? ` · P: ${pDie.value}` : '';
    const refNote = refDie ? ` · REF: ${refDie.value}` : '';
    const dNote = defItems.length > 1 ? ` (peor D: ${defVal})` : (defItems.length === 1 ? ` · D: ${defVal}` : '');
    const remNote = pendingCount > 0 ? ` — Faltan ${pendingCount} dado(s)` : ' — Resolviendo...';
    return {
      label: `${stage.label}: ${net >= 0 ? '+' : ''}${net} YDS (${rolledItems.length}/${stage.items.length})`,
      breakdown: `Yardas: ${offSum}${dNote}${pNote}${refNote}${remNote}`,
    };
  }

  function renderStageDiceTray(stage, tray) {
    tray.innerHTML = '';
    stage.items.forEach((item, idx) => {
      const wrapper = document.createElement('div');
      const isClickable = !item.rolled && !rollAnimLock;
      const cls = ['die-cube'];
      if (item.dieId === 'D20') cls.push('die-d20');
      else cls.push(DICE_DEFS[item.dieId].cssClass);

      if (!item.rolled && item.animState !== 'rolling') {
        cls.push('preview');
        if (isClickable) cls.push('clickable-die');
      } else if (item.animState === 'rolling') {
        cls.push('rolling-3d');
      } else if (item.animState === 'landed') {
        cls.push('landed');
        if (item.mood && item.mood !== 'normal') cls.push(`land-${item.mood}`);
      }

      wrapper.className = cls.join(' ');
      wrapper.dataset.stageIdx = String(idx);
      const labelTxt = item.dieId === 'D20' ? 'd20' : DICE_DEFS[item.dieId].short;
      wrapper.title = item.rolled
        ? `${DICE_DEFS[item.dieId] ? DICE_DEFS[item.dieId].name : 'd20'}: ${item.value}`
        : `Click para lanzar ${DICE_DEFS[item.dieId] ? DICE_DEFS[item.dieId].name : 'd20'}`;
      wrapper.innerHTML = (item.rolled || item.animState === 'rolling')
        ? (item.dieId === 'D20' ? `<span>${item.value ?? '?'}</span>` : formatDieFaceValue(item.dieId, item.value))
        : `<span class="die-face-text-sm">${labelTxt}</span>`;

      if (isClickable) {
        wrapper.addEventListener('click', () => {
          launchStageIndices([idx]);
        });
      }
      tray.appendChild(wrapper);
    });
  }

  function launchStageIndices(indices) {
    if (!activeStage || rollAnimLock) return;
    const valid = indices.filter(i => activeStage.items[i] && !activeStage.items[i].rolled);
    if (valid.length === 0) return;

    const stage = activeStage;
    rollAnimLock = true;
    const tray = $('dice-tray');

    // Roll authoritative values up-front (respecting team dice & tutorial forcedRolls)
    valid.forEach(idx => {
      const it = stage.items[idx];
      const rolled = it.dieId === 'D20'
        ? E.rollD20()
        : E.rollSinglePreviewDie(it.dieId, it.ownerTeam, state);
      it.value = rolled.value;
      it.animState = 'rolling';
      it.mood = getDieMood(it.dieId, it.value, it.ownerTeam);
    });

    if (valid.length === 1) S.playSingleDieRoll();
    else S.playDiceRoll();

    // Update controls disabled visual immediately while tumbling
    document.querySelectorAll('#context-controls button').forEach(b => { b.disabled = true; });
    renderStageDiceTray(stage, tray);

    const isCascade = valid.length > 1;
    let landedCount = 0;

    valid.forEach((idx, order) => {
      const it = stage.items[idx];
      const dieEl = tray.querySelector(`[data-stage-idx="${idx}"]`);
      const faces = it.dieId === 'D20'
        ? [1, 4, 7, 10, 12, 15, 18, 20]
        : getTeamDieFaces(it.ownerTeam || 'DEFAULT', it.dieId);

      const cycleMs = 55;
      const landDelay = isCascade ? (360 + order * 115) : 410;

      const intId = setInterval(() => {
        const elNow = tray.querySelector(`[data-stage-idx="${idx}"]`);
        if (!elNow || !activeStage || activeStage !== stage) { clearInterval(intId); return; }
        const rnd = faces[Math.floor(Math.random() * faces.length)];
        elNow.innerHTML = it.dieId === 'D20' ? `<span>${rnd}</span>` : formatDieFaceValue(it.dieId, rnd);
      }, cycleMs);
      rollIntervals.push(intId);

      if (dieEl && isCascade) {
        dieEl.style.animationDelay = `${order * 70}ms`;
      }

      const tId = setTimeout(() => {
        clearInterval(intId);
        if (!activeStage || activeStage !== stage) return;
        it.rolled = true;
        it.animState = 'landed';
        S.playDieLand(it.mood);

        const elNow = tray.querySelector(`[data-stage-idx="${idx}"]`);
        if (elNow) {
          elNow.classList.remove('rolling-3d', 'preview', 'clickable-die');
          elNow.classList.add('landed');
          if (it.mood && it.mood !== 'normal') elNow.classList.add(`land-${it.mood}`);
          elNow.style.animationDelay = '0ms';
          elNow.innerHTML = it.dieId === 'D20' ? `<span>${it.value}</span>` : formatDieFaceValue(it.dieId, it.value);
        }

        landedCount += 1;
        if (landedCount === valid.length) {
          const allDone = stage.items.every(x => x.rolled);
          if (allDone) {
            const pauseId = setTimeout(() => {
              if (!activeStage || activeStage !== stage) return;
              const staged = stage.items.map(x => ({
                dieId: x.dieId,
                ownerTeam: x.ownerTeam,
                value: x.value,
              }));
              const commit = stage.commitFn;
              clearRollTimers();
              activeStage = null;
              E.setStagedRolls(staged);
              try {
                commit();
              } finally {
                E.clearStagedRolls();
              }
              playSoundForLastEvent();
              render();
              if (state && state.mode === 'online') syncOnlineAfterAction();
            }, isCascade ? 220 : 280);
            rollTimers.push(pauseId);
          } else {
            rollAnimLock = false;
            renderDicePanel();
          }
        }
      }, landDelay);
      rollTimers.push(tId);
    });
  }

  function runQuickAnimatedRoll(actionFn) {
    S.playDiceRoll();
    rollingAnimActive = true;
    actionFn();
    playSoundForLastEvent();
    render();
    rollingAnimActive = false;
  }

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
  let inspectorTeamId = 'DEFAULT';
  let inspectorFaceIdx = 0;
  let cubeRotX = -20;
  let cubeRotY = 30;
  let cubeDragging = false;
  let cubeDragLastX = 0;
  let cubeDragLastY = 0;
  let cubeAutoSpin = false;
  let cubeSpinRaf = null;

  // Optional Rules (persisted in localStorage)
  const OPT_RULES_KEY = 'fg_opt_rules_v1';
  const DEFAULT_OPT_RULES = {
    turnovers: false,
    breakawayTD: false,
    squibKick: false,
    advancedBrokenPlays: false,
    d20SpecialTeams: false,
  };
  let optRules = loadOptRules();
  let timeoutModalMode = 'call'; // 'call' | 'respond' | 'stop_run_burn' | 'stop_pass_burn'

  function loadOptRules() {
    try {
      const raw = localStorage.getItem(OPT_RULES_KEY);
      if (raw) return { ...DEFAULT_OPT_RULES, ...JSON.parse(raw) };
    } catch (_) {}
    return { ...DEFAULT_OPT_RULES };
  }
  function saveOptRules() {
    try {
      localStorage.setItem(OPT_RULES_KEY, JSON.stringify(optRules));
    } catch (_) {}
    updateOptRulesBadges();
  }
  function countActiveOptRules() {
    return Object.values(optRules).filter(Boolean).length;
  }
  function updateOptRulesBadges() {
    const n = countActiveOptRules();
    const mEl = $('menu-opt-count');
    const tEl = $('ts-opt-count');
    if (mEl) mEl.textContent = String(n);
    if (tEl) tEl.textContent = String(n);
  }

  // Tryhard Dice Comparator state
  let cmpState = {
    dieId: 'G',
    confFilter: 'ALL',
    divFilter: 'ALL',
    sortBy: 'best',
    search: '',
  };

  // NFL Team Selection Modal state
  let tsState = {
    mode: '1p',
    difficulty: 'medium',
    humanTeam: 'home',
    homeTeamId: 'KC',
    awayTeamId: 'PHI',
    randomNpc: false,
    activeSlot: 'home',
    confFilter: 'ALL',
    divFilter: 'ALL',
    sortBy: 'ovr',
    search: '',
  };

  // Shortcut DOM getter
  const $ = id => document.getElementById(id);

  // ---- Init Static Board Elements (Authentic Tabletop Yard Lines & Hash Marks) ----
  function buildYardLines() {
    const layer = $('yard-lines-layer');
    layer.innerHTML = '';
    for (let y = 5; y < 100; y += 5) {
      const line = document.createElement('div');
      line.className = 'yard-line' + (y === 50 ? ' mid' : y % 10 === 0 ? '' : ' minor');
      line.style.left = `${y}%`;
      layer.appendChild(line);

      if (y % 10 === 0) {
        const num = y <= 50 ? y : 100 - y;
        const label = y < 50 ? `◄${num}` : y > 50 ? `${num}►` : '50';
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
    // 1-yard hash ticks along top sideline, CENTER midline, and bottom sideline (like real board)
    for (let y = 1; y < 100; y++) {
      if (y % 5 === 0) continue;
      ['top', 'mid', 'bot'].forEach(pos => {
        const h = document.createElement('div');
        h.className = `yard-hash ${pos}`;
        h.style.left = `${y}%`;
        layer.appendChild(h);
      });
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

  function renderDieCube(dieId, value = null, isPreview = false, isRolling = false, animDelayMs = 0, ownerTeam = null) {
    const mood = (!isPreview && value !== null) ? getDieMood(dieId, value, ownerTeam) : 'normal';
    if (dieId === 'D20') {
      const cls = ['die-cube', 'die-d20'];
      if (isPreview) cls.push('preview');
      if (isRolling) cls.push('rolling-3d');
      else if (!isPreview && mood !== 'normal') cls.push(`land-${mood}`);
      const style = isRolling && animDelayMs > 0 ? ` style="animation-delay:${animDelayMs}ms"` : '';
      return `<div class="${cls.join(' ')}"${style} title="Dado d20">${isPreview ? '<span class="die-face-text-sm">d20</span>' : `<span>${value}</span>`}</div>`;
    }
    const def = DICE_DEFS[dieId];
    const cls = ['die-cube', def.cssClass];
    if (isPreview) cls.push('preview');
    if (isRolling) cls.push('rolling-3d');
    else if (!isPreview && mood !== 'normal') cls.push(`land-${mood}`);
    const style = isRolling && animDelayMs > 0 ? ` style="animation-delay:${animDelayMs}ms"` : '';
    const content = isPreview
      ? `<span class="die-face-text-sm">${def.short}</span>`
      : formatDieFaceValue(dieId, value);
    return `<div class="${cls.join(' ')}"${style} title="${def.name}">${content}</div>`;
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
        renderSideDicePanels();
      });
    }

    return card;
  }

  function applyTeamThemes(curState) {
    const screen = $('game-screen');
    if (!curState || !curState.teamProfiles) {
      screen.style.removeProperty('--home-primary');
      screen.style.removeProperty('--home-secondary');
      screen.style.removeProperty('--home-text');
      screen.style.removeProperty('--home-hud-text');
      screen.style.removeProperty('--away-primary');
      screen.style.removeProperty('--away-secondary');
      screen.style.removeProperty('--away-text');
      screen.style.removeProperty('--away-hud-text');
      return;
    }
    const hp = curState.teamProfiles.home;
    const ap = curState.teamProfiles.away;

    if (hp.id === 'DEFAULT') {
      screen.style.setProperty('--home-primary', '#1565c0');
      screen.style.setProperty('--home-secondary', '#10509c');
      screen.style.setProperty('--home-text', '#ffffff');
      screen.style.setProperty('--home-hud-text', '#7cc0ff');
    } else {
      screen.style.setProperty('--home-primary', hp.colors.primary);
      screen.style.setProperty('--home-secondary', hp.colors.secondary);
      screen.style.setProperty('--home-text', hp.colors.text || '#ffffff');
      screen.style.setProperty('--home-hud-text', lightenHex(hp.colors.primary, 0.45));
    }

    if (ap.id === 'DEFAULT') {
      screen.style.setProperty('--away-primary', '#e6b119');
      screen.style.setProperty('--away-secondary', '#b88708');
      screen.style.setProperty('--away-text', '#1c1917');
      screen.style.setProperty('--away-hud-text', '#fdd835');
    } else {
      screen.style.setProperty('--away-primary', ap.colors.primary);
      screen.style.setProperty('--away-secondary', ap.colors.secondary);
      screen.style.setProperty('--away-text', ap.colors.text || '#ffffff');
      screen.style.setProperty('--away-hud-text', lightenHex(ap.colors.primary, 0.45));
    }

    $('hud-home-box').title = `${hp.city} ${hp.name} — OVR ${hp.ratings.ovr} (DEF ${hp.ratings.def} / RUN ${hp.ratings.run} / PASS ${hp.ratings.pass})`;
    $('hud-away-box').title = `${ap.city} ${ap.name} — OVR ${ap.ratings.ovr} (DEF ${ap.ratings.def} / RUN ${ap.ratings.run} / PASS ${ap.ratings.pass})`;
  }

  function lightenHex(hex, factor = 0.4) {
    const clean = (hex || '#ffffff').replace('#', '');
    if (clean.length !== 6) return '#ffffff';
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    const nr = Math.round(r + (255 - r) * factor);
    const ng = Math.round(g + (255 - g) * factor);
    const nb = Math.round(b + (255 - b) * factor);
    return `rgb(${nr}, ${ng}, ${nb})`;
  }

  // ---- Online Broadcast & State Sync Helpers ----
  let onlinePickSlot = null; // 'home' | 'away' when picking NFL team for an online room
  let pendingOnlineCodeForJoin = null;

  function syncOnlineAfterAction() {
    if (!state || state.mode !== 'online' || !ONL || !ONL.isActive()) return;
    if (ONL.getRole() === 'spectator') return;
    ONL.pushState(state);
  }

  function updateOnlineBroadcastBar() {
    const bar = $('tv-broadcast-bar');
    const screen = $('game-screen');
    const isOnline = !!(state && state.mode === 'online' && ONL && ONL.isActive());
    const isSpec = isOnline && ONL.getRole() === 'spectator';

    bar.classList.toggle('hidden', !isOnline);
    screen.classList.toggle('tv-spectator-mode', isSpec);
    if (!isOnline) return;

    const room = ONL.getRoom();
    const pres = ONL.getPresence();
    const role = ONL.getRole();
    const roleEl = $('onl-hud-role');
    if (role === 'spectator') {
      roleEl.textContent = '📺 MODO TV (ESPECTADOR)';
      roleEl.className = 'tvb-role-pill role-tv';
    } else {
      roleEl.textContent = `🌐 ${role === 'home' ? 'HOME' : 'AWAY'} · ${state.teamNames[role]}`;
      roleEl.className = `tvb-role-pill role-${role}`;
    }
    $('onl-hud-code').textContent = room ? room.code : '------';
    const specCount = pres.spectators || 0;
    $('onl-hud-viewers').textContent = `👁 ${specCount} ${specCount === 1 ? 'espectador' : 'espectadores'}`;
  }

  function getOnlineWaitLabel() {
    if (!state || state.mode !== 'online') return '';
    const acting = ONL.getOnlineActingTeam(state);
    if (acting === 'home' || acting === 'away') {
      return `${state.teamNames[acting]} (${acting.toUpperCase()})`;
    }
    return 'los jugadores';
  }

  function describeOnlinePhaseForTV() {
    if (!state) return 'Esperando...';
    const p = state.phase;
    const offName = state.teamNames[state.offenseTeam];
    const defName = state.teamNames[E.oppOf(state.offenseTeam)];
    const map = {
      COIN_TOSS: '🪙 Sorteo inicial (RFL Coin)',
      KICKOFF_CHOICE: `🦵 ${state.teamNames[state.kickingTeam]} prepara el Kickoff`,
      KICKOFF_RETURN_CHOICE: `🏃 ${state.teamNames[state.receivingTeam]} decide si retorna`,
      PLAY_SELECT_OFF: `🃏 ${offName} eligiendo jugada de ataque...`,
      PLAY_SELECT_DEF: `🛡️ ${defName} eligiendo defensa...`,
      READY_TO_ROLL: state.breakawayActive ? `⚡ ¡BREAKAWAY! ${offName} relanza dados` : `🎲 Jugada revelada — ¡Dados listos!`,
      BREAKAWAY_PROMPT: `⚡ ${offName} decide sobre el Breakaway`,
      PENALTY_ROLL: '🚩 Posible penalización — Árbitro en camino',
      PENALTY_DECISION: `🚩 Decisión de penalización`,
      CHALLENGE_ROLL: '⚠️ Posible Turnover — Lanza el Árbitro',
      FOURTH_DOWN_CHOICE: `4º Down — ${offName} evalúa opciones`,
      FAKE_KICK_OFF: `🎭 ${offName} elige Kick o Fake en secreto`,
      FAKE_KICK_DEF: `🎭 ${defName} lee Kick o Fake en secreto`,
      PUNT_OPTION: `🦶 ${offName} prepara el Punt`,
      PUNT_RETURN_CHOICE: `🏃 ${state.teamNames[state.receivingTeam]} recibe el Punt`,
      PASS_CLOCK_BURN: `⏱️ ${offName} gestiona el reloj`,
      DEF_PASS_BURN_PROMPT: `⏱️ ${defName} decide si pide Tiempo Muerto`,
      TIMEOUT_RESPONSE: `⏱️ Tiempo Muerto en curso`,
      PAT_CHOICE: `🎯 ${offName} elige Punto Extra (+1) o 2 Pts`,
      POST_SPECIAL_READY: '▶️ Listos para la siguiente jugada',
      HALFTIME: '🔔 Descanso',
      OVERTIME: '🔥 ¡PRÓRROGA — Muerte Súbita!',
      GAME_OVER: '🏆 ¡Final del partido!',
    };
    return map[p] || 'Partido en curso';
  }

  // ---- Render Main Game View ----
  function render() {
    if (!state) return;

    applyTeamThemes(state);
    updateOnlineBroadcastBar();

    // HUD
    const hp = state.teamProfiles ? state.teamProfiles.home : DEFAULT_TEAM;
    const ap = state.teamProfiles ? state.teamProfiles.away : DEFAULT_TEAM;
    $('hud-home-name').textContent = hp.id !== 'DEFAULT' ? `${hp.abbr} · ${state.teamNames.home}` : state.teamNames.home;
    $('hud-away-name').textContent = ap.id !== 'DEFAULT' ? `${state.teamNames.away} · ${ap.abbr}` : state.teamNames.away;
    $('hud-home-score').textContent = state.scores.home;
    $('hud-away-score').textContent = state.scores.away;
    $('ez-home-label').textContent = hp.id !== 'DEFAULT' ? hp.name.toUpperCase() : state.teamNames.home;
    $('ez-away-label').textContent = ap.id !== 'DEFAULT' ? ap.name.toUpperCase() : state.teamNames.away;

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

    // Desktop lateral Team Dice Reference Sidebars (HOME left | AWAY right)
    renderSideDicePanels();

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

  // ---- Desktop Lateral Selected-Card Matchup Range Preview ----
  function expectedMinOfK(faces, k) {
    if (k <= 0 || !faces.length) return 0;
    if (k === 1) return faces.reduce((a, b) => a + b, 0) / faces.length;
    const total = Math.pow(faces.length, k);
    let sum = 0;
    function rec(depth, curMin) {
      if (depth === k) { sum += curMin; return; }
      for (let i = 0; i < faces.length; i++) {
        rec(depth + 1, depth === 0 ? faces[i] : Math.min(curMin, faces[i]));
      }
    }
    rec(0, 0);
    return sum / total;
  }

  function computeMatchupInterval(offPlayId, defPlayId) {
    const offProf = state.teamProfiles ? state.teamProfiles[state.offenseTeam] : DEFAULT_TEAM;
    const defTeam = E.oppOf(state.offenseTeam);
    const defProf = state.teamProfiles ? state.teamProfiles[defTeam] : DEFAULT_TEAM;
    const diceList = MATCHUP_MATRIX[offPlayId][defPlayId].slice();

    let min = 0;
    let max = 0;
    let avg = 0;
    let defCount = 0;

    diceList.forEach(dieId => {
      const def = DICE_DEFS[dieId];
      if (!def) return;
      if (def.kind === 'yardage') {
        const faces = getTeamDieFaces(offProf.id, dieId);
        min += Math.min(...faces);
        max += Math.max(...faces);
        avg += faces.reduce((a, b) => a + b, 0) / faces.length;
      } else if (dieId === 'D') {
        defCount += 1;
      }
    });

    if (defCount > 0) {
      const dFaces = getTeamDieFaces(defProf.id, 'D');
      min += Math.min(...dFaces);
      max += Math.max(...dFaces);
      avg += expectedMinOfK(dFaces, defCount);
    }

    return { diceList, min, max, avg };
  }

  function fmtSignedRangeVal(v) {
    return v > 0 ? `+${v}` : String(v);
  }

  function buildSelectedCardPreviewHtml(side) {
    if (!state) return '';
    if (state.phase === 'PASS_DEVICE') return '';
    if (state.mode === 'online' && ONL) {
      const role = ONL.getRole();
      if (role === 'spectator' || role !== side) return '';
    }

    const activeTeam = state.phase === 'PLAY_SELECT_OFF'
      ? state.offenseTeam
      : (state.phase === 'PLAY_SELECT_DEF' ? E.oppOf(state.offenseTeam) : null);

    if (activeTeam !== side || E.isBot(state, side)) return '';

    const isOff = side === state.offenseTeam;
    const teamData = state.teams[side];
    const cardObj = selectedHandCardUid ? teamData.hand.find(c => c.uid === selectedHandCardUid) : null;

    if (!cardObj) {
      return `
        <div class="sdp-card-preview sdp-cp-empty">
          <div class="sdp-cp-empty-ico">🃏</div>
          <div class="sdp-cp-empty-txt">Toca una carta de tu mano para ver aquí los dados e intervalos frente a cada jugada rival.</div>
        </div>
      `;
    }

    const myPlay = isOff ? OFFENSE_MAP[cardObj.playId] : DEFENSE_MAP[cardObj.playId];
    if (!myPlay) return '';
    const oppList = isOff ? DEFENSE_PLAYS : OFFENSE_PLAYS;

    const rowsHtml = oppList.map(opp => {
      const offId = isOff ? myPlay.id : opp.id;
      const defId = isOff ? opp.id : myPlay.id;
      const iv = computeMatchupInterval(offId, defId);
      const diceHtml = iv.diceList.map(dieId => {
        const d = DICE_DEFS[dieId];
        return `<span class="sdp-cp-pip ${d.badgeClass}" title="${d.name}">${d.short}</span>`;
      }).join('');

      let cls = 'rng-mid';
      if (isOff) {
        if (iv.avg >= 7) cls = 'rng-good';
        else if (iv.avg < 2.5) cls = 'rng-bad';
      } else {
        if (iv.avg <= 2.5) cls = 'rng-good';
        else if (iv.avg >= 7) cls = 'rng-bad';
      }

      const rangeText = `${fmtSignedRangeVal(iv.min)}..${fmtSignedRangeVal(iv.max)}`;
      const diceNames = iv.diceList.map(id => DICE_DEFS[id].name).join(' + ');
      const titleText = `vs ${opp.name} | Dados: ${diceNames} | Intervalo: ${rangeText} yds | Media aprox: ${iv.avg.toFixed(1)} yds`;

      return `
        <div class="sdp-cp-row" title="${titleText}">
          <span class="sdp-cp-opp">${opp.name}</span>
          <span class="sdp-cp-dice">${diceHtml}</span>
          <span class="sdp-cp-range ${cls}">${rangeText}</span>
        </div>
      `;
    }).join('');

    return `
      <div class="sdp-card-preview ${isOff ? 'sdp-cp-off' : 'sdp-cp-def'}">
        <div class="sdp-cp-head">
          <div class="sdp-cp-head-top">
            <span class="sdp-cp-title">${myPlay.name}</span>
            <button type="button" class="sdp-cp-info-btn" data-pb-side="${isOff ? 'offense' : 'defense'}" data-pb-play="${myPlay.id}" title="Ver pizarra táctica">i</button>
          </div>
          <div class="sdp-cp-meta">
            <span>${myPlay.subtitleEs}${isOff && myPlay.burnClock ? ' · 🔥 Reloj' : ''}</span>
            <span>Mín..Máx</span>
          </div>
        </div>
        <div class="sdp-cp-rows">${rowsHtml}</div>
      </div>
    `;
  }

  // ---- Desktop Lateral Team Dice Reference Sidebars ----
  function renderSideDicePanels() {
    if (!state) return;
    const isRollRelevant = ['READY_TO_ROLL', 'BREAKAWAY_PROMPT', 'PENALTY_ROLL', 'CHALLENGE_ROLL', 'PENALTY_DECISION', 'PASS_CLOCK_BURN', 'DEF_PASS_BURN_PROMPT', 'POST_SPECIAL_READY'].includes(state.phase);
    const pool = (isRollRelevant && Array.isArray(state.pendingDicePool)) ? state.pendingDicePool : [];

    ['home', 'away'].forEach(side => {
      const panel = $(`side-dice-${side}`);
      if (!panel) return;
      const profile = state.teamProfiles ? state.teamProfiles[side] : DEFAULT_TEAM;
      const isOff = state.offenseTeam === side;
      const isDefTeam = profile.id === 'DEFAULT';
      const displayName = !isDefTeam ? profile.name : state.teamNames[side];

      panel.classList.toggle('is-offense', isOff);
      panel.classList.toggle('is-defense', !isOff);

      const activeDice = new Set();
      if (isOff) {
        pool.forEach(d => { if (DICE_DEFS[d] && DICE_DEFS[d].kind === 'yardage') activeDice.add(d); });
      } else if (pool.includes('D')) {
        activeDice.add('D');
      }

      const groups = [
        { label: 'CARRERA', ids: ['R', 'Iv', 'Br'] },
        { label: 'PASE',    ids: ['Y', 'Bl', 'G'] },
        { label: 'DEFENSA', ids: ['D'] },
      ];

      const groupsHtml = groups.map(grp => {
        const rowsHtml = grp.ids.map(dieId => {
          const def = DICE_DEFS[dieId];
          const faces = getTeamDieFaces(profile.id, dieId);
          const baseFaces = DEFAULT_TEAM.dice[dieId];
          const avg = faces.reduce((a, b) => a + b, 0) / faces.length;
          const isD = dieId === 'D';
          const isActive = activeDice.has(dieId);

          const facesHtml = faces.map((v, i) => {
            let deltaCls = '';
            if (!isDefTeam) {
              const diff = v - baseFaces[i];
              if (isD ? diff < 0 : diff > 0) deltaCls = ' face-up';
              else if (isD ? diff > 0 : diff < 0) deltaCls = ' face-down';
            }
            return `<span class="sdp-face${deltaCls}">${v}</span>`;
          }).join('');

          const avgStr = (isD && avg > 0 ? '+' : '') + avg.toFixed(1);
          return `
            <button type="button" class="sdp-die-row${isActive ? ' sdp-die-active' : ''}" data-die="${dieId}" data-team="${profile.id}" title="Ver ${def.name} en 3D">
              <div class="sdp-die-meta">
                <span class="sdp-die-badge ${def.badgeClass}">${def.short}</span>
                <span class="sdp-die-name">${def.name.replace(' (Negro)', '')}</span>
                <span class="sdp-avg">Ø ${avgStr}</span>
              </div>
              <div class="sdp-faces">${facesHtml}</div>
            </button>
          `;
        }).join('');
        return `<div class="sdp-group"><div class="sdp-group-label">${grp.label}</div>${rowsHtml}</div>`;
      }).join('');

      const dieAvg = id => {
        const f = getTeamDieFaces(profile.id, id);
        return f.reduce((a, b) => a + b, 0) / f.length;
      };
      const fgAvg = (dieAvg('Iv') + dieAvg('Br') + dieAvg('Y') + dieAvg('G')).toFixed(1);
      const koAvg = (dieAvg('R') + dieAvg('Iv') + dieAvg('Br') + dieAvg('Bl')).toFixed(1);

      panel.innerHTML = `
        <div class="sdp-head">
          <div class="sdp-title-row">
            <span class="sdp-abbr">${profile.abbr}</span>
            <strong class="sdp-team-name">${displayName}</strong>
            <span class="sdp-ovr">OVR ${profile.ratings.ovr}</span>
          </div>
          <div class="sdp-role-row">
            <span class="sdp-role-pill ${isOff ? 'role-off' : 'role-def'}">${isOff ? '🏈 ATAQUE' : '🛡️ DEFENSA'}</span>
            <span class="sdp-mini-rt">D<b>${profile.ratings.def}</b> R<b>${profile.ratings.run}</b> P<b>${profile.ratings.pass}</b></span>
          </div>
        </div>
        <div class="sdp-body">${groupsHtml}</div>
        <div class="sdp-footer">
          <span title="Media Field Goal (I+M+Y+V)">🎯 FG Ø <b>${fgAvg}</b></span>
          <span title="Media Retorno Kickoff (R+I+M+A)">🏃 KO Ø <b>${koAvg}</b></span>
        </div>
        ${buildSelectedCardPreviewHtml(side)}
      `;

      panel.querySelectorAll('.sdp-die-row').forEach(btn => {
        btn.addEventListener('click', () => {
          S.playClick();
          openDiceInspector(btn.dataset.die, btn.dataset.team);
        });
      });

      panel.querySelectorAll('.sdp-cp-info-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          S.playClick();
          openPlaybook(btn.dataset.pbSide, btn.dataset.pbPlay);
        });
      });
    });
  }

  // ---- Show Latest Callout ----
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

    // Clear stale stage if phase/turn changed externally
    const curKey = makeStageKey();
    if (activeStage && activeStage.key !== curKey) {
      resetDiceStage();
    }

    const canLocalRoll = !(state.mode === 'online' && ONL && ONL.isActive() && (ONL.getRole() === 'spectator' || !ONL.canLocalAct(state)));
    const isAutoStagePhase = ['READY_TO_ROLL', 'PENALTY_ROLL', 'CHALLENGE_ROLL'].includes(state.phase);
    if (canLocalRoll && isAutoStagePhase && !activeStage) {
      activeStage = buildStageForCurrentPhase();
    }

    ensureRollModeBar();

    // Show dice preview, interactive staged dice, or rolled dice
    if (activeStage && canLocalRoll) {
      renderStageDiceTray(activeStage, tray);
    } else if (state.lastRolls && state.lastRolls.length > 0 && state.phase !== 'READY_TO_ROLL') {
      tray.innerHTML = state.lastRolls.map((r, i) => renderDieCube(r.dieId, r.value, false, rollingAnimActive, i * 65, r.ownerTeam || null)).join('');
    } else if (state.phase === 'READY_TO_ROLL' && state.pendingDicePool.length > 0) {
      tray.innerHTML = state.pendingDicePool.map(id => renderDieCube(id, null, true, false)).join('');
    } else if (state.phase === 'KICKOFF_CHOICE' || state.phase === 'KICKOFF_RETURN_CHOICE') {
      tray.innerHTML = state.optRules && state.optRules.d20SpecialTeams
        ? renderDieCube('D20', null, true)
        : ['R', 'Iv', 'Br', 'Bl', 'P'].map(id => renderDieCube(id, null, true)).join('');
    } else if (state.phase === 'PUNT_OPTION') {
      tray.innerHTML = state.optRules && state.optRules.d20SpecialTeams
        ? renderDieCube('D20', null, true)
        : ['Iv', 'Br', 'Y', 'Bl', 'G'].map(id => renderDieCube(id, null, true)).join('');
    } else if (state.phase === 'PUNT_RETURN_CHOICE') {
      tray.innerHTML = state.optRules && state.optRules.d20SpecialTeams
        ? [renderDieCube('D20', null, true), renderDieCube('P', null, true)].join('')
        : ['G', 'P'].map(id => renderDieCube(id, null, true)).join('');
    } else {
      tray.innerHTML = `<div class="dice-empty-hint">Los dados de la jugada aparecerán aquí</div>`;
    }

    const stageSummary = activeStage ? computeStageSummary(activeStage) : null;
    if (stageSummary) {
      resBar.classList.remove('hidden');
      $('res-label').textContent = stageSummary.label;
      $('res-breakdown').textContent = stageSummary.breakdown;
    } else if (state.lastRollSummary && state.phase !== 'COIN_TOSS' && state.phase !== 'PLAY_SELECT_OFF' && state.phase !== 'PLAY_SELECT_DEF') {
      resBar.classList.remove('hidden');
      $('res-label').textContent = state.lastRollSummary.label;
      $('res-breakdown').textContent = state.lastRollSummary.breakdown || '';
    } else {
      resBar.classList.add('hidden');
    }

    // Contextual action buttons based on exact game phase
    const p = state.phase;

    // Online spectator / waiting player gating
    if (state.mode === 'online' && ONL && ONL.isActive()) {
      const role = ONL.getRole();
      if (role === 'spectator') {
        ctrl.innerHTML = `<div class="onl-tv-status">${describeOnlinePhaseForTV()}</div>`;
        return;
      }
      if (!ONL.canLocalAct(state)) {
        ctrl.innerHTML = `<div class="dice-empty-hint">⏳ Esperando a <strong>${getOnlineWaitLabel()}</strong>...</div>`;
        return;
      }
    }

    // If a manual special-teams roll is staged in Uno-a-uno mode, render its Roll All / Next Die / Cancel controls
    if (activeStage && activeStage.manual) {
      const pendingIdxs = activeStage.items.map((it, i) => it.rolled ? -1 : i).filter(i => i >= 0);
      const allLabel = pendingIdxs.length === activeStage.items.length
        ? `🎲 ¡LANZAR TODOS (${pendingIdxs.length})!`
        : `🎲 LANZAR RESTANTES (${pendingIdxs.length})`;
      addCtrlBtn(ctrl, allLabel, 'btn-primary btn-lg', () => launchStageIndices(pendingIdxs));
      if (pendingIdxs.length > 0) {
        addCtrlBtn(ctrl, '👆 LANZAR 1 A 1', 'btn-gold', () => launchStageIndices([pendingIdxs[0]]));
      }
      return;
    }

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
        if (state.optRules && state.optRules.squibKick) {
          addCtrlBtn(ctrl, '⚡ SQUIB KICK (R+I+Y+A+V)', 'btn-gold', () => {
            startSpecialRoll('SQUIB KICK', ['R', 'Iv', 'Y', 'Bl', 'G'], state.kickingTeam, true, () => E.resolveSquibKick(state));
          });
        }
        addCtrlBtn(ctrl, '🔥 ONSIDE KICK (R+M+P+REF)', 'btn-danger', () => {
          startSpecialRoll('ONSIDE KICK', ['R', 'Br', 'P', 'REF'], state.kickingTeam, true, () => E.resolveOnsideKick(state));
        });
      }
    } else if (p === 'KICKOFF_RETURN_CHOICE') {
      if (E.isBot(state, state.receivingTeam)) {
        ctrl.innerHTML = `<div class="dice-empty-hint">🤖 ${state.teamNames[state.receivingTeam]} decide si retorna...</div>`;
      } else {
        const retLbl = state.optRules && state.optRules.d20SpecialTeams
          ? '🏃 RETORNAR (1d20 desde Y10)'
          : '🏃 RETORNAR (R+I+M+A+P)';
        addCtrlBtn(ctrl, retLbl, 'btn-primary', () => {
          const pool = (state.optRules && state.optRules.d20SpecialTeams) ? ['D20'] : ['R', 'Iv', 'Br', 'Bl', 'P'];
          startSpecialRoll('RETORNO KICKOFF', pool, state.receivingTeam, true, () => E.resolveKickoffReturn(state));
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
      } else if (state.optRules && state.optRules.d20SpecialTeams) {
        addCtrlBtn(ctrl, '🎲 PUNT CON d20 (35 + d20)', 'btn-gold btn-lg', () => {
          startSpecialRoll('PUNT d20', ['D20'], null, true, () => E.resolvePunt(state, 'A'));
        });
      } else {
        addCtrlBtn(ctrl, '🅰️ SEGURO (I+M+Y+A+V)', 'btn-primary', () => {
          startSpecialRoll('PUNT (OPC. A)', ['Iv', 'Br', 'Y', 'Bl', 'G'], state.offenseTeam, true, () => E.resolvePunt(state, 'A'));
        });
        const optBWrap = document.createElement('div');
        optBWrap.className = 'punt-optb-row';
        const lbl = document.createElement('span');
        lbl.className = 'punt-optb-label';
        lbl.textContent = '🅱️ Cambiar por Dado P:';
        optBWrap.appendChild(lbl);
        [
          ['Iv', 'I'],
          ['Br', 'M'],
          ['Y', 'Y'],
          ['Bl', 'A'],
          ['G', 'V'],
        ].forEach(([dieId, short]) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn btn-sm btn-gold';
          btn.textContent = `Quitar ${short}`;
          btn.addEventListener('click', () => {
            const pool = ['Iv', 'Br', 'Y', 'Bl', 'G'].filter(d => d !== dieId).concat(['P']);
            startSpecialRoll(`PUNT (sin ${short})`, pool, state.offenseTeam, true, () => E.resolvePunt(state, 'B', dieId));
          });
          optBWrap.appendChild(btn);
        });
        ctrl.appendChild(optBWrap);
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
          startSpecialRoll('QB SNEAK', ['P'], null, false, () => E.resolveQBSneak(state));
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
          startSpecialRoll('HAIL MARY', ['P', 'REF'], null, false, () => E.resolveHailMary(state, true));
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
        const retLbl = state.optRules && state.optRules.d20SpecialTeams
          ? '🏃 RETORNAR PUNT (d20+P)'
          : '🏃 RETORNAR PUNT (V+P)';
        addCtrlBtn(ctrl, retLbl, 'btn-primary', () => {
          const pool = (state.optRules && state.optRules.d20SpecialTeams) ? ['D20', 'P'] : ['G', 'P'];
          startSpecialRoll('RETORNO PUNT', pool, state.receivingTeam, true, () => E.resolvePuntReturn(state, true));
        });
        addCtrlBtn(ctrl, '✋ FAIR CATCH (SEGURO)', 'btn-outline', () => {
          S.playWhistle();
          E.resolvePuntReturn(state, false);
          render();
        });
      }
    } else if (p === 'READY_TO_ROLL') {
      const pendingIdxs = activeStage ? activeStage.items.map((it, i) => it.rolled ? -1 : i).filter(i => i >= 0) : [];
      const baseLbl = state.breakawayActive ? '⚡ ¡VOLVER A LANZAR (BREAKAWAY)!' : '🎲 ¡LANZAR TODOS!';
      const label = (activeStage && pendingIdxs.length < activeStage.items.length)
        ? `🎲 LANZAR RESTANTES (${pendingIdxs.length})`
        : baseLbl;
      addCtrlBtn(ctrl, label, state.breakawayActive ? 'btn-gold btn-lg' : 'btn-primary btn-lg', () => {
        if (activeStage && pendingIdxs.length > 0) {
          launchStageIndices(pendingIdxs);
          return;
        }
        runQuickAnimatedRoll(() => E.rollPlayDice(state));
      });
      if (activeStage && pendingIdxs.length > 1) {
        addCtrlBtn(ctrl, '👆 LANZAR 1 A 1', 'btn-gold', () => launchStageIndices([pendingIdxs[0]]));
      }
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
      const pendingIdxs = activeStage ? activeStage.items.map((it, i) => it.rolled ? -1 : i).filter(i => i >= 0) : [];
      const label = (activeStage && pendingIdxs.length < activeStage.items.length)
        ? `🚩 LANZAR RESTANTE (${pendingIdxs.length})`
        : '🚩 LANZAR ÁRBITRO + PENALIZACIÓN';
      addCtrlBtn(ctrl, label, 'btn-gold btn-lg', () => {
        if (activeStage && pendingIdxs.length > 0) { launchStageIndices(pendingIdxs); return; }
        runQuickAnimatedRoll(() => E.resolvePenaltyCheck(state));
      });
      if (activeStage && pendingIdxs.length > 1) {
        addCtrlBtn(ctrl, '👆 1 A 1', 'btn-outline', () => launchStageIndices([pendingIdxs[0]]));
      }
    } else if (p === 'CHALLENGE_ROLL') {
      const pendingIdxs = activeStage ? activeStage.items.map((it, i) => it.rolled ? -1 : i).filter(i => i >= 0) : [];
      const label = (activeStage && pendingIdxs.length < activeStage.items.length)
        ? `⚖️ LANZAR RESTANTE (${pendingIdxs.length})`
        : '⚖️ LANZAR DADO DE ÁRBITRO (¿T?)';
      addCtrlBtn(ctrl, label, 'btn-danger btn-lg', () => {
        if (activeStage && pendingIdxs.length > 0) { launchStageIndices(pendingIdxs); return; }
        runQuickAnimatedRoll(() => E.resolveTurnoverCheck(state));
      });
      if (activeStage && pendingIdxs.length > 1) {
        addCtrlBtn(ctrl, '👆 1 A 1', 'btn-outline', () => launchStageIndices([pendingIdxs[0]]));
      }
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
          startSpecialRoll('HAIL MARY', ['P', 'REF'], null, false, () => E.resolveHailMary(state, true));
        });
        addCtrlBtn(ctrl, 'FIN DE MITAD', 'btn-outline', () => {
          S.playHorn();
          E.resolveHailMary(state, false);
          render();
        });
      }
    } else if (p === 'DEF_PASS_BURN_PROMPT') {
      const defTeam = E.oppOf(state.offenseTeam);
      if (E.isBot(state, defTeam)) {
        ctrl.innerHTML = `<div class="dice-empty-hint">🤖 ${state.teamNames[defTeam]} decide si pide Tiempo Muerto...</div>`;
      } else {
        addCtrlBtn(ctrl, '▶️ DEJAR CORRER RELOJ', 'btn-outline', () => {
          S.playClick();
          E.resolveDefPassBurnPrompt(state, false);
          render();
        });
        addCtrlBtn(ctrl, `⏱️ TM DEFENSA (Evitar quema · ${state.teams[defTeam].timeouts} rest.)`, 'btn-gold', () => {
          S.playWhistle();
          openTimeoutModalFor('stop_pass_burn', defTeam);
        });
      }
    } else if (p === 'TIMEOUT_RESPONSE') {
      const pt = state.pendingTimeout;
      if (pt && E.isBot(state, pt.responderTeam)) {
        ctrl.innerHTML = `<div class="dice-empty-hint">🤖 ${state.teamNames[pt.responderTeam]} responde al Tiempo Muerto...</div>`;
      } else if (pt) {
        addCtrlBtn(ctrl, `⏱️ ELEGIR ACCIÓN (${state.teamNames[pt.responderTeam]})`, 'btn-gold btn-lg', () => {
          S.playClick();
          openTimeoutModalFor('respond', pt.responderTeam);
        });
        addCtrlBtn(ctrl, '✋ MANTENER MANO', 'btn-outline', () => {
          S.playClick();
          E.resolveTimeoutResponse(state, 'keep');
          render();
        });
      }
    } else if (p === 'PAT_CHOICE') {
      if (E.isBot(state, state.offenseTeam)) {
        ctrl.innerHTML = `<div class="dice-empty-hint">🤖 ${state.teamNames[state.offenseTeam]} elige conversión...</div>`;
      } else {
        addCtrlBtn(ctrl, '🎯 PUNTO EXTRA (+1) [P+REF]', 'btn-primary', () => {
          startSpecialRoll('PUNTO EXTRA (+1)', ['P', 'REF'], null, false, () => E.resolveExtraPoint(state));
        });
        const btn2 = document.createElement('button');
        btn2.type = 'button';
        btn2.className = 'btn btn-gold';
        btn2.textContent = '🔥 CONVERSIÓN DE 2 PTS (Y2)';
        btn2.disabled = E.cardsTotal(state, state.offenseTeam) === 0;
        btn2.addEventListener('click', () => {
          S.playWhistle();
          E.startTwoPointConversion(state);
          render();
          syncOnlineAfterAction();
        });
        ctrl.appendChild(btn2);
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
      if (E.canDefenseStopRunBurn(state)) {
        const defTeam = E.oppOf(state.lastBurnedRunCard.team);
        const allowLocalStop = state.mode === 'online' ? ONL.canLocalDefenseStopBurn(state) : !E.isBot(state, defTeam);
        if (allowLocalStop) {
          addCtrlBtn(ctrl, `⏱️ TM DEFENSA (Evitar quema · ${state.teams[defTeam].timeouts})`, 'btn-gold btn-sm', () => {
            S.playWhistle();
            openTimeoutModalFor('stop_run_burn', defTeam);
          });
        }
      }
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
    btn.addEventListener('click', () => {
      const before = state && state.mode === 'online'
        ? `${state.phase}|${state.down}|${state.ballPos}|${state.scores.home}-${state.scores.away}|${state.lastRolls ? state.lastRolls.length : 0}|${state.breakawayAccumYards}|${state.teams.home.timeouts}-${state.teams.away.timeouts}|${state.pendingTimeout ? 1 : 0}|${state.fakeKickOffChoice}|${state.fakeKickDefChoice}`
        : '';
      onClick();
      if (state && state.mode === 'online') {
        const after = `${state.phase}|${state.down}|${state.ballPos}|${state.scores.home}-${state.scores.away}|${state.lastRolls ? state.lastRolls.length : 0}|${state.breakawayAccumYards}|${state.teams.home.timeouts}-${state.teams.away.timeouts}|${state.pendingTimeout ? 1 : 0}|${state.fakeKickOffChoice}|${state.fakeKickDefChoice}`;
        if (after !== before) syncOnlineAfterAction();
      }
    });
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

    // Online Spectator: hide cards entirely (CSS hides dock; safe message fallback)
    if (state.mode === 'online' && ONL && ONL.getRole() === 'spectator') {
      confirmBtn.disabled = true;
      toBtn.disabled = true;
      carousel.innerHTML = `<div class="hand-empty-msg">📺 Modo TV — Las cartas permanecen ocultas hasta revelarse.</div>`;
      return;
    }

    // Online waiting player: show OWN hand read-only so they can plan ahead without leaking rival's hand
    if (state.mode === 'online' && ONL && ONL.getRole() !== activeTeam) {
      const myRole = ONL.getRole();
      const myData = state.teams[myRole];
      const mySide = myRole === state.offenseTeam ? 'offense' : 'defense';
      roleBadge.textContent = mySide === 'offense' ? 'ATAQUE' : 'DEFENSA';
      roleBadge.className = 'hand-role-badge' + (mySide === 'defense' ? ' def' : '');
      titleEl.textContent = `Esperando a ${state.teamNames[activeTeam]}... (tu mano en vista previa)`;
      countEl.textContent = `(${myData.hand.length} cartas · ${myData.deck.length} en mazo)`;
      confirmBtn.disabled = true;
      toBtn.disabled = true;
      myData.hand.forEach(cardObj => {
        const restricted = mySide === 'offense' && !E.isCardPlayable(state, cardObj);
        carousel.appendChild(buildCardElement(mySide, cardObj.playId, {
          uid: cardObj.uid,
          interactive: false,
          restricted,
        }));
      });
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
    if (rollAnimLock || (activeStage && activeStage.manual)) return;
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
        } else if (kt === 'squib') {
          S.playDiceRoll();
          rollingAnimActive = true;
          E.resolveSquibKick(state);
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
        const opt = AI.choosePuntOption(state, d);
        const rep = opt === 'B' ? AI.choosePuntReplaceDie(state, d) : 'Iv';
        E.resolvePunt(state, opt, rep);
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
    } else if (p === 'DEF_PASS_BURN_PROMPT' && E.isBot(state, E.oppOf(state.offenseTeam))) {
      scheduleBot(() => {
        const tutActive = window.TutorialManager && window.TutorialManager.isActive();
        const stopIt = !tutActive && AI.shouldDefenseTimeoutStopBurn(state, d);
        if (stopIt) {
          const defTeam = E.oppOf(state.offenseTeam);
          const resp = AI.chooseTimeoutResponse(defTeam, state, d);
          S.playWhistle();
          E.resolveDefPassBurnPrompt(state, true, resp.action, resp.cardUid);
        } else {
          E.resolveDefPassBurnPrompt(state, false);
        }
        render();
      }, 650);
    } else if (p === 'TIMEOUT_RESPONSE' && state.pendingTimeout && E.isBot(state, state.pendingTimeout.responderTeam)) {
      scheduleBot(() => {
        const resp = AI.chooseTimeoutResponse(state.pendingTimeout.responderTeam, state, d);
        E.resolveTimeoutResponse(state, resp.action, resp.cardUid);
        render();
      }, 600);
    } else if (p === 'POST_SPECIAL_READY' && E.canDefenseStopRunBurn(state) && E.isBot(state, E.oppOf(state.lastBurnedRunCard.team))) {
      const tutActive = window.TutorialManager && window.TutorialManager.isActive();
      if (!tutActive && AI.shouldDefenseTimeoutStopBurn(state, d)) {
        scheduleBot(() => {
          const defTeam = E.oppOf(state.lastBurnedRunCard.team);
          const resp = AI.chooseTimeoutResponse(defTeam, state, d);
          S.playWhistle();
          E.defenseStopClockBurnWithTimeout(state, resp.action, resp.cardUid);
          render();
        }, 700);
      }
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

  // ---- Timeout Modal (supports Call / Respond / Stop Run Burn / Stop Pass Burn) ----
  function executeTimeoutModalAction(action, cardUid = null) {
    if (!state || !activeTimeoutTeam) return;
    $('timeout-modal').classList.add('hidden');
    if (timeoutModalMode === 'respond') {
      S.playClick();
      E.resolveTimeoutResponse(state, action, cardUid);
    } else if (timeoutModalMode === 'stop_run_burn') {
      S.playWhistle();
      E.defenseStopClockBurnWithTimeout(state, action, cardUid);
    } else if (timeoutModalMode === 'stop_pass_burn') {
      S.playWhistle();
      E.resolveDefPassBurnPrompt(state, true, action, cardUid);
    } else {
      S.playWhistle();
      E.callTimeout(state, activeTimeoutTeam, action, cardUid);
    }
    timeoutModalMode = 'call';
    render();
    syncOnlineAfterAction();
  }

  function openTimeoutModalFor(mode, team) {
    if (!state || !team) return;
    const t = state.teams[team];
    if (mode !== 'respond' && t.timeouts <= 0) return;
    timeoutModalMode = mode;
    activeTimeoutTeam = team;

    const handCount = t.hand.length;
    if (mode === 'respond') {
      $('to-modal-desc').textContent = `${state.teamNames[team]} — El rival pidió Tiempo Muerto. Tú también puedes elegir una opción:`;
    } else if (mode === 'stop_run_burn' || mode === 'stop_pass_burn') {
      $('to-modal-desc').textContent = `${state.teamNames[team]} — Tiempo Muerto para impedir quemar carta (${t.timeouts} rest.).`;
    } else {
      $('to-modal-desc').textContent = `${state.teamNames[team]} — Te quedan ${t.timeouts} tiempos muertos esta mitad.`;
    }

    $('btn-to-refresh').textContent = `🔄 Barajar mano y robar ${handCount} carta(s) nuevas`;
    $('btn-to-refresh').disabled = t.deck.length + handCount === 0;
    $('btn-to-keep').classList.toggle('hidden', mode === 'call');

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
        btn.addEventListener('click', () => executeTimeoutModalAction('recover', c.uid));
        list.appendChild(btn);
      });
    }

    $('timeout-modal').classList.remove('hidden');
  }

  function openTimeoutModal() {
    openTimeoutModalFor('call', activeTimeoutTeam);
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
    $('team-select-modal').classList.add('hidden');
    $('play-log').classList.add('hidden');
    state = E.createInitialState(config);
    applyTeamThemes(state);
    showScreen('game-screen');
    S.playHorn();
    render();
  }

  // ---- NFL Team Selector Modal ----
  function ratingBarPct(val) {
    // Map [68..96] -> [18..100]% so NFL rating differences read clearly like the expansion box
    return Math.max(12, Math.min(100, Math.round(((val - 65) / 31) * 100)));
  }

  function populateDivisionFilter() {
    const sel = $('ts-division-filter');
    if (!sel || sel.options.length > 1) return;
    NFL_DIVISIONS.forEach(div => {
      const opt = document.createElement('option');
      opt.value = div;
      opt.textContent = div;
      sel.appendChild(opt);
    });
  }

  function openTeamSelector(opts) {
    populateDivisionFilter();
    tsState.mode = opts.mode;
    tsState.difficulty = opts.difficulty || 'medium';
    tsState.humanTeam = opts.humanTeam || 'home';
    tsState.activeSlot = opts.mode === '1p' ? tsState.humanTeam : 'home';
    if (!tsState.homeTeamId || tsState.homeTeamId === 'DEFAULT') tsState.homeTeamId = 'KC';
    if (!tsState.awayTeamId || tsState.awayTeamId === 'DEFAULT') tsState.awayTeamId = 'PHI';
    if (tsState.homeTeamId === tsState.awayTeamId) {
      tsState.awayTeamId = getRandomNflTeam(tsState.homeTeamId).id;
    }

    const npcRow = $('ts-npc-row');
    if (tsState.mode === '1p') {
      npcRow.classList.remove('hidden');
      $('ts-random-npc').checked = tsState.randomNpc;
    } else {
      npcRow.classList.add('hidden');
      tsState.randomNpc = false;
    }

    renderTeamSelector();
    $('team-select-modal').classList.remove('hidden');
  }

  function renderSlotCard(slot) {
    const el = $(`ts-slot-${slot}`);
    const isNpc = tsState.mode === '1p' && slot !== tsState.humanTeam;
    const isRandomNpc = isNpc && tsState.randomNpc;
    const isFocused = tsState.activeSlot === slot;
    const roleLabel = slot === 'home' ? 'HOME' : 'AWAY';
    const whoLabel = tsState.mode === '1p'
      ? (isNpc ? `BOT ${tsState.difficulty === 'easy' ? 'FÁCIL' : tsState.difficulty === 'hard' ? 'DIFÍCIL' : 'MEDIO'}` : 'TÚ')
      : ($('input-' + slot + '-name')?.value?.trim().toUpperCase() || roleLabel);

    el.classList.toggle('active', isFocused);

    if (isRandomNpc) {
      el.style.setProperty('--slot-accent', '#facc15');
      el.innerHTML = `
        <div class="ts-slot-head">
          <div class="ts-slot-role-wrap">
            <span class="ts-slot-badge">${roleLabel} · ${whoLabel}</span>
            <strong class="ts-slot-name">? ALEATORIO NFL</strong>
            <span class="ts-slot-div">Se sorteará un equipo al empezar</span>
          </div>
          <span class="ts-ovr-pill ovr-rand">??</span>
        </div>
        <div class="ts-slot-random-msg">🎲 Sorpresa garantizada (distinto a tu equipo)</div>
      `;
      return;
    }

    const team = getTeamById(slot === 'home' ? tsState.homeTeamId : tsState.awayTeamId);
    el.style.setProperty('--slot-accent', team.colors.primary);
    el.innerHTML = `
      <div class="ts-slot-head">
        <div class="ts-slot-role-wrap">
          <span class="ts-slot-badge">${roleLabel} · ${whoLabel}</span>
          <strong class="ts-slot-name">
            <span class="ts-swatch" style="background:${team.colors.primary};border-color:${team.colors.secondary}"></span>
            ${team.city} ${team.name}
          </strong>
          <span class="ts-slot-div">${team.division} · ${team.style}</span>
        </div>
        <span class="ts-ovr-pill" title="Nota Global">OVR <strong>${team.ratings.ovr}</strong></span>
      </div>
      <div class="ts-bars">
        <div class="ts-bar-row">
          <span class="ts-bar-lbl">DEF</span>
          <div class="ts-bar-track"><div class="ts-bar-fill bar-def" style="width:${ratingBarPct(team.ratings.def)}%"></div></div>
          <span class="ts-bar-val">${team.ratings.def}</span>
        </div>
        <div class="ts-bar-row">
          <span class="ts-bar-lbl">RUN</span>
          <div class="ts-bar-track"><div class="ts-bar-fill bar-run" style="width:${ratingBarPct(team.ratings.run)}%"></div></div>
          <span class="ts-bar-val">${team.ratings.run}</span>
        </div>
        <div class="ts-bar-row">
          <span class="ts-bar-lbl">PASS</span>
          <div class="ts-bar-track"><div class="ts-bar-fill bar-pass" style="width:${ratingBarPct(team.ratings.pass)}%"></div></div>
          <span class="ts-bar-val">${team.ratings.pass}</span>
        </div>
      </div>
      <div class="ts-slot-actions">
        <button type="button" class="btn-tiny ts-btn-dice" data-team="${team.id}">🎲 Ver dados</button>
        <button type="button" class="btn-tiny ts-btn-rand" data-slot="${slot}">🔀 Aleatorio</button>
      </div>
    `;

    el.querySelector('.ts-btn-dice').addEventListener('click', e => {
      e.stopPropagation();
      S.playClick();
      openDiceInspector('R', team.id);
    });
    el.querySelector('.ts-btn-rand').addEventListener('click', e => {
      e.stopPropagation();
      S.playClick();
      const otherId = slot === 'home' ? tsState.awayTeamId : tsState.homeTeamId;
      const picked = getRandomNflTeam(otherId);
      if (slot === 'home') tsState.homeTeamId = picked.id;
      else tsState.awayTeamId = picked.id;
      renderTeamSelector();
    });
  }

  function renderTeamSelector() {
    renderSlotCard('home');
    renderSlotCard('away');

    const hintEl = $('ts-active-hint');
    if (hintEl) {
      hintEl.innerHTML = `Editando: <strong>${tsState.activeSlot.toUpperCase()}</strong>`;
    }

    // Filter & sort grid
    const q = tsState.search.trim().toLowerCase();
    let list = NFL_TEAMS.filter(t => {
      if (tsState.confFilter !== 'ALL' && t.conference !== tsState.confFilter) return false;
      if (tsState.divFilter !== 'ALL' && t.division !== tsState.divFilter) return false;
      if (q) {
        const hay = `${t.city} ${t.name} ${t.abbr} ${t.division}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (tsState.sortBy === 'name') return `${a.city} ${a.name}`.localeCompare(`${b.city} ${b.name}`);
      return b.ratings[tsState.sortBy] - a.ratings[tsState.sortBy] || a.name.localeCompare(b.name);
    });

    const grid = $('ts-grid');
    grid.innerHTML = '';
    if (list.length === 0) {
      grid.innerHTML = `<div class="ts-empty">No hay equipos que coincidan con el filtro.</div>`;
      return;
    }

    list.forEach(team => {
      const isHome = tsState.homeTeamId === team.id;
      const isAway = tsState.awayTeamId === team.id && !(tsState.mode === '1p' && tsState.humanTeam === 'home' && tsState.randomNpc);
      const isHomeActual = isHome && !(tsState.mode === '1p' && tsState.humanTeam === 'away' && tsState.randomNpc);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'ts-team-card' + (isHomeActual ? ' sel-home' : '') + (isAway ? ' sel-away' : '');
      card.style.setProperty('--tc-primary', team.colors.primary);
      card.style.setProperty('--tc-secondary', team.colors.secondary);

      const tags = [];
      if (isHomeActual) tags.push('<span class="ts-tag tag-home">HOME</span>');
      if (isAway) tags.push('<span class="ts-tag tag-away">AWAY</span>');

      card.innerHTML = `
        <div class="ts-tc-bar"></div>
        <div class="ts-tc-top">
          <span class="ts-tc-abbr" style="background:${team.colors.primary};color:${team.colors.text}">${team.abbr}</span>
          <div class="ts-tc-titles">
            <strong>${team.name}</strong>
            <span>${team.city}</span>
          </div>
          <span class="ts-tc-ovr">${team.ratings.ovr}</span>
        </div>
        <div class="ts-tc-stats">
          <span class="st-def" title="Defensa">D <b>${team.ratings.def}</b></span>
          <span class="st-run" title="Carrera">R <b>${team.ratings.run}</b></span>
          <span class="st-pass" title="Pase">P <b>${team.ratings.pass}</b></span>
        </div>
        ${tags.length ? `<div class="ts-tc-tags">${tags.join('')}</div>` : ''}
      `;

      card.addEventListener('click', () => {
        S.playClick();
        const isNpcSlot = tsState.mode === '1p' && tsState.activeSlot !== tsState.humanTeam;
        if (isNpcSlot && tsState.randomNpc) {
          tsState.randomNpc = false;
          $('ts-random-npc').checked = false;
        }
        if (tsState.activeSlot === 'home') {
          tsState.homeTeamId = team.id;
          if (tsState.mode === '2p') tsState.activeSlot = 'away';
        } else {
          tsState.awayTeamId = team.id;
          if (tsState.mode === '2p') tsState.activeSlot = 'home';
        }
        renderTeamSelector();
      });

      grid.appendChild(card);
    });
  }

  function confirmNflMatchStart() {
    let homeId = tsState.homeTeamId;
    let awayId = tsState.awayTeamId;
    if (tsState.mode === '1p' && tsState.randomNpc) {
      if (tsState.humanTeam === 'home') {
        awayId = getRandomNflTeam(homeId).id;
      } else {
        homeId = getRandomNflTeam(awayId).id;
      }
    }
    const homeTeam = getTeamById(homeId);
    const awayTeam = getTeamById(awayId);
    if (tsState.mode === 'online_pick' && onlinePickSlot) {
      const pickedId = onlinePickSlot === 'home' ? homeId : awayId;
      const patch = onlinePickSlot === 'home' ? { home_team_id: pickedId } : { away_team_id: pickedId };
      $('team-select-modal').classList.add('hidden');
      onlinePickSlot = null;
      ONL.updateLobby(patch).then(() => renderOnlineLobby()).catch(err => showOnlineError(err.message));
      return;
    }
    startGame({
      mode: tsState.mode,
      difficulty: tsState.difficulty,
      humanTeam: tsState.humanTeam,
      homeTeamId: homeId,
      awayTeamId: awayId,
      homeName: homeTeam.name.toUpperCase(),
      awayName: awayTeam.name.toUpperCase(),
      optRules: { ...optRules },
    });
  }

  // ---- Optional Rules Modal ----
  function openOptRulesModal() {
    $('opt-turnovers').checked = !!optRules.turnovers;
    $('opt-breakaway-td').checked = !!optRules.breakawayTD;
    $('opt-squib-kick').checked = !!optRules.squibKick;
    $('opt-adv-broken').checked = !!optRules.advancedBrokenPlays;
    $('opt-d20-st').checked = !!optRules.d20SpecialTeams;
    $('opt-rules-modal').classList.remove('hidden');
  }

  // ---- Tryhard Dice Comparator Modal ----
  function computeDieStats(faces) {
    const avg = faces.reduce((a, b) => a + b, 0) / faces.length;
    const variance = faces.reduce((a, b) => a + (b - avg) * (b - avg), 0) / faces.length;
    return {
      avg,
      min: Math.min(...faces),
      max: Math.max(...faces),
      std: Math.sqrt(variance),
    };
  }

  function populateCmpDivisionFilter() {
    const sel = $('cmp-division-filter');
    if (!sel || sel.options.length > 1) return;
    NFL_DIVISIONS.forEach(div => {
      const opt = document.createElement('option');
      opt.value = div;
      opt.textContent = div;
      sel.appendChild(opt);
    });
  }

  function renderCmpDieTabs() {
    const wrap = $('cmp-die-tabs');
    wrap.innerHTML = '';
    TEAM_DICE_IDS.forEach(id => {
      const def = DICE_DEFS[id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'die-chip' + (id === cmpState.dieId ? ' active' : '');
      btn.innerHTML = `<span class="die-chip-dot ${def.badgeClass}"></span><span>${def.name.replace(' (Negro)', '')}</span>`;
      btn.addEventListener('click', () => {
        S.playClick();
        cmpState.dieId = id;
        renderDiceComparator();
      });
      wrap.appendChild(btn);
    });
  }

  function renderDiceComparator() {
    renderCmpDieTabs();
    const dieId = cmpState.dieId;
    const def = DICE_DEFS[dieId];
    const isDefDie = dieId === 'D';
    const ratingKey = isDefDie ? 'def' : (def.group === 'run' ? 'run' : 'pass');
    const ratingLabel = ratingKey === 'def' ? 'DEF' : ratingKey === 'run' ? 'RUN' : 'PASS';
    $('cmp-rating-col').textContent = `${ratingLabel} / OVR`;

    const baseFaces = DEFAULT_TEAM.dice[dieId];
    const baseSt = computeDieStats(baseFaces);

    const q = cmpState.search.trim().toLowerCase();
    const rows = NFL_TEAMS.filter(t => {
      if (cmpState.confFilter !== 'ALL' && t.conference !== cmpState.confFilter) return false;
      if (cmpState.divFilter !== 'ALL' && t.division !== cmpState.divFilter) return false;
      if (q) {
        const hay = `${t.city} ${t.name} ${t.abbr} ${t.division}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }).map(team => {
      const faces = team.dice[dieId];
      const st = computeDieStats(faces);
      return { team, faces, st, delta: st.avg - baseSt.avg };
    });

    rows.sort((a, b) => {
      if (cmpState.sortBy === 'name') return `${a.team.city} ${a.team.name}`.localeCompare(`${b.team.city} ${b.team.name}`);
      if (cmpState.sortBy === 'ovr') return b.team.ratings.ovr - a.team.ratings.ovr || b.st.avg - a.st.avg;
      if (cmpState.sortBy === 'std') return b.st.std - a.st.std;
      if (cmpState.sortBy === 'max') return isDefDie ? a.st.min - b.st.min : b.st.max - a.st.max;
      if (cmpState.sortBy === 'min') return isDefDie ? a.st.max - b.st.max : b.st.min - a.st.min;
      if (cmpState.sortBy === 'worst') return isDefDie ? b.st.avg - a.st.avg : a.st.avg - b.st.avg;
      // Default: 'best' (for defense die D, more negative is BETTER!)
      return isDefDie ? a.st.avg - b.st.avg : b.st.avg - a.st.avg;
    });

    const tbody = $('cmp-tbody');
    tbody.innerHTML = '';

    const makeRow = (team, faces, st, delta, rankLabel, isBase = false) => {
      const tr = document.createElement('tr');
      if (isBase) tr.className = 'cmp-row-base';
      const better = isDefDie ? delta < -0.005 : delta > 0.005;
      const worse = isDefDie ? delta > 0.005 : delta < -0.005;
      const deltaCls = better ? 'cmp-good' : worse ? 'cmp-bad' : 'cmp-flat';
      const deltaTxt = isBase ? 'BASE' : `${delta > 0 ? '+' : ''}${delta.toFixed(2)}`;

      const pipsHtml = faces.map((v, i) => {
        const diffFace = v - baseFaces[i];
        const fBetter = isDefDie ? diffFace < 0 : diffFace > 0;
        const fWorse = isDefDie ? diffFace > 0 : diffFace < 0;
        const fCls = isBase ? '' : fBetter ? 'face-up' : fWorse ? 'face-down' : '';
        return `<span class="cmp-pip ${def.badgeClass} ${fCls}">${v}</span>`;
      }).join('');

      tr.innerHTML = `
        <td class="cmp-rank">${rankLabel}</td>
        <td class="cmp-team-cell">
          <span class="ts-tc-abbr" style="background:${team.colors.primary};color:${team.colors.text}">${team.abbr}</span>
          <div class="cmp-team-txt">
            <strong>${team.name}</strong>
            <span>${team.city}</span>
          </div>
        </td>
        <td class="cmp-rate-cell">
          <b>${team.ratings[ratingKey]}</b>
          <span>OVR ${team.ratings.ovr}</span>
        </td>
        <td><div class="cmp-pips">${pipsHtml}</div></td>
        <td class="cmp-num"><strong>${st.avg >= 0 ? '' : ''}${st.avg.toFixed(2)}</strong></td>
        <td class="cmp-num ${deltaCls}">${deltaTxt}</td>
        <td class="cmp-num cmp-muted">${st.min}…${st.max}</td>
        <td class="cmp-num cmp-muted">${st.std.toFixed(2)}</td>
      `;
      tr.addEventListener('click', () => {
        S.playClick();
        openDiceInspector(dieId, team.id);
      });
      return tr;
    };

    // Always pin Default Base reference row at the top!
    tbody.appendChild(makeRow(DEFAULT_TEAM, baseFaces, baseSt, 0, '—', true));
    rows.forEach((r, idx) => {
      tbody.appendChild(makeRow(r.team, r.faces, r.st, r.delta, String(idx + 1), false));
    });
  }

  function openDiceComparator(dieId = null) {
    populateCmpDivisionFilter();
    if (dieId && TEAM_DICE_IDS.includes(dieId)) cmpState.dieId = dieId;
    renderDiceComparator();
    $('dice-compare-modal').classList.remove('hidden');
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
      const tMode = $('teams-mode-1p').querySelector('.seg-btn.active').dataset.value;
      if (tMode === 'nfl') {
        S.playClick();
        openTeamSelector({ mode: '1p', difficulty: diff, humanTeam: side });
        return;
      }
      const diffLabel = diff === 'easy' ? 'FÁCIL' : diff === 'hard' ? 'DIFÍCIL' : 'MEDIO';
      startGame({
        mode: '1p',
        difficulty: diff,
        humanTeam: side,
        homeTeamId: 'DEFAULT',
        awayTeamId: 'DEFAULT',
        homeName: side === 'home' ? 'TÚ' : `BOT ${diffLabel}`,
        awayName: side === 'away' ? 'TÚ' : `BOT ${diffLabel}`,
        optRules: { ...optRules },
      });
    });

    // Mode 2: 2P Pass & Play
    $('btn-start-2p').addEventListener('click', () => {
      const tMode = $('teams-mode-2p').querySelector('.seg-btn.active').dataset.value;
      if (tMode === 'nfl') {
        S.playClick();
        openTeamSelector({ mode: '2p' });
        return;
      }
      startGame({
        mode: '2p',
        homeTeamId: 'DEFAULT',
        awayTeamId: 'DEFAULT',
        homeName: $('input-home-name').value || 'HOME',
        awayName: $('input-away-name').value || 'AWAY',
        optRules: { ...optRules },
      });
    });

    // NFL Team Selector events
    ['home', 'away'].forEach(slot => {
      const slotEl = $(`ts-slot-${slot}`);
      slotEl.addEventListener('click', () => {
        S.playClick();
        tsState.activeSlot = slot;
        renderTeamSelector();
      });
    });

    $('ts-random-npc').addEventListener('change', e => {
      S.playClick();
      tsState.randomNpc = e.target.checked;
      renderTeamSelector();
    });

    $('ts-conf-tabs').querySelectorAll('.ts-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        S.playClick();
        $('ts-conf-tabs').querySelectorAll('.ts-tab').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        tsState.confFilter = btn.dataset.conf;
        renderTeamSelector();
      });
    });

    $('ts-division-filter').addEventListener('change', e => {
      tsState.divFilter = e.target.value;
      renderTeamSelector();
    });
    $('ts-sort').addEventListener('change', e => {
      tsState.sortBy = e.target.value;
      renderTeamSelector();
    });
    $('ts-search').addEventListener('input', e => {
      tsState.search = e.target.value;
      renderTeamSelector();
    });

    $('btn-ts-use-default').addEventListener('click', () => {
      const diffLabel = tsState.difficulty === 'easy' ? 'FÁCIL' : tsState.difficulty === 'hard' ? 'DIFÍCIL' : 'MEDIO';
      if (tsState.mode === '1p') {
        startGame({
          mode: '1p',
          difficulty: tsState.difficulty,
          humanTeam: tsState.humanTeam,
          homeTeamId: 'DEFAULT',
          awayTeamId: 'DEFAULT',
          homeName: tsState.humanTeam === 'home' ? 'TÚ' : `BOT ${diffLabel}`,
          awayName: tsState.humanTeam === 'away' ? 'TÚ' : `BOT ${diffLabel}`,
          optRules: { ...optRules },
        });
      } else {
        startGame({
          mode: '2p',
          homeTeamId: 'DEFAULT',
          awayTeamId: 'DEFAULT',
          homeName: $('input-home-name').value || 'HOME',
          awayName: $('input-away-name').value || 'AWAY',
          optRules: { ...optRules },
        });
      }
    });

    $('btn-ts-optrules').addEventListener('click', () => {
      S.playClick();
      openOptRulesModal();
    });

    $('btn-ts-confirm').addEventListener('click', confirmNflMatchStart);

    // Optional Rules Modal bindings
    [
      ['opt-turnovers', 'turnovers'],
      ['opt-breakaway-td', 'breakawayTD'],
      ['opt-squib-kick', 'squibKick'],
      ['opt-adv-broken', 'advancedBrokenPlays'],
      ['opt-d20-st', 'd20SpecialTeams'],
    ].forEach(([elId, key]) => {
      $(elId).addEventListener('change', e => {
        S.playClick();
        optRules[key] = e.target.checked;
        saveOptRules();
      });
    });
    $('btn-optrules-reset').addEventListener('click', () => {
      S.playClick();
      optRules = { ...DEFAULT_OPT_RULES };
      saveOptRules();
      openOptRulesModal();
    });

    // Tryhard Dice Comparator bindings
    $('cmp-conf-tabs').querySelectorAll('.ts-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        S.playClick();
        $('cmp-conf-tabs').querySelectorAll('.ts-tab').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        cmpState.confFilter = btn.dataset.conf;
        renderDiceComparator();
      });
    });
    $('cmp-division-filter').addEventListener('change', e => {
      cmpState.divFilter = e.target.value;
      renderDiceComparator();
    });
    $('cmp-sort').addEventListener('change', e => {
      cmpState.sortBy = e.target.value;
      renderDiceComparator();
    });
    $('cmp-search').addEventListener('input', e => {
      cmpState.search = e.target.value;
      renderDiceComparator();
    });

    // Mode 3: Online Multiplayer Hub
    $('btn-online-info').addEventListener('click', () => {
      S.playClick();
      openOnlineHub();
    });

    bindOnlineHubEvents();

    // Menu links
    $('btn-menu-playbook').addEventListener('click', () => {
      S.playClick();
      openPlaybook('offense', 'HB_DIVE');
    });
    $('btn-menu-dice').addEventListener('click', () => {
      S.playClick();
      openDiceInspector('R');
    });
    $('btn-menu-compare').addEventListener('click', () => {
      S.playClick();
      openDiceComparator('G');
    });
    $('btn-menu-optrules').addEventListener('click', () => {
      S.playClick();
      openOptRulesModal();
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
    $('btn-pedestal-ref').addEventListener('click', () => {
      S.playClick();
      openDiceInspector('REF');
    });
    $('btn-pedestal-pen').addEventListener('click', () => {
      S.playClick();
      openDiceInspector('PEN');
    });
    $('btn-open-compare').addEventListener('click', () => {
      S.playClick();
      openDiceComparator();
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
      resetDiceStage();
      S.playClick();
      if (window.TutorialManager && window.TutorialManager.isActive()) {
        window.TutorialManager.exit(null);
      }
      if (state && state.mode === 'online' && ONL && ONL.isActive()) {
        ONL.leaveRoom().catch(() => {});
      }
      clearBotTimer();
      E.clearForcedRolls();
      state = null;
      applyTeamThemes(null);
      $('tv-broadcast-bar').classList.add('hidden');
      $('game-screen').classList.remove('tv-spectator-mode');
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
      syncOnlineAfterAction();
    });

    // Timeout
    $('btn-call-timeout').addEventListener('click', () => {
      S.playClick();
      openTimeoutModal();
    });
    $('btn-to-refresh').addEventListener('click', () => executeTimeoutModalAction('refresh'));
    $('btn-to-keep').addEventListener('click', () => executeTimeoutModalAction('keep'));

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
      if (state && state.mode === 'online' && ONL && ONL.isActive()) {
        if (ONL.getRole() === 'spectator') return;
        const room = ONL.getRoom();
        const cfg = {
          mode: 'online',
          homeTeamId: room.home_team_id,
          awayTeamId: room.away_team_id,
          homeName: room.home_name,
          awayName: room.away_name,
          optRules: room.opt_rules || {},
        };
        const fresh = E.createInitialState(cfg);
        ONL.startMatch(fresh).then(() => enterOnlineGame(fresh)).catch(err => showOnlineError(err.message));
        return;
      }
      if (lastConfig) startGame(lastConfig);
    });
    $('btn-go-menu').addEventListener('click', () => {
      S.playClick();
      $('gameover-modal').classList.add('hidden');
      if (state && state.mode === 'online' && ONL && ONL.isActive()) {
        ONL.leaveRoom().catch(() => {});
      }
      clearBotTimer();
      state = null;
      applyTeamThemes(null);
      $('tv-broadcast-bar').classList.add('hidden');
      $('game-screen').classList.remove('tv-spectator-mode');
      showScreen('menu-screen');
    });

    // Close modals with Escape (close topmost first)
    window.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        if (!$('dice-inspector-modal').classList.contains('hidden')) {
          $('dice-inspector-modal').classList.add('hidden');
          stopAutoSpin();
          return;
        }
        if (!$('dice-compare-modal').classList.contains('hidden')) {
          $('dice-compare-modal').classList.add('hidden');
          return;
        }
        if (!$('opt-rules-modal').classList.contains('hidden')) {
          $('opt-rules-modal').classList.add('hidden');
          return;
        }
        ['playbook-modal', 'rules-modal', 'timeout-modal', 'online-modal', 'team-select-modal'].forEach(id => {
          $(id).classList.add('hidden');
        });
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

  function populateInspectorTeamSelect() {
    const sel = $('di-team-select');
    if (!sel) return;
    sel.innerHTML = '';

    const defOpt = document.createElement('option');
    defOpt.value = 'DEFAULT';
    defOpt.textContent = '⭐ Default (Dados oficiales base · OVR 80)';
    sel.appendChild(defOpt);

    if (state && state.teamProfiles) {
      const hp = state.teamProfiles.home;
      const ap = state.teamProfiles.away;
      if (hp.id !== 'DEFAULT' || ap.id !== 'DEFAULT') {
        const g = document.createElement('optgroup');
        g.label = 'Partida actual';
        [hp, ap].forEach((p, idx) => {
          if (p.id === 'DEFAULT') return;
          const o = document.createElement('option');
          o.value = p.id;
          o.textContent = `${idx === 0 ? 'HOME' : 'AWAY'}: ${p.city} ${p.name} (OVR ${p.ratings.ovr})`;
          g.appendChild(o);
        });
        if (g.children.length) sel.appendChild(g);
      }
    }

    NFL_DIVISIONS.forEach(div => {
      const grp = document.createElement('optgroup');
      grp.label = div;
      NFL_TEAMS.filter(t => t.division === div).forEach(t => {
        const o = document.createElement('option');
        o.value = t.id;
        o.textContent = `${t.abbr} — ${t.city} ${t.name} (OVR ${t.ratings.ovr})`;
        grp.appendChild(o);
      });
      sel.appendChild(grp);
    });

    sel.value = inspectorTeamId;
  }

  function selectInspectorDie(dieId) {
    inspectorDieId = dieId;
    inspectorFaceIdx = 0;
    const def = DICE_DEFS[dieId];
    const team = getTeamById(inspectorTeamId);
    const isTeamDie = TEAM_DICE_IDS.includes(dieId);
    const faces = getTeamDieFaces(inspectorTeamId, dieId);
    const info = DICE_INFO[dieId] || { cat: 'Dado', desc: '' };

    renderInspectorStrip();
    const ratingsEl = $('di-team-ratings');
    if (ratingsEl) {
      ratingsEl.innerHTML = `
        <span class="di-rt-pill">OVR <b>${team.ratings.ovr}</b></span>
        <span class="di-rt-pill st-def">DEF <b>${team.ratings.def}</b></span>
        <span class="di-rt-pill st-run">RUN <b>${team.ratings.run}</b></span>
        <span class="di-rt-pill st-pass">PASS <b>${team.ratings.pass}</b></span>
      `;
    }

    const baseTitle = def.name.startsWith('Dado') ? def.name : `Dado ${def.name}`;
    $('di-name').textContent = isTeamDie && team.id !== 'DEFAULT' ? `${baseTitle} (${team.abbr})` : baseTitle;
    $('di-category').textContent = isTeamDie ? info.cat : `${info.cat} · Fijo`;
    $('di-desc').textContent = isTeamDie
      ? info.desc
      : `${info.desc} (Igual para todos los equipos NFL).`;

    // Update 6 cube faces
    const cube = $('cube-3d');
    cube.querySelectorAll('.cube-face').forEach((faceEl, idx) => {
      faceEl.className = `cube-face ${['face-front', 'face-right', 'face-back', 'face-left', 'face-top', 'face-bottom'][idx]} ${def.cssClass}`;
      faceEl.innerHTML = formatDieFaceValue(dieId, faces[idx]);
    });

    // Stats pills (with delta vs Default base!)
    const statsEl = $('di-stats');
    if (def.kind === 'yardage' || def.kind === 'defense') {
      const avgNum = faces.reduce((a, b) => a + b, 0) / faces.length;
      const baseAvgNum = def.faces.reduce((a, b) => a + b, 0) / def.faces.length;
      const delta = avgNum - baseAvgNum;
      const deltaText = Math.abs(delta) < 0.01
        ? 'Estándar'
        : `${delta > 0 ? '+' : ''}${delta.toFixed(2)} vs base`;
      const avg = avgNum.toFixed(2);
      const min = Math.min(...faces);
      const max = Math.max(...faces);
      statsEl.innerHTML = `
        <div class="di-stat-pill"><span>Media</span><strong>${avgNum >= 0 ? '+' : ''}${avg} yds</strong></div>
        <div class="di-stat-pill"><span>Rango</span><strong>${min} a ${max}</strong></div>
        <div class="di-stat-pill"><span>Vs Default</span><strong>${deltaText}</strong></div>
      `;
    } else {
      statsEl.innerHTML = `
        <div class="di-stat-pill"><span>Tipo</span><strong>Dado de Juego</strong></div>
        <div class="di-stat-pill"><span>Caras</span><strong>6 símbolos</strong></div>
        <div class="di-stat-pill"><span>Expansión</span><strong>No cambia</strong></div>
      `;
    }

    // 6 clickable face buttons
    const grid = $('di-faces-grid');
    grid.innerHTML = '';
    faces.forEach((val, idx) => {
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

  function openDiceInspector(dieId = 'R', forcedTeamId = null) {
    if (forcedTeamId) {
      inspectorTeamId = forcedTeamId;
    } else if (state && state.teamProfiles) {
      inspectorTeamId = state.teamProfiles[state.offenseTeam].id;
    } else {
      inspectorTeamId = 'DEFAULT';
    }
    populateInspectorTeamSelect();
    selectInspectorDie(dieId);
    $('dice-inspector-modal').classList.remove('hidden');
  }

  function initDiceInspectorControls() {
    $('di-team-select').addEventListener('change', e => {
      S.playClick();
      inspectorTeamId = e.target.value;
      selectInspectorDie(inspectorDieId);
    });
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

  // ---- Online Multiplayer Hub & Live Match Logic ----
  function showOnlineView(viewName) {
    ['hub', 'create', 'room'].forEach(v => {
      $(`onl-view-${v}`).classList.toggle('hidden', v !== viewName);
    });
    clearOnlineError();
  }

  function showOnlineError(msg) {
    const el = $('onl-error-msg');
    if (!el) return;
    el.textContent = msg || 'Error de conexión.';
    el.classList.remove('hidden');
  }

  function clearOnlineError() {
    const el = $('onl-error-msg');
    if (el) el.classList.add('hidden');
  }

  function enterOnlineGame(gameState) {
    selectedHandCardUid = null;
    clearBotTimer();
    $('online-modal').classList.add('hidden');
    $('team-select-modal').classList.add('hidden');
    $('gameover-modal').classList.add('hidden');
    $('play-log').classList.add('hidden');
    state = gameState;
    applyTeamThemes(state);
    showScreen('game-screen');
    S.playHorn();
    render();
  }

  function openOnlineHub(prefillCode = null) {
    $('onl-nick-input').value = ONL.getNickname() === 'JUGADOR' ? '' : ONL.getNickname();
    if (prefillCode) {
      $('onl-join-code').value = prefillCode.toUpperCase();
    }
    if (ONL.isActive() && ONL.getRoom() && ONL.getRoom().status === 'lobby') {
      showOnlineView('room');
      renderOnlineLobby();
    } else {
      showOnlineView('hub');
      refreshPublicRooms();
    }
    $('online-modal').classList.remove('hidden');
  }

  async function refreshPublicRooms() {
    const listEl = $('onl-rooms-list');
    listEl.innerHTML = `<div class="onl-empty">Cargando salas públicas...</div>`;
    try {
      const rooms = await ONL.listRooms();
      if (!rooms.length) {
        listEl.innerHTML = `<div class="onl-empty">No hay salas públicas abiertas ahora. ¡Crea la primera o únete por código!</div>`;
        return;
      }
      listEl.innerHTML = '';
      rooms.forEach(r => {
        const players = (r.has_home ? 1 : 0) + (r.has_away ? 1 : 0);
        const ruleCount = r.opt_rules ? Object.values(r.opt_rules).filter(Boolean).length : 0;
        const item = document.createElement('div');
        item.className = 'onl-room-item';
        item.innerHTML = `
          <div class="onl-ri-main">
            <div class="onl-ri-title">
              <strong>${r.name}</strong>
              <span class="onl-ri-code">${r.code}</span>
              ${r.has_password ? '<span class="onl-pill pill-lock">🔒 Clave</span>' : '<span class="onl-pill pill-open">Abierta</span>'}
              <span class="onl-pill ${r.status === 'playing' ? 'pill-live' : 'pill-wait'}">${r.status === 'playing' ? '● En vivo' : 'Lobby'}</span>
            </div>
            <div class="onl-ri-sub">
              <span>${r.home_name} (${r.home_team_id}) vs ${r.away_name} (${r.away_team_id})</span>
              <span>· ${players}/2 jugadores</span>
              <span>· ${r.teams_mode === 'nfl' ? 'NFL 32' : 'Default'}</span>
              ${ruleCount ? `<span>· ${ruleCount} opc.</span>` : ''}
            </div>
          </div>
          <div class="onl-ri-actions">
            ${players < 2 && r.status === 'lobby' ? `<button type="button" class="btn btn-sm btn-primary" data-act="join">Entrar</button>` : ''}
            <button type="button" class="btn btn-sm btn-outline" data-act="tv">📺 Ver TV</button>
          </div>
        `;
        const joinBtn = item.querySelector('[data-act="join"]');
        if (joinBtn) {
          joinBtn.addEventListener('click', () => handleJoinRoomFlow(r.code, 'auto', r.has_password));
        }
        item.querySelector('[data-act="tv"]').addEventListener('click', () => handleJoinRoomFlow(r.code, 'spectator', r.has_password));
        listEl.appendChild(item);
      });
    } catch (err) {
      listEl.innerHTML = `<div class="onl-empty">No se pudieron cargar las salas: ${err.message}</div>`;
    }
  }

  async function handleJoinRoomFlow(code, role, hasPassword = false) {
    clearOnlineError();
    let pw = $('onl-join-pass').value || '';
    if (hasPassword && !pw) {
      const entered = window.prompt(`La sala ${code} tiene contraseña:`);
      if (entered === null) return;
      pw = entered;
    }
    try {
      const nick = $('onl-nick-input').value.trim() || ONL.getNickname();
      const res = await ONL.joinRoom(code, { playerName: nick, role, password: pw });
      if (res.game_state && res.room.status === 'playing') {
        enterOnlineGame(res.game_state);
      } else {
        showOnlineView('room');
        renderOnlineLobby();
      }
    } catch (err) {
      if (err.needsPassword) {
        const entered = window.prompt(`Contraseña requerida para entrar en ${code}:`);
        if (entered !== null) {
          $('onl-join-pass').value = entered;
          return handleJoinRoomFlow(code, role, false);
        }
      }
      showOnlineError(err.message);
    }
  }

  function renderOnlineLobby() {
    const room = ONL.getRoom();
    if (!room) return;
    const pres = ONL.getPresence();
    const myRole = ONL.getRole();
    const amHost = ONL.isHost();

    $('onl-room-code-big').textContent = room.code;
    $('onl-room-badges').innerHTML = `
      <span class="onl-pill ${room.is_public ? 'pill-open' : 'pill-priv'}">${room.is_public ? 'Pública' : 'Privada'}</span>
      ${room.has_password ? '<span class="onl-pill pill-lock">🔒 Con clave</span>' : '<span class="onl-pill pill-open">Sin clave</span>'}
      <span class="onl-pill pill-wait">${room.teams_mode === 'nfl' ? 'Equipos NFL' : 'Dados Default'}</span>
    `;
    const specN = pres.spectators || 0;
    $('onl-room-presence').textContent = `👁 ${specN} ${specN === 1 ? 'espectador (TV)' : 'espectadores (TV)'}`;

    ['home', 'away'].forEach(slot => {
      const el = $(`onl-seat-${slot}`);
      const filled = slot === 'home' ? room.has_home : room.has_away;
      const online = slot === 'home' ? pres.homeOnline : pres.awayOnline;
      const pName = slot === 'home' ? room.home_name : room.away_name;
      const team = getTeamById(slot === 'home' ? room.home_team_id : room.away_team_id);
      const isMine = myRole === slot;
      const canEditTeam = room.teams_mode === 'nfl' && (isMine || amHost);

      el.classList.toggle('is-mine', isMine);
      el.style.setProperty('--slot-accent', team.colors.primary);
      el.innerHTML = `
        <div class="onl-seat-top">
          <span class="ts-slot-badge">${slot.toUpperCase()} ${isMine ? '(TÚ)' : ''}</span>
          <span class="onl-dot ${filled && online ? 'dot-on' : filled ? 'dot-idle' : 'dot-off'}">
            ${filled ? (online ? '● Online' : '○ Ocupado') : 'Libre'}
          </span>
        </div>
        <strong class="onl-seat-player">${filled ? pName : 'Esperando jugador...'}</strong>
        <div class="onl-seat-team">
          <span class="ts-swatch" style="background:${team.colors.primary};border-color:${team.colors.secondary}"></span>
          <span>${team.city} ${team.name}</span>
          <b class="onl-seat-ovr">OVR ${team.ratings.ovr}</b>
        </div>
        <div class="onl-seat-rt">DEF ${team.ratings.def} · RUN ${team.ratings.run} · PASS ${team.ratings.pass}</div>
        <div class="onl-seat-btns">
          ${!filled && !isMine ? `<button type="button" class="btn btn-sm btn-primary" data-claim="${slot}">Sentarme aquí</button>` : ''}
          ${canEditTeam ? `<button type="button" class="btn btn-sm btn-outline" data-pick="${slot}">🏈 Elegir NFL</button>` : ''}
        </div>
      `;

      const claimBtn = el.querySelector('[data-claim]');
      if (claimBtn) {
        claimBtn.addEventListener('click', () => {
          S.playClick();
          ONL.updateLobby({ claim_role: slot }).then(() => renderOnlineLobby()).catch(err => showOnlineError(err.message));
        });
      }
      const pickBtn = el.querySelector('[data-pick]');
      if (pickBtn) {
        pickBtn.addEventListener('click', () => {
          S.playClick();
          onlinePickSlot = slot;
          tsState.homeTeamId = room.home_team_id === 'DEFAULT' ? 'KC' : room.home_team_id;
          tsState.awayTeamId = room.away_team_id === 'DEFAULT' ? 'PHI' : room.away_team_id;
          openTeamSelector({ mode: 'online_pick', humanTeam: slot });
          tsState.activeSlot = slot;
          renderTeamSelector();
        });
      }
    });

    // Room optional rules display (editable by host)
    const rOpts = room.opt_rules || {};
    const rulesMeta = [
      ['turnovers', 'Turnovers opc.'],
      ['breakawayTD', '3 Breakaways = TD'],
      ['squibKick', 'Squib Kick'],
      ['advancedBrokenPlays', 'X carrera = -3'],
      ['d20SpecialTeams', 'KO/Punt d20'],
    ];
    const sEl = $('onl-room-settings');
    sEl.innerHTML = `<div class="onl-section-title">Reglas opcionales de la sala ${amHost ? '(tú las controlas)' : ''}</div>` +
      `<div class="onl-opt-grid">${rulesMeta.map(([k, lbl]) =>
        `<label class="onl-chk"><input type="checkbox" data-rkey="${k}" ${rOpts[k] ? 'checked' : ''} ${amHost ? '' : 'disabled'} /> ${lbl}</label>`
      ).join('')}</div>`;
    if (amHost) {
      sEl.querySelectorAll('input[data-rkey]').forEach(chk => {
        chk.addEventListener('change', () => {
          const nextRules = { ...(room.opt_rules || {}), [chk.dataset.rkey]: chk.checked };
          ONL.updateLobby({ opt_rules: nextRules }).then(() => renderOnlineLobby()).catch(err => showOnlineError(err.message));
        });
      });
    }

    $('btn-onl-become-spec').classList.toggle('hidden', myRole === 'spectator');
    const canStart = room.has_home && room.has_away && (amHost || myRole === 'home' || myRole === 'away');
    $('btn-onl-room-start').disabled = !canStart;
    $('btn-onl-room-start').textContent = (room.has_home && room.has_away)
      ? '🏈 INICIAR PARTIDO'
      : 'Esperando a los 2 jugadores...';
  }

  function copyShareLink() {
    const url = ONL.buildShareUrl();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(() => {
        alert(`Enlace copiado para móvil o TV:\n${url}`);
      }).catch(() => window.prompt('Copia este enlace:', url));
    } else {
      window.prompt('Copia este enlace:', url);
    }
  }

  function bindOnlineHubEvents() {
    ONL.setHandlers({
      onLobbyUpdate: () => {
        if (!$('online-modal').classList.contains('hidden') && !$('onl-view-room').classList.contains('hidden')) {
          renderOnlineLobby();
        }
      },
      onMatchStart: (gameState) => {
        enterOnlineGame(gameState);
      },
      onRemoteState: (newState) => {
        resetDiceStage();
        const prevRollKey = state && state.lastRolls ? JSON.stringify(state.lastRolls) : '';
        const nextRollKey = newState && newState.lastRolls ? JSON.stringify(newState.lastRolls) : '';
        const prevTs = state && state.callout ? state.callout.ts : 0;
        const nextTs = newState && newState.callout ? newState.callout.ts : 0;
        const rolledNow = nextRollKey !== prevRollKey && newState.lastRolls && newState.lastRolls.length > 0;

        state = newState;
        if (rolledNow) {
          S.playDiceRoll();
          rollingAnimActive = true;
        }
        render();
        if (nextTs && nextTs !== prevTs) {
          playSoundForLastEvent();
        }
        rollingAnimActive = false;
      },
      onPresence: () => {
        updateOnlineBroadcastBar();
        if (!$('online-modal').classList.contains('hidden') && !$('onl-view-room').classList.contains('hidden')) {
          renderOnlineLobby();
        }
      },
    });

    $('onl-nick-input').addEventListener('change', e => ONL.setNickname(e.target.value));
    $('btn-onl-refresh-rooms').addEventListener('click', () => { S.playClick(); refreshPublicRooms(); });
    $('btn-onl-goto-create').addEventListener('click', () => {
      S.playClick();
      $('onl-opt-turnovers').checked = !!optRules.turnovers;
      $('onl-opt-breakaway-td').checked = !!optRules.breakawayTD;
      $('onl-opt-squib-kick').checked = !!optRules.squibKick;
      $('onl-opt-adv-broken').checked = !!optRules.advancedBrokenPlays;
      $('onl-opt-d20-st').checked = !!optRules.d20SpecialTeams;
      showOnlineView('create');
    });
    $('btn-onl-back-hub').addEventListener('click', () => { S.playClick(); showOnlineView('hub'); refreshPublicRooms(); });

    $('btn-onl-join-code').addEventListener('click', () => {
      S.playClick();
      const code = $('onl-join-code').value.trim().toUpperCase();
      const role = $('onl-join-role').value;
      handleJoinRoomFlow(code, role, false);
    });

    $('btn-onl-create-submit').addEventListener('click', async () => {
      S.playClick();
      clearOnlineError();
      const vis = $('onl-create-visibility').querySelector('.seg-btn.active').dataset.value;
      const tMode = $('onl-create-teams').querySelector('.seg-btn.active').dataset.value;
      const roomOptRules = {
        turnovers: $('onl-opt-turnovers').checked,
        breakawayTD: $('onl-opt-breakaway-td').checked,
        squibKick: $('onl-opt-squib-kick').checked,
        advancedBrokenPlays: $('onl-opt-adv-broken').checked,
        d20SpecialTeams: $('onl-opt-d20-st').checked,
      };
      try {
        await ONL.createRoom({
          roomName: $('onl-create-name').value.trim() || 'Sala 1st & Goal',
          creatorName: $('onl-nick-input').value.trim() || ONL.getNickname(),
          role: $('onl-create-role').value,
          isPublic: vis === 'public',
          password: $('onl-create-pass').value,
          teamsMode: tMode,
          optRules: roomOptRules,
        });
        showOnlineView('room');
        renderOnlineLobby();
      } catch (err) {
        showOnlineError(err.message);
      }
    });

    $('btn-onl-room-copy').addEventListener('click', () => { S.playClick(); copyShareLink(); });
    $('btn-onl-copy-link').addEventListener('click', () => { S.playClick(); copyShareLink(); });

    $('btn-onl-become-spec').addEventListener('click', () => {
      S.playClick();
      ONL.updateLobby({ claim_role: 'spectator' }).then(() => renderOnlineLobby()).catch(err => showOnlineError(err.message));
    });

    $('btn-onl-room-leave').addEventListener('click', async () => {
      S.playClick();
      await ONL.leaveRoom();
      showOnlineView('hub');
      refreshPublicRooms();
    });

    $('btn-onl-room-start').addEventListener('click', async () => {
      S.playClick();
      clearOnlineError();
      const room = ONL.getRoom();
      if (!room) return;
      try {
        const cfg = {
          mode: 'online',
          homeTeamId: room.home_team_id,
          awayTeamId: room.away_team_id,
          homeName: room.home_name,
          awayName: room.away_name,
          optRules: room.opt_rules || {},
        };
        const initialState = E.createInitialState(cfg);
        await ONL.startMatch(initialState);
        enterOnlineGame(initialState);
      } catch (err) {
        showOnlineError(err.message);
      }
    });

    $('btn-onl-fullscreen').addEventListener('click', () => {
      S.playClick();
      const el = document.documentElement;
      if (!document.fullscreenElement) {
        el.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    });

    $('btn-onl-leave').addEventListener('click', async () => {
      S.playClick();
      await ONL.leaveRoom();
      clearBotTimer();
      state = null;
      applyTeamThemes(null);
      $('tv-broadcast-bar').classList.add('hidden');
      $('game-screen').classList.remove('tv-spectator-mode');
      showScreen('menu-screen');
    });
  }

  // ---- Boot ----
  function init() {
    buildYardLines();
    buildLedDigits();
    bindEvents();
    updateOptRulesBadges();
    updateSoundButtons(S.isMuted());

    // Auto-open Online Hub when opening a shared room link (?room=CODE)
    try {
      const params = new URLSearchParams(window.location.search);
      const rc = params.get('room');
      if (rc) {
        pendingOnlineCodeForJoin = rc.toUpperCase().slice(0, 6);
        openOnlineHub(pendingOnlineCodeForJoin);
      }
    } catch (_) {}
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
