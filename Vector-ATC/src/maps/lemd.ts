import type { MapDefinition, Runway } from '../types';
import { headingToVec, normalizeHeading } from '../sim/math';

function createRunway(
  id: string,
  name: string,
  oppositeName: string,
  center: { x: number; y: number },
  heading: number,
  lengthNm: number,
  active: boolean
): Runway {
  const landDir = headingToVec(heading);
  const half = lengthNm / 2;
  return {
    id,
    airportIcao: 'LEMD',
    name,
    oppositeName,
    threshold: {
      x: center.x - landDir.x * half,
      y: center.y - landDir.y * half,
    },
    oppositeEnd: {
      x: center.x + landDir.x * half,
      y: center.y + landDir.y * half,
    },
    heading: normalizeHeading(heading),
    lengthNm,
    ilsRangeNm: 18,
    glideslopeDeg: 3.0,
    active,
    elevationFt: 2000,
  };
}

/**
 * Adolfo Suárez Madrid-Barajas (LEMD) — TMA 38 NM + 50 NM pre-entry belt
 * Origin (0,0) = LEMD Airport Reference Point (~40°28'20"N, 003°33'39"W), Elev 2000 ft MSL
 * Authentic Sierra de Guadarrama high MSAs (NW), Río Jarama east airport limit,
 * El Pardo & Parque Regional del Sureste protected areas, and Barajas 32L/32R/36L runway geometry.
 */
export const MAP_LEMD: MapDefinition = {
  id: 'LEMD',
  icao: 'LEMD',
  name: 'Madrid-Barajas',
  subtitle: 'Madrid-Barajas (LEMD) · TMA 38 NM · Elev 2000ft',
  difficulty: 'Alta',
  badgeTag: 'Meseta · Guadarrama 9000ft · Jarama',
  description: 'Gran hub interior a 2.000 ft de elevación con pistas paralelas/divergentes (32L/32R/36L), Sierra de Guadarrama al norte y el Río Jarama al este.',
  airspaceRadiusNm: 38,
  previewRadiusNm: 50,
  initialWind: {
    fromDeg: 330,
    speedKt: 11,
  },
  flipRunwayIndices: [0, 1, 2],
  configLabels: ['NORTE (32L/32R/36L)', 'SUR (14R/14L/18R)'],
  starterTerminal: { name: 'TERMINAL T1-T3', side: -1 },
  focusCenter: { x: 0.05, y: 0.25 },
  secondarySuggestions: ['LETO', 'LECU', 'LEGT', 'LEOC'],
  majorRiverLabel: {
    riverId: 'jarama',
    pos: { x: 1.55, y: 0.8 },
    text: 'RÍO JARAMA (RESTRINGIDO)',
  },
  airports: [
    {
      icao: 'LEMD',
      name: 'Aeropuerto Adolfo Suárez Madrid-Barajas',
      position: { x: 0, y: 0 },
      elevationFt: 2000,
      runways: [
        // Primary runway 32L/14R (3,988 m ≈ 2.02 NM), HDG 323°
        createRunway('LEMD-32L', '32L', '14R', { x: -0.18, y: 0.12 }, 323, 2.02, true),
        // Parallel runway 32R/14L (3,500 m ≈ 1.84 NM), east of 32L near Jarama
        createRunway('LEMD-32R', '32R', '14L', { x: 0.68, y: 0.36 }, 323, 1.84, false),
        // North diverging / crosswind runway 36L/18R (4,179 m ≈ 1.95 NM), HDG 001°
        createRunway('LEMD-36L', '36L', '18R', { x: -0.46, y: 1.68 }, 1, 1.85, false),
      ],
    },
  ],

  // Inland Iberian plateau — no sea
  coastline: [],
  seaPolygon: [],

  rivers: [
    {
      id: 'jarama',
      name: 'Río Jarama',
      widthNm: 0.16,
      points: [
        { x: 4.8, y: 36.0 },
        { x: 3.4, y: 24.0 },
        { x: 2.3, y: 14.0 },
        { x: 1.8, y: 6.5 },
        { x: 1.55, y: 2.2 },  // Tight eastern boundary of Barajas T4/32R!
        { x: 1.5, y: -0.6 },  // Paracuellos / San Fernando
        { x: 1.9, y: -5.5 },  // Mejorada del Campo
        { x: 0.6, y: -14.0 }, // Rivas / Arganda
        { x: -1.8, y: -26.0 }, // Aranjuez confluence
      ],
    },
    {
      id: 'henares',
      name: 'Río Henares',
      widthNm: 0.11,
      points: [
        { x: 29.0, y: 18.0 },
        { x: 20.0, y: 10.0 },
        { x: 11.5, y: 2.5 },  // Alcalá de Henares
        { x: 5.5, y: -2.0 },  // Torrejón
        { x: 1.85, y: -4.8 }, // Joins Jarama
      ],
    },
    {
      id: 'manzanares',
      name: 'Río Manzanares',
      widthNm: 0.09,
      points: [
        { x: -14.0, y: 18.0 },
        { x: -9.5, y: 9.5 },  // El Pardo
        { x: -7.5, y: 0.5 },  // Madrid West
        { x: -4.8, y: -6.5 },
        { x: 0.4, y: -12.8 }, // Joins Jarama
      ],
    },
  ],

  terrainZones: [
    {
      id: 'guadarrama',
      name: 'Sierra de Guadarrama',
      msaFt: 9000,
      peakFt: 7966,
      polygon: [
        { x: -33.0, y: 13.0 },
        { x: -24.0, y: 27.0 },
        { x: -8.0, y: 34.0 },
        { x: -1.5, y: 26.5 },
        { x: -12.0, y: 18.5 },
        { x: -24.0, y: 10.0 },
      ],
    },
    {
      id: 'ayllon',
      name: 'Sierra de Ayllón',
      msaFt: 8500,
      peakFt: 7457,
      polygon: [
        { x: 5.5, y: 26.0 },
        { x: 15.0, y: 34.5 },
        { x: 27.0, y: 29.0 },
        { x: 21.0, y: 20.5 },
        { x: 10.5, y: 21.5 },
      ],
    },
    {
      id: 'gredos_east',
      name: 'Estribaciones Gredos',
      msaFt: 7000,
      peakFt: 5400,
      polygon: [
        { x: -34.0, y: -4.0 },
        { x: -28.0, y: 6.5 },
        { x: -20.5, y: 4.0 },
        { x: -23.0, y: -6.5 },
        { x: -31.0, y: -9.5 },
      ],
    },
    {
      id: 'paracuellos_ridge',
      name: 'Cerros de Paracuellos',
      msaFt: 4500,
      peakFt: 2650,
      polygon: [
        { x: 2.3, y: -1.2 },
        { x: 2.6, y: 3.4 },
        { x: 6.2, y: 3.1 },
        { x: 5.5, y: -1.4 },
      ],
    },
  ],

  restrictedZones: [
    {
      id: 'el-pardo',
      name: 'Monte de El Pardo',
      kind: 'nature',
      description: 'Espacio natural protegido (Patrimonio Nacional) — Construcción y sobrevuelo bajo restringidos',
      polygon: [
        { x: -12.0, y: 3.5 },
        { x: -9.5, y: 11.5 },
        { x: -3.2, y: 10.0 },
        { x: -4.5, y: 3.2 },
      ],
    },
    {
      id: 'parque-sureste',
      name: 'Parque Regional del Sureste',
      kind: 'nature',
      description: 'Humedales y cortados protegidos del Río Jarama',
      polygon: [
        { x: -1.2, y: -12.5 },
        { x: 1.4, y: -6.2 },
        { x: 5.0, y: -7.5 },
        { x: 3.2, y: -14.5 },
      ],
    },
    {
      id: 'valdebebas-park',
      name: 'Parque Valdebebas (Restringido)',
      kind: 'nature',
      description: 'Parque forestal colindante con la zona oeste de Barajas',
      polygon: [
        { x: -2.4, y: -0.35 },
        { x: -1.35, y: 0.2 },
        { x: -1.55, y: 1.55 },
        { x: -2.7, y: 1.2 },
      ],
    },
    {
      id: 'madrid-city',
      name: 'Madrid Centro · Zona Ruido',
      kind: 'urban',
      description: 'Área metropolitana de Madrid — Atenuación de ruido obligatoria',
      polygon: [
        { x: -11.5, y: -5.5 },
        { x: -10.0, y: 2.2 },
        { x: -2.6, y: 1.2 },
        { x: -2.8, y: -5.8 },
      ],
    },
  ],

  fixes: [
    // Entry points around 38 NM Madrid TMA
    { id: 'PINAR', name: 'PINAR', pos: { x: 25.0, y: 24.0 }, kind: 'ENTRY', defaultAltFt: 11000 },
    { id: 'TAGOM', name: 'TAGOM', pos: { x: 31.5, y: -11.0 }, kind: 'ENTRY', defaultAltFt: 10000 },
    { id: 'TOLED', name: 'TOLED', pos: { x: -14.5, y: -31.0 }, kind: 'ENTRY', defaultAltFt: 9500 },
    { id: 'ZMR', name: 'ZMR', pos: { x: -31.0, y: 15.0 }, kind: 'ENTRY', defaultAltFt: 11500 },
    { id: 'BARDI', name: 'BARDI', pos: { x: 14.0, y: -31.5 }, kind: 'ENTRY', defaultAltFt: 9500 },

    // Exit points for departures
    { id: 'RBO', name: 'RBO', pos: { x: -4.0, y: 34.5 }, kind: 'EXIT' },
    { id: 'SIE', name: 'SIE', pos: { x: 19.0, y: 30.0 }, kind: 'EXIT' },
    { id: 'NANDO', name: 'NANDO', pos: { x: 34.5, y: 3.5 }, kind: 'EXIT' },
    { id: 'TLD', name: 'TLD', pos: { x: -2.5, y: -34.5 }, kind: 'EXIT' },
    { id: 'DISKO', name: 'DISKO', pos: { x: -33.5, y: -11.5 }, kind: 'EXIT' },

    // Interior navigation & approach fixes
    { id: 'PERAL', name: 'PERAL', pos: { x: 6.2, y: -8.8 }, kind: 'IAF', defaultAltFt: 5500 },
    { id: 'CJN', name: 'CJN', pos: { x: 13.5, y: -1.5 }, kind: 'WAYPOINT' },
    { id: 'VILLA', name: 'VILLA', pos: { x: -16.5, y: -9.5 }, kind: 'WAYPOINT' },
    { id: 'COLME', name: 'COLME', pos: { x: -6.5, y: 14.5 }, kind: 'WAYPOINT' },
  ],
  predefinedRoutes: [
    {
      name: 'TAGOM1A',
      kind: 'STAR',
      runwayId: 'LEMD-32L',
      autoFixId: 'TAGOM',
      legs: [
        { fixId: 'CJN', altitudeFt: 7500, speedKt: 220 },
        { fixId: 'PERAL', altitudeFt: 5500, speedKt: 195 },
      ],
    },
    {
      name: 'BARDI1A',
      kind: 'STAR',
      runwayId: 'LEMD-32L',
      autoFixId: 'BARDI',
      legs: [{ fixId: 'PERAL', altitudeFt: 5500, speedKt: 195 }],
    },
    {
      name: 'TOLED1A',
      kind: 'STAR',
      runwayId: 'LEMD-32L',
      autoFixId: 'TOLED',
      legs: [
        { fixId: 'VILLA', altitudeFt: 7500, speedKt: 215 },
        { fixId: 'PERAL', altitudeFt: 5500, speedKt: 195 },
      ],
    },
    {
      name: 'RBO1D',
      kind: 'SID',
      runwayId: 'LEMD-36L',
      autoFixId: 'RBO',
      legs: [
        { fixId: 'COLME', altitudeFt: 8500 },
        { fixId: 'RBO', altitudeFt: 12000 },
      ],
    },
    {
      name: 'NANDO1D',
      kind: 'SID',
      runwayId: 'LEMD-32R',
      autoFixId: 'NANDO',
      legs: [
        { fixId: 'CJN', altitudeFt: 8000 },
        { fixId: 'NANDO', altitudeFt: 12000 },
      ],
    },
  ],
};
