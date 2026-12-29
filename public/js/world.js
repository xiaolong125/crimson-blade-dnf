import { updateAllies } from "./allies.js";
import { sfx } from "./audio.js";
import { onEnemyKilled } from "./combat.js";
import { FLOOR_BOT, FLOOR_TOP, W } from "./config.js";
import { CLASSES } from "./data/classes.js";
import { ROOMS } from "./data/rooms.js";
import { updateEnemies } from "./enemies.js";
import { applyLoadout } from "./equipment.js";
import { addPopup, addShake, burstParticles, registerCombo, spawnImpact, updateFx } from "./fx.js";
import { updateHero } from "./hero.js";
import { tickBuffers } from "./input.js";
import { updateProjectiles } from "./projectiles.js";
import { game } from "./state.js";

export function createHero(classId = "swordsman") {
  const cls = CLASSES[classId];
  game.loadout ??= { ...cls.loadout };
  const h = {
    classId,
    loadout: game.loadout,
    x: 92, z: 210, h: 0,
    vx: 0, vz: 0, vh: 0,
    facing: 1,
    hp: cls.hp, maxHp: cls.hp, lagHp: cls.hp,
    mp: cls.mp, maxMp: cls.mp,
    hpPots: 2, mpPots: 2,
    buffs: { lifesteal: 0, stone: 0 },
    state: "idle", // idle, run, jump, air_atk, hurt, or an id from ACTIONS
    stateTime: 0,
    animTimer: 0,
    invuln: 0,
    flash: 0,
    superArmor: false,
    sprinting: false,
    eventsFired: 0, landed: false, // progress through the current action's timeline
    comboNext: 0, comboGrace: 0,
    airSpeed: cls.airWalk, airSwings: 0,
    landT: 0, ghostTimer: 0,
    hitIds: new Set(),
    cds: {},
  };
  applyLoadout(h); // adds maxHp, atk, mods, slots, pillars
  return h;
}

let nextEntityId = 1;

export function spawnEnemy(spec) {
  const id = nextEntityId++;
  if (spec.type === "goblin") {
    return {
      id, type: "goblin", name: "哥布林刀兵",
      x: spec.x, z: spec.z, h: 0, vx: 0, vz: 0, vh: 0,
      facing: -1,
      hp: 88, maxHp: 88, atk: 12, speed: 74,
      rangeX: 40, rangeZ: 18,
      state: "idle", stateTime: 0, aiCd: 0.4 + Math.random() * 0.6,
      flash: 0, shakeT: 0, superArmor: false,
      bars: 1, didHit: false, deadTimer: 0, status: {},
    };
  }
  if (spec.type === "skeleton") {
    const elite = !!spec.elite;
    return {
      id, type: "skeleton",
      name: elite ? "【精英】骸骨重斧将" : "骸骨重斧兵",
      elite,
      x: spec.x, z: spec.z, h: 0, vx: 0, vz: 0, vh: 0,
      facing: -1,
      hp: elite ? 245 : 155, maxHp: elite ? 245 : 155,
      atk: elite ? 22 : 17, speed: elite ? 56 : 48,
      rangeX: 48, rangeZ: 22,
      state: "idle", stateTime: 0, aiCd: 0.5 + Math.random() * 0.6,
      flash: 0, shakeT: 0, superArmor: false,
      bars: elite ? 2 : 1, didHit: false, deadTimer: 0, status: {},
    };
  }
  // Boss: Obsidian Minotaur Lord
  return {
    id, type: "boss", name: "暗影牛头巨兽 · 巴尔萨泽",
    x: spec.x, z: spec.z, h: 0, vx: 0, vz: 0, vh: 0,
    facing: -1,
    hp: 960, maxHp: 960, atk: 28, speed: 58,
    rangeX: 74, rangeZ: 28,
    state: "idle", stateTime: 0, aiCd: 0.9,
    flash: 0, shakeT: 0, superArmor: false,
    bars: 5, didHit: false, deadTimer: 0,
    enraged: false, summonedAdds: false,
    attackPattern: 0, rushDir: -1,
    telegraph: null, status: {},
  };
}

export function loadRoom(idx) {
  game.roomIdx = idx;
  game.waveIdx = 0;
  game.roomCleared = false;
  const r = ROOMS[idx];
  game.enemies = [];
  game.props = r.props.map((p, i) => ({
    id: 10000 + idx * 100 + i,
    kind: p.kind,
    x: p.x, z: p.z,
    hp: p.kind === "chest" ? 2 : 1,
    flash: 0, shakeT: 0, alive: true,
  }));
  game.allies = [];
  game.projectiles = [];
  game.pickups = [];
  game.slashes = [];
  game.shocks = [];
  game.impacts = [];
  game.ghosts = [];
  game.pillars = [];
  game.hero.x = 76;
  game.hero.z = 212;
  game.hero.h = 0;
  game.hero.vx = game.hero.vz = game.hero.vh = 0;
  game.hero.facing = 1;
  game.hero.state = "idle";
  game.hero.stateTime = 0;
  game.camX = 0;
  game.bannerText = idx === 2 ? "WARNING · 领主降临" : r.name;
  game.bannerSub = r.sub;
  game.bannerTimer = 2.4;
  if (idx === 2) sfx.bossRoar();
  spawnWave(0);
}

export function spawnWave(wIdx) {
  const r = ROOMS[game.roomIdx];
  game.waveIdx = wIdx;
  const wave = r.waves[wIdx] || [];
  for (const s of wave) {
    const e = spawnEnemy(s);
    game.enemies.push(e);
    burstParticles(e.x, e.z, 18, 12, e.type === "boss" ? "#ff4757" : "#a074ff", 70);
  }
}

export function startNewGame() {
  game.mode = "play";
  game.runTime = 0;
  game.timeScale = 1;
  game.slowMoTimer = 0;
  game.hitStop = 0;
  game.shake = 0;
  game.kickX = 0;
  game.dimAlpha = 0;
  game.screenFlash = 0;
  game.hurtVig = 0;
  game.score = 0;
  game.gold = 0;
  game.hitsTaken = 0;
  game.kills = 0;
  game.combo = 0;
  game.maxCombo = 0;
  game.comboTimer = 0;
  game.lastTarget = null;
  game.lastTargetTimer = 0;
  game.epicCollected = false;
  game.epicBuffTimer = 0;
  game.particles = [];
  game.popups = [];
  game.hero = createHero();
  loadRoom(0);
}

function updateWorldEffects(dt) {
  const h = game.hero;
  const r = ROOMS[game.roomIdx];

  if (game.dimAlpha > 0) game.dimAlpha = Math.max(0, game.dimAlpha - 1.2 * dt);
  if (game.bannerTimer > 0) game.bannerTimer = Math.max(0, game.bannerTimer - dt);
  if (game.epicBuffTimer > 0) game.epicBuffTimer = Math.max(0, game.epicBuffTimer - dt);
  if (game.lastTargetTimer > 0) game.lastTargetTimer = Math.max(0, game.lastTargetTimer - dt);
  if (game.comboTimer > 0) {
    game.comboTimer -= dt;
    if (game.comboTimer <= 0) game.combo = 0;
  }

  // Awakening Blood-Sword Pillars
  for (let i = game.pillars.length - 1; i >= 0; i--) {
    const p = game.pillars[i];
    if (p.delay > 0) { p.delay -= dt; continue; }
    if (p.age === 0) {
      sfx.hit(true);
      addShake(4.5);
      burstParticles(p.x, p.z, 14, 16, "#ff3c5c", 130, 220);
    }
    p.age += dt;
    if (p.age <= 0.25) {
      for (const e of game.enemies) {
        if (e.hp <= 0 || p.hitIds.has(e.id)) continue;
        if (Math.abs(e.x - p.x) <= 36 && Math.abs(e.z - p.z) <= 32) {
          p.hitIds.add(e.id);
          const dmg = Math.round(h.atk * 1.85);
          e.hp = Math.max(0, e.hp - dmg);
          e.flash = 0.14; e.shakeT = 0.16;
          game.lastTarget = e; game.lastTargetTimer = 4.5;
          game.score += dmg * 3;
          registerCombo(1);
          if (e.type !== "boss") { e.state = "hurt"; e.stateTime = 0; e.vh = -215; e.h = Math.max(e.h, 2); }
          addPopup(e.x, e.z - e.h - 56, `CRIT ${dmg}!`, "#ff66ff", 1.3);
          burstParticles(e.x, e.z, e.h + 28, 8, "#ff66ff", 135);
          spawnImpact(e.x, e.z, e.h + 30, h.facing, "#ff66ff", true);
          game.hitStop = Math.max(game.hitStop, 0.045);
          if (e.hp <= 0) onEnemyKilled(e);
        }
      }
    }
    if (p.age >= p.dur) game.pillars.splice(i, 1);
  }

  // Props flash/shake
  for (const p of game.props) {
    if (p.flash > 0) p.flash = Math.max(0, p.flash - dt);
    if (p.shakeT > 0) p.shakeT = Math.max(0, p.shakeT - dt);
  }

  // Pickups bounce & magnet collect
  for (let i = game.pickups.length - 1; i >= 0; i--) {
    const pk = game.pickups[i];
    pk.age += dt;
    if (pk.h > 0 || pk.vh < 0) {
      pk.vh += 560 * dt;
      pk.h -= pk.vh * dt;
      pk.x += pk.vx * dt;
      pk.z += pk.vz * dt;
      if (pk.h <= 0) {
        pk.h = 0;
        if (pk.vh > 90) { pk.vh = -pk.vh * 0.42; pk.vx *= 0.6; pk.vz *= 0.6; }
        else { pk.vh = 0; pk.vx = 0; pk.vz = 0; }
      }
      pk.x = Math.max(24, Math.min(r.width - 24, pk.x));
      pk.z = Math.max(FLOOR_TOP + 6, Math.min(FLOOR_BOT - 4, pk.z));
    }

    if (pk.age > 0.28 && Math.abs(h.x - pk.x) <= 26 && Math.abs(h.z - pk.z) <= 22) {
      if (pk.kind === "coin") {
        game.gold += pk.value;
        game.score += pk.value;
        sfx.coin();
        addPopup(pk.x, pk.z - 22, `+${pk.value}G`, "#ffd347", 0.9);
      } else if (pk.kind === "hp") {
        if (h.hp < h.maxHp * 0.85) {
          const heal = Math.round(h.maxHp * 0.32);
          h.hp = Math.min(h.maxHp, h.hp + heal);
          addPopup(pk.x, pk.z - 24, `+${heal} HP`, "#ff5e6c", 1.0);
        } else {
          h.hpPots += 1;
          addPopup(pk.x, pk.z - 24, "+1 红药", "#ff5e6c", 0.95);
        }
        sfx.potion();
      } else if (pk.kind === "mp") {
        if (h.mp < h.maxMp * 0.75) {
          const rec = Math.round(h.maxMp * 0.40);
          h.mp = Math.min(h.maxMp, h.mp + rec);
          addPopup(pk.x, pk.z - 24, `+${rec} MP`, "#58b8ff", 1.0);
        } else {
          h.mpPots += 1;
          addPopup(pk.x, pk.z - 24, "+1 蓝药", "#58b8ff", 0.95);
        }
        sfx.potion();
      } else if (pk.kind === "epic") {
        game.epicCollected = true;
        game.score += 10000;
        sfx.epicBeam();
        addPopup(pk.x, pk.z - 40, "获得 [史诗] 赤炎魔剑!", "#ffd347", 1.3);
        game.mode = "victory";
      }
      game.pickups.splice(i, 1);
    }
  }

  for (let i = game.slashes.length - 1; i >= 0; i--) {
    game.slashes[i].life -= dt;
    if (game.slashes[i].life <= 0) game.slashes.splice(i, 1);
  }
  for (let i = game.shocks.length - 1; i >= 0; i--) {
    game.shocks[i].age += dt;
    if (game.shocks[i].age >= game.shocks[i].dur) game.shocks.splice(i, 1);
  }

  // Smooth camera tracking
  const targetCam = Math.max(0, Math.min(r.width - W, h.x - W * 0.42));
  game.camX += (targetCam - game.camX) * Math.min(1, dt * 8.5);
}

export function tick(dt) {
  game.time += dt;
  // Ambient motes
  if (game.motes.length < 24) {
    game.motes.push({
      x: Math.random() * W, y: 20 + Math.random() * 200,
      vx: -6 - Math.random() * 10, vy: -4 - Math.random() * 6,
      a: 0.25 + Math.random() * 0.45,
    });
  }
  for (const m of game.motes) {
    m.x += m.vx * dt; m.y += m.vy * dt;
    if (m.x < 0) m.x = W;
    if (m.y < 10) m.y = 220;
  }

  if (game.mode !== "play") return;

  if (game.slowMoTimer > 0) {
    game.slowMoTimer -= dt;
    if (game.slowMoTimer <= 0) game.timeScale = 1;
  }
  const sdt = dt * game.timeScale;
  game.runTime += dt;
  game.screenFlash = Math.max(0, game.screenFlash - 2.2 * dt);
  game.hurtVig = Math.max(0, game.hurtVig - 2.4 * dt);

  if (game.hitStop > 0) {
    game.hitStop -= dt;
    updateFx(dt);
    return;
  }

  // Buffers must not age during hit-stop, or presses made on impact expire before
  // the hero is able to act on them.
  tickBuffers(dt);
  updateHero(sdt);
  updateEnemies(sdt);
  updateAllies(sdt);
  updateProjectiles(sdt);
  updateWorldEffects(sdt);
  updateFx(sdt);
}
