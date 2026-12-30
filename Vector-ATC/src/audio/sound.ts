import type { SoundEffectKind } from '../types';

/**
 * Web Audio API synthesizer + optional Web Speech API pilot radio voice
 * for crisp ATC chimes, squelch clicks, build feedback, and spoken readbacks.
 */
export class AtcSoundEngine {
  private ctx: AudioContext | null = null;
  public enabled = true;
  public voiceEnabled = false;
  public ambientEnabled = false;
  public onTransmission?: () => void;
  private lastConflictMs = 0;
  private lastWakeMs = 0;
  private lastSpeakMs = 0;
  private cachedEsVoice: SpeechSynthesisVoice | null = null;
  private ambientNodes: { osc: OscillatorNode; noise: AudioBufferSourceNode; master: GainNode } | null = null;

  constructor() {
    try {
      this.ambientEnabled = window.localStorage.getItem('vector_atc_ambient_v1') === '1';
    } catch {
      this.ambientEnabled = false;
    }
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    durationSec: number,
    gainPeak: number,
    type: OscillatorType = 'sine',
    delaySec = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  /** Very brief filtered white-noise squelch burst for authentic VHF feel */
  private squelch(delaySec = 0, durationSec = 0.045): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const sampleCount = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.25;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1850;
    filter.Q.value = 2.4;

    const gain = ctx.createGain();
    const now = ctx.currentTime + delaySec;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.04, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + durationSec + 0.01);
  }

  public toggleAmbientHum(): boolean {
    this.ambientEnabled = !this.ambientEnabled;
    try {
      window.localStorage.setItem('vector_atc_ambient_v1', this.ambientEnabled ? '1' : '0');
    } catch {
      // ignore storage quota errors
    }
    this.syncAmbientHum();
    return this.ambientEnabled;
  }

  public syncAmbientHum(): void {
    if (!this.enabled || !this.ambientEnabled) {
      if (this.ambientNodes) {
        try {
          this.ambientNodes.osc.stop();
          this.ambientNodes.noise.stop();
          this.ambientNodes.master.disconnect();
        } catch {
          // ignore
        }
        this.ambientNodes = null;
      }
      return;
    }
    if (this.ambientNodes) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.011, ctx.currentTime);
    master.connect(ctx.destination);

    // Subtle 58 Hz control room console transformer hum
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(58, ctx.currentTime);
    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.32, ctx.currentTime);
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(115, ctx.currentTime);
    osc.connect(lowpass);
    lowpass.connect(oscGain);
    oscGain.connect(master);
    osc.start();

    // Very gentle filtered radar-room air/white-noise floor
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      last = last * 0.94 + (Math.random() * 2 - 1) * 0.06;
      ch[i] = last * 1.4;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;
    const nFilter = ctx.createBiquadFilter();
    nFilter.type = 'bandpass';
    nFilter.frequency.setValueAtTime(340, ctx.currentTime);
    nFilter.Q.setValueAtTime(0.7, ctx.currentTime);
    noise.connect(nFilter);
    nFilter.connect(master);
    noise.start();

    this.ambientNodes = { osc, noise, master };
  }

  private playTireChirp(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Short filtered noise burst + downward rubber chirp sweep
    const len = Math.floor(ctx.sampleRate * 0.075);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2400, now);
    bp.frequency.exponentialRampToValueAtTime(1100, now + 0.07);
    bp.Q.value = 3.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
    src.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.08);
  }

  public play(kind: SoundEffectKind): void {
    if (!this.enabled) return;
    if (this.ambientEnabled && !this.ambientNodes) this.syncAmbientHum();

    switch (kind) {
      case 'unlock':
        this.tone(587.33, 0.09, 0.05, 'triangle', 0);
        this.tone(783.99, 0.09, 0.05, 'triangle', 0.07);
        this.tone(1046.5, 0.18, 0.055, 'sine', 0.14);
        break;
      case 'build':
        // Crisp tactile construction thump + high confirm ping
        this.tone(240, 0.055, 0.045, 'triangle', 0);
        this.tone(740, 0.08, 0.04, 'sine', 0.04);
        break;
      case 'save':
        this.tone(660, 0.07, 0.038, 'sine', 0);
        this.tone(990, 0.12, 0.042, 'sine', 0.065);
        break;
      case 'ack':
        // Authentic VHF radio squelch open + confirm pip + squelch close
        this.squelch(0, 0.036);
        this.tone(1220, 0.04, 0.026, 'triangle', 0.015);
        this.squelch(0.06, 0.022);
        this.onTransmission?.();
        break;
      case 'contact':
        // VHF squelch + soft two-note radar check-in chime
        this.squelch(0, 0.028);
        this.tone(660, 0.08, 0.04, 'sine', 0.015);
        this.tone(880, 0.11, 0.045, 'sine', 0.085);
        this.onTransmission?.();
        break;
      case 'tire_chirp':
        this.playTireChirp();
        break;
      case 'combo':
        // Triumphant ascending combo level-up chord!
        this.tone(523.25, 0.09, 0.05, 'triangle', 0);
        this.tone(659.25, 0.09, 0.05, 'triangle', 0.065);
        this.tone(987.77, 0.18, 0.06, 'sine', 0.13);
        break;
      case 'wake': {
        const now = performance.now();
        if (now - this.lastWakeMs < 2400) return;
        this.lastWakeMs = now;
        this.tone(740, 0.085, 0.04, 'triangle', 0);
        this.tone(520, 0.11, 0.04, 'triangle', 0.1);
        break;
      }
      case 'landed':
        // Pleasant ascending chord for earned money + RP
        this.playTireChirp();
        this.tone(523.25, 0.1, 0.045, 'sine', 0.03);
        this.tone(659.25, 0.1, 0.045, 'sine', 0.1);
        this.tone(783.99, 0.16, 0.05, 'sine', 0.17);
        break;
      case 'departed':
        this.tone(587.33, 0.09, 0.04, 'sine', 0);
        this.tone(880, 0.15, 0.045, 'sine', 0.08);
        break;
      case 'goaround':
        this.tone(440, 0.12, 0.06, 'sawtooth', 0);
        this.tone(330, 0.18, 0.05, 'sawtooth', 0.13);
        break;
      case 'emergency':
        // Distinct urgent aviation chime (triple descending/ascending alert)
        this.tone(880, 0.11, 0.055, 'triangle', 0);
        this.tone(660, 0.11, 0.055, 'triangle', 0.13);
        this.tone(880, 0.16, 0.06, 'triangle', 0.26);
        break;
      case 'wave':
        // Dramatic Rush Hour chime
        this.tone(440, 0.1, 0.045, 'sine', 0);
        this.tone(554.37, 0.1, 0.045, 'sine', 0.09);
        this.tone(659.25, 0.18, 0.05, 'sine', 0.18);
        break;
      case 'conflict': {
        const now = performance.now();
        if (now - this.lastConflictMs < 1400) return;
        this.lastConflictMs = now;
        // Classic STCA crisp double beep
        this.tone(980, 0.09, 0.055, 'square', 0);
        this.tone(980, 0.09, 0.055, 'square', 0.14);
        break;
      }
    }
  }

  public isVoiceSupported(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  }

  /** Speak a short Spanish ATC pilot readback using Web Speech API (when voiceEnabled is on) */
  public speakRadio(text: string, callsign?: string): void {
    if (!this.enabled || !this.voiceEnabled || !this.isVoiceSupported()) return;
    const now = performance.now();
    if (now - this.lastSpeakMs < 1100) return;
    this.lastSpeakMs = now;

    try {
      const synth = window.speechSynthesis;
      if (synth.speaking || synth.pending) {
        synth.cancel();
      }
      // Clean symbols so TTS reads aviation terms naturally in Spanish
      const cleaned = text
        .replace(/°/g, ' grados')
        .replace(/\bft\b/gi, 'pies')
        .replace(/\bkt\b/gi, 'nudos')
        .replace(/\bRWY\b/g, 'pista')
        .replace(/\bILS\b/g, 'I L S')
        .replace(/\bDCT\b/g, 'directo')
        .replace(/\([^)]*\)/g, '')
        .trim();

      const utter = new SpeechSynthesisUtterance(cleaned);
      utter.lang = 'es-ES';
      utter.rate = 1.16;
      // Vary pitch slightly per callsign hash so different pilots sound subtly distinct!
      if (callsign) {
        let h = 0;
        for (let i = 0; i < callsign.length; i++) h = (h * 31 + callsign.charCodeAt(i)) % 100;
        utter.pitch = 0.85 + (h / 100) * 0.32;
      } else {
        utter.pitch = 1.0;
      }
      utter.volume = 0.72;

      if (!this.cachedEsVoice) {
        const voices = synth.getVoices();
        this.cachedEsVoice =
          voices.find((v) => v.lang.toLowerCase().startsWith('es-es')) ??
          voices.find((v) => v.lang.toLowerCase().startsWith('es')) ??
          null;
      }
      if (this.cachedEsVoice) utter.voice = this.cachedEsVoice;

      this.squelch(0, 0.035);
      this.onTransmission?.();
      synth.speak(utter);
    } catch {
      // Speech synthesis is purely optional; ignore browser restrictions gracefully
    }
  }

  public stopSpeech(): void {
    if (this.isVoiceSupported()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }
}
