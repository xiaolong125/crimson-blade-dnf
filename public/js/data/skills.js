// Every attack and skill is data; hero.js only knows how to play a timeline.
//
//   sprite     name | { first, until, then } by time | { rise, fall } by vertical speed | { cycle, every }
//   start      effects run on entry          events  [{ at, fx }] effects run once at a time
//   land       { fx, hit } when a leap touches down
//   hits       melee windows; when windows overlap the last matching one wins
//   drag       per-second velocity retention while acting (0 = rooted)
//   cancelAt   skills (and the next combo step, if `chain`) may interrupt from here
//   recoverAt  moving or jumping may cut the rest of the recovery
//   end        returns to idle (leaps additionally have to have landed)
//
// Effects are [name, ...args], implemented in EFFECTS in hero.js. dx is mirrored by facing.

// Floor colours for `eruption` and `bombard`, same order as `pal` in spawnShock
const THORN = ["#e4ffd8", "#5fc46a", "#5fc46a", "#c8f7b0"], FROST = ["#ffffff", "#8fdcff", "#5cc8ff", "#e6f8ff"];
const FIRE = ["#fff0a0", "#ff7a24", "#ff5a34", "#ffd878"], DRAGON = ["#ffffff", "#ffb62e", "#ffb62e", "#fff0a0"];

export const ATTACKS = {
  atk1: {
    sprite: "atk1", lunge: 52, drag: 0.02,
    start: [["sfx", "swing", 1.0], ["slash", "atk1"]],
    hits: [{ from: 0.04, to: 0.15, reach: 58, zTol: 26, mult: 1.0, kbX: 48, juggleLift: 150, hitStop: 0.05, mpGain: 5 }],
    cancelAt: 0.12, chain: true, recoverAt: 0.18, end: 0.24,
  },
  atk2: {
    sprite: "atk2", lunge: 66, drag: 0.02,
    start: [["sfx", "swing", 1.12], ["slash", "atk2"]],
    hits: [{ from: 0.05, to: 0.16, reach: 62, zTol: 28, mult: 1.18, kbX: 56, juggleLift: 165, hitStop: 0.06, mpGain: 5 }],
    cancelAt: 0.14, chain: true, recoverAt: 0.20, end: 0.27,
  },
  atk3: {
    sprite: { first: "windup", until: 0.12, then: "slam" }, lunge: 88, drag: 0.03,
    start: [["sfx", "swing", 0.82]],
    events: [{ at: 0.12, fx: [
      ["sfx", "slam"], ["slash", "cleave"], ["shock", 40, 46],
      ["burst", 38, 4, 14, "#ff6b4a", 120, 280],
    ] }],
    hits: [{ from: 0.12, to: 0.24, reach: 70, zTol: 30, mult: 1.62, kbX: 155, launch: 175, heavy: true, hitStop: 0.105, shake: 6, mpGain: 8 }],
    cancelAt: 0.22, recoverAt: 0.28, end: 0.36,
  },

  // ---- 雷鸣拳皇 4段极速连拳
  str_atk1: {
    sprite: "atk1", lunge: 62, drag: 0.02,
    start: [["sfx", "punch", 1.1], ["slash", "jab", 0.14]],
    hits: [{ from: 0.03, to: 0.12, reach: 48, zTol: 28, mult: 0.88, kbX: 36, juggleLift: 165, hitStop: 0.038, mpGain: 5 }],
    cancelAt: 0.08, chain: true, recoverAt: 0.13, end: 0.18,
  },
  str_atk2: {
    sprite: "atk2", lunge: 72, drag: 0.02,
    start: [["sfx", "punch", 1.24], ["slash", "hook", 0.16]],
    hits: [{ from: 0.04, to: 0.13, reach: 50, zTol: 28, mult: 0.98, kbX: 40, juggleLift: 175, hitStop: 0.042, mpGain: 5 }],
    cancelAt: 0.09, chain: true, recoverAt: 0.15, end: 0.20,
  },
  str_atk3: {
    sprite: "windup", lunge: 80, drag: 0.02,
    start: [["sfx", "punch", 0.95], ["slash", "thunderKick"]],
    hits: [{ from: 0.04, to: 0.15, reach: 58, zTol: 28, mult: 1.15, kbX: 52, juggleLift: 180, hitStop: 0.048, mpGain: 6 }],
    cancelAt: 0.11, chain: true, recoverAt: 0.17, end: 0.23,
  },
  str_atk4: {
    sprite: "slam", lunge: 102, drag: 0.03,
    start: [["sfx", "slam"], ["slash", "straight", 0.24], ["shock", 36, 48], ["burst", 36, 24, 16, "#5cc8ff", 140, 220]],
    hits: [{ from: 0.04, to: 0.18, reach: 64, zTol: 30, mult: 1.56, kbX: 165, launch: 185, heavy: true, hitStop: 0.09, shake: 5.5, mpGain: 8 }],
    cancelAt: 0.16, recoverAt: 0.22, end: 0.30,
  },

  // ---- 绯影枪侠 双枪连射，第三下跪姿重射。Every step recoils: the ranger never has to close in
  rng_atk1: {
    sprite: "atk1", lunge: -16, drag: 0.03,
    start: [
      ["sfx", "gunshot", false],
      ["projectile", "bullet", { mult: 0.9, kbX: 44, juggleLift: 155, hitStop: 0.03, mpGain: 5 }],
    ],
    hits: [{ from: 0.02, to: 0.10, reach: 40, zTol: 26, mult: 0.2, kbX: 50, hitStop: 0.035, mpGain: 4 }],
    cancelAt: 0.10, chain: true, recoverAt: 0.15, end: 0.21,
  },
  rng_atk2: {
    sprite: "atk2", lunge: -20, drag: 0.03,
    start: [
      ["sfx", "gunshot", false],
      ["projectile", "bullet", { mult: 0.77, kbX: 44, juggleLift: 160, hitStop: 0.03, mpGain: 4 }],
    ],
    events: [{ at: 0.06, fx: [
      ["sfx", "gunshot", false],
      ["projectile", "bullet", { mult: 0.77, kbX: 48, juggleLift: 160, hitStop: 0.03, mpGain: 3 }],
    ] }],
    cancelAt: 0.13, chain: true, recoverAt: 0.18, end: 0.24,
  },
  rng_atk3: {
    sprite: "slam", lunge: -40, drag: 0.03,
    start: [
      ["sfx", "gunshot", true],
      ["projectile", "bullet", { mult: 0.8, kbX: 165, launch: 165, heavy: true, hitStop: 0.065, shake: 4.5, mpGain: 7 }],
    ],
    cancelAt: 0.16, recoverAt: 0.22, end: 0.29,
  },
};

export const SKILLS = {
  upper: {
    name: "升月斩", short: "升月", icon: "月", desc: "向上挥斩，把敌人挑到空中", cd: 1.8, mp: 8, color: "#ff9b42",
    sprite: "upper", drag: 0.04,
    start: [["push", 95], ["sfx", "launch"], ["slash", "upper"]],
    hits: [{ from: 0.04, to: 0.18, reach: 58, zTol: 28, mult: 1.25, kbX: 52, launch: 245, heavy: false, hitStop: 0.065, shake: 4 }],
    jumpCancelAt: 0.18, // follow the launched target into an air juggle
    cancelAt: 0.20, end: 0.28,
  },
  slam: {
    name: "裂地斩", short: "裂地", icon: "裂", desc: "跃起重砸，震起周围敌人，可破霸体", cd: 4.5, mp: 18, color: "#ff4757",
    sprite: { rise: "windup", fall: "slam" }, armor: true, ghosts: true, steerZ: 35,
    start: [["push", 155], ["leap", 195], ["sfx", "jump"], ["popup", 62, "裂地斩!", "#ff5e6c", 1.1]],
    land: {
      fx: [
        ["stop"], ["sfx", "slam"], ["shake", 8.5], ["touchdown"], ["slash", "cleave"], ["shock", 34, 84],
        ["burst", 34, 6, 26, "#ff3c4d", 160, 320], ["burst", 34, 4, 16, "#ffb84d", 130, 260],
      ],
      hit: { reach: 96, back: 28, zTol: 40, mult: 3.1, kbX: 130, launch: 230, heavy: true, breakArmor: true, hitStop: 0.13, shake: 8.5 },
    },
    end: 0.52,
  },
  dash3: {
    name: "疾风突进", short: "突进", icon: "疾", desc: "向前突进连斩三次，可中途转向", cd: 5.5, mp: 20, color: "#58b8ff",
    sprite: "dash", armor: true, ghosts: true, drag: 0.02,
    dash: { until: 0.44, speed: 255, steerZ: 45, trail: { chance: 0.6, fx: ["burst", -10, 24, 2, "#ff4757", 55, 80] } },
    start: [["sfx", "swing", 1.25], ["slash", "dash"], ["popup", 62, "疾风突进!", "#66d9ff", 1.05]],
    events: [
      { at: 0.15, fx: [["rehit"], ["turn"], ["sfx", "swing", 1.22], ["slash", "dash"]] },
      { at: 0.30, fx: [["rehit"], ["turn"], ["sfx", "swing", 1.34], ["slash", "cleave"]] },
    ],
    hits: [
      { from: 0, to: 0.44, reach: 62, back: 16, zTol: 28, mult: 0.95, kbX: 80, hitStop: 0.035 },
      { from: 0.30, to: 0.44, reach: 62, back: 16, zTol: 28, mult: 1.35, kbX: 140, launch: 190, heavy: true, hitStop: 0.075 },
    ],
    end: 0.52,
  },
  awaken: {
    name: "血潮剑柱", short: "觉醒", icon: "觉", desc: "血色剑柱自前方依次喷发", cd: 12.0, mp: 35, color: "#d645ff",
    sprite: { first: "windup", until: 0.20, then: "upper" }, armor: true, invuln: 0.85, drag: 0,
    start: [["stop"], ["dim", 0.65], ["sfx", "awaken"], ["shake", 6], ["popup", 68, "血潮剑柱!!", "#ff66ff", 1.3]],
    chargeUntil: 0.18,
    events: [{ at: 0.18, fx: [["sfx", "slam"], ["shake", 10], ["flash", 0.2], ["pillars"]] }],
    end: 0.72,
  },

  // ---- weapon arts
  fire_wave: {
    name: "炎刃剑气", short: "炎刃", icon: "炎", cd: 6, mp: 22, color: "#ff8c2e", desc: "放出三道贯穿的火焰剑气，附带灼烧",
    sprite: { cycle: ["windup", "slam"], every: 0.07 }, armor: true, drag: 0.02,
    start: [["popup", 62, "炎刃剑气!", "#ffb35c", 1.1]],
    events: [
      { at: 0.12, fx: [["sfx", "swing", 0.9], ["slash", "upper"], ["projectile", "fireWave", { mult: 0.9, kbX: 60, hitStop: 0.03, status: { burn: 3 } }]] },
      { at: 0.26, fx: [["sfx", "swing", 1.0], ["slash", "upper"], ["projectile", "fireWave", { mult: 0.9, kbX: 60, hitStop: 0.03, status: { burn: 3 } }]] },
      { at: 0.42, fx: [["sfx", "slam"], ["slash", "upper"], ["shake", 5], ["projectile", "fireWave", { mult: 1.3, kbX: 150, launch: 170, heavy: true, hitStop: 0.06, status: { burn: 3 } }]] },
    ],
    end: 0.62,
  },

  // ---- 雷鸣拳皇 专属技能
  str_upper: {
    name: "升龙勾拳", short: "升龙", icon: "升", desc: "爆发腾空勾拳，超高挑空接浮空连打", cd: 1.5, mp: 7, color: "#ffd347",
    sprite: "upper", drag: 0.04,
    start: [["push", 90], ["leap", 155], ["sfx", "launch"], ["slash", "dragon", 0.36], ["burst", 8, 4, 10, "#ffd347", 90, -160]],
    hits: [{ from: 0.04, to: 0.18, reach: 56, zTol: 28, mult: 1.25, kbX: 48, launch: 265, hitStop: 0.065, shake: 4 }],
    jumpCancelAt: 0.16, cancelAt: 0.19, end: 0.30,
  },
  str_inch: {
    name: "崩雷寸拳", short: "寸拳", icon: "寸", desc: "霸体瞬步寸拳重击，可破霸体并震飞", cd: 4.0, mp: 16, color: "#4aa3ff",
    sprite: { first: "idle1", until: 0.07, then: "slam" }, armor: true, ghosts: true, drag: 0.015,
    start: [["push", 230], ["slash", "gather", 0.09], ["sfx", "punch", 0.8], ["popup", 62, "崩雷寸拳!", "#66d9ff", 1.1]],
    events: [{ at: 0.09, fx: [
      ["sfx", "slam"], ["shake", 8.5], ["slash", "inchBlast", 0.32], ["shock", 38, 76],
      ["burst", 38, 24, 24, "#5cc8ff", 170, 180], ["burst", 38, 24, 16, "#ffd347", 145, 160],
    ] }],
    hits: [{ from: 0.09, to: 0.22, reach: 96, back: 18, zTol: 36, mult: 3.2, kbX: 195, launch: 215, heavy: true, breakArmor: true, hitStop: 0.125, shake: 8.5 }],
    end: 0.42,
  },
  str_kick: {
    name: "旋风飞踢", short: "飞踢", icon: "踢", desc: "霸体腾空飞踢穿怪，多段连击击飞", cd: 4.8, mp: 18, color: "#5ef2c8",
    sprite: { cycle: ["dash", "windup"], every: 0.07 }, spin: 0.07, armor: true, ghosts: true, drag: 0.02,
    dash: { until: 0.42, speed: 275, steerZ: 50, trail: { chance: 0.65, fx: ["burst", -10, 24, 2, "#5ef2c8", 55, 80] } },
    start: [["sfx", "punch", 1.2], ["slash", "cyclone", 0.46], ["popup", 62, "旋风飞踢!", "#7ef7d6", 1.05]],
    events: [
      { at: 0.14, fx: [["rehit"], ["turn"], ["sfx", "punch", 1.3]] },
      { at: 0.28, fx: [["rehit"], ["turn"], ["sfx", "slam"], ["slash", "kickBurst", 0.24]] },
    ],
    hits: [
      { from: 0, to: 0.42, reach: 60, back: 16, zTol: 28, mult: 1.15, kbX: 75, hitStop: 0.032 },
      { from: 0.28, to: 0.42, reach: 62, back: 16, zTol: 28, mult: 1.7, kbX: 145, launch: 195, heavy: true, hitStop: 0.075 },
    ],
    end: 0.50,
  },
  str_bolt: {
    name: "雷光波动拳", short: "雷波", icon: "波", desc: "连续轰出三道贯穿雷电冲击波并减速", cd: 5.5, mp: 20, color: "#5cc8ff",
    sprite: { cycle: ["atk1", "slam"], every: 0.07 }, armor: true, drag: 0.02,
    start: [["popup", 62, "雷光波动拳!", "#80e0ff", 1.1]],
    events: [
      { at: 0.10, fx: [["sfx", "punch", 1.0], ["slash", "palm"], ["projectile", "thunderWave", { mult: 1.15, kbX: 60, hitStop: 0.03, status: { slow: 3 } }]] },
      { at: 0.24, fx: [["sfx", "punch", 1.1], ["slash", "palm"], ["projectile", "thunderWave", { mult: 1.15, kbX: 60, hitStop: 0.03, status: { slow: 3 } }]] },
      { at: 0.38, fx: [["sfx", "slam"], ["slash", "straight", 0.24], ["shake", 5], ["projectile", "thunderWave", { mult: 1.7, kbX: 150, launch: 175, heavy: true, hitStop: 0.06, status: { slow: 3 } }]] },
    ],
    end: 0.58,
  },
  str_awaken: {
    name: "雷鸣极意", short: "雷极", icon: "雷", desc: "钴蓝雷霆光柱连环轰击前方战区", cd: 11.5, mp: 34, color: "#ffcf40",
    sprite: { first: "windup", until: 0.18, then: "upper" }, armor: true, invuln: 0.85, drag: 0,
    start: [["stop"], ["dim", 0.65], ["sfx", "awaken"], ["shake", 6], ["slash", "aura", 0.7], ["popup", 68, "雷鸣极意!!", "#7ce2ff", 1.3]],
    chargeUntil: 0.18,
    events: [{ at: 0.18, fx: [["sfx", "slam"], ["shake", 10], ["flash", 0.08], ["pillars"]] }],
    end: 0.70,
  },

  // ---- 绯影枪侠 专属技能
  rng_lift: {
    name: "挑空弹", short: "挑空", icon: "挑", desc: "开出一发穿透弹，把整条线上的敌人打上天，可跳起追射", cd: 2.0, mp: 8, color: "#ff9b42",
    sprite: "atk1", drag: 0.03,
    start: [["push", -50], ["sfx", "launch"]],
    events: [{ at: 0.05, fx: [["sfx", "gunshot", true], ["shake", 3], ["projectile", "pierceBullet", { mult: 1.2, kbX: 40, launch: 245, hitStop: 0.05 }]] }],
    jumpCancelAt: 0.18, cancelAt: 0.20, end: 0.30,
  },
  rng_pierce: {
    name: "穿甲连射", short: "穿甲", icon: "穿", desc: "跪姿连发三枚高伤贯穿穿甲弹，击穿整条直线", cd: 4.2, mp: 16, color: "#ffd347",
    sprite: "slam", armor: true, drag: 0.04,
    start: [["push", -32], ["popup", 62, "穿甲连射!", "#ffd347", 1.1]],
    events: [
      { at: 0.06, fx: [["sfx", "gunshot", true], ["shake", 3], ["projectile", "pierceBullet", { mult: 1.05, kbX: 90, heavy: true, hitStop: 0.04 }]] },
      { at: 0.18, fx: [["sfx", "gunshot", true], ["shake", 3], ["projectile", "pierceBullet", { mult: 1.05, kbX: 90, heavy: true, hitStop: 0.04 }]] },
      { at: 0.30, fx: [["sfx", "gunshot", true], ["shake", 5], ["projectile", "pierceBullet", { mult: 1.4, kbX: 140, launch: 165, heavy: true, breakArmor: true, hitStop: 0.06 }]] },
    ],
    end: 0.44,
  },
  rng_wild: {
    name: "移动乱射", short: "乱射", icon: "乱", desc: "霸体高速滑步同时向前后双侧倾泻弹雨", cd: 5.2, mp: 20, color: "#ff5e8a",
    sprite: "dash", spin: 0.1, armor: true, ghosts: true, drag: 0.02,
    dash: { until: 0.54, speed: 178, steerZ: 60, trail: { chance: 0.5, fx: ["burst", 0, 26, 2, "#ff5e8a", 60, 80] } },
    start: [["popup", 62, "移动乱射!", "#ff80aa", 1.05]],
    events: [0.04, 0.14, 0.24, 0.34, 0.44].map((at) => ({
      at,
      fx: [
        ["sfx", "gunshot", false],
        ["slash", "gunDance"],
        ["projectile", "bullet", { mult: 0.82, kbX: 48, hitStop: 0.02 }],
        ["backProjectile", "bullet", { mult: 0.72, kbX: 48, hitStop: 0.02 }],
      ],
    })),
    end: 0.60,
  },
  rng_fan: {
    name: "炽炎弹幕", short: "炎弹", icon: "炎", desc: "连发灼烧穿甲弹幕，引燃沿途全部敌人", cd: 5.6, mp: 20, color: "#ff8c2e",
    sprite: { cycle: ["atk2", "slam"], every: 0.08 }, armor: true, drag: 0.03,
    start: [["popup", 62, "炽炎弹幕!", "#ffb35c", 1.1]],
    events: [0.06, 0.16, 0.26, 0.36].map((at, idx) => ({
      at,
      fx: [
        ["sfx", "gunshot", idx === 3],
        ["shake", idx === 3 ? 5 : 2],
        ["projectile", "fireBullet", { mult: idx === 3 ? 1.2 : 0.8, kbX: idx === 3 ? 140 : 60, launch: idx === 3 ? 155 : 0, heavy: idx === 3, hitStop: idx === 3 ? 0.05 : 0.025, status: { burn: 3 } }],
      ],
    })),
    end: 0.52,
  },
  rng_awaken: {
    name: "绯红死亡左轮", short: "死轮", icon: "暴", desc: "无敌，双枪向前后两侧连开六轮，之后 5 秒移速射速提升", cd: 12.0, mp: 35, color: "#d66bff",
    sprite: "dash", spin: 0.1, armor: true, invuln: 0.92, drag: 0,
    start: [["stop"], ["dim", 0.65], ["sfx", "awaken"], ["shake", 6], ["slash", "drum", 0.84], ["popup", 68, "绯红死亡左轮!!", "#ff80ff", 1.3]],
    events: [...[0.14, 0.24, 0.34, 0.44, 0.54, 0.64].map((at, idx) => ({
      at,
      fx: [
        ["sfx", "gunshot", true],
        ["shake", 4],
        ["projectile", "pierceBullet", { mult: 0.9, kbX: 65, launch: idx === 5 ? 180 : 90, heavy: true, hitStop: 0.03 }],
        ["backProjectile", "pierceBullet", { mult: 0.85, kbX: 65, launch: idx === 5 ? 180 : 90, heavy: true, hitStop: 0.03 }],
      ],
    })), { at: 0.8, fx: [["buff", "haste", 5], ["popup", 62, "疾射!", "#ff8ae0", 1.1]] }],
    end: 0.82,
  },

  // ---- relic skills, swordsman
  whirl: {
    name: "旋风斩", short: "旋风", icon: "旋", cd: 5, mp: 18, color: "#c9c2d6", desc: "原地旋斩三圈，把周围敌人卷到身边",
    sprite: { cycle: ["atk1", "atk2"], every: 0.05 }, spin: 0.05, armor: true, drag: 0,
    start: [["popup", 62, "旋风斩!", "#e8e2f4", 1.0]],
    events: [
      { at: 0.06, fx: [["sfx", "swing", 1.1], ["slash", "whirl"]] },
      { at: 0.24, fx: [["rehit"], ["sfx", "swing", 1.2], ["slash", "whirl"]] },
      { at: 0.42, fx: [["rehit"], ["sfx", "swing", 0.8], ["slash", "whirl"]] },
    ],
    hits: [
      { from: 0.06, to: 0.36, radial: true, reach: 66, back: 66, zTol: 38, mult: 0.55, pull: 130, juggleLift: 90, hitStop: 0.03 },
      { from: 0.42, to: 0.54, radial: true, reach: 66, back: 66, zTol: 38, mult: 0.95, kbX: 90, launch: 170, heavy: true, hitStop: 0.07 },
    ],
    end: 0.62,
  },
  summon_bones: {
    name: "骸骨召唤", short: "召唤", icon: "骨", cd: 14, mp: 25, color: "#58d5ff", desc: "召来骷髅助战 8 秒，并替你吸引敌人",
    sprite: "upper", drag: 0,
    start: [["sfx", "awaken"], ["popup", 62, "骸骨召唤!", "#9ae6ff", 1.0]],
    events: [{ at: 0.22, fx: [["summon"], ["shock", 34, 40]] }],
    end: 0.42,
  },
  thorn_burst: {
    name: "荆棘突刺", short: "荆棘", icon: "棘", cd: 7, mp: 20, color: "#8fe08a", desc: "地刺向前依次爆发，挑空并减速 3 秒",
    sprite: { first: "windup", until: 0.12, then: "slam" }, drag: 0,
    start: [["popup", 62, "荆棘突刺!", "#a8efa3", 1.0]],
    events: [50, 100, 150].map((dx, i) => (
      { at: 0.12 + i * 0.1, fx: [["sfx", "breakProp"], ["eruption", dx, { mult: 2.0, kbX: 20, launch: 165, hitStop: 0.03, status: { slow: 3 } }]] }
    )),
    end: 0.48,
  },
  blood_oath: {
    name: "血誓", short: "血誓", icon: "血", cd: 16, mp: 20, color: "#ff4757", desc: "6 秒内，造成伤害的 12% 转为生命",
    sprite: "upper", drag: 0,
    start: [["sfx", "awaken"], ["buff", "lifesteal", 6], ["popup", 62, "血誓!", "#ff5e6c", 1.0], ["burst", 0, 30, 24, "#ff2e4c", 110, -80]],
    end: 0.32,
  },
  shadow_step: {
    name: "影袭", short: "影袭", icon: "影", cd: 6, mp: 15, color: "#b48cff", desc: "闪到最近敌人的背后并斩击",
    sprite: { first: "dash", until: 0.10, then: "atk2" }, invuln: 0.3, drag: 0,
    start: [["sfx", "swing", 1.4]],
    events: [
      { at: 0.08, fx: [["blink", 230]] },
      { at: 0.12, fx: [["sfx", "swing", 1.0], ["slash", "atk2"]] },
    ],
    hits: [{ from: 0.12, to: 0.24, reach: 60, zTol: 28, mult: 1.7, kbX: 90, heavy: true, hitStop: 0.08 }],
    cancelAt: 0.26, end: 0.36,
  },
  stone_skin: {
    name: "石像化", short: "石像", icon: "石", cd: 15, mp: 18, color: "#ffcf40", desc: "3 秒内不会被打断，受到伤害 -40%",
    sprite: "windup", drag: 0,
    start: [["sfx", "slam"], ["buff", "stone", 3], ["shock", 0, 50], ["popup", 62, "石像化!", "#ffd347", 1.0]],
    end: 0.28,
  },

  // ---- relic skills, striker: point-blank lightning
  str_quake: {
    name: "震雷踏", short: "震踏", icon: "震", cd: 5, mp: 18, color: "#5cc8ff", desc: "重踏地面，雷电把周围敌人一起震上天，可跳起追打",
    sprite: { first: "windup", until: 0.14, then: "slam" }, armor: true, drag: 0,
    start: [["sfx", "punch", 0.8], ["slash", "gather", 0.14], ["popup", 62, "震雷踏!", "#80e0ff", 1.0]],
    events: [{ at: 0.14, fx: [["sfx", "slam"], ["shake", 7], ["shock", 0, 84], ["slash", "thunderWhirl", 0.24], ["burst", 0, 6, 24, "#5cc8ff", 170, 280]] }],
    hits: [{ from: 0.14, to: 0.24, radial: true, reach: 78, back: 78, zTol: 40, mult: 2.0, kbX: 30, launch: 235, heavy: true, hitStop: 0.09, shake: 7 }],
    jumpCancelAt: 0.26, end: 0.46,
  },
  str_roar: {
    name: "雷鸣战吼", short: "战吼", icon: "吼", cd: 14, mp: 25, color: "#ffd347", desc: "吼声推开周围敌人，6 秒内移速和攻速提升",
    sprite: "upper", armor: true, drag: 0,
    start: [["sfx", "awaken"], ["slash", "aura", 0.4], ["popup", 62, "雷鸣战吼!", "#ffd347", 1.1]],
    events: [{ at: 0.12, fx: [["buff", "haste", 6], ["shock", 0, 90], ["shake", 6]] }],
    hits: [{ from: 0.12, to: 0.24, radial: true, reach: 86, back: 86, zTol: 42, mult: 0.7, kbX: 230, heavy: true, hitStop: 0.06 }],
    end: 0.40,
  },
  str_fissure: {
    name: "裂地雷", short: "裂雷", icon: "地", cd: 7, mp: 20, color: "#8fe0ff", desc: "拳砸地面，落雷从身边向两侧炸开，挑空并减速 3 秒",
    sprite: { first: "windup", until: 0.12, then: "slam" }, armor: true, drag: 0,
    start: [["popup", 62, "裂地雷!", "#8fe0ff", 1.0]],
    events: [40, 90].map((dx, i) => ({ at: 0.12 + i * 0.12, fx: [["sfx", "slam"], ["shake", 4], ...[dx, -dx].flatMap((side) => [
      ["burst", side, 8, 14, "#5cc8ff", 130, 260],
      ["eruption", side, { mult: 1.8, kbX: 25, launch: 175, hitStop: 0.03, status: { slow: 3 } }],
    ])] })),
    end: 0.46,
  },
  str_drain: {
    name: "噬血连打", short: "噬血", icon: "噬", cd: 14, mp: 20, color: "#ff4757", desc: "贴身连打五拳，4 秒内伤害的 12% 转为生命",
    sprite: { cycle: ["atk1", "atk2"], every: 0.08 }, armor: true, drag: 0.02,
    start: [["buff", "lifesteal", 4], ["push", 90], ["slash", "jab", 0.14], ["sfx", "punch", 1.1], ["popup", 62, "噬血连打!", "#ff5e6c", 1.0]],
    events: [0.08, 0.16, 0.24, 0.32].map((at, i) => ({ at, fx: [
      ["rehit"], ["sfx", "punch", 1.2 + i * 0.08], ["slash", i === 3 ? "straight" : i % 2 ? "jab" : "hook", i === 3 ? 0.24 : 0.14], ["burst", 36, 28, 4, "#ff2e4c", 90, 80],
    ] })),
    hits: [
      { from: 0.02, to: 0.32, reach: 56, zTol: 28, mult: 0.45, kbX: 14, juggleLift: 150, hitStop: 0.025 },
      { from: 0.32, to: 0.42, reach: 62, zTol: 30, mult: 1.1, kbX: 150, launch: 170, heavy: true, hitStop: 0.08 },
    ],
    end: 0.50,
  },
  str_flash: {
    name: "雷闪升拳", short: "雷闪", icon: "闪", cd: 6, mp: 15, color: "#9be0ff", desc: "化作闪电绕到敌人背后，一拳打上天，可跳起追打",
    sprite: { first: "dash", until: 0.10, then: "upper" }, invuln: 0.3, drag: 0,
    start: [["sfx", "punch", 1.4], ["slash", "step", 0.16]],
    events: [
      { at: 0.08, fx: [["blink", 230]] },
      { at: 0.12, fx: [["sfx", "launch"], ["slash", "dragon", 0.32]] },
    ],
    hits: [{ from: 0.12, to: 0.24, reach: 58, zTol: 28, mult: 1.6, kbX: 35, launch: 260, heavy: true, hitStop: 0.07 }],
    jumpCancelAt: 0.24, cancelAt: 0.28, end: 0.38,
  },
  str_guard: {
    name: "金刚震", short: "金刚", icon: "刚", cd: 15, mp: 18, color: "#ffcf40", desc: "震退身边敌人，可破霸体；2.5 秒内不会被打断，受到伤害 -40%",
    sprite: "windup", armor: true, drag: 0,
    start: [["buff", "stone", 2.5], ["sfx", "slam"], ["shake", 5], ["shock", 0, 66], ["popup", 62, "金刚震!", "#ffd347", 1.0]],
    hits: [{ from: 0.04, to: 0.16, radial: true, reach: 62, back: 62, zTol: 36, mult: 1.2, kbX: 170, heavy: true, breakArmor: true, hitStop: 0.07 }],
    end: 0.30,
  },

  // ---- relic skills, ranger: all of them work from a distance and none moves towards an enemy
  rng_scatter: {
    name: "散射弹幕", short: "散射", icon: "散", cd: 5, mp: 18, color: "#ffd347", desc: "扇形散射五发子弹，覆盖前方各条路线，离得越近中得越多",
    sprite: "atk1", drag: 0.03,
    start: [["popup", 62, "散射弹幕!", "#ffd347", 1.0]],
    events: [{ at: 0.10, fx: [
      ["sfx", "gunshot", true], ["shake", 5], ["push", -120],
      ...[0, -0.16, 0.16, -0.32, 0.32].map((slope) => ["projectile", "bullet", { mult: 0.5, slope, kbX: 150, heavy: true, hitStop: 0.03 }]),
    ] }],
    end: 0.40,
  },
  rng_bones: {
    name: "骸骨枪手", short: "骨枪", icon: "骨", cd: 14, mp: 25, color: "#58d5ff", desc: "召来骷髅枪手助战 8 秒，隔着距离开枪，并替你吸引敌人",
    sprite: "atk1", drag: 0,
    start: [["sfx", "awaken"], ["popup", 62, "骸骨枪手!", "#9ae6ff", 1.0]],
    events: [{ at: 0.22, fx: [["summon", true], ["shock", 34, 40]] }],
    end: 0.42,
  },
  rng_thorns: {
    name: "荆棘榴弹", short: "棘弹", icon: "棘", cd: 7, mp: 20, color: "#8fe08a", desc: "在前方最近的敌人脚下炸开荆棘，挑空并减速 3 秒",
    sprite: "slam", drag: 0,
    start: [["sfx", "gunshot", true], ["popup", 62, "荆棘榴弹!", "#a8efa3", 1.0]],
    events: [0, -46, 46].map((offset, i) => (
      { at: 0.16 + i * 0.08, fx: [["sfx", "breakProp"], ["bombard", 260, offset, { mult: 2.0, kbX: 20, launch: 165, hitStop: 0.03, pal: THORN, status: { slow: 3 } }]] }
    )),
    end: 0.44,
  },
  rng_drain: {
    name: "饮血狙击", short: "饮血", icon: "血", cd: 14, mp: 20, color: "#ff4757", desc: "一发高伤穿透弹，可破霸体；4 秒内伤害的 12% 转为生命",
    sprite: "slam", armor: true, drag: 0,
    start: [["sfx", "launch"], ["buff", "lifesteal", 4], ["popup", 62, "饮血狙击!", "#ff5e6c", 1.0], ["burst", 0, 30, 18, "#ff2e4c", 110, -80]],
    events: [{ at: 0.20, fx: [
      ["sfx", "gunshot", true], ["shake", 7], ["push", -90],
      ["projectile", "pierceBullet", { mult: 2.4, kbX: 150, heavy: true, breakArmor: true, hitStop: 0.10 }],
    ] }],
    end: 0.44,
  },
  rng_retreat: {
    name: "影退射击", short: "影退", icon: "影", cd: 6, mp: 15, color: "#b48cff", desc: "瞬间退离最近的敌人，落地连开两枪",
    sprite: { first: "jump", until: 0.10, then: "slam" }, invuln: 0.3, drag: 0,
    start: [["sfx", "swing", 1.4]],
    events: [
      { at: 0.08, fx: [["retreat", 130], ["slash", "violetWhirl"]] },
      { at: 0.16, fx: [["sfx", "gunshot", true], ["projectile", "pierceBullet", { mult: 0.8, kbX: 60, heavy: true, hitStop: 0.04 }]] },
      { at: 0.26, fx: [["sfx", "gunshot", true], ["shake", 4], ["projectile", "pierceBullet", { mult: 0.9, kbX: 130, heavy: true, hitStop: 0.05 }]] },
    ],
    cancelAt: 0.32, end: 0.40,
  },
  rng_petrify: {
    name: "石化弹", short: "石化", icon: "石", cd: 9, mp: 18, color: "#ffcf40", desc: "沉重的穿透弹，可破霸体，把整条线上的敌人击退并减速 5 秒",
    sprite: "slam", armor: true, drag: 0,
    start: [["sfx", "launch"], ["popup", 62, "石化弹!", "#ffd347", 1.0]],
    events: [{ at: 0.14, fx: [
      ["sfx", "gunshot", true], ["shake", 5], ["push", -70],
      ["projectile", "stoneBullet", { mult: 1.5, kbX: 240, heavy: true, breakArmor: true, hitStop: 0.08, status: { slow: 5 } }],
    ] }],
    end: 0.36,
  },

  // ---- class skills (H)
  swd_rush: {
    name: "血影冲斩", short: "冲斩", icon: "冲", cd: 5, mp: 14, color: "#ff5e6c", desc: "高速冲过敌人身边一刀斩过，可接其他技能",
    sprite: "dash", armor: true, ghosts: true, drag: 0.01,
    dash: { until: 0.20, speed: 420, steerZ: 60, trail: { chance: 0.7, fx: ["burst", -10, 24, 2, "#ff4757", 55, 80] } },
    start: [["sfx", "swing", 1.3], ["slash", "dash", 0.24], ["popup", 62, "血影冲斩!", "#ff5e6c", 1.05]],
    hits: [{ from: 0, to: 0.24, reach: 58, back: 24, zTol: 30, mult: 2.0, kbX: 40, heavy: true, hitStop: 0.08 }],
    cancelAt: 0.26, end: 0.36,
  },
  str_dive: {
    name: "天雷坠", short: "雷坠", icon: "坠", cd: 5.5, mp: 14, color: "#9be0ff", desc: "跃起后带着雷电踏落，震起落点周围的敌人",
    sprite: { rise: "jump", fall: "dash" }, armor: true, ghosts: true, steerZ: 45,
    start: [["push", 170], ["leap", 200], ["sfx", "jump"], ["popup", 62, "天雷坠!", "#9be0ff", 1.05]],
    land: {
      fx: [["stop"], ["sfx", "slam"], ["shake", 7], ["touchdown"], ["slash", "kickBurst", 0.24], ["shock", 14, 74], ["burst", 14, 6, 22, "#5cc8ff", 160, 300]],
      hit: { reach: 72, back: 44, zTol: 38, mult: 2.6, kbX: 45, launch: 200, heavy: true, hitStop: 0.10, shake: 7 },
    },
    end: 0.46,
  },
  rng_rapid: {
    name: "连珠速射", short: "连珠", icon: "连", cd: 5, mp: 14, color: "#ffd347", desc: "双枪轮流速射六发，开火时可以上下走位",
    sprite: { cycle: ["atk1", "atk2"], every: 0.07 }, drag: 0.03, steerZ: 55,
    start: [["popup", 62, "连珠速射!", "#ffd347", 1.0]],
    events: [0.04, 0.11, 0.18, 0.25, 0.32, 0.39].map((at, i) => ({ at, fx: [
      ["sfx", "gunshot", i === 5], ["projectile", "bullet", { mult: i === 5 ? 0.7 : 0.42, kbX: i === 5 ? 120 : 24, juggleLift: 150, heavy: i === 5, hitStop: 0.02 }],
    ] })),
    end: 0.48,
  },

  // ---- second weapon skills (Y) and the newer weapons, swordsman
  swd_sweep: {
    name: "重剑横扫", short: "横扫", icon: "扫", cd: 6, mp: 16, color: "#c9c2d6", desc: "蓄力后抡剑横扫一整圈，震飞周围敌人，可破霸体",
    sprite: { first: "windup", until: 0.16, then: "atk1" }, armor: true, drag: 0.02,
    start: [["sfx", "swing", 0.7], ["popup", 62, "重剑横扫!", "#e8e2f4", 1.0]],
    events: [{ at: 0.16, fx: [["sfx", "slam"], ["shake", 6], ["slash", "whirl", 0.22], ["shock", 0, 60]] }],
    hits: [{ from: 0.16, to: 0.28, radial: true, reach: 76, back: 76, zTol: 40, mult: 2.7, kbX: 210, heavy: true, breakArmor: true, hitStop: 0.11, shake: 7 }],
    end: 0.46,
  },
  swd_stabs: {
    name: "流光连刺", short: "连刺", icon: "刺", cd: 5.5, mp: 16, color: "#9be0ff", desc: "向前连刺六下，刺得比普攻远",
    sprite: { cycle: ["atk1", "dash"], every: 0.06 }, drag: 0.02,
    start: [["push", 60], ["sfx", "swing", 1.4], ["slash", "dash", 0.12], ["popup", 62, "流光连刺!", "#9be0ff", 1.0]],
    events: [0.08, 0.15, 0.22, 0.29, 0.36].map((at, i) => ({ at, fx: [["rehit"], ["sfx", "swing", 1.35 + i * 0.06], ["slash", i === 4 ? "cleave" : "dash", i === 4 ? 0.2 : 0.12]] })),
    hits: [
      { from: 0.02, to: 0.36, reach: 84, zTol: 24, mult: 0.42, kbX: 12, juggleLift: 140, hitStop: 0.02 },
      { from: 0.36, to: 0.46, reach: 88, zTol: 26, mult: 1.4, kbX: 150, heavy: true, hitStop: 0.07 },
    ],
    end: 0.52,
  },
  swd_blaze: {
    name: "焚身烈焰", short: "焚身", icon: "焚", cd: 7, mp: 20, color: "#ff8c2e", desc: "插剑入地，火焰从身边向两侧炸开，附带灼烧",
    sprite: { first: "windup", until: 0.12, then: "slam" }, armor: true, drag: 0,
    start: [["popup", 62, "焚身烈焰!", "#ffb35c", 1.1]],
    events: [38, 84].map((dx, i) => ({ at: 0.12 + i * 0.12, fx: [["sfx", "slam"], ["shake", 5], ...[dx, -dx].flatMap((side) => [
      ["burst", side, 8, 14, "#ff8c2e", 130, 200],
      ["eruption", side, { mult: 2.5, kbX: 40, launch: 150, heavy: true, hitStop: 0.04, pal: FIRE, status: { burn: 3 } }],
    ])] })),
    end: 0.46,
  },
  swd_frost: {
    name: "霜月剑气", short: "霜月", icon: "霜", cd: 5.5, mp: 18, color: "#8fdcff", desc: "放出两道贯穿的寒冰剑气，减速 4 秒",
    sprite: { cycle: ["windup", "slam"], every: 0.10 }, armor: true, drag: 0.02,
    start: [["popup", 62, "霜月剑气!", "#bfefff", 1.05]],
    events: [0.10, 0.30].map((at, i) => ({ at, fx: [["sfx", i ? "slam" : "swing"], ["shake", 2 + i * 3],
      ["projectile", "frostWave", { mult: 1.25 + i * 0.35, kbX: 60 + i * 80, heavy: !!i, hitStop: 0.04, status: { slow: 4 } }]] })),
    end: 0.46,
  },
  swd_icicle: {
    name: "冰棱突起", short: "冰棱", icon: "棱", cd: 7, mp: 20, color: "#bfefff", desc: "冰棱沿地面一路刺出，挑空并减速 4 秒",
    sprite: { first: "windup", until: 0.10, then: "slam" }, drag: 0,
    start: [["popup", 62, "冰棱突起!", "#bfefff", 1.0]],
    events: [45, 95, 145, 195].map((dx, i) => ({ at: 0.10 + i * 0.07, fx: [["sfx", "breakProp"], ["burst", dx, 6, 10, "#bfefff", 110, 260],
      ["eruption", dx, { mult: 2.5, kbX: 15, launch: 175, hitStop: 0.03, pal: FROST, status: { slow: 4 } }]] })),
    end: 0.44,
  },
  swd_bloodmoon: {
    name: "血月旋舞", short: "血月", icon: "舞", cd: 6.5, mp: 22, color: "#ff2e5c", desc: "旋身推进连斩四圈，3 秒内伤害的 12% 转为生命",
    sprite: { cycle: ["atk1", "atk2"], every: 0.05 }, spin: 0.05, armor: true, ghosts: true, drag: 0.02,
    dash: { until: 0.50, speed: 115, steerZ: 60, trail: { chance: 0.6, fx: ["burst", 0, 26, 2, "#ff2e4c", 70, 60] } },
    start: [["buff", "lifesteal", 3], ["sfx", "swing", 1.0], ["slash", "whirl"], ["popup", 62, "血月旋舞!", "#ff5e6c", 1.1]],
    events: [0.14, 0.28, 0.42].map((at, i) => ({ at, fx: [["rehit"], ["sfx", "swing", 1.1 + i * 0.1], ["slash", "whirl"]] })),
    hits: [
      { from: 0.02, to: 0.42, radial: true, reach: 66, back: 66, zTol: 36, mult: 0.75, kbX: 30, juggleLift: 120, hitStop: 0.03 },
      { from: 0.42, to: 0.54, radial: true, reach: 70, back: 70, zTol: 38, mult: 1.4, kbX: 130, launch: 180, heavy: true, hitStop: 0.08 },
    ],
    end: 0.60,
  },
  swd_phantom: {
    name: "鬼影连斩", short: "鬼影", icon: "鬼", cd: 7, mp: 20, color: "#d61f4a", desc: "闪到最近敌人背后，连斩四刀",
    sprite: { cycle: ["dash", "atk2", "atk1"], every: 0.08 }, invuln: 0.4, armor: true, drag: 0,
    start: [["sfx", "swing", 1.5], ["popup", 62, "鬼影连斩!", "#ff5e6c", 1.05]],
    events: [{ at: 0.08, fx: [["blink", 240]] }, ...[0.10, 0.19, 0.28, 0.37].map((at, i) => ({ at, fx: [["rehit"], ["sfx", "swing", 1.2 + i * 0.1], ["slash", ["atk1", "atk2", "air", "cleave"][i]]] }))],
    hits: [
      { from: 0.10, to: 0.37, reach: 62, zTol: 28, mult: 0.7, kbX: 14, juggleLift: 140, hitStop: 0.03 },
      { from: 0.37, to: 0.46, reach: 68, zTol: 30, mult: 1.3, kbX: 150, launch: 170, heavy: true, hitStop: 0.08 },
    ],
    end: 0.54,
  },

  // ---- striker
  str_ram: {
    name: "撼山撞", short: "山撞", icon: "撞", cd: 6, mp: 16, color: "#ffcf40", desc: "霸体肩撞冲出，把敌人撞飞很远，可破霸体",
    sprite: "dash", armor: true, ghosts: true, drag: 0.01,
    dash: { until: 0.20, speed: 340, steerZ: 40, trail: { chance: 0.6, fx: ["burst", -10, 20, 2, "#ffd347", 60, 80] } },
    start: [["sfx", "punch", 0.8], ["slash", "straight", 0.26], ["popup", 62, "撼山撞!", "#ffd347", 1.05]],
    hits: [{ from: 0.02, to: 0.24, reach: 54, back: 18, zTol: 32, mult: 3.3, kbX: 260, heavy: true, breakArmor: true, hitStop: 0.11, shake: 8 }],
    end: 0.40,
  },
  str_moon: {
    name: "连环蹴月", short: "蹴月", icon: "蹴", cd: 6, mp: 16, color: "#5ef2c8", desc: "先踢上天，再腾空连踢三脚",
    sprite: { cycle: ["upper", "windup"], every: 0.09 }, armor: true, drag: 0.03,
    start: [["push", 80], ["leap", 170], ["sfx", "launch"], ["slash", "thunderKick"], ["popup", 62, "连环蹴月!", "#7ef7d6", 1.0]],
    events: [0.12, 0.22, 0.32].map((at, i) => ({ at, fx: [["rehit"], ["sfx", "punch", 1.2 + i * 0.12], ["slash", i === 2 ? "kickBurst" : "thunderKick"]] })),
    hits: [
      { from: 0.02, to: 0.12, reach: 60, zTol: 30, mult: 1.0, kbX: 25, launch: 200, hitStop: 0.04 },
      { from: 0.12, to: 0.32, reach: 62, zTol: 30, mult: 0.85, kbX: 25, juggleLift: 165, maxAir: 110, hitStop: 0.03 },
      { from: 0.32, to: 0.42, reach: 66, zTol: 32, mult: 1.45, kbX: 130, juggleLift: 180, maxAir: 110, heavy: true, hitStop: 0.08 },
    ],
    end: 0.48,
  },
  str_orb: {
    name: "雷球爆轰", short: "雷球", icon: "球", cd: 7, mp: 22, color: "#5cc8ff", desc: "推出一颗缓慢前进的大雷球，沿途反复电击敌人",
    sprite: { first: "windup", until: 0.16, then: "slam" }, armor: true, drag: 0,
    start: [["slash", "gather", 0.16], ["sfx", "launch"], ["popup", 62, "雷球爆轰!", "#80e0ff", 1.1]],
    events: [{ at: 0.16, fx: [["sfx", "slam"], ["shake", 5], ["slash", "palm"], ["projectile", "thunderOrb", { mult: 1.5, kbX: 45, juggleLift: 120, heavy: true, hitStop: 0.03 }]] }],
    end: 0.40,
  },
  str_rend: {
    name: "疾影撕裂", short: "撕裂", icon: "爪", cd: 5, mp: 16, color: "#3fe0b4", desc: "贴地疾冲连抓三次，可中途转向，附带灼烧",
    sprite: { cycle: ["atk1", "dash", "atk2"], every: 0.06 }, armor: true, ghosts: true, drag: 0.02,
    dash: { until: 0.36, speed: 290, steerZ: 60, trail: { chance: 0.6, fx: ["burst", -8, 26, 2, "#3fe0b4", 60, 80] } },
    start: [["sfx", "swing", 1.4], ["slash", "clawCut"], ["popup", 62, "疾影撕裂!", "#7ef7d6", 1.05]],
    events: [0.13, 0.26].map((at, i) => ({ at, fx: [["rehit"], ["turn"], ["sfx", "swing", 1.5 + i * 0.1], ["slash", "clawCut"]] })),
    hits: [{ from: 0, to: 0.40, reach: 58, back: 18, zTol: 30, mult: 1.15, kbX: 60, hitStop: 0.035, status: { burn: 3 } }],
    end: 0.46,
  },
  str_claws: {
    name: "裂风爪波", short: "爪波", icon: "裂", cd: 6, mp: 18, color: "#5ef2c8", desc: "挥出三道扇形散开的爪风，贯穿敌人",
    sprite: { first: "windup", until: 0.10, then: "atk2" }, drag: 0.02,
    start: [["popup", 62, "裂风爪波!", "#7ef7d6", 1.05]],
    events: [{ at: 0.10, fx: [["sfx", "swing", 1.1], ["shake", 4], ["slash", "clawCut"],
      ...[0, -0.22, 0.22].map((slope) => ["projectile", "clawWave", { mult: 0.95, slope, kbX: 70, heavy: true, hitStop: 0.03 }])] }],
    end: 0.38,
  },
  str_burst: {
    name: "蓄力崩拳", short: "崩拳", icon: "崩", cd: 6.5, mp: 22, color: "#ffb62e", desc: "霸体蓄力后轰出一记重拳，伤害极高，可破霸体",
    sprite: { first: "windup", until: 0.36, then: "slam" }, armor: true, drag: 0,
    start: [["stop"], ["slash", "gather", 0.36], ["sfx", "launch"], ["popup", 62, "蓄力崩拳!", "#ffd347", 1.15]],
    chargeUntil: 0.34,
    events: [{ at: 0.36, fx: [["push", 200], ["sfx", "slam"], ["shake", 10], ["slash", "inchBlast", 0.36], ["shock", 44, 90], ["burst", 44, 24, 28, "#ffb62e", 190, 180]] }],
    hits: [{ from: 0.36, to: 0.48, reach: 112, back: 18, zTol: 40, mult: 5.4, kbX: 260, launch: 200, heavy: true, breakArmor: true, hitStop: 0.15, shake: 10 }],
    end: 0.66,
  },
  str_vein: {
    name: "龙脉震", short: "龙脉", icon: "龙", cd: 7, mp: 20, color: "#ffd347", desc: "一拳打入地面，金色震波向前一路炸开并挑空",
    sprite: { first: "windup", until: 0.10, then: "slam" }, armor: true, drag: 0,
    start: [["popup", 62, "龙脉震!", "#ffd347", 1.05]],
    events: [45, 95, 145, 195].map((dx, i) => ({ at: 0.10 + i * 0.07, fx: [["sfx", "slam"], ["shake", 4], ["burst", dx, 6, 12, "#ffb62e", 130, 260],
      ["eruption", dx, { mult: 3.1, kbX: 20, launch: 190, heavy: true, hitStop: 0.04, pal: DRAGON }]] })),
    end: 0.44,
  },

  // ---- ranger
  rng_backstep: {
    name: "后撤连射", short: "撤射", icon: "撤", cd: 5.5, mp: 15, color: "#ff8ae0", desc: "一边向后滑开一边连开三枪，用来拉开距离",
    sprite: { cycle: ["atk1", "atk2"], every: 0.10 }, ghosts: true, drag: 0.02,
    dash: { until: 0.30, speed: -200, steerZ: 60, trail: { chance: 0.5, fx: ["burst", 8, 4, 2, "#ff8ae0", 50, 120] } },
    start: [["sfx", "swing", 1.3], ["popup", 62, "后撤连射!", "#ff8ae0", 1.0]],
    events: [0.05, 0.15, 0.25].map((at, i) => ({ at, fx: [["sfx", "gunshot", i === 2], ["projectile", "bullet", { mult: 0.72 + i * 0.1, kbX: 70 + i * 40, heavy: i === 2, hitStop: 0.03 }]] })),
    cancelAt: 0.34, end: 0.40,
  },
  rng_ring: {
    name: "环形弹幕", short: "环弹", icon: "环", cd: 6, mp: 18, color: "#ff5e8a", desc: "原地转身，向前后两侧各扇形散射三发",
    sprite: "dash", spin: 0.08, armor: true, drag: 0,
    start: [["slash", "gunDance", 0.3], ["popup", 62, "环形弹幕!", "#ff80aa", 1.05]],
    events: [{ at: 0.10, fx: [["sfx", "gunshot", true], ["shake", 5], ...[0, -0.16, 0.16].flatMap((slope) => [
      ["projectile", "bullet", { mult: 0.8, slope, kbX: 110, heavy: true, hitStop: 0.03 }],
      ["backProjectile", "bullet", { mult: 0.8, slope, kbX: 110, heavy: true, hitStop: 0.03 }],
    ])] }],
    end: 0.40,
  },
  rng_molotov: {
    name: "燃烧弹", short: "燃烧", icon: "燃", cd: 7, mp: 20, color: "#ff7a24", desc: "在前方最近的敌人脚下引爆火焰，灼烧范围内敌人 5 秒",
    sprite: "slam", drag: 0,
    start: [["sfx", "launch"], ["popup", 62, "燃烧弹!", "#ffb35c", 1.05]],
    events: [{ at: 0.18, fx: [["sfx", "slam"], ["shake", 6], ["bombard", 280, 0, { mult: 2.7, rx: 56, kbX: 60, launch: 140, heavy: true, hitStop: 0.07, pal: FIRE, blast: true, status: { burn: 5 } }]] }],
    end: 0.42,
  },
  rng_shotgun: {
    name: "震退轰击", short: "震退", icon: "轰", cd: 5, mp: 17, color: "#ffcf5a", desc: "近距离喷出七发弹丸，离得越近中得越多，并轰退敌人",
    sprite: "atk1", armor: true, drag: 0.03,
    start: [["popup", 62, "震退轰击!", "#ffd347", 1.1]],
    events: [{ at: 0.08, fx: [["sfx", "gunshot", true], ["shake", 8], ["push", -150],
      ...[0, -0.08, 0.08, -0.16, 0.16, -0.30, 0.30].map((slope) => ["projectile", "pellet", { mult: 0.5, slope, kbX: 240, heavy: true, hitStop: 0.03 }])] }],
    end: 0.42,
  },
  rng_slug: {
    name: "独头重弹", short: "重弹", icon: "独", cd: 6.5, mp: 18, color: "#ffcf40", desc: "一发贯穿整条线的重弹，可破霸体",
    sprite: "slam", armor: true, drag: 0,
    start: [["sfx", "launch"], ["popup", 62, "独头重弹!", "#ffd347", 1.05]],
    events: [{ at: 0.18, fx: [["sfx", "gunshot", true], ["shake", 7], ["push", -110], ["projectile", "stoneBullet", { mult: 2.7, kbX: 180, launch: 120, heavy: true, breakArmor: true, hitStop: 0.10 }]] }],
    end: 0.42,
  },
  rng_mortar: {
    name: "榴弹齐射", short: "榴弹", icon: "榴", cd: 6.5, mp: 22, color: "#ff8c2e", desc: "三发榴弹依次落在前方最近的敌人周围，范围爆炸",
    sprite: "slam", armor: true, drag: 0,
    start: [["sfx", "gunshot", true], ["popup", 62, "榴弹齐射!", "#ffb35c", 1.1]],
    events: [0, 40, -40].map((offset, i) => ({ at: 0.16 + i * 0.12, fx: [["sfx", "slam"], ["shake", 6],
      ["bombard", 300, offset, { mult: 1.25, rx: 46, kbX: 30, launch: 130, heavy: true, hitStop: 0.04, pal: FIRE, blast: true }]] })),
    end: 0.54,
  },
  rng_cannon: {
    name: "重炮轰击", short: "重炮", icon: "炮", cd: 7, mp: 22, color: "#ffb62e", desc: "一发重炮，命中后爆炸，波及周围敌人，可破霸体",
    sprite: "slam", armor: true, drag: 0,
    start: [["sfx", "launch"], ["popup", 62, "重炮轰击!", "#ffd347", 1.15]],
    events: [{ at: 0.22, fx: [["sfx", "gunshot", true], ["sfx", "slam"], ["shake", 9], ["push", -170], ["projectile", "shell", { mult: 3.0, kbX: 170, launch: 170, heavy: true, breakArmor: true, hitStop: 0.12 }]] }],
    end: 0.48,
  },
};

// Tags every hit owned by a skill, wherever it sits, so skill-damage bonuses can recognise it
for (const sk of Object.values(SKILLS)) {
  const hits = [...(sk.hits || []), sk.land?.hit];
  for (const ev of sk.events || []) for (const [, ...args] of ev.fx) hits.push(args.find((a) => a?.mult));
  for (const hit of hits) if (hit) hit.skill = true;
}

// Hero state name -> action definition
export const ACTIONS = { ...ATTACKS, ...SKILLS };
