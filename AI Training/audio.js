/**
 * audio.js — Motor de sonido procedural usando Web Audio API (sin archivos externos).
 *
 * Incluye:
 * - Ruido de motor continuo modulado por el nivel de empuje (thrust)
 * - Explosión grave al chocar
 * - Acorde ascendente al aterrizar con éxito
 * - Pequeño pulso discreto al cambiar de generación
 */

class SoundEngine {
  constructor() {
    this.enabled = true;
    this.ctx = null;
    this.noiseBuffer = null;

    // Nodos del sonido continuo de motor
    this.thrustGain = null;
    this.thrustFilter = null;

    // Control para evitar saturar audio si chocan/aterrizan 80 cohetes a la vez
    this.lastExplosionTime = 0;
    this.lastLandingTime = 0;
  }

  /**
   * Inicializa o reanuda el contexto de audio tras la primera interacción del usuario.
   */
  unlock() {
    if (!this.enabled) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this._createNoiseBuffer();
      this._initThrustLoop();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    if (!enabled) {
      this.updateThrust(0, false);
    } else {
      this.unlock();
    }
  }

  _createNoiseBuffer() {
    if (!this.ctx) return;
    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  _initThrustLoop() {
    if (!this.ctx || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 180;

    const gain = this.ctx.createGain();
    gain.gain.value = 0;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();

    this.thrustFilter = filter;
    this.thrustGain = gain;
  }

  /**
   * Ajusta suavemente el rugido del motor según la potencia actual (0..1).
   * @param {number} level
   * @param {boolean} active
   */
  updateThrust(level, active) {
    if (!this.ctx || !this.thrustGain || !this.thrustFilter) return;
    const now = this.ctx.currentTime;

    if (!this.enabled || !active || level <= 0.02 || this.ctx.state !== 'running') {
      this.thrustGain.gain.setTargetAtTime(0, now, 0.04);
      return;
    }

    const clamped = Math.max(0, Math.min(1, level));
    this.thrustGain.gain.setTargetAtTime(0.03 + clamped * 0.11, now, 0.03);
    this.thrustFilter.frequency.setTargetAtTime(160 + clamped * 520, now, 0.04);
  }

  playExplosion() {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const nowMs = performance.now();
    if (nowMs - this.lastExplosionTime < 120) return;
    this.lastExplosionTime = nowMs;

    const now = this.ctx.currentTime;

    // Ráfaga de ruido grave
    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(650, now);
      filter.frequency.exponentialRampToValueAtTime(70, now + 0.35);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      noise.start(now);
      noise.stop(now + 0.4);
    }

    // Impacto sub-grave
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(30, now + 0.28);

    const oscGain = this.ctx.createGain();
    oscGain.gain.setValueAtTime(0.18, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

    osc.connect(oscGain);
    oscGain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  playLanding() {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const nowMs = performance.now();
    if (nowMs - this.lastLandingTime < 250) return;
    this.lastLandingTime = nowMs;

    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99]; // Do - Mi - Sol

    notes.forEach((freq, idx) => {
      const start = now + idx * 0.075;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.09, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  }

  playGenTick() {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(440, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.018, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.05);
  }
}
