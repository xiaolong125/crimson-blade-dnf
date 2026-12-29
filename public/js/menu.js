import { canEquip, computeStats, equip, skillCooldown, skillCost } from "./equipment.js";
import { EQUIP_SLOTS, RARITY } from "./data/items.js";
import { SKILLS } from "./data/skills.js";
import { releaseInput } from "./input.js";
import { game } from "./state.js";

const panel = document.getElementById("equip");
const SLOT_IDS = Object.keys(EQUIP_SLOTS);
const view = { slot: "weapon", index: 0 };

// Weapon and relic fill skill keys, so only the passive slots offer "empty"
function options(slot) {
  const { classId } = game.hero;
  const ids = Object.keys(EQUIP_SLOTS[slot].items).filter((id) => canEquip(classId, slot, id));
  return canEquip(classId, slot, null) ? [null, ...ids] : ids;
}

function selectSlot(slot) {
  view.slot = slot;
  view.index = Math.max(0, options(slot).indexOf(game.hero.loadout[slot]));
}

export function openEquip() {
  if (game.mode !== "play") return;
  game.mode = "equip";
  releaseInput();
  selectSlot(view.slot);
  panel.hidden = false;
  draw();
}

export function closeEquip() {
  if (game.mode !== "equip") return;
  game.mode = "play";
  panel.hidden = true;
}

export function toggleEquip() {
  if (game.mode === "equip") closeEquip(); else openEquip();
}

function choose(index) {
  view.index = index;
  equip(game.hero, view.slot, options(view.slot)[index]);
  draw();
}

export function handleEquipKey(code) {
  const count = options(view.slot).length;
  const turn = (d) => selectSlot(SLOT_IDS[(SLOT_IDS.indexOf(view.slot) + d + SLOT_IDS.length) % SLOT_IDS.length]);
  if (code === "KeyB" || code === "Tab" || code === "Escape") return closeEquip();
  if (code === "ArrowLeft" || code === "KeyA") turn(-1);
  else if (code === "ArrowRight" || code === "KeyD") turn(1);
  else if (code === "ArrowUp" || code === "KeyW") view.index = (view.index + count - 1) % count;
  else if (code === "ArrowDown" || code === "KeyS") view.index = (view.index + 1) % count;
  else if (code === "Enter" || code === "Space" || code === "KeyJ") return choose(view.index);
  draw();
}

function itemCard(slot, id, i) {
  const h = game.hero, item = EQUIP_SLOTS[slot].items[id];
  const cls = `item${i === view.index ? " cursor" : ""}${h.loadout[slot] === id ? " worn" : ""}`;
  if (!item) return `<button class="${cls}" data-i="${i}"><b>不装备</b></button>`;
  const r = RARITY[item.rarity], sk = SKILLS[item.skill];
  const atk = item.atk ? ` · 攻击 ${item.atk > 0 ? "+" : ""}${item.atk}` : "";
  return `<button class="${cls}" data-i="${i}">
    <b style="color:${r.color}">${item.name}</b><i>${r.name}${atk}</i>
    ${sk ? `<span class="skill"><kbd>${EQUIP_SLOTS[slot].key}</kbd> ${sk.name}：${sk.desc}</span>` : ""}
    ${item.desc ? `<span>${item.desc}</span>` : ""}
  </button>`;
}

// Stat line; differences the highlighted item would make are shown as "now → then"
function summary() {
  const h = game.hero, next = computeStats(h.classId, { ...h.loadout, [view.slot]: options(view.slot)[view.index] });
  const diff = (a, b) => (a === b ? `${a}` : `${a} → <em>${b}</em>`);
  const skill = (slot) => {
    const sk = SKILLS[h.slots[slot]];
    return `${sk.name}（${skillCost(h, h.slots[slot])} 蓝 / ${skillCooldown(h, slot).toFixed(1)} 秒）`;
  };
  return `生命 ${diff(h.maxHp, next.maxHp)}　攻击 ${diff(h.atk, next.atk)}<br>U ${skill("weapon")}　I ${skill("relic")}`;
}

function draw() {
  const h = game.hero;
  panel.innerHTML = `<div class="box">
    <header><strong>装备</strong><button class="btn" data-close>关闭 (B)</button></header>
    <nav>${SLOT_IDS.map((s) => {
      const worn = EQUIP_SLOTS[s].items[h.loadout[s]];
      return `<button data-slot="${s}" class="${s === view.slot ? "on" : ""}"><small>${EQUIP_SLOTS[s].name}</small>${worn ? worn.name : "空"}</button>`;
    }).join("")}</nav>
    <div class="list">${options(view.slot).map((id, i) => itemCard(view.slot, id, i)).join("")}</div>
    <footer>${summary()}<small>← → 换栏位　↑ ↓ 选择　Enter 装备　B 关闭</small></footer>
  </div>`;
  panel.querySelector(".cursor")?.scrollIntoView({ block: "nearest" });
}

panel.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) { if (e.target === panel) closeEquip(); return; }
  if (b.dataset.close !== undefined) closeEquip();
  else if (b.dataset.slot) { selectSlot(b.dataset.slot); draw(); }
  else choose(+b.dataset.i);
});
