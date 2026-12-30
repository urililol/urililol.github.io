import type {
  Airport,
  AirportWeatherStatus,
  FogBank,
  StormCell,
  Vec2,
  WeatherPreset,
  WindState,
} from '../types';
import {
  clamp,
  DEG_TO_RAD,
  distanceNm,
  formatHeading,
  headingToVec,
  normalizeHeading,
  shortestTurnDelta,
} from './math';

export class WeatherEngine {
  public wind: WindState;
  public targetWind: WindState;
  public fogBanks: FogBank[] = [];
  public stormCells: StormCell[] = [];
  public dynamicEnabled = true;

  private nextEventTimerSec = 110;
  private nextWindShiftTimerSec = 160;
  private nextEntityId = 1;

  constructor(initialWind: WindState) {
    this.wind = { ...initialWind };
    this.targetWind = { ...initialWind };
  }

  public reset(initialWind: WindState): void {
    this.wind = { ...initialWind };
    this.targetWind = { ...initialWind };
    this.fogBanks = [];
    this.stormCells = [];
    this.nextEventTimerSec = 105;
    this.nextWindShiftTimerSec = 150;
  }

  public step(dt: number, onWeatherAnnouncement?: (text: string) => void, mapIcao = 'TMA'): void {
    // 1. Smooth wind transition toward targetWind
    const hdgDiff = shortestTurnDelta(this.wind.fromDeg, this.targetWind.fromDeg);
    const maxDegStep = 0.8 * dt;
    if (Math.abs(hdgDiff) <= maxDegStep) {
      this.wind.fromDeg = this.targetWind.fromDeg;
    } else {
      this.wind.fromDeg = normalizeHeading(this.wind.fromDeg + Math.sign(hdgDiff) * maxDegStep);
    }
    const spdDiff = this.targetWind.speedKt - this.wind.speedKt;
    const maxSpdStep = 0.25 * dt;
    if (Math.abs(spdDiff) <= maxSpdStep) {
      this.wind.speedKt = this.targetWind.speedKt;
    } else {
      this.wind.speedKt += Math.sign(spdDiff) * maxSpdStep;
    }

    // 2. Move & age fog banks
    for (const fog of this.fogBanks) {
      fog.center.x += fog.vel.x * dt;
      fog.center.y += fog.vel.y * dt;
      fog.lifeSec -= dt;
    }
    this.fogBanks = this.fogBanks.filter((f) => f.lifeSec > 0);

    // 3. Move & age storm cells
    for (const cell of this.stormCells) {
      cell.center.x += cell.vel.x * dt;
      cell.center.y += cell.vel.y * dt;
      cell.lifeSec -= dt;
    }
    this.stormCells = this.stormCells.filter(
      (c) => c.lifeSec > 0 && Math.hypot(c.center.x, c.center.y) < 62
    );

    if (!this.dynamicEnabled) return;

    // 4. Periodic natural wind drift
    this.nextWindShiftTimerSec -= dt;
    if (this.nextWindShiftTimerSec <= 0) {
      this.nextWindShiftTimerSec = 180 + Math.random() * 140;
      const deltaDeg = (Math.random() - 0.5) * 36;
      this.targetWind.fromDeg = Math.round(normalizeHeading(this.targetWind.fromDeg + deltaDeg));
      this.targetWind.speedKt = Math.round(clamp(this.targetWind.speedKt + (Math.random() - 0.5) * 7, 4, 20));
    }

    // 5. Periodic natural weather events (storms or coastal fog)
    this.nextEventTimerSec -= dt;
    if (this.nextEventTimerSec <= 0) {
      this.nextEventTimerSec = 170 + Math.random() * 130;
      const roll = Math.random();
      if (roll < 0.45 && this.stormCells.length < 2) {
        this.spawnPassingStorm();
        onWeatherAnnouncement?.(`METEO: Célula tormentosa (CB) detectada entrando en el TMA de ${mapIcao}.`);
      } else if (roll < 0.8 && this.fogBanks.length === 0) {
        const vis = roll < 0.62 ? 420 : 180;
        this.spawnLocalizedFog({ x: 1.5, y: 0.5 }, 10.5, vis, 220);
        onWeatherAnnouncement?.(
          `METEO: Banco de niebla densa sobre ${mapIcao} (RVR ${vis} m). Comprueba mínimos ILS o desvía tráfico.`
        );
      }
    }
  }

  public applyPreset(preset: WeatherPreset, mapIcao = 'LEBL', defaultWind?: WindState): string {
    const baseW = defaultWind ?? { fromDeg: 240, speedKt: 9 };
    if (preset === 'clear') {
      this.fogBanks = [];
      this.stormCells = [];
      this.targetWind = { ...baseW };
      this.wind = { ...baseW };
      return `METEO: Tiempo despejado (CAVOK) en todo el TMA de ${mapIcao}. Viento ${formatHeading(baseW.fromDeg)}°/${Math.round(baseW.speedKt)}kt.`;
    }

    if (preset === 'fog_lebl') {
      this.fogBanks = [];
      this.spawnLocalizedFog({ x: 0.5, y: 0.2 }, 11.5, 360, 320);
      return `METEO: Banco de niebla densa sobre ${mapIcao} (RVR 360 m · requiere ILS CAT II). Los aeropuertos secundarios fuera del banco siguen abiertos.`;
    }

    if (preset === 'fog_all') {
      this.fogBanks = [];
      this.fogBanks.push({
        id: `FOG-${this.nextEntityId++}`,
        center: { x: 0, y: 0 },
        radiusNm: 58,
        visibilityM: 120,
        ceilingFt: 100,
        vel: { x: 0, y: 0 },
        lifeSec: 260,
        maxLifeSec: 260,
        widespread: true,
      });
      return 'METEO: ¡NIEBLA GENERALIZADA en todo el espacio aéreo (RVR 120 m · requiere ILS CAT III)! Sin CAT III, desvía llegadas fuera del TMA (DIV).';
    }

    if (preset === 'storms') {
      this.stormCells = [];
      this.spawnStormAt({ x: 15.5, y: 4.5 }, 6.5, 3);
      this.spawnStormAt({ x: -13.0, y: -9.5 }, 5.5, 2);
      return 'METEO: Tormentas convectivas (CB) activas en el TMA. Vectoriza aviones alrededor de los núcleos rojos/naranjas.';
    }

    // wind_shift: Flip opposite to base wind OR strong crosswind!
    const isNearBase = Math.abs(shortestTurnDelta(this.wind.fromDeg, baseW.fromDeg)) < 85;
    if (isNearBase) {
      const opp = Math.round(normalizeHeading(baseW.fromDeg + 180));
      this.targetWind = { fromDeg: opp, speedKt: 19 };
      this.wind = { fromDeg: opp, speedKt: 17 };
      return `METEO: Cambio brusco de viento a ${formatHeading(opp)}° / 19 kt. Considera invertir pistas en ${mapIcao}.`;
    } else {
      const cross = Math.round(normalizeHeading(baseW.fromDeg + 95));
      this.targetWind = { fromDeg: cross, speedKt: 21 };
      this.wind = { fromDeg: cross, speedKt: 19 };
      return `METEO: Fuerte viento cruzado (${formatHeading(cross)}° / 21 kt). Ideal para pista transversal o cruzada.`;
    }
  }

  private spawnLocalizedFog(center: Vec2, radiusNm: number, visibilityM: number, durationSec: number): void {
    const driftDir = headingToVec(normalizeHeading(this.wind.fromDeg + 180));
    this.fogBanks.push({
      id: `FOG-${this.nextEntityId++}`,
      center: { ...center },
      radiusNm,
      visibilityM,
      ceilingFt: visibilityM < 250 ? 150 : visibilityM < 500 ? 300 : 600,
      vel: { x: driftDir.x * 0.004, y: driftDir.y * 0.004 },
      lifeSec: durationSec,
      maxLifeSec: durationSec,
    });
  }

  private spawnPassingStorm(): void {
    // Spawn on upwind edge around 30-36 NM and drift across TMA
    const fromVec = headingToVec(this.wind.fromDeg);
    const perpVec = headingToVec(normalizeHeading(this.wind.fromDeg + 90));
    const lateral = (Math.random() - 0.5) * 26;
    const center: Vec2 = {
      x: fromVec.x * 32 + perpVec.x * lateral,
      y: fromVec.y * 32 + perpVec.y * lateral,
    };
    this.spawnStormAt(center, 5.5 + Math.random() * 2.5, Math.random() < 0.65 ? 3 : 2);
  }

  private spawnStormAt(center: Vec2, radiusNm: number, peakLevel: 2 | 3): void {
    const moveDir = headingToVec(normalizeHeading(this.wind.fromDeg + 180));
    const speedNmPerSec = (14 + Math.random() * 8) / 3600;

    // Generate authentic Endless ATC-style blocky NEXRAD weather cluster
    const cellStep = 1.45;
    const gridR = Math.ceil(radiusNm / cellStep);
    const blocks: { dx: number; dy: number; level: 1 | 2 | 3 }[] = [];

    for (let gx = -gridR; gx <= gridR; gx++) {
      for (let gy = -gridR; gy <= gridR; gy++) {
        const dx = gx * cellStep;
        const dy = gy * cellStep;
        const d = Math.hypot(dx, dy);
        // Organic irregular storm edge
        const noise = Math.sin(gx * 1.7 + gy * 2.3) * 1.1 + Math.cos(gx * 2.1 - gy * 1.3) * 0.8;
        const eff = d + noise;
        if (eff <= radiusNm) {
          let level: 1 | 2 | 3 = 1;
          if (eff < radiusNm * 0.38 && peakLevel === 3) level = 3;
          else if (eff < radiusNm * 0.68) level = 2;
          blocks.push({ dx, dy, level });
        }
      }
    }

    this.stormCells.push({
      id: `CB-${this.nextEntityId++}`,
      center: { ...center },
      radiusNm,
      intensity: peakLevel,
      blocks,
      vel: { x: moveDir.x * speedNmPerSec, y: moveDir.y * speedNmPerSec },
      lifeSec: 420,
      maxLifeSec: 420,
    });
  }

  public getVisibilityAt(pos: Vec2): { visibilityM: number; ceilingFt: number } {
    let minVis = 9999;
    let minCeiling = 10000;

    for (const fog of this.fogBanks) {
      if (fog.widespread) {
        minVis = Math.min(minVis, fog.visibilityM);
        minCeiling = Math.min(minCeiling, fog.ceilingFt);
        continue;
      }
      const d = distanceNm(pos, fog.center);
      if (d <= fog.radiusNm) {
        const core = fog.radiusNm * 0.72;
        if (d <= core) {
          minVis = Math.min(minVis, fog.visibilityM);
          minCeiling = Math.min(minCeiling, fog.ceilingFt);
        } else {
          const t = (d - core) / Math.max(0.1, fog.radiusNm - core);
          const blended = Math.round(fog.visibilityM + t * (4500 - fog.visibilityM));
          minVis = Math.min(minVis, blended);
          minCeiling = Math.min(minCeiling, Math.round(fog.ceilingFt + t * 1800));
        }
      }
    }

    return { visibilityM: minVis, ceilingFt: minCeiling };
  }

  /** Returns storm severity 0 (none) to 3 (severe CB core) at world position */
  public getStormIntensityAt(pos: Vec2): number {
    let peak = 0;
    for (const cell of this.stormCells) {
      if (distanceNm(pos, cell.center) > cell.radiusNm + 2.5) continue;
      for (const b of cell.blocks) {
        const bx = cell.center.x + b.dx;
        const by = cell.center.y + b.dy;
        if (Math.abs(pos.x - bx) <= 0.85 && Math.abs(pos.y - by) <= 0.85) {
          peak = Math.max(peak, b.level);
        }
      }
    }
    return peak;
  }

  /** Minimum visibility in meters supported by the player's current ILS tech */
  public static getMinVisibilityForIls(ilsLevel: 'VIS' | 'CAT I' | 'CAT II' | 'CAT III'): number {
    switch (ilsLevel) {
      case 'CAT III':
        return 75;
      case 'CAT II':
        return 300;
      case 'CAT I':
        return 550;
      default:
        return 1800;
    }
  }

  public evaluateRunwayWind(rwyHeadingDeg: number): {
    headwindKt: number;
    tailwindKt: number;
    crosswindKt: number;
    optimal: boolean;
  } {
    const angleDiffRad = shortestTurnDelta(rwyHeadingDeg, this.wind.fromDeg) * DEG_TO_RAD;
    const headwindKt = Math.cos(angleDiffRad) * this.wind.speedKt;
    const tailwindKt = Math.max(0, -headwindKt);
    const crosswindKt = Math.abs(Math.sin(angleDiffRad) * this.wind.speedKt);
    const optimal = headwindKt >= 5 && crosswindKt <= 12;
    return { headwindKt, tailwindKt, crosswindKt, optimal };
  }

  public evaluateAirportStatus(
    airport: Airport,
    playerIlsLevel: 'VIS' | 'CAT I' | 'CAT II' | 'CAT III'
  ): AirportWeatherStatus {
    const { visibilityM, ceilingFt } = this.getVisibilityAt(airport.position);
    const stormLvl = this.getStormIntensityAt(airport.position);
    const inStorm = stormLvl >= 3;

    let requiredCat: AirportWeatherStatus['requiredCat'] = 'VIS';
    if (visibilityM < 75) requiredCat = 'CLOSED';
    else if (visibilityM < 300) requiredCat = 'CAT III';
    else if (visibilityM < 550) requiredCat = 'CAT II';
    else if (visibilityM < 1800) requiredCat = 'CAT I';

    const playerMinVis = WeatherEngine.getMinVisibilityForIls(playerIlsLevel);

    // Compute wind components on airport's primary active runway
    const activeRwy = airport.runways.find((r) => r.active && (r.role ?? 'BOTH') !== 'CLOSED') ?? airport.runways[0];
    const rwWind = this.evaluateRunwayWind(activeRwy.heading);
    const { headwindKt, tailwindKt, crosswindKt } = rwWind;

    let canLand = true;
    let reason: string | undefined;

    if (inStorm) {
      canLand = false;
      reason = 'Tormenta CB sobre aeropuerto';
    } else if (visibilityM < playerMinVis) {
      canLand = false;
      reason = `Niebla ${visibilityM}m (requiere ${requiredCat})`;
    } else if (tailwindKt > 14) {
      reason = `Viento en cola fuerte (${Math.round(tailwindKt)}kt) — invierte pistas`;
    }

    return {
      icao: airport.icao,
      visibilityM,
      ceilingFt,
      inStorm,
      requiredCat,
      canLand,
      headwindKt,
      tailwindKt,
      crosswindKt,
      recommendedFlip: tailwindKt > 10,
      reason,
    };
  }

  public formatMetar(icao: string, pos: Vec2, simTimeSec: number): string {
    const totalMin = Math.floor((12 * 3600 + simTimeSec) / 60);
    const hh = String(Math.floor(totalMin / 60) % 24).padStart(2, '0');
    const mm = String(totalMin % 60).padStart(2, '0');

    const wDir = formatHeading(this.wind.fromDeg);
    const wSpd = String(Math.round(this.wind.speedKt)).padStart(2, '0');
    const { visibilityM, ceilingFt } = this.getVisibilityAt(pos);
    const stormNearby = this.stormCells.some((c) => distanceNm(c.center, pos) < 16);

    const visStr = visibilityM >= 9000 ? '9999' : String(Math.round(visibilityM / 50) * 50).padStart(4, '0');
    let wx = '';
    if (stormNearby) wx += ' TSRA';
    if (visibilityM < 1000) wx += ' FG';
    else if (visibilityM < 3500) wx += ' BR';

    const sky =
      visibilityM < 1000
        ? `OVC${String(Math.max(1, Math.round(ceilingFt / 100))).padStart(3, '0')}`
        : stormNearby
          ? 'SCT025CB'
          : 'CAVOK';

    return `${icao} 29${hh}${mm}Z ${wDir}${wSpd}KT ${visStr}${wx} ${sky}`;
  }
}
