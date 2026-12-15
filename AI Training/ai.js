/**
 * ai.js — Red Neuronal feedforward y Algoritmo Genético (Neuroevolución).
 *
 * Arquitectura por defecto: [15, 14, 10, 2]
 * - 15 entradas: [dx, dy, vx, vy, sin(θ), cos(θ), fuel, 8 sensores Lidar]
 * - 2 capas ocultas (tanh)
 * - 2 salidas: tilt (tanh -> -1..1) y thrust (sigmoid -> 0..1)
 */

const simModule =
  typeof require !== 'undefined' && typeof evaluateFitness === 'undefined'
    ? require('./sim.js')
    : null;

const evalFitnessFn =
  typeof evaluateFitness !== 'undefined'
    ? evaluateFitness
    : simModule.evaluateFitness;

const defaultRewardsObj =
  typeof DEFAULT_REWARDS !== 'undefined'
    ? DEFAULT_REWARDS
    : simModule.DEFAULT_REWARDS;

function sigmoid(x) {
  return 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, x))));
}

function randomWeight(range = 0.8) {
  return (Math.random() * 2 - 1) * range;
}

function gaussianNoise() {
  return (Math.random() + Math.random() + Math.random() - 1.5) * 0.8;
}

class NeuralNetwork {
  /**
   * @param {number[]} layerSizes
   */
  constructor(layerSizes = [15, 14, 10, 2]) {
    this.layerSizes = [...layerSizes];
    this.weights = [];
    this.biases = [];
    this.lastActivations = layerSizes.map((size) => new Array(size).fill(0));

    for (let l = 0; l < layerSizes.length - 1; l++) {
      const inSize = layerSizes[l];
      const outSize = layerSizes[l + 1];
      const matrix = [];
      const biasVec = [];

      for (let j = 0; j < outSize; j++) {
        const row = [];
        for (let i = 0; i < inSize; i++) {
          row.push(randomWeight(0.75));
        }
        matrix.push(row);
        biasVec.push(randomWeight(0.35));
      }

      this.weights.push(matrix);
      this.biases.push(biasVec);
    }
  }

  /**
   * Propaga las entradas por la red y devuelve las acciones del cohete.
   * @param {number[]} inputs
   * @returns {{tilt: number, thrust: number}}
   */
  forward(inputs) {
    let current = [...inputs];
    this.lastActivations[0] = current;

    for (let l = 0; l < this.weights.length; l++) {
      const matrix = this.weights[l];
      const biasVec = this.biases[l];
      const isOutputLayer = l === this.weights.length - 1;
      const next = new Array(matrix.length);

      for (let j = 0; j < matrix.length; j++) {
        const row = matrix[j];
        let sum = biasVec[j];
        for (let i = 0; i < row.length; i++) {
          sum += row[i] * current[i];
        }

        if (!isOutputLayer) {
          next[j] = Math.tanh(sum);
        } else if (j === 0) {
          next[j] = Math.tanh(sum);
        } else {
          next[j] = sigmoid(sum);
        }
      }

      current = next;
      this.lastActivations[l + 1] = current;
    }

    return {
      tilt: current[0],
      thrust: current[1],
    };
  }

  clone() {
    const copy = new NeuralNetwork(this.layerSizes);
    copy.weights = this.weights.map((matrix) => matrix.map((row) => [...row]));
    copy.biases = this.biases.map((vec) => [...vec]);
    return copy;
  }

  /**
   * Cruza dos redes neuronales combinando pesos y sesgos aleatoriamente por gen.
   * @param {NeuralNetwork} parentA
   * @param {NeuralNetwork} parentB
   * @returns {NeuralNetwork}
   */
  static crossover(parentA, parentB) {
    const child = new NeuralNetwork(parentA.layerSizes);
    for (let l = 0; l < child.weights.length; l++) {
      for (let j = 0; j < child.weights[l].length; j++) {
        child.biases[l][j] =
          Math.random() < 0.5 ? parentA.biases[l][j] : parentB.biases[l][j];
        for (let i = 0; i < child.weights[l][j].length; i++) {
          child.weights[l][j][i] =
            Math.random() < 0.5
              ? parentA.weights[l][j][i]
              : parentB.weights[l][j][i];
        }
      }
    }
    return child;
  }

  /**
   * Aplica mutaciones aleatorias a pesos y sesgos.
   * @param {number} rate
   * @param {number} strength
   */
  mutate(rate = 0.12, strength = 0.25) {
    if (rate <= 0 || strength <= 0) return;

    for (let l = 0; l < this.weights.length; l++) {
      for (let j = 0; j < this.weights[l].length; j++) {
        if (Math.random() < rate) {
          this.biases[l][j] += gaussianNoise() * strength;
        }
        for (let i = 0; i < this.weights[l][j].length; i++) {
          if (Math.random() < rate) {
            this.weights[l][j][i] += gaussianNoise() * strength;
          }
        }
      }
    }
  }
}

class GeneticPopulation {
  /**
   * @param {number} size
   * @param {number[]} layerSizes
   */
  constructor(size = 80, layerSizes = [15, 14, 10, 2]) {
    this.size = size;
    this.layerSizes = [...layerSizes];
    this.params = {
      mutationRate: 0.12,
      mutationStrength: 0.25,
      elitism: 6,
      rewards: { ...defaultRewardsObj },
    };
    this.reset();
  }

  reset(newLayerSizes = null) {
    if (newLayerSizes) {
      this.layerSizes = [...newLayerSizes];
    }
    this.generation = 1;
    this.brains = [];
    for (let i = 0; i < this.size; i++) {
      this.brains.push(new NeuralNetwork(this.layerSizes));
    }
    this.bestFitness = 0;
    this.bestEverFitness = 0;
    this.history = [];
  }

  selectParent(sortedRockets, k = 4) {
    const poolLimit = Math.max(2, Math.floor(sortedRockets.length * 0.5));
    let best = sortedRockets[Math.floor(Math.random() * poolLimit)];
    for (let i = 1; i < k; i++) {
      const candidate = sortedRockets[Math.floor(Math.random() * poolLimit)];
      if (candidate.fitness > best.fitness) {
        best = candidate;
      }
    }
    return best.brain;
  }

  /**
   * Construye la siguiente generación de cerebros a partir de una lista ordenada
   * de mayor a menor fitness ({ brain, fitness }).
   */
  _reproduceFromSorted(sorted) {
    const targetSize = Math.max(2, this.size);
    const eliteCount = Math.max(0, Math.min(this.params.elitism, targetSize));
    const mutRate = this.params.mutationRate;
    const mutStrength = this.params.mutationStrength;
    const bestEntry = sorted[0];

    const nextBrains = [];

    for (let i = 0; i < eliteCount; i++) {
      const src = sorted[i % sorted.length];
      nextBrains.push(src.brain.clone());
    }

    const explorerCount =
      mutRate > 0 ? Math.min(4, Math.max(0, targetSize - nextBrains.length)) : 0;

    for (let i = 0; i < explorerCount; i++) {
      if (i < 2) {
        const mutant = bestEntry.brain.clone();
        mutant.mutate(Math.min(0.6, mutRate * 2.5), mutStrength * 1.8);
        nextBrains.push(mutant);
      } else {
        nextBrains.push(new NeuralNetwork(this.layerSizes));
      }
    }

    while (nextBrains.length < targetSize) {
      const parentA = this.selectParent(sorted);
      const parentB = this.selectParent(sorted);
      const child = NeuralNetwork.crossover(parentA, parentB);
      if (mutRate > 0) {
        child.mutate(mutRate, mutStrength);
      }
      nextBrains.push(child);
    }

    this.brains = nextBrains;
    this.generation += 1;
  }

  /**
   * Evalúa los cohetes de la generación actual en un mapa y construye la siguiente generación.
   * @param {Rocket[]} rockets
   * @param {object} level
   */
  evolve(rockets, level) {
    let sumFitness = 0;
    let landedCount = 0;
    let bestFuel = 0;

    for (const rocket of rockets) {
      const fit = evalFitnessFn(rocket, level, this.params.rewards);
      sumFitness += fit;
      if (rocket.status === 'landed') {
        landedCount += 1;
        if (rocket.fuel > bestFuel) bestFuel = rocket.fuel;
      }
    }

    const sorted = [...rockets].sort((a, b) => b.fitness - a.fitness);
    const bestRocket = sorted[0];
    this.bestFitness = bestRocket.fitness;
    if (this.bestFitness > this.bestEverFitness) {
      this.bestEverFitness = this.bestFitness;
    }

    const avgFitness = sumFitness / rockets.length;
    this.history.push({
      gen: this.generation,
      best: this.bestFitness,
      avg: avgFitness,
      landed: landedCount,
      bestFuel,
    });

    this._reproduceFromSorted(sorted);

    return {
      bestRocket,
      avgFitness,
      landedCount,
      bestFuel,
    };
  }

  /**
   * Evalúa cada cerebro en los 6 mapas simultáneamente y los ordena por supervivencia generalista:
   * fitness = media + 0.25 * peorMapa + bonusGeneralista (150 por mapa aterrizado + 500 si logra los 6).
   * @param {{brain: NeuralNetwork, rockets: Rocket[]}[]} brainEntries
   * @param {object[]} levels
   */
  evolveMultiMap(brainEntries, levels) {
    const numMaps = levels.length;
    const perMapLanded = new Array(numMaps).fill(0);
    const survivalBuckets = new Array(numMaps + 1).fill(0);
    let sumFitness = 0;

    for (const entry of brainEntries) {
      let fitSum = 0;
      let minFit = Infinity;
      let mapsLanded = 0;
      let fuelSum = 0;

      for (let m = 0; m < numMaps; m++) {
        const rocket = entry.rockets[m];
        const fit = evalFitnessFn(rocket, levels[m], this.params.rewards);
        fitSum += fit;
        if (fit < minFit) minFit = fit;
        if (rocket.status === 'landed') {
          mapsLanded += 1;
          perMapLanded[m] += 1;
          fuelSum += rocket.fuel;
        }
      }

      const avgFit = fitSum / numMaps;
      const generalistBonus =
        mapsLanded * 150 + (mapsLanded === numMaps ? 500 : 0);
      entry.fitness = avgFit + minFit * 0.25 + generalistBonus;
      entry.mapsLanded = mapsLanded;
      entry.avgFuel = mapsLanded > 0 ? fuelSum / mapsLanded : 0;

      survivalBuckets[mapsLanded] += 1;
      sumFitness += entry.fitness;
    }

    const sorted = [...brainEntries].sort((a, b) => b.fitness - a.fitness);
    const bestEntry = sorted[0];
    this.bestFitness = bestEntry.fitness;
    if (this.bestFitness > this.bestEverFitness) {
      this.bestEverFitness = this.bestFitness;
    }

    const avgFitness = sumFitness / brainEntries.length;
    this.history.push({
      gen: this.generation,
      best: this.bestFitness,
      avg: avgFitness,
      landed: bestEntry.mapsLanded,
      bestFuel: bestEntry.avgFuel,
    });

    this._reproduceFromSorted(sorted);

    return {
      bestEntry,
      avgFitness,
      bestMapsLanded: bestEntry.mapsLanded,
      bestFuel: bestEntry.avgFuel,
      perMapLanded,
      survivalBuckets,
    };
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    NeuralNetwork,
    GeneticPopulation,
  };
}
