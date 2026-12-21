import { LEVELS_MANIFEST } from '../data/levels-manifest.js';
import { VEHICLE_CONFIGS } from '../vehicles/VehicleConfigs.js';
import {
  getCoins,
  getLevelProgress,
  getTotalMedalsCount as getTotalMedalsCountFromStore,
  getVehicleUpgrades,
  getEquippedSkin,
  awardFinishCoins,
} from '../data/SaveSystem.js';
import { getSkinSwatches } from './GarageModal.js';

export { getLevelProgress };

export const MEDAL_META = {
  platinum: { id: 'platinum', label: 'Platino', icon: '💎', color: '#b9ecff', rank: 4 },
  gold: { id: 'gold', label: 'Oro', icon: '🥇', color: '#ffd166', rank: 3 },
  silver: { id: 'silver', label: 'Plata', icon: '🥈', color: '#d4dee5', rank: 2 },
  bronze: { id: 'bronze', label: 'Bronce', icon: '🥉', color: '#d2874b', rank: 1 },
};

export const VEHICLE_UI_META = {
  raft: {
    id: 'raft',
    nameEs: 'Rafting',
    badge: 'RAFT',
    color: '#ff7b29',
    controlsEs: 'A/D Girar • W/S Remar • Espacio Golpe Potente',
  },
  hydrospeed: {
    id: 'hydrospeed',
    nameEs: 'Hydrospeed',
    badge: 'HYDROSPEED',
    color: '#18d4e8',
    controlsEs: 'A/D Desplazar • W/S Impulso/Freno • Espacio Sprint • Shift Sumergir',
  },
  kayak: {
    id: 'kayak',
    nameEs: 'Kayak Creek',
    badge: 'KAYAK',
    color: '#84e626',
    controlsEs: 'A/D Tallar • W/S Remar • Shift Canteo/Ferry • Espacio Sprint / Esquimotaje',
  },
};

export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '--:--.--';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const hundredths = Math.floor((seconds - Math.floor(seconds)) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

export function normalizeParTimes(parTimes = {}) {
  return {
    platinum: Number(parTimes.platinum ?? parTimes.platino ?? 60),
    gold: Number(parTimes.gold ?? parTimes.oro ?? 75),
    silver: Number(parTimes.silver ?? parTimes.plata ?? 95),
    bronze: Number(parTimes.bronze ?? parTimes.bronce ?? 120),
  };
}

export function determineMedal(effectiveTime, parTimes) {
  const pt = normalizeParTimes(parTimes);
  if (effectiveTime <= pt.platinum) return 'platinum';
  if (effectiveTime <= pt.gold) return 'gold';
  if (effectiveTime <= pt.silver) return 'silver';
  if (effectiveTime <= pt.bronze) return 'bronze';
  return null;
}

export function saveLevelProgress(levelId, effectiveTime, medalId) {
  const level = LEVELS_MANIFEST.find((l) => String(l.id) === String(levelId));
  if (!level) return { isNewPb: false, record: null };
  return awardFinishCoins(level, effectiveTime, medalId);
}

export function getTotalMedalsCount(manifest = LEVELS_MANIFEST) {
  return getTotalMedalsCountFromStore(manifest);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function extractLatLon(pt) {
  if (Array.isArray(pt) && pt.length >= 2) {
    return [Number(pt[0]), Number(pt[1])];
  }
  if (pt && typeof pt === 'object') {
    const lat = pt.lat ?? pt.latitude;
    const lon = pt.lon ?? pt.lng ?? pt.longitude;
    if (typeof lat === 'number' && typeof lon === 'number') {
      return [lat, lon];
    }
  }
  return null;
}

function extractRingList(shape) {
  if (!shape) return [];
  if (Array.isArray(shape)) {
    if (shape.length === 0) return [];
    // Check if shape is [[lat, lon], ...]
    if (typeof shape[0]?.[0] === 'number' || typeof shape[0]?.lat === 'number') {
      return [shape];
    }
    // Otherwise array of rings
    return shape;
  }
  if (typeof shape === 'object') {
    if (Array.isArray(shape.points)) return extractRingList(shape.points);
    if (Array.isArray(shape.polygon)) return extractRingList(shape.polygon);
    if (Array.isArray(shape.coordinates)) return extractRingList(shape.coordinates);
    if (Array.isArray(shape.rings)) return shape.rings;
  }
  return [];
}

function createSvgElement(tag, attrs = {}) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) {
      el.setAttribute(k, String(v));
    }
  }
  return el;
}

export class CatalunyaMap {
  constructor(container, { onLaunchLevel, onToggleMute, onOpenGarage, isMuted = () => false } = {}) {
    this.container = container;
    this.onLaunchLevel = onLaunchLevel;
    this.onToggleMute = onToggleMute;
    this.onOpenGarage = onOpenGarage;
    this.isMuted = isMuted;

    this.mapData = null;
    this.selectedLevelId = LEVELS_MANIFEST[0]?.id ?? 1;
    this.activeFilter = 'all';

    this.pinElements = new Map();
    this.briefingEl = null;
    this.medalCountEl = null;
    this.coinCountEl = null;
    this.garageBtnEl = null;
    this.muteBtnEl = null;

    this._renderShell();
    this._loadMapData();
  }

  _renderShell() {
    this.container.innerHTML = `
      <header class="map-topbar">
        <div class="brand-block">
          <div class="senyera-stripe" aria-hidden="true"></div>
          <div>
            <div class="brand-title">Aigües Braves Catalunya</div>
            <div class="brand-subtitle">Expedición Pirenaica • Rafting · Hydrospeed · Kayak</div>
          </div>
        </div>

        <nav class="filter-pills" aria-label="Filtrar por embarcación">
          <button class="filter-pill active" data-vehicle="all">Todos (10)</button>
          <button class="filter-pill" data-vehicle="raft"><span class="dot dot-raft"></span>Raft</button>
          <button class="filter-pill" data-vehicle="hydrospeed"><span class="dot dot-hydrospeed"></span>Hydrospeed</button>
          <button class="filter-pill" data-vehicle="kayak"><span class="dot dot-kayak"></span>Kayak</button>
        </nav>

        <div class="topbar-actions">
          <div class="coin-badge" id="map-coin-counter" title="Monedas acumuladas">
            <span>🪙</span>
            <span id="map-coin-text">0</span>
          </div>
          <button class="btn btn-garage-topbar" id="map-garage-btn" title="Abrir Taller y Equipamiento">🛠️ Garaje</button>
          <div class="medal-counter" id="map-medal-counter" title="Medallas obtenidas">
            <span>🏆</span>
            <span id="map-medal-text">0 / ${LEVELS_MANIFEST.length}</span>
          </div>
          <button class="btn btn-icon" id="map-mute-btn" title="Silenciar / Activar sonido">🔊</button>
        </div>
      </header>

      <div class="map-body">
        <section class="map-stage" aria-label="Mapa topográfico de Catalunya">
          <div class="map-grid-bg"></div>
          <svg id="catalunya-svg" class="catalunya-svg" viewBox="0 0 1000 920" preserveAspectRatio="xMidYMid meet">
            <defs>
              <linearGradient id="pyreneesTint" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#89e3ff" stop-opacity="0.22" />
                <stop offset="32%" stop-color="#2e7e99" stop-opacity="0.1" />
                <stop offset="100%" stop-color="#0b2232" stop-opacity="0.02" />
              </linearGradient>
              <clipPath id="catBorderClip"></clipPath>
            </defs>
            <g id="layer-border"></g>
            <g id="layer-relief"></g>
            <g id="layer-rivers"></g>
            <g id="layer-cities"></g>
            <g id="layer-pins"></g>
          </svg>
          <div class="map-compass">N ▲ PIRINEUS / CATALUNYA</div>
          <div class="map-legend">
            <div class="legend-row">
              <span class="legend-item"><span class="dot dot-raft"></span>Raft</span>
              <span class="legend-item"><span class="dot dot-hydrospeed"></span>Hydrospeed</span>
              <span class="legend-item"><span class="dot dot-kayak"></span>Kayak</span>
            </div>
            <div style="opacity:0.75">Pasa el ratón o haz clic en un pin para inspeccionar el tramo</div>
          </div>
        </section>

        <aside class="briefing-card glass-panel" id="expedition-briefing" aria-label="Ficha de expedición"></aside>
      </div>
    `;

    this.briefingEl = this.container.querySelector('#expedition-briefing');
    this.medalCountEl = this.container.querySelector('#map-medal-text');
    this.coinCountEl = this.container.querySelector('#map-coin-text');
    this.garageBtnEl = this.container.querySelector('#map-garage-btn');
    this.muteBtnEl = this.container.querySelector('#map-mute-btn');

    this.container.querySelectorAll('.filter-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setFilter(btn.dataset.vehicle || 'all');
      });
    });

    this.garageBtnEl?.addEventListener('click', () => {
      const current = LEVELS_MANIFEST.find((l) => l.id === this.selectedLevelId) || LEVELS_MANIFEST[0];
      this.onOpenGarage?.(current?.vehicle || 'raft');
    });

    this.muteBtnEl.addEventListener('click', () => {
      if (this.onToggleMute) this.onToggleMute();
      this.syncMuteButton();
    });

    this.syncMuteButton();
    this.refreshProgressUI();
    this.renderBriefing();
  }

  async _loadMapData() {
    try {
      const url = new URL('../data/catalunya-map.json', import.meta.url);
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      this.mapData = await res.json();
    } catch (err) {
      console.warn('No se pudo cargar catalunya-map.json, usando proyección de respaldo:', err);
      this.mapData = {
        bounds: { minLat: 40.5, maxLat: 42.9, minLon: 0.15, maxLon: 3.35 },
        border: [
          [42.85, 0.65], [42.82, 1.45], [42.45, 2.0], [42.43, 3.16],
          [41.95, 3.22], [41.38, 2.18], [41.1, 1.25], [40.52, 0.52],
          [40.82, 0.2], [41.62, 0.35], [42.25, 0.65], [42.75, 0.65],
        ],
        reliefBands: [],
        rivers: [],
        cities: [
          { name: 'Vielha', lat: 42.702, lon: 0.795, primary: false },
          { name: 'Sort', lat: 42.411, lon: 1.129, primary: false },
          { name: "La Seu d'Urgell", lat: 42.358, lon: 1.461, primary: false },
          { name: 'Ripoll', lat: 42.201, lon: 2.19, primary: false },
          { name: 'Lleida', lat: 41.617, lon: 0.62, primary: true },
          { name: 'Barcelona', lat: 41.387, lon: 2.168, primary: true },
          { name: 'Tarragona', lat: 41.119, lon: 1.245, primary: true },
          { name: 'Tortosa', lat: 40.812, lon: 0.521, primary: false },
        ],
      };
    }

    this._renderSvgMap();
  }

  _buildProjector() {
    const data = this.mapData || {};
    const bounds = data.bounds || {};
    let minLat = Number(bounds.minLat);
    let maxLat = Number(bounds.maxLat);
    let minLon = Number(bounds.minLon);
    let maxLon = Number(bounds.maxLon);

    if (![minLat, maxLat, minLon, maxLon].every(Number.isFinite)) {
      minLat = 40.48;
      maxLat = 42.92;
      minLon = 0.12;
      maxLon = 3.38;
    }

    const midLat = (minLat + maxLat) * 0.5;
    const cosLat = Math.cos((midLat * Math.PI) / 180);

    const viewW = 1000;
    const viewH = 920;
    const padX = 72;
    const padY = 58;

    const spanX = Math.max(0.01, (maxLon - minLon) * cosLat);
    const spanY = Math.max(0.01, maxLat - minLat);
    const scale = Math.min((viewW - padX * 2) / spanX, (viewH - padY * 2) / spanY);

    const drawnW = spanX * scale;
    const drawnH = spanY * scale;
    const offsetX = (viewW - drawnW) * 0.5;
    const offsetY = (viewH - drawnH) * 0.5;

    return (lat, lon) => {
      const x = offsetX + (lon - minLon) * cosLat * scale;
      const y = offsetY + (maxLat - lat) * scale;
      return [x, y];
    };
  }

  _pointsToPath(pts, project, close = false) {
    const coords = [];
    for (const pt of pts) {
      const ll = extractLatLon(pt);
      if (!ll) continue;
      const [x, y] = project(ll[0], ll[1]);
      coords.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    if (coords.length < 2) return '';
    return `M ${coords.join(' L ')}${close ? ' Z' : ''}`;
  }

  _renderSvgMap() {
    const svg = this.container.querySelector('#catalunya-svg');
    if (!svg || !this.mapData) return;

    const project = this._buildProjector();
    const borderLayer = svg.querySelector('#layer-border');
    const reliefLayer = svg.querySelector('#layer-relief');
    const riversLayer = svg.querySelector('#layer-rivers');
    const citiesLayer = svg.querySelector('#layer-cities');
    const pinsLayer = svg.querySelector('#layer-pins');
    const clipEl = svg.querySelector('#catBorderClip');

    borderLayer.innerHTML = '';
    reliefLayer.innerHTML = '';
    riversLayer.innerHTML = '';
    citiesLayer.innerHTML = '';
    pinsLayer.innerHTML = '';
    clipEl.innerHTML = '';

    // 1. Catalonia Border silhouette
    const borderRings = extractRingList(this.mapData.border);
    let borderCombinedPath = '';
    for (const ring of borderRings) {
      const d = this._pointsToPath(ring, project, true);
      if (d) borderCombinedPath += ` ${d}`;
    }

    if (borderCombinedPath) {
      borderLayer.appendChild(
        createSvgElement('path', {
          d: borderCombinedPath.trim(),
          class: 'cat-border-glow',
        })
      );
      clipEl.appendChild(
        createSvgElement('path', {
          d: borderCombinedPath.trim(),
        })
      );
      // Pyrenees northern elevation tint clipped inside Catalunya
      reliefLayer.appendChild(
        createSvgElement('rect', {
          x: 0,
          y: 0,
          width: 1000,
          height: 920,
          fill: 'url(#pyreneesTint)',
          'clip-path': 'url(#catBorderClip)',
        })
      );
    }

    // 2. Relief bands (defensive parsing)
    const bands = Array.isArray(this.mapData.reliefBands) ? this.mapData.reliefBands : [];
    bands.forEach((band, idx) => {
      const rings = extractRingList(band);
      const fill = band?.color || `rgba(130, 210, 235, ${(0.06 + idx * 0.035).toFixed(3)})`;
      for (const ring of rings) {
        const d = this._pointsToPath(ring, project, true);
        if (!d) continue;
        reliefLayer.appendChild(
          createSvgElement('path', {
            d,
            fill,
            stroke: 'rgba(160, 226, 245, 0.14)',
            'stroke-width': 1,
            'clip-path': borderCombinedPath ? 'url(#catBorderClip)' : null,
          })
        );
      }
    });

    // 3. River network
    const rivers = Array.isArray(this.mapData.rivers) ? this.mapData.rivers : [];
    for (const river of rivers) {
      const pts = river?.points || river?.path || [];
      const d = this._pointsToPath(pts, project, false);
      if (!d) continue;
      const isMain = Boolean(river.main);

      riversLayer.appendChild(
        createSvgElement('path', {
          d,
          class: 'cat-river-glow',
          'stroke-width': isMain ? 7 : 4,
        })
      );
      riversLayer.appendChild(
        createSvgElement('path', {
          d,
          class: isMain ? 'cat-river-line' : 'cat-river-line tributary',
          'stroke-width': isMain ? 2.6 : 1.5,
        })
      );
    }

    // 4. Cities
    const cities = Array.isArray(this.mapData.cities) ? this.mapData.cities : [];
    for (const city of cities) {
      if (typeof city?.lat !== 'number' || typeof city?.lon !== 'number') continue;
      const [cx, cy] = project(city.lat, city.lon);
      const isPrimary = Boolean(city.primary);

      citiesLayer.appendChild(
        createSvgElement('circle', {
          cx: cx.toFixed(1),
          cy: cy.toFixed(1),
          r: isPrimary ? 4.4 : 3.0,
          class: 'cat-city-dot',
        })
      );

      const label = createSvgElement('text', {
        x: (cx + (isPrimary ? 8 : 6)).toFixed(1),
        y: (cy + 4).toFixed(1),
        class: `cat-city-label${isPrimary ? ' primary' : ''}`,
      });
      label.textContent = city.name;
      citiesLayer.appendChild(label);
    }

    // 5. 10 Interactive River Pins (with clean visual offsets where Pallars stretches cluster)
    const PIN_VISUAL_OFFSETS = {
      4: [18, -12],   // Llavorsí – Rialp (separate cleanly from Rialp – Sort)
      6: [-16, 12],   // Rialp – Sort
      8: [4, 14],     // Collegats
      9: [10, -10],   // Tavascan – Cardós
      10: [-18, 2],   // Vall Fosca – Flamisell
    };

    this.pinElements.clear();
    for (const level of LEVELS_MANIFEST) {
      const ll = extractLatLon(level.mapCoords);
      let geoX = 500;
      let geoY = 460;
      if (ll) {
        [geoX, geoY] = project(ll[0], ll[1]);
      }

      const [offX, offY] = PIN_VISUAL_OFFSETS[level.id] || [0, 0];
      const px = geoX + offX;
      const py = geoY + offY;

      const vColor = VEHICLE_UI_META[level.vehicle]?.color || '#18d4e8';
      const g = createSvgElement('g', {
        class: 'map-pin',
        transform: `translate(${px.toFixed(1)}, ${py.toFixed(1)})`,
        'data-level-id': level.id,
        tabindex: '0',
        role: 'button',
        'aria-label': `Nivel ${level.id}: ${level.name} (${level.river}, Clase ${level.difficultyClass})`,
      });

      if (offX !== 0 || offY !== 0) {
        g.appendChild(
          createSvgElement('line', {
            x1: (-offX).toFixed(1),
            y1: (-offY).toFixed(1),
            x2: 0,
            y2: 0,
            class: 'pin-leader',
          })
        );
        g.appendChild(
          createSvgElement('circle', {
            cx: (-offX).toFixed(1),
            cy: (-offY).toFixed(1),
            r: 2.6,
            class: 'pin-geo-dot',
          })
        );
      }

      g.appendChild(createSvgElement('circle', { cx: 0, cy: 0, r: 24, class: 'pin-hit' }));
      g.appendChild(createSvgElement('circle', { cx: 0, cy: 0, r: 17, stroke: vColor, class: 'pin-pulse' }));
      g.appendChild(createSvgElement('circle', { cx: 0, cy: 0, r: 14.5, fill: vColor, class: 'pin-body' }));

      const numText = createSvgElement('text', { x: 0, y: 0.5, class: 'pin-num' });
      numText.textContent = String(level.id);
      g.appendChild(numText);

      // Difficulty class pill below pin
      g.appendChild(
        createSvgElement('rect', {
          x: -16,
          y: 16,
          width: 32,
          height: 15,
          rx: 5,
          class: 'pin-class-pill',
        })
      );
      const classText = createSvgElement('text', { x: 0, y: 23.5, class: 'pin-class-text' });
      classText.textContent = level.difficultyClass || 'III';
      g.appendChild(classText);

      // Medal badge slot (top-right of pin)
      const medalGroup = createSvgElement('g', {
        class: 'pin-medal-slot',
        transform: 'translate(12, -12)',
      });
      g.appendChild(medalGroup);

      g.addEventListener('mouseenter', () => {
        this.selectLevel(level.id);
      });
      g.addEventListener('click', () => {
        this.selectLevel(level.id);
      });
      g.addEventListener('dblclick', () => {
        this.selectLevel(level.id);
        this.launchSelected();
      });
      g.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.selectLevel(level.id);
          this.launchSelected();
        }
      });

      pinsLayer.appendChild(g);
      this.pinElements.set(level.id, g);
    }

    this._syncPinsVisuals();
  }

  _syncPinsVisuals() {
    for (const level of LEVELS_MANIFEST) {
      const g = this.pinElements.get(level.id);
      if (!g) continue;

      const matchesFilter = this.activeFilter === 'all' || level.vehicle === this.activeFilter;
      g.classList.toggle('dimmed', !matchesFilter);
      g.classList.toggle('selected', level.id === this.selectedLevelId);

      // Move selected pin to top of SVG stack so pulse ring is unobstructed
      if (level.id === this.selectedLevelId && g.parentNode) {
        g.parentNode.appendChild(g);
      }

      const medalSlot = g.querySelector('.pin-medal-slot');
      if (medalSlot) {
        medalSlot.innerHTML = '';
        const progress = getLevelProgress(level.id);
        const medal = progress?.bestMedal ? MEDAL_META[progress.bestMedal] : null;
        if (medal) {
          medalSlot.appendChild(
            createSvgElement('circle', {
              cx: 0,
              cy: 0,
              r: 7.5,
              fill: medal.color,
              class: 'pin-medal-ring',
            })
          );
          const mLabel = createSvgElement('text', {
            x: 0,
            y: 0.5,
            fill: '#07121b',
            'font-size': '8.5',
            'font-weight': '900',
            'text-anchor': 'middle',
            'dominant-baseline': 'central',
          });
          mLabel.textContent = medal.label[0];
          medalSlot.appendChild(mLabel);
        }
      }
    }
  }

  setFilter(vehicleFilter) {
    this.activeFilter = vehicleFilter;
    this.container.querySelectorAll('.filter-pill').forEach((pill) => {
      pill.classList.toggle('active', pill.dataset.vehicle === vehicleFilter);
    });

    if (vehicleFilter !== 'all') {
      const current = LEVELS_MANIFEST.find((l) => l.id === this.selectedLevelId);
      if (!current || current.vehicle !== vehicleFilter) {
        const firstMatch = LEVELS_MANIFEST.find((l) => l.vehicle === vehicleFilter);
        if (firstMatch) this.selectedLevelId = firstMatch.id;
      }
    }

    this._syncPinsVisuals();
    this.renderBriefing();
  }

  selectLevel(levelId) {
    if (this.selectedLevelId === levelId) return;
    this.selectedLevelId = levelId;
    this._syncPinsVisuals();
    this.renderBriefing();
  }

  launchSelected() {
    if (this.onLaunchLevel) {
      this.onLaunchLevel(this.selectedLevelId);
    }
  }

  renderBriefing() {
    if (!this.briefingEl) return;
    const level = LEVELS_MANIFEST.find((l) => l.id === this.selectedLevelId) || LEVELS_MANIFEST[0];
    if (!level) return;

    const vMeta = VEHICLE_UI_META[level.vehicle] || VEHICLE_UI_META.raft;
    const vCfg = VEHICLE_CONFIGS[level.vehicle] || VEHICLE_CONFIGS.raft;
    const stats = vCfg.stats || { durability: 75, agility: 75, speed: 75 };
    const upgrades = getVehicleUpgrades(level.vehicle) || { hull: 0, stamina: 0 };
    const equippedSkin = getEquippedSkin(level.vehicle);
    const [sw0, sw1, sw2] = getSkinSwatches(equippedSkin);
    const pt = normalizeParTimes(level.parTimes);
    const prog = getLevelProgress(level.id);
    const earnedRank = prog?.bestMedal ? (MEDAL_META[prog.bestMedal]?.rank ?? 0) : 0;

    const diffStr = String(level.difficultyClass || 'III');
    const isExtreme = level.id >= 9 || diffStr.includes('V+');
    const isHard = !isExtreme && (diffStr.includes('IV') || diffStr.includes('V'));
    const classBadgeText = isExtreme ? `${diffStr} EXTREMO` : `CLASE ${diffStr}`;
    const classBadgeCls = isExtreme ? 'extreme' : isHard ? 'hard' : '';

    const roadLabel = level.roadRef
      ? String(level.roadRef).toLowerCase().includes('carretera') || String(level.roadRef).toLowerCase().includes('ctra')
        ? level.roadRef
        : `Carretera ${level.roadRef}`
      : 'Acceso Pirenaico';

    const hazards = Array.isArray(level.hazardsSummary)
      ? level.hazardsSummary
      : typeof level.hazardsSummary === 'string'
        ? level.hazardsSummary.split(',').map((s) => s.trim()).filter(Boolean)
        : ['Rápidos técnicos'];

    const widthDisplay = level.avgWidth
      ? `${level.avgWidth} m`
      : level.minWidth && level.maxWidth
        ? `${level.minWidth}-${level.maxWidth} m`
        : '14 m';

    this.briefingEl.innerHTML = `
      <div class="briefing-header">
        <div class="briefing-badges">
          <span class="badge badge-level">Nivel ${level.id} / ${LEVELS_MANIFEST.length}</span>
          <span class="badge badge-class ${classBadgeCls}">${escapeHtml(classBadgeText)}</span>
          <span class="badge badge-road">🛣️ ${escapeHtml(roadLabel)}</span>
        </div>
        <h2 class="briefing-title">${escapeHtml(level.name)}</h2>
        <div class="briefing-location">🌊 ${escapeHtml(level.river)} • ${escapeHtml(level.comarca || 'Catalunya')}</div>
      </div>

      <p class="briefing-desc">${escapeHtml(level.description || '')}</p>

      <div class="metrics-grid">
        <div class="metric-box">
          <span class="metric-label">Longitud</span>
          <span class="metric-value">${Number(level.lengthMeters || 1200)} m</span>
        </div>
        <div class="metric-box">
          <span class="metric-label">Anchura</span>
          <span class="metric-value">${escapeHtml(widthDisplay)}</span>
        </div>
        <div class="metric-box">
          <span class="metric-label">Desnivel</span>
          <span class="metric-value">${Number(level.dropMeters || 35)} m</span>
        </div>
      </div>

      <div class="vehicle-card">
        <div class="vehicle-card-top">
          <div class="vehicle-title">
            <span class="dot" style="background:${vMeta.color}; width:10px; height:10px;"></span>
            <span>${escapeHtml(vCfg.label || vMeta.nameEs)}</span>
          </div>
          <span class="vehicle-tag" style="background:${vMeta.color}26; color:${vMeta.color}; border:1px solid ${vMeta.color}66;">
            ${vMeta.badge}
          </span>
        </div>
        <div class="stat-rows">
          <div class="stat-row">
            <span class="stat-name">Durabilidad</span>
            <div class="stat-track"><div class="stat-fill" style="width:${stats.durability}%; background:${vMeta.color};"></div></div>
            <span class="stat-num">${stats.durability}</span>
          </div>
          <div class="stat-row">
            <span class="stat-name">Agilidad</span>
            <div class="stat-track"><div class="stat-fill" style="width:${stats.agility}%; background:${vMeta.color};"></div></div>
            <span class="stat-num">${stats.agility}</span>
          </div>
          <div class="stat-row">
            <span class="stat-name">Velocidad</span>
            <div class="stat-track"><div class="stat-fill" style="width:${stats.speed}%; background:${vMeta.color};"></div></div>
            <span class="stat-num">${stats.speed}</span>
          </div>
        </div>
        <div class="briefing-gear-row">
          <div class="briefing-gear-badges">
            <span class="gear-pill" title="Nivel de Aguante / Casco">🛡️ Aguante <strong>Nv ${upgrades.hull ?? 0}</strong></span>
            <span class="gear-pill" title="Nivel de Resistencia / Energía">⚡ Resistencia <strong>Nv ${upgrades.stamina ?? 0}</strong></span>
            <span class="gear-pill gear-skin-pill" title="Skin equipada">
              <span class="mini-swatch-bar" style="background:linear-gradient(90deg, ${sw0} 0 33.3%, ${sw1} 33.3% 66.6%, ${sw2} 66.6% 100%);"></span>
              <span>${escapeHtml(equippedSkin?.name || 'Estándar')}</span>
            </span>
          </div>
          <button class="btn btn-garage-quick" id="btn-briefing-garage" type="button">🛠️ Mejorar / Skins</button>
        </div>
        <div class="vehicle-controls-hint">${escapeHtml(vMeta.controlsEs)}</div>
      </div>

      <div>
        <div class="section-label">Peligros del tramo</div>
        <div class="hazard-chips">
          ${hazards.map((h) => `<span class="hazard-chip">⚠ ${escapeHtml(h)}</span>`).join('')}
        </div>
      </div>

      <div class="medals-box">
        <div class="section-label" style="margin-bottom:0;">Tiempos Objetivo & Récord</div>
        <div class="medal-targets-grid">
          ${['platinum', 'gold', 'silver', 'bronze']
            .map((mKey) => {
              const meta = MEDAL_META[mKey];
              const achieved = earnedRank >= meta.rank;
              return `
                <div class="medal-target-cell ${achieved ? 'achieved' : ''}">
                  <span class="medal-target-name" style="color:${meta.color};">${meta.icon} ${meta.label}</span>
                  <span class="medal-target-time">${formatTime(pt[mKey])}</span>
                </div>
              `;
            })
            .join('')}
        </div>
        <div class="pb-row">
          <span>Mejor Marca Personal:</span>
          <span class="pb-value">
            ${prog?.bestTime != null ? `${formatTime(prog.bestTime)} ${prog.bestMedal ? MEDAL_META[prog.bestMedal]?.icon || '' : ''}` : 'Sin completar'}
          </span>
        </div>
      </div>

      <button class="btn btn-primary launch-btn" id="btn-launch-level">
        DESCENDER RÍO ▶
      </button>
    `;

    const launchBtn = this.briefingEl.querySelector('#btn-launch-level');
    if (launchBtn) {
      launchBtn.addEventListener('click', () => this.launchSelected());
    }

    const garageQuickBtn = this.briefingEl.querySelector('#btn-briefing-garage');
    if (garageQuickBtn) {
      garageQuickBtn.addEventListener('click', () => this.onOpenGarage?.(level.vehicle));
    }
  }

  refreshProgressUI() {
    if (this.medalCountEl) {
      this.medalCountEl.textContent = `${getTotalMedalsCount(LEVELS_MANIFEST)} / ${LEVELS_MANIFEST.length}`;
    }
    if (this.coinCountEl) {
      this.coinCountEl.textContent = getCoins().toLocaleString('es-ES');
    }
    this._syncPinsVisuals();
    this.renderBriefing();
  }

  syncMuteButton() {
    if (!this.muteBtnEl) return;
    const muted = Boolean(this.isMuted());
    this.muteBtnEl.textContent = muted ? '🔇' : '🔊';
    this.muteBtnEl.title = muted ? 'Activar sonido' : 'Silenciar sonido';
  }

  show() {
    this.container.classList.remove('hidden');
    this.refreshProgressUI();
    this.syncMuteButton();
  }

  hide() {
    this.container.classList.add('hidden');
  }
}
