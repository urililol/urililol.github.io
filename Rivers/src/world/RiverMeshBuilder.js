import * as THREE from 'three';
import { getProceduralTextures } from './ProceduralTextures.js';

const BIOME_WATER = {
    mediterranean: {
        deepColor: 0x0b4b54,
        shallowColor: 0x2c8c84,
        foamColor: 0xf4f9fa,
        bedTint: 0x6b675c,
        skyColor: 0x6ca9d8,
        horizonColor: 0xe6decb,
        fogColor: 0xded9c8,
        fogDensity: 0.00135,
        sunColor: 0xfff1d4,
        sunDir: new THREE.Vector3(0.58, 0.56, -0.59).normalize()
    },
    prepyrenees: {
        deepColor: 0x09455c,
        shallowColor: 0x1ea1a2,
        foamColor: 0xf5fbff,
        bedTint: 0x5d6264,
        skyColor: 0x5c9ed6,
        horizonColor: 0xd9e8f2,
        fogColor: 0xd3e2ec,
        fogDensity: 0.00165,
        sunColor: 0xfff6e3,
        sunDir: new THREE.Vector3(-0.48, 0.65, -0.58).normalize()
    },
    pyrenees: {
        deepColor: 0x073d61,
        shallowColor: 0x1ba8b8,
        foamColor: 0xf7fcff,
        bedTint: 0x4f5761,
        skyColor: 0x4e8fd1,
        horizonColor: 0xd0e4f5,
        fogColor: 0xcbe0f0,
        fogDensity: 0.00185,
        sunColor: 0xfffaf0,
        sunDir: new THREE.Vector3(0.42, 0.68, -0.60).normalize()
    },
    alpine: {
        deepColor: 0x0a3966,
        shallowColor: 0x26b7cc,
        foamColor: 0xffffff,
        bedTint: 0x4a5562,
        skyColor: 0x4485cc,
        horizonColor: 0xdbeeff,
        fogColor: 0xd6e8f8,
        fogDensity: 0.00205,
        sunColor: 0xffffff,
        sunDir: new THREE.Vector3(-0.38, 0.72, -0.58).normalize()
    },
    canyon: {
        deepColor: 0x0b4252,
        shallowColor: 0x1e8f8c,
        foamColor: 0xf4f7f5,
        bedTint: 0x6b5848,
        skyColor: 0x6296c7,
        horizonColor: 0xe3d2b8,
        fogColor: 0xd8cbb6,
        fogDensity: 0.00215,
        sunColor: 0xffe8c2,
        sunDir: new THREE.Vector3(0.32, 0.78, -0.54).normalize()
    }
};

const RIVER_VERTEX_SHADER = /* glsl */ `
uniform float uTime;

attribute float aRapid;
attribute float aSpeed;
attribute vec3 aRight;
attribute vec3 aTangent;

varying vec2 vUv;
varying float vRapid;
varying float vSpeed;
varying vec3 vWorldPos;
varying vec3 vNormal;

void main() {
    vUv = uv;
    vRapid = aRapid;
    vSpeed = aSpeed;

    vec3 pos = position;

    // Damp waves at banks so water tucks cleanly under shoreline geometry
    float centerMask = smoothstep(0.0, 0.14, uv.x) * smoothstep(1.0, 0.86, uv.x);
    float rapidAmp = (0.045 + aRapid * 0.30) * centerMask;

    float flow = uv.y - uTime * (0.30 + aSpeed * 0.085);
    float cross = uv.x * 16.0;

    float p1 = flow * 11.0 + cross * 1.15;
    float p2 = flow * 19.5 - cross * 2.05 + sin(flow * 4.0) * 1.25;
    float p3 = flow * 31.0 + cross * 3.4;

    float waveH = (sin(p1) * 0.50 + cos(p2) * 0.34 + sin(p3) * 0.16) * rapidAmp;
    pos.y += waveH;

    // Analytical slope derivatives oriented along river right & tangent axes
    float dHdFlow = (11.0 * cos(p1) * 0.50 - 19.5 * sin(p2) * 0.34) * rapidAmp * 0.16;
    float dHdCross = (1.15 * cos(p1) * 0.50 + 2.05 * sin(p2) * 0.34) * rapidAmp * 0.30;

    vec3 perturbedNormal = normalize(normal - aRight * dHdCross - aTangent * dHdFlow);

    vec4 worldPosition = modelMatrix * vec4(pos, 1.0);
    vWorldPos = worldPosition.xyz;
    vNormal = normalize(mat3(modelMatrix) * perturbedNormal);

    gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

const RIVER_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform vec3 uDeepColor;
uniform vec3 uShallowColor;
uniform vec3 uFoamColor;
uniform vec3 uSkyColor;
uniform vec3 uHorizonColor;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uFogColor;
uniform float uFogDensity;

varying vec2 vUv;
varying float vRapid;
varying float vSpeed;
varying vec3 vWorldPos;
varying vec3 vNormal;

float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
}

vec2 hash22(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
}

float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
        v += a * valueNoise(p);
        p = p * 2.07 + vec2(13.1, 7.7);
        a *= 0.5;
    }
    return v;
}

float voronoiCell(vec2 x) {
    vec2 n = floor(x);
    vec2 f = fract(x);
    float minDist = 1.0;
    for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
            vec2 g = vec2(float(i), float(j));
            vec2 o = hash22(n + g);
            o = 0.5 + 0.42 * sin(uTime * 1.4 + 6.2831 * o);
            vec2 r = g + o - f;
            float d = dot(r, r);
            if (d < minDist) minDist = d;
        }
    }
    return sqrt(minDist);
}

void main() {
    float speed = 0.17 + vSpeed * 0.058;
    float flowY = vUv.y - uTime * speed;
    float flowYFast = vUv.y - uTime * (speed * 1.52);

    // Channel depth absorption: deep cobalt/emerald center, translucent shallow turquoise margins
    float bankDist = abs(vUv.x - 0.5) * 2.0;
    float shallowMask = smoothstep(0.24, 0.92, bankDist);
    vec3 waterBase = mix(uDeepColor, uShallowColor, shallowMask);

    // Animated underwater sun caustics shimmering in shallow water
    vec2 caustUv1 = vec2(vUv.x * 18.0, flowY * 7.0) + vec2(uTime * 0.12, -uTime * 0.16);
    vec2 caustUv2 = vec2(vUv.x * 14.0 - 4.2, flowY * 5.8) - vec2(uTime * 0.09, uTime * 0.11);
    float c1 = voronoiCell(caustUv1);
    float c2 = voronoiCell(caustUv2);
    float causticNet = pow(clamp(1.0 - abs(c1 - c2) * 2.8, 0.0, 1.0), 3.0);
    float causticIntensity = causticNet * shallowMask * (1.0 - clamp(vRapid * 0.65, 0.0, 0.85));
    waterBase += uSunColor * causticIntensity * 0.36;

    // Downstream flow streaks + lacy Voronoi aerated whitewater froth
    vec2 streakUv1 = vec2(vUv.x * 11.5, flowY * 5.6);
    vec2 streakUv2 = vec2(vUv.x * 23.0 + 3.7, flowYFast * 10.2);
    float n1 = fbm(streakUv1);
    float n2 = fbm(streakUv2);

    float vorFoam = voronoiCell(vec2(vUv.x * 26.0 + n1 * 0.9, flowYFast * 14.0));
    float lacyWeb = smoothstep(0.18, 0.64, vorFoam);
    float bubblePores = smoothstep(0.35, 0.72, vorFoam);

    float streakLines = smoothstep(0.54, 0.82, n1 * 0.60 + n2 * 0.40);

    // Shoreline bubbly froth
    float bankDistFromCenter = abs(vUv.x - 0.5);
    float bankEdgeMask = smoothstep(0.34, 0.485, bankDistFromCenter);
    float bankNoise = fbm(vec2(vUv.x * 24.0, flowY * 8.2));
    float bankFoam = bankEdgeMask * smoothstep(0.28, 0.68, bankNoise + 0.18 * bankEdgeMask) * (0.55 + 0.45 * lacyWeb);

    // Rapid turbulence + aerated cellular foam
    float rapidTurbulence = fbm(vec2(vUv.x * 16.5 + n2 * 0.75, flowYFast * 11.5));
    float rapidDensity = clamp(vRapid, 0.0, 1.45) * smoothstep(0.20, 0.66, rapidTurbulence + vRapid * 0.36);
    float rapidFoam = rapidDensity * mix(0.62, 1.05, bubblePores);

    float calmStreaks = streakLines * (0.12 + vRapid * 0.44);
    float totalFoam = clamp(max(bankFoam * 0.92, rapidFoam) + calmStreaks * 0.52, 0.0, 1.0);

    // Micro-ripple normal perturbation for sharp specular highlights
    vec3 N = normalize(vNormal + vec3((n2 - 0.5) * 0.28, 0.0, (n1 - 0.5) * 0.28));
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);

    // Schlick Fresnel sky reflection
    float cosTheta = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = 0.025 + 0.975 * pow(1.0 - cosTheta, 4.4);

    vec3 R = reflect(-V, N);
    float skyGrad = clamp(R.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 skyReflect = mix(uHorizonColor, uSkyColor, smoothstep(0.42, 0.90, skyGrad));

    // Sun sparkle glints suppressed under dense foam
    vec3 H = normalize(L + V);
    float specPin = pow(max(dot(N, H), 0.0), 170.0);
    float specBroad = pow(max(dot(N, H), 0.0), 30.0) * 0.18;
    vec3 specular = uSunColor * (specPin * 1.65 + specBroad) * (1.0 - totalFoam * 0.86);

    vec3 surfaceColor = mix(waterBase, skyReflect, fresnel * 0.62 * (1.0 - totalFoam * 0.72));
    surfaceColor = mix(surfaceColor, uFoamColor, totalFoam);
    surfaceColor += specular;

    // Match scene FogExp2
    float camDist = length(cameraPosition - vWorldPos);
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * camDist * camDist);
    surfaceColor = mix(surfaceColor, uFogColor, clamp(fogFactor, 0.0, 1.0));

    // Translucent shallow margins reveal rocky riverbed underneath; deep center & foam stay opaque
    float depthAlpha = mix(0.86, 0.56, shallowMask);
    float alpha = clamp(max(depthAlpha, totalFoam * 0.98) + fresnel * 0.18, 0.54, 0.99);
    gl_FragColor = vec4(surfaceColor, alpha);
}
`;

function computeObstacleRapidBoost(s, d, obstacles) {
    let boost = 0;
    for (let i = 0; i < obstacles.length; i++) {
        const obs = obstacles[i];
        const ds = s - obs.s;
        if (Math.abs(ds) > 16) continue;
        const dd = d - (obs.d || 0);
        const dist = Math.hypot(ds, dd);

        if (obs.type === 'hole' || obs.type === 'ledge' || obs.type === 'weir_broken') {
            const rad = (obs.radius || (obs.width ? obs.width * 0.5 : 3.5)) + 4.5;
            if (dist < rad) {
                boost = Math.max(boost, (1 - dist / rad) * 0.92);
            }
        } else if (obs.type === 'whirlpool') {
            const rad = (obs.radius || 3.2) + 4.0;
            if (dist < rad) {
                boost = Math.max(boost, (1 - dist / rad) * 0.82);
            }
        } else if (obs.type === 'wave_train') {
            const rad = (obs.length ? obs.length * 0.5 : obs.radius || 4.2) + 4.0;
            if (dist < rad) {
                boost = Math.max(boost, (1 - dist / rad) * 0.78);
            }
        } else if (obs.type === 'rock_arch') {
            const rad = (obs.width ? obs.width * 0.5 : obs.radius || 4.0) + 4.5;
            if (dist < rad) {
                boost = Math.max(boost, (1 - dist / rad) * 0.68);
            }
        } else if (obs.type === 'submerged_rock' || obs.type === 'boulder') {
            const rad = (obs.radius || 2.0) + 2.8;
            if (dist < rad) {
                boost = Math.max(boost, (1 - dist / rad) * 0.60);
            }
        }
    }
    return boost;
}

/**
 * Builds the underwater rocky riverbed ribbon and the subdivided animated
 * whitewater surface ribbon with GLSL caustics, cellular foam, and Fresnel reflections.
 * @param {object} level
 * @param {import('./RiverSpline.js').RiverSpline} spline
 */
export function buildRiverMesh(level, spline) {
    const biome = level?.biome && BIOME_WATER[level.biome] ? level.biome : 'pyrenees';
    const cfg = BIOME_WATER[biome];
    const obstacles = Array.isArray(level?.obstacles) ? level.obstacles : [];
    const textures = getProceduralTextures();

    const group = new THREE.Group();
    group.name = 'RiverGroup';

    const sMin = spline.sMin;
    const sMax = spline.sMax;
    const totalLength = Math.max(10, sMax - sMin);

    const stepS = 2.0;
    const numRows = Math.max(12, Math.ceil(totalLength / stepS) + 1);
    const segmentsAcross = 14;
    const numCols = segmentsAcross + 1;
    const vertCount = numRows * numCols;

    const positions = new Float32Array(vertCount * 3);
    const normals = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const aRapid = new Float32Array(vertCount);
    const aSpeed = new Float32Array(vertCount);
    const aRight = new Float32Array(vertCount * 3);
    const aTangent = new Float32Array(vertCount * 3);

    const bedPositions = new Float32Array(vertCount * 3);
    const bedColors = new Float32Array(vertCount * 3);
    const bedUvs = new Float32Array(vertCount * 2);

    const rowSamples = new Array(numRows);
    for (let r = 0; r < numRows; r++) {
        const fracS = r / (numRows - 1);
        const s = sMin + fracS * totalLength;
        rowSamples[r] = spline.sampleAtS(s);
    }

    const bedTint = new THREE.Color(cfg.bedTint);

    for (let r = 0; r < numRows; r++) {
        const sample = rowSamples[r];
        const halfSpan = sample.width * 0.5 + 0.65;
        const vCoord = sample.s * 0.12;
        const bedVCoord = sample.s * 0.24;

        for (let c = 0; c < numCols; c++) {
            const u = c / segmentsAcross;
            const d = (u - 0.5) * 2.0 * halfSpan;
            const idx = r * numCols + c;
            const wx = sample.pos.x + sample.right.x * d;
            const wz = sample.pos.z + sample.right.z * d;

            positions[idx * 3] = wx;
            positions[idx * 3 + 1] = sample.pos.y;
            positions[idx * 3 + 2] = wz;

            normals[idx * 3] = sample.up.x;
            normals[idx * 3 + 1] = sample.up.y;
            normals[idx * 3 + 2] = sample.up.z;

            uvs[idx * 2] = u;
            uvs[idx * 2 + 1] = vCoord;

            aRight[idx * 3] = sample.right.x;
            aRight[idx * 3 + 1] = sample.right.y;
            aRight[idx * 3 + 2] = sample.right.z;

            aTangent[idx * 3] = sample.tangent.x;
            aTangent[idx * 3 + 1] = sample.tangent.y;
            aTangent[idx * 3 + 2] = sample.tangent.z;

            const obsBoost = obstacles.length > 0 ? computeObstacleRapidBoost(sample.s, d, obstacles) : 0;
            aRapid[idx] = Math.min(1.45, sample.rapidIntensity + obsBoost);
            aSpeed[idx] = sample.baseSpeed;

            // Underwater rocky riverbed ribbon (-1.4m deep in thalweg, rising gently near banks)
            const centerNorm = Math.abs(u - 0.5) * 2.0;
            const channelDrop = -1.42 + Math.pow(centerNorm, 2.4) * 0.62;
            const pebbleUndulation = Math.sin(wx * 0.45 + wz * 0.37) * 0.08;
            bedPositions[idx * 3] = wx;
            bedPositions[idx * 3 + 1] = sample.pos.y + channelDrop + pebbleUndulation;
            bedPositions[idx * 3 + 2] = wz;

            bedUvs[idx * 2] = d * 0.24;
            bedUvs[idx * 2 + 1] = bedVCoord;

            // Darkened wet vertex tint deepest in center, lighter gravel near edges
            const wetDepthShade = 0.42 + centerNorm * 0.38;
            bedColors[idx * 3] = bedTint.r * wetDepthShade;
            bedColors[idx * 3 + 1] = bedTint.g * wetDepthShade;
            bedColors[idx * 3 + 2] = bedTint.b * wetDepthShade;
        }
    }

    const indexCount = (numRows - 1) * segmentsAcross * 6;
    const indices = vertCount > 65535 ? new Uint32Array(indexCount) : new Uint16Array(indexCount);
    let ptr = 0;
    for (let r = 0; r < numRows - 1; r++) {
        for (let c = 0; c < segmentsAcross; c++) {
            const i00 = r * numCols + c;
            const i10 = i00 + 1;
            const i01 = (r + 1) * numCols + c;
            const i11 = i01 + 1;

            indices[ptr++] = i00;
            indices[ptr++] = i10;
            indices[ptr++] = i01;

            indices[ptr++] = i10;
            indices[ptr++] = i11;
            indices[ptr++] = i01;
        }
    }

    const sharedIndexAttr = new THREE.BufferAttribute(indices, 1);

    // 1) Underwater rocky riverbed mesh
    const bedGeo = new THREE.BufferGeometry();
    bedGeo.setAttribute('position', new THREE.BufferAttribute(bedPositions, 3));
    bedGeo.setAttribute('color', new THREE.BufferAttribute(bedColors, 3));
    bedGeo.setAttribute('uv', new THREE.BufferAttribute(bedUvs, 2));
    bedGeo.setIndex(sharedIndexAttr);
    bedGeo.computeVertexNormals();
    bedGeo.computeBoundingSphere();

    const bedMat = new THREE.MeshStandardMaterial({
        map: textures.rockAlbedo,
        normalMap: textures.rockNormal,
        normalScale: new THREE.Vector2(0.85, 0.85),
        vertexColors: true,
        roughness: 0.72,
        metalness: 0.05
    });

    const bedMesh = new THREE.Mesh(bedGeo, bedMat);
    bedMesh.name = 'RiverBed';
    bedMesh.receiveShadow = true;
    bedMesh.renderOrder = 0;
    group.add(bedMesh);

    // 2) Animated whitewater river surface mesh
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setAttribute('aRapid', new THREE.BufferAttribute(aRapid, 1));
    geometry.setAttribute('aSpeed', new THREE.BufferAttribute(aSpeed, 1));
    geometry.setAttribute('aRight', new THREE.BufferAttribute(aRight, 3));
    geometry.setAttribute('aTangent', new THREE.BufferAttribute(aTangent, 3));
    geometry.setIndex(new THREE.BufferAttribute(indices.slice(), 1));
    geometry.computeBoundingSphere();

    const material = new THREE.ShaderMaterial({
        uniforms: {
            uTime: { value: 0 },
            uDeepColor: { value: new THREE.Color(cfg.deepColor) },
            uShallowColor: { value: new THREE.Color(cfg.shallowColor) },
            uFoamColor: { value: new THREE.Color(cfg.foamColor) },
            uSkyColor: { value: new THREE.Color(cfg.skyColor) },
            uHorizonColor: { value: new THREE.Color(cfg.horizonColor) },
            uSunDir: { value: cfg.sunDir.clone() },
            uSunColor: { value: new THREE.Color(cfg.sunColor) },
            uFogColor: { value: new THREE.Color(cfg.fogColor) },
            uFogDensity: { value: cfg.fogDensity }
        },
        vertexShader: RIVER_VERTEX_SHADER,
        fragmentShader: RIVER_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: true
    });

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'RiverSurface';
    mesh.renderOrder = 1;
    mesh.receiveShadow = false;
    group.add(mesh);

    function update(elapsed) {
        material.uniforms.uTime.value = elapsed;
    }

    return { group, mesh, update };
}
