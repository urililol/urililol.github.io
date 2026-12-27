import { ClientActionMsg, HostReplyMsg, NetWorldState } from '../net/NetTypes';
import {
  ACTIVE_SHIP_ID,
  SHIP,
  createInitialDamageSlots,
  createInitialPortholes,
  getActiveShipDef,
  getCompartmentAt,
  getMaxHullHalfWidthInHold,
  getMaxHullHalfWidthOnDeck,
  getStation,
  getSupportFloorY,
  getWaterSurfaceY,
  setActiveShip,
} from './ShipLayout';
import { SHOP_CATALOG, ZONE_CATALOG, ZONE_ORDER, createEmptyUpgrades } from './ZoneCatalog';
import {
  BoltPopState,
  CannonballProj,
  CargoItem,
  CargoKind,
  CrabState,
  DamageSlot,
  DiveGullState,
  EmoteId,
  FireSpot,
  FogBankState,
  GamePhase,
  LifebuoyState,
  LooseProp,
  MonkeyOrder,
  MonkeyState,
  ObstacleKind,
  PirateShipState,
  PlayerState,
  PortholeSlot,
  RatEntity,
  ReefObstacle,
  RogueWaveState,
  RunSummary,
  ShipId,
  ShipMetrics,
  SimEvent,
  SimSnapshot,
  SwordfishState,
  TarPuddle,
  TentacleState,
  ToolId,
  UpgradeId,
  Vec3,
  WeatherPhase,
  WhaleState,
} from './types';

const TOTAL_DISTANCE = 1000;
const BASE_CRUISE_SPEED = 5.4;
const MAX_LATERAL = 16.5;

const CARGO_DEFS_MERCANTE: {
  kind: CargoKind;
  name: string;
  color: number;
  accentColor: number;
  value: number;
  x: number;
  y: number;
  z: number;
}[] = [
  { kind: 'spices', name: 'Caja de Especias', color: 0xe67e22, accentColor: 0xf9e79f, value: 280, x: -0.35, y: 0.92, z: -5.25 },
  { kind: 'porcelain', name: 'Porcelana Imperial', color: 0x3498db, accentColor: 0xebf5fb, value: 370, x: 0.72, y: 0.92, z: -5.25 },
  { kind: 'gold', name: 'Lingotes de Oro', color: 0xf1c40f, accentColor: 0xb7950b, value: 450, x: -0.35, y: 0.92, z: 5.25 },
  { kind: 'rum', name: 'Barril de Ron Añejo', color: 0x8e44ad, accentColor: 0xf5cba7, value: 250, x: 0.68, y: 0.92, z: 5.25 },
];

const CARGO_DEFS_VAPOR = [
  ...CARGO_DEFS_MERCANTE,
  // 4 extra high-value treasures filling the back room of Piso 0 (engine room stern shelves)!
  { kind: 'silk' as CargoKind, name: 'Rollos de Seda Imperial', color: 0xc0392b, accentColor: 0xf7dc6f, value: 380, x: -1.45, y: -1.88, z: 3.1 },
  { kind: 'gems' as CargoKind, name: 'Cofre de Joyas', color: 0x16a085, accentColor: 0xf1c40f, value: 480, x: -1.45, y: -1.88, z: 4.55 },
  { kind: 'rum' as CargoKind, name: 'Barril de Ron Reserva', color: 0x7d3c98, accentColor: 0xd4ac0d, value: 320, x: 1.45, y: -1.88, z: 3.1 },
  { kind: 'gold' as CargoKind, name: 'Lingotes del Tesoro', color: 0xf4d03f, accentColor: 0x9a7d0a, value: 420, x: 1.45, y: -1.88, z: 4.55 },
];

const CARGO_DEFS_CHALUPA = [
  { kind: 'spices' as CargoKind, name: 'Caja de Especias', color: 0xe67e22, accentColor: 0xf9e79f, value: 300, x: -0.52, y: 2.25, z: -4.3 },
  { kind: 'gold' as CargoKind, name: 'Lingotes de Oro', color: 0xf1c40f, accentColor: 0xb7950b, value: 400, x: 0.52, y: 2.25, z: -4.3 },
];

export class SimEngine {
  phase: GamePhase = 'title';
  ship!: ShipMetrics;
  player!: PlayerState;
  damageSlots: DamageSlot[] = [];
  portholes: PortholeSlot[] = [];
  cargo: CargoItem[] = [];
  props: LooseProp[] = [];
  reefs: ReefObstacle[] = [];
  diveGull!: DiveGullState;
  rogueWave!: RogueWaveState;
  rats: RatEntity[] = [];
  tentacle!: TentacleState;
  fires: FireSpot[] = [];
  monkey!: MonkeyState;
  tarPuddles: TarPuddle[] = [];
  swordfish!: SwordfishState;
  boltPop!: BoltPopState;
  crab!: CrabState;
  whale!: WhaleState;
  fogBank!: FogBankState;
  pirateShip!: PirateShipState;
  projectiles: CannonballProj[] = [];
  lifebuoy!: LifebuoyState;
  summary: RunSummary | null = null;
  public isCoop = false;
  public playerCount = 1;
  public monkeyEnabledSetting = true;

  private events: SimEvent[] = [];
  private nextReefId = 1;
  private nextPropId = 1;
  private nextRatId = 1;
  private nextFireId = 1;
  private nextPuddleId = 1;
  private nextProjId = 1;
  private crisisTimer = 0;
  private sailEventTimer = 0;
  private chaosTimer = 0;
  private reefSpawnTimer = 0;
  private lightningTimer = 0;
  private windShiftTimer = 0;
  private windTarget = 0.35;
  private sweetspotCooldown = 0;
  private wasSubmerged = false;
  private drownTickAccum = 0;
  private gracePhaseStage = 0;
  private hatchStormWarned = false;
  private lifeboatWarned = false;
  private monkeyActionTimer = 0;
  private boilerFireCooldown = 0;
  private waveTime = 0;
  private lastWeather: WeatherPhase = 'sunny';
  private rngState = 1337;

  constructor() {
    this.reset('title', 'mercante', false);
  }

  private rand(): number {
    this.rngState = (this.rngState + 0x6d2b79f5) | 0;
    let t = Math.imul(this.rngState ^ (this.rngState >>> 15), 1 | this.rngState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  reset(initialPhase: GamePhase = 'playing', shipId: ShipId = ACTIVE_SHIP_ID, keepCampaign = false): void {
    setActiveShip(shipId);
    const prevLeg = keepCampaign && this.ship ? this.ship.legIndex : 0;
    const prevGold = keepCampaign && this.ship ? this.ship.gold : 0;
    const prevUpgrades =
      keepCampaign && this.ship ? { ...this.ship.upgrades } : createEmptyUpgrades();
    const legIndex = Math.max(0, Math.min(ZONE_ORDER.length - 1, prevLeg));
    const zoneId = ZONE_ORDER[legIndex];
    const zone = ZONE_CATALOG[zoneId];

    this.phase = initialPhase;
    this.rngState = Math.floor(Math.random() * 1_000_000) || 42;
    this.events = [];
    this.summary = null;
    this.damageSlots = createInitialDamageSlots();
    this.portholes = createInitialPortholes();
    this.reefs = [];
    this.props = [];
    this.rats = [];
    this.fires = [];
    this.tarPuddles = [];
    this.swordfish = {
      active: false,
      repelled: false,
      stuckTimer: 0,
      side: 1,
      progress: 0,
      x: 18,
      y: 1.5,
      z: -1.8,
    };
    this.boltPop = {
      active: false,
      timer: 0,
      maxTimer: 6.5,
      x: 2.18,
      y: SHIP.deckY + 0.9,
      z: -2.15,
      location: 'pump',
    };
    this.crab = {
      active: false,
      hp: 2,
      maxHp: 2,
      target: 'helm',
      x: 0,
      y: SHIP.poopY + 0.9,
      z: 5.3,
      phase: 0,
    };
    this.whale = {
      active: false,
      side: 1,
      hp: 3,
      maxHp: 3,
      chargeTimer: 7.2,
      dist: 24,
      hitFlash: 0,
      diving: false,
      diveProgress: 0,
    };
    this.fogBank = {
      active: false,
      timer: 0,
      maxTimer: 26,
      intensity: 0,
    };
    this.pirateShip = {
      active: false,
      side: -1,
      hp: 4,
      maxHp: 4,
      fireTimer: 4.6,
      hitFlash: 0,
      sinking: false,
      sinkProgress: 0,
      zOffset: -1.6,
    };
    this.projectiles = [];
    this.nextProjId = 1;
    this.lifebuoy = {
      active: false,
      x: 0,
      y: SHIP.oceanY + 0.08,
      z: SHIP.deckMaxZ + 2.8,
      timer: 0,
    };
    this.rogueWave = {
      active: false,
      progress: 0,
      z: -42,
      height: 5.5,
      hitShip: false,
      warned: false,
    };
    this.tentacle = {
      active: false,
      hp: 3,
      maxHp: 3,
      side: 1,
      x: 2.3,
      y: SHIP.deckY + 0.6,
      z: -2.2,
      phase: 0,
    };
    this.diveGull = {
      active: false,
      scared: false,
      progress: 0,
      x: 0,
      y: 12,
      z: -44,
      startX: 0,
      startY: 12,
      startZ: -44,
      featherBurstTimer: 0,
    };
    this.monkey = {
      enabled: !this.isCoop && this.monkeyEnabledSetting,
      x: 0.45,
      y: SHIP.deckY,
      z: shipId === 'chalupa' ? 1.55 : 2.25,
      yaw: 0,
      order: 'auto',
      carryingPlank: false,
      slipTimer: 0,
      statusText: 'Listo',
      walkPhase: 0,
    };
    this.nextReefId = 1;
    this.nextPropId = 1;
    this.nextRatId = 1;
    this.nextFireId = 1;
    this.crisisTimer = 9.5 / zone.leakFreqMult;
    this.sailEventTimer = 26;
    this.chaosTimer = 22 / zone.chaosFreqMult;
    this.reefSpawnTimer = 18 / zone.reefFreqMult;
    this.lightningTimer = 7;
    this.windShiftTimer = 20;
    this.windTarget = 0.35;
    this.sweetspotCooldown = 0;
    this.wasSubmerged = false;
    this.drownTickAccum = 0;
    this.gracePhaseStage = keepCampaign ? 2 : 0;
    this.hatchStormWarned = false;
    this.lifeboatWarned = false;
    this.monkeyActionTimer = 0;
    this.boilerFireCooldown = 0;
    this.waveTime = 0;
    this.lastWeather = zone.baseWeather;

    const cargoDefs =
      shipId === 'chalupa'
        ? CARGO_DEFS_CHALUPA
        : shipId === 'vapor'
          ? CARGO_DEFS_VAPOR
          : CARGO_DEFS_MERCANTE;
    const maxCargo = cargoDefs.reduce((acc, c) => acc + c.value, 0);
    const maxTar = prevUpgrades.extraTar ? 6 : 3;

    this.ship = {
      shipId,
      zoneId,
      legIndex,
      totalLegs: ZONE_ORDER.length,
      gold: prevGold,
      upgrades: prevUpgrades,
      lifeboatCargoCount: 0,
      lifeboatCargoValue: 0,
      lifeboatConfirmTimer: 0,
      fishingAnimPort: 0,
      fishingAnimStbd: 0,
      cannonCooldownPort: 0,
      cannonCooldownStbd: 0,
      cannonRecoilPort: 0,
      cannonRecoilStbd: 0,
      difficultyMult: 1.0,
      distance: 0,
      totalDistance: zone.distance || TOTAL_DISTANCE,
      speed: BASE_CRUISE_SPEED * SHIP.speedMult,
      lateralOffset: 0,
      helmAngle: 0,
      ropeAutopilotTimer: 0,
      windAngle: 0.35,
      sailAngle: 0.0,
      windEfficiency: 0.72,
      sailIntegrity: 1,
      sailStitchCooldown: 0,
      bulkheadOpen: true,
      bulkheadLowerOpen: true,
      hatchOpen: SHIP.hasHold,
      hoistHeight: 0,
      hoistTarget: 0,
      boilerFuel: 0.72,
      boilerPressure: 0.25,
      cauldronHeat: 1.0,
      pumpJammed: false,
      pumpProgress: 0,
      pumpStress: 0,
      pumpCooldown: 0,
      pumpJamHits: 0,
      bellRingTimer: 0,
      shipRoll: 0,
      shipPitch: 0,
      waterBow: 0,
      waterStern: 0,
      buoyancy: 1,
      weather: zone.baseWeather,
      weatherIntensity: zone.baseWeather === 'storm' ? 0.8 : zone.baseWeather === 'choppy' ? 0.45 : 0.08,
      elapsedTime: 0,
      leaksSealed: 0,
      reefsDodged: 0,
      reefsHit: 0,
      cargoValue: maxCargo,
      cargoMaxValue: maxCargo,
      deckPlankStock: prevUpgrades.reinforcedPlanks ? 10 : 8,
      holdPlankStock: prevUpgrades.reinforcedPlanks ? 8 : 6,
      cameraShake: 0,
      lightningFlash: 0,
      hitFlash: 0,
      splashFlash: 0,
    };

    this.player = {
      x: shipId === 'chalupa' ? -0.75 : -0.9,
      y: SHIP.deckY,
      z: shipId === 'chalupa' ? 2.25 : 3.35,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: -0.18,
      pitch: -0.05,
      onGround: true,
      inWater: false,
      inOcean: false,
      submergedCamera: false,
      oxygen: 100,
      drownTimer: 0,
      onHatchLadder: false,
      onBoardingLadder: null,
      onShroudSide: 0,
      isTrimmingSail: false,
      spyglassZoom: false,
      activeTool: 'hammer',
      tarCharges: maxTar,
      maxTarCharges: maxTar,
      bucketFull: false,
      carrying: null,
      carryingCoal: false,
      headlampOn: prevUpgrades.headlamp,
      isSteering: false,
      speedNorm: 0,
      walkPhase: 0,
      stunTimer: 0,
      ragdollTimer: 0,
      slipCooldown: 0,
      shoveCooldown: 0,
      hornCooldown: 0,
      activeEmote: null,
      emoteTimer: 0,
    };

    this.cargo = cargoDefs.map((d, i) => ({
      id: `cargo_${i}`,
      kind: d.kind,
      name: d.name,
      color: d.color,
      accentColor: d.accentColor,
      maxValue: d.value,
      value: d.value,
      x: d.x,
      y: d.y,
      z: d.z,
      vx: 0,
      vy: 0,
      vz: 0,
      rotY: (i % 2 === 0 ? 1 : -1) * 0.08,
      held: false,
      onDeck: shipId === 'chalupa',
      wet: false,
      wetAlerted: false,
    }));

    this.spawnLoosePlank(shipId === 'chalupa' ? -1.15 : -1.55, SHIP.deckY + 0.12, shipId === 'chalupa' ? -1.85 : -2.55, 0.25);

    if (initialPhase === 'playing') {
      const msg =
        shipId === 'chalupa'
          ? '🚣 ¡Zarpamos en la Chalupa! Vigila los costados y el timón.'
          : shipId === 'vapor'
            ? '🚢 ¡Zarpamos en el Vapor! Mantén la caldera en la sala de máquinas (Piso 0).'
            : '⛵ ¡Zarpamos en El Mercante! Usa la polea de carga y vigila la bodega.';
      this.emit({ type: 'toast', message: msg, severity: 'info' });
    }
  }

  emit(event: SimEvent): void {
    this.events.push(event);
  }

  drainEvents(): SimEvent[] {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  getSnapshot(): SimSnapshot {
    return {
      phase: this.phase,
      ship: this.ship,
      player: this.player,
      damageSlots: this.damageSlots,
      portholes: this.portholes,
      cargo: this.cargo,
      props: this.props,
      reefs: this.reefs,
      diveGull: this.diveGull,
      rogueWave: this.rogueWave,
      rats: this.rats,
      tentacle: this.tentacle,
      fires: this.fires,
      monkey: this.monkey,
      tarPuddles: this.tarPuddles,
      swordfish: this.swordfish,
      boltPop: this.boltPop,
      crab: this.crab,
      whale: this.whale,
      fogBank: this.fogBank,
      pirateShip: this.pirateShip,
      projectiles: this.projectiles,
      lifebuoy: this.lifebuoy,
      summary: this.summary,
    };
  }

  private getCrewDifficulty() {
    const n = Math.max(1, Math.min(4, this.playerCount));
    const idx = n - 1;
    return {
      leakRateMult: [1.0, 1.55, 2.05, 2.55][idx],
      maxLeaksBonus: [0, 2, 3, 4][idx],
      doubleRotChance: [0, 0.35, 0.55, 0.72][idx],
      rottenBurstTime: [36, 29, 24, 20][idx],
      waterInflowMult: [1.0, 1.18, 1.32, 1.45][idx],
      chaosRateMult: [1.0, 1.45, 1.85, 2.25][idx],
      reefRateMult: [1.0, 1.28, 1.48, 1.65][idx],
    };
  }

  spawnLoosePlank(x: number, y: number, z: number, rotY = 0, vx = 0, vy = 0, vz = 0): LooseProp {
    const p: LooseProp = {
      id: `prop_${this.nextPropId++}`,
      kind: 'plank',
      x,
      y,
      z,
      vx,
      vy,
      vz,
      rotY,
      rotZ: 0,
      inWater: false,
    };
    this.props.push(p);
    if (this.props.length > 14) {
      this.props.shift();
    }
    return p;
  }

  setTool(tool: ToolId): void {
    if (this.player.activeTool === tool) return;
    this.player.activeTool = tool;
  }

  update(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    this.waveTime += dt;

    if (this.phase === 'title') {
      this.ship.shipRoll = Math.sin(this.waveTime * 1.1) * 0.045;
      this.ship.shipPitch = Math.sin(this.waveTime * 0.8 + 1.0) * 0.028;
      this.ship.windAngle = Math.sin(this.waveTime * 0.25) * 0.55;
      this.ship.sailAngle = this.ship.windAngle * 0.7;
      this.ship.windEfficiency = 0.88;
      this.ship.distance = (this.waveTime * 6) % 240;
      this.ship.weather = 'sunny';
      this.ship.weatherIntensity = 0.08;
      return;
    }

    if (this.phase !== 'playing') {
      this.ship.cameraShake = Math.max(0, this.ship.cameraShake - dt * 2.5);
      this.ship.lightningFlash = Math.max(0, this.ship.lightningFlash - dt * 3);
      this.ship.hitFlash = Math.max(0, this.ship.hitFlash - dt * 2.5);
      this.ship.splashFlash = Math.max(0, this.ship.splashFlash - dt * 2.5);
      return;
    }

    const s = this.ship;
    const p = this.player;
    s.elapsedTime += dt;
    s.cameraShake = Math.max(0, s.cameraShake - dt * 3.0);
    s.lightningFlash = Math.max(0, s.lightningFlash - dt * 3.5);
    s.hitFlash = Math.max(0, s.hitFlash - dt * 2.2);
    s.splashFlash = Math.max(0, s.splashFlash - dt * 2.0);
    s.pumpCooldown = Math.max(0, s.pumpCooldown - dt);
    s.sailStitchCooldown = Math.max(0, s.sailStitchCooldown - dt);
    s.bellRingTimer = Math.max(0, s.bellRingTimer - dt * 1.4);
    s.lifeboatConfirmTimer = Math.max(0, s.lifeboatConfirmTimer - dt);
    s.fishingAnimPort = Math.max(0, s.fishingAnimPort - dt);
    s.fishingAnimStbd = Math.max(0, s.fishingAnimStbd - dt);
    s.cannonCooldownPort = Math.max(0, s.cannonCooldownPort - dt);
    s.cannonCooldownStbd = Math.max(0, s.cannonCooldownStbd - dt);
    s.cannonRecoilPort = Math.max(0, s.cannonRecoilPort - dt * 4.5);
    s.cannonRecoilStbd = Math.max(0, s.cannonRecoilStbd - dt * 4.5);
    s.difficultyMult = this.getCrewDifficulty().leakRateMult;
    this.sweetspotCooldown = Math.max(0, this.sweetspotCooldown - dt);
    if (this.lifebuoy.active) {
      this.lifebuoy.timer -= dt;
      this.lifebuoy.y = SHIP.oceanY + 0.08 + Math.sin(this.waveTime * 3.0) * 0.06;
      if (this.lifebuoy.timer <= 0) {
        this.lifebuoy.active = false;
      }
    }
    p.stunTimer = Math.max(0, p.stunTimer - dt);
    p.ragdollTimer = Math.max(0, p.ragdollTimer - dt);
    p.slipCooldown = Math.max(0, p.slipCooldown - dt);
    p.shoveCooldown = Math.max(0, p.shoveCooldown - dt);
    p.hornCooldown = Math.max(0, p.hornCooldown - dt);
    if (p.emoteTimer > 0) {
      p.emoteTimer = Math.max(0, p.emoteTimer - dt);
      if (p.emoteTimer <= 0) p.activeEmote = null;
    }

    // Update spilled tar puddles & slapstick slipping!
    this.updateTarPuddles(dt);

    // Update Dive-bombing Seagull targeting the sail!
    const g = this.diveGull;
    g.featherBurstTimer = Math.max(0, g.featherBurstTimer - dt);
    if (g.active) {
      g.progress += dt / (g.scared ? 1.8 : 4.6);
      const t = Math.min(1, g.progress);
      if (g.scared) {
        g.x += (g.startX >= 0 ? 1 : -1) * 14 * dt;
        g.y += 10 * dt;
        g.z -= 12 * dt;
        if (g.progress >= 1) g.active = false;
      } else {
        // Swoop cleanly into center of sail (0, 6.85, -0.82)
        g.x = g.startX + (0 - g.startX) * t;
        g.y = g.startY + (6.85 - g.startY) * t + Math.sin(t * Math.PI) * 1.8;
        g.z = g.startZ + (-0.82 - g.startZ) * t;
        if (g.progress >= 1) {
          g.active = false;
          g.featherBurstTimer = 3.2;
          s.sailIntegrity = Math.max(0.3, s.sailIntegrity - 0.35);
          s.cameraShake = Math.max(s.cameraShake, 0.25);
          this.emit({ type: 'sail_tear' });
          this.emit({ type: 'gull_squawk' });
          this.emit({
            type: 'toast',
            message: '💥 ¡Una gaviota atravesó la vela! Repárala en la cofa o el mástil.',
            severity: 'warn',
          });
        }
      }
    }

    // 1. Weather progression (respects active zone!)
    const zone = ZONE_CATALOG[s.zoneId] || ZONE_CATALOG.costa;
    const progress = s.distance / s.totalDistance;
    if (s.zoneId === 'tormenta' || s.zoneId === 'abisal') {
      s.weather = 'storm';
      s.weatherIntensity = (s.zoneId === 'abisal' ? 0.85 : 0.72) + progress * 0.25;
    } else if (s.zoneId === 'arrecifes') {
      s.weather = progress < 0.72 ? 'choppy' : 'storm';
      s.weatherIntensity = 0.38 + progress * 0.42;
    } else if (progress < 0.35) {
      s.weather = 'sunny';
      s.weatherIntensity = 0.08 + (progress / 0.35) * 0.25;
    } else if (progress < 0.75) {
      s.weather = 'choppy';
      s.weatherIntensity = 0.33 + ((progress - 0.35) / 0.4) * 0.37;
    } else {
      s.weather = 'storm';
      s.weatherIntensity = 0.7 + ((progress - 0.75) / 0.25) * 0.3;
    }
    void zone;

    if (s.weather !== this.lastWeather) {
      this.lastWeather = s.weather;
      this.emit({
        type: 'weather_change',
        message:
          s.weather === 'choppy'
            ? '⛅ ¡Se pica el mar! Vigila los ojos de buey.'
            : '⛈️ ¡TORMENTA! ¡Cierra la trampilla de proa y aguanta hasta el Faro!',
        severity: s.weather === 'storm' ? 'danger' : 'warn',
      });
    }

    if (s.weather === 'storm') {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningTimer = 7 + this.rand() * 10;
        s.lightningFlash = 1.0;
        s.cameraShake = Math.max(s.cameraShake, 0.22);
        this.emit({ type: 'thunder', intensity: 0.7 + this.rand() * 0.3 });
        // Lightning can spark a deck fire during storm!
        if (this.fires.length < 2 && this.rand() < 0.38) {
          this.spawnFire('deck');
        }
      }
      if (SHIP.hasHold && s.hatchOpen) {
        s.waterBow = Math.min(1, s.waterBow + 0.0085 * dt);
        if (!this.hatchStormWarned) {
          this.hatchStormWarned = true;
          this.emit({
            type: 'toast',
            message: '🌧️ ¡Entra agua por la trampilla abierta! Ciérrala con [E].',
            severity: 'warn',
          });
        }
      }
    }

    // 2. Dynamic wind shifts & sail efficiency (sail ships only; Vapor runs purely on steam boiler!)
    if (SHIP.hasSail) {
      this.windShiftTimer -= dt;
      if (this.windShiftTimer <= 0) {
        this.windTarget = (this.rand() * 2 - 1) * 0.92;
        this.windShiftTimer = 22 + this.rand() * 12;
        this.emit({
          type: 'toast',
          message: `💨 ¡Cambió el viento! Ajusta la vela en el mástil.`,
          severity: 'info',
        });
      }
      s.windAngle += (this.windTarget - s.windAngle) * Math.min(1, dt * 0.45);
      const windDiff = Math.abs(s.sailAngle - s.windAngle);
      const prevEff = s.windEfficiency;
      s.windEfficiency = Math.max(0, Math.min(1, 1 - windDiff / 1.25));
      if (p.isTrimmingSail && s.windEfficiency > 0.88 && prevEff <= 0.88 && this.sweetspotCooldown <= 0) {
        this.sweetspotCooldown = 5.0;
        this.emit({
          type: 'wind_sweetspot',
          message: '🌬️ ¡Vela a favor del viento! Máxima velocidad.',
          severity: 'good',
        });
      }
    } else {
      s.windEfficiency = 1.0;
      s.sailIntegrity = 1.0;
    }

    // 3. Oxygen & drowning when submerged inside a flooded compartment!
    if (p.submergedCamera) {
      p.oxygen = Math.max(0, p.oxygen - 10.5 * dt);
      if (p.oxygen <= 0) {
        p.drownTimer = Math.min(1, p.drownTimer + dt / 4.2);
        this.drownTickAccum += dt;
        if (this.drownTickAccum >= 0.95) {
          this.drownTickAccum = 0;
          this.emit({ type: 'drown_tick' });
        }
        if (p.drownTimer >= 1) {
          if (this.isCoop) {
            // In co-op, coughing back onto deck keeps the fun rolling for the whole crew!
            p.x = -0.85;
            p.y = SHIP.deckY + 0.05;
            p.z = 2.6;
            p.vx = 0;
            p.vy = 0;
            p.vz = 0;
            p.oxygen = 50;
            p.drownTimer = 0;
            p.carrying = null;
            this.emit({
              type: 'breath_gasp',
              message: '🫧 ¡Casi te ahogas! Te sacaron a rastras a cubierta.',
              severity: 'warn',
            });
          } else {
            this.finishRun(false, 'drowned');
            return;
          }
        }
      }
      this.wasSubmerged = true;
    } else {
      if (this.wasSubmerged && p.oxygen < 75) {
        this.emit({ type: 'breath_gasp' });
      }
      this.wasSubmerged = false;
      this.drownTickAccum = 0;
      const oxyRecover = this.ship.upgrades.coffeeBuff ? 76 : 38;
      p.oxygen = Math.min(100, p.oxygen + oxyRecover * dt);
      p.drownTimer = Math.max(0, p.drownTimer - dt * 1.5);
    }

    // Cauldron cools gradually
    const coolRate = s.weather === 'storm' ? 0.022 : s.weather === 'choppy' ? 0.015 : 0.011;
    s.cauldronHeat = Math.max(0, s.cauldronHeat - coolRate * dt);

    // 4. Steering & Autopilot rope
    if (s.ropeAutopilotTimer > 0) {
      s.ropeAutopilotTimer = Math.max(0, s.ropeAutopilotTimer - dt);
      s.helmAngle *= Math.pow(0.08, dt);
    } else if (!p.isSteering) {
      const driftWave = Math.sin(this.waveTime * 0.55) * (0.28 + s.weatherIntensity * 0.55);
      s.helmAngle += (driftWave * 0.28 - s.helmAngle * 0.85) * dt;
    }

    const turnRate = 11.2 * SHIP.turnMult;
    s.lateralOffset += s.helmAngle * turnRate * dt;
    s.lateralOffset = Math.max(-MAX_LATERAL, Math.min(MAX_LATERAL, s.lateralOffset));
    if (Math.abs(s.lateralOffset) >= MAX_LATERAL - 0.01 && Math.sign(s.helmAngle) === Math.sign(s.lateralOffset)) {
      s.helmAngle *= 0.5;
    }

    // 4b. Cargo Hoist pulley animation (Mercante)
    if (SHIP.hasHoist && Math.abs(s.hoistTarget - s.hoistHeight) > 0.005) {
      const prevH = s.hoistHeight;
      const step = Math.sign(s.hoistTarget - s.hoistHeight) * dt * 0.65;
      s.hoistHeight = Math.max(0, Math.min(1, s.hoistHeight + step));
      const dY = (s.hoistHeight - prevH) * (SHIP.deckY - SHIP.holdFloorY);
      const liftBasketY = SHIP.holdFloorY + prevH * (SHIP.deckY - SHIP.holdFloorY);
      for (const c of this.cargo) {
        if (!c.held && Math.hypot(c.x, c.z + 3.22) < 0.72 && Math.abs(c.y - liftBasketY) < 0.9) {
          c.y += dY;
          c.vy = 0;
        }
      }
      for (const pr of this.props) {
        if (Math.hypot(pr.x, pr.z + 3.22) < 0.72 && Math.abs(pr.y - liftBasketY) < 0.9) {
          pr.y += dY;
          pr.vy = 0;
        }
      }
    }

    // 4c. Coal Boiler & Steam Pressure (Vapor)
    this.boilerFireCooldown = Math.max(0, this.boilerFireCooldown - dt);
    if (SHIP.hasBoiler) {
      const floodedBoiler = getWaterSurfaceY('hold_bow', s) > SHIP.engineFloorY + 1.1;
      if (floodedBoiler) {
        s.boilerFuel = Math.max(0, s.boilerFuel - dt * 0.08);
        s.boilerPressure = Math.max(0, s.boilerPressure - dt * 0.14);
        // Floodwater puts out boiler fires!
        this.fires = this.fires.filter((f) => f.location !== 'boiler');
      } else {
        s.boilerFuel = Math.max(0, s.boilerFuel - dt * 0.011);
        if (s.boilerFuel > 0.12) {
          s.boilerPressure = Math.min(1, s.boilerPressure + dt * (0.014 + s.boilerFuel * 0.012));
        } else {
          s.boilerPressure = Math.max(0, s.boilerPressure - dt * 0.06);
        }
        if (s.boilerPressure >= 0.99 && this.boilerFireCooldown <= 0) {
          this.boilerFireCooldown = 22;
          s.boilerPressure = 0.72;
          this.spawnFire('boiler');
        }
      }
    }

    // 5. Ship speed (wind/sail on sail ships, steam boiler on Vapor!)
    const avgWater = (s.waterBow + s.waterStern) * 0.5;
    const sailFactor = SHIP.hasSail ? 0.42 + 0.58 * s.sailIntegrity : 1.0;
    const windFactor = SHIP.hasSail ? 0.48 + 0.74 * s.windEfficiency : 1.0;
    const weightFactor = 1.0 - avgWater * 0.48;
    const weatherPush = s.weather === 'storm' ? 1.15 : s.weather === 'choppy' ? 1.05 : 1.0;
    const boilerBoost = SHIP.hasBoiler ? (s.boilerFuel > 0.12 ? 1.15 + s.boilerFuel * 0.25 : 0.62) : 1.0;
    const tentacleDrag = this.tentacle.active ? 0.76 : 1.0;
    s.speed = BASE_CRUISE_SPEED * SHIP.speedMult * sailFactor * windFactor * weightFactor * weatherPush * boilerBoost * tentacleDrag;
    s.distance = Math.min(s.totalDistance, s.distance + s.speed * dt);

    // 6. Crisis director & Random Chaos Events
    this.updateCrisisDirector(dt, progress);
    this.updateChaosEvents(dt, progress);

    // 7. Hull plank damage & porthole inflow
    let inflowBow = 0;
    let inflowStern = 0;
    for (const slot of this.damageSlots) {
      if (slot.state === 'intact') continue;
      slot.stateTime += dt;
      let rate = 0;
      if (slot.state === 'crack') rate = 0.011;
      else if (slot.state === 'rotten') rate = 0.0085 + Math.min(0.012, slot.stateTime * 0.0005);
      else if (slot.state === 'hole') rate = 0.036;
      else if (slot.state === 'plank_placed') rate = 0.011 * (1 - slot.nails * 0.2);

      const diff = this.getCrewDifficulty();
      rate *=
        (0.9 + s.weatherIntensity * 0.35) *
        (s.upgrades.reinforcedPlanks ? 0.8 : 1.0) *
        diff.waterInflowMult;
      if (slot.compartment === 'hold_bow') inflowBow += rate;
      else inflowStern += rate;

      if (slot.state === 'rotten' && slot.stateTime > diff.rottenBurstTime) {
        slot.state = 'hole';
        slot.stateTime = 0;
        s.cameraShake = Math.max(s.cameraShake, 0.35);
        this.emit({
          type: 'crowbar_rip',
          position: { x: slot.x, y: slot.y, z: slot.z },
        });
        this.emit({
          type: 'toast',
          message: `¡Un tablón podrido saltó en ${slot.compartment === 'hold_bow' ? 'PROA' : 'POPA'}!`,
          severity: 'danger',
        });
      }
    }

    for (const ph of this.portholes) {
      if (ph.shutterClosed) {
        ph.shutterTimer = Math.max(0, ph.shutterTimer - dt);
        if (ph.shutterTimer <= 0 && (ph.state === 'cracked' || ph.state === 'shattered')) {
          ph.shutterClosed = false;
          this.emit({
            type: 'shutter_toggle',
            message: `¡Una ola abrió la contraventana en ${ph.compartment === 'hold_bow' ? 'PROA' : 'POPA'}!`,
            severity: 'warn',
          });
        }
        continue;
      }

      if (ph.state === 'intact') continue;
      ph.stateTime += dt;
      const rollFactor = 1.0 + Math.max(0, s.shipRoll * ph.side * 5.0);
      let pRate = 0;
      if (ph.state === 'cracked') {
        pRate = 0.009 * rollFactor;
        const shatterTime = s.weather === 'storm' ? 22 : 30;
        if (ph.stateTime > shatterTime) {
          ph.state = 'shattered';
          ph.stateTime = 0;
          s.cameraShake = Math.max(s.cameraShake, 0.28);
          this.emit({
            type: 'glass_shatter',
            position: { x: ph.x, y: ph.y, z: ph.z },
            message: `🪟 ¡Estalló el ojo de buey en ${ph.compartment === 'hold_bow' ? 'PROA' : 'POPA'}!`,
            severity: 'danger',
          });
        }
      } else if (ph.state === 'shattered') {
        pRate = 0.028 * rollFactor * (0.9 + s.weatherIntensity * 0.45);
      } else if (ph.state === 'plank_placed') {
        pRate = 0.008 * (1 - ph.nails * 0.25);
      }

      if (ph.compartment === 'hold_bow') inflowBow += pRate;
      else inflowStern += pRate;
    }

    s.waterBow = Math.min(1, s.waterBow + inflowBow * dt);
    s.waterStern = Math.min(1, s.waterStern + inflowStern * dt);

    if (s.bulkheadOpen) {
      const diff = s.waterBow - s.waterStern;
      const flow = diff * Math.min(1, dt * 0.62);
      s.waterBow -= flow;
      s.waterStern += flow;
    } else if (SHIP.hasLowerDeck && s.bulkheadLowerOpen) {
      const diff = s.waterBow - s.waterStern;
      const flow = diff * Math.min(1, dt * 0.45);
      s.waterBow -= flow;
      s.waterStern += flow;
    }

    s.buoyancy = Math.max(0, 1 - (s.waterBow + s.waterStern) * 0.5);

    // 8. Ship roll & pitch
    let waterBias = 0;
    for (const slot of this.damageSlots) {
      if (slot.state === 'hole') waterBias += slot.side * 0.018;
      else if (slot.state === 'crack') waterBias += slot.side * 0.006;
    }
    let cargoBias = 0;
    for (const c of this.cargo) {
      if (!c.held) cargoBias += (c.x / 3.0) * 0.015;
    }
    const waveAmp = 0.032 + s.weatherIntensity * 0.088;
    const targetRoll =
      Math.sin(this.waveTime * (1.2 + s.weatherIntensity * 0.6)) * waveAmp +
      Math.cos(this.waveTime * 0.72) * waveAmp * 0.4 +
      s.helmAngle * 0.085 +
      waterBias +
      cargoBias;
    const waterPitchBias = (s.waterBow - s.waterStern) * 0.095;
    const targetPitch =
      Math.sin(this.waveTime * (0.95 + s.weatherIntensity * 0.45) + 1.1) * (waveAmp * 0.62) +
      waterPitchBias;

    s.shipRoll += (targetRoll - s.shipRoll) * Math.min(1, dt * 4.5);
    s.shipPitch += (targetPitch - s.shipPitch) * Math.min(1, dt * 4.5);

    this.updateReefs(dt, progress);
    this.updateCargo(dt);
    this.updateProps(dt);
    this.updateMonkey(dt);

    const regenRate = (s.upgrades.reinforcedPlanks ? 0.35 : 0.16) * (1 + Math.max(0, this.playerCount - 1) * 0.25);
    const regenCap = s.upgrades.reinforcedPlanks ? 4 : 3;
    if (s.deckPlankStock < regenCap) s.deckPlankStock += dt * regenRate;
    if (s.holdPlankStock < regenCap) s.holdPlankStock += dt * regenRate;

    if (!this.lifeboatWarned && s.buoyancy < 0.35) {
      this.lifeboatWarned = true;
      this.emit({
        type: 'toast',
        message: '🛟 ¡Casco crítico! Puedes salvar carga o evacuar en el bote salvavidas (babor-popa).',
        severity: 'danger',
      });
    }

    s.pumpProgress = Math.max(0, s.pumpProgress - dt * 2.5);

    if (s.waterBow >= 0.995 && s.waterStern >= 0.995) {
      this.finishRun(false, 'sunk');
    } else if (s.distance >= s.totalDistance) {
      this.arriveAtPortOrWin();
    }
  }

  private arriveAtPortOrWin(): void {
    const s = this.ship;
    const zone = ZONE_CATALOG[s.zoneId] || ZONE_CATALOG.costa;
    const shipDef = getActiveShipDef();
    const earned = Math.round(
      (s.cargoValue + s.lifeboatCargoValue + zone.rewardGold + s.leaksSealed * 20 + s.reefsDodged * 25) *
        shipDef.rewardMult,
    );
    s.gold += Math.max(0, earned);

    if (s.legIndex < ZONE_ORDER.length - 1) {
      this.phase = 'port';
      s.upgrades.coffeeBuff = false; // consumed at end of leg
      this.player.isSteering = false;
      this.player.isTrimmingSail = false;
      this.player.spyglassZoom = false;
      this.player.onShroudSide = 0;
      this.player.onBoardingLadder = null;
      this.player.onHatchLadder = false;
      this.emit({
        type: 'port_arrive',
        message: `⚓ ¡Llegaste a puerto tras ${zone.name}! +$${earned} oro.`,
        severity: 'good',
      });
    } else {
      this.finishRun(true, 'won');
    }
  }

  buyUpgrade(id: UpgradeId): boolean {
    if (this.phase !== 'port') return false;
    const item = SHOP_CATALOG.find((x) => x.id === id);
    if (!item) return false;
    const s = this.ship;
    if (s.upgrades[id]) {
      this.emit({ type: 'cant_act', message: 'Ya tienes esta mejora.' });
      return false;
    }
    if (s.gold < item.cost) {
      this.emit({ type: 'cant_act', message: `Necesitas $${item.cost} de oro.` });
      return false;
    }
    s.gold -= item.cost;
    s.upgrades[id] = true;
    if (id === 'extraTar') {
      this.player.maxTarCharges = 6;
      this.player.tarCharges = 6;
    } else if (id === 'headlamp') {
      this.player.headlampOn = true;
    }
    this.emit({
      type: 'shop_buy',
      message: `${item.icon} ¡Compraste ${item.name}!`,
      severity: 'good',
    });
    return true;
  }

  launchNextLeg(): void {
    if (this.phase !== 'port') return;
    if (this.ship.legIndex < ZONE_ORDER.length - 1) {
      this.ship.legIndex += 1;
    }
    this.reset('playing', this.ship.shipId, true);
    const zone = ZONE_CATALOG[this.ship.zoneId];
    this.emit({
      type: 'toast',
      message: `${zone.icon} Tramo ${this.ship.legIndex + 1}/${this.ship.totalLegs}: ${zone.name}`,
      severity: zone.id === 'abisal' || zone.id === 'tormenta' ? 'warn' : 'info',
    });
  }

  pingMonkey(requested?: MonkeyOrder): void {
    const m = this.monkey;
    if (!m.enabled) return;
    const cycle: MonkeyOrder[] = ['bring_plank', 'bail_water', 'watch_helm', 'auto'];
    if (requested) {
      m.order = requested;
    } else {
      const idx = cycle.indexOf(m.order);
      m.order = cycle[(idx + 1) % cycle.length];
    }
    const labels: Record<MonkeyOrder, string> = {
      auto: '🤖 Auto',
      bring_plank: '🪵 Traer tablas',
      bail_water: '🪣 Bombear agua',
      watch_helm: '🧭 Vigilar timón',
    };
    m.statusText = labels[m.order];
    this.emit({
      type: 'monkey_ping',
      message: `🐒 ¡Coco! Orden: ${labels[m.order]}`,
      severity: 'info',
    });
  }

  private updateMonkey(dt: number): void {
    const m = this.monkey;
    m.enabled = !this.isCoop && this.monkeyEnabledSetting;
    if (!m.enabled) return;

    const s = this.ship;
    m.y = SHIP.deckY;

    if (m.slipTimer > 0) {
      m.slipTimer = Math.max(0, m.slipTimer - dt);
      m.statusText = '💫 ¡Se resbaló!';
      return;
    }

    this.monkeyActionTimer = Math.max(0, this.monkeyActionTimer - dt);

    // Choose effective task in 'auto' mode
    let task: Exclude<MonkeyOrder, 'auto'> = m.order === 'auto' ? 'bring_plank' : m.order;
    if (m.order === 'auto') {
      const threatReef = this.reefs.find((r) => !r.hit && r.z > -62 && r.z < -8 && Math.abs(r.x - s.lateralOffset) < r.radius + 3.2);
      if (threatReef) task = 'watch_helm';
      else if (s.waterBow > 0.22 || s.waterStern > 0.22 || s.pumpJammed) task = 'bail_water';
      else if (this.damageSlots.some((d) => d.state === 'hole')) task = 'bring_plank';
      else task = 'watch_helm';
    }

    let tx = 0;
    let tz = 1.6;
    const helm = getStation('helm');
    const pump = getStation('bilge_pump');
    const rack = getStation('plank_rack_deck');

    if (task === 'watch_helm' && helm) {
      tx = helm.x + 0.35;
      tz = helm.z - 0.55;
      m.statusText = '🧭 Vigilando timón';
    } else if (task === 'bail_water' && pump) {
      tx = pump.x - 0.55;
      tz = pump.z;
      m.statusText = s.pumpJammed ? '🔧 Desatascando' : '🪣 Achicando';
    } else if (rack) {
      if (!m.carryingPlank) {
        tx = rack.x + 0.55;
        tz = rack.z;
        m.statusText = '🪵 Buscando tabla';
      } else {
        tx = this.player.x * 0.45;
        tz = SHIP.hasHold ? -2.25 : 0.6;
        m.statusText = '🪵 Llevando tabla';
      }
    }

    const dx = tx - m.x;
    const dz = tz - m.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.32) {
      const spd = 2.95;
      m.x += (dx / dist) * spd * dt;
      m.z += (dz / dist) * spd * dt;
      m.yaw = Math.atan2(-dx, -dz);
      m.walkPhase += dt * 11;
    } else if (this.monkeyActionTimer <= 0) {
      if (task === 'watch_helm') {
        const threat = this.reefs.find((r) => !r.hit && r.z > -62 && r.z < -8 && Math.abs(r.x - s.lateralOffset) < r.radius + 3.6);
        if (threat && !this.player.isSteering) {
          const push = threat.x >= s.lateralOffset ? -1 : 1;
          s.helmAngle = Math.max(-1, Math.min(1, s.helmAngle + push * dt * 1.4));
        }
      } else if (task === 'bail_water') {
        this.monkeyActionTimer = 2.4;
        if (s.pumpJammed) {
          s.pumpJammed = false;
          s.pumpStress = 0;
          s.pumpJamHits = 0;
          this.emit({ type: 'pump_unjam', message: '🐒 ¡Coco desatascó la bomba!', severity: 'good' });
        } else if (s.waterStern > 0.02 || s.waterBow > 0.02) {
          s.waterStern = Math.max(0, s.waterStern - 0.05);
          if (s.bulkheadOpen) s.waterBow = Math.max(0, s.waterBow - 0.025);
          s.pumpProgress = 1.0;
          this.emit({ type: 'pump_stroke' });
        }
      } else if (task === 'bring_plank') {
        if (!m.carryingPlank && s.deckPlankStock >= 1) {
          s.deckPlankStock -= 1;
          m.carryingPlank = true;
          this.monkeyActionTimer = 0.6;
        } else if (m.carryingPlank) {
          m.carryingPlank = false;
          this.monkeyActionTimer = 3.2;
          if (this.rand() < 0.16) {
            m.slipTimer = 2.4;
            this.spawnLoosePlank(m.x, m.y + 0.25, m.z, m.yaw, (this.rand() - 0.5) * 3.5, 2.2, (this.rand() - 0.5) * 3.5);
            this.emit({
              type: 'monkey_slip',
              message: '🐒 ¡Coco tropezó con una tabla!',
              severity: 'warn',
            });
          } else {
            this.spawnLoosePlank(m.x, m.y + 0.2, m.z, m.yaw);
          }
        }
      }
    }

    // Clamp monkey cleanly to main deck bounds
    m.x = Math.max(SHIP.deckMinX + 0.55, Math.min(SHIP.deckMaxX - 0.55, m.x));
    m.z = Math.max(SHIP.deckMinZ + 0.75, Math.min(SHIP.deckMaxZ - 0.75, m.z));
  }

  private updateCrisisDirector(dt: number, progress: number): void {
    const activePlanks = this.damageSlots.filter((d) => d.state !== 'intact').length;
    const activePortholes = this.portholes.filter((p) => p.state !== 'intact' && !p.shutterClosed).length;
    const totalActive = activePlanks + activePortholes;
    const diff = this.getCrewDifficulty();
    const maxConcurrent =
      (progress < 0.35 ? 2 : progress < 0.75 ? 3 : 4) + diff.maxLeaksBonus;

    this.crisisTimer -= dt;
    if (this.crisisTimer <= 0) {
      if (totalActive < maxConcurrent) {
        if (this.gracePhaseStage === 0) {
          this.spawnDamage('crack', 'hold_bow');
          this.gracePhaseStage = 1;
          this.emit({
            type: 'toast',
            message: '💧 ¡Primera grieta en PROA! Usa Brea [3] (recarga en caldero).',
            severity: 'warn',
          });
        } else if (this.gracePhaseStage === 1) {
          this.spawnDamage('rotten', 'hold_stern');
          this.gracePhaseStage = 2;
          this.emit({
            type: 'toast',
            message: '🪵 ¡Tablón podrido en POPA! Palanca [2] → Tabla → Martillo [1].',
            severity: 'warn',
          });
        } else {
          const crackPortholeChance = progress < 0.3 ? 0.25 : 0.38;
          const intactPorts = this.portholes.filter((p) => p.state === 'intact');
          if (intactPorts.length > 0 && this.rand() < crackPortholeChance) {
            const ph = intactPorts[Math.floor(this.rand() * intactPorts.length)];
            ph.state = 'cracked';
            ph.nails = 0;
            ph.stateTime = 0;
            ph.shutterClosed = false;
            this.emit({
              type: 'glass_crack',
              position: { x: ph.x, y: ph.y, z: ph.z },
              message: `🪟 ¡Ojo de buey agrietado en ${ph.compartment === 'hold_bow' ? 'PROA' : 'POPA'}! Brea [3] o contraventana [E].`,
              severity: 'warn',
            });
          } else {
            const r = this.rand();
            const kind =
              progress > 0.75
                ? r < 0.42
                  ? 'crack'
                  : r < 0.82
                    ? 'rotten'
                    : 'hole'
                : r < 0.55
                  ? 'crack'
                  : 'rotten';
            const comp = this.rand() < 0.5 ? 'hold_bow' : 'hold_stern';
            const slot = this.spawnDamage(kind, comp);
            if (slot) {
              const label =
                kind === 'crack' ? 'Grieta' : kind === 'rotten' ? 'Tablón podrido' : '¡Vía de agua!';
              this.emit({
                type: 'toast',
                message: `${label} en ${slot.compartment === 'hold_bow' ? 'PROA' : 'POPA'} (${slot.side < 0 ? 'Babor' : 'Estribor'}).`,
                severity: kind === 'hole' ? 'danger' : 'warn',
              });
              // Co-op pressure: extra simultaneous rot plank so more players = real chaos!
              if (kind === 'rotten' && this.rand() < diff.doubleRotChance) {
                const second = this.spawnDamage('rotten', slot.compartment === 'hold_bow' ? 'hold_stern' : 'hold_bow');
                if (second) {
                  this.emit({
                    type: 'toast',
                    message: `🪵 ¡Otro tablón se pudrió en ${second.compartment === 'hold_bow' ? 'PROA' : 'POPA'}!`,
                    severity: 'warn',
                  });
                }
              }
            }
          }
        }
      }
      const baseInterval = progress < 0.35 ? 21 : progress < 0.75 ? 16 : 12.5;
      const zone = ZONE_CATALOG[this.ship.zoneId] || ZONE_CATALOG.costa;
      const plankSlow = this.ship.upgrades.reinforcedPlanks ? 1.22 : 1.0;
      this.crisisTimer = ((baseInterval + this.rand() * 5.5) * plankSlow) / (zone.leakFreqMult * diff.leakRateMult);
    }

    // Spawn kamikaze seagull heading straight for the sail (sail ships only!)
    if (SHIP.hasSail && progress > 0.12 && this.ship.sailIntegrity > 0.5 && !this.diveGull.active) {
      this.sailEventTimer -= dt;
      if (this.sailEventTimer <= 0) {
        const startX = (this.rand() < 0.5 ? -1 : 1) * (12 + this.rand() * 8);
        this.diveGull = {
          active: true,
          scared: false,
          progress: 0,
          x: startX,
          y: 13.5,
          z: -42,
          startX,
          startY: 13.5,
          startZ: -42,
          featherBurstTimer: this.diveGull.featherBurstTimer,
        };
        this.sailEventTimer = 28 + this.rand() * 14;
        this.emit({ type: 'gull_squawk' });
        this.emit({
          type: 'toast',
          message: '🐦 ¡Gaviota hacia la vela! Toca la campana del mástil [E] para espantarla.',
          severity: 'warn',
        });
      }
    }
  }

  private spawnDamage(
    state: 'crack' | 'rotten' | 'hole',
    preferredComp?: 'hold_bow' | 'hold_stern',
  ): DamageSlot | null {
    const intact = this.damageSlots.filter(
      (d) => d.state === 'intact' && (!preferredComp || d.compartment === preferredComp),
    );
    const pool = intact.length > 0 ? intact : this.damageSlots.filter((d) => d.state === 'intact');
    if (pool.length === 0) return null;
    const slot = pool[Math.floor(this.rand() * pool.length)];
    slot.state = state;
    slot.nails = 0;
    slot.stateTime = 0;
    this.emit({
      type: 'leak_spawn',
      position: { x: slot.x, y: slot.y, z: slot.z },
    });
    return slot;
  }

  private updateChaosEvents(dt: number, progress: number): void {
    const s = this.ship;
    const p = this.player;

    // Schedule random chaos events (scaled aggressively with crew size!)
    if (progress > 0.06 && progress < 0.94) {
      this.chaosTimer -= dt;
      if (this.chaosTimer <= 0) {
        const diff = this.getCrewDifficulty();
        const zone = ZONE_CATALOG[this.ship.zoneId] || ZONE_CATALOG.costa;
        this.chaosTimer = Math.max(9.5, (24 + this.rand() * 12) / (zone.chaosFreqMult * diff.chaosRateMult));
        this.triggerRandomChaosEvent();
        // With 3+ players, occasionally chain a second simultaneous sabotage!
        if (this.playerCount >= 3 && this.rand() < 0.38) {
          this.triggerRandomChaosEvent();
        }
      }
    }

    // 5. Swordfish ramming side hull
    const sw = this.swordfish;
    if (sw.active) {
      if (sw.repelled) {
        sw.progress += dt / 1.5;
        sw.x += sw.side * 16 * dt;
        sw.y -= 2.2 * dt;
        if (sw.progress >= 1) sw.active = false;
      } else if (sw.stuckTimer > 0) {
        sw.stuckTimer -= dt;
        if (sw.stuckTimer <= 0) sw.active = false;
      } else {
        sw.progress += dt / 4.4;
        const t = Math.min(1, sw.progress);
        sw.x = sw.side * (19 - t * (19 - (SHIP.deckMaxX - 0.1)));
        sw.y = 1.65 + Math.sin(t * Math.PI) * 1.45;
        if (sw.progress >= 1) {
          sw.stuckTimer = 3.6;
          this.ship.cameraShake = Math.max(this.ship.cameraShake, 0.55);
          this.ship.hitFlash = 0.65;
          const candidates = this.damageSlots.filter((d) => d.side === sw.side && d.state !== 'hole');
          const slot = candidates[Math.floor(this.rand() * candidates.length)] || this.damageSlots.find((d) => d.state !== 'hole');
          if (slot) {
            slot.state = 'hole';
            slot.nails = 0;
            slot.stateTime = 0;
          }
          this.emit({
            type: 'swordfish_hit',
            message: `🐟 ¡EL PEZ ESPADA perforó ${sw.side < 0 ? 'Babor' : 'Estribor'}!`,
            severity: 'danger',
          });
        }
      }
    }

    // 6. Over-pressured bolt / rivet about to pop!
    const bp = this.boltPop;
    if (bp.active) {
      bp.timer -= dt;
      if (bp.timer <= 0) {
        bp.active = false;
        this.ship.cameraShake = Math.max(this.ship.cameraShake, 0.72);
        this.ship.hitFlash = 0.55;
        if (bp.location === 'pump') {
          this.ship.pumpJammed = true;
          this.ship.pumpJamHits = 0;
        }
        const slot = this.damageSlots.find((d) => d.state !== 'hole');
        if (slot) {
          slot.state = 'hole';
          slot.nails = 0;
          slot.stateTime = 0;
        }
        this.emit({
          type: 'bolt_boom',
          message: '💥🔩 ¡REVENTÓ EL REMACHE! Abrió una vía de agua y atascó sistemas.',
          severity: 'danger',
        });
      }
    }

    // 7. Giant saboteur crab on helm or bilge pump!
    const cr = this.crab;
    if (cr.active) {
      cr.phase += dt * 7;
      if (cr.target === 'helm' && !this.player.isSteering) {
        this.ship.helmAngle = Math.max(-1, Math.min(1, this.ship.helmAngle + Math.sin(cr.phase * 0.45) * 1.15 * dt));
      } else if (cr.target === 'bilge_pump' && !this.ship.pumpJammed) {
        this.ship.pumpJammed = true;
      }
    }

    // 8. Whale ramming broadside!
    const wh = this.whale;
    if (wh.active) {
      wh.hitFlash = Math.max(0, wh.hitFlash - dt * 3.5);
      if (wh.diving) {
        wh.diveProgress += dt / 1.8;
        if (wh.diveProgress >= 1) wh.active = false;
      } else {
        wh.chargeTimer -= dt;
        wh.dist = Math.max(4.4, wh.dist - dt * 2.6);
        if (wh.chargeTimer <= 0) {
          wh.chargeTimer = 8.2;
          wh.dist = 18.5;
          this.ship.cameraShake = Math.max(this.ship.cameraShake, 1.0);
          this.ship.hitFlash = 0.85;
          this.ship.splashFlash = 0.72;
          this.ship.shipRoll -= wh.side * 0.24;
          const holesToOpen = this.playerCount >= 2 ? 2 : 1;
          for (let i = 0; i < holesToOpen; i++) {
            const cands = this.damageSlots.filter((d) => d.side === wh.side && d.state !== 'hole');
            const slot = cands[Math.floor(this.rand() * cands.length)] || this.damageSlots.find((d) => d.state !== 'hole');
            if (slot) {
              slot.state = 'hole';
              slot.nails = 0;
              slot.stateTime = 0;
            }
          }
          this.emit({
            type: 'whale_ram',
            message: `🐋 ¡LA BALLENA embistió ${wh.side < 0 ? 'Babor' : 'Estribor'}! ¡Dispárale con el cañón!`,
            severity: 'danger',
          });
        }
      }
    }

    // 9. Thick Fog Bank (blind helmsman — lookout with binoculars [B] guides!)
    const fb = this.fogBank;
    if (fb.active) {
      fb.timer -= dt;
      const targetInt = fb.timer > 3.5 ? 1.0 : Math.max(0, fb.timer / 3.5);
      fb.intensity += (targetInt - fb.intensity) * Math.min(1, dt * 1.4);
      if (fb.timer <= 0) {
        fb.active = false;
        fb.intensity = 0;
        this.ship.gold += 60;
        this.emit({
          type: 'fog_clear',
          message: '🌤️ ¡Se despeja el banco de niebla! +$60 oro.',
          severity: 'good',
        });
      }
    } else {
      fb.intensity = Math.max(0, fb.intensity - dt * 1.2);
    }

    // 10. Pirate Ship broadside duel!
    const ps = this.pirateShip;
    if (ps.active) {
      ps.hitFlash = Math.max(0, ps.hitFlash - dt * 3.5);
      if (ps.sinking) {
        ps.sinkProgress += dt / 3.2;
        if (ps.sinkProgress >= 1) ps.active = false;
      } else {
        ps.zOffset = -1.6 + Math.sin(this.waveTime * 0.7) * 1.4;
        ps.fireTimer -= dt;
        if (ps.fireTimer <= 0) {
          ps.fireTimer = Math.max(3.6, 5.4 - Math.max(0, this.playerCount - 1) * 0.5);
          const tx = (this.rand() - 0.5) * (SHIP.deckMaxX * 1.1);
          const tz = (this.rand() - 0.5) * 4.5;
          this.projectiles.push({
            id: this.nextProjId++,
            fromEnemy: true,
            x: ps.side * 20,
            y: 3.1,
            z: ps.zOffset,
            startX: ps.side * 20,
            startY: 3.1,
            startZ: ps.zOffset,
            targetX: tx,
            targetY: SHIP.deckY + 0.15,
            targetZ: tz,
            progress: 0,
            duration: 1.85,
            side: ps.side,
            dodged: false,
          });
          this.emit({
            type: 'pirate_fire',
            message: '💣 ¡Disparo pirata en camino! Vira fuerte [A/D] o sal del círculo rojo.',
            severity: 'warn',
          });
        }
      }
    }

    // 11. Update parabolic cannonball projectiles
    for (const pr of this.projectiles) {
      pr.progress += dt / pr.duration;
      // Sharp helm steering dodges incoming enemy shot!
      if (pr.fromEnemy && !pr.dodged && pr.progress > 0.25 && pr.progress < 0.75 && Math.abs(this.ship.helmAngle) > 0.45) {
        pr.dodged = true;
        pr.targetX += -Math.sign(this.ship.helmAngle) * 7.5;
        pr.targetY = 0.4;
      }
      const t = Math.min(1, pr.progress);
      const arc = Math.sin(t * Math.PI) * (pr.fromEnemy ? 6.2 : 3.4);
      pr.x = pr.startX + (pr.targetX - pr.startX) * t;
      pr.y = pr.startY + (pr.targetY - pr.startY) * t + arc;
      pr.z = pr.startZ + (pr.targetZ - pr.startZ) * t;

      if (pr.progress >= 1) {
        if (pr.fromEnemy) {
          if (pr.dodged) {
            this.emit({ type: 'ocean_splash', message: '✨ ¡Esquivaste el cañonazo pirata!', severity: 'good' });
          } else {
            this.ship.cameraShake = Math.max(this.ship.cameraShake, 0.8);
            this.ship.hitFlash = 0.65;
            if (Math.hypot(this.player.x - pr.targetX, this.player.z - pr.targetZ) < 1.9 && Math.abs(this.player.y - SHIP.deckY) < 1.4) {
              this.player.vy = 4.2;
              this.player.ragdollTimer = 1.35;
              this.player.onGround = false;
            }
            const slot = this.damageSlots.find((d) => d.state !== 'hole');
            if (slot) {
              slot.state = 'hole';
              slot.nails = 0;
              slot.stateTime = 0;
            }
            if (this.rand() < 0.22 && this.fires.length < 2) {
              this.spawnFire('deck');
            }
            this.emit({
              type: 'shot_impact',
              message: '💥 ¡IMPACTO DE CAÑÓN PIRATA! Revisa la bodega.',
              severity: 'danger',
            });
          }
        } else {
          // Player cannonball check against Whale / Pirate Ship on matching side!
          if (this.whale.active && !this.whale.diving && this.whale.side === pr.side) {
            this.whale.hp -= 1;
            this.whale.hitFlash = 1.0;
            this.whale.chargeTimer += 2.2;
            this.whale.dist = Math.min(23, this.whale.dist + 3.5);
            if (this.whale.hp <= 0) {
              this.whale.diving = true;
              this.whale.diveProgress = 0;
              this.ship.gold += 140;
              this.emit({
                type: 'whale_defeat',
                message: '🐋 ¡Ahuyentaste a la ballena! +$140 oro.',
                severity: 'good',
              });
            } else {
              this.emit({ type: 'pirate_hit' });
            }
          } else if (this.pirateShip.active && !this.pirateShip.sinking && this.pirateShip.side === pr.side) {
            this.pirateShip.hp -= 1;
            this.pirateShip.hitFlash = 1.0;
            if (this.pirateShip.hp <= 0) {
              this.pirateShip.sinking = true;
              this.pirateShip.sinkProgress = 0;
              this.ship.gold += 220;
              this.emit({
                type: 'pirate_sunk',
                message: '🏴‍☠️ ¡BARCO PIRATA HUNDIDO! Botín: +$220 oro.',
                severity: 'good',
              });
            } else {
              this.emit({ type: 'pirate_hit' });
            }
          } else {
            this.emit({ type: 'ocean_splash' });
          }
        }
      }
    }
    this.projectiles = this.projectiles.filter((pr) => pr.progress < 1);

    // 1. Rogue Wave sweeping bow -> stern
    if (this.rogueWave.active) {
      this.rogueWave.progress += dt / 5.2;
      this.rogueWave.z = -46 + this.rogueWave.progress * 68;
      if (!this.rogueWave.hitShip && this.rogueWave.z >= -4.5) {
        this.rogueWave.hitShip = true;
        s.cameraShake = Math.max(s.cameraShake, 0.9);
        s.splashFlash = 0.85;
        s.shipPitch -= 0.16;
        s.waterBow = Math.min(1, s.waterBow + (SHIP.hasHold ? 0.08 : 0.12));
        this.emit({
          type: 'wave_hit',
          message: '🌊 ¡OLA GIGANTE! ¡Sujétate o te barre la cubierta!',
          severity: 'danger',
        });
        // Push local player if exposed on main deck and not steering/climbing
        if (
          p.y >= SHIP.deckY - 0.15 &&
          p.y < SHIP.crowsNestY - 1.5 &&
          !p.isSteering &&
          !p.isTrimmingSail &&
          !p.onHatchLadder &&
          p.onShroudSide === 0
        ) {
          p.vz += 9.5;
          p.vy += 3.8;
          p.ragdollTimer = 1.4;
          p.onGround = false;
        }
      }
      if (this.rogueWave.progress >= 1) {
        this.rogueWave.active = false;
      }
    }

    // 2. Rats gnawing plank racks
    for (const rat of this.rats) {
      rat.phase += dt * 11;
      rat.gnawTimer -= dt;
      if (rat.gnawTimer <= 0) {
        rat.gnawTimer = 4.5;
        if (rat.targetRack === 'deck') {
          s.deckPlankStock = Math.max(0, s.deckPlankStock - 1);
        } else {
          s.holdPlankStock = Math.max(0, s.holdPlankStock - 1);
        }
        this.emit({
          type: 'rat_squeak',
          message: `🐀 ¡Una rata está royendo las tablas de ${rat.targetRack === 'deck' ? 'cubierta' : 'bodega'}!`,
          severity: 'warn',
        });
      }
    }

    // 3. Kraken Tentacle wrapping the hull
    if (this.tentacle.active) {
      this.tentacle.phase += dt * 3.2;
      this.tentacle.y = SHIP.deckY + 0.65 + Math.sin(this.tentacle.phase) * 0.25;
      // Gently squeezes ship -> minor rolling pressure
      s.shipRoll += Math.sin(this.tentacle.phase * 1.4) * 0.045 * dt;
    }

    // 4. Fires slowly eat deck / overheat boiler
    for (const f of this.fires) {
      f.intensity = Math.min(1, f.intensity + dt * 0.04);
      if (f.location === 'deck' && s.sailIntegrity > 0.35) {
        s.sailIntegrity = Math.max(0.35, s.sailIntegrity - dt * 0.008);
      } else if (f.location === 'boiler') {
        s.boilerPressure = Math.min(1, s.boilerPressure + dt * 0.03);
      }
    }
  }

  private triggerRandomChaosEvent(): void {
    const roll = this.rand();
    if (roll < 0.14 && !this.whale.active) this.spawnWhale();
    else if (roll < 0.28 && !this.pirateShip.active) this.spawnPirateShip();
    else if (roll < 0.4 && !this.fogBank.active) this.spawnFogBank();
    else if (roll < 0.52 && !this.rogueWave.active) this.spawnRogueWave();
    else if (roll < 0.63 && !this.swordfish.active) this.spawnSwordfish();
    else if (roll < 0.74 && !this.boltPop.active) this.spawnBoltPop();
    else if (roll < 0.83 && !this.crab.active) this.spawnCrab();
    else if (roll < 0.91 && this.rats.length < 3) this.spawnRat();
    else if (!this.tentacle.active) this.spawnTentacle();
    else if (this.fires.length < 2) this.spawnFire(SHIP.hasBoiler && this.rand() < 0.45 ? 'boiler' : 'deck');
  }

  private spawnWhale(): void {
    const side: -1 | 1 = this.rand() < 0.5 ? -1 : 1;
    const maxHp = this.playerCount >= 2 ? 5 : 3;
    this.whale = {
      active: true,
      side,
      hp: maxHp,
      maxHp,
      chargeTimer: 7.2,
      dist: 24,
      hitFlash: 0,
      diving: false,
      diveProgress: 0,
    };
    this.emit({
      type: 'whale_call',
      message: `🐋 ¡BALLENA GIGANTE a ${side < 0 ? 'BABOR' : 'ESTRIBOR'}! ¡Dispárale con el cañón!`,
      severity: 'danger',
    });
  }

  private spawnFogBank(): void {
    this.fogBank = {
      active: true,
      timer: 26,
      maxTimer: 26,
      intensity: 0.15,
    };
    this.emit({
      type: 'fog_roll',
      message: '🌫️ ¡BANCO DE NIEBLA! Usa prismáticos [B] para guiar al timonel.',
      severity: 'warn',
    });
  }

  private spawnPirateShip(): void {
    const side: -1 | 1 = this.rand() < 0.5 ? -1 : 1;
    const maxHp = this.playerCount >= 2 ? 6 : 4;
    this.pirateShip = {
      active: true,
      side,
      hp: maxHp,
      maxHp,
      fireTimer: 4.4,
      hitFlash: 0,
      sinking: false,
      sinkProgress: 0,
      zOffset: -1.6,
    };
    this.emit({
      type: 'pirate_arrive',
      message: `🏴‍☠️ ¡BARCO PIRATA a ${side < 0 ? 'BABOR' : 'ESTRIBOR'}! Usa el cañón y esquiva sus tiros [A/D].`,
      severity: 'danger',
    });
  }

  fireDeckCannon(side: -1 | 1): boolean {
    const s = this.ship;
    const cd = side < 0 ? s.cannonCooldownPort : s.cannonCooldownStbd;
    if (cd > 0) {
      this.emit({ type: 'cant_act', message: `Recargando cañón (${cd.toFixed(1)}s)...` });
      return false;
    }
    if (side < 0) {
      s.cannonCooldownPort = 1.6;
      s.cannonRecoilPort = 1.0;
    } else {
      s.cannonCooldownStbd = 1.6;
      s.cannonRecoilStbd = 1.0;
    }
    s.cameraShake = Math.max(s.cameraShake, 0.34);

    let tx = side * 26;
    let ty = 0.5;
    let tz = -0.8;
    if (this.whale.active && !this.whale.diving && this.whale.side === side) {
      tx = side * this.whale.dist;
      ty = 1.6;
      tz = -1.2;
    } else if (this.pirateShip.active && !this.pirateShip.sinking && this.pirateShip.side === side) {
      tx = side * 21;
      ty = 2.8;
      tz = this.pirateShip.zOffset;
    }

    this.projectiles.push({
      id: this.nextProjId++,
      fromEnemy: false,
      x: side * (SHIP.deckMaxX + 0.1),
      y: SHIP.deckY + 0.9,
      z: -0.75,
      startX: side * (SHIP.deckMaxX + 0.1),
      startY: SHIP.deckY + 0.9,
      startZ: -0.75,
      targetX: tx,
      targetY: ty,
      targetZ: tz,
      progress: 0,
      duration: 0.72,
      side,
    });
    this.emit({ type: 'cannon_fire' });
    return true;
  }

  private spawnSwordfish(): void {
    const side: -1 | 1 = this.rand() < 0.5 ? -1 : 1;
    this.swordfish = {
      active: true,
      repelled: false,
      stuckTimer: 0,
      side,
      progress: 0,
      x: side * 19,
      y: 1.65,
      z: SHIP.id === 'chalupa' ? -1.4 : -2.15,
    };
    this.emit({
      type: 'swordfish_warn',
      message: `🐟 ¡PEZ ESPADA hacia ${side < 0 ? 'Babor' : 'Estribor'}! Golpéalo en la borda [E / Click].`,
      severity: 'danger',
    });
  }

  private spawnBoltPop(): void {
    const pump = getStation('bilge_pump');
    const usePump = Boolean(pump) && (!SHIP.hasHold || this.rand() < 0.55);
    this.boltPop = {
      active: true,
      timer: 6.5,
      maxTimer: 6.5,
      x: usePump && pump ? pump.x - 0.38 : 0.42,
      y: usePump && pump ? pump.y + 0.92 : 1.55,
      z: usePump && pump ? pump.z : 0.16,
      location: usePump ? 'pump' : 'bulkhead',
    };
    this.emit({
      type: 'bolt_warn',
      message: `🔩 ¡Tornillo a punto de REVENTAR en ${usePump ? 'la bomba de cubierta' : 'el mamparo de bodega'}! [E / Click]`,
      severity: 'danger',
    });
  }

  private spawnCrab(): void {
    const useHelm = this.rand() < 0.55;
    const helm = getStation('helm');
    const pump = getStation('bilge_pump');
    this.crab = {
      active: true,
      hp: 2,
      maxHp: 2,
      target: useHelm ? 'helm' : 'bilge_pump',
      x: useHelm && helm ? helm.x : pump ? pump.x : 0,
      y: useHelm && helm ? helm.y + 1.0 : pump ? pump.y + 1.15 : SHIP.deckY + 1.0,
      z: useHelm && helm ? helm.z + 0.2 : pump ? pump.z : 2.0,
      phase: 0,
    };
    this.emit({
      type: 'crab_spawn',
      message: `🦀 ¡Cangrejo gigante saboteando ${useHelm ? 'el timón' : 'la bomba'}! 2 golpes [E / Click].`,
      severity: 'warn',
    });
  }

  hitSwordfish(): boolean {
    if (!this.swordfish.active || this.swordfish.repelled) return false;
    this.swordfish.repelled = true;
    this.swordfish.progress = 0;
    this.swordfish.stuckTimer = 0;
    this.ship.gold += 45;
    this.emit({
      type: 'swordfish_repel',
      message: '🐟 ¡Pez espada espantado! +$45 oro.',
      severity: 'good',
    });
    return true;
  }

  fixBolt(): boolean {
    if (!this.boltPop.active) return false;
    this.boltPop.active = false;
    this.ship.gold += 35;
    this.emit({
      type: 'bolt_fix',
      message: '🔩 ¡Tornillo apretado a tiempo! +$35 oro.',
      severity: 'good',
    });
    return true;
  }

  hitCrab(): boolean {
    if (!this.crab.active) return false;
    this.crab.hp -= 1;
    this.emit({ type: 'crab_hit' });
    if (this.crab.hp <= 0) {
      this.crab.active = false;
      this.ship.gold += 40;
      this.emit({
        type: 'toast',
        message: '🦀 ¡Cangrejo fuera! +$40 oro.',
        severity: 'good',
      });
    }
    return true;
  }

  fishForPlanks(side: 'port' | 'starboard'): 'plank' | 'none' {
    const isPort = side === 'port';
    if (isPort && this.ship.fishingAnimPort > 0.1) return 'none';
    if (!isPort && this.ship.fishingAnimStbd > 0.1) return 'none';
    if (isPort) this.ship.fishingAnimPort = 1.35;
    else this.ship.fishingAnimStbd = 1.35;

    this.emit({ type: 'fish_cast' });
    const roll = this.rand();
    let bonusMsg = '';
    if (roll < 0.18) {
      this.ship.gold += 65;
      bonusMsg = ' + cofre ($65)!';
    } else if (roll < 0.3) {
      bonusMsg = ' (+ bota vieja 😂)';
    }

    if (!this.player.carrying) {
      this.player.carrying = { kind: 'plank' };
      this.ship.deckPlankStock = Math.min(14, this.ship.deckPlankStock + 1);
      this.emit({
        type: 'fish_catch',
        message: `🎣 ¡Pescaste 2 tablas${bonusMsg}!`,
        severity: 'good',
      });
      return 'plank';
    }
    this.ship.deckPlankStock = Math.min(14, this.ship.deckPlankStock + 2);
    this.emit({
      type: 'fish_catch',
      message: `🎣 ¡+2 tablas a la pila${bonusMsg}!`,
      severity: 'good',
    });
    return 'none';
  }

  private spawnRogueWave(): void {
    this.rogueWave = {
      active: true,
      progress: 0,
      z: -46,
      height: 5.5 + this.ship.weatherIntensity * 2.5,
      hitShip: false,
      warned: true,
    };
    this.emit({
      type: 'wave_roar',
      message: '🌊 ¡OLA GIGANTE por proa! Agárrate al timón o baja a bodega.',
      severity: 'danger',
    });
  }

  private spawnRat(): void {
    const useHold = SHIP.hasHold && this.rand() < 0.55;
    const x = useHold ? -1.45 : SHIP.id === 'chalupa' ? -1.2 : -1.65;
    const y = useHold ? SHIP.holdFloorY : SHIP.deckY;
    const z = useHold ? 4.45 : SHIP.id === 'chalupa' ? -2.2 : -2.9;
    this.rats.push({
      id: `rat_${this.nextRatId++}`,
      x,
      y,
      z,
      targetRack: useHold ? 'hold' : 'deck',
      hp: 1,
      phase: this.rand() * Math.PI * 2,
      gnawTimer: 5.0,
    });
    this.emit({
      type: 'rat_squeak',
      message: `🐀 ¡Rata a bordo! Golpéala junto a las tablas de ${useHold ? 'bodega' : 'cubierta'}.`,
      severity: 'warn',
    });
  }

  private spawnTentacle(): void {
    const side: -1 | 1 = this.rand() < 0.5 ? -1 : 1;
    this.tentacle = {
      active: true,
      hp: 3,
      maxHp: 3,
      side,
      x: side * (SHIP.deckMaxX - 0.55),
      y: SHIP.deckY + 0.65,
      z: SHIP.id === 'chalupa' ? -1.4 : -2.2,
      phase: 0,
    };
    this.emit({
      type: 'tentacle_spawn',
      message: '🐙 ¡TENTÁCULO DE KRAKEN en cubierta! Golpéalo 3 veces con [E / Click].',
      severity: 'danger',
    });
  }

  private spawnFire(location: 'deck' | 'boiler'): void {
    if (location === 'boiler' && !SHIP.hasBoiler) location = 'deck';
    const x = location === 'boiler' ? (this.rand() - 0.5) * 1.4 : (this.rand() < 0.5 ? -1.1 : 1.1);
    const y = location === 'boiler' ? SHIP.engineFloorY : SHIP.deckY;
    const z = location === 'boiler' ? -3.45 : (this.rand() - 0.5) * 2.4 - 0.6;
    this.fires.push({
      id: `fire_${this.nextFireId++}`,
      location,
      x,
      y,
      z,
      intensity: 0.7,
      hits: 0,
      maxHits: 3,
    });
    this.emit({
      type: 'fire_ignite',
      message:
        location === 'boiler'
          ? '🔥 ¡INCENDIO en la sala de máquinas! Cubo lleno o golpea las llamas.'
          : '🔥 ¡FUEGO en cubierta! Apágalo con Cubo [4] lleno o a golpes.',
      severity: 'danger',
    });
  }

  hitRat(ratId: string): boolean {
    const idx = this.rats.findIndex((r) => r.id === ratId);
    if (idx === -1) return false;
    this.rats.splice(idx, 1);
    this.emit({
      type: 'rat_hit',
      message: '🐀 ¡Rata espantada! Tablas a salvo.',
      severity: 'good',
    });
    return true;
  }

  hitTentacle(): boolean {
    if (!this.tentacle.active) return false;
    const power = this.player.activeTool === 'crowbar' || this.player.activeTool === 'hammer' ? 1 : 1;
    this.tentacle.hp -= power;
    this.ship.cameraShake = Math.max(this.ship.cameraShake, 0.25);
    this.emit({ type: 'tentacle_hit', nailIndex: this.tentacle.maxHp - this.tentacle.hp });
    if (this.tentacle.hp <= 0) {
      this.tentacle.active = false;
      this.emit({
        type: 'toast',
        message: '🐙 ¡Tentáculo rechazado! Recuperas velocidad.',
        severity: 'good',
      });
    }
    return true;
  }

  extinguishFire(fireId: string, useBucket: boolean): boolean {
    const idx = this.fires.findIndex((f) => f.id === fireId);
    if (idx === -1) return false;
    const f = this.fires[idx];
    if (useBucket) {
      this.player.bucketFull = false;
      this.fires.splice(idx, 1);
      this.emit({
        type: 'fire_extinguish',
        message: '💦 ¡Fuego apagado de golpe con el cubo!',
        severity: 'good',
      });
      return true;
    }
    f.hits += 1;
    if (f.hits >= f.maxHits) {
      this.fires.splice(idx, 1);
      this.emit({
        type: 'fire_extinguish',
        message: '🔥 ¡Fuego sofocado!',
        severity: 'good',
      });
    } else {
      this.emit({ type: 'hammer_nail', nailIndex: f.hits });
    }
    return true;
  }

  throwLifebuoy(x?: number, z?: number): boolean {
    const lbX = x ?? 0;
    const lbZ = z ?? SHIP.deckMaxZ + 2.8;
    this.lifebuoy = {
      active: true,
      x: lbX,
      y: SHIP.oceanY + 0.08,
      z: lbZ,
      timer: 18,
    };
    this.emit({
      type: 'lifebuoy_throw',
      message: this.player.inOcean
        ? '🛟 ¡Agarraste el salvavidas y subiste a popa!'
        : '🛟 ¡Salvavidas lanzado al mar (18s tras la popa)!',
      severity: 'good',
    });
    return true;
  }

  spillTarPuddle(x: number, y: number, z: number): void {
    this.tarPuddles.push({
      id: `puddle_${this.nextPuddleId++}`,
      x,
      y,
      z,
      radius: 0.62,
      ttl: 26,
    });
    if (this.tarPuddles.length > 6) {
      this.tarPuddles.shift();
    }
    this.emit({
      type: 'tar_spill',
      message: '🫟 ¡Cuidado! Brea derramada en el suelo.',
      severity: 'warn',
    });
  }

  updateTarPuddles(dt: number): void {
    const p = this.player;
    for (const puddle of this.tarPuddles) {
      puddle.ttl -= dt;

      // Local player comical slip!
      if (
        p.slipCooldown <= 0 &&
        p.onGround &&
        !p.isSteering &&
        !p.isTrimmingSail &&
        Math.abs(p.y - puddle.y) < 0.45 &&
        Math.hypot(p.x - puddle.x, p.z - puddle.z) < puddle.radius + 0.18
      ) {
        p.slipCooldown = 2.4;
        p.ragdollTimer = 1.35;
        const speed = Math.hypot(p.vx, p.vz);
        const dirX = speed > 0.4 ? p.vx / speed : -Math.sin(p.yaw);
        const dirZ = speed > 0.4 ? p.vz / speed : -Math.cos(p.yaw);
        p.vx += dirX * 4.2;
        p.vz += dirZ * 4.2;
        p.vy = Math.max(p.vy, 2.2);
        p.onGround = false;
        this.ship.cameraShake = Math.max(this.ship.cameraShake, 0.32);
        if (p.carrying) {
          this.dropOrThrowCarry({ x: dirX, y: 0.35, z: dirZ }, false);
        }
        this.emit({
          type: 'player_slip',
          message: '🍌 ¡Patinazo con brea derramada!',
          severity: 'warn',
        });
      }

      // Coco the monkey can also slip on spilled tar!
      if (
        this.monkey.enabled &&
        this.monkey.slipTimer <= 0 &&
        Math.abs(this.monkey.y - puddle.y) < 0.45 &&
        Math.hypot(this.monkey.x - puddle.x, this.monkey.z - puddle.z) < puddle.radius + 0.2
      ) {
        this.monkey.slipTimer = 2.5;
        this.emit({
          type: 'monkey_slip',
          message: '🐒 ¡Coco patinó en un charco de brea!',
          severity: 'warn',
        });
      }
    }
    this.tarPuddles = this.tarPuddles.filter((pd) => pd.ttl > 0);
  }

  applyShoveImpulse(vx: number, vy: number, vz: number, byName: string): void {
    const p = this.player;
    p.isSteering = false;
    p.isTrimmingSail = false;
    p.vx += vx;
    p.vy = Math.max(p.vy, vy);
    p.vz += vz;
    p.onGround = false;
    p.ragdollTimer = 1.15;
    this.ship.cameraShake = Math.max(this.ship.cameraShake, 0.45);
    this.emit({
      type: 'player_shove',
      message: `💥 ¡${byName} te dio un empujón!`,
      severity: 'warn',
    });
  }

  honkShipHorn(): boolean {
    if (this.player.hornCooldown > 0) return false;
    this.player.hornCooldown = 2.2;
    let scared = false;
    if (this.diveGull.active && !this.diveGull.scared) {
      this.scareDiveGull();
      scared = true;
    }
    if (this.rats.length > 0) {
      this.rats.shift();
      scared = true;
    }
    this.emit({
      type: 'horn_honk',
      message: scared ? '📯 ¡HOOOONK! ¡Bocina pirata ahuyenta bichos!' : '📯 ¡HOOOONK!',
      severity: 'good',
    });
    return true;
  }

  triggerEmote(requested?: EmoteId): void {
    const cycle: EmoteId[] = ['dance', 'wave', 'panic', 'cheer'];
    const labels: Record<EmoteId, string> = {
      dance: '🕺 ¡Baile pirata!',
      wave: '👋 ¡Hola tripulación!',
      panic: '😱 ¡¡PÁNICO!!',
      cheer: '💪 ¡A flote!',
    };
    let next: EmoteId;
    if (requested) {
      next = requested;
    } else if (this.player.activeEmote) {
      const idx = cycle.indexOf(this.player.activeEmote);
      next = cycle[(idx + 1) % cycle.length];
    } else {
      next = 'dance';
    }
    this.player.activeEmote = next;
    this.player.emoteTimer = 3.2;
    this.emit({
      type: 'emote_play',
      message: labels[next],
      severity: 'info',
    });
  }

  private pickObstacleKind(): ObstacleKind {
    const z = this.ship.zoneId;
    const r = this.rand();
    if (z === 'costa') {
      if (r < 0.35) return 'reef';
      if (r < 0.58) return 'shipwreck';
      if (r < 0.78) return 'buoy_wreck';
      if (r < 0.92) return 'whirlpool';
      return 'sea_mine';
    }
    if (z === 'arrecifes') {
      if (r < 0.42) return 'reef';
      if (r < 0.62) return 'shipwreck';
      if (r < 0.78) return 'sea_mine';
      if (r < 0.9) return 'buoy_wreck';
      return 'whirlpool';
    }
    if (z === 'tormenta') {
      if (r < 0.28) return 'sea_mine';
      if (r < 0.5) return 'whirlpool';
      if (r < 0.72) return 'shipwreck';
      if (r < 0.88) return 'reef';
      return 'buoy_wreck';
    }
    // abisal
    if (r < 0.32) return 'iceberg';
    if (r < 0.56) return 'sea_mine';
    if (r < 0.76) return 'whirlpool';
    if (r < 0.9) return 'shipwreck';
    return 'buoy_wreck';
  }

  private spawnObstacle(kind: ObstacleKind, x: number, z: number, vx = 0, scenic = false): void {
    const radius =
      kind === 'whirlpool'
        ? 3.1 + this.rand() * 0.9
        : kind === 'sea_mine'
          ? 2.0 + this.rand() * 0.4
          : 2.3 + this.rand() * 1.4;
    const height =
      kind === 'iceberg'
        ? 5.5 + this.rand() * 4.2
        : kind === 'sea_mine'
          ? 2.8
          : 3.8 + this.rand() * 4.2;
    this.reefs.push({
      id: this.nextReefId++,
      kind,
      x,
      z,
      vx,
      radius,
      height,
      seed: this.rand() * 100,
      hit: false,
      passed: scenic,
      scenic,
    });
  }

  private updateReefs(dt: number, progress: number): void {
    const diff = this.getCrewDifficulty();
    if (progress < 0.92) {
      this.reefSpawnTimer -= dt;
      if (this.reefSpawnTimer <= 0) {
        const lat = this.ship.lateralOffset;
        const primaryKind = this.pickObstacleKind();
        // 42% chance the main threat drifts diagonally across the ship's lane!
        const crossing = this.rand() < 0.42;
        if (crossing) {
          const fromSide: -1 | 1 = this.rand() < 0.5 ? -1 : 1;
          const startX = lat + fromSide * (18 + this.rand() * 10);
          const vx = -fromSide * (2.8 + this.rand() * 2.4);
          this.spawnObstacle(primaryKind, startX, -240, vx, false);
        } else {
          const offsetSpread = (this.rand() - 0.5) * 11;
          const reefX = Math.max(-MAX_LATERAL + 1.5, Math.min(MAX_LATERAL - 1.5, lat + offsetSpread));
          this.spawnObstacle(primaryKind, reefX, -240, 0, false);
        }

        // Flank obstacles on the sides so steering blindly sideways is risky!
        const flankCount = this.playerCount >= 2 ? 2 : 1;
        for (let i = 0; i < flankCount; i++) {
          const side: -1 | 1 = i === 0 ? (this.rand() < 0.5 ? -1 : 1) : -1;
          const flankX = lat + side * (9 + this.rand() * 16);
          this.spawnObstacle(this.pickObstacleKind(), flankX, -238 - this.rand() * 18, 0, false);
        }

        // Distant scenic landmark out in the fog for richer ocean atmosphere!
        const scenicSide: -1 | 1 = this.rand() < 0.5 ? -1 : 1;
        this.spawnObstacle(
          this.pickObstacleKind(),
          lat + scenicSide * (28 + this.rand() * 18),
          -244,
          0,
          true,
        );

        const interval = progress < 0.35 ? 11.5 : progress < 0.75 ? 8.8 : 7.0;
        const zone = ZONE_CATALOG[this.ship.zoneId] || ZONE_CATALOG.costa;
        this.reefSpawnTimer = (interval + this.rand() * 3.0) / (zone.reefFreqMult * diff.reefRateMult);
      }
    }

    for (const r of this.reefs) {
      r.z += this.ship.speed * dt * 1.65;
      r.x += r.vx * dt;
      if (r.scenic) continue;

      const dx = r.x - this.ship.lateralOffset;

      if (!r.hit && r.z > -7.2 && r.z < 5.6 && Math.abs(dx) < r.radius + 2.35) {
        r.hit = true;
        this.ship.reefsHit += 1;
        this.ship.cameraShake = 1.0;
        this.ship.hitFlash = 0.85;
        const hitSide: -1 | 1 = dx >= 0 ? 1 : -1;
        const comp = this.rand() < 0.65 ? 'hold_bow' : 'hold_stern';

        const openHole = () => {
          const candidates = this.damageSlots.filter(
            (d) => d.side === hitSide && d.compartment === comp && d.state !== 'hole',
          );
          const fallback = this.damageSlots.filter((d) => d.state !== 'hole');
          const target =
            candidates[Math.floor(this.rand() * candidates.length)] ||
            fallback[Math.floor(this.rand() * fallback.length)];
          if (target) {
            target.state = 'hole';
            target.nails = 0;
            target.stateTime = 0;
          }
        };

        if (r.kind === 'sea_mine') {
          openHole();
          this.spawnFire('deck');
          this.ship.lateralOffset -= Math.sign(dx || 1) * 2.4;
          this.emit({
            type: 'mine_boom',
            intensity: 1,
            message: '💣 ¡MINA MARINA! ¡Via de agua e INCENDIO en cubierta!',
            severity: 'danger',
          });
        } else if (r.kind === 'whirlpool') {
          this.ship.helmAngle = (dx >= 0 ? -1 : 1) * 0.95;
          this.ship.lateralOffset += Math.sign(dx || 1) * 2.6;
          this.ship.waterBow = Math.min(1, this.ship.waterBow + 0.06);
          this.emit({
            type: 'whirlpool_spin',
            message: '🌀 ¡REMOLINO! ¡Te hace dar bandazos y mete agua!',
            severity: 'warn',
          });
        } else if (r.kind === 'iceberg') {
          openHole();
          const ph = this.portholes.find((p) => p.state === 'intact');
          if (ph) {
            ph.state = 'shattered';
            ph.stateTime = 0;
          }
          this.ship.lateralOffset -= Math.sign(dx || 1) * 2.0;
          this.emit({
            type: 'reef_hit',
            intensity: 1,
            message: '🧊 ¡ICEBERG! Tablón arrancado y ojo de buey destrozado.',
            severity: 'danger',
          });
        } else if (r.kind === 'shipwreck') {
          openHole();
          this.spawnLoosePlank((this.rand() - 0.5) * 1.4, SHIP.deckY + 1.2, -1.6, this.rand() * 2);
          this.ship.lateralOffset -= Math.sign(dx || 1) * 1.8;
          this.emit({
            type: 'reef_hit',
            intensity: 1,
            message: '🛶 ¡Choque con pecio! Saltó un tablón, pero cayó +1 tabla útil.',
            severity: 'warn',
          });
        } else if (r.kind === 'buoy_wreck') {
          this.spawnDamage('rotten', comp);
          this.ship.pumpJammed = true;
          this.ship.lateralOffset -= Math.sign(dx || 1) * 1.5;
          this.emit({
            type: 'reef_hit',
            intensity: 0.8,
            message: '🚨 ¡Choque con boya! Bomba atascada y madera podrida.',
            severity: 'warn',
          });
        } else {
          openHole();
          this.ship.lateralOffset -= Math.sign(dx || 1) * 1.8;
          this.emit({
            type: 'reef_hit',
            intensity: 1,
            message: `💥 ¡IMPACTO CON ARRECIFE! Un tablón saltó en ${comp === 'hold_bow' ? 'PROA' : 'POPA'}.`,
            severity: 'danger',
          });
        }
      }

      if (!r.passed && !r.hit && r.z > 9.0) {
        r.passed = true;
        this.ship.reefsDodged += 1;
        this.emit({ type: 'reef_dodge' });
      }
    }

    this.reefs = this.reefs.filter((r) => r.z < 52);
  }

  private updateCargo(dt: number): void {
    let totalVal = 0;

    for (const c of this.cargo) {
      if (c.held) {
        totalVal += c.value;
        continue;
      }

      const floorY = getSupportFloorY(c.x, c.y + 0.15, c.z, 0.3, this.ship.hatchOpen);
      const isDeck = SHIP.hasHold ? floorY >= SHIP.deckY - 0.3 : floorY >= SHIP.deckY + 0.3;
      c.onDeck = isDeck;

      const localWaterY = isDeck ? -99 : getWaterSurfaceY(getCompartmentAt(c.z), this.ship);
      const inFlood = !isDeck && localWaterY > c.y + 0.14;
      c.wet = inFlood;

      if (c.wet) {
        c.value = Math.max(25, c.value - dt * (c.kind === 'porcelain' ? 14 : 8));
        if (!c.wetAlerted) {
          c.wetAlerted = true;
          this.emit({
            type: 'toast',
            message: `💰 ¡El agua alcanzó la carga (${c.name})! Súbela a cubierta.`,
            severity: 'danger',
          });
        }
      } else {
        c.wetAlerted = false;
      }

      if (inFlood) {
        const floatY = Math.max(floorY, localWaterY - 0.25);
        c.vy += (floatY - c.y) * 9.0 * dt;
        c.vy *= Math.pow(0.12, dt);
        c.vx += Math.sin(this.ship.shipRoll) * 2.2 * dt;
        c.rotY += Math.sin(this.waveTime * 1.4 + c.z) * 0.25 * dt;
      } else {
        c.vy -= 17.5 * dt;
        if (c.y <= floorY) {
          c.y = floorY;
          if (Math.abs(c.vy) > 1.8) c.vy = -c.vy * 0.22;
          else c.vy = 0;
          c.vx *= Math.pow(0.04, dt);
          c.vz *= Math.pow(0.04, dt);
          if (Math.abs(this.ship.shipRoll) > 0.11) {
            c.vx += Math.sin(this.ship.shipRoll) * 1.6 * dt;
          }
        }
      }

      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.z += c.vz * dt;
      if (c.y < floorY) c.y = floorY;

      if (c.y < SHIP.deckY - 0.4) {
        c.z = Math.max(SHIP.holdMinZ + 0.55, Math.min(SHIP.holdMaxZ - 0.55, c.z));
        const maxW = getMaxHullHalfWidthInHold(c.z) - 0.55;
        c.x = Math.max(-maxW, Math.min(maxW, c.x));
        const isLower = SHIP.hasLowerDeck && c.y < -0.45;
        const doorOpen = isLower ? this.ship.bulkheadLowerOpen : this.ship.bulkheadOpen;
        if (!doorOpen && Math.abs(c.z) < 0.48) {
          c.z = Math.sign(c.z || 1) * 0.48;
          c.vz *= -0.3;
        }
      } else {
        c.z = Math.max(SHIP.bowTipZ + 1.4, Math.min(SHIP.deckMaxZ - 0.75, c.z));
        const maxW = getMaxHullHalfWidthOnDeck(c.z) - 0.6;
        c.x = Math.max(-maxW, Math.min(maxW, c.x));
      }

      totalVal += c.value;
    }

    this.ship.cargoValue = Math.round(totalVal);
  }

  private updateProps(dt: number): void {
    for (const p of this.props) {
      const floorY = getSupportFloorY(p.x, p.y + 0.1, p.z, 0.2, this.ship.hatchOpen);
      const isDeck = SHIP.hasHold && floorY >= SHIP.deckY - 0.3;
      const localWaterY = isDeck ? -99 : getWaterSurfaceY(getCompartmentAt(p.z), this.ship);
      p.inWater = !isDeck && localWaterY > p.y + 0.08;

      if (p.inWater) {
        const floatY = Math.max(floorY, localWaterY - 0.06);
        p.vy += (floatY - p.y) * 10.5 * dt;
        p.vy *= Math.pow(0.1, dt);
        p.vx += Math.sin(this.ship.shipRoll) * 1.8 * dt;
      } else {
        p.vy -= 18.0 * dt;
        if (p.y <= floorY + 0.04) {
          p.y = floorY + 0.04;
          if (Math.abs(p.vy) > 1.5) p.vy = -p.vy * 0.28;
          else p.vy = 0;
          p.vx *= Math.pow(0.03, dt);
          p.vz *= Math.pow(0.03, dt);
          if (Math.abs(this.ship.shipRoll) > 0.13) {
            p.vx += Math.sin(this.ship.shipRoll) * 1.5 * dt;
          }
        }
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < floorY + 0.04) p.y = floorY + 0.04;

      if (p.y < SHIP.deckY - 0.4) {
        p.z = Math.max(SHIP.holdMinZ + 0.45, Math.min(SHIP.holdMaxZ - 0.45, p.z));
        const maxW = getMaxHullHalfWidthInHold(p.z) - 0.5;
        p.x = Math.max(-maxW, Math.min(maxW, p.x));
        if (!this.ship.bulkheadOpen && Math.abs(p.z) < 0.45) {
          p.z = Math.sign(p.z || 1) * 0.45;
          p.vz *= -0.35;
        }
      } else {
        p.z = Math.max(SHIP.bowTipZ + 1.2, Math.min(SHIP.deckMaxZ - 0.65, p.z));
        const maxW = getMaxHullHalfWidthOnDeck(p.z) - 0.5;
        p.x = Math.max(-maxW, Math.min(maxW, p.x));
      }
    }
  }

  // --- Player actions ---

  interactDamage(slotId: string): boolean {
    const slot = this.damageSlots.find((d) => d.id === slotId);
    if (!slot || slot.state === 'intact') return false;
    const p = this.player;

    if (p.carrying?.kind === 'plank' && slot.state === 'hole') {
      p.carrying = null;
      slot.state = 'plank_placed';
      slot.nails = 0;
      slot.stateTime = 0;
      this.emit({ type: 'plank_place', position: { x: slot.x, y: slot.y, z: slot.z } });
      return true;
    }

    if (slot.state === 'crack') {
      if (p.activeTool !== 'tar') {
        this.emit({ type: 'cant_act', message: 'Equipa la Brea [3] para sellar la grieta.' });
        return false;
      }
      if (p.tarCharges <= 0) {
        this.emit({ type: 'cant_act', message: '¡Sin brea! Recarga en el caldero de cubierta.' });
        return false;
      }
      p.tarCharges -= 1;
      slot.state = 'intact';
      slot.nails = 0;
      slot.stateTime = 0;
      this.ship.leaksSealed += 1;
      this.emit({ type: 'tar_seal', position: { x: slot.x, y: slot.y, z: slot.z } });
      return true;
    }

    if (slot.state === 'rotten') {
      if (p.activeTool !== 'crowbar') {
        this.emit({ type: 'cant_act', message: 'Equipa la Palanca [2] para arrancar el tablón podrido.' });
        return false;
      }
      slot.state = 'hole';
      slot.stateTime = 0;
      p.vx -= slot.side * 6.8;
      p.vy += 1.6;
      this.ship.cameraShake = Math.max(this.ship.cameraShake, 0.45);
      this.ship.splashFlash = 0.65;
      this.emit({
        type: 'crowbar_rip',
        position: { x: slot.x, y: slot.y, z: slot.z },
        message: '¡Tablón arrancado! Trae una tabla nueva para el hueco.',
        severity: 'warn',
      });
      return true;
    }

    if (slot.state === 'hole') {
      this.emit({ type: 'cant_act', message: 'Necesitas cargar una tabla para tapar el hueco.' });
      return false;
    }

    if (slot.state === 'plank_placed') {
      if (p.activeTool !== 'hammer') {
        this.emit({ type: 'cant_act', message: 'Equipa el Martillo [1] para clavar el tablón.' });
        return false;
      }
      if (this.ship.upgrades.nailGun) {
        slot.nails = 3;
        this.emit({ type: 'nailgun_shot', position: { x: slot.x, y: slot.y, z: slot.z } });
      } else {
        slot.nails += 1;
        this.emit({
          type: 'hammer_nail',
          nailIndex: slot.nails,
          position: { x: slot.x, y: slot.y, z: slot.z },
        });
      }
      if (slot.nails >= 3) {
        slot.state = 'intact';
        slot.nails = 0;
        slot.stateTime = 0;
        this.ship.leaksSealed += 1;
        this.emit({ type: 'plank_fixed', position: { x: slot.x, y: slot.y, z: slot.z } });
      }
      return true;
    }

    return false;
  }

  interactPorthole(id: string): boolean {
    const ph = this.portholes.find((x) => x.id === id);
    if (!ph) return false;
    const p = this.player;

    if (p.carrying?.kind === 'plank' && ph.state === 'shattered' && !ph.shutterClosed) {
      p.carrying = null;
      ph.state = 'plank_placed';
      ph.nails = 0;
      ph.stateTime = 0;
      this.emit({ type: 'plank_place', position: { x: ph.x, y: ph.y, z: ph.z } });
      return true;
    }

    if (ph.state === 'plank_placed' && !ph.shutterClosed && p.activeTool === 'hammer') {
      if (this.ship.upgrades.nailGun) {
        ph.nails = 3;
        this.emit({ type: 'nailgun_shot', position: { x: ph.x, y: ph.y, z: ph.z } });
      } else {
        ph.nails += 1;
        this.emit({
          type: 'hammer_nail',
          nailIndex: ph.nails,
          position: { x: ph.x, y: ph.y, z: ph.z },
        });
      }
      if (ph.nails >= 3) {
        ph.state = 'intact';
        ph.nails = 0;
        ph.stateTime = 0;
        this.ship.leaksSealed += 1;
        this.emit({ type: 'plank_fixed', position: { x: ph.x, y: ph.y, z: ph.z } });
      }
      return true;
    }

    if (ph.state === 'cracked' && !ph.shutterClosed && p.activeTool === 'tar' && p.tarCharges > 0) {
      p.tarCharges -= 1;
      ph.state = 'intact';
      ph.nails = 0;
      ph.stateTime = 0;
      this.ship.leaksSealed += 1;
      this.emit({
        type: 'tar_seal',
        position: { x: ph.x, y: ph.y, z: ph.z },
        message: '🪟 ¡Ojo de buey sellado con brea!',
        severity: 'good',
      });
      return true;
    }

    ph.shutterClosed = !ph.shutterClosed;
    ph.shutterTimer = ph.shutterClosed ? 22 : 0;
    this.emit({ type: 'shutter_toggle', position: { x: ph.x, y: ph.y, z: ph.z } });
    if (ph.shutterClosed) {
      this.emit({
        type: 'toast',
        message: '🛡️ Contraventana cerrada (aguanta ~22s en oleaje).',
        severity: 'info',
      });
    }
    return true;
  }

  repairSailFromRigging(): boolean {
    this.emit({
      type: 'cant_act',
      message: '¡Sube a la Cofa de Vigía por los obenques para coser la vela!',
    });
    return false;
  }

  pullToSternLadder(): void {
    const p = this.player;
    p.x = 0;
    p.y = -0.35;
    p.z = 7.25;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.onBoardingLadder = null;
    p.inOcean = true;
  }

  scareDiveGull(): boolean {
    if (this.diveGull.active && !this.diveGull.scared) {
      this.diveGull.scared = true;
      this.diveGull.progress = 0;
      this.diveGull.featherBurstTimer = 1.9;
      this.emit({ type: 'gull_scare' });
      this.emit({
        type: 'toast',
        message: '🔔 ¡CLANG! ¡Espantaste a la gaviota a tiempo!',
        severity: 'good',
      });
      return true;
    }
    return false;
  }

  boardShipFromOcean(side?: -1 | 1): void {
    const p = this.player;
    p.inOcean = false;
    p.vy = 0;
    p.vx = 0;
    p.vz = 0;
    if (side) {
      p.x = side * 2.25;
      p.y = SHIP.deckY + 0.05;
      p.z = 1.8;
    } else {
      p.x = 0;
      p.y = SHIP.poopY + 0.05;
      p.z = 5.4;
    }
    this.emit({ type: 'board_ship' });
  }

  interactStation(id: string): boolean {
    const p = this.player;
    const s = this.ship;

    if (id === 'ship_bell') {
      s.bellRingTimer = 1.0;
      this.emit({ type: 'bell_ring' });
      this.scareDiveGull();
      return true;
    }

    if (id === 'helm') {
      if (p.carrying) {
        this.emit({ type: 'cant_act', message: 'Suelta lo que llevas [Q] antes de agarrar el timón.' });
        return false;
      }
      p.isTrimmingSail = false;
      p.isSteering = !p.isSteering;
      if (p.isSteering) {
        const helmZ = getStation('helm')?.z ?? 5.3;
        p.x = 0;
        p.z = Math.min(SHIP.deckMaxZ - 0.55, helmZ + 0.45);
        p.y = SHIP.poopY;
        p.yaw = 0;
        p.pitch = -0.05;
      }
      return true;
    }

    if (id === 'sail') {
      if (p.carrying) {
        this.emit({ type: 'cant_act', message: 'Suelta lo que llevas [Q] para manejar los aparejos.' });
        return false;
      }
      p.isSteering = false;
      p.isTrimmingSail = !p.isTrimmingSail;
      if (p.isTrimmingSail) {
        this.emit({ type: 'sail_trim' });
      }
      return true;
    }

    if (id === 'crows_nest_sail') {
      if (s.sailIntegrity >= 0.99) {
        this.emit({ type: 'cant_act', message: 'La vela está intacta por ahora.' });
        return false;
      }
      if (s.sailStitchCooldown > 0) return false;
      s.sailStitchCooldown = 0.28;
      s.sailIntegrity = Math.min(1, s.sailIntegrity + 0.1);
      const stitchStep = Math.min(4, Math.ceil(s.sailIntegrity * 4));
      this.emit({ type: 'sail_stitch', nailIndex: stitchStep });
      if (s.sailIntegrity >= 0.99) {
        s.sailIntegrity = 1;
        this.emit({
          type: 'sail_repair',
          message: '🪡 ¡Vela cosida a la perfección!',
          severity: 'good',
        });
      }
      return true;
    }

    if (id === 'cauldron') {
      if (p.carrying) {
        this.emit({ type: 'cant_act', message: 'Manos libres para usar el caldero.' });
        return false;
      }
      if (s.cauldronHeat < 0.3) {
        s.cauldronHeat = Math.min(1, s.cauldronHeat + 0.48);
        this.emit({ type: 'cauldron_stoke' });
        this.emit({ type: 'toast', message: '🔥 ¡Avivas las brasas del caldero!', severity: 'good' });
        return true;
      }
      p.activeTool = 'tar';
      p.tarCharges = p.maxTarCharges;
      s.cauldronHeat = Math.min(1, s.cauldronHeat + 0.12);
      this.emit({ type: 'tar_refill' });
      if (this.rand() < 0.25) {
        this.spillTarPuddle(-1.45, SHIP.deckY, 1.45 + (this.rand() - 0.5) * 0.5);
      } else {
        this.emit({ type: 'toast', message: `Brea caliente recargada (${p.maxTarCharges}/${p.maxTarCharges}).`, severity: 'good' });
      }
      return true;
    }

    if (id === 'plank_rack_deck') {
      if (p.carrying) return false;
      if (s.deckPlankStock < 1) {
        this.emit({ type: 'cant_act', message: 'Espera un segundo, preparando más tablas...' });
        return false;
      }
      s.deckPlankStock -= 1;
      p.carrying = { kind: 'plank' };
      this.emit({ type: 'plank_pickup' });
      return true;
    }

    if (id === 'plank_rack_hold') {
      if (p.carrying) return false;
      if (s.holdPlankStock < 1) {
        this.emit({ type: 'cant_act', message: 'Usa la trampilla de proa o espera más tablas.' });
        return false;
      }
      s.holdPlankStock -= 1;
      p.carrying = { kind: 'plank' };
      this.emit({ type: 'plank_pickup' });
      return true;
    }

    if (id === 'bilge_pump') {
      if (p.carrying) {
        this.emit({ type: 'cant_act', message: 'Suelta lo que llevas [Q] para bombear.' });
        return false;
      }
      if (s.pumpCooldown > 0) return false;

      if (s.pumpJammed) {
        const power = p.activeTool === 'hammer' || p.activeTool === 'crowbar' ? 2 : 1;
        s.pumpJamHits += power;
        this.emit({ type: 'hammer_nail', nailIndex: Math.min(3, s.pumpJamHits) });
        if (s.pumpJamHits >= 2) {
          s.pumpJammed = false;
          s.pumpStress = 0;
          s.pumpJamHits = 0;
          s.pumpCooldown = 0.4;
          this.emit({ type: 'pump_unjam' });
          this.emit({ type: 'toast', message: '¡Bomba desatascada!', severity: 'good' });
        } else {
          this.emit({ type: 'cant_act', message: '¡Casi! Dale otro golpe para limpiar las algas.' });
        }
        return true;
      }

      // Pump drains STERN hold (open watertight bulkhead to also drain bow!)
      if (s.waterStern < 0.01) {
        if (s.waterBow > 0.02 && !s.bulkheadOpen) {
          this.emit({
            type: 'cant_act',
            message: 'La bomba vacía Popa: abre el mamparo para drenar Proa.',
          });
        } else if (s.waterBow < 0.01) {
          this.emit({ type: 'cant_act', message: '¡La bodega está seca! No hace falta bombear.' });
        } else {
          s.waterBow = Math.max(0, s.waterBow - 0.04);
          s.pumpProgress = 1.0;
          s.pumpCooldown = 0.65;
          s.pumpStress += 1;
          this.emit({ type: 'pump_stroke' });
        }
        return true;
      }

      s.waterStern = Math.max(0, s.waterStern - 0.045);
      if (s.bulkheadOpen && s.waterBow > 0.01) {
        s.waterBow = Math.max(0, s.waterBow - 0.012);
      }
      s.pumpProgress = 1.0;
      s.pumpCooldown = 0.65;
      s.pumpStress += 1;
      this.emit({ type: 'pump_stroke' });
      if (s.pumpStress >= 8 && this.rand() < 0.55) {
        s.pumpJammed = true;
        s.pumpJamHits = 0;
        this.emit({ type: 'pump_jam' });
        this.emit({
          type: 'toast',
          message: '🌿 ¡La bomba se atascó con algas! Golpéala para limpiarla.',
          severity: 'warn',
        });
      }
      return true;
    }

    if (id === 'bulkhead_door') {
      s.bulkheadOpen = !s.bulkheadOpen;
      this.emit({ type: 'door_toggle' });
      this.emit({
        type: 'toast',
        message: s.bulkheadOpen
          ? 'Puerta estanca ABIERTA (el agua fluye).'
          : 'Puerta estanca CERRADA (compartimentos aislados).',
        severity: 'info',
      });
      return true;
    }

    if (id === 'bow_hatch') {
      s.hatchOpen = !s.hatchOpen;
      this.emit({ type: 'hatch_toggle' });
      this.emit({
        type: 'toast',
        message: s.hatchOpen
          ? 'Trampilla de proa ABIERTA.'
          : 'Trampilla de proa CERRADA (protege de la tormenta).',
        severity: 'info',
      });
      return true;
    }

    if (id === 'cargo_hoist') {
      s.hoistTarget = s.hoistTarget > 0.5 ? 0 : 1;
      this.emit({
        type: 'hoist_crank',
        message: s.hoistTarget > 0.5 ? '🪝 Subiendo la polea de carga...' : '🪝 Bajando la polea a la bodega...',
        severity: 'info',
      });
      return true;
    }

    if (id === 'coal_pile') {
      if (p.carrying) {
        this.emit({ type: 'cant_act', message: 'Suelta lo que llevas [Q] antes de palear carbón.' });
        return false;
      }
      p.carryingCoal = true;
      this.emit({
        type: 'coal_shovel',
        message: '🪨 Llevas carbón · Llévalo a la caldera.',
        severity: 'info',
      });
      return true;
    }

    if (id === 'coal_boiler') {
      if (!p.carryingCoal) {
        this.emit({ type: 'cant_act', message: 'Coge carbón primero en la pila de la izquierda.' });
        return false;
      }
      p.carryingCoal = false;
      s.boilerFuel = Math.min(1, s.boilerFuel + 0.42);
      s.boilerPressure = Math.min(1, s.boilerPressure + 0.12);
      this.emit({
        type: 'cauldron_stoke',
        message: '🔥 ¡Carbón echado! +35% velocidad mientras arde.',
        severity: 'good',
      });
      return true;
    }

    if (id === 'steam_valve') {
      s.boilerPressure = Math.max(0, s.boilerPressure - 0.55);
      this.emit({
        type: 'steam_vent',
        message: '💨 ¡Vapor liberado! Presión estabilizada.',
        severity: 'good',
      });
      return true;
    }

    if (id === 'bulkhead_lower') {
      s.bulkheadLowerOpen = !s.bulkheadLowerOpen;
      this.emit({ type: 'door_toggle' });
      this.emit({
        type: 'toast',
        message: s.bulkheadLowerOpen
          ? 'Puerta sala de máquinas ABIERTA.'
          : 'Puerta sala de máquinas CERRADA.',
        severity: 'info',
      });
      return true;
    }

    if (id === 'lifebuoy_rack') {
      return this.throwLifebuoy();
    }

    if (id === 'salvage_port' || id === 'salvage_starboard') {
      this.fishForPlanks(id === 'salvage_port' ? 'port' : 'starboard');
      return true;
    }

    if (id === 'cannon_port' || id === 'cannon_starboard') {
      return this.fireDeckCannon(id === 'cannon_port' ? -1 : 1);
    }

    if (id === 'lifeboat') {
      if (p.carrying?.kind === 'cargo' && p.carrying.cargoId) {
        const idx = this.cargo.findIndex((c) => c.id === p.carrying!.cargoId);
        if (idx !== -1) {
          const item = this.cargo[idx];
          const val = Math.round(item.value);
          s.lifeboatCargoCount += 1;
          s.lifeboatCargoValue += val;
          this.cargo.splice(idx, 1);
          p.carrying = null;
          this.emit({
            type: 'lifeboat_load',
            message: `🚣 ¡Carga asegurada en el bote salvavidas! (+$${val})`,
            severity: 'good',
          });
          return true;
        }
      }
      if (p.carrying) {
        this.emit({ type: 'cant_act', message: 'Solo puedes meter CAJAS DE CARGA en el bote salvavidas.' });
        return false;
      }
      if (s.lifeboatConfirmTimer > 0) {
        this.finishRun(false, 'evacuated');
        return true;
      }
      s.lifeboatConfirmTimer = 4.5;
      this.emit({
        type: 'toast',
        message: `🚣 Pulsa [E] otra vez en el bote para ¡EVACUAR! (Carga a bordo: $${s.lifeboatCargoValue})`,
        severity: 'warn',
      });
      return true;
    }

    return false;
  }

  tieHelmRope(): boolean {
    if (!this.player.isSteering) return false;
    this.ship.ropeAutopilotTimer = 12.0;
    this.player.isSteering = false;
    this.emit({ type: 'rope_tie' });
    this.emit({
      type: 'toast',
      message: '🪢 Timón atado 12s. ¡Aprovecha para bajar a reparar!',
      severity: 'good',
    });
    return true;
  }

  pickupProp(propId: string): boolean {
    if (this.player.carrying) return false;
    const idx = this.props.findIndex((x) => x.id === propId);
    if (idx === -1) return false;
    this.props.splice(idx, 1);
    this.player.carrying = { kind: 'plank' };
    this.emit({ type: 'plank_pickup' });
    return true;
  }

  pickupCargo(cargoId: string): boolean {
    if (this.player.carrying) return false;
    const item = this.cargo.find((c) => c.id === cargoId);
    if (!item || item.held) return false;
    item.held = true;
    this.player.carrying = { kind: 'cargo', cargoId: item.id };
    this.emit({ type: 'cargo_pickup' });
    return true;
  }

  dropOrThrowCarry(forward: Vec3, isThrow: boolean): boolean {
    const p = this.player;
    if (!p.carrying) return false;
    const speed = isThrow ? 8.2 : 1.8;
    const upBoost = isThrow ? 3.2 : 0.6;
    const spawnX = p.x + forward.x * 0.72;
    const spawnY = p.y + SHIP.playerEyeHeight - 0.32 + forward.y * 0.45;
    const spawnZ = p.z + forward.z * 0.72;

    if (p.carrying.kind === 'plank') {
      this.spawnLoosePlank(
        spawnX,
        spawnY,
        spawnZ,
        p.yaw,
        forward.x * speed,
        forward.y * speed + upBoost,
        forward.z * speed,
      );
    } else if (p.carrying.cargoId) {
      const c = this.cargo.find((item) => item.id === p.carrying!.cargoId);
      if (c) {
        c.held = false;
        c.x = spawnX;
        c.y = spawnY;
        c.z = spawnZ;
        c.vx = forward.x * (isThrow ? 6.2 : 1.5);
        c.vy = forward.y * (isThrow ? 5.0 : 0.5) + (isThrow ? 2.4 : 0.4);
        c.vz = forward.z * (isThrow ? 6.2 : 1.5);
        c.rotY = p.yaw;
      }
    }
    p.carrying = null;
    this.emit({ type: isThrow ? 'prop_throw' : 'prop_drop' });
    return true;
  }

  scoopWater(): boolean {
    const p = this.player;
    if (p.activeTool !== 'bucket' || p.bucketFull) return false;
    const comp = getCompartmentAt(p.z);
    const level = comp === 'hold_bow' ? this.ship.waterBow : this.ship.waterStern;
    if (level < 0.025) {
      this.emit({ type: 'cant_act', message: 'No hay agua suficiente en esta sala.' });
      return false;
    }
    const bailAmount = this.ship.upgrades.xlBucket ? 0.28 : 0.14;
    if (comp === 'hold_bow') this.ship.waterBow = Math.max(0, this.ship.waterBow - bailAmount);
    else this.ship.waterStern = Math.max(0, this.ship.waterStern - bailAmount);
    p.bucketFull = true;
    this.emit({ type: 'bucket_fill' });
    return true;
  }

  emptyBucket(): boolean {
    const p = this.player;
    if (p.activeTool !== 'bucket' || !p.bucketFull) return false;
    p.bucketFull = false;
    this.ship.splashFlash = 0.28;
    this.emit({ type: 'bucket_empty' });
    return true;
  }

  private finishRun(won: boolean, failReason: 'won' | 'sunk' | 'drowned' | 'evacuated'): void {
    this.phase = won ? 'won' : 'sunk';
    this.player.isSteering = false;
    this.player.isTrimmingSail = false;
    this.player.spyglassZoom = false;
    this.player.onShroudSide = 0;
    this.player.onBoardingLadder = null;
    const s = this.ship;
    const zone = ZONE_CATALOG[s.zoneId] || ZONE_CATALOG.costa;
    const cargoRatio = s.cargoMaxValue > 0 ? s.cargoValue / s.cargoMaxValue : 0;
    const bonusGold = won
      ? Math.round((300 + s.reefsDodged * 35 + s.leaksSealed * 30 - s.reefsHit * 50) * getActiveShipDef().rewardMult)
      : 0;
    const totalGold =
      failReason === 'evacuated'
        ? Math.max(0, Math.round(s.gold + s.lifeboatCargoValue))
        : Math.max(0, Math.round(s.gold + (won ? s.cargoValue + bonusGold : 0)));
    let rank: 'S' | 'A' | 'B' | 'C' = 'C';
    if (won) {
      if (cargoRatio >= 0.85 && s.reefsHit === 0) rank = 'S';
      else if (cargoRatio >= 0.65 && s.reefsHit <= 1) rank = 'A';
      else if (cargoRatio >= 0.4) rank = 'B';
    } else if (failReason === 'evacuated') {
      rank = s.lifeboatCargoValue >= 600 ? 'B' : 'C';
    }
    this.summary = {
      won,
      failReason,
      rank,
      elapsedTime: s.elapsedTime,
      distance: Math.round(s.distance),
      cargoValue: s.cargoValue,
      cargoMaxValue: s.cargoMaxValue,
      leaksSealed: s.leaksSealed,
      reefsDodged: s.reefsDodged,
      reefsHit: s.reefsHit,
      bonusGold: Math.max(0, bonusGold),
      totalGold,
      legsCompleted: won ? s.totalLegs : s.legIndex,
      zoneName: zone.name,
      lifeboatCargoValue: s.lifeboatCargoValue,
    };
    this.emit({
      type: won
        ? 'victory'
        : failReason === 'evacuated'
          ? 'lifeboat_evacuate'
          : failReason === 'drowned'
            ? 'drowned'
            : 'sunk',
    });
  }

  // --- Multiplayer Host/Client Sync & Authoritative RPC Handlers (v0.2) ---

  applyRemoteCrewInputs(steerSum: number, trimSum: number, dt: number): void {
    if (Math.abs(steerSum) > 0.01 && !this.player.isSteering) {
      this.ship.ropeAutopilotTimer = 0;
      this.ship.helmAngle = Math.max(
        -1,
        Math.min(1, this.ship.helmAngle + steerSum * dt * 2.1),
      );
    }
    if (Math.abs(trimSum) > 0.01 && !this.player.isTrimmingSail) {
      this.ship.sailAngle = Math.max(
        -1,
        Math.min(1, this.ship.sailAngle + trimSum * dt * 1.35),
      );
    }
  }

  /**
   * Client-side local oxygen tick (runs smoothly on client even while Host owns ship physics).
   */
  updateClientOxygen(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    const p = this.player;
    if (this.phase !== 'playing') return;
    p.ragdollTimer = Math.max(0, p.ragdollTimer - dt);
    p.slipCooldown = Math.max(0, p.slipCooldown - dt);
    p.shoveCooldown = Math.max(0, p.shoveCooldown - dt);
    p.hornCooldown = Math.max(0, p.hornCooldown - dt);
    if (p.emoteTimer > 0) {
      p.emoteTimer = Math.max(0, p.emoteTimer - dt);
      if (p.emoteTimer <= 0) p.activeEmote = null;
    }
    this.updateTarPuddles(dt);
    if (p.submergedCamera) {
      p.oxygen = Math.max(0, p.oxygen - 10.5 * dt);
      if (p.oxygen <= 0) {
        p.drownTimer = Math.min(1, p.drownTimer + dt / 4.2);
        this.drownTickAccum += dt;
        if (this.drownTickAccum >= 0.95) {
          this.drownTickAccum = 0;
          this.emit({ type: 'drown_tick' });
        }
        if (p.drownTimer >= 1) {
          p.x = -0.85;
          p.y = SHIP.deckY + 0.05;
          p.z = 2.6;
          p.vx = 0;
          p.vy = 0;
          p.vz = 0;
          p.oxygen = 50;
          p.drownTimer = 0;
          p.carrying = null;
          this.emit({
            type: 'breath_gasp',
            message: '🫧 ¡Casi te ahogas! Te sacaron a rastras a cubierta.',
            severity: 'warn',
          });
        }
      }
      this.wasSubmerged = true;
    } else {
      if (this.wasSubmerged && p.oxygen < 75) {
        this.emit({ type: 'breath_gasp' });
      }
      this.wasSubmerged = false;
      this.drownTickAccum = 0;
      const oxyRecover = this.ship.upgrades.coffeeBuff ? 76 : 38;
      p.oxygen = Math.min(100, p.oxygen + oxyRecover * dt);
      p.drownTimer = Math.max(0, p.drownTimer - dt * 1.5);
    }
  }

  getNetWorldState(): NetWorldState {
    return {
      shipId: this.ship.shipId,
      phase: this.phase,
      ship: { ...this.ship },
      damage: this.damageSlots.map((d) => ({ id: d.id, state: d.state, nails: d.nails })),
      portholes: this.portholes.map((ph) => ({
        id: ph.id,
        state: ph.state,
        nails: ph.nails,
        shutterClosed: ph.shutterClosed,
        shutterTimer: ph.shutterTimer,
      })),
      cargo: this.cargo.map((c) => ({ ...c })),
      props: this.props.map((pr) => ({ ...pr })),
      reefs: this.reefs.map((r) => ({ ...r })),
      diveGull: { ...this.diveGull },
      rogueWave: { ...this.rogueWave },
      rats: this.rats.map((r) => ({ ...r })),
      tentacle: { ...this.tentacle },
      fires: this.fires.map((f) => ({ ...f })),
      monkey: { ...this.monkey },
      tarPuddles: this.tarPuddles.map((pd) => ({ ...pd })),
      swordfish: { ...this.swordfish },
      boltPop: { ...this.boltPop },
      crab: { ...this.crab },
      whale: { ...this.whale },
      fogBank: { ...this.fogBank },
      pirateShip: { ...this.pirateShip },
      projectiles: this.projectiles.map((pr) => ({ ...pr })),
      lifebuoy: { ...this.lifebuoy },
      summary: this.summary ? { ...this.summary } : null,
      playerCount: this.playerCount,
    };
  }

  applyNetWorldState(state: NetWorldState, _dt: number): void {
    this.phase = state.phase;
    this.playerCount = state.playerCount || 1;
    Object.assign(this.ship, state.ship);
    if (state.ship?.upgrades?.extraTar) {
      this.player.maxTarCharges = 6;
    }
    this.summary = state.summary;
    this.diveGull = state.diveGull;
    this.rogueWave = state.rogueWave;
    this.rats = state.rats.map((r) => ({ ...r }));
    this.tentacle = state.tentacle;
    this.fires = state.fires.map((f) => ({ ...f }));
    if (state.monkey) this.monkey = { ...state.monkey };
    if (state.tarPuddles) this.tarPuddles = state.tarPuddles.map((pd) => ({ ...pd }));
    if (state.swordfish) this.swordfish = { ...state.swordfish };
    if (state.boltPop) this.boltPop = { ...state.boltPop };
    if (state.crab) this.crab = { ...state.crab };
    if (state.whale) this.whale = { ...state.whale };
    if (state.fogBank) this.fogBank = { ...state.fogBank };
    if (state.pirateShip) this.pirateShip = { ...state.pirateShip };
    if (state.projectiles) this.projectiles = state.projectiles.map((pr) => ({ ...pr }));
    if (state.lifebuoy) this.lifebuoy = { ...state.lifebuoy };

    const dMap = new Map(state.damage.map((d) => [d.id, d]));
    for (const slot of this.damageSlots) {
      const next = dMap.get(slot.id);
      if (next) {
        slot.state = next.state;
        slot.nails = next.nails;
      }
    }

    const pMap = new Map(state.portholes.map((ph) => [ph.id, ph]));
    for (const ph of this.portholes) {
      const next = pMap.get(ph.id);
      if (next) {
        ph.state = next.state;
        ph.nails = next.nails;
        ph.shutterClosed = next.shutterClosed;
        ph.shutterTimer = next.shutterTimer;
      }
    }

    this.cargo = state.cargo.map((c) => ({ ...c }));
    this.props = state.props.map((pr) => ({ ...pr }));
    this.reefs = state.reefs.map((r) => ({ ...r }));
  }

  executeRemoteAction(action: ClientActionMsg): HostReplyMsg | null {
    const s = this.ship;

    if (action.type === 'interactDamage') {
      const slot = this.damageSlots.find((d) => d.id === action.slotId);
      if (!slot || slot.state === 'intact') return null;

      if (action.carrying === 'plank' && slot.state === 'hole') {
        slot.state = 'plank_placed';
        slot.nails = 0;
        slot.stateTime = 0;
        this.emit({ type: 'plank_place', position: { x: slot.x, y: slot.y, z: slot.z } });
        return { type: 'consumeCarry' };
      }
      if (slot.state === 'crack' && action.activeTool === 'tar' && action.tarCharges > 0) {
        slot.state = 'intact';
        slot.nails = 0;
        slot.stateTime = 0;
        s.leaksSealed += 1;
        this.emit({ type: 'tar_seal', position: { x: slot.x, y: slot.y, z: slot.z } });
        return { type: 'setTar', charges: Math.max(0, action.tarCharges - 1) };
      }
      if (slot.state === 'rotten' && action.activeTool === 'crowbar') {
        slot.state = 'hole';
        slot.stateTime = 0;
        s.cameraShake = Math.max(s.cameraShake, 0.35);
        this.emit({ type: 'crowbar_rip', position: { x: slot.x, y: slot.y, z: slot.z } });
        return { type: 'pushback', vx: -slot.side * 6.8, vy: 1.6, shake: 0.45, splash: 0.65 };
      }
      if (slot.state === 'plank_placed' && action.activeTool === 'hammer') {
        if (s.upgrades.nailGun) {
          slot.nails = 3;
          this.emit({ type: 'nailgun_shot' });
        } else {
          slot.nails += 1;
          this.emit({ type: 'hammer_nail', nailIndex: slot.nails });
        }
        if (slot.nails >= 3) {
          slot.state = 'intact';
          slot.nails = 0;
          slot.stateTime = 0;
          s.leaksSealed += 1;
          this.emit({ type: 'plank_fixed' });
        }
      }
      return null;
    }

    if (action.type === 'interactPorthole') {
      const ph = this.portholes.find((x) => x.id === action.portholeId);
      if (!ph) return null;
      if (action.carrying === 'plank' && ph.state === 'shattered' && !ph.shutterClosed) {
        ph.state = 'plank_placed';
        ph.nails = 0;
        ph.stateTime = 0;
        this.emit({ type: 'plank_place' });
        return { type: 'consumeCarry' };
      }
      if (ph.state === 'plank_placed' && !ph.shutterClosed && action.activeTool === 'hammer') {
        if (s.upgrades.nailGun) {
          ph.nails = 3;
          this.emit({ type: 'nailgun_shot' });
        } else {
          ph.nails += 1;
          this.emit({ type: 'hammer_nail', nailIndex: ph.nails });
        }
        if (ph.nails >= 3) {
          ph.state = 'intact';
          ph.nails = 0;
          ph.stateTime = 0;
          s.leaksSealed += 1;
          this.emit({ type: 'plank_fixed' });
        }
        return null;
      }
      if (ph.state === 'cracked' && !ph.shutterClosed && action.activeTool === 'tar' && action.tarCharges > 0) {
        ph.state = 'intact';
        ph.nails = 0;
        ph.stateTime = 0;
        s.leaksSealed += 1;
        this.emit({ type: 'tar_seal' });
        return { type: 'setTar', charges: Math.max(0, action.tarCharges - 1) };
      }
      ph.shutterClosed = !ph.shutterClosed;
      ph.shutterTimer = ph.shutterClosed ? 22 : 0;
      this.emit({ type: 'shutter_toggle' });
      return null;
    }

    if (action.type === 'interactStation') {
      const id = action.stationId;
      if (id === 'ship_bell') {
        s.bellRingTimer = 1.0;
        this.emit({ type: 'bell_ring' });
        this.scareDiveGull();
      } else if (id === 'crows_nest_sail') {
        this.interactStation('crows_nest_sail');
      } else if (id === 'cauldron' && !action.carrying) {
        if (s.cauldronHeat < 0.3) {
          s.cauldronHeat = Math.min(1, s.cauldronHeat + 0.48);
          this.emit({ type: 'cauldron_stoke' });
        } else {
          s.cauldronHeat = Math.min(1, s.cauldronHeat + 0.12);
          this.emit({ type: 'tar_refill' });
          return { type: 'setTar', charges: s.upgrades.extraTar ? 6 : 3 };
        }
      } else if (id === 'plank_rack_deck' && !action.carrying && s.deckPlankStock >= 1) {
        s.deckPlankStock -= 1;
        this.emit({ type: 'plank_pickup' });
        return { type: 'grantCarry', kind: 'plank' };
      } else if (id === 'plank_rack_hold' && !action.carrying && s.holdPlankStock >= 1) {
        s.holdPlankStock -= 1;
        this.emit({ type: 'plank_pickup' });
        return { type: 'grantCarry', kind: 'plank' };
      } else if (id === 'bilge_pump' && !action.carrying && s.pumpCooldown <= 0) {
        if (s.pumpJammed) {
          const power = action.activeTool === 'hammer' || action.activeTool === 'crowbar' ? 2 : 1;
          s.pumpJamHits += power;
          if (s.pumpJamHits >= 2) {
            s.pumpJammed = false;
            s.pumpStress = 0;
            s.pumpJamHits = 0;
            s.pumpCooldown = 0.4;
            this.emit({ type: 'pump_unjam' });
          } else {
            this.emit({ type: 'hammer_nail', nailIndex: 1 });
          }
        } else if (s.waterStern >= 0.01) {
          s.waterStern = Math.max(0, s.waterStern - 0.045);
          if (s.bulkheadOpen && s.waterBow > 0.01) s.waterBow = Math.max(0, s.waterBow - 0.012);
          s.pumpProgress = 1.0;
          s.pumpCooldown = 0.65;
          s.pumpStress += 1;
          this.emit({ type: 'pump_stroke' });
          if (s.pumpStress >= 8 && this.rand() < 0.55) {
            s.pumpJammed = true;
            s.pumpJamHits = 0;
            this.emit({ type: 'pump_jam' });
          }
        } else if (s.bulkheadOpen && s.waterBow > 0.01) {
          s.waterBow = Math.max(0, s.waterBow - 0.04);
          s.pumpProgress = 1.0;
          s.pumpCooldown = 0.65;
          this.emit({ type: 'pump_stroke' });
        }
      } else if (id === 'bulkhead_door') {
        s.bulkheadOpen = !s.bulkheadOpen;
        this.emit({ type: 'door_toggle' });
      } else if (id === 'bow_hatch') {
        s.hatchOpen = !s.hatchOpen;
        this.emit({ type: 'hatch_toggle' });
      } else if (id === 'cargo_hoist') {
        s.hoistTarget = s.hoistTarget > 0.5 ? 0 : 1;
        this.emit({ type: 'hoist_crank' });
      } else if (id === 'coal_pile' && !action.carrying) {
        this.emit({ type: 'coal_shovel' });
        return { type: 'setCoal', hasCoal: true };
      } else if (id === 'coal_boiler') {
        s.boilerFuel = Math.min(1, s.boilerFuel + 0.42);
        s.boilerPressure = Math.min(1, s.boilerPressure + 0.12);
        this.emit({ type: 'cauldron_stoke' });
        return { type: 'setCoal', hasCoal: false };
      } else if (id === 'steam_valve') {
        s.boilerPressure = Math.max(0, s.boilerPressure - 0.55);
        this.emit({ type: 'steam_vent' });
      } else if (id === 'bulkhead_lower') {
        s.bulkheadLowerOpen = !s.bulkheadLowerOpen;
        this.emit({ type: 'door_toggle' });
      } else if (id === 'lifebuoy_rack') {
        this.throwLifebuoy();
      } else if (id === 'salvage_port' || id === 'salvage_starboard') {
        const isPort = id === 'salvage_port';
        if ((isPort ? s.fishingAnimPort : s.fishingAnimStbd) > 0.1) return null;
        if (isPort) s.fishingAnimPort = 1.35;
        else s.fishingAnimStbd = 1.35;
        this.emit({ type: 'fish_cast' });
        if (this.rand() < 0.18) s.gold += 65;
        if (!action.carrying) {
          s.deckPlankStock = Math.min(14, s.deckPlankStock + 1);
          this.emit({ type: 'fish_catch', message: '🎣 ¡Pescaste 2 tablas!', severity: 'good' });
          return { type: 'grantCarry', kind: 'plank' };
        }
        s.deckPlankStock = Math.min(14, s.deckPlankStock + 2);
        this.emit({ type: 'fish_catch', message: '🎣 ¡+2 tablas a la pila!', severity: 'good' });
      } else if (id === 'cannon_port' || id === 'cannon_starboard') {
        this.fireDeckCannon(id === 'cannon_port' ? -1 : 1);
      } else if (id === 'lifeboat') {
        if (action.carrying === 'cargo' && action.cargoId) {
          const idx = this.cargo.findIndex((c) => c.id === action.cargoId);
          if (idx !== -1) {
            const val = Math.round(this.cargo[idx].value);
            s.lifeboatCargoCount += 1;
            s.lifeboatCargoValue += val;
            this.cargo.splice(idx, 1);
            this.emit({
              type: 'lifeboat_load',
              message: `🚣 ¡Carga asegurada en el bote salvavidas! (+$${val})`,
              severity: 'good',
            });
            return { type: 'consumeCarry' };
          }
        } else if (!action.carrying) {
          if (s.lifeboatConfirmTimer > 0) {
            this.finishRun(false, 'evacuated');
          } else {
            s.lifeboatConfirmTimer = 4.5;
            this.emit({
              type: 'toast',
              message: `🚣 Pulsa [E] otra vez en el bote para ¡EVACUAR! (Carga: $${s.lifeboatCargoValue})`,
              severity: 'warn',
            });
          }
        }
      }
      return null;
    }

    if (action.type === 'buyUpgrade') {
      this.buyUpgrade(action.upgradeId);
      return null;
    }

    if (action.type === 'hitRat') {
      this.hitRat(action.ratId);
      return null;
    }

    if (action.type === 'hitTentacle') {
      this.hitTentacle();
      return null;
    }

    if (action.type === 'extinguishFire') {
      const idx = this.fires.findIndex((f) => f.id === action.fireId);
      if (idx === -1) return null;
      if (action.useBucket) {
        this.fires.splice(idx, 1);
        this.emit({ type: 'fire_extinguish' });
        return { type: 'setBucket', full: false };
      }
      this.fires[idx].hits += 1;
      if (this.fires[idx].hits >= this.fires[idx].maxHits) {
        this.fires.splice(idx, 1);
        this.emit({ type: 'fire_extinguish' });
      } else {
        this.emit({ type: 'hammer_nail', nailIndex: this.fires[idx].hits });
      }
      return null;
    }

    if (action.type === 'throwLifebuoy') {
      this.throwLifebuoy();
      return null;
    }

    if (action.type === 'spillTar') {
      this.spillTarPuddle(action.x, action.y, action.z);
      return null;
    }

    if (action.type === 'honkHorn') {
      this.honkShipHorn();
      return null;
    }

    if (action.type === 'hitSwordfish') {
      this.hitSwordfish();
      return null;
    }

    if (action.type === 'fixBolt') {
      this.fixBolt();
      return null;
    }

    if (action.type === 'hitCrab') {
      this.hitCrab();
      return null;
    }

    if (action.type === 'pickupProp' && !action.carrying) {
      const idx = this.props.findIndex((x) => x.id === action.propId);
      if (idx === -1) return null;
      this.props.splice(idx, 1);
      this.emit({ type: 'plank_pickup' });
      return { type: 'grantCarry', kind: 'plank' };
    }

    if (action.type === 'pickupCargo' && !action.carrying) {
      const item = this.cargo.find((c) => c.id === action.cargoId);
      if (!item || item.held) return null;
      item.held = true;
      this.emit({ type: 'cargo_pickup' });
      return { type: 'grantCarry', kind: 'cargo', cargoId: item.id };
    }

    if (action.type === 'dropOrThrowCarry') {
      const speed = action.isThrow ? 8.2 : 1.8;
      const upBoost = action.isThrow ? 3.2 : 0.6;
      const spawnX = action.pos.x + action.forward.x * 0.72;
      const spawnY = action.pos.y + SHIP.playerEyeHeight - 0.32 + action.forward.y * 0.45;
      const spawnZ = action.pos.z + action.forward.z * 0.72;

      if (action.carrying === 'plank') {
        this.spawnLoosePlank(
          spawnX,
          spawnY,
          spawnZ,
          action.yaw,
          action.forward.x * speed,
          action.forward.y * speed + upBoost,
          action.forward.z * speed,
        );
      } else if (action.cargoId) {
        const c = this.cargo.find((item) => item.id === action.cargoId);
        if (c) {
          c.held = false;
          c.x = spawnX;
          c.y = spawnY;
          c.z = spawnZ;
          c.vx = action.forward.x * (action.isThrow ? 6.2 : 1.5);
          c.vy = action.forward.y * (action.isThrow ? 5.0 : 0.5) + (action.isThrow ? 2.4 : 0.4);
          c.vz = action.forward.z * (action.isThrow ? 6.2 : 1.5);
          c.rotY = action.yaw;
        }
      }
      this.emit({ type: action.isThrow ? 'prop_throw' : 'prop_drop' });
      return { type: 'consumeCarry' };
    }

    if (action.type === 'scoopWater') {
      const comp = getCompartmentAt(action.z);
      const lvl = comp === 'hold_bow' ? s.waterBow : s.waterStern;
      if (lvl < 0.025) return null;
      const bailAmount = s.upgrades.xlBucket ? 0.28 : 0.14;
      if (comp === 'hold_bow') s.waterBow = Math.max(0, s.waterBow - bailAmount);
      else s.waterStern = Math.max(0, s.waterStern - bailAmount);
      this.emit({ type: 'bucket_fill' });
      return { type: 'setBucket', full: true };
    }

    if (action.type === 'emptyBucket') {
      this.emit({ type: 'bucket_empty' });
      return { type: 'setBucket', full: false };
    }

    if (action.type === 'tieHelmRope') {
      s.ropeAutopilotTimer = 12.0;
      this.emit({
        type: 'rope_tie',
        message: '🪢 Timón atado 12s.',
        severity: 'good',
      });
      return null;
    }

    if (action.type === 'scareDiveGull') {
      this.scareDiveGull();
      return null;
    }

    return null;
  }
}
