import type { TechId, TechNodeDef, TechTier } from '../types';
import type { SimulationEngine } from '../sim/engine';
import {
  canPurchaseNode,
  canResearchNode,
  getTechNode,
  isPrerequisitesMet,
  SIMPLE_EXPANSIONS,
  TECH_NODES,
  TIER_MILESTONES,
} from '../sim/techTree';
import { formatMoney } from '../sim/math';

type FilterTab = 'all' | 'green' | 'red';

/**
 * Rail Route-inspired System Upgrades UI:
 * - Top currencies bar (€ Wallet, Tier, Green Ops Points, Red Advanced Points)
 * - Horizontal Tier milestone progress bar (0 -> 8 T2 [+3 Red] -> 20 T3 [+4 Red] -> 38 T4 [+6 Red])
 * - Left detailed Inspector Panel with inline vector schematic preview & unlock/install button
 * - Right Tiered square-icon grid (T1, T2, T3, T4) separated by dashed dividers with GREEN/RED filter
 * - Bottom capacity footer strip (Runway slots, Waypoints quota, ILS cat, Heavy infra)
 */
export class TechTreeModal {
  private modalEl: HTMLElement;
  private rootEl: HTMLElement;
  private engine: SimulationEngine;
  private onChanged: () => void;
  private onOpenSimpleRunway?: () => void;

  private selectedNodeId: TechId = 'radar_primary';
  private filterTab: FilterTab = 'all';
  private lastRenderSig = '';

  constructor(
    engine: SimulationEngine,
    onChanged: () => void,
    onOpenSimpleRunway?: () => void
  ) {
    this.engine = engine;
    this.onChanged = onChanged;
    this.onOpenSimpleRunway = onOpenSimpleRunway;
    this.modalEl = this.getEl('tech-modal');
    this.rootEl = this.getEl('tech-tree-grid');

    this.modalEl.addEventListener('click', (e) => {
      if (e.target === this.modalEl) this.close();
    });
  }

  private getEl(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing #${id}`);
    return el;
  }

  public isOpen(): boolean {
    return !this.modalEl.classList.contains('hidden');
  }

  public open(): void {
    if (this.engine.airportMode === 'classic') return;
    this.modalEl.classList.remove('hidden');
    this.render();
  }

  public close(): void {
    this.modalEl.classList.add('hidden');
  }

  private buildPreviewSvg(node: TechNodeDef): string {
    switch (node.previewKind) {
      case 'radar':
        return `<svg viewBox="0 0 220 96" class="rr-preview-svg">
          <rect width="220" height="96" fill="#090e14" rx="4"/>
          <circle cx="110" cy="48" r="38" fill="none" stroke="#1e3a5f" stroke-width="1" stroke-dasharray="3 3"/>
          <circle cx="110" cy="48" r="22" fill="none" stroke="#38bdf8" stroke-width="1.2" opacity="0.65"/>
          <line x1="110" y1="48" x2="144" y2="26" stroke="#4ade80" stroke-width="1.6"/>
          <rect x="74" y="34" width="6" height="6" fill="none" stroke="#38bdf8" stroke-width="1.5"/>
          <line x1="80" y1="37" x2="96" y2="41" stroke="#38bdf8" stroke-width="1.2"/>
          <circle cx="144" cy="60" r="10" fill="none" stroke="#facc15" stroke-width="1" stroke-dasharray="2 2"/>
          <rect x="141" y="57" width="6" height="6" fill="none" stroke="#e879f9" stroke-width="1.5"/>
          <text x="12" y="16" fill="#64748b" font-size="8" font-family="JetBrains Mono">SECTOR 38 NM</text>
          <text x="150" y="16" fill="#4ade80" font-size="8" font-family="JetBrains Mono">SSR / STCA</text>
        </svg>`;
      case 'ils':
        return `<svg viewBox="0 0 220 96" class="rr-preview-svg">
          <rect width="220" height="96" fill="#090e14" rx="4"/>
          <polygon points="48,48 198,28 198,68" fill="rgba(56,189,248,0.12)" stroke="#38bdf8" stroke-width="1"/>
          <line x1="20" y1="48" x2="48" y2="48" stroke="#f8fafc" stroke-width="5"/>
          <line x1="48" y1="48" x2="198" y2="48" stroke="#38bdf8" stroke-width="1.4" stroke-dasharray="4 3"/>
          <circle cx="95" cy="48" r="2.5" fill="#38bdf8"/>
          <circle cx="140" cy="48" r="2.5" fill="#38bdf8"/>
          <circle cx="182" cy="48" r="2.5" fill="#4ade80"/>
          <text x="16" y="16" fill="#38bdf8" font-size="8" font-family="JetBrains Mono">ILS LOCALIZER + GLIDESLOPE</text>
          <text x="16" y="86" fill="#94a3b8" font-size="8" font-family="JetBrains Mono">${node.shortName}</text>
        </svg>`;
      case 'nav':
        return `<svg viewBox="0 0 220 96" class="rr-preview-svg">
          <rect width="220" height="96" fill="#090e14" rx="4"/>
          <polyline points="28,24 88,32 142,60 192,48" fill="none" stroke="#38bdf8" stroke-width="1.8" stroke-dasharray="5 3"/>
          <polygon points="28,19 33,27 23,27" fill="#fbbf24"/>
          <polygon points="88,27 93,35 83,35" fill="#fbbf24"/>
          <polygon points="142,55 147,63 137,63" fill="#fbbf24"/>
          <rect x="135" y="18" width="40" height="18" rx="9" fill="none" stroke="#c084fc" stroke-width="1.3" stroke-dasharray="3 2"/>
          <text x="18" y="86" fill="#fbbf24" font-size="8" font-family="JetBrains Mono">WP · STAR · SID · HOLD</text>
        </svg>`;
      case 'runway':
        return `<svg viewBox="0 0 220 96" class="rr-preview-svg">
          <rect width="220" height="96" fill="#090e14" rx="4"/>
          <line x1="36" y1="34" x2="178" y2="34" stroke="#e2e8f0" stroke-width="7"/>
          <line x1="40" y1="34" x2="174" y2="34" stroke="#090e14" stroke-width="1.4" stroke-dasharray="7 6"/>
          <line x1="48" y1="64" x2="188" y2="64" stroke="#34d399" stroke-width="7"/>
          <line x1="52" y1="64" x2="184" y2="64" stroke="#090e14" stroke-width="1.4" stroke-dasharray="7 6"/>
          <text x="16" y="16" fill="#34d399" font-size="8" font-family="JetBrains Mono">EXPANSIÓN DE PISTAS</text>
          <text x="36" y="86" fill="#94a3b8" font-size="8" font-family="JetBrains Mono">ARR / DEP SEGREGADAS</text>
        </svg>`;
      case 'weather':
        return `<svg viewBox="0 0 220 96" class="rr-preview-svg">
          <rect width="220" height="96" fill="#090e14" rx="4"/>
          <rect x="115" y="22" width="18" height="18" fill="rgba(217,119,6,0.55)"/>
          <rect x="133" y="22" width="18" height="18" fill="rgba(239,68,68,0.65)"/>
          <rect x="133" y="40" width="18" height="18" fill="rgba(194,65,12,0.55)"/>
          <circle cx="62" cy="54" r="24" fill="rgba(203,213,225,0.16)" stroke="#cbd5e1" stroke-dasharray="3 3"/>
          <text x="42" y="57" fill="#e2e8f0" font-size="8" font-family="JetBrains Mono">RVR 350m</text>
          <text x="115" y="76" fill="#fca5a5" font-size="8" font-family="JetBrains Mono">NEXRAD CB</text>
        </svg>`;
      case 'heavy':
        return `<svg viewBox="0 0 220 96" class="rr-preview-svg">
          <rect width="220" height="96" fill="#090e14" rx="4"/>
          <line x1="22" y1="54" x2="198" y2="54" stroke="#334155" stroke-width="14" stroke-linecap="round"/>
          <line x1="22" y1="54" x2="198" y2="54" stroke="#fbbf24" stroke-width="2"/>
          <circle cx="110" cy="30" r="11" fill="rgba(248,113,113,0.2)" stroke="#f87171" stroke-width="1.5"/>
          <text x="106" y="34" fill="#fecaca" font-size="10" font-weight="700" font-family="JetBrains Mono">H</text>
          <text x="18" y="84" fill="#fbbf24" font-size="8" font-family="JetBrains Mono">HEAVY · A359 / B789 / A388</text>
        </svg>`;
      case 'auto':
        return `<svg viewBox="0 0 220 96" class="rr-preview-svg">
          <rect width="220" height="96" fill="#090e14" rx="4"/>
          <rect x="26" y="28" width="44" height="36" rx="6" fill="#16202c" stroke="#4ade80" stroke-width="1.4"/>
          <rect x="88" y="28" width="44" height="36" rx="6" fill="#16202c" stroke="#38bdf8" stroke-width="1.4"/>
          <rect x="150" y="28" width="44" height="36" rx="6" fill="#16202c" stroke="#facc15" stroke-width="1.4"/>
          <line x1="70" y1="46" x2="88" y2="46" stroke="#4ade80" stroke-width="2"/>
          <line x1="132" y1="46" x2="150" y2="46" stroke="#38bdf8" stroke-width="2"/>
          <text x="35" y="50" fill="#4ade80" font-size="9" font-family="JetBrains Mono">DEP</text>
          <text x="97" y="50" fill="#38bdf8" font-size="9" font-family="JetBrains Mono">AUTO</text>
          <text x="160" y="50" fill="#facc15" font-size="9" font-family="JetBrains Mono">ILS</text>
          <text x="26" y="84" fill="#94a3b8" font-size="8" font-family="JetBrains Mono">AUTOMATIZACIÓN ATC</text>
        </svg>`;
      default:
        return `<svg viewBox="0 0 220 96" class="rr-preview-svg">
          <rect width="220" height="96" fill="#090e14" rx="4"/>
          <rect x="52" y="18" width="116" height="20" rx="3" fill="#1a2433" stroke="#38bdf8" stroke-width="1.5"/>
          <circle cx="72" cy="58" r="9" fill="rgba(52,211,153,0.18)" stroke="#34d399" stroke-width="1.4"/>
          <circle cx="110" cy="58" r="9" fill="rgba(52,211,153,0.18)" stroke="#34d399" stroke-width="1.4"/>
          <circle cx="148" cy="58" r="9" fill="rgba(52,211,153,0.18)" stroke="#34d399" stroke-width="1.4"/>
          <line x1="24" y1="78" x2="196" y2="78" stroke="#eab308" stroke-width="2"/>
          <text x="78" y="31" fill="#e2e8f0" font-size="8" font-family="JetBrains Mono">TERMINAL HUB</text>
        </svg>`;
    }
  }

  public refreshIfChanged(): void {
    const eco = this.engine.economy;
    const sig = `${Math.floor(eco.money)}|${eco.researchPoints}|${eco.redPoints}|${eco.totalPointsEarned}|${this.engine.tech.researched.size}|${this.engine.tech.purchased.size}|${this.engine.map.airports[0].runways.length}|${this.engine.customFixes.length}`;
    if (sig !== this.lastRenderSig) {
      this.render();
    }
  }

  public render(): void {
    const eco = this.engine.economy;
    this.lastRenderSig = `${this.engine.airportMode}|${Math.floor(eco.money)}|${eco.researchPoints}|${eco.redPoints}|${eco.totalPointsEarned}|${this.engine.tech.researched.size}|${this.engine.tech.purchased.size}|${this.engine.map.airports[0].runways.length}|${this.engine.customFixes.length}`;

    if (this.engine.airportMode === 'simple') {
      this.renderSimpleExpansionCatalog();
      return;
    }

    const prevScroll = this.rootEl.querySelector('.rr-tiers-scroll')?.scrollTop ?? 0;
    const unlockedTier = this.engine.getUnlockedTier();
    const isCareer = this.engine.mode === 'career';
    const isSandbox = this.engine.mode === 'sandbox';
    const selectedNode = getTechNode(this.selectedNodeId);

    this.rootEl.classList.remove('simple-mode');
    this.rootEl.innerHTML = '';

    // ================= 1. TOP RAIL ROUTE CURRENCY BAR =================
    const topBar = document.createElement('div');
    topBar.className = 'rr-top-bar';
    topBar.innerHTML = `
      <div class="rr-top-left">
        <span class="rr-brand">⚙ MEJORAS DEL SISTEMA</span>
        <span class="rr-mode-pill">${
          isSandbox
            ? 'SANDBOX · TODO ABIERTO'
            : this.engine.mode === 'noresearch'
              ? 'SIN INVESTIGACIÓN · COMPRA CON €'
              : 'CARRERA · DESBLOQUEA CON PUNTOS → INSTALA CON €'
        }</span>
      </div>
      <div class="rr-currencies">
        <div class="rr-curr money" title="Presupuesto disponible"><span>💰</span><strong>${formatMoney(eco.money)}</strong></div>
        <div class="rr-curr tier" title="Nivel actual desbloqueado"><span>★</span><strong>T${unlockedTier}</strong></div>
        <div class="rr-curr green" title="Puntos Verdes (operaciones estándar)"><span>🟢</span><strong>${isCareer ? eco.researchPoints : '∞'}</strong></div>
        <div class="rr-curr red" title="Puntos Rojos (Heavy, mal tiempo, rachas e hitos)"><span>🔴</span><strong>${isCareer ? eco.redPoints : '∞'}</strong></div>
      </div>
      <button type="button" class="rr-close-btn" id="rr-close-btn">CERRAR ✕</button>
    `;
    topBar.querySelector('#rr-close-btn')?.addEventListener('click', () => this.close());
    this.rootEl.appendChild(topBar);

    // ================= 2. MAIN SPLIT BODY =================
    const body = document.createElement('div');
    body.className = 'rr-body';

    // ----- LEFT INSPECTOR CARD -----
    const inspector = document.createElement('aside');
    inspector.className = 'rr-inspector';
    inspector.appendChild(this.renderInspector(selectedNode, unlockedTier));
    body.appendChild(inspector);

    // ----- RIGHT TRACK + TIERS GRID -----
    const main = document.createElement('div');
    main.className = 'rr-main';

    // Filter tabs (TODAS / VERDE / ROJO) like Rail Route's [GREEN] [RED] switcher
    const tabsBar = document.createElement('div');
    tabsBar.className = 'rr-filter-tabs';
    const filters: { id: FilterTab; label: string }[] = [
      { id: 'all', label: 'TODAS' },
      { id: 'green', label: '🟢 OPERACIONES (VERDE)' },
      { id: 'red', label: '🔴 AVANZADO / HEAVY (ROJO)' },
    ];
    for (const f of filters) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `rr-filter-btn ${f.id} ${this.filterTab === f.id ? 'active' : ''}`;
      btn.textContent = f.label;
      btn.addEventListener('click', () => {
        this.filterTab = f.id;
        this.render();
      });
      tabsBar.appendChild(btn);
    }
    main.appendChild(tabsBar);

    // Horizontal Rail Route Tier Progress Track (0 -> 8 [T2 +3🔴] -> 20 [T3 +4🔴] -> 38 [T4 +6🔴])
    const maxPts = TIER_MILESTONES[TIER_MILESTONES.length - 1].pointsRequired;
    const curPts = isCareer ? eco.totalPointsEarned : maxPts;
    const pct = Math.min(100, (curPts / maxPts) * 100);

    const trackWrap = document.createElement('div');
    trackWrap.className = 'rr-track-wrap';
    trackWrap.innerHTML = `
      <div class="rr-track-top-labels">
        <span class="rr-track-caption">PROGRESO DE TIERS (${isCareer ? `${curPts} pts acumulados` : 'DESBLOQUEADO'})</span>
        <span class="rr-track-hint">+1🟢 por vuelo · +1🔴 por Heavy / Mal tiempo / Racha 5</span>
      </div>
      <div class="rr-track-bar">
        <div class="rr-track-fill" style="width:${pct}%"></div>
        <div class="rr-track-cursor" style="left:${pct}%">${isCareer ? curPts : 'MAX'}</div>
        ${TIER_MILESTONES.filter((m) => m.tier > 1)
          .map((m) => {
            const left = (m.pointsRequired / maxPts) * 100;
            const reached = curPts >= m.pointsRequired;
            return `
              <div class="rr-milestone ${reached ? 'reached' : ''}" style="left:${left}%">
                <div class="rr-ms-reward">+${m.bonusRedPoints}🔴</div>
                <div class="rr-ms-dot"></div>
                <div class="rr-ms-lbl">${m.pointsRequired}<br/><strong>T${m.tier}</strong></div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
    main.appendChild(trackWrap);

    // Tier rows (T1, T2, T3, T4) separated by dashed dividers
    const tiersScroll = document.createElement('div');
    tiersScroll.className = 'rr-tiers-scroll';

    for (const ms of TIER_MILESTONES) {
      const tierLocked = ms.tier > unlockedTier;
      const tierNodes = TECH_NODES.filter(
        (n) =>
          n.tier === ms.tier &&
          (this.filterTab === 'all' || n.pointColor === this.filterTab)
      );
      if (tierNodes.length === 0) continue;

      const row = document.createElement('div');
      row.className = `rr-tier-row ${tierLocked ? 'tier-locked' : ''}`;

      const badgeCol = document.createElement('div');
      badgeCol.className = 'rr-tier-badge-col';
      badgeCol.innerHTML = `
        <div class="rr-tier-circle ${tierLocked ? 'locked' : 'open'}">${tierLocked ? '🔒' : `T${ms.tier}`}</div>
        <div class="rr-tier-name">Tier ${ms.tier}</div>
        <div class="rr-tier-req">${ms.pointsRequired > 0 ? `${ms.pointsRequired} pts` : 'Inicio'}</div>
      `;
      row.appendChild(badgeCol);

      const grid = document.createElement('div');
      grid.className = 'rr-tile-grid';

      for (const node of tierNodes) {
        grid.appendChild(this.renderSquareTile(node, unlockedTier));
      }
      row.appendChild(grid);
      tiersScroll.appendChild(row);
    }

    main.appendChild(tiersScroll);
    body.appendChild(main);
    this.rootEl.appendChild(body);

    // ================= 3. BOTTOM QUOTA STRIP (RAIL ROUTE STYLE) =================
    const curRwys = this.engine.map.airports[0].runways.length;
    const maxRwys = this.engine.getMaxPrimaryRunways();
    const usedWps = this.engine.customFixes.length;
    const maxWps = this.engine.getMaxWaypoints();

    const rwyIcons = Array.from({ length: 4 }, (_, i) => {
      if (i < curRwys) return '<span class="rr-slot built" title="Pista construida">🛫</span>';
      if (i < maxRwys) return '<span class="rr-slot open" title="Slot de pista libre para construir">🔑</span>';
      return '<span class="rr-slot locked" title="Desbloquea +1 Pista en Tier superior">🔒</span>';
    }).join('');

    const footer = document.createElement('div');
    footer.className = 'rr-footer';
    footer.innerHTML = `
      <div class="rr-foot-group">
        <span class="rr-foot-lbl">PISTAS DISPONIBLES (${curRwys}/${maxRwys})</span>
        <span class="rr-slots-row">${rwyIcons}</span>
      </div>
      <div class="rr-foot-group">
        <span class="rr-foot-lbl">WAYPOINTS</span>
        <strong>${usedWps} / ${Number.isFinite(maxWps) ? maxWps : '∞'}</strong>
      </div>
      <div class="rr-foot-group">
        <span class="rr-foot-lbl">ILS</span>
        <strong>${this.engine.getIlsCategoryLabel()}</strong>
      </div>
      <div class="rr-foot-group">
        <span class="rr-foot-lbl">HEAVY TIERRA</span>
        <strong>${this.engine.canBuildHeavyGround() ? '✓ ACTIVO' : '🔒 TIER 2'}</strong>
      </div>
    `;
    this.rootEl.appendChild(footer);
    const nextScrollEl = this.rootEl.querySelector('.rr-tiers-scroll');
    if (nextScrollEl && prevScroll > 0) nextScrollEl.scrollTop = prevScroll;
  }

  private renderSquareTile(node: TechNodeDef, unlockedTier: TechTier): HTMLElement {
    const isPurchased = this.engine.tech.purchased.has(node.id);
    const isResearched = this.engine.tech.researched.has(node.id);
    const prereqsMet = isPrerequisitesMet(this.engine.tech, node);
    const tierLocked = node.tier > unlockedTier;
    const canRes = canResearchNode(
      this.engine.tech,
      node,
      this.engine.economy.researchPoints,
      this.engine.economy.redPoints,
      unlockedTier
    );
    const canBuy = canPurchaseNode(this.engine.tech, node, this.engine.economy.money);
    const isSelected = node.id === this.selectedNodeId;

    let stateCls = 'locked';
    if (isPurchased) stateCls = 'purchased';
    else if (isResearched) stateCls = canBuy ? 'ready-buy' : 'researched';
    else if (!tierLocked && prereqsMet) stateCls = canRes ? 'ready-res' : 'available';

    const wrap = document.createElement('button');
    wrap.type = 'button';
    wrap.className = `rr-tile-wrap ${stateCls} ${node.pointColor} ${isSelected ? 'selected' : ''}`;
    wrap.dataset.techId = node.id;

    let topCostHtml = '';
    if (isPurchased) {
      topCostHtml = `<span class="rr-tile-cost done">✓ ACTIVO</span>`;
    } else if (isResearched) {
      topCostHtml = `<span class="rr-tile-cost eur">€${(node.moneyCost / 1000).toFixed(node.moneyCost % 1000 === 0 ? 0 : 1)}k</span>`;
    } else {
      const dot = node.pointColor === 'red' ? '🔴' : '🟢';
      topCostHtml = `<span class="rr-tile-cost ${node.pointColor}">${dot} ${node.rpCost}</span>`;
    }

    const cornerBadge = isPurchased ? '✓' : isResearched ? '€' : tierLocked || !prereqsMet ? '🔒' : '';

    wrap.innerHTML = `
      ${topCostHtml}
      <div class="rr-tile-box">
        <span class="rr-tile-icon">${node.icon}</span>
        ${cornerBadge ? `<span class="rr-tile-corner">${cornerBadge}</span>` : ''}
      </div>
      <span class="rr-tile-label">${node.shortName}</span>
    `;

    wrap.addEventListener('click', () => {
      this.selectedNodeId = node.id;
      this.render();
    });
    wrap.addEventListener('dblclick', () => {
      this.selectedNodeId = node.id;
      if (canRes) this.handleResearch(node.id);
      else if (canBuy) this.handlePurchase(node.id);
    });

    return wrap;
  }

  private renderInspector(node: TechNodeDef, unlockedTier: TechTier): HTMLElement {
    const isPurchased = this.engine.tech.purchased.has(node.id);
    const isResearched = this.engine.tech.researched.has(node.id);
    const prereqsMet = isPrerequisitesMet(this.engine.tech, node);
    const tierLocked = node.tier > unlockedTier;
    const canRes = canResearchNode(
      this.engine.tech,
      node,
      this.engine.economy.researchPoints,
      this.engine.economy.redPoints,
      unlockedTier
    );
    const canBuy = canPurchaseNode(this.engine.tech, node, this.engine.economy.money);
    const ptDot = node.pointColor === 'red' ? '🔴' : '🟢';

    const card = document.createElement('div');
    card.className = 'rr-insp-card';

    const reqHtml =
      node.requires.length > 0
        ? `<div class="rr-insp-reqs">
            <span class="rr-insp-req-lbl">REQUISITOS:</span>
            ${node.requires
              .map((rid) => {
                const reqNode = getTechNode(rid);
                const met = this.engine.tech.purchased.has(rid);
                return `<span class="rr-req-chip ${met ? 'met' : ''}">${met ? '✓' : '🔒'} ${reqNode.shortName}</span>`;
              })
              .join('')}
          </div>`
        : '';

    card.innerHTML = `
      <div class="rr-insp-head">
        <span class="rr-insp-icon">${node.icon}</span>
        <div>
          <div class="rr-insp-title">${node.name.toUpperCase()}</div>
          <div class="rr-insp-meta">Tier ${node.tier} · ${node.pointColor === 'red' ? 'Rama Roja (Avanzada)' : 'Rama Verde (Operaciones)'}${node.modeTag ? ` · ${node.modeTag}` : ''}</div>
        </div>
      </div>
      <div class="rr-insp-preview">${this.buildPreviewSvg(node)}</div>
      <p class="rr-insp-desc">${node.description}</p>
      <div class="rr-insp-effect">${node.effectSummary}</div>
      ${reqHtml}
      <div class="rr-insp-costs">
        <div class="rr-cost-row">
          <span>1. Investigar (Tier ${node.tier})</span>
          <strong class="${node.pointColor}">${isResearched || isPurchased ? '✓ Hecho' : `${ptDot} ${node.rpCost} pts`}</strong>
        </div>
        <div class="rr-cost-row">
          <span>2. Instalar en aeropuerto</span>
          <strong class="eur">${isPurchased ? '✓ Activo' : this.engine.mode === 'sandbox' ? 'GRATIS' : `€${node.moneyCost.toLocaleString('es-ES')}`}</strong>
        </div>
      </div>
      <div class="rr-insp-actions"></div>
    `;

    const actBox = card.querySelector('.rr-insp-actions')!;

    if (isPurchased) {
      const done = document.createElement('div');
      done.className = 'rr-insp-done';
      done.textContent = `✓ INSTALADO Y ACTIVO EN ${this.engine.map.icao}`;
      actBox.appendChild(done);
    } else if (!isResearched) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `rr-action-btn ${node.pointColor} ${canRes ? 'can' : ''}`;
      btn.disabled = !canRes;
      if (tierLocked) {
        const ms = TIER_MILESTONES.find((m) => m.tier === node.tier);
        btn.textContent = `🔒 BLOQUEADO · REQUIERE TIER ${node.tier} (${ms?.pointsRequired ?? 0} pts)`;
      } else if (!prereqsMet) {
        btn.textContent = '🔒 INSTALA LOS REQUISITOS PREVIOS';
      } else if (!canRes) {
        btn.textContent = `FALTAN PUNTOS (${ptDot} ${node.rpCost})`;
      } else {
        btn.textContent = `DESBLOQUEAR (${ptDot} ${node.rpCost})`;
      }
      btn.addEventListener('click', () => this.handleResearch(node.id));
      actBox.appendChild(btn);
    } else {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `rr-action-btn buy ${canBuy ? 'can' : ''}`;
      btn.disabled = !canBuy;
      btn.textContent = canBuy
        ? `INSTALAR AHORA (${this.engine.mode === 'sandbox' ? 'GRATIS' : `€${node.moneyCost.toLocaleString('es-ES')}`})`
        : `FALTAN FONDOS (€${node.moneyCost.toLocaleString('es-ES')})`;
      btn.addEventListener('click', () => this.handlePurchase(node.id));
      actBox.appendChild(btn);
    }

    return card;
  }

  private renderSimpleExpansionCatalog(): void {
    const eco = this.engine.economy;
    const isSandbox = this.engine.mode === 'sandbox';
    const primary = this.engine.map.airports[0];
    const curRwys = primary.runways.length;
    const maxRwys = this.engine.getMaxPrimaryRunways();
    const nextRwyCost = this.engine.getNextSimpleRunwayCost();

    this.rootEl.classList.add('simple-mode');
    this.rootEl.innerHTML = '';

    const topBar = document.createElement('div');
    topBar.className = 'rr-top-bar simple-top';
    topBar.innerHTML = `
      <div class="rr-top-left">
        <span class="rr-brand">📐 EXPANSIÓN DE ESPACIO AÉREO (MODO SIMPLE)</span>
        <span class="rr-mode-pill">${isSandbox ? 'SANDBOX · TODO GRATUITO' : 'COMPRA DIRECTA CON € · SIN ÁRBOL DE INVESTIGACIÓN'}</span>
      </div>
      <div class="rr-currencies">
        <div class="rr-curr money"><span>💰</span><strong>${formatMoney(eco.money)}</strong></div>
        <div class="rr-curr tier"><span>🛫</span><strong>${curRwys}/${maxRwys} PISTAS</strong></div>
      </div>
      <button type="button" class="rr-close-btn" id="rr-close-btn">CERRAR ✕</button>
    `;
    topBar.querySelector('#rr-close-btn')?.addEventListener('click', () => this.close());
    this.rootEl.appendChild(topBar);

    const body = document.createElement('div');
    body.className = 'simple-exp-body';

    const intro = document.createElement('div');
    intro.className = 'simple-exp-intro';
    intro.innerHTML = `
      <span>En <strong>Modo Simple (Arquitecto TMA)</strong> ya tienes desde el inicio: <strong>Radar 38 NM + SSR + STCA + Waypoints ilimitados + STAR/SID + Holds + ILS CAT I</strong>.</span>
      <span>Invierte tus beneficios en mejorar mínimos meteo, abrir vuelos Heavy o añadir nuevas pistas independientes:</span>
    `;
    body.appendChild(intro);

    const grid = document.createElement('div');
    grid.className = 'simple-exp-grid';

    for (const item of SIMPLE_EXPANSIONS) {
      const owned = this.engine.hasTech(item.id);
      const reqMet = !item.requires || this.engine.hasTech(item.requires);
      const canAfford = isSandbox || eco.money >= item.costEur;
      const canBuy = !owned && reqMet && canAfford;

      const card = document.createElement('div');
      card.className = `simple-exp-card ${owned ? 'owned' : canBuy ? 'can-buy' : !reqMet ? 'locked' : ''}`;
      card.innerHTML = `
        <div class="sec-head">
          <span class="sec-icon">${item.icon}</span>
          <div class="sec-titles">
            <div class="sec-name">${item.name}</div>
            <div class="sec-cost">${owned ? '✓ INSTALADO' : isSandbox ? 'GRATIS' : `€${item.costEur.toLocaleString('es-ES')}`}</div>
          </div>
        </div>
        <div class="sec-desc">${item.description}</div>
        <div class="sec-foot"></div>
      `;
      const foot = card.querySelector('.sec-foot')!;
      if (owned) {
        foot.innerHTML = `<span class="sec-done-pill">✓ ACTIVO EN ${primary.icao}</span>`;
      } else {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `sec-buy-btn ${canBuy ? 'can' : ''}`;
        btn.disabled = !canBuy;
        if (!reqMet) {
          const reqItem = SIMPLE_EXPANSIONS.find((x) => x.id === item.requires);
          btn.textContent = `🔒 REQUIERE ${reqItem?.name ?? 'MEJORA PREVIA'}`;
        } else if (!canAfford) {
          btn.textContent = `FALTAN FONDOS (€${item.costEur.toLocaleString('es-ES')})`;
        } else {
          btn.textContent = `INSTALAR (${isSandbox ? 'GRATIS' : `€${item.costEur.toLocaleString('es-ES')}`})`;
        }
        btn.addEventListener('click', () => {
          const res = this.engine.purchaseSimpleExpansion(item.id);
          if (!res.ok) this.engine.addRadio('WARN', res.message);
          this.render();
          this.onChanged();
        });
        foot.appendChild(btn);
      }
      grid.appendChild(card);
    }

    body.appendChild(grid);

    // Independent Non-Crossing Runway Quick CTA Card
    const rwyBanner = document.createElement('div');
    rwyBanner.className = 'simple-rwy-banner';
    const canAddRwy = curRwys < maxRwys;
    const canAffordRwy = isSandbox || eco.money >= nextRwyCost;
    rwyBanner.innerHTML = `
      <div class="srb-left">
        <span class="srb-icon">🛫</span>
        <div>
          <div class="srb-title">AÑADIR PISTA INDEPENDIENTE SIN CRUCES (${curRwys}/${maxRwys})</div>
          <div class="srb-desc">Coloca hasta 4 pistas paralelas o en el ángulo que prefieras junto a ${primary.icao} para separar llegadas y despegues.</div>
        </div>
      </div>
      <button type="button" class="sec-buy-btn ${canAddRwy && canAffordRwy ? 'can' : ''}" id="btn-simple-add-rwy" ${!canAddRwy ? 'disabled' : ''}>
        ${!canAddRwy ? '✓ MÁXIMO (4/4 PISTAS)' : `+ AÑADIR PISTA (${isSandbox ? 'GRATIS' : `€${nextRwyCost.toLocaleString('es-ES')}`})`}
      </button>
    `;
    rwyBanner.querySelector('#btn-simple-add-rwy')?.addEventListener('click', () => {
      this.close();
      this.onOpenSimpleRunway?.();
    });
    body.appendChild(rwyBanner);

    this.rootEl.appendChild(body);
  }

  private handleResearch(id: TechId): void {
    const res = this.engine.researchTech(id);
    if (!res.ok) this.engine.addRadio('WARN', res.message);
    this.render();
    this.onChanged();
  }

  private handlePurchase(id: TechId): void {
    const res = this.engine.purchaseTech(id);
    if (!res.ok) this.engine.addRadio('WARN', res.message);
    this.render();
    this.onChanged();
  }
}
