import * as THREE from 'three';
import { getProceduralTextures } from './ProceduralTextures.js';

function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
    return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
}

function seededRand(seed) {
    let x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
}

const BIOME_ROCK_COLORS = {
    mediterranean: 0x9c8b70,
    prepyrenees: 0x8e8a7d,
    pyrenees: 0x6f757e,
    alpine: 0x626974,
    canyon: 0x9c6b49
};

const BIOME_MOSS_STRENGTH = {
    mediterranean: 0.28,
    prepyrenees: 0.44,
    pyrenees: 0.52,
    alpine: 0.34,
    canyon: 0.16
};

/**
 * Applies vertex colors for darkened wet waterline bases and subtle top moss caps.
 */
function applyRockVertexColors(geo, {
    wetColor = 0x3b4449,
    midColor = 0xffffff,
    mossColor = 0x608044,
    mossStrength = 0.42,
    wetThreshold = 0.3,
    mossThreshold = 0.42
} = {}) {
    if (!geo.attributes.normal) {
        geo.computeVertexNormals();
    }
    geo.computeBoundingBox();
    const bb = geo.boundingBox;
    const yMin = bb ? bb.min.y : -1;
    const yMax = bb ? bb.max.y : 1;
    const ySpan = Math.max(0.001, yMax - yMin);

    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;
    const colors = new Float32Array(pos.count * 3);

    const cMid = new THREE.Color(midColor);
    const cWet = new THREE.Color(wetColor);
    const cMoss = new THREE.Color(mossColor);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
        const py = pos.getY(i);
        const ny = norm ? norm.getY(i) : 0.5;
        const yNorm = clamp((py - yMin) / ySpan, 0, 1);

        tmp.copy(cMid);

        if (yNorm < wetThreshold) {
            const w = 1 - smoothstep(0.0, wetThreshold, yNorm);
            tmp.lerp(cWet, w * 0.85);
        }

        if (mossStrength > 0 && ny > 0.32 && yNorm > mossThreshold) {
            const m = smoothstep(mossThreshold, 0.92, yNorm) * smoothstep(0.32, 0.82, ny) * mossStrength;
            tmp.lerp(cMoss, m);
        }

        colors[i * 3] = tmp.r;
        colors[i * 3 + 1] = tmp.g;
        colors[i * 3 + 2] = tmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geo;
}

function createDisplacedRockGeometry(radius, seed, colorOpts) {
    const geo = new THREE.IcosahedronGeometry(radius, 1);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        const n = 0.78 + 0.38 * Math.sin(vx * 2.1 + seed) * Math.cos(vz * 1.9 - seed * 0.7)
            + 0.14 * Math.cos(vy * 3.3 + seed * 1.3);
        pos.setXYZ(i, vx * n, vy * (0.85 + 0.25 * n), vz * n);
    }
    geo.computeVertexNormals();
    applyRockVertexColors(geo, colorOpts);
    return geo;
}

function createDisplacedBoxGeometry(w, h, d, segX, segY, segZ, amp, seed, colorOpts) {
    const geo = new THREE.BoxGeometry(w, h, d, segX, segY, segZ);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        const n = Math.sin(vx * 1.7 + seed) * Math.cos(vz * 1.5 - seed * 0.8) * 0.65
            + Math.sin(vy * 2.4 + seed * 1.4) * 0.35;
        pos.setXYZ(i, vx + n * amp, vy + n * amp * 0.45, vz + n * amp);
    }
    geo.computeVertexNormals();
    applyRockVertexColors(geo, colorOpts);
    return geo;
}

function createDisplacedCylinderGeometry(rTop, rBot, height, radSeg, hSeg, amp, seed, colorOpts) {
    const geo = new THREE.CylinderGeometry(rTop, rBot, height, radSeg, hSeg);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        const ang = Math.atan2(vz, vx);
        const n = 1.0 + amp * (Math.sin(ang * 3.0 + vy * 0.9 + seed) * 0.6 + Math.cos(vy * 1.7 - seed) * 0.4);
        pos.setXYZ(i, vx * n, vy, vz * n);
    }
    geo.computeVertexNormals();
    applyRockVertexColors(geo, colorOpts);
    return geo;
}

function createWakeFoamTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 128, 128);

    const cx = 64;
    const cy = 44;
    const grad = ctx.createRadialGradient(cx, cy, 18, cx, cy, 52);
    grad.addColorStop(0.0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.45, 'rgba(240,250,255,0.85)');
    grad.addColorStop(0.75, 'rgba(220,245,255,0.45)');
    grad.addColorStop(1.0, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);

    ctx.strokeStyle = 'rgba(245, 252, 255, 0.72)';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 18, cy + 8);
    ctx.lineTo(cx - 42, 120);
    ctx.moveTo(cx + 18, cy + 8);
    ctx.lineTo(cx + 42, 120);
    ctx.stroke();

    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
}

function createEddySwirlTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 128, 128);

    const cx = 64;
    const cy = 64;
    for (let arm = 0; arm < 3; arm++) {
        const baseAngle = (arm * Math.PI * 2) / 3;
        ctx.beginPath();
        for (let t = 0; t <= 42; t++) {
            const frac = t / 42;
            const r = 10 + frac * 48;
            const a = baseAngle + frac * Math.PI * 1.9;
            const x = cx + Math.cos(a) * r;
            const y = cy + Math.sin(a) * r;
            if (t === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = 'rgba(215, 248, 255, 0.78)';
        ctx.lineWidth = 4.5;
        ctx.lineCap = 'round';
        ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
}

function createChevronTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 128, 128);

    for (const yBase of [36, 98]) {
        ctx.strokeStyle = 'rgba(180, 248, 255, 0.72)';
        ctx.lineWidth = 8;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(22, yBase + 22);
        ctx.lineTo(64, yBase - 14);
        ctx.lineTo(106, yBase + 22);
        ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    return tex;
}

function createStripedPoleTexture(colorHex) {
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    for (let i = 0; i < 6; i++) {
        ctx.fillStyle = i % 2 === 0 ? colorHex : '#ffffff';
        ctx.fillRect(0, (i * 128) / 6, 32, 128 / 6 + 1);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
}

function createGateBadgeTexture(numberText, isPassed) {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 128, 128);

    ctx.beginPath();
    ctx.arc(64, 64, 54, 0, Math.PI * 2);
    ctx.fillStyle = isPassed ? '#ffd700' : '#ffffff';
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = isPassed ? '#ff9900' : '#1b7f4b';
    ctx.stroke();

    ctx.fillStyle = isPassed ? '#3d2500' : '#112233';
    ctx.font = 'bold 58px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(numberText), 64, 66);

    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
}

function createSenyeraBannerTexture(label) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');

    for (let i = 0; i < 9; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#fcdd09' : '#da121a';
        ctx.fillRect(0, (i * 128) / 9, 512, 128 / 9 + 1);
    }

    ctx.fillStyle = 'rgba(15, 24, 38, 0.88)';
    ctx.fillRect(106, 20, 300, 88);
    ctx.strokeStyle = '#fcdd09';
    ctx.lineWidth = 4;
    ctx.strokeRect(106, 20, 300, 88);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 50px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 256, 66);

    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
}

const FOAM_SHADER_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const WATERFALL_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
varying vec2 vUv;

float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

void main() {
    float flow = vUv.y + uTime * 2.4;
    float streak = noise(vec2(vUv.x * 16.0, flow * 5.5)) * 0.65
                 + noise(vec2(vUv.x * 32.0, flow * 11.0)) * 0.35;
    float edgeFade = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
    float foam = smoothstep(0.22, 0.72, streak + 0.25);
    vec3 col = mix(vec3(0.55, 0.88, 0.96), vec3(0.97, 0.99, 1.0), foam);
    float alpha = edgeFade * mix(0.65, 0.96, foam);
    gl_FragColor = vec4(col, alpha);
}
`;

const HOLE_ROLLER_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
varying vec2 vUv;

float hash(vec2 p) {
    return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453);
}
float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

void main() {
    float roll = vUv.y - uTime * 2.8;
    float n = noise(vec2(vUv.x * 12.0, roll * 7.0)) * 0.65 + noise(vec2(vUv.x * 24.0, roll * 14.0)) * 0.35;
    float edgeFade = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
    float foam = smoothstep(0.25, 0.72, n + 0.18);
    vec3 col = mix(vec3(0.42, 0.82, 0.92), vec3(0.98, 1.0, 1.0), foam);
    gl_FragColor = vec4(col, edgeFade * mix(0.55, 0.94, foam));
}
`;

const SPEED_TONGUE_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
varying vec2 vUv;

float hash(vec2 p) {
    return fract(sin(dot(p, vec2(91.7, 217.3))) * 43758.5453);
}
float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

void main() {
    float flow = vUv.y + uTime * 3.6;
    float centerDist = abs(vUv.x - 0.5) * 2.0;
    float edgeFade = (1.0 - smoothstep(0.55, 1.0, centerDist))
                   * smoothstep(0.0, 0.15, vUv.y) * smoothstep(1.0, 0.85, vUv.y);
    float streak = noise(vec2(vUv.x * 14.0, flow * 7.5)) * 0.65
                 + noise(vec2(vUv.x * 28.0, flow * 15.0)) * 0.35;
    float chevron = smoothstep(0.3, 0.95, sin((vUv.y - centerDist * 0.25 + uTime * 2.4) * 22.0) * 0.5 + 0.5);
    float glow = clamp(streak * 0.75 + chevron * 0.45 + (1.0 - centerDist) * 0.28, 0.0, 1.0);
    vec3 col = mix(vec3(0.06, 0.78, 0.98), vec3(0.85, 0.99, 1.0), smoothstep(0.42, 0.88, glow));
    gl_FragColor = vec4(col, edgeFade * mix(0.45, 0.92, glow));
}
`;

const WHIRLPOOL_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uSpin;
varying vec2 vUv;

void main() {
    vec2 p = vUv - vec2(0.5);
    float r = length(p) * 2.0;
    if (r > 1.0) discard;
    float ang = atan(p.y, p.x);

    float spiral = sin(ang * 4.0 + r * 15.0 - uTime * uSpin * 5.2) * 0.5 + 0.5;
    float spiralFine = sin(ang * 7.0 + r * 24.0 - uTime * uSpin * 7.5) * 0.5 + 0.5;
    float foam = smoothstep(0.42, 0.88, spiral * 0.65 + spiralFine * 0.35) * smoothstep(0.10, 0.36, r);
    float outerFade = 1.0 - smoothstep(0.76, 1.0, r);
    float eyeDark = 1.0 - smoothstep(0.05, 0.34, r);

    vec3 coreCol = vec3(0.015, 0.07, 0.12);
    vec3 swirlCol = mix(vec3(0.06, 0.38, 0.52), vec3(0.92, 0.98, 1.0), foam);
    vec3 col = mix(swirlCol, coreCol, eyeDark * 0.92);
    float alpha = outerFade * mix(0.68, 0.96, max(foam, eyeDark));
    gl_FragColor = vec4(col, alpha);
}
`;

const UNDERCUT_DANGER_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uSide;
varying vec2 vUv;

float hash(vec2 p) {
    return fract(sin(dot(p, vec2(63.1, 197.7))) * 43758.5453);
}
float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

void main() {
    float pullX = vUv.x - uSide * uTime * 1.4;
    float flowY = vUv.y + uTime * 2.2;
    float n = noise(vec2(pullX * 9.0, flowY * 6.5)) * 0.65 + noise(vec2(pullX * 18.0, flowY * 13.0)) * 0.35;
    float edgeFade = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x)
                   * smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.86, vUv.y);
    float streak = smoothstep(0.32, 0.78, n + 0.15);
    float pulse = 0.78 + 0.22 * sin(uTime * 5.2 + vUv.y * 8.0);
    vec3 col = mix(vec3(1.0, 0.58, 0.12), vec3(0.98, 0.99, 1.0), smoothstep(0.55, 0.9, streak));
    gl_FragColor = vec4(col, edgeFade * streak * 0.85 * pulse);
}
`;

/**
 * Renders all obstacle types (7 classic + 6 new), lateral current flow ribbons, and Start/Finish Catalan banners.
 * @param {object} level
 * @param {import('./RiverSpline.js').RiverSpline} spline
 */
export function buildObstacles(level, spline) {
    const group = new THREE.Group();
    group.name = 'ObstaclesGroup';

    const biome = level?.biome && BIOME_ROCK_COLORS[level.biome] ? level.biome : 'pyrenees';
    const mossStrength = BIOME_MOSS_STRENGTH[biome] ?? 0.38;

    let procTex = null;
    try {
        if (typeof getProceduralTextures === 'function') {
            procTex = getProceduralTextures(biome);
        }
    } catch {
        procTex = null;
    }

    const rockAlbedo = procTex?.rockAlbedo || procTex?.[biome]?.rockAlbedo || null;
    const rockNormal = procTex?.rockNormal || procTex?.[biome]?.rockNormal || null;

    const rockBaseTint = rockAlbedo
        ? new THREE.Color(BIOME_ROCK_COLORS[biome]).lerp(new THREE.Color(0xffffff), 0.52)
        : new THREE.Color(BIOME_ROCK_COLORS[biome]);

    const rockMat = new THREE.MeshStandardMaterial({
        color: rockBaseTint,
        map: rockAlbedo || null,
        normalMap: rockNormal || null,
        normalScale: rockNormal ? new THREE.Vector2(0.85, 0.85) : undefined,
        roughness: 0.86,
        metalness: 0.05,
        vertexColors: true,
        flatShading: true
    });

    const masonryTint = rockAlbedo
        ? new THREE.Color(0x9b9485).lerp(new THREE.Color(0xffffff), 0.42)
        : new THREE.Color(0x888175);

    const masonryMat = new THREE.MeshStandardMaterial({
        color: masonryTint,
        map: rockAlbedo || null,
        normalMap: rockNormal || null,
        normalScale: rockNormal ? new THREE.Vector2(0.95, 0.95) : undefined,
        roughness: 0.9,
        metalness: 0.04,
        vertexColors: true,
        flatShading: true
    });

    const darkWetRockMat = new THREE.MeshStandardMaterial({
        color: 0x21292e,
        map: rockAlbedo || null,
        normalMap: rockNormal || null,
        normalScale: rockNormal ? new THREE.Vector2(0.9, 0.9) : undefined,
        roughness: 0.55,
        metalness: 0.06,
        vertexColors: true,
        flatShading: true
    });

    const submergedRockMat = new THREE.MeshStandardMaterial({
        color: 0x26353a,
        map: rockAlbedo || null,
        normalMap: rockNormal || null,
        roughness: 0.65,
        metalness: 0.05,
        flatShading: true
    });

    const woodMat = new THREE.MeshStandardMaterial({
        color: 0x5c422c,
        roughness: 0.92,
        metalness: 0.02
    });
    const wireMat = new THREE.MeshBasicMaterial({ color: 0x2a2f36 });
    const postMat = new THREE.MeshStandardMaterial({ color: 0x4b525c, roughness: 0.7, metalness: 0.4 });
    const redPoleMat = new THREE.MeshStandardMaterial({ map: createStripedPoleTexture('#d62828'), roughness: 0.45 });
    const greenPoleMat = new THREE.MeshStandardMaterial({ map: createStripedPoleTexture('#1b8a4b'), roughness: 0.45 });

    const wakeTex = createWakeFoamTexture();
    const wakeMat = new THREE.MeshBasicMaterial({
        map: wakeTex,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
        side: THREE.DoubleSide
    });

    const eddyTex = createEddySwirlTexture();
    const eddyMat = new THREE.MeshBasicMaterial({
        map: eddyTex,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
        side: THREE.DoubleSide
    });

    const sharedTime = { value: 0 };

    const waterfallMat = new THREE.ShaderMaterial({
        uniforms: { uTime: sharedTime },
        vertexShader: FOAM_SHADER_VERTEX,
        fragmentShader: WATERFALL_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide
    });

    const holeRollerMat = new THREE.ShaderMaterial({
        uniforms: { uTime: sharedTime },
        vertexShader: FOAM_SHADER_VERTEX,
        fragmentShader: HOLE_ROLLER_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide
    });

    const speedTongueMat = new THREE.ShaderMaterial({
        uniforms: { uTime: sharedTime },
        vertexShader: FOAM_SHADER_VERTEX,
        fragmentShader: SPEED_TONGUE_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide
    });

    const standingWaveMat = new THREE.MeshStandardMaterial({
        color: 0x1893b0,
        emissive: 0x052c38,
        emissiveIntensity: 0.45,
        roughness: 0.25,
        metalness: 0.08,
        transparent: true,
        opacity: 0.86,
        side: THREE.DoubleSide
    });

    const animatedWakes = [];
    const animatedBoils = [];
    const animatedEddies = [];
    const animatedWhirlpools = [];
    const animatedWaveTrains = [];
    const animatedRockslides = [];
    const animatedCurrents = [];
    const gates = [];

    const obstacles = Array.isArray(level?.obstacles) ? level.obstacles : [];
    const _basis = new THREE.Matrix4();

    function makeRiverQuaternion(sample) {
        // Local +X = right, +Y = up, +Z = -tangent (so local -Z points downstream along tangent)
        _basis.makeBasis(sample.right, sample.up, sample.tangent.clone().negate());
        return new THREE.Quaternion().setFromRotationMatrix(_basis);
    }

    const rockColorOpts = { mossStrength };
    let gateSeq = 0;

    for (let i = 0; i < obstacles.length; i++) {
        const obs = obstacles[i];
        if (!obs || !Number.isFinite(obs.s)) continue;

        const sample = spline.sampleAtS(obs.s);
        const d = obs.d || 0;
        const basePos = sample.pos.clone().addScaledVector(sample.right, d);
        const riverQuat = makeRiverQuaternion(sample);

        if (obs.type === 'boulder') {
            const radius = Math.max(0.5, obs.radius || 1.4);
            const height = Math.max(0.5, obs.height || radius * 1.15);
            const rockGeo = createDisplacedRockGeometry(radius, i * 1.7 + obs.s * 0.1, rockColorOpts);
            const rock = new THREE.Mesh(rockGeo, rockMat);
            rock.position.set(basePos.x, basePos.y + height * 0.28, basePos.z);
            rock.scale.set(1.0, height / Math.max(0.4, radius * 1.4), 1.0);
            rock.rotation.set(seededRand(i + 1) * 0.4, seededRand(i + 2) * Math.PI * 2, seededRand(i + 3) * 0.4);
            rock.castShadow = true;
            rock.receiveShadow = true;
            group.add(rock);

            const wakeW = radius * 3.4;
            const wakeL = radius * 4.4;
            const wakeGeo = new THREE.PlaneGeometry(wakeW, wakeL);
            wakeGeo.rotateX(-Math.PI * 0.5);
            const wake = new THREE.Mesh(wakeGeo, wakeMat);
            wake.position.copy(basePos).addScaledVector(sample.tangent, radius * 0.65);
            wake.position.y += 0.06;
            wake.quaternion.copy(riverQuat);
            wake.renderOrder = 2;
            group.add(wake);
            animatedWakes.push({ mesh: wake, phase: i * 0.85, baseScale: 1.0 });

        } else if (obs.type === 'submerged_rock') {
            const radius = Math.max(0.5, obs.radius || 1.3);
            const height = Math.max(0.4, obs.height || 0.9);
            const rockGeo = createDisplacedRockGeometry(radius, i * 2.3 + 5.0, { mossStrength: 0 });
            const rock = new THREE.Mesh(rockGeo, submergedRockMat);
            rock.position.set(basePos.x, basePos.y - Math.max(0.24, height * 0.35), basePos.z);
            rock.scale.set(1.05, 0.55, 1.05);
            rock.rotation.y = seededRand(i + 9) * Math.PI * 2;
            rock.renderOrder = 0;
            group.add(rock);

            const boilGeo = new THREE.CircleGeometry(radius * 1.55, 20);
            boilGeo.rotateX(-Math.PI * 0.5);
            const boil = new THREE.Mesh(boilGeo, eddyMat);
            boil.position.set(basePos.x, basePos.y + 0.06, basePos.z);
            boil.renderOrder = 2;
            group.add(boil);
            animatedBoils.push({ mesh: boil, phase: i * 1.1 });

        } else if (obs.type === 'hole') {
            const radius = Math.max(1.0, obs.radius || 2.2);
            const rollerWidth = radius * 2.3;

            const rollerGeo = new THREE.CylinderGeometry(0.48, 0.48, rollerWidth, 14, 1, true);
            rollerGeo.rotateZ(Math.PI * 0.5);
            const roller = new THREE.Mesh(rollerGeo, holeRollerMat);
            roller.position.set(basePos.x, basePos.y + 0.14, basePos.z);
            roller.quaternion.copy(riverQuat);
            roller.renderOrder = 2;
            group.add(roller);

            const apronGeo = new THREE.PlaneGeometry(rollerWidth * 1.1, radius * 2.2);
            apronGeo.rotateX(-Math.PI * 0.5);
            const apron = new THREE.Mesh(apronGeo, holeRollerMat);
            apron.position.copy(basePos).addScaledVector(sample.tangent, radius * 0.45);
            apron.position.y += 0.06;
            apron.quaternion.copy(riverQuat);
            apron.renderOrder = 2;
            group.add(apron);

        } else if (obs.type === 'eddy') {
            const radius = Math.max(1.2, obs.radius || 2.8);
            const swirlGeo = new THREE.CircleGeometry(radius, 24);
            swirlGeo.rotateX(-Math.PI * 0.5);
            const swirl = new THREE.Mesh(swirlGeo, eddyMat);
            swirl.position.set(basePos.x, basePos.y + 0.055, basePos.z);
            swirl.renderOrder = 2;
            group.add(swirl);
            const spinDir = (obs.spin ?? 1) >= 0 ? 1 : -1;
            const spinSpeed = clamp(Math.abs(obs.spin || 1.5), 0.7, 3.5) * spinDir;
            animatedEddies.push({ mesh: swirl, spinSpeed });

        } else if (obs.type === 'ledge') {
            const ledgeW = Math.max(3.0, obs.width || sample.width * 0.6);
            const dropH = Math.max(0.6, obs.dropHeight || 1.6);

            const numBlocks = Math.max(3, Math.round(ledgeW / 2.2));
            for (let b = 0; b < numBlocks; b++) {
                const frac = (b / Math.max(1, numBlocks - 1)) - 0.5;
                const bPos = basePos.clone().addScaledVector(sample.right, frac * ledgeW * 0.88);
                const slabGeo = createDisplacedRockGeometry(1.15, i * 7 + b * 3.1, rockColorOpts);
                const slab = new THREE.Mesh(slabGeo, rockMat);
                slab.position.set(bPos.x, bPos.y + 0.15, bPos.z);
                slab.scale.set(1.25, 0.55, 0.9);
                slab.quaternion.copy(riverQuat);
                slab.castShadow = true;
                slab.receiveShadow = true;
                group.add(slab);
            }

            const sheetH = Math.max(1.2, dropH * 1.25);
            const sheetGeo = new THREE.PlaneGeometry(ledgeW, sheetH, 1, 4);
            const sPos = sheetGeo.attributes.position;
            for (let v = 0; v < sPos.count; v++) {
                const py = sPos.getY(v);
                const tTop = (py + sheetH * 0.5) / sheetH;
                sPos.setZ(v, (1 - tTop) * -0.95);
            }
            sheetGeo.computeVertexNormals();
            const sheet = new THREE.Mesh(sheetGeo, waterfallMat);
            sheet.position.copy(basePos).addScaledVector(sample.tangent, 0.65);
            sheet.position.y += 0.25 - dropH * 0.35;
            sheet.quaternion.copy(riverQuat);
            sheet.renderOrder = 2;
            group.add(sheet);

            const mistGeo = new THREE.PlaneGeometry(ledgeW * 1.15, 2.8);
            mistGeo.rotateX(-Math.PI * 0.5);
            const mist = new THREE.Mesh(mistGeo, holeRollerMat);
            mist.position.copy(basePos).addScaledVector(sample.tangent, 1.5);
            mist.position.y += 0.08 - dropH * 0.35;
            mist.quaternion.copy(riverQuat);
            mist.renderOrder = 2;
            group.add(mist);

        } else if (obs.type === 'strainer') {
            const len = Math.max(2.5, obs.length || 6.0);
            const angle = Number.isFinite(obs.angle) ? obs.angle : 0.4;

            const strainerGroup = new THREE.Group();
            strainerGroup.position.set(basePos.x, basePos.y + 0.22, basePos.z);
            strainerGroup.quaternion.copy(riverQuat);
            strainerGroup.rotateY(angle);

            const trunkGeo = new THREE.CylinderGeometry(0.18, 0.32, len, 7);
            trunkGeo.rotateZ(Math.PI * 0.5);
            const trunk = new THREE.Mesh(trunkGeo, woodMat);
            trunk.castShadow = true;
            trunk.receiveShadow = true;
            strainerGroup.add(trunk);

            for (let b = 0; b < 5; b++) {
                const bx = -len * 0.36 + (b / 4) * len * 0.72;
                const bLen = 1.0 + seededRand(i * 11 + b) * 1.4;
                const brGeo = new THREE.CylinderGeometry(0.04, 0.11, bLen, 5);
                const br = new THREE.Mesh(brGeo, woodMat);
                br.position.set(bx, 0.18, (b % 2 === 0 ? 1 : -1) * bLen * 0.32);
                br.rotation.x = (b % 2 === 0 ? 1 : -1) * (0.55 + seededRand(i + b * 3) * 0.45);
                br.rotation.z = (seededRand(i + b * 5) - 0.5) * 0.7;
                br.castShadow = true;
                strainerGroup.add(br);
            }

            group.add(strainerGroup);

        } else if (obs.type === 'rock_arch') {
            const gapWidth = Math.max(3.2, obs.gapWidth || obs.width || 4.5);
            const pillarRadius = Math.max(0.9, obs.pillarRadius || obs.radius || 1.2);
            const archHeight = Math.max(4.8, obs.archHeight || obs.height || 6.4);
            const pillarOffset = gapWidth * 0.5 + pillarRadius;

            const archGroup = new THREE.Group();
            archGroup.position.copy(basePos);
            archGroup.quaternion.copy(riverQuat);

            for (const side of [-1, 1]) {
                const px = side * pillarOffset;

                // Towering displaced canyon pillar
                const pillarGeo = createDisplacedCylinderGeometry(
                    pillarRadius * 0.76,
                    pillarRadius * 1.18,
                    archHeight + 1.8,
                    10,
                    6,
                    0.22,
                    i * 3.1 + side * 7.3,
                    { mossStrength: mossStrength * 0.9, wetThreshold: 0.28, mossThreshold: 0.65 }
                );
                const pillar = new THREE.Mesh(pillarGeo, rockMat);
                pillar.position.set(px, archHeight * 0.5 - 0.4, 0);
                pillar.castShadow = true;
                pillar.receiveShadow = true;
                archGroup.add(pillar);

                // Waterline rock buttress
                const baseGeo = createDisplacedRockGeometry(pillarRadius * 1.1, i * 5.7 + side, rockColorOpts);
                const baseRock = new THREE.Mesh(baseGeo, rockMat);
                baseRock.position.set(px, 0.35, 0);
                baseRock.scale.set(1.15, 0.75, 1.25);
                baseRock.castShadow = true;
                baseRock.receiveShadow = true;
                archGroup.add(baseRock);

                // Whitewater foam collar around pillar
                const pWakeGeo = new THREE.PlaneGeometry(pillarRadius * 3.2, pillarRadius * 4.0);
                pWakeGeo.rotateX(-Math.PI * 0.5);
                const pWake = new THREE.Mesh(pWakeGeo, wakeMat);
                pWake.position.set(px, 0.06, -pillarRadius * 0.65);
                pWake.renderOrder = 2;
                archGroup.add(pWake);
                animatedWakes.push({ mesh: pWake, phase: i * 1.1 + side, baseScale: 1.0 });
            }

            // Sculpted stone arch spanning overhead between the two pillars
            const archSteps = 11;
            for (let a = 0; a < archSteps; a++) {
                const u = a / (archSteps - 1);
                const theta = u * Math.PI;
                const ax = -Math.cos(theta) * pillarOffset;
                const ay = archHeight * 0.78 + Math.sin(theta) * (archHeight * 0.38);
                const segW = (pillarOffset * 2.15) / archSteps;
                const segH = (a === 5 ? 1.75 : 1.45) + seededRand(i * 19 + a) * 0.35;
                const segD = pillarRadius * 1.45;
                const stoneGeo = createDisplacedBoxGeometry(
                    segW * 1.35,
                    segH,
                    segD,
                    2,
                    2,
                    2,
                    0.22,
                    i * 13 + a * 2.9,
                    { mossStrength: mossStrength * 1.15, wetThreshold: 0.0, mossThreshold: 0.4 }
                );
                const stone = new THREE.Mesh(stoneGeo, rockMat);
                stone.position.set(ax, ay, 0);
                stone.rotation.z = Math.cos(theta) * -0.58;
                stone.castShadow = true;
                stone.receiveShadow = true;
                archGroup.add(stone);
            }

            // Bright glowing-cyan foaming speed tongue between pillars
            const tongueGeo = new THREE.PlaneGeometry(gapWidth * 0.88, 13.5);
            tongueGeo.rotateX(-Math.PI * 0.5);
            const tongue = new THREE.Mesh(tongueGeo, speedTongueMat);
            tongue.position.set(0, 0.09, -1.0);
            tongue.renderOrder = 2;
            archGroup.add(tongue);

            group.add(archGroup);

        } else if (obs.type === 'whirlpool') {
            const radius = Math.max(2.0, obs.radius || 3.6);
            const spinDir = (obs.spin ?? (d >= 0 ? 1 : -1)) >= 0 ? 1 : -1;
            const spinSpeed = clamp(Math.abs(obs.spin || 2.1), 1.0, 4.0) * spinDir;

            const whirlGroup = new THREE.Group();
            whirlGroup.position.set(basePos.x, basePos.y + 0.03, basePos.z);
            whirlGroup.quaternion.copy(riverQuat);

            // Dark recessed vortex funnel cone
            const funnelGeo = new THREE.CylinderGeometry(radius * 0.9, radius * 0.14, 1.35, 28, 6, true);
            const fPos = funnelGeo.attributes.position;
            for (let v = 0; v < fPos.count; v++) {
                const py = fPos.getY(v);
                const t = clamp((py + 0.675) / 1.35, 0, 1);
                const flare = 0.25 + 0.75 * Math.pow(t, 0.65);
                fPos.setX(v, fPos.getX(v) * flare * 1.12);
                fPos.setZ(v, fPos.getZ(v) * flare * 1.12);
            }
            funnelGeo.computeVertexNormals();
            const funnelMat = new THREE.MeshStandardMaterial({
                color: 0x052233,
                roughness: 0.28,
                metalness: 0.1,
                transparent: true,
                opacity: 0.92,
                side: THREE.DoubleSide
            });
            const funnel = new THREE.Mesh(funnelGeo, funnelMat);
            funnel.position.y = -0.64;
            whirlGroup.add(funnel);

            const abyssGeo = new THREE.CircleGeometry(radius * 0.22, 16);
            abyssGeo.rotateX(-Math.PI * 0.5);
            const abyssMat = new THREE.MeshBasicMaterial({ color: 0x020b12, side: THREE.DoubleSide });
            const abyss = new THREE.Mesh(abyssGeo, abyssMat);
            abyss.position.y = -1.26;
            whirlGroup.add(abyss);

            // Custom spiral shader surface disc
            const spiralMat = new THREE.ShaderMaterial({
                uniforms: {
                    uTime: sharedTime,
                    uSpin: { value: spinDir }
                },
                vertexShader: FOAM_SHADER_VERTEX,
                fragmentShader: WHIRLPOOL_FRAGMENT_SHADER,
                transparent: true,
                depthWrite: false,
                side: THREE.DoubleSide
            });
            const outerDiscGeo = new THREE.CircleGeometry(radius * 1.08, 32);
            outerDiscGeo.rotateX(-Math.PI * 0.5);
            const outerDisc = new THREE.Mesh(outerDiscGeo, spiralMat);
            outerDisc.position.y = 0.04;
            outerDisc.renderOrder = 2;
            whirlGroup.add(outerDisc);

            // Multi-ring spinning whitewater vortex layers
            const midRingGeo = new THREE.RingGeometry(radius * 0.22, radius * 0.78, 28);
            midRingGeo.rotateX(-Math.PI * 0.5);
            const midRing = new THREE.Mesh(midRingGeo, eddyMat);
            midRing.position.y = 0.06;
            midRing.renderOrder = 2;
            whirlGroup.add(midRing);

            const innerRingGeo = new THREE.CircleGeometry(radius * 0.48, 24);
            innerRingGeo.rotateX(-Math.PI * 0.5);
            const innerRing = new THREE.Mesh(innerRingGeo, eddyMat);
            innerRing.position.y = -0.18;
            innerRing.renderOrder = 2;
            whirlGroup.add(innerRing);

            group.add(whirlGroup);
            animatedWhirlpools.push({
                midRing,
                innerRing,
                funnel,
                spinSpeed
            });

        } else if (obs.type === 'wave_train') {
            const waveWidth = Math.max(3.5, obs.width || 9.0);
            const waveCount = clamp(Math.round(obs.waveCount || 4), 3, 4);
            const totalLen = Math.min(22.0, Math.max(8.5, (obs.length || 18.0) * 0.72));
            const spacing = totalLen / waveCount;
            const waveHeight = clamp(obs.waveHeight || obs.height || obs.amplitude || 1.15, 0.7, 2.0);

            for (let w = 0; w < waveCount; w++) {
                const crestS = clamp(
                    obs.s + (w - (waveCount - 1) * 0.5) * spacing,
                    spline.sMin,
                    spline.sMax
                );
                const wSample = spline.sampleAtS(crestS);
                const wPos = wSample.pos.clone().addScaledVector(wSample.right, d);
                const wQuat = makeRiverQuaternion(wSample);

                const crestGroup = new THREE.Group();
                crestGroup.position.copy(wPos);
                crestGroup.quaternion.copy(wQuat);

                // Curved 3D standing wave body
                const waveGeo = new THREE.PlaneGeometry(waveWidth, 2.7, 18, 8);
                waveGeo.rotateX(-Math.PI * 0.5);
                const wPosAttr = waveGeo.attributes.position;
                for (let v = 0; v < wPosAttr.count; v++) {
                    const vx = wPosAttr.getX(v);
                    const vz = wPosAttr.getZ(v);
                    const latFrac = clamp(vx / (waveWidth * 0.5), -1, 1);
                    const latMask = Math.max(0, 1 - latFrac * latFrac);
                    const longFrac = clamp((vz + 1.35) / 2.7, 0, 1);
                    const ridge = Math.pow(Math.sin(longFrac * Math.PI), 1.5);
                    const bowCurve = (1 - latMask) * 0.45;
                    wPosAttr.setY(v, ridge * latMask * waveHeight);
                    wPosAttr.setZ(v, vz + bowCurve);
                }
                waveGeo.computeVertexNormals();

                const waveMesh = new THREE.Mesh(waveGeo, standingWaveMat);
                waveMesh.position.y = 0.02;
                crestGroup.add(waveMesh);

                // Frothy white curling crest cap
                const capGeo = new THREE.CylinderGeometry(0.24, 0.34, waveWidth * 0.88, 10, 10, true);
                capGeo.rotateZ(Math.PI * 0.5);
                const cAttr = capGeo.attributes.position;
                for (let v = 0; v < cAttr.count; v++) {
                    const cx = cAttr.getX(v);
                    const latFrac = clamp(cx / (waveWidth * 0.44), -1, 1);
                    const latMask = Math.max(0, 1 - latFrac * latFrac);
                    cAttr.setY(v, cAttr.getY(v) + latMask * waveHeight * 0.92);
                    cAttr.setZ(v, cAttr.getZ(v) + (1 - latMask) * 0.42);
                }
                capGeo.computeVertexNormals();
                const capMesh = new THREE.Mesh(capGeo, holeRollerMat);
                capMesh.position.y = 0.08;
                capMesh.renderOrder = 2;
                crestGroup.add(capMesh);

                group.add(crestGroup);
                animatedWaveTrains.push({
                    group: crestGroup,
                    baseY: wPos.y,
                    amp: waveHeight * 0.24,
                    phase: i * 0.85 + w * 1.15
                });
            }

        } else if (obs.type === 'rockslide') {
            const side = (obs.side === -1 || obs.side === 1) ? obs.side : (d >= 0 ? 1 : -1);
            const radius = Math.max(1.0, obs.radius || 1.5);
            const halfW = sample.width * 0.5;

            const startPos = sample.pos.clone().addScaledVector(sample.right, side * (halfW + 14));
            startPos.y += 16;

            const targetPos = sample.pos.clone().addScaledVector(sample.right, d);

            // Cluster of perched cliff boulders that tumble together
            const cluster = new THREE.Group();
            cluster.position.copy(startPos);

            const mainGeo = createDisplacedRockGeometry(radius, i * 3.7 + 1.1, rockColorOpts);
            const mainRock = new THREE.Mesh(mainGeo, rockMat);
            mainRock.castShadow = true;
            mainRock.receiveShadow = true;
            cluster.add(mainRock);

            for (let k = 0; k < 3; k++) {
                const subR = radius * (0.42 + seededRand(i * 17 + k) * 0.22);
                const subGeo = createDisplacedRockGeometry(subR, i * 9 + k * 4.3, rockColorOpts);
                const subRock = new THREE.Mesh(subGeo, rockMat);
                const ang = (k / 3) * Math.PI * 2 + i;
                subRock.position.set(
                    Math.cos(ang) * radius * 0.85,
                    (k - 1) * radius * 0.25,
                    Math.sin(ang) * radius * 0.85
                );
                subRock.castShadow = true;
                subRock.receiveShadow = true;
                cluster.add(subRock);
            }
            group.add(cluster);

            // Landing warning foam ring in the water at (obs.s, obs.d)
            const warnGroup = new THREE.Group();
            warnGroup.position.set(targetPos.x, targetPos.y + 0.07, targetPos.z);
            warnGroup.quaternion.copy(riverQuat);

            const warnGeo = new THREE.RingGeometry(radius * 0.95, radius * 1.4, 28);
            warnGeo.rotateX(-Math.PI * 0.5);
            const warnMat = new THREE.MeshBasicMaterial({
                color: 0xffa62b,
                transparent: true,
                opacity: 0.78,
                depthWrite: false,
                side: THREE.DoubleSide
            });
            const warnRing = new THREE.Mesh(warnGeo, warnMat);
            warnRing.renderOrder = 2;
            warnGroup.add(warnRing);

            const splashGeo = new THREE.PlaneGeometry(radius * 3.6, radius * 4.2);
            splashGeo.rotateX(-Math.PI * 0.5);
            const splashRing = new THREE.Mesh(splashGeo, wakeMat);
            splashRing.position.z = -radius * 0.45;
            splashRing.renderOrder = 2;
            warnGroup.add(splashRing);

            group.add(warnGroup);
            animatedRockslides.push({
                obsIndex: i,
                cluster,
                startPos,
                targetPos,
                radius,
                side,
                warnRing,
                warnMat,
                splashRing,
                phase: i * 1.25
            });

        } else if (obs.type === 'weir_broken') {
            const breachD = Number.isFinite(obs.breachD) ? obs.breachD : d;
            const breachWidth = Math.max(2.6, obs.breachWidth || obs.width || 4.8);
            const dropH = Math.max(0.8, obs.dropHeight || 1.7);
            const halfW = sample.width * 0.5 + 2.4;
            const breachLeft = breachD - breachWidth * 0.5;
            const breachRight = breachD + breachWidth * 0.5;

            const weirGroup = new THREE.Group();
            weirGroup.position.copy(sample.pos);
            weirGroup.quaternion.copy(riverQuat);

            const wallH = 2.1 + dropH * 0.45;
            const wallThick = 1.75;

            const addWeirSegment = (xMin, xMax, edgeSide) => {
                const segLen = xMax - xMin;
                if (segLen < 0.35) return;
                const cx = (xMin + xMax) * 0.5;

                // Weathered Catalan stone masonry dam wall
                const wallGeo = createDisplacedBoxGeometry(
                    segLen,
                    wallH,
                    wallThick,
                    Math.max(2, Math.round(segLen / 1.8)),
                    2,
                    1,
                    0.12,
                    i * 7.1 + edgeSide * 3.0,
                    { mossStrength: mossStrength * 1.1, wetThreshold: 0.38, mossThreshold: 0.58 }
                );
                const wall = new THREE.Mesh(wallGeo, masonryMat);
                wall.position.set(cx, wallH * 0.5 - 0.85, 0);
                wall.castShadow = true;
                wall.receiveShadow = true;
                weirGroup.add(wall);

                // Top masonry coping blocks
                const copingGeo = createDisplacedBoxGeometry(
                    segLen * 0.96,
                    0.34,
                    wallThick + 0.16,
                    Math.max(2, Math.round(segLen / 2.2)),
                    1,
                    1,
                    0.06,
                    i * 4.3 + edgeSide,
                    { mossStrength: mossStrength * 1.35, wetThreshold: 0.0, mossThreshold: 0.2 }
                );
                const coping = new THREE.Mesh(copingGeo, masonryMat);
                coping.position.set(cx, wallH - 0.72, 0);
                coping.castShadow = true;
                coping.receiveShadow = true;
                weirGroup.add(coping);

                // Jagged broken stone blocks framing the breach edge
                const edgeX = edgeSide < 0 ? xMax : xMin;
                for (let b = 0; b < 3; b++) {
                    const bGeo = createDisplacedRockGeometry(0.62 + b * 0.12, i * 11 + b + edgeSide * 5, rockColorOpts);
                    const block = new THREE.Mesh(bGeo, masonryMat);
                    block.position.set(
                        edgeX + edgeSide * (0.12 + b * 0.18),
                        0.15 + (2 - b) * 0.42,
                        (b - 1) * 0.42
                    );
                    block.scale.set(1.15, 0.85, 1.1);
                    block.castShadow = true;
                    block.receiveShadow = true;
                    weirGroup.add(block);
                }
            };

            addWeirSegment(-halfW, breachLeft, -1);
            addWeirSegment(breachRight, halfW, 1);

            // Roaring whitewater waterfall sheet pouring through the breach
            const sheetH = Math.max(1.6, dropH * 1.45);
            const sheetGeo = new THREE.PlaneGeometry(breachWidth * 0.94, sheetH, 1, 6);
            const sPos = sheetGeo.attributes.position;
            for (let v = 0; v < sPos.count; v++) {
                const py = sPos.getY(v);
                const tTop = (py + sheetH * 0.5) / sheetH;
                sPos.setZ(v, (1 - tTop) * -1.05);
            }
            sheetGeo.computeVertexNormals();
            const sheet = new THREE.Mesh(sheetGeo, waterfallMat);
            sheet.position.set(breachD, 0.25 - dropH * 0.3, -0.55);
            sheet.renderOrder = 2;
            weirGroup.add(sheet);

            // Plunge foam roller at breach exit
            const apronGeo = new THREE.PlaneGeometry(breachWidth * 1.15, 3.2);
            apronGeo.rotateX(-Math.PI * 0.5);
            const apron = new THREE.Mesh(apronGeo, holeRollerMat);
            apron.position.set(breachD, 0.09 - dropH * 0.28, -1.65);
            apron.renderOrder = 2;
            weirGroup.add(apron);

            // Upstream cyan speed-tongue entry guide pointing into the open chute
            const guideGeo = new THREE.PlaneGeometry(breachWidth * 0.84, 7.5);
            guideGeo.rotateX(-Math.PI * 0.5);
            const guide = new THREE.Mesh(guideGeo, speedTongueMat);
            guide.position.set(breachD, 0.08, 2.2);
            guide.renderOrder = 2;
            weirGroup.add(guide);

            group.add(weirGroup);

        } else if (obs.type === 'undercut_wall') {
            const side = (obs.side === -1 || obs.side === 1) ? obs.side : (d >= 0 ? 1 : -1);
            const length = Math.max(6.0, obs.length || 24.0);
            const overhang = Math.max(1.8, obs.overhang || obs.width || 3.4);
            const halfW = sample.width * 0.5;

            const undercutGroup = new THREE.Group();
            undercutGroup.position.copy(sample.pos);
            undercutGroup.quaternion.copy(riverQuat);

            // Dark recessed cliff backing underneath the overhang
            const recessGeo = createDisplacedBoxGeometry(
                2.0,
                2.8,
                length,
                2,
                2,
                6,
                0.18,
                i * 5.3 + side,
                { mossStrength: 0, wetThreshold: 0.9 }
            );
            const recessWall = new THREE.Mesh(recessGeo, darkWetRockMat);
            recessWall.position.set(side * (halfW + 1.05), 0.7, 0);
            recessWall.receiveShadow = true;
            undercutGroup.add(recessWall);

            // Overhanging wet rock ledge jutting from bank over the river
            const ledgeSpan = overhang + 3.2;
            const ledgeGeo = createDisplacedBoxGeometry(
                ledgeSpan,
                2.1,
                length * 1.04,
                4,
                3,
                8,
                0.3,
                i * 8.9 + side * 2,
                { mossStrength: mossStrength * 1.15, wetThreshold: 0.35, mossThreshold: 0.58 }
            );
            const ledgeMesh = new THREE.Mesh(ledgeGeo, rockMat);
            ledgeMesh.position.set(side * (halfW + 1.6 - ledgeSpan * 0.5), 2.45, 0);
            ledgeMesh.rotation.z = side * 0.14;
            ledgeMesh.castShadow = true;
            ledgeMesh.receiveShadow = true;
            undercutGroup.add(ledgeMesh);

            // Jagged wet rock fangs under the lip
            const lipX = side * (halfW - overhang * 0.72);
            for (let f = 0; f < 4; f++) {
                const fz = -length * 0.36 + (f / 3) * length * 0.72;
                const fangGeo = createDisplacedRockGeometry(0.65, i * 13 + f * 3.1, { mossStrength: 0, wetThreshold: 0.85 });
                const fang = new THREE.Mesh(fangGeo, darkWetRockMat);
                fang.position.set(lipX + side * (seededRand(i + f) * 0.5), 1.45, fz);
                fang.scale.set(0.85, 1.35, 1.1);
                fang.castShadow = true;
                undercutGroup.add(fang);
            }

            // Danger amber/white foaming currents pulling toward the undercut wall
            const dangerMat = new THREE.ShaderMaterial({
                uniforms: {
                    uTime: sharedTime,
                    uSide: { value: side }
                },
                vertexShader: FOAM_SHADER_VERTEX,
                fragmentShader: UNDERCUT_DANGER_FRAGMENT_SHADER,
                transparent: true,
                depthWrite: false,
                side: THREE.DoubleSide
            });
            const dangerGeo = new THREE.PlaneGeometry(overhang + 3.4, length * 1.08);
            dangerGeo.rotateX(-Math.PI * 0.5);
            const dangerMesh = new THREE.Mesh(dangerGeo, dangerMat);
            dangerMesh.position.set(side * (halfW - overhang * 0.48), 0.075, 0);
            dangerMesh.renderOrder = 2;
            undercutGroup.add(dangerMesh);

            group.add(undercutGroup);

        } else if (obs.type === 'gate') {
            const gateIndex = gateSeq++;
            const gateNumber = gateIndex + 1;
            const gateW = Math.max(2.4, obs.width || 4.5);
            const riverHalfW = sample.width * 0.5;
            const wireSpan = sample.width + 4.0;
            const wireHeight = 4.6;

            const gateGroup = new THREE.Group();
            gateGroup.position.copy(sample.pos);
            gateGroup.quaternion.copy(riverQuat);

            for (const side of [-1, 1]) {
                const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, wireHeight + 1.2, 7), postMat);
                post.position.set(side * (riverHalfW + 2.0), wireHeight * 0.5 - 0.2, 0);
                post.castShadow = true;
                gateGroup.add(post);
            }

            const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, wireSpan, 6), wireMat);
            wire.rotation.z = Math.PI * 0.5;
            wire.position.set(0, wireHeight, 0);
            gateGroup.add(wire);

            const poleLen = 3.2;
            const leftPole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, poleLen, 8), greenPoleMat);
            leftPole.position.set(d - gateW * 0.5, wireHeight - poleLen * 0.5 - 0.35, 0);
            leftPole.castShadow = true;
            gateGroup.add(leftPole);

            const rightPole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, poleLen, 8), redPoleMat);
            rightPole.position.set(d + gateW * 0.5, wireHeight - poleLen * 0.5 - 0.35, 0);
            rightPole.castShadow = true;
            gateGroup.add(rightPole);

            const defaultBadgeTex = createGateBadgeTexture(gateNumber, false);
            const passedBadgeTex = createGateBadgeTexture(gateNumber, true);
            const badgeMat = new THREE.SpriteMaterial({ map: defaultBadgeTex, transparent: true });
            const badge = new THREE.Sprite(badgeMat);
            badge.position.set(d, wireHeight + 0.55, 0);
            badge.scale.set(1.5, 1.5, 1.5);
            gateGroup.add(badge);

            const ringGeo = new THREE.TorusGeometry(gateW * 0.46, 0.11, 8, 28);
            ringGeo.rotateX(Math.PI * 0.5);
            const ringMat = new THREE.MeshStandardMaterial({
                color: 0x32d987,
                emissive: 0x16804b,
                emissiveIntensity: 0.75,
                roughness: 0.3,
                metalness: 0.2,
                transparent: true,
                opacity: 0.85
            });
            const ringMesh = new THREE.Mesh(ringGeo, ringMat);
            ringMesh.position.set(d, 0.22, 0);
            gateGroup.add(ringMesh);

            group.add(gateGroup);
            gates.push({
                obsIndex: i,
                gateIndex,
                obstacleObj: obs,
                ringMesh,
                ringMat,
                badge,
                badgeMat,
                defaultBadgeTex,
                passedBadgeTex,
                isPassed: false
            });
        }
    }

    // Render lateral current zones as animated chevron ribbons on water surface
    const currents = Array.isArray(level?.currents) ? level.currents : [];
    const baseChevronTex = createChevronTexture();

    for (let c = 0; c < currents.length; c++) {
        const cur = currents[c];
        const s0 = clamp(cur.sStart ?? 0, spline.sMin, spline.sMax);
        const s1 = clamp(cur.sEnd ?? s0 + 10, spline.sMin, spline.sMax);
        if (s1 - s0 < 2) continue;

        const dCenter = cur.dCenter || 0;
        const halfW = Math.max(1.2, cur.dHalfWidth || 3.0);
        const segLen = 3.0;
        const rows = Math.max(3, Math.ceil((s1 - s0) / segLen) + 1);

        const positions = new Float32Array(rows * 2 * 3);
        const uvs = new Float32Array(rows * 2 * 2);
        const indices = new Uint16Array((rows - 1) * 6);

        const lateralTilt = clamp((cur.lateralForce || 0) * 0.08, -0.45, 0.45);

        for (let r = 0; r < rows; r++) {
            const frac = r / (rows - 1);
            const s = s0 + frac * (s1 - s0);
            const samp = spline.sampleAtS(s);
            const center = samp.pos.clone().addScaledVector(samp.right, dCenter);

            const lx = center.x - samp.right.x * halfW;
            const lz = center.z - samp.right.z * halfW;
            const rx = center.x + samp.right.x * halfW;
            const rz = center.z + samp.right.z * halfW;

            positions[r * 6 + 0] = lx;
            positions[r * 6 + 1] = center.y + 0.06;
            positions[r * 6 + 2] = lz;

            positions[r * 6 + 3] = rx;
            positions[r * 6 + 4] = center.y + 0.06;
            positions[r * 6 + 5] = rz;

            uvs[r * 4 + 0] = 0 + frac * lateralTilt * 4.0;
            uvs[r * 4 + 1] = (s - s0) * 0.16;
            uvs[r * 4 + 2] = 1 + frac * lateralTilt * 4.0;
            uvs[r * 4 + 3] = (s - s0) * 0.16;
        }

        let ptr = 0;
        for (let r = 0; r < rows - 1; r++) {
            const i00 = r * 2;
            const i10 = i00 + 1;
            const i01 = (r + 1) * 2;
            const i11 = i01 + 1;
            indices[ptr++] = i00;
            indices[ptr++] = i10;
            indices[ptr++] = i01;
            indices[ptr++] = i10;
            indices[ptr++] = i11;
            indices[ptr++] = i01;
        }

        const cGeo = new THREE.BufferGeometry();
        cGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        cGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
        cGeo.setIndex(new THREE.BufferAttribute(indices, 1));

        const tex = baseChevronTex.clone();
        tex.needsUpdate = true;
        const cMat = new THREE.MeshBasicMaterial({
            map: tex,
            transparent: true,
            opacity: 0.55,
            depthWrite: false,
            side: THREE.DoubleSide
        });

        const cMesh = new THREE.Mesh(cGeo, cMat);
        cMesh.renderOrder = 2;
        group.add(cMesh);
        animatedCurrents.push({
            tex,
            speed: 0.45 + Math.max(0, cur.speedBoost || 0) * 0.12
        });
    }

    // Build Catalan Senyera Start Banner (s = 2) and Finish Arch (s = level.lengthMeters)
    function buildArchBanner(sPos, label, isFinish) {
        const clampedS = clamp(sPos, spline.sMin + 0.5, spline.sMax);
        const sample = spline.sampleAtS(clampedS);
        const quat = makeRiverQuaternion(sample);
        const span = sample.width + 3.2;
        const archH = 6.0;

        const archGroup = new THREE.Group();
        archGroup.name = isFinish ? 'FinishArch' : 'StartBanner';
        archGroup.position.copy(sample.pos);
        archGroup.quaternion.copy(quat);

        const poleMat = new THREE.MeshStandardMaterial({
            color: isFinish ? 0xd9a404 : 0x2a5490,
            roughness: 0.45,
            metalness: 0.35
        });

        for (const side of [-1, 1]) {
            const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, archH + 1.2, 8), poleMat);
            pillar.position.set(side * (span * 0.5), archH * 0.5 - 0.3, 0);
            pillar.castShadow = true;
            archGroup.add(pillar);

            const flagGeo = new THREE.PlaneGeometry(0.95, 2.4);
            const flagTex = createSenyeraBannerTexture(isFinish ? 'META' : 'CAT');
            const flagMat = new THREE.MeshBasicMaterial({ map: flagTex, side: THREE.DoubleSide });
            const flag = new THREE.Mesh(flagGeo, flagMat);
            flag.position.set(side * (span * 0.5 - 0.6), archH - 1.6, 0);
            archGroup.add(flag);
        }

        const beam = new THREE.Mesh(new THREE.BoxGeometry(span + 0.6, 0.32, 0.32), poleMat);
        beam.position.set(0, archH, 0);
        beam.castShadow = true;
        archGroup.add(beam);

        const bannerW = Math.min(span * 0.78, 15.0);
        const bannerTex = createSenyeraBannerTexture(label);
        const bannerMat = new THREE.MeshBasicMaterial({ map: bannerTex, side: THREE.DoubleSide });
        const banner = new THREE.Mesh(new THREE.PlaneGeometry(bannerW, 1.9), bannerMat);
        banner.position.set(0, archH - 1.05, 0);
        archGroup.add(banner);

        group.add(archGroup);
    }

    if (spline.stations.length >= 2) {
        buildArchBanner(Math.max(spline.sMin + 2, 2), 'SORTIDA', false);
        const finishS = Number.isFinite(level?.lengthMeters) ? level.lengthMeters : spline.sMax;
        buildArchBanner(finishS, 'META', true);
    }

    function isGatePassed(gate, passedGateSet, lvl) {
        if (!passedGateSet) return false;
        if (typeof passedGateSet.has === 'function') {
            if (passedGateSet.has(gate.obstacleObj)) return true;

            let usesGateIndex = false;
            let usesObsIndex = false;
            const obsList = Array.isArray(lvl?.obstacles) ? lvl.obstacles : obstacles;

            for (const key of passedGateSet) {
                if (typeof key !== 'number') continue;
                if (key >= gates.length) {
                    usesObsIndex = true;
                    break;
                }
                if (obsList[key] && obsList[key].type !== 'gate') {
                    usesGateIndex = true;
                    break;
                }
            }

            if (usesGateIndex) return passedGateSet.has(gate.gateIndex);
            if (usesObsIndex) return passedGateSet.has(gate.obsIndex);
            return passedGateSet.has(gate.obsIndex);
        }
        return false;
    }

    function update(elapsed, passedGateSet, runtimeLevel, simState = null) {
        sharedTime.value = elapsed;

        for (let i = 0; i < animatedWakes.length; i++) {
            const w = animatedWakes[i];
            const pulse = 1.0 + Math.sin(elapsed * 5.2 + w.phase) * 0.08;
            w.mesh.scale.set(pulse, 1.0, 1.0 + Math.cos(elapsed * 4.6 + w.phase) * 0.1);
        }

        for (let i = 0; i < animatedBoils.length; i++) {
            const b = animatedBoils[i];
            b.mesh.rotation.y = elapsed * 2.2 + b.phase;
            const s = 0.92 + Math.sin(elapsed * 6.5 + b.phase) * 0.12;
            b.mesh.scale.set(s, 1, s);
        }

        for (let i = 0; i < animatedEddies.length; i++) {
            const e = animatedEddies[i];
            e.mesh.rotation.y = elapsed * e.spinSpeed;
        }

        for (let i = 0; i < animatedWhirlpools.length; i++) {
            const wp = animatedWhirlpools[i];
            wp.midRing.rotation.y = elapsed * wp.spinSpeed * 1.45;
            wp.innerRing.rotation.y = elapsed * wp.spinSpeed * 2.65;
            wp.funnel.rotation.y = elapsed * wp.spinSpeed * 1.8;
        }

        for (let i = 0; i < animatedWaveTrains.length; i++) {
            const wt = animatedWaveTrains[i];
            const waveOsc = Math.sin(elapsed * 4.4 + wt.phase);
            wt.group.position.y = wt.baseY + waveOsc * wt.amp;
            wt.group.scale.y = 0.88 + 0.24 * (0.5 + 0.5 * waveOsc);
        }

        const rockslideProgMap = simState?.rockslideProgress;
        for (let i = 0; i < animatedRockslides.length; i++) {
            const r = animatedRockslides[i];
            const rawProg = rockslideProgMap?.[r.obsIndex];
            const prog = Number.isFinite(rawProg) ? clamp(rawProg, 0, 1) : 0;

            if (prog <= 0) {
                r.cluster.position.copy(r.startPos);
                r.cluster.rotation.set(0, r.phase, 0);
                r.warnRing.visible = true;
                const p = 0.92 + Math.sin(elapsed * 4.2 + r.phase) * 0.12;
                r.warnRing.scale.set(p, 1, p);
                r.warnMat.color.setHex(0xffa62b);
                r.warnMat.opacity = 0.55 + Math.sin(elapsed * 4.2 + r.phase) * 0.2;
                r.splashRing.visible = false;
            } else if (prog < 1) {
                const endY = r.targetPos.y + r.radius * 0.12;
                const fallY = 1 - Math.pow(prog, 1.85);
                r.cluster.position.set(
                    lerp(r.startPos.x, r.targetPos.x, prog),
                    endY + (r.startPos.y - endY) * fallY + Math.sin(prog * Math.PI) * 2.2,
                    lerp(r.startPos.z, r.targetPos.z, prog)
                );
                r.cluster.rotation.set(
                    prog * 9.5,
                    prog * 5.4 * r.side,
                    -prog * 11.0 * r.side
                );
                r.warnRing.visible = true;
                const urgentPulse = 1.0 + Math.sin(elapsed * 16.0) * 0.2;
                r.warnRing.scale.set(urgentPulse, 1, urgentPulse);
                r.warnMat.color.setHex(0xff3b1f);
                r.warnMat.opacity = 0.88;
                r.splashRing.visible = false;
            } else {
                r.cluster.position.set(r.targetPos.x, r.targetPos.y + r.radius * 0.12, r.targetPos.z);
                r.cluster.rotation.set(0.35, r.phase + 2.1, -0.25 * r.side);
                r.warnRing.visible = false;
                r.splashRing.visible = true;
                const sPulse = 1.0 + Math.sin(elapsed * 5.2 + r.phase) * 0.1;
                r.splashRing.scale.set(sPulse, 1, sPulse);
            }
        }

        for (let i = 0; i < animatedCurrents.length; i++) {
            const c = animatedCurrents[i];
            c.tex.offset.y = -(elapsed * c.speed) % 1.0;
        }

        for (let i = 0; i < gates.length; i++) {
            const g = gates[i];
            const passed = isGatePassed(g, passedGateSet, runtimeLevel || level);
            if (passed !== g.isPassed) {
                g.isPassed = passed;
                if (passed) {
                    g.ringMat.color.setHex(0xffd700);
                    g.ringMat.emissive.setHex(0xffaa00);
                    g.ringMat.emissiveIntensity = 1.8;
                    g.badgeMat.map = g.passedBadgeTex;
                } else {
                    g.ringMat.color.setHex(0x32d987);
                    g.ringMat.emissive.setHex(0x16804b);
                    g.ringMat.emissiveIntensity = 0.75;
                    g.badgeMat.map = g.defaultBadgeTex;
                }
                g.badgeMat.needsUpdate = true;
            }
            if (g.isPassed) {
                const pulse = 1.06 + Math.sin(elapsed * 6.0) * 0.06;
                g.ringMesh.scale.set(pulse, 1, pulse);
            } else {
                g.ringMesh.scale.set(1, 1, 1);
            }
        }
    }

    return { group, update };
}
