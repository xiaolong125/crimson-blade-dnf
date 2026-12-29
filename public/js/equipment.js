import { CLASSES } from "./data/classes.js";
import { EQUIP_SLOTS, WEAPONS } from "./data/items.js";
import { ACTIONS } from "./data/skills.js";

const NO_MODS = { hp: 0, back: 0, air: 0, lowHp: 0, killMp: 0, thorns: 0, mpCost: 0, weaponCd: 0 };

// Pure: what a class ends up with when wearing a loadout ({ weapon, relic, armor, ring } of item ids or null)
export function computeStats(classId, loadout) {
  const cls = CLASSES[classId], mods = { ...NO_MODS };
  for (const slot in EQUIP_SLOTS) {
    const item = EQUIP_SLOTS[slot].items[loadout[slot]];
    for (const k in item?.mods) mods[k] += item.mods[k];
  }
  const weapon = WEAPONS[loadout.weapon];
  return {
    mods,
    maxHp: Math.round(cls.hp * (1 + mods.hp)),
    atk: cls.atk + weapon.atk,
    pillars: 5 + (weapon.extraPillars || 0),
    slots: { ...cls.slots, weapon: weapon.skill, relic: EQUIP_SLOTS.relic.items[loadout.relic].skill },
  };
}

export function canEquip(classId, slot, id) {
  if (id === null) return slot === "armor" || slot === "ring"; // a weapon and a relic always stay on: they fill skill keys
  const item = EQUIP_SLOTS[slot].items[id];
  return !!item && (!item.classId || item.classId === classId);
}

export function applyLoadout(h) {
  const ratio = h.hp / h.maxHp;
  Object.assign(h, computeStats(h.classId, h.loadout));
  // Keep the health percentage: swapping armour must be neither a heal nor a death sentence
  h.hp = Math.min(h.maxHp, h.maxHp * ratio);
  h.lagHp = h.hp;
  // Cooldowns are per skill and survive swapping, so re-equipping cannot reset them
  for (const id of Object.values(h.slots)) h.cds[id] ??= 0;
}

export function equip(h, slot, id) {
  if (!canEquip(h.classId, slot, id)) return false;
  h.loadout[slot] = id;
  applyLoadout(h);
  return true;
}

export function skillCost(h, id) {
  return Math.round(ACTIONS[id].mp * (1 - h.mods.mpCost));
}
export function skillCooldown(h, slot) {
  return ACTIONS[h.slots[slot]].cd * (slot === "weapon" ? 1 - h.mods.weaponCd : 1);
}
