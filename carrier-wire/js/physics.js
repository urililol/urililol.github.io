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
  // 4 arrestor cables relative to carrier center X (tighter, realistic carrier wire span; Wire #3 is OK 3-WIRE)
  WIRES_REL_X: [-76, -61, -46, -31], // base: 732, 747, 762, 777
  // Strict carrier trap envelope (Mechazilla-style precision!)
  WIRE_HIT_HALF_X: 4.0,
  MAX_SAFE_SINK_MS: 11.2,      // ~2,200 FPM clean trap; above this -> hard bounce / hook skip!
  MAX_SURVIVE_SINK_MS: 14.5,   // ~2,850 FPM -> landing gear collapse!
  MAX_SAFE_GROUND_KTS: 148,    // >148 KTS -> overspeed hook skip!
  MAX_SURVIVE_GROUND_KTS: 162, // >162 KTS -> cable snap / crash!
  MIN_SAFE_AIRSPEED_KTS: 92,   // <92 KTS -> stall impact!
  MIN_DECK_PITCH_DEG: -1.0,    // nose-down relative to deck -> nose gear collapse!
  MAX_DECK_PITCH_DEG: 14.5,    // excessive flare relative to deck -> tailstrike!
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
    sinkRateFpm: Math.round(-entry.vy * WORLD.FT_PER_M * 60),
    relPitchDeg: entry.pitchRad * RAD2DEG,
    hookBounceTimer: 0,
    deckSkipCount: 0,
    dynamicThrottleAuthority: level.throttleAuthority ?? 1.0,
    midFlightFailDone: false,
    warningText: '',
    warningColor: '#ff7c7c',
    warningTimer: 0,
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
    turbulenceIntensity: 0,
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
  jet.sinkRateFpm = Math.round(-entry.vy * WORLD.FT_PER_M * 60);
}

// Create runtime hazard state for missiles, AAA flak bursts, and patrol helicopter
export function createLevelHazards(level) {
  const missiles = (level.missiles || []).map((m, idx) => ({
    id: idx,
    kind: m.kind || 'cruise', // 'cruise' (horizontal from right) | 'sam' (angled launch from sea/ship)
    warnTime: m.warnTime ?? 1.0,
    launchTime: m.launchTime ?? 2.1,
    startX: m.startX ?? 1035,
    startY: m.startY ?? 130,
    vx: m.vx ?? -128,
    vy: m.vy ?? 0,
    x: m.startX ?? 1035,
    y: m.startY ?? 130,
    state: 'PENDING', // PENDING | WARNING | ACTIVE | DONE
    trail: [],
  }));

  const flakZones = (level.flakZones || []).map((f, idx) => ({
    id: idx,
    x: f.x,
    y: f.y,
    radius: f.radius ?? 26,
    period: f.period ?? 4.6,
    phase: f.phase ?? 0,
    warnDur: f.warnDur ?? 1.15,
    activeDur: f.activeDur ?? 1.05,
    state: 'SAFE', // WARN | ACTIVE | SMOKE | SAFE
    stateProgress: 0,
    lastCycle: -1,
  }));

  const chopper = level.patrolChopper
    ? {
        cx: level.patrolChopper.cx,
        cy: level.patrolChopper.cy,
        ampX: level.patrolChopper.ampX ?? 0,
        ampY: level.patrolChopper.ampY ?? 28,
        speed: level.patrolChopper.speed ?? 1.15,
        phase: level.patrolChopper.phase ?? 0,
        x: level.patrolChopper.cx,
        y: level.patrolChopper.cy,
        vx: 0,
        facing: -1,
      }
    : null;

  return { missiles, flakZones, chopper };
}

// Keep ambient patrol helicopter hovering smoothly during TITLE / COUNTDOWN / VICTORY
export function stepHazardsIdle(hazards, time) {
  if (!hazards || !hazards.chopper) return;
  const c = hazards.chopper;
  const prevX = c.x;
  const angle = time * c.speed + c.phase;
  c.x = c.cx + Math.cos(angle) * c.ampX;
  c.y = c.cy + Math.sin(angle * (c.ampX > 0 ? 1.35 : 1.0)) * c.ampY;
  if (Math.abs(c.x - prevX) > 0.01) c.facing = c.x >= prevX ? 1 : -1;
}

// Check whether the tailhook crossed or landed directly on an operational arrestor wire between frames
function findCrossedWire(prevHookX, currHookX, wiresX, halfWindow, brokenWires = null) {
  const minX = Math.min(prevHookX, currHookX) - halfWindow;
  const maxX = Math.max(prevHookX, currHookX) + halfWindow;
  let bestIdx = -1;
  let bestDist = Infinity;
  let hitBroken = false;
  for (let i = 0; i < wiresX.length; i++) {
    const wx = wiresX[i];
    if (wx >= minX && wx <= maxX) {
      if (brokenWires && brokenWires.includes(i)) {
        hitBroken = true;
        continue;
      }
      const d = Math.abs(currHookX - wx);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
  }
  return { wireIdx: bestIdx, hitBroken };
}

// Validate touchdown attitude, sink rate, and airspeed against strict carrier trap envelope.
// Returns 'CRASH' | 'BOUNCE_HARD' | 'BOUNCE_FAST' | 'OK'
function evaluateDeckContact(jet, relPitchDeg, relSinkRate, relGroundKts, contactPos, callbacks) {
  if (Math.abs(relPitchDeg) > 65) {
    jet.alive = false;
    callbacks.onCrash(
      'INVERTED IMPACT — AIRCRAFT UPSIDE DOWN',
      'COMPLETE YOUR LOOP UPRIGHT BEFORE TOUCHDOWN',
      { x: contactPos.x, y: contactPos.y, splash: false }
    );
    return 'CRASH';
  }

  if (relPitchDeg < WORLD.MIN_DECK_PITCH_DEG) {
    jet.alive = false;
    callbacks.onCrash(
      `NOSE IMPACT — LANDING GEAR COLLAPSED (${relPitchDeg.toFixed(1)}°)`,
      'FLARE NOSE UP (+2° TO +12° RELATIVE TO DECK) BEFORE TOUCHDOWN',
      { x: contactPos.x, y: contactPos.y, splash: false }
    );
    return 'CRASH';
  }

  if (relPitchDeg > WORLD.MAX_DECK_PITCH_DEG) {
    jet.alive = false;
    callbacks.onCrash(
      `TAILSTRIKE — EXCESSIVE PITCH ANGLE (+${relPitchDeg.toFixed(1)}°)`,
      'KEEP NOSE BETWEEN +1° AND +13° RELATIVE TO THE DECK',
      { x: contactPos.x, y: contactPos.y, splash: false }
    );
    return 'CRASH';
  }

  if (jet.airspeedKts < WORLD.MIN_SAFE_AIRSPEED_KTS || relGroundKts < 68) {
    jet.alive = false;
    callbacks.onCrash(
      `STALL IMPACT — TOO SLOW (${Math.round(jet.airspeedKts)} KTS)`,
      'ADD POWER (▲) EARLY TO STAY ABOVE 105 KTS ON FINAL',
      { x: contactPos.x, y: contactPos.y, splash: false }
    );
    return 'CRASH';
  }

  if (relSinkRate > WORLD.MAX_SURVIVE_SINK_MS) {
    jet.alive = false;
    callbacks.onCrash(
      `HARD IMPACT — GEAR COLLAPSED (${Math.round(relSinkRate * WORLD.FT_PER_M * 60)} FPM)`,
      'ARREST SINK RATE BELOW 2,200 FPM WITH POWER (▲) & FLARE (◀)',
      { x: contactPos.x, y: contactPos.y, splash: false }
    );
    return 'CRASH';
  }

  if (relGroundKts > WORLD.MAX_SURVIVE_GROUND_KTS) {
    jet.alive = false;
    callbacks.onCrash(
      `CABLE SNAP — TOO FAST (${Math.round(relGroundKts)} KTS)`,
      'CUT THRUST (▼) & AIRBRAKE TO TOUCH DOWN AT 110–145 KTS',
      { x: contactPos.x, y: contactPos.y, splash: false }
    );
    return 'CRASH';
  }

  if (relSinkRate > WORLD.MAX_SAFE_SINK_MS) {
    return 'BOUNCE_HARD';
  }

  if (relGroundKts > WORLD.MAX_SAFE_GROUND_KTS) {
    return 'BOUNCE_FAST';
  }

  return 'OK';
}

export function stepFlight(jet, level, input, time, sortieTime, dt, callbacks, hazards = null) {
  const deck = getCarrierDeckState(level, time, sortieTime);
  const brokenWires = level.brokenWires || null;

  jet.warningTimer = Math.max(0, (jet.warningTimer || 0) - dt);

  // Step combat & airspace hazards (missiles, flak bursts, patrol chopper)
  if (hazards) {
    const hitHazard = stepHazards(hazards, jet, level, time, sortieTime, dt, callbacks);
    if (hitHazard) return;
  }

  // Mid-flight engine failure event (e.g. port engine blows out halfway down approach!)
  if (
    level.flameoutAtX &&
    !jet.midFlightFailDone &&
    jet.alive &&
    jet.caughtWireIndex < 0 &&
    !jet.onDeck &&
    jet.x >= level.flameoutAtX
  ) {
    jet.midFlightFailDone = true;
    jet.enginesActive = [false, true];
    jet.dynamicThrottleAuthority = level.flameoutAuthority ?? 0.56;
    jet.warningText = 'ENGINE OUT!';
    jet.warningColor = '#ff6b6b';
    jet.warningTimer = 2.4;
    if (callbacks.onEngineFail) {
      const nozzle = localToWorld(jet, -20, 0);
      callbacks.onEngineFail({ x: nozzle.x, y: nozzle.y });
    }
  }

  // If currently decelerating on an arrestor wire
  if (jet.caughtWireIndex >= 0) {
    stepArresting(jet, deck, dt, callbacks);
    return;
  }

  // If currently rolling on the deck before catching a wire (must cross a real wire cleanly!)
  if (jet.onDeck && !jet.bolter) {
    stepDeckRollToWire(jet, level, input, deck, dt, callbacks);
    return;
  }

  // If currently boltering (missed wires, full afterburner off the bow)
  if (jet.bolter) {
    stepBolter(jet, deck, dt, callbacks);
    return;
  }

  jet.hookBounceTimer = Math.max(0, (jet.hookBounceTimer || 0) - dt);
  const prevHook = localToWorld(jet, -16.5, -10.5);

  // --- 1. Multi-Frequency Airframe Turbulence (rocks nose, AoA, and vertical drafts!) ---
  const turb = level.turbulence || 0;
  let turbPitchAccel = 0;
  let turbVy = 0;
  let turbVx = 0;
  let turbJolt = 0;
  if (turb > 0) {
    const e1 = Math.sin(time * 4.9 + jet.x * 0.028) + 0.65 * Math.sin(time * 9.7 + jet.x * 0.061);
    const e2 = Math.cos(time * 6.3 - jet.x * 0.034) + 0.55 * Math.sin(time * 13.1 + 1.7);
    const e3 = Math.sin(time * 3.8 + jet.x * 0.019);
    const wave = Math.sin(time * 2.65 + jet.x * 0.017) * Math.cos(time * 4.15 - 0.8);
    const jolt = Math.sign(wave) * Math.pow(Math.abs(wave), 2.2);
    const deckSoften =
      jet.x >= deck.sternX - 25 && jet.y < deck.deckYAt(jet.x) + 26 ? 0.68 : 1.0;

    turbPitchAccel = turb * deckSoften * (e1 * 1.15 + jolt * 2.35);
    turbVy = turb * deckSoften * (e2 * 4.4 + jolt * 5.6);
    turbVx = turb * deckSoften * (e3 * 3.2);
    turbJolt = Math.min(1, turb * (0.32 + Math.abs(jolt) * 1.15 + Math.abs(e2) * 0.24));
  }
  jet.turbulenceIntensity = turbJolt;

  // --- 1b. Unlimited 360° Pitch Control (◀ / ▶ or A / D) with Real Rotational Inertia ---
  const airVxPre = jet.vx - ((level.windX || 0) + turbVx);
  const airVyPre = jet.vy - jet.turbulenceVy;
  const airSpdPre = Math.hypot(airVxPre, airVyPre);
  const gammaPre = airSpdPre > 2 ? Math.atan2(airVyPre, airVxPre) : jet.pitch;
  const trimAoaRad = 4.6 * DEG2RAD;
  const aoaPre = wrapAngle(jet.pitch - gammaPre);
  const aoaErrRad = aoaPre - trimAoaRad;

  const pitchCmd = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  const pitchAccel = 5.6;   // weighty naval fighter pitch authority
  const pitchDamping = 2.6; // real rotational inertia — must counter-steer cleanly!
  // Light natural aerodynamic stability (no hands-off autopilot!)
  const normalAlphaBlend = Math.max(0, 1 - Math.abs(aoaPre) / (55 * DEG2RAD));
  const weathercock = (pitchCmd === 0 ? 0.9 : 0.2) * normalAlphaBlend;

  jet.pitchRate += (pitchCmd * pitchAccel - aoaErrRad * weathercock + turbPitchAccel) * dt;
  jet.pitchRate -= jet.pitchRate * pitchDamping * dt;

  // Unlimited continuous 360° rotation!
  jet.pitch += jet.pitchRate * dt;

  // --- 2. Manual Throttle / Power Control (▲ / W = Power UP, ▼ / S = Power DOWN / Airbrake) ---
  const throttleCmd = (input.up ? 1 : 0) - (input.down ? 1 : 0);
  if (throttleCmd !== 0) {
    jet.throttle = Math.max(0, Math.min(1, jet.throttle + throttleCmd * 0.62 * dt));
  }

  // Airbrake engages smoothly when throttle is pulled near idle (<16%)
  const targetBrake = jet.throttle < 0.16 ? (0.16 - jet.throttle) / 0.16 : 0;
  jet.airbrake += (targetBrake - jet.airbrake) * Math.min(1, 6.2 * dt);

  // --- 3. Fuel & Engine Spool (authentic turbine spool lag — anticipate power changes!) ---
  if (!jet.flamedOut && jet.fuel > 0) {
    const burnMul = 0.35 + jet.engineSpool * 0.95 + jet.afterburner * 0.6;
    jet.fuel = Math.max(0, jet.fuel - (level.fuelBurnRate || 0.011) * burnMul * dt);
    if (jet.fuel <= 0) {
      jet.flamedOut = true;
      jet.enginesActive = [false, false];
    }
  }

  const effAuthority = jet.dynamicThrottleAuthority ?? (level.throttleAuthority || 1.0);
  const spoolRate = effAuthority * 1.95;
  const targetSpool = jet.flamedOut ? 0 : jet.throttle;
  jet.engineSpool += (targetSpool - jet.engineSpool) * Math.min(1, spoolRate * dt);
  jet.afterburner = jet.flamedOut ? 0 : Math.max(0, (jet.engineSpool - 0.72) / 0.28);

  // --- 4. Atmospheric Wind, Gusts, Turbulence & Windshear ---
  let windX = (level.windX || 0) + turbVx;
  let windVy = turbVy;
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
  const speedStall = Math.max(0, (43.5 - airspeed) / 13); // real stall onset below ~109 KTS
  if (aoaDeg >= -18.0 && aoaDeg <= 19.0) {
    cl = (aoaDeg + 1.4) / (trimAoaDeg + 1.4);
    cl = Math.max(-2.2, Math.min(2.6, cl));
    jet.stallFactor = Math.min(1, Math.max(speedStall, Math.max(0, (Math.abs(aoaDeg) - 14.0) / 4.5) * 0.55));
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

  // Aerodynamic Drag scaled for G = 26 (stronger back-side-of-power-curve induced drag!)
  const effAoa = Math.min(38, Math.abs(aoaDeg));
  const baseDrag = 8.8 * qRatio;
  const inducedDrag = 0.030 * effAoa * effAoa * qRatio;
  const brakeDrag = jet.airbrake * 7.4 * qRatio;
  const totalDrag = baseDrag + inducedDrag + brakeDrag;
  const dragAx = -totalDrag * Math.cos(gamma);
  const dragAy = -totalDrag * Math.sin(gamma);

  // Engine Thrust along aircraft nose axis (100% AB = 15.0)
  const maxThrust = 15.0 * effAuthority;
  const thrustMag = jet.flamedOut ? 0 : jet.engineSpool * maxThrust;
  const thrustAx = thrustMag * Math.cos(jet.pitch);
  const thrustAy = thrustMag * Math.sin(jet.pitch);

  // Vertical gust & turbulence air-pocket bump
  const gustAy = (windVy - turbVy) * 0.72 + turbVy * 0.52;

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
  const tailNozzle = localToWorld(jet, -22.0, -2.4);

  const overDeckX = mainGear.x >= deck.sternX && mainGear.x <= deck.bowX - 2;
  const relPitchDeg = wrapAngle(jet.pitch - deck.pitchRad) * RAD2DEG;
  const isInverted = Math.abs(relPitchDeg) > 65;
  const localDeckVyRef = overDeckX ? deck.deckVyAt(mainGear.x) : 0;
  jet.sinkRateFpm = Math.round((localDeckVyRef - jet.vy) * WORLD.FT_PER_M * 60);
  jet.relPitchDeg = relPitchDeg;

  // A) Stern Ramp Strike ("RAMP STRIKE") — strict stern lip clearance!
  if (noseGear.x >= deck.sternX - 1.5 && mainGear.x <= deck.sternX + 8) {
    const sternDeckY = deck.deckYAt(deck.sternX);
    if (mainGear.y < sternDeckY - 0.8 && mainGear.y > 0) {
      jet.alive = false;
      callbacks.onCrash(
        'RAMP STRIKE — APPROACH TOO LOW',
        'ADD POWER (▲) EARLY TO CLEAR THE STERN RAMP',
        { x: deck.sternX, y: Math.max(8, mainGear.y), splash: false }
      );
      return;
    }
  }
  if (hookTip.x >= deck.sternX - 2.0 && hookTip.x <= deck.sternX + 4.5 && mainGear.x < deck.sternX + 16) {
    const sternDeckY = deck.deckYAt(deck.sternX);
    if (hookTip.y < sternDeckY - 2.0 && hookTip.y > 0) {
      jet.alive = false;
      callbacks.onCrash(
        'RAMP STRIKE — TAILHOOK CLIPPED STERN',
        'KEEP GLIDESLOPE HIGHER TO CLEAR THE STERN EDGE',
        { x: deck.sternX, y: Math.max(8, sternDeckY - 2), splash: false }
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

  // C) Direct In-Flight Tailhook Engagement (hook must physically touch deck & cross a real wire while descending!)
  const firstWireMin = deck.wiresX[0] - WORLD.WIRE_HIT_HALF_X;
  const lastWireMax = deck.wiresX[deck.wiresX.length - 1] + WORLD.WIRE_HIT_HALF_X;
  if (!isInverted && jet.hookBounceTimer <= 0 && hookTip.x >= firstWireMin && hookTip.x <= lastWireMax) {
    const hookDeckY = deck.deckYAt(hookTip.x);
    if (hookTip.y <= hookDeckY + 0.55) {
      const localDeckVy = deck.deckVyAt(hookTip.x);
      const relSinkRate = localDeckVy - jet.vy;
      const relGroundKts = (jet.vx - deck.carrierVx) * WORLD.KTS_PER_MS;
      const { wireIdx, hitBroken } = findCrossedWire(
        prevHook.x,
        hookTip.x,
        deck.wiresX,
        WORLD.WIRE_HIT_HALF_X,
        brokenWires
      );

      if (wireIdx < 0 && hitBroken) {
        jet.hookBounceTimer = 0.24;
        jet.deckSkipCount += 1;
        jet.warningText = 'WIRE SNAPPED!';
        jet.warningColor = '#ff6b6b';
        jet.warningTimer = 1.4;
        if (callbacks.onHookSkip) {
          callbacks.onHookSkip({ x: hookTip.x, y: hookDeckY, reason: 'BROKEN_WIRE' });
        }
      } else if (wireIdx >= 0) {
        // Barely grazing the deck while climbing / pulling away does NOT catch — hook skims off with sparks!
        if (relSinkRate < 0.4) {
          jet.hookBounceTimer = 0.28;
          jet.deckSkipCount += 1;
          if (callbacks.onHookSkip) {
            callbacks.onHookSkip({ x: hookTip.x, y: hookDeckY, reason: 'SKIM' });
          }
        } else {
          const check = evaluateDeckContact(
            jet,
            relPitchDeg,
            relSinkRate,
            relGroundKts,
            { x: hookTip.x, y: hookDeckY },
            callbacks
          );
          if (check === 'CRASH') return;

          if (check === 'BOUNCE_HARD' || check === 'BOUNCE_FAST') {
            // Hook bounces violently off the deck and skips the wire!
            jet.hookBounceTimer = check === 'BOUNCE_FAST' ? 0.48 : 0.44;
            jet.deckSkipCount += 1;
            jet.vy = Math.max(jet.vy, localDeckVy + (check === 'BOUNCE_HARD' ? Math.max(5.0, relSinkRate * 0.45) : 3.8));
            jet.pitchRate += 0.32;
            jet.gearCompression = 0.85;
            if (callbacks.onHookSkip) {
              callbacks.onHookSkip({ x: hookTip.x, y: hookDeckY, reason: check });
            }
          } else {
            // Clean, earned wire arrest!
            jet.onDeck = true;
            jet.touchdownSinkMs = relSinkRate;
            jet.gearCompression = Math.min(1, Math.max(0.32, relSinkRate / 12));
            jet.caughtWireIndex = wireIdx;
            jet.caughtWireX = deck.wiresX[wireIdx];
            jet.caughtWireY = deck.deckYAt(jet.caughtWireX);
            jet.arrestProgress = 0;
            jet.throttle = 0.05;
            jet.engineSpool = 0.08;
            jet.afterburner = 0;
            callbacks.onWireCatch(wireIdx, { x: jet.caughtWireX, y: jet.caughtWireY });
            return;
          }
        }
      }
    }
  }

  // D) Flight Deck Wheel / Tail Touchdown!
  if (overDeckX) {
    const localDeckY = deck.deckYAt(mainGear.x);
    const localDeckVy = deck.deckVyAt(mainGear.x);
    const relSinkRate = localDeckVy - jet.vy;
    const tailHitDeck = !isInverted && tailNozzle.x >= deck.sternX && tailNozzle.y <= deck.deckYAt(tailNozzle.x) + 0.5;
    const wheelsHitDeck =
      mainGear.y <= localDeckY + 0.8 ||
      noseGear.y <= deck.deckYAt(noseGear.x) + 0.5 ||
      (isInverted && jet.y <= localDeckY + 6.0);

    if (tailHitDeck && relPitchDeg > WORLD.MAX_DECK_PITCH_DEG) {
      jet.alive = false;
      callbacks.onCrash(
        `TAILSTRIKE — TAIL IMPACTED DECK (+${relPitchDeg.toFixed(1)}°)`,
        'AVOID OVER-FLARING — KEEP NOSE BETWEEN +1° AND +13°',
        { x: tailNozzle.x, y: localDeckY, splash: false }
      );
      return;
    }

    if (wheelsHitDeck) {
      jet.touchdownSinkMs = relSinkRate;
      const relGroundKts = (jet.vx - deck.carrierVx) * WORLD.KTS_PER_MS;

      // Touching down right on the stern edge lip is a ramp strike!
      if (!isInverted && mainGear.x < deck.sternX + 12) {
        jet.alive = false;
        callbacks.onCrash(
          'RAMP STRIKE — TOUCHED DOWN ON STERN LIP',
          'AIM DEEPER INTO THE GLOWING WIRE ZONE (WIRE #3)',
          { x: deck.sternX + 4, y: localDeckY, splash: false }
        );
        return;
      }

      const check = evaluateDeckContact(
        jet,
        relPitchDeg,
        relSinkRate,
        relGroundKts,
        { x: mainGear.x, y: localDeckY },
        callbacks
      );
      if (check === 'CRASH') return;

      // Hard slam or excessive speed -> REAL DECK BOUNCE & HOOK SKIP!
      if (check === 'BOUNCE_HARD' || check === 'BOUNCE_FAST') {
        jet.y = localDeckY + 7.7;
        jet.vy = localDeckVy + (check === 'BOUNCE_HARD' ? Math.max(5.5, relSinkRate * 0.48) : 4.2);
        jet.pitchRate += 0.36;
        jet.gearCompression = 0.95;
        jet.hookBounceTimer = check === 'BOUNCE_FAST' ? 0.48 : 0.44;
        jet.deckSkipCount += 1;
        if (callbacks.onHookSkip) {
          callbacks.onHookSkip({ x: mainGear.x, y: localDeckY, reason: check });
        }
        return;
      }

      // Safe, controlled touchdown! Seat wheels onto the deck
      jet.onDeck = true;
      jet.gearCompression = Math.min(1, Math.max(0.26, relSinkRate / 12));
      jet.y = localDeckY + 7.0;
      jet.vy = localDeckVy;

      const hookX = hookTip.x;
      if (hookX > lastWireMax) {
        // Touched down past Wire #4 -> BOLTER!
        jet.bolter = true;
        jet.throttle = 1.0;
        jet.engineSpool = 1.0;
        jet.afterburner = 1.0;
        callbacks.onBolter({ x: mainGear.x, y: localDeckY });
        return;
      }

      const wireCheck = jet.hookBounceTimer <= 0
        ? findCrossedWire(prevHook.x, hookX, deck.wiresX, WORLD.WIRE_HIT_HALF_X, brokenWires)
        : { wireIdx: -1, hitBroken: false };

      if (wireCheck.wireIdx >= 0) {
        const wireIdx = wireCheck.wireIdx;
        jet.caughtWireIndex = wireIdx;
        jet.caughtWireX = deck.wiresX[wireIdx];
        jet.caughtWireY = deck.deckYAt(jet.caughtWireX);
        jet.arrestProgress = 0;
        jet.throttle = 0.05;
        jet.engineSpool = 0.08;
        jet.afterburner = 0;
        callbacks.onWireCatch(wireIdx, { x: jet.caughtWireX, y: jet.caughtWireY });
        return;
      }

      if (wireCheck.hitBroken) {
        jet.warningText = 'WIRE SNAPPED!';
        jet.warningColor = '#ff6b6b';
        jet.warningTimer = 1.4;
        if (callbacks.onHookSkip) {
          callbacks.onHookSkip({ x: hookX, y: localDeckY, reason: 'BROKEN_WIRE' });
        }
      }

      // Touched down cleanly between wires or just before Wire #1 -> roll on deck with hook dragging!
      callbacks.onBolter({ x: mainGear.x, y: localDeckY });
      return;
    }
  }

  // E) Flew completely past the carrier bow or departed far left
  if (jet.x > deck.bowX + 65) {
    jet.alive = false;
    callbacks.onCrash(
      jet.deckSkipCount > 0 ? 'WAVE-OFF — HOOK SKIPPED OVER DECK' : 'WAVE-OFF — OVERSHOT CARRIER DECK',
      jet.deckSkipCount > 0
        ? 'TOUCH DOWN SOFTER (<2,200 FPM) AND SLOWER (<148 KTS)'
        : 'CUT THRUST (▼) EARLIER TO SETTLE ONTO THE WIRES',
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

function stepDeckRollToWire(jet, level, input, deck, dt, callbacks) {
  // Rolling on main gear across the steel deck toward the next arrestor wire
  jet.hookBounceTimer = Math.max(0, (jet.hookBounceTimer || 0) - dt);
  const prevHook = localToWorld(jet, -16.5, -10.5);

  const throttleCmd = (input.up ? 1 : 0) - (input.down ? 1 : 0);
  if (throttleCmd !== 0) {
    jet.throttle = Math.max(0, Math.min(1, jet.throttle + throttleCmd * 0.62 * dt));
  }
  const targetSpool = jet.flamedOut ? 0 : jet.throttle;
  jet.engineSpool += (targetSpool - jet.engineSpool) * Math.min(1, 2.2 * dt);
  jet.afterburner = jet.flamedOut ? 0 : Math.max(0, (jet.engineSpool - 0.72) / 0.28);

  // Subtle rolling friction + live engine thrust
  const relVx = jet.vx - deck.carrierVx;
  const effAuthority = jet.dynamicThrottleAuthority ?? (level.throttleAuthority || 1.0);
  const maxThrust = 15.0 * effAuthority;
  const thrustAx = jet.flamedOut ? 0 : jet.engineSpool * maxThrust;
  const deckDrag = 5.5 + relVx * 0.08;
  jet.vx += (thrustAx - deckDrag) * dt;
  jet.x += jet.vx * dt;

  const deckY = deck.deckYAt(jet.x);
  jet.y = deckY + 6.9;
  jet.vy = deck.deckVyAt(jet.x);
  jet.pitch += wrapAngle(deck.pitchRad + 0.03 - jet.pitch) * Math.min(1, 7 * dt);
  const relGroundKts = Math.max(0, (jet.vx - deck.carrierVx) * WORLD.KTS_PER_MS);
  jet.airspeedKts = relGroundKts;
  jet.sinkRateFpm = 0;

  const hook = localToWorld(jet, -16.5, -10.5);
  const lastWireMax = deck.wiresX[deck.wiresX.length - 1] + WORLD.WIRE_HIT_HALF_X;

  if (jet.hookBounceTimer <= 0) {
    const { wireIdx, hitBroken } = findCrossedWire(
      prevHook.x,
      hook.x,
      deck.wiresX,
      WORLD.WIRE_HIT_HALF_X,
      level.brokenWires || null
    );
    if (wireIdx < 0 && hitBroken) {
      jet.hookBounceTimer = 0.22;
      jet.deckSkipCount += 1;
      jet.warningText = 'WIRE SNAPPED!';
      jet.warningColor = '#ff6b6b';
      jet.warningTimer = 1.4;
      if (callbacks.onHookSkip) {
        callbacks.onHookSkip({ x: hook.x, y: deckY, reason: 'BROKEN_WIRE' });
      }
    } else if (wireIdx >= 0) {
      if (relGroundKts > WORLD.MAX_SURVIVE_GROUND_KTS) {
        jet.alive = false;
        callbacks.onCrash(
          `CABLE SNAP — TOO FAST (${Math.round(relGroundKts)} KTS)`,
          'CUT THRUST (▼) BEFORE TOUCHDOWN TO STAY UNDER 148 KTS',
          { x: hook.x, y: deckY, splash: false }
        );
        return;
      }
      if (relGroundKts > WORLD.MAX_SAFE_GROUND_KTS) {
        // Still rolling too hot — hook skips over this wire!
        jet.hookBounceTimer = 0.28;
        jet.deckSkipCount += 1;
        if (callbacks.onHookSkip) {
          callbacks.onHookSkip({ x: hook.x, y: deckY, reason: 'BOUNCE_FAST' });
        }
      } else {
        jet.caughtWireIndex = wireIdx;
        jet.caughtWireX = deck.wiresX[wireIdx];
        jet.caughtWireY = deck.deckYAt(jet.caughtWireX);
        jet.arrestProgress = 0;
        jet.throttle = 0.05;
        jet.engineSpool = 0.08;
        jet.afterburner = 0;
        callbacks.onWireCatch(wireIdx, { x: jet.caughtWireX, y: jet.caughtWireY });
        return;
      }
    }
  }

  // Passed Wire #4 without catching -> BOLTER!
  if (hook.x > lastWireMax) {
    jet.bolter = true;
    jet.throttle = 1.0;
    jet.engineSpool = 1.0;
    jet.afterburner = 1.0;
    callbacks.onBolter({ x: jet.x, y: deckY });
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
      jet.deckSkipCount > 0 ? 'BOLTER — HOOK SKIPPED ARRESTOR WIRES' : 'BOLTER — MISSED ARRESTOR WIRES',
      jet.deckSkipCount > 0
        ? 'TOUCH DOWN SOFTER (<2,200 FPM) AND SLOWER (<148 KTS) ON ACTIVE WIRES'
        : 'CUT POWER (▼) EARLIER TO TOUCH DOWN INSIDE THE ACTIVE WIRE ZONE',
      null
    );
  }
}

// Step missiles, AAA flak zones, and patrol helicopter; returns true if jet was destroyed
function stepHazards(hazards, jet, level, time, sortieTime, dt, callbacks) {
  const canCollide = jet.alive && jet.caughtWireIndex < 0 && !jet.bolter;

  // 1. Incoming Enemy Missiles (Cruise & SAM)
  for (const m of hazards.missiles) {
    if (m.state === 'PENDING' && sortieTime >= m.warnTime) {
      m.state = 'WARNING';
      jet.warningText = m.kind === 'sam' ? 'SAM LAUNCH!' : 'MISSILE!';
      jet.warningColor = '#ff5c5c';
      jet.warningTimer = Math.max(jet.warningTimer, m.launchTime - m.warnTime + 0.6);
      if (callbacks.onMissileWarn) callbacks.onMissileWarn(m);
    }

    if (m.state === 'WARNING' && sortieTime >= m.launchTime) {
      m.state = 'ACTIVE';
      m.x = m.startX;
      m.y = m.startY;
      if (callbacks.onMissileLaunch) callbacks.onMissileLaunch(m);
    }

    if (m.state === 'ACTIVE') {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.trail.push({ x: m.x, y: m.y, life: 0.72 });
      if (m.trail.length > 44) m.trail.shift();

      // Check collision against fighter fuselage (honest, tight hitbox)
      if (canCollide && !jet.onDeck) {
        const dx = jet.x - m.x;
        const dy = jet.y - m.y;
        // Elliptical check matching fighter length (~18m half) vs height (~6m half) + missile radius
        if ((dx * dx) / (19 * 19) + (dy * dy) / (10 * 10) <= 1.0) {
          m.state = 'DONE';
          jet.alive = false;
          callbacks.onCrash(
            m.kind === 'sam' ? 'SAM INTERCEPT — SHOT DOWN' : 'MISSILE IMPACT — SHOT DOWN',
            'WATCH THE RED RADAR WARNING AND DIVE OR CLIMB CLEAR OF ITS PATH',
            { x: m.x, y: m.y, splash: false }
          );
          return true;
        }
      }

      if (m.x < -80 || m.x > WORLD.WIDTH + 120 || m.y < -20 || m.y > WORLD.HEIGHT + 80) {
        m.state = 'DONE';
      }
    }

    // Fade smoke trail even after missile exits
    for (let i = m.trail.length - 1; i >= 0; i--) {
      m.trail[i].life -= dt;
      if (m.trail[i].life <= 0) m.trail.splice(i, 1);
    }
  }

  // 2. Timed Anti-Air Flak Airbursts
  for (const f of hazards.flakZones) {
    const t = sortieTime + f.phase;
    const cycle = Math.floor(t / f.period);
    const localT = ((t % f.period) + f.period) % f.period;

    if (localT < f.warnDur) {
      f.state = 'WARN';
      f.stateProgress = localT / f.warnDur;
    } else if (localT < f.warnDur + f.activeDur) {
      if (f.state !== 'ACTIVE' && cycle !== f.lastCycle) {
        f.lastCycle = cycle;
        if (callbacks.onFlakBurst) callbacks.onFlakBurst({ x: f.x, y: f.y });
      }
      f.state = 'ACTIVE';
      f.stateProgress = (localT - f.warnDur) / f.activeDur;

      if (canCollide && !jet.onDeck) {
        const dist = Math.hypot(jet.x - f.x, jet.y - f.y);
        if (dist <= f.radius * 0.88 + 5.0) {
          jet.alive = false;
          callbacks.onCrash(
            'FLAK SHRAPNEL — AIRFRAME DESTROYED',
            'TIME THE PULSING AMBER RETICLES OR FLY ABOVE / BELOW THE BURSTS',
            { x: jet.x, y: jet.y, splash: false }
          );
          return true;
        }
      }
    } else if (localT < f.warnDur + f.activeDur + 1.4) {
      f.state = 'SMOKE';
      f.stateProgress = (localT - f.warnDur - f.activeDur) / 1.4;
    } else {
      f.state = 'SAFE';
      f.stateProgress = 0;
    }
  }

  // 3. Patrol Helicopter (Seahawk) crossing approach corridor
  if (hazards.chopper) {
    const c = hazards.chopper;
    const prevX = c.x;
    const angle = time * c.speed + c.phase;
    c.x = c.cx + Math.cos(angle) * c.ampX;
    c.y = c.cy + Math.sin(angle * (c.ampX > 0 ? 1.35 : 1.0)) * c.ampY;
    c.vx = (c.x - prevX) / Math.max(0.001, dt);
    if (Math.abs(c.vx) > 0.5) c.facing = c.vx >= 0 ? 1 : -1;

    if (canCollide && !jet.onDeck) {
      const dx = jet.x - c.x;
      const dy = jet.y - c.y;
      if ((dx * dx) / (23 * 23) + (dy * dy) / (11.5 * 11.5) <= 1.0) {
        jet.alive = false;
        callbacks.onCrash(
          'MID-AIR COLLISION — RESCUE HELICOPTER',
          'CLIMB OVER OR DUCK UNDER THE PATROL CHOPPER BEFORE FINAL',
          { x: (jet.x + c.x) * 0.5, y: (jet.y + c.y) * 0.5, splash: false }
        );
        return true;
      }
    }
  }

  return false;
}
