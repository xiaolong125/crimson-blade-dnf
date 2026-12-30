import assert from "node:assert/strict";
import { test } from "node:test";
import { buffer, down, env, fresh, game, render, roomIndex, step, tap, up, world } from "./harness.mjs";
import { CLASSES } from "../public/js/data/classes.js";
import { ROOMS } from "../public/js/data/rooms.js";
import { ACTIONS } from "../public/js/data/skills.js";
import { FOE_LOOKS, SPRITES } from "../public/js/data/sprites.js";
import { MAX_PARTICLES, burstParticles } from "../public/js/fx.js";
import { sanitizeProgress } from "../public/js/progress.js";
import { foeFrame, foeLook, heroFrame, heroPose } from "../public/js/render.js";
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

test("动作补帧：怪物和主角只用自己的贴图，剑士与拳皇普攻经历 起手→判定→收招 三阶段", () => {
  for (const grp of ["wraith", "frost_knight"]) {
    assert.ok(SPRITES[grp].walk && SPRITES[grp].hurt, `${grp} 缺少 walk/hurt 帧`);
  }
  // Exact lists: walk/hurt and prep/rec sheets once showed somebody else entirely. Look at a new sprite in the game before adding it here
  for (const grp of ["goblin", "skeleton"]) assert.deepEqual(Object.keys(SPRITES[grp]).sort(), ["atk", "hurt", "idle", "walk0", "walk1", "walk2", "walk3"], grp);
  for (const [type, looks] of Object.entries(FOE_LOOKS)) for (const grp of looks.filter((l) => l !== type)) {
    assert.deepEqual(Object.keys(SPRITES[grp]).sort(), ["atk", "hurt", "idle", "walk0", "walk1", "walk2", "walk3", "windup"], grp);
  }
  const numbered = (name, n) => Array.from({ length: n }, (_, i) => name + i);
  const own = [...numbered("idle", 6), ...numbered("run", 8), "jump", ...numbered("jump", 6), "hurt", "atk1", "atk2", "windup", "slam", "upper", "dash"].sort();
  for (const classId of ["swordsman", "striker", "ranger", "mage"]) assert.deepEqual(Object.keys(SPRITES[classId]).sort(), own, classId);
  for (const classId of ["swordsman", "striker"]) {
    const h = fresh({ classId, dx: 200 }), { combo } = CLASSES[classId], seen = {};
    down("KeyJ");
    step(90, () => {
      if (combo.includes(h.state)) (seen[h.state] ??= new Set()).add(heroFrame(h));
      render();
    });
    up("KeyJ");
    for (const id of combo) {
      const frames = [...seen[id] ?? []];
      assert.ok(frames.length >= 2 && frames.every((f) => SPRITES[classId][f]), `${classId} ${id}: ${frames}`);
    }
    const first = fresh({ classId, dx: 200 }), frames = new Set();
    tap("KeyJ"); step(14, () => frames.add(heroFrame(first)));
    assert.ok(frames.size >= 3 && frames.has("atk1"), `${classId} 第一段: ${[...frames]}`);
  }
});

test("跑步：四个职业走路和冲刺都循环 8 张贴图，地面职业的冲刺步频相同", () => {
  const all = Array.from({ length: 8 }, (_, i) => `run${i}`);
  for (const classId of ["swordsman", "striker", "ranger", "mage"]) for (const sprinting of [false, true]) {
    const at = (animTimer) => heroFrame({ classId, state: "run", sprinting, animTimer }), seq = [];
    for (let t = 0; t < 1.2; t += 1 / 240) if (at(t) !== seq.at(-1)) seq.push(at(t));
    assert.deepEqual(seq.slice(0, 9), [...all, "run0"], `${classId} ${sprinting}`);
    if (sprinting && classId !== "mage") assert.equal(at(4 / 14 * 1.01), "run0", classId);
  }
});

test("跳跃：起跳、上升、收腿、最高点、下落、落地依次出现；空中出招后按升降接回", () => {
  for (const classId of ["swordsman", "striker", "ranger", "mage"]) {
    const h = fresh({ classId, dx: 300 }), seq = [];
    const note = () => { const f = heroFrame(h); if (f !== seq.at(-1)) seq.push(f); render(); };
    tap("Space"); step(50, note);
    assert.deepEqual(seq.filter((f) => f.startsWith("jump")), ["jump0", "jump1", "jump2", "jump3", "jump4", "jump5"], `${classId}: ${seq}`);
    assert.equal(h.state, "idle"); assert.ok(heroFrame(h).startsWith("idle"), "落定后回到站立");
    tap("Space"); step(3); tap("KeyJ"); step(2); assert.equal(h.state, "air_atk");
    while (h.state === "air_atk") step(1);
    assert.ok(["jump1", "jump2", "jump3", "jump4"].includes(heroFrame(h)), `${classId} ${heroFrame(h)}`);
  }
});

test("按住方向落地直接接跑步，不闪下蹲；松手落地才下蹲", () => {
  for (const classId of ["swordsman", "striker", "ranger", "mage"]) for (const sprint of [false, true]) for (const keep of [true, false]) {
    const h = fresh({ classId, dx: 900 }), seen = []; h.x = 120;
    down("KeyD"); if (sprint) down("ShiftLeft");
    step(3); tap("Space"); step(20);
    if (!keep) { up("KeyD"); up("ShiftLeft"); }
    step(28, () => { if (h.h <= 0) seen.push(heroFrame(h)); });
    up("KeyD"); up("ShiftLeft");
    const label = `${classId} 冲刺${sprint} 按住${keep}: ${seen}`;
    assert.equal(seen.includes("jump5"), !keep, label);
    if (sprint && classId === "mage" && keep) assert.ok(seen.every((f) => f.startsWith("run")), label); // never leaves the broom
  }
});

test("加速状态下冲刺跳，拳皇照样前空翻", () => {
  const h = fresh({ classId: "striker", dx: 900 }), rots = new Set(); h.x = 120; h.buffs.haste = 6;
  down("KeyD"); down("ShiftLeft"); step(3); tap("Space");
  step(28, () => rots.add(heroPose(h).rot)); up("KeyD"); up("ShiftLeft");
  assert.ok(rots.size > 10, `转动 ${rots.size} 个角度`);
});

test("哥布林和骷髅兵追击时迈步，四张走路图都会用到", () => {
  for (const type of ["goblin", "skeleton"]) {
    fresh({ dx: 200 });
    const e = world.spawnEnemy({ type, x: game.hero.x + 220, z: game.hero.z }), seen = new Set();
    game.enemies = [e];
    step(60, () => { if (e.state === "chase") seen.add(foeFrame(e)); render(); });
    assert.deepEqual([...seen].sort(), ["walk0", "walk1", "walk2", "walk3"], type);
    e.state = "hurt"; assert.equal(foeFrame(e), "hurt", type);
  }
});

test("同种怪物轮流换外形：相邻不重样、中途不变脸，仇敌保持原样，数值不受影响", () => {
  for (const [type, looks] of Object.entries(FOE_LOOKS)) {
    fresh({ dx: 200 });
    const pack = looks.map((_, i) => world.spawnEnemy({ type, x: game.hero.x + 200 + i * 30, z: game.hero.z }));
    game.enemies = pack;
    const before = env.randCount, seen = pack.map(foeLook);
    assert.deepEqual([...seen].sort(), [...looks].sort(), type);
    for (const e of pack) for (const state of ["idle", "chase", "windup", "shot_windup", "lance_windup", "lance_dash", "attack", "hurt", "dead"]) {
      e.state = state;
      assert.ok(SPRITES[foeLook(e)][foeFrame(e)], `${foeLook(e)} 缺少 ${state} 的贴图`);
    }
    assert.deepEqual(pack.map(foeLook), seen, `${type} 中途换了外形`);
    assert.equal(env.randCount, before, "选外形不能消耗随机数");
    assert.equal(new Set(pack.map((e) => [e.hp, e.atk, e.speed, e.rangeX, e.rangeZ].join())).size, 1, type);
    assert.equal(foeLook(Object.assign(world.spawnEnemy({ type, x: 0, z: 200 }), { foe: {} })), type);
  }
});

test("空中攻击：四个职业每一段都有动作变化，三段互不相同，画面不消耗随机数", () => {
  for (const classId of ["swordsman", "striker", "ranger", "mage"]) {
    const h = fresh({ classId, dx: 300 }), swings = {};
    tap("Space"); step(3); down("KeyJ");
    step(60, () => {
      if (h.state === "air_atk") {
        const seen = swings[h.airSwings] ??= { frames: [], rots: new Set() }, frame = heroFrame(h);
        assert.ok(SPRITES[classId][frame], `${classId} 缺少 ${frame}`);
        if (seen.frames.at(-1) !== frame) seen.frames.push(frame);
        seen.rots.add(heroPose(h).rot);
      }
      const before = env.randCount; render(); assert.equal(env.randCount, before, classId);
    });
    up("KeyJ");
    const all = Object.values(swings), names = all.map((s) => s.frames.join(">"));
    assert.equal(all.length, 3, `${classId} 段数`);
    assert.equal(new Set(names).size, 3, `${classId} 三段相同：${names}`);
    for (const s of all) assert.ok(s.frames.length > 1 || s.rots.size > 1, `${classId} 整段静止：${s.frames}`);
  }
});

test("每个普攻和技能都会换姿势，贴图齐全；枪侠开枪那一帧必须有枪口坐标", () => {
  const owners = { str: "striker", rng: "ranger", mag: "mage" }, { muzzles } = CLASSES.ranger.look;
  for (const [id, act] of Object.entries(ACTIONS)) {
    const classId = owners[id.split("_")[0]] || "swordsman";
    const at = (stateTime, vh = 0) => heroFrame({ classId, state: id, stateTime, vh });
    const frames = new Set([at(0, -1), at(0, 1)]);
    for (let t = 0; t < act.end; t += 1 / 60) frames.add(at(t));
    assert.ok(frames.size > 1, `${id} 从头到尾只有 ${[...frames]}`);
    for (const f of frames) assert.ok(SPRITES[classId][f], `${classId} ${id} 缺少 ${f}`);
    if (classId !== "ranger") continue;
    for (const e of [{ at: 0, fx: act.start }, ...(act.events || [])]) for (const [fx] of e.fx) {
      // Without a barrel on the sprite the bullet would leave from a made-up point
      if (fx === "projectile") assert.ok(muzzles[at(e.at)], `${id} ${e.at}s ${at(e.at)}`);
      if (fx === "backProjectile" && act.spin) assert.ok(muzzles[at(e.at)], `${id} ${e.at}s ${at(e.at)}`);
    }
  }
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
