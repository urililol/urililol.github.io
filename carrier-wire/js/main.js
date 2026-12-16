import { LEVELS } from './levels.js';
import {
  createInitialAircraft,
  createLevelHazards,
  stepCountdown,
  stepFlight,
  stepHazardsIdle,
} from './physics.js';
import { GameRenderer } from './renderer.js';
import { SoundEngine } from './audio.js';

const STORAGE_KEY = 'carrierwire_progress_v1';
const COUNTDOWN_DURATION = 2.45; // seconds for 3 -> 2 -> 1 -> GO!

const WIRE_GRADES = [
  'EARLY 1-WIRE — CLOSE TO THE RAMP!',
  'GOOD 2-WIRE — SOLID TRAP',
  'OK 3-WIRE — PERFECT TRAP',
  'LATE 4-WIRE — CLOSE CALL',
];

function loadProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { unlocked: 1, cleared: {} };
    const parsed = JSON.parse(raw);
    return {
      unlocked: Math.max(1, Math.min(LEVELS.length, parsed.unlocked || 1)),
      cleared: parsed.cleared || {},
    };
  } catch {
    return { unlocked: 1, cleared: {} };
  }
}

function saveProgress(prog) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prog));
  } catch {
    // ignore storage errors
  }
}

function formatTimeHuman(sec) {
  const s = Math.max(1, Math.round(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  if (mins === 0) return `${rem} SECOND${rem === 1 ? '' : 'S'}`;
  const mText = `${mins} MINUTE${mins === 1 ? '' : 'S'}`;
  const sText = `${rem} SECOND${rem === 1 ? '' : 'S'}`;
  return `${mText} AND ${sText}`;
}

function formatTimeClock(sec) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

class CarrierWireGame {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.sound = new SoundEngine();
    this.renderer = new GameRenderer(this.canvas, () => this.sound.playThunder());
    this.progress = loadProgress();

    // DOM overlays
    this.overlayBand = document.getElementById('overlay-band');
    this.screens = {
      title: document.getElementById('screen-title'),
      failed: document.getElementById('screen-failed'),
      victory: document.getElementById('screen-victory'),
      campaign: document.getElementById('screen-campaign'),
    };
    this.cornerRestartLeft = document.getElementById('corner-restart-left');
    this.cornerResetRight = document.getElementById('corner-reset-right');
    this.btnLevels = document.getElementById('btn-levels');
    this.utilLvlNum = document.getElementById('util-lvl-num');
    this.btnAudio = document.getElementById('btn-audio');
    this.levelModal = document.getElementById('level-modal');
    this.levelGrid = document.getElementById('level-grid');
    this.btnCloseModal = document.getElementById('btn-close-modal');

    // Text fields
    this.elFailedTitle = document.getElementById('failed-title');
    this.elFailedReason = document.getElementById('failed-reason');
    this.elFailedTip = document.getElementById('failed-tip');
    this.elVictoryTitle = document.getElementById('victory-title');
    this.elVictoryGrade = document.getElementById('victory-grade');
    this.elVictoryAttempts = document.getElementById('victory-attempts');
    this.elVictoryTime = document.getElementById('victory-time');
    this.elVictoryCta = document.getElementById('victory-cta');
    this.elCampaignAttempts = document.getElementById('campaign-attempts');
    this.elCampaignTime = document.getElementById('campaign-time');

    // State
    this.levelIndex = 0;
    this.phase = 'TITLE'; // TITLE | COUNTDOWN | FLYING | FAILED | VICTORY | CAMPAIGN_DONE
    this.time = 0;
    this.sortieTime = 0;
    this.countdownElapsed = 0;
    this.lastBeepNum = 4;
    this.goBannerAlpha = 0;

    this.levelAttempts = 0;
    this.levelStartElapsed = 0;
    this.totalAttempts = 0;
    this.totalCampaignTime = 0;

    this.jet = createInitialAircraft(LEVELS[0]);
    this.hazards = createLevelHazards(LEVELS[0]);
    this.input = { up: false, down: false, left: false, right: false };
    this.pointerInputs = new Map();

    this._bindEvents();
    this._syncLevelButton();
    this.renderer.resize();
    this._showBand('title');

    this._lastTs = performance.now();
    requestAnimationFrame((ts) => this._loop(ts));
  }

  get currentLevel() {
    return LEVELS[this.levelIndex];
  }

  _bindEvents() {
    window.addEventListener('resize', () => this.renderer.resize());

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && !this.levelModal.classList.contains('hidden')) {
        this._closeModal();
        return;
      }

      if (e.code === 'KeyM') {
        this._toggleAudio();
        return;
      }

      if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        this.sound.unlock();
        this.input.up = true;
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        this.sound.unlock();
        this.input.down = true;
      } else if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault();
        this.sound.unlock();
        if (!this.input.left && this.phase === 'FLYING' && this.jet.caughtWireIndex < 0) {
          this.jet.pitchRate += 0.07;
        }
        this.input.left = true;
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        this.sound.unlock();
        if (!this.input.right && this.phase === 'FLYING' && this.jet.caughtWireIndex < 0) {
          this.jet.pitchRate -= 0.07;
        }
        this.input.right = true;
      } else if (e.code === 'Space') {
        e.preventDefault();
        if (e.repeat) return;
        this.sound.unlock();
        if (!this.levelModal.classList.contains('hidden')) return;
        this._handleSpaceAction();
      } else if (e.code === 'KeyR') {
        if (e.repeat) return;
        this.sound.unlock();
        if (this.phase === 'VICTORY' || this.phase === 'CAMPAIGN_DONE') {
          this._resetCampaign();
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        this.input.up = false;
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        this.input.down = false;
      } else if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        this.input.left = false;
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        this.input.right = false;
      }
    });

    window.addEventListener('blur', () => {
      this.input.up = false;
      this.input.down = false;
      this.input.left = false;
      this.input.right = false;
      this.pointerInputs.clear();
    });

    // Click / tap on overlay band advances state
    this.overlayBand.addEventListener('click', () => {
      this.sound.unlock();
      if (this.phase !== 'COUNTDOWN' && this.phase !== 'FLYING') {
        this._handleSpaceAction();
      }
    });

    this.cornerRestartLeft.addEventListener('click', () => {
      this.sound.unlock();
      if (this.phase === 'COUNTDOWN' || this.phase === 'FLYING') {
        this.startSortie(false);
      }
    });

    this.cornerResetRight.addEventListener('click', () => {
      this.sound.unlock();
      if (this.phase === 'VICTORY' || this.phase === 'CAMPAIGN_DONE') {
        this._resetCampaign();
      }
    });

    // Interactive HUD 4-key control buttons ([◀]/[▶] THRUST, [▲]/[▼] PITCH)
    const updatePointers = () => {
      this.input.up = false;
      this.input.down = false;
      this.input.left = false;
      this.input.right = false;
      for (const dir of this.pointerInputs.values()) {
        this.input[dir] = true;
      }
    };

    const hitTestButton = (clientX, clientY) => {
      const rect = this.canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const pad = 8;
      for (const dir of ['up', 'down', 'left', 'right']) {
        const b = this.renderer.buttonBounds[dir];
        if (x >= b.x - pad && x <= b.x + b.w + pad && y >= b.y - pad && y <= b.y + b.h + pad) {
          return dir;
        }
      }
      return null;
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      this.sound.unlock();
      const hit = hitTestButton(e.clientX, e.clientY);
      if (hit) {
        this.pointerInputs.set(e.pointerId, hit);
        updatePointers();
        this.canvas.setPointerCapture(e.pointerId);
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.pointerInputs.has(e.pointerId)) return;
      const hit = hitTestButton(e.clientX, e.clientY);
      if (hit) this.pointerInputs.set(e.pointerId, hit);
      else this.pointerInputs.delete(e.pointerId);
      updatePointers();
    });

    const releasePointer = (e) => {
      if (this.pointerInputs.delete(e.pointerId)) {
        updatePointers();
      }
    };
    this.canvas.addEventListener('pointerup', releasePointer);
    this.canvas.addEventListener('pointercancel', releasePointer);

    // Utility buttons
    this.btnAudio.addEventListener('click', (e) => {
      e.stopPropagation();
      this.sound.unlock();
      this._toggleAudio();
    });

    this.btnLevels.addEventListener('click', (e) => {
      e.stopPropagation();
      this.sound.unlock();
      this._openModal();
    });

    this.btnCloseModal.addEventListener('click', () => this._closeModal());
    this.levelModal.addEventListener('click', (e) => {
      if (e.target === this.levelModal) this._closeModal();
    });
  }

  _toggleAudio() {
    this.sound.setMuted(!this.sound.muted);
    this.btnAudio.textContent = `AUDIO: ${this.sound.muted ? 'OFF' : 'ON'}`;
  }

  _syncLevelButton() {
    this.utilLvlNum.textContent = String(this.levelIndex + 1);
    if (this.progress.unlocked > 1 || this.phase !== 'TITLE') {
      this.btnLevels.classList.remove('hidden');
    }
  }

  _openModal() {
    this.levelGrid.innerHTML = '';
    LEVELS.forEach((lvl, idx) => {
      const btn = document.createElement('button');
      btn.className = 'lvl-tile';
      btn.title = `${lvl.name} — ${lvl.tag}`;
      const unlocked = lvl.id <= this.progress.unlocked;
      const clearedWire = this.progress.cleared[lvl.id];
      if (!unlocked) btn.disabled = true;
      if (idx === this.levelIndex) btn.classList.add('current');
      if (clearedWire) btn.classList.add('cleared');

      const numSpan = document.createElement('span');
      numSpan.textContent = String(lvl.id).padStart(2, '0');
      const badge = document.createElement('span');
      badge.className = 'lvl-badge';
      badge.textContent = clearedWire ? `W#${clearedWire}` : unlocked ? 'OPEN' : 'LOCK';

      btn.appendChild(numSpan);
      btn.appendChild(badge);
      btn.addEventListener('click', () => {
        this._closeModal();
        this.levelIndex = idx;
        this.startSortie(true);
      });
      this.levelGrid.appendChild(btn);
    });
    this.levelModal.classList.remove('hidden');
  }

  _closeModal() {
    this.levelModal.classList.add('hidden');
  }

  _showBand(screenKey) {
    Object.values(this.screens).forEach((el) => el.classList.remove('active'));
    if (screenKey && this.screens[screenKey]) {
      this.screens[screenKey].classList.add('active');
      this.overlayBand.classList.add('visible');
    } else {
      this.overlayBand.classList.remove('visible');
    }
  }

  _handleSpaceAction() {
    if (this.phase === 'TITLE') {
      this.startSortie(true);
    } else if (this.phase === 'FLYING' && this.jet.caughtWireIndex >= 0) {
      // Wire already caught! Never restart — record clear and advance straight to next level
      this._recordLevelCleared(this.jet.caughtWireIndex);
      this._advanceToNextLevel();
    } else if (this.phase === 'COUNTDOWN' || this.phase === 'FLYING') {
      this.startSortie(false);
    } else if (this.phase === 'FAILED') {
      this.startSortie(false);
    } else if (this.phase === 'VICTORY') {
      this._advanceToNextLevel();
    } else if (this.phase === 'CAMPAIGN_DONE') {
      this._resetCampaign();
    }
  }

  _advanceToNextLevel() {
    if (this.levelIndex + 1 < LEVELS.length) {
      this.levelIndex += 1;
      this.startSortie(true);
    } else {
      this._showCampaignComplete();
    }
  }

  _recordLevelCleared(wireIdx) {
    const lvlId = this.currentLevel.id;
    const wireNum = wireIdx + 1;
    if (lvlId + 1 > this.progress.unlocked) {
      this.progress.unlocked = Math.min(LEVELS.length, lvlId + 1);
    }
    if (this.progress.cleared[lvlId] !== 3) {
      this.progress.cleared[lvlId] = wireNum;
    }
    saveProgress(this.progress);
    this._syncLevelButton();
  }

  _resetCampaign() {
    this.levelIndex = 0;
    this.totalAttempts = 0;
    this.totalCampaignTime = 0;
    this.startSortie(true);
  }

  startSortie(isFreshLevel) {
    if (isFreshLevel) {
      this.levelAttempts = 1;
      this.levelStartElapsed = this.time;
    } else {
      this.levelAttempts += 1;
    }
    this.totalAttempts += 1;

    this.phase = 'COUNTDOWN';
    this.sortieTime = 0;
    this.countdownElapsed = 0;
    this.lastBeepNum = 4;
    this.goBannerAlpha = 0;
    this.jet = createInitialAircraft(this.currentLevel);
    this.hazards = createLevelHazards(this.currentLevel);
    this.renderer.clearEffects();

    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
    this._showBand(null);
    this.cornerRestartLeft.classList.remove('hidden');
    this.cornerResetRight.classList.add('hidden');
    this._syncLevelButton();
  }

  _onCrash(reason, tip, impact) {
    this.phase = 'FAILED';
    if (impact) {
      this.renderer.spawnExplosion(impact.x, impact.y, impact.splash);
      this.sound.playCrash(impact.splash);
    } else {
      this.sound.playCrash(false);
    }

    this.elFailedTitle.textContent = `LEVEL ${this.currentLevel.id} FAILED!`;
    this.elFailedReason.textContent = reason;
    this.elFailedTip.textContent = tip;

    this.cornerRestartLeft.classList.add('hidden');
    this.cornerResetRight.classList.add('hidden');
    this._showBand('failed');
  }

  _onWireCatch(wireIdx, pos) {
    this.renderer.addShake(5.5);
    this.renderer.spawnSparks(pos.x, pos.y, 26, -1, 1.0);
    this.renderer.spawnSmoke(pos.x + 8, pos.y, 12);
    this.sound.playWireCatch();
    this.cornerRestartLeft.classList.add('hidden');
    this._recordLevelCleared(wireIdx);
  }

  _onBolter(pos) {
    this.renderer.addShake(3.5);
    this.renderer.spawnSmoke(pos.x, pos.y, 14);
  }

  _onHookSkip(info) {
    this.renderer.addShake(info.reason === 'SKIM' ? 3.5 : 7.5);
    this.renderer.spawnSparks(info.x, info.y + 0.5, info.reason === 'SKIM' ? 16 : 30, -1, 1.15);
    if (info.reason !== 'SKIM') {
      this.renderer.spawnSmoke(info.x, info.y, 14);
    }
    this.sound.playHookSkip();
  }

  _onMissileWarn() {
    this.sound.playMissileWarning();
  }

  _onMissileLaunch(m) {
    this.sound.playMissileLaunch();
    if (m.kind === 'sam') {
      this.renderer.spawnSmoke(m.startX, m.startY + 2, 16, 'rgba(215, 232, 240, 0.55)');
      this.renderer.spawnSparks(m.startX, m.startY + 2, 14, -1, 0.9);
    }
  }

  _onFlakBurst(pos) {
    this.renderer.addShake(2.6);
    this.renderer.spawnSparks(pos.x, pos.y, 14, -1, 0.85);
    this.sound.playFlakBurst();
  }

  _onEngineFail(pos) {
    this.renderer.addShake(8.0);
    this.renderer.spawnSparks(pos.x, pos.y, 26, -1, 1.1);
    this.renderer.spawnSmoke(pos.x, pos.y, 18, 'rgba(42, 48, 56, 0.72)');
    this.sound.playEngineFailure();
  }

  _onVictory(wireIdx) {
    if (this.phase === 'VICTORY') return;
    this.phase = 'VICTORY';
    this.sound.playVictoryChime();

    const elapsed = Math.max(1, this.time - this.levelStartElapsed);
    this.totalCampaignTime += elapsed;
    this._recordLevelCleared(wireIdx);

    const lvlId = this.currentLevel.id;

    this.elVictoryTitle.textContent = `LEVEL ${lvlId} COMPLETED!`;
    this.elVictoryGrade.textContent = WIRE_GRADES[wireIdx] || 'WIRE CAUGHT!';
    this.elVictoryAttempts.textContent = `${this.levelAttempts} ATTEMPT${this.levelAttempts === 1 ? '' : 'S'}`;
    this.elVictoryTime.textContent = `TIME: ${formatTimeHuman(elapsed)}`;
    this.elVictoryCta.innerHTML =
      lvlId === LEVELS.length
        ? 'PRESS <span class="key-underline">SPACE</span> FOR FINAL REPORT'
        : 'PRESS <span class="key-underline">SPACE</span> TO CONTINUE';

    this.cornerRestartLeft.classList.add('hidden');
    this.cornerResetRight.classList.remove('hidden');
    this._showBand('victory');
  }

  _showCampaignComplete() {
    this.phase = 'CAMPAIGN_DONE';
    this.elCampaignAttempts.textContent = `TOTAL ATTEMPTS: ${this.totalAttempts}`;
    this.elCampaignTime.textContent = `TOTAL TIME: ${formatTimeClock(this.totalCampaignTime)}`;
    this.cornerRestartLeft.classList.add('hidden');
    this.cornerResetRight.classList.remove('hidden');
    this._showBand('campaign');
  }

  _loop(ts) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - this._lastTs) / 1000));
    this._lastTs = ts;
    this.time += dt;

    const lvl = this.currentLevel;

    if (this.phase === 'COUNTDOWN') {
      this.countdownElapsed += dt;
      const left = Math.max(0, COUNTDOWN_DURATION - this.countdownElapsed);
      const beepNum = Math.ceil(left);
      if (beepNum < this.lastBeepNum && beepNum >= 1) {
        this.lastBeepNum = beepNum;
        this.sound.playCountdownBeep(false);
      }

      stepCountdown(this.jet, lvl, this.countdownElapsed, COUNTDOWN_DURATION);
      stepHazardsIdle(this.hazards, this.time);
      this.sound.updateEngine(!this.jet.flamedOut, this.jet.engineSpool * 0.7, this.jet.afterburner * 0.5, 0);

      if (this.countdownElapsed >= COUNTDOWN_DURATION) {
        this.phase = 'FLYING';
        this.goBannerAlpha = 1.0;
        this.sound.playCountdownBeep(true);
      }
    } else if (this.phase === 'FLYING') {
      this.sortieTime += dt;
      this.goBannerAlpha = Math.max(0, this.goBannerAlpha - dt * 1.15);

      stepFlight(
        this.jet,
        lvl,
        this.input,
        this.time,
        this.sortieTime,
        dt,
        {
          onCrash: (reason, tip, impact) => this._onCrash(reason, tip, impact),
          onWireCatch: (wireIdx, pos) => this._onWireCatch(wireIdx, pos),
          onHookSkip: (info) => this._onHookSkip(info),
          onBolter: (pos) => this._onBolter(pos),
          onVictory: (wireIdx) => this._onVictory(wireIdx),
          onMissileWarn: (m) => this._onMissileWarn(m),
          onMissileLaunch: (m) => this._onMissileLaunch(m),
          onFlakBurst: (pos) => this._onFlakBurst(pos),
          onEngineFail: (pos) => this._onEngineFail(pos),
        },
        this.hazards
      );

      this.sound.updateEngine(
        this.jet.alive && !this.jet.flamedOut,
        this.jet.engineSpool,
        this.jet.afterburner,
        this.jet.stallFactor
      );
    } else {
      stepHazardsIdle(this.hazards, this.time);
      this.sound.updateEngine(false, 0, 0, 0);
    }

    this.renderer.updateEffects(dt, this.time, this.sortieTime, lvl, this.jet, this.phase);

    this.renderer.render({
      level: lvl,
      jet: this.jet,
      hazards: this.hazards,
      phase: this.phase,
      time: this.time,
      sortieTime: this.sortieTime,
      countdownLeft: Math.max(0, COUNTDOWN_DURATION - this.countdownElapsed),
      goBannerAlpha: this.goBannerAlpha,
      input: this.input,
    });

    requestAnimationFrame((nextTs) => this._loop(nextTs));
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new CarrierWireGame();
});
