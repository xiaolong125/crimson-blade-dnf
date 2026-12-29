import { sfx } from "./audio.js";
import { hurtAlly } from "./allies.js";
import { damageHero, updateStatus } from "./combat.js";
import { FLOOR_BOT, FLOOR_TOP } from "./config.js";
import { ROOMS } from "./data/rooms.js";
import { ruled } from "./dm-events.js";
import { onRoomCleared } from "./dungeon-master.js";
import { addPopup, addShake, burstParticles, spawnShock, spawnSlash } from "./fx.js";
import { updatePower } from "./powers.js";
import { game } from "./state.js";
import { spawnEnemy, spawnWave } from "./world.js";

// Enemies go for whoever is closest, which is what makes summons useful as bait
function pickTarget(e) {
  let best = game.hero, bestD = Infinity;
  for (const t of [game.hero, ...game.allies]) {
    const d = Math.abs(t.x - e.x) + Math.abs(t.z - e.z) * 2;
    if (d < bestD) { best = t; bestD = d; }
  }
  return best;
}

// Turning takes a moment: instant tracking would make getting behind an enemy pointless.
// Returns whether the enemy is facing dx yet; it must be before starting an attack.
function turnTowards(e, dx, dt, delay) {
  const want = dx >= 0 ? 1 : -1;
  e.turnT = e.facing === want ? 0 : (e.turnT || 0) + dt;
  if (e.turnT >= delay) { e.facing = want; e.turnT = 0; }
  return e.facing === want;
}

// Damages everyone friendly inside the attack, not only the current target
export function strikeFriends(e, inRange, amount, fromX, knockX, knockUp) {
  let hit = false;
  for (const t of [game.hero, ...game.allies]) {
    if (!inRange(t)) continue;
    hit = true;
    if (t === game.hero) damageHero(amount, fromX, knockX, knockUp, e);
    else hurtAlly(t, amount);
  }
  if (hit && e.leechT > 0) {
    const heal = Math.round(amount * 1.5);
    e.hp = Math.min(e.maxHp, e.hp + heal);
    addPopup(e.x, e.z - 60, `+${heal}`, "#ff2e4c", 0.9);
  }
  return hit;
}

export function spawnEnemyProjectile(spec) {
  game.enemyProjectiles.push({ age: 0, ...spec });
}

function updateEnemyProjectiles(dt, room) {
  for (let i = game.enemyProjectiles.length - 1; i >= 0; i--) {
    const p = game.enemyProjectiles[i];
    p.age += dt;
    p.life -= dt;
    p.x += p.vx * dt;
    p.z += (p.vz || 0) * dt;
    if (p.kind === "enemyMagma" && Math.random() < 0.65) {
      burstParticles(p.x - p.dir * 8, p.z, 8, 1, "#ff7836", 55, 110);
    }
    const hit = strikeFriends(
      p.owner,
      (t) => Math.abs(t.x - p.x) <= p.rx && Math.abs(t.z - p.z) <= p.rz && t.h < p.maxH,
      p.dmg, p.x - p.dir * 10, p.kbX || 95, p.kbUp || 0,
    );
    if (hit || p.life <= 0 || p.x < 14 || p.x > room.width - 14) {
      burstParticles(p.x, p.z, p.h || 18, 8, p.kind === "enemyMagma" ? "#ff7836" : "#c8d0e0", 85, 120);
      game.enemyProjectiles.splice(i, 1);
    }
  }
}

export function updateEnemies(dt) {
  const h = game.hero;
  const r = ROOMS[game.roomIdx];

  updateEnemyProjectiles(dt, r);

  for (let i = game.enemies.length - 1; i >= 0; i--) {
    const e = game.enemies[i];
    updateStatus(e, dt);
    // Slow stretches the enemy's own clock, so wind-ups get longer along with movement
    const acting = e.state !== "hurt" && e.state !== "dead" && e.state !== "staggered";
    const caught = acting && (e.status.freeze > 0 || e.status.root > 0);
    const held = caught && e.type !== "boss"; // the boss is only slowed by it
    const slowed = caught || (acting && e.status.slow > 0);
    const edt = held ? 0 : slowed ? dt * (e.type === "boss" ? 0.75 : 0.5) : ruled(game.progress, "swift") ? dt * 1.3 : dt;
    e.stateTime += edt;
    if (e.flash > 0) e.flash = Math.max(0, e.flash - dt);
    if (e.shakeT > 0) e.shakeT = Math.max(0, e.shakeT - dt);
    if (e.aiCd > 0) e.aiCd = Math.max(0, e.aiCd - edt);

    // Slow poise decay if player stops pressuring an unbroken Elite/Boss
    if (e.maxStagger > 0 && e.staggeredT <= 0 && e.stagger > 0) {
      if (e.staggerDelay > 0) e.staggerDelay = Math.max(0, e.staggerDelay - dt);
      else e.stagger = Math.max(0, e.stagger - e.maxStagger * 0.08 * dt);
    }

    // Airborne / bounce physics (skip gravity override during Boss controlled leap arc)
    if (e.state !== "leap_air" && (e.h > 0 || e.vh < 0)) {
      e.vh += 780 * dt;
      e.h -= e.vh * dt;
      if (e.h <= 0) {
        e.h = 0;
        if (e.vh > 140) {
          // Ground bounce!
          e.vh = -e.vh * 0.34;
          burstParticles(e.x, e.z, 2, 6, "#8c829e", 55, 160);
        } else {
          e.vh = 0;
        }
      }
    }

    if (e.state === "dead") {
      e.vx *= Math.pow(0.08, dt);
      e.x += e.vx * dt;
      e.deadTimer -= dt;
      if (e.deadTimer <= 0) game.enemies.splice(i, 1);
      continue;
    }

    if (e.state === "staggered") {
      e.superArmor = false;
      e.telegraph = null;
      e.vx *= Math.pow(0.04, dt);
      e.x = Math.max(26, Math.min(r.width - 26, e.x + e.vx * dt));
      e.staggeredT -= dt;
      if (e.staggeredT <= 0) {
        e.staggeredT = 0;
        e.stagger = 0;
        e.state = "idle";
        e.stateTime = 0;
        e.aiCd = 0.45;
      }
      if (e.hp <= 0) e.state = "dead";
      continue;
    }

    if (e.state === "hurt") {
      if (e.type !== "boss") e.telegraph = null; // interrupted casts must not leave their warning on the floor
      e.vx *= Math.pow(0.06, dt);
      e.vz = 0;
      e.x += e.vx * dt;
      e.x = Math.max(24, Math.min(r.width - 24, e.x));
      if (e.h <= 0 && e.stateTime >= (e.type === "boss" ? 0.24 : 0.36)) {
        e.state = "idle";
        e.stateTime = 0;
      }
      continue;
    }
    if (held) { e.vx = e.vz = 0; continue; }

    const target = pickTarget(e);
    const dx = target.x - e.x;
    const dz = target.z - e.z;
    const absX = Math.abs(dx);
    const absZ = Math.abs(dz);

    if (e.type === "boss") {
      updateBossAI(e, edt, dx, dz, absX, absZ, r);
    } else if (!e.power || !updatePower(e, edt, target)) {
      updateMobAI(e, edt, dx, dz, absX, absZ);
    }

    // Thorns can kill mid-attack; the attack's own state change must not revive the corpse
    if (e.hp <= 0) e.state = "dead";

    e.x = Math.max(26, Math.min(r.width - 26, e.x));
    e.z = Math.max(FLOOR_TOP, Math.min(FLOOR_BOT, e.z));
  }

  // Wave & room progression
  if (game.enemies.length === 0 && !game.roomCleared) {
    if (game.waveIdx + 1 < r.waves.length) {
      spawnWave(game.waveIdx + 1);
      addPopup(h.x, h.z - 64, "援军来袭!", "#ff9b42", 1.05);
    } else if (game.roomIdx < ROOMS.length - 1) {
      game.roomCleared = true;
      sfx.portal();
      game.bannerText = "ROOM CLEAR!";
      game.bannerSub = "向右前往下一房间 →";
      game.bannerTimer = 2.0;
      onRoomCleared(); // after the banner, which a settled wager replaces
    } else {
      game.roomCleared = true;
      onRoomCleared();
    }
  }
}

function updateMobAI(e, dt, dx, dz, absX, absZ) {
  if (e.state === "idle" || e.state === "chase") {
    e.superArmor = false;
    e.telegraph = null;
    const aligned = turnTowards(e, dx, dt, 0.22);
    if (aligned && absX <= e.rangeX && absZ <= e.rangeZ && e.aiCd <= 0) {
      e.state = "windup";
      e.stateTime = 0;
      e.didHit = false;
      e.vx = 0; e.vz = 0;
      if (e.elite) e.superArmor = true;
    } else if (e.elite && aligned && absX > 92 && absX <= 290 && absZ <= 36 && e.aiCd <= 0) {
      // Elite anti-kite spinning thrown battle-axe (dodgeable with L or jumpable with Space)
      e.state = "axe_windup";
      e.stateTime = 0;
      e.superArmor = true;
      e.vx = 0; e.vz = 0;
      e.telegraph = { kind: "lane", dur: 0.52, x0: e.x, dir: e.facing, z: e.z };
      addPopup(e.x, e.z - 84, "回旋飞斧!", "#ff9b42", 0.95);
      sfx.swing(0.75);
    } else {
      e.state = "chase";
      // Approach hero's flank neatly without stacking identically
      const tx = dx - Math.sign(dx || e.facing) * (e.rangeX - 8);
      const len = Math.hypot(tx, dz) || 1;
      e.vx = (tx / len) * e.speed;
      e.vz = (dz / len) * (e.speed * 0.65);
      e.x += e.vx * dt;
      e.z += e.vz * dt;
    }
  } else if (e.state === "axe_windup") {
    if (e.stateTime >= 0.52) {
      e.telegraph = null;
      e.superArmor = false;
      e.state = "idle";
      e.stateTime = 0;
      e.aiCd = 2.0 + Math.random() * 0.5;
      sfx.swing(1.25);
      spawnEnemyProjectile({
        kind: "enemyAxe", owner: e, dir: e.facing,
        x: e.x + e.facing * 24, z: e.z, h: 28,
        vx: e.facing * 245, vz: 0,
        rx: 18, rz: 20, maxH: 46,
        dmg: Math.round(e.atk * 0.82), kbX: 85, kbUp: 0,
        life: 1.3, maxLife: 1.3,
      });
    }
  } else if (e.state === "windup") {
    const wind = e.type === "goblin" ? 0.34 : 0.46;
    if (e.stateTime >= wind) {
      e.state = "attack";
      e.stateTime = 0;
      e.vx = e.facing * (e.type === "goblin" ? 130 : 40);
      spawnSlash(e, "enemy");
      sfx.swing(e.type === "goblin" ? 1.35 : 0.78);
    }
  } else if (e.state === "attack") {
    e.vx *= Math.pow(0.05, dt);
    e.x += e.vx * dt;
    if (!e.didHit && e.stateTime >= 0.04 && e.stateTime <= 0.18) {
      e.didHit = strikeFriends(e, (t) => Math.abs(t.x - (e.x + e.facing * 20)) <= e.rangeX * 0.85 && Math.abs(t.z - e.z) <= 22 && t.h < 34,
        e.atk, e.x, 85, 0);
    }
    if (e.stateTime >= 0.36) {
      e.superArmor = false;
      e.state = "idle";
      e.stateTime = 0;
      e.aiCd = e.type === "goblin" ? 0.75 + Math.random() * 0.45 : 1.05 + Math.random() * 0.5;
    }
  }
}

function updateBossAI(e, dt, dx, dz, absX, absZ, room) {
  if (!e.enraged && e.hp <= e.maxHp * 0.42) {
    e.enraged = true;
    sfx.bossRoar();
    addShake(7);
    addPopup(e.x, e.z - 96, "领主狂暴!!", "#ff3c4d", 1.35);
    if (!e.summonedAdds) {
      e.summonedAdds = true;
      game.enemies.push(spawnEnemy({ type: "goblin", x: 90, z: 185 }));
      game.enemies.push(spawnEnemy({ type: "goblin", x: room.width - 90, z: 235 }));
    }
  }

  if (e.state === "idle" || e.state === "chase") {
    e.superArmor = false;
    e.telegraph = null;
    const aligned = turnTowards(e, dx, dt, 0.35);
    const speedMul = e.enraged ? 1.25 : 1.0;

    if (e.aiCd <= 0 && aligned) {
      if (absX <= 84 && absZ <= 30) {
        // Overhead Earthshaker Smash
        e.state = "roar";
        e.stateTime = 0;
        e.superArmor = true;
        e.didHit = false;
        e.telegraph = { kind: "smash", dur: e.enraged ? 0.50 : 0.62, x: e.x + e.facing * 44, z: e.z, rx: 56, rz: 26 };
        sfx.bossRoar();
        return;
      } else if (absX > 96) {
        // Rotate 3 anti-kite long-range attacks so ranged classes must read & dodge!
        const pat = e.attackPattern % 3;
        e.attackPattern += 1;
        if (pat === 0 && absZ <= 38) {
          // Obsidian Bull Rush!
          e.state = "rush_windup";
          e.stateTime = 0;
          e.superArmor = true;
          e.didHit = false;
          e.rushDir = e.facing;
          e.telegraph = { kind: "lane", dur: e.enraged ? 0.44 : 0.54, x0: e.x, dir: e.rushDir, z: e.z };
          sfx.bossRoar();
          return;
        }
        if (pat === 1 && absZ <= 42) {
          // Magma Ground Wave!
          e.state = "magma_windup";
          e.stateTime = 0;
          e.superArmor = true;
          e.rushDir = e.facing;
          e.telegraph = { kind: "lane", dur: e.enraged ? 0.48 : 0.58, x0: e.x, dir: e.rushDir, z: e.z };
          addPopup(e.x, e.z - 96, "熔岩地波!", "#ff7836", 1.15);
          sfx.bossRoar();
          return;
        }
        // Cataclysm Leap Smash onto locked target position!
        const tx = Math.max(54, Math.min(room.width - 54, e.x + dx));
        const tz = Math.max(FLOOR_TOP + 8, Math.min(FLOOR_BOT - 6, e.z + dz));
        e.state = "leap_windup";
        e.stateTime = 0;
        e.superArmor = true;
        e.leapTarget = { x0: e.x, z0: e.z, x1: tx, z1: tz };
        e.telegraph = { kind: "smash", dur: e.enraged ? 0.78 : 0.90, x: tx, z: tz, rx: 66, rz: 28 };
        addPopup(e.x, e.z - 96, "毁灭跳砸!", "#ff4757", 1.15);
        sfx.bossRoar();
        return;
      }
    }

    e.state = "chase";
    const len = Math.hypot(dx, dz) || 1;
    e.vx = (dx / len) * e.speed * speedMul;
    e.vz = (dz / len) * e.speed * 0.72 * speedMul;
    e.x += e.vx * dt;
    e.z += e.vz * dt;
  }
  else if (e.state === "magma_windup") {
    const wind = e.enraged ? 0.48 : 0.58;
    if (e.stateTime >= wind) {
      e.state = "smash";
      e.stateTime = 0;
      e.telegraph = null;
      sfx.slam();
      addShake(7);
      const sx = e.x + e.rushDir * 40;
      spawnShock(sx, e.z, 54);
      const waves = e.enraged ? [-16, 0, 16] : [0];
      for (const dzOff of waves) {
        spawnEnemyProjectile({
          kind: "enemyMagma", owner: e, dir: e.rushDir,
          x: sx, z: Math.max(FLOOR_TOP, Math.min(FLOOR_BOT, e.z + dzOff)), h: 12,
          vx: e.rushDir * (e.enraged ? 285 : 245), vz: 0,
          rx: 22, rz: 20, maxH: 30,
          dmg: Math.round(e.atk * 0.9), kbX: 120, kbUp: 110,
          life: 1.5, maxLife: 1.5,
        });
      }
    }
  }
  else if (e.state === "leap_windup") {
    const wind = e.enraged ? 0.28 : 0.34;
    if (e.stateTime >= wind) {
      e.state = "leap_air";
      e.stateTime = 0;
      sfx.jump();
      burstParticles(e.x, e.z, 6, 16, "#ff7836", 110, 180);
    }
  }
  else if (e.state === "leap_air") {
    const airDur = e.enraged ? 0.50 : 0.56;
    const t = Math.min(1, e.stateTime / airDur);
    const lp = e.leapTarget;
    if (lp) {
      e.x = lp.x0 + (lp.x1 - lp.x0) * t;
      e.z = lp.z0 + (lp.z1 - lp.z0) * t;
      e.h = Math.sin(t * Math.PI) * 115;
    }
    if (t >= 1) {
      e.h = 0; e.vh = 0;
      e.state = "smash";
      e.stateTime = 0;
      e.telegraph = null;
      sfx.slam();
      addShake(10);
      spawnShock(e.x, e.z, 84);
      burstParticles(e.x, e.z, 8, 34, "#ff7836", 170, 300);
      burstParticles(e.x, e.z, 6, 20, "#ffd347", 140, 240);
      strikeFriends(e, (tObj) => Math.abs(tObj.x - e.x) <= 68 && Math.abs(tObj.z - e.z) <= 30 && tObj.h < 34,
        Math.round(e.atk * 1.1), e.x, 155, 175);
    }
  }
  else if (e.state === "roar") {
    const wind = e.enraged ? 0.50 : 0.62;
    if (e.stateTime >= wind) {
      e.state = "smash";
      e.stateTime = 0;
      e.telegraph = null;
      sfx.slam();
      addShake(9);
      const sx = e.x + e.facing * 46;
      spawnShock(sx, e.z, 72);
      burstParticles(sx, e.z, 6, 28, "#ff9933", 155, 300);
      burstParticles(sx, e.z, 4, 18, "#ff3c4d", 125, 250);
      strikeFriends(e, (t) => Math.abs(t.x - sx) <= 60 && Math.abs(t.z - e.z) <= 28 && t.h < 32, e.atk, e.x, 140, 150);
    }
  }
  else if (e.state === "smash") {
    if (e.stateTime >= 0.45) {
      e.superArmor = false;
      e.state = "idle";
      e.stateTime = 0;
      e.aiCd = e.enraged ? 0.85 : 1.25;
    }
  }
  else if (e.state === "rush_windup") {
    if (e.stateTime >= (e.enraged ? 0.44 : 0.54)) {
      e.state = "rush";
      e.stateTime = 0;
      e.telegraph = null;
      sfx.slam();
      addShake(4);
    }
  }
  else if (e.state === "rush") {
    e.vx = e.rushDir * (e.enraged ? 260 : 215);
    e.x += e.vx * dt;
    if (Math.random() < 0.5) burstParticles(e.x - e.rushDir * 28, e.z, 4, 2, "#d88a3b", 60, 140);
    if (!e.didHit) {
      e.didHit = strikeFriends(e, (t) => Math.abs(t.x - e.x) <= 44 && Math.abs(t.z - e.z) <= 24 && t.h < 42,
        e.atk + 8, e.x - e.rushDir * 10, 165, 160);
    }
    const hitWall = (e.x <= 34 && e.rushDir < 0) || (e.x >= room.width - 34 && e.rushDir > 0);
    if (hitWall || e.stateTime >= 0.78) {
      if (hitWall) { addShake(7); sfx.slam(); }
      e.superArmor = false;
      e.state = "idle";
      e.stateTime = 0;
      e.aiCd = e.enraged ? 0.9 : 1.35;
    }
  }
}
