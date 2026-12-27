import * as THREE from 'three';
import { PeerProfile, RemotePlayerPose } from '../net/NetTypes';
import { EmoteId, HatId, MustacheId, ToolId } from './types';

interface AvatarVisual {
  root: THREE.Group;
  bodyMat: THREE.MeshLambertMaterial;
  headPivot: THREE.Group;
  mouth: THREE.Mesh;
  armR: THREE.Group;
  armL: THREE.Group;
  legL: THREE.Mesh;
  legR: THREE.Mesh;
  hatGroups: Record<HatId, THREE.Group>;
  mustacheGroups: Record<MustacheId, THREE.Group>;
  emoteSprite: THREE.Sprite;
  emoteCanvas: HTMLCanvasElement;
  emoteTex: THREE.CanvasTexture;
  lastEmote: EmoteId | null;
  tools: Record<ToolId, THREE.Group>;
  bucketWater: THREE.Mesh;
  carryPlank: THREE.Mesh;
  carryCargo: THREE.Mesh;
  nameSprite: THREE.Sprite;
  nameCanvas: HTMLCanvasElement;
  nameTex: THREE.CanvasTexture;
  lastLabel: string;
  lastSpeakingIcon: boolean;
  walkPhase: number;
  currentPos: THREE.Vector3;
  currentYaw: number;
  currentPitch: number;
  targetPose: RemotePlayerPose | null;
}

/**
 * Stylized low-poly PEAK-style sailor avatars for remote co-op crewmates!
 * Features colored raincoats, articulated arms/legs, talking mouths,
 * held tools/planks/cargo, and floating nameplates with live mic indicators.
 */
export class AvatarRenderer {
  private scene: THREE.Scene;
  private avatars = new Map<string, AvatarVisual>();

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  private createAvatar(profile: PeerProfile): AvatarVisual {
    const root = new THREE.Group();
    const coatColor = new THREE.Color(profile.color || '#1ec8c8');
    const bodyMat = new THREE.MeshLambertMaterial({ color: coatColor, flatShading: true });
    const darkMat = new THREE.MeshLambertMaterial({ color: 0x24303c, flatShading: true });
    const skinMat = new THREE.MeshLambertMaterial({ color: 0xffc79e, flatShading: true });
    const goldMat = new THREE.MeshLambertMaterial({ color: 0xf7b731, flatShading: true });
    const cuffMat = new THREE.MeshLambertMaterial({ color: 0xe64833, flatShading: true });

    // Legs
    const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.52, 7), darkMat);
    legL.position.set(-0.15, 0.26, 0);
    root.add(legL);
    const legR = legL.clone();
    legR.position.x = 0.15;
    root.add(legR);

    // Chubby raincoat torso
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.72, 8), bodyMat);
    torso.position.y = 0.84;
    root.add(torso);

    // Golden coat buttons
    for (let i = 0; i < 3; i++) {
      const btn = new THREE.Mesh(new THREE.SphereGeometry(0.036, 6, 6), goldMat);
      btn.position.set(0, 0.66 + i * 0.17, -0.31);
      root.add(btn);
    }

    // Sailor scarf
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.055, 6, 10), cuffMat);
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 1.22;
    root.add(scarf);

    // Head pivot (rotates with remote camera pitch & yaw)
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 1.44, 0);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 10, 8), skinMat);
    headPivot.add(head);

    // Cute raincoat hood / absurd selectable hats!
    const hatCap = new THREE.Group();
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.28, 8), bodyMat);
    cap.position.set(0, 0.26, 0.02);
    hatCap.add(cap);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.33, 0.05, 8), goldMat);
    brim.position.set(0, 0.15, 0);
    hatCap.add(brim);
    headPivot.add(hatCap);

    const hatCaptain = new THREE.Group();
    const tricornBase = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.22, 0.34), darkMat);
    tricornBase.position.set(0, 0.26, 0);
    hatCaptain.add(tricornBase);
    const tricornTop = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.24, 4), darkMat);
    tricornTop.position.set(0, 0.42, 0);
    tricornTop.rotation.y = Math.PI / 4;
    hatCaptain.add(tricornTop);
    const skullBadge = new THREE.Mesh(new THREE.SphereGeometry(0.065, 6, 6), goldMat);
    skullBadge.position.set(0, 0.28, -0.18);
    hatCaptain.add(skullBadge);
    headPivot.add(hatCaptain);

    const hatBucket = new THREE.Group();
    const bTub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.28, 0.36, 8),
      new THREE.MeshLambertMaterial({ color: 0x995e33, flatShading: true }),
    );
    bTub.position.set(0, 0.28, 0);
    hatBucket.add(bTub);
    const bBand = new THREE.Mesh(new THREE.CylinderGeometry(0.265, 0.275, 0.05, 8), darkMat);
    bBand.position.set(0, 0.22, 0);
    hatBucket.add(bBand);
    headPivot.add(hatBucket);

    const hatFish = new THREE.Group();
    const fishMat = new THREE.MeshLambertMaterial({ color: 0x1ec8c8, flatShading: true });
    const fBody = new THREE.Mesh(new THREE.SphereGeometry(0.18, 7, 6), fishMat);
    fBody.scale.set(0.7, 0.9, 1.8);
    fBody.position.set(0, 0.34, 0);
    hatFish.add(fBody);
    const fTail = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.22, 4), goldMat);
    fTail.rotation.x = -Math.PI / 2;
    fTail.position.set(0, 0.34, 0.36);
    hatFish.add(fTail);
    headPivot.add(hatFish);

    const hatCrown = new THREE.Group();
    const cRing = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.16, 10), goldMat);
    cRing.position.set(0, 0.26, 0);
    hatCrown.add(cRing);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 4), goldMat);
      tip.position.set(Math.sin(a) * 0.2, 0.4, Math.cos(a) * 0.2);
      hatCrown.add(tip);
    }
    const gem = new THREE.Mesh(new THREE.SphereGeometry(0.048, 6, 6), cuffMat);
    gem.position.set(0, 0.27, -0.24);
    hatCrown.add(gem);
    headPivot.add(hatCrown);

    const hatGroups: Record<HatId, THREE.Group> = {
      cap: hatCap,
      captain: hatCaptain,
      bucket_hat: hatBucket,
      fish: hatFish,
      crown: hatCrown,
    };

    // Absurd selectable mustaches & pirate beard
    const hairBrown = new THREE.MeshLambertMaterial({ color: 0x5c361a, flatShading: true });
    const hairBlack = new THREE.MeshLambertMaterial({ color: 0x1a1e24, flatShading: true });

    const mNone = new THREE.Group();
    const mWalrus = new THREE.Group();
    const wBar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.085, 0.08), hairBrown);
    wBar.position.set(0, -0.055, -0.25);
    mWalrus.add(wBar);
    headPivot.add(mWalrus);

    const mHandlebar = new THREE.Group();
    for (const sx of [-1, 1]) {
      const curl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.05), hairBlack);
      curl.position.set(sx * 0.09, -0.05, -0.25);
      curl.rotation.z = sx * 0.35;
      mHandlebar.add(curl);
    }
    headPivot.add(mHandlebar);

    const mBeard = new THREE.Group();
    const bChin = new THREE.Mesh(new THREE.ConeGeometry(0.21, 0.28, 6), hairBrown);
    bChin.rotation.x = Math.PI;
    bChin.position.set(0, -0.2, -0.14);
    mBeard.add(bChin);
    headPivot.add(mBeard);

    const mustacheGroups: Record<MustacheId, THREE.Group> = {
      none: mNone,
      walrus: mWalrus,
      handlebar: mHandlebar,
      beard: mBeard,
    };

    // Apply initial cosmetics
    for (const [k, g] of Object.entries(hatGroups)) {
      g.visible = k === (profile.hat || 'cap');
    }
    for (const [k, g] of Object.entries(mustacheGroups)) {
      g.visible = k === (profile.mustache || 'none');
    }

    // Expressive eyes facing -Z (forward)
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x162330 });
    for (const sx of [-0.09, 0.09]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.042, 6, 6), eyeMat);
      eye.position.set(sx, 0.04, -0.24);
      headPivot.add(eye);
    }

    // Animated talking mouth!
    const mouth = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.045, 0.03),
      new THREE.MeshBasicMaterial({ color: 0x2b1515 }),
    );
    mouth.position.set(0, -0.09, -0.25);
    headPivot.add(mouth);

    root.add(headPivot);

    // Arms
    const buildArm = (side: -1 | 1) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.36, 1.12, 0);
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.08, 0.44, 7), bodyMat);
      sleeve.rotation.x = Math.PI / 2;
      sleeve.position.set(0, -0.06, -0.2);
      pivot.add(sleeve);
      const hand = new THREE.Mesh(new THREE.DodecahedronGeometry(0.085, 0), skinMat);
      hand.position.set(0, -0.06, -0.44);
      pivot.add(hand);
      return pivot;
    };
    const armR = buildArm(1);
    const armL = buildArm(-1);
    root.add(armR);
    root.add(armL);

    // Held Tools on Right Arm
    const hammer = new THREE.Group();
    const hStick = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.022, 0.38, 6),
      new THREE.MeshLambertMaterial({ color: 0x995e33 }),
    );
    hStick.position.set(0, 0.1, -0.46);
    hammer.add(hStick);
    const hHead = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.08, 0.09),
      new THREE.MeshLambertMaterial({ color: 0x60707d }),
    );
    hHead.position.set(0, 0.28, -0.46);
    hammer.add(hHead);
    armR.add(hammer);

    const crowbar = new THREE.Group();
    const cShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.02, 0.5, 6),
      new THREE.MeshLambertMaterial({ color: 0xd93829 }),
    );
    cShaft.position.set(0, 0.16, -0.46);
    crowbar.add(cShaft);
    armR.add(crowbar);

    const tar = new THREE.Group();
    const tBlade = new THREE.Mesh(
      new THREE.ConeGeometry(0.08, 0.2, 4),
      new THREE.MeshLambertMaterial({ color: 0x101116 }),
    );
    tBlade.position.set(0, 0.12, -0.46);
    tar.add(tBlade);
    armR.add(tar);

    const bucket = new THREE.Group();
    const bBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.11, 0.24, 8),
      new THREE.MeshLambertMaterial({ color: 0x995e33 }),
    );
    bBody.position.set(0, -0.1, -0.5);
    bucket.add(bBody);
    const bucketWater = new THREE.Mesh(
      new THREE.CircleGeometry(0.12, 8),
      new THREE.MeshBasicMaterial({ color: 0x35d0e8 }),
    );
    bucketWater.rotation.x = -Math.PI / 2;
    bucketWater.position.set(0, 0.025, -0.5);
    bucket.add(bucketWater);
    armR.add(bucket);

    // Carried items centered in front of torso
    const carryPlank = new THREE.Mesh(
      new THREE.BoxGeometry(1.05, 0.11, 0.3),
      new THREE.MeshLambertMaterial({ color: 0xe6b97a, flatShading: true }),
    );
    carryPlank.position.set(0, 0.96, -0.58);
    carryPlank.visible = false;
    root.add(carryPlank);

    const carryCargo = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.5, 0.56),
      new THREE.MeshLambertMaterial({ color: 0xf1c40f, flatShading: true }),
    );
    carryCargo.position.set(0, 1.0, -0.62);
    carryCargo.visible = false;
    root.add(carryCargo);

    // Floating Nameplate Sprite
    const nameCanvas = document.createElement('canvas');
    nameCanvas.width = 256;
    nameCanvas.height = 64;
    const nameTex = new THREE.CanvasTexture(nameCanvas);
    const nameSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: nameTex, transparent: true, depthTest: false }),
    );
    nameSprite.position.set(0, 2.18, 0);
    nameSprite.scale.set(1.55, 0.39, 1);
    root.add(nameSprite);

    // Floating Emote Bubble Sprite above nameplate
    const emoteCanvas = document.createElement('canvas');
    emoteCanvas.width = 96;
    emoteCanvas.height = 96;
    const emoteTex = new THREE.CanvasTexture(emoteCanvas);
    const emoteSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: emoteTex, transparent: true, depthTest: false }),
    );
    emoteSprite.position.set(0, 2.75, 0);
    emoteSprite.scale.set(0.68, 0.68, 1);
    emoteSprite.visible = false;
    root.add(emoteSprite);

    this.scene.add(root);

    const visual: AvatarVisual = {
      root,
      bodyMat,
      headPivot,
      mouth,
      armR,
      armL,
      legL,
      legR,
      hatGroups,
      mustacheGroups,
      emoteSprite,
      emoteCanvas,
      emoteTex,
      lastEmote: null,
      tools: { hammer, crowbar, tar, bucket },
      bucketWater,
      carryPlank,
      carryCargo,
      nameSprite,
      nameCanvas,
      nameTex,
      lastLabel: '',
      lastSpeakingIcon: false,
      walkPhase: 0,
      currentPos: new THREE.Vector3(0, 3.0, 2.2),
      currentYaw: 0,
      currentPitch: 0,
      targetPose: null,
    };
    this.drawNameplate(visual, profile.name, false);
    return visual;
  }

  private drawNameplate(v: AvatarVisual, name: string, speaking: boolean): void {
    if (v.lastLabel === name && v.lastSpeakingIcon === speaking) return;
    v.lastLabel = name;
    v.lastSpeakingIcon = speaking;

    const ctx = v.nameCanvas.getContext('2d')!;
    ctx.clearRect(0, 0, 256, 64);

    ctx.fillStyle = speaking ? 'rgba(40, 165, 98, 0.92)' : 'rgba(16, 30, 44, 0.78)';
    ctx.beginPath();
    ctx.roundRect(14, 12, 228, 40, 18);
    ctx.fill();

    ctx.strokeStyle = speaking ? '#a8ffcb' : 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#fff8e7';
    ctx.font = 'bold 24px Fredoka, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = speaking ? `🔊 ${name}` : name;
    ctx.fillText(label.slice(0, 16), 128, 33);
    v.nameTex.needsUpdate = true;
  }

  syncRoster(roster: PeerProfile[], selfId: string): void {
    const active = new Set<string>();
    for (const p of roster) {
      if (p.id === selfId || p.id === 'local') continue;
      active.add(p.id);
      let v = this.avatars.get(p.id);
      if (!v) {
        v = this.createAvatar(p);
        this.avatars.set(p.id, v);
      } else {
        v.bodyMat.color.set(p.color || '#1ec8c8');
        for (const [k, g] of Object.entries(v.hatGroups)) {
          g.visible = k === (p.hat || 'cap');
        }
        for (const [k, g] of Object.entries(v.mustacheGroups)) {
          g.visible = k === (p.mustache || 'none');
        }
        this.drawNameplate(v, p.name, v.lastSpeakingIcon);
      }
    }
    for (const [id, v] of this.avatars) {
      if (!active.has(id)) {
        this.scene.remove(v.root);
        this.avatars.delete(id);
      }
    }
  }

  setRemotePose(peerId: string, pose: RemotePlayerPose): void {
    const v = this.avatars.get(peerId);
    if (!v) return;
    v.targetPose = pose;
  }

  update(dt: number, getVoiceSpeaking: (peerId: string) => number, roster: PeerProfile[]): void {
    const lerpF = Math.min(1, dt * 14);
    const nameMap = new Map(roster.map((r) => [r.id, r.name]));

    for (const [peerId, v] of this.avatars) {
      const p = v.targetPose;
      v.root.visible = Boolean(p);
      if (!p) continue;

      const prevX = v.currentPos.x;
      const prevZ = v.currentPos.z;
      v.currentPos.x += (p.x - v.currentPos.x) * lerpF;
      v.currentPos.y += (p.y - v.currentPos.y) * lerpF;
      v.currentPos.z += (p.z - v.currentPos.z) * lerpF;

      // Shortest angle interpolation for yaw
      let dyaw = p.yaw - v.currentYaw;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      v.currentYaw += dyaw * lerpF;
      v.currentPitch += (p.pitch - v.currentPitch) * lerpF;

      v.root.position.copy(v.currentPos);
      v.root.rotation.y = v.currentYaw;
      if (p.ragdoll > 0.05) {
        v.root.rotation.z = Math.sin(v.walkPhase * 2.1) * p.ragdoll * 1.15;
        v.root.position.y -= p.ragdoll * 0.25;
      } else {
        v.root.rotation.z = 0;
      }
      v.headPivot.rotation.x = Math.max(-0.55, Math.min(0.55, v.currentPitch * 0.75));

      const moved = Math.hypot(v.currentPos.x - prevX, v.currentPos.z - prevZ) / Math.max(dt, 0.001);
      const speedNorm = Math.min(1, moved / 4.5);
      v.walkPhase += dt * (p.climbing ? 10 : p.inOcean ? 7 : 10 * speedNorm + 1.2);

      const swing = Math.sin(v.walkPhase) * (p.climbing ? 0.55 : p.inOcean ? 0.4 : 0.6 * speedNorm);
      v.legL.rotation.x = swing;
      v.legR.rotation.x = -swing;

      const carrying = p.carryKind !== null;
      v.carryPlank.visible = p.carryKind === 'plank';
      v.carryCargo.visible = p.carryKind === 'cargo';
      if (p.carryKind === 'cargo') {
        (v.carryCargo.material as THREE.MeshLambertMaterial).color.setHex(p.carryColor || 0xf1c40f);
      }

      for (const [id, mesh] of Object.entries(v.tools)) {
        mesh.visible = !carrying && id === p.tool;
      }
      v.bucketWater.visible = p.bucketFull;

      const pulse = Math.sin(p.actionPulse * Math.PI);
      if (p.emote && p.emoteTimer > 0) {
        v.emoteSprite.visible = true;
        if (v.lastEmote !== p.emote) {
          v.lastEmote = p.emote;
          const ectx = v.emoteCanvas.getContext('2d')!;
          ectx.clearRect(0, 0, 96, 96);
          ectx.fillStyle = 'rgba(255, 252, 240, 0.94)';
          ectx.beginPath();
          ectx.arc(48, 48, 40, 0, Math.PI * 2);
          ectx.fill();
          ectx.lineWidth = 5;
          ectx.strokeStyle = '#162330';
          ectx.stroke();
          ectx.font = '44px system-ui, sans-serif';
          ectx.textAlign = 'center';
          ectx.textBaseline = 'middle';
          const icon =
            p.emote === 'dance' ? '🕺' : p.emote === 'wave' ? '👋' : p.emote === 'panic' ? '😱' : '💪';
          ectx.fillText(icon, 48, 52);
          v.emoteTex.needsUpdate = true;
        }
        if (p.emote === 'dance') {
          v.root.position.y += Math.abs(Math.sin(v.walkPhase * 1.4)) * 0.24;
          v.armR.rotation.x = Math.sin(v.walkPhase * 2) * 1.1 - 0.8;
          v.armL.rotation.x = -Math.sin(v.walkPhase * 2) * 1.1 - 0.8;
        } else if (p.emote === 'wave') {
          v.armR.rotation.x = -2.2 + Math.sin(v.walkPhase * 2.5) * 0.45;
          v.armL.rotation.x = 0;
        } else if (p.emote === 'panic') {
          v.armR.rotation.x = -2.4 + Math.sin(v.walkPhase * 4.5) * 0.35;
          v.armL.rotation.x = -2.4 - Math.sin(v.walkPhase * 4.5) * 0.35;
        } else {
          v.armR.rotation.x = -2.1;
          v.armL.rotation.x = -2.1;
        }
      } else {
        v.emoteSprite.visible = false;
        if (carrying) {
          v.armR.rotation.x = 0.15;
          v.armL.rotation.x = 0.15;
        } else {
          v.armR.rotation.x = -pulse * 0.95 + (p.climbing ? -swing * 0.6 : 0);
          v.armL.rotation.x = p.climbing ? swing * 0.6 : -swing * 0.35;
        }
      }

      // Live talking mouth + nameplate speaking icon!
      const speak = Math.max(p.speaking || 0, getVoiceSpeaking(peerId));
      v.mouth.scale.y = 0.7 + speak * 2.8;
      this.drawNameplate(v, nameMap.get(peerId) || 'Marinero', speak > 0.14);
    }
  }

  clear(): void {
    for (const v of this.avatars.values()) {
      this.scene.remove(v.root);
    }
    this.avatars.clear();
  }
}
