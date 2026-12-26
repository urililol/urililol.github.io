// ============================================================================
// 1st & Goal — Interactive 12-Step Guided Tutorial ("Aprende a Jugar")
// Runs directly on the live GameEngine with deterministic rolls & curated hands
// ============================================================================

const TutorialManager = (() => {
  const E = () => window.GameEngine;
  const UI = () => window.GameUI;
  const S = () => window.SoundEngine;
  const D = () => window.GAME_DATA;

  let active = false;
  let stepIndex = 0; // 0..11 (12 steps)
  let stepInitialized = false;
  let subStage = 0;
  let playbookViewedInStep = false;
  let currentSpotlightEl = null;

  // ---- Spanish Web Speech API Narration ----
  const VOICE_ENABLED_KEY = 'fg_tut_voice_v1';
  const VOICE_RATE_KEY = 'fg_tut_rate_v1';
  const VOICE_RATES = [0.9, 1.0, 1.15, 1.3];
  const speechSupported = typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';

  let voiceEnabled = (() => {
    try {
      const saved = localStorage.getItem(VOICE_ENABLED_KEY);
      return saved === null ? true : saved === '1';
    } catch (_) {
      return true;
    }
  })();
  let voiceRate = (() => {
    try {
      const saved = parseFloat(localStorage.getItem(VOICE_RATE_KEY));
      return Number.isFinite(saved) && saved >= 0.8 && saved <= 1.5 ? saved : 1.0;
    } catch (_) {
      return 1.0;
    }
  })();
  let selectedVoice = null;
  let lastSpokenHint = '';
  let controlsBound = false;

  const $ = id => document.getElementById(id);

  function pickSpanishVoice() {
    if (!speechSupported) return null;
    try {
      const voices = window.speechSynthesis.getVoices() || [];
      if (!voices.length) return null;
      const esES = voices.filter(v => /^es[-_]ES$/i.test(v.lang));
      const preferred = esES.find(v => /natural|neural|google|microsoft|helena|alvaro|elvira|pablo|monica|jorge/i.test(v.name)) || esES[0];
      if (preferred) return preferred;
      const anyEs = voices.filter(v => /^es/i.test(v.lang));
      return anyEs[0] || null;
    } catch (_) {
      return null;
    }
  }

  function cleanTextForSpeech(rawHtml) {
    if (!rawHtml) return '';
    return String(rawHtml)
      .replace(/<br\s*\/?>/gi, '. ')
      .replace(/<\/?(strong|em|span|code|b|i|small)[^>]*>/gi, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/gi, ' y ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&lt;/gi, ' menor que ')
      .replace(/&gt;/gi, ' mayor que ')
      .replace(/&quot;/gi, '"')
      .replace(/[🎓🏈⚡🚩🔥🃏⏱📊⚙️ⓘ→•🎉🏆🤖🏠🔁🔊🔇]/g, ' ')
      .replace(/1st\s*&\s*Goal/gi, 'First and Goal')
      .replace(/1st\s*Down/gi, 'primer down')
      .replace(/1ST\s*[–-]\s*4TH/gi, 'primero a cuarto')
      .replace(/3RD\s*&\s*2/gi, 'tercero y dos')
      .replace(/1ST\s*&\s*GOAL/gi, 'primero y gol')
      .replace(/R\s*\+\s*I\s*\+\s*M\s*\+\s*A\s*\+\s*P/g, 'Rojo, Marfil, Marrón, Azul y dado de Jugada')
      .replace(/R\s*\+\s*M\s*\+\s*P\s*\+\s*REF/g, 'Rojo, Marrón, Jugada y Árbitro')
      .replace(/P\s*\+\s*REF/g, 'Jugada y Árbitro')
      .replace(/R\s*,\s*I\s*,\s*M/g, 'Rojo, Marfil y Marrón')
      .replace(/Y\s*,\s*A\s*,\s*V/g, 'Amarillo, Azul y Verde')
      .replace(/P\s*,\s*REF\s*,\s*PEN/g, 'Jugada, Árbitro y Penalización')
      .replace(/\bREF\b/g, 'Árbitro')
      .replace(/\bPEN\b/g, 'Penalización')
      .replace(/\bOVR\b/g, 'valoración global')
      .replace(/\bPAT\b/g, 'punto extra')
      .replace(/\bFG\b/g, 'field goal')
      .replace(/\bTD\b/g, 'touchdown')
      .replace(/\byds\.?\b/gi, 'yardas')
      .replace(/\bpts\.?\b/gi, 'puntos')
      .replace(/\bOPC\.\s*B\b/gi, 'opción B')
      .replace(/≤\s*(\d+)/g, 'a o menos de $1')
      .replace(/≥\s*(\d+)/g, '$1 o más')
      .replace(/\b5A\b/g, 'cinco A')
      .replace(/\s*\(\s*\)\s*/g, ' ')
      .replace(/\s+([.,;:!?])/g, '$1')
      .replace(/\.\s*\./g, '.')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  function updateVoiceUI() {
    const wrap = $('tut-voice-controls');
    if (wrap) wrap.classList.toggle('hidden', !speechSupported);
    const toggleBtn = $('btn-tut-voice-toggle');
    if (toggleBtn) {
      toggleBtn.textContent = voiceEnabled ? '🔊 Voz: ON' : '🔇 Voz: OFF';
      toggleBtn.classList.toggle('voice-off', !voiceEnabled);
    }
    const rateBtn = $('btn-tut-voice-rate');
    if (rateBtn) {
      rateBtn.textContent = `${voiceRate.toFixed(voiceRate === 1.15 ? 2 : 1)}x`;
    }
    const replayBtn = $('btn-tut-voice-replay');
    if (replayBtn) {
      replayBtn.disabled = !speechSupported;
    }
  }

  function stopNarration() {
    if (!speechSupported) return;
    try {
      window.speechSynthesis.cancel();
    } catch (_) {}
    const toggleBtn = $('btn-tut-voice-toggle');
    if (toggleBtn) toggleBtn.classList.remove('speaking');
  }

  function speakText(text, force = false) {
    if (!speechSupported || (!voiceEnabled && !force)) return;
    const clean = cleanTextForSpeech(text);
    if (!clean) return;
    try {
      window.speechSynthesis.cancel();
      if (!selectedVoice) selectedVoice = pickSpanishVoice();
      const utter = new SpeechSynthesisUtterance(clean);
      utter.lang = selectedVoice ? selectedVoice.lang : 'es-ES';
      if (selectedVoice) utter.voice = selectedVoice;
      utter.rate = voiceRate;
      utter.pitch = 1.0;

      const toggleBtn = $('btn-tut-voice-toggle');
      utter.onstart = () => {
        if (toggleBtn && active) toggleBtn.classList.add('speaking');
      };
      utter.onend = () => {
        if (toggleBtn) toggleBtn.classList.remove('speaking');
      };
      utter.onerror = () => {
        if (toggleBtn) toggleBtn.classList.remove('speaking');
      };

      window.speechSynthesis.speak(utter);
    } catch (_) {}
  }

  function speakCurrentStep(force = false) {
    if (!active) return;
    const step = STEPS[stepIndex];
    if (!step) return;
    const titleSpoken = step.title.replace(/^\d+\.\s*/, '');
    const hint = step.actionHint || '';
    lastSpokenHint = hint;
    const script = [titleSpoken, step.body, hint].filter(Boolean).join('. ');
    speakText(script, force);
  }

  function bindVoiceControls() {
    if (controlsBound) {
      updateVoiceUI();
      return;
    }
    controlsBound = true;

    if (speechSupported) {
      selectedVoice = pickSpanishVoice();
      try {
        window.speechSynthesis.addEventListener('voiceschanged', () => {
          selectedVoice = pickSpanishVoice();
        });
      } catch (_) {}
      window.addEventListener('beforeunload', stopNarration);
    }

    const toggleBtn = $('btn-tut-voice-toggle');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        S().playClick();
        voiceEnabled = !voiceEnabled;
        try { localStorage.setItem(VOICE_ENABLED_KEY, voiceEnabled ? '1' : '0'); } catch (_) {}
        updateVoiceUI();
        if (voiceEnabled) {
          speakCurrentStep(true);
        } else {
          stopNarration();
        }
      });
    }

    const replayBtn = $('btn-tut-voice-replay');
    if (replayBtn) {
      replayBtn.addEventListener('click', () => {
        S().playClick();
        speakCurrentStep(true);
      });
    }

    const rateBtn = $('btn-tut-voice-rate');
    if (rateBtn) {
      rateBtn.addEventListener('click', () => {
        S().playClick();
        const curIdx = VOICE_RATES.findIndex(r => Math.abs(r - voiceRate) < 0.02);
        voiceRate = VOICE_RATES[(curIdx + 1) % VOICE_RATES.length];
        try { localStorage.setItem(VOICE_RATE_KEY, String(voiceRate)); } catch (_) {}
        updateVoiceUI();
        if (voiceEnabled && speechSupported && window.speechSynthesis.speaking) {
          speakCurrentStep(true);
        }
      });
    }

    updateVoiceUI();
  }

  function makeCuratedHand(side, playIds) {
    return playIds.map((pid, i) => ({
      uid: `tut_${side}_${pid}_${stepIndex}_${i}`,
      playId: pid,
      side,
    }));
  }

  function makePaddingDeck(side, count) {
    const deck = D().createDeck(side);
    return deck.slice(0, Math.max(0, count));
  }

  function clearSpotlight() {
    if (currentSpotlightEl) {
      currentSpotlightEl.classList.remove('tutorial-spotlight');
      currentSpotlightEl = null;
    }
    document.querySelectorAll('.tutorial-spotlight').forEach(el => el.classList.remove('tutorial-spotlight'));
  }

  function setSpotlight(selector) {
    clearSpotlight();
    if (!selector) return;
    const el = document.querySelector(selector);
    if (!el) return;
    el.classList.add('tutorial-spotlight');
    currentSpotlightEl = el;
    // Scroll target cleanly into view on compact viewports without jarring desktop jumps
    if (window.innerWidth <= 960) {
      try {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch (_) {}
    }
  }

  // ---- 12 Step Definitions ----
  const STEPS = [
    // Step 1: El Tablero y los Downs
    {
      title: '1. El Tablero y los Downs',
      spotlight: '#field-wrapper',
      body: 'Tu objetivo es llevar el balón hasta la zona de anotación rival (<strong>AWAY</strong> oro a la derecha; tu zona <strong>HOME</strong> azul está a la izquierda). Tienes <strong>4 intentos (downs)</strong> para avanzar <strong>10 yardas</strong> hasta la <strong>cadena roja</strong> y conseguir un nuevo 1st Down. El balón también baja por los 4 carriles (<em>1ST–4TH</em>) para marcar el down actual.',
      actionHint: 'Observa el campo, los carriles 1ST–4TH y la cadena roja.',
      showNext: true,
      nextLabel: 'Entendido →',
      setup(st) {
        E().clearForcedRolls();
        st.phase = 'POST_SPECIAL_READY';
        st.pendingNextPhase = 'NEXT_PLAY';
        st.half = 1;
        st.scores = { home: 0, away: 0 };
        st.offenseTeam = 'home';
        st.ballPos = 30;
        st.firstDownLine = 40;
        st.down = 1;
        st.isGoalToGo = false;
        st.selectedOffCard = null;
        st.selectedDefCard = null;
        st.lastRolls = [];
        st.lastRollSummary = null;
        st.teams.home.deck = makePaddingDeck('offense', 52);
        st.teams.home.hand = makeCuratedHand('offense', ['HB_DIVE', 'OFF_TACKLE', 'SWEEP', 'DRAW', 'SCREEN', 'SLANT', 'SHORT_PASS', 'BOMB']);
        st.teams.home.timeouts = 3;
        st.teams.away.deck = makePaddingDeck('defense', 52);
        st.teams.away.hand = makeCuratedHand('defense', ['GOAL_LINE', 'SHORT_RUN_DEF', 'INSIDE_BLITZ', 'STRONG_SAFETY', 'COVER', 'COVER_2_SPY', 'NICKEL', 'PREVENT']);
        st.teams.away.timeouts = 3;
        st.commentary = '🎓 Tutorial Paso 1: Así es el campo de 1st & Goal.';
      },
    },

    // Step 2: El Reloj y Tiempos Muertos
    {
      title: '2. El Reloj (Mazo = Tiempo)',
      spotlight: '.hud-meta',
      body: 'Aquí no hay cronómetro: <strong>el mazo del equipo atacante ES el reloj</strong> (60 cartas). Cada jugada gasta 1 carta; las <strong>carreras queman 1 extra</strong> y los pases completados te dejan decidir. Al cambiar de posesión se baraja la mano en el mazo propio y se pasa al rival (<strong>los descartes se conservan</strong>). Con <strong>3 tiempos muertos (⏱)</strong> por mitad, <strong>ambos jugadores</strong> pueden recuperar 1 carta o barajar su mano (mismo nº de cartas), ¡y la Defensa puede frenar una quema de reloj!',
      actionHint: 'Mira el contador de cartas 🃏 y tiempos muertos ⏱ arriba.',
      showNext: true,
      nextLabel: 'Siguiente →',
      setup(st) {
        st.commentary = '🎓 Tutorial Paso 2: Gestiona tu mazo como si fuera el reloj.';
      },
    },

    // Step 3: Kickoff Return vs Touchback
    {
      title: '3. Kickoff: Retorno o Touchback',
      spotlight: '#context-controls',
      body: 'Cada mitad y tras cada anotación comienza con un <strong>Kickoff</strong>. Si recibes un kickoff profundo tienes dos opciones: <strong>Touchback</strong> (inicio seguro en tu yarda 20) o <strong>Retornar</strong> lanzando <strong>R + I + M + A + P</strong> desde tu línea de gol (si sale <em>X</em> es touchback en la 20). ¡Prueba a retornar ahora!',
      actionHint: 'Pulsa «RETORNAR (R+I+M+A+P)» y luego avanza.',
      showNext: false,
      setup(st) {
        st.receivingTeam = 'home';
        st.kickingTeam = 'away';
        st.offenseTeam = 'home';
        st.ballPos = 20;
        st.firstDownLine = 30;
        st.down = 1;
        st.lastRolls = [];
        st.lastRollSummary = null;
        st.phase = 'KICKOFF_RETURN_CHOICE';
        E().setForcedRolls([
          { dieId: 'R', value: 3 },
          { dieId: 'Iv', value: 5 },
          { dieId: 'Br', value: 7 },
          { dieId: 'Bl', value: 10 },
          { dieId: 'P', value: 'HAIL' },
        ]);
        st.commentary = '🎓 ¡Hora de recibir el Kickoff! Elige RETORNAR (o Touchback).';
      },
      onRender(st) {
        if (st.phase === 'POST_SPECIAL_READY') {
          return {
            actionHint: '¡Genial! Pulsa «SIGUIENTE JUGADA» o «Siguiente →» para leer las cartas.',
            showNext: true,
            nextLabel: 'Siguiente →',
          };
        }
        return null;
      },
    },

    // Step 4: Leer una Carta y la Pizarra (i)
    {
      title: '4. Leer una Carta y la Pizarra ⓘ',
      spotlight: '#hand-carousel',
      body: 'Las cartas de <strong>Ataque tienen marco verde</strong>. Cada fila es una posible defensa rival y los óvalos indican <strong>qué dados se lanzan</strong> si coinciden: <span style="color:#f87171">Rojo</span> (pocas yds) → <span style="color:#4ade80">Verde</span> (muchas), <strong>Negro (D)</strong> resta yardas y <strong>Blanco (P)</strong> decide eventos especiales. ¡Toca el botón <strong>ⓘ</strong> de cualquier carta para ver su jugada en la vida real!',
      actionHint: 'Pulsa el botón «i» de cualquier carta para abrir la pizarra táctica.',
      showNext: true,
      nextLabel: 'Siguiente →',
      setup(st) {
        E().clearForcedRolls();
        st.offenseTeam = 'home';
        st.ballPos = 37;
        st.firstDownLine = 47;
        st.down = 1;
        st.isGoalToGo = false;
        st.selectedOffCard = null;
        st.selectedDefCard = null;
        st.lastRolls = [];
        st.lastRollSummary = null;
        st.teams.home.hand = makeCuratedHand('offense', ['HB_DIVE', 'SCREEN', 'SLANT', 'BOMB', 'SWEEP', 'DRAW', 'SHORT_PASS', 'OFF_TACKLE']);
        st.phase = 'PLAY_SELECT_OFF';
        playbookViewedInStep = false;
        st.commentary = '🎓 Toca el botón «i» de una carta para ver su diagrama real.';
      },
      onPlaybookViewed() {
        playbookViewedInStep = true;
      },
      onRender() {
        if (playbookViewedInStep) {
          return {
            actionHint: '¡Perfecto! Ya sabes consultar las 24 pizarras. Avanza al duelo.',
            showNext: true,
            nextLabel: 'Al Duelo →',
          };
        }
        return null;
      },
    },

    // Step 5: El Duelo Mental (HB DIVE vs PREVENT)
    {
      title: '5. El Duelo Mental (Ataque vs Defensa)',
      spotlight: '#hand-carousel',
      body: 'Ambos jugadores eligen su carta en secreto. ¡Si pillas a la defensa mal colocada consigues dados enormes! Selecciona <strong>HB DIVE</strong> (o cualquier carrera) y pulsa <strong>CONFIRMAR JUGADA</strong>. El bot usará <strong>PREVENT</strong> (defensa profunda de pase)… ¡mira qué ventaja!',
      actionHint: 'Toca «HB DIVE» y pulsa «CONFIRMAR JUGADA».',
      showNext: false,
      scriptedBotDef: 'PREVENT',
      setup(st) {
        E().clearForcedRolls();
        st.offenseTeam = 'home';
        st.ballPos = 37;
        st.firstDownLine = 47;
        st.down = 1;
        st.isGoalToGo = false;
        st.selectedOffCard = null;
        st.selectedDefCard = null;
        st.teams.home.hand = makeCuratedHand('offense', ['HB_DIVE', 'OFF_TACKLE', 'SWEEP', 'DRAW', 'SCREEN', 'SLANT', 'SHORT_PASS', 'BOMB']);
        st.teams.away.hand = makeCuratedHand('defense', ['PREVENT', 'GOAL_LINE', 'STRONG_SAFETY', 'COVER', 'COVER_2_SPY', 'NICKEL', 'DIME', 'INSIDE_BLITZ']);
        st.phase = 'PLAY_SELECT_OFF';
        st.commentary = '🎓 Elige «HB DIVE» y pulsa CONFIRMAR JUGADA.';
      },
      onRender(st) {
        if (st.phase === 'READY_TO_ROLL') {
          goToStep(5, true); // Run Step 6 setup to arm forced rolls while keeping revealed cards!
        }
      },
    },

    // Step 6: Lanzar Dados, 1st Down y Reloj de Carrera
    {
      title: '6. Lanzar Dados, 1st Down y Reloj',
      spotlight: '#dice-tray',
      body: '¡Mira el cruce resaltado! <strong>HB DIVE vs PREVENT</strong> te da <strong>Rojo + Marfil + Verde + D + P</strong>. Pulsa <strong>¡LANZAR DADOS!</strong> para ver cómo el balón avanza solo, la cadena roja salta al nuevo <strong>1st Down</strong> y la carrera (🔥) quema 1 carta extra del reloj.',
      actionHint: 'Pulsa «¡LANZAR DADOS!» para resolver la carrera.',
      showNext: false,
      setup(st) {
        E().setForcedRolls([
          { dieId: 'R', value: 3 },
          { dieId: 'Iv', value: 5 },
          { dieId: 'G', value: 14 },
          { dieId: 'D', value: -3 },
          { dieId: 'P', value: 'HAIL' },
        ]);
        st.commentary = '🎓 ¡Gran lectura! Pulsa ¡LANZAR DADOS! y consigue un 1st Down.';
      },
      onRender(st) {
        if (st.phase === 'POST_SPECIAL_READY') {
          setSpotlight('#field-wrapper');
          return {
            actionHint: '¡+19 yds y 1st DOWN! Pulsa «Siguiente →» para ver el Breakaway.',
            showNext: true,
            nextLabel: 'Siguiente →',
          };
        }
        return null;
      },
    },

    // Step 7: Breakaway (⚡) y Control de Reloj en Pase
    {
      title: '7. Breakaway (⚡) y Reloj en Pase',
      spotlight: '#hand-carousel',
      body: 'El <strong>Dado de Jugada (P)</strong> trae el rayo <strong>⚡ Breakaway</strong>: avanzas las yardas obtenidas y <strong>vuelves a lanzar</strong> para sumar más <em>(errata oficial: si sale negativo, puedes declararte caído sin repetir)</em>. Elige <strong>SCREEN</strong> y descubre un pase explosivo con Breakaway. Al terminar, verás la opción de <strong>correr el reloj</strong> o guardar carta.',
      actionHint: 'Elige «SCREEN», confirma y lanza dos veces.',
      showNext: false,
      scriptedBotDef: 'STRONG_SAFETY',
      setup(st) {
        subStage = 0;
        st.offenseTeam = 'home';
        st.ballPos = 56;
        st.firstDownLine = 66;
        st.down = 1;
        st.isGoalToGo = false;
        st.selectedOffCard = null;
        st.selectedDefCard = null;
        st.lastRolls = [];
        st.lastRollSummary = null;
        st.teams.home.hand = makeCuratedHand('offense', ['SCREEN', 'SLANT', 'BUTTON_HOOK', 'SHORT_PASS', 'MEDIUM_PASS', 'BOMB', 'DRAW', 'HB_DIVE']);
        st.teams.away.hand = makeCuratedHand('defense', ['STRONG_SAFETY', 'COVER', 'COVER_2_SPY', 'COVER_3', 'NICKEL', 'DIME', 'GOAL_LINE', 'PREVENT']);
        st.phase = 'PLAY_SELECT_OFF';
        E().setForcedRolls([
          { dieId: 'G', value: 12 },
          { dieId: 'Y', value: 10 },
          { dieId: 'Bl', value: 10 },
          { dieId: 'Br', value: 7 },
          { dieId: 'Iv', value: 6 },
          { dieId: 'R', value: 5 },
          { dieId: 'D', value: -1 },
          { dieId: 'P', value: 'BREAKAWAY' },
        ]);
        st.commentary = '🎓 Elige «SCREEN» (o cualquier pase) para vivir un ⚡ BREAKAWAY.';
      },
      onRender(st) {
        if (st.phase === 'READY_TO_ROLL' && !st.breakawayActive) {
          setSpotlight('#context-controls');
          return { actionHint: 'Pulsa «¡LANZAR DADOS!» para activar el rayo ⚡ Breakaway.' };
        }
        if (st.phase === 'READY_TO_ROLL' && st.breakawayActive) {
          if (subStage === 0) {
            subStage = 1;
            E().setForcedRolls([
              { dieId: 'G', value: 10 },
              { dieId: 'Y', value: 8 },
              { dieId: 'Bl', value: 10 },
              { dieId: 'Br', value: 7 },
              { dieId: 'Iv', value: 5 },
              { dieId: 'R', value: 3 },
              { dieId: 'D', value: 0 },
              { dieId: 'P', value: 'HAIL' },
            ]);
          }
          setSpotlight('#context-controls');
          return { actionHint: '¡⚡ BREAKAWAY! Pulsa «¡VOLVER A LANZAR!» para sumar aún más yardas.' };
        }
        if (st.phase === 'PASS_CLOCK_BURN') {
          setSpotlight('#context-controls');
          return {
            actionHint: 'Pase completado: decide si correr el reloj (-1 carta) o seguir.',
          };
        }
        if (st.phase === 'POST_SPECIAL_READY') {
          return {
            actionHint: '¡Brutal Breakaway! Pulsa «Siguiente →» para aprender Penalizaciones.',
            showNext: true,
            nextLabel: 'Siguiente →',
          };
        }
        return null;
      },
    },

    // Step 8: Penalizaciones (🚩)
    {
      title: '8. Penalizaciones (🚩) y 5A',
      spotlight: '#hand-carousel',
      body: 'Cuando sale <strong>🚩 Bandera</strong> en el dado P, se lanzan <strong>Árbitro (REF)</strong> y <strong>Penalización (PEN)</strong>. Si sale <strong>O</strong> o <strong>D</strong>, el rival decide <strong>Aceptar o Declinar</strong>. La mitad de la distancia solo se aplica si la falta entraría en la endzone (redondeada arriba, máx. yarda 1). Si acepta: vuelven las cartas y se repite el down (con <strong>5A</strong> defensivo o si cruza el marcador, <strong>1st Down automático</strong>).',
      actionHint: 'Juega cualquier carta y resuelve la bandera amarilla.',
      showNext: false,
      scriptedBotDef: 'COVER',
      setup(st) {
        st.offenseTeam = 'home';
        st.ballPos = 77;
        st.firstDownLine = 87;
        st.down = 1;
        st.isGoalToGo = false;
        st.selectedOffCard = null;
        st.selectedDefCard = null;
        st.lastRolls = [];
        st.lastRollSummary = null;
        st.teams.home.hand = makeCuratedHand('offense', ['SLANT', 'HB_DIVE', 'OFF_TACKLE', 'SCREEN', 'DRAW', 'RP_OPTION', 'SHORT_PASS', 'BOMB']);
        st.teams.away.hand = makeCuratedHand('defense', ['COVER', 'STRONG_SAFETY', 'GOAL_LINE', 'INSIDE_BLITZ', 'NICKEL', 'COVER_3', 'DIME', 'PREVENT']);
        st.phase = 'PLAY_SELECT_OFF';
        E().setForcedRolls([
          { dieId: 'Bl', value: 7 },
          { dieId: 'Y', value: 5 },
          { dieId: 'Br', value: 3 },
          { dieId: 'Iv', value: 2 },
          { dieId: 'R', value: 1 },
          { dieId: 'G', value: 10 },
          { dieId: 'D', value: 0 },
          { dieId: 'P', value: 'FLAG' },
          { dieId: 'REF', value: 'D' },
          { dieId: 'PEN', value: '5A' },
        ]);
        st.commentary = '🎓 Elige cualquier carta para ver una 🚩 Penalización en acción.';
      },
      onRender(st) {
        if (st.phase === 'READY_TO_ROLL' || st.phase === 'PENALTY_ROLL') {
          setSpotlight('#context-controls');
          return {
            actionHint: st.phase === 'PENALTY_ROLL'
              ? '¡Pañuelo amarillo! Pulsa «LANZAR ÁRBITRO + PENALIZACIÓN».'
              : 'Pulsa «¡LANZAR DADOS!» para sacar la bandera 🚩.',
          };
        }
        if (st.phase === 'PENALTY_DECISION') {
          setSpotlight('#context-controls');
          return { actionHint: '¡Falta defensiva 5A! Pulsa «ACEPTAR PENALIZACIÓN» (o declínala).' };
        }
        if (st.phase === 'POST_SPECIAL_READY') {
          return {
            actionHint: '¡5A defensivo = +5 yds, 1st Down automático y cartas devueltas!',
            showNext: true,
            nextLabel: 'Siguiente →',
          };
        }
        return null;
      },
    },

    // Step 9: Turnovers (T), Jugada Rota (X) y Doble Dado Negro (D, D)
    {
      title: '9. Turnovers (T), X y Doble D',
      spotlight: '#hand-carousel',
      body: 'Si sale <strong>T</strong> en el dado P, lanzas el <strong>Árbitro</strong>: solo si también sale <strong>T</strong> hay fumble o intercepción. Otros dos detalles clave: <strong>X</strong> = jugada rota (0 yardas) y si el cruce muestra <strong>dos dados negros (D, D)</strong>, solo se aplica el <strong>peor resultado</strong> (no se suman).',
      actionHint: 'Juega cualquier carta y comprueba el posible Turnover (T).',
      showNext: false,
      scriptedBotDef: 'COVER_2_SPY',
      setup(st) {
        st.offenseTeam = 'home';
        st.ballPos = 82;
        st.firstDownLine = 92;
        st.down = 1;
        st.isGoalToGo = false;
        st.selectedOffCard = null;
        st.selectedDefCard = null;
        st.lastRolls = [];
        st.lastRollSummary = null;
        st.teams.home.hand = makeCuratedHand('offense', ['SHORT_PASS', 'SLANT', 'HB_DIVE', 'SWEEP', 'SCREEN', 'DRAW', 'BUTTON_HOOK', 'OFF_TACKLE']);
        st.teams.away.hand = makeCuratedHand('defense', ['COVER_2_SPY', 'COVER', 'NICKEL', 'STRONG_SAFETY', 'GOAL_LINE', 'DIME', 'COVER_3', 'PREVENT']);
        st.phase = 'PLAY_SELECT_OFF';
        E().setForcedRolls([
          { dieId: 'Y', value: 6 },
          { dieId: 'Br', value: 5 },
          { dieId: 'Bl', value: 7 },
          { dieId: 'Iv', value: 5 },
          { dieId: 'R', value: 3 },
          { dieId: 'G', value: 10 },
          { dieId: 'D', value: -1 },
          { dieId: 'P', value: 'T' },
          { dieId: 'REF', value: 'HAIL' },
        ]);
        st.commentary = '🎓 Elige una carta para experimentar una alerta de Turnover (T).';
      },
      onRender(st) {
        if (st.phase === 'READY_TO_ROLL' || st.phase === 'CHALLENGE_ROLL') {
          setSpotlight('#context-controls');
          return {
            actionHint: st.phase === 'CHALLENGE_ROLL'
              ? '¡Peligro! Pulsa «LANZAR DADO DE ÁRBITRO (¿T?)».'
              : 'Pulsa «¡LANZAR DADOS!» para ver la alerta T.',
          };
        }
        if (st.phase === 'POST_SPECIAL_READY') {
          return {
            actionHint: '¡Salvado! No salió T en el Árbitro. ¡Ahora a por el Touchdown!',
            showNext: true,
            nextLabel: 'Anotar TD →',
          };
        }
        return null;
      },
    },

    // Step 10: Touchdown (+6), 4º Down y Punto Extra (+1 / +2)
    {
      title: '10. Touchdown (+6) y Punto Extra',
      spotlight: '#hand-carousel',
      body: 'Estás en <strong>1ST &amp; GOAL</strong> en la yarda 8 rival. ¡Anota un <strong>Touchdown (+6)</strong>! Tras anotar podrás elegir <strong>Punto Extra (+1)</strong> lanzando <em>P + REF</em> (solo falla con doble <em>X</em>) o <strong>Conversión de 2 pts</strong> desde la yarda 2 (<em>Turnover o falta ofensiva = fallo</em>). <em>(En 4º down también puedes elegir Punt —cambiando cualquier dado por P en Opción B— o Field Goal sin límite de yardas, descartando 1 carta de la mano.)</em>',
      actionHint: 'Elige una jugada, lanza y anota tu primer Touchdown.',
      showNext: false,
      scriptedBotDef: 'PREVENT',
      setup(st) {
        st.offenseTeam = 'home';
        st.ballPos = 92;
        st.firstDownLine = 100;
        st.down = 1;
        st.isGoalToGo = true;
        st.selectedOffCard = null;
        st.selectedDefCard = null;
        st.lastRolls = [];
        st.lastRollSummary = null;
        st.teams.home.hand = makeCuratedHand('offense', ['HB_DIVE', 'FB_STRONG', 'OFF_TACKLE', 'SWEEP', 'SCREEN', 'SLANT', 'SHORT_PASS', 'DRAW']);
        st.teams.away.hand = makeCuratedHand('defense', ['PREVENT', 'NICKEL', 'DIME', 'COVER_3', 'COVER', 'STRONG_SAFETY', 'GOAL_LINE', 'INSIDE_BLITZ']);
        st.phase = 'PLAY_SELECT_OFF';
        E().setForcedRolls([
          { dieId: 'Bl', value: 12 },
          { dieId: 'G', value: 14 },
          { dieId: 'Y', value: 10 },
          { dieId: 'Br', value: 8 },
          { dieId: 'Iv', value: 6 },
          { dieId: 'R', value: 5 },
          { dieId: 'D', value: 0 },
          { dieId: 'P', value: 'HAIL' },
        ]);
        st.commentary = '🎓 ¡1ST & GOAL en la yarda 8! Elige tu jugada de Touchdown.';
      },
      onRender(st) {
        if (st.phase === 'READY_TO_ROLL') {
          setSpotlight('#context-controls');
          return { actionHint: 'Pulsa «¡LANZAR DADOS!» para cruzar la línea de gol.' };
        }
        if (st.phase === 'PAT_CHOICE') {
          E().setForcedRolls([
            { dieId: 'P', value: 'HAIL' },
            { dieId: 'REF', value: 'MARY' },
          ]);
          setSpotlight('#context-controls');
          return { actionHint: '🎉 ¡TOUCHDOWN (+6)! Ahora pulsa «PUNTO EXTRA (+1)».' };
        }
        if (st.phase === 'POST_SPECIAL_READY') {
          return {
            actionHint: '¡7-0 en el marcador! Pulsa «A Defender →» para probar Defensa.',
            showNext: true,
            nextLabel: 'A Defender →',
          };
        }
        return null;
      },
    },

    // Step 11: Jugando en Defensa y Tiempos Muertos
    {
      title: '11. Defensa y Tiempos Muertos',
      spotlight: '#hand-carousel',
      body: 'Ahora te toca <strong>defender</strong> (cartas con <strong>marco gris</strong>). El rival está en <strong>3RD &amp; 2</strong>: ¡ideal para <strong>GOAL LINE</strong> o <strong>STRONG SAFETY</strong>! Si alguna vez quieres una carta del descarte (+1 al reloj) o renovar tu mano, pulsa <strong>⏱ Tiempo muerto</strong> antes de confirmar.',
      actionHint: 'Elige «GOAL LINE» o «STRONG SAFETY» para frenar al bot.',
      showNext: false,
      scriptedBotOff: 'HB_DIVE',
      setup(st) {
        st.offenseTeam = 'away';
        st.ballPos = 70; // Away's own 30 attacking left toward 0
        st.firstDownLine = 68; // 3rd & 2!
        st.down = 3;
        st.isGoalToGo = false;
        st.selectedOffCard = null;
        st.selectedDefCard = null;
        st.lastRolls = [];
        st.lastRollSummary = null;
        st.teams.away.hand = makeCuratedHand('offense', ['HB_DIVE', 'OFF_TACKLE', 'SWEEP', 'FB_STRONG', 'DRAW', 'SLANT', 'SHORT_PASS', 'BOMB']);
        st.teams.home.hand = makeCuratedHand('defense', ['GOAL_LINE', 'STRONG_SAFETY', 'INSIDE_BLITZ', 'SHORT_RUN_DEF', 'COVER', 'NICKEL', 'DIME', 'PREVENT']);
        st.phase = 'PLAY_SELECT_OFF'; // Bot picks HB_DIVE automatically!
        E().setForcedRolls([
          { dieId: 'R', value: 0 },
          { dieId: 'Iv', value: 1 },
          { dieId: 'Br', value: 3 },
          { dieId: 'Y', value: 5 },
          { dieId: 'Bl', value: 7 },
          { dieId: 'G', value: 10 },
          { dieId: 'D', value: -3 },
          { dieId: 'D', value: -1 },
          { dieId: 'D', value: 0 },
          { dieId: 'P', value: 'MARY' },
        ]);
        st.commentary = '🎓 El bot (ataque) se prepara en 3RD & 2... ¡Elige tu defensa!';
      },
      onRender(st) {
        if (st.phase === 'PLAY_SELECT_DEF') {
          setSpotlight('#hand-carousel');
          return { actionHint: 'Elige «GOAL LINE» (¡doble dado D!) o «STRONG SAFETY» y confirma.' };
        }
        if (st.phase === 'READY_TO_ROLL') {
          setSpotlight('#context-controls');
          return { actionHint: 'Pulsa «¡LANZAR DADOS!» para parar la carrera rival.' };
        }
        if (st.phase === 'POST_SPECIAL_READY') {
          return {
            actionHint: '¡Gran parada defensiva! Ahora repasamos las reglas especiales.',
            showNext: true,
            nextLabel: 'Resumen Final →',
          };
        }
        return null;
      },
    },

    // Step 12: Reglas Avanzadas
    {
      title: '12. Reglas Avanzadas Oficiales',
      spotlight: '#field-wrapper',
      body: 'Últimos ases oficiales bajo la manga:<br>' +
        '• <strong>Onside Kick:</strong> desde tu yarda 30 (<em>R+M+P+REF</em>); recuperas si sumas <strong>≥10 y sale T</strong>. Si falla, avanza solo las yardas sacadas.<br>' +
        '• <strong>Hail Mary:</strong> última jugada (incl. prórroga) desde tu yarda 35+; descarta tu mano restante y <strong>HAIL + MARY</strong> = ¡TD milagroso!<br>' +
        '• <strong>Safety (+2):</strong> placar al ataque en su propia endzone.<br>' +
        '• <strong>Prórroga:</strong> muerte súbita pura (el primero que anote TD, FG o Safety gana al instante, sin PAT).',
      actionHint: 'Avanza al último paso para ver Equipos NFL, Comparador y Opcionales.',
      showNext: true,
      nextLabel: 'NFL y Opcionales →',
      setup(st) {
        E().clearForcedRolls();
        st.phase = 'POST_SPECIAL_READY';
        st.pendingNextPhase = 'NEXT_PLAY';
        st.commentary = '🎓 Tutorial Paso 12: Reglas especiales y prórroga.';
      },
    },

    // Step 13: Equipos NFL, Comparador de Dados y Reglas Opcionales
    {
      title: '13. ¡Graduado! NFL, 📊 y ⚙️',
      spotlight: '.hud-actions',
      body: 'Ya dominas el juego base. Para llevarlo al siguiente nivel:<br>' +
        '• <strong>32 Equipos NFL:</strong> cada franquicia ajusta sus <strong>7 dados de equipo</strong> (<em>RUN, PASS, DEF</em>), dejando fijos <code>P, REF, PEN</code>. Incluye opción de equipo aleatorio para el Bot.<br>' +
        '• <strong>Comparador de Dados (📊):</strong> compara las 6 caras, media, Δ vs base, rango y volatilidad (σ) de cualquier dado entre los 32 equipos.<br>' +
        '• <strong>Reglas Opcionales (⚙️):</strong> activa cuando quieras <em>Turnovers opcionales</em>, <em>3 Breakaways = TD</em>, <em>Squib Kick</em>, <em>Advanced Broken Plays (-3)</em> y <em>Kickoffs/Punts con d20</em>.',
      actionHint: '🎓 ¡Tutorial completado! Ya estás listo para dominar la liga.',
      showNext: false,
      isFinal: true,
      setup(st) {
        E().clearForcedRolls();
        st.phase = 'POST_SPECIAL_READY';
        st.pendingNextPhase = 'NEXT_PLAY';
        st.commentary = '🏆 ¡Has completado el tutorial completo de 1st & Goal!';
      },
    },
  ];

  // ---- Core API ----
  function isActive() {
    return active;
  }

  function start() {
    active = true;
    stepIndex = 0;
    stepInitialized = false;
    subStage = 0;
    playbookViewedInStep = false;
    lastSpokenHint = '';
    bindVoiceControls();
    const cfg = {
      mode: '1p',
      difficulty: 'medium',
      humanTeam: 'home',
      homeName: 'TÚ',
      awayName: 'RIVAL',
    };
    UI().startTutorialState(cfg);
    goToStep(0, true);
  }

  function exit(afterAction = null) {
    active = false;
    stepInitialized = false;
    stopNarration();
    clearSpotlight();
    E().clearForcedRolls();
    const coach = $('tutorial-coach');
    if (coach) coach.classList.add('hidden');
    if (afterAction === 'easy') {
      UI().startQuickEasyMatch();
    } else if (afterAction === 'menu') {
      UI().returnToMenu();
    }
  }

  function goToStep(idx, runSetup = true) {
    if (idx < 0) idx = 0;
    if (idx >= STEPS.length) {
      exit('menu');
      return;
    }
    stepIndex = idx;
    stepInitialized = true;
    lastSpokenHint = '';
    const step = STEPS[stepIndex];
    const st = UI().getState();
    if (runSetup && step.setup && st) {
      st.breakawayActive = false;
      st.breakawayAccumYards = 0;
      st.breakawayLastYards = 0;
      st.pendingSubEvent = null;
      st.callout = null;
      step.setup(st);
    }
    UI().render();
    renderCoachBanner();
    setSpotlight(step.spotlight);
    if (voiceEnabled) {
      speakCurrentStep(false);
    }
  }

  function renderCoachBanner(override = null) {
    const coach = $('tutorial-coach');
    if (!coach) return;
    if (!active) {
      coach.classList.add('hidden');
      return;
    }

    const step = STEPS[stepIndex];
    const pct = Math.round(((stepIndex + 1) / STEPS.length) * 100);
    const showNext = override && override.showNext !== undefined ? override.showNext : step.showNext;
    const nextLabel = (override && override.nextLabel) || step.nextLabel || 'Siguiente →';
    const actionHint = (override && override.actionHint) || step.actionHint || '';

    $('tut-step-badge').textContent = `Paso ${stepIndex + 1} / ${STEPS.length}`;
    $('tut-progress-fill').style.width = `${pct}%`;
    $('tut-title').textContent = step.title;
    $('tut-body').innerHTML = step.body;
    $('tut-hint').textContent = actionHint;

    const actions = $('tut-actions');
    actions.innerHTML = '';

    if (step.isFinal) {
      const btnPlay = document.createElement('button');
      btnPlay.type = 'button';
      btnPlay.className = 'btn btn-sm btn-primary';
      btnPlay.textContent = '🤖 Jugar vs Bot (Fácil)';
      btnPlay.addEventListener('click', () => {
        S().playClick();
        exit('easy');
      });

      const btnMenu = document.createElement('button');
      btnMenu.type = 'button';
      btnMenu.className = 'btn btn-sm btn-outline';
      btnMenu.textContent = '🏠 Menú';
      btnMenu.addEventListener('click', () => {
        S().playClick();
        exit('menu');
      });

      actions.appendChild(btnPlay);
      actions.appendChild(btnMenu);
    } else {
      if (showNext) {
        const btnNext = document.createElement('button');
        btnNext.type = 'button';
        btnNext.className = 'btn btn-sm btn-gold';
        btnNext.textContent = nextLabel;
        btnNext.addEventListener('click', () => {
          S().playClick();
          goToStep(stepIndex + 1, true);
        });
        actions.appendChild(btnNext);
      } else {
        const btnSkip = document.createElement('button');
        btnSkip.type = 'button';
        btnSkip.className = 'btn btn-sm btn-outline';
        btnSkip.textContent = 'Saltar →';
        btnSkip.addEventListener('click', () => {
          S().playClick();
          goToStep(stepIndex + 1, true);
        });
        actions.appendChild(btnSkip);
      }

      const btnExit = document.createElement('button');
      btnExit.type = 'button';
      btnExit.className = 'btn btn-sm btn-outline tut-exit-btn';
      btnExit.textContent = 'Salir';
      btnExit.addEventListener('click', () => {
        S().playClick();
        exit('menu');
      });
      actions.appendChild(btnExit);
    }

    coach.classList.remove('hidden');
  }

  function onRender(st) {
    if (!active || !stepInitialized || !st) return;
    const step = STEPS[stepIndex];
    const override = step.onRender ? step.onRender(st) : null;
    if (active && step === STEPS[stepIndex]) {
      renderCoachBanner(override);
      if (override && override.actionHint && override.actionHint !== lastSpokenHint) {
        lastSpokenHint = override.actionHint;
        if (voiceEnabled) speakText(override.actionHint, false);
      }
    }
  }

  function onPlaybookViewed() {
    if (!active) return;
    const step = STEPS[stepIndex];
    if (step && step.onPlaybookViewed) {
      step.onPlaybookViewed();
      const override = step.onRender ? step.onRender(UI().getState()) : null;
      renderCoachBanner(override);
      if (override && override.actionHint && override.actionHint !== lastSpokenHint) {
        lastSpokenHint = override.actionHint;
        if (voiceEnabled) speakText(override.actionHint, false);
      }
    }
  }

  function getScriptedBotPlay(st) {
    if (!active || !st) return null;
    const step = STEPS[stepIndex];
    if (!step) return null;
    if (st.phase === 'PLAY_SELECT_DEF' && step.scriptedBotDef) return step.scriptedBotDef;
    if (st.phase === 'PLAY_SELECT_OFF' && step.scriptedBotOff) return step.scriptedBotOff;
    return null;
  }

  return {
    isActive,
    start,
    exit,
    goToStep,
    onRender,
    onPlaybookViewed,
    getScriptedBotPlay,
  };
})();

window.TutorialManager = TutorialManager;
