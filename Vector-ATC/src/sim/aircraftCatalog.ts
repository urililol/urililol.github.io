import type { WakeCategory } from '../types';

export interface AircraftTemplate {
  code: string;
  category: WakeCategory;
  minSpeed: number;
  maxSpeed: number;
  finalSpeed: number;
  turnRateDegPerSec: number;
  climbRateFpm: number;
  descentRateFpm: number;
  rewardMoney: number;
  rewardRp: number;
  rewardRedRp?: number;
  isVipSuper?: boolean;
}

export interface AirlineSpec {
  icao: string;
  name: string;
  weight: number;
  fleet: string[];
}

export const AIRCRAFT_TEMPLATES: Record<string, AircraftTemplate> = {
  AT76: {
    code: 'AT76',
    category: 'LIGHT',
    minSpeed: 130,
    maxSpeed: 230,
    finalSpeed: 125,
    turnRateDegPerSec: 3.4,
    climbRateFpm: 1600,
    descentRateFpm: 1500,
    rewardMoney: 650,
    rewardRp: 1,
  },
  CRJ9: {
    code: 'CRJ9',
    category: 'LIGHT',
    minSpeed: 140,
    maxSpeed: 260,
    finalSpeed: 135,
    turnRateDegPerSec: 3.2,
    climbRateFpm: 2100,
    descentRateFpm: 1800,
    rewardMoney: 800,
    rewardRp: 1,
  },
  A320: {
    code: 'A320',
    category: 'MEDIUM',
    minSpeed: 150,
    maxSpeed: 280,
    finalSpeed: 140,
    turnRateDegPerSec: 3.0,
    climbRateFpm: 2300,
    descentRateFpm: 2000,
    rewardMoney: 1100,
    rewardRp: 1,
  },
  A321: {
    code: 'A321',
    category: 'MEDIUM',
    minSpeed: 155,
    maxSpeed: 280,
    finalSpeed: 145,
    turnRateDegPerSec: 2.9,
    climbRateFpm: 2200,
    descentRateFpm: 2000,
    rewardMoney: 1250,
    rewardRp: 1,
  },
  B738: {
    code: 'B738',
    category: 'MEDIUM',
    minSpeed: 150,
    maxSpeed: 280,
    finalSpeed: 145,
    turnRateDegPerSec: 3.0,
    climbRateFpm: 2400,
    descentRateFpm: 2000,
    rewardMoney: 1150,
    rewardRp: 1,
  },
  E190: {
    code: 'E190',
    category: 'MEDIUM',
    minSpeed: 145,
    maxSpeed: 270,
    finalSpeed: 138,
    turnRateDegPerSec: 3.1,
    climbRateFpm: 2200,
    descentRateFpm: 1900,
    rewardMoney: 950,
    rewardRp: 1,
  },
  A333: {
    code: 'A333',
    category: 'HEAVY',
    minSpeed: 165,
    maxSpeed: 290,
    finalSpeed: 150,
    turnRateDegPerSec: 2.3,
    climbRateFpm: 2000,
    descentRateFpm: 1900,
    rewardMoney: 2100,
    rewardRp: 1,
    rewardRedRp: 1,
  },
  B789: {
    code: 'B789',
    category: 'HEAVY',
    minSpeed: 165,
    maxSpeed: 290,
    finalSpeed: 152,
    turnRateDegPerSec: 2.3,
    climbRateFpm: 2200,
    descentRateFpm: 2000,
    rewardMoney: 2300,
    rewardRp: 1,
    rewardRedRp: 1,
  },
  A359: {
    code: 'A359',
    category: 'HEAVY',
    minSpeed: 165,
    maxSpeed: 290,
    finalSpeed: 150,
    turnRateDegPerSec: 2.2,
    climbRateFpm: 2100,
    descentRateFpm: 1950,
    rewardMoney: 2400,
    rewardRp: 1,
    rewardRedRp: 1,
  },
  A388: {
    code: 'A388',
    category: 'HEAVY',
    minSpeed: 170,
    maxSpeed: 295,
    finalSpeed: 155,
    turnRateDegPerSec: 2.0,
    climbRateFpm: 1950,
    descentRateFpm: 1850,
    rewardMoney: 3500,
    rewardRp: 2,
    rewardRedRp: 3,
    isVipSuper: true,
  },
  B748: {
    code: 'B748',
    category: 'HEAVY',
    minSpeed: 172,
    maxSpeed: 300,
    finalSpeed: 158,
    turnRateDegPerSec: 2.0,
    climbRateFpm: 2000,
    descentRateFpm: 1850,
    rewardMoney: 3650,
    rewardRp: 2,
    rewardRedRp: 3,
    isVipSuper: true,
  },
};

export const BCN_AIRLINES: AirlineSpec[] = [
  { icao: 'VLG', name: 'Vueling', weight: 30, fleet: ['A320', 'A321'] },
  { icao: 'RYR', name: 'Ryanair', weight: 18, fleet: ['B738'] },
  { icao: 'IBE', name: 'Iberia', weight: 12, fleet: ['A320', 'A321', 'CRJ9'] },
  { icao: 'EZY', name: 'EasyJet', weight: 9, fleet: ['A320', 'A321'] },
  { icao: 'AEA', name: 'Air Europa', weight: 7, fleet: ['B738', 'B789'] },
  { icao: 'DLH', name: 'Lufthansa', weight: 6, fleet: ['A320', 'A321', 'E190', 'B748'] },
  { icao: 'AFR', name: 'Air France', weight: 5, fleet: ['A320', 'E190'] },
  { icao: 'BAW', name: 'British Airways', weight: 5, fleet: ['A320', 'A321', 'A388'] },
  { icao: 'LVL', name: 'LEVEL', weight: 4, fleet: ['A333'] },
  { icao: 'ANE', name: 'Air Nostrum', weight: 5, fleet: ['CRJ9', 'AT76'] },
  { icao: 'SWR', name: 'Swiss', weight: 3, fleet: ['A320', 'E190'] },
  { icao: 'KLM', name: 'KLM', weight: 3, fleet: ['B738', 'E190'] },
  { icao: 'UAE', name: 'Emirates', weight: 3, fleet: ['A359', 'B789', 'A388'] },
  { icao: 'AAL', name: 'American', weight: 2, fleet: ['B789', 'A333'] },
  { icao: 'CLX', name: 'Cargolux VIP', weight: 3, fleet: ['B748'] },
];

export function pickRandomAirlineAndAircraft(
  allowHeavy = true,
  allowVipSuper = false,
  customAirlines?: string[]
): {
  airline: AirlineSpec;
  template: AircraftTemplate;
  flightNumber: string;
} {
  const isCodeAllowed = (code: string): boolean => {
    const t = AIRCRAFT_TEMPLATES[code];
    if (!t) return false;
    if (t.isVipSuper && !allowVipSuper) return false;
    if (t.category === 'HEAVY' && !allowHeavy) return false;
    return true;
  };

  const eligibleAirlines = BCN_AIRLINES.filter((a) => a.fleet.some(isCodeAllowed));
  const totalWeight = eligibleAirlines.reduce((acc, a) => acc + a.weight, 0);
  let r = Math.random() * totalWeight;
  let chosen = eligibleAirlines[0];
  for (const airline of eligibleAirlines) {
    r -= airline.weight;
    if (r <= 0) {
      chosen = airline;
      break;
    }
  }
  const fleet = chosen.fleet.filter(isCodeAllowed);
  const code = fleet[Math.floor(Math.random() * fleet.length)];
  const template = AIRCRAFT_TEMPLATES[code];
  const num = 100 + Math.floor(Math.random() * 8899);

  // Honor imported Endless ATC custom airlines (~55% chance) so imported maps feel authentic!
  if (customAirlines && customAirlines.length > 0 && Math.random() < 0.55) {
    const customIcao = customAirlines[Math.floor(Math.random() * customAirlines.length)];
    return {
      airline: { icao: customIcao, name: customIcao, weight: 1, fleet: [code] },
      template,
      flightNumber: `${customIcao}${num}`,
    };
  }

  return {
    airline: chosen,
    template,
    flightNumber: `${chosen.icao}${num}`,
  };
}
