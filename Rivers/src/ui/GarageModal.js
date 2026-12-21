import {
  MAX_UPGRADE_LEVEL,
  getCoins,
  getUpgradeCost,
  getUpgradeBonusSummary,
  buyUpgrade,
  getVehicleSkinsState,
  buyOrEquipSkin,
} from '../data/SaveSystem.js';
import { VEHICLE_SKINS } from '../vehicles/VehicleSkins.js';

const VEHICLE_TABS = [
  { id: 'raft', label: 'Raft', icon: '🛟', accent: '#ff7b29' },
  { id: 'hydrospeed', label: 'Hydrospeed', icon: '🌊', accent: '#18d4e8' },
  { id: 'kayak', label: 'Kayak', icon: '🛶', accent: '#84e626' },
];

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toCssColor(val, fallback) {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return `#${val.toString(16).padStart(6, '0')}`;
  }
  if (typeof val === 'string' && val.trim()) {
    return val.trim();
  }
  return fallback;
}

export function getSkinSwatches(skin) {
  if (Array.isArray(skin?.swatches) && skin.swatches.length > 0) {
    const c0 = toCssColor(skin.swatches[0], '#ff7b29');
    const c1 = toCssColor(skin.swatches[1], c0);
    const c2 = toCssColor(skin.swatches[2], c1);
    return [c0, c1, c2];
  }
  const paletteVals = Object.values(skin?.palette || {}).filter(
    (v) => typeof v === 'string' || typeof v === 'number'
  );
  return [
    toCssColor(paletteVals[0], '#ff7b29'),
    toCssColor(paletteVals[1], '#f5b700'),
    toCssColor(paletteVals[2], '#18d4e8'),
  ];
}

export class GarageModal {
  constructor({ container = document.body, onChange = null } = {}) {
    this.container = container;
    this.onChange = onChange;

    this.activeVehicle = 'raft';
    this._isOpen = false;
    this.feedbackMessage = '';
    this.feedbackTimer = null;

    this._onKeyDown = this._onKeyDown.bind(this);
    this._buildDom();
  }

  _buildDom() {
    this.overlay = document.createElement('div');
    this.overlay.className = 'garage-overlay hidden';
    this.overlay.setAttribute('role', 'dialog');
    this.overlay.setAttribute('aria-modal', 'true');
    this.overlay.setAttribute('aria-label', 'Taller y Equipamiento');

    this.overlay.innerHTML = `
      <div class="garage-modal glass-panel">
        <header class="garage-header">
          <div class="garage-title-group">
            <h2 class="garage-title">🛠️ Taller y Equipamiento</h2>
            <span class="garage-autosave-badge">💾 Guardado automático en este PC</span>
          </div>
          <div class="garage-header-right">
            <div class="coin-badge" id="garage-coins-badge" title="Monedas disponibles">
              <span>🪙</span>
              <span id="garage-coins-val">0</span>
            </div>
            <button class="btn btn-icon garage-close-btn" id="garage-close-btn" title="Cerrar (Esc)" aria-label="Cerrar taller">✕</button>
          </div>
        </header>

        <nav class="garage-tabs" role="tablist" aria-label="Seleccionar embarcación">
          ${VEHICLE_TABS.map(
            (t) => `
              <button
                class="garage-tab"
                role="tab"
                data-vehicle="${t.id}"
                style="--tab-accent:${t.accent};"
              >
                <span class="garage-tab-icon">${t.icon}</span>
                <span>${t.label}</span>
              </button>
            `
          ).join('')}
        </nav>

        <div class="garage-feedback hidden" id="garage-feedback" aria-live="polite"></div>

        <div class="garage-body" id="garage-body"></div>
      </div>
    `;

    this.container.appendChild(this.overlay);

    this.coinsValEl = this.overlay.querySelector('#garage-coins-val');
    this.bodyEl = this.overlay.querySelector('#garage-body');
    this.feedbackEl = this.overlay.querySelector('#garage-feedback');
    this.closeBtn = this.overlay.querySelector('#garage-close-btn');

    this.closeBtn.addEventListener('click', () => this.close());
    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) {
        this.close();
      }
    });

    this.overlay.querySelectorAll('.garage-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        const v = tab.dataset.vehicle;
        if (v && v !== this.activeVehicle) {
          this.activeVehicle = v;
          this.render();
        }
      });
    });
  }

  _onKeyDown(e) {
    if (!this._isOpen) return;
    if (e.code === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.close();
    }
  }

  _showFeedback(text, isError = false) {
    if (!this.feedbackEl) return;
    if (this.feedbackTimer) {
      clearTimeout(this.feedbackTimer);
      this.feedbackTimer = null;
    }
    this.feedbackEl.textContent = text;
    this.feedbackEl.classList.toggle('is-error', isError);
    this.feedbackEl.classList.remove('hidden');
    this.feedbackTimer = setTimeout(() => {
      this.feedbackEl?.classList.add('hidden');
      this.feedbackTimer = null;
    }, 2200);
  }

  open(initialVehicle = 'raft') {
    const validIds = VEHICLE_TABS.map((t) => t.id);
    this.activeVehicle = validIds.includes(initialVehicle) ? initialVehicle : 'raft';
    this._isOpen = true;
    this.overlay.classList.remove('hidden');
    document.addEventListener('keydown', this._onKeyDown, true);
    this.render();
  }

  close() {
    if (!this._isOpen) return;
    this._isOpen = false;
    this.overlay.classList.add('hidden');
    document.removeEventListener('keydown', this._onKeyDown, true);
    if (this.feedbackTimer) {
      clearTimeout(this.feedbackTimer);
      this.feedbackTimer = null;
    }
    this.feedbackEl?.classList.add('hidden');
  }

  isOpen() {
    return this._isOpen;
  }

  _renderPips(level, maxLevel, accentColor) {
    const pips = [];
    for (let i = 1; i <= maxLevel; i++) {
      const filled = i <= level;
      pips.push(
        `<span class="upgrade-pip ${filled ? 'filled' : ''}" style="${filled ? `background:${accentColor}; box-shadow:0 0 8px ${accentColor}88;` : ''}"></span>`
      );
    }
    return pips.join('');
  }

  render() {
    const coins = getCoins();
    const vehicle = this.activeVehicle;
    const tabMeta = VEHICLE_TABS.find((t) => t.id === vehicle) || VEHICLE_TABS[0];

    if (this.coinsValEl) {
      this.coinsValEl.textContent = coins.toLocaleString('es-ES');
    }

    this.overlay.querySelectorAll('.garage-tab').forEach((tab) => {
      const isActive = tab.dataset.vehicle === vehicle;
      tab.classList.toggle('active', isActive);
      tab.setAttribute('aria-selected', String(isActive));
    });

    const summary = getUpgradeBonusSummary(vehicle) || {
      hullLevel: 0,
      staminaLevel: 0,
      maxHpMult: 1,
      damageScaleMult: 1,
      maxStaminaMult: 1,
      staminaRegenMult: 1,
      staminaDrainMult: 1,
    };

    const hullLevel = Number(summary.hullLevel ?? 0);
    const staminaLevel = Number(summary.staminaLevel ?? 0);
    const hullCost = getUpgradeCost(vehicle, 'hull');
    const staminaCost = getUpgradeCost(vehicle, 'stamina');

    const hpPct = Math.round(((summary.maxHpMult ?? 1) - 1) * 100);
    const dmgPct = Math.round((1 - (summary.damageScaleMult ?? 1)) * 100);
    const stamPct = Math.round(((summary.maxStaminaMult ?? 1) - 1) * 100);
    const regenPct = Math.round(((summary.staminaRegenMult ?? 1) - 1) * 100);

    const hullMaxed = hullCost === null || hullLevel >= MAX_UPGRADE_LEVEL;
    const staminaMaxed = staminaCost === null || staminaLevel >= MAX_UPGRADE_LEVEL;
    const canBuyHull = !hullMaxed && coins >= hullCost;
    const canBuyStamina = !staminaMaxed && coins >= staminaCost;

    const skins = Array.isArray(VEHICLE_SKINS?.[vehicle]) ? VEHICLE_SKINS[vehicle] : [];
    const skinsState = getVehicleSkinsState(vehicle) || { unlocked: [], equipped: null };
    const unlockedSet = new Set(skinsState.unlocked || []);

    this.bodyEl.innerHTML = `
      <section class="garage-section">
        <div class="garage-section-header">
          <h3 class="garage-section-title">Mejoras de Vehículo</h3>
          <span class="garage-section-sub" style="color:${tabMeta.accent};">${tabMeta.icon} ${tabMeta.label}</span>
        </div>

        <div class="upgrade-grid">
          <div class="upgrade-card" style="--card-accent:${tabMeta.accent};">
            <div class="upgrade-card-top">
              <div>
                <div class="upgrade-name">🛡️ Aguante / Casco</div>
                <div class="upgrade-desc">Mayor integridad máxima y menor daño por impactos en roca</div>
              </div>
              <span class="upgrade-level-badge">${hullLevel} / ${MAX_UPGRADE_LEVEL}</span>
            </div>

            <div class="upgrade-pips" aria-label="Nivel de casco ${hullLevel} de ${MAX_UPGRADE_LEVEL}">
              ${this._renderPips(hullLevel, MAX_UPGRADE_LEVEL, tabMeta.accent)}
            </div>

            <div class="upgrade-bonus-text">+${hpPct}% HP · -${dmgPct}% daño</div>

            <button
              class="btn ${hullMaxed ? 'btn-maxed' : canBuyHull ? 'btn-primary' : 'btn-disabled'}"
              data-buy-upgrade="hull"
              ${hullMaxed || !canBuyHull ? 'disabled' : ''}
            >
              ${hullMaxed ? 'MÁXIMO' : `🪙 ${hullCost.toLocaleString('es-ES')}`}
            </button>
          </div>

          <div class="upgrade-card" style="--card-accent:#18d4e8;">
            <div class="upgrade-card-top">
              <div>
                <div class="upgrade-name">⚡ Resistencia / Energía</div>
                <div class="upgrade-desc">Más capacidad de sprint y recuperación acelerada entre rápidos</div>
              </div>
              <span class="upgrade-level-badge">${staminaLevel} / ${MAX_UPGRADE_LEVEL}</span>
            </div>

            <div class="upgrade-pips" aria-label="Nivel de resistencia ${staminaLevel} de ${MAX_UPGRADE_LEVEL}">
              ${this._renderPips(staminaLevel, MAX_UPGRADE_LEVEL, '#18d4e8')}
            </div>

            <div class="upgrade-bonus-text">+${stamPct}% Energía · +${regenPct}% recarga</div>

            <button
              class="btn ${staminaMaxed ? 'btn-maxed' : canBuyStamina ? 'btn-primary' : 'btn-disabled'}"
              data-buy-upgrade="stamina"
              ${staminaMaxed || !canBuyStamina ? 'disabled' : ''}
            >
              ${staminaMaxed ? 'MÁXIMO' : `🪙 ${staminaCost.toLocaleString('es-ES')}`}
            </button>
          </div>
        </div>
      </section>

      <section class="garage-section">
        <div class="garage-section-header">
          <h3 class="garage-section-title">Skins</h3>
          <span class="garage-section-sub">${skins.length} diseños disponibles</span>
        </div>

        <div class="skin-grid">
          ${skins
            .map((skin) => {
              const price = Number(skin.price ?? 0);
              const isUnlocked = price <= 0 || unlockedSet.has(skin.id);
              const isEquipped = skinsState.equipped === skin.id;
              const canAfford = coins >= price;
              const [c0, c1, c2] = getSkinSwatches(skin);

              let btnText = `🪙 ${price.toLocaleString('es-ES')}`;
              let btnClass = canAfford ? 'btn-primary' : 'btn-disabled';
              let disabledAttr = canAfford ? '' : 'disabled';

              if (isEquipped) {
                btnText = '✓ Equipada';
                btnClass = 'btn-equipped';
                disabledAttr = 'disabled';
              } else if (isUnlocked) {
                btnText = 'Equipar';
                btnClass = 'btn-equip';
                disabledAttr = '';
              }

              return `
                <article class="skin-card ${isEquipped ? 'is-equipped' : ''}">
                  <div
                    class="skin-swatch-bar"
                    style="background: linear-gradient(90deg, ${c0} 0%, ${c0} 33.3%, ${c1} 33.3%, ${c1} 66.6%, ${c2} 66.6%, ${c2} 100%);"
                    title="${escapeHtml(skin.name)}"
                  >
                    <span class="skin-swatch-chip" style="background:${c0};"></span>
                    <span class="skin-swatch-chip" style="background:${c1};"></span>
                    <span class="skin-swatch-chip" style="background:${c2};"></span>
                  </div>
                  <div class="skin-info">
                    <div class="skin-name">${escapeHtml(skin.name)}</div>
                    <div class="skin-desc">${escapeHtml(skin.desc || '')}</div>
                  </div>
                  <button
                    class="btn skin-action-btn ${btnClass}"
                    data-skin-id="${escapeHtml(skin.id)}"
                    ${disabledAttr}
                  >
                    ${btnText}
                  </button>
                </article>
              `;
            })
            .join('')}
        </div>
      </section>
    `;

    this.bodyEl.querySelectorAll('[data-buy-upgrade]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const stat = btn.dataset.buyUpgrade;
        const result = buyUpgrade(this.activeVehicle, stat);
        if (result?.ok) {
          const label = stat === 'hull' ? 'Aguante / Casco' : 'Resistencia / Energía';
          this._showFeedback(`✓ ${label} mejorado a nivel ${result.level}`);
          this.render();
          this.onChange?.();
        } else {
          this._showFeedback(
            result?.reason === 'maxed'
              ? 'Ya está al nivel máximo'
              : 'No tienes suficientes monedas',
            true
          );
        }
      });
    });

    this.bodyEl.querySelectorAll('[data-skin-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const skinId = btn.dataset.skinId;
        const result = buyOrEquipSkin(this.activeVehicle, skinId);
        if (result?.ok) {
          const skinName = result.skin?.name || skinId;
          this._showFeedback(
            result.action === 'bought'
              ? `✓ Skin "${skinName}" desbloqueada y equipada`
              : `✓ Skin "${skinName}" equipada`
          );
          this.render();
          this.onChange?.();
        } else {
          this._showFeedback('No tienes suficientes monedas para esta skin', true);
        }
      });
    });
  }
}
