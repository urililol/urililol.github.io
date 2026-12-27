import * as THREE from 'three';
import { ShipDefinition } from './ShipLayout';
import { ZONE_CATALOG } from './ZoneCatalog';
import { FogBankState, GraphicsQuality, ReefObstacle, ShipMetrics, ZoneId } from './types';

const OCEAN_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uWaveAmp;
  uniform float uScrollZ;
  varying float vHeight;
  varying vec2 vWorldXZ;
  varying vec3 vWorldPos;

  void main() {
    vec3 pos = position;
    vec2 w = vec2(pos.x, pos.z - uScrollZ);

    float wave1 = sin(w.x * 0.14 + uTime * 1.45) * cos(w.y * 0.11 + uTime * 1.15);
    float wave2 = sin(w.x * 0.27 - w.y * 0.22 + uTime * 2.1) * 0.45;
    float wave3 = cos(w.y * 0.36 + uTime * 1.85) * 0.28;
    float h = (wave1 + wave2 + wave3) * uWaveAmp;

    pos.y += h;
    vHeight = h;
    vWorldXZ = w;
    vec4 wp = modelMatrix * vec4(pos, 1.0);
    vWorldPos = wp.xyz;

    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const OCEAN_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uShallowColor;
  uniform vec3 uDeepColor;
  uniform vec3 uFoamColor;
  uniform float uWaveAmp;
  uniform float uTime;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uHullHalfW;
  uniform float uHullMinZ;
  uniform float uHullMaxZ;
  uniform float uBowStartZ;
  varying float vHeight;
  varying vec2 vWorldXZ;
  varying vec3 vWorldPos;

  float hullHalfWidthAt(float z) {
    if (z >= uBowStartZ) return uHullHalfW;
    float t = clamp((uBowStartZ - z) / max(0.2, uBowStartZ - uHullMinZ), 0.0, 1.0);
    return mix(uHullHalfW, 0.24, t);
  }

  void main() {
    // CRITICAL: cutout inside the ship hull footprint so the outer sea NEVER floods the dry hold!
    float hz = vWorldPos.z;
    float hx = abs(vWorldPos.x);
    float hw = hullHalfWidthAt(hz);
    if (hz > uHullMinZ && hz < uHullMaxZ && hx < hw) {
      discard;
    }

    float crest = smoothstep(uWaveAmp * 0.28, uWaveAmp * 1.05, vHeight);
    vec3 col = mix(uDeepColor, uShallowColor, clamp(0.35 + vHeight * 0.35, 0.0, 1.0));

    // Stylized banded foam lines on crests (PEAK vibe)
    float foamNoise = sin(vWorldXZ.x * 0.65 + uTime * 1.5) * cos(vWorldXZ.y * 0.55 - uTime * 1.2);
    float foam = smoothstep(0.55, 0.72, crest + foamNoise * 0.22);

    // Extra foam collar hugging the outside of the hull
    float dx = max(0.0, hx - hw);
    float dz = 0.0;
    if (hz < uHullMinZ) dz = uHullMinZ - hz;
    else if (hz > uHullMaxZ) dz = hz - uHullMaxZ;
    float distOutside = sqrt(dx * dx + dz * dz);
    float hullFoam = (1.0 - smoothstep(0.0, 1.15, distOutside)) *
                     (0.62 + 0.38 * sin(uTime * 4.5 + hz * 1.4 - hx * 2.0));

    col = mix(col, uFoamColor, clamp(foam * 0.85 + hullFoam * 0.72, 0.0, 0.92));

    // Distance fog matching scene
    float dist = gl_FragCoord.z / gl_FragCoord.w;
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

    gl_FragColor = vec4(col, 0.96);
  }
`;

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uTopColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uSunStrength;
  varying vec3 vDir;

  void main() {
    float grad = pow(clamp(vDir.y, 0.0, 1.0), 0.55);
    vec3 col = mix(uHorizonColor, uTopColor, grad);

    float sunDot = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);
    float halo = pow(sunDot, 12.0) * 0.35 * uSunStrength;
    float disc = smoothstep(0.994, 0.9975, sunDot) * uSunStrength;
    col += uSunColor * (halo + disc * 1.3);

    if (vDir.y < 0.0) {
      col = mix(uHorizonColor, uHorizonColor * 0.72, clamp(-vDir.y * 3.0, 0.0, 1.0));
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

export class OceanRenderer {
  public readonly worldPivot = new THREE.Group();
  private skyMesh: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  private oceanMesh: THREE.Mesh;
  private oceanMat: THREE.ShaderMaterial;
  private hullMaxZ = 6.08;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private clouds: THREE.Group[] = [];
  private seagulls: { group: THREE.Group; wingL: THREE.Mesh; wingR: THREE.Mesh; phase: number; radius: number; height: number }[] = [];
  private rainPoints: THREE.Points;
  private reefGroup = new THREE.Group();
  private reefMeshes = new Map<number, THREE.Group>();
  private islandGroup: THREE.Group;
  private lighthouseBeam: THREE.Mesh;
  private sternWakeStrips: THREE.Mesh[] = [];
  private windStreaks: THREE.Mesh[] = [];
  private scrollZ = 0;
  private elapsed = 0;
  private quality: GraphicsQuality = 'high';
  private fog = new THREE.FogExp2(0x9ce3f5, 0.0042);

  private cSunnyTop = new THREE.Color(0x2890e8);
  private cSunnyHor = new THREE.Color(0xa6e8ff);
  private cChoppyTop = new THREE.Color(0x4c718f);
  private cChoppyHor = new THREE.Color(0xc5d5dc);
  private cStormTop = new THREE.Color(0x1b293b);
  private cStormHor = new THREE.Color(0x3f5469);

  private cOceanSunnyDeep = new THREE.Color(0x0c7ea8);
  private cOceanSunnyShallow = new THREE.Color(0x1ec8c8);
  private cOceanStormDeep = new THREE.Color(0x0b2a42);
  private cOceanStormShallow = new THREE.Color(0x1f5f72);
  private targetZoneTop = new THREE.Color(0x2890e8);
  private targetZoneHor = new THREE.Color(0xa6e8ff);
  private targetZoneDeep = new THREE.Color(0x0c7ea8);
  private targetZoneShallow = new THREE.Color(0x1ec8c8);
  private targetZoneFoam = new THREE.Color(0xf4fcff);
  private currentFoam = new THREE.Color(0xf4fcff);
  private currentZoneId: ZoneId = 'costa';

  constructor(scene: THREE.Scene) {
    scene.fog = this.fog;
    scene.add(this.worldPivot);

    // Sky dome
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTopColor: { value: this.cSunnyTop.clone() },
        uHorizonColor: { value: this.cSunnyHor.clone() },
        uSunDir: { value: new THREE.Vector3(-0.35, 0.48, -0.8).normalize() },
        uSunColor: { value: new THREE.Color(0xfff5cc) },
        uSunStrength: { value: 1.0 },
      },
    });
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(260, 24, 16), this.skyMat);
    scene.add(this.skyMesh);

    // Lights
    this.hemiLight = new THREE.HemisphereLight(0xbbeeff, 0x2f5e6e, 1.15);
    scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff4d6, 1.85);
    this.sunLight.position.set(-18, 28, -24);
    scene.add(this.sunLight);

    const fillLight = new THREE.DirectionalLight(0x9bd2ff, 0.55);
    fillLight.position.set(16, 12, 22);
    scene.add(fillLight);

    // Ocean mesh — dense subdivisions near center for smooth hull cutout & foam
    this.oceanMat = new THREE.ShaderMaterial({
      vertexShader: OCEAN_VERTEX_SHADER,
      fragmentShader: OCEAN_FRAGMENT_SHADER,
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uWaveAmp: { value: 0.36 },
        uScrollZ: { value: 0 },
        uShallowColor: { value: this.cOceanSunnyShallow.clone() },
        uDeepColor: { value: this.cOceanSunnyDeep.clone() },
        uFoamColor: { value: new THREE.Color(0xf4fcff) },
        uFogColor: { value: this.cSunnyHor.clone() },
        uFogDensity: { value: 0.0042 },
        uHullHalfW: { value: 2.86 },
        uHullMinZ: { value: -8.45 },
        uHullMaxZ: { value: 6.08 },
        uBowStartZ: { value: -6.05 },
      },
    });
    const oceanGeo = new THREE.PlaneGeometry(540, 540, 84, 84);
    oceanGeo.rotateX(-Math.PI / 2);
    this.oceanMesh = new THREE.Mesh(oceanGeo, this.oceanMat);
    this.oceanMesh.position.y = 0.62;
    this.worldPivot.add(this.oceanMesh);

    // Stern wake trails strictly BEHIND the boat (z > 6.4) so nothing clips into the hold!
    const wakeMat = new THREE.MeshBasicMaterial({
      color: 0xf4fcff,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    for (let i = 0; i < 6; i++) {
      const w = 1.6 + i * 0.85;
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.3), wakeMat.clone());
      strip.rotation.x = -Math.PI / 2;
      strip.position.set(0, 0.72, 7.2 + i * 2.4);
      this.worldPivot.add(strip);
      this.sternWakeStrips.push(strip);
    }

    this.createClouds();
    this.createSeagulls();
    this.createWindStreaks();
    this.worldPivot.add(this.reefGroup);

    const { group, beam } = this.createLighthouseIsland();
    this.islandGroup = group;
    this.lighthouseBeam = beam;
    this.islandGroup.visible = false;
    this.worldPivot.add(this.islandGroup);

    this.rainPoints = this.createRain();
    scene.add(this.rainPoints);
  }

  private createClouds(): void {
    const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
    for (let i = 0; i < 16; i++) {
      const g = new THREE.Group();
      const puffs = 3 + (i % 3);
      for (let p = 0; p < puffs; p++) {
        const s = 4.5 + Math.random() * 4.5;
        const m = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 0), cloudMat);
        m.scale.set(1.3, 0.62, 1.0);
        m.position.set((p - puffs / 2) * 5.2, Math.random() * 2.2, (Math.random() - 0.5) * 3.5);
        g.add(m);
      }
      g.position.set((Math.random() - 0.5) * 210, 34 + Math.random() * 26, (Math.random() - 0.5) * 220);
      this.clouds.push(g);
      this.worldPivot.add(g);
    }
  }

  private createSeagulls(): void {
    const mat = new THREE.MeshLambertMaterial({ color: 0xfffef8, flatShading: true });
    const beakMat = new THREE.MeshLambertMaterial({ color: 0xffaa33 });
    for (let i = 0; i < 6; i++) {
      const group = new THREE.Group();
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.65, 5), mat);
      body.rotation.x = Math.PI / 2;
      group.add(body);
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.22, 4), beakMat);
      beak.rotation.x = -Math.PI / 2;
      beak.position.z = -0.36;
      group.add(beak);
      const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.05, 0.28), mat);
      wingL.position.set(-0.45, 0.02, 0);
      group.add(wingL);
      const wingR = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.05, 0.28), mat);
      wingR.position.set(0.45, 0.02, 0);
      group.add(wingR);
      this.worldPivot.add(group);
      this.seagulls.push({
        group,
        wingL,
        wingR,
        phase: Math.random() * Math.PI * 2,
        radius: 10 + Math.random() * 14,
        height: 11 + Math.random() * 7,
      });
    }
  }

  private createWindStreaks(): void {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xf4fcff,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 3.6 + Math.random() * 2.4), mat);
      m.position.set(
        (Math.random() - 0.5) * 32,
        5.5 + Math.random() * 7.5,
        (Math.random() - 0.5) * 36,
      );
      this.worldPivot.add(m);
      this.windStreaks.push(m);
    }
  }

  private createRain(): THREE.Points {
    const count = 900;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 44;
      positions[i * 3 + 1] = Math.random() * 24;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 44;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xd9f0ff,
      size: 0.18,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    return new THREE.Points(geo, mat);
  }

  private createLighthouseIsland(): { group: THREE.Group; beam: THREE.Mesh } {
    const group = new THREE.Group();

    const sand = new THREE.Mesh(
      new THREE.CylinderGeometry(18, 26, 4.5, 10),
      new THREE.MeshLambertMaterial({ color: 0xf4d28b, flatShading: true }),
    );
    sand.position.y = 1.6;
    group.add(sand);

    const grass = new THREE.Mesh(
      new THREE.ConeGeometry(16, 9, 9),
      new THREE.MeshLambertMaterial({ color: 0x45b864, flatShading: true }),
    );
    grass.position.y = 6.2;
    group.add(grass);

    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x7a4e2d, flatShading: true });
    const leafMat = new THREE.MeshLambertMaterial({ color: 0x268247, flatShading: true });
    const treePos = [
      [-8, 3.8, 5],
      [9, 3.5, 4],
      [-5, 5.2, -5],
      [7, 4.6, -4],
    ];
    for (const [tx, ty, tz] of treePos) {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.55, 2.2, 6), trunkMat);
      t.position.set(tx, ty, tz);
      group.add(t);
      const l = new THREE.Mesh(new THREE.ConeGeometry(2.1, 5.0, 6), leafMat);
      l.position.set(tx, ty + 3.0, tz);
      group.add(l);
    }

    const whiteMat = new THREE.MeshLambertMaterial({ color: 0xfbf8f1, flatShading: true });
    const redMat = new THREE.MeshLambertMaterial({ color: 0xe64833, flatShading: true });
    for (let i = 0; i < 4; i++) {
      const seg = new THREE.Mesh(
        new THREE.CylinderGeometry(2.5 - i * 0.25, 2.75 - i * 0.25, 3.4, 10),
        i % 2 === 0 ? whiteMat : redMat,
      );
      seg.position.y = 9.0 + i * 3.4;
      group.add(seg);
    }

    const lantern = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 1.5, 2.2, 8),
      new THREE.MeshBasicMaterial({ color: 0xfff099 }),
    );
    lantern.position.y = 22.8;
    group.add(lantern);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.0, 2.6, 8), redMat);
    roof.position.y = 25.2;
    group.add(roof);

    const beamGeo = new THREE.ConeGeometry(6.5, 48, 12, 1, true);
    beamGeo.translate(0, -24, 0);
    beamGeo.rotateZ(Math.PI / 2);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfff2a6,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
      fog: false,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.y = 22.8;
    group.add(beam);

    return { group, beam };
  }

  setShipHull(def: ShipDefinition): void {
    this.oceanMat.uniforms.uHullHalfW.value = def.hullHalfW;
    this.oceanMat.uniforms.uHullMinZ.value = def.hullMinZ;
    this.oceanMat.uniforms.uHullMaxZ.value = def.hullMaxZ;
    this.oceanMat.uniforms.uBowStartZ.value = def.bowStartZ;
    this.oceanMesh.position.y = def.oceanY;
    this.hullMaxZ = def.hullMaxZ;
    this.sternWakeStrips.forEach((s) => {
      s.position.y = def.oceanY + 0.1;
    });
  }

  setQuality(quality: GraphicsQuality): void {
    this.quality = quality;
  }

  private createReefMesh(reef: ReefObstacle, zoneId: ZoneId): THREE.Group {
    const g = new THREE.Group();
    const zd = ZONE_CATALOG[zoneId] || ZONE_CATALOG.costa;
    const foamMat = new THREE.MeshBasicMaterial({ color: zd.foamColor, transparent: true, opacity: 0.68, depthWrite: false });

    if (reef.kind === 'shipwreck') {
      const woodMat = new THREE.MeshLambertMaterial({ color: 0x5f3c22, flatShading: true });
      const sailMat = new THREE.MeshLambertMaterial({ color: 0xdccbb0, flatShading: true, side: THREE.DoubleSide });
      const hull = new THREE.Mesh(new THREE.BoxGeometry(reef.radius * 1.4, 2.2, reef.radius * 2.2), woodMat);
      hull.position.y = 0.6;
      hull.rotation.set(0.28, reef.seed, -0.35);
      g.add(hull);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 5.2, 6), woodMat);
      mast.position.set(0.3, 2.8, 0.1);
      mast.rotation.z = -0.38;
      g.add(mast);
      const tornSail = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.8), sailMat);
      tornSail.position.set(0.95, 3.6, 0.2);
      tornSail.rotation.set(0.15, reef.seed, -0.32);
      g.add(tornSail);
    } else if (reef.kind === 'sea_mine') {
      const ironMat = new THREE.MeshLambertMaterial({ color: 0x2a3138, flatShading: true });
      const redMat = new THREE.MeshLambertMaterial({ color: 0xe64833, flatShading: true });
      const glowMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
      const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(reef.radius * 0.62, 0), ironMat);
      ball.position.y = 1.15;
      g.add(ball);
      const band = new THREE.Mesh(new THREE.TorusGeometry(reef.radius * 0.62, 0.12, 6, 12), redMat);
      band.rotation.x = Math.PI / 2;
      band.position.y = 1.15;
      g.add(band);
      for (const [sx, sy, sz] of [
        [1, 0.3, 0], [-1, 0.3, 0], [0, 0.3, 1], [0, 0.3, -1],
        [0.7, 0.85, 0.7], [-0.7, 0.85, -0.7], [0, 1.1, 0],
      ]) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.78, 5), redMat);
        spike.position.set(sx * reef.radius * 0.55, 1.15 + sy * reef.radius * 0.52, sz * reef.radius * 0.55);
        spike.lookAt(sx * 6, 1.15 + sy * 6, sz * 6);
        spike.rotateX(Math.PI / 2);
        g.add(spike);
      }
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.24, 6, 6), glowMat);
      beacon.position.y = 1.15 + reef.radius * 0.82;
      g.add(beacon);
    } else if (reef.kind === 'iceberg') {
      const iceColor = zoneId === 'abisal' ? 0x62f2ff : 0xc8f4ff;
      const iceMat = new THREE.MeshLambertMaterial({ color: iceColor, flatShading: true });
      const peak = new THREE.Mesh(new THREE.ConeGeometry(reef.radius * 0.95, reef.height * 1.18, 6), iceMat);
      peak.position.y = reef.height * 0.52;
      peak.rotation.y = reef.seed;
      g.add(peak);
      const sub = new THREE.Mesh(new THREE.ConeGeometry(reef.radius * 0.65, reef.height * 0.7, 5), iceMat);
      sub.position.set(reef.radius * 0.62, reef.height * 0.28, 0.4);
      sub.rotation.z = -0.2;
      g.add(sub);
    } else if (reef.kind === 'whirlpool') {
      const swirlMat = new THREE.MeshBasicMaterial({
        color: zoneId === 'abisal' ? 0x4ef5ff : 0x6be8f5,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      });
      for (let i = 0; i < 3; i++) {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(reef.radius * (0.35 + i * 0.34), reef.radius * (0.5 + i * 0.34), 16, 1, 0, Math.PI * 1.55),
          swirlMat,
        );
        ring.rotation.x = -Math.PI / 2;
        ring.rotation.z = i * 1.8;
        ring.position.y = 0.85 + i * 0.03;
        g.add(ring);
      }
      const eye = new THREE.Mesh(
        new THREE.CircleGeometry(reef.radius * 0.38, 12),
        new THREE.MeshBasicMaterial({ color: 0x062033, transparent: true, opacity: 0.9 }),
      );
      eye.rotation.x = -Math.PI / 2;
      eye.position.y = 0.8;
      g.add(eye);
      return g;
    } else if (reef.kind === 'buoy_wreck') {
      const redMat = new THREE.MeshLambertMaterial({ color: 0xd93829, flatShading: true });
      const whiteMat = new THREE.MeshLambertMaterial({ color: 0xfff8e7, flatShading: true });
      const lanternMat = new THREE.MeshBasicMaterial({ color: 0xffe066 });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.15, 1.2, 8), redMat);
      base.position.y = 0.65;
      base.rotation.z = 0.22;
      g.add(base);
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.75, 2.8, 6), whiteMat);
      tower.position.set(-0.2, 2.3, 0);
      tower.rotation.z = 0.22;
      g.add(tower);
      const light = new THREE.Mesh(new THREE.SphereGeometry(0.32, 7, 7), lanternMat);
      light.position.set(-0.55, 3.85, 0);
      g.add(light);
    } else {
      const rockMat = new THREE.MeshLambertMaterial({ color: zd.reefColor, flatShading: true });
      const mossMat = new THREE.MeshLambertMaterial({ color: zd.mossColor, flatShading: true });
      const main = new THREE.Mesh(new THREE.DodecahedronGeometry(reef.radius, 0), rockMat);
      main.scale.set(1.0, reef.height / reef.radius, 0.9);
      main.position.y = reef.height * 0.42;
      main.rotation.set(reef.seed, reef.seed * 0.7, 0);
      g.add(main);
      const side = new THREE.Mesh(new THREE.ConeGeometry(reef.radius * 0.65, reef.height * 0.85, 6), mossMat);
      side.position.set(reef.radius * 0.55, reef.height * 0.25, reef.radius * 0.3);
      g.add(side);
    }

    const foam = new THREE.Mesh(new THREE.RingGeometry(reef.radius * 0.9, reef.radius * 1.45, 12), foamMat);
    foam.rotation.x = -Math.PI / 2;
    foam.position.y = 0.82;
    g.add(foam);

    return g;
  }

  update(
    dt: number,
    ship: ShipMetrics,
    reefs: ReefObstacle[],
    isTitle: boolean,
    fogBank?: FogBankState,
    usingBinoculars = false,
  ): void {
    this.elapsed += dt;
    this.scrollZ += ship.speed * dt * 1.65;

    const tiltStrength = isTitle ? 0.8 : 1.0;
    this.worldPivot.rotation.z = -ship.shipRoll * tiltStrength;
    this.worldPivot.rotation.x = -ship.shipPitch * tiltStrength;
    this.worldPivot.position.y = Math.sin(this.elapsed * 1.5) * (0.08 + ship.weatherIntensity * 0.22);

    this.oceanMat.uniforms.uTime.value = this.elapsed;
    this.oceanMat.uniforms.uScrollZ.value = this.scrollZ;
    this.oceanMat.uniforms.uWaveAmp.value = 0.3 + ship.weatherIntensity * 0.68;

    // Animated wake strips strictly trailing aft of stern transom
    this.sternWakeStrips.forEach((strip, i) => {
      const cycle = ((this.elapsed * 1.2 + i * 0.28) % 1.6) / 1.6;
      strip.position.z = this.hullMaxZ + 0.72 + cycle * 14.5;
      strip.scale.set(1.0 + cycle * 1.15, 1.0 + cycle * 0.3, 1);
      const m = strip.material as THREE.MeshBasicMaterial;
      m.opacity = (1 - cycle) * 0.58;
    });

    const wi = ship.weatherIntensity;
    const zone = ZONE_CATALOG[ship.zoneId] || ZONE_CATALOG.costa;
    if (this.currentZoneId !== ship.zoneId) {
      this.currentZoneId = ship.zoneId;
      // Clear stale reefs from previous zone palette
      for (const [, mesh] of this.reefMeshes) {
        this.reefGroup.remove(mesh);
      }
      this.reefMeshes.clear();
    }

    const topCol = this.skyMat.uniforms.uTopColor.value as THREE.Color;
    const horCol = this.skyMat.uniforms.uHorizonColor.value as THREE.Color;

    // Blend zone base palette smoothly with weather intensity
    this.targetZoneTop.setHex(zone.skyTop);
    this.targetZoneHor.setHex(zone.skyHorizon);
    this.targetZoneDeep.setHex(zone.oceanDeep);
    this.targetZoneShallow.setHex(zone.oceanShallow);
    this.targetZoneFoam.setHex(zone.foamColor);

    if (!isTitle && ship.zoneId !== 'costa') {
      const stormPull = Math.max(0, (wi - 0.55) * 0.55);
      this.targetZoneTop.lerp(this.cStormTop, stormPull * 0.5);
      this.targetZoneHor.lerp(this.cStormHor, stormPull * 0.5);
    } else if (wi < 0.5) {
      const t = wi / 0.5;
      this.targetZoneTop.copy(this.cSunnyTop).lerp(this.cChoppyTop, t);
      this.targetZoneHor.copy(this.cSunnyHor).lerp(this.cChoppyHor, t);
    } else {
      const t = (wi - 0.5) / 0.5;
      this.targetZoneTop.copy(this.cChoppyTop).lerp(this.cStormTop, t);
      this.targetZoneHor.copy(this.cChoppyHor).lerp(this.cStormHor, t);
    }

    const blend = Math.min(1, dt * 2.5);
    topCol.lerp(this.targetZoneTop, blend);
    horCol.lerp(this.targetZoneHor, blend);
    this.currentFoam.lerp(this.targetZoneFoam, blend);

    if (ship.lightningFlash > 0.01) {
      const f = ship.lightningFlash * 0.75;
      topCol.lerp(new THREE.Color(0xeef6ff), f);
      horCol.lerp(new THREE.Color(0xffffff), f);
    }

    this.fog.color.copy(horCol);
    const bankInt = fogBank?.intensity || 0;
    const baseFog = zone.fogDensity + wi * 0.0042;
    if (bankInt > 0.02 && !isTitle) {
      if (usingBinoculars) {
        // Binoculars pierce through the thick fog bank so the lookout can guide the helmsman!
        this.fog.density = Math.min(0.0072, baseFog);
      } else {
        this.fog.color.lerp(new THREE.Color(0xd5e4ea), bankInt * 0.85);
        horCol.lerp(new THREE.Color(0xd5e4ea), bankInt * 0.72);
        this.fog.density = Math.min(0.032, baseFog + bankInt * 0.022);
      }
    } else {
      this.fog.density = baseFog;
    }
    this.oceanMat.uniforms.uFogColor.value.copy(this.fog.color);
    this.oceanMat.uniforms.uFogDensity.value = this.fog.density;

    const deepCol = this.oceanMat.uniforms.uDeepColor.value as THREE.Color;
    const shallowCol = this.oceanMat.uniforms.uShallowColor.value as THREE.Color;
    if (!isTitle && ship.zoneId !== 'costa') {
      deepCol.lerp(this.targetZoneDeep, blend);
      shallowCol.lerp(this.targetZoneShallow, blend);
    } else {
      deepCol.copy(this.cOceanSunnyDeep).lerp(this.cOceanStormDeep, wi);
      shallowCol.copy(this.cOceanSunnyShallow).lerp(this.cOceanStormShallow, wi);
    }
    (this.oceanMat.uniforms.uFoamColor.value as THREE.Color).copy(this.currentFoam);

    this.skyMat.uniforms.uSunStrength.value =
      ship.zoneId === 'abisal' ? 0.08 : Math.max(0.05, (1.0 - wi * 0.85) * (zone.sunIntensity / 1.85));
    const targetSun = Math.max(0.28, zone.sunIntensity - wi * 0.35) + ship.lightningFlash * 2.2;
    const targetHemi = Math.max(0.25, zone.hemiIntensity - wi * 0.18) + ship.lightningFlash * 0.8;
    this.sunLight.intensity += (targetSun - this.sunLight.intensity) * blend;
    this.hemiLight.intensity += (targetHemi - this.hemiLight.intensity) * blend;

    for (const c of this.clouds) {
      c.position.z += ship.speed * dt * 0.75;
      c.position.x -= ship.helmAngle * dt * 1.8;
      if (c.position.z > 125) c.position.z = -125;
      if (c.position.x > 115) c.position.x = -115;
      if (c.position.x < -115) c.position.x = 115;
    }

    for (const g of this.seagulls) {
      g.group.visible = wi < 0.72;
      const a = this.elapsed * 0.55 + g.phase;
      g.group.position.set(
        Math.cos(a) * g.radius - ship.lateralOffset * 0.15,
        g.height + Math.sin(a * 2.0) * 1.2,
        Math.sin(a) * g.radius * 0.8 - 6,
      );
      g.group.rotation.y = -a;
      const flap = Math.sin(this.elapsed * 8.0 + g.phase) * 0.45;
      g.wingL.rotation.z = flap;
      g.wingR.rotation.z = -flap;
    }

    // Stylized 3D wind streaks moving in windAngle so wind direction reads effortlessly!
    const wYaw = ship.windAngle * 0.85;
    const wSpeed = 12 + ship.weatherIntensity * 10;
    const wx = Math.sin(wYaw);
    const wz = Math.cos(wYaw);
    for (const s of this.windStreaks) {
      s.rotation.y = wYaw;
      s.position.x += wx * wSpeed * dt;
      s.position.z += wz * wSpeed * dt;
      if (s.position.z > 20 || s.position.x > 18 || s.position.x < -18) {
        s.position.set((Math.random() - 0.5) * 26 - wx * 12, 5.2 + Math.random() * 7.5, -18 + Math.random() * 6);
      }
    }

    const rainMat = this.rainPoints.material as THREE.PointsMaterial;
    const rainStrength = Math.max(zone.rainBase, (wi - 0.38) * 1.05);
    const rainQualityMult = this.quality === 'low' ? 0.35 : this.quality === 'medium' ? 0.7 : 1.0;
    rainMat.opacity = isTitle ? 0 : Math.min(0.82, rainStrength * rainQualityMult);
    this.rainPoints.visible = rainMat.opacity > 0.02;
    if (this.rainPoints.visible) {
      const attr = this.rainPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i++) {
        let y = attr.getY(i) - dt * 26;
        let z = attr.getZ(i) + dt * 6;
        if (y < 0) y = 24;
        if (z > 22) z = -22;
        attr.setY(i, y);
        attr.setZ(i, z);
      }
      attr.needsUpdate = true;
    }

    const activeIds = new Set<number>();
    for (const r of reefs) {
      activeIds.add(r.id);
      let m = this.reefMeshes.get(r.id);
      if (!m) {
        m = this.createReefMesh(r, ship.zoneId);
        this.reefGroup.add(m);
        this.reefMeshes.set(r.id, m);
      }
      // Smooth emergence from distant horizon fog (zero pop-in!)
      const emerge = Math.max(0, Math.min(1, (r.z - -248) / 68));
      const riseY = r.kind === 'whirlpool' ? 0 : -(1 - emerge) * 3.8;
      const scale = r.kind === 'whirlpool' ? 0.55 + emerge * 0.45 : 0.45 + emerge * 0.55;
      m.position.set(r.x - ship.lateralOffset, riseY, r.z);
      m.scale.setScalar(scale);

      if (r.kind === 'whirlpool') {
        m.rotation.y += dt * 2.2;
      } else if (r.kind === 'sea_mine' || r.kind === 'buoy_wreck') {
        m.position.y += Math.sin(this.elapsed * 2.4 + r.seed) * 0.25;
        m.rotation.z = Math.sin(this.elapsed * 1.8 + r.seed) * 0.14;
      }
    }
    for (const [id, mesh] of this.reefMeshes) {
      if (!activeIds.has(id)) {
        this.reefGroup.remove(mesh);
        this.reefMeshes.delete(id);
      }
    }

    const remaining = ship.totalDistance - ship.distance;
    if (!isTitle && remaining < 390) {
      this.islandGroup.visible = true;
      const distZ = -Math.max(22, remaining * 0.42);
      this.islandGroup.position.set(-ship.lateralOffset * 0.35, 0, distZ);
      this.lighthouseBeam.rotation.y += dt * 1.1;
    } else {
      this.islandGroup.visible = false;
    }
  }
}
