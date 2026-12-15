/**
 * main.js — Bucle principal, interfaz de usuario, misiones variables, sensores Lidar,
 * modo "6 Mapas a la vez (Generalista)" en cuadrícula 3x2, sonido y Laboratorio de Parámetros.
 */

const simCanvas = document.getElementById('simCanvas');
const ctx = simCanvas.getContext('2d');
const nnCanvas = document.getElementById('nnCanvas');
const nnCtx = nnCanvas.getContext('2d');
const chartCanvas = document.getElementById('chartCanvas');
const chartCtx = chartCanvas.getContext('2d');

// Controles principales
const btnSound = document.getElementById('btnSound');
const btnModeAI = document.getElementById('btnModeAI');
const btnModeManual = document.getElementById('btnModeManual');
const aiControls = document.getElementById('aiControls');
const manualControls = document.getElementById('manualControls');
const btnPause = document.getElementById('btnPause');
const btnResetAI = document.getElementById('btnResetAI');
const btnResetManual = document.getElementById('btnResetManual');
const chkRandomSpawn = document.getElementById('chkRandomSpawn');
const chkBestOnly = document.getElementById('chkBestOnly');
const chkShowSensors = document.getElementById('chkShowSensors');
const chkManualRandom = document.getElementById('chkManualRandom');
const speedButtons = document.querySelectorAll('.speed-btn');

// Misiones y modos de entrenamiento
const levelButtons = document.querySelectorAll('.level-btn');
const btnRegenMap = document.getElementById('btnRegenMap');
const trainModeButtons = document.querySelectorAll('.train-mode-btn');

// Lecturas UI
const statGen = document.getElementById('statGen');
const statLandedLabel = document.getElementById('statLandedLabel');
const statLanded = document.getElementById('statLanded');
const statBestFit = document.getElementById('statBestFit');
const statBestFuel = document.getElementById('statBestFuel');
const nnTitle = document.getElementById('nnTitle');

const inDx = document.getElementById('inDx');
const inDy = document.getElementById('inDy');
const inVx = document.getElementById('inVx');
const inVy = document.getElementById('inVy');
const inSin = document.getElementById('inSin');
const inCos = document.getElementById('inCos');
const inFuel = document.getElementById('inFuel');
const outTilt = document.getElementById('outTilt');
const outThrust = document.getElementById('outThrust');
const sensorStrip = document.getElementById('sensorStrip');

// Laboratorio de Parámetros
const slPopSize = document.getElementById('slPopSize');
const valPopSize = document.getElementById('valPopSize');
const slMutRate = document.getElementById('slMutRate');
const valMutRate = document.getElementById('valMutRate');
const slMutStrength = document.getElementById('slMutStrength');
const valMutStrength = document.getElementById('valMutStrength');
const slElitism = document.getElementById('slElitism');
const valElitism = document.getElementById('valElitism');
const selArch = document.getElementById('selArch');

const slLandBonus = document.getElementById('slLandBonus');
const valLandBonus = document.getElementById('valLandBonus');
const slFuelBonus = document.getElementById('slFuelBonus');
const valFuelBonus = document.getElementById('valFuelBonus');
const slSpeedPen = document.getElementById('slSpeedPen');
const valSpeedPen = document.getElementById('valSpeedPen');
const presetButtons = document.querySelectorAll('.preset-btn');

// Inicializar barras de los 8 sensores en la telemetría
const sensorBars = [];
const SENSOR_LABELS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
for (let i = 0; i < CONFIG.SENSOR_COUNT; i++) {
  const cell = document.createElement('div');
  cell.className = 'sensor-cell';
  cell.innerHTML = `
    <div class="sensor-bar-bg"><div class="sensor-bar-fill"></div></div>
    <span class="sensor-lbl">${SENSOR_LABELS[i]}</span>
  `;
  sensorStrip.appendChild(cell);
  sensorBars.push(cell.querySelector('.sensor-bar-fill'));
}

// Estado de la aplicación
const population = new GeneticPopulation(80, [15, 14, 10, 2]);
const sound = new SoundEngine();
let mode = 'ai'; // 'ai' | 'manual'
let trainMode = 'single'; // 'single' | 'mixed' | 'sixmap'
let isPaused = false;
let stepsPerFrame = 1;

// Estado de mapa único / mixto
let currentLevelId = 'llanura';
let currentLevel = createLevel(currentLevelId);
let aiRockets = [];
let manualRocket = null;

// Estado de modo 6 mapas simultáneos (cuadrícula 3x2)
const TILE_W = 300;
const TILE_H = 200;
const TILE_HDR = 22;
let sixLevels = [];
let sixRockets = [];
let selectedTileIdx = 0;
let lastSixStats = null;

let frameCounter = 0;
const MAX_PARTICLES = 220;
let particles = [];

const stars = Array.from({ length: 110 }, () => ({
  x: Math.random() * CONFIG.WIDTH,
  y: Math.random() * (CONFIG.HEIGHT - 90),
  r: 0.6 + Math.random() * 1.6,
  baseAlpha: 0.25 + Math.random() * 0.65,
  twinkleSpeed: 0.02 + Math.random() * 0.04,
  phase: Math.random() * Math.PI * 2,
}));

const farMountains = [
  { x: 0, y: 430 },
  { x: 110, y: 360 },
  { x: 240, y: 410 },
  { x: 360, y: 340 },
  { x: 490, y: 405 },
  { x: 615, y: 350 },
  { x: 750, y: 415 },
  { x: 850, y: 365 },
  { x: 900, y: 390 },
];

const unlockAudioOnce = () => sound.unlock();
window.addEventListener('pointerdown', unlockAudioOnce, { once: true });
window.addEventListener('keydown', unlockAudioOnce, { once: true });

// Teclado para modo manual
const keys = { left: false, right: false, up: false };

window.addEventListener('keydown', (e) => {
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = true;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = true;
  if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Space') {
    keys.up = true;
    if (mode === 'manual' && e.code === 'Space') e.preventDefault();
  }
  if (e.code === 'KeyR' && mode === 'manual') {
    resetManualRocket();
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = false;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = false;
  if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Space') {
    keys.up = false;
  }
});

// Selección de tile en modo 6 mapas con clic en el canvas
simCanvas.addEventListener('click', (e) => {
  if (mode !== 'ai' || trainMode !== 'sixmap') return;
  const rect = simCanvas.getBoundingClientRect();
  const scaleX = CONFIG.WIDTH / rect.width;
  const scaleY = CONFIG.HEIGHT / rect.height;
  const cx = (e.clientX - rect.left) * scaleX;
  const cy = (e.clientY - rect.top) * scaleY;

  for (let idx = 0; idx < 6; idx++) {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const tx = col * TILE_W;
    const ty = row * (TILE_HDR + TILE_H);
    if (cx >= tx && cx <= tx + TILE_W && cy >= ty && cy <= ty + TILE_HDR + TILE_H) {
      selectedTileIdx = idx;
      break;
    }
  }
});

function spawnExplosionParticles(x, y) {
  if (stepsPerFrame >= 120 || trainMode === 'sixmap') return;
  for (let i = 0; i < 20; i++) {
    if (particles.length >= MAX_PARTICLES) particles.shift();
    const angle = Math.random() * Math.PI * 2;
    const speed = 35 + Math.random() * 150;
    particles.push({
      type: 'spark',
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 30,
      life: 1,
      decay: 0.02 + Math.random() * 0.025,
      size: 2 + Math.random() * 3.5,
      color: Math.random() < 0.5 ? '#fb923c' : '#ef4444',
    });
  }
  if (particles.length < MAX_PARTICLES) {
    particles.push({
      type: 'ring',
      x,
      y,
      radius: 4,
      maxRadius: 48,
      life: 1,
      decay: 0.045,
      color: '#fca5a5',
    });
  }
}

function spawnLandingParticles(x, y) {
  if (stepsPerFrame >= 120 || trainMode === 'sixmap') return;
  for (let i = 0; i < 16; i++) {
    if (particles.length >= MAX_PARTICLES) particles.shift();
    const angle = -Math.PI + Math.random() * Math.PI;
    const speed = 30 + Math.random() * 90;
    particles.push({
      type: 'spark',
      x,
      y: y + 10,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 1,
      decay: 0.018 + Math.random() * 0.015,
      size: 2 + Math.random() * 2.5,
      color: Math.random() < 0.6 ? '#34d399' : '#a7f3d0',
    });
  }
}

function spawnExhaustSmoke(rocket) {
  if (
    stepsPerFrame >= 20 ||
    trainMode === 'sixmap' ||
    rocket.thrust <= 0.1 ||
    rocket.status !== 'flying'
  ) {
    return;
  }
  if (Math.random() > 0.65 || particles.length >= MAX_PARTICLES) return;

  const backX = rocket.x - Math.sin(rocket.angle) * 18;
  const backY = rocket.y + Math.cos(rocket.angle) * 18;
  particles.push({
    type: 'smoke',
    x: backX + (Math.random() - 0.5) * 4,
    y: backY + (Math.random() - 0.5) * 4,
    vx: -Math.sin(rocket.angle) * (40 + rocket.thrust * 60) + (Math.random() - 0.5) * 18,
    vy: Math.cos(rocket.angle) * (40 + rocket.thrust * 60) + (Math.random() - 0.5) * 18,
    life: 1,
    decay: 0.032,
    size: 2.5 + rocket.thrust * 3,
    color: '#94a3b8',
  });
}

function updateParticles() {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= p.decay;
    if (p.life <= 0) {
      particles.splice(i, 1);
      continue;
    }
    if (p.type === 'ring') {
      p.radius += (p.maxRadius - p.radius) * 0.18;
    } else {
      p.x += p.vx * CONFIG.DT;
      p.y += p.vy * CONFIG.DT;
      if (p.type === 'spark') p.vy += 90 * CONFIG.DT;
    }
  }
}

function drawParticles() {
  for (const p of particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.life);
    if (p.type === 'ring') {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(
        p.x,
        p.y,
        p.size * (p.type === 'smoke' ? 1.4 - p.life * 0.4 : 1),
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
    ctx.restore();
  }
}

function spawnGeneration() {
  const spawn = createSpawn(currentLevel, chkRandomSpawn.checked);
  aiRockets = population.brains.map((brain) => new Rocket(spawn, brain));
}

function initSixLevels(regenerateAll = true) {
  if (regenerateAll || sixLevels.length !== 6) {
    sixLevels = LEVEL_IDS.map((id) => createLevel(id));
  } else {
    sixLevels[5] = createLevel('aleatorio');
  }
}

function spawnSixMapGeneration() {
  const useRandomSpawn = chkRandomSpawn.checked;
  sixRockets = sixLevels.map((lvl) => {
    const sp = createSpawn(lvl, useRandomSpawn);
    return population.brains.map((brain) => new Rocket(sp, brain));
  });
}

function resetManualRocket() {
  const spawn = createSpawn(currentLevel, chkManualRandom.checked);
  manualRocket = new Rocket(spawn, null);
  manualRocket.getInputs(currentLevel);
  particles = [];
}

function setTrainMode(nextMode) {
  trainMode = nextMode;
  trainModeButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.train === nextMode);
  });

  if (nextMode === 'sixmap') {
    statLandedLabel.textContent = 'Mejor Generalista';
    statLanded.textContent = lastSixStats
      ? `${lastSixStats.bestMapsLanded} / 6 mapas`
      : '0 / 6 mapas';
    initSixLevels(true);
    spawnSixMapGeneration();
  } else {
    statLandedLabel.textContent = 'Aterrizados';
    statLanded.textContent = `0 / ${population.size}`;
    if (nextMode === 'mixed') {
      currentLevel = createLevel('aleatorio');
    }
    spawnGeneration();
  }
  particles = [];
}

function switchLevel(levelId) {
  currentLevelId = levelId;
  currentLevel = createLevel(levelId);
  particles = [];

  levelButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.level === levelId);
  });

  if (mode === 'ai') {
    if (trainMode !== 'single') {
      setTrainMode('single');
    } else {
      spawnGeneration();
    }
  } else {
    resetManualRocket();
  }
}

function resetAISimulation(newArch = null) {
  population.reset(newArch);
  particles = [];
  lastSixStats = null;
  statGen.textContent = '1';
  statBestFit.textContent = '0';
  statBestFuel.textContent = '—';
  nnTitle.textContent = `Red Neuronal en Tiempo Real [${population.layerSizes.join(' → ')}]`;

  if (trainMode === 'sixmap') {
    statLandedLabel.textContent = 'Mejor Generalista';
    statLanded.textContent = '0 / 6 mapas';
    initSixLevels(true);
    spawnSixMapGeneration();
  } else {
    statLandedLabel.textContent = 'Aterrizados';
    statLanded.textContent = `0 / ${population.size}`;
    spawnGeneration();
  }
}

// Eventos de misiones y modo de entrenamiento
levelButtons.forEach((btn) => {
  btn.addEventListener('click', () => switchLevel(btn.dataset.level));
});

trainModeButtons.forEach((btn) => {
  btn.addEventListener('click', () => setTrainMode(btn.dataset.train));
});

btnRegenMap.addEventListener('click', () => {
  if (trainMode === 'sixmap') {
    initSixLevels(false);
    spawnSixMapGeneration();
    return;
  }
  const targetId =
    trainMode === 'mixed' || currentLevelId === 'aleatorio'
      ? 'aleatorio'
      : currentLevelId;
  currentLevel = createLevel(targetId);
  particles = [];
  if (mode === 'ai') spawnGeneration();
  else resetManualRocket();
});

// Eventos de botones principales
btnSound.addEventListener('click', () => {
  const next = !sound.enabled;
  sound.setEnabled(next);
  btnSound.textContent = next ? 'Sonido: ON' : 'Sonido: OFF';
  btnSound.classList.toggle('active', next);
});

btnModeAI.addEventListener('click', () => {
  mode = 'ai';
  btnModeAI.classList.add('active');
  btnModeManual.classList.remove('active');
  aiControls.classList.remove('hidden');
  manualControls.classList.add('hidden');
  particles = [];
});

btnModeManual.addEventListener('click', () => {
  mode = 'manual';
  btnModeManual.classList.add('active');
  btnModeAI.classList.remove('active');
  manualControls.classList.remove('hidden');
  aiControls.classList.add('hidden');
  resetManualRocket();
});

speedButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    speedButtons.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    stepsPerFrame = Number(btn.dataset.speed);
  });
});

btnPause.addEventListener('click', () => {
  isPaused = !isPaused;
  btnPause.textContent = isPaused ? 'Reanudar' : 'Pausar';
  if (isPaused) sound.updateThrust(0, false);
});

btnResetAI.addEventListener('click', () => resetAISimulation());
btnResetManual.addEventListener('click', resetManualRocket);

// Eventos del Laboratorio de Parámetros
function syncLabInputsToPopulation() {
  population.size = Number(slPopSize.value);
  valPopSize.textContent = slPopSize.value;

  const mutRatePct = Number(slMutRate.value);
  population.params.mutationRate = mutRatePct / 100;
  valMutRate.textContent = `${mutRatePct}%`;

  const mutStr = Number(slMutStrength.value);
  population.params.mutationStrength = mutStr;
  valMutStrength.textContent = mutStr.toFixed(2);

  const elitism = Number(slElitism.value);
  population.params.elitism = elitism;
  valElitism.textContent = String(elitism);

  const landBonus = Number(slLandBonus.value);
  population.params.rewards.landingBonus = landBonus;
  valLandBonus.textContent = String(landBonus);

  const fuelBonus = Number(slFuelBonus.value);
  population.params.rewards.fuelBonus = fuelBonus;
  valFuelBonus.textContent = String(fuelBonus);

  const speedPen = Number(slSpeedPen.value);
  population.params.rewards.speedPenalty = speedPen;
  valSpeedPen.textContent = speedPen.toFixed(1);
}

[
  slPopSize,
  slMutRate,
  slMutStrength,
  slElitism,
  slLandBonus,
  slFuelBonus,
  slSpeedPen,
].forEach((el) => {
  el.addEventListener('input', syncLabInputsToPopulation);
});

selArch.addEventListener('change', () => {
  const arch = selArch.value.split(',').map(Number);
  resetAISimulation(arch);
});

const PRESETS = {
  balanced: {
    popSize: 80,
    mutRate: 12,
    mutStrength: 0.25,
    elitism: 6,
    landBonus: 1000,
    fuelBonus: 500,
    speedPen: 0.9,
  },
  chaos: {
    popSize: 80,
    mutRate: 45,
    mutStrength: 0.7,
    elitism: 2,
    landBonus: 1000,
    fuelBonus: 500,
    speedPen: 0.9,
  },
  nomut: {
    popSize: 80,
    mutRate: 0,
    mutStrength: 0.25,
    elitism: 6,
    landBonus: 1000,
    fuelBonus: 500,
    speedPen: 0.9,
  },
  eco: {
    popSize: 100,
    mutRate: 14,
    mutStrength: 0.25,
    elitism: 8,
    landBonus: 600,
    fuelBonus: 1400,
    speedPen: 1.2,
  },
};

presetButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const p = PRESETS[btn.dataset.preset];
    if (!p) return;
    slPopSize.value = p.popSize;
    slMutRate.value = p.mutRate;
    slMutStrength.value = p.mutStrength;
    slElitism.value = p.elitism;
    slLandBonus.value = p.landBonus;
    slFuelBonus.value = p.fuelBonus;
    slSpeedPen.value = p.speedPen;
    syncLabInputsToPopulation();
  });
});

function stepAIOnce() {
  let anyFlying = false;
  let frameLanded = false;
  let frameCrashed = false;

  for (const rocket of aiRockets) {
    if (rocket.status !== 'flying') continue;
    anyFlying = true;
    const inputs = rocket.getInputs(currentLevel);
    const { tilt, thrust } = rocket.brain.forward(inputs);
    rocket.step(tilt, thrust, currentLevel);

    if (rocket.status === 'crashed') {
      frameCrashed = true;
      spawnExplosionParticles(rocket.x, rocket.y);
    } else if (rocket.status === 'landed') {
      frameLanded = true;
      spawnLandingParticles(rocket.x, rocket.y);
    }
  }

  if (stepsPerFrame <= 5) {
    if (frameLanded) sound.playLanding();
    else if (frameCrashed) sound.playExplosion();
  }

  if (!anyFlying) {
    const result = population.evolve(aiRockets, currentLevel);
    statGen.textContent = String(population.generation);
    statLanded.textContent = `${result.landedCount} / ${aiRockets.length}`;
    statBestFit.textContent = Math.round(result.bestRocket.fitness).toString();
    statBestFuel.textContent =
      result.landedCount > 0
        ? `${Math.round(result.bestFuel * 100)}%`
        : '—';

    if (stepsPerFrame <= 20) sound.playGenTick();

    if (trainMode === 'mixed') {
      currentLevel = createLevel('aleatorio');
    }
    spawnGeneration();
  }
}

function stepSixMapOnce() {
  let anyFlying = false;

  for (let m = 0; m < sixLevels.length; m++) {
    const lvl = sixLevels[m];
    const rockets = sixRockets[m];
    for (let i = 0; i < rockets.length; i++) {
      const rocket = rockets[i];
      if (rocket.status !== 'flying') continue;
      anyFlying = true;
      const inputs = rocket.getInputs(lvl);
      const { tilt, thrust } = rocket.brain.forward(inputs);
      rocket.step(tilt, thrust, lvl);
    }
  }

  if (!anyFlying) {
    const count = sixRockets[0].length;
    const brainEntries = [];
    for (let i = 0; i < count; i++) {
      brainEntries.push({
        brain: sixRockets[0][i].brain,
        rockets: sixRockets.map((arr) => arr[i]),
      });
    }

    const res = population.evolveMultiMap(brainEntries, sixLevels);
    lastSixStats = res;

    statGen.textContent = String(population.generation);
    statLanded.textContent = `${res.bestMapsLanded} / 6 mapas`;
    statBestFit.textContent = Math.round(res.bestEntry.fitness).toString();
    statBestFuel.textContent =
      res.bestMapsLanded > 0
        ? `${Math.round(res.bestFuel * 100)}%`
        : '—';

    if (stepsPerFrame <= 20) sound.playGenTick();

    // Renovar el sexto mapa (aleatorio) cada generación para seguir probando generalización
    sixLevels[5] = createLevel('aleatorio');
    spawnSixMapGeneration();
  }
}

function stepManualOnce() {
  if (!manualRocket || manualRocket.status !== 'flying') return;
  manualRocket.getInputs(currentLevel);
  const tilt = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  const thrust = keys.up ? 1 : 0;
  manualRocket.step(tilt, thrust, currentLevel);

  if (manualRocket.status === 'crashed') {
    spawnExplosionParticles(manualRocket.x, manualRocket.y);
    sound.playExplosion();
  } else if (manualRocket.status === 'landed') {
    spawnLandingParticles(manualRocket.x, manualRocket.y);
    sound.playLanding();
  }
}

function getLeaderForLevel(rockets, level) {
  let best = rockets[0];
  let bestScore = -Infinity;

  for (const r of rockets) {
    const dist = Math.hypot(
      r.x - level.padX,
      level.padY - CONFIG.ROCKET_HALF_H - r.y
    );
    let score = -dist;
    if (r.status === 'landed') score += 2000 + r.fuel * 500;
    else if (r.status === 'flying') score += 500;

    if (score > bestScore) {
      bestScore = score;
      best = r;
    }
  }
  return best;
}

function drawBackground(level, leader, simplified = false) {
  const skyGrad = ctx.createLinearGradient(0, 0, 0, CONFIG.HEIGHT);
  skyGrad.addColorStop(0, '#040710');
  skyGrad.addColorStop(0.6, '#0a1224');
  skyGrad.addColorStop(1, '#121d36');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);

  if (!simplified) {
    const nebula = ctx.createRadialGradient(210, 140, 20, 210, 140, 260);
    nebula.addColorStop(0, 'rgba(56, 189, 248, 0.08)');
    nebula.addColorStop(0.6, 'rgba(139, 92, 246, 0.04)');
    nebula.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = nebula;
    ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);

    for (const s of stars) {
      const twinkle = 0.7 + 0.3 * Math.sin(frameCounter * s.twinkleSpeed + s.phase);
      ctx.fillStyle = `rgba(255, 255, 255, ${s.baseAlpha * twinkle})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    const moonX = 780;
    const moonY = 86;
    const moonGrad = ctx.createRadialGradient(moonX - 8, moonY - 8, 4, moonX, moonY, 30);
    moonGrad.addColorStop(0, '#e2e8f0');
    moonGrad.addColorStop(1, '#64748b');
    ctx.fillStyle = moonGrad;
    ctx.beginPath();
    ctx.arc(moonX, moonY, 30, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Estrellas ligeras en cuadrícula
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    for (let i = 0; i < stars.length; i += 3) {
      const s = stars[i];
      ctx.fillRect(s.x, s.y, 2, 2);
    }
  }

  ctx.fillStyle = '#0c1425';
  ctx.beginPath();
  ctx.moveTo(0, CONFIG.HEIGHT);
  for (const pt of farMountains) ctx.lineTo(pt.x, pt.y);
  ctx.lineTo(CONFIG.WIDTH, CONFIG.HEIGHT);
  ctx.closePath();
  ctx.fill();

  const terrainGrad = ctx.createLinearGradient(0, 310, 0, CONFIG.HEIGHT);
  terrainGrad.addColorStop(0, '#273654');
  terrainGrad.addColorStop(0.5, '#1a253d');
  terrainGrad.addColorStop(1, '#0d1424');
  ctx.fillStyle = terrainGrad;
  ctx.beginPath();
  ctx.moveTo(0, CONFIG.HEIGHT);
  const stepX = simplified ? 8 : 4;
  for (let x = 0; x <= CONFIG.WIDTH; x += stepX) {
    ctx.lineTo(x, level.terrainY[x]);
  }
  ctx.lineTo(CONFIG.WIDTH, level.terrainY[CONFIG.WIDTH]);
  ctx.lineTo(CONFIG.WIDTH, CONFIG.HEIGHT);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#475f8c';
  ctx.lineWidth = simplified ? 3 : 2;
  ctx.beginPath();
  ctx.moveTo(0, level.terrainY[0]);
  for (let x = stepX; x <= CONFIG.WIDTH; x += stepX) {
    ctx.lineTo(x, level.terrainY[x]);
  }
  ctx.stroke();

  const padLeft = level.padX - level.padWidth / 2;
  const padY = level.padY;

  const beamGrad = ctx.createLinearGradient(0, padY - 125, 0, padY);
  beamGrad.addColorStop(0, 'rgba(52, 211, 153, 0)');
  beamGrad.addColorStop(1, 'rgba(52, 211, 153, 0.16)');
  ctx.fillStyle = beamGrad;
  ctx.fillRect(padLeft + 4, padY - 125, level.padWidth - 8, 125);

  ctx.fillStyle = '#0d332d';
  ctx.fillRect(padLeft, padY - 5, level.padWidth, 9);
  ctx.fillStyle = '#34d399';
  ctx.fillRect(padLeft, padY - 5, level.padWidth, 4);

  const beaconPulse = 0.55 + 0.45 * Math.sin(frameCounter * 0.12);
  ctx.fillStyle = `rgba(251, 191, 36, ${beaconPulse})`;
  ctx.beginPath();
  ctx.arc(padLeft, padY - 8, 4.5, 0, Math.PI * 2);
  ctx.arc(padLeft + level.padWidth, padY - 8, 4.5, 0, Math.PI * 2);
  ctx.fill();

  for (const m of level.meteorites) {
    const nearLeader =
      leader &&
      leader.status === 'flying' &&
      Math.hypot(leader.x - m.x, leader.y - m.y) < m.r + 75;

    if (nearLeader) {
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.6)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r + 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    const rockGrad = ctx.createRadialGradient(
      m.x - m.r * 0.3,
      m.y - m.r * 0.3,
      m.r * 0.15,
      m.x,
      m.y,
      m.r
    );
    rockGrad.addColorStop(0, '#94a3b8');
    rockGrad.addColorStop(0.55, '#475569');
    rockGrad.addColorStop(1, '#1e293b');
    ctx.fillStyle = rockGrad;
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (!simplified) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
      for (const c of m.craters) {
        ctx.beginPath();
        ctx.arc(m.x + c.dx, m.y + c.dy, c.cr, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawSensors(rocket) {
  if (!chkShowSensors.checked || !rocket || rocket.status !== 'flying') return;
  if (!rocket.sensorHits || rocket.sensorHits.length === 0) return;

  ctx.save();
  for (const hit of rocket.sensorHits) {
    const danger = hit.norm;
    let color = 'rgba(56, 189, 248, 0.28)';
    if (danger > 0.6) color = 'rgba(248, 113, 113, 0.78)';
    else if (danger > 0.25) color = 'rgba(251, 191, 36, 0.58)';

    ctx.strokeStyle = color;
    ctx.lineWidth = danger > 0.25 ? 1.8 : 1;
    ctx.beginPath();
    ctx.moveTo(rocket.x, rocket.y);
    ctx.lineTo(hit.x, hit.y);
    ctx.stroke();

    if (danger > 0.05) {
      ctx.fillStyle = danger > 0.6 ? '#f87171' : '#fbbf24';
      ctx.beginPath();
      ctx.arc(hit.x, hit.y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawRocket(rocket, isLeader, showFuelBar = true) {
  ctx.save();
  ctx.translate(rocket.x, rocket.y);
  ctx.rotate(rocket.angle);

  const alpha = isLeader ? 1 : 0.28;
  ctx.globalAlpha = rocket.status === 'crashed' ? alpha * 0.4 : alpha;

  if (rocket.status === 'flying' && rocket.thrust > 0.04) {
    const flameLen = 10 + rocket.thrust * 26 + Math.random() * 6;
    ctx.fillStyle = isLeader ? 'rgba(249, 115, 22, 0.9)' : 'rgba(245, 158, 11, 0.75)';
    ctx.beginPath();
    ctx.moveTo(-6, 15);
    ctx.lineTo(6, 15);
    ctx.lineTo(0, 15 + flameLen);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.moveTo(-3, 15);
    ctx.lineTo(3, 15);
    ctx.lineTo(0, 15 + flameLen * 0.58);
    ctx.closePath();
    ctx.fill();
  }

  ctx.strokeStyle = isLeader ? '#cbd5e1' : '#64748b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-6, 11);
  ctx.lineTo(-13, 18);
  ctx.moveTo(6, 11);
  ctx.lineTo(13, 18);
  ctx.stroke();

  ctx.fillStyle = rocket.status === 'crashed' ? '#991b1b' : '#dc2626';
  ctx.beginPath();
  ctx.moveTo(-7, 4);
  ctx.lineTo(-12, 13);
  ctx.lineTo(-7, 13);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(7, 4);
  ctx.lineTo(12, 13);
  ctx.lineTo(7, 13);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#475569';
  ctx.fillRect(-4, 13, 8, 3);

  if (rocket.status === 'landed') {
    ctx.fillStyle = '#34d399';
  } else if (rocket.status === 'crashed') {
    ctx.fillStyle = '#ef4444';
  } else if (isLeader) {
    const bodyGrad = ctx.createLinearGradient(-8, 0, 8, 0);
    bodyGrad.addColorStop(0, '#94a3b8');
    bodyGrad.addColorStop(0.45, '#f8fafc');
    bodyGrad.addColorStop(1, '#cbd5e1');
    ctx.fillStyle = bodyGrad;
  } else {
    ctx.fillStyle = '#7dd3fc';
  }

  ctx.beginPath();
  ctx.moveTo(0, -18);
  ctx.lineTo(7.5, -3);
  ctx.lineTo(7.5, 13);
  ctx.lineTo(-7.5, 13);
  ctx.lineTo(-7.5, -3);
  ctx.closePath();
  ctx.fill();

  if (rocket.status === 'flying') {
    ctx.fillStyle = isLeader ? '#0ea5e9' : '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(6, -6);
    ctx.lineTo(-6, -6);
    ctx.closePath();
    ctx.fill();
  }

  if (isLeader) {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(0, 1, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(-0.8, 0.2, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();

  if (isLeader && showFuelBar && rocket.status === 'flying') {
    ctx.save();
    const bx = rocket.x + 18;
    const by = rocket.y - 12;
    ctx.fillStyle = 'rgba(11, 16, 27, 0.75)';
    ctx.fillRect(bx, by, 5, 24);
    const fillH = Math.max(0, Math.min(1, rocket.fuel)) * 22;
    ctx.fillStyle = rocket.fuel > 0.25 ? '#34d399' : '#f87171';
    ctx.fillRect(bx + 1, by + 23 - fillH, 3, fillH);
    ctx.restore();
  }
}

function drawSixMapGrid() {
  ctx.fillStyle = '#060911';
  ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);

  for (let idx = 0; idx < 6; idx++) {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const tx = col * TILE_W;
    const ty = row * (TILE_HDR + TILE_H);
    const lvl = sixLevels[idx];
    const rockets = sixRockets[idx];
    const leader = getLeaderForLevel(rockets, lvl);
    const isSelected = idx === selectedTileIdx;

    // Barra superior de la celda
    ctx.fillStyle = isSelected ? '#162c4d' : '#101829';
    ctx.fillRect(tx, ty, TILE_W, TILE_HDR);

    const flyingCount = rockets.filter((r) => r.status === 'flying').length;
    const landedCount = rockets.filter((r) => r.status === 'landed').length;

    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = isSelected ? '#38bdf8' : '#cbd5e1';
    ctx.fillText(lvl.name, tx + 8, ty + 15);

    ctx.font = '11px monospace';
    ctx.textAlign = 'right';
    ctx.fillStyle = landedCount > 0 ? '#34d399' : '#8b9bb8';
    ctx.fillText(`Vol:${flyingCount}  Atr:${landedCount}`, tx + TILE_W - 8, ty + 15);

    // Mundo escalado 1/3 dentro de 300x200
    ctx.save();
    ctx.beginPath();
    ctx.rect(tx, ty + TILE_HDR, TILE_W, TILE_H);
    ctx.clip();

    ctx.translate(tx, ty + TILE_HDR);
    ctx.scale(1 / 3, 1 / 3);

    drawBackground(lvl, leader, true);
    if (!chkBestOnly.checked) {
      for (const r of rockets) {
        if (r !== leader) drawRocket(r, false, false);
      }
    }
    if (leader) {
      drawSensors(leader);
      drawRocket(leader, true, false);
    }
    ctx.restore();

    // Borde de la celda
    ctx.strokeStyle = isSelected ? '#38bdf8' : '#233152';
    ctx.lineWidth = isSelected ? 2 : 1;
    ctx.strokeRect(tx + 0.5, ty + 0.5, TILE_W - 1, TILE_HDR + TILE_H - 1);
  }

  // Panel inferior Scorecard Generalista (y = 444..600)
  const panelY = 2 * (TILE_HDR + TILE_H);
  ctx.fillStyle = '#0d1424';
  ctx.fillRect(0, panelY, CONFIG.WIDTH, CONFIG.HEIGHT - panelY);
  ctx.strokeStyle = '#233152';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, panelY + 0.5);
  ctx.lineTo(CONFIG.WIDTH, panelY + 0.5);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillStyle = '#34d399';
  ctx.fillText(
    `MODO 6 MAPAS SIMULTÁNEOS (GENERALISTA) — Gen ${population.generation} · Vel ${Math.min(stepsPerFrame, 30)}x`,
    16,
    panelY + 24
  );

  ctx.font = '12px sans-serif';
  ctx.fillStyle = '#8b9bb8';
  ctx.fillText(
    'Cada cerebro se evalúa a la vez en los 6 mapas. Solo sobreviven los que se adaptan a todo (clic en cualquier cuadro para inspeccionar su telemetría).',
    16,
    panelY + 46
  );

  if (!lastSixStats) {
    ctx.font = '13px monospace';
    ctx.fillStyle = '#fbbf24';
    ctx.fillText(
      'Evaluando la primera generación multi-mapa... al completarse verás cuántos mapas domina el mejor cohete.',
      16,
      panelY + 84
    );
    return;
  }

  // Resumen por mapa de la última generación completada
  const colW = 142;
  for (let m = 0; m < 6; m++) {
    const bx = 16 + m * colW;
    const by = panelY + 66;
    const landed = lastSixStats.perMapLanded[m];

    ctx.fillStyle = '#131b2e';
    ctx.fillRect(bx, by, colW - 8, 44);
    ctx.strokeStyle = landed > 0 ? '#059669' : '#233152';
    ctx.strokeRect(bx, by, colW - 8, 44);

    ctx.font = '11px sans-serif';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(sixLevels[m].name, bx + 8, by + 16);

    ctx.font = 'bold 13px monospace';
    ctx.fillStyle = landed > 0 ? '#34d399' : '#94a3b8';
    ctx.fillText(`${landed} aterrizados`, bx + 8, by + 34);
  }

  ctx.font = 'bold 12px monospace';
  ctx.fillStyle = '#38bdf8';
  const bucketsTxt = lastSixStats.survivalBuckets
    .map((cnt, k) => `${k}/6:${cnt}`)
    .join('  |  ');
  ctx.fillText(
    `Mejor cohete: ${lastSixStats.bestMapsLanded}/6 mapas   ·   Distribución población →  ${bucketsTxt}`,
    16,
    panelY + 136
  );
}

function drawOverlayHUD(leader) {
  ctx.save();
  ctx.font = '13px monospace';

  const missionTag =
    trainMode === 'mixed'
      ? 'Mixto (Mapa Aleatorio / Gen)'
      : currentLevel.name;

  if (mode === 'ai') {
    const flyingCount = aiRockets.filter((r) => r.status === 'flying').length;
    const landedNow = aiRockets.filter((r) => r.status === 'landed').length;
    ctx.fillStyle = 'rgba(11, 16, 27, 0.78)';
    ctx.fillRect(12, 12, 315, 76);
    ctx.fillStyle = '#38bdf8';
    ctx.fillText(`Misión: ${missionTag}`, 22, 32);
    ctx.fillStyle = '#e6edf7';
    ctx.fillText(`Gen: ${population.generation}  |  Vel: ${stepsPerFrame}x`, 22, 53);
    ctx.fillText(`Volando: ${flyingCount}  |  Aterrizados: ${landedNow}`, 22, 74);
  } else if (leader) {
    ctx.fillStyle = 'rgba(11, 16, 27, 0.8)';
    ctx.fillRect(12, 12, 325, 100);
    ctx.fillStyle = '#38bdf8';
    ctx.fillText(`Misión: ${currentLevel.name}`, 22, 32);
    ctx.fillStyle = '#e6edf7';
    ctx.fillText(`Combustible: ${Math.round(leader.fuel * 100)}%`, 22, 52);
    ctx.fillText(
      `Vel X: ${leader.vx.toFixed(1)}  |  Vel Y: ${leader.vy.toFixed(1)}`,
      22,
      72
    );
    const deg = (leader.angle * 180) / Math.PI;
    ctx.fillText(`Ángulo: ${deg.toFixed(1)}°`, 22, 92);

    if (leader.status !== 'flying') {
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = leader.status === 'landed' ? '#34d399' : '#f87171';
      const msg =
        leader.status === 'landed'
          ? `¡ATERRIZAJE PERFECTO! (Combustible: ${Math.round(leader.fuel * 100)}%)`
          : leader.status === 'timeout'
          ? 'TIEMPO AGOTADO — Pulsa R para reiniciar'
          : 'EXPLOSIÓN — Pulsa R para reintentar';
      ctx.fillText(msg, CONFIG.WIDTH / 2, CONFIG.HEIGHT / 2 - 20);
    }
  }
  ctx.restore();
}

function updateTelemetry(leader) {
  if (!leader) return;
  const [dx, dy, vx, vy, sinA, cosA, fuel] = leader.lastInputs;
  inDx.textContent = dx.toFixed(2);
  inDy.textContent = dy.toFixed(2);
  inVx.textContent = vx.toFixed(2);
  inVy.textContent = vy.toFixed(2);
  inSin.textContent = sinA.toFixed(2);
  inCos.textContent = cosA.toFixed(2);
  inFuel.textContent = fuel.toFixed(2);

  outTilt.textContent = leader.tilt.toFixed(2);
  outThrust.textContent = leader.thrust.toFixed(2);

  for (let i = 0; i < CONFIG.SENSOR_COUNT; i++) {
    const val = leader.sensors[i] || 0;
    const bar = sensorBars[i];
    if (!bar) continue;
    bar.style.height = `${Math.round(val * 100)}%`;
    bar.style.backgroundColor =
      val > 0.6 ? '#f87171' : val > 0.25 ? '#fbbf24' : '#34d399';
  }
}

function drawNeuralNetwork(brain) {
  const w = nnCanvas.width;
  const h = nnCanvas.height;
  nnCtx.clearRect(0, 0, w, h);

  if (!brain) {
    nnCtx.fillStyle = '#8b9bb8';
    nnCtx.font = '12px sans-serif';
    nnCtx.textAlign = 'center';
    nnCtx.fillText('Modo manual activo (sin red neuronal)', w / 2, h / 2);
    return;
  }

  const layers = brain.layerSizes;
  const xStep = (w - 76) / Math.max(1, layers.length - 1);
  const positions = [];

  for (let l = 0; l < layers.length; l++) {
    const count = layers[l];
    const x = 38 + l * xStep;
    const yStep = (h - 20) / Math.max(1, count);
    const startY = (h - (count - 1) * yStep) / 2;
    const col = [];
    for (let i = 0; i < count; i++) {
      col.push({ x, y: startY + i * yStep });
    }
    positions.push(col);
  }

  for (let l = 0; l < brain.weights.length; l++) {
    const matrix = brain.weights[l];
    for (let j = 0; j < matrix.length; j++) {
      for (let i = 0; i < matrix[j].length; i++) {
        const weight = matrix[j][i];
        const from = positions[l][i];
        const to = positions[l + 1][j];
        const alpha = Math.min(0.75, Math.abs(weight) * 0.38);
        nnCtx.strokeStyle =
          weight >= 0
            ? `rgba(56, 189, 248, ${alpha})`
            : `rgba(248, 113, 113, ${alpha})`;
        nnCtx.lineWidth = Math.min(1.8, 0.4 + Math.abs(weight) * 0.8);
        nnCtx.beginPath();
        nnCtx.moveTo(from.x, from.y);
        nnCtx.lineTo(to.x, to.y);
        nnCtx.stroke();
      }
    }
  }

  for (let l = 0; l < positions.length; l++) {
    const acts = brain.lastActivations[l] || [];
    const radius = positions[l].length > 12 ? 3.8 : 4.8;
    for (let i = 0; i < positions[l].length; i++) {
      const { x, y } = positions[l][i];
      const act = acts[i] || 0;
      const intensity = Math.min(1, Math.abs(act));
      nnCtx.fillStyle =
        act >= 0
          ? `rgb(${Math.round(30 + intensity * 40)}, ${Math.round(
              100 + intensity * 120
            )}, ${Math.round(140 + intensity * 115)})`
          : `rgb(${Math.round(150 + intensity * 100)}, ${Math.round(
              60 + intensity * 30
            )}, 70)`;
      nnCtx.beginPath();
      nnCtx.arc(x, y, radius, 0, Math.PI * 2);
      nnCtx.fill();
      nnCtx.strokeStyle = '#cbd5e1';
      nnCtx.lineWidth = 0.8;
      nnCtx.stroke();
    }
  }
}

function drawChart() {
  const w = chartCanvas.width;
  const h = chartCanvas.height;
  chartCtx.clearRect(0, 0, w, h);

  const hist = population.history;
  if (hist.length < 2) {
    chartCtx.fillStyle = '#8b9bb8';
    chartCtx.font = '12px sans-serif';
    chartCtx.textAlign = 'center';
    chartCtx.fillText(
      'La gráfica aparecerá tras completar 2 generaciones',
      w / 2,
      h / 2
    );
    return;
  }

  const landThreshold = 550 + population.params.rewards.landingBonus;
  const maxFit = Math.max(600, landThreshold, ...hist.map((p) => p.best));
  const pad = 16;

  const landY = h - pad - (Math.min(landThreshold, maxFit) / maxFit) * (h - pad * 2);
  chartCtx.strokeStyle = 'rgba(52, 211, 153, 0.25)';
  chartCtx.setLineDash([4, 4]);
  chartCtx.beginPath();
  chartCtx.moveTo(pad, landY);
  chartCtx.lineTo(w - pad, landY);
  chartCtx.stroke();
  chartCtx.setLineDash([]);

  const drawLine = (key, color) => {
    chartCtx.strokeStyle = color;
    chartCtx.lineWidth = 2;
    chartCtx.beginPath();
    hist.forEach((point, idx) => {
      const x = pad + (idx / (hist.length - 1)) * (w - pad * 2);
      const y = h - pad - (Math.max(0, point[key]) / maxFit) * (h - pad * 2);
      if (idx === 0) chartCtx.moveTo(x, y);
      else chartCtx.lineTo(x, y);
    });
    chartCtx.stroke();
  };

  drawLine('avg', '#fbbf24');
  drawLine('best', '#38bdf8');

  chartCtx.font = '11px sans-serif';
  chartCtx.textAlign = 'left';
  chartCtx.fillStyle = '#38bdf8';
  chartCtx.fillText('Mejor', 18, 16);
  chartCtx.fillStyle = '#fbbf24';
  chartCtx.fillText('Media', 68, 16);
}

function loop() {
  frameCounter += 1;

  if (!isPaused) {
    if (mode === 'ai') {
      if (trainMode === 'sixmap') {
        const effectiveSteps = Math.min(stepsPerFrame, 30);
        for (let i = 0; i < effectiveSteps; i++) {
          stepSixMapOnce();
        }
      } else {
        for (let i = 0; i < stepsPerFrame; i++) {
          stepAIOnce();
        }
      }
    } else {
      stepManualOnce();
    }
    updateParticles();
  }

  let leader = null;
  if (mode === 'manual') {
    leader = manualRocket;
  } else if (trainMode === 'sixmap') {
    leader = getLeaderForLevel(
      sixRockets[selectedTileIdx],
      sixLevels[selectedTileIdx]
    );
  } else {
    leader = getLeaderForLevel(aiRockets, currentLevel);
  }

  if (!isPaused && leader && leader.status === 'flying') {
    const audioAllowedSpeed = mode === 'manual' || stepsPerFrame <= 5;
    sound.updateThrust(leader.thrust, audioAllowedSpeed);
    if (trainMode !== 'sixmap') spawnExhaustSmoke(leader);
  } else {
    sound.updateThrust(0, false);
  }

  if (mode === 'ai' && trainMode === 'sixmap') {
    drawSixMapGrid();
  } else {
    drawBackground(currentLevel, leader, false);
    if (mode === 'ai') {
      if (!chkBestOnly.checked) {
        for (const rocket of aiRockets) {
          if (rocket !== leader) drawRocket(rocket, false, false);
        }
      }
      if (leader) {
        drawSensors(leader);
        drawRocket(leader, true, true);
      }
    } else if (manualRocket) {
      drawSensors(manualRocket);
      drawRocket(manualRocket, true, true);
    }
    drawParticles();
    drawOverlayHUD(leader);
  }

  updateTelemetry(leader);
  drawNeuralNetwork(mode === 'ai' && leader ? leader.brain : null);
  drawChart();

  requestAnimationFrame(loop);
}

// Arranque inicial
syncLabInputsToPopulation();
initSixLevels(true);
spawnGeneration();
resetManualRocket();
requestAnimationFrame(loop);
