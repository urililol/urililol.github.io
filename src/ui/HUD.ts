import { SHIP_CATALOG } from '../game/ShipLayout';
import { SHOP_CATALOG, ZONE_CATALOG, ZONE_ORDER } from '../game/ZoneCatalog';
import {
  GameSettings,
  GraphicsQuality,
  HatId,
  InteractTarget,
  MustacheId,
  ShipId,
  SimEvent,
  SimSnapshot,
  ToolId,
  UpgradeId,
} from '../game/types';
import { HAT_OPTIONS, MUSTACHE_OPTIONS, PeerProfile, RAINCOAT_COLORS } from '../net/NetTypes';

interface HUDCallbacks {
  onSelectShip: (shipId: ShipId) => void;
  onToggleMonkey: (enabled: boolean) => void;
  onBuyUpgrade: (id: UpgradeId) => void;
  onLaunchNextLeg: () => void;
  onStartSolo: () => void;
  onCreateRoom: (name: string, color: string, hat: HatId, mustache: MustacheId) => void;
  onJoinRoom: (code: string, name: string, color: string, hat: HatId, mustache: MustacheId) => void;
  onStartCoopMatch: () => void;
  onLeaveRoom: () => void;
  onCopyLink: () => void;
  onToggleMic: () => void;
  onResume: () => void;
  onRestart: () => void;
  onVolumeChange: (v: number) => void;
  onSensChange: (v: number) => void;
  onSettingsChange: (partial: Partial<GameSettings>) => void;
}

interface ToastEntry {
  el: HTMLDivElement;
  expiresAt: number;
}

const WEATHER_LABELS = {
  sunny: '☀️ Sol',
  choppy: '⛅ Mar Picada',
  storm: '⛈️ Tormenta',
};

const TOOL_DEFS: { id: ToolId; key: string; icon: string; name: string }[] = [
  { id: 'hammer', key: '1', icon: '🔨', name: 'Martillo' },
  { id: 'crowbar', key: '2', icon: '🪝', name: 'Palanca' },
  { id: 'tar', key: '3', icon: '🫟', name: 'Brea' },
  { id: 'bucket', key: '4', icon: '🪣', name: 'Cubo' },
];

export class HUD {
  private root: HTMLElement;
  private cb: HUDCallbacks;
  private lastPhase = '';
  private lastPortKey = '';
  private toasts: ToastEntry[] = [];
  private captions: ToastEntry[] = [];
  private selectedColor = '#f7b731';
  private selectedHat: HatId = 'cap';
  private selectedMustache: MustacheId = 'none';
  private settingsOpenFromTitle = false;
  private selectedShip: ShipId = 'mercante';
  private monkeyEnabled = true;
  private inLobby = false;
  private isHost = false;
  private roomCode = '';
  private micEnabled = false;
  private micMuted = false;

  // Screen overlays
  private ovUnderwater!: HTMLDivElement;
  private ovHit!: HTMLDivElement;
  private ovSplash!: HTMLDivElement;
  private ovDrown!: HTMLDivElement;
  private ovSpyglass!: HTMLDivElement;
  private lookoutGuide!: HTMLDivElement;

  // Views
  private titleView!: HTMLDivElement;
  private lobbyView!: HTMLDivElement;
  private playView!: HTMLDivElement;
  private portView!: HTMLDivElement;
  private pauseView!: HTMLDivElement;
  private endView!: HTMLDivElement;

  // Port / Shop refs
  private portSubtitle!: HTMLDivElement;
  private portGoldVal!: HTMLSpanElement;
  private shopGrid!: HTMLDivElement;
  private portNextBtn!: HTMLButtonElement;
  private portWaitText!: HTMLDivElement;
  private monkeyToggleBtn!: HTMLButtonElement;

  // Title & Lobby refs
  private nameInput!: HTMLInputElement;
  private codeInput!: HTMLInputElement;
  private joinBtn!: HTMLButtonElement;
  private lobbyCodeVal!: HTMLSpanElement;
  private crewList!: HTMLDivElement;
  private lobbyStartBtn!: HTMLButtonElement;
  private lobbyWaitText!: HTMLDivElement;
  private lobbyMicBtn!: HTMLButtonElement;
  private coopHudBar!: HTMLDivElement;
  private coopRoomBtn!: HTMLButtonElement;
  private coopMicBtn!: HTMLButtonElement;

  // Play HUD refs
  private voyageFill!: HTMLDivElement;
  private voyageShip!: HTMLDivElement;
  private voyageDist!: HTMLSpanElement;
  private voyageWeather!: HTMLSpanElement;
  private voyageZone!: HTMLSpanElement;
  private goldVal!: HTMLSpanElement;
  private buoyFill!: HTMLDivElement;
  private buoyVal!: HTMLSpanElement;
  private bowFill!: HTMLDivElement;
  private bowVal!: HTMLSpanElement;
  private sternFill!: HTMLDivElement;
  private sternVal!: HTMLSpanElement;
  private cargoVal!: HTMLSpanElement;
  private sailChip!: HTMLDivElement;
  private windArrow!: HTMLElement;
  private windEffVal!: HTMLSpanElement;
  private bulkheadChip!: HTMLDivElement;
  private ropeChip!: HTMLDivElement;
  private pumpChip!: HTMLDivElement;
  private cauldronChip!: HTMLDivElement;
  private hatchChip!: HTMLDivElement;
  private boilerChip!: HTMLDivElement;
  private pressureChip!: HTMLDivElement;
  private chaosChip!: HTMLDivElement;
  private monkeyChip!: HTMLDivElement;
  private lampChip!: HTMLDivElement;
  private oxygenWrap!: HTMLDivElement;
  private oxygenFill!: HTMLDivElement;
  private crosshair!: HTMLDivElement;
  private promptBox!: HTMLDivElement;
  private promptTitle!: HTMLDivElement;
  private promptHint!: HTMLDivElement;
  private carryBanner!: HTMLDivElement;
  private clickResume!: HTMLDivElement;
  private toastContainer!: HTMLDivElement;
  private soundCaptionsEl!: HTMLDivElement;
  private toolEls = new Map<ToolId, HTMLDivElement>();
  private tarBadge!: HTMLSpanElement;
  private bucketBadge!: HTMLSpanElement;

  // Settings refs
  private optVol!: HTMLInputElement;
  private optSens!: HTMLInputElement;
  private optQuality!: HTMLSelectElement;
  private optColorblind!: HTMLInputElement;
  private optCaptions!: HTMLInputElement;

  // End modal refs
  private endTitle!: HTMLHeadingElement;
  private endRank!: HTMLDivElement;
  private endGrid!: HTMLDivElement;
  private restartEndBtn!: HTMLButtonElement;

  constructor(root: HTMLElement, cb: HUDCallbacks) {
    this.root = root;
    this.cb = cb;

    const savedName = localStorage.getItem('sunkenship_name') || '';
    const savedColor = localStorage.getItem('sunkenship_color') || RAINCOAT_COLORS[0].hex;
    this.selectedColor = savedColor;
    this.selectedHat = (localStorage.getItem('sunkenship_hat') as HatId) || 'cap';
    this.selectedMustache = (localStorage.getItem('sunkenship_mustache') as MustacheId) || 'none';

    this.buildDOM(savedName);
  }

  private buildDOM(savedName: string): void {
    const urlCode = new URLSearchParams(window.location.search).get('sala')?.toUpperCase() || '';
    const swatches = RAINCOAT_COLORS.map(
      (c) =>
        `<button class="color-swatch ${c.hex === this.selectedColor ? 'selected' : ''}" data-color="${c.hex}" title="${c.label}" style="background:${c.hex}"></button>`,
    ).join('');

    const hatBtns = HAT_OPTIONS.map(
      (h) =>
        `<button class="cosmetic-btn ${h.id === this.selectedHat ? 'selected' : ''}" data-hat="${h.id}" title="Sombrero: ${h.label}">${h.icon}</button>`,
    ).join('');

    const mustacheBtns = MUSTACHE_OPTIONS.map(
      (m) =>
        `<button class="cosmetic-btn ${m.id === this.selectedMustache ? 'selected' : ''}" data-mustache="${m.id}" title="Bigote: ${m.label}">${m.icon}</button>`,
    ).join('');

    const shipCardsHtml = (['chalupa', 'mercante', 'vapor'] as ShipId[])
      .map((id) => {
        const d = SHIP_CATALOG[id];
        return `<button class="ship-card ${id === this.selectedShip ? 'selected' : ''}" data-ship="${id}">
          <span class="ship-icon">${d.icon}</span>
          <strong>${d.name}</strong>
          <small>${d.tagline}</small>
        </button>`;
      })
      .join('');

    this.root.innerHTML = `
      <div class="screen-overlay overlay-underwater" id="ov-under"></div>
      <div class="screen-overlay overlay-hit" id="ov-hit"></div>
      <div class="screen-overlay overlay-splash" id="ov-splash"></div>
      <div class="screen-overlay overlay-drown" id="ov-drown"></div>
      <div class="screen-overlay overlay-spyglass" id="ov-spyglass"></div>
      <div class="lookout-guide hidden" id="lookout-guide"></div>

      <!-- Title Screen -->
      <div class="title-screen" id="view-title">
        <button class="title-settings-btn" id="btn-title-settings" title="Ajustes y Accesibilidad">⚙️ Ajustes</button>
        <div class="title-header">
          <div class="title-badge">⛵ v0.5 · ¡Edición Completa!</div>
          <h1 class="title-logo">SUNKENSHIP</h1>
          <p class="title-subtitle">¡Cosméticos, físicas cómicas, 4 zonas y co-op con voz 3D!</p>
        </div>

        <div class="title-actions">
          <div class="ship-selector" id="title-ship-selector">${shipCardsHtml}</div>

          <div class="profile-card">
            <input class="name-input" id="input-name" type="text" maxlength="14" placeholder="Tu apodo" value="${savedName}" />
            <div class="color-swatches" id="color-swatches">${swatches}</div>
            <button class="monkey-toggle-btn active" id="btn-monkey-toggle">🐒 Coco IA: SÍ</button>
            <div class="cosmetics-row">
              <div class="cosmetic-group"><span class="cosmetic-lbl">Gorro</span>${hatBtns}</div>
              <div class="cosmetic-group"><span class="cosmetic-lbl">Vello</span>${mustacheBtns}</div>
            </div>
          </div>

          <button class="btn-primary" id="btn-start-solo">⛵ ¡ZARPAR SOLO!</button>

          <div class="coop-row">
            <button class="btn-coop" id="btn-create-room">🤝 Crear Sala Co-op</button>
            <div class="join-group">
              <input class="code-input" id="input-code" type="text" maxlength="6" placeholder="CÓDIGO" value="${urlCode}" />
              <button class="btn-join ${urlCode ? 'highlight' : ''}" id="btn-join-room">${urlCode ? `Unirse (${urlCode})` : 'Unirse'}</button>
            </div>
          </div>
        </div>

        <div class="title-controls">
          <div class="ctrl-chip"><kbd>WASD</kbd> Mover</div>
          <div class="ctrl-chip"><kbd>1-4</kbd> Herramientas</div>
          <div class="ctrl-chip"><kbd>X</kbd> Emote</div>
          <div class="ctrl-chip"><kbd>V</kbd> Empujar</div>
          <div class="ctrl-chip"><kbd>H</kbd> Bocina</div>
          <div class="ctrl-chip"><kbd>B</kbd> Prismáticos</div>
          <div class="ctrl-chip"><kbd>T</kbd> Coco</div>
          <div class="ctrl-chip"><kbd>L</kbd> Linterna</div>
        </div>
      </div>

      <!-- Co-op Lobby -->
      <div class="modal-backdrop hidden" id="view-lobby">
        <div class="lobby-card">
          <h2 class="modal-title">⚓ Sala de Tripulación</h2>
          <div class="lobby-code-box">
            <div>
              <div style="font-size:11px;font-weight:800;opacity:0.75;text-transform:uppercase;">Código de sala</div>
              <span class="lobby-code-val" id="lobby-code-val">----</span>
            </div>
            <button class="btn-join" id="btn-copy-link">📋 Copiar Link</button>
          </div>

          <div class="ship-selector compact" id="lobby-ship-selector">${shipCardsHtml}</div>

          <div class="crew-list" id="crew-list"></div>

          <div class="lobby-mic-row">
            <button class="btn-secondary" id="btn-lobby-mic">🎙️ Activar Voz de Proximidad</button>
          </div>

          <button class="btn-primary" id="btn-lobby-start" style="width:100%;">⛵ ¡ZARPAR CON LA TRIPULACIÓN!</button>
          <div class="waiting-text hidden" id="lobby-wait-text">Esperando a que el Capitán zarpe...</div>

          <div class="modal-buttons">
            <button class="btn-secondary" id="btn-lobby-leave">Salir de la sala</button>
          </div>
        </div>
      </div>

      <!-- Gameplay HUD -->
      <div class="hud-gameplay hidden" id="view-play">
        <div class="voyage-bar-wrap">
          <div class="voyage-meta">
            <span id="voyage-zone">Tramo 1/4 · 🌴 Costa Tranquila</span>
            <span id="voyage-weather">☀️ Sol</span>
            <span id="voyage-dist">0 / 850 m</span>
          </div>
          <div class="voyage-track">
            <div class="voyage-fill" id="voyage-fill"></div>
            <div class="voyage-ship" id="voyage-ship">⛵</div>
          </div>
        </div>

        <div class="status-panel">
          <div class="meter-row">
            <div class="meter-label"><span>🛟 Flotabilidad</span><span id="buoy-val">100%</span></div>
            <div class="meter-bar"><div class="meter-fill" id="buoy-fill" style="width:100%;background:#38b86d"></div></div>
          </div>
          <div class="meter-row">
            <div class="meter-label"><span>Agua Proa</span><span id="bow-val">0%</span></div>
            <div class="meter-bar"><div class="meter-fill" id="bow-fill" style="width:0%;background:#1ec8c8"></div></div>
          </div>
          <div class="meter-row">
            <div class="meter-label"><span>Agua Popa</span><span id="stern-val">0%</span></div>
            <div class="meter-bar"><div class="meter-fill" id="stern-fill" style="width:0%;background:#1ec8c8"></div></div>
          </div>
          <div class="stat-row">
            <span>💰 Carga</span>
            <span id="cargo-val">$1250</span>
          </div>
          <div class="stat-row">
            <span>🪙 Oro</span>
            <span id="gold-val">$0</span>
          </div>
        </div>

        <div class="right-panel">
          <div class="chip-status" id="chip-sail">⛵ Vela: 100%</div>
          <div class="chip-status" id="chip-wind">💨 Viento <em class="wind-arrow" id="wind-arrow">⬆</em> <span id="wind-eff">72%</span></div>
          <div class="chip-status" id="chip-bulkhead">🚪 Mamparo: ABIERTA</div>
          <div class="chip-status good hidden" id="chip-rope">🪢 Piloto Auto: 12s</div>
          <div class="chip-status warn hidden" id="chip-pump">🌿 ¡Bomba atascada!</div>
          <div class="chip-status warn hidden" id="chip-cauldron">🔥 ¡Caldero frío!</div>
          <div class="chip-status warn hidden" id="chip-hatch">🌧️ ¡Trampilla abierta!</div>
          <div class="chip-status hidden" id="chip-boiler">🔥 Caldera: 72%</div>
          <div class="chip-status hidden" id="chip-pressure">💨 Presión: 25%</div>
          <div class="chip-status hidden" id="chip-monkey">🐒 Coco: Listo [T]</div>
          <div class="chip-status hidden" id="chip-lamp">🔦 Linterna [L]</div>
          <div class="chip-status warn hidden" id="chip-chaos">⚠️ ¡Caos!</div>
        </div>

        <div class="toast-container" id="toast-container"></div>

        <div class="crosshair" id="crosshair"></div>
        <div class="prompt-box hidden" id="prompt-box">
          <div class="prompt-title" id="prompt-title"></div>
          <div class="prompt-hint" id="prompt-hint"></div>
        </div>

        <div class="click-resume hidden" id="click-resume">Haz click en la pantalla para controlar la cámara</div>
        <div class="carry-banner hidden" id="carry-banner"></div>
        <div class="oxygen-bar-wrap hidden" id="oxygen-wrap">
          <span>🫧 O₂</span>
          <div class="oxygen-track"><div class="oxygen-fill" id="oxygen-fill"></div></div>
        </div>

        <div class="coop-hud-bar hidden" id="coop-hud-bar">
          <button class="coop-chip" id="coop-room-btn">📋 ----</button>
          <button class="coop-chip" id="coop-mic-btn">[M] 🎙️ Voz</button>
        </div>

        <div class="sound-captions" id="sound-captions"></div>

        <div class="toolbelt" id="toolbelt"></div>
      </div>

      <!-- Port / Shop Intermediate Modal -->
      <div class="modal-backdrop hidden" id="view-port">
        <div class="port-card">
          <h2 class="modal-title" style="margin-bottom:4px;">⚓ Puerto Intermedio</h2>
          <div class="port-subtitle" id="port-subtitle">Siguiente: 🪨 Arrecifes Rojos</div>
          <div class="port-gold-pill">🪙 Oro disponible: <strong id="port-gold-val">$0</strong></div>
          <div class="shop-grid" id="shop-grid"></div>
          <div class="modal-buttons">
            <button class="btn-primary" id="btn-port-next">⛵ ¡ZARPAR AL SIGUIENTE TRAMO!</button>
            <div class="waiting-text hidden" id="port-wait-text">Esperando a que el Capitán zarpe...</div>
          </div>
        </div>
      </div>

      <!-- Pause & Settings Modal -->
      <div class="modal-backdrop hidden" id="view-pause">
        <div class="modal-card">
          <h2 class="modal-title">⚙️ Ajustes</h2>
          <div class="setting-row">
            <label for="opt-vol">Volumen</label>
            <input id="opt-vol" type="range" min="0" max="1" step="0.05" value="0.7" />
          </div>
          <div class="setting-row">
            <label for="opt-sens">Sensibilidad ratón</label>
            <input id="opt-sens" type="range" min="0.001" max="0.005" step="0.0002" value="0.0022" />
          </div>
          <div class="setting-row">
            <label for="opt-quality">Calidad gráfica</label>
            <select id="opt-quality" class="setting-select">
              <option value="high">Alta</option>
              <option value="medium">Media</option>
              <option value="low">Baja (Rápida)</option>
            </select>
          </div>
          <div class="setting-row">
            <label for="opt-cb">Modo Daltonismo (alto contraste)</label>
            <input id="opt-cb" type="checkbox" class="setting-check" />
          </div>
          <div class="setting-row">
            <label for="opt-captions">Indicadores visuales de sonido</label>
            <input id="opt-captions" type="checkbox" class="setting-check" />
          </div>
          <div class="modal-buttons">
            <button class="btn-primary" id="btn-resume">Reanudar</button>
            <button class="btn-secondary" id="btn-restart-pause">Reiniciar travesía</button>
            <button class="btn-secondary" id="btn-leave-pause">Salir al menú</button>
          </div>
        </div>
      </div>

      <!-- End Summary Modal -->
      <div class="modal-backdrop hidden" id="view-end">
        <div class="modal-card">
          <h2 class="modal-title" id="end-title">¡Llegaste a Puerto!</h2>
          <div class="rank-badge" id="end-rank">A</div>
          <div class="summary-grid" id="end-grid"></div>
          <div class="modal-buttons">
            <button class="btn-primary" id="btn-restart-end">Zarpar de Nuevo</button>
            <button class="btn-secondary" id="btn-leave-end">Volver al menú</button>
          </div>
        </div>
      </div>
    `;

    const q = <T extends HTMLElement>(id: string) => this.root.querySelector(`#${id}`) as T;
    this.ovUnderwater = q('ov-under');
    this.ovHit = q('ov-hit');
    this.ovSplash = q('ov-splash');
    this.ovDrown = q('ov-drown');
    this.ovSpyglass = q('ov-spyglass');
    this.lookoutGuide = q('lookout-guide');

    this.titleView = q('view-title');
    this.lobbyView = q('view-lobby');
    this.playView = q('view-play');
    this.portView = q('view-port');
    this.pauseView = q('view-pause');
    this.endView = q('view-end');

    this.portSubtitle = q('port-subtitle');
    this.portGoldVal = q('port-gold-val');
    this.shopGrid = q('shop-grid');
    this.portNextBtn = q('btn-port-next');
    this.portWaitText = q('port-wait-text');
    this.monkeyToggleBtn = q('btn-monkey-toggle');

    this.nameInput = q('input-name');
    this.codeInput = q('input-code');
    this.joinBtn = q('btn-join-room');
    this.lobbyCodeVal = q('lobby-code-val');
    this.crewList = q('crew-list');
    this.lobbyStartBtn = q('btn-lobby-start');
    this.lobbyWaitText = q('lobby-wait-text');
    this.lobbyMicBtn = q('btn-lobby-mic');
    this.coopHudBar = q('coop-hud-bar');
    this.coopRoomBtn = q('coop-room-btn');
    this.coopMicBtn = q('coop-mic-btn');

    this.voyageFill = q('voyage-fill');
    this.voyageShip = q('voyage-ship');
    this.voyageDist = q('voyage-dist');
    this.voyageWeather = q('voyage-weather');
    this.voyageZone = q('voyage-zone');
    this.goldVal = q('gold-val');
    this.buoyFill = q('buoy-fill');
    this.buoyVal = q('buoy-val');
    this.bowFill = q('bow-fill');
    this.bowVal = q('bow-val');
    this.sternFill = q('stern-fill');
    this.sternVal = q('stern-val');
    this.cargoVal = q('cargo-val');
    this.sailChip = q('chip-sail');
    this.windArrow = q('wind-arrow');
    this.windEffVal = q('wind-eff');
    this.bulkheadChip = q('chip-bulkhead');
    this.ropeChip = q('chip-rope');
    this.pumpChip = q('chip-pump');
    this.cauldronChip = q('chip-cauldron');
    this.hatchChip = q('chip-hatch');
    this.boilerChip = q('chip-boiler');
    this.pressureChip = q('chip-pressure');
    this.chaosChip = q('chip-chaos');
    this.monkeyChip = q('chip-monkey');
    this.lampChip = q('chip-lamp');
    this.oxygenWrap = q('oxygen-wrap');
    this.oxygenFill = q('oxygen-fill');
    this.crosshair = q('crosshair');
    this.promptBox = q('prompt-box');
    this.promptTitle = q('prompt-title');
    this.promptHint = q('prompt-hint');
    this.carryBanner = q('carry-banner');
    this.clickResume = q('click-resume');
    this.toastContainer = q('toast-container');
    this.soundCaptionsEl = q('sound-captions');

    this.optVol = q<HTMLInputElement>('opt-vol');
    this.optSens = q<HTMLInputElement>('opt-sens');
    this.optQuality = q<HTMLSelectElement>('opt-quality');
    this.optColorblind = q<HTMLInputElement>('opt-cb');
    this.optCaptions = q<HTMLInputElement>('opt-captions');

    this.endTitle = q('end-title');
    this.endRank = q('end-rank');
    this.endGrid = q('end-grid');
    this.restartEndBtn = q('btn-restart-end');

    // Toolbelt
    const belt = q('toolbelt');
    for (const t of TOOL_DEFS) {
      const el = document.createElement('div');
      el.className = 'tool-slot';
      el.innerHTML = `
        <span class="tool-key">${t.key}</span>
        <div class="tool-icon">${t.icon}</div>
        <div class="tool-name">${t.name}</div>
        ${t.id === 'tar' ? '<span class="tool-badge" id="badge-tar">3/3</span>' : ''}
        ${t.id === 'bucket' ? '<span class="tool-badge" id="badge-bucket">Vacío</span>' : ''}
      `;
      belt.appendChild(el);
      this.toolEls.set(t.id, el);
    }
    this.tarBadge = this.root.querySelector('#badge-tar') as HTMLSpanElement;
    this.bucketBadge = this.root.querySelector('#badge-bucket') as HTMLSpanElement;

    // Swatch clicks
    this.root.querySelectorAll<HTMLButtonElement>('.color-swatch').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedColor = btn.dataset.color || '#f7b731';
        localStorage.setItem('sunkenship_color', this.selectedColor);
        this.root.querySelectorAll('.color-swatch').forEach((b) => b.classList.remove('selected'));
        btn.classList.add('selected');
      });
    });

    // Ship selector clicks (title & lobby)
    this.root.querySelectorAll<HTMLButtonElement>('.ship-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.inLobby && !this.isHost) return;
        const shipId = btn.dataset.ship as ShipId;
        if (!shipId) return;
        this.setSelectedShipUI(shipId);
        this.cb.onSelectShip(shipId);
      });
    });

    // Cosmetic hat & mustache clicks
    this.root.querySelectorAll<HTMLButtonElement>('[data-hat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedHat = (btn.dataset.hat as HatId) || 'cap';
        localStorage.setItem('sunkenship_hat', this.selectedHat);
        this.root.querySelectorAll('[data-hat]').forEach((b) => b.classList.remove('selected'));
        btn.classList.add('selected');
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-mustache]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedMustache = (btn.dataset.mustache as MustacheId) || 'none';
        localStorage.setItem('sunkenship_mustache', this.selectedMustache);
        this.root.querySelectorAll('[data-mustache]').forEach((b) => b.classList.remove('selected'));
        btn.classList.add('selected');
      });
    });

    q('btn-title-settings').addEventListener('click', () => {
      this.settingsOpenFromTitle = true;
      this.pauseView.classList.remove('hidden');
      q('btn-restart-pause').classList.add('hidden');
      q('btn-leave-pause').classList.add('hidden');
    });

    const getProfile = () => {
      const name = this.nameInput.value.trim() || 'Marinero';
      localStorage.setItem('sunkenship_name', name);
      return { name, color: this.selectedColor, hat: this.selectedHat, mustache: this.selectedMustache };
    };

    q('btn-start-solo').addEventListener('click', () => {
      getProfile();
      this.cb.onStartSolo();
    });
    this.monkeyToggleBtn.addEventListener('click', () => {
      this.monkeyEnabled = !this.monkeyEnabled;
      this.monkeyToggleBtn.classList.toggle('active', this.monkeyEnabled);
      this.monkeyToggleBtn.textContent = this.monkeyEnabled ? '🐒 Coco IA: SÍ' : '🐒 Coco IA: NO';
      this.cb.onToggleMonkey(this.monkeyEnabled);
    });
    this.portNextBtn.addEventListener('click', () => this.cb.onLaunchNextLeg());
    q('btn-create-room').addEventListener('click', () => {
      const p = getProfile();
      this.cb.onCreateRoom(p.name, p.color, p.hat, p.mustache);
    });
    this.joinBtn.addEventListener('click', () => {
      const p = getProfile();
      this.cb.onJoinRoom(this.codeInput.value, p.name, p.color, p.hat, p.mustache);
    });
    this.codeInput.addEventListener('input', () => {
      const val = this.codeInput.value.trim().toUpperCase();
      this.joinBtn.textContent = val ? `Unirse (${val})` : 'Unirse';
      this.joinBtn.classList.toggle('highlight', val.length >= 3);
    });

    q('btn-copy-link').addEventListener('click', () => this.cb.onCopyLink());
    q('btn-lobby-mic').addEventListener('click', () => this.cb.onToggleMic());
    q('btn-lobby-start').addEventListener('click', () => this.cb.onStartCoopMatch());
    q('btn-lobby-leave').addEventListener('click', () => this.cb.onLeaveRoom());
    q('coop-room-btn').addEventListener('click', () => this.cb.onCopyLink());
    q('coop-mic-btn').addEventListener('click', () => this.cb.onToggleMic());

    q('btn-resume').addEventListener('click', () => {
      if (this.settingsOpenFromTitle) {
        this.settingsOpenFromTitle = false;
        this.pauseView.classList.add('hidden');
        q('btn-restart-pause').classList.remove('hidden');
        q('btn-leave-pause').classList.remove('hidden');
      } else {
        this.cb.onResume();
      }
    });
    q('btn-restart-pause').addEventListener('click', () => this.cb.onRestart());
    q('btn-leave-pause').addEventListener('click', () => this.cb.onLeaveRoom());
    this.restartEndBtn.addEventListener('click', () => this.cb.onRestart());
    q('btn-leave-end').addEventListener('click', () => this.cb.onLeaveRoom());

    this.optVol.addEventListener('input', () => {
      const v = parseFloat(this.optVol.value);
      this.cb.onVolumeChange(v);
      this.cb.onSettingsChange({ volume: v });
    });
    this.optSens.addEventListener('input', () => {
      const v = parseFloat(this.optSens.value);
      this.cb.onSensChange(v);
      this.cb.onSettingsChange({ sensitivity: v });
    });
    this.optQuality.addEventListener('change', () => {
      this.cb.onSettingsChange({ quality: this.optQuality.value as GraphicsQuality });
    });
    this.optColorblind.addEventListener('change', () => {
      this.cb.onSettingsChange({ colorblind: this.optColorblind.checked });
    });
    this.optCaptions.addEventListener('change', () => {
      this.cb.onSettingsChange({ soundCaptions: this.optCaptions.checked });
    });
  }

  applySettingsUI(settings: GameSettings): void {
    this.optVol.value = String(settings.volume);
    this.optSens.value = String(settings.sensitivity);
    this.optQuality.value = settings.quality;
    this.optColorblind.checked = settings.colorblind;
    this.optCaptions.checked = settings.soundCaptions;
  }

  getLocalCosmetics(): { name: string; color: string; hat: HatId; mustache: MustacheId } {
    return {
      name: this.nameInput.value.trim() || 'Marinero',
      color: this.selectedColor,
      hat: this.selectedHat,
      mustache: this.selectedMustache,
    };
  }

  pushSoundCaption(ev: SimEvent): void {
    const MAP: Partial<Record<SimEvent['type'], string>> = {
      thunder: '⛈️ Trueno',
      leak_spawn: '💧 Grieta abierta',
      glass_shatter: '🪟 Cristal roto',
      gull_squawk: '🐦 Gaviota cerca',
      wave_roar: '🌊 Ola gigante',
      rat_squeak: '🐀 Rata cerca',
      tentacle_spawn: '🐙 Kraken',
      fire_ignite: '🔥 Fuego',
      horn_honk: '📯 ¡Bocina pirata!',
      player_slip: '🍌 ¡Resbalón!',
      player_shove: '💥 ¡Empujón!',
      bell_ring: '🔔 Campana',
      reef_hit: '💥 Impacto arrecife',
      swordfish_warn: '🐟 ¡Pez espada!',
      bolt_warn: '🔩 ¡Remache suelto!',
      bolt_boom: '💥 ¡Remache reventó!',
      mine_boom: '💣 ¡Mina marina!',
      crab_spawn: '🦀 ¡Cangrejo a bordo!',
      fish_catch: '🎣 ¡Tablas pescadas!',
      whale_call: '🐋 ¡Ballena cerca!',
      whale_ram: '🐋 ¡Ballena embiste!',
      fog_roll: '🌫️ ¡Banco de niebla!',
      pirate_arrive: '🏴‍☠️ ¡Barco pirata!',
      pirate_fire: '💣 ¡Fuego enemigo!',
      cannon_fire: '💣 ¡Cañonazo!',
    };
    const label = MAP[ev.type];
    if (!label) return;
    const el = document.createElement('div');
    el.className = 'caption-pill';
    el.textContent = `🔊 ${label}`;
    this.soundCaptionsEl.appendChild(el);
    this.captions.push({ el, expiresAt: performance.now() + 2400 });
    if (this.captions.length > 3) {
      const old = this.captions.shift();
      old?.el.remove();
    }
  }

  setSelectedShipUI(shipId: ShipId): void {
    this.selectedShip = shipId;
    this.root.querySelectorAll<HTMLButtonElement>('.ship-card').forEach((btn) => {
      btn.classList.toggle('selected', btn.dataset.ship === shipId);
    });
  }

  setLobbyState(inLobby: boolean, roomCode: string, isHost: boolean, roster: PeerProfile[]): void {
    this.inLobby = inLobby;
    this.roomCode = roomCode;
    this.isHost = isHost;
    this.root.querySelector('#lobby-ship-selector')?.classList.toggle('readonly', !isHost);

    this.lobbyView.classList.toggle('hidden', !inLobby);
    this.titleView.classList.toggle('hidden', inLobby || this.lastPhase !== 'title');
    this.lobbyCodeVal.textContent = roomCode || '----';
    this.lobbyStartBtn.classList.toggle('hidden', !isHost);
    this.lobbyWaitText.classList.toggle('hidden', isHost);

    this.coopHudBar.classList.toggle('hidden', !roomCode);
    this.coopRoomBtn.textContent = `📋 ${roomCode}`;
    this.restartEndBtn.classList.toggle('hidden', Boolean(roomCode && !isHost));

    this.crewList.innerHTML = roster
      .map(
        (m) => `
          <div class="crew-row">
            <div class="crew-left">
              <span class="crew-dot" style="background:${m.color}"></span>
              <span>${m.name}</span>
              ${m.isHost ? '<span class="crew-tag">👑 Capitán</span>' : ''}
            </div>
            <span>${m.micActive ? '🎙️' : '🔇'}</span>
          </div>
        `,
      )
      .join('');
  }

  setMicUI(enabled: boolean, muted: boolean): void {
    this.micEnabled = enabled;
    this.micMuted = muted;

    if (!enabled) {
      this.lobbyMicBtn.textContent = '🎙️ Activar Voz de Proximidad';
      this.coopMicBtn.textContent = '[M] 🎙️ Activar Voz';
      this.coopMicBtn.classList.remove('mic-on', 'mic-muted');
    } else if (muted) {
      this.lobbyMicBtn.textContent = '🔇 Micro silenciado (pulsa para abrir)';
      this.coopMicBtn.textContent = '[M] 🔇 Mute';
      this.coopMicBtn.classList.remove('mic-on');
      this.coopMicBtn.classList.add('mic-muted');
    } else {
      this.lobbyMicBtn.textContent = '🎙️ Voz de Proximidad ACTIVA';
      this.coopMicBtn.textContent = '[M] 🎙️ Voz ON';
      this.coopMicBtn.classList.add('mic-on');
      this.coopMicBtn.classList.remove('mic-muted');
    }
  }

  getMicState(): { enabled: boolean; muted: boolean } {
    return { enabled: this.micEnabled, muted: this.micMuted };
  }

  pushToast(message: string, severity: 'info' | 'warn' | 'danger' | 'good' = 'info'): void {
    const el = document.createElement('div');
    el.className = `toast ${severity}`;
    el.textContent = message;
    this.toastContainer.appendChild(el);
    this.toasts.push({ el, expiresAt: performance.now() + 3600 });
    if (this.toasts.length > 3) {
      const old = this.toasts.shift();
      old?.el.remove();
    }
  }

  update(snap: SimSnapshot, target: InteractTarget | null, pointerLocked: boolean): void {
    const now = performance.now();
    this.toasts = this.toasts.filter((t) => {
      if (now >= t.expiresAt) {
        t.el.remove();
        return false;
      }
      return true;
    });
    this.captions = this.captions.filter((t) => {
      if (now >= t.expiresAt) {
        t.el.remove();
        return false;
      }
      return true;
    });

    if (snap.phase !== this.lastPhase) {
      this.lastPhase = snap.phase;
      this.titleView.classList.toggle('hidden', snap.phase !== 'title' || this.inLobby);
      this.playView.classList.toggle('hidden', snap.phase === 'title' || snap.phase === 'port');
      this.portView.classList.toggle('hidden', snap.phase !== 'port');
      this.pauseView.classList.toggle('hidden', snap.phase !== 'paused' && !this.settingsOpenFromTitle);
      this.endView.classList.toggle('hidden', snap.phase !== 'won' && snap.phase !== 'sunk');
      if (snap.phase !== 'title') {
        this.lobbyView.classList.add('hidden');
      }

      if ((snap.phase === 'won' || snap.phase === 'sunk') && snap.summary) {
        const s = snap.summary;
        this.endTitle.textContent = s.won
          ? '🎉 ¡Conquistaste Aguas Abisales!'
          : s.failReason === 'evacuated'
            ? '🚣 ¡Evacuación en Bote Salvavidas!'
            : s.failReason === 'drowned'
              ? '🫧 ¡Te ahogaste en la bodega!'
              : '⚓ ¡El barco se hundió!';
        this.endRank.textContent = s.won ? s.rank : s.failReason === 'evacuated' ? s.rank : '💀';
        const mins = Math.floor(s.elapsedTime / 60);
        const secs = Math.floor(s.elapsedTime % 60);
        this.endGrid.innerHTML = `
          <div class="summary-item"><span>Tramos superados</span><strong>${s.legsCompleted} / 4</strong></div>
          <div class="summary-item"><span>Última zona</span><strong>${s.zoneName}</strong></div>
          <div class="summary-item"><span>Tiempo</span><strong>${mins}:${secs.toString().padStart(2, '0')}</strong></div>
          <div class="summary-item"><span>Fugas selladas</span><strong>${s.leaksSealed}</strong></div>
          <div class="summary-item"><span>Carga bote salvavidas</span><strong>$${s.lifeboatCargoValue}</strong></div>
          <div class="summary-item"><span>Oro total</span><strong>$${s.totalGold}</strong></div>
        `;
      }
    }

    if (snap.phase === 'port') {
      const s = snap.ship;
      const isClient = Boolean(this.roomCode && !this.isHost);
      const portKey = `${s.legIndex}|${s.gold}|${isClient}|${JSON.stringify(s.upgrades)}`;
      if (portKey === this.lastPortKey) return;
      this.lastPortKey = portKey;

      const nextZoneId = ZONE_ORDER[Math.min(ZONE_ORDER.length - 1, s.legIndex + 1)];
      const nextZone = ZONE_CATALOG[nextZoneId];
      this.portSubtitle.textContent = `Siguiente tramo (${s.legIndex + 2}/${s.totalLegs}): ${nextZone.icon} ${nextZone.name} — ${nextZone.description}`;
      this.portGoldVal.textContent = `$${s.gold}`;
      this.portNextBtn.classList.toggle('hidden', isClient);
      this.portWaitText.classList.toggle('hidden', !isClient);

      this.shopGrid.innerHTML = '';
      for (const item of SHOP_CATALOG) {
        const owned = s.upgrades[item.id];
        const canAfford = s.gold >= item.cost;
        const card = document.createElement('div');
        card.className = `shop-item ${owned ? 'owned' : ''}`;
        card.innerHTML = `
          <div class="shop-item-head">
            <span class="shop-icon">${item.icon}</span>
            <strong>${item.name}</strong>
          </div>
          <p>${item.description}</p>
          <button class="shop-buy-btn" ${owned || !canAfford ? 'disabled' : ''}>
            ${owned ? '✅ Comprado' : `Comprar $${item.cost}`}
          </button>
        `;
        const btn = card.querySelector('button')!;
        btn.addEventListener('click', () => this.cb.onBuyUpgrade(item.id));
        this.shopGrid.appendChild(card);
      }
      return;
    }
    this.lastPortKey = '';

    this.coopHudBar.classList.toggle('hidden', !this.roomCode);
    this.restartEndBtn.classList.toggle('hidden', Boolean(this.roomCode && !this.isHost));

    this.ovUnderwater.style.opacity = snap.player.submergedCamera ? '1' : '0';
    this.ovHit.style.opacity = String(snap.ship.hitFlash * 0.85);
    this.ovSplash.style.opacity = String(snap.ship.splashFlash * 0.75);
    this.ovDrown.style.opacity = String(snap.player.drownTimer * 0.92);
    this.ovSpyglass.style.opacity = snap.player.spyglassZoom ? '1' : '0';
    if (snap.phase === 'playing' && snap.player.spyglassZoom) {
      this.lookoutGuide.classList.remove('hidden');
      const ahead = snap.reefs
        .filter((r) => !r.scenic && !r.hit && r.z < -8 && r.z > -220)
        .sort((a, b) => b.z - a.z)[0];
      if (ahead) {
        const dx = ahead.x - snap.ship.lateralOffset;
        const distM = Math.max(1, Math.round(-ahead.z));
        const where = Math.abs(dx) < 3.5 ? 'DE FRENTE' : dx < 0 ? 'BABOR' : 'ESTRIBOR';
        const turn = dx < 0 ? '¡VIRA A ESTRIBOR [D]!' : '¡VIRA A BABOR [A]!';
        this.lookoutGuide.textContent = `🔭 ${where} a ${distM}m → ${turn}`;
      } else {
        this.lookoutGuide.textContent = '🔭 ¡Proa despejada!';
      }
    } else {
      this.lookoutGuide.classList.add('hidden');
    }

    if (snap.phase !== 'playing') return;

    const s = snap.ship;
    const p = snap.player;

    const pct = Math.min(100, (s.distance / s.totalDistance) * 100);
    const zone = ZONE_CATALOG[s.zoneId] || ZONE_CATALOG.costa;
    this.voyageFill.style.width = `${pct}%`;
    this.voyageShip.style.left = `${pct}%`;
    this.voyageZone.textContent = `Tramo ${s.legIndex + 1}/${s.totalLegs} · ${zone.icon} ${zone.name}`;
    this.voyageDist.textContent = `${Math.round(s.distance)} / ${s.totalDistance} m`;
    this.voyageWeather.textContent = WEATHER_LABELS[s.weather];
    this.goldVal.textContent = `$${s.gold}`;

    const buoyPct = Math.round(s.buoyancy * 100);
    this.buoyVal.textContent = `${buoyPct}%`;
    this.buoyFill.style.width = `${buoyPct}%`;
    this.buoyFill.style.backgroundColor =
      buoyPct > 60 ? '#38b86d' : buoyPct > 30 ? '#f7b731' : '#e64833';

    const bowPct = Math.round(s.waterBow * 100);
    this.bowVal.textContent = `${bowPct}%`;
    this.bowFill.style.width = `${bowPct}%`;
    this.bowFill.style.backgroundColor = bowPct > 65 ? '#ff5252' : '#1ec8c8';

    const sternPct = Math.round(s.waterStern * 100);
    this.sternVal.textContent = `${sternPct}%`;
    this.sternFill.style.width = `${sternPct}%`;
    this.sternFill.style.backgroundColor = sternPct > 65 ? '#ff5252' : '#1ec8c8';

    this.cargoVal.textContent = `$${s.cargoValue}`;

    const isVapor = s.shipId === 'vapor';
    const sailPct = Math.round(s.sailIntegrity * 100);
    this.sailChip.classList.toggle('hidden', isVapor);
    this.sailChip.textContent = `⛵ Vela: ${sailPct}%`;
    this.sailChip.classList.toggle('warn', sailPct < 75);

    const effPct = Math.round(s.windEfficiency * 100);
    this.windEffVal.textContent = `${effPct}%`;
    this.windArrow.style.transform = `rotate(${Math.round(s.windAngle * 58)}deg)`;
    const windChip = this.windEffVal.parentElement!;
    windChip.classList.toggle('hidden', isVapor);
    windChip.classList.toggle('good', effPct >= 82);
    windChip.classList.toggle('warn', effPct < 35);

    const showOxy = p.oxygen < 99.2 || p.submergedCamera;
    this.oxygenWrap.classList.toggle('hidden', !showOxy);
    this.oxygenFill.style.width = `${Math.round(p.oxygen)}%`;
    this.oxygenFill.style.backgroundColor = p.oxygen < 35 ? '#ff4b4b' : '#48dbfb';
    this.oxygenWrap.classList.toggle('low', p.oxygen < 35);

    this.bulkheadChip.classList.toggle('hidden', s.shipId === 'chalupa');
    this.bulkheadChip.textContent = s.bulkheadOpen ? '🚪 Mamparo: ABIERTA' : '🔒 Mamparo: CERRADA';
    this.bulkheadChip.classList.toggle('good', !s.bulkheadOpen);

    // Vapor steam boiler chips
    this.boilerChip.classList.toggle('hidden', !isVapor);
    this.pressureChip.classList.toggle('hidden', !isVapor);
    if (isVapor) {
      const fPct = Math.round(s.boilerFuel * 100);
      const pPct = Math.round(s.boilerPressure * 100);
      this.boilerChip.textContent = `🔥 Caldera: ${fPct}%`;
      this.boilerChip.classList.toggle('warn', fPct < 20);
      this.boilerChip.classList.toggle('good', fPct >= 50);
      this.pressureChip.textContent = `💨 Presión: ${pPct}%`;
      this.pressureChip.classList.toggle('warn', pPct >= 75);
    }

    // Monkey AI & Headlamp chips
    this.monkeyChip.classList.toggle('hidden', !snap.monkey.enabled);
    if (snap.monkey.enabled) {
      this.monkeyChip.textContent = `🐒 Coco: ${snap.monkey.statusText} [T]`;
      this.monkeyChip.classList.toggle('warn', snap.monkey.slipTimer > 0);
    }

    this.lampChip.classList.toggle('hidden', !s.upgrades.headlamp);
    if (s.upgrades.headlamp) {
      this.lampChip.textContent = p.headlampOn ? '🔦 Linterna ON [L]' : '🔦 Linterna OFF [L]';
      this.lampChip.classList.toggle('good', p.headlampOn);
    }

    // Active chaos alerts & co-op difficulty multiplier
    const chaosLabels: string[] = [];
    if (snap.whale.active && !snap.whale.diving) chaosLabels.push(`🐋 ${snap.whale.hp}/${snap.whale.maxHp}`);
    if (snap.pirateShip.active && !snap.pirateShip.sinking) chaosLabels.push(`🏴‍☠️ ${snap.pirateShip.hp}/${snap.pirateShip.maxHp}`);
    if (snap.fogBank.active) chaosLabels.push(`🌫️ ${Math.ceil(snap.fogBank.timer)}s`);
    if (snap.rogueWave.active) chaosLabels.push('🌊 Ola');
    if (snap.swordfish.active && !snap.swordfish.repelled) chaosLabels.push('🐟 Pez');
    if (snap.boltPop.active) chaosLabels.push(`🔩 ${Math.ceil(snap.boltPop.timer)}s`);
    if (snap.crab.active) chaosLabels.push(`🦀 ${snap.crab.hp}`);
    if (snap.tentacle.active) chaosLabels.push(`🐙 Kraken ${snap.tentacle.hp}`);
    if (snap.rats.length > 0) chaosLabels.push(`🐀 x${snap.rats.length}`);
    if (snap.fires.length > 0) chaosLabels.push(`🔥 x${snap.fires.length}`);
    this.chaosChip.classList.toggle('hidden', chaosLabels.length === 0);
    if (chaosLabels.length > 0) {
      const diffTag = s.difficultyMult > 1.05 ? ` (${s.difficultyMult.toFixed(1)}x)` : '';
      this.chaosChip.textContent = chaosLabels.join(' · ') + diffTag;
    }

    if (s.ropeAutopilotTimer > 0) {
      this.ropeChip.classList.remove('hidden');
      this.ropeChip.textContent = `🪢 Piloto Auto: ${Math.ceil(s.ropeAutopilotTimer)}s`;
    } else {
      this.ropeChip.classList.add('hidden');
    }

    this.pumpChip.classList.toggle('hidden', !s.pumpJammed);
    this.cauldronChip.classList.toggle('hidden', s.cauldronHeat >= 0.3);
    this.hatchChip.classList.toggle('hidden', !(s.shipId !== 'chalupa' && s.weather === 'storm' && s.hatchOpen));

    this.crosshair.classList.toggle('active', Boolean(target?.canAct));
    if (target) {
      this.promptBox.classList.remove('hidden');
      this.promptBox.classList.toggle('cant', !target.canAct);
      this.promptTitle.textContent = target.label;
      this.promptHint.textContent = target.hint;
    } else {
      this.promptBox.classList.add('hidden');
    }

    if (p.carrying) {
      this.carryBanner.classList.remove('hidden');
      this.carryBanner.textContent =
        p.carrying.kind === 'plank'
          ? '🪵 Llevas una TABLA · [Click Der.] Lanzar · [Q] Soltar'
          : '📦 Llevas CARGA · ¡Súbela a cubierta seca! · [Click Der.] Lanzar';
    } else if (p.carryingCoal) {
      this.carryBanner.classList.remove('hidden');
      this.carryBanner.textContent = '🪨 Llevas CARBÓN · Échalo en la caldera (Piso 0)';
    } else {
      this.carryBanner.classList.add('hidden');
    }

    this.clickResume.classList.toggle('hidden', pointerLocked);

    for (const [id, el] of this.toolEls) {
      el.classList.toggle('selected', !p.carrying && p.activeTool === id);
    }
    this.tarBadge.textContent = `${p.tarCharges}/${p.maxTarCharges}`;
    this.bucketBadge.textContent = p.bucketFull ? 'Lleno' : 'Vacío';
  }
}
