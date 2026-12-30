import { sfx } from "./audio.js";
import { FLOOR_BOT, FLOOR_TOP } from "./config.js";
import { CLASSES } from "./data/classes.js";
import { isBoss } from "./data/enemies.js";
import { RARITY } from "./data/items.js";
import { ROOMS } from "./data/rooms.js";
import { ruled } from "./dm-events.js";
import { foeDefeated, note, onHeroDeath, summonDm } from "./dungeon-master.js";
import { addPopup, addShake, burstParticles, registerCombo, spawnDebris, spawnImpact, spawnPickup, spawnPropDebris } from "./fx.js";
import { classEpicWeapon, rollLoot } from "./loot.js";
import { dropSouls } from "./progress.js";
import { writeSave } from "./save.js";
import { game } from "./state.js";

export function bonusMul(e, backAttack, opts) {
  const h = game.hero, m = h.mods;
  let mul = 1;
  if (backAttack) mul += m.back;
  if (e.h > 2) mul += m.air;
  if (h.hp <= h.maxHp * 0.35) mul += m.lowHp;
  if (opts.skill) mul += m.skillDmg + (ruled(game.progress, "arcane") ? 0.4 : 0);
  else if (!opts.ally && ruled(game.progress, "sharp")) mul += 0.5;
  if (e.stoneT > 0) mul *= 0.6;
  if (e.staggeredT > 0) mul *= 1.3;
  if (e.brokenParts?.includes("pauldron")) mul *= 1.15;
  return mul;
}

export function onDamageDealt(dmg) {
  const h = game.hero;
  const share = (h.buffs.lifesteal > 0 ? 0.12 : 0) + (ruled(game.progress, "leech") ? 0.05 : 0);
  if (share) h.hp = Math.min(h.maxHp, h.hp + dmg * share);
}

// Resolves one hit on one enemy: damage, stagger, numbers, sparks. dir is the way the blow travels.
export function strikeEnemy(e, opts, dir) {
  const hero = game.hero;
  const backAttack = (e.facing === dir);
  const counter = (e.state === "windup" || e.state === "attack" || e.state === "roar" || e.state === "rush" || e.state === "cast");
  const crit = Math.random() < (0.24 + (backAttack ? 0.15 : 0)) || (hero.critNext > 0 && !opts.ally);
  let dmg = Math.round(hero.atk * (opts.mult || 1.0) * bonusMul(e, backAttack, opts) * (0.93 + Math.random() * 0.14));
  if (backAttack) dmg = Math.round(dmg * 1.15);
  if (counter) dmg = Math.round(dmg * 1.2);
  if (crit) dmg = Math.round(dmg * 1.45);

  e.hp = Math.max(0, e.hp - dmg);
  e.flash = 0.05; // hit-stop freezes this timer, so the white frame already lasts longer than 50ms
  e.shakeT = 0.16;
  game.lastTarget = e;
  game.lastTargetTimer = 4.5;
  game.score += dmg * 2;
  registerCombo(1);
  onDamageDealt(dmg);
  if (opts.status) applyStatus(e, opts.status);

  // MP gain on normal strikes
  if (opts.mpGain) hero.mp = Math.min(hero.maxMp, hero.mp + opts.mpGain);

  // Poise / Stagger build-up on Elite & Boss enemies
  let brokeStagger = false;
  if (e.maxStagger > 0 && e.hp > 0 && e.staggeredT <= 0) {
    const poise = Math.round((opts.mult || 1.0) * (opts.breakArmor ? 36 : opts.heavy ? 24 : 14) * (opts.skill ? 1.15 : 1.0));
    e.stagger = Math.min(e.maxStagger, (e.stagger || 0) + poise);
    e.staggerDelay = 3.5;
    if (e.stagger >= e.maxStagger) {
      brokeStagger = true;
      e.staggeredT = 2.5;
      e.state = "staggered";
      e.stateTime = 0;
      e.superArmor = false;
      e.telegraph = null;
      e.vx = 0; e.vz = 0;
      const nextPart = isBoss(e) && e.parts?.find((p) => !e.brokenParts?.includes(p.id));
      if (nextPart) {
        (e.brokenParts ??= []).push(nextPart.id);
        sfx.partBreak(e.type === "frost_boss");
        spawnDebris(e.type, nextPart.debris, e.x + e.facing * nextPart.ox, e.z, nextPart.oy, dir, nextPart.color);
        game.partBreak = { title: `${nextPart.callout}!!`, sub: nextPart.sub, color: nextPart.color, timer: 1.75, dur: 1.75 };
        game.screenFlash = Math.max(game.screenFlash, 0.28);
        game.hitStop = Math.max(game.hitStop, 0.12);
        if (game.slowMoTimer <= 0) { game.slowMoTimer = 0.38; game.timeScale = 0.32; }
        game.score += 1500;
        hero.stamina = Math.min(hero.maxStamina, hero.stamina + 18);
        hero.mp = Math.min(hero.maxMp, hero.mp + 15);
        addShake(10.5);
        addPopup(e.x, e.z - e.h - 94, `部位破坏 · ${nextPart.callout}!`, nextPart.color, 1.38);
        burstParticles(e.x + e.facing * nextPart.ox, e.z, nextPart.oy, 28, nextPart.color, 165, 240);
      } else {
        sfx.slam();
        addShake(8.5);
        game.hitStop = Math.max(game.hitStop, 0.09);
        if (game.slowMoTimer <= 0) { game.slowMoTimer = 0.26; game.timeScale = 0.42; }
        addPopup(e.x, e.z - e.h - 82, "失衡破防!! 伤害 +30%", "#ffd347", 1.32);
      }
      burstParticles(e.x, e.z, 34, 24, "#ffd347", 145, 200);
    }
  }

  // Knockback & juggle physics (Boss / Super Armor resists stun; staggered enemies stay kneeling!)
  const boss = isBoss(e);
  const armor = e.superArmor && !opts.breakArmor;
  if (!brokeStagger && e.staggeredT > 0) {
    e.vx = dir * Math.min(28, (opts.kbX || 40) * 0.25);
  } else if (!brokeStagger && !armor) {
    e.state = "hurt";
    e.stateTime = 0;
    e.facing = -dir;
    const kb = (opts.kbX || 70) * (boss ? 0.45 : 1.0);
    e.vx = opts.pull ? Math.sign(hero.x - e.x) * opts.pull : dir * kb;
    if (opts.launch && (!boss || e.hp <= 0)) {
      e.vh = -opts.launch;
      if (e.h < 2) e.h = 2;
    } else if (e.h > 2) {
      // Juggle re-lift keeps airborne enemies floating cleanly!
      e.vh = Math.min(e.vh, -(opts.juggleLift || 155));
    }
  } else if (!brokeStagger && armor) {
    addPopup(e.x, e.z - e.h - 56, "霸体!", "#ffd24c", 0.9);
  }

  const tag = crit ? `暴击 ${dmg}!` : `${dmg}`;
  addPopup(e.x, e.z - e.h - 46, tag, crit ? "#ffd347" : "#ffffff", crit ? 1.25 : 1.0);
  if (counter) addPopup(e.x, e.z - e.h - 60, "破招!", "#ff6b6b", 0.85);
  else if (backAttack) addPopup(e.x, e.z - e.h - 60, "背击!", "#66d9ff", 0.85);

  const fxColor = crit ? "#ffd347" : CLASSES[hero.classId].look?.spark || "#ff5263";
  burstParticles(e.x - dir * 6, e.z, e.h + 26, opts.heavy ? 12 : 6, fxColor, opts.heavy ? 135 : 95);
  spawnImpact(e.x - dir * 6, e.z, e.h + 28, dir, fxColor, !!opts.heavy || crit);

  const killed = e.hp <= 0;
  if (killed) onEnemyKilled(e);
  return { crit, killed };
}

// Screen-level impact, applied once per swing no matter how many targets it caught
export function impactFeedback(results, opts, dir) {
  if (!results.length) return;
  if (!opts.ally) game.hero.critNext = 0; // the guaranteed crit covers one swing
  // Crits and kills bite a little longer; capped so crowd hits never feel like lag
  const crit = results.some((r) => r.crit), killed = results.some((r) => r.killed);
  const stop = (opts.hitStop || 0.05) * (crit ? 1.35 : 1) + (killed ? 0.03 : 0);
  game.hitStop = Math.max(game.hitStop, Math.min(0.16, stop));
  addShake(opts.shake || (opts.heavy ? 5.5 : 2.6));
  game.kickX = -dir * (opts.heavy ? 6 : 2.5);
  sfx.hit(!!opts.heavy, crit);
}

function hitProps(hitIds, inRange, opts = null) {
  for (const p of game.props) {
    if (!p.alive || hitIds.has(p.id)) continue;
    if (inRange(p)) {
      hitIds.add(p.id);
      if (p.kind === "dummy") {
        // Immortal camp training dummy for combo practice
        const hero = game.hero;
        const dmg = Math.max(1, Math.round(hero.atk * (opts?.mult || 1.0)));
        p.flash = 0.08;
        p.shakeT = 0.22;
        p.wobbleDir = hero.facing || 1;
        registerCombo(1);
        if (opts?.mpGain) hero.mp = Math.min(hero.maxMp, hero.mp + opts.mpGain);
        sfx.hit(!!opts?.heavy, false);
        addShake(opts?.heavy ? 3.2 : 1.5);
        burstParticles(p.x, p.z, 26, opts?.heavy ? 10 : 6, "#e3b26f", 95);
        spawnImpact(p.x, p.z, 28, hero.facing || 1, CLASSES[hero.classId].look?.spark || "#ffd347", !!opts?.heavy);
        addPopup(p.x, p.z - 52, `${dmg}`, "#fff0a8", opts?.heavy ? 1.15 : 0.95);
        continue;
      }
      p.hp -= 1;
      p.flash = 0.12;
      p.shakeT = 0.14;
      sfx.breakProp(p.kind);
      burstParticles(p.x, p.z, 12, 12, "#c68b4a", 110);
      if (p.hp <= 0) {
        p.alive = false;
        addShake(3);
        spawnPropDebris(p.kind, p.x, p.z, game.hero?.facing || 1);
        const [orbs, value] = p.kind === "chest" ? [6, 30] : [2, 5];
        for (let i = 0; i < orbs; i++) spawnPickup("soul", p.x, p.z, Math.round(value * soulMul()));
        // The only potions outside the flasks: healing is meant to be a limited resource
        if (p.kind === "chest") {
          spawnPickup("hp", p.x - 10, p.z);
          spawnPickup("mp", p.x + 10, p.z);
          const drop = rollLoot("chest", game.hero.classId, game.progress);
          if (drop) {
            const rInfo = RARITY[drop.item.rarity];
            spawnPickup("loot", p.x, p.z, 0, { itemId: drop.id, rarity: drop.item.rarity, label: `[${rInfo.name}] ${drop.item.name}` });
          }
          addPopup(p.x, p.z - 28, "宝箱开启!", "#ffd754", 1.15);
        }
      }
    }
  }
}

export function applyHeroHitbox(opts) {
  const hero = game.hero;
  const f = hero.facing;
  const xMin = f > 0 ? hero.x - (opts.back || 8) : hero.x - opts.reach;
  const xMax = f > 0 ? hero.x + opts.reach : hero.x + (opts.back || 8);
  const zTol = opts.zTol || 26;
  if (game.debugHitbox) {
    game.hitboxFlashes.push({ kind: "rect", xMin, xMax, z: hero.z, zTol, color: "#ff4757", life: 0.12 });
  }

  hitProps(hero.hitIds, (p) => p.x >= xMin - 12 && p.x <= xMax + 12 && Math.abs(p.z - hero.z) <= zTol + 6, opts);

  const results = [];
  for (const e of game.enemies) {
    if (e.hp <= 0 || hero.hitIds.has(e.id)) continue;
    if (e.x < xMin - 14 || e.x > xMax + 14 || Math.abs(e.z - hero.z) > zTol) continue;
    if (e.h > (opts.maxAir || 78)) continue;
    hero.hitIds.add(e.id);
    // Radial swings push outwards, so targets behind the hero are not mistaken for back attacks
    results.push(strikeEnemy(e, opts, opts.radial ? (e.x >= hero.x ? 1 : -1) : f));
  }
  impactFeedback(results, opts, f);
  return results.length > 0;
}

// Hits everything inside an ellipse on the floor. Shared by projectiles and ground eruptions.
export function applyZoneHit(x, z, rx, rz, opts, dir, hitIds) {
  const inside = (o, pad) => Math.abs(o.x - x) <= rx + pad && Math.abs(o.z - z) <= rz;
  if (game.debugHitbox) {
    game.hitboxFlashes.push({ kind: "ellipse", x, z, rx, rz, color: "#ff9b42", life: 0.14 });
  }
  hitProps(hitIds, (p) => inside(p, 8), opts);
  const results = [];
  for (const e of game.enemies) {
    if (e.hp <= 0 || hitIds.has(e.id) || !inside(e, 10) || e.h > (opts.maxAir || 78)) continue;
    hitIds.add(e.id);
    results.push(strikeEnemy(e, opts, opts.radial ? (e.x >= x ? 1 : -1) : dir));
    if (opts.gather && e.state === "hurt") e.vx = (x - e.x) * opts.gather; // drawn to the middle, not knocked away
  }
  impactFeedback(results, opts, dir);
  return results.length > 0;
}

// status: seconds of `burn`, `slow`, `freeze` and `root` (both hold still, they only look different). Reapplying refreshes instead of stacking.
function applyStatus(e, status) {
  for (const k in status) e.status[k] = Math.max(e.status[k] || 0, status[k]);
}

const BURN_TICK = 0.5;
export function updateStatus(e, dt) {
  const st = e.status;
  for (const k of ["slow", "freeze", "root"]) if (st[k] > 0) st[k] = Math.max(0, st[k] - dt);
  if (!(st.burn > 0) || e.hp <= 0) return;
  st.burn = Math.max(0, st.burn - dt);
  st.burnTick = (st.burnTick || 0) + dt;
  if (Math.random() < 0.3) burstParticles(e.x, e.z, e.h + 24, 1, "#ff8c2e", 30, -120);
  if (st.burnTick < BURN_TICK) return;
  st.burnTick -= BURN_TICK;
  const dmg = Math.max(1, Math.round(game.hero.atk * 0.12));
  e.hp = Math.max(0, e.hp - dmg);
  onDamageDealt(dmg);
  addPopup(e.x, e.z - e.h - 40, `${dmg}`, "#ff9b42", 0.8);
  if (e.hp <= 0) onEnemyKilled(e);
}

const soulMul = () => (1 + game.hero.mods.souls) * (ruled(game.progress, "greedy") ? 2 : 1) * (game.progress?.abyss ? 1.5 : 1);
const SOULS = { goblin: 40, skeleton: 90, wraith: 75, frost_knight: 115, elite: 300, boss: 2000, frost_boss: 2800 };

export function onEnemyKilled(e) {
  game.kills += 1;
  const h = game.hero;
  const boss = isBoss(e);
  const souls = Math.round((e.elite ? SOULS.elite : (SOULS[e.type] || 60)) * soulMul());
  game.progress.souls += souls;
  addPopup(e.x, e.z - 30, `+${souls} 魂`, "#9fe8ff", 0.85);
  if (h.mods.killMp) h.mp = Math.min(h.maxMp, h.mp + h.mods.killMp);
  if (e.foe) foeDefeated(e);
  e.state = "dead";
  e.telegraph = null;
  e.deadTimer = 0.55;
  e.vx = -e.facing * 110;
  e.vh = -160;
  e.h = Math.max(e.h, 3);
  game.score += boss ? 5000 : e.elite ? 1200 : 400;
  burstParticles(e.x, e.z, e.h + 18, boss ? 26 : 12, "#b48cff", 55, -170); // soul embers drift up

  if (boss) {
    const { dm } = game.progress;
    if (dm.fed) {
      const back = Math.round(dm.fed * 1.5);
      game.progress.souls += back;
      dm.fed = 0;
      addPopup(e.x, e.z - 104, `吐出 ${back} 魂`, "#9fe8ff", 1.2);
    }
    // Slow-mo KO + golden loot beam
    game.slowMoTimer = 0.95;
    game.timeScale = 0.22;
    game.screenFlash = 0.45;
    addShake(11);
    sfx.slam();
    burstParticles(e.x, e.z, 34, 42, "#ffd347", 170, 260);
    burstParticles(e.x, e.z, 26, 30, "#ff4757", 145, 220);
    const area = ROOMS[game.roomIdx]?.area || 1;
    const epicDrop = classEpicWeapon(h.classId, new Set(game.progress.unlocked || []), area);
    const epicLabel = epicDrop ? `[史诗] ${epicDrop.item.name}` : (CLASSES[h.classId]?.epicName || "[史诗] 赤炎魔剑");
    spawnPickup("epic", Math.max(80, Math.min(ROOMS[game.roomIdx].width - 80, e.x)), Math.max(FLOOR_TOP + 18, Math.min(FLOOR_BOT - 14, e.z)), 0, {
      itemId: epicDrop?.id || null,
      label: epicLabel,
    });
    addPopup(e.x, e.z - 80, "领主击破!!", "#ffd347", 1.45);
  } else {
    const drop = rollLoot(e.elite ? "elite" : "mob", h.classId, game.progress, ROOMS[game.roomIdx]?.area || 1);
    if (drop) {
      const rInfo = RARITY[drop.item.rarity];
      spawnPickup("loot", e.x, e.z, 0, { itemId: drop.id, rarity: drop.item.rarity, label: `[${rInfo.name}] ${drop.item.name}` });
    }
  }
}

function perfectDodge(hero) {
  if (hero.dodge.perfect) return; // one reward per dodge, however many attacks it slipped
  hero.dodge.perfect = true;
  hero.stamina = Math.min(hero.maxStamina, hero.stamina + 20);
  hero.critNext = 2.5;
  // Never cut short a longer slow-motion that is already running (boss KO)
  if (game.slowMoTimer <= 0) { game.slowMoTimer = 0.35; game.timeScale = 0.35; }
  sfx.perfectDodge();
  addPopup(hero.x, hero.z - 62, "完美闪避!", "#8fe4ff", 1.15);
  burstParticles(hero.x, hero.z, 26, 18, "#8fe4ff", 120, 0);
}

export function damageHero(amount, fromX, knockX = 95, knockUp = 0, attacker = null) {
  const hero = game.hero;
  if (hero.invuln > 0 || hero.hp <= 0) return;
  if (hero.state === "dodge") {
    const d = CLASSES[hero.classId].dodge, t = hero.stateTime;
    if (t >= d.iFrom && t <= d.iTo) {
      if (t <= d.perfect) perfectDodge(hero);
      return;
    }
  }
  const stone = hero.buffs.stone > 0;
  if (ruled(game.progress, "fierce")) amount = Math.round(amount * 1.4);
  if (stone) amount = Math.round(amount * 0.6);
  hero.hp = Math.max(0, hero.hp - amount);
  hero.flash = 0.14;
  hero.invuln = 0.65;
  game.hurtVig = 1;
  game.hitsTaken += 1;
  note("hit", attacker?.name);
  game.combo = 0;
  sfx.hurt();
  addShake(4.8);
  game.hitStop = Math.max(game.hitStop, 0.055);
  addPopup(hero.x, hero.z - hero.h - 52, `-${amount}`, "#ff4757", 1.15);
  burstParticles(hero.x, hero.z, hero.h + 26, 12, "#ff4757", 105);

  if ((!hero.superArmor && !stone) || hero.hp <= 0) {
    hero.state = "hurt";
    hero.stateTime = 0;
    const dir = hero.x >= fromX ? 1 : -1;
    hero.vx = dir * knockX;
    if (knockUp > 0) { hero.vh = -knockUp; hero.h = Math.max(hero.h, 2); }
  }
  if (attacker && hero.mods.thorns && hero.hp > 0 && attacker.hp > 0) {
    const back = Math.round(amount * hero.mods.thorns);
    attacker.hp = Math.max(0, attacker.hp - back);
    attacker.flash = 0.05;
    addPopup(attacker.x, attacker.z - attacker.h - 46, `${back}`, "#8fe08a", 0.9);
    if (attacker.hp <= 0) onEnemyKilled(attacker);
  }
  if (hero.hp <= 0) {
    game.mode = "gameover";
    hero.flash = 0; // the world freezes here, which would leave the white hit frame on screen
    game.overlayAt = game.time;
    game.deaths += 1;
    const bet = onHeroDeath(attacker);
    game.lastDeath = { ...dropSouls(game.progress, game.roomIdx, hero.x, hero.z), bet };
    writeSave(); // immediately, so reloading the page cannot undo a death
    summonDm("death");
  }
}
