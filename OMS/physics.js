/* =====================================================================
   physics.js — Motor de Astrodinámica y Propagación Orbital
   Convención interna ECI: X (equinoccio), Y (90° E en plano ecuatorial), Z (polo norte)
   Unidades: km, s, rad (salvo campos marcados en grados o m/s)
   ===================================================================== */

(function (global) {
  "use strict";

  const DEG2RAD = Math.PI / 180;
  const RAD2DEG = 180 / Math.PI;
  const TWO_PI = Math.PI * 2;

  /**
   * Constantes del sistema Tierra-Luna (órbita circular ecuatorial simplificada)
   */
  const MOON_SYSTEM = {
    distance: 384400.0,                                      // km
    radius: 1737.4,                                          // km
    mu: 4904.8695,                                           // km³/s²
    soi: 66183.0,                                            // km (esfera de influencia)
    omega: Math.sqrt(398600.4418 / Math.pow(384400.0, 3))    // rad/s
  };

  /**
   * Devuelve posición y velocidad ECI de la Luna en un instante simTime (s)
   */
  function getMoonState(simTime, initialPhaseRad) {
    const angle = (initialPhaseRad || 0) + MOON_SYSTEM.omega * simTime;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const d = MOON_SYSTEM.distance;
    const v = d * MOON_SYSTEM.omega;
    return {
      r: [d * c, d * s, 0],
      v: [-v * s, v * c, 0],
      angle
    };
  }

  /**
   * Constantes físicas reales de cuerpos celestes
   */
  const BODIES = {
    earth: {
      id: "earth",
      name: "Tierra",
      mu: 398600.4418,         // km³/s²
      radius: 6371.0,          // km (radio medio)
      eqRadius: 6378.137,      // km (ecuatorial, para J2)
      j2: 1.08262668e-3,
      rotRate: 7.2921159e-5,   // rad/s (sideral)
      atmoHeight: 120,         // km (límite superior perceptible)
      rho0: 1.225e9,           // kg/km³ aprox (1.225 kg/m³)
      scaleHeight: 8.5,        // km (altura de escala exponencial)
      hasClouds: true,
      hasAtmo: true,
      atmoColor: 0x3fa9ff,
      trailColor: "#00e5ff",
      mapType: "earth",
      defaultOrbit: { a: 6779, e: 0.0005, i: 51.64, raan: 20, argp: 0, nu: 0 },
      presets: [
        { id: "iss", name: "ISS (LEO)", a: 6779, e: 0.0006, i: 51.64, raan: 20, argp: 35, nu: 0 },
        { id: "sso", name: "SSO Polar", a: 7078, e: 0.001, i: 98.2, raan: 60, argp: 0, nu: 30 },
        { id: "geo", name: "GEO", a: 42164, e: 0.0002, i: 0.05, raan: 0, argp: 0, nu: 45 },
        { id: "gto", name: "GTO", a: 24364, e: 0.73, i: 28.5, raan: 15, argp: 180, nu: 0 },
        { id: "molniya", name: "Molniya", a: 26600, e: 0.74, i: 63.4, raan: 100, argp: 270, nu: 20 },
        { id: "meo", name: "GPS (MEO)", a: 26560, e: 0.005, i: 55.0, raan: 140, argp: 0, nu: 120 }
      ]
    },
    moon: {
      id: "moon",
      name: "Luna",
      mu: 4904.8695,
      radius: 1737.4,
      eqRadius: 1738.1,
      j2: 2.027e-4,
      rotRate: 2.6617e-6,
      atmoHeight: 0,
      rho0: 0,
      scaleHeight: 1,
      hasClouds: false,
      hasAtmo: false,
      atmoColor: 0xcccccc,
      trailColor: "#ffcf5c",
      mapType: "moon",
      defaultOrbit: { a: 1837.4, e: 0.01, i: 28, raan: 0, argp: 0, nu: 0 },
      presets: [
        { id: "llo", name: "LLO Baja", a: 1837.4, e: 0.005, i: 15, raan: 0, argp: 0, nu: 0 },
        { id: "lro", name: "LRO Polar", a: 1787.4, e: 0.01, i: 90, raan: 45, argp: 0, nu: 30 },
        { id: "frozen", name: "Congelada", a: 2400, e: 0.25, i: 27, raan: 10, argp: 90, nu: 0 },
        { id: "nrho", name: "Elíptica", a: 4500, e: 0.55, i: 65, raan: 120, argp: 270, nu: 20 }
      ]
    },
    mars: {
      id: "mars",
      name: "Marte",
      mu: 42828.3752,
      radius: 3389.5,
      eqRadius: 3396.2,
      j2: 1.96045e-3,
      rotRate: 7.088218e-5,
      atmoHeight: 80,
      rho0: 0.02e9,
      scaleHeight: 11.1,
      hasClouds: false,
      hasAtmo: true,
      atmoColor: 0xff8c5a,
      trailColor: "#00e5ff",
      mapType: "mars",
      defaultOrbit: { a: 3789.5, e: 0.01, i: 35, raan: 15, argp: 0, nu: 0 },
      presets: [
        { id: "mro", name: "MRO Polar", a: 3680, e: 0.01, i: 92.7, raan: 30, argp: 0, nu: 0 },
        { id: "areo", name: "Areoest.", a: 20428, e: 0.001, i: 0.1, raan: 0, argp: 0, nu: 40 },
        { id: "phobos", name: "Fobos", a: 9376, e: 0.015, i: 1.1, raan: 0, argp: 0, nu: 0 },
        { id: "capt", name: "Captura", a: 12000, e: 0.62, i: 45, raan: 60, argp: 180, nu: 15 }
      ]
    },
    jupiter: {
      id: "jupiter",
      name: "Júpiter",
      mu: 126686534.0,
      radius: 69911,
      eqRadius: 71492,
      j2: 1.4696e-2,
      rotRate: 1.7585e-4,
      atmoHeight: 350,
      rho0: 0.16e9,
      scaleHeight: 27,
      hasClouds: false,
      hasAtmo: true,
      atmoColor: 0xe8c49a,
      trailColor: "#00e5ff",
      mapType: "jupiter",
      defaultOrbit: { a: 120000, e: 0.05, i: 20, raan: 0, argp: 0, nu: 0 },
      presets: [
        { id: "low", name: "Baja", a: 95000, e: 0.02, i: 10, raan: 0, argp: 0, nu: 0 },
        { id: "juno", name: "Juno Polar", a: 220000, e: 0.65, i: 90, raan: 20, argp: 270, nu: 10 },
        { id: "io", name: "Ío", a: 421700, e: 0.004, i: 0.05, raan: 0, argp: 0, nu: 0 },
        { id: "sync", name: "Jovioest.", a: 160000, e: 0.001, i: 0.2, raan: 0, argp: 0, nu: 90 }
      ]
    },
    sun: {
      id: "sun",
      name: "Sol",
      mu: 1.3271244e11,
      radius: 696340,
      eqRadius: 696340,
      j2: 2.0e-7,
      rotRate: 2.865e-6,
      atmoHeight: 0,
      rho0: 0,
      scaleHeight: 1,
      hasClouds: false,
      hasAtmo: true,
      atmoColor: 0xffaa33,
      trailColor: "#00e5ff",
      mapType: "sun",
      defaultOrbit: { a: 1.8e6, e: 0.2, i: 15, raan: 0, argp: 0, nu: 0 },
      presets: [
        { id: "parker", name: "Parker-like", a: 2.2e6, e: 0.55, i: 3.4, raan: 10, argp: 0, nu: 10 },
        { id: "solar", name: "Polar Solar", a: 3.0e6, e: 0.25, i: 75, raan: 45, argp: 20, nu: 0 },
        { id: "circ", name: "Circular", a: 2.5e6, e: 0.001, i: 10, raan: 0, argp: 0, nu: 45 }
      ]
    }
  };

  /* ---------------- Utilidades vectoriales ---------------- */
  function vecAdd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function vecSub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function vecScale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
  function vecDot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function vecCross(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ];
  }
  function vecNorm(a) { return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]); }
  function normalizeAngle(rad) {
    let a = rad % TWO_PI;
    if (a < 0) a += TWO_PI;
    return a;
  }

  /**
   * Resuelve la ecuación de Kepler M = E - e * sin(E) con Newton-Raphson
   */
  function solveKepler(M, e) {
    M = normalizeAngle(M);
    if (e < 1e-8) return M;
    let E = e < 0.8 ? M : Math.PI;
    for (let iter = 0; iter < 15; iter++) {
      const f = E - e * Math.sin(E) - M;
      const fp = 1 - e * Math.cos(E);
      const dE = f / fp;
      E -= dE;
      if (Math.abs(dE) < 1e-11) break;
    }
    return E;
  }

  /**
   * Convierte Elementos Orbitales Clásicos (grados) a vector de estado ECI (r, v)
   */
  function coeToRV(a, e, iDeg, raanDeg, argpDeg, nuDeg, mu) {
    const i = iDeg * DEG2RAD;
    const raan = raanDeg * DEG2RAD;
    const argp = argpDeg * DEG2RAD;
    const nu = nuDeg * DEG2RAD;

    const p = a * (1 - e * e);
    const cosNu = Math.cos(nu);
    const sinNu = Math.sin(nu);
    const rMag = p / (1 + e * cosNu);

    // Posición y velocidad en el plano perifocal (PQW)
    const rP = rMag * cosNu;
    const rQ = rMag * sinNu;
    const vFactor = Math.sqrt(mu / Math.max(p, 1e-9));
    const vP = -vFactor * sinNu;
    const vQ = vFactor * (e + cosNu);

    const cO = Math.cos(raan), sO = Math.sin(raan);
    const cW = Math.cos(argp), sW = Math.sin(argp);
    const cI = Math.cos(i), sI = Math.sin(i);

    // Matriz de rotación PQW -> ECI
    const r00 = cO * cW - sO * sW * cI;
    const r01 = -cO * sW - sO * cW * cI;
    const r10 = sO * cW + cO * sW * cI;
    const r11 = -sO * sW + cO * cW * cI;
    const r20 = sW * sI;
    const r21 = cW * sI;

    const r = [
      r00 * rP + r01 * rQ,
      r10 * rP + r11 * rQ,
      r20 * rP + r21 * rQ
    ];
    const v = [
      r00 * vP + r01 * vQ,
      r10 * vP + r11 * vQ,
      r20 * vP + r21 * vQ
    ];
    return { r, v };
  }

  /**
   * Convierte vector de estado ECI (r, v) a Elementos Orbitales Clásicos y magnitudes
   */
  function rvToCOE(r, v, mu) {
    const rMag = vecNorm(r);
    const vMag = vecNorm(v);
    const hVec = vecCross(r, v);
    const hMag = vecNorm(hVec);

    // Vector nodo ascendente n = k × h
    const nVec = [-hVec[1], hVec[0], 0];
    const nMag = vecNorm(nVec);

    // Vector excentricidad
    const rvDot = vecDot(r, v);
    const term1 = vecScale(r, (vMag * vMag - mu / rMag) / mu);
    const term2 = vecScale(v, rvDot / mu);
    const eVec = vecSub(term1, term2);
    const e = vecNorm(eVec);

    // Energía orbital específica
    const energy = 0.5 * vMag * vMag - mu / rMag;
    const a = Math.abs(energy) > 1e-12 ? -mu / (2 * energy) : Infinity;

    // Inclinación
    const cosI = Math.max(-1, Math.min(1, hVec[2] / Math.max(hMag, 1e-12)));
    const i = Math.acos(cosI);

    // RAAN
    let raan = 0;
    if (nMag > 1e-9) {
      const cosO = Math.max(-1, Math.min(1, nVec[0] / nMag));
      raan = Math.acos(cosO);
      if (nVec[1] < 0) raan = TWO_PI - raan;
    }

    // Argumento del perigeo
    let argp = 0;
    if (nMag > 1e-9 && e > 1e-6) {
      const cosW = Math.max(-1, Math.min(1, vecDot(nVec, eVec) / (nMag * e)));
      argp = Math.acos(cosW);
      if (eVec[2] < 0) argp = TWO_PI - argp;
    } else if (e > 1e-6) {
      argp = Math.atan2(eVec[1], eVec[0]);
      if (argp < 0) argp += TWO_PI;
    }

    // Anomalía verdadera
    let nu = 0;
    if (e > 1e-6) {
      const cosNu = Math.max(-1, Math.min(1, vecDot(eVec, r) / (e * rMag)));
      nu = Math.acos(cosNu);
      if (rvDot < 0) nu = TWO_PI - nu;
    } else if (nMag > 1e-9) {
      const cosU = Math.max(-1, Math.min(1, vecDot(nVec, r) / (nMag * rMag)));
      nu = Math.acos(cosU);
      if (r[2] < 0) nu = TWO_PI - nu;
    } else {
      nu = Math.atan2(r[1], r[0]);
      if (nu < 0) nu += TWO_PI;
    }

    // Radios de periápside y apoápside, y periodo orbital
    const isBound = e < 0.9999 && a > 0 && isFinite(a);
    const rp = isBound ? a * (1 - e) : (hMag * hMag) / (mu * (1 + e));
    const ra = isBound ? a * (1 + e) : Infinity;
    const period = isBound ? TWO_PI * Math.sqrt((a * a * a) / mu) : Infinity;

    return {
      a,
      e,
      i: i * RAD2DEG,
      raan: normalizeAngle(raan) * RAD2DEG,
      argp: normalizeAngle(argp) * RAD2DEG,
      nu: normalizeAngle(nu) * RAD2DEG,
      h: hMag,
      energy,
      rp,
      ra,
      period,
      rMag,
      vMag,
      isBound
    };
  }

  /**
   * Propagador analítico Kepleriano exacto (2-Cuerpos)
   */
  function propagateKepler(state, dt, mu) {
    const coe = rvToCOE(state.r, state.v, mu);
    if (!coe.isBound || coe.e >= 0.999) {
      return propagateRK4(state, dt, { mu, j2: 0, eqRadius: 1, radius: 1, rho0: 0 }, { useJ2: false, useDrag: false });
    }
    const n = Math.sqrt(mu / (coe.a * coe.a * coe.a));
    const nu0 = coe.nu * DEG2RAD;
    const sinE0 = (Math.sqrt(1 - coe.e * coe.e) * Math.sin(nu0)) / (1 + coe.e * Math.cos(nu0));
    const cosE0 = (coe.e + Math.cos(nu0)) / (1 + coe.e * Math.cos(nu0));
    const E0 = Math.atan2(sinE0, cosE0);
    const M0 = E0 - coe.e * Math.sin(E0);

    const M = M0 + n * dt;
    const E = solveKepler(M, coe.e);
    const cosE = Math.cos(E);
    const sinE = Math.sin(E);
    const nu = Math.atan2(Math.sqrt(1 - coe.e * coe.e) * sinE, cosE - coe.e);

    return coeToRV(coe.a, coe.e, coe.i, coe.raan, coe.argp, normalizeAngle(nu) * RAD2DEG, mu);
  }

  /**
   * Aceleración total en ECI: gravedad central + J2 + arrastre atmosférico opcional
   */
  function computeAcceleration(r, v, body, options) {
    const rx = r[0], ry = r[1], rz = r[2];
    const r2 = rx * rx + ry * ry + rz * rz;
    const rMag = Math.sqrt(r2);
    const r3 = r2 * rMag;

    // Gravedad central Newtoniana
    const gFactor = -body.mu / Math.max(r3, 1e-6);
    let ax = gFactor * rx;
    let ay = gFactor * ry;
    let az = gFactor * rz;

    // Perturbación J2 (achatamiento polar)
    if (options.useJ2 && body.j2 > 0) {
      const j2Eff = body.j2 * (options.j2Scale || 1);
      const z2 = rz * rz;
      const re2 = body.eqRadius * body.eqRadius;
      const r5 = r3 * r2;
      const k = 1.5 * j2Eff * body.mu * re2 / Math.max(r5, 1e-6);
      const zrRatio = 5 * z2 / Math.max(r2, 1e-6);
      ax += k * rx * (zrRatio - 1);
      ay += k * ry * (zrRatio - 1);
      az += k * rz * (zrRatio - 3);
    }

    // Arrastre atmosférico exponencial simplificado
    if (options.useDrag && body.rho0 > 0) {
      const alt = rMag - body.radius;
      if (alt < Math.max(body.atmoHeight * 2.5, 450) && alt > -10) {
        const rho = body.rho0 * Math.exp(-Math.max(alt, 0) / body.scaleHeight); // kg/km³
        // Velocidad relativa respecto a la atmósfera en rotación
        const vxRel = v[0] + body.rotRate * ry;
        const vyRel = v[1] - body.rotRate * rx;
        const vzRel = v[2];
        const vRelMag = Math.sqrt(vxRel * vxRel + vyRel * vyRel + vzRel * vzRel);
        // Coeficiente balístico típico (Cd * A / m) en km²/kg
        const bc = 2.2 * 1e-7;
        const dragFactor = -0.5 * rho * bc * vRelMag;
        ax += dragFactor * vxRel;
        ay += dragFactor * vyRel;
        az += dragFactor * vzRel;
      }
    }

    // Gravedad de la Luna (problema de 3 cuerpos restringido Tierra-Luna)
    if (options.moonState) {
      const mr = options.moonState.r;
      const dx = rx - mr[0];
      const dy = ry - mr[1];
      const dz = rz - mr[2];
      const dm2 = dx * dx + dy * dy + dz * dz;
      const dm = Math.sqrt(dm2);
      if (dm > 10) {
        const mFactor = -MOON_SYSTEM.mu / (dm2 * dm);
        ax += mFactor * dx;
        ay += mFactor * dy;
        az += mFactor * dz;
      }
    }

    return [ax, ay, az];
  }

  /**
   * Integrador Runge-Kutta de 4.º orden (RK4) con subpasos
   */
  function propagateRK4(state, dt, body, options) {
    const opts = options || { useJ2: false, useDrag: false, j2Scale: 1 };
    const r0 = state.r;
    const v0 = state.v;

    const a1 = computeAcceleration(r0, v0, body, opts);
    const k1r = v0;
    const k1v = a1;

    const r2 = vecAdd(r0, vecScale(k1r, 0.5 * dt));
    const v2 = vecAdd(v0, vecScale(k1v, 0.5 * dt));
    const k2r = v2;
    const k2v = computeAcceleration(r2, v2, body, opts);

    const r3 = vecAdd(r0, vecScale(k2r, 0.5 * dt));
    const v3 = vecAdd(v0, vecScale(k2v, 0.5 * dt));
    const k3r = v3;
    const k3v = computeAcceleration(r3, v3, body, opts);

    const r4 = vecAdd(r0, vecScale(k3r, dt));
    const v4 = vecAdd(v0, vecScale(k3v, dt));
    const k4r = v4;
    const k4v = computeAcceleration(r4, v4, body, opts);

    const rNext = [
      r0[0] + (dt / 6) * (k1r[0] + 2 * k2r[0] + 2 * k3r[0] + k4r[0]),
      r0[1] + (dt / 6) * (k1r[1] + 2 * k2r[1] + 2 * k3r[1] + k4r[1]),
      r0[2] + (dt / 6) * (k1r[2] + 2 * k2r[2] + 2 * k3r[2] + k4r[2])
    ];
    const vNext = [
      v0[0] + (dt / 6) * (k1v[0] + 2 * k2v[0] + 2 * k3v[0] + k4v[0]),
      v0[1] + (dt / 6) * (k1v[1] + 2 * k2v[1] + 2 * k3v[1] + k4v[1]),
      v0[2] + (dt / 6) * (k1v[2] + 2 * k2v[2] + 2 * k3v[2] + k4v[2])
    ];
    return { r: rNext, v: vNext };
  }

  /**
   * Calcula una maniobra de transferencia de Hohmann entre radios r1 y r2 (km)
   * Devuelve dv1, dv2, dvTotal en km/s y transferTime en segundos
   */
  function computeHohmann(r1, r2, mu) {
    const aTrans = 0.5 * (r1 + r2);
    const v1 = Math.sqrt(mu / r1);
    const v2 = Math.sqrt(mu / r2);
    const vTrans1 = Math.sqrt(mu * (2 / r1 - 1 / aTrans));
    const vTrans2 = Math.sqrt(mu * (2 / r2 - 1 / aTrans));
    const dv1 = vTrans1 - v1; // positivo para subir, negativo para bajar
    const dv2 = v2 - vTrans2;
    const transferTime = Math.PI * Math.sqrt((aTrans * aTrans * aTrans) / mu);
    return {
      r1,
      r2,
      aTrans,
      eTrans: Math.abs(r2 - r1) / (r1 + r2),
      dv1,
      dv2,
      dvTotal: Math.abs(dv1) + Math.abs(dv2),
      transferTime
    };
  }

  /**
   * Aplica un impulso Δv (en km/s) en el marco orbital VNB (Progrado, Normal, Radial Out)
   */
  function applyImpulsiveBurn(state, dvPrograde, dvNormal, dvRadial) {
    const vMag = vecNorm(state.v);
    const rMag = vecNorm(state.r);
    if (vMag < 1e-9 || rMag < 1e-9) return state;

    // Eje Progrado (tangente a la velocidad)
    const pro = vecScale(state.v, 1 / vMag);
    // Eje Normal (momento angular específico r × v)
    const hVec = vecCross(state.r, state.v);
    const hMag = vecNorm(hVec);
    const norm = hMag > 1e-9 ? vecScale(hVec, 1 / hMag) : [0, 0, 1];
    // Eje Radial (en el plano orbital, hacia afuera)
    const rad = vecCross(pro, norm);

    const dv = [
      pro[0] * dvPrograde + norm[0] * dvNormal + rad[0] * dvRadial,
      pro[1] * dvPrograde + norm[1] * dvNormal + rad[1] * dvRadial,
      pro[2] * dvPrograde + norm[2] * dvNormal + rad[2] * dvRadial
    ];
    return {
      r: state.r.slice(),
      v: vecAdd(state.v, dv)
    };
  }

  /**
   * Aplica un impulso Δv (en km/s) relativo a un vector de velocidad de referencia (ej. Luna)
   */
  function applyRelativeBurn(state, refPos, refVel, dvPrograde, dvNormal, dvRadial) {
    const rRel = refPos ? vecSub(state.r, refPos) : state.r;
    const vRel = refVel ? vecSub(state.v, refVel) : state.v;
    const vMag = vecNorm(vRel);
    const rMag = vecNorm(rRel);
    if (vMag < 1e-9 || rMag < 1e-9) return state;

    const pro = vecScale(vRel, 1 / vMag);
    const hVec = vecCross(rRel, vRel);
    const hMag = vecNorm(hVec);
    const norm = hMag > 1e-9 ? vecScale(hVec, 1 / hMag) : [0, 0, 1];
    const rad = vecCross(pro, norm);

    const dv = [
      pro[0] * dvPrograde + norm[0] * dvNormal + rad[0] * dvRadial,
      pro[1] * dvPrograde + norm[1] * dvNormal + rad[1] * dvRadial,
      pro[2] * dvPrograde + norm[2] * dvNormal + rad[2] * dvRadial
    ];
    return {
      r: state.r.slice(),
      v: vecAdd(state.v, dv)
    };
  }

  /**
   * Predice la trayectoria futura (estilo KSP) usando RK4 con gravedad opcional de la Luna
   * y aplicando encendidos programados pendientes para previsualizar nodos de maniobra.
   */
  function predictTrajectory(state, simTime, durationSec, stepSec, body, options, moonInitPhase, plannedSteps) {
    const points = [];
    const pointTimes = [];
    const pointStates = [];
    const burnMarkers = [];
    let cur = { r: state.r.slice(), v: state.v.slice() };
    let t = simTime;
    const steps = Math.max(1, Math.min(280, Math.floor(durationSec / stepSec)));
    let minMoonDist = Infinity;
    let closestTime = simTime;
    let closestPoint = null;
    const useMoon = options && options.useMoon;

    const pending = Array.isArray(plannedSteps)
      ? plannedSteps.filter((s) => s.status === "pending").map((s) => ({ step: s, applied: false }))
      : [];
    let prevVrEarth = vecDot(cur.r, cur.v);

    points.push(cur.r.slice());
    pointTimes.push(t);
    pointStates.push({ r: cur.r.slice(), v: cur.v.slice() });

    for (let k = 0; k < steps; k++) {
      const sub = 4;
      const h = stepSec / sub;
      for (let s = 0; s < sub; s++) {
        const ms = useMoon ? getMoonState(t + h * 0.5, moonInitPhase) : null;
        const opts = {
          useJ2: options.useJ2,
          useDrag: false,
          j2Scale: options.j2Scale || 1,
          moonState: ms
        };
        cur = propagateRK4(cur, h, body, opts);
        t += h;

        const vrEarth = vecDot(cur.r, cur.v);

        // Aplicar encendidos programados durante la predicción (estilo nodo KSP)
        for (const item of pending) {
          if (item.applied) continue;
          const st = item.step;
          if (st.trigger === "ground_ascent" || st.trigger === "lunar_land") continue;
          let fire = false;
          if (st.trigger === "time" && t >= st.triggerVal && st.triggerVal >= simTime) fire = true;
          else if ((st.trigger === "ap" || st.trigger === "auto_circ") && prevVrEarth > 0 && vrEarth <= 0) fire = true;
          else if (st.trigger === "pe" && prevVrEarth < 0 && vrEarth >= 0) fire = true;

          if (fire) {
            let dPro = 0, dNorm = 0, dRad = 0;
            let totalDvMs = st.dv || 0;
            if (st.trigger === "auto_circ") {
              const rMag = vecNorm(cur.r);
              const vMag = vecNorm(cur.v);
              const vCirc = Math.sqrt(body.mu / Math.max(rMag, 1));
              dPro = vCirc - vMag;
              totalDvMs = Math.abs(dPro) * 1000;
            } else if (st.dir === "custom3d") {
              dPro = (st.dvPro || 0) / 1000;
              dNorm = (st.dvNorm || 0) / 1000;
              dRad = (st.dvRad || 0) / 1000;
              totalDvMs = Math.sqrt((st.dvPro || 0) ** 2 + (st.dvNorm || 0) ** 2 + (st.dvRad || 0) ** 2);
            } else if ((st.dv || 0) > 0) {
              const dvKm = st.dv / 1000;
              dPro = st.dir === "prograde" ? dvKm : st.dir === "retrograde" ? -dvKm : 0;
              dNorm = st.dir === "normal" ? dvKm : st.dir === "antinormal" ? -dvKm : 0;
              dRad = st.dir === "radialout" ? dvKm : st.dir === "radialin" ? -dvKm : 0;
            }
            if (totalDvMs > 0.1) {
              cur = applyImpulsiveBurn(cur, dPro, dNorm, dRad);
            }
            burnMarkers.push({ id: st.id, name: st.name, dv: Math.round(totalDvMs), r: cur.r.slice(), t });
            item.applied = true;
          }
        }
        prevVrEarth = vrEarth;

        const rMag = vecNorm(cur.r);
        if (rMag < body.radius * 0.99) {
          points.push(cur.r.slice());
          pointTimes.push(t);
          pointStates.push({ r: cur.r.slice(), v: cur.v.slice() });
          return { points, pointTimes, pointStates, minMoonDist, closestTime, closestPoint, burnMarkers, hitBody: true };
        }
        if (useMoon) {
          const msNow = getMoonState(t, moonInitPhase);
          const dM = vecNorm(vecSub(cur.r, msNow.r));
          if (dM < minMoonDist) {
            minMoonDist = dM;
            closestTime = t;
            closestPoint = cur.r.slice();
          }
          if (dM < MOON_SYSTEM.radius * 0.99) {
            points.push(cur.r.slice());
            pointTimes.push(t);
            pointStates.push({ r: cur.r.slice(), v: cur.v.slice() });
            return { points, pointTimes, pointStates, minMoonDist, closestTime, closestPoint, burnMarkers, hitMoon: true };
          }
        }
      }
      points.push(cur.r.slice());
      pointTimes.push(t);
      pointStates.push({ r: cur.r.slice(), v: cur.v.slice() });
    }
    return { points, pointTimes, pointStates, minMoonDist, closestTime, closestPoint, burnMarkers, hitBody: false, hitMoon: false };
  }

  /**
   * Convierte posición ECI a latitud y longitud (grados) dado el ángulo sideral gmst (rad)
   */
  function eciToLatLon(r, gmst) {
    const x = r[0], y = r[1], z = r[2];
    const rMag = Math.sqrt(x * x + y * y + z * z);
    const lat = Math.asin(Math.max(-1, Math.min(1, z / Math.max(rMag, 1e-9)))) * RAD2DEG;
    let lon = (Math.atan2(y, x) - gmst) * RAD2DEG;
    lon = ((lon + 180) % 360 + 360) % 360 - 180;
    return { lat, lon };
  }

  /**
   * Muestrea puntos 3D de la órbita osculadora completa para su renderizado
   */
  function sampleOrbitPoints(coe, mu, segments) {
    const n = segments || 180;
    const pts = [];
    if (coe.e < 0.999 && coe.a > 0 && isFinite(coe.a)) {
      for (let k = 0; k <= n; k++) {
        const nuDeg = (k / n) * 360;
        const rv = coeToRV(coe.a, coe.e, coe.i, coe.raan, coe.argp, nuDeg, mu);
        pts.push(rv.r);
      }
    } else {
      // Órbita parabólica / hiperbólica: muestrear arco visible cercano
      const maxNu = Math.min(140, Math.acos(-1 / Math.max(coe.e, 1.01)) * RAD2DEG * 0.92);
      for (let k = 0; k <= n; k++) {
        const nuDeg = -maxNu + (k / n) * (2 * maxNu);
        const p = Math.abs(coe.a * (1 - coe.e * coe.e));
        if (p < 1) continue;
        const nuRad = nuDeg * DEG2RAD;
        const rMag = p / (1 + coe.e * Math.cos(nuRad));
        if (rMag > 0 && isFinite(rMag) && rMag < 1e8) {
          const rv = coeToRV(coe.a, coe.e, coe.i, coe.raan, coe.argp, nuDeg, mu);
          pts.push(rv.r);
        }
      }
    }
    return pts;
  }

  global.OrbitalPhysics = {
    DEG2RAD,
    RAD2DEG,
    TWO_PI,
    BODIES,
    MOON_SYSTEM,
    getMoonState,
    vecAdd,
    vecSub,
    vecDot,
    vecNorm,
    vecScale,
    solveKepler,
    coeToRV,
    rvToCOE,
    propagateKepler,
    propagateRK4,
    computeHohmann,
    applyImpulsiveBurn,
    applyRelativeBurn,
    predictTrajectory,
    eciToLatLon,
    sampleOrbitPoints
  };
})(window);
