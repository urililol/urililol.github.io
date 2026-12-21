import * as THREE from 'three';
import { getProceduralTextures } from './ProceduralTextures.js';

const BIOME_PALETTES = {
    mediterranean: {
        wetStone: new THREE.Color(0x4a483f),
        dryBank: new THREE.Color(0x9a8d73),
        meadow: new THREE.Color(0x6e7d44),
        forest: new THREE.Color(0x4c6134),
        cliff: new THREE.Color(0xb29e7e),
        snow: new THREE.Color(0xd8ccb5),
        snowline: 9999,
        treeStyle: 'mediterranean',
        treeDensity: 0.72,
        foliageColors: [0x4c6b32, 0x5d7839, 0x3f5b2c, 0x6f7f40, 0x355128],
        riparianColors: [0x58823c, 0x6a9245, 0x4b7434, 0x74964c],
        shrubColors: [0x5d7539, 0x6e8042, 0x4a632f, 0x7e874a],
        reedColors: [0x7b9446, 0x8ea350, 0x6b873d, 0xa2ab5c]
    },
    prepyrenees: {
        wetStone: new THREE.Color(0x45494d),
        dryBank: new THREE.Color(0x8c8778),
        meadow: new THREE.Color(0x667f43),
        forest: new THREE.Color(0x3a5a34),
        cliff: new THREE.Color(0x9f9786),
        snow: new THREE.Color(0xeef4fa),
        snowline: 9999,
        treeStyle: 'mixed',
        treeDensity: 0.88,
        foliageColors: [0x2f5a32, 0x3b6838, 0x264c2b, 0x4c733d, 0x355e3a],
        riparianColors: [0x4f7f3c, 0x5e8e44, 0x437035, 0x6c964b],
        shrubColors: [0x436a35, 0x52783d, 0x385c2d, 0x628044],
        reedColors: [0x678a41, 0x799a4d, 0x587c38, 0x8ba255]
    },
    pyrenees: {
        wetStone: new THREE.Color(0x3a4047),
        dryBank: new THREE.Color(0x787a77),
        meadow: new THREE.Color(0x4c7a3b),
        forest: new THREE.Color(0x284d2d),
        cliff: new THREE.Color(0x74787f),
        snow: new THREE.Color(0xf4f8ff),
        snowline: 95,
        treeStyle: 'pine',
        treeDensity: 1.0,
        foliageColors: [0x1f4a29, 0x2a5a32, 0x1a3e23, 0x356436, 0x254f30],
        riparianColors: [0x44783a, 0x568943, 0x3a6a33, 0x68914a],
        shrubColors: [0x355e30, 0x426d38, 0x2b5028, 0x4f753e],
        reedColors: [0x58843f, 0x699449, 0x4d7738, 0x7b9b51]
    },
    alpine: {
        wetStone: new THREE.Color(0x363d45),
        dryBank: new THREE.Color(0x73787d),
        meadow: new THREE.Color(0x4d7344),
        forest: new THREE.Color(0x24462c),
        cliff: new THREE.Color(0x666c75),
        snow: new THREE.Color(0xf6faff),
        snowline: 95,
        treeStyle: 'pine',
        treeDensity: 0.85,
        foliageColors: [0x1d4329, 0x275132, 0x183924, 0x2f5938],
        riparianColors: [0x43743c, 0x538444, 0x386634],
        shrubColors: [0x335931, 0x3f683a, 0x2a4b28, 0x4b7040],
        reedColors: [0x527f41, 0x628e4a, 0x487239]
    },
    canyon: {
        wetStone: new THREE.Color(0x4c433c),
        dryBank: new THREE.Color(0x9e8368),
        meadow: new THREE.Color(0x6d7443),
        forest: new THREE.Color(0x425732),
        cliff: new THREE.Color(0xa6704c),
        snow: new THREE.Color(0xe6d7c3),
        snowline: 9999,
        treeStyle: 'mixed',
        treeDensity: 0.65,
        foliageColors: [0x395830, 0x4b6437, 0x2e4a28, 0x5c6f3e],
        riparianColors: [0x557d3e, 0x668b46, 0x466d35],
        shrubColors: [0x4e6435, 0x60723d, 0x3e542c, 0x707b44],
        reedColors: [0x6e8844, 0x80974f, 0x5f7b3c]
    }
};

function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function hashNoise2D(x, z) {
    return (
        Math.sin(x * 0.073 + z * 0.117) * 0.5 +
        Math.cos(x * 0.19 - z * 0.143) * 0.3 +
        Math.sin((x + z) * 0.31) * 0.2
    );
}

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

function parseSatColor(val, out) {
    if (Array.isArray(val) && val.length >= 3) {
        const scale = (val[0] > 1.0 || val[1] > 1.0 || val[2] > 1.0) ? (1 / 255) : 1.0;
        out.setRGB(
            clamp(val[0] * scale, 0, 1),
            clamp(val[1] * scale, 0, 1),
            clamp(val[2] * scale, 0, 1)
        );
        return true;
    }
    if (typeof val === 'number' || typeof val === 'string') {
        out.set(val);
        return true;
    }
    return false;
}

/**
 * Creates a bilinear (s, d) sampler for optional satellite color & vegetation grids.
 */
function createSatelliteSampler(level, spline) {
    const offsets = Array.isArray(level?.satOffsets) ? level.satOffsets : null;
    const satColors = Array.isArray(level?.satColors) ? level.satColors : null;
    const satVeg = Array.isArray(level?.satVeg) ? level.satVeg : null;

    if (!offsets || offsets.length === 0 || (!satColors && !satVeg)) {
        return null;
    }

    const numCols = offsets.length;
    const stations = spline.stations || [];
    const sMin = spline.sMin;
    const sMax = spline.sMax;
    const sSpan = Math.max(1e-4, sMax - sMin);
    const numRows = satColors ? satColors.length : satVeg.length;
    const useStationS = stations.length === numRows && numRows > 1;

    const c00 = new THREE.Color();
    const c10 = new THREE.Color();
    const c01 = new THREE.Color();
    const c11 = new THREE.Color();
    const cTop = new THREE.Color();
    const cBot = new THREE.Color();

    function findRowBracket(s) {
        if (numRows <= 1) return { r0: 0, r1: 0, ty: 0 };
        if (useStationS) {
            const clampedS = clamp(s, sMin, sMax);
            let lo = 0;
            let hi = numRows - 2;
            while (lo <= hi) {
                const mid = (lo + hi) >> 1;
                if (clampedS < stations[mid].s) hi = mid - 1;
                else if (clampedS > stations[mid + 1].s) lo = mid + 1;
                else {
                    const ds = Math.max(1e-4, stations[mid + 1].s - stations[mid].s);
                    return { r0: mid, r1: mid + 1, ty: clamp((clampedS - stations[mid].s) / ds, 0, 1) };
                }
            }
            const idx = clamp(lo, 0, numRows - 2);
            const ds = Math.max(1e-4, stations[idx + 1].s - stations[idx].s);
            return { r0: idx, r1: idx + 1, ty: clamp((clampedS - stations[idx].s) / ds, 0, 1) };
        }
        const f = clamp((s - sMin) / sSpan, 0, 1) * (numRows - 1);
        const r0 = Math.min(numRows - 1, Math.floor(f));
        const r1 = Math.min(numRows - 1, r0 + 1);
        return { r0, r1, ty: f - r0 };
    }

    function findColBracket(d) {
        if (numCols <= 1) return { c0: 0, c1: 0, tx: 0 };
        if (d <= offsets[0]) return { c0: 0, c1: 0, tx: 0 };
        if (d >= offsets[numCols - 1]) return { c0: numCols - 1, c1: numCols - 1, tx: 0 };
        let lo = 0;
        let hi = numCols - 2;
        while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            if (d < offsets[mid]) hi = mid - 1;
            else if (d > offsets[mid + 1]) lo = mid + 1;
            else {
                const span = Math.max(1e-4, offsets[mid + 1] - offsets[mid]);
                return { c0: mid, c1: mid + 1, tx: clamp((d - offsets[mid]) / span, 0, 1) };
            }
        }
        const c0 = clamp(lo, 0, numCols - 2);
        const span = Math.max(1e-4, offsets[c0 + 1] - offsets[c0]);
        return { c0, c1: c0 + 1, tx: clamp((d - offsets[c0]) / span, 0, 1) };
    }

    return function sampleSat(s, d, outColor) {
        const { r0, r1, ty } = findRowBracket(s);
        const { c0, c1, tx } = findColBracket(d);

        let hasColor = false;
        if (satColors && outColor) {
            const row0 = satColors[r0];
            const row1 = satColors[r1] || row0;
            if (
                row0 && row1 &&
                parseSatColor(row0[c0], c00) &&
                parseSatColor(row0[c1], c10) &&
                parseSatColor(row1[c0], c01) &&
                parseSatColor(row1[c1], c11)
            ) {
                cTop.copy(c00).lerp(c10, tx);
                cBot.copy(c01).lerp(c11, tx);
                outColor.copy(cTop).lerp(cBot, ty);
                hasColor = true;
            }
        }

        let veg = null;
        let vegExact = null;
        if (satVeg) {
            const vRow0 = satVeg[r0];
            const vRow1 = satVeg[r1] || vRow0;
            if (vRow0 && vRow1) {
                const v00 = Number.isFinite(vRow0[c0]) ? vRow0[c0] : 0;
                const v10 = Number.isFinite(vRow0[c1]) ? vRow0[c1] : v00;
                const v01 = Number.isFinite(vRow1[c0]) ? vRow1[c0] : v00;
                const v11 = Number.isFinite(vRow1[c1]) ? vRow1[c1] : v10;
                veg = lerp(lerp(v00, v10, tx), lerp(v01, v11, tx), ty);

                const nr = ty < 0.5 ? r0 : r1;
                const nc = tx < 0.5 ? c0 : c1;
                const vNearest = satVeg[nr]?.[nc];
                vegExact = Number.isFinite(vNearest) ? Math.round(vNearest) : Math.round(veg);
            }
        }

        return { hasColor, veg, vegExact };
    };
}

function buildRoadProximityChecker(roads) {
    const segments = [];
    if (Array.isArray(roads)) {
        for (let r = 0; r < roads.length; r++) {
            const pts = roads[r]?.points;
            if (!Array.isArray(pts) || pts.length < 2) continue;
            for (let i = 0; i < pts.length - 1; i++) {
                segments.push({
                    ax: pts[i].x,
                    az: pts[i].z,
                    bx: pts[i + 1].x,
                    bz: pts[i + 1].z
                });
            }
        }
    }
    const cellSize = 40;
    const grid = new Map();
    for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        const minX = Math.floor(Math.min(seg.ax, seg.bx) / cellSize) - 1;
        const maxX = Math.floor(Math.max(seg.ax, seg.bx) / cellSize) + 1;
        const minZ = Math.floor(Math.min(seg.az, seg.bz) / cellSize) - 1;
        const maxZ = Math.floor(Math.max(seg.az, seg.bz) / cellSize) + 1;
        for (let gx = minX; gx <= maxX; gx++) {
            for (let gz = minZ; gz <= maxZ; gz++) {
                const key = `${gx},${gz}`;
                let list = grid.get(key);
                if (!list) {
                    list = [];
                    grid.set(key, list);
                }
                list.push(i);
            }
        }
    }

    return function minDistToRoadXZ(x, z) {
        if (segments.length === 0) return Infinity;
        const gx = Math.floor(x / cellSize);
        const gz = Math.floor(z / cellSize);
        const list = grid.get(`${gx},${gz}`);
        if (!list) return Infinity;
        let minSq = Infinity;
        for (let k = 0; k < list.length; k++) {
            const seg = segments[list[k]];
            const vx = seg.bx - seg.ax;
            const vz = seg.bz - seg.az;
            const lenSq = vx * vx + vz * vz;
            let u = 0;
            if (lenSq > 1e-6) {
                u = clamp(((x - seg.ax) * vx + (z - seg.az) * vz) / lenSq, 0, 1);
            }
            const dx = x - (seg.ax + vx * u);
            const dz = z - (seg.az + vz * u);
            const dSq = dx * dx + dz * dz;
            if (dSq < minSq) minSq = dSq;
        }
        return Math.sqrt(minSq);
    };
}

function mergeGeometriesWithShade(parts) {
    let totalVerts = 0;
    const expanded = parts.map((p) => {
        const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
        if (p.rotateX) g.rotateX(p.rotateX);
        if (p.rotateY) g.rotateY(p.rotateY);
        if (p.rotateZ) g.rotateZ(p.rotateZ);
        if (p.scale) g.scale(p.scale[0], p.scale[1], p.scale[2]);
        if (p.translate) g.translate(p.translate[0], p.translate[1], p.translate[2]);
        g.computeVertexNormals();
        totalVerts += g.attributes.position.count;
        return { g, shade: p.shade ?? 1.0 };
    });

    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const colors = new Float32Array(totalVerts * 3);
    const uvs = new Float32Array(totalVerts * 2);

    let offset = 0;
    for (let i = 0; i < expanded.length; i++) {
        const { g, shade } = expanded[i];
        const pos = g.attributes.position.array;
        const norm = g.attributes.normal.array;
        const uv = g.attributes.uv ? g.attributes.uv.array : null;
        const count = g.attributes.position.count;
        positions.set(pos, offset * 3);
        normals.set(norm, offset * 3);
        if (uv) {
            uvs.set(uv, offset * 2);
        }
        for (let v = 0; v < count; v++) {
            const cIdx = (offset + v) * 3;
            colors[cIdx] = shade;
            colors[cIdx + 1] = shade;
            colors[cIdx + 2] = shade;
        }
        offset += count;
        g.dispose();
    }

    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    return merged;
}

function makeJaggedCone(radius, height, radialSegs, seed) {
    const geo = new THREE.ConeGeometry(radius, height, radialSegs, 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        if (vy < height * 0.42) {
            const ang = Math.atan2(vz, vx);
            const jag = 0.80 + 0.34 * Math.sin(ang * 4.0 + seed) * Math.cos(vy * 2.1 - seed);
            pos.setXYZ(i, vx * jag, vy - Math.abs(Math.sin(ang * 3.0 + seed)) * 0.14, vz * jag);
        }
    }
    geo.computeVertexNormals();
    return geo;
}

function createPineGeometries() {
    const trunkGeo = new THREE.CylinderGeometry(0.14, 0.30, 2.7, 7);
    trunkGeo.translate(0, 1.35, 0);

    const foliageGeo = mergeGeometriesWithShade([
        { geo: makeJaggedCone(2.05, 2.7, 8, 1.1), translate: [0, 2.8, 0], shade: 0.72 },
        { geo: makeJaggedCone(1.65, 2.5, 8, 2.4), translate: [0, 4.15, 0], shade: 0.84 },
        { geo: makeJaggedCone(1.25, 2.2, 7, 3.7), translate: [0, 5.45, 0], shade: 0.93 },
        { geo: makeJaggedCone(0.82, 1.9, 7, 5.0), translate: [0, 6.65, 0], shade: 1.0 }
    ]);

    return { trunkGeo, foliageGeo };
}

function createRiparianDeciduousGeometries() {
    const trunkGeo = mergeGeometriesWithShade([
        { geo: new THREE.CylinderGeometry(0.14, 0.26, 2.5, 6), translate: [0, 1.25, 0], shade: 1.0 },
        { geo: new THREE.CylinderGeometry(0.06, 0.12, 1.6, 5), rotateZ: 0.45, translate: [-0.45, 2.55, 0.12], shade: 0.95 },
        { geo: new THREE.CylinderGeometry(0.06, 0.12, 1.5, 5), rotateZ: -0.42, translate: [0.42, 2.5, -0.1], shade: 0.95 }
    ]);

    const foliageGeo = mergeGeometriesWithShade([
        { geo: new THREE.IcosahedronGeometry(1.45, 1), translate: [0, 3.55, 0], scale: [1.18, 0.92, 1.12], shade: 0.94 },
        { geo: new THREE.IcosahedronGeometry(1.15, 1), translate: [1.0, 3.15, 0.45], scale: [1.05, 0.86, 1.0], shade: 0.85 },
        { geo: new THREE.IcosahedronGeometry(1.12, 1), translate: [-0.95, 3.2, -0.35], scale: [1.05, 0.88, 1.05], shade: 0.88 },
        { geo: new THREE.IcosahedronGeometry(0.95, 1), translate: [0.15, 4.35, -0.2], scale: [1.0, 0.85, 1.0], shade: 1.0 }
    ]);

    return { trunkGeo, foliageGeo };
}

function createMediterraneanOakGeometries() {
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.30, 2.1, 6);
    trunkGeo.translate(0, 1.05, 0);

    const foliageGeo = mergeGeometriesWithShade([
        { geo: new THREE.IcosahedronGeometry(1.60, 1), translate: [0, 3.35, 0], scale: [1.22, 0.82, 1.20], shade: 0.92 },
        { geo: new THREE.IcosahedronGeometry(1.12, 1), translate: [0.92, 2.85, 0.35], scale: [1.05, 0.84, 1.05], shade: 0.82 },
        { geo: new THREE.IcosahedronGeometry(1.08, 1), translate: [-0.82, 2.95, -0.38], scale: [1.05, 0.84, 1.05], shade: 0.86 }
    ]);

    return { trunkGeo, foliageGeo };
}

function createCypressGeometries() {
    const trunkGeo = new THREE.CylinderGeometry(0.12, 0.20, 1.4, 5);
    trunkGeo.translate(0, 0.7, 0);

    const foliageGeo = mergeGeometriesWithShade([
        { geo: new THREE.ConeGeometry(0.74, 6.4, 7), translate: [0, 4.2, 0], shade: 0.96 },
        { geo: new THREE.SphereGeometry(0.68, 7, 5), translate: [0, 1.9, 0], scale: [1.0, 1.45, 1.0], shade: 0.80 }
    ]);

    return { trunkGeo, foliageGeo };
}

function createShrubGeometry() {
    return mergeGeometriesWithShade([
        { geo: new THREE.IcosahedronGeometry(0.72, 1), translate: [0, 0.42, 0], scale: [1.18, 0.78, 1.15], shade: 0.92 },
        { geo: new THREE.IcosahedronGeometry(0.56, 1), translate: [0.46, 0.32, 0.28], scale: [1.1, 0.72, 1.0], shade: 0.82 },
        { geo: new THREE.IcosahedronGeometry(0.54, 1), translate: [-0.42, 0.34, -0.24], scale: [1.05, 0.75, 1.1], shade: 0.86 },
        { geo: new THREE.ConeGeometry(0.45, 0.85, 5), rotateX: 0.38, translate: [0.15, 0.55, -0.28], shade: 1.0 }
    ]);
}

function createReedTuftGeometry() {
    const parts = [];
    const blades = 6;
    for (let i = 0; i < blades; i++) {
        const ang = (i / blades) * Math.PI * 2 + (i % 2) * 0.22;
        const lean = 0.18 + (i % 3) * 0.11;
        const h = 0.95 + (i % 3) * 0.24;
        const blade = new THREE.ConeGeometry(0.055, h, 3, 2);
        blade.scale(1.0, 1.0, 0.28);
        blade.translate(0, h * 0.5, 0);
        parts.push({
            geo: blade,
            rotateX: lean * Math.cos(ang),
            rotateZ: lean * Math.sin(ang),
            rotateY: ang,
            translate: [Math.cos(ang) * 0.12, 0, Math.sin(ang) * 0.12],
            shade: 0.78 + (i % 3) * 0.11
        });
    }
    return mergeGeometriesWithShade(parts);
}

function createSculptedRockGeometry(seedOffset = 0, flatRatio = 0.72) {
    const geo = new THREE.IcosahedronGeometry(1.0, 1);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        const n = 0.80 + 0.28 * Math.sin(vx * 3.1 + vy * 2.3 + vz * 1.9 + seedOffset);
        pos.setXYZ(i, vx * n, vy * n * flatRatio, vz * n);
    }
    geo.computeVertexNormals();
    return geo;
}

function sampleCap(items, cap) {
    if (items.length <= cap) return items;
    const stride = items.length / cap;
    const out = new Array(cap);
    for (let i = 0; i < cap; i++) {
        out[i] = items[Math.floor(i * stride)];
    }
    return out;
}

/**
 * Builds continuous left and right riverbank terrain meshes with PBR detail textures,
 * wet shoreline GLSL roughness, cliff strata, optional satellite RGB & vegetation layers,
 * 6 dense instanced nature layers, and animated riverside reeds.
 * @param {object} level
 * @param {import('./RiverSpline.js').RiverSpline} spline
 */
export function buildTerrain(level, spline) {
    const group = new THREE.Group();
    group.name = 'TerrainGroup';

    const textures = getProceduralTextures();
    const biome = level?.biome && BIOME_PALETTES[level.biome] ? level.biome : 'pyrenees';
    const palette = BIOME_PALETTES[biome];
    const minDistToRoad = buildRoadProximityChecker(level?.roads);
    const sampleSat = createSatelliteSampler(level, spline);

    const sMin = spline.sMin;
    const sMax = spline.sMax;
    const totalLength = Math.max(10, sMax - sMin);
    const stepS = 4.2;
    const numRows = Math.max(10, Math.ceil(totalLength / stepS) + 1);

    const rowSamples = new Array(numRows);
    for (let r = 0; r < numRows; r++) {
        const s = sMin + (r / (numRows - 1)) * totalLength;
        rowSamples[r] = spline.sampleAtS(s);
    }

    const outerSteps = 12;
    const numCols = outerSteps + 2;

    const pineCandidates = [];
    const riparianCandidates = [];
    const oakCandidates = [];
    const cypressCandidates = [];
    const shrubCandidates = [];
    const reedCandidates = [];
    const rockOutcropCandidates = [];
    const wetBoulderCandidates = [];

    const rng = mulberry32(Math.round(totalLength * 13 + (level?.obstacles?.length || 1) * 97));

    const _color = new THREE.Color();
    const _satColor = new THREE.Color();

    // Shared PBR terrain material with wet shoreline gloss & steep cliff rock strata
    const terrainMat = new THREE.MeshStandardMaterial({
        map: textures.terrainAlbedoDetail,
        normalMap: textures.terrainNormalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: textures.terrainRoughnessMap,
        vertexColors: true,
        roughness: 0.94,
        metalness: 0.02
    });
    terrainMat.customProgramCacheKey = () => 'terrain-wet-strata-v1';
    terrainMat.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
            .replace(
                '#include <common>',
                /* glsl */ `
                #include <common>
                attribute float aWetMask;
                varying float vWetMask;
                varying vec3 vTerrainWorldPos;
                varying float vTerrainNy;
                `
            )
            .replace(
                '#include <project_vertex>',
                /* glsl */ `
                #include <project_vertex>
                vWetMask = aWetMask;
                vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
                vTerrainNy = normalize(mat3(modelMatrix) * objectNormal).y;
                `
            );

        shader.fragmentShader = shader.fragmentShader
            .replace(
                '#include <common>',
                /* glsl */ `
                #include <common>
                varying float vWetMask;
                varying vec3 vTerrainWorldPos;
                varying float vTerrainNy;
                `
            )
            .replace(
                '#include <color_fragment>',
                /* glsl */ `
                #include <color_fragment>
                float cliffFactor = smoothstep(0.74, 0.48, vTerrainNy);
                float strataWarp = sin(vTerrainWorldPos.x * 0.09 + vTerrainWorldPos.z * 0.11) * 1.4;
                float strataBand = sin(vTerrainWorldPos.y * 1.8 + strataWarp);
                float strataFine = cos(vTerrainWorldPos.y * 4.6 - strataWarp * 0.7) * 0.4;
                float strataShade = mix(1.0, 0.84 + 0.14 * (strataBand * 0.7 + strataFine * 0.3), cliffFactor);
                diffuseColor.rgb *= strataShade;
                diffuseColor.rgb *= mix(1.0, 0.72, clamp(vWetMask, 0.0, 1.0));
                `
            )
            .replace(
                '#include <roughnessmap_fragment>',
                /* glsl */ `
                #include <roughnessmap_fragment>
                roughnessFactor = mix(roughnessFactor, 0.22, clamp(vWetMask, 0.0, 1.0));
                `
            );
    };

    function groundedY(jx, jz, fallbackY, sHint, sink = 0.18) {
        const proj = spline.worldToRiver(jx, jz, sHint);
        const th = spline.getTerrainHeightAt(proj.s, proj.d);
        return Math.min(fallbackY, th) - sink;
    }

    function considerPlacement(wx, wy, wz, ny, s, d, distFromWater, heightAboveRiver) {
        const roadDist = minDistToRoad(wx, wz);
        const satInfo = sampleSat ? sampleSat(s, d, null) : null;
        const satVeg = satInfo && satInfo.veg !== null ? satInfo.veg : null;
        const satExact = satInfo && satInfo.vegExact !== null ? satInfo.vegExact : null;

        // 6a) Cliff rock outcrops jutting out of steep cliff faces (ny < 0.65)
        if (ny < 0.65 && heightAboveRiver > 2.2 && heightAboveRiver < 110 && roadDist > 5.0) {
            const cliffProb = satExact === 0 ? 0.36 : 0.22;
            if (rng() < cliffProb) {
                rockOutcropCandidates.push({
                    x: wx,
                    y: wy - 0.55,
                    z: wz,
                    scale: 0.9 + rng() * 1.75,
                    rotY: rng() * Math.PI * 2,
                    rotX: (rng() - 0.5) * 0.8,
                    rotZ: (rng() - 0.5) * 0.8,
                    wet: false
                });
            }
        }

        // 6b) Wet mossy boulders along shoreline
        if (distFromWater >= 0.05 && distFromWater <= 4.6 && heightAboveRiver < 1.9 && ny > 0.46 && roadDist > 4.5) {
            if (rng() < 0.38) {
                const bx = wx + (rng() - 0.5) * 0.9;
                const bz = wz + (rng() - 0.5) * 0.9;
                wetBoulderCandidates.push({
                    x: bx,
                    y: groundedY(bx, bz, wy, s, 0.22),
                    z: bz,
                    scale: 0.42 + rng() * 0.88,
                    rotY: rng() * Math.PI * 2,
                    rotX: (rng() - 0.5) * 0.5,
                    rotZ: 0,
                    wet: distFromWater < 2.1
                });
            }
        }

        // 5) Swinging riverside reeds & grass tufts (0.3m - 4.2m from water)
        if (distFromWater >= 0.3 && distFromWater <= 4.2 && heightAboveRiver < 2.3 && ny > 0.48 && roadDist > 4.2) {
            const reedProb = satExact === 0 ? 0.18 : 0.62;
            if (rng() < reedProb) {
                const rx = wx + (rng() - 0.5) * 0.8;
                const rz = wz + (rng() - 0.5) * 0.8;
                reedCandidates.push({
                    x: rx,
                    y: groundedY(rx, rz, wy, s, 0.10),
                    z: rz,
                    scale: 0.72 + rng() * 0.78,
                    rotY: rng() * Math.PI * 2,
                    tiltX: (rng() - 0.5) * 0.14,
                    tiltZ: (rng() - 0.5) * 0.14
                });
            }
        }

        // Skip trees/shrubs where satellite marks barren rock cliff (satVeg === 0)
        if (satExact === 0) return;

        // Allow trees & shrubs on steeper canyon slopes up to ny > 0.44
        if (ny <= 0.44 || heightAboveRiver >= 108 || distFromWater <= 1.8) return;

        // 2) Riparian deciduous trees (Alders/Willows/Poplars) overhanging banks (2.2 - 18m) or satVeg === 4
        const inRiparianBand = distFromWater >= 2.2 && distFromWater <= 18.0 && heightAboveRiver < 12.0;
        if ((satExact === 4 || (inRiparianBand && (satVeg === null || satVeg >= 1.5))) && roadDist > 6.5) {
            const ripProb = satExact === 4 ? 0.34 : 0.22 * palette.treeDensity;
            if (rng() < ripProb) {
                const tx = wx + (rng() - 0.5) * 1.4;
                const tz = wz + (rng() - 0.5) * 1.4;
                riparianCandidates.push({
                    x: tx,
                    y: groundedY(tx, tz, wy, s, 0.28),
                    z: tz,
                    scale: 0.75 + rng() * 0.68,
                    rotY: rng() * Math.PI * 2,
                    tiltX: (rng() - 0.5) * 0.10,
                    tiltZ: (rng() - 0.5) * 0.10
                });
            }
        }

        // 1 & 3) Conifers & Mediterranean Holm Oaks / Cypresses
        if (distFromWater > 4.2 && distFromWater < 185 && roadDist > 7.2) {
            const forestWeight = satVeg !== null ? clamp((satVeg - 0.8) / 2.2, 0.15, 1.35) : palette.treeDensity;
            const spawnProb = 0.28 * forestWeight;

            if (rng() < spawnProb) {
                const tx = wx + (rng() - 0.5) * 1.8;
                const tz = wz + (rng() - 0.5) * 1.8;
                const treeItem = {
                    x: tx,
                    y: groundedY(tx, tz, wy, s, 0.32),
                    z: tz,
                    scale: 0.76 + rng() * 0.78,
                    rotY: rng() * Math.PI * 2,
                    tiltX: (rng() - 0.5) * 0.08,
                    tiltZ: (rng() - 0.5) * 0.08
                };

                if (satExact === 3) {
                    pineCandidates.push(treeItem);
                } else if (palette.treeStyle === 'mediterranean') {
                    if (rng() < 0.26) cypressCandidates.push(treeItem);
                    else oakCandidates.push(treeItem);
                } else if (palette.treeStyle === 'mixed') {
                    if (rng() < 0.58) pineCandidates.push(treeItem);
                    else if (rng() < 0.22) cypressCandidates.push(treeItem);
                    else oakCandidates.push(treeItem);
                } else {
                    pineCandidates.push(treeItem);
                }
            }
        }

        // 4) Dense understory shrubs, mountain bushes & ferns (satVeg >= 2 or rocky ledges)
        if (distFromWater > 1.8 && distFromWater < 165 && roadDist > 4.5) {
            const shrubBoost = satVeg !== null ? (satVeg >= 2 ? 1.25 : 0.45) : 1.0;
            const ledgeBoost = ny < 0.70 ? 1.15 : 1.0;
            if (rng() < 0.30 * shrubBoost * ledgeBoost) {
                const sx = wx + (rng() - 0.5) * 1.4;
                const sz = wz + (rng() - 0.5) * 1.4;
                shrubCandidates.push({
                    x: sx,
                    y: groundedY(sx, sz, wy, s, 0.26),
                    z: sz,
                    scale: 0.65 + rng() * 0.95,
                    rotY: rng() * Math.PI * 2,
                    tiltX: (rng() - 0.5) * 0.12,
                    tiltZ: (rng() - 0.5) * 0.12
                });
            }
        }
    }

    function buildBankSide(side) {
        const vertCount = numRows * numCols;
        const positions = new Float32Array(vertCount * 3);
        const colors = new Float32Array(vertCount * 3);
        const uvs = new Float32Array(vertCount * 2);
        const wetMasks = new Float32Array(vertCount);
        const waterYPerVert = new Float32Array(vertCount);
        const distPerVert = new Float32Array(vertCount);
        const distToWaterPerVert = new Float32Array(vertCount);
        const sPerVert = new Float32Array(vertCount);

        for (let r = 0; r < numRows; r++) {
            const sample = rowSamples[r];
            const halfW = sample.width * 0.5;
            const innerReach = Math.max(0.5, halfW - 1.5);
            const shoreD = halfW + 0.45;
            const startOutD = halfW + 2.6;
            const maxD = 210;

            for (let k = 0; k < numCols; k++) {
                const profileIdx = side < 0 ? (numCols - 1 - k) : k;

                let absD;
                let relH;
                if (profileIdx === 0) {
                    absD = innerReach;
                    relH = -0.85;
                } else if (profileIdx === 1) {
                    absD = shoreD;
                    relH = 0.20;
                } else {
                    const u = (profileIdx - 2) / (outerSteps - 1);
                    absD = startOutD + (maxD - startOutD) * Math.pow(u, 1.55);
                    const worldH = spline.getTerrainHeightAt(sample.s, side * absD);
                    relH = worldH - sample.pos.y;
                }

                const d = side * absD;
                const wx = sample.pos.x + sample.right.x * d;
                const wz = sample.pos.z + sample.right.z * d;

                let noiseAmp = 0;
                if (profileIdx >= 2) {
                    const distFromShore = Math.max(0, absD - halfW);
                    const roadDist = minDistToRoad(wx, wz);
                    const roadClear = smoothstep(5.0, 12.0, roadDist);
                    noiseAmp = smoothstep(3.0, 26.0, distFromShore) * 1.15 * roadClear;
                }
                const wy = sample.pos.y + relH + hashNoise2D(wx, wz) * noiseAmp;

                const idx = r * numCols + k;
                positions[idx * 3] = wx;
                positions[idx * 3 + 1] = wy;
                positions[idx * 3 + 2] = wz;

                // World-scaled UVs (~12m per tile)
                uvs[idx * 2] = wx * 0.085;
                uvs[idx * 2 + 1] = wz * 0.085;

                waterYPerVert[idx] = sample.pos.y;
                distPerVert[idx] = d;
                distToWaterPerVert[idx] = absD - halfW;
                sPerVert[idx] = sample.s;
            }
        }

        const indexCount = (numRows - 1) * (numCols - 1) * 6;
        const indices = vertCount > 65535 ? new Uint32Array(indexCount) : new Uint16Array(indexCount);
        let ptr = 0;
        for (let r = 0; r < numRows - 1; r++) {
            for (let c = 0; c < numCols - 1; c++) {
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

        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
        geometry.setIndex(new THREE.BufferAttribute(indices, 1));
        geometry.computeVertexNormals();

        const normalAttr = geometry.attributes.normal;

        for (let idx = 0; idx < vertCount; idx++) {
            const wx = positions[idx * 3];
            const wy = positions[idx * 3 + 1];
            const wz = positions[idx * 3 + 2];
            const ny = clamp(normalAttr.getY(idx), 0, 1);
            const heightAboveRiver = wy - waterYPerVert[idx];
            const distFromWater = distToWaterPerVert[idx];
            const s = sPerVert[idx];
            const d = distPerVert[idx];

            // Wet shoreline mask (< 3.5m from water and near water elevation)
            const wetDist = 1.0 - smoothstep(0.6, 3.5, distFromWater);
            const wetElev = 1.0 - smoothstep(0.6, 2.3, heightAboveRiver);
            wetMasks[idx] = clamp(wetDist * wetElev, 0, 1);

            // Biome base vegetation blend
            const patch = 0.5 + 0.5 * hashNoise2D(wx * 0.45, wz * 0.45);
            _color.copy(palette.meadow).lerp(palette.forest, smoothstep(0.25, 0.8, patch));

            // Steep rock faces
            const rockMask = smoothstep(0.78, 0.52, ny);
            _color.lerp(palette.cliff, rockMask);

            // Blend ~45% real satellite RGB into earth/forest/limestone terrain before wet stone & snowline
            if (sampleSat) {
                const satRes = sampleSat(s, d, _satColor);
                if (satRes.hasColor) {
                    _color.lerp(_satColor, 0.45);
                }
            }

            // Crisp shoreline wet stones & dry gravel transition
            if (distFromWater < 5.5 && heightAboveRiver < 2.8) {
                const wetStoneMask = 1 - smoothstep(-0.2, 2.2, distFromWater);
                const dryShoreMask = 1 - smoothstep(1.2, 5.5, distFromWater);
                _color.lerp(palette.dryBank, dryShoreMask * 0.85);
                _color.lerp(palette.wetStone, wetStoneMask);
            }

            // High Pyrenean / Alpine snow caps
            if (heightAboveRiver > palette.snowline) {
                const snowAlt = smoothstep(palette.snowline, palette.snowline + 26, heightAboveRiver);
                const snowSlope = smoothstep(0.45, 0.72, ny);
                _color.lerp(palette.snow, snowAlt * snowSlope);
            }

            colors[idx * 3] = _color.r;
            colors[idx * 3 + 1] = _color.g;
            colors[idx * 3 + 2] = _color.b;
        }

        // Scatter nature candidates across interior cells (with extra sub-samples on wide outer slope bands)
        for (let r = 0; r < numRows - 1; r++) {
            for (let k = 1; k < numCols - 1; k++) {
                const idx = r * numCols + k;
                const wx = positions[idx * 3];
                const wy = positions[idx * 3 + 1];
                const wz = positions[idx * 3 + 2];
                const ny = clamp(normalAttr.getY(idx), 0, 1);
                const distFromWater = distToWaterPerVert[idx];
                const heightAboveRiver = wy - waterYPerVert[idx];

                considerPlacement(wx, wy, wz, ny, sPerVert[idx], distPerVert[idx], distFromWater, heightAboveRiver);

                // Sub-sample wide outer valley cells so distant hillsides look richly forested
                if (k < numCols - 2) {
                    const idxNext = r * numCols + (k + 1);
                    const spanD = Math.abs(distPerVert[idxNext] - distPerVert[idx]);
                    if (spanD > 10) {
                        const subCount = spanD > 24 ? 2 : 1;
                        for (let sc = 0; sc < subCount; sc++) {
                            const f = (sc + 0.5) / subCount + (rng() - 0.5) * 0.25;
                            const tf = clamp(f, 0.1, 0.9);
                            const sx = lerp(wx, positions[idxNext * 3], tf);
                            const sy = lerp(wy, positions[idxNext * 3 + 1], tf);
                            const sz = lerp(wz, positions[idxNext * 3 + 2], tf);
                            const sny = lerp(ny, clamp(normalAttr.getY(idxNext), 0, 1), tf);
                            const sd = lerp(distPerVert[idx], distPerVert[idxNext], tf);
                            const sDistWater = lerp(distFromWater, distToWaterPerVert[idxNext], tf);
                            const sHeight = sy - lerp(waterYPerVert[idx], waterYPerVert[idxNext], tf);
                            considerPlacement(sx, sy, sz, sny, sPerVert[idx], sd, sDistWater, sHeight);
                        }
                    }
                }
            }
        }

        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        geometry.setAttribute('aWetMask', new THREE.BufferAttribute(wetMasks, 1));
        geometry.computeBoundingSphere();

        const mesh = new THREE.Mesh(geometry, terrainMat);
        mesh.name = side < 0 ? 'TerrainLeftBank' : 'TerrainRightBank';
        mesh.receiveShadow = true;
        mesh.castShadow = true;
        return mesh;
    }

    group.add(buildBankSide(-1));
    group.add(buildBankSide(1));

    const dummy = new THREE.Object3D();
    const tmpCol = new THREE.Color();

    // Shared bark material with procedural bark texture & normal map
    const trunkMat = new THREE.MeshStandardMaterial({
        map: textures.barkTexture,
        normalMap: textures.barkNormal,
        normalScale: new THREE.Vector2(1.0, 1.0),
        roughness: 0.90,
        metalness: 0.02
    });

    const foliageMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.86,
        metalness: 0.02
    });

    function buildTreeLayer(items, cap, geos, colorPalette, label) {
        const chosen = sampleCap(items, cap);
        if (chosen.length === 0) return;

        const trunks = new THREE.InstancedMesh(geos.trunkGeo, trunkMat, chosen.length);
        const foliage = new THREE.InstancedMesh(geos.foliageGeo, foliageMat, chosen.length);
        trunks.name = `${label}Trunks`;
        foliage.name = `${label}Foliage`;
        trunks.castShadow = true;
        trunks.receiveShadow = true;
        foliage.castShadow = true;
        foliage.receiveShadow = true;

        for (let i = 0; i < chosen.length; i++) {
            const t = chosen[i];
            dummy.position.set(t.x, t.y, t.z);
            dummy.rotation.set(t.tiltX, t.rotY, t.tiltZ);
            dummy.scale.setScalar(t.scale);
            dummy.updateMatrix();
            trunks.setMatrixAt(i, dummy.matrix);
            foliage.setMatrixAt(i, dummy.matrix);

            const hex = colorPalette[Math.floor(rng() * colorPalette.length)];
            tmpCol.setHex(hex);
            foliage.setColorAt(i, tmpCol);
        }
        trunks.instanceMatrix.needsUpdate = true;
        foliage.instanceMatrix.needsUpdate = true;
        if (foliage.instanceColor) foliage.instanceColor.needsUpdate = true;
        group.add(trunks);
        group.add(foliage);
    }

    // Layer 1: Pyrenees Pines / Firs (cap 2800)
    buildTreeLayer(pineCandidates, 2800, createPineGeometries(), palette.foliageColors, 'Pine');

    // Layer 2: Riparian Deciduous Trees - Alders / Willows / Poplars (cap 900)
    buildTreeLayer(riparianCandidates, 900, createRiparianDeciduousGeometries(), palette.riparianColors, 'Riparian');

    // Layer 3: Mediterranean Holm Oaks & Cypresses
    buildTreeLayer(oakCandidates, 1050, createMediterraneanOakGeometries(), palette.foliageColors, 'HolmOak');
    buildTreeLayer(cypressCandidates, 350, createCypressGeometries(), palette.foliageColors, 'Cypress');

    // Layer 4: Dense Understory Shrubs, Mountain Bushes & Ferns (cap 3000)
    const chosenShrubs = sampleCap(shrubCandidates, 3000);
    if (chosenShrubs.length > 0) {
        const shrubGeo = createShrubGeometry();
        const shrubInst = new THREE.InstancedMesh(shrubGeo, foliageMat, chosenShrubs.length);
        shrubInst.name = 'UnderstoryShrubs';
        shrubInst.castShadow = true;
        shrubInst.receiveShadow = true;

        for (let i = 0; i < chosenShrubs.length; i++) {
            const s = chosenShrubs[i];
            dummy.position.set(s.x, s.y, s.z);
            dummy.rotation.set(s.tiltX, s.rotY, s.tiltZ);
            dummy.scale.set(s.scale * (0.9 + rng() * 0.3), s.scale * (0.75 + rng() * 0.4), s.scale * (0.9 + rng() * 0.3));
            dummy.updateMatrix();
            shrubInst.setMatrixAt(i, dummy.matrix);

            const hex = palette.shrubColors[Math.floor(rng() * palette.shrubColors.length)];
            tmpCol.setHex(hex);
            shrubInst.setColorAt(i, tmpCol);
        }
        shrubInst.instanceMatrix.needsUpdate = true;
        if (shrubInst.instanceColor) shrubInst.instanceColor.needsUpdate = true;
        group.add(shrubInst);
    }

    // Layer 5: Swinging Riverside Reeds & Grass Tufts (cap 1800) with GPU wind sway
    const reedUniforms = { uTime: { value: 0 } };
    const chosenReeds = sampleCap(reedCandidates, 1800);
    if (chosenReeds.length > 0) {
        const reedGeo = createReedTuftGeometry();
        const reedMat = new THREE.MeshStandardMaterial({
            vertexColors: true,
            roughness: 0.80,
            metalness: 0.02,
            side: THREE.DoubleSide
        });
        reedMat.customProgramCacheKey = () => 'riverside-reeds-wind-v1';
        reedMat.onBeforeCompile = (shader) => {
            shader.uniforms.uTime = reedUniforms.uTime;
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', '#include <common>\nuniform float uTime;\n')
                .replace(
                    '#include <begin_vertex>',
                    /* glsl */ `
                    #include <begin_vertex>
                    #ifdef USE_INSTANCING
                        vec4 reedWorld = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
                    #else
                        vec4 reedWorld = modelMatrix * vec4(transformed, 1.0);
                    #endif
                    float tipH = clamp(transformed.y / 1.35, 0.0, 1.0);
                    float sway = sin(uTime * 2.4 + reedWorld.x * 0.42 + reedWorld.z * 0.37) * 0.14
                               + cos(uTime * 4.1 + reedWorld.x * 0.85) * 0.04;
                    transformed.x += sway * tipH * tipH;
                    transformed.z += sway * 0.65 * tipH * tipH;
                    `
                );
        };

        const reedInst = new THREE.InstancedMesh(reedGeo, reedMat, chosenReeds.length);
        reedInst.name = 'RiversideReeds';
        reedInst.castShadow = false;
        reedInst.receiveShadow = true;

        for (let i = 0; i < chosenReeds.length; i++) {
            const rd = chosenReeds[i];
            dummy.position.set(rd.x, rd.y, rd.z);
            dummy.rotation.set(rd.tiltX, rd.rotY, rd.tiltZ);
            dummy.scale.set(rd.scale, rd.scale * (0.85 + rng() * 0.45), rd.scale);
            dummy.updateMatrix();
            reedInst.setMatrixAt(i, dummy.matrix);

            const hex = palette.reedColors[Math.floor(rng() * palette.reedColors.length)];
            tmpCol.setHex(hex);
            reedInst.setColorAt(i, tmpCol);
        }
        reedInst.instanceMatrix.needsUpdate = true;
        if (reedInst.instanceColor) reedInst.instanceColor.needsUpdate = true;
        group.add(reedInst);
    }

    // Layer 6: 3D Sculpted Cliff Rock Outcrops & Wet Mossy Boulders (cap 1100 total)
    const maxOutcrops = 450;
    const chosenOutcrops = sampleCap(rockOutcropCandidates, maxOutcrops);
    const chosenWetBoulders = sampleCap(wetBoulderCandidates, 1100 - chosenOutcrops.length);

    if (chosenOutcrops.length > 0) {
        const outcropGeo = createSculptedRockGeometry(1.7, 0.88);
        const outcropMat = new THREE.MeshStandardMaterial({
            map: textures.rockAlbedo,
            normalMap: textures.cliffNormalMap,
            normalScale: new THREE.Vector2(1.15, 1.15),
            roughness: 0.84,
            metalness: 0.04
        });
        const outcropInst = new THREE.InstancedMesh(outcropGeo, outcropMat, chosenOutcrops.length);
        outcropInst.name = 'CliffRockOutcrops';
        outcropInst.castShadow = true;
        outcropInst.receiveShadow = true;

        for (let i = 0; i < chosenOutcrops.length; i++) {
            const r = chosenOutcrops[i];
            dummy.position.set(r.x, r.y, r.z);
            dummy.rotation.set(r.rotX, r.rotY, r.rotZ);
            dummy.scale.set(r.scale * (0.9 + rng() * 0.4), r.scale * (0.75 + rng() * 0.45), r.scale * (0.85 + rng() * 0.4));
            dummy.updateMatrix();
            outcropInst.setMatrixAt(i, dummy.matrix);

            tmpCol.copy(palette.cliff).lerp(palette.dryBank, rng() * 0.35);
            outcropInst.setColorAt(i, tmpCol);
        }
        outcropInst.instanceMatrix.needsUpdate = true;
        if (outcropInst.instanceColor) outcropInst.instanceColor.needsUpdate = true;
        group.add(outcropInst);
    }

    if (chosenWetBoulders.length > 0) {
        const cobbleGeo = createSculptedRockGeometry(0.0, 0.65);
        const cobbleMat = new THREE.MeshStandardMaterial({
            map: textures.rockAlbedo,
            normalMap: textures.rockNormal,
            normalScale: new THREE.Vector2(0.95, 0.95),
            roughness: 0.36,
            metalness: 0.06
        });
        const cobbleInst = new THREE.InstancedMesh(cobbleGeo, cobbleMat, chosenWetBoulders.length);
        cobbleInst.name = 'WetMossyBoulders';
        cobbleInst.castShadow = true;
        cobbleInst.receiveShadow = true;

        const mossTint = new THREE.Color(0x3a5832);
        for (let i = 0; i < chosenWetBoulders.length; i++) {
            const c = chosenWetBoulders[i];
            dummy.position.set(c.x, c.y, c.z);
            dummy.rotation.set(c.rotX, c.rotY, c.rotZ);
            dummy.scale.set(c.scale * (0.9 + rng() * 0.35), c.scale * 0.72, c.scale * (0.9 + rng() * 0.35));
            dummy.updateMatrix();
            cobbleInst.setMatrixAt(i, dummy.matrix);

            tmpCol.copy(c.wet ? palette.wetStone : palette.dryBank).lerp(palette.cliff, rng() * 0.32);
            if (c.wet && rng() < 0.42) {
                tmpCol.lerp(mossTint, 0.30);
            }
            cobbleInst.setColorAt(i, tmpCol);
        }
        cobbleInst.instanceMatrix.needsUpdate = true;
        if (cobbleInst.instanceColor) cobbleInst.instanceColor.needsUpdate = true;
        group.add(cobbleInst);
    }

    function update(elapsed) {
        reedUniforms.uTime.value = elapsed || 0;
    }

    return { group, update };
}
