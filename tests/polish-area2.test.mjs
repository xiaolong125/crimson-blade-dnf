import assert from "node:assert/strict";
import { test } from "node:test";
import { buffer, down, env, fresh, game, render, roomIndex, step, tap, up, world } from "./harness.mjs";
import { ROOMS } from "../public/js/data/rooms.js";
import { SPRITES } from "../public/js/data/sprites.js";
import { MAX_PARTICLES, burstParticles } from "../public/js/fx.js";
import { sanitizeProgress } from "../public/js/progress.js";
import { heroFrame } from "../public/js/render.js";
import { importSave, loadSave } from "../public/js/save.js";

test("输入缓冲：普攻保持 0.14s，技能/觉醒放宽至 0.26~0.30s", () => {
  fresh();
  tap("KeyJ");
  assert.equal(buffer.attack, 0.14);
  tap("KeyU");
  assert.ok(buffer.weapon >= 0.26, `weapon buffer ${buffer.weapon}`);
  tap("KeyO");
  assert.ok(buffer.awaken >= 0.28, `awaken buffer ${buffer.awaken}`);
});

test("粒子数量上限：大量爆发时严格不超过 MAX_PARTICLES 且渲染正常", () => {
  fresh();
  game.particles = [];
  for (let i = 0; i < 40; i++) burstParticles(200, 200, 20, 30, "#ffd347", 120);
  assert.ok(game.particles.length <= MAX_PARTICLES, `particles ${game.particles.length}`);
  const b = env.randCount;
  render();
  assert.equal(env.randCount, b);
});

test("存档向前迁移链：v1 老存档可平滑升级至当前版本并保留全部进度", () => {
  fresh();
  const v1 = JSON.stringify({
    version: 1,
    current: "swordsman",
    chars: {
      swordsman: { souls: 888, levels: { vit: 2, end: 1, str: 3, foc: 0 }, forged: { rusty_greatsword: 2 } },
    },
  });
  importSave(v1);
  assert.equal(game.progress.souls, 888);
  assert.equal(game.progress.levels.str, 3);
  assert.equal(game.progress.forged.rusty_greatsword, 2);
  game.progress = null;
  loadSave();
  assert.equal(game.progress.souls, 888);
});

test("多怪软分离与攻击令牌上限：同点 5 怪会自动分散且同时出招不超过 2 只", () => {
  const h = fresh({ dx: 26 });
  game.enemies = Array.from({ length: 5 }, () => {
    const e = world.spawnEnemy({ type: "goblin", x: h.x + 28, z: h.z });
    e.aiCd = 0;
    return e;
  });
  let maxAttackers = 0;
  step(45, () => {
    const attacking = game.enemies.filter((e) => e.hp > 0 && (e.state === "windup" || e.state === "attack")).length;
    if (attacking > maxAttackers) maxAttackers = attacking;
  });
  const xs = game.enemies.map((e) => e.x);
  const spread = Math.max(...xs) - Math.min(...xs);
  assert.ok(spread > 8, `stacked enemies should separate, spread=${spread}`);
  assert.ok(maxAttackers <= 2, `simultaneous mob attackers ${maxAttackers} > 2`);
});

test("营地训练木桩可反复练招、不死亡，且 ?hitbox=1 调试绘制不消耗随机数", () => {
  fresh();
  world.loadRoom(roomIndex("camp"));
  const dum = game.props.find((p) => p.kind === "dummy");
  assert.ok(dum && dum.alive, "营地应存在训练木桩");
  game.hero.x = dum.x - 32;
  game.hero.z = dum.z;
  game.hero.facing = 1;
  game.hero.mp = 40;
  game.debugHitbox = true;
  tap("KeyJ");
  step(12, () => {
    const b = env.randCount;
    render();
    assert.equal(env.randCount, b);
  });
  game.debugHitbox = false;
  assert.equal(dum.alive, true, "训练木桩不应被击毁");
  assert.ok(game.combo >= 1, "打木桩应累计连击");
  assert.ok(game.hero.mp > 40, "打木桩应触发普攻回蓝");
});

test("动作补帧：怪物走路/受击帧齐全，剑士与拳皇普攻经历 起手→判定→收招 三阶段", () => {
  for (const grp of ["goblin", "skeleton", "wraith", "frost_knight"]) {
    assert.ok(SPRITES[grp].walk && SPRITES[grp].hurt, `${grp} 缺少 walk/hurt 帧`);
  }
  const h = fresh({ classId: "swordsman", dx: 200 });
  const frames = new Set();
  tap("KeyJ");
  step(18, () => { frames.add(heroFrame(h)); render(); });
  assert.ok(frames.has("prep1") && frames.has("atk1") && frames.has("rec1"), `swordsman atk1 frames: ${[...frames]}`);

  const h2 = fresh({ classId: "striker", dx: 200 });
  const sFrames = new Set();
  tap("KeyJ");
  step(14, () => { sFrames.add(heroFrame(h2)); render(); });
  assert.ok(sFrames.has("prep1") && sFrames.has("atk1") && sFrames.has("rec1"), `striker atk1 frames: ${[...sFrames]}`);
});

test("第二区域通关第一区域后才开放：之前左传送门走不进去，旧存档按通关记录补开", () => {
  const intoPortal = () => { world.loadRoom(roomIndex("camp")); game.hero.x = 28; down("KeyA"); step(20, render); up("KeyA"); return ROOMS[game.roomIdx].key; };
  fresh();
  assert.equal(intoPortal(), "camp");

  world.loadRoom(roomIndex("throne"));
  game.enemies = [];
  game.pickups = [{ kind: "epic", x: game.hero.x, z: game.hero.z, h: 0, vx: 0, vz: 0, vh: 0, age: 1 }];
  step(2, render);
  assert.equal(game.mode, "victory");
  world.startRun();
  assert.equal(ROOMS[game.roomIdx].key, "camp");
  assert.equal(intoPortal(), "frost_camp");

  const open = (raw) => sanitizeProgress("swordsman", raw).visited.includes("frost_camp");
  assert.equal(open({ souls: 500 }), false);
  assert.equal(open({ clears: 1 }), true);
  // Died in area 2 while its door was still open to everyone: the souls lying there must stay reachable
  assert.equal(open({ dropped: { room: "frost_hall", x: 200, z: 210, amount: 300 } }), true);
});

test("第二区域「寒霜古墓」：左传进出、霜魂射手冰箭、冰铠猎手冲锋与永冻霜骸领主 Boss 均正常运行", () => {
  // Camp left portal enters frost_camp once area 1 has been cleared
  fresh();
  game.progress.visited.push("frost_camp");
  world.loadRoom(roomIndex("camp"));
  game.hero.x = 28;
  down("KeyA");
  step(3);
  up("KeyA");
  assert.equal(ROOMS[game.roomIdx].key, "frost_camp");

  // Frost Crypt Hall & Vault wave variants + new enemies render cleanly
  world.loadRoom(roomIndex("frost_hall"));
  assert.ok(game.enemies.some((e) => e.type === "wraith" || e.type === "frost_knight"));
  step(40, () => {
    const b = env.randCount;
    render();
    assert.equal(env.randCount, b);
  });

  // Frost Wraith Archer fires enemyIceArrow
  fresh({ dx: 300 });
  const w = world.spawnEnemy({ type: "wraith", x: game.hero.x + 150, z: game.hero.z });
  w.aiCd = 0; w.facing = -1;
  game.enemies = [w];
  let sawIceArrow = false;
  step(55, () => {
    if (game.enemyProjectiles.some((p) => p.kind === "enemyIceArrow")) sawIceArrow = true;
    render();
  });
  assert.ok(sawIceArrow, "霜魂射手应射出冰晶箭");

  // Frost Knight performs lance_dash
  fresh({ dx: 300 });
  const fk = world.spawnEnemy({ type: "frost_knight", x: game.hero.x + 145, z: game.hero.z });
  fk.aiCd = 0; fk.facing = -1;
  game.enemies = [fk];
  let sawLance = false;
  step(55, () => {
    if (fk.state === "lance_dash") sawLance = true;
    render();
  });
  assert.ok(sawLance, "冰铠猎手应发动冰枪突刺冲锋");

  // Frost Overlord Boss (Area 2 Boss) casts Frost Wave & Ice Pillar Rain
  world.loadRoom(roomIndex("frost_throne"));
  const boss = game.enemies.find((e) => e.type === "frost_boss");
  assert.ok(boss && boss.maxStagger > 0);
  game.hero.x = 120; game.hero.z = boss.z;
  boss.x = 340; boss.facing = -1; boss.aiCd = 0; boss.attackPattern = 1;
  let sawWave = false, sawRain = false;
  step(190, () => {
    game.hero.hp = game.hero.maxHp;
    if (boss.state === "frost_wave_windup") sawWave = true;
    if (boss.state === "frost_cast") sawRain = true;
    if (boss.state === "idle" && boss.aiCd > 0) { boss.aiCd = 0; boss.x = 340; }
    const b = env.randCount;
    render();
    assert.equal(env.randCount, b);
  });
  assert.ok(sawWave, "永冻霜骸领主应施放寒霜剑气");
  assert.ok(sawRain, "永冻霜骸领主应施放永冻冰阵");
});

test("霜骸领主放完远处的招式比砸地歇得更久，远程职业才有输出的空当", () => {
  // Seconds from the end of a move until the boss may start the next one
  const restAfter = (dist, attackPattern, enraged) => {
    fresh();
    world.loadRoom(roomIndex("frost_throne"));
    const boss = game.enemies[0];
    Object.assign(boss, { x: 420, z: 210, facing: -1, aiCd: 0, attackPattern, enraged });
    Object.assign(game.hero, { x: boss.x - dist, z: 210 });
    let moved = false, rest = 0;
    step(180, () => {
      Object.assign(game.hero, { x: boss.x - dist, hp: game.hero.maxHp });
      if (boss.state !== "idle" && boss.state !== "chase") moved = true;
      else if (moved && !rest) rest = boss.aiCd;
    });
    return rest;
  };
  for (const enraged of [false, true]) {
    const smash = restAfter(60, 0, enraged);
    assert.ok(smash > 0.5, `smash ${smash}`);
    for (const [pattern, name] of ["冲锋", "剑气", "冰阵"].entries()) {
      const far = restAfter(200, pattern, enraged);
      assert.ok(far >= smash * 1.4, `${name} 之后只歇 ${far}，砸地 ${smash}`);
    }
  }
});
