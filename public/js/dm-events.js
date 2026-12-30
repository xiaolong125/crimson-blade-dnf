// What the dungeon master (an AI, or the presets below) is allowed to do. Pure rules: no DOM, no network.
// The model only picks from these building blocks; everything it returns goes through sanitizeEvent.
import { CLASSES } from "./data/classes.js";
import { EQUIP_SLOTS } from "./data/items.js";
import { ROOMS } from "./data/rooms.js";
import { SKILLS } from "./data/skills.js";

export const CURSES = {
  heavy_dodge: "闪避消耗的体力翻倍",
  no_flask: "不能喝瓶子",
  fierce: "敌人伤害 +40%",
  swift: "敌人行动速度 +30%",
  slow_cd: "技能冷却时间 +50%",
};
export const BOONS = {
  sharp: "普攻伤害 +50%",
  arcane: "武器和遗物技能伤害 +40%",
  greedy: "击杀获得的魂翻倍",
  leech: "造成伤害的 5% 转为生命",
  quick: "技能耗蓝减半",
};
export const WAGERS = {
  no_flask: "封住瓶子",
  no_hit: "不受伤",
  no_skill: "封住技能",
  fast: "60 秒内打完",
};
// What losing costs and what winning pays
export const PENALTIES = {
  souls: "失去押上的魂",
  item: "被抢走一件装备",
  half_hp: "下一场开场只剩半血",
  hunter: "被一个仇敌一路追杀",
};
export const PRIZES = { souls: "得到魂", forge: "强化一件正在穿的装备" };
// How each one is lost. The sealed kinds take the action away, so the bet is on surviving without it.
export const BREAKS = { no_flask: "死了算输", no_hit: "挨一下就输", no_skill: "死了算输", fast: "超时就输" };
// Dodging is never sealed: it already costs stamina, and a fight without it is too hard.
export const sealed = (game, what) => !game.roomCleared && game.progress.dm.wager?.id === `no_${what}`;
export const FAST_SECONDS = 60;
const MIN_STAKE = 150;         // fewer souls than this hurt nobody, so something else goes on the table
export const REFUSALS_ALLOWED = 2; // after this many in a row the next wager cannot be declined
// Relic and weapon skills that enemies know how to use
export const POWERS = ["shadow_step", "whirl", "stone_skin", "blood_oath", "summon_bones", "thorn_burst", "dash3", "fire_wave"];

// Class weapons whose skill an enemy performs as one of the powers above
const SAME_POWER = {
  swd_frost: "fire_wave", swd_icicle: "thorn_burst", swd_stabs: "dash3", swd_bloodmoon: "whirl",
  str_kick: "dash3", str_bolt: "fire_wave", str_rend: "dash3", str_burst: "whirl",
  rng_wild: "fire_wave", rng_fan: "fire_wave", rng_shotgun: "fire_wave", rng_mortar: "thorn_burst",
  mag_frost_ring: "whirl", mag_chain_lightning: "fire_wave", mag_fireball: "fire_wave", mag_tornado: "fire_wave", mag_singularity: "thorn_burst",
};
export const powerOf = (skill) => SAME_POWER[skill] || (POWERS.includes(skill) ? skill : null);

export const MAX_FOES = 4, MAX_GROW = 5, MAX_REFORGE = 2;
const MAX_MEMORY = 6;
export const FOE_ROOMS = ROOMS.filter((r) => !r.safe && !r.boss).map((r) => r.key);
export const reachableFoeRooms = (p) => {
  const area2Open = Array.isArray(p?.visited) && p.visited.includes("frost_camp");
  return ROOMS.filter((r) => !r.safe && !r.boss && (area2Open || (r.area || 1) === 1)).map((r) => r.key);
};

export const newDm = () => ({
  twist: null,   // { curse, boon, rooms }
  wager: null,   // { id, lose: { type, amount, item, name, enemy, power }, win: { type, amount, item } }
  wound: false,  // fights start at half health until one is won
  streak: 0,     // wagers won in a row; makes everything it sends stronger
  refused: 0,    // wagers declined in a row
  foes: [],      // { name, type, power, room, grow, item, hunt } - named enemies; `hunt` ones show up in every fight, `power` is a skill id, `item` is what a thief carries
  fed: 0,        // souls the boss has swallowed
  reforged: {},  // item id -> times won back
  memory: [],    // the master's own notes, sent back to it next time
  recent: [],    // latest effects ("steal", "wager:item"), so that it varies
  next: null,    // event that arrived but has not been shown; saved so that reloading cannot dodge it
});

const has = (o, k) => typeof k === "string" && Object.hasOwn(o, k);
const clampInt = (v, lo, hi, dflt = lo) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : dflt);
const text = (v, max) => (typeof v === "string" ? [...v.replace(/[\p{C}\s]+/gu, " ").trim()].slice(0, max).join("") : "");
const pick = (list, v) => (list.includes(v) ? v : list[0]);

export function findItem(id) {
  for (const slot in EQUIP_SLOTS) if (has(EQUIP_SLOTS[slot].items, id)) return { id, slot, ...EQUIP_SLOTS[slot].items[id] };
  return null;
}
export const holderOf = (p, id) => p.dm.foes.find((f) => f.item === id) || null;
// Whether the active twist contains this curse or boon
export const ruled = (p, id) => !!p.dm.twist && (p.dm.twist.curse === id || p.dm.twist.boon === id);
export const roomName = (key) => ROOMS.find((r) => r.key === key).name;

// Starting gear can never be taken: the weapon and relic slots must always have something to fall back to
export function stealable(classId, p) {
  return Object.values(EQUIP_SLOTS).flatMap((s) => Object.keys(s.items))
    .filter((id) => !Object.values(CLASSES[classId].loadout).includes(id) && !holderOf(p, id))
    .map(findItem).filter((it) => !it.classId || it.classId === classId);
}

const forgeTarget = (p) => Object.values(p.loadout).find((id) => id && (p.dm.reforged[id] || 0) < MAX_REFORGE);

// Settles on a loss that is possible right now and actually hurts
function penalty(raw, classId, p) {
  const room = p.dm.foes.length < MAX_FOES, open = room ? stealable(classId, p).map((it) => it.id) : [];
  const item = open.includes(raw.item) ? raw.item : open.find((id) => Object.values(p.loadout).includes(id));
  let kind = has(PENALTIES, raw.penalty) ? raw.penalty : "souls";
  if (kind === "souls" && p.souls * clampInt(raw.stake, 10, 100, 50) / 100 < MIN_STAKE) kind = item ? "item" : "hunter";
  if ((kind === "item" && !item) || (kind === "hunter" && !room)) kind = "half_hp";
  return { penalty: kind, item: kind === "item" ? item : null };
}

function cleanEffect(raw, kind, classId, p) {
  const none = { type: "none" };
  const room = pick(reachableFoeRooms(p), raw?.room), type = pick(["goblin", "skeleton"], raw?.enemy);
  switch (raw?.type) {
    case "wager":
      if (!has(WAGERS, raw.condition) || p.dm.wager || kind === "death") return none;
      return { type: "wager", condition: raw.condition, stake: clampInt(raw.stake, 10, 100, 50), multiplier: clampInt(raw.multiplier, 1, 3, 2),
        ...penalty(raw, classId, p), prize: raw.prize === "forge" && forgeTarget(p) ? "forge" : "souls",
        name: text(raw.name, 12) || "讨债鬼", enemy: type, power: POWERS.includes(raw.power) ? raw.power : "dash3" };
    case "twist":
      if (!has(CURSES, raw.curse)) return none;
      return { type: "twist", curse: raw.curse, boon: has(BOONS, raw.boon) ? raw.boon : null, rooms: clampInt(raw.rooms, 1, 3, 2) };
    case "nemesis":
      if (p.dm.foes.length >= MAX_FOES || !text(raw.name, 12)) return none;
      return { type: "nemesis", name: text(raw.name, 12), enemy: type, power: POWERS.includes(raw.power) ? raw.power : null, room };
    case "steal":
      if (p.dm.foes.length >= MAX_FOES || !stealable(classId, p).some((it) => it.id === raw.item)) return none;
      return { type: "steal", item: raw.item, name: text(raw.name, 12) || "无名盗贼", enemy: type, room };
    case "feed":
      if ((kind === "death" ? p.dropped?.amount || 0 : p.souls) < 50) return none;
      return { type: "feed", percent: clampInt(raw.percent, 10, 60, 30) };
    case "gift":
      return { type: "gift", gift: pick(["souls", "heal", "flask"], raw.gift), amount: clampInt(raw.amount, 50, 500, 150) };
    default:
      return none;
  }
}

// Untrusted in (model output or a save file), playable out. An effect that cannot happen right now becomes
// plain talk; null means there is nothing usable at all.
export function sanitizeEvent(raw, kind, classId, p) {
  const say = text(raw?.say, 120);
  if (!say) return null;
  return {
    kind, say,
    source: raw.source === "ai" ? "ai" : "preset",
    accept: text(raw.accept, 12) || "我赌", decline: text(raw.decline, 12) || "不赌",
    memo: text(raw.memo, 60),
    effect: cleanEffect(raw.effect, kind, classId, p),
  };
}

export function sanitizeDm(raw, classId, p) {
  const dm = p.dm = newDm();
  if (!raw || typeof raw !== "object") return;
  const list = (v) => (Array.isArray(v) ? v : []);
  if (has(CURSES, raw.twist?.curse)) {
    dm.twist = { curse: raw.twist.curse, boon: has(BOONS, raw.twist.boon) ? raw.twist.boon : null, rooms: clampInt(raw.twist.rooms, 1, 3) };
  }
  if (has(WAGERS, raw.wager?.id)) {
    const { lose = {}, win = {} } = raw.wager, known = (id) => (findItem(id) ? id : null);
    dm.wager = { id: raw.wager.id,
      lose: { type: has(PENALTIES, lose?.type) ? lose.type : "souls", amount: clampInt(lose?.amount, 0, 1e9), item: known(lose?.item),
        name: text(lose?.name, 12) || "讨债鬼", enemy: pick(["goblin", "skeleton"], lose?.enemy), power: POWERS.includes(lose?.power) ? lose.power : null },
      win: { type: win?.type === "forge" && known(win.item) ? "forge" : "souls", amount: clampInt(win?.amount, 0, 1e9), item: known(win?.item) } };
  }
  dm.wound = raw.wound === true;
  dm.streak = clampInt(raw.streak, 0, 99);
  dm.refused = clampInt(raw.refused, 0, 99);
  const openRooms = reachableFoeRooms(p);
  for (const f of list(raw.foes).slice(0, MAX_FOES)) {
    if (!f || !text(f.name, 12)) continue;
    const item = stealable(classId, p).some((it) => it.id === f.item) ? f.item : null; // also drops a second thief of one item
    dm.foes.push({ name: text(f.name, 12), type: pick(["goblin", "skeleton"], f.type), power: powerOf(f.power) ? f.power : null,
      room: pick(openRooms, f.room), grow: clampInt(f.grow, 0, MAX_GROW), item, hunt: f.hunt === true });
  }
  dm.fed = clampInt(raw.fed, 0, 1e9);
  for (const id in raw.reforged) if (findItem(id)) dm.reforged[id] = clampInt(raw.reforged[id], 0, MAX_REFORGE);
  dm.memory = list(raw.memory).map((m) => text(m, 60)).filter(Boolean).slice(-MAX_MEMORY);
  dm.recent = list(raw.recent).map((m) => text(m, 20)).filter(Boolean).slice(-4);
  dm.next = raw.next ? sanitizeEvent(raw.next, text(raw.next.kind, 12), classId, p) : null;
}

const newFoe = (dm, foe) => dm.foes.push({ item: null, hunt: false, room: FOE_ROOMS[0], grow: Math.min(3, dm.streak), ...foe });
const thief = (id, name, type, room) => ({ name, type, room, item: id, power: powerOf(findItem(id).skill) ? findItem(id).skill : null });

// Carries out an accepted event on the progress object. Returns the hero-side consequences for the caller.
export function applyEffect(ev, p) {
  const { effect: e } = ev, dm = p.dm;
  switch (e.type) {
    case "wager": {
      const t = terms(ev, p);
      dm.wager = { id: e.condition, lose: { type: e.penalty, amount: t.stake, item: e.item, name: e.name, enemy: e.enemy, power: e.power },
        win: { type: e.prize, amount: t.reward, item: e.prize === "forge" ? forgeTarget(p) : null } };
      break;
    }
    case "twist": dm.twist = { curse: e.curse, boon: e.boon, rooms: e.rooms }; break;
    case "nemesis": newFoe(dm, { name: e.name, type: e.enemy, power: e.power, room: e.room }); break;
    case "steal": newFoe(dm, thief(e.item, e.name, e.enemy, e.room)); break;
    case "feed": {
      const { fed } = terms(ev, p);
      if (ev.kind === "death") { p.dropped.amount -= fed; if (!p.dropped.amount) p.dropped = null; } else p.souls -= fed;
      dm.fed += fed;
      break;
    }
    case "gift": if (e.gift === "souls") p.souls += e.amount; break;
  }
}

// Pays out or collects the running wager. Returns the line to show; a loss that has become impossible turns into a wound.
export function closeWager(p, classId, won) {
  const dm = p.dm, { lose, win } = dm.wager;
  dm.wager = null;
  dm.streak = won ? dm.streak + 1 : 0;
  if (won) {
    if (win.type === "forge" && (dm.reforged[win.item] || 0) < MAX_REFORGE) {
      dm.reforged[win.item] = (dm.reforged[win.item] || 0) + 1;
      return `赌赢了 ${findItem(win.item).name}已强化`;
    }
    const amount = win.amount || 300;
    p.souls += amount;
    return `赌赢了 +${amount} 魂`;
  }
  const room = dm.foes.length < MAX_FOES;
  if (lose.type === "souls") {
    const lost = Math.min(p.souls, lose.amount);
    p.souls -= lost;
    return `赌输了 -${lost} 魂`;
  }
  if (lose.type === "item" && room && stealable(classId, p).some((it) => it.id === lose.item)) {
    newFoe(dm, thief(lose.item, lose.name, lose.enemy, FOE_ROOMS[0]));
    return `赌输了 ${findItem(lose.item).name}被夺走`;
  }
  if (lose.type === "hunter" && room) {
    newFoe(dm, { name: lose.name, type: lose.enemy, power: lose.power, hunt: true });
    return `赌输了 ${lose.name}来了`;
  }
  dm.wound = true;
  return "赌输了 下一场只剩半血";
}
export function remember(dm, ev) {
  const { type, penalty } = ev.effect;
  dm.recent = [...dm.recent, penalty ? `${type}:${penalty}` : type].slice(-4);
  if (ev.memo) dm.memory = [...dm.memory, ev.memo].slice(-MAX_MEMORY);
}

function terms(ev, p) {
  const e = ev.effect;
  if (e.type === "wager") {
    const stake = e.penalty === "souls" ? Math.round(p.souls * e.stake / 100) : 0;
    return { stake, reward: Math.max(200, (stake || 200) * e.multiplier) };
  }
  return { fed: Math.round((ev.kind === "death" ? p.dropped.amount : p.souls) * e.percent / 100) };
}

export const bossBonus = (dm) => Math.min(0.5, dm.fed / 6000);

// The real consequences, written by the game. Shown under the master's words, which may exaggerate or lie.
export function describe(ev, p) {
  const e = ev.effect;
  switch (e.type) {
    case "wager": {
      const t = terms(ev, p);
      const win = e.prize === "forge" ? `${findItem(forgeTarget(p)).name}强化一级` : `得 ${t.reward} 魂`;
      const lose = { souls: `失去 ${t.stake} 魂`, item: `${e.item && findItem(e.item).name}被「${e.name}」抢走`, half_hp: "下一场开场只剩半血", hunter: `「${e.name}」从此每场战斗都来追杀你` }[e.penalty];
      return `赌局：下一场战斗${WAGERS[e.condition]}，${BREAKS[e.condition]}\n赢：${win}\n输：${lose}${p.dm.refused >= REFUSALS_ALLOWED ? "\n你拒绝太多次了，这次没得选" : ""}`;
    }
    case "twist": return `诅咒：${CURSES[e.curse]}${e.boon ? `\n恩赐：${BOONS[e.boon]}` : ""}\n持续 ${e.rooms} 场战斗，死亡后解除`;
    case "nemesis": return `仇敌「${e.name}」出现在${roomName(e.room)}${e.power ? `\n它会使用${SKILLS[e.power].name}` : ""}\n你每次休息，它都会变强`;
    case "steal": {
      const it = findItem(e.item);
      return `${it.name}被夺走\n「${e.name}」带着它躲在${roomName(e.room)}${powerOf(it.skill) ? `，会用${SKILLS[it.skill].name}对付你` : ""}\n打败它可以夺回并强化，你每次休息它都会变强`;
    }
    case "feed": return `${terms(ev, p).fed} ${ev.kind === "death" ? "掉落的" : ""}魂被喂给了 Boss\nBoss 变强了，击败它可以连本带利拿回 1.5 倍`;
    case "gift": return e.gift === "souls" ? `得到 ${e.amount} 魂` : e.gift === "heal" ? "生命和蓝量全部恢复" : "红瓶和蓝瓶各补充 1 瓶";
    default: return "";
  }
}

// Used whenever the model is not configured, too slow, over budget or talks nonsense
const PRESETS = {
  arrive: [
    { say: "又一个以为自己是主角的人。进来吧，门在你身后已经锁上了。", effect: { type: "gift", gift: "souls", amount: 100 } },
    { say: "脚步声很轻，心跳声很响。我会一直看着你。", effect: { type: "twist", curse: "swift", boon: "greedy", rooms: 1 } },
  ],
  clear: [
    { say: "没有瓶子，你连这扇门都摸不到。不服？那就空着手走一遍。", effect: { type: "wager", condition: "no_flask", stake: 60, multiplier: 3, penalty: "half_hp" } },
    { say: "离了那几招花架子，你还剩什么？我替你收着。输了，我叫人来收尸。", effect: { type: "wager", condition: "no_skill", stake: 80, multiplier: 3, penalty: "hunter", name: "收尸人", enemy: "skeleton", power: "dash3" } },
    { say: "磨磨蹭蹭，我都替你犯困。六十秒，多一秒就从你身上扒一件。", effect: { type: "wager", condition: "fast", stake: 70, multiplier: 2, penalty: "item", name: "扒皮匠", prize: "forge" } },
    { say: "空气变重了，你感觉到了吗？别担心，刀也变快了。", effect: { type: "twist", curse: "heavy_dodge", boon: "sharp", rooms: 2 } },
    { say: "我让它们都醒一醒。作为补偿，它们的魂更甜。", effect: { type: "twist", curse: "fierce", boon: "greedy", rooms: 2 } },
    { say: "有个家伙一直在暗处学你的招式。它说它准备好了。", effect: { type: "nemesis", name: "拾影者", enemy: "skeleton", power: "shadow_step", room: "sanctum" } },
    { say: "这点魂留在你身上也是浪费，领主正饿着。", effect: { type: "feed", percent: 30 } },
    { say: "看你可怜，赏你一口。别误会，我只是不想这么快结束。", effect: { type: "gift", gift: "flask" } },
  ],
  death: [
    { say: "就这样？我连椅子都还没坐热。", effect: { type: "none" } },
    { say: "杀你的那个家伙求我给它起个名字。我答应了。", effect: { type: "nemesis", name: "屠鬼者", enemy: "goblin", power: "dash3", room: "corridor" } },
    { say: "你掉在地上的东西，我先替领主尝了一口。", effect: { type: "feed", percent: 40 } },
    { say: "站起来。我改了点规则，也许这次你能多活一会儿。", effect: { type: "twist", curse: "slow_cd", boon: "leech", rooms: 2 } },
  ],
  victory: [
    { say: "你赢了一次。记住，这座地下城是我的，它不会忘。", effect: { type: "nemesis", name: "领主的遗恨", enemy: "skeleton", power: "stone_skin", room: "sanctum" } },
    { say: "精彩。拿着，下次我不会再这么客气。", effect: { type: "gift", gift: "souls", amount: 300 } },
  ],
};
const THEFT = ["这件东西，你用得太顺手了。", "我喜欢你身上那件。现在它是我的了。"];

export function presetEvent(kind, classId, p, loadout) {
  const worn = stealable(classId, p).filter((it) => loadout[it.slot] === it.id);
  const pool = [...PRESETS[kind] || PRESETS.clear];
  if (kind !== "arrive") for (const it of worn) pool.push({ say: THEFT[pool.length % THEFT.length], effect: { type: "steal", item: it.id, name: "夺宝者", enemy: "skeleton", room: "sanctum" } });
  const events = pool.map((raw) => ({ wanted: raw.effect.type, ev: sanitizeEvent(raw, kind, classId, p) }))
    .filter(({ wanted, ev }) => ev.effect.type === wanted); // skip whatever is impossible right now
  const fresh = events.filter(({ wanted }) => !p.dm.recent.slice(-2).some((r) => r.startsWith(wanted)));
  const from = fresh.length ? fresh : events;
  return from[Math.floor(Math.random() * from.length)].ev;
}
