/* Vinyl Vault Web - Motor de efectos de temporada / eventos especiales
 *
 * Cómo añadir un efecto nuevo (ej. Halloween):
 *   1. Escribe una función createXxx(ctx, w, h, opts) que devuelva { step(dt, t) } y dibuje en ctx.
 *   2. Regístrala en EFFECTS con su rango de fechas: { id:'halloween', from:[10,24], to:[11,1], create: createXxx }
 *   Los rangos aceptan cruce de año (ej. from:[12,1], to:[1,31]).
 *
 * Zonas (dónde se pinta el efecto):
 *   'sidebar-footer' -> sobre el cuadro inferior izquierdo (con capa de nieve acumulada encima)
 *   'panel-full'     -> cubre todo el elemento anfitrión (Wrapped, panel Sonando ahora, etc.)
 *
 * Depuración (consola del navegador):
 *   localStorage.vv_fx_force = 'snow'   -> fuerza un efecto fuera de temporada
 *   localStorage.vv_fx_off = '1'        -> desactiva todos los efectos
 */
(function () {
  'use strict';

  const ZONES = {
    'sidebar-footer': { cap: true, height: 86, density: 2300, maxFlakes: 70 },
    'panel-full':     { cap: false, height: 0,  density: 5200, maxFlakes: 60 }
  };

  /* ---------- Efecto: nieve navideña ---------- */
  function createSnow(ctx, w, h, opts) {
    const n = Math.max(14, Math.min(opts.maxFlakes, Math.round((w * h) / opts.density)));
    const flakes = [];
    const capBase = opts.cap ? 5 : 0;
    for (let i = 0; i < n; i++) flakes.push(newFlake(true));

    function newFlake(randomY) {
      const r = Math.random();
      return {
        x: Math.random() * w,
        y: randomY ? Math.random() * h : -6 - Math.random() * 20,
        s: 0.7 + r * 2.1,                 // radio
        v: 10 + r * 26,                   // velocidad px/s
        a: 0.35 + Math.random() * 0.55,   // opacidad
        ph: Math.random() * Math.PI * 2,  // fase del balanceo
        sw: 6 + Math.random() * 14        // amplitud del balanceo
      };
    }

    function drawCap(light) {
      if (!opts.cap) return;
      const baseY = h - 1;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 2) {
        const bump = 2.6 + Math.sin(x * 0.085) * 1.5 + Math.sin(x * 0.21 + 1.3) * 1.0 + Math.sin(x * 0.037 + 0.4) * 1.4;
        ctx.lineTo(x, baseY - capBase * 0.5 - Math.max(0.8, bump));
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      const g = ctx.createLinearGradient(0, h - 12, 0, h);
      g.addColorStop(0, light ? '#ffffff' : '#f4f8ff');
      g.addColorStop(1, light ? '#bcd3ee' : '#c8d9ee');
      ctx.fillStyle = g;
      ctx.shadowColor = light ? 'rgba(100,150,210,0.55)' : 'rgba(190,215,245,0.45)';
      ctx.shadowBlur = 6;
      ctx.fill();
      ctx.restore();
    }

    return {
      step(dt, t) {
        ctx.clearRect(0, 0, w, h);
        const light = opts.zone === 'sidebar-footer' && document.body.classList.contains('light');
        const rgb = light ? '110,150,205' : '255,255,255';
        const floor = h - (opts.cap ? 7 : 0);
        for (const f of flakes) {
          f.y += f.v * dt;
          f.x += Math.sin(t * 0.9 + f.ph) * f.sw * dt * 0.6;
          if (f.y > floor + 4 || f.x < -10 || f.x > w + 10) {
            Object.assign(f, newFlake(false));
            continue;
          }
          let alpha = f.a;
          const fade = floor - f.y;
          if (fade < 10) alpha *= Math.max(0, fade / 10);   // se funde al posarse
          if (f.y < 8) alpha *= Math.max(0, (f.y + 6) / 14); // aparece suave arriba
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.s, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${rgb},${alpha.toFixed(3)})`;
          ctx.fill();
        }
        drawCap(light);
      }
    };
  }

  /* ---------- Registro de efectos por fecha ---------- */
  const EFFECTS = [
    { id: 'snow', name: 'Nieve navideña', from: [12, 1], to: [1, 31], create: createSnow }
    // { id: 'halloween', name: 'Halloween', from: [10, 24], to: [11, 1], create: createHalloween },
    // { id: 'valentine', name: 'San Valentín', from: [2, 10], to: [2, 14], create: createHearts },
  ];

  function inRange(date, from, to) {
    const md = (date.getMonth() + 1) * 100 + date.getDate();
    const a = from[0] * 100 + from[1];
    const b = to[0] * 100 + to[1];
    return a <= b ? (md >= a && md <= b) : (md >= a || md <= b);
  }

  function activeEffect(date) {
    try {
      if (localStorage.getItem('vv_fx_off') === '1') return null;
      const force = localStorage.getItem('vv_fx_force');
      if (force) {
        const f = EFFECTS.find(e => e.id === force);
        if (f) return f;
      }
    } catch (_) { /* localStorage no disponible */ }
    const d = date || new Date();
    return EFFECTS.find(e => inRange(d, e.from, e.to)) || null;
  }

  /* ---------- Instancias de canvas ---------- */
  const instances = new Set();
  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function attach(host, zoneName) {
    if (!host) return null;
    const old = host.querySelector(':scope > canvas[data-vv-fx]');
    if (old) { old.__vvStop && old.__vvStop(); old.remove(); }
    const effect = activeEffect();
    const zone = ZONES[zoneName] || ZONES['panel-full'];
    if (!effect) return null;

    const canvas = document.createElement('canvas');
    canvas.setAttribute('data-vv-fx', effect.id);
    canvas.setAttribute('aria-hidden', 'true');
    canvas.className = 'vv-fx-canvas vv-fx-' + zoneName;
    host.appendChild(canvas);

    const inst = { canvas, host, zoneName, zone, effect, runner: null, raf: 0, last: 0, w: 0, h: 0, stopped: false };
    canvas.__vvStop = () => stop(inst);

    function resize() {
      const rect = canvas.getBoundingClientRect();
      const w = Math.round(rect.width), h = Math.round(rect.height);
      if (w < 8 || h < 8) { inst.runner = null; return; }
      if (w === inst.w && h === inst.h && inst.runner) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      inst.w = w; inst.h = h;
      inst.runner = effect.create(ctx, w, h, { cap: zone.cap, density: zone.density, maxFlakes: zone.maxFlakes, zone: zoneName });
      if (reducedMotion && inst.runner) inst.runner.step(0, 0);
    }

    function loop(ts) {
      if (inst.stopped) return;
      if (!canvas.isConnected) { stop(inst); return; }
      inst.raf = requestAnimationFrame(loop);
      if (document.hidden || reducedMotion) { inst.last = ts; return; }
      if (!inst.runner) { resize(); inst.last = ts; return; }
      const dt = Math.min(0.05, Math.max(0, (ts - (inst.last || ts)) / 1000));
      inst.last = ts;
      inst.runner.step(dt, ts / 1000);
    }

    if (typeof ResizeObserver !== 'undefined') {
      inst.ro = new ResizeObserver(() => resize());
      inst.ro.observe(canvas);
    }
    resize();
    instances.add(inst);
    inst.raf = requestAnimationFrame(loop);
    return inst;
  }

  function stop(inst) {
    inst.stopped = true;
    cancelAnimationFrame(inst.raf);
    if (inst.ro) inst.ro.disconnect();
    instances.delete(inst);
  }

  function detachAll(host) {
    (host || document).querySelectorAll('canvas[data-vv-fx]').forEach(c => { c.__vvStop && c.__vvStop(); c.remove(); });
  }

  function attachDefaults() {
    document.querySelectorAll('.sb-footer').forEach(el => attach(el, 'sidebar-footer'));
  }

  /* Reevaluar cada hora por si cambia el día (p. ej. el 1 de dic a las 00:00 con la web abierta) */
  setInterval(() => {
    const eff = activeEffect();
    const has = document.querySelector('canvas[data-vv-fx]');
    if ((eff && !has) || (!eff && has)) { detachAll(); attachDefaults(); }
  }, 3600 * 1000);

  window.VVFx = { attach, detachAll, attachDefaults, activeEffect, effects: EFFECTS };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', attachDefaults);
  else attachDefaults();
})();
