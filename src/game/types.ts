export type ToolId = 'hammer' | 'crowbar' | 'tar' | 'bucket';

export type CarryKind = 'plank' | 'cargo';

export type DamageState = 'intact' | 'crack' | 'rotten' | 'hole' | 'plank_placed';

export type PortholeState = 'intact' | 'cracked' | 'shattered' | 'plank_placed';

export type CompartmentId = 'hold_bow' | 'hold_stern';

export type WeatherPhase = 'sunny' | 'choppy' | 'storm';

export type GamePhase = 'title' | 'playing' | 'paused' | 'port' | 'won' | 'sunk';

export type CargoKind = 'spices' | 'porcelain' | 'gold' | 'rum' | 'silk' | 'gems';

export interface LifebuoyState {
  active: boolean;
  x: number;
  y: number;
  z: number;
  timer: number;
}

export type BoardingLadderId = 'stern' | 'port' | 'starboard';

export type ShipId = 'chalupa' | 'mercante' | 'vapor';

export type ZoneId = 'costa' | 'arrecifes' | 'tormenta' | 'abisal';

export type UpgradeId =
  | 'reinforcedPlanks'
  | 'extraTar'
  | 'xlBucket'
  | 'nailGun'
  | 'headlamp'
  | 'coffeeBuff';

export type MonkeyOrder = 'auto' | 'bring_plank' | 'bail_water' | 'watch_helm';

export type HatId = 'cap' | 'captain' | 'bucket_hat' | 'fish' | 'crown';

export type MustacheId = 'none' | 'walrus' | 'handlebar' | 'beard';

export type EmoteId = 'dance' | 'wave' | 'panic' | 'cheer';

export type GraphicsQuality = 'high' | 'medium' | 'low';

export interface TarPuddle {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  ttl: number;
}

export interface GameSettings {
  volume: number;
  sensitivity: number;
  quality: GraphicsQuality;
  colorblind: boolean;
  soundCaptions: boolean;
}

export interface UpgradesState {
  reinforcedPlanks: boolean;
  extraTar: boolean;
  xlBucket: boolean;
  nailGun: boolean;
  headlamp: boolean;
  coffeeBuff: boolean;
}

export interface MonkeyState {
  enabled: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  order: MonkeyOrder;
  carryingPlank: boolean;
  slipTimer: number;
  statusText: string;
  walkPhase: number;
}

export type StationId =
  | 'helm'
  | 'sail'
  | 'crows_nest_sail'
  | 'ship_bell'
  | 'shroud_port'
  | 'shroud_starboard'
  | 'hatch_ladder'
  | 'cauldron'
  | 'plank_rack_deck'
  | 'plank_rack_hold'
  | 'bilge_pump'
  | 'bulkhead_door'
  | 'bow_hatch'
  | 'cargo_hoist'
  | 'coal_boiler'
  | 'coal_pile'
  | 'steam_valve'
  | 'bulkhead_lower'
  | 'lifebuoy_rack'
  | 'lifeboat'
  | 'salvage_port'
  | 'salvage_starboard'
  | 'cannon_port'
  | 'cannon_starboard';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface DamageSlot {
  id: string;
  compartment: CompartmentId;
  side: -1 | 1; // -1 = port (babor), 1 = starboard (estribor)
  bayIndex: number;
  x: number;
  y: number;
  z: number;
  widthZ: number;
  state: DamageState;
  nails: number; // 0..3 when plank_placed
  stateTime: number;
}

export interface PortholeSlot {
  id: string;
  compartment: CompartmentId;
  side: -1 | 1;
  bayIndex: number;
  x: number;
  y: number;
  z: number;
  state: PortholeState;
  nails: number; // 0..3 when plank_placed
  shutterClosed: boolean;
  shutterTimer: number;
  stateTime: number;
}

export interface CargoItem {
  id: string;
  kind: CargoKind;
  name: string;
  color: number;
  accentColor: number;
  maxValue: number;
  value: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotY: number;
  held: boolean;
  onDeck: boolean;
  wet: boolean;
  wetAlerted?: boolean;
}

export interface LooseProp {
  id: string;
  kind: 'plank';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotY: number;
  rotZ: number;
  inWater: boolean;
}

export type ObstacleKind = 'reef' | 'shipwreck' | 'sea_mine' | 'iceberg' | 'whirlpool' | 'buoy_wreck';

export interface ReefObstacle {
  id: number;
  kind: ObstacleKind;
  x: number;
  z: number;
  vx: number; // lateral drift speed for crossing hazards
  radius: number;
  height: number;
  seed: number;
  hit: boolean;
  passed: boolean;
  scenic?: boolean;
}

export interface InteractTarget {
  kind: 'damage' | 'porthole' | 'station' | 'prop' | 'cargo' | 'water' | 'rail' | 'rat' | 'tentacle' | 'fire' | 'swordfish' | 'bolt' | 'crab';
  id: string;
  label: string;
  hint: string;
  distance: number;
  canAct: boolean;
  position: Vec3;
}

export interface SwordfishState {
  active: boolean;
  repelled: boolean;
  stuckTimer: number;
  side: -1 | 1;
  progress: number;
  x: number;
  y: number;
  z: number;
}

export interface BoltPopState {
  active: boolean;
  timer: number;
  maxTimer: number;
  x: number;
  y: number;
  z: number;
  location: 'pump' | 'bulkhead';
}

export interface CrabState {
  active: boolean;
  hp: number;
  maxHp: number;
  target: 'helm' | 'bilge_pump';
  x: number;
  y: number;
  z: number;
  phase: number;
}

export interface WhaleState {
  active: boolean;
  side: -1 | 1;
  hp: number;
  maxHp: number;
  chargeTimer: number;
  dist: number;
  hitFlash: number;
  diving: boolean;
  diveProgress: number;
}

export interface FogBankState {
  active: boolean;
  timer: number;
  maxTimer: number;
  intensity: number;
}

export interface PirateShipState {
  active: boolean;
  side: -1 | 1;
  hp: number;
  maxHp: number;
  fireTimer: number;
  hitFlash: number;
  sinking: boolean;
  sinkProgress: number;
  zOffset: number;
}

export interface CannonballProj {
  id: number;
  fromEnemy: boolean;
  x: number;
  y: number;
  z: number;
  startX: number;
  startY: number;
  startZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  progress: number;
  duration: number;
  side: -1 | 1;
  dodged?: boolean;
}

export interface RogueWaveState {
  active: boolean;
  progress: number; // 0..1 approaching bow -> passing stern
  z: number;
  height: number;
  hitShip: boolean;
  warned: boolean;
}

export interface RatEntity {
  id: string;
  x: number;
  y: number;
  z: number;
  targetRack: 'deck' | 'hold';
  hp: number;
  phase: number;
  gnawTimer: number;
}

export interface TentacleState {
  active: boolean;
  hp: number;
  maxHp: number;
  side: -1 | 1;
  x: number;
  y: number;
  z: number;
  phase: number;
}

export interface FireSpot {
  id: string;
  location: 'deck' | 'boiler';
  x: number;
  y: number;
  z: number;
  intensity: number; // 0..1
  hits: number;
  maxHits: number;
}

export interface DiveGullState {
  active: boolean;
  scared: boolean;
  progress: number; // 0..1
  x: number;
  y: number;
  z: number;
  startX: number;
  startY: number;
  startZ: number;
  featherBurstTimer: number;
}

export interface PlayerState {
  x: number;
  y: number; // feet height
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number; // radians, 0 = looking toward -Z (bow)
  pitch: number; // radians
  onGround: boolean;
  inWater: boolean;
  inOcean: boolean;
  submergedCamera: boolean;
  oxygen: number; // 0..100
  drownTimer: number; // 0..1
  onHatchLadder: boolean;
  onBoardingLadder: BoardingLadderId | null;
  onShroudSide: -1 | 0 | 1; // 0 = not climbing, -1 = port shroud, 1 = starboard shroud
  isTrimmingSail: boolean;
  spyglassZoom: boolean;
  activeTool: ToolId;
  tarCharges: number; // 0..3
  maxTarCharges: number;
  bucketFull: boolean;
  carrying: null | { kind: CarryKind; cargoId?: string };
  carryingCoal: boolean;
  headlampOn: boolean;
  isSteering: boolean;
  speedNorm: number; // 0..1 for viewmodel bob
  walkPhase: number;
  stunTimer: number;
  ragdollTimer: number;
  slipCooldown: number;
  shoveCooldown: number;
  hornCooldown: number;
  activeEmote: EmoteId | null;
  emoteTimer: number;
}

export interface ShipMetrics {
  shipId: ShipId;
  zoneId: ZoneId;
  legIndex: number;
  totalLegs: number;
  gold: number;
  upgrades: UpgradesState;
  lifeboatCargoCount: number;
  lifeboatCargoValue: number;
  lifeboatConfirmTimer: number;
  fishingAnimPort: number;
  fishingAnimStbd: number;
  cannonCooldownPort: number;
  cannonCooldownStbd: number;
  cannonRecoilPort: number;
  cannonRecoilStbd: number;
  difficultyMult: number;
  distance: number;
  totalDistance: number;
  speed: number;
  lateralOffset: number;
  helmAngle: number;
  ropeAutopilotTimer: number;
  windAngle: number; // -1..1
  sailAngle: number; // -1..1
  windEfficiency: number; // 0..1
  sailIntegrity: number; // 0..1
  sailStitchCooldown: number;
  bulkheadOpen: boolean;
  bulkheadLowerOpen: boolean;
  hatchOpen: boolean;
  hoistHeight: number; // 0 (hold) .. 1 (deck)
  hoistTarget: number; // 0 | 1
  boilerFuel: number; // 0..1
  boilerPressure: number; // 0..1
  cauldronHeat: number; // 0..1
  pumpJammed: boolean;
  pumpProgress: number;
  pumpStress: number;
  pumpCooldown: number;
  pumpJamHits: number;
  bellRingTimer: number;
  shipRoll: number;
  shipPitch: number;
  waterBow: number;
  waterStern: number;
  buoyancy: number;
  weather: WeatherPhase;
  weatherIntensity: number;
  elapsedTime: number;
  leaksSealed: number;
  reefsDodged: number;
  reefsHit: number;
  cargoValue: number;
  cargoMaxValue: number;
  deckPlankStock: number;
  holdPlankStock: number;
  cameraShake: number;
  lightningFlash: number;
  hitFlash: number;
  splashFlash: number;
}

export type SimEventType =
  | 'hammer_nail'
  | 'plank_fixed'
  | 'plank_place'
  | 'crowbar_rip'
  | 'tar_seal'
  | 'tar_refill'
  | 'cauldron_stoke'
  | 'bucket_fill'
  | 'bucket_empty'
  | 'pump_stroke'
  | 'pump_jam'
  | 'pump_unjam'
  | 'door_toggle'
  | 'hatch_toggle'
  | 'glass_crack'
  | 'glass_shatter'
  | 'shutter_toggle'
  | 'rope_tie'
  | 'sail_tear'
  | 'sail_stitch'
  | 'sail_repair'
  | 'sail_trim'
  | 'wind_sweetspot'
  | 'gull_squawk'
  | 'gull_scare'
  | 'bell_ring'
  | 'ocean_splash'
  | 'cauldron_burn'
  | 'board_ship'
  | 'breath_gasp'
  | 'drown_tick'
  | 'drowned'
  | 'reef_hit'
  | 'reef_dodge'
  | 'leak_spawn'
  | 'plank_pickup'
  | 'cargo_pickup'
  | 'prop_throw'
  | 'prop_drop'
  | 'thunder'
  | 'weather_change'
  | 'victory'
  | 'sunk'
  | 'toast'
  | 'cant_act'
  | 'wave_roar'
  | 'wave_hit'
  | 'rat_squeak'
  | 'rat_hit'
  | 'tentacle_spawn'
  | 'tentacle_hit'
  | 'fire_ignite'
  | 'fire_extinguish'
  | 'hoist_crank'
  | 'coal_shovel'
  | 'steam_vent'
  | 'lifebuoy_throw'
  | 'port_arrive'
  | 'shop_buy'
  | 'nailgun_shot'
  | 'headlamp_toggle'
  | 'lifeboat_load'
  | 'lifeboat_evacuate'
  | 'monkey_ping'
  | 'monkey_slip'
  | 'tar_spill'
  | 'player_slip'
  | 'player_shove'
  | 'emote_play'
  | 'horn_honk'
  | 'swordfish_warn'
  | 'swordfish_hit'
  | 'swordfish_repel'
  | 'bolt_warn'
  | 'bolt_boom'
  | 'bolt_fix'
  | 'crab_spawn'
  | 'crab_hit'
  | 'mine_boom'
  | 'whirlpool_spin'
  | 'fish_cast'
  | 'fish_catch'
  | 'cannon_fire'
  | 'whale_call'
  | 'whale_ram'
  | 'whale_defeat'
  | 'fog_roll'
  | 'fog_clear'
  | 'pirate_arrive'
  | 'pirate_fire'
  | 'pirate_hit'
  | 'pirate_sunk'
  | 'shot_impact';

export interface SimEvent {
  type: SimEventType;
  message?: string;
  severity?: 'info' | 'warn' | 'danger' | 'good';
  intensity?: number;
  nailIndex?: number;
  position?: Vec3;
}

export interface RunSummary {
  won: boolean;
  failReason: 'won' | 'sunk' | 'drowned' | 'evacuated';
  rank: 'S' | 'A' | 'B' | 'C';
  elapsedTime: number;
  distance: number;
  cargoValue: number;
  cargoMaxValue: number;
  leaksSealed: number;
  reefsDodged: number;
  reefsHit: number;
  bonusGold: number;
  totalGold: number;
  legsCompleted: number;
  zoneName: string;
  lifeboatCargoValue: number;
}

export interface SimSnapshot {
  phase: GamePhase;
  ship: ShipMetrics;
  player: PlayerState;
  damageSlots: DamageSlot[];
  portholes: PortholeSlot[];
  cargo: CargoItem[];
  props: LooseProp[];
  reefs: ReefObstacle[];
  diveGull: DiveGullState;
  rogueWave: RogueWaveState;
  rats: RatEntity[];
  tentacle: TentacleState;
  fires: FireSpot[];
  monkey: MonkeyState;
  tarPuddles: TarPuddle[];
  swordfish: SwordfishState;
  boltPop: BoltPopState;
  crab: CrabState;
  whale: WhaleState;
  fogBank: FogBankState;
  pirateShip: PirateShipState;
  projectiles: CannonballProj[];
  lifebuoy: LifebuoyState;
  summary: RunSummary | null;
}
