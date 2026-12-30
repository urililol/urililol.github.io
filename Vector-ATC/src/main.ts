import './style.css';
import type {
  Aircraft,
  AirportSimMode,
  GameMode,
  MapId,
  NavFix,
  RadioMessage,
  StagedOrder,
  TrafficDensity,
  WeatherPreset,
} from './types';
import { getAllMaps, getMapDefinition } from './maps';
import { parseEndlessAtcFile, SAMPLE_ENDLESS_LFMN_TXT } from './maps/endlessAtcParser';
import { removeImportedMap, saveImportedMap } from './maps/customMapsStorage';
import { SimulationEngine } from './sim/engine';
import { CoachEngine } from './sim/coach';
import {
  clearSavedGame,
  getClassicMapRecord,
  getSavedGameSummary,
  loadGameFromStorage,
  saveGameToStorage,
} from './sim/saveManager';
import { RadarRenderer } from './render/radarRenderer';
import { AtcSoundEngine } from './audio/sound';
import { TechTreeModal } from './ui/techTreeModal';
import { RouteEditorDrawer, type DrawerTab } from './ui/routeEditor';
import { GroundBuilderPanel } from './ui/groundBuilder';
import {
  bearingDeg,
  clamp,
  formatAltitudeShort,
  formatClock,
  formatHeading,
  formatMoney,
  normalizeHeading,
} from './sim/math';

const sound = new AtcSoundEngine();
const coach = new CoachEngine();

function getEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing DOM element #${id}`);
  return el as T;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const appRoot = getEl<HTMLElement>('app');
const canvas = getEl<HTMLCanvasElement>('radar-canvas');
const comboChip = getEl<HTMLElement>('combo-chip');
const comboRing = getEl<HTMLElement>('combo-ring');
const comboVal = getEl<HTMLElement>('combo-val');
const btnHudFlipAlert = getEl<HTMLButtonElement>('btn-hud-flip-alert');
const rushWaveBanner = getEl<HTMLElement>('rush-wave-banner');
const tacticalEventBanner = getEl<HTMLElement>('tactical-event-banner');
const contractChip = getEl<HTMLElement>('contract-chip');
const coachTipBar = getEl<HTMLElement>('coach-tip-bar');
const coachTipText = getEl<HTMLElement>('coach-tip-text');
const coachTipClose = getEl<HTMLButtonElement>('coach-tip-close');
const viewportToast = getEl<HTMLElement>('viewport-toast');
const groundPipCard = getEl<HTMLElement>('ground-pip-card');
const groundPipBody = getEl<HTMLElement>('ground-pip-body');
const btnPipOpenAirport = getEl<HTMLButtonElement>('btn-pip-open-airport');
const amanStrip = getEl<HTMLElement>('aman-strip');
const radioWaveEl = getEl<HTMLElement>('radio-wave');
const btnOpenMenu = getEl<HTMLButtonElement>('btn-open-menu');
const hudMoneyLabel = getEl<HTMLElement>('hud-money-label');
const hudMoney = getEl<HTMLElement>('hud-money');
const hudRpLabel = getEl<HTMLElement>('hud-rp-label');
const hudRp = getEl<HTMLElement>('hud-rp');
const btnRpOpenTech = getEl<HTMLButtonElement>('btn-rp-open-tech');
const hudOps = getEl<HTMLElement>('hud-ops');
const btnStatsPanel = getEl<HTMLButtonElement>('btn-stats-panel');
const hudSep = getEl<HTMLElement>('hud-sep');
const hudSepPill = getEl<HTMLElement>('hud-sep-pill');
const hudWind = getEl<HTMLElement>('hud-wind');
const btnWeatherPanel = getEl<HTMLButtonElement>('btn-weather-panel');
const hudClock = getEl<HTMLElement>('hud-clock');
const mapSubtitle = getEl<HTMLElement>('map-subtitle');

const btnToggleAirportView = getEl<HTMLButtonElement>('btn-toggle-airport-view');
const btnOpenTech = getEl<HTMLButtonElement>('btn-open-tech');
const btnTechLabel = getEl<HTMLElement>('btn-tech-label');
const techAvailBadge = getEl<HTMLElement>('tech-avail-badge');
const btnOpenRoutes = getEl<HTMLButtonElement>('btn-open-routes');
const btnRoutesLabel = getEl<HTMLElement>('btn-routes-label');
const btnPlaceWp = getEl<HTMLButtonElement>('btn-place-wp');
const btnPlaceApt = getEl<HTMLButtonElement>('btn-place-apt');
const btnAutoDep = getEl<HTMLButtonElement>('btn-auto-dep');
const btnAutoApp = getEl<HTMLButtonElement>('btn-auto-app');
const btnVoice = getEl<HTMLButtonElement>('btn-voice');
const btnAmbient = getEl<HTMLButtonElement>('btn-ambient');
const btnQuickSave = getEl<HTMLButtonElement>('btn-quick-save');

// Stats popover
const statsPopover = getEl<HTMLElement>('stats-popover');
const statsGradeBadge = getEl<HTMLElement>('stats-grade-badge');
const statsGradeSub = getEl<HTMLElement>('stats-grade-sub');
const statsBody = getEl<HTMLElement>('stats-body');

// Weather popover
const weatherPopover = getEl<HTMLElement>('weather-popover');
const wxPopoverTitle = getEl<HTMLElement>('wx-popover-title');
const wxMetarBox = getEl<HTMLElement>('wx-metar-box');
const wxAirportsList = getEl<HTMLElement>('wx-airports-list');
const wxRunwayPresetsEl = getEl<HTMLElement>('wx-runway-presets');
const wxBtnFlipRwys = getEl<HTMLButtonElement>('wx-btn-flip-rwys');
const wxBtnFogLocal = getEl<HTMLButtonElement>('wx-btn-fog-local');
const wxDynamicToggle = getEl<HTMLInputElement>('wx-dynamic-toggle');
const layersPopoverTitle = getEl<HTMLElement>('layers-popover-title');
const layerLblGeo = getEl<HTMLElement>('layer-lbl-geo');
const layerLblTerrain = getEl<HTMLElement>('layer-lbl-terrain');
const layerLblRestricted = getEl<HTMLElement>('layer-lbl-restricted');

// Left Endless ATC MCP Sidebar
const mcpAircraftBox = getEl<HTMLElement>('mcp-aircraft-box');
const mcpCallsign = getEl<HTMLElement>('mcp-callsign');
const mcpStatusTag = getEl<HTMLElement>('mcp-status-tag');
const mcpSubline = getEl<HTMLElement>('mcp-subline');
const mcpLiveHdg = getEl<HTMLElement>('mcp-live-hdg');
const mcpLiveAlt = getEl<HTMLElement>('mcp-live-alt');
const mcpLiveSpd = getEl<HTMLElement>('mcp-live-spd');
const mcpPendingPill = getEl<HTMLElement>('mcp-pending-pill');
const mcpDepBar = getEl<HTMLElement>('mcp-dep-bar');
const mcpDepCount = getEl<HTMLElement>('mcp-dep-count');
const mcpDepNext = getEl<HTMLElement>('mcp-dep-next');
const mcpBtnTakeoff = getEl<HTMLButtonElement>('mcp-btn-takeoff');

const mcpControls = getEl<HTMLElement>('mcp-controls');
const lcdAlt = getEl<HTMLElement>('lcd-alt');
const lcdSpd = getEl<HTMLElement>('lcd-spd');
const lcdHdg = getEl<HTMLElement>('lcd-hdg');
const mcpHdgUnit = getEl<HTMLElement>('mcp-hdg-unit');
const mcpRwyRow = getEl<HTMLElement>('mcp-rwy-row');
const btnMcpIls = getEl<HTMLButtonElement>('btn-mcp-ils');
const btnMcpDct = getEl<HTMLButtonElement>('btn-mcp-dct');
const btnMcpHold = getEl<HTMLButtonElement>('btn-mcp-hold');
const btnMcpRte = getEl<HTMLButtonElement>('btn-mcp-rte');
const mcpAppHint = getEl<HTMLElement>('mcp-app-hint');
const mcpEmerGrid = getEl<HTMLElement>('mcp-emer-grid');
const btnMcpGa = getEl<HTMLButtonElement>('btn-mcp-ga');
const btnMcpDiv = getEl<HTMLButtonElement>('btn-mcp-div');
const btnMcpOk = getEl<HTMLButtonElement>('btn-mcp-ok');
const btnMcpCancel = getEl<HTMLButtonElement>('btn-mcp-cancel');

// Right Panels
const stripsPanel = getEl<HTMLElement>('strips-panel');
const btnToggleStrips = getEl<HTMLButtonElement>('btn-toggle-strips');
const trafficCountEl = getEl<HTMLElement>('traffic-count');
const depQueueEl = getEl<HTMLElement>('departures-queue');
const depReadyCountEl = getEl<HTMLElement>('dep-ready-count');
const depReadyListEl = getEl<HTMLElement>('dep-ready-list');
const flightStripsEl = getEl<HTMLElement>('flight-strips');

// Bottom Console
const clearanceText = getEl<HTMLElement>('clearance-text');
const btnToggleLog = getEl<HTMLButtonElement>('btn-toggle-log');
const radioLogEl = getEl<HTMLElement>('radio-log');
const cmdForm = getEl<HTMLFormElement>('cmd-form');
const cmdInput = getEl<HTMLInputElement>('cmd-input');

const layersPopover = getEl<HTMLElement>('layers-popover');
const helpModal = getEl<HTMLElement>('help-modal');
const startOverlay = getEl<HTMLElement>('start-overlay');
const btnResumeOverlay = getEl<HTMLButtonElement>('btn-resume-overlay');
const savedGameBanner = getEl<HTMLElement>('saved-game-banner');
const savedGameInfo = getEl<HTMLElement>('saved-game-info');
const btnLoadSaved = getEl<HTMLButtonElement>('btn-load-saved');
const btnDeleteSaved = getEl<HTMLButtonElement>('btn-delete-saved');
const mapCardsContainer = getEl<HTMLElement>('map-cards');
const progressionSection = getEl<HTMLElement>('progression-section');
const progressionSectionLbl = getEl<HTMLElement>('progression-section-lbl');
const progressionCardsEl = getEl<HTMLElement>('progression-cards');
const modeCareerTitle = getEl<HTMLElement>('mode-career-title');
const modeCareerDesc = getEl<HTMLElement>('mode-career-desc');
const classicRulesNote = getEl<HTMLElement>('classic-rules-note');
const btnStartGame = getEl<HTMLButtonElement>('btn-start-game');
const importEndlessModal = getEl<HTMLElement>('import-endless-modal');
const endlessFileInput = getEl<HTMLInputElement>('endless-file-input');
const endlessTextInput = getEl<HTMLTextAreaElement>('endless-text-input');
const importStatusBox = getEl<HTMLElement>('import-status-box');
const btnAudio = getEl<HTMLButtonElement>('btn-audio');

const commandHistory: string[] = [];
let historyIndex = -1;
let chosenMapId: MapId = 'LEBL';
let chosenMode: GameMode = 'career';
let chosenAirportMode: AirportSimMode = 'advanced';
let gameStarted = false;
let lastAutoSaveSimSec = 0;
let stagedOrder: StagedOrder | null = null;
let toastTimer: number | null = null;
let radioWaveTimer: number | null = null;
let lastStripsSig = '';
let lastWeatherPopSig = '';
let lastMcpRwySig = '';
let lastAmanSig = '';
let lastPipSig = '';
let lastComboShown = 1.0;
let activeCoachTipId: string | null = null;

function triggerRadioWave(): void {
  radioWaveEl.classList.add('tx');
  if (radioWaveTimer !== null) window.clearTimeout(radioWaveTimer);
  radioWaveTimer = window.setTimeout(() => {
    radioWaveEl.classList.remove('tx');
    radioWaveTimer = null;
  }, 950);
}
sound.onTransmission = () => triggerRadioWave();

function showViewportToast(text: string, tone: 'info' | 'success' | 'warn' | 'danger' = 'info'): void {
  viewportToast.textContent = text;
  viewportToast.className = `viewport-toast ${tone}`;
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    viewportToast.classList.add('hidden');
    toastTimer = null;
  }, 3400);
}

function appendRadioMessage(msg: RadioMessage): void {
  const line = document.createElement('div');
  line.className = `radio-line ${msg.speaker}`;
  const tagText =
    msg.speaker === 'ATC'
      ? 'ATC'
      : msg.speaker === 'PILOT'
        ? 'PIL'
        : msg.speaker === 'WARN'
          ? 'ALRT'
          : 'SYS';
  line.innerHTML = `<span class="radio-time">${formatClock(msg.simTimeSec)}</span><span class="radio-tag">${tagText}</span><span class="radio-msg"></span>`;
  const msgSpan = line.querySelector('.radio-msg');
  if (msgSpan) msgSpan.textContent = msg.text;
  radioLogEl.appendChild(line);
  while (radioLogEl.children.length > 60) {
    radioLogEl.removeChild(radioLogEl.firstChild!);
  }
  radioLogEl.scrollTop = radioLogEl.scrollHeight;
  clearanceText.textContent = engine.lastClearanceLine;
}

const engine = new SimulationEngine(getMapDefinition('LEBL'), {
  onRadio: (msg) => appendRadioMessage(msg),
  onSound: (kind) => sound.play(kind),
  onSpeak: (text, callsign) => sound.speakRadio(text, callsign),
  onPopup: (evt) => renderer.spawnWorldPopup(evt),
  onFx: (evt) => renderer.spawnVisualFx(evt),
  onToast: (text, tone) => showViewportToast(text, tone),
  onTechChange: () => {
    if (gameStarted) syncUiImmediate();
  },
});

function initStagedForAircraft(ac: Aircraft | undefined): void {
  if (renderer.toolMode === 'dct_pick' || renderer.toolMode === 'hold_pick') {
    renderer.toolMode = 'normal';
  }
  if (!ac || !engine.isControllable(ac)) {
    stagedOrder = null;
    renderer.stagedOrder = null;
    return;
  }
  stagedOrder = {
    aircraftId: ac.id,
    altitude: Math.round(ac.commandedAltitude / 100) * 100,
    speed: Math.round(ac.commandedSpeed / 5) * 5,
    heading: Math.round(normalizeHeading(ac.commandedHeading)),
    clearedIls: ac.commandedIls,
    assignedRunwayId: ac.assignedRunwayId,
    directFixId: ac.commandedDirectFixId,
    holdRequested: ac.commandedHold || ac.status === 'HOLDING',
    holdFixId: ac.hold?.anchorFixId ?? null,
    routeId: ac.commandedRouteId ?? ac.activeRouteId,
    dirtyAltitude: false,
    dirtySpeed: false,
    dirtyHeading: false,
    dirtyIls: false,
    dirtyRunway: false,
    dirtyDirect: false,
    dirtyHold: false,
    dirtyRoute: false,
  };
  renderer.stagedOrder = stagedOrder;
}

function hasStagedChanges(): boolean {
  if (!stagedOrder) return false;
  return (
    stagedOrder.dirtyAltitude ||
    stagedOrder.dirtySpeed ||
    stagedOrder.dirtyHeading ||
    stagedOrder.dirtyIls ||
    stagedOrder.dirtyRunway ||
    stagedOrder.dirtyDirect ||
    stagedOrder.dirtyHold ||
    stagedOrder.dirtyRoute
  );
}

const renderer = new RadarRenderer(canvas, engine, {
  onSelectionChange: (id) => {
    const ac = engine.getAircraftById(id);
    initStagedForAircraft(ac);
    syncUiImmediate();
    if (routeEditor.isOpen()) routeEditor.render();
  },
  onInteractionCommand: () => {
    initStagedForAircraft(engine.getAircraftById(engine.selectedAircraftId));
    syncUiImmediate();
  },
  onFixPickedForDct: (fix: NavFix) => {
    const ac = engine.getAircraftById(engine.selectedAircraftId);
    if (!ac || !stagedOrder) return;
    stagedOrder.directFixId = fix.id;
    stagedOrder.heading = Math.round(bearingDeg(ac.pos, fix.pos));
    stagedOrder.dirtyDirect = true;
    stagedOrder.dirtyHeading = false;
    stagedOrder.clearedIls = false;
    stagedOrder.holdRequested = false;
    stagedOrder.dirtyHold = false;
    stagedOrder.routeId = null;
    stagedOrder.dirtyRoute = false;
    renderer.toolMode = 'normal';
    syncUiImmediate();
  },
  onFixPickedForHold: (fix: NavFix) => {
    if (!stagedOrder) return;
    stagedOrder.holdRequested = true;
    stagedOrder.holdFixId = fix.id;
    stagedOrder.dirtyHold = true;
    stagedOrder.clearedIls = false;
    stagedOrder.directFixId = fix.id;
    stagedOrder.dirtyDirect = false;
    stagedOrder.routeId = null;
    stagedOrder.dirtyRoute = false;
    renderer.toolMode = 'normal';
    syncUiImmediate();
  },
  onFixPickedForRoute: (fix: NavFix) => routeEditor.handleFixPickedForRoute(fix),
  onWaypointPlaced: (worldPos) => {
    routeEditor.handleWaypointPlacedOnMap(worldPos);
    syncUiImmediate();
  },
  onAirportPlaced: (worldPos, headingDeg) => {
    routeEditor.handleAirportPlacedOnMap(worldPos, headingDeg);
    syncUiImmediate();
  },
  onGroundClick: (worldPos, snappedNode) => {
    groundBuilder.handleCanvasClick(worldPos, snappedNode);
  },
  onDragHeadingPreview: (hdgDeg, snappedFix) => {
    if (!stagedOrder) return;
    if (snappedFix) {
      stagedOrder.directFixId = snappedFix.id;
      stagedOrder.heading = hdgDeg;
      stagedOrder.dirtyDirect = true;
    } else {
      stagedOrder.directFixId = null;
      stagedOrder.heading = hdgDeg;
      stagedOrder.dirtyHeading = true;
      stagedOrder.dirtyDirect = false;
    }
    updateMcpPanel();
  },
  onDragIlsClear: (aircraftId, runwayId) => {
    const ac = engine.getAircraftById(aircraftId);
    if (!ac) return;
    const res = engine.clearForIls(ac, runwayId);
    if (!res.ok) engine.addRadio('WARN', res.message);
    initStagedForAircraft(ac);
    syncUiImmediate();
  },
});

const techModal = new TechTreeModal(
  engine,
  () => {
    syncUiImmediate();
    if (routeEditor.isOpen()) routeEditor.render();
    if (groundBuilder.isOpen()) groundBuilder.render();
  },
  () => {
    // Simple Mode quick CTA -> open Airports tab in angled runway preview!
    toggleRouteDrawer('airports');
    const primary = engine.map.airports[0];
    renderer.simpleRunwayHeadingDeg = Math.round(primary.runways[0]?.heading ?? engine.wind.fromDeg);
    renderer.toolMode = 'place_simple_runway';
    routeEditor.render();
    syncUiImmediate();
  }
);

const routeEditor = new RouteEditorDrawer(engine, renderer, {
  onChanged: () => {
    initStagedForAircraft(engine.getAircraftById(engine.selectedAircraftId));
    syncUiImmediate();
  },
  onOpenTech: () => {
    routeEditor.close();
    techModal.open();
  },
});

const groundBuilder = new GroundBuilderPanel(
  engine,
  renderer,
  () => {
    syncUiImmediate();
  },
  () => {
    techModal.open();
  }
);

function closeAllRightDrawers(): void {
  stripsPanel.classList.add('hidden');
  btnToggleStrips.classList.remove('active-toggle');
  if (routeEditor.isOpen()) {
    routeEditor.close();
    btnOpenRoutes.classList.remove('active-toggle');
  }
  if (groundBuilder.isOpen()) {
    groundBuilder.close();
  }
}

function toggleRouteDrawer(tab?: DrawerTab): void {
  if (routeEditor.isOpen() && !tab) {
    routeEditor.close();
    btnOpenRoutes.classList.remove('active-toggle');
    return;
  }
  closeAllRightDrawers();
  routeEditor.open(tab ?? 'routes');
  btnOpenRoutes.classList.add('active-toggle');
}

function toggleAirportView(): void {
  if (engine.airportMode !== 'advanced') return;
  if (renderer.isAirportZoomed() && groundBuilder.isOpen()) {
    // Switch back to wide Radar View!
    groundBuilder.close();
    renderer.fitAirspace();
    stripsPanel.classList.remove('hidden');
    btnToggleStrips.classList.add('active-toggle');
  } else {
    // Zoom right into LEBL Airport Surface + open Airport Architect!
    closeAllRightDrawers();
    renderer.focusAirportView();
    groundBuilder.open();
  }
  syncUiImmediate();
}

// ================= START SCREEN, MULTI-MAP & SAVE/LOAD =================
function refreshMapBranding(): void {
  const map = engine.map;
  const isClassic = engine.airportMode === 'classic';
  const isSimple = engine.airportMode === 'simple';
  const modeLabel =
    isSimple
      ? engine.mode === 'sandbox'
        ? 'Sandbox'
        : 'Economía'
      : engine.mode === 'career'
        ? 'Carrera'
        : engine.mode === 'noresearch'
          ? 'Sin Inv.'
          : 'Sandbox';
  const apModeLabel = isClassic ? 'Clásico' : isSimple ? 'Arquitecto TMA' : 'Tycoon';

  appRoot.dataset.airportMode = engine.airportMode;
  document.title = `VECTOR ATC — ${map.name} (${map.icao})`;
  btnOpenMenu.textContent = `${map.icao} ▾`;
  mapSubtitle.textContent = isClassic
    ? `${map.name} · Endless ATC Clásico`
    : `${map.name} · ${apModeLabel} · ${modeLabel}`;

  hudMoneyLabel.textContent = isClassic ? 'SCORE' : 'PRESUPUESTO';
  hudRpLabel.textContent = isClassic ? 'SKILL' : isSimple ? 'RACHA' : 'PUNTOS (T1)';
  btnRpOpenTech.classList.toggle('clickable', engine.airportMode === 'advanced');
  btnOpenTech.classList.toggle('hidden', isClassic);
  btnTechLabel.textContent = isSimple ? 'EXPANSIÓN (€)' : 'MEJORAS';
  btnPlaceWp.classList.toggle('hidden', isClassic);
  btnPlaceApt.classList.toggle('hidden', isClassic);
  btnRoutesLabel.textContent = isClassic ? 'STAR / PISTAS' : isSimple ? 'WP / STAR / PISTAS' : 'RUTAS / WP';

  wxPopoverTitle.textContent = `METEOROLOGÍA Y PISTAS · ${map.icao}`;
  wxBtnFlipRwys.textContent = `⇄ INVERTIR (${map.icao})`;
  wxBtnFogLocal.textContent = `🌫 Niebla ${map.icao}`;
  layersPopoverTitle.textContent = `Capas del mapa (${map.icao})`;

  const riverName = map.rivers[0]?.name;
  const terrName = map.terrainZones[0]?.name;
  const resName = map.restrictedZones.find((z) => z.kind === 'nature')?.name;
  layerLblGeo.textContent = riverName ? `Costa y ${riverName}` : 'Costa, Mar y Ríos';
  layerLblTerrain.textContent = terrName ? `Terreno / ${terrName} (MSA)` : 'Terreno y Montañas (MSA)';
  layerLblRestricted.textContent = resName ? `Zonas protegidas (${resName})` : 'Zonas protegidas y urbanas';

  const sampleFix = map.fixes.find((f) => f.kind === 'IAF' || f.kind === 'WAYPOINT')?.id ?? 'FIX';
  const sampleRwy = map.airports[0]?.runways[0]?.name ?? '24R';
  cmdInput.placeholder = `Ej: H ${formatHeading(map.initialWind.fromDeg)} A ${engine.getIlsInterceptAlt(map.airports[0].runways[0])} | ILS ${sampleRwy} | HOLD ${sampleFix} | FLIP | T`;
  btnToggleAirportView.classList.toggle('hidden', engine.airportMode !== 'advanced');
}

function buildMapRunwaySvg(map: ReturnType<typeof getMapDefinition>): string {
  const rwys = map.airports[0]?.runways ?? [];
  if (rwys.length === 0) return '';
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const r of rwys) {
    for (const p of [r.threshold, r.oppositeEnd]) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
  }
  const span = Math.max(1.8, maxX - minX, maxY - minY) * 1.35;
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const toSvg = (p: { x: number; y: number }): [number, number] => [
    22 + ((p.x - cx) / span) * 34,
    18 - ((p.y - cy) / span) * 26,
  ];
  const lines = rwys
    .map((r) => {
      const [x1, y1] = toSvg(r.threshold);
      const [x2, y2] = toSvg(r.oppositeEnd);
      return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#38bdf8" stroke-width="2.2" stroke-linecap="round"/>`;
    })
    .join('');
  return `<svg class="map-rwy-thumb" viewBox="0 0 44 36" aria-hidden="true"><rect width="44" height="36" rx="5" fill="#060c14" stroke="rgba(56,189,248,0.22)"/>${lines}</svg>`;
}

function renderSavedGameBanner(): void {
  const summary = getSavedGameSummary();
  if (!summary) {
    savedGameBanner.classList.add('hidden');
    return;
  }
  const modeTxt =
    summary.airportMode === 'simple'
      ? summary.mode === 'sandbox'
        ? 'Sandbox'
        : 'Economía'
      : summary.mode === 'career'
        ? 'Carrera'
        : summary.mode === 'noresearch'
          ? 'Sin Inv.'
          : 'Sandbox';
  const apTxt =
    summary.airportMode === 'classic'
      ? 'Clásico (Endless)'
      : summary.airportMode === 'advanced'
        ? 'Avanzado'
        : 'Simple';
  const moneyTxt = summary.airportMode === 'classic' ? `${summary.landedCount + summary.departedCount} ops` : summary.mode === 'sandbox' ? '∞ €' : formatMoney(summary.money);
  savedGameInfo.textContent = `${summary.mapName} · ${apTxt}${summary.airportMode === 'classic' ? '' : ` · ${modeTxt}`} · ${moneyTxt} · ${summary.landedCount} ARR / ${summary.departedCount} DEP`;
  savedGameBanner.classList.remove('hidden');
}

function renderMapCards(): void {
  const allMaps = getAllMaps();
  if (!allMaps.some((m) => m.id === chosenMapId)) {
    chosenMapId = 'LEBL';
  }
  mapCardsContainer.innerHTML = '';
  for (const m of allMaps) {
    const rec = getClassicMapRecord(m.id);
    const card = document.createElement('div');
    card.className = `map-card ${chosenMapId === m.id ? 'selected' : ''}`;
    card.dataset.mapId = m.id;
    card.innerHTML = `
      <div class="map-card-top">
        <div class="map-card-id-wrap">
          ${buildMapRunwaySvg(m)}
          <div>
            <span class="map-icao">${escapeHtml(m.icao)}</span>
            <div class="map-name">${escapeHtml(m.name)}</div>
          </div>
        </div>
        <div class="map-card-actions">
          <span class="map-diff ${m.isEndlessImport ? 'ENDLESS' : escapeHtml(m.difficulty)}">${m.isEndlessImport ? 'ENDLESS' : escapeHtml(m.difficulty)}</span>
          ${m.isEndlessImport ? '<button type="button" class="map-del-btn" title="Eliminar mapa importado">✕</button>' : ''}
        </div>
      </div>
      <div class="map-tag">${escapeHtml(m.badgeTag)}${rec ? ` · <span class="map-best-pill">🏆 ${rec.bestScore.toFixed(1)}</span>` : ''}</div>
      <div class="map-desc">${escapeHtml(m.description)}</div>
    `;
    card.querySelector('.map-del-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      removeImportedMap(m.id);
      if (chosenMapId === m.id) chosenMapId = 'LEBL';
      renderMapCards();
    });
    card.addEventListener('click', () => {
      chosenMapId = m.id;
      renderMapCards();
      btnStartGame.textContent = `INICIAR TURNO EN ${m.icao}`;
    });
    mapCardsContainer.appendChild(card);
  }
  const activeMap = getMapDefinition(chosenMapId);
  btnStartGame.textContent = `INICIAR TURNO EN ${activeMap.icao}`;
}

function syncStartOverlayVisibility(): void {
  const isClassic = chosenAirportMode === 'classic';
  const isSimple = chosenAirportMode === 'simple';
  progressionSection.classList.toggle('hidden', isClassic);
  classicRulesNote.classList.toggle('hidden', !isClassic);

  const noResCard = progressionCardsEl.querySelector<HTMLElement>('[data-mode="noresearch"]');
  if (isSimple) {
    progressionSectionLbl.textContent = '3. ECONOMÍA DEL ESPACIO AÉREO';
    modeCareerTitle.textContent = 'Economía (€)';
    modeCareerDesc.textContent = 'Gana € por cada vuelo para instalar ILS CAT II/III, vuelos Heavy, 2º aeropuerto y hasta 4 pistas.';
    noResCard?.classList.add('hidden');
    progressionCardsEl.classList.add('two-col');
    if (chosenMode === 'noresearch') {
      chosenMode = 'career';
      document.querySelectorAll('.mode-card').forEach((c) => c.classList.toggle('selected', (c as HTMLElement).dataset.mode === 'career'));
    }
  } else {
    progressionSectionLbl.textContent = '3. REGLAS DE PROGRESIÓN (AIRPORT TYCOON)';
    modeCareerTitle.textContent = 'Carrera (Desde cero)';
    modeCareerDesc.textContent = '1 pista visual (sin ILS), 1 stand (S1) y sin waypoints. Desbloquea los 4 Tiers ganando puntos 🟢/🔴 y €.';
    noResCard?.classList.remove('hidden');
    progressionCardsEl.classList.remove('two-col');
  }
}

function performSave(manual: boolean): void {
  if (!gameStarted) return;
  const data = engine.exportSaveData();
  const res = saveGameToStorage(data);
  if (manual) {
    if (res.ok) {
      engine.addRadio('SYS', `Partida guardada en navegador (${engine.map.icao} · ${formatClock(engine.simTimeSec)}).`);
      sound.play('save');
    } else {
      engine.addRadio('WARN', `Error al guardar: ${res.error}`);
    }
    syncUiImmediate();
  }
  renderSavedGameBanner();
}

function openStartMenu(): void {
  renderSavedGameBanner();
  renderMapCards();
  btnResumeOverlay.classList.toggle('hidden', !gameStarted);
  statsPopover.classList.add('hidden');
  weatherPopover.classList.add('hidden');
  layersPopover.classList.add('hidden');
  startOverlay.classList.remove('hidden');
}

function hydrateAfterGameLoad(): void {
  startOverlay.classList.add('hidden');
  closeAllRightDrawers();
  stripsPanel.classList.remove('hidden');
  btnToggleStrips.classList.add('active-toggle');
  radioLogEl.innerHTML = '';
  for (const msg of engine.radioLog) appendRadioMessage(msg);
  gameStarted = true;
  lastAutoSaveSimSec = engine.simTimeSec;
  stagedOrder = null;
  renderer.stagedOrder = null;
  wxDynamicToggle.checked = engine.weather.dynamicEnabled;
  refreshMapBranding();
  updateSpeedButtons(1);
  renderer.resize();
  renderer.fitAirspace();
  syncUiImmediate();
}

renderMapCards();
renderSavedGameBanner();
syncStartOverlayVisibility();

document.querySelectorAll<HTMLElement>('.airport-mode-card').forEach((card) => {
  card.addEventListener('click', () => {
    document.querySelectorAll('.airport-mode-card').forEach((c) => c.classList.remove('selected'));
    card.classList.add('selected');
    const am = card.dataset.airportMode as AirportSimMode | undefined;
    if (am) {
      chosenAirportMode = am;
      syncStartOverlayVisibility();
    }
  });
});

// ================= ENDLESS ATC MAP IMPORTER MODAL =================
let importedFileNameHint = '';

function previewEndlessParse(): void {
  const txt = endlessTextInput.value.trim();
  if (!txt) {
    importStatusBox.className = 'import-status-box';
    importStatusBox.textContent = 'Sube un archivo .txt o pega el contenido de un mapa de Endless ATC.';
    return;
  }
  const res = parseEndlessAtcFile(txt, importedFileNameHint);
  if (res.ok && res.map && res.stats) {
    importStatusBox.className = 'import-status-box ok';
    importStatusBox.textContent = `✓ ${res.map.icao} (${res.map.name}) listo: ${res.stats.runways} pista(s) · ${res.stats.beacons} beacons · ${res.stats.stars} STAR · ${res.stats.sids} SID · ${res.stats.areas} área(s).`;
  } else {
    importStatusBox.className = 'import-status-box err';
    importStatusBox.textContent = `✕ ${res.error ?? 'Formato no reconocido.'}`;
  }
}

getEl<HTMLButtonElement>('btn-open-import-modal').addEventListener('click', () => {
  importEndlessModal.classList.remove('hidden');
  previewEndlessParse();
});
getEl<HTMLButtonElement>('import-close').addEventListener('click', () => importEndlessModal.classList.add('hidden'));
getEl<HTMLButtonElement>('import-cancel').addEventListener('click', () => importEndlessModal.classList.add('hidden'));

endlessFileInput.addEventListener('change', () => {
  const file = endlessFileInput.files?.[0];
  if (!file) return;
  importedFileNameHint = file.name;
  const reader = new FileReader();
  reader.onload = () => {
    endlessTextInput.value = String(reader.result ?? '');
    previewEndlessParse();
  };
  reader.readAsText(file);
});

let endlessParseTimer: number | null = null;
endlessTextInput.addEventListener('input', () => {
  if (endlessParseTimer !== null) window.clearTimeout(endlessParseTimer);
  endlessParseTimer = window.setTimeout(() => previewEndlessParse(), 180);
});

getEl<HTMLButtonElement>('btn-load-sample-endless').addEventListener('click', () => {
  importedFileNameHint = 'LFMN.txt';
  endlessTextInput.value = SAMPLE_ENDLESS_LFMN_TXT;
  previewEndlessParse();
});

getEl<HTMLButtonElement>('btn-confirm-import').addEventListener('click', () => {
  const res = parseEndlessAtcFile(endlessTextInput.value, importedFileNameHint);
  if (!res.ok || !res.map) {
    previewEndlessParse();
    return;
  }
  saveImportedMap(res.map);
  chosenMapId = res.map.id;
  // Auto-select Classic Endless ATC mode if user hasn't explicitly started yet (they can still change it!)
  importEndlessModal.classList.add('hidden');
  renderMapCards();
  sound.play('unlock');
});

document.querySelectorAll<HTMLElement>('.mode-card').forEach((card) => {
  card.addEventListener('click', () => {
    document.querySelectorAll('.mode-card').forEach((c) => c.classList.remove('selected'));
    card.classList.add('selected');
    const mode = card.dataset.mode as GameMode | undefined;
    if (mode) chosenMode = mode;
  });
});

btnStartGame.addEventListener('click', () => {
  engine.startNewGame(chosenMode, chosenAirportMode, chosenMapId);
  hydrateAfterGameLoad();
});

btnLoadSaved.addEventListener('click', () => {
  const saved = loadGameFromStorage();
  if (!saved) {
    renderSavedGameBanner();
    return;
  }
  engine.importSaveData(saved);
  chosenMapId = saved.mapId;
  chosenMode = saved.mode;
  chosenAirportMode = saved.airportMode;
  hydrateAfterGameLoad();
});

btnDeleteSaved.addEventListener('click', () => {
  clearSavedGame();
  renderSavedGameBanner();
});

btnResumeOverlay.addEventListener('click', () => {
  if (gameStarted) startOverlay.classList.add('hidden');
});

btnOpenMenu.addEventListener('click', () => openStartMenu());
btnQuickSave.addEventListener('click', () => performSave(true));
btnRpOpenTech.addEventListener('click', () => {
  if (!gameStarted || engine.airportMode !== 'advanced') return;
  if (techModal.isOpen()) techModal.close();
  else techModal.open();
});
btnAutoDep.addEventListener('click', () => {
  if (!engine.hasTech('auto_takeoff')) return;
  engine.autoTakeoffEnabled = !engine.autoTakeoffEnabled;
  engine.addRadio('SYS', `Torre Auto-Despegue ${engine.autoTakeoffEnabled ? 'ACTIVADA' : 'desactivada'}.`);
  syncUiImmediate();
});
btnAutoApp.addEventListener('click', () => {
  if (!engine.hasTech('auto_ils_capture')) return;
  engine.autoIlsEnabled = !engine.autoIlsEnabled;
  engine.addRadio('SYS', `Asistente APP Auto-ILS ${engine.autoIlsEnabled ? 'ACTIVADO' : 'desactivado'}.`);
  syncUiImmediate();
});

btnAmbient.classList.toggle('muted', !sound.ambientEnabled);
btnAmbient.classList.toggle('voice-on', sound.ambientEnabled);
btnAmbient.addEventListener('click', () => {
  const on = sound.toggleAmbientHum();
  btnAmbient.classList.toggle('muted', !on);
  btnAmbient.classList.toggle('voice-on', on);
  showViewportToast(on ? '🎧 Ambiente sonoro sala radar ACTIVADO' : '🎧 Ambiente sonoro desactivado', 'info');
});

btnHudFlipAlert.addEventListener('click', () => {
  engine.flipPrimaryRunwayConfig();
  syncUiImmediate();
});

btnPipOpenAirport.addEventListener('click', () => {
  if (engine.airportMode === 'advanced' && !groundBuilder.isOpen()) {
    toggleAirportView();
  }
});

coachTipClose.addEventListener('click', () => {
  if (activeCoachTipId) {
    coach.dismissTip(activeCoachTipId);
    activeCoachTipId = null;
  }
  coachTipBar.classList.add('hidden');
});

btnVoice.addEventListener('click', () => {
  if (!sound.isVoiceSupported()) {
    engine.addRadio('WARN', 'Tu navegador no soporta síntesis de voz Web Speech.');
    return;
  }
  sound.voiceEnabled = !sound.voiceEnabled;
  btnVoice.classList.toggle('muted', !sound.voiceEnabled);
  btnVoice.classList.toggle('voice-on', sound.voiceEnabled);
  if (sound.voiceEnabled) {
    engine.addRadio('SYS', 'Voz de radio de pilotos ACTIVADA.');
    sound.speakRadio(`Radio ${engine.map.icao} operativa.`);
  } else {
    sound.stopSpeech();
    engine.addRadio('SYS', 'Voz de radio de pilotos desactivada.');
  }
});

// ================= STATS & ECONOMY POPOVER =================
btnStatsPanel.addEventListener('click', (e) => {
  e.stopPropagation();
  weatherPopover.classList.add('hidden');
  layersPopover.classList.add('hidden');
  statsPopover.classList.toggle('hidden');
  updateStatsPopover();
});

getEl<HTMLButtonElement>('btn-stats-save').addEventListener('click', () => {
  performSave(true);
  statsPopover.classList.add('hidden');
});

getEl<HTMLButtonElement>('btn-stats-menu').addEventListener('click', () => {
  openStartMenu();
});

document.querySelectorAll<HTMLButtonElement>('#stats-density-row [data-density]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const d = btn.dataset.density as TrafficDensity | undefined;
    if (!d) return;
    engine.trafficDensity = d;
    updateStatsPopover();
    engine.addRadio(
      'SYS',
      `Densidad de tráfico cambiada a ${d === 'low' ? 'Suave' : d === 'high' ? 'Intenso' : 'Normal'}.`
    );
  });
});

function updateStatsPopover(): void {
  if (statsPopover.classList.contains('hidden')) return;
  const p = engine.getPerformanceSummary();
  const e = engine.economy;
  statsGradeBadge.textContent = p.grade;
  statsGradeBadge.className = `stats-grade-badge grade-${p.grade}`;
  statsGradeSub.textContent =
    engine.airportMode === 'classic'
      ? `Score ${engine.classicScore.score.toFixed(1)} · Skill ${engine.classicScore.skill.toFixed(1)} · ${p.opsPerHour} ops/h`
      : `Seguridad ${p.safetyScorePct}% · ${p.opsPerHour} ops/h · Racha máx. ${e.bestStreak}`;

  document.querySelectorAll<HTMLButtonElement>('#stats-density-row [data-density]').forEach((b) => {
    b.classList.toggle('active', b.dataset.density === engine.trafficDensity);
  });

  const fmtSign = (val: number): string =>
    `${val >= 0 ? '+' : '-'}€${Math.abs(Math.round(val)).toLocaleString('es-ES')}`;

  if (engine.airportMode === 'classic') {
    statsBody.innerHTML = `
      <div class="stats-row"><span>Puntuación (Score)</span><span class="pos">${engine.classicScore.score.toFixed(1)}</span></div>
      <div class="stats-row"><span>Nivel (Skill)</span><span class="pos">${engine.classicScore.skill.toFixed(1)}</span></div>
      <div class="stats-row"><span>Aterrizajes / Salidas</span><span>${e.landedCount} ARR · ${e.departedCount} DEP</span></div>
      <div class="stats-row"><span>Operaciones Heavy</span><span>${e.heavyOpsCount}</span></div>
      <div class="stats-row"><span>Conflictos STCA / Go-Arounds</span><span class="${e.conflictCount > 0 ? 'neg' : ''}">${e.conflictCount} · ${e.goAroundCount}</span></div>
      <div class="stats-row net"><span>Racha máx. · Mejor Combo</span><span class="pos">${e.bestStreak} · ×${e.bestCombo.toFixed(1)}</span></div>
    `;
    return;
  }

  statsBody.innerHTML = `
    <div class="stats-row"><span>Ingresos llegadas (${e.landedCount})</span><span class="pos">+€${e.revenueArrivals.toLocaleString('es-ES')}</span></div>
    <div class="stats-row"><span>Ingresos salidas (${e.departedCount})</span><span class="pos">+€${e.revenueDepartures.toLocaleString('es-ES')}</span></div>
    <div class="stats-row"><span>Desvíos justificados (${e.divertedCount})</span><span class="pos">+€${e.revenueDivert.toLocaleString('es-ES')}</span></div>
    <div class="stats-row"><span>Operaciones Heavy · Mejor Combo</span><span>${e.heavyOpsCount} · ×${e.bestCombo.toFixed(1)}</span></div>
    <div class="stats-row"><span>Inversión infraestructura</span><span class="neg">-€${e.spentInfra.toLocaleString('es-ES')}</span></div>
    <div class="stats-row"><span>Multas (${e.conflictCount} STCA · ${e.goAroundCount} GA)</span><span class="neg">-€${e.penaltiesTotal.toLocaleString('es-ES')}</span></div>
    <div class="stats-row net"><span>Balance neto del turno</span><span class="${p.netProfit >= 0 ? 'pos' : 'neg'}">${fmtSign(p.netProfit)}</span></div>
  `;
}

btnToggleAirportView.addEventListener('click', () => {
  if (!gameStarted) return;
  toggleAirportView();
});

// ================= WEATHER POPOVER =================
btnWeatherPanel.addEventListener('click', (e) => {
  e.stopPropagation();
  layersPopover.classList.add('hidden');
  statsPopover.classList.add('hidden');
  weatherPopover.classList.toggle('hidden');
  updateWeatherPopover();
});

getEl<HTMLButtonElement>('wx-btn-flip-rwys').addEventListener('click', () => {
  engine.flipPrimaryRunwayConfig();
  syncUiImmediate();
});

getEl<HTMLButtonElement>('wx-btn-open-rwy-cfg').addEventListener('click', () => {
  weatherPopover.classList.add('hidden');
  toggleRouteDrawer('airports');
});

document.querySelectorAll<HTMLButtonElement>('.wx-preset-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const preset = btn.dataset.wx as WeatherPreset | undefined;
    if (!preset) return;
    engine.applyWeatherPreset(preset);
    syncUiImmediate();
    if (routeEditor.isOpen()) routeEditor.render();
  });
});

wxDynamicToggle.addEventListener('change', () => {
  engine.weather.dynamicEnabled = wxDynamicToggle.checked;
});

function updateWeatherPopover(): void {
  if (weatherPopover.classList.contains('hidden')) return;
  const metar = engine.getPrimaryMetar();
  wxMetarBox.textContent = metar;

  const apStates = engine.getAllAirports().map((ap) => {
    const st = engine.getAirportWeatherStatus(ap);
    return `${ap.icao}:${st.canLand ? '1' : '0'}:${st.visibilityM}:${st.requiredCat}`;
  }).join('|');
  const allPresets = [...engine.getBuiltInRunwayPresets(), ...engine.runwayPresets];
  const presetSig = allPresets.map((p) => `${p.id}:${p.name}`).join(',');
  const sig = `${apStates}::${presetSig}`;
  if (sig === lastWeatherPopSig) return;
  lastWeatherPopSig = sig;

  wxAirportsList.innerHTML = '';
  for (const ap of engine.getAllAirports()) {
    const st = engine.getAirportWeatherStatus(ap);
    const row = document.createElement('div');
    row.className = `wx-ap-row ${st.canLand ? '' : 'closed'}`;
    const visLabel = st.visibilityM >= 9000 ? '10+ km' : `${st.visibilityM}m`;
    row.innerHTML = `
      <span><strong>${escapeHtml(ap.icao)}</strong> ${ap.isSecondary ? '(SEC)' : ''} · RVR ${visLabel}</span>
      <span class="wx-ap-status">${st.canLand ? 'ABIERTO' : `REQ ${st.requiredCat}`}</span>
    `;
    wxAirportsList.appendChild(row);
  }

  wxRunwayPresetsEl.innerHTML = '';
  for (const preset of allPresets) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `rwy-preset-btn ${preset.builtIn ? '' : 'custom'}`;
    b.textContent = preset.builtIn ? `⚡ ${preset.name}` : `★ ${preset.name}`;
    b.addEventListener('click', () => {
      engine.applyRunwayPreset(preset);
      syncUiImmediate();
      if (routeEditor.isOpen()) routeEditor.render();
    });
    wxRunwayPresetsEl.appendChild(b);
  }
}

// ================= ENDLESS ATC MCP INTERACTIONS =================
function ensureControllableStaged(): { ac: Aircraft; staged: StagedOrder } | null {
  const ac = engine.getAircraftById(engine.selectedAircraftId);
  if (!ac || !engine.isControllable(ac)) return null;
  if (!stagedOrder || stagedOrder.aircraftId !== ac.id) initStagedForAircraft(ac);
  if (!stagedOrder) return null;
  return { ac, staged: stagedOrder };
}

function adjustAltitude(deltaFt: number): void {
  const ctx = ensureControllableStaged();
  if (!ctx) return;
  ctx.staged.altitude = clamp(ctx.staged.altitude + deltaFt, engine.getMinSafeAltFt(), 16000);
  ctx.staged.dirtyAltitude = true;
  updateMcpPanel();
}

function adjustSpeed(deltaKt: number): void {
  const ctx = ensureControllableStaged();
  if (!ctx) return;
  ctx.staged.speed = clamp(ctx.staged.speed + deltaKt, ctx.ac.minSpeed, ctx.ac.maxSpeed);
  ctx.staged.dirtySpeed = true;
  updateMcpPanel();
}

function adjustHeading(deltaDeg: number): void {
  const ctx = ensureControllableStaged();
  if (!ctx) return;
  ctx.staged.heading = Math.round(normalizeHeading(ctx.staged.heading + deltaDeg));
  ctx.staged.directFixId = null;
  ctx.staged.holdRequested = false;
  ctx.staged.routeId = null;
  ctx.staged.dirtyHeading = true;
  ctx.staged.dirtyDirect = false;
  ctx.staged.dirtyHold = false;
  ctx.staged.dirtyRoute = false;
  if (ctx.staged.clearedIls && ctx.ac.status === 'ILS_FINAL') {
    ctx.staged.clearedIls = false;
    ctx.staged.dirtyIls = true;
  }
  if (renderer.toolMode === 'dct_pick' || renderer.toolMode === 'hold_pick') renderer.toolMode = 'normal';
  updateMcpPanel();
}

function bindHoldButton(btnId: string, action: (shift: boolean) => void): void {
  const btn = getEl<HTMLButtonElement>(btnId);
  let holdTimeout: number | null = null;
  let holdInterval: number | null = null;
  const stop = (): void => {
    if (holdTimeout !== null) clearTimeout(holdTimeout);
    if (holdInterval !== null) clearInterval(holdInterval);
    holdTimeout = null;
    holdInterval = null;
  };
  btn.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    action(e.shiftKey);
    stop();
    holdTimeout = window.setTimeout(() => {
      holdInterval = window.setInterval(() => action(e.shiftKey), 85);
    }, 320);
  });
  btn.addEventListener('pointerup', stop);
  btn.addEventListener('pointerleave', stop);
  btn.addEventListener('pointercancel', stop);
}

bindHoldButton('alt-dec', (shift) => adjustAltitude(shift ? -500 : -1000));
bindHoldButton('alt-inc', (shift) => adjustAltitude(shift ? 500 : 1000));
bindHoldButton('spd-dec', (shift) => adjustSpeed(shift ? -5 : -10));
bindHoldButton('spd-inc', (shift) => adjustSpeed(shift ? 5 : 10));
bindHoldButton('hdg-dec', (shift) => adjustHeading(shift ? -1 : -5));
bindHoldButton('hdg-inc', (shift) => adjustHeading(shift ? 1 : 5));

lcdAlt.addEventListener('wheel', (e) => { e.preventDefault(); adjustAltitude((e.deltaY < 0 ? 1 : -1) * (e.shiftKey ? 500 : 1000)); }, { passive: false });
lcdSpd.addEventListener('wheel', (e) => { e.preventDefault(); adjustSpeed((e.deltaY < 0 ? 1 : -1) * (e.shiftKey ? 5 : 10)); }, { passive: false });
lcdHdg.addEventListener('wheel', (e) => { e.preventDefault(); adjustHeading((e.deltaY < 0 ? 1 : -1) * (e.shiftKey ? 1 : 5)); }, { passive: false });

btnMcpIls.addEventListener('click', () => {
  const ctx = ensureControllableStaged();
  if (!ctx || ctx.ac.operation !== 'ARR') return;
  ctx.staged.clearedIls = !ctx.staged.clearedIls;
  ctx.staged.dirtyIls = true;
  if (ctx.staged.clearedIls) {
    ctx.staged.directFixId = null;
    ctx.staged.dirtyDirect = false;
    ctx.staged.holdRequested = false;
    ctx.staged.dirtyHold = false;
    ctx.staged.routeId = null;
    ctx.staged.dirtyRoute = false;
    const rwy = engine.getRunwayById(ctx.staged.assignedRunwayId);
    const ilsAlt = engine.getIlsInterceptAlt(rwy);
    if (!ctx.staged.dirtyAltitude && ctx.staged.altitude > ilsAlt + 1000) {
      ctx.staged.altitude = ilsAlt;
      ctx.staged.dirtyAltitude = true;
    }
  }
  renderer.toolMode = 'normal';
  updateMcpPanel();
});

btnMcpDct.addEventListener('click', () => {
  const ctx = ensureControllableStaged();
  if (!ctx) return;
  if (renderer.toolMode === 'dct_pick') { renderer.toolMode = 'normal'; updateMcpPanel(); return; }
  if (ctx.ac.operation === 'DEP' && ctx.ac.exitFixId && ctx.staged.directFixId !== ctx.ac.exitFixId) {
    const fix = engine.getFixById(ctx.ac.exitFixId);
    if (fix) {
      ctx.staged.directFixId = fix.id;
      ctx.staged.heading = Math.round(bearingDeg(ctx.ac.pos, fix.pos));
      ctx.staged.dirtyDirect = true;
      ctx.staged.dirtyHeading = false;
      ctx.staged.holdRequested = false;
      ctx.staged.dirtyHold = false;
      if (ctx.staged.altitude < 10000) { ctx.staged.altitude = 10000; ctx.staged.dirtyAltitude = true; }
      renderer.toolMode = 'dct_pick';
      updateMcpPanel();
      return;
    }
  }
  renderer.toolMode = 'dct_pick';
  updateMcpPanel();
});

btnMcpHold.addEventListener('click', () => {
  if (!engine.hasTech('holding_patterns')) {
    engine.addRadio('WARN', 'Investiga y compra "Patrones de Espera (Holds)" en Mejoras.');
    techModal.open();
    return;
  }
  const ctx = ensureControllableStaged();
  if (!ctx) return;
  if (ctx.staged.holdRequested && renderer.toolMode === 'hold_pick') {
    ctx.staged.holdRequested = false;
    ctx.staged.holdFixId = null;
    ctx.staged.dirtyHold = ctx.ac.status === 'HOLDING';
    renderer.toolMode = 'normal';
    updateMcpPanel();
    return;
  }
  ctx.staged.holdRequested = true;
  ctx.staged.holdFixId = ctx.staged.directFixId ?? null;
  ctx.staged.dirtyHold = true;
  ctx.staged.clearedIls = false;
  ctx.staged.dirtyIls = false;
  ctx.staged.routeId = null;
  ctx.staged.dirtyRoute = false;
  renderer.toolMode = 'hold_pick';
  updateMcpPanel();
});

btnMcpRte.addEventListener('click', () => {
  const ctx = ensureControllableStaged();
  if (!ctx) return;
  const requiredTech = ctx.ac.operation === 'ARR' ? 'star_routes' : 'sid_routes';
  if (!engine.hasTech(requiredTech)) {
    engine.addRadio('WARN', `Desbloquea ${ctx.ac.operation === 'ARR' ? 'STAR' : 'SID'} en Mejoras.`);
    techModal.open();
    return;
  }
  const kind = ctx.ac.operation === 'ARR' ? 'STAR' : 'SID';
  const matching = engine.customRoutes.filter((r) => r.kind === kind);
  if (matching.length === 0) {
    toggleRouteDrawer('routes');
    engine.addRadio('SYS', `Crea una ruta ${kind} en el editor de la derecha.`);
    return;
  }
  const curIdx = matching.findIndex((r) => r.id === ctx.staged.routeId);
  const next = matching[(curIdx + 1) % matching.length];
  ctx.staged.routeId = next.id;
  ctx.staged.assignedRunwayId = next.runwayId;
  ctx.staged.dirtyRoute = true;
  ctx.staged.dirtyHeading = false;
  ctx.staged.dirtyDirect = false;
  ctx.staged.dirtyHold = false;
  ctx.staged.holdRequested = false;
  renderer.toolMode = 'normal';
  updateMcpPanel();
});

btnMcpGa.addEventListener('click', () => {
  const ac = engine.getAircraftById(engine.selectedAircraftId);
  if (!ac || ac.operation !== 'ARR') return;
  engine.commandGoAround(ac, 'orden ATC');
  initStagedForAircraft(ac);
  syncUiImmediate();
});

btnMcpDiv.addEventListener('click', () => {
  const ac = engine.getAircraftById(engine.selectedAircraftId);
  if (!ac || ac.operation !== 'ARR') return;
  const res = engine.clearExternalDivert(ac);
  if (!res.ok) engine.addRadio('WARN', res.message);
  initStagedForAircraft(ac);
  syncUiImmediate();
});

function commitStagedOrder(): void {
  if (!stagedOrder) return;
  const res = engine.transmitStagedOrder(stagedOrder);
  if (!res.ok && res.message) engine.addRadio('WARN', res.message);
  renderer.toolMode = 'normal';
  initStagedForAircraft(engine.getAircraftById(engine.selectedAircraftId));
  syncUiImmediate();
}

btnMcpOk.addEventListener('click', () => commitStagedOrder());

btnMcpCancel.addEventListener('click', () => {
  if (renderer.toolMode !== 'normal') {
    renderer.toolMode = 'normal';
    renderer.taxiAnchorPos = null;
    updateMcpPanel();
    return;
  }
  if (hasStagedChanges()) {
    initStagedForAircraft(engine.getAircraftById(engine.selectedAircraftId));
    updateMcpPanel();
  } else {
    engine.selectAircraft(null);
    initStagedForAircraft(undefined);
    syncUiImmediate();
  }
});

mcpBtnTakeoff.addEventListener('click', () => {
  const res = engine.clearForTakeoff();
  if (!res.ok) engine.addRadio('WARN', res.message);
  initStagedForAircraft(engine.getAircraftById(engine.selectedAircraftId));
  syncUiImmediate();
});

// ================= TOP BAR & TOOLS =================
btnOpenTech.addEventListener('click', () => { if (gameStarted) techModal.open(); });
btnOpenRoutes.addEventListener('click', () => { if (gameStarted) toggleRouteDrawer(); });

btnPlaceWp.addEventListener('click', () => {
  if (!gameStarted) return;
  if (renderer.toolMode === 'place_waypoint') { renderer.toolMode = 'normal'; syncUiImmediate(); return; }
  closeAllRightDrawers();
  routeEditor.startPlaceWaypointMode();
  btnOpenRoutes.classList.add('active-toggle');
  syncUiImmediate();
});

btnPlaceApt.addEventListener('click', () => {
  if (!gameStarted) return;
  if (renderer.toolMode === 'place_airport') { renderer.toolMode = 'normal'; syncUiImmediate(); return; }
  closeAllRightDrawers();
  routeEditor.startPlaceAirportMode();
  btnOpenRoutes.classList.add('active-toggle');
  syncUiImmediate();
});

const speedButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.speed-btn'));
function updateSpeedButtons(speed: number): void {
  engine.setSimSpeed(speed);
  speedButtons.forEach((btn) => btn.classList.toggle('active', Number(btn.dataset.speed) === speed));
}
speedButtons.forEach((btn) => btn.addEventListener('click', () => updateSpeedButtons(Number(btn.dataset.speed))));

btnToggleStrips.addEventListener('click', () => {
  const wasHidden = stripsPanel.classList.contains('hidden');
  closeAllRightDrawers();
  if (wasHidden) {
    stripsPanel.classList.remove('hidden');
    btnToggleStrips.classList.add('active-toggle');
  }
});

btnAudio.addEventListener('click', () => {
  sound.enabled = !sound.enabled;
  sound.syncAmbientHum();
  btnAudio.textContent = sound.enabled ? '🔊' : '🔇';
  btnAudio.classList.toggle('muted', !sound.enabled);
});

getEl<HTMLButtonElement>('btn-layers').addEventListener('click', (e) => {
  e.stopPropagation();
  weatherPopover.classList.add('hidden');
  statsPopover.classList.add('hidden');
  layersPopover.classList.toggle('hidden');
});

document.addEventListener('click', (e) => {
  const target = e.target as Node;
  if (!layersPopover.contains(target) && target !== getEl('btn-layers')) layersPopover.classList.add('hidden');
  if (!weatherPopover.contains(target) && !btnWeatherPanel.contains(target)) weatherPopover.classList.add('hidden');
  if (!statsPopover.contains(target) && !btnStatsPanel.contains(target)) statsPopover.classList.add('hidden');
});

function bindLayerCheckbox(id: string, key: keyof typeof renderer.layers): void {
  const cb = getEl<HTMLInputElement>(id);
  cb.checked = renderer.layers[key];
  cb.addEventListener('change', () => { renderer.layers[key] = cb.checked; });
}
bindLayerCheckbox('layer-weather', 'weather');
bindLayerCheckbox('layer-geo', 'geo');
bindLayerCheckbox('layer-terrain', 'terrain');
bindLayerCheckbox('layer-restricted', 'restricted');
bindLayerCheckbox('layer-fixes', 'fixes');
bindLayerCheckbox('layer-routes', 'routes');
bindLayerCheckbox('layer-rings', 'rings');
bindLayerCheckbox('layer-ptl', 'ptl');

getEl<HTMLButtonElement>('btn-help').addEventListener('click', () => helpModal.classList.remove('hidden'));
getEl<HTMLButtonElement>('help-close').addEventListener('click', () => helpModal.classList.add('hidden'));
getEl<HTMLButtonElement>('help-ok').addEventListener('click', () => helpModal.classList.add('hidden'));

btnToggleLog.addEventListener('click', () => {
  const collapsed = radioLogEl.classList.toggle('collapsed');
  btnToggleLog.textContent = collapsed ? 'LOG ▾' : 'LOG ▴';
});

getEl<HTMLButtonElement>('btn-zoom-in').addEventListener('click', () => renderer.zoomBy(1.3));
getEl<HTMLButtonElement>('btn-zoom-out').addEventListener('click', () => renderer.zoomBy(1 / 1.3));
getEl<HTMLButtonElement>('btn-recenter').addEventListener('click', () => {
  if (groundBuilder.isOpen()) renderer.focusAirportView();
  else renderer.fitAirspace();
});
getEl<HTMLButtonElement>('btn-spawn-arr').addEventListener('click', () => {
  if (!gameStarted) return;
  engine.spawnArrival(engine.hasSsr() ? 'pre-entry' : 'inside-mid');
  syncUiImmediate();
});
getEl<HTMLButtonElement>('btn-spawn-dep').addEventListener('click', () => {
  if (!gameStarted) return;
  engine.spawnDeparture();
  syncUiImmediate();
});

// ================= COMMAND CONSOLE =================
cmdForm.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!gameStarted) return;
  const raw = cmdInput.value.trim();
  if (!raw) return;

  commandHistory.unshift(raw);
  if (commandHistory.length > 30) commandHistory.pop();
  historyIndex = -1;

  const res = engine.executeCommandString(raw);
  if (!res.ok && res.message) engine.addRadio('WARN', res.message);
  cmdInput.value = '';
  initStagedForAircraft(engine.getAircraftById(engine.selectedAircraftId));
  syncUiImmediate();
});

cmdInput.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowUp') {
    e.preventDefault();
    if (commandHistory.length > 0) {
      historyIndex = Math.min(commandHistory.length - 1, historyIndex + 1);
      cmdInput.value = commandHistory[historyIndex];
    }
  } else if (e.key === 'ArrowDown') {
    e.preventDefault();
    if (historyIndex > 0) { historyIndex -= 1; cmdInput.value = commandHistory[historyIndex]; }
    else { historyIndex = -1; cmdInput.value = ''; }
  } else if (e.key === 'Tab') {
    e.preventDefault();
    const parts = cmdInput.value.toUpperCase().split(/\s+/);
    const last = parts[parts.length - 1];
    if (!last) return;
    if (parts.length === 1) {
      const matchAc = engine.aircraft.find((a) => a.callsign.startsWith(last));
      if (matchAc) cmdInput.value = `${matchAc.callsign} `;
    } else {
      const matchFix = engine.getAllFixes().find((f) => f.id.startsWith(last));
      if (matchFix) { parts[parts.length - 1] = matchFix.id; cmdInput.value = `${parts.join(' ')} `; }
      else {
        const matchAp = engine.getAllAirports().find((a) => a.icao.startsWith(last));
        if (matchAp) { parts[parts.length - 1] = matchAp.icao; cmdInput.value = `${parts.join(' ')} `; }
      }
    }
  } else if (e.key === 'Escape') {
    cmdInput.blur();
  }
});

// Global shortcuts
window.addEventListener('keydown', (e) => {
  if (!gameStarted) return;
  const activeTag = document.activeElement?.tagName;
  if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;

  if (
    renderer.toolMode === 'place_airport' ||
    renderer.toolMode === 'place_simple_runway' ||
    renderer.toolMode === 'ground_runway' ||
    renderer.toolMode === 'ground_stand' ||
    renderer.toolMode === 'ground_terminal'
  ) {
    if (e.key.toLowerCase() === 'q') {
      renderer.rotatePlacement(-15);
      if (groundBuilder.isOpen()) groundBuilder.render();
      if (routeEditor.isOpen()) routeEditor.render();
      return;
    } else if (e.key.toLowerCase() === 'e') {
      renderer.rotatePlacement(15);
      if (groundBuilder.isOpen()) groundBuilder.render();
      if (routeEditor.isOpen()) routeEditor.render();
      return;
    }
  }

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    performSave(true);
    return;
  }

  if (e.code === 'Space') {
    e.preventDefault();
    updateSpeedButtons(engine.simSpeed === 0 ? 1 : 0);
  } else if (e.key === 'Tab') {
    e.preventDefault();
    const controllables = engine.aircraft
      .filter((a) => engine.isControllable(a))
      .sort((a, b) => {
        const prio = (x: Aircraft): number =>
          x.conflict || x.terrainWarning || x.stormWarning ? 0 : x.priority ? 1 : x.operation === 'ARR' ? 2 : 3;
        return prio(a) - prio(b) || a.callsign.localeCompare(b.callsign);
      });
    if (controllables.length > 0) {
      const curIdx = controllables.findIndex((a) => a.id === engine.selectedAircraftId);
      const nextIdx = e.shiftKey
        ? (curIdx <= 0 ? controllables.length - 1 : curIdx - 1)
        : (curIdx + 1) % controllables.length;
      engine.selectAircraft(controllables[nextIdx].id);
      initStagedForAircraft(controllables[nextIdx]);
      syncUiImmediate();
    }
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    adjustAltitude(e.shiftKey ? 500 : 1000);
  } else if (e.key === 'ArrowDown') {
    e.preventDefault();
    adjustAltitude(e.shiftKey ? -500 : -1000);
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault();
    adjustHeading(e.shiftKey ? -1 : -5);
  } else if (e.key === 'ArrowRight') {
    e.preventDefault();
    adjustHeading(e.shiftKey ? 1 : 5);
  } else if (e.key === '[') {
    e.preventDefault();
    adjustSpeed(-10);
  } else if (e.key === ']') {
    e.preventDefault();
    adjustSpeed(10);
  } else if (e.key.toLowerCase() === 'c') {
    const sel = engine.getAircraftById(engine.selectedAircraftId);
    if (sel) renderer.centerOnWorld(engine.getDisplayPosition(sel));
  } else if (e.key.toLowerCase() === 'f') {
    renderer.fitAirspace();
  } else if (e.key === '1') updateSpeedButtons(1);
  else if (e.key === '2') updateSpeedButtons(2);
  else if (e.key === '4') updateSpeedButtons(4);
  else if (e.key.toLowerCase() === 'g' && engine.airportMode === 'advanced') toggleAirportView();
  else if (e.key.toLowerCase() === 'm' && engine.airportMode !== 'classic') { if (techModal.isOpen()) techModal.close(); else techModal.open(); }
  else if (e.key.toLowerCase() === 'r') toggleRouteDrawer();
  else if (e.key.toLowerCase() === 'i') btnMcpIls.click();
  else if (e.key.toLowerCase() === 't') {
    const res = engine.clearForTakeoff();
    if (!res.ok) engine.addRadio('WARN', res.message);
    initStagedForAircraft(engine.getAircraftById(engine.selectedAircraftId));
    syncUiImmediate();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (hasStagedChanges()) commitStagedOrder();
    else cmdInput.focus();
  } else if (e.key === '/') {
    e.preventDefault();
    cmdInput.focus();
  } else if (e.key === 'Escape') {
    if (techModal.isOpen()) { techModal.close(); return; }
    importEndlessModal.classList.add('hidden');
    helpModal.classList.add('hidden');
    layersPopover.classList.add('hidden');
    weatherPopover.classList.add('hidden');
    statsPopover.classList.add('hidden');
    if (renderer.isGroundToolActive()) {
      groundBuilder.stopTools();
      groundBuilder.render();
      syncUiImmediate();
      return;
    }
    if (
      renderer.toolMode === 'place_waypoint' ||
      renderer.toolMode === 'place_airport' ||
      renderer.toolMode === 'place_simple_runway' ||
      renderer.toolMode === 'route_pick'
    ) {
      routeEditor.stopActiveTools();
      routeEditor.render();
      syncUiImmediate();
      return;
    }
    btnMcpCancel.click();
  }
});

// ================= HUD & PANEL SYNC =================
let lastUiSyncMs = 0;

function syncUiImmediate(): void {
  updateTopBar();
  updateMcpPanel();
  updateFlightStrips();
  updateWeatherPopover();
  updateStatsPopover();
  if (techModal.isOpen()) techModal.refreshIfChanged();
  if (groundBuilder.isOpen()) groundBuilder.refreshPeriodic();
}

function updateTopBar(): void {
  if (engine.airportMode === 'classic') {
    const rec = getClassicMapRecord(engine.map.id);
    hudMoney.textContent = engine.classicScore.score.toFixed(1);
    hudRpLabel.textContent = rec ? `SKILL · BEST ${rec.bestScore.toFixed(1)}` : 'SKILL';
    hudRp.textContent = engine.classicScore.skill.toFixed(1);
  } else if (engine.airportMode === 'simple') {
    hudMoney.textContent = formatMoney(engine.economy.money);
    hudRpLabel.textContent = 'RACHA LIMPIA';
    hudRp.textContent = `${engine.economy.streak} (máx ${engine.economy.bestStreak})`;
  } else {
    hudMoney.textContent = formatMoney(engine.economy.money);
    const tier = engine.getUnlockedTier();
    hudRpLabel.textContent = engine.mode === 'career' ? `PUNTOS (T${tier})` : `TIER ${tier}`;
    hudRp.textContent =
      engine.mode === 'career'
        ? `${engine.economy.researchPoints}🟢 ${engine.economy.redPoints}🔴`
        : 'DESBLOQ.';
  }
  hudOps.textContent = `${engine.economy.landedCount} ARR · ${engine.economy.departedCount} DEP`;

  // Live Combo Multiplier Gauge (×1.0 -> ×2.5 FIRE)
  const combo = engine.economy.comboMultiplier;
  if (combo > 1.05) {
    comboChip.classList.remove('hidden');
    comboVal.textContent = `×${combo.toFixed(1)}`;
    const pct = Math.min(100, ((combo - 1.0) / 1.5) * 100);
    comboRing.style.setProperty('--prog', `${pct.toFixed(0)}%`);
    comboChip.classList.toggle('fire', combo >= 2.0);
    if (combo > lastComboShown + 0.05) {
      comboChip.classList.remove('pop');
      void comboChip.offsetWidth;
      comboChip.classList.add('pop');
    }
  } else {
    comboChip.classList.add('hidden');
  }
  lastComboShown = combo;

  // Live Tailwind Actionable Alert Button
  const primWxNow = engine.getAirportWeatherStatus(engine.map.airports[0]);
  if (primWxNow.recommendedFlip) {
    btnHudFlipAlert.classList.remove('hidden');
    btnHudFlipAlert.textContent = `⚠ VIENTO DE COLA (${Math.round(primWxNow.tailwindKt)}kt) · ⇄ INVERTIR PISTAS`;
  } else {
    btnHudFlipAlert.classList.add('hidden');
  }

  // Live Rush Hour Banner, Tactical Event & Shift Contract Chip
  const w = engine.rushWave;
  if (w.phase === 'WARNING' || w.phase === 'ACTIVE') {
    const secs = Math.max(0, Math.ceil(w.timerSec));
    rushWaveBanner.classList.remove('hidden');
    rushWaveBanner.className = `rush-wave-banner ${w.phase.toLowerCase()}`;
    rushWaveBanner.textContent =
      w.phase === 'WARNING'
        ? `⚡ HORA PUNTA #${w.waveNumber} EN ${secs}s · Prepárate`
        : `⚡ HORA PUNTA #${w.waveNumber} · ${secs}s · ${engine.airportMode === 'classic' ? '×1.5 SCORE' : '+30% €'}${w.conflictsDuringWave === 0 ? ' · SIN CONFLICTOS' : ''}`;
  } else {
    rushWaveBanner.classList.add('hidden');
  }

  const tev = engine.tacticalEvent;
  if (tev.kind !== 'NONE') {
    tacticalEventBanner.classList.remove('hidden');
    tacticalEventBanner.textContent = `${tev.title} · ${Math.max(0, Math.ceil(tev.remainingSec))}s`;
  } else {
    tacticalEventBanner.classList.add('hidden');
  }

  const c = engine.activeContract;
  if (c && engine.airportMode !== 'classic') {
    contractChip.classList.remove('hidden');
    const rwd =
      engine.mode === 'sandbox'
        ? ''
        : ` · +€${c.rewardMoney.toLocaleString('es-ES')}${engine.airportMode === 'advanced' && engine.mode === 'career' && c.rewardGreenRp > 0 ? ` +${c.rewardGreenRp}🟢` : ''}`;
    contractChip.innerHTML = `<span class="cc-tag">OBJETIVO</span><span class="cc-title">${escapeHtml(c.title)}</span><span class="cc-prog">${c.progress}/${c.target}${rwd}</span>`;
  } else {
    contractChip.classList.add('hidden');
  }

  // Contextual Quick-Tip Coach
  const tip = coach.evaluate(engine);
  if (tip && !renderer.isAirportZoomed()) {
    activeCoachTipId = tip.id;
    coachTipText.textContent = tip.text;
    coachTipBar.className = `coach-tip-bar ${tip.tone}`;
  } else {
    coachTipBar.classList.add('hidden');
  }

  // AMAN Arrival Sequence Strip (above bottom dock)
  updateAmanStrip();

  // Live Tower PiP Card (Advanced Mode while in Radar View)
  updateGroundPipCard();

  btnAutoDep.classList.toggle('hidden', engine.airportMode === 'classic' || !engine.hasTech('auto_takeoff'));
  btnAutoDep.classList.toggle('on', engine.autoTakeoffEnabled);
  btnAutoApp.classList.toggle('hidden', engine.airportMode === 'classic' || !engine.hasTech('auto_ils_capture'));
  btnAutoApp.classList.toggle('on', engine.autoIlsEnabled);

  const hasConflict = engine.aircraft.some((a) => a.conflict || a.terrainWarning || a.stormWarning);
  hudSep.textContent = hasConflict
    ? '¡ALERTA!'
    : engine.economy.conflictCount > 0
      ? `OK (${engine.economy.conflictCount})`
      : 'OK';
  hudSepPill.classList.toggle('alert', hasConflict);

  const primaryWx = engine.getAirportWeatherStatus(engine.map.airports[0]);
  const wxTag = !primaryWx.canLand
    ? `NIEBLA ${primaryWx.visibilityM}m`
    : engine.weather.stormCells.length > 0
      ? `CB · ${engine.getIlsCategoryLabel()}`
      : engine.getIlsCategoryLabel();

  hudWind.textContent = `${formatHeading(engine.wind.fromDeg)}°/${Math.round(engine.wind.speedKt)}kt · ${wxTag}`;
  btnWeatherPanel.classList.toggle('wx-alert', !primaryWx.canLand);

  if (engine.airportMode === 'advanced') {
    const inAirportView = renderer.isAirportZoomed() && groundBuilder.isOpen();
    const standStats = engine.ground.getStandStats();
    const blocked = engine.getBlockedGroundCount();
    const alertHtml = blocked > 0 ? `<span class="cta-badge warn-pulse" title="${blocked} aeronave(s) esperando en tierra">⚠${blocked}</span>` : '';
    btnToggleAirportView.innerHTML = inAirportView
      ? `<span>📡 RADAR</span>${alertHtml}`
      : `<span>✈ AEROPUERTO (${standStats.free}/${standStats.total})</span>${alertHtml}`;
    btnToggleAirportView.classList.toggle('active-toggle', inAirportView);
    btnToggleAirportView.classList.toggle('ground-alert', blocked > 0);
  }

  hudClock.textContent = formatClock(engine.simTimeSec);
  clearanceText.textContent = engine.lastClearanceLine;

  const avail = engine.getAvailableTechActionsCount();
  techAvailBadge.textContent = String(avail);
  techAvailBadge.classList.toggle('hidden', avail === 0);
  btnOpenTech.classList.toggle('has-avail', avail > 0);

  btnPlaceWp.classList.toggle('active-wp', renderer.toolMode === 'place_waypoint');
  btnPlaceApt.classList.toggle('active-apt', renderer.toolMode === 'place_airport');
}

function updateAmanStrip(): void {
  if (renderer.isAirportZoomed()) {
    amanStrip.classList.add('hidden');
    lastAmanSig = '';
    return;
  }
  const seq = engine.getArrivalSequence().slice(0, 5);
  if (seq.length === 0) {
    amanStrip.classList.add('hidden');
    lastAmanSig = '';
    return;
  }
  amanStrip.classList.remove('hidden');
  const sig =
    engine.selectedAircraftId +
    '|' +
    seq
      .map(
        (e) =>
          `${e.aircraftId}:${Math.round(e.distNm)}:${Math.round(e.etaSec / 10)}:${e.wakeAlert ? 1 : 0}:${e.established ? 1 : 0}:${e.runwayName}`
      )
      .join(',');
  if (sig === lastAmanSig) return;
  lastAmanSig = sig;

  amanStrip.innerHTML = `<span class="aman-hdr">AMAN</span>`;
  seq.forEach((entry, idx) => {
    if (idx > 0 && entry.gapNmToAhead !== null) {
      const gapEl = document.createElement('span');
      gapEl.className = `aman-gap ${entry.wakeAlert ? 'alert' : ''}`;
      gapEl.textContent = `${entry.gapNmToAhead.toFixed(1)}NM${entry.wakeAlert ? '!' : ''}`;
      amanStrip.appendChild(gapEl);
    }
    const chip = document.createElement('button');
    chip.type = 'button';
    const isSel = entry.aircraftId === engine.selectedAircraftId;
    chip.className = [
      'aman-item',
      entry.established ? 'est' : '',
      entry.wakeAlert ? 'wake' : '',
      entry.priority ? 'prio' : '',
      isSel ? 'sel' : '',
    ]
      .filter(Boolean)
      .join(' ');
    const min = Math.floor(entry.etaSec / 60);
    const sec = String(entry.etaSec % 60).padStart(2, '0');
    chip.innerHTML = `
      <span class="aman-cat ${entry.category.toLowerCase()}">${entry.category[0]}</span>
      <span class="aman-cs">${escapeHtml(entry.callsign)}</span>
      <span class="aman-meta">${escapeHtml(entry.runwayName)} · ${min}:${sec}</span>
    `;
    chip.addEventListener('click', () => {
      const ac = engine.getAircraftById(entry.aircraftId);
      if (!ac) return;
      engine.selectAircraft(ac.id);
      initStagedForAircraft(ac);
      syncUiImmediate();
    });
    amanStrip.appendChild(chip);
  });
}

function updateGroundPipCard(): void {
  const showPip = engine.airportMode === 'advanced' && !renderer.isAirportZoomed();
  if (!showPip) {
    groundPipCard.classList.add('hidden');
    lastPipSig = '';
    return;
  }
  groundPipCard.classList.remove('hidden');
  const stands = engine.ground.stands;
  const blocked = engine.getBlockedGroundCount();
  const readyDeps = engine.aircraft.filter((a) => a.status === 'READY_DEP').length;
  const taxiing = engine.aircraft.filter((a) => a.status === 'TAXI_IN' || a.status === 'TAXI_OUT').length;
  const sig =
    `${blocked}|${readyDeps}|${taxiing}|` +
    stands
      .map((s) => {
        const occ = s.occupiedByAircraftId ? engine.getAircraftById(s.occupiedByAircraftId) : null;
        return `${s.id}:${s.occupiedByAircraftId ? Math.ceil(occ?.ground?.turnaroundRemainingSec ?? 0) : s.reservedByAircraftId ? 'R' : 'F'}`;
      })
      .join(',');
  if (sig === lastPipSig) return;
  lastPipSig = sig;

  const pills = stands
    .slice(0, 6)
    .map((s) => {
      const occ = s.occupiedByAircraftId ? engine.getAircraftById(s.occupiedByAircraftId) : null;
      const cls = occ ? 'occ' : s.reservedByAircraftId ? 'res' : 'free';
      const label = occ ? `${s.name} ${Math.ceil(occ.ground?.turnaroundRemainingSec ?? 0)}s` : `${s.name} OK`;
      return `<span class="pip-stand ${cls}">${escapeHtml(label)}</span>`;
    })
    .join('');

  groundPipBody.innerHTML = `
    <div class="pip-stands-grid">${pills}</div>
    <div class="pip-meta-row">
      <span>Rodando: <strong>${taxiing}</strong></span>
      <span>Cabecera: <strong>${readyDeps}</strong></span>
      ${blocked > 0 ? `<span class="pip-alert">⚠ ${blocked} bloqu.</span>` : `<span class="pip-ok">Flujo OK</span>`}
    </div>
  `;
}

function updateMcpPanel(): void {
  const readyDeps = engine.aircraft.filter((a) => a.status === 'READY_DEP');
  mcpDepBar.classList.toggle('hidden', readyDeps.length === 0);
  if (readyDeps.length > 0) {
    const depRwy = engine.getRunwayById(readyDeps[0].assignedRunwayId);
    const depDest = readyDeps[0].exitFixId
      ? readyDeps[0].exitFixId
      : readyDeps[0].exitHeadingDeg !== undefined
        ? `${formatHeading(readyDeps[0].exitHeadingDeg)}°`
        : '-';
    mcpDepCount.textContent = String(readyDeps.length);
    mcpDepNext.textContent = `${readyDeps[0].callsign} · RWY ${depRwy.name} → ${depDest}`;
  }

  const ac = engine.getAircraftById(engine.selectedAircraftId);
  if (ac && engine.isControllable(ac) && (!stagedOrder || stagedOrder.aircraftId !== ac.id)) {
    initStagedForAircraft(ac);
  }

  if (!ac || engine.isGroundStatus(ac.status)) {
    mcpAircraftBox.className = 'mcp-aircraft-box';
    if (ac && engine.isGroundStatus(ac.status)) {
      mcpCallsign.textContent = ac.callsign;
      mcpStatusTag.className = 'mcp-status-tag grey';
      mcpStatusTag.textContent = ac.status === 'AT_STAND' ? 'STAND' : 'TIERRA';
      mcpSubline.textContent =
        ac.ground?.waitingReason ??
        (ac.status === 'AT_STAND'
          ? `Embarcando (${Math.ceil(ac.ground?.turnaroundRemainingSec ?? 0)}s)`
          : 'Rodaje automático por taxiways');
    } else {
      mcpCallsign.textContent = 'SIN SELECCIÓN';
      mcpStatusTag.className = 'mcp-status-tag';
      mcpStatusTag.textContent = engine.hasTech('radar_primary') ? 'TMA 38NM' : 'RADAR 14NM';
      mcpSubline.textContent = 'Clic en un vuelo azul o magenta';
    }
    mcpLiveHdg.textContent = '---';
    mcpLiveAlt.textContent = '----';
    mcpLiveSpd.textContent = '---';
    mcpPendingPill.classList.add('hidden');
    mcpControls.classList.add('disabled');
    mcpRwyRow.classList.add('hidden');
    mcpAppHint.classList.add('hidden');
    mcpEmerGrid.classList.add('hidden');
    lcdAlt.textContent = '----';
    lcdSpd.textContent = '---';
    lcdHdg.textContent = '---';
    lcdAlt.className = 'mcp-lcd';
    lcdSpd.className = 'mcp-lcd';
    lcdHdg.className = 'mcp-lcd';
    btnMcpIls.className = 'mcp-mode-btn';
    btnMcpIls.textContent = engine.hasIls() ? 'ILS' : 'VIS';
    btnMcpDct.className = 'mcp-mode-btn';
    btnMcpDct.textContent = 'DCT';
    btnMcpHold.className = 'mcp-mode-btn';
    btnMcpHold.textContent = engine.hasTech('holding_patterns') ? 'HOLD' : '🔒 HOLD';
    btnMcpRte.className = 'mcp-mode-btn';
    btnMcpRte.textContent = engine.hasTech('star_routes') || engine.hasTech('sid_routes') ? 'RTE' : '🔒 RTE';
    mcpAppHint.classList.add('hidden');
    btnMcpOk.className = 'mcp-confirm-btn ok';
    return;
  }

  const rwy = engine.getRunwayById(stagedOrder?.assignedRunwayId ?? ac.assignedRunwayId);
  const inLive = engine.isAircraftInLiveRadar(ac);
  mcpCallsign.textContent = ac.callsign;
  mcpLiveHdg.textContent = `${formatHeading(inLive ? ac.heading : ac.lastReportHeading)}°`;
  mcpLiveAlt.textContent = `${Math.round(inLive ? ac.altitude : ac.lastReportAlt)}ft`;
  mcpLiveSpd.textContent =
    inLive && (engine.hasSsr() || Math.hypot(ac.pos.x, ac.pos.y) <= 14) ? `${Math.round(ac.speed)}kt` : '---';

  if (ac.status === 'PRE_ENTRY') {
    const distToBorder = Math.max(0, Math.hypot(ac.pos.x, ac.pos.y) - engine.map.airspaceRadiusNm);
    const etaSec = Math.round((distToBorder / Math.max(120, ac.speed)) * 3600);
    mcpAircraftBox.className = 'mcp-aircraft-box pre-entry';
    mcpStatusTag.className = 'mcp-status-tag grey';
    mcpStatusTag.textContent = 'FUERA';
    mcpSubline.textContent = `${ac.aircraftType} · Entrando vía ${ac.entryFixId ?? 'TMA'} (~${etaSec}s)`;
    mcpPendingPill.classList.add('hidden');
    mcpControls.classList.add('disabled');
    mcpRwyRow.classList.add('hidden');
    mcpAppHint.classList.add('hidden');
    mcpEmerGrid.classList.add('hidden');
    lcdAlt.textContent = String(Math.round(ac.altitude / 100) * 100);
    lcdSpd.textContent = String(Math.round(ac.speed));
    lcdHdg.textContent = formatHeading(ac.heading);
    btnMcpOk.className = 'mcp-confirm-btn ok';
    return;
  }

  mcpControls.classList.remove('disabled');
  mcpAircraftBox.className = `mcp-aircraft-box ${
    ac.status === 'DIVERTING_EXT'
      ? 'active-div'
      : ac.status === 'HOLDING'
        ? 'active-hold'
        : ac.operation === 'ARR'
          ? 'active-arr'
          : 'active-dep'
  }`;

  const isIlsEst = ac.status === 'ILS_LOC' || ac.status === 'ILS_FINAL';
  mcpStatusTag.className = `mcp-status-tag ${
    ac.status === 'DIVERTING_EXT' ? 'div' : ac.status === 'HOLDING' ? 'hold' : isIlsEst ? 'ils' : ac.operation === 'ARR' ? 'arr' : 'dep'
  }`;
  const depTargetTxt = ac.exitFixId
    ? `vía ${ac.exitFixId}`
    : ac.exitHeadingDeg !== undefined
      ? `rumbo ${formatHeading(ac.exitHeadingDeg)}°`
      : '-';

  mcpStatusTag.textContent =
    ac.status === 'DIVERTING_EXT'
      ? 'DIV EXT'
      : ac.status === 'HOLDING'
        ? 'HOLD'
        : ac.status === 'ILS_FINAL'
          ? `${engine.hasIls() ? 'GS' : 'VIS'} ${rwy.name}`
          : ac.status === 'ILS_LOC'
            ? `${engine.hasIls() ? 'LOC' : 'VIS'} ${rwy.name}`
            : ac.clearedIls
              ? `${engine.hasIls() ? 'ILS' : 'VIS'} ${rwy.name}`
              : ac.operation === 'ARR'
                ? engine.getRunwayShortLabel(rwy)
                : `DEP ${ac.exitFixId ?? (ac.exitHeadingDeg !== undefined ? `${formatHeading(ac.exitHeadingDeg)}°` : '')}`;

  mcpSubline.textContent =
    ac.operation === 'ARR'
      ? `${ac.aircraftType} · ${ac.category}${!inLive ? ' · REPORTE RADIO' : ` · ${engine.getRunwayShortLabel(rwy)}`}`
      : `${ac.aircraftType} · ${ac.category} · Salida ${depTargetTxt}`;

  mcpPendingPill.classList.toggle('hidden', ac.pendingOrders.length === 0);

  const activeRunways = engine.getActiveRunways();
  if (ac.operation === 'ARR' && activeRunways.length > 1 && stagedOrder) {
    mcpRwyRow.classList.remove('hidden');
    const rwySig = activeRunways
      .map((rw) => {
        const ap = engine.getAirportForRunway(rw.id);
        const wx = engine.getAirportWeatherStatus(ap);
        return `${rw.id}:${rw.name}:${stagedOrder?.assignedRunwayId === rw.id ? '1' : '0'}:${wx.canLand ? '1' : '0'}`;
      })
      .join('|');
    if (rwySig !== lastMcpRwySig) {
      lastMcpRwySig = rwySig;
      mcpRwyRow.innerHTML = '';
      for (const rw of activeRunways) {
        const ap = engine.getAirportForRunway(rw.id);
        const wx = engine.getAirportWeatherStatus(ap);
        const b = document.createElement('button');
        b.type = 'button';
        b.className = [
          'rwy-pill-btn',
          stagedOrder.assignedRunwayId === rw.id ? 'active' : '',
          ap.isSecondary ? 'sec' : '',
          !wx.canLand ? 'wx-closed' : '',
        ].filter(Boolean).join(' ');
        b.textContent = ap.isSecondary ? `${ap.icao} ${rw.name}` : rw.name;
        b.addEventListener('click', () => {
          if (!stagedOrder) return;
          stagedOrder.assignedRunwayId = rw.id;
          stagedOrder.dirtyRunway = true;
          lastMcpRwySig = '';
          updateMcpPanel();
        });
        mcpRwyRow.appendChild(b);
      }
    }
  } else {
    mcpRwyRow.classList.add('hidden');
    lastMcpRwySig = '';
  }

  if (stagedOrder) {
    if (!stagedOrder.dirtyAltitude) stagedOrder.altitude = Math.round(ac.commandedAltitude / 100) * 100;
    if (!stagedOrder.dirtySpeed) stagedOrder.speed = Math.round(ac.commandedSpeed / 5) * 5;
    if (!stagedOrder.dirtyHeading && !stagedOrder.dirtyDirect && !stagedOrder.dirtyHold && !stagedOrder.dirtyRoute) {
      stagedOrder.heading = Math.round(normalizeHeading(ac.commandedHeading));
      stagedOrder.directFixId = ac.commandedDirectFixId;
    }
    if (!stagedOrder.dirtyIls) stagedOrder.clearedIls = ac.commandedIls;

    lcdAlt.textContent = String(stagedOrder.altitude);
    lcdAlt.className = `mcp-lcd ${stagedOrder.dirtyAltitude ? 'staged' : ''}`;
    lcdSpd.textContent = String(stagedOrder.speed);
    lcdSpd.className = `mcp-lcd ${stagedOrder.dirtySpeed ? 'staged' : ''}`;

    if (stagedOrder.routeId) {
      const rte = engine.getRouteById(stagedOrder.routeId);
      lcdHdg.textContent = rte ? rte.name : 'RTE';
      lcdHdg.className = `mcp-lcd dct-text ${stagedOrder.dirtyRoute ? 'staged' : ''}`;
      mcpHdgUnit.textContent = rte ? `${rte.kind} AUTOMÁTICA` : 'RUTA';
    } else if (stagedOrder.holdRequested) {
      lcdHdg.textContent = stagedOrder.holdFixId ? `H ${stagedOrder.holdFixId}` : 'HOLD';
      lcdHdg.className = `mcp-lcd dct-text ${stagedOrder.dirtyHold ? 'staged' : ''}`;
      mcpHdgUnit.textContent = 'ESPERA ESTÁNDAR';
    } else if (stagedOrder.directFixId) {
      lcdHdg.textContent = stagedOrder.directFixId;
      lcdHdg.className = `mcp-lcd dct-text ${stagedOrder.dirtyDirect ? 'staged' : ''}`;
      mcpHdgUnit.textContent = `DCT (${formatHeading(stagedOrder.heading)}°)`;
    } else {
      lcdHdg.textContent = formatHeading(stagedOrder.heading);
      lcdHdg.className = `mcp-lcd ${stagedOrder.dirtyHeading ? 'staged' : ''}`;
      mcpHdgUnit.textContent = 'DEG (rueda / ±5°)';
    }

    btnMcpIls.disabled = ac.operation !== 'ARR';
    const appModeTag = engine.hasIls() ? 'ILS' : 'VIS';
    btnMcpIls.textContent = ac.operation === 'ARR' ? `${appModeTag} ${rwy.name}` : appModeTag;
    btnMcpIls.className = `mcp-mode-btn ${stagedOrder.clearedIls ? 'active-green' : ''}`;

    // Show live approach capture guidance when ARR has ILS/VIS active or staged (not yet established)
    if (ac.operation === 'ARR' && (stagedOrder.clearedIls || ac.clearedIls) && !isIlsEst) {
      const hint = engine.getApproachHint(ac, stagedOrder.assignedRunwayId);
      mcpAppHint.textContent = hint.text;
      mcpAppHint.className = `mcp-app-hint ${hint.ready ? 'ready' : ''}`;
    } else {
      mcpAppHint.classList.add('hidden');
    }

    btnMcpDct.className = `mcp-mode-btn ${
      renderer.toolMode === 'dct_pick' ? 'active-yellow' : stagedOrder.directFixId && !stagedOrder.holdRequested ? 'active-green' : ''
    }`;
    btnMcpDct.textContent =
      renderer.toolMode === 'dct_pick'
        ? 'ELEGIR...'
        : stagedOrder.directFixId && !stagedOrder.holdRequested
          ? `DCT ${stagedOrder.directFixId}`
          : 'DCT';

    const hasHoldTech = engine.hasTech('holding_patterns');
    btnMcpHold.className = `mcp-mode-btn ${
      !hasHoldTech ? 'locked-tech' : renderer.toolMode === 'hold_pick' ? 'active-yellow' : stagedOrder.holdRequested ? 'active-purple' : ''
    }`;
    btnMcpHold.textContent = !hasHoldTech ? '🔒 HOLD' : renderer.toolMode === 'hold_pick' ? 'OK / FIX' : stagedOrder.holdRequested ? 'HOLD ON' : 'HOLD';

    const hasRteTech = engine.hasTech(ac.operation === 'ARR' ? 'star_routes' : 'sid_routes');
    const stagedRte = engine.getRouteById(stagedOrder.routeId);
    btnMcpRte.className = `mcp-mode-btn ${!hasRteTech ? 'locked-tech' : stagedRte ? 'active-green' : ''}`;
    btnMcpRte.textContent = !hasRteTech ? `🔒 ${ac.operation === 'ARR' ? 'STAR' : 'SID'}` : stagedRte ? stagedRte.name : ac.operation === 'ARR' ? 'STAR' : 'SID';

    mcpEmerGrid.classList.toggle('hidden', ac.operation !== 'ARR');
    btnMcpOk.className = `mcp-confirm-btn ok ${hasStagedChanges() ? 'has-changes' : ''}`;
  }
}

function updateFlightStrips(): void {
  const readyDeps = engine.aircraft.filter((a) => a.status === 'READY_DEP');
  const visibleAirborne = engine.aircraft.filter(
    (a) => !engine.isGroundStatus(a.status) && !(a.status === 'PRE_ENTRY' && !engine.hasSsr())
  );

  const activeInside = visibleAirborne.filter((a) => a.status !== 'PRE_ENTRY').length;
  const preCount = visibleAirborne.length - activeInside;
  trafficCountEl.textContent = preCount > 0 ? `${activeInside} (+${preCount})` : String(activeInside);

  const sorted = [...visibleAirborne].sort((a, b) => {
    const score = (x: Aircraft): number => {
      if (x.conflict || x.terrainWarning || x.stormWarning) return 0;
      if (x.priority) return 1;
      if (x.status === 'ILS_FINAL' || x.status === 'ILS_LOC') return 2;
      if (x.status === 'HOLDING') return 3;
      if (x.status === 'DIVERTING_EXT') return 4;
      if (x.operation === 'ARR' && x.status !== 'PRE_ENTRY') return 5;
      if (x.operation === 'DEP') return 6;
      return 7;
    };
    return score(a) - score(b) || a.callsign.localeCompare(b.callsign);
  });

  // Zero-churn dirty check so clicking/double-clicking strips never drops events!
  const stripsSig =
    readyDeps.map((d) => `${d.id}:${d.assignedRunwayId}`).join(',') +
    '|' +
    engine.selectedAircraftId +
    '|' +
    sorted
      .map((ac) => {
        const inLive = engine.isAircraftInLiveRadar(ac);
        const h = Math.round((inLive ? ac.heading : ac.lastReportHeading) / 5);
        const a = Math.round((inLive ? ac.altitude : ac.lastReportAlt) / 100);
        const s = Math.round(ac.speed / 5);
        return `${ac.id}:${ac.status}:${ac.priority ?? ''}:${ac.conflict ? 1 : 0}${ac.stormWarning ? 1 : 0}${ac.terrainWarning ? 1 : 0}:${h}:${a}:${Math.round(ac.commandedAltitude / 100)}:${s}:${ac.clearedIls ? 1 : 0}`;
      })
      .join(';');

  if (stripsSig === lastStripsSig) return;
  lastStripsSig = stripsSig;

  depQueueEl.classList.toggle('hidden', readyDeps.length === 0);
  depReadyCountEl.textContent = String(readyDeps.length);
  depReadyListEl.innerHTML = '';
  for (const dep of readyDeps) {
    const depRwy = engine.getRunwayById(dep.assignedRunwayId);
    const depDest = dep.exitFixId
      ? `vía ${dep.exitFixId}`
      : dep.exitHeadingDeg !== undefined
        ? `rumbo ${formatHeading(dep.exitHeadingDeg)}°`
        : '-';
    const card = document.createElement('div');
    card.className = 'dep-ready-card';
    card.innerHTML = `
      <div class="dep-ready-info">
        <span class="dep-ready-call">${escapeHtml(dep.callsign)}</span>
        <span class="dep-ready-sub">RWY ${escapeHtml(depRwy.name)} · ${escapeHtml(depDest)}</span>
      </div>
      <button class="btn-takeoff" type="button">DESPEGAR</button>
    `;
    card.querySelector('.btn-takeoff')?.addEventListener('click', () => {
      const res = engine.clearForTakeoff(dep.id);
      if (!res.ok) engine.addRadio('WARN', res.message);
      initStagedForAircraft(engine.getAircraftById(engine.selectedAircraftId));
      syncUiImmediate();
    });
    depReadyListEl.appendChild(card);
  }

  flightStripsEl.innerHTML = '';
  for (const ac of sorted) {
    const item = document.createElement('div');
    const isPre = ac.status === 'PRE_ENTRY';
    const isHold = ac.status === 'HOLDING';
    const isDiv = ac.status === 'DIVERTING_EXT';
    const isIls = ac.status === 'ILS_LOC' || ac.status === 'ILS_FINAL' || ac.clearedIls;
    const isAlert = ac.conflict || ac.terrainWarning || ac.stormWarning;
    const isPrio = Boolean(ac.priority);
    const isSel = ac.id === engine.selectedAircraftId;
    const inLive = engine.isAircraftInLiveRadar(ac);

    item.className = [
      'strip-item',
      isPre ? 'pre' : isDiv ? 'div' : isHold ? 'hold' : ac.operation === 'DEP' ? 'dep' : 'arr',
      isIls ? 'ils' : '',
      isAlert ? 'alert' : '',
      isPrio ? 'priority' : '',
      isSel ? 'selected' : '',
    ].filter(Boolean).join(' ');

    const rte = engine.getRouteById(ac.activeRouteId);
    const depTag = ac.exitFixId
      ? `→${ac.exitFixId}`
      : ac.exitHeadingDeg !== undefined
        ? `→${formatHeading(ac.exitHeadingDeg)}°`
        : 'DEP';
    const prioBadge =
      ac.priority === 'MEDEVAC' ? '🚑 MED' : ac.priority === 'LOW_FUEL' ? '⛽ FUEL' : ac.priority === 'VIP' ? '👑 VIP' : '';
    const badge = isPre
      ? `GRIS · ${ac.entryFixId ?? 'EXT'}`
      : isAlert
        ? ac.conflict ? 'STCA' : ac.stormWarning ? 'CB!' : 'MSA!'
        : prioBadge || (isDiv ? 'DIV EXT' : isHold ? 'HOLD' : rte ? rte.name : ac.status === 'ILS_FINAL' ? (engine.hasIls() ? 'ILS GS' : 'VIS') : ac.status === 'ILS_LOC' ? (engine.hasIls() ? 'ILS LOC' : 'VIS') : ac.clearedIls ? 'APP' : !inLive ? 'RADIO' : ac.operation === 'DEP' ? depTag : 'ARR');

    item.innerHTML = `
      <div class="strip-top">
        <span class="strip-call">${escapeHtml(ac.callsign)} <span style="opacity:.55;font-weight:500">${escapeHtml(ac.aircraftType)}</span></span>
        <span class="strip-badge">${escapeHtml(badge)}</span>
      </div>
      <div class="strip-bottom">
        <span>H ${formatHeading(inLive ? ac.heading : ac.lastReportHeading)}°</span>
        <span>${formatAltitudeShort(inLive ? ac.altitude : ac.lastReportAlt)} → ${formatAltitudeShort(ac.commandedAltitude)}</span>
        <span>${inLive ? `${Math.round(ac.speed)}kt` : 'RPT'}</span>
      </div>
    `;

    item.addEventListener('click', () => {
      engine.selectAircraft(ac.id);
      initStagedForAircraft(ac);
      syncUiImmediate();
    });
    item.addEventListener('dblclick', () => {
      engine.selectAircraft(ac.id);
      initStagedForAircraft(ac);
      renderer.centerOnWorld(engine.getDisplayPosition(ac));
      syncUiImmediate();
    });
    flightStripsEl.appendChild(item);
  }
}

// ================= MAIN ANIMATION LOOP =================
let lastFrameMs = performance.now();

function frame(nowMs: number): void {
  const dtSec = Math.min(0.1, (nowMs - lastFrameMs) / 1000);
  lastFrameMs = nowMs;

  if (gameStarted) {
    engine.step(dtSec);
    if (engine.simTimeSec - lastAutoSaveSimSec >= 30) {
      lastAutoSaveSimSec = engine.simTimeSec;
      performSave(false);
    }
  }
  renderer.render(nowMs);

  if (nowMs - lastUiSyncMs >= 180) {
    lastUiSyncMs = nowMs;
    if (gameStarted) syncUiImmediate();
  }
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
