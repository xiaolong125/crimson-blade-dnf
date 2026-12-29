// Plays the real game through its keyboard input, from the first bonfire of an area to the epic drop of its boss.
// It spends no souls, so every run is a fresh character. Used by simulate.mjs and run.test.mjs.
// harness.mjs comes first: it creates the fake page that input.js needs while loading
import { down, env, fresh, game, step, tap, up, world } from "./harness.mjs";
import { ROOMS } from "../public/js/data/rooms.js";
import { activeSlot, equip, skillCost } from "../public/js/equipment.js";
import { keys } from "../public/js/input.js";

const SKILL_KEYS = { awaken: "KeyO", weapon: "KeyU", relic: "KeyI", launcher: "KeyK" };
const MOVE_KEYS = ["KeyA", "KeyD", "KeyW", "KeyS", "ShiftLeft"];
// Distance the bot fights at, and the furthest it still attacks from
const SPACING = { swordsman: [38, 56], striker: [34, 48], ranger: [130, 200], mage: [130, 200] };
// Seconds from the start of an enemy's wind-up until it can hurt, and how far away it matters: [seconds, x, z]
const threatOf = (e) => ({
  goblin: { windup: [0.38, 80, 30] },
  skeleton: { windup: [0.50, 80, 30] },
  boss: { roar: [e.enraged ? 0.50 : 0.62, 115, 36], rush_windup: [(e.enraged ? 0.44 : 0.54) + Math.max(0, Math.abs(e.x - game.hero.x) - 44) / (e.enraged ? 260 : 215), 400, 34],
    leap_air: [e.enraged ? 0.50 : 0.56, Math.abs(e.x - (e.leapTarget?.x1 ?? e.x)) + 80, 40] },
  wraith: {}, // only its arrows hurt
  frost_knight: { windup: [0.42, 95, 30], lance_dash: [untilReached(e, 60, e.elite ? 265 : 230), 190, 30] },
  frost_boss: { roar: [e.enraged ? 0.48 : 0.60, 130, 36], rush: [untilReached(e, 48, e.enraged ? 285 : 235), 270, 34],
    frost_cast: [e.enraged ? 0.68 : 0.82, inFrost(e) ? Infinity : -1, Infinity] },
})[e.type][e.state];
// For attacks that travel: seconds until something `reach` wide in front of the enemy touches the hero
const untilReached = (e, reach, speed) => e.stateTime + Math.max(0, Math.abs(e.x - game.hero.x) - reach) / speed;
const inFrost = (e) => !!e.frostTargets?.some((s) => Math.abs(game.hero.x - s.x) <= s.rx && Math.abs(game.hero.z - s.z) <= s.rz);

// `notice` is how often a wind-up is reacted to at all, `react` the seconds spent thinking before each skill and each new target.
// Without mistakes nobody would ever die and the numbers would say nothing.
export const PLAYERS = {
  novice: { name: "新手", notice: 0.1, react: 0.8 },
  average: { name: "普通", notice: 0.45, react: 0.45 },
  expert: { name: "熟练", notice: 0.85, react: 0.15 },
};

export function playRun({ classId, weapon, seed = 1, player = "average", bonfire = "camp", maxDeaths = 10, maxSeconds = 900 }) {
  fresh({ classId });
  if (weapon && !equip(game.hero, "weapon", weapon)) throw new Error(`${classId} 不能装备 ${weapon}`);
  game.progress.visited.push(bonfire);
  world.travelTo(bonfire);
  world.startRun();
  env.reseed(seed * 7919);
  let s = seed * 104729; // own generator: the bot's choices must not shift the game's crit rolls
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const { notice, react } = PLAYERS[player];
  const [near, reach] = SPACING[classId];
  const plans = new Map(); // enemy id or projectile -> when to dodge, or null for a wind-up that went unnoticed
  // Compared with the game's own state, because menus and deaths release every key
  const hold = (code, on) => { if (on !== !!keys[code]) (on ? down : up)(code); };
  const letGo = () => { for (const k of [...MOVE_KEYS, "KeyJ"]) hold(k, false); };
  // `hurt` is damage taken per room as a share of max HP; `combat` and `starved` are ticks, `starved` being those where a skill was
  // off cooldown but none of them affordable
  const stats = { cleared: false, seconds: 0, deaths: {}, hurt: {}, casts: 0, combat: 0, starved: 0 };
  let ticks = 0, died = 0, rested = -1, lastState = "", targetId = 0, castAt = 0, engageAt = 0;

  const walk = (tx, tz, tol = 4) => {
    const dx = tx - game.hero.x, dz = tz - game.hero.z;
    hold("KeyD", dx > tol); hold("KeyA", dx < -tol); hold("KeyS", dz > tol); hold("KeyW", dz < -tol);
    hold("ShiftLeft", game.roomCleared);
  };

  function fight(h, foes) {
    const dist = (e) => Math.abs(e.x - h.x) + Math.abs(e.z - h.z) * 2;
    // Sticks to one target until it is dead, like a player does, unless it got knocked far away
    let e = foes.find((f) => f.id === targetId && dist(f) < 160);
    if (!e) {
      e = foes.reduce((a, b) => (dist(b) < dist(a) ? b : a));
      targetId = e.id;
      engageAt = ticks + react * 60 * (0.5 + rnd());
    }
    const dx = e.x - h.x, gap = Math.abs(dx), lane = Math.abs(e.z - h.z);

    for (const foe of foes) {
      const threat = threatOf(foe);
      if (!threat) { plans.delete(foe.id); continue; }
      const [hitsAt, rx, rz] = threat;
      if (!plans.has(foe.id)) plans.set(foe.id, rnd() < notice ? hitsAt - 0.16 + rnd() * 0.12 : null);
      const at = plans.get(foe.id);
      if (at === null || foe.stateTime < at || Math.abs(foe.x - h.x) > rx || Math.abs(foe.z - h.z) > rz) continue;
      const room = ROOMS[game.roomIdx], away = h.x >= foe.x ? 1 : -1;
      const cornered = away > 0 ? h.x > room.width - 70 : h.x < 70;
      hold("KeyD", (cornered ? -away : away) > 0); hold("KeyA", (cornered ? -away : away) < 0);
      hold("KeyS", h.z < 207); hold("KeyW", h.z >= 207);
      tap("KeyL");
      plans.set(foe.id, null);
      return;
    }

    for (const p of game.enemyProjectiles) { // thrown axes and magma waves
      if (!plans.has(p)) plans.set(p, rnd() < notice ? 0.16 - rnd() * 0.12 : null);
      const at = plans.get(p), ahead = (h.x - p.x) * p.dir;
      if (at === null || ahead < 0 || (ahead - p.rx) / Math.abs(p.vx) > at || Math.abs(p.z - h.z) > p.rz + 6) continue;
      for (const k of MOVE_KEYS) hold(k, false);
      hold(h.z < 207 ? "KeyS" : "KeyW", true); // across the lanes, out of its line
      tap("KeyL");
      plans.set(p, null);
      return;
    }

    const free = h.state === "idle" || h.state === "run";
    if (h.hp < h.maxHp * 0.4 && free) tap("Digit1");
    const skillOf = (slot) => h.slots[activeSlot(h, slot)];
    const ready = Object.keys(SKILL_KEYS).filter((slot) => h.cds[skillOf(slot)] <= 0);
    const usable = ready.filter((slot) => h.mp >= skillCost(h, skillOf(slot)));
    stats.combat++;
    if (ready.length && !usable.length) {
      stats.starved++;
      if (free && ready.length >= 3) tap("Digit2");
    }

    const inReach = gap <= reach && lane <= 16;
    if (ticks < engageAt) letGo();
    else if (inReach) {
      for (const k of MOVE_KEYS) hold(k, false);
      if (gap > 6) hold(dx > 0 ? "KeyD" : "KeyA", Math.sign(dx) !== h.facing);
      if (usable.length && ticks >= castAt) {
        tap(SKILL_KEYS[usable[0]]);
        castAt = ticks + 20 + react * 60 * (0.5 + rnd()); // 20 ticks: about the length of a skill
      }
    } else walk(e.x - Math.sign(dx || 1) * near, e.z, 6);
    hold("KeyJ", inReach && ticks >= engageAt);
  }

  while (ticks < maxSeconds * 60 && !stats.cleared) {
    const h = game.hero, room = ROOMS[game.roomIdx];
    if (game.mode === "victory") { stats.cleared = true; break; }
    if (game.mode === "gameover") {
      stats.deaths[room.key] = (stats.deaths[room.key] || 0) + 1;
      if (++died >= maxDeaths) break;
      letGo();
      plans.clear(); rested = -1;
      step(60); world.continueFromOverlay();
      continue;
    }
    if (game.mode === "menu") { down("KeyB"); continue; }
    const foes = game.enemies.filter((e) => e.hp > 0);
    const loot = game.pickups.find((p) => p.h <= 0), chest = game.roomCleared && game.props.find((p) => p.alive && p.kind === "chest");
    if (foes.length) fight(h, foes);
    else {
      hold("KeyJ", false);
      if (loot) walk(loot.x, loot.z);
      else if (chest) {
        const side = h.x <= chest.x ? 1 : -1;
        if (Math.abs(chest.x - h.x) > 44 || Math.abs(chest.z - h.z) > 10) walk(chest.x - side * 36, chest.z);
        else if (h.facing !== side) walk(chest.x, h.z);
        else { letGo(); if (h.state === "idle") tap("KeyJ"); }
      } else if (room.bonfire && game.roomIdx > 0 && rested !== game.roomIdx) {
        walk(room.bonfire.x, room.bonfire.z);
        if (world.nearBonfire()) { tap("KeyF"); step(2); ticks += 2; if (game.mode === "menu") rested = game.roomIdx; }
      } else if (game.roomCleared) walk(room.width, 210);
    }
    const { hp } = game.hero;
    step(1); ticks++;
    if (game.hero.hp < hp) stats.hurt[room.key] = (stats.hurt[room.key] || 0) + (hp - game.hero.hp) / h.maxHp;
    if (game.hero.state !== lastState) { lastState = game.hero.state; if (Object.values(game.hero.slots).includes(lastState)) stats.casts++; }
  }
  letGo();
  stats.seconds = ticks / 60;
  return stats;
}
