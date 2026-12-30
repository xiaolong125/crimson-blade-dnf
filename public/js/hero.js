import { summonSkeleton } from "./allies.js";
import { staffHeight } from "./arcane.js";
import { sfx } from "./audio.js";
import { applyHeroHitbox, applyZoneHit, impactFeedback, strikeEnemy } from "./combat.js";
import { FLOOR_BOT, FLOOR_TOP } from "./config.js";
import { CHAINS, CLASSES } from "./data/classes.js";
import { ROOMS, hasNextInArea } from "./data/rooms.js";
import { ACTIONS, ATTACKS } from "./data/skills.js";
import { ruled, sealed } from "./dm-events.js";
import { note } from "./dungeon-master.js";
import { LINK_WINDOW, activeSlot, hasteOf, skillCooldown, skillCost } from "./equipment.js";
import { addPopup, addShake, burstParticles, pushParticle, spawnShock, spawnSlash } from "./fx.js";
import { buffer, consumeBuffer, held, keys, touchStick } from "./input.js";
import { openMenu } from "./menu.js";
import { getHeroSprite, heroPose } from "./render.js";
import { writeSave } from "./save.js";
import { spawnProjectile } from "./projectiles.js";
import { game } from "./state.js";
import { loadRoom, nearBonfire, restAtBonfire } from "./world.js";

const EFFECTS = {
  sfx: (h, name, ...args) => sfx[name](...args),
  slash: (h, kind, life) => spawnSlash(h, kind, life),
  shock: (h, dx, radius) => spawnShock(h.x + h.facing * dx, h.z, radius, CLASSES[h.classId].look?.shock),
  burst: (h, dx, up, ...args) => burstParticles(h.x + h.facing * dx, h.z, up, ...args),
  popup: (h, up, ...args) => addPopup(h.x, h.z - up, ...args),
  shake: (h, amount) => addShake(amount),
  flash: (h, alpha) => { game.screenFlash = alpha; },
  dim: (h, alpha) => { game.dimAlpha = alpha; },
  push: (h, speed) => { h.vx = h.facing * speed; },
  leap: (h, speed) => { h.vh = -speed; h.h = Math.max(h.h, 2); },
  stop: (h) => { h.vx = 0; h.vz = 0; },
  touchdown: () => landHero(),
  rehit: (h) => h.hitIds.clear(),
  turn: (h, ix) => { if (ix !== 0) { const s = Math.sign(ix); h.facing = s; h.vx = Math.abs(h.vx) * s; } },
  pillars: (h) => spawnPillars(h.pillars),
  projectile: (h, kind, opts) => spawnProjectile(kind, opts, 1),
  backProjectile: (h, kind, opts) => spawnProjectile(kind, opts, -1),
  eruption: (h, dx, opts) => {
    const x = h.x + h.facing * dx;
    spawnShock(x, h.z, 46, opts.pal || CLASSES[h.classId].look?.shock);
    applyZoneHit(x, h.z, 27, 32, opts, h.facing * Math.sign(dx), new Set());
  },
  // Goes off under the nearest enemy ahead, `offset` to its side; with nobody in range, a fixed way ahead
  bombard: (h, range, offset, opts) => {
    const aim = aimAhead(h, range), x = aim.x + offset, { z } = aim;
    const { rx = 27, pal, blast, fx } = opts;
    spawnShock(x, z, rx + 19, pal);
    burstParticles(x, z, 6, 12, pal[1], 110, 260);
    if (fx) spawnSlash({ x, z, h: 0, facing: h.facing }, ...fx);
    if (blast) {
      const at = { x, z, facing: h.facing };
      spawnSlash({ ...at, h: 14 }, "bigBlast", 0.4);
      for (const side of [-24, 24]) spawnSlash({ ...at, x: x + side, h: 0 }, "flames", 0.6);
    }
    applyZoneHit(x, z, rx, 32, opts, h.facing, new Set());
  },
  // Same aim, but something that stays there and keeps hitting
  zone: (h, range, kind, opts) => spawnProjectile(kind, opts, 1, aimAhead(h, range)),
  summon: (h, shot) => summonSkeleton(shot),
  buff: (h, name, seconds) => { h.buffs[name] = seconds; },
  blink: (h, range) => blinkBehind(h, range),
  retreat: (h, distance) => blinkAway(h, distance),
  chainLightning: (h, maxTargets, range, opts) => castChainLightning(h, maxTargets, range, opts),
};

function runFx(list, ix) {
  // `turn` is the only effect that depends on live input
  for (const [name, ...args] of list) EFFECTS[name](game.hero, ...(name === "turn" ? [ix] : args));
}

function startHeroState(st) {
  const h = game.hero;
  h.state = st;
  h.stateTime = 0;
  h.hitIds.clear();
  h.eventsFired = 0;
  h.landed = false;
  h.superArmor = false;
  if (st !== "idle") h.comboGrace = 0;
}

const AWAKEN_SKILLS = new Set(["awaken", "str_awaken", "rng_awaken", "mag_meteor"]);

function startAction(id) {
  const h = game.hero, act = ACTIONS[id];
  startHeroState(id);
  h.superArmor = !!act.armor;
  if (act.invuln) h.invuln = Math.max(h.invuln, act.invuln);
  if (AWAKEN_SKILLS.has(id)) {
    const cls = CLASSES[h.classId];
    game.cutin = { classId: h.classId, title: act.name, sub: `${cls.name} · 觉醒解放`, timer: 0.92, dur: 0.92 };
    sfx.cutin();
  }
  if (act.start) runFx(act.start, 0);
}

function startAttack(step, ix) {
  const h = game.hero, combo = CLASSES[h.classId].combo;
  if (ix !== 0) h.facing = Math.sign(ix);
  h.vx = h.facing * (ACTIONS[combo[step]].lunge + (ix !== 0 ? 36 : 0));
  startAction(combo[step]);
  // Outlives the swing by ~0.2s so slightly late taps continue the string instead of restarting it
  h.comboNext = (step + 1) % combo.length;
  h.comboGrace = 0.45;
}

// Consumes a buffered press for a skill slot; on success pays the cost and enters the skill.
function consumeSkill(slot, ix) {
  const h = game.hero, cast = activeSlot(h, slot), id = h.slots[cast];
  if (!(buffer[slot] > 0)) return false;
  if (sealed(game, "skill")) { buffer[slot] = 0; addPopup(h.x, h.z - 58, "技能被封住", "#ff5e6c", 0.95); return false; }
  // Cooldown ends before the buffered press expires: keep the press queued instead of eating it
  if (h.cds[id] > 0 && h.cds[id] <= buffer[slot]) return false;
  buffer[slot] = 0;
  if (h.cds[id] > 0) { addPopup(h.x, h.z - 58, "冷却中", "#b8aecf", 0.85); return false; }
  const cost = skillCost(h, id);
  if (h.mp < cost) { addPopup(h.x, h.z - 58, "蓝量不足", "#58b8ff", 0.9); return false; }
  h.mp -= cost;
  h.cds[id] = skillCooldown(h, cast);
  if (CHAINS[slot]) h.links[slot] = cast === slot ? LINK_WINDOW : 0;
  if (ix !== 0) h.facing = Math.sign(ix);
  else if (cast !== slot) faceFoe(h);
  startAction(id);
  note("skill", id);
  return true;
}

// Rolls towards the held direction, or hops backwards when none is held
function tryDodge(ix, iz) {
  const h = game.hero;
  if (h.h > 0 || !(buffer.dodge > 0)) return false;
  buffer.dodge = 0;
  if (h.stamina <= 0 || h.winded) { addPopup(h.x, h.z - 58, "体力不足", "#8fd98a", 0.9); return false; }
  const d = CLASSES[h.classId].dodge;
  // Any stamina left is enough for one more roll, but running dry means catching breath first (`winded`)
  h.stamina = Math.max(0, h.stamina - (d.cost + h.mods.dodgeCost) * (ruled(game.progress, "heavy_dodge") ? 2 : 1));
  if (h.stamina <= 0) h.winded = true;
  h.staminaDelay = 0.7;
  startHeroState("dodge");
  note("dodge");
  const rolling = ix !== 0 || iz !== 0;
  const dxSign = Math.sign(ix), dzSign = Math.sign(iz);
  if (dxSign !== 0) h.facing = dxSign;
  h.dodge = { rolling, vx: rolling ? dxSign * d.speed[0] : -h.facing * d.backstep, vz: dzSign * d.speed[1], perfect: false };
  sfx.jump();
  burstParticles(h.x, h.z, 2, 5, CLASSES[h.classId].look?.spark || "#8c829e", 55, 180);
  const { dodgeFx } = CLASSES[h.classId].look || {};
  if (dodgeFx) spawnSlash(h, dodgeFx, d.dur);
  return true;
}

function updateStamina(h, sprintingNow, dt) {
  // Sprinting is free once the room is safe, so walking back for souls is not a chore
  if (sprintingNow && !game.roomCleared) {
    h.stamina = Math.max(0, h.stamina - 15 * dt);
    h.staminaDelay = 0.7;
    if (h.stamina <= 0) h.winded = true;
  } else if (h.staminaDelay > 0) {
    h.staminaDelay = Math.max(0, h.staminaDelay - dt);
  } else {
    h.stamina = Math.min(h.maxStamina, h.stamina + 32 * (1 + h.mods.staRegen) * dt);
  }
  if (h.stamina >= 25) h.winded = false;
}

function floorDustColor() {
  const r = ROOMS[game.roomIdx];
  if (r?.area === 2) return "#d8f4ff";
  if (r?.boss) return "#c7744c";
  return "#9e90a8";
}

function landHero() {
  const h = game.hero;
  h.landT = 0.1;
  const col = floorDustColor();
  burstParticles(h.x, h.z, 2, 6, col, 48, 160);
  // Crisp symmetrical dual-side foot dust / snow puff on touchdown
  for (const side of [-1, 1]) {
    pushParticle({
      x: h.x + side * 6, z: h.z + 1, h: 1,
      vx: side * (34 + Math.random() * 18), vz: (Math.random() - 0.5) * 10, vh: -22 - Math.random() * 16,
      size: 2, color: col, gravity: 130, life: 0.24, maxLife: 0.24,
    });
  }
}

// Strongest first, so mashing several keys never wastes the big one
const SLOT_PRIORITY = ["awaken", "weapon", "relic", "launcher"];
function tryStartSkill(ix) {
  const h = game.hero;
  // Off the ground only a leap can start: that is how the striker dives straight out of the uppercut
  return SLOT_PRIORITY.some((slot) => (h.h <= 4 || ACTIONS[h.slots[activeSlot(h, slot)]].land) && consumeSkill(slot, ix));
}

function spawnPillars(count) {
  const h = game.hero, r = ROOMS[game.roomIdx];
  for (let i = 0; i < count; i++) {
    const px = Math.max(36, Math.min(r.width - 36, h.x + h.facing * (48 + i * 48)));
    const pz = Math.max(FLOOR_TOP + 10, Math.min(FLOOR_BOT - 8, h.z + (i % 2 === 0 ? -10 : 12)));
    game.pillars.push({
      x: px, z: pz,
      delay: i * 0.08,
      age: 0, dur: 0.55,
      hitIds: new Set(),
    });
  }
}

const distTo = (h) => (e) => Math.abs(e.x - h.x) + Math.abs(e.z - h.z);
function nearestEnemy(h, accept) {
  const dist = distTo(h);
  return game.enemies.filter((e) => e.hp > 0 && accept(e)).sort((a, b) => dist(a) - dist(b))[0];
}

// The first skill of a chain may have dashed past its target: turn around if everyone close by is behind
function faceFoe(h) {
  const near = (e) => Math.abs(e.x - h.x) <= 120;
  if (nearestEnemy(h, (e) => near(e) && (e.x - h.x) * h.facing >= 0)) return;
  if (nearestEnemy(h, near)) h.facing = -h.facing;
}

// The nearest enemy in front within `range`, or a spot a fixed way ahead (but inside the room) when there is none
function aimAhead(h, range) {
  const ahead = (e) => (e.x - h.x) * h.facing;
  return nearestEnemy(h, (e) => ahead(e) > 0 && ahead(e) <= range)
    || { x: Math.max(24, Math.min(ROOMS[game.roomIdx].width - 24, h.x + h.facing * 150)), z: h.z };
}

// Teleports `distance` away from the nearest enemy and faces it. With a wall behind it may go past the enemy
// instead, but only if that really ends up further away: this must never bring the caster closer.
function blinkAway(h, distance) {
  const lo = 24, hi = ROOMS[game.roomIdx].width - 24;
  const e = nearestEnemy(h, () => true), from = e || { x: h.x + h.facing };
  const side = h.x === from.x ? -h.facing : Math.sign(h.x - from.x);
  const inRoom = (x) => Math.max(lo, Math.min(hi, x)), gap = (x) => Math.abs(x - from.x);
  const back = inRoom(h.x + side * distance), past = inRoom(from.x - side * distance);
  leaveShadow(h);
  h.x = e && gap(past) > gap(back) ? past : back;
  if (e) h.facing = e.x >= h.x ? 1 : -1;
  burstParticles(h.x, h.z, 26, 14, "#b48cff", 90, -60);
}

function leaveShadow(h) {
  game.ghosts.push({ sp: getHeroSprite(), x: h.x, z: h.z, h: h.h, facing: h.facing, life: 0.35, maxLife: 0.35 });
  burstParticles(h.x, h.z, 26, 14, "#b48cff", 90, -60);
}

// Teleports behind the nearest enemy, facing its back; with nobody in range it is a short dash
function blinkBehind(h, range) {
  const room = ROOMS[game.roomIdx];
  const dist = distTo(h);
  const near = game.enemies.filter((e) => e.hp > 0 && e.h < 40 && dist(e) <= range);
  leaveShadow(h);
  if (near.length) {
    const e = near.reduce((m, n) => (dist(n) < dist(m) ? n : m));
    h.x = e.x - e.facing * 36;
    h.z = e.z;
    h.facing = e.facing;
  } else {
    h.x += h.facing * 90;
  }
  h.x = Math.max(24, Math.min(room.width - 24, h.x));
  // The room edge may have pushed us back through the target: always end up facing it
  if (near.length) h.facing = near.reduce((m, n) => (dist(n) < dist(m) ? n : m)).x >= h.x ? 1 : -1;
  burstParticles(h.x, h.z, 26, 14, "#b48cff", 90, -60);
}

// Strikes the nearest enemy within `range`, then jumps on to others close to the last one, `maxTargets` in all
function castChainLightning(h, maxTargets, range, opts) {
  const pts = [{ x: h.x + h.facing * 30, z: h.z, h: staffHeight(h) }];
  const picked = new Set();
  const results = [];
  let cx = h.x, cz = h.z;

  for (let i = 0; i < maxTargets; i++) {
    let best = null, bestD = Infinity;
    for (const e of game.enemies) {
      if (e.hp <= 0 || picked.has(e.id)) continue;
      const d = Math.hypot(e.x - cx, (e.z - cz) * 1.4);
      if (d <= (i === 0 ? range : 190) && d < bestD) { best = e; bestD = d; }
    }
    if (!best) break;
    picked.add(best.id);
    pts.push({ x: best.x, z: best.z, h: best.h + 30 });
    results.push(strikeEnemy(best, opts, best.x >= cx ? 1 : -1));
    burstParticles(best.x, best.z, best.h + 30, 8, opts.pal ? "#ff2e4c" : "#6ee7ff", 110, 90);
    cx = best.x; cz = best.z;
  }

  if (pts.length === 1) {
    pts.push({ x: h.x + h.facing * 150, z: h.z, h: 34 });
  }
  game.slashes.push({ owner: h, facing: h.facing, kind: "chainArc", pal: opts.pal, pts, life: 0.24, maxLife: 0.24 });
  impactFeedback(results, opts, h.facing);
}

// Motes converging on the blade or the fists
function chargeFx(h) {
  const [hot, cool] = CLASSES[h.classId].look?.charge || ["#ffd0e0", "#ff3c6c"];
  for (let i = 0; i < 3; i++) {
    const a = Math.random() * Math.PI * 2, d = 46 + Math.random() * 30;
    pushParticle({
      x: h.x + Math.cos(a) * d, z: h.z, h: Math.max(2, 40 + Math.sin(a) * d), streak: true,
      vx: -Math.cos(a) * d / 0.18, vz: 0, vh: Math.sin(a) * d / 0.18,
      size: 2, color: i === 0 ? hot : cool, gravity: 0, life: 0.18, maxLife: 0.18,
    });
  }
}

function updateAction(h, act, dt, ix, iz, wantAttack) {
  const t = h.stateTime;
  // Normal attacks can always be dodged out of; skills only once their cancel window opens
  if ((h.state in ATTACKS || (act.cancelAt && t >= act.cancelAt)) && tryDodge(ix, iz)) return;
  const dashing = act.dash && t < act.dash.until;

  // Movement
  if (dashing) {
    h.vx = h.facing * act.dash.speed;
    h.vz = iz * act.dash.steerZ;
  } else {
    if (act.drag !== undefined) h.vx *= Math.pow(act.drag, dt);
    if (act.steerZ) h.vz = iz * act.steerZ;
    else if (!act.dash) h.vz = 0;
  }

  // Timeline
  if (act.chargeUntil && t < act.chargeUntil) chargeFx(h);
  while (act.events && h.eventsFired < act.events.length && t >= act.events[h.eventsFired].at) {
    runFx(act.events[h.eventsFired++].fx, ix);
  }
  if (dashing && Math.random() < act.dash.trail.chance) runFx([act.dash.trail.fx], ix);
  if (act.land && !h.landed && h.h <= 0 && h.vh >= 0) {
    h.landed = true;
    runFx(act.land.fx, ix);
    applyHeroHitbox(act.land.hit);
  }
  const hit = act.hits?.findLast((w) => t >= w.from && t <= w.to);
  if (hit) applyHeroHitbox(hit);

  // Cancels, then natural end
  if (act.jumpCancelAt && t >= act.jumpCancelAt && consumeBuffer("jump")) {
    startHeroState("jump");
    h.vh = -275; h.h = 2; h.vx = h.facing * 90;
    h.airSpeed = CLASSES[h.classId].airWalk; h.airSwings = 0;
    sfx.jump();
    return;
  }
  const chained = Object.keys(h.links).find((slot) => h.slots[slot] === h.state);
  if (chained && buffer[chained] > 0 && activeSlot(h, chained) !== chained) {
    if (t >= (act.linkAt ?? act.cancelAt) && (!act.land || h.landed)) { if (consumeSkill(chained, ix)) return; }
    else buffer[chained] = 0.14; // however early the second press comes, it waits for the link point
  }
  if (act.cancelAt && t >= act.cancelAt) {
    if (tryStartSkill(ix)) return;
    if (act.chain && wantAttack()) { startAttack(h.comboNext, ix); return; }
  }
  const recovered = act.recoverAt && t >= act.recoverAt && (ix !== 0 || iz !== 0 || buffer.jump > 0);
  if (recovered || (t >= act.end && (!act.land || h.landed))) startHeroState("idle");
}

function drinkPotions(h) {
  if ((sealed(game, "flask") || (ruled(game.progress, "no_flask") && !game.roomCleared)) && (buffer.use_hp > 0 || buffer.use_mp > 0)) {
    buffer.use_hp = buffer.use_mp = 0;
    addPopup(h.x, h.z - 58, "瓶子被封住", "#ff5e6c", 0.95);
  }
  if (consumeBuffer("use_hp")) {
    if (h.hpPots > 0 && h.hp < h.maxHp) {
      h.hpPots -= 1;
      note("flask");
      const heal = Math.round(h.maxHp * 0.45);
      h.hp = Math.min(h.maxHp, h.hp + heal);
      sfx.potion();
      addPopup(h.x, h.z - 58, `+${heal} 生命`, "#ff5e6c", 1.1);
      burstParticles(h.x, h.z, 24, 14, "#ff5e6c", 75, 120);
    }
  }
  if (consumeBuffer("use_mp")) {
    if (h.mpPots > 0 && h.mp < h.maxMp) {
      h.mpPots -= 1;
      note("flask");
      const rec = Math.round(h.maxMp * 0.55);
      h.mp = Math.min(h.maxMp, h.mp + rec);
      sfx.potion();
      addPopup(h.x, h.z - 58, `+${rec} 蓝量`, "#58b8ff", 1.1);
      burstParticles(h.x, h.z, 24, 14, "#58b8ff", 75, 120);
    }
  }
}

// Direction from keyboard or touch stick, each axis from -1 to 1
function moveInput() {
  let ix = 0, iz = 0;
  if (keys.KeyA || keys.ArrowLeft) ix -= 1;
  if (keys.KeyD || keys.ArrowRight) ix += 1;
  if (keys.KeyW || keys.ArrowUp) iz -= 1;
  if (keys.KeyS || keys.ArrowDown) iz += 1;
  if (touchStick.active) {
    if (touchStick.ix !== 0) ix = touchStick.ix;
    if (touchStick.iz !== 0) iz = touchStick.iz;
  }
  return [ix, iz];
}

// Right portal: next room of the area. Left rift portal: Area 1 <-> Area 2
function usePortals(h, ix) {
  const r = ROOMS[game.roomIdx];
  if (game.roomCleared && hasNextInArea(game.roomIdx) && h.x >= r.width - 44) {
    sfx.portal();
    loadRoom(game.roomIdx + 1);
    writeSave();
  } else if (game.progress.visited.includes(r.leftPortal) && game.roomCleared && h.x <= 30 && ix < 0) {
    const dest = ROOMS.findIndex((rm) => rm.key === r.leftPortal);
    if (dest >= 0) {
      sfx.portal();
      loadRoom(dest);
      game.hero.x = 136;
      game.hero.facing = 1;
      writeSave();
    }
  }
}

export function updateHero(dt) {
  const h = game.hero;
  const r = ROOMS[game.roomIdx];
  const cls = CLASSES[h.classId];

  const haste = hasteOf(h);
  // Only normal attacks speed up: a skill's timeline is what its damage is balanced around
  h.stateTime += dt * (h.state in ATTACKS || h.state === "air_atk" ? 1 + haste.fire : 1);
  h.animTimer += dt * (1 + haste.move);
  if (h.invuln > 0) h.invuln = Math.max(0, h.invuln - dt);
  if (h.flash > 0) h.flash = Math.max(0, h.flash - dt);
  if (h.landT > 0) h.landT = Math.max(0, h.landT - dt);
  if (h.comboGrace > 0) h.comboGrace = Math.max(0, h.comboGrace - dt);
  for (const k in h.buffs) h.buffs[k] = Math.max(0, h.buffs[k] - dt);
  if (h.buffs.lifesteal > 0 && Math.random() < 0.3) burstParticles(h.x, h.z, 20, 1, "#ff2e4c", 40, -120);
  // Only the mage regains MP by itself, and only while standing or casting: moving away must not pay for the next spell
  const settled = h.state === "idle" || h.state === "air_atk" || h.state in ACTIONS;
  if (cls.manaFlow && (settled || h.buffs.ward > 0)) h.mp = Math.min(h.maxMp, h.mp + cls.manaFlow * dt);
  for (const k in h.cds) h.cds[k] = Math.max(0, h.cds[k] - dt);
  for (const k in h.links) h.links[k] = Math.max(0, h.links[k] - dt);

  drinkPotions(h);

  const [ix, iz] = moveInput();
  held.attackTime = (held.attack || keys.KeyJ || keys.KeyX) ? held.attackTime + dt : 0;
  // Holding attack auto-chains. Read live rather than refilling the buffer, so
  // releasing the button never leaks one extra swing.
  const wantAttack = () => consumeBuffer("attack") || held.attackTime > 0.18;
  const wantSprint = !h.winded && (keys.ShiftLeft || keys.ShiftRight || held.dashTap || touchStick.sprint);
  if (h.critNext > 0) h.critNext = Math.max(0, h.critNext - dt);

  // State machine
  if (h.state === "hurt") {
    h.vx *= Math.pow(0.06, dt);
    if (h.stateTime >= 0.30 && h.h <= 0) startHeroState("idle");
  }
  else if (h.state === "idle" || h.state === "run") {
    if (nearBonfire() && consumeBuffer("interact")) {
      startHeroState("idle");
      h.vx = h.vz = 0;
      restAtBonfire();
      openMenu(true);
    } else if (tryDodge(ix, iz)) {
      // rolling
    } else if (tryStartSkill(ix)) {
      // skill started
    } else if (consumeBuffer("jump")) {
      startHeroState("jump");
      h.vh = -285;
      h.h = 1;
      h.airSpeed = (wantSprint ? cls.airRun : cls.airWalk) * (1 + haste.move); // sprint momentum carries through the jump
      h.airSwings = 0;
      h.vx = ix * h.airSpeed;
      h.vz = iz * 64;
      sfx.jump();
      burstParticles(h.x, h.z, 2, 6, floorDustColor(), 55, 180);
    } else if (wantAttack()) {
      startAttack(h.comboGrace > 0 ? h.comboNext : 0, ix);
    } else {
      if (ix !== 0) h.facing = Math.sign(ix);
      const [spdX, spdZ] = wantSprint ? cls.run : cls.walk;
      h.sprinting = wantSprint && (ix !== 0 || iz !== 0);
      h.vx = ix * spdX * (1 + haste.move);
      h.vz = iz * spdZ * (1 + haste.move);
      if (ix !== 0 || iz !== 0) {
        h.state = "run";
        if (h.sprinting && Math.random() < 0.28) {
          burstParticles(h.x - h.facing * 12, h.z, 2, 1, r.area === 2 ? "#d8f4ff" : (cls.look?.spark || "#8e82a0"), 30, 75);
        }
      } else {
        h.state = "idle";
      }
    }
  }
  else if (h.state === "jump" || h.state === "air_atk") {
    if (ix !== 0) { h.vx = ix * h.airSpeed; if (h.state === "jump") h.facing = Math.sign(ix); }
    else h.vx *= Math.pow(0.25, dt);
    h.vz = iz * 60;
    if (h.state === "air_atk" && h.stateTime >= cls.air.dur) h.state = "jump";
    if (h.state === "jump" && h.airSwings < cls.air.maxSwings && wantAttack()) {
      h.airSwings += 1;
      h.state = "air_atk";
      h.stateTime = 0;
      h.hitIds.clear();
      if (cls.air.projectile) {
        sfx[cls.air.projectile.sfx || "gunshot"](false);
        h.vh = Math.min(h.vh, -85);
        spawnProjectile(cls.air.projectile.kind, cls.air.projectile.opts, 1);
      } else {
        sfx.swing(1.18);
        spawnSlash(h, cls.air.slashes[h.airSwings - 1]);
      }
    }
    if (h.state === "air_atk" && h.stateTime >= cls.air.hit.from && h.stateTime <= cls.air.hit.to) {
      const hit = applyHeroHitbox(cls.air.hit);
      if (hit) h.vh = Math.min(h.vh, -70); // brief hang so follow-up air swings can connect
    }
    if (h.h <= 0 && h.vh >= 0) {
      landHero();
      startHeroState("idle");
    }
  }
  else if (h.state === "dodge") {
    const d = cls.dodge, slow = 1 - 0.55 * (h.stateTime / d.dur);
    h.vx = h.dodge.vx * slow;
    h.vz = h.dodge.vz * slow;
    if (h.stateTime >= d.dur) startHeroState("idle");
  }
  else {
    updateAction(h, ACTIONS[h.state], dt, ix, iz, wantAttack);
  }

  updateStamina(h, h.sprinting && h.state === "run", dt);

  // Afterimage trail
  const trailing = ACTIONS[h.state]?.ghosts || h.state === "dodge" || ((h.sprinting || h.buffs.haste > 0) && h.state === "run");
  h.ghostTimer -= dt;
  if (trailing && h.ghostTimer <= 0 && !heroPose(h).hidden) {
    h.ghostTimer = h.state === "run" ? 0.07 : 0.035;
    game.ghosts.push({ sp: getHeroSprite(), x: h.x, z: h.z, h: h.h, facing: h.facing, rot: heroPose(h).rot, life: 0.2, maxLife: 0.2 });
  }

  // Integrate hero physics
  h.x += h.vx * dt;
  h.z += h.vz * dt;
  if (h.h > 0 || h.vh < 0) {
    h.vh += 860 * dt;
    h.h -= h.vh * dt;
    if (h.h <= 0) { h.h = 0; h.vh = 0; }
  }

  // Clamp inside dungeon lane
  h.x = Math.max(24, Math.min(r.width - 24, h.x));
  h.z = Math.max(FLOOR_TOP, Math.min(FLOOR_BOT, h.z));

  usePortals(h, ix);
}
