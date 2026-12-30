// Character progress: pure rules, no storage and no DOM. Everything here is what a save file contains.
import { CLASSES } from "./data/classes.js";
import { EQUIP_SLOTS } from "./data/items.js";
import { ROOMS } from "./data/rooms.js";
import { holderOf, newDm, sanitizeDm } from "./dm-events.js";
import { HINTS } from "./hints.js";
import { allClassItems, starterItems } from "./loot.js";

export const STATS = {
  vit: { name: "生命", desc: "生命上限 +12" },
  end: { name: "耐力", desc: "体力上限 +4" },
  str: { name: "攻击", desc: "攻击力 +1" },
  foc: { name: "专注", desc: "蓝量上限 +5，技能伤害 +4%" },
};
export const MAX_STAT = 40;
export const TOTAL_FLASKS = 4;
export const MAX_FORGE = 5, FORGE_ATK = 2; // weapon levels bought with souls, and the attack each one adds
export const FIRST_BONFIRE = "camp";
export const AREA2_BONFIRE = "frost_camp"; // opened by clearing area 1
export const RANK_ORDER = ["B", "A", "S", "SS", "SSS"];

export function newProgress(classId) {
  return {
    souls: 0,
    levels: { vit: 0, end: 0, str: 0, foc: 0 },
    forged: {},                   // weapon id -> levels bought at a bonfire; kept even while a thief has the weapon
    loadout: { ...CLASSES[classId].loadout },
    flasks: { hp: 2, mp: 2 },
    bonfire: FIRST_BONFIRE,       // room key to respawn in
    visited: [FIRST_BONFIRE],     // bonfires available for travel
    dropped: null,                // { room, x, z, amount } left behind by the last death
    clears: 0,
    records: {},                  // area1 / area2 -> { clears, bestRank, bestTime }
    abyss: false,                 // NG+ Abyss challenge unlocked after conquering Area 2
    hints: [],                    // ids of the key hints that are done with, see hints.js
    unlocked: starterItems(classId), // equipment discovered via drops/chests/boss
    lootMode: true,               // true = DNF drop-to-unlock adventure (default); false = free sandbox trial
    lootPity: 0,
    dm: newDm(),                  // the dungeon master's rules, enemies and memory
  };
}

export const abyssUnlocked = (p) => (p?.records?.area2?.clears || 0) > 0;

export function recordClear(p, area, rank, runTime) {
  const key = area === 2 ? "area2" : "area1";
  const prev = p.records[key];
  const wasAbyssOpen = abyssUnlocked(p);
  const rankIdx = RANK_ORDER.indexOf(rank);
  const prevIdx = prev ? RANK_ORDER.indexOf(prev.bestRank) : -1;
  const timeRounded = Math.max(1, Math.round(runTime * 10) / 10);
  const isFirstAreaClear = !prev || prev.clears === 0;
  const isNewRank = rankIdx > prevIdx;
  const isNewTime = !prev || timeRounded < prev.bestTime;
  p.records[key] = {
    clears: (prev?.clears || 0) + 1,
    bestRank: isNewRank ? rank : (prev?.bestRank || rank),
    bestTime: isNewTime ? timeRounded : (prev?.bestTime || timeRounded),
  };
  return {
    isFirstAreaClear,
    isNewRank,
    isNewTime,
    unlockedAbyss: !wasAbyssOpen && abyssUnlocked(p),
  };
}

export const level = (p) => 1 + Object.values(p.levels).reduce((a, b) => a + b, 0);
// Both prices are tuned to an average clear of the two areas (about 3400 and 4700 souls); balance them again when an area is added
export const levelCost = (p) => Math.round(300 * 1.13 ** (level(p) - 1));

export function buyLevel(p, stat) {
  const cost = levelCost(p);
  if (!(stat in STATS) || p.levels[stat] >= MAX_STAT || p.souls < cost) return false;
  p.souls -= cost;
  p.levels[stat] += 1;
  return true;
}

export const forgeCost = (p, id) => Math.round(500 * 1.5 ** (p.forged[id] || 0));

export function buyForge(classId, p, id) {
  if (id === null || !canEquip(classId, "weapon", id) || holderOf(p, id)) return false;
  const cost = forgeCost(p, id), now = p.forged[id] || 0;
  if (now >= MAX_FORGE || p.souls < cost) return false;
  p.souls -= cost;
  p.forged[id] = now + 1;
  return true;
}

export function canEquip(classId, slot, id) {
  if (id === null) return slot === "armor" || slot === "ring"; // a weapon and a relic always stay on: they fill skill keys
  const items = EQUIP_SLOTS[slot].items;
  // Object.hasOwn: ids can come from an imported file, so "constructor" and friends must not pass
  return Object.hasOwn(items, id) && (!items[id].classId || items[id].classId === classId);
}

// Dying drops everything in the room it happened in, or outside the door for a boss.
// Whatever was still lying around from the previous death is gone, even if this death drops nothing.
export function dropSouls(p, roomIdx, x, z) {
  let room = ROOMS[roomIdx];
  if (room.boss) { room = ROOMS[roomIdx - 1]; x = room.width - 80; }
  const lost = p.dropped?.amount || 0;
  p.dropped = p.souls > 0 ? { room: room.key, x: Math.round(x), z: Math.round(z), amount: p.souls } : null;
  p.souls = 0;
  return { lost, dropped: p.dropped?.amount || 0 };
}

// Rebuilds a progress object from untrusted data, field by field. Unknown items (e.g. from a newer
// version or an edited file) fall back to defaults rather than breaking the game.
export function sanitizeProgress(classId, raw) {
  const p = newProgress(classId);
  if (!raw || typeof raw !== "object") return p;
  const int = (v, max) => (Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0);
  const fire = (key) => ROOMS.some((r) => r.key === key && r.bonfire);
  p.souls = int(raw.souls, 1e9);
  p.clears = int(raw.clears, 1e6);
  for (const k in p.levels) p.levels[k] = int(raw.levels?.[k], MAX_STAT);
  for (const id in raw.forged) {
    const n = canEquip(classId, "weapon", id) ? int(raw.forged[id], MAX_FORGE) : 0;
    if (n) p.forged[id] = n;
  }
  for (const slot in p.loadout) {
    const id = raw.loadout?.[slot];
    if (id !== undefined && canEquip(classId, slot, id)) p.loadout[slot] = id;
  }
  if (Number.isFinite(raw.flasks?.hp)) p.flasks.hp = int(raw.flasks.hp, TOTAL_FLASKS);
  p.flasks.mp = TOTAL_FLASKS - p.flasks.hp;
  if (Array.isArray(raw.visited)) p.visited = [...new Set([FIRST_BONFIRE, ...raw.visited.filter(fire)])];
  if (p.visited.includes(raw.bonfire)) p.bonfire = raw.bonfire;
  const known = HINTS.map((h) => h.id);
  if (Array.isArray(raw.hints)) p.hints = known.filter((id) => raw.hints.includes(id));
  else if (p.clears > 0 || p.visited.length > 1) p.hints = known; // saved before hints existed, by someone who knows the keys
  const d = raw.dropped, room = d && ROOMS.find((r) => r.key === d.room);
  if (room && int(d.amount, 1e9) > 0) {
    p.dropped = { room: room.key, x: Math.max(30, int(d.x, room.width - 60)), z: Math.max(172, int(d.z, 244)), amount: int(d.amount, 1e9) };
  }
  // Saves from before the door to area 2 was locked: whoever cleared the game, or left souls in there, keeps the way in
  const inArea2 = room?.area === 2 && p.dropped;
  if ((p.clears > 0 || inArea2) && !p.visited.includes(AREA2_BONFIRE)) p.visited.push(AREA2_BONFIRE);
  const validIds = new Set(allClassItems(classId).map((x) => x.id));
  const rawUnlocked = Array.isArray(raw.unlocked) ? raw.unlocked.filter((id) => typeof id === "string" && validIds.has(id)) : [];
  p.unlocked = [...new Set([...starterItems(classId), ...rawUnlocked])];
  p.lootMode = raw.lootMode !== undefined ? !!raw.lootMode : true;
  p.lootPity = int(raw.lootPity, 10);
  if (raw.records && typeof raw.records === "object") {
    for (const key of ["area1", "area2"]) {
      const rec = raw.records[key];
      if (!rec || typeof rec !== "object") continue;
      const clears = int(rec.clears, 1e6);
      if (clears <= 0) continue;
      const bestRank = RANK_ORDER.includes(rec.bestRank) ? rec.bestRank : "B";
      const t = Number(rec.bestTime);
      const bestTime = Number.isFinite(t) && t > 0 ? Math.min(99999, Math.round(t * 10) / 10) : 999;
      p.records[key] = { clears, bestRank, bestTime };
    }
  }
  p.abyss = !!raw.abyss && abyssUnlocked(p);
  sanitizeDm(raw.dm, classId, p); // needs souls and dropped, so it comes last
  for (const slot in p.loadout) if (holderOf(p, p.loadout[slot])) p.loadout[slot] = CLASSES[classId].loadout[slot];
  return p;
}
