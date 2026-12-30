export interface Vec2 {
  /** East (+) / West (-) in Nautical Miles (NM) from map origin */
  x: number;
  /** North (+) / South (-) in Nautical Miles (NM) from map origin */
  y: number;
}

export type GameMode = 'career' | 'noresearch' | 'sandbox';
export type AirportSimMode = 'classic' | 'simple' | 'advanced';
export type MapId = string;
export type WakeCategory = 'LIGHT' | 'MEDIUM' | 'HEAVY';
export type FlightOperation = 'ARR' | 'DEP';
export type RunwayRole = 'BOTH' | 'ARR' | 'DEP' | 'CLOSED';
export type TrafficDensity = 'low' | 'normal' | 'high';

export type AircraftStatus =
  | 'PRE_ENTRY'
  | 'READY_DEP'
  | 'TAKEOFF_ROLL'
  | 'AIRBORNE'
  | 'HOLDING'
  | 'DIVERTING_EXT'
  | 'APPROACH_CLEARED'
  | 'ILS_LOC'
  | 'ILS_FINAL'
  | 'LANDING_ROLL'
  | 'TAXI_IN'
  | 'AT_STAND'
  | 'TAXI_OUT'
  | 'LANDED'
  | 'DEPARTED';

export type TechTier = 1 | 2 | 3 | 4;
export type TechPointColor = 'green' | 'red';
export type TechCategory = 'radar' | 'nav' | 'ils' | 'airport' | 'auto';

export type TechId =
  // Tier 1 — Fundamentos
  | 'radar_primary'
  | 'waypoints_t1'
  | 'ils_cat1'
  | 'ptl_vectors'
  | 'pilot_comms'
  | 'rapid_exit'
  | 'holding_patterns'
  | 'radar_stca'
  // Tier 2 — IFR, Rutas y Expansión
  | 'radar_ssr'
  | 'weather_radar'
  | 'ils_cat2'
  | 'star_routes'
  | 'sid_routes'
  | 'runway_slot_2'
  | 'heavy_license'
  | 'taxi_heavy'
  | 'fast_turnaround'
  // Tier 3 — Automatización TMA y Red Regional
  | 'waypoints_t2'
  | 'ils_cat3'
  | 'runway_slot_3'
  | 'secondary_airport'
  | 'auto_takeoff'
  | 'auto_ils_capture'
  | 'terminal_hub'
  // Tier 4 — Megahub Intercontinental
  | 'waypoints_unlimited'
  | 'runway_slot_4'
  | 'dynamic_flow_ctrl'
  | 'vip_cargo_contracts';

export interface TechNodeDef {
  id: TechId;
  tier: TechTier;
  pointColor: TechPointColor;
  category: TechCategory;
  icon: string;
  name: string;
  shortName: string;
  description: string;
  effectSummary: string;
  previewKind: TechCategory | 'runway' | 'weather' | 'heavy';
  rpCost: number;
  moneyCost: number;
  requires: TechId[];
  modeTag?: string;
}

export interface TierMilestoneDef {
  tier: TechTier;
  pointsRequired: number;
  label: string;
  subtitle: string;
  bonusRedPoints: number;
  bonusMoney: number;
}

export interface TechProgressState {
  researched: Set<TechId>;
  purchased: Set<TechId>;
}

export interface Runway {
  id: string;
  airportIcao?: string;
  name: string;
  oppositeName: string;
  threshold: Vec2;
  oppositeEnd: Vec2;
  heading: number;
  lengthNm: number;
  ilsRangeNm: number;
  glideslopeDeg: number;
  active: boolean;
  /** Operational role assigned to this runway (ARR, DEP, BOTH, CLOSED) */
  role?: RunwayRole;
  elevationFt: number;
  /** Maximum wake category supported based on physical runway length */
  maxCategory?: WakeCategory;
  /** IDs of runways geometrically intersecting this runway */
  crossingRunwayIds?: string[];
  /** True if placed manually in Advanced Airport Builder */
  customBuilt?: boolean;
}

export interface RunwayConfigPreset {
  id: string;
  name: string;
  flipped: boolean;
  roles: Record<string, RunwayRole>;
  builtIn?: boolean;
}

export type PriorityKind = 'NONE' | 'MEDEVAC' | 'LOW_FUEL' | 'VIP';

export type RushWavePhase = 'CALM' | 'WARNING' | 'ACTIVE';

export interface RushWaveState {
  phase: RushWavePhase;
  timerSec: number;
  waveNumber: number;
  conflictsDuringWave: number;
}

export type ShiftContractKind =
  | 'LANDINGS'
  | 'OPS'
  | 'STREAK'
  | 'PLACE_WAYPOINT'
  | 'CREATE_ROUTE'
  | 'BUILD_STAND'
  | 'BUILD_TERMINAL'
  | 'BUILD_RUNWAY'
  | 'TECH_INSTALL'
  | 'RUSH_HOUR'
  | 'HEAVY_OPS';

export interface ShiftContract {
  id: string;
  kind: ShiftContractKind;
  title: string;
  progress: number;
  target: number;
  rewardMoney: number;
  rewardGreenRp: number;
  rewardRedRp: number;
}

export interface WorldPopupEvent {
  pos: Vec2;
  text: string;
  subtext?: string;
  color: string;
  kind?: 'reward' | 'alert' | 'info' | 'ripple' | 'float';
}

export interface ClassicMapRecord {
  bestScore: number;
  bestSkill: number;
  bestStreak: number;
}

export interface ClassicScoreState {
  score: number;
  skill: number;
  handledCount: number;
}

export interface Airport {
  icao: string;
  name: string;
  position: Vec2;
  elevationFt: number;
  runways: Runway[];
  isSecondary?: boolean;
}

// ================= PHASE 4: ADVANCED AIRPORT GROUND STRUCTURES =================
export type GroundNodeKind = 'taxi' | 'runway_entry' | 'runway_exit' | 'stand';
export type GroundSnapMode = '90' | '45' | 'free';

export interface GroundNode {
  id: string;
  label: string;
  pos: Vec2;
  kind: GroundNodeKind;
  runwayId?: string;
  standId?: string;
  /** Distinguishes normal 90° end-of-runway exits from 30° mid-runway Rapid Exit Taxiways (RET) */
  exitType?: 'normal' | 'rapid';
}

export interface TaxiwayEdge {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  /** Unidirectional (from -> to) when true, bidirectional when false */
  oneWay: boolean;
  /** Width class limiting which aircraft can taxi here */
  maxCategory: WakeCategory;
  /** True for 30° high-speed Rapid Exit Taxiway (ICAO green/yellow lead-off lights) */
  isRapidExit?: boolean;
}

export interface TerminalBuilding {
  id: string;
  name: string;
  pos: Vec2;
  widthNm: number;
  heightNm: number;
  rotationDeg: number;
  tier: 'regional' | 'main';
}

export interface ParkingStand {
  id: string;
  name: string;
  pos: Vec2;
  headingDeg: number;
  maxCategory: WakeCategory;
  nodeId: string;
  occupiedByAircraftId: string | null;
  reservedByAircraftId: string | null;
  nearTerminal: boolean;
}

/** Player-defined preferred taxi route tied to a runway entry/exit waypoint */
export interface GroundTaxiRoute {
  id: string;
  name: string;
  kind: 'ARR_EXIT' | 'DEP_ENTRY';
  runwayNodeId: string;
  /** Ordered sequence of ground node IDs to follow */
  nodeIds: string[];
}

export interface GroundAircraftState {
  pathNodeIds: string[];
  pathIndex: number;
  assignedStandId: string | null;
  targetRunwayNodeId: string | null;
  turnaroundRemainingSec: number;
  turnaroundTotalSec: number;
  waitingReason: string | null;
  landingRewardPaid: boolean;
}

export interface NavFix {
  id: string;
  name: string;
  pos: Vec2;
  kind: 'ENTRY' | 'EXIT' | 'WAYPOINT' | 'IAF' | 'CUSTOM';
  defaultAltFt?: number;
  custom?: boolean;
  hidden?: boolean;
}

export interface RouteLeg {
  fixId: string;
  altitudeFt?: number;
  speedKt?: number;
  holdAtEnd?: boolean;
}

export interface CustomRoute {
  id: string;
  name: string;
  kind: 'STAR' | 'SID';
  runwayId: string;
  legs: RouteLeg[];
  autoFixId?: string;
}

export interface HoldingState {
  anchorPos: Vec2;
  anchorFixId: string | null;
  inboundHeading: number;
  legDurationSec: number;
  phase: 'TO_FIX' | 'TURN_OUTBOUND' | 'OUTBOUND' | 'TURN_INBOUND' | 'INBOUND';
  phaseTimerSec: number;
}

export interface TerrainZone {
  id: string;
  name: string;
  msaFt: number;
  peakFt: number;
  polygon: Vec2[];
}

export interface RestrictedZone {
  id: string;
  name: string;
  kind: 'nature' | 'urban' | 'port';
  description: string;
  polygon: Vec2[];
}

export interface RiverFeature {
  id: string;
  name: string;
  widthNm: number;
  points: Vec2[];
}

export interface WindState {
  fromDeg: number;
  speedKt: number;
}

export type WeatherPreset = 'clear' | 'fog_lebl' | 'fog_all' | 'storms' | 'wind_shift';

export interface FogBank {
  id: string;
  center: Vec2;
  radiusNm: number;
  visibilityM: number;
  ceilingFt: number;
  vel: Vec2;
  lifeSec: number;
  maxLifeSec: number;
  widespread?: boolean;
}

export interface StormCell {
  id: string;
  center: Vec2;
  radiusNm: number;
  intensity: number;
  blocks: { dx: number; dy: number; level: 1 | 2 | 3 }[];
  vel: Vec2;
  lifeSec: number;
  maxLifeSec: number;
}

export interface AirportWeatherStatus {
  icao: string;
  visibilityM: number;
  ceilingFt: number;
  inStorm: boolean;
  requiredCat: 'VIS' | 'CAT I' | 'CAT II' | 'CAT III' | 'CLOSED';
  canLand: boolean;
  headwindKt?: number;
  tailwindKt: number;
  crosswindKt: number;
  recommendedFlip?: boolean;
  reason?: string;
}

export interface AmanEntry {
  aircraftId: string;
  callsign: string;
  category: WakeCategory;
  runwayId: string;
  runwayName: string;
  distNm: number;
  etaSec: number;
  gapNmToAhead: number | null;
  reqWakeNm: number;
  wakeAlert: boolean;
  established: boolean;
  priority?: PriorityKind;
}

export interface TacticalEventState {
  kind: 'NONE' | 'FOD' | 'CROSSWIND_GUST';
  title: string;
  remainingSec: number;
  affectedRunwayId?: string;
  previousRole?: RunwayRole;
}

export interface VisualFxEvent {
  kind: 'ils_capture' | 'touchdown' | 'takeoff';
  pos: Vec2;
  headingDeg?: number;
  runwayId?: string;
}

export interface MapDefinition {
  id: MapId;
  icao: string;
  name: string;
  subtitle: string;
  difficulty: 'Media' | 'Alta' | 'Estacional';
  badgeTag: string;
  description: string;
  airspaceRadiusNm: number;
  previewRadiusNm: number;
  initialWind: WindState;
  airports: Airport[];
  /** When true, everything outside landPolygon is sea (island map, e.g., LEPA Mallorca) */
  isIsland?: boolean;
  landPolygon?: Vec2[];
  seaPolygon: Vec2[];
  coastline: Vec2[];
  seaLabelPos?: Vec2;
  seaLabelText?: string;
  rivers: RiverFeature[];
  terrainZones: TerrainZone[];
  restrictedZones: RestrictedZone[];
  fixes: NavFix[];
  /** Indices inside airports[0].runways that invert on wind flip */
  flipRunwayIndices: number[];
  /** Human-readable runway config labels [normal, flipped] */
  configLabels: [string, string];
  /** Starter terminal setup for Advanced Mode */
  starterTerminal: { name: string; side: 1 | -1 };
  /** Airport View initial camera focus center */
  focusCenter: Vec2;
  /** Suggested secondary airport codes for this region */
  secondarySuggestions: string[];
  /** Optional river restriction callout in zoomed view */
  majorRiverLabel?: { riverId: string; pos: Vec2; text: string };
  /** True when imported from an Endless ATC custom airport .txt file */
  isEndlessImport?: boolean;
  /** Optional raw sector/boundary polylines (from Endless ATC files) */
  sectorPolylines?: Vec2[][];
  /** Predefined STAR/SID procedures loaded automatically in Classic / Sandbox / imported maps */
  predefinedRoutes?: Omit<CustomRoute, 'id'>[];
  /** Optional airline prefix hints parsed from Endless ATC custom airport */
  customAirlines?: string[];
}

export interface PendingPilotOrder {
  executeAtSec: number;
  heading?: number;
  altitude?: number;
  speed?: number;
  directFixId?: string | null;
  clearedIls?: boolean;
  assignedRunwayId?: string;
  holdFixId?: string | null;
  cancelHold?: boolean;
  routeId?: string | null;
  divertExternal?: boolean;
  goAround?: boolean;
}

export interface StagedOrder {
  aircraftId: string;
  altitude: number;
  speed: number;
  heading: number;
  clearedIls: boolean;
  assignedRunwayId: string;
  directFixId: string | null;
  holdRequested: boolean;
  holdFixId: string | null;
  routeId: string | null;
  dirtyAltitude: boolean;
  dirtySpeed: boolean;
  dirtyHeading: boolean;
  dirtyIls: boolean;
  dirtyRunway: boolean;
  dirtyDirect: boolean;
  dirtyHold: boolean;
  dirtyRoute: boolean;
}

export interface Aircraft {
  id: string;
  callsign: string;
  airlineName: string;
  aircraftType: string;
  category: WakeCategory;
  operation: FlightOperation;
  status: AircraftStatus;

  pos: Vec2;
  heading: number;
  targetHeading: number;
  commandedHeading: number;
  currentTurnRateDegPerSec: number;
  track: number;

  altitude: number;
  targetAltitude: number;
  commandedAltitude: number;
  verticalSpeedFpm: number;

  speed: number;
  targetSpeed: number;
  commandedSpeed: number;
  currentAccelKtPerSec: number;

  minSpeed: number;
  maxSpeed: number;
  finalSpeed: number;

  turnRateDegPerSec: number;
  climbRateFpm: number;
  descentRateFpm: number;

  assignedRunwayId: string;
  clearedIls: boolean;
  commandedIls: boolean;
  directFixId: string | null;
  commandedDirectFixId: string | null;
  exitFixId: string | null;
  /** Compass bearing (deg) when departing without exit waypoints (Career bare start) */
  exitHeadingDeg?: number;
  entryFixId: string | null;

  hold: HoldingState | null;
  commandedHold: boolean;

  activeRouteId: string | null;
  commandedRouteId: string | null;
  routeLegIndex: number;

  /** Advanced Mode ground taxiing & turnaround state */
  ground: GroundAircraftState | null;

  lastReportPos: Vec2;
  lastReportAlt: number;
  lastReportHeading: number;
  lastReportTimeSec: number;
  nextReportTimeSec: number;

  pendingOrders: PendingPilotOrder[];

  trail: Vec2[];
  trailTimer: number;

  conflict: boolean;
  proximityAlert: boolean;
  proximityCaution: boolean;
  conflictWith: string[];
  wakeRequiredNm?: number;
  wakeLeaderCallsign?: string | null;
  wakeWarning?: boolean;
  terrainWarning: boolean;
  stormWarning: boolean;

  goAroundCount: number;
  spawnTimeSec: number;
  readyTimeSec: number;
  rewardMoney: number;
  rewardRp: number;
  rewardRedRp?: number;
  isVipSuper?: boolean;
  priority?: PriorityKind;
  priorityDeadlineSec?: number;
  highlightTimer: number;
}

export interface RadioMessage {
  id: number;
  simTimeSec: number;
  speaker: 'ATC' | 'PILOT' | 'SYS' | 'WARN';
  callsign?: string;
  text: string;
}

export interface EconomyState {
  money: number;
  /** Green Ops Points (standard operations) */
  researchPoints: number;
  /** Red Advanced/Heavy Points (Heavy, bad-weather, streak & tier milestones) */
  redPoints: number;
  /** Cumulative points earned across the shift (drives Rail Route Tier progression bar!) */
  totalPointsEarned: number;
  /** Tiers whose milestone bonus has already been granted */
  claimedTierBonuses: number[];
  landedCount: number;
  departedCount: number;
  divertedCount: number;
  conflictCount: number;
  goAroundCount: number;
  streak: number;
  bestStreak: number;
  comboMultiplier: number;
  bestCombo: number;
  revenueArrivals: number;
  revenueDepartures: number;
  revenueDivert: number;
  penaltiesTotal: number;
  spentInfra: number;
  heavyOpsCount: number;
}

export interface LayerVisibility {
  geo: boolean;
  terrain: boolean;
  restricted: boolean;
  fixes: boolean;
  rings: boolean;
  ptl: boolean;
  routes: boolean;
  weather: boolean;
}

export type SoundEffectKind =
  | 'contact'
  | 'ack'
  | 'landed'
  | 'departed'
  | 'conflict'
  | 'goaround'
  | 'unlock'
  | 'build'
  | 'save'
  | 'emergency'
  | 'wave'
  | 'tire_chirp'
  | 'combo'
  | 'wake';

export interface SimEventCallbacks {
  onRadio?: (msg: RadioMessage) => void;
  onSound?: (kind: SoundEffectKind) => void;
  onSpeak?: (text: string, callsign?: string) => void;
  onPopup?: (evt: WorldPopupEvent) => void;
  onFx?: (evt: VisualFxEvent) => void;
  onToast?: (text: string, kind?: 'warn' | 'success' | 'info' | 'danger') => void;
  onTechChange?: () => void;
}

export interface SaveSlotSummary {
  version: number;
  savedAtIso: string;
  mapId: MapId;
  mapName: string;
  mode: GameMode;
  airportMode: AirportSimMode;
  simTimeSec: number;
  money: number;
  landedCount: number;
  departedCount: number;
  aircraftCount: number;
}

export interface SaveGameData {
  version: number;
  savedAtIso: string;
  mapId: MapId;
  mode: GameMode;
  airportMode: AirportSimMode;
  simTimeSec: number;
  primaryEastConfig: boolean;
  trafficDensity?: TrafficDensity;
  autoTakeoffEnabled?: boolean;
  autoIlsEnabled?: boolean;
  classicScore?: ClassicScoreState;
  rushWave?: RushWaveState;
  contractIndex?: number;
  activeContract?: ShiftContract | null;
  economy: EconomyState;
  techResearched: TechId[];
  techPurchased: TechId[];
  wind: WindState;
  dynamicWeatherEnabled: boolean;
  fogBanks: FogBank[];
  stormCells: StormCell[];
  primaryRunways: Runway[];
  runwayPresets?: RunwayConfigPreset[];
  secondaryAirports: Airport[];
  customFixes: NavFix[];
  customRoutes: CustomRoute[];
  ground: {
    nodes: GroundNode[];
    edges: TaxiwayEdge[];
    terminals: TerminalBuilding[];
    stands: ParkingStand[];
    customGroundRoutes: GroundTaxiRoute[];
  };
  aircraft: Aircraft[];
  selectedAircraftId: string | null;
  radioLog: RadioMessage[];
  lastClearanceLine: string;
}
