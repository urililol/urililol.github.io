import type { Vec2 } from '../types';

export const DEG_TO_RAD = Math.PI / 180;
export const RAD_TO_DEG = 180 / Math.PI;

/** Normalize heading into [0, 360) */
export function normalizeHeading(deg: number): number {
  let h = deg % 360;
  if (h < 0) h += 360;
  return h;
}

/** Format heading as 3 digits: 005, 240, 360 (000 -> 360 in aviation) */
export function formatHeading(deg: number): string {
  let rounded = Math.round(normalizeHeading(deg));
  if (rounded === 0) rounded = 360;
  return String(rounded).padStart(3, '0');
}

/** Signed shortest angular difference from -> to in [-180, +180] */
export function shortestTurnDelta(fromDeg: number, toDeg: number): number {
  let delta = normalizeHeading(toDeg) - normalizeHeading(fromDeg);
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  return delta;
}

/** Aviation heading (0=North/+Y, 90=East/+X) to unit Vec2 */
export function headingToVec(hdgDeg: number): Vec2 {
  const rad = hdgDeg * DEG_TO_RAD;
  return {
    x: Math.sin(rad),
    y: Math.cos(rad),
  };
}

/** Vec2 delta to aviation heading in [0, 360) */
export function vecToHeading(dx: number, dy: number): number {
  return normalizeHeading(Math.atan2(dx, dy) * RAD_TO_DEG);
}

/** Euclidean distance in NM */
export function distanceNm(a: Vec2, b: Vec2): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

/** Bearing from point `a` to point `b` in aviation degrees */
export function bearingDeg(from: Vec2, to: Vec2): number {
  return vecToHeading(to.x - from.x, to.y - from.y);
}

/**
 * Given a runway threshold and landing heading (e.g. 245°), compute:
 * - alongTrackNm: positive distance OUT along the approach centerline (before threshold)
 * - crossTrackNm: signed lateral offset from centerline (+ = right of approach path, - = left)
 */
export function runwayRelativeCoords(
  point: Vec2,
  threshold: Vec2,
  runwayHeadingDeg: number
): { alongTrackNm: number; crossTrackNm: number } {
  // Approach vector points FROM threshold OUT into the approach corridor (opposite of landing heading)
  const outDir = headingToVec(normalizeHeading(runwayHeadingDeg + 180));
  // Right-hand side of landing direction (heading + 90°)
  const rightDir = headingToVec(normalizeHeading(runwayHeadingDeg + 90));

  const dx = point.x - threshold.x;
  const dy = point.y - threshold.y;

  const alongTrackNm = dx * outDir.x + dy * outDir.y;
  const crossTrackNm = dx * rightDir.x + dy * rightDir.y;

  return { alongTrackNm, crossTrackNm };
}

/** Standard ray-casting point-in-polygon check */
export function pointInPolygon(p: Vec2, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;

    const intersect =
      yi > p.y !== yj > p.y &&
      p.x < ((xj - xi) * (p.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function formatAltitudeShort(altFt: number): string {
  const hundreds = Math.round(altFt / 100);
  if (hundreds >= 100) {
    return `FL${hundreds}`;
  }
  return String(hundreds).padStart(3, '0');
}

export function formatClock(simTimeSec: number): string {
  // Start shift at 12:00:00 UTC
  const totalSec = Math.floor(12 * 3600 + simTimeSec);
  const h = Math.floor(totalSec / 3600) % 24;
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatMoney(amount: number): string {
  if (!Number.isFinite(amount)) return '∞ €';
  const sign = amount < 0 ? '-' : '';
  return `${sign}€${Math.abs(Math.round(amount)).toLocaleString('es-ES')}`;
}
