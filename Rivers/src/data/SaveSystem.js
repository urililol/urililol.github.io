/**
 * Unified PC Save System for Aigües Braves Catalunya.
 * Persists coins, level records, vehicle upgrades, equipped/unlocked skins,
 * and player settings under localStorage key `aigues_braves_catalunya_v2`.
 */
import { VEHICLE_SKINS, getSkinById } from '../vehicles/VehicleSkins.js';

const STORAGE_KEY_V2 = 'aigues_braves_catalunya_v2';
const STORAGE_KEY_V1 = 'aigues_braves_catalunya_v1';

const VEHICLES = ['raft', 'hydrospeed', 'kayak'];

export const MAX_UPGRADE_LEVEL = 5;
export const UPGRADE_COSTS = [75, 140, 230, 350, 500];
export const MEDAL_RANK = { none: 0, bronze: 1, silver: 2, gold: 3, platinum: 4 };
export const BASE_TIER_COINS = { none: 25, bronze: 60, silver: 115, gold: 185, platinum: 290 };

function round2(v) {
  return Math.round(v * 100) / 100;
}

function createDefaultSave() {
  return {
    version: 2,
    coins: 0,
    levels: {},
    upgrades: {
      raft: { hull: 0, stamina: 0 },
      hydrospeed: { hull: 0, stamina: 0 },
      kayak: { hull: 0, stamina: 0 },
    },
    skins: {
      raft: { unlocked: ['default'], equipped: 'default' },
      hydrospeed: { unlocked: ['default'], equipped: 'default' },
      kayak: { unlocked: ['default'], equipped: 'default' },
    },
    settings: {
      muted: false,
      cameraModeIdx: 0,
    },
  };
}

function normalizeMedalKey(medalId) {
  if (typeof medalId === 'string' && Object.prototype.hasOwnProperty.call(MEDAL_RANK, medalId)) {
    return medalId;
  }
  return 'none';
}

function normalizeSave(raw) {
  const base = createDefaultSave();
  if (!raw || typeof raw !== 'object') return base;

  base.version = 2;
  base.coins = Number.isFinite(raw.coins) && raw.coins >= 0 ? Math.floor(raw.coins) : 0;

  if (raw.levels && typeof raw.levels === 'object') {
    for (const [id, rec] of Object.entries(raw.levels)) {
      if (!rec || typeof rec !== 'object') continue;
      const bestMedal = rec.bestMedal && MEDAL_RANK[rec.bestMedal] > 0 ? rec.bestMedal : null;
      const derivedRank = bestMedal ? MEDAL_RANK[bestMedal] : 0;
      const rewardedRank = Number.isFinite(rec.rewardedRank)
        ? Math.max(0, Math.min(4, Math.floor(rec.rewardedRank)))
        : derivedRank;
      base.levels[String(id)] = {
        bestTime: Number.isFinite(rec.bestTime) && rec.bestTime >= 0 ? rec.bestTime : null,
        bestMedal,
        rewardedRank,
        runs: Number.isFinite(rec.runs) && rec.runs >= 0 ? Math.floor(rec.runs) : 0,
      };
    }
  }

  for (const v of VEHICLES) {
    const u = raw.upgrades?.[v];
    if (u && typeof u === 'object') {
      base.upgrades[v] = {
        hull: Number.isFinite(u.hull)
          ? Math.max(0, Math.min(MAX_UPGRADE_LEVEL, Math.floor(u.hull)))
          : 0,
        stamina: Number.isFinite(u.stamina)
          ? Math.max(0, Math.min(MAX_UPGRADE_LEVEL, Math.floor(u.stamina)))
          : 0,
      };
    }

    const s = raw.skins?.[v];
    if (s && typeof s === 'object') {
      const unlockedSet = new Set(['default']);
      if (Array.isArray(s.unlocked)) {
        for (const id of s.unlocked) {
          if (typeof id === 'string' && id) unlockedSet.add(id);
        }
      }
      const catalog = VEHICLE_SKINS[v] || [];
      const equippedValid =
        typeof s.equipped === 'string' &&
        unlockedSet.has(s.equipped) &&
        catalog.some((item) => item.id === s.equipped);

      base.skins[v] = {
        unlocked: Array.from(unlockedSet),
        equipped: equippedValid ? s.equipped : 'default',
      };
    }
  }

  if (raw.settings && typeof raw.settings === 'object') {
    base.settings = {
      muted: Boolean(raw.settings.muted),
      cameraModeIdx: Number.isFinite(raw.settings.cameraModeIdx) && raw.settings.cameraModeIdx >= 0
        ? Math.floor(raw.settings.cameraModeIdx)
        : 0,
    };
  }

  return base;
}

function writeSave(save) {
  try {
    localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(save));
  } catch {
    // Ignore storage write/quota errors
  }
  return save;
}

function migrateFromV1() {
  try {
    const rawV1 = localStorage.getItem(STORAGE_KEY_V1);
    if (!rawV1) return null;
    const parsedV1 = JSON.parse(rawV1);
    if (!parsedV1 || typeof parsedV1 !== 'object') return null;

    const migrated = createDefaultSave();
    if (parsedV1.levels && typeof parsedV1.levels === 'object') {
      for (const [id, rec] of Object.entries(parsedV1.levels)) {
        if (!rec || typeof rec !== 'object') continue;
        const bestMedal = rec.bestMedal && MEDAL_RANK[rec.bestMedal] > 0 ? rec.bestMedal : null;
        const rewardedRank = bestMedal ? MEDAL_RANK[bestMedal] : 0;
        migrated.levels[String(id)] = {
          bestTime: Number.isFinite(rec.bestTime) && rec.bestTime >= 0 ? rec.bestTime : null,
          bestMedal,
          rewardedRank,
          runs: Number.isFinite(rec.runs) && rec.runs >= 0 ? Math.floor(rec.runs) : 0,
        };
      }
    }

    writeSave(migrated);
    return migrated;
  } catch {
    return null;
  }
}

/**
 * Load the unified v2 save object, migrating once from legacy v1 if needed.
 */
export function loadSave() {
  try {
    const rawV2 = localStorage.getItem(STORAGE_KEY_V2);
    if (rawV2) {
      const parsed = JSON.parse(rawV2);
      return normalizeSave(parsed);
    }
  } catch {
    // Ignore storage read/parse errors
  }

  const migrated = migrateFromV1();
  if (migrated) return migrated;

  return createDefaultSave();
}

export function getCoins() {
  return loadSave().coins;
}

export function getLevelProgress(levelId) {
  const save = loadSave();
  return save.levels[String(levelId)] || null;
}

export function getTotalMedalsCount(manifest) {
  const save = loadSave();
  let count = 0;
  if (Array.isArray(manifest)) {
    for (const lvl of manifest) {
      const rec = save.levels[String(lvl?.id)];
      if (rec?.bestMedal && MEDAL_RANK[rec.bestMedal] > 0) {
        count += 1;
      }
    }
  } else {
    for (const rec of Object.values(save.levels)) {
      if (rec?.bestMedal && MEDAL_RANK[rec.bestMedal] > 0) {
        count += 1;
      }
    }
  }
  return count;
}

/**
 * Award coins and update personal best / medal records on level completion.
 *
 * @param {object} level
 * @param {number} effectiveTime
 * @param {string|null} medalId
 */
export function awardFinishCoins(level, effectiveTime, medalId) {
  const save = loadSave();
  const key = String(level?.id ?? '');
  const prev = save.levels[key] || {
    bestTime: null,
    bestMedal: null,
    rewardedRank: 0,
    runs: 0,
  };

  const diffBonus = Math.round(((level?.difficultyRating || 1) - 1) * 14);
  const tierKey = medalId && BASE_TIER_COINS[medalId] ? medalId : 'none';
  const fullReward = BASE_TIER_COINS[tierKey] + diffBonus;
  const newRank = MEDAL_RANK[tierKey];
  const prevRewardedRank = prev.rewardedRank ?? 0;

  let coinsEarned;
  let isNewTier;
  let nextRewardedRank = prevRewardedRank;

  if (newRank > prevRewardedRank || prev.runs === 0) {
    coinsEarned = fullReward;
    isNewTier = true;
    nextRewardedRank = Math.max(prevRewardedRank, newRank);
  } else {
    coinsEarned = Math.round(fullReward * 0.35);
    isNewTier = false;
  }

  const isNewPb = prev.bestTime === null || effectiveTime < prev.bestTime;
  const bestTime = isNewPb ? effectiveTime : prev.bestTime;

  const prevMedalRank = prev.bestMedal ? (MEDAL_RANK[normalizeMedalKey(prev.bestMedal)] ?? 0) : 0;
  const normalizedMedal = newRank > 0 ? tierKey : null;
  const bestMedal = newRank > prevMedalRank ? normalizedMedal : prev.bestMedal;

  const record = {
    bestTime,
    bestMedal,
    rewardedRank: nextRewardedRank,
    runs: (prev.runs || 0) + 1,
  };

  save.levels[key] = record;
  save.coins += coinsEarned;
  writeSave(save);

  return {
    coinsEarned,
    totalCoins: save.coins,
    isNewPb,
    isNewTier,
    medalId: normalizedMedal,
    record,
  };
}

export function getVehicleUpgrades(vehicle) {
  const save = loadSave();
  const u = save.upgrades[vehicle];
  return u ? { hull: u.hull, stamina: u.stamina } : { hull: 0, stamina: 0 };
}

export function getUpgradeCost(vehicle, stat) {
  if (!VEHICLES.includes(vehicle) || (stat !== 'hull' && stat !== 'stamina')) {
    return null;
  }
  const upgrades = getVehicleUpgrades(vehicle);
  const curLevel = upgrades[stat] ?? 0;
  if (curLevel >= MAX_UPGRADE_LEVEL) return null;
  return UPGRADE_COSTS[curLevel] ?? null;
}

export function getUpgradeBonusSummary(vehicle) {
  const { hull, stamina } = getVehicleUpgrades(vehicle);
  return {
    hullLevel: hull,
    staminaLevel: stamina,
    maxHpMult: round2(1 + hull * 0.12),
    damageScaleMult: round2(1 - hull * 0.05),
    maxStaminaMult: round2(1 + stamina * 0.12),
    staminaRegenMult: round2(1 + stamina * 0.10),
    staminaDrainMult: round2(1 - stamina * 0.04),
  };
}

export function buyUpgrade(vehicle, stat) {
  const save = loadSave();
  if (!VEHICLES.includes(vehicle)) {
    return { ok: false, reason: 'invalid_vehicle', coins: save.coins, level: 0 };
  }
  if (stat !== 'hull' && stat !== 'stamina') {
    return { ok: false, reason: 'invalid_stat', coins: save.coins, level: 0 };
  }

  const curLevel = save.upgrades[vehicle][stat] ?? 0;
  if (curLevel >= MAX_UPGRADE_LEVEL) {
    return { ok: false, reason: 'maxed', coins: save.coins, level: curLevel };
  }

  const cost = UPGRADE_COSTS[curLevel];
  if (save.coins < cost) {
    return { ok: false, reason: 'insufficient_coins', coins: save.coins, level: curLevel };
  }

  save.coins -= cost;
  save.upgrades[vehicle][stat] = curLevel + 1;
  writeSave(save);

  return { ok: true, coins: save.coins, level: curLevel + 1 };
}

export function getVehicleSkinsState(vehicle) {
  const save = loadSave();
  const s = save.skins[vehicle];
  if (!s) return { unlocked: ['default'], equipped: 'default' };
  return { unlocked: s.unlocked.slice(), equipped: s.equipped };
}

export function getEquippedSkin(vehicle) {
  const state = getVehicleSkinsState(vehicle);
  return getSkinById(vehicle, state.equipped);
}

export function buyOrEquipSkin(vehicle, skinId) {
  const save = loadSave();
  const catalog = VEHICLE_SKINS[vehicle];
  if (!catalog) {
    return { ok: false, action: 'error', reason: 'invalid_vehicle', coins: save.coins, skin: null };
  }

  const skin = catalog.find((item) => item.id === skinId);
  if (!skin) {
    return { ok: false, action: 'error', reason: 'unknown_skin', coins: save.coins, skin: null };
  }

  const state = save.skins[vehicle];
  if (state.unlocked.includes(skinId) || skin.price === 0) {
    if (!state.unlocked.includes(skinId)) {
      state.unlocked.push(skinId);
    }
    state.equipped = skinId;
    writeSave(save);
    return { ok: true, action: 'equipped', coins: save.coins, skin };
  }

  if (save.coins < skin.price) {
    return { ok: false, action: 'error', reason: 'insufficient_coins', coins: save.coins, skin };
  }

  save.coins -= skin.price;
  state.unlocked.push(skinId);
  state.equipped = skinId;
  writeSave(save);

  return { ok: true, action: 'bought', coins: save.coins, skin };
}

export function getSettings() {
  const { settings } = loadSave();
  return { muted: Boolean(settings.muted), cameraModeIdx: settings.cameraModeIdx || 0 };
}

export function saveSettings(partial) {
  const save = loadSave();
  if (partial && typeof partial === 'object') {
    if (typeof partial.muted === 'boolean') {
      save.settings.muted = partial.muted;
    }
    if (Number.isFinite(partial.cameraModeIdx) && partial.cameraModeIdx >= 0) {
      save.settings.cameraModeIdx = Math.floor(partial.cameraModeIdx);
    }
  }
  writeSave(save);
  return { muted: save.settings.muted, cameraModeIdx: save.settings.cameraModeIdx };
}
