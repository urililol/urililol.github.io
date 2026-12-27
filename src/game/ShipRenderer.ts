import * as THREE from 'three';
import {
  BOARDING_LADDERS,
  CARGO_SHELVES,
  HULL_BAYS,
  RIB_Z_POSITIONS,
  SHIP,
  getShroudPoint,
  getStation,
} from './ShipLayout';
import {
  BoltPopState,
  CannonballProj,
  CargoItem,
  CrabState,
  DamageSlot,
  DiveGullState,
  FireSpot,
  GamePhase,
  GraphicsQuality,
  InteractTarget,
  LifebuoyState,
  LooseProp,
  MonkeyState,
  PirateShipState,
  PortholeSlot,
  RatEntity,
  RogueWaveState,
  ShipId,
  ShipMetrics,
  SwordfishState,
  TarPuddle,
  TentacleState,
  WhaleState,
} from './types';

interface DamageVisual {
  group: THREE.Group;
  intactPlank: THREE.Mesh;
  crackGroup: THREE.Group;
  rottenPlank: THREE.Mesh;
  splintersGroup: THREE.Group;
  newPlankGroup: THREE.Group;
  nails: THREE.Mesh[];
  jetMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
}

interface PortholeVisual {
  group: THREE.Group;
  glassMesh: THREE.Mesh;
  crackLines: THREE.Group;
  boardGroup: THREE.Group;
  nails: THREE.Mesh[];
  shutterPivot: THREE.Group;
  jetMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
}

/**
 * Generates a cohesive warm stylized planked-wood CanvasTexture.
 * Used across decks, hull walls, removable planks, racks, bulkheads, and shelves.
 */
function createWoodPlankTexture(
  baseHex: string,
  seamHex: string,
  grainHex: string,
  rows = 4,
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const shade = (r % 2 === 0 ? 1 : -1) * 0.045 + ((r * 37) % 5) * 0.01;
    ctx.fillStyle = shade > 0 ? `rgba(255,244,215,${shade})` : `rgba(38,16,4,${-shade})`;
    ctx.fillRect(0, y, size, rowH);

    ctx.strokeStyle = grainHex;
    ctx.lineWidth = 2;
    for (let g = 0; g < 3; g++) {
      const gy = y + ((g + 1) / 4) * rowH;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(
        size * 0.33,
        gy + ((r + g) % 2 === 0 ? 3 : -3),
        size * 0.66,
        gy - 2,
        size,
        gy,
      );
      ctx.stroke();
    }

    // Plank seam
    ctx.fillStyle = seamHex;
    ctx.fillRect(0, y, size, 3);

    // Subtle vertical end-joint & nail dots
    const jointX = ((r * 97 + 64) % (size - 40)) + 20;
    ctx.fillRect(jointX, y, 2.5, rowH);
    ctx.fillStyle = 'rgba(28, 18, 12, 0.55)';
    for (const nx of [jointX - 8, jointX + 10]) {
      ctx.beginPath();
      ctx.arc(nx, y + rowH * 0.3, 2.2, 0, Math.PI * 2);
      ctx.arc(nx, y + rowH * 0.7, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Projects uniform world-space UVs onto any Box/Extrude geometry so wood planks
 * keep IDENTICAL width and length across every deck piece, floor, and hull segment!
 */
function applyWorldUVs(geo: THREE.BufferGeometry, ox: number, oy: number, oz: number): void {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const norm = geo.attributes.normal as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  if (!pos || !norm || !uv) return;

  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i) + ox;
    const wy = pos.getY(i) + oy;
    const wz = pos.getZ(i) + oz;
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));

    if (ny > 0.5) {
      // Horizontal surfaces (decks, hold floor, steps): planks run cleanly fore-to-aft!
      uv.setXY(i, wz / 2.2, wx / 1.35);
    } else if (nx > 0.5) {
      // Port/starboard vertical faces
      uv.setXY(i, wz / 2.2, wy / 0.96);
    } else {
      // Bow/stern vertical faces
      uv.setXY(i, wx / 2.2, wy / 0.96);
    }
  }
  uv.needsUpdate = true;
}

/**
 * Generates a riveted iron/steel plate CanvasTexture with subtle rust seams for Vapor Herrumbroso.
 */
function createIronPlateTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#4a5a68';
  ctx.fillRect(0, 0, size, size);

  // Subtle horizontal iron plates
  for (let r = 0; r < 2; r++) {
    const y = r * 128;
    ctx.fillStyle = r === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(15,20,28,0.08)';
    ctx.fillRect(0, y, size, 128);

    // Subtle rust streak along plate seam
    ctx.fillStyle = 'rgba(156, 72, 42, 0.25)';
    ctx.fillRect(0, y, size, 8);
    ctx.fillStyle = '#252d36';
    ctx.fillRect(0, y, size, 3);

    // Vertical weld joint & rivets
    const jx = r === 0 ? 128 : 64;
    ctx.fillRect(jx, y, 3, 128);
    ctx.fillStyle = '#7b8c9c';
    for (let rx = 18; rx < size; rx += 32) {
      ctx.beginPath();
      ctx.arc(rx, y + 14, 3, 0, Math.PI * 2);
      ctx.arc(rx, y + 114, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates crisp canvas sail textures so the red stripe and tears curve seamlessly with the sail!
 */
function createSailTexture(torn: boolean): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#fff6e0';
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical sail cloth seams
  ctx.strokeStyle = 'rgba(130, 100, 68, 0.25)';
  ctx.lineWidth = 3;
  for (let x = 64; x < w; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }

  // Crisp red stripe band across the center of the sail!
  ctx.fillStyle = '#e04836';
  ctx.fillRect(0, h * 0.38, w, h * 0.2);

  // Hem border at top & bottom
  ctx.fillStyle = '#d6c198';
  ctx.fillRect(0, 0, w, 12);
  ctx.fillRect(0, h - 12, w, 12);

  if (torn) {
    // Stylized jagged dark rips across cloth
    ctx.fillStyle = '#1d2733';
    ctx.beginPath();
    ctx.moveTo(w * 0.56, h * 0.28);
    ctx.lineTo(w * 0.68, h * 0.48);
    ctx.lineTo(w * 0.62, h * 0.52);
    ctx.lineTo(w * 0.72, h * 0.76);
    ctx.lineTo(w * 0.59, h * 0.68);
    ctx.lineTo(w * 0.53, h * 0.42);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(w * 0.24, h * 0.52);
    ctx.lineTo(w * 0.32, h * 0.68);
    ctx.lineTo(w * 0.27, h * 0.74);
    ctx.lineTo(w * 0.2, h * 0.58);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class ShipRenderer {
  public readonly root = new THREE.Group();
  private wheelMesh!: THREE.Group;
  private yardPivot: THREE.Group | null = null;
  private sailMesh: THREE.Mesh | null = null;
  private sailMatClean: THREE.MeshLambertMaterial;
  private sailMatTorn: THREE.MeshLambertMaterial;
  private windFlagPivot: THREE.Group | null = null;
  private bellPivot!: THREE.Group;
  private diveGullGroup!: THREE.Group;
  private diveGullWingL!: THREE.Mesh;
  private diveGullWingR!: THREE.Mesh;
  private featherMeshes: { mesh: THREE.Mesh; vx: number; vy: number; vz: number }[] = [];
  private doorMesh: THREE.Mesh | null = null;
  private doorWheel: THREE.Mesh | null = null;
  private lowerDoorMesh: THREE.Mesh | null = null;
  private lowerDoorWheel: THREE.Mesh | null = null;
  private hatchLidPivot: THREE.Group | null = null;
  private hoistBasketGroup: THREE.Group | null = null;
  private hoistRopeMesh: THREE.Mesh | null = null;
  private hoistCrankPivot: THREE.Group | null = null;
  private boilerFireMesh: THREE.Mesh | null = null;
  private boilerGaugeNeedle: THREE.Mesh | null = null;
  private funnelSmokeMeshes: THREE.Mesh[] = [];
  private pumpHandle!: THREE.Group;
  private pumpJamAlgae!: THREE.Mesh;
  private cauldronTar!: THREE.Mesh;
  private cauldronFire!: THREE.Mesh;
  private ropeTieMesh!: THREE.Mesh;
  private waterBowMesh!: THREE.Mesh;
  private waterSternMesh!: THREE.Mesh;
  private deckPlankMeshes: THREE.Mesh[] = [];
  private holdPlankMeshes: THREE.Mesh[] = [];
  private damageVisuals = new Map<string, DamageVisual>();
  private portholeVisuals = new Map<string, PortholeVisual>();
  private cargoMeshes = new Map<string, THREE.Group>();
  private propMeshes = new Map<string, THREE.Mesh>();
  private stationHighlight = new Map<string, THREE.Mesh>();
  private rogueWaveGroup!: THREE.Group;
  private ratMeshes = new Map<string, THREE.Group>();
  private tentacleGroup!: THREE.Group;
  private fireMeshes = new Map<string, THREE.Group>();
  private lifeboatCrates: THREE.Mesh[] = [];
  private monkeyGroup!: THREE.Group;
  private monkeyPlank!: THREE.Mesh;
  private monkeyLegL!: THREE.Mesh;
  private monkeyLegR!: THREE.Mesh;
  private puddleMeshes = new Map<string, THREE.Mesh>();
  private confettiMeshes: { mesh: THREE.Mesh; phase: number; speed: number; radius: number }[] = [];
  private salvagePortPivot: THREE.Group | null = null;
  private salvageStbdPivot: THREE.Group | null = null;
  private swordfishGroup!: THREE.Group;
  private boltGroup!: THREE.Group;
  private crabGroup!: THREE.Group;
  private crabClawL!: THREE.Mesh;
  private crabClawR!: THREE.Mesh;
  private cannonPortGroup: THREE.Group | null = null;
  private cannonStbdGroup: THREE.Group | null = null;
  private cannonFlashPort: THREE.Mesh | null = null;
  private cannonFlashStbd: THREE.Mesh | null = null;
  private whaleGroup!: THREE.Group;
  private whaleTail!: THREE.Mesh;
  private whaleSpout!: THREE.Mesh;
  private whaleBodyMat!: THREE.MeshLambertMaterial;
  private pirateGroup!: THREE.Group;
  private pirateHullMat!: THREE.MeshLambertMaterial;
  private projMeshes = new Map<number, { ball: THREE.Mesh; ring: THREE.Mesh | null }>();
  private sternBuoyRight: THREE.Mesh | null = null;
  private deployedBuoyGroup!: THREE.Group;
  private deployedBuoyRope!: THREE.Mesh;
  private quality: GraphicsQuality = 'high';
  private elapsed = 0;

  // Cohesive shared wood materials
  private deckWoodMat: THREE.MeshLambertMaterial;
  private hullWoodMat: THREE.MeshLambertMaterial;
  private trimWoodMat: THREE.MeshLambertMaterial;
  private freshPlankMat: THREE.MeshLambertMaterial;
  private rottenPlankMat: THREE.MeshLambertMaterial;
  private ironHullMat: THREE.MeshLambertMaterial;
  private rustTrimMat: THREE.MeshLambertMaterial;

  constructor(scene: THREE.Scene, slots: DamageSlot[], portholes: PortholeSlot[]) {
    scene.add(this.root);

    const deckTex = createWoodPlankTexture('#cf9258', '#6e4220', 'rgba(95,52,22,0.16)', 4);
    const hullTex = createWoodPlankTexture('#a76335', '#542c13', 'rgba(65,32,12,0.18)', 2);
    const darkTex = createWoodPlankTexture('#6b3b1e', '#3a1e0e', 'rgba(40,18,8,0.22)', 4);
    const freshTex = createWoodPlankTexture('#e6b97a', '#8f602b', 'rgba(110,68,26,0.16)', 1);
    const rottenTex = createWoodPlankTexture('#5c7c37', '#2e4019', 'rgba(30,45,12,0.26)', 1);

    this.deckWoodMat = new THREE.MeshLambertMaterial({ map: deckTex, flatShading: true });
    this.hullWoodMat = new THREE.MeshLambertMaterial({ map: hullTex, flatShading: true });
    this.trimWoodMat = new THREE.MeshLambertMaterial({ map: darkTex, flatShading: true });
    this.freshPlankMat = new THREE.MeshLambertMaterial({ map: freshTex, flatShading: true });
    this.rottenPlankMat = new THREE.MeshLambertMaterial({ map: rottenTex, flatShading: true });
    this.ironHullMat = new THREE.MeshLambertMaterial({ map: createIronPlateTexture(), flatShading: true });
    this.rustTrimMat = new THREE.MeshLambertMaterial({ color: 0x9c422a, flatShading: true });

    this.sailMatClean = new THREE.MeshLambertMaterial({
      map: createSailTexture(false),
      side: THREE.DoubleSide,
      flatShading: false, // smooth curved canvas without grey triangle facets!
    });
    this.sailMatTorn = new THREE.MeshLambertMaterial({
      map: createSailTexture(true),
      side: THREE.DoubleSide,
      flatShading: false,
    });

    this.rebuild(SHIP.id, slots, portholes);
  }

  rebuild(shipId: ShipId, slots: DamageSlot[], portholes: PortholeSlot[]): void {
    // Clear existing ship scene graph cleanly
    while (this.root.children.length > 0) {
      this.root.remove(this.root.children[0]);
    }
    this.deckPlankMeshes = [];
    this.holdPlankMeshes = [];
    this.featherMeshes = [];
    this.funnelSmokeMeshes = [];
    this.damageVisuals.clear();
    this.portholeVisuals.clear();
    this.cargoMeshes.clear();
    this.propMeshes.clear();
    this.stationHighlight.clear();
    this.ratMeshes.clear();
    this.fireMeshes.clear();
    this.puddleMeshes.clear();
    this.confettiMeshes = [];
    this.salvagePortPivot = null;
    this.salvageStbdPivot = null;
    this.cannonPortGroup = null;
    this.cannonStbdGroup = null;
    this.cannonFlashPort = null;
    this.cannonFlashStbd = null;
    this.yardPivot = null;
    this.sailMesh = null;
    this.windFlagPivot = null;
    this.sternBuoyRight = null;
    this.projMeshes.clear();
    this.doorMesh = null;
    this.doorWheel = null;
    this.lowerDoorMesh = null;
    this.lowerDoorWheel = null;
    this.hatchLidPivot = null;
    this.hoistBasketGroup = null;
    this.hoistRopeMesh = null;
    this.hoistCrankPivot = null;
    this.boilerFireMesh = null;
    this.boilerGaugeNeedle = null;

    if (shipId === 'chalupa') {
      this.buildChalupaHull(slots);
    } else {
      this.buildHullAndDecks(slots, portholes);
      this.buildStairAndHatch();
      this.buildBulkhead();
      const { door, dWheel } = this.buildBulkheadDoor();
      this.doorMesh = door;
      this.doorWheel = dWheel;
      this.hatchLidPivot = this.buildHatchLid();

      if (SHIP.hasHoist) {
        this.buildCargoHoist();
      }
      if (SHIP.hasBoiler) {
        this.buildVaporEngineRoom(slots);
        this.buildVaporFunnels();
      }
    }

    this.buildCargoShelves();
    this.buildNauticalProps();
    this.buildBoardingLadders();

    const { wheel, ropeTie } = this.buildHelm();
    this.wheelMesh = wheel;
    this.ropeTieMesh = ropeTie;

    if (SHIP.hasSail) {
      const { yardPivot, sail, windFlagPivot } = this.buildMastRiggingAndLookout();
      this.yardPivot = yardPivot;
      this.sailMesh = sail;
      this.windFlagPivot = windFlagPivot;
    } else {
      this.buildVaporBridgeArch();
    }

    this.bellPivot = this.buildShipBell();
    const dg = this.buildDiveGull();
    this.diveGullGroup = dg.group;
    this.diveGullWingL = dg.wingL;
    this.diveGullWingR = dg.wingR;
    this.buildFeathers();

    const { tar, fire } = this.buildCauldron();
    this.cauldronTar = tar;
    this.cauldronFire = fire;

    this.buildPlankRacks();
    const { handle, algae } = this.buildBilgePump();
    this.pumpHandle = handle;
    this.pumpJamAlgae = algae;

    if (SHIP.hasHold) {
      const lanternPositions: [number, number, number][] = [
        [0, 2.52, -1.45],
        [0, 2.52, -4.45],
        [-0.45, 2.52, 2.75],
      ];
      const lanternGlass = new THREE.MeshBasicMaterial({ color: 0xffe08a });
      const cageMat = new THREE.MeshLambertMaterial({ color: 0x2f353b, flatShading: true });
      for (const [lx, ly, lz] of lanternPositions) {
        const light = new THREE.PointLight(0xffcb80, 1.45, 11, 1.35);
        light.position.set(lx, ly - 0.12, lz);
        this.root.add(light);

        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.07, 6), cageMat);
        cap.position.set(lx, ly + 0.16, lz);
        this.root.add(cap);
        const l = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.22), lanternGlass);
        l.position.set(lx, ly, lz);
        this.root.add(l);
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.06, 6), cageMat);
        base.position.set(lx, ly - 0.15, lz);
        this.root.add(base);
      }
    }

    for (const s of slots) {
      this.damageVisuals.set(s.id, this.createDamageVisual(s));
    }

    for (const ph of portholes) {
      this.portholeVisuals.set(ph.id, this.createPortholeVisual(ph));
    }

    const wWidth = SHIP.hasHold ? 5.52 : 4.55;
    const wLen = SHIP.hasHold ? 5.76 : 4.95;
    const waterMatBow = new THREE.MeshLambertMaterial({
      color: 0x1ca3c4,
      transparent: true,
      opacity: 0.72,
    });
    const waterMatStern = new THREE.MeshLambertMaterial({
      color: 0x1ca3c4,
      transparent: true,
      opacity: 0.72,
    });
    this.waterBowMesh = new THREE.Mesh(new THREE.BoxGeometry(wWidth, 0.1, wLen), waterMatBow);
    this.waterBowMesh.position.set(0, -1, SHIP.hasHold ? -2.96 : -2.45);
    this.waterBowMesh.visible = false;
    this.root.add(this.waterBowMesh);

    this.waterSternMesh = new THREE.Mesh(new THREE.BoxGeometry(wWidth, 0.1, wLen), waterMatStern);
    this.waterSternMesh.position.set(0, -1, SHIP.hasHold ? 2.96 : 2.45);
    this.waterSternMesh.visible = false;
    this.root.add(this.waterSternMesh);

    // Lifebuoy station highlight at stern
    const buoySt = getStation('lifebuoy_rack');
    if (buoySt) {
      const hl = this.createHighlightBox(1.0, 1.0, 0.6);
      hl.position.set(buoySt.x, buoySt.y + 0.62, buoySt.z);
      this.root.add(hl);
      this.stationHighlight.set('lifebuoy_rack', hl);
    }

    this.buildChaosVisuals();
    this.buildLifeboat();
    this.buildMonkey();
    this.buildConfetti();
    this.buildSalvageHooks();
    this.buildNewHazards3D();
    this.buildDeckCannons();
    this.buildWhale();
    this.buildPirateShip();
  }

  private buildDeckCannons(): void {
    const ironMat = new THREE.MeshLambertMaterial({ color: 0x242a30, flatShading: true });
    const woodMat = this.trimWoodMat;
    const flashMat = new THREE.MeshBasicMaterial({ color: 0xffe066 });
    const scale = SHIP.id === 'chalupa' ? 0.8 : 1.0;

    for (const id of ['cannon_port', 'cannon_starboard'] as const) {
      const st = getStation(id);
      if (!st) continue;
      const side = id === 'cannon_port' ? -1 : 1;

      const g = new THREE.Group();
      g.position.set(st.x, st.y, st.z);
      g.scale.setScalar(scale);

      // Wooden wheeled carriage
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.36, 0.56), woodMat);
      base.position.y = 0.28;
      g.add(base);
      for (const wz of [-0.32, 0.32]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.1, 8), ironMat);
        wheel.rotation.x = Math.PI / 2;
        wheel.position.set(0, 0.18, wz);
        g.add(wheel);
      }

      // Iron barrel pointing overboard
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 1.32, 9), ironMat);
      barrel.rotation.z = side * Math.PI * 0.48;
      barrel.position.set(side * 0.24, 0.62, 0);
      g.add(barrel);

      // Muzzle flash sphere (shown briefly during recoil)
      const flash = new THREE.Mesh(new THREE.IcosahedronGeometry(0.36, 0), flashMat);
      flash.position.set(side * 0.96, 0.64, 0);
      flash.visible = false;
      g.add(flash);

      // Small stack of spare iron cannonballs next to carriage
      for (const [bx, bz] of [[-side * 0.36, 0.48], [-side * 0.18, 0.48], [-side * 0.27, 0.48]]) {
        const cb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 6), ironMat);
        cb.position.set(bx, bz === 0.48 && bx === -side * 0.27 ? 0.24 : 0.11, bz);
        g.add(cb);
      }

      this.root.add(g);
      if (side < 0) {
        this.cannonPortGroup = g;
        this.cannonFlashPort = flash;
      } else {
        this.cannonStbdGroup = g;
        this.cannonFlashStbd = flash;
      }

      const hl = this.createHighlightBox(1.25, 1.1, 1.1);
      hl.position.set(st.x, st.y + 0.55, st.z);
      this.root.add(hl);
      this.stationHighlight.set(id, hl);
    }
  }

  private buildWhale(): void {
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshLambertMaterial({ color: 0x2a4d78, flatShading: true });
    const bellyMat = new THREE.MeshLambertMaterial({ color: 0xd9e8f5, flatShading: true });
    this.whaleBodyMat = bodyMat;

    const torso = new THREE.Mesh(new THREE.SphereGeometry(2.1, 10, 8), bodyMat);
    torso.scale.set(0.95, 0.82, 2.35);
    torso.position.y = 0.65;
    g.add(torso);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(1.75, 9, 6), bellyMat);
    belly.scale.set(0.9, 0.45, 2.0);
    belly.position.y = 0.15;
    g.add(belly);

    // Pectoral fins
    for (const sx of [-1, 1]) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.22, 1.2), bodyMat);
      fin.position.set(sx * 2.05, 0.35, -0.8);
      fin.rotation.z = sx * -0.25;
      g.add(fin);
    }

    // Horizontal tail fluke (animates up/down!)
    const tail = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.22, 1.4), bodyMat);
    tail.position.set(0, 1.3, 4.9);
    g.add(tail);
    this.whaleTail = tail;

    // Water spout plume rising from blowhole
    const spout = new THREE.Mesh(
      new THREE.ConeGeometry(0.9, 3.6, 7),
      new THREE.MeshBasicMaterial({ color: 0xe6fbff, transparent: true, opacity: 0.78 }),
    );
    spout.rotation.x = Math.PI;
    spout.position.set(0, 3.7, -1.8);
    g.add(spout);
    this.whaleSpout = spout;

    g.visible = false;
    this.root.add(g);
    this.whaleGroup = g;
  }

  private createPirateSailTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#1b1f26';
    ctx.fillRect(0, 0, 256, 256);
    // White Jolly Roger skull & crossbones
    ctx.strokeStyle = '#f8f9fa';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(64, 152);
    ctx.lineTo(192, 206);
    ctx.moveTo(192, 152);
    ctx.lineTo(64, 206);
    ctx.stroke();
    ctx.fillStyle = '#f8f9fa';
    ctx.beginPath();
    ctx.arc(128, 108, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1b1f26';
    ctx.beginPath();
    ctx.arc(110, 104, 11, 0, Math.PI * 2);
    ctx.arc(146, 104, 11, 0, Math.PI * 2);
    ctx.fill();
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildPirateShip(): void {
    const g = new THREE.Group();
    const hullMat = new THREE.MeshLambertMaterial({ color: 0x262930, flatShading: true });
    const redMat = new THREE.MeshLambertMaterial({ color: 0xc0392b, flatShading: true });
    const sailMat = new THREE.MeshLambertMaterial({
      map: this.createPirateSailTexture(),
      side: THREE.DoubleSide,
    });
    this.pirateHullMat = hullMat;

    const hull = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.8, 12.2), hullMat);
    hull.position.y = 1.6;
    g.add(hull);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.55, 12.3), redMat);
    stripe.position.y = 2.4;
    g.add(stripe);
    const bow = new THREE.Mesh(new THREE.ConeGeometry(2.6, 4.2, 4), hullMat);
    bow.rotation.x = -Math.PI / 2;
    bow.rotation.y = Math.PI / 4;
    bow.position.set(0, 1.8, -7.2);
    g.add(bow);

    // Two masts with Jolly Roger sails
    for (const mz of [-2.4, 2.4]) {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 8.2, 7), hullMat);
      mast.position.set(0, 6.2, mz);
      g.add(mast);
      const sail = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.2), sailMat);
      sail.position.set(0, 6.8, mz - 0.15);
      sail.rotation.y = Math.PI / 2;
      g.add(sail);
    }

    g.visible = false;
    this.root.add(g);
    this.pirateGroup = g;
  }

  private buildSalvageHooks(): void {
    const poleMat = new THREE.MeshLambertMaterial({ color: 0x8b5a2b, flatShading: true });
    const ropeMat = new THREE.MeshBasicMaterial({ color: 0xfff8e7 });
    const bobMat = new THREE.MeshLambertMaterial({ color: 0xe64833, flatShading: true });

    for (const id of ['salvage_port', 'salvage_starboard'] as const) {
      const st = getStation(id);
      if (!st) continue;
      const side = id === 'salvage_port' ? -1 : 1;

      const pivot = new THREE.Group();
      pivot.position.set(side * SHIP.deckMaxX, SHIP.deckY + 0.92, st.z);

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.052, 2.25, 6), poleMat);
      pole.position.set(side * 0.95, 0.55, 0);
      pole.rotation.z = -side * 1.05;
      pivot.add(pole);

      const line = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 2.4, 4), ropeMat);
      line.position.set(side * 1.88, -0.35, 0);
      pivot.add(line);

      const bobber = new THREE.Mesh(new THREE.SphereGeometry(0.11, 7, 7), bobMat);
      bobber.position.set(side * 1.88, -1.52, 0);
      pivot.add(bobber);

      this.root.add(pivot);
      if (side < 0) this.salvagePortPivot = pivot;
      else this.salvageStbdPivot = pivot;

      const hl = this.createHighlightBox(1.1, 1.3, 1.2);
      hl.position.set(st.x, st.y + 0.72, st.z);
      this.root.add(hl);
      this.stationHighlight.set(id, hl);
    }
  }

  private buildNewHazards3D(): void {
    // 1. Swordfish 3D
    const sw = new THREE.Group();
    const blueMat = new THREE.MeshLambertMaterial({ color: 0x2673b8, flatShading: true });
    const silverMat = new THREE.MeshLambertMaterial({ color: 0xd9eefc, flatShading: true });
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.8, 7), blueMat);
    body.rotation.z = Math.PI / 2;
    sw.add(body);
    const sword = new THREE.Mesh(new THREE.ConeGeometry(0.08, 1.25, 5), silverMat);
    sword.rotation.z = Math.PI / 2;
    sword.position.x = -1.42;
    sw.add(sword);
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.65, 4), blueMat);
    fin.position.set(0.1, 0.42, 0);
    sw.add(fin);
    sw.visible = false;
    this.root.add(sw);
    this.swordfishGroup = sw;

    // 2. Popping hot bolt / rivet 3D
    const bg = new THREE.Group();
    const boltHead = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.22, 6),
      new THREE.MeshBasicMaterial({ color: 0xff3b30 }),
    );
    boltHead.rotation.x = Math.PI / 2;
    bg.add(boltHead);
    const steam = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 0.75, 6),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.72 }),
    );
    steam.position.y = 0.45;
    bg.add(steam);
    bg.visible = false;
    this.root.add(bg);
    this.boltGroup = bg;

    // 3. Giant red saboteur crab 3D
    const cg = new THREE.Group();
    const redMat = new THREE.MeshLambertMaterial({ color: 0xe64833, flatShading: true });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x162330 });
    const shell = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.3, 0.56), redMat);
    shell.position.y = 0.2;
    cg.add(shell);
    const clawL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.42), redMat);
    clawL.position.set(-0.46, 0.26, -0.3);
    cg.add(clawL);
    const clawR = clawL.clone();
    clawR.position.x = 0.46;
    cg.add(clawR);
    this.crabClawL = clawL;
    this.crabClawR = clawR;
    for (const sx of [-0.18, 0.18]) {
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 5), redMat);
      stalk.position.set(sx, 0.42, -0.18);
      cg.add(stalk);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), eyeMat);
      eye.position.set(sx, 0.52, -0.2);
      cg.add(eye);
    }
    cg.visible = false;
    this.root.add(cg);
    this.crabGroup = cg;
  }

  setQuality(q: GraphicsQuality): void {
    this.quality = q;
  }

  private buildConfetti(): void {
    const colors = [0xf7b731, 0xe64833, 0x1ec8c8, 0x38b86d, 0x9b59b6, 0xfff8e7];
    const geo = new THREE.PlaneGeometry(0.18, 0.12);
    for (let i = 0; i < 28; i++) {
      const m = new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({ color: colors[i % colors.length], side: THREE.DoubleSide }),
      );
      m.visible = false;
      this.root.add(m);
      this.confettiMeshes.push({
        mesh: m,
        phase: Math.random() * Math.PI * 2,
        speed: 0.7 + Math.random() * 0.9,
        radius: 0.8 + Math.random() * 2.5,
      });
    }
  }

  /**
   * Builds a solid hull bay plank panel with a REAL circular porthole hole (no square corner leaks!).
   */
  private createPortholeWallPanel(bayLengthZ: number, rowHeight: number, thick: number): THREE.Mesh {
    const hw = bayLengthZ * 0.5;
    const hh = rowHeight * 0.5;
    const shape = new THREE.Shape();
    shape.moveTo(-hw, -hh);
    shape.lineTo(hw, -hh);
    shape.lineTo(hw, hh);
    shape.lineTo(-hw, hh);
    shape.closePath();

    const hole = new THREE.Path();
    hole.absarc(0, 0, 0.255, 0, Math.PI * 2, true);
    shape.holes.push(hole);

    const geo = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, curveSegments: 16 });
    // Center thickness at z = 0, then rotate Y so width spans Z and thickness spans X!
    geo.translate(0, 0, -thick * 0.5);
    geo.rotateY(Math.PI / 2);

    // Normalize UVs smoothly so wood grain matches adjacent bays
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * 0.65, uv.getY(i) * 1.4);
    }
    uv.needsUpdate = true;

    return new THREE.Mesh(geo, this.hullWoodMat);
  }

  private buildHullAndDecks(slots: DamageSlot[], portholes: PortholeSlot[]): void {
    const paintRed = new THREE.MeshLambertMaterial({ color: 0xd9483b, flatShading: true });
    const paintCream = new THREE.MeshLambertMaterial({ color: 0xf6eedb, flatShading: true });
    const paintTeal = new THREE.MeshLambertMaterial({ color: 0x269499, flatShading: true });
    const beamMat = new THREE.MeshLambertMaterial({ color: 0x5c3419, flatShading: true });

    // Hold floor (on vapor, split around the lower engine-room stair opening!)
    const floorTex = createWoodPlankTexture(SHIP.hasBoiler ? '#5b6770' : '#8c532c', '#30363c', 'rgba(30,22,14,0.2)', 4);
    const holdFloorMat = new THREE.MeshLambertMaterial({ map: floorTex, flatShading: true });
    const addHoldRect = (minX: number, maxX: number, minZ: number, maxZ: number) => {
      const w = maxX - minX;
      const d = maxZ - minZ;
      if (w <= 0.01 || d <= 0.01) return;
      const cx = (minX + maxX) / 2;
      const cz = (minZ + maxZ) / 2;
      const geo = new THREE.BoxGeometry(w, 0.28, d);
      applyWorldUVs(geo, cx, -0.14, cz);
      const m = new THREE.Mesh(geo, holdFloorMat);
      m.position.set(cx, -0.14, cz);
      this.root.add(m);
    };

    if (SHIP.hasLowerDeck && SHIP.lowerStair) {
      const ls = SHIP.lowerStair;
      addHoldRect(-2.98, 2.98, -6.15, ls.openingMinZ);
      addHoldRect(-2.98, ls.minX, ls.openingMinZ, ls.openingMaxZ);
      addHoldRect(ls.maxX, 2.98, ls.openingMinZ, ls.openingMaxZ);
      addHoldRect(-2.98, 2.98, ls.openingMaxZ, 6.15);
    } else {
      addHoldRect(-2.98, 2.98, -6.15, 6.15);
    }

    const slotSet = new Set(slots.map((s) => `${s.side}_${s.bayIndex}`));
    const portSet = new Set(portholes.map((p) => `${p.side}_${p.bayIndex}`));

    const rows: { minY: number; maxY: number; key: 'normal' | 'damage' | 'porthole' | 'cream' | 'red' }[] = [
      { minY: 0.0, maxY: 0.48, key: 'normal' },
      { minY: 0.48, maxY: SHIP.damageRowMinY, key: 'normal' },
      { minY: SHIP.damageRowMinY, maxY: SHIP.damageRowMaxY, key: 'damage' },
      { minY: SHIP.damageRowMaxY, maxY: SHIP.portholeRowMinY, key: 'cream' },
      { minY: SHIP.portholeRowMinY, maxY: SHIP.portholeRowMaxY, key: 'porthole' },
      { minY: SHIP.portholeRowMaxY, maxY: SHIP.deckY, key: 'red' },
    ];

    for (const side of [-1, 1] as const) {
      const wallX = side * SHIP.hullWallX;
      const thick = SHIP.hullPlankThick;

      // Beveled lower bilge trim inside hold
      const bilge = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 12.05), beamMat);
      bilge.position.set(side * 2.66, 0.14, 0);
      bilge.rotation.z = side * 0.72;
      this.root.add(bilge);

      // Vertical ribs + upper deck knees
      for (const rz of RIB_Z_POSITIONS) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.98, 0.22), beamMat);
        rib.position.set(side * 2.67, 1.49, rz);
        this.root.add(rib);

        const knee = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.18), beamMat);
        knee.position.set(side * 2.52, 2.74, rz);
        knee.rotation.z = side * 0.65;
        this.root.add(knee);
      }

      // Seamless watertight bay-by-bay planked walls (ZERO air gaps between rows!)
      for (const bay of HULL_BAYS) {
        const hasDamage = slots.some((s) => s.side === side && s.bayIndex === bay.index && s.y > 0);
        const hasPort = portSet.has(`${side}_${bay.index}`);

        for (const r of rows) {
          const h = r.maxY - r.minY;
          const cy = (r.minY + r.maxY) * 0.5;

          if (r.key === 'damage' && hasDamage) {
            continue; // filled by removable plank visual
          }

          if (r.key === 'porthole' && hasPort) {
            const panel = this.createPortholeWallPanel(bay.lengthZ + 0.02, h + 0.02, thick);
            panel.position.set(wallX, cy, bay.centerZ);
            this.root.add(panel);
            continue;
          }

          const plank = new THREE.Mesh(
            new THREE.BoxGeometry(thick, h + 0.008, bay.lengthZ + 0.02),
            SHIP.hasBoiler ? this.ironHullMat : this.hullWoodMat,
          );
          plank.position.set(wallX, cy, bay.centerZ);
          this.root.add(plank);

          if (r.key === 'cream') {
            const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.04, h, bay.lengthZ + 0.02), paintCream);
            stripe.position.set(wallX + side * (thick * 0.5 + 0.02), cy, bay.centerZ);
            this.root.add(stripe);
          } else if (r.key === 'red') {
            const stripe = new THREE.Mesh(
              new THREE.BoxGeometry(0.04, h, bay.lengthZ + 0.02),
              SHIP.hasBoiler ? this.rustTrimMat : paintRed,
            );
            stripe.position.set(wallX + side * (thick * 0.5 + 0.02), cy, bay.centerZ);
            this.root.add(stripe);
          }
        }
      }

      // Side deck gunwale railings
      const railTop = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 13.0), paintCream);
      railTop.position.set(side * 2.92, SHIP.deckY + 0.96, 0);
      this.root.add(railTop);

      const railPanel = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.72, 13.0), paintTeal);
      railPanel.position.set(side * 2.92, SHIP.deckY + 0.48, 0);
      this.root.add(railPanel);

      for (const pz of [-6.45, -3.5, -1.2, 1.2, 3.5, 5.8]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.96, 0.22), beamMat);
        post.position.set(side * 2.92, SHIP.deckY + 0.48, pz);
        this.root.add(post);
      }
    }

    // Overhead deck beams
    for (const bz of [-4.45, -1.45]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.16, 0.22), beamMat);
      beam.position.set(0, SHIP.holdCeilingY - 0.04, bz);
      this.root.add(beam);
    }

    // Sealed bow & stern hold end-walls (wide enough to eliminate any corner gaps!)
    const bowWall = new THREE.Mesh(new THREE.BoxGeometry(6.1, 3.3, 0.4), this.trimWoodMat);
    bowWall.position.set(0, 1.5, -6.02);
    this.root.add(bowWall);

    const sternWall = new THREE.Mesh(new THREE.BoxGeometry(6.15, 3.8, 0.4), this.trimWoodMat);
    sternWall.position.set(0, 1.85, 6.06);
    this.root.add(sternWall);

    // Main deck sections around stair & hatch openings (world-space UVs = seamless uniform planks!)
    const deckThick = 0.26;
    const dy = SHIP.deckY - deckThick / 2;
    const addDeckRect = (minX: number, maxX: number, minZ: number, maxZ: number, y = dy, mat = this.deckWoodMat) => {
      const w = maxX - minX;
      const d = maxZ - minZ;
      if (w <= 0.01 || d <= 0.01) return;
      const cx = (minX + maxX) / 2;
      const cz = (minZ + maxZ) / 2;
      const geo = new THREE.BoxGeometry(w, deckThick, d);
      applyWorldUVs(geo, cx, y, cz);
      const m = new THREE.Mesh(geo, mat);
      m.position.set(cx, y, cz);
      this.root.add(m);
    };

    addDeckRect(-2.98, 2.98, -6.5, -3.92);
    addDeckRect(-2.98, -0.72, -3.92, -2.52);
    addDeckRect(0.72, 2.98, -3.92, -2.52);
    addDeckRect(-2.98, 2.98, -2.52, 1.15);
    addDeckRect(-2.98, 1.05, 1.15, 4.25);
    addDeckRect(2.55, 2.98, 1.15, 4.25);
    addDeckRect(-2.98, 2.98, 4.25, 6.5, SHIP.poopY - deckThick / 2, this.trimWoodMat);

    // Quarterdeck steps
    for (let i = 0; i < 3; i++) {
      const t = (i + 1) / 3;
      const sy = SHIP.deckY + t * (SHIP.poopY - SHIP.deckY) - 0.1;
      const sz = SHIP.poopRampStartZ + i * 0.2;
      const stepGeo = new THREE.BoxGeometry(3.9, 0.2, 0.24);
      applyWorldUVs(stepGeo, -0.9, sy, sz);
      const step = new THREE.Mesh(stepGeo, this.trimWoodMat);
      step.position.set(-0.9, sy, sz);
      this.root.add(step);
    }

    // Unused variable guard for slotSet
    void slotSet;
    // Quarterdeck railings
    const sternRail = new THREE.Mesh(new THREE.BoxGeometry(6.1, 1.05, 0.24), paintRed);
    sternRail.position.set(0, SHIP.poopY + 0.52, 6.5);
    this.root.add(sternRail);
    for (const side of [-1, 1]) {
      const pr = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.8, 2.3), paintRed);
      pr.position.set(side * 2.92, SHIP.poopY + 0.4, 5.35);
      this.root.add(pr);
    }

    // === REDESIGNED NAUTICAL RAKED BOW (seamless join to midship walls + world-space UVs!) ===
    const makeBowHullShape = (tipLen: number, tipHalfW: number) => {
      // Starts at z = -5.94 (straight full-width shoulder to z = -6.50) to SEAL the midship seam 100%!
      const shoulder = 0.56;
      const sh = new THREE.Shape();
      sh.moveTo(-2.97, 0);
      sh.lineTo(2.97, 0);
      sh.lineTo(2.97, shoulder);
      sh.lineTo(tipHalfW, shoulder + tipLen);
      sh.lineTo(-tipHalfW, shoulder + tipLen);
      sh.lineTo(-2.97, shoulder);
      sh.closePath();
      return sh;
    };

    const makeBowDeckShape = (tipLen: number, tipHalfW: number) => {
      const sh = new THREE.Shape();
      sh.moveTo(-2.97, 0);
      sh.lineTo(2.97, 0);
      sh.lineTo(tipHalfW, tipLen);
      sh.lineTo(-tipHalfW, tipLen);
      sh.closePath();
      return sh;
    };

    const addRakedBowLayer = (yMin: number, yMax: number, tipLen: number, tipHalfW: number, mat: THREE.Material) => {
      const geo = new THREE.ExtrudeGeometry(makeBowHullShape(tipLen, tipHalfW), {
        depth: yMax - yMin,
        bevelEnabled: false,
      });
      geo.rotateX(-Math.PI / 2);
      applyWorldUVs(geo, 0, yMin, -5.94);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(0, yMin, -5.94);
      this.root.add(mesh);
    };

    // Progressive forward rake from waterline (tipLen = 1.95) up to deck (tipLen = 2.65)!
    addRakedBowLayer(0.0, 0.94, 1.95, 0.22, this.hullWoodMat);
    addRakedBowLayer(0.94, SHIP.damageRowMaxY, 2.15, 0.22, this.hullWoodMat);
    addRakedBowLayer(SHIP.damageRowMaxY, SHIP.portholeRowMinY, 2.34, 0.22, paintCream);
    addRakedBowLayer(SHIP.portholeRowMinY, SHIP.portholeRowMaxY, 2.5, 0.24, this.hullWoodMat);
    addRakedBowLayer(SHIP.portholeRowMaxY, SHIP.deckY - 0.26, 2.62, 0.25, paintRed);

    // Sleek foredeck planked surface (world-space UVs match main deck planks identically!)
    const bowDeckGeo = new THREE.ExtrudeGeometry(makeBowDeckShape(2.65, 0.25), {
      depth: 0.26,
      bevelEnabled: false,
    });
    bowDeckGeo.rotateX(-Math.PI / 2);
    applyWorldUVs(bowDeckGeo, 0, SHIP.deckY - 0.26, -6.5);
    const bowDeck = new THREE.Mesh(bowDeckGeo, this.deckWoodMat);
    bowDeck.position.set(0, SHIP.deckY - 0.26, -6.5);
    this.root.add(bowDeck);

    // Sweeping dark-wood Stempost (roda) hugging the forward raked edge
    const stemStart = new THREE.Vector3(0, 0.0, -8.45);
    const stemEnd = new THREE.Vector3(0, SHIP.deckY + 0.95, -9.28);
    const stemDir = stemEnd.clone().sub(stemStart);
    const stemPost = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, stemDir.length(), 0.34),
      beamMat,
    );
    stemPost.position.copy(stemStart).addScaledVector(stemDir, 0.5);
    stemPost.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), stemDir.clone().normalize());
    this.root.add(stemPost);

    // Golden stylized prow ornament / figurehead emblem beneath the bowsprit
    const goldMat = new THREE.MeshLambertMaterial({ color: 0xf4c542, flatShading: true });
    const ironMat = new THREE.MeshLambertMaterial({ color: 0x2c343d, flatShading: true });
    const ropeStayMat = new THREE.MeshLambertMaterial({ color: 0xd9c28c });

    const figurehead = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), goldMat);
    figurehead.scale.set(0.85, 1.35, 1.4);
    figurehead.position.set(0, SHIP.deckY + 0.18, -9.45);
    this.root.add(figurehead);

    // Clean V-shaped bicolor bow gunwales meeting tightly at the stempost!
    for (const side of [-1, 1]) {
      const dx = side * (2.92 - 0.22);
      const dz = 2.65;
      const len = Math.hypot(dx, dz) + 0.08;
      const midX = side * ((2.92 + 0.22) / 2);
      const midZ = (-6.5 + -9.15) / 2;
      const angle = Math.atan2(dx, dz);

      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.72, len), paintTeal);
      panel.position.set(midX, SHIP.deckY + 0.48, midZ);
      panel.rotation.y = angle;
      this.root.add(panel);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, len), paintCream);
      cap.position.set(midX, SHIP.deckY + 0.96, midZ);
      cap.rotation.y = angle;
      this.root.add(cap);

      const tipPost = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.04, 0.24), beamMat);
      tipPost.position.set(side * 0.22, SHIP.deckY + 0.52, -9.12);
      this.root.add(tipPost);

      // Stylized exterior iron anchor hung on each bow cheek!
      const anchor = new THREE.Group();
      anchor.position.set(side * 1.92, 2.38, -7.45);
      anchor.rotation.y = angle;
      const shank = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.92, 6), ironMat);
      anchor.add(shank);
      const stock = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 0.08), beamMat);
      stock.position.y = 0.34;
      anchor.add(stock);
      const fluke = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.055, 5, 8, Math.PI), ironMat);
      fluke.rotation.z = Math.PI;
      fluke.position.y = -0.32;
      anchor.add(fluke);
      this.root.add(anchor);

      // Small brass deck mooring cleats on bow shoulders
      const cleat = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.42), goldMat);
      cleat.position.set(side * 2.15, SHIP.deckY + 0.07, -6.95);
      this.root.add(cleat);
    }

    // Foredeck Anchor Capstan (interactive-looking solid centerpiece at z = -5.65, jumpable!)
    const capstan = new THREE.Group();
    capstan.position.set(0, SHIP.deckY, -5.65);
    const capBase = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.14, 8), beamMat);
    capBase.position.y = 0.07;
    capstan.add(capBase);
    const capDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.56, 8), this.hullWoodMat);
    capDrum.position.y = 0.4;
    capstan.add(capDrum);
    const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.36, 0.12, 8), goldMat);
    capTop.position.y = 0.72;
    capstan.add(capTop);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.06, 0.06), beamMat);
      bar.position.y = 0.68;
      bar.rotation.y = a;
      capstan.add(bar);
    }
    this.root.add(capstan);

    // Tapered walkable Bowsprit with brass bands, crossbar & red pennant!
    const spritStart = new THREE.Vector3(0, SHIP.deckY + 0.92, -8.85);
    const spritEnd = new THREE.Vector3(0, SHIP.deckY + 1.62, -11.95);
    const spritDir = spritEnd.clone().sub(spritStart);
    const sprit = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.22, spritDir.length(), 8),
      beamMat,
    );
    sprit.position.copy(spritStart).addScaledVector(spritDir, 0.5);
    sprit.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), spritDir.clone().normalize());
    this.root.add(sprit);

    for (const bt of [0.15, 0.55, 0.92]) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.22 - bt * 0.09, 0.22 - bt * 0.09, 0.09, 8), goldMat);
      band.position.copy(spritStart).addScaledVector(spritDir, bt);
      band.quaternion.copy(sprit.quaternion);
      this.root.add(band);
    }

    const flag = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.85), paintRed);
    flag.position.set(0, SHIP.deckY + 1.88, -11.65);
    this.root.add(flag);

    // Rigging cables connecting the bowsprit to the mast & stempost (huge ship silhouette upgrade!)
    const addCable = (a: THREE.Vector3, b: THREE.Vector3, radius = 0.024) => {
      const d = b.clone().sub(a);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, d.length(), 5), ropeStayMat);
      m.position.copy(a).addScaledVector(d, 0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
      this.root.add(m);
    };
    if (SHIP.hasSail) {
      addCable(new THREE.Vector3(0, SHIP.deckY + 1.56, -11.65), new THREE.Vector3(0, 11.4, SHIP.mastZ));
      addCable(new THREE.Vector3(0, SHIP.deckY + 1.32, -10.55), new THREE.Vector3(0, 8.65, SHIP.mastZ));
    } else {
      // Tie bowsprit forestay cleanly to the top of the steel bridge arch
      addCable(new THREE.Vector3(0, SHIP.deckY + 1.56, -11.65), new THREE.Vector3(0, SHIP.deckY + 1.72, -0.35));
    }
    addCable(new THREE.Vector3(0, SHIP.deckY + 1.48, -11.2), new THREE.Vector3(0, 1.35, -8.78), 0.03);
  }

  private buildMastRiggingAndLookout(): {
    yardPivot: THREE.Group;
    sail: THREE.Mesh;
    windFlagPivot: THREE.Group;
  } {
    const wood = new THREE.MeshLambertMaterial({ color: 0x6f3e21, flatShading: true });
    const ropeMat = new THREE.MeshLambertMaterial({ color: 0xd4b375, flatShading: true });
    const paintRed = new THREE.MeshLambertMaterial({ color: 0xe64833, flatShading: true });
    const paintCream = new THREE.MeshLambertMaterial({ color: 0xf6eedb, flatShading: true });

    // Central Mast (rises cleanly from deck up through Crow's Nest to wind vane)
    const mastTopY = SHIP.crowsNestY + 3.2;
    const mastH = mastTopY - SHIP.deckY;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.26, mastH, 8), wood);
    mast.position.set(SHIP.mastX, SHIP.deckY + mastH * 0.5, SHIP.mastZ);
    this.root.add(mast);

    // Decorative collar at mast base on deck
    const mastCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.22, 8), wood);
    mastCollar.position.set(SHIP.mastX, SHIP.deckY + 0.11, SHIP.mastZ);
    this.root.add(mastCollar);

    // Rotating Yardarm + Smooth Curved Sail (sized cleanly per ship!)
    const sailScale = SHIP.id === 'chalupa' ? 0.84 : 1.0;
    const yardPivot = new THREE.Group();
    yardPivot.position.set(SHIP.mastX, SHIP.deckY + (SHIP.id === 'chalupa' ? 3.25 : 3.85), SHIP.mastZ);
    yardPivot.scale.setScalar(sailScale);
    this.root.add(yardPivot);

    const upperYard = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.105, 5.5, 8), wood);
    upperYard.rotation.z = Math.PI / 2;
    upperYard.position.set(0, 1.35, -0.45);
    yardPivot.add(upperYard);

    const lowerYard = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.095, 5.3, 8), wood);
    lowerYard.rotation.z = Math.PI / 2;
    lowerYard.position.set(0, -1.35, -0.45);
    yardPivot.add(lowerYard);

    // Smooth curved sail with painted red stripe (zero floating planes, zero triangle facets!)
    const sailGeo = new THREE.PlaneGeometry(5.1, 2.65, 14, 8);
    const pos = sailGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const x = pos.getX(i);
      const bulge = Math.cos((y / 2.65) * Math.PI) * Math.cos((x / 5.1) * Math.PI) * 0.68;
      pos.setZ(i, -bulge);
    }
    sailGeo.computeVertexNormals();
    const sail = new THREE.Mesh(sailGeo, this.sailMatClean);
    sail.position.set(0, 0.0, -0.45);
    yardPivot.add(sail);

    // Octagonal Crow's Nest Lookout platform at SHIP.crowsNestY (9.05m — cleanly above sail!)
    const nest = new THREE.Group();
    nest.position.set(SHIP.mastX, SHIP.crowsNestY, SHIP.mastZ);
    const nestFloor = new THREE.Mesh(
      new THREE.CylinderGeometry(SHIP.crowsNestRadius, SHIP.crowsNestRadius - 0.12, 0.22, 8),
      this.trimWoodMat,
    );
    nestFloor.position.y = -0.11;
    nest.add(nestFloor);

    // 4 angled support struts underneath the lookout basket attaching it solidly to the mast
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.72, 0.11), wood);
      strut.position.set(Math.cos(a) * 0.45, -0.38, Math.sin(a) * 0.45);
      strut.rotation.z = -Math.cos(a) * 0.72;
      strut.rotation.x = Math.sin(a) * 0.72;
      nest.add(strut);
    }

    const nestWall = new THREE.Mesh(
      new THREE.CylinderGeometry(SHIP.crowsNestRadius, SHIP.crowsNestRadius, 0.72, 8, 1, true),
      this.hullWoodMat,
    );
    nestWall.position.y = 0.36;
    nest.add(nestWall);

    const nestRim = new THREE.Mesh(
      new THREE.TorusGeometry(SHIP.crowsNestRadius, 0.075, 6, 8),
      paintCream,
    );
    nestRim.rotation.x = Math.PI / 2;
    nestRim.position.y = 0.72;
    nest.add(nestRim);

    // Sewing kit (rolled sailcloth + golden spool) on the forward rim marking where to stitch!
    const clothRoll = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.1, 0.42, 8),
      new THREE.MeshLambertMaterial({ color: 0xfff6e0, flatShading: true }),
    );
    clothRoll.rotation.z = Math.PI / 2;
    clothRoll.position.set(0, 0.8, -SHIP.crowsNestRadius + 0.08);
    nest.add(clothRoll);
    const spool = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 0.14, 8),
      new THREE.MeshLambertMaterial({ color: 0xf4c542, flatShading: true }),
    );
    spool.position.set(0.28, 0.82, -SHIP.crowsNestRadius + 0.08);
    nest.add(spool);

    this.root.add(nest);

    // Pirate Shroud Rope Ladders (swept slightly aft of the mast: z=+0.45 -> -0.12, NEVER hits sail!)
    for (const side of [-1, 1] as const) {
      for (const dz of [-0.28, 0.28]) {
        const p0 = getShroudPoint(side, 0);
        const p1 = getShroudPoint(side, 1);
        const start = new THREE.Vector3(p0.x, p0.y, p0.z + dz);
        const end = new THREE.Vector3(p1.x, p1.y, p1.z + dz);
        const dir = end.clone().sub(start);
        const len = dir.length();
        const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, len, 5), ropeMat);
        cable.position.copy(start).addScaledVector(dir, 0.5);
        cable.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
        this.root.add(cable);
      }

      const rungCount = 13;
      for (let i = 1; i < rungCount; i++) {
        const t = i / rungCount;
        const p = getShroudPoint(side, t);
        const rung = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.6), ropeMat);
        rung.position.set(p.x, p.y, p.z);
        this.root.add(rung);
      }
    }

    // Wind vane pennant clearly visible atop the mast
    const windFlagPivot = new THREE.Group();
    windFlagPivot.position.set(SHIP.mastX, mastTopY, SHIP.mastZ);
    const pennant = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.9, 4), paintRed);
    pennant.rotation.x = Math.PI / 2;
    pennant.position.set(0, 0, 0.95);
    windFlagPivot.add(pennant);
    this.root.add(windFlagPivot);

    const hlDeck = this.createHighlightBox(1.1, 2.0, 1.1);
    hlDeck.position.set(SHIP.mastX, SHIP.deckY + 1.05, SHIP.mastZ);
    this.root.add(hlDeck);
    this.stationHighlight.set('sail', hlDeck);

    const nestHlZ = SHIP.id === 'chalupa' ? -0.95 : SHIP.mastZ - 0.55;
    const hlNest = this.createHighlightBox(1.4, 1.1, 1.0);
    hlNest.position.set(SHIP.mastX, SHIP.crowsNestY + 0.55, nestHlZ);
    this.root.add(hlNest);
    this.stationHighlight.set('crows_nest_sail', hlNest);

    const shroudHlX = SHIP.id === 'chalupa' ? 2.05 : 2.55;
    const hlPort = this.createHighlightBox(0.85, 2.2, 1.1);
    hlPort.position.set(-shroudHlX, SHIP.deckY + 1.15, SHIP.shroudBottomZ);
    this.root.add(hlPort);
    this.stationHighlight.set('shroud_port', hlPort);

    const hlStbd = this.createHighlightBox(0.85, 2.2, 1.1);
    hlStbd.position.set(shroudHlX, SHIP.deckY + 1.15, SHIP.shroudBottomZ);
    this.root.add(hlStbd);
    this.stationHighlight.set('shroud_starboard', hlStbd);

    return { yardPivot, sail, windFlagPivot };
  }

  private buildVaporBridgeArch(): void {
    const steelMat = new THREE.MeshLambertMaterial({ color: 0x37434d, flatShading: true });
    const rustMat = this.rustTrimMat;
    const brassMat = new THREE.MeshLambertMaterial({ color: 0xf4c542, flatShading: true });
    const dy = SHIP.deckY;
    const archZ = -0.35;
    const archTopY = dy + 1.62;
    const halfX = 2.74;

    // Riveted steel bridge arch spanning side-to-side (leaves center deck completely open!)
    for (const side of [-1, 1] as const) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.75, 0.28), steelMat);
      post.position.set(side * halfX, dy + 0.875, archZ);
      this.root.add(post);

      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.9, 0.18), rustMat);
      brace.position.set(side * (halfX - 0.3), dy + 1.38, archZ);
      brace.rotation.z = side * 0.78;
      this.root.add(brace);

      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.44), rustMat);
      foot.position.set(side * halfX, dy + 0.07, archZ);
      this.root.add(foot);
    }

    const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(halfX * 2 + 0.3, 0.24, 0.32), steelMat);
    crossBeam.position.set(0, archTopY, archZ);
    this.root.add(crossBeam);

    // Subtle brass steam whistle & navigation horn perched atop the arch
    const hornPost = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.55, 8), rustMat);
    hornPost.position.set(0, archTopY + 0.35, archZ);
    this.root.add(hornPost);
    const whistle = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.36, 8), brassMat);
    whistle.position.set(0.24, archTopY + 0.3, archZ);
    this.root.add(whistle);

    // Navigation lanterns on arch corners
    for (const [side, color] of [[-1, 0xff4d4d], [1, 0x2ecc71]] as const) {
      const lamp = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.22, 0.22),
        new THREE.MeshBasicMaterial({ color }),
      );
      lamp.position.set(side * (halfX - 0.1), archTopY + 0.22, archZ);
      this.root.add(lamp);
    }

    // Engine room telegraph pedestal right beside the helm on the quarterdeck
    const helmSt = getStation('helm');
    if (helmSt) {
      const tel = new THREE.Group();
      tel.position.set(-1.15, helmSt.y, helmSt.z - 0.15);
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 0.92, 8), rustMat);
      col.position.y = 0.46;
      tel.add(col);
      const head = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.12, 12), brassMat);
      head.rotation.x = Math.PI / 2;
      head.position.y = 0.96;
      tel.add(head);
      const dial = new THREE.Mesh(
        new THREE.CircleGeometry(0.18, 12),
        new THREE.MeshBasicMaterial({ color: 0xfff8e7 }),
      );
      dial.position.set(0, 0.96, 0.065);
      tel.add(dial);
      const lever = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.28, 0.04), steelMat);
      lever.position.set(0.12, 1.08, 0.02);
      lever.rotation.z = -0.35;
      tel.add(lever);
      this.root.add(tel);
    }
  }

  private buildShipBell(): THREE.Group {
    const bellZ = SHIP.hasSail ? 0.02 : -0.35;
    const bellY = SHIP.hasSail ? 4.55 : SHIP.deckY + 1.5;
    const bracketLen = SHIP.hasSail ? 0.42 : 0.16;
    const bracket = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.1, bracketLen),
      SHIP.hasBoiler ? this.rustTrimMat : this.trimWoodMat,
    );
    bracket.position.set(0, bellY, bellZ);
    this.root.add(bracket);

    const pivotZ = SHIP.hasSail ? 0.18 : -0.35;
    const pivot = new THREE.Group();
    pivot.position.set(0, bellY - 0.05, pivotZ);
    const bellMat = new THREE.MeshLambertMaterial({ color: 0xf4c542, flatShading: true });
    const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.24, 0.34, 10), bellMat);
    bell.position.y = -0.18;
    pivot.add(bell);
    const clapper = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 6, 6),
      new THREE.MeshLambertMaterial({ color: 0x5c3e12 }),
    );
    clapper.position.y = -0.36;
    pivot.add(clapper);
    this.root.add(pivot);

    const hl = this.createHighlightBox(0.7, 0.75, 0.7);
    hl.position.set(0, bellY - 0.2, pivotZ);
    this.root.add(hl);
    this.stationHighlight.set('ship_bell', hl);
    return pivot;
  }

  private buildBoardingLadders(): void {
    const ropeMat = new THREE.MeshLambertMaterial({ color: 0xe6c174, flatShading: true });
    const rungMat = new THREE.MeshLambertMaterial({ color: 0xf4c542, flatShading: true });

    // Stern boarding ladder hanging cleanly outside the stern railing down into the sea!
    const stern = BOARDING_LADDERS.stern;
    const sH = stern.topY - stern.bottomY;
    for (const sx of [-0.36, 0.36]) {
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, sH, 5), ropeMat);
      r.position.set(stern.ladderX + sx, (stern.topY + stern.bottomY) * 0.5, stern.ladderZ);
      this.root.add(r);
    }
    for (let y = stern.bottomY + 0.25; y <= stern.topY - 0.1; y += 0.42) {
      const rung = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.06, 0.08), rungMat);
      rung.position.set(stern.ladderX, y, stern.ladderZ);
      this.root.add(rung);
    }

    // Port & Starboard exterior boarding ladders down into the sea!
    for (const ladder of [BOARDING_LADDERS.port, BOARDING_LADDERS.starboard]) {
      const h = ladder.topY - ladder.bottomY;
      for (const dz of [-0.32, 0.32]) {
        const r = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, h, 5), ropeMat);
        r.position.set(ladder.ladderX, (ladder.topY + ladder.bottomY) * 0.5, ladder.ladderZ + dz);
        this.root.add(r);
      }
      for (let y = ladder.bottomY + 0.25; y <= ladder.topY - 0.1; y += 0.42) {
        const rung = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.68), rungMat);
        rung.position.set(ladder.ladderX, y, ladder.ladderZ);
        this.root.add(rung);
      }
    }
  }

  private buildDiveGull(): { group: THREE.Group; wingL: THREE.Mesh; wingR: THREE.Mesh } {
    const group = new THREE.Group();
    const whiteMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
    const beakMat = new THREE.MeshLambertMaterial({ color: 0xff8c1a, flatShading: true });
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.65, 6), whiteMat);
    body.rotation.x = Math.PI / 2;
    group.add(body);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.55, 4), beakMat);
    beak.rotation.x = Math.PI / 2;
    beak.position.z = 0.95;
    group.add(beak);
    const wingL = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.1, 0.58), whiteMat);
    wingL.position.set(-1.1, 0.06, 0);
    group.add(wingL);
    const wingR = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.1, 0.58), whiteMat);
    wingR.position.set(1.1, 0.06, 0);
    group.add(wingR);
    group.visible = false;
    this.root.add(group);
    return { group, wingL, wingR };
  }

  private buildFeathers(): void {
    const fMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.12), fMat);
      m.visible = false;
      this.root.add(m);
      this.featherMeshes.push({
        mesh: m,
        vx: (Math.random() - 0.5) * 4.5,
        vy: 1.5 + Math.random() * 2.5,
        vz: (Math.random() - 0.5) * 4.5,
      });
    }
  }

  private buildCargoShelves(): void {
    const lipMat = new THREE.MeshLambertMaterial({ color: 0xf4c542, flatShading: true });

    for (const shelf of CARGO_SHELVES) {
      const w = shelf.maxX - shelf.minX;
      const d = shelf.maxZ - shelf.minZ;
      const cx = (shelf.minX + shelf.maxX) * 0.5;
      const cz = (shelf.minZ + shelf.maxZ) * 0.5;
      const height = Math.max(0.28, shelf.topY - shelf.floorY);
      const isEngineShelf = shelf.floorY < -0.5;
      const woodMat = isEngineShelf ? this.rustTrimMat : this.hullWoodMat;
      const legMat = isEngineShelf ? this.ironHullMat : this.trimWoodMat;

      const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, d), woodMat);
      top.position.set(cx, shelf.topY - 0.05, cz);
      this.root.add(top);

      if (height >= 0.55) {
        const mid = new THREE.Mesh(new THREE.BoxGeometry(w - 0.1, 0.07, d - 0.1), legMat);
        mid.position.set(cx, shelf.floorY + height * 0.42, cz);
        this.root.add(mid);
      }

      const legH = Math.max(0.2, height - 0.04);
      for (const lx of [shelf.minX + 0.1, shelf.maxX - 0.1]) {
        for (const lz of [shelf.minZ + 0.1, shelf.maxZ - 0.1]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.11, legH, 0.11), legMat);
          leg.position.set(lx, shelf.floorY + legH * 0.5, lz);
          this.root.add(leg);
        }
      }

      if (isEngineShelf) {
        const lipX = cx < 0 ? shelf.maxX - 0.03 : shelf.minX + 0.03;
        const lip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.09, d), lipMat);
        lip.position.set(lipX, shelf.topY + 0.045, cz);
        this.root.add(lip);
      } else {
        const lipZ = shelf.compartment === 'hold_bow' ? shelf.maxZ - 0.03 : shelf.minZ + 0.03;
        const lip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.09, 0.05), lipMat);
        lip.position.set(cx, shelf.topY + 0.045, lipZ);
        this.root.add(lip);
      }
    }
  }

  private buildNauticalProps(): void {
    const redMat = new THREE.MeshLambertMaterial({ color: 0xe64833, flatShading: true });
    const whiteMat = new THREE.MeshLambertMaterial({ color: 0xfffdf5, flatShading: true });
    const ropeMat = new THREE.MeshLambertMaterial({ color: 0xd9b97b, flatShading: true });
    const buoySt = getStation('lifebuoy_rack');
    const bx = buoySt ? buoySt.x : SHIP.deckMaxX * 0.64;
    const bz = buoySt ? buoySt.z + 0.06 : SHIP.deckMaxZ - 0.18;

    for (const side of [-1, 1] as const) {
      const buoy = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.11, 7, 14), redMat);
      buoy.position.set(side * bx, SHIP.poopY + 0.62, bz);
      this.root.add(buoy);
      const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.365, 0.115, 6, 8, Math.PI * 0.25), whiteMat);
      stripe.position.set(0, 0, 0);
      buoy.add(stripe);
      if (side === 1) {
        this.sternBuoyRight = buoy;
      }
    }

    // Deployed floating lifebuoy + lifeline rope behind stern
    const dg = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.16, 8, 16), redMat);
    ring.rotation.x = Math.PI / 2;
    dg.add(ring);
    for (let i = 0; i < 4; i++) {
      const seg = new THREE.Mesh(
        new THREE.TorusGeometry(0.555, 0.168, 7, 6, Math.PI * 0.22),
        whiteMat,
      );
      seg.rotation.x = Math.PI / 2;
      seg.rotation.z = (i * Math.PI) / 2;
      dg.add(seg);
    }
    const splashRing = new THREE.Mesh(
      new THREE.RingGeometry(0.68, 0.96, 18),
      new THREE.MeshBasicMaterial({ color: 0xe6fbff, side: THREE.DoubleSide, transparent: true, opacity: 0.55 }),
    );
    splashRing.rotation.x = -Math.PI / 2;
    splashRing.position.y = -0.05;
    dg.add(splashRing);
    dg.visible = false;
    this.root.add(dg);
    this.deployedBuoyGroup = dg;

    const lifeline = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1, 5), ropeMat);
    lifeline.visible = false;
    this.root.add(lifeline);
    this.deployedBuoyRope = lifeline;

    const coilSpots: [number, number][] =
      SHIP.id === 'chalupa'
        ? [
            [1.45, -3.55],
            [-1.35, -3.55],
            [-1.35, 1.9],
          ]
        : [
            [1.95, -4.95],
            [-1.75, -4.95],
            [-1.55, 3.1],
          ];
    for (const [rx, rz] of coilSpots) {
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.07, 6, 12), ropeMat);
      coil.rotation.x = Math.PI / 2;
      coil.position.set(rx, SHIP.deckY + 0.06, rz);
      this.root.add(coil);
    }
  }

  private buildStairAndHatch(): void {
    const trimMat = new THREE.MeshLambertMaterial({ color: 0xf4c542, flatShading: true });
    const s = SHIP.stair;
    const width = s.maxX - s.minX;
    const steps = 11;

    for (let i = 0; i < steps; i++) {
      const t = i / (steps - 1);
      const y = SHIP.holdFloorY + t * (SHIP.deckY - SHIP.holdFloorY) - 0.06;
      const z = s.bottomZ + t * (s.topZ - s.bottomZ);
      const step = new THREE.Mesh(new THREE.BoxGeometry(width, 0.16, 0.34), this.trimWoodMat);
      step.position.set((s.minX + s.maxX) / 2, y, z);
      this.root.add(step);
    }

    // Solid yellow stairwell safety walls (side wall + front closing wall; rear entry at z = 4.25 stays open!)
    const sideLen = s.openingMaxZ - s.openingMinZ;
    const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.9, sideLen), trimMat);
    sideWall.position.set(s.minX, SHIP.deckY + 0.45, (s.openingMinZ + s.openingMaxZ) / 2);
    this.root.add(sideWall);
    const sideCap = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, sideLen + 0.06), this.trimWoodMat);
    sideCap.position.set(s.minX, SHIP.deckY + 0.92, (s.openingMinZ + s.openingMaxZ) / 2);
    this.root.add(sideCap);

    // Closing forward stairwell wall along z = 1.15 so nobody walks into the 3m drop!
    const frontLen = 2.88 - s.minX;
    const frontWall = new THREE.Mesh(new THREE.BoxGeometry(frontLen, 0.9, 0.12), trimMat);
    frontWall.position.set(s.minX + frontLen / 2, SHIP.deckY + 0.45, s.openingMinZ);
    this.root.add(frontWall);
    const frontCap = new THREE.Mesh(new THREE.BoxGeometry(frontLen + 0.06, 0.08, 0.18), this.trimWoodMat);
    frontCap.position.set(s.minX + frontLen / 2, SHIP.deckY + 0.92, s.openingMinZ);
    this.root.add(frontCap);

    // Corner post joining side & forward stairwell walls cleanly
    const cornerPost = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.98, 0.18), this.trimWoodMat);
    cornerPost.position.set(s.minX, SHIP.deckY + 0.49, s.openingMinZ);
    this.root.add(cornerPost);

    const h = SHIP.hatch;
    const frameThick = 0.14;
    const hW = h.maxX - h.minX;
    const hD = h.maxZ - h.minZ;
    const fFront = new THREE.Mesh(new THREE.BoxGeometry(hW + 0.28, 0.24, frameThick), trimMat);
    fFront.position.set(0, SHIP.deckY + 0.1, h.minZ - frameThick / 2);
    this.root.add(fFront);
    const fBack = fFront.clone();
    fBack.position.z = h.maxZ + frameThick / 2;
    this.root.add(fBack);
    const fLeft = new THREE.Mesh(new THREE.BoxGeometry(frameThick, 0.24, hD), trimMat);
    fLeft.position.set(h.minX - frameThick / 2, SHIP.deckY + 0.1, (h.minZ + h.maxZ) / 2);
    this.root.add(fLeft);
    const fRight = fLeft.clone();
    fRight.position.x = h.maxX + frameThick / 2;
    this.root.add(fRight);

    for (const sx of [-0.36, 0.36]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 3.3, 6), this.trimWoodMat);
      pole.position.set(sx, 1.55, h.minZ + 0.06);
      this.root.add(pole);
    }
    for (let y = 0.35; y < 3.0; y += 0.42) {
      const rung = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.06, 0.06), trimMat);
      rung.position.set(0, y, h.minZ + 0.06);
      this.root.add(rung);
    }

    const hlLadder = this.createHighlightBox(0.95, 2.7, 0.45);
    hlLadder.position.set(0, 1.4, h.minZ + 0.14);
    this.root.add(hlLadder);
    this.stationHighlight.set('hatch_ladder', hlLadder);
  }

  private buildHatchLid(): THREE.Group {
    const h = SHIP.hatch;
    const hW = h.maxX - h.minX;
    const hD = h.maxZ - h.minZ;

    const pivot = new THREE.Group();
    pivot.position.set(0, SHIP.deckY + 0.16, h.maxZ);

    const lid = new THREE.Mesh(
      new THREE.BoxGeometry(hW + 0.08, 0.1, hD + 0.08),
      this.trimWoodMat,
    );
    lid.position.set(0, 0, -hD * 0.5);
    pivot.add(lid);

    const handle = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.08, 0.08),
      new THREE.MeshLambertMaterial({ color: 0xf4c542, flatShading: true }),
    );
    handle.position.set(0, 0.08, -hD + 0.2);
    pivot.add(handle);

    pivot.rotation.x = 1.62;
    this.root.add(pivot);

    const hl = this.createHighlightBox(hW + 0.3, 0.55, hD + 0.3);
    hl.position.set(0, SHIP.deckY + 0.28, (h.minZ + h.maxZ) * 0.5);
    this.root.add(hl);
    this.stationHighlight.set('bow_hatch', hl);

    return pivot;
  }

  private buildBulkhead(): void {
    const frameMat = new THREE.MeshLambertMaterial({ color: 0xe64833, flatShading: true });

    const left = new THREE.Mesh(new THREE.BoxGeometry(2.04, 2.95, 0.26), this.trimWoodMat);
    left.position.set(-1.8, 1.47, SHIP.bulkheadZ);
    this.root.add(left);

    const right = new THREE.Mesh(new THREE.BoxGeometry(2.04, 2.95, 0.26), this.trimWoodMat);
    right.position.set(1.8, 1.47, SHIP.bulkheadZ);
    this.root.add(right);

    const top = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.82, 0.26), this.trimWoodMat);
    top.position.set(0, 2.54, SHIP.bulkheadZ);
    this.root.add(top);

    const fTop = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.14, 0.34), frameMat);
    fTop.position.set(0, 2.18, 0);
    this.root.add(fTop);
    for (const side of [-1, 1]) {
      const fp = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.18, 0.34), frameMat);
      fp.position.set(side * 0.82, 1.09, 0);
      this.root.add(fp);
    }
  }

  private buildBulkheadDoor(): { door: THREE.Mesh; dWheel: THREE.Mesh } {
    const doorMat = new THREE.MeshLambertMaterial({ color: 0x455a64, flatShading: true });
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.52, 2.12, 0.14), doorMat);
    door.position.set(0, 1.06, 0);
    this.root.add(door);

    const dWheel = new THREE.Mesh(
      new THREE.TorusGeometry(0.28, 0.055, 6, 12),
      new THREE.MeshLambertMaterial({ color: 0xff5252 }),
    );
    dWheel.position.set(0, 1.2, 0.1);
    this.root.add(dWheel);

    const hl = this.createHighlightBox(1.75, 2.25, 0.55);
    hl.position.set(0, 1.12, 0);
    this.root.add(hl);
    this.stationHighlight.set('bulkhead_door', hl);

    return { door, dWheel };
  }

  private buildChalupaHull(slots: DamageSlot[]): void {
    const paintTeal = new THREE.MeshLambertMaterial({ color: 0x1ea8b0, flatShading: true });
    const paintYellow = new THREE.MeshLambertMaterial({ color: 0xf6c43c, flatShading: true });
    const paintCream = new THREE.MeshLambertMaterial({ color: 0xfff8e7, flatShading: true });
    const beamMat = new THREE.MeshLambertMaterial({ color: 0x6b3b1e, flatShading: true });
    const hw = SHIP.deckMaxX;
    const minZ = SHIP.deckMinZ;
    const maxZ = SHIP.deckMaxZ;
    const dy = SHIP.deckY;
    const wallH = 0.96;

    // Main open boat floor
    const floorGeo = new THREE.BoxGeometry(hw * 2 + 0.1, 0.28, maxZ - minZ);
    applyWorldUVs(floorGeo, 0, dy - 0.14, 0);
    const floor = new THREE.Mesh(floorGeo, this.deckWoodMat);
    floor.position.set(0, dy - 0.14, 0);
    this.root.add(floor);

    // Lower hull skirt sitting down in the ocean water so boat looks deep & buoyant!
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 0.04, 1.05, maxZ - minZ + 0.04), paintTeal);
    skirt.position.set(0, dy - 0.62, 0);
    this.root.add(skirt);

    const slotSet = new Set(slots.map((s) => `${s.side}_${s.bayIndex}`));

    for (const side of [-1, 1] as const) {
      const wallX = side * SHIP.hullWallX;
      for (const bay of HULL_BAYS) {
        if (!slotSet.has(`${side}_${bay.index}`)) {
          const wallGeo = new THREE.BoxGeometry(SHIP.hullPlankThick, wallH, bay.lengthZ + 0.02);
          applyWorldUVs(wallGeo, wallX, dy + wallH * 0.5, bay.centerZ);
          const wall = new THREE.Mesh(wallGeo, this.hullWoodMat);
          wall.position.set(wallX, dy + wallH * 0.5, bay.centerZ);
          this.root.add(wall);
        } else {
          // Watertight lower sill & upper lintel around removable plank cutout
          const lowH = Math.max(0.01, SHIP.damageRowMinY - dy);
          const lowGeo = new THREE.BoxGeometry(SHIP.hullPlankThick, lowH + 0.01, bay.lengthZ + 0.02);
          applyWorldUVs(lowGeo, wallX, dy + lowH * 0.5, bay.centerZ);
          const low = new THREE.Mesh(lowGeo, this.hullWoodMat);
          low.position.set(wallX, dy + lowH * 0.5, bay.centerZ);
          this.root.add(low);

          const topMaxY = dy + wallH;
          const topH = Math.max(0.01, topMaxY - SHIP.damageRowMaxY);
          const topGeo = new THREE.BoxGeometry(SHIP.hullPlankThick, topH + 0.01, bay.lengthZ + 0.02);
          applyWorldUVs(topGeo, wallX, SHIP.damageRowMaxY + topH * 0.5, bay.centerZ);
          const top = new THREE.Mesh(topGeo, this.hullWoodMat);
          top.position.set(wallX, SHIP.damageRowMaxY + topH * 0.5, bay.centerZ);
          this.root.add(top);
        }
        // Top rail cap above removable plank row
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, bay.lengthZ + 0.04), paintCream);
        cap.position.set(wallX, dy + 0.98, bay.centerZ);
        this.root.add(cap);
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.36, bay.lengthZ + 0.04), paintYellow);
        stripe.position.set(wallX + side * 0.12, dy + 0.68, bay.centerZ);
        this.root.add(stripe);
      }
      for (const rz of RIB_Z_POSITIONS) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.02, 0.2), beamMat);
        post.position.set(side * (hw - 0.1), dy + 0.51, rz);
        this.root.add(post);
      }
    }

    // Raised stern bench (quarterdeck) + 3 real steps up from main deck
    const poopGeo = new THREE.BoxGeometry(hw * 2, 0.6, maxZ - SHIP.poopStartZ);
    applyWorldUVs(poopGeo, 0, dy + 0.3, (SHIP.poopStartZ + maxZ) * 0.5);
    const poop = new THREE.Mesh(poopGeo, this.trimWoodMat);
    poop.position.set(0, dy + 0.3, (SHIP.poopStartZ + maxZ) * 0.5);
    this.root.add(poop);

    for (let i = 0; i < 3; i++) {
      const t = (i + 1) / 3;
      const sy = dy + t * (SHIP.poopY - dy) - 0.1;
      const sz = SHIP.poopRampStartZ + i * 0.17;
      const stepGeo = new THREE.BoxGeometry(hw * 1.9, 0.2, 0.22);
      applyWorldUVs(stepGeo, 0, sy, sz);
      const step = new THREE.Mesh(stepGeo, this.trimWoodMat);
      step.position.set(0, sy, sz);
      this.root.add(step);
    }

    // Stern transom wall
    const stern = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 0.2, 1.65, 0.24), paintYellow);
    stern.position.set(0, dy + 0.82, maxZ);
    this.root.add(stern);

    // Pointed coastal bow + clean dark-wood stempost
    const tipLen = minZ - SHIP.bowTipZ;
    const bowShape = new THREE.Shape();
    bowShape.moveTo(-hw, 0);
    bowShape.lineTo(hw, 0);
    bowShape.lineTo(0.22, tipLen);
    bowShape.lineTo(-0.22, tipLen);
    bowShape.closePath();

    const bowGeo = new THREE.ExtrudeGeometry(bowShape, { depth: 1.05, bevelEnabled: false });
    bowGeo.rotateX(-Math.PI / 2);
    applyWorldUVs(bowGeo, 0, dy - 1.05, minZ);
    const bowHull = new THREE.Mesh(bowGeo, paintTeal);
    bowHull.position.set(0, dy - 1.05, minZ);
    this.root.add(bowHull);

    const bowDeckGeo = new THREE.ExtrudeGeometry(bowShape, { depth: 0.24, bevelEnabled: false });
    bowDeckGeo.rotateX(-Math.PI / 2);
    applyWorldUVs(bowDeckGeo, 0, dy - 0.24, minZ);
    const bowDeck = new THREE.Mesh(bowDeckGeo, this.deckWoodMat);
    bowDeck.position.set(0, dy - 0.24, minZ);
    this.root.add(bowDeck);

    // Dark-wood stempost sealing the bow apex
    const stemPost = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.98, 0.28), beamMat);
    stemPost.position.set(0, dy + 0.05, SHIP.bowTipZ - 0.02);
    stemPost.rotation.x = 0.22;
    this.root.add(stemPost);

    // Side & bow gunwales meeting tightly
    for (const side of [-1, 1] as const) {
      const dx = side * (hw - 0.22);
      const len = Math.hypot(dx, tipLen) + 0.1;
      const midX = side * ((hw + 0.22) * 0.5);
      const midZ = (minZ + SHIP.bowTipZ) * 0.5;
      const ang = Math.atan2(dx, tipLen);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.78, len), paintTeal);
      rail.position.set(midX, dy + 0.44, midZ);
      rail.rotation.y = ang;
      this.root.add(rail);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, len), paintCream);
      cap.position.set(midX, dy + 0.94, midZ);
      cap.rotation.y = ang;
      this.root.add(cap);
    }

    // Small bowsprit with brass collar
    const sprit = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 2.5, 6), beamMat);
    sprit.rotation.x = Math.PI / 2 + 0.22;
    sprit.position.set(0, dy + 1.15, SHIP.bowTipZ - 1.0);
    this.root.add(sprit);
    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.13, 0.1, 8),
      new THREE.MeshLambertMaterial({ color: 0xf4c542, flatShading: true }),
    );
    collar.rotation.x = Math.PI / 2 + 0.22;
    collar.position.set(0, dy + 0.96, SHIP.bowTipZ - 0.22);
    this.root.add(collar);
  }

  private buildCargoHoist(): void {
    const wood = new THREE.MeshLambertMaterial({ color: 0x6f3e21, flatShading: true });
    const brass = new THREE.MeshLambertMaterial({ color: 0xf4c542, flatShading: true });
    const ropeMat = new THREE.MeshLambertMaterial({ color: 0xe6c174 });
    const hz = -3.22;

    // A-frame gantry beside bow hatch
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.65, 0.18), wood);
    post.position.set(1.05, SHIP.deckY + 1.32, hz);
    this.root.add(post);

    const boom = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.16, 0.16), wood);
    boom.position.set(0.48, SHIP.deckY + 2.58, hz);
    this.root.add(boom);

    const pulley = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.12, 10), brass);
    pulley.rotation.x = Math.PI / 2;
    pulley.position.set(0, SHIP.deckY + 2.42, hz);
    this.root.add(pulley);

    // Crank handle at deck level
    const crankPivot = new THREE.Group();
    crankPivot.position.set(1.05, SHIP.deckY + 0.95, hz + 0.14);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.42, 0.08), brass);
    arm.position.y = 0.18;
    crankPivot.add(arm);
    this.root.add(crankPivot);
    this.hoistCrankPivot = crankPivot;

    // Hanging cable + wooden basket
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1, 5), ropeMat);
    this.root.add(rope);
    this.hoistRopeMesh = rope;

    const basket = new THREE.Group();
    const bFloor = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.08, 1.0), this.freshPlankMat);
    basket.add(bFloor);
    for (const sx of [-0.46, 0.46]) {
      for (const sz of [-0.46, 0.46]) {
        const corner = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.65, 4), ropeMat);
        corner.position.set(sx, 0.34, sz);
        basket.add(corner);
      }
    }
    basket.position.set(0, SHIP.holdFloorY + 0.08, hz);
    this.root.add(basket);
    this.hoistBasketGroup = basket;

    const hl = this.createHighlightBox(0.9, 1.2, 0.9);
    hl.position.set(1.05, SHIP.deckY + 0.95, hz);
    this.root.add(hl);
    this.stationHighlight.set('cargo_hoist', hl);
  }

  private buildVaporEngineRoom(slots: DamageSlot[]): void {
    const steelMat = new THREE.MeshLambertMaterial({ color: 0x37434d, flatShading: true });
    const copperMat = new THREE.MeshLambertMaterial({ color: 0xd17a45, flatShading: true });
    const redValveMat = new THREE.MeshLambertMaterial({ color: 0xe64833, flatShading: true });
    const guardMat = new THREE.MeshLambertMaterial({ color: 0xf4c542, flatShading: true });
    const ey = SHIP.engineFloorY; // -2.8

    // Engine room floor (riveted iron steel plates)
    const floorGeo = new THREE.BoxGeometry(5.9, 0.25, 12.1);
    applyWorldUVs(floorGeo, 0, ey - 0.12, 0);
    const floor = new THREE.Mesh(floorGeo, steelMat);
    floor.position.set(0, ey - 0.12, 0);
    this.root.add(floor);

    // Bay-by-bay side steel walls with watertight cutouts for lower damage slots (y < 0)!
    const wallMinY = ey;
    const wallMaxY = 0.05;
    for (const side of [-1, 1] as const) {
      const wallX = side * SHIP.hullWallX;
      for (const bay of HULL_BAYS) {
        const lowSlot = slots.find((s) => s.side === side && s.bayIndex === bay.index && s.y < -0.2);
        if (!lowSlot) {
          const wGeo = new THREE.BoxGeometry(SHIP.hullPlankThick, wallMaxY - wallMinY, bay.lengthZ + 0.02);
          applyWorldUVs(wGeo, wallX, (wallMinY + wallMaxY) * 0.5, bay.centerZ);
          const wall = new THREE.Mesh(wGeo, this.ironHullMat);
          wall.position.set(wallX, (wallMinY + wallMaxY) * 0.5, bay.centerZ);
          this.root.add(wall);
        } else {
          const slotMinY = lowSlot.y - 0.25;
          const slotMaxY = lowSlot.y + 0.25;
          const bH = Math.max(0.05, slotMinY - wallMinY);
          const tH = Math.max(0.05, wallMaxY - slotMaxY);
          const botGeo = new THREE.BoxGeometry(SHIP.hullPlankThick, bH + 0.01, bay.lengthZ + 0.02);
          applyWorldUVs(botGeo, wallX, wallMinY + bH * 0.5, bay.centerZ);
          const bot = new THREE.Mesh(botGeo, this.ironHullMat);
          bot.position.set(wallX, wallMinY + bH * 0.5, bay.centerZ);
          this.root.add(bot);
          const topGeo = new THREE.BoxGeometry(SHIP.hullPlankThick, tH + 0.01, bay.lengthZ + 0.02);
          applyWorldUVs(topGeo, wallX, slotMaxY + tH * 0.5, bay.centerZ);
          const top = new THREE.Mesh(topGeo, this.ironHullMat);
          top.position.set(wallX, slotMaxY + tH * 0.5, bay.centerZ);
          this.root.add(top);
        }
      }
      // Riveted vertical steel ribs inside engine room
      for (const rz of RIB_Z_POSITIONS) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.85, 0.18), steelMat);
        rib.position.set(side * 2.67, ey + 1.42, rz);
        this.root.add(rib);
      }
    }
    const bowW = new THREE.Mesh(new THREE.BoxGeometry(6.0, 2.9, 0.36), steelMat);
    bowW.position.set(0, ey + 1.4, -6.02);
    this.root.add(bowW);
    const sternW = new THREE.Mesh(new THREE.BoxGeometry(6.0, 2.9, 0.36), steelMat);
    sternW.position.set(0, ey + 1.4, 6.06);
    this.root.add(sternW);

    // Lower staircase descending from hold (-1.35, 0) to engine room (-4.05, -2.8)
    const ls = SHIP.lowerStair!;
    const sW = ls.maxX - ls.minX;
    for (let i = 0; i < 10; i++) {
      const t = i / 9;
      const y = ey + t * (SHIP.holdFloorY - ey) - 0.06;
      const z = ls.bottomZ + t * (ls.topZ - ls.bottomZ);
      const step = new THREE.Mesh(new THREE.BoxGeometry(sW, 0.14, 0.32), this.rustTrimMat);
      step.position.set((ls.minX + ls.maxX) * 0.5, y, z);
      this.root.add(step);
    }

    // Yellow/rust safety guardrail around the lower-stair opening in the middle hold!
    const lsLen = ls.openingMaxZ - ls.openingMinZ;
    const innerRail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.88, lsLen), guardMat);
    innerRail.position.set(ls.maxX, 0.44, (ls.openingMinZ + ls.openingMaxZ) * 0.5);
    this.root.add(innerRail);
    const innerCap = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, lsLen + 0.06), this.rustTrimMat);
    innerCap.position.set(ls.maxX, 0.9, (ls.openingMinZ + ls.openingMaxZ) * 0.5);
    this.root.add(innerCap);
    const frontRail = new THREE.Mesh(new THREE.BoxGeometry(sW + 0.16, 0.88, 0.1), guardMat);
    frontRail.position.set((ls.minX + ls.maxX) * 0.5, 0.44, ls.openingMinZ);
    this.root.add(frontRail);
    const frontCap = new THREE.Mesh(new THREE.BoxGeometry(sW + 0.2, 0.08, 0.16), this.rustTrimMat);
    frontCap.position.set((ls.minX + ls.maxX) * 0.5, 0.9, ls.openingMinZ);
    this.root.add(frontCap);

    // Lower watertight bulkhead at z = 0 with sliding door
    const leftB = new THREE.Mesh(new THREE.BoxGeometry(2.04, 2.8, 0.26), this.rustTrimMat);
    leftB.position.set(-1.8, ey + 1.4, 0);
    this.root.add(leftB);
    const rightB = leftB.clone();
    rightB.position.x = 1.8;
    this.root.add(rightB);
    const topB = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.72, 0.26), this.rustTrimMat);
    topB.position.set(0, ey + 2.44, 0);
    this.root.add(topB);

    const door = new THREE.Mesh(new THREE.BoxGeometry(1.52, 2.12, 0.14), steelMat);
    door.position.set(0, ey + 1.06, 0);
    this.root.add(door);
    const dWheel = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.055, 6, 12), redValveMat);
    dWheel.position.set(0, ey + 1.2, 0.1);
    this.root.add(dWheel);
    this.lowerDoorMesh = door;
    this.lowerDoorWheel = dWheel;

    const hlDoor = this.createHighlightBox(1.75, 2.25, 0.55);
    hlDoor.position.set(0, ey + 1.12, 0);
    this.root.add(hlDoor);
    this.stationHighlight.set('bulkhead_lower', hlDoor);

    // Coal Boiler furnace centerpiece at (0, ey, -4.65)
    const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.96, 2.25, 12), steelMat);
    boiler.position.set(0, ey + 1.12, -4.65);
    this.root.add(boiler);
    const firebox = new THREE.Mesh(
      new THREE.BoxGeometry(0.86, 0.72, 0.18),
      new THREE.MeshBasicMaterial({ color: 0xff6b22 }),
    );
    firebox.position.set(0, ey + 0.78, -3.72);
    this.root.add(firebox);
    this.boilerFireMesh = firebox;

    // Pressure gauge + rotating needle
    const gauge = new THREE.Mesh(
      new THREE.CircleGeometry(0.24, 12),
      new THREE.MeshBasicMaterial({ color: 0xfff8e7 }),
    );
    gauge.position.set(0, ey + 1.65, -3.7);
    this.root.add(gauge);
    const needle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.2, 0.02), redValveMat);
    needle.position.set(0, ey + 1.65, -3.68);
    this.root.add(needle);
    this.boilerGaugeNeedle = needle;

    // Copper steam pipes ascending into deck funnels + running aft along treasure vault ceiling
    for (const px of [-0.55, 0.55]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 6.2, 8), copperMat);
      pipe.position.set(px, ey + 3.2, -4.65);
      this.root.add(pipe);
    }
    for (const px of [-1.45, 1.45]) {
      const runPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 5.4, 7), copperMat);
      runPipe.rotation.x = Math.PI / 2;
      runPipe.position.set(px, ey + 2.48, 3.0);
      this.root.add(runPipe);
    }

    // Coal Pile at (-1.85, ey, -4.65)
    const coalMat = new THREE.MeshLambertMaterial({ color: 0x1c1f24, flatShading: true });
    const coalPile = new THREE.Mesh(new THREE.ConeGeometry(0.75, 0.72, 7), coalMat);
    coalPile.position.set(-1.85, ey + 0.36, -4.65);
    this.root.add(coalPile);

    // Steam release red valve wheel at (1.65, ey, -4.65)
    const valvePipe = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.35, 8), copperMat);
    valvePipe.position.set(1.65, ey + 0.68, -4.65);
    this.root.add(valvePipe);
    const valveWheel = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.06, 6, 12), redValveMat);
    valveWheel.position.set(1.65, ey + 1.15, -4.45);
    this.root.add(valveWheel);

    // Warm furnace glow & stern treasure vault lights
    for (const [lx, ly, lz, color, inten] of [
      [0, ey + 2.0, -3.2, 0xff8c42, 2.0],
      [0, ey + 2.1, 2.5, 0xffcb80, 1.9],
      [0, ey + 2.1, 4.7, 0xffd578, 1.75],
    ] as const) {
      const l = new THREE.PointLight(color, inten, 10, 1.3);
      l.position.set(lx, ly, lz);
      this.root.add(l);
    }
    const vaultLamp = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.22, 0.28),
      new THREE.MeshBasicMaterial({ color: 0xffe08a }),
    );
    vaultLamp.position.set(0, ey + 2.42, 3.8);
    this.root.add(vaultLamp);

    const hlBoiler = this.createHighlightBox(1.9, 2.1, 1.4);
    hlBoiler.position.set(0, ey + 1.05, -4.2);
    this.root.add(hlBoiler);
    this.stationHighlight.set('coal_boiler', hlBoiler);

    const hlCoal = this.createHighlightBox(1.4, 1.0, 1.4);
    hlCoal.position.set(-1.85, ey + 0.5, -4.65);
    this.root.add(hlCoal);
    this.stationHighlight.set('coal_pile', hlCoal);

    const hlValve = this.createHighlightBox(0.95, 1.1, 0.95);
    hlValve.position.set(1.65, ey + 1.05, -4.5);
    this.root.add(hlValve);
    this.stationHighlight.set('steam_valve', hlValve);
  }

  private buildVaporFunnels(): void {
    const blackMat = new THREE.MeshLambertMaterial({ color: 0x262c34, flatShading: true });
    const rustMat = this.rustTrimMat;
    const smokeMat = new THREE.MeshBasicMaterial({ color: 0xd8dfe6, transparent: true, opacity: 0.55 });

    for (const fx of [-1.45, 1.45]) {
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.54, 3.6, 10), rustMat);
      stack.position.set(fx, SHIP.deckY + 1.8, -4.95);
      this.root.add(stack);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.5, 0.65, 10), blackMat);
      band.position.set(fx, SHIP.deckY + 3.25, -4.95);
      this.root.add(band);

      for (let i = 0; i < 3; i++) {
        const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.35 + i * 0.14, 0), smokeMat);
        puff.position.set(fx, SHIP.deckY + 4.1 + i * 0.85, -4.95 + i * 0.5);
        this.root.add(puff);
        this.funnelSmokeMeshes.push(puff);
      }
    }
  }

  private buildChaosVisuals(): void {
    // 1. Towering Rogue Wave wall
    const wg = new THREE.Group();
    const waveMat = new THREE.MeshLambertMaterial({
      color: 0x0e6e94,
      transparent: true,
      opacity: 0.86,
      flatShading: true,
    });
    const crestMat = new THREE.MeshBasicMaterial({ color: 0xf0fcff });
    const wall = new THREE.Mesh(new THREE.BoxGeometry(22, 6.2, 2.8), waveMat);
    wall.position.y = 3.2;
    wg.add(wall);
    const crest = new THREE.Mesh(new THREE.BoxGeometry(22.2, 0.85, 3.2), crestMat);
    crest.position.y = 6.2;
    wg.add(crest);
    wg.visible = false;
    this.root.add(wg);
    this.rogueWaveGroup = wg;

    // 2. Articulated purple Kraken Tentacle
    const tg = new THREE.Group();
    const tentMat = new THREE.MeshLambertMaterial({ color: 0x8e44ad, flatShading: true });
    const suctionMat = new THREE.MeshLambertMaterial({ color: 0xf5b7e8, flatShading: true });
    for (let i = 0; i < 5; i++) {
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.32 - i * 0.045, 0.36 - i * 0.04, 0.72, 7), tentMat);
      seg.position.set(i * 0.18, i * 0.56, Math.sin(i * 0.7) * 0.12);
      seg.rotation.z = -0.22 - i * 0.1;
      tg.add(seg);
      const cup = new THREE.Mesh(new THREE.SphereGeometry(0.08, 5, 5), suctionMat);
      cup.position.set(seg.position.x - 0.24, seg.position.y, seg.position.z);
      tg.add(cup);
    }
    tg.visible = false;
    this.root.add(tg);
    this.tentacleGroup = tg;
  }

  private buildLifeboat(): void {
    this.lifeboatCrates = [];
    const st = getStation('lifeboat');
    if (!st) return;

    const g = new THREE.Group();
    const whiteMat = new THREE.MeshLambertMaterial({ color: 0xfff8e7, flatShading: true });
    const redMat = new THREE.MeshLambertMaterial({ color: 0xe64833, flatShading: true });
    const woodMat = this.trimWoodMat;
    const ironMat = new THREE.MeshLambertMaterial({ color: 0x2f353b, flatShading: true });

    // Small davit arms bolted on port quarterdeck
    const hullX = -SHIP.deckMaxX;
    g.position.set(hullX - 0.58, SHIP.poopY + 0.12, st.z);

    for (const dz of [-0.62, 0.62]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.05, 0.12), ironMat);
      post.position.set(0.56, 0.35, dz);
      g.add(post);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.1, 0.1), ironMat);
      arm.position.set(0.28, 0.85, dz);
      g.add(arm);
    }

    // Compact stylized white & red lifeboat hull
    const boatBase = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.36, 1.65), whiteMat);
    boatBase.position.y = 0.08;
    g.add(boatBase);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.11, 1.68), redMat);
    stripe.position.y = 0.18;
    g.add(stripe);
    const bowCone = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.52, 4), whiteMat);
    bowCone.rotation.x = -Math.PI / 2;
    bowCone.rotation.y = Math.PI / 4;
    bowCone.position.set(0, 0.1, -1.0);
    g.add(bowCone);

    // Bench & up to 4 mini saved-cargo crates
    const bench = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.06, 0.24), woodMat);
    bench.position.set(0, 0.26, 0);
    g.add(bench);

    const crateColors = [0xe67e22, 0x3498db, 0xf1c40f, 0x8e44ad];
    const offsets: [number, number][] = [
      [-0.14, -0.36],
      [0.14, -0.36],
      [-0.14, 0.36],
      [0.14, 0.36],
    ];
    for (let i = 0; i < 4; i++) {
      const crate = new THREE.Mesh(
        new THREE.BoxGeometry(0.26, 0.24, 0.26),
        new THREE.MeshLambertMaterial({ color: crateColors[i], flatShading: true }),
      );
      crate.position.set(offsets[i][0], 0.38, offsets[i][1]);
      crate.visible = false;
      g.add(crate);
      this.lifeboatCrates.push(crate);
    }

    this.root.add(g);

    const hl = this.createHighlightBox(1.2, 1.1, 1.9);
    hl.position.set(st.x, st.y + 0.55, st.z);
    this.root.add(hl);
    this.stationHighlight.set('lifeboat', hl);
  }

  private buildMonkey(): void {
    const g = new THREE.Group();
    const furMat = new THREE.MeshLambertMaterial({ color: 0x8b5a2b, flatShading: true });
    const creamMat = new THREE.MeshLambertMaterial({ color: 0xf4d8b1, flatShading: true });
    const whiteMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
    const blueMat = new THREE.MeshLambertMaterial({ color: 0x1a8fe3, flatShading: true });
    const redMat = new THREE.MeshLambertMaterial({ color: 0xe64833, flatShading: true });

    const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.06, 0.32, 6), furMat);
    legL.position.set(-0.1, 0.16, 0);
    g.add(legL);
    const legR = legL.clone();
    legR.position.x = 0.1;
    g.add(legR);
    this.monkeyLegL = legL;
    this.monkeyLegR = legR;

    const body = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 7), furMat);
    body.scale.set(0.95, 1.15, 0.9);
    body.position.y = 0.5;
    g.add(body);

    // Cute red sailor scarf
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.045, 5, 10), redMat);
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 0.72;
    g.add(scarf);

    // Head + ears + snout + eyes
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 9, 7), furMat);
    head.position.set(0, 0.9, 0);
    g.add(head);
    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.12, 7, 6), creamMat);
    snout.position.set(0, 0.85, -0.15);
    g.add(snout);
    for (const sx of [-0.21, 0.21]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.075, 6, 6), creamMat);
      ear.position.set(sx, 0.92, 0);
      g.add(ear);
    }
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x162330 });
    for (const sx of [-0.07, 0.07]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 6), eyeMat);
      eye.position.set(sx, 0.94, -0.18);
      g.add(eye);
    }

    // Little white sailor cap with blue ribbon
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.12, 8), whiteMat);
    cap.position.set(0, 1.1, 0);
    g.add(cap);
    const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(0.152, 0.162, 0.035, 8), blueMat);
    ribbon.position.set(0, 1.05, 0);
    g.add(ribbon);

    // Curled tail
    const tail = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.035, 5, 10, Math.PI * 1.4), furMat);
    tail.rotation.y = Math.PI / 2;
    tail.position.set(0, 0.45, 0.26);
    g.add(tail);

    // Carried plank
    const plank = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.09, 0.24), this.freshPlankMat);
    plank.position.set(0, 0.62, -0.34);
    plank.visible = false;
    g.add(plank);
    this.monkeyPlank = plank;

    // Floating nameplate sprite "Coco"
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 48;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'rgba(16, 30, 44, 0.8)';
    ctx.beginPath();
    ctx.roundRect(10, 6, 140, 36, 14);
    ctx.fill();
    ctx.fillStyle = '#ffd54f';
    ctx.font = 'bold 22px Fredoka, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🐒 Coco', 80, 25);
    const tex = new THREE.CanvasTexture(canvas);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    sprite.position.set(0, 1.48, 0);
    sprite.scale.set(1.05, 0.32, 1);
    g.add(sprite);

    g.visible = false;
    this.root.add(g);
    this.monkeyGroup = g;
  }

  private buildHelm(): { wheel: THREE.Group; ropeTie: THREE.Mesh } {
    const st = getStation('helm')!;
    const wood = new THREE.MeshLambertMaterial({ color: 0x6f3e21, flatShading: true });
    const brass = new THREE.MeshLambertMaterial({ color: 0xf4c542, flatShading: true });

    const ped = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.02, 0.42), wood);
    ped.position.set(st.x, st.y + 0.51, st.z);
    this.root.add(ped);

    const compassBase = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.14, 10), brass);
    compassBase.position.set(st.x, st.y + 1.08, st.z - 0.06);
    this.root.add(compassBase);
    const compassFace = new THREE.Mesh(
      new THREE.CircleGeometry(0.13, 10),
      new THREE.MeshBasicMaterial({ color: 0xeef6ff }),
    );
    compassFace.rotation.x = -Math.PI / 2;
    compassFace.position.set(st.x, st.y + 1.16, st.z - 0.06);
    this.root.add(compassFace);

    const wheel = new THREE.Group();
    wheel.position.set(st.x, st.y + 1.05, st.z + 0.28);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.06, 7, 14), wood);
    wheel.add(rim);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.12, 8), brass);
    hub.rotation.x = Math.PI / 2;
    wheel.add(hub);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.18, 5), wood);
      spoke.rotation.z = a;
      wheel.add(spoke);
    }
    this.root.add(wheel);

    const ropeTie = new THREE.Mesh(
      new THREE.TorusGeometry(0.55, 0.075, 6, 12),
      new THREE.MeshLambertMaterial({ color: 0xf0cf85 }),
    );
    ropeTie.position.copy(wheel.position);
    ropeTie.rotation.y = Math.PI / 2;
    ropeTie.visible = false;
    this.root.add(ropeTie);

    const hl = this.createHighlightBox(1.25, 1.65, 1.0);
    hl.position.set(st.x, st.y + 0.88, st.z + 0.1);
    this.root.add(hl);
    this.stationHighlight.set('helm', hl);

    return { wheel, ropeTie };
  }

  private buildCauldron(): { tar: THREE.Mesh; fire: THREE.Mesh } {
    const st = getStation('cauldron')!;
    const iron = new THREE.MeshLambertMaterial({ color: 0x2f353b, flatShading: true });
    const ember = new THREE.MeshBasicMaterial({ color: 0xff7033 });
    const tarMat = new THREE.MeshBasicMaterial({ color: 0x111216 });

    const fire = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.56, 0.22, 8), ember);
    fire.position.set(st.x, st.y + 0.11, st.z);
    this.root.add(fire);

    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.42, 0.75, 10), iron);
    pot.position.set(st.x, st.y + 0.55, st.z);
    this.root.add(pot);

    const tarSurface = new THREE.Mesh(new THREE.CircleGeometry(0.45, 10), tarMat);
    tarSurface.rotation.x = -Math.PI / 2;
    tarSurface.position.set(st.x, st.y + 0.93, st.z);
    this.root.add(tarSurface);

    const hl = this.createHighlightBox(1.25, 1.25, 1.25);
    hl.position.set(st.x, st.y + 0.65, st.z);
    this.root.add(hl);
    this.stationHighlight.set('cauldron', hl);

    return { tar: tarSurface, fire };
  }

  private buildPlankRacks(): void {
    const buildRack = (id: 'plank_rack_deck' | 'plank_rack_hold', outArr: THREE.Mesh[]) => {
      const st = getStation(id);
      if (!st) return;
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.18, 1.45), this.trimWoodMat);
      base.position.set(st.x, st.y + 0.09, st.z);
      this.root.add(base);

      for (let i = 0; i < 6; i++) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 1.25), this.freshPlankMat);
        p.position.set(
          st.x + ((i % 2) - 0.5) * 0.34,
          st.y + 0.24 + Math.floor(i / 2) * 0.12,
          st.z,
        );
        this.root.add(p);
        outArr.push(p);
      }

      const hl = this.createHighlightBox(1.15, 0.9, 1.6);
      hl.position.set(st.x, st.y + 0.45, st.z);
      this.root.add(hl);
      this.stationHighlight.set(id, hl);
    };

    buildRack('plank_rack_deck', this.deckPlankMeshes);
    buildRack('plank_rack_hold', this.holdPlankMeshes);
  }

  private buildBilgePump(): { handle: THREE.Group; algae: THREE.Mesh } {
    const st = getStation('bilge_pump')!;
    const metal = new THREE.MeshLambertMaterial({ color: 0x3b6e8c, flatShading: true });
    const brass = new THREE.MeshLambertMaterial({ color: 0xf4c542, flatShading: true });

    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 1.15, 8), metal);
    body.position.set(st.x, st.y + 0.58, st.z);
    this.root.add(body);

    const spout = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.16, 0.18), brass);
    spout.position.set(st.x + 0.35, st.y + 0.9, st.z);
    this.root.add(spout);

    const handle = new THREE.Group();
    handle.position.set(st.x, st.y + 1.15, st.z);
    const lever = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.1, 0.1), brass);
    lever.position.x = -0.35;
    handle.add(lever);
    this.root.add(handle);

    const algae = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.36, 0),
      new THREE.MeshLambertMaterial({ color: 0x4caf50, flatShading: true }),
    );
    algae.position.set(st.x, st.y + 1.25, st.z);
    algae.visible = false;
    this.root.add(algae);

    const hl = this.createHighlightBox(1.15, 1.55, 1.1);
    hl.position.set(st.x, st.y + 0.78, st.z);
    this.root.add(hl);
    this.stationHighlight.set('bilge_pump', hl);

    return { handle, algae };
  }

  private createDamageVisual(s: DamageSlot): DamageVisual {
    const group = new THREE.Group();
    group.position.set(s.x, s.y, s.z);
    group.rotation.y = s.side > 0 ? -Math.PI / 2 : Math.PI / 2;

    const w = s.widthZ;
    const h = SHIP.damageRowMaxY - SHIP.damageRowMinY + 0.008;
    const d = SHIP.hullPlankThick;

    const intactPlank = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, h, d), this.hullWoodMat);
    group.add(intactPlank);

    const crackGroup = new THREE.Group();
    crackGroup.add(intactPlank.clone());
    const fissure = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.72, 0.09, d + 0.03),
      new THREE.MeshBasicMaterial({ color: 0x0b1622 }),
    );
    fissure.rotation.z = 0.22;
    crackGroup.add(fissure);
    group.add(crackGroup);

    const rottenPlank = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.01, h, d + 0.035),
      this.rottenPlankMat,
    );
    group.add(rottenPlank);

    const splintersGroup = new THREE.Group();
    for (const sx of [-w * 0.48, w * 0.48]) {
      const sp = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, d + 0.02), this.trimWoodMat);
      sp.position.set(sx, 0.08 * Math.sign(sx), 0);
      sp.rotation.z = sx > 0 ? 0.35 : -0.35;
      splintersGroup.add(sp);
    }
    group.add(splintersGroup);

    const newPlankGroup = new THREE.Group();
    const freshPlank = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.04, h, d + 0.01),
      this.freshPlankMat,
    );
    newPlankGroup.add(freshPlank);

    const nailMat = new THREE.MeshBasicMaterial({ color: 0xffe066 });
    const nails: THREE.Mesh[] = [];
    for (const nx of [-w * 0.36, 0, w * 0.36]) {
      const n = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.08, 6), nailMat);
      n.rotation.x = Math.PI / 2;
      n.position.set(nx, 0.02, d * 0.5 + 0.02);
      n.visible = false;
      newPlankGroup.add(n);
      nails.push(n);
    }
    group.add(newPlankGroup);

    const jetGeo = new THREE.ConeGeometry(0.24, 2.1, 8);
    jetGeo.rotateX(Math.PI / 2);
    jetGeo.translate(0, 0, 1.05);
    const jetMesh = new THREE.Mesh(
      jetGeo,
      new THREE.MeshBasicMaterial({ color: 0x8be8ff, transparent: true, opacity: 0.72 }),
    );
    jetMesh.position.z = 0.04;
    group.add(jetMesh);

    const ringMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.46, 0.56, 16),
      new THREE.MeshBasicMaterial({ color: 0xffd54f, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
    );
    ringMesh.position.z = d * 0.5 + 0.06;
    ringMesh.visible = false;
    group.add(ringMesh);

    this.root.add(group);
    return { group, intactPlank, crackGroup, rottenPlank, splintersGroup, newPlankGroup, nails, jetMesh, ringMesh };
  }

  private createPortholeVisual(ph: PortholeSlot): PortholeVisual {
    const group = new THREE.Group();
    group.position.set(ph.x, ph.y, ph.z);
    group.rotation.y = ph.side > 0 ? -Math.PI / 2 : Math.PI / 2;

    const brassMat = new THREE.MeshLambertMaterial({ color: 0xd9a72e, flatShading: true });
    const bronzeMat = new THREE.MeshLambertMaterial({ color: 0x99701e, flatShading: true });
    const d = SHIP.hullPlankThick;

    // Inner & outer brass flange rings fitted flush against circular cutout
    const frame = new THREE.Mesh(new THREE.TorusGeometry(0.265, 0.052, 8, 18), brassMat);
    frame.position.z = d * 0.5 + 0.008;
    group.add(frame);

    const outerFrame = new THREE.Mesh(new THREE.TorusGeometry(0.265, 0.048, 8, 16), brassMat);
    outerFrame.position.z = -d * 0.5 - 0.008;
    group.add(outerFrame);

    // Inner brass hinge pin bolted tightly to the frame!
    const hingePin = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.24, 6), bronzeMat);
    hingePin.position.set(-0.29, 0, d * 0.5 + 0.04);
    group.add(hingePin);

    const glassMesh = new THREE.Mesh(
      new THREE.CircleGeometry(0.25, 16),
      new THREE.MeshBasicMaterial({
        color: 0xb6eeff,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
      }),
    );
    glassMesh.position.z = 0.0;
    group.add(glassMesh);

    const crackLines = new THREE.Group();
    const cMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (const ang of [0.3, 1.4, 2.6]) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.022, 0.02), cMat);
      line.rotation.z = ang;
      line.position.z = 0.03;
      crackLines.add(line);
    }
    crackLines.visible = false;
    group.add(crackLines);

    const boardGroup = new THREE.Group();
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(0.76, 0.42, 0.09),
      this.freshPlankMat,
    );
    board.position.z = d * 0.5 + 0.05;
    boardGroup.add(board);

    const nailMat = new THREE.MeshBasicMaterial({ color: 0xffe066 });
    const nails: THREE.Mesh[] = [];
    for (const nx of [-0.26, 0, 0.26]) {
      const n = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.06, 6), nailMat);
      n.rotation.x = Math.PI / 2;
      n.position.set(nx, 0, d * 0.5 + 0.1);
      n.visible = false;
      boardGroup.add(n);
      nails.push(n);
    }
    boardGroup.visible = false;
    group.add(boardGroup);

    // Swinging bronze shutter mounted directly on the hinge pin & lying flat on wall when open!
    const shutterPivot = new THREE.Group();
    shutterPivot.position.set(-0.29, 0, d * 0.5 + 0.045);
    const shutterDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.045, 14),
      bronzeMat,
    );
    shutterDisc.rotation.x = Math.PI / 2;
    shutterDisc.position.x = 0.29;
    shutterPivot.add(shutterDisc);
    const sBar = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.065, 0.06), brassMat);
    sBar.position.set(0.29, 0, 0.028);
    shutterPivot.add(sBar);
    shutterPivot.rotation.y = -Math.PI * 0.94; // opens flush against the inner plank wall!
    group.add(shutterPivot);

    const jetGeo = new THREE.ConeGeometry(0.2, 1.75, 8);
    jetGeo.rotateX(Math.PI / 2);
    jetGeo.translate(0, 0, 0.88);
    const jetMesh = new THREE.Mesh(
      jetGeo,
      new THREE.MeshBasicMaterial({ color: 0x8be8ff, transparent: true, opacity: 0.68 }),
    );
    jetMesh.position.z = 0.06;
    jetMesh.visible = false;
    group.add(jetMesh);

    const ringMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.34, 0.42, 16),
      new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
    );
    ringMesh.position.z = d * 0.5 + 0.1;
    ringMesh.visible = false;
    group.add(ringMesh);

    this.root.add(group);
    return { group, glassMesh, crackLines, boardGroup, nails, shutterPivot, jetMesh, ringMesh };
  }

  private createHighlightBox(w: number, h: number, d: number): THREE.Mesh {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshBasicMaterial({
        color: 0xffe873,
        wireframe: true,
        transparent: true,
        opacity: 0.55,
      }),
    );
    m.visible = false;
    return m;
  }

  private createCargoGroup(c: CargoItem): THREE.Group {
    const g = new THREE.Group();
    const woodMat = new THREE.MeshLambertMaterial({ color: 0xa46835, flatShading: true });
    const darkWoodMat = new THREE.MeshLambertMaterial({ color: 0x5c3418, flatShading: true });
    const brassMat = new THREE.MeshLambertMaterial({ color: 0xf1c40f, flatShading: true });
    const ironMat = new THREE.MeshLambertMaterial({ color: 0x2c343d, flatShading: true });

    if (c.kind === 'spices') {
      // Open wooden crate overflowing with colorful spice mounds & burlap bag
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.34, 0.7), woodMat);
      crate.position.y = 0.17;
      g.add(crate);
      for (const [sx, sz] of [[-0.31, -0.31], [0.31, -0.31], [-0.31, 0.31], [0.31, 0.31]]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.44, 0.08), darkWoodMat);
        post.position.set(sx, 0.22, sz);
        g.add(post);
      }
      const spices: [number, number, number][] = [
        [-0.14, 0.0, 0xf39c12], // saffron
        [0.14, -0.1, 0xc0392b], // paprika
        [0.08, 0.14, 0x8d5524], // cinnamon
      ];
      for (const [mx, mz, col] of spices) {
        const mound = new THREE.Mesh(
          new THREE.ConeGeometry(0.2, 0.26, 7),
          new THREE.MeshLambertMaterial({ color: col, flatShading: true }),
        );
        mound.position.set(mx, 0.45, mz);
        g.add(mound);
      }
    } else if (c.kind === 'porcelain') {
      // Cushioned shipping tray holding gleaming white-and-cobalt imperial vases
      const tray = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.26, 0.72), darkWoodMat);
      tray.position.y = 0.13;
      g.add(tray);
      const felt = new THREE.Mesh(
        new THREE.BoxGeometry(0.62, 0.06, 0.62),
        new THREE.MeshLambertMaterial({ color: 0x1b4f72, flatShading: true }),
      );
      felt.position.y = 0.27;
      g.add(felt);
      const whiteGlaze = new THREE.MeshLambertMaterial({ color: 0xf7fbff, flatShading: true });
      const cobaltBand = new THREE.MeshLambertMaterial({ color: 0x2471a3, flatShading: true });
      for (const [vx, vz, s] of [[-0.14, -0.06, 1.0], [0.16, 0.12, 0.76]] as const) {
        const vase = new THREE.Group();
        vase.position.set(vx, 0.3, vz);
        vase.scale.setScalar(s);
        const belly = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 7), whiteGlaze);
        belly.scale.set(1, 1.25, 1);
        belly.position.y = 0.18;
        vase.add(belly);
        const band = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.025, 5, 10), cobaltBand);
        band.rotation.x = Math.PI / 2;
        band.position.y = 0.2;
        vase.add(band);
        const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, 0.16, 8), whiteGlaze);
        neck.position.y = 0.4;
        vase.add(neck);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.02, 5, 8), cobaltBand);
        rim.rotation.x = Math.PI / 2;
        rim.position.y = 0.48;
        vase.add(rim);
        g.add(vase);
      }
    } else if (c.kind === 'gold') {
      // Heavy iron-strapped chest stacked high with shiny gold ingots
      const chest = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.38, 0.56), darkWoodMat);
      chest.position.y = 0.19;
      g.add(chest);
      for (const sx of [-0.28, 0.28]) {
        const strap = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.4, 0.6), ironMat);
        strap.position.set(sx, 0.2, 0);
        g.add(strap);
      }
      const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.06), brassMat);
      clasp.position.set(0, 0.34, 0.3);
      g.add(clasp);
      const goldMat = new THREE.MeshLambertMaterial({ color: 0xffd54f, flatShading: true });
      const rows: [number, number, number][] = [
        [-0.17, 0.42, -0.09],
        [0.0, 0.42, -0.09],
        [0.17, 0.42, -0.09],
        [-0.08, 0.42, 0.09],
        [0.1, 0.42, 0.09],
        [-0.05, 0.52, -0.01],
        [0.11, 0.52, -0.01],
      ];
      for (const [ix, iy, iz] of rows) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.24), goldMat);
        bar.position.set(ix, iy, iz);
        bar.rotation.y = (ix + iz) * 0.25;
        g.add(bar);
      }
    } else if (c.kind === 'rum') {
      // Stout oak rum barrel with iron hoops & corked bottle on top
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.28, 0.64, 10),
        new THREE.MeshLambertMaterial({ color: 0x6f3e21, flatShading: true }),
      );
      barrel.position.y = 0.32;
      g.add(barrel);
      const belly = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.32, 0.34, 10),
        new THREE.MeshLambertMaterial({ color: 0x7c4627, flatShading: true }),
      );
      belly.position.y = 0.32;
      g.add(belly);
      for (const hy of [0.12, 0.32, 0.52]) {
        const hoop = new THREE.Mesh(new THREE.TorusGeometry(hy === 0.32 ? 0.325 : 0.288, 0.025, 5, 12), ironMat);
        hoop.rotation.x = Math.PI / 2;
        hoop.position.y = hy;
        g.add(hoop);
      }
      const bottle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.08, 0.24, 7),
        new THREE.MeshLambertMaterial({ color: 0x2e7d32, flatShading: true }),
      );
      bottle.position.set(0.08, 0.74, 0);
      g.add(bottle);
      const neck = new THREE.Mesh(
        new THREE.CylinderGeometry(0.028, 0.036, 0.1, 6),
        new THREE.MeshLambertMaterial({ color: 0x2e7d32, flatShading: true }),
      );
      neck.position.set(0.08, 0.9, 0);
      g.add(neck);
    } else if (c.kind === 'silk') {
      // Ornate lacquered box displaying lush rolled bolts of royal silk
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(0.74, 0.28, 0.68),
        new THREE.MeshLambertMaterial({ color: 0x7b241c, flatShading: true }),
      );
      base.position.y = 0.14;
      g.add(base);
      const rolls: [number, number, number, number][] = [
        [-0.14, 0.38, 0xe74c3c, 0xf7dc6f],
        [0.14, 0.38, 0x8e44ad, 0xf5b7b1],
        [0.0, 0.54, 0xf1c40f, 0xc0392b],
      ];
      for (const [rx, ry, col, sash] of rolls) {
        const bolt = new THREE.Mesh(
          new THREE.CylinderGeometry(0.115, 0.115, 0.58, 9),
          new THREE.MeshLambertMaterial({ color: col, flatShading: true }),
        );
        bolt.rotation.x = Math.PI / 2;
        bolt.position.set(rx, ry, 0);
        g.add(bolt);
        const ribbon = new THREE.Mesh(
          new THREE.CylinderGeometry(0.122, 0.122, 0.08, 9),
          new THREE.MeshLambertMaterial({ color: sash, flatShading: true }),
        );
        ribbon.rotation.x = Math.PI / 2;
        ribbon.position.set(rx, ry, 0);
        g.add(ribbon);
      }
    } else {
      // gems: reinforced emerald/gold treasure chest bursting with glowing crystals
      const chest = new THREE.Mesh(
        new THREE.BoxGeometry(0.74, 0.4, 0.56),
        new THREE.MeshLambertMaterial({ color: 0x117864, flatShading: true }),
      );
      chest.position.y = 0.2;
      g.add(chest);
      for (const sx of [-0.3, 0.3]) {
        const trim = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.6), brassMat);
        trim.position.set(sx, 0.21, 0);
        g.add(trim);
      }
      // Tilted open lid behind
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.1, 0.56), brassMat);
      lid.position.set(0, 0.54, -0.26);
      lid.rotation.x = -0.85;
      g.add(lid);
      const gems: [number, number, number, number][] = [
        [-0.16, 0.46, 0.04, 0x00e5ff],
        [0.02, 0.52, -0.02, 0xff4081],
        [0.18, 0.45, 0.08, 0xe040fb],
        [-0.04, 0.45, 0.12, 0x76ff03],
      ];
      for (const [gx, gy, gz, col] of gems) {
        const crystal = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.115, 0),
          new THREE.MeshBasicMaterial({ color: col }),
        );
        crystal.position.set(gx, gy, gz);
        crystal.rotation.set(gx * 4, gz * 5, 0.2);
        g.add(crystal);
      }
    }

    return g;
  }

  update(
    dt: number,
    ship: ShipMetrics,
    slots: DamageSlot[],
    portholes: PortholeSlot[],
    cargo: CargoItem[],
    props: LooseProp[],
    diveGull: DiveGullState,
    rogueWave: RogueWaveState,
    rats: RatEntity[],
    tentacle: TentacleState,
    fires: FireSpot[],
    monkey: MonkeyState,
    tarPuddles: TarPuddle[],
    swordfish: SwordfishState,
    boltPop: BoltPopState,
    crab: CrabState,
    whale: WhaleState,
    pirateShip: PirateShipState,
    projectiles: CannonballProj[],
    lifebuoy: LifebuoyState,
    phase: GamePhase,
    target: InteractTarget | null,
  ): void {
    this.elapsed += dt;

    // Ship bell swing when rung
    if (ship.bellRingTimer > 0.01) {
      this.bellPivot.rotation.z = Math.sin(this.elapsed * 26) * 0.55 * ship.bellRingTimer;
    } else {
      this.bellPivot.rotation.z *= Math.pow(0.05, dt);
    }

    // Dive-bombing seagull animation
    this.diveGullGroup.visible = diveGull.active;
    if (diveGull.active) {
      this.diveGullGroup.position.set(diveGull.x, diveGull.y, diveGull.z);
      const flap = Math.sin(this.elapsed * (diveGull.scared ? 24 : 16)) * 0.65;
      this.diveGullWingL.rotation.z = flap;
      this.diveGullWingR.rotation.z = -flap;
      this.diveGullGroup.rotation.y = diveGull.scared
        ? Math.PI * 0.75
        : Math.atan2(-diveGull.x, -0.75 - diveGull.z);
    }

    // Swirling feather burst after gull strikes or gets scared!
    const showFeathers = diveGull.featherBurstTimer > 0.05;
    for (let i = 0; i < this.featherMeshes.length; i++) {
      const f = this.featherMeshes[i];
      f.mesh.visible = showFeathers;
      if (!showFeathers) continue;
      const age = 3.2 - diveGull.featherBurstTimer;
      f.mesh.position.set(
        f.vx * age * 0.65,
        Math.max(SHIP.deckY + 0.2, 6.85 + Math.sin(age * 2 + i) * 0.6 - age * 0.9),
        -0.75 + f.vz * age * 0.55,
      );
      f.mesh.rotation.set(age * 4 + i, age * 3, age * 2);
    }

    // Helm rotation & rope tie
    this.wheelMesh.rotation.z = -ship.helmAngle * 2.1;
    this.ropeTieMesh.visible = ship.ropeAutopilotTimer > 0;

    // Rotating yardarm, wind-reactive billow & painted tear texture! (null on sail-less Vapor)
    if (this.yardPivot && this.sailMesh && this.windFlagPivot) {
      const targetYardRot = -ship.sailAngle * 0.44;
      this.yardPivot.rotation.y += (targetYardRot - this.yardPivot.rotation.y) * Math.min(1, dt * 6);
      const targetMat = ship.sailIntegrity < 0.85 ? this.sailMatTorn : this.sailMatClean;
      if (this.sailMesh.material !== targetMat) {
        this.sailMesh.material = targetMat;
      }
      const billow = 0.42 + ship.windEfficiency * 0.92 + Math.sin(this.elapsed * 3.4) * 0.08;
      this.sailMesh.scale.set(1, 1, billow);

      // Wind vane pennant at masthead points toward wind direction!
      const targetWindYaw = ship.windAngle * 0.85;
      this.windFlagPivot.rotation.y += (targetWindYaw - this.windFlagPivot.rotation.y) * Math.min(1, dt * 3.5);
      this.windFlagPivot.rotation.z = Math.sin(this.elapsed * 6.5) * 0.06;
    }

    // Deployed lifebuoy ring + rope trailing from stern rail
    if (this.sternBuoyRight) {
      this.sternBuoyRight.visible = !lifebuoy.active;
    }
    this.deployedBuoyGroup.visible = lifebuoy.active;
    this.deployedBuoyRope.visible = lifebuoy.active;
    if (lifebuoy.active) {
      const buoyY = SHIP.oceanY + 0.06 + Math.sin(this.elapsed * 3.2) * 0.08;
      this.deployedBuoyGroup.position.set(lifebuoy.x, buoyY, lifebuoy.z);
      this.deployedBuoyGroup.rotation.y += dt * 0.55;
      const anchor = new THREE.Vector3(
        getStation('lifebuoy_rack')?.x ?? SHIP.deckMaxX * 0.64,
        SHIP.poopY + 0.48,
        SHIP.deckMaxZ,
      );
      const end = new THREE.Vector3(lifebuoy.x, buoyY, lifebuoy.z);
      const dir = end.clone().sub(anchor);
      const len = Math.max(0.1, dir.length());
      this.deployedBuoyRope.scale.set(1, len, 1);
      this.deployedBuoyRope.position.copy(anchor).addScaledVector(dir, 0.5);
      this.deployedBuoyRope.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    }

    // Bulkhead door slides smoothly inside starboard wall
    if (this.doorMesh && this.doorWheel) {
      const targetDoorX = ship.bulkheadOpen ? 1.58 : 0;
      this.doorMesh.position.x += (targetDoorX - this.doorMesh.position.x) * Math.min(1, dt * 6);
      this.doorMesh.position.y = 1.06;
      this.doorWheel.position.x = this.doorMesh.position.x;
      this.doorWheel.position.y = 1.18;
      this.doorWheel.visible = Math.abs(this.doorMesh.position.x) < 0.72;
      this.doorWheel.rotation.z = ship.bulkheadOpen ? Math.PI * 0.5 : 0;
    }

    // Lower engine room bulkhead door (Vapor)
    if (this.lowerDoorMesh && this.lowerDoorWheel) {
      const targetLowX = ship.bulkheadLowerOpen ? 1.58 : 0;
      this.lowerDoorMesh.position.x += (targetLowX - this.lowerDoorMesh.position.x) * Math.min(1, dt * 6);
      this.lowerDoorWheel.position.x = this.lowerDoorMesh.position.x;
      this.lowerDoorWheel.visible = Math.abs(this.lowerDoorMesh.position.x) < 0.72;
      this.lowerDoorWheel.rotation.z = ship.bulkheadLowerOpen ? Math.PI * 0.5 : 0;
    }

    // Hinged bow hatch lid
    if (this.hatchLidPivot) {
      const targetHatchRot = ship.hatchOpen ? 1.62 : 0.0;
      this.hatchLidPivot.rotation.x += (targetHatchRot - this.hatchLidPivot.rotation.x) * Math.min(1, dt * 7);
    }

    // Cargo Hoist pulley animation (Mercante)
    if (this.hoistBasketGroup && this.hoistRopeMesh && this.hoistCrankPivot) {
      const bY = SHIP.holdFloorY + 0.08 + ship.hoistHeight * (SHIP.deckY - SHIP.holdFloorY);
      this.hoistBasketGroup.position.y = bY;
      const topY = SHIP.deckY + 2.42;
      const ropeLen = Math.max(0.1, topY - (bY + 0.55));
      this.hoistRopeMesh.scale.set(1, ropeLen, 1);
      this.hoistRopeMesh.position.set(0, bY + 0.55 + ropeLen * 0.5, -3.22);
      if (Math.abs(ship.hoistTarget - ship.hoistHeight) > 0.01) {
        this.hoistCrankPivot.rotation.x += dt * 7.5 * (ship.hoistTarget > ship.hoistHeight ? 1 : -1);
      }
    }

    // Boiler furnace glow, gauge needle & funnel smoke (Vapor)
    if (this.boilerFireMesh) {
      const fMat = this.boilerFireMesh.material as THREE.MeshBasicMaterial;
      const burning = ship.boilerFuel > 0.12;
      fMat.color.setHex(burning ? (ship.boilerPressure > 0.78 ? 0xff2f1a : 0xff7722) : 0x2b2422);
    }
    if (this.boilerGaugeNeedle) {
      this.boilerGaugeNeedle.rotation.z = 1.4 - ship.boilerPressure * 2.8;
    }
    for (let i = 0; i < this.funnelSmokeMeshes.length; i++) {
      const puff = this.funnelSmokeMeshes[i];
      const slot = i % 3;
      const cycle = ((this.elapsed * 0.9 + slot * 0.33 + (i >= 3 ? 0.17 : 0)) % 1);
      puff.visible = ship.boilerFuel > 0.08 && (this.quality !== 'low' || slot === 0);
      puff.position.y = SHIP.deckY + 3.85 + cycle * 2.8;
      puff.position.z = -4.95 + cycle * 1.9;
      puff.scale.setScalar(0.6 + cycle * 0.95);
      (puff.material as THREE.MeshBasicMaterial).opacity = (1 - cycle) * 0.55;
    }

    // Pump animation
    this.pumpHandle.rotation.z = Math.sin(ship.pumpProgress * Math.PI) * 0.55;
    this.pumpJamAlgae.visible = ship.pumpJammed;

    // Cauldron glow
    const hot = ship.cauldronHeat >= 0.3;
    this.cauldronTar.position.y = SHIP.deckY + 0.92 + (hot ? Math.sin(this.elapsed * 5.0) * 0.015 : 0);
    (this.cauldronTar.material as THREE.MeshBasicMaterial).color.setHex(hot ? 0x111216 : 0x4b4f56);
    (this.cauldronFire.material as THREE.MeshBasicMaterial).color.setHex(hot ? 0xff7033 : 0x3b2a26);
    this.cauldronFire.scale.y = 0.6 + ship.cauldronHeat * 0.65;

    this.deckPlankMeshes.forEach((m, i) => {
      m.visible = i < Math.ceil(ship.deckPlankStock);
    });
    this.holdPlankMeshes.forEach((m, i) => {
      m.visible = i < Math.ceil(ship.holdPlankStock);
    });

    // Removable hull planks
    for (const s of slots) {
      const v = this.damageVisuals.get(s.id);
      if (!v) continue;

      v.intactPlank.visible = s.state === 'intact';
      v.crackGroup.visible = s.state === 'crack';
      v.rottenPlank.visible = s.state === 'rotten';
      v.splintersGroup.visible = s.state === 'hole';
      v.newPlankGroup.visible = s.state === 'plank_placed';

      if (s.state === 'rotten') {
        v.rottenPlank.rotation.z = Math.sin(this.elapsed * 14 + s.z) * 0.04;
      }

      if (s.state === 'plank_placed') {
        v.newPlankGroup.rotation.z = (1 - s.nails / 3) * 0.09;
        v.nails.forEach((n, idx) => {
          n.visible = idx < s.nails;
        });
      }

      const jetActive = s.state === 'hole' || s.state === 'crack' || s.state === 'plank_placed';
      v.jetMesh.visible = jetActive;
      if (jetActive) {
        const power = s.state === 'hole' ? 1.15 : s.state === 'crack' ? 0.36 : 0.25;
        const pulse = 0.88 + Math.sin(this.elapsed * 16 + s.z) * 0.16;
        v.jetMesh.scale.set(power * pulse, power * pulse, power * 1.1 * pulse);
      }

      const isTargeted = target?.kind === 'damage' && target.id === s.id;
      v.ringMesh.visible = isTargeted || (s.state !== 'intact' && Math.sin(this.elapsed * 6) > 0.2);
      if (v.ringMesh.visible) {
        const rMat = v.ringMesh.material as THREE.MeshBasicMaterial;
        rMat.color.setHex(isTargeted ? 0xffffff : s.state === 'hole' ? 0xff4b4b : 0xffcf40);
        rMat.opacity = isTargeted ? 0.95 : 0.45;
      }
    }

    // Porthole windows & flush bronze shutters
    for (const ph of portholes) {
      const v = this.portholeVisuals.get(ph.id);
      if (!v) continue;

      v.glassMesh.visible = ph.state === 'intact' || ph.state === 'cracked';
      v.crackLines.visible = ph.state === 'cracked';
      v.boardGroup.visible = ph.state === 'plank_placed';
      if (ph.state === 'plank_placed') {
        v.nails.forEach((n, idx) => {
          n.visible = idx < ph.nails;
        });
      }

      const targetShutterRot = ph.shutterClosed ? 0.0 : -Math.PI * 0.94;
      v.shutterPivot.rotation.y += (targetShutterRot - v.shutterPivot.rotation.y) * Math.min(1, dt * 8);

      const jetActive = !ph.shutterClosed && (ph.state === 'shattered' || ph.state === 'cracked');
      v.jetMesh.visible = jetActive;
      if (jetActive) {
        const power = ph.state === 'shattered' ? 0.95 : 0.3;
        const pulse = 0.88 + Math.sin(this.elapsed * 15 + ph.z) * 0.14;
        v.jetMesh.scale.set(power * pulse, power * pulse, power * 1.1 * pulse);
      }

      const isTargeted = target?.kind === 'porthole' && target.id === ph.id;
      const alertBlink = !ph.shutterClosed && ph.state !== 'intact' && Math.sin(this.elapsed * 6) > 0.2;
      v.ringMesh.visible = isTargeted || alertBlink;
      if (v.ringMesh.visible) {
        const rMat = v.ringMesh.material as THREE.MeshBasicMaterial;
        rMat.color.setHex(isTargeted ? 0xffffff : ph.state === 'shattered' ? 0xff4b4b : 0xffcf40);
        rMat.opacity = isTargeted ? 0.95 : 0.5;
      }
    }

    const baseWaterY = SHIP.hasLowerDeck ? SHIP.engineFloorY : SHIP.holdFloorY;
    const updateWater = (mesh: THREE.Mesh, level: number) => {
      if (level <= 0.008) {
        mesh.visible = false;
        return;
      }
      mesh.visible = true;
      const h = level * SHIP.holdMaxWaterHeight;
      mesh.scale.set(1, h / 0.1, 1);
      mesh.position.y = baseWaterY + h * 0.5 + Math.sin(this.elapsed * 2.6) * 0.02;
    };
    updateWater(this.waterBowMesh, ship.waterBow);
    updateWater(this.waterSternMesh, ship.waterStern);

    // === Chaos Event 3D Visuals ===
    this.rogueWaveGroup.visible = rogueWave.active;
    if (rogueWave.active) {
      this.rogueWaveGroup.position.set(0, 0, rogueWave.z);
      this.rogueWaveGroup.scale.y = Math.max(0.7, rogueWave.height / 6.2);
    }

    const seenRats = new Set<string>();
    for (const rat of rats) {
      seenRats.add(rat.id);
      let g = this.ratMeshes.get(rat.id);
      if (!g) {
        g = new THREE.Group();
        const fur = new THREE.MeshLambertMaterial({ color: 0x5f4e42, flatShading: true });
        const body = new THREE.Mesh(new THREE.SphereGeometry(0.18, 7, 6), fur);
        body.scale.set(1, 0.72, 1.55);
        body.position.y = 0.14;
        g.add(body);
        const tail = new THREE.Mesh(
          new THREE.CylinderGeometry(0.02, 0.03, 0.34, 4),
          new THREE.MeshLambertMaterial({ color: 0xd99b9b }),
        );
        tail.rotation.x = Math.PI / 2;
        tail.position.set(0, 0.12, 0.34);
        g.add(tail);
        this.root.add(g);
        this.ratMeshes.set(rat.id, g);
      }
      g.position.set(rat.x + Math.sin(rat.phase * 0.5) * 0.25, rat.y, rat.z);
      g.rotation.y = Math.sin(rat.phase * 0.6) * 0.5;
    }
    for (const [id, g] of this.ratMeshes) {
      if (!seenRats.has(id)) {
        this.root.remove(g);
        this.ratMeshes.delete(id);
      }
    }

    this.tentacleGroup.visible = tentacle.active;
    if (tentacle.active) {
      this.tentacleGroup.position.set(tentacle.x, tentacle.y - 0.6, tentacle.z);
      this.tentacleGroup.rotation.y = tentacle.side > 0 ? Math.PI : 0;
      this.tentacleGroup.rotation.z = Math.sin(tentacle.phase) * 0.16;
    }

    const seenFires = new Set<string>();
    for (const f of fires) {
      seenFires.add(f.id);
      let g = this.fireMeshes.get(f.id);
      if (!g) {
        g = new THREE.Group();
        const outer = new THREE.Mesh(
          new THREE.ConeGeometry(0.45, 1.25, 7),
          new THREE.MeshBasicMaterial({ color: 0xff5522, transparent: true, opacity: 0.88 }),
        );
        outer.position.y = 0.62;
        g.add(outer);
        const inner = new THREE.Mesh(
          new THREE.ConeGeometry(0.24, 0.78, 6),
          new THREE.MeshBasicMaterial({ color: 0xffe066 }),
        );
        inner.position.y = 0.42;
        g.add(inner);
        this.root.add(g);
        this.fireMeshes.set(f.id, g);
      }
      const flicker = 0.82 + Math.sin(this.elapsed * 18 + f.x * 5) * 0.18;
      g.position.set(f.x, f.y, f.z);
      g.scale.set(flicker, flicker * (1 - f.hits * 0.18), flicker);
    }
    for (const [id, g] of this.fireMeshes) {
      if (!seenFires.has(id)) {
        this.root.remove(g);
        this.fireMeshes.delete(id);
      }
    }

    // Update lifeboat saved-cargo crates
    this.lifeboatCrates.forEach((m, i) => {
      m.visible = i < ship.lifeboatCargoCount;
    });

    // Update Coco AI Monkey crewmate
    this.monkeyGroup.visible = monkey.enabled;
    if (monkey.enabled) {
      this.monkeyGroup.position.set(monkey.x, monkey.y, monkey.z);
      this.monkeyGroup.rotation.y = monkey.yaw;
      if (monkey.slipTimer > 0) {
        this.monkeyGroup.rotation.z = Math.sin(this.elapsed * 22) * 1.15;
        this.monkeyGroup.position.y = monkey.y + 0.14;
      } else {
        this.monkeyGroup.rotation.z = 0;
        const swing = Math.sin(monkey.walkPhase) * 0.52;
        this.monkeyLegL.rotation.x = swing;
        this.monkeyLegR.rotation.x = -swing;
      }
      this.monkeyPlank.visible = monkey.carryingPlank;
    }

    // Update spilled tar puddles
    const seenPuddles = new Set<string>();
    const puddleMat = new THREE.MeshBasicMaterial({ color: 0x0d0f14, transparent: true, opacity: 0.92 });
    for (const pd of tarPuddles) {
      seenPuddles.add(pd.id);
      let m = this.puddleMeshes.get(pd.id);
      if (!m) {
        m = new THREE.Mesh(new THREE.CylinderGeometry(pd.radius, pd.radius * 1.05, 0.04, 12), puddleMat);
        this.root.add(m);
        this.puddleMeshes.set(pd.id, m);
      }
      const pulse = 0.96 + Math.sin(this.elapsed * 4.5 + pd.x) * 0.04;
      m.position.set(pd.x, pd.y + 0.025, pd.z);
      m.scale.set(pulse, 1, pulse);
    }
    for (const [id, m] of this.puddleMeshes) {
      if (!seenPuddles.has(id)) {
        this.root.remove(m);
        this.puddleMeshes.delete(id);
      }
    }

    // Victory / Port celebration confetti!
    const showConfetti = phase === 'won' || phase === 'port';
    for (const cf of this.confettiMeshes) {
      cf.mesh.visible = showConfetti;
      if (!showConfetti) continue;
      const t = this.elapsed * cf.speed + cf.phase;
      cf.mesh.position.set(
        Math.cos(t) * cf.radius,
        SHIP.deckY + 2.8 + ((t * 1.2) % 3.2) * -0.8 + 1.8,
        Math.sin(t * 0.9) * cf.radius,
      );
      cf.mesh.rotation.set(t * 2.5, t * 3.1, t * 1.7);
    }

    // Update plank salvage hooks pull animation
    if (this.salvagePortPivot) {
      this.salvagePortPivot.rotation.z =
        ship.fishingAnimPort > 0 ? Math.sin(ship.fishingAnimPort * 10) * 0.24 : Math.sin(this.elapsed * 2) * 0.03;
    }
    if (this.salvageStbdPivot) {
      this.salvageStbdPivot.rotation.z =
        ship.fishingAnimStbd > 0 ? -Math.sin(ship.fishingAnimStbd * 10) * 0.24 : -Math.sin(this.elapsed * 2 + 1) * 0.03;
    }

    // Swordfish 3D
    this.swordfishGroup.visible = swordfish.active;
    if (swordfish.active) {
      this.swordfishGroup.position.set(swordfish.x, swordfish.y, swordfish.z);
      this.swordfishGroup.rotation.y = swordfish.side > 0 ? 0 : Math.PI;
      this.swordfishGroup.rotation.z =
        swordfish.stuckTimer > 0 ? Math.sin(this.elapsed * 26) * 0.22 : Math.sin(this.elapsed * 12) * 0.08;
    }

    // Popping Bolt / Rivet 3D
    this.boltGroup.visible = boltPop.active;
    if (boltPop.active) {
      const pulse = 0.9 + Math.sin(this.elapsed * 22) * 0.24;
      this.boltGroup.position.set(boltPop.x, boltPop.y, boltPop.z);
      this.boltGroup.scale.setScalar(pulse);
    }

    // Giant Saboteur Crab 3D
    this.crabGroup.visible = crab.active;
    if (crab.active) {
      this.crabGroup.position.set(crab.x, crab.y + Math.abs(Math.sin(crab.phase)) * 0.06, crab.z);
      this.crabClawL.rotation.x = Math.sin(crab.phase * 1.4) * 0.45;
      this.crabClawR.rotation.x = -Math.sin(crab.phase * 1.4) * 0.45;
    }

    // Deck cannons recoil & muzzle flash
    if (this.cannonPortGroup && this.cannonFlashPort) {
      const baseX = getStation('cannon_port')?.x ?? -2.25;
      this.cannonPortGroup.position.x = baseX + ship.cannonRecoilPort * 0.4;
      this.cannonFlashPort.visible = ship.cannonRecoilPort > 0.55;
    }
    if (this.cannonStbdGroup && this.cannonFlashStbd) {
      const baseX = getStation('cannon_starboard')?.x ?? 2.25;
      this.cannonStbdGroup.position.x = baseX - ship.cannonRecoilStbd * 0.4;
      this.cannonFlashStbd.visible = ship.cannonRecoilStbd > 0.55;
    }

    // Giant Whale 3D
    this.whaleGroup.visible = whale.active;
    if (whale.active) {
      const diveDrop = whale.diving ? whale.diveProgress * 6.5 : 0;
      this.whaleGroup.position.set(
        whale.side * whale.dist,
        0.5 + Math.sin(this.elapsed * 1.9) * 0.35 - diveDrop,
        -1.2,
      );
      this.whaleGroup.rotation.y = whale.side > 0 ? Math.PI * 0.12 : -Math.PI * 0.12;
      this.whaleTail.rotation.x = Math.sin(this.elapsed * 4.2) * 0.35;
      this.whaleSpout.scale.y = 0.7 + Math.sin(this.elapsed * 5.2) * 0.32;
      this.whaleBodyMat.color.setHex(whale.hitFlash > 0.2 ? 0xffffff : 0x2a4d78);
    }

    // Pirate Ship 3D
    this.pirateGroup.visible = pirateShip.active;
    if (pirateShip.active) {
      const sinkY = pirateShip.sinking ? pirateShip.sinkProgress * 7.2 : 0;
      this.pirateGroup.position.set(
        pirateShip.side * 21,
        Math.sin(this.elapsed * 1.5) * 0.28 - sinkY,
        pirateShip.zOffset,
      );
      this.pirateGroup.rotation.z =
        (pirateShip.sinking ? pirateShip.side * pirateShip.sinkProgress * 0.65 : 0) +
        Math.sin(this.elapsed * 1.6) * 0.06;
      this.pirateHullMat.color.setHex(pirateShip.hitFlash > 0.2 ? 0xff7755 : 0x262930);
    }

    // 3D Cannonball Projectiles & Red Target Impact Rings on Deck
    const seenProj = new Set<number>();
    for (const pr of projectiles) {
      seenProj.add(pr.id);
      let entry = this.projMeshes.get(pr.id);
      if (!entry) {
        const ball = new THREE.Mesh(
          new THREE.SphereGeometry(pr.fromEnemy ? 0.28 : 0.22, 8, 8),
          new THREE.MeshBasicMaterial({ color: pr.fromEnemy ? 0xff5a1f : 0x1a1e24 }),
        );
        this.root.add(ball);
        let ring: THREE.Mesh | null = null;
        if (pr.fromEnemy) {
          ring = new THREE.Mesh(
            new THREE.RingGeometry(0.95, 1.35, 18),
            new THREE.MeshBasicMaterial({
              color: 0xff3b30,
              side: THREE.DoubleSide,
              transparent: true,
              opacity: 0.78,
            }),
          );
          ring.rotation.x = -Math.PI / 2;
          ring.position.set(pr.targetX, SHIP.deckY + 0.06, pr.targetZ);
          this.root.add(ring);
        }
        entry = { ball, ring };
        this.projMeshes.set(pr.id, entry);
      }
      entry.ball.position.set(pr.x, pr.y, pr.z);
      if (entry.ring) {
        entry.ring.visible = !pr.dodged;
        entry.ring.position.set(pr.targetX, SHIP.deckY + 0.06, pr.targetZ);
        const pulse = 0.85 + Math.sin(this.elapsed * 18) * 0.16;
        entry.ring.scale.setScalar(pulse);
      }
    }
    for (const [id, entry] of this.projMeshes) {
      if (!seenProj.has(id)) {
        this.root.remove(entry.ball);
        if (entry.ring) this.root.remove(entry.ring);
        this.projMeshes.delete(id);
      }
    }

    for (const [id, mesh] of this.stationHighlight) {
      mesh.visible = target?.kind === 'station' && target.id === id;
    }

    for (const c of cargo) {
      let g = this.cargoMeshes.get(c.id);
      if (!g) {
        g = this.createCargoGroup(c);
        this.root.add(g);
        this.cargoMeshes.set(c.id, g);
      }
      g.visible = !c.held;
      g.position.set(c.x, c.y, c.z);
      g.rotation.y = c.rotY;
      g.rotation.z = c.wet && !c.onDeck ? Math.sin(this.elapsed * 3.0 + c.z) * 0.08 : 0;
    }

    const seenProps = new Set<string>();
    for (const p of props) {
      seenProps.add(p.id);
      let m = this.propMeshes.get(p.id);
      if (!m) {
        m = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.09, 1.35), this.freshPlankMat);
        this.root.add(m);
        this.propMeshes.set(p.id, m);
      }
      m.position.set(p.x, p.y, p.z);
      m.rotation.set(0, p.rotY, p.inWater ? Math.sin(this.elapsed * 3.5) * 0.12 : 0);
    }
    for (const [id, m] of this.propMeshes) {
      if (!seenProps.has(id)) {
        this.root.remove(m);
        this.propMeshes.delete(id);
      }
    }
  }
}
