import * as THREE from 'three';

const DEFAULT_PALETTES = {
  raft: {
    hullPrimary: 0xf04a1d,
    hullSecondary: 0xd93814,
    accent: 0xffbe0b,
    trim: 0x1b1f24,
    helmet: 0x2a9d8f,
    pfd: 0xffb703,
    wetsuit: 0x1b263b,
    blade: 0xffd166,
    roughness: 0.28,
    metalness: 0.12,
  },
  hydrospeed: {
    hullPrimary: 0xffd60a,
    hullSecondary: 0x00b4d8,
    accent: 0xff6b35,
    trim: 0x16202a,
    helmet: 0xffbe0b,
    pfd: 0xff6b35,
    wetsuit: 0x16202a,
    blade: 0x00f5d4,
    roughness: 0.26,
    metalness: 0.14,
  },
  kayak: {
    hullPrimary: 0x8ac926,
    hullSecondary: 0xe63946,
    accent: 0xff9f1c,
    trim: 0x1d242b,
    helmet: 0xffca3a,
    pfd: 0xff595e,
    wetsuit: 0x1d3557,
    blade: 0xff9f1c,
    roughness: 0.24,
    metalness: 0.16,
  },
};

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function mat(color, roughness = 0.45, metalness = 0.08) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function shiftColor(color, factor = 1.0) {
  const c = new THREE.Color(color);
  c.multiplyScalar(factor);
  return c;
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
 * Normalizes a skin object `{ palette: {...} }`, direct palette object, or `null`
 * into a complete palette with safe defaults for the requested vehicle type.
 */
export function extractPalette(type, skin = null) {
  const base = DEFAULT_PALETTES[type] || DEFAULT_PALETTES.raft;
  const src =
    skin && typeof skin === 'object'
      ? skin.palette && typeof skin.palette === 'object'
        ? skin.palette
        : skin
      : {};

  const pick = (key) => (src[key] !== undefined && src[key] !== null ? src[key] : base[key]);

  return {
    hullPrimary: pick('hullPrimary'),
    hullSecondary: pick('hullSecondary'),
    accent: pick('accent'),
    trim: pick('trim'),
    helmet: pick('helmet'),
    pfd: pick('pfd'),
    wetsuit: pick('wetsuit'),
    blade: pick('blade'),
    roughness: Number.isFinite(src.roughness) ? src.roughness : base.roughness,
    metalness: Number.isFinite(src.metalness) ? src.metalness : base.metalness,
  };
}

/**
 * Builds a closed multi-station lofted BufferGeometry with outward-facing normals
 * and rounded non-degenerate end caps.
 *
 * Each station function `samplePoint(t, theta, out)` receives:
 *  - `t` in [0, 1] from bow (-Z) to stern (+Z)
 *  - `theta` in [0, 2π) starting at top (0,+Y) moving clockwise toward starboard (+X)
 *    so `d/dz × d/dtheta` points strictly outward.
 */
function buildLoftedHullGeometry({ zStations, radialSegments, samplePoint, capCenter }) {
  const numStations = zStations.length;
  const stride = radialSegments + 1;

  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i < numStations; i++) {
    const t = numStations > 1 ? i / (numStations - 1) : 0;
    const z = zStations[i];
    for (let j = 0; j <= radialSegments; j++) {
      const u = j / radialSegments;
      const theta = u * Math.PI * 2;
      const p = samplePoint(t, z, theta);
      positions.push(p.x, p.y, p.z);
      uvs.push(u, t);
    }
  }

  // Side surface quads (strictly outward CCW winding)
  for (let i = 0; i < numStations - 1; i++) {
    const rowA = i * stride;
    const rowB = (i + 1) * stride;
    for (let j = 0; j < radialSegments; j++) {
      const a = rowA + j;
      const b = rowB + j;
      const c = rowA + j + 1;
      const d = rowB + j + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  // Bow cap (i = 0, normal points toward -Z)
  const bowC = capCenter(0, zStations[0]);
  const bowCenterIdx = positions.length / 3;
  positions.push(bowC.x, bowC.y, bowC.z);
  uvs.push(0.5, 0);
  for (let j = 0; j < radialSegments; j++) {
    indices.push(bowCenterIdx, j, j + 1);
  }

  // Stern cap (i = numStations - 1, normal points toward +Z)
  const sternC = capCenter(1, zStations[numStations - 1]);
  const sternCenterIdx = positions.length / 3;
  positions.push(sternC.x, sternC.y, sternC.z);
  uvs.push(0.5, 1);
  const lastRow = (numStations - 1) * stride;
  for (let j = 0; j < radialSegments; j++) {
    indices.push(sternCenterIdx, lastRow + j + 1, lastRow + j);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Helper to create a curved flat stripe hugging a parametric hull top curve.
 */
function buildSurfaceRibbonGeometry(zValues, halfWidthFn, yFn, xOffset = 0, thicknessOffset = 0.008) {
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i < zValues.length; i++) {
    const t = zValues.length > 1 ? i / (zValues.length - 1) : 0;
    const z = zValues[i];
    const hw = halfWidthFn(t, z);
    const xL = xOffset - hw;
    const xR = xOffset + hw;
    const yL = yFn(z, xL) + thicknessOffset;
    const yR = yFn(z, xR) + thicknessOffset;

    positions.push(xL, yL, z, xR, yR, z);
    uvs.push(0, t, 1, t);
  }

  for (let i = 0; i < zValues.length - 1; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    // Normal upward (+Y)
    indices.push(a, c, b);
    indices.push(b, c, d);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a sleek contoured whitewater athlete with sculpted PFD, buckles,
 * rescue tab/carabiner, full-peak whitewater helmet with tinted goggles, and articulated arms.
 */
function createAthlete({
  wetsuitColor = 0x1b263b,
  pfdColor = 0xffb703,
  helmetColor = 0xe63946,
  accentColor = 0xffd166,
  trimColor = 0x161a1d,
  skinColor = 0xf1c27d,
  scale = 1,
  visorMode = 'peak', // 'peak' | 'goggles' | 'full'
  showCarabiner = false,
  showHands = true,
  detailedArms = false,
} = {}) {
  const root = new THREE.Group();
  root.scale.setScalar(scale);

  const wetsuitMat = mat(wetsuitColor, 0.72, 0.06);
  const pfdMat = mat(pfdColor, 0.48, 0.06);
  const pfdSideMat = mat(shiftColor(pfdColor, 0.84), 0.56, 0.05);
  const helmetMat = mat(helmetColor, 0.24, 0.18);
  const skinMat = mat(skinColor, 0.62, 0.02);
  const darkMat = mat(trimColor, 0.62, 0.12);
  const buckleMat = mat(0x0f1216, 0.35, 0.45);
  const accentMat = mat(accentColor, 0.36, 0.12);
  const visorGlassMat = new THREE.MeshStandardMaterial({
    color: 0x0c2030,
    roughness: 0.08,
    metalness: 0.82,
    envMapIntensity: 1.4,
  });
  const metalMat = mat(0xd8dee9, 0.22, 0.88);

  const upperBody = new THREE.Group();
  root.add(upperBody);

  // Contoured torso (tapered waist, athletic shoulders)
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.145, 0.22, 8, 12), wetsuitMat);
  torso.scale.set(1.14, 1.04, 0.86);
  torso.position.y = 0.26;
  upperBody.add(torso);

  // Sculpted shoulder collar / chest panel
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.125, 0.1, 12), wetsuitMat);
  collar.position.set(0, 0.43, 0);
  upperBody.add(collar);

  // Contoured PFD (front + back sculpted buoyancy panels + side wings)
  const pfdCore = new THREE.Mesh(new THREE.CapsuleGeometry(0.155, 0.14, 6, 12), pfdMat);
  pfdCore.scale.set(1.12, 1.05, 0.88);
  pfdCore.position.set(0, 0.275, -0.005);
  upperBody.add(pfdCore);

  for (const side of [-1, 1]) {
    // Side bolster foam panels
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.23, 0.21), pfdSideMat);
    panel.position.set(side * 0.155, 0.275, 0);
    panel.rotation.z = side * -0.08;
    upperBody.add(panel);

    // Padded shoulder straps
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.055, 0.22), darkMat);
    strap.position.set(side * 0.115, 0.415, -0.005);
    strap.rotation.z = side * -0.1;
    upperBody.add(strap);

    // Horizontal chest webbing + quick-release buckles
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.028, 0.018), darkMat);
    belt.position.set(0, 0.215 + (side > 0 ? 0.075 : 0), -0.132);
    upperBody.add(belt);

    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.036, 0.026), buckleMat);
    buckle.position.set(0, 0.215 + (side > 0 ? 0.075 : 0), -0.138);
    upperBody.add(buckle);
  }

  // Center front zipper strip + high-vis rescue tab
  const zipLine = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.24, 0.012), darkMat);
  zipLine.position.set(0, 0.27, -0.132);
  upperBody.add(zipLine);

  const rescueTab = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.038, 0.024), accentMat);
  rescueTab.position.set(-0.085, 0.34, -0.134);
  upperBody.add(rescueTab);

  if (showCarabiner) {
    const carabiner = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.0055, 6, 12), metalMat);
    carabiner.position.set(0.088, 0.34, -0.138);
    carabiner.rotation.z = 0.25;
    carabiner.scale.set(0.75, 1.25, 1);
    upperBody.add(carabiner);
  }

  // Head + whitewater helmet
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.112, 14, 12), skinMat);
  head.position.set(0, 0.545, -0.012);
  upperBody.add(head);

  // Outer sculpted shell
  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.134, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.65),
    helmetMat
  );
  helmet.scale.set(1.02, 0.96, 1.1);
  helmet.position.set(0, 0.562, 0.005);
  helmet.rotation.x = -0.16;
  upperBody.add(helmet);

  // Top aerodynamic spine ridge on helmet
  const helmetRidge = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.028, 0.19), shiftColor(helmetColor, 0.85));
  helmetRidge.position.set(0, 0.682, 0.012);
  helmetRidge.rotation.x = -0.12;
  upperBody.add(helmetRidge);

  // Side ear guards & chinstrap
  for (const side of [-1, 1]) {
    const earGuard = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.088, 0.095), darkMat);
    earGuard.position.set(side * 0.122, 0.525, 0.008);
    earGuard.rotation.z = side * 0.12;
    upperBody.add(earGuard);

    const chinStrap = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.095, 0.02), darkMat);
    chinStrap.position.set(side * 0.09, 0.48, -0.038);
    chinStrap.rotation.z = side * 0.48;
    chinStrap.rotation.x = 0.25;
    upperBody.add(chinStrap);
  }

  // Helmet visor / peak
  const brimWidth = visorMode === 'full' ? 0.185 : 0.165;
  const brimDepth = visorMode === 'full' ? 0.11 : 0.085;
  const brim = new THREE.Mesh(new THREE.BoxGeometry(brimWidth, 0.022, brimDepth), darkMat);
  brim.position.set(0, 0.585, -0.13);
  brim.rotation.x = 0.16;
  upperBody.add(brim);

  if (visorMode === 'goggles' || visorMode === 'full') {
    const gogglesBand = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.014, 6, 18), darkMat);
    gogglesBand.rotation.x = Math.PI * 0.5 - 0.12;
    gogglesBand.scale.set(1.02, 1.06, 1);
    gogglesBand.position.set(0, 0.548, 0.002);
    upperBody.add(gogglesBand);

    const lens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.118, 0.118, 0.056, 14, 1, true, Math.PI * 0.68, Math.PI * 0.64),
      visorGlassMat
    );
    lens.position.set(0, 0.544, -0.014);
    upperBody.add(lens);
  }

  // Arms
  const makeArm = (side) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.205, 0.365, 0);

    if (detailedArms) {
      const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.17, 6, 8), wetsuitMat);
      upperArm.rotation.x = Math.PI * 0.38;
      upperArm.position.set(side * 0.01, -0.06, -0.09);
      armPivot.add(upperArm);

      const elbow = new THREE.Group();
      elbow.position.set(side * 0.01, -0.115, -0.185);
      const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.16, 6, 8), wetsuitMat);
      forearm.rotation.x = Math.PI * 0.45;
      forearm.position.set(0, -0.015, -0.095);
      elbow.add(forearm);

      if (showHands) {
        const glove = new THREE.Mesh(new THREE.SphereGeometry(0.046, 8, 8), darkMat);
        glove.scale.set(0.95, 0.78, 1.15);
        glove.position.set(0, -0.025, -0.19);
        elbow.add(glove);
      }

      armPivot.add(elbow);
      armPivot.userData.elbow = elbow;
    } else {
      const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.24, 5, 8), wetsuitMat);
      sleeve.rotation.x = Math.PI * 0.35;
      sleeve.position.set(0, -0.08, -0.12);
      armPivot.add(sleeve);

      if (showHands) {
        const glove = new THREE.Mesh(new THREE.SphereGeometry(0.046, 8, 8), darkMat);
        glove.position.set(0, -0.135, -0.24);
        armPivot.add(glove);
      }
    }

    upperBody.add(armPivot);
    return armPivot;
  };

  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  return { root, upperBody, leftArm, rightArm };
}

function createSinglePaddle(bladeColor = 0xffd166, trimColor = 0x161a1d) {
  const paddle = new THREE.Group();
  const shaftMat = mat(0x232730, 0.3, 0.52);
  const bladeMat = mat(bladeColor, 0.3, 0.08);
  const gripMat = mat(trimColor, 0.65, 0.1);

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.35, 10), shaftMat);
  shaft.position.y = -0.25;
  paddle.add(shaft);

  const tGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.13, 8), gripMat);
  tGrip.rotation.z = Math.PI * 0.5;
  tGrip.position.y = 0.42;
  paddle.add(tGrip);

  // Sculpted spoon raft blade
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(-0.025, 0.22);
  bladeShape.quadraticCurveTo(-0.1, 0.12, -0.095, -0.15);
  bladeShape.quadraticCurveTo(-0.08, -0.22, 0, -0.22);
  bladeShape.quadraticCurveTo(0.08, -0.22, 0.095, -0.15);
  bladeShape.quadraticCurveTo(0.1, 0.12, 0.025, 0.22);
  bladeShape.closePath();

  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
  });
  bladeGeo.center();
  const blade = new THREE.Mesh(bladeGeo, bladeMat);
  blade.position.y = -0.95;
  paddle.add(blade);

  return paddle;
}

/**
 * Curved feathered carbon double-bladed whitewater kayak paddle
 * with ergonomic angled asymmetric spoon blades, grip rings, and drip cones.
 */
function createDoublePaddle(bladeColor = 0xff9f1c, trimColor = 0x161a1d) {
  const paddle = new THREE.Group();
  const shaftMat = mat(0x1e222a, 0.24, 0.56);
  const gripMat = mat(trimColor, 0.65, 0.08);
  const bladeMat = mat(bladeColor, 0.28, 0.12);
  const guardMat = mat(0x14171d, 0.42, 0.3);

  // Slightly ovalized carbon shaft
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 2.02, 12), shaftMat);
  shaft.rotation.z = Math.PI * 0.5;
  paddle.add(shaft);

  // Ergonomic grip index sleeves & drip rings
  for (const side of [-1, 1]) {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.26, 10), gripMat);
    grip.rotation.z = Math.PI * 0.5;
    grip.position.x = side * 0.36;
    paddle.add(grip);

    const dripRing = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.007, 6, 12), guardMat);
    dripRing.rotation.y = Math.PI * 0.5;
    dripRing.position.x = side * 0.72;
    paddle.add(dripRing);
  }

  // Build ergonomic asymmetric curved blade geometry
  const makeBladeGeo = (mirror = 1) => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.028);
    shape.bezierCurveTo(0.12, 0.068 * mirror, 0.32, 0.098 * mirror, 0.44, 0.072 * mirror);
    shape.quadraticCurveTo(0.49, 0.04 * mirror, 0.485, -0.022 * mirror);
    shape.bezierCurveTo(0.47, -0.078 * mirror, 0.28, -0.095 * mirror, 0.12, -0.056 * mirror);
    shape.quadraticCurveTo(0.03, -0.034 * mirror, 0, -0.026);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.012,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.003,
      bevelSegments: 2,
      curveSegments: 10,
    });
    geo.translate(0, 0, -0.006);

    // Bend blade slightly for realistic power-face spoon cup
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const bx = pos.getX(i);
      const by = pos.getY(i);
      const bz = pos.getZ(i);
      const frac = clamp(bx / 0.485, 0, 1);
      const spoon = Math.sin(frac * Math.PI) * 0.024 + (by * by) * 0.35;
      pos.setZ(i, bz + spoon * mirror);
    }
    geo.computeVertexNormals();
    return geo;
  };

  const leftPivot = new THREE.Group();
  leftPivot.position.set(-0.96, 0, 0);
  leftPivot.rotation.x = 0.52; // 30° feather offset
  const leftGeo = makeBladeGeo(-1);
  leftGeo.rotateY(Math.PI);
  const leftBlade = new THREE.Mesh(leftGeo, bladeMat);
  leftPivot.add(leftBlade);
  // Central spine rib
  const leftSpine = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.018, 0.022), guardMat);
  leftSpine.position.set(-0.18, 0, -0.01);
  leftPivot.add(leftSpine);
  paddle.add(leftPivot);

  const rightPivot = new THREE.Group();
  rightPivot.position.set(0.96, 0, 0);
  rightPivot.rotation.x = -0.52; // feathered opposite
  const rightBlade = new THREE.Mesh(makeBladeGeo(1), bladeMat);
  rightPivot.add(rightBlade);
  const rightSpine = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.018, 0.022), guardMat);
  rightSpine.position.set(0.18, 0, 0.01);
  rightPivot.add(rightSpine);
  paddle.add(rightPivot);

  return paddle;
}

/**
 * Multi-tube inflatable whitewater raft with palette skinning, rubbing strake,
 * floor thwarts, perimeter grab rope, expedition dry-bag, and 4 animated paddlers.
 */
function createRaft(palette) {
  const group = new THREE.Group();
  const hull = new THREE.Group();
  group.add(hull);

  const tubeMat = mat(palette.hullPrimary, palette.roughness, palette.metalness);
  const thwartMat = mat(palette.hullSecondary, palette.roughness, palette.metalness);
  const strakeMat = mat(palette.trim, 0.68, 0.1);
  const floorMat = mat(shiftColor(palette.trim, 1.38), 0.78, 0.06);
  const ropeMat = mat(0xf4f6f8, 0.65, 0.02);
  const gearPadMat = mat(shiftColor(palette.trim, 0.92), 0.66, 0.05);
  const dryBagMat = mat(palette.accent, 0.34, 0.1);
  const throwBagMat = mat(palette.hullSecondary, 0.45, 0.06);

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

    // Rubbing strake along side
    const strake = new THREE.Mesh(
      new THREE.BoxGeometry(0.07, 0.14, straightHalfZ * 2.02),
      strakeMat
    );
    strake.position.set(side * (sideHalfX + tubeR * 0.92), 0.24, 0);
    hull.add(strake);

    // Accent racing stripe running along top outer shoulder of pontoon
    const tubeStripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.065, 0.04, straightHalfZ * 1.9),
      dryBagMat
    );
    tubeStripe.position.set(side * (sideHalfX + 0.02), 0.57, 0);
    hull.add(tubeStripe);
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

  // EVA foam floor foot-pads & strapped expedition dry-bag + rescue throw-bag
  for (const side of [-1, 1]) {
    for (const zPad of [-0.62, 0.55]) {
      const footPad = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 0.42), gearPadMat);
      footPad.position.set(side * 0.48, 0.16, zPad - 0.12);
      hull.add(footPad);
    }
  }
  const dryBag = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.16, 0.52, 12), dryBagMat);
  dryBag.rotation.z = Math.PI * 0.5;
  dryBag.position.set(0, 0.24, -0.02);
  hull.add(dryBag);
  const throwBag = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.28, 10), throwBagMat);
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

  // 4 crew paddlers respecting palette helmet/pfd/wetsuit/blade colors
  const helmetShades = [1.0, 0.88, 1.08, 0.94];
  const pfdShades = [1.0, 0.9, 1.06, 0.95];
  const crewSpecs = [
    { side: -1, z: -0.62, shadeIdx: 0 },
    { side: 1, z: -0.62, shadeIdx: 1 },
    { side: -1, z: 0.55, shadeIdx: 2 },
    { side: 1, z: 0.55, shadeIdx: 3 },
  ];

  const legMat = mat(palette.wetsuit, 0.72, 0.05);

  const crew = crewSpecs.map((spec) => {
    const person = createAthlete({
      wetsuitColor: palette.wetsuit,
      pfdColor: shiftColor(palette.pfd, pfdShades[spec.shadeIdx]),
      helmetColor: shiftColor(palette.helmet, helmetShades[spec.shadeIdx]),
      accentColor: palette.accent,
      trimColor: palette.trim,
      scale: 0.92,
      visorMode: 'peak',
    });
    person.root.position.set(spec.side * 0.88, 0.45, spec.z);

    // Seated legs tucked inside raft
    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.36), legMat);
    legs.position.set(-spec.side * 0.14, 0.08, -0.14);
    legs.rotation.y = spec.side * 0.35;
    person.root.add(legs);

    const paddlePivot = new THREE.Group();
    paddlePivot.position.set(spec.side * 0.28, 0.34, -0.16);
    const paddle = createSinglePaddle(palette.blade, palette.trim);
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
 * High-craft sculpted whitewater hydrospeed sled:
 * - 14-station lofted aerodynamic BufferGeometry with flat/channeled planing bottom,
 *   upturned rocker bow, flared side bolsters/wings, and ergonomic forearm troughs.
 * - Twin rear stabilizer skegs, ribbed EVA chest pad, racing stripes, molded grab handles.
 * - Upgraded prone swimmer with tinted visor goggles, sculpted PFD, articulated thigh+calf
 *   legs with knee guards, and curved split-blade performance swim fins.
 */
function createHydrospeed(palette) {
  const group = new THREE.Group();
  const hull = new THREE.Group();
  group.add(hull);

  const hullMat = mat(palette.hullPrimary, palette.roughness, palette.metalness);
  const bolsterMat = mat(palette.hullSecondary, Math.max(0.18, palette.roughness - 0.04), palette.metalness + 0.04);
  const accentMat = mat(palette.accent, 0.28, 0.18);
  const trimMat = mat(palette.trim, 0.68, 0.12);
  const evaMat = mat(shiftColor(palette.trim, 1.25), 0.84, 0.03);
  const finMat = mat(palette.blade, 0.28, 0.14);
  const wetsuitMat = mat(palette.wetsuit, 0.72, 0.06);

  // 14 longitudinal stations from upturned rocker nose (-0.95) to tapered tail (+0.48)
  const zStations = [
    -0.95, -0.90, -0.82, -0.71, -0.58, -0.44, -0.29,
    -0.14, 0.01, 0.15, 0.27, 0.37, 0.44, 0.48,
  ];

  // Shared profile evaluators so stripes/pads/bolsters hug the sculpted deck cleanly
  const hydroProfile = (z) => {
    const t = clamp((z - -0.95) / (0.48 - -0.95), 0, 1);

    // Upturned hydrodynamic bow rocker & subtle tail lift
    const bowRocker = Math.pow(clamp(1 - t / 0.42, 0, 1), 2.15) * 0.23;
    const tailLift = Math.pow(clamp((t - 0.78) / 0.22, 0, 1), 2.0) * 0.035;
    const baseY = 0.04 + bowRocker + tailLift;

    // Wide flared front shoulder tapering smoothly to nose tip and athletic waist/tail
    const noseEnvelope = Math.pow(smoothstep(0, 0.28, t), 0.56);
    const tailEnvelope = Math.pow(1 - smoothstep(0.84, 1, t), 0.52);
    const mantaFlare = Math.sin(clamp((t - 0.08) / 0.7, 0, 1) * Math.PI) * 0.095;
    const halfW = Math.max(0.022, (0.425 + mantaFlare) * noseEnvelope * tailEnvelope);

    // Thickness profile (thicker wave-splitting nose cowl, sleek low chest bay)
    const hullDepth = Math.max(
      0.016,
      lerp(0.055, 0.088, Math.sin(t * Math.PI)) * (0.45 + 0.55 * noseEnvelope) * (0.4 + 0.6 * tailEnvelope)
    );
    const deckHeight = Math.max(
      0.022,
      lerp(0.09, 0.175, smoothstep(0.05, 0.32, t)) *
        lerp(1.0, 0.68, smoothstep(0.45, 0.88, t)) *
        (0.55 + 0.45 * tailEnvelope)
    );

    return { t, baseY, halfW, hullDepth, deckHeight };
  };

  const hydroTopY = (z, x) => {
    const p = hydroProfile(z);
    const nx = clamp(x / Math.max(0.02, p.halfW), -1, 1);
    const ax = Math.abs(nx);

    // Sculpted raised flared side bolsters + recessed forearm troughs + slightly crowned center chest deck
    const centerCrown = Math.cos(clamp(ax / 0.52, 0, 1) * Math.PI * 0.5) * 0.032;
    const trough = -Math.exp(-Math.pow((ax - 0.52) / 0.18, 2)) * 0.044 * smoothstep(0.18, 0.36, p.t) * (1 - smoothstep(0.78, 0.96, p.t));
    const bolsterRidge = Math.exp(-Math.pow((ax - 0.82) / 0.17, 2)) * 0.068 * smoothstep(0.12, 0.3, p.t) * (1 - smoothstep(0.84, 0.99, p.t));
    const noseCowl = Math.exp(-Math.pow((p.t - 0.22) / 0.13, 2)) * 0.042 * (1 - ax * ax * 0.65);

    const edgeDrop = Math.pow(ax, 3.2) * (p.deckHeight * 0.58);
    return p.baseY + p.deckHeight + centerCrown + trough + bolsterRidge + noseCowl - edgeDrop;
  };

  const sledGeo = buildLoftedHullGeometry({
    zStations,
    radialSegments: 24,
    samplePoint: (_t, z, theta) => {
      const p = hydroProfile(z);
      const st = Math.sin(theta);
      const ct = Math.cos(theta);
      // Slight superellipse flare so side walls look crisp & sporty
      const sx = Math.sign(st) * Math.pow(Math.abs(st), 0.84);
      const x = sx * p.halfW;

      let y;
      if (ct >= 0) {
        const yTop = hydroTopY(z, x);
        const yEdge = p.baseY + p.deckHeight * 0.18;
        const topBlend = Math.pow(ct, 0.72);
        y = lerp(yEdge, yTop, topBlend);
      } else {
        // Flat channeled planing bottom with subtle twin concave flow channels
        const absCt = Math.abs(ct);
        const ax = Math.abs(sx);
        const yEdge = p.baseY + p.deckHeight * 0.18;
        const channel = Math.exp(-Math.pow((ax - 0.45) / 0.2, 2)) * 0.022 * smoothstep(0.18, 0.4, p.t);
        const centerKeel = Math.exp(-Math.pow(ax / 0.18, 2)) * 0.012;
        const botBlend = Math.pow(absCt, 0.55);
        y = lerp(yEdge, p.baseY - p.hullDepth, botBlend) + (channel - centerKeel) * absCt;
      }

      return { x, y, z };
    },
    capCenter: (t, z) => {
      const p = hydroProfile(z);
      return { x: 0, y: p.baseY + p.deckHeight * (t < 0.5 ? 0.42 : 0.35), z };
    },
  });

  const sledMesh = new THREE.Mesh(sledGeo, hullMat);
  hull.add(sledMesh);

  // Sculpted flared side bolster wings hugging the outer hull curves
  for (const side of [-1, 1]) {
    const bolsterPts = [];
    for (let i = 2; i <= 11; i++) {
      const z = zStations[i];
      const p = hydroProfile(z);
      const x = side * (p.halfW * 0.91 + 0.014);
      const y = hydroTopY(z, side * p.halfW * 0.82) - 0.012;
      bolsterPts.push(new THREE.Vector3(x, y, z));
    }
    const wingCurve = new THREE.CatmullRomCurve3(bolsterPts);
    const wingGeo = new THREE.TubeGeometry(wingCurve, 20, 0.056, 10, false);
    wingGeo.scale(1, 0.72, 1);
    const wingMesh = new THREE.Mesh(wingGeo, bolsterMat);
    hull.add(wingMesh);

    // Contrasting racing stripe sweeping along inner bolster ridge
    const stripeZ = zStations.slice(1, 13);
    const stripeGeo = buildSurfaceRibbonGeometry(
      stripeZ,
      (tt) => lerp(0.022, 0.044, Math.sin(tt * Math.PI)),
      (zz, xx) => hydroTopY(zz, xx),
      side * 0.21,
      0.012
    );
    hull.add(new THREE.Mesh(stripeGeo, accentMat));

    // Twin rear stabilizer skegs underneath planing tail
    const skegShape = new THREE.Shape();
    skegShape.moveTo(0, 0);
    skegShape.lineTo(0.24, 0);
    skegShape.quadraticCurveTo(0.28, -0.09, 0.16, -0.105);
    skegShape.lineTo(0.04, -0.085);
    skegShape.closePath();
    const skegGeo = new THREE.ExtrudeGeometry(skegShape, {
      depth: 0.018,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.003,
      bevelSegments: 2,
    });
    skegGeo.translate(0, 0, -0.009);
    skegGeo.rotateY(-Math.PI * 0.5);
    const skeg = new THREE.Mesh(skegGeo, trimMat);
    skeg.position.set(side * 0.22, 0.01, 0.16);
    hull.add(skeg);
  }

  // Secondary centerline nose-deflector racing stripe
  const noseStripeZ = [-0.88, -0.80, -0.70, -0.58, -0.46, -0.34];
  const noseStripeGeo = buildSurfaceRibbonGeometry(
    noseStripeZ,
    (tt) => lerp(0.032, 0.068, Math.sin(tt * Math.PI)),
    (zz, xx) => hydroTopY(zz, xx),
    0,
    0.011
  );
  hull.add(new THREE.Mesh(noseStripeGeo, bolsterMat));

  // Ribbed EVA chest traction pad sculpted to follow the deck curve
  const padZ = [-0.52, -0.40, -0.28, -0.16, -0.04, 0.08, 0.20, 0.30];
  const padGeo = buildSurfaceRibbonGeometry(
    padZ,
    (tt) => lerp(0.18, 0.245, Math.sin(clamp(tt * 0.9 + 0.1, 0, 1) * Math.PI)),
    (zz, xx) => hydroTopY(zz, xx),
    0,
    0.014
  );
  hull.add(new THREE.Mesh(padGeo, evaMat));

  for (let r = 0; r < 6; r++) {
    const rz = -0.42 + r * 0.125;
    const rw = lerp(0.32, 0.42, Math.sin((r / 5) * Math.PI));
    const rib = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.016, 0.042), r % 2 === 0 ? trimMat : evaMat);
    rib.position.set(0, hydroTopY(rz, 0) + 0.019, rz);
    hull.add(rib);
  }

  // Molded ergonomic front grab handles with dark rubber grips & accent collars
  for (const side of [-1, 1]) {
    const hx = side * 0.255;
    const baseZ = -0.58;
    const handleCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(hx - side * 0.04, hydroTopY(baseZ - 0.13, hx) - 0.01, baseZ - 0.13),
      new THREE.Vector3(hx, hydroTopY(baseZ - 0.08, hx) + 0.075, baseZ - 0.08),
      new THREE.Vector3(hx + side * 0.015, hydroTopY(baseZ + 0.08, hx) + 0.07, baseZ + 0.08),
      new THREE.Vector3(hx - side * 0.02, hydroTopY(baseZ + 0.13, hx) - 0.01, baseZ + 0.13),
    ]);
    const handleBar = new THREE.Mesh(new THREE.TubeGeometry(handleCurve, 14, 0.02, 8, false), trimMat);
    hull.add(handleBar);

    // Textured rubber grip sleeve on top span
    const gripSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.145, 10), evaMat);
    gripSleeve.rotation.x = Math.PI * 0.5;
    gripSleeve.position.set(hx + side * 0.008, hydroTopY(baseZ, hx) + 0.072, baseZ);
    hull.add(gripSleeve);

    for (const cz of [-0.075, 0.075]) {
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.022, 10), accentMat);
      collar.rotation.x = Math.PI * 0.5;
      collar.position.set(hx + side * 0.008, hydroTopY(baseZ, hx) + 0.072, baseZ + cz);
      hull.add(collar);
    }
  }

  // Upgraded prone swimmer with tinted goggles, detailed bent arms gripping handles
  const rider = createAthlete({
    wetsuitColor: palette.wetsuit,
    pfdColor: palette.pfd,
    helmetColor: palette.helmet,
    accentColor: palette.accent,
    trimColor: palette.trim,
    scale: 0.9,
    visorMode: 'goggles',
    showCarabiner: true,
    showHands: true,
    detailedArms: true,
  });
  rider.root.rotation.x = -Math.PI * 0.44;
  rider.root.position.set(0, 0.255, 0.23);
  rider.leftArm.rotation.set(-1.12, 0.06, -0.14);
  rider.rightArm.rotation.set(-1.12, -0.06, 0.14);
  if (rider.leftArm.userData.elbow) rider.leftArm.userData.elbow.rotation.x = -0.35;
  if (rider.rightArm.userData.elbow) rider.rightArm.userData.elbow.rotation.x = -0.35;
  hull.add(rider.root);

  // Sculpted split-blade performance swim fin geometry
  const buildSplitFin = () => {
    const finGroup = new THREE.Group();
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(-0.055, 0);
    bladeShape.lineTo(-0.095, 0.36);
    bladeShape.quadraticCurveTo(-0.075, 0.43, -0.018, 0.41);
    // Central split flex notch
    bladeShape.lineTo(-0.009, 0.18);
    bladeShape.lineTo(0.009, 0.18);
    bladeShape.lineTo(0.018, 0.41);
    bladeShape.quadraticCurveTo(0.075, 0.43, 0.095, 0.36);
    bladeShape.lineTo(0.055, 0);
    bladeShape.closePath();

    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.014,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.003,
      bevelSegments: 2,
    });
    bladeGeo.rotateX(Math.PI * 0.5);

    // Subtle hydrodynamic arch curve along blade length
    const pos = bladeGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const fz = pos.getZ(i);
      const arch = Math.pow(clamp(fz / 0.42, 0, 1), 1.7) * -0.04;
      pos.setY(i, pos.getY(i) + arch);
    }
    bladeGeo.computeVertexNormals();
    finGroup.add(new THREE.Mesh(bladeGeo, finMat));

    // Foot pocket + outer stiffening side rails
    const pocket = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.09, 5, 8), trimMat);
    pocket.rotation.x = Math.PI * 0.5;
    pocket.scale.set(1.02, 0.72, 1);
    pocket.position.set(0, 0.012, 0.02);
    finGroup.add(pocket);

    for (const sRail of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.022, 0.32), trimMat);
      rail.position.set(sRail * 0.078, -0.012, 0.18);
      rail.rotation.y = sRail * -0.11;
      rail.rotation.x = 0.09;
      finGroup.add(rail);
    }

    return finGroup;
  };

  // Articulated legs: thigh -> knee/shin guard -> calf -> split-blade fin
  const legs = [];
  for (const side of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.135, 0.175, 0.24);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.074, 0.24, 6, 10), wetsuitMat);
    thigh.rotation.x = Math.PI * 0.5;
    thigh.position.set(0, 0, 0.16);
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.01, 0.32);

    // Subtle contoured knee/shin guard
    const kneePad = new THREE.Mesh(new THREE.BoxGeometry(0.098, 0.045, 0.12), trimMat);
    kneePad.position.set(0, -0.046, 0.03);
    knee.add(kneePad);
    const kneeAccent = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.018, 0.055), accentMat);
    kneeAccent.position.set(0, -0.068, 0.025);
    knee.add(kneeAccent);

    const calf = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.26, 6, 10), wetsuitMat);
    calf.rotation.x = Math.PI * 0.5;
    calf.position.set(0, 0, 0.17);
    knee.add(calf);

    const finPivot = new THREE.Group();
    finPivot.position.set(0, -0.005, 0.34);
    finPivot.add(buildSplitFin());
    knee.add(finPivot);

    hip.add(knee);
    hull.add(hip);
    legs.push({ hip, knee, finPivot, side });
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
      const kickAmp = boost ? 0.44 : exhausted ? 0.15 : 0.25;

      // Bank visibly into strafes and dive slightly on Wave Dive
      const targetBank = strafeDir * 0.48 + (simState.roll || 0) * 0.26;
      bankAngle += (targetBank - bankAngle) * Math.min(1, clampedDt * 10);

      const targetDive = diving ? 1 : 0;
      diveFactor += (targetDive - diveFactor) * Math.min(1, clampedDt * 11);

      hull.rotation.z = -bankAngle;
      hull.rotation.x = -diveFactor * 0.28;
      hull.position.y = -diveFactor * 0.14;

      rider.upperBody.rotation.x = diveFactor * 0.24;

      for (const l of legs) {
        if (braking) {
          l.hip.rotation.y = l.side * 0.36;
          l.hip.rotation.x = -0.22;
          l.knee.rotation.x = -0.18;
          l.finPivot.rotation.x = -0.14;
        } else {
          l.hip.rotation.y = l.side * 0.05;
          const phase = kickPhase + (l.side === -1 ? 0 : Math.PI);
          const s = Math.sin(phase);
          const c = Math.cos(phase);
          l.hip.rotation.x = s * kickAmp;
          // Articulated knee & fin whip follow-through
          l.knee.rotation.x = Math.max(-0.08, c * kickAmp * 0.65);
          l.finPivot.rotation.x = c * kickAmp * 0.55;
        }
      }
    },
  };
}

/**
 * High-craft sculpted creek kayak:
 * - 18-station × 20-radial lofted BufferGeometry with flat planing hull, crisp chine rails,
 *   rockered upturned bow & stern, flared peaked deck crown, and clean rounded tips (r >= 0.015).
 * - Racing deck stripes, anodized grab loops, criss-cross bungee cords, contoured keyhole
 *   cockpit coaming, neoprene spray-skirt, and strapped stern rescue dry-bag.
 * - Upgraded seated kayaker with full-peak helmet, carabiner PFD, and feathered curved
 *   carbon double-bladed paddle.
 */
function createKayak(palette) {
  const group = new THREE.Group();
  const hull = new THREE.Group();
  group.add(hull);

  const hullMat = mat(palette.hullPrimary, palette.roughness, palette.metalness);
  const secondaryMat = mat(palette.hullSecondary, Math.max(0.18, palette.roughness - 0.03), palette.metalness + 0.04);
  const accentMat = mat(palette.accent, 0.24, 0.42);
  const anodizedMat = mat(palette.accent, 0.22, 0.72);
  const coamingMat = mat(palette.trim, 0.58, 0.14);
  const skirtMat = mat(shiftColor(palette.trim, 0.85), 0.82, 0.04);
  const bungeeMat = mat(0x16191e, 0.75, 0.08);
  const strapMat = mat(0x14171c, 0.65, 0.1);

  // 18 longitudinal stations from bow tip (-1.68) to stern tip (+1.64)
  const zStations = [
    -1.68, -1.58, -1.44, -1.26, -1.06, -0.85, -0.62, -0.40, -0.18,
    0.04, 0.26, 0.48, 0.70, 0.92, 1.12, 1.30, 1.46, 1.64,
  ];

  const kayakProfile = (z) => {
    const t = clamp((z - -1.68) / (1.64 - -1.68), 0, 1);

    // Classic high-volume creek boat rocker: high upturned bow, lower upturned stern
    const bowRocker = Math.pow(clamp(1 - t / 0.36, 0, 1), 2.1) * 0.25;
    const sternRocker = Math.pow(clamp((t - 0.68) / 0.32, 0, 1), 2.0) * 0.175;
    const keelY = 0.018 + bowRocker + sternRocker;

    // Teardrop creek beam (guaranteed >= 0.015 at tips to avoid degenerate normals)
    const bowShape = Math.pow(smoothstep(0, 0.42, t), 0.62);
    const sternShape = Math.pow(1 - smoothstep(0.52, 1, t), 0.58);
    const halfW = Math.max(0.015, 0.435 * bowShape * sternShape);

    // Freeboard & peaked deck crown height
    const tipFade = Math.max(0.015, Math.pow(smoothstep(0, 0.14, t), 0.5) * Math.pow(1 - smoothstep(0.86, 1, t), 0.5));
    const bowVol = Math.exp(-Math.pow((t - 0.30) / 0.19, 2)) * 0.075;
    const sternVol = Math.exp(-Math.pow((t - 0.70) / 0.18, 2)) * 0.042;
    const cockpitDip = -Math.exp(-Math.pow((t - 0.51) / 0.11, 2)) * 0.018;
    const deckPeak = Math.max(0.018, (0.265 + bowVol + sternVol + cockpitDip) * tipFade);

    // Lower chine depth beneath water line plane
    const bottomDrop = Math.max(0.015, 0.032 * tipFade);

    return { t, keelY, halfW, deckPeak, bottomDrop };
  };

  const kayakDeckY = (z, x) => {
    const p = kayakProfile(z);
    const ax = clamp(Math.abs(x) / Math.max(0.015, p.halfW), 0, 1);
    // Flared peaked crown shedding water cleanly toward the side rail
    const crown = Math.pow(1 - Math.pow(ax, 1.55), 0.78);
    return p.keelY + p.deckPeak * (0.28 + 0.72 * crown);
  };

  const hullGeo = buildLoftedHullGeometry({
    zStations,
    radialSegments: 20,
    samplePoint: (_t, z, theta) => {
      const p = kayakProfile(z);
      const st = Math.sin(theta);
      const ct = Math.cos(theta);

      if (ct >= -1e-6) {
        // Flared peaked upper deck crown
        const x = Math.sign(st) * Math.pow(Math.abs(st), 0.9) * p.halfW;
        const yEdge = p.keelY + p.deckPeak * 0.28;
        const yTop = kayakDeckY(z, x);
        const y = lerp(yEdge, yTop, Math.pow(Math.max(0, ct), 0.76));
        return { x, y, z };
      } else {
        // Flat high-performance planing hull with crisp carved chine rails
        const absCt = Math.abs(ct);
        const chineX = Math.sign(st) * Math.pow(Math.abs(st), 0.54) * p.halfW;
        const yEdge = p.keelY + p.deckPeak * 0.28;
        const yBottom = p.keelY - p.bottomDrop;
        // Sharp corner transition near the rail gives crisp planing chine catchlight
        const dropFactor = Math.pow(absCt, 0.34);
        return { x: chineX, y: lerp(yEdge, yBottom, dropFactor), z };
      }
    },
    capCenter: (t, z) => {
      const p = kayakProfile(z);
      return { x: 0, y: p.keelY + p.deckPeak * (t < 0.5 ? 0.52 : 0.48), z };
    },
  });

  hull.add(new THREE.Mesh(hullGeo, hullMat));

  // Center racing accent stripe over bow & stern deck
  const bowStripeZ = [-1.54, -1.40, -1.22, -1.02, -0.82, -0.62, -0.44, -0.30];
  hull.add(
    new THREE.Mesh(
      buildSurfaceRibbonGeometry(
        bowStripeZ,
        (tt) => lerp(0.02, 0.088, Math.sin(tt * Math.PI * 0.85)),
        (zz, xx) => kayakDeckY(zz, xx),
        0,
        0.009
      ),
      secondaryMat
    )
  );

  const sternStripeZ = [0.44, 0.62, 0.82, 1.04, 1.24, 1.42, 1.54];
  hull.add(
    new THREE.Mesh(
      buildSurfaceRibbonGeometry(
        sternStripeZ,
        (tt) => lerp(0.082, 0.02, tt),
        (zz, xx) => kayakDeckY(zz, xx),
        0,
        0.009
      ),
      secondaryMat
    )
  );

  // Sleek side accent sheerline flashes on port & starboard
  for (const side of [-1, 1]) {
    const flashPts = [];
    for (let i = 2; i <= 15; i++) {
      const z = zStations[i];
      const p = kayakProfile(z);
      flashPts.push(new THREE.Vector3(side * (p.halfW * 0.99 + 0.005), p.keelY + p.deckPeak * 0.28, z));
    }
    const flashCurve = new THREE.CatmullRomCurve3(flashPts);
    const flashMesh = new THREE.Mesh(new THREE.TubeGeometry(flashCurve, 22, 0.018, 6, false), accentMat);
    hull.add(flashMesh);
  }

  // Contoured raised keyhole cockpit coaming rim
  const coamingPts = [];
  const coamingSteps = 28;
  for (let i = 0; i < coamingSteps; i++) {
    const a = (i / coamingSteps) * Math.PI * 2;
    const zLocal = Math.cos(a);
    // Wider at knees (front -Z), slightly narrower behind hips (+Z)
    const widthScale = zLocal < 0 ? 0.26 : 0.24;
    const x = Math.sin(a) * widthScale;
    const z = 0.04 + zLocal * 0.42;
    const yBase = kayakDeckY(z, x * 0.85) + 0.032 + Math.max(0, -zLocal) * 0.015;
    coamingPts.push(new THREE.Vector3(x, yBase, z));
  }
  const coamingCurve = new THREE.CatmullRomCurve3(coamingPts, true);
  hull.add(new THREE.Mesh(new THREE.TubeGeometry(coamingCurve, 36, 0.032, 10, true), coamingMat));

  // Neoprene spray-skirt + bright front release grab loop
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.265, 0.068, 18), skirtMat);
  skirt.scale.set(0.98, 1, 1.54);
  skirt.position.set(0, kayakDeckY(0.04, 0) + 0.018, 0.04);
  hull.add(skirt);

  const releaseLoop = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.008, 6, 12), anodizedMat);
  releaseLoop.rotation.x = Math.PI * 0.35;
  releaseLoop.position.set(0, kayakDeckY(-0.36, 0) + 0.056, -0.37);
  hull.add(releaseLoop);

  // Anodized bow & stern grab loops
  const bowLoopZ = -1.52;
  const bowLoop = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.013, 8, 16, Math.PI), anodizedMat);
  bowLoop.position.set(0, kayakDeckY(bowLoopZ, 0) + 0.005, bowLoopZ);
  bowLoop.rotation.x = 0.25;
  hull.add(bowLoop);

  const sternLoopZ = 1.48;
  const sternLoop = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.013, 8, 16, Math.PI), anodizedMat);
  sternLoop.position.set(0, kayakDeckY(sternLoopZ, 0) + 0.005, sternLoopZ);
  sternLoop.rotation.x = -0.25;
  hull.add(sternLoop);

  // Criss-cross front deck bungee cords anchored by 4 rivets
  const deckAnchor = (x, z) => new THREE.Vector3(x, kayakDeckY(z, x) + 0.012, z);
  const fL1 = deckAnchor(-0.145, -1.04);
  const fR1 = deckAnchor(0.145, -1.04);
  const fL2 = deckAnchor(-0.195, -0.58);
  const fR2 = deckAnchor(0.195, -0.58);

  const addCord = (a, b) => {
    const mid = a.clone().lerp(b, 0.5);
    mid.y = Math.max(mid.y, kayakDeckY(mid.z, mid.x) + 0.016);
    const curve = new THREE.CatmullRomCurve3([a, mid, b]);
    hull.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.0075, 6, false), bungeeMat));
  };
  addCord(fL1, fR2);
  addCord(fR1, fL2);
  addCord(fL1, fR1);
  addCord(fL2, fR2);

  for (const pt of [fL1, fR1, fL2, fR2]) {
    const rivet = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.014, 8), coamingMat);
    rivet.position.copy(pt);
    hull.add(rivet);
  }

  // Stern rescue throw-bag / dry-bag strapped behind cockpit
  const bagZ = 0.72;
  const bagY = kayakDeckY(bagZ, 0) + 0.068;
  const dryBag = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.095, 0.34, 12), accentMat);
  dryBag.rotation.x = Math.PI * 0.5;
  dryBag.scale.set(1.12, 1, 0.72);
  dryBag.position.set(0, bagY, bagZ);
  hull.add(dryBag);

  const dryBagCap = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.032, 0.048), strapMat);
  dryBagCap.position.set(0, bagY + 0.01, bagZ - 0.16);
  hull.add(dryBagCap);

  for (const sz of [bagZ - 0.08, bagZ + 0.08]) {
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.009, 6, 16, Math.PI * 1.15), strapMat);
    strap.rotation.z = -Math.PI * 0.075;
    strap.scale.set(1.15, 0.75, 1);
    strap.position.set(0, bagY - 0.008, sz);
    hull.add(strap);
  }

  // Upgraded seated kayaker
  const paddler = createAthlete({
    wetsuitColor: palette.wetsuit,
    pfdColor: palette.pfd,
    helmetColor: palette.helmet,
    accentColor: palette.accent,
    trimColor: palette.trim,
    scale: 0.92,
    visorMode: 'full',
    showCarabiner: true,
    showHands: true,
    detailedArms: true,
  });
  paddler.root.position.set(0, kayakDeckY(0.04, 0) - 0.025, 0.05);
  hull.add(paddler.root);

  // Feathered curved carbon double-bladed paddle
  const paddlePivot = new THREE.Group();
  paddlePivot.position.set(0, 0.31, -0.28);
  paddlePivot.add(createDoublePaddle(palette.blade, palette.trim));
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
      paddlePivot.position.z = -0.28 - Math.abs(c) * 0.08;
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
 * Accepts an optional full skin object (`{ palette: {...} }`), a direct palette object, or `null`.
 * Local coordinates follow Three.js convention: -Z bow (forward), +Z stern, +X right, +Y up.
 */
export function createVehicleMesh(type, skin = null) {
  const palette = extractPalette(type, skin);
  switch (type) {
    case 'hydrospeed':
      return createHydrospeed(palette);
    case 'kayak':
      return createKayak(palette);
    case 'raft':
    default:
      return createRaft(palette);
  }
}
