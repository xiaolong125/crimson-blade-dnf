import { CLASSES } from "./data/classes.js";
import { EQUIP_SLOTS, RARITY } from "./data/items.js";
import { ROOMS } from "./data/rooms.js";
import { SKILLS } from "./data/skills.js";
import { holderOf, roomName } from "./dm-events.js";
import { applyLoadout, computeStats, equip, itemSkill, skillCooldown, skillCost } from "./equipment.js";
import { releaseInput } from "./input.js";
import { collectionStats, isUnlocked } from "./loot.js";
import { FORGE_ATK, MAX_FORGE, MAX_STAT, STATS, TOTAL_FLASKS, buyForge, buyLevel, canEquip, forgeCost, level, levelCost } from "./progress.js";
import { exportSave, importSave, resetCurrent, writeSave } from "./save.js";
import { game } from "./state.js";
import { startRun, travelTo } from "./world.js";

const panel = document.getElementById("menu");
const SLOT_IDS = Object.keys(EQUIP_SLOTS);
const view = { atFire: false, page: "equip", slot: "weapon", index: 0, note: "" };

// Each page lists rows ({ html, act, cls }) and may add a footer. Only `equip` exists away from a bonfire.
const PAGES = {
  level: { name: "升级", rows: levelRows, footer: levelFooter },
  forge: { name: "强化", rows: forgeRows, footer: forgeFooter },
  equip: { name: "装备", rows: equipRows, footer: equipFooter },
  flask: { name: "瓶子", rows: flaskRows, footer: () => `恢复瓶共 ${TOTAL_FLASKS} 瓶，在篝火休息时补满。` },
  travel: { name: "传送", rows: travelRows, footer: () => "只能前往已经休息过的篝火。" },
  save: { name: "存档", rows: saveRows, footer: () => "进度自动保存在这个浏览器里。清除浏览器数据会丢失存档，建议定期导出。" },
};
const pageIds = () => (view.atFire ? Object.keys(PAGES) : ["equip"]);

function levelRows() {
  const p = game.progress, h = game.hero, cost = levelCost(p);
  const now = computeStats(h.classId, h.loadout, p.levels, p);
  const show = { vit: "maxHp", end: "maxStamina", str: "atk", foc: "maxMp" };
  return Object.keys(STATS).map((k) => {
    const full = p.levels[k] >= MAX_STAT;
    const next = computeStats(h.classId, h.loadout, { ...p.levels, [k]: p.levels[k] + 1 }, p);
    return {
      cls: full || p.souls < cost ? "off" : "",
      html: `<b>${STATS[k].name} ${p.levels[k]}</b><i>${full ? "已满级" : `${now[show[k]]} → ${next[show[k]]}`}</i><span>${STATS[k].desc}</span>`,
      act: () => {
        if (full) return "这项已经满级";
        if (!buyLevel(p, k)) return `魂不够，还差 ${cost - p.souls}`;
        applyLoadout(h);
        return `${STATS[k].name}提升了`;
      },
    };
  });
}
function levelFooter() {
  const p = game.progress;
  return `等级 ${level(p)}　持有 <em>${p.souls}</em> 魂　下一级需要 <em>${levelCost(p)}</em> 魂`;
}

const plusOf = (id) => (game.progress.forged[id] ? ` +${game.progress.forged[id]}` : "") + "★".repeat(game.progress.dm.reforged[id] || 0);

function forgeRows() {
  const p = game.progress, h = game.hero;
  return options("weapon").map((id) => {
    const item = EQUIP_SLOTS.weapon.items[id], full = p.forged[id] >= MAX_FORGE, cost = forgeCost(p, id), stolen = holderOf(p, id);
    const locked = !isUnlocked(p, id);
    const atk = computeStats(h.classId, { ...h.loadout, weapon: id }, p.levels, p).atk;
    return {
      cls: h.loadout.weapon === id ? "worn" : full || stolen || locked || p.souls < cost ? "off" : "",
      html: `<b style="color:${RARITY[item.rarity].color}">${locked ? "🔒 " : ""}${item.name}${plusOf(id)}</b><i>${stolen ? "被夺走了" : locked ? "未获得" : full ? "已满级" : `${cost} 魂`}</i><span>攻击 ${full ? atk : `${atk} → ${atk + FORGE_ATK}`}</span>`,
      act: () => {
        if (stolen) return "打败盗贼拿回来才能强化";
        if (locked) return "刷宝模式下需先掉落解锁这把武器";
        if (full) return "这把武器已经满级";
        if (!buyForge(h.classId, p, id)) return `魂不够，还差 ${cost - p.souls}`;
        applyLoadout(h);
        return `${item.name}强化到 +${p.forged[id]}`;
      },
    };
  });
}
function forgeFooter() {
  return `持有 <em>${game.progress.souls}</em> 魂　每级攻击 +${FORGE_ATK}，最高 +${MAX_FORGE}，每把武器单独强化<br>★ 是从盗贼手里夺回或赌赢得来的强化，和这里的等级叠加`;
}

// Weapon and relic fill skill keys, so only the passive slots offer "empty"
function options(slot) {
  const { classId } = game.hero;
  const ids = Object.keys(EQUIP_SLOTS[slot].items).filter((id) => canEquip(classId, slot, id));
  return canEquip(classId, slot, null) ? [null, ...ids] : ids;
}
const canChangeGear = () => !!ROOMS[game.roomIdx].safe;

function equipRows() {
  const h = game.hero, slot = view.slot;
  return options(slot).map((id) => {
    const item = EQUIP_SLOTS[slot].items[id];
    const act = () => {
      if (!canChangeGear()) return "战斗区域不能换装，请回到营地或祭坛";
      equip(h, slot, id);
      return "";
    };
    const cls = h.loadout[slot] === id ? "worn" : "";
    if (!item) return { cls, act, html: "<b>不装备</b>" };
    const thief = holderOf(game.progress, id);
    if (thief) return { cls: "off", act: () => "打败盗贼才能拿回来", html: `<b>${item.name}</b><i>被夺走了</i><span>在${roomName(thief.room)}找到盗贼，可以夺回并强化</span>` };
    if (!isUnlocked(game.progress, id)) {
      const r = RARITY[item.rarity];
      return { cls: "off", act: () => "刷宝模式下需打怪、开宝箱或击败 Boss 掉落解锁", html: `<b>🔒 ${item.name}</b><i style="color:${r.color}">${r.name} · 未获得</i><span>刷怪、精英、宝箱或 Boss 掉落解锁（可在篝火→存档切换试玩模式）</span>` };
    }
    const r = RARITY[item.rarity], { key, key2 } = EQUIP_SLOTS[slot];
    const skillLine = (k, sk) => (sk ? `<span class="skill"><kbd>${k}</kbd> ${sk.name}：${sk.desc}</span>` : "");
    const atk = item.atk ? ` · 攻击 ${item.atk > 0 ? "+" : ""}${item.atk}` : "";
    return { cls, act, html: `<b style="color:${r.color}">${item.name}${plusOf(id)}</b><i>${r.name}${atk}</i>
      ${skillLine(key, SKILLS[itemSkill(item, h.classId)])}${skillLine(key2, SKILLS[item.skill2])}
      ${item.desc ? `<span>${item.desc}</span>` : ""}` };
  });
}
// Differences the highlighted item would make are shown as "now → then"
function equipFooter() {
  const h = game.hero;
  const next = computeStats(h.classId, { ...h.loadout, [view.slot]: options(view.slot)[view.index] }, h.levels, game.progress);
  const diff = (a, b) => (a === b ? `${a}` : `${a} → <em>${b}</em>`);
  const skill = (slot) => `${SKILLS[h.slots[slot]].name}（${skillCost(h, h.slots[slot])} 蓝 / ${skillCooldown(h, slot).toFixed(1)} 秒）`;
  const col = collectionStats(h.classId, game.progress);
  const modeTag = game.progress.lootMode ? "刷宝解锁" : "全装试玩";
  return `生命 ${diff(h.maxHp, next.maxHp)}　攻击 ${diff(h.atk, next.atk)}　图鉴 <em>${col.count}/${col.total}</em>（${modeTag}）<br>U ${skill("weapon")}　再按 U ${skill("weapon2")}　I ${skill("relic")}<br>职业技能：K ${skill("launcher")}　再按 K ${skill("talent")}　O ${skill("awaken")}`;
}

function flaskRows() {
  const p = game.progress, h = game.hero;
  return Array.from({ length: TOTAL_FLASKS + 1 }, (_, i) => {
    const hp = TOTAL_FLASKS - i;
    return {
      cls: p.flasks.hp === hp ? "worn" : "",
      html: `<b>红瓶 ${hp}　蓝瓶 ${i}</b>`,
      act: () => { p.flasks.hp = h.hpPots = hp; p.flasks.mp = h.mpPots = i; return ""; },
    };
  });
}

function travelRows() {
  const p = game.progress, here = ROOMS[game.roomIdx].key;
  return ROOMS.filter((r) => p.visited.includes(r.key)).map((r) => ({
    cls: r.key === here ? "worn" : "",
    html: `<b>${r.name}</b>`,
    act: () => {
      if (r.key === here) return "你就在这里";
      closeMenu();
      travelTo(r.key);
      return "";
    },
  }));
}

function saveRows() {
  const p = game.progress, h = game.hero;
  const col = collectionStats(h.classId, p);
  return [
    { html: `<b>装备获取模式：${p.lootMode ? "刷宝解锁模式" : "全装试玩模式"}</b><span>当前已收集图鉴 ${col.count}/${col.total}；点击切换为「${p.lootMode ? "全装试玩" : "刷宝解锁（未掉落装备锁定）"}」</span>`, act: () => {
      p.lootMode = !p.lootMode;
      if (p.lootMode) {
        const def = CLASSES[h.classId].loadout;
        for (const slot in p.loadout) {
          if (p.loadout[slot] && !isUnlocked(p, p.loadout[slot])) p.loadout[slot] = def[slot];
        }
        applyLoadout(h);
      }
      return p.lootMode ? "已切换为「刷宝解锁模式」：通过打怪/宝箱/Boss 爆装解锁！" : "已切换为「全装试玩模式」：全部装备自由搭配";
    } },
    { html: "<b>导出存档</b><span>下载一个备份文件</span>", act: () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([exportSave()], { type: "application/json" }));
      a.download = "crimson-blade-save.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      return "已导出";
    } },
    { html: "<b>导入存档</b><span>用备份文件覆盖当前进度</span>", act: () => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".json,application/json";
      input.onchange = async () => {
        const file = input.files[0];
        if (!file || !confirm("导入会覆盖当前全部进度，确定吗？")) return;
        try {
          importSave(await file.text());
          closeMenu();
          startRun();
        } catch (err) {
          view.note = `导入失败，当前进度没有改动：${err.message}`;
          draw();
        }
      };
      input.click();
      return "";
    } },
    { html: "<b>重置进度</b><span>清空等级、魂和篝火，从头开始</span>", act: () => {
      if (!confirm("确定要清空当前角色的全部进度吗？此操作不能撤销。")) return "";
      resetCurrent();
      closeMenu();
      startRun();
      return "";
    } },
  ];
}

// ---- navigation
function openPage(page) {
  view.page = page;
  view.note = "";
  view.index = Math.max(0, PAGES[page].rows().findIndex((r) => r.cls === "worn"));
}
function openSlot(slot) {
  view.slot = slot;
  openPage("equip");
}

export function openMenu(atFire) {
  if (game.mode !== "play") return;
  game.mode = "menu";
  view.atFire = atFire;
  releaseInput();
  openPage(atFire ? "level" : "equip");
  panel.hidden = false;
  draw();
}

export function closeMenu() {
  if (game.mode !== "menu") return;
  game.mode = "play";
  panel.hidden = true;
}

export function toggleMenu() {
  if (game.mode === "menu") closeMenu(); else openMenu(false);
}

function choose(index) {
  view.index = index;
  view.note = PAGES[view.page].rows()[index].act();
  if (game.mode !== "menu") return; // the action closed the menu
  writeSave();
  draw();
}

const cycle = (list, item, d) => list[(list.indexOf(item) + d + list.length) % list.length];

export function handleMenuKey(code) {
  const count = PAGES[view.page].rows().length;
  const sideways = (d) => (view.page === "equip" ? openSlot(cycle(SLOT_IDS, view.slot, d)) : openPage(cycle(pageIds(), view.page, d)));
  if (code === "KeyB" || code === "Escape" || code === "KeyF") return closeMenu();
  if (code === "Tab") openPage(cycle(pageIds(), view.page, 1));
  else if (code === "ArrowLeft" || code === "KeyA") sideways(-1);
  else if (code === "ArrowRight" || code === "KeyD") sideways(1);
  else if (code === "ArrowUp" || code === "KeyW") view.index = (view.index + count - 1) % count;
  else if (code === "ArrowDown" || code === "KeyS") view.index = (view.index + 1) % count;
  else if (code === "Enter" || code === "Space" || code === "KeyJ") return choose(view.index);
  else return;
  draw();
}

function draw() {
  const h = game.hero, page = PAGES[view.page], rows = page.rows();
  const tabs = pageIds().map((id) => `<button data-page="${id}" class="${id === view.page ? "on" : ""}">${PAGES[id].name}</button>`).join("");
  const slots = view.page !== "equip" ? "" : `<nav>${SLOT_IDS.map((s) => {
    const worn = EQUIP_SLOTS[s].items[h.loadout[s]];
    return `<button data-slot="${s}" class="${s === view.slot ? "on" : ""}"><small>${EQUIP_SLOTS[s].name}</small>${worn ? worn.name : "空"}</button>`;
  }).join("")}</nav>`;
  panel.innerHTML = `<div class="box">
    <header><div class="tabs">${tabs}</div><button class="btn" data-close>关闭 (B)</button></header>
    ${slots}
    <div class="list">${rows.map((r, i) => `<button class="item ${r.cls || ""}${i === view.index ? " cursor" : ""}" data-i="${i}">${r.html}</button>`).join("")}</div>
    <footer>${view.note || game.saveNotice ? `<strong></strong>` : ""}${page.footer()}<small>${pageIds().length > 1 ? "Tab 换页　" : ""}方向键选择　Enter 确认　B 关闭</small></footer>
  </div>`;
  // Set as text: an import error can quote the file it came from
  const note = panel.querySelector("footer strong");
  if (note) note.textContent = view.note || game.saveNotice;
  panel.querySelector(".cursor")?.scrollIntoView({ block: "nearest" });
}

panel.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) { if (e.target === panel) closeMenu(); return; }
  if (b.dataset.close !== undefined) closeMenu();
  else if (b.dataset.page) { openPage(b.dataset.page); draw(); }
  else if (b.dataset.slot) { openSlot(b.dataset.slot); draw(); }
  else choose(+b.dataset.i);
});
