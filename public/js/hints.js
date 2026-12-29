// Key hints for new characters, one at a time. A hint goes away for good once its key has been used, shown or not,
// so players who already know the keys hardly see any. Nothing is locked: every key works from the start.
import { ROOMS } from "./data/rooms.js";
import { CHAINS } from "./data/classes.js";
import { SKILLS } from "./data/skills.js";
import { ruled, sealed } from "./dm-events.js";
import { game } from "./state.js";

const fighting = () => game.enemies.some((e) => e.hp > 0);
const knows = (id) => game.progress.hints.includes(id);
const reached = (key) => game.roomIdx >= ROOMS.findIndex((r) => r.key === key);

const FIRST_KEY = { launcher: "K", weapon: "U" }; // keys that can lead to a second skill
// Touch players see button names instead of keys
const skillHint = (slot, key, note, when = () => true) => ({
  id: slot,
  show: () => fighting() && !sealed(game, "skill") && when(),
  done: () => game.hero.state === game.hero.slots[slot],
  text: (touch) => {
    const { slots } = game.hero, sk = SKILLS[slots[slot]];
    const first = Object.keys(CHAINS).find((s) => CHAINS[s] === slot);
    if (first) return `连按两下 ${touch ? `「${SKILLS[slots[first]].short}」` : FIRST_KEY[first]}：变招成${sk.name}`;
    return touch ? `点「${sk.short}」：${note}` : `${key} ${sk.name}：${note}`;
  },
});

// In order of importance: the first one that applies is shown. `id` is stored in saves, so it must stay stable.
export const HINTS = [
  {
    id: "flask",
    show: () => game.hero.hp <= game.hero.maxHp / 2 && game.hero.hpPots > 0 && !sealed(game, "flask") && !(ruled(game.progress, "no_flask") && !game.roomCleared),
    done: () => game.hero.hpPots < game.progress.flasks.hp,
    text: (touch) => `${touch ? "点「红瓶」" : "1 红瓶"}：回 45% 生命，在篝火补满`,
  },
  { id: "move", show: () => game.roomIdx === 0, done: () => game.roomIdx > 0, text: (touch) => `${touch ? "左侧摇杆" : "WASD"} 移动：一直往右走，进入地下城` },
  { id: "attack", show: fighting, done: () => game.combo >= 3, text: (touch) => `${touch ? "按住右下大按钮" : "按住 J"} 连续普攻：打中会回蓝` },
  { id: "dodge", show: fighting, done: () => game.hero.state === "dodge", text: (touch) => `${touch ? "点「闪」" : "L 闪避"}：看准时机躲开，下一击必暴击` },
  skillHint("launcher", "K", "把敌人挑到空中"),
  skillHint("weapon", "U", "武器战技，换武器会变"),
  skillHint("relic", "I", "遗物技能，换遗物会变", () => reached("sanctum")),
  skillHint("awaken", "O", "觉醒技，威力最大", () => reached("sanctum")),
  { id: "elite", show: () => false, done: () => game.enemies.some((e) => e.elite && e.hp <= 0) }, // only unlocks the two below
  skillHint("talent", "", "", () => knows("elite")),
  skillHint("weapon2", "", "", () => knows("elite")),
];

export function updateHints() {
  for (const h of HINTS) if (!knows(h.id) && h.done()) game.progress.hints.push(h.id);
}
export const currentHint = () => HINTS.find((h) => !knows(h.id) && h.show());
