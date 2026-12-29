import assert from "node:assert/strict";
import { test } from "node:test";
import { ROOMS } from "../public/js/data/rooms.js";
import { equip } from "../public/js/equipment.js";
import { MAX_FORGE, buyForge, buyLevel, forgeCost, levelCost, newProgress, sanitizeProgress } from "../public/js/progress.js";
import { exportSave, hasProgress, importSave, loadSave, writeSave } from "../public/js/save.js";
import { down, dummy, env, fresh, game, render, roomIndex, step, tap, world } from "./harness.mjs"; // sets up the DOM stand-in that combat.js needs
import { applyHeroHitbox, damageHero, strikeEnemy } from "../public/js/combat.js";

const KEY = "crimson-blade-save";
const stored = () => JSON.parse(env.store[KEY]).chars.swordsman;
const die = () => { game.hero.invuln = 0; if (game.hero.state === "dodge") game.hero.state = "idle"; damageHero(99999, 0); };
const wake = () => { env.now += 1000; game.time += 1; down("Enter"); };
const go = (key) => { world.loadRoom(roomIndex(key)); game.enemies = []; };

test("翻滚：耗体力、有位移，无敌帧内不受伤，结束后会受伤", () => {
  const h = fresh({ dx: 600 }); const x = h.x;
  down("KeyD"); tap("KeyL"); step(1);
  assert.equal(h.state, "dodge"); assert.ok(h.stamina <= 75);
  step(9); damageHero(50, 0); assert.equal(h.hp, h.maxHp);           // ~0.17s: inside i-frames
  step(8); damageHero(50, 0); assert.equal(h.hp, h.maxHp - 50);      // ~0.30s: recovery is vulnerable
  assert.ok(h.x - x > 50);
});

test("不按方向是后撤步，不转身", () => {
  const h = fresh({ dx: 300 }); h.x = 200; tap("KeyL"); step(23);
  assert.ok(h.x < 160); assert.equal(h.facing, 1);
});

test("完美闪避：慢动作、返还体力、下一击必暴击，只奖励一次", () => {
  const h = fresh(); down("KeyD"); tap("KeyL"); step(4);
  const before = h.stamina; damageHero(50, 0); damageHero(50, 0);
  assert.equal(h.hp, h.maxHp); assert.equal(h.stamina, before + 20); assert.ok(game.timeScale < 1);
  step(90, () => {}); assert.equal(game.timeScale, 1);
  let crits = 0;
  for (let i = 0; i < 40; i++) {
    const hero = fresh(); for (let r = 0; r < i; r++) Math.random();
    hero.critNext = 2; tap("KeyJ"); step(6);
    crits += game.popups.some((p) => p.text.startsWith("CRIT")) ? 1 : 0;
    assert.equal(hero.critNext, 0);
  }
  assert.equal(crits, 40);
});

test("普攻随时可闪避取消，技能不行；空中不能闪", () => {
  let h = fresh(); tap("KeyJ"); step(2); tap("KeyL"); step(1); assert.equal(h.state, "dodge");
  h = fresh(); tap("KeyU"); step(4); tap("KeyL"); step(2); assert.equal(h.state, "slam");
  h = fresh(); tap("Space"); step(5); tap("KeyL"); step(2); assert.equal(h.state, "jump");
});

test("体力：用完不能再闪，会恢复；战斗中冲刺耗体力，安全时不耗", () => {
  const h = fresh({ dx: 600 });
  let rolls = 0; for (let i = 0; i < 8; i++) { tap("KeyL"); step(1); if (h.state === "dodge") rolls++; step(26); }
  assert.ok(rolls >= 4 && rolls <= 6, `连续闪避 ${rolls} 次`);
  step(240); assert.equal(h.stamina, h.maxStamina);
  down("ShiftLeft"); down("KeyD"); step(60); assert.ok(h.stamina < 87 && h.stamina > 83);
  h.stamina = 0.1; step(3); assert.ok(h.winded); step(2); assert.equal(h.vx, 112); // drops to walking speed
  game.roomCleared = true; h.stamina = 50; h.winded = false; h.x = 100; step(60); assert.ok(h.stamina > 50);
});

test("敌人真实攻击也能靠翻滚躲开", () => {
  const h = fresh(); const e = dummy(34); e.aiCd = 0; let hurt = false;
  for (let i = 0; i < 60; i++) { if (e.state === "windup" && e.stateTime > 0.30) tap("KeyL"); step(1); hurt ||= h.hp < h.maxHp; }
  assert.equal(hurt, false);
});

test("击杀得魂，精英更多，贪魂之戒 +20%", () => {
  const kill = (type, elite, ring) => {
    const h = fresh(); if (ring) equip(h, "ring", ring);
    const e = world.spawnEnemy({ type, elite, x: h.x + 40, z: h.z }); e.hp = 1; e.aiCd = 99; e.speed = 0; game.enemies = [e];
    tap("KeyJ"); step(12); return game.progress.souls;
  };
  assert.equal(kill("goblin"), 40); assert.equal(kill("skeleton"), 90); assert.equal(kill("skeleton", true), 300);
  assert.equal(kill("goblin", false, "greed_ring"), 48);
});

test("死亡→掉魂→复活→捡回，全程立即存档", () => {
  const h = fresh(); game.progress.souls = 500; go("sanctum"); h.x = 300; h.z = 220; die();
  assert.equal(game.mode, "gameover"); assert.equal(game.progress.souls, 0); assert.equal(game.hero.flash, 0); render();
  assert.deepEqual(stored().dropped, { room: "sanctum", x: 300, z: 220, amount: 500 }); // reload cannot undo it
  down("Enter"); assert.equal(game.mode, "gameover"); // too early: mashing must not skip the screen
  wake(); assert.equal(game.mode, "play"); assert.equal(game.roomIdx, roomIndex("camp")); assert.equal(game.hero.hp, game.hero.maxHp);
  go("corridor"); assert.equal(game.pickups.length, 0);
  go("sanctum"); render(); game.hero.x = 300; game.hero.z = 220; step(30);
  assert.equal(game.progress.souls, 500); assert.equal(stored().dropped, null); assert.equal(stored().souls, 500);
});

test("没捡回又死：旧魂消失，只留下新掉的；身上没魂也一样", () => {
  fresh(); game.progress.souls = 500; die(); wake();
  go("corridor"); game.progress.souls = 80; game.hero.x = 200; die();
  assert.equal(game.progress.dropped.amount, 80); assert.equal(game.lastDeath.lost, 500);
  wake(); go("corridor"); game.pickups = []; die(); assert.equal(game.progress.dropped, null);
});

test("死在 Boss 房，魂掉在门外的祭坛", () => {
  const h = fresh(); game.progress.souls = 900; go("throne"); h.x = 400; die();
  assert.equal(game.progress.dropped.room, "altar");
  wake(); go("altar"); game.hero.x = game.pickups[0].x; game.hero.z = game.pickups[0].z; step(30);
  assert.equal(game.progress.souls, 900); assert.equal(game.roomIdx, roomIndex("altar")); // reachable without entering the boss room
});

test("篝火：恢复、设为复活点、打开菜单；按住 F 不会立刻关掉", () => {
  const h = fresh(); go("altar"); h.x = 230; h.z = 210; h.hp = 10; h.hpPots = 0; step(2);
  down("KeyF"); step(1); assert.equal(game.mode, "menu"); env.fire("keydown", { code: "KeyF", repeat: true }); assert.equal(game.mode, "menu");
  assert.deepEqual([h.hp, h.hpPots, game.progress.bonfire], [h.maxHp, 2, "altar"]);
  down("KeyB"); die(); wake(); assert.equal(game.roomIdx, roomIndex("altar"));
  go("corridor"); game.hero.x = 230; tap("KeyF"); step(1); assert.equal(game.mode, "play"); // no bonfire here
});

test("升级：花费公式、属性生效、魂不够不能升", () => {
  const p = newProgress("swordsman"); p.souls = 3190; let n = 0;
  while (buyLevel(p, "vit")) n++;
  assert.equal(n, 7); // one full clear is worth about seven levels
  const h = fresh(); go("camp"); h.x = 230; game.progress.souls = 5000; tap("KeyF"); step(1);
  for (const key of ["Enter", "ArrowDown", "Enter", "ArrowDown", "Enter", "ArrowDown", "Enter"]) down(key);
  assert.deepEqual([h.maxHp, h.maxStamina, h.atk, h.maxMp], [272, 104, 27, 125]);
  assert.equal(game.progress.souls, 5000 - 300 - 339 - 383 - 433); assert.deepEqual(stored().levels, { vit: 1, end: 1, str: 1, foc: 1 });
  env.fire("keydown", { code: "Enter", repeat: true }); assert.equal(game.progress.levels.foc, 1);
  game.progress.souls = levelCost(game.progress) - 1; down("Enter"); assert.equal(game.progress.levels.foc, 1);
});

test("经济：两个区域轮流刷，升级和强化不比只有第一区域时快", () => {
  // Souls of an average clear with crates and chest, and what the prices were (300 x 1.12, forge 5275) when area 1 was all there was
  const AREA1 = 3376, AREA2 = 4672, bought = (souls) => { const p = newProgress("swordsman"); p.souls = souls; let n = 0; while (buyLevel(p, n % 2 ? "vit" : "str")) n++; return n; };
  const before = (souls) => { let n = 0; for (let c = 300; souls >= Math.round(c); c *= 1.12) { souls -= Math.round(c); n++; } return n; };
  for (const pairs of [1, 2, 5]) {
    const now = bought(pairs * (AREA1 + AREA2)), then = before(pairs * 2 * AREA1);
    assert.ok(Math.abs(now - then) <= 1, `${pairs * 2} 次通关：现在 ${now} 级，以前 ${then} 级`);
  }
  const p = newProgress("swordsman"); let total = 0;
  for (let i = 0; i < MAX_FORGE; i++) { total += forgeCost(p, "rusty_greatsword"); p.forged.rusty_greatsword = i + 1; }
  assert.ok(total / ((AREA1 + AREA2) / 2) >= 5275 / AREA1, `强化满级 ${total}`);
});

test("强化武器：花费递增、每级 +2 攻击、有上限、每把单独算，只能强化本职业的武器", () => {
  const p = newProgress("swordsman"); p.souls = 1e6; const costs = [];
  while (p.forged.gale_rapier !== MAX_FORGE) { costs.push(forgeCost(p, "gale_rapier")); assert.ok(buyForge("swordsman", p, "gale_rapier")); }
  assert.equal(p.souls, 1e6 - costs.reduce((a, b) => a + b)); assert.ok(costs.every((c, i) => !i || c > costs[i - 1]));
  assert.equal(buyForge("swordsman", p, "gale_rapier"), false); assert.equal(forgeCost(p, "rusty_greatsword"), costs[0]);
  p.souls = costs[0] - 1; assert.equal(buyForge("swordsman", p, "rusty_greatsword"), false); p.souls = 1e6;
  for (const bad of ["twin_revolvers", "whirl_axe", "constructor", null]) assert.equal(buyForge("swordsman", p, bad), false);
});

test("篝火强化页：立即生效并存档，换武器不带走，被抢走的不能强化", () => {
  const h = fresh(); go("camp"); h.x = 230; game.progress.souls = 5000; tap("KeyF"); step(1); down("ArrowRight"); down("Enter");
  assert.equal(h.atk, 28); assert.deepEqual(stored().forged, { rusty_greatsword: 1 }); assert.equal(game.progress.souls, 5000 - forgeCost(newProgress("swordsman"), "rusty_greatsword"));
  equip(h, "weapon", "gale_rapier"); assert.equal(h.atk, 24); equip(h, "weapon", "rusty_greatsword"); assert.equal(h.atk, 28);
  game.progress.dm.foes.push({ name: "贼", type: "goblin", power: null, room: "corridor", grow: 0, item: "gale_rapier", hunt: false });
  down("ArrowDown"); down("Enter"); assert.equal(game.progress.forged.gale_rapier, undefined); down("KeyB");
  game.progress = null; loadSave(); world.startRun(); assert.equal(game.hero.atk, 28); assert.ok(hasProgress());
});

test("存档里的强化等级逐项校验，旧存档没有也能读", () => {
  assert.deepEqual(sanitizeProgress("swordsman", { souls: 5 }).forged, {});
  assert.deepEqual(sanitizeProgress("swordsman", { forged: { gale_rapier: 99, twin_revolvers: 3, constructor: 2, crimson_sword: "x", whirl_axe: 1 } }).forged, { gale_rapier: MAX_FORGE });
});

test("打怪和木箱不掉药，只有宝箱掉；箱子里的魂会到账", () => {
  for (let i = 0; i < 60; i++) {
    const h = fresh(); for (let r = 0; r < i; r++) Math.random();
    const e = world.spawnEnemy({ type: "skeleton", elite: true, x: h.x + 40, z: h.z }); e.hp = 1; game.enemies = [e]; strikeEnemy(e, { mult: 1 }, 1);
    assert.deepEqual(game.pickups.filter((p) => p.kind !== "loot"), []);
  }
  const smash = (kind) => { const h = fresh(); game.enemies = []; game.waveIdx = 0; game.props = [{ id: 1, kind, x: h.x + 30, z: h.z, hp: 1, flash: 0, shakeT: 0, alive: true }]; h.hitIds.clear(); applyHeroHitbox({ reach: 60 }); return game.pickups.map((p) => p.kind); };
  for (const kind of ["barrel", "crate"]) assert.deepEqual([...new Set(smash(kind))], ["soul"], kind);
  assert.deepEqual([...new Set(smash("chest"))].sort(), ["hp", "loot", "mp", "soul"]); render();
  const worth = game.pickups.reduce((a, p) => a + p.value, 0); assert.ok(worth >= 150);
  for (const p of game.pickups) Object.assign(p, { x: game.hero.x, z: game.hero.z, vx: 0, vz: 0 }); step(90);
  assert.equal(game.progress.souls, worth);
});

test("蓝不会自己回，普攻打中才回", () => {
  const h = fresh({ dx: 300 }); h.mp = 20; step(300); assert.equal(h.mp, 20);
  dummy(40); tap("KeyJ"); step(10); assert.ok(h.mp > 20);
});

test("专注只加成技能伤害", () => {
  const avg = (foc, key) => { let s = 0; for (let i = 0; i < 120; i++) { const h = fresh(); h.levels.foc = foc; equip(h, "ring", null); const e = dummy(45); for (let r = 0; r < i; r++) Math.random(); tap(key); step(45); s += 9999 - e.hp; } return s / 120; };
  assert.ok(Math.abs(avg(20, "KeyU") / avg(0, "KeyU") - 1.8) < 0.08);
  assert.ok(Math.abs(avg(20, "KeyJ") / avg(0, "KeyJ") - 1) < 0.04);
});

test("传送只能去休息过的篝火", () => {
  fresh(); world.travelTo("altar"); assert.equal(game.roomIdx, roomIndex("corridor"));
  game.progress.visited.push("altar"); world.travelTo("altar");
  assert.equal(game.roomIdx, roomIndex("altar")); assert.equal(stored().bonfire, "altar");
});

test("刷新页面后进度还在", () => {
  const h = fresh(); game.progress.souls = 777; game.progress.levels.str = 3; equip(h, "weapon", "crimson_sword"); writeSave();
  game.progress = null; loadSave(); world.startRun();
  assert.deepEqual([game.progress.souls, game.hero.atk, game.hero.loadout.weapon], [777, 26 + 5 + 3, "crimson_sword"]); assert.ok(hasProgress());
});

test("损坏或未来版本的存档：不崩溃，原文另存备份", () => {
  for (const bad of ["{oops", '{"version":99,"chars":{"swordsman":{"souls":5}}}', "null", '{"version":1,"chars":{}}']) {
    fresh(); for (const k in env.store) delete env.store[k];
    const warn = console.warn; console.warn = () => {};
    env.store[KEY] = bad; loadSave(); console.warn = warn;
    assert.equal(game.progress.souls, 0); assert.ok(game.saveNotice);
    const backup = Object.keys(env.store).find((k) => k.startsWith(`${KEY}-backup`)); assert.equal(env.store[backup], bad);
    delete env.store[backup];
  }
});

test("存档内容逐项校验，离谱数据不会带进游戏", () => {
  const p = sanitizeProgress("swordsman", {
    souls: -5, levels: { vit: 1e9, end: "x", str: NaN, foc: 2.9 }, flasks: { hp: 99 }, bonfire: "throne", visited: ["throne", "altar", 7],
    loadout: { weapon: "constructor", relic: "bone_horn", armor: "nope", ring: null }, dropped: { room: "camp", x: 1e9, z: -4, amount: 50 },
  });
  assert.deepEqual([p.souls, p.levels, p.flasks, p.bonfire, p.visited], [0, { vit: 40, end: 0, str: 0, foc: 2 }, { hp: 4, mp: 0 }, "camp", ["camp", "altar"]]);
  assert.deepEqual(p.loadout, { weapon: "rusty_greatsword", relic: "bone_horn", armor: null, ring: null });
  assert.ok(p.dropped.x <= 480 && p.dropped.z >= 172);
  assert.deepEqual(sanitizeProgress("swordsman", null), newProgress("swordsman"));
});

test("导出再导入一致；导入坏文件不影响当前进度", () => {
  fresh(); game.progress.souls = 1234; const text = exportSave();
  game.progress.souls = 1; assert.throws(() => importSave("{}")); assert.throws(() => importSave("垃圾")); assert.equal(game.progress.souls, 1);
  importSave(text); assert.equal(game.progress.souls, 1234);
});

test("浏览器存不进去时给出提示，不崩溃", () => {
  fresh(); const real = localStorage.setItem, warn = console.warn; console.warn = () => {};
  localStorage.setItem = () => { throw new Error("quota"); };
  assert.equal(writeSave(), false); assert.ok(game.saveNotice.includes("失败"));
  localStorage.setItem = real; console.warn = warn;
});

test("整局流程：营地 → 各关 → 祭坛 → Boss → 通关回营地", () => {
  fresh(); world.startRun(); const visited = [];
  for (let i = 0; i < 6000 && game.mode === "play"; i++) {
    const h = game.hero; if (visited.at(-1) !== game.roomIdx) visited.push(game.roomIdx);
    game.props = []; // their souls would blur the total
    h.hp = h.maxHp; for (const e of game.enemies) if (e.hp > 1) e.hp = 1;
    const foe = game.enemies.find((e) => e.hp > 0), epic = game.pickups.find((p) => p.kind === "epic");
    if (foe) { h.x = foe.x - 30; h.z = foe.z; h.facing = 1; if (i % 20 === 0) tap("KeyJ"); }
    else if (epic) { h.x = epic.x; h.z = epic.z; }
    else if (game.roomCleared) h.x += 4;
    step(1); if (i % 5 === 0) render();
  }
  assert.deepEqual(visited, ROOMS.flatMap((r, i) => (r.area === 2 ? [] : [i]))); assert.equal(game.mode, "victory"); render();
  assert.equal(game.progress.souls, 3190); assert.equal(stored().clears, 1);
  wake(); assert.equal(game.roomIdx, 0); assert.equal(game.progress.souls, 3190);
});

test("体力有约束：满体力能连闪 4~5 次，见底后要喘约 1.5 秒，不能靠狂按一直闪", () => {
  for (const classId of ["swordsman", "striker", "ranger"]) {
    const h = fresh({ classId, dx: 600 }), far = () => { h.x = 300; };
    let rolls = 0, last = 0, pause = 0;
    for (let i = 0; i < 600; i++) {
      const before = h.state;
      if (before !== "dodge") tap("KeyL");
      step(1, far);
      if (before !== "dodge" && h.state === "dodge") { rolls++; if (rolls > 1) pause = Math.max(pause, (i - last) / 60); last = i; if (pause > 1) break; }
    }
    assert.ok(rolls - 1 >= 4 && rolls - 1 <= 5, `${classId} 连闪 ${rolls - 1}`);
    assert.ok(pause > 1.3 && pause < 1.7, `${classId} 喘息 ${pause}`);
  }
});
