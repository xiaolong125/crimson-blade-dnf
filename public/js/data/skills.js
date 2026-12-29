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
      hit: { reach: 96, back: 28, zTol: 40, mult: 2.25, kbX: 130, launch: 230, heavy: true, breakArmor: true, hitStop: 0.13, shake: 8.5 },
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
      { at: 0.12 + i * 0.1, fx: [["sfx", "breakProp"], ["eruption", dx, { mult: 1.3, kbX: 20, launch: 165, hitStop: 0.03, status: { slow: 3 } }]] }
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
