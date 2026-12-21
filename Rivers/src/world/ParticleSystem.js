import * as THREE from 'three';

const POOL_SIZE = 1600;
const GRAVITY = -14.5;

/**
 * Generates a 2-tile sprite atlas (128x64):
 * - Left tile (u: 0..0.5): crisp whitewater splash droplet cluster
 * - Right tile (u: 0.5..1.0): soft expanding spray mist puff
 */
function createDualParticleTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 128, 64);

    // Tile 0 (left 64x64): Crisp splash droplets
    const dropGrad = ctx.createRadialGradient(32, 32, 1, 32, 32, 17);
    dropGrad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    dropGrad.addColorStop(0.45, 'rgba(242, 252, 255, 0.92)');
    dropGrad.addColorStop(0.78, 'rgba(210, 242, 255, 0.35)');
    dropGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = dropGrad;
    ctx.beginPath();
    ctx.arc(32, 32, 17, 0, Math.PI * 2);
    ctx.fill();

    // Satellite micro-droplets for crisp spray breakup
    const satellites = [
        [15, 20, 7],
        [49, 23, 6],
        [20, 48, 5.5],
        [46, 45, 6.5]
    ];
    for (const [sx, sy, sr] of satellites) {
        const sg = ctx.createRadialGradient(sx, sy, 0.5, sx, sy, sr);
        sg.addColorStop(0.0, 'rgba(255, 255, 255, 0.95)');
        sg.addColorStop(0.65, 'rgba(225, 248, 255, 0.45)');
        sg.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
    }

    // Tile 1 (right 64x64): Soft expanding mist puff
    const mistGrad = ctx.createRadialGradient(96, 32, 2, 96, 32, 30);
    mistGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.78)');
    mistGrad.addColorStop(0.38, 'rgba(235, 249, 255, 0.52)');
    mistGrad.addColorStop(0.74, 'rgba(205, 238, 255, 0.16)');
    mistGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = mistGrad;
    ctx.fillRect(64, 0, 64, 64);

    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
}

const PARTICLE_VERTEX_SHADER = /* glsl */ `
uniform float uPixelRatio;

attribute vec3 aColor;
attribute float aSize;
attribute float aAlpha;
attribute float aMode;

varying vec3 vColor;
varying float vAlpha;
varying float vMode;

void main() {
    vColor = aColor;
    vAlpha = aAlpha;
    vMode = aMode;

    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    float dist = max(1.0, -mvPosition.z);
    gl_PointSize = clamp(aSize * uPixelRatio * (225.0 / dist), 1.0, 108.0);
    gl_Position = projectionMatrix * mvPosition;
}
`;

const PARTICLE_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uMap;

varying vec3 vColor;
varying float vAlpha;
varying float vMode;

void main() {
    if (vAlpha <= 0.004) discard;
    vec2 atlasUv = vec2(gl_PointCoord.x * 0.5 + (vMode > 0.5 ? 0.5 : 0.0), gl_PointCoord.y);
    vec4 tex = texture2D(uMap, atlasUv);
    float alpha = tex.a * vAlpha;
    if (alpha <= 0.004) discard;
    gl_FragColor = vec4(vColor * tex.rgb, alpha);
}
`;

/**
 * Pooled zero-allocation GPU particle system (1,600 particles) with dual sprite modes:
 * crisp whitewater splash droplets and softer expanding mist puffs.
 */
export class ParticleSystem {
    /**
     * @param {THREE.Scene} scene
     */
    constructor(scene) {
        this.scene = scene;
        this.cursor = 0;

        this.positions = new Float32Array(POOL_SIZE * 3);
        this.velocities = new Float32Array(POOL_SIZE * 3);
        this.colors = new Float32Array(POOL_SIZE * 3);
        this.sizes = new Float32Array(POOL_SIZE);
        this.baseSizes = new Float32Array(POOL_SIZE);
        this.alphas = new Float32Array(POOL_SIZE);
        this.baseAlphas = new Float32Array(POOL_SIZE);
        this.modes = new Float32Array(POOL_SIZE);
        this.ages = new Float32Array(POOL_SIZE);
        this.lifetimes = new Float32Array(POOL_SIZE);
        this.gravities = new Float32Array(POOL_SIZE);
        this.active = new Uint8Array(POOL_SIZE);

        this.geometry = new THREE.BufferGeometry();
        this.posAttr = new THREE.BufferAttribute(this.positions, 3);
        this.colAttr = new THREE.BufferAttribute(this.colors, 3);
        this.sizeAttr = new THREE.BufferAttribute(this.sizes, 1);
        this.alphaAttr = new THREE.BufferAttribute(this.alphas, 1);
        this.modeAttr = new THREE.BufferAttribute(this.modes, 1);

        this.posAttr.setUsage(THREE.DynamicDrawUsage);
        this.colAttr.setUsage(THREE.DynamicDrawUsage);
        this.sizeAttr.setUsage(THREE.DynamicDrawUsage);
        this.alphaAttr.setUsage(THREE.DynamicDrawUsage);
        this.modeAttr.setUsage(THREE.DynamicDrawUsage);

        this.geometry.setAttribute('position', this.posAttr);
        this.geometry.setAttribute('aColor', this.colAttr);
        this.geometry.setAttribute('aSize', this.sizeAttr);
        this.geometry.setAttribute('aAlpha', this.alphaAttr);
        this.geometry.setAttribute('aMode', this.modeAttr);

        this.texture = createDualParticleTexture();
        const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;

        this.material = new THREE.ShaderMaterial({
            uniforms: {
                uMap: { value: this.texture },
                uPixelRatio: { value: dpr }
            },
            vertexShader: PARTICLE_VERTEX_SHADER,
            fragmentShader: PARTICLE_FRAGMENT_SHADER,
            transparent: true,
            depthWrite: false,
            blending: THREE.NormalBlending
        });

        this.points = new THREE.Points(this.geometry, this.material);
        this.points.name = 'WaterParticles';
        this.points.frustumCulled = false;
        this.points.renderOrder = 3;

        if (this.scene) {
            this.scene.add(this.points);
        }
    }

    _spawn(px, py, pz, vx, vy, vz, size, lifetime, r, g, b, gravityScale, mode = 0, initialAlpha = 0.92) {
        const i = this.cursor;
        this.cursor = (this.cursor + 1) % POOL_SIZE;

        const i3 = i * 3;
        this.positions[i3] = px;
        this.positions[i3 + 1] = py;
        this.positions[i3 + 2] = pz;

        this.velocities[i3] = vx;
        this.velocities[i3 + 1] = vy;
        this.velocities[i3 + 2] = vz;

        this.colors[i3] = r;
        this.colors[i3 + 1] = g;
        this.colors[i3 + 2] = b;

        this.baseSizes[i] = size;
        this.sizes[i] = size;
        this.baseAlphas[i] = initialAlpha;
        this.alphas[i] = initialAlpha;
        this.modes[i] = mode;
        this.ages[i] = 0;
        this.lifetimes[i] = lifetime;
        this.gravities[i] = GRAVITY * gravityScale;
        this.active[i] = 1;
    }

    /**
     * Emit an upward burst of crisp splash droplets & expanding mist spray around pos.
     * @param {THREE.Vector3} pos
     * @param {number} count
     * @param {number} speed
     */
    emitSplash(pos, count = 18, speed = 7) {
        if (!pos) return;
        const n = Math.max(1, count | 0);
        for (let k = 0; k < n; k++) {
            const isMist = k % 3 === 2;
            const angle = Math.random() * Math.PI * 2;
            const horiz = (0.25 + Math.random() * 0.78) * speed * (isMist ? 0.5 : 0.68);
            const vx = Math.cos(angle) * horiz;
            const vz = Math.sin(angle) * horiz;
            const vy = (0.42 + Math.random() * 0.72) * speed * (isMist ? 0.65 : 1.0);

            const tint = 0.88 + Math.random() * 0.12;
            this._spawn(
                pos.x + (Math.random() - 0.5) * 0.5,
                pos.y + 0.12 + Math.random() * 0.25,
                pos.z + (Math.random() - 0.5) * 0.5,
                vx,
                vy,
                vz,
                isMist ? 0.72 + Math.random() * 0.65 : 0.36 + Math.random() * 0.48,
                isMist ? 0.55 + Math.random() * 0.42 : 0.40 + Math.random() * 0.32,
                tint * 0.92,
                tint * 0.98,
                1.0,
                isMist ? 0.35 : 1.05,
                isMist ? 1 : 0,
                isMist ? 0.62 : 0.95
            );
        }
    }

    /**
     * Emit trailing whitewater wake droplets and mist behind the craft.
     * Supports emitWake(pos, vel, intensity) and emitWake(pos, vel, dt, rapidIntensity).
     * @param {THREE.Vector3} pos
     * @param {THREE.Vector3} vel
     * @param {number} intensityOrDt
     * @param {number} [rapidIntensity]
     */
    emitWake(pos, vel, intensityOrDt = 1, rapidIntensity = undefined) {
        if (!pos) return;
        let count;
        let clamped;
        if (rapidIntensity !== undefined) {
            const eff = 0.75 + Math.max(0, rapidIntensity) * 1.35;
            clamped = Math.max(0.5, Math.min(2.5, eff));
            const expected = eff * (Math.min(intensityOrDt || 0.016, 0.05) * 85);
            count = Math.floor(expected) + (Math.random() < (expected % 1) ? 1 : 0);
            if (count <= 0) return;
        } else {
            clamped = Math.max(0.1, Math.min(3.0, intensityOrDt || 1));
            count = Math.max(1, Math.round(2.4 * clamped));
        }

        const vxBase = vel ? -vel.x * 0.18 : 0;
        const vzBase = vel ? -vel.z * 0.18 : 0;

        for (let k = 0; k < count; k++) {
            const isMist = k % 2 === 1;
            const sideSign = k % 2 === 0 ? 1 : -1;
            const spread = (0.5 + Math.random() * 1.1) * clamped;
            this._spawn(
                pos.x + (Math.random() - 0.5) * 0.45,
                pos.y + 0.08 + Math.random() * 0.14,
                pos.z + (Math.random() - 0.5) * 0.45,
                vxBase + (Math.random() - 0.5) * spread * 1.45 + sideSign * 0.38,
                (isMist ? 0.45 : 0.65) + Math.random() * 1.15 * clamped,
                vzBase + (Math.random() - 0.5) * spread * 1.45,
                isMist ? 0.72 + Math.random() * 0.70 * clamped : 0.35 + Math.random() * 0.42 * clamped,
                isMist ? 0.52 + Math.random() * 0.45 : 0.38 + Math.random() * 0.32,
                0.88,
                0.97,
                1.0,
                isMist ? 0.18 : 0.68,
                isMist ? 1 : 0,
                isMist ? 0.58 : 0.90
            );
        }
    }

    /**
     * Emit energetic cyan-white boost jet spray droplets and trailing mist behind the craft.
     * @param {THREE.Vector3} pos
     * @param {THREE.Vector3} vel
     */
    emitBoostTrail(pos, vel) {
        if (!pos) return;
        const vxBase = vel ? -vel.x * 0.32 : 0;
        const vzBase = vel ? -vel.z * 0.32 : 0;

        for (let k = 0; k < 6; k++) {
            const isMist = k >= 4;
            this._spawn(
                pos.x + (Math.random() - 0.5) * 0.55,
                pos.y + 0.10 + Math.random() * 0.18,
                pos.z + (Math.random() - 0.5) * 0.55,
                vxBase + (Math.random() - 0.5) * 2.4,
                0.8 + Math.random() * 1.8,
                vzBase + (Math.random() - 0.5) * 2.4,
                isMist ? 0.95 + Math.random() * 0.75 : 0.42 + Math.random() * 0.44,
                isMist ? 0.48 + Math.random() * 0.36 : 0.32 + Math.random() * 0.28,
                isMist ? 0.80 : 0.72,
                isMist ? 0.96 : 0.95,
                1.0,
                isMist ? 0.14 : 0.55,
                isMist ? 1 : 0,
                isMist ? 0.64 : 0.96
            );
        }
    }

    /**
     * Advance all active pooled particles.
     * @param {number} dt
     */
    update(dt) {
        const safeDt = Math.min(dt || 0, 0.05);
        if (safeDt <= 0) return;

        let anyChanged = false;
        const drag = Math.max(0, 1 - safeDt * 1.6);

        for (let i = 0; i < POOL_SIZE; i++) {
            if (!this.active[i]) continue;
            anyChanged = true;

            const age = this.ages[i] + safeDt;
            const life = this.lifetimes[i];
            if (age >= life) {
                this.active[i] = 0;
                this.alphas[i] = 0;
                continue;
            }

            this.ages[i] = age;
            const i3 = i * 3;

            this.velocities[i3] *= drag;
            this.velocities[i3 + 1] += this.gravities[i] * safeDt;
            this.velocities[i3 + 2] *= drag;

            this.positions[i3] += this.velocities[i3] * safeDt;
            this.positions[i3 + 1] += this.velocities[i3 + 1] * safeDt;
            this.positions[i3 + 2] += this.velocities[i3 + 2] * safeDt;

            const progress = age / life;
            const fade = (1.0 - progress) * (1.0 - progress);
            this.alphas[i] = fade * this.baseAlphas[i];

            if (this.modes[i] > 0.5) {
                // Mist puffs expand softly as they dissipate
                this.sizes[i] = this.baseSizes[i] * (1.0 + progress * 1.45);
            } else {
                // Splash droplets stay compact
                this.sizes[i] = this.baseSizes[i] * (1.0 - progress * 0.25);
            }
        }

        if (anyChanged) {
            this.posAttr.needsUpdate = true;
            this.colAttr.needsUpdate = true;
            this.sizeAttr.needsUpdate = true;
            this.alphaAttr.needsUpdate = true;
            this.modeAttr.needsUpdate = true;
        }
    }

    /**
     * Dispose GPU geometry, shader material, and texture.
     */
    dispose() {
        if (this.scene && this.points) {
            this.scene.remove(this.points);
        }
        this.geometry.dispose();
        this.material.dispose();
        this.texture.dispose();
    }
}
