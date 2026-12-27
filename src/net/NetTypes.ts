import {
  BoltPopState,
  CannonballProj,
  CargoItem,
  CarryKind,
  CrabState,
  DamageState,
  DiveGullState,
  EmoteId,
  FireSpot,
  FogBankState,
  GamePhase,
  HatId,
  LifebuoyState,
  LooseProp,
  MonkeyState,
  MustacheId,
  PirateShipState,
  PortholeState,
  RatEntity,
  ReefObstacle,
  RogueWaveState,
  RunSummary,
  ShipId,
  ShipMetrics,
  SimEvent,
  SwordfishState,
  TarPuddle,
  TentacleState,
  ToolId,
  UpgradeId,
  Vec3,
  WhaleState,
} from '../game/types';

export type NetMode = 'solo' | 'host' | 'client';

export const RAINCOAT_COLORS = [
  { hex: '#f7b731', label: 'Amarillo' },
  { hex: '#e64833', label: 'Coral' },
  { hex: '#1ec8c8', label: 'Turquesa' },
  { hex: '#38b86d', label: 'Verde' },
  { hex: '#9b59b6', label: 'Morado' },
] as const;

export const HAT_OPTIONS: { id: HatId; icon: string; label: string }[] = [
  { id: 'cap', icon: '🧢', label: 'Gorro' },
  { id: 'captain', icon: '🏴‍☠️', label: 'Capitán' },
  { id: 'bucket_hat', icon: '🪣', label: 'Cubo' },
  { id: 'fish', icon: '🐟', label: 'Pez' },
  { id: 'crown', icon: '👑', label: 'Corona' },
];

export const MUSTACHE_OPTIONS: { id: MustacheId; icon: string; label: string }[] = [
  { id: 'none', icon: '—', label: 'Sin' },
  { id: 'walrus', icon: '🧔', label: 'Morsa' },
  { id: 'handlebar', icon: '🎩', label: 'Bigote' },
  { id: 'beard', icon: '⚓', label: 'Barba' },
];

export interface PeerProfile {
  id: string;
  name: string;
  color: string;
  hat: HatId;
  mustache: MustacheId;
  isHost: boolean;
  micActive: boolean;
}

export interface RemotePlayerPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  tool: ToolId;
  carryKind: CarryKind | null;
  carryColor: number;
  bucketFull: boolean;
  actionPulse: number;
  submerged: boolean;
  inOcean: boolean;
  climbing: boolean;
  speaking: number;
  steerInput: number;
  trimInput: number;
  isSteering: boolean;
  isTrimmingSail: boolean;
  emote: EmoteId | null;
  emoteTimer: number;
  ragdoll: number;
}

export interface CompactDamageState {
  id: string;
  state: DamageState;
  nails: number;
}

export interface CompactPortholeState {
  id: string;
  state: PortholeState;
  nails: number;
  shutterClosed: boolean;
  shutterTimer: number;
}

export interface NetWorldState {
  shipId: ShipId;
  phase: GamePhase;
  ship: ShipMetrics;
  damage: CompactDamageState[];
  portholes: CompactPortholeState[];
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
  playerCount: number;
}

export type ClientActionMsg =
  | { type: 'interactDamage'; slotId: string; activeTool: ToolId; carrying: CarryKind | null; tarCharges: number }
  | { type: 'interactPorthole'; portholeId: string; activeTool: ToolId; carrying: CarryKind | null; tarCharges: number }
  | { type: 'interactStation'; stationId: string; activeTool: ToolId; carrying: CarryKind | null; cargoId?: string }
  | { type: 'buyUpgrade'; upgradeId: UpgradeId }
  | { type: 'pickupProp'; propId: string; carrying: CarryKind | null }
  | { type: 'pickupCargo'; cargoId: string; carrying: CarryKind | null }
  | {
      type: 'dropOrThrowCarry';
      carrying: CarryKind;
      cargoId?: string;
      pos: Vec3;
      yaw: number;
      forward: Vec3;
      isThrow: boolean;
    }
  | { type: 'scoopWater'; z: number }
  | { type: 'emptyBucket' }
  | { type: 'tieHelmRope' }
  | { type: 'scareDiveGull' }
  | { type: 'repairSailHint' }
  | { type: 'hitRat'; ratId: string }
  | { type: 'hitTentacle' }
  | { type: 'extinguishFire'; fireId: string; useBucket: boolean }
  | { type: 'throwLifebuoy' }
  | { type: 'spillTar'; x: number; y: number; z: number }
  | { type: 'shovePeer'; targetPeerId: string; dirX: number; dirZ: number; byName: string }
  | { type: 'honkHorn' }
  | { type: 'hitSwordfish' }
  | { type: 'fixBolt' }
  | { type: 'hitCrab' };

export type HostReplyMsg =
  | { type: 'grantCarry'; kind: CarryKind; cargoId?: string }
  | { type: 'consumeCarry' }
  | { type: 'setTar'; charges: number }
  | { type: 'setBucket'; full: boolean }
  | { type: 'setCoal'; hasCoal: boolean }
  | { type: 'rescueReel'; x: number; y: number; z: number }
  | { type: 'shoved'; vx: number; vy: number; vz: number; byName: string }
  | { type: 'pushback'; vx: number; vy: number; shake: number; splash: number };

export interface NetEventBatch {
  events: SimEvent[];
}
