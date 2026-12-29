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

  // ---- 绯影枪侠 双枪连射 + 帅气回旋踢
  rng_atk1: {
    sprite: "atk1", lunge: -16, drag: 0.03,
    start: [
      ["sfx", "gunshot", false],
      ["projectile", "bullet", { mult: 0.96, kbX: 44, juggleLift: 155, hitStop: 0.03, mpGain: 5 }],
    ],
    hits: [{ from: 0.02, to: 0.10, reach: 40, zTol: 26, mult: 0.2, kbX: 50, hitStop: 0.035, mpGain: 4 }],
    cancelAt: 0.10, chain: true, recoverAt: 0.15, end: 0.21,
  },
  rng_atk2: {
    sprite: "atk2", lunge: -20, drag: 0.03,
    start: [
      ["sfx", "gunshot", false],
      ["projectile", "bullet", { mult: 0.86, kbX: 44, juggleLift: 160, hitStop: 0.03, mpGain: 4 }],
    ],
    events: [{ at: 0.06, fx: [
      ["sfx", "gunshot", false],
      ["projectile", "bullet", { mult: 0.86, kbX: 48, juggleLift: 160, hitStop: 0.03, mpGain: 3 }],
    ] }],
    cancelAt: 0.13, chain: true, recoverAt: 0.18, end: 0.24,
  },
  rng_atk3: {
    sprite: "windup", lunge: 58, drag: 0.03,
    start: [["sfx", "punch", 1.2], ["slash", "rangerKick"]],
    hits: [{ from: 0.04, to: 0.18, reach: 60, zTol: 30, mult: 1.0, kbX: 165, launch: 165, heavy: true, hitStop: 0.065, shake: 4.5, mpGain: 7 }],
    cancelAt: 0.16, recoverAt: 0.22, end: 0.29,
  },

  // ---- 星辉魔女 星光弹幕三连施法
  mag_atk1: {
    sprite: "atk1", lunge: -8, drag: 0.03,
    start: [
      ["sfx", "cast", 1.0], ["slash", "castFlash", 0.15],
      ["burst", 30, 40, 6, "#6ee7ff", 70, 50],
      ["projectile", "arcaneBolt", { mult: 0.90, kbX: 44, juggleLift: 155, hitStop: 0.032, mpGain: 5 }],
    ],
    cancelAt: 0.13, chain: true, recoverAt: 0.19, end: 0.26,
  },
  mag_atk2: {
    sprite: "atk2", lunge: -10, drag: 0.03,
    start: [
      ["sfx", "cast", 1.15], ["slash", "castFlash", 0.16],
      ["burst", 32, 40, 8, "#a45cff", 85, 50],
      ["projectile", "arcaneBolt", { mult: 0.62, kbX: 46, juggleLift: 160, hitStop: 0.028, mpGain: 4 }],
    ],
    events: [{ at: 0.08, fx: [
      ["sfx", "cast", 1.28],
      ["projectile", "arcaneBolt", { mult: 0.62, kbX: 52, juggleLift: 160, hitStop: 0.028, mpGain: 4 }],
    ] }],
    cancelAt: 0.16, chain: true, recoverAt: 0.22, end: 0.29,
  },
  mag_atk3: {
    sprite: { first: "windup", until: 0.11, then: "atk2" }, lunge: -14, drag: 0.03,
    start: [["sfx", "cast", 0.9]],
    events: [{ at: 0.11, fx: [
      ["sfx", "launch"], ["slash", "castFlash", 0.20], ["shake", 3.5],
      ["burst", 34, 42, 12, "#ffd347", 110, 60],
      ["projectile", "starOrb", { mult: 1.25, kbX: 120, launch: 175, heavy: true, hitStop: 0.055, mpGain: 8 }],
    ] }],
    cancelAt: 0.22, recoverAt: 0.28, end: 0.36,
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
  rng_slide: {
    name: "滑铲浮空", short: "滑铲", icon: "铲", desc: "贴地高速滑铲，将沿途敌人全部踢飞浮空", cd: 2.0, mp: 8, color: "#ff9b42",
    sprite: "upper", ghosts: true, drag: 0.18, steerZ: 35,
    start: [["push", 245], ["sfx", "swing", 1.35], ["slash", "skid", 0.26], ["burst", -8, 3, 10, "#ff9b42", 75, 180]],
    events: [0.03, 0.08, 0.13, 0.18, 0.23].map((at, i) => ({ at, fx: [["slash", "flames", 0.5], ...(i === 1 ? [["slash", "slideKick", 0.22]] : [])] })),
    hits: [{ from: 0.03, to: 0.24, reach: 56, back: 12, zTol: 28, mult: 1.2, kbX: 68, launch: 240, hitStop: 0.05, shake: 3.5 }],
    jumpCancelAt: 0.20, cancelAt: 0.22, end: 0.32,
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

  // ---- 星辉魔女（法师）专属技能
  mag_ice_spike: {
    name: "冰刺突起", short: "冰刺", icon: "冰", desc: "前方地面突现寒冰尖刺，挑空敌人并减速", cd: 2.0, mp: 10, color: "#6ee7ff",
    sprite: "upper", drag: 0.04,
    start: [
      ["sfx", "cast", 1.35], ["sfx", "breakProp"], ["slash", "iceSpikes", 0.36],
      ["shock", 58, 52], ["burst", 58, 12, 14, "#6ee7ff", 110, 160],
    ],
    hits: [{ from: 0.05, to: 0.20, reach: 108, back: 4, zTol: 32, mult: 1.28, kbX: 46, launch: 245, hitStop: 0.055, shake: 4, status: { slow: 3 } }],
    jumpCancelAt: 0.19, cancelAt: 0.21, end: 0.31,
  },
  mag_fireball: {
    name: "爆裂火球", short: "火球", icon: "火", desc: "蓄力放出炽炎火球，命中范围爆炸并灼烧", cd: 4.0, mp: 18, color: "#ff7836",
    sprite: { first: "windup", until: 0.12, then: "atk2" }, armor: true, drag: 0.02,
    start: [["sfx", "cast", 0.85], ["popup", 62, "爆裂火球!", "#ffb35c", 1.1]],
    events: [{ at: 0.12, fx: [
      ["sfx", "slam"], ["shake", 4.5], ["slash", "castFlash", 0.20],
      ["burst", 32, 38, 14, "#ff7836", 120, 80],
      ["projectile", "fireball", { mult: 2.15, kbX: 115, launch: 175, heavy: true, breakArmor: true, hitStop: 0.065, status: { burn: 3.5 } }],
    ] }],
    end: 0.44,
  },
  mag_frost_ring: {
    name: "极寒冰环", short: "冰环", icon: "霜", desc: "以自身为中心爆发极寒冰环，深度减速周围敌人", cd: 5.0, mp: 20, color: "#58d5ff",
    sprite: { first: "windup", until: 0.10, then: "slam" }, armor: true, drag: 0,
    start: [["stop"], ["sfx", "cast", 1.4], ["popup", 62, "极寒冰环!", "#9ae6ff", 1.1]],
    events: [{ at: 0.10, fx: [
      ["sfx", "breakProp"], ["shake", 5.5], ["slash", "frostRing", 0.42], ["shock", 0, 96],
      ["burst", 0, 18, 22, "#6ee7ff", 150, 120],
    ] }],
    hits: [{ from: 0.10, to: 0.26, radial: true, reach: 104, back: 104, zTol: 48, mult: 2.25, kbX: 95, launch: 135, heavy: true, hitStop: 0.07, status: { slow: 4.5 } }],
    end: 0.44,
  },
  mag_chain_lightning: {
    name: "连锁闪电", short: "雷链", icon: "链", desc: "召唤高能雷弧在最多 4 个目标间连续跳跃打击", cd: 5.5, mp: 24, color: "#ffd347",
    sprite: { first: "windup", until: 0.12, then: "upper" }, armor: true, drag: 0,
    start: [["stop"], ["sfx", "cast", 1.2], ["popup", 62, "连锁闪电!", "#fff0a0", 1.15]],
    events: [
      { at: 0.12, fx: [["sfx", "zap"], ["shake", 5], ["chainLightning", 4, 260, { mult: 1.55, kbX: 65, heavy: true, hitStop: 0.055 }]] },
      { at: 0.28, fx: [["sfx", "zap"], ["shake", 4], ["chainLightning", 4, 260, { mult: 1.15, kbX: 75, launch: 150, hitStop: 0.045 }]] },
    ],
    end: 0.50,
  },
  mag_meteor: {
    name: "陨星坠落", short: "陨星", icon: "陨", desc: "无敌咏唱召唤星界陨石群从天而降轰炸战场", cd: 12.0, mp: 38, color: "#b45cff",
    sprite: { first: "windup", until: 0.22, then: "slam" }, armor: true, invuln: 0.9, drag: 0,
    start: [["stop"], ["dim", 0.65], ["sfx", "awaken"], ["shake", 6], ["slash", "meteorAura", 0.72], ["popup", 68, "陨星坠落!!", "#e2a8ff", 1.3]],
    chargeUntil: 0.20,
    events: [{ at: 0.20, fx: [["sfx", "slam"], ["shake", 10], ["flash", 0.22], ["pillars"]] }],
    end: 0.74,
  },

  // ---- relic skills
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
};

// Tags every hit owned by a skill, wherever it sits, so skill-damage bonuses can recognise it
for (const sk of Object.values(SKILLS)) {
  const hits = [...(sk.hits || []), sk.land?.hit];
  for (const ev of sk.events || []) for (const [, ...args] of ev.fx) hits.push(args.find((a) => a?.mult));
  for (const hit of hits) if (hit) hit.skill = true;
}

// Hero state name -> action definition
export const ACTIONS = { ...ATTACKS, ...SKILLS };
