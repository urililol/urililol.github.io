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
    airportIcao: 'LEPA',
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
    elevationFt: 27,
  };
}

// Mallorca island outline centered on Palma-Son Sant Joan (LEPA: 39°33'N, 002°44'E)
const MALLORCA_LAND = [
  { x: -16.5, y: 1.5 },   // Sant Elm / Andratx SW tip
  { x: -13.5, y: 6.5 },   // Estellencs
  { x: -9.0, y: 11.2 },   // Valldemossa / Deià
  { x: -3.5, y: 15.0 },   // Sóller
  { x: 4.5, y: 19.5 },    // Sa Calobra / Puig Major coast
  { x: 14.0, y: 24.5 },   // Cap de Formentor NE tip
  { x: 12.0, y: 19.2 },   // Bahía de Pollença
  { x: 15.5, y: 18.0 },   // Alcúdia peninsula
  { x: 13.0, y: 13.5 },   // Bahía de Alcúdia
  { x: 19.5, y: 12.2 },   // Artà / Capdepera
  { x: 25.0, y: 10.5 },   // Cala Ratjada E tip
  { x: 23.5, y: 3.5 },    // Cala Millor / Porto Cristo
  { x: 20.0, y: -4.5 },   // Porto Colom / Cala d'Or
  { x: 14.5, y: -12.5 },  // Santanyí
  { x: 9.5, y: -15.5 },   // Cap de Ses Salines S tip
  { x: 4.0, y: -11.5 },   // Sa Ràpita / Es Trenc
  { x: -0.5, y: -8.0 },   // Cap Blanc
  { x: -1.6, y: -2.6 },   // S'Arenal / Playa de Palma
  { x: -3.2, y: -1.1 },   // Can Pastilla (just SW of LEPA!)
  { x: -6.2, y: 0.4 },    // Palma Harbour
  { x: -8.8, y: -2.5 },   // Calvià / Magaluf
  { x: -13.2, y: -3.5 },  // Santa Ponça / Peguera
];

/**
 * Palma de Mallorca (LEPA) — Island TMA 38 NM + 50 NM pre-entry belt
 * Surrounded by the Mediterranean Sea: secondary airports must be placed on inland Mallorca plains
 * (Pla de Mallorca), avoiding Serra de Tramuntana, Serra de Llevant, s'Albufera, and Es Trenc.
 */
export const MAP_LEPA: MapDefinition = {
  id: 'LEPA',
  icao: 'LEPA',
  name: 'Palma de Mallorca',
  subtitle: 'Palma de Mallorca (LEPA) · TMA Insular 38 NM',
  difficulty: 'Estacional',
  badgeTag: 'Isla · Serra de Tramuntana · Bahía Palma',
  description: 'Aeropuerto insular de altísima densidad turística rodeado por el Mediterráneo, la Serra de Tramuntana (6.000 ft) y humedales protegidos.',
  airspaceRadiusNm: 38,
  previewRadiusNm: 50,
  initialWind: {
    fromDeg: 235,
    speedKt: 10,
  },
  flipRunwayIndices: [0, 1],
  configLabels: ['OESTE (24L / 24R)', 'ESTE (06R / 06L)'],
  starterTerminal: { name: 'TERMINAL A', side: 1 },
  focusCenter: { x: 0.25, y: 0.35 },
  secondarySuggestions: ['LESB', 'LEIN', 'LEMA', 'LEPO'],
  seaLabelPos: { x: -18.5, y: -14.0 },
  seaLabelText: 'MAR MEDITERRÁNEO · BALEARES',
  majorRiverLabel: {
    riverId: 'torrent-gros',
    pos: { x: -2.15, y: 0.8 },
    text: 'TORRENT GROS (RESTRINGIDO)',
  },
  isIsland: true,
  landPolygon: MALLORCA_LAND,
  coastline: [...MALLORCA_LAND, MALLORCA_LAND[0]],
  seaPolygon: [],

  airports: [
    {
      icao: 'LEPA',
      name: 'Aeropuerto de Palma de Mallorca (Son Sant Joan)',
      position: { x: 0, y: 0 },
      elevationFt: 27,
      runways: [
        // Primary south runway 24L/06R (3,270 m ≈ 1.77 NM), HDG 238°
        createRunway('LEPA-24L', '24L', '06R', { x: 0.0, y: 0.14 }, 238, 1.77, true),
        // Parallel north runway 24R/06L (3,000 m ≈ 1.62 NM)
        createRunway('LEPA-24R', '24R', '06L', { x: -0.36, y: 0.96 }, 238, 1.62, false),
        // Crosswind runway 16/34 (2,500 m ≈ 1.35 NM)
        createRunway('LEPA-16', '16', '34', { x: 0.65, y: 0.42 }, 156, 1.35, false),
      ],
    },
  ],

  rivers: [
    {
      id: 'torrent-gros',
      name: 'Torrent Gros',
      widthNm: 0.11,
      points: [
        { x: 1.5, y: 11.0 },
        { x: -0.5, y: 6.2 },
        { x: -1.8, y: 2.2 },
        { x: -2.35, y: 0.1 }, // Just west of LEPA
        { x: -3.0, y: -1.1 },
      ],
    },
  ],

  terrainZones: [
    {
      id: 'tramuntana',
      name: 'Serra de Tramuntana',
      msaFt: 6000,
      peakFt: 4741,
      polygon: [
        { x: -15.0, y: 2.2 },
        { x: -12.0, y: 7.2 },
        { x: -3.5, y: 14.5 },
        { x: 6.5, y: 19.5 },
        { x: 11.5, y: 21.0 },
        { x: 8.5, y: 15.2 },
        { x: -1.5, y: 9.2 },
        { x: -10.5, y: 1.5 },
      ],
    },
    {
      id: 'llevant',
      name: 'Serra de Llevant',
      msaFt: 3500,
      peakFt: 1840,
      polygon: [
        { x: 14.5, y: 9.5 },
        { x: 22.5, y: 10.0 },
        { x: 22.0, y: 2.0 },
        { x: 16.5, y: -3.5 },
        { x: 13.0, y: 2.5 },
      ],
    },
    {
      id: 'randa',
      name: 'Puig de Randa',
      msaFt: 3000,
      peakFt: 1780,
      polygon: [
        { x: 5.5, y: -1.8 },
        { x: 8.8, y: 0.4 },
        { x: 9.8, y: -2.6 },
        { x: 6.8, y: -4.2 },
      ],
    },
  ],

  restrictedZones: [
    {
      id: 'ses-fontanelles',
      name: 'Ses Fontanelles (Humedal)',
      kind: 'nature',
      description: 'Humedal protegido junto a Can Pastilla — Restringe expansión SW de LEPA',
      polygon: [
        { x: -2.6, y: -1.0 },
        { x: -1.35, y: -0.9 },
        { x: -1.2, y: -0.32 },
        { x: -2.3, y: -0.38 },
      ],
    },
    {
      id: 'albufera',
      name: "Parc Natural s'Albufera",
      kind: 'nature',
      description: 'Mayor humedal protegido de Baleares (Bahía de Alcúdia)',
      polygon: [
        { x: 9.8, y: 12.2 },
        { x: 13.2, y: 14.8 },
        { x: 15.2, y: 11.8 },
        { x: 11.2, y: 9.8 },
      ],
    },
    {
      id: 'es-trenc',
      name: 'Salobrar de Campos · Es Trenc',
      kind: 'nature',
      description: 'Reserva natural costera del sur de Mallorca',
      polygon: [
        { x: 4.5, y: -11.2 },
        { x: 9.8, y: -14.2 },
        { x: 11.2, y: -10.0 },
        { x: 6.2, y: -7.8 },
      ],
    },
    {
      id: 'palma-city',
      name: 'Palma Ciudad · Zona Ruido',
      kind: 'urban',
      description: 'Casco urbano de Palma de Mallorca',
      polygon: [
        { x: -7.2, y: 0.2 },
        { x: -6.2, y: 3.4 },
        { x: -2.6, y: 2.2 },
        { x: -3.2, y: -0.4 },
      ],
    },
  ],

  fixes: [
    // Entry points around Mallorca TMA
    { id: 'LUNIK', name: 'LUNIK', pos: { x: -11.0, y: 32.5 }, kind: 'ENTRY', defaultAltFt: 9500 },
    { id: 'MEROS', name: 'MEROS', pos: { x: 25.5, y: 24.0 }, kind: 'ENTRY', defaultAltFt: 9000 },
    { id: 'DRAGO', name: 'DRAGO', pos: { x: 31.0, y: -12.0 }, kind: 'ENTRY', defaultAltFt: 8500 },
    { id: 'GALAT', name: 'GALAT', pos: { x: -25.0, y: -22.5 }, kind: 'ENTRY', defaultAltFt: 8500 },
    { id: 'LOTOS', name: 'LOTOS', pos: { x: 8.5, y: -32.5 }, kind: 'ENTRY', defaultAltFt: 8500 },

    // Exit points
    { id: 'POS', name: 'POS', pos: { x: 6.0, y: 34.0 }, kind: 'EXIT' },
    { id: 'CAPDE', name: 'CAPDE', pos: { x: 33.5, y: 8.5 }, kind: 'EXIT' },
    { id: 'TOLSO', name: 'TOLSO', pos: { x: -33.5, y: 4.5 }, kind: 'EXIT' },
    { id: 'ANDRX', name: 'ANDRX', pos: { x: -29.0, y: -8.5 }, kind: 'EXIT' },
    { id: 'CDP', name: 'CDP', pos: { x: 24.0, y: -25.5 }, kind: 'EXIT' },

    // Interior fixes
    { id: 'MJV', name: 'MJV', pos: { x: 9.2, y: 5.5 }, kind: 'IAF', defaultAltFt: 4000 },
    { id: 'SOLER', name: 'SOLER', pos: { x: -3.5, y: 12.5 }, kind: 'WAYPOINT' },
    { id: 'INCA', name: 'INCA', pos: { x: 6.8, y: 10.5 }, kind: 'WAYPOINT' },
    { id: 'MANAC', name: 'MANAC', pos: { x: 16.5, y: 2.8 }, kind: 'WAYPOINT' },
  ],
  predefinedRoutes: [
    {
      name: 'MEROS1A',
      kind: 'STAR',
      runwayId: 'LEPA-24L',
      autoFixId: 'MEROS',
      legs: [
        { fixId: 'INCA', altitudeFt: 6000, speedKt: 215 },
        { fixId: 'MJV', altitudeFt: 3500, speedKt: 190 },
      ],
    },
    {
      name: 'DRAGO1A',
      kind: 'STAR',
      runwayId: 'LEPA-24L',
      autoFixId: 'DRAGO',
      legs: [
        { fixId: 'MANAC', altitudeFt: 5500, speedKt: 215 },
        { fixId: 'MJV', altitudeFt: 3500, speedKt: 190 },
      ],
    },
    {
      name: 'POS1D',
      kind: 'SID',
      runwayId: 'LEPA-24R',
      autoFixId: 'POS',
      legs: [
        { fixId: 'SOLER', altitudeFt: 6500 },
        { fixId: 'POS', altitudeFt: 11000 },
      ],
    },
    {
      name: 'TOLSO1D',
      kind: 'SID',
      runwayId: 'LEPA-24R',
      autoFixId: 'TOLSO',
      legs: [{ fixId: 'TOLSO', altitudeFt: 10000 }],
    },
  ],
};
