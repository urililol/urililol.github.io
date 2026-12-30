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
  const threshold = {
    x: center.x - landDir.x * half,
    y: center.y - landDir.y * half,
  };
  const oppositeEnd = {
    x: center.x + landDir.x * half,
    y: center.y + landDir.y * half,
  };
  return {
    id,
    name,
    oppositeName,
    threshold,
    oppositeEnd,
    heading: normalizeHeading(heading),
    lengthNm,
    ilsRangeNm: 18,
    glideslopeDeg: 3.0,
    active,
    elevationFt: 14,
  };
}

/**
 * Barcelona-El Prat (LEBL) — Expanded TMA (38 NM controlled sector + 50 NM grey pre-entry belt)
 * Origin (0,0) = LEBL Airport Reference Point (~41°17'49"N, 002°04'42"E)
 * +X = East, +Y = North
 */
export const MAP_LEBL: MapDefinition = {
  id: 'LEBL',
  icao: 'LEBL',
  name: 'Barcelona-El Prat',
  subtitle: 'Barcelona-El Prat (LEBL) · TMA 38 NM',
  difficulty: 'Media',
  badgeTag: 'Costa · Río Llobregat · La Ricarda',
  description: 'Aproximaciones sobre el Mediterráneo con Collserola, Montserrat y límites estrictos por el Llobregat y La Ricarda.',
  airspaceRadiusNm: 38,
  previewRadiusNm: 50,
  initialWind: {
    fromDeg: 240,
    speedKt: 9,
  },
  flipRunwayIndices: [0, 1],
  configLabels: ['OESTE (24R / 24L)', 'ESTE (06L / 06R)'],
  starterTerminal: { name: 'TERMINAL T2', side: 1 },
  focusCenter: { x: 0.32, y: 0.18 },
  secondarySuggestions: ['REUS', 'GRO', 'SLL', 'ILDA'],
  seaLabelPos: { x: 16.0, y: -11.0 },
  seaLabelText: 'MAR MEDITERRÁNEO',
  majorRiverLabel: {
    riverId: 'llobregat',
    pos: { x: 2.35, y: 1.0 },
    text: 'RÍO LLOBREGAT (RESTRINGIDO)',
  },
  airports: [
    {
      icao: 'LEBL',
      name: 'Aeropuerto Josep Tarradellas Barcelona-El Prat',
      position: { x: 0, y: 0 },
      elevationFt: 14,
      runways: [
        // Primary active runway: 24R/06L (3,352 m ≈ 1.81 NM), HDG 245°
        createRunway('LEBL-24R', '24R', '06L', { x: 0.0, y: 0.25 }, 245, 1.81, true),
        // Parallel south runway: 24L/06R (2,660 m ≈ 1.44 NM) — planned/future unlock
        createRunway('LEBL-24L', '24L', '06R', { x: 0.28, y: -0.46 }, 245, 1.44, false),
        // Crosswind runway: 02/20 (2,528 m ≈ 1.36 NM) — planned/future unlock
        createRunway('LEBL-02', '02', '20', { x: -0.42, y: 0.12 }, 18, 1.36, false),
      ],
    },
  ],

  // Extended Catalan coastline from Tarragona/Salou through Sitges, Prat, Barcelona, Mataró, Blanes to Costa Brava
  coastline: [
    { x: -64, y: -24 },
    { x: -48, y: -18.5 }, // Salou / Tarragona
    { x: -34, y: -12.8 }, // Torredembarra / Coma-ruga
    { x: -24, y: -10.5 }, // Calafell
    { x: -17.5, y: -8.5 }, // Vilanova / Sitges
    { x: -12.5, y: -6.8 }, // Garraf coast
    { x: -7.5, y: -3.2 },  // Castelldefels
    { x: -3.2, y: -1.8 },  // Gavà Mar
    { x: -0.6, y: -1.25 }, // El Prat beach
    { x: 2.1, y: -0.95 },  // La Ricarda / Llobregat mouth west
    { x: 2.85, y: -0.45 }, // Llobregat mouth
    { x: 3.8, y: 0.6 },    // Port de Barcelona south breakwater
    { x: 4.9, y: 2.0 },    // Montjuïc / Port
    { x: 6.4, y: 3.4 },    // Barceloneta
    { x: 8.6, y: 5.5 },    // Poblenou / Forum
    { x: 10.6, y: 7.4 },   // Badalona
    { x: 14.5, y: 10.4 },  // El Masnou / Premià
    { x: 19.5, y: 14.2 },  // Mataró
    { x: 26.0, y: 18.8 },  // Arenys / Calella
    { x: 33.5, y: 23.6 },  // Blanes / Tordera delta
    { x: 42.0, y: 30.5 },  // Tossa / Sant Feliu
    { x: 52.0, y: 40.0 },  // Palamós / Costa Brava
    { x: 64.0, y: 54.0 },
  ],

  seaPolygon: [
    { x: -64, y: -24 },
    { x: -48, y: -18.5 },
    { x: -34, y: -12.8 },
    { x: -24, y: -10.5 },
    { x: -17.5, y: -8.5 },
    { x: -12.5, y: -6.8 },
    { x: -7.5, y: -3.2 },
    { x: -3.2, y: -1.8 },
    { x: -0.6, y: -1.25 },
    { x: 2.1, y: -0.95 },
    { x: 2.85, y: -0.45 },
    { x: 3.8, y: 0.6 },
    { x: 4.9, y: 2.0 },
    { x: 6.4, y: 3.4 },
    { x: 8.6, y: 5.5 },
    { x: 10.6, y: 7.4 },
    { x: 14.5, y: 10.4 },
    { x: 19.5, y: 14.2 },
    { x: 26.0, y: 18.8 },
    { x: 33.5, y: 23.6 },
    { x: 42.0, y: 30.5 },
    { x: 52.0, y: 40.0 },
    { x: 64.0, y: 54.0 },
    { x: 75.0, y: 54.0 },
    { x: 75.0, y: -75.0 },
    { x: -75.0, y: -75.0 },
    { x: -75.0, y: -24.0 },
  ],

  rivers: [
    {
      id: 'llobregat',
      name: 'Río Llobregat',
      widthNm: 0.17,
      points: [
        { x: -15.5, y: 44.0 },
        { x: -13.5, y: 34.0 },
        { x: -10.8, y: 22.0 },
        { x: -8.5, y: 15.5 },  // Martorell
        { x: -4.2, y: 10.2 },  // Pallejà
        { x: -0.8, y: 6.4 },   // Molins / Sant Feliu
        { x: 1.0, y: 3.6 },    // Cornellà / Sant Boi
        { x: 2.15, y: 1.5 },   // El Prat East bend (key airport limit!)
        { x: 2.6, y: 0.25 },   // Mercabarna / Zona Franca edge
        { x: 2.65, y: -0.75 }, // Mouth into Mediterranean
      ],
    },
    {
      id: 'besos',
      name: 'Río Besòs',
      widthNm: 0.11,
      points: [
        { x: 12.0, y: 32.0 },
        { x: 10.2, y: 22.0 },
        { x: 9.0, y: 15.0 },
        { x: 8.8, y: 10.5 },
        { x: 9.6, y: 6.5 },
      ],
    },
    {
      id: 'tordera',
      name: 'Río Tordera',
      widthNm: 0.11,
      points: [
        { x: 19.5, y: 29.0 },
        { x: 26.0, y: 26.5 },
        { x: 33.2, y: 23.5 },
      ],
    },
  ],

  terrainZones: [
    {
      id: 'collserola',
      name: 'Sierra de Collserola',
      msaFt: 3500,
      peakFt: 1680,
      polygon: [
        { x: -1.8, y: 5.5 },
        { x: 1.2, y: 8.8 },
        { x: 6.5, y: 11.2 },
        { x: 9.0, y: 9.6 },
        { x: 6.2, y: 6.4 },
        { x: 2.0, y: 4.8 },
      ],
    },
    {
      id: 'garraf',
      name: 'Macizo del Garraf',
      msaFt: 3000,
      peakFt: 1945,
      polygon: [
        { x: -16.0, y: -4.2 },
        { x: -13.5, y: 2.5 },
        { x: -6.5, y: 3.2 },
        { x: -4.8, y: -1.2 },
        { x: -8.5, y: -3.5 },
        { x: -13.0, y: -6.2 },
      ],
    },
    {
      id: 'montserrat',
      name: 'Montserrat',
      msaFt: 5500,
      peakFt: 4055,
      polygon: [
        { x: -20.0, y: 16.5 },
        { x: -15.0, y: 22.5 },
        { x: -10.5, y: 20.0 },
        { x: -12.5, y: 14.5 },
        { x: -17.5, y: 13.5 },
      ],
    },
    {
      id: 'montseny',
      name: 'Montseny',
      msaFt: 6500,
      peakFt: 5597,
      polygon: [
        { x: 9.5, y: 23.0 },
        { x: 16.0, y: 29.0 },
        { x: 23.0, y: 24.0 },
        { x: 17.5, y: 19.5 },
        { x: 11.5, y: 20.0 },
      ],
    },
  ],

  restrictedZones: [
    {
      id: 'ricarda',
      name: 'Delta Llobregat · La Ricarda',
      kind: 'nature',
      description: 'Espacio natural protegido (Red Natura 2000) — Restricción de expansión 24L',
      polygon: [
        { x: -0.9, y: -1.15 },
        { x: 2.1, y: -0.95 },
        { x: 2.35, y: -0.3 },
        { x: 1.1, y: -0.55 },
        { x: -0.6, y: -0.82 },
      ],
    },
    {
      id: 'remolar',
      name: 'Estany del Remolar',
      kind: 'nature',
      description: 'Reserva natural costera (Gavà / Viladecans)',
      polygon: [
        { x: -4.2, y: -1.9 },
        { x: -1.8, y: -1.45 },
        { x: -1.6, y: -0.75 },
        { x: -3.9, y: -1.05 },
      ],
    },
    {
      id: 'bcn-city',
      name: 'Barcelona · Zona Ruido',
      kind: 'urban',
      description: 'Núcleo urbano — Procedimientos atenuación de ruido',
      polygon: [
        { x: 2.8, y: 2.2 },
        { x: 4.5, y: 5.5 },
        { x: 9.2, y: 7.2 },
        { x: 9.6, y: 6.2 },
        { x: 5.6, y: 2.8 },
        { x: 3.6, y: 1.2 },
      ],
    },
  ],

  // Authentic Barcelona TMA Fixes spread across the expanded 38 NM sector
  fixes: [
    // Arrival Entry Fixes near the 34-36 NM TMA perimeter
    { id: 'MATAR', name: 'MATAR', pos: { x: 27.5, y: 20.5 }, kind: 'ENTRY', defaultAltFt: 9000 },
    { id: 'BISBA', name: 'BISBA', pos: { x: 33.5, y: 8.0 }, kind: 'ENTRY', defaultAltFt: 8000 },
    { id: 'VERSO', name: 'VERSO', pos: { x: 24.5, y: -24.5 }, kind: 'ENTRY', defaultAltFt: 9000 },
    { id: 'LOBAR', name: 'LOBAR', pos: { x: -24.5, y: -24.0 }, kind: 'ENTRY', defaultAltFt: 9000 },
    { id: 'PUMAL', name: 'PUMAL', pos: { x: -8.5, y: 34.0 }, kind: 'ENTRY', defaultAltFt: 10000 },

    // Inner Waypoints / IAF
    { id: 'SLL', name: 'SLL (Sabadell)', pos: { x: 2.6, y: 11.2 }, kind: 'WAYPOINT' },
    { id: 'VILLA', name: 'VILAFRANCA', pos: { x: -16.5, y: 3.5 }, kind: 'WAYPOINT' },
    { id: 'LESBA', name: 'IAF 24R', pos: { x: 14.5, y: 7.0 }, kind: 'IAF' },

    // Departure Exit Fixes near the 34-36 NM TMA perimeter
    { id: 'GRAUS', name: 'GRAUS', pos: { x: -31.5, y: 15.0 }, kind: 'EXIT' },
    { id: 'MOPAS', name: 'MOPAS', pos: { x: -33.0, y: -7.5 }, kind: 'EXIT' },
    { id: 'DALIN', name: 'DALIN', pos: { x: 7.5, y: -34.0 }, kind: 'EXIT' },
    { id: 'GIR', name: 'GIRONA', pos: { x: 16.5, y: 31.5 }, kind: 'EXIT' },
  ],
  predefinedRoutes: [
    {
      name: 'MATAR1A',
      kind: 'STAR',
      runwayId: 'LEBL-24R',
      autoFixId: 'MATAR',
      legs: [
        { fixId: 'MATAR', altitudeFt: 7000, speedKt: 220 },
        { fixId: 'LESBA', altitudeFt: 3500, speedKt: 190 },
      ],
    },
    {
      name: 'BISBA1A',
      kind: 'STAR',
      runwayId: 'LEBL-24R',
      autoFixId: 'BISBA',
      legs: [
        { fixId: 'BISBA', altitudeFt: 6500, speedKt: 220 },
        { fixId: 'LESBA', altitudeFt: 3500, speedKt: 190 },
      ],
    },
    {
      name: 'PUMAL1A',
      kind: 'STAR',
      runwayId: 'LEBL-24R',
      autoFixId: 'PUMAL',
      legs: [
        { fixId: 'SLL', altitudeFt: 6000, speedKt: 210 },
        { fixId: 'LESBA', altitudeFt: 3500, speedKt: 190 },
      ],
    },
    {
      name: 'GRAUS1D',
      kind: 'SID',
      runwayId: 'LEBL-24L',
      autoFixId: 'GRAUS',
      legs: [
        { fixId: 'VILLA', altitudeFt: 6000 },
        { fixId: 'GRAUS', altitudeFt: 11000 },
      ],
    },
    {
      name: 'DALIN1D',
      kind: 'SID',
      runwayId: 'LEBL-24L',
      autoFixId: 'DALIN',
      legs: [{ fixId: 'DALIN', altitudeFt: 10000 }],
    },
    {
      name: 'GIR1D',
      kind: 'SID',
      runwayId: 'LEBL-24L',
      autoFixId: 'GIR',
      legs: [
        { fixId: 'SLL', altitudeFt: 6000 },
        { fixId: 'GIR', altitudeFt: 11000 },
      ],
    },
  ],
};
