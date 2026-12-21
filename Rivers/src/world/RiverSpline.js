import * as THREE from 'three';

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const _tmpA = new THREE.Vector3();
const _tmpB = new THREE.Vector3();
const _tmpC = new THREE.Vector3();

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

const BASIN_STATION_COUNT = 12;
const BASIN_STEP_METERS = 15;
const BASIN_SLOPE_FLATTEN_METERS = 45;
const BASIN_MIN_BASE_SPEED = 2.4;

/**
 * Spatial river centerline representation providing arc-length sampling,
 * world-to-river coordinate projection, and terrain elevation lookup.
 */
export class RiverSpline {
    /**
     * @param {object} level - Parsed level JSON matching the river level contract.
     */
    constructor(level) {
        this.level = level || {};
        const raw = Array.isArray(level?.centerline) ? level.centerline : [];
        this.stations = raw.map((st, idx) => ({
            s: Number.isFinite(st.s) ? st.s : idx * 10,
            x: st.x || 0,
            y: st.y || 0,
            z: st.z || 0,
            width: Number.isFinite(st.width) ? st.width : 18,
            slope: Number.isFinite(st.slope) ? st.slope : 0,
            baseSpeed: Number.isFinite(st.baseSpeed) ? st.baseSpeed : 5,
            lat: st.lat ?? 0,
            lon: st.lon ?? 0,
            pos: new THREE.Vector3(st.x || 0, st.y || 0, st.z || 0),
            tangent: new THREE.Vector3(0, 0, -1),
            right: new THREE.Vector3(1, 0, 0),
            up: new THREE.Vector3(0, 1, 0),
            curvature: 0,
            rapidIntensity: 0,
            rapidName: ''
        }));

        this.rapidZones = Array.isArray(level?.rapidZones) ? level.rapidZones : [];
        this.terrainOffsets = Array.isArray(level?.terrainOffsets)
            ? level.terrainOffsets.slice()
            : [-200, -120, -65, -32, -16, 16, 32, 65, 120, 200];
        this.terrainHeights = Array.isArray(level?.terrainHeights)
            ? level.terrainHeights.map((row) => (Array.isArray(row) ? row.slice() : []))
            : [];

        const n = this.stations.length;
        this.sMin = n > 0 ? this.stations[0].s : 0;
        this.sMax = n > 0 ? this.stations[n - 1].s : 0;
        this.finishS = this.sMax;

        this._appendFinishBasin();

        this._precomputeFrames();
        this._precomputeRapids();
        this._buildSpatialGrid();
    }

    _appendFinishBasin() {
        const n = this.stations.length;
        if (n < 2) return;

        const prev = this.stations[n - 2];
        const last = this.stations[n - 1];

        let dirX = last.x - prev.x;
        let dirZ = last.z - prev.z;
        const dirLen = Math.hypot(dirX, dirZ);
        if (dirLen < 1e-6) {
            dirX = 0;
            dirZ = -1;
        } else {
            dirX /= dirLen;
            dirZ /= dirLen;
        }

        const dsPrev = Math.max(0.5, last.s - prev.s);
        const rawDropSlope = (prev.y - last.y) / dsPrev;
        const startSlope = Number.isFinite(rawDropSlope) && rawDropSlope >= 0
            ? clamp(rawDropSlope, 0, 0.25)
            : clamp(Number.isFinite(last.slope) ? last.slope : 0, 0, 0.25);

        const lastWidth = Number.isFinite(last.width) ? last.width : 18;
        const targetWidth = Math.min(58, Math.max(lastWidth * 2.15, lastWidth + 14));
        const lastBaseSpeed = Number.isFinite(last.baseSpeed) ? last.baseSpeed : 5;

        const dLatPerMeter = (Number.isFinite(last.lat) && Number.isFinite(prev.lat))
            ? (last.lat - prev.lat) / dsPrev
            : 0;
        const dLonPerMeter = (Number.isFinite(last.lon) && Number.isFinite(prev.lon))
            ? (last.lon - prev.lon) / dsPrev
            : 0;

        const hasTerrain = this.terrainHeights.length > 0;
        const baseTerrainRow = hasTerrain
            ? (this.terrainHeights[this.terrainHeights.length - 1] || []).slice()
            : null;
        const offsets = this.terrainOffsets;
        const maxAbsOff = offsets.reduce((m, o) => Math.max(m, Math.abs(o)), 1);

        let curX = last.x;
        let curY = last.y;
        let curZ = last.z;
        let curS = last.s;

        for (let idx = 0; idx < BASIN_STATION_COUNT; idx++) {
            const stepNum = idx + 1;
            const u = stepNum / BASIN_STATION_COUNT;
            const distPastFinish = stepNum * BASIN_STEP_METERS;
            const midDist = distPastFinish - BASIN_STEP_METERS * 0.5;

            const slopeFade = smoothstep(0, 1, clamp(midDist / BASIN_SLOPE_FLATTEN_METERS, 0, 1));
            const localSlope = startSlope * (1 - slopeFade);
            const dropY = localSlope * BASIN_STEP_METERS;

            curX += dirX * BASIN_STEP_METERS;
            curZ += dirZ * BASIN_STEP_METERS;
            curY -= dropY;
            curS += BASIN_STEP_METERS;

            const widenT = smoothstep(0, 1, u);
            const width = lerp(lastWidth, targetWidth, widenT);
            const baseSpeed = lerp(lastBaseSpeed, BASIN_MIN_BASE_SPEED, widenT);

            this.stations.push({
                s: curS,
                x: curX,
                y: curY,
                z: curZ,
                width,
                slope: distPastFinish >= BASIN_SLOPE_FLATTEN_METERS ? 0 : localSlope,
                baseSpeed,
                lat: (last.lat ?? 0) + dLatPerMeter * distPastFinish,
                lon: (last.lon ?? 0) + dLonPerMeter * distPastFinish,
                pos: new THREE.Vector3(curX, curY, curZ),
                tangent: new THREE.Vector3(dirX, 0, dirZ),
                right: new THREE.Vector3(1, 0, 0),
                up: new THREE.Vector3(0, 1, 0),
                curvature: 0,
                rapidIntensity: 0,
                rapidName: ''
            });

            if (hasTerrain && baseTerrainRow) {
                const halfW = width * 0.5;
                const row = new Array(offsets.length);
                const isClosing = idx >= BASIN_STATION_COUNT - 3;
                const closeT = isClosing ? (idx - (BASIN_STATION_COUNT - 3)) / 2 : 0; // 0, 0.5, 1 for idx 9..11
                const ridgeLift = isClosing ? lerp(12, 38, closeT) : 0;

                for (let j = 0; j < offsets.length; j++) {
                    const absOff = Math.abs(offsets[j]);
                    const baseH = Number.isFinite(baseTerrainRow[j]) ? baseTerrainRow[j] : 0;

                    // Widen shoreline margin cleanly as the deceleration basin expands
                    let h = baseH;
                    if (absOff <= halfW + 4.5) {
                        h = lerp(baseH, Math.min(baseH, 0.8), widenT);
                    } else if (absOff <= halfW + 18) {
                        const marginFrac = clamp((absOff - (halfW + 4.5)) / 13.5, 0, 1);
                        const softBank = lerp(1.0, Math.min(baseH, 6.0), marginFrac);
                        h = lerp(baseH, softBank, widenT * 0.65);
                    }

                    // Raise outer & closing terrain over the last 3 stations (idx = 9..11)
                    if (isClosing) {
                        const outerNorm = clamp((absOff - halfW) / Math.max(1, maxAbsOff - halfW), 0, 1);
                        const bowlWeight = 0.28 + 0.72 * Math.pow(outerNorm, 0.75);
                        h = Math.max(h, 0) + ridgeLift * bowlWeight;
                    }

                    row[j] = h;
                }

                this.terrainHeights.push(row);
            }
        }

        this.sMax = this.stations[this.stations.length - 1].s;
    }

    _precomputeFrames() {
        const n = this.stations.length;
        if (n === 0) return;

        if (n === 1) {
            this.stations[0].tangent.set(0, 0, -1);
            this.stations[0].right.set(1, 0, 0);
            this.stations[0].up.set(0, 1, 0);
            return;
        }

        for (let i = 0; i < n; i++) {
            const st = this.stations[i];
            const prev = this.stations[Math.max(0, i - 1)];
            const next = this.stations[Math.min(n - 1, i + 1)];

            st.tangent.subVectors(next.pos, prev.pos);
            if (st.tangent.lengthSq() < 1e-8) {
                st.tangent.set(0, 0, -1);
            } else {
                st.tangent.normalize();
            }

            // Right normal = tangent x (0, 1, 0) normalized
            st.right.crossVectors(st.tangent, WORLD_UP);
            if (st.right.lengthSq() < 1e-8) {
                st.right.set(1, 0, 0);
            } else {
                st.right.normalize();
            }

            st.up.crossVectors(st.right, st.tangent).normalize();
        }

        for (let i = 0; i < n; i++) {
            const prev = this.stations[Math.max(0, i - 1)];
            const next = this.stations[Math.min(n - 1, i + 1)];
            const ds = Math.max(0.5, next.s - prev.s);
            // Signed horizontal curvature: positive turns right, negative turns left
            const crossY = prev.tangent.z * next.tangent.x - prev.tangent.x * next.tangent.z;
            const dotXZ = clamp(prev.tangent.x * next.tangent.x + prev.tangent.z * next.tangent.z, -1, 1);
            const angle = Math.atan2(crossY, dotXZ);
            this.stations[i].curvature = angle / ds;
        }
    }

    _precomputeRapids() {
        for (let i = 0; i < this.stations.length; i++) {
            const st = this.stations[i];
            const r = this._evalRapidAtS(st.s);
            st.rapidIntensity = r.intensity;
            st.rapidName = r.name;
        }
    }

    _evalRapidAtS(s) {
        if (Number.isFinite(this.finishS) && s >= this.finishS) {
            return { intensity: 0, name: '' };
        }
        let bestIntensity = 0;
        let bestName = '';
        const fade = 6.0;
        for (let i = 0; i < this.rapidZones.length; i++) {
            const rz = this.rapidZones[i];
            if (s >= rz.sStart - fade && s <= rz.sEnd + fade) {
                let weight = 1.0;
                if (s < rz.sStart) {
                    weight = clamp((s - (rz.sStart - fade)) / fade, 0, 1);
                } else if (s > rz.sEnd) {
                    weight = clamp(((rz.sEnd + fade) - s) / fade, 0, 1);
                }
                const val = (rz.intensity || 0) * weight;
                if (val > bestIntensity) {
                    bestIntensity = val;
                    bestName = rz.name || '';
                }
            }
        }
        return { intensity: bestIntensity, name: bestName };
    }

    _buildSpatialGrid() {
        this.cellSize = 40;
        this.grid = new Map();
        const n = this.stations.length;
        for (let i = 0; i < n - 1; i++) {
            const a = this.stations[i].pos;
            const b = this.stations[i + 1].pos;
            const minX = Math.floor(Math.min(a.x, b.x) / this.cellSize) - 1;
            const maxX = Math.floor(Math.max(a.x, b.x) / this.cellSize) + 1;
            const minZ = Math.floor(Math.min(a.z, b.z) / this.cellSize) - 1;
            const maxZ = Math.floor(Math.max(a.z, b.z) / this.cellSize) + 1;
            for (let gx = minX; gx <= maxX; gx++) {
                for (let gz = minZ; gz <= maxZ; gz++) {
                    const key = `${gx},${gz}`;
                    let list = this.grid.get(key);
                    if (!list) {
                        list = [];
                        this.grid.set(key, list);
                    }
                    list.push(i);
                }
            }
        }
    }

    _findSegmentIndex(s) {
        const n = this.stations.length;
        if (n <= 1) return 0;
        if (s <= this.sMin) return 0;
        if (s >= this.sMax) return n - 2;

        let lo = 0;
        let hi = n - 2;
        while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            const s0 = this.stations[mid].s;
            const s1 = this.stations[mid + 1].s;
            if (s < s0) {
                hi = mid - 1;
            } else if (s > s1) {
                lo = mid + 1;
            } else {
                return mid;
            }
        }
        return clamp(lo, 0, n - 2);
    }

    /**
     * Sample interpolated river state at arc-length distance s (meters).
     * @param {number} s
     */
    sampleAtS(s) {
        const n = this.stations.length;
        if (n === 0) {
            return {
                s: 0,
                pos: new THREE.Vector3(),
                tangent: new THREE.Vector3(0, 0, -1),
                right: new THREE.Vector3(1, 0, 0),
                up: new THREE.Vector3(0, 1, 0),
                width: 18,
                slope: 0,
                baseSpeed: 5,
                curvature: 0,
                rapidIntensity: 0,
                rapidName: ''
            };
        }
        if (n === 1) {
            const st = this.stations[0];
            return {
                s: st.s,
                pos: st.pos.clone(),
                tangent: st.tangent.clone(),
                right: st.right.clone(),
                up: st.up.clone(),
                width: st.width,
                slope: st.slope,
                baseSpeed: st.baseSpeed,
                curvature: st.curvature,
                rapidIntensity: st.rapidIntensity,
                rapidName: st.rapidName
            };
        }

        const clampedS = clamp(s, this.sMin, this.sMax);
        const i = this._findSegmentIndex(clampedS);
        const a = this.stations[i];
        const b = this.stations[i + 1];
        const ds = Math.max(1e-5, b.s - a.s);
        const t = clamp((clampedS - a.s) / ds, 0, 1);

        // Cubic Hermite interpolation in XZ for smooth bends; linear in Y to avoid vertical overshoot
        const t2 = t * t;
        const t3 = t2 * t;
        const h00 = 2 * t3 - 3 * t2 + 1;
        const h10 = t3 - 2 * t2 + t;
        const h01 = -2 * t3 + 3 * t2;
        const h11 = t3 - t2;

        // Horizontal tangent scale using XZ arc distance
        const dx = b.pos.x - a.pos.x;
        const dz = b.pos.z - a.pos.z;
        const chordXZ = Math.hypot(dx, dz);
        const scale = Math.max(ds * 0.85, chordXZ);

        const px = h00 * a.pos.x + h10 * a.tangent.x * scale + h01 * b.pos.x + h11 * b.tangent.x * scale;
        const pz = h00 * a.pos.z + h10 * a.tangent.z * scale + h01 * b.pos.z + h11 * b.tangent.z * scale;
        const py = lerp(a.pos.y, b.pos.y, t);
        const pos = new THREE.Vector3(px, py, pz);

        // Curve derivative for tangent
        const dh00 = 6 * t2 - 6 * t;
        const dh10 = 3 * t2 - 4 * t + 1;
        const dh01 = -6 * t2 + 6 * t;
        const dh11 = 3 * t2 - 2 * t;

        const tx = dh00 * a.pos.x + dh10 * a.tangent.x * scale + dh01 * b.pos.x + dh11 * b.tangent.x * scale;
        const tz = dh00 * a.pos.z + dh10 * a.tangent.z * scale + dh01 * b.pos.z + dh11 * b.tangent.z * scale;
        const ty = b.pos.y - a.pos.y;

        const tangent = new THREE.Vector3(tx, ty, tz);
        if (tangent.lengthSq() < 1e-8) {
            tangent.lerpVectors(a.tangent, b.tangent, t);
        }
        tangent.normalize();

        const right = new THREE.Vector3().crossVectors(tangent, WORLD_UP);
        if (right.lengthSq() < 1e-8) {
            right.lerpVectors(a.right, b.right, t);
        }
        right.normalize();

        const up = new THREE.Vector3().crossVectors(right, tangent).normalize();
        const rapid = this._evalRapidAtS(clampedS);

        return {
            s: clampedS,
            pos,
            tangent,
            right,
            up,
            width: lerp(a.width, b.width, t),
            slope: lerp(a.slope, b.slope, t),
            baseSpeed: lerp(a.baseSpeed, b.baseSpeed, t),
            curvature: lerp(a.curvature, b.curvature, t),
            rapidIntensity: rapid.intensity,
            rapidName: rapid.name
        };
    }

    _closestOnSegmentXZ(x, z, idx) {
        const a = this.stations[idx];
        const b = this.stations[idx + 1];
        const vx = b.pos.x - a.pos.x;
        const vz = b.pos.z - a.pos.z;
        const lenSq = vx * vx + vz * vz;
        let u = 0;
        if (lenSq > 1e-8) {
            u = clamp(((x - a.pos.x) * vx + (z - a.pos.z) * vz) / lenSq, 0, 1);
        }
        const cx = a.pos.x + vx * u;
        const cz = a.pos.z + vz * u;
        const distSq = (x - cx) * (x - cx) + (z - cz) * (z - cz);
        return { u, distSq };
    }

    /**
     * Project world XZ position onto river spline, returning { s, d, sample }.
     * Uses a fast local search around hintS when provided, with spatial-grid and full-scan fallbacks.
     * @param {number} x
     * @param {number} z
     * @param {number|null} hintS
     */
    worldToRiver(x, z, hintS = null) {
        const n = this.stations.length;
        if (n === 0) {
            const sample = this.sampleAtS(0);
            return { s: 0, d: 0, sample };
        }
        if (n === 1) {
            const sample = this.sampleAtS(this.sMin);
            const d = (x - sample.pos.x) * sample.right.x + (z - sample.pos.z) * sample.right.z;
            return { s: sample.s, d, sample };
        }

        let bestIdx = 0;
        let bestU = 0;
        let bestDistSq = Infinity;

        if (hintS !== null && Number.isFinite(hintS)) {
            const centerIdx = this._findSegmentIndex(hintS);
            const lo = Math.max(0, centerIdx - 18);
            const hi = Math.min(n - 2, centerIdx + 18);
            for (let i = lo; i <= hi; i++) {
                const res = this._closestOnSegmentXZ(x, z, i);
                if (res.distSq < bestDistSq) {
                    bestDistSq = res.distSq;
                    bestIdx = i;
                    bestU = res.u;
                }
            }
        }

        // If no hint or point is far from local window, check spatial grid then full scan if needed
        if (bestDistSq > 55 * 55) {
            const gx = Math.floor(x / this.cellSize);
            const gz = Math.floor(z / this.cellSize);
            let checkedGrid = false;
            for (let dx = -1; dx <= 1; dx++) {
                for (let dz = -1; dz <= 1; dz++) {
                    const list = this.grid.get(`${gx + dx},${gz + dz}`);
                    if (!list) continue;
                    checkedGrid = true;
                    for (let k = 0; k < list.length; k++) {
                        const i = list[k];
                        const res = this._closestOnSegmentXZ(x, z, i);
                        if (res.distSq < bestDistSq) {
                            bestDistSq = res.distSq;
                            bestIdx = i;
                            bestU = res.u;
                        }
                    }
                }
            }

            if (!checkedGrid || bestDistSq > 120 * 120) {
                for (let i = 0; i < n - 1; i++) {
                    const res = this._closestOnSegmentXZ(x, z, i);
                    if (res.distSq < bestDistSq) {
                        bestDistSq = res.distSq;
                        bestIdx = i;
                        bestU = res.u;
                    }
                }
            }
        }

        // Refine s slightly along the smooth Hermite curve
        const a = this.stations[bestIdx];
        const b = this.stations[bestIdx + 1];
        let sEst = lerp(a.s, b.s, bestU);
        let sample = this.sampleAtS(sEst);

        // Two tangential projection correction steps for smooth Hermite accuracy
        for (let step = 0; step < 2; step++) {
            const dx = x - sample.pos.x;
            const dz = z - sample.pos.z;
            const along = dx * sample.tangent.x + dz * sample.tangent.z;
            if (Math.abs(along) < 0.02) break;
            sEst = clamp(sEst + along, this.sMin, this.sMax);
            sample = this.sampleAtS(sEst);
        }

        const d = (x - sample.pos.x) * sample.right.x + (z - sample.pos.z) * sample.right.z;
        return { s: sample.s, d, sample };
    }

    /**
     * Interpolated relative height from terrainOffsets / terrainHeights at (s, d),
     * or returns sample.pos.y if inside the water channel.
     * @param {number} s
     * @param {number} d
     */
    getTerrainHeightAt(s, d) {
        const sample = this.sampleAtS(s);
        const halfW = sample.width * 0.5;
        if (Math.abs(d) <= halfW || this.stations.length === 0 || this.terrainHeights.length === 0) {
            return sample.pos.y;
        }

        const n = this.stations.length;
        const clampedS = clamp(s, this.sMin, this.sMax);
        const i = this._findSegmentIndex(clampedS);
        const iNext = Math.min(n - 1, i + 1);
        const ds = this.stations[iNext].s - this.stations[i].s;
        const t = ds > 1e-5 ? clamp((clampedS - this.stations[i].s) / ds, 0, 1) : 0;

        const rowA = this.terrainHeights[i] || [];
        const rowB = this.terrainHeights[iNext] || rowA;
        const offsets = this.terrainOffsets;
        const numCols = offsets.length;

        if (numCols === 0) return sample.pos.y;

        const side = d < 0 ? -1 : 1;
        const absD = Math.abs(d);

        // Collect strictly outward profile points on this side starting from (halfW, 0)
        let prevOffset = halfW;
        let prevHeight = 0;

        if (side < 0) {
            // Negative offsets are ordered from -200 to -16; scan from inner (-16) outward (-200)
            for (let j = numCols - 1; j >= 0; j--) {
                const off = offsets[j];
                if (off >= 0) continue;
                const absOff = -off;
                if (absOff <= halfW + 0.25) continue;

                const hA = Number.isFinite(rowA[j]) ? rowA[j] : 0;
                const hB = Number.isFinite(rowB[j]) ? rowB[j] : hA;
                const h = lerp(hA, hB, t);

                if (absD <= absOff) {
                    const frac = clamp((absD - prevOffset) / Math.max(1e-4, absOff - prevOffset), 0, 1);
                    return sample.pos.y + lerp(prevHeight, h, frac);
                }
                prevOffset = absOff;
                prevHeight = h;
            }
        } else {
            // Positive offsets are ordered from 16 to 200; scan inner -> outer
            for (let j = 0; j < numCols; j++) {
                const off = offsets[j];
                if (off <= 0) continue;
                const absOff = off;
                if (absOff <= halfW + 0.25) continue;

                const hA = Number.isFinite(rowA[j]) ? rowA[j] : 0;
                const hB = Number.isFinite(rowB[j]) ? rowB[j] : hA;
                const h = lerp(hA, hB, t);

                if (absD <= absOff) {
                    const frac = clamp((absD - prevOffset) / Math.max(1e-4, absOff - prevOffset), 0, 1);
                    return sample.pos.y + lerp(prevHeight, h, frac);
                }
                prevOffset = absOff;
                prevHeight = h;
            }
        }

        return sample.pos.y + prevHeight;
    }

    /**
     * Convert river-local coordinates (s, d, yOffset) to world-space Vector3.
     * @param {number} s
     * @param {number} d
     * @param {number} yOffset
     */
    localToWorld(s, d, yOffset = 0) {
        const sample = this.sampleAtS(s);
        _tmpA.copy(sample.pos);
        _tmpA.addScaledVector(sample.right, d);
        _tmpA.y += yOffset;
        return _tmpA.clone();
    }
}
