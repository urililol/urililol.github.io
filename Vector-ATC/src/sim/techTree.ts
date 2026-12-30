import type {
  GameMode,
  TechId,
  TechNodeDef,
  TechProgressState,
  TechTier,
  TierMilestoneDef,
} from '../types';

export const WAYPOINT_PLACE_COST_EUR = 350;
export const SIMPLE_RUNWAY_COSTS_EUR = [0, 8000, 14000, 20000];
export const SIMPLE_RUNWAY_BUILD_COST_EUR = 8000;
export const SECONDARY_AIRPORT_BUILD_COST_EUR = 10000;

/** Streamlined direct-€ Airspace Expansion catalog exclusive to Modo Simple (Arquitecto TMA) */
export interface SimpleExpansionItem {
  id: TechId;
  icon: string;
  name: string;
  description: string;
  costEur: number;
  requires?: TechId;
}

export const SIMPLE_EXPANSIONS: SimpleExpansionItem[] = [
  {
    id: 'ils_cat2',
    icon: '⊿₂',
    name: 'ILS Categoría II',
    description: 'Localizador 20 NM y aterrizajes con niebla densa hasta RVR 300 m.',
    costEur: 5000,
  },
  {
    id: 'ils_cat3',
    icon: '⊿₃',
    name: 'ILS Categoría III (Autoland)',
    description: 'Aterrizaje todo-tiempo hasta RVR 75 m + 15% bono de ingresos.',
    costEur: 9500,
    requires: 'ils_cat2',
  },
  {
    id: 'heavy_license',
    icon: '✈H',
    name: 'Tráfico Heavy & Super-Heavy',
    description: 'Habilita A333, B789, A359 y A388/B748 con pagos de €2.100–€3.650.',
    costEur: 6500,
  },
  {
    id: 'secondary_airport',
    icon: '🧭',
    name: 'Aeropuertos Secundarios',
    description: 'Construye hasta 3 aeropuertos alternativos en tierra firme para desvíos.',
    costEur: 10000,
  },
  {
    id: 'auto_takeoff',
    icon: '▶',
    name: 'Torre Auto-Despegue',
    description: 'Lanza salidas listas en cabecera automáticamente cuando la pista esté libre.',
    costEur: 6500,
  },
  {
    id: 'auto_ils_capture',
    icon: '⊕',
    name: 'Asistente APP Auto-ILS',
    description: 'Autoriza ILS automáticamente a llegadas alineadas en el cono final.',
    costEur: 7500,
  },
];

/**
 * Rail Route-style Tier Progression Bar:
 * Tracks total Ops Points earned (Green + Red) to unlock Tier 1 -> Tier 2 -> Tier 3 -> Tier 4,
 * granting milestone Red Point & Money bonuses along the track!
 */
export const TIER_MILESTONES: TierMilestoneDef[] = [
  {
    tier: 1,
    pointsRequired: 0,
    label: 'Tier 1',
    subtitle: 'Control Visual y Fundamentos',
    bonusRedPoints: 0,
    bonusMoney: 0,
  },
  {
    tier: 2,
    pointsRequired: 8,
    label: 'Tier 2',
    subtitle: 'IFR, Rutas y Expansión',
    bonusRedPoints: 3,
    bonusMoney: 3000,
  },
  {
    tier: 3,
    pointsRequired: 20,
    label: 'Tier 3',
    subtitle: 'Automatización TMA y Red Regional',
    bonusRedPoints: 4,
    bonusMoney: 6000,
  },
  {
    tier: 4,
    pointsRequired: 38,
    label: 'Tier 4',
    subtitle: 'Megahub Intercontinental Todo-Tiempo',
    bonusRedPoints: 6,
    bonusMoney: 12000,
  },
];

export const TECH_NODES: TechNodeDef[] = [
  // ===================== TIER 1 — FUNDAMENTOS (0 pts) =====================
  {
    id: 'radar_primary',
    tier: 1,
    pointColor: 'green',
    category: 'radar',
    icon: '📡',
    name: 'Radar Primario 38 NM',
    shortName: 'Radar 38 NM',
    description:
      'Sustituye los reportes por radio fuera de 14 NM por seguimiento radar en tiempo real en todo el sector TMA de 38 NM.',
    effectSummary: 'Cobertura radar continua de 14 NM → 38 NM',
    previewKind: 'radar',
    rpCost: 2,
    moneyCost: 2500,
    requires: [],
  },
  {
    id: 'waypoints_t1',
    tier: 1,
    pointColor: 'green',
    category: 'nav',
    icon: '◆',
    name: 'Red de Waypoints I (10 WP)',
    shortName: 'Waypoints (10)',
    description:
      'Habilita la colocación libre de hasta 10 waypoints personalizados donde quieras en el mapa para navegar con DCT y preparar futuras rutas.',
    effectSummary: 'Capacidad de waypoints: 0 → 10 WP propios (€450 c/u)',
    previewKind: 'nav',
    rpCost: 2,
    moneyCost: 1500,
    requires: [],
  },
  {
    id: 'ils_cat1',
    tier: 1,
    pointColor: 'green',
    category: 'ils',
    icon: '⊿',
    name: 'ILS Categoría I',
    shortName: 'ILS CAT I',
    description:
      'Instala localizador y senda de planeo ILS (18 NM) en tus pistas. Sustituye la aproximación visual y permite operar hasta RVR 800 m.',
    effectSummary: 'Activa haz ILS 18 NM + mínimos RVR 800 m',
    previewKind: 'ils',
    rpCost: 3,
    moneyCost: 4000,
    requires: [],
  },
  {
    id: 'ptl_vectors',
    tier: 1,
    pointColor: 'green',
    category: 'radar',
    icon: '↗',
    name: 'Vectores Predictivos (PTL)',
    shortName: 'Vectores PTL',
    description:
      'Proyecta delante de cada aeronave su posición futura a 1 minuto para anticipar convergencias y alineaciones con máxima precisión.',
    effectSummary: 'Activa líneas predictivas de 1 minuto en radar',
    previewKind: 'radar',
    rpCost: 1,
    moneyCost: 1000,
    requires: [],
  },
  {
    id: 'pilot_comms',
    tier: 1,
    pointColor: 'green',
    category: 'auto',
    icon: '⚡',
    name: 'DataLink / CPDLC Rápido',
    shortName: 'CPDLC Rápido',
    description:
      'Transmisión digital de autorizaciones a cabina: reduce el retardo de respuesta del piloto a la mitad (~1,1 s frente a ~3,0 s).',
    effectSummary: 'Reacción de pilotos 2× más rápida al confirmar OK',
    previewKind: 'auto',
    rpCost: 2,
    moneyCost: 2000,
    requires: [],
  },
  {
    id: 'rapid_exit',
    tier: 1,
    pointColor: 'green',
    category: 'airport',
    icon: '⚡',
    name: 'Salidas Rápidas RET (30°)',
    shortName: 'Salidas RET 30°',
    description:
      'Desbloquea vías de salida rápida a 30° (RET) en mitad de pista (42%–78%) con luces ICAO verde/amarillo y RETILs 3-2-1. Sin esta mejora, las salidas normales (90°) solo se conectan en la punta de pista.',
    effectSummary: 'Desbloquea herramienta ⚡ RET 30° en mitad de pista · Ocupación 17s → 8s · Rodaje +30%',
    previewKind: 'airport',
    rpCost: 2,
    moneyCost: 2500,
    requires: [],
  },
  {
    id: 'holding_patterns',
    tier: 1,
    pointColor: 'green',
    category: 'nav',
    icon: '⟳',
    name: 'Patrones de Espera (HOLD)',
    shortName: 'Esperas HOLD',
    description:
      'Autoriza hipódromos estándar de espera sobre cualquier waypoint o posición actual para absorber picos de tráfico o esperar a que despeje el clima.',
    effectSummary: 'Desbloquea orden HOLD en MCP y consola',
    previewKind: 'nav',
    rpCost: 3,
    moneyCost: 2500,
    requires: [],
  },
  {
    id: 'radar_stca',
    tier: 1,
    pointColor: 'green',
    category: 'radar',
    icon: '⚠',
    name: 'Alertas STCA Predictivas',
    shortName: 'STCA Auto',
    description:
      'Sistema anticolisión temprano: ilumina anillos de precaución amarillos a 4,2 NM / 1.350 ft antes de perder separación mínima.',
    effectSummary: 'Avisos preventivos de proximidad STCA + MSA',
    previewKind: 'radar',
    rpCost: 2,
    moneyCost: 1800,
    requires: [],
  },

  // ===================== TIER 2 — IFR, RUTAS Y EXPANSIÓN (8 pts) =====================
  {
    id: 'radar_ssr',
    tier: 2,
    pointColor: 'green',
    category: 'radar',
    icon: '◎',
    name: 'Radar Secundario (SSR · 50 NM)',
    shortName: 'SSR 50 NM',
    description:
      'Detecta aeronaves en color gris a 50 NM antes de cruzar tu frontera TMA, dándote margen para planificar la secuencia de llegadas.',
    effectSummary: 'Pre-detección gris a 50 NM + velocidad completa',
    previewKind: 'radar',
    rpCost: 4,
    moneyCost: 4500,
    requires: ['radar_primary'],
  },
  {
    id: 'weather_radar',
    tier: 2,
    pointColor: 'green',
    category: 'radar',
    icon: '⛈',
    name: 'Radar Meteorológico NEXRAD',
    shortName: 'Radar Meteo',
    description:
      'Muestra la intensidad real de células convectivas CB (núcleos rojos severos) y los valores exactos de visibilidad RVR en los bancos de niebla.',
    effectSummary: 'Telemetría RVR en niebla + núcleos CB severos',
    previewKind: 'weather',
    rpCost: 3,
    moneyCost: 3500,
    requires: ['radar_primary'],
  },
  {
    id: 'ils_cat2',
    tier: 2,
    pointColor: 'green',
    category: 'ils',
    icon: '⊿₂',
    name: 'ILS Categoría II',
    shortName: 'ILS CAT II',
    description:
      'Extiende el localizador ILS hasta 20 NM y rebaja los mínimos meteorológicos hasta RVR 300 m, evitando desvíos con niebla moderada/densa.',
    effectSummary: 'Alcance ILS 20 NM + operación hasta RVR 300 m',
    previewKind: 'ils',
    rpCost: 5,
    moneyCost: 6500,
    requires: ['ils_cat1'],
  },
  {
    id: 'star_routes',
    tier: 2,
    pointColor: 'green',
    category: 'nav',
    icon: '↴',
    name: 'Editor de Llegadas (STAR)',
    shortName: 'Rutas STAR',
    description:
      'Crea procedimientos de llegada encadenando tus waypoints con restricciones de altitud y velocidad hasta interceptar el ILS automáticamente.',
    effectSummary: 'Constructor visual STAR + auto-asignación',
    previewKind: 'nav',
    rpCost: 5,
    moneyCost: 4500,
    requires: ['waypoints_t1'],
  },
  {
    id: 'sid_routes',
    tier: 2,
    pointColor: 'green',
    category: 'nav',
    icon: '↱',
    name: 'Editor de Salidas (SID)',
    shortName: 'Rutas SID',
    description:
      'Diseña rutas de salida personalizadas para cada pista: los despegues ascienden y navegan solos hasta abandonar el TMA.',
    effectSummary: 'Constructor visual SID + salida automática',
    previewKind: 'nav',
    rpCost: 5,
    moneyCost: 4500,
    requires: ['waypoints_t1'],
  },
  {
    id: 'runway_slot_2',
    tier: 2,
    pointColor: 'green',
    category: 'airport',
    icon: '🛫₂',
    name: 'Ampliación: 2ª Pista',
    shortName: '+1 Pista (2)',
    description:
      'Aumenta la licencia de tu aeropuerto a 2 pistas. En Modo Simple añade una pista independiente en el ángulo que elijas; en Avanzado constrúyela donde quieras.',
    effectSummary: 'Límite de pistas en aeropuerto principal: 1 → 2',
    previewKind: 'runway',
    rpCost: 6,
    moneyCost: 7500,
    requires: [],
  },
  {
    id: 'taxi_heavy',
    tier: 2,
    pointColor: 'red',
    category: 'airport',
    icon: '═H',
    name: 'Infraestructura Ancha Heavy',
    shortName: 'Taxi/Stand H',
    description:
      'Desbloquea taxiways anchas categoría Heavy, stands Heavy y pistas largas de 3.400 m. Instálala primero para preparar tu aeropuerto para aviones de fuselaje ancho.',
    effectSummary: 'Habilita Taxiways, Stands y Pistas Heavy (3.400 m)',
    previewKind: 'heavy',
    rpCost: 2,
    moneyCost: 4500,
    requires: [],
  },
  {
    id: 'heavy_license',
    tier: 2,
    pointColor: 'red',
    category: 'airport',
    icon: '✈H',
    name: 'Licencia Tráfico Heavy',
    shortName: 'Heavy (A350)',
    description:
      'Abre rutas intercontinentales (A333, B789, A359). Requieren infraestructura Heavy, pero pagan €2.100–€2.400 y generan Puntos Rojos (🔴).',
    effectSummary: 'Desbloquea A333/B789/A359 (+1 🔴 por vuelo)',
    previewKind: 'heavy',
    rpCost: 2,
    moneyCost: 5500,
    requires: ['taxi_heavy'],
  },
  {
    id: 'fast_turnaround',
    tier: 2,
    pointColor: 'green',
    category: 'airport',
    icon: '⏱',
    name: 'Handling Express en Puertas',
    shortName: 'Handling +35%',
    description:
      'Acelera el embarque y rotación en stands un 35%, liberando puertas mucho antes durante horas punta.',
    effectSummary: 'Turnaround -35% en todos los stands',
    previewKind: 'airport',
    rpCost: 4,
    moneyCost: 4000,
    requires: ['rapid_exit'],
  },

  // ===================== TIER 3 — AUTOMATIZACIÓN Y RED REGIONAL (20 pts) =====================
  {
    id: 'waypoints_t2',
    tier: 3,
    pointColor: 'green',
    category: 'nav',
    icon: '◈',
    name: 'Red de Waypoints II (25 WP)',
    shortName: 'Waypoints (25)',
    description:
      'Amplía tu red a 25 waypoints personalizados y desbloquea además los puntos de navegación oficiales TMA del mapa si deseas usarlos.',
    effectSummary: 'Capacidad: 10 → 25 WP propios + fijos TMA oficiales',
    previewKind: 'nav',
    rpCost: 6,
    moneyCost: 3500,
    requires: ['waypoints_t1'],
  },
  {
    id: 'ils_cat3',
    tier: 3,
    pointColor: 'red',
    category: 'ils',
    icon: '⊿₃',
    name: 'ILS Categoría III (Autoland)',
    shortName: 'ILS CAT III',
    description:
      'Aterrizaje automático todo-tiempo hasta RVR 75 m (ni la niebla generalizada cierra tus pistas) + 15% de ingresos adicionales por precisión.',
    effectSummary: 'Operación todo-tiempo RVR 75 m + +15% ingresos',
    previewKind: 'ils',
    rpCost: 5,
    moneyCost: 11500,
    requires: ['ils_cat2'],
  },
  {
    id: 'runway_slot_3',
    tier: 3,
    pointColor: 'red',
    category: 'airport',
    icon: '🛫₃',
    name: 'Ampliación: 3ª Pista',
    shortName: '+1 Pista (3)',
    description:
      'Eleva el límite a 3 pistas en tu aeropuerto principal: ideal para combinar llegadas/salidas segregadas con una pista adicional orientada a otro viento.',
    effectSummary: 'Límite de pistas en aeropuerto principal: 2 → 3',
    previewKind: 'runway',
    rpCost: 4,
    moneyCost: 13500,
    requires: ['runway_slot_2'],
  },
  {
    id: 'secondary_airport',
    tier: 3,
    pointColor: 'red',
    category: 'airport',
    icon: '🧭',
    name: 'Aeropuertos Secundarios',
    shortName: '2º Aeropuerto',
    description:
      'Construye hasta 3 aeropuertos alternativos en tierra firme del TMA (€12.000 c/u) para desviar tráfico cuando tormentas o niebla bloqueen tu base.',
    effectSummary: 'Construye aeropuertos alternativos en el mapa',
    previewKind: 'runway',
    rpCost: 4,
    moneyCost: 10000,
    requires: ['runway_slot_2'],
  },
  {
    id: 'auto_takeoff',
    tier: 3,
    pointColor: 'green',
    category: 'auto',
    icon: '▶',
    name: 'Torre Auto-Despegue',
    shortName: 'Auto-Despegue',
    description:
      'Automatización estilo Rail Route: cuando activas el interruptor AUTO DEP, la torre lanza automáticamente los vuelos listos en cabecera en cuanto la pista queda libre.',
    effectSummary: 'Desbloquea toggle de Auto-Despegue automático',
    previewKind: 'auto',
    rpCost: 7,
    moneyCost: 6500,
    requires: ['sid_routes'],
  },
  {
    id: 'auto_ils_capture',
    tier: 3,
    pointColor: 'red',
    category: 'auto',
    icon: '⊕',
    name: 'Asistente APP Automático',
    shortName: 'APP Assist',
    description:
      'Cuando activas AUTO APP, cualquier llegada que entre alineada en el cono ILS de su pista asignada recibe autorización ILS automáticamente.',
    effectSummary: 'Desbloquea toggle de captura ILS automática',
    previewKind: 'auto',
    rpCost: 4,
    moneyCost: 7500,
    requires: ['star_routes', 'ils_cat2'],
  },
  {
    id: 'terminal_hub',
    tier: 3,
    pointColor: 'red',
    category: 'airport',
    icon: '🏢',
    name: 'Terminales Hub VIP (+25%)',
    shortName: 'Hub VIP +25%',
    description:
      'Moderniza tus terminales: los stands junto a terminal pagan +25% de bono de ingresos (en lugar de +10%) y atraen mayor prestigio.',
    effectSummary: 'Bono de terminal en stands: +10% → +25%',
    previewKind: 'airport',
    rpCost: 3,
    moneyCost: 8500,
    requires: ['fast_turnaround'],
  },

  // ===================== TIER 4 — MEGAHUB INTERCONTINENTAL (38 pts) =====================
  {
    id: 'waypoints_unlimited',
    tier: 4,
    pointColor: 'red',
    category: 'nav',
    icon: '∞',
    name: 'Red Navegación Global (∞ WP)',
    shortName: 'Waypoints ∞',
    description:
      'Elimina por completo el límite de waypoints personalizados para diseñar redes TMA complejas con múltiples STARs, SIDs y circuitos de espera.',
    effectSummary: 'Waypoints personalizados ilimitados (∞)',
    previewKind: 'nav',
    rpCost: 5,
    moneyCost: 5000,
    requires: ['waypoints_t2'],
  },
  {
    id: 'runway_slot_4',
    tier: 4,
    pointColor: 'red',
    category: 'airport',
    icon: '🛫₄',
    name: 'Megahub 4 Pistas',
    shortName: '+1 Pista (4)',
    description:
      'Expande tu aeropuerto principal hasta 4 pistas operativas simultáneas para soportar tráfico masivo con presets segregados.',
    effectSummary: 'Límite de pistas en aeropuerto principal: 3 → 4',
    previewKind: 'runway',
    rpCost: 7,
    moneyCost: 22000,
    requires: ['runway_slot_3'],
  },
  {
    id: 'dynamic_flow_ctrl',
    tier: 4,
    pointColor: 'red',
    category: 'auto',
    icon: '⚙',
    name: 'AMAN / Secuenciador Maestro',
    shortName: 'Secuenciador',
    description:
      'Optimiza el flujo en aproximación final, otorga +20% en bonos de racha limpia y reduce a la mitad cualquier multa por incidente.',
    effectSummary: '+20% bono de racha + multas reducidas un 50%',
    previewKind: 'auto',
    rpCost: 6,
    moneyCost: 14000,
    requires: ['auto_ils_capture'],
  },
  {
    id: 'vip_cargo_contracts',
    tier: 4,
    pointColor: 'red',
    category: 'airport',
    icon: '👑',
    name: 'Contratos Super-Heavy VIP',
    shortName: 'A380 / B748',
    description:
      'Incorpora gigantes Airbus A380-800 y Cargolux B747-8F al tráfico: pagan €3.500–€3.650 y otorgan +3 Puntos Rojos (🔴) por operación.',
    effectSummary: 'Desbloquea A388 y B748 (€3.600 + 3 🔴)',
    previewKind: 'heavy',
    rpCost: 7,
    moneyCost: 18000,
    requires: ['heavy_license', 'taxi_heavy'],
  },
];

export function getTechNode(id: TechId): TechNodeDef {
  const found = TECH_NODES.find((n) => n.id === id);
  if (!found) throw new Error(`Unknown tech node: ${id}`);
  return found;
}

export function getUnlockedTier(totalPointsEarned: number, mode: GameMode): TechTier {
  if (mode === 'sandbox' || mode === 'noresearch') return 4;
  let tier: TechTier = 1;
  for (const m of TIER_MILESTONES) {
    if (totalPointsEarned >= m.pointsRequired) {
      tier = m.tier;
    }
  }
  return tier;
}

export function isPrerequisitesMet(tech: TechProgressState, node: TechNodeDef): boolean {
  return node.requires.every((req) => tech.purchased.has(req));
}

export function canResearchNode(
  tech: TechProgressState,
  node: TechNodeDef,
  greenPoints: number,
  redPoints: number,
  unlockedTier: TechTier
): boolean {
  if (tech.researched.has(node.id) || tech.purchased.has(node.id)) return false;
  if (node.tier > unlockedTier) return false;
  if (!isPrerequisitesMet(tech, node)) return false;
  const available = node.pointColor === 'red' ? redPoints : greenPoints;
  return available >= node.rpCost;
}

export function canPurchaseNode(
  tech: TechProgressState,
  node: TechNodeDef,
  money: number
): boolean {
  if (tech.purchased.has(node.id)) return false;
  if (!tech.researched.has(node.id)) return false;
  if (!isPrerequisitesMet(tech, node)) return false;
  return money >= node.moneyCost;
}
