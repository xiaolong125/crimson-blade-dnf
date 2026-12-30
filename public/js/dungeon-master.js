// Runs the dungeon master: watches the fight, asks for events in the background, shows them between fights.
// Event rules live in dm-events.js. Without an AI endpoint (static hosting) it plays the built-in presets.
import { sfx } from "./audio.js";
import { ROOMS } from "./data/rooms.js";
import { SKILLS } from "./data/skills.js";
import {
  BOONS, BREAKS, CURSES, FAST_SECONDS, MAX_GROW, MAX_REFORGE, REFUSALS_ALLOWED, WAGERS,
  applyEffect, closeWager, describe, findItem, holderOf, presetEvent, remember, roomName, sanitizeEvent, stealable,
} from "./dm-events.js";
import { applyLoadout, fallbackItem } from "./equipment.js";
import { addPopup, burstParticles } from "./fx.js";
import { releaseInput } from "./input.js";
import { level } from "./progress.js";
import { writeSave } from "./save.js";
import { game } from "./state.js";
import { spawnEnemy } from "./world.js";

const TIMEOUT_MS = 22000;
// Replies take several seconds. Asking this far into a fight leaves the rest of it as cover, yet there is already something to mock.
const ASK_AFTER = 6;
const panel = document.getElementById("dm");
const el = (id) => document.getElementById(`dm-${id}`);

const newTally = () => ({ dodge: 0, hit: 0, flask: 0, skill: 0, skills: {}, hurtBy: {}, lowest: 100 });
export const dm = { enabled: true, ai: false, asking: null, readyAt: 0, tally: newTally(), previous: null, asked: false, roomStart: 0, killer: "", shown: null, openedAt: 0 };

async function post(state, signal) {
  const res = await fetch("/api/dm", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(state), signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()).event;
}
export const transport = { post }; // replaceable in tests

// Ready before he first speaks; without it the page font stands in
export function loadDmFont() {
  document.fonts?.load('18px "Fusion Pixel"', "魂").catch(() => {});
}
export async function connectDm() {
  try {
    const res = await fetch("/api/dm", { signal: AbortSignal.timeout(3000) }); // the game waits for this before starting
    dm.ai = res.ok && (await res.json()).ready === true;
  } catch { dm.ai = false; } // static hosting has no endpoint and may answer with an HTML page
}

// ---- what it knows about the player (game facts only, nothing personal)
function fightReport(t) {
  const top = (counts) => Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
  const fav = top(t.skills);
  return { dodges: t.dodge, hitsTaken: t.hit, flasksUsed: t.flask, skillsUsed: t.skill, favouriteSkill: fav ? SKILLS[fav].name : null,
    hurtMostBy: top(t.hurtBy) || null, lowestHp: `${t.lowest}%`, seconds: Math.round(game.runTime - dm.roomStart) };
}
function snapshot(kind) {
  const h = game.hero, p = game.progress;
  const itemName = (id) => (id ? findItem(id).name : null);
  return {
    kind, room: ROOMS[game.roomIdx].name,
    hp: `${Math.round(h.hp / h.maxHp * 100)}%`, level: level(p), souls: p.souls, droppedSouls: p.dropped?.amount || 0,
    deathsThisRun: game.deaths, clears: p.clears, killedBy: kind === "death" ? dm.killer : undefined,
    thisFight: fightReport(dm.tally), previousFight: dm.previous,
    wagersWonInARow: p.dm.streak, wagersRefusedInARow: p.dm.refused,
    wearing: Object.values(p.loadout).filter(Boolean).map(itemName),
    stealable: stealable(h.classId, p).map((it) => ({ item: it.id, name: it.name, wearing: p.loadout[it.slot] === it.id })),
    enemiesYouSent: p.dm.foes.map((f) => ({ name: f.name, room: roomName(f.room), stolenItem: itemName(f.item), strength: f.grow })),
    activeRule: p.dm.twist && { curse: CURSES[p.dm.twist.curse], boon: BOONS[p.dm.twist.boon] || null },
    activeWager: p.dm.wager && WAGERS[p.dm.wager.id],
    soulsFedToBoss: p.dm.fed, memory: p.dm.memory, recent: p.dm.recent,
  };
}

// Asks for the next event without blocking play. Death and victory replace a request that is still running.
export async function summonDm(kind) {
  if (!dm.enabled) return;
  const urgent = kind === "death" || kind === "victory";
  if (!urgent && (dm.asking || game.progress.dm.next)) return;
  dm.asking?.abort();
  const mine = dm.asking = new AbortController(), p = game.progress, { classId } = game.hero;
  if (urgent) p.dm.next = null;
  const timer = setTimeout(() => mine.abort(), TIMEOUT_MS);
  let ev = null;
  if (dm.ai) try {
    ev = sanitizeEvent({ ...await transport.post(snapshot(kind), mine.signal), source: "ai" }, kind, classId, p);
  } catch (err) {
    if (dm.asking === mine) console.warn("地下城主改用预设事件：", err.message);
  }
  clearTimeout(timer);
  // Superseded by a more important request, or the save was replaced meanwhile
  if (dm.asking !== mine) return;
  dm.asking = null;
  if (game.progress !== p) return;
  p.dm.next = ev || presetEvent(kind, classId, p, p.loadout);
  writeSave(); // from here on, reloading cannot dodge it
}

// ---- showing an event
export function updateDm() {
  const p = game.progress, h = game.hero;
  if (!dm.asked && !game.roomCleared && !ROOMS[game.roomIdx].boss && (game.waveIdx > 0 || game.runTime - dm.roomStart >= ASK_AFTER)) {
    dm.asked = true;
    summonDm("clear");
  }
  if (!p.dm.next || game.time < dm.readyAt || !game.roomCleared || ROOMS[game.roomIdx].boss) return;
  if (h.h > 0 || (h.state !== "idle" && h.state !== "run")) return;
  // State has moved on since the event was written, so check it once more
  dm.shown = sanitizeEvent(p.dm.next, p.dm.next.kind, h.classId, p);
  p.dm.next = null;
  if (!dm.shown) return;
  game.mode = "dm";
  dm.openedAt = game.time;
  releaseInput();
  const wager = dm.shown.effect.type === "wager";
  dm.forced = wager && p.dm.refused >= REFUSALS_ALLOWED;
  el("source").textContent = dm.shown.source === "ai" ? "AI" : "预设";
  el("say").textContent = dm.shown.say; // model output: text only, never HTML
  el("facts").textContent = describe(dm.shown, p);
  el("facts").hidden = !el("facts").textContent;
  el("yes").textContent = dm.forced ? "没得选" : wager ? dm.shown.accept : "继续";
  el("no").textContent = dm.shown.decline;
  el("no").hidden = !wager || dm.forced;
  panel.hidden = false;
  sfx.bossRoar();
  if (!wager) settle(true); // it does not ask; saved before the player can react
}

function dropStolenGear(h) {
  for (const slot in h.loadout) if (holderOf(game.progress, h.loadout[slot])) h.loadout[slot] = fallbackItem(slot, h.classId);
  applyLoadout(h);
}

function settle(accepted) {
  const p = game.progress, h = game.hero, ev = dm.shown;
  remember(p.dm, ev);
  if (accepted) {
    applyEffect(ev, p);
    dropStolenGear(h);
    if (ev.effect.gift === "heal") { h.hp = h.maxHp; h.mp = h.maxMp; }
    if (ev.effect.gift === "flask") { h.hpPots += 1; h.mpPots += 1; }
  }
  writeSave();
}

export function answerDm(accepted) {
  // The delay keeps attack mashing from answering an unread question
  if (game.mode !== "dm" || game.time - dm.openedAt < 0.5) return;
  if (dm.shown.effect.type === "wager") {
    accepted ||= dm.forced;
    game.progress.dm.refused = accepted ? 0 : game.progress.dm.refused + 1;
    settle(accepted);
  }
  dm.shown = null;
  panel.hidden = true;
  game.mode = "play";
}
export function handleDmKey(code) {
  if (["Enter", "Space", "KeyJ", "KeyF"].includes(code)) answerDm(true);
  else if (code === "Escape" || code === "KeyB") answerDm(false);
}
el("yes").addEventListener("click", () => answerDm(true));
el("no").addEventListener("click", () => answerDm(false));

// ---- wagers and what the fight reports
function endWager(won) {
  const p = game.progress, h = game.hero;
  const result = closeWager(p, h.classId, won);
  addPopup(h.x, h.z - 74, result, won ? "#ffd347" : "#ff5e6c", 1.25);
  dropStolenGear(h); // also applies a freshly strengthened item
  const hunter = p.dm.foes.at(-1);
  // Joins the fight it was lost in; if that fight is already over it waits for the next one
  if (!won && hunter?.hunt && h.hp > 0 && !game.roomCleared) spawnFoe(hunter);
  // Too important for a popup alone: in a crowd it is easy to miss that the bet is over
  game.bannerText = won ? "赌赢了" : "赌输了";
  game.bannerSub = result.slice(4);
  game.bannerTimer = 2.4;
  if (!won) game.hurtVig = 1;
  if (won) sfx.epicBeam(); else sfx.bossRoar();
  writeSave();
  return result;
}

// Single place where the fight reports what the player does
export function note(what, detail) {
  if (game.roomCleared) return;
  dm.tally[what] += 1;
  const counts = { skill: dm.tally.skills, hit: dm.tally.hurtBy }[what];
  if (counts && detail) counts[detail] = (counts[detail] || 0) + 1;
  if (what === "hit") dm.tally.lowest = Math.min(dm.tally.lowest, Math.round(game.hero.hp / game.hero.maxHp * 100));
  // A killing blow leaves the wager to onHeroDeath, so that the death screen can say what it cost
  if (game.progress.dm.wager?.id === `no_${what}` && game.hero.hp > 0) endWager(false);
}

export function onRoomEntered() {
  dm.asked = false;
  dm.tally = newTally();
  dm.roomStart = game.runTime;
  dm.readyAt = game.time + 1.2;
  const h = game.hero, { wager } = game.progress.dm;
  if (wager && !game.roomCleared) game.bannerSub = `赌局：${WAGERS[wager.id]}，${BREAKS[wager.id]}`;
  if (game.progress.dm.wound && !game.roomCleared) {
    h.hp = h.lagHp = Math.min(h.hp, Math.round(h.maxHp / 2));
    addPopup(h.x, h.z - 70, "赌债：半血开场", "#ff5e6c", 1.2);
  }
}
export function onRoomCleared() {
  const d = game.progress.dm;
  dm.readyAt = game.time + 1.2; // let the kill and the loot land first
  d.wound = false;
  dm.previous = fightReport(dm.tally);
  if (d.wager) endWager(d.wager.id !== "fast" || game.runTime - dm.roomStart <= FAST_SECONDS);
  if (d.twist && --d.twist.rooms <= 0) d.twist = null;
  writeSave();
}
// Called before souls drop, so a lost wager is paid even by dying. Returns the line about it, if there was one.
export function onHeroDeath(attacker) {
  const d = game.progress.dm;
  dm.killer = attacker?.name || "";
  const bet = d.wager && !game.roomCleared ? endWager(false) : null;
  d.twist = null;
  if (attacker?.foe) attacker.foe.grow = Math.min(MAX_GROW, attacker.foe.grow + 1);
  return bet;
}

// ---- named enemies
export function spawnFoes() {
  const { key } = ROOMS[game.roomIdx];
  for (const f of game.progress.dm.foes) {
    if ((f.hunt || f.room === key) && !game.enemies.some((e) => e.foe === f)) spawnFoe(f);
  }
}
function spawnFoe(f) {
  const room = ROOMS[game.roomIdx];
  const e = spawnEnemy({ type: f.type, elite: true, x: Math.min(room.width - 60, game.hero.x + 260), z: 210 });
  const base = f.type === "goblin" ? { hp: 210, atk: 24, speed: 84 } : { hp: 260, atk: 34, speed: 58 };
  const mul = 1 + 0.15 * f.grow;
  Object.assign(e, { name: f.name, foe: f, elite: true, bars: 3, power: f.power, powerCd: 1.5,
    hp: Math.round(base.hp * mul), maxHp: Math.round(base.hp * mul), atk: Math.round(base.atk * mul), speed: base.speed });
  game.enemies.push(e);
  burstParticles(e.x, e.z, 20, 24, "#ff4757", 110);
  game.bannerText = `仇敌 · ${f.name}`;
  game.bannerSub = f.item ? `带着你的${findItem(f.item).name}` : f.hunt ? "它会一直追着你" : f.grow ? `第 ${f.grow + 1} 次变强` : "它在等你";
  game.bannerTimer = 2.4;
}
export function growFoes() {
  for (const f of game.progress.dm.foes) f.grow = Math.min(MAX_GROW, f.grow + 1);
}
// The extra souls for a foe that had time to grow; its item comes back stronger
export function foeDefeated(e) {
  const p = game.progress, h = game.hero, f = e.foe;
  p.dm.foes = p.dm.foes.filter((x) => x !== f);
  if (f.grow) { p.souls += 100 * f.grow; addPopup(e.x, e.z - 92, `复仇 +${100 * f.grow} 魂`, "#9fe8ff", 1); }
  if (f.item) {
    if (Array.isArray(p.unlocked) && !p.unlocked.includes(f.item)) p.unlocked.push(f.item);
    p.dm.reforged[f.item] = Math.min(MAX_REFORGE, (p.dm.reforged[f.item] || 0) + 1);
    h.loadout[findItem(f.item).slot] = f.item;
    applyLoadout(h);
    addPopup(e.x, e.z - 78, `夺回 ${findItem(f.item).name}，已强化!`, "#ffd347", 1.2);
    sfx.epicBeam();
  }
  writeSave();
}
