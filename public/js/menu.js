import { sfx } from "./audio.js";
import { CLASSES } from "./data/classes.js";
import { EQUIP_SLOTS, RARITY } from "./data/items.js";
import { ROOMS } from "./data/rooms.js";
import { SKILLS } from "./data/skills.js";
import { holderOf, roomName } from "./dm-events.js";
import { applyLoadout, computeStats, equip, itemSkill, skillCooldown, skillCost } from "./equipment.js";
import { getItemIconUrl } from "./icons.js";
import { releaseInput } from "./input.js";
import { collectionStats, isUnlocked } from "./loot.js";
import { FORGE_ATK, MAX_FORGE, MAX_STAT, STATS, TOTAL_FLASKS, abyssUnlocked, buyForge, buyLevel, canEquip, forgeCost, level, levelCost } from "./progress.js";
import { exportSave, importSave, resetCurrent, writeSave } from "./save.js";
import { game } from "./state.js";
import { startRun, travelTo } from "./world.js";

const panel = document.getElementById("menu");
const SLOT_IDS = Object.keys(EQUIP_SLOTS);
const view = { atFire: false, page: "equip", slot: "weapon", index: 0, note: "", confirmReset: false, pendingImport: null };

// Each page lists rows ({ html, act, cls }) and may add a footer. Only `equip` exists away from a bonfire.
const PAGES = {
  level: { name: "升级", rows: levelRows, footer: levelFooter },
  forge: { name: "强化", rows: forgeRows, footer: forgeFooter },
  equip: { name: "装备", rows: equipRows, footer: equipFooter },
  flask: { name: "瓶子", rows: flaskRows, footer: () => `恢复瓶共 ${TOTAL_FLASKS} 瓶，在篝火休息时补满。` },
  travel: { name: "传送", rows: travelRows, footer: () => "只能前往已经休息过的篝火。" },
  records: { name: "战绩", rows: recordsRows, footer: recordsFooter },
  save: { name: "存档", rows: saveRows, footer: () => "进度自动保存在当前浏览器里。建议定期导出备份。" },
};
const pageIds = () => (view.atFire ? Object.keys(PAGES) : ["equip"]);

function iconHtml(id, rarity, locked = false) {
  const url = getItemIconUrl(id);
  const col = locked ? "#4e4663" : (RARITY[rarity]?.color || "#9a91ad");
  return `<span class="item-ico${locked ? " locked" : ""}" style="border-color:${col}">${url ? `<img src="${url}" alt="" />` : ""}</span>`;
}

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
        if (full) { sfx.uiDeny(); return "这项已经满级"; }
        if (!buyLevel(p, k)) { sfx.uiDeny(); return `魂不够，还差 ${cost - p.souls}`; }
        applyLoadout(h);
        sfx.levelUp();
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
      html: `<div class="item-row">${iconHtml(id, item.rarity, locked || !!stolen)}<div class="item-body"><b style="color:${RARITY[item.rarity].color}">${locked ? "🔒 " : ""}${item.name}${plusOf(id)}</b><i>${stolen ? "被夺走了" : locked ? "未获得" : full ? "已满级" : `${cost} 魂`}</i><span>攻击 ${full ? atk : `${atk} → ${atk + FORGE_ATK}`}</span></div></div>`,
      act: () => {
        if (stolen) { sfx.uiDeny(); return "打败盗贼拿回来才能强化"; }
        if (locked) { sfx.uiDeny(); return "刷宝模式下需先掉落解锁这把武器"; }
        if (full) { sfx.uiDeny(); return "这把武器已经满级"; }
        if (!buyForge(h.classId, p, id)) { sfx.uiDeny(); return `魂不够，还差 ${cost - p.souls}`; }
        applyLoadout(h);
        sfx.forge();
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
      if (!canChangeGear()) { sfx.uiDeny(); return "战斗区域不能换装，请回到营地或祭坛"; }
      equip(h, slot, id);
      sfx.equip();
      return "";
    };
    const cls = h.loadout[slot] === id ? "worn" : "";
    if (!item) return { cls, act, html: `<div class="item-row"><span class="item-ico empty">✕</span><div class="item-body"><b>不装备</b><span>清空该槽位</span></div></div>` };
    const thief = holderOf(game.progress, id);
    if (thief) return { cls: "off", act: () => { sfx.uiDeny(); return "打败盗贼才能拿回来"; }, html: `<div class="item-row">${iconHtml(id, item.rarity, true)}<div class="item-body"><b>${item.name}</b><i>被夺走了</i><span>在${roomName(thief.room)}找到盗贼，可以夺回并强化</span></div></div>` };
    if (!isUnlocked(game.progress, id)) {
      const r = RARITY[item.rarity];
      return { cls: "off", act: () => { sfx.uiDeny(); return "刷宝冒险模式下需打怪、开宝箱或击败 Boss 掉落解锁"; }, html: `<div class="item-row">${iconHtml(id, item.rarity, true)}<div class="item-body"><b>🔒 ${item.name}</b><i style="color:${r.color}">${r.name} · 未获得</i><span>打怪、精英、宝箱或击败 Boss 爆装解锁（可在战绩/暂停切换练习模式）</span></div></div>` };
    }
    const r = RARITY[item.rarity], { key, key2 } = EQUIP_SLOTS[slot];
    const skillLine = (k, sk) => (sk ? `<span class="skill"><kbd>${k}</kbd> ${sk.name}：${sk.desc}</span>` : "");
    const atk = item.atk ? ` · 攻击 ${item.atk > 0 ? "+" : ""}${item.atk}` : "";
    return { cls, act, html: `<div class="item-row">${iconHtml(id, item.rarity, false)}<div class="item-body"><b style="color:${r.color}">${item.name}${plusOf(id)}</b><i>${r.name}${atk}</i>
      ${skillLine(key, SKILLS[itemSkill(item, h.classId)])}${skillLine(key2, SKILLS[item.skill2])}
      ${item.desc ? `<span>${item.desc}</span>` : ""}</div></div>` };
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
      act: () => { p.flasks.hp = h.hpPots = hp; p.flasks.mp = h.mpPots = i; sfx.uiConfirm(); return ""; },
    };
  });
}

function travelRows() {
  const p = game.progress, here = ROOMS[game.roomIdx].key;
  return ROOMS.filter((r) => p.visited.includes(r.key)).map((r) => ({
    cls: r.key === here ? "worn" : "",
    html: `<b>${r.name}</b>`,
    act: () => {
      if (r.key === here) { sfx.uiDeny(); return "你就在这里"; }
      closeMenu(true);
      travelTo(r.key);
      return "";
    },
  }));
}

function recordsRows() {
  const p = game.progress, h = game.hero;
  const r1 = p.records?.area1, r2 = p.records?.area2;
  const col = collectionStats(h.classId, p);
  const canAbyss = abyssUnlocked(p);
  return [
    {
      cls: r1 ? "worn" : "off",
      html: `<b>第一区域 · 暗影地牢</b><i>${r1 ? `最高评价 ${r1.bestRank} · 最快 ${r1.bestTime.toFixed(1)}s` : "尚未通关"}</i><span>累计通关 ${r1?.clears || 0} 次 · 领主：暗影牛头巨兽</span>`,
      act: () => { sfx.uiMove(); return r1 ? `暗影地牢最佳战绩：${r1.bestRank}（${r1.bestTime.toFixed(1)} 秒）` : "击败深渊领主殿 Boss 即可解锁第二区域"; },
    },
    {
      cls: r2 ? "worn" : "off",
      html: `<b>第二区域 · 寒霜古墓</b><i>${r2 ? `最高评价 ${r2.bestRank} · 最快 ${r2.bestTime.toFixed(1)}s` : "尚未征服"}</i><span>累计征服 ${r2?.clears || 0} 次 · 领主：永冻霜骸领主</span>`,
      act: () => { sfx.uiMove(); return r2 ? `寒霜古墓最佳战绩：${r2.bestRank}（${r2.bestTime.toFixed(1)} 秒）` : "通关第一区域后，从营地左侧传送门进入寒霜古墓"; },
    },
    {
      cls: canAbyss ? (p.abyss ? "worn" : "") : "off",
      html: `<b>🔥 深渊试炼 (NG+)：${canAbyss ? (p.abyss ? "已开启" : "已关闭") : "🔒 未解锁"}</b><i>${canAbyss ? "点击切换" : "征服二区解锁"}</i><span>开启后敌人生命 +35%、攻击 +20%；击杀魂 +50%，稀有/史诗爆率大幅提升</span>`,
      act: () => {
        if (!canAbyss) { sfx.uiDeny(); return "征服第二区域「寒霜古墓」后自动解锁深渊试炼"; }
        p.abyss = !p.abyss;
        sfx.uiConfirm();
        return p.abyss ? "深渊试炼已开启！踏出营地迎接真正的试炼" : "深渊试炼已关闭，恢复标准难度";
      },
    },
    {
      cls: p.lootMode ? "worn" : "",
      html: `<b>装备模式：${p.lootMode ? "⚔ 刷宝冒险模式" : "🎯 全装练习模式"}</b><i>图鉴 ${col.count}/${col.total}</i><span>刷宝模式通过打怪、宝箱、Boss 爆装解锁；练习模式直接开放全装备试招</span>`,
      act: () => {
        p.lootMode = !p.lootMode;
        if (p.lootMode) {
          const def = CLASSES[h.classId].loadout;
          for (const slot in p.loadout) {
            if (p.loadout[slot] && !isUnlocked(p, p.loadout[slot])) p.loadout[slot] = def[slot];
          }
          applyLoadout(h);
        }
        sfx.uiConfirm();
        return p.lootMode ? "已切换为「刷宝冒险模式」：通过打怪/宝箱/Boss 爆装解锁！" : "已切换为「全装练习模式」：全部装备自由搭配";
      },
    },
  ];
}
function recordsFooter() {
  const p = game.progress, col = collectionStats(game.hero.classId, p);
  return `${CLASSES[game.hero.classId].name} · 总通关 <em>${p.clears}</em> 次 · 装备收集 <em>${col.count}/${col.total}</em>`;
}

function saveRows() {
  const p = game.progress, h = game.hero;
  const col = collectionStats(h.classId, p);
  const rows = [
    { html: `<b>装备获取模式：${p.lootMode ? "刷宝冒险模式" : "全装练习模式"}</b><span>当前已收集图鉴 ${col.count}/${col.total}；点击切换为「${p.lootMode ? "全装练习" : "刷宝冒险（未掉落装备锁定）"}」</span>`, act: () => {
      p.lootMode = !p.lootMode;
      if (p.lootMode) {
        const def = CLASSES[h.classId].loadout;
        for (const slot in p.loadout) {
          if (p.loadout[slot] && !isUnlocked(p, p.loadout[slot])) p.loadout[slot] = def[slot];
        }
        applyLoadout(h);
      }
      sfx.uiConfirm();
      return p.lootMode ? "已切换为「刷宝冒险模式」：通过打怪/宝箱/Boss 爆装解锁！" : "已切换为「全装练习模式」：全部装备自由搭配";
    } },
    { html: "<b>导出存档</b><span>下载一个 JSON 备份文件</span>", act: () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([exportSave()], { type: "application/json" }));
      a.download = "crimson-blade-save.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      sfx.uiConfirm();
      return "已导出存档备份";
    } },
    { html: view.pendingImport
      ? `<b style="color:#ffd347">⚠ 确认覆盖导入：${view.pendingImport.name}</b><span>再次点击立即导入并覆盖当前全部进度（切换页面取消）</span>`
      : "<b>导入存档</b><span>选择备份文件覆盖当前进度</span>",
    act: () => {
      if (view.pendingImport) {
        const text = view.pendingImport.text;
        view.pendingImport = null;
        try {
          importSave(text);
          sfx.levelUp();
          closeMenu(true);
          startRun();
        } catch (err) {
          sfx.uiDeny();
          return `导入失败，当前进度没有改动：${err.message}`;
        }
        return "";
      }
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".json,application/json";
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) return;
        view.pendingImport = { name: file.name, text: await file.text() };
        view.note = `已选中「${file.name}」，再次点击确认覆盖当前进度`;
        sfx.uiMove();
        draw();
      };
      input.click();
      return "";
    } },
    { cls: view.confirmReset ? "danger" : "",
      html: view.confirmReset
        ? `<b style="color:#ff5e6c">⚠ 再次点击确认：清空「${CLASSES[h.classId].name}」全部进度</b><span>此操作不可撤销（按其他选项或关闭即取消）</span>`
        : "<b>重置当前角色进度</b><span>清空等级、魂、装备解锁与篝火，从头开始</span>",
      act: () => {
        if (!view.confirmReset) {
          view.confirmReset = true;
          sfx.uiDeny();
          return "请再次点击以确认重置进度";
        }
        view.confirmReset = false;
        resetCurrent();
        sfx.uiCancel();
        closeMenu(true);
        startRun();
        return "";
      } },
  ];
  return rows;
}

// ---- navigation
function openPage(page) {
  view.page = page;
  view.note = "";
  view.confirmReset = false;
  view.pendingImport = null;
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
  sfx.uiConfirm();
  panel.hidden = false;
  draw();
}

export function closeMenu(silent = false) {
  if (game.mode !== "menu") return;
  game.mode = "play";
  view.confirmReset = false;
  view.pendingImport = null;
  if (!silent) sfx.uiCancel();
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
  if (code === "Tab") { openPage(cycle(pageIds(), view.page, 1)); sfx.uiMove(); }
  else if (code === "ArrowLeft" || code === "KeyA") { sideways(-1); sfx.uiMove(); }
  else if (code === "ArrowRight" || code === "KeyD") { sideways(1); sfx.uiMove(); }
  else if (code === "ArrowUp" || code === "KeyW") { view.index = (view.index + count - 1) % count; view.confirmReset = false; sfx.uiMove(); }
  else if (code === "ArrowDown" || code === "KeyS") { view.index = (view.index + 1) % count; view.confirmReset = false; sfx.uiMove(); }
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
  else if (b.dataset.page) { openPage(b.dataset.page); sfx.uiMove(); draw(); }
  else if (b.dataset.slot) { openSlot(b.dataset.slot); sfx.uiMove(); draw(); }
  else choose(+b.dataset.i);
});
