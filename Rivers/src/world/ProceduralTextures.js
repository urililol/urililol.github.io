import * as THREE from 'three';

const SIZE = 512;

let cachedTextures = null;

function hash2i(ix, iy, seed) {
    let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
    n = (n ^ (n >>> 13)) | 0;
    n = Math.imul(n, 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function periodicNoise(u, v, period, seed) {
    const x = u * period;
    const y = v * period;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;

    // Quintic smoothstep for artifact-free normal derivatives
    const sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);

    const ix0 = ((x0 % period) + period) % period;
    const iy0 = ((y0 % period) + period) % period;
    const ix1 = (ix0 + 1) % period;
    const iy1 = (iy0 + 1) % period;

    const a = hash2i(ix0, iy0, seed);
    const b = hash2i(ix1, iy0, seed);
    const c = hash2i(ix0, iy1, seed);
    const d = hash2i(ix1, iy1, seed);

    const ab = a + (b - a) * sx;
    const cd = c + (d - c) * sx;
    return ab + (cd - ab) * sy;
}

function periodicFbm(u, v, basePeriod, octaves, seed) {
    let value = 0;
    let amp = 0.5;
    let norm = 0;
    let period = basePeriod;
    for (let o = 0; o < octaves; o++) {
        value += amp * periodicNoise(u, v, period, seed + o * 31);
        norm += amp;
        amp *= 0.5;
        period *= 2;
    }
    return value / norm;
}

function createCanvas(size = SIZE) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    return canvas;
}

function finalizeTexture(canvas, isSRGB) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.needsUpdate = true;
    tex._wasDisposed = false;
    tex.addEventListener('dispose', () => {
        tex._wasDisposed = true;
    });
    return tex;
}

function buildNormalFromHeight(heightField, size, strength) {
    const canvas = createCanvas(size);
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(size, size);
    const data = img.data;

    for (let y = 0; y < size; y++) {
        const yPrev = (y - 1 + size) % size;
        const yNext = (y + 1) % size;
        for (let x = 0; x < size; x++) {
            const xPrev = (x - 1 + size) % size;
            const xNext = (x + 1) % size;

            // Central difference; v points upward (smaller canvas y = larger v)
            const dhdu = (heightField[y * size + xNext] - heightField[y * size + xPrev]) * 0.5;
            const dhdv = (heightField[yPrev * size + x] - heightField[yNext * size + x]) * 0.5;

            let nx = -dhdu * strength;
            let ny = -dhdv * strength;
            let nz = 1.0;
            const invLen = 1.0 / Math.hypot(nx, ny, nz);
            nx *= invLen;
            ny *= invLen;
            nz *= invLen;

            const idx = (y * size + x) * 4;
            data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
            data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
            data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
            data[idx + 3] = 255;
        }
    }

    ctx.putImageData(img, 0, 0);
    return finalizeTexture(canvas, false);
}

function buildTerrainMaps() {
    const size = SIZE;
    const height = new Float32Array(size * size);

    const albedoCanvas = createCanvas(size);
    const albedoCtx = albedoCanvas.getContext('2d');
    const albedoImg = albedoCtx.createImageData(size, size);
    const aData = albedoImg.data;

    const roughCanvas = createCanvas(size);
    const roughCtx = roughCanvas.getContext('2d');
    const roughImg = roughCtx.createImageData(size, size);
    const rData = roughImg.data;

    for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
            const u = x / size;
            const macro = periodicFbm(u, v, 8, 4, 101);
            const micro = periodicFbm(u, v, 32, 3, 211);
            const grain = periodicNoise(u, v, 128, 307);

            const h = macro * 0.58 + micro * 0.30 + grain * 0.12;
            height[y * size + x] = h;

            // Neutral-bright organic detail so vertex color multiplication stays vivid
            const mottled = 0.78 + h * 0.28 + (grain - 0.5) * 0.08;
            const warmTint = (macro - 0.5) * 0.08;
            const r = Math.max(0, Math.min(255, Math.round((mottled + warmTint * 0.5) * 255)));
            const g = Math.max(0, Math.min(255, Math.round((mottled + 0.02) * 255)));
            const b = Math.max(0, Math.min(255, Math.round((mottled - warmTint * 0.6) * 255)));

            const idx = (y * size + x) * 4;
            aData[idx] = r;
            aData[idx + 1] = g;
            aData[idx + 2] = b;
            aData[idx + 3] = 255;

            // Roughness map (G channel used by Three.js): matte organic 0.76..0.98
            const roughVal = Math.max(175, Math.min(252, Math.round((0.76 + (1.0 - micro) * 0.18 + grain * 0.06) * 255)));
            rData[idx] = roughVal;
            rData[idx + 1] = roughVal;
            rData[idx + 2] = roughVal;
            rData[idx + 3] = 255;
        }
    }

    albedoCtx.putImageData(albedoImg, 0, 0);
    roughCtx.putImageData(roughImg, 0, 0);

    return {
        terrainAlbedoDetail: finalizeTexture(albedoCanvas, true),
        terrainNormalMap: buildNormalFromHeight(height, size, 3.6),
        terrainRoughnessMap: finalizeTexture(roughCanvas, false)
    };
}

function buildCliffNormalMap() {
    const size = SIZE;
    const height = new Float32Array(size * size);

    for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
            const u = x / size;
            const warp = periodicFbm(u, v, 6, 3, 409) * 0.14;
            // Stratified horizontal sedimentary rock ledges
            const strataWave = Math.sin((v + warp) * Math.PI * 2.0 * 10.0);
            const strataSteps = Math.sin((v + warp * 0.6) * Math.PI * 2.0 * 24.0) * 0.35;
            const fractures = Math.abs(periodicFbm(u * 2.0, v * 0.5, 16, 3, 521) - 0.5) * 2.0;
            const micro = periodicNoise(u, v, 96, 613);

            height[y * size + x] = strataWave * 0.42 + strataSteps * 0.25 - fractures * 0.28 + micro * 0.16;
        }
    }

    return buildNormalFromHeight(height, size, 5.2);
}

function buildBarkMaps() {
    const size = SIZE;
    const height = new Float32Array(size * size);
    const canvas = createCanvas(size);
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(size, size);
    const data = img.data;

    for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
            const u = x / size;
            // Elongated vertical bark ridges & deep fissures
            const warp = periodicFbm(u, v, 8, 2, 701) * 0.06;
            const ridge = periodicNoise((u + warp) % 1, v, 24, 719);
            const fissure = Math.pow(Math.abs(Math.sin((u + warp * 1.4) * Math.PI * 2.0 * 14.0)), 0.55);
            const fine = periodicFbm(u, v, 48, 3, 757);
            const h = ridge * 0.45 + fissure * 0.4 + fine * 0.15;
            height[y * size + x] = h;

            const shade = 0.32 + h * 0.58;
            const idx = (y * size + x) * 4;
            data[idx] = Math.max(0, Math.min(255, Math.round(shade * 145)));
            data[idx + 1] = Math.max(0, Math.min(255, Math.round(shade * 106)));
            data[idx + 2] = Math.max(0, Math.min(255, Math.round(shade * 78)));
            data[idx + 3] = 255;
        }
    }

    ctx.putImageData(img, 0, 0);
    return {
        barkTexture: finalizeTexture(canvas, true),
        barkNormal: buildNormalFromHeight(height, size, 4.8)
    };
}

function buildRockMaps() {
    const size = SIZE;
    const height = new Float32Array(size * size);
    const canvas = createCanvas(size);
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(size, size);
    const data = img.data;

    for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
            const u = x / size;
            const macro = periodicFbm(u, v, 8, 4, 809);
            const crackNoise = Math.abs(periodicFbm(u, v, 16, 3, 853) - 0.5) * 2.0;
            const speckles = periodicNoise(u, v, 96, 887);
            const microSpeck = periodicNoise(u, v, 192, 919);

            const crackMask = Math.min(1.0, crackNoise * 2.4);
            const h = (macro * 0.58 + speckles * 0.28 + microSpeck * 0.14) * (0.55 + 0.45 * crackMask);
            height[y * size + x] = h;

            // Granite / limestone mineral flecks
            const mineral = speckles > 0.76 ? 1.14 : (microSpeck < 0.24 ? 0.72 : 1.0);
            const base = (0.52 + macro * 0.34) * (0.62 + 0.38 * crackMask) * mineral;
            const idx = (y * size + x) * 4;
            data[idx] = Math.max(0, Math.min(255, Math.round(base * 228)));
            data[idx + 1] = Math.max(0, Math.min(255, Math.round(base * 224)));
            data[idx + 2] = Math.max(0, Math.min(255, Math.round(base * 218)));
            data[idx + 3] = 255;
        }
    }

    ctx.putImageData(img, 0, 0);
    return {
        rockAlbedo: finalizeTexture(canvas, true),
        rockNormal: buildNormalFromHeight(height, size, 4.4)
    };
}

function buildAsphaltTexture() {
    const size = SIZE;
    const canvas = createCanvas(size);
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(size, size);
    const data = img.data;

    for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
            const u = x / size;
            const patch = periodicFbm(u, v, 8, 3, 1009);
            const agg1 = periodicNoise(u, v, 128, 1049);
            const agg2 = periodicNoise(u, v, 256, 1091);

            // Dark asphalt tar with fine aggregate mineral specks
            let lum = 0.22 + patch * 0.08 + (agg1 - 0.5) * 0.09;
            if (agg2 > 0.84) lum += 0.11;
            else if (agg2 < 0.14) lum -= 0.06;

            // Subtle longitudinal tire wear darkening near lane centers
            const laneWear = Math.sin(u * Math.PI * 4.0) * 0.015;
            lum = Math.max(0.10, Math.min(0.45, lum + laneWear));

            const c = Math.round(lum * 255);
            const idx = (y * size + x) * 4;
            data[idx] = c;
            data[idx + 1] = Math.min(255, c + 2);
            data[idx + 2] = Math.min(255, c + 5);
            data[idx + 3] = 255;
        }
    }

    ctx.putImageData(img, 0, 0);
    return finalizeTexture(canvas, true);
}

/**
 * Returns a cached singleton of 512x512 procedural CanvasTexture PBR maps.
 */
export function getProceduralTextures() {
    if (!cachedTextures) {
        const terrain = buildTerrainMaps();
        const cliffNormalMap = buildCliffNormalMap();
        const bark = buildBarkMaps();
        const rock = buildRockMaps();
        const asphaltTexture = buildAsphaltTexture();

        cachedTextures = {
            terrainAlbedoDetail: terrain.terrainAlbedoDetail,
            terrainNormalMap: terrain.terrainNormalMap,
            terrainRoughnessMap: terrain.terrainRoughnessMap,
            cliffNormalMap,
            barkTexture: bark.barkTexture,
            barkNormal: bark.barkNormal,
            rockAlbedo: rock.rockAlbedo,
            rockNormal: rock.rockNormal,
            asphaltTexture
        };
    } else {
        // Re-flag upload if a level cleanup disposed GPU resources while keeping singleton canvases
        for (const tex of Object.values(cachedTextures)) {
            if (tex && tex._wasDisposed) {
                tex._wasDisposed = false;
                tex.needsUpdate = true;
            }
        }
    }
    return cachedTextures;
}
