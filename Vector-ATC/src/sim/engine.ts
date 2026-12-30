import type {
  Aircraft,
  Airport,
  AirportSimMode,
  AirportWeatherStatus,
  AmanEntry,
  ClassicScoreState,
  CustomRoute,
  EconomyState,
  GameMode,
  GroundNode,
  HoldingState,
  MapDefinition,
  MapId,
  NavFix,
  PendingPilotOrder,
  PriorityKind,
  RadioMessage,
  Runway,
  RunwayConfigPreset,
  RunwayRole,
  RushWaveState,
  SaveGameData,
  ShiftContract,
  SimEventCallbacks,
  StagedOrder,
  TacticalEventState,
  TechId,
  TechProgressState,
  TechTier,
  TrafficDensity,
  Vec2,
  WakeCategory,
  WeatherPreset,
  WindState,
} from '../types';
import { cloneMapDefinition, isPointInSea } from '../maps';
import { SAVE_VERSION, updateClassicMapRecord } from './saveManager';
import { pickRandomAirlineAndAircraft } from './aircraftCatalog';
import {
  canPurchaseNode,
  canResearchNode,
  getTechNode,
  getUnlockedTier,
  SECONDARY_AIRPORT_BUILD_COST_EUR,
  SIMPLE_EXPANSIONS,
  SIMPLE_RUNWAY_COSTS_EUR,
  TECH_NODES,
  TIER_MILESTONES,
  WAYPOINT_PLACE_COST_EUR,
} from './techTree';
import { WeatherEngine } from './weather';
import {
  categoryFits,
  GroundManager,
  RAPID_EXIT_COST_EUR,
  RUNWAY_BUILD_SPECS,
  STAND_COSTS,
  TAXIWAY_COSTS,
  TERMINAL_COSTS,
} from '../ground/groundNetwork';
import {
  bearingDeg,
  clamp,
  distanceNm,
  formatHeading,
  headingToVec,
  normalizeHeading,
  pointInPolygon,
  runwayRelativeCoords,
  shortestTurnDelta,
  vecToHeading,
} from './math';

const MIN_SEP_HORIZ_NM = 3.0;
const MIN_SEP_VERT_FT = 950;
const PROX_RING_HORIZ_NM = 6.2;
const PROX_RING_VERT_FT = 1800;
const PROX_CAUTION_HORIZ_NM = 4.2;
const PROX_CAUTION_VERT_FT = 1350;

const CONFLICT_FINE_EUR = 600;
const GO_AROUND_FINE_EUR = 250;
const STORM_FINE_EUR = 300;
const SHORT_RADAR_RANGE_NM = 14;
const PROCEDURAL_REPORT_INTERVAL_SEC = 16;

/** ICAO longitudinal wake turbulence separation minimums (NM) on approach / same track */
export function getIcaoWakeMinNm(lead: WakeCategory, trail: WakeCategory): number {
  if (lead === 'HEAVY') {
    if (trail === 'LIGHT') return 6.0;
    if (trail === 'MEDIUM') return 5.0;
    return 4.0;
  }
  if (lead === 'MEDIUM' && trail === 'LIGHT') return 4.0;
  return MIN_SEP_HORIZ_NM;
}

export interface CommandResult {
  ok: boolean;
  message: string;
  targetAircraftId?: string;
}

export class SimulationEngine {
  public map: MapDefinition;
  public mode: GameMode = 'career';
  public airportMode: AirportSimMode = 'simple';
  public simTimeSec = 0;
  public simSpeed = 1;
  public weather: WeatherEngine;
  public ground: GroundManager;
  public aircraft: Aircraft[] = [];
  public selectedAircraftId: string | null = null;
  public economy: EconomyState;
  public radioLog: RadioMessage[] = [];
  public lastClearanceLine = 'Selecciona un vuelo en el radar o abre MEJORAS para evolucionar tu espacio aéreo.';

  public tech: TechProgressState = {
    researched: new Set<TechId>(),
    purchased: new Set<TechId>(),
  };
  public customFixes: NavFix[] = [];
  public customRoutes: CustomRoute[] = [];
  public secondaryAirports: Airport[] = [];
  public runwayPresets: RunwayConfigPreset[] = [];
  public primaryEastConfig = false;
  public trafficDensity: TrafficDensity = 'normal';
  public autoTakeoffEnabled = false;
  public autoIlsEnabled = false;
  public classicScore: ClassicScoreState = { score: 0, skill: 0, handledCount: 0 };
  public rushWave: RushWaveState = {
    phase: 'CALM',
    timerSec: 120,
    waveNumber: 0,
    conflictsDuringWave: 0,
  };
  public activeContract: ShiftContract | null = null;
  public tacticalEvent: TacticalEventState = { kind: 'NONE', title: '', remainingSec: 0 };
  private contractIndex = 0;
  private tacticalCooldownSec = 170;
  private lastLandingByRunway = new Map<string, { timeSec: number; category: WakeCategory }>();
  private lastComboTierReached = 1.0;

  private callbacks: SimEventCallbacks;
  private nextId = 1;
  private nextRadioId = 1;
  private nextRouteId = 1;
  private nextPresetId = 1;
  private rrArrIdx = 0;
  private rrDepIdx = 0;
  private nextArrivalTimer = 18;
  private nextDepartureTimer = 28;
  private runwayBusyUntilSec = new Map<string, number>();
  private activeConflictPairs = new Set<string>();
  private terrainWarnedIds = new Set<string>();
  private stormWarnedIds = new Set<string>();
  private groundWarnedIds = new Set<string>();
  private usedCallsigns = new Set<string>();

  constructor(map: MapDefinition, callbacks: SimEventCallbacks = {}) {
    this.map = cloneMapDefinition(map.id);
    this.callbacks = callbacks;
    this.weather = new WeatherEngine(this.map.initialWind);
    this.ground = new GroundManager();
    this.economy = this.createInitialEconomy('career');

    for (const ap of this.map.airports) {
      for (const r of ap.runways) {
        r.airportIcao = ap.icao;
      }
    }
    this.ground.resetWithStarterLayout(this.map.airports[0], this.map);
  }

  public get wind(): WindState {
    return this.weather.wind;
  }

  /** Minimum commandable safe altitude (MSL) for this map's airport elevation */
  public getMinSafeAltFt(): number {
    const elev = this.map.airports[0]?.elevationFt ?? 14;
    return Math.max(1500, Math.ceil((elev + 1500) / 500) * 500);
  }

  /** Standard ILS localizer capture altitude (MSL) for a runway */
  public getIlsInterceptAlt(rwy: Runway): number {
    return Math.round((rwy.elevationFt + 3000) / 1000) * 1000;
  }

  /** Standard initial departure climb altitude (MSL) */
  public getDepartureClimbAlt(rwy: Runway): number {
    return Math.round((rwy.elevationFt + 6000) / 1000) * 1000;
  }

  private getApproachCallName(): string {
    if (this.map.id === 'LEMD') return 'Madrid Aproximación';
    if (this.map.id === 'LEPA') return 'Palma Aproximación';
    if (this.map.id === 'LEBL') return 'Barcelona Aproximación';
    const shortName = this.map.name.split(/[-–(]/)[0].trim();
    return `${shortName || this.map.icao} Aproximación`;
  }

  private createInitialEconomy(mode: GameMode): EconomyState {
    return {
      money:
        mode === 'sandbox'
          ? Number.POSITIVE_INFINITY
          : mode === 'noresearch'
            ? 24000
            : 18500,
      researchPoints: mode === 'career' ? 0 : 999,
      redPoints: mode === 'career' ? 0 : 999,
      totalPointsEarned: mode === 'career' ? 0 : 100,
      claimedTierBonuses: mode === 'career' ? [1] : [1, 2, 3, 4],
      landedCount: 0,
      departedCount: 0,
      divertedCount: 0,
      conflictCount: 0,
      goAroundCount: 0,
      streak: 0,
      bestStreak: 0,
      comboMultiplier: 1.0,
      bestCombo: 1.0,
      revenueArrivals: 0,
      revenueDepartures: 0,
      revenueDivert: 0,
      penaltiesTotal: 0,
      spentInfra: 0,
      heavyOpsCount: 0,
    };
  }

  public getUnlockedTier(): TechTier {
    if (this.airportMode === 'classic') return 4;
    return getUnlockedTier(this.economy.totalPointsEarned, this.mode);
  }

  private awardOpsPoints(greenDelta: number, redDelta: number, reasonNote?: string): void {
    if (this.airportMode === 'classic') return;
    if (this.mode !== 'career') return;

    this.economy.researchPoints += greenDelta;
    this.economy.redPoints += redDelta;
    this.economy.totalPointsEarned += greenDelta + redDelta;

    for (const m of TIER_MILESTONES) {
      if (
        this.economy.totalPointsEarned >= m.pointsRequired &&
        !this.economy.claimedTierBonuses.includes(m.tier)
      ) {
        this.economy.claimedTierBonuses.push(m.tier);
        if (m.bonusRedPoints > 0) this.economy.redPoints += m.bonusRedPoints;
        if (m.bonusMoney > 0) this.economy.money += m.bonusMoney;
        this.addRadio(
          'SYS',
          `★ ¡${m.label.toUpperCase()} DESBLOQUEADO (${m.subtitle})! Bonus: +${m.bonusRedPoints} 🔴 · +€${m.bonusMoney.toLocaleString('es-ES')}${reasonNote ? ` (${reasonNote})` : ''}.`
        );
        this.callbacks.onSound?.('unlock');
      }
    }
  }

  public getPerformanceSummary(): {
    grade: 'S' | 'A' | 'B' | 'C' | 'D';
    totalOps: number;
    opsPerHour: number;
    totalRevenue: number;
    netProfit: number;
    safetyScorePct: number;
  } {
    const e = this.economy;
    const totalOps = e.landedCount + e.departedCount;
    const elapsedHrs = Math.max(1 / 60, this.simTimeSec / 3600);
    const opsPerHour = totalOps > 0 ? Math.round(totalOps / elapsedHrs) : 0;
    const totalRevenue = e.revenueArrivals + e.revenueDepartures + e.revenueDivert;
    const netProfit = totalRevenue - e.penaltiesTotal - e.spentInfra;
    const incidentPenalty = e.conflictCount * 16 + e.goAroundCount * 4;
    const safetyScorePct = clamp(Math.round(100 - incidentPenalty), 0, 100);

    let grade: 'S' | 'A' | 'B' | 'C' | 'D' = 'B';
    if (totalOps === 0 && e.conflictCount === 0) grade = 'A';
    else if (e.conflictCount === 0 && e.goAroundCount <= 1 && totalOps >= 4) grade = 'S';
    else if (e.conflictCount === 0 && safetyScorePct >= 88) grade = 'A';
    else if (safetyScorePct >= 72) grade = 'B';
    else if (safetyScorePct >= 50) grade = 'C';
    else grade = 'D';

    return { grade, totalOps, opsPerHour, totalRevenue, netProfit, safetyScorePct };
  }

  private resetTechForMode(mode: GameMode): void {
    this.tech.researched.clear();
    this.tech.purchased.clear();

    if (this.airportMode === 'classic' || mode === 'sandbox') {
      for (const node of TECH_NODES) {
        this.tech.researched.add(node.id);
        this.tech.purchased.add(node.id);
      }
    } else if (this.airportMode === 'simple') {
      // MODO SIMPLE (Arquitecto TMA): Full airspace design toolkit open from minute 0 (no 4-Tier RP tree!)
      const simpleStarter: TechId[] = [
        'radar_primary',
        'radar_ssr',
        'radar_stca',
        'weather_radar',
        'ptl_vectors',
        'pilot_comms',
        'rapid_exit',
        'ils_cat1',
        'waypoints_t1',
        'waypoints_t2',
        'waypoints_unlimited',
        'holding_patterns',
        'star_routes',
        'sid_routes',
        'runway_slot_2',
        'runway_slot_3',
        'runway_slot_4',
      ];
      for (const id of simpleStarter) {
        this.tech.researched.add(id);
        this.tech.purchased.add(id);
      }
      for (const item of SIMPLE_EXPANSIONS) {
        this.tech.researched.add(item.id);
      }
    } else if (mode === 'noresearch') {
      for (const node of TECH_NODES) this.tech.researched.add(node.id);
    }

    this.syncRunwaysFromTech();
  }

  /** Direct-€ purchase exclusively for Modo Simple (Arquitecto TMA) */
  public purchaseSimpleExpansion(id: TechId): CommandResult {
    const item = SIMPLE_EXPANSIONS.find((x) => x.id === id);
    if (!item) return { ok: false, message: 'Expansión no encontrada.' };
    if (this.tech.purchased.has(id)) return { ok: false, message: `${item.name} ya está activa.` };
    if (item.requires && !this.tech.purchased.has(item.requires)) {
      const req = SIMPLE_EXPANSIONS.find((x) => x.id === item.requires);
      return { ok: false, message: `Instala primero ${req?.name ?? item.requires}.` };
    }
    if (!this.spendMoney(item.costEur)) {
      return { ok: false, message: `Necesitas €${item.costEur.toLocaleString('es-ES')} para ${item.name}.` };
    }
    this.tech.researched.add(id);
    this.tech.purchased.add(id);
    if (id === 'heavy_license') {
      this.tech.purchased.add('taxi_heavy');
      this.tech.purchased.add('vip_cargo_contracts');
    }
    if (id === 'auto_takeoff') this.autoTakeoffEnabled = true;
    if (id === 'auto_ils_capture') this.autoIlsEnabled = true;

    this.addRadio('SYS', `¡EXPANSIÓN TMA INSTALADA! ${item.name}.`);
    this.callbacks.onToast?.(`✓ ${item.name} instalada`, 'success');
    this.callbacks.onSound?.('unlock');
    this.callbacks.onTechChange?.();
    return { ok: true, message: `${item.name} activa.` };
  }

  public getNextSimpleRunwayCost(): number {
    const cur = this.map.airports[0].runways.length;
    return SIMPLE_RUNWAY_COSTS_EUR[clamp(cur, 1, SIMPLE_RUNWAY_COSTS_EUR.length - 1)] ?? 20000;
  }

  private syncRunwaysFromTech(): void {
    const ap = this.map.airports[0];
    for (const r of ap.runways) {
      r.active = true;
      if (!r.role) r.role = 'BOTH';
    }
    this.ground.syncRunwayMetadataAndNodes(ap);
  }

  // ================= CAPABILITY GETTERS =================
  public hasTech(id: TechId): boolean {
    if (this.airportMode === 'classic') return true;
    return this.tech.purchased.has(id);
  }

  /** True when the player has an active ILS localizer/glideslope (false at Career start -> Visual Approach only!) */
  public hasIls(): boolean {
    return this.airportMode === 'classic' || this.hasTech('ils_cat1');
  }

  public hasPtlVectors(): boolean {
    return this.airportMode === 'classic' || this.hasTech('ptl_vectors');
  }

  /** Max custom waypoints unlocked via Rail Route Tier upgrades (0 -> 10 -> 25 -> Infinity) */
  public getMaxWaypoints(): number {
    if (
      this.airportMode === 'classic' ||
      this.airportMode === 'simple' ||
      this.mode === 'sandbox' ||
      this.hasTech('waypoints_unlimited')
    ) {
      return Number.POSITIVE_INFINITY;
    }
    if (this.hasTech('waypoints_t2')) return 25;
    if (this.hasTech('waypoints_t1')) return 10;
    return 0;
  }

  /** Max runways allowed on the primary airport (Simple allows up to 4 directly; Advanced unlocks 1->4 via Tiers!) */
  public getMaxPrimaryRunways(): number {
    if (this.airportMode === 'classic') return Math.max(4, this.map.airports[0].runways.length);
    if (this.airportMode === 'simple') return 4;
    if (this.mode === 'sandbox' || this.hasTech('runway_slot_4')) return 4;
    if (this.hasTech('runway_slot_3')) return 3;
    if (this.hasTech('runway_slot_2')) return 2;
    return 1;
  }

  public canBuildHeavyGround(): boolean {
    return this.mode === 'sandbox' || this.hasTech('taxi_heavy');
  }

  /** In Advanced Career mode, built-in map waypoints start completely hidden until Tier 3 Waypoints II (25 WP)! */
  public areMapFixesUnlocked(): boolean {
    return (
      this.airportMode === 'classic' ||
      this.airportMode === 'simple' ||
      this.mode !== 'career' ||
      this.hasTech('waypoints_t2')
    );
  }

  public getRadarRangeNm(): number {
    return this.hasTech('radar_primary') ? this.map.airspaceRadiusNm : SHORT_RADAR_RANGE_NM;
  }

  public hasSsr(): boolean {
    return this.hasTech('radar_ssr');
  }

  public hasStcaAuto(): boolean {
    return this.hasTech('radar_stca');
  }

  public hasWeatherRadar(): boolean {
    return this.hasTech('weather_radar');
  }

  public getIlsRangeNm(): number {
    if (this.hasTech('ils_cat2')) return 20;
    if (this.hasTech('ils_cat1')) return 18;
    return 6.5; // Visual approach range without ILS
  }

  public getPlayerIlsLevel(): 'VIS' | 'CAT I' | 'CAT II' | 'CAT III' {
    if (this.hasTech('ils_cat3')) return 'CAT III';
    if (this.hasTech('ils_cat2')) return 'CAT II';
    if (this.hasTech('ils_cat1')) return 'CAT I';
    return 'VIS';
  }

  public getIlsCategoryLabel(): string {
    const lvl = this.getPlayerIlsLevel();
    return lvl === 'VIS' ? 'SIN ILS' : lvl;
  }

  public getApproachHint(ac: Aircraft, rwyId?: string): { ready: boolean; text: string } {
    const rwy = this.getRunwayById(rwyId ?? ac.assignedRunwayId);
    const ap = this.getAirportForRunway(rwy.id);
    const rel = runwayRelativeCoords(ac.pos, rwy.threshold, rwy.heading);
    const hdgErr = Math.abs(shortestTurnDelta(ac.heading, rwy.heading));
    const hasIls = this.hasIls();
    const maxRange = this.getIlsRangeNm();
    const maxAngle = hasIls ? 58 : 34;
    const maxCross = hasIls ? 1.3 : 0.85;

    if (rwy.role === 'DEP' || rwy.role === 'CLOSED') {
      return { ready: false, text: `⚠ Pista ${rwy.name} está en modo ${rwy.role === 'DEP' ? 'SOLO SALIDAS' : 'CERRADA'}` };
    }
    const wx = this.getAirportWeatherStatus(ap);
    if (!wx.canLand) {
      return { ready: false, text: `⚠ ${ap.icao} bajo mínimos (${wx.reason})` };
    }
    if (rel.alongTrackNm <= 1.4) {
      return { ready: false, text: `⚠ Pasado de cabecera ${rwy.name} — haz circuito` };
    }
    if (rel.alongTrackNm > maxRange + 1.5) {
      return {
        ready: false,
        text: hasIls
          ? `Acércalo a < ${maxRange} NM (ahora ${rel.alongTrackNm.toFixed(0)} NM)`
          : `Sin ILS (Visual): acércalo a < ${maxRange.toFixed(0)} NM y baja a ${this.getIlsInterceptAlt(rwy)} ft`,
      };
    }
    if (Math.abs(rel.crossTrackNm) > maxCross) {
      return { ready: false, text: `Alinea con el eje de pista ${rwy.name} (${Math.abs(rel.crossTrackNm).toFixed(1)} NM lateral)` };
    }
    if (hdgErr > maxAngle) {
      return { ready: false, text: `Rumbo muy abierto (${Math.round(hdgErr)}° de desvío, máx ${maxAngle}°)` };
    }
    if (!hasIls && ac.altitude > rwy.elevationFt + 3300) {
      return { ready: false, text: `Baja a ≤ ${rwy.elevationFt + 3000} ft para contacto visual` };
    }
    return {
      ready: true,
      text: hasIls
        ? `✓ En ventana de captura ILS ${rwy.name}`
        : `✓ En ventana de aproximación VISUAL ${rwy.name}`,
    };
  }

  public getAirportWeatherStatus(ap: Airport): AirportWeatherStatus {
    return this.weather.evaluateAirportStatus(ap, this.getPlayerIlsLevel());
  }

  public getPrimaryMetar(): string {
    const ap = this.map.airports[0];
    return this.weather.formatMetar(ap.icao, ap.position, this.simTimeSec);
  }

  public applyWeatherPreset(preset: WeatherPreset): void {
    const msg = this.weather.applyPreset(preset, this.map.icao, this.map.initialWind);
    this.addRadio('SYS', msg);
    this.callbacks.onTechChange?.();
  }

  public getAvailableTechActionsCount(): number {
    if (this.airportMode === 'classic') return 0;
    if (this.airportMode === 'simple') {
      return SIMPLE_EXPANSIONS.filter(
        (item) =>
          !this.tech.purchased.has(item.id) &&
          (!item.requires || this.tech.purchased.has(item.requires)) &&
          this.economy.money >= item.costEur
      ).length;
    }
    const unlockedTier = this.getUnlockedTier();
    let count = 0;
    for (const node of TECH_NODES) {
      if (
        canResearchNode(
          this.tech,
          node,
          this.economy.researchPoints,
          this.economy.redPoints,
          unlockedTier
        )
      ) {
        count++;
      } else if (canPurchaseNode(this.tech, node, this.economy.money)) {
        count++;
      }
    }
    return count;
  }

  public isGroundStatus(status: Aircraft['status']): boolean {
    return (
      status === 'LANDING_ROLL' ||
      status === 'TAXI_IN' ||
      status === 'AT_STAND' ||
      status === 'TAXI_OUT' ||
      status === 'READY_DEP'
    );
  }

  public isAircraftInLiveRadar(ac: Aircraft): boolean {
    if (this.isGroundStatus(ac.status) || ac.status === 'TAKEOFF_ROLL') return true;
    const dist = Math.hypot(ac.pos.x, ac.pos.y);
    if (ac.status === 'PRE_ENTRY') return this.hasSsr();
    return dist <= this.getRadarRangeNm();
  }

  public getDisplayPosition(ac: Aircraft): Vec2 {
    if (this.isAircraftInLiveRadar(ac)) return ac.pos;
    return ac.lastReportPos;
  }

  // ================= ADVANCED MODE GROUND CONSTRUCTION (PHASE 4) =================
  private spendMoney(amount: number): boolean {
    if (this.mode === 'sandbox') return true;
    if (this.economy.money < amount) return false;
    this.economy.money -= amount;
    this.economy.spentInfra += amount;
    return true;
  }

  public buildTaxiwaySegment(
    fromPos: Vec2,
    toPos: Vec2,
    oneWay: boolean,
    maxCategory: WakeCategory
  ): CommandResult {
    const snapRadius = 0.085;
    let fromNode = this.ground.findNearestNode(fromPos, snapRadius);
    let toNode = this.ground.findNearestNode(toPos, snapRadius);
    const primary = this.map.airports[0];

    // Enforce Normal Exit rule: regular 90° runway connections can ONLY be created at the runway tip (≤12% or ≥82%)!
    let fromAttach: ReturnType<GroundManager['checkNormalRunwayAttachment']> | null = null;
    let toAttach: ReturnType<GroundManager['checkNormalRunwayAttachment']> | null = null;
    if (!fromNode) {
      fromAttach = this.ground.checkNormalRunwayAttachment(fromPos, primary);
      if (!fromAttach.valid) return { ok: false, message: fromAttach.reason ?? 'No puedes conectar aquí.' };
    }
    if (!toNode) {
      toAttach = this.ground.checkNormalRunwayAttachment(toPos, primary);
      if (!toAttach.valid) return { ok: false, message: toAttach.reason ?? 'No puedes conectar aquí.' };
    }

    // Check build restrictions along midpoint and endpoints if creating new nodes
    const mid: Vec2 = { x: (fromPos.x + toPos.x) / 2, y: (fromPos.y + toPos.y) / 2 };
    const midCheck = this.ground.checkBuildLocation(mid, this.map);
    if (!midCheck.valid) {
      return { ok: false, message: `Taxiway bloqueada: ${midCheck.reason}.` };
    }
    if (!fromNode && !fromAttach?.attachRunway) {
      const c1 = this.ground.checkBuildLocation(fromPos, this.map);
      if (!c1.valid) return { ok: false, message: `Inicio inválido: ${c1.reason}.` };
    }
    if (!toNode && !toAttach?.attachRunway) {
      const c2 = this.ground.checkBuildLocation(toPos, this.map);
      if (!c2.valid) return { ok: false, message: `Destino inválido: ${c2.reason}.` };
    }

    const pStart = fromNode ? fromNode.pos : (fromAttach?.onRunway ?? fromPos);
    const pEnd = toNode ? toNode.pos : (toAttach?.onRunway ?? toPos);
    const lenNm = distanceNm(pStart, pEnd);
    if (lenNm < 0.03) return { ok: false, message: 'Tramo de taxiway demasiado corto.' };
    if (maxCategory === 'HEAVY' && !this.canBuildHeavyGround()) {
      return { ok: false, message: 'Desbloquea "Infraestructura Ancha Heavy" (Tier 2) en MEJORAS para taxiways Heavy.' };
    }

    const cost = Math.round(TAXIWAY_COSTS[maxCategory] * Math.max(1, lenNm / 0.25));
    if (!this.spendMoney(cost)) {
      return { ok: false, message: `Necesitas €${cost.toLocaleString('es-ES')} para esta taxiway ${maxCategory}.` };
    }

    // Create or splice T-junction nodes cleanly
    if (!fromNode) {
      if (fromAttach?.attachRunway && fromAttach.onRunway && fromAttach.attachKind) {
        const rwy = fromAttach.attachRunway;
        const count = this.ground.nodes.filter((n) => n.runwayId === rwy.id && n.kind === fromAttach!.attachKind).length + 1;
        fromNode = this.ground.createNode(
          fromAttach.attachKind === 'runway_entry' ? `${rwy.name}-THR` : `${rwy.name}-EX${count}`,
          fromAttach.onRunway,
          fromAttach.attachKind,
          rwy.id,
          undefined,
          fromAttach.attachKind === 'runway_exit' ? 'normal' : undefined
        );
      } else {
        const hitEdge = this.ground.findEdgeNear(fromPos, 0.045);
        fromNode = hitEdge
          ? (this.ground.splitEdgeAtPoint(hitEdge.id, fromPos) ?? this.ground.createNode(`T${this.ground.nodes.length + 1}`, fromPos, 'taxi'))
          : this.ground.createNode(`T${this.ground.nodes.length + 1}`, fromPos, 'taxi');
      }
    }
    if (!toNode) {
      if (toAttach?.attachRunway && toAttach.onRunway && toAttach.attachKind) {
        const rwy = toAttach.attachRunway;
        const count = this.ground.nodes.filter((n) => n.runwayId === rwy.id && n.kind === toAttach!.attachKind).length + 1;
        toNode = this.ground.createNode(
          toAttach.attachKind === 'runway_entry' ? `${rwy.name}-THR` : `${rwy.name}-EX${count}`,
          toAttach.onRunway,
          toAttach.attachKind,
          rwy.id,
          undefined,
          toAttach.attachKind === 'runway_exit' ? 'normal' : undefined
        );
      } else {
        const hitEdge = this.ground.findEdgeNear(toPos, 0.045);
        toNode = hitEdge
          ? (this.ground.splitEdgeAtPoint(hitEdge.id, toPos) ?? this.ground.createNode(`T${this.ground.nodes.length + 1}`, toPos, 'taxi'))
          : this.ground.createNode(`T${this.ground.nodes.length + 1}`, toPos, 'taxi');
      }
    }

    const edge = this.ground.createEdge(fromNode.id, toNode.id, oneWay, maxCategory);
    if (!edge) return { ok: false, message: 'No se pudo conectar el tramo.' };

    this.addRadio(
      'SYS',
      `Taxiway ${oneWay ? 'unidireccional →' : 'doble ↔'} (${maxCategory}) construida${this.mode === 'sandbox' ? '' : ` (-€${cost.toLocaleString('es-ES')})`}.`
    );
    this.callbacks.onSound?.('build');
    this.callbacks.onTechChange?.();
    return { ok: true, message: `Taxiway ${edge.id} construida.` };
  }

  /** Build a 30° ICAO Mid-Runway Rapid Exit Taxiway (RET) — unlocked via Tech Tree `rapid_exit`! */
  public buildRapidExitAt(cursorWorld: Vec2, maxCategory: WakeCategory): CommandResult {
    if (!this.hasTech('rapid_exit')) {
      return {
        ok: false,
        message: 'Desbloquea "Salidas Rápidas RET (30°)" en Tier 1 de MEJORAS para construir salidas en mitad de pista.',
      };
    }
    if (maxCategory === 'HEAVY' && !this.canBuildHeavyGround()) {
      return {
        ok: false,
        message: 'Desbloquea "Infraestructura Ancha Heavy" (Tier 2) en MEJORAS para salidas rápidas Heavy.',
      };
    }

    const primary = this.map.airports[0];
    const geom = this.ground.computeRapidExitGeometry(cursorWorld, primary, this.map);
    if (!geom.valid || !geom.runway || !geom.rwyPoint || !geom.outerPoint) {
      return { ok: false, message: geom.reason ?? 'Ubicación no válida para Salida Rápida RET.' };
    }

    const cost = Math.round(RAPID_EXIT_COST_EUR * (maxCategory === 'HEAVY' ? 1.45 : maxCategory === 'LIGHT' ? 0.75 : 1.0));
    if (!this.spendMoney(cost)) {
      return { ok: false, message: `Necesitas €${cost.toLocaleString('es-ES')} para construir esta Salida Rápida RET.` };
    }

    const existingRetCount =
      this.ground.nodes.filter((n) => n.runwayId === geom.runway!.id && n.exitType === 'rapid').length + 1;
    const rwyExitNode = this.ground.createNode(
      `${geom.runway.name}-RET${existingRetCount}`,
      geom.rwyPoint,
      'runway_exit',
      geom.runway.id,
      undefined,
      'rapid'
    );

    let outerNode: GroundNode;
    if (geom.snappedOuterNode) {
      outerNode = geom.snappedOuterNode;
    } else if (geom.splitEdge) {
      outerNode =
        this.ground.splitEdgeAtPoint(geom.splitEdge.id, geom.outerPoint) ??
        this.ground.createNode(`T${this.ground.nodes.length + 1}`, geom.outerPoint, 'taxi');
    } else {
      outerNode = this.ground.createNode(`T${this.ground.nodes.length + 1}`, geom.outerPoint, 'taxi');
    }

    this.ground.createEdge(rwyExitNode.id, outerNode.id, true, maxCategory, true);
    this.callbacks.onPopup?.({
      pos: geom.rwyPoint,
      text: `⚡ RET ${rwyExitNode.label} (30°)`,
      color: '#4ade80',
      kind: 'ripple',
    });
    this.addRadio(
      'SYS',
      `⚡ Salida Rápida ${rwyExitNode.label} (30° · ${maxCategory}) instalada en pista ${geom.runway.name}${this.mode === 'sandbox' ? '' : ` (-€${cost.toLocaleString('es-ES')})`}. ¡Desalojo rápido a 50 kt activo!`
    );
    this.callbacks.onSound?.('unlock');
    this.callbacks.onTechChange?.();
    return { ok: true, message: `Salida Rápida ${rwyExitNode.label} operativa.` };
  }

  public buildStandAt(pos: Vec2, headingDeg: number, maxCategory: WakeCategory): CommandResult {
    if (maxCategory === 'HEAVY' && !this.canBuildHeavyGround()) {
      return { ok: false, message: 'Desbloquea "Infraestructura Ancha Heavy" (Tier 2) en MEJORAS para stands Heavy.' };
    }
    const check = this.ground.checkBuildLocation(pos, this.map);
    if (!check.valid) return { ok: false, message: `Stand bloqueado: ${check.reason}.` };

    for (const s of this.ground.stands) {
      if (distanceNm(pos, s.pos) < 0.09) {
        return { ok: false, message: `Demasiado cerca del stand ${s.name}.` };
      }
    }

    const cost = STAND_COSTS[maxCategory];
    if (!this.spendMoney(cost)) {
      return { ok: false, message: `Necesitas €${cost.toLocaleString('es-ES')} para un Stand ${maxCategory}.` };
    }

    const stand = this.ground.addStand(pos, headingDeg, maxCategory);
    this.advanceContract('BUILD_STAND', 1);
    this.callbacks.onPopup?.({ pos, text: `+STAND ${stand.name}`, color: '#38bdf8', kind: 'ripple' });
    this.addRadio(
      'SYS',
      `Stand ${stand.name} (${maxCategory}) construido${stand.nearTerminal ? ' junto a terminal (+10%)' : ' (remoto)'}${this.mode === 'sandbox' ? '' : ` (-€${cost.toLocaleString('es-ES')})`}.`
    );
    this.callbacks.onSound?.('build');
    this.callbacks.onTechChange?.();
    return { ok: true, message: `Stand ${stand.name} listo.` };
  }

  public buildTerminalAt(pos: Vec2, tier: 'regional' | 'main', rotationDeg: number): CommandResult {
    const check = this.ground.checkBuildLocation(pos, this.map);
    if (!check.valid) return { ok: false, message: `Terminal bloqueada: ${check.reason}.` };

    const cost = TERMINAL_COSTS[tier];
    if (!this.spendMoney(cost)) {
      return { ok: false, message: `Necesitas €${cost.toLocaleString('es-ES')} para esta terminal.` };
    }

    const term = this.ground.addTerminal(pos, tier, rotationDeg);
    this.advanceContract('BUILD_TERMINAL', 1);
    this.callbacks.onPopup?.({ pos, text: `+${term.name}`, color: '#a855f7', kind: 'ripple' });
    this.addRadio(
      'SYS',
      `${term.name} (${tier === 'main' ? 'Principal' : 'Regional'}) construida${this.mode === 'sandbox' ? '' : ` (-€${cost.toLocaleString('es-ES')})`}.`
    );
    this.callbacks.onSound?.('unlock');
    this.callbacks.onTechChange?.();
    return { ok: true, message: `${term.name} construida.` };
  }

  public buildPhysicalRunwayAt(
    center: Vec2,
    headingDeg: number,
    category: WakeCategory
  ): CommandResult {
    const primary = this.map.airports[0];
    const maxRwys = this.getMaxPrimaryRunways();
    if (primary.runways.length >= maxRwys) {
      return {
        ok: false,
        message: `Límite de pistas alcanzado (${primary.runways.length}/${maxRwys}). Desbloquea "+1 Pista" en el árbol de MEJORAS.`,
      };
    }
    if (category === 'HEAVY' && !this.canBuildHeavyGround()) {
      return {
        ok: false,
        message: 'Desbloquea "Infraestructura Ancha Heavy" (Tier 2) en MEJORAS para construir pistas largas de 3.400 m.',
      };
    }
    const spec = RUNWAY_BUILD_SPECS[category];
    const check = this.ground.checkPhysicalRunwayBuild(
      center,
      headingDeg,
      spec.lengthNm,
      this.map,
      primary
    );
    if (!check.valid) {
      return { ok: false, message: `No se puede construir la pista aquí: ${check.reason}.` };
    }

    if (!this.spendMoney(spec.cost)) {
      return { ok: false, message: `Necesitas €${spec.cost.toLocaleString('es-ES')} para construir pista ${spec.label}.` };
    }

    const rwy = this.ground.addCustomPhysicalRunway(center, headingDeg, category, primary);
    this.advanceContract('BUILD_RUNWAY', 1);
    this.callbacks.onPopup?.({ pos: center, text: `+RWY ${rwy.name}`, color: '#34d399', kind: 'ripple' });
    this.callbacks.onToast?.(`🛫 Nueva pista ${rwy.name}/${rwy.oppositeName} (${spec.lengthM}m) construida`, 'success');
    const crossTxt =
      check.crossesRunways.length > 0
        ? ` (pista cruzada con ${check.crossesRunways.join(', ')})`
        : '';
    this.addRadio(
      'SYS',
      `¡NUEVA PISTA ${rwy.name}/${rwy.oppositeName} (${spec.lengthM} m · ${category}) CONSTRUIDA${crossTxt}! Conéctala con taxiways.`
    );
    this.callbacks.onSound?.('unlock');
    this.callbacks.onTechChange?.();
    return { ok: true, message: `Pista ${rwy.name} lista.` };
  }

  public flipOrRemoveGroundAt(pos: Vec2, action: 'flip' | 'delete'): CommandResult {
    const edge = this.ground.findEdgeNear(pos, 0.065);
    if (edge) {
      if (action === 'flip') {
        this.ground.flipEdgeDirection(edge.id);
        this.addRadio('SYS', `Dirección de taxiway ${edge.id} invertida (unidireccional).`);
        this.callbacks.onSound?.('ack');
        return { ok: true, message: `Taxiway ${edge.id} invertida.` };
      } else {
        this.ground.removeEdge(edge.id);
        if (this.mode !== 'sandbox') {
          this.economy.money += Math.round(TAXIWAY_COSTS[edge.maxCategory] * 0.5);
        }
        this.addRadio('SYS', `Tramo de taxiway ${edge.id} demolido (+50% reembolso).`);
        return { ok: true, message: 'Taxiway eliminada.' };
      }
    }

    if (action === 'delete') {
      const stand = this.ground.stands.find((s) => distanceNm(pos, s.pos) < 0.08);
      if (stand) {
        if (stand.occupiedByAircraftId || stand.reservedByAircraftId) {
          return { ok: false, message: `El stand ${stand.name} está ocupado ahora mismo.` };
        }
        this.ground.stands = this.ground.stands.filter((s) => s.id !== stand.id);
        this.ground.edges = this.ground.edges.filter(
          (e) => e.fromNodeId !== stand.nodeId && e.toNodeId !== stand.nodeId
        );
        this.ground.nodes = this.ground.nodes.filter((n) => n.id !== stand.nodeId);
        if (this.mode !== 'sandbox') {
          this.economy.money += Math.round(STAND_COSTS[stand.maxCategory] * 0.5);
        }
        this.addRadio('SYS', `Stand ${stand.name} eliminado (+50% reembolso).`);
        return { ok: true, message: `Stand ${stand.name} eliminado.` };
      }
    }

    return { ok: false, message: 'Haz clic directamente sobre una taxiway o stand.' };
  }

  // ================= SIMPLE MODE INDEPENDENT NON-CROSSING RUNWAY BUILDER =================
  private static segsIntersectOrClose(a1: Vec2, a2: Vec2, b1: Vec2, b2: Vec2, minSepNm: number): boolean {
    const orient = (p: Vec2, q: Vec2, r: Vec2): number =>
      (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
    const o1 = orient(a1, a2, b1);
    const o2 = orient(a1, a2, b2);
    const o3 = orient(b1, b2, a1);
    const o4 = orient(b1, b2, a2);
    if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) {
      return true;
    }
    const ptSeg = (p: Vec2, u: Vec2, v: Vec2): number => {
      const dx = v.x - u.x;
      const dy = v.y - u.y;
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 1e-9) return distanceNm(p, u);
      const t = clamp(((p.x - u.x) * dx + (p.y - u.y) * dy) / lenSq, 0, 1);
      return Math.hypot(p.x - (u.x + t * dx), p.y - (u.y + t * dy));
    };
    // Check 5 sample points along each runway against the other so angled non-crossing runways maintain true clearance!
    for (let i = 0; i <= 4; i++) {
      const t = i / 4;
      const pa = { x: a1.x + (a2.x - a1.x) * t, y: a1.y + (a2.y - a1.y) * t };
      const pb = { x: b1.x + (b2.x - b1.x) * t, y: b1.y + (b2.y - b1.y) * t };
      if (ptSeg(pa, b1, b2) < minSepNm || ptSeg(pb, a1, a2) < minSepNm) return true;
    }
    return false;
  }

  /**
   * Computes a guaranteed independent, non-crossing runway placement alongside existing primary runways
   * at ANY player-chosen heading/angle (Simple Mode)!
   */
  public computeSimpleRunwayPreview(
    headingDeg: number,
    side: 1 | -1 = 1
  ): { threshold: Vec2; oppositeEnd: Vec2; center: Vec2; name: string; oppositeName: string; heading: number } {
    const primary = this.map.airports[0];
    const hdg = Math.round(normalizeHeading(headingDeg));
    const oppHdg = Math.round(normalizeHeading(hdg + 180));
    const lengthNm = 1.65;
    const dir = headingToVec(hdg);
    const half = lengthNm / 2;
    const baseRwy = primary.runways[0];
    const baseCenter = baseRwy
      ? {
          x: (baseRwy.threshold.x + baseRwy.oppositeEnd.x) / 2,
          y: (baseRwy.threshold.y + baseRwy.oppositeEnd.y) / 2,
        }
      : { x: 0, y: 0 };

    // Offset laterally perpendicular to the chosen heading so the new runway sits cleanly beside existing runways without crossing!
    const perp = headingToVec(normalizeHeading(hdg + side * 90));
    let offset = 0.78;
    let center: Vec2 = { x: baseCenter.x + perp.x * offset, y: baseCenter.y + perp.y * offset };
    let thr: Vec2 = { x: center.x - dir.x * half, y: center.y - dir.y * half };
    let opp: Vec2 = { x: center.x + dir.x * half, y: center.y + dir.y * half };

    for (let attempt = 0; attempt < 28; attempt++) {
      center = { x: baseCenter.x + perp.x * offset, y: baseCenter.y + perp.y * offset };
      thr = { x: center.x - dir.x * half, y: center.y - dir.y * half };
      opp = { x: center.x + dir.x * half, y: center.y + dir.y * half };

      const collides = primary.runways.some((r) =>
        SimulationEngine.segsIntersectOrClose(thr, opp, r.threshold, r.oppositeEnd, 0.58)
      );
      const onWater = isPointInSea(center, this.map) || isPointInSea(thr, this.map) || isPointInSea(opp, this.map);
      if (!collides && (!onWater || attempt >= 18)) break;
      offset += 0.36;
    }

    const numBase = String(Math.round(hdg / 10) || 36).padStart(2, '0');
    const oppBase = String(Math.round(oppHdg / 10) || 36).padStart(2, '0');
    const usedNames = new Set(primary.runways.map((r) => r.name));
    let name = numBase;
    let oppName = oppBase;
    if (usedNames.has(name) || primary.runways.some((r) => r.name.startsWith(numBase))) {
      const suffixes: [string, string][] = [
        ['L', 'R'],
        ['R', 'L'],
        ['C', 'C'],
        ['2', '2'],
        ['3', '3'],
      ];
      for (const [s1, s2] of suffixes) {
        if (!usedNames.has(`${numBase}${s1}`)) {
          name = `${numBase}${s1}`;
          oppName = `${oppBase}${s2}`;
          break;
        }
      }
    }

    return { threshold: thr, oppositeEnd: opp, center, name, oppositeName: oppName, heading: hdg };
  }

  public buildSimpleRunway(headingDeg: number, side: 1 | -1 = 1): CommandResult {
    const primary = this.map.airports[0];
    const maxRwys = this.getMaxPrimaryRunways();
    if (primary.runways.length >= maxRwys) {
      return {
        ok: false,
        message: `Límite máximo de pistas alcanzado (${primary.runways.length}/${maxRwys}).`,
      };
    }
    const cost = this.getNextSimpleRunwayCost();
    if (!this.spendMoney(cost)) {
      return {
        ok: false,
        message: `Necesitas €${cost.toLocaleString('es-ES')} para construir una nueva pista independiente.`,
      };
    }

    const preview = this.computeSimpleRunwayPreview(headingDeg, side);
    const rwy: Runway = {
      id: `${primary.icao}-SIM-${primary.runways.length + 1}`,
      airportIcao: primary.icao,
      name: preview.name,
      oppositeName: preview.oppositeName,
      threshold: preview.threshold,
      oppositeEnd: preview.oppositeEnd,
      heading: preview.heading,
      lengthNm: 1.65,
      ilsRangeNm: 18,
      glideslopeDeg: 3.0,
      active: true,
      role: 'BOTH',
      elevationFt: primary.elevationFt,
      maxCategory: 'HEAVY',
      customBuilt: true,
    };
    primary.runways.push(rwy);
    this.ground.syncRunwayMetadataAndNodes(primary);
    this.advanceContract('BUILD_RUNWAY', 1);

    this.addRadio(
      'SYS',
      `¡NUEVA PISTA INDEPENDIENTE ${rwy.name}/${rwy.oppositeName} (${formatHeading(rwy.heading)}°) CONSTRUIDA EN ${primary.icao}!`
    );
    this.callbacks.onPopup?.({
      pos: preview.center,
      text: `+RWY ${rwy.name}`,
      color: '#34d399',
      kind: 'ripple',
    });
    this.callbacks.onToast?.(`🛫 Nueva pista independiente ${rwy.name}/${rwy.oppositeName} operativa`, 'success');
    this.callbacks.onSound?.('unlock');
    this.callbacks.onTechChange?.();
    return { ok: true, message: `Pista ${rwy.name} operativa.` };
  }

  // ================= TECH TREE ACTIONS (RAIL ROUTE 4-TIER GREEN/RED) =================
  public researchTech(id: TechId): CommandResult {
    const node = getTechNode(id);
    const unlockedTier = this.getUnlockedTier();
    if (
      !canResearchNode(
        this.tech,
        node,
        this.economy.researchPoints,
        this.economy.redPoints,
        unlockedTier
      )
    ) {
      if (node.tier > unlockedTier) {
        return { ok: false, message: `Requiere Tier ${node.tier} desbloqueado.` };
      }
      return { ok: false, message: `Faltan puntos o requisitos previos para "${node.shortName}".` };
    }
    if (this.mode === 'career') {
      if (node.pointColor === 'red') this.economy.redPoints -= node.rpCost;
      else this.economy.researchPoints -= node.rpCost;
    }
    this.tech.researched.add(id);
    this.addRadio(
      'SYS',
      `Investigación completada: ${node.name}. Ahora puedes instalarla por €${node.moneyCost.toLocaleString('es-ES')}.`
    );
    this.callbacks.onSound?.('unlock');
    this.callbacks.onTechChange?.();
    return { ok: true, message: `Investigado: ${node.shortName}` };
  }

  public purchaseTech(id: TechId): CommandResult {
    const node = getTechNode(id);
    if (!canPurchaseNode(this.tech, node, this.economy.money)) {
      return { ok: false, message: `Fondos insuficientes o tecnología no investigada: ${node.shortName}.` };
    }
    if (this.mode !== 'sandbox') {
      this.economy.money -= node.moneyCost;
      this.economy.spentInfra += node.moneyCost;
    }
    this.tech.purchased.add(id);
    this.syncRunwaysFromTech();

    if (id === 'auto_takeoff') this.autoTakeoffEnabled = true;
    if (id === 'auto_ils_capture') this.autoIlsEnabled = true;

    if (id === 'radar_primary' || id === 'radar_ssr') {
      for (const ac of this.aircraft) {
        ac.lastReportPos = { ...ac.pos };
        ac.lastReportAlt = ac.altitude;
        ac.lastReportHeading = ac.heading;
        ac.lastReportTimeSec = this.simTimeSec;
      }
    }

    this.advanceContract('TECH_INSTALL', 1);
    this.addRadio('SYS', `¡MEJORA INSTALADA! ${node.name} — ${node.effectSummary}.`);
    this.callbacks.onToast?.(`⚙ Mejora instalada: ${node.shortName}`, 'success');
    this.callbacks.onSound?.('unlock');
    this.callbacks.onTechChange?.();
    return { ok: true, message: `Activado: ${node.shortName}` };
  }

  // ================= MULTI-AIRPORT & RUNWAY CONFIG =================
  public getAllAirports(): Airport[] {
    return [...this.map.airports, ...this.secondaryAirports];
  }

  public getActiveRunways(): Runway[] {
    const out: Runway[] = [];
    for (const ap of this.getAllAirports()) {
      for (const r of ap.runways) {
        if (r.active && (r.role ?? 'BOTH') !== 'CLOSED') out.push(r);
      }
    }
    if (out.length === 0) {
      const prim = this.map.airports[0].runways[0];
      if (prim) out.push(prim);
    }
    return out;
  }

  /** Active primary-airport runways accepting arrivals (role ARR or BOTH) */
  public getArrivalRunways(): Runway[] {
    const primary = this.map.airports[0];
    const eligible = primary.runways.filter(
      (r) => r.active && ((r.role ?? 'BOTH') === 'ARR' || (r.role ?? 'BOTH') === 'BOTH')
    );
    if (eligible.length > 0) return eligible;
    return [primary.runways.find((r) => r.active) ?? primary.runways[0]];
  }

  /** Active primary-airport runways accepting departures (role DEP or BOTH) */
  public getDepartureRunways(): Runway[] {
    const primary = this.map.airports[0];
    let eligible = primary.runways.filter(
      (r) => r.active && ((r.role ?? 'BOTH') === 'DEP' || (r.role ?? 'BOTH') === 'BOTH')
    );
    if (this.airportMode === 'advanced') {
      const connected = eligible.filter((r) => {
        const entry = this.ground.getRunwayEntryNode(r.id);
        return entry && this.ground.edges.some((e) => e.toNodeId === entry.id || (!e.oneWay && e.fromNodeId === entry.id));
      });
      if (connected.length > 0) eligible = connected;
    }
    if (eligible.length > 0) return eligible;
    return [primary.runways.find((r) => r.active) ?? primary.runways[0]];
  }

  public getActiveRunway(): Runway {
    const arrRwys = this.getArrivalRunways();
    return arrRwys[0] ?? this.map.airports[0].runways[0];
  }

  public getNextArrivalRunway(): Runway {
    const list = this.getArrivalRunways();
    const rwy = list[this.rrArrIdx % list.length];
    this.rrArrIdx = (this.rrArrIdx + 1) % Math.max(1, list.length);
    return rwy;
  }

  public getDefaultDepartureRunway(): Runway {
    const list = this.getDepartureRunways();
    // Prefer dedicated DEP runway when player segregated arrivals/departures!
    const dedicated = list.filter((r) => r.role === 'DEP');
    const pool = dedicated.length > 0 ? dedicated : list;
    const rwy = pool[this.rrDepIdx % pool.length];
    this.rrDepIdx = (this.rrDepIdx + 1) % Math.max(1, pool.length);
    return rwy;
  }

  public setRunwayRole(runwayId: string, role: RunwayRole): void {
    const primary = this.map.airports[0];
    const rwy = primary.runways.find((r) => r.id === runwayId);
    if (!rwy || !rwy.active) return;
    rwy.role = role;

    // Reassign airborne arrivals (not yet on short final) if their runway no longer accepts ARR
    if (role === 'DEP' || role === 'CLOSED') {
      const fallbackArr = this.getActiveRunway();
      for (const ac of this.aircraft) {
        if (
          ac.operation === 'ARR' &&
          ac.assignedRunwayId === runwayId &&
          ac.status !== 'ILS_FINAL' &&
          !this.isGroundStatus(ac.status)
        ) {
          ac.assignedRunwayId = fallbackArr.id;
        }
      }
    }
    // Reassign READY_DEP aircraft if their runway no longer accepts DEP
    if (role === 'ARR' || role === 'CLOSED') {
      const fallbackDep = this.getDefaultDepartureRunway();
      for (const ac of this.aircraft) {
        if (ac.status === 'READY_DEP' && ac.assignedRunwayId === runwayId && fallbackDep.id !== runwayId) {
          ac.assignedRunwayId = fallbackDep.id;
          ac.pos = { ...fallbackDep.threshold };
          ac.heading = fallbackDep.heading;
          ac.targetHeading = fallbackDep.heading;
          ac.commandedHeading = fallbackDep.heading;
        }
      }
    }

    const roleLbl =
      role === 'BOTH' ? 'ARR + DEP' : role === 'ARR' ? 'SOLO ATERRIZAJES' : role === 'DEP' ? 'SOLO DESPEGUES' : 'CERRADA';
    this.addRadio('SYS', `Pista ${rwy.name} configurada: ${roleLbl}.`);
    this.callbacks.onSound?.('ack');
    this.callbacks.onTechChange?.();
  }

  public getBuiltInRunwayPresets(): RunwayConfigPreset[] {
    const primary = this.map.airports[0];
    const unlocked = primary.runways.filter((r) => r.active);
    const presets: RunwayConfigPreset[] = [];
    if (unlocked.length === 0) return presets;

    const allMixedRoles: Record<string, RunwayRole> = {};
    for (const r of unlocked) allMixedRoles[r.id] = 'BOTH';

    presets.push({
      id: 'builtin-max',
      name: `Mixtas (${this.map.configLabels[0].split(' ')[0]})`,
      flipped: false,
      roles: allMixedRoles,
      builtIn: true,
    });

    if (unlocked.length >= 2) {
      const segRoles: Record<string, RunwayRole> = {};
      unlocked.forEach((r, idx) => {
        segRoles[r.id] = idx === 0 ? 'ARR' : idx === 1 ? 'DEP' : 'CLOSED';
      });
      const r0Normal = this.primaryEastConfig ? unlocked[0].oppositeName : unlocked[0].name;
      const r1Normal = this.primaryEastConfig ? unlocked[1].oppositeName : unlocked[1].name;
      const r0Flip = this.primaryEastConfig ? unlocked[0].name : unlocked[0].oppositeName;
      const r1Flip = this.primaryEastConfig ? unlocked[1].name : unlocked[1].oppositeName;
      presets.push({
        id: 'builtin-seg-a',
        name: `Segregada ${r0Normal} ARR / ${r1Normal} DEP`,
        flipped: false,
        roles: segRoles,
        builtIn: true,
      });
      presets.push({
        id: 'builtin-seg-b',
        name: `Segregada ${r0Flip} ARR / ${r1Flip} DEP`,
        flipped: true,
        roles: segRoles,
        builtIn: true,
      });
    } else {
      presets.push({
        id: 'builtin-flip',
        name: `Invertir (${this.map.configLabels[1].split(' ')[0]})`,
        flipped: true,
        roles: allMixedRoles,
        builtIn: true,
      });
    }

    if (unlocked.length >= 3) {
      const crossRoles: Record<string, RunwayRole> = {};
      unlocked.forEach((r, idx) => {
        crossRoles[r.id] = idx === 2 ? 'BOTH' : 'CLOSED';
      });
      presets.push({
        id: 'builtin-cross',
        name: `Viento Cruzado (${unlocked[2].name})`,
        flipped: false,
        roles: crossRoles,
        builtIn: true,
      });
    }

    return presets;
  }

  public applyRunwayPreset(preset: RunwayConfigPreset): void {
    if (this.primaryEastConfig !== preset.flipped) {
      this.flipPrimaryRunwayConfig();
    }
    const primary = this.map.airports[0];
    for (const r of primary.runways) {
      if (!r.active) continue;
      if (preset.roles[r.id]) {
        r.role = preset.roles[r.id];
      }
    }
    const fallbackArr = this.getActiveRunway();
    for (const ac of this.aircraft) {
      if (ac.operation === 'ARR' && ac.status !== 'ILS_FINAL' && !this.isGroundStatus(ac.status)) {
        const cur = this.getRunwayById(ac.assignedRunwayId);
        if (cur.airportIcao === primary.icao && (cur.role === 'DEP' || cur.role === 'CLOSED')) {
          ac.assignedRunwayId = fallbackArr.id;
        }
      }
    }
    this.addRadio('SYS', `Configuración de pistas aplicada: "${preset.name}".`);
    this.callbacks.onSound?.('unlock');
    this.callbacks.onTechChange?.();
  }

  public saveCurrentRunwayPreset(rawName: string): CommandResult {
    const clean = rawName.trim().slice(0, 22);
    if (clean.length < 2) return { ok: false, message: 'Escribe un nombre (mín. 2 caracteres).' };
    const primary = this.map.airports[0];
    const roles: Record<string, RunwayRole> = {};
    for (const r of primary.runways) {
      if (r.active) roles[r.id] = r.role ?? 'BOTH';
    }
    const preset: RunwayConfigPreset = {
      id: `RPRES-${this.nextPresetId++}`,
      name: clean,
      flipped: this.primaryEastConfig,
      roles,
    };
    this.runwayPresets.push(preset);
    this.addRadio('SYS', `Preset de pistas "${clean}" guardado.`);
    this.callbacks.onSound?.('save');
    this.callbacks.onTechChange?.();
    return { ok: true, message: `Preset "${clean}" guardado.` };
  }

  public removeRunwayPreset(id: string): void {
    this.runwayPresets = this.runwayPresets.filter((p) => p.id !== id);
    this.callbacks.onTechChange?.();
  }

  public getRunwayById(id: string): Runway {
    for (const ap of this.getAllAirports()) {
      const rwy = ap.runways.find((r) => r.id === id);
      if (rwy) return rwy;
    }
    return this.getActiveRunway();
  }

  public getAirportForRunway(rwyId: string): Airport {
    for (const ap of this.getAllAirports()) {
      if (ap.runways.some((r) => r.id === rwyId)) return ap;
    }
    return this.map.airports[0];
  }

  public getRunwayByNameOrIcao(query: string): Runway | undefined {
    const q = query.trim().toUpperCase();
    const active = this.getActiveRunways();
    return (
      active.find((r) => r.name.toUpperCase() === q) ??
      active.find((r) => (r.airportIcao ?? '').toUpperCase() === q) ??
      active.find((r) => `${r.airportIcao ?? ''}-${r.name}`.toUpperCase() === q)
    );
  }

  public getRunwayShortLabel(rwy: Runway): string {
    const apIcao = rwy.airportIcao ?? this.map.icao;
    if (apIcao === this.map.icao) return `RWY ${rwy.name}`;
    return `${apIcao} ${rwy.name}`;
  }

  public flipPrimaryRunwayConfig(): void {
    const primary = this.map.airports[0];
    this.primaryEastConfig = !this.primaryEastConfig;

    for (const rwy of primary.runways) {
      if (!rwy.active) continue;
      const tmpPos = { ...rwy.threshold };
      rwy.threshold = { ...rwy.oppositeEnd };
      rwy.oppositeEnd = tmpPos;

      const tmpName = rwy.name;
      rwy.name = rwy.oppositeName;
      rwy.oppositeName = tmpName;
      rwy.heading = normalizeHeading(rwy.heading + 180);
    }

    this.ground.syncRunwayMetadataAndNodes(primary);
    if (this.airportMode === 'advanced') {
      this.ground.flipAllOneWayEdges();
    }

    for (const ac of this.aircraft) {
      if (ac.status === 'READY_DEP') {
        const rwy = this.getRunwayById(ac.assignedRunwayId);
        ac.pos = { ...rwy.threshold };
        ac.heading = rwy.heading;
        ac.targetHeading = rwy.heading;
        ac.commandedHeading = rwy.heading;
      } else if (ac.status === 'TAXI_OUT' && ac.ground) {
        // Re-route taxiing departures cleanly to the new threshold
        const rwyEntry = this.ground.getRunwayEntryNode(ac.assignedRunwayId);
        const near = this.ground.findNearestNode(ac.pos, 0.45);
        const newPath = near && rwyEntry ? this.ground.findPath(near.id, rwyEntry.id, ac.category) : null;
        if (newPath) {
          ac.ground.pathNodeIds = newPath;
          ac.ground.pathIndex = 0;
          ac.ground.targetRunwayNodeId = rwyEntry?.id ?? null;
        }
      }
    }

    const cfgName = this.primaryEastConfig ? this.map.configLabels[1] : this.map.configLabels[0];
    this.addRadio('SYS', `Configuración de pistas de ${primary.icao} cambiada a ${cfgName}.`);
    this.callbacks.onSound?.('ack');
    this.callbacks.onTechChange?.();
  }

  public canPlaceAirportAt(pos: Vec2): { valid: boolean; reason?: string } {
    if (this.secondaryAirports.length >= 3) return { valid: false, reason: 'Máximo 3 aeropuertos secundarios' };
    if (Math.hypot(pos.x, pos.y) > this.map.airspaceRadiusNm - 4.5) {
      return { valid: false, reason: 'Demasiado cerca del límite TMA' };
    }
    if (isPointInSea(pos, this.map)) return { valid: false, reason: 'No construible en el mar' };
    for (const rz of this.map.restrictedZones) {
      if (rz.kind === 'nature' && pointInPolygon(pos, rz.polygon)) {
        return { valid: false, reason: `Zona protegida (${rz.name})` };
      }
    }
    for (const tz of this.map.terrainZones) {
      if (tz.msaFt >= 4500 && pointInPolygon(pos, tz.polygon)) {
        return { valid: false, reason: `Terreno montañoso (${tz.name})` };
      }
    }
    for (const ap of this.getAllAirports()) {
      if (distanceNm(pos, ap.position) < 6.5) return { valid: false, reason: `Demasiado cerca de ${ap.icao}` };
    }
    return { valid: true };
  }

  public buildSecondaryAirport(rawIcao: string, pos: Vec2, headingDeg: number): CommandResult {
    if (!this.hasTech('secondary_airport')) {
      return { ok: false, message: 'Investiga y compra "Aeropuertos Secundarios" en el árbol de Mejoras.' };
    }
    const check = this.canPlaceAirportAt(pos);
    if (!check.valid) return { ok: false, message: `Ubicación no válida: ${check.reason}.` };

    const cleanIcao = rawIcao.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    if (cleanIcao.length < 3) return { ok: false, message: 'El código debe tener 3-4 letras (ej: REUS, SLL).' };
    if (this.getAllAirports().some((a) => a.icao.toUpperCase() === cleanIcao)) {
      return { ok: false, message: `Ya existe un aeropuerto llamado "${cleanIcao}".` };
    }
    if (!this.spendMoney(SECONDARY_AIRPORT_BUILD_COST_EUR)) {
      return { ok: false, message: `Necesitas €${SECONDARY_AIRPORT_BUILD_COST_EUR.toLocaleString('es-ES')}.` };
    }

    const hdg = Math.round(normalizeHeading(headingDeg));
    const oppHdg = Math.round(normalizeHeading(hdg + 180));
    const rwyName = String(Math.round(hdg / 10) || 36).padStart(2, '0');
    const oppName = String(Math.round(oppHdg / 10) || 36).padStart(2, '0');
    const lengthNm = 1.45;
    const landDir = headingToVec(hdg);
    const half = lengthNm / 2;

    const secElevFt = Math.max(250, this.map.airports[0].elevationFt);
    const rwy: Runway = {
      id: `${cleanIcao}-${rwyName}`,
      airportIcao: cleanIcao,
      name: rwyName,
      oppositeName: oppName,
      threshold: { x: pos.x - landDir.x * half, y: pos.y - landDir.y * half },
      oppositeEnd: { x: pos.x + landDir.x * half, y: pos.y + landDir.y * half },
      heading: hdg,
      lengthNm,
      ilsRangeNm: 14,
      glideslopeDeg: 3.0,
      active: true,
      elevationFt: secElevFt,
      maxCategory: 'HEAVY',
    };

    const newAp: Airport = {
      icao: cleanIcao,
      name: `Aeropuerto Secundario ${cleanIcao}`,
      position: { x: Number(pos.x.toFixed(2)), y: Number(pos.y.toFixed(2)) },
      elevationFt: secElevFt,
      runways: [rwy],
      isSecondary: true,
    };

    this.secondaryAirports.push(newAp);
    this.addRadio('SYS', `¡AEROPUERTO SECUNDARIO ${cleanIcao} (RWY ${rwyName}/${oppName}) OPERATIVO!`);
    this.callbacks.onSound?.('unlock');
    this.callbacks.onTechChange?.();
    return { ok: true, message: `Aeropuerto ${cleanIcao} operativo.` };
  }

  public removeSecondaryAirport(icao: string): void {
    const idx = this.secondaryAirports.findIndex((a) => a.icao === icao);
    if (idx === -1) return;
    const ap = this.secondaryAirports[idx];
    const rwyIds = new Set(ap.runways.map((r) => r.id));
    this.secondaryAirports.splice(idx, 1);

    const fallbackRwy = this.getActiveRunway();
    for (const ac of this.aircraft) {
      if (rwyIds.has(ac.assignedRunwayId)) {
        ac.assignedRunwayId = fallbackRwy.id;
        ac.clearedIls = false;
        ac.commandedIls = false;
        if (ac.status === 'ILS_LOC' || ac.status === 'ILS_FINAL' || ac.status === 'APPROACH_CLEARED') {
          ac.status = 'AIRBORNE';
        }
      }
    }
    this.customRoutes = this.customRoutes.filter((r) => !rwyIds.has(r.runwayId));

    const refund = Math.round(SECONDARY_AIRPORT_BUILD_COST_EUR * 0.5);
    if (this.mode !== 'sandbox') this.economy.money += refund;
    this.addRadio('SYS', `Aeropuerto secundario ${icao} clausurado.`);
    this.callbacks.onTechChange?.();
  }

  // ================= CUSTOM WAYPOINTS & ROUTES =================
  /** All navigable fixes (in Career mode, built-in map fixes are completely hidden — only player-placed custom waypoints exist!) */
  public getAllFixes(): NavFix[] {
    if (!this.areMapFixesUnlocked()) {
      return [...this.customFixes];
    }
    return [...this.map.fixes, ...this.customFixes];
  }

  /** Fixes visible on radar scope (excludes hidden Endless ATC route-only beacons unless selected) */
  public getVisibleFixes(): NavFix[] {
    return this.getAllFixes().filter((f) => !f.hidden);
  }

  public getFixById(id: string): NavFix | undefined {
    const upper = id.toUpperCase();
    const customHit = this.customFixes.find((f) => f.id.toUpperCase() === upper);
    if (customHit) return customHit;
    if (!this.areMapFixesUnlocked()) return undefined;
    return this.map.fixes.find((f) => f.id.toUpperCase() === upper);
  }

  public addCustomWaypoint(rawName: string, pos: Vec2): CommandResult {
    const maxWps = this.getMaxWaypoints();
    if (maxWps <= 0) {
      return { ok: false, message: 'Desbloquea "Red de Waypoints I (10 WP)" en Tier 1 de MEJORAS.' };
    }
    if (this.customFixes.length >= maxWps) {
      return {
        ok: false,
        message: `Límite de waypoints alcanzado (${this.customFixes.length}/${maxWps}). Amplía a 25 WP o ∞ en MEJORAS.`,
      };
    }
    const clean = rawName.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (clean.length < 2) return { ok: false, message: 'Mínimo 2 caracteres (ej: COSTA).' };
    if (this.getFixById(clean)) return { ok: false, message: `Ya existe "${clean}".` };
    if (!this.spendMoney(WAYPOINT_PLACE_COST_EUR)) {
      return { ok: false, message: `Necesitas €${WAYPOINT_PLACE_COST_EUR}.` };
    }

    const wp: NavFix = {
      id: clean,
      name: clean,
      pos: { x: Number(pos.x.toFixed(2)), y: Number(pos.y.toFixed(2)) },
      kind: 'CUSTOM',
      custom: true,
    };
    this.customFixes.push(wp);
    this.advanceContract('PLACE_WAYPOINT', 1);
    this.callbacks.onPopup?.({ pos: wp.pos, text: `+WP ${wp.id}`, color: '#38bdf8', kind: 'ripple' });
    this.addRadio('SYS', `Waypoint propio "${wp.id}" instalado (${this.customFixes.length}/${Number.isFinite(maxWps) ? maxWps : '∞'}).`);
    this.callbacks.onSound?.('build');
    return { ok: true, message: `Waypoint ${wp.id} creado.` };
  }

  public removeCustomWaypoint(fixId: string): CommandResult {
    const idx = this.customFixes.findIndex((f) => f.id === fixId);
    if (idx === -1) return { ok: false, message: 'Waypoint no encontrado.' };
    this.customFixes.splice(idx, 1);

    for (const ac of this.aircraft) {
      if (ac.directFixId === fixId) ac.directFixId = null;
      if (ac.commandedDirectFixId === fixId) ac.commandedDirectFixId = null;
      if (ac.hold?.anchorFixId === fixId) ac.hold.anchorFixId = null;
    }
    for (const route of this.customRoutes) {
      route.legs = route.legs.filter((l) => l.fixId !== fixId);
    }
    this.customRoutes = this.customRoutes.filter((r) => r.legs.length > 0);
    if (this.mode !== 'sandbox') this.economy.money += Math.round(WAYPOINT_PLACE_COST_EUR * 0.5);
    this.addRadio('SYS', `Waypoint "${fixId}" retirado.`);
    return { ok: true, message: `Waypoint ${fixId} eliminado.` };
  }

  public addCustomRoute(routeInput: Omit<CustomRoute, 'id'>): CommandResult {
    if (routeInput.kind === 'STAR' && !this.hasTech('star_routes')) {
      return { ok: false, message: 'Desbloquea "Rutas de Llegada (STAR)" en Mejoras.' };
    }
    if (routeInput.kind === 'SID' && !this.hasTech('sid_routes')) {
      return { ok: false, message: 'Desbloquea "Rutas de Salida (SID)" en Mejoras.' };
    }
    const cleanName = routeInput.name.trim().toUpperCase().slice(0, 12);
    if (cleanName.length < 2) return { ok: false, message: 'Nombre inválido.' };
    if (routeInput.legs.length === 0) return { ok: false, message: 'Añade al menos 1 waypoint.' };

    const route: CustomRoute = { ...routeInput, id: `RTE-${this.nextRouteId++}`, name: cleanName };
    this.customRoutes.push(route);
    this.advanceContract('CREATE_ROUTE', 1);
    const rwy = this.getRunwayById(route.runwayId);
    this.addRadio('SYS', `Ruta ${route.kind} "${route.name}" creada para ${this.getRunwayShortLabel(rwy)}.`);
    this.callbacks.onToast?.(`🧭 Ruta ${route.kind} "${route.name}" activada`, 'success');
    this.callbacks.onSound?.('unlock');
    return { ok: true, message: `Ruta ${route.name} guardada.` };
  }

  public removeCustomRoute(routeId: string): void {
    this.customRoutes = this.customRoutes.filter((r) => r.id !== routeId);
    for (const ac of this.aircraft) {
      if (ac.activeRouteId === routeId) ac.activeRouteId = null;
      if (ac.commandedRouteId === routeId) ac.commandedRouteId = null;
    }
  }

  public getRouteById(routeId: string | null): CustomRoute | undefined {
    if (!routeId) return undefined;
    return this.customRoutes.find((r) => r.id === routeId);
  }

  public getRouteByName(name: string): CustomRoute | undefined {
    const q = name.trim().toUpperCase();
    return (
      this.customRoutes.find((r) => r.name.toUpperCase() === q) ??
      this.customRoutes.find((r) => r.name.toUpperCase().startsWith(q))
    );
  }

  // ================= SHIFT CONTRACTS, RUSH HOUR & GROUND ALERTS =================
  public getBlockedGroundCount(): number {
    if (this.airportMode !== 'advanced') return 0;
    return this.aircraft.filter(
      (a) =>
        (a.status === 'LANDING_ROLL' || a.status === 'TAXI_IN' || a.status === 'AT_STAND' || a.status === 'TAXI_OUT') &&
        Boolean(a.ground?.waitingReason) &&
        a.ground?.waitingReason !== 'Cediendo paso en rodadura'
    ).length;
  }

  /** Eurocontrol-style Arrival Manager (AMAN) sequence sorted by ETA to threshold */
  public getArrivalSequence(): AmanEntry[] {
    const arrivals = this.aircraft.filter(
      (a) =>
        a.operation === 'ARR' &&
        a.status !== 'PRE_ENTRY' &&
        a.status !== 'DIVERTING_EXT' &&
        !this.isGroundStatus(a.status) &&
        a.status !== 'LANDED' &&
        a.status !== 'DEPARTED'
    );

    const raw = arrivals.map((ac) => {
      const rwy = this.getRunwayById(ac.assignedRunwayId);
      const distNm = distanceNm(ac.pos, rwy.threshold);
      const effSpeed = Math.max(125, ac.speed);
      const etaSec = Math.round((distNm / effSpeed) * 3600);
      return {
        ac,
        rwy,
        distNm,
        etaSec,
      };
    });

    raw.sort((a, b) => a.etaSec - b.etaSec);

    const lastByRwy = new Map<string, { distNm: number; category: WakeCategory }>();
    const out: AmanEntry[] = [];
    for (const item of raw) {
      const prev = lastByRwy.get(item.rwy.id);
      const gapNm = prev ? Number(Math.max(0, item.distNm - prev.distNm).toFixed(1)) : null;
      const reqWakeNm = prev ? getIcaoWakeMinNm(prev.category, item.ac.category) : MIN_SEP_HORIZ_NM;
      const wakeAlert = gapNm !== null && gapNm < reqWakeNm + 0.4;
      lastByRwy.set(item.rwy.id, { distNm: item.distNm, category: item.ac.category });

      out.push({
        aircraftId: item.ac.id,
        callsign: item.ac.callsign,
        category: item.ac.category,
        runwayId: item.rwy.id,
        runwayName: item.rwy.name,
        distNm: Number(item.distNm.toFixed(1)),
        etaSec: item.etaSec,
        gapNmToAhead: gapNm,
        reqWakeNm,
        wakeAlert,
        established: item.ac.status === 'ILS_LOC' || item.ac.status === 'ILS_FINAL' || item.ac.clearedIls,
        priority: item.ac.priority,
      });
    }
    return out;
  }

  private updateTacticalEvent(dt: number): void {
    const ev = this.tacticalEvent;
    if (ev.kind !== 'NONE') {
      ev.remainingSec -= dt;
      if (ev.remainingSec <= 0) {
        if (ev.kind === 'FOD' && ev.affectedRunwayId) {
          const rwy = this.map.airports[0].runways.find((r) => r.id === ev.affectedRunwayId);
          if (rwy) {
            rwy.role = ev.previousRole ?? 'BOTH';
            this.addRadio('SYS', `✅ Pista ${rwy.name} despejada tras inspección FOD y reabierta (${rwy.role}).`);
            this.callbacks.onToast?.(`✅ Pista ${rwy.name} reabierta tras inspección FOD`, 'success');
          }
        } else if (ev.kind === 'CROSSWIND_GUST') {
          this.addRadio('SYS', `✅ Ráfagas cruzadas remitiendo en ${this.map.icao}.`);
        }
        this.tacticalEvent = { kind: 'NONE', title: '', remainingSec: 0 };
        this.tacticalCooldownSec = 185;
        this.callbacks.onTechChange?.();
      }
      return;
    }

    // Only trigger tactical micro-events during calm phases after first 3 ops
    if (this.rushWave.phase !== 'CALM' || this.economy.landedCount + this.economy.departedCount < 3) return;
    this.tacticalCooldownSec -= dt;
    if (this.tacticalCooldownSec > 0) return;

    const openPrimary = this.map.airports[0].runways.filter(
      (r) => r.active && (r.role ?? 'BOTH') !== 'CLOSED'
    );
    if (openPrimary.length >= 2 && Math.random() < 0.55) {
      const target = openPrimary[openPrimary.length - 1];
      const prevRole = target.role ?? 'BOTH';
      target.role = 'CLOSED';
      // Reassign non-final arrivals to another open runway
      const fallback = openPrimary[0];
      for (const ac of this.aircraft) {
        if (ac.operation === 'ARR' && ac.assignedRunwayId === target.id && ac.status !== 'ILS_FINAL' && !this.isGroundStatus(ac.status)) {
          ac.assignedRunwayId = fallback.id;
        }
      }
      this.tacticalEvent = {
        kind: 'FOD',
        title: `🚧 INSPECCIÓN FOD EN PISTA ${target.name}`,
        remainingSec: 45,
        affectedRunwayId: target.id,
        previousRole: prevRole,
      };
      this.addRadio('WARN', `🚧 AVISO FOD: Pista ${target.name} cerrada 45 s por inspección de restos. Usa otra pista o esperas HOLD.`);
      this.callbacks.onToast?.(`🚧 FOD en Pista ${target.name} — cerrada 45s`, 'warn');
      this.callbacks.onSound?.('emergency');
      this.callbacks.onTechChange?.();
    } else if (this.weather.dynamicEnabled) {
      const msg = this.weather.applyPreset('wind_shift', this.map.icao, this.map.initialWind);
      this.tacticalEvent = {
        kind: 'CROSSWIND_GUST',
        title: `💨 RÁFAGA DE VIENTO (${formatHeading(this.wind.fromDeg)}°/${Math.round(this.wind.speedKt)}kt)`,
        remainingSec: 55,
      };
      this.addRadio('WARN', msg);
      this.callbacks.onToast?.(`💨 Cambio brusco de viento (${formatHeading(this.wind.fromDeg)}°/${Math.round(this.wind.speedKt)}kt)`, 'warn');
      this.callbacks.onSound?.('wave');
      this.callbacks.onTechChange?.();
    } else {
      this.tacticalCooldownSec = 140;
    }
  }

  private createContractForIndex(idx: number): ShiftContract | null {
    if (this.airportMode === 'classic') return null;
    if (this.airportMode === 'simple') {
      const simpleChain: Omit<ShiftContract, 'id' | 'progress'>[] = [
        { title: 'Diseña 2 waypoints propios en el TMA', kind: 'PLACE_WAYPOINT', target: 2, rewardMoney: 1600, rewardGreenRp: 0, rewardRedRp: 0 },
        { title: 'Crea tu primera ruta STAR o SID', kind: 'CREATE_ROUTE', target: 1, rewardMoney: 2200, rewardGreenRp: 0, rewardRedRp: 0 },
        { title: 'Aterriza 4 vuelos sin incidentes', kind: 'LANDINGS', target: 4, rewardMoney: 2600, rewardGreenRp: 0, rewardRedRp: 0 },
        { title: 'Construye una 2ª pista independiente', kind: 'BUILD_RUNWAY', target: 1, rewardMoney: 4000, rewardGreenRp: 0, rewardRedRp: 0 },
        { title: 'Supera una Hora Punta limpia (0 STCA)', kind: 'RUSH_HOUR', target: 1, rewardMoney: 3500, rewardGreenRp: 0, rewardRedRp: 0 },
      ];
      if (idx < simpleChain.length) {
        return { id: `CTR-${idx}`, progress: 0, ...simpleChain[idx] };
      }
      const rot = (idx - simpleChain.length) % 3;
      if (rot === 0) return { id: `CTR-${idx}`, progress: 0, title: 'Gestiona 6 operaciones (ARR + DEP)', kind: 'OPS', target: 6, rewardMoney: 3000, rewardGreenRp: 0, rewardRedRp: 0 };
      if (rot === 1) return { id: `CTR-${idx}`, progress: 0, title: 'Alcanza una racha limpia de 5 vuelos', kind: 'STREAK', target: 5, rewardMoney: 3200, rewardGreenRp: 0, rewardRedRp: 0 };
      return { id: `CTR-${idx}`, progress: 0, title: 'Supera una Hora Punta sin conflictos', kind: 'RUSH_HOUR', target: 1, rewardMoney: 3800, rewardGreenRp: 0, rewardRedRp: 0 };
    }

    // Advanced Mode (Airport Tycoon)
    const advChain: Omit<ShiftContract, 'id' | 'progress'>[] = [
      { title: 'Aterriza 2 vuelos en pista inicial', kind: 'LANDINGS', target: 2, rewardMoney: 1800, rewardGreenRp: 2, rewardRedRp: 0 },
      { title: 'Instala tu 1ª mejora del árbol', kind: 'TECH_INSTALL', target: 1, rewardMoney: 2000, rewardGreenRp: 2, rewardRedRp: 0 },
      { title: 'Construye un 2º Stand en Plataforma', kind: 'BUILD_STAND', target: 1, rewardMoney: 2500, rewardGreenRp: 2, rewardRedRp: 1 },
      { title: 'Construye una Terminal de pasajeros', kind: 'BUILD_TERMINAL', target: 1, rewardMoney: 4200, rewardGreenRp: 3, rewardRedRp: 1 },
      { title: 'Supera una Hora Punta sin conflictos', kind: 'RUSH_HOUR', target: 1, rewardMoney: 3800, rewardGreenRp: 3, rewardRedRp: 2 },
    ];
    if (idx < advChain.length) {
      return { id: `CTR-${idx}`, progress: 0, ...advChain[idx] };
    }
    const rot = (idx - advChain.length) % 3;
    if (rot === 0) return { id: `CTR-${idx}`, progress: 0, title: 'Completa 6 operaciones (ARR + DEP)', kind: 'OPS', target: 6, rewardMoney: 3500, rewardGreenRp: 3, rewardRedRp: 1 };
    if (rot === 1) return { id: `CTR-${idx}`, progress: 0, title: 'Alcanza una racha limpia de 6 vuelos', kind: 'STREAK', target: 6, rewardMoney: 4000, rewardGreenRp: 2, rewardRedRp: 2 };
    return { id: `CTR-${idx}`, progress: 0, title: 'Atiende 2 vuelos Heavy/Prioritarios', kind: 'HEAVY_OPS', target: 2, rewardMoney: 4500, rewardGreenRp: 3, rewardRedRp: 2 };
  }

  private advanceContract(kind: ShiftContract['kind'], amount: number, absoluteValue = false): void {
    const c = this.activeContract;
    if (!c || c.kind !== kind) return;
    c.progress = absoluteValue ? Math.max(c.progress, amount) : c.progress + amount;
    if (c.progress < c.target) return;

    // Contract completed!
    if (this.mode !== 'sandbox') {
      this.economy.money += c.rewardMoney;
    }
    if (this.airportMode === 'advanced' && this.mode === 'career' && (c.rewardGreenRp > 0 || c.rewardRedRp > 0)) {
      this.awardOpsPoints(c.rewardGreenRp, c.rewardRedRp);
    }

    const ptLabel =
      this.airportMode === 'advanced' && this.mode === 'career'
        ? `${c.rewardGreenRp > 0 ? ` +${c.rewardGreenRp}🟢` : ''}${c.rewardRedRp > 0 ? ` +${c.rewardRedRp}🔴` : ''}`
        : '';
    const moneyLabel = this.mode === 'sandbox' ? '' : `+€${c.rewardMoney.toLocaleString('es-ES')}`;
    const rewardStr = [moneyLabel, ptLabel.trim()].filter(Boolean).join(' · ');

    this.addRadio('SYS', `¡CONTRATO CUMPLIDO! "${c.title}"${rewardStr ? ` (${rewardStr})` : ''}.`);
    this.callbacks.onToast?.(`🏆 Objetivo cumplido: ${c.title}${rewardStr ? ` (${rewardStr})` : ''}`, 'success');
    this.callbacks.onPopup?.({
      pos: this.map.airports[0]?.position ?? { x: 0, y: 0 },
      text: `🏆 ${rewardStr || 'OBJETIVO OK'}`,
      color: '#facc15',
      kind: 'ripple',
    });
    this.callbacks.onSound?.('unlock');

    this.contractIndex += 1;
    this.activeContract = this.createContractForIndex(this.contractIndex);
    this.callbacks.onTechChange?.();
  }

  private updateRushWave(dt: number): void {
    const w = this.rushWave;
    w.timerSec -= dt;
    if (w.timerSec > 0) return;

    if (w.phase === 'CALM') {
      w.phase = 'WARNING';
      w.timerSec = 20;
      w.waveNumber += 1;
      w.conflictsDuringWave = 0;
      this.addRadio(
        'WARN',
        `⚡ AVISO HORA PUNTA #${w.waveNumber}: oleada de tráfico intenso en 20 s (${this.airportMode === 'classic' ? '×1.5 SCORE' : '+30% ingresos'}). ¡Prepara secuencias y esperas!`
      );
      this.callbacks.onToast?.(`⚡ HORA PUNTA #${w.waveNumber} en 20s — ¡Prepárate!`, 'warn');
      this.callbacks.onSound?.('wave');
    } else if (w.phase === 'WARNING') {
      w.phase = 'ACTIVE';
      w.timerSec = 75;
      this.addRadio(
        'SYS',
        `⚡ HORA PUNTA #${w.waveNumber} ACTIVA (75 s): +70% densidad de tráfico · ${this.airportMode === 'classic' ? '×1.5 SCORE' : '+30% bonificación'}.`
      );
      this.callbacks.onToast?.(`⚡ HORA PUNTA #${w.waveNumber} EN CURSO (${this.airportMode === 'classic' ? '×1.5 SCORE' : '+30% €'})`, 'warn');
      this.callbacks.onSound?.('wave');
    } else {
      // ACTIVE -> CALM
      const clean = w.conflictsDuringWave === 0;
      w.phase = 'CALM';
      w.timerSec = 125;
      if (clean) {
        if (this.airportMode === 'classic') {
          this.classicScore.score = Number((this.classicScore.score + 3.0).toFixed(1));
          this.classicScore.skill = Number(Math.min(99, this.classicScore.skill + 1.0).toFixed(1));
          updateClassicMapRecord(this.map.id, this.classicScore.score, this.classicScore.skill, this.economy.bestStreak);
          this.addRadio('SYS', `✅ HORA PUNTA #${w.waveNumber} SUPERADA SIN CONFLICTOS! (+3.0 SCORE · +1.0 SKILL)`);
          this.callbacks.onToast?.(`✅ Hora Punta #${w.waveNumber} impecable (+3.0 SCORE)`, 'success');
        } else {
          const bonusEur = 1800;
          if (this.mode !== 'sandbox') this.economy.money += bonusEur;
          if (this.airportMode === 'advanced' && this.mode === 'career') {
            this.awardOpsPoints(1, 1);
          }
          const ptTag = this.airportMode === 'advanced' && this.mode === 'career' ? ' +1🟢 +1🔴' : '';
          this.addRadio('SYS', `✅ HORA PUNTA #${w.waveNumber} SUPERADA SIN CONFLICTOS! (+€${bonusEur.toLocaleString('es-ES')}${ptTag})`);
          this.callbacks.onToast?.(`✅ Hora Punta #${w.waveNumber} impecable (+€${bonusEur}${ptTag})`, 'success');
          this.advanceContract('RUSH_HOUR', 1);
        }
        this.callbacks.onPopup?.({
          pos: this.map.airports[0]?.position ?? { x: 0, y: 0 },
          text: this.airportMode === 'classic' ? '+3.0 SCORE' : '+€1.800 HORA PUNTA',
          color: '#34d399',
          kind: 'ripple',
        });
        this.callbacks.onSound?.('unlock');
      } else {
        this.addRadio('SYS', `Hora Punta #${w.waveNumber} finalizada (${w.conflictsDuringWave} incidente(s)). Tráfico volviendo a normal.`);
        this.callbacks.onToast?.(`Hora Punta #${w.waveNumber} finalizada`, 'info');
      }
    }
  }

  // ================= GAME LIFECYCLE & SAVE/LOAD =================
  public startNewGame(
    mode: GameMode,
    airportMode: AirportSimMode = 'simple',
    mapId: MapId = this.map.id
  ): void {
    this.map = cloneMapDefinition(mapId);
    for (const ap of this.map.airports) {
      for (const r of ap.runways) {
        r.airportIcao = ap.icao;
        if (!r.role) r.role = 'BOTH';
      }
    }

    // Airport-independent progression: in Simple & Advanced modes, start ONLY with the single original runway!
    // (In Control Clásico Endless ATC, preserve ALL authentic/imported runways of the airport.)
    if (airportMode !== 'classic' && this.map.airports[0]?.runways.length > 1) {
      this.map.airports[0].runways = [this.map.airports[0].runways[0]];
      this.map.airports[0].runways[0].active = true;
      this.map.airports[0].runways[0].role = 'BOTH';
    }

    this.primaryEastConfig = false;
    this.mode = airportMode === 'classic' ? 'sandbox' : mode;
    this.airportMode = airportMode;
    this.autoTakeoffEnabled = false;
    this.autoIlsEnabled = false;
    this.simTimeSec = 0;
    this.simSpeed = 1;
    this.weather.reset(this.map.initialWind);
    this.aircraft = [];
    this.customFixes = [];
    this.customRoutes = [];
    this.secondaryAirports = [];
    this.runwayPresets = [];
    this.selectedAircraftId = null;
    this.radioLog = [];
    this.activeConflictPairs.clear();
    this.terrainWarnedIds.clear();
    this.stormWarnedIds.clear();
    this.groundWarnedIds.clear();
    this.usedCallsigns.clear();
    this.runwayBusyUntilSec.clear();
    this.economy = this.createInitialEconomy(this.mode);
    this.classicScore = { score: 0, skill: 0, handledCount: 0 };
    this.rushWave = { phase: 'CALM', timerSec: 115, waveNumber: 0, conflictsDuringWave: 0 };
    this.tacticalEvent = { kind: 'NONE', title: '', remainingSec: 0 };
    this.tacticalCooldownSec = 170;
    this.lastLandingByRunway.clear();
    this.lastComboTierReached = 1.0;
    this.contractIndex = 0;
    this.activeContract = this.createContractForIndex(0);

    const isBareCareer = airportMode === 'advanced' && this.mode === 'career';
    this.ground.resetWithStarterLayout(this.map.airports[0], this.map, isBareCareer);
    this.resetTechForMode(this.mode);

    // Load predefined STAR/SID procedures ONLY in Classic (or imported Endless maps in Classic)
    if (airportMode === 'classic' && this.map.predefinedRoutes && this.map.predefinedRoutes.length > 0) {
      for (const pr of this.map.predefinedRoutes) {
        this.customRoutes.push({
          ...JSON.parse(JSON.stringify(pr)),
          id: `RTE-${this.nextRouteId++}`,
        });
      }
    }

    // In Classic mode with >=2 runways, auto-segregate runway 0 (ARR) and runway 1 (DEP) like Endless ATC!
    const primRwys = this.map.airports[0].runways.filter((r) => r.active);
    if (airportMode === 'classic' && primRwys.length >= 2) {
      primRwys[0].role = 'ARR';
      primRwys[1].role = 'DEP';
    }

    const rwy = this.getActiveRunway();
    const modeTag =
      airportMode === 'classic'
        ? 'CONTROL CLÁSICO (ENDLESS ATC)'
        : airportMode === 'advanced'
          ? 'MODO AVANZADO (Airport Tycoon)'
          : 'MODO SIMPLE (Arquitecto TMA)';

    if (isBareCareer) {
      this.lastClearanceLine = `${this.map.icao} Tycoon · Inicio desde cero: 1 pista (${rwy.name}, sin ILS), 1 stand (S1) y sin waypoints. Aterriza en VISUAL (VIS) para ganar 🟢 y €.`
    } else if (airportMode === 'simple') {
      this.lastClearanceLine = `${this.map.icao} · Arquitecto TMA · Waypoints, STAR/SID, HOLD e ILS CAT I listos desde el minuto 0. Diseña tu espacio aéreo y expande pistas con €.`
    } else if (airportMode === 'classic') {
      const rCount = this.customRoutes.length;
      this.lastClearanceLine = `${this.map.icao} · Endless ATC Clásico · ${primRwys.length} pista(s)${rCount > 0 ? ` · ${rCount} STAR/SID activas` : ''}. Consigue máxima puntuación sin conflictos.`;
    } else {
      this.lastClearanceLine = `${this.map.icao} · ${modeTag} · RWY ${rwy.name}.`;
    }

    this.addRadio('SYS', `Turno iniciado en ${this.map.name} (${this.map.icao}) · ${modeTag}.`);
    if (isBareCareer) {
      this.addRadio(
        'SYS',
        'Inicio Tycoon: solo dispones de 1 pista en visual (sin ILS), 1 stand (S1) y sin waypoints. ¡Aterriza aviones en el embudo visual para desbloquear mejoras en 4 Tiers!'
      );
    } else if (airportMode === 'simple') {
      this.addRadio(
        'SYS',
        'Arquitecto TMA: radar 38 NM, waypoints propios, rutas STAR/SID, HOLD e ILS CAT I ya operativos. Usa EXPANSIÓN (€) para mejorar ILS o añadir nuevas pistas.'
      );
    }

    this.spawnArrival('inside-close');
    this.spawnArrival('inside-mid');
    this.spawnArrival('pre-entry-near');
    if (this.hasSsr()) this.spawnArrival('pre-entry');

    if (airportMode === 'advanced') {
      this.spawnStarterGroundTraffic();
    } else {
      this.spawnDeparture();
    }

    this.nextArrivalTimer = airportMode === 'classic' ? 24 : 30;
    this.nextDepartureTimer = airportMode === 'classic' ? 34 : 44;
    this.callbacks.onTechChange?.();
  }

  public exportSaveData(): SaveGameData {
    return {
      version: SAVE_VERSION,
      savedAtIso: new Date().toISOString(),
      mapId: this.map.id,
      mode: this.mode,
      airportMode: this.airportMode,
      simTimeSec: this.simTimeSec,
      primaryEastConfig: this.primaryEastConfig,
      trafficDensity: this.trafficDensity,
      autoTakeoffEnabled: this.autoTakeoffEnabled,
      autoIlsEnabled: this.autoIlsEnabled,
      classicScore: { ...this.classicScore },
      rushWave: { ...this.rushWave },
      contractIndex: this.contractIndex,
      activeContract: this.activeContract ? { ...this.activeContract } : null,
      economy: {
        ...this.economy,
        money: Number.isFinite(this.economy.money) ? this.economy.money : -1,
      },
      techResearched: [...this.tech.researched],
      techPurchased: [...this.tech.purchased],
      wind: { ...this.weather.wind },
      dynamicWeatherEnabled: this.weather.dynamicEnabled,
      fogBanks: JSON.parse(JSON.stringify(this.weather.fogBanks)),
      stormCells: JSON.parse(JSON.stringify(this.weather.stormCells)),
      primaryRunways: JSON.parse(JSON.stringify(this.map.airports[0].runways)),
      runwayPresets: JSON.parse(JSON.stringify(this.runwayPresets)),
      secondaryAirports: JSON.parse(JSON.stringify(this.secondaryAirports)),
      customFixes: JSON.parse(JSON.stringify(this.customFixes)),
      customRoutes: JSON.parse(JSON.stringify(this.customRoutes)),
      ground: this.ground.exportState(),
      aircraft: JSON.parse(JSON.stringify(this.aircraft)),
      selectedAircraftId: this.selectedAircraftId,
      radioLog: JSON.parse(JSON.stringify(this.radioLog.slice(-45))),
      lastClearanceLine: this.lastClearanceLine,
    };
  }

  public importSaveData(save: SaveGameData): void {
    this.map = cloneMapDefinition(save.mapId);
    if (Array.isArray(save.primaryRunways) && save.primaryRunways.length > 0) {
      this.map.airports[0].runways = JSON.parse(JSON.stringify(save.primaryRunways));
    }
    for (const ap of this.map.airports) {
      for (const r of ap.runways) {
        r.airportIcao = ap.icao;
        if (!r.role) r.role = 'BOTH';
      }
    }

    this.mode = save.mode;
    this.airportMode = save.airportMode;
    this.simTimeSec = save.simTimeSec || 0;
    this.simSpeed = 1;
    this.primaryEastConfig = Boolean(save.primaryEastConfig);
    this.trafficDensity = save.trafficDensity ?? 'normal';
    this.autoTakeoffEnabled = Boolean(save.autoTakeoffEnabled);
    this.autoIlsEnabled = Boolean(save.autoIlsEnabled);
    this.classicScore = save.classicScore ?? { score: 0, skill: 0, handledCount: 0 };
    this.rushWave = save.rushWave
      ? { ...save.rushWave }
      : { phase: 'CALM', timerSec: 115, waveNumber: 0, conflictsDuringWave: 0 };
    this.contractIndex = save.contractIndex ?? 0;
    this.activeContract =
      save.activeContract !== undefined
        ? (save.activeContract ? { ...save.activeContract } : null)
        : this.createContractForIndex(this.contractIndex);
    this.runwayPresets = JSON.parse(JSON.stringify(save.runwayPresets ?? []));

    const baseEco = this.createInitialEconomy(save.mode);
    this.economy = {
      ...baseEco,
      ...save.economy,
      comboMultiplier: save.economy?.comboMultiplier ?? 1.0,
      bestCombo: save.economy?.bestCombo ?? 1.0,
      money: save.mode === 'sandbox' ? Number.POSITIVE_INFINITY : (save.economy?.money ?? baseEco.money),
    };
    this.lastComboTierReached = this.economy.comboMultiplier;
    this.tacticalEvent = { kind: 'NONE', title: '', remainingSec: 0 };
    this.lastLandingByRunway.clear();

    this.tech.researched = new Set(save.techResearched ?? []);
    this.tech.purchased = new Set(save.techPurchased ?? []);

    this.weather.reset(save.wind ?? this.map.initialWind);
    this.weather.dynamicEnabled = save.dynamicWeatherEnabled ?? true;
    this.weather.fogBanks = JSON.parse(JSON.stringify(save.fogBanks ?? []));
    this.weather.stormCells = JSON.parse(JSON.stringify(save.stormCells ?? []));

    this.secondaryAirports = JSON.parse(JSON.stringify(save.secondaryAirports ?? []));
    this.customFixes = JSON.parse(JSON.stringify(save.customFixes ?? []));
    this.customRoutes = JSON.parse(JSON.stringify(save.customRoutes ?? []));
    this.aircraft = JSON.parse(JSON.stringify(save.aircraft ?? []));
    this.selectedAircraftId = save.selectedAircraftId ?? null;
    this.radioLog = JSON.parse(JSON.stringify(save.radioLog ?? []));
    this.lastClearanceLine = save.lastClearanceLine || `Partida cargada en ${this.map.name} (${this.map.icao}).`;

    if (save.ground) {
      this.ground.importState(save.ground);
    } else {
      this.ground.resetWithStarterLayout(this.map.airports[0], this.map, this.mode === 'career');
    }
    this.ground.syncRunwayMetadataAndNodes(this.map.airports[0]);

    const maxNum = (ids: string[]): number =>
      ids.reduce((acc, id) => {
        const m = id.match(/(\d+)$/);
        return m ? Math.max(acc, parseInt(m[1], 10)) : acc;
      }, 0);
    this.nextId = maxNum(this.aircraft.map((a) => a.id)) + 1;
    this.nextRouteId = maxNum(this.customRoutes.map((r) => r.id)) + 1;
    this.nextPresetId = maxNum(this.runwayPresets.map((p) => p.id)) + 1;
    this.nextRadioId = this.radioLog.reduce((m, r) => Math.max(m, r.id), 0) + 1;

    this.usedCallsigns = new Set(this.aircraft.map((a) => a.callsign));
    this.activeConflictPairs.clear();
    this.terrainWarnedIds.clear();
    this.stormWarnedIds.clear();
    this.groundWarnedIds.clear();
    this.runwayBusyUntilSec.clear();
    this.nextArrivalTimer = 24;
    this.nextDepartureTimer = 36;

    this.addRadio('SYS', `Partida restaurada: ${this.map.name} (${this.map.icao}) · ${this.economy.landedCount} ARR / ${this.economy.departedCount} DEP.`);
    this.callbacks.onSound?.('save');
    this.callbacks.onTechChange?.();
  }

  private pickDepartureTarget(): { exitFixId: string | null; exitHeadingDeg?: number; label: string } {
    if (this.areMapFixesUnlocked()) {
      const exitFixes = this.map.fixes.filter((f) => f.kind === 'EXIT');
      if (exitFixes.length > 0) {
        const chosen = exitFixes[Math.floor(Math.random() * exitFixes.length)];
        return { exitFixId: chosen.id, label: `vía ${chosen.id}` };
      }
    }
    const headings = [20, 80, 145, 205, 265, 325];
    const hdg = headings[Math.floor(Math.random() * headings.length)];
    return { exitFixId: null, exitHeadingDeg: hdg, label: `rumbo salida ${formatHeading(hdg)}°` };
  }

  private compassSectorName(bearingFromCenterDeg: number): string {
    const dirs = ['Norte', 'Noreste', 'Este', 'Sureste', 'Sur', 'Suroeste', 'Oeste', 'Noroeste'];
    const idx = Math.round(normalizeHeading(bearingFromCenterDeg) / 45) % 8;
    return dirs[idx];
  }

  private spawnStarterGroundTraffic(): void {
    const rwy = this.getDefaultDepartureRunway();
    const stand1 = this.ground.stands[0];
    const stand2 = this.ground.stands[1];

    if (stand1) {
      const { airline, template, flightNumber } = this.generateUniqueCallsign();
      const depTgt = this.pickDepartureTarget();
      const ac: Aircraft = this.createBaseAircraft(flightNumber, airline.name, template, 'DEP', rwy.id);
      ac.exitFixId = depTgt.exitFixId;
      ac.exitHeadingDeg = depTgt.exitHeadingDeg;
      ac.pos = { ...stand1.pos };
      ac.heading = stand1.headingDeg;
      ac.targetHeading = stand1.headingDeg;
      ac.commandedHeading = stand1.headingDeg;
      ac.altitude = rwy.elevationFt;
      ac.speed = 0;

      const plan = this.ground.planTaxiOut(stand1, rwy.id, ac.category);
      if (plan) {
        ac.status = 'TAXI_OUT';
        ac.ground = {
          pathNodeIds: plan.pathNodeIds,
          pathIndex: 1,
          assignedStandId: null,
          targetRunwayNodeId: plan.entryNode.id,
          turnaroundRemainingSec: 0,
          turnaroundTotalSec: 0,
          waitingReason: null,
          landingRewardPaid: true,
        };
      } else {
        ac.status = 'READY_DEP';
        ac.pos = { ...rwy.threshold };
      }
      this.aircraft.push(ac);
    }

    if (stand2) {
      const { airline, template, flightNumber } = this.generateUniqueCallsign();
      const ac: Aircraft = this.createBaseAircraft(flightNumber, airline.name, template, 'ARR', rwy.id);
      ac.status = 'AT_STAND';
      ac.pos = { ...stand2.pos };
      ac.heading = stand2.headingDeg;
      ac.altitude = rwy.elevationFt;
      ac.speed = 0;
      stand2.occupiedByAircraftId = ac.id;
      ac.ground = {
        pathNodeIds: [],
        pathIndex: 0,
        assignedStandId: stand2.id,
        targetRunwayNodeId: null,
        turnaroundRemainingSec: 22,
        turnaroundTotalSec: 30,
        waitingReason: null,
        landingRewardPaid: true,
      };
      this.aircraft.push(ac);
    }
  }

  private createBaseAircraft(
    callsign: string,
    airlineName: string,
    template: ReturnType<typeof pickRandomAirlineAndAircraft>['template'],
    operation: Aircraft['operation'],
    runwayId: string
  ): Aircraft {
    return {
      id: `AC-${this.nextId++}`,
      callsign,
      airlineName,
      aircraftType: template.code,
      category: template.category,
      operation,
      status: 'AIRBORNE',
      pos: { x: 0, y: 0 },
      heading: 245,
      targetHeading: 245,
      commandedHeading: 245,
      currentTurnRateDegPerSec: 0,
      track: 245,
      altitude: 14,
      targetAltitude: 6000,
      commandedAltitude: 6000,
      verticalSpeedFpm: 0,
      speed: 0,
      targetSpeed: 220,
      commandedSpeed: 220,
      currentAccelKtPerSec: 0,
      minSpeed: template.minSpeed,
      maxSpeed: template.maxSpeed,
      finalSpeed: template.finalSpeed,
      turnRateDegPerSec: template.turnRateDegPerSec,
      climbRateFpm: template.climbRateFpm,
      descentRateFpm: template.descentRateFpm,
      assignedRunwayId: runwayId,
      clearedIls: false,
      commandedIls: false,
      directFixId: null,
      commandedDirectFixId: null,
      exitFixId: null,
      entryFixId: null,
      hold: null,
      commandedHold: false,
      activeRouteId: null,
      commandedRouteId: null,
      routeLegIndex: 0,
      ground: null,
      lastReportPos: { x: 0, y: 0 },
      lastReportAlt: 14,
      lastReportHeading: 245,
      lastReportTimeSec: this.simTimeSec,
      nextReportTimeSec: this.simTimeSec + PROCEDURAL_REPORT_INTERVAL_SEC,
      pendingOrders: [],
      trail: [],
      trailTimer: 0,
      conflict: false,
      proximityAlert: false,
      proximityCaution: false,
      conflictWith: [],
      terrainWarning: false,
      stormWarning: false,
      goAroundCount: 0,
      spawnTimeSec: this.simTimeSec,
      readyTimeSec: this.simTimeSec,
      rewardMoney: template.rewardMoney,
      rewardRp: template.rewardRp,
      rewardRedRp: template.rewardRedRp ?? 0,
      isVipSuper: template.isVipSuper ?? false,
      highlightTimer: 3,
    };
  }

  public getAircraftById(id: string | null): Aircraft | undefined {
    if (!id) return undefined;
    return this.aircraft.find((ac) => ac.id === id);
  }

  public isControllable(ac: Aircraft | undefined): boolean {
    if (!ac) return false;
    return (
      ac.status !== 'PRE_ENTRY' &&
      !this.isGroundStatus(ac.status) &&
      ac.status !== 'LANDED' &&
      ac.status !== 'DEPARTED'
    );
  }

  public selectAircraft(id: string | null): void {
    this.selectedAircraftId = id;
  }

  public setSimSpeed(speed: number): void {
    this.simSpeed = speed;
  }

  public addRadio(
    speaker: RadioMessage['speaker'],
    text: string,
    callsign?: string
  ): void {
    const msg: RadioMessage = {
      id: this.nextRadioId++,
      simTimeSec: this.simTimeSec,
      speaker,
      callsign,
      text,
    };
    this.radioLog.push(msg);
    if (this.radioLog.length > 70) this.radioLog.shift();
    if (speaker === 'ATC' || speaker === 'WARN' || speaker === 'SYS') {
      this.lastClearanceLine = text;
    }
    this.callbacks.onRadio?.(msg);
  }

  private generateUniqueCallsign(): ReturnType<typeof pickRandomAirlineAndAircraft> {
    const allowHeavy = this.hasTech('heavy_license');
    const allowVip = this.hasTech('vip_cargo_contracts');
    const customAirlines = this.map.customAirlines;
    for (let i = 0; i < 20; i++) {
      const pick = pickRandomAirlineAndAircraft(allowHeavy, allowVip, customAirlines);
      if (!this.usedCallsigns.has(pick.flightNumber)) {
        this.usedCallsigns.add(pick.flightNumber);
        return pick;
      }
    }
    const fallback = pickRandomAirlineAndAircraft(allowHeavy, allowVip, customAirlines);
    fallback.flightNumber = `${fallback.airline.icao}${Math.floor(1000 + Math.random() * 8999)}`;
    this.usedCallsigns.add(fallback.flightNumber);
    return fallback;
  }

  public spawnArrival(
    placement: 'pre-entry' | 'pre-entry-near' | 'inside-close' | 'inside-mid' = 'pre-entry'
  ): Aircraft {
    const useNamedFixes = this.areMapFixesUnlocked();
    const entryFixes = this.map.fixes.filter((f) => f.kind === 'ENTRY');
    const candidates = [...entryFixes].sort(() => Math.random() - 0.5);
    let chosenFix = candidates[0];
    let bestClearance = -1;

    for (const fix of candidates) {
      let minDist = 999;
      for (const ac of this.aircraft) {
        if (!this.isGroundStatus(ac.status)) {
          minDist = Math.min(minDist, distanceNm(fix.pos, ac.pos));
        }
      }
      if (minDist > bestClearance) {
        bestClearance = minDist;
        chosenFix = fix;
      }
    }

    const rwy = this.getNextArrivalRunway();
    const { airline, template, flightNumber } = this.generateUniqueCallsign();

    const fixDist = Math.max(1, Math.hypot(chosenFix.pos.x, chosenFix.pos.y));
    const ux = chosenFix.pos.x / fixDist;
    const uy = chosenFix.pos.y / fixDist;

    let spawnRadiusNm: number;
    let isPreEntry = true;
    if (placement === 'inside-close') {
      spawnRadiusNm = 12.5 + Math.random() * 2.0;
      isPreEntry = false;
    } else if (placement === 'inside-mid') {
      spawnRadiusNm = 23 + Math.random() * 4;
      isPreEntry = false;
    } else if (placement === 'pre-entry-near') {
      spawnRadiusNm = this.map.airspaceRadiusNm + 2.5 + Math.random() * 2.2;
      isPreEntry = true;
    } else {
      spawnRadiusNm = this.map.airspaceRadiusNm + 6.5 + Math.random() * 4.0;
      isPreEntry = true;
    }

    const pos = {
      x: ux * spawnRadiusNm + (Math.random() - 0.5) * 1.8,
      y: uy * spawnRadiusNm + (Math.random() - 0.5) * 1.8,
    };

    const outDir = headingToVec(normalizeHeading(rwy.heading + 180));
    const interceptTarget = {
      x: rwy.threshold.x + outDir.x * 11,
      y: rwy.threshold.y + outDir.y * 11,
    };
    const initialHeading = Math.round(bearingDeg(pos, isPreEntry ? chosenFix.pos : interceptTarget));
    const elevOffset = Math.round(rwy.elevationFt / 500) * 500;
    const baseAlt =
      placement === 'inside-close'
        ? 4500 + elevOffset
        : placement === 'inside-mid'
          ? 7000 + elevOffset
          : (chosenFix.defaultAltFt ?? 9000 + elevOffset);
    const startSpeed = clamp(225, template.minSpeed + 20, template.maxSpeed - 20);

    const ac = this.createBaseAircraft(flightNumber, airline.name, template, 'ARR', rwy.id);
    ac.status = isPreEntry ? 'PRE_ENTRY' : 'AIRBORNE';
    ac.pos = pos;
    ac.heading = initialHeading;
    ac.targetHeading = initialHeading;
    ac.commandedHeading = initialHeading;
    ac.track = initialHeading;
    ac.altitude = baseAlt;
    ac.targetAltitude = baseAlt;
    ac.commandedAltitude = baseAlt;
    ac.speed = startSpeed;
    ac.targetSpeed = startSpeed;
    ac.commandedSpeed = startSpeed;
    ac.entryFixId = useNamedFixes ? chosenFix.id : null;
    ac.lastReportPos = { ...pos };
    ac.lastReportAlt = baseAlt;
    ac.lastReportHeading = initialHeading;
    ac.trail = [{ ...pos }];
    ac.highlightTimer = isPreEntry ? 0 : 4;

    // Priority / Emergency flights (~14% after first 2 ops, max 1 active at a time)
    const opsDone = this.economy.landedCount + this.economy.departedCount;
    const hasActivePriority = this.aircraft.some((a) => Boolean(a.priority));
    if (opsDone >= 2 && !hasActivePriority && Math.random() < 0.14) {
      const roll = Math.random();
      const kind: PriorityKind = roll < 0.4 ? 'MEDEVAC' : roll < 0.78 ? 'LOW_FUEL' : 'VIP';
      ac.priority = kind;
      ac.priorityDeadlineSec = this.simTimeSec + (kind === 'LOW_FUEL' ? 235 : kind === 'MEDEVAC' ? 255 : 285);
      ac.highlightTimer = 8;
    }

    this.aircraft.push(ac);
    if (!isPreEntry) {
      const entryDesc = useNamedFixes
        ? `vía ${chosenFix.id}`
        : `sector ${this.compassSectorName(bearingDeg({ x: 0, y: 0 }, pos))}`;
      const checkInMsg = `${this.getApproachCallName()}, ${ac.callsign} (${ac.aircraftType}) en ${entryDesc}, ${ac.altitude} ft, rumbo ${formatHeading(ac.heading)}°.`;
      this.addRadio('PILOT', checkInMsg, ac.callsign);
      this.callbacks.onSound?.('contact');
      this.callbacks.onSpeak?.(`${this.getApproachCallName()}, ${ac.callsign}, ${ac.altitude} ft.`, ac.callsign);
    }
    return ac;
  }

  public spawnDeparture(): Aircraft {
    const rwy = this.getDefaultDepartureRunway();
    const depTgt = this.pickDepartureTarget();
    const { airline, template, flightNumber } = this.generateUniqueCallsign();

    const ac = this.createBaseAircraft(flightNumber, airline.name, template, 'DEP', rwy.id);
    ac.exitFixId = depTgt.exitFixId;
    ac.exitHeadingDeg = depTgt.exitHeadingDeg;
    ac.rewardMoney = Math.round(template.rewardMoney * 0.9);
    ac.altitude = rwy.elevationFt;

    // In Advanced Mode, try spawning departures at a free connected stand so they taxi out automatically!
    if (this.airportMode === 'advanced') {
      const freeStand = this.ground.stands.find(
        (s) =>
          !s.occupiedByAircraftId &&
          !s.reservedByAircraftId &&
          categoryFits(ac.category, s.maxCategory) &&
          this.ground.planTaxiOut(s, rwy.id, ac.category) !== null
      );
      if (freeStand) {
        const plan = this.ground.planTaxiOut(freeStand, rwy.id, ac.category)!;
        ac.status = 'TAXI_OUT';
        ac.pos = { ...freeStand.pos };
        ac.heading = freeStand.headingDeg;
        ac.targetHeading = freeStand.headingDeg;
        ac.commandedHeading = freeStand.headingDeg;
        ac.ground = {
          pathNodeIds: plan.pathNodeIds,
          pathIndex: 1,
          assignedStandId: null,
          targetRunwayNodeId: plan.entryNode.id,
          turnaroundRemainingSec: 0,
          turnaroundTotalSec: 0,
          waitingReason: null,
          landingRewardPaid: true,
        };
        this.aircraft.push(ac);
        this.addRadio(
          'PILOT',
          `Rodadura, ${ac.callsign} (${ac.aircraftType}) saliendo de ${freeStand.name} rodando a cabecera ${rwy.name}, ${depTgt.label}.`,
          ac.callsign
        );
        return ac;
      }
    }

    // Simple / Classic Mode (or fallback): spawn directly ready at threshold
    ac.status = 'READY_DEP';
    ac.pos = { ...rwy.threshold };
    ac.heading = rwy.heading;
    ac.targetHeading = rwy.heading;
    ac.commandedHeading = rwy.heading;
    ac.track = rwy.heading;
    ac.lastReportPos = { ...rwy.threshold };
    this.aircraft.push(ac);
    this.addRadio(
      'PILOT',
      `Torre, ${ac.callsign} (${ac.aircraftType}) listo en cabecera ${rwy.name}, salida ${depTgt.label}.`,
      ac.callsign
    );
    return ac;
  }

  private getPilotReactionDelaySec(urgent = false): number {
    if (this.hasTech('pilot_comms')) {
      return urgent ? 0.55 + Math.random() * 0.25 : 0.9 + Math.random() * 0.5;
    }
    if (urgent) return 1.1 + Math.random() * 0.5;
    return 2.4 + Math.random() * 1.4;
  }

  private queuePilotOrder(
    ac: Aircraft,
    order: Omit<PendingPilotOrder, 'executeAtSec'>,
    urgent = false
  ): void {
    const delay = this.getPilotReactionDelaySec(urgent);

    for (const existing of ac.pendingOrders) {
      if (order.heading !== undefined) delete existing.heading;
      if (order.altitude !== undefined) delete existing.altitude;
      if (order.speed !== undefined) delete existing.speed;
      if (order.directFixId !== undefined) delete existing.directFixId;
      if (order.clearedIls !== undefined) delete existing.clearedIls;
      if (order.assignedRunwayId !== undefined) delete existing.assignedRunwayId;
      if (order.holdFixId !== undefined) delete existing.holdFixId;
      if (order.cancelHold !== undefined) delete existing.cancelHold;
      if (order.routeId !== undefined) delete existing.routeId;
      if (order.divertExternal !== undefined) delete existing.divertExternal;
      if (order.goAround !== undefined) delete existing.goAround;
    }
    ac.pendingOrders = ac.pendingOrders.filter(
      (o) =>
        o.heading !== undefined ||
        o.altitude !== undefined ||
        o.speed !== undefined ||
        o.directFixId !== undefined ||
        o.clearedIls !== undefined ||
        o.assignedRunwayId !== undefined ||
        o.holdFixId !== undefined ||
        o.cancelHold !== undefined ||
        o.routeId !== undefined ||
        o.divertExternal !== undefined ||
        o.goAround !== undefined
    );

    ac.pendingOrders.push({ ...order, executeAtSec: this.simTimeSec + delay });
  }

  public clearExternalDivert(ac: Aircraft): CommandResult {
    if (ac.operation !== 'ARR') return { ok: false, message: 'Solo las llegadas pueden desviarse.' };
    if (!this.isControllable(ac)) return { ok: false, message: `${ac.callsign} no está en vuelo controlado.` };

    const outHdg = Math.round(bearingDeg({ x: 0, y: 0 }, ac.pos));
    ac.commandedHeading = outHdg;
    ac.commandedAltitude = Math.max(10000, Math.round(ac.altitude / 1000) * 1000);
    ac.commandedSpeed = Math.min(ac.maxSpeed, 250);
    ac.commandedIls = false;
    ac.commandedDirectFixId = null;
    ac.commandedHold = false;
    ac.commandedRouteId = null;

    this.queuePilotOrder(ac, {
      divertExternal: true,
      heading: outHdg,
      altitude: ac.commandedAltitude,
      speed: ac.commandedSpeed,
      clearedIls: false,
      directFixId: null,
      cancelHold: true,
      routeId: null,
    });
    ac.highlightTimer = 2.0;
    this.addRadio(
      'ATC',
      `${ac.callsign}, desviado a aeropuerto alternativo fuera del TMA. Rumbo ${formatHeading(outHdg)}°, ascienda ${ac.commandedAltitude} ft.`,
      ac.callsign
    );
    this.callbacks.onSound?.('ack');
    return { ok: true, message: `${ac.callsign} desviado al alternativo.`, targetAircraftId: ac.id };
  }

  public transmitStagedOrder(staged: StagedOrder): CommandResult {
    const ac = this.getAircraftById(staged.aircraftId);
    if (!ac) return { ok: false, message: 'Aeronave no encontrada.' };
    if (!this.isControllable(ac)) return { ok: false, message: `${ac.callsign} no acepta órdenes ahora.` };

    const rwy = this.getRunwayById(staged.assignedRunwayId || ac.assignedRunwayId);
    const ap = this.getAirportForRunway(rwy.id);
    const parts: string[] = [];
    const pending: Omit<PendingPilotOrder, 'executeAtSec'> = {};

    if (staged.dirtyRunway && ac.operation === 'ARR') {
      ac.assignedRunwayId = rwy.id;
      pending.assignedRunwayId = rwy.id;
      if (!staged.dirtyIls) {
        parts.push(
          ap.isSecondary
            ? `desvíe hacia aeropuerto secundario ${ap.icao} pista ${rwy.name}`
            : `espere pista ${rwy.name}`
        );
      }
    }

    if (staged.dirtyAltitude) {
      const clampedAlt = clamp(Math.round(staged.altitude / 100) * 100, this.getMinSafeAltFt(), 16000);
      ac.commandedAltitude = clampedAlt;
      pending.altitude = clampedAlt;
      const verb = clampedAlt > ac.altitude + 150 ? 'ascienda' : clampedAlt < ac.altitude - 150 ? 'descienda' : 'mantenga';
      parts.push(`${verb} ${clampedAlt} ft`);
    }

    if (staged.dirtySpeed) {
      const clampedSpd = clamp(Math.round(staged.speed / 5) * 5, ac.minSpeed, ac.maxSpeed);
      ac.commandedSpeed = clampedSpd;
      pending.speed = clampedSpd;
      parts.push(`velocidad ${clampedSpd} kt`);
    }

    if (staged.dirtyRoute) {
      if (staged.routeId) {
        const rte = this.getRouteById(staged.routeId);
        if (rte) {
          ac.commandedRouteId = rte.id;
          ac.commandedDirectFixId = null;
          ac.commandedHold = false;
          ac.assignedRunwayId = rte.runwayId;
          pending.routeId = rte.id;
          pending.assignedRunwayId = rte.runwayId;
          pending.directFixId = null;
          pending.cancelHold = true;
          parts.push(`autorizado ${rte.kind} ${rte.name}`);
        }
      } else {
        ac.commandedRouteId = null;
        pending.routeId = null;
      }
    } else if (staged.dirtyHold) {
      if (staged.holdRequested) {
        if (!this.hasTech('holding_patterns')) return { ok: false, message: 'Desbloquea Holds en Mejoras.' };
        ac.commandedHold = true;
        ac.commandedIls = false;
        ac.commandedRouteId = null;
        pending.holdFixId = staged.holdFixId;
        pending.clearedIls = false;
        pending.routeId = null;
        parts.push(staged.holdFixId ? `espera sobre ${staged.holdFixId}` : 'espera en posición actual');
      } else {
        ac.commandedHold = false;
        pending.cancelHold = true;
        parts.push('abandone espera');
      }
    } else if (staged.dirtyDirect && staged.directFixId) {
      const fix = this.getFixById(staged.directFixId);
      if (fix) {
        ac.commandedDirectFixId = fix.id;
        ac.commandedHeading = Math.round(bearingDeg(ac.pos, fix.pos));
        ac.commandedHold = false;
        ac.commandedRouteId = null;
        pending.directFixId = fix.id;
        pending.cancelHold = true;
        pending.routeId = null;
        parts.push(`directo ${fix.id}`);
      }
    } else if (staged.dirtyHeading) {
      const normHdg = Math.round(normalizeHeading(staged.heading));
      ac.commandedHeading = normHdg;
      ac.commandedDirectFixId = null;
      ac.commandedHold = false;
      ac.commandedRouteId = null;
      pending.heading = normHdg;
      pending.directFixId = null;
      pending.cancelHold = true;
      pending.routeId = null;
      if (!staged.clearedIls && ac.commandedIls) {
        ac.commandedIls = false;
        pending.clearedIls = false;
      }
      parts.push(`rumbo ${formatHeading(normHdg)}°`);
    }

    if (staged.dirtyIls && ac.operation === 'ARR') {
      ac.commandedIls = staged.clearedIls;
      pending.clearedIls = staged.clearedIls;
      pending.assignedRunwayId = rwy.id;
      if (staged.clearedIls) {
        ac.commandedDirectFixId = null;
        ac.commandedHold = false;
        ac.commandedRouteId = null;
        pending.directFixId = null;
        pending.cancelHold = true;
        pending.routeId = null;
        const ilsAlt = this.getIlsInterceptAlt(rwy);
        if (!staged.dirtyAltitude && ac.commandedAltitude > ilsAlt + 1000) {
          ac.commandedAltitude = ilsAlt;
          pending.altitude = ilsAlt;
          parts.push(`descienda ${ilsAlt} ft`);
        }
        parts.push(
          this.hasIls()
            ? `autorizado ILS ${this.getRunwayShortLabel(rwy)}`
            : `autorizado aproximación visual ${this.getRunwayShortLabel(rwy)}`
        );

        if (rwy.maxCategory && !categoryFits(ac.category, rwy.maxCategory)) {
          this.addRadio('WARN', `AVISO PISTA: ${rwy.name} es demasiado corta para ${ac.callsign} (${ac.category}).`);
        }
        const wx = this.getAirportWeatherStatus(ap);
        if (!wx.canLand) {
          this.addRadio('WARN', `AVISO METEO: ${ap.icao} bajo mínimos (${wx.reason}).`);
        }
      } else {
        parts.push('cancele aproximación ILS');
      }
    }

    if (parts.length === 0) return { ok: true, message: 'Sin cambios pendientes.', targetAircraftId: ac.id };

    this.queuePilotOrder(ac, pending);
    ac.highlightTimer = 2.0;

    const fullCall = `${ac.callsign} (${ac.aircraftType}), ${parts.join(', ')}.`;
    this.addRadio('ATC', fullCall, ac.callsign);
    this.callbacks.onSound?.('ack');
    this.callbacks.onSpeak?.(`Recibido, ${parts.join(', ')}, ${ac.callsign}.`, ac.callsign);
    return { ok: true, message: fullCall, targetAircraftId: ac.id };
  }

  public isRunwayOccupied(runwayId: string): boolean {
    if (this.simTimeSec < (this.runwayBusyUntilSec.get(runwayId) ?? 0)) return true;
    return this.aircraft.some(
      (a) =>
        a.assignedRunwayId === runwayId &&
        (a.status === 'TAKEOFF_ROLL' || a.status === 'LANDING_ROLL')
    );
  }

  private isRunwayOrCrossingBusy(rwy: Runway): boolean {
    if (this.simTimeSec < (this.runwayBusyUntilSec.get(rwy.id) ?? 0)) return true;
    for (const crossId of rwy.crossingRunwayIds ?? []) {
      if (this.simTimeSec < (this.runwayBusyUntilSec.get(crossId) ?? 0)) return true;
    }
    return false;
  }

  private markRunwayBusy(rwy: Runway, durationSec: number): void {
    const until = this.simTimeSec + durationSec;
    this.runwayBusyUntilSec.set(rwy.id, Math.max(this.runwayBusyUntilSec.get(rwy.id) ?? 0, until));
    // Interlock intersecting crosswind runways!
    for (const crossId of rwy.crossingRunwayIds ?? []) {
      this.runwayBusyUntilSec.set(
        crossId,
        Math.max(this.runwayBusyUntilSec.get(crossId) ?? 0, until - 3)
      );
    }
  }

  public clearForTakeoff(aircraftId?: string): CommandResult {
    const target = aircraftId
      ? this.aircraft.find((a) => a.id === aircraftId && a.status === 'READY_DEP')
      : this.aircraft.find((a) => a.status === 'READY_DEP');

    if (!target) return { ok: false, message: 'No hay aeronaves listas en cabecera para despegar.' };

    const rwy = this.getRunwayById(target.assignedRunwayId);
    if (this.isRunwayOrCrossingBusy(rwy)) {
      return {
        ok: false,
        message: `Pista ${rwy.name} (o pista cruzada) ocupada. Espera unos segundos antes de despegar a ${target.callsign}.`,
      };
    }

    const climbAlt = this.getDepartureClimbAlt(rwy);
    target.status = 'TAKEOFF_ROLL';
    target.ground = null;
    target.pos = { ...rwy.threshold };
    target.heading = rwy.heading;
    target.targetHeading = rwy.heading;
    target.commandedHeading = rwy.heading;
    target.targetAltitude = climbAlt;
    target.commandedAltitude = climbAlt;
    target.targetSpeed = 220;
    target.commandedSpeed = 220;
    target.highlightTimer = 3;
    this.markRunwayBusy(rwy, 17);
    this.selectedAircraftId = target.id;

    let sidNote = '';
    if (this.hasTech('sid_routes') && target.exitFixId) {
      const autoSid =
        this.customRoutes.find((r) => r.kind === 'SID' && r.autoFixId === target.exitFixId && r.runwayId === rwy.id) ??
        this.customRoutes.find((r) => r.kind === 'SID' && r.autoFixId === target.exitFixId);

      if (autoSid) {
        target.activeRouteId = autoSid.id;
        target.commandedRouteId = autoSid.id;
        target.routeLegIndex = 0;
        const firstLegAlt = autoSid.legs[0]?.altitudeFt ?? Math.max(10000, climbAlt + 2000);
        target.targetAltitude = firstLegAlt;
        target.commandedAltitude = firstLegAlt;
        sidNote = `, siga SID ${autoSid.name}`;
      }
    }

    this.addRadio(
      'ATC',
      `${target.callsign}, viento ${formatHeading(this.wind.fromDeg)}° ${Math.round(this.wind.speedKt)}kt, pista ${rwy.name} autorizado a despegar${sidNote}, ascienda a ${target.targetAltitude} ft.`,
      target.callsign
    );
    this.callbacks.onSound?.('ack');
    this.callbacks.onSpeak?.(`Autorizado despegar pista ${rwy.name}, ${target.callsign}.`, target.callsign);
    return { ok: true, message: `${target.callsign} autorizado a despegar.`, targetAircraftId: target.id };
  }

  public setHeading(ac: Aircraft, hdgDeg: number, silent = false): void {
    if (!this.isControllable(ac)) return;
    const norm = Math.round(normalizeHeading(hdgDeg));
    ac.commandedHeading = norm;
    ac.commandedDirectFixId = null;
    ac.commandedIls = false;
    ac.commandedHold = false;
    ac.commandedRouteId = null;
    this.queuePilotOrder(ac, { heading: norm, directFixId: null, clearedIls: false, cancelHold: true, routeId: null });
    ac.highlightTimer = 1.6;
    if (!silent) {
      this.addRadio('ATC', `${ac.callsign}, vire rumbo ${formatHeading(norm)}°.`, ac.callsign);
      this.callbacks.onSound?.('ack');
    }
  }

  public clearDirectFix(ac: Aircraft, fixId: string, silent = false): CommandResult {
    if (!this.isControllable(ac)) return { ok: false, message: `${ac.callsign} no acepta órdenes ahora.` };
    const fix = this.getFixById(fixId);
    if (!fix) return { ok: false, message: `Punto "${fixId}" no encontrado.` };
    ac.commandedDirectFixId = fix.id;
    ac.commandedIls = false;
    ac.commandedHold = false;
    ac.commandedRouteId = null;
    ac.commandedHeading = Math.round(bearingDeg(ac.pos, fix.pos));
    this.queuePilotOrder(ac, { directFixId: fix.id, clearedIls: false, cancelHold: true, routeId: null });
    ac.highlightTimer = 1.6;
    if (!silent) {
      this.addRadio('ATC', `${ac.callsign}, proceda directo a ${fix.id}.`, ac.callsign);
      this.callbacks.onSound?.('ack');
    }
    return { ok: true, message: `${ac.callsign} directo a ${fix.id}.`, targetAircraftId: ac.id };
  }

  public clearForIls(ac: Aircraft, runwayId?: string, silent = false): CommandResult {
    if (ac.operation !== 'ARR') return { ok: false, message: 'Solo llegadas.' };
    if (!this.isControllable(ac)) return { ok: false, message: `${ac.callsign} no está en vuelo controlado.` };
    const rwy = this.getRunwayById(runwayId ?? ac.assignedRunwayId);
    const ap = this.getAirportForRunway(rwy.id);
    ac.assignedRunwayId = rwy.id;
    ac.commandedIls = true;
    ac.commandedDirectFixId = null;
    ac.commandedHold = false;
    ac.commandedRouteId = null;

    const order: Omit<PendingPilotOrder, 'executeAtSec'> = {
      clearedIls: true,
      assignedRunwayId: rwy.id,
      directFixId: null,
      cancelHold: true,
      routeId: null,
    };
    const ilsAlt = this.getIlsInterceptAlt(rwy);
    if (ac.commandedAltitude > ilsAlt + 1000) {
      ac.commandedAltitude = ilsAlt;
      order.altitude = ilsAlt;
    }
    this.queuePilotOrder(ac, order);
    ac.highlightTimer = 2;
    if (!silent) {
      this.addRadio('ATC', `${ac.callsign}, autorizado ILS ${this.getRunwayShortLabel(rwy)}.`, ac.callsign);
      const wx = this.getAirportWeatherStatus(ap);
      if (!wx.canLand) this.addRadio('WARN', `AVISO METEO: ${ap.icao} bajo mínimos (${wx.reason}).`);
      this.callbacks.onSound?.('ack');
    }
    return { ok: true, message: `${ac.callsign} autorizado ILS ${rwy.name}.`, targetAircraftId: ac.id };
  }

  public assignRoute(ac: Aircraft, routeId: string, silent = false): CommandResult {
    if (!this.isControllable(ac)) return { ok: false, message: `${ac.callsign} no está en vuelo controlado.` };
    const rte = this.getRouteById(routeId);
    if (!rte) return { ok: false, message: 'Ruta no encontrada.' };
    if (rte.kind === 'STAR' && ac.operation !== 'ARR') return { ok: false, message: 'Solo llegadas para STAR.' };
    if (rte.kind === 'SID' && ac.operation !== 'DEP') return { ok: false, message: 'Solo salidas para SID.' };
    ac.commandedRouteId = rte.id;
    ac.commandedHold = false;
    ac.commandedDirectFixId = null;
    ac.assignedRunwayId = rte.runwayId;
    this.queuePilotOrder(ac, { routeId: rte.id, assignedRunwayId: rte.runwayId, cancelHold: true, directFixId: null });
    ac.highlightTimer = 1.8;
    if (!silent) {
      const rwy = this.getRunwayById(rte.runwayId);
      this.addRadio('ATC', `${ac.callsign}, autorizado ${rte.kind} ${rte.name} ${this.getRunwayShortLabel(rwy)}.`, ac.callsign);
      this.callbacks.onSound?.('ack');
    }
    return { ok: true, message: `${ac.callsign} → ${rte.name}`, targetAircraftId: ac.id };
  }

  public commandGoAround(ac: Aircraft, reason?: string, weatherForced = false): void {
    if (ac.operation !== 'ARR' || !this.isControllable(ac)) return;
    const rwy = this.getRunwayById(ac.assignedRunwayId);
    const goAlt = Math.max(this.getIlsInterceptAlt(rwy), Math.ceil(ac.altitude / 1000) * 1000 + 1000);
    const goSpd = Math.max(200, ac.minSpeed + 30);

    ac.commandedIls = false;
    ac.commandedDirectFixId = null;
    ac.commandedHold = false;
    ac.commandedRouteId = null;
    ac.commandedHeading = rwy.heading;
    ac.commandedAltitude = goAlt;
    ac.commandedSpeed = goSpd;

    this.queuePilotOrder(
      ac,
      { goAround: true, clearedIls: false, directFixId: null, cancelHold: true, routeId: null, heading: rwy.heading, altitude: goAlt, speed: goSpd },
      true
    );

    ac.goAroundCount += 1;
    this.economy.goAroundCount += 1;
    if (!weatherForced) {
      this.economy.streak = 0;
      this.economy.comboMultiplier = 1.0;
      this.lastComboTierReached = 1.0;
      if (this.airportMode === 'classic') {
        this.classicScore.skill = Math.max(0, Number((this.classicScore.skill - 0.4).toFixed(1)));
      }
      if (this.mode !== 'sandbox') {
        this.economy.money -= GO_AROUND_FINE_EUR;
        this.economy.penaltiesTotal += GO_AROUND_FINE_EUR;
      }
    }

    const why = reason ? ` (${reason})` : '';
    this.addRadio('WARN', `${ac.callsign} ¡Motor y al aire!${why} Ascendiendo a ${goAlt} ft rumbo ${formatHeading(rwy.heading)}°.`, ac.callsign);
    this.callbacks.onPopup?.({ pos: { ...ac.pos }, text: 'GO AROUND!', color: '#f59e0b', kind: 'float' });
    this.callbacks.onSound?.('goaround');
  }

  public executeCommandString(rawInput: string): CommandResult {
    const trimmed = rawInput.trim();
    if (!trimmed) return { ok: false, message: '' };
    const tokens = trimmed.toUpperCase().split(/\s+/);

    if (tokens.length === 1 && (tokens[0] === 'T' || tokens[0] === 'TO' || tokens[0] === 'TAKEOFF')) {
      return this.clearForTakeoff();
    }
    if (tokens.length === 1 && tokens[0] === 'FLIP') {
      this.flipPrimaryRunwayConfig();
      return { ok: true, message: `Cabeceras invertidas en ${this.map.icao}.` };
    }

    const commandKeywords = new Set([
      'H', 'HDG', 'C', 'A', 'ALT', 'FL', 'S', 'SPD', 'ILS', 'APP', 'L', 'NOILS',
      'D', 'DCT', 'DIR', 'HOLD', 'HLD', 'STAR', 'SID', 'RTE',
      'DIV', 'DIVERT', 'GA', 'GOAROUND', 'T', 'TO', 'TAKEOFF',
    ]);

    let targetAc: Aircraft | undefined;
    let idx = 0;

    if (!commandKeywords.has(tokens[0])) {
      const query = tokens[0];
      targetAc =
        this.aircraft.find((a) => a.callsign.toUpperCase() === query) ??
        this.aircraft.find((a) => a.callsign.toUpperCase().endsWith(query)) ??
        this.aircraft.find((a) => a.callsign.toUpperCase().includes(query));

      if (!targetAc) return { ok: false, message: `No se encontró el vuelo "${query}".` };
      idx = 1;
      this.selectedAircraftId = targetAc.id;
    } else {
      targetAc = this.getAircraftById(this.selectedAircraftId);
      if (!targetAc) return { ok: false, message: 'Ningún avión seleccionado.' };
    }

    if (idx >= tokens.length) return { ok: true, message: `${targetAc.callsign} seleccionado.`, targetAircraftId: targetAc.id };
    if (tokens[idx] === 'T' || tokens[idx] === 'TO' || tokens[idx] === 'TAKEOFF') return this.clearForTakeoff(targetAc.id);
    if (!this.isControllable(targetAc)) {
      return { ok: false, message: `${targetAc.callsign} está en rodaje automático o fuera de sector.` };
    }

    const parts: string[] = [];
    const pending: Omit<PendingPilotOrder, 'executeAtSec'> = {};
    let parsedIlsInCmd = false;

    while (idx < tokens.length) {
      const tok = tokens[idx];
      if (tok === 'H' || tok === 'HDG' || tok === 'C') {
        const val = Number(tokens[idx + 1]);
        if (Number.isNaN(val)) return { ok: false, message: 'Falta rumbo (ej: H 240).' };
        const norm = Math.round(normalizeHeading(val));
        targetAc.commandedHeading = norm;
        targetAc.commandedDirectFixId = null;
        targetAc.commandedHold = false;
        targetAc.commandedRouteId = null;
        pending.heading = norm;
        pending.directFixId = null;
        pending.cancelHold = true;
        pending.routeId = null;
        if (!parsedIlsInCmd) {
          targetAc.commandedIls = false;
          pending.clearedIls = false;
        }
        parts.push(`rumbo ${formatHeading(norm)}°`);
        idx += 2;
      } else if (tok === 'NOILS') {
        targetAc.commandedIls = false;
        pending.clearedIls = false;
        parts.push('cancele aproximación');
        idx += 1;
      } else if (tok === 'A' || tok === 'ALT' || tok === 'FL') {
        const rawVal = Number(tokens[idx + 1]);
        if (Number.isNaN(rawVal)) return { ok: false, message: 'Falta altitud.' };
        const altFt = clamp(Math.round((rawVal <= 200 ? rawVal * 100 : rawVal) / 100) * 100, this.getMinSafeAltFt(), 16000);
        targetAc.commandedAltitude = altFt;
        pending.altitude = altFt;
        parts.push(`${altFt} ft`);
        idx += 2;
      } else if (tok === 'S' || tok === 'SPD') {
        const val = Number(tokens[idx + 1]);
        if (Number.isNaN(val)) return { ok: false, message: 'Falta velocidad.' };
        const spd = clamp(Math.round(val / 5) * 5, targetAc.minSpeed, targetAc.maxSpeed);
        targetAc.commandedSpeed = spd;
        pending.speed = spd;
        parts.push(`${spd} kt`);
        idx += 2;
      } else if (tok === 'ILS' || tok === 'APP' || tok === 'L') {
        if (targetAc.operation !== 'ARR') return { ok: false, message: 'Solo llegadas.' };
        let rwy = this.getRunwayById(targetAc.assignedRunwayId);
        const maybeRwy = tokens[idx + 1] ? this.getRunwayByNameOrIcao(tokens[idx + 1]) : undefined;
        if (maybeRwy) { rwy = maybeRwy; idx += 2; } else { idx += 1; }
        parsedIlsInCmd = true;
        targetAc.assignedRunwayId = rwy.id;
        targetAc.commandedIls = true;
        targetAc.commandedDirectFixId = null;
        targetAc.commandedHold = false;
        targetAc.commandedRouteId = null;
        pending.clearedIls = true;
        pending.assignedRunwayId = rwy.id;
        pending.directFixId = null;
        pending.cancelHold = true;
        pending.routeId = null;
        const ilsAlt = this.getIlsInterceptAlt(rwy);
        if (pending.altitude === undefined && targetAc.commandedAltitude > ilsAlt + 1000) {
          targetAc.commandedAltitude = ilsAlt;
          pending.altitude = ilsAlt;
        }
        parts.push(`${this.hasIls() ? 'ILS' : 'visual'} ${this.getRunwayShortLabel(rwy)}`);
      } else if (tok === 'DIV' || tok === 'DIVERT') {
        const nextTok = tokens[idx + 1];
        const secRwy = nextTok ? this.getRunwayByNameOrIcao(nextTok) : undefined;
        if (secRwy) {
          targetAc.assignedRunwayId = secRwy.id;
          const ap = this.getAirportForRunway(secRwy.id);
          const hdgToAp = Math.round(bearingDeg(targetAc.pos, ap.position));
          targetAc.commandedHeading = hdgToAp;
          targetAc.commandedIls = false;
          targetAc.commandedHold = false;
          pending.assignedRunwayId = secRwy.id;
          pending.heading = hdgToAp;
          pending.cancelHold = true;
          parts.push(`desvíe a ${this.getRunwayShortLabel(secRwy)}`);
          idx += 2;
        } else {
          return this.clearExternalDivert(targetAc);
        }
      } else if (tok === 'D' || tok === 'DCT' || tok === 'DIR') {
        const fixId = tokens[idx + 1];
        if (!fixId) return { ok: false, message: 'Indica punto.' };
        const fix = this.getFixById(fixId);
        if (!fix) return { ok: false, message: `Punto "${fixId}" no encontrado.` };
        targetAc.commandedDirectFixId = fix.id;
        targetAc.commandedIls = false;
        targetAc.commandedHold = false;
        targetAc.commandedRouteId = null;
        targetAc.commandedHeading = Math.round(bearingDeg(targetAc.pos, fix.pos));
        pending.directFixId = fix.id;
        pending.clearedIls = false;
        pending.cancelHold = true;
        pending.routeId = null;
        parts.push(`directo ${fix.id}`);
        idx += 2;
      } else if (tok === 'HOLD' || tok === 'HLD') {
        if (!this.hasTech('holding_patterns')) return { ok: false, message: 'Desbloquea Holds en Mejoras.' };
        const maybeFix = tokens[idx + 1] && !commandKeywords.has(tokens[idx + 1]) ? this.getFixById(tokens[idx + 1]) : undefined;
        targetAc.commandedHold = true;
        targetAc.commandedIls = false;
        targetAc.commandedRouteId = null;
        pending.holdFixId = maybeFix ? maybeFix.id : null;
        pending.clearedIls = false;
        pending.routeId = null;
        if (maybeFix) { parts.push(`espera en ${maybeFix.id}`); idx += 2; }
        else { parts.push('espera en posición'); idx += 1; }
      } else if (tok === 'STAR' || tok === 'SID' || tok === 'RTE') {
        const routeName = tokens[idx + 1];
        if (!routeName) return { ok: false, message: 'Indica nombre de ruta.' };
        const rte = this.getRouteByName(routeName);
        if (!rte) return { ok: false, message: `Ruta "${routeName}" no encontrada.` };
        const res = this.assignRoute(targetAc, rte.id, true);
        if (!res.ok) return res;
        parts.push(`${rte.kind} ${rte.name}`);
        idx += 2;
      } else if (tok === 'GA' || tok === 'GOAROUND') {
        this.commandGoAround(targetAc, 'orden ATC');
        return { ok: true, message: `${targetAc.callsign} motor y al aire.`, targetAircraftId: targetAc.id };
      } else {
        return { ok: false, message: `Orden desconocida "${tok}".` };
      }
    }

    if (parts.length > 0) {
      this.queuePilotOrder(targetAc, pending);
      targetAc.highlightTimer = 1.8;
      this.addRadio('ATC', `${targetAc.callsign}, ${parts.join(', ')}.`, targetAc.callsign);
      this.callbacks.onSound?.('ack');
      this.callbacks.onSpeak?.(`Recibido, ${parts.join(', ')}, ${targetAc.callsign}.`, targetAc.callsign);
    }

    return { ok: true, message: `${targetAc.callsign}: ${parts.join(' · ')}`, targetAircraftId: targetAc.id };
  }

  public step(realDtSec: number): void {
    if (this.simSpeed <= 0) return;

    const totalSimDt = Math.min(realDtSec, 0.1) * this.simSpeed;
    const steps = Math.max(1, Math.ceil(totalSimDt / 0.1));
    const dt = totalSimDt / steps;

    for (let s = 0; s < steps; s++) {
      this.simTimeSec += dt;
      this.weather.step(dt, (text) => this.addRadio('SYS', text), this.map.icao);
      this.updateRushWave(dt);
      this.updateTacticalEvent(dt);
      this.updateSpawners(dt);
      this.updateAutomationSystems();
      this.updateAircraft(dt);
      this.checkSeparationsTerrainAndStorms();
    }

    const prevSelected = this.selectedAircraftId;
    this.aircraft = this.aircraft.filter((ac) => {
      if (ac.status === 'LANDED' || ac.status === 'DEPARTED') {
        this.ground.releaseAircraftStands(ac.id);
        this.usedCallsigns.delete(ac.callsign);
        this.terrainWarnedIds.delete(ac.id);
        this.stormWarnedIds.delete(ac.id);
        this.groundWarnedIds.delete(ac.id);
        return false;
      }
      return true;
    });
    if (prevSelected && !this.aircraft.some((a) => a.id === prevSelected)) {
      this.selectedAircraftId = null;
    }
  }

  /** Tier 3 Rail Route-style Automation Systems (Auto-Takeoff + APP Assist Auto-ILS) */
  private updateAutomationSystems(): void {
    // 1. Auto-Takeoff (when unlocked & toggled ON)
    if (this.autoTakeoffEnabled && this.hasTech('auto_takeoff')) {
      const ready = this.aircraft.find((a) => a.status === 'READY_DEP');
      if (ready) {
        const rwy = this.getRunwayById(ready.assignedRunwayId);
        if (!this.isRunwayOrCrossingBusy(rwy)) {
          this.clearForTakeoff(ready.id);
        }
      }
    }

    // 2. APP Assist Auto-ILS Capture (when unlocked & toggled ON)
    if (this.autoIlsEnabled && this.hasTech('auto_ils_capture') && this.hasIls()) {
      for (const ac of this.aircraft) {
        if (
          ac.operation !== 'ARR' ||
          ac.status !== 'AIRBORNE' ||
          ac.clearedIls ||
          ac.commandedIls ||
          ac.activeRouteId
        ) {
          continue;
        }
        const rwy = this.getRunwayById(ac.assignedRunwayId);
        if ((rwy.role ?? 'BOTH') === 'DEP' || (rwy.role ?? 'BOTH') === 'CLOSED') continue;
        const ap = this.getAirportForRunway(rwy.id);
        if (!this.getAirportWeatherStatus(ap).canLand) continue;

        const rel = runwayRelativeCoords(ac.pos, rwy.threshold, rwy.heading);
        const hdgErr = Math.abs(shortestTurnDelta(ac.heading, rwy.heading));
        if (
          rel.alongTrackNm > 3.5 &&
          rel.alongTrackNm < 15.5 &&
          Math.abs(rel.crossTrackNm) < 1.0 &&
          hdgErr < 32
        ) {
          this.clearForIls(ac, rwy.id);
        }
      }
    }
  }

  private updateSpawners(dt: number): void {
    const activeAirborne = this.aircraft.filter(
      (a) => !this.isGroundStatus(a.status) && a.status !== 'PRE_ENTRY'
    ).length;
    const preEntries = this.aircraft.filter((a) => a.status === 'PRE_ENTRY').length;
    const readyDeps = this.aircraft.filter((a) => a.status === 'READY_DEP' || a.status === 'TAXI_OUT').length;
    const atStandCount = this.aircraft.filter((a) => a.status === 'AT_STAND').length;

    const waveMult = this.rushWave.phase === 'ACTIVE' ? 0.58 : 1.0;
    const densityMult = (this.trafficDensity === 'low' ? 1.45 : this.trafficDensity === 'high' ? 0.62 : 1.0) * waveMult;
    const opsDone = this.economy.landedCount + this.economy.departedCount;
    const skillBoost = this.airportMode === 'classic' ? Math.floor(this.classicScore.skill / 3) : 0;
    const runwayBonus = (this.getActiveRunways().length - 1) * 3;
    const maxTraffic = clamp(
      Math.round((7 + Math.floor(opsDone / 4) + runwayBonus + skillBoost) / Math.sqrt(densityMult)),
      6,
      28
    );

    this.nextArrivalTimer -= dt;
    if (this.nextArrivalTimer <= 0 && activeAirborne + preEntries < maxTraffic + 2 && preEntries < 5) {
      this.spawnArrival('pre-entry');
      const baseInterval = clamp(44 - opsDone * 0.55 - runwayBonus * 2.0 - skillBoost * 1.4, 13, 44);
      this.nextArrivalTimer = baseInterval * densityMult * (0.85 + Math.random() * 0.35);
    }

    // In Advanced Mode, landed planes turn into departures naturally; only spawn fallback departure if no dep or turnaround exists
    this.nextDepartureTimer -= dt;
    const canSpawnDep = this.airportMode === 'advanced' ? (readyDeps + atStandCount === 0) : (readyDeps < 3);
    if (this.nextDepartureTimer <= 0 && canSpawnDep && activeAirborne < maxTraffic + 1) {
      this.spawnDeparture();
      const depInterval = clamp(54 - opsDone * 0.5 - runwayBonus * 2.2 - skillBoost * 1.5, 16, 54);
      this.nextDepartureTimer = depInterval * densityMult * (0.85 + Math.random() * 0.35);
    }
  }

  // ================= ADVANCED MODE GROUND SIMULATION TICK =================
  private updateGroundAircraft(ac: Aircraft, dt: number): void {
    const g = ac.ground;
    if (!g) return;
    const rwy = this.getRunwayById(ac.assignedRunwayId);

    // 1. LANDING_ROLL: decelerate down runway to exit waypoint, then enter TAXI_IN
    //    Rapid Exit (30° RET) vacates mid-runway at ~48 kt; Normal End Exit brakes down to ~22 kt at runway tip!
    if (ac.status === 'LANDING_ROLL') {
      // Try reserving a free stand & taxi-in path if not yet planned
      if (g.pathNodeIds.length === 0) {
        const plan = this.ground.planTaxiIn(rwy.id, ac.category);
        if (plan) {
          plan.stand.reservedByAircraftId = ac.id;
          g.assignedStandId = plan.stand.id;
          g.pathNodeIds = plan.pathNodeIds;
          g.pathIndex = 0;
          g.waitingReason = null;
          this.groundWarnedIds.delete(ac.id);
        }
      }

      const targetExitNode =
        g.pathNodeIds.length > 0
          ? this.ground.getNodeById(g.pathNodeIds[0])
          : this.ground.getRunwayExitNodes(rwy.id)[0];

      const isRapidExit = targetExitNode?.exitType === 'rapid';
      const vacateSpeedKt = isRapidExit ? 46 : 22;
      ac.speed = Math.max(vacateSpeedKt, ac.speed - (isRapidExit ? 12 : 15) * dt);

      if (!targetExitNode) {
        // Fallback if runway has no nodes somehow
        this.payLandingReward(ac, rwy, this.map.airports[0], false);
        ac.status = 'LANDED';
        return;
      }

      const distToExit = distanceNm(ac.pos, targetExitNode.pos);
      const stepDist = (ac.speed / 3600) * dt;
      if (distToExit <= Math.max(stepDist * 1.4, 0.03)) {
        ac.pos = { ...targetExitNode.pos };
        if (g.pathNodeIds.length >= 2) {
          ac.status = 'TAXI_IN';
          g.pathIndex = 1;
          ac.speed = isRapidExit ? 42 : 20;
          this.addRadio(
            'PILOT',
            `${ac.callsign} liberando ${rwy.name} por ${isRapidExit ? 'salida rápida ' : ''}${targetExitNode.label}, rodando hacia Stand ${this.ground.getStandById(g.assignedStandId)?.name ?? ''}.`,
            ac.callsign
          );
        } else {
          // Hold right off the runway exit waiting for stand / taxiway connection!
          ac.speed = 0;
          g.waitingReason = `Esperando stand/taxiway (${ac.category})`;
          if (!this.groundWarnedIds.has(ac.id)) {
            this.groundWarnedIds.add(ac.id);
            this.addRadio(
              'WARN',
              `${ac.callsign} esperando en salida ${targetExitNode.label}: sin stand ${ac.category} libre o taxiway conectada.`,
              ac.callsign
            );
          }
        }
      } else {
        const dir = bearingDeg(ac.pos, targetExitNode.pos);
        const v = headingToVec(dir);
        ac.heading = dir;
        ac.track = dir;
        ac.pos.x += v.x * stepDist;
        ac.pos.y += v.y * stepDist;
      }
      ac.lastReportPos = { ...ac.pos };
      return;
    }

    // 2. TAXI_IN & TAXI_OUT: smooth automatic taxiing along directed taxiway graph with ground anti-collision spacing!
    if (ac.status === 'TAXI_IN' || ac.status === 'TAXI_OUT') {
      const targetNodeId = g.pathNodeIds[g.pathIndex];
      const prevNodeId = g.pathIndex > 0 ? g.pathNodeIds[g.pathIndex - 1] : null;
      const targetNode = this.ground.getNodeById(targetNodeId);
      const edgeStillValid =
        !prevNodeId ||
        !targetNodeId ||
        this.ground.edges.some(
          (e) =>
            (e.fromNodeId === prevNodeId && e.toNodeId === targetNodeId) ||
            (!e.oneWay && e.fromNodeId === targetNodeId && e.toNodeId === prevNodeId)
        );

      if (!targetNode || !edgeStillValid) {
        // Re-plan if player deleted or flipped an edge mid-taxi
        if (ac.status === 'TAXI_IN') {
          this.ground.releaseAircraftStands(ac.id);
          const near = this.ground.findNearestNode(ac.pos, 0.45);
          const free = this.ground.stands.find(
            (s) => !s.occupiedByAircraftId && !s.reservedByAircraftId && categoryFits(ac.category, s.maxCategory)
          );
          const newPath = near && free ? this.ground.findPath(near.id, free.nodeId, ac.category) : null;
          if (free && newPath) {
            free.reservedByAircraftId = ac.id;
            g.assignedStandId = free.id;
            g.pathNodeIds = newPath;
            g.pathIndex = 0;
            g.waitingReason = null;
          } else {
            ac.speed = 0;
            g.waitingReason = 'Ruta de taxi interrumpida';
          }
        } else {
          const rwyEntry = this.ground.getRunwayEntryNode(ac.assignedRunwayId);
          const near = this.ground.findNearestNode(ac.pos, 0.45);
          const newPath = near && rwyEntry ? this.ground.findPath(near.id, rwyEntry.id, ac.category) : null;
          if (newPath) {
            g.pathNodeIds = newPath;
            g.pathIndex = 0;
            g.waitingReason = null;
          } else {
            ac.speed = 0;
            g.waitingReason = 'Sin ruta a cabecera';
          }
        }
        return;
      }

      const desiredHdg = bearingDeg(ac.pos, targetNode.pos);
      const hdgDiff = shortestTurnDelta(ac.heading, desiredHdg);
      const maxGroundTurn = 55 * dt;
      ac.heading =
        Math.abs(hdgDiff) <= maxGroundTurn
          ? desiredHdg
          : normalizeHeading(ac.heading + Math.sign(hdgDiff) * maxGroundTurn);
      ac.track = ac.heading;

      // Ground anti-collision yield with bidirectional head-on deadlock breaker
      const fwd = headingToVec(ac.heading);
      const blockedAhead = this.aircraft.some((other) => {
        if (other.id === ac.id) return false;
        if (other.status !== 'TAXI_IN' && other.status !== 'TAXI_OUT' && other.status !== 'READY_DEP') return false;
        const dx = other.pos.x - ac.pos.x;
        const dy = other.pos.y - ac.pos.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.095 || d < 0.001) return false;
        const dot = (dx * fwd.x + dy * fwd.y) / d;
        if (dot <= 0.55) return false;

        // Check if facing head-on (mutual block): give priority to TAXI_OUT over TAXI_IN, else lower id
        if (other.status !== 'READY_DEP') {
          const otherFwd = headingToVec(other.heading);
          const otherDot = (-dx * otherFwd.x + -dy * otherFwd.y) / d;
          if (otherDot > 0.55) {
            if (ac.status === 'TAXI_OUT' && other.status === 'TAXI_IN') return false;
            if (ac.status === other.status && ac.id < other.id) return false;
          }
        }
        return true;
      });

      const taxiMult = this.hasTech('rapid_exit') ? 1.3 : 1.0;
      const targetTaxiSpeed = blockedAhead ? 0 : (Math.abs(hdgDiff) > 25 ? 16 : 32) * taxiMult;
      ac.speed += clamp(targetTaxiSpeed - ac.speed, -25 * dt, 24 * dt);
      g.waitingReason = blockedAhead ? 'Cediendo paso en rodadura' : null;

      const stepDist = (ac.speed / 3600) * dt;
      const dist = distanceNm(ac.pos, targetNode.pos);
      const hasNextTurn = g.pathIndex + 1 < g.pathNodeIds.length;
      // Smooth curved fillet cornering: advance waypoint slightly early on intermediate turns so turns arc realistically!
      const captureDist = hasNextTurn ? Math.max(stepDist * 1.6, 0.028) : Math.max(stepDist * 1.4, 0.018);

      if (dist <= captureDist) {
        if (!hasNextTurn) ac.pos = { ...targetNode.pos };
        g.pathIndex += 1;

        if (g.pathIndex >= g.pathNodeIds.length) {
          if (ac.status === 'TAXI_IN') {
            // Arrived at Stand!
            const stand = this.ground.getStandById(g.assignedStandId);
            if (stand) {
              stand.reservedByAircraftId = null;
              stand.occupiedByAircraftId = ac.id;
              ac.pos = { ...stand.pos };
              ac.heading = stand.headingDeg;
            }
            ac.status = 'AT_STAND';
            ac.speed = 0;
            const baseTurn = stand?.nearTerminal ? 24 : 36;
            const turnDur = this.hasTech('fast_turnaround') ? Math.round(baseTurn * 0.65) : baseTurn;
            g.turnaroundTotalSec = turnDur;
            g.turnaroundRemainingSec = turnDur;
            if (!g.landingRewardPaid) {
              this.payLandingReward(ac, rwy, this.map.airports[0], Boolean(stand?.nearTerminal));
              g.landingRewardPaid = true;
            }
          } else {
            // Reached departure runway threshold! Ready for takeoff clearance!
            const depRwy = this.getRunwayById(ac.assignedRunwayId);
            ac.status = 'READY_DEP';
            ac.pos = { ...depRwy.threshold };
            ac.heading = depRwy.heading;
            ac.targetHeading = depRwy.heading;
            ac.commandedHeading = depRwy.heading;
            ac.speed = 0;
            g.waitingReason = null;
            this.addRadio(
              'PILOT',
              `Torre, ${ac.callsign} (${ac.aircraftType}) en punto de espera ${depRwy.name}, listo para despegar vía ${ac.exitFixId ?? 'TMA'}.`,
              ac.callsign
            );
            this.callbacks.onSound?.('contact');
          }
        }
      } else {
        const v = headingToVec(ac.heading);
        ac.pos.x += v.x * stepDist;
        ac.pos.y += v.y * stepDist;
      }
      ac.lastReportPos = { ...ac.pos };
      return;
    }

    // 3. AT_STAND: turnaround countdown -> become Departure and taxi out automatically!
    if (ac.status === 'AT_STAND') {
      g.turnaroundRemainingSec -= dt;
      if (g.turnaroundRemainingSec <= 0) {
        const stand = this.ground.getStandById(g.assignedStandId);
        const depRwy = this.getDefaultDepartureRunway();
        const plan = stand ? this.ground.planTaxiOut(stand, depRwy.id, ac.category) : null;

        if (!plan) {
          g.turnaroundRemainingSec = 3; // Retry every 3s until player connects taxiway to threshold
          g.waitingReason = `Sin taxiway hacia cabecera ${depRwy.name}`;
          if (!this.groundWarnedIds.has(ac.id)) {
            this.groundWarnedIds.add(ac.id);
            this.addRadio(
              'WARN',
              `${ac.callsign} en ${stand?.name ?? 'stand'} embarque completo, pero no tiene ruta de taxiway válida hacia cabecera ${depRwy.name}.`,
              ac.callsign
            );
          }
          return;
        }

        // Convert to active Departure rolling to threshold!
        this.groundWarnedIds.delete(ac.id);
        if (stand) stand.occupiedByAircraftId = null;
        const depTgt = this.pickDepartureTarget();

        ac.operation = 'DEP';
        ac.assignedRunwayId = depRwy.id;
        ac.exitFixId = depTgt.exitFixId;
        ac.exitHeadingDeg = depTgt.exitHeadingDeg;
        ac.status = 'TAXI_OUT';
        ac.clearedIls = false;
        ac.commandedIls = false;
        ac.trail = [];
        ac.rewardMoney = Math.round(ac.rewardMoney * 0.9);
        g.assignedStandId = null;
        g.targetRunwayNodeId = plan.entryNode.id;
        g.pathNodeIds = plan.pathNodeIds;
        g.pathIndex = 1;
        g.waitingReason = null;

        this.addRadio(
          'PILOT',
          `Rodadura, ${ac.callsign} embarque completado, rodando hacia cabecera ${depRwy.name} para salida ${depTgt.label}.`,
          ac.callsign
        );
      }
    }
  }

  private processPendingOrders(ac: Aircraft): void {
    if (ac.pendingOrders.length === 0) return;

    const remaining: PendingPilotOrder[] = [];
    for (const order of ac.pendingOrders) {
      if (this.simTimeSec < order.executeAtSec) {
        remaining.push(order);
        continue;
      }
      if (order.assignedRunwayId) ac.assignedRunwayId = order.assignedRunwayId;
      if (order.divertExternal) {
        ac.status = 'DIVERTING_EXT';
        ac.clearedIls = false;
        ac.directFixId = null;
        ac.hold = null;
        ac.activeRouteId = null;
      }
      if (order.goAround) {
        ac.clearedIls = false;
        ac.directFixId = null;
        ac.hold = null;
        ac.activeRouteId = null;
        ac.status = 'AIRBORNE';
      }
      if (order.cancelHold) {
        ac.hold = null;
        if (ac.status === 'HOLDING') ac.status = 'AIRBORNE';
      }
      if (order.routeId !== undefined) {
        ac.activeRouteId = order.routeId;
        ac.routeLegIndex = 0;
        if (order.routeId) {
          ac.hold = null;
          ac.directFixId = null;
          ac.clearedIls = false;
          if (ac.status !== 'TAKEOFF_ROLL') ac.status = 'AIRBORNE';
          this.applyCurrentRouteLegConstraints(ac);
        }
      }
      if (order.holdFixId !== undefined) {
        const fix = order.holdFixId ? this.getFixById(order.holdFixId) : undefined;
        const anchorPos = fix ? { ...fix.pos } : { ...ac.pos };
        const inboundHeading = fix ? Math.round(bearingDeg(ac.pos, fix.pos)) : Math.round(ac.heading);
        const holdState: HoldingState = {
          anchorPos,
          anchorFixId: fix ? fix.id : null,
          inboundHeading,
          legDurationSec: 42,
          phase: fix && distanceNm(ac.pos, anchorPos) > 1.3 ? 'TO_FIX' : 'TURN_OUTBOUND',
          phaseTimerSec: 0,
        };
        ac.hold = holdState;
        ac.activeRouteId = null;
        ac.clearedIls = false;
        ac.directFixId = fix ? fix.id : null;
        ac.status = 'HOLDING';
      }
      if (order.directFixId !== undefined) {
        ac.directFixId = order.directFixId;
        if (order.directFixId !== null) {
          ac.clearedIls = false;
          ac.hold = null;
          ac.activeRouteId = null;
          if (ac.status !== 'TAKEOFF_ROLL') ac.status = 'AIRBORNE';
        }
      }
      if (order.heading !== undefined) {
        ac.targetHeading = order.heading;
        if (
          ac.status === 'ILS_LOC' ||
          ac.status === 'ILS_FINAL' ||
          ac.status === 'HOLDING' ||
          (ac.status === 'DIVERTING_EXT' && !order.divertExternal)
        ) {
          ac.clearedIls = false;
          ac.hold = null;
          if (!order.divertExternal) ac.status = 'AIRBORNE';
        }
      }
      if (order.altitude !== undefined) {
        ac.targetAltitude = order.altitude;
        if (ac.status === 'ILS_FINAL' && order.clearedIls !== true) {
          ac.clearedIls = false;
          ac.status = 'AIRBORNE';
        }
      }
      if (order.speed !== undefined) ac.targetSpeed = order.speed;
      if (order.clearedIls !== undefined) {
        ac.clearedIls = order.clearedIls;
        if (order.clearedIls && (ac.status === 'AIRBORNE' || ac.status === 'HOLDING' || ac.status === 'DIVERTING_EXT')) {
          ac.hold = null;
          ac.status = 'APPROACH_CLEARED';
        } else if (!order.clearedIls && (ac.status === 'APPROACH_CLEARED' || ac.status === 'ILS_LOC' || ac.status === 'ILS_FINAL')) {
          ac.status = 'AIRBORNE';
        }
      }
    }
    ac.pendingOrders = remaining;
  }

  private applyCurrentRouteLegConstraints(ac: Aircraft): void {
    const rte = this.getRouteById(ac.activeRouteId);
    if (!rte) return;
    const leg = rte.legs[ac.routeLegIndex];
    if (!leg) return;
    if (leg.altitudeFt !== undefined) {
      ac.targetAltitude = leg.altitudeFt;
      ac.commandedAltitude = leg.altitudeFt;
    }
    if (leg.speedKt !== undefined) {
      const clamped = clamp(leg.speedKt, ac.minSpeed, ac.maxSpeed);
      ac.targetSpeed = clamped;
      ac.commandedSpeed = clamped;
    }
  }

  private updateHoldingNavigation(ac: Aircraft, dt: number): void {
    const h = ac.hold;
    if (!h) return;
    const outboundHdg = normalizeHeading(h.inboundHeading + 180);

    switch (h.phase) {
      case 'TO_FIX':
        ac.targetHeading = bearingDeg(ac.pos, h.anchorPos);
        ac.commandedHeading = Math.round(ac.targetHeading);
        if (distanceNm(ac.pos, h.anchorPos) <= 1.25) h.phase = 'TURN_OUTBOUND';
        break;
      case 'TURN_OUTBOUND': {
        const delta = shortestTurnDelta(ac.heading, outboundHdg);
        ac.targetHeading = Math.abs(delta) > 150 ? normalizeHeading(ac.heading + 90) : outboundHdg;
        ac.commandedHeading = Math.round(outboundHdg);
        if (Math.abs(shortestTurnDelta(ac.heading, outboundHdg)) < 12) {
          h.phase = 'OUTBOUND';
          h.phaseTimerSec = h.legDurationSec;
        }
        break;
      }
      case 'OUTBOUND':
        ac.targetHeading = outboundHdg;
        ac.commandedHeading = Math.round(outboundHdg);
        h.phaseTimerSec -= dt;
        if (h.phaseTimerSec <= 0) h.phase = 'TURN_INBOUND';
        break;
      case 'TURN_INBOUND': {
        const toAnchor = bearingDeg(ac.pos, h.anchorPos);
        const delta = shortestTurnDelta(ac.heading, toAnchor);
        ac.targetHeading = Math.abs(delta) > 150 ? normalizeHeading(ac.heading + 90) : toAnchor;
        ac.commandedHeading = Math.round(toAnchor);
        if (Math.abs(shortestTurnDelta(ac.heading, toAnchor)) < 18) h.phase = 'INBOUND';
        break;
      }
      case 'INBOUND':
        ac.targetHeading = bearingDeg(ac.pos, h.anchorPos);
        ac.commandedHeading = Math.round(ac.targetHeading);
        if (distanceNm(ac.pos, h.anchorPos) <= 1.15) h.phase = 'TURN_OUTBOUND';
        break;
    }
  }

  private updateRouteNavigation(ac: Aircraft): void {
    const rte = this.getRouteById(ac.activeRouteId);
    if (!rte) { ac.activeRouteId = null; return; }
    const leg = rte.legs[ac.routeLegIndex];
    if (!leg) { ac.activeRouteId = null; ac.commandedRouteId = null; return; }
    const fix = this.getFixById(leg.fixId);
    if (!fix) { ac.routeLegIndex += 1; return; }

    ac.targetHeading = bearingDeg(ac.pos, fix.pos);
    ac.commandedHeading = Math.round(ac.targetHeading);

    if (distanceNm(ac.pos, fix.pos) <= 1.65) {
      const finishedLegHold = Boolean(leg.holdAtEnd);
      ac.routeLegIndex += 1;
      if (ac.routeLegIndex >= rte.legs.length) {
        ac.activeRouteId = null;
        ac.commandedRouteId = null;

        if (rte.kind === 'STAR') {
          if (finishedLegHold) {
            // Endless ATC STAR ending in `end, hold` -> enter holding pattern at final fix!
            ac.status = 'HOLDING';
            ac.commandedHold = true;
            ac.hold = {
              anchorPos: { ...fix.pos },
              anchorFixId: fix.id,
              inboundHeading: Math.round(normalizeHeading(this.getRunwayById(rte.runwayId).heading)),
              legDurationSec: 52,
              phase: 'TURN_OUTBOUND',
              phaseTimerSec: 0,
            };
            this.addRadio('PILOT', `${ac.callsign} finalizando STAR ${rte.name}, entrando en espera sobre ${fix.id}.`, ac.callsign);
            return;
          }
          const rwy = this.getRunwayById(rte.runwayId);
          ac.assignedRunwayId = rwy.id;
          ac.clearedIls = true;
          ac.commandedIls = true;
          ac.status = 'APPROACH_CLEARED';

          const outDir = headingToVec(normalizeHeading(rwy.heading + 180));
          const finalIntercept = { x: rwy.threshold.x + outDir.x * 9, y: rwy.threshold.y + outDir.y * 9 };
          const rel = runwayRelativeCoords(ac.pos, rwy.threshold, rwy.heading);
          const interceptHdg =
            rel.alongTrackNm > 3 && Math.abs(rel.crossTrackNm) < 1.5
              ? rwy.heading
              : Math.round(bearingDeg(ac.pos, finalIntercept));
          ac.targetHeading = interceptHdg;
          ac.commandedHeading = interceptHdg;
          const ilsAlt = this.getIlsInterceptAlt(rwy);
          if (ac.targetAltitude > ilsAlt + 500) { ac.targetAltitude = ilsAlt; ac.commandedAltitude = ilsAlt; }
          this.addRadio(
            'PILOT',
            `${ac.callsign} completando STAR ${rte.name}, interceptando ${this.hasIls() ? 'ILS' : 'visual'} ${this.getRunwayShortLabel(rwy)}.`,
            ac.callsign
          );
        } else {
          if (ac.targetAltitude < 10000) { ac.targetAltitude = 10000; ac.commandedAltitude = 10000; }
          if (ac.exitFixId) { ac.directFixId = ac.exitFixId; ac.commandedDirectFixId = ac.exitFixId; }
        }
      } else {
        this.applyCurrentRouteLegConstraints(ac);
      }
    }
  }

  private updateAircraft(dt: number): void {
    const windToDir = headingToVec(normalizeHeading(this.wind.fromDeg + 180));
    const windNmPerSec = (this.wind.speedKt / 3600) * 0.65;
    const ilsRange = this.getIlsRangeNm();
    const radarRange = this.getRadarRangeNm();

    for (const ac of this.aircraft) {
      if (ac.highlightTimer > 0) ac.highlightTimer = Math.max(0, ac.highlightTimer - dt);

      if (ac.status === 'READY_DEP') continue;

      if (
        ac.status === 'LANDING_ROLL' ||
        ac.status === 'TAXI_IN' ||
        ac.status === 'AT_STAND' ||
        ac.status === 'TAXI_OUT'
      ) {
        this.updateGroundAircraft(ac, dt);
        continue;
      }

      const rwy = this.getRunwayById(ac.assignedRunwayId);
      const ap = this.getAirportForRunway(rwy.id);

      this.processPendingOrders(ac);

      if (ac.status === 'TAKEOFF_ROLL') {
        ac.speed = Math.min(155, ac.speed + 13 * dt);
        const dir = headingToVec(rwy.heading);
        const dist = (ac.speed / 3600) * dt;
        ac.pos.x += dir.x * dist;
        ac.pos.y += dir.y * dist;
        ac.heading = rwy.heading;
        ac.track = rwy.heading;
        ac.lastReportPos = { ...ac.pos };
        ac.lastReportAlt = ac.altitude;
        ac.lastReportHeading = ac.heading;
        ac.lastReportTimeSec = this.simTimeSec;
        if (Math.random() < 0.35) {
          this.callbacks.onFx?.({ kind: 'takeoff', pos: { ...ac.pos }, headingDeg: rwy.heading });
        }

        if (ac.speed >= 145) {
          ac.status = 'AIRBORNE';
          ac.altitude = Math.max(rwy.elevationFt + 120, ac.altitude);
        }
        continue;
      }

      if (ac.status === 'PRE_ENTRY') {
        const distFromCenter = Math.hypot(ac.pos.x, ac.pos.y);
        if (distFromCenter <= this.map.airspaceRadiusNm) {
          ac.status = 'AIRBORNE';
          ac.highlightTimer = 6.0;
          ac.lastReportPos = { ...ac.pos };
          ac.lastReportAlt = ac.altitude;
          ac.lastReportHeading = ac.heading;
          ac.lastReportTimeSec = this.simTimeSec;
          ac.nextReportTimeSec = this.simTimeSec + PROCEDURAL_REPORT_INTERVAL_SEC;

          const autoStar = this.hasTech('star_routes')
            ? this.customRoutes.find(
                (r) => r.kind === 'STAR' && r.autoFixId === ac.entryFixId && this.getRunwayById(r.runwayId).active
              )
            : undefined;

          if (autoStar) {
            ac.activeRouteId = autoStar.id;
            ac.commandedRouteId = autoStar.id;
            ac.assignedRunwayId = autoStar.runwayId;
            ac.routeLegIndex = 0;
            this.applyCurrentRouteLegConstraints(ac);
            this.addRadio('PILOT', `${ac.callsign} (${ac.aircraftType}) en sector vía ${ac.entryFixId}, siguiendo STAR ${autoStar.name}.`, ac.callsign);
          } else {
            const outDir = headingToVec(normalizeHeading(rwy.heading + 180));
            const interceptPt = { x: rwy.threshold.x + outDir.x * 13, y: rwy.threshold.y + outDir.y * 13 };
            const hdg = Math.round(bearingDeg(ac.pos, interceptPt));
            ac.targetHeading = hdg;
            ac.commandedHeading = hdg;
            const entryLabel = ac.entryFixId
              ? `sobre ${ac.entryFixId}`
              : `sector ${this.compassSectorName(bearingDeg({ x: 0, y: 0 }, ac.pos))}`;
            this.addRadio('PILOT', `${this.getApproachCallName()}, ${ac.callsign} (${ac.aircraftType}) reportando ${entryLabel}, ${Math.round(ac.altitude)} ft.`, ac.callsign);
            this.callbacks.onSpeak?.(`${this.getApproachCallName()}, ${ac.callsign}, ${Math.round(ac.altitude)} ft.`, ac.callsign);
          }

          if (ac.priority) {
            const pTag =
              ac.priority === 'MEDEVAC'
                ? '🚑 MAYDAY MÉDICO (MEDEVAC)'
                : ac.priority === 'LOW_FUEL'
                  ? '⛽ PAN-PAN COMBUSTIBLE BAJO'
                  : '👑 VUELO VIP PRIORITARIO';
            this.addRadio('WARN', `${pTag}: ${ac.callsign} solicita aterrizaje prioritario inmediato.`, ac.callsign);
            this.callbacks.onToast?.(`${pTag}: ${ac.callsign} entrando al sector`, 'danger');
            this.callbacks.onSound?.('emergency');
          } else {
            this.callbacks.onSound?.('contact');
          }
        }
      }

      // Check priority flight deadline expiration
      if (ac.priority && ac.priorityDeadlineSec && ac.status !== 'PRE_ENTRY' && this.simTimeSec > ac.priorityDeadlineSec) {
        const lostKind = ac.priority;
        ac.priority = undefined;
        ac.priorityDeadlineSec = undefined;
        this.addRadio('WARN', `⏱ Tiempo de prioridad agotado para ${ac.callsign} (${lostKind}). Bonificación perdida.`, ac.callsign);
        this.callbacks.onToast?.(`⏱ Prioridad expirada: ${ac.callsign}`, 'warn');
      }

      if (ac.status === 'HOLDING' && ac.hold) {
        this.updateHoldingNavigation(ac, dt);
      } else if (ac.activeRouteId) {
        this.updateRouteNavigation(ac);
      } else if (ac.directFixId) {
        const fix = this.getFixById(ac.directFixId);
        if (fix) {
          ac.targetHeading = bearingDeg(ac.pos, fix.pos);
          ac.commandedHeading = Math.round(ac.targetHeading);
          if (distanceNm(ac.pos, fix.pos) < 1.3) {
            ac.directFixId = null;
            ac.commandedDirectFixId = null;
          }
        } else {
          ac.directFixId = null;
          ac.commandedDirectFixId = null;
        }
      }

      if (ac.operation === 'ARR' && ac.clearedIls && ac.status !== 'PRE_ENTRY') {
        const rel = runwayRelativeCoords(ac.pos, rwy.threshold, rwy.heading);
        const hdgError = Math.abs(shortestTurnDelta(ac.heading, rwy.heading));
        const hasIls = this.hasIls();
        const maxCaptureAngle = hasIls ? 58 : 34;
        const maxCrossNm = hasIls ? 1.3 : 0.85;
        const maxVisAlt = hasIls ? 16000 : rwy.elevationFt + 3300;

        if (ac.status === 'APPROACH_CLEARED') {
          if (
            rel.alongTrackNm > 1.4 &&
            rel.alongTrackNm < ilsRange + 1.5 &&
            Math.abs(rel.crossTrackNm) < maxCrossNm &&
            hdgError < maxCaptureAngle &&
            ac.altitude <= maxVisAlt
          ) {
            ac.status = 'ILS_LOC';
            this.callbacks.onFx?.({ kind: 'ils_capture', pos: { ...ac.pos }, runwayId: rwy.id });
            this.callbacks.onPopup?.({
              pos: { ...ac.pos },
              text: hasIls ? `ILS ${rwy.name}` : `VIS ${rwy.name}`,
              color: '#34d399',
              kind: 'float',
            });
            this.addRadio(
              'PILOT',
              hasIls
                ? `${ac.callsign} establecido en localizador ILS ${this.getRunwayShortLabel(rwy)}.`
                : `${ac.callsign} pista a la vista, final visual ${this.getRunwayShortLabel(rwy)}.`,
              ac.callsign
            );
          }
        }

        if (ac.status === 'ILS_LOC' || ac.status === 'ILS_FINAL') {
          const interceptCorrection = clamp(rel.crossTrackNm * 36, -30, 30);
          ac.targetHeading = normalizeHeading(rwy.heading - interceptCorrection);
          ac.commandedHeading = Math.round(ac.targetHeading);

          const gsAlt = rwy.elevationFt + rel.alongTrackNm * 318.4 + 60;

          if (ac.status === 'ILS_LOC' && rel.alongTrackNm < Math.min(ilsRange, 14) && ac.altitude <= gsAlt + 380) {
            ac.status = 'ILS_FINAL';
          }

          if (ac.status === 'ILS_FINAL') {
            ac.targetAltitude = gsAlt;
            ac.commandedAltitude = Math.round(gsAlt / 100) * 100;
            if (rel.alongTrackNm < 8.5) {
              const frac = clamp((rel.alongTrackNm - 2.0) / 6.5, 0, 1);
              ac.targetSpeed = Math.round(ac.finalSpeed + frac * Math.max(0, Math.min(ac.targetSpeed, 185) - ac.finalSpeed));
              ac.commandedSpeed = ac.targetSpeed;
            }
          }

          // Decision height check: weather minimums + runway length category + crossing runway traffic!
          if (rel.alongTrackNm < 1.6 && rel.alongTrackNm > 0.2) {
            if (rwy.maxCategory && !categoryFits(ac.category, rwy.maxCategory)) {
              this.commandGoAround(ac, `pista ${rwy.name} demasiado corta para ${ac.category}`);
              continue;
            }
            const wx = this.getAirportWeatherStatus(ap);
            if (!wx.canLand) {
              this.commandGoAround(ac, wx.reason ?? 'mínimos meteo no alcanzados', true);
              continue;
            }
          }

          if (rel.alongTrackNm < 1.2 && rel.alongTrackNm > 0.1) {
            if (ac.altitude > rwy.elevationFt + 850 || Math.abs(rel.crossTrackNm) > 0.38) {
              this.commandGoAround(ac, 'aproximación inestable');
            }
          }

          if (rel.alongTrackNm <= 0.15 && Math.abs(rel.crossTrackNm) <= 0.38) {
            const wx = this.getAirportWeatherStatus(ap);
            if (!wx.canLand) {
              this.commandGoAround(ac, wx.reason ?? 'pista bajo mínimos', true);
            } else if (ac.altitude <= rwy.elevationFt + 450) {
              this.handleTouchdown(ac, rwy, ap);
              continue;
            } else {
              this.commandGoAround(ac, 'demasiado alto en cabecera');
            }
          }
        }
      }

      // Flight Inertia Physics
      const turnDelta = shortestTurnDelta(ac.heading, ac.targetHeading);
      const maxRate = ac.turnRateDegPerSec;
      const rollAccel = ac.status === 'ILS_FINAL' || ac.status === 'ILS_LOC' ? 1.4 : 0.85;
      const stoppingAngle = (ac.currentTurnRateDegPerSec * ac.currentTurnRateDegPerSec) / (2 * rollAccel);

      const desiredTurnRate =
        Math.abs(turnDelta) <= Math.max(stoppingAngle * 1.15, 0.4) &&
        Math.sign(turnDelta) === Math.sign(ac.currentTurnRateDegPerSec)
          ? clamp(turnDelta * 0.7, -maxRate, maxRate)
          : clamp(turnDelta * 0.75, -maxRate, maxRate);

      const rateDiff = desiredTurnRate - ac.currentTurnRateDegPerSec;
      const maxRateStep = rollAccel * dt;
      ac.currentTurnRateDegPerSec =
        Math.abs(rateDiff) <= maxRateStep
          ? desiredTurnRate
          : ac.currentTurnRateDegPerSec + Math.sign(rateDiff) * maxRateStep;

      if (Math.abs(turnDelta) < 0.08 && Math.abs(ac.currentTurnRateDegPerSec) < 0.15) {
        ac.heading = normalizeHeading(ac.targetHeading);
        ac.currentTurnRateDegPerSec = 0;
      } else {
        ac.heading = normalizeHeading(ac.heading + ac.currentTurnRateDegPerSec * dt);
      }

      const speedDelta = ac.targetSpeed - ac.speed;
      const maxAccel = speedDelta >= 0 ? 3.0 : 3.6;
      const desiredAccel = clamp(speedDelta * 0.45, -maxAccel, maxAccel);
      const spoolStep = 1.25 * dt;
      const accelDiff = desiredAccel - ac.currentAccelKtPerSec;
      ac.currentAccelKtPerSec =
        Math.abs(accelDiff) <= spoolStep ? desiredAccel : ac.currentAccelKtPerSec + Math.sign(accelDiff) * spoolStep;

      if (Math.abs(speedDelta) < 0.15 && Math.abs(ac.currentAccelKtPerSec) < 0.15) {
        ac.speed = ac.targetSpeed;
        ac.currentAccelKtPerSec = 0;
      } else {
        ac.speed += ac.currentAccelKtPerSec * dt;
      }

      const altDelta = ac.targetAltitude - ac.altitude;
      const maxClimb = ac.climbRateFpm;
      const maxDesc = ac.status === 'ILS_FINAL' ? Math.max(ac.descentRateFpm, 1800) : ac.descentRateFpm;
      const pitchAccelFpmPerSec = ac.status === 'ILS_FINAL' ? 540 : 330;

      const desiredVs = clamp(altDelta * 3.0, -maxDesc, maxClimb);
      const vsDiff = desiredVs - ac.verticalSpeedFpm;
      const maxVsStep = pitchAccelFpmPerSec * dt;
      ac.verticalSpeedFpm =
        Math.abs(vsDiff) <= maxVsStep ? desiredVs : ac.verticalSpeedFpm + Math.sign(vsDiff) * maxVsStep;

      if (Math.abs(altDelta) < 8 && Math.abs(ac.verticalSpeedFpm) < 40) {
        ac.altitude = ac.targetAltitude;
        ac.verticalSpeedFpm = 0;
      } else {
        ac.altitude += (ac.verticalSpeedFpm / 60) * dt;
      }

      const hdgVec = headingToVec(ac.heading);
      const tasNmPerSec = ac.speed / 3600;
      const vx = hdgVec.x * tasNmPerSec + (ac.status === 'ILS_FINAL' ? 0 : windToDir.x * windNmPerSec);
      const vy = hdgVec.y * tasNmPerSec + (ac.status === 'ILS_FINAL' ? 0 : windToDir.y * windNmPerSec);

      ac.pos.x += vx * dt;
      ac.pos.y += vy * dt;
      ac.track = vecToHeading(vx, vy);

      const distFromCenter = Math.hypot(ac.pos.x, ac.pos.y);
      if (distFromCenter <= radarRange) {
        ac.lastReportPos = { x: ac.pos.x, y: ac.pos.y };
        ac.lastReportAlt = ac.altitude;
        ac.lastReportHeading = ac.heading;
        ac.lastReportTimeSec = this.simTimeSec;
        ac.nextReportTimeSec = this.simTimeSec + PROCEDURAL_REPORT_INTERVAL_SEC;
      } else if (ac.status !== 'PRE_ENTRY' && this.simTimeSec >= ac.nextReportTimeSec) {
        ac.lastReportPos = { x: ac.pos.x, y: ac.pos.y };
        ac.lastReportAlt = ac.altitude;
        ac.lastReportHeading = ac.heading;
        ac.lastReportTimeSec = this.simTimeSec;
        ac.nextReportTimeSec = this.simTimeSec + PROCEDURAL_REPORT_INTERVAL_SEC;
      }

      ac.trailTimer += dt;
      if (ac.trailTimer >= 5.0) {
        ac.trailTimer = 0;
        ac.trail.push({ x: ac.pos.x, y: ac.pos.y });
        if (ac.trail.length > 14) ac.trail.shift();
      }

      if (ac.status !== 'PRE_ENTRY') {
        this.checkBoundaryAndExit(ac);
      }
    }
  }

  private handleTouchdown(ac: Aircraft, rwy: Runway, ap: Airport): void {
    const hasPhysicalRet =
      this.airportMode === 'advanced' && !ap.isSecondary
        ? this.ground.hasConnectedRapidExit(rwy.id)
        : this.hasTech('rapid_exit');
    const occupancySec = hasPhysicalRet ? 8.5 : this.hasTech('ils_cat2') ? 13 : 17;
    this.markRunwayBusy(rwy, occupancySec);
    this.callbacks.onFx?.({ kind: 'touchdown', pos: { ...rwy.threshold }, headingDeg: rwy.heading, runwayId: rwy.id });

    // In Advanced Mode on Primary Airport -> roll out & taxi automatically to a Stand!
    if (this.airportMode === 'advanced' && !ap.isSecondary) {
      ac.status = 'LANDING_ROLL';
      ac.altitude = rwy.elevationFt;
      ac.verticalSpeedFpm = 0;
      ac.clearedIls = false;
      ac.commandedIls = false;
      ac.pos = { ...rwy.threshold };
      ac.heading = rwy.heading;
      ac.speed = Math.min(ac.speed, 115);
      ac.trail = [];
      ac.ground = {
        pathNodeIds: [],
        pathIndex: 0,
        assignedStandId: null,
        targetRunwayNodeId: null,
        turnaroundRemainingSec: 0,
        turnaroundTotalSec: 0,
        waitingReason: null,
        landingRewardPaid: false,
      };
      this.addRadio('PILOT', `${ac.callsign} en tierra pista ${rwy.name}, frenando hacia salida de pista.`, ac.callsign);
      this.callbacks.onSound?.('tire_chirp');
      return;
    }

    // Simple Mode or Secondary Airport -> immediate payout and finish
    ac.status = 'LANDED';
    this.payLandingReward(ac, rwy, ap, false);
  }

  private payLandingReward(ac: Aircraft, rwy: Runway, ap: Airport, terminalBonus: boolean): void {
    this.economy.landedCount += 1;
    this.economy.streak += 1;
    this.economy.bestStreak = Math.max(this.economy.bestStreak, this.economy.streak);
    if (ac.category === 'HEAVY') this.economy.heavyOpsCount += 1;

    // 1. Sequencing Sweet-Spot Combo (x1.0 -> x2.5)
    const prevLand = this.lastLandingByRunway.get(rwy.id);
    let sweetSpot = false;
    if (prevLand) {
      const dtSec = Math.max(1, this.simTimeSec - prevLand.timeSec);
      const eqGapNm = (dtSec / 3600) * ac.finalSpeed;
      const reqWake = getIcaoWakeMinNm(prevLand.category, ac.category);
      if (eqGapNm >= reqWake - 0.2 && eqGapNm <= reqWake + 3.0) {
        sweetSpot = true;
      }
    }
    this.lastLandingByRunway.set(rwy.id, { timeSec: this.simTimeSec, category: ac.category });

    const comboGain = sweetSpot ? 0.25 : 0.1;
    const prevCombo = this.economy.comboMultiplier;
    this.economy.comboMultiplier = Number(Math.min(2.5, prevCombo + comboGain).toFixed(2));
    this.economy.bestCombo = Math.max(this.economy.bestCombo, this.economy.comboMultiplier);

    let comboRedBonus = 0;
    const milestones = [1.5, 2.0, 2.5];
    for (const m of milestones) {
      if (this.economy.comboMultiplier >= m && this.lastComboTierReached < m) {
        this.lastComboTierReached = m;
        if (m === 2.0 && this.airportMode === 'advanced' && this.mode === 'career') {
          comboRedBonus = 1;
        }
        this.callbacks.onSound?.('combo');
        this.callbacks.onToast?.(
          `🔥 ¡COMBO ×${m.toFixed(1)} ALCANZADO!${sweetSpot ? ' (Secuencia perfecta)' : ''}${comboRedBonus ? ' +1🔴' : ''}`,
          'success'
        );
      }
    }

    // 2. Live Runway Wind Alignment Bonus / Tailwind Penalty
    const rwWind = this.weather.evaluateRunwayWind(rwy.heading);
    const windMult = rwWind.optimal ? 1.15 : rwWind.tailwindKt > 12 ? 0.8 : 1.0;

    const flowMult = this.hasTech('dynamic_flow_ctrl') ? 1.2 : 1.0;
    const waveMult = this.rushWave.phase === 'ACTIVE' ? 1.3 : 1.0;
    const streakBonus = this.economy.streak >= 5 ? Math.round(150 * flowMult) : 0;
    const cat3Mult = this.hasTech('ils_cat3') ? 1.15 : 1.0;
    const secMult = ap.isSecondary ? 0.8 : 1.0;
    const termMult = terminalBonus
      ? this.hasTech('terminal_hub')
        ? 1.25
        : 1.1
      : 1.0;
    const priorityBonusEur = ac.priority ? (this.rushWave.phase === 'ACTIVE' ? 2500 : 1500) : 0;
    const totalEarned =
      Math.round(
        (ac.rewardMoney + streakBonus) *
          cat3Mult *
          secMult *
          termMult *
          waveMult *
          windMult *
          this.economy.comboMultiplier
      ) + priorityBonusEur;

    this.economy.revenueArrivals += totalEarned;
    if (this.mode !== 'sandbox') this.economy.money += totalEarned;

    const wxStatus = this.getAirportWeatherStatus(ap);
    const badWxBonusRed = wxStatus.visibilityM < 2500 || this.weather.stormCells.length > 0 ? 1 : 0;
    const streakBonusRed = this.economy.streak > 0 && this.economy.streak % 5 === 0 ? 1 : 0;
    const priorityBonusRed = ac.priority ? 1 : 0;
    const greenGain = ac.rewardRp;
    const redGain = (ac.rewardRedRp ?? 0) + badWxBonusRed + streakBonusRed + priorityBonusRed + comboRedBonus;
    if (this.mode === 'career' && this.airportMode === 'advanced') {
      this.awardOpsPoints(greenGain, redGain);
    }

    // Advance Shift Contracts
    this.advanceContract('LANDINGS', 1);
    this.advanceContract('OPS', 1);
    this.advanceContract('STREAK', this.economy.streak, true);
    if (ac.category === 'HEAVY' || ac.priority) {
      this.advanceContract('HEAVY_OPS', 1);
    }

    const comboBadge = this.economy.comboMultiplier > 1.05 ? ` ×${this.economy.comboMultiplier.toFixed(1)}` : '';
    const windBadge = rwWind.optimal ? ' 💨' : '';

    if (this.airportMode === 'classic') {
      const basePts =
        (ac.category === 'HEAVY' ? 1.2 : 1.0) +
        (sweetSpot ? 0.3 : 0) +
        (rwWind.optimal ? 0.2 : 0) +
        (ac.priority ? 2.5 : 0);
      const pts = Number(
        (basePts * this.economy.comboMultiplier * (this.rushWave.phase === 'ACTIVE' ? 1.5 : 1.0)).toFixed(1)
      );
      this.classicScore.score = Number((this.classicScore.score + pts).toFixed(1));
      this.classicScore.handledCount += 1;
      this.classicScore.skill = Number(
        Math.min(99, this.classicScore.skill + (this.economy.conflictCount === 0 ? 0.8 : 0.4) + (ac.priority ? 0.6 : 0)).toFixed(1)
      );
      updateClassicMapRecord(this.map.id, this.classicScore.score, this.classicScore.skill, this.economy.bestStreak);
      this.callbacks.onPopup?.({
        pos: { ...rwy.threshold },
        text: `+${pts.toFixed(1)} PTS${comboBadge}${windBadge}`,
        color: ac.priority || sweetSpot ? '#facc15' : '#34d399',
        kind: 'ripple',
      });
      if (ac.priority) {
        this.callbacks.onToast?.(`✅ Prioridad ${ac.callsign} a salvo (+${pts.toFixed(1)} SCORE)`, 'success');
      }
      this.addRadio(
        'PILOT',
        `${ac.callsign} en tierra pista ${rwy.name}${sweetSpot ? ' · secuencia perfecta' : ''}. (+${pts.toFixed(1)} score${comboBadge})`,
        ac.callsign
      );
      this.callbacks.onSound?.('landed');
      return;
    }

    const ptTag =
      this.mode === 'career' && this.airportMode === 'advanced'
        ? ` · +${greenGain}🟢${redGain > 0 ? ` +${redGain}🔴` : ''}`
        : '';
    const msg = ap.isSecondary
      ? `${ac.callsign} desviado y aterrizado en secundario ${ap.icao} RWY ${rwy.name}. (+€${totalEarned}${comboBadge}${ptTag})`
      : ac.priority
        ? `✅ PRIORIDAD ${ac.priority} ${ac.callsign} a salvo en ${rwy.name}! (+€${totalEarned}${comboBadge}${ptTag})`
        : terminalBonus
          ? `${ac.callsign} calzado en terminal (+${this.hasTech('terminal_hub') ? '25' : '10'}% bonus). (+€${totalEarned}${comboBadge}${ptTag})`
          : `${ac.callsign} en tierra pista ${rwy.name}${sweetSpot ? ' · secuencia perfecta' : ''}. (+€${totalEarned}${comboBadge}${ptTag})`;

    this.callbacks.onPopup?.({
      pos: { ...rwy.threshold },
      text: `+€${totalEarned.toLocaleString('es-ES')}${comboBadge}${windBadge}${ptTag}`,
      color: ac.priority || sweetSpot ? '#facc15' : '#34d399',
      kind: 'ripple',
    });
    if (ac.priority) {
      this.callbacks.onToast?.(`✅ Vuelo prioritario ${ac.callsign} completado (+€${totalEarned})`, 'success');
    }
    this.addRadio('PILOT', msg, ac.callsign);
    this.callbacks.onSound?.('landed');
  }

  private checkBoundaryAndExit(ac: Aircraft): void {
    const distFromCenter = Math.hypot(ac.pos.x, ac.pos.y);

    if (ac.operation === 'DEP' && ac.exitFixId) {
      const exitFix = this.getFixById(ac.exitFixId);
      if (exitFix && distanceNm(ac.pos, exitFix.pos) <= 3.5 && ac.altitude >= 6500) {
        this.completeDeparture(ac, true);
        return;
      }
    }

    if (distFromCenter > this.map.airspaceRadiusNm + 2.5) {
      if (ac.operation === 'DEP') {
        const minExitAlt = Math.max(6000, this.map.airports[0].elevationFt + 5500);
        const exitFix = ac.exitFixId ? this.getFixById(ac.exitFixId) : undefined;
        const exitBearing = exitFix
          ? bearingDeg({ x: 0, y: 0 }, exitFix.pos)
          : ac.exitHeadingDeg ?? bearingDeg({ x: 0, y: 0 }, ac.pos);
        const actualBearing = bearingDeg({ x: 0, y: 0 }, ac.pos);
        const aligned = Math.abs(shortestTurnDelta(exitBearing, actualBearing)) < 40;
        this.completeDeparture(ac, aligned && ac.altitude >= minExitAlt);
      } else if (ac.status === 'DIVERTING_EXT') {
        ac.status = 'DEPARTED';
        this.economy.divertedCount += 1;
        const primaryStatus = this.getAirportWeatherStatus(this.map.airports[0]);
        const justified = !primaryStatus.canLand;
        const fee = justified ? 300 : 0;
        if (fee > 0) this.economy.revenueDivert += fee;
        if (this.mode !== 'sandbox' && fee > 0) this.economy.money += fee;
        this.addRadio(
          'PILOT',
          this.airportMode === 'classic'
            ? justified
              ? `${ac.callsign} transferido al alternativo externo por mal tiempo.`
              : `${ac.callsign} salió hacia alternativo externo (${this.map.icao} estaba operativo).`
            : justified
              ? `${ac.callsign} transferido al alternativo externo por mal tiempo. (+€${fee})`
              : `${ac.callsign} salió hacia alternativo externo (${this.map.icao} estaba operativo).`,
          ac.callsign
        );
        this.callbacks.onSound?.('departed');
      } else {
        ac.status = 'DEPARTED';
        this.economy.streak = 0;
        this.addRadio('WARN', `${ac.callsign} abandonó el espacio aéreo sin autorización de desvío.`, ac.callsign);
      }
    }
  }

  private completeDeparture(ac: Aircraft, onProcedure: boolean): void {
    ac.status = 'DEPARTED';
    this.economy.departedCount += 1;
    if (ac.category === 'HEAVY') this.economy.heavyOpsCount += 1;
    const waveMult = this.rushWave.phase === 'ACTIVE' ? 1.3 : 1.0;
    const earned = Math.round((onProcedure ? ac.rewardMoney : Math.round(ac.rewardMoney * 0.45)) * waveMult);
    const greenGain = onProcedure ? ac.rewardRp : 0;
    const redGain = onProcedure ? (ac.rewardRedRp ?? 0) : 0;

    if (onProcedure) {
      this.economy.streak += 1;
      this.economy.bestStreak = Math.max(this.economy.bestStreak, this.economy.streak);
    } else {
      this.economy.streak = 0;
    }

    this.economy.revenueDepartures += earned;
    if (this.mode !== 'sandbox') this.economy.money += earned;
    if (this.mode === 'career' && this.airportMode === 'advanced' && (greenGain > 0 || redGain > 0)) {
      this.awardOpsPoints(greenGain, redGain);
    }

    this.advanceContract('OPS', 1);
    this.advanceContract('STREAK', this.economy.streak, true);
    if (ac.category === 'HEAVY') this.advanceContract('HEAVY_OPS', 1);

    const exitLabel = ac.exitFixId
      ? `vía ${ac.exitFixId}`
      : ac.exitHeadingDeg !== undefined
        ? `rumbo ${formatHeading(ac.exitHeadingDeg)}°`
        : 'sector externo';

    if (this.airportMode === 'classic') {
      const pts = Number(((onProcedure ? 0.8 : 0.3) * (this.rushWave.phase === 'ACTIVE' ? 1.5 : 1.0)).toFixed(1));
      this.classicScore.score = Number((this.classicScore.score + pts).toFixed(1));
      this.classicScore.handledCount += 1;
      if (onProcedure) {
        this.classicScore.skill = Number(Math.min(99, this.classicScore.skill + 0.5).toFixed(1));
      }
      updateClassicMapRecord(this.map.id, this.classicScore.score, this.classicScore.skill, this.economy.bestStreak);
      this.callbacks.onPopup?.({ pos: { ...ac.pos }, text: `+${pts.toFixed(1)} PTS`, color: '#38bdf8', kind: 'float' });
      this.addRadio('PILOT', `${ac.callsign} transferido a Control ${exitLabel}. (+${pts.toFixed(1)} score)`, ac.callsign);
      this.callbacks.onSound?.('departed');
      return;
    }

    const ptTag =
      this.mode === 'career' && this.airportMode === 'advanced' && onProcedure
        ? ` · +${greenGain}🟢${redGain > 0 ? ` +${redGain}🔴` : ''}`
        : '';
    this.callbacks.onPopup?.({
      pos: { ...ac.pos },
      text: `+€${earned.toLocaleString('es-ES')}${ptTag}`,
      color: '#38bdf8',
      kind: 'float',
    });
    this.addRadio(
      onProcedure ? 'PILOT' : 'WARN',
      onProcedure
        ? `${ac.callsign} transferido a Control ${exitLabel}. (+€${earned}${ptTag})`
        : `${ac.callsign} salió fuera de ruta/altitud esperada (+€${earned}).`,
      ac.callsign
    );
    this.callbacks.onSound?.('departed');
  }

  private checkSeparationsTerrainAndStorms(): void {
    const controlled = this.aircraft.filter(
      (a) =>
        a.status !== 'PRE_ENTRY' &&
        !this.isGroundStatus(a.status) &&
        a.status !== 'TAKEOFF_ROLL' &&
        a.status !== 'LANDED' &&
        a.status !== 'DEPARTED'
    );

    for (const ac of this.aircraft) {
      ac.conflict = false;
      ac.proximityAlert = false;
      ac.proximityCaution = false;
      ac.conflictWith = [];
      ac.wakeRequiredNm = undefined;
      ac.wakeLeaderCallsign = null;
      ac.wakeWarning = false;
      ac.terrainWarning = false;
      ac.stormWarning = false;
    }

    const currentPairs = new Set<string>();
    const hasAutoStca = this.hasStcaAuto();

    for (let i = 0; i < controlled.length; i++) {
      for (let j = i + 1; j < controlled.length; j++) {
        const a = controlled[i];
        const b = controlled[j];
        const dHoriz = distanceNm(a.pos, b.pos);
        const dVert = Math.abs(a.altitude - b.altitude);

        // ICAO Wake Turbulence separation when trailing on similar heading / approach (< 15 NM)
        let reqHorizNm = MIN_SEP_HORIZ_NM;
        let wakeTrail: Aircraft | null = null;
        let wakeLead: Aircraft | null = null;
        if (dHoriz < 8.0 && dVert < MIN_SEP_VERT_FT && Math.abs(shortestTurnDelta(a.heading, b.heading)) < 28) {
          const aDist = Math.hypot(a.pos.x, a.pos.y);
          const bDist = Math.hypot(b.pos.x, b.pos.y);
          if (aDist < 16 && bDist < 16) {
            const aFwd = headingToVec(a.heading);
            const dxAB = b.pos.x - a.pos.x;
            const dyAB = b.pos.y - a.pos.y;
            const dot = (dxAB * aFwd.x + dyAB * aFwd.y) / Math.max(0.01, dHoriz);
            if (dot > 0.72) {
              // b is ahead of a -> b leads, a trails
              wakeLead = b;
              wakeTrail = a;
            } else if (dot < -0.72) {
              // a is ahead of b -> a leads, b trails
              wakeLead = a;
              wakeTrail = b;
            }
            if (wakeLead && wakeTrail) {
              const wakeReq = getIcaoWakeMinNm(wakeLead.category, wakeTrail.category);
              if (wakeReq > MIN_SEP_HORIZ_NM) {
                reqHorizNm = wakeReq;
                wakeTrail.wakeRequiredNm = Math.max(wakeTrail.wakeRequiredNm ?? 0, wakeReq);
                wakeTrail.wakeLeaderCallsign = wakeLead.callsign;
                if (dHoriz < wakeReq + 1.2) {
                  wakeTrail.wakeWarning = true;
                  this.callbacks.onSound?.('wake');
                }
              }
            }
          }
        }

        if (hasAutoStca && dHoriz < Math.max(PROX_RING_HORIZ_NM, reqHorizNm + 1.8) && dVert < PROX_RING_VERT_FT) {
          a.proximityAlert = true;
          b.proximityAlert = true;
          if (dHoriz < Math.max(PROX_CAUTION_HORIZ_NM, reqHorizNm + 0.8) && dVert < PROX_CAUTION_VERT_FT) {
            a.proximityCaution = true;
            b.proximityCaution = true;
          }
        }

        if (dHoriz < reqHorizNm && dVert < MIN_SEP_VERT_FT) {
          a.conflict = true;
          b.conflict = true;
          a.conflictWith.push(b.callsign);
          b.conflictWith.push(a.callsign);

          const pairKey = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
          currentPairs.add(pairKey);

          if (!this.activeConflictPairs.has(pairKey)) {
            this.economy.conflictCount += 1;
            this.economy.streak = 0;
            this.economy.comboMultiplier = 1.0;
            this.lastComboTierReached = 1.0;
            if (this.rushWave.phase === 'ACTIVE') {
              this.rushWave.conflictsDuringWave += 1;
            }
            const fine = this.hasTech('dynamic_flow_ctrl')
              ? Math.round(CONFLICT_FINE_EUR * 0.5)
              : CONFLICT_FINE_EUR;
            if (this.airportMode === 'classic') {
              this.classicScore.skill = Math.max(0, Number((this.classicScore.skill - 1.5).toFixed(1)));
            }
            if (this.mode !== 'sandbox') {
              this.economy.money -= fine;
              this.economy.penaltiesTotal += fine;
            }
            const isWakeViolation = reqHorizNm > MIN_SEP_HORIZ_NM && dHoriz >= MIN_SEP_HORIZ_NM;
            this.callbacks.onPopup?.({
              pos: { x: (a.pos.x + b.pos.x) / 2, y: (a.pos.y + b.pos.y) / 2 },
              text: isWakeViolation
                ? `ESTELA ${reqHorizNm}NM!`
                : this.airportMode === 'classic'
                  ? 'STCA -1.5 SKILL'
                  : `STCA -€${fine}`,
              color: '#ef4444',
              kind: 'ripple',
            });
            this.addRadio(
              'WARN',
              isWakeViolation
                ? `¡ESTELA TURBULENTA! ${wakeTrail?.callsign} a ${dHoriz.toFixed(1)} NM detrás de ${wakeLead?.callsign} (${wakeLead?.category} req ${reqHorizNm} NM).`
                : this.airportMode === 'classic'
                  ? `¡ALERTA STCA! Pérdida de separación entre ${a.callsign} y ${b.callsign} (-1.5 skill).`
                  : `¡ALERTA STCA! Pérdida de separación entre ${a.callsign} y ${b.callsign} (-€${fine}).`
            );
            this.callbacks.onSound?.('conflict');
          }
        }
      }
    }

    this.activeConflictPairs = currentPairs;

    for (const ac of controlled) {
      for (const zone of this.map.terrainZones) {
        if (ac.altitude < zone.msaFt - 50 && pointInPolygon(ac.pos, zone.polygon)) {
          ac.terrainWarning = true;
          if (!this.terrainWarnedIds.has(ac.id)) {
            this.terrainWarnedIds.add(ac.id);
            this.addRadio('WARN', `¡TERRENO MSA! ${ac.callsign} por debajo de ${zone.msaFt} ft sobre ${zone.name}.`, ac.callsign);
            this.callbacks.onSound?.('conflict');
          }
          break;
        }
      }
      if (!ac.terrainWarning) this.terrainWarnedIds.delete(ac.id);

      const stormLvl = this.weather.getStormIntensityAt(ac.pos);
      if (stormLvl >= 3) {
        ac.stormWarning = true;
        if (!this.stormWarnedIds.has(ac.id)) {
          this.stormWarnedIds.add(ac.id);
          if (this.airportMode === 'classic') {
            this.classicScore.skill = Math.max(0, Number((this.classicScore.skill - 0.6).toFixed(1)));
          } else if (this.mode !== 'sandbox') {
            this.economy.money -= STORM_FINE_EUR;
            this.economy.penaltiesTotal += STORM_FINE_EUR;
          }
          this.addRadio(
            'WARN',
            this.airportMode === 'classic'
              ? `¡TORMENTA CB! ${ac.callsign} atraviesa núcleo convectivo severo (-0.6 skill).`
              : `¡TORMENTA CB! ${ac.callsign} atraviesa núcleo convectivo severo (-€${STORM_FINE_EUR}).`,
            ac.callsign
          );
          this.callbacks.onSound?.('conflict');
        }
      } else {
        this.stormWarnedIds.delete(ac.id);
      }
    }
  }
}
