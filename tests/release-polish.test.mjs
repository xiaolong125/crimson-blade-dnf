import assert from "node:assert/strict";
import { test } from "node:test";
import { sfx } from "../public/js/audio.js";
import { bgm } from "../public/js/bgm.js";
import { CLASSES } from "../public/js/data/classes.js";
import { EQUIP_SLOTS } from "../public/js/data/items.js";
import { ROOMS } from "../public/js/data/rooms.js";
import { SKILLS } from "../public/js/data/skills.js";
import { sanitizeEvent } from "../public/js/dm-events.js";
import { getBasicIconCanvas, getItemIconCanvas, getSkillIconCanvas } from "../public/js/icons.js";
import { abyssUnlocked, sanitizeProgress } from "../public/js/progress.js";
import { setSetting, settings } from "../public/js/settings.js";
import { down, env, fresh, game, render, roomIndex, step, tap, world } from "./harness.mjs";

test("像素图标系统：全部装备、职业普攻与技能均能生成 16x16 图标且不消耗随机数", () => {
  const before = env.randCount;
  for (const classId of Object.keys(CLASSES)) {
    const c = getBasicIconCanvas(classId);
    assert.equal(c.width, 16); assert.equal(c.height, 16);
  }
  for (const slot of Object.values(EQUIP_SLOTS)) {
    for (const id of Object.keys(slot.items)) {
      const c = getItemIconCanvas(id);
      assert.equal(c.width, 16); assert.equal(c.height, 16);
    }
  }
  for (const id of Object.keys(SKILLS)) {
    const c = getSkillIconCanvas(id);
    assert.equal(c.width, 16); assert.equal(c.height, 16);
  }
  assert.equal(env.randCount, before);
});

test("四大演出（切房淡入、Boss 登场铭牌、觉醒立绘 Cut-in、死亡倒地与狂暴光环）渲染不消耗随机数", () => {
  const h = fresh({ classId: "swordsman", dx: 120 });
  // Awakening Cut-in
  tap("KeyO");
  step(4);
  assert.ok(game.cutin && game.cutin.timer > 0, "觉醒应触发立绘 Cut-in");
  for (let i = 0; i < 6; i++) {
    step(8);
    const b = env.randCount;
    render();
    assert.equal(env.randCount, b, "Cut-in 渲染不应消耗随机数");
  }

  // Boss room fade + Boss intro cinematic + Enraged aura
  world.loadRoom(roomIndex("frost_throne"));
  assert.ok(game.roomFade > 0.9, "切房应触发淡入幕布");
  assert.ok(game.bossIntro && game.bossIntro.timer > 1.5, "进入 Boss 房应触发登场铭牌演出");
  const boss = game.enemies.find((e) => e.type === "frost_boss");
  boss.enraged = true;
  for (let i = 0; i < 5; i++) {
    step(10);
    const b = env.randCount;
    render();
    assert.equal(env.randCount, b, "Boss 登场与狂暴光环渲染不应消耗随机数");
  }

  // Cinematic death overlay collapse
  game.mode = "gameover";
  game.overlayAt = game.time;
  game.lastDeath = { lost: 120, dropped: 480, bet: null };
  for (let i = 0; i < 4; i++) {
    game.time += 0.25;
    const b = env.randCount;
    render();
    assert.equal(env.randCount, b, "死亡渐进动画渲染不应消耗随机数");
  }
  assert.ok(h);
});

test("默认刷宝模式与标题页 TAB 切换、二区征服解锁深渊试炼及数值加成", () => {
  fresh({ classId: "swordsman" });
  assert.equal(game.progress.lootMode, true, "新角色默认应为刷宝冒险模式");
  assert.equal(abyssUnlocked(game.progress), false);

  // Title screen Tab toggles lootMode
  world.openCharacterSelect();
  render();
  down("Tab");
  assert.equal(game.progress.lootMode, false);
  down("Tab");
  assert.equal(game.progress.lootMode, true);
  render();

  // Conquer Area 2 -> unlocks 2nd epic (blood_katana), saves Area 2 record, unlocks Abyss NG+, returns to frost_camp
  world.startRun();
  game.progress.visited.push("frost_camp");
  world.loadRoom(roomIndex("frost_throne"));
  game.enemies = [];
  game.pickups = [{ kind: "epic", x: game.hero.x, z: game.hero.z, h: 0, vx: 0, vz: 0, vh: 0, age: 1, itemId: "blood_katana", label: "[史诗] 噬血妖刀" }];
  step(2, render);
  assert.equal(game.mode, "victory");
  assert.equal(game.progress.bonfire, "frost_camp");
  assert.ok(game.progress.unlocked.includes("blood_katana"), "二区通关应解锁本职业第二史诗武器");
  assert.equal(game.progress.records.area2.clears, 1);
  assert.equal(abyssUnlocked(game.progress), true, "征服二区应解锁深渊试炼");
  assert.equal(game.lastVictory.unlockedAbyss, true);

  // Abyss mode scales enemy HP (+35%) and ATK (+20%)
  world.loadRoom(roomIndex("corridor"));
  const normalHp = game.enemies[0].maxHp;
  const normalAtk = game.enemies[0].atk;
  game.progress.abyss = true;
  world.loadRoom(roomIndex("corridor"));
  assert.equal(game.enemies[0].maxHp, Math.round(normalHp * 1.35));
  assert.equal(game.enemies[0].atk, Math.round(normalAtk * 1.20));
  render();

  // Sanitize preserves valid records & abyss, strips abyss if area2 not cleared
  const cleanOpen = sanitizeProgress("swordsman", { records: { area2: { clears: 2, bestRank: "SS", bestTime: 64.2 } }, abyss: true });
  assert.equal(cleanOpen.records.area2.bestRank, "SS");
  assert.equal(cleanOpen.abyss, true);
  const cleanLocked = sanitizeProgress("swordsman", { abyss: true });
  assert.equal(cleanLocked.abyss, false);
});

test("暂停菜单开关与 ESC/B 快捷键、音量与震屏设置及全新 UI 音效正常", () => {
  fresh();
  sfx.unlock();
  down("Escape");
  assert.equal(game.mode, "pause");
  render();
  down("KeyB");
  assert.equal(game.mode, "menu");
  down("Escape");
  assert.equal(game.mode, "play");

  // Volume & shake settings + all new SFX
  bgm.setVolume(0.6);
  sfx.setVolume(0.75);
  setSetting("shakeScale", 0.5);
  assert.equal(settings.bgmVol, 0.6);
  assert.equal(settings.sfxVol, 0.75);
  assert.equal(settings.shakeScale, 0.5);
  for (const name of ["uiMove", "uiConfirm", "uiCancel", "uiDeny", "equip", "levelUp", "forge", "cutin", "bossIntro"]) {
    sfx[name]();
  }
  setSetting("shakeScale", 1.0);
});

test("地下城主仇敌不会被派往尚未解锁的第二区域", () => {
  fresh();
  const p = game.progress;
  const evLocked = sanitizeEvent({ say: "来找我", effect: { type: "nemesis", name: "冰贼", room: "frost_hall" } }, "clear", "swordsman", p);
  assert.equal(evLocked.effect.room, "corridor", "未解锁二区时仇敌应落在一区");
  p.visited.push("frost_camp");
  const evOpen = sanitizeEvent({ say: "来找我", effect: { type: "nemesis", name: "冰贼", room: "frost_hall" } }, "clear", "swordsman", p);
  assert.equal(evOpen.effect.room, "frost_hall", "解锁二区后允许仇敌出现在二区");
});
