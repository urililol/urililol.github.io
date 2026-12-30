import type { MapDefinition, MapId, Vec2 } from '../types';
import { pointInPolygon } from '../sim/math';
import { MAP_LEBL } from './lebl';
import { MAP_LEMD } from './lemd';
import { MAP_LEPA } from './lepa';
import { loadImportedMaps } from './customMapsStorage';

export const BUILTIN_MAPS: MapDefinition[] = [MAP_LEBL, MAP_LEMD, MAP_LEPA];

export function getAllMaps(): MapDefinition[] {
  return [...BUILTIN_MAPS, ...loadImportedMaps()];
}

export function getMapDefinition(id: MapId): MapDefinition {
  return getAllMaps().find((m) => m.id === id) ?? MAP_LEBL;
}

/** Deep-clone a map definition so runway flips / custom runways never leak across shifts */
export function cloneMapDefinition(id: MapId): MapDefinition {
  const src = getMapDefinition(id);
  return JSON.parse(JSON.stringify(src)) as MapDefinition;
}

/** True when a world coordinate lies over sea/ocean water (works for coastal, inland, and island maps!) */
export function isPointInSea(pos: Vec2, map: MapDefinition): boolean {
  if (map.isIsland && map.landPolygon && map.landPolygon.length >= 3) {
    return !pointInPolygon(pos, map.landPolygon);
  }
  if (map.seaPolygon.length >= 3) {
    return pointInPolygon(pos, map.seaPolygon);
  }
  return false;
}
