/* =====================================================================
   app.js — Renderizador 3D WebGL (Three.js), UI Mission Control y Vistas 2D
   ===================================================================== */

(function () {
  "use strict";

  const P = window.OrbitalPhysics;

  /* ------------------ Conversión de coordenadas ------------------
     ECI: X (equinoccio), Y (90° E), Z (polo norte)
     Three.js: X = ECI.x, Y = ECI.z (arriba), Z = -ECI.y
  ----------------------------------------------------------------- */
  function eciToThree(r, scale) {
    return new THREE.Vector3(r[0] * scale, r[2] * scale, -r[1] * scale);
  }

  /* ------------------ Estado global de la simulación ------------------ */
  const SAT_COLORS = ["#00e5ff", "#ffb300", "#00e676", "#ff6b9d", "#a78bfa", "#ff7043"];

  const state = {
    appMode: "sandbox",   // 'sandbox' | 'mission'
    sandboxBodyId: "earth",
    bodyId: "earth",
    body: P.BODIES.earth,
    scale: 1 / 1000, // Se recalcula al cambiar de cuerpo (radio planeta ≈ 6.37 unidades)
    playing: true,
    simTime: 0,
    timeWarp: 100,
    propMode: "rk4",
    useJ2: true,
    useDrag: false,
    j2Scale: 1,
    showTrail: true,
    showRotation: true,
    showAtmo: true,
    showAxes: true,
    showGrid: true,
    showVel: true,
    showMarkers: true,
    cameraMode: "planet", // 'planet' | 'sat' | 'moon'
    satellites: [],
    activeSatId: null,
    nextSatCounter: 1,
    hohmannPreviewLine: null,
    hohmannPreviewActive: false,
    maneuverLog: [],
    uiSyncCounter: 0
  };

  /* ------------------ Estado de Misiones KSP (Espacio de trabajo aislado) ------------------ */
  const mission = {
    initialized: false,
    presetType: "apollo",
    simTime: 0,
    moonActive: false,
    moonInitPhase: 114.7 * P.DEG2RAD,
    moonMesh: null,
    moonOrbitLine: null,
    moonSoiMesh: null,
    moonLabel: null,
    predLine: null,
    nodeMarker: null,
    nodeLabel: null,
    caMarker: null,
    caLabel: null,
    caDistKm: Infinity,
    predCounter: 0,
    predTimes: [],
    predStates: [],
    editingNodeId: null,
    groundAscentActive: false,
    craft: null,
    steps: [],
    nextStepId: 1,
    dvCapacity: 5500,
    dvRemaining: 5500,
    dvUsed: 0,
    flightLog: [],
    warpToNext: false,
    inMoonSoi: false,
    moonDistKm: Infinity,
    moonAltKm: Infinity,
    moonRelVelKmS: 0,
    landedOnMoon: false,
    landedOffset: null,
    pdiActive: false,
    prevVrEarth: 0,
    prevVrMoon: 0,
    lastStepDoneTime: 0
  };

  /* ------------------ Referencias Three.js ------------------ */
  let scene, camera, renderer, controls;
  let planetGroup, planetMesh, cloudMesh, atmoMesh;
  let axesGroup, eqGrid;
  let labelsLayer;
  let sunLight;
  let lastFrameMs = performance.now();

  /* ------------------ Inicialización Principal ------------------ */
  function init() {
    const bar = document.getElementById("splash-bar");
    if (bar) bar.style.width = "35%";

    initThree();
    if (bar) bar.style.width = "65%";

    buildStarfield();
    buildHelpers();
    loadBody("earth");
    bindUI();
    initGroundTrackMapCache();

    if (bar) bar.style.width = "100%";
    setTimeout(() => {
      const splash = document.getElementById("splash-screen");
      if (splash) splash.classList.add("hidden");
    }, 450);

    requestAnimationFrame(animate);
  }

  /* ------------------ Escena Three.js ------------------ */
  function initThree() {
    const container = document.getElementById("canvas-container");
    labelsLayer = document.getElementById("labels-layer");

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050812);

    camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.01, 4500);
    camera.position.set(16, 12, 18);

    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    container.appendChild(renderer.domElement);

    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 1.2;
    controls.maxDistance = 1400;

    // Iluminación
    const hemi = new THREE.HemisphereLight(0x4b6ba8, 0x0a0f1f, 0.45);
    scene.add(hemi);

    const ambient = new THREE.AmbientLight(0x1f2a44, 0.55);
    scene.add(ambient);

    sunLight = new THREE.DirectionalLight(0xfff5e4, 1.85);
    sunLight.position.set(80, 35, 60);
    scene.add(sunLight);

    planetGroup = new THREE.Group();
    scene.add(planetGroup);

    window.addEventListener("resize", () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  /* ------------------ Campo de Estrellas ------------------ */
  function buildStarfield() {
    const count = 2800;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = 350 + Math.random() * 650;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const tint = Math.random();
      if (tint < 0.2) {
        colors[i * 3] = 0.72; colors[i * 3 + 1] = 0.85; colors[i * 3 + 2] = 1.0;
      } else if (tint < 0.35) {
        colors[i * 3] = 1.0; colors[i * 3 + 1] = 0.9; colors[i * 3 + 2] = 0.75;
      } else {
        const b = 0.7 + Math.random() * 0.3;
        colors[i * 3] = b; colors[i * 3 + 1] = b; colors[i * 3 + 2] = b;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 1.4,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      sizeAttenuation: true
    });
    scene.add(new THREE.Points(geo, mat));
  }

  /* ------------------ Ejes ECI y Plano Ecuatorial ------------------ */
  function buildHelpers() {
    axesGroup = new THREE.Group();
    const axisLen = 13;
    const makeAxis = (dir, color) => {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        dir.clone().multiplyScalar(axisLen)
      ]);
      const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.7 });
      return new THREE.Line(geo, mat);
    };
    axesGroup.add(makeAxis(new THREE.Vector3(1, 0, 0), 0xff5252));  // X_ECI (Equinoccio)
    axesGroup.add(makeAxis(new THREE.Vector3(0, 0, -1), 0x69f0ae)); // Y_ECI
    axesGroup.add(makeAxis(new THREE.Vector3(0, 1, 0), 0x40c4ff));  // Z_ECI (Polo Norte)
    scene.add(axesGroup);

    eqGrid = new THREE.Group();
    const ringRadii = [8, 12, 18, 26, 36];
    ringRadii.forEach((rad) => {
      const pts = [];
      for (let i = 0; i <= 128; i++) {
        const a = (i / 128) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * rad, 0, Math.sin(a) * rad));
      }
      const g = new THREE.BufferGeometry().setFromPoints(pts);
      const m = new THREE.LineBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.12 });
      eqGrid.add(new THREE.Line(g, m));
    });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const g = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(Math.cos(a) * 6.5, 0, Math.sin(a) * 6.5),
        new THREE.Vector3(Math.cos(a) * 36, 0, Math.sin(a) * 36)
      ]);
      const m = new THREE.LineBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.08 });
      eqGrid.add(new THREE.Line(g, m));
    }
    scene.add(eqGrid);
  }

  /* ------------------ Texturas Procedurales de Planetas ------------------ */
  function createPlanetTexture(mapType) {
    const w = 1024, h = 512;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");

    if (mapType === "earth") {
      // Océano con gradiente de latitud
      const oceanGrad = ctx.createLinearGradient(0, 0, 0, h);
      oceanGrad.addColorStop(0.0, "#102849");
      oceanGrad.addColorStop(0.2, "#0c3a6e");
      oceanGrad.addColorStop(0.5, "#0d4a8a");
      oceanGrad.addColorStop(0.8, "#0c3a6e");
      oceanGrad.addColorStop(1.0, "#102849");
      ctx.fillStyle = oceanGrad;
      ctx.fillRect(0, 0, w, h);

      // Continentes aproximados (equirectangular)
      const continents = getEarthContinentPolygons();
      continents.forEach((poly) => {
        ctx.beginPath();
        poly.forEach(([lon, lat], idx) => {
          const x = ((lon + 180) / 360) * w;
          const y = ((90 - lat) / 180) * h;
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
        const grad = ctx.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0.0, "#d8e6f0");
        grad.addColorStop(0.2, "#3a7d44");
        grad.addColorStop(0.38, "#7e8e44");
        grad.addColorStop(0.5, "#2d6a3e");
        grad.addColorStop(0.68, "#8c8248");
        grad.addColorStop(0.85, "#426d48");
        grad.addColorStop(1.0, "#e2edf4");
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.strokeStyle = "rgba(120, 190, 210, 0.35)";
        ctx.lineWidth = 2;
        ctx.stroke();
      });

      // Luces sutiles y textura fina
      for (let i = 0; i < 650; i++) {
        ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.035})`;
        ctx.beginPath();
        ctx.arc(Math.random() * w, Math.random() * h, 1 + Math.random() * 4, 0, Math.PI * 2);
        ctx.fill();
      }

      // Casquetes polares
      ctx.fillStyle = "rgba(232, 244, 252, 0.88)";
      ctx.fillRect(0, 0, w, 26);
      ctx.fillRect(0, h - 32, w, 32);

    } else if (mapType === "mars") {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, "#d8c7be");
      grad.addColorStop(0.1, "#9b4b32");
      grad.addColorStop(0.5, "#c15f3c");
      grad.addColorStop(0.9, "#8c3d28");
      grad.addColorStop(1, "#e5dcd5");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      for (let i = 0; i < 90; i++) {
        const x = Math.random() * w;
        const y = 30 + Math.random() * (h - 60);
        const rx = 20 + Math.random() * 90;
        const ry = 10 + Math.random() * 40;
        ctx.fillStyle = Math.random() > 0.5 ? "rgba(75,28,18,0.22)" : "rgba(230,150,100,0.16)";
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, Math.random() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      // Cráteres
      for (let i = 0; i < 160; i++) {
        const x = Math.random() * w;
        const y = 25 + Math.random() * (h - 50);
        const r = 2 + Math.random() * 12;
        ctx.strokeStyle = "rgba(65, 22, 12, 0.35)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (mapType === "moon") {
      ctx.fillStyle = "#8d9196";
      ctx.fillRect(0, 0, w, h);
      // Mares lunares
      for (let i = 0; i < 38; i++) {
        const x = Math.random() * w;
        const y = 40 + Math.random() * (h - 80);
        ctx.fillStyle = `rgba(60, 64, 72, ${0.22 + Math.random() * 0.25})`;
        ctx.beginPath();
        ctx.ellipse(x, y, 25 + Math.random() * 75, 18 + Math.random() * 48, Math.random() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      // Cráteres
      for (let i = 0; i < 420; i++) {
        const x = Math.random() * w;
        const y = Math.random() * h;
        const r = 2 + Math.random() * 14;
        ctx.fillStyle = "rgba(55, 58, 65, 0.22)";
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(210, 214, 220, 0.3)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (mapType === "jupiter") {
      const bands = [
        "#6e5e50", "#b89f82", "#e2cfa8", "#c47d52", "#eadbc1", "#a36846",
        "#d8c09c", "#8f674c", "#e6d2b4", "#b56f49", "#d9c2a0", "#7c6758"
      ];
      for (let y = 0; y < h; y++) {
        const t = (y / h) * (bands.length - 1);
        const idx = Math.floor(t);
        ctx.fillStyle = bands[idx];
        ctx.fillRect(0, y, w, 2);
      }
      // Turbulencias en franjas
      for (let i = 0; i < 180; i++) {
        const y = Math.random() * h;
        ctx.fillStyle = `rgba(${180 + Math.random() * 60}, ${130 + Math.random() * 50}, ${90 + Math.random() * 40}, 0.18)`;
        ctx.beginPath();
        ctx.ellipse(Math.random() * w, y, 40 + Math.random() * 140, 3 + Math.random() * 9, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // Gran Mancha Roja
      ctx.fillStyle = "rgba(182, 74, 48, 0.85)";
      ctx.beginPath();
      ctx.ellipse(w * 0.62, h * 0.62, 54, 26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(235, 175, 130, 0.55)";
      ctx.lineWidth = 4;
      ctx.stroke();
    } else if (mapType === "sun") {
      ctx.fillStyle = "#ff8c00";
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 650; i++) {
        const x = Math.random() * w;
        const y = Math.random() * h;
        const r = 6 + Math.random() * 34;
        ctx.fillStyle = Math.random() > 0.45 ? "rgba(255, 220, 90, 0.28)" : "rgba(210, 65, 10, 0.25)";
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 4;
    return tex;
  }

  function createCloudTexture() {
    const w = 1024, h = 512;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < 240; i++) {
      const x = Math.random() * w;
      const y = 20 + Math.random() * (h - 40);
      const rx = 25 + Math.random() * 110;
      const ry = 6 + Math.random() * 24;
      const g = ctx.createRadialGradient(x, y, 2, x, y, rx);
      g.addColorStop(0, `rgba(255,255,255,${0.25 + Math.random() * 0.35})`);
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, (Math.random() - 0.5) * 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
    return new THREE.CanvasTexture(canvas);
  }

  function createAtmosphereMesh(radius, colorHex, intensity) {
    const geo = new THREE.SphereGeometry(radius * 1.075, 48, 48);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        glowColor: { value: new THREE.Color(colorHex) },
        intensity: { value: intensity || 0.7 }
      },
      vertexShader: `
        varying vec3 vNormal;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 glowColor;
        uniform float intensity;
        varying vec3 vNormal;
        void main() {
          float rim = pow(0.68 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 3.2);
          gl_FragColor = vec4(glowColor, clamp(rim * intensity, 0.0, 0.85));
        }
      `,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false
    });
    return new THREE.Mesh(geo, mat);
  }

  /* ------------------ Polígonos simplificados de continentes ------------------ */
  function getEarthContinentPolygons() {
    return [
      // Norteamérica
      [[-168,66],[-150,71],[-125,70],[-95,70],[-80,63],[-60,52],[-75,35],[-81,25],[-95,28],[-102,20],[-85,10],[-78,9],[-92,15],[-115,31],[-125,49],[-148,60],[-165,58]],
      // Sudamérica
      [[-78,10],[-62,11],[-50,0],[-35,-8],[-40,-22],[-52,-34],[-66,-54],[-74,-50],[-72,-30],[-80,-12],[-79,2]],
      // Europa
      [[-9,37],[-9,43],[-2,48],[6,52],[10,58],[25,70],[40,68],[50,55],[40,45],[25,40],[15,38],[2,41]],
      // África
      [[-17,15],[-12,28],[0,35],[12,37],[32,31],[43,12],[51,11],[42,-5],[36,-22],[28,-33],[18,-34],[12,-15],[8,5],[-8,5]],
      // Asia
      [[28,42],[40,68],[75,73],[120,73],[168,66],[155,50],[140,42],[125,35],[120,22],[105,10],[96,16],[88,22],[78,8],[66,24],[52,25],[38,34]],
      // Australia
      [[114,-22],[128,-14],[142,-12],[153,-26],[148,-38],[135,-34],[116,-34]],
      // Groenlandia
      [[-50,60],[-35,62],[-20,75],[-38,83],[-62,78],[-56,67]],
      // Antártida
      [[-180,-72],[-120,-75],[-60,-68],[0,-70],[60,-69],[120,-68],[180,-72],[180,-90],[-180,-90]]
    ];
  }

  /* ------------------ Renderizar Malla del Planeta (sin tocar satélites) ------------------ */
  function loadPlanetMesh(bodyId) {
    const body = P.BODIES[bodyId];
    while (planetGroup.children.length > 0) {
      const obj = planetGroup.children.pop();
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (obj.material.map) obj.material.map.dispose();
        obj.material.dispose();
      }
    }

    const r3d = 6.0;
    const geo = new THREE.SphereGeometry(r3d, 64, 64);
    const tex = createPlanetTexture(body.mapType);

    let mat;
    if (bodyId === "sun") {
      mat = new THREE.MeshBasicMaterial({ map: tex });
    } else {
      mat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: bodyId === "earth" ? 0.65 : 0.9,
        metalness: bodyId === "earth" ? 0.08 : 0.0
      });
    }
    planetMesh = new THREE.Mesh(geo, mat);
    planetGroup.add(planetMesh);

    cloudMesh = null;
    if (body.hasClouds) {
      const cGeo = new THREE.SphereGeometry(r3d * 1.016, 48, 48);
      const cMat = new THREE.MeshLambertMaterial({
        map: createCloudTexture(),
        transparent: true,
        opacity: 0.55,
        depthWrite: false
      });
      cloudMesh = new THREE.Mesh(cGeo, cMat);
      cloudMesh.visible = state.showAtmo;
      planetGroup.add(cloudMesh);
    }

    atmoMesh = null;
    if (body.hasAtmo) {
      atmoMesh = createAtmosphereMesh(r3d, body.atmoColor, bodyId === "sun" ? 1.15 : 0.8);
      atmoMesh.visible = state.showAtmo;
      planetGroup.add(atmoMesh);
    }
  }

  /* ------------------ Cargar Cuerpo Central (Sandbox) ------------------ */
  function loadBody(bodyId) {
    state.sandboxBodyId = bodyId;
    state.bodyId = bodyId;
    state.body = P.BODIES[bodyId];
    state.scale = 6.0 / state.body.radius;
    state.simTime = 0;
    state.maneuverLog = [];
    clearHohmannPreview();

    loadPlanetMesh(bodyId);

    // Limpiar satélites anteriores
    state.satellites.forEach(disposeSatelliteVisuals);
    state.satellites = [];
    state.activeSatId = null;
    state.nextSatCounter = 1;

    // Actualizar constantes y presets en la UI
    renderBodyUI();

    // Crear satélite principal con el primer preset
    const firstPreset = state.body.presets[0];
    addSatellite(firstPreset.name.split(" ")[0], firstPreset, SAT_COLORS[0]);

    // Ajustar rango del slider de semieje mayor y Hohmann
    configureRangeSlidersForBody();
    updateHohmannUI();
    renderManeuverLog();

    // Encuadre inicial de cámara
    camera.position.set(16, 11, 18);
    controls.target.set(0, 0, 0);
    controls.update();
  }

  /* ------------------ Modelo 3D del Satélite ------------------ */
  function createSatelliteMesh(colorHex) {
    const group = new THREE.Group();

    // Cuerpo principal (lámina térmica dorada)
    const busGeo = new THREE.BoxGeometry(0.32, 0.22, 0.24);
    const busMat = new THREE.MeshStandardMaterial({
      color: 0xd4a437,
      metalness: 0.8,
      roughness: 0.25,
      emissive: 0x261a00
    });
    const bus = new THREE.Mesh(busGeo, busMat);
    group.add(bus);

    // Paneles solares
    const panelGeo = new THREE.BoxGeometry(0.06, 0.015, 0.72);
    const panelMat = new THREE.MeshStandardMaterial({
      color: 0x1a4b9c,
      metalness: 0.6,
      roughness: 0.2,
      emissive: 0x051a3f
    });
    const pLeft = new THREE.Mesh(panelGeo, panelMat);
    pLeft.position.set(0, 0, 0.5);
    group.add(pLeft);
    const pRight = new THREE.Mesh(panelGeo, panelMat);
    pRight.position.set(0, 0, -0.5);
    group.add(pRight);

    // Antena parabólica
    const dishGeo = new THREE.ConeGeometry(0.11, 0.09, 12);
    const dishMat = new THREE.MeshStandardMaterial({ color: 0xe6edf7, roughness: 0.4 });
    const dish = new THREE.Mesh(dishGeo, dishMat);
    dish.rotation.z = Math.PI / 2;
    dish.position.set(0.2, 0.04, 0);
    group.add(dish);

    // Baliza luminosa del color del satélite
    const beaconGeo = new THREE.SphereGeometry(0.08, 10, 10);
    const beaconMat = new THREE.MeshBasicMaterial({ color: colorHex });
    const beacon = new THREE.Mesh(beaconGeo, beaconMat);
    beacon.position.set(0, 0.17, 0);
    group.add(beacon);

    // Llama de propulsión (visible solo durante maniobras)
    const flameGeo = new THREE.ConeGeometry(0.09, 0.55, 10);
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0xffaa00,
      transparent: true,
      opacity: 0.9
    });
    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.rotation.z = Math.PI / 2;
    flame.position.set(-0.42, 0, 0);
    flame.visible = false;
    group.add(flame);

    return { group, flame };
  }

  /* ------------------ Gestión Multi-Satélite ------------------ */
  function addSatellite(name, coe, color) {
    const id = "sat_" + state.nextSatCounter++;
    const col = color || SAT_COLORS[(state.satellites.length) % SAT_COLORS.length];
    const rv = P.coeToRV(coe.a, coe.e, coe.i, coe.raan, coe.argp, coe.nu, state.body.mu);

    const { group, flame } = createSatelliteMesh(col);
    scene.add(group);

    // Línea de órbita osculadora
    const orbitGeo = new THREE.BufferGeometry();
    const orbitMat = new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.72 });
    const orbitLine = new THREE.Line(orbitGeo, orbitMat);
    scene.add(orbitLine);

    // Estela reciente
    const trailGeo = new THREE.BufferGeometry();
    const trailMat = new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.95 });
    const trailLine = new THREE.Line(trailGeo, trailMat);
    scene.add(trailLine);

    // Vector velocidad
    const velArrow = new THREE.ArrowHelper(
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(0, 0, 0),
      1.6,
      0x00e676,
      0.32,
      0.16
    );
    scene.add(velArrow);

    // Marcadores Apogeo / Perigeo
    const apMarker = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0x00e5ff })
    );
    const peMarker = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0xffb300 })
    );
    scene.add(apMarker);
    scene.add(peMarker);

    // Etiquetas HTML proyectadas
    const lblSat = createLabelEl(name, "label-sat");
    const lblAp = createLabelEl("Ap", "label-ap");
    const lblPe = createLabelEl("Pe", "label-pe");

    const sat = {
      id,
      name,
      color: col,
      r: rv.r,
      v: rv.v,
      coe: P.rvToCOE(rv.r, rv.v, state.body.mu),
      trail: [],
      groundTrack: [],
      historyAlt: [],
      historyVel: [],
      burnTimer: 0,
      mesh: group,
      flame,
      orbitLine,
      trailLine,
      velArrow,
      apMarker,
      peMarker,
      lblSat,
      lblAp,
      lblPe,
      orbitRefreshCounter: 0
    };

    state.satellites.push(sat);
    state.activeSatId = id;
    updateOrbitCurve(sat);
    renderSatList();
    syncSlidersFromActiveSat();
    return sat;
  }

  function createLabelEl(text, cls) {
    const el = document.createElement("div");
    el.className = "label-3d " + cls;
    el.textContent = text;
    labelsLayer.appendChild(el);
    return el;
  }

  function disposeSatelliteVisuals(sat) {
    scene.remove(sat.mesh, sat.orbitLine, sat.trailLine, sat.velArrow, sat.apMarker, sat.peMarker);
    sat.lblSat.remove();
    sat.lblAp.remove();
    sat.lblPe.remove();
  }

  function getActiveSat() {
    return state.satellites.find((s) => s.id === state.activeSatId) || state.satellites[0] || null;
  }

  function updateOrbitCurve(sat) {
    const coe = P.rvToCOE(sat.r, sat.v, state.body.mu);
    sat.coe = coe;
    const pts = P.sampleOrbitPoints(coe, state.body.mu, 180);
    const threePts = pts.map((r) => eciToThree(r, state.scale));
    sat.orbitLine.geometry.dispose();
    sat.orbitLine.geometry = new THREE.BufferGeometry().setFromPoints(threePts);

    // Posicionar marcadores Apogeo y Perigeo
    if (coe.isBound && coe.e > 0.004) {
      const peRV = P.coeToRV(coe.a, coe.e, coe.i, coe.raan, coe.argp, 0, state.body.mu);
      const apRV = P.coeToRV(coe.a, coe.e, coe.i, coe.raan, coe.argp, 180, state.body.mu);
      sat.peMarker.position.copy(eciToThree(peRV.r, state.scale));
      sat.apMarker.position.copy(eciToThree(apRV.r, state.scale));
      sat.peMarker.visible = state.showMarkers && sat.id === state.activeSatId;
      sat.apMarker.visible = state.showMarkers && sat.id === state.activeSatId;
    } else {
      sat.peMarker.visible = false;
      sat.apMarker.visible = false;
    }
  }

  /* ------------------ Bucle de Animación ------------------ */
  function animate(nowMs) {
    requestAnimationFrame(animate);
    const rawDt = Math.min((nowMs - lastFrameMs) / 1000, 0.05);
    lastFrameMs = nowMs;

    if (state.playing) {
      const simDt = rawDt * state.timeWarp;
      const isMission = state.appMode === "mission";

      if (isMission && mission.craft) {
        // ---- SIMULACIÓN AISLADA DEL PLANIFICADOR DE MISIONES ----
        const earth = P.BODIES.earth;
        const maxStep = 2.5;
        const steps = Math.max(1, Math.min(80, Math.ceil(Math.abs(simDt) / maxStep)));
        const h = simDt / steps;
        const craft = mission.craft;

        for (let i = 0; i < steps; i++) {
          mission.simTime += h;
          const moonSt = mission.moonActive ? P.getMoonState(mission.simTime, mission.moonInitPhase) : null;

          if (mission.landedOnMoon && moonSt && mission.landedOffset) {
            craft.r = P.vecAdd(moonSt.r, mission.landedOffset);
            craft.v = moonSt.v.slice();
            continue;
          }

          const stepOpts = {
            useJ2: state.useJ2,
            useDrag: false,
            j2Scale: state.j2Scale,
            moonState: moonSt
          };
          const next = P.propagateRK4({ r: craft.r, v: craft.v }, h, earth, stepOpts);
          craft.r = next.r;
          craft.v = next.v;

          const rMag = P.vecNorm(craft.r);
          if (rMag < earth.radius * 0.995) {
            craft.r = P.vecScale(craft.r, (earth.radius * 0.995) / rMag);
          }

          evaluateMissionSequencer(craft, moonSt, h);
        }

        const scaleM = 6.0 / P.BODIES.earth.radius;
        craft.trail.push(eciToThree(craft.r, scaleM));
        if (craft.trail.length > 320) craft.trail.shift();
      } else {
        // ---- SIMULACIÓN SANDBOX (SATÉLITES DEL USUARIO) ----
        const maxStep = state.bodyId === "jupiter" ? 5 : 2.5;
        const steps = Math.max(1, Math.min(80, Math.ceil(Math.abs(simDt) / maxStep)));
        const h = simDt / steps;
        const opts = { useJ2: state.useJ2, useDrag: state.useDrag, j2Scale: state.j2Scale };

        for (let i = 0; i < steps; i++) {
          state.simTime += h;
          for (const sat of state.satellites) {
            let next;
            if (state.propMode === "kepler") {
              next = P.propagateKepler({ r: sat.r, v: sat.v }, h, state.body.mu);
            } else {
              next = P.propagateRK4({ r: sat.r, v: sat.v }, h, state.body, opts);
            }
            sat.r = next.r;
            sat.v = next.v;

            const rMag = P.vecNorm(sat.r);
            if (rMag < state.body.radius * 0.995) {
              sat.r = P.vecScale(sat.r, (state.body.radius * 0.995) / rMag);
            }
          }
        }

        const gmst = state.showRotation ? state.body.rotRate * state.simTime : 0;
        for (const sat of state.satellites) {
          sat.trail.push(eciToThree(sat.r, state.scale));
          if (sat.trail.length > 260) sat.trail.shift();

          const ll = P.eciToLatLon(sat.r, gmst);
          sat.groundTrack.push(ll);
          if (sat.groundTrack.length > 420) sat.groundTrack.shift();

          const alt = P.vecNorm(sat.r) - state.body.radius;
          const vel = P.vecNorm(sat.v);
          sat.historyAlt.push(alt);
          sat.historyVel.push(vel);
          if (sat.historyAlt.length > 180) {
            sat.historyAlt.shift();
            sat.historyVel.shift();
          }
        }
      }
    }

    // Rotación planetaria y nubes
    const activeTime = state.appMode === "mission" ? mission.simTime : state.simTime;
    const rotRate = state.appMode === "mission" ? P.BODIES.earth.rotRate : state.body.rotRate;
    const rotAngle = state.showRotation ? rotRate * activeTime : 0;
    planetGroup.rotation.y = rotAngle;
    if (cloudMesh) cloudMesh.rotation.y = rotAngle * 0.12;

    if (state.appMode === "mission" && mission.craft) {
      // Actualizar visuales exclusivos del modo Misiones
      const earth = P.BODIES.earth;
      const scaleM = 6.0 / earth.radius;
      const craft = mission.craft;
      const pos3 = eciToThree(craft.r, scaleM);
      craft.mesh.position.copy(pos3);

      const velDir = eciToThree(craft.v, 1).normalize();
      if (velDir.lengthSq() > 0.1) {
        const target = pos3.clone().add(velDir);
        const m = new THREE.Matrix4().lookAt(target, pos3, new THREE.Vector3(0, 1, 0));
        craft.mesh.quaternion.setFromRotationMatrix(m);
        craft.mesh.rotateY(Math.PI / 2);
      }

      if (craft.burnTimer > 0) {
        craft.burnTimer -= rawDt;
        craft.flame.visible = true;
        const s = 0.75 + Math.random() * 0.65;
        craft.flame.scale.set(s, s, s);
      } else {
        craft.flame.visible = false;
      }

      craft.trailLine.visible = state.showTrail;
      if (state.showTrail && craft.trail.length > 1) {
        craft.trailLine.geometry.dispose();
        craft.trailLine.geometry = new THREE.BufferGeometry().setFromPoints(craft.trail);
      }

      craft.velArrow.visible = state.showVel;
      if (craft.velArrow.visible) {
        craft.velArrow.position.copy(pos3);
        craft.velArrow.setDirection(velDir);
        craft.velArrow.setLength(Math.min(2.6, Math.max(1.0, P.vecNorm(craft.v) * 0.22)), 0.28, 0.14);
      }

      craft.coe = P.rvToCOE(craft.r, craft.v, earth.mu);
      craft.orbitRefreshCounter++;
      if (craft.orbitRefreshCounter >= 12 && state.playing) {
        craft.orbitRefreshCounter = 0;
        updateMissionCraftOrbit();
      }

      if (mission.moonActive && mission.moonMesh) {
        const mNow = P.getMoonState(mission.simTime, mission.moonInitPhase);
        const mPos3 = eciToThree(mNow.r, scaleM);
        mission.moonMesh.position.copy(mPos3);
        mission.moonMesh.rotation.y = mNow.angle;
        if (mission.moonSoiMesh) mission.moonSoiMesh.position.copy(mPos3);
      }

      mission.predCounter++;
      if (mission.predCounter >= 25 && !mission.landedOnMoon) {
        mission.predCounter = 0;
        updateMissionPrediction();
      }
    } else {
      // Actualizar satélites del Sandbox
      for (const sat of state.satellites) {
        const pos3 = eciToThree(sat.r, state.scale);
        sat.mesh.position.copy(pos3);

        const velDir = eciToThree(sat.v, 1).normalize();
        if (velDir.lengthSq() > 0.1) {
          const target = pos3.clone().add(velDir);
          const m = new THREE.Matrix4().lookAt(target, pos3, new THREE.Vector3(0, 1, 0));
          sat.mesh.quaternion.setFromRotationMatrix(m);
          sat.mesh.rotateY(Math.PI / 2);
        }

        if (sat.burnTimer > 0) {
          sat.burnTimer -= rawDt;
          sat.flame.visible = true;
          const s = 0.7 + Math.random() * 0.6;
          sat.flame.scale.set(s, s, s);
        } else {
          sat.flame.visible = false;
        }

        sat.trailLine.visible = state.showTrail;
        if (state.showTrail && sat.trail.length > 1) {
          sat.trailLine.geometry.dispose();
          sat.trailLine.geometry = new THREE.BufferGeometry().setFromPoints(sat.trail);
        }

        sat.velArrow.visible = state.showVel && sat.id === state.activeSatId;
        if (sat.velArrow.visible) {
          sat.velArrow.position.copy(pos3);
          sat.velArrow.setDirection(velDir);
          const vNorm = Math.min(2.6, Math.max(1.0, P.vecNorm(sat.v) * 0.22));
          sat.velArrow.setLength(vNorm, 0.28, 0.14);
        }

        sat.orbitRefreshCounter++;
        if (sat.orbitRefreshCounter >= 12 && state.playing && state.propMode === "rk4") {
          sat.orbitRefreshCounter = 0;
          updateOrbitCurve(sat);
        } else {
          sat.coe = P.rvToCOE(sat.r, sat.v, state.body.mu);
        }
      }
    }

    // Seguimiento de cámara
    if (state.cameraMode === "sat") {
      const targetMesh = state.appMode === "mission"
        ? (mission.craft ? mission.craft.mesh : null)
        : (getActiveSat() ? getActiveSat().mesh : null);
      if (targetMesh) {
        const satPos = targetMesh.position;
        const delta = satPos.clone().sub(controls.target);
        camera.position.add(delta.multiplyScalar(0.18));
        controls.target.lerp(satPos, 0.18);
      }
    } else if (state.cameraMode === "moon" && state.appMode === "mission" && mission.moonActive && mission.moonMesh) {
      const mPos = mission.moonMesh.position;
      const delta = mPos.clone().sub(controls.target);
      camera.position.add(delta.multiplyScalar(0.16));
      controls.target.lerp(mPos, 0.16);
    }

    controls.update();
    renderer.render(scene, camera);

    update3DLabels();

    state.uiSyncCounter++;
    if (state.uiSyncCounter >= 4) {
      state.uiSyncCounter = 0;
      updateMissionClock();
      if (state.appMode === "mission") {
        updateMissionHUD();
      } else {
        updateTelemetryHUD();
        drawGroundTrack();
        drawChart();
      }
    }
  }

  /* ------------------ Proyección de etiquetas HTML sobre WebGL ------------------ */
  function projectToScreen(vec3) {
    const p = vec3.clone().project(camera);
    if (p.z < -1 || p.z > 1) return null;
    return {
      x: (p.x * 0.5 + 0.5) * window.innerWidth,
      y: (-p.y * 0.5 + 0.5) * window.innerHeight
    };
  }

  function placeLabel(el, vec3, text, visible) {
    if (!visible) {
      el.style.display = "none";
      return;
    }
    const sc = projectToScreen(vec3);
    if (!sc) {
      el.style.display = "none";
      return;
    }
    el.style.display = "block";
    el.style.left = sc.x.toFixed(1) + "px";
    el.style.top = sc.y.toFixed(1) + "px";
    if (text) el.textContent = text;
  }

  function update3DLabels() {
    if (state.appMode === "mission") {
      // Ocultar etiquetas del Sandbox
      for (const sat of state.satellites) {
        sat.lblSat.style.display = "none";
        sat.lblAp.style.display = "none";
        sat.lblPe.style.display = "none";
      }
      if (mission.craft) {
        placeLabel(mission.craft.lblSat, mission.craft.mesh.position, mission.craft.name, true);
      }
      if (mission.moonActive && mission.moonLabel && mission.moonMesh) {
        placeLabel(mission.moonLabel, mission.moonMesh.position, "Luna", true);
      } else if (mission.moonLabel) {
        mission.moonLabel.style.display = "none";
      }
      if (mission.nodeMarker && mission.nodeLabel) {
        placeLabel(mission.nodeLabel, mission.nodeMarker.position, mission.nodeLabel.dataset.txt || "Nodo", mission.nodeMarker.visible);
      }
      if (mission.caMarker && mission.caLabel) {
        placeLabel(mission.caLabel, mission.caMarker.position, mission.caLabel.dataset.txt || "CA", mission.caMarker.visible);
      }
      return;
    }

    // Modo Sandbox: ocultar etiquetas de Misión
    if (mission.craft) {
      mission.craft.lblSat.style.display = "none";
    }
    if (mission.moonLabel) mission.moonLabel.style.display = "none";
    if (mission.nodeLabel) mission.nodeLabel.style.display = "none";
    if (mission.caLabel) mission.caLabel.style.display = "none";

    for (const sat of state.satellites) {
      const isAct = sat.id === state.activeSatId;
      placeLabel(sat.lblSat, sat.mesh.position, sat.name, true);
      if (isAct && state.showMarkers && sat.coe.isBound && sat.coe.e > 0.004) {
        const apAlt = Math.max(0, sat.coe.ra - state.body.radius);
        const peAlt = Math.max(0, sat.coe.rp - state.body.radius);
        placeLabel(sat.lblAp, sat.apMarker.position, `Ap ${formatKm(apAlt)}`, true);
        placeLabel(sat.lblPe, sat.peMarker.position, `Pe ${formatKm(peAlt)}`, true);
      } else {
        sat.lblAp.style.display = "none";
        sat.lblPe.style.display = "none";
      }
    }
  }

  /* ------------------ Formateadores ------------------ */
  function formatKm(val) {
    if (!isFinite(val)) return "∞";
    if (Math.abs(val) >= 1e5) return (val / 1e3).toFixed(1) + "k km";
    return val.toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " km";
  }

  function formatDuration(sec) {
    if (!isFinite(sec) || sec < 0) return "∞ (Escape)";
    const d = Math.floor(sec / 86400);
    const h = Math.floor((sec % 86400) / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = Math.floor(sec % 60);
    if (d > 0) return `${d}d ${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m`;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  /* ------------------ Reloj de Misión y Telemetría Sandbox ------------------ */
  function updateMissionClock() {
    const t = state.appMode === "mission" ? mission.simTime : state.simTime;
    const d = Math.floor(t / 86400);
    const h = Math.floor((t % 86400) / 3600);
    const m = Math.floor((t % 3600) / 60);
    const s = Math.floor(t % 60);
    document.getElementById("mission-time").textContent =
      `${String(d).padStart(2, "0")}d ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function formatTimeShort(t) {
    const d = Math.floor(t / 86400);
    const h = Math.floor((t % 86400) / 3600);
    const m = Math.floor((t % 3600) / 60);
    const s = Math.floor(t % 60);
    return `${String(d).padStart(2, "0")}d ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function updateTelemetryHUD() {
    const sat = getActiveSat();
    if (!sat) return;
    const coe = sat.coe;
    const alt = coe.rMag - state.body.radius;
    const apAlt = coe.ra - state.body.radius;
    const peAlt = coe.rp - state.body.radius;
    const gmst = state.showRotation ? state.body.rotRate * state.simTime : 0;
    const ll = P.eciToLatLon(sat.r, gmst);

    document.getElementById("active-sat-badge").textContent = sat.name;
    document.getElementById("tele-alt").textContent = formatKm(alt);
    document.getElementById("tele-vel").textContent = coe.vMag.toFixed(3) + " km/s";
    document.getElementById("tele-period").textContent = formatDuration(coe.period);
    document.getElementById("tele-ecc").textContent = coe.e.toFixed(4);
    document.getElementById("tele-ap").textContent = formatKm(apAlt);
    document.getElementById("tele-pe").textContent = formatKm(peAlt);
    document.getElementById("tele-energy").textContent = coe.energy.toFixed(2) + " km²/s²";
    document.getElementById("tele-angmom").textContent = coe.h.toFixed(0) + " km²/s";
    document.getElementById("tele-lat").textContent = (ll.lat >= 0 ? "+" : "") + ll.lat.toFixed(1) + "°";
    document.getElementById("tele-lon").textContent = (ll.lon >= 0 ? "+" : "") + ll.lon.toFixed(1) + "°";

    const banner = document.getElementById("orbit-status");
    if (peAlt < 0) {
      banner.className = "status-banner status-danger";
      banner.textContent = "ALERTA · TRAYECTORIA DE IMPACTO";
    } else if (!coe.isBound) {
      banner.className = "status-banner status-warn";
      banner.textContent = "HIPERBÓLICA · ÓRBITA DE ESCAPE";
    } else if (state.body.atmoHeight > 0 && peAlt < state.body.atmoHeight) {
      banner.className = "status-banner status-warn";
      banner.textContent = "PRECAUCIÓN · REENTRADA ATMOSFÉRICA";
    } else if (coe.e < 0.01) {
      banner.className = "status-banner status-ok";
      banner.textContent = "ÓRBITA ESTABLE · CIRCULAR";
    } else {
      banner.className = "status-banner status-ok";
      banner.textContent = "ÓRBITA ESTABLE · ELÍPTICA";
    }
  }

  /* ------------------ Mapa 2D Traza Terrestre ------------------ */
  let gtBaseCanvas = null;

  function initGroundTrackMapCache() {
    gtBaseCanvas = document.createElement("canvas");
    gtBaseCanvas.width = 320;
    gtBaseCanvas.height = 160;
    redrawGroundTrackBase();
  }

  function redrawGroundTrackBase() {
    if (!gtBaseCanvas) return;
    const ctx = gtBaseCanvas.getContext("2d");
    const w = gtBaseCanvas.width, h = gtBaseCanvas.height;

    // Fondo
    ctx.fillStyle = state.bodyId === "earth" ? "#07162a" :
      state.bodyId === "mars" ? "#24110c" :
      state.bodyId === "jupiter" ? "#211912" : "#0b0f1c";
    ctx.fillRect(0, 0, w, h);

    // Continentes en la Tierra
    if (state.bodyId === "earth") {
      const continents = getEarthContinentPolygons();
      continents.forEach((poly) => {
        ctx.beginPath();
        poly.forEach(([lon, lat], i) => {
          const x = ((lon + 180) / 360) * w;
          const y = ((90 - lat) / 180) * h;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
        ctx.fillStyle = "rgba(44, 110, 73, 0.55)";
        ctx.fill();
        ctx.strokeStyle = "rgba(0, 229, 255, 0.25)";
        ctx.lineWidth = 0.8;
        ctx.stroke();
      });
    }

    // Rejilla Lat/Lon
    ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
    ctx.lineWidth = 0.6;
    for (let lon = -180; lon <= 180; lon += 45) {
      const x = ((lon + 180) / 360) * w;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let lat = -90; lat <= 90; lat += 30) {
      const y = ((90 - lat) / 180) * h;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    // Ecuador resaltado
    ctx.strokeStyle = "rgba(0, 229, 255, 0.28)";
    ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();
  }

  function drawGroundTrack() {
    const canvas = document.getElementById("groundtrack-canvas");
    if (!canvas || !gtBaseCanvas) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width, h = canvas.height;
    ctx.drawImage(gtBaseCanvas, 0, 0);

    for (const sat of state.satellites) {
      const gt = sat.groundTrack;
      if (gt.length < 2) continue;
      ctx.strokeStyle = sat.color;
      ctx.lineWidth = sat.id === state.activeSatId ? 1.8 : 1.0;
      ctx.globalAlpha = sat.id === state.activeSatId ? 0.95 : 0.45;
      ctx.beginPath();
      for (let i = 0; i < gt.length; i++) {
        const x = ((gt[i].lon + 180) / 360) * w;
        const y = ((90 - gt[i].lat) / 180) * h;
        if (i === 0 || Math.abs(gt[i].lon - gt[i - 1].lon) > 180) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Marcador actual + huella de visibilidad
      const cur = gt[gt.length - 1];
      const cx = ((cur.lon + 180) / 360) * w;
      const cy = ((90 - cur.lat) / 180) * h;

      if (sat.id === state.activeSatId) {
        const rRatio = Math.max(1, sat.coe.rMag / state.body.radius);
        const halfAngleDeg = Math.acos(1 / rRatio) * P.RAD2DEG;
        const rx = (halfAngleDeg / 180) * (w / 2);
        const ry = (halfAngleDeg / 90) * (h / 2);
        ctx.fillStyle = "rgba(0, 229, 255, 0.14)";
        ctx.strokeStyle = "rgba(0, 229, 255, 0.5)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(cx, cy, Math.max(5, rx), Math.max(5, ry), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      ctx.globalAlpha = 1;
      ctx.fillStyle = sat.color;
      ctx.beginPath();
      ctx.arc(cx, cy, sat.id === state.activeSatId ? 3.5 : 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /* ------------------ Gráfica en Tiempo Real (Altitud / Velocidad) ------------------ */
  function drawChart() {
    const canvas = document.getElementById("chart-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = "#040812";
    ctx.fillRect(0, 0, w, h);

    // Rejilla horizontal
    ctx.strokeStyle = "rgba(255, 255, 255, 0.06)";
    ctx.lineWidth = 1;
    for (let i = 1; i <= 3; i++) {
      const y = (i / 4) * h;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    const sat = getActiveSat();
    if (!sat || sat.historyAlt.length < 2) {
      ctx.fillStyle = "rgba(139, 155, 184, 0.6)";
      ctx.font = "10px monospace";
      ctx.fillText("Recolectando telemetría...", 12, h / 2);
      return;
    }

    const drawSeries = (data, color) => {
      let min = Math.min(...data);
      let max = Math.max(...data);
      if (max - min < 1e-4) { min -= 1; max += 1; }
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i < data.length; i++) {
        const x = (i / (data.length - 1)) * (w - 8) + 4;
        const y = h - 14 - ((data[i] - min) / (max - min)) * (h - 28);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      return { min, max };
    };

    const altRange = drawSeries(sat.historyAlt, "#00e5ff");
    const velRange = drawSeries(sat.historyVel, "#ffb300");

    ctx.font = "9px monospace";
    ctx.fillStyle = "#00e5ff";
    ctx.fillText(`h: ${altRange.min.toFixed(0)}–${altRange.max.toFixed(0)} km`, 6, 11);
    ctx.fillStyle = "#ffb300";
    ctx.fillText(`v: ${velRange.min.toFixed(2)}–${velRange.max.toFixed(2)} km/s`, w - 125, 11);
  }

  /* ------------------ UI: Presets, Constantes y Lista ------------------ */
  function renderBodyUI() {
    document.getElementById("body-info-badge").textContent = `μ = ${state.body.mu.toExponential(2)} km³/s²`;
    document.getElementById("body-constants").innerHTML =
      `Radio medio: <span class="accent">${state.body.radius.toLocaleString()} km</span><br/>` +
      `Parámetro μ: <span class="accent">${state.body.mu.toExponential(4)} km³/s²</span><br/>` +
      `Coeficiente J₂: <span class="accent">${state.body.j2.toExponential(4)}</span><br/>` +
      `Veloc. angular: <span class="accent">${state.body.rotRate.toExponential(3)} rad/s</span><br/>` +
      `Atmósfera: <span class="accent">${state.body.atmoHeight > 0 ? state.body.atmoHeight + " km" : "Ninguna"}</span>`;

    const grid = document.getElementById("preset-buttons");
    grid.innerHTML = "";
    state.body.presets.forEach((preset) => {
      const btn = document.createElement("button");
      btn.className = "preset-btn";
      btn.textContent = preset.name;
      btn.addEventListener("click", () => {
        const sat = getActiveSat();
        if (!sat) return;
        const rv = P.coeToRV(preset.a, preset.e, preset.i, preset.raan, preset.argp, preset.nu, state.body.mu);
        sat.r = rv.r;
        sat.v = rv.v;
        sat.name = preset.name.split(" ")[0];
        sat.trail = [];
        sat.groundTrack = [];
        sat.historyAlt = [];
        sat.historyVel = [];
        updateOrbitCurve(sat);
        syncSlidersFromActiveSat();
        renderSatList();
        updateHohmannUI();
      });
      grid.appendChild(btn);
    });

    redrawGroundTrackBase();
  }

  function renderSatList() {
    const list = document.getElementById("sat-list");
    list.innerHTML = "";
    state.satellites.forEach((sat) => {
      const item = document.createElement("div");
      item.className = "sat-item" + (sat.id === state.activeSatId ? " active" : "");
      item.innerHTML = `
        <div class="sat-info">
          <div class="sat-swatch" style="background:${sat.color}"></div>
          <div>
            <div class="sat-name">${sat.name}</div>
            <div class="sat-meta">a=${formatKm(sat.coe.a)} · e=${sat.coe.e.toFixed(3)}</div>
          </div>
        </div>
        ${state.satellites.length > 1 ? `<button class="sat-del" title="Eliminar">×</button>` : ""}
      `;
      item.addEventListener("click", (e) => {
        if (e.target.classList.contains("sat-del")) return;
        state.activeSatId = sat.id;
        state.satellites.forEach(updateOrbitCurve);
        renderSatList();
        syncSlidersFromActiveSat();
        updateHohmannUI();
      });
      const del = item.querySelector(".sat-del");
      if (del) {
        del.addEventListener("click", (e) => {
          e.stopPropagation();
          disposeSatelliteVisuals(sat);
          state.satellites = state.satellites.filter((s) => s.id !== sat.id);
          if (state.activeSatId === sat.id) {
            state.activeSatId = state.satellites[0].id;
          }
          renderSatList();
          syncSlidersFromActiveSat();
        });
      }
      list.appendChild(item);
    });
  }

  function configureRangeSlidersForBody() {
    const minA = Math.round(state.body.radius * 1.03);
    const maxA = Math.round(state.body.radius * 8.0);
    const sA = document.getElementById("input-a");
    sA.min = minA;
    sA.max = maxA;
    sA.step = Math.max(10, Math.round((maxA - minA) / 500));

    const hSlider = document.getElementById("slider-hohmann-alt");
    hSlider.min = Math.round(state.body.radius * 0.03);
    hSlider.max = Math.round(state.body.radius * 7.0);
    hSlider.step = Math.max(50, Math.round(state.body.radius * 0.01));
    const defaultTarget = state.bodyId === "earth" ? 35786 : Math.round(state.body.radius * 2.5);
    hSlider.value = defaultTarget;
    document.getElementById("input-hohmann-alt").value = defaultTarget;
  }

  function syncSlidersFromActiveSat() {
    const sat = getActiveSat();
    if (!sat) return;
    const coe = sat.coe;
    const setPair = (id, val, dec) => {
      const f = Number(val).toFixed(dec);
      document.getElementById("input-" + id).value = val;
      document.getElementById("num-" + id).value = f;
    };
    setPair("a", isFinite(coe.a) ? coe.a : state.body.radius * 1.1, 0);
    setPair("e", Math.min(0.92, coe.e), 3);
    setPair("i", coe.i, 1);
    setPair("raan", coe.raan, 1);
    setPair("argp", coe.argp, 1);
    setPair("nu", coe.nu, 1);
    document.getElementById("hint-alt").textContent = formatKm((coe.a || 0) - state.body.radius);
  }

  function applySlidersToActiveSat() {
    const sat = getActiveSat();
    if (!sat) return;
    const a = parseFloat(document.getElementById("num-a").value) || state.body.radius * 1.07;
    const e = Math.max(0, Math.min(0.92, parseFloat(document.getElementById("num-e").value) || 0));
    const i = parseFloat(document.getElementById("num-i").value) || 0;
    const raan = parseFloat(document.getElementById("num-raan").value) || 0;
    const argp = parseFloat(document.getElementById("num-argp").value) || 0;
    const nu = parseFloat(document.getElementById("num-nu").value) || 0;

    const rv = P.coeToRV(a, e, i, raan, argp, nu, state.body.mu);
    sat.r = rv.r;
    sat.v = rv.v;
    sat.trail = [];
    sat.groundTrack = [];
    sat.historyAlt = [];
    sat.historyVel = [];
    updateOrbitCurve(sat);
    document.getElementById("hint-alt").textContent = formatKm(a - state.body.radius);
    updateHohmannUI();
    renderSatList();
  }

  /* ------------------ Hohmann Transfer ------------------ */
  function updateHohmannUI() {
    const sat = getActiveSat();
    if (!sat) return;
    const targetAlt = parseFloat(document.getElementById("input-hohmann-alt").value) || 35786;
    const r1 = P.vecNorm(sat.r);
    const r2 = state.body.radius + targetAlt;
    const h = P.computeHohmann(r1, r2, state.body.mu);

    document.getElementById("hohmann-dv1").textContent = (h.dv1 >= 0 ? "+" : "") + (h.dv1 * 1000).toFixed(1) + " m/s";
    document.getElementById("hohmann-dv2").textContent = (h.dv2 >= 0 ? "+" : "") + (h.dv2 * 1000).toFixed(1) + " m/s";
    document.getElementById("hohmann-dvt").textContent = (h.dvTotal * 1000).toFixed(1) + " m/s";
    document.getElementById("hohmann-time").textContent = formatDuration(h.transferTime);

    if (state.hohmannPreviewActive) showHohmannPreview();
  }

  function clearHohmannPreview() {
    if (state.hohmannPreviewLine) {
      scene.remove(state.hohmannPreviewLine);
      state.hohmannPreviewLine.geometry.dispose();
      state.hohmannPreviewLine = null;
    }
    state.hohmannPreviewActive = false;
  }

  function showHohmannPreview() {
    clearHohmannPreview();
    const sat = getActiveSat();
    if (!sat) return;
    const targetAlt = parseFloat(document.getElementById("input-hohmann-alt").value) || 35786;
    const r1 = P.vecNorm(sat.r);
    const r2 = state.body.radius + targetAlt;
    const h = P.computeHohmann(r1, r2, state.body.mu);
    const coe = sat.coe;

    const pts = [];
    const argp = r2 >= r1 ? coe.nu : coe.nu + 180;
    for (let k = 0; k <= 90; k++) {
      const nu = r2 >= r1 ? (k / 90) * 180 : 180 + (k / 90) * 180;
      const rv = P.coeToRV(h.aTrans, h.eTrans, coe.i, coe.raan, argp, nu, state.body.mu);
      pts.push(eciToThree(rv.r, state.scale));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineDashedMaterial({ color: 0xffb300, dashSize: 0.45, gapSize: 0.25 });
    const line = new THREE.Line(geo, mat);
    line.computeLineDistances();
    scene.add(line);
    state.hohmannPreviewLine = line;
    state.hohmannPreviewActive = true;
  }

  function addLog(msg) {
    const t = document.getElementById("mission-time").textContent;
    state.maneuverLog.unshift(`[${t}] ${msg}`);
    if (state.maneuverLog.length > 20) state.maneuverLog.pop();
    renderManeuverLog();
  }

  function renderManeuverLog() {
    const el = document.getElementById("maneuver-log");
    if (state.maneuverLog.length === 0) {
      el.innerHTML = `<div class="log-empty">Sin maniobras ejecutadas todavía.</div>`;
      return;
    }
    el.innerHTML = state.maneuverLog.map((m) => `<div class="log-entry">${m}</div>`).join("");
  }

  /* ------------------ Vinculación de Eventos UI ------------------ */
  function bindUI() {
    // Tabs
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
        document.querySelectorAll(".tab-content").forEach((c) => c.classList.remove("active"));
        btn.classList.add("active");
        document.getElementById(btn.dataset.tab).classList.add("active");
      });
    });

    // Play / Pause
    const togglePlay = () => {
      state.playing = !state.playing;
      document.getElementById("play-icon").textContent = state.playing ? "❚❚" : "▶";
    };
    document.getElementById("btn-play").addEventListener("click", togglePlay);
    window.addEventListener("keydown", (e) => {
      if (e.code === "Space" && e.target.tagName !== "INPUT") {
        e.preventDefault();
        togglePlay();
      }
    });

    // Reset contextual según espacio de trabajo activo
    document.getElementById("btn-reset").addEventListener("click", () => {
      if (state.appMode === "mission") {
        startMissionPreset(mission.presetType || "apollo");
      } else {
        loadBody(state.bodyId);
      }
    });

    // Selector de espacio de trabajo (Simulador vs Planificador de Misiones KSP)
    document.getElementById("mode-sandbox").addEventListener("click", () => switchAppMode("sandbox"));
    document.getElementById("mode-mission").addEventListener("click", () => switchAppMode("mission"));

    // Time Warp
    document.querySelectorAll(".warp-group .btn-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".warp-group .btn-chip").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.timeWarp = parseFloat(btn.dataset.warp);
      });
    });

    // Cámara
    document.getElementById("cam-planet").addEventListener("click", (e) => {
      state.cameraMode = "planet";
      e.target.classList.add("active");
      document.getElementById("cam-sat").classList.remove("active");
      document.getElementById("cam-moon").classList.remove("active");
      controls.target.set(0, 0, 0);
    });
    document.getElementById("cam-sat").addEventListener("click", (e) => {
      state.cameraMode = "sat";
      e.target.classList.add("active");
      document.getElementById("cam-planet").classList.remove("active");
      document.getElementById("cam-moon").classList.remove("active");
    });
    document.getElementById("cam-moon").addEventListener("click", (e) => {
      if (!mission.moonActive) return;
      state.cameraMode = "moon";
      e.target.classList.add("active");
      document.getElementById("cam-planet").classList.remove("active");
      document.getElementById("cam-sat").classList.remove("active");
    });

    // Toggles 3D
    const bindToggleBtn = (id, key, onChange) => {
      document.getElementById(id).addEventListener("click", (e) => {
        state[key] = !state[key];
        e.target.classList.toggle("active", state[key]);
        if (onChange) onChange();
      });
    };
    bindToggleBtn("toggle-axes", "showAxes", () => { axesGroup.visible = state.showAxes; });
    bindToggleBtn("toggle-grid", "showGrid", () => { eqGrid.visible = state.showGrid; });
    bindToggleBtn("toggle-vel", "showVel");
    bindToggleBtn("toggle-markers", "showMarkers", () => state.satellites.forEach(updateOrbitCurve));

    // Cambio de cuerpo central
    document.getElementById("select-body").addEventListener("change", (e) => {
      loadBody(e.target.value);
    });

    // Añadir satélite
    document.getElementById("btn-add-sat").addEventListener("click", () => {
      const presets = state.body.presets;
      const preset = presets[state.satellites.length % presets.length];
      addSatellite(`SAT-${state.nextSatCounter}`, preset);
    });

    // Sliders y inputs numéricos de Elementos Orbitales
    ["a", "e", "i", "raan", "argp", "nu"].forEach((key) => {
      const slider = document.getElementById("input-" + key);
      const num = document.getElementById("num-" + key);
      slider.addEventListener("input", () => {
        num.value = slider.value;
        applySlidersToActiveSat();
      });
      num.addEventListener("change", () => {
        slider.value = num.value;
        applySlidersToActiveSat();
      });
    });

    // Maniobras impulsivas
    const sDv = document.getElementById("input-dv");
    const nDv = document.getElementById("num-dv");
    sDv.addEventListener("input", () => { nDv.value = sDv.value; });
    nDv.addEventListener("change", () => { sDv.value = nDv.value; });

    document.querySelectorAll(".burn-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const sat = getActiveSat();
        if (!sat) return;
        const dvKm = (parseFloat(nDv.value) || 0) / 1000;
        const mode = btn.dataset.burn;
        let next;
        if (mode === "prograde") next = P.applyImpulsiveBurn(sat, dvKm, 0, 0);
        if (mode === "retrograde") next = P.applyImpulsiveBurn(sat, -dvKm, 0, 0);
        if (mode === "normal") next = P.applyImpulsiveBurn(sat, 0, dvKm, 0);
        if (mode === "antinormal") next = P.applyImpulsiveBurn(sat, 0, -dvKm, 0);
        if (mode === "radialout") next = P.applyImpulsiveBurn(sat, 0, 0, dvKm);
        if (mode === "radialin") next = P.applyImpulsiveBurn(sat, 0, 0, -dvKm);
        sat.r = next.r;
        sat.v = next.v;
        sat.burnTimer = 0.65;
        updateOrbitCurve(sat);
        syncSlidersFromActiveSat();
        updateHohmannUI();
        renderSatList();

        const msg = `${sat.name}: ${mode.toUpperCase()} ${(dvKm * 1000).toFixed(0)} m/s`;
        document.getElementById("burn-feedback").textContent = "✓ Ejecutado: " + msg;
        addLog(msg);
      });
    });

    // Hohmann
    const hSlider = document.getElementById("slider-hohmann-alt");
    const hNum = document.getElementById("input-hohmann-alt");
    hSlider.addEventListener("input", () => { hNum.value = hSlider.value; updateHohmannUI(); });
    hNum.addEventListener("change", () => { hSlider.value = hNum.value; updateHohmannUI(); });

    document.getElementById("btn-hohmann-preview").addEventListener("click", () => {
      if (state.hohmannPreviewActive) clearHohmannPreview();
      else showHohmannPreview();
    });

    document.getElementById("btn-hohmann-exec").addEventListener("click", () => {
      const sat = getActiveSat();
      if (!sat) return;
      const targetAlt = parseFloat(hNum.value) || 35786;
      const r1 = P.vecNorm(sat.r);
      const r2 = state.body.radius + targetAlt;
      const h = P.computeHohmann(r1, r2, state.body.mu);
      const next = P.applyImpulsiveBurn(sat, h.dv1, 0, 0);
      sat.r = next.r;
      sat.v = next.v;
      sat.burnTimer = 0.9;
      updateOrbitCurve(sat);
      syncSlidersFromActiveSat();
      clearHohmannPreview();
      addLog(`${sat.name}: Hohmann Δv₁=${(h.dv1 * 1000).toFixed(1)} m/s → ${targetAlt.toFixed(0)} km`);
      document.getElementById("burn-feedback").textContent =
        `✓ Inyección Hohmann ejecutada (Δv₁=${(h.dv1 * 1000).toFixed(1)} m/s)`;
    });

    // Opciones de física
    document.querySelectorAll('input[name="prop-mode"]').forEach((r) => {
      r.addEventListener("change", () => { state.propMode = r.value; });
    });
    document.getElementById("opt-j2").addEventListener("change", (e) => { state.useJ2 = e.target.checked; });
    document.getElementById("opt-drag").addEventListener("change", (e) => { state.useDrag = e.target.checked; });
    document.getElementById("input-j2-scale").addEventListener("input", (e) => {
      state.j2Scale = parseInt(e.target.value, 10);
      document.getElementById("label-j2-scale").textContent = state.j2Scale + "x";
    });
    document.getElementById("opt-trail").addEventListener("change", (e) => { state.showTrail = e.target.checked; });
    document.getElementById("opt-rot").addEventListener("change", (e) => { state.showRotation = e.target.checked; });
    document.getElementById("opt-atmo").addEventListener("change", (e) => {
      state.showAtmo = e.target.checked;
      if (cloudMesh) cloudMesh.visible = state.showAtmo;
      if (atmoMesh) atmoMesh.visible = state.showAtmo;
    });

    // Eventos del Planificador de Misiones KSP (pestaña dedicada)
    document.getElementById("btn-mp-ground").addEventListener("click", () => startMissionPreset("ground"));
    document.getElementById("btn-mp-apollo").addEventListener("click", () => startMissionPreset("apollo"));
    document.getElementById("btn-mp-apollo8").addEventListener("click", () => startMissionPreset("apollo8"));
    document.getElementById("btn-mp-geo").addEventListener("click", () => startMissionPreset("geo"));
    document.getElementById("btn-mp-custom").addEventListener("click", () => startMissionPreset("custom"));
    document.getElementById("btn-mp-warp-next").addEventListener("click", warpToNextManeuver);
    document.getElementById("btn-mp-restart").addEventListener("click", () => startMissionPreset(mission.presetType || "apollo"));
    document.getElementById("btn-mp-add-step").addEventListener("click", addCustomMissionStep);

    // Editor flotante de Nodo KSP y clic sobre la órbita 3D
    bindNodeEditorAndRaycaster();
  }

  /* =====================================================================
     CAMBIO DE ESPACIO DE TRABAJO: SANDBOX <-> PLANIFICADOR DE MISIONES
     ===================================================================== */
  function setSandboxVisualsVisible(visible) {
    for (const sat of state.satellites) {
      sat.mesh.visible = visible;
      sat.orbitLine.visible = visible;
      sat.trailLine.visible = visible && state.showTrail;
      sat.velArrow.visible = visible && state.showVel && sat.id === state.activeSatId;
      sat.apMarker.visible = visible && state.showMarkers && sat.id === state.activeSatId && sat.coe.e > 0.004;
      sat.peMarker.visible = visible && state.showMarkers && sat.id === state.activeSatId && sat.coe.e > 0.004;
      if (!visible) {
        sat.lblSat.style.display = "none";
        sat.lblAp.style.display = "none";
        sat.lblPe.style.display = "none";
      }
    }
    if (state.hohmannPreviewLine) state.hohmannPreviewLine.visible = visible;
  }

  function setMissionVisualsVisible(visible) {
    if (mission.craft) {
      mission.craft.mesh.visible = visible;
      mission.craft.orbitLine.visible = visible;
      mission.craft.trailLine.visible = visible && state.showTrail;
      mission.craft.velArrow.visible = visible && state.showVel;
      if (!visible) mission.craft.lblSat.style.display = "none";
    }
    if (mission.moonMesh) mission.moonMesh.visible = visible && mission.moonActive;
    if (mission.moonOrbitLine) mission.moonOrbitLine.visible = visible && mission.moonActive;
    if (mission.moonSoiMesh) mission.moonSoiMesh.visible = visible && mission.moonActive;
    if (mission.predLine) mission.predLine.visible = visible;
    if (mission.nodeMarker) mission.nodeMarker.visible = visible && mission.nodeMarker.userData.hasNode;
    if (mission.caMarker) mission.caMarker.visible = visible && mission.moonActive && mission.caMarker.userData.hasCA;
    if (!visible) {
      if (mission.moonLabel) mission.moonLabel.style.display = "none";
      if (mission.nodeLabel) mission.nodeLabel.style.display = "none";
      if (mission.caLabel) mission.caLabel.style.display = "none";
    }
  }

  function switchAppMode(mode) {
    if (state.appMode === mode) return;
    state.appMode = mode;

    const isMission = mode === "mission";
    document.getElementById("mode-sandbox").classList.toggle("active", !isMission);
    document.getElementById("mode-mission").classList.toggle("active", isMission);
    document.getElementById("mode-sandbox").setAttribute("aria-selected", String(!isMission));
    document.getElementById("mode-mission").setAttribute("aria-selected", String(isMission));

    document.getElementById("left-panel").style.display = isMission ? "none" : "flex";
    document.getElementById("right-panel").style.display = isMission ? "none" : "flex";
    document.getElementById("mission-left-panel").style.display = isMission ? "flex" : "none";
    document.getElementById("mission-right-panel").style.display = isMission ? "flex" : "none";

    if (isMission) {
      setSandboxVisualsVisible(false);
      loadPlanetMesh("earth");
      document.getElementById("cam-moon").style.display = "inline-flex";
      if (!mission.initialized) {
        startMissionPreset("apollo");
      } else {
        setMissionVisualsVisible(true);
        document.getElementById("cam-moon").style.display = mission.moonActive ? "inline-flex" : "none";
        updateMissionHUD();
      }
    } else {
      setMissionVisualsVisible(false);
      closeNodeEditor();
      loadPlanetMesh(state.sandboxBodyId);
      setSandboxVisualsVisible(true);
      document.getElementById("cam-moon").style.display = "none";
      if (state.cameraMode === "moon") {
        state.cameraMode = "planet";
        document.getElementById("cam-planet").classList.add("active");
        document.getElementById("cam-moon").classList.remove("active");
      }
      camera.position.set(16, 11, 18);
      controls.target.set(0, 0, 0);
      controls.update();
      updateTelemetryHUD();
    }
    updateMissionClock();
  }

  /* =====================================================================
     MODO MISIONES KSP (Nave aislada + Nodos + Presupuesto Δv + 4 Presets)
     ===================================================================== */
  function setWarpUI(warpVal) {
    state.timeWarp = warpVal;
    document.querySelectorAll(".warp-group .btn-chip").forEach((b) => {
      b.classList.toggle("active", parseFloat(b.dataset.warp) === warpVal);
    });
  }

  function ensureMissionCraft() {
    if (mission.craft) return mission.craft;
    const { group, flame } = createSatelliteMesh("#ffb300");
    scene.add(group);

    const orbitLine = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0xffb300, transparent: true, opacity: 0.72 })
    );
    scene.add(orbitLine);

    const trailLine = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.95 })
    );
    scene.add(trailLine);

    const velArrow = new THREE.ArrowHelper(
      new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 0), 1.6, 0x00e676, 0.32, 0.16
    );
    scene.add(velArrow);

    const lblSat = createLabelEl("Apolo CSM", "label-sat");

    mission.craft = {
      name: "Apolo CSM",
      r: [6621, 0, 0],
      v: [0, 7.755, 0],
      coe: P.rvToCOE([6621, 0, 0], [0, 7.755, 0], P.BODIES.earth.mu),
      trail: [],
      burnTimer: 0,
      orbitRefreshCounter: 0,
      mesh: group,
      flame,
      orbitLine,
      trailLine,
      velArrow,
      lblSat
    };

    // Marcador 3D de Nodo de Maniobra (octaedro ámbar estilo KSP)
    mission.nodeMarker = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.9, 0),
      new THREE.MeshBasicMaterial({ color: 0xffb300, wireframe: false })
    );
    mission.nodeMarker.userData.hasNode = false;
    mission.nodeMarker.visible = false;
    scene.add(mission.nodeMarker);
    mission.nodeLabel = createLabelEl("Nodo", "label-node");

    // Marcador 3D de Aproximación Mínima Lunar (CA)
    mission.caMarker = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.1, 0),
      new THREE.MeshBasicMaterial({ color: 0x00e5ff, wireframe: true })
    );
    mission.caMarker.userData.hasCA = false;
    mission.caMarker.visible = false;
    scene.add(mission.caMarker);
    mission.caLabel = createLabelEl("CA", "label-ca");

    // Línea de trayectoria predicha (estilo KSP)
    mission.predLine = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineDashedMaterial({ color: 0x00e5ff, dashSize: 4.5, gapSize: 2.5, transparent: true, opacity: 0.78 })
    );
    scene.add(mission.predLine);

    return mission.craft;
  }

  function ensureMoonVisuals(active) {
    const scaleM = 6.0 / P.BODIES.earth.radius;
    if (active && !mission.moonMesh) {
      const mRadius3d = P.MOON_SYSTEM.radius * scaleM;
      mission.moonMesh = new THREE.Mesh(
        new THREE.SphereGeometry(mRadius3d, 36, 36),
        new THREE.MeshStandardMaterial({ map: createPlanetTexture("moon"), roughness: 0.92, metalness: 0 })
      );
      scene.add(mission.moonMesh);

      const orbitPts = [];
      const mDist3d = P.MOON_SYSTEM.distance * scaleM;
      for (let i = 0; i <= 160; i++) {
        const a = (i / 160) * Math.PI * 2;
        orbitPts.push(new THREE.Vector3(Math.cos(a) * mDist3d, 0, -Math.sin(a) * mDist3d));
      }
      mission.moonOrbitLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(orbitPts),
        new THREE.LineBasicMaterial({ color: 0x9aa4b2, transparent: true, opacity: 0.35 })
      );
      scene.add(mission.moonOrbitLine);

      mission.moonSoiMesh = new THREE.Mesh(
        new THREE.SphereGeometry(P.MOON_SYSTEM.soi * scaleM, 20, 14),
        new THREE.MeshBasicMaterial({ color: 0xffcf5c, wireframe: true, transparent: true, opacity: 0.08 })
      );
      scene.add(mission.moonSoiMesh);

      mission.moonLabel = createLabelEl("Luna", "label-ap");
    }

    mission.moonActive = active;
    if (mission.moonMesh) mission.moonMesh.visible = active && state.appMode === "mission";
    if (mission.moonOrbitLine) mission.moonOrbitLine.visible = active && state.appMode === "mission";
    if (mission.moonSoiMesh) mission.moonSoiMesh.visible = active && state.appMode === "mission";
    if (!active && mission.moonLabel) mission.moonLabel.style.display = "none";
    document.getElementById("cam-moon").style.display = active && state.appMode === "mission" ? "inline-flex" : "none";
  }

  function addFlightLog(msg) {
    mission.flightLog.unshift(`[T+${formatTimeShort(mission.simTime)}] ${msg}`);
    if (mission.flightLog.length > 35) mission.flightLog.pop();
    renderFlightLog();
  }

  function renderFlightLog() {
    const el = document.getElementById("mp-flight-log");
    if (!el) return;
    if (mission.flightLog.length === 0) {
      el.innerHTML = `<div class="log-empty">Esperando ignición...</div>`;
      return;
    }
    el.innerHTML = mission.flightLog.map((m) => `<div class="log-entry">${m}</div>`).join("");
  }

  function startMissionPreset(type) {
    mission.initialized = true;
    mission.presetType = type;
    const earth = P.BODIES.earth;
    const craft = ensureMissionCraft();
    mission.simTime = 0;
    mission.flightLog = [];
    mission.landedOnMoon = false;
    mission.landedOffset = null;
    mission.pdiActive = false;
    mission.inMoonSoi = false;
    mission.warpToNext = false;
    mission.lastStepDoneTime = 0;
    mission.caDistKm = Infinity;
    craft.trail = [];
    craft.burnTimer = 0;

    if (type === "ground") {
      ensureMoonVisuals(true);
      craft.name = "Cohete Orbital";
      const r0 = earth.radius + 0.2;
      const vRot = earth.radius * earth.rotRate;
      craft.r = [r0, 0, 0];
      craft.v = [0, vRot, 0];
      mission.moonInitPhase = 114.7 * P.DEG2RAD;
      mission.dvCapacity = 11500;
      mission.groundAscentActive = false;
      mission.steps = [
        { id: 1, name: "Ascenso / Gravity Turn", trigger: "ground_ascent", triggerVal: 250, dir: "prograde", dv: 0, status: "pending" },
        { id: 2, name: "Circularización (Cerrar Órbita)", trigger: "auto_circ", triggerVal: 0, dir: "prograde", dv: 0, status: "pending" }
      ];
      mission.nextStepId = 3;
      // Cámara cerca de la rampa de lanzamiento para ver el despegue
      camera.position.set(10.5, 3.2, 6.2);
      controls.target.set(5.5, 0, 0);
      addFlightLog("🚀 Lanzamiento desde superficie listo (Gravity Turn → 250 km)");
    } else if (type === "geo") {
      ensureMoonVisuals(false);
      craft.name = "SatCom GEO";
      const rv = P.coeToRV(6621, 0.0001, 0, 0, 0, 0, earth.mu);
      craft.r = rv.r;
      craft.v = rv.v;
      mission.dvCapacity = 4500;
      mission.steps = [
        { id: 1, name: "GTO (Transferencia)", trigger: "time", triggerVal: 60, dir: "prograde", dv: 2440, status: "pending" },
        { id: 2, name: "Circularización GEO", trigger: "ap", triggerVal: 0, dir: "prograde", dv: 1470, status: "pending" }
      ];
      mission.nextStepId = 3;
      camera.position.set(42, 42, 58);
      controls.target.set(0, 0, 0);
      addFlightLog("Misión GEO cargada (2 encendidos)");
    } else if (type === "apollo8") {
      ensureMoonVisuals(true);
      craft.name = "Apolo 8 CSM";
      const rv = P.coeToRV(6621, 0.0001, 0, 0, 0, 351.9, earth.mu);
      craft.r = rv.r;
      craft.v = rv.v;
      mission.moonInitPhase = 114.7 * P.DEG2RAD;
      mission.dvCapacity = 4500;
      mission.steps = [
        { id: 1, name: "TLI (Inyección Translunar)", trigger: "time", triggerVal: 120, dir: "prograde", dv: 3121, status: "pending" },
        { id: 2, name: "LOI (Órbita Lunar)", trigger: "lunar_pe", triggerVal: 0, dir: "retrograde", dv: 860, status: "pending" }
      ];
      mission.nextStepId = 3;
      camera.position.set(160, 260, 290);
      controls.target.set(60, 0, -100);
      addFlightLog("Misión Apolo 8 (Órbita Lunar) cargada");
    } else if (type === "custom") {
      ensureMoonVisuals(true);
      craft.name = "Nave Libre";
      const rv = P.coeToRV(6621, 0.0001, 0, 0, 0, 0, earth.mu);
      craft.r = rv.r;
      craft.v = rv.v;
      mission.moonInitPhase = 114.7 * P.DEG2RAD;
      mission.dvCapacity = 6000;
      mission.steps = [];
      mission.nextStepId = 1;
      camera.position.set(22, 18, 28);
      controls.target.set(0, 0, 0);
      addFlightLog("Misión personalizada lista (añade nodos)");
    } else {
      // Apollo Lunar Landing
      ensureMoonVisuals(true);
      craft.name = "Apolo CSM";
      const rv = P.coeToRV(6621, 0.0001, 0, 0, 0, 351.9, earth.mu);
      craft.r = rv.r;
      craft.v = rv.v;
      mission.moonInitPhase = 114.7 * P.DEG2RAD;
      mission.dvCapacity = 5500;
      mission.steps = [
        { id: 1, name: "TLI (Inyección Translunar)", trigger: "time", triggerVal: 120, dir: "prograde", dv: 3121, status: "pending" },
        { id: 2, name: "LOI (Captura Lunar)", trigger: "lunar_pe", triggerVal: 0, dir: "retrograde", dv: 880, status: "pending" },
        { id: 3, name: "DOI (Descenso Orbital)", trigger: "time_after_prev", triggerVal: 1200, dir: "retrograde", dv: 650, status: "pending" },
        { id: 4, name: "PDI (Aterrizaje Suave)", trigger: "lunar_land", triggerVal: 45, dir: "retrograde", dv: 0, status: "pending" }
      ];
      mission.nextStepId = 5;
      camera.position.set(160, 260, 290);
      controls.target.set(60, 0, -100);
      addFlightLog("Misión Apolo (Aterrizaje Lunar) cargada");
    }

    mission.dvRemaining = mission.dvCapacity;
    mission.dvUsed = 0;
    mission.groundAscentActive = false;
    mission.prevVrEarth = P.vecDot(craft.r, craft.v);
    mission.prevVrMoon = 0;
    closeNodeEditor();

    setMissionVisualsVisible(true);
    updateMissionCraftOrbit();
    updateMissionPrediction();
    renderMissionSteps();
    updateMissionHUD();
    controls.update();

    state.playing = true;
    document.getElementById("play-icon").textContent = "❚❚";
    setWarpUI(type === "ground" ? 10 : 500);
  }

  function updateMissionCraftOrbit() {
    const craft = mission.craft;
    if (!craft) return;
    const earth = P.BODIES.earth;
    const scaleM = 6.0 / earth.radius;
    craft.coe = P.rvToCOE(craft.r, craft.v, earth.mu);
    const pts = P.sampleOrbitPoints(craft.coe, earth.mu, 180).map((r) => eciToThree(r, scaleM));
    craft.orbitLine.geometry.dispose();
    craft.orbitLine.geometry = new THREE.BufferGeometry().setFromPoints(pts);
  }

  function updateMissionPrediction() {
    const craft = mission.craft;
    if (!craft || !mission.predLine) return;
    const earth = P.BODIES.earth;
    const scaleM = 6.0 / earth.radius;
    const duration = mission.inMoonSoi ? 14400 : (mission.moonActive ? 480000 : 45000);
    const step = mission.inMoonSoi ? 180 : (mission.moonActive ? 3200 : 450);

    const res = P.predictTrajectory(
      { r: craft.r, v: craft.v },
      mission.simTime,
      duration,
      step,
      earth,
      { useJ2: state.useJ2, j2Scale: state.j2Scale, useMoon: mission.moonActive },
      mission.moonInitPhase,
      mission.steps
    );
    mission.predTimes = res.pointTimes || [];
    mission.predStates = res.pointStates || [];
    const pts = res.points.map((r) => eciToThree(r, scaleM));
    mission.predLine.geometry.dispose();
    mission.predLine.geometry = new THREE.BufferGeometry().setFromPoints(pts);
    mission.predLine.computeLineDistances();

    // Marcador de Nodo de Maniobra 3D (primer burn predicho)
    if (res.burnMarkers && res.burnMarkers.length > 0 && mission.nodeMarker) {
      const bm = res.burnMarkers[0];
      mission.nodeMarker.position.copy(eciToThree(bm.r, scaleM));
      mission.nodeMarker.userData.hasNode = true;
      mission.nodeMarker.visible = state.appMode === "mission";
      mission.nodeLabel.dataset.txt = `Nodo: ${bm.name.split(" ")[0]} (${bm.dv} m/s)`;
    } else if (mission.nodeMarker) {
      mission.nodeMarker.userData.hasNode = false;
      mission.nodeMarker.visible = false;
    }

    // Marcador de Aproximación Mínima Lunar (CA)
    mission.caDistKm = res.minMoonDist;
    if (mission.moonActive && res.closestPoint && isFinite(res.minMoonDist) && res.minMoonDist < 180000 && mission.caMarker) {
      mission.caMarker.position.copy(eciToThree(res.closestPoint, scaleM));
      mission.caMarker.userData.hasCA = true;
      mission.caMarker.visible = state.appMode === "mission";
      mission.caLabel.dataset.txt = `CA ${formatKm(Math.max(0, res.minMoonDist - P.MOON_SYSTEM.radius))}`;
    } else if (mission.caMarker) {
      mission.caMarker.userData.hasCA = false;
      mission.caMarker.visible = false;
    }
  }

  function warpToNextManeuver() {
    const next = mission.steps.find((s) => s.status === "pending");
    if (!next) {
      addFlightLog("No hay más nodos pendientes.");
      return;
    }
    mission.warpToNext = true;
    state.playing = true;
    document.getElementById("play-icon").textContent = "❚❚";
    if (next.trigger === "time") {
      const rem = next.triggerVal - mission.simTime;
      setWarpUI(rem > 20000 ? 20000 : rem > 2000 ? 5000 : rem > 200 ? 500 : 100);
    } else {
      setWarpUI(mission.inMoonSoi ? 500 : 20000);
    }
    addFlightLog(`Warp automático hacia: ${next.name}`);
  }

  function evaluateMissionSequencer(craft, moonSt, dt) {
    let distMoon = Infinity, altMoon = Infinity, vRelMag = 0;
    let rRel = null, vRel = null;
    if (moonSt) {
      rRel = P.vecSub(craft.r, moonSt.r);
      vRel = P.vecSub(craft.v, moonSt.v);
      distMoon = P.vecNorm(rRel);
      altMoon = distMoon - P.MOON_SYSTEM.radius;
      vRelMag = P.vecNorm(vRel);
      mission.moonDistKm = distMoon;
      mission.moonAltKm = altMoon;
      mission.moonRelVelKmS = vRelMag;

      const wasInSoi = mission.inMoonSoi;
      mission.inMoonSoi = distMoon <= P.MOON_SYSTEM.soi;
      if (mission.inMoonSoi && !wasInSoi) {
        addFlightLog("Entrada en SOI de la LUNA");
        if (state.timeWarp > 2000) setWarpUI(500);
        mission.warpToNext = false;
      }
    }

    const vrEarth = P.vecDot(craft.r, craft.v);
    const vrMoon = moonSt ? P.vecDot(rRel, vRel) : 0;

    const nextStep = mission.steps.find((s) => s.status === "pending");
    if (!nextStep) {
      mission.prevVrEarth = vrEarth;
      mission.prevVrMoon = vrMoon;
      return;
    }

    // Seguridad de Warp al acercarse a un encendido
    if (nextStep.trigger === "time" && Math.abs(mission.simTime - nextStep.triggerVal) < 25 && state.timeWarp > 100) {
      setWarpUI(100);
      mission.warpToNext = false;
    }
    if (nextStep.trigger === "lunar_pe" && mission.inMoonSoi && altMoon < 15000 && state.timeWarp > 500) {
      setWarpUI(500);
      mission.warpToNext = false;
    }

    let triggered = false;
    if (nextStep.trigger === "ground_ascent") {
      // Despegue desde la superficie con Gravity Turn estilo KSP hasta alcanzar el apogeo objetivo
      const earth = P.BODIES.earth;
      const rMag = P.vecNorm(craft.r);
      const altKm = Math.max(0, rMag - earth.radius);
      const targetApKm = nextStep.triggerVal || 250;
      const coeNow = P.rvToCOE(craft.r, craft.v, earth.mu);
      const apAltKm = coeNow.isBound ? (coeNow.ra - earth.radius) : Infinity;

      if (apAltKm >= targetApKm) {
        mission.groundAscentActive = false;
        nextStep.status = "done";
        mission.lastStepDoneTime = mission.simTime;
        addFlightLog(`MECO: Apogeo ${apAltKm.toFixed(0)} km alcanzado. Planeando hasta Ap...`);
        renderMissionSteps();
        updateMissionCraftOrbit();
        updateMissionPrediction();
        setWarpUI(100);
      } else {
        mission.groundAscentActive = true;
        if (state.timeWarp > 10) setWarpUI(10);
        craft.burnTimer = 0.25;

        // Vector radial hacia arriba (zenith) y tangencial Este (dirección de lanzamiento)
        const up = P.vecScale(craft.r, 1 / Math.max(rMag, 1e-6));
        const east = P.vecScale([-up[1], up[0], 0], 1 / Math.max(Math.hypot(up[0], up[1]), 1e-6));

        // Pitch: 90° vertical en tierra -> 0° horizontal Este a los 110 km
        const frac = Math.min(1, altKm / 110);
        const pitchRad = (1 - Math.pow(frac, 0.72)) * (Math.PI / 2);
        const cosP = Math.cos(pitchRad);
        const sinP = Math.sin(pitchRad);
        const dir = [
          up[0] * sinP + east[0] * cosP,
          up[1] * sinP + east[1] * cosP,
          up[2] * sinP + east[2] * cosP
        ];

        // Empuje continuo (~3.2G = 0.032 km/s²) con consumo real de Δv
        const accel = 0.032;
        const dvStep = accel * dt;
        const dvSpentMs = Math.min(dvStep * 1000, mission.dvRemaining);
        if (dvSpentMs > 0) {
          const dvActual = dvSpentMs / 1000;
          craft.v = [
            craft.v[0] + dir[0] * dvActual,
            craft.v[1] + dir[1] * dvActual,
            craft.v[2] + dir[2] * dvActual
          ];
          mission.dvRemaining = Math.max(0, mission.dvRemaining - dvSpentMs);
          mission.dvUsed += dvSpentMs;
        }
      }
      mission.prevVrEarth = vrEarth;
      mission.prevVrMoon = vrMoon;
      return;
    }

    if (nextStep.trigger === "auto_circ") {
      if (mission.prevVrEarth > 0 && vrEarth <= 0) {
        const earth = P.BODIES.earth;
        const rMag = P.vecNorm(craft.r);
        const vMag = P.vecNorm(craft.v);
        const vCirc = Math.sqrt(earth.mu / Math.max(rMag, 1));
        const dvKm = Math.min(vCirc - vMag, mission.dvRemaining / 1000);
        const res = P.applyImpulsiveBurn(craft, dvKm, 0, 0);
        craft.r = res.r;
        craft.v = res.v;
        craft.burnTimer = 1.2;
        const dvMs = Math.abs(dvKm) * 1000;
        mission.dvRemaining = Math.max(0, mission.dvRemaining - dvMs);
        mission.dvUsed += dvMs;
        nextStep.dv = Math.round(dvMs);
        nextStep.status = "done";
        mission.lastStepDoneTime = mission.simTime;
        mission.warpToNext = false;
        updateMissionCraftOrbit();
        updateMissionPrediction();
        renderMissionSteps();
        addFlightLog(`⭕ Órbita cerrada! Circularización (${dvMs.toFixed(0)} m/s)`);
        setWarpUI(100);
      }
      mission.prevVrEarth = vrEarth;
      mission.prevVrMoon = vrMoon;
      return;
    }

    if (nextStep.trigger === "time" && mission.simTime >= nextStep.triggerVal) triggered = true;
    else if (nextStep.trigger === "time_after_prev" && mission.simTime >= mission.lastStepDoneTime + nextStep.triggerVal) triggered = true;
    else if (nextStep.trigger === "ap" && mission.prevVrEarth > 0 && vrEarth <= 0) triggered = true;
    else if (nextStep.trigger === "pe" && mission.prevVrEarth < 0 && vrEarth >= 0) triggered = true;
    else if (nextStep.trigger === "lunar_pe" && moonSt && mission.inMoonSoi) {
      if ((mission.prevVrMoon < 0 && vrMoon >= 0) || (altMoon < 450 && vrMoon < 0)) triggered = true;
    } else if (nextStep.trigger === "lunar_land" && moonSt && mission.inMoonSoi && altMoon < (nextStep.triggerVal || 45)) {
      mission.pdiActive = true;
      if (state.timeWarp > 100) setWarpUI(10);
      craft.burnTimer = 0.25;

      const desiredSpeed = Math.max(0.002, Math.sqrt(2 * 0.00162 * Math.max(altMoon, 0)) * 0.55);
      if (vRelMag > desiredSpeed) {
        const decel = Math.min(vRelMag - desiredSpeed, 0.04 * dt);
        const dvSpentMs = decel * 1000;
        mission.dvRemaining = Math.max(0, mission.dvRemaining - dvSpentMs);
        mission.dvUsed += dvSpentMs;
        const vNew = P.vecScale(vRel, (vRelMag - decel) / Math.max(vRelMag, 1e-6));
        craft.v = P.vecAdd(moonSt.v, vNew);
      }

      if (altMoon <= 0.6) {
        const nDir = P.vecScale(rRel, 1 / Math.max(distMoon, 1e-6));
        mission.landedOffset = P.vecScale(nDir, P.MOON_SYSTEM.radius + 0.05);
        craft.r = P.vecAdd(moonSt.r, mission.landedOffset);
        craft.v = moonSt.v.slice();
        mission.landedOnMoon = true;
        mission.pdiActive = false;
        mission.warpToNext = false;
        nextStep.status = "done";
        mission.lastStepDoneTime = mission.simTime;
        setWarpUI(1);
        addFlightLog("🌕 ¡ATERRIZAJE EXITOSO EN LA SUPERFICIE LUNAR!");
        renderMissionSteps();
        updateMissionHUD();
      }
      mission.prevVrEarth = vrEarth;
      mission.prevVrMoon = vrMoon;
      return;
    }

    if (triggered && nextStep.trigger !== "lunar_land") {
      let dPro = 0, dNorm = 0, dRad = 0;
      let rawDvMs = nextStep.dv || 0;
      if (nextStep.dir === "custom3d") {
        const p = nextStep.dvPro || 0;
        const n = nextStep.dvNorm || 0;
        const r = nextStep.dvRad || 0;
        rawDvMs = Math.sqrt(p * p + n * n + r * r);
        const scale = rawDvMs > mission.dvRemaining && rawDvMs > 0 ? mission.dvRemaining / rawDvMs : 1;
        dPro = (p * scale) / 1000;
        dNorm = (n * scale) / 1000;
        dRad = (r * scale) / 1000;
        rawDvMs *= scale;
      } else {
        rawDvMs = Math.min(nextStep.dv || 0, mission.dvRemaining);
        const dvKm = rawDvMs / 1000;
        dPro = nextStep.dir === "prograde" ? dvKm : nextStep.dir === "retrograde" ? -dvKm : 0;
        dNorm = nextStep.dir === "normal" ? dvKm : nextStep.dir === "antinormal" ? -dvKm : 0;
        dRad = nextStep.dir === "radialout" ? dvKm : nextStep.dir === "radialin" ? -dvKm : 0;
      }

      const res = (mission.inMoonSoi && moonSt)
        ? P.applyRelativeBurn(craft, moonSt.r, moonSt.v, dPro, dNorm, dRad)
        : P.applyImpulsiveBurn(craft, dPro, dNorm, dRad);

      craft.r = res.r;
      craft.v = res.v;
      craft.burnTimer = 1.1;
      mission.dvRemaining = Math.max(0, mission.dvRemaining - rawDvMs);
      mission.dvUsed += rawDvMs;
      mission.warpToNext = false;
      nextStep.status = "done";
      if (mission.editingNodeId === nextStep.id) closeNodeEditor();
      mission.lastStepDoneTime = mission.simTime;
      updateMissionCraftOrbit();
      updateMissionPrediction();
      renderMissionSteps();
      addFlightLog(`✓ ${nextStep.name} (${rawDvMs.toFixed(0)} m/s)`);

      if (nextStep.id === 1 && mission.moonActive && mission.presetType !== "ground" && state.timeWarp < 5000) {
        setWarpUI(5000);
      }
    }

    mission.prevVrEarth = vrEarth;
    mission.prevVrMoon = vrMoon;
  }

  function addCustomMissionStep() {
    const name = (document.getElementById("mp-step-name").value || "").trim() || `Nodo ${mission.nextStepId}`;
    const trigger = document.getElementById("mp-step-trigger").value;
    const triggerVal = parseFloat(document.getElementById("mp-step-trigger-val").value) || 0;
    const dir = document.getElementById("mp-step-dir").value;
    const dv = parseFloat(document.getElementById("mp-step-dv").value) || 0;

    mission.steps.push({ id: mission.nextStepId++, name, trigger, triggerVal, dir, dv, status: "pending" });
    document.getElementById("mp-step-name").value = "";
    renderMissionSteps();
    updateMissionPrediction();
    addFlightLog(`Nodo añadido: ${name} (${dv} m/s)`);
  }

  function renderMissionSteps() {
    const list = document.getElementById("mp-steps-list");
    document.getElementById("mp-step-count").textContent = `${mission.steps.length} pasos`;
    if (mission.steps.length === 0) {
      list.innerHTML = `<div class="log-empty">No hay encendidos programados.</div>`;
      return;
    }

    const firstPending = mission.steps.find((s) => s.status === "pending");
    const trigLabel = (s) => {
      if (s.trigger === "ground_ascent") return `Despegue → Ap ${s.triggerVal || 250} km`;
      if (s.trigger === "auto_circ") return "En Apogeo (Auto-Circ.)";
      if (s.trigger === "time") return `T+${Math.round(s.triggerVal)}s`;
      if (s.trigger === "time_after_prev") return `+${s.triggerVal}s tras ant.`;
      if (s.trigger === "ap") return "En Apogeo";
      if (s.trigger === "pe") return "En Perigeo";
      if (s.trigger === "lunar_pe") return "Periápside Lunar";
      if (s.trigger === "lunar_land") return `Aterrizaje (<${s.triggerVal || 45} km)`;
      return s.trigger;
    };

    list.innerHTML = "";
    mission.steps.forEach((step) => {
      const isActive = firstPending && firstPending.id === step.id;
      const cls = step.status === "done" ? "done" : isActive ? "active" : "";
      const badgeCls = step.status === "done" ? "done" : isActive ? "active" : "pending";
      const badgeTxt = step.status === "done" ? "OK ✓" : isActive ? "SIGUIENTE" : "PEND.";
      const isSpecial = step.trigger === "lunar_land" || step.trigger === "ground_ascent" || step.trigger === "auto_circ";
      const descDv = step.dir === "custom3d"
        ? `3-Ejes · ${Math.round(step.dv)} m/s`
        : `${step.dir} ${Math.round(step.dv)} m/s`;

      const el = document.createElement("div");
      el.className = `mission-step ${cls}`;
      el.innerHTML = `
        <div class="step-body">
          <div class="step-title">${step.name}</div>
          <div class="step-meta">${trigLabel(step)} · ${isSpecial ? "Automático" : descDv}</div>
          ${step.status !== "done" && !isSpecial ? `
            <div class="step-inline-controls">
              <button class="step-tweak-btn" data-delta="-50">-50</button>
              <button class="step-tweak-btn" data-delta="-10">-10</button>
              <button class="step-tweak-btn" data-delta="10">+10</button>
              <button class="step-tweak-btn" data-delta="50">+50</button>
            </div>
          ` : ""}
        </div>
        <div class="step-actions">
          <span class="step-badge ${badgeCls}">${badgeTxt}</span>
          ${step.status !== "done" ? `<button class="sat-del" title="Eliminar">×</button>` : ""}
        </div>
      `;

      // Clic en el paso abre el editor flotante KSP de 3 ejes
      el.addEventListener("click", (e) => {
        if (e.target.classList.contains("step-tweak-btn") || e.target.classList.contains("sat-del")) return;
        if (step.status !== "done" && !isSpecial) {
          openNodeEditor(step.id);
        }
      });

      el.querySelectorAll(".step-tweak-btn").forEach((b) => {
        b.addEventListener("click", (e) => {
          e.stopPropagation();
          const d = parseFloat(b.dataset.delta);
          if (step.dir === "custom3d") {
            step.dvPro = (step.dvPro || 0) + d;
            step.dv = Math.sqrt(step.dvPro ** 2 + (step.dvNorm || 0) ** 2 + (step.dvRad || 0) ** 2);
          } else {
            step.dv = Math.max(0, (step.dv || 0) + d);
          }
          renderMissionSteps();
          updateMissionPrediction();
          updateMissionHUD();
          if (mission.editingNodeId === step.id) syncNodeEditorUI(step);
        });
      });

      const del = el.querySelector(".sat-del");
      if (del) {
        del.addEventListener("click", (e) => {
          e.stopPropagation();
          if (mission.editingNodeId === step.id) closeNodeEditor();
          mission.steps = mission.steps.filter((x) => x.id !== step.id);
          renderMissionSteps();
          updateMissionPrediction();
          updateMissionHUD();
        });
      }
      list.appendChild(el);
    });
  }

  /* =====================================================================
     NODO KSP INTERACTIVO: CLIC EN LA ÓRBITA 3D + EDITOR FLOTANTE 3 EJES
     ===================================================================== */
  function stepTo3D(step) {
    if (step.dir === "custom3d") return step;
    const dv = step.dv || 0;
    step.dvPro = step.dir === "prograde" ? dv : step.dir === "retrograde" ? -dv : 0;
    step.dvNorm = step.dir === "normal" ? dv : step.dir === "antinormal" ? -dv : 0;
    step.dvRad = step.dir === "radialout" ? dv : step.dir === "radialin" ? -dv : 0;
    step.dir = "custom3d";
    return step;
  }

  function syncNodeEditorUI(step) {
    const pro = Math.round(step.dvPro || 0);
    const norm = Math.round(step.dvNorm || 0);
    const rad = Math.round(step.dvRad || 0);
    const tot = Math.round(Math.sqrt(pro * pro + norm * norm + rad * rad));
    document.getElementById("kne-title").textContent = step.name;
    document.getElementById("kne-time").textContent = step.trigger === "time"
      ? `T+${formatTimeShort(step.triggerVal)}`
      : step.trigger.toUpperCase();
    document.getElementById("kne-total-dv").textContent = `${tot} m/s`;
    document.getElementById("kne-pro").value = Math.max(-3500, Math.min(3500, pro));
    document.getElementById("kne-norm").value = Math.max(-2000, Math.min(2000, norm));
    document.getElementById("kne-rad").value = Math.max(-2000, Math.min(2000, rad));
    document.getElementById("kne-pro-val").textContent = `${pro >= 0 ? "+" : ""}${pro} m/s`;
    document.getElementById("kne-norm-val").textContent = `${norm >= 0 ? "+" : ""}${norm} m/s`;
    document.getElementById("kne-rad-val").textContent = `${rad >= 0 ? "+" : ""}${rad} m/s`;
  }

  function openNodeEditor(stepId) {
    const step = mission.steps.find((s) => s.id === stepId);
    if (!step) return;
    stepTo3D(step);
    mission.editingNodeId = stepId;
    syncNodeEditorUI(step);
    document.getElementById("ksp-node-editor").style.display = "block";
  }

  function closeNodeEditor() {
    mission.editingNodeId = null;
    const el = document.getElementById("ksp-node-editor");
    if (el) el.style.display = "none";
  }

  function bindNodeEditorAndRaycaster() {
    const applyAxis = () => {
      const step = mission.steps.find((s) => s.id === mission.editingNodeId);
      if (!step) return;
      step.dvPro = parseFloat(document.getElementById("kne-pro").value) || 0;
      step.dvNorm = parseFloat(document.getElementById("kne-norm").value) || 0;
      step.dvRad = parseFloat(document.getElementById("kne-rad").value) || 0;
      step.dv = Math.sqrt(step.dvPro ** 2 + step.dvNorm ** 2 + step.dvRad ** 2);
      syncNodeEditorUI(step);
      renderMissionSteps();
      updateMissionPrediction();
      updateMissionHUD();
    };

    document.getElementById("kne-pro").addEventListener("input", applyAxis);
    document.getElementById("kne-norm").addEventListener("input", applyAxis);
    document.getElementById("kne-rad").addEventListener("input", applyAxis);
    document.getElementById("kne-close").addEventListener("click", closeNodeEditor);

    document.getElementById("kne-del").addEventListener("click", () => {
      if (mission.editingNodeId === null) return;
      mission.steps = mission.steps.filter((x) => x.id !== mission.editingNodeId);
      closeNodeEditor();
      renderMissionSteps();
      updateMissionPrediction();
      updateMissionHUD();
    });

    document.getElementById("kne-warp").addEventListener("click", warpToNextManeuver);

    document.getElementById("kne-circ").addEventListener("click", () => {
      const step = mission.steps.find((s) => s.id === mission.editingNodeId);
      if (!step || !mission.predTimes.length || !mission.predStates.length) return;
      // Buscar estado predicho más cercano al instante del nodo
      let bestIdx = 0;
      let bestDiff = Infinity;
      const targetT = step.trigger === "time" ? step.triggerVal : mission.simTime;
      for (let i = 0; i < mission.predTimes.length; i++) {
        const d = Math.abs(mission.predTimes[i] - targetT);
        if (d < bestDiff) { bestDiff = d; bestIdx = i; }
      }
      const st = mission.predStates[bestIdx];
      const rMag = P.vecNorm(st.r);
      const vMag = P.vecNorm(st.v);
      const vCirc = Math.sqrt(P.BODIES.earth.mu / Math.max(rMag, 1));
      step.dvPro = Math.round((vCirc - vMag) * 1000);
      step.dvNorm = 0;
      step.dvRad = 0;
      step.dv = Math.abs(step.dvPro);
      syncNodeEditorUI(step);
      renderMissionSteps();
      updateMissionPrediction();
      updateMissionHUD();
      addFlightLog(`⭕ ${step.name} ajustado para circularizar (${step.dvPro >= 0 ? "+" : ""}${step.dvPro} m/s)`);
    });

    // Raycaster: clic directo sobre la órbita predicha 3D en modo Misiones KSP
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();
    let downX = 0, downY = 0;

    renderer.domElement.addEventListener("pointerdown", (e) => {
      downX = e.clientX;
      downY = e.clientY;
    });

    renderer.domElement.addEventListener("pointerup", (e) => {
      if (state.appMode !== "mission" || !mission.predLine || !mission.predTimes.length) return;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return; // Fue arrastre de cámara

      const rect = renderer.domElement.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      // Tolerancia de clic escalada según distancia de cámara
      const camDist = camera.position.distanceTo(controls.target);
      raycaster.params.Line.threshold = Math.max(0.8, camDist * 0.032);
      raycaster.setFromCamera(mouse, camera);

      const hits = raycaster.intersectObject(mission.predLine);
      if (hits.length > 0 && typeof hits[0].index === "number") {
        const idx = Math.min(mission.predTimes.length - 1, hits[0].index);
        const tNode = Math.max(mission.simTime + 5, Math.round(mission.predTimes[idx]));
        const newStep = {
          id: mission.nextStepId++,
          name: `Nodo KSP #${mission.nextStepId - 1}`,
          trigger: "time",
          triggerVal: tNode,
          dir: "custom3d",
          dvPro: 0,
          dvNorm: 0,
          dvRad: 0,
          dv: 0,
          status: "pending"
        };
        mission.steps.push(newStep);
        mission.steps.sort((a, b) => {
          if (a.status === "done" && b.status !== "done") return -1;
          if (b.status === "done" && a.status !== "done") return 1;
          if (a.trigger === "time" && b.trigger === "time") return a.triggerVal - b.triggerVal;
          return a.id - b.id;
        });
        renderMissionSteps();
        updateMissionPrediction();
        openNodeEditor(newStep.id);
        addFlightLog(`✦ Creado ${newStep.name} en T+${formatTimeShort(tNode)}`);
      }
    });
  }

  function updateMissionHUD() {
    if (!mission.craft) return;
    const earth = P.BODIES.earth;
    const craft = mission.craft;
    const coe = craft.coe;
    const altEarth = coe.rMag - earth.radius;

    // Presupuesto Δv / Combustible
    const planned = mission.steps
      .filter((s) => s.status === "pending" && s.trigger !== "lunar_land" && s.trigger !== "ground_ascent" && s.trigger !== "auto_circ")
      .reduce((acc, s) => acc + (s.dv || 0), 0);
    const pct = Math.max(0, Math.min(100, (mission.dvRemaining / Math.max(mission.dvCapacity, 1)) * 100));
    document.getElementById("mp-fuel-bar").style.width = pct.toFixed(1) + "%";
    document.getElementById("mp-fuel-text").textContent = `${mission.dvRemaining.toFixed(0)} m/s`;
    document.getElementById("mp-dv-planned").textContent = `${planned.toFixed(0)} m/s`;
    document.getElementById("mp-dv-used").textContent = `${mission.dvUsed.toFixed(0)} m/s`;

    // Ángulo de fase lunar respecto a la nave
    let phaseDegTxt = "—";
    if (mission.moonActive) {
      const mNow = P.getMoonState(mission.simTime, mission.moonInitPhase);
      const satAng = Math.atan2(craft.r[1], craft.r[0]);
      let diff = ((mNow.angle - satAng) * P.RAD2DEG) % 360;
      if (diff < 0) diff += 360;
      phaseDegTxt = diff.toFixed(1) + "°";
    }

    const soiBadge = document.getElementById("mp-soi-badge");
    const banner = document.getElementById("mp-status-banner");
    if (mission.landedOnMoon) {
      soiBadge.textContent = "SUPERFICIE LUNA";
      banner.className = "status-banner status-ok";
      banner.textContent = "🌕 ATERRIZAJE EXITOSO EN LA LUNA";
      document.getElementById("mp-tele-alt").textContent = "0 km";
      document.getElementById("mp-tele-vel").textContent = "0.000 km/s";
    } else if (mission.moonActive && mission.inMoonSoi) {
      soiBadge.textContent = "SOI LUNA";
      banner.className = mission.pdiActive ? "status-banner status-warn" : "status-banner status-ok";
      banner.textContent = mission.pdiActive ? "DESCENSO PROPULSADO (PDI)" : "ÓRBITA / VUELO LUNAR";
      document.getElementById("mp-tele-alt").textContent = formatKm(Math.max(0, mission.moonAltKm));
      document.getElementById("mp-tele-vel").textContent = mission.moonRelVelKmS.toFixed(3) + " km/s";
    } else if (mission.groundAscentActive) {
      soiBadge.textContent = "ASCENSO TIERRA";
      banner.className = "status-banner status-warn";
      banner.textContent = "🚀 DESPEGUE · GRAVITY TURN";
      document.getElementById("mp-tele-alt").textContent = formatKm(Math.max(0, altEarth));
      document.getElementById("mp-tele-vel").textContent = coe.vMag.toFixed(3) + " km/s";
    } else {
      soiBadge.textContent = "SOI TIERRA";
      banner.className = planned > mission.dvRemaining ? "status-banner status-danger" : "status-banner status-ok";
      banner.textContent = planned > mission.dvRemaining
        ? "ALERTA · Δv INSUFICIENTE"
        : "MISIÓN EN CURSO · EN TRAYECTORIA";
      document.getElementById("mp-tele-alt").textContent = formatKm(altEarth);
      document.getElementById("mp-tele-vel").textContent = coe.vMag.toFixed(3) + " km/s";
    }

    document.getElementById("mp-tele-moondist").textContent = mission.moonActive ? formatKm(mission.moonDistKm) : "N/A";
    document.getElementById("mp-tele-moonalt").textContent = mission.moonActive ? formatKm(Math.max(0, mission.moonAltKm)) : "N/A";
    document.getElementById("mp-tele-phase").textContent = phaseDegTxt;
    document.getElementById("mp-tele-ca").textContent = (mission.moonActive && isFinite(mission.caDistKm))
      ? formatKm(Math.max(0, mission.caDistKm - P.MOON_SYSTEM.radius))
      : "—";
    document.getElementById("mp-tele-ap").textContent = formatKm(coe.ra - earth.radius);
    document.getElementById("mp-tele-pe").textContent = formatKm(coe.rp - earth.radius);
  }

  window.addEventListener("DOMContentLoaded", init);
})();
