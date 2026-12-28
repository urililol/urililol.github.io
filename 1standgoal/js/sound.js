// ============================================================================
// 1st & Goal — Synthesized Web Audio Effects Engine (Zero External Assets)
// ============================================================================

const SoundEngine = (() => {
  let ctx = null;
  let muted = false;

  function ensureContext() {
    if (muted) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(freq, type = 'sine', duration = 0.1, gainVal = 0.12, delay = 0, endFreq = null) {
    const c = ensureContext();
    if (!c) return;
    const t = c.currentTime + delay;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + duration);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainVal, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(g);
    g.connect(c.destination);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  function noiseBurst(duration = 0.08, gainVal = 0.08, delay = 0, filterFreq = 1200, filterType = 'bandpass') {
    const c = ensureContext();
    if (!c) return;
    const sampleRate = c.sampleRate;
    const frameCount = Math.max(1, Math.floor(sampleRate * duration));
    const buffer = c.createBuffer(1, frameCount, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frameCount; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / frameCount);
    }
    const src = c.createBufferSource();
    src.buffer = buffer;

    const filter = c.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = filterFreq;
    filter.Q.value = 1.6;

    const g = c.createGain();
    const t = c.currentTime + delay;
    g.gain.setValueAtTime(gainVal, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(c.destination);
    src.start(t);
  }

  function isMuted() {
    return muted;
  }

  function setMuted(val) {
    muted = Boolean(val);
    try { localStorage.setItem('1standgoal_muted', muted ? '1' : '0'); } catch (_) {}
    return muted;
  }

  function toggleMute() {
    return setMuted(!muted);
  }

  function init() {
    try {
      const saved = localStorage.getItem('1standgoal_muted');
      if (saved === '1') muted = true;
    } catch (_) {}
  }

  function playClick() {
    tone(640, 'triangle', 0.045, 0.08, 0, 420);
  }

  function playCardFlip() {
    noiseBurst(0.075, 0.12, 0, 1800, 'highpass');
    tone(320, 'triangle', 0.06, 0.05, 0.02, 520);
  }

  function playDiceRoll() {
    for (let i = 0; i < 6; i++) {
      const delay = i * 0.075 + Math.random() * 0.025;
      noiseBurst(0.04, 0.11, delay, 900 + Math.random() * 1100, 'bandpass');
      tone(220 + Math.random() * 160, 'square', 0.025, 0.025, delay, 120);
    }
    // Settle thud
    tone(140, 'triangle', 0.09, 0.1, 0.52, 70);
  }

  function playSingleDieRoll() {
    for (let i = 0; i < 3; i++) {
      const delay = i * 0.062 + Math.random() * 0.018;
      noiseBurst(0.032, 0.1, delay, 1000 + Math.random() * 900, 'bandpass');
      tone(240 + Math.random() * 180, 'square', 0.022, 0.022, delay, 130);
    }
  }

  function playDieLand(mood = 'normal') {
    if (mood === 'gold') {
      tone(150, 'triangle', 0.08, 0.11, 0, 80);
      tone(659.25, 'triangle', 0.11, 0.1, 0.02);
      tone(987.77, 'triangle', 0.18, 0.09, 0.09);
      return;
    }
    if (mood === 'good') {
      tone(155, 'triangle', 0.07, 0.09, 0, 85);
      tone(587.33, 'triangle', 0.11, 0.07, 0.02);
      return;
    }
    if (mood === 'danger') {
      tone(115, 'sawtooth', 0.16, 0.085, 0, 58);
      noiseBurst(0.07, 0.09, 0, 460, 'lowpass');
      return;
    }
    noiseBurst(0.04, 0.085, 0, 620, 'lowpass');
    tone(145, 'triangle', 0.075, 0.095, 0, 68);
  }

  function playWhistle() {
    const c = ensureContext();
    if (!c) return;
    const t = c.currentTime;
    const osc = c.createOscillator();
    const lfo = c.createOscillator();
    const lfoGain = c.createGain();
    const g = c.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(2750, t);
    lfo.frequency.setValueAtTime(34, t);
    lfoGain.gain.setValueAtTime(110, t);

    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.09, t + 0.02);
    g.gain.setValueAtTime(0.085, t + 0.34);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);

    osc.connect(g);
    g.connect(c.destination);
    osc.start(t);
    lfo.start(t);
    osc.stop(t + 0.44);
    lfo.stop(t + 0.44);
  }

  function playFirstDown() {
    tone(523.25, 'triangle', 0.14, 0.12, 0);
    tone(659.25, 'triangle', 0.14, 0.12, 0.11);
    tone(783.99, 'triangle', 0.24, 0.13, 0.22);
  }

  function playTouchdown() {
    // Stadium fanfare chord progression + brief crowd roar
    const notes = [
      [392.0, 0.00, 0.16],
      [523.25, 0.14, 0.16],
      [659.25, 0.28, 0.16],
      [783.99, 0.42, 0.45],
      [523.25, 0.42, 0.45],
      [659.25, 0.42, 0.45],
    ];
    notes.forEach(([f, d, dur]) => tone(f, 'sawtooth', dur, 0.055, d));
    // Crowd cheer burst
    noiseBurst(0.95, 0.14, 0.22, 650, 'bandpass');
    noiseBurst(0.75, 0.09, 0.35, 1400, 'lowpass');
  }

  function playFieldGoalGood() {
    tone(440, 'triangle', 0.14, 0.12, 0);
    tone(554.37, 'triangle', 0.14, 0.12, 0.12);
    tone(659.25, 'triangle', 0.28, 0.13, 0.24);
    noiseBurst(0.55, 0.09, 0.25, 700, 'bandpass');
  }

  function playTurnover() {
    tone(415, 'sawtooth', 0.18, 0.07, 0, 310);
    tone(277, 'sawtooth', 0.32, 0.08, 0.16, 175);
    noiseBurst(0.18, 0.08, 0.05, 500, 'lowpass');
  }

  function playPenalty() {
    playWhistle();
    tone(210, 'square', 0.18, 0.05, 0.32, 165);
  }

  function playHorn() {
    tone(185, 'sawtooth', 0.65, 0.09, 0, 180);
    tone(277, 'sawtooth', 0.65, 0.07, 0, 270);
    tone(370, 'sawtooth', 0.65, 0.05, 0, 362);
  }

  function playBreakaway() {
    const seq = [523.25, 659.25, 783.99, 1046.5];
    seq.forEach((f, i) => tone(f, 'triangle', 0.13, 0.11, i * 0.07));
  }

  function playTackle() {
    noiseBurst(0.11, 0.12, 0, 320, 'lowpass');
    tone(110, 'triangle', 0.12, 0.12, 0, 48);
  }

  init();

  return {
    isMuted,
    setMuted,
    toggleMute,
    playClick,
    playCardFlip,
    playDiceRoll,
    playSingleDieRoll,
    playDieLand,
    playWhistle,
    playFirstDown,
    playTouchdown,
    playFieldGoalGood,
    playTurnover,
    playPenalty,
    playHorn,
    playBreakaway,
    playTackle,
  };
})();

window.SoundEngine = SoundEngine;
