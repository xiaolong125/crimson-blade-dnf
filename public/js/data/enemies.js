// What each kind of enemy starts with; how it fights is in enemies.js. `elite` replaces the values it names.
// `aiCd`: seconds before the first attack, plus up to the second number at random. `bars`: layers of the health bar.
// `maxStagger`: poise; at 0 it cannot be broken.
const BOSS = { boss: true, enraged: false, summonedAdds: false, attackPattern: 0, rushDir: -1, telegraph: null };

export const ENEMIES = {
  goblin: { name: "哥布林刀兵", hp: 88, atk: 18, speed: 74, rangeX: 40, rangeZ: 18, aiCd: [0.4, 0.6], bars: 1 },
  skeleton: {
    name: "骸骨重斧兵", hp: 155, atk: 28, speed: 48, rangeX: 48, rangeZ: 22, aiCd: [0.5, 0.6], bars: 1, maxStagger: 0,
    elite: { name: "【精英】骸骨重斧将", hp: 245, atk: 36, speed: 56, bars: 2, maxStagger: 120 },
  },
  wraith: { name: "霜魂射手", hp: 118, atk: 24, speed: 68, rangeX: 215, rangeZ: 24, aiCd: [0.6, 0.5], bars: 1 },
  frost_knight: {
    name: "冰铠猎手", hp: 190, atk: 32, speed: 66, rangeX: 62, rangeZ: 22, aiCd: [0.5, 0.5], bars: 1, maxStagger: 0,
    elite: { name: "【精英】永冻枪卫", hp: 310, atk: 42, speed: 76, bars: 2, maxStagger: 150 },
  },
  boss: { ...BOSS, name: "暗影牛头巨兽 · 巴尔萨泽", hp: 1200, atk: 48, speed: 58, rangeX: 74, rangeZ: 28, aiCd: [0.9], bars: 5, maxStagger: 320, leapTarget: null },
  frost_boss: { ...BOSS, name: "永冻霜骸领主 · 弗罗斯特", hp: 1550, atk: 54, speed: 66, rangeX: 82, rangeZ: 28, aiCd: [0.85], bars: 6, maxStagger: 380, frostTargets: null },
};

export const isBoss = (e) => !!ENEMIES[e.type].boss;
