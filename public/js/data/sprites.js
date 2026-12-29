// Sprite sizes and foot anchors (ax/ay). Files live at assets/<group>/<name>.png
export const SPRITES = {
  scene: {
    plate: { w: 480, h: 270 },
  },
  swordsman: {
    idle0: { w: 68, h: 84, ax: 30.5, ay: 83.0 },
    idle1: { w: 68, h: 83, ax: 30.5, ay: 82.0 },
    run0: { w: 76, h: 72, ax: 40.5, ay: 71.0 },
    run1: { w: 76, h: 76, ax: 41.5, ay: 75.0 },
    run2: { w: 76, h: 72, ax: 40.0, ay: 71.0 },
    run3: { w: 76, h: 76, ax: 41.5, ay: 75.0 },
    jump: { w: 60, h: 77, ax: 27.5, ay: 76.0 },
    hurt: { w: 58, h: 76, ax: 29.0, ay: 75.0 },
    atk1: { w: 83, h: 72, ax: 29.5, ay: 71.0 },
    atk2: { w: 85, h: 85, ax: 29.0, ay: 84.0 },
    windup: { w: 64, h: 86, ax: 36.0, ay: 85.0 },
    slam: { w: 85, h: 73, ax: 32.0, ay: 72.0 },
    upper: { w: 64, h: 85, ax: 24.0, ay: 84.0 },
    dash: { w: 85, h: 66, ax: 28.5, ay: 65.0 },
  },
  goblin: {
    idle: { w: 55, h: 52, ax: 23.0, ay: 51.0 },
    atk: { w: 67, h: 49, ax: 15.5, ay: 48.0 },
  },
  skeleton: {
    idle: { w: 59, h: 71, ax: 32.0, ay: 70.0 },
    atk: { w: 56, h: 72, ax: 31.0, ay: 71.0 },
  },
  boss: {
    idle: { w: 103, h: 103, ax: 33.5, ay: 102.0 },
    roar: { w: 97, h: 115, ax: 64.0, ay: 114.0 },
    smash: { w: 104, h: 95, ax: 54.5, ay: 94.0 },
    rush: { w: 124, h: 87, ax: 56.5, ay: 86.0 },
  },
  props: {
    barrel: { w: 24, h: 30, ax: 12.0, ay: 29.0 },
    crate: { w: 31, h: 32, ax: 15.5, ay: 31.0 },
    chest: { w: 31, h: 28, ax: 15.5, ay: 27.0 },
    hp: { w: 12, h: 18, ax: 6.0, ay: 17.0 },
    mp: { w: 10, h: 18, ax: 5.0, ay: 17.0 },
    epic: { w: 23, h: 29, ax: 11.5, ay: 28.0 },
  },
};
