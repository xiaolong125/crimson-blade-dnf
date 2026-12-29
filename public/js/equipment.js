import { CHAINS, CLASSES } from "./data/classes.js";
import { EQUIP_SLOTS, WEAPONS } from "./data/items.js";
import { ACTIONS } from "./data/skills.js";
import { holderOf, ruled } from "./dm-events.js";
import { FORGE_ATK, canEquip } from "./progress.js";
import { game } from "./state.js";

const NO_MODS = { hp: 0, back: 0, air: 0, lowHp: 0, killMp: 0, thorns: 0, mpCost: 0, weaponCd: 0, staRegen: 0, dodgeCost: 0, souls: 0, skillDmg: 0 };

// The skill an item gives this class
export const itemSkill = (item, classId) => item.skills?.[classId] || item.skill;

// Pure: what a class ends up with for a loadout ({ weapon, relic, armor, ring } of item ids or null) and stat levels.
// `p` is the progress that holds the strengthened gear. `forged` weapon levels are bought with souls.
// Items won back from a thief (`reforged`: id -> times) have +30% passives, +3 weapon attack and shorter cooldowns.
export function computeStats(classId, loadout, levels, p) {
  const { forged, dm: { reforged } } = p;
  const cls = CLASSES[classId], mods = { ...NO_MODS };
  for (const slot in EQUIP_SLOTS) {
    const item = EQUIP_SLOTS[slot].items[loadout[slot]];
    for (const k in item?.mods) mods[k] += item.mods[k] * (k === "dodgeCost" ? 1 : 1 + 0.3 * (reforged[loadout[slot]] || 0));
  }
  mods.skillDmg += levels.foc * 0.04;
  const weapon = WEAPONS[loadout.weapon];
  return {
    mods,
    maxHp: Math.round((cls.hp + levels.vit * 12) * (1 + mods.hp)),
    maxMp: cls.mp + levels.foc * 5,
    maxStamina: cls.stamina + levels.end * 4,
    atk: cls.atk + weapon.atk + 3 * (reforged[loadout.weapon] || 0) + FORGE_ATK * (forged[loadout.weapon] || 0) + levels.str,
    pillars: 5 + (weapon.extraPillars || 0),
    slots: { ...cls.slots, weapon: weapon.skill, weapon2: weapon.skill2, relic: itemSkill(EQUIP_SLOTS.relic.items[loadout.relic], classId) },
  };
}

// What goes back into a slot when its item is stolen
export function fallbackItem(slot, classId) { return CLASSES[classId].loadout[slot]; }

export function applyLoadout(h) {
  const ratio = h.hp / h.maxHp;
  Object.assign(h, computeStats(h.classId, h.loadout, h.levels, game.progress));
  // Keep the health percentage: swapping armour must be neither a heal nor a death sentence
  h.hp = Math.min(h.maxHp, h.maxHp * ratio);
  h.lagHp = h.hp;
  h.mp = Math.min(h.maxMp, h.mp);
  h.stamina = Math.min(h.maxStamina, h.stamina);
  // Cooldowns are per skill and survive swapping, so re-equipping cannot reset them
  for (const id of Object.values(h.slots)) h.cds[id] ??= 0;
}

export function equip(h, slot, id) {
  if (!canEquip(h.classId, slot, id) || holderOf(game.progress, id)) return false;
  h.loadout[slot] = id;
  applyLoadout(h);
  return true;
}

// Fractions added to walking speed and to normal-attack speed while `haste` (the ranger's awakening) lasts
const NO_HASTE = { move: 0, fire: 0 }, HASTE = { move: 0.15, fire: 0.2 };
export const hasteOf = (h) => (h.buffs.haste > 0 ? WEAPONS[h.loadout.weapon].haste || HASTE : NO_HASTE);

export const LINK_WINDOW = 1.5; // seconds after the first skill of a chain in which its key casts the second
// The slot a key casts from right now: its own, or the second skill of its chain while that can really be used
export function activeSlot(h, slot) {
  const next = CHAINS[slot], id = h.slots[next];
  return next && h.links[slot] > 0 && h.cds[id] <= 0 && h.mp >= skillCost(h, id) ? next : slot;
}

export function skillCost(h, id) {
  return Math.round(ACTIONS[id].mp * (1 - h.mods.mpCost) * (ruled(game.progress, "quick") ? 0.5 : 1));
}
export function skillCooldown(h, slot) {
  const gear = slot === "weapon2" ? "weapon" : slot; // both weapon skills belong to the same item
  const reforged = game.progress.dm.reforged[h.loadout[gear]] || 0; // undefined for the class-fixed slots
  return ACTIONS[h.slots[slot]].cd * (gear === "weapon" ? 1 - h.mods.weaponCd : 1) * (1 - 0.2 * reforged) * (ruled(game.progress, "slow_cd") ? 1.5 : 1);
}
