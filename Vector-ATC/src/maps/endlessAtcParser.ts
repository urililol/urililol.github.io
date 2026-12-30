import type {
  Airport,
  CustomRoute,
  MapDefinition,
  NavFix,
  RestrictedZone,
  RouteLeg,
  Runway,
  TerrainZone,
  Vec2,
} from '../types';
import { clamp, distanceNm, headingToVec, normalizeHeading } from '../sim/math';

export interface EndlessImportResult {
  ok: boolean;
  map?: MapDefinition;
  error?: string;
  stats?: {
    runways: number;
    beacons: number;
    stars: number;
    sids: number;
    areas: number;
  };
}

interface ParsedSection {
  name: string;
  entries: Record<string, string[]>;
}

/**
 * Parse a single latitude or longitude token into decimal degrees.
 * Supports:
 * - Prefixed decimal: N43.6639, W118.408, E7.2141, S33.9
 * - Suffixed decimal: 43.6639N, 7.2141E
 * - DMS with symbols or dots: N51°28'18", N51.28.18.5, 51°28'18.4"N
 * - Plain signed decimal: 54.083, -4.623
 */
function parseLatLonToken(raw: string): { value: number; hasHemisphere: boolean } | null {
  const s = raw.trim().toUpperCase();
  if (!s) return null;

  let sign = 1;
  let hasHemisphere = false;
  let core = s;

  if (/^[NSEW]/.test(core)) {
    hasHemisphere = true;
    if (core[0] === 'S' || core[0] === 'W') sign = -1;
    core = core.slice(1).trim();
  } else if (/[NSEW]$/.test(core)) {
    hasHemisphere = true;
    const last = core[core.length - 1];
    if (last === 'S' || last === 'W') sign = -1;
    core = core.slice(0, -1).trim();
  }

  if (core.startsWith('-')) {
    sign *= -1;
    core = core.slice(1).trim();
  } else if (core.startsWith('+')) {
    core = core.slice(1).trim();
  }

  // DMS with degree/min/sec symbols: 51°28'18.5"
  const dmsSym = core.match(/^(\d+(?:\.\d+)?)\s*[°D]\s*(\d+(?:\.\d+)?)?\s*['′M]?\s*(\d+(?:\.\d+)?)?\s*["″S]?$/);
  if (dmsSym) {
    const d = parseFloat(dmsSym[1]);
    const m = dmsSym[2] ? parseFloat(dmsSym[2]) : 0;
    const sec = dmsSym[3] ? parseFloat(dmsSym[3]) : 0;
    return { value: sign * (d + m / 60 + sec / 3600), hasHemisphere };
  }

  // Dotted DMS: 51.28.18 or 51.28.18.5
  const dotParts = core.split('.');
  if (dotParts.length >= 3 && dotParts.every((p) => /^\d+$/.test(p))) {
    const d = parseInt(dotParts[0], 10);
    const m = parseInt(dotParts[1], 10);
    const sec = parseFloat(dotParts.length >= 4 ? `${dotParts[2]}.${dotParts[3]}` : dotParts[2]);
    return { value: sign * (d + m / 60 + sec / 3600), hasHemisphere };
  }

  // Plain decimal
  const num = Number(core);
  if (!Number.isFinite(num)) return null;
  return { value: sign * num, hasHemisphere };
}

/**
 * Convert a pair of tokens (lat, lon) OR relative NM offsets (x, y) into world Vec2 (NM from center).
 */
function parseCoordPair(
  tokA: string,
  tokB: string,
  center: { lat: number; lon: number } | null,
  decimalDegrees: boolean
): Vec2 | null {
  const a = parseLatLonToken(tokA);
  const b = parseLatLonToken(tokB);
  if (!a || !b) return null;

  const treatAsGeo =
    center !== null &&
    (a.hasHemisphere ||
      b.hasHemisphere ||
      decimalDegrees ||
      (Math.abs(a.value - center.lat) < 4.5 && Math.abs(b.value - center.lon) < 5.5));

  if (treatAsGeo && center) {
    const cosLat = Math.max(0.15, Math.cos((center.lat * Math.PI) / 180));
    const yNm = (a.value - center.lat) * 60;
    const xNm = (b.value - center.lon) * 60 * cosLat;
    return { x: Number(xNm.toFixed(3)), y: Number(yNm.toFixed(3)) };
  }

  // Relative NM offset (x, y) used by classic Endless ATC example.txt
  return { x: Number(a.value.toFixed(3)), y: Number(b.value.toFixed(3)) };
}

function flipRunwayDesignation(name: string, headingDeg: number): string {
  const oppHdg = normalizeHeading(headingDeg + 180);
  const numStr = String(Math.round(oppHdg / 10) || 36).padStart(2, '0');
  const suffixMatch = name.toUpperCase().match(/[LRC]$/);
  if (!suffixMatch) return numStr;
  const s = suffixMatch[0];
  const oppS = s === 'L' ? 'R' : s === 'R' ? 'L' : 'C';
  return `${numStr}${oppS}`;
}

function parseIniSections(rawText: string): ParsedSection[] {
  const sections: ParsedSection[] = [];
  let current: ParsedSection = { name: 'root', entries: {} };
  let activeKey: string | null = null;

  const lines = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  for (const rawLine of lines) {
    // Strip # or ; comments
    const commentIdx = rawLine.search(/[#;]/);
    const stripped = commentIdx >= 0 ? rawLine.slice(0, commentIdx) : rawLine;
    const trimmed = stripped.trim();
    if (!trimmed) continue;

    // Section header [airspace], [airport1], [approach1], [departure1], [area1], [runway26]...
    const secMatch = trimmed.match(/^\[([^\]]+)\]$/);
    if (secMatch) {
      current = { name: secMatch[1].trim().toLowerCase(), entries: {} };
      sections.push(current);
      activeKey = null;
      continue;
    }

    const startsWithIndent = /^[ \t]+/.test(stripped);
    const eqIdx = stripped.indexOf('=');

    if (!startsWithIndent && eqIdx > 0) {
      const key = stripped.slice(0, eqIdx).trim().toLowerCase();
      const val = stripped.slice(eqIdx + 1).trim();
      if (!current.entries[key]) current.entries[key] = [];
      if (val) current.entries[key].push(val);
      activeKey = key;
    } else if (activeKey && current.entries[activeKey]) {
      current.entries[activeKey].push(trimmed);
    }
  }

  return sections;
}

/** Extract all coordinate pairs (and optional altitude/speed/hold hints) from a route string/lines */
function parseRouteWaypoints(
  lines: string[],
  center: { lat: number; lon: number } | null,
  decimalDegrees: boolean,
  existingFixes: NavFix[]
): {
  routeName: string;
  waypoints: { pos?: Vec2; fixId?: string; altitudeFt?: number; speedKt?: number; holdAtEnd?: boolean }[];
} {
  if (lines.length === 0) return { routeName: '', waypoints: [] };

  // Detect route name on first line (e.g. "168, VEVAR7R, vevar seven romeo N44.2144, E7.1511" OR "BASIP7A, basip seven alpha")
  let routeName = '';
  const waypoints: { pos?: Vec2; fixId?: string; altitudeFt?: number; speedKt?: number; holdAtEnd?: boolean }[] = [];

  const firstLine = lines[0];
  const coordRegex = /([NS]?\d+(?:\.\d+)?(?:\.\d+)?(?:°\d+'(?:\d+(?:\.\d+)?)?"?)?[NS]?|-?\d+(?:\.\d+)?)\s*,\s*([EW]?\d+(?:\.\d+)?(?:\.\d+)?(?:°\d+'(?:\d+(?:\.\d+)?)?"?)?[EW]?|-?\d+(?:\.\d+)?)/gi;

  // Check if first line starts with a name/heading header
  const firstTokens = firstLine.split(',').map((t) => t.trim()).filter(Boolean);
  let startLineIdx = 0;

  // Try to pull name from first line if first token isn't clearly a geo coord
  if (firstTokens.length > 0) {
    const t0 = firstTokens[0];
    const t1 = firstTokens[1] ?? '';
    const isHdgThenName = /^\d{1,3}$/.test(t0) && /^[A-Z0-9_-]{2,12}$/i.test(t1.split(/\s+/)[0] ?? '');
    const isNameFirst = /^[A-Z][A-Z0-9_-]{1,12}$/i.test(t0.split(/\s+/)[0] ?? '') && !/^[NS]\d/i.test(t0);

    if (isHdgThenName) {
      routeName = t1.split(/\s+/)[0].toUpperCase();
    } else if (isNameFirst) {
      routeName = t0.split(/\s+/)[0].toUpperCase();
    }

    // Check if first line ALSO has embedded coordinates (like LFMN: `168, VEVAR7R, vevar N44.2144, E7.1511 ...`)
    const hasGeoInFirst = /[NS]\d+\.\d+/i.test(firstLine) || (firstTokens.length >= 4 && parseCoordPair(firstTokens[2], firstTokens[3], center, decimalDegrees) !== null);
    if (!hasGeoInFirst && (isHdgThenName || isNameFirst)) {
      startLineIdx = 1;
    }
  }

  const fixById = new Map(existingFixes.map((f) => [f.id.toUpperCase(), f]));

  for (let i = startLineIdx; i < lines.length; i++) {
    let line = lines[i].trim();
    if (!line) continue;

    // Strip leading route name header if we stayed on line 0
    if (i === 0 && routeName) {
      const idxName = line.toUpperCase().indexOf(routeName);
      if (idxName >= 0) {
        line = line.slice(idxName + routeName.length);
      }
    }

    const holdAtEnd = /\bhold\b/i.test(line);

    // Check if line references an existing beacon ID directly (e.g. "LESBA, 6000, 210" or "BISBO")
    const commaParts = line.split(',').map((p) => p.trim()).filter(Boolean);
    if (commaParts.length >= 1) {
      const candidateFix = fixById.get(commaParts[0].toUpperCase().replace(/^!/, ''));
      if (candidateFix) {
        let altFt: number | undefined;
        let spdKt: number | undefined;
        for (let k = 1; k < commaParts.length; k++) {
          const n = Number(commaParts[k]);
          if (Number.isFinite(n)) {
            if (n >= 1000 && n <= 25000) altFt = Math.round(n / 100) * 100;
            else if (n >= 140 && n <= 320) spdKt = Math.round(n / 5) * 5;
          }
        }
        waypoints.push({ fixId: candidateFix.id, pos: candidateFix.pos, altitudeFt: altFt, speedKt: spdKt, holdAtEnd });
        continue;
      }
    }

    // Extract coordinate pairs on this line (supports 1 pair per line or multiple pairs separated by spaces)
    // First try standard comma-separated line: "lat, lon [, alt] [, spd]"
    if (commaParts.length >= 2) {
      const p0 = parseCoordPair(commaParts[0], commaParts[1], center, decimalDegrees);
      if (p0 && Math.hypot(p0.x, p0.y) <= 130) {
        let altFt: number | undefined;
        let spdKt: number | undefined;
        let hasExtraCoordTokens = false;
        for (let k = 2; k < commaParts.length; k++) {
          const part = commaParts[k];
          if (/[NS]\d|[EW]\d/i.test(part)) {
            hasExtraCoordTokens = true;
            break;
          }
          const n = Number(part);
          if (Number.isFinite(n)) {
            if (n >= 1000 && n <= 25000) altFt = Math.round(n / 100) * 100;
            else if (n >= 140 && n <= 320) spdKt = Math.round(n / 5) * 5;
          }
        }
        waypoints.push({ pos: p0, altitudeFt: altFt, speedKt: spdKt, holdAtEnd });
        // Only fall through to multi-coord scanner if the line actually packs multiple coordinate pairs
        if (!hasExtraCoordTokens && !/\s+[NSEW]?\d/.test(commaParts[1])) continue;
      }
    }

    // Multi-coord scan on single line (e.g., "N44.2144, E7.1511 N43.8320, E7.3746" or "12, 0 18.6, 0 25, 16.5")
    let match: RegExpExecArray | null;
    coordRegex.lastIndex = 0;
    const foundHere: Vec2[] = [];
    while ((match = coordRegex.exec(line)) !== null) {
      const pt = parseCoordPair(match[1], match[2], center, decimalDegrees);
      if (pt && Math.hypot(pt.x, pt.y) <= 130) {
        // Avoid duplicating p0 if already added
        const prev = waypoints[waypoints.length - 1]?.pos;
        if (!prev || distanceNm(prev, pt) > 0.05) {
          foundHere.push(pt);
        }
      }
    }
    for (let f = 0; f < foundHere.length; f++) {
      waypoints.push({
        pos: foundHere[f],
        holdAtEnd: holdAtEnd && f === foundHere.length - 1,
      });
    }
  }

  return { routeName, waypoints };
}

/**
 * Parse a real Endless ATC custom airport (.txt) file into a full playable VECTOR ATC MapDefinition
 * complete with airports, runways, beacons, STARs ([approach*]), SIDs ([departure*]),
 * terrain/restricted areas ([area*]), boundary lines, and airlines!
 */
export function parseEndlessAtcFile(rawText: string, fileNameHint?: string): EndlessImportResult {
  if (!rawText || rawText.trim().length < 20) {
    return { ok: false, error: 'El archivo está vacío o es demasiado corto.' };
  }

  const sections = parseIniSections(rawText);
  if (sections.length === 0) {
    return { ok: false, error: 'No se encontraron secciones [airspace] o [airport1] válidas de Endless ATC.' };
  }

  const airspaceSec = sections.find((s) => s.name === 'airspace');
  const airportSecs = sections.filter((s) => /^airport\d*$/.test(s.name));
  const runwaySecs = sections.filter((s) => /^runway.+/.test(s.name));
  const approachSecs = sections.filter((s) => /^(approach|star)\d*$/.test(s.name));
  const departureSecs = sections.filter((s) => /^(departure|sid)\d*$/.test(s.name));
  const areaSecs = sections.filter((s) => /^(area|restricted|terrain)\d*$/.test(s.name));

  // 1. Parse [airspace] metadata
  const decimalDegrees =
    (airspaceSec?.entries['decimaldegrees']?.[0] ?? '').toLowerCase() === 'true';
  const magVar = Number(airspaceSec?.entries['magneticvar']?.[0] ?? 0) || 0;
  const globalElevFt = Number(airspaceSec?.entries['elevation']?.[0] ?? 50) || 50;
  const rawRadius = Number(airspaceSec?.entries['radius']?.[0] ?? 38) || 38;
  const airspaceRadiusNm = clamp(Math.round(rawRadius), 24, 52);

  let center: { lat: number; lon: number } | null = null;
  const centerLine =
    airspaceSec?.entries['center']?.[0] ??
    airportSecs[0]?.entries['position']?.[0] ??
    airportSecs[0]?.entries['center']?.[0];
  if (centerLine) {
    const parts = centerLine.split(',').map((p) => p.trim());
    if (parts.length >= 2) {
      const lat = parseLatLonToken(parts[0]);
      const lon = parseLatLonToken(parts[1]);
      if (lat && lon) center = { lat: lat.value, lon: lon.value };
    }
  }

  // 2. Parse primary & secondary airports + runways
  const airports: Airport[] = [];
  const rwyAliasMap = new Map<string, Runway>();

  for (let apIdx = 0; apIdx < Math.max(1, airportSecs.length); apIdx++) {
    const sec = airportSecs[apIdx];
    const fallbackCode = (fileNameHint ?? 'CUST')
      .replace(/\.[^.]+$/, '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 4) || `AP${apIdx + 1}`;

    const code = (
      sec?.entries['airportcode']?.[0] ??
      sec?.entries['code']?.[0] ??
      fallbackCode
    )
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 4) || fallbackCode;

    const apName = (sec?.entries['name']?.[0] ?? `Aeropuerto ${code}`).trim();
    const apElev = Number(sec?.entries['elevation']?.[0] ?? globalElevFt) || globalElevFt;

    let apPos: Vec2 = { x: 0, y: 0 };
    const posStr = sec?.entries['position']?.[0];
    if (posStr) {
      const pts = posStr.split(',').map((p) => p.trim());
      if (pts.length >= 2) {
        const parsed = parseCoordPair(pts[0], pts[1], center, decimalDegrees);
        if (parsed) apPos = parsed;
      }
    }

    const runways: Runway[] = [];
    const rwyLines = sec?.entries['runways'] ?? [];

    for (const line of rwyLines) {
      const cols = line.split(',').map((c) => c.trim()).filter((c) => c.length > 0);
      // Format A: rwy04R, 04R, N43.6467, E7.2024, 045, 9721, ...
      if (cols.length >= 5) {
        const alias = cols[0];
        const rwyName = cols[1].toUpperCase();
        const thr = parseCoordPair(cols[2], cols[3], center, decimalDegrees);
        const hdgRaw = Number(cols[4]);
        const lenRaw = cols[5] ? Number(cols[5]) : 9000;
        if (thr && Number.isFinite(hdgRaw)) {
          const hdg = normalizeHeading(hdgRaw + magVar);
          // Official Endless ATC runways = uses feet (e.g., 9721 ft)
          const lengthNm = clamp(
            Number.isFinite(lenRaw) && lenRaw > 400 ? lenRaw / 6076.12 : 1.6,
            0.75,
            2.45
          );
          const dir = headingToVec(hdg);
          const oppEnd = {
            x: Number((thr.x + dir.x * lengthNm).toFixed(3)),
            y: Number((thr.y + dir.y * lengthNm).toFixed(3)),
          };
          const oppName = flipRunwayDesignation(rwyName, hdg);
          const rwy: Runway = {
            id: `${code}-${rwyName}`,
            airportIcao: code,
            name: rwyName,
            oppositeName: oppName,
            threshold: thr,
            oppositeEnd: oppEnd,
            heading: Math.round(hdg),
            lengthNm: Number(lengthNm.toFixed(2)),
            ilsRangeNm: 18,
            glideslopeDeg: 3.0,
            active: true,
            role: 'BOTH',
            elevationFt: apElev,
          };
          runways.push(rwy);
          if (apIdx === 0 || !rwyAliasMap.has(alias.toLowerCase())) rwyAliasMap.set(alias.toLowerCase(), rwy);
          if (apIdx === 0 || !rwyAliasMap.has(rwyName.toLowerCase())) rwyAliasMap.set(rwyName.toLowerCase(), rwy);
          rwyAliasMap.set(rwy.id.toLowerCase(), rwy);
          continue;
        }
      }

      // Format B: short runway list in [airport1] referencing [runwayXX] blocks
      for (const tok of cols) {
        const block = runwaySecs.find(
          (rs) => rs.name === `runway${tok.toLowerCase()}` || rs.name === tok.toLowerCase()
        );
        if (!block) continue;
        const hdgRaw = Number(block.entries['heading']?.[0] ?? 90);
        const lenRaw = Number(block.entries['length']?.[0] ?? 2600);
        const posLine = block.entries['position']?.[0] ?? '';
        const pCols = posLine.split(',').map((s) => s.trim());
        const thr =
          pCols.length >= 2
            ? parseCoordPair(pCols[0], pCols[1], center, decimalDegrees) ?? apPos
            : apPos;
        const hdg = normalizeHeading(hdgRaw + magVar);
        const lengthNm = clamp(lenRaw <= 4500 ? lenRaw / 1852 : lenRaw / 6076.12, 0.75, 2.45);
        const dir = headingToVec(hdg);
        const rwyName = tok.toUpperCase();
        const rwy: Runway = {
          id: `${code}-${rwyName}`,
          airportIcao: code,
          name: rwyName,
          oppositeName: flipRunwayDesignation(rwyName, hdg),
          threshold: thr,
          oppositeEnd: { x: thr.x + dir.x * lengthNm, y: thr.y + dir.y * lengthNm },
          heading: Math.round(hdg),
          lengthNm: Number(lengthNm.toFixed(2)),
          ilsRangeNm: 18,
          glideslopeDeg: 3.0,
          active: true,
          role: 'BOTH',
          elevationFt: apElev,
        };
        runways.push(rwy);
        rwyAliasMap.set(rwyName.toLowerCase(), rwy);
        rwyAliasMap.set(block.name.toLowerCase(), rwy);
      }
    }

    // Fallback: standalone [runwayXX] blocks if [airport1] didn't list them
    if (runways.length === 0 && apIdx === 0 && runwaySecs.length > 0) {
      for (const block of runwaySecs) {
        const rwyName = block.name.replace(/^runway/, '').toUpperCase() || '27';
        const hdgRaw = Number(block.entries['heading']?.[0] ?? 270);
        const lenRaw = Number(block.entries['length']?.[0] ?? 2600);
        const pCols = (block.entries['position']?.[0] ?? '').split(',').map((s) => s.trim());
        const thr =
          pCols.length >= 2
            ? parseCoordPair(pCols[0], pCols[1], center, decimalDegrees) ?? { x: 0, y: 0 }
            : { x: 0, y: 0 };
        const hdg = normalizeHeading(hdgRaw + magVar);
        const lengthNm = clamp(lenRaw <= 4500 ? lenRaw / 1852 : lenRaw / 6076.12, 0.75, 2.45);
        const dir = headingToVec(hdg);
        const rwy: Runway = {
          id: `${code}-${rwyName}`,
          airportIcao: code,
          name: rwyName,
          oppositeName: flipRunwayDesignation(rwyName, hdg),
          threshold: thr,
          oppositeEnd: { x: thr.x + dir.x * lengthNm, y: thr.y + dir.y * lengthNm },
          heading: Math.round(hdg),
          lengthNm: Number(lengthNm.toFixed(2)),
          ilsRangeNm: 18,
          glideslopeDeg: 3.0,
          active: true,
          role: 'BOTH',
          elevationFt: apElev,
        };
        runways.push(rwy);
        rwyAliasMap.set(rwyName.toLowerCase(), rwy);
      }
    }

    if (runways.length > 0) {
      // Recenter primary airport position to average of its runways
      const avgX = runways.reduce((s, r) => s + (r.threshold.x + r.oppositeEnd.x) / 2, 0) / runways.length;
      const avgY = runways.reduce((s, r) => s + (r.threshold.y + r.oppositeEnd.y) / 2, 0) / runways.length;
      airports.push({
        icao: code,
        name: apName,
        position: { x: Number(avgX.toFixed(2)), y: Number(avgY.toFixed(2)) },
        elevationFt: apElev,
        runways,
        isSecondary: apIdx > 0,
      });
    }
  }

  if (airports.length === 0) {
    return {
      ok: false,
      error: 'No se encontraron pistas válidas en [airport1] o [runwayXX]. Revisa el formato del archivo Endless ATC.',
    };
  }

  // Normalize coordinates so primary airport sits cleanly near (0, 0)
  const shiftX = airports[0].position.x;
  const shiftY = airports[0].position.y;
  const shiftPt = (p: Vec2): Vec2 => ({
    x: Number((p.x - shiftX).toFixed(3)),
    y: Number((p.y - shiftY).toFixed(3)),
  });

  if (Math.hypot(shiftX, shiftY) > 0.25) {
    for (const ap of airports) {
      ap.position = shiftPt(ap.position);
      for (const r of ap.runways) {
        r.threshold = shiftPt(r.threshold);
        r.oppositeEnd = shiftPt(r.oppositeEnd);
      }
    }
  }

  // 3. Parse beacons -> NavFix[]
  const fixes: NavFix[] = [];
  const usedFixIds = new Set<string>();
  const addUniqueFix = (fix: NavFix): NavFix => {
    let id = fix.id.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 7) || `WP${fixes.length + 1}`;
    const base = id;
    let n = 2;
    while (usedFixIds.has(id)) {
      id = `${base.slice(0, 5)}${n++}`;
    }
    usedFixIds.add(id);
    const created: NavFix = { ...fix, id, name: fix.name || id };
    fixes.push(created);
    return created;
  };

  const beaconLines = [
    ...(airspaceSec?.entries['beacons'] ?? []),
    ...(sections.find((s) => s.name === 'beacons')?.entries['beacons'] ?? []),
  ];

  for (const line of beaconLines) {
    const cols = line.split(',').map((c) => c.trim());
    if (cols.length < 3) continue;
    let rawId = cols[0];
    let hidden = false;
    if (rawId.startsWith('!')) {
      hidden = true;
      rawId = rawId.slice(1);
    }
    if (cols[3]?.startsWith('!')) hidden = true;

    const ptRaw = parseCoordPair(cols[1], cols[2], center, decimalDegrees);
    if (!ptRaw) continue;
    const pt = Math.hypot(shiftX, shiftY) > 0.25 ? shiftPt(ptRaw) : ptRaw;
    if (Math.hypot(pt.x, pt.y) > airspaceRadiusNm * 1.45) continue;

    const dist = Math.hypot(pt.x, pt.y);
    const kind: NavFix['kind'] =
      dist >= airspaceRadiusNm * 0.52 ? 'ENTRY' : dist <= 13 ? 'IAF' : 'WAYPOINT';

    addUniqueFix({
      id: rawId,
      name: cols[4] || rawId,
      pos: pt,
      kind,
      defaultAltFt: dist >= airspaceRadiusNm * 0.52 ? Math.round((airports[0].elevationFt + 8500) / 500) * 500 : undefined,
      hidden,
    });
  }

  // Helper: snap coordinate to existing fix within 1.1 NM or create a procedure waypoint
  let procWpCounter = 1;
  const resolvePointToFix = (ptRaw: Vec2, prefix: string): NavFix => {
    const pt = Math.hypot(shiftX, shiftY) > 0.25 ? shiftPt(ptRaw) : ptRaw;
    let best: NavFix | null = null;
    let bestD = 1.1;
    for (const f of fixes) {
      const d = distanceNm(f.pos, pt);
      if (d < bestD) {
        bestD = d;
        best = f;
      }
    }
    if (best) return best;
    return addUniqueFix({
      id: `${prefix}${procWpCounter++}`,
      name: `${prefix}${procWpCounter - 1}`,
      pos: pt,
      kind: 'WAYPOINT',
      hidden: true,
    });
  };

  // 4. Parse [approach*] -> STAR CustomRoutes
  const predefinedRoutes: Omit<CustomRoute, 'id'>[] = [];
  let starCount = 0;
  let sidCount = 0;

  for (let aIdx = 0; aIdx < approachSecs.length; aIdx++) {
    const sec = approachSecs[aIdx];
    const rwyRef = (sec.entries['runway']?.[0] ?? '').split(',')[0].trim().toLowerCase();
    const matchedRwy = rwyAliasMap.get(rwyRef) ?? airports[0].runways[0];
    const beaconId = (sec.entries['beacon']?.[0] ?? '').split(',')[0].trim().toUpperCase();

    // Collect every route* or path entry inside [approach*]
    const routeKeys = Object.keys(sec.entries).filter((k) => /^route\d*$/.test(k) || k === 'path');
    if (routeKeys.length === 0 && beaconId) {
      const bFix = fixes.find((f) => f.id.toUpperCase() === beaconId);
      if (bFix) {
        predefinedRoutes.push({
          name: `${beaconId}1A`,
          kind: 'STAR',
          runwayId: matchedRwy.id,
          legs: [{ fixId: bFix.id, altitudeFt: Math.round((matchedRwy.elevationFt + 4000) / 500) * 500 }],
          autoFixId: bFix.id,
        });
        starCount++;
      }
      continue;
    }

    for (const rk of routeKeys) {
      const parsed = parseRouteWaypoints(sec.entries[rk], center, decimalDegrees, fixes);
      const legs: RouteLeg[] = [];
      const baseElev = matchedRwy.elevationFt;

      // Include trigger beacon first if specified and not already first
      if (beaconId) {
        const bFix = fixes.find((f) => f.id.toUpperCase() === beaconId);
        if (bFix) {
          bFix.kind = 'ENTRY';
          legs.push({ fixId: bFix.id, altitudeFt: Math.round((baseElev + 7000) / 500) * 500 });
        }
      }

      for (let w = 0; w < parsed.waypoints.length; w++) {
        const wp = parsed.waypoints[w];
        const fix = wp.fixId
          ? fixes.find((f) => f.id === wp.fixId)
          : wp.pos
            ? resolvePointToFix(wp.pos, 'ST')
            : undefined;
        if (!fix) continue;
        if (legs.length > 0 && legs[legs.length - 1].fixId === fix.id) continue;

        const frac = parsed.waypoints.length > 1 ? w / (parsed.waypoints.length - 1) : 1;
        const autoAlt = Math.round((baseElev + 7000 - frac * 4000) / 500) * 500;
        legs.push({
          fixId: fix.id,
          altitudeFt: wp.altitudeFt ?? autoAlt,
          speedKt: wp.speedKt ?? Math.round(220 - frac * 40),
          holdAtEnd: wp.holdAtEnd,
        });
      }

      if (legs.length > 0) {
        // Ensure first leg fix is an ENTRY so arrivals spawn from it & auto-assign!
        const firstFix = fixes.find((f) => f.id === legs[0].fixId);
        if (firstFix) {
          firstFix.kind = 'ENTRY';
          firstFix.hidden = false;
          if (!firstFix.defaultAltFt) firstFix.defaultAltFt = Math.round((baseElev + 8500) / 500) * 500;
        }
        predefinedRoutes.push({
          name: (parsed.routeName || `${beaconId || `STAR${aIdx + 1}`}`).slice(0, 12),
          kind: 'STAR',
          runwayId: matchedRwy.id,
          legs,
          autoFixId: firstFix?.id,
        });
        starCount++;
      }
    }
  }

  // 5. Parse [departure*] -> SID CustomRoutes
  for (let dIdx = 0; dIdx < departureSecs.length; dIdx++) {
    const sec = departureSecs[dIdx];
    const rwyRef = (sec.entries['runway']?.[0] ?? '').split(',')[0].trim().toLowerCase();
    const matchedRwy = rwyAliasMap.get(rwyRef) ?? airports[0].runways[0];
    const routeKeys = Object.keys(sec.entries).filter((k) => /^route\d*$/.test(k) || k === 'path');

    for (const rk of routeKeys) {
      const parsed = parseRouteWaypoints(sec.entries[rk], center, decimalDegrees, fixes);
      const legs: RouteLeg[] = [];
      const baseElev = matchedRwy.elevationFt;

      for (let w = 0; w < parsed.waypoints.length; w++) {
        const wp = parsed.waypoints[w];
        const fix = wp.fixId
          ? fixes.find((f) => f.id === wp.fixId)
          : wp.pos
            ? resolvePointToFix(wp.pos, 'SD')
            : undefined;
        if (!fix) continue;
        if (legs.length > 0 && legs[legs.length - 1].fixId === fix.id) continue;

        const frac = parsed.waypoints.length > 1 ? w / (parsed.waypoints.length - 1) : 1;
        const autoAlt = Math.round((baseElev + 5000 + frac * 5500) / 500) * 500;
        legs.push({
          fixId: fix.id,
          altitudeFt: wp.altitudeFt ?? autoAlt,
          speedKt: wp.speedKt,
        });
      }

      if (legs.length > 0) {
        // Promote final SID fix into an EXIT fix so departures target & auto-follow this SID!
        const lastFix = fixes.find((f) => f.id === legs[legs.length - 1].fixId);
        if (lastFix) {
          lastFix.kind = 'EXIT';
          lastFix.hidden = false;
        }
        predefinedRoutes.push({
          name: (parsed.routeName || `SID${dIdx + 1}`).slice(0, 12),
          kind: 'SID',
          runwayId: matchedRwy.id,
          legs,
          autoFixId: lastFix?.id,
        });
        sidCount++;
      }
    }
  }

  // Ensure every imported map has at least 4 ENTRY and 4 EXIT fixes so traffic flows smoothly
  const ensureCardinalFixes = (kind: 'ENTRY' | 'EXIT', bearings: number[], prefix: string): void => {
    const existing = fixes.filter((f) => f.kind === kind);
    if (existing.length >= 2) return;
    const r = airspaceRadiusNm * 0.86;
    for (let i = 0; i < bearings.length; i++) {
      const v = headingToVec(bearings[i]);
      addUniqueFix({
        id: `${prefix}${i + 1}`,
        name: `${prefix}${i + 1}`,
        pos: { x: Number((v.x * r).toFixed(1)), y: Number((v.y * r).toFixed(1)) },
        kind,
        defaultAltFt: kind === 'ENTRY' ? Math.round((airports[0].elevationFt + 8500) / 500) * 500 : undefined,
      });
    }
  };
  ensureCardinalFixes('ENTRY', [35, 130, 225, 315], 'IN');
  ensureCardinalFixes('EXIT', [0, 90, 180, 270], 'OUT');

  // 6. Parse [area*] -> TerrainZone (MSA) or RestrictedZone
  const terrainZones: TerrainZone[] = [];
  const restrictedZones: RestrictedZone[] = [];
  for (let i = 0; i < areaSecs.length; i++) {
    const sec = areaSecs[i];
    const name = (sec.entries['name']?.[0] ?? `Área ${i + 1}`).trim();
    const altVal = Number(
      sec.entries['altitude']?.[0] ??
        sec.entries['msa']?.[0] ??
        sec.entries['floor']?.[0] ??
        0
    );
    const ptLines =
      sec.entries['points'] ??
      sec.entries['polygon'] ??
      sec.entries['boundary'] ??
      sec.entries['draw'] ??
      [];
    const poly: Vec2[] = [];
    for (const ln of ptLines) {
      const parsed = parseRouteWaypoints([ln], center, decimalDegrees, []);
      for (const w of parsed.waypoints) {
        if (w.pos) poly.push(Math.hypot(shiftX, shiftY) > 0.25 ? shiftPt(w.pos) : w.pos);
      }
    }
    if (poly.length < 3) continue;

    if (altVal >= 1000) {
      terrainZones.push({
        id: `area-t-${i + 1}`,
        name,
        msaFt: Math.round(altVal / 100) * 100,
        peakFt: Math.max(0, Math.round(altVal - 1000)),
        polygon: poly,
      });
    } else {
      restrictedZones.push({
        id: `area-r-${i + 1}`,
        name,
        kind: 'nature',
        description: `Zona restringida importada (${name})`,
        polygon: poly,
      });
    }
  }

  // 7. Optional coastline / sector boundary lines
  const coastline: Vec2[] = [];
  const sectorPolylines: Vec2[][] = [];
  const boundaryLines = [
    ...(airspaceSec?.entries['coastline'] ?? []),
    ...(airspaceSec?.entries['boundary'] ?? []),
  ];
  for (const ln of boundaryLines) {
    const parsed = parseRouteWaypoints([ln], center, decimalDegrees, []);
    const pts = parsed.waypoints
      .map((w) => w.pos)
      .filter((p): p is Vec2 => Boolean(p))
      .map((p) => (Math.hypot(shiftX, shiftY) > 0.25 ? shiftPt(p) : p));
    if (pts.length > 0) coastline.push(...pts);
  }
  if (coastline.length >= 2) sectorPolylines.push(coastline);

  // 8. Optional airlines list
  const customAirlines: string[] = [];
  const airlineLines = [
    ...(airspaceSec?.entries['airlines'] ?? []),
    ...(airportSecs[0]?.entries['airlines'] ?? []),
  ];
  for (const ln of airlineLines) {
    const tok = ln.split(',')[0].trim().toUpperCase();
    if (/^[A-Z]{3}$/.test(tok)) customAirlines.push(tok);
  }

  const prim = airports[0];
  const r0 = prim.runways[0];
  const flipIndices = prim.runways.map((_, idx) => idx);
  const cfgNormal = prim.runways.map((r) => r.name).slice(0, 3).join('/');
  const cfgFlip = prim.runways.map((r) => r.oppositeName).slice(0, 3).join('/');

  const map: MapDefinition = {
    id: `EATC-${prim.icao}`,
    icao: prim.icao,
    name: prim.name,
    subtitle: `${prim.name} (${prim.icao}) · Endless ATC Import`,
    difficulty: prim.runways.length >= 3 ? 'Alta' : 'Media',
    badgeTag: `Importado · ${prim.runways.length} pistas · ${starCount} STAR / ${sidCount} SID`,
    description: `Mapa importado de Endless ATC (${fixes.filter((f) => !f.hidden).length} beacons, ${starCount} STARs, ${sidCount} SIDs, ${terrainZones.length + restrictedZones.length} áreas).`,
    airspaceRadiusNm,
    previewRadiusNm: airspaceRadiusNm + 12,
    initialWind: {
      fromDeg: Math.round(normalizeHeading(r0.heading)),
      speedKt: 8,
    },
    airports,
    seaPolygon: [],
    coastline,
    sectorPolylines,
    rivers: [],
    terrainZones,
    restrictedZones,
    fixes,
    flipRunwayIndices: flipIndices,
    configLabels: [cfgNormal, cfgFlip],
    starterTerminal: { name: `TERMINAL ${prim.icao}`, side: 1 },
    focusCenter: { x: 0.15, y: 0.15 },
    secondarySuggestions: ['ALT1', 'ALT2', 'ALT3'],
    isEndlessImport: true,
    predefinedRoutes,
    customAirlines: customAirlines.length > 0 ? customAirlines : undefined,
  };

  return {
    ok: true,
    map,
    stats: {
      runways: airports.reduce((s, a) => s + a.runways.length, 0),
      beacons: fixes.length,
      stars: starCount,
      sids: sidCount,
      areas: terrainZones.length + restrictedZones.length,
    },
  };
}

/**
 * Authentic sample Endless ATC custom airport file (Nice Côte d'Azur — LFMN)
 * using real Endless ATC syntax so players can test 1-click import immediately!
 */
export const SAMPLE_ENDLESS_LFMN_TXT = `# Endless ATC Custom Airport Example — Nice Côte d'Azur (LFMN)
[airspace]
center = N43.6584, E7.2159
radius = 36
elevation = 12
magneticvar = 2
beacons =
  BISBO, N43.4705, E7.1725, 0, BISBO
  NERAS, N43.4157, E7.8242, 0, NERAS
  KESAK, N43.3007, E8.1026, 0, KESAK
  VEVAR, N44.0850, E7.0120, 0, VEVAR
  AMFOU, N43.5250, E6.5200, 0, AMFOU
  BORDI, N43.7820, E7.7850, 0, BORDI
  IRMAR, N43.9650, E7.5500, 0, IRMAR
  LONS, N43.3900, E6.6800, 0, LONS
  NICE, N43.6200, E7.1400, 0, NICE VOR

[airport1]
name = Nice Côte d'Azur
airportcode = LFMN
elevation = 12
runways =
  rwy04L, 04L, N43.6518, E7.2040, 044, 8622, 0, 0
  rwy04R, 04R, N43.6467, E7.2024, 044, 9721, 0, 0

[approach1]
runway = rwy04L
beacon = VEVAR
route1 = 165, VEVAR7R, vevar seven romeo
  N44.0850, E7.0120, 9000, 230
  N43.7500, E6.9200, 6000, 210
  N43.4705, E7.1725, 3500, 190

[approach2]
runway = rwy04L
beacon = KESAK
route1 = 290, KESAK7R, kesak seven romeo
  N43.3007, E8.1026, 9000, 230
  N43.4157, E7.8242, 6000, 210
  N43.4705, E7.1725, 3500, 190

[approach3]
runway = rwy04L
beacon = AMFOU
route1 = 085, AMFOU7R, amfou seven romeo
  N43.5250, E6.5200, 8000, 220
  N43.3900, E6.6800, 5000, 200
  N43.4705, E7.1725, 3000, 185

[departure1]
runway = rwy04R
route1 = BORDI6A, bordi six alpha
  N43.6950, E7.3800, 5000
  N43.7820, E7.7850, 10000
route2 = IRMAR6A, irmar six alpha
  N43.7400, E7.3600, 6000
  N43.9650, E7.5500, 11000
route3 = LONS6A, lons six alpha
  N43.5600, E7.2800, 5000
  N43.3900, E6.6800, 10000

[area1]
name = Alpes Marítimos
altitude = 8500
points =
  N43.8200, E6.7200
  N44.1800, E6.8500
  N44.1600, E7.5800
  N43.8500, E7.4800
`;
