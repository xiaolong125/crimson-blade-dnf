import { IMG } from "./assets.js";
import { H, W } from "./config.js";
import { CHAINS, CLASSES } from "./data/classes.js";
import { isBoss } from "./data/enemies.js";
import { ROOMS, areaOf, hasNextInArea } from "./data/rooms.js";
import { SKILLS } from "./data/skills.js";
import { BOONS, CURSES, WAGERS, findItem, sealed } from "./dm-events.js";
import { dm } from "./dungeon-master.js";
import { LINK_WINDOW, activeSlot, skillCooldown, skillCost } from "./equipment.js";
import { currentHint } from "./hints.js";
import { getBasicIconCanvas, getSkillIconCanvas } from "./icons.js";
import { collectionStats } from "./loot.js";
import { abyssUnlocked, level } from "./progress.js";
import { charProgress, currentClassId, hasCharProgress, hasProgress } from "./save.js";
import { TEXT, ctx, uiFont } from "./screen.js";
import { game } from "./state.js";

export const CLASS_ORDER = ["swordsman", "striker", "ranger", "mage"];

// Shared hitboxes for the 4-hero title screen so rendering and click/tap stay in sync
export const TITLE_LAYOUT = {
  cards: CLASS_ORDER.map((id, i) => ({ id, x: 7 + i * 118, y: 40, w: 112, h: 150 })),
  startBtn: { x: 144, y: 222, w: 192, h: 26 },
  modeBtn: { x: 12, y: 224, w: 122, h: 22 },
  abyssBtn: { x: 346, y: 224, w: 122, h: 22 },
};

function renderRoomInfo(r) {
  const isAbyss = !!game.progress?.abyss;
  const bw = isAbyss ? 142 : 126;
  ctx.fillStyle = "rgba(12, 10, 18, 0.80)";
  ctx.fillRect(6, 6, bw, 22);
  ctx.strokeStyle = isAbyss ? "#d93644" : "#4c3e68"; ctx.lineWidth = 0.6;
  ctx.strokeRect(6.3, 6.3, bw - 0.6, 21.4);
  ctx.fillStyle = "#f5c249";
  ctx.font = uiFont(TEXT.body, true);
  ctx.fillText(r.safe ? r.name : `${r.title} ${r.name}`, 10, 15.8);
  if (isAbyss) {
    ctx.fillStyle = "#ff4757";
    ctx.font = uiFont(TEXT.tiny, true);
    ctx.fillText("深渊", 124, 15.5);
  }
  ctx.fillStyle = "#b8aecf";
  ctx.font = uiFont(TEXT.small);
  ctx.fillText(`魂 ${game.progress.souls}`, 10, 24.8);
}

// The dungeon master's active rules, under the room box
function renderRules() {
  const { twist, wager, wound } = game.progress.dm;
  const rules = [
    twist && ["#ff8590", `咒 ${CURSES[twist.curse]} · 剩 ${twist.rooms} 场`],
    twist?.boon && ["#9fe08a", `赐 ${BOONS[twist.boon]}`],
    wager && ["#ffd347", `赌 ${WAGERS[wager.id]} · 输则${{ souls: `丢 ${wager.lose.amount} 魂`, item: `丢${findItem(wager.lose.item)?.name}`, half_hp: "半血", hunter: "被追杀" }[wager.lose.type]}`],
    wound && ["#ff8590", "债 半血开场，打赢一场才解除"],
    dm.asking && game.roomCleared && ["#c98a94", "地下城主正在盯着你…"],
  ].filter(Boolean);
  ctx.font = uiFont(TEXT.small);
  rules.forEach(([color, line], i) => {
    ctx.fillStyle = "rgba(12, 10, 18, 0.78)"; ctx.fillRect(6, 31 + i * 12, 150, 11);
    ctx.fillStyle = color; ctx.fillText(line, 10, 39 + i * 12);
  });
}

// The rooms of the current area, top right
function renderMinimap(r) {
  const fsOn = document.body.classList.contains("fs-mode");
  const area = areaOf(r);
  const areaRooms = ROOMS.map((rm, idx) => ({ rm, idx })).filter(({ rm }) => areaOf(rm) === area);
  const mx = W - 6 - areaRooms.length * 20, my = fsOn ? 24 : 8;
  ctx.lineWidth = 0.6;
  for (let i = 0; i < areaRooms.length; i++) {
    const { rm, idx } = areaRooms[i];
    const rx = mx + i * 20;
    ctx.fillStyle = idx < game.roomIdx ? "#397a54" : idx === game.roomIdx ? (area === 2 ? "#3b82f6" : "#e03c48") : "#242033";
    ctx.fillRect(rx, my, 14, 12);
    ctx.strokeStyle = idx === game.roomIdx ? "#ffd347" : "#5a4d75";
    ctx.strokeRect(rx + 0.3, my + 0.3, 13.4, 11.4);
    ctx.fillStyle = "#fff"; ctx.font = uiFont(TEXT.small, true);
    ctx.textAlign = "center";
    ctx.fillText(rm.label, rx + 7, my + 8.8);
    ctx.textAlign = "left";
    if (i < areaRooms.length - 1) {
      ctx.fillStyle = "#6c5f87";
      ctx.fillRect(rx + 14, my + 5, 6, 2);
    }
  }
}

// Stagger gauge of elites and bosses
function renderPoise(target, x, y, w) {
  ctx.fillStyle = "#1c1522";
  ctx.fillRect(x, y, w, 4);
  const frac = target.staggeredT > 0 ? Math.max(0, target.staggeredT / 2.5) : Math.min(1, (target.stagger || 0) / target.maxStagger);
  const flash = target.staggeredT > 0 && Math.floor(game.time * 14) % 2 === 0;
  ctx.fillStyle = target.staggeredT > 0 ? (flash ? "#ffffff" : "#ffd347") : "#f5a623";
  ctx.fillRect(x, y, Math.round(w * frac), 4);
  ctx.fillStyle = "rgba(255,255,255,0.28)";
  ctx.fillRect(x, y, Math.round(w * frac), 1);
}

// Status tags right below the target's bars
function renderBadges(target, x, y) {
  const badges = [];
  if (isBoss(target) && target.parts?.length) {
    for (const part of target.parts) {
      const broken = target.brokenParts?.includes(part.id);
      badges.push([broken ? `${part.name}·破` : part.name, broken ? "#8b819e" : part.color]);
    }
  }
  if (target.staggeredT > 0) badges.push([`破防 ${target.staggeredT.toFixed(1)} 秒`, "#ffd347"]);
  if (target.enraged) badges.push(["狂暴", "#ff4757"]);
  if (target.status?.freeze > 0) badges.push([`冻结 ${target.status.freeze.toFixed(1)} 秒`, "#8cf0ff"]);
  if (target.status?.root > 0) badges.push([`困住 ${target.status.root.toFixed(1)} 秒`, "#8fe08a"]);
  if (target.status?.burn > 0) badges.push([`灼烧 ${target.status.burn.toFixed(0)} 秒`, "#ff8c2e"]);
  if (target.status?.slow > 0) badges.push([`减速 ${target.status.slow.toFixed(0)} 秒`, "#58d5ff"]);
  if (target.superArmor || target.stoneT > 0) badges.push(["霸体", "#ffcf40"]);
  if (!badges.length) return;
  ctx.font = uiFont(TEXT.tiny, true);
  ctx.lineWidth = 0.6;
  for (const [txt, col] of badges) {
    const w = txt.length * 6 + 6;
    ctx.fillStyle = "rgba(10, 8, 16, 0.86)";
    ctx.fillRect(x, y, w, 10);
    ctx.strokeStyle = col;
    ctx.strokeRect(x + 0.3, y + 0.3, w - 0.6, 9.4);
    ctx.fillStyle = col;
    ctx.fillText(txt, x + 3, y + 7.5);
    x += w + 3;
  }
}

// Layered health bar at the top centre, classic arcade style
function renderTargetGauge(target) {
  const targetIsBoss = isBoss(target);
  const hasPoise = target.maxStagger > 0;
  const bw = targetIsBoss ? 196 : 148;
  const bx = Math.round((W - bw) / 2);
  const by = 8;
  const boxH = hasPoise ? 28 : 22;
  ctx.fillStyle = "rgba(10, 8, 16, 0.86)";
  ctx.fillRect(bx - 4, by - 2, bw + 8, boxH);
  ctx.lineWidth = 0.7;
  ctx.strokeStyle = target.staggeredT > 0 ? "#ffd347" : targetIsBoss ? (target.type === "frost_boss" ? "#58d5ff" : "#ff4757") : "#584b70";
  ctx.strokeRect(bx - 3.6, by - 1.6, bw + 7.2, boxH - 0.8);

  ctx.fillStyle = targetIsBoss ? "#ffd347" : "#f0eaf8";
  ctx.font = uiFont(TEXT.small, true);
  ctx.fillText(target.staggeredT > 0 ? `${target.name} · 破防!` : target.name, bx, by + 6.8);

  const bars = target.bars || 1;
  const barHp = target.maxHp / bars;
  const remBars = Math.ceil(target.hp / barHp);
  const curFrac = target.hp <= 0 ? 0 : ((target.hp - (remBars - 1) * barHp) / barHp);
  const palette = ["#e03546", "#f5a623", "#49c964", "#3d9cff", "#b35cff"];

  ctx.fillStyle = "#221a2a";
  ctx.fillRect(bx, by + 10, bw, 7);
  if (remBars > 1) {
    ctx.fillStyle = palette[(remBars - 2) % palette.length];
    ctx.fillRect(bx, by + 10, bw, 7);
  }
  if (remBars >= 1) {
    const lagFrac = Math.min(1, ((target.lagHp ?? target.hp) - (remBars - 1) * barHp) / barHp);
    ctx.fillStyle = "#fff0c8";
    ctx.fillRect(bx, by + 10, Math.round(bw * lagFrac), 7);
    ctx.fillStyle = palette[(remBars - 1) % palette.length];
    ctx.fillRect(bx, by + 10, Math.round(bw * curFrac), 7);
  }
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  ctx.fillRect(bx, by + 10, bw, 2);
  if (bars > 1) {
    ctx.fillStyle = "#ffd347"; ctx.font = uiFont(TEXT.small, true);
    ctx.textAlign = "right";
    ctx.fillText(`×${Math.max(0, remBars)}`, bx + bw, by + 6.8);
    ctx.textAlign = "left";
  }
  if (hasPoise) renderPoise(target, bx, by + 19, bw);
  renderBadges(target, bx, by + boxH + 1);
}

// In safe rooms the class's trick takes the place of the target's health bar
function renderClassTip(r) {
  const h = game.hero;
  const tip = CLASSES[h.classId]?.tip || "F 篝火升级换装 · L 完美闪避必暴击";
  const tw = Math.min(256, tip.length * 7 + 20);
  const tx = Math.round((W - tw) / 2);
  const ty = document.body.classList.contains("fs-mode") ? 25 : 7;
  ctx.fillStyle = "rgba(10, 8, 16, 0.78)";
  ctx.fillRect(tx, ty, tw, 15);
  ctx.lineWidth = 0.6;
  ctx.strokeStyle = "#483a63";
  ctx.strokeRect(tx + 0.3, ty + 0.3, tw - 0.6, 14.4);
  ctx.fillStyle = CLASSES[h.classId]?.accent || "#ffd347";
  ctx.font = uiFont(TEXT.small, true);
  ctx.textAlign = "center";
  ctx.fillText(`✦ ${tip}`, W / 2, ty + 10);
  if (r.key === "camp") {
    const drill = game.maxCombo >= 5
      ? "★ 连招热身完成！向右进「暗影地牢」，或向左进「寒霜古墓」"
      : "木桩练招：J 三连 → 连按 K / U 变招 · L 闪避";
    const dw = Math.min(276, drill.length * 7 + 16);
    const dx = Math.round((W - dw) / 2);
    ctx.fillStyle = "rgba(10, 8, 16, 0.74)";
    ctx.fillRect(dx, ty + 16, dw, 13);
    ctx.fillStyle = game.maxCombo >= 5 ? "#9fe08a" : "#e5dcf8";
    ctx.fillText(drill, W / 2, ty + 24.8);
  }
  ctx.textAlign = "left";
}

// Key hint for new characters, between the rules on the left and the combo counter on the right, below the target's badges
function renderHint() {
  const hint = currentHint();
  if (!hint) return;
  ctx.fillStyle = "rgba(12, 10, 18, 0.86)"; ctx.fillRect(160, 53, 224, 16);
  ctx.lineWidth = 0.7;
  ctx.strokeStyle = "#ffd347"; ctx.strokeRect(160.3, 53.3, 223.4, 15.4);
  ctx.fillStyle = "#ffe9a8"; ctx.font = uiFont(TEXT.body, true); ctx.textAlign = "center";
  ctx.fillText(hint.text(document.body.classList.contains("touch-on")), 272, 64);
  ctx.textAlign = "left";
}

// Top right, below the minimap
function renderCombo() {
  if (game.combo < 2) return;
  const fsOn = document.body.classList.contains("fs-mode");
  const cx = W - 92, cy = fsOn ? 56 : 42;
  const rank = game.combo >= 25 ? "无双!" : game.combo >= 15 ? "狂热!" : game.combo >= 8 ? "漂亮!" : "不错!";
  const comboSz = 18 + Math.round(game.comboPop / 0.14 * 9);
  ctx.font = uiFont(comboSz, true);
  ctx.lineWidth = 2.2; ctx.lineJoin = "round"; ctx.strokeStyle = "rgba(14, 6, 18, 0.9)";
  ctx.strokeText(`${game.combo}`, cx, cy);
  ctx.fillStyle = "#ffd347";
  ctx.fillText(`${game.combo}`, cx, cy);
  ctx.fillStyle = "#ff5e6c";
  ctx.font = uiFont(TEXT.body, true);
  ctx.fillText("连击", cx + 32, cy - 2);
  ctx.fillStyle = "#fff0a8";
  ctx.font = uiFont(TEXT.small, true);
  ctx.fillText(rank, cx, cy + 10);
  // Decay bar
  ctx.fillStyle = "#2b2238";
  ctx.fillRect(cx, cy + 13, 76, 3);
  ctx.fillStyle = "#ff5e6c";
  ctx.fillRect(cx, cy + 13, Math.round(76 * (game.comboTimer / 2.6)), 3);
}

// Flashes while the way to the next room of the area is open
function renderNextArrow() {
  if (!game.roomCleared || !hasNextInArea(game.roomIdx) || Math.floor(game.time * 4) % 2) return;
  ctx.fillStyle = "rgba(12, 10, 20, 0.84)";
  ctx.fillRect(W - 96, 102, 86, 22);
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = "#ffd347"; ctx.strokeRect(W - 95.6, 102.4, 85.2, 21.2);
  ctx.fillStyle = "#ffd347"; ctx.font = uiFont(TEXT.large, true);
  ctx.textAlign = "center";
  ctx.fillText("前进 →", W - 53, 116.5);
  ctx.textAlign = "left";
}

const BUFFS = { lifesteal: ["吸血", "#ff5e6c"], stone: ["霸体", "#ffcf40"], haste: ["急速", "#ff8ae0"] };

// Active buffs, just above the bar
function renderBuffs(h, hy) {
  let bx0 = 6;
  if (h.critNext > 0) {
    ctx.fillStyle = "rgba(12, 18, 28, 0.88)"; ctx.fillRect(bx0, hy - 13, 44, 11);
    ctx.fillStyle = "#7ee8ff"; ctx.font = uiFont(TEXT.small, true);
    ctx.fillText(`必暴 ${h.critNext.toFixed(1)}`, bx0 + 3, hy - 5.2);
    bx0 += 47;
  }
  for (const k in BUFFS) {
    if (!(h.buffs[k] > 0)) continue;
    ctx.fillStyle = "rgba(12, 10, 18, 0.86)"; ctx.fillRect(bx0, hy - 13, 44, 11);
    ctx.fillStyle = BUFFS[k][1]; ctx.font = uiFont(TEXT.small, true);
    ctx.fillText(`${BUFFS[k][0]} ${h.buffs[k].toFixed(1)}`, bx0 + 3, hy - 5.2);
    bx0 += 47;
  }
}

const BAR_X = 34, BAR_W = 94;

function renderPortrait(h, hy, cls) {
  const portX = 6, portY = hy + 2, portS = 24;
  ctx.fillStyle = h.flash > 0 ? "#7a1420" : "#1b1629";
  ctx.fillRect(portX, portY, portS, portS);
  const pSp = IMG[cls.sprites]?.idle0;
  if (pSp) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(portX + 1, portY + 1, portS - 2, portS - 2);
    ctx.clip();
    const sc = 0.68;
    const dw = Math.round(pSp.w * sc), dh = Math.round(pSp.h * sc);
    const headBias = h.classId === "swordsman" ? -3 : h.classId === "mage" ? -1 : 0;
    ctx.drawImage(pSp.img, Math.round(portX + portS / 2 - pSp.ax * sc), Math.round(portY + headBias), dw, dh);
    ctx.restore();
  }
  ctx.lineWidth = (h.critNext > 0 || h.superArmor || h.buffs.stone > 0) ? 1.1 : 0.7;
  ctx.strokeStyle = h.flash > 0 ? "#ff4757" : h.critNext > 0 ? "#7ee8ff" : (h.superArmor || h.buffs.stone > 0) ? "#ffd347" : (cls.accent || "#6e5c94");
  ctx.strokeRect(portX + 0.4, portY + 0.4, portS - 0.8, portS - 0.8);
  ctx.lineWidth = 0.6;
}

function renderVitals(h, hy) {
  // HP
  ctx.fillStyle = "#28141c"; ctx.fillRect(BAR_X, hy + 10, BAR_W, 6);
  ctx.fillStyle = "#ffd9a0"; ctx.fillRect(BAR_X, hy + 10, Math.round(BAR_W * (h.lagHp / h.maxHp)), 6);
  ctx.fillStyle = "#e53946"; ctx.fillRect(BAR_X, hy + 10, Math.round(BAR_W * (h.hp / h.maxHp)), 6);
  ctx.fillStyle = "rgba(255,255,255,0.22)"; ctx.fillRect(BAR_X, hy + 10, Math.round(BAR_W * (h.hp / h.maxHp)), 2);
  ctx.font = uiFont(TEXT.tiny, true);
  const hpTxt = `生命 ${Math.ceil(h.hp)}/${h.maxHp}`;
  ctx.fillStyle = "#100712"; ctx.fillText(hpTxt, BAR_X + 3.5, hy + 15.3);
  ctx.fillStyle = "#fff"; ctx.fillText(hpTxt, BAR_X + 3, hy + 14.8);

  // MP
  ctx.fillStyle = "#141d2e"; ctx.fillRect(BAR_X, hy + 17, BAR_W, 6);
  ctx.fillStyle = "#2f8cff"; ctx.fillRect(BAR_X, hy + 17, Math.round(BAR_W * (h.mp / h.maxMp)), 6);
  ctx.fillStyle = "rgba(255,255,255,0.22)"; ctx.fillRect(BAR_X, hy + 17, Math.round(BAR_W * (h.mp / h.maxMp)), 2);
  const mpTxt = `蓝量 ${Math.floor(h.mp)}/${h.maxMp}`;
  ctx.fillStyle = "#080f1a"; ctx.fillText(mpTxt, BAR_X + 3.5, hy + 22.3);
  ctx.fillStyle = "#fff"; ctx.fillText(mpTxt, BAR_X + 3, hy + 21.8);

  // Stamina; turns grey while too winded to sprint or dodge
  ctx.fillStyle = "#16241a"; ctx.fillRect(BAR_X, hy + 24, BAR_W, 3);
  ctx.fillStyle = h.winded ? "#8a8f86" : "#5fc46a"; ctx.fillRect(BAR_X, hy + 24, Math.round(BAR_W * (h.stamina / h.maxStamina)), 3);
}

const SLOT = { x: 134, pitch: 33, w: 29, h: 22 }, SLOT_KEYS = [["launcher", "K"], ["weapon", "U"], ["relic", "I"], ["awaken", "O"]];

function skillSlots(h) {
  const cls = CLASSES[h.classId] || CLASSES.swordsman;
  const banned = sealed(game, "skill");
  const slots = [{ iconCanvas: getBasicIconCanvas(h.classId), label: cls.atkIcon || "斩", key: "J", cd: 0, maxCd: 1, mp: 0, col: cls.accent || "#e0e0e0" }];
  for (const [slot, key] of SLOT_KEYS) {
    const cast = activeSlot(h, slot), id = h.slots[cast], sk = SKILLS[id];
    const next = h.slots[CHAINS[slot]];
    slots.push({
      iconCanvas: getSkillIconCanvas(id),
      label: sk.icon, key, col: sk.color, mp: skillCost(h, id),
      cd: banned ? 999 : h.cds[id], maxCd: banned ? 999 : skillCooldown(h, cast),
      link: cast !== slot ? h.links[slot] / LINK_WINDOW : 0,
      next: next && h.cds[next] <= 0 && SKILLS[next].color,
    });
  }
  return slots;
}

function renderSkillSlot(s, x, y, mp) {
  const { w: sw, h: sh } = SLOT;
  const ready = s.cd <= 0 && mp >= s.mp;
  ctx.fillStyle = ready ? "#20192f" : "#13101d";
  ctx.fillRect(x, y, sw, sh);
  ctx.lineWidth = 0.65;
  ctx.strokeStyle = ready ? s.col : "#463d59";
  ctx.strokeRect(x + 0.3, y + 0.3, sw - 0.6, sh - 0.6);

  if (s.iconCanvas) {
    ctx.save();
    ctx.globalAlpha = ready ? 1 : 0.36;
    ctx.drawImage(s.iconCanvas, x + 6, y + 2, 16, 16);
    ctx.restore();
  }
  ctx.fillStyle = "rgba(8, 6, 14, 0.78)";
  ctx.fillRect(x + 1, y + 13, 9, 8);
  ctx.fillStyle = ready ? "#f5efff" : "#807796"; ctx.font = uiFont(TEXT.tiny, true);
  ctx.fillText(s.key, x + 2.5, y + 19.6);
  if (s.mp > 0) {
    ctx.textAlign = "right";
    ctx.fillStyle = mp >= s.mp ? "#78c8ff" : "#ff6b6b";
    ctx.fillText(`${s.mp}`, x + sw - 2, y + 19.6);
    ctx.textAlign = "left";
  }
  // Lit corner: the second skill of this key is off cooldown. Gold bar: time left to follow up with it
  if (s.next && !s.link) { ctx.fillStyle = s.next; ctx.fillRect(x + sw - 5, y + 2, 3, 3); }
  if (s.link) {
    ctx.lineWidth = 1.0;
    ctx.strokeStyle = "#ffd347"; ctx.strokeRect(x - 0.4, y - 0.4, sw + 0.8, sh + 0.8);
    ctx.fillStyle = "#ffd347"; ctx.fillRect(x, y - 3, Math.round(sw * s.link), 2);
  }
  if (s.cd > 0) {
    const ch = Math.round(sh * (s.cd / s.maxCd));
    ctx.fillStyle = "rgba(8, 6, 14, 0.74)";
    ctx.fillRect(x + 1, y + sh - ch, sw - 2, ch);
    ctx.fillStyle = "#fff"; ctx.font = uiFont(TEXT.body, true);
    ctx.textAlign = "center";
    ctx.fillText(s.cd >= 100 ? "封" : s.cd.toFixed(1), x + sw / 2, y + 14);
    ctx.textAlign = "left";
  }
}

const POTIONS_X = 304;

// What the running wager has taken away, labelled where the player would look for it
function renderTaboo(hy) {
  const tabu = sealed(game, "skill") ? [SLOT.x + SLOT.pitch, SLOT_KEYS.length * SLOT.pitch - 4, "技能被封住"]
    : sealed(game, "flask") ? [POTIONS_X, 114, "瓶子被封住"] : null;
  if (!tabu) return;
  const [x, w, text] = tabu;
  ctx.fillStyle = "#b3202f"; ctx.fillRect(x, hy - 11, w, 11);
  ctx.fillStyle = "#fff"; ctx.font = uiFont(TEXT.small, true); ctx.textAlign = "center";
  ctx.fillText(text, x + w / 2, hy - 3);
  ctx.textAlign = "left";
}

function renderPotions(h, hy) {
  ctx.lineWidth = 0.6;
  ctx.fillStyle = "#241724"; ctx.fillRect(POTIONS_X, hy + 3, 54, 22);
  ctx.strokeStyle = "#8a2f40"; ctx.strokeRect(POTIONS_X + 0.3, hy + 3.3, 53.4, 21.4);
  if (IMG.props.hp) ctx.drawImage(IMG.props.hp.img, POTIONS_X + 4, hy + 5, 11, 16);
  ctx.fillStyle = h.hpPots > 0 ? "#ff8590" : "#6c5966"; ctx.font = uiFont(TEXT.small, true);
  ctx.fillText(`[1] ×${h.hpPots}`, POTIONS_X + 17, hy + 16.8);

  ctx.fillStyle = "#161d2e"; ctx.fillRect(POTIONS_X + 58, hy + 3, 54, 22);
  ctx.strokeStyle = "#2e5c99"; ctx.strokeRect(POTIONS_X + 58.3, hy + 3.3, 53.4, 21.4);
  if (IMG.props.mp) ctx.drawImage(IMG.props.mp.img, POTIONS_X + 62, hy + 5, 10, 16);
  ctx.fillStyle = h.mpPots > 0 ? "#7cc4ff" : "#566378"; ctx.font = uiFont(TEXT.small, true);
  ctx.fillText(`[2] ×${h.mpPots}`, POTIONS_X + 75, hy + 16.8);

  // Compact in-game hotkey reminders (B Equip / Esc Menu)
  const mx0 = 420;
  ctx.fillStyle = "#191526"; ctx.fillRect(mx0, hy + 3, 54, 22);
  ctx.strokeStyle = "#483a63"; ctx.strokeRect(mx0 + 0.3, hy + 3.3, 53.4, 21.4);
  ctx.fillStyle = "#c9bede"; ctx.font = uiFont(TEXT.tiny, true);
  ctx.fillText("[B]  装备", mx0 + 5, hy + 12.2);
  ctx.fillText("[Esc] 菜单", mx0 + 5, hy + 21.2);
}

function renderBottomBar(h) {
  const hy = H - 28;
  const cls = CLASSES[h.classId] || CLASSES.swordsman;
  ctx.fillStyle = "rgba(11, 9, 17, 0.95)";
  ctx.fillRect(0, hy, W, 28);
  ctx.fillStyle = "#4e3f6c";
  ctx.fillRect(0, hy, W, 1);

  renderPortrait(h, hy, cls);
  ctx.fillStyle = "#f2eafc"; ctx.font = uiFont(TEXT.small, true);
  ctx.fillText(`${cls.name} 等级 ${level(game.progress)}`, BAR_X, hy + 8);

  renderBuffs(h, hy);
  renderVitals(h, hy);
  skillSlots(h).forEach((s, i) => renderSkillSlot(s, SLOT.x + i * SLOT.pitch, hy + 3, h.mp));
  renderTaboo(hy);
  renderPotions(h, hy);
}

// Room name or warning across the screen (suppressed while Boss Intro plaque is active)
function renderBanner(r) {
  if (game.bannerTimer <= 0 || (game.bossIntro && game.bossIntro.timer > 0)) return;
  const a = Math.min(1, game.bannerTimer * 1.5);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.fillStyle = "rgba(10, 6, 16, 0.82)";
  ctx.fillRect(0, 74, W, 42);
  ctx.fillStyle = r.boss && !game.roomCleared ? "#ff3c4d" : "#ffd347";
  ctx.fillRect(0, 74, W, 1.5);
  ctx.fillRect(0, 114.5, W, 1.5);
  ctx.textAlign = "center";
  ctx.font = uiFont(TEXT.title, true);
  ctx.lineWidth = 1.6; ctx.lineJoin = "round"; ctx.strokeStyle = "rgba(12, 6, 16, 0.9)";
  ctx.strokeText(game.bannerText, W / 2, 95);
  ctx.fillText(game.bannerText, W / 2, 95);
  ctx.fillStyle = "#e3daf2";
  ctx.font = uiFont(TEXT.body);
  ctx.fillText(game.bannerSub, W / 2, 108);
  ctx.textAlign = "left";
  ctx.restore();
}

export function renderHUD() {
  const r = ROOMS[game.roomIdx];
  renderRoomInfo(r);
  renderRules();
  renderMinimap(r);

  const boss = game.enemies.find(isBoss);
  const target = boss || (game.lastTargetTimer > 0 && game.lastTarget && game.lastTarget.hp > 0 ? game.lastTarget : null);
  if (target) renderTargetGauge(target);
  else if (r.safe) renderClassTip(r);

  renderHint();
  renderCombo();
  renderNextArrow();
  renderBottomBar(game.hero);
  renderBanner(r);
}

const STAT_LABELS = [["攻", "atk"], ["速", "spd"], ["距", "rng"]];

function makeTitleGlow(r, g, b) {
  const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  gr.addColorStop(0, `rgba(${r}, ${g}, ${b}, 1)`);
  gr.addColorStop(0.5, `rgba(${r}, ${g}, ${b}, 0.36)`);
  gr.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
  return gr;
}
const TITLE_GLOWS = {
  swordsman: makeTitleGlow(255, 56, 84),
  striker: makeTitleGlow(74, 178, 255),
  ranger: makeTitleGlow(255, 86, 168),
  mage: makeTitleGlow(188, 108, 255),
  gold: makeTitleGlow(255, 206, 78),
};

function drawRadialBloom(grad, x, y, rx, ry, alpha) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.translate(x, y);
  ctx.scale(rx, ry);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = grad;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

// Deterministic per-class animated elemental backdrop clipped inside each title hero card
function renderCardAura(card, cardY, i, selected) {
  const t = game.time;
  const cx = card.x + card.w / 2;
  const feetY = cardY + 69;
  const amp = selected ? 1 : 0.28;

  ctx.save();
  ctx.beginPath();
  ctx.rect(card.x + 1, cardY + 1, card.w - 2, card.h - 2);
  ctx.clip();

  // Radial elemental bloom behind portrait
  const glow = TITLE_GLOWS[card.id] || TITLE_GLOWS.gold;
  const pulse = 0.86 + 0.14 * Math.sin(t * 4.2 + i * 1.4);
  drawRadialBloom(glow, cx, cardY + 48, selected ? 58 : 42, selected ? 46 : 34, (selected ? 0.34 : 0.12) * pulse);

  ctx.globalCompositeOperation = "lighter";
  if (card.id === "swordsman") {
    // Rising crimson blood-flame tongues + rising scarlet embers
    const cols = ["#a81430", "#ff2e4c", "#ff8c38", "#ffd347"];
    const tongues = selected ? 7 : 3;
    for (let k = 0; k < tongues; k++) {
      const fx = card.x + 14 + (k * (card.w - 28)) / Math.max(1, tongues - 1);
      const fh = (selected ? 22 : 12) + Math.sin(t * 9.5 + k * 2.1) * 7;
      for (let y = 0; y < fh; y += 2) {
        const p = y / fh;
        const w = Math.max(1, Math.round((selected ? 7 : 4) * (1 - p * 0.82)));
        const sway = Math.round(Math.sin(t * 7 + y * 0.3 + k) * p * 2.4);
        ctx.fillStyle = cols[Math.min(3, Math.floor(p * 3.2))];
        ctx.globalAlpha = (1 - p) * 0.36 * amp;
        ctx.fillRect(Math.round(fx + sway - w / 2), Math.round(feetY - 2 - y), w, 2);
      }
    }
    for (let k = 0; k < (selected ? 9 : 3); k++) {
      const p = (t * (0.38 + (k % 3) * 0.14) + k * 0.19) % 1;
      const ex = card.x + 12 + ((k * 37) % (card.w - 24)) + Math.sin(t * 3 + k * 2) * 4;
      const ey = cardY + 74 - p * 64;
      ctx.globalAlpha = Math.sin(p * Math.PI) * 0.78 * amp;
      ctx.fillStyle = k % 3 === 0 ? "#ffd347" : "#ff5263";
      ctx.fillRect(Math.round(ex), Math.round(ey), k % 4 === 0 ? 2 : 1, k % 4 === 0 ? 2 : 1);
    }
  } else if (card.id === "striker") {
    // Jagged diagonal crackling lightning bolts (vivid on selected card, subtle sparks when idle)
    const stepT = Math.floor(t * 10);
    if (selected) {
      for (let a = 0; a < 2; a++) {
        const flash = Math.sin(t * 15 + a * 2.7);
        if (flash < -0.3) continue;
        const pts = [];
        let ax = card.x + 10;
        let ay = cardY + 26 + a * 24 + ((stepT * 7 + a * 13) % 9) - 4;
        pts.push([ax, ay]);
        for (let seg = 1; seg <= 6; seg++) {
          ax = Math.round(card.x + 10 + (seg * (card.w - 20)) / 6);
          ay = Math.max(cardY + 14, Math.min(cardY + 68, ay + ((((stepT * 3 + seg * 7 + a * 11) * 19) % 19) - 9)));
          pts.push([ax, ay]);
        }
        const alpha = 0.45 + 0.35 * Math.max(0, flash);
        ctx.lineJoin = "miter";
        ctx.strokeStyle = "#4aa3ff";
        ctx.lineWidth = 2.6;
        ctx.globalAlpha = alpha * 0.55;
        ctx.beginPath();
        pts.forEach(([px, py], idx) => (idx ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
        ctx.stroke();
        ctx.strokeStyle = "#e8fcff";
        ctx.lineWidth = 1.0;
        ctx.globalAlpha = alpha;
        ctx.stroke();
      }
    }
    for (let k = 0; k < (selected ? 10 : 3); k++) {
      const p = (t * (0.55 + (k % 3) * 0.16) + k * 0.23) % 1;
      const sx = cx + Math.cos(t * 5 + k * 1.3) * (16 + (k % 4) * 8);
      const sy = cardY + 68 - p * 54;
      ctx.globalAlpha = Math.sin(p * Math.PI) * 0.85 * amp;
      ctx.fillStyle = k % 2 === 0 ? "#d8f8ff" : "#4aa3ff";
      ctx.fillRect(Math.round(sx), Math.round(sy), 2, 1);
    }
  } else if (card.id === "ranger") {
    // Diagonal rose-gold bullet tracer streaks + subtle target crosshair
    if (selected) {
      ctx.globalAlpha = 0.24 + 0.08 * Math.sin(t * 4);
      ctx.strokeStyle = "#ff4fa8";
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(cx, cardY + 44, 24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#ffd347";
      ctx.fillRect(cx - 28, cardY + 44, 6, 1);
      ctx.fillRect(cx + 22, cardY + 44, 6, 1);
      ctx.fillRect(cx, cardY + 16, 1, 6);
    }
    for (let k = 0; k < (selected ? 5 : 2); k++) {
      const p = (t * (1.25 + k * 0.18) + k * 0.31) % 1;
      const bx = card.x - 16 + p * (card.w + 38);
      const by = cardY + 20 + k * 11 + Math.sin(k * 2.3) * 4;
      const len = selected ? 20 : 12;
      ctx.globalAlpha = Math.sin(p * Math.PI) * 0.65 * amp;
      ctx.fillStyle = k % 2 === 0 ? "#ff4fa8" : "#ffd347";
      ctx.fillRect(Math.round(bx - len), Math.round(by), len, 1);
      ctx.fillStyle = "#fff5d6";
      ctx.fillRect(Math.round(bx - 3), Math.round(by), 4, 1);
    }
  } else if (card.id === "mage") {
    // Orbiting pixel star-runes & diamond stardust halos
    const count = selected ? 7 : 3;
    for (let k = 0; k < count; k++) {
      const ang = t * (1.35 + (k % 2) * 0.4) + (k * Math.PI * 2) / count;
      const rx = 24 + (k % 3) * 9;
      const ry = 10 + (k % 2) * 5;
      const sx = Math.round(cx + Math.cos(ang) * rx);
      const sy = Math.round(cardY + 42 + Math.sin(ang) * ry + Math.sin(t * 2 + k) * 3);
      const tw = 0.55 + 0.45 * Math.sin(t * 6 + k * 1.9);
      ctx.globalAlpha = tw * 0.85 * amp;
      ctx.fillStyle = k % 3 === 0 ? "#8cf0ff" : k % 3 === 1 ? "#d680ff" : "#fff5ff";
      ctx.fillRect(sx, sy, 1, 1);
      if (selected && tw > 0.65) {
        ctx.globalAlpha = tw * 0.45;
        ctx.fillRect(sx - 1, sy, 3, 1);
        ctx.fillRect(sx, sy - 1, 1, 3);
      }
    }
  }

  // Elemental floor rune ring beneath the hero's boots on selected card
  if (selected) {
    ctx.globalAlpha = 0.34 + 0.14 * Math.sin(t * 5.2);
    ctx.strokeStyle = CLASSES[card.id]?.accent || "#ffd347";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(cx, feetY - 1, 25 + Math.sin(t * 3.5) * 1.5, 6.5, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function renderHeroCard(card, i) {
  const cls = CLASSES[card.id];
  const selected = card.id === currentClassId();
  const saved = charProgress(card.id);
  const hasSaved = hasCharProgress(card.id);
  const cardY = card.y - (selected ? 2 : 0);
  const cx = card.x + card.w / 2;

  ctx.fillStyle = selected ? (cls.accentBg || "rgba(42, 20, 32, 0.90)") : "rgba(13, 10, 22, 0.82)";
  ctx.fillRect(card.x, cardY, card.w, card.h);

  renderCardAura(card, cardY, i, selected);

  ctx.strokeStyle = selected ? "#ffd347" : "#443a5c";
  ctx.lineWidth = selected ? 1.2 : 0.6;
  ctx.strokeRect(card.x + 0.4, cardY + 0.4, card.w - 0.8, card.h - 0.8);
  ctx.lineWidth = 0.6;

  if (selected) {
    const barW = card.w - 4;
    ctx.fillStyle = cls.accent || "#e03c48";
    ctx.fillRect(card.x + 2, cardY + 2, barW, 2.5);
    // Sweeping highlight gleam across top accent bar
    const glintX = card.x + 2 + Math.round(((game.time * 68) % (barW + 24)) - 18);
    ctx.save();
    ctx.beginPath(); ctx.rect(card.x + 2, cardY + 2, barW, 2.5); ctx.clip();
    ctx.fillStyle = "#fff5d0";
    ctx.globalAlpha = 0.72;
    ctx.fillRect(glintX, cardY + 2, 16, 2.5);
    ctx.restore();
    // Crisp golden L-corner ticks
    ctx.fillStyle = "#ffd347";
    ctx.fillRect(card.x, cardY, 5, 1.5); ctx.fillRect(card.x, cardY, 1.5, 5);
    ctx.fillRect(card.x + card.w - 5, cardY, 5, 1.5); ctx.fillRect(card.x + card.w - 1.5, cardY, 1.5, 5);
    ctx.fillRect(card.x, cardY + card.h - 1.5, 5, 1.5); ctx.fillRect(card.x, cardY + card.h - 5, 1.5, 5);
    ctx.fillRect(card.x + card.w - 5, cardY + card.h - 1.5, 5, 1.5); ctx.fillRect(card.x + card.w - 1.5, cardY + card.h - 5, 1.5, 5);
  }

  // Slot key [1]..[4] + saved level badge
  ctx.textAlign = "left";
  ctx.fillStyle = selected ? "#ffd347" : "#8a80a3";
  ctx.font = uiFont(TEXT.small, true);
  ctx.fillText(`[${i + 1}]`, card.x + 6, cardY + 14);
  if (hasSaved && saved) {
    ctx.textAlign = "right";
    ctx.fillStyle = "#9fe8ff";
    ctx.fillText(`等级 ${level(saved)}`, card.x + card.w - 6, cardY + 14);
  } else if (selected) {
    ctx.textAlign = "right";
    ctx.fillStyle = "#ffd347";
    ctx.font = uiFont(TEXT.small, true);
    ctx.fillText("已选择", card.x + card.w - 6, cardY + 14);
  }

  // Ground shadow + animated Hi-bit sprite preview (with subtle elemental rim glow on selected hero)
  ctx.fillStyle = "rgba(0, 0, 0, 0.48)";
  ctx.beginPath();
  ctx.ellipse(cx, cardY + 68, selected ? 20 : 18, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  const seq = [0, 0, 1, 2, 3, 3, 4, 5];
  const frame = "idle" + seq[Math.floor(game.time * 3.8 + i) % seq.length];
  const sp = IMG[cls.sprites][frame];
  const feetY = cardY + 69;
  const sc = Math.min(1, 56 / Math.max(1, sp.h), 90 / Math.max(1, sp.w)) * (selected ? 1.04 : 0.98);
  const dw = Math.round(sp.w * sc);
  const dh = Math.round(sp.h * sc);
  const dx = Math.round(cx - sp.ax * sc);
  const dy = Math.round(feetY - sp.ay * sc);
  ctx.drawImage(sp.img, dx, dy, dw, dh);
  if (selected) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.16 + 0.06 * Math.sin(game.time * 5.2);
    const rimSrc = card.id === "striker" ? sp.coldTint
      : card.id === "mage" ? sp.violetTint
      : card.id === "swordsman" ? sp.gold
      : sp.gold;
    const pad = rimSrc === sp.gold ? 1 : 0;
    ctx.drawImage(rimSrc, dx - pad, dy - pad, dw + pad * 2, dh + pad * 2);
    ctx.restore();
  }

  // Name & role
  ctx.textAlign = "center";
  ctx.fillStyle = selected ? "#ffd347" : "#f0e8fc";
  ctx.font = uiFont(TEXT.large, true);
  ctx.fillText(cls.name, cx, cardY + 85);
  ctx.fillStyle = cls.accent || "#ff8590";
  ctx.font = uiFont(TEXT.tiny, true);
  ctx.fillText(cls.role || "", cx, cardY + 95.5);

  // Stat bars (攻 / 速 / 距)
  const stats = cls.stats || { atk: 4, spd: 4, rng: 4 };
  ctx.textAlign = "left";
  for (let s = 0; s < STAT_LABELS.length; s++) {
    const [lbl, key] = STAT_LABELS[s];
    const sy = cardY + 103 + s * 9.5;
    ctx.fillStyle = "#b7adc9";
    ctx.font = uiFont(TEXT.tiny);
    ctx.fillText(lbl, card.x + 8, sy + 5.8);
    ctx.fillStyle = "#261f36";
    ctx.fillRect(card.x + 22, sy + 1, 80, 4.5);
    const fillW = Math.round(80 * (Math.min(5, stats[key]) / 5));
    ctx.fillStyle = selected ? (cls.accent || "#e03c48") : "#6a5d8a";
    ctx.fillRect(card.x + 22, sy + 1, fillW, 4.5);
    if (selected && fillW > 2) {
      ctx.fillStyle = "rgba(255, 255, 255, 0.25)";
      ctx.fillRect(card.x + 22, sy + 1, fillW, 1.5);
    }
  }

  // Bottom progress summary: collection + best area ranks
  ctx.textAlign = "center";
  ctx.font = uiFont(TEXT.tiny);
  if (hasSaved && saved) {
    const col = collectionStats(card.id, saved);
    const r1 = saved.records?.area1?.bestRank;
    const r2 = saved.records?.area2?.bestRank;
    const rankTag = r2 ? `一：${r1 || "-"} 二：${r2}` : r1 ? `一区 ${r1}` : `魂 ${saved.souls}`;
    ctx.fillStyle = r2 ? "#ffd347" : "#9fe8ff";
    ctx.fillText(`图鉴 ${col.count}/${col.total} · ${rankTag}`, cx, cardY + 143);
  } else {
    ctx.fillStyle = "#8f85a6";
    ctx.fillText("未启程 · 按 Enter 开始", cx, cardY + 143);
  }
}

function renderTitle() {
  const selectedId = currentClassId();
  const selectedCls = CLASSES[selectedId];
  const p = game.progress;
  const t = game.time;

  // Translucent twilight wash so the live camp bonfire, wall torches & gothic shafts shine behind the cards
  ctx.fillStyle = "rgba(7, 5, 13, 0.44)";
  ctx.fillRect(0, 0, W, H);
  // Darker top crest band & bottom action dock for crisp text contrast
  ctx.fillStyle = "rgba(7, 5, 13, 0.58)";
  ctx.fillRect(0, 0, W, 37);
  ctx.fillRect(0, 195, W, H - 195);

  // Ambient class-colored spotlight pulsing behind the active hero card
  const activeCard = TITLE_LAYOUT.cards.find((c) => c.id === selectedId);
  if (activeCard) {
    drawRadialBloom(
      TITLE_GLOWS[selectedId] || TITLE_GLOWS.gold,
      activeCard.x + activeCard.w / 2,
      activeCard.y + activeCard.h * 0.45,
      115, 92,
      0.22 + 0.06 * Math.sin(t * 3.4),
    );
  }

  // Deterministic rising bonfire embers + selected-class elemental motes across the title backdrop
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 22; i++) {
    const phase = (t * (0.09 + (i % 5) * 0.025) + i * 0.137) % 1;
    const x = ((i * 53 + Math.sin(t * 1.1 + i * 1.9) * 14 + t * (i % 2 ? 4 : -3)) % W + W) % W;
    const y = H - phase * (H + 10);
    const sz = i % 4 === 0 ? 2 : 1;
    ctx.globalAlpha = Math.sin(phase * Math.PI) * (i % 3 === 0 ? 0.65 : 0.42);
    ctx.fillStyle = i % 3 === 0 ? (selectedCls.accent || "#ff8c38") : (phase < 0.4 ? "#ffd27a" : "#ff7a2c");
    ctx.fillRect(Math.round(x), Math.round(y), sz, sz);
  }
  ctx.restore();

  // Golden glow behind the main title crest
  drawRadialBloom(TITLE_GLOWS.gold, W / 2, 24, 148, 22, 0.16 + 0.04 * Math.sin(t * 2.8));

  ctx.textAlign = "center";
  ctx.fillStyle = "#d95b6a";
  ctx.font = uiFont(TEXT.small, true);
  ctx.fillText("✦ 像素动作 · 四大职业 ✦", W / 2, 13.5);

  ctx.font = uiFont(TEXT.title, true);
  ctx.lineWidth = 2.2; ctx.lineJoin = "round"; ctx.strokeStyle = "rgba(12, 4, 14, 0.94)";
  ctx.strokeText("暗影地下城 · 抉择你的宿命", W / 2, 31.5);
  ctx.fillStyle = "#ffd347";
  ctx.fillText("暗影地下城 · 抉择你的宿命", W / 2, 31.5);

  TITLE_LAYOUT.cards.forEach(renderHeroCard);

  // Selected class mechanic highlight pill
  ctx.textAlign = "center";
  ctx.fillStyle = selectedCls.accent || "#ffd347";
  ctx.font = uiFont(TEXT.small, true);
  ctx.fillText(`✦ ${selectedCls.name}：${selectedCls.tip || selectedCls.role}`, W / 2, 207);

  // Left Pill: Loot-Unlock Adventure vs Free Practice Mode
  const mb = TITLE_LAYOUT.modeBtn;
  const isLoot = p ? !!p.lootMode : true;
  ctx.fillStyle = isLoot ? "rgba(38, 22, 48, 0.92)" : "rgba(22, 38, 48, 0.92)";
  ctx.fillRect(mb.x, mb.y, mb.w, mb.h);
  ctx.lineWidth = 0.7;
  ctx.strokeStyle = isLoot ? "#f5c249" : "#6ee7ff";
  ctx.strokeRect(mb.x + 0.3, mb.y + 0.3, mb.w - 0.6, mb.h - 0.6);
  ctx.fillStyle = isLoot ? "#ffd347" : "#8cf0ff";
  ctx.font = uiFont(TEXT.small, true);
  ctx.fillText(isLoot ? "⚔ 刷宝冒险（Tab 切换）" : "🎯 全装练习（Tab 切换）", mb.x + mb.w / 2, mb.y + 13.8);

  // Center CTA: Start / Continue with periodic sweeping specular gleam
  const btn = TITLE_LAYOUT.startBtn;
  const pulse = 0.90 + 0.10 * Math.sin(t * 5.2);
  ctx.save();
  ctx.globalAlpha = pulse;
  ctx.fillStyle = selectedCls.accent || "#d93644";
  ctx.fillRect(btn.x, btn.y, btn.w, btn.h);
  // Subtle top bevel & diagonal shine sweep
  ctx.beginPath(); ctx.rect(btn.x, btn.y, btn.w, btn.h); ctx.clip();
  ctx.fillStyle = "rgba(255, 255, 255, 0.18)";
  ctx.fillRect(btn.x, btn.y, btn.w, 3);
  const sweep = (t * 0.42) % 1;
  if (sweep < 0.36) {
    const sx = btn.x - 30 + (sweep / 0.36) * (btn.w + 60);
    ctx.fillStyle = "rgba(255, 250, 224, 0.32)";
    ctx.beginPath();
    ctx.moveTo(sx, btn.y);
    ctx.lineTo(sx + 16, btn.y);
    ctx.lineTo(sx + 4, btn.y + btn.h);
    ctx.lineTo(sx - 12, btn.y + btn.h);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  ctx.lineWidth = 0.9;
  ctx.strokeStyle = "#ffd347";
  ctx.strokeRect(btn.x + 0.4, btn.y + 0.4, btn.w - 0.8, btn.h - 0.8);
  ctx.font = uiFont(TEXT.large, true);
  const cta = hasProgress()
    ? `继续「${selectedCls.name}」（Enter）`
    : `以「${selectedCls.name}」启程（Enter）`;
  ctx.lineWidth = 2.0; ctx.lineJoin = "round"; ctx.strokeStyle = "rgba(10, 6, 18, 0.82)";
  ctx.strokeText(cta, btn.x + btn.w / 2, btn.y + 16.5);
  ctx.fillStyle = "#fff";
  ctx.fillText(cta, btn.x + btn.w / 2, btn.y + 16.5);

  // Right Pill: Abyss NG+ Mode (unlocked after clearing Area 2)
  const ab = TITLE_LAYOUT.abyssBtn;
  const canAbyss = abyssUnlocked(p);
  const abyssOn = canAbyss && !!p?.abyss;
  ctx.fillStyle = abyssOn ? "rgba(88, 16, 28, 0.92)" : "rgba(18, 15, 28, 0.86)";
  ctx.fillRect(ab.x, ab.y, ab.w, ab.h);
  ctx.lineWidth = 0.7;
  ctx.strokeStyle = abyssOn ? "#ff4757" : canAbyss ? "#8a5c7a" : "#3a324d";
  ctx.strokeRect(ab.x + 0.3, ab.y + 0.3, ab.w - 0.6, ab.h - 0.6);
  ctx.fillStyle = abyssOn ? "#ff8590" : canAbyss ? "#e0c8d8" : "#6b6380";
  ctx.font = uiFont(TEXT.small, true);
  ctx.fillText(canAbyss ? (abyssOn ? "🔥 深渊试炼：开启" : "深渊试炼：关闭") : "🔒 通关二区解锁深渊", ab.x + ab.w / 2, ab.y + 13.8);

  ctx.fillStyle = "#a89ec0";
  ctx.font = uiFont(TEXT.tiny);
  ctx.fillText("← → 或 1-4 选职业 · Tab 切换刷宝与练习 · 游戏内按 Esc 打开暂停与设置", W / 2, 261.5);
  ctx.textAlign = "left";
}

function renderPause() {
  ctx.fillStyle = "rgba(6, 4, 12, 0.62)";
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffd347"; ctx.font = uiFont(TEXT.title, true);
  ctx.fillText("已暂停", W / 2, 124);
  ctx.textAlign = "left";
}

function renderGameOver() {
  const { lost, dropped, bet } = game.lastDeath || {};
  const dt = Math.max(0, game.time - game.overlayAt);
  const bgA = Math.min(0.84, dt * 1.4);
  const bandP = Math.min(1, Math.max(0, (dt - 0.16) / 0.38));
  const titleA = Math.min(1, Math.max(0, (dt - 0.24) / 0.42));
  const infoA = Math.min(1, Math.max(0, (dt - 0.56) / 0.38));

  ctx.save();
  ctx.fillStyle = `rgba(8, 3, 7, ${bgA.toFixed(3)})`;
  ctx.fillRect(0, 0, W, H);

  if (bandP > 0) {
    const bw = Math.round(W * (1 - Math.pow(1 - bandP, 3)));
    const bx = Math.round((W - bw) / 2);
    ctx.fillStyle = `rgba(38, 6, 12, ${(0.88 * bandP).toFixed(3)})`;
    ctx.fillRect(bx, 74, bw, 52);
    ctx.fillStyle = `rgba(186, 28, 44, ${(0.75 * bandP).toFixed(3)})`;
    ctx.fillRect(bx, 74, bw, 1.5);
    ctx.fillRect(bx, 124.5, bw, 1.5);
  }

  ctx.textAlign = "center";
  if (titleA > 0) {
    ctx.globalAlpha = titleA;
    ctx.font = uiFont(TEXT.huge, true);
    ctx.lineWidth = 2.4; ctx.lineJoin = "round"; ctx.strokeStyle = "rgba(18, 4, 8, 0.95)";
    ctx.strokeText("你死了", W / 2, 110);
    ctx.fillStyle = "#d42436";
    ctx.fillText("你死了", W / 2, 110);
  }

  if (infoA > 0) {
    ctx.globalAlpha = infoA;
    ctx.font = uiFont(TEXT.large);
    ctx.fillStyle = "#9fe8ff";
    ctx.fillText(dropped ? `掉落了 ${dropped} 魂，回到此处可以取回` : "身上没有魂可以掉落", W / 2, 146);
    if (lost) {
      ctx.fillStyle = "#a8909a";
      ctx.fillText(`之前未取回的 ${lost} 魂已经消散`, W / 2, 162);
    }
    if (bet) {
      ctx.fillStyle = "#ff5e6c"; ctx.font = uiFont(TEXT.large, true);
      ctx.fillText(bet, W / 2, 180);
      ctx.font = uiFont(TEXT.large);
    }
    const promptPulse = dt > 0.8 ? 0.72 + 0.28 * Math.sin(game.time * 4.5) : 0.4;
    ctx.globalAlpha = infoA * promptPulse;
    ctx.fillStyle = "#ebe2f8";
    ctx.fillText("按 Enter 或点击，在篝火醒来", W / 2, bet ? 204 : 190);
  }
  ctx.textAlign = "left";
  ctx.restore();
}

function renderVictory() {
  const v = game.lastVictory || {};
  const area = v.area || areaOf(ROOMS[game.roomIdx]);
  const rankScore = 50 + Math.min(30, game.maxCombo * 1.4) + Math.max(0, 25 - game.hitsTaken * 4 - game.deaths * 10) + (game.runTime < 120 ? 15 : 5);
  const rank = v.rank || (rankScore >= 95 ? "SSS" : rankScore >= 82 ? "SS" : rankScore >= 68 ? "S" : rankScore >= 50 ? "A" : "B");
  const vCls = CLASSES[game.hero?.classId] || CLASSES.swordsman;
  const epicLabel = v.epicName || vCls.epicName || "[史诗] 赤炎魔剑";
  const isFrost = area === 2;

  ctx.fillStyle = "rgba(8, 6, 14, 0.84)";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "rgba(18, 15, 30, 0.96)";
  ctx.fillRect(78, 32, 324, 204);
  ctx.strokeStyle = isFrost ? "#6ee7ff" : "#ffd347";
  ctx.lineWidth = 1.2;
  ctx.strokeRect(78, 32, 324, 204);
  ctx.lineWidth = 0.6;

  ctx.textAlign = "center";
  ctx.fillStyle = isFrost ? "#6ee7ff" : "#ffd347";
  ctx.font = uiFont(TEXT.title, true);
  const clearTitle = isFrost
    ? (v.abyss ? "深渊 · 寒霜古墓征服！" : "寒霜古墓 · 征服达成！")
    : (v.abyss ? "深渊 · 暗影地牢通关！" : "地下城通关！");
  ctx.fillText(clearTitle, W / 2, 56);

  if (v.unlockedAbyss) {
    ctx.fillStyle = "#ff8590"; ctx.font = uiFont(TEXT.body, true);
    ctx.fillText("🔥 终局挑战「深渊试炼」已解锁！可在篝火或标题页开启", W / 2, 71);
  } else if (v.unlockedArea2 || ROOMS[game.roomIdx]?.key === "throne") {
    ctx.fillStyle = "#6ee7ff"; ctx.font = uiFont(TEXT.body);
    ctx.fillText("✦ 第二区域「寒霜古墓」已开放：营地左侧传送门", W / 2, 71);
  } else if (isFrost) {
    ctx.fillStyle = "#a8e6ff"; ctx.font = uiFont(TEXT.body);
    ctx.fillText("✦ 永冻霜骸领主已陨落 · 寒霜之冠归于沉寂", W / 2, 71);
  }

  // Rank stamp
  ctx.font = uiFont(TEXT.huge, true);
  ctx.lineWidth = 2; ctx.lineJoin = "round"; ctx.strokeStyle = "rgba(18, 6, 18, 0.9)";
  ctx.strokeText(rank, W / 2 + 104, 114);
  ctx.fillStyle = rank === "SSS" ? "#ffd347" : "#ff5e6c";
  ctx.fillText(rank, W / 2 + 104, 114);
  ctx.fillStyle = "#ffd347"; ctx.font = uiFont(TEXT.small, true);
  ctx.fillText(v.isNewRank ? "★ 新最高评价" : "通关评价", W / 2 + 104, 127);

  ctx.textAlign = "left";
  ctx.fillStyle = "#ebe2f8"; ctx.font = uiFont(TEXT.large);
  ctx.fillText(`通关用时：${game.runTime.toFixed(1)} 秒${v.isNewTime ? "  ★新纪录" : ""}`, 98, 92);
  ctx.fillText(`最高连击：${game.maxCombo} 次`, 98, 110);
  ctx.fillText(`击杀怪物：${game.kills} 只`, 98, 128);
  ctx.fillText(`受击次数：${game.hitsTaken} 次 · 死亡 ${game.deaths} 次`, 98, 146);
  ctx.fillStyle = "#ffd347";
  ctx.fillText(`总得分：${game.score} · 持有 ${game.progress.souls} 魂`, 98, 164);
  ctx.fillStyle = "#ffcf40";
  ctx.fillText(`★ 战利品：${epicLabel}${v.epicIsNew ? " [新解锁]" : ""}`, 98, 182);
  const col = collectionStats(game.hero?.classId || "swordsman", game.progress);
  ctx.fillStyle = "#9fe8ff";
  ctx.font = uiFont(TEXT.body);
  ctx.fillText(`装备图鉴：${col.count} / ${col.total}（${game.progress.lootMode ? "刷宝冒险" : "全装练习"}）`, 98, 198);

  ctx.textAlign = "center";
  ctx.fillStyle = isFrost ? "#2b6cb0" : "#d93644";
  ctx.fillRect(156, 206, 168, 22);
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = "#ffd347";
  ctx.strokeRect(156.4, 206.4, 167.2, 21.2);
  ctx.fillStyle = "#fff"; ctx.font = uiFont(TEXT.large, true);
  ctx.fillText(isFrost ? "按 Enter 返回极寒前哨" : "按 Enter 返回余烬营地", W / 2, 220.5);
  ctx.textAlign = "left";
}

const OVERLAYS = { title: renderTitle, pause: renderPause, gameover: renderGameOver, victory: renderVictory };
export const renderOverlay = () => OVERLAYS[game.mode]?.();
