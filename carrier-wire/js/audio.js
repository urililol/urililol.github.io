// Procedural Web Audio API synthesizer for jet engine, countdown telemetry, wire catch & crash SFX

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.initialized = false;
    this.masterGain = null;
    this.engineGain = null;
    this.engineFilter = null;
    this.turbineOsc = null;
    this.turbineGain = null;
    this.oceanGain = null;
  }

  unlock() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.45;
    this.masterGain.connect(this.ctx.destination);

    // Build reusable 2-second noise buffer
    const sr = this.ctx.sampleRate;
    const len = sr * 2;
    const buffer = this.ctx.createBuffer(1, len, sr);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.14) * 0.7;
    }
    this.noiseBuffer = buffer;

    // Continuous jet roar loop
    const noiseSrc = this.ctx.createBufferSource();
    noiseSrc.buffer = buffer;
    noiseSrc.loop = true;

    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'bandpass';
    this.engineFilter.frequency.value = 340;
    this.engineFilter.Q.value = 0.75;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.0001;

    noiseSrc.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);
    noiseSrc.start();

    // Subtle turbine whine oscillator
    this.turbineOsc = this.ctx.createOscillator();
    this.turbineOsc.type = 'sawtooth';
    this.turbineOsc.frequency.value = 185;
    const turbFilter = this.ctx.createBiquadFilter();
    turbFilter.type = 'lowpass';
    turbFilter.frequency.value = 460;
    this.turbineGain = this.ctx.createGain();
    this.turbineGain.gain.value = 0.0001;
    this.turbineOsc.connect(turbFilter);
    turbFilter.connect(this.turbineGain);
    this.turbineGain.connect(this.masterGain);
    this.turbineOsc.start();

    // Subtle ocean wind bed
    const oceanSrc = this.ctx.createBufferSource();
    oceanSrc.buffer = buffer;
    oceanSrc.loop = true;
    const oceanFilter = this.ctx.createBiquadFilter();
    oceanFilter.type = 'lowpass';
    oceanFilter.frequency.value = 210;
    this.oceanGain = this.ctx.createGain();
    this.oceanGain.gain.value = 0.05;
    oceanSrc.connect(oceanFilter);
    oceanFilter.connect(this.oceanGain);
    this.oceanGain.connect(this.masterGain);
    oceanSrc.start();

    this.initialized = true;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.45, this.ctx.currentTime, 0.04);
    }
  }

  updateEngine(active, throttle, afterburner, stallFactor) {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (!active || throttle <= 0.04) {
      this.engineGain.gain.setTargetAtTime(0.0001, now, 0.14);
      this.turbineGain.gain.setTargetAtTime(0.0001, now, 0.14);
      return;
    }

    const roar = 0.12 + throttle * 0.24 + afterburner * 0.24;
    const cutoff = 260 + throttle * 520 + afterburner * 640 - stallFactor * 90;
    const whineFreq = 165 + throttle * 160 + afterburner * 80;
    this.engineGain.gain.setTargetAtTime(roar, now, 0.08);
    this.engineFilter.frequency.setTargetAtTime(cutoff, now, 0.08);
    this.turbineOsc.frequency.setTargetAtTime(whineFreq, now, 0.08);
    this.turbineGain.gain.setTargetAtTime(0.025 + throttle * 0.032, now, 0.08);
  }

  playCountdownBeep(isGo = false) {
    if (!this.initialized || this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isGo ? 880 : 540, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(isGo ? 0.16 : 0.1, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + (isGo ? 0.26 : 0.14));
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + (isGo ? 0.28 : 0.16));
  }

  playWireCatch() {
    if (!this.initialized || this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    // Metallic hook clank
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(115, now + 0.28);
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.34);

    // Cable tension zip
    const zip = this.ctx.createOscillator();
    const zipGain = this.ctx.createGain();
    zip.type = 'sawtooth';
    zip.frequency.setValueAtTime(680, now + 0.03);
    zip.frequency.exponentialRampToValueAtTime(190, now + 1.15);
    zipGain.gain.setValueAtTime(0.06, now + 0.03);
    zipGain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
    zip.connect(zipGain);
    zipGain.connect(this.masterGain);
    zip.start(now + 0.03);
    zip.stop(now + 1.25);
  }

  playHookSkip() {
    if (!this.initialized || this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    // Heavy deck thud + metallic hook scrape bounce
    const thud = this.ctx.createOscillator();
    const thudGain = this.ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(145, now);
    thud.frequency.exponentialRampToValueAtTime(48, now + 0.18);
    thudGain.gain.setValueAtTime(0.36, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    thud.connect(thudGain);
    thudGain.connect(this.masterGain);
    thud.start(now);
    thud.stop(now + 0.22);

    const scrape = this.ctx.createOscillator();
    const scrapeGain = this.ctx.createGain();
    scrape.type = 'sawtooth';
    scrape.frequency.setValueAtTime(920, now);
    scrape.frequency.exponentialRampToValueAtTime(340, now + 0.16);
    scrapeGain.gain.setValueAtTime(0.09, now);
    scrapeGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    scrape.connect(scrapeGain);
    scrapeGain.connect(this.masterGain);
    scrape.start(now);
    scrape.stop(now + 0.2);
  }

  playMissileWarning() {
    if (!this.initialized || this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    // Authentic RWR radar lock-on triple chirp
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.11;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(i % 2 === 0 ? 1320 : 1580, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.075, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.085);
    }
  }

  playMissileLaunch() {
    if (!this.initialized || this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(620, now);
    filter.frequency.exponentialRampToValueAtTime(1600, now + 0.22);
    filter.frequency.exponentialRampToValueAtTime(340, now + 0.65);
    filter.Q.value = 1.2;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.68);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.72);
  }

  playFlakBurst() {
    if (!this.initialized || this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(90, now + 0.32);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.38);
  }

  playEngineFailure() {
    if (!this.initialized || this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    // Compressor stall bang + cockpit master caution alarm
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(480, now);
      filter.frequency.exponentialRampToValueAtTime(85, now + 0.45);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.42, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      src.start(now);
      src.stop(now + 0.5);
    }

    const freqs = [880, 620, 880, 620];
    freqs.forEach((f, idx) => {
      const t = now + 0.08 + idx * 0.14;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.08, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.12);
    });
  }

  playVictoryChime() {
    if (!this.initialized || this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.085;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.55);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.58);
    });
  }

  playCrash(isSplash = false) {
    if (!this.initialized || this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(isSplash ? 950 : 620, now);
    filter.frequency.exponentialRampToValueAtTime(95, now + 0.9);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.55, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.05);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 1.1);
  }

  playThunder() {
    if (!this.initialized || this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime + 0.12;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(190, now);
    filter.frequency.exponentialRampToValueAtTime(52, now + 1.85);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.42, now + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.9);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 1.95);
  }
}
