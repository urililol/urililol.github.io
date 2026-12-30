import type { GroundNode, GroundSnapMode, Vec2, WakeCategory } from '../types';
import type { SimulationEngine } from '../sim/engine';
import type { RadarRenderer, RadarToolMode } from '../render/radarRenderer';
import {
  RAPID_EXIT_COST_EUR,
  RUNWAY_BUILD_SPECS,
  STAND_COSTS,
  TAXIWAY_COSTS,
  TERMINAL_COSTS,
} from '../ground/groundNetwork';
import { formatHeading } from '../sim/math';

export class GroundBuilderPanel {
  private panelEl: HTMLElement;
  private bodyEl: HTMLElement;
  private statsEl: HTMLElement;
  private tabBuildBtn: HTMLButtonElement;
  private tabRoutesBtn: HTMLButtonElement;

  private engine: SimulationEngine;
  private renderer: RadarRenderer;
  private onChanged: () => void;
  private onOpenTech?: () => void;

  private activeTab: 'build' | 'ground_routes' = 'build';
  private draftRunwayNodeId = '';
  private draftRouteName = '';
  private lastPeriodicSig = '';

  constructor(
    engine: SimulationEngine,
    renderer: RadarRenderer,
    onChanged: () => void,
    onOpenTech?: () => void
  ) {
    this.engine = engine;
    this.renderer = renderer;
    this.onChanged = onChanged;
    this.onOpenTech = onOpenTech;

    this.panelEl = this.getEl('ground-builder-panel');
    this.bodyEl = this.getEl('ground-builder-body');
    this.statsEl = this.getEl('ground-builder-stats');
    this.tabBuildBtn = this.getEl('gb-tab-build') as HTMLButtonElement;
    this.tabRoutesBtn = this.getEl('gb-tab-routes') as HTMLButtonElement;

    this.getEl('ground-builder-close').addEventListener('click', () => this.close());
    this.tabBuildBtn.addEventListener('click', () => {
      this.activeTab = 'build';
      this.stopTools();
      this.render();
    });
    this.tabRoutesBtn.addEventListener('click', () => {
      this.activeTab = 'ground_routes';
      this.stopTools();
      this.render();
    });
  }

  private getEl(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing #${id}`);
    return el;
  }

  public isOpen(): boolean {
    return !this.panelEl.classList.contains('hidden');
  }

  public open(): void {
    this.panelEl.classList.remove('hidden');
    this.render();
  }

  public close(): void {
    this.stopTools();
    this.panelEl.classList.add('hidden');
    this.onChanged();
  }

  public stopTools(): void {
    this.renderer.taxiAnchorPos = null;
    this.renderer.draftGroundRouteNodeIds = [];
    if (this.renderer.isGroundToolActive()) {
      this.renderer.toolMode = 'normal';
    }
  }

  private setTool(mode: RadarToolMode): void {
    this.renderer.taxiAnchorPos = null;
    this.renderer.draftGroundRouteNodeIds = [];
    this.renderer.toolMode = this.renderer.toolMode === mode ? 'normal' : mode;
    this.render();
    this.onChanged();
  }

  /** Handle clicks on canvas when any ground_* tool is active */
  public handleCanvasClick(worldPos: Vec2, snappedNode: GroundNode | null): void {
    const mode = this.renderer.toolMode;
    const cfg = this.renderer.groundConfig;

    if (mode === 'ground_taxiway') {
      const pt = snappedNode ? snappedNode.pos : worldPos;
      if (!this.renderer.taxiAnchorPos) {
        // Check validity of starting point (allow normal runway tip attachment too!)
        if (!snappedNode) {
          const rwyAtt = this.engine.ground.checkNormalRunwayAttachment(pt, this.engine.map.airports[0]);
          if (!rwyAtt.valid) {
            this.engine.addRadio('WARN', rwyAtt.reason ?? 'Punto de inicio no válido.');
            return;
          }
          if (!rwyAtt.attachRunway) {
            const check = this.engine.ground.checkBuildLocation(pt, this.engine.map);
            if (!check.valid) {
              this.engine.addRadio('WARN', `Inicio inválido: ${check.reason}.`);
              return;
            }
          }
        }
        this.renderer.taxiAnchorPos = { ...pt };
      } else {
        const res = this.engine.buildTaxiwaySegment(
          this.renderer.taxiAnchorPos,
          pt,
          cfg.taxiOneWay,
          cfg.taxiCategory
        );
        if (res.ok) {
          // Chain continuously from the snapped end point!
          this.renderer.taxiAnchorPos = { ...pt };
        } else {
          this.engine.addRadio('WARN', res.message);
        }
      }
      this.render();
      this.onChanged();
      return;
    }

    if (mode === 'ground_rapid_exit') {
      const res = this.engine.buildRapidExitAt(worldPos, cfg.taxiCategory);
      if (!res.ok) this.engine.addRadio('WARN', res.message);
      this.render();
      this.onChanged();
      return;
    }

    if (mode === 'ground_stand') {
      const res = this.engine.buildStandAt(worldPos, cfg.placementHeadingDeg, cfg.standCategory);
      if (!res.ok) this.engine.addRadio('WARN', res.message);
      this.render();
      this.onChanged();
      return;
    }

    if (mode === 'ground_terminal') {
      const res = this.engine.buildTerminalAt(worldPos, cfg.terminalTier, cfg.placementHeadingDeg);
      if (!res.ok) this.engine.addRadio('WARN', res.message);
      this.render();
      this.onChanged();
      return;
    }

    if (mode === 'ground_runway') {
      const res = this.engine.buildPhysicalRunwayAt(
        worldPos,
        cfg.placementHeadingDeg,
        cfg.runwayCategory
      );
      if (!res.ok) this.engine.addRadio('WARN', res.message);
      this.render();
      this.onChanged();
      return;
    }

    if (mode === 'ground_flip') {
      const res = this.engine.flipOrRemoveGroundAt(worldPos, 'flip');
      if (!res.ok) this.engine.addRadio('WARN', res.message);
      this.render();
      this.onChanged();
      return;
    }

    if (mode === 'ground_delete') {
      const res = this.engine.flipOrRemoveGroundAt(worldPos, 'delete');
      if (!res.ok) this.engine.addRadio('WARN', res.message);
      this.render();
      this.onChanged();
      return;
    }

    if (mode === 'ground_route') {
      if (!snappedNode) {
        this.engine.addRadio('WARN', 'Haz clic sobre un nodo de pista o de taxiway para añadirlo a la ruta.');
        return;
      }
      const list = this.renderer.draftGroundRouteNodeIds;
      if (list[list.length - 1] !== snappedNode.id) {
        list.push(snappedNode.id);
        if (
          !this.draftRunwayNodeId &&
          (snappedNode.kind === 'runway_exit' || snappedNode.kind === 'runway_entry')
        ) {
          this.draftRunwayNodeId = snappedNode.id;
        }
      }
      this.render();
    }
  }

  public refreshPeriodic(): void {
    const standStats = this.engine.ground.getStandStats();
    const groundAcs = this.engine.aircraft.filter((a) => this.engine.isGroundStatus(a.status));
    this.statsEl.textContent = `Stands ${standStats.free}/${standStats.total} libres · Term ${this.engine.ground.terminals.length} · En tierra ${groundAcs.length}`;

    // Never tear down the DOM while the user is typing in an input or drafting ground routes
    const active = document.activeElement;
    if (active && this.panelEl.contains(active) && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
      return;
    }
    if (this.activeTab === 'ground_routes') return;

    // Zero-churn dirty check: only re-render when ground state or active tool/config actually changed!
    const acSig = groundAcs
      .map((a) => `${a.id}:${a.status}:${Math.ceil(a.ground?.turnaroundRemainingSec ?? 0)}:${a.ground?.waitingReason ?? ''}`)
      .join(',');
    const cfg = this.renderer.groundConfig;
    const sig = `${this.renderer.toolMode}|${cfg.snapMode}|${cfg.snapToRunwayAxis}|${this.engine.hasTech('rapid_exit')}|${this.engine.canBuildHeavyGround()}|${this.engine.map.airports[0].runways.length}|${this.engine.getMaxPrimaryRunways()}|${standStats.free}/${standStats.total}|${this.engine.ground.terminals.length}|${acSig}`;
    if (sig === this.lastPeriodicSig) return;
    this.lastPeriodicSig = sig;
    this.renderBuildTab();
  }

  public render(): void {
    const standStats = this.engine.ground.getStandStats();
    const groundPlanes = this.engine.aircraft.filter((a) => this.engine.isGroundStatus(a.status)).length;
    this.statsEl.textContent = `Stands ${standStats.free}/${standStats.total} libres · Term ${this.engine.ground.terminals.length} · En tierra ${groundPlanes}`;

    this.tabBuildBtn.classList.toggle('active', this.activeTab === 'build');
    this.tabRoutesBtn.classList.toggle('active', this.activeTab === 'ground_routes');

    if (this.activeTab === 'build') {
      this.renderBuildTab();
    } else {
      this.renderGroundRoutesTab();
    }
  }

  private renderBuildTab(): void {
    const mode = this.renderer.toolMode;
    const cfg = this.renderer.groundConfig;
    const isFree = this.engine.mode === 'sandbox';

    this.bodyEl.innerHTML = '';

    // 1. Tool grid (includes dedicated ⚡ RET 30° Rapid Exit tool!)
    const hasRetTech = this.engine.hasTech('rapid_exit');
    const grid = document.createElement('div');
    grid.className = 'gb-tool-grid';
    const tools: { mode: RadarToolMode; icon: string; label: string; locked?: boolean }[] = [
      { mode: 'ground_taxiway', icon: '🛣️', label: 'Taxiway' },
      { mode: 'ground_rapid_exit', icon: hasRetTech ? '⚡' : '🔒', label: 'RET 30°', locked: !hasRetTech },
      { mode: 'ground_stand', icon: '🅿️', label: 'Stand' },
      { mode: 'ground_terminal', icon: '🏢', label: 'Terminal' },
      { mode: 'ground_runway', icon: '🛫', label: 'Pista' },
      { mode: 'ground_flip', icon: '⇄', label: 'Invertir →' },
      { mode: 'ground_delete', icon: '🗑', label: 'Demoler' },
    ];

    for (const t of tools) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `gb-tool-btn ${mode === t.mode ? 'active' : ''} ${t.locked ? 'locked' : ''}`;
      btn.dataset.gbTool = t.mode;
      btn.innerHTML = `<span>${t.icon}</span><span>${t.label}</span>`;
      btn.addEventListener('click', () => {
        if (t.locked) {
          this.engine.addRadio('WARN', 'Desbloquea "Salidas Rápidas RET (30°)" en Tier 1 de MEJORAS.');
          this.onOpenTech?.();
          return;
        }
        this.setTool(t.mode);
      });
      grid.appendChild(btn);
    }
    this.bodyEl.appendChild(grid);

    // 1b. CAD Precision Snap Bar (90° Orthogonal / 45° / Free + Runway-Axis Alignment!)
    const snapBar = document.createElement('div');
    snapBar.className = 'gb-snap-bar';
    snapBar.innerHTML = `
      <div class="gb-snap-row">
        <span class="gb-snap-lbl">SNAP</span>
        <div class="gb-snap-pills" id="gb-snap-modes"></div>
        <button type="button" class="gb-pill axis-btn ${cfg.snapToRunwayAxis ? 'active' : ''}" id="gb-axis-toggle" title="Alinear ángulos 90°/45° al rumbo de la pista principal">📐 Pista</button>
      </div>
    `;
    const snapModesEl = snapBar.querySelector('#gb-snap-modes')!;
    const snapOpts: { id: GroundSnapMode; lbl: string }[] = [
      { id: '90', lbl: '90°' },
      { id: '45', lbl: '45°' },
      { id: 'free', lbl: 'Libre' },
    ];
    for (const so of snapOpts) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `gb-pill ${cfg.snapMode === so.id ? 'active' : ''}`;
      b.textContent = so.lbl;
      b.addEventListener('click', () => {
        cfg.snapMode = so.id;
        this.render();
      });
      snapModesEl.appendChild(b);
    }
    snapBar.querySelector('#gb-axis-toggle')?.addEventListener('click', () => {
      cfg.snapToRunwayAxis = !cfg.snapToRunwayAxis;
      this.render();
    });
    this.bodyEl.appendChild(snapBar);

    // 2. Context options box for active tool
    const opts = document.createElement('div');
    opts.className = 'gb-options-box';

    if (mode === 'ground_taxiway') {
      opts.innerHTML = `
        <div class="gb-opt-title">ANCHURA DE TAXIWAY (CATEGORÍA)</div>
        <div class="gb-pill-row" id="gb-tw-cats"></div>
        <div class="gb-opt-title" style="margin-top:8px;">SENTIDO DE CIRCULACIÓN</div>
        <div class="gb-pill-row" id="gb-tw-dir"></div>
        <div class="gb-hint"><strong>Snap ${cfg.snapMode === 'free' ? 'Libre' : `${cfg.snapMode}°`}${cfg.snapToRunwayAxis ? ' (eje pista)' : ''}:</strong> conecta nodos a 90°/45° con curvas automáticas. Salidas normales de pista solo en la punta (≥82%). Clic dcho corta el trazo.</div>
      `;
      const catRow = opts.querySelector('#gb-tw-cats')!;
      const canHeavy = this.engine.canBuildHeavyGround();
      (['LIGHT', 'MEDIUM', 'HEAVY'] as WakeCategory[]).forEach((c) => {
        const locked = c === 'HEAVY' && !canHeavy;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `gb-pill ${cfg.taxiCategory === c ? 'active' : ''}`;
        b.textContent = `${locked ? '🔒 ' : ''}${c[0]} (${isFree ? '€0' : `€${TAXIWAY_COSTS[c]}`})`;
        b.addEventListener('click', () => {
          if (locked) {
            this.engine.addRadio('WARN', 'Desbloquea "Infraestructura Ancha Heavy" (Tier 2) en MEJORAS.');
            this.onOpenTech?.();
            return;
          }
          cfg.taxiCategory = c;
          this.render();
        });
        catRow.appendChild(b);
      });
      const dirRow = opts.querySelector('#gb-tw-dir')!;
      [
        { label: '→ Unidireccional', val: true },
        { label: '↔ Doble', val: false },
      ].forEach((d) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `gb-pill ${cfg.taxiOneWay === d.val ? 'active' : ''}`;
        b.textContent = d.label;
        b.addEventListener('click', () => { cfg.taxiOneWay = d.val; this.render(); });
        dirRow.appendChild(b);
      });
    } else if (mode === 'ground_rapid_exit') {
      const canHeavy = this.engine.canBuildHeavyGround();
      opts.innerHTML = `
        <div class="gb-opt-title">⚡ SALIDA RÁPIDA RET (30° · MITAD DE PISTA)</div>
        <div class="gb-pill-row" id="gb-ret-cats"></div>
        <div class="gb-hint">Pasa el ratón por la <strong>zona verde central (42%–78%)</strong> de una pista y haz clic hacia el lado de tu taxiway paralela. Se acopla automáticamente a 30° con luces ICAO verde/amarillo y permite desalojar a 50 kt (ocupación 8 s).</div>
      `;
      const catRow = opts.querySelector('#gb-ret-cats')!;
      (['LIGHT', 'MEDIUM', 'HEAVY'] as WakeCategory[]).forEach((c) => {
        const locked = c === 'HEAVY' && !canHeavy;
        const cCost = Math.round(RAPID_EXIT_COST_EUR * (c === 'HEAVY' ? 1.45 : c === 'LIGHT' ? 0.75 : 1.0));
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `gb-pill ${cfg.taxiCategory === c ? 'active' : ''}`;
        b.textContent = `${locked ? '🔒 ' : ''}${c[0]} (${isFree ? '€0' : `€${cCost}`})`;
        b.addEventListener('click', () => {
          if (locked) {
            this.engine.addRadio('WARN', 'Desbloquea "Infraestructura Ancha Heavy" (Tier 2) en MEJORAS.');
            this.onOpenTech?.();
            return;
          }
          cfg.taxiCategory = c;
          this.render();
        });
        catRow.appendChild(b);
      });
    } else if (mode === 'ground_stand') {
      opts.innerHTML = `
        <div class="gb-opt-title">TAMAÑO DE STAND (PUERTA)</div>
        <div class="gb-pill-row" id="gb-st-cats"></div>
        <div class="gb-hint">Colócalo cerca de una Terminal (+10% ingresos y embarque rápido) y conéctalo con taxiways compatibles.</div>
      `;
      const catRow = opts.querySelector('#gb-st-cats')!;
      const canHeavy = this.engine.canBuildHeavyGround();
      (['LIGHT', 'MEDIUM', 'HEAVY'] as WakeCategory[]).forEach((c) => {
        const locked = c === 'HEAVY' && !canHeavy;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `gb-pill ${cfg.standCategory === c ? 'active' : ''}`;
        b.textContent = `${locked ? '🔒 ' : ''}${c} (${isFree ? '€0' : `€${STAND_COSTS[c]}`})`;
        b.addEventListener('click', () => {
          if (locked) {
            this.engine.addRadio('WARN', 'Desbloquea "Infraestructura Ancha Heavy" (Tier 2) en MEJORAS.');
            this.onOpenTech?.();
            return;
          }
          cfg.standCategory = c;
          this.render();
        });
        catRow.appendChild(b);
      });
    } else if (mode === 'ground_terminal') {
      const mapObstacles = [
        this.engine.map.rivers[0]?.name,
        ...this.engine.map.restrictedZones.filter((z) => z.kind === 'nature').slice(0, 2).map((z) => z.name),
      ].filter(Boolean);
      const obstacleHint =
        mapObstacles.length > 0
          ? `Respeta ${mapObstacles.join(' y ')}.`
          : 'Respeta zonas protegidas y límites del aeropuerto.';
      opts.innerHTML = `
        <div class="gb-opt-title">EDIFICIO DE TERMINAL (EXTERIOR)</div>
        <div class="gb-pill-row" id="gb-term-tiers"></div>
        <div class="gb-rot-row">
          <span>Orientación: ${formatHeading(cfg.placementHeadingDeg)}°</span>
          <div>
            <button type="button" class="wp-cancel-btn" id="gb-rot-l">↺</button>
            <button type="button" class="wp-cancel-btn" id="gb-rot-r">↻</button>
          </div>
        </div>
        <div class="gb-hint">Acelera el embarque y conecta fingers telescópicos a stands cercanos (+10% ingresos). ${obstacleHint}</div>
      `;
      const tierRow = opts.querySelector('#gb-term-tiers')!;
      (['regional', 'main'] as const).forEach((t) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `gb-pill ${cfg.terminalTier === t ? 'active' : ''}`;
        b.textContent = `${t === 'main' ? 'Principal' : 'Regional'} (${isFree ? '€0' : `€${TERMINAL_COSTS[t]}`})`;
        b.addEventListener('click', () => { cfg.terminalTier = t; this.render(); });
        tierRow.appendChild(b);
      });
      opts.querySelector('#gb-rot-l')?.addEventListener('click', () => { this.renderer.rotatePlacement(-15); this.render(); });
      opts.querySelector('#gb-rot-r')?.addEventListener('click', () => { this.renderer.rotatePlacement(15); this.render(); });
    } else if (mode === 'ground_runway') {
      const curRwys = this.engine.map.airports[0].runways.length;
      const maxRwys = this.engine.getMaxPrimaryRunways();
      const canHeavy = this.engine.canBuildHeavyGround();
      opts.innerHTML = `
        <div class="gb-opt-title">PISTAS CONSTRUIDAS: ${curRwys} / ${maxRwys}</div>
        <div class="gb-pill-col" id="gb-rwy-cats"></div>
        <div class="gb-rot-row">
          <span>Rumbo: ${formatHeading(cfg.placementHeadingDeg)}° · Viento ${formatHeading(this.engine.wind.fromDeg)}°</span>
          <div>
            <button type="button" class="wp-cancel-btn" id="gb-rot-l">↺</button>
            <button type="button" class="wp-cancel-btn" id="gb-rot-r">↻</button>
          </div>
        </div>
        <div class="gb-hint">${
          curRwys >= maxRwys
            ? 'Has alcanzado el límite de pistas. Desbloquea "+1 Pista" (Tier 2/3/4) en MEJORAS para añadir más.'
            : 'Coloca tu pista manualmente donde quieras. Puedes cruzar otra pista (≥20°) con [Q]/[E].'
        }</div>
      `;
      const col = opts.querySelector('#gb-rwy-cats')!;
      (['LIGHT', 'MEDIUM', 'HEAVY'] as WakeCategory[]).forEach((c) => {
        const spec = RUNWAY_BUILD_SPECS[c];
        const locked = c === 'HEAVY' && !canHeavy;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `gb-pill ${cfg.runwayCategory === c ? 'active' : ''}`;
        b.textContent = `${locked ? '🔒 ' : ''}${spec.label} · ${isFree ? 'GRATIS' : `€${spec.cost.toLocaleString('es-ES')}`}`;
        b.addEventListener('click', () => {
          if (locked) {
            this.engine.addRadio('WARN', 'Desbloquea "Infraestructura Ancha Heavy" (Tier 2) en MEJORAS.');
            this.onOpenTech?.();
            return;
          }
          cfg.runwayCategory = c;
          this.render();
        });
        col.appendChild(b);
      });
      opts.querySelector('#gb-rot-l')?.addEventListener('click', () => { this.renderer.rotatePlacement(-15); this.render(); });
      opts.querySelector('#gb-rot-r')?.addEventListener('click', () => { this.renderer.rotatePlacement(15); this.render(); });
    } else {
      const icao = this.engine.map.icao;
      const reserves = this.engine.map.restrictedZones
        .filter((z) => z.kind === 'nature')
        .slice(0, 2)
        .map((z) => z.name)
        .join(', ');
      const river = this.engine.map.rivers[0]?.name;
      opts.innerHTML = `
        <div class="gb-hint">
          Selecciona una herramienta arriba para ampliar <strong>${icao}</strong>.<br/><br/>
          <strong>Zonas prohibidas:</strong> ${[river, reserves, this.engine.map.isIsland || this.engine.map.seaPolygon.length ? 'Mar Mediterráneo' : ''].filter(Boolean).join(', ')}.<br/><br/>
          Los aviones <strong>ruedan solos</strong> usando tus taxiways unidireccionales y stands conectados.
        </div>
      `;
    }

    this.bodyEl.appendChild(opts);

    // 3. Live Ground Queue Status (useful feedback!)
    const groundAcs = this.engine.aircraft.filter((a) => this.engine.isGroundStatus(a.status));
    if (groundAcs.length > 0) {
      const sec = document.createElement('div');
      sec.className = 'drawer-section-title';
      sec.textContent = `OPERACIONES EN TIERRA (${groundAcs.length})`;
      this.bodyEl.appendChild(sec);

      for (const ac of groundAcs) {
        const row = document.createElement('div');
        row.className = 'drawer-item-row';
        const stTxt =
          ac.status === 'AT_STAND'
            ? `Embarcando (${Math.ceil(ac.ground?.turnaroundRemainingSec ?? 0)}s)`
            : ac.status === 'TAXI_IN'
              ? `Rodando a stand`
              : ac.status === 'TAXI_OUT'
                ? `Rodando a cabecera`
                : ac.status === 'READY_DEP'
                  ? `Listo en cabecera`
                  : 'Frenando en pista';
        row.innerHTML = `
          <div class="drawer-item-main">
            <span class="drawer-item-name">${ac.callsign} <span style="opacity:.6">${ac.aircraftType}</span></span>
            <span class="drawer-item-sub" style="color:${ac.ground?.waitingReason ? '#fca5a5' : '#94a3b8'}">${ac.ground?.waitingReason ?? stTxt}</span>
          </div>
        `;
        this.bodyEl.appendChild(row);
      }
    }
  }

  private renderGroundRoutesTab(): void {
    this.bodyEl.innerHTML = '';
    const isPicking = this.renderer.toolMode === 'ground_route';
    const rwyNodes = this.engine.ground.nodes.filter(
      (n) => n.kind === 'runway_exit' || n.kind === 'runway_entry'
    );

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = `drawer-primary-btn ${isPicking ? 'active-warn' : ''}`;
    toggleBtn.textContent = isPicking
      ? '✕ CANCELAR TRAZADO'
      : '+ NUEVA RUTA DE RODAJE POR WAYPOINT';
    toggleBtn.addEventListener('click', () => {
      if (isPicking) {
        this.stopTools();
      } else {
        this.renderer.draftGroundRouteNodeIds = [];
        this.draftRunwayNodeId = rwyNodes[0]?.id ?? '';
        this.draftRouteName = '';
        this.renderer.toolMode = 'ground_route';
      }
      this.render();
    });
    this.bodyEl.appendChild(toggleBtn);

    if (isPicking) {
      const box = document.createElement('div');
      box.className = 'draft-editor-box';
      const labels = this.renderer.draftGroundRouteNodeIds
        .map((id) => this.engine.ground.getNodeById(id)?.label ?? id)
        .join(' → ');

      box.innerHTML = `
        <div class="draft-head"><span>TRAZANDO RUTA DE TIERRA</span></div>
        <div class="draft-hint">Haz clic primero en el waypoint de pista (ej: <code>24R-EX1</code> o <code>24R-THR</code>) y luego en los nodos de taxiway en orden.</div>
        <div class="draft-field-row">
          <input id="gr-name" type="text" maxlength="14" value="${this.draftRouteName}" placeholder="Nombre (ej: SALIDA NORTE)" />
        </div>
        <div class="route-legs-line" style="min-height:22px">${labels || 'Haz clic en los nodos del aeropuerto...'}</div>
        <div class="drawer-btn-pair">
          <button type="button" class="drawer-primary-btn green" id="gr-save">GUARDAR RUTA</button>
          <button type="button" class="drawer-primary-btn" id="gr-clear">LIMPIAR</button>
        </div>
      `;

      const nameInp = box.querySelector('#gr-name') as HTMLInputElement;
      nameInp.addEventListener('input', () => { this.draftRouteName = nameInp.value.toUpperCase(); });

      box.querySelector('#gr-clear')?.addEventListener('click', () => {
        this.renderer.draftGroundRouteNodeIds = [];
        this.render();
      });

      box.querySelector('#gr-save')?.addEventListener('click', () => {
        const ids = [...this.renderer.draftGroundRouteNodeIds];
        if (ids.length < 2) {
          this.engine.addRadio('WARN', 'Selecciona al menos 2 nodos conectados en el mapa.');
          return;
        }
        const firstNode = this.engine.ground.getNodeById(ids[0]);
        const lastNode = this.engine.ground.getNodeById(ids[ids.length - 1]);
        let isDep = lastNode?.kind === 'runway_entry';
        let rwyNodeId = isDep
          ? lastNode!.id
          : firstNode?.kind === 'runway_exit'
            ? firstNode.id
            : '';

        if (!rwyNodeId && firstNode?.kind === 'runway_entry') {
          // User clicked THR first and then taxi nodes; reverse to taxi -> THR direction
          isDep = true;
          rwyNodeId = firstNode.id;
          ids.reverse();
        } else if (!rwyNodeId) {
          rwyNodeId = this.draftRunwayNodeId;
          const fallback = this.engine.ground.getNodeById(rwyNodeId);
          isDep = fallback?.kind === 'runway_entry';
        }

        if (!rwyNodeId) {
          this.engine.addRadio('WARN', 'La ruta debe incluir una salida de pista (EX) o una cabecera (THR).');
          return;
        }

        const name = this.draftRouteName || `RODAJE ${this.engine.ground.customGroundRoutes.length + 1}`;
        this.engine.ground.addCustomGroundRoute({
          name,
          kind: isDep ? 'DEP_ENTRY' : 'ARR_EXIT',
          runwayNodeId: rwyNodeId,
          nodeIds: ids,
        });
        this.engine.addRadio('SYS', `Ruta personalizada de rodaje "${name}" guardada.`);
        this.stopTools();
        this.render();
      });
      this.bodyEl.appendChild(box);
    }

    const title = document.createElement('div');
    title.className = 'drawer-section-title';
    title.textContent = `RUTAS DE RODAJE (${this.engine.ground.customGroundRoutes.length})`;
    this.bodyEl.appendChild(title);

    if (this.engine.ground.customGroundRoutes.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'drawer-empty';
      empty.textContent =
        'Por defecto los aviones calculan automáticamente la ruta más corta respetando sentidos únicos y anchura. Aquí puedes forzar rutas preferentes para cada waypoint de pista.';
      this.bodyEl.appendChild(empty);
      return;
    }

    for (const gr of this.engine.ground.customGroundRoutes) {
      const rwyNode = this.engine.ground.getNodeById(gr.runwayNodeId);
      const card = document.createElement('div');
      card.className = `route-card ${gr.kind === 'DEP_ENTRY' ? 'sid' : 'star'}`;
      card.innerHTML = `
        <div class="route-card-top">
          <span class="route-kind-tag">${gr.kind === 'ARR_EXIT' ? 'ARR' : 'DEP'}</span>
          <span class="route-name">${gr.name}</span>
          <span class="route-rwy">${rwyNode?.label ?? ''}</span>
          <button type="button" class="drawer-del-btn">✕</button>
        </div>
        <div class="route-legs-line">${gr.nodeIds.map((id) => this.engine.ground.getNodeById(id)?.label ?? id).join(' → ')}</div>
      `;
      card.querySelector('.drawer-del-btn')?.addEventListener('click', () => {
        this.engine.ground.removeCustomGroundRoute(gr.id);
        this.render();
      });
      this.bodyEl.appendChild(card);
    }
  }
}
