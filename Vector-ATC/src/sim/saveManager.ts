import type { ClassicMapRecord, SaveGameData, SaveSlotSummary, TechId } from '../types';
import { getAllMaps, getMapDefinition } from '../maps';
import { TECH_NODES } from './techTree';

const STORAGE_KEY = 'vector_atc_save_v1';
const RECORDS_KEY = 'vector_atc_classic_records_v1';
export const SAVE_VERSION = 2;

const LEGACY_TECH_MAP: Record<string, TechId> = {
  custom_waypoints: 'waypoints_t1',
  rwy_24l: 'runway_slot_2',
  rwy_02: 'runway_slot_3',
};

const VALID_TECH_IDS = new Set<string>(TECH_NODES.map((n) => n.id));

function migrateTechList(raw: unknown): TechId[] {
  if (!Array.isArray(raw)) return [];
  const out = new Set<TechId>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const mapped = LEGACY_TECH_MAP[item] ?? item;
    if (VALID_TECH_IDS.has(mapped)) out.add(mapped as TechId);
  }
  return [...out];
}

function migrateSaveData(parsed: SaveGameData): SaveGameData | null {
  if (!parsed || typeof parsed !== 'object' || !parsed.mapId) return null;
  if (parsed.version !== 1 && parsed.version !== SAVE_VERSION) return null;

  // Verify the referenced map still exists (avoid corrupting LEBL if an imported map was deleted)
  const exists = getAllMaps().some((m) => m.id === parsed.mapId);
  if (!exists) return null;

  const eco = parsed.economy;
  const totalOps = (eco?.landedCount ?? 0) + (eco?.departedCount ?? 0);

  return {
    ...parsed,
    version: SAVE_VERSION,
    techResearched: migrateTechList(parsed.techResearched),
    techPurchased: migrateTechList(parsed.techPurchased),
    economy: {
      ...eco,
      redPoints: eco?.redPoints ?? 0,
      totalPointsEarned: eco?.totalPointsEarned ?? totalOps,
      claimedTierBonuses: Array.isArray(eco?.claimedTierBonuses) ? eco.claimedTierBonuses : [1],
    },
  };
}

export function saveGameToStorage(data: SaveGameData): { ok: boolean; error?: string } {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...data, version: SAVE_VERSION }));
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'No se pudo guardar en localStorage.',
    };
  }
}

export function loadGameFromStorage(): SaveGameData | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SaveGameData;
    return migrateSaveData(parsed);
  } catch {
    return null;
  }
}

export function getSavedGameSummary(): SaveSlotSummary | null {
  const data = loadGameFromStorage();
  if (!data) return null;
  const mapDef = getMapDefinition(data.mapId);
  return {
    version: data.version,
    savedAtIso: data.savedAtIso,
    mapId: data.mapId,
    mapName: mapDef.name,
    mode: data.mode,
    airportMode: data.airportMode,
    simTimeSec: data.simTimeSec,
    money: data.economy?.money ?? 0,
    landedCount: data.economy?.landedCount ?? 0,
    departedCount: data.economy?.departedCount ?? 0,
    aircraftCount: Array.isArray(data.aircraft) ? data.aircraft.length : 0,
  };
}

export function clearSavedGame(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

// ================= CLASSIC MODE PERSONAL BEST RECORDS =================
export function getClassicRecords(): Record<string, ClassicMapRecord> {
  try {
    const raw = localStorage.getItem(RECORDS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, ClassicMapRecord>) : {};
  } catch {
    return {};
  }
}

export function getClassicMapRecord(mapId: string): ClassicMapRecord | null {
  return getClassicRecords()[mapId] ?? null;
}

export function updateClassicMapRecord(
  mapId: string,
  score: number,
  skill: number,
  streak: number
): ClassicMapRecord {
  const all = getClassicRecords();
  const prev = all[mapId] ?? { bestScore: 0, bestSkill: 0, bestStreak: 0 };
  const next: ClassicMapRecord = {
    bestScore: Number(Math.max(prev.bestScore, score).toFixed(1)),
    bestSkill: Number(Math.max(prev.bestSkill, skill).toFixed(1)),
    bestStreak: Math.max(prev.bestStreak, streak),
  };
  all[mapId] = next;
  try {
    localStorage.setItem(RECORDS_KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
  return next;
}
