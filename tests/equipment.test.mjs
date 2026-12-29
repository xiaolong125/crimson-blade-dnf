import assert from "node:assert/strict";
import { test } from "node:test";
import { EQUIP_SLOTS, RELICS, WEAPONS } from "../public/js/data/items.js";
import { SKILLS } from "../public/js/data/skills.js";
import { equip } from "../public/js/equipment.js";
import { down, dummy, fresh, game, render, roomIndex, step, tap, world } from "./harness.mjs"; // sets up the DOM stand-in that combat.js needs
import { damageHero } from "../public/js/combat.js";

const wear = (h, o) => { for (const s in o) assert.ok(equip(h, s, o[s]), `${s}:${o[s]}`); };
const dealt = (e) => 9999 - e.hp;
// Average damage of one key press over many seeds-worth of rolls, to see through crit/variance
function average(setup, key, frames, n = 60) {
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const { h, e } = setup();
    h.mp = h.maxMp; for (const k in h.cds) h.cds[k] = 0;
    for (let r = 0; r < i; r++) Math.random();
    tap(key); step(frames); sum += dealt(e);
  }
  return sum / n;
}

test("换武器和遗物，U / I 立刻变成对应技能", () => {
  for (const [slot, key, items] of [["weapon", "KeyU", WEAPONS], ["relic", "KeyI", RELICS]]) {
    for (const id in items) {
      const h = fresh({ classId: items[id].classId || "swordsman" }); wear(h, { [slot]: id }); tap(key); step(1);
      assert.equal(h.state, items[id].skill, id);
    }
  }
});

test("所有技能都会结束，进攻类技能都能打到人", () => {
  const support = new Set(["blood_oath", "stone_skin"]);
  for (const [slot, key, items] of [["weapon", "KeyU", WEAPONS], ["relic", "KeyI", RELICS]]) {
    for (const id in items) {
      const h = fresh({ classId: items[id].classId || "swordsman" }); wear(h, { [slot]: id }); const e = dummy(52);
      const mp = h.mp; tap(key); step(1); assert.ok(h.mp < mp);
      step(150); render();
      assert.equal(h.state, "idle", id);
      if (!support.has(items[id].skill)) assert.ok(dealt(e) > 0, `${id} 没有造成伤害`);
    }
  }
});

test("装备数据完整：技能、描述都存在", () => {
  for (const s in EQUIP_SLOTS) for (const [id, it] of Object.entries(EQUIP_SLOTS[s].items)) {
    if (it.skill) assert.ok(SKILLS[it.skill]?.desc && SKILLS[it.skill].short, id);
    else assert.ok(it.desc && it.mods, id);
  }
});

test("武器攻击力、骑士甲生命生效，且换甲按比例保留血量", () => {
  const h = fresh();
  assert.deepEqual([h.atk, h.maxHp], [26, 260]);
  wear(h, { weapon: "crimson_sword" }); assert.equal(h.atk, 31);
  h.hp = 130; wear(h, { armor: "knight_plate" });
  assert.deepEqual([h.maxHp, h.hp], [325, 162.5]);
  wear(h, { armor: null }); assert.deepEqual([h.maxHp, h.hp], [260, 130]);
});

test("武器和遗物不能卸空，不存在的装备会被拒绝", () => {
  const h = fresh();
  assert.equal(equip(h, "weapon", null), false); assert.equal(equip(h, "relic", null), false);
  assert.equal(equip(h, "weapon", "nope"), false); assert.equal(h.slots.weapon, "slam");
});

test("来回换装不能重置冷却", () => {
  const h = fresh({ dx: 300 });
  tap("KeyU"); step(60); const cd = h.cds.slam; assert.ok(cd > 0);
  wear(h, { weapon: "gale_rapier" }); wear(h, { weapon: "rusty_greatsword" });
  assert.equal(h.cds.slam, cd);
});

test("法袍减蓝耗、疾咒之戒减战技冷却", () => {
  const h = fresh({ dx: 300 }); wear(h, { armor: "mage_robe", ring: "haste_ring" });
  h.mp = 100; tap("KeyU"); step(1);
  assert.ok(Math.abs(h.mp - (100 - 15)) < 0.2, `mp ${h.mp}`); // 18 * 0.85 -> 15
  assert.ok(Math.abs(h.cds.slam - 4.5 * 0.85) < 0.05);
});

test("刺客、逐空、绝境戒指按条件增伤", () => {
  const cases = [
    ["assassin_ring", 0.15, (h, e) => { e.facing = 1; }],
    ["sky_ring", 0.20, (h, e) => { e.h = 40; e.vh = -50; }],
    ["desperate_ring", 0.25, (h) => { h.hp = h.maxHp * 0.3; }],
  ];
  for (const [ring, bonus, arrange] of cases) {
    const run = (r) => average(() => { const h = fresh(); wear(h, { ring: r }); const e = dummy(40); arrange(h, e); return { h, e }; }, "KeyJ", 12, 150);
    const ratio = run(ring) / run(null);
    assert.ok(Math.abs(ratio - 1 - bonus) < 0.04, `${ring} ${ratio}`);
  }
});

test("饮魔之戒击杀回蓝", () => {
  const h = fresh(); wear(h, { ring: "soul_drinker" });
  const e = dummy(40); e.hp = 1; h.mp = 50; tap("KeyJ"); step(8);
  assert.ok(h.mp >= 50 + 5 + 6, `mp ${h.mp}`);
});

test("荆棘甲反伤，并且反杀后敌人正常消失", () => {
  const h = fresh(); wear(h, { armor: "thorn_mail" });
  const e = dummy(40); damageHero(20, e.x, 85, 0, e); assert.equal(dealt(e), 30);
  // A boss killed by thorns while charging used to be at risk of being revived by its own state change
  fresh(); wear(game.hero, { armor: "thorn_mail" });
  const b = dummy(60, "boss"); b.hp = 1; b.state = "rush"; b.rushDir = -1; b.superArmor = true;
  step(200);
  assert.ok(!game.enemies.includes(b)); assert.equal(game.kills, 1);
});

test("血誓吸血、石像化减伤且不被打断", () => {
  let h = fresh(); wear(h, { relic: "blood_grail" }); h.hp = 100; dummy(40);
  tap("KeyI"); step(25); tap("KeyJ"); step(12); assert.ok(h.hp > 101, `hp ${h.hp}`);
  h = fresh(); wear(h, { relic: "stone_heart" }); tap("KeyI"); step(25);
  h.hp = 200; damageHero(20, 0); assert.equal(h.hp, 188); assert.notEqual(h.state, "hurt");
  step(200); h.invuln = 0; damageHero(20, 0); assert.equal(h.hp, 168);
});

test("灼烧持续掉血并会熄灭，减速让敌人变慢后恢复", () => {
  let h = fresh(); wear(h, { weapon: "crimson_sword" }); let e = dummy(80);
  tap("KeyU"); step(70); const mid = e.hp; assert.ok(e.status.burn > 0); step(60); assert.ok(e.hp < mid);
  step(240); const end = e.hp; step(60); assert.equal(e.hp, end);
  const walked = (slow) => { fresh({ dx: 300 }); e = game.enemies[0]; e.speed = 74; e.status.slow = slow; const x = e.x; step(30); return x - e.x; };
  assert.ok(Math.abs(walked(3) / walked(0) - 0.5) < 0.05);
});

test("剑气能贯穿多个敌人，飞到尽头会消失", () => {
  const h = fresh(); wear(h, { weapon: "crimson_sword" });
  const a = dummy(80), b = world.spawnEnemy({ type: "goblin", x: h.x + 200, z: h.z });
  b.hp = b.maxHp = 9999; b.speed = 0; b.aiCd = 999; game.enemies.push(b);
  tap("KeyU"); step(110);
  assert.ok(dealt(a) > 0 && dealt(b) > 0); assert.equal(game.projectiles.length, 0);
});

test("影袭闪到背后，连到墙边也面向敌人", () => {
  for (const x of [300, 30, 735]) {
    const h = fresh(); wear(h, { relic: "shadow_cloak" }); h.x = 200;
    const e = dummy(0); e.x = x; h.x = Math.max(60, Math.min(700, x - 120)); e.facing = h.x > x ? 1 : -1;
    tap("KeyI"); step(30);
    assert.ok(dealt(e) > 0, `x=${x}`);
    assert.ok(h.x >= 24 && h.x <= 736);
  }
});

test("影袭必定算背击；敌人稍后会转过身来", () => {
  const h = fresh(); wear(h, { relic: "shadow_cloak" }); const e = dummy(150);
  let backs = 0; tap("KeyI"); step(20, () => { backs += game.popups.some((p) => p.text === "BACK!") ? 1 : 0; });
  assert.ok(backs > 0); assert.ok(h.x > e.x);
  step(90); assert.equal(e.facing, 1);
});

test("召唤物吸引敌人、会到期、重复召唤不叠加", () => {
  const h = fresh(); wear(h, { relic: "bone_horn" }); game.enemies = [];
  const e = world.spawnEnemy({ type: "goblin", x: h.x + 120, z: h.z }); e.hp = e.maxHp = 9999; e.aiCd = 0; game.enemies.push(e);
  tap("KeyI"); step(20); assert.equal(game.allies.length, 1);
  const ally = game.allies[0]; h.x = 40; step(200);
  assert.ok(ally.hp < 120, "敌人应当攻击召唤物"); assert.ok(dealt(e) > 0);
  h.cds.summon_bones = 0; h.mp = 120; tap("KeyI"); step(20); assert.equal(game.allies.length, 1);
  game.enemies = [dummy(400)]; step(600); assert.equal(game.allies.length, 0);
});

test("装备界面：打开即暂停，安全区可换装，战斗区只能看", () => {
  const h = fresh({ dx: 300 }); down("KeyD"); step(3); const x = h.x;
  down("KeyB"); assert.equal(game.mode, "menu"); step(30); assert.equal(h.x, x);
  down("ArrowDown"); down("Enter"); assert.equal(h.loadout.weapon, "rusty_greatsword");
  down("KeyB"); assert.equal(game.mode, "play"); step(5); assert.equal(h.vx, 0);
  world.loadRoom(roomIndex("camp"));
  down("KeyB"); down("ArrowDown"); down("Enter"); assert.equal(h.loadout.weapon, "gale_rapier"); assert.equal(h.slots.weapon, "dash3");
  down("ArrowRight"); down("ArrowDown"); down("Enter"); assert.equal(h.loadout.relic, "bone_horn");
  down("KeyB"); world.startRun(); assert.equal(game.hero.loadout.relic, "bone_horn"); // the build survives
});
