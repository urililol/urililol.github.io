import * as THREE from 'three';

function mat(color, roughness = 0.45, metalness = 0.08) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function enableShadows(root) {
  root.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  return root;
}

/**
 * Builds a stylized seated or prone river athlete with helmet and PFD.
 */
function createAthlete({
  wetsuitColor = 0x1b263b,
  pfdColor = 0xffb703,
  helmetColor = 0xe63946,
  skinColor = 0xf1c27d,
  scale = 1,
} = {}) {
  const root = new THREE.Group();
  root.scale.setScalar(scale);

  const wetsuitMat = mat(wetsuitColor, 0.72, 0.05);
  const pfdMat = mat(pfdColor, 0.55, 0.05);
  const helmetMat = mat(helmetColor, 0.3, 0.15);
  const skinMat = mat(skinColor, 0.65, 0.02);
  const darkMat = mat(0x161a1d, 0.6, 0.1);

  const upperBody = new THREE.Group();
  root.add(upperBody);

  // Torso
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.24, 6, 10), wetsuitMat);
  torso.position.y = 0.26;
  upperBody.add(torso);

  // Life jacket (PFD)
  const pfd = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.28, 0.26), pfdMat);
  pfd.position.y = 0.27;
  upperBody.add(pfd);

  // Shoulder straps
  for (const side of [-1, 1]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.22), darkMat);
    strap.position.set(side * 0.11, 0.42, 0);
    upperBody.add(strap);
  }

  // Head + Helmet
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), skinMat);
  head.position.set(0, 0.54, -0.01);
  upperBody.add(head);

  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.132, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
    helmetMat
  );
  helmet.position.set(0, 0.55, 0);
  helmet.rotation.x = -0.15;
  upperBody.add(helmet);

  const brim = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 0.08), darkMat);
  brim.position.set(0, 0.56, -0.12);
  upperBody.add(brim);

  // Arms
  const makeArm = (side) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.2, 0.36, 0);
    const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.24, 4, 8), wetsuitMat);
    sleeve.rotation.x = Math.PI * 0.35;
    sleeve.position.set(0, -0.08, -0.12);
    armPivot.add(sleeve);
    upperBody.add(armPivot);
    return armPivot;
  };

  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  return { root, upperBody, leftArm, rightArm };
}

function createSinglePaddle(bladeColor = 0xffd166) {
  const paddle = new THREE.Group();
  const shaftMat = mat(0x2b2d42, 0.35, 0.45);
  const bladeMat = mat(bladeColor, 0.35, 0.05);
  const gripMat = mat(0x111111, 0.6, 0.1);

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.35, 8), shaftMat);
  shaft.position.y = -0.25;
  paddle.add(shaft);

  const tGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.12, 8), gripMat);
  tGrip.rotation.z = Math.PI * 0.5;
  tGrip.position.y = 0.42;
  paddle.add(tGrip);

  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.42, 0.022), bladeMat);
  blade.position.y = -0.95;
  paddle.add(blade);

  return paddle;
}

function createDoublePaddle(bladeColor = 0xff9f1c) {
  const paddle = new THREE.Group();
  const shaftMat = mat(0x22262e, 0.3, 0.55);
  const bladeMat = mat(bladeColor, 0.32, 0.08);

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 2.05, 8), shaftMat);
  shaft.rotation.z = Math.PI * 0.5;
  paddle.add(shaft);

  const leftBlade = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.16, 0.022), bladeMat);
  leftBlade.position.set(-1.14, 0, 0);
  leftBlade.rotation.x = 0.45;
  paddle.add(leftBlade);

  const rightBlade = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.16, 0.022), bladeMat);
  rightBlade.position.set(1.14, 0, 0);
  rightBlade.rotation.x = -0.45;
  paddle.add(rightBlade);

  return paddle;
}

/**
 * Multi-tube bright orange-red inflatable raft with black rubbing strake,
 * floor thwarts, perimeter grab rope, and 4 animated paddlers.
 */
function createRaft() {
  const group = new THREE.Group();
  const hull = new THREE.Group();
  group.add(hull);

  const tubeMat = mat(0xf04a1d, 0.28, 0.12);
  const thwartMat = mat(0xd93814, 0.28, 0.12);
  const strakeMat = mat(0x1b1f24, 0.7, 0.08);
  const floorMat = mat(0x2c343d, 0.78, 0.05);
  const ropeMat = mat(0xf8f9fa, 0.65, 0.02);
  const gearPadMat = mat(0x1e242b, 0.62, 0.06);
  const dryBagMat = mat(0xffbe0b, 0.36, 0.08);

  const tubeR = 0.34;
  const sideHalfX = 0.96;
  const straightHalfZ = 1.15;

  // Side tubes
  for (const side of [-1, 1]) {
    const sideTube = new THREE.Mesh(
      new THREE.CylinderGeometry(tubeR, tubeR, straightHalfZ * 2, 16),
      tubeMat
    );
    sideTube.rotation.x = Math.PI * 0.5;
    sideTube.position.set(side * sideHalfX, 0.24, 0);
    hull.add(sideTube);

    // Black rubbing strake along side
    const strake = new THREE.Mesh(
      new THREE.BoxGeometry(0.07, 0.14, straightHalfZ * 2.02),
      strakeMat
    );
    strake.position.set(side * (sideHalfX + tubeR * 0.92), 0.24, 0);
    hull.add(strake);
  }

  // Upturned bow (-Z) and stern (+Z) curved pontoons
  for (const end of [-1, 1]) {
    const endArc = new THREE.Mesh(
      new THREE.TorusGeometry(sideHalfX, tubeR, 14, 24, Math.PI),
      tubeMat
    );
    endArc.rotation.x = Math.PI * 0.5 + end * 0.14;
    if (end === -1) {
      endArc.rotation.z = Math.PI;
    }
    endArc.position.set(0, 0.29, end * straightHalfZ);
    hull.add(endArc);

    const endStrake = new THREE.Mesh(
      new THREE.TorusGeometry(sideHalfX + tubeR * 0.94, 0.055, 8, 22, Math.PI),
      strakeMat
    );
    endStrake.rotation.copy(endArc.rotation);
    endStrake.position.copy(endArc.position);
    hull.add(endStrake);
  }

  // Self-bailing floor + cross thwarts
  const floor = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.12, 3.05), floorMat);
  floor.position.set(0, 0.08, 0);
  hull.add(floor);

  for (const zPos of [-0.55, 0.55]) {
    const thwart = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.56, 12), thwartMat);
    thwart.rotation.z = Math.PI * 0.5;
    thwart.position.set(0, 0.24, zPos);
    hull.add(thwart);
  }

  // Subtle EVA foam floor foot-pads & strapped expedition dry-bag + rescue throw-bag
  for (const side of [-1, 1]) {
    for (const zPad of [-0.62, 0.55]) {
      const footPad = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 0.42), gearPadMat);
      footPad.position.set(side * 0.48, 0.16, zPad - 0.12);
      hull.add(footPad);
    }
  }
  const dryBag = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.16, 0.52, 10), dryBagMat);
  dryBag.rotation.z = Math.PI * 0.5;
  dryBag.position.set(0, 0.24, -0.02);
  hull.add(dryBag);
  const throwBag = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.28, 10), mat(0xef233c, 0.5, 0.05));
  throwBag.rotation.x = Math.PI * 0.5;
  throwBag.position.set(0, 0.43, 0.55);
  hull.add(throwBag);

  // Perimeter grab rope + D-ring cleats
  for (const side of [-1, 1]) {
    const rope = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, straightHalfZ * 2.1, 6),
      ropeMat
    );
    rope.rotation.x = Math.PI * 0.5;
    rope.position.set(side * (sideHalfX + 0.15), 0.55, 0);
    hull.add(rope);

    for (const zCleat of [-1.0, -0.33, 0.33, 1.0]) {
      const cleat = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.06), strakeMat);
      cleat.position.set(side * (sideHalfX + 0.15), 0.54, zCleat);
      hull.add(cleat);
    }
  }

  // 4 stylized crew paddlers seated on port and starboard pontoons
  const crewSpecs = [
    { side: -1, z: -0.62, helmet: 0x2a9d8f, pfd: 0xffb703 },
    { side: 1, z: -0.62, helmet: 0xe9c46a, pfd: 0x219ebc },
    { side: -1, z: 0.55, helmet: 0x457b9d, pfd: 0xf4a261 },
    { side: 1, z: 0.55, helmet: 0xe63946, pfd: 0xffb703 },
  ];

  const crew = crewSpecs.map((spec) => {
    const person = createAthlete({
      helmetColor: spec.helmet,
      pfdColor: spec.pfd,
      scale: 0.92,
    });
    person.root.position.set(spec.side * 0.88, 0.45, spec.z);

    // Seated legs tucked inside raft
    const legs = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.14, 0.36),
      mat(0x1b263b, 0.72, 0.05)
    );
    legs.position.set(-spec.side * 0.14, 0.08, -0.14);
    legs.rotation.y = spec.side * 0.35;
    person.root.add(legs);

    const paddlePivot = new THREE.Group();
    paddlePivot.position.set(spec.side * 0.28, 0.34, -0.16);
    const paddle = createSinglePaddle(0xffd166);
    paddle.rotation.z = spec.side * -0.24;
    paddlePivot.add(paddle);
    person.upperBody.add(paddlePivot);

    hull.add(person.root);
    return { ...person, paddlePivot, side: spec.side, phaseOffset: spec.z < 0 ? 0 : 0.45 };
  });

  enableShadows(group);

  let strokePhase = 0;
  let idleTime = 0;
  let visualRoll = 0;

  return {
    group,
    animate(dt, simState = {}, input = {}) {
      const clampedDt = Math.min(dt || 0.016, 0.05);
      idleTime += clampedDt;

      const forward = Boolean(input.forward);
      const backward = Boolean(input.backward);
      const left = Boolean(input.left);
      const right = Boolean(input.right);
      const boost = simState.boostActive !== undefined ? Boolean(simState.boostActive) : Boolean(input.boost);
      const exhausted = Boolean(simState.exhausted);
      const speed = simState.speed || 0;

      const activeInput = forward || backward || left || right;
      const cadence = boost
        ? 15.5
        : exhausted
          ? activeInput
            ? 3.8
            : 1.1
          : activeInput
            ? 7.2
            : speed > 1
              ? 2.6
              : 1.5;
      strokePhase += clampedDt * cadence;

      const strokeScale = boost ? 1.24 : exhausted ? 0.55 : 1.0;
      const turnDir = (right ? 1 : 0) - (left ? 1 : 0);
      visualRoll += (turnDir * 0.11 - visualRoll) * Math.min(1, clampedDt * 6);
      hull.rotation.z = -visualRoll + Math.sin(idleTime * 3.1) * 0.025 * (0.4 + (simState.rapidIntensity || 0));
      hull.position.y = Math.sin(idleTime * 4.5) * 0.025;

      for (const member of crew) {
        // Turning: left turn -> right side rows forward, left side back-paddles
        let dir = forward ? 1 : backward ? -1 : 0.35;
        if (turnDir !== 0) {
          dir = member.side === -1 ? (turnDir > 0 ? 1 : -0.85) : (turnDir < 0 ? 1 : -0.85);
        }
        const phase = strokePhase * (dir >= 0 ? 1 : -1) + member.phaseOffset;
        const reach = Math.sin(phase) * strokeScale;
        const dip = Math.cos(phase) * strokeScale;

        member.paddlePivot.rotation.x = reach * 0.65 * Math.min(1.2, Math.abs(dir) + 0.3);
        member.paddlePivot.rotation.z = member.side * (-0.25 + dip * 0.16);
        member.upperBody.rotation.x = (exhausted ? -0.26 : -0.12) + reach * 0.14;
        member.upperBody.rotation.z = -visualRoll * 0.5;
        member.leftArm.rotation.x = reach * 0.45;
        member.rightArm.rotation.x = reach * 0.45;
      }
    },
  };
}

/**
 * Sleek yellow/cyan foam hydrospeed sled with prone rider and kicking fins.
 */
function createHydrospeed() {
  const group = new THREE.Group();
  const hull = new THREE.Group();
  group.add(hull);

  const foamMat = mat(0xffd60a, 0.28, 0.12);
  const accentMat = mat(0x00b4d8, 0.28, 0.12);
  const darkMat = mat(0x16202a, 0.72, 0.08);
  const finMat = mat(0x00f5d4, 0.32, 0.1);
  const evaPadMat = mat(0x1b222c, 0.78, 0.04);

  // Main foam board body
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.18, 1.15), foamMat);
  deck.position.set(0, 0.11, -0.22);
  hull.add(deck);

  // Textured EVA chest/elbow traction pad on deck
  const chestPad = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.035, 0.72), evaPadMat);
  chestPad.position.set(0, 0.21, -0.18);
  hull.add(chestPad);

  // Side hydrodynamic rails
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.92, 6, 10), accentMat);
    rail.rotation.x = Math.PI * 0.5;
    rail.position.set(side * 0.42, 0.12, -0.22);
    hull.add(rail);
  }

  // Scooped upturned bow (-Z)
  const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.45, 0.48, 14), accentMat);
  nose.rotation.x = Math.PI * 0.5 - 0.32;
  nose.scale.set(1.12, 1, 0.4);
  nose.position.set(0, 0.21, -0.84);
  hull.add(nose);

  // Twin front handles
  for (const side of [-1, 1]) {
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.022, 8, 14, Math.PI), darkMat);
    handle.position.set(side * 0.23, 0.22, -0.62);
    handle.rotation.y = side * 0.25;
    hull.add(handle);
  }

  // Prone rider
  const rider = createAthlete({
    wetsuitColor: 0x16202a,
    pfdColor: 0xff6b35,
    helmetColor: 0xffbe0b,
    scale: 0.9,
  });
  rider.root.rotation.x = -Math.PI * 0.44;
  rider.root.position.set(0, 0.26, 0.22);
  rider.leftArm.rotation.x = -1.25;
  rider.rightArm.rotation.x = -1.25;
  hull.add(rider.root);

  // Articulated legs + swim fins at rear (+Z)
  const legs = [];
  for (const side of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.14, 0.16, 0.22);

    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.5, 6, 10), darkMat);
    leg.rotation.x = Math.PI * 0.5;
    leg.position.set(0, 0, 0.28);
    hip.add(leg);

    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.025, 0.36), finMat);
    fin.position.set(0, -0.02, 0.68);
    hip.add(fin);

    hull.add(hip);
    legs.push({ hip, side });
  }

  enableShadows(group);

  let kickPhase = 0;
  let bankAngle = 0;
  let diveFactor = 0;

  return {
    group,
    animate(dt, simState = {}, input = {}) {
      const clampedDt = Math.min(dt || 0.016, 0.05);
      const strafeDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      const diving = Boolean(input.special);
      const boost = simState.boostActive !== undefined ? Boolean(simState.boostActive) : Boolean(input.boost);
      const exhausted = Boolean(simState.exhausted);
      const braking = Boolean(input.backward);

      const kickSpeed = boost
        ? 26
        : exhausted
          ? input.forward
            ? 6.2
            : braking
              ? 2.5
              : 3.5
          : input.forward
            ? 14
            : braking
              ? 4
              : 8.5;
      kickPhase += clampedDt * kickSpeed;
      const kickAmp = boost ? 0.5 : exhausted ? 0.16 : 0.28;

      // Bank visibly into strafes and dive slightly on Wave Dive
      const targetBank = strafeDir * 0.46 + (simState.roll || 0) * 0.25;
      bankAngle += (targetBank - bankAngle) * Math.min(1, clampedDt * 10);

      const targetDive = diving ? 1 : 0;
      diveFactor += (targetDive - diveFactor) * Math.min(1, clampedDt * 11);

      hull.rotation.z = -bankAngle;
      hull.rotation.x = -diveFactor * 0.26;
      hull.position.y = -diveFactor * 0.14;

      rider.upperBody.rotation.x = diveFactor * 0.22;

      for (const l of legs) {
        if (braking) {
          l.hip.rotation.y = l.side * 0.34;
          l.hip.rotation.x = -0.22;
        } else {
          l.hip.rotation.y = l.side * 0.05;
          const phase = kickPhase + (l.side === -1 ? 0 : Math.PI);
          l.hip.rotation.x = Math.sin(phase) * kickAmp;
        }
      }
    },
  };
}

/**
 * Agile lime/crimson creek kayak with double-bladed paddle, edging lean,
 * tipping instability wobble, and 360° Eskimo roll recovery animation.
 */
function createKayak() {
  const group = new THREE.Group();
  const hull = new THREE.Group();
  group.add(hull);

  const limeMat = mat(0x8ac926, 0.28, 0.12);
  const crimsonMat = mat(0xe63946, 0.28, 0.12);
  const coamingMat = mat(0x1d242b, 0.65, 0.1);
  const skirtMat = mat(0x222831, 0.8, 0.05);

  // Tapered creek hull (bow at -Z, stern at +Z)
  const centerHull = new THREE.Mesh(new THREE.CapsuleGeometry(0.36, 1.35, 10, 16), limeMat);
  centerHull.rotation.x = Math.PI * 0.5;
  centerHull.scale.set(1.18, 1, 0.62);
  centerHull.position.set(0, 0.14, 0);
  hull.add(centerHull);

  // Pointed bow (-Z) and stern (+Z) cones with crimson accents
  const bow = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.95, 14), crimsonMat);
  bow.rotation.x = -Math.PI * 0.5;
  bow.scale.set(1.1, 1, 0.55);
  bow.position.set(0, 0.18, -1.08);
  hull.add(bow);

  const stern = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.9, 14), crimsonMat);
  stern.rotation.x = Math.PI * 0.5;
  stern.scale.set(1.1, 1, 0.55);
  stern.position.set(0, 0.16, 1.05);
  hull.add(stern);

  // Cockpit coaming & spray skirt
  const coaming = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.042, 10, 20), coamingMat);
  coaming.rotation.x = Math.PI * 0.5;
  coaming.scale.set(0.95, 1.25, 1);
  coaming.position.set(0, 0.33, 0.05);
  hull.add(coaming);

  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.31, 0.07, 16), skirtMat);
  skirt.scale.set(0.95, 1, 1.22);
  skirt.position.set(0, 0.31, 0.05);
  hull.add(skirt);

  // Subtle deck rigging: bow/stern grab loops, foam thigh pads, and stern gear strap
  const rigMat = mat(0x161b22, 0.6, 0.1);
  for (const zGrab of [-1.42, 1.38]) {
    const grabLoop = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.015, 6, 12), rigMat);
    grabLoop.position.set(0, 0.22, zGrab);
    hull.add(grabLoop);
  }
  const sternPack = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.36), mat(0xffb703, 0.4, 0.08));
  sternPack.position.set(0, 0.31, 0.64);
  hull.add(sternPack);

  // Seated kayaker
  const paddler = createAthlete({
    wetsuitColor: 0x1d3557,
    pfdColor: 0xff595e,
    helmetColor: 0xffca3a,
    scale: 0.92,
  });
  paddler.root.position.set(0, 0.25, 0.06);
  hull.add(paddler.root);

  // Double-bladed paddle held by paddler
  const paddlePivot = new THREE.Group();
  paddlePivot.position.set(0, 0.32, -0.26);
  const paddle = createDoublePaddle(0xff9f1c);
  paddlePivot.add(paddle);
  paddler.upperBody.add(paddlePivot);

  enableShadows(group);

  let strokePhase = 0;
  let edgeRoll = 0;
  let eskimoTimer = 0;
  const eskimoDuration = 0.58;
  let prevStability = 100;
  let tipDir = 1;

  return {
    group,
    animate(dt, simState = {}, input = {}) {
      const clampedDt = Math.min(dt || 0.016, 0.05);
      const events = simState.events || [];
      const stability = simState.stability ?? 100;

      // Detect Eskimo Roll trigger via event or sudden stability jump
      if (
        events.includes('eskimoRoll') ||
        (stability - prevStability > 30 && eskimoTimer <= 0)
      ) {
        eskimoTimer = eskimoDuration;
      }
      prevStability = stability;

      const forward = Boolean(input.forward);
      const backward = Boolean(input.backward);
      const left = Boolean(input.left);
      const right = Boolean(input.right);
      const boost = simState.boostActive !== undefined ? Boolean(simState.boostActive) : Boolean(input.boost);
      const exhausted = Boolean(simState.exhausted);
      const edging = Boolean(input.special);

      const turnDir = (right ? 1 : 0) - (left ? 1 : 0);
      if (turnDir !== 0) tipDir = turnDir;

      const activeInput = forward || backward || left || right;
      const cadence = boost
        ? 17.5
        : exhausted
          ? activeInput
            ? 4.2
            : 1.4
          : activeInput
            ? 8.2
            : 2.8;
      strokePhase += clampedDt * cadence * (backward ? -1 : 1);

      const strokeAmp = boost ? 1.18 : exhausted ? 0.56 : 1.0;

      // Continuous alternating left/right double-blade figure-8 stroke
      const s = Math.sin(strokePhase) * strokeAmp;
      const c = Math.cos(strokePhase) * strokeAmp;
      paddlePivot.rotation.z = s * 0.58;
      paddlePivot.rotation.y = c * 0.42;
      paddlePivot.position.z = -0.26 - Math.abs(c) * 0.08;
      paddler.upperBody.rotation.x = exhausted ? 0.14 : 0;
      paddler.upperBody.rotation.y = c * 0.16;
      paddler.leftArm.rotation.x = -0.35 + s * 0.3;
      paddler.rightArm.rotation.x = -0.35 - s * 0.3;

      // Edging / instability roll + 360° Eskimo roll
      const instability = Math.max(0, (100 - stability) / 100);
      const tipAngle =
        instability > 0.3
          ? tipDir * instability * 0.65 + Math.sin(strokePhase * 1.4) * instability * 0.16
          : 0;
      const targetEdge = turnDir * (edging ? 0.55 : 0.24) + tipAngle;
      edgeRoll += (targetEdge - edgeRoll) * Math.min(1, clampedDt * 9);

      let rollSpin = 0;
      if (eskimoTimer > 0) {
        eskimoTimer = Math.max(0, eskimoTimer - clampedDt);
        const progress = 1 - eskimoTimer / eskimoDuration;
        rollSpin = progress * Math.PI * 2 * tipDir;
        hull.position.y = -Math.sin(progress * Math.PI) * 0.28;
      } else {
        hull.position.y = 0;
      }

      hull.rotation.z = -edgeRoll + rollSpin;
    },
  };
}

/**
 * Factory returning `{ group, animate(dt, simState, input) }` for the given vehicle type.
 * Local coordinates follow Three.js convention: -Z bow (forward), +Z stern, +X right, +Y up.
 */
export function createVehicleMesh(type) {
  switch (type) {
    case 'hydrospeed':
      return createHydrospeed();
    case 'kayak':
      return createKayak();
    case 'raft':
    default:
      return createRaft();
  }
}
