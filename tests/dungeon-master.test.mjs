import assert from "node:assert/strict";
import { test } from "node:test";
import { env, down, dummy, fresh, game, render, roomIndex, step, tap, up, world } from "./harness.mjs";
import { damageHero, strikeEnemy } from "../public/js/combat.js";
import { CLASSES } from "../public/js/data/classes.js";
import { EQUIP_SLOTS } from "../public/js/data/items.js";
import { ROOMS } from "../public/js/data/rooms.js";
import { BOONS, CURSES, POWERS, WAGERS, describe, powerOf, presetEvent, sanitizeEvent, stealable } from "../public/js/dm-events.js";
import { answerDm, connectDm, dm, summonDm, transport } from "../public/js/dungeon-master.js";
import { equip } from "../public/js/equipment.js";
import { sanitizeProgress } from "../public/js/progress.js";
import { exportSave, loadSave } from "../public/js/save.js";

const { syncTouchUI } = await import("../public/js/input.js");
const el = (id) => env.globals.document.getElementById(`dm-${id}`);
const flush = () => new Promise((r) => setImmediate(r));
const stored = () => { const s = JSON.parse(env.store["crimson-blade-save"]); return s.chars[s.current]; };
const quiet = async (fn) => { const w = console.warn; console.warn = () => {}; try { await fn(); } finally { console.warn = w; } };
const die = (by) => { game.hero.invuln = 0; if (game.hero.state === "dodge") game.hero.state = "idle"; damageHero(99999, 0, 95, 0, by); };
const wake = () => { env.now += 1000; game.time += 1; down("Enter"); };

// A combat room that has just been cleared, with the master answering `raw` (or running `raw` as a function)
async function meet(raw, { kind = "clear", souls = 1000, ...opts } = {}) {
  const h = fresh(opts);
  game.progress.souls = souls;
  dm.enabled = dm.ai = true; dm.asking = null;
  transport.post = typeof raw === "function" ? raw : async () => raw;
  game.enemies = []; game.roomCleared = true;
  await summonDm(kind); await flush();
  step(90);
  return h;
}
const read = () => step(31); // past the anti-mash delay
const off = () => { dm.enabled = false; dm.asking = null; };

test("没有 AI 接口（线上静态版）：用内置事件，不发请求，完整流程照常", async () => {
  let sent = 0; transport.post = async () => { sent++; return { say: "不该出现" }; };
  const real = globalThis.fetch;
  try {
    for (const answer of [async () => new Response("<html>404", { status: 404 }), async () => new Response("<html>首页"), async () => { throw new Error("offline"); }, async () => new Response('{"ready":false}')]) {
      globalThis.fetch = answer; dm.ai = true; await connectDm(); assert.equal(dm.ai, false);
    }
    globalThis.fetch = async () => new Response('{"ready":true}'); await connectDm(); assert.equal(dm.ai, true);
  } finally { globalThis.fetch = real; }
  fresh(); dm.enabled = true; dm.asking = null;
  step(370); await flush(); game.waveIdx = 1; game.enemies = []; step(90); // through a real fight, not by calling it directly
  assert.equal(game.mode, "dm"); assert.equal(el("source").textContent, "预设"); assert.ok(el("say").textContent);
  read(); down("Enter"); assert.equal(game.mode, "play");
  die(); await flush(); wake(); step(90); assert.equal(game.mode, "dm"); assert.equal(el("source").textContent, "预设");
  read(); down("Enter"); assert.equal(sent, 0); off();
});

test("赌局：可拒绝；未读完不会误触；赢了拿奖励", async () => {
  const bet = { say: "敢赌吗", effect: { type: "wager", condition: "no_flask", stake: 50, multiplier: 2 }, accept: "来", decline: "滚" };
  await meet(bet);
  assert.equal(game.mode, "dm"); assert.equal(el("say").textContent, "敢赌吗"); assert.equal(el("source").textContent, "AI");
  assert.match(el("facts").textContent, /赢：得 1000 魂\n输：失去 500 魂/); render();
  down("Enter"); assert.equal(game.mode, "dm");
  read(); down("Escape"); assert.equal(game.mode, "play"); assert.equal(game.progress.dm.wager, null);

  await meet(bet); read(); down("Enter"); assert.deepEqual([stored().dm.wager.id, stored().dm.wager.lose.amount, stored().dm.wager.win.amount], ["no_flask", 500, 1000]); off();
  world.loadRoom(roomIndex("sanctum")); render();
  game.waveIdx = 1; game.enemies = []; step(2);
  assert.equal(game.progress.souls, 2000); assert.equal(game.progress.dm.wager, null);
});

test("赌局：挨打立刻输；封住类的死了才算输，靠死赖不掉账", async () => {
  const bet = (condition) => ({ say: "赌", effect: { type: "wager", condition, stake: 50, multiplier: 2 } });
  await meet(bet("no_hit")); read(); down("Enter"); off();
  world.loadRoom(roomIndex("sanctum")); step(2); game.hero.invuln = 0; damageHero(5, 0); assert.equal(game.progress.souls, 500); assert.equal(game.progress.dm.wager, null);
  for (const id of ["no_skill", "no_flask"]) {
    await meet(bet(id)); read(); down("Enter"); off();
    world.loadRoom(roomIndex("sanctum")); step(2); game.hero.invuln = 0; damageHero(5, 0); assert.ok(game.progress.dm.wager, id);
    die(); assert.equal(game.progress.dropped.amount, 500, id); assert.equal(game.progress.dm.wager, null); assert.equal(game.lastDeath.bet, "赌输了 -500 魂"); render();
  }
});

test("封住就是真的用不了，只在战斗中生效，打赢后恢复，原来的冷却不受影响", async () => {
  for (const classId of Object.keys(CLASSES)) for (const [id, keys] of [["no_skill", ["KeyK", "KeyU", "KeyI", "KeyO"]], ["no_flask", ["Digit1", "Digit2"]]]) {
    fresh({ classId }); game.progress.dm.wager = { id, lose: { type: "souls", amount: 0, item: null }, win: { type: "souls", amount: 200, item: null } };
    world.loadRoom(roomIndex("sanctum")); assert.match(game.bannerSub, /封住.*死了算输/); const foes = game.enemies;
    game.enemies = []; dummy(300); game.hero.hp = 100; game.hero.mp = 80; const pots = game.hero.hpPots;
    for (const key of keys) { tap(key); step(3); assert.equal(game.hero.state, "idle", `${classId} ${key}`); assert.equal(game.hero.hpPots, pots); }
    render(); syncTouchUI(); assert.ok(Object.values(game.hero.cds).every((cd) => cd === 0)); assert.ok(game.progress.dm.wager);
    for (const key of ["KeyJ", "KeyL"]) { tap(key); step(2); assert.notEqual(game.hero.state, "idle", `${key} 不受影响`); step(60); }
    game.waveIdx = 1; game.enemies = []; step(2); assert.equal(game.progress.dm.wager, null); assert.equal(game.bannerText, "赌赢了"); assert.ok(foes);
    tap(keys[0]); step(2); assert.ok(game.hero.state !== "idle" || game.hero.hpPots < pots, `${classId} ${keys[0]} 打赢后应该恢复`);
  }
});

const wager = (o) => ({ say: "赌", effect: { type: "wager", condition: "no_hit", stake: 50, multiplier: 2, ...o } });
const accept = async (o, opts) => { const h = await meet(wager(o), opts); read(); down("Enter"); off(); return h; };
const loseIt = () => { world.loadRoom(roomIndex("sanctum")); step(2); game.hero.invuln = 0; damageHero(1, 0); step(2); };

test("魂太少时赌别的：有装备就赌装备，没有就赌追杀，赌注不会不痛不痒", async () => {
  fresh(); const p = game.progress; p.souls = 50;
  const judge = (o) => sanitizeEvent(wager(o), "clear", "swordsman", p).effect;
  assert.equal(judge({ penalty: "souls" }).penalty, "hunter");
  equip(game.hero, "ring", "sky_ring"); assert.deepEqual([judge({}).penalty, judge({}).item], ["item", "sky_ring"]);
  assert.equal(judge({ penalty: "half_hp" }).penalty, "half_hp");
  for (let i = 0; i < 4; i++) p.dm.foes.push({ name: "甲", type: "goblin", power: null, room: "corridor", grow: 0, item: null, hunt: false });
  assert.equal(judge({}).penalty, "half_hp"); // no room for another enemy
  assert.deepEqual(judge(judge({})), judge({})); // checked twice on its way to the screen
});

test("拳皇赌封技能：死了拳套被抢走，结果用大字显示", async () => {
  fresh({ classId: "striker" }); equip(game.hero, "weapon", "thunder_gloves");
  dm.enabled = dm.ai = true; dm.asking = null; game.enemies = []; game.roomCleared = true; transport.post = async () => wager({ condition: "no_skill", penalty: "item", item: "thunder_gloves", name: "夺拳鬼" });
  await summonDm("clear"); await flush(); step(90); assert.match(el("facts").textContent, /封住技能，死了算输/); read(); down("Enter"); off();
  world.loadRoom(roomIndex("sanctum")); die();
  assert.equal(game.hero.loadout.weapon, "brass_gauntlets"); assert.equal(stored().dm.foes[0].item, "thunder_gloves");
  assert.equal(game.bannerText, "赌输了"); assert.match(game.bannerSub, /雷帝破极拳套被夺走/); render();
  assert.match(game.lastDeath.bet, /雷帝破极拳套被夺走/); render();
});

test("闪避不会被封：没有这种赌局，旧存档里的也作废且不扣东西", async () => {
  const p = sanitizeProgress("swordsman", { souls: 500, dm: { wager: { id: "no_dodge", lose: { type: "souls", amount: 400 }, win: {} } } });
  assert.equal(p.dm.wager, null); assert.equal(p.souls, 500);
  assert.equal(sanitizeEvent({ say: "赌", effect: { type: "wager", condition: "no_dodge", stake: 50, multiplier: 2 } }, "clear", "swordsman", p).effect.type, "none");
});

test("死亡画面写明赌局结果：致命一击输掉“不受伤”也算，没有赌局就不写", async () => {
  await accept({}); world.loadRoom(roomIndex("sanctum")); step(2); die();
  assert.equal(game.lastDeath.bet, "赌输了 -500 魂"); assert.equal(game.progress.dropped.amount, 500);
  fresh(); world.loadRoom(roomIndex("sanctum")); step(2); die(); assert.equal(game.lastDeath.bet, null); render();
});

test("输掉装备：当场被抢走，换回初始件，盗贼带着它", async () => {
  const h = await accept({ penalty: "item", item: "shadow_cloak", name: "债主" }); equip(h, "relic", "shadow_cloak"); loseIt();
  assert.equal(game.hero.loadout.relic, "whirl_axe"); assert.equal(stored().dm.foes[0].item, "shadow_cloak"); assert.equal(stored().dm.foes[0].name, "债主");
});

test("输了被追杀：当场出现，之后每场战斗都来，打死才停", async () => {
  await accept({ penalty: "hunter", name: "收尸人", enemy: "skeleton" }); loseIt();
  const count = () => game.enemies.filter((e) => e.foe?.name === "收尸人").length;
  assert.equal(count(), 1); render(); game.enemies = game.enemies.filter((e) => e.foe); step(1);
  for (const key of ["corridor", "sanctum", "throne"]) { world.loadRoom(roomIndex(key)); for (let i = 0; i < 3 && !count(); i++) { game.enemies = []; step(1); } assert.equal(count(), 1, key); }
  world.loadRoom(roomIndex("altar")); assert.equal(count(), 0);
  world.loadRoom(roomIndex("throne")); const e = game.enemies.find((x) => x.foe); e.hp = 1; strikeEnemy(e, { mult: 1 }, 1); assert.equal(game.progress.dm.foes.length, 0);
});

test("限时赌局输在清完房间时，追杀者等下一场，不在空房间里冒出来", async () => {
  await accept({ condition: "fast", penalty: "hunter", name: "收尸人" });
  world.loadRoom(roomIndex("sanctum")); game.runTime += 99; game.waveIdx = 1; game.enemies = []; step(2);
  assert.equal(game.enemies.length, 0); assert.equal(game.progress.dm.foes.length, 1);
});

test("输了半血开场：换房间、重来都躲不掉，打赢一场才解除", async () => {
  await accept({ penalty: "half_hp" }); loseIt(); assert.equal(stored().dm.wound, true);
  world.startRun(); assert.equal(game.hero.hp, game.hero.maxHp);
  world.loadRoom(roomIndex("corridor")); assert.equal(game.hero.hp, 130); render();
  game.waveIdx = 1; game.enemies = []; step(1); assert.equal(game.progress.dm.wound, false);
  world.startRun(); world.loadRoom(roomIndex("corridor")); assert.equal(game.hero.hp, game.hero.maxHp);
});

test("赢了可以强化装备；连胜越多，它派来的敌人越强，输一次清零", async () => {
  await accept({ prize: "forge" }); world.loadRoom(roomIndex("sanctum")); game.waveIdx = 1; game.enemies = []; step(1);
  assert.equal(game.progress.dm.reforged.rusty_greatsword, 1); assert.equal(game.hero.atk, 29); assert.equal(game.progress.dm.streak, 1);
  game.progress.dm.streak = 9; dm.enabled = dm.ai = true; transport.post = async () => ({ say: "去", effect: { type: "nemesis", name: "恨", room: "corridor" } });
  await summonDm("clear"); await flush(); step(90); read(); down("Enter"); off(); assert.equal(game.progress.dm.foes[0].grow, 3);
  await accept({}); game.progress.dm.streak = 5; loseIt(); assert.equal(game.progress.dm.streak, 0);
});

test("连续拒绝两次后，下一个赌局没得选", async () => {
  await meet(wager({}));
  for (const n of [1, 2]) {
    assert.equal(el("no").hidden, false); read(); down("Escape"); assert.equal(game.progress.dm.refused, n); assert.equal(game.progress.dm.wager, null);
    dm.enabled = dm.ai = true; await summonDm("clear"); await flush(); step(90);
  }
  assert.equal(el("no").hidden, true); assert.match(el("facts").textContent, /没得选/); read(); down("Escape");
  assert.equal(game.progress.dm.wager.id, "no_hit"); assert.equal(game.progress.dm.refused, 0); assert.equal(game.progress.dm.recent.at(-1), "wager:souls"); off();
});

test("开打 6 秒或清完第一波就问，一场只问一次；安全房和 Boss 房不问", async () => {
  let n = 0; fresh(); dm.enabled = dm.ai = true; dm.asking = null; transport.post = async () => { n++; return { say: "看" }; };
  step(350); assert.equal(n, 0); step(20); await flush(); assert.equal(n, 1); step(600); await flush(); assert.equal(n, 1);
  fresh(); dm.enabled = dm.ai = true; dm.asking = null; game.enemies = []; step(3); await flush(); assert.equal(n, 2);
  for (const key of ["camp", "altar", "throne"]) { fresh(); dm.enabled = dm.ai = true; dm.asking = null; world.loadRoom(roomIndex(key)); game.hero.invuln = 99; step(400); await flush(); }
  assert.equal(n, 2); off();
});

test("AI 能看到具体失误", async () => {
  fresh(); const e = dummy(40); e.name = "哥布林刀兵"; for (let i = 0; i < 3; i++) { game.hero.invuln = 0; damageHero(60, 0, 95, 0, e); }
  let asked; dm.enabled = dm.ai = true; dm.asking = null; transport.post = async (s) => { asked = s; return { say: "哈" }; }; await summonDm("clear"); off();
  assert.equal(asked.thisFight.hitsTaken, 3); assert.equal(asked.thisFight.hurtMostBy, "哥布林刀兵"); assert.equal(asked.thisFight.lowestHp, "31%");
});

test("限时赌局：超时算输", async () => {
  for (const [secs, souls] of [[59, 2000], [61, 500]]) {
    await meet({ say: "快", effect: { type: "wager", condition: "fast", stake: 50, multiplier: 2 } }); read(); down("Enter"); off();
    world.loadRoom(roomIndex("sanctum")); game.runTime += secs - 0.1; game.waveIdx = 1; game.enemies = []; step(1);
    assert.equal(game.progress.souls, souls);
  }
});

test("改规则：诅咒和恩赐真的生效，打完指定场次或死亡后解除", async () => {
  const twist = (curse, boon, rooms = 1) => ({ say: "变", effect: { type: "twist", curse, boon, rooms } });
  const begin = async (c, b, r) => { const h = await meet(twist(c, b, r)); read(); down("Enter"); off(); game.roomCleared = false; const e = dummy(40); return { h, e }; };
  let { h, e } = await begin("heavy_dodge", "greedy");
  tap("KeyL"); step(1); assert.ok(h.stamina <= 50);
  e.hp = 1; strikeEnemy(e, { mult: 1 }, 1); assert.equal(game.progress.souls, 1080);
  ({ h } = await begin("fierce", "leech")); damageHero(50, 0); assert.equal(h.hp, h.maxHp - 70);
  h.hp = 100; strikeEnemy(game.enemies[0], { mult: 10 }, 1); assert.ok(h.hp > 105);
  ({ h } = await begin("no_flask", null)); h.hp = 50; tap("Digit1"); step(3); assert.equal(h.hpPots, 2); assert.equal(h.hp, 50);
  ({ h } = await begin("slow_cd", "quick")); const mp = h.mp; tap("KeyU"); step(1); assert.ok(h.cds.slam > 6.5); assert.ok(mp - h.mp <= 9);

  await begin("swift", "sharp", 2); assert.equal(game.progress.dm.twist.rooms, 2); render();
  for (const left of [1, undefined]) { game.roomCleared = false; game.waveIdx = 1; game.enemies = []; step(1); assert.equal(game.progress.dm.twist?.rooms, left); }
  await begin("swift", "sharp", 3); die(); assert.equal(game.progress.dm.twist, null);
});

test("抢装备：换回初始件，装备页显示被夺走，打败盗贼后夺回并强化", async () => {
  const h = fresh(); equip(h, "relic", "shadow_cloak"); const cd = 6;
  game.progress.souls = 0; dm.enabled = dm.ai = true; dm.asking = null; game.enemies = []; game.roomCleared = true;
  transport.post = async () => ({ say: "归我了", effect: { type: "steal", item: "shadow_cloak", name: "披风贼", enemy: "goblin", room: "corridor" } });
  await summonDm("clear"); await flush(); step(90);
  assert.equal(game.mode, "dm"); assert.match(el("facts").textContent, /暗影披风被夺走/);
  assert.equal(h.loadout.relic, "whirl_axe"); assert.equal(h.slots.relic, "whirl");
  assert.equal(stored().dm.foes[0].item, "shadow_cloak"); // saved before the player has even closed the panel
  read(); down("Enter"); off();
  assert.equal(equip(h, "relic", "shadow_cloak"), false);
  loadSave(); world.startRun(); assert.equal(equip(game.hero, "relic", "shadow_cloak"), false); // reloading does not bring it back

  world.loadRoom(roomIndex("camp")); game.hero.x = 230; tap("KeyF"); step(1); down("KeyB");
  assert.equal(game.progress.dm.foes[0].grow, 1);
  world.loadRoom(roomIndex("corridor")); assert.ok(!game.enemies.some((e) => e.foe));
  game.enemies = []; step(1); const thief = game.enemies.find((e) => e.foe);
  assert.equal(thief.name, "披风贼"); assert.equal(thief.power, "shadow_step"); render();
  thief.hp = 1; strikeEnemy(thief, { mult: 1 }, 1);
  const me = game.hero;
  assert.equal(me.loadout.relic, "shadow_cloak"); assert.equal(game.progress.dm.foes.length, 0);
  assert.equal(game.progress.dm.reforged.shadow_cloak, 1); assert.equal(game.progress.souls, 300 + 100);
  game.enemies.forEach((e) => { e.aiCd = 99; }); me.mp = 99; tap("KeyI"); step(1); assert.ok(Math.abs(me.cds.shadow_step - cd * 0.8) < 0.05);
});

test("三个职业都抢不走初始武器和初始遗物，抢光其他装备也能继续玩", () => {
  for (const classId of Object.keys(CLASSES)) {
    const h = fresh({ classId }), p = game.progress, start = CLASSES[classId].loadout;
    const ids = stealable(classId, p).map((it) => it.id);
    assert.ok(!ids.includes(start.weapon) && !ids.includes(start.relic) && ids.length > 0);
    for (const id of ids) {
      assert.equal(sanitizeEvent({ say: "x", effect: { type: "steal", item: id } }, "clear", classId, p).effect.type, "steal");
      const it = Object.values(EQUIP_SLOTS).map((s) => s.items[id]).find(Boolean);
      if (it.skill && it.classId) assert.ok(powerOf(it.skill), `${id} 的技能敌人不会用`);
    }
    for (const bad of [start.weapon, start.relic, "constructor", "nope", null]) {
      assert.equal(sanitizeEvent({ say: "x", effect: { type: "steal", item: bad } }, "clear", classId, p).effect.type, "none");
    }
    assert.ok(equip(h, "weapon", start.weapon));
  }
});

test("喂 Boss：魂被吃掉、Boss 变强，击败后连本带利吐出来", async () => {
  await meet({ say: "喂", effect: { type: "feed", percent: 50 } }, { souls: 3000 }); read(); down("Enter"); off();
  assert.equal(game.progress.souls, 1500); assert.equal(game.progress.dm.fed, 1500);
  world.loadRoom(roomIndex("throne")); const boss = game.enemies[0]; assert.equal(boss.maxHp, 1500);
  boss.hp = 1; strikeEnemy(boss, { mult: 1 }, 1); assert.equal(game.progress.souls, 1500 + 2000 + 2250); assert.equal(game.progress.dm.fed, 0);
});

test("死亡后一定有话说；被仇敌打死它会变强；死亡事件不开赌局", async () => {
  fresh(); dm.enabled = dm.ai = true; dm.asking = null; game.progress.souls = 400;
  let asked; transport.post = async (s) => { asked = s; return { say: "又死了", effect: { type: "wager", condition: "no_hit" } }; };
  const foe = { name: "老仇人", type: "goblin", power: null, room: "corridor", grow: 1, item: null }; game.progress.dm.foes.push(foe);
  const e = dummy(40); Object.assign(e, { foe, name: foe.name });
  die(e); await flush(); await flush();
  assert.equal(asked.kind, "death"); assert.equal(asked.killedBy, "老仇人"); assert.equal(foe.grow, 2);
  wake(); step(90); assert.equal(game.mode, "dm"); assert.equal(el("say").textContent, "又死了"); assert.equal(dm.shown.effect.type, "none");
  read(); down("Enter"); off();
});

test("发给 AI 的只有游戏数据", async () => {
  let asked; await meet(async (s) => { asked = s; return { say: "嗯" }; }); read(); down("Enter"); off();
  assert.deepEqual(Object.keys(asked).sort(), ["activeRule", "activeWager", "clears", "deathsThisRun", "droppedSouls", "enemiesYouSent", "hp", "killedBy", "kind",
    "level", "memory", "previousFight", "recent", "room", "souls", "soulsFedToBoss", "stealable", "thisFight", "wagersRefusedInARow", "wagersWonInARow", "wearing"]);
  assert.ok(JSON.stringify(asked).length < 6000);
});

test("断网、返回空或胡言乱语时改用预设，游戏不中断", () => quiet(async () => {
  for (const bad of [async () => { throw new Error("offline"); }, async () => null, async () => ({}), async () => ({ say: 5 }), async () => "hi"]) {
    await meet(bad); assert.equal(game.mode, "dm"); assert.equal(el("source").textContent, "预设"); assert.ok(el("say").textContent);
    read(); down("Escape"); assert.equal(game.mode, "play");
  }
  off();
}));

test("到手的事件刷新网页躲不掉", async () => {
  const h = fresh(); dm.enabled = dm.ai = true; dm.asking = null; equip(h, "ring", "sky_ring");
  transport.post = async () => ({ say: "戒指给我", effect: { type: "steal", item: "sky_ring", name: "戒指贼" } });
  await summonDm("clear"); await flush(); off(); assert.equal(game.mode, "play"); // still fighting: held back
  loadSave(); world.startRun(); step(90);
  assert.equal(game.mode, "dm"); assert.equal(game.progress.loadout.ring, null); read(); down("Enter");
});

test("死亡会取代还没回来的请求；换职业后旧结果作废", async () => {
  fresh(); dm.enabled = dm.ai = true; dm.asking = null; const answers = [];
  transport.post = () => new Promise((r) => answers.push(r));
  summonDm("clear"); summonDm("clear"); assert.equal(answers.length, 1);
  die(); assert.equal(answers.length, 2);
  answers[1]({ say: "第二个" }); await flush(); answers[0]({ say: "第一个" }); await flush();
  assert.equal(game.progress.dm.next.say, "第二个");
  fresh(); dm.enabled = dm.ai = true; dm.asking = null; summonDm("clear"); fresh({ classId: "striker" }); answers[2]({ say: "旧的" }); await flush();
  assert.equal(game.progress.dm.next, null); off();
});

// Skills of the newer class weapons, which thieves perform as one of POWERS
const LENT = ["swd_frost", "swd_bloodmoon", "str_rend", "str_burst", "rng_shotgun", "rng_mortar"];
test("敌人使用技能：都有预警、能打中人、能躲开，不留下残影", () => {
  const all = [...POWERS, "str_kick", "str_bolt", "rng_wild", "rng_fan", ...LENT];
  for (const power of all) {
    fresh(); const e = dummy(70); Object.assign(e, { power, powerCd: 0, atk: 30, maxHp: 500, hp: 400 });
    game.hero.maxHp = game.hero.hp = 99999;
    step(1); assert.equal(e.state, "cast", power); render();
    step(20); assert.equal(game.hero.hp, 99999, `${power} 没有预警就造成伤害`);
    step(40, () => {}); render();
    if (["whirl", "thorn_burst", "dash3", "fire_wave", "str_kick", "str_bolt", "rng_wild", "rng_fan", ...LENT].includes(power)) assert.ok(game.hero.hp < 99999, `${power} 没打中`);
    if (power === "summon_bones") assert.equal(game.enemies.length, 2);
    if (power === "stone_skin") { e.stoneT = 3; } if (power === "blood_oath") assert.ok(e.leechT > 0);
  }
  for (const power of ["thorn_burst", "dash3", "fire_wave", "whirl"]) { // walking away from the marked floor is enough
    const h = fresh(); const e = dummy(70); Object.assign(e, { power, powerCd: 0, atk: 30 }); h.z = e.z = 230;
    step(1); down("KeyW"); step(45); up("KeyW"); assert.equal(h.hp, h.maxHp, `${power} 走开也躲不掉`);
  }
  fresh(); const e = dummy(70); Object.assign(e, { power: "fire_wave", powerCd: 0 }); step(3); assert.ok(e.telegraph);
  strikeEnemy(e, { mult: 1, breakArmor: true }, 1); step(12); assert.equal(e.telegraph, null);
});

test("模型输出逐项校验：越界截断，未知内容丢弃，文字只当文字", () => {
  fresh(); const p = game.progress; p.souls = 1000; const ok = (effect, kind = "clear") => sanitizeEvent({ say: "x", effect }, kind, "swordsman", p).effect;
  assert.deepEqual(ok({ type: "wager", condition: "no_hit", stake: 9999, multiplier: 50, penalty: "delete_save", prize: "god", item: "constructor", power: "nuke" }),
    { type: "wager", condition: "no_hit", stake: 100, multiplier: 3, penalty: "souls", item: null, prize: "souls", name: "讨债鬼", enemy: "goblin", power: "dash3" });
  assert.deepEqual(ok({ type: "twist", curse: "fierce", boon: "god_mode", rooms: 99 }), { type: "twist", curse: "fierce", boon: null, rooms: 3 });
  assert.equal(ok({ type: "gift", gift: "souls", amount: 1e9 }).amount, 500);
  assert.equal(ok({ type: "nemesis", name: "长".repeat(99), power: "nuke", room: "camp", enemy: "boss" }).name.length, 12);
  assert.deepEqual(ok({ type: "nemesis", name: "甲", power: "nuke", room: "throne", enemy: "boss" }), { type: "nemesis", name: "甲", enemy: "goblin", power: null, room: "corridor" });
  for (const bad of [{ type: "delete_save" }, { type: "twist", curse: "constructor" }, { type: "wager", condition: "__proto__" }, null, 7]) assert.equal(ok(bad).type, "none");
  assert.equal(sanitizeEvent({ say: "a\u0000\u202e\nb" }, "clear", "swordsman", p).say, "a b");
  assert.equal([...sanitizeEvent({ say: "字".repeat(999) }, "clear", "swordsman", p).say].length, 120);
  for (const raw of [null, {}, { say: "" }, { say: "  " }]) assert.equal(sanitizeEvent(raw, "clear", "swordsman", p), null);
  p.souls = 0; assert.equal(ok({ type: "feed", percent: 50 }).type, "none");
  for (let i = 0; i < 9; i++) p.dm.foes.push({ name: "甲", type: "goblin", power: null, room: "corridor", grow: 0, item: null });
  assert.equal(ok({ type: "nemesis", name: "乙" }).type, "none");
});

test("存档：旧存档没有城主数据也能读；城主数据被改坏会修正；一件装备只会有一个盗贼", () => {
  const old = sanitizeProgress("swordsman", { souls: 5 }); assert.deepEqual(old.dm.foes, []); assert.equal(old.souls, 5);
  const p = sanitizeProgress("swordsman", { souls: 10, loadout: { weapon: "gale_rapier", relic: "whirl_axe" }, dm: {
    twist: { curse: "fierce", rooms: 1e9 }, wager: { id: "x" }, fed: -5, reforged: { constructor: 9, sky_ring: 99 }, memory: "x", next: { say: 1 },
    foes: [{ name: "甲", item: "gale_rapier", grow: 99, room: "camp" }, { name: "乙", item: "gale_rapier" }, { name: "丙", item: "rusty_greatsword" }, null, 5, {}],
  } });
  assert.deepEqual(p.dm.twist, { curse: "fierce", boon: null, rooms: 3 }); assert.equal(p.dm.wager, null); assert.equal(p.dm.fed, 0);
  const older = sanitizeProgress("swordsman", { dm: { wager: { id: "no_hit", stake: 38, reward: 200 } } }).dm.wager; assert.equal(older.lose.type, "souls"); assert.equal(older.win.type, "souls");
  assert.equal(sanitizeProgress("swordsman", { dm: { wager: { id: "no_hit", lose: { type: "item", item: "constructor" }, win: { type: "forge", item: "nope" } } } }).dm.wager.win.type, "souls");
  assert.deepEqual(p.dm.reforged, { sky_ring: 2 }); assert.deepEqual(p.dm.foes.map((f) => [f.name, f.item, f.grow, f.room]), [["甲", "gale_rapier", 5, "corridor"], ["乙", null, 0, "corridor"], ["丙", null, 0, "corridor"]]);
  assert.equal(p.loadout.weapon, "rusty_greatsword");
  assert.ok(exportSave().includes('"dm"'));
});

test("所有预设事件和说明文字都可用", () => {
  for (const classId of Object.keys(CLASSES)) for (const kind of ["arrive", "clear", "death", "victory"]) for (let i = 0; i < 60; i++) {
    fresh({ classId }); const p = game.progress; for (let n = 0; n < i; n++) Math.random();
    if (i % 2) { p.souls = 800; p.dropped = { room: "corridor", x: 1, z: 200, amount: 300 }; equip(game.hero, "ring", "sky_ring"); }
    const ev = presetEvent(kind, classId, p, p.loadout);
    assert.ok(ev.say); const facts = describe(ev, p); assert.ok(ev.effect.type === "none" || facts); assert.ok(!/undefined|NaN|null/.test(facts), facts);
  }
  assert.ok([CURSES, BOONS, WAGERS].every((t) => Object.values(t).every(Boolean)));
});

test("带着城主随机长跑：三职业都不卡死、不报错、装备不丢失", async () => {
  const K = ["KeyJ", "KeyK", "KeyU", "KeyY", "KeyH", "KeyI", "KeyO", "Space", "KeyA", "KeyD", "KeyD", "KeyW", "KeyS", "Digit1", "KeyL", "KeyF", "Enter", "Escape"];
  const types = new Set();
  for (const classId of Object.keys(CLASSES)) {
    let s = 4242; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, any = (l) => l[Math.floor(rnd() * l.length)];
    fresh({ classId }); dm.enabled = dm.ai = true; dm.asking = null; game.progress.souls = 2000;
    transport.post = async (st) => {
      const type = any(["wager", "twist", "nemesis", "steal", "feed", "gift", "none"]);
      return { say: "看", memo: "记", effect: { type, condition: any(Object.keys(WAGERS)), stake: 50, multiplier: 2, penalty: any(["souls", "item", "half_hp", "hunter"]), prize: any(["souls", "forge"]), curse: any(Object.keys(CURSES)), boon: any(Object.keys(BOONS)), rooms: 2,
        name: "某某", power: any(POWERS), enemy: any(["goblin", "skeleton"]), room: any(["corridor", "sanctum"]), item: any(st.stealable)?.item, percent: 30, gift: any(["souls", "heal", "flask"]), amount: 100 } };
    };
    for (let i = 0; i < 6000; i++) {
      if (rnd() < 0.35) { const k = any(K); (rnd() < 0.6 ? down : up)(k); }
      if (i % 5 === 0) for (const e of game.enemies) if (e.hp > 40) e.hp -= 6;
      if (i % 60 === 0 && game.mode === "play") game.enemies = game.enemies.filter((e) => e.type === "boss"); // random mashing rarely clears a room by itself
      if (i % 400 === 399 && game.mode === "play") world.loadRoom(Math.floor(i / 400) % ROOMS.length);
      game.hero.hp = i % 1500 < 1300 ? Math.max(game.hero.hp, 90) : Math.min(game.hero.hp, 15);
      step(1); if (i % 4 === 0) render(); if (i % 10 === 0) await flush();
      if (game.mode === "dm") types.add(dm.shown.effect.type);
      if (game.mode === "menu" && rnd() < 0.2) down("KeyB");
      if (game.mode === "pause") down("Escape");
      if (["gameover", "victory"].includes(game.mode)) wake();
      const p = game.progress, h = game.hero;
      assert.ok(Number.isInteger(p.souls) && p.souls >= 0, `souls ${p.souls} @${i}`); assert.ok(p.dm.foes.length <= 4);
      assert.ok(h.loadout.weapon && h.loadout.relic && h.slots.weapon && h.slots.relic);
      for (const f of p.dm.foes) if (f.item) assert.ok(!Object.values(h.loadout).includes(f.item), "被抢的装备还穿在身上");
      for (const k of ["x", "z", "h", "hp", "mp", "stamina"]) assert.ok(Number.isFinite(h[k]), `${k} @${i}`);
    }
    if (game.mode === "dm") { read(); answerDm(false); }
  }
  off();
  assert.ok(types.size >= 6, `长跑覆盖的手段：${[...types]}`);
});
