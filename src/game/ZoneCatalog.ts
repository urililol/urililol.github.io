import { UpgradeId, WeatherPhase, ZoneId } from './types';

export interface ZoneDef {
  id: ZoneId;
  name: string;
  icon: string;
  distance: number;
  rewardGold: number;
  reefFreqMult: number;
  leakFreqMult: number;
  chaosFreqMult: number;
  baseWeather: WeatherPhase;
  skyTop: number;
  skyHorizon: number;
  oceanDeep: number;
  oceanShallow: number;
  foamColor: number;
  reefColor: number;
  mossColor: number;
  sunIntensity: number;
  hemiIntensity: number;
  fogDensity: number;
  rainBase: number;
  description: string;
}

export interface ShopItemDef {
  id: UpgradeId;
  name: string;
  icon: string;
  cost: number;
  consumable?: boolean;
  description: string;
}

export const ZONE_ORDER: ZoneId[] = ['costa', 'arrecifes', 'tormenta', 'abisal'];

export const ZONE_CATALOG: Record<ZoneId, ZoneDef> = {
  costa: {
    id: 'costa',
    name: 'Costa Tranquila',
    icon: '🌴',
    distance: 850,
    rewardGold: 200,
    reefFreqMult: 0.9,
    leakFreqMult: 0.9,
    chaosFreqMult: 0.85,
    baseWeather: 'sunny',
    skyTop: 0x2890e8,
    skyHorizon: 0xa6e8ff,
    oceanDeep: 0x0c7ea8,
    oceanShallow: 0x1ec8c8,
    foamColor: 0xf4fcff,
    reefColor: 0x5c6770,
    mossColor: 0x3b8a6b,
    sunIntensity: 1.85,
    hemiIntensity: 1.15,
    fogDensity: 0.0072,
    rainBase: 0,
    description: 'Brisa cálida y aguas turquesa para calentar motores.',
  },
  arrecifes: {
    id: 'arrecifes',
    name: 'Arrecifes Rojos',
    icon: '🪨',
    distance: 950,
    rewardGold: 350,
    reefFreqMult: 1.55,
    leakFreqMult: 1.1,
    chaosFreqMult: 1.0,
    baseWeather: 'choppy',
    skyTop: 0xc2634b,
    skyHorizon: 0xffc694,
    oceanDeep: 0x0d5d73,
    oceanShallow: 0x229994,
    foamColor: 0xfff1dc,
    reefColor: 0xa84b38,
    mossColor: 0xd9804c,
    sunIntensity: 1.55,
    hemiIntensity: 0.95,
    fogDensity: 0.0082,
    rainBase: 0.1,
    description: 'Paso estrecho lleno de rocas terracota al atardecer.',
  },
  tormenta: {
    id: 'tormenta',
    name: 'Tormenta del Diablo',
    icon: '⛈️',
    distance: 1050,
    rewardGold: 500,
    reefFreqMult: 1.25,
    leakFreqMult: 1.3,
    chaosFreqMult: 1.35,
    baseWeather: 'storm',
    skyTop: 0x1b293b,
    skyHorizon: 0x3f5469,
    oceanDeep: 0x0b2a42,
    oceanShallow: 0x1f5f72,
    foamColor: 0xcde9f5,
    reefColor: 0x454f5e,
    mossColor: 0x2d6659,
    sunIntensity: 0.95,
    hemiIntensity: 0.72,
    fogDensity: 0.0105,
    rainBase: 0.72,
    description: 'Lluvia torrencial, rayos y olas gigantes sin descanso.',
  },
  abisal: {
    id: 'abisal',
    name: 'Aguas Abisales',
    icon: '🌌',
    distance: 1200,
    rewardGold: 800,
    reefFreqMult: 1.35,
    leakFreqMult: 1.45,
    chaosFreqMult: 1.55,
    baseWeather: 'storm',
    skyTop: 0x0a1024,
    skyHorizon: 0x162442,
    oceanDeep: 0x051026,
    oceanShallow: 0x0c2e4a,
    foamColor: 0x4ef5ff,
    reefColor: 0x2f3b52,
    mossColor: 0x26b5c2,
    sunIntensity: 0.42,
    hemiIntensity: 0.38,
    fogDensity: 0.012,
    rainBase: 0.85,
    description: 'Noche cerrada con espuma bioluminiscente. ¡Usa la linterna [L]!',
  },
};

export const SHOP_CATALOG: ShopItemDef[] = [
  {
    id: 'reinforcedPlanks',
    name: 'Tablas Reforzadas',
    icon: '🪵',
    cost: 320,
    description: 'Pilas más grandes, regeneración x2 y fugas 20% más lentas.',
  },
  {
    id: 'extraTar',
    name: 'Brea Extra',
    icon: '🫟',
    cost: 260,
    description: 'Capacidad de brea ampliada a 6/6 cargas por recarga.',
  },
  {
    id: 'xlBucket',
    name: 'Cubo XL',
    icon: '🪣',
    cost: 280,
    description: 'Achica el doble de agua (28%) en cada cubetazo.',
  },
  {
    id: 'nailGun',
    name: 'Pistola de Clavos',
    icon: '🔫',
    cost: 420,
    description: 'Clava cualquier tablón en 1 solo golpe neumático.',
  },
  {
    id: 'headlamp',
    name: 'Linterna Frontal [L]',
    icon: '🔦',
    cost: 240,
    description: 'Foco potente en el casco para ver en bodegas y Aguas Abisales.',
  },
  {
    id: 'coffeeBuff',
    name: 'Café y Sopa Caliente',
    icon: '☕',
    cost: 180,
    consumable: true,
    description: 'Para el próximo tramo: +25% velocidad y recuperación de O₂ x2.',
  },
];

export function createEmptyUpgrades() {
  return {
    reinforcedPlanks: false,
    extraTar: false,
    xlBucket: false,
    nailGun: false,
    headlamp: false,
    coffeeBuff: false,
  };
}
