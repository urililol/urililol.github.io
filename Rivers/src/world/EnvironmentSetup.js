import * as THREE from 'three';

const BIOME_ENVIRONMENTS = {
    mediterranean: {
        zenithColor: 0x2b6cb0,
        midSkyColor: 0x6ca9d8,
        horizonColor: 0xe6decb,
        groundBounceColor: 0x7b7254,
        fogColor: 0xded9c8,
        fogDensity: 0.00135,
        hemiSky: 0xd9ecff,
        hemiGround: 0x726547,
        hemiIntensity: 0.85,
        sunColor: 0xfff1d4,
        sunIntensity: 2.35,
        bounceColor: 0x9fc6eb,
        bounceIntensity: 0.46,
        cloudTint: 0xfff8ee,
        cloudCoverage: 0.36,
        sunDir: new THREE.Vector3(0.58, 0.56, -0.59).normalize()
    },
    prepyrenees: {
        zenithColor: 0x1e5ca8,
        midSkyColor: 0x5c9ed6,
        horizonColor: 0xd9e8f2,
        groundBounceColor: 0x677259,
        fogColor: 0xd3e2ec,
        fogDensity: 0.00165,
        hemiSky: 0xcfe7ff,
        hemiGround: 0x5d674d,
        hemiIntensity: 0.82,
        sunColor: 0xfff6e3,
        sunIntensity: 2.25,
        bounceColor: 0x8fbce8,
        bounceIntensity: 0.48,
        cloudTint: 0xf7fbff,
        cloudCoverage: 0.46,
        sunDir: new THREE.Vector3(-0.48, 0.65, -0.58).normalize()
    },
    pyrenees: {
        zenithColor: 0x174b94,
        midSkyColor: 0x4e8fd1,
        horizonColor: 0xd0e4f5,
        groundBounceColor: 0x4d5e4c,
        fogColor: 0xcbe0f0,
        fogDensity: 0.00185,
        hemiSky: 0xcce4ff,
        hemiGround: 0x4a5b46,
        hemiIntensity: 0.88,
        sunColor: 0xfffaf0,
        sunIntensity: 2.4,
        bounceColor: 0x86b6ea,
        bounceIntensity: 0.48,
        cloudTint: 0xf6faff,
        cloudCoverage: 0.50,
        sunDir: new THREE.Vector3(0.42, 0.68, -0.60).normalize()
    },
    alpine: {
        zenithColor: 0x103c85,
        midSkyColor: 0x4485cc,
        horizonColor: 0xdbeeff,
        groundBounceColor: 0x627385,
        fogColor: 0xd6e8f8,
        fogDensity: 0.00205,
        hemiSky: 0xdaf0ff,
        hemiGround: 0x5a6b7d,
        hemiIntensity: 0.92,
        sunColor: 0xffffff,
        sunIntensity: 2.55,
        bounceColor: 0x8ec0f2,
        bounceIntensity: 0.50,
        cloudTint: 0xffffff,
        cloudCoverage: 0.52,
        sunDir: new THREE.Vector3(-0.38, 0.72, -0.58).normalize()
    },
    canyon: {
        zenithColor: 0x22518f,
        midSkyColor: 0x6296c7,
        horizonColor: 0xe3d2b8,
        groundBounceColor: 0x73573f,
        fogColor: 0xd8cbb6,
        fogDensity: 0.00215,
        hemiSky: 0xd5e3f5,
        hemiGround: 0x6e533c,
        hemiIntensity: 0.78,
        sunColor: 0xffe8c2,
        sunIntensity: 2.45,
        bounceColor: 0x8cb3de,
        bounceIntensity: 0.48,
        cloudTint: 0xfff5e8,
        cloudCoverage: 0.38,
        sunDir: new THREE.Vector3(0.32, 0.78, -0.54).normalize()
    }
};

const SKY_VERTEX_SHADER = /* glsl */ `
varying vec3 vWorldDir;
void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform vec3 uZenithColor;
uniform vec3 uMidSkyColor;
uniform vec3 uHorizonColor;
uniform vec3 uGroundColor;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uCloudTint;
uniform float uCloudCoverage;

varying vec3 vWorldDir;

float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float cloudFbm(vec2 p) {
    float val = 0.0;
    float amp = 0.52;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
        val += amp * valueNoise(p);
        p = rot * p * 2.06 + vec2(11.3, 5.7);
        amp *= 0.5;
    }
    return val;
}

void main() {
    vec3 dir = normalize(vWorldDir);
    vec3 sunDir = normalize(uSunDir);
    float h = dir.y;
    float sunDot = max(dot(dir, sunDir), 0.0);

    // Rayleigh altitude gradient + warm Mie horizon haze
    vec3 col;
    if (h >= 0.0) {
        float tMid = pow(clamp(h / 0.34, 0.0, 1.0), 0.72);
        float tTop = smoothstep(0.18, 0.88, h);
        col = mix(uHorizonColor, uMidSkyColor, tMid);
        col = mix(col, uZenithColor, tTop);

        // Warm atmospheric horizon scatter strongest toward the sun azimuth
        float horizonGlow = exp(-max(h, 0.0) * 8.5) * (0.35 + 0.65 * pow(sunDot, 2.2));
        col = mix(col, mix(uHorizonColor, uSunColor, 0.42), horizonGlow * 0.55);
    } else {
        float tDown = smoothstep(0.0, -0.35, h);
        col = mix(uHorizonColor, uGroundColor, tDown);
    }

    // Sun disc + Mie scattering corona
    float mieForward = pow(sunDot, 5.0) * 0.16 + pow(sunDot, 16.0) * 0.24 + pow(sunDot, 110.0) * 0.48;
    float disc = smoothstep(0.9991, 0.99968, sunDot);
    col += uSunColor * mieForward;
    col = mix(col, uSunColor * 1.4, disc);

    // Multi-octave drifting Pyrenean cumulus clouds with backlit silver-lining
    if (h > 0.005) {
        vec2 wind = vec2(uTime * 0.011, uTime * 0.0055);
        vec2 cloudUv = dir.xz / (h + 0.16) * 0.85 + wind;

        float baseDensity = cloudFbm(cloudUv * 1.15);
        float detailDensity = cloudFbm(cloudUv * 2.75 - wind * 1.6);
        float cloudField = baseDensity * 0.74 + detailDensity * 0.26;

        float threshold = 1.0 - uCloudCoverage;
        float cloudMask = smoothstep(threshold - 0.12, threshold + 0.18, cloudField);
        float horizonFade = smoothstep(0.005, 0.16, h);
        cloudMask *= horizonFade;

        if (cloudMask > 0.001) {
            // Directional light march offset toward sun for self-shadowing & silver lining
            vec2 sunStep = sunDir.xz / max(0.25, sunDir.y + 0.3) * 0.12;
            float litSample = cloudFbm((cloudUv + sunStep) * 1.15);
            float selfShadow = clamp(1.0 - (litSample - baseDensity) * 3.6, 0.38, 1.0);

            vec3 shadowTint = mix(uMidSkyColor * 0.72, uHorizonColor * 0.88, 0.45);
            vec3 litTint = mix(uCloudTint, uSunColor, 0.18);
            vec3 cloudCol = mix(shadowTint, litTint, selfShadow);

            // Backlit Mie silver-lining around thin cloud edges near sun
            float edge = cloudMask * (1.0 - smoothstep(threshold + 0.02, threshold + 0.30, cloudField));
            float silverLining = pow(sunDot, 4.0) * (0.45 + 0.85 * edge);
            cloudCol += uSunColor * silverLining * 0.55;

            // Blend distant clouds subtly into horizon haze
            cloudCol = mix(uHorizonColor, cloudCol, smoothstep(0.01, 0.22, h));
            col = mix(col, cloudCol, cloudMask * 0.90);
        }
    }

    gl_FragColor = vec4(col, 1.0);
}
`;

/**
 * Configures biome-appropriate sky dome with drifting Pyrenean cumulus clouds,
 * optional PMREM environment IBL baking, exponential fog, cool sky-bounce fill,
 * and a 2048x2048 shadow-casting directional sunlight that tracks the player.
 * @param {THREE.Scene} scene
 * @param {object} level
 * @param {THREE.WebGLRenderer|null} [renderer=null]
 */
export function setupEnvironment(scene, level, renderer = null) {
    const biome = level?.biome && BIOME_ENVIRONMENTS[level.biome] ? level.biome : 'pyrenees';
    const cfg = BIOME_ENVIRONMENTS[biome];

    scene.background = new THREE.Color(cfg.fogColor);
    scene.fog = new THREE.FogExp2(cfg.fogColor, cfg.fogDensity);

    scene.userData.envConfig = {
        biome,
        fogColor: cfg.fogColor,
        fogDensity: cfg.fogDensity,
        skyColor: cfg.midSkyColor,
        horizonColor: cfg.horizonColor,
        sunColor: cfg.sunColor,
        sunDir: cfg.sunDir.clone()
    };

    const uniforms = {
        uTime: { value: 0 },
        uZenithColor: { value: new THREE.Color(cfg.zenithColor) },
        uMidSkyColor: { value: new THREE.Color(cfg.midSkyColor) },
        uHorizonColor: { value: new THREE.Color(cfg.horizonColor) },
        uGroundColor: { value: new THREE.Color(cfg.groundBounceColor) },
        uSunDir: { value: cfg.sunDir.clone() },
        uSunColor: { value: new THREE.Color(cfg.sunColor) },
        uCloudTint: { value: new THREE.Color(cfg.cloudTint) },
        uCloudCoverage: { value: cfg.cloudCoverage }
    };

    const skyGeo = new THREE.SphereGeometry(950, 36, 24);
    const skyMat = new THREE.ShaderMaterial({
        uniforms,
        vertexShader: SKY_VERTEX_SHADER,
        fragmentShader: SKY_FRAGMENT_SHADER,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false
    });

    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    skyDome.name = 'SkyDome';
    skyDome.frustumCulled = false;
    skyDome.renderOrder = -10;
    scene.add(skyDome);

    // Optional lightweight sky+sun PMREM IBL cubemap for PBR water, wet rocks & vehicles
    let envRT = null;
    if (renderer && typeof THREE.PMREMGenerator === 'function') {
        try {
            const pmrem = new THREE.PMREMGenerator(renderer);
            const probeScene = new THREE.Scene();
            const probeGeo = new THREE.SphereGeometry(40, 24, 16);
            const probeMat = new THREE.ShaderMaterial({
                uniforms: THREE.UniformsUtils.clone(uniforms),
                vertexShader: SKY_VERTEX_SHADER,
                fragmentShader: SKY_FRAGMENT_SHADER,
                side: THREE.BackSide,
                depthWrite: false,
                fog: false
            });
            const probeMesh = new THREE.Mesh(probeGeo, probeMat);
            probeScene.add(probeMesh);

            envRT = pmrem.fromScene(probeScene, 0.035);
            scene.environment = envRT.texture;

            probeScene.remove(probeMesh);
            probeGeo.dispose();
            probeMat.dispose();
            pmrem.dispose();
        } catch (err) {
            console.warn('PMREM environment bake skipped:', err);
            if (envRT) {
                envRT.dispose();
                envRT = null;
            }
        }
    }

    const hemiLight = new THREE.HemisphereLight(cfg.hemiSky, cfg.hemiGround, cfg.hemiIntensity);
    scene.add(hemiLight);

    // Cool sky-bounce directional fill opposite the sun for rich canyon shadow depth
    const bounceDir = new THREE.Vector3(
        -cfg.sunDir.x,
        Math.max(0.32, cfg.sunDir.y * 0.65),
        -cfg.sunDir.z
    ).normalize();
    const bounceLight = new THREE.DirectionalLight(cfg.bounceColor, cfg.bounceIntensity);
    bounceLight.castShadow = false;
    bounceLight.position.copy(bounceDir).multiplyScalar(120);
    scene.add(bounceLight);

    const sunLight = new THREE.DirectionalLight(cfg.sunColor, cfg.sunIntensity);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 10;
    sunLight.shadow.camera.far = 360;

    const shadowExtent = 95;
    sunLight.shadow.camera.left = -shadowExtent;
    sunLight.shadow.camera.right = shadowExtent;
    sunLight.shadow.camera.top = shadowExtent;
    sunLight.shadow.camera.bottom = -shadowExtent;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.025;

    const sunDistance = 160;
    const startCenter = level?.centerline?.[0]
        ? new THREE.Vector3(level.centerline[0].x || 0, level.centerline[0].y || 0, level.centerline[0].z || 0)
        : new THREE.Vector3();

    sunLight.target.position.copy(startCenter);
    sunLight.position.copy(startCenter).addScaledVector(cfg.sunDir, sunDistance);
    skyDome.position.copy(startCenter);

    scene.add(sunLight);
    scene.add(sunLight.target);

    const _target = new THREE.Vector3();

    function update(dt, targetPos) {
        skyMat.uniforms.uTime.value += Math.max(0, dt || 0);
        if (!targetPos) return;
        _target.copy(targetPos);

        skyDome.position.copy(_target);

        const snap = 1.5;
        const sx = Math.round(_target.x / snap) * snap;
        const sy = Math.round(_target.y / snap) * snap;
        const sz = Math.round(_target.z / snap) * snap;

        sunLight.target.position.set(sx, sy, sz);
        sunLight.position.set(
            sx + cfg.sunDir.x * sunDistance,
            sy + cfg.sunDir.y * sunDistance,
            sz + cfg.sunDir.z * sunDistance
        );
        sunLight.target.updateMatrixWorld();
    }

    function dispose() {
        scene.remove(skyDome);
        scene.remove(hemiLight);
        scene.remove(bounceLight);
        scene.remove(sunLight);
        scene.remove(sunLight.target);
        skyGeo.dispose();
        skyMat.dispose();
        if (sunLight.shadow?.map) {
            sunLight.shadow.map.dispose();
        }
        if (envRT) {
            if (scene.environment === envRT.texture) {
                scene.environment = null;
            }
            envRT.dispose();
            envRT = null;
        }
    }

    return {
        skyDome,
        hemiLight,
        bounceLight,
        sunLight,
        update,
        dispose
    };
}
