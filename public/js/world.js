import { updateAllies } from "./allies.js";
import { sfx } from "./audio.js";
import { bonusMul, onDamageDealt, onEnemyKilled } from "./combat.js";
import { FLOOR_BOT, FLOOR_TOP, W } from "./config.js";
import { CLASSES } from "./data/classes.js";
import { ROOMS } from "./data/rooms.js";
import { bossBonus } from "./dm-events.js";
import { growFoes, onRoomEntered, spawnFoes, summonDm, updateDm } from "./dungeon-master.js";
import { updateEnemies } from "./enemies.js";
import { applyLoadout } from "./equipment.js";
import { addPopup, addShake, burstParticles, registerCombo, spawnImpact, updateFx } from "./fx.js";
import { updateHero } from "./hero.js";
import { updateHints } from "./hints.js";
import { tickBuffers } from "./input.js";
import { classEpicWeapon, collectLoot, findLootItem } from "./loot.js";
import { AREA2_BONFIRE, FIRST_BONFIRE, recordClear } from "./progress.js";
import { updateProjectiles } from "./projectiles.js";
import { currentClassId, switchClass, writeSave } from "./save.js";
import { game } from "./state.js";

export function createHero(classId = currentClassId()) {
  const cls = CLASSES[classId];
  const p = game.progress;
  const h = {
    classId,
    loadout: p.loadout, levels: p.levels, // shared with progress, so changes are what gets saved
    x: 92, z: 210, h: 0,
    vx: 0, vz: 0, vh: 0,
    facing: 1,
    hp: cls.hp, maxHp: cls.hp, lagHp: cls.hp,
    mp: cls.mp, maxMp: cls.mp,
    hpPots: p.flasks.hp, mpPots: p.flasks.mp,
    stamina: cls.stamina, maxStamina: cls.stamina, staminaDelay: 0, winded: false,
    critNext: 0, dodge: null,
    buffs: { lifesteal: 0, stone: 0, haste: 0 },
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
    links: {}, // slot -> seconds left to follow up with the second skill of its chain
  };
  applyLoadout(h); // adds the max values, atk, mods, slots, pillars
  refill(h);
  return h;
}

function refill(h) {
  h.hp = h.lagHp = h.maxHp;
  h.mp = h.maxMp;
  h.stamina = h.maxStamina;
  h.hpPots = game.progress.flasks.hp;
  h.mpPots = game.progress.flasks.mp;
}

let nextEntityId = 1;

export function spawnEnemy(spec) {
  const id = nextEntityId++;
  if (spec.type === "goblin") {
    return {
      id, type: "goblin", name: "哥布林刀兵",
      x: spec.x, z: spec.z, h: 0, vx: 0, vz: 0, vh: 0,
      facing: -1,
      hp: 88, maxHp: 88, atk: 18, speed: 74,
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
      atk: elite ? 36 : 28, speed: elite ? 56 : 48,
      rangeX: 48, rangeZ: 22,
      state: "idle", stateTime: 0, aiCd: 0.5 + Math.random() * 0.6,
      flash: 0, shakeT: 0, superArmor: false,
      bars: elite ? 2 : 1, didHit: false, deadTimer: 0, status: {},
      stagger: 0, maxStagger: elite ? 120 : 0, staggeredT: 0, staggerDelay: 0,
    };
  }
  if (spec.type === "wraith") {
    return {
      id, type: "wraith", name: "霜魂射手",
      x: spec.x, z: spec.z, h: 0, vx: 0, vz: 0, vh: 0,
      facing: -1,
      hp: 118, maxHp: 118, atk: 24, speed: 68,
      rangeX: 215, rangeZ: 24,
      state: "idle", stateTime: 0, aiCd: 0.6 + Math.random() * 0.5,
      flash: 0, shakeT: 0, superArmor: false,
      bars: 1, didHit: false, deadTimer: 0, status: {},
    };
  }
  if (spec.type === "frost_knight") {
    const elite = !!spec.elite;
    return {
      id, type: "frost_knight",
      name: elite ? "【精英】永冻枪卫" : "冰铠猎手",
      elite,
      x: spec.x, z: spec.z, h: 0, vx: 0, vz: 0, vh: 0,
      facing: -1,
      hp: elite ? 310 : 190, maxHp: elite ? 310 : 190,
      atk: elite ? 42 : 32, speed: elite ? 76 : 66,
      rangeX: 62, rangeZ: 22,
      state: "idle", stateTime: 0, aiCd: 0.5 + Math.random() * 0.5,
      flash: 0, shakeT: 0, superArmor: false,
      bars: elite ? 2 : 1, didHit: false, deadTimer: 0, status: {},
      stagger: 0, maxStagger: elite ? 150 : 0, staggeredT: 0, staggerDelay: 0,
    };
  }
  if (spec.type === "frost_boss") {
    return {
      id, type: "frost_boss", name: "永冻霜骸领主 · 弗罗斯特",
      x: spec.x, z: spec.z, h: 0, vx: 0, vz: 0, vh: 0,
      facing: -1,
      hp: 1550, maxHp: 1550, atk: 54, speed: 66,
      rangeX: 82, rangeZ: 28,
      state: "idle", stateTime: 0, aiCd: 0.85,
      flash: 0, shakeT: 0, superArmor: false,
      bars: 6, didHit: false, deadTimer: 0,
      enraged: false, summonedAdds: false,
      attackPattern: 0, rushDir: -1,
      frostTargets: null,
      telegraph: null, status: {},
      stagger: 0, maxStagger: 380, staggeredT: 0, staggerDelay: 0,
    };
  }
  // Boss: Obsidian Minotaur Lord
  return {
    id, type: "boss", name: "暗影牛头巨兽 · 巴尔萨泽",
    x: spec.x, z: spec.z, h: 0, vx: 0, vz: 0, vh: 0,
    facing: -1,
    hp: 1200, maxHp: 1200, atk: 48, speed: 58,
    rangeX: 74, rangeZ: 28,
    state: "idle", stateTime: 0, aiCd: 0.9,
    flash: 0, shakeT: 0, superArmor: false,
    bars: 5, didHit: false, deadTimer: 0,
    enraged: false, summonedAdds: false,
    attackPattern: 0, rushDir: -1,
    leapTarget: null,
    telegraph: null, status: {},
    stagger: 0, maxStagger: 320, staggeredT: 0, staggerDelay: 0,
  };
}

export function loadRoom(idx) {
  game.roomIdx = idx;
  game.waveIdx = 0;
  const r = ROOMS[idx];
  game.activeWaves = r.waveVariants?.length ? r.waveVariants[Math.floor(Math.random() * r.waveVariants.length)] : r.waves;
  game.roomCleared = !!r.safe;
  game.enemies = [];
  game.enemyProjectiles = [];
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
  game.camLead = 0;
  game.hitboxFlashes = [];
  game.roomFade = 1.0;
  game.cutin = null;
  game.bossIntro = null;
  const d = game.progress.dropped;
  if (d?.room === r.key) game.pickups.push({ kind: "souls", x: d.x, z: d.z, h: 0, vx: 0, vz: 0, vh: 0, value: d.amount, age: 0 });
  game.bannerText = r.boss ? "WARNING · 领主降临" : r.name;
  game.bannerSub = r.sub;
  game.bannerTimer = r.boss ? 0 : 2.4;
  if (r.boss) {
    game.bossIntro = {
      name: r.bossName || r.name,
      sub: r.bossTitle || r.sub,
      quote: r.bossQuote || "",
      area: r.area || 1,
      timer: 2.2,
      dur: 2.2,
    };
    sfx.bossIntro();
    sfx.bossRoar();
  }
  onRoomEntered();
  spawnWave(0);
}

export function spawnWave(wIdx) {
  const r = ROOMS[game.roomIdx];
  const waves = game.activeWaves || r.waves;
  game.waveIdx = wIdx;
  const wave = waves[wIdx] || [];
  const abyss = !!game.progress?.abyss;
  for (const s of wave) {
    const e = spawnEnemy(s);
    if (abyss) {
      e.hp = e.maxHp = Math.round(e.maxHp * 1.35);
      e.atk = Math.round(e.atk * 1.20);
      e.abyss = true;
    }
    game.enemies.push(e);
    if (e.type === "boss" || e.type === "frost_boss") {
      const mul = 1 + bossBonus(game.progress.dm);
      e.hp = e.maxHp = Math.round(e.maxHp * mul);
      e.atk = Math.round(e.atk * (1 + (mul - 1) / 2));
    }
    burstParticles(e.x, e.z, 18, 12, (e.type === "boss" || e.type === "frost_boss") ? "#ff4757" : "#a074ff", 70);
  }
  if (wave.length && wIdx === waves.length - 1) spawnFoes();
}

// Puts the hero beside a bonfire with everything restored
function arriveAtBonfire(key) {
  const idx = ROOMS.findIndex((r) => r.key === key);
  loadRoom(idx);
  game.hero.x = ROOMS[idx].bonfire.x - 32;
  game.hero.z = ROOMS[idx].bonfire.z + 6;
  refill(game.hero);
}

// Switch active playable class (persisting each hero's independent progress)
export function selectClass(classId) {
  if (!switchClass(classId)) return false;
  if (game.mode === "title") {
    game.hero = createHero(classId);
    game.hero.x = 76;
    game.hero.z = 212;
  }
  return true;
}

export function openCharacterSelect() {
  game.mode = "title";
  game.hero = createHero(currentClassId());
  game.roomIdx = 0;
  game.camX = 0;
  game.enemies = [];
  game.enemyProjectiles = [];
  game.projectiles = [];
  game.allies = [];
  game.slashes = [];
  game.shocks = [];
  game.impacts = [];
  game.ghosts = [];
  game.pillars = [];
}

// (Re)enters the world at the last bonfire: from the title, after dying, and after a clear
export function startRun() {
  const p = game.progress;
  game.mode = "play";
  Object.assign(game, {
    timeScale: 1, slowMoTimer: 0, hitStop: 0, shake: 0, kickX: 0, dimAlpha: 0, screenFlash: 0, hurtVig: 0,
    combo: 0, comboTimer: 0, lastTarget: null, lastTargetTimer: 0, epicBuffTimer: 0,
    particles: [], popups: [],
  });
  // The clear-screen tally covers a whole attempt, deaths included; only leaving camp starts a new one
  if (p.bonfire === FIRST_BONFIRE) {
    Object.assign(game, { runTime: 0, score: 0, hitsTaken: 0, kills: 0, maxCombo: 0, deaths: 0, epicCollected: false });
  }
  game.hero = createHero();
  arriveAtBonfire(p.bonfire);
}

// Any "press to continue" screen. The short delay keeps button-mashing from skipping it.
export function continueFromOverlay() {
  if (game.mode === "title") { startRun(); summonDm("arrive"); }
  else if ((game.mode === "victory" || game.mode === "gameover") && game.time - game.overlayAt > 0.8) startRun();
}

export function nearBonfire() {
  const fire = ROOMS[game.roomIdx].bonfire, h = game.hero;
  return !!fire && h.h <= 0 && Math.abs(h.x - fire.x) <= 46 && Math.abs(h.z - fire.z) <= 34;
}

export function restAtBonfire() {
  const p = game.progress, room = ROOMS[game.roomIdx];
  p.bonfire = room.key;
  if (!p.visited.includes(room.key)) p.visited.push(room.key);
  refill(game.hero);
  growFoes();
  sfx.potion();
  burstParticles(room.bonfire.x, room.bonfire.z, 20, 24, "#ffb35c", 90, -90);
  writeSave();
}

export function travelTo(key) {
  if (!game.progress.visited.includes(key)) return;
  game.progress.bonfire = key;
  arriveAtBonfire(key);
  sfx.portal();
  writeSave();
}

function updateWorldEffects(dt) {
  const h = game.hero;
  const r = ROOMS[game.roomIdx];

  if (game.dimAlpha > 0) game.dimAlpha = Math.max(0, game.dimAlpha - 1.2 * dt);
  if (game.bannerTimer > 0) game.bannerTimer = Math.max(0, game.bannerTimer - dt);
  if (game.roomFade > 0) game.roomFade = Math.max(0, game.roomFade - 3.4 * dt);
  if (game.bossIntro) {
    game.bossIntro.timer = Math.max(0, game.bossIntro.timer - dt);
    if (game.bossIntro.timer <= 0) game.bossIntro = null;
  }
  if (game.cutin) {
    game.cutin.timer = Math.max(0, game.cutin.timer - dt);
    if (game.cutin.timer <= 0) game.cutin = null;
  }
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
      const pPal = CLASSES[h.classId]?.pillarPal;
      sfx.hit(true);
      addShake(4.5);
      burstParticles(p.x, p.z, 14, 16, pPal ? pPal[2] : "#ff3c5c", 130, 220);
    }
    p.age += dt;
    if (p.age <= 0.25) {
      for (const e of game.enemies) {
        if (e.hp <= 0 || p.hitIds.has(e.id)) continue;
        if (Math.abs(e.x - p.x) <= 36 && Math.abs(e.z - p.z) <= 32) {
          p.hitIds.add(e.id);
          const dmg = Math.round(h.atk * 4.5 * bonusMul(e, false, { skill: true }));
          e.hp = Math.max(0, e.hp - dmg);
          onDamageDealt(dmg);
          e.flash = 0.14; e.shakeT = 0.16;
          game.lastTarget = e; game.lastTargetTimer = 4.5;
          game.score += dmg * 3;
          registerCombo(1);
          if (e.type !== "boss" && e.type !== "frost_boss") { e.state = "hurt"; e.stateTime = 0; e.vh = -215; e.h = Math.max(e.h, 2); }
          const spark = CLASSES[h.classId].look?.spark || "#ff66ff";
          addPopup(e.x, e.z - e.h - 56, `CRIT ${dmg}!`, spark, 1.3);
          burstParticles(e.x, e.z, e.h + 28, 8, spark, 135);
          spawnImpact(e.x, e.z, e.h + 30, h.facing, spark, true);
          game.hitStop = Math.max(game.hitStop, 0.045);
          if (e.hp <= 0) onEnemyKilled(e);
        }
      }
      for (const pr of game.props) {
        if (!pr.alive || pr.kind !== "dummy" || p.hitIds.has(pr.id)) continue;
        if (Math.abs(pr.x - p.x) <= 38 && Math.abs(pr.z - p.z) <= 34) {
          p.hitIds.add(pr.id);
          const dmg = Math.round(h.atk * 4.5);
          pr.flash = 0.12; pr.shakeT = 0.24; pr.wobbleDir = h.facing;
          registerCombo(1);
          addPopup(pr.x, pr.z - 56, `CRIT ${dmg}!`, CLASSES[h.classId].look?.spark || "#ffd347", 1.2);
          burstParticles(pr.x, pr.z, 28, 8, "#ffd347", 120);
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
      if (pk.kind === "soul") { // from crates; "souls" below is what a death left behind
        game.progress.souls += pk.value;
        sfx.coin();
        addPopup(pk.x, pk.z - 22, `+${pk.value} 魂`, "#9fe8ff", 0.85);
      } else if (pk.kind === "hp") {
        if (h.hp < h.maxHp * 0.85) {
          const heal = Math.round(h.maxHp * 0.32);
          h.hp = Math.min(h.maxHp, h.hp + heal);
          addPopup(pk.x, pk.z - 24, `+${heal} HP`, "#ff5e6c", 1.0);
        } else {
          if (h.hpPots < game.progress.flasks.hp) h.hpPots += 1;
          addPopup(pk.x, pk.z - 24, "红瓶补充", "#ff5e6c", 0.95);
        }
        sfx.potion();
      } else if (pk.kind === "mp") {
        if (h.mp < h.maxMp * 0.75) {
          const rec = Math.round(h.maxMp * 0.40);
          h.mp = Math.min(h.maxMp, h.mp + rec);
          addPopup(pk.x, pk.z - 24, `+${rec} MP`, "#58b8ff", 1.0);
        } else {
          if (h.mpPots < game.progress.flasks.mp) h.mpPots += 1;
          addPopup(pk.x, pk.z - 24, "蓝瓶补充", "#58b8ff", 0.95);
        }
        sfx.potion();
      } else if (pk.kind === "souls") {
        game.progress.souls += pk.value;
        game.progress.dropped = null;
        sfx.epicBeam();
        burstParticles(pk.x, pk.z, 16, 30, "#8fe4ff", 100, -120);
        addPopup(pk.x, pk.z - 40, `取回 ${pk.value} 魂`, "#9fe8ff", 1.2);
        writeSave();
      } else if (pk.kind === "loot") {
        const res = collectLoot(game.progress, pk.itemId);
        if (res) {
          sfx.potion();
          burstParticles(pk.x, pk.z, 18, 20, res.rarity.color, 95, -100);
          if (res.isNew) {
            addPopup(pk.x, pk.z - 42, `★ 解锁 [${res.rarity.name}] ${res.item.name}`, res.rarity.color, 1.15);
          } else {
            addPopup(pk.x, pk.z - 42, `${res.item.name} 重复 +${res.bonusSouls} 魂`, "#9fe8ff", 1.05);
          }
          writeSave();
        }
      } else if (pk.kind === "epic") {
        const room = ROOMS[game.roomIdx];
        const area = room?.area || 1;
        const ownedBefore = new Set(game.progress.unlocked || []);
        const epicItem = (pk.itemId ? findLootItem(pk.itemId) : null) || classEpicWeapon(h.classId, ownedBefore, area);
        const epicIsNew = !!(epicItem && !ownedBefore.has(epicItem.id));
        if (epicItem && Array.isArray(game.progress.unlocked) && !game.progress.unlocked.includes(epicItem.id)) {
          game.progress.unlocked.push(epicItem.id);
        }
        const epicName = epicItem ? `[史诗] ${epicItem.item.name}` : (CLASSES[h.classId]?.epicName || "[史诗] 赤炎魔剑");
        // Clearing Area 1 opens Area 2: the camp's left portal and fast travel
        let unlockedArea2 = false;
        if (room?.key === "throne" && !game.progress.visited.includes(AREA2_BONFIRE)) {
          game.progress.visited.push(AREA2_BONFIRE);
          unlockedArea2 = true;
        }
        const rankScore = 50 + Math.min(30, game.maxCombo * 1.4) + Math.max(0, 25 - game.hitsTaken * 4 - game.deaths * 10) + (game.runTime < 120 ? 15 : 5);
        const rank = rankScore >= 95 ? "SSS" : rankScore >= 82 ? "SS" : rankScore >= 68 ? "S" : rankScore >= 50 ? "A" : "B";
        const rec = recordClear(game.progress, area, rank, game.runTime);
        game.lastVictory = {
          area,
          areaName: area === 2 ? "寒霜古墓" : "暗影地牢",
          rank,
          isNewRank: rec.isNewRank,
          isNewTime: rec.isNewTime,
          unlockedArea2,
          unlockedAbyss: rec.unlockedAbyss,
          epicName,
          epicIsNew,
          abyss: !!game.progress.abyss,
        };
        game.epicCollected = true;
        game.score += 10000;
        sfx.epicBeam();
        addPopup(pk.x, pk.z - 40, `获得 ${epicName}!`, "#ffd347", 1.3);
        game.mode = "victory";
        game.overlayAt = game.time;
        game.progress.clears += 1;
        game.progress.bonfire = area === 2 ? AREA2_BONFIRE : FIRST_BONFIRE;
        writeSave();
        summonDm("victory");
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
  for (let i = game.hitboxFlashes.length - 1; i >= 0; i--) {
    game.hitboxFlashes[i].life -= dt;
    if (game.hitboxFlashes[i].life <= 0) game.hitboxFlashes.splice(i, 1);
  }

  // Smooth camera tracking with directional look-ahead and small deadzone
  const wantLead = h.facing * (h.sprinting ? 40 : 24);
  game.camLead += (wantLead - game.camLead) * Math.min(1, dt * 4.5);
  const maxCam = Math.max(0, r.width - W);
  const targetCam = Math.max(0, Math.min(maxCam, h.x + game.camLead - W * 0.48));
  if (Math.abs(targetCam - game.camX) > 4 || targetCam === 0 || targetCam === maxCam) {
    game.camX += (targetCam - game.camX) * Math.min(1, dt * 8.5);
  }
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
  updateHints();
  updateDm();
}
