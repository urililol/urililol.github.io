import type { NavFix, RouteLeg, RunwayRole, Vec2 } from '../types';
import type { SimulationEngine } from '../sim/engine';
import type { RadarRenderer } from '../render/radarRenderer';
import {
  SECONDARY_AIRPORT_BUILD_COST_EUR,
  WAYPOINT_PLACE_COST_EUR,
} from '../sim/techTree';
import { formatHeading, normalizeHeading } from '../sim/math';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export type DrawerTab = 'routes' | 'waypoints' | 'airports';

export class RouteEditorDrawer {
  private drawerEl: HTMLElement;
  private bodyEl: HTMLElement;
  private tabRoutesBtn: HTMLButtonElement;
  private tabWpsBtn: HTMLButtonElement;
  private tabAirportsBtn: HTMLButtonElement;
  private engine: SimulationEngine;
  private renderer: RadarRenderer;
  private onChanged: () => void;
  private onOpenTech: () => void;

  private activeTab: DrawerTab = 'routes';

  // Draft route state
  private draftKind: 'STAR' | 'SID' = 'STAR';
  private draftName = '';
  private draftRunwayId = '';
  private draftAutoFixId = '';
  private draftLegs: RouteLeg[] = [];
  private isEditingDraft = false;

  // Pending waypoint placement
  private pendingWpPos: Vec2 | null = null;
  private wpAutoCounter = 1;

  // Pending secondary airport placement
  private pendingApPos: Vec2 | null = null;
  private pendingApHdg = 245;

  constructor(
    engine: SimulationEngine,
    renderer: RadarRenderer,
    hooks: { onChanged: () => void; onOpenTech: () => void }
  ) {
    this.engine = engine;
    this.renderer = renderer;
    this.onChanged = hooks.onChanged;
    this.onOpenTech = hooks.onOpenTech;

    this.drawerEl = this.getEl('route-drawer');
    this.bodyEl = this.getEl('route-drawer-body');
    this.tabRoutesBtn = this.getEl('tab-routes') as HTMLButtonElement;
    this.tabWpsBtn = this.getEl('tab-waypoints') as HTMLButtonElement;
    this.tabAirportsBtn = this.getEl('tab-airports') as HTMLButtonElement;

    this.getEl('route-drawer-close').addEventListener('click', () => this.close());
    this.tabRoutesBtn.addEventListener('click', () => {
      this.activeTab = 'routes';
      this.stopActiveTools();
      this.render();
    });
    this.tabWpsBtn.addEventListener('click', () => {
      this.activeTab = 'waypoints';
      this.stopActiveTools();
      this.render();
    });
    this.tabAirportsBtn.addEventListener('click', () => {
      this.activeTab = 'airports';
      this.stopActiveTools();
      this.render();
    });
  }

  private getEl(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing #${id}`);
    return el;
  }

  public isOpen(): boolean {
    return !this.drawerEl.classList.contains('hidden');
  }

  public open(tab: DrawerTab = 'routes'): void {
    this.activeTab = tab;
    this.drawerEl.classList.remove('hidden');
    this.render();
  }

  public close(): void {
    this.stopActiveTools();
    this.drawerEl.classList.add('hidden');
    this.onChanged();
  }

  public stopActiveTools(): void {
    this.isEditingDraft = false;
    this.pendingWpPos = null;
    this.pendingApPos = null;
    this.renderer.draftRoute = null;
    if (
      this.renderer.toolMode === 'place_waypoint' ||
      this.renderer.toolMode === 'place_airport' ||
      this.renderer.toolMode === 'place_simple_runway' ||
      this.renderer.toolMode === 'route_pick'
    ) {
      this.renderer.toolMode = 'normal';
    }
  }

  public handleWaypointPlacedOnMap(worldPos: Vec2): void {
    this.pendingWpPos = worldPos;
    this.renderer.toolMode = 'normal';
    this.activeTab = 'waypoints';
    this.drawerEl.classList.remove('hidden');
    this.render();
    const inp = document.getElementById('wp-name-input') as HTMLInputElement | null;
    inp?.focus();
    inp?.select();
  }

  public handleAirportPlacedOnMap(worldPos: Vec2, headingDeg: number): void {
    const check = this.engine.canPlaceAirportAt(worldPos);
    if (!check.valid) {
      this.engine.addRadio('WARN', `No puedes construir aquí: ${check.reason}.`);
      return;
    }
    this.pendingApPos = worldPos;
    this.pendingApHdg = Math.round(normalizeHeading(headingDeg));
    this.renderer.toolMode = 'normal';
    this.activeTab = 'airports';
    this.drawerEl.classList.remove('hidden');
    this.render();
    const inp = document.getElementById('ap-icao-input') as HTMLInputElement | null;
    inp?.focus();
    inp?.select();
  }

  public handleFixPickedForRoute(fix: NavFix): void {
    if (!this.isEditingDraft) return;
    const last = this.draftLegs[this.draftLegs.length - 1];
    if (last && last.fixId === fix.id) return;

    const defaultAlt =
      this.draftKind === 'STAR'
        ? Math.max(3000, 7000 - this.draftLegs.length * 1500)
        : Math.min(10000, 5000 + this.draftLegs.length * 2500);

    this.draftLegs.push({
      fixId: fix.id,
      altitudeFt: defaultAlt,
      speedKt: this.draftKind === 'STAR' ? Math.max(180, 220 - this.draftLegs.length * 15) : undefined,
    });

    if (!this.draftName) {
      this.draftName = `${fix.id.slice(0, 5)}${this.draftKind === 'STAR' ? '1A' : '1D'}`;
    }
    if (!this.draftAutoFixId) {
      if (this.draftKind === 'STAR' && fix.kind === 'ENTRY') this.draftAutoFixId = fix.id;
      else if (this.draftKind === 'SID' && fix.kind === 'EXIT') this.draftAutoFixId = fix.id;
    }

    this.syncDraftPreview();
    this.render();
  }

  private syncDraftPreview(): void {
    if (this.isEditingDraft) {
      this.renderer.draftRoute = {
        kind: this.draftKind,
        runwayId: this.draftRunwayId,
        legs: this.draftLegs,
      };
    } else {
      this.renderer.draftRoute = null;
    }
  }

  public startPlaceWaypointMode(): void {
    if (this.engine.getMaxWaypoints() <= 0) {
      this.engine.addRadio('WARN', 'Desbloquea "Red de Waypoints I (10 WP)" en Tier 1 de MEJORAS.');
      this.onOpenTech();
      return;
    }
    this.stopActiveTools();
    this.activeTab = 'waypoints';
    this.renderer.toolMode = 'place_waypoint';
    this.drawerEl.classList.remove('hidden');
    this.render();
  }

  public startPlaceAirportMode(): void {
    if (!this.engine.hasTech('secondary_airport')) {
      this.engine.addRadio('WARN', 'Investiga y compra "Aeropuertos Secundarios" en el árbol de Mejoras.');
      this.onOpenTech();
      return;
    }
    this.stopActiveTools();
    this.activeTab = 'airports';
    this.renderer.placeAirportHeadingDeg = Math.round(this.engine.wind.fromDeg);
    this.renderer.toolMode = 'place_airport';
    this.drawerEl.classList.remove('hidden');
    this.render();
  }

  public render(): void {
    this.tabRoutesBtn.classList.toggle('active', this.activeTab === 'routes');
    this.tabWpsBtn.classList.toggle('active', this.activeTab === 'waypoints');
    this.tabAirportsBtn.classList.toggle('active', this.activeTab === 'airports');

    if (this.activeTab === 'waypoints') {
      this.renderWaypointsTab();
    } else if (this.activeTab === 'airports') {
      this.renderAirportsTab();
    } else {
      this.renderRoutesTab();
    }
  }

  // ================= AIRPORTS TAB (PHASE 3) =================
  private renderAirportsTab(): void {
    const unlocked = this.engine.hasTech('secondary_airport');
    this.bodyEl.innerHTML = '';

    // Primary Airport status & runway direction flip
    const primary = this.engine.map.airports[0];
    const primaryWx = this.engine.getAirportWeatherStatus(primary);
    const cfgLabel = this.engine.primaryEastConfig
      ? this.engine.map.configLabels[1]
      : this.engine.map.configLabels[0];
    const primCard = document.createElement('div');
    primCard.className = `airport-status-card ${primaryWx.canLand ? 'open' : 'closed'}`;
    primCard.innerHTML = `
      <div class="ap-card-top">
        <span class="ap-icao">${primary.icao} · PRINCIPAL</span>
        <span class="ap-state-pill">${primaryWx.canLand ? 'ABIERTO' : 'CERRADO'}</span>
      </div>
      <div class="ap-card-sub">
        RVR ${primaryWx.visibilityM >= 9000 ? '10+ km' : `${primaryWx.visibilityM}m`} · Config ${cfgLabel}
      </div>
      ${primaryWx.reason ? `<div class="ap-card-warn">⚠ ${primaryWx.reason}</div>` : ''}
      <button type="button" class="ap-flip-btn" id="btn-ap-flip">⇄ INVERTIR PISTAS (${primary.icao})</button>
    `;
    primCard.querySelector('#btn-ap-flip')?.addEventListener('click', () => {
      this.engine.flipPrimaryRunwayConfig();
      this.render();
      this.onChanged();
    });
    this.bodyEl.appendChild(primCard);

    // Runway Roles (MIX / ARR / DEP / OFF) & Configuration Presets!
    const rwySecTitle = document.createElement('div');
    rwySecTitle.className = 'drawer-section-title';
    rwySecTitle.textContent = `ROLES DE PISTAS · ${primary.icao}`;
    this.bodyEl.appendChild(rwySecTitle);

    const unlockedPrimary = primary.runways.filter((r) => r.active);
    const rolesBox = document.createElement('div');
    rolesBox.className = 'rwy-roles-list';
    for (const r of unlockedPrimary) {
      const role: RunwayRole = r.role ?? 'BOTH';
      const row = document.createElement('div');
      row.className = 'rwy-role-row';
      row.innerHTML = `
        <span class="rwy-role-name">RWY ${r.name}</span>
        <div class="rwy-role-pills">
          <button type="button" class="rwy-role-pill ${role === 'BOTH' ? 'active both' : ''}" data-r="BOTH" title="Llegadas y Despegues">MIX</button>
          <button type="button" class="rwy-role-pill ${role === 'ARR' ? 'active arr' : ''}" data-r="ARR" title="Solo Aterrizajes">ARR</button>
          <button type="button" class="rwy-role-pill ${role === 'DEP' ? 'active dep' : ''}" data-r="DEP" title="Solo Despegues">DEP</button>
          <button type="button" class="rwy-role-pill ${role === 'CLOSED' ? 'active off' : ''}" data-r="CLOSED" title="Cerrada">OFF</button>
        </div>
      `;
      row.querySelectorAll<HTMLButtonElement>('.rwy-role-pill').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.engine.setRunwayRole(r.id, btn.dataset.r as RunwayRole);
          this.render();
          this.onChanged();
        });
      });
      rolesBox.appendChild(row);
    }
    this.bodyEl.appendChild(rolesBox);

    // Built-in & Custom Runway Configuration Presets
    const presTitle = document.createElement('div');
    presTitle.className = 'drawer-section-title';
    presTitle.textContent = 'PRESETS DE CONFIGURACIÓN DE PISTAS';
    this.bodyEl.appendChild(presTitle);

    const presetsWrap = document.createElement('div');
    presetsWrap.className = 'rwy-presets-wrap';
    const allPresets = [...this.engine.getBuiltInRunwayPresets(), ...this.engine.runwayPresets];
    for (const preset of allPresets) {
      const pRow = document.createElement('div');
      pRow.className = 'rwy-preset-item';
      const applyBtn = document.createElement('button');
      applyBtn.type = 'button';
      applyBtn.className = `rwy-preset-btn ${preset.builtIn ? '' : 'custom'}`;
      applyBtn.textContent = preset.builtIn ? `⚡ ${preset.name}` : `★ ${preset.name}`;
      applyBtn.addEventListener('click', () => {
        this.engine.applyRunwayPreset(preset);
        this.render();
        this.onChanged();
      });
      pRow.appendChild(applyBtn);

      if (!preset.builtIn) {
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'drawer-del-btn';
        del.textContent = '✕';
        del.title = 'Borrar preset';
        del.addEventListener('click', () => {
          this.engine.removeRunwayPreset(preset.id);
          this.render();
        });
        pRow.appendChild(del);
      }
      presetsWrap.appendChild(pRow);
    }
    this.bodyEl.appendChild(presetsWrap);

    const savePresetForm = document.createElement('form');
    savePresetForm.className = 'rwy-preset-form';
    savePresetForm.innerHTML = `
      <input id="rwy-preset-name" type="text" maxlength="22" placeholder="Nombre preset (ej: NOCHE)" />
      <button type="submit" class="wp-save-btn">+ GUARDAR</button>
    `;
    savePresetForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = savePresetForm.querySelector('#rwy-preset-name') as HTMLInputElement;
      const res = this.engine.saveCurrentRunwayPreset(inp.value);
      if (!res.ok) this.engine.addRadio('WARN', res.message);
      this.render();
      this.onChanged();
    });
    this.bodyEl.appendChild(savePresetForm);

    if (this.engine.airportMode === 'classic') {
      return;
    }

    // SIMPLE MODE: Independent Non-Crossing Runway Builder (any heading alongside existing runway!)
    if (this.engine.airportMode === 'simple') {
      const curRwys = primary.runways.length;
      const maxRwys = this.engine.getMaxPrimaryRunways();
      const nextCost = this.engine.getNextSimpleRunwayCost();
      const addTitle = document.createElement('div');
      addTitle.className = 'drawer-section-title';
      addTitle.textContent = `AÑADIR PISTA INDEPENDIENTE (${curRwys}/${maxRwys})`;
      this.bodyEl.appendChild(addTitle);

      if (curRwys >= maxRwys) {
        const capBox = document.createElement('div');
        capBox.className = 'drawer-locked-box';
        capBox.innerHTML = `
          <div class="locked-title">🛫 Capacidad máxima alcanzada (${curRwys}/${maxRwys})</div>
          <p>Ya operas las ${maxRwys} pistas independientes de ${escapeHtml(primary.icao)}. Segrega roles ARR/DEP arriba para maximizar el flujo.</p>
        `;
        this.bodyEl.appendChild(capBox);
      } else {
        const isBuildingRwy = this.renderer.toolMode === 'place_simple_runway';
        const toggleRwyBtn = document.createElement('button');
        toggleRwyBtn.type = 'button';
        toggleRwyBtn.className = `drawer-primary-btn green ${isBuildingRwy ? 'active-warn' : ''}`;
        toggleRwyBtn.textContent = isBuildingRwy
          ? '✕ CANCELAR PREVISUALIZACIÓN'
          : `+ AÑADIR PISTA EN ÁNGULO (${this.engine.mode === 'sandbox' ? 'GRATIS' : `€${nextCost.toLocaleString('es-ES')}`})`;
        toggleRwyBtn.addEventListener('click', () => {
          if (isBuildingRwy) {
            this.renderer.toolMode = 'normal';
          } else {
            this.renderer.simpleRunwayHeadingDeg = Math.round(primary.runways[0]?.heading ?? this.engine.wind.fromDeg);
            this.renderer.toolMode = 'place_simple_runway';
          }
          this.render();
          this.onChanged();
        });
        this.bodyEl.appendChild(toggleRwyBtn);

        if (isBuildingRwy) {
          const prev = this.engine.computeSimpleRunwayPreview(
            this.renderer.simpleRunwayHeadingDeg,
            this.renderer.simpleRunwaySide
          );
          const cfgBox = document.createElement('div');
          cfgBox.className = 'wp-confirm-box';
          cfgBox.style.borderColor = '#34d399';
          cfgBox.innerHTML = `
            <div class="wp-confirm-title" style="color:#34d399">Pista ${prev.name}/${prev.oppositeName} · Rumbo ${formatHeading(prev.heading)}° (Sin cruces)</div>
            <div class="wp-confirm-row" style="margin-bottom:6px;">
              <button type="button" class="wp-cancel-btn" id="sr-rot-l15">−15°</button>
              <button type="button" class="wp-cancel-btn" id="sr-rot-l5">−5°</button>
              <button type="button" class="wp-cancel-btn" id="sr-rot-r5">+5°</button>
              <button type="button" class="wp-cancel-btn" id="sr-rot-r15">+15°</button>
              <button type="button" class="wp-cancel-btn" id="sr-side" title="Cambiar lado">⇄ Lado</button>
            </div>
            <button type="button" class="drawer-primary-btn green" id="sr-confirm">✓ CONSTRUIR PISTA ${prev.name}</button>
          `;
          cfgBox.querySelector('#sr-rot-l15')?.addEventListener('click', () => { this.renderer.rotatePlacement(-15); this.render(); });
          cfgBox.querySelector('#sr-rot-l5')?.addEventListener('click', () => { this.renderer.rotatePlacement(-5); this.render(); });
          cfgBox.querySelector('#sr-rot-r5')?.addEventListener('click', () => { this.renderer.rotatePlacement(5); this.render(); });
          cfgBox.querySelector('#sr-rot-r15')?.addEventListener('click', () => { this.renderer.rotatePlacement(15); this.render(); });
          cfgBox.querySelector('#sr-side')?.addEventListener('click', () => {
            this.renderer.simpleRunwaySide = this.renderer.simpleRunwaySide === 1 ? -1 : 1;
            this.render();
          });
          cfgBox.querySelector('#sr-confirm')?.addEventListener('click', () => {
            const res = this.engine.buildSimpleRunway(
              this.renderer.simpleRunwayHeadingDeg,
              this.renderer.simpleRunwaySide
            );
            if (res.ok) this.renderer.toolMode = 'normal';
            else this.engine.addRadio('WARN', res.message);
            this.render();
            this.onChanged();
          });
          this.bodyEl.appendChild(cfgBox);
        }
      }
    }

    if (!unlocked) {
      const locked = document.createElement('div');
      locked.className = 'drawer-locked-box';
      const isSimple = this.engine.airportMode === 'simple';
      locked.innerHTML = `
        <div class="locked-title">🔒 Aeropuertos Secundarios</div>
        <p>${isSimple ? 'Compra' : 'Desbloquea'} <strong>2º Aeropuerto</strong> en ${isSimple ? 'EXPANSIÓN (€)' : 'el árbol de Mejoras'} para construir aeropuertos alternativos en el TMA y desviar vuelos cuando caiga niebla en ${escapeHtml(primary.icao)}.</p>
        <button class="drawer-primary-btn" id="btn-ap-open-tech" type="button">${isSimple ? 'ABRIR EXPANSIÓN (€)' : 'ABRIR ÁRBOL DE MEJORAS'}</button>
      `;
      locked.querySelector('#btn-ap-open-tech')?.addEventListener('click', () => this.onOpenTech());
      this.bodyEl.appendChild(locked);
      return;
    }

    const placing = this.renderer.toolMode === 'place_airport';
    const buildBtn = document.createElement('button');
    buildBtn.type = 'button';
    buildBtn.className = `drawer-primary-btn green ${placing ? 'active-warn' : ''}`;
    buildBtn.textContent = placing
      ? '✕ CANCELAR (clic en tierra · Q/E girar)'
      : `+ CONSTRUIR 2º AEROPUERTO (${this.engine.mode === 'sandbox' ? 'GRATIS' : `€${SECONDARY_AIRPORT_BUILD_COST_EUR.toLocaleString('es-ES')}`})`;
    buildBtn.addEventListener('click', () => {
      if (this.renderer.toolMode === 'place_airport') {
        this.renderer.toolMode = 'normal';
      } else {
        this.pendingApPos = null;
        this.renderer.placeAirportHeadingDeg = Math.round(this.engine.wind.fromDeg);
        this.renderer.toolMode = 'place_airport';
      }
      this.render();
      this.onChanged();
    });
    this.bodyEl.appendChild(buildBtn);

    if (this.pendingApPos) {
      const used = new Set(this.engine.getAllAirports().map((a) => a.icao));
      const suggested =
        this.engine.map.secondarySuggestions.find((s) => !used.has(s)) ??
        `ALT${this.engine.secondaryAirports.length + 1}`;
      const rwyNum = String(Math.round(this.pendingApHdg / 10) || 36).padStart(2, '0');

      const form = document.createElement('form');
      form.className = 'wp-confirm-box';
      form.style.borderColor = '#34d399';
      form.innerHTML = `
        <div class="wp-confirm-title" style="color:#34d399">Nuevo Aeropuerto · Pista ${rwyNum} (${formatHeading(this.pendingApHdg)}°)</div>
        <div class="wp-confirm-row">
          <input id="ap-icao-input" type="text" maxlength="4" value="${suggested}" placeholder="${this.engine.map.secondarySuggestions.slice(0, 3).join(' / ')}" />
          <button type="button" class="wp-cancel-btn" id="ap-rot-l" title="Girar -15°">↺</button>
          <button type="button" class="wp-cancel-btn" id="ap-rot-r" title="Girar +15°">↻</button>
          <button type="submit" class="wp-save-btn">CREAR</button>
          <button type="button" class="wp-cancel-btn" id="ap-cancel-btn">✕</button>
        </div>
      `;
      form.querySelector('#ap-rot-l')?.addEventListener('click', () => {
        this.pendingApHdg = Math.round(normalizeHeading(this.pendingApHdg - 15));
        this.render();
      });
      form.querySelector('#ap-rot-r')?.addEventListener('click', () => {
        this.pendingApHdg = Math.round(normalizeHeading(this.pendingApHdg + 15));
        this.render();
      });
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const inp = form.querySelector('#ap-icao-input') as HTMLInputElement;
        if (!this.pendingApPos) return;
        const res = this.engine.buildSecondaryAirport(inp.value, this.pendingApPos, this.pendingApHdg);
        if (res.ok) {
          this.pendingApPos = null;
        } else {
          this.engine.addRadio('WARN', res.message);
        }
        this.render();
        this.onChanged();
      });
      form.querySelector('#ap-cancel-btn')?.addEventListener('click', () => {
        this.pendingApPos = null;
        this.render();
      });
      this.bodyEl.appendChild(form);
    }

    const listTitle = document.createElement('div');
    listTitle.className = 'drawer-section-title';
    listTitle.textContent = `AEROPUERTOS SECUNDARIOS (${this.engine.secondaryAirports.length}/3)`;
    this.bodyEl.appendChild(listTitle);

    if (this.engine.secondaryAirports.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'drawer-empty';
      empty.textContent = `Construye un aeropuerto alternativo en tierra firme para desviar vuelos si cae niebla en ${primary.icao}.`;
      this.bodyEl.appendChild(empty);
      return;
    }

    for (const ap of this.engine.secondaryAirports) {
      const wx = this.engine.getAirportWeatherStatus(ap);
      const rwy = ap.runways[0];
      const card = document.createElement('div');
      card.className = `airport-status-card secondary ${wx.canLand ? 'open' : 'closed'}`;
      card.innerHTML = `
        <div class="ap-card-top">
          <span class="ap-icao">${ap.icao} · RWY ${rwy.name}/${rwy.oppositeName}</span>
          <span class="ap-state-pill">${wx.canLand ? 'OPEN' : 'NIEBLA'}</span>
          <button type="button" class="drawer-del-btn" title="Clausurar (+50% reembolso)">✕</button>
        </div>
        <div class="ap-card-sub">HDG ${formatHeading(rwy.heading)}° · RVR ${wx.visibilityM >= 9000 ? '10+ km' : `${wx.visibilityM}m`} · Pago 80%</div>
      `;
      card.querySelector('.drawer-del-btn')?.addEventListener('click', () => {
        this.engine.removeSecondaryAirport(ap.icao);
        this.render();
        this.onChanged();
      });
      this.bodyEl.appendChild(card);
    }
  }

  // ================= WAYPOINTS TAB =================
  private renderWaypointsTab(): void {
    this.bodyEl.innerHTML = '';

    // Classic Endless ATC Mode: read-only authentic beacons list
    if (this.engine.airportMode === 'classic') {
      const fixes = this.engine.getVisibleFixes();
      const title = document.createElement('div');
      title.className = 'drawer-section-title';
      title.textContent = `BEACONS DEL ESPACIO AÉREO (${fixes.length})`;
      this.bodyEl.appendChild(title);

      const note = document.createElement('div');
      note.className = 'drawer-empty';
      note.style.marginBottom = '8px';
      note.textContent = 'Modo Control Clásico: los fijos y balizas del mapa real/importado son de solo lectura. Úsalos para DCT y Holds.';
      this.bodyEl.appendChild(note);

      for (const f of fixes) {
        const row = document.createElement('div');
        row.className = 'drawer-item-row';
        row.innerHTML = `
          <div class="drawer-item-main">
            <span class="drawer-item-name" style="color:#4ade80">◆ ${escapeHtml(f.id)}</span>
            <span class="drawer-item-sub">${f.kind} · ${f.pos.x.toFixed(1)}E, ${f.pos.y.toFixed(1)}N</span>
          </div>
        `;
        this.bodyEl.appendChild(row);
      }
      return;
    }

    const maxWps = this.engine.getMaxWaypoints();
    const unlocked = maxWps > 0;

    if (!unlocked) {
      const locked = document.createElement('div');
      locked.className = 'drawer-locked-box';
      locked.innerHTML = `
        <div class="locked-title">🔒 Waypoints bloqueados (0/0)</div>
        <p>Desbloquea <strong>Red de Waypoints I (10 WP)</strong> en el Tier 1 de Mejoras para empezar a colocar puntos propios donde quieras.</p>
        <button class="drawer-primary-btn" id="btn-wp-open-tech" type="button">ABRIR MEJORAS</button>
      `;
      locked.querySelector('#btn-wp-open-tech')?.addEventListener('click', () => this.onOpenTech());
      this.bodyEl.appendChild(locked);
      return;
    }

    const usedWps = this.engine.customFixes.length;
    const atLimit = usedWps >= maxWps;
    const maxLbl = Number.isFinite(maxWps) ? String(maxWps) : '∞';
    const placing = this.renderer.toolMode === 'place_waypoint';
    const placeBtn = document.createElement('button');
    placeBtn.type = 'button';
    placeBtn.disabled = !placing && atLimit;
    placeBtn.className = `drawer-primary-btn ${placing ? 'active-warn' : ''}`;
    placeBtn.textContent = placing
      ? '✕ CANCELAR COLOCACIÓN (clic en radar)'
      : atLimit
        ? `LÍMITE ALCANZADO (${usedWps}/${maxLbl}) · AMPLÍA EN MEJORAS`
        : `+ COLOCAR WAYPOINT (${usedWps}/${maxLbl} · ${this.engine.mode === 'sandbox' ? 'GRATIS' : `€${WAYPOINT_PLACE_COST_EUR}`})`;
    placeBtn.addEventListener('click', () => {
      if (this.renderer.toolMode === 'place_waypoint') {
        this.renderer.toolMode = 'normal';
      } else {
        this.pendingWpPos = null;
        this.renderer.toolMode = 'place_waypoint';
      }
      this.render();
    });
    this.bodyEl.appendChild(placeBtn);

    if (this.pendingWpPos) {
      const suggested = `WP${String(this.wpAutoCounter).padStart(2, '0')}`;
      const form = document.createElement('form');
      form.className = 'wp-confirm-box';
      form.innerHTML = `
        <div class="wp-confirm-title">Nuevo Waypoint (${this.pendingWpPos.x.toFixed(1)}E, ${this.pendingWpPos.y.toFixed(1)}N)</div>
        <div class="wp-confirm-row">
          <input id="wp-name-input" type="text" maxlength="6" value="${suggested}" placeholder="Ej: COSTA" />
          <button type="submit" class="wp-save-btn">CREAR</button>
          <button type="button" class="wp-cancel-btn" id="wp-cancel-btn">✕</button>
        </div>
      `;
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const inp = form.querySelector('#wp-name-input') as HTMLInputElement;
        if (!this.pendingWpPos) return;
        const res = this.engine.addCustomWaypoint(inp.value, this.pendingWpPos);
        if (res.ok) {
          this.wpAutoCounter += 1;
          this.pendingWpPos = null;
        } else {
          this.engine.addRadio('WARN', res.message);
        }
        this.render();
        this.onChanged();
      });
      form.querySelector('#wp-cancel-btn')?.addEventListener('click', () => {
        this.pendingWpPos = null;
        this.render();
      });
      this.bodyEl.appendChild(form);
    }

    const listTitle = document.createElement('div');
    listTitle.className = 'drawer-section-title';
    listTitle.textContent = `TUS WAYPOINTS (${this.engine.customFixes.length})`;
    this.bodyEl.appendChild(listTitle);

    if (this.engine.customFixes.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'drawer-empty';
      empty.textContent = 'Todavía no has colocado ningún waypoint propio. Úsalos para DCT, Holds o construir STAR/SID.';
      this.bodyEl.appendChild(empty);
      return;
    }

    for (const wp of this.engine.customFixes) {
      const row = document.createElement('div');
      row.className = 'drawer-item-row';
      row.innerHTML = `
        <div class="drawer-item-main">
          <span class="drawer-item-name" style="color:#fbbf24">◆ ${wp.id}</span>
          <span class="drawer-item-sub">${wp.pos.x.toFixed(1)} NM E · ${wp.pos.y.toFixed(1)} NM N</span>
        </div>
        <button type="button" class="drawer-del-btn" title="Retirar waypoint (+50% reembolso)">✕</button>
      `;
      row.querySelector('.drawer-del-btn')?.addEventListener('click', () => {
        this.engine.removeCustomWaypoint(wp.id);
        this.render();
        this.onChanged();
      });
      this.bodyEl.appendChild(row);
    }
  }

  // ================= SID / STAR ROUTES TAB =================
  private renderRoutesTab(): void {
    const hasStar = this.engine.hasTech('star_routes');
    const hasSid = this.engine.hasTech('sid_routes');
    this.bodyEl.innerHTML = '';

    if (!hasStar && !hasSid) {
      const locked = document.createElement('div');
      locked.className = 'drawer-locked-box';
      locked.innerHTML = `
        <div class="locked-title">🔒 Editor SID / STAR bloqueado</div>
        <p>Investiga <strong>Rutas de Llegada (STAR)</strong> y <strong>Rutas de Salida (SID)</strong> en el árbol de Mejoras para automatizar tus flujos.</p>
        <button class="drawer-primary-btn" id="btn-rte-open-tech" type="button">ABRIR ÁRBOL DE MEJORAS</button>
      `;
      locked.querySelector('#btn-rte-open-tech')?.addEventListener('click', () => this.onOpenTech());
      this.bodyEl.appendChild(locked);
      return;
    }

    if (!this.isEditingDraft) {
      const btnRow = document.createElement('div');
      btnRow.className = 'drawer-btn-pair';

      const btnStar = document.createElement('button');
      btnStar.type = 'button';
      btnStar.className = 'drawer-primary-btn';
      btnStar.disabled = !hasStar;
      btnStar.textContent = hasStar ? '+ NUEVA STAR' : '🔒 STAR';
      btnStar.addEventListener('click', () => this.beginDraft('STAR'));

      const btnSid = document.createElement('button');
      btnSid.type = 'button';
      btnSid.className = 'drawer-primary-btn pink';
      btnSid.disabled = !hasSid;
      btnSid.textContent = hasSid ? '+ NUEVA SID' : '🔒 SID';
      btnSid.addEventListener('click', () => this.beginDraft('SID'));

      btnRow.appendChild(btnStar);
      btnRow.appendChild(btnSid);
      this.bodyEl.appendChild(btnRow);
    } else {
      this.renderDraftEditor();
    }

    const listTitle = document.createElement('div');
    listTitle.className = 'drawer-section-title';
    listTitle.textContent = `RUTAS GUARDADAS (${this.engine.customRoutes.length})`;
    this.bodyEl.appendChild(listTitle);

    if (this.engine.customRoutes.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'drawer-empty';
      empty.textContent = 'Crea una STAR (llegada → ILS) o una SID (despegue → salida) haciendo clic sobre waypoints en el radar.';
      this.bodyEl.appendChild(empty);
      return;
    }

    const selectedAc = this.engine.getAircraftById(this.engine.selectedAircraftId);

    for (const rte of this.engine.customRoutes) {
      const rwy = this.engine.getRunwayById(rte.runwayId);
      const canAssign =
        selectedAc &&
        this.engine.isControllable(selectedAc) &&
        ((rte.kind === 'STAR' && selectedAc.operation === 'ARR') ||
          (rte.kind === 'SID' && selectedAc.operation === 'DEP'));

      const card = document.createElement('div');
      card.className = `route-card ${rte.kind.toLowerCase()}`;
      const isClassic = this.engine.airportMode === 'classic';
      card.innerHTML = `
        <div class="route-card-top">
          <span class="route-kind-tag">${rte.kind}</span>
          <span class="route-name">${escapeHtml(rte.name)}</span>
          <span class="route-rwy">${escapeHtml(this.engine.getRunwayShortLabel(rwy))}</span>
          ${isClassic ? '' : '<button type="button" class="drawer-del-btn" title="Eliminar ruta">✕</button>'}
        </div>
        <div class="route-legs-line">${rte.legs.map((l) => `${escapeHtml(l.fixId)}${l.altitudeFt ? `(${Math.round(l.altitudeFt / 100)})` : ''}`).join(' → ')}${rte.kind === 'STAR' ? ` → ${this.engine.hasIls() ? 'ILS' : 'VIS'} ${escapeHtml(rwy.name)}` : ''}</div>
        ${rte.autoFixId ? `<div class="route-auto-tag">⚡ Auto-asignar vía ${escapeHtml(rte.autoFixId)}</div>` : ''}
      `;

      if (canAssign) {
        const assignBtn = document.createElement('button');
        assignBtn.type = 'button';
        assignBtn.className = 'route-assign-btn';
        assignBtn.textContent = `ASIGNAR A ${selectedAc.callsign}`;
        assignBtn.addEventListener('click', () => {
          this.engine.assignRoute(selectedAc, rte.id);
          this.onChanged();
          this.render();
        });
        card.appendChild(assignBtn);
      }

      card.querySelector('.drawer-del-btn')?.addEventListener('click', () => {
        this.engine.removeCustomRoute(rte.id);
        this.render();
        this.onChanged();
      });
      this.bodyEl.appendChild(card);
    }
  }

  private beginDraft(kind: 'STAR' | 'SID'): void {
    this.draftKind = kind;
    this.draftName = '';
    this.draftRunwayId =
      kind === 'SID'
        ? this.engine.getDefaultDepartureRunway().id
        : this.engine.getActiveRunway().id;
    this.draftAutoFixId = '';
    this.draftLegs = [];
    this.isEditingDraft = true;
    this.renderer.toolMode = 'route_pick';
    this.syncDraftPreview();
    this.render();
  }

  private renderDraftEditor(): void {
    const activeRunways = this.engine.getActiveRunways();
    const visibleFixes = this.engine.getVisibleFixes();
    const autoCandidates = visibleFixes.filter((f) =>
      this.draftKind === 'STAR'
        ? f.kind === 'ENTRY' || f.kind === 'CUSTOM'
        : f.kind === 'EXIT' || f.kind === 'CUSTOM'
    );

    const box = document.createElement('div');
    box.className = 'draft-editor-box';
    box.innerHTML = `
      <div class="draft-head">
        <span>CREANDO ${this.draftKind}</span>
        <button type="button" class="drawer-del-btn" id="draft-cancel">✕</button>
      </div>
      <div class="draft-hint">Haz clic en waypoints/fijos en el radar para añadir tramos en orden.</div>
      <div class="draft-field-row">
        <input id="draft-name" type="text" maxlength="12" value="${this.draftName}" placeholder="Nombre (ej: MATAR1A)" />
        <select id="draft-rwy">
          ${activeRunways.map((r) => `<option value="${r.id}" ${r.id === this.draftRunwayId ? 'selected' : ''}>${this.engine.getRunwayShortLabel(r)}</option>`).join('')}
        </select>
      </div>
      <div class="draft-field-row">
        <select id="draft-auto">
          <option value="">Asignación manual</option>
          ${autoCandidates.map((f) => `<option value="${f.id}" ${f.id === this.draftAutoFixId ? 'selected' : ''}>⚡ Auto ${this.draftKind === 'STAR' ? 'entrando' : 'saliendo'} ${f.id}</option>`).join('')}
        </select>
      </div>
      <div class="draft-legs-list" id="draft-legs-list"></div>
      <div class="draft-footer">
        <button type="button" class="drawer-primary-btn" id="draft-save">GUARDAR ${this.draftKind}</button>
      </div>
    `;

    const nameInput = box.querySelector('#draft-name') as HTMLInputElement;
    nameInput.addEventListener('input', () => {
      this.draftName = nameInput.value.toUpperCase();
    });

    const rwySelect = box.querySelector('#draft-rwy') as HTMLSelectElement;
    rwySelect.addEventListener('change', () => {
      this.draftRunwayId = rwySelect.value;
      this.syncDraftPreview();
    });

    const autoSelect = box.querySelector('#draft-auto') as HTMLSelectElement;
    autoSelect.addEventListener('change', () => {
      this.draftAutoFixId = autoSelect.value;
    });

    const legsList = box.querySelector('#draft-legs-list')!;
    if (this.draftLegs.length === 0) {
      legsList.innerHTML = `<div class="drawer-empty">Ningún tramo añadido aún. Haz clic en los puntos del radar...</div>`;
    } else {
      this.draftLegs.forEach((leg, idx) => {
        const legEl = document.createElement('div');
        legEl.className = 'draft-leg-row';
        legEl.innerHTML = `
          <span class="leg-num">${idx + 1}</span>
          <span class="leg-fix">${leg.fixId}</span>
          <input class="leg-alt-inp" type="number" step="500" min="2000" max="14000" value="${leg.altitudeFt ?? ''}" placeholder="Alt" title="Altitud objetivo (ft)" />
          <button type="button" class="drawer-del-btn">✕</button>
        `;
        const altInp = legEl.querySelector('.leg-alt-inp') as HTMLInputElement;
        altInp.addEventListener('change', () => {
          const v = Number(altInp.value);
          leg.altitudeFt = v > 0 ? v : undefined;
          this.syncDraftPreview();
        });
        legEl.querySelector('.drawer-del-btn')?.addEventListener('click', () => {
          this.draftLegs.splice(idx, 1);
          this.syncDraftPreview();
          this.render();
        });
        legsList.appendChild(legEl);
      });
    }

    box.querySelector('#draft-cancel')?.addEventListener('click', () => {
      this.stopActiveTools();
      this.render();
    });

    box.querySelector('#draft-save')?.addEventListener('click', () => {
      const res = this.engine.addCustomRoute({
        name: this.draftName || `${this.draftKind}${this.engine.customRoutes.length + 1}`,
        kind: this.draftKind,
        runwayId: this.draftRunwayId,
        legs: this.draftLegs.map((l) => ({ ...l })),
        autoFixId: this.draftAutoFixId || undefined,
      });
      if (!res.ok) {
        this.engine.addRadio('WARN', res.message);
        return;
      }
      this.stopActiveTools();
      this.render();
      this.onChanged();
    });

    this.bodyEl.appendChild(box);
  }
}
