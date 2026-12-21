import * as THREE from 'three';
import { getProceduralTextures } from './ProceduralTextures.js';

const WORLD_UP = new THREE.Vector3(0, 1, 0);

function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
}

function createLowPolyVehicle(variant) {
    const group = new THREE.Group();
    const configs = [
        { body: 0xd1382c, cabin: 0xe6e9ed, len: 3.9, wid: 1.75, h: 0.72, cabH: 0.58, isVan: false },
        { body: 0xf0ead6, cabin: 0x3b8c88, len: 4.9, wid: 1.95, h: 1.05, cabH: 0.68, isVan: true },
        { body: 0x2f5d8c, cabin: 0xdbe3eb, len: 4.3, wid: 1.85, h: 0.84, cabH: 0.62, isVan: false },
        { body: 0xe89b25, cabin: 0xf4f6f8, len: 4.6, wid: 1.90, h: 0.98, cabH: 0.62, isVan: true }
    ];
    const cfg = configs[variant % configs.length];

    // Metallic automotive PBR finish so PMREM sky/sun reflections gleam
    const bodyMat = new THREE.MeshStandardMaterial({ color: cfg.body, roughness: 0.28, metalness: 0.75 });
    const cabinMat = new THREE.MeshStandardMaterial({ color: cfg.cabin, roughness: 0.28, metalness: 0.75 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x1e2e3d, roughness: 0.12, metalness: 0.88 });
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1d2024, roughness: 0.85, metalness: 0.08 });
    const headMat = new THREE.MeshBasicMaterial({ color: 0xfff5c0 });
    const tailMat = new THREE.MeshBasicMaterial({ color: 0xff2b2b });

    const body = new THREE.Mesh(new THREE.BoxGeometry(cfg.wid, cfg.h, cfg.len), bodyMat);
    body.position.y = 0.34 + cfg.h * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const cabLen = cfg.isVan ? cfg.len * 0.74 : cfg.len * 0.54;
    const cabZ = cfg.isVan ? -cfg.len * 0.05 : -cfg.len * 0.06;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(cfg.wid * 0.88, cfg.cabH, cabLen), cabinMat);
    cabin.position.set(0, 0.34 + cfg.h + cfg.cabH * 0.48, cabZ);
    cabin.castShadow = true;
    cabin.receiveShadow = true;
    group.add(cabin);

    const windshield = new THREE.Mesh(
        new THREE.BoxGeometry(cfg.wid * 0.80, cfg.cabH * 0.65, cabLen * 0.92),
        glassMat
    );
    windshield.position.copy(cabin.position);
    windshield.position.z += 0.06;
    group.add(windshield);

    const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 10);
    wheelGeo.rotateZ(Math.PI * 0.5);
    const wheelOffsets = [
        [-cfg.wid * 0.48, 0.34, cfg.len * 0.31],
        [cfg.wid * 0.48, 0.34, cfg.len * 0.31],
        [-cfg.wid * 0.48, 0.34, -cfg.len * 0.31],
        [cfg.wid * 0.48, 0.34, -cfg.len * 0.31]
    ];
    for (let i = 0; i < wheelOffsets.length; i++) {
        const w = new THREE.Mesh(wheelGeo, wheelMat);
        w.position.set(wheelOffsets[i][0], wheelOffsets[i][1], wheelOffsets[i][2]);
        group.add(w);
    }

    const lightGeo = new THREE.BoxGeometry(0.28, 0.16, 0.08);
    for (const sx of [-cfg.wid * 0.34, cfg.wid * 0.34]) {
        const hl = new THREE.Mesh(lightGeo, headMat);
        hl.position.set(sx, 0.58, cfg.len * 0.5 + 0.02);
        group.add(hl);

        const tl = new THREE.Mesh(lightGeo, tailMat);
        tl.position.set(sx, 0.58, -cfg.len * 0.5 - 0.02);
        group.add(tl);
    }

    return group;
}

/**
 * Builds elevated textured asphalt valley roads, stone-clad arched river bridges,
 * reflective metallic guardrails, road markings, and animated metallic PBR traffic.
 * @param {object} level
 * @param {import('./RiverSpline.js').RiverSpline} spline
 */
export function buildRoads(level, spline) {
    const group = new THREE.Group();
    group.name = 'RoadsGroup';

    const textures = getProceduralTextures();
    const roads = Array.isArray(level?.roads) ? level.roads : [];
    const roadPolylines = [];

    const asphaltMat = new THREE.MeshStandardMaterial({
        map: textures.asphaltTexture,
        color: 0xffffff,
        roughness: 0.85,
        metalness: 0.06
    });
    const shoulderMat = new THREE.MeshStandardMaterial({
        color: 0x575249,
        roughness: 0.95,
        metalness: 0.02
    });
    const stoneBridgeMat = new THREE.MeshStandardMaterial({
        map: textures.rockAlbedo,
        normalMap: textures.rockNormal,
        normalScale: new THREE.Vector2(0.9, 0.9),
        color: 0x9b968b,
        roughness: 0.86,
        metalness: 0.05
    });
    const railMat = new THREE.MeshStandardMaterial({
        color: 0xc2ccd6,
        roughness: 0.28,
        metalness: 0.75
    });
    const whiteMarkingMat = new THREE.MeshBasicMaterial({ color: 0xf2f4ee });
    const yellowMarkingMat = new THREE.MeshBasicMaterial({ color: 0xf0c239 });

    const guardrailPostPositions = [];

    for (let rIdx = 0; rIdx < roads.length; rIdx++) {
        const road = roads[rIdx];
        const rawPts = Array.isArray(road?.points) ? road.points : [];
        if (rawPts.length < 2) continue;

        const ctrlPts = [];
        for (let i = 0; i < rawPts.length; i++) {
            const p = rawPts[i];
            if (i === 0 || Math.hypot(p.x - rawPts[i - 1].x, p.z - rawPts[i - 1].z) > 0.5) {
                ctrlPts.push(new THREE.Vector3(p.x || 0, p.y || 0, p.z || 0));
            }
        }
        if (ctrlPts.length < 2) continue;

        const curve = new THREE.CatmullRomCurve3(ctrlPts, false, 'catmullrom', 0.4);
        const approxLen = curve.getLength();
        if (approxLen < 5) continue;

        const numSamples = Math.max(12, Math.ceil(approxLen / 3.5) + 1);
        const samples = new Array(numSamples);

        let hintS = null;
        for (let i = 0; i < numSamples; i++) {
            const u = i / (numSamples - 1);
            const pt = curve.getPointAt(u);
            const riverInfo = spline.worldToRiver(pt.x, pt.z, hintS);
            hintS = riverInfo.s;

            const halfRiverW = riverInfo.sample.width * 0.5;
            const inBridgeSpan = Math.abs(riverInfo.d) < halfRiverW + 3.0;
            const terrainY = spline.getTerrainHeightAt(riverInfo.s, riverInfo.d);
            const landY = Math.max(pt.y, terrainY + 0.36, riverInfo.sample.pos.y + 0.75);

            samples[i] = {
                x: pt.x,
                y: landY,
                z: pt.z,
                waterY: riverInfo.sample.pos.y,
                riverCenterX: riverInfo.sample.pos.x,
                riverCenterZ: riverInfo.sample.pos.z,
                riverD: riverInfo.d,
                riverHalfW: halfRiverW,
                inBridge: inBridgeSpan,
                forward: new THREE.Vector3(),
                right: new THREE.Vector3(),
                distAlong: 0
            };
        }

        // Elevate bridge spans with smooth approach ramps and gentle arch
        let idx = 0;
        while (idx < numSamples) {
            if (!samples[idx].inBridge) {
                idx++;
                continue;
            }
            const spanStart = idx;
            while (idx < numSamples && samples[idx].inBridge) idx++;
            const spanEnd = idx - 1;

            const rampSamples = 5;
            const zoneStart = Math.max(0, spanStart - rampSamples);
            const zoneEnd = Math.min(numSamples - 1, spanEnd + rampSamples);

            let maxWaterY = -Infinity;
            for (let k = spanStart; k <= spanEnd; k++) {
                if (samples[k].waterY > maxWaterY) maxWaterY = samples[k].waterY;
            }
            const deckBaseY = maxWaterY + 4.8;

            for (let k = zoneStart; k <= zoneEnd; k++) {
                let blend = 1.0;
                if (k < spanStart) {
                    blend = smoothstep(zoneStart, spanStart, k);
                } else if (k > spanEnd) {
                    blend = 1.0 - smoothstep(spanEnd, zoneEnd, k);
                }
                const spanFrac = spanEnd > spanStart ? (k - spanStart) / (spanEnd - spanStart) : 0.5;
                const arch = (k >= spanStart && k <= spanEnd) ? Math.sin(clamp(spanFrac, 0, 1) * Math.PI) * 1.45 : 0;
                const targetY = Math.max(samples[k].y, deckBaseY + arch);
                samples[k].y = samples[k].y * (1 - blend) + targetY * blend;
            }

            // Place stone bridge piers near riverbanks
            const pierIndices = [spanStart, spanEnd];
            if (spanEnd - spanStart >= 10) {
                pierIndices.push(Math.floor((spanStart + spanEnd) * 0.5));
            }
            for (let p = 0; p < pierIndices.length; p++) {
                const sPt = samples[pierIndices[p]];
                const pierH = Math.max(5.0, sPt.y - sPt.waterY + 4.0);
                const pierGeo = new THREE.BoxGeometry(1.4, pierH, 5.6);
                const pier = new THREE.Mesh(pierGeo, stoneBridgeMat);
                pier.position.set(sPt.x, sPt.y - pierH * 0.5 - 0.3, sPt.z);
                const nextPt = samples[Math.min(numSamples - 1, pierIndices[p] + 1)];
                const prevPt = samples[Math.max(0, pierIndices[p] - 1)];
                pier.rotation.y = Math.atan2(nextPt.x - prevPt.x, nextPt.z - prevPt.z) + Math.PI * 0.5;
                pier.castShadow = true;
                pier.receiveShadow = true;
                group.add(pier);
            }
        }

        // Compute frames and cumulative distances
        let totalRoadLen = 0;
        for (let i = 0; i < numSamples; i++) {
            const prev = samples[Math.max(0, i - 1)];
            const next = samples[Math.min(numSamples - 1, i + 1)];
            if (i > 0) {
                totalRoadLen += Math.hypot(
                    samples[i].x - samples[i - 1].x,
                    samples[i].y - samples[i - 1].y,
                    samples[i].z - samples[i - 1].z
                );
            }
            samples[i].distAlong = totalRoadLen;
            samples[i].forward.set(next.x - prev.x, next.y - prev.y, next.z - prev.z).normalize();
            samples[i].right.crossVectors(samples[i].forward, WORLD_UP);
            if (samples[i].right.lengthSq() < 1e-6) {
                samples[i].right.set(1, 0, 0);
            } else {
                samples[i].right.normalize();
            }
        }

        const isTrack = road.type === 'track' || road.type === 'unclassified';
        const roadWidth = isTrack ? 4.8 : 6.5;
        const halfW = roadWidth * 0.5;
        const shoulderW = 1.45;

        const asphaltVerts = new Float32Array(numSamples * 2 * 3);
        const asphaltUvs = new Float32Array(numSamples * 2 * 2);
        const shoulderVerts = new Float32Array(numSamples * 4 * 3);

        for (let i = 0; i < numSamples; i++) {
            const s = samples[i];
            const skirtDrop = s.inBridge ? -0.85 : -2.6;
            const skirtOut = s.inBridge ? 0.35 : shoulderW;
            const vAlong = s.distAlong * 0.22;

            // Asphalt left & right
            asphaltVerts[i * 6 + 0] = s.x - s.right.x * halfW;
            asphaltVerts[i * 6 + 1] = s.y;
            asphaltVerts[i * 6 + 2] = s.z - s.right.z * halfW;

            asphaltVerts[i * 6 + 3] = s.x + s.right.x * halfW;
            asphaltVerts[i * 6 + 4] = s.y;
            asphaltVerts[i * 6 + 5] = s.z + s.right.z * halfW;

            asphaltUvs[i * 4 + 0] = 0.0;
            asphaltUvs[i * 4 + 1] = vAlong;
            asphaltUvs[i * 4 + 2] = 1.0;
            asphaltUvs[i * 4 + 3] = vAlong;

            // Shoulder 4 columns
            const base = i * 12;
            shoulderVerts[base + 0] = s.x - s.right.x * (halfW + skirtOut);
            shoulderVerts[base + 1] = s.y + skirtDrop;
            shoulderVerts[base + 2] = s.z - s.right.z * (halfW + skirtOut);

            shoulderVerts[base + 3] = s.x - s.right.x * halfW;
            shoulderVerts[base + 4] = s.y - 0.02;
            shoulderVerts[base + 5] = s.z - s.right.z * halfW;

            shoulderVerts[base + 6] = s.x + s.right.x * halfW;
            shoulderVerts[base + 7] = s.y - 0.02;
            shoulderVerts[base + 8] = s.z + s.right.z * halfW;

            shoulderVerts[base + 9] = s.x + s.right.x * (halfW + skirtOut);
            shoulderVerts[base + 10] = s.y + skirtDrop;
            shoulderVerts[base + 11] = s.z + s.right.z * (halfW + skirtOut);
        }

        const asphaltIndices = numSamples * 2 > 65535
            ? new Uint32Array((numSamples - 1) * 6)
            : new Uint16Array((numSamples - 1) * 6);
        const shoulderIndices = numSamples * 4 > 65535
            ? new Uint32Array((numSamples - 1) * 12)
            : new Uint16Array((numSamples - 1) * 12);
        let aPtr = 0;
        let sPtr = 0;
        for (let i = 0; i < numSamples - 1; i++) {
            const a00 = i * 2;
            const a10 = a00 + 1;
            const a01 = (i + 1) * 2;
            const a11 = a01 + 1;
            asphaltIndices[aPtr++] = a00;
            asphaltIndices[aPtr++] = a10;
            asphaltIndices[aPtr++] = a01;
            asphaltIndices[aPtr++] = a10;
            asphaltIndices[aPtr++] = a11;
            asphaltIndices[aPtr++] = a01;

            for (const c of [0, 2]) {
                const s00 = i * 4 + c;
                const s10 = s00 + 1;
                const s01 = (i + 1) * 4 + c;
                const s11 = s01 + 1;
                shoulderIndices[sPtr++] = s00;
                shoulderIndices[sPtr++] = s10;
                shoulderIndices[sPtr++] = s01;
                shoulderIndices[sPtr++] = s10;
                shoulderIndices[sPtr++] = s11;
                shoulderIndices[sPtr++] = s01;
            }
        }

        const asphaltGeo = new THREE.BufferGeometry();
        asphaltGeo.setAttribute('position', new THREE.BufferAttribute(asphaltVerts, 3));
        asphaltGeo.setAttribute('uv', new THREE.BufferAttribute(asphaltUvs, 2));
        asphaltGeo.setIndex(new THREE.BufferAttribute(asphaltIndices, 1));
        asphaltGeo.computeVertexNormals();
        const asphaltMesh = new THREE.Mesh(asphaltGeo, asphaltMat);
        asphaltMesh.name = `RoadAsphalt_${road.ref || rIdx}`;
        asphaltMesh.receiveShadow = true;
        group.add(asphaltMesh);

        const shoulderGeo = new THREE.BufferGeometry();
        shoulderGeo.setAttribute('position', new THREE.BufferAttribute(shoulderVerts, 3));
        shoulderGeo.setIndex(new THREE.BufferAttribute(shoulderIndices, 1));
        shoulderGeo.computeVertexNormals();
        const shoulderMesh = new THREE.Mesh(shoulderGeo, shoulderMat);
        shoulderMesh.receiveShadow = true;
        shoulderMesh.castShadow = true;
        group.add(shoulderMesh);

        // Dashed centerline + crisp edge lines
        const dashPositions = [];
        const dashIndices = [];
        const edgePositions = [];
        const edgeIndices = [];

        const pushQuad = (posArr, idxArr, p0, p1, p2, p3) => {
            const base = posArr.length / 3;
            posArr.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
            idxArr.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
        };

        for (let i = 0; i < numSamples - 1; i++) {
            const a = samples[i];
            const b = samples[i + 1];

            if (!isTrack) {
                for (const side of [-1, 1]) {
                    const eo = side * (halfW - 0.25);
                    const ew = 0.10;
                    pushQuad(
                        edgePositions,
                        edgeIndices,
                        { x: a.x + a.right.x * (eo - ew), y: a.y + 0.03, z: a.z + a.right.z * (eo - ew) },
                        { x: a.x + a.right.x * (eo + ew), y: a.y + 0.03, z: a.z + a.right.z * (eo + ew) },
                        { x: b.x + b.right.x * (eo - ew), y: b.y + 0.03, z: b.z + b.right.z * (eo - ew) },
                        { x: b.x + b.right.x * (eo + ew), y: b.y + 0.03, z: b.z + b.right.z * (eo + ew) }
                    );
                }
            }

            if (Math.floor(a.distAlong / 4.0) % 2 === 0) {
                const cw = 0.09;
                pushQuad(
                    dashPositions,
                    dashIndices,
                    { x: a.x - a.right.x * cw, y: a.y + 0.035, z: a.z - a.right.z * cw },
                    { x: a.x + a.right.x * cw, y: a.y + 0.035, z: a.z + a.right.z * cw },
                    { x: b.x - b.right.x * cw, y: b.y + 0.035, z: b.z - b.right.z * cw },
                    { x: b.x + b.right.x * cw, y: b.y + 0.035, z: b.z + b.right.z * cw }
                );
            }
        }

        if (dashPositions.length > 0) {
            const dashGeo = new THREE.BufferGeometry();
            dashGeo.setAttribute('position', new THREE.Float32BufferAttribute(dashPositions, 3));
            dashGeo.setIndex(dashIndices);
            const useYellow = road.type === 'secondary' || road.type === 'tertiary' || isTrack;
            const dashMesh = new THREE.Mesh(dashGeo, useYellow ? yellowMarkingMat : whiteMarkingMat);
            group.add(dashMesh);
        }
        if (edgePositions.length > 0) {
            const edgeGeo = new THREE.BufferGeometry();
            edgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(edgePositions, 3));
            edgeGeo.setIndex(edgeIndices);
            group.add(new THREE.Mesh(edgeGeo, whiteMarkingMat));
        }

        // Metallic guardrails on river-facing side when near river
        const railPositions = [];
        const railIndices = [];
        for (let i = 0; i < numSamples - 1; i++) {
            const a = samples[i];
            const b = samples[i + 1];
            const nearRiver = Math.abs(a.riverD) < a.riverHalfW + 46;
            if (!nearRiver) continue;

            const toRiverX = a.riverCenterX - a.x;
            const toRiverZ = a.riverCenterZ - a.z;
            const sideA = (toRiverX * a.right.x + toRiverZ * a.right.z) >= 0 ? 1 : -1;
            const sideB = sideA;

            const offsetA = sideA * (halfW - 0.12);
            const offsetB = sideB * (halfW - 0.12);

            const ax = a.x + a.right.x * offsetA;
            const az = a.z + a.right.z * offsetA;
            const bx = b.x + b.right.x * offsetB;
            const bz = b.z + b.right.z * offsetB;

            const base = railPositions.length / 3;
            railPositions.push(
                ax, a.y + 0.58, az,
                ax, a.y + 0.78, az,
                bx, b.y + 0.58, bz,
                bx, b.y + 0.78, bz
            );
            railIndices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);

            if (i % 2 === 0) {
                guardrailPostPositions.push({ x: ax, y: a.y + 0.36, z: az });
            }
        }

        if (railPositions.length > 0) {
            const railGeo = new THREE.BufferGeometry();
            railGeo.setAttribute('position', new THREE.Float32BufferAttribute(railPositions, 3));
            railGeo.setIndex(railIndices);
            railGeo.computeVertexNormals();
            const railDoubleMat = railMat.clone();
            railDoubleMat.side = THREE.DoubleSide;
            const railMesh = new THREE.Mesh(railGeo, railDoubleMat);
            railMesh.castShadow = true;
            group.add(railMesh);
        }

        roadPolylines.push({ samples, totalLength: totalRoadLen });
    }

    // Instanced metallic guardrail posts
    if (guardrailPostPositions.length > 0) {
        const postGeo = new THREE.BoxGeometry(0.11, 0.78, 0.11);
        const posts = new THREE.InstancedMesh(postGeo, railMat, guardrailPostPositions.length);
        const dummy = new THREE.Object3D();
        for (let i = 0; i < guardrailPostPositions.length; i++) {
            const p = guardrailPostPositions[i];
            dummy.position.set(p.x, p.y, p.z);
            dummy.updateMatrix();
            posts.setMatrixAt(i, dummy.matrix);
        }
        posts.instanceMatrix.needsUpdate = true;
        posts.castShadow = true;
        group.add(posts);
    }

    // Spawn 4 stylized metallic PBR vehicles along the longest road
    const traffic = [];
    roadPolylines.sort((a, b) => b.totalLength - a.totalLength);
    const mainRoad = roadPolylines[0];

    if (mainRoad && mainRoad.totalLength > 35 && mainRoad.samples.length >= 2) {
        const count = 4;
        for (let i = 0; i < count; i++) {
            const mesh = createLowPolyVehicle(i);
            const dir = i % 2 === 0 ? 1 : -1;
            const speed = 11.5 + (i % 3) * 2.2;
            const dist = (i / count) * mainRoad.totalLength;
            group.add(mesh);
            traffic.push({ mesh, dir, speed, dist });
        }
    }

    const _pos = new THREE.Vector3();
    const _look = new THREE.Vector3();

    function sampleRoadAtDist(roadPoly, dist) {
        const samps = roadPoly.samples;
        const n = samps.length;
        const d = ((dist % roadPoly.totalLength) + roadPoly.totalLength) % roadPoly.totalLength;

        let lo = 0;
        let hi = n - 2;
        while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            if (d < samps[mid].distAlong) hi = mid - 1;
            else if (d > samps[mid + 1].distAlong) lo = mid + 1;
            else {
                lo = mid;
                break;
            }
        }
        const i = clamp(lo, 0, n - 2);
        const a = samps[i];
        const b = samps[i + 1];
        const segLen = Math.max(1e-4, b.distAlong - a.distAlong);
        const t = clamp((d - a.distAlong) / segLen, 0, 1);

        return {
            x: a.x + (b.x - a.x) * t,
            y: a.y + (b.y - a.y) * t,
            z: a.z + (b.z - a.z) * t,
            fx: a.forward.x + (b.forward.x - a.forward.x) * t,
            fy: a.forward.y + (b.forward.y - a.forward.y) * t,
            fz: a.forward.z + (b.forward.z - a.forward.z) * t,
            rx: a.right.x + (b.right.x - a.right.x) * t,
            rz: a.right.z + (b.right.z - a.right.z) * t
        };
    }

    function update(dt) {
        if (!mainRoad || traffic.length === 0) return;
        const safeDt = Math.min(dt || 0, 0.1);
        for (let i = 0; i < traffic.length; i++) {
            const car = traffic[i];
            car.dist = (car.dist + car.dir * car.speed * safeDt + mainRoad.totalLength) % mainRoad.totalLength;
            const st = sampleRoadAtDist(mainRoad, car.dist);
            const laneOffset = car.dir * 1.55;

            _pos.set(st.x + st.rx * laneOffset, st.y + 0.02, st.z + st.rz * laneOffset);
            car.mesh.position.copy(_pos);

            _look.set(
                _pos.x + st.fx * car.dir,
                _pos.y + st.fy * car.dir,
                _pos.z + st.fz * car.dir
            );
            car.mesh.lookAt(_look);
        }
    }

    update(0);

    return { group, update };
}
