/**
 * sim.js — Simulador base y físicas 2D para aterrizaje de cohetes en misiones variables.
 *
 * Incluye:
 * - Giro infinito 360° sin inercia rotacional ni resistencia del aire.
 * - Terreno real con montañas, valles y plataforma de aterrizaje en cualquier posición (x, y).
 * - Obstáculos estáticos (meteoritos).
 * - 8 sensores Lidar de proximidad alrededor del cohete (15 entradas en total).
 */

const CONFIG = {
  WIDTH: 900,
  HEIGHT: 600,
  GROUND_Y: 560,
  PAD_X: 450,
  PAD_WIDTH: 100,

  DT: 1 / 60,
  GRAVITY: 120,
  MAX_THRUST: 280,
  TURN_SPEED: 2.6,

  FUEL_BURN_RATE: 0.22,
  MAX_STEPS: 650,
  ROCKET_HALF_H: 18,
  ROCKET_RADIUS: 12,

  // Sensores de proximidad (Lidar en 8 direcciones)
  SENSOR_COUNT: 8,
  SENSOR_RANGE: 180,

  // Umbrales para considerar un aterrizaje seguro
  MAX_LAND_VY: 65,
  MAX_LAND_VX: 45,
  MAX_LAND_ANGLE: 0.22, // ~12.6 grados
};

const DEFAULT_REWARDS = {
  landingBonus: 1000,
  fuelBonus: 500,
  speedPenalty: 0.9,
};

const LEVEL_IDS = [
  'llanura',
  'valle',
  'cumbre',
  'asteroides',
  'canon',
  'aleatorio',
];

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function smoothstep(t) {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

/**
 * Envuelve cualquier ángulo al rango (-PI, PI] para permitir giro infinito 360°.
 * @param {number} a
 * @returns {number}
 */
function normalizeAngle(a) {
  let res = (a + Math.PI) % (Math.PI * 2);
  if (res <= 0) res += Math.PI * 2;
  return res - Math.PI;
}

/**
 * Construye un mapa de alturas (Float32Array de 0..WIDTH) interpolando puntos de control
 * y tallando una repisa plana para la plataforma de aterrizaje en (padX, padY).
 */
function buildTerrainHeightmap(controlPoints, padX, padY, padWidth) {
  const w = CONFIG.WIDTH;
  const terrainY = new Float32Array(w + 1);
  const pts = [...controlPoints].sort((a, b) => a.x - b.x);

  for (let x = 0; x <= w; x++) {
    let left = pts[0];
    let right = pts[pts.length - 1];
    for (let i = 0; i < pts.length - 1; i++) {
      if (x >= pts[i].x && x <= pts[i + 1].x) {
        left = pts[i];
        right = pts[i + 1];
        break;
      }
    }
    const span = Math.max(1, right.x - left.x);
    const t = smoothstep((x - left.x) / span);
    terrainY[x] = left.y + (right.y - left.y) * t;
  }

  // Tallar zona plana del pad + rampas suaves a los lados
  const halfFlat = padWidth / 2 + 10;
  const ramp = 36;
  for (let x = 0; x <= w; x++) {
    const dist = Math.abs(x - padX);
    if (dist <= halfFlat) {
      terrainY[x] = padY;
    } else if (dist < halfFlat + ramp) {
      const blend = smoothstep((dist - halfFlat) / ramp);
      terrainY[x] = padY * (1 - blend) + terrainY[x] * blend;
    }
  }

  return terrainY;
}

function makeMeteorite(x, y, r, seed = 0) {
  const craters = [];
  for (let i = 0; i < 3; i++) {
    const a = seed * 1.7 + i * 2.1;
    const d = r * (0.28 + ((i * 37 + Math.round(seed * 10)) % 35) / 100);
    craters.push({
      dx: Math.cos(a) * d,
      dy: Math.sin(a) * d,
      cr: r * (0.14 + (i % 2) * 0.08),
    });
  }
  return { x, y, r, seed, craters };
}

function isMeteoriteSafe(mx, my, mr, padX, padY, terrainY, spawn) {
  // No tocar el punto de spawn
  if (Math.hypot(mx - spawn.x, my - spawn.y) < mr + 95) return false;
  // Dejar un domo libre sobre la plataforma de aterrizaje
  if (Math.hypot(mx - padX, my - (padY - 25)) < mr + 105) return false;
  // Mantener por encima del terreno
  const ix = clamp(Math.round(mx), 0, CONFIG.WIDTH);
  if (my + mr > terrainY[ix] - 35) return false;
  // Mantener dentro de los márgenes laterales
  if (mx - mr < 45 || mx + mr > CONFIG.WIDTH - 45 || my - mr < 45) return false;
  return true;
}

/**
 * Crea un nivel completo con terreno, plataforma y meteoritos estáticos.
 * @param {string} levelId
 */
function createLevel(levelId = 'llanura') {
  let name = '1. Llanura';
  let padX = 450;
  let padY = 545;
  const padWidth = 100;
  let controlPoints = [];
  let meteorites = [];
  let defaultSpawn = { x: 450, y: 90, vx: 35, vy: 0, angle: 0.15 };

  if (levelId === 'llanura') {
    name = '1. Llanura';
    padX = 450;
    padY = 545;
    controlPoints = [
      { x: 0, y: 530 },
      { x: 180, y: 505 },
      { x: 350, y: 545 },
      { x: 560, y: 545 },
      { x: 740, y: 510 },
      { x: 900, y: 530 },
    ];
  } else if (levelId === 'valle') {
    name = '2. Valle';
    padX = 450;
    padY = 548;
    defaultSpawn = { x: 220, y: 90, vx: 40, vy: 0, angle: 0.12 };
    controlPoints = [
      { x: 0, y: 345 },
      { x: 140, y: 385 },
      { x: 265, y: 490 },
      { x: 370, y: 548 },
      { x: 530, y: 548 },
      { x: 645, y: 480 },
      { x: 775, y: 375 },
      { x: 900, y: 340 },
    ];
    meteorites = [
      makeMeteorite(345, 250, 28, 1.1),
      makeMeteorite(575, 290, 32, 2.4),
    ];
  } else if (levelId === 'cumbre') {
    name = '3. Cumbre';
    padX = 670;
    padY = 415;
    defaultSpawn = { x: 230, y: 95, vx: 30, vy: 0, angle: 0.1 };
    controlPoints = [
      { x: 0, y: 545 },
      { x: 210, y: 530 },
      { x: 390, y: 548 },
      { x: 525, y: 455 },
      { x: 615, y: 415 },
      { x: 730, y: 415 },
      { x: 840, y: 445 },
      { x: 900, y: 470 },
    ];
    meteorites = [
      makeMeteorite(420, 240, 30, 0.7),
      makeMeteorite(580, 195, 26, 3.2),
    ];
  } else if (levelId === 'asteroides') {
    name = '4. Meteoritos';
    padX = 270;
    padY = 525;
    defaultSpawn = { x: 650, y: 85, vx: -30, vy: 0, angle: -0.12 };
    controlPoints = [
      { x: 0, y: 480 },
      { x: 140, y: 525 },
      { x: 350, y: 525 },
      { x: 520, y: 470 },
      { x: 700, y: 515 },
      { x: 900, y: 465 },
    ];
    meteorites = [
      makeMeteorite(515, 190, 32, 0.5),
      makeMeteorite(380, 255, 28, 1.8),
      makeMeteorite(625, 295, 30, 2.7),
      makeMeteorite(470, 355, 26, 4.1),
      makeMeteorite(210, 295, 25, 5.0),
    ];
  } else if (levelId === 'canon') {
    name = '5. Cañón';
    padX = 560;
    padY = 545;
    defaultSpawn = { x: 210, y: 85, vx: 35, vy: 0, angle: 0.15 };
    controlPoints = [
      { x: 0, y: 310 },
      { x: 145, y: 395 },
      { x: 280, y: 345 },
      { x: 405, y: 495 },
      { x: 500, y: 545 },
      { x: 635, y: 545 },
      { x: 745, y: 390 },
      { x: 900, y: 325 },
    ];
    meteorites = [
      makeMeteorite(360, 225, 30, 1.4),
      makeMeteorite(545, 275, 28, 2.9),
      makeMeteorite(675, 200, 26, 4.6),
    ];
  } else {
    // 'aleatorio': terreno procedural + pad en cualquier posición + meteoritos seguros
    name = '6. Aleatorio';
    padX = Math.round(150 + Math.random() * 600);
    padY = Math.round(395 + Math.random() * 153);

    const spawnX =
      padX > 450
        ? 160 + Math.random() * 220
        : 520 + Math.random() * 220;
    defaultSpawn = {
      x: Math.round(spawnX),
      y: 85,
      vx: padX > spawnX ? 25 : -25,
      vy: 0,
      angle: padX > spawnX ? 0.12 : -0.12,
    };

    const p1 = Math.random() * Math.PI * 2;
    const p2 = Math.random() * Math.PI * 2;
    const baseHeight = 465 + (Math.random() - 0.5) * 40;
    controlPoints = [];
    for (let x = 0; x <= CONFIG.WIDTH; x += 90) {
      const wave =
        Math.sin(x * 0.0085 + p1) * 70 +
        Math.cos(x * 0.019 + p2) * 38;
      controlPoints.push({
        x,
        y: clamp(baseHeight + wave, 315, 555),
      });
    }
  }

  const terrainY = buildTerrainHeightmap(controlPoints, padX, padY, padWidth);

  if (levelId === 'aleatorio') {
    const targetCount = 2 + Math.floor(Math.random() * 4); // 2..5 meteoritos
    let attempts = 0;
    while (meteorites.length < targetCount && attempts < 90) {
      attempts += 1;
      const r = 22 + Math.random() * 14;
      const mx = 80 + Math.random() * (CONFIG.WIDTH - 160);
      const my = 150 + Math.random() * 260;

      if (!isMeteoriteSafe(mx, my, r, padX, padY, terrainY, defaultSpawn)) {
        continue;
      }
      const overlapsOther = meteorites.some(
        (m) => Math.hypot(m.x - mx, m.y - my) < m.r + r + 45
      );
      if (!overlapsOther) {
        meteorites.push(makeMeteorite(mx, my, r, Math.random() * 6));
      }
    }
  }

  return {
    id: levelId,
    name,
    padX,
    padY,
    padWidth,
    terrainY,
    meteorites,
    defaultSpawn,
    getTerrainY(x) {
      const ix = clamp(Math.round(x), 0, CONFIG.WIDTH);
      return terrainY[ix];
    },
  };
}

/**
 * Genera un punto de aparición seguro encima del terreno y lejos de los meteoritos.
 * @param {ReturnType<typeof createLevel>} level
 * @param {boolean} randomSpawn
 */
function createSpawn(level, randomSpawn = false) {
  if (!randomSpawn) {
    return { ...level.defaultSpawn };
  }

  for (let i = 0; i < 30; i++) {
    const x = 140 + Math.random() * (760 - 140);
    const y = 65 + Math.random() * (115 - 65);
    const clearOfMeteors = level.meteorites.every(
      (m) => Math.hypot(x - m.x, y - m.y) > m.r + 75
    );
    const clearOfTerrain = y + 90 < level.getTerrainY(x);
    if (clearOfMeteors && clearOfTerrain) {
      return {
        x,
        y,
        vx: -55 + Math.random() * 110,
        vy: -10 + Math.random() * 35,
        angle: -0.35 + Math.random() * 0.7,
      };
    }
  }

  return { ...level.defaultSpawn };
}

class Rocket {
  /**
   * @param {{x:number, y:number, vx:number, vy:number, angle:number}} spawn
   * @param {object|null} brain - Instancia de NeuralNetwork (opcional en modo manual)
   */
  constructor(spawn, brain = null) {
    this.x = spawn.x;
    this.y = spawn.y;
    this.vx = spawn.vx;
    this.vy = spawn.vy;
    this.angle = normalizeAngle(spawn.angle);

    this.fuel = 1.0;
    this.tilt = 0;
    this.thrust = 0;

    /** @type {'flying' | 'landed' | 'crashed' | 'timeout'} */
    this.status = 'flying';
    this.steps = 0;
    this.fitness = 0;
    this.minDistToPad = Infinity;
    this.sensors = new Array(CONFIG.SENSOR_COUNT).fill(0);
    this.sensorHits = [];
    this.lastInputs = new Array(7 + CONFIG.SENSOR_COUNT).fill(0);
    this.brain = brain;
  }

  /**
   * Lanza 8 rayos Lidar alrededor del cohete (relativos a su ángulo) para detectar
   * paredes, meteoritos y terreno cercano. Devuelve peligro normalizado [0..1].
   * @param {ReturnType<typeof createLevel>} level
   */
  updateSensors(level) {
    const count = CONFIG.SENSOR_COUNT;
    const maxRange = CONFIG.SENSOR_RANGE;
    const hits = new Array(count);

    for (let k = 0; k < count; k++) {
      const rayAngle = this.angle + (k * Math.PI * 2) / count;
      // Dirección del rayo (0 = arriba en coordenadas del cohete)
      const dx = Math.sin(rayAngle);
      const dy = -Math.cos(rayAngle);

      let minDist = maxRange;

      // 1. Límites de pantalla (paredes y techo)
      if (dx > 0.0001) minDist = Math.min(minDist, (CONFIG.WIDTH - 15 - this.x) / dx);
      else if (dx < -0.0001) minDist = Math.min(minDist, (15 - this.x) / dx);
      if (dy < -0.0001) minDist = Math.min(minDist, (10 - this.y) / dy);
      minDist = Math.max(0, minDist);

      // 2. Intersección analítica rayo-círculo con meteoritos estáticos
      for (let mIdx = 0; mIdx < level.meteorites.length; mIdx++) {
        const m = level.meteorites[mIdx];
        const ox = this.x - m.x;
        const oy = this.y - m.y;
        const b = ox * dx + oy * dy;
        const c = ox * ox + oy * oy - m.r * m.r;
        const disc = b * b - c;
        if (disc >= 0) {
          const t = -b - Math.sqrt(disc);
          if (t >= 0 && t < minDist) {
            minDist = t;
          }
        }
      }

      // 3. Marcha rápida contra el perfil de terreno (pasos de 12px + 1 refinado)
      const stepSize = 12;
      for (let d = stepSize; d <= minDist; d += stepSize) {
        const rx = this.x + dx * d;
        const ry = this.y + dy * d;
        if (ry >= level.getTerrainY(rx)) {
          // Refinar a mitad de paso para mayor precisión visual
          const halfD = d - stepSize * 0.5;
          const hrx = this.x + dx * halfD;
          const hry = this.y + dy * halfD;
          minDist = hry >= level.getTerrainY(hrx) ? Math.max(0, halfD) : d;
          break;
        }
      }

      const norm = clamp(1 - minDist / maxRange, 0, 1);
      this.sensors[k] = norm;
      hits[k] = {
        x: this.x + dx * minDist,
        y: this.y + dy * minDist,
        dist: minDist,
        norm,
      };
    }

    this.sensorHits = hits;
    return this.sensors;
  }

  /**
   * Devuelve las 15 entradas normalizadas que ve la red neuronal:
   * [dx, dy, vx, vy, sin(θ), cos(θ), fuel, s0, s1, s2, s3, s4, s5, s6, s7]
   * @param {ReturnType<typeof createLevel>} level
   */
  getInputs(level) {
    this.updateSensors(level);

    const dx = (level.padX - this.x) / (CONFIG.WIDTH / 2);
    const dy = (level.padY - CONFIG.ROCKET_HALF_H - this.y) / CONFIG.HEIGHT;
    const vx = clamp(this.vx / 300, -2, 2);
    const vy = clamp(this.vy / 300, -2, 2);
    const sinA = Math.sin(this.angle);
    const cosA = Math.cos(this.angle);
    const fuel = this.fuel;

    this.lastInputs = [
      dx,
      dy,
      vx,
      vy,
      sinA,
      cosA,
      fuel,
      ...this.sensors,
    ];
    return this.lastInputs;
  }

  /**
   * Avanza la simulación un paso de tiempo (DT).
   * @param {number} tiltInput - Entre -1 (izquierda) y +1 (derecha)
   * @param {number} thrustInput - Entre 0 (apagado) y 1 (máxima potencia)
   * @param {ReturnType<typeof createLevel>} level
   */
  step(tiltInput, thrustInput, level) {
    if (this.status !== 'flying') return;

    this.steps += 1;
    this.tilt = clamp(tiltInput, -1, 1);

    // Giro directo infinito de 360° sin inercia rotacional ni resistencia
    this.angle = normalizeAngle(
      this.angle + this.tilt * CONFIG.TURN_SPEED * CONFIG.DT
    );

    const effectiveThrust = this.fuel > 0 ? clamp(thrustInput, 0, 1) : 0;
    this.thrust = effectiveThrust;

    this.fuel = Math.max(
      0,
      this.fuel - effectiveThrust * CONFIG.FUEL_BURN_RATE * CONFIG.DT
    );

    const ax = Math.sin(this.angle) * effectiveThrust * CONFIG.MAX_THRUST;
    const ay =
      CONFIG.GRAVITY - Math.cos(this.angle) * effectiveThrust * CONFIG.MAX_THRUST;

    this.vx += ax * CONFIG.DT;
    this.vy += ay * CONFIG.DT;
    this.x += this.vx * CONFIG.DT;
    this.y += this.vy * CONFIG.DT;

    // Registrar mínimo acercamiento al pad durante el vuelo
    const distToPad = Math.hypot(
      this.x - level.padX,
      level.padY - CONFIG.ROCKET_HALF_H - this.y
    );
    if (distToPad < this.minDistToPad) {
      this.minDistToPad = distToPad;
    }

    // Salirse de los límites
    if (this.x < 16 || this.x > CONFIG.WIDTH - 16 || this.y < -80) {
      this.status = 'crashed';
      return;
    }

    // Colisión con meteoritos estáticos
    for (let i = 0; i < level.meteorites.length; i++) {
      const m = level.meteorites[i];
      if (Math.hypot(this.x - m.x, this.y - m.y) <= m.r + CONFIG.ROCKET_RADIUS) {
        this.status = 'crashed';
        return;
      }
    }

    // Colisión con el terreno o plataforma de aterrizaje
    const terrainY = level.getTerrainY(this.x);
    if (this.y + CONFIG.ROCKET_HALF_H >= terrainY) {
      this.y = terrainY - CONFIG.ROCKET_HALF_H;
      const onPad =
        Math.abs(this.x - level.padX) <= level.padWidth / 2 &&
        Math.abs(terrainY - level.padY) <= 4;
      const safeVy = Math.abs(this.vy) <= CONFIG.MAX_LAND_VY;
      const safeVx = Math.abs(this.vx) <= CONFIG.MAX_LAND_VX;
      const safeAngle = Math.abs(this.angle) <= CONFIG.MAX_LAND_ANGLE;

      this.status = onPad && safeVy && safeVx && safeAngle ? 'landed' : 'crashed';
      return;
    }

    if (this.steps >= CONFIG.MAX_STEPS) {
      this.status = 'timeout';
    }
  }
}

/**
 * Calcula el fitness (nota numérica) de un cohete respecto al pad dinámico del nivel.
 * @param {Rocket} rocket
 * @param {ReturnType<typeof createLevel>} level
 * @param {{landingBonus:number, fuelBonus:number, speedPenalty:number}} rewards
 * @returns {number}
 */
function evaluateFitness(rocket, level, rewards = DEFAULT_REWARDS) {
  const targetY = level.padY - CONFIG.ROCKET_HALF_H;
  const distEnd = Math.hypot(rocket.x - level.padX, targetY - rocket.y);
  const speed = Math.hypot(rocket.vx, rocket.vy);
  const padProximity = 1 - Math.min(1, distEnd / 450);

  const distScore = Math.max(0, 350 - distEnd * 0.55);
  const progressScore = Math.max(0, 150 - rocket.minDistToPad * 0.25);
  const speedScore =
    Math.max(0, 200 - speed * rewards.speedPenalty) * padProximity;
  const angleScore =
    Math.max(0, 120 * (1 - Math.abs(rocket.angle) / Math.PI)) * padProximity;

  let score = distScore + progressScore + speedScore + angleScore;

  if (rocket.status === 'timeout') {
    score *= 0.7;
  }

  if (rocket.status === 'landed') {
    const centerPrecision =
      (1 - Math.abs(rocket.x - level.padX) / (level.padWidth / 2)) * 200;
    const softnessBonus = Math.max(0, 150 - speed * 2);
    const fuelBonus = rocket.fuel * rewards.fuelBonus;
    score += rewards.landingBonus + centerPrecision + softnessBonus + fuelBonus;
  }

  rocket.fitness = score;
  return score;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    CONFIG,
    DEFAULT_REWARDS,
    LEVEL_IDS,
    normalizeAngle,
    createLevel,
    createSpawn,
    Rocket,
    evaluateFitness,
  };
}
