// npm run sim [-- 每组局数 [区域]]：每个职业的每把武器各打若干整局，列出通关时间、掉血和死亡位置，并标出偏离的数值。
import { PLAYERS, playRun } from "./bot.mjs";
import { CLASSES } from "../public/js/data/classes.js";
import { WEAPONS } from "../public/js/data/items.js";
import { ROOMS } from "../public/js/data/rooms.js";

const RUNS = Number(process.argv[2] ?? 20);
if (!Number.isInteger(RUNS) || RUNS < 1) { console.error("局数必须是正整数，例如 npm run sim -- 50"); process.exit(1); }
const AREA = Number(process.argv[3] ?? 1);
const rooms = ROOMS.filter((r) => (r.area ?? 1) === AREA);
if (!rooms.length) { console.error(`没有第 ${process.argv[3]} 区域`); process.exit(1); }
const OFF = 0.2; // a weapon this far from the average of its class, or a class this far from all of them, is worth a look
const fights = rooms.filter((r) => !r.safe);
const sum = (list, f) => list.reduce((a, r) => a + f(r), 0);
const pad = (text, width) => text + " ".repeat(Math.max(0, width - [...text].reduce((n, c) => n + (c > "\u2e80" ? 2 : 1), 0)));
const PER_FIGHT = 7 * fights.length; // room for "100% / " or "0.00 / " per fight
const COLUMNS = [18, 8, 9, PER_FIGHT, PER_FIGHT + 1, 9, 7];
const row = (cells) => console.log(cells.map((c, i) => pad(String(c), COLUMNS[i])).join(""));

function summary(runs) {
  const n = runs.length, combat = sum(runs, (r) => r.combat);
  return {
    cleared: sum(runs, (r) => r.cleared) / n, seconds: sum(runs, (r) => r.seconds) / n,
    hurt: fights.map((f) => sum(runs, (r) => r.hurt[f.key] || 0) / n),
    deaths: fights.map((f) => sum(runs, (r) => r.deaths[f.key] || 0) / n),
    casts: sum(runs, (r) => r.casts) / combat * 3600, starved: sum(runs, (r) => r.starved) / combat,
  };
}
const flag = (value, average) => (Math.abs(value / average - 1) > OFF ? (value > average ? "↑" : "↓") : "");
const pct = (v) => `${Math.round(v * 100)}%`;

console.log(`每组 ${RUNS} 局，新角色、不升级不强化。战斗房间依次为：${fights.map((f) => f.name).join(" / ")}`);
console.log(`↑↓ 表示通关时间偏离平均超过 ${pct(OFF)}：武器和本职业比，职业和四职业比。掉血是占生命上限的比例，可超过 100%。`);
for (const [player, { name }] of Object.entries(PLAYERS)) {
  const classes = Object.keys(CLASSES).map((classId) => {
    const weapons = Object.keys(WEAPONS).filter((id) => WEAPONS[id].classId === classId).map((weapon) => {
      const runs = Array.from({ length: RUNS }, (_, i) => playRun({ classId, weapon, player, seed: i + 1, bonfire: rooms[0].key }));
      return { name: WEAPONS[weapon].name, runs, ...summary(runs) };
    });
    return { name: CLASSES[classId].name, weapons, ...summary(weapons.flatMap((w) => w.runs)) };
  });
  console.log(`\n== ${name}玩家 ==`);
  row(["", "通关率", "用时", "每关掉血", "每关死亡次数", "技能/分", "缺蓝"]);
  const line = (label, s, average) => row([label, pct(s.cleared), `${s.seconds.toFixed(0)}s${flag(s.seconds, average)}`,
    s.hurt.map(pct).join(" / "), s.deaths.map((d) => d.toFixed(2)).join(" / "), s.casts.toFixed(0), pct(s.starved)]);
  for (const c of classes) {
    line(c.name, c, sum(classes, (x) => x.seconds) / classes.length);
    for (const w of c.weapons) line(`  ${w.name}`, w, c.seconds);
  }
}
