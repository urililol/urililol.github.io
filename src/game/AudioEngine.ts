import { SimEvent } from './types';

/**
 * 100% procedural Web Audio synthesizer — zero external audio files.
 * Includes a dynamic low-pass underwater filter when submerged in the hold!
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private underwaterFilter: BiquadFilterNode | null = null;
  private seaGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private unlocked = false;
  public volume = 0.7;

  unlock(): void {
    if (this.unlocked) {
      if (this.ctx?.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();
    this.underwaterFilter = this.ctx.createBiquadFilter();
    this.underwaterFilter.type = 'lowpass';
    this.underwaterFilter.frequency.value = 18000;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.volume;

    this.underwaterFilter.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    // Pre-generate 2s of white noise for waves, splashes, rain, thunder
    const sampleRate = this.ctx.sampleRate;
    this.noiseBuffer = this.ctx.createBuffer(1, sampleRate * 2, sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // Continuous ocean bed
    const seaSrc = this.ctx.createBufferSource();
    seaSrc.buffer = this.noiseBuffer;
    seaSrc.loop = true;
    const seaFilter = this.ctx.createBiquadFilter();
    seaFilter.type = 'lowpass';
    seaFilter.frequency.value = 420;
    this.seaGain = this.ctx.createGain();
    this.seaGain.gain.value = 0.14;
    seaSrc.connect(seaFilter);
    seaFilter.connect(this.seaGain);
    this.seaGain.connect(this.underwaterFilter);
    seaSrc.start();

    // Continuous rain layer (scales up with storm weather)
    const rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = this.noiseBuffer;
    rainSrc.loop = true;
    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 2600;
    rainFilter.Q.value = 0.6;
    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0;
    rainSrc.connect(rainFilter);
    rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.underwaterFilter);
    rainSrc.start();

    this.unlocked = true;
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.04);
    }
  }

  updateAmbience(weatherIntensity: number, submerged: boolean, isPlaying: boolean): void {
    if (!this.ctx || !this.underwaterFilter || !this.seaGain || !this.rainGain) return;
    const now = this.ctx.currentTime;
    const targetCutoff = submerged ? 360 : 18000;
    this.underwaterFilter.frequency.setTargetAtTime(targetCutoff, now, 0.12);
    this.seaGain.gain.setTargetAtTime(isPlaying ? 0.1 + weatherIntensity * 0.16 : 0.07, now, 0.25);
    this.rainGain.gain.setTargetAtTime(isPlaying ? Math.max(0, (weatherIntensity - 0.36) * 0.22) : 0, now, 0.25);
  }

  playEvent(ev: SimEvent): void {
    if (!this.ctx || !this.underwaterFilter || !this.noiseBuffer) return;
    switch (ev.type) {
      case 'hammer_nail':
        this.tone(240 + (ev.nailIndex || 1) * 75, 110, 0.09, 'triangle', 0.38);
        this.burst(0.06, 1200, 0.18);
        break;
      case 'plank_fixed':
        this.tone(523, 660, 0.16, 'triangle', 0.25);
        this.tone(660, 880, 0.22, 'triangle', 0.22, 0.08);
        break;
      case 'plank_place':
      case 'plank_pickup':
      case 'cargo_pickup':
        this.tone(175, 120, 0.08, 'square', 0.12);
        break;
      case 'crowbar_rip':
        this.burst(0.28, 950, 0.36);
        this.tone(190, 95, 0.18, 'sawtooth', 0.22);
        break;
      case 'tar_seal':
        this.burst(0.14, 650, 0.22);
        this.tone(360, 520, 0.14, 'sine', 0.18);
        break;
      case 'tar_refill':
        this.tone(220, 440, 0.18, 'sine', 0.16);
        break;
      case 'cauldron_stoke':
        this.burst(0.32, 700, 0.28);
        this.tone(140, 260, 0.22, 'triangle', 0.16);
        break;
      case 'glass_crack':
        this.burst(0.08, 4200, 0.24);
        this.tone(1400, 920, 0.09, 'triangle', 0.14);
        break;
      case 'glass_shatter':
        this.burst(0.34, 3800, 0.36);
        this.tone(1600, 420, 0.18, 'sawtooth', 0.18);
        break;
      case 'shutter_toggle':
        this.tone(280, 140, 0.11, 'square', 0.18);
        this.burst(0.08, 900, 0.14);
        break;
      case 'hatch_toggle':
        this.tone(150, 95, 0.16, 'triangle', 0.22);
        this.burst(0.12, 620, 0.16);
        break;
      case 'bucket_fill':
      case 'bucket_empty':
        this.burst(0.22, 1600, 0.25);
        break;
      case 'pump_stroke':
        this.tone(110, 185, 0.12, 'triangle', 0.2);
        this.burst(0.12, 1100, 0.14);
        break;
      case 'pump_jam':
        this.tone(160, 75, 0.25, 'sawtooth', 0.22);
        break;
      case 'pump_unjam':
      case 'sail_stitch':
        this.burst(0.07, 2800, 0.16);
        this.tone(420 + (ev.nailIndex || 1) * 55, 560 + (ev.nailIndex || 1) * 65, 0.08, 'sine', 0.16);
        break;
      case 'sail_repair':
        this.tone(340, 540, 0.16, 'triangle', 0.2);
        break;
      case 'sail_trim':
        this.burst(0.18, 950, 0.16);
        this.tone(240, 320, 0.12, 'triangle', 0.14);
        break;
      case 'wind_sweetspot':
        this.tone(523, 784, 0.22, 'sine', 0.18);
        break;
      case 'gull_squawk':
        this.tone(1180, 640, 0.18, 'sawtooth', 0.16);
        this.tone(1020, 580, 0.22, 'sawtooth', 0.14, 0.16);
        break;
      case 'gull_scare':
        this.tone(1420, 880, 0.14, 'triangle', 0.18);
        break;
      case 'bell_ring':
        this.tone(784, 784, 0.68, 'sine', 0.28);
        this.tone(1568, 1568, 0.42, 'sine', 0.16);
        this.tone(2352, 2352, 0.25, 'sine', 0.08);
        break;
      case 'ocean_splash':
        this.burst(0.42, 900, 0.34);
        this.tone(220, 90, 0.24, 'sine', 0.18);
        break;
      case 'cauldron_burn':
        this.burst(0.2, 1600, 0.26);
        this.tone(520, 880, 0.16, 'square', 0.16);
        break;
      case 'board_ship':
        this.tone(260, 420, 0.14, 'triangle', 0.18);
        break;
      case 'breath_gasp':
        this.burst(0.28, 1200, 0.3);
        break;
      case 'drown_tick':
        this.tone(130, 80, 0.22, 'sine', 0.28);
        break;
      case 'drowned':
        this.tone(190, 68, 0.95, 'sawtooth', 0.32);
        this.burst(0.95, 280, 0.38);
        break;
      case 'door_toggle':
        this.tone(95, 72, 0.22, 'sawtooth', 0.22);
        this.burst(0.12, 500, 0.16);
        break;
      case 'rope_tie':
        this.tone(420, 320, 0.12, 'triangle', 0.16);
        break;
      case 'sail_tear':
        this.burst(0.32, 2200, 0.28);
        break;
      case 'reef_hit':
        this.tone(85, 38, 0.48, 'sawtooth', 0.45);
        this.burst(0.45, 480, 0.5);
        break;
      case 'reef_dodge':
        this.tone(440, 587, 0.12, 'sine', 0.08);
        break;
      case 'leak_spawn':
        this.tone(310, 165, 0.18, 'sine', 0.2);
        break;
      case 'thunder':
        this.burst(1.2, 210, 0.45);
        break;
      case 'prop_throw':
        this.burst(0.1, 1400, 0.14);
        break;
      case 'cant_act':
        this.tone(180, 145, 0.09, 'square', 0.08);
        break;
      case 'victory':
        this.tone(523, 523, 0.24, 'triangle', 0.28, 0);
        this.tone(659, 659, 0.24, 'triangle', 0.28, 0.14);
        this.tone(784, 784, 0.35, 'triangle', 0.32, 0.28);
        this.tone(1046, 1046, 0.65, 'triangle', 0.3, 0.45);
        break;
      case 'sunk':
        this.tone(240, 95, 0.9, 'sawtooth', 0.3);
        this.burst(0.9, 320, 0.35);
        break;
      case 'wave_roar':
        this.burst(0.9, 340, 0.36);
        this.tone(95, 55, 0.75, 'sawtooth', 0.16);
        break;
      case 'wave_hit':
        this.burst(0.65, 650, 0.48);
        this.tone(110, 42, 0.42, 'sine', 0.32);
        break;
      case 'rat_squeak':
        this.tone(1650, 2250, 0.08, 'sine', 0.14);
        this.tone(2050, 1500, 0.09, 'sine', 0.12, 0.09);
        break;
      case 'rat_hit':
        this.tone(680, 180, 0.12, 'triangle', 0.24);
        this.burst(0.08, 1200, 0.18);
        break;
      case 'tentacle_spawn':
        this.tone(140, 62, 0.55, 'sawtooth', 0.26);
        this.burst(0.4, 420, 0.3);
        break;
      case 'tentacle_hit':
        this.tone(260, 110, 0.14, 'square', 0.22);
        this.burst(0.14, 720, 0.22);
        break;
      case 'fire_ignite':
        this.burst(0.38, 1800, 0.32);
        this.tone(220, 440, 0.2, 'sawtooth', 0.14);
        break;
      case 'fire_extinguish':
        this.burst(0.35, 3200, 0.32);
        this.tone(540, 820, 0.16, 'sine', 0.14);
        break;
      case 'hoist_crank':
        this.tone(190, 280, 0.22, 'triangle', 0.16);
        this.tone(240, 320, 0.18, 'square', 0.08, 0.12);
        break;
      case 'coal_shovel':
        this.burst(0.16, 1300, 0.22);
        this.tone(160, 90, 0.1, 'triangle', 0.16);
        break;
      case 'steam_vent':
        this.burst(0.65, 3600, 0.34);
        break;
      case 'lifebuoy_throw':
        this.burst(0.22, 1600, 0.24);
        this.tone(360, 580, 0.16, 'triangle', 0.18);
        break;
      case 'port_arrive':
        this.tone(392, 392, 0.22, 'triangle', 0.26, 0);
        this.tone(494, 494, 0.22, 'triangle', 0.26, 0.12);
        this.tone(587, 587, 0.34, 'triangle', 0.28, 0.24);
        this.tone(784, 784, 0.55, 'sine', 0.24, 0.38);
        break;
      case 'shop_buy':
        this.tone(660, 880, 0.1, 'triangle', 0.22, 0);
        this.tone(990, 1320, 0.16, 'sine', 0.22, 0.08);
        break;
      case 'nailgun_shot':
        this.burst(0.05, 3200, 0.3);
        this.tone(620, 140, 0.06, 'sawtooth', 0.26);
        break;
      case 'headlamp_toggle':
        this.tone(980, 720, 0.05, 'square', 0.1);
        break;
      case 'lifeboat_load':
        this.tone(240, 360, 0.14, 'triangle', 0.2);
        this.burst(0.08, 900, 0.12);
        break;
      case 'lifeboat_evacuate':
        this.tone(330, 262, 0.45, 'triangle', 0.26, 0);
        this.burst(0.55, 700, 0.22);
        break;
      case 'monkey_ping':
        this.tone(880, 1180, 0.09, 'sine', 0.18, 0);
        this.tone(1050, 1420, 0.1, 'sine', 0.16, 0.09);
        break;
      case 'monkey_slip':
        this.tone(1120, 340, 0.26, 'sine', 0.22);
        this.burst(0.14, 1400, 0.18);
        break;
      case 'tar_spill':
        this.burst(0.18, 460, 0.28);
        this.tone(190, 95, 0.15, 'sine', 0.22);
        break;
      case 'player_slip':
        this.tone(360, 980, 0.18, 'sine', 0.22, 0);
        this.tone(980, 260, 0.26, 'sine', 0.24, 0.15);
        break;
      case 'player_shove':
        this.tone(240, 110, 0.16, 'triangle', 0.3);
        this.burst(0.12, 920, 0.26);
        break;
      case 'emote_play':
        this.tone(523, 659, 0.12, 'triangle', 0.18, 0);
        this.tone(659, 784, 0.12, 'triangle', 0.18, 0.09);
        this.tone(784, 1046, 0.16, 'triangle', 0.18, 0.18);
        break;
      case 'horn_honk':
        this.tone(130, 126, 0.65, 'sawtooth', 0.22, 0);
        this.tone(164, 159, 0.65, 'sawtooth', 0.18, 0);
        break;
      case 'swordfish_warn':
        this.burst(0.28, 1200, 0.28);
        this.tone(520, 210, 0.22, 'sawtooth', 0.18);
        break;
      case 'swordfish_hit':
        this.burst(0.32, 680, 0.4);
        this.tone(165, 70, 0.26, 'sawtooth', 0.3);
        break;
      case 'swordfish_repel':
        this.tone(420, 740, 0.16, 'triangle', 0.22);
        break;
      case 'bolt_warn':
        this.tone(880, 660, 0.12, 'square', 0.16, 0);
        this.tone(880, 660, 0.12, 'square', 0.16, 0.16);
        break;
      case 'bolt_boom':
        this.burst(0.55, 540, 0.48);
        this.tone(130, 42, 0.42, 'sawtooth', 0.35);
        break;
      case 'bolt_fix':
        this.tone(520, 780, 0.12, 'triangle', 0.22);
        break;
      case 'crab_spawn':
        this.tone(360, 480, 0.08, 'square', 0.16, 0);
        this.tone(320, 420, 0.08, 'square', 0.14, 0.1);
        break;
      case 'crab_hit':
        this.tone(290, 140, 0.12, 'square', 0.22);
        break;
      case 'mine_boom':
        this.burst(0.85, 380, 0.55);
        this.tone(95, 28, 0.65, 'sawtooth', 0.42);
        break;
      case 'whirlpool_spin':
        this.burst(0.75, 820, 0.34);
        this.tone(240, 120, 0.55, 'sine', 0.2);
        break;
      case 'fish_cast':
        this.burst(0.2, 1800, 0.18);
        this.tone(320, 540, 0.12, 'sine', 0.14);
        break;
      case 'fish_catch':
        this.tone(523, 659, 0.12, 'triangle', 0.2, 0);
        this.tone(784, 1046, 0.18, 'triangle', 0.22, 0.1);
        break;
      case 'cannon_fire':
      case 'pirate_fire':
        this.burst(0.55, 360, 0.52);
        this.tone(110, 32, 0.45, 'sawtooth', 0.42);
        break;
      case 'whale_call':
        this.tone(190, 92, 1.15, 'sine', 0.34, 0);
        this.tone(135, 72, 0.9, 'triangle', 0.2, 0.25);
        break;
      case 'whale_ram':
        this.burst(0.75, 420, 0.55);
        this.tone(85, 28, 0.65, 'sawtooth', 0.46);
        break;
      case 'whale_defeat':
        this.tone(240, 82, 0.95, 'sine', 0.26);
        this.burst(0.65, 920, 0.28);
        break;
      case 'fog_roll':
        this.burst(1.2, 260, 0.24);
        break;
      case 'fog_clear':
        this.tone(392, 587, 0.35, 'sine', 0.18);
        break;
      case 'pirate_arrive':
        this.tone(146, 146, 0.28, 'sawtooth', 0.24, 0);
        this.tone(138, 130, 0.38, 'sawtooth', 0.26, 0.26);
        break;
      case 'pirate_hit':
        this.burst(0.28, 860, 0.36);
        this.tone(210, 95, 0.2, 'square', 0.22);
        break;
      case 'pirate_sunk':
        this.burst(1.1, 320, 0.52);
        this.tone(196, 62, 1.1, 'sawtooth', 0.36);
        break;
      case 'shot_impact':
        this.burst(0.55, 520, 0.5);
        this.tone(125, 36, 0.4, 'sawtooth', 0.38);
        break;
      default:
        break;
    }
  }

  private tone(
    f0: number,
    f1: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    delay = 0,
  ): void {
    if (!this.ctx || !this.underwaterFilter) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), now + dur);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(this.underwaterFilter);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  private burst(dur: number, filterFreq: number, vol: number): void {
    if (!this.ctx || !this.underwaterFilter || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = filterFreq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.underwaterFilter);
    src.start(now);
    src.stop(now + dur + 0.02);
  }
}
