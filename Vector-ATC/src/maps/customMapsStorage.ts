import type { MapDefinition } from '../types';

const IMPORTED_MAPS_KEY = 'vector_atc_imported_maps_v1';

export function loadImportedMaps(): MapDefinition[] {
  try {
    const raw = localStorage.getItem(IMPORTED_MAPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MapDefinition[]) : [];
  } catch {
    return [];
  }
}

export function saveImportedMap(map: MapDefinition): MapDefinition[] {
  const existing = loadImportedMaps().filter((m) => m.id !== map.id);
  const next = [...existing, map];
  try {
    localStorage.setItem(IMPORTED_MAPS_KEY, JSON.stringify(next));
  } catch {
    // ignore quota error
  }
  return next;
}

export function removeImportedMap(mapId: string): MapDefinition[] {
  const next = loadImportedMaps().filter((m) => m.id !== mapId);
  try {
    localStorage.setItem(IMPORTED_MAPS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}
