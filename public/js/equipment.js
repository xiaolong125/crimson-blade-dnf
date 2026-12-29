import { CLASSES } from "./data/classes.js";
import { EQUIP_SLOTS, WEAPONS } from "./data/items.js";
import { ACTIONS } from "./data/skills.js";
import { canEquip } from "./progress.js";

const NO_MODS = { hp: 0, back: 0, air: 0, lowHp: 0, killMp: 0, thorns: 0, mpCost: 0, weaponCd: 0, staRegen: 0, dodgeCost: 0, souls: 0, skillDmg: 0 };

// Pure: what a class ends up with for a loadout ({ weapon, relic, armor, ring } of item ids or null) and stat levels
export function computeStats(classId, loadout, levels) {
  const cls = CLASSES[classId], mods = { ...NO_MODS };
  for (const slot in EQUIP_SLOTS) {
    const item = EQUIP_SLOTS[slot].items[loadout[slot]];
    for (const k in item?.mods) mods[k] += item.mods[k];
  }
  mods.skillDmg += levels.foc * 0.02;
  const weapon = WEAPONS[loadout.weapon];
  return {
    mods,
    maxHp: Math.round((cls.hp + levels.vit * 12) * (1 + mods.hp)),
    maxMp: cls.mp + levels.foc * 5,
    maxStamina: cls.stamina + levels.end * 4,
    atk: cls.atk + weapon.atk + levels.str,
    pillars: 5 + (weapon.extraPillars || 0),
    slots: { ...cls.slots, weapon: weapon.skill, relic: EQUIP_SLOTS.relic.items[loadout.relic].skill },
  };
}

export function applyLoadout(h) {
  const ratio = h.hp / h.maxHp;
  Object.assign(h, computeStats(h.classId, h.loadout, h.levels));
  // Keep the health percentage: swapping armour must be neither a heal nor a death sentence
  h.hp = Math.min(h.maxHp, h.maxHp * ratio);
  h.lagHp = h.hp;
  h.mp = Math.min(h.maxMp, h.mp);
  h.stamina = Math.min(h.maxStamina, h.stamina);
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
