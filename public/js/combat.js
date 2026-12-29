import { sfx } from "./audio.js";
import { FLOOR_BOT, FLOOR_TOP } from "./config.js";
import { ROOMS } from "./data/rooms.js";
import { addPopup, addShake, burstParticles, registerCombo, spawnImpact, spawnPickup } from "./fx.js";
import { game } from "./state.js";

export function applyHeroHitbox(opts) {
  const hero = game.hero;
  const f = hero.facing;
  const xMin = f > 0 ? hero.x - (opts.back || 8) : hero.x - opts.reach;
  const xMax = f > 0 ? hero.x + opts.reach : hero.x + (opts.back || 8);
  const zTol = opts.zTol || 26;
  const atkBonus = game.epicBuffTimer > 0 ? 1.35 : 1.0;

  // Hit props
  for (const p of game.props) {
    if (!p.alive || hero.hitIds.has(p.id)) continue;
    if (p.x >= xMin - 12 && p.x <= xMax + 12 && Math.abs(p.z - hero.z) <= zTol + 6) {
      hero.hitIds.add(p.id);
      p.hp -= 1;
      p.flash = 0.12;
      p.shakeT = 0.14;
      sfx.breakProp();
      burstParticles(p.x, p.z, 12, 12, "#c68b4a", 110);
      if (p.hp <= 0) {
        p.alive = false;
        addShake(3);
        const coins = p.kind === "chest" ? 6 : 2;
        for (let i = 0; i < coins; i++) spawnPickup("coin", p.x, p.z, 50 + Math.floor(Math.random() * 50));
        if (p.kind === "chest") {
          spawnPickup("hp", p.x - 10, p.z);
          spawnPickup("mp", p.x + 10, p.z);
          addPopup(p.x, p.z - 28, "宝箱开启!", "#ffd754", 1.15);
        } else {
          const r = Math.random();
          if (r < 0.48) spawnPickup("hp", p.x, p.z);
          else if (r < 0.80) spawnPickup("mp", p.x, p.z);
        }
      }
    }
  }

  // Hit enemies
  let landed = false, anyCrit = false, anyKill = false;
  for (const e of game.enemies) {
    if (e.hp <= 0 || hero.hitIds.has(e.id)) continue;
    if (e.x >= xMin - 14 && e.x <= xMax + 14 && Math.abs(e.z - hero.z) <= zTol) {
      if (e.h > (opts.maxAir || 78)) continue;
      hero.hitIds.add(e.id);
      landed = true;

      const backAttack = (e.facing === hero.facing);
      const counter = (e.state === "windup" || e.state === "attack" || e.state === "roar" || e.state === "rush");
      const crit = Math.random() < (0.24 + (backAttack ? 0.15 : 0));
      let dmg = Math.round(hero.atk * (opts.mult || 1.0) * atkBonus * (0.93 + Math.random() * 0.14));
      if (backAttack) dmg = Math.round(dmg * 1.15);
      if (counter) dmg = Math.round(dmg * 1.2);
      if (crit) { dmg = Math.round(dmg * 1.45); anyCrit = true; }

      e.hp = Math.max(0, e.hp - dmg);
      e.flash = 0.05; // hit-stop freezes this timer, so the white frame already lasts longer than 50ms
      e.shakeT = 0.16;
      game.lastTarget = e;
      game.lastTargetTimer = 4.5;
      game.score += dmg * 2;
      registerCombo(1);

      // MP gain on normal strikes
      if (opts.mpGain) hero.mp = Math.min(hero.maxMp, hero.mp + opts.mpGain);

      // Knockback & juggle physics (Boss / Super Armor resists stun!)
      const armor = e.superArmor && !opts.breakArmor;
      if (!armor) {
        e.state = "hurt";
        e.stateTime = 0;
        e.facing = -hero.facing;
        const kb = (opts.kbX || 70) * (e.type === "boss" ? 0.45 : 1.0);
        e.vx = hero.facing * kb;
        if (opts.launch && (e.type !== "boss" || e.hp <= 0)) {
          e.vh = -opts.launch;
          if (e.h < 2) e.h = 2;
        } else if (e.h > 2) {
          // Juggle re-lift keeps airborne enemies floating cleanly!
          e.vh = Math.min(e.vh, -(opts.juggleLift || 155));
        }
      } else {
        addPopup(e.x, e.z - e.h - 56, "霸体!", "#ffd24c", 0.9);
      }

      const tag = crit ? `CRIT ${dmg}!` : `${dmg}`;
      addPopup(e.x, e.z - e.h - 46, tag, crit ? "#ffd347" : "#ffffff", crit ? 1.25 : 1.0);
      if (counter) addPopup(e.x, e.z - e.h - 60, "COUNTER!", "#ff6b6b", 0.85);
      else if (backAttack) addPopup(e.x, e.z - e.h - 60, "BACK!", "#66d9ff", 0.85);

      const fxColor = crit ? "#ffd347" : "#ff5263";
      burstParticles(e.x - hero.facing * 6, e.z, e.h + 26, opts.heavy ? 12 : 6, fxColor, opts.heavy ? 135 : 95);
      spawnImpact(e.x - hero.facing * 6, e.z, e.h + 28, hero.facing, fxColor, !!opts.heavy || crit);

      if (e.hp <= 0) {
        anyKill = true;
        onEnemyKilled(e);
      }
    }
  }

  if (landed) {
    // Crits and kills bite a little longer; capped so crowd hits never feel like lag
    const stop = (opts.hitStop || 0.05) * (anyCrit ? 1.35 : 1) + (anyKill ? 0.03 : 0);
    game.hitStop = Math.max(game.hitStop, Math.min(0.16, stop));
    addShake(opts.shake || (opts.heavy ? 5.5 : 2.6));
    game.kickX = -f * (opts.heavy ? 6 : 2.5);
    sfx.hit(!!opts.heavy, anyCrit);
  }
  return landed;
}

export function onEnemyKilled(e) {
  game.kills += 1;
  e.state = "dead";
  e.deadTimer = 0.55;
  e.vx = -e.facing * 110;
  e.vh = -160;
  e.h = Math.max(e.h, 3);
  game.score += e.type === "boss" ? 5000 : e.elite ? 1200 : 400;
  burstParticles(e.x, e.z, e.h + 18, e.type === "boss" ? 26 : 12, "#b48cff", 55, -170); // soul embers drift up

  if (e.type === "boss") {
    // EPIC DNF SLOW-MO KO + GOLDEN EPIC BEAM!
    game.slowMoTimer = 0.95;
    game.timeScale = 0.22;
    game.screenFlash = 0.45;
    addShake(11);
    sfx.slam();
    burstParticles(e.x, e.z, 34, 42, "#ffd347", 170, 260);
    burstParticles(e.x, e.z, 26, 30, "#ff4757", 145, 220);
    for (let i = 0; i < 8; i++) spawnPickup("coin", e.x, e.z, 120);
    spawnPickup("epic", Math.max(80, Math.min(ROOMS[game.roomIdx].width - 80, e.x)), Math.max(FLOOR_TOP + 18, Math.min(FLOOR_BOT - 14, e.z)));
    addPopup(e.x, e.z - 80, "BOSS 击破!!", "#ffd347", 1.45);
  } else {
    spawnPickup("coin", e.x, e.z, e.elite ? 150 : 60);
    if (e.elite || Math.random() < 0.22) spawnPickup(Math.random() < 0.65 ? "hp" : "mp", e.x, e.z);
  }
}

export function damageHero(amount, fromX, knockX = 95, knockUp = 0) {
  const hero = game.hero;
  if (hero.invuln > 0 || hero.hp <= 0) return;
  hero.hp = Math.max(0, hero.hp - amount);
  hero.flash = 0.14;
  hero.invuln = 0.65;
  game.hurtVig = 1;
  game.hitsTaken += 1;
  game.combo = 0;
  sfx.hurt();
  addShake(4.8);
  game.hitStop = Math.max(game.hitStop, 0.055);
  addPopup(hero.x, hero.z - hero.h - 52, `-${amount}`, "#ff4757", 1.15);
  burstParticles(hero.x, hero.z, hero.h + 26, 12, "#ff4757", 105);

  if (!hero.superArmor || hero.hp <= 0) {
    hero.state = "hurt";
    hero.stateTime = 0;
    const dir = hero.x >= fromX ? 1 : -1;
    hero.vx = dir * knockX;
    if (knockUp > 0) { hero.vh = -knockUp; hero.h = Math.max(hero.h, 2); }
  }
  if (hero.hp <= 0) {
    game.mode = "gameover";
  }
}
