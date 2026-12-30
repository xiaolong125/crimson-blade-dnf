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

test("活体待机呼吸与 Boss 部位破坏/跪地受创/像素碎块演出均正常且渲染不消耗随机数", async () => {
  const { SPRITES } = await import("../public/js/data/sprites.js");
  const { strikeEnemy } = await import("../public/js/combat.js");
  const { heroFrame } = await import("../public/js/render.js");

  // 1. All 4 heroes cycle through idle0..idle5 while standing
  for (const classId of Object.keys(CLASSES)) {
    const h = fresh({ classId, dx: 400 });
    const seen = new Set();
    step(150, () => {
      if (h.state === "idle") seen.add(heroFrame(h));
      const b = env.randCount;
      render();
      assert.equal(env.randCount, b, `${classId} 活体待机渲染不应消耗随机数`);
    });
    assert.deepEqual([...seen].sort(), ["idle0", "idle1", "idle2", "idle3", "idle4", "idle5"], `${classId} 待机帧`);
  }

  // 2. Both Bosses have living idle, kneeling staggered pose, 2 breakable parts, spinning debris, and combat debuffs
  for (const [roomKey, bossType, part1, part2] of [
    ["throne", "boss", "horn", "pauldron"],
    ["frost_throne", "frost_boss", "crown", "pauldron"],
  ]) {
    assert.ok(SPRITES[bossType].staggered, `${bossType} 缺少 staggered 跪地贴图`);
    assert.ok(SPRITES[bossType][`debris_${part1}`]?.turns === 8, `${bossType} 缺少 ${part1} 碎块旋转帧`);
    assert.ok(SPRITES[bossType][`debris_${part2}`]?.turns === 8, `${bossType} 缺少 ${part2} 碎块旋转帧`);

    fresh({ classId: "swordsman" });
    world.loadRoom(roomIndex(roomKey));
    const boss = game.enemies.find((e) => e.type === bossType);
    assert.ok(boss && boss.parts.length === 2);
    boss.hp = boss.maxHp = 50000;

    // 1st stagger break -> breaks part 1, spawns debris, shows partBreak banner, kneels
    boss.stagger = boss.maxStagger - 1;
    strikeEnemy(boss, { mult: 1.5, heavy: true, breakArmor: true }, 1);
    assert.deepEqual(boss.brokenParts, [part1], `${bossType} 首次破防应破坏 ${part1}`);
    assert.equal(boss.state, "staggered");
    assert.equal(game.debris.length, 1, "应生成飞散像素碎块");
    assert.ok(game.partBreak && game.partBreak.timer > 1.0, "应触发部位破坏演出横幅");

    // Step through debris flight & bounce + banner render without consuming RNG during render
    for (let i = 0; i < 6; i++) {
      step(15);
      const b = env.randCount;
      render();
      assert.equal(env.randCount, b, `${bossType} 部位破坏与碎块渲染不应消耗随机数`);
    }

    // 2nd stagger break -> breaks part 2 (pauldron -> +15% permanent vulnerability)
    boss.staggeredT = 0;
    boss.state = "idle";
    boss.stagger = boss.maxStagger - 1;
    strikeEnemy(boss, { mult: 1.5, heavy: true, breakArmor: true }, 1);
    assert.deepEqual(boss.brokenParts, [part1, part2], `${bossType} 二次破防应破坏 ${part2}`);
    assert.equal(game.debris.length, 2, "二次破防应生成第二块碎块");
    const b = env.randCount;
    render();
    assert.equal(env.randCount, b);

    // Mechanical payoff checks
    game.hitStop = 0; game.slowMoTimer = 0; game.timeScale = 1;
    boss.staggeredT = 0; boss.stateTime = 0;
    if (bossType === "boss") {
      boss.state = "rush"; boss.rushDir = -1; boss.enraged = false;
      step(1);
      assert.equal(boss.vx, -180, "断角后暗影牛头巨兽冲撞应减速至 180");
    } else {
      boss.state = "idle"; boss.aiCd = 0; boss.enraged = false; boss.attackPattern = 2; boss.facing = -1;
      boss.x = 340; game.hero.x = 120; game.hero.z = boss.z;
      step(4);
      assert.equal(boss.state, "frost_cast");
      assert.equal(boss.frostTargets.length, 2, "碎冠后永冻冰阵应由 3 柱削减为 2 柱");
    }
  }
});

test("可破坏物（木桶/木箱/宝箱）击碎后飞散物理碎块，且渲染不消耗随机数", async () => {
  const { applyHeroHitbox } = await import("../public/js/combat.js");
  const { spawnDebris, MAX_DEBRIS } = await import("../public/js/fx.js");

  for (const [kind, expectedShape] of [["barrel", "hoop"], ["crate", "bracket"], ["chest", "lid"]]) {
    const h = fresh({ dx: 400 });
    game.props = [{ id: 9001, kind, x: h.x + 28, z: h.z, hp: 1, flash: 0, shakeT: 0, alive: true }];
    game.debris = [];
    h.facing = 1;
    h.hitIds.clear();
    applyHeroHitbox({ reach: 64, mult: 1.0, heavy: true });
    assert.equal(game.props[0].alive, false, `${kind} 应被击碎`);
    const chunks = game.debris.filter((d) => d.procedural);
    assert.ok(chunks.length >= 6, `${kind} 击碎后应产生多块飞散碎片`);
    assert.ok(chunks.some((d) => d.shape === expectedShape), `${kind} 应包含特征碎片 ${expectedShape}`);

    // Fly, bounce, and render deterministically
    for (let i = 0; i < 8; i++) {
      step(10);
      const b = env.randCount;
      render();
      assert.equal(env.randCount, b, `${kind} 碎块渲染不应消耗随机数`);
    }
    assert.ok(chunks.some((d) => d.bounces >= 1 || d.h === 0), `${kind} 碎片应发生落地弹跳或静止`);
  }

  // Boss part sprite debris must never be evicted by procedural prop debris cap
  const h = fresh({ dx: 400 });
  game.debris = [];
  spawnDebris("boss", "debris_horn", h.x, h.z, 30, 1, "#ffd347");
  for (let i = 0; i < 8; i++) {
    game.props = [{ id: 9100 + i, kind: "barrel", x: h.x + 24, z: h.z, hp: 1, flash: 0, shakeT: 0, alive: true }];
    h.hitIds.clear();
    applyHeroHitbox({ reach: 64, mult: 1.0 });
  }
  assert.ok(game.debris.length <= MAX_DEBRIS, "碎块数量应受上限控制");
  assert.ok(game.debris.some((d) => !d.procedural && d.spriteName === "debris_horn"), "Boss 部位碎块不应被道具碎块挤出");
});

test("景深前景视差、动态光影、二区冰面实时倒影与落地雪尘均正常且渲染确定性", () => {
  for (const key of ["camp", "corridor", "throne", "frost_camp", "frost_hall", "frost_vault", "frost_throne"]) {
    fresh({ classId: "swordsman", dx: 400 });
    world.loadRoom(roomIndex(key));
    const room = ROOMS[game.roomIdx];
    game.roomCleared = true;
    game.progress.visited = ["camp", "frost_camp"];
    // Trigger active pillar + shock to verify dynamic lighting & Area 2 pillar reflections
    game.pillars.push({ x: game.hero.x + 48, z: game.hero.z, delay: 0, age: 0.12, dur: 0.55, hitIds: new Set() });
    for (let k = 0; k < 6; k++) {
      game.camX = Math.max(0, ((room.width - 480) * k) / 5);
      game.time += 0.25;
      const b = env.randCount;
      render();
      assert.equal(env.randCount, b, `${key} 景深/光影/倒影渲染不应消耗随机数`);
    }
  }

  // Area 2 landing kicks up pale frost snow, Area 1 kicks up stone dust
  const h1 = fresh({ dx: 400 });
  world.loadRoom(roomIndex("corridor"));
  game.particles = [];
  h1.state = "jump"; h1.h = 0; h1.vh = 120;
  step(1);
  assert.ok(game.particles.some((p) => p.color === "#9e90a8"), "一区落地应扬起石尘");

  const h2 = fresh({ dx: 400 });
  world.loadRoom(roomIndex("frost_hall"));
  game.particles = [];
  h2.state = "jump"; h2.h = 0; h2.vh = 120;
  step(1);
  assert.ok(game.particles.some((p) => p.color === "#d8f4ff"), "二区落地应扬起冰霜雪尘");
});

test("音效噪声池零分配、不耗随机数，部位破坏/完美闪避音与子弹时间滤波自动联动", () => {
  fresh({ dx: 400 });
  sfx.unlock();
  assert.ok(Array.isArray(sfx._noisePool) && sfx._noisePool.length === 4, "应预烘焙 4 份共享噪声缓冲");

  let allocs = 0;
  const origCreate = sfx.ctx.createBuffer.bind(sfx.ctx);
  sfx.ctx.createBuffer = (...a) => { allocs++; return origCreate(...a); };
  const randBefore = env.randCount;
  try {
    for (let i = 0; i < 6; i++) {
      sfx.hit(i % 2 === 0, i % 3 === 0);
      sfx.swing(1.05);
      sfx.breakProp(i % 2 === 0 ? "chest" : "barrel");
    }
    sfx.partBreak(false);
    sfx.partBreak(true);
    sfx.perfectDodge();
  } finally {
    sfx.ctx.createBuffer = origCreate;
  }
  assert.equal(allocs, 0, "战斗音效播放期间不应再实时创建 AudioBuffer");
  assert.equal(env.randCount, randBefore, "音效触发不应消耗战斗随机数");

  // Bullet-time lowpass filter tracks game.slowMoTimer and releases cleanly
  game.slowMoTimer = 0.25;
  game.timeScale = 0.32;
  step(1);
  assert.equal(sfx._slowMo, true, "慢动作期间应开启子弹时间低通滤波");
  step(24);
  assert.equal(game.slowMoTimer <= 0, true);
  assert.equal(sfx._slowMo, false, "慢动作结束后应自动恢复全频响");
});

test("动态四职业选人界面渲染确定性，且双 Boss 狂暴二阶段触发震波与闪白演出", () => {
  for (const classId of Object.keys(CLASSES)) {
    fresh({ classId });
    world.openCharacterSelect();
    for (let k = 0; k < 12; k++) {
      game.time += 0.17;
      const b = env.randCount;
      render();
      assert.equal(env.randCount, b, `${classId} 动态选人页渲染不应消耗随机数`);
    }
  }

  for (const [roomKey, bossType] of [["throne", "boss"], ["frost_throne", "frost_boss"]]) {
    fresh({ classId: "swordsman" });
    world.loadRoom(roomIndex(roomKey));
    const boss = game.enemies.find((e) => e.type === bossType);
    boss.hp = Math.round(boss.maxHp * 0.35);
    game.shocks = [];
    game.screenFlash = 0;
    step(2);
    assert.equal(boss.enraged, true, `${bossType} 应进入二阶段狂暴`);
    assert.ok(game.shocks.length >= 1, `${bossType} 狂暴转阶段应爆发地面冲击波`);
    assert.ok(game.screenFlash > 0, `${bossType} 狂暴转阶段应触发屏幕闪白`);
  }
});

test("武器光晕：全武器配色完整、强化分级正确，四职业各动作渲染确定性", async () => {
  const { WEAPONS } = await import("../public/js/data/items.js");
  const { weaponAuraSpec } = await import("../public/js/render.js");
  const { equip } = await import("../public/js/equipment.js");

  for (const [id, w] of Object.entries(WEAPONS)) {
    assert.match(w.vfxColor || "", /^#[0-9a-fA-F]{6}$/, `${id} 应配置十六进制武器光晕色`);
  }

  // Starter +0 common weapon stays natural steel; +1..+5 and ★ reforged map to DNF reinforcement colors
  const h = fresh({ classId: "swordsman", dx: 400 });
  const wId = h.loadout.weapon;
  assert.equal(weaponAuraSpec(h).active, false, "初始 +0 普通武器不发光");
  const expectedTier = [
    [1, "#dff4ff", false],
    [2, "#8ce6ff", false],
    [3, "#58d5ff", true],
    [4, "#ff7ae6", true],
    [5, "#ffd347", true],
  ];
  for (const [lv, col, ring] of expectedTier) {
    game.progress.forged[wId] = lv;
    const spec = weaponAuraSpec(h);
    assert.equal(spec.active, true, `+${lv} 武器应开启光晕`);
    assert.equal(spec.color, col, `+${lv} 武器光晕色应为 ${col}`);
    assert.equal(spec.hasRing, ring, `+${lv} 地面光环状态`);
  }
  // DM ★ reforge stacks with forged level
  game.progress.forged[wId] = 4;
  game.progress.dm.reforged[wId] = 1;
  assert.equal(weaponAuraSpec(h).color, "#ffd347", "+4 叠加 1★ 夺回强化应升至满强金光");

  // Rare / Epic weapons at +0 glow with their own vfxColor
  game.progress.forged = {};
  game.progress.dm.reforged = {};
  for (const [classId, rareId, epicId] of [
    ["swordsman", "frost_greatsword", "crimson_sword"],
    ["striker", "cyclone_greaves", "thunder_gloves"],
    ["ranger", "wild_pistols", "crimson_revolver"],
    ["mage", "frost_staff", "void_orb"],
  ]) {
    const hero = fresh({ classId, dx: 400 });
    equip(hero, "weapon", rareId);
    const rSpec = weaponAuraSpec(hero);
    assert.equal(rSpec.active, true);
    assert.equal(rSpec.color, WEAPONS[rareId].vfxColor);
    assert.equal(rSpec.hasRing, false);

    equip(hero, "weapon", epicId);
    const eSpec = weaponAuraSpec(hero);
    assert.equal(eSpec.active, true);
    assert.equal(eSpec.color, WEAPONS[epicId].vfxColor);
    assert.equal(eSpec.hasRing, true);

    // Render idle, run, jump, and attack frames with weapon glow active and verify zero RNG calls
    const before = env.randCount;
    render();
    hero.state = "run"; hero.sprinting = true; render();
    hero.state = "jump"; hero.h = 30; hero.vh = -80; render();
    hero.h = 0; hero.vh = 0; hero.state = CLASSES[classId].combo[0]; hero.stateTime = 0.05; render();
    assert.equal(env.randCount, before, `${classId} 武器光晕渲染不应消耗随机数`);
  }
});
