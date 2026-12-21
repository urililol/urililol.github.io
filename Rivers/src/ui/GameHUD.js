import { LEVELS_MANIFEST } from '../data/levels-manifest.js';
import { VEHICLE_CONFIGS } from '../vehicles/VehicleConfigs.js';
import { awardFinishCoins, getCoins } from '../data/SaveSystem.js';
import {
  MEDAL_META,
  VEHICLE_UI_META,
  determineMedal,
  formatTime,
  normalizeParTimes,
  saveLevelProgress,
} from './CatalunyaMap.js';

const CAMERA_LABELS = {
  chase: 'Persecución',
  action: 'Acción',
  aerial: 'Aérea',
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class GameHUD {
  constructor(
    container,
    {
      onCycleCamera,
      onToggleMute,
      onTogglePause,
      onRestart,
      onReturnToMap,
      onNextLevel,
      onOpenGarage,
      isMuted = () => false,
    } = {}
  ) {
    this.container = container;
    this.onCycleCamera = onCycleCamera;
    this.onToggleMute = onToggleMute;
    this.onTogglePause = onTogglePause;
    this.onRestart = onRestart;
    this.onReturnToMap = onReturnToMap;
    this.onNextLevel = onNextLevel;
    this.onOpenGarage = onOpenGarage;
    this.isMuted = isMuted;

    this.level = null;
    this.spline = null;
    this.vehicleConfig = VEHICLE_CONFIGS.raft;

    this.lastTimeBonus = 0;
    this.bonusPopupTimer = 0;
    this._energyBonusShownThisTick = false;
    this.minimapAccum = 0;
    this.resultSavedForRun = false;

    this._buildDom();
  }

  _buildDom() {
    this.container.innerHTML = `
      <!-- Top-Left: Level, Progress & Minimap -->
      <div class="hud-top-left">
        <div class="hud-level-card glass-panel">
          <div class="hud-level-top">
            <span class="hud-level-title" id="hud-level-title">Nivel</span>
            <span class="badge badge-class" id="hud-class-badge">III</span>
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
            <span class="vehicle-tag" id="hud-vehicle-badge" style="font-size:0.65rem;">RAFT</span>
            <span class="hud-progress-row" id="hud-dist-text">0 m / 1000 m</span>
          </div>
          <div class="hud-progress-track">
            <div class="hud-progress-fill" id="hud-dist-fill"></div>
          </div>
        </div>

        <div class="minimap-wrap glass-panel">
          <div class="minimap-header">
            <span>RADAR FLUVIAL</span>
            <span>+220 m</span>
          </div>
          <canvas id="minimap-canvas" width="210" height="210"></canvas>
        </div>
      </div>

      <!-- Top-Center: Race Timer, Pace & Bonus Popup -->
      <div class="hud-top-center">
        <div class="timer-card glass-panel">
          <div class="race-timer" id="hud-timer">00:00.00</div>
          <div class="pace-badge" id="hud-pace-badge">💎 RITMO PLATINO</div>
        </div>
        <div class="bonus-popup" id="hud-bonus-popup">-2.5s PUERTA</div>
      </div>

      <!-- Top-Right: Camera, Mute, Pause, Restart, Map -->
      <div class="hud-top-right">
        <button class="btn" id="hud-cam-btn" title="Cambiar cámara (C)">📷 Persecución</button>
        <button class="btn btn-icon" id="hud-mute-btn" title="Silenciar / Activar sonido">🔊</button>
        <button class="btn" id="hud-pause-btn" title="Pausar (Esc)">⏸ Pausa</button>
        <button class="btn btn-icon" id="hud-restart-btn" title="Reiniciar (R)">↻</button>
        <button class="btn" id="hud-map-btn" title="Volver al mapa (M)">🗺 Mapa</button>
      </div>

      <!-- Dynamic Callout Banner -->
      <div class="callout-banner" id="hud-callout-banner"></div>

      <!-- Bottom-Left: Vehicle Controls Hint -->
      <div class="hud-bottom-left glass-panel">
        <div class="controls-title">Controles • <span id="hud-ctrl-vehicle">Raft</span></div>
        <div class="controls-list" id="hud-controls-list"></div>
      </div>

      <!-- Bottom-Center: Gauges & Speedometer -->
      <div class="hud-bottom-center">
        <div class="roll-alert hidden" id="hud-roll-alert">¡ESPACIO: ESQUIMOTAJE!</div>
        <div class="gauges-bar glass-panel">
          <div class="gauge-group">
            <div class="gauge-header gauge-label-row">
              <span>Integridad (HP)</span>
              <span id="hud-hp-text">100%</span>
            </div>
            <div class="gauge-track">
              <div class="gauge-fill hud-gauge-fill gauge-hp" id="hud-hp-fill"></div>
            </div>
          </div>

          <div class="gauge-group">
            <div class="gauge-header gauge-label-row">
              <span>Energía / Sprint</span>
              <span style="display:inline-flex; align-items:center; gap:6px;">
                <span class="exhausted-tag hidden" id="hud-exhausted-tag">⚡ AGOTADO</span>
                <span id="hud-stamina-text">100%</span>
              </span>
            </div>
            <div class="gauge-track">
              <div class="gauge-fill hud-gauge-fill gauge-stamina" id="hud-stamina-fill"></div>
            </div>
          </div>

          <div class="gauge-group hidden" id="hud-stability-group">
            <div class="gauge-header gauge-label-row">
              <span>Estabilidad</span>
              <span id="hud-stability-text">100%</span>
            </div>
            <div class="gauge-track">
              <div class="gauge-fill hud-gauge-fill gauge-stability" id="hud-stability-fill"></div>
            </div>
          </div>

          <div class="speedometer">
            <span class="speed-val" id="hud-speed-val">0</span>
            <span class="speed-unit">km/h</span>
          </div>
        </div>
      </div>

      <!-- Countdown Overlay -->
      <div class="countdown-overlay hidden" id="hud-countdown-overlay">
        <div class="countdown-text" id="hud-countdown-text">3</div>
        <div class="countdown-sub" id="hud-countdown-sub">Prepárate en la salida</div>
      </div>

      <!-- Modal Overlay (Pause / Victory / Shipwreck) -->
      <div class="hud-overlay hidden" id="hud-modal-overlay">
        <div class="modal-card" id="hud-modal-card"></div>
      </div>
    `;

    this.els = {
      levelTitle: this.container.querySelector('#hud-level-title'),
      classBadge: this.container.querySelector('#hud-class-badge'),
      vehicleBadge: this.container.querySelector('#hud-vehicle-badge'),
      distText: this.container.querySelector('#hud-dist-text'),
      distFill: this.container.querySelector('#hud-dist-fill'),
      minimap: this.container.querySelector('#minimap-canvas'),
      timer: this.container.querySelector('#hud-timer'),
      paceBadge: this.container.querySelector('#hud-pace-badge'),
      bonusPopup: this.container.querySelector('#hud-bonus-popup'),
      camBtn: this.container.querySelector('#hud-cam-btn'),
      muteBtn: this.container.querySelector('#hud-mute-btn'),
      pauseBtn: this.container.querySelector('#hud-pause-btn'),
      restartBtn: this.container.querySelector('#hud-restart-btn'),
      mapBtn: this.container.querySelector('#hud-map-btn'),
      calloutBanner: this.container.querySelector('#hud-callout-banner'),
      ctrlVehicle: this.container.querySelector('#hud-ctrl-vehicle'),
      controlsList: this.container.querySelector('#hud-controls-list'),
      rollAlert: this.container.querySelector('#hud-roll-alert'),
      hpText: this.container.querySelector('#hud-hp-text'),
      hpFill: this.container.querySelector('#hud-hp-fill'),
      exhaustedTag: this.container.querySelector('#hud-exhausted-tag'),
      staminaText: this.container.querySelector('#hud-stamina-text'),
      staminaFill: this.container.querySelector('#hud-stamina-fill'),
      stabilityGroup: this.container.querySelector('#hud-stability-group'),
      stabilityText: this.container.querySelector('#hud-stability-text'),
      stabilityFill: this.container.querySelector('#hud-stability-fill'),
      speedVal: this.container.querySelector('#hud-speed-val'),
      countdownOverlay: this.container.querySelector('#hud-countdown-overlay'),
      countdownText: this.container.querySelector('#hud-countdown-text'),
      countdownSub: this.container.querySelector('#hud-countdown-sub'),
      modalOverlay: this.container.querySelector('#hud-modal-overlay'),
      modalCard: this.container.querySelector('#hud-modal-card'),
    };

    this.minimapCtx = this.els.minimap.getContext('2d');

    this.els.camBtn.addEventListener('click', (e) => {
      e.currentTarget?.blur?.();
      document.activeElement?.blur?.();
      this.onCycleCamera?.();
    });
    this.els.muteBtn.addEventListener('click', (e) => {
      e.currentTarget?.blur?.();
      document.activeElement?.blur?.();
      this.onToggleMute?.();
      this.syncMuteButton();
    });
    this.els.pauseBtn.addEventListener('click', (e) => {
      e.currentTarget?.blur?.();
      document.activeElement?.blur?.();
      this.onTogglePause?.();
    });
    this.els.restartBtn.addEventListener('click', (e) => {
      e.currentTarget?.blur?.();
      document.activeElement?.blur?.();
      this.onRestart?.();
    });
    this.els.mapBtn.addEventListener('click', (e) => {
      e.currentTarget?.blur?.();
      document.activeElement?.blur?.();
      this.onReturnToMap?.();
    });
  }

  setLevel(level, spline, cameraMode = 'chase') {
    this.level = level;
    this.spline = spline;
    this.vehicleConfig = VEHICLE_CONFIGS[level?.vehicle] || VEHICLE_CONFIGS.raft;

    this.lastTimeBonus = 0;
    this.bonusPopupTimer = 0;
    this.resultSavedForRun = false;

    const vMeta = VEHICLE_UI_META[this.vehicleConfig.id] || VEHICLE_UI_META.raft;

    this.els.levelTitle.textContent = `${level.id}. ${level.name || level.river}`;
    const diffStr = String(level.difficultyClass || 'III');
    this.els.classBadge.textContent = diffStr;
    this.els.classBadge.className = 'badge badge-class';
    if (level.id >= 9 || diffStr.includes('V+')) {
      this.els.classBadge.classList.add('extreme');
    } else if (diffStr.includes('IV') || diffStr.includes('V')) {
      this.els.classBadge.classList.add('hard');
    }

    this.els.vehicleBadge.textContent = vMeta.badge;
    this.els.vehicleBadge.style.background = `${vMeta.color}24`;
    this.els.vehicleBadge.style.color = vMeta.color;
    this.els.vehicleBadge.style.border = `1px solid ${vMeta.color}66`;

    this.els.stabilityGroup.classList.toggle('hidden', !this.vehicleConfig.hasStability);
    this.els.rollAlert.classList.add('hidden');
    this.els.bonusPopup.classList.remove('visible', 'energy-bonus');
    this.els.staminaFill.classList.remove('boosting', 'exhausted');
    this.els.exhaustedTag?.classList.add('hidden');
    this.els.calloutBanner.innerHTML = '';

    this._renderControlsHint(this.vehicleConfig.id, vMeta.nameEs);
    this.setCameraModeLabel(cameraMode);
    this.syncMuteButton();
    this.hideModal();
  }

  _renderControlsHint(vehicleId, labelEs) {
    this.els.ctrlVehicle.textContent = labelEs;
    let lines = [];
    if (vehicleId === 'hydrospeed') {
      lines = [
        ['W / S', 'Aletear / Frenar'],
        ['A / D', 'Desplazamiento lateral'],
        ['Espacio', 'Sprint de aletas'],
        ['Shift', 'Sumergir ola (rebufos)'],
      ];
    } else if (vehicleId === 'kayak') {
      lines = [
        ['W / S', 'Remar / Contrarremar'],
        ['A / D', 'Tallar rumbo'],
        ['Shift', 'Canteo / Cortar corriente'],
        ['Espacio', 'Sprint / Esquimotaje'],
      ];
    } else {
      lines = [
        ['W / S', 'Remada equipo / Freno'],
        ['A / D', 'Timón / Girar balsa'],
        ['Espacio', 'Golpe de potencia'],
      ];
    }

    this.els.controlsList.innerHTML = lines
      .map(
        ([k, desc]) =>
          `<div class="ctrl-line"><kbd>${escapeHtml(k)}</kbd><span>${escapeHtml(desc)}</span></div>`
      )
      .join('');
  }

  setCameraModeLabel(mode) {
    const label = CAMERA_LABELS[mode] || 'Persecución';
    this.els.camBtn.textContent = `📷 ${label}`;
  }

  syncMuteButton() {
    const muted = Boolean(this.isMuted());
    this.els.muteBtn.textContent = muted ? '🔇' : '🔊';
  }

  show() {
    this.container.classList.remove('hidden');
  }

  hide() {
    this.container.classList.add('hidden');
  }

  showCountdown(text, subtext = 'Prepárate en la salida') {
    this.els.countdownOverlay.classList.remove('hidden', 'finish-celebrate');
    this.els.countdownText.textContent = text;
    this.els.countdownSub.textContent = subtext;
    // Restart animation cleanly
    this.els.countdownText.style.animation = 'none';
    void this.els.countdownText.offsetWidth;
    this.els.countdownText.style.animation = '';
  }

  hideCountdown() {
    this.els.countdownOverlay.classList.add('hidden');
    this.els.countdownOverlay.classList.remove('finish-celebrate');
  }

  showFinishBanner(text = '🏁 ¡META ALCANZADA!', subtext = 'Deslizando hacia el remanso...') {
    this.els.countdownOverlay.classList.remove('hidden');
    this.els.countdownOverlay.classList.add('finish-celebrate');
    this.els.countdownText.textContent = text;
    this.els.countdownSub.textContent = subtext;
    this.els.countdownText.style.animation = 'none';
    void this.els.countdownText.offsetWidth;
    this.els.countdownText.style.animation = '';
  }

  hideFinishBanner() {
    this.els.countdownOverlay.classList.add('hidden');
    this.els.countdownOverlay.classList.remove('finish-celebrate');
  }

  refreshRewardBalance() {
    const el = this.els.modalCard?.querySelector('#modal-total-coins');
    if (el) {
      el.textContent = getCoins().toLocaleString('es-ES');
    }
  }

  showPauseModal() {
    this.els.modalOverlay.classList.remove('hidden');
    this.els.modalCard.innerHTML = `
      <div class="modal-title">⏸ Pausa</div>
      <div class="modal-subtitle">${escapeHtml(this.level?.name || '')} • ${escapeHtml(this.level?.river || '')}</div>
      <div class="modal-actions">
        <button class="btn btn-primary" id="modal-resume-btn">Reanudar (Esc)</button>
        <button class="btn" id="modal-restart-btn">Reiniciar (R)</button>
        <button class="btn" id="modal-map-btn">Mapa (M)</button>
      </div>
    `;

    this.els.modalCard.querySelector('#modal-resume-btn')?.addEventListener('click', (e) => {
      e.currentTarget?.blur?.();
      document.activeElement?.blur?.();
      this.onTogglePause?.();
    });
    this.els.modalCard.querySelector('#modal-restart-btn')?.addEventListener('click', (e) => {
      e.currentTarget?.blur?.();
      document.activeElement?.blur?.();
      this.onRestart?.();
    });
    this.els.modalCard.querySelector('#modal-map-btn')?.addEventListener('click', (e) => {
      e.currentTarget?.blur?.();
      document.activeElement?.blur?.();
      this.onReturnToMap?.();
    });
  }

  showVictoryModal(simState, rewardInfo = null) {
    if (!this.level) return;

    const rawTime = simState.elapsedTime || 0;
    const bonus = simState.timeBonus || 0;
    const effectiveTime = Math.max(0, simState.effectiveTime ?? rawTime - bonus);
    const medalId = rewardInfo?.medalId ?? determineMedal(effectiveTime, this.level.parTimes);
    const medal = medalId ? MEDAL_META[medalId] : null;

    let resolvedReward = rewardInfo;
    if (resolvedReward) {
      this.resultSavedForRun = true;
    } else if (!this.resultSavedForRun) {
      this.resultSavedForRun = true;
      resolvedReward =
        typeof awardFinishCoins === 'function'
          ? awardFinishCoins(this.level, effectiveTime, medalId)
          : saveLevelProgress(this.level.id, effectiveTime, medalId);
    }

    const isNewPb = Boolean(resolvedReward?.isNewPb);
    const coinsEarned = Number(resolvedReward?.coinsEarned ?? 0);
    const totalCoins = Number(resolvedReward?.totalCoins ?? getCoins());
    const isNewTier = Boolean(resolvedReward?.isNewTier);
    const rewardLabel = isNewTier ? '¡Nuevo rango!' : 'Bonus de repetición';

    const hasNext = this.level.id < LEVELS_MANIFEST.length;
    const pt = normalizeParTimes(this.level.parTimes);
    const gatesTotal = (this.level.obstacles || []).filter((o) => o?.type === 'gate').length;
    const gatesPassed = simState.passedGates?.size ?? 0;

    this.els.modalOverlay.classList.remove('hidden');
    this.els.modalCard.innerHTML = `
      <div class="modal-title" style="color:${medal ? medal.color : '#ffffff'};">¡Meta Alcanzada!</div>
      <div class="modal-subtitle">${escapeHtml(this.level.name)} • ${escapeHtml(this.level.river)}</div>

      <div class="medal-showcase">
        <div class="medal-icon-big">${medal ? medal.icon : '🏁'}</div>
        <div class="medal-rank-label" style="color:${medal ? medal.color : '#9bb8c7'};">
          ${medal ? `Medalla de ${medal.label}` : `Completado (Bronce < ${formatTime(pt.bronze)})`}
        </div>
        ${isNewPb ? '<span class="pb-banner">★ ¡NUEVO RÉCORD PERSONAL! ★</span>' : ''}
      </div>

      <div class="reward-banner ${isNewTier ? 'is-new-tier' : ''}">
        <div class="reward-main">
          <span class="reward-coins-earned">+🪙 ${coinsEarned.toLocaleString('es-ES')}</span>
          <span class="reward-tag">${rewardLabel}</span>
        </div>
        <div class="reward-total">Total: 🪙 <span id="modal-total-coins">${totalCoins.toLocaleString('es-ES')}</span></div>
      </div>

      <div class="modal-stats">
        <div class="modal-stat-box">
          <div class="modal-stat-label">Tiempo Efectivo</div>
          <div class="modal-stat-val" style="color:#18d4e8;">${formatTime(effectiveTime)}</div>
        </div>
        <div class="modal-stat-box">
          <div class="modal-stat-label">Tiempo Bruto / Bonus</div>
          <div class="modal-stat-val">${formatTime(rawTime)} <span style="font-size:0.78rem; color:#84e626;">(-${bonus.toFixed(1)}s)</span></div>
        </div>
        <div class="modal-stat-box">
          <div class="modal-stat-label">Puertas Slalom</div>
          <div class="modal-stat-val">${gatesPassed} / ${gatesTotal}</div>
        </div>
        <div class="modal-stat-box">
          <div class="modal-stat-label">Impactos</div>
          <div class="modal-stat-val">${simState.impacts ?? 0}</div>
        </div>
      </div>

      <div class="modal-actions">
        <button class="btn" id="modal-retry-btn">Reintentar (R)</button>
        <button class="btn btn-garage-modal" id="modal-garage-btn">🛠️ Garaje</button>
        ${hasNext ? '<button class="btn btn-primary" id="modal-next-btn">Siguiente Nivel ▶</button>' : ''}
        <button class="btn" id="modal-map-btn">Mapa (M)</button>
      </div>
    `;

    this.els.modalCard.querySelector('#modal-retry-btn')?.addEventListener('click', (e) => {
      e.currentTarget?.blur?.();
      document.activeElement?.blur?.();
      this.onRestart?.();
    });
    this.els.modalCard.querySelector('#modal-garage-btn')?.addEventListener('click', (e) => {
      e.currentTarget?.blur?.();
      document.activeElement?.blur?.();
      this.onOpenGarage?.(this.level?.vehicle || 'raft');
    });
    this.els.modalCard.querySelector('#modal-next-btn')?.addEventListener('click', (e) => {
      e.currentTarget?.blur?.();
      document.activeElement?.blur?.();
      this.onNextLevel?.(this.level.id + 1);
    });
    this.els.modalCard.querySelector('#modal-map-btn')?.addEventListener('click', (e) => {
      e.currentTarget?.blur?.();
      document.activeElement?.blur?.();
      this.onReturnToMap?.();
    });
  }

  showShipwreckModal(simState) {
    if (!this.level) return;
    const totalLen = Math.max(1, this.level.lengthMeters || 1000);
    const distMeters = Math.min(totalLen, Math.max(0, Math.round(simState.s || 0)));
    const pct = Math.min(100, Math.round((distMeters / totalLen) * 100));

    this.els.modalOverlay.classList.remove('hidden');
    this.els.modalCard.innerHTML = `
      <div class="modal-title" style="color:#ff6b6b;">💥 Naufragio</div>
      <div class="modal-subtitle">Tu embarcación no ha resistido los rápidos de ${escapeHtml(this.level.name)}</div>

      <div class="modal-stats">
        <div class="modal-stat-box">
          <div class="modal-stat-label">Distancia Recorrida</div>
          <div class="modal-stat-val">${pct}% <span style="font-size:0.78rem; color:#9bb8c7;">(${distMeters} m)</span></div>
        </div>
        <div class="modal-stat-box">
          <div class="modal-stat-label">Impactos Sufridos</div>
          <div class="modal-stat-val" style="color:#ff9c9c;">${simState.impacts ?? 0}</div>
        </div>
      </div>

      <div style="font-size:0.8rem; color:#9bb8c7; line-height:1.4;">
        Consejo: Usa el radar fluvial superior izquierdo para anticipar rocas y rebufos, y frena con <strong>S</strong> antes de curvas cerradas.
      </div>

      <div class="modal-actions">
        <button class="btn btn-primary" id="modal-retry-btn">Reintentar (R)</button>
        <button class="btn" id="modal-map-btn">Volver al Mapa (M)</button>
      </div>
    `;

    this.els.modalCard.querySelector('#modal-retry-btn')?.addEventListener('click', (e) => {
      e.currentTarget?.blur?.();
      document.activeElement?.blur?.();
      this.onRestart?.();
    });
    this.els.modalCard.querySelector('#modal-map-btn')?.addEventListener('click', (e) => {
      e.currentTarget?.blur?.();
      document.activeElement?.blur?.();
      this.onReturnToMap?.();
    });
  }

  hideModal() {
    this.els.modalOverlay.classList.add('hidden');
  }

  showEnergyBonus(amount = 25) {
    const amt = Math.round(amount || 25);
    this.els.bonusPopup.textContent = `+${amt}⚡ ENERGÍA`;
    this.els.bonusPopup.classList.add('visible', 'energy-bonus');
    this.bonusPopupTimer = 1.9;
    this._energyBonusShownThisTick = true;
  }

  update(dt, simState) {
    if (!this.level || !simState) return;

    // 1. Distance progress
    const totalLen = Math.max(1, this.level.lengthMeters || this.spline?.sMax || 1000);
    const curS = Math.min(totalLen, Math.max(0, simState.s || 0));
    const pct = Math.min(100, Math.max(0, (curS / totalLen) * 100));
    this.els.distText.textContent = `${Math.round(curS)} m / ${Math.round(totalLen)} m`;
    this.els.distFill.style.width = `${pct.toFixed(1)}%`;

    // 2. Timer, Pace Badge & Gate Bonus Popup
    const elapsed = simState.elapsedTime || 0;
    const bonus = simState.timeBonus || 0;
    const effective = Math.max(0, simState.effectiveTime ?? elapsed - bonus);
    this.els.timer.textContent = formatTime(elapsed);

    const pt = normalizeParTimes(this.level.parTimes);
    let paceLabel = '⏱ FUERA DE MEDALLA';
    let paceColor = '#9bb8c7';
    if (effective <= pt.platinum) {
      paceLabel = `💎 RITMO PLATINO (< ${formatTime(pt.platinum)})`;
      paceColor = MEDAL_META.platinum.color;
    } else if (effective <= pt.gold) {
      paceLabel = `🥇 RITMO ORO (< ${formatTime(pt.gold)})`;
      paceColor = MEDAL_META.gold.color;
    } else if (effective <= pt.silver) {
      paceLabel = `🥈 RITMO PLATA (< ${formatTime(pt.silver)})`;
      paceColor = MEDAL_META.silver.color;
    } else if (effective <= pt.bronze) {
      paceLabel = `🥉 RITMO BRONCE (< ${formatTime(pt.bronze)})`;
      paceColor = MEDAL_META.bronze.color;
    }
    this.els.paceBadge.textContent = paceLabel;
    this.els.paceBadge.style.color = paceColor;

    if (bonus > this.lastTimeBonus + 0.01) {
      const gained = bonus - this.lastTimeBonus;
      this.els.bonusPopup.classList.remove('energy-bonus');
      this.els.bonusPopup.textContent = `-${gained.toFixed(1)}s PUERTA`;
      this.els.bonusPopup.classList.add('visible');
      this.bonusPopupTimer = 1.9;
    }
    this.lastTimeBonus = bonus;

    if (!this._energyBonusShownThisTick && Array.isArray(simState.events) && simState.events.includes('energyGain')) {
      this.showEnergyBonus(simState.energyGainAmount || 25);
    }
    this._energyBonusShownThisTick = false;

    if (this.bonusPopupTimer > 0) {
      this.bonusPopupTimer -= dt;
      if (this.bonusPopupTimer <= 0) {
        this.els.bonusPopup.classList.remove('visible', 'energy-bonus');
      }
    }

    // 3. Gauges & Speedometer
    const maxHp = Math.max(1, simState.maxHp || this.vehicleConfig.maxHp || 100);
    const hpPct = Math.max(0, Math.min(100, ((simState.hp ?? maxHp) / maxHp) * 100));
    this.els.hpText.textContent = `${Math.round(hpPct)}%`;
    this.els.hpFill.style.width = `${hpPct.toFixed(1)}%`;
    this.els.hpFill.classList.toggle('warn', hpPct <= 55 && hpPct > 28);
    this.els.hpFill.classList.toggle('crit', hpPct <= 28);

    const maxStam = Math.max(1, simState.maxStamina || 100);
    const stamPct = Math.max(0, Math.min(100, ((simState.stamina ?? maxStam) / maxStam) * 100));
    const isBoosting = Boolean(simState.boostActive);
    const isExhausted = Boolean(simState.exhausted);
    this.els.staminaText.textContent = `${Math.round(stamPct)}%`;
    this.els.staminaFill.style.width = `${stamPct.toFixed(1)}%`;
    this.els.staminaFill.classList.toggle('boosting', isBoosting);
    this.els.staminaFill.classList.toggle('exhausted', isExhausted);
    this.els.exhaustedTag?.classList.toggle('hidden', !isExhausted);

    if (this.vehicleConfig.hasStability) {
      const maxStab = Math.max(1, simState.maxStability || 100);
      const stabPct = Math.max(0, Math.min(100, ((simState.stability ?? maxStab) / maxStab) * 100));
      this.els.stabilityText.textContent = `${Math.round(stabPct)}%`;
      this.els.stabilityFill.style.width = `${stabPct.toFixed(1)}%`;
      this.els.stabilityFill.classList.toggle('crit', Boolean(simState.isTipping));
      this.els.rollAlert.classList.toggle('hidden', !simState.isTipping);
    } else {
      this.els.rollAlert.classList.add('hidden');
    }

    const kmh = Math.round((simState.speed || 0) * 3.6);
    this.els.speedVal.textContent = String(kmh);

    // 4. Dynamic Callout Banner
    this._updateCallouts(simState);

    // 5. Rotating Minimap (draw at ~30fps or every frame smoothly)
    this.minimapAccum += dt;
    if (this.minimapAccum >= 0.025) {
      this.minimapAccum = 0;
      this._drawMinimap(simState);
    }
  }

  _updateCallouts(simState) {
    const pills = [];
    const s = simState.s || 0;

    if (simState.rapidName) {
      pills.push(`<div class="callout-pill callout-rapid">⚡ ${escapeHtml(simState.rapidName)}</div>`);
    }

    const latPush = simState.currentLateralPush || 0;
    if (Math.abs(latPush) > 1.2) {
      const arrow = latPush < 0 ? '↙' : '↘';
      pills.push(`<div class="callout-pill callout-current">${arrow} CORRIENTE LATERAL</div>`);
    }

    // Check active rockslide falling
    const rsProgress = simState.rockslideProgress;
    let rockslideActive = false;
    if (rsProgress) {
      const vals = Array.isArray(rsProgress) ? rsProgress : Object.values(rsProgress);
      for (let i = 0; i < vals.length; i++) {
        const p = vals[i];
        if (typeof p === 'number' && p > 0 && p < 1) {
          rockslideActive = true;
          break;
        }
      }
    }
    if (rockslideActive) {
      pills.push('<div class="callout-pill callout-rockslide">🪨 ¡DESPRENDIMIENTO!</div>');
    }

    // Check upcoming obstacles ahead
    const obstacles = this.level?.obstacles || [];
    let dropAhead = false;
    let whirlpoolAhead = false;
    let weirAhead = false;
    let waveAhead = false;
    let undercutAhead = false;

    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      if (!obs || !Number.isFinite(obs.s)) continue;
      const dist = obs.s - s;
      if (dist <= 1) continue;

      if (obs.type === 'ledge' && dist > 2 && dist < 38) {
        dropAhead = true;
      } else if (obs.type === 'whirlpool' && dist <= 35) {
        whirlpoolAhead = true;
      } else if (obs.type === 'weir_broken' && dist <= 55) {
        weirAhead = true;
      } else if (obs.type === 'wave_train' && dist <= 35) {
        waveAhead = true;
      } else if (obs.type === 'undercut_wall' && dist <= 40) {
        undercutAhead = true;
      }
    }

    if (weirAhead) {
      pills.push('<div class="callout-pill callout-weir">🧱 PRESA ROTA — BUSCA EL PASO</div>');
    }
    if (whirlpoolAhead) {
      pills.push('<div class="callout-pill callout-whirlpool">🌀 REMOLINO GIGANTE</div>');
    }
    if (undercutAhead) {
      pills.push('<div class="callout-pill callout-undercut">⚠ PARED SOCAVADA</div>');
    }
    if (waveAhead) {
      pills.push('<div class="callout-pill callout-wave">🌊 TREN DE OLAS</div>');
    }
    if (dropAhead) {
      pills.push('<div class="callout-pill callout-drop">⚠ SALTO PRÓXIMO</div>');
    }

    this.els.calloutBanner.innerHTML = pills.join('');
  }

  _drawMinimap(simState) {
    const ctx = this.minimapCtx;
    if (!ctx || !this.spline || !this.level) return;

    const w = this.els.minimap.width;
    const h = this.els.minimap.height;
    ctx.clearRect(0, 0, w, h);

    // Subtle radar grid
    ctx.fillStyle = 'rgba(5, 14, 22, 0.94)';
    ctx.fillRect(0, 0, w, h);

    const playerS = simState.s || 0;
    const playerSample = this.spline.sampleAtS(playerS);
    const yaw = simState.yaw || 0;

    // Heading unit vector in XZ plane: river tangent rotated by boat yaw
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const fwdX = playerSample.tangent.x * cosY + playerSample.right.x * sinY;
    const fwdZ = playerSample.tangent.z * cosY + playerSample.right.z * sinY;
    const fLen = Math.hypot(fwdX, fwdZ) || 1;
    const fx = fwdX / fLen;
    const fz = fwdZ / fLen;
    // Right unit vector in XZ plane: (-fz, fx)
    const rx = -fz;
    const rz = fx;

    const px = simState.x ?? playerSample.pos.x;
    const pz = simState.z ?? playerSample.pos.z;

    const originX = w * 0.5;
    const originY = h * 0.8; // Player sits near bottom-center looking 220m ahead
    const scale = 0.72; // ~230m fits cleanly inside 210px height

    const toCanvas = (wx, wz) => {
      const dx = wx - px;
      const dz = wz - pz;
      const forwardDist = dx * fx + dz * fz;
      const rightDist = dx * rx + dz * rz;
      return [originX + rightDist * scale, originY - forwardDist * scale];
    };

    // Sample river corridor from s - 25 to s + 225
    const sStart = Math.max(this.spline.sMin, playerS - 25);
    const sEnd = Math.min(this.spline.sMax, playerS + 225);
    const step = 6;

    const leftPts = [];
    const rightPts = [];
    const centerPts = [];

    for (let s = sStart; s <= sEnd + 0.01; s += step) {
      const clampedS = Math.min(s, sEnd);
      const st = this.spline.sampleAtS(clampedS);
      const halfW = (st.width || 18) * 0.5;

      const lx = st.pos.x - st.right.x * halfW;
      const lz = st.pos.z - st.right.z * halfW;
      const rrx = st.pos.x + st.right.x * halfW;
      const rrz = st.pos.z + st.right.z * halfW;

      leftPts.push(toCanvas(lx, lz));
      rightPts.push(toCanvas(rrx, rrz));
      centerPts.push(toCanvas(st.pos.x, st.pos.z));
      if (clampedS >= sEnd) break;
    }

    if (leftPts.length >= 2) {
      // Water ribbon fill
      ctx.beginPath();
      ctx.moveTo(leftPts[0][0], leftPts[0][1]);
      for (let i = 1; i < leftPts.length; i++) {
        ctx.lineTo(leftPts[i][0], leftPts[i][1]);
      }
      for (let i = rightPts.length - 1; i >= 0; i--) {
        ctx.lineTo(rightPts[i][0], rightPts[i][1]);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(20, 118, 152, 0.45)';
      ctx.fill();

      // Bank strokes
      ctx.strokeStyle = 'rgba(104, 219, 245, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(leftPts[0][0], leftPts[0][1]);
      for (let i = 1; i < leftPts.length; i++) ctx.lineTo(leftPts[i][0], leftPts[i][1]);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(rightPts[0][0], rightPts[0][1]);
      for (let i = 1; i < rightPts.length; i++) ctx.lineTo(rightPts[i][0], rightPts[i][1]);
      ctx.stroke();

      // Centerline dashed
      ctx.save();
      ctx.setLineDash([4, 5]);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(centerPts[0][0], centerPts[0][1]);
      for (let i = 1; i < centerPts.length; i++) ctx.lineTo(centerPts[i][0], centerPts[i][1]);
      ctx.stroke();
      ctx.restore();
    }

    // Lateral current arrows
    const currents = this.level.currents || [];
    for (let i = 0; i < currents.length; i++) {
      const c = currents[i];
      if (!c) continue;
      const cs = c.s ?? ((c.sStart ?? 0) + (c.sEnd ?? 0)) * 0.5;
      if (cs < sStart || cs > sEnd) continue;
      const cd = c.d ?? c.dCenter ?? ((c.dStart ?? 0) + (c.dEnd ?? 0)) * 0.5;
      const force = c.lateralForce ?? c.force ?? 0;
      if (Math.abs(force) < 0.5) continue;

      const st = this.spline.sampleAtS(cs);
      const wx = st.pos.x + st.right.x * cd;
      const wz = st.pos.z + st.right.z * cd;
      const [ax, ay] = toCanvas(wx, wz);

      const dirSign = Math.sign(force);
      const tipX = st.pos.x + st.right.x * (cd + dirSign * 6);
      const tipZ = st.pos.z + st.right.z * (cd + dirSign * 6);
      const [bx, by] = toCanvas(tipX, tipZ);

      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();

      const ang = Math.atan2(by - ay, bx - ax);
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx - Math.cos(ang - 0.55) * 5, by - Math.sin(ang - 0.55) * 5);
      ctx.lineTo(bx - Math.cos(ang + 0.55) * 5, by - Math.sin(ang + 0.55) * 5);
      ctx.closePath();
      ctx.fillStyle = '#ffd166';
      ctx.fill();
    }

    // Obstacles (boulders, submerged_rock, strainers, holes, ledges, gates)
    const obstacles = this.level.obstacles || [];
    const passed = simState.passedGates;

    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      if (!obs || obs.s < sStart - 25 || obs.s > sEnd + 25) continue;

      const st = this.spline.sampleAtS(obs.s);
      const od = obs.d || 0;
      const wx = st.pos.x + st.right.x * od;
      const wz = st.pos.z + st.right.z * od;
      const [ox, oy] = toCanvas(wx, wz);

      if (obs.type === 'boulder') {
        ctx.beginPath();
        ctx.arc(ox, oy, Math.max(3, (obs.radius || 1.3) * scale * 1.45), 0, Math.PI * 2);
        ctx.fillStyle = '#ff4d4d';
        ctx.fill();
        ctx.strokeStyle = '#ffd0d0';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      } else if (obs.type === 'submerged_rock') {
        ctx.beginPath();
        ctx.arc(ox, oy, Math.max(2.6, (obs.radius || 1.1) * scale * 1.3), 0, Math.PI * 2);
        ctx.fillStyle = '#9aaeb8';
        ctx.fill();
      } else if (obs.type === 'strainer') {
        const dA = obs.dStart ?? od - (obs.width || 4) * 0.5;
        const dB = obs.dEnd ?? od + (obs.width || 4) * 0.5;
        const [x1, y1] = toCanvas(st.pos.x + st.right.x * dA, st.pos.z + st.right.z * dA);
        const [x2, y2] = toCanvas(st.pos.x + st.right.x * dB, st.pos.z + st.right.z * dB);
        ctx.strokeStyle = '#ff6b4a';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      } else if (obs.type === 'hole') {
        const r = Math.max(4, (obs.radius || 2.5) * scale * 1.15);
        ctx.beginPath();
        ctx.arc(ox, oy, r, 0, Math.PI * 2);
        ctx.strokeStyle = '#5ef0ff';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else if (obs.type === 'ledge') {
        const halfSpan = (obs.width || st.width * 0.7) * 0.5;
        const [x1, y1] = toCanvas(st.pos.x + st.right.x * (od - halfSpan), st.pos.z + st.right.z * (od - halfSpan));
        const [x2, y2] = toCanvas(st.pos.x + st.right.x * (od + halfSpan), st.pos.z + st.right.z * (od + halfSpan));
        ctx.strokeStyle = '#ff9f1c';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      } else if (obs.type === 'rock_arch') {
        const gapHalf = (obs.gapWidth || obs.width || 4.5) * 0.5;
        const pRad = obs.pillarRadius || obs.radius || 1.2;
        const pOff = gapHalf + pRad;
        const rPx = Math.max(2.8, pRad * scale * 1.15);
        const [lx, ly] = toCanvas(st.pos.x + st.right.x * (od - pOff), st.pos.z + st.right.z * (od - pOff));
        const [rx2, ry2] = toCanvas(st.pos.x + st.right.x * (od + pOff), st.pos.z + st.right.z * (od + pOff));
        // Cyan speed tongue line between pillars
        ctx.strokeStyle = '#22f3ff';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(rx2, ry2);
        ctx.stroke();
        // Twin stone pillars
        for (const [px2, py2] of [[lx, ly], [rx2, ry2]]) {
          ctx.beginPath();
          ctx.arc(px2, py2, rPx, 0, Math.PI * 2);
          ctx.fillStyle = '#d8b482';
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 0.9;
          ctx.stroke();
        }
      } else if (obs.type === 'whirlpool') {
        const r = Math.max(4.5, (obs.radius || 3.6) * scale * 1.15);
        ctx.beginPath();
        ctx.arc(ox, oy, r, 0, Math.PI * 2);
        ctx.strokeStyle = '#b366ff';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(ox, oy, r * 0.55, 0.2, Math.PI * 1.5);
        ctx.strokeStyle = '#18d4e8';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else if (obs.type === 'wave_train') {
        const halfW = (obs.width || 6.8) * 0.5;
        const len = obs.length || 13.5;
        ctx.strokeStyle = '#38e8ff';
        ctx.lineWidth = 1.8;
        for (let b = -1; b <= 1; b++) {
          const ws = this.spline.sampleAtS(obs.s + b * (len * 0.28));
          const [x1, y1] = toCanvas(ws.pos.x + ws.right.x * (od - halfW), ws.pos.z + ws.right.z * (od - halfW));
          const [x2, y2] = toCanvas(ws.pos.x + ws.right.x * (od + halfW), ws.pos.z + ws.right.z * (od + halfW));
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
      } else if (obs.type === 'weir_broken') {
        const halfRiver = (st.width || 18) * 0.5;
        const breachD = Number.isFinite(obs.breachD) ? obs.breachD : od;
        const breachHalf = (obs.breachWidth || obs.width || 4.8) * 0.5;
        const bLeft = Math.max(-halfRiver, breachD - breachHalf);
        const bRight = Math.min(halfRiver, breachD + breachHalf);
        ctx.lineWidth = 3.2;
        if (bLeft > -halfRiver + 0.3) {
          const [lx1, ly1] = toCanvas(st.pos.x - st.right.x * halfRiver, st.pos.z - st.right.z * halfRiver);
          const [lx2, ly2] = toCanvas(st.pos.x + st.right.x * bLeft, st.pos.z + st.right.z * bLeft);
          ctx.strokeStyle = '#8c99a6';
          ctx.beginPath();
          ctx.moveTo(lx1, ly1);
          ctx.lineTo(lx2, ly2);
          ctx.stroke();
        }
        if (halfRiver > bRight + 0.3) {
          const [rx1, ry1] = toCanvas(st.pos.x + st.right.x * bRight, st.pos.z + st.right.z * bRight);
          const [rx2, ry2] = toCanvas(st.pos.x + st.right.x * halfRiver, st.pos.z + st.right.z * halfRiver);
          ctx.strokeStyle = '#8c99a6';
          ctx.beginPath();
          ctx.moveTo(rx1, ry1);
          ctx.lineTo(rx2, ry2);
          ctx.stroke();
        }
        const [gx1, gy1] = toCanvas(st.pos.x + st.right.x * bLeft, st.pos.z + st.right.z * bLeft);
        const [gx2, gy2] = toCanvas(st.pos.x + st.right.x * bRight, st.pos.z + st.right.z * bRight);
        ctx.strokeStyle = '#32eb6c';
        ctx.beginPath();
        ctx.moveTo(gx1, gy1);
        ctx.lineTo(gx2, gy2);
        ctx.stroke();
      } else if (obs.type === 'rockslide') {
        const rPx = Math.max(3.4, (obs.radius || 1.5) * scale * 1.25);
        ctx.beginPath();
        ctx.arc(ox, oy, rPx, 0, Math.PI * 2);
        ctx.fillStyle = '#ff8c1a';
        ctx.fill();
        ctx.strokeStyle = '#ffe066';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      } else if (obs.type === 'undercut_wall') {
        const side = (obs.side === -1 || obs.side === 1) ? obs.side : (od >= 0 ? 1 : -1);
        const halfLen = (obs.length || 24) * 0.5;
        const sA = this.spline.sampleAtS(obs.s - halfLen);
        const sB = this.spline.sampleAtS(obs.s + halfLen);
        const dA = side * ((sA.width || 18) * 0.5 - 0.8);
        const dB = side * ((sB.width || 18) * 0.5 - 0.8);
        const [ux1, uy1] = toCanvas(sA.pos.x + sA.right.x * dA, sA.pos.z + sA.right.z * dA);
        const [ux2, uy2] = toCanvas(sB.pos.x + sB.right.x * dB, sB.pos.z + sB.right.z * dB);
        ctx.strokeStyle = '#ff2e55';
        ctx.lineWidth = 3.6;
        ctx.beginPath();
        ctx.moveTo(ux1, uy1);
        ctx.lineTo(ux2, uy2);
        ctx.stroke();
      } else if (obs.type === 'gate') {
        const halfGate = (obs.width || 4.6) * 0.5;
        const isDone = passed?.has?.(i) || passed?.has?.(obs);
        const [x1, y1] = toCanvas(st.pos.x + st.right.x * (od - halfGate), st.pos.z + st.right.z * (od - halfGate));
        const [x2, y2] = toCanvas(st.pos.x + st.right.x * (od + halfGate), st.pos.z + st.right.z * (od + halfGate));
        ctx.strokeStyle = isDone ? 'rgba(132, 230, 38, 0.32)' : '#84e626';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
    }

    // Finish line marker on minimap if within range
    const finishS = this.level.lengthMeters || this.spline.sMax;
    if (finishS >= sStart && finishS <= sEnd) {
      const fst = this.spline.sampleAtS(finishS);
      const hw = (fst.width || 18) * 0.5;
      const [fx1, fy1] = toCanvas(fst.pos.x - fst.right.x * hw, fst.pos.z - fst.right.z * hw);
      const [fx2, fy2] = toCanvas(fst.pos.x + fst.right.x * hw, fst.pos.z + fst.right.z * hw);
      ctx.strokeStyle = '#f5b700';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(fx1, fy1);
      ctx.lineTo(fx2, fy2);
      ctx.stroke();
    }

    // Player arrow at (originX, originY) pointing straight up
    const vColor = VEHICLE_UI_META[this.level.vehicle]?.color || '#ffffff';
    ctx.save();
    ctx.translate(originX, originY);
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-6, 6);
    ctx.closePath();
    ctx.fillStyle = vColor;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
  }
}
