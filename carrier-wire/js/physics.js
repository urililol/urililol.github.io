// True velocity-vector 2D naval aerodynamics + manual throttle + moving/pitching carrier physics
// World units: 1 unit ≈ 1 meter. X: 0..1000 left-to-right, Y: 0 = ocean surface, positive UP.

export const WORLD = {
  WIDTH: 1000,
  HEIGHT: 460,
  DECK_BASE_Y: 24,
  CARRIER_BASE_CENTER_X: 808,
  // Relative offsets from carrier center X (so carrier can steam/move horizontally!)
  STERN_REL_X: -110, // base 698
  BOW_REL_X: 108,    // base 916
  ISLAND_REL_X: 18,  // base 826
  ISLAND_W: 44,
  ISLAND_TOP_Y: 76,
  MAST_REL_X: 40,    // base 848
  MAST_TOP_Y: 106,
  // 4 arrestor cables relative to carrier center X (Wire #3 is gold-standard OK 3-WIRE)
  WIRES_REL_X: [-84, -62, -40, -18], // base: 724, 746, 768, 790
  // Reference speeds
  V_REF: 54.0,       // m/s visual -> ~135 KTS
  KTS_PER_MS: 2.5,
  FT_PER_M: 3.28084,
};

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

function wrapAngle(rad) {
  let a = (rad + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

export function getCarrierDeckState(level, time, sortieTime = 0) {
  const period = level.swellPeriod || 7;
  const omega = (Math.PI * 2) / period;
  const heave = (level.swellAmp || 0) * Math.sin(time * omega);
  const heaveVel = (level.swellAmp || 0) * omega * Math.cos(time * omega);
  const pitchRad = ((level.swellPitchDeg || 0) * DEG2RAD) * Math.sin(time * omega + 0.65);
  const pitchVel = ((level.swellPitchDeg || 0) * DEG2RAD) * omega * Math.cos(time * omega + 0.65);

  // Carrier can steam forward/backward or surge in heavy storms!
  let centerX = WORLD.CARRIER_BASE_CENTER_X + (level.carrierStartOffsetX || 0);
  let carrierVx = 0;

  if (level.carrierSpeedX) {
    // Smoothly advances during sortie, clamped inside visible right half
    const drift = level.carrierSpeedX * sortieTime;
    const rawX = centerX + drift;
    const minX = 650;
    const maxX = 875;
    if (rawX > minX && rawX < maxX) {
      centerX = rawX;
      carrierVx = level.carrierSpeedX;
    } else {
      centerX = Math.max(minX, Math.min(maxX, rawX));
      carrierVx = 0;
    }
  }
  if (level.carrierSurgeAmp) {
    const surgeOmega = (Math.PI * 2) / (level.carrierSurgePeriod || 9.5);
    centerX += level.carrierSurgeAmp * Math.sin(time * surgeOmega);
    carrierVx += level.carrierSurgeAmp * surgeOmega * Math.cos(time * surgeOmega);
  }

  const sternX = centerX + WORLD.STERN_REL_X;
  const bowX = centerX + WORLD.BOW_REL_X;
  const islandX = centerX + WORLD.ISLAND_REL_X;
  const mastX = centerX + WORLD.MAST_REL_X;
  const wiresX = WORLD.WIRES_REL_X.map((rx) => centerX + rx);

  function deckYAt(x) {
    return WORLD.DECK_BASE_Y + heave + (x - centerX) * Math.sin(pitchRad);
  }

  function deckVyAt(x) {
    return heaveVel + (x - centerX) * Math.cos(pitchRad) * pitchVel;
  }

  return {
    centerX,
    carrierVx,
    sternX,
    bowX,
    islandX,
    mastX,
    wiresX,
    heave,
    pitchRad,
    deckYAt,
    deckVyAt,
  };
}

// Compute ideal glideslope altitude at horizontal position x aiming for Wire #3
export function getGlideslopeY(x, deck) {
  const wire3X = deck.wiresX[2];
  const deckYAtWire3 = deck.deckYAt(wire3X);
  const dist = Math.max(0, wire3X - x);
  // 10.6 degree visual glideslope (tan(10.6°) ≈ 0.186)
  return deckYAtWire3 + 6.8 + dist * 0.186;
}

// Compute exact entry point & direction for a level (supports left-edge OR top-edge diving entries!)
export function getLevelEntry(level) {
  const edge = level.entryEdge || 'left';
  const entryX = edge === 'top' ? (level.entryX ?? 165) : 34;
  const entryY = edge === 'top' ? 345 : (level.startY ?? 155);
  const pitchRad = (level.startPitchDeg ?? 0) * DEG2RAD;
  const speed = level.startSpeed ?? 54.0;
  // Flight path angle defaults slightly below pitch (natural positive AoA!)
  const gammaRad = (level.startGammaDeg ?? ((level.startPitchDeg ?? 0) - 5.2)) * DEG2RAD;
  const vx = Math.max(24, speed * Math.cos(gammaRad));
  const vy = speed * Math.sin(gammaRad);

  return { edge, entryX, entryY, pitchRad, gammaRad, speed, vx, vy };
}

export function createInitialAircraft(level) {
  const entry = getLevelEntry(level);
  // Position offscreen behind entry point along entry flight path
  const leadTime = 1.65;
  return {
    x: entry.entryX - entry.vx * leadTime,
    y: entry.entryY - entry.vy * leadTime,
    vx: entry.vx,
    vy: entry.vy,
    pitch: entry.pitchRad,
    pitchRate: 0,
    throttle: level.startThrottle ?? 0.52,
    engineSpool: level.startThrottle ?? 0.52,
    afterburner: 0,
    airbrake: 0,
    aoaDeg: (entry.pitchRad - entry.gammaRad) * RAD2DEG,
    airspeedKts: entry.speed * WORLD.KTS_PER_MS,
    fuel: level.startFuel ?? 0.55,
    flamedOut: Boolean(level.deadStick),
    stallFactor: 0,
    gearCompression: 0,
    hookDeployed: true,
    caughtWireIndex: -1,
    caughtWireX: 0,
    caughtWireY: 0,
    arrestProgress: 0,
    touchdownSinkMs: 0,
    alive: true,
    onDeck: false,
    bolter: false,
    enginesActive: level.deadStick
      ? [false, false]
      : level.singleEngine
        ? [false, true]
        : [true, true],
    windDisplayKts: Math.round((level.windX || 0) * WORLD.KTS_PER_MS),
    turbulenceVy: 0,
    entryEdge: entry.edge,
    entryX: entry.entryX,
    entryY: entry.entryY,
  };
}

// Convert aircraft-local point (lx forward, ly up) to world space
export function localToWorld(jet, lx, ly) {
  const c = Math.cos(jet.pitch);
  const s = Math.sin(jet.pitch);
  return {
    x: jet.x + lx * c - ly * s,
    y: jet.y + lx * s + ly * c,
  };
}

// Step during 3-2-1 GET READY countdown: fly steadily toward the exact screen entry point
export function stepCountdown(jet, level, countdownElapsed, countdownTotal) {
  const entry = getLevelEntry(level);
  const remaining = Math.max(0, countdownTotal - countdownElapsed);

  jet.x = entry.entryX - entry.vx * remaining * 0.72;
  jet.y = entry.entryY - entry.vy * remaining * 0.72;
  jet.vx = entry.vx;
  jet.vy = entry.vy;
  jet.pitch = entry.pitchRad;
  jet.pitchRate = 0;
  jet.throttle = level.startThrottle ?? 0.52;
  jet.engineSpool = jet.flamedOut ? 0 : jet.throttle;
  jet.afterburner = jet.flamedOut ? 0 : Math.max(0, (jet.engineSpool - 0.72) / 0.28);
  jet.airspeedKts = entry.speed * WORLD.KTS_PER_MS;
  jet.aoaDeg = (entry.pitchRad - entry.gammaRad) * RAD2DEG;
}

export function stepFlight(jet, level, input, time, sortieTime, dt, callbacks) {
  const deck = getCarrierDeckState(level, time, sortieTime);

  // If currently decelerating on an arrestor wire
  if (jet.caughtWireIndex >= 0) {
    stepArresting(jet, deck, dt, callbacks);
    return;
  }

  // If currently rolling on the stern deck before Wire #1 (hook dragging into Wire #1!)
  if (jet.onDeck && !jet.bolter) {
    stepDeckRollToWire(jet, deck, dt, callbacks);
    return;
  }

  // If currently boltering (missed wires, full afterburner off the bow)
  if (jet.bolter) {
    stepBolter(jet, deck, dt, callbacks);
    return;
  }

  // --- 1. Unlimited 360° Pitch Control (◀ / ▶ or A / D) + Gentle Weathercock ---
  const airVxPre = jet.vx - (level.windX || 0);
  const airVyPre = jet.vy - jet.turbulenceVy;
  const airSpdPre = Math.hypot(airVxPre, airVyPre);
  const gammaPre = airSpdPre > 2 ? Math.atan2(airVyPre, airVxPre) : jet.pitch;
  const trimAoaRad = 4.6 * DEG2RAD;
  const aoaPre = wrapAngle(jet.pitch - gammaPre);
  const aoaErrRad = aoaPre - trimAoaRad;

  const pitchCmd = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  const pitchAccel = 6.8;   // crisp aerobatic loop & approach authority
  const pitchDamping = 4.8; // smooth settle without wobble
  // Weathercock helps stabilize normal flight hands-off, fades smoothly during high-alpha loops
  const normalAlphaBlend = Math.max(0, 1 - Math.abs(aoaPre) / (55 * DEG2RAD));
  const weathercock = (pitchCmd === 0 ? 3.0 : 0.3) * normalAlphaBlend;

  jet.pitchRate += (pitchCmd * pitchAccel - aoaErrRad * weathercock) * dt;
  jet.pitchRate -= jet.pitchRate * pitchDamping * dt;

  // Unlimited continuous 360° rotation!
  jet.pitch += jet.pitchRate * dt;

  // --- 2. Manual Throttle / Power Control (▲ / W = Power UP, ▼ / S = Power DOWN / Airbrake) ---
  const throttleCmd = (input.up ? 1 : 0) - (input.down ? 1 : 0);
  if (throttleCmd !== 0) {
    jet.throttle = Math.max(0, Math.min(1, jet.throttle + throttleCmd * 0.72 * dt));
  }

  // Airbrake engages smoothly when throttle is pulled near idle (<15%)
  const targetBrake = jet.throttle < 0.16 ? (0.16 - jet.throttle) / 0.16 : 0;
  jet.airbrake += (targetBrake - jet.airbrake) * Math.min(1, 7 * dt);

  // --- 3. Fuel & Engine Spool ---
  if (!jet.flamedOut && jet.fuel > 0) {
    const burnMul = 0.35 + jet.engineSpool * 0.95 + jet.afterburner * 0.6;
    jet.fuel = Math.max(0, jet.fuel - (level.fuelBurnRate || 0.011) * burnMul * dt);
    if (jet.fuel <= 0) {
      jet.flamedOut = true;
      jet.enginesActive = [false, false];
    }
  }

  const spoolRate = (level.throttleAuthority || 1.0) * 3.2;
  const targetSpool = jet.flamedOut ? 0 : jet.throttle;
  jet.engineSpool += (targetSpool - jet.engineSpool) * Math.min(1, spoolRate * dt);
  jet.afterburner = jet.flamedOut ? 0 : Math.max(0, (jet.engineSpool - 0.72) / 0.28);

  // --- 4. Atmospheric Wind, Gusts & Windshear ---
  let windX = level.windX || 0;
  let windVy = 0;
  if (level.windGust) {
    const g1 = Math.sin(time * 1.85 + jet.x * 0.011);
    const g2 = Math.cos(time * 3.05 + 1.3);
    windVy += level.windGust * (0.65 * g1 + 0.35 * g2);
    windX += level.windGust * 0.4 * Math.sin(time * 1.35);
  }
  if (level.windShear) {
    const shears = [level.windShear];
    if (level.windShear.second) shears.push(level.windShear.second);
    for (const sh of shears) {
      if (jet.x >= sh.xStart && jet.x <= sh.xEnd) {
        const mid = (sh.xStart + sh.xEnd) * 0.5;
        const half = (sh.xEnd - sh.xStart) * 0.5;
        const env = Math.max(0, 1 - Math.abs(jet.x - mid) / half);
        const smooth = env * env * (3 - 2 * env);
        windVy += sh.vyForce * smooth;
        windX += (sh.vxForce || 0) * smooth;
      }
    }
  }
  jet.turbulenceVy = windVy;
  jet.windDisplayKts = Math.round(windX * WORLD.KTS_PER_MS);

  // --- 5. Heavy, Weighty Velocity-Vector Aerodynamics (Real 20-ton Naval Fighter Feel) ---
  const airVx = jet.vx - windX;
  const airVy = jet.vy - windVy;
  const airspeed = Math.hypot(airVx, airVy);
  jet.airspeedKts = airspeed * WORLD.KTS_PER_MS;

  const gamma = airspeed > 2 ? Math.atan2(airVy, airVx) : jet.pitch;
  const aoaRad = wrapAngle(jet.pitch - gamma);
  const aoaDeg = aoaRad * RAD2DEG;
  jet.aoaDeg = aoaDeg;

  const G = 26.0;         // Heavy, unmistakable gravity (no 0g float!)
  const trimAoaDeg = 4.6; // Equilibrium 1G AoA at V_REF (~135 KTS)

  // Full 360° Aerodynamic Lift Polar (smooth through loops, inverted flight, and stalls!)
  let cl;
  const speedStall = Math.max(0, (41 - airspeed) / 14); // real stall below ~102 KTS
  if (aoaDeg >= -18.0 && aoaDeg <= 19.0) {
    cl = (aoaDeg + 1.4) / (trimAoaDeg + 1.4);
    cl = Math.max(-2.2, Math.min(2.6, cl));
    jet.stallFactor = Math.min(1, Math.max(speedStall, Math.max(0, (Math.abs(aoaDeg) - 14.5) / 4.5) * 0.5));
  } else {
    // Continuous 360° post-stall / inverted aerodynamic polar
    cl = 1.65 * Math.sin(2 * aoaRad);
    jet.stallFactor = Math.min(1, 0.55 + Math.min(0.45, (Math.abs(aoaDeg) - 19) * 0.02) + speedStall);
  }

  // Dynamic pressure ratio (V / V_REF)^2 — strong speed-to-lift coupling!
  const qRatio = Math.pow(Math.max(16, airspeed) / WORLD.V_REF, 2);
  const liftMag = G * cl * qRatio;

  // Lift acts strictly PERPENDICULAR to the air-relative flight path
  const liftAx = -liftMag * Math.sin(gamma);
  const liftAy = liftMag * Math.cos(gamma);

  // Aerodynamic Drag scaled for G = 26 (clamped alpha so 90° loops stay physically smooth)
  const effAoa = Math.min(38, Math.abs(aoaDeg));
  const baseDrag = 8.8 * qRatio;
  const inducedDrag = 0.024 * effAoa * effAoa * qRatio;
  const brakeDrag = jet.airbrake * 7.8 * qRatio;
  const totalDrag = baseDrag + inducedDrag + brakeDrag;
  const dragAx = -totalDrag * Math.cos(gamma);
  const dragAy = -totalDrag * Math.sin(gamma);

  // Engine Thrust along aircraft nose axis (100% AB = 15.2 -> strong climb & loop authority)
  const maxThrust = 15.2 * (level.throttleAuthority || 1.0);
  const thrustMag = jet.flamedOut ? 0 : jet.engineSpool * maxThrust;
  const thrustAx = thrustMag * Math.cos(jet.pitch);
  const thrustAy = thrustMag * Math.sin(jet.pitch);

  // Vertical gust bump
  const gustAy = windVy * 0.65;

  const ax = thrustAx + liftAx + dragAx;
  const ay = thrustAy + liftAy + dragAy - G + gustAy;

  jet.vx += ax * dt;
  jet.vy += ay * dt;

  // Allow negative vx & higher vertical speed for full 360° aerobatic loops!
  jet.vx = Math.max(-92, Math.min(96, jet.vx));
  jet.vy = Math.max(-56, Math.min(56, jet.vy));

  jet.x += jet.vx * dt;
  jet.y += jet.vy * dt;

  // Soft ceiling
  if (jet.y > WORLD.HEIGHT - 20) {
    jet.y = WORLD.HEIGHT - 20;
    jet.vy = Math.min(0, jet.vy);
  }

  // --- 6. Collision, Tailhook Engagement & Touchdown Detection ---
  const mainGear = localToWorld(jet, -2, -7.2);
  const noseGear = localToWorld(jet, 12.5, -6.8);
  const hookTip = localToWorld(jet, -16.5, -10.5);

  const overDeckX = mainGear.x >= deck.sternX && mainGear.x <= deck.bowX - 2;
  const pitchDeg = wrapAngle(jet.pitch) * RAD2DEG;
  const isInverted = Math.abs(pitchDeg) > 65;

  // A) Stern Ramp Strike ("RAMP STRIKE") — only if fuselage/wheels genuinely hit the vertical stern wall BELOW deck
  if (noseGear.x >= deck.sternX - 2 && mainGear.x <= deck.sternX + 10) {
    const sternDeckY = deck.deckYAt(deck.sternX);
    if (mainGear.y < sternDeckY - 3.6 && mainGear.y > 0) {
      jet.alive = false;
      callbacks.onCrash(
        'RAMP STRIKE — APPROACH TOO LOW',
        'ADD POWER (▲) OR PULL NOSE UP (◀) TO CLEAR THE STERN',
        { x: deck.sternX, y: Math.max(8, mainGear.y), splash: false }
      );
      return;
    }
  }

  // B) Ocean Water Impact (check fuselage center too when inverted!)
  if (mainGear.y <= 1.2 || noseGear.y <= 1.2 || jet.y <= 4.0) {
    if (!overDeckX) {
      jet.alive = false;
      callbacks.onCrash(
        'SPLASHED — WATER IMPACT',
        'ADD POWER (▲) AND PULL NOSE UP (◀) EARLIER',
        { x: jet.x, y: 2, splash: true }
      );
      return;
    }
  }

  // C) Direct In-Flight Tailhook Catch! (Only when upright — not inverted!)
  const firstWireMin = deck.wiresX[0] - 18;
  const lastWireMax = deck.wiresX[deck.wiresX.length - 1] + 18;
  if (!isInverted && hookTip.x >= firstWireMin && hookTip.x <= lastWireMax) {
    const hookDeckY = deck.deckYAt(hookTip.x);
    if (hookTip.y <= hookDeckY + 2.6) {
      const localDeckVy = deck.deckVyAt(hookTip.x);
      const relSinkRate = localDeckVy - jet.vy;
      const relGroundKts = (jet.vx - deck.carrierVx) * WORLD.KTS_PER_MS;

      if (pitchDeg < -5.0) {
        jet.alive = false;
        callbacks.onCrash(
          'NOSE IMPACT — LANDING GEAR COLLAPSED',
          'FLARE NOSE LEVEL OR SLIGHTLY UP (+2° TO +12°) ON DECK',
          { x: noseGear.x, y: hookDeckY, splash: false }
        );
        return;
      }
      if (relSinkRate > 23.5) {
        jet.alive = false;
        callbacks.onCrash(
          `HARD IMPACT — SINK RATE ${Math.round(relSinkRate * WORLD.FT_PER_M * 60)} FPM`,
          'ADD POWER OR FLARE BEFORE TOUCHDOWN TO SOFTEN IMPACT',
          { x: mainGear.x, y: hookDeckY, splash: false }
        );
        return;
      }
      if (relGroundKts > 195) {
        jet.alive = false;
        callbacks.onCrash(
          `HOOK SKIP — TOO FAST (${Math.round(relGroundKts)} KTS)`,
          'REDUCE THRUST (▼) TO APPROACH NEAR 125–150 KTS',
          { x: hookTip.x, y: hookDeckY, splash: false }
        );
        return;
      }

      // Engage closest arrestor wire immediately!
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < deck.wiresX.length; i++) {
        const d = Math.abs(hookTip.x - deck.wiresX[i]);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      jet.onDeck = true;
      jet.gearCompression = Math.min(1, Math.max(0.35, relSinkRate / 18));
      jet.caughtWireIndex = bestIdx;
      jet.caughtWireX = deck.wiresX[bestIdx];
      jet.caughtWireY = deck.deckYAt(jet.caughtWireX);
      jet.arrestProgress = 0;
      jet.throttle = 0.05;
      jet.engineSpool = 0.08;
      jet.afterburner = 0;
      callbacks.onWireCatch(bestIdx, { x: jet.caughtWireX, y: jet.caughtWireY });
      return;
    }
  }

  // D) Flight Deck Wheel Touchdown!
  if (overDeckX) {
    const localDeckY = deck.deckYAt(mainGear.x);
    const localDeckVy = deck.deckVyAt(mainGear.x);
    const relSinkRate = localDeckVy - jet.vy;

    if (mainGear.y <= localDeckY + 1.0 || noseGear.y <= deck.deckYAt(noseGear.x) + 0.6 || (isInverted && jet.y <= localDeckY + 6.0)) {
      jet.touchdownSinkMs = relSinkRate;

      // Check 0: Inverted impact (upside down!)
      if (isInverted) {
        jet.alive = false;
        callbacks.onCrash(
          'INVERTED IMPACT — AIRCRAFT UPSIDE DOWN',
          'COMPLETE YOUR LOOP UPRIGHT BEFORE TOUCHDOWN',
          { x: jet.x, y: localDeckY, splash: false }
        );
        return;
      }

      // Check 1: Nose-first slam
      if (pitchDeg < -4.2) {
        jet.alive = false;
        callbacks.onCrash(
          'NOSE IMPACT — LANDING GEAR COLLAPSED',
          'FLARE NOSE LEVEL OR SLIGHTLY UP (+2° TO +12°) ON DECK',
          { x: noseGear.x, y: localDeckY, splash: false }
        );
        return;
      }

      // Check 2: Severe tailstrike
      if (pitchDeg > 22.0) {
        jet.alive = false;
        callbacks.onCrash(
          'TAILSTRIKE — EXCESSIVE PITCH ANGLE',
          'AVOID OVER-FLARING BEFORE TOUCHDOWN',
          { x: hookTip.x, y: localDeckY, splash: false }
        );
        return;
      }

      // Check 3: Excessive sink rate (hard slam)
      if (relSinkRate > 22.5) {
        jet.alive = false;
        callbacks.onCrash(
          `HARD IMPACT — SINK RATE ${Math.round(relSinkRate * WORLD.FT_PER_M * 60)} FPM`,
          'ADD POWER OR FLARE BEFORE TOUCHDOWN TO SOFTEN IMPACT',
          { x: mainGear.x, y: localDeckY, splash: false }
        );
        return;
      }

      // Check 4: Excessive overspeed touchdown (> 195 KTS snaps cable!)
      const relGroundKts = (jet.vx - deck.carrierVx) * WORLD.KTS_PER_MS;
      if (relGroundKts > 195) {
        jet.alive = false;
        callbacks.onCrash(
          `HOOK SKIP — TOO FAST (${Math.round(relGroundKts)} KTS)`,
          'REDUCE THRUST (▼) TO APPROACH NEAR 125–150 KTS',
          { x: hookTip.x, y: localDeckY, splash: false }
        );
        return;
      }

      // Safe touchdown! Snap wheels cleanly onto deck
      jet.onDeck = true;
      jet.gearCompression = Math.min(1, Math.max(0.28, relSinkRate / 18));
      jet.y = localDeckY + 7.0;
      jet.vy = localDeckVy;

      const hookX = hookTip.x;
      if (hookX >= firstWireMin && hookX <= lastWireMax) {
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < deck.wiresX.length; i++) {
          const d = Math.abs(hookX - deck.wiresX[i]);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = i;
          }
        }
        jet.caughtWireIndex = bestIdx;
        jet.caughtWireX = deck.wiresX[bestIdx];
        jet.caughtWireY = deck.deckYAt(jet.caughtWireX);
        jet.arrestProgress = 0;
        jet.throttle = 0.05;
        jet.engineSpool = 0.08;
        jet.afterburner = 0;
        callbacks.onWireCatch(bestIdx, { x: jet.caughtWireX, y: jet.caughtWireY });
        return;
      } else if (hookX < firstWireMin) {
        // Touched down early right past the stern — roll forward with tailhook dragging into Wire #1!
        jet.onDeck = true;
        callbacks.onBolter({ x: mainGear.x, y: localDeckY });
        return;
      } else {
        // Touchdown past Wire #4 -> BOLTER!
        jet.bolter = true;
        jet.throttle = 1.0;
        jet.engineSpool = 1.0;
        jet.afterburner = 1.0;
        callbacks.onBolter({ x: mainGear.x, y: localDeckY });
        return;
      }
    }
  }

  // E) Flew completely past the carrier bow or departed far left
  if (jet.x > deck.bowX + 65) {
    jet.alive = false;
    callbacks.onCrash(
      'WAVE-OFF — OVERSHOT CARRIER DECK',
      'CUT THRUST (▼) EARLIER TO SETTLE ONTO THE WIRES',
      null
    );
  } else if (jet.x < -220) {
    jet.alive = false;
    callbacks.onCrash(
      'WAVE-OFF — DEPARTED APPROACH AREA',
      'TURN BACK TOWARD THE CARRIER ON THE RIGHT',
      null
    );
  }
}

function stepDeckRollToWire(jet, deck, dt, callbacks) {
  // Rolling cleanly on main gear from stern deck into Wire #1
  jet.x += jet.vx * dt;
  const deckY = deck.deckYAt(jet.x);
  jet.y = deckY + 6.9;
  jet.vy = deck.deckVyAt(jet.x);
  jet.pitch += wrapAngle(deck.pitchRad + 0.03 - jet.pitch) * Math.min(1, 7 * dt);
  jet.airspeedKts = Math.max(0, (jet.vx - deck.carrierVx) * WORLD.KTS_PER_MS);

  const hook = localToWorld(jet, -16.5, -10.5);
  if (hook.x >= deck.wiresX[0] - 4) {
    jet.caughtWireIndex = 0;
    jet.caughtWireX = deck.wiresX[0];
    jet.caughtWireY = deck.deckYAt(jet.caughtWireX);
    jet.arrestProgress = 0;
    jet.throttle = 0.05;
    jet.engineSpool = 0.08;
    jet.afterburner = 0;
    callbacks.onWireCatch(0, { x: jet.caughtWireX, y: jet.caughtWireY });
  }
}

function stepArresting(jet, deck, dt, callbacks) {
  // Elastic cable deceleration relative to the moving carrier deck!
  const wireX = deck.wiresX[jet.caughtWireIndex];
  jet.caughtWireX = wireX;
  jet.caughtWireY = deck.deckYAt(wireX);

  const relVx = jet.vx - deck.carrierVx;
  const decel = 38.0 + Math.abs(relVx) * 0.45;
  const nextRelVx = Math.max(0, relVx - decel * dt);
  jet.vx = deck.carrierVx + nextRelVx;
  jet.x += jet.vx * dt;

  // Never roll past bow on a valid wire catch
  const maxStopX = deck.bowX - 22;
  if (jet.x > maxStopX) {
    jet.x = maxStopX;
    jet.vx = deck.carrierVx;
  }

  // Smoothly settle nose gear down to match deck pitch (shortest wrapped angle after loops!)
  jet.pitch += wrapAngle(deck.pitchRad - jet.pitch) * Math.min(1, 5.5 * dt);
  jet.gearCompression = Math.max(0.15, jet.gearCompression - dt * 0.65);

  // Smoothly pull aircraft down onto main gear on deck (handles in-flight tailhook engagements cleanly!)
  const deckY = deck.deckYAt(jet.x);
  const targetY = deckY + 6.8 - jet.gearCompression * 0.9;
  jet.y += (targetY - jet.y) * Math.min(1, 14 * dt);
  jet.vy = deck.deckVyAt(jet.x);
  jet.airspeedKts = Math.max(0, nextRelVx * WORLD.KTS_PER_MS);
  jet.aoaDeg = wrapAngle(jet.pitch - deck.pitchRad) * RAD2DEG;
  jet.throttle = 0;
  jet.engineSpool = Math.max(0, jet.engineSpool - dt * 0.5);
  jet.afterburner = 0;
  jet.arrestProgress = Math.min(1, jet.arrestProgress + dt * 0.6);

  if (nextRelVx <= 0.4) {
    jet.vx = deck.carrierVx;
    jet.airspeedKts = 0;
    jet.enginesActive = [false, false];
    callbacks.onVictory(jet.caughtWireIndex);
  }
}

function stepBolter(jet, deck, dt, callbacks) {
  jet.throttle = 1.0;
  jet.engineSpool = 1.0;
  jet.afterburner = 1.0;
  jet.vx = Math.min(72, jet.vx + 14 * dt);
  jet.x += jet.vx * dt;

  if (jet.x <= deck.bowX) {
    const deckY = deck.deckYAt(jet.x);
    jet.y = deckY + 6.9;
    jet.pitch += wrapAngle(deck.pitchRad + 0.05 - jet.pitch) * Math.min(1, 6 * dt);
  } else {
    jet.pitch += wrapAngle(0.16 - jet.pitch) * Math.min(1, 3 * dt);
    jet.vy += 5.0 * dt;
    jet.y += jet.vy * dt;
  }
  jet.airspeedKts = jet.vx * WORLD.KTS_PER_MS;

  if (jet.x > deck.bowX + 52) {
    jet.alive = false;
    callbacks.onCrash(
      'BOLTER — MISSED ARRESTOR WIRES',
      'CUT POWER (▼) EARLIER TO CATCH WIRES 1–4',
      null
    );
  }
}
