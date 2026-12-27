import { CompartmentId, DamageSlot, PortholeSlot, ShipId, ShipMetrics, StationId, Vec3 } from './types';

export interface StationDef {
  id: StationId;
  label: string;
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface Rect2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface CargoShelfDef extends Rect2D {
  id: string;
  compartment: CompartmentId;
  floorY: number;
  topY: number;
}

export interface HullBayDef {
  index: number;
  minZ: number;
  maxZ: number;
  centerZ: number;
  lengthZ: number;
  compartment: CompartmentId;
}

export interface BoardingLadderDef {
  id: 'stern' | 'port' | 'starboard';
  ladderX: number;
  ladderZ: number;
  climbX: number;
  climbZ: number;
  bottomY: number;
  topY: number;
  dismountX: number;
  dismountY: number;
  dismountZ: number;
}

export interface ShipStairDef {
  minX: number;
  maxX: number;
  openingMinZ: number;
  openingMaxZ: number;
  bottomZ: number;
  topZ: number;
}

export interface ShipDefinition {
  id: ShipId;
  name: string;
  icon: string;
  tagline: string;
  floors: 1 | 2 | 3;
  hasHold: boolean;
  hasLowerDeck: boolean;
  hasHoist: boolean;
  hasBoiler: boolean;
  hasSail: boolean;
  cargoCount: number;
  rewardMult: number;
  speedMult: number;
  turnMult: number;
  oceanY: number;
  hullHalfW: number;
  hullMinZ: number;
  hullMaxZ: number;
  bowStartZ: number;
  // Layout bounds
  engineFloorY: number;
  holdFloorY: number;
  holdCeilingY: number;
  holdMinX: number;
  holdMaxX: number;
  holdMinZ: number;
  holdMaxZ: number;
  holdMaxWaterHeight: number;
  deckY: number;
  deckMinX: number;
  deckMaxX: number;
  deckMinZ: number;
  deckMaxZ: number;
  bowTipZ: number;
  mastX: number;
  mastZ: number;
  crowsNestY: number;
  crowsNestRadius: number;
  shroudBottomX: number;
  shroudTopX: number;
  shroudBottomZ: number;
  shroudTopZ: number;
  poopY: number;
  poopStartZ: number;
  poopRampStartZ: number;
  bulkheadZ: number;
  bulkheadHalfThick: number;
  doorHalfWidth: number;
  doorTopY: number;
  hullWallX: number;
  hullPlankThick: number;
  damageRowMinY: number;
  damageRowMaxY: number;
  portholeRowMinY: number;
  portholeRowMaxY: number;
  stair: ShipStairDef;
  lowerStair: ShipStairDef | null;
  hatch: Rect2D;
  ribPositions: number[];
  shelves: CargoShelfDef[];
  damageSpecs: { bayIndex: number; side: -1 | 1; y?: number }[];
  portholeSpecs: { bayIndex: number; side: -1 | 1 }[];
}

export const SHIP_CATALOG: Record<ShipId, ShipDefinition> = {
  chalupa: {
    id: 'chalupa',
    name: 'Chalupa Podrida',
    icon: '🚣',
    tagline: '1 piso · 2 cajas · x1.0 oro',
    floors: 1,
    hasHold: false,
    hasLowerDeck: false,
    hasHoist: false,
    hasBoiler: false,
    hasSail: true,
    cargoCount: 2,
    rewardMult: 1.0,
    speedMult: 1.24,
    turnMult: 1.32,
    oceanY: 1.25,
    hullHalfW: 2.34,
    hullMinZ: -6.85,
    hullMaxZ: 4.85,
    bowStartZ: -4.8,
    engineFloorY: 1.65,
    holdFloorY: 1.65,
    holdCeilingY: 4.5,
    holdMinX: -2.18,
    holdMaxX: 2.18,
    holdMinZ: -4.75,
    holdMaxZ: 4.75,
    holdMaxWaterHeight: 1.32,
    deckY: 1.65,
    deckMinX: -2.42,
    deckMaxX: 2.42,
    deckMinZ: -5.1,
    deckMaxZ: 5.1,
    bowTipZ: -7.3,
    mastX: 0,
    mastZ: -0.25,
    crowsNestY: 6.95,
    crowsNestRadius: 1.05,
    shroudBottomX: 2.18,
    shroudTopX: 0.85,
    shroudBottomZ: 0.45,
    shroudTopZ: -0.05,
    poopY: 2.25,
    poopStartZ: 3.35,
    poopRampStartZ: 2.85,
    bulkheadZ: 0.0,
    bulkheadHalfThick: 0.14,
    doorHalfWidth: 0.78,
    doorTopY: 2.15,
    hullWallX: 2.34,
    hullPlankThick: 0.2,
    damageRowMinY: 1.72,
    damageRowMaxY: 2.22,
    portholeRowMinY: 2.28,
    portholeRowMaxY: 2.6,
    stair: { minX: 99, maxX: 99, openingMinZ: 99, openingMaxZ: 99, bottomZ: 99, topZ: 99 },
    lowerStair: null,
    hatch: { minX: 99, maxX: 99, minZ: 99, maxZ: 99 },
    ribPositions: [-4.6, -2.3, 0.0, 2.3, 4.6],
    shelves: [
      { id: 'shelf_bow', compartment: 'hold_bow', minX: -1.15, maxX: 1.15, minZ: -4.75, maxZ: -3.85, floorY: 1.65, topY: 2.25 },
    ],
    damageSpecs: [
      { bayIndex: 0, side: -1 },
      { bayIndex: 0, side: 1 },
      { bayIndex: 1, side: -1 },
      { bayIndex: 1, side: 1 },
      { bayIndex: 2, side: -1 },
      { bayIndex: 2, side: 1 },
    ],
    portholeSpecs: [],
  },
  mercante: {
    id: 'mercante',
    name: 'El Mercante',
    icon: '⛵',
    tagline: '2 pisos · 4 cajas · x1.35 oro',
    floors: 2,
    hasHold: true,
    hasLowerDeck: false,
    hasHoist: true,
    hasBoiler: false,
    hasSail: true,
    cargoCount: 4,
    rewardMult: 1.35,
    speedMult: 1.0,
    turnMult: 1.0,
    oceanY: 0.62,
    hullHalfW: 2.86,
    hullMinZ: -8.45,
    hullMaxZ: 6.08,
    bowStartZ: -6.05,
    engineFloorY: 0.0,
    holdFloorY: 0.0,
    holdCeilingY: 2.85,
    holdMinX: -2.72,
    holdMaxX: 2.72,
    holdMinZ: -5.8,
    holdMaxZ: 5.8,
    holdMaxWaterHeight: 2.48,
    deckY: 3.0,
    deckMinX: -2.95,
    deckMaxX: 2.95,
    deckMinZ: -6.5,
    deckMaxZ: 6.5,
    bowTipZ: -9.15,
    mastX: 0,
    mastZ: -0.35,
    crowsNestY: 9.05,
    crowsNestRadius: 1.18,
    shroudBottomX: 2.72,
    shroudTopX: 0.95,
    shroudBottomZ: 0.45,
    shroudTopZ: -0.12,
    poopY: 3.6,
    poopStartZ: 4.2,
    poopRampStartZ: 3.65,
    bulkheadZ: 0.0,
    bulkheadHalfThick: 0.14,
    doorHalfWidth: 0.78,
    doorTopY: 2.15,
    hullWallX: 2.86,
    hullPlankThick: 0.22,
    damageRowMinY: 0.94,
    damageRowMaxY: 1.44,
    portholeRowMinY: 1.9,
    portholeRowMaxY: 2.46,
    stair: { minX: 1.05, maxX: 2.55, openingMinZ: 1.15, openingMaxZ: 4.25, bottomZ: 1.25, topZ: 4.05 },
    lowerStair: null,
    hatch: { minX: -0.72, maxX: 0.72, minZ: -3.92, maxZ: -2.52 },
    ribPositions: [-5.95, -4.45, -2.95, -1.45, 0.0, 1.45, 2.95, 4.45, 5.95],
    shelves: [
      { id: 'shelf_bow', compartment: 'hold_bow', minX: -1.45, maxX: 1.45, minZ: -5.72, maxZ: -4.82, floorY: 0.0, topY: 0.92 },
      { id: 'shelf_stern', compartment: 'hold_stern', minX: -1.05, maxX: 1.35, minZ: 4.82, maxZ: 5.72, floorY: 0.0, topY: 0.92 },
    ],
    damageSpecs: [
      { bayIndex: 1, side: -1 },
      { bayIndex: 1, side: 1 },
      { bayIndex: 2, side: -1 },
      { bayIndex: 2, side: 1 },
      { bayIndex: 3, side: -1 },
      { bayIndex: 3, side: 1 },
      { bayIndex: 4, side: -1 },
      { bayIndex: 4, side: 1 },
      { bayIndex: 5, side: -1 },
      { bayIndex: 5, side: 1 },
      { bayIndex: 6, side: -1 },
      { bayIndex: 7, side: 1 },
    ],
    portholeSpecs: [
      { bayIndex: 1, side: -1 },
      { bayIndex: 1, side: 1 },
      { bayIndex: 4, side: -1 },
      { bayIndex: 4, side: 1 },
    ],
  },
  vapor: {
    id: 'vapor',
    name: 'Vapor Herrumbroso',
    icon: '🚢',
    tagline: '3 pisos · 8 cajas · x1.75 oro',
    floors: 3,
    hasHold: true,
    hasLowerDeck: true,
    hasHoist: false,
    hasBoiler: true,
    hasSail: false,
    cargoCount: 8,
    rewardMult: 1.75,
    speedMult: 0.96,
    turnMult: 0.88,
    oceanY: 0.62,
    hullHalfW: 2.86,
    hullMinZ: -8.45,
    hullMaxZ: 6.08,
    bowStartZ: -6.05,
    engineFloorY: -2.8,
    holdFloorY: 0.0,
    holdCeilingY: 2.85,
    holdMinX: -2.72,
    holdMaxX: 2.72,
    holdMinZ: -5.8,
    holdMaxZ: 5.8,
    holdMaxWaterHeight: 5.2,
    deckY: 3.0,
    deckMinX: -2.95,
    deckMaxX: 2.95,
    deckMinZ: -6.5,
    deckMaxZ: 6.5,
    bowTipZ: -9.15,
    mastX: 0,
    mastZ: -0.35,
    crowsNestY: 9.05,
    crowsNestRadius: 1.18,
    shroudBottomX: 2.72,
    shroudTopX: 0.95,
    shroudBottomZ: 0.45,
    shroudTopZ: -0.12,
    poopY: 3.6,
    poopStartZ: 4.2,
    poopRampStartZ: 3.65,
    bulkheadZ: 0.0,
    bulkheadHalfThick: 0.14,
    doorHalfWidth: 0.78,
    doorTopY: 2.15,
    hullWallX: 2.86,
    hullPlankThick: 0.22,
    damageRowMinY: 0.94,
    damageRowMaxY: 1.44,
    portholeRowMinY: 1.9,
    portholeRowMaxY: 2.46,
    stair: { minX: 1.05, maxX: 2.55, openingMinZ: 1.15, openingMaxZ: 4.25, bottomZ: 1.25, topZ: 4.05 },
    lowerStair: { minX: -2.55, maxX: -1.15, openingMinZ: -4.2, openingMaxZ: -1.2, bottomZ: -4.05, topZ: -1.35 },
    hatch: { minX: -0.72, maxX: 0.72, minZ: -3.92, maxZ: -2.52 },
    ribPositions: [-5.95, -4.45, -2.95, -1.45, 0.0, 1.45, 2.95, 4.45, 5.95],
    shelves: [
      { id: 'shelf_bow', compartment: 'hold_bow', minX: -0.85, maxX: 1.45, minZ: -5.72, maxZ: -4.82, floorY: 0.0, topY: 0.92 },
      { id: 'shelf_stern', compartment: 'hold_stern', minX: -1.05, maxX: 1.35, minZ: 4.82, maxZ: 5.72, floorY: 0.0, topY: 0.92 },
      // Treasure vault shelves in the back room of Piso 0 (engine room stern)!
      { id: 'shelf_eng_stern_L', compartment: 'hold_stern', minX: -2.4, maxX: -0.45, minZ: 2.3, maxZ: 5.4, floorY: -2.8, topY: -1.88 },
      { id: 'shelf_eng_stern_R', compartment: 'hold_stern', minX: 0.45, maxX: 2.4, minZ: 2.3, maxZ: 5.4, floorY: -2.8, topY: -1.88 },
    ],
    damageSpecs: [
      { bayIndex: 1, side: -1 },
      { bayIndex: 1, side: 1 },
      { bayIndex: 2, side: 1 },
      { bayIndex: 3, side: -1 },
      { bayIndex: 3, side: 1 },
      { bayIndex: 4, side: -1 },
      { bayIndex: 4, side: 1 },
      { bayIndex: 5, side: 1 },
      { bayIndex: 6, side: -1 },
      { bayIndex: 7, side: 1 },
      // Engine room lower-hull damage slots (Piso 0)
      { bayIndex: 2, side: 1, y: -1.65 },
      { bayIndex: 3, side: -1, y: -1.65 },
      { bayIndex: 5, side: -1, y: -1.65 },
      { bayIndex: 6, side: 1, y: -1.65 },
    ],
    portholeSpecs: [
      { bayIndex: 1, side: -1 },
      { bayIndex: 1, side: 1 },
      { bayIndex: 4, side: -1 },
      { bayIndex: 4, side: 1 },
    ],
  },
};

export let ACTIVE_SHIP_ID: ShipId = 'mercante';

export interface ActiveShipState {
  id: ShipId;
  floors: 1 | 2 | 3;
  hasHold: boolean;
  hasLowerDeck: boolean;
  hasHoist: boolean;
  hasBoiler: boolean;
  hasSail: boolean;
  cargoCount: number;
  rewardMult: number;
  speedMult: number;
  turnMult: number;
  oceanY: number;
  engineFloorY: number;
  holdFloorY: number;
  holdCeilingY: number;
  holdMinX: number;
  holdMaxX: number;
  holdMinZ: number;
  holdMaxZ: number;
  holdMaxWaterHeight: number;
  deckY: number;
  deckMinX: number;
  deckMaxX: number;
  deckMinZ: number;
  deckMaxZ: number;
  bowTipZ: number;
  mastX: number;
  mastZ: number;
  crowsNestY: number;
  crowsNestRadius: number;
  shroudBottomX: number;
  shroudTopX: number;
  shroudBottomZ: number;
  shroudTopZ: number;
  poopY: number;
  poopStartZ: number;
  poopRampStartZ: number;
  bulkheadZ: number;
  bulkheadHalfThick: number;
  doorHalfWidth: number;
  doorTopY: number;
  hullWallX: number;
  hullPlankThick: number;
  damageRowMinY: number;
  damageRowMaxY: number;
  portholeRowMinY: number;
  portholeRowMaxY: number;
  stair: ShipStairDef;
  lowerStair: ShipStairDef | null;
  hatch: Rect2D;
  playerRadius: number;
  playerHeight: number;
  playerEyeHeight: number;
}

export const SHIP: ActiveShipState = {
  id: 'mercante',
  floors: 2,
  hasHold: true,
  hasLowerDeck: false,
  hasHoist: true,
  hasBoiler: false,
  hasSail: true,
  cargoCount: 4,
  rewardMult: 1.35,
  speedMult: 1,
  turnMult: 1,
  oceanY: 0.62,
  engineFloorY: 0,
  holdFloorY: 0,
  holdCeilingY: 2.85,
  holdMinX: -2.72,
  holdMaxX: 2.72,
  holdMinZ: -5.8,
  holdMaxZ: 5.8,
  holdMaxWaterHeight: 2.48,
  deckY: 3.0,
  deckMinX: -2.95,
  deckMaxX: 2.95,
  deckMinZ: -6.5,
  deckMaxZ: 6.5,
  bowTipZ: -9.15,
  mastX: 0,
  mastZ: -0.35,
  crowsNestY: 9.05,
  crowsNestRadius: 1.18,
  shroudBottomX: 2.72,
  shroudTopX: 0.95,
  shroudBottomZ: 0.45,
  shroudTopZ: -0.12,
  poopY: 3.6,
  poopStartZ: 4.2,
  poopRampStartZ: 3.65,
  bulkheadZ: 0,
  bulkheadHalfThick: 0.14,
  doorHalfWidth: 0.78,
  doorTopY: 2.15,
  hullWallX: 2.86,
  hullPlankThick: 0.22,
  damageRowMinY: 0.94,
  damageRowMaxY: 1.44,
  portholeRowMinY: 1.9,
  portholeRowMaxY: 2.46,
  stair: { ...SHIP_CATALOG.mercante.stair },
  lowerStair: null,
  hatch: { ...SHIP_CATALOG.mercante.hatch },
  playerRadius: 0.34,
  playerHeight: 1.72,
  playerEyeHeight: 1.54,
};

export const RIB_Z_POSITIONS: number[] = [];
export const HULL_BAYS: HullBayDef[] = [];
export const CARGO_SHELVES: CargoShelfDef[] = [];
export const STATIONS: StationDef[] = [];

export const BOARDING_LADDERS: Record<'stern' | 'port' | 'starboard', BoardingLadderDef> = {
  stern: {
    id: 'stern',
    ladderX: 0,
    ladderZ: 6.66,
    climbX: 0,
    climbZ: 6.95,
    bottomY: -0.35,
    topY: 3.72,
    dismountX: 0,
    dismountY: 3.6,
    dismountZ: 5.95,
  },
  port: {
    id: 'port',
    ladderX: -3.12,
    ladderZ: -0.95,
    climbX: -3.38,
    climbZ: -0.95,
    bottomY: -0.35,
    topY: 3.12,
    dismountX: -2.2,
    dismountY: 3.0,
    dismountZ: -0.95,
  },
  starboard: {
    id: 'starboard',
    ladderX: 3.12,
    ladderZ: -0.95,
    climbX: 3.38,
    climbZ: -0.95,
    bottomY: -0.35,
    topY: 3.12,
    dismountX: 2.2,
    dismountY: 3.0,
    dismountZ: -0.95,
  },
};

export function getActiveShipDef(): ShipDefinition {
  return SHIP_CATALOG[ACTIVE_SHIP_ID];
}

export function setActiveShip(id: ShipId): ShipDefinition {
  ACTIVE_SHIP_ID = id;
  const def = SHIP_CATALOG[id];

  SHIP.id = def.id;
  SHIP.floors = def.floors;
  SHIP.hasHold = def.hasHold;
  SHIP.hasLowerDeck = def.hasLowerDeck;
  SHIP.hasHoist = def.hasHoist;
  SHIP.hasBoiler = def.hasBoiler;
  SHIP.hasSail = def.hasSail;
  SHIP.cargoCount = def.cargoCount;
  SHIP.rewardMult = def.rewardMult;
  SHIP.speedMult = def.speedMult;
  SHIP.turnMult = def.turnMult;
  SHIP.oceanY = def.oceanY;
  SHIP.engineFloorY = def.engineFloorY;
  SHIP.holdFloorY = def.holdFloorY;
  SHIP.holdCeilingY = def.holdCeilingY;
  SHIP.holdMinX = def.holdMinX;
  SHIP.holdMaxX = def.holdMaxX;
  SHIP.holdMinZ = def.holdMinZ;
  SHIP.holdMaxZ = def.holdMaxZ;
  SHIP.holdMaxWaterHeight = def.holdMaxWaterHeight;
  SHIP.deckY = def.deckY;
  SHIP.deckMinX = def.deckMinX;
  SHIP.deckMaxX = def.deckMaxX;
  SHIP.deckMinZ = def.deckMinZ;
  SHIP.deckMaxZ = def.deckMaxZ;
  SHIP.bowTipZ = def.bowTipZ;
  SHIP.mastX = def.mastX;
  SHIP.mastZ = def.mastZ;
  SHIP.crowsNestY = def.crowsNestY;
  SHIP.crowsNestRadius = def.crowsNestRadius;
  SHIP.shroudBottomX = def.shroudBottomX;
  SHIP.shroudTopX = def.shroudTopX;
  SHIP.shroudBottomZ = def.shroudBottomZ;
  SHIP.shroudTopZ = def.shroudTopZ;
  SHIP.poopY = def.poopY;
  SHIP.poopStartZ = def.poopStartZ;
  SHIP.poopRampStartZ = def.poopRampStartZ;
  SHIP.bulkheadZ = def.bulkheadZ;
  SHIP.bulkheadHalfThick = def.bulkheadHalfThick;
  SHIP.doorHalfWidth = def.doorHalfWidth;
  SHIP.doorTopY = def.doorTopY;
  SHIP.hullWallX = def.hullWallX;
  SHIP.hullPlankThick = def.hullPlankThick;
  SHIP.damageRowMinY = def.damageRowMinY;
  SHIP.damageRowMaxY = def.damageRowMaxY;
  SHIP.portholeRowMinY = def.portholeRowMinY;
  SHIP.portholeRowMaxY = def.portholeRowMaxY;
  SHIP.stair = { ...def.stair };
  SHIP.lowerStair = def.lowerStair ? { ...def.lowerStair } : null;
  SHIP.hatch = { ...def.hatch };

  RIB_Z_POSITIONS.splice(0, RIB_Z_POSITIONS.length, ...def.ribPositions);

  HULL_BAYS.splice(0, HULL_BAYS.length);
  for (let i = 0; i < def.ribPositions.length - 1; i++) {
    const minZ = def.ribPositions[i];
    const maxZ = def.ribPositions[i + 1];
    const centerZ = (minZ + maxZ) / 2;
    HULL_BAYS.push({
      index: i,
      minZ,
      maxZ,
      centerZ,
      lengthZ: maxZ - minZ,
      compartment: centerZ < def.bulkheadZ ? 'hold_bow' : 'hold_stern',
    });
  }

  CARGO_SHELVES.splice(0, CARGO_SHELVES.length, ...def.shelves.map((s) => ({ ...s })));

  // Update exterior boarding ladders to hug the active hull cleanly
  BOARDING_LADDERS.stern.ladderZ = def.deckMaxZ + 0.16;
  BOARDING_LADDERS.stern.climbZ = def.deckMaxZ + 0.45;
  BOARDING_LADDERS.stern.topY = def.poopY + 0.12;
  BOARDING_LADDERS.stern.dismountY = def.poopY;
  BOARDING_LADDERS.stern.dismountZ = def.deckMaxZ - 0.55;
  BOARDING_LADDERS.stern.bottomY = def.id === 'chalupa' ? 0.25 : -0.35;

  const sideX = def.deckMaxX + 0.17;
  BOARDING_LADDERS.port.ladderX = -sideX;
  BOARDING_LADDERS.port.climbX = -sideX - 0.26;
  BOARDING_LADDERS.port.topY = def.deckY + 0.12;
  BOARDING_LADDERS.port.dismountX = -(def.deckMaxX - 0.72);
  BOARDING_LADDERS.port.dismountY = def.deckY;
  BOARDING_LADDERS.port.bottomY = def.id === 'chalupa' ? 0.25 : -0.35;

  BOARDING_LADDERS.starboard.ladderX = sideX;
  BOARDING_LADDERS.starboard.climbX = sideX + 0.26;
  BOARDING_LADDERS.starboard.topY = def.deckY + 0.12;
  BOARDING_LADDERS.starboard.dismountX = def.deckMaxX - 0.72;
  BOARDING_LADDERS.starboard.dismountY = def.deckY;
  BOARDING_LADDERS.starboard.bottomY = def.id === 'chalupa' ? 0.25 : -0.35;

  // Rebuild stations list for the active ship
  STATIONS.splice(0, STATIONS.length);
  if (def.id === 'chalupa') {
    STATIONS.push(
      { id: 'helm', label: 'Timón', x: 0, y: def.poopY, z: 4.15, radius: 1.35 },
      { id: 'sail', label: 'Vela / Aparejos', x: 0, y: def.deckY, z: def.mastZ, radius: 1.45 },
      { id: 'crows_nest_sail', label: 'Coser Vela (Cofa)', x: 0, y: def.crowsNestY, z: -0.95, radius: 1.35 },
      { id: 'ship_bell', label: 'Campana del Barco', x: 0, y: def.deckY, z: 0.12, radius: 1.35 },
      { id: 'shroud_port', label: 'Obenques (Babor)', x: -2.05, y: def.deckY, z: def.shroudBottomZ, radius: 1.45 },
      { id: 'shroud_starboard', label: 'Obenques (Estribor)', x: 2.05, y: def.deckY, z: def.shroudBottomZ, radius: 1.45 },
      { id: 'cauldron', label: 'Caldero de Brea', x: -1.62, y: def.deckY, z: 1.75, radius: 1.25 },
      { id: 'plank_rack_deck', label: 'Pila de Tablas', x: -1.62, y: def.deckY, z: -2.35, radius: 1.35 },
      { id: 'bilge_pump', label: 'Bomba de Achique', x: 1.62, y: def.deckY, z: -1.95, radius: 1.25 },
      { id: 'lifebuoy_rack', label: 'Salvavidas con Cuerda', x: 1.45, y: def.poopY, z: 4.92, radius: 1.35 },
      { id: 'lifeboat', label: 'Bote Salvavidas', x: -1.95, y: def.poopY, z: 3.55, radius: 1.45 },
      { id: 'salvage_port', label: 'Pesca de Tablas (Babor)', x: -2.0, y: def.deckY, z: -3.2, radius: 1.45 },
      { id: 'salvage_starboard', label: 'Pesca de Tablas (Estribor)', x: 2.0, y: def.deckY, z: -3.2, radius: 1.45 },
      { id: 'cannon_port', label: 'Cañón de Babor', x: -1.75, y: def.deckY, z: -0.65, radius: 1.45 },
      { id: 'cannon_starboard', label: 'Cañón de Estribor', x: 1.75, y: def.deckY, z: -0.65, radius: 1.45 },
    );
  } else {
    STATIONS.push(
      { id: 'helm', label: 'Timón', x: 0, y: def.poopY, z: 5.3, radius: 1.35 },
      { id: 'ship_bell', label: 'Campana del Barco', x: 0, y: def.deckY, z: def.hasSail ? 0.08 : -0.35, radius: 1.35 },
      { id: 'hatch_ladder', label: 'Escalera de Mano', x: 0, y: 1.3, z: -3.86, radius: 1.35 },
      { id: 'cauldron', label: 'Caldero de Brea', x: -2.18, y: def.deckY, z: 1.75, radius: 1.25 },
      { id: 'plank_rack_deck', label: 'Pila de Tablas (Cubierta)', x: -2.18, y: def.deckY, z: -2.95, radius: 1.35 },
      { id: 'plank_rack_hold', label: 'Pila de Tablas (Bodega)', x: -2.05, y: 0.0, z: 4.45, radius: 1.35 },
      { id: 'bilge_pump', label: 'Bomba de Achique', x: 2.18, y: def.deckY, z: -2.15, radius: 1.25 },
      { id: 'bulkhead_door', label: 'Puerta Estanca', x: 0, y: 1.12, z: 0.0, radius: 1.35 },
      { id: 'bow_hatch', label: 'Trampilla de Proa', x: 0, y: def.deckY, z: -2.42, radius: 1.35 },
      { id: 'lifebuoy_rack', label: 'Salvavidas con Cuerda', x: 1.9, y: def.poopY, z: 6.2, radius: 1.35 },
      { id: 'lifeboat', label: 'Bote Salvavidas', x: -2.45, y: def.poopY, z: 4.55, radius: 1.5 },
      { id: 'salvage_port', label: 'Pesca de Tablas (Babor)', x: -2.55, y: def.deckY, z: -4.4, radius: 1.45 },
      { id: 'salvage_starboard', label: 'Pesca de Tablas (Estribor)', x: 2.55, y: def.deckY, z: -4.4, radius: 1.45 },
      { id: 'cannon_port', label: 'Cañón de Babor', x: -2.25, y: def.deckY, z: -0.75, radius: 1.5 },
      { id: 'cannon_starboard', label: 'Cañón de Estribor', x: 2.25, y: def.deckY, z: -0.75, radius: 1.5 },
    );

    if (def.hasSail) {
      STATIONS.push(
        { id: 'sail', label: 'Vela / Aparejos', x: 0, y: def.deckY, z: def.mastZ, radius: 1.45 },
        { id: 'crows_nest_sail', label: 'Coser Vela (Cofa)', x: 0, y: def.crowsNestY, z: -1.15, radius: 1.35 },
        { id: 'shroud_port', label: 'Obenques (Babor)', x: -2.55, y: def.deckY, z: def.shroudBottomZ, radius: 1.45 },
        { id: 'shroud_starboard', label: 'Obenques (Estribor)', x: 2.55, y: def.deckY, z: def.shroudBottomZ, radius: 1.45 },
      );
    }

    if (def.hasHoist) {
      STATIONS.push({ id: 'cargo_hoist', label: 'Polea de Carga', x: 1.05, y: def.deckY, z: -3.22, radius: 1.4 });
    }

    if (def.hasBoiler) {
      STATIONS.push(
        { id: 'coal_boiler', label: 'Caldera de Carbón', x: 0, y: def.engineFloorY, z: -4.65, radius: 1.65 },
        { id: 'coal_pile', label: 'Pila de Carbón', x: -1.85, y: def.engineFloorY, z: -4.65, radius: 1.45 },
        { id: 'steam_valve', label: 'Válvula de Vapor', x: 1.65, y: def.engineFloorY, z: -4.65, radius: 1.45 },
        { id: 'bulkhead_lower', label: 'Puerta Sala Máquinas', x: 0, y: def.engineFloorY + 1.12, z: 0.0, radius: 1.4 },
      );
    }
  }

  return def;
}

// Initialize default ship layout immediately on module load
setActiveShip('mercante');

export function getStation(id: StationId): StationDef | undefined {
  return STATIONS.find((s) => s.id === id);
}

/**
 * Unified absolute water surface Y inside a compartment across all 3 ship types:
 * - chalupa (1 floor): rises from deckY = 1.65
 * - mercante (2 floors): rises from holdFloorY = 0.0
 * - vapor (3 floors): rises from engineFloorY = -2.8 up through the hold!
 */
export function getWaterSurfaceY(comp: CompartmentId, ship: ShipMetrics): number {
  const lvl = comp === 'hold_bow' ? ship.waterBow : ship.waterStern;
  const base = SHIP.hasLowerDeck ? SHIP.engineFloorY : SHIP.holdFloorY;
  return base + lvl * SHIP.holdMaxWaterHeight;
}

export function getShroudPoint(side: -1 | 1, t: number): Vec3 {
  const c = Math.max(0, Math.min(1, t));
  const x = side * (SHIP.shroudBottomX + (SHIP.shroudTopX - SHIP.shroudBottomX) * c);
  const y = SHIP.deckY + (SHIP.crowsNestY - SHIP.deckY) * c;
  const z = SHIP.shroudBottomZ + (SHIP.shroudTopZ - SHIP.shroudBottomZ) * c;
  return { x, y, z };
}

export function createInitialDamageSlots(): DamageSlot[] {
  const def = getActiveShipDef();
  const defaultCenterY = (def.damageRowMinY + def.damageRowMaxY) * 0.5;
  return def.damageSpecs.map(({ bayIndex, side, y }, i) => {
    const bay = HULL_BAYS[Math.min(bayIndex, HULL_BAYS.length - 1)];
    const lowerTag = y !== undefined && y < 0 ? '_low' : '';
    return {
      id: `slot_${bay.compartment}_${side < 0 ? 'L' : 'R'}_b${bayIndex}${lowerTag}_${i}`,
      compartment: bay.compartment,
      side,
      bayIndex: bay.index,
      x: side * SHIP.hullWallX,
      y: y ?? defaultCenterY,
      z: bay.centerZ,
      widthZ: bay.lengthZ,
      state: 'intact',
      nails: 0,
      stateTime: 0,
    };
  });
}

export function createInitialPortholes(): PortholeSlot[] {
  const def = getActiveShipDef();
  if (def.portholeSpecs.length === 0) return [];
  const centerY = (def.portholeRowMinY + def.portholeRowMaxY) * 0.5;
  return def.portholeSpecs.map(({ bayIndex, side }) => {
    const bay = HULL_BAYS[Math.min(bayIndex, HULL_BAYS.length - 1)];
    return {
      id: `port_${bay.compartment}_${side < 0 ? 'L' : 'R'}_b${bayIndex}`,
      compartment: bay.compartment,
      side,
      bayIndex: bay.index,
      x: side * SHIP.hullWallX,
      y: centerY,
      z: bay.centerZ,
      state: 'intact',
      nails: 0,
      shutterClosed: false,
      shutterTimer: 0,
      stateTime: 0,
    };
  });
}

export function isInRect(x: number, z: number, rect: Rect2D, pad = 0): boolean {
  return (
    x > rect.minX + pad &&
    x < rect.maxX - pad &&
    z > rect.minZ + pad &&
    z < rect.maxZ - pad
  );
}

export function isInStairOpening(x: number, z: number, pad = 0): boolean {
  if (!SHIP.hasHold) return false;
  const s = SHIP.stair;
  return (
    x > s.minX + pad &&
    x < s.maxX - pad &&
    z > s.openingMinZ + pad &&
    z < s.openingMaxZ - pad
  );
}

export function isInLowerStairOpening(x: number, z: number, pad = 0): boolean {
  if (!SHIP.hasLowerDeck || !SHIP.lowerStair) return false;
  const s = SHIP.lowerStair;
  return (
    x > s.minX + pad &&
    x < s.maxX - pad &&
    z > s.openingMinZ + pad &&
    z < s.openingMaxZ - pad
  );
}

export function getStairY(z: number): number {
  const s = SHIP.stair;
  const t = Math.max(0, Math.min(1, (z - s.bottomZ) / (s.topZ - s.bottomZ)));
  return SHIP.holdFloorY + t * (SHIP.deckY - SHIP.holdFloorY);
}

export function getLowerStairY(z: number): number {
  const s = SHIP.lowerStair;
  if (!s) return SHIP.holdFloorY;
  const t = Math.max(0, Math.min(1, (z - s.bottomZ) / (s.topZ - s.bottomZ)));
  return SHIP.engineFloorY + t * (SHIP.holdFloorY - SHIP.engineFloorY);
}

export function getDeckYAt(z: number): number {
  if (z >= SHIP.poopStartZ) return SHIP.poopY;
  if (z > SHIP.poopRampStartZ) {
    const t = (z - SHIP.poopRampStartZ) / (SHIP.poopStartZ - SHIP.poopRampStartZ);
    return SHIP.deckY + t * (SHIP.poopY - SHIP.deckY);
  }
  return SHIP.deckY;
}

export function getCompartmentAt(z: number): CompartmentId {
  return z < SHIP.bulkheadZ ? 'hold_bow' : 'hold_stern';
}

export function getMaxHullHalfWidthOnDeck(z: number): number {
  if (z >= SHIP.deckMinZ) return SHIP.deckMaxX;
  const t = Math.max(0, Math.min(1, (SHIP.deckMinZ - z) / (SHIP.deckMinZ - SHIP.bowTipZ)));
  return Math.max(0.25, SHIP.deckMaxX * (1 - t * 0.92));
}

export function getMaxHullHalfWidthInHold(z: number): number {
  if (z < -4.2) {
    const t = Math.max(0, Math.min(1, (-4.2 - z) / 2.0));
    return SHIP.holdMaxX * (1 - t * 0.25);
  }
  return SHIP.holdMaxX;
}

export function isInsideShipFootprint(x: number, z: number): boolean {
  if (z < SHIP.bowTipZ - 0.1 || z > SHIP.deckMaxZ + 0.1) return false;
  return Math.abs(x) <= getMaxHullHalfWidthOnDeck(z) + 0.16;
}

export function getRailingTopY(x: number, z: number): number | null {
  const hw = SHIP.deckMaxX;
  // Walkable bowsprit spar extending forward beyond bow tip
  const spritStartZ = SHIP.bowTipZ + 0.3;
  const spritEndZ = SHIP.bowTipZ - 2.65;
  if (z >= spritEndZ && z <= spritStartZ && Math.abs(x) <= 0.34) {
    const t = (spritStartZ - z) / Math.max(0.1, spritStartZ - spritEndZ);
    return SHIP.deckY + 1.02 + Math.max(0, Math.min(1, t)) * 0.62;
  }

  // Main deck side gunwales
  if (z >= SHIP.deckMinZ - 0.05 && z <= SHIP.poopStartZ + 0.05 && Math.abs(x) >= hw - 0.29 && Math.abs(x) <= hw + 0.21) {
    return SHIP.deckY + 1.06;
  }

  // Quarterdeck side gunwales
  if (z > SHIP.poopStartZ + 0.05 && z <= SHIP.deckMaxZ + 0.16 && Math.abs(x) >= hw - 0.29 && Math.abs(x) <= hw + 0.21) {
    return SHIP.poopY + 0.8;
  }

  // Stern transom railing
  if (z >= SHIP.deckMaxZ - 0.22 && z <= SHIP.deckMaxZ + 0.22 && Math.abs(x) <= hw + 0.21) {
    return SHIP.poopY + 1.05;
  }

  // Angled V-shaped bow railings
  if (z >= SHIP.bowTipZ - 0.03 && z < SHIP.deckMinZ + 0.05) {
    const edgeX = getMaxHullHalfWidthOnDeck(z);
    if (Math.abs(Math.abs(x) - edgeX) <= 0.34) {
      return SHIP.deckY + 1.06;
    }
  }

  // Stairwell yellow safety walls (only on ships with hold)
  if (SHIP.hasHold) {
    if (x >= 0.92 && x <= 1.18 && z >= 1.05 && z <= 4.28) {
      return SHIP.deckY + 0.94;
    }
    if (z >= 1.02 && z <= 1.28 && x >= 1.0 && x <= 2.95) {
      return SHIP.deckY + 0.94;
    }
  }

  return null;
}

export function hasLineOfSight(
  from: Vec3,
  to: Vec3,
  hatchOpen: boolean,
  bulkheadOpen: boolean,
  bulkheadLowerOpen = true,
): boolean {
  if (!SHIP.hasHold) {
    return true;
  }

  const deckPlaneY = SHIP.deckY - 0.12;

  // 1. Crossing between main deck and middle hold
  if ((from.y > deckPlaneY && to.y < deckPlaneY) || (from.y < deckPlaneY && to.y > deckPlaneY)) {
    const dy = to.y - from.y;
    if (Math.abs(dy) > 0.0001) {
      const t = (deckPlaneY - from.y) / dy;
      const ix = from.x + (to.x - from.x) * t;
      const iz = from.z + (to.z - from.z) * t;
      const throughStair = isInStairOpening(ix, iz, -0.08);
      const throughHatch = hatchOpen && isInRect(ix, iz, SHIP.hatch, -0.08);
      if (!throughStair && !throughHatch) {
        return false;
      }
    }
  }

  // 2. Vapor: crossing between middle hold (0.0) and lower engine room (-2.8)
  if (SHIP.hasLowerDeck && SHIP.lowerStair) {
    const midPlaneY = -0.14;
    if ((from.y > midPlaneY && to.y < midPlaneY) || (from.y < midPlaneY && to.y > midPlaneY)) {
      const dy = to.y - from.y;
      if (Math.abs(dy) > 0.0001) {
        const t = (midPlaneY - from.y) / dy;
        const ix = from.x + (to.x - from.x) * t;
        const iz = from.z + (to.z - from.z) * t;
        if (!isInLowerStairOpening(ix, iz, -0.08)) {
          return false;
        }
      }
    }
  }

  // 3. Central watertight bulkhead wall in middle hold (z = 0, y in [0, 2.88])
  if (from.y < deckPlaneY && to.y < deckPlaneY && from.y > -0.15 && to.y > -0.15) {
    if ((from.z < 0 && to.z > 0) || (from.z > 0 && to.z < 0)) {
      const dz = to.z - from.z;
      if (Math.abs(dz) > 0.0001) {
        const t = (0 - from.z) / dz;
        const ix = from.x + (to.x - from.x) * t;
        const iy = from.y + (to.y - from.y) * t;
        const throughOpenDoor =
          bulkheadOpen && Math.abs(ix) < SHIP.doorHalfWidth && iy < SHIP.doorTopY;
        if (!throughOpenDoor) {
          return false;
        }
      }
    }
  }

  // 4. Lower engine room watertight bulkhead wall (z = 0, y < -0.15)
  if (SHIP.hasLowerDeck && from.y < -0.15 && to.y < -0.15) {
    if ((from.z < 0 && to.z > 0) || (from.z > 0 && to.z < 0)) {
      const dz = to.z - from.z;
      if (Math.abs(dz) > 0.0001) {
        const t = (0 - from.z) / dz;
        const ix = from.x + (to.x - from.x) * t;
        const iy = from.y + (to.y - from.y) * t;
        const throughOpenDoor =
          bulkheadLowerOpen && Math.abs(ix) < SHIP.doorHalfWidth && iy < SHIP.engineFloorY + SHIP.doorTopY;
        if (!throughOpenDoor) {
          return false;
        }
      }
    }
  }

  return true;
}

export function getSupportFloorY(
  x: number,
  y: number,
  z: number,
  radius = 0.2,
  hatchOpen = true,
): number {
  // Crow's nest lookout platform high atop the mast (sail ships only!)
  if (
    SHIP.hasSail &&
    y >= SHIP.crowsNestY - 0.75 &&
    Math.hypot(x - SHIP.mastX, z - SHIP.mastZ) <= SHIP.crowsNestRadius + 0.12
  ) {
    return SHIP.crowsNestY;
  }

  // Standable gunwale railings & walkable bowsprit
  const railY = getRailingTopY(x, z);
  if (railY !== null && y >= railY - 0.38) {
    return railY;
  }

  // Outside ship footprint -> ocean surface
  if (!isInsideShipFootprint(x, z)) {
    return SHIP.id === 'chalupa' ? 0.2 : -0.45;
  }

  // Standable deck props
  if (y >= SHIP.deckY - 0.1) {
    const cauldron = getStation('cauldron');
    if (cauldron && Math.hypot(x - cauldron.x, z - cauldron.z) <= 0.56 && y >= SHIP.deckY + 0.68) {
      return SHIP.deckY + 0.94;
    }
    const pump = getStation('bilge_pump');
    if (pump && Math.hypot(x - pump.x, z - pump.z) <= 0.44 && y >= SHIP.deckY + 0.88) {
      return SHIP.deckY + 1.15;
    }
    const capstanZ = SHIP.id === 'chalupa' ? -999 : -5.65;
    if (capstanZ > -900 && Math.hypot(x, z - capstanZ) <= 0.42 && y >= SHIP.deckY + 0.55) {
      return SHIP.deckY + 0.78;
    }
    const rackD = getStation('plank_rack_deck');
    if (
      rackD &&
      Math.abs(x - rackD.x) <= 0.58 &&
      Math.abs(z - rackD.z) <= 0.84 &&
      y >= SHIP.deckY + 0.32
    ) {
      return SHIP.deckY + 0.56;
    }
  }

  // Chalupa (1 open floor): just shelves + deck/quarterdeck!
  if (!SHIP.hasHold) {
    for (const shelf of CARGO_SHELVES) {
      if (isInRect(x, z, shelf, -0.05) && y >= shelf.topY - 0.28) {
        return shelf.topY;
      }
    }
    return getDeckYAt(z);
  }

  // Upper staircase (hold <-> main deck)
  const onStairX = x > SHIP.stair.minX - radius * 0.2 && x < SHIP.stair.maxX + radius * 0.2;
  const onStairZ = z >= SHIP.stair.openingMinZ - radius * 0.3 && z <= SHIP.stair.openingMaxZ + radius * 0.3;
  if (onStairX && onStairZ) {
    const stairY = getStairY(z);
    if (y >= stairY - 0.85 && y <= stairY + 1.9) {
      return stairY;
    }
    if (y >= SHIP.deckY - 0.35 && z >= SHIP.stair.topZ - 0.25) {
      return getDeckYAt(z);
    }
    if (y < SHIP.deckY - 0.55 && z < SHIP.stair.bottomZ + 0.9) {
      return SHIP.holdFloorY;
    }
  }

  // Main deck surface
  if (y >= SHIP.deckY - 0.52) {
    const overHatch = isInRect(x, z, SHIP.hatch, radius * 0.25);
    const overStair = isInStairOpening(x, z, radius * 0.2);
    if (overHatch && hatchOpen) {
      return SHIP.holdFloorY;
    }
    if (overStair) {
      return getStairY(z);
    }
    return getDeckYAt(z);
  }

  // Vapor lower staircase (engine room <-> hold)
  if (SHIP.hasLowerDeck && SHIP.lowerStair) {
    const ls = SHIP.lowerStair;
    const onLowX = x > ls.minX - radius * 0.2 && x < ls.maxX + radius * 0.2;
    const onLowZ = z >= ls.openingMinZ - radius * 0.3 && z <= ls.openingMaxZ + radius * 0.3;
    if (onLowX && onLowZ) {
      const ly = getLowerStairY(z);
      if (y >= ly - 0.85 && y <= ly + 1.9) {
        return ly;
      }
      if (y >= SHIP.holdFloorY - 0.35 && z >= ls.topZ - 0.25) {
        return SHIP.holdFloorY;
      }
      if (y < SHIP.holdFloorY - 0.55 && z < ls.bottomZ + 0.9) {
        return SHIP.engineFloorY;
      }
    }

    // Engine room floor (Piso 0) & stern treasure shelves
    if (y < SHIP.holdFloorY - 0.45) {
      for (const shelf of CARGO_SHELVES) {
        if (Math.abs(shelf.floorY - SHIP.engineFloorY) < 0.5 && isInRect(x, z, shelf, -0.05) && y >= shelf.topY - 0.28) {
          return shelf.topY;
        }
      }
      return SHIP.engineFloorY;
    }

    // Drop through lower stair opening from middle hold
    if (isInLowerStairOpening(x, z, radius * 0.2)) {
      return getLowerStairY(z);
    }
  }

  // Hold shelves & plank rack (middle hold only)
  for (const shelf of CARGO_SHELVES) {
    if (Math.abs(shelf.floorY - SHIP.holdFloorY) < 0.5 && isInRect(x, z, shelf, -0.05) && y >= shelf.topY - 0.28) {
      return shelf.topY;
    }
  }

  const rackH = getStation('plank_rack_hold');
  if (rackH && Math.abs(x - rackH.x) <= 0.58 && Math.abs(z - rackH.z) <= 0.84 && y >= 0.32) {
    return 0.56;
  }

  return SHIP.holdFloorY;
}

export function resolvePlayerHorizontal(
  pos: Vec3,
  bulkheadOpen: boolean,
  bulkheadLowerOpen = true,
): { clampedX: number; clampedZ: number } {
  const r = SHIP.playerRadius;
  let x = pos.x;
  let z = pos.z;

  // Crow's nest basket railing — only clamp while inside below rim (sail ships only!)
  if (SHIP.hasSail && pos.y >= SHIP.crowsNestY - 0.65) {
    const dx = x - SHIP.mastX;
    const dz = z - SHIP.mastZ;
    const d = Math.hypot(dx, dz);
    const maxR = SHIP.crowsNestRadius - 0.24;
    if (d <= SHIP.crowsNestRadius + 0.04 && pos.y < SHIP.crowsNestY + 0.52 && d > maxR && d > 0.0001) {
      x = SHIP.mastX + (dx / d) * maxR;
      z = SHIP.mastZ + (dz / d) * maxR;
    }
    const minR = 0.2 + r;
    if (d < minR && d > 0.0001) {
      x = SHIP.mastX + (dx / d) * minR;
      z = SHIP.mastZ + (dz / d) * minR;
    }
    return { clampedX: x, clampedZ: z };
  }

  // Standable gunwale railings or bowsprit
  const railY = getRailingTopY(x, z);
  if (railY !== null && pos.y >= railY - 0.34) {
    return { clampedX: x, clampedZ: z };
  }

  const aboard = isInsideShipFootprint(x, z);

  // Outside the ship footprint -> ocean swim boundary
  if (!aboard) {
    if (pos.y < SHIP.deckY + 0.85) {
      if (z > SHIP.bowTipZ - r && z < SHIP.deckMaxZ - 0.15 + r) {
        const hullHW = getMaxHullHalfWidthOnDeck(z) + r;
        if (Math.abs(x) < hullHW) {
          x = (x >= 0 ? 1 : -1) * hullHW;
        }
      }
      x = Math.max(-12.5, Math.min(12.5, x));
      z = Math.max(-12.5, Math.min(15.5, z));
    }
    return { clampedX: x, clampedZ: z };
  }

  const inEngine = SHIP.hasLowerDeck && pos.y < SHIP.holdFloorY - 0.5;
  const inHold = SHIP.hasHold && !inEngine && pos.y < SHIP.deckY - 0.55;

  if (inEngine) {
    z = Math.max(SHIP.holdMinZ + r, Math.min(SHIP.holdMaxZ - r, z));
    const maxW = getMaxHullHalfWidthInHold(z);
    x = Math.max(-maxW + r, Math.min(maxW - r, x));

    // Engine room watertight bulkhead at z = 0
    const wallHalf = SHIP.bulkheadHalfThick + r;
    const insideDoorX = Math.abs(x) < SHIP.doorHalfWidth - r * 0.55;
    if (Math.abs(z - SHIP.bulkheadZ) < wallHalf) {
      if (!bulkheadLowerOpen || !insideDoorX) {
        if (z < SHIP.bulkheadZ) z = SHIP.bulkheadZ - wallHalf;
        else z = SHIP.bulkheadZ + wallHalf;
      }
    }

    // Coal boiler footprint obstacle at (0, -4.65)
    if (Math.hypot(x, z + 4.65) < 0.95 + r) {
      const dx = x;
      const dz = z + 4.65;
      const d = Math.hypot(dx, dz) || 1;
      x = (dx / d) * (0.95 + r);
      z = -4.65 + (dz / d) * (0.95 + r);
    }

    // Engine room stern treasure shelves collision
    for (const shelf of CARGO_SHELVES) {
      if (Math.abs(shelf.floorY - SHIP.engineFloorY) < 0.5 && pos.y < shelf.topY - 0.15) {
        if (x > shelf.minX - r && x < shelf.maxX + r && z > shelf.minZ - r && z < shelf.maxZ + r) {
          const dLeft = Math.abs(x - (shelf.minX - r));
          const dRight = Math.abs(shelf.maxX + r - x);
          const dFront = Math.abs(z - (shelf.minZ - r));
          const dBack = Math.abs(z - (shelf.maxZ + r));
          const m = Math.min(dLeft, dRight, dFront, dBack);
          if (m === dFront) z = shelf.minZ - r;
          else if (m === dBack) z = shelf.maxZ + r;
          else if (m === dLeft) x = shelf.minX - r;
          else x = shelf.maxX + r;
        }
      }
    }
    return { clampedX: x, clampedZ: z };
  }

  if (inHold) {
    z = Math.max(SHIP.holdMinZ + r, Math.min(SHIP.holdMaxZ - r, z));
    const maxW = getMaxHullHalfWidthInHold(z);
    x = Math.max(-maxW + r, Math.min(maxW - r, x));

    const wallHalf = SHIP.bulkheadHalfThick + r;
    const insideDoorX = Math.abs(x) < SHIP.doorHalfWidth - r * 0.55;
    if (Math.abs(z - SHIP.bulkheadZ) < wallHalf) {
      if (!bulkheadOpen || !insideDoorX) {
        if (z < SHIP.bulkheadZ) z = SHIP.bulkheadZ - wallHalf;
        else z = SHIP.bulkheadZ + wallHalf;
      }
    }

    if (
      z > SHIP.stair.bottomZ + 1.05 &&
      z < SHIP.stair.openingMaxZ - 0.1 &&
      x > SHIP.stair.minX - r &&
      pos.y < getStairY(z) - 0.55
    ) {
      if (z < SHIP.stair.bottomZ + 1.55) {
        z = SHIP.stair.bottomZ + 1.05;
      } else {
        x = SHIP.stair.minX - r;
      }
    }

    for (const shelf of CARGO_SHELVES) {
      if (Math.abs(shelf.floorY - SHIP.holdFloorY) < 0.5 && pos.y < shelf.topY - 0.15) {
        if (
          x > shelf.minX - r &&
          x < shelf.maxX + r &&
          z > shelf.minZ - r &&
          z < shelf.maxZ + r
        ) {
          const dLeft = Math.abs(x - (shelf.minX - r));
          const dRight = Math.abs(shelf.maxX + r - x);
          const dFront = Math.abs(z - (shelf.minZ - r));
          const dBack = Math.abs(z - (shelf.maxZ + r));
          const m = Math.min(dLeft, dRight, dFront, dBack);
          if (m === dFront) z = shelf.minZ - r;
          else if (m === dBack) z = shelf.maxZ + r;
          else if (m === dLeft) x = shelf.minX - r;
          else x = shelf.maxX + r;
        }
      }
    }

    // Lower-stair safety railing in Vapor middle hold (rear entry z=-1.2 stays open)
    if (SHIP.hasLowerDeck && SHIP.lowerStair && pos.y >= -0.2 && pos.y < 0.92) {
      const ls = SHIP.lowerStair;
      const wallHalf = 0.08 + r;
      if (z >= ls.openingMinZ - 0.06 && z <= ls.openingMaxZ + 0.06 && Math.abs(x - ls.maxX) < wallHalf) {
        x = x > ls.maxX ? ls.maxX + wallHalf : ls.maxX - wallHalf;
      }
      if (x >= ls.minX - 0.15 && x <= ls.maxX + 0.15 && Math.abs(z - ls.openingMinZ) < wallHalf) {
        z = z < ls.openingMinZ ? ls.openingMinZ - wallHalf : ls.openingMinZ + wallHalf;
      }
    }

    const rackH = getStation('plank_rack_hold');
    if (rackH && pos.y < 0.42) {
      const dx = x - rackH.x;
      const dz = z - rackH.z;
      if (Math.abs(dx) < 0.58 + r && Math.abs(dz) < 0.85 + r) {
        if (Math.abs(dx) > Math.abs(dz)) {
          x = rackH.x + Math.sign(dx || 1) * (0.58 + r);
        } else {
          z = rackH.z + Math.sign(dz || 1) * (0.85 + r);
        }
      }
    }
  } else {
    // On main deck (or open chalupa floor): gunwale stops walking off, jumping over leaps overboard!
    const railTopY = getDeckYAt(z) + 0.92;
    if (pos.y < railTopY - 0.12) {
      z = Math.max(SHIP.bowTipZ + 0.65 + r, Math.min(SHIP.deckMaxZ - 0.25 - r, z));
      const maxW = getMaxHullHalfWidthOnDeck(z) - 0.24;
      x = Math.max(-maxW + r, Math.min(maxW - r, x));
    }

    // Mast collision (ONLY on ships with mast & sail!)
    if (SHIP.hasSail) {
      const mastR = 0.26 + r;
      const mdx = x - SHIP.mastX;
      const mdz = z - SHIP.mastZ;
      const mDist = Math.hypot(mdx, mdz);
      if (mDist < mastR && mDist > 0.0001) {
        x = SHIP.mastX + (mdx / mDist) * mastR;
        z = SHIP.mastZ + (mdz / mDist) * mastR;
      }
    }

    // Chalupa bow shelf collision
    if (!SHIP.hasHold) {
      for (const shelf of CARGO_SHELVES) {
        if (pos.y < shelf.topY - 0.15 && x > shelf.minX - r && x < shelf.maxX + r && z > shelf.minZ - r && z < shelf.maxZ + r) {
          const dLeft = Math.abs(x - (shelf.minX - r));
          const dRight = Math.abs(shelf.maxX + r - x);
          const dBack = Math.abs(z - (shelf.maxZ + r));
          const m = Math.min(dLeft, dRight, dBack);
          if (m === dBack) z = shelf.maxZ + r;
          else if (m === dLeft) x = shelf.minX - r;
          else x = shelf.maxX + r;
        }
      }
    }

    // Deck cannon carriage collisions (jumpable!)
    if (pos.y < SHIP.deckY + 0.72) {
      for (const cid of ['cannon_port', 'cannon_starboard'] as const) {
        const cn = getStation(cid);
        if (!cn) continue;
        const dx = x - cn.x;
        const dz = z - cn.z;
        const cDist = Math.hypot(dx, dz);
        const cR = 0.44 + r;
        if (cDist < cR && cDist > 0.0001) {
          x = cn.x + (dx / cDist) * cR;
          z = cn.z + (dz / cDist) * cR;
        }
      }
    }

    const cauldron = getStation('cauldron');
    if (cauldron && pos.y < SHIP.deckY + 0.78) {
      const cdx = x - cauldron.x;
      const cdz = z - cauldron.z;
      const cDist = Math.hypot(cdx, cdz);
      const cR = 0.48 + r;
      if (cDist < cR && cDist > 0.0001) {
        x = cauldron.x + (cdx / cDist) * cR;
        z = cauldron.z + (cdz / cDist) * cR;
      }
    }

    const pump = getStation('bilge_pump');
    if (pump && pos.y < SHIP.deckY + 0.98) {
      const pdx = x - pump.x;
      const pdz = z - pump.z;
      const pDist = Math.hypot(pdx, pdz);
      const pR = 0.38 + r;
      if (pDist < pR && pDist > 0.0001) {
        x = pump.x + (pdx / pDist) * pR;
        z = pump.z + (pdz / pDist) * pR;
      }
    }

    if (SHIP.id !== 'chalupa' && pos.y < SHIP.deckY + 0.65) {
      const cdx = x;
      const cdz = z + 5.65;
      const cDist = Math.hypot(cdx, cdz);
      const cR = 0.36 + r;
      if (cDist < cR && cDist > 0.0001) {
        x = (cdx / cDist) * cR;
        z = -5.65 + (cdz / cDist) * cR;
      }
    }

    if (SHIP.hasHold && pos.y >= SHIP.deckY - 0.45 && pos.y < SHIP.deckY + 0.84) {
      const wallHalf = 0.08 + r;
      if (z >= 1.08 && z <= 4.28 && Math.abs(x - SHIP.stair.minX) < wallHalf) {
        x = x < SHIP.stair.minX ? SHIP.stair.minX - wallHalf : SHIP.stair.minX + wallHalf;
      }
      if (x >= 0.98 && x <= 2.96 && Math.abs(z - SHIP.stair.openingMinZ) < wallHalf) {
        z = z < SHIP.stair.openingMinZ ? SHIP.stair.openingMinZ - wallHalf : SHIP.stair.openingMinZ + wallHalf;
      }
    }
  }

  return { clampedX: x, clampedZ: z };
}
