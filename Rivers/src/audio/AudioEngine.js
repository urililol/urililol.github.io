export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.muted = false;
    this.initialized = false;

    this.noiseBuffer = null;
    this.riverNodes = null;
  }

  init() {
    if (this.initialized && this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.78;
      this.masterGain.connect(this.ctx.destination);

      this.noiseBuffer = this._createPinkBrownNoiseBuffer(3.0);
      this._setupRiverAmbience();
      this.initialized = true;

      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    } catch {
      // Ignore Web Audio errors when blocked before gesture
    }
  }

  _ensureReady() {
    if (!this.initialized) {
      this.init();
    }
    if (!this.ctx || !this.masterGain) return false;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx.state === 'running';
  }

  _createPinkBrownNoiseBuffer(durationSec) {
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * durationSec);
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    // Paul Kellet pink noise blended with brownian low-end for rich whitewater roar
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    let brown = 0;

    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
      b6 = white * 0.115926;

      brown = (brown + 0.03 * white) / 1.03;
      data[i] = Math.max(-1, Math.min(1, pink * 0.65 + brown * 1.4));
    }

    // Short crossfade at loop seam so looping is completely click-free
    const fadeSamples = Math.min(2048, Math.floor(length * 0.05));
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      const tailIdx = length - fadeSamples + i;
      const blended = data[i] * t + data[tailIdx] * (1 - t);
      data[i] = blended;
      data[tailIdx] = blended;
    }

    return buffer;
  }

  _setupRiverAmbience() {
    if (!this.ctx || !this.noiseBuffer) return;

    const source = this.ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = true;

    // Deep river rumble channel
    const rumbleFilter = this.ctx.createBiquadFilter();
    rumbleFilter.type = 'lowpass';
    rumbleFilter.frequency.value = 240;
    rumbleFilter.Q.value = 0.7;

    const rumbleGain = this.ctx.createGain();
    rumbleGain.gain.value = 0;

    // Frothy whitewater hiss channel
    const frothFilter = this.ctx.createBiquadFilter();
    frothFilter.type = 'bandpass';
    frothFilter.frequency.value = 1150;
    frothFilter.Q.value = 0.75;

    const frothGain = this.ctx.createGain();
    frothGain.gain.value = 0;

    source.connect(rumbleFilter);
    rumbleFilter.connect(rumbleGain);
    rumbleGain.connect(this.masterGain);

    source.connect(frothFilter);
    frothFilter.connect(frothGain);
    frothGain.connect(this.masterGain);

    source.start();

    this.riverNodes = {
      source,
      rumbleFilter,
      rumbleGain,
      frothFilter,
      frothGain,
    };
  }

  updateRiver(rapidIntensity = 0, speed = 0, active = true) {
    if (!this.ctx || !this.riverNodes) return;
    const now = this.ctx.currentTime;
    const { rumbleFilter, rumbleGain, frothFilter, frothGain } = this.riverNodes;

    if (!active) {
      rumbleGain.gain.setTargetAtTime(0, now, 0.15);
      frothGain.gain.setTargetAtTime(0, now, 0.15);
      return;
    }

    const intensity = Math.max(0, Math.min(1, rapidIntensity));
    const speedFactor = Math.max(0, Math.min(1, speed / 22));

    const targetRumbleFreq = 180 + intensity * 280 + speedFactor * 140;
    const targetRumbleGain = 0.14 + intensity * 0.24 + speedFactor * 0.12;

    const targetFrothFreq = 850 + intensity * 1450 + speedFactor * 600;
    const targetFrothGain = 0.04 + intensity * 0.18 + speedFactor * 0.08;

    rumbleFilter.frequency.setTargetAtTime(targetRumbleFreq, now, 0.12);
    rumbleGain.gain.setTargetAtTime(targetRumbleGain, now, 0.12);

    frothFilter.frequency.setTargetAtTime(targetFrothFreq, now, 0.12);
    frothGain.gain.setTargetAtTime(targetFrothGain, now, 0.12);
  }

  stopAmbience() {
    if (!this.ctx || !this.riverNodes) return;
    const now = this.ctx.currentTime;
    this.riverNodes.rumbleGain.gain.setTargetAtTime(0, now, 0.1);
    this.riverNodes.frothGain.gain.setTargetAtTime(0, now, 0.1);
  }

  playImpact(intensity = 0.7, vehicleType = 'raft') {
    if (!this._ensureReady()) return;
    const now = this.ctx.currentTime;
    const amp = Math.max(0.15, Math.min(1, intensity));

    // Hull thud oscillator tuned per craft material
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();

    if (vehicleType === 'kayak') {
      // Hollow composite shell knock
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(240 + amp * 70, now);
      osc.frequency.exponentialRampToValueAtTime(82, now + 0.16);
      oscGain.gain.setValueAtTime(0.36 * amp, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    } else if (vehicleType === 'hydrospeed') {
      // Dense foam board thud
      osc.type = 'sine';
      osc.frequency.setValueAtTime(155 + amp * 40, now);
      osc.frequency.exponentialRampToValueAtTime(55, now + 0.14);
      oscGain.gain.setValueAtTime(0.32 * amp, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    } else {
      // Heavy inflatable raft rubber bounce
      osc.type = 'sine';
      osc.frequency.setValueAtTime(115 + amp * 35, now);
      osc.frequency.exponentialRampToValueAtTime(38, now + 0.22);
      oscGain.gain.setValueAtTime(0.42 * amp, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    }

    osc.connect(oscGain);
    oscGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.25);

    // Rock scrape noise burst
    if (this.noiseBuffer) {
      const nSrc = this.ctx.createBufferSource();
      nSrc.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(vehicleType === 'kayak' ? 950 : 480, now);
      filter.Q.value = 1.4;

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.28 * amp, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);

      nSrc.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.masterGain);
      nSrc.start(now, Math.random() * 1.5, 0.2);
    }
  }

  playSplash(intensity = 0.6) {
    if (!this._ensureReady() || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const amp = Math.max(0.15, Math.min(1, intensity));

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2100, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.34);
    filter.Q.value = 0.85;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.32 * amp, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now, Math.random() * 1.5, 0.42);
  }

  playPaddle() {
    if (!this._ensureReady() || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(620, now);
    filter.frequency.exponentialRampToValueAtTime(240, now + 0.13);
    filter.Q.value = 1.2;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now, Math.random() * 1.5, 0.18);
  }

  playBoost() {
    if (!this._ensureReady()) return;
    const now = this.ctx.currentTime;

    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(360, now);
      filter.frequency.exponentialRampToValueAtTime(2600, now + 0.28);
      filter.Q.value = 1.25;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.36, now + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      src.start(now, Math.random() * 1.5, 0.38);
    }

    // Punchy low-end paddle surge thump
    const kick = this.ctx.createOscillator();
    const kickGain = this.ctx.createGain();
    kick.type = 'sine';
    kick.frequency.setValueAtTime(165, now);
    kick.frequency.exponentialRampToValueAtTime(52, now + 0.14);
    kickGain.gain.setValueAtTime(0.28, now);
    kickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    kick.connect(kickGain);
    kickGain.connect(this.masterGain);
    kick.start(now);
    kick.stop(now + 0.17);

    // Rising power sweep
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(560, now + 0.24);

    const oscFilter = this.ctx.createBiquadFilter();
    oscFilter.type = 'lowpass';
    oscFilter.frequency.setValueAtTime(1400, now);

    oscGain.gain.setValueAtTime(0.001, now);
    oscGain.gain.linearRampToValueAtTime(0.14, now + 0.02);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    osc.connect(oscFilter);
    oscFilter.connect(oscGain);
    oscGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  playRockslide() {
    if (!this._ensureReady()) return;
    const now = this.ctx.currentTime;

    // Deep canyon rumble bed
    if (this.noiseBuffer) {
      const rumbleSrc = this.ctx.createBufferSource();
      rumbleSrc.buffer = this.noiseBuffer;

      const lowpass = this.ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.setValueAtTime(240, now);
      lowpass.frequency.exponentialRampToValueAtTime(75, now + 0.95);
      lowpass.Q.value = 1.1;

      const rumbleGain = this.ctx.createGain();
      rumbleGain.gain.setValueAtTime(0.001, now);
      rumbleGain.gain.linearRampToValueAtTime(0.42, now + 0.06);
      rumbleGain.gain.exponentialRampToValueAtTime(0.001, now + 0.98);

      rumbleSrc.connect(lowpass);
      lowpass.connect(rumbleGain);
      rumbleGain.connect(this.masterGain);
      rumbleSrc.start(now, Math.random() * 1.2, 1.02);
    }

    // Cascading boulder clacks
    const clackTimes = [0.04, 0.16, 0.31, 0.48];
    clackTimes.forEach((offset, idx) => {
      const t = now + offset;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const baseFreq = 135 - idx * 14;
      osc.frequency.setValueAtTime(baseFreq, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.14);

      const amp = 0.26 - idx * 0.035;
      gain.gain.setValueAtTime(amp, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.16);
    });
  }

  playEnergyRefill() {
    if (!this._ensureReady()) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];

    notes.forEach((freq, idx) => {
      const t = now + idx * 0.045;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx === notes.length - 1 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.19);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.21);
    });
  }

  playChuteBoost() {
    if (!this._ensureReady()) return;
    const now = this.ctx.currentTime;

    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(520, now);
      filter.frequency.exponentialRampToValueAtTime(2900, now + 0.32);
      filter.Q.value = 1.6;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.3, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      src.start(now, Math.random() * 1.5, 0.38);
    }

    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(680, now + 0.25);

    oscGain.gain.setValueAtTime(0.001, now);
    oscGain.gain.linearRampToValueAtTime(0.16, now + 0.02);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.27);

    osc.connect(oscGain);
    oscGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  playGate() {
    if (!this._ensureReady()) return;
    const now = this.ctx.currentTime;
    const notes = [587.33, 880.0]; // D5 -> A5

    notes.forEach((freq, idx) => {
      const t = now + idx * 0.075;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.2, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  playCountdown(isGo = false) {
    if (!this._ensureReady()) return;
    const now = this.ctx.currentTime;
    const freqs = isGo ? [523.25, 1046.5] : [440];
    const dur = isGo ? 0.36 : 0.16;

    for (const freq of freqs) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = isGo ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(isGo ? 0.2 : 0.16, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }
  }

  playFinish() {
    if (!this._ensureReady()) return;
    const now = this.ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6

    chord.forEach((freq, idx) => {
      const t = now + idx * 0.09;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.18, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.58);
    });
  }

  playWreck() {
    if (!this._ensureReady()) return;
    this.playImpact(1.0, 'raft');
    this.playSplash(1.0);

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.6);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(500, now);
    filter.frequency.exponentialRampToValueAtTime(90, now + 0.6);

    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.62);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.65);
  }

  setMuted(bool) {
    this.muted = Boolean(bool);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.78, this.ctx.currentTime, 0.03);
    }
  }

  isMuted() {
    return this.muted;
  }
}
