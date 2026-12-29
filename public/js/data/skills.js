// Every attack and skill is data; hero.js only knows how to play a timeline.
//
//   sprite     name | { first, until, then } by time | { rise, fall } by vertical speed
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
    name: "上挑斩", icon: "挑", cd: 1.8, mp: 8, color: "#ff9b42",
    sprite: "upper", drag: 0.04,
    start: [["push", 95], ["sfx", "launch"], ["slash", "upper"]],
    hits: [{ from: 0.04, to: 0.18, reach: 58, zTol: 28, mult: 1.25, kbX: 52, launch: 245, heavy: false, hitStop: 0.065, shake: 4 }],
    jumpCancelAt: 0.18, // follow the launched target into an air juggle
    cancelAt: 0.20, end: 0.28,
  },
  slam: {
    name: "崩山击", icon: "崩", cd: 4.5, mp: 18, color: "#ff4757",
    sprite: { rise: "windup", fall: "slam" }, armor: true, ghosts: true, steerZ: 35,
    start: [["push", 155], ["leap", 195], ["sfx", "jump"], ["popup", 62, "崩山击!", "#ff5e6c", 1.1]],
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
    name: "三段斩", icon: "突", cd: 5.5, mp: 20, color: "#58b8ff",
    sprite: "dash", armor: true, ghosts: true, drag: 0.02,
    dash: { until: 0.44, speed: 255, steerZ: 45, trail: { chance: 0.6, fx: ["burst", -10, 24, 2, "#ff4757", 55, 80] } },
    start: [["sfx", "swing", 1.25], ["slash", "dash"], ["popup", 62, "疾风三段斩!", "#66d9ff", 1.05]],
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
    name: "血气怒涛", icon: "觉", cd: 12.0, mp: 35, color: "#d645ff",
    sprite: { first: "windup", until: 0.20, then: "upper" }, armor: true, invuln: 0.85, drag: 0,
    start: [["stop"], ["dim", 0.65], ["sfx", "awaken"], ["shake", 6], ["popup", 68, "血气怒涛!!", "#ff66ff", 1.3]],
    chargeUntil: 0.18,
    events: [{ at: 0.18, fx: [["sfx", "slam"], ["shake", 10], ["flash", 0.2], ["pillars", 5]] }],
    end: 0.72,
  },
};

// Hero state name -> action definition
export const ACTIONS = { ...ATTACKS, ...SKILLS };
