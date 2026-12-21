import { VEHICLE_CONFIGS } from '../vehicles/VehicleConfigs.js';

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function isInCurrentZone(zone, s, d) {
  const sMin = zone.sStart ?? zone.sMin ?? (zone.s !== undefined ? zone.s - (zone.length ?? zone.radius ?? 8) * 0.5 : -Infinity);
  const sMax = zone.sEnd ?? zone.sMax ?? (zone.s !== undefined ? zone.s + (zone.length ?? zone.radius ?? 8) * 0.5 : Infinity);
  if (s < sMin || s > sMax) return false;

  const dMin = zone.dStart ?? zone.dMin ?? (zone.d !== undefined ? zone.d - (zone.width ?? zone.radius ?? 6) * 0.5 : -Infinity);
  const dMax = zone.dEnd ?? zone.dMax ?? (zone.d !== undefined ? zone.d + (zone.width ?? zone.radius ?? 6) * 0.5 : Infinity);
  return d >= dMin && d <= dMax;
}

/**
 * Finds closest point on segment AB to point P in (s, d) plane.
 */
function closestPointOnSegment(ps, pd, as, ad, bs, bd) {
  const abS = bs - as;
  const abD = bd - ad;
  const lenSq = abS * abS + abD * abD;
  if (lenSq < 1e-6) return { s: as, d: ad };
  const t = clamp(((ps - as) * abS + (pd - ad) * abD) / lenSq, 0, 1);
  return { s: as + abS * t, d: ad + abD * t };
}

export class RiverPhysics {
  constructor(level, spline, vehicleType = 'raft', upgrades = null) {
    this.level = level;
    this.spline = spline;
    this.vehicleType = VEHICLE_CONFIGS[vehicleType] ? vehicleType : 'raft';

    const baseConfig = VEHICLE_CONFIGS[this.vehicleType];
    const hullLvl = clamp(upgrades?.hull || 0, 0, 5);
    const stamLvl = clamp(upgrades?.stamina || 0, 0, 5);
    this.upgrades = { hull: hullLvl, stamina: stamLvl };

    // Clone so shared VEHICLE_CONFIGS are never mutated
    this.config = { ...baseConfig };
    this.config.maxHp = Math.round(baseConfig.maxHp * (1 + hullLvl * 0.12));
    this.config.damageScale = baseConfig.damageScale * (1 - hullLvl * 0.05);
    this.maxStamina = Math.round(100 * (1 + stamLvl * 0.12));
    this.staminaRegenMult = 1 + stamLvl * 0.10;
    this.staminaDrainMult = 1 - stamLvl * 0.04;

    this.reset();
  }

  reset() {
    this.s = 4;
    this.d = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.roll = 0;

    this.vS = 0;
    this.vD = 0;
    this.speed = 0;
    this.lateralSpeed = 0;

    this.airborneHeight = 0;
    this.airborneVel = 0;

    this.maxHp = this.config.maxHp;
    this.hp = this.config.maxHp;
    this.stamina = this.maxStamina;
    this.exhausted = false;
    this.boostBurstTimer = 0;
    this.boostActive = false;
    this.energyGainAmount = 0;
    this.maxStability = 100;
    this.stability = 100;
    this.isTipping = false;

    this.invulnTimer = 0;
    this.holeTrapped = false;
    this.currentLateralPush = 0;

    this.passedGates = new Set();
    this.triggeredLedges = new Set();
    this._passedChutes = new Set();
    this.rockslideProgress = {};
    this.impacts = 0;
    this.elapsedTime = 0;
    this.timeBonus = 0;
    this.effectiveTime = 0;
    this.finalElapsedTime = null;
    this.finalEffectiveTime = null;
    this.finishS = this.level?.lengthMeters || this.spline.finishS || this.spline.sMax;

    this.state = 'ready';
    this.events = [];

    this._prevBoost = false;
    this._paddleSfxCooldown = 0;
    this._rollCooldown = 0;
    this._waveHeave = 0;
    this._wavePitchOffset = 0;

    this._syncWorldState();
  }

  _grantEnergy(amount) {
    if (!(amount > 0)) return;
    this.stamina = Math.min(this.maxStamina, this.stamina + amount);
    if (this.exhausted && this.stamina >= 25) {
      this.exhausted = false;
    }
    this.energyGainAmount += amount;
    this.events.push('energyGain');
  }

  start() {
    if (this.state !== 'ready') return;
    this.state = 'running';
    const sample = this.spline.sampleAtS(this.s);
    this.vS = (sample.baseSpeed || 10) * 0.58;
    this.vD = 0;
    this.speed = this.vS;
    this.invulnTimer = 0.85;
  }

  _syncWorldState() {
    const sample = this.spline.sampleAtS(this.s);
    this.rapidName = sample.rapidName || '';
    this.rapidIntensity = sample.rapidIntensity || 0;

    const effectiveHeight = Math.max(0, this.airborneHeight + (this._waveHeave || 0));
    const worldPos = this.spline.localToWorld(this.s, this.d, effectiveHeight);
    this.x = worldPos.x;
    this.y = worldPos.y;
    this.z = worldPos.z;
    return sample;
  }

  step(dt, rawInput = {}) {
    this.events = [];
    this.energyGainAmount = 0;
    this._waveHeave = 0;
    this._wavePitchOffset = 0;
    const stepDt = clamp(dt || 0, 0, 0.05);
    if ((this.state !== 'running' && this.state !== 'coasting') || stepDt <= 0) {
      return;
    }

    // Progressive Finish Coasting: lock timer, no damage, ease gently down the finish basin
    if (this.state === 'coasting') {
      this.boostActive = false;
      this.boostBurstTimer = 0;
      this.holeTrapped = false;
      this.currentLateralPush = 0;
      this.isTipping = false;

      const sMax = this.spline.sMax || this.finishS;
      const coastStopS = Math.max(this.finishS + 10, sMax - 18);
      const targetVS = this.s >= sMax - 20 ? 0 : 2.2;
      this.vS += (targetVS - this.vS) * Math.min(1, stepDt * 1.8);
      this.vD += (0 - this.vD) * Math.min(1, stepDt * 2.5);

      const nextS = clamp(this.s + this.vS * stepDt, this.finishS, coastStopS);
      if (nextS >= coastStopS - 0.01) {
        this.vS *= Math.exp(-3.0 * stepDt);
      }
      this.s = nextS;

      this.d += (0 - this.d) * Math.min(1, stepDt * 2.0);
      this.yaw += (0 - this.yaw) * Math.min(1, stepDt * 2.6);

      if (this.airborneHeight > 0 || this.airborneVel > 0) {
        this.airborneVel -= 18.5 * stepDt;
        this.airborneHeight = Math.max(0, this.airborneHeight + this.airborneVel * stepDt);
        if (this.airborneHeight === 0) this.airborneVel = 0;
      }

      const sample = this._syncWorldState();
      const tangentY = sample.tangent ? sample.tangent.y : -Math.abs(sample.slope || 0);
      this.pitch += (tangentY * 0.5 - this.pitch) * Math.min(1, stepDt * 5);
      this.roll += (0 - this.roll) * Math.min(1, stepDt * 5);
      this.speed = Math.hypot(this.vS, this.vD);
      this.lateralSpeed = this.vD;
      return;
    }

    const input = {
      forward: Boolean(rawInput.forward),
      backward: Boolean(rawInput.backward),
      left: Boolean(rawInput.left),
      right: Boolean(rawInput.right),
      boost: Boolean(rawInput.boost),
      special: Boolean(rawInput.special),
    };

    const prevS = this.s;
    this.elapsedTime += stepDt;
    this.invulnTimer = Math.max(0, this.invulnTimer - stepDt);
    this._paddleSfxCooldown = Math.max(0, this._paddleSfxCooldown - stepDt);
    this._rollCooldown = Math.max(0, this._rollCooldown - stepDt);
    this.boostBurstTimer = Math.max(0, this.boostBurstTimer - stepDt);

    const sample = this.spline.sampleAtS(this.s);
    const halfRiverW = (sample.width || 20) * 0.5;
    this.rapidName = sample.rapidName || '';
    this.rapidIntensity = sample.rapidIntensity || 0;

    // 1. River flow field (capped for readable whitewater speeds, gentle launch ramp on first 35m)
    const slopeMag = Math.abs(sample.slope || 0);
    const launchScale = clamp((this.s - 4) / 32, 0.72, 1.0);
    const rawFlow = (sample.baseSpeed || 10) + slopeMag * 12 + this.rapidIntensity * 3.0;
    const flowSpeed = Math.min(18.0, rawFlow) * launchScale;

    // 2. Level current zones
    let currentLat = 0;
    let currentBoost = 0;
    const currents = this.level?.currents || [];
    for (let i = 0; i < currents.length; i++) {
      const c = currents[i];
      if (isInCurrentZone(c, this.s, this.d)) {
        currentLat += (c.lateralForce || 0) * this.config.currentFactor;
        currentBoost += c.speedBoost || 0;
      }
    }

    // Kayak Edge/Ferry cut resists unwanted cross-current drift while carving
    const kayakEdging = this.vehicleType === 'kayak' && input.special;
    if (kayakEdging) {
      currentLat *= 0.45;
    }
    this.currentLateralPush = currentLat;

    // 3. Stamina & special/boost activation
    const turnInput = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const boostPressedEdge = input.boost && !this._prevBoost;
    this._prevBoost = input.boost;

    let performingEskimoRoll = false;
    if (
      this.config.hasStability &&
      this.stability < 40 &&
      boostPressedEdge &&
      this._rollCooldown <= 0 &&
      this.stamina >= 10
    ) {
      performingEskimoRoll = true;
      this.stability = Math.min(this.maxStability, this.stability + 55);
      this.stamina = Math.max(0, this.stamina - 18);
      this._rollCooldown = 0.6;
      this.events.push('eskimoRoll', 'splash');
    }

    if (!performingEskimoRoll && !this.exhausted && boostPressedEdge && this.stamina > 2) {
      this.boostBurstTimer = 0.38;
      this.stamina = Math.max(0, this.stamina - 9 * this.staminaDrainMult);
      this.events.push('boost');
    }

    const boostActive =
      !performingEskimoRoll &&
      !this.exhausted &&
      (input.boost || this.boostBurstTimer > 0) &&
      this.stamina > 0.5;
    this.boostActive = boostActive;

    const hydroDive =
      this.vehicleType === 'hydrospeed' &&
      input.special &&
      !this.exhausted &&
      this.stamina > 0.5;

    let drainingEnergy = false;
    if (boostActive) {
      this.stamina = Math.max(0, this.stamina - 30 * this.staminaDrainMult * stepDt);
      drainingEnergy = true;
    } else {
      let drainRate = 0;
      if (hydroDive) drainRate += 16;
      if (kayakEdging) drainRate += 9;
      if (input.forward || input.backward) drainRate += 4.2;

      if (drainRate > 0) {
        this.stamina = Math.max(0, this.stamina - drainRate * this.staminaDrainMult * stepDt);
        drainingEnergy = true;
      } else if (!input.boost && (!input.special || (!hydroDive && !kayakEdging))) {
        const regenRate = turnInput !== 0 ? 15 : 24;
        this.stamina = Math.min(this.maxStamina, this.stamina + regenRate * this.staminaRegenMult * stepDt);
      }
    }

    if ((drainingEnergy || !this.exhausted) && this.stamina <= 0.5) {
      this.stamina = 0;
      this.exhausted = true;
      this.boostBurstTimer = 0;
      this.boostActive = false;
    } else if (this.exhausted && this.stamina >= 25) {
      this.exhausted = false;
    }

    // 4. Vehicle steering & thrust
    const tipPenalty = this.config.hasStability && this.stability < 40 ? 0.65 : 1.0;
    const exhaustScale = this.exhausted ? 0.55 : 1.0;

    if (this.vehicleType === 'hydrospeed') {
      // Direct lateral fin-strafe + gentle yaw follow
      const targetYaw = turnInput * 0.42;
      this.yaw += (targetYaw - this.yaw) * Math.min(1, stepDt * this.config.turnRate * 2.2);
      if (turnInput !== 0) {
        this.vD += turnInput * this.config.strafeForce * stepDt;
      }
    } else {
      const edgeMult = kayakEdging ? 1.32 : 1.0;
      const thrustBonus = input.forward || boostActive ? 1.08 : 1.0;
      this.yaw += turnInput * this.config.turnRate * edgeMult * thrustBonus * tipPenalty * stepDt;
      this.yaw = clamp(this.yaw, -Math.PI * 0.62, Math.PI * 0.62);
    }

    const fx = Math.cos(this.yaw);
    const fz = Math.sin(this.yaw);
    const rx = -fz;
    const rz = fx;

    // Longitudinal thrust along hull
    let thrust = 0;
    if (boostActive) {
      thrust = this.config.boostForce;
    } else if (input.forward) {
      thrust = this.config.paddleForce * tipPenalty * exhaustScale;
    } else if (input.backward) {
      thrust = -this.config.brakeForce * exhaustScale;
    }

    // Emit periodic paddle SFX when actively paddling/strafing
    if ((input.forward || input.backward || turnInput !== 0) && !boostActive && this._paddleSfxCooldown <= 0) {
      this.events.push('paddle');
      this._paddleSfxCooldown = 0.48;
    }

    this.vS += fx * thrust * stepDt;
    this.vD += fz * thrust * stepDt;

    // 5. Bend centrifugal drift: curvature * speed^2 * 0.45 pushes craft toward outside of bends
    const curvature = sample.curvature || 0;
    const centrifugalAcc = clamp(curvature * this.speed * this.speed * 0.45, -14, 14);
    this.vD += centrifugalAcc * stepDt;

    // 6. Obstacle interactions (holes, eddies, boulders/rocks/strainers, ledges, gates)
    this.holeTrapped = false;
    let holePullS = 0;
    let eddyDamping = 0;
    let eddyYawTorque = 0;

    const obstacles = this.level?.obstacles || [];
    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      if (!obs) continue;

      if (obs.type === 'hole') {
        const r = obs.radius || (obs.width ? obs.width * 0.5 : 2.6);
        const ds = this.s - obs.s;
        const dd = this.d - (obs.d || 0);
        if (ds * ds + dd * dd <= r * r) {
          const punchOut =
            boostActive ||
            hydroDive ||
            this.speed > flowSpeed + 4.5;
          const resist = 1 - this.config.holeResist;
          if (!punchOut) {
            this.holeTrapped = true;
            holePullS += (7.5 + this.rapidIntensity * 5.0) * resist;
            this.vS -= holePullS * stepDt;
            this.vD *= 1 - 1.5 * resist * stepDt;
            if (this.config.hasStability) {
              this.stability = Math.max(0, this.stability - 26 * stepDt);
            }
          } else {
            // Even when punching through, minor splash feel
            this.vS -= 1.2 * resist * stepDt;
          }
        }
      } else if (obs.type === 'eddy') {
        const r = obs.radius || 2.8;
        const ds = this.s - obs.s;
        const dd = this.d - (obs.d || 0);
        if (ds * ds + dd * dd <= r * r) {
          eddyDamping = Math.max(eddyDamping, 2.8);
          const spinSign = obs.spin || (obs.d >= 0 ? 1 : -1);
          eddyYawTorque += spinSign * 1.45;
        }
      } else if (obs.type === 'ledge') {
        const spanHalf = obs.width ? obs.width * 0.5 : Infinity;
        const inLat = Math.abs(this.d - (obs.d || 0)) <= spanHalf;
        if (
          inLat &&
          !this.triggeredLedges.has(i) &&
          this.s >= obs.s - 0.8 &&
          this.s <= obs.s + 1.4
        ) {
          this.triggeredLedges.add(i);
          if (this.airborneHeight <= 0.05) {
            this.airborneHeight = 0.04;
            this.airborneVel = 4.2 + this.speed * 0.14;
            this.events.push('splash');
          }
        }
      } else if (obs.type === 'gate') {
        if (
          !this.passedGates.has(i) &&
          prevS <= obs.s + 0.6 &&
          this.s >= obs.s - 0.6 &&
          Math.abs(this.s - obs.s) <= 2.2
        ) {
          const gateHalf = (obs.width ?? 4.6) * 0.5 + this.config.halfWidth * 0.35;
          if (Math.abs(this.d - (obs.d ?? 0)) <= gateHalf) {
            this.passedGates.add(i);
            this.timeBonus += obs.timeBonus ?? 2.5;
            this._grantEnergy(25);
            this.events.push('gate');
          }
        }
      } else if (obs.type === 'whirlpool') {
        const r = obs.radius || 4.0;
        const ds = obs.s - this.s;
        const dd = (obs.d || 0) - this.d;
        const distSq = ds * ds + dd * dd;
        if (distSq < r * r) {
          const dist = Math.sqrt(distSq);
          const strength = obs.strength || 1;
          const spin = obs.spin || 1;
          const pullScale = boostActive || kayakEdging ? 0.32 : 1.0;
          if (dist > 0.05) {
            const pullMag = strength * (9.5 + 6.5 * (1 - dist / r)) * pullScale;
            this.vS += (ds / dist) * pullMag * stepDt;
            this.vD += (dd / dist) * pullMag * stepDt;
          }
          this.yaw = clamp(
            this.yaw + spin * strength * 4.4 * stepDt,
            -Math.PI * 0.62,
            Math.PI * 0.62
          );
          this.vS *= Math.max(0, 1 - 1.35 * strength * stepDt);
          if (dist < r * 0.32) {
            if (this.config.hasStability) {
              this.stability = Math.max(0, this.stability - 32 * stepDt);
            }
            this.hp = Math.max(0, this.hp - 6 * stepDt);
          }
        }
      } else if (obs.type === 'wave_train') {
        const waveLen = obs.length || 18;
        const waveW = obs.width || 12;
        const waveH = obs.waveHeight || 1.1;
        if (
          Math.abs(this.s - obs.s) < waveLen * 0.5 &&
          Math.abs(this.d - (obs.d || 0)) < waveW * 0.5
        ) {
          const phase = (this.s - obs.s) * 1.45 + this.elapsedTime * 3.2;
          this._waveHeave = Math.max(
            this._waveHeave,
            waveH * 0.42 * (0.5 + 0.5 * Math.sin(phase))
          );
          this._wavePitchOffset += waveH * 0.18 * Math.cos(phase);
          if (Math.abs(this.yaw) < 0.35 || hydroDive) {
            this.vS += 2.2 * stepDt;
          } else if (Math.abs(this.yaw) > 0.55 && !hydroDive) {
            this.vS *= Math.max(0, 1 - 1.6 * stepDt);
            if (this.config.hasStability) {
              this.stability = Math.max(0, this.stability - 28 * stepDt);
            }
          }
        }
      } else if (obs.type === 'rockslide') {
        if (this.rockslideProgress[i] === undefined) {
          this.rockslideProgress[i] = 0;
        }
        const triggerDist = obs.triggerDist || 65;
        if (this.s >= obs.s - triggerDist && this.rockslideProgress[i] === 0) {
          this.rockslideProgress[i] = 0.001;
          this.events.push('rockslideWarn');
        }
        if (this.rockslideProgress[i] > 0 && this.rockslideProgress[i] < 1) {
          this.rockslideProgress[i] += stepDt / 1.65;
          if (this.rockslideProgress[i] >= 1.0) {
            this.rockslideProgress[i] = 1.0;
            this.events.push('splash');
          }
        }
      } else if (obs.type === 'undercut_wall') {
        const wallLen = obs.length || 24;
        const sideSign = Math.sign(obs.side || 1);
        if (Math.abs(this.s - obs.s) < wallLen * 0.5) {
          if (
            (sideSign < 0 && this.d < -halfRiverW * 0.35) ||
            (sideSign > 0 && this.d > halfRiverW * 0.35)
          ) {
            this.vD += sideSign * (obs.suction || 6.5) * (kayakEdging ? 0.35 : 1.0) * stepDt;
          }
        }
      }
    }

    // Apply eddy tactical brake & swirl torque
    if (eddyDamping > 0) {
      const damp = Math.max(0, 1 - eddyDamping * stepDt);
      this.vS *= damp;
      this.vD *= damp;
      this.yaw = clamp(this.yaw + eddyYawTorque * stepDt, -Math.PI * 0.62, Math.PI * 0.62);
    }

    // 7. Hydrodynamic drag & keel grip relative to moving water
    const waterVS = Math.max(2, flowSpeed + currentBoost - (hydroDive ? 0 : this.rapidIntensity * 0.6));
    const waterVD = currentLat;

    const relS = this.vS - waterVS;
    const relD = this.vD - waterVD;

    const relForward = relS * fx + relD * fz;
    const relSide = relS * rx + relD * rz;

    const longDragRate = boostActive ? 0.65 : hydroDive ? 1.15 : 1.75;
    const gripRate = this.config.lateralGrip * (kayakEdging ? 1.65 : 1.0);

    const newRelForward = relForward * Math.exp(-longDragRate * stepDt);
    const newRelSide = relSide * Math.exp(-gripRate * stepDt);

    this.vS = waterVS + newRelForward * fx + newRelSide * rx;
    this.vD = waterVD + newRelForward * fz + newRelSide * rz;

    // 8. Integrate position
    this.s += this.vS * stepDt;
    this.d += this.vD * stepDt;

    // 9. Airborne ledge hop physics
    if (this.airborneHeight > 0 || this.airborneVel > 0) {
      this.airborneVel -= 18.5 * stepDt;
      this.airborneHeight += this.airborneVel * stepDt;
      if (this.airborneHeight <= 0) {
        this.airborneHeight = 0;
        this.airborneVel = 0;
        this.events.push('splash');
        if (this.config.hasStability && Math.abs(this.yaw) > 0.42) {
          this.stability = Math.max(0, this.stability - 24);
        }
      }
    }

    // 10. Solid obstacle collisions (boulder, submerged_rock, strainer, rock_arch, rockslide, weir_broken)
    const spineHalf = this.config.halfLength * 0.55;
    let bowS = this.s + fx * spineHalf;
    let bowD = this.d + fz * spineHalf;
    let sternS = this.s - fx * spineHalf;
    let sternD = this.d - fz * spineHalf;
    const boatR = this.config.halfWidth;

    const resolveCircleObstacle = (obsPointS, obsPointD, obsR) => {
      const closest = closestPointOnSegment(obsPointS, obsPointD, sternS, sternD, bowS, bowD);
      const ds = closest.s - obsPointS;
      const dd = closest.d - obsPointD;
      const distSq = ds * ds + dd * dd;
      const minDist = boatR + obsR;

      if (distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq);
        let ns, nd;
        if (dist < 1e-4) {
          ns = -1;
          nd = this.d >= obsPointD ? 0.4 : -0.4;
          const nLen = Math.hypot(ns, nd);
          ns /= nLen;
          nd /= nLen;
        } else {
          ns = ds / dist;
          nd = dd / dist;
        }

        // Clean positional separation so boat never gets stuck inside rock geometry
        const overlap = minDist - dist + 0.04;
        this.s += ns * overlap;
        this.d += nd * overlap;
        bowS = this.s + fx * spineHalf;
        bowD = this.d + fz * spineHalf;
        sternS = this.s - fx * spineHalf;
        sternD = this.d - fz * spineHalf;

        // Velocity response along normal
        const vn = -(this.vS * ns + this.vD * nd);
        if (vn > 0) {
          this.vS += ns * vn * 1.38;
          this.vD += nd * vn * 1.38;
          // Tangential scrape
          this.vS *= 0.84;
          this.vD *= 0.84;

          if (this.invulnTimer <= 0 && vn > 1.25) {
            const totalSpd = Math.max(2, Math.hypot(this.vS, this.vD));
            const angleFactor = 0.45 + 0.55 * clamp(vn / totalSpd, 0, 1);
            const dmg = Math.max(4, vn * angleFactor * 2.6 * this.config.damageScale);
            this.hp = Math.max(0, this.hp - dmg);
            this.impacts += 1;
            this.invulnTimer = 0.45;
            this.events.push('hit', 'splash');

            if (this.config.hasStability) {
              this.stability = Math.max(0, this.stability - dmg * 0.85);
            }
          }
        }
      }
    };

    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      if (!obs) continue;

      if (obs.type === 'rock_arch') {
        const archD = obs.d || 0;
        const gapW = obs.gapWidth || 4.5;
        const pillarR = obs.pillarRadius || 1.2;
        const dLeft = archD - gapW * 0.5 - pillarR;
        const dRight = archD + gapW * 0.5 + pillarR;
        resolveCircleObstacle(obs.s, dLeft, pillarR);
        resolveCircleObstacle(obs.s, dRight, pillarR);

        if (
          !this._passedChutes.has(i) &&
          ((prevS <= obs.s && this.s >= obs.s) || Math.abs(this.s - obs.s) <= 1.2) &&
          Math.abs(this.d - archD) <= gapW * 0.5
        ) {
          this._passedChutes.add(i);
          this.vS += 3.2;
          this._grantEnergy(12);
          this.events.push('chuteBoost');
        }
        continue;
      }

      if (obs.type === 'rockslide') {
        if ((this.rockslideProgress[i] || 0) >= 0.88) {
          resolveCircleObstacle(obs.s, obs.d || 0, obs.radius || 1.5);
        }
        continue;
      }

      if (obs.type === 'weir_broken') {
        if (Math.abs(this.s - obs.s) < 1.35 || (prevS < obs.s && this.s >= obs.s)) {
          const breachD = obs.breachD || 0;
          const breachHalf = (obs.breachWidth || 5) * 0.5;
          if (Math.abs(this.d - breachD) < breachHalf) {
            if (!this._passedChutes.has(i)) {
              this._passedChutes.add(i);
              this.airborneHeight = Math.max(this.airborneHeight, 0.04);
              this.airborneVel = Math.max(this.airborneVel, 4.5);
              this.vS += 2.0;
              this._grantEnergy(15);
              this.events.push('splash');
            }
          } else {
            const impactSpd = Math.max(2, Math.abs(this.vS));
            this.s = obs.s - 1.45;
            this.vS = -Math.max(3, Math.abs(this.vS) * 0.45);
            bowS = this.s + fx * spineHalf;
            bowD = this.d + fz * spineHalf;
            sternS = this.s - fx * spineHalf;
            sternD = this.d - fz * spineHalf;
            if (this.invulnTimer <= 0) {
              const dmg = Math.max(5, impactSpd * 2.6 * this.config.damageScale * 1.3);
              this.hp = Math.max(0, this.hp - dmg);
              this.impacts += 1;
              this.invulnTimer = 0.45;
              if (this.config.hasStability) {
                this.stability = Math.max(0, this.stability - dmg * 0.85);
              }
            }
            this.events.push('hit', 'splash');
          }
        }
        continue;
      }

      if (obs.type !== 'boulder' && obs.type !== 'submerged_rock' && obs.type !== 'strainer') {
        continue;
      }

      // Skip airborne hop over low submerged rocks
      if (obs.type === 'submerged_rock' && this.airborneHeight > 0.35) {
        continue;
      }

      let obsPointD = obs.d || 0;
      let obsR = obs.radius || (obs.type === 'strainer' ? 0.75 : 1.2);

      // Strainer with lateral width or dStart/dEnd is treated as a log segment across d
      if (obs.type === 'strainer' && (obs.width || (obs.dStart !== undefined && obs.dEnd !== undefined))) {
        const dA = obs.dStart ?? (obs.d || 0) - (obs.width || 4) * 0.5;
        const dB = obs.dEnd ?? (obs.d || 0) + (obs.width || 4) * 0.5;
        obsPointD = clamp(this.d, Math.min(dA, dB), Math.max(dA, dB));
        obsR = obs.radius || 0.7;
      }

      resolveCircleObstacle(obs.s, obsPointD, obsR);
    }

    // 11. Bank collisions
    const maxD = Math.max(1, halfRiverW - this.config.halfWidth);
    if (Math.abs(this.d) > maxD) {
      const sign = Math.sign(this.d);
      this.d = sign * maxD;
      let bankDamageMult = 1.0;
      for (let i = 0; i < obstacles.length; i++) {
        const obs = obstacles[i];
        if (
          obs &&
          obs.type === 'undercut_wall' &&
          Math.abs(this.s - obs.s) < (obs.length || 24) * 0.5 &&
          sign === Math.sign(obs.side || 1)
        ) {
          bankDamageMult = 1.45;
          break;
        }
      }
      const bankHitSpeed = this.vD * sign;
      if (bankHitSpeed > 0) {
        this.vD = -bankHitSpeed * 0.45;
        this.vS *= 0.86;
        if (bankHitSpeed > 4.2 && this.invulnTimer <= 0) {
          const dmg = Math.max(3, (bankHitSpeed - 2.8) * 2.1 * this.config.damageScale * bankDamageMult);
          this.hp = Math.max(0, this.hp - dmg);
          this.impacts += 1;
          this.invulnTimer = 0.45;
          this.events.push('hit', 'splash');
          if (this.config.hasStability) {
            this.stability = Math.max(0, this.stability - dmg * 0.6);
          }
        }
      }
    }

    // 12. Kayak stability dynamics
    if (this.config.hasStability) {
      const slipLoad = Math.abs(newRelSide);
      const turbDrain =
        this.rapidIntensity > 0.45
          ? (this.rapidIntensity - 0.4) * 14
          : 0;
      const slipDrain = slipLoad > 4.2 ? (slipLoad - 4.2) * 3.5 : 0;
      const totalDrain = (turbDrain + slipDrain) * (kayakEdging ? 0.65 : 1.0);

      if (totalDrain > 0) {
        this.stability = Math.max(0, this.stability - totalDrain * stepDt);
      } else if (this.stability < this.maxStability && !this.holeTrapped) {
        this.stability = Math.min(this.maxStability, this.stability + 8.5 * stepDt);
      }

      if (this.stability <= 0) {
        // Capsize recovery penalty
        this.hp = Math.max(0, this.hp - 16);
        this.stability = 30;
        this.vS *= 0.55;
        this.impacts += 1;
        this.invulnTimer = 0.5;
        this.events.push('hit', 'splash');
      }

      this.isTipping = this.stability < 40;
    } else {
      this.isTipping = false;
    }

    // 13. Derived kinematics, pitch/roll, and world position
    this.speed = Math.hypot(this.vS, this.vD);
    this.lateralSpeed = this.vD;
    this.effectiveTime = Math.max(0, this.elapsedTime - this.timeBonus);

    const tangentY = sample.tangent ? sample.tangent.y : -Math.abs(sample.slope || 0);
    const targetPitch =
      tangentY * 0.75 +
      (this.airborneHeight > 0 ? this.airborneVel * 0.055 : 0) +
      (boostActive ? 0.05 : 0) +
      (this._wavePitchOffset || 0);
    this.pitch += (targetPitch - this.pitch) * Math.min(1, stepDt * 10);

    const instabilityLean = this.config.hasStability ? ((100 - this.stability) / 100) * 0.45 * (turnInput || 1) : 0;
    const targetRoll = turnInput * (this.vehicleType === 'hydrospeed' ? 0.38 : 0.22) + instabilityLean;
    this.roll += (targetRoll - this.roll) * Math.min(1, stepDt * 9);

    this._syncWorldState();

    // 14. Check terminal states
    if (this.hp <= 0) {
      this.hp = 0;
      this.state = 'wrecked';
      this.events.push('wreck');
    } else if (this.s >= this.finishS) {
      this.finalElapsedTime = this.elapsedTime;
      this.finalEffectiveTime = Math.max(0, this.elapsedTime - this.timeBonus);
      this.effectiveTime = this.finalEffectiveTime;
      this.state = 'coasting';
      this.events.push('finish');
    }
  }

  getState() {
    const lockedElapsed = this.finalElapsedTime !== null ? this.finalElapsedTime : this.elapsedTime;
    const lockedEffective =
      this.finalEffectiveTime !== null
        ? this.finalEffectiveTime
        : Math.max(0, this.elapsedTime - this.timeBonus);

    return {
      s: this.s,
      d: this.d,
      x: this.x,
      y: this.y,
      z: this.z,
      yaw: this.yaw,
      pitch: this.pitch,
      roll: this.roll,
      airborneHeight: this.airborneHeight,
      speed: this.speed,
      lateralSpeed: this.lateralSpeed,
      hp: this.hp,
      maxHp: this.config.maxHp,
      stamina: this.stamina,
      maxStamina: this.maxStamina,
      boostActive: this.boostActive,
      exhausted: this.exhausted,
      energyGainAmount: this.energyGainAmount,
      rockslideProgress: this.rockslideProgress,
      stability: this.stability,
      maxStability: this.maxStability,
      isTipping: this.isTipping,
      invulnTimer: this.invulnTimer,
      holeTrapped: this.holeTrapped,
      currentLateralPush: this.currentLateralPush,
      rapidName: this.rapidName,
      rapidIntensity: this.rapidIntensity,
      passedGates: this.passedGates,
      impacts: this.impacts,
      elapsedTime: lockedElapsed,
      timeBonus: this.timeBonus,
      effectiveTime: lockedEffective,
      state: this.state,
      events: this.events,
    };
  }
}
