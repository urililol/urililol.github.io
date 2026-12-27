import * as THREE from 'three';
import { PlayerState, ToolId } from './types';

/**
 * First-person cartoon sailor hands & tools in the style of PEAK.
 * Attached directly to the perspective camera.
 */
export class ViewmodelRenderer {
  public readonly root = new THREE.Group();
  private rightHand = new THREE.Group();
  private leftHand = new THREE.Group();
  private tools: Record<ToolId, THREE.Group>;
  private bucketWater: THREE.Mesh;
  private bucketGroup: THREE.Group;
  private bucketRim: THREE.Mesh;
  private nailGunBody: THREE.Mesh;
  private hammerHead: THREE.Mesh;
  private tarGlob: THREE.Mesh;
  private carryPlank: THREE.Mesh;
  private carryCargo: THREE.Mesh;

  constructor(camera: THREE.Camera) {
    camera.add(this.root);

    const skinMat = new THREE.MeshLambertMaterial({ color: 0xffc79e, flatShading: true });
    const sleeveMat = new THREE.MeshLambertMaterial({ color: 0xf7b731, flatShading: true }); // bright yellow raincoat!
    const cuffMat = new THREE.MeshLambertMaterial({ color: 0xe64833, flatShading: true });

    const buildHand = (side: 1 | -1) => {
      const g = new THREE.Group();
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.082, 0.34, 7), sleeveMat);
      sleeve.rotation.x = Math.PI / 2;
      sleeve.position.set(0, 0, 0.18);
      g.add(sleeve);

      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.06, 7), cuffMat);
      cuff.rotation.x = Math.PI / 2;
      cuff.position.set(0, 0, 0.02);
      g.add(cuff);

      const fist = new THREE.Mesh(new THREE.DodecahedronGeometry(0.072, 0), skinMat);
      fist.position.set(0, 0, -0.05);
      g.add(fist);

      g.position.set(side * 0.36, -0.34, -0.52);
      return g;
    };

    this.rightHand = buildHand(1);
    this.leftHand = buildHand(-1);
    this.root.add(this.rightHand);
    this.root.add(this.leftHand);

    // --- Tools mounted on right hand ---
    // 1. Hammer
    const hammer = new THREE.Group();
    const hHandle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.024, 0.42, 6),
      new THREE.MeshLambertMaterial({ color: 0x995e33, flatShading: true }),
    );
    hHandle.position.set(0, 0.14, -0.06);
    hammer.add(hHandle);
    const hHead = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.08, 0.09),
      new THREE.MeshLambertMaterial({ color: 0x60707d, flatShading: true }),
    );
    hHead.position.set(0, 0.34, -0.06);
    hammer.add(hHead);
    this.hammerHead = hHead;

    // Pneumatic nail gun overlay (shown when nailGun upgrade is bought!)
    const nailGunBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.14, 0.26),
      new THREE.MeshLambertMaterial({ color: 0xe64833, flatShading: true }),
    );
    nailGunBody.position.set(0, 0.31, -0.1);
    nailGunBody.visible = false;
    hammer.add(nailGunBody);
    this.nailGunBody = nailGunBody;
    this.rightHand.add(hammer);

    // 2. Crowbar
    const crowbar = new THREE.Group();
    const cMat = new THREE.MeshLambertMaterial({ color: 0xd93829, flatShading: true });
    const cShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.54, 6), cMat);
    cShaft.position.set(0, 0.18, -0.05);
    cShaft.rotation.x = 0.25;
    crowbar.add(cShaft);
    const cHook = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.14), cMat);
    cHook.position.set(0, 0.42, -0.14);
    crowbar.add(cHook);
    this.rightHand.add(crowbar);

    // 3. Tar trowel
    const tar = new THREE.Group();
    const tStick = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.02, 0.26, 6),
      new THREE.MeshLambertMaterial({ color: 0x8d5524 }),
    );
    tStick.position.set(0, 0.08, -0.06);
    tar.add(tStick);
    const tBlade = new THREE.Mesh(
      new THREE.ConeGeometry(0.09, 0.24, 4),
      new THREE.MeshLambertMaterial({ color: 0x9aa6b2, flatShading: true }),
    );
    tBlade.position.set(0, 0.28, -0.08);
    tBlade.rotation.x = 0.15;
    tar.add(tBlade);
    this.tarGlob = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.068, 0),
      new THREE.MeshBasicMaterial({ color: 0x101116 }),
    );
    this.tarGlob.position.set(0, 0.27, -0.11);
    tar.add(this.tarGlob);
    this.rightHand.add(tar);

    // 4. Bucket
    const bucket = new THREE.Group();
    const bBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.11, 0.24, 9, 1, true),
      new THREE.MeshLambertMaterial({ color: 0x995e33, side: THREE.DoubleSide, flatShading: true }),
    );
    bBody.position.set(-0.08, 0.04, -0.14);
    bucket.add(bBody);
    const bBot = new THREE.Mesh(
      new THREE.CircleGeometry(0.11, 9),
      new THREE.MeshLambertMaterial({ color: 0x6f3e21 }),
    );
    bBot.rotation.x = -Math.PI / 2;
    bBot.position.set(-0.08, -0.075, -0.14);
    bucket.add(bBot);
    this.bucketWater = new THREE.Mesh(
      new THREE.CircleGeometry(0.125, 9),
      new THREE.MeshBasicMaterial({ color: 0x35d0e8 }),
    );
    this.bucketWater.rotation.x = -Math.PI / 2;
    this.bucketWater.position.set(-0.08, 0.11, -0.14);
    bucket.add(this.bucketWater);

    this.bucketRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.142, 0.015, 6, 12),
      new THREE.MeshLambertMaterial({ color: 0xf7b731, flatShading: true }),
    );
    this.bucketRim.rotation.x = Math.PI / 2;
    this.bucketRim.position.set(-0.08, 0.16, -0.14);
    this.bucketRim.visible = false;
    bucket.add(this.bucketRim);

    this.bucketGroup = bucket;
    this.rightHand.add(bucket);

    this.tools = { hammer, crowbar, tar, bucket };

    // Carried objects (centered across both hands, unified wood plank color)
    this.carryPlank = new THREE.Mesh(
      new THREE.BoxGeometry(0.86, 0.1, 0.28),
      new THREE.MeshLambertMaterial({ color: 0xe6b97a, flatShading: true }),
    );
    this.carryPlank.position.set(0, -0.26, -0.62);
    this.carryPlank.visible = false;
    this.root.add(this.carryPlank);

    this.carryCargo = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.42, 0.46),
      new THREE.MeshLambertMaterial({ color: 0xf1c40f, flatShading: true }),
    );
    this.carryCargo.position.set(0, -0.24, -0.65);
    this.carryCargo.visible = false;
    this.root.add(this.carryCargo);
  }

  update(
    player: PlayerState,
    actionPulse: number,
    actionKind: 'swing' | 'pry' | 'spread' | 'bucket' | 'none',
    visible: boolean,
    hasNailGun = false,
    hasXlBucket = false,
  ): void {
    this.root.visible = visible;
    if (!visible) return;

    this.hammerHead.visible = !hasNailGun;
    this.nailGunBody.visible = hasNailGun;
    this.bucketRim.visible = hasXlBucket;
    this.bucketGroup.scale.setScalar(hasXlBucket ? 1.18 : 1.0);

    const bobX = Math.cos(player.walkPhase) * 0.022 * player.speedNorm;
    const bobY = Math.abs(Math.sin(player.walkPhase)) * 0.028 * player.speedNorm;

    const carrying = player.carrying;
    this.carryPlank.visible = carrying?.kind === 'plank';
    this.carryCargo.visible = carrying?.kind === 'cargo';

    for (const [id, group] of Object.entries(this.tools)) {
      group.visible = !carrying && !player.isSteering && id === player.activeTool;
    }

    this.tarGlob.visible = player.tarCharges > 0;
    this.bucketWater.visible = player.bucketFull;

    // Position hands depending on carrying / steering / tool use
    if (player.isSteering) {
      this.leftHand.visible = true;
      this.rightHand.position.set(0.32, -0.32, -0.58);
      this.leftHand.position.set(-0.32, -0.32, -0.58);
      this.rightHand.rotation.set(0.15, 0, 0);
      this.leftHand.rotation.set(0.15, 0, 0);
      return;
    }

    if (carrying) {
      this.leftHand.visible = true;
      this.rightHand.position.set(0.32 + bobX, -0.28 + bobY, -0.56);
      this.leftHand.position.set(-0.32 + bobX, -0.28 + bobY, -0.56);
      this.rightHand.rotation.set(0.1, 0, 0);
      this.leftHand.rotation.set(0.1, 0, 0);
      this.carryPlank.position.set(bobX, -0.26 + bobY, -0.62);
      this.carryCargo.position.set(bobX, -0.24 + bobY, -0.66);
      return;
    }

    // Standard single-tool posture with juicy action pulse!
    this.leftHand.visible = false;
    const p = Math.sin(actionPulse * Math.PI);
    let rx = 0;
    let ry = 0;
    let rz = 0;
    let ox = 0;
    let oy = 0;
    let oz = 0;
    if (actionKind === 'swing') {
      rx = -p * 0.95;
      oz = -p * 0.14;
      oy = p * 0.08;
    } else if (actionKind === 'pry') {
      rx = p * 0.65;
      oz = -p * 0.12;
      ry = p * 0.22;
    } else if (actionKind === 'spread') {
      rz = p * 0.45;
      ox = -p * 0.14;
      oz = -p * 0.16;
    } else if (actionKind === 'bucket') {
      rx = -p * 0.85;
      oz = -p * 0.15;
    }

    this.rightHand.position.set(0.42 + bobX + ox, -0.4 + bobY + oy, -0.6 + oz);
    this.rightHand.rotation.set(rx, ry, rz);
  }
}
