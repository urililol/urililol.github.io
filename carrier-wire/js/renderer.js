import { SKY_THEMES } from './levels.js';
import { WORLD, getCarrierDeckState, getGlideslopeY, getLevelEntry, localToWorld } from './physics.js';

export class GameRenderer {
  constructor(canvas, onThunder = null) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onThunder = onThunder;
    this.width = 1280;
    this.height = 720;
    this.dpr = 1;

    // Interactive HUD control button rects (in CSS pixels)
    this.buttonBounds = {
      up: { x: 0, y: 0, w: 0, h: 0 },
      down: { x: 0, y: 0, w: 0, h: 0 },
      left: { x: 0, y: 0, w: 0, h: 0 },
      right: { x: 0, y: 0, w: 0, h: 0 },
    };

    this.stars = this._createStars(150);
    this.fogPuffs = this._createFogPuffs(48);
    this.clouds = this._createClouds(14);
    this.rainDrops = this._createRain(125);
    this.grainPattern = this._createGrainCanvas();
    this.moonCanvas = document.createElement('canvas');
    this.moonCanvas.width = 96;
    this.moonCanvas.height = 96;

    this.lightningAlpha = 0;
    this.lightningBolt = null;
    this.nextLightningTime = 2.8;

    this.particles = [];
    this.vaporTrail = [];
    this.screenShake = 0;
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
  }

  clearEffects() {
    this.particles.length = 0;
    this.vaporTrail.length = 0;
    this.screenShake = 0;
  }

  addShake(amount) {
    this.screenShake = Math.max(this.screenShake, amount);
  }

  spawnSparks(wx, wy, count = 24, dirX = -1, speedScale = 1) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.random() - 0.5) * 1.4 + (dirX < 0 ? Math.PI : 0) + Math.random() * 0.45;
      const speed = (18 + Math.random() * 48) * speedScale;
      this.particles.push({
        kind: 'spark',
        x: wx + (Math.random() - 0.5) * 3,
        y: wy + (Math.random() - 0.5) * 2,
        vx: Math.cos(angle) * speed,
        vy: Math.abs(Math.sin(angle)) * speed * 0.7 + 4 + Math.random() * 14,
        life: 0.35 + Math.random() * 0.55,
        maxLife: 0.9,
        size: 1.2 + Math.random() * 1.8,
        color: Math.random() > 0.3 ? '#ffd88a' : '#ffffff',
      });
    }
  }

  spawnSmoke(wx, wy, count = 12, color = 'rgba(205, 225, 235, 0.55)') {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        kind: 'smoke',
        x: wx + (Math.random() - 0.5) * 6,
        y: wy + Math.random() * 2,
        vx: -10 - Math.random() * 16,
        vy: 3 + Math.random() * 9,
        life: 0.7 + Math.random() * 0.9,
        maxLife: 1.6,
        size: 4 + Math.random() * 6,
        color,
      });
    }
  }

  spawnExplosion(wx, wy, isSplash = false) {
    this.addShake(isSplash ? 8 : 13);
    if (isSplash) {
      for (let i = 0; i < 42; i++) {
        const spread = (Math.random() - 0.5) * 26;
        this.particles.push({
          kind: 'smoke',
          x: wx + (Math.random() - 0.5) * 12,
          y: wy,
          vx: spread,
          vy: 18 + Math.random() * 44,
          life: 0.8 + Math.random() * 1.1,
          maxLife: 1.9,
          size: 5 + Math.random() * 9,
          color: 'rgba(180, 225, 238, 0.65)',
        });
      }
      this.spawnSparks(wx, wy + 2, 18, -1, 0.7);
      return;
    }

    for (let i = 0; i < 28; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 8 + Math.random() * 32;
      this.particles.push({
        kind: 'fire',
        x: wx + (Math.random() - 0.5) * 8,
        y: wy + (Math.random() - 0.5) * 6,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd + 10,
        life: 0.35 + Math.random() * 0.55,
        maxLife: 0.9,
        size: 6 + Math.random() * 11,
        color: Math.random() > 0.45 ? '#ff8b3d' : '#fff0b3',
      });
    }
    this.spawnSparks(wx, wy, 44, -1, 1.35);
    this.spawnSmoke(wx, wy + 4, 22, 'rgba(38, 46, 54, 0.72)');
  }

  _buildLightningBolt() {
    const startX = 0.22 + Math.random() * 0.62;
    const pts = [{ x: startX, y: 0 }];
    let cx = startX;
    let cy = 0;
    const steps = 8;
    for (let i = 1; i <= steps; i++) {
      cx += (Math.random() - 0.5) * 0.06;
      cy = i / steps;
      pts.push({ x: cx, y: cy });
    }
    const branchIdx = 2 + Math.floor(Math.random() * 3);
    const branch = [pts[branchIdx]];
    let bx = pts[branchIdx].x;
    let by = pts[branchIdx].y;
    for (let i = 0; i < 3; i++) {
      bx += (Math.random() > 0.5 ? 1 : -1) * (0.02 + Math.random() * 0.03);
      by += 0.1;
      branch.push({ x: bx, y: by });
    }
    return { pts, branch };
  }

  updateEffects(dt, time, sortieTime, level, jet, phase) {
    this.screenShake = Math.max(0, this.screenShake - dt * 24);

    // Subtle cockpit buffet camera micro-shake during strong airframe turbulence
    if (jet && jet.alive && phase === 'FLYING' && jet.caughtWireIndex < 0 && jet.turbulenceIntensity > 0.45) {
      this.screenShake = Math.max(this.screenShake, (jet.turbulenceIntensity - 0.35) * 3.8);
    }

    const theme = SKY_THEMES[level.theme] || SKY_THEMES.midnight;
    // Forked lightning flashes & thunder audio callback
    if (theme.lightning) {
      this.lightningAlpha = Math.max(0, this.lightningAlpha - dt * 2.6);
      if (time >= this.nextLightningTime) {
        this.lightningAlpha = 0.42 + Math.random() * 0.28;
        this.lightningBolt = this._buildLightningBolt();
        this.nextLightningTime = time + 2.8 + Math.random() * 5.2;
        if (this.onThunder) this.onThunder();
      }
    } else {
      this.lightningAlpha = 0;
      this.lightningBolt = null;
    }

    // Catapult deck steam wisps on cold/fog levels
    if (level.steamDeck && Math.random() < 0.22) {
      const deck = getCarrierDeckState(level, time, sortieTime);
      const sx = deck.bowX - 24 - Math.random() * 48;
      const sy = deck.deckYAt(sx) + 1;
      this.particles.push({
        kind: 'smoke',
        x: sx,
        y: sy,
        vx: (level.windX || -2) * 0.8 - 2,
        vy: 5 + Math.random() * 5,
        life: 1.2 + Math.random() * 0.8,
        maxLife: 2.0,
        size: 3.5 + Math.random() * 4.5,
        color: 'rgba(200, 232, 240, 0.22)',
      });
    }

    // Continuous hook sparks during wire arrest or rolling across deck before catching a wire
    if (jet && ((jet.caughtWireIndex >= 0 && jet.airspeedKts > 6) || (jet.onDeck && !jet.bolter && jet.alive))) {
      const hookTip = localToWorld(jet, -16.5, -10.5);
      if (Math.random() < 0.78) {
        this.spawnSparks(hookTip.x, hookTip.y + 1, 2, -1, 0.65);
      }
      if (Math.random() < 0.42) {
        const wheel = localToWorld(jet, -2, -7.0);
        this.spawnSmoke(wheel.x, wheel.y, 1, 'rgba(210, 230, 238, 0.35)');
      }
    }

    // Trailing dark smoke from a damaged/lost port engine (single-engine or mid-flight failure)
    if (
      jet &&
      jet.alive &&
      phase === 'FLYING' &&
      jet.enginesActive &&
      !jet.enginesActive[0] &&
      jet.enginesActive[1] &&
      jet.x > 0 &&
      Math.random() < 0.34
    ) {
      const nozzle = localToWorld(jet, -21, 0);
      this.particles.push({
        kind: 'smoke',
        x: nozzle.x,
        y: nozzle.y,
        vx: (jet.vx || 40) * 0.15 - 12,
        vy: 1.5 + Math.random() * 4,
        life: 0.65 + Math.random() * 0.45,
        maxLife: 1.1,
        size: 2.8 + Math.random() * 3.5,
        color: 'rgba(34, 42, 50, 0.56)',
      });
    }

    // High-AoA wingtip condensation vapor trail
    if (jet && jet.alive && phase === 'FLYING' && jet.aoaDeg > 12.5 && jet.x > 0) {
      const tip = localToWorld(jet, -6, 1.5);
      this.vaporTrail.push({
        x: tip.x,
        y: tip.y,
        alpha: Math.min(0.45, (jet.aoaDeg - 12.5) * 0.048),
        life: 0.7,
      });
    }
    for (let i = this.vaporTrail.length - 1; i >= 0; i--) {
      const v = this.vaporTrail[i];
      v.life -= dt;
      v.x -= 4 * dt;
      if (v.life <= 0) this.vaporTrail.splice(i, 1);
    }

    // Step particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'spark') {
        p.vy -= 32 * dt;
      } else if (p.kind === 'smoke') {
        p.vx *= 1 - 0.8 * dt;
        p.size += 7.5 * dt;
      } else if (p.kind === 'fire') {
        p.vx *= 1 - 1.5 * dt;
        p.vy += 4 * dt;
        p.size += 5 * dt;
      }
    }
  }

  _getTransform() {
    const w = this.width;
    const h = this.height;
    const hudH = w < 720 ? 92 : 106;
    const horizonY = Math.min(h - hudH - 52, Math.max(h * 0.68, h - hudH - 96));

    const scaleX = w / WORLD.WIDTH;
    const scaleY = (horizonY - 20) / 345;
    const scale = Math.min(scaleX, scaleY * 1.18);
    const offsetX = (w - WORLD.WIDTH * scale) * 0.5;

    const shakeX = this.screenShake > 0 ? (Math.random() - 0.5) * this.screenShake : 0;
    const shakeY = this.screenShake > 0 ? (Math.random() - 0.5) * this.screenShake : 0;

    return {
      w,
      h,
      hudH,
      horizonY,
      scale,
      offsetX: offsetX + shakeX,
      baseY: horizonY + shakeY,
      wx: (x) => offsetX + shakeX + x * scale,
      wy: (y) => horizonY + shakeY - y * scale,
    };
  }

  // Compute live blind-fog opacity: opaque when jet is high/far, progressively clearing as jet descends!
  _computeBlindFogAlpha(level, jet, phase, deck) {
    if (!level.blindFog) return 0;
    if (phase === 'VICTORY' || phase === 'CAMPAIGN_DONE') return 0.12;
    if (phase === 'TITLE') return level.blindFog * 0.82;

    if (!jet) return level.blindFog;
    const alt = Math.max(0, jet.y - deck.deckYAt(deck.centerX));
    const dist = Math.max(0, deck.sternX - jet.x);
    // Altitude factor: 1.0 above 135m, clears smoothly down to 0.08 near deck (<38m)
    const altFactor = Math.max(0, Math.min(1, (alt - 32) / 108));
    // Distance factor: 1.0 beyond 380m, clears smoothly below 140m
    const distFactor = Math.max(0, Math.min(1, (dist - 110) / 290));
    const baseOpacity = level.blindFog * Math.max(0.06, Math.min(1, altFactor * 0.62 + distFactor * 0.48));
    // Lightning strike momentarily cuts through fog to flash-reveal the carrier!
    return Math.max(0.05, baseOpacity - this.lightningAlpha * 0.52);
  }

  render(state) {
    const { level, jet, hazards, phase, time, sortieTime, countdownLeft } = state;
    const theme = SKY_THEMES[level.theme] || SKY_THEMES.midnight;
    const ctx = this.ctx;
    const tr = this._getTransform();
    const deck = getCarrierDeckState(level, time, sortieTime);
    const isVictoryLight = phase === 'VICTORY' || (jet && jet.caughtWireIndex >= 0);
    const blindAlpha = this._computeBlindFogAlpha(level, jet, phase, deck);

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // 1. Sky gradient + forked lightning
    this._drawSky(ctx, tr, theme);
    this._drawLightningBolt(ctx, tr);

    // 2. Stars, Moon & Silky Volumetric Clouds
    this._drawStars(ctx, tr, theme, time);
    this._drawMoon(ctx, tr, theme);
    this._drawClouds(ctx, tr, theme, time);

    // 3. Ocean Horizon, Storm Swell Waves & Moonlight Shimmer
    this._drawOcean(ctx, tr, theme, level, time);

    // 4. Distant Escort Silhouette
    this._drawEscortShip(ctx, tr);

    // 5. Level 1 Glowing Cyan Holographic Glideslope Guide
    if (level.showGuide && (phase === 'TITLE' || phase === 'COUNTDOWN' || phase === 'FLYING')) {
      this._drawHologramGuide(ctx, tr, deck, phase, jet, time);
    }

    // 6. Carrier Sea Wake (when steaming/surging) + Aircraft Carrier Hull/Deck
    this._drawCarrierWake(ctx, tr, deck, level, time);
    this._drawCarrierBody(ctx, tr, deck, level, jet, time);

    // 7. Dynamic Blind-Fog Veil (hides carrier hull at altitude, clears as you descend!)
    if (blindAlpha > 0.02) {
      this._drawBlindFogVeil(ctx, tr, theme, blindAlpha, time);
    }

    // 8. Piercing Carrier Lights rendered ABOVE blind fog (Red->Green Beacon & Optical Ball halo!)
    this._drawCarrierPiercingLights(ctx, tr, deck, jet, phase, isVictoryLight, blindAlpha, time);

    // 8.5 Combat & Airspace Hazards (Patrol Chopper, AAA Flak, Incoming Missiles)
    if (hazards) {
      this._drawHazards(ctx, tr, hazards, phase, time);
    }

    // 9. Vapor Trail & Elastic Arrestor Cable
    this._drawVaporTrail(ctx, tr);
    if (jet && jet.caughtWireIndex >= 0) {
      this._drawStretchedWire(ctx, tr, jet);
    }

    // 10. Fighter Jet
    if (jet && jet.alive && phase !== 'TITLE') {
      this._drawFighter(ctx, tr, jet, time);
    }

    // 11. Particles (sparks, tire smoke, deck steam, fireball, splash)
    this._drawParticles(ctx, tr);

    // 12. Volumetric Rolling Marine Fog (foreground atmospheric depth)
    this._drawRollingFog(ctx, tr, theme, time);

    // 13. Wind & Rain Streaks
    this._drawWeather(ctx, tr, theme, level, time);

    // 14. Optical Lens Flare, Vignette & Film Grain
    this._drawPostFX(ctx, tr, isVictoryLight, deck);

    // 15. Edge-Anchored Entry Countdown Indicator + Level Brief Banner
    if (phase === 'COUNTDOWN' || (phase === 'FLYING' && state.goBannerAlpha > 0.01)) {
      this._drawEntryCountdown(ctx, tr, level, jet, phase, countdownLeft, state.goBannerAlpha);
    }

    // 16. Bottom SpaceX / Mechazilla Broadcast Telemetry HUD (with Thrust + 4-key pad)
    this._drawTelemetryHUD(ctx, tr, state);

    ctx.restore();
  }

  _drawSky(ctx, tr, theme) {
    const grad = ctx.createLinearGradient(0, 0, 0, tr.horizonY);
    grad.addColorStop(0, theme.skyTop);
    grad.addColorStop(0.55, theme.skyMid);
    grad.addColorStop(1, theme.skyHorizon);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, tr.w, tr.horizonY + 2);

    const haze = ctx.createLinearGradient(0, tr.horizonY - 90, 0, tr.horizonY + 6);
    haze.addColorStop(0, 'rgba(200, 245, 255, 0)');
    haze.addColorStop(1, 'rgba(180, 235, 240, 0.14)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, tr.horizonY - 90, tr.w, 96);

    if (this.lightningAlpha > 0.01) {
      ctx.fillStyle = `rgba(210, 242, 255, ${(this.lightningAlpha * 0.72).toFixed(3)})`;
      ctx.fillRect(0, 0, tr.w, tr.horizonY);
    }
  }

  _drawLightningBolt(ctx, tr) {
    if (!this.lightningBolt || this.lightningAlpha < 0.06) return;
    const { pts, branch } = this.lightningBolt;
    ctx.save();
    ctx.strokeStyle = `rgba(235, 250, 255, ${Math.min(1, this.lightningAlpha * 2.1).toFixed(3)})`;
    ctx.shadowColor = 'rgba(140, 225, 255, 0.95)';
    ctx.shadowBlur = 18;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    pts.forEach((p, idx) => {
      const px = p.x * tr.w;
      const py = p.y * tr.horizonY * 0.96;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    ctx.lineWidth = 1.3;
    ctx.beginPath();
    branch.forEach((p, idx) => {
      const px = p.x * tr.w;
      const py = p.y * tr.horizonY * 0.96;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.restore();
  }

  _drawStars(ctx, tr, theme, time) {
    if (theme.stars <= 0.02) return;
    ctx.save();
    for (const s of this.stars) {
      const sy = s.y * tr.horizonY * 0.85;
      const horizonFade = Math.max(0, 1 - sy / (tr.horizonY * 0.85));
      const twinkle = 0.65 + 0.35 * Math.sin(time * s.speed + s.phase);
      const alpha = theme.stars * s.alpha * horizonFade * twinkle;
      if (alpha < 0.03) continue;
      ctx.fillStyle = `rgba(220, 242, 255, ${alpha.toFixed(3)})`;
      ctx.fillRect(s.x * tr.w, sy, s.r, s.r);
    }
    ctx.restore();
  }

  _drawMoon(ctx, tr, theme) {
    if (theme.moonAlpha <= 0.02) return;
    const mx = theme.moonPos[0] * tr.w;
    const my = theme.moonPos[1] * tr.horizonY;
    const r = Math.max(12, Math.min(20, tr.w * 0.016));

    ctx.save();
    const halo = ctx.createRadialGradient(mx, my, r * 0.4, mx, my, r * 4.8);
    halo.addColorStop(0, `rgba(215, 240, 250, ${0.28 * theme.moonAlpha})`);
    halo.addColorStop(0.45, `rgba(140, 200, 225, ${0.09 * theme.moonAlpha})`);
    halo.addColorStop(1, 'rgba(100, 180, 210, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(mx, my, r * 4.8, 0, Math.PI * 2);
    ctx.fill();

    // True transparent crescent cut via offscreen canvas
    const mc = this.moonCanvas;
    const mctx = mc.getContext('2d');
    const mid = mc.width * 0.5;
    const mr = r * 1.6;
    mctx.clearRect(0, 0, mc.width, mc.height);

    const moonGrad = mctx.createRadialGradient(mid - mr * 0.3, mid - mr * 0.2, 2, mid, mid, mr * 1.1);
    moonGrad.addColorStop(0, `rgba(250, 252, 242, ${theme.moonAlpha})`);
    moonGrad.addColorStop(1, `rgba(176, 206, 216, ${theme.moonAlpha * 0.88})`);
    mctx.fillStyle = moonGrad;
    mctx.beginPath();
    mctx.arc(mid, mid, mr, 0, Math.PI * 2);
    mctx.fill();

    mctx.globalCompositeOperation = 'destination-out';
    mctx.fillStyle = 'rgba(0, 0, 0, 0.96)';
    mctx.beginPath();
    mctx.arc(mid + mr * (0.58 + theme.moonPhase * 0.46), mid + mr * 0.12, mr * 1.02, 0, Math.PI * 2);
    mctx.fill();
    mctx.globalCompositeOperation = 'source-over';

    ctx.drawImage(mc, mx - r * 1.875, my - r * 1.875, r * 3.75, r * 3.75);
    ctx.restore();
  }

  _drawClouds(ctx, tr, theme, time) {
    if (theme.cloudAlpha <= 0.02) return;
    ctx.save();
    for (const c of this.clouds) {
      const cx = ((c.x * tr.w + time * c.speed) % (tr.w + 460)) - 230;
      const cy = c.y * tr.horizonY * 0.72;
      const rx = c.rx * (tr.w / 1000);
      const ry = c.ry;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, ry / Math.max(1, rx));
      const grad = ctx.createRadialGradient(0, 0, rx * 0.05, 0, 0, rx);
      grad.addColorStop(0, `rgba(170, 218, 232, ${(theme.cloudAlpha * c.alpha * 0.72).toFixed(3)})`);
      grad.addColorStop(0.5, `rgba(135, 190, 210, ${(theme.cloudAlpha * c.alpha * 0.28).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(110, 170, 195, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  _drawOcean(ctx, tr, theme, level, time) {
    const grad = ctx.createLinearGradient(0, tr.horizonY, 0, tr.h);
    grad.addColorStop(0, theme.oceanTop);
    grad.addColorStop(0.45, theme.oceanBot);
    grad.addColorStop(1, '#010508');
    ctx.fillStyle = grad;
    ctx.fillRect(0, tr.horizonY, tr.w, tr.h - tr.horizonY);

    // Dynamic storm waves along ocean surface when swell is active
    const swell = level.swellAmp || 0;
    if (swell >= 1.5) {
      ctx.save();
      const waveAmp = Math.min(8, swell * 1.35);
      ctx.fillStyle = theme.oceanTop;
      ctx.beginPath();
      ctx.moveTo(0, tr.horizonY + 14);
      for (let x = 0; x <= tr.w; x += 24) {
        const y =
          tr.horizonY -
          Math.sin(x * 0.014 + time * 1.9) * waveAmp * 0.65 -
          Math.cos(x * 0.029 - time * 1.3) * waveAmp * 0.35;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(tr.w, tr.horizonY + 14);
      ctx.closePath();
      ctx.fill();

      // Subtle whitecap crest shimmer
      ctx.strokeStyle = 'rgba(185, 230, 240, 0.16)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let x = 0; x <= tr.w; x += 24) {
        const y =
          tr.horizonY -
          Math.sin(x * 0.014 + time * 1.9) * waveAmp * 0.65 -
          Math.cos(x * 0.029 - time * 1.3) * waveAmp * 0.35;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.fillStyle = 'rgba(0, 12, 18, 0.55)';
      ctx.fillRect(0, tr.horizonY, tr.w, 2);
    }

    // Subtle ocean shimmer lines
    ctx.save();
    ctx.strokeStyle = 'rgba(180, 235, 245, 0.09)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 16; i++) {
      const y = tr.horizonY + 6 + i * 5.2;
      const waveShift = Math.sin(time * 0.8 + i * 1.7) * 24;
      const segW = 45 + (i % 4) * 38;
      const x = (i * 197 + waveShift + tr.w) % (tr.w - segW);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + segW, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawEscortShip(ctx, tr) {
    const sx = tr.wx(510);
    const sy = tr.wy(1.5);
    const sc = tr.scale * 0.52;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.fillStyle = 'rgba(8, 22, 30, 0.52)';
    ctx.beginPath();
    ctx.moveTo(-42 * sc, 0);
    ctx.lineTo(-34 * sc, -9 * sc);
    ctx.lineTo(-14 * sc, -9 * sc);
    ctx.lineTo(-8 * sc, -19 * sc);
    ctx.lineTo(8 * sc, -19 * sc);
    ctx.lineTo(14 * sc, -11 * sc);
    ctx.lineTo(36 * sc, -10 * sc);
    ctx.lineTo(44 * sc, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(16, 36, 46, 0.65)';
    ctx.lineWidth = Math.max(1, 1.2 * sc);
    ctx.beginPath();
    ctx.moveTo(0, -19 * sc);
    ctx.lineTo(0, -34 * sc);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 85, 85, 0.45)';
    ctx.beginPath();
    ctx.arc(0, -34 * sc, Math.max(1.2, 1.8 * sc), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawHologramGuide(ctx, tr, deck, phase, jet, time) {
    let alpha = 0.85;
    if (phase === 'FLYING' && jet) {
      alpha = Math.max(0.18, Math.min(0.7, (deck.sternX - jet.x) / 480));
    }
    const pulse = 0.88 + 0.12 * Math.sin(time * 4.2);
    const a = alpha * pulse;

    const wire3X = deck.wiresX[2];
    const deckY3 = deck.deckYAt(wire3X);
    const startX = 52;
    const startY = getGlideslopeY(startX, deck);
    const endY = deckY3 + 6.8;

    ctx.save();
    const beamGrad = ctx.createLinearGradient(tr.wx(startX), tr.wy(startY), tr.wx(wire3X), tr.wy(endY));
    beamGrad.addColorStop(0, `rgba(40, 220, 255, ${0.06 * a})`);
    beamGrad.addColorStop(0.55, `rgba(80, 240, 255, ${0.22 * a})`);
    beamGrad.addColorStop(1, `rgba(130, 255, 255, ${0.42 * a})`);

    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(tr.wx(startX), tr.wy(startY + 14));
    ctx.lineTo(tr.wx(wire3X), tr.wy(endY + 7));
    ctx.lineTo(tr.wx(wire3X), tr.wy(endY - 5));
    ctx.lineTo(tr.wx(startX), tr.wy(startY - 14));
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = `rgba(140, 255, 255, ${0.62 * a})`;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.moveTo(tr.wx(startX), tr.wy(startY));
    ctx.lineTo(tr.wx(wire3X), tr.wy(endY));
    ctx.stroke();
    ctx.setLineDash([]);

    const tx = tr.wx(wire3X + 12);
    const ty = tr.wy(deckY3 + 12.5);
    ctx.translate(tx, ty);
    ctx.rotate(-0.08);
    ctx.shadowColor = 'rgba(70, 240, 255, 0.9)';
    ctx.shadowBlur = 16;
    ctx.fillStyle = `rgba(95, 245, 255, ${0.46 * a})`;
    ctx.strokeStyle = `rgba(200, 255, 255, ${0.88 * a})`;
    ctx.lineWidth = 1.4;
    this._traceFighterPath(ctx, tr.scale);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  _drawCarrierWake(ctx, tr, deck, level, time) {
    if (!level.carrierSpeedX && !level.carrierSurgeAmp) return;
    const sternPx = tr.wx(deck.sternX + 16);
    const waterY = tr.wy(0.5);
    const wakeLen = (75 + Math.abs(deck.carrierVx) * 6) * tr.scale;

    ctx.save();
    const grad = ctx.createLinearGradient(sternPx, waterY, sternPx - wakeLen, waterY);
    grad.addColorStop(0, 'rgba(185, 232, 245, 0.34)');
    grad.addColorStop(0.5, 'rgba(130, 200, 220, 0.14)');
    grad.addColorStop(1, 'rgba(100, 180, 200, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(sternPx, waterY - 1.5);
    ctx.lineTo(sternPx - wakeLen, waterY - 4 + Math.sin(time * 4) * 1.5);
    ctx.lineTo(sternPx - wakeLen, waterY + 6 + Math.cos(time * 3.5) * 1.5);
    ctx.lineTo(sternPx, waterY + 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  _drawCarrierBody(ctx, tr, deck, level, jet, time) {
    const cx = tr.wx(deck.centerX);
    const cy = tr.wy(WORLD.DECK_BASE_Y + deck.heave);
    const sc = tr.scale;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-deck.pitchRad);

    const sternL = WORLD.STERN_REL_X * sc;
    const bowR = WORLD.BOW_REL_X * sc;
    const deckY = 0;
    const hullBottom = (WORLD.DECK_BASE_Y + 12) * sc;

    // 1. Main Carrier Hull Silhouette
    const hullGrad = ctx.createLinearGradient(0, deckY, 0, hullBottom);
    hullGrad.addColorStop(0, '#18242e');
    hullGrad.addColorStop(0.32, '#0d151c');
    hullGrad.addColorStop(1, '#04080c');
    ctx.fillStyle = hullGrad;
    ctx.beginPath();
    ctx.moveTo(sternL, deckY);
    ctx.lineTo(bowR, deckY);
    ctx.lineTo(bowR - 14 * sc, deckY + 10 * sc);
    ctx.lineTo(bowR - 22 * sc, hullBottom);
    ctx.lineTo(sternL + 18 * sc, hullBottom);
    ctx.lineTo(sternL + 12 * sc, deckY + 11 * sc);
    ctx.lineTo(sternL, deckY + 4 * sc);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(130, 175, 195, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(sternL + 8 * sc, deckY + 6 * sc);
    ctx.lineTo(bowR - 14 * sc, deckY + 6 * sc);
    ctx.stroke();

    // Stern ramp warning edge
    if (!level.deckBlackout) {
      ctx.fillStyle = 'rgba(255, 80, 70, 0.72)';
      ctx.fillRect(sternL - 1.5, deckY, 3, 4 * sc);
    }

    // 2. Island Superstructure
    const islX = WORLD.ISLAND_REL_X * sc;
    const islW = WORLD.ISLAND_W * sc;
    const islH = (WORLD.ISLAND_TOP_Y - WORLD.DECK_BASE_Y) * sc;

    const islGrad = ctx.createLinearGradient(islX, -islH, islX + islW, 0);
    islGrad.addColorStop(0, '#1e2c36');
    islGrad.addColorStop(1, '#091016');
    ctx.fillStyle = islGrad;
    ctx.beginPath();
    ctx.moveTo(islX, deckY);
    ctx.lineTo(islX + 4 * sc, -islH * 0.78);
    ctx.lineTo(islX + 12 * sc, -islH);
    ctx.lineTo(islX + islW - 8 * sc, -islH);
    ctx.lineTo(islX + islW, -islH * 0.55);
    ctx.lineTo(islX + islW + 4 * sc, deckY);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(155, 200, 215, 0.18)';
    ctx.stroke();

    if (!level.deckBlackout) {
      ctx.fillStyle = 'rgba(255, 198, 120, 0.45)';
      ctx.fillRect(islX + 9 * sc, -islH * 0.72, islW * 0.48, Math.max(2, 2.8 * sc));
      ctx.fillStyle = 'rgba(150, 235, 255, 0.25)';
      ctx.fillRect(islX + 12 * sc, -islH * 0.46, islW * 0.35, Math.max(1.5, 2 * sc));
    }

    // 3. Lattice Radar Mast
    const mastX = WORLD.MAST_REL_X * sc;
    const mastBaseY = -islH;
    const mastTopY = -(WORLD.MAST_TOP_Y - WORLD.DECK_BASE_Y) * sc;
    const mastW = 6.5 * sc;

    ctx.strokeStyle = 'rgba(30, 48, 58, 0.95)';
    ctx.lineWidth = Math.max(1, 1.3 * sc);
    ctx.beginPath();
    ctx.moveTo(mastX - mastW * 0.5, mastBaseY);
    ctx.lineTo(mastX - mastW * 0.28, mastTopY);
    ctx.moveTo(mastX + mastW * 0.5, mastBaseY);
    ctx.lineTo(mastX + mastW * 0.28, mastTopY);
    ctx.stroke();

    const rungs = 6;
    ctx.lineWidth = Math.max(0.75, 0.95 * sc);
    ctx.strokeStyle = 'rgba(90, 128, 145, 0.42)';
    for (let i = 0; i < rungs; i++) {
      const t0 = i / rungs;
      const t1 = (i + 1) / rungs;
      const y0 = mastBaseY + (mastTopY - mastBaseY) * t0;
      const y1 = mastBaseY + (mastTopY - mastBaseY) * t1;
      const hw0 = mastW * (0.5 - 0.22 * t0);
      const hw1 = mastW * (0.5 - 0.22 * t1);
      ctx.beginPath();
      ctx.moveTo(mastX - hw0, y0);
      ctx.lineTo(mastX + hw1, y1);
      ctx.moveTo(mastX + hw0, y0);
      ctx.lineTo(mastX - hw1, y1);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(120, 165, 182, 0.55)';
    ctx.beginPath();
    ctx.moveTo(mastX - 9 * sc, mastTopY + 9 * sc);
    ctx.lineTo(mastX + 9 * sc, mastTopY + 9 * sc);
    ctx.moveTo(mastX - 6 * sc, mastTopY + 17 * sc);
    ctx.lineTo(mastX + 6 * sc, mastTopY + 17 * sc);
    ctx.stroke();

    // 4. Flight Deck Surface, Clear Stern Threshold & Landing Zone Highlight
    ctx.fillStyle = '#334a58';
    ctx.fillRect(sternL, deckY - 1.8, bowR - sternL, 3.6);
    // Crisp lit top steel rim so the exact landing deck plane pops unmistakably
    ctx.fillStyle = level.deckBlackout ? 'rgba(120, 165, 185, 0.24)' : 'rgba(185, 228, 245, 0.72)';
    ctx.fillRect(sternL, deckY - 2.0, bowR - sternL, 1.3);

    const blackoutFlicker = level.deckBlackout ? (Math.sin(time * 13) > 0.93 ? 0.35 : 0.06) : 1.0;

    // Bright Stern Deck-Start Threshold Marker (shows exact edge where the deck begins!)
    if (blackoutFlicker > 0.05) {
      const threshGlow = ctx.createRadialGradient(sternL, deckY, 0.5, sternL, deckY, 13);
      threshGlow.addColorStop(0, `rgba(255, 190, 95, ${(0.85 * blackoutFlicker).toFixed(2)})`);
      threshGlow.addColorStop(1, 'rgba(255, 150, 60, 0)');
      ctx.fillStyle = threshGlow;
      ctx.beginPath();
      ctx.arc(sternL, deckY, 13, 0, Math.PI * 2);
      ctx.fill();

      // Vertical stern threshold bar + lip highlight
      ctx.fillStyle = `rgba(255, 220, 140, ${(0.95 * blackoutFlicker).toFixed(2)})`;
      ctx.fillRect(sternL - 1.5, deckY - 5.5, 3, 7.5);
    }

    // Glowing Catch-Zone Deck Strip spanning ONLY operational arrestor wires!
    const brokenWires = level.brokenWires || [];
    const wirePad = WORLD.WIRE_HIT_HALF_X || 4;
    const activeWires = WORLD.WIRES_REL_X.filter((_, idx) => !brokenWires.includes(idx));
    if (blackoutFlicker > 0.05 && activeWires.length > 0) {
      for (const relX of activeWires) {
        const segStart = (relX - wirePad) * sc;
        const segEnd = (relX + wirePad) * sc;
        const zoneGrad = ctx.createLinearGradient(0, deckY - 9, 0, deckY + 2);
        zoneGrad.addColorStop(0, 'rgba(90, 248, 255, 0)');
        zoneGrad.addColorStop(1, `rgba(95, 248, 255, ${(0.28 * blackoutFlicker).toFixed(2)})`);
        ctx.fillStyle = zoneGrad;
        ctx.fillRect(segStart, deckY - 9, segEnd - segStart, 10);

        ctx.fillStyle = `rgba(120, 252, 255, ${(0.72 * blackoutFlicker).toFixed(2)})`;
        ctx.fillRect(segStart, deckY - 2.3, segEnd - segStart, 1.8);
      }
    }

    // Runway edge lights along deck
    for (let rx = WORLD.STERN_REL_X + 10; rx < WORLD.BOW_REL_X - 8; rx += 18) {
      const lx = rx * sc;
      const isWireZone = activeWires.some((wx) => rx >= wx - wirePad && rx <= wx + wirePad);
      const a = (isWireZone ? 0.82 : 0.45) * blackoutFlicker;
      if (a < 0.05) continue;
      ctx.fillStyle = isWireZone ? `rgba(130, 250, 255, ${a})` : `rgba(255, 212, 140, ${a})`;
      ctx.beginPath();
      ctx.arc(lx, deckY - 0.5, isWireZone ? 1.9 : 1.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // 5. The 4 Arrestor Wire Markers (clearly raised & glowing, broken wires marked red ✕!)
    for (let i = 0; i < WORLD.WIRES_REL_X.length; i++) {
      const wx = WORLD.WIRES_REL_X[i] * sc;
      const isBroken = brokenWires.includes(i);
      const isCaught = jet && jet.caughtWireIndex === i;
      const isIdeal = i === 2;
      const vis = isCaught ? 1 : blackoutFlicker;

      if (isBroken) {
        const blink = 0.55 + 0.45 * Math.sin(time * 7 + i);
        ctx.fillStyle = `rgba(255, 72, 72, ${(0.75 * blink).toFixed(2)})`;
        ctx.fillRect(wx - 1.5, deckY - 3.6, 3.0, 3.8);
        // Crisp red X above broken cable
        ctx.strokeStyle = `rgba(255, 92, 92, ${(0.92 * blink).toFixed(2)})`;
        ctx.lineWidth = 1.4;
        const xy = deckY - 9.5;
        ctx.beginPath();
        ctx.moveTo(wx - 3.2, xy - 3.2);
        ctx.lineTo(wx + 3.2, xy + 3.2);
        ctx.moveTo(wx + 3.2, xy - 3.2);
        ctx.lineTo(wx - 3.2, xy + 3.2);
        ctx.stroke();
        continue;
      }

      if (vis < 0.08 && !isCaught) continue;

      ctx.fillStyle = isCaught
        ? '#7dffb3'
        : isIdeal
          ? `rgba(125, 255, 200, ${(0.98 * vis).toFixed(2)})`
          : `rgba(180, 248, 255, ${(0.82 * vis).toFixed(2)})`;
      ctx.fillRect(wx - 1.5, deckY - 5.2, 3.0, 5.4);

      const glowR = isCaught ? 14 : isIdeal ? 12 : 8;
      const g = ctx.createRadialGradient(wx, deckY - 2.5, 0.5, wx, deckY - 2.5, glowR);
      g.addColorStop(
        0,
        isCaught
          ? 'rgba(110, 255, 170, 0.85)'
          : isIdeal
            ? `rgba(120, 255, 210, ${(0.62 * vis).toFixed(2)})`
            : `rgba(120, 245, 255, ${(0.35 * vis).toFixed(2)})`
      );
      g.addColorStop(1, 'rgba(100, 245, 255, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(wx, deckY - 2.5, glowR, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  _drawBlindFogVeil(ctx, tr, theme, blindAlpha, time) {
    // Dense atmospheric soup blanketing the carrier until the jet descends close!
    const [vr, vg, vb] = theme.veilColor || [28, 54, 62];
    const veilTop = tr.horizonY - 220 * tr.scale;
    ctx.save();
    const grad = ctx.createLinearGradient(0, veilTop, 0, tr.h - tr.hudH);
    grad.addColorStop(0, `rgba(${vr}, ${vg}, ${vb}, 0)`);
    grad.addColorStop(0.28, `rgba(${vr}, ${vg}, ${vb}, ${(blindAlpha * 0.88).toFixed(3)})`);
    grad.addColorStop(0.75, `rgba(${vr}, ${vg}, ${vb}, ${(blindAlpha * 0.98).toFixed(3)})`);
    grad.addColorStop(1, `rgba(${vr}, ${vg}, ${vb}, ${(blindAlpha * 0.92).toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, veilTop, tr.w, tr.h - tr.hudH - veilTop);

    // Extra drifting soft mist clouds inside the blind fog bank
    for (let i = 0; i < 12; i++) {
      const span = tr.w + 460;
      const fx = (((i * 193 + time * (9 + (i % 4) * 3)) % span) + span) % span - 230;
      const fy = tr.horizonY - 58 * tr.scale + (i % 3) * 34 * tr.scale;
      const rx = (160 + (i % 4) * 55) * (tr.w / 1000);
      const ry = 42 + (i % 3) * 18;
      ctx.save();
      ctx.translate(fx, fy);
      ctx.scale(1, ry / Math.max(1, rx));
      const g = ctx.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
      g.addColorStop(0, `rgba(${vr + 24}, ${vg + 32}, ${vb + 36}, ${(blindAlpha * 0.55).toFixed(3)})`);
      g.addColorStop(1, `rgba(${vr}, ${vg}, ${vb}, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  _drawCarrierPiercingLights(ctx, tr, deck, jet, phase, isVictoryLight, blindAlpha, time) {
    // Rendered ABOVE the blind-fog veil so the red mast beacon ALWAYS glows eerily through the soup!
    const cx = tr.wx(deck.centerX);
    const cy = tr.wy(WORLD.DECK_BASE_Y + deck.heave);
    const sc = tr.scale;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-deck.pitchRad);

    // 1. Optical Landing System (IFLOLS "The Ball") — subtly penetrates fog as you get closer
    const olsVisibility = Math.max(0.28, 1 - blindAlpha * 0.65);
    const islX = WORLD.ISLAND_REL_X * sc;
    const olsX = islX - 10 * sc;
    const olsY = -12 * sc;

    ctx.strokeStyle = `rgba(70, 255, 145, ${(0.88 * olsVisibility).toFixed(2)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(olsX - 7, olsY);
    ctx.lineTo(olsX - 3, olsY);
    ctx.moveTo(olsX + 3, olsY);
    ctx.lineTo(olsX + 7, olsY);
    ctx.stroke();

    let ballOffset = 0;
    let ballColor = '#ffbe45';
    if (jet && phase === 'FLYING' && jet.x < deck.wiresX[2] + 15) {
      const idealY = getGlideslopeY(jet.x, deck);
      const err = jet.y - idealY;
      ballOffset = Math.max(-1, Math.min(1, err / 46));
      if (err < -26) ballColor = '#ff4444';
      else if (Math.abs(err) < 12) ballColor = '#ffe47a';
    }
    const ballY = olsY - ballOffset * 6.5;
    const ballGlow = ctx.createRadialGradient(olsX, ballY, 0.5, olsX, ballY, 9 + blindAlpha * 6);
    ballGlow.addColorStop(0, ballColor);
    ballGlow.addColorStop(1, 'rgba(255, 180, 60, 0)');
    ctx.globalAlpha = Math.max(0.45, olsVisibility);
    ctx.fillStyle = ballGlow;
    ctx.beginPath();
    ctx.arc(olsX, ballY, 9 + blindAlpha * 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(olsX, ballY, 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // 2. Piercing Mast-Top Beacon (RED -> GREEN on catch, wider atmospheric bloom in fog!)
    const mastX = WORLD.MAST_REL_X * sc;
    const mastTopY = -(WORLD.MAST_TOP_Y - WORLD.DECK_BASE_Y) * sc;
    const beaconPulse = isVictoryLight ? 1.0 : 0.78 + 0.22 * Math.sin(time * 4.5);
    const fogScatter = 1 + blindAlpha * 0.9;
    const beaconR = Math.max(18, 28 * sc) * beaconPulse * fogScatter;

    const bGrad = ctx.createRadialGradient(mastX, mastTopY, 1, mastX, mastTopY, beaconR);
    if (isVictoryLight) {
      bGrad.addColorStop(0, 'rgba(235, 255, 240, 1)');
      bGrad.addColorStop(0.22, 'rgba(70, 255, 130, 0.94)');
      bGrad.addColorStop(0.55, 'rgba(30, 220, 95, 0.36)');
      bGrad.addColorStop(1, 'rgba(20, 180, 75, 0)');
    } else {
      bGrad.addColorStop(0, 'rgba(255, 235, 235, 1)');
      bGrad.addColorStop(0.22, 'rgba(255, 62, 74, 0.96)');
      bGrad.addColorStop(0.55, `rgba(220, 32, 52, ${(0.34 + blindAlpha * 0.14).toFixed(2)})`);
      bGrad.addColorStop(1, 'rgba(180, 20, 40, 0)');
    }
    ctx.fillStyle = bGrad;
    ctx.beginPath();
    ctx.arc(mastX, mastTopY, beaconR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(mastX, mastTopY, 2.7, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  _drawHazards(ctx, tr, hazards, phase, time) {
    const sc = tr.scale;

    // 1. Patrol Helicopter (Seahawk with spinning rotor & searchlight)
    if (hazards.chopper) {
      const c = hazards.chopper;
      const cx = tr.wx(c.x);
      const cy = tr.wy(c.y);
      const dir = c.facing || -1;

      ctx.save();
      ctx.translate(cx, cy);

      // Sweeping downward searchlight beam
      const sweep = Math.sin(time * 2.2) * 14 * sc;
      const beamH = Math.max(40, tr.horizonY - cy);
      const beamGrad = ctx.createLinearGradient(0, 4 * sc, sweep, beamH);
      beamGrad.addColorStop(0, 'rgba(175, 240, 255, 0.28)');
      beamGrad.addColorStop(0.55, 'rgba(130, 215, 235, 0.09)');
      beamGrad.addColorStop(1, 'rgba(110, 195, 220, 0)');
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(dir * 5 * sc, 3 * sc);
      ctx.lineTo(sweep - 26 * sc, beamH);
      ctx.lineTo(sweep + 26 * sc, beamH);
      ctx.closePath();
      ctx.fill();

      // Flip fuselage according to travel direction
      ctx.scale(dir, 1);

      // Fuselage + tail boom silhouette
      ctx.fillStyle = '#182834';
      ctx.strokeStyle = 'rgba(170, 225, 240, 0.58)';
      ctx.lineWidth = Math.max(1, 1.1 * sc);
      ctx.beginPath();
      ctx.moveTo(14 * sc, 2 * sc);
      ctx.lineTo(10 * sc, -3.5 * sc);
      ctx.lineTo(2 * sc, -5.2 * sc);
      ctx.lineTo(-8 * sc, -4.5 * sc);
      ctx.lineTo(-21 * sc, -2.5 * sc);
      ctx.lineTo(-24 * sc, -7.5 * sc);
      ctx.lineTo(-22 * sc, -7.5 * sc);
      ctx.lineTo(-19 * sc, -1 * sc);
      ctx.lineTo(-7 * sc, 2.2 * sc);
      ctx.lineTo(9 * sc, 3.6 * sc);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Cockpit glass
      ctx.fillStyle = 'rgba(145, 232, 255, 0.52)';
      ctx.beginPath();
      ctx.moveTo(12.2 * sc, 0.6 * sc);
      ctx.lineTo(8.8 * sc, -2.6 * sc);
      ctx.lineTo(3.8 * sc, -2.6 * sc);
      ctx.lineTo(4.2 * sc, 0.8 * sc);
      ctx.closePath();
      ctx.fill();

      // Landing gear wheels / skids
      ctx.strokeStyle = 'rgba(140, 180, 198, 0.72)';
      ctx.beginPath();
      ctx.moveTo(-4 * sc, 3.2 * sc);
      ctx.lineTo(-4 * sc, 6.0 * sc);
      ctx.moveTo(6 * sc, 3.6 * sc);
      ctx.lineTo(6 * sc, 6.0 * sc);
      ctx.moveTo(-7 * sc, 6.0 * sc);
      ctx.lineTo(9 * sc, 6.0 * sc);
      ctx.stroke();

      // Main rotor mast & fast-spinning rotor blur
      ctx.strokeStyle = '#9ac0d0';
      ctx.beginPath();
      ctx.moveTo(0, -5 * sc);
      ctx.lineTo(0, -8.5 * sc);
      ctx.stroke();
      const rotorSpan = (18 + 6 * Math.sin(time * 48)) * sc;
      ctx.strokeStyle = 'rgba(215, 245, 255, 0.68)';
      ctx.lineWidth = Math.max(1.2, 1.5 * sc);
      ctx.beginPath();
      ctx.moveTo(-rotorSpan, -8.5 * sc);
      ctx.lineTo(rotorSpan, -8.5 * sc);
      ctx.stroke();

      // Tail rotor blur
      ctx.strokeStyle = 'rgba(210, 240, 255, 0.55)';
      ctx.beginPath();
      ctx.arc(-23 * sc, -6.5 * sc, 3.2 * sc, 0, Math.PI * 2);
      ctx.stroke();

      // Blinking anti-collision red beacon + green nav light
      if (Math.sin(time * 9) > 0.1) {
        ctx.fillStyle = '#ff4d4d';
        ctx.shadowColor = 'rgba(255, 65, 65, 0.9)';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(-18 * sc, -3 * sc, Math.max(1.8, 2.2 * sc), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#6bffb8';
      ctx.beginPath();
      ctx.arc(10 * sc, 1.8 * sc, Math.max(1.4, 1.6 * sc), 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    // 2. Timed Anti-Air Flak Airbursts
    for (const f of hazards.flakZones || []) {
      if (f.state === 'SAFE') continue;
      const fx = tr.wx(f.x);
      const fy = tr.wy(f.y);
      const rPx = f.radius * sc;

      ctx.save();
      if (f.state === 'WARN') {
        const pulse = 0.55 + 0.45 * Math.sin(time * 22);
        ctx.strokeStyle = `rgba(255, 175, 72, ${(0.55 + 0.35 * pulse).toFixed(2)})`;
        ctx.lineWidth = 1.4;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.arc(fx, fy, rPx, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Shrinking lock-on inner ring
        const innerR = Math.max(4, rPx * (1 - f.stateProgress * 0.8));
        ctx.strokeStyle = `rgba(255, 95, 65, ${(0.5 + 0.45 * f.stateProgress).toFixed(2)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(fx, fy, innerR, 0, Math.PI * 2);
        ctx.stroke();

        // Crosshair ticks
        ctx.beginPath();
        ctx.moveTo(fx - 7, fy);
        ctx.lineTo(fx + 7, fy);
        ctx.moveTo(fx, fy - 7);
        ctx.lineTo(fx, fy + 7);
        ctx.stroke();

        ctx.fillStyle = 'rgba(255, 195, 105, 0.9)';
        ctx.font = '700 9px "Space Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText('FLAK', fx, fy - rPx - 5);
      } else if (f.state === 'ACTIVE') {
        const fade = Math.max(0.25, 1 - f.stateProgress * 0.65);
        // Dark lethal shrapnel cloud + fiery glowing core
        const cloudGrad = ctx.createRadialGradient(fx, fy, rPx * 0.1, fx, fy, rPx * 1.05);
        cloudGrad.addColorStop(0, `rgba(255, 240, 180, ${(0.95 * fade).toFixed(2)})`);
        cloudGrad.addColorStop(0.32, `rgba(255, 120, 42, ${(0.82 * fade).toFixed(2)})`);
        cloudGrad.addColorStop(0.72, `rgba(55, 36, 32, ${(0.78 * fade).toFixed(2)})`);
        cloudGrad.addColorStop(1, 'rgba(30, 22, 24, 0)');
        ctx.fillStyle = cloudGrad;
        ctx.beginPath();
        ctx.arc(fx, fy, rPx * 1.05, 0, Math.PI * 2);
        ctx.fill();

        // Jagged hot shrapnel puffs
        for (let k = 0; k < 7; k++) {
          const a = (k / 7) * Math.PI * 2 + f.id * 1.3;
          const dist = rPx * (0.42 + 0.35 * Math.sin(k * 2.1 + f.stateProgress * 4));
          ctx.fillStyle = k % 2 === 0 ? `rgba(255, 160, 70, ${(0.7 * fade).toFixed(2)})` : `rgba(28, 32, 38, ${(0.75 * fade).toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(fx + Math.cos(a) * dist, fy + Math.sin(a) * dist, rPx * 0.28, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.strokeStyle = `rgba(255, 92, 62, ${(0.7 * fade).toFixed(2)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(fx, fy, rPx * 0.9, 0, Math.PI * 2);
        ctx.stroke();
      } else if (f.state === 'SMOKE') {
        const fade = Math.max(0, 1 - f.stateProgress);
        const sGrad = ctx.createRadialGradient(fx, fy, 2, fx, fy, rPx * (1.05 + f.stateProgress * 0.35));
        sGrad.addColorStop(0, `rgba(38, 44, 52, ${(0.52 * fade).toFixed(2)})`);
        sGrad.addColorStop(1, 'rgba(28, 36, 44, 0)');
        ctx.fillStyle = sGrad;
        ctx.beginPath();
        ctx.arc(fx, fy, rPx * (1.05 + f.stateProgress * 0.35), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 3. Incoming Enemy Missiles (RWR Warning Telegraph + Supersonic Missile + Contrail)
    if (phase === 'TITLE') return;
    for (const m of hazards.missiles || []) {
      // Render fading smoke contrail
      if (m.trail && m.trail.length > 1) {
        ctx.save();
        ctx.lineCap = 'round';
        for (let i = 1; i < m.trail.length; i++) {
          const p0 = m.trail[i - 1];
          const p1 = m.trail[i];
          const a = Math.max(0, p1.life / 0.72);
          ctx.strokeStyle = `rgba(230, 240, 248, ${(a * 0.52).toFixed(3)})`;
          ctx.lineWidth = Math.max(1.2, (1.5 + (1 - a) * 3.8) * sc * 0.7);
          ctx.beginPath();
          ctx.moveTo(tr.wx(p0.x), tr.wy(p0.y));
          ctx.lineTo(tr.wx(p1.x), tr.wy(p1.y));
          ctx.stroke();
        }
        ctx.restore();
      }

      // Telegraph warning chevron + faint projected threat line
      if (m.state === 'WARNING') {
        const pulse = 0.55 + 0.45 * Math.sin(time * 24);
        ctx.save();

        // Projected dotted trajectory line
        const endX = m.startX + m.vx * 8.5;
        const endY = m.startY + m.vy * 8.5;
        ctx.strokeStyle = `rgba(255, 72, 72, ${(0.28 * pulse).toFixed(2)})`;
        ctx.lineWidth = 1.2;
        ctx.setLineDash([6, 8]);
        ctx.beginPath();
        ctx.moveTo(tr.wx(m.startX), tr.wy(m.startY));
        ctx.lineTo(tr.wx(endX), tr.wy(endY));
        ctx.stroke();
        ctx.setLineDash([]);

        // Anchor warning icon cleanly on-screen
        const ax = m.kind === 'sam'
          ? Math.max(54, Math.min(tr.w - 54, tr.wx(m.startX)))
          : tr.w - 42;
        const ay = m.kind === 'sam'
          ? Math.min(tr.horizonY - 14, tr.wy(m.startY + 10))
          : Math.max(46, Math.min(tr.horizonY - 26, tr.wy(m.startY)));

        ctx.translate(ax, ay);
        ctx.strokeStyle = `rgba(255, 72, 72, ${(0.95 * pulse).toFixed(2)})`;
        ctx.fillStyle = `rgba(255, 45, 45, ${(0.24 * pulse).toFixed(2)})`;
        ctx.shadowColor = 'rgba(255, 60, 60, 0.9)';
        ctx.shadowBlur = 12;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(0, -13);
        ctx.lineTo(13, 0);
        ctx.lineTo(0, 13);
        ctx.lineTo(-13, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.shadowBlur = 0;
        ctx.fillStyle = '#ffdcdc';
        ctx.font = '800 10px "Space Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText('!', 0, 3.5);
        ctx.fillStyle = `rgba(255, 115, 115, ${(0.95 * pulse).toFixed(2)})`;
        ctx.font = '700 9.5px "Space Mono", monospace';
        ctx.fillText(m.kind === 'sam' ? 'SAM' : 'MISSILE', 0, -18);
        ctx.restore();
      }

      // Active supersonic missile body + fiery exhaust
      if (m.state === 'ACTIVE') {
        const mx = tr.wx(m.x);
        const my = tr.wy(m.y);
        const angle = Math.atan2(-m.vy, m.vx);

        ctx.save();
        ctx.translate(mx, my);
        ctx.rotate(angle);

        // Fiery rocket exhaust behind missile (-X in local missile frame)
        const flick = 0.85 + 0.3 * Math.sin(time * 68 + m.id);
        const flameLen = (18 + 8 * flick) * sc;
        const fGrad = ctx.createLinearGradient(-7 * sc, 0, -7 * sc - flameLen, 0);
        fGrad.addColorStop(0, 'rgba(255, 255, 235, 0.98)');
        fGrad.addColorStop(0.35, 'rgba(255, 150, 45, 0.92)');
        fGrad.addColorStop(1, 'rgba(255, 55, 20, 0)');
        ctx.fillStyle = fGrad;
        ctx.beginPath();
        ctx.moveTo(-7 * sc, -2.1 * sc);
        ctx.lineTo(-7 * sc - flameLen, 0);
        ctx.lineTo(-7 * sc, 2.1 * sc);
        ctx.closePath();
        ctx.fill();

        // Exhaust radial glow
        const halo = ctx.createRadialGradient(-8 * sc, 0, 1, -8 * sc, 0, 14 * sc);
        halo.addColorStop(0, 'rgba(255, 185, 85, 0.55)');
        halo.addColorStop(1, 'rgba(255, 70, 30, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(-8 * sc, 0, 14 * sc, 0, Math.PI * 2);
        ctx.fill();

        // Missile fuselage + red warhead nose + tail fins
        ctx.fillStyle = '#dcebf2';
        ctx.beginPath();
        ctx.moveTo(9.5 * sc, 0);
        ctx.lineTo(4.5 * sc, -1.9 * sc);
        ctx.lineTo(-7.2 * sc, -1.9 * sc);
        ctx.lineTo(-7.2 * sc, 1.9 * sc);
        ctx.lineTo(4.5 * sc, 1.9 * sc);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#ff4b4b';
        ctx.beginPath();
        ctx.moveTo(9.5 * sc, 0);
        ctx.lineTo(4.5 * sc, -1.9 * sc);
        ctx.lineTo(4.5 * sc, 1.9 * sc);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = '#9bb8c8';
        ctx.lineWidth = Math.max(1, 1.3 * sc);
        ctx.beginPath();
        ctx.moveTo(-5.5 * sc, -1.8 * sc);
        ctx.lineTo(-8.2 * sc, -4.6 * sc);
        ctx.moveTo(-5.5 * sc, 1.8 * sc);
        ctx.lineTo(-8.2 * sc, 4.6 * sc);
        ctx.stroke();

        ctx.restore();
      }
    }
  }

  _traceFighterPath(ctx, sc) {
    ctx.beginPath();
    ctx.moveTo(22 * sc, 0.8 * sc);
    ctx.lineTo(12 * sc, -2.5 * sc);
    ctx.lineTo(7 * sc, -5.2 * sc);
    ctx.lineTo(0.5 * sc, -5.4 * sc);
    ctx.lineTo(-5 * sc, -3.2 * sc);
    ctx.lineTo(-13 * sc, -3.2 * sc);
    ctx.lineTo(-19 * sc, -11.5 * sc);
    ctx.lineTo(-22.5 * sc, -11.2 * sc);
    ctx.lineTo(-19.5 * sc, -2.6 * sc);
    ctx.lineTo(-22.5 * sc, -1.8 * sc);
    ctx.lineTo(-22.5 * sc, 2.4 * sc);
    ctx.lineTo(-14 * sc, 3.0 * sc);
    ctx.lineTo(6 * sc, 3.4 * sc);
    ctx.lineTo(15 * sc, 2.2 * sc);
    ctx.closePath();
  }

  _drawFighter(ctx, tr, jet, time) {
    const px = tr.wx(jet.x);
    const py = tr.wy(jet.y);
    const sc = tr.scale;

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-jet.pitch);

    // 1. Dual-Tone Afterburner / Exhaust Plume
    if (!jet.flamedOut && jet.engineSpool > 0.05) {
      const flicker = 0.9 + 0.2 * Math.sin(time * 52);
      const baseLen = (10 + jet.engineSpool * 26 + jet.afterburner * 36) * sc * flicker;
      const nozzleX = -22.5 * sc;
      const nozzleY = 0.4 * sc;

      const outerGrad = ctx.createLinearGradient(nozzleX, nozzleY, nozzleX - baseLen, nozzleY);
      outerGrad.addColorStop(0, 'rgba(255, 228, 165, 0.95)');
      outerGrad.addColorStop(0.38, 'rgba(255, 138, 45, 0.74)');
      outerGrad.addColorStop(1, 'rgba(255, 70, 15, 0)');
      ctx.fillStyle = outerGrad;
      ctx.beginPath();
      ctx.moveTo(nozzleX, nozzleY - (1.8 + jet.afterburner * 0.9) * sc);
      ctx.lineTo(nozzleX - baseLen, nozzleY);
      ctx.lineTo(nozzleX, nozzleY + (1.8 + jet.afterburner * 0.9) * sc);
      ctx.closePath();
      ctx.fill();

      const coreLen = baseLen * (0.48 + jet.afterburner * 0.22);
      const coreGrad = ctx.createLinearGradient(nozzleX, nozzleY, nozzleX - coreLen, nozzleY);
      coreGrad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
      coreGrad.addColorStop(0.45, 'rgba(110, 245, 255, 0.92)');
      coreGrad.addColorStop(1, 'rgba(60, 190, 255, 0)');
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.moveTo(nozzleX, nozzleY - 1.2 * sc);
      ctx.lineTo(nozzleX - coreLen, nozzleY);
      ctx.lineTo(nozzleX, nozzleY + 1.2 * sc);
      ctx.closePath();
      ctx.fill();

      const glow = ctx.createRadialGradient(nozzleX - 4 * sc, nozzleY, 1, nozzleX - 4 * sc, nozzleY, (12 + jet.afterburner * 10) * sc);
      glow.addColorStop(0, `rgba(130, 240, 255, ${(0.22 + jet.afterburner * 0.3).toFixed(2)})`);
      glow.addColorStop(1, 'rgba(100, 220, 255, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(nozzleX - 4 * sc, nozzleY, (12 + jet.afterburner * 10) * sc, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Deployed Dorsal Airbrake (pops open visibly when throttle is cut to idle!)
    if (jet.airbrake > 0.15) {
      const a = jet.airbrake * 0.72;
      ctx.save();
      ctx.translate(-8.5 * sc, -3.2 * sc);
      ctx.rotate(-a);
      ctx.strokeStyle = '#ffbf7a';
      ctx.lineWidth = Math.max(1.4, 2.0 * sc);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-6.5 * sc, 0);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Deployed Arrestor Tailhook
    if (jet.hookDeployed) {
      ctx.strokeStyle = '#a8c6d4';
      ctx.lineWidth = Math.max(1.2, 1.5 * sc);
      ctx.beginPath();
      ctx.moveTo(-10 * sc, 2.8 * sc);
      ctx.lineTo(-16.5 * sc, 10.5 * sc);
      ctx.stroke();
      ctx.fillStyle = jet.caughtWireIndex >= 0 ? '#7dffb3' : '#ddffff';
      ctx.beginPath();
      ctx.arc(-16.5 * sc, 10.5 * sc, Math.max(1.4, 1.8 * sc), 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Landing Gear
    const comp = jet.gearCompression * 1.6 * sc;
    ctx.strokeStyle = '#90aab8';
    ctx.lineWidth = Math.max(1.1, 1.4 * sc);
    ctx.beginPath();
    ctx.moveTo(-2 * sc, 3.0 * sc);
    ctx.lineTo(-2 * sc, 7.2 * sc - comp);
    ctx.moveTo(12.2 * sc, 2.4 * sc);
    ctx.lineTo(12.6 * sc, 6.8 * sc - comp * 0.7);
    ctx.stroke();
    ctx.fillStyle = '#0d151b';
    ctx.strokeStyle = '#7590a0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(-2 * sc, 7.2 * sc - comp, Math.max(1.5, 1.8 * sc), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(12.6 * sc, 6.8 * sc - comp * 0.7, Math.max(1.3, 1.5 * sc), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Nose landing spotlight beam (extra useful on Deck Blackout levels!)
    if (jet.caughtWireIndex < 0) {
      const spot = ctx.createLinearGradient(13 * sc, 5 * sc, 92 * sc, 28 * sc);
      spot.addColorStop(0, 'rgba(225, 250, 255, 0.42)');
      spot.addColorStop(0.5, 'rgba(195, 240, 255, 0.14)');
      spot.addColorStop(1, 'rgba(180, 235, 255, 0)');
      ctx.fillStyle = spot;
      ctx.beginPath();
      ctx.moveTo(13 * sc, 4.8 * sc);
      ctx.lineTo(95 * sc, 14 * sc);
      ctx.lineTo(80 * sc, 38 * sc);
      ctx.closePath();
      ctx.fill();
    }

    // 5. Fuselage with Moonlight Rim Highlight
    const bodyGrad = ctx.createLinearGradient(0, -10 * sc, 0, 5 * sc);
    bodyGrad.addColorStop(0, '#5a7384');
    bodyGrad.addColorStop(0.4, '#243542');
    bodyGrad.addColorStop(1, '#0b131a');
    ctx.fillStyle = bodyGrad;
    this._traceFighterPath(ctx, sc);
    ctx.fill();

    ctx.strokeStyle = 'rgba(205, 240, 255, 0.55)';
    ctx.lineWidth = Math.max(0.8, 1.0 * sc);
    ctx.beginPath();
    ctx.moveTo(22 * sc, 0.8 * sc);
    ctx.lineTo(12 * sc, -2.5 * sc);
    ctx.lineTo(7 * sc, -5.2 * sc);
    ctx.lineTo(0.5 * sc, -5.4 * sc);
    ctx.lineTo(-5 * sc, -3.2 * sc);
    ctx.lineTo(-13 * sc, -3.2 * sc);
    ctx.lineTo(-19 * sc, -11.5 * sc);
    ctx.stroke();

    ctx.fillStyle = 'rgba(140, 225, 250, 0.45)';
    ctx.beginPath();
    ctx.moveTo(10.5 * sc, -2.5 * sc);
    ctx.quadraticCurveTo(4 * sc, -6.2 * sc, -2.5 * sc, -3.3 * sc);
    ctx.closePath();
    ctx.fill();

    if (Math.sin(time * 7) > 0.35) {
      ctx.fillStyle = '#9dffcc';
      ctx.beginPath();
      ctx.arc(-4 * sc, 0.5 * sc, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  _drawStretchedWire(ctx, tr, jet) {
    const hook = localToWorld(jet, -16.5, -10.5);
    ctx.save();
    ctx.strokeStyle = '#c8ffee';
    ctx.shadowColor = 'rgba(125, 255, 185, 0.75)';
    ctx.shadowBlur = 8;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(tr.wx(jet.caughtWireX), tr.wy(jet.caughtWireY));
    ctx.lineTo(tr.wx(hook.x), tr.wy(hook.y));
    ctx.stroke();
    ctx.restore();
  }

  _drawVaporTrail(ctx, tr) {
    if (this.vaporTrail.length < 2) return;
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 1; i < this.vaporTrail.length; i++) {
      const a = this.vaporTrail[i - 1];
      const b = this.vaporTrail[i];
      if (Math.hypot(a.x - b.x, a.y - b.y) > 25) continue;
      ctx.strokeStyle = `rgba(210, 240, 250, ${(b.alpha * (b.life / 0.7)).toFixed(3)})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(tr.wx(a.x), tr.wy(a.y));
      ctx.lineTo(tr.wx(b.x), tr.wy(b.y));
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawParticles(ctx, tr) {
    if (this.particles.length === 0) return;
    ctx.save();
    for (const p of this.particles) {
      const t = Math.max(0, p.life / p.maxLife);
      const sx = tr.wx(p.x);
      const sy = tr.wy(p.y);
      ctx.globalAlpha = Math.min(1, t * 1.25);
      if (p.kind === 'spark') {
        ctx.fillStyle = p.color;
        ctx.fillRect(sx - p.size * 0.5, sy - p.size * 0.5, p.size * 1.4, p.size * 0.9);
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(sx, sy, p.size * tr.scale * 0.65, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  _drawRollingFog(ctx, tr, theme, time) {
    const [r, g, b] = theme.fogColor;
    const [hr, hg, hb] = theme.fogHighlight;
    const density = theme.fogDensity || 0.78;
    const fogBaseY = tr.horizonY + 18;

    ctx.save();
    for (let i = 0; i < this.fogPuffs.length; i++) {
      const f = this.fogPuffs[i];
      const span = tr.w + 520;
      const fx = (((f.x * tr.w + time * f.speed) % span) + span) % span - 260;
      const fy = fogBaseY + f.yOffset;
      const radX = f.radX * Math.max(0.75, tr.w / 960);
      const radY = f.radY;

      ctx.save();
      ctx.translate(fx, fy);
      ctx.scale(1, radY / Math.max(1, radX));
      const grad = ctx.createRadialGradient(0, -radX * 0.12, radX * 0.06, 0, 0, radX);
      const isHighlight = i % 3 === 0;
      const cr = isHighlight ? hr : r;
      const cg = isHighlight ? hg : g;
      const cb = isHighlight ? hb : b;
      grad.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, ${Math.min(0.66, f.alpha * density).toFixed(3)})`);
      grad.addColorStop(0.52, `rgba(${r}, ${g}, ${b}, ${Math.min(0.36, f.alpha * 0.52 * density).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, radX, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    const dockFade = ctx.createLinearGradient(0, tr.h - tr.hudH - 58, 0, tr.h - tr.hudH + 16);
    dockFade.addColorStop(0, 'rgba(0, 6, 10, 0)');
    dockFade.addColorStop(1, 'rgba(0, 7, 12, 0.88)');
    ctx.fillStyle = dockFade;
    ctx.fillRect(0, tr.h - tr.hudH - 58, tr.w, 74);
    ctx.restore();
  }

  _drawWeather(ctx, tr, theme, level, time) {
    const windAbs = Math.abs(level.windX || 0);
    const turb = level.turbulence || 0;
    if (windAbs >= 3 || turb >= 0.35) {
      ctx.save();
      ctx.strokeStyle = turb >= 0.5 ? 'rgba(205, 242, 255, 0.16)' : 'rgba(200, 240, 250, 0.11)';
      ctx.lineWidth = turb >= 0.65 ? 1.3 : 1;
      const dir = (level.windX || -3) >= 0 ? 1 : -1;
      const count = 18 + Math.round(turb * 16);
      for (let i = 0; i < count; i++) {
        const speed = 180 + windAbs * 22 + turb * 160;
        const x = (((i * 211 + dir * time * speed) % (tr.w + 200)) + (tr.w + 200)) % (tr.w + 200) - 100;
        const baseY = ((i * 83) % (tr.horizonY - 30)) + 20;
        const chopY = turb > 0 ? Math.sin(time * 7.5 + i * 2.3) * turb * 16 : 2;
        ctx.beginPath();
        ctx.moveTo(x, baseY);
        ctx.lineTo(x + dir * (36 + windAbs * 4 + turb * 22), baseY + chopY);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (theme.rain > 0.05) {
      ctx.save();
      ctx.strokeStyle = `rgba(185, 222, 238, ${(0.24 * theme.rain).toFixed(3)})`;
      ctx.lineWidth = 1;
      const slant = (level.windX || -3) * 1.4;
      for (const d of this.rainDrops) {
        const rx = (((d.x * tr.w + time * slant * 28) % tr.w) + tr.w) % tr.w;
        const ry = (d.y * tr.h + time * d.speed) % tr.h;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx + slant * 0.9, ry + d.len);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  _drawPostFX(ctx, tr, isVictoryLight, deck) {
    ctx.save();
    const bx = tr.wx(deck.mastX);
    const by = tr.wy(WORLD.MAST_TOP_Y + deck.heave);
    const cx = tr.w * 0.5;
    const cy = tr.h * 0.48;
    const fx = cx - (bx - cx) * 0.45;
    const fy = cy - (by - cy) * 0.45;
    ctx.strokeStyle = isVictoryLight ? 'rgba(95, 255, 165, 0.07)' : 'rgba(255, 110, 95, 0.07)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(fx, fy, Math.min(tr.w, tr.h) * 0.14, 0, Math.PI * 2);
    ctx.stroke();

    const vig = ctx.createRadialGradient(
      tr.w * 0.5,
      tr.h * 0.45,
      Math.min(tr.w, tr.h) * 0.35,
      tr.w * 0.5,
      tr.h * 0.45,
      Math.max(tr.w, tr.h) * 0.78
    );
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, 'rgba(0, 4, 8, 0.46)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, tr.w, tr.h);

    if (this.grainPattern) {
      ctx.globalAlpha = 0.045;
      ctx.fillStyle = this.grainPattern;
      ctx.fillRect(0, 0, tr.w, tr.h);
    }
    ctx.restore();
  }

  _drawEntryCountdown(ctx, tr, level, jet, phase, countdownLeft, goBannerAlpha) {
    const entry = getLevelEntry(level);
    const alpha = phase === 'COUNTDOWN' ? 1 : goBannerAlpha;
    const num = Math.max(1, Math.ceil(countdownLeft));

    ctx.save();
    ctx.globalAlpha = alpha;

    // 1. Subtle mission brief strip at top-center (tells player about Blind Fog, Moving Ship, etc.)
    const briefY = tr.w < 540 ? 58 : 26;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(215, 248, 255, 0.85)';
    ctx.font = '700 11px "Space Mono", monospace';
    ctx.fillText(`LVL ${level.id} — ${level.name} • ${level.tag}`, tr.w * 0.5, briefY);

    // 2. Mechazilla-style Entry Marker anchored RIGHT WHERE THE JET ENTERS!
    let anchorX;
    let anchorY;
    if (entry.edge === 'top') {
      anchorX = Math.max(76, Math.min(tr.w - 140, tr.wx(entry.entryX)));
      anchorY = briefY + 20;
    } else {
      anchorX = 56;
      anchorY = Math.max(briefY + 34, Math.min(tr.horizonY - 92, tr.wy(entry.entryY) - 24));
    }

    if (phase === 'COUNTDOWN') {
      // Triangle badge with countdown number
      ctx.fillStyle = 'rgba(215, 236, 245, 0.84)';
      ctx.beginPath();
      ctx.moveTo(anchorX, anchorY);
      ctx.lineTo(anchorX - 22, anchorY + 32);
      ctx.lineTo(anchorX + 22, anchorY + 32);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#04121c';
      ctx.font = '800 17px Inter, sans-serif';
      ctx.fillText(String(num), anchorX, anchorY + 26);

      ctx.fillStyle = 'rgba(225, 245, 255, 0.88)';
      ctx.font = '700 12px Inter, sans-serif';
      ctx.fillText('WAIT', anchorX, anchorY + 48);

      // Live fighter entry-orientation silhouette right at the entry marker!
      ctx.save();
      ctx.translate(anchorX, anchorY + 72);
      ctx.rotate(-entry.pitchRad);
      ctx.strokeStyle = 'rgba(180, 250, 255, 0.92)';
      ctx.lineWidth = 1.4;
      ctx.fillStyle = 'rgba(120, 240, 255, 0.18)';
      this._traceFighterPath(ctx, 1.0);
      ctx.fill();
      ctx.stroke();

      // Tiny forward trajectory vector line showing exact entry dive/climb direction!
      ctx.strokeStyle = 'rgba(125, 255, 210, 0.65)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(24, 0);
      ctx.lineTo(54, 0);
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.fillStyle = '#ddffff';
      ctx.shadowColor = 'rgba(140, 255, 255, 0.75)';
      ctx.shadowBlur = 14;
      ctx.font = '800 22px Inter, sans-serif';
      ctx.fillText('GO!', anchorX, anchorY + 34);
    }

    ctx.restore();
  }

  _drawTelemetryHUD(ctx, tr, state) {
    const { level, jet, phase, input } = state;
    const hudY = tr.h - tr.hudH;
    const w = tr.w;
    const h = tr.hudH;
    const compact = w < 780;
    const narrow = w < 540;

    ctx.save();
    ctx.fillStyle = 'rgba(0, 7, 13, 0.88)';
    ctx.fillRect(0, hudY, w, h);

    ctx.fillStyle = 'rgba(160, 235, 245, 0.14)';
    ctx.fillRect(0, hudY, w, 1);

    const padX = narrow ? 10 : compact ? 16 : Math.max(24, Math.min(50, w * 0.038));
    const innerW = w - padX * 2;
    const centerY = hudY + h * 0.52;

    // --- Column 1: Fighter Schematic ---
    if (!narrow) {
      const col1X = padX + (compact ? 30 : 44);
      this._drawHudJetSchematic(ctx, col1X, centerY, jet, compact ? 0.76 : 0.96);
    }

    // --- Column 2: Telemetry (SPEED, ALTITUDE, THRUST, AOA, FUEL) ---
    const col2X = narrow ? padX + 4 : padX + (compact ? 68 : Math.min(118, innerW * 0.13));
    const barW = narrow ? 66 : compact ? 92 : Math.min(134, innerW * 0.145);
    const labelFont = compact ? '700 9.5px Inter, sans-serif' : '700 12px Inter, sans-serif';
    const valFont = compact ? '700 10.5px "Space Mono", monospace' : '700 13px "Space Mono", monospace';
    const rowGap = compact ? 15 : 18;
    const startRowY = hudY + (compact ? 18 : 21);

    const speedKts = jet ? Math.round(jet.airspeedKts) : 0;
    const altFt = jet ? Math.max(0, Math.round((jet.y - 7.0) * WORLD.FT_PER_M)) : 0;
    const thrPct = jet ? (jet.flamedOut ? 0 : Math.max(0, Math.min(1, jet.throttle))) : 0;
    const aoaDeg = jet ? jet.aoaDeg : 0;
    const fuelPct = jet ? Math.max(0, Math.min(1, jet.fuel / Math.max(0.25, level.startFuel || 0.5))) : 0;

    ctx.textAlign = 'left';
    ctx.fillStyle = '#e8f7fa';
    ctx.font = labelFont;
    ctx.fillText('SPEED', col2X, startRowY);
    ctx.fillText('ALTITUDE', col2X, startRowY + rowGap);
    ctx.fillText('THRUST', col2X, startRowY + rowGap * 2);
    ctx.fillText('AOA', col2X, startRowY + rowGap * 3);
    ctx.fillText('FUEL', col2X, startRowY + rowGap * 4);

    const valX = col2X + (compact ? 54 : 78);
    ctx.font = valFont;
    let speedColor = '#ffffff';
    if (phase === 'FLYING') {
      if (speedKts < 105 || speedKts > WORLD.MAX_SURVIVE_GROUND_KTS) speedColor = '#ff6b6b';
      else if (speedKts > WORLD.MAX_SAFE_GROUND_KTS) speedColor = '#ffb357';
      else if (speedKts >= 112 && speedKts <= 145) speedColor = '#a8ffe0';
    }
    ctx.fillStyle = speedColor;
    ctx.fillText(`${String(speedKts).padStart(3, ' ')} KTS`, valX, startRowY);

    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${String(altFt).padStart(4, ' ')} FT`, valX, startRowY + rowGap);

    // Live vertical sink rate readout next to ALTITUDE (when viewport has room before attitude indicator)
    if (w >= 960 && jet && phase === 'FLYING' && jet.caughtWireIndex < 0) {
      const sinkFpm = Math.round(jet.sinkRateFpm || 0);
      const vsX = valX + 66;
      ctx.font = '700 10.5px "Space Mono", monospace';
      if (sinkFpm > 2650) ctx.fillStyle = '#ff6b6b';
      else if (sinkFpm > 2050) ctx.fillStyle = '#ffb357';
      else ctx.fillStyle = 'rgba(185, 232, 245, 0.72)';
      const vsSign = sinkFpm > 30 ? '↓' : sinkFpm < -30 ? '↑' : ' ';
      ctx.fillText(`${vsSign}${Math.abs(sinkFpm)} FPM`, vsX, startRowY + rowGap);
      ctx.font = valFont;
    }

    const barX = col2X + (compact ? 46 : 60);
    const barH = compact ? 5.5 : 7;

    // THRUST bar (cyan -> amber -> bright afterburner orange-white!)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(barX, startRowY + rowGap * 2 - barH + 1, barW, barH);
    if (jet && jet.flamedOut) {
      ctx.fillStyle = '#ff6868';
      ctx.font = '700 9px "Space Mono", monospace';
      ctx.fillText('FLAMEOUT', barX + 4, startRowY + rowGap * 2 + 1);
    } else {
      const thrColor = thrPct > 0.78 ? '#ffaa55' : thrPct < 0.16 ? '#7bd8ff' : '#ddffff';
      const thrGrad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
      thrGrad.addColorStop(0, 'rgba(130, 210, 230, 0.5)');
      thrGrad.addColorStop(1, thrColor);
      ctx.fillStyle = thrGrad;
      ctx.fillRect(barX, startRowY + rowGap * 2 - barH + 1, barW * thrPct, barH);
    }

    // AOA bar (-5..22 deg, green sweet spot at 5.5 deg)
    const aoaNorm = Math.max(0, Math.min(1, (aoaDeg + 4) / 26));
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(barX, startRowY + rowGap * 3 - barH + 1, barW, barH);
    const aoaColor = aoaDeg > 17.5 ? '#ff6868' : aoaDeg > 13.5 ? '#ffd17a' : '#e6f7fa';
    ctx.fillStyle = aoaColor;
    ctx.fillRect(barX, startRowY + rowGap * 3 - barH + 1, barW * aoaNorm, barH);
    const tickX = barX + barW * ((5.5 + 4) / 26);
    ctx.fillStyle = '#7dffb3';
    ctx.fillRect(tickX - 1, startRowY + rowGap * 3 - barH - 1, 2, barH + 4);

    // FUEL bar
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(barX, startRowY + rowGap * 4 - barH + 1, barW, barH);
    ctx.fillStyle = fuelPct < 0.22 ? '#ff6868' : '#cfeef5';
    ctx.fillRect(barX, startRowY + rowGap * 4 - barH + 1, barW * fuelPct, barH);

    // --- Column 3: Live Attitude Indicator ---
    if (w >= 680) {
      const col3X = padX + innerW * 0.44;
      ctx.save();
      ctx.translate(col3X, centerY);
      ctx.strokeStyle = 'rgba(220, 245, 255, 0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-44, 0);
      ctx.lineTo(44, 0);
      ctx.stroke();

      ctx.rotate(-(jet ? jet.pitch : 0));
      ctx.strokeStyle = '#d4eef5';
      ctx.fillStyle = 'rgba(210, 240, 250, 0.16)';
      ctx.lineWidth = 1.5;
      this._traceFighterPath(ctx, compact ? 0.92 : 1.18);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // --- Column 4: LEVEL X + Status + Special Condition Tag ---
    const col4X = w >= 680 ? padX + innerW * 0.61 : narrow ? padX + innerW * 0.49 : padX + innerW * 0.54;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = narrow ? '800 13px Inter, sans-serif' : compact ? '800 16px Inter, sans-serif' : '800 21px Inter, sans-serif';
    ctx.fillText(`LEVEL ${level.id}`, col4X, centerY - (compact ? 6 : 8));

    let statusText = 'GET READY';
    let statusColor = '#e8f7fa';
    if (phase === 'TITLE') statusText = 'STANDBY';
    else if (phase === 'COUNTDOWN') statusText = 'GET READY';
    else if (phase === 'FLYING') {
      if (jet && jet.caughtWireIndex >= 0) {
        statusText = `WIRE #${jet.caughtWireIndex + 1}!`;
        statusColor = '#7dffb3';
      } else if (jet && jet.bolter) {
        statusText = 'BOLTER!';
        statusColor = '#ffd17a';
      } else if (jet && jet.warningTimer > 0 && jet.warningText) {
        statusText = jet.warningText;
        statusColor = jet.warningColor || '#ff6b6b';
      } else if (jet && jet.hookBounceTimer > 0) {
        statusText = 'HOOK SKIP!';
        statusColor = '#ff9f43';
      } else if (jet && jet.stallFactor > 0.55) {
        statusText = 'STALL!';
        statusColor = '#ff7c7c';
      } else if (jet && jet.turbulenceIntensity > 0.68) {
        statusText = 'TURBULENCE!';
        statusColor = '#ffc86b';
      } else {
        statusText = 'GO!';
      }
    } else if (phase === 'VICTORY' || phase === 'CAMPAIGN_DONE') {
      statusText = 'SUCCESS!';
      statusColor = '#7dffb3';
    } else if (phase === 'FAILED') {
      statusText = 'FAILED';
      statusColor = '#ff8e8e';
    }

    ctx.fillStyle = statusColor;
    ctx.font = narrow ? '800 11px Inter, sans-serif' : compact ? '800 13px Inter, sans-serif' : '800 15px Inter, sans-serif';
    ctx.fillText(statusText, col4X, centerY + (compact ? 11 : 14));

    if (!narrow) {
      ctx.fillStyle = 'rgba(170, 232, 245, 0.62)';
      ctx.font = '700 9.5px "Space Mono", monospace';
      ctx.fillText(level.tag, col4X, centerY + (compact ? 26 : 31));
    }

    // --- Column 5: Interactive 4-Key Aerospace Control Pad (PITCH ◀/▶ + THRUST ▲/▼) ---
    const btnSize = narrow ? 30 : compact ? 36 : 42;
    const btnGap = narrow ? 5 : 7;
    const pairGap = narrow ? 10 : 16;
    const pairW = btnSize * 2 + btnGap;
    const totalCtrlW = pairW * 2 + pairGap;
    const blockRight = w - padX;
    const pitchLeft = blockRight - totalCtrlW;
    const thrustLeft = pitchLeft + pairW + pairGap;
    const btnY = hudY + (compact ? 42 : 44);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = narrow ? '800 9px Inter, sans-serif' : '800 11px Inter, sans-serif';
    ctx.fillText('PITCH', pitchLeft + pairW * 0.5, hudY + (compact ? 29 : 31));
    ctx.fillText('THRUST', thrustLeft + pairW * 0.5, hudY + (compact ? 29 : 31));

    ctx.fillStyle = 'rgba(210, 240, 250, 0.55)';
    ctx.font = narrow ? '700 8px "Space Mono", monospace' : '700 9.5px "Space Mono", monospace';
    ctx.fillText('A / D', pitchLeft + pairW * 0.5, hudY + (compact ? 17 : 18));
    ctx.fillText('W / S', thrustLeft + pairW * 0.5, hudY + (compact ? 17 : 18));

    const leftRect = { x: pitchLeft, y: btnY, w: btnSize, h: btnSize };
    const rightRect = { x: pitchLeft + btnSize + btnGap, y: btnY, w: btnSize, h: btnSize };
    const upRect = { x: thrustLeft, y: btnY, w: btnSize, h: btnSize };
    const downRect = { x: thrustLeft + btnSize + btnGap, y: btnY, w: btnSize, h: btnSize };

    this.buttonBounds.left = leftRect;
    this.buttonBounds.right = rightRect;
    this.buttonBounds.up = upRect;
    this.buttonBounds.down = downRect;

    this._drawHudKeyButton(ctx, leftRect, 'left', input.left);
    this._drawHudKeyButton(ctx, rightRect, 'right', input.right);
    this._drawHudKeyButton(ctx, upRect, 'up', input.up);
    this._drawHudKeyButton(ctx, downRect, 'down', input.down);

    ctx.restore();
  }

  _drawHudJetSchematic(ctx, cx, cy, jet, scale) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    ctx.strokeStyle = 'rgba(220, 245, 255, 0.25)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, 34, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#e2f6fa';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.lineTo(4.5, -10);
    ctx.lineTo(22, 4);
    ctx.lineTo(22, 10);
    ctx.lineTo(7, 8);
    ctx.lineTo(13, 18);
    ctx.lineTo(6, 20);
    ctx.lineTo(0, 17);
    ctx.lineTo(-6, 20);
    ctx.lineTo(-13, 18);
    ctx.lineTo(-7, 8);
    ctx.lineTo(-22, 10);
    ctx.lineTo(-22, 4);
    ctx.lineTo(-4.5, -10);
    ctx.closePath();
    ctx.stroke();

    const eng0 = jet ? jet.enginesActive[0] && !jet.flamedOut && jet.engineSpool > 0.05 : false;
    const eng1 = jet ? jet.enginesActive[1] && !jet.flamedOut && jet.engineSpool > 0.05 : false;
    const engines = [
      { x: -3.5, y: 22.5, on: eng0, dead: jet && !jet.enginesActive[0] },
      { x: 3.5, y: 22.5, on: eng1, dead: jet && !jet.enginesActive[1] },
    ];
    for (const e of engines) {
      ctx.beginPath();
      ctx.arc(e.x, e.y, 3.2, 0, Math.PI * 2);
      if (e.on) {
        ctx.fillStyle = jet.afterburner > 0.3 ? '#ffbe73' : '#ffffff';
        ctx.fill();
      } else {
        ctx.strokeStyle = e.dead ? 'rgba(255, 105, 105, 0.7)' : 'rgba(220, 245, 255, 0.45)';
        ctx.stroke();
      }
    }

    const gearColor = jet && jet.onDeck ? '#7dffb3' : 'rgba(220, 245, 255, 0.85)';
    ctx.fillStyle = gearColor;
    for (const [gx, gy] of [[0, -14], [-8, 3], [8, 3]]) {
      ctx.beginPath();
      ctx.arc(gx, gy, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    if (jet && jet.caughtWireIndex >= 0) {
      ctx.fillStyle = '#7dffb3';
      ctx.beginPath();
      ctx.arc(0, 29, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  _drawHudKeyButton(ctx, rect, dir, active) {
    const r = 6;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(rect.x, rect.y, rect.w, rect.h, r);
    ctx.fillStyle = active ? '#ffffff' : 'rgba(255, 255, 255, 0.04)';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    const cx = rect.x + rect.w * 0.5;
    const cy = rect.y + rect.h * 0.5;
    const s = rect.w * 0.22;
    ctx.fillStyle = active ? '#02131d' : '#ffffff';
    ctx.beginPath();
    if (dir === 'up') {
      ctx.moveTo(cx, cy - s);
      ctx.lineTo(cx - s * 1.15, cy + s * 0.85);
      ctx.lineTo(cx + s * 1.15, cy + s * 0.85);
    } else if (dir === 'down') {
      ctx.moveTo(cx, cy + s);
      ctx.lineTo(cx - s * 1.15, cy - s * 0.85);
      ctx.lineTo(cx + s * 1.15, cy - s * 0.85);
    } else if (dir === 'left') {
      ctx.moveTo(cx - s, cy);
      ctx.lineTo(cx + s * 0.85, cy - s * 1.15);
      ctx.lineTo(cx + s * 0.85, cy + s * 1.15);
    } else {
      ctx.moveTo(cx + s, cy);
      ctx.lineTo(cx - s * 0.85, cy - s * 1.15);
      ctx.lineTo(cx - s * 0.85, cy + s * 1.15);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  _createStars(count) {
    const arr = [];
    for (let i = 0; i < count; i++) {
      arr.push({
        x: Math.random(),
        y: Math.random(),
        r: Math.random() > 0.82 ? 1.8 : 1.1,
        alpha: 0.25 + Math.random() * 0.75,
        speed: 0.8 + Math.random() * 2.2,
        phase: Math.random() * Math.PI * 2,
      });
    }
    return arr;
  }

  _createFogPuffs(count) {
    const arr = [];
    for (let i = 0; i < count; i++) {
      arr.push({
        x: i / count + Math.random() * 0.08,
        yOffset: -6 + (i % 4) * 14 + Math.random() * 14,
        radX: 110 + Math.random() * 165,
        radY: 22 + Math.random() * 34,
        speed: 4 + Math.random() * 11,
        alpha: 0.22 + Math.random() * 0.28,
      });
    }
    return arr;
  }

  _createClouds(count) {
    const arr = [];
    for (let i = 0; i < count; i++) {
      arr.push({
        x: Math.random(),
        y: 0.1 + Math.random() * 0.58,
        rx: 90 + Math.random() * 190,
        ry: 16 + Math.random() * 32,
        speed: 2 + Math.random() * 6,
        alpha: 0.35 + Math.random() * 0.55,
      });
    }
    return arr;
  }

  _createRain(count) {
    const arr = [];
    for (let i = 0; i < count; i++) {
      arr.push({
        x: Math.random(),
        y: Math.random(),
        speed: 520 + Math.random() * 320,
        len: 10 + Math.random() * 14,
      });
    }
    return arr;
  }

  _createGrainCanvas() {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const g = c.getContext('2d');
    const img = g.createImageData(128, 128);
    const data = img.data;
    for (let i = 0; i < data.length; i += 4) {
      const v = (Math.random() * 255) | 0;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return this.ctx.createPattern(c, 'repeat');
  }
}
