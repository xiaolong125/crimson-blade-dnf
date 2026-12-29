// Speeds are px/s as [x, z]. `slots` maps input slots to skill ids in skills.js.
export const CLASSES = {
  swordsman: {
    name: "赤鬼刃客",
    sprites: "swordsman",
    hp: 260, mp: 120, atk: 26,
    walk: [112, 68], run: [168, 88],
    airWalk: 124, airRun: 168,
    combo: ["atk1", "atk2", "atk3"],
    air: {
      maxSwings: 3, dur: 0.20, slashes: ["air", "atk2", "air"],
      hit: { from: 0.04, to: 0.18, reach: 56, zTol: 26, mult: 1.05, kbX: 75, juggleLift: 165, hitStop: 0.05, mpGain: 4 },
    },
    slots: { launcher: "upper", weapon: "slam", relic: "dash3", awaken: "awaken" },
  },
};
