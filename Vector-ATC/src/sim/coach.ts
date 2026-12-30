import type { SimulationEngine } from './engine';
import { distanceNm } from './math';

export interface CoachTip {
  id: string;
  tone: 'info' | 'warn';
  text: string;
}

const DISMISSED_KEY = 'vector_atc_dismissed_tips_v1';

/**
 * Lightweight contextual ATC Quick-Tip Coach:
 * Surfaces 1 high-value tactical tip at a time without clutter,
 * adapting to mode, wind, wake turbulence, ground bottlenecks, and first-60s onboarding.
 */
export class CoachEngine {
  private dismissed = new Set<string>();
  public muted = false;

  constructor() {
    try {
      const raw = window.localStorage.getItem(DISMISSED_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const id of parsed) this.dismissed.add(String(id));
        }
      }
    } catch {
      // ignore storage errors
    }
  }

  public dismissTip(id: string): void {
    this.dismissed.add(id);
    try {
      window.localStorage.setItem(DISMISSED_KEY, JSON.stringify([...this.dismissed]));
    } catch {
      // ignore
    }
  }

  public evaluate(engine: SimulationEngine): CoachTip | null {
    if (this.muted) return null;

    // 1. Live Wind Shift / Tailwind alert
    const primWx = engine.getAirportWeatherStatus(engine.map.airports[0]);
    if (primWx.recommendedFlip && !this.dismissed.has('TAILWIND_FLIP')) {
      return {
        id: 'TAILWIND_FLIP',
        tone: 'warn',
        text: `Viento en cola (${Math.round(primWx.tailwindKt)}kt) en ${engine.map.icao}: pulsa "⇄ INVERTIR" o escribe FLIP para ganar +15% bono de viento en cara.`,
      };
    }

    // 2. Live Wake Turbulence warning
    const wakeAc = engine.aircraft.find((a) => a.wakeWarning);
    if (wakeAc && !this.dismissed.has('HEAVY_WAKE')) {
      return {
        id: 'HEAVY_WAKE',
        tone: 'warn',
        text: `Estela turbulenta ICAO: ${wakeAc.callsign} sigue demasiado cerca a un HEAVY (${wakeAc.wakeRequiredNm ?? 5} NM mín.). Reduce velocidad (S 170) o abre separación.`,
      };
    }

    // 3. Advanced Mode ground bottleneck
    if (engine.airportMode === 'advanced' && engine.getBlockedGroundCount() > 0 && !this.dismissed.has('GROUND_BLOCK')) {
      return {
        id: 'GROUND_BLOCK',
        tone: 'warn',
        text: `Tráfico detenido en plataforma: pulsa [G] (✈ AEROPUERTO) para conectar taxiways o añadir un stand libre.`,
      };
    }

    // 4. Arrival close to threshold without ILS/VIS clearance
    const unalignedArr = engine.aircraft.find((a) => {
      if (a.operation !== 'ARR' || a.status !== 'AIRBORNE' || a.clearedIls || a.commandedIls || a.activeRouteId) return false;
      const rwy = engine.getRunwayById(a.assignedRunwayId);
      return distanceNm(a.pos, rwy.threshold) < 9.5;
    });
    if (unalignedArr && !this.dismissed.has('FINAL_NO_ILS')) {
      return {
        id: 'FINAL_NO_ILS',
        tone: 'info',
        text: `${unalignedArr.callsign} está a <9 NM: arrástralo hacia la pista o haz doble clic para autorizar ${engine.hasIls() ? 'ILS' : 'aproximación VISUAL'}.`,
      };
    }

    // 5. First-60-seconds mode-tailored onboarding hook
    const ops = engine.economy.landedCount + engine.economy.departedCount;
    if (ops === 0 && engine.simTimeSec < 70) {
      if (engine.airportMode === 'classic' && !this.dismissed.has('ONBOARD_CLASSIC')) {
        return {
          id: 'ONBOARD_CLASSIC',
          tone: 'info',
          text: `Tip rápido: arrastra un avión para vectorizarlo, suelta sobre la pista para ILS, y pulsa [T] para despegar salidas. Espaciado preciso sube tu Combo hasta ×2.5.`,
        };
      }
      if (engine.airportMode === 'simple' && !this.dismissed.has('ONBOARD_SIMPLE')) {
        return {
          id: 'ONBOARD_SIMPLE',
          tone: 'info',
          text: `Arquitecto TMA: pulsa [+WP] para diseñar waypoints propios, [R] para crear rutas STAR/SID y [M] para EXPANSIÓN (€) y pistas en ángulo.`,
        };
      }
      if (engine.airportMode === 'advanced' && !this.dismissed.has('ONBOARD_ADV')) {
        return {
          id: 'ONBOARD_ADV',
          tone: 'info',
          text: `Airport Tycoon: alinea llegadas por el embudo ámbar VISUAL 6.5NM para ganar 🟢/€ y pulsa [G] cuando quieras diseñar terminales, stands y taxiways.`,
        };
      }
    }

    return null;
  }
}
