// DNF-style equipment drop rolls, collection tracking, and duplicate-to-souls conversion.
import { CLASSES } from "./data/classes.js";
import { EQUIP_SLOTS, RARITY } from "./data/items.js";

const DUP_SOULS = { common: 60, rare: 120, epic: 260 };

export function starterItems(classId) {
  const lo = CLASSES[classId].loadout;
  return [lo.weapon, lo.relic].filter(Boolean);
}

export function allClassItems(classId) {
  const out = [];
  for (const [slot, def] of Object.entries(EQUIP_SLOTS)) {
    for (const [id, item] of Object.entries(def.items)) {
      if (!item.classId || item.classId === classId) out.push({ slot, id, item });
    }
  }
  return out;
}

export function classEpicWeapon(classId, owned = null, area = 1) {
  const epics = allClassItems(classId).filter((x) => x.slot === "weapon" && x.item.rarity === "epic");
  const ordered = area === 2 && epics.length > 1 ? [epics[1], epics[0], ...epics.slice(2)] : epics;
  if (owned) {
    const fresh = ordered.find((x) => !owned.has(x.id));
    if (fresh) return fresh;
  }
  return ordered[0] || null;
}

export function isUnlocked(p, id) {
  if (!id || !p?.lootMode) return true;
  return Array.isArray(p.unlocked) && p.unlocked.includes(id);
}

export function collectionStats(classId, p) {
  const all = allClassItems(classId);
  const owned = new Set(p?.unlocked || starterItems(classId));
  const count = all.filter((x) => owned.has(x.id)).length;
  return { count, total: all.length };
}

function pick(list) {
  return list.length ? list[Math.floor(Math.random() * list.length)] : null;
}

// source: "mob" | "elite" | "chest" | "boss"
export function rollLoot(source, classId, p, area = 1) {
  const owned = new Set(p?.unlocked || starterItems(classId));
  const abyss = !!p?.abyss;
  if (source === "boss") return classEpicWeapon(classId, owned, area);

  if (source === "elite") {
    const pity = p?.lootPity || 0;
    const hit = pity >= 2 || Math.random() < (abyss ? 0.65 : 0.45);
    if (p) p.lootPity = hit ? 0 : pity + 1;
    if (!hit) return null;
    const pool = allClassItems(classId).filter((x) => (x.slot === "relic" || x.slot === "ring") && (abyss || x.item.rarity !== "epic"));
    const fresh = pool.filter((x) => !owned.has(x.id));
    return pick(fresh.length ? fresh : pool);
  }

  if (source === "chest") {
    const pool = allClassItems(classId).filter((x) => x.item.rarity !== "epic");
    const fresh = pool.filter((x) => !owned.has(x.id));
    return pick(fresh.length ? fresh : pool);
  }

  // Regular mob: 12% drop chance (20% in Abyss), prefers uncollected non-epic items
  if (Math.random() >= (abyss ? 0.20 : 0.12)) return null;
  const pool = allClassItems(classId).filter((x) => x.item.rarity !== "epic");
  const fresh = pool.filter((x) => !owned.has(x.id));
  return pick(fresh.length ? fresh : pool);
}

export function findLootItem(id) {
  for (const [slot, def] of Object.entries(EQUIP_SLOTS)) {
    if (Object.hasOwn(def.items, id)) return { slot, id, item: def.items[id] };
  }
  return null;
}

export function collectLoot(p, itemId) {
  const found = findLootItem(itemId);
  if (!found || !p) return null;
  if (!Array.isArray(p.unlocked)) p.unlocked = [];
  const isNew = !p.unlocked.includes(itemId);
  if (isNew) {
    p.unlocked.push(itemId);
    return { isNew: true, ...found, bonusSouls: 0, rarity: RARITY[found.item.rarity] };
  }
  const bonusSouls = DUP_SOULS[found.item.rarity] || 60;
  p.souls += bonusSouls;
  return { isNew: false, ...found, bonusSouls, rarity: RARITY[found.item.rarity] };
}
