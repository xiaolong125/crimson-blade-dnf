import { IMG } from "./assets.js";
import { H, W } from "./config.js";
import { CHAINS, CLASSES } from "./data/classes.js";
import { ROOMS } from "./data/rooms.js";
import { SKILLS } from "./data/skills.js";
import { BOONS, CURSES, WAGERS, findItem, sealed } from "./dm-events.js";
import { dm } from "./dungeon-master.js";
import { LINK_WINDOW, activeSlot, skillCooldown, skillCost } from "./equipment.js";
import { currentHint } from "./hints.js";
import { getBasicIconCanvas, getSkillIconCanvas } from "./icons.js";
import { collectionStats } from "./loot.js";
import { abyssUnlocked, level } from "./progress.js";
import { charProgress, currentClassId, hasCharProgress, hasProgress } from "./save.js";
import { ctx, monoFont, uiFont } from "./screen.js";
import { game } from "./state.js";

export const CLASS_ORDER = ["swordsman", "striker", "ranger", "mage"];

// Shared hitboxes for the 4-hero title screen so rendering and click/tap stay in sync
export const TITLE_LAYOUT = {
  cards: CLASS_ORDER.map((id, i) => ({ id, x: 7 + i * 118, y: 40, w: 112, h: 150 })),
  startBtn: { x: 144, y: 222, w: 192, h: 26 },
  modeBtn: { x: 12, y: 224, w: 122, h: 22 },
  abyssBtn: { x: 346, y: 224, w: 122, h: 22 },
};

export function renderHUD() {
  const h = game.hero;
  const r = ROOMS[game.roomIdx];

  // Top-left Room Info
  const isAbyss = !!game.progress?.abyss;
  ctx.fillStyle = "rgba(12, 10, 18, 0.80)";
  ctx.fillRect(6, 6, isAbyss ? 142 : 126, 22);
  ctx.strokeStyle = isAbyss ? "#d93644" : "#4c3e68"; ctx.lineWidth = 0.6;
  ctx.strokeRect(6.3, 6.3, (isAbyss ? 142 : 126) - 0.6, 21.4);
  ctx.fillStyle = "#f5c249";
  ctx.font = uiFont(8.4, true);
  ctx.fillText(`${r.title} ${r.name}`, 10, 15.8);
  if (isAbyss) {
    ctx.fillStyle = "#ff4757";
    ctx.font = uiFont(6.6, true);
    ctx.fillText("深渊", 124, 15.5);
  }
  ctx.fillStyle = "#b8aecf";
  ctx.font = monoFont(7.4, false);
  ctx.fillText(`魂 ${game.progress.souls}`, 10, 24.8);

  // The dungeon master's active rules, under the room box
  const { twist, wager, wound } = game.progress.dm;
  const rules = [
    twist && ["#ff8590", `咒 ${CURSES[twist.curse]} · 剩 ${twist.rooms} 场`],
    twist?.boon && ["#9fe08a", `赐 ${BOONS[twist.boon]}`],
    wager && ["#ffd347", `赌 ${WAGERS[wager.id]} · 输则${{ souls: `丢 ${wager.lose.amount} 魂`, item: `丢${findItem(wager.lose.item)?.name}`, half_hp: "半血", hunter: "被追杀" }[wager.lose.type]}`],
    wound && ["#ff8590", "债 半血开场，打赢一场才解除"],
    dm.asking && game.roomCleared && ["#c98a94", "地下城主正在盯着你…"],
  ].filter(Boolean);
  ctx.font = uiFont(7.4, false);
  rules.forEach(([color, line], i) => {
    ctx.fillStyle = "rgba(12, 10, 18, 0.78)"; ctx.fillRect(6, 31 + i * 12, 150, 11);
    ctx.fillStyle = color; ctx.fillText(line, 10, 39 + i * 12);
  });

  // Top-right minimap (shows the 5 rooms of the current area)
  const fsOn = typeof document !== "undefined" && !!document.body?.classList?.contains("fs-mode");
  const area = r.area || 1;
  const areaRooms = ROOMS.map((rm, idx) => ({ rm, idx })).filter(({ rm }) => (rm.area || 1) === area);
  const mx = W - 6 - areaRooms.length * 20, my = fsOn ? 24 : 8;
  ctx.lineWidth = 0.6;
  for (let i = 0; i < areaRooms.length; i++) {
    const { rm, idx } = areaRooms[i];
    const rx = mx + i * 20;
    ctx.fillStyle = idx < game.roomIdx ? "#397a54" : idx === game.roomIdx ? (area === 2 ? "#3b82f6" : "#e03c48") : "#242033";
    ctx.fillRect(rx, my, 14, 12);
    ctx.strokeStyle = idx === game.roomIdx ? "#ffd347" : "#5a4d75";
    ctx.strokeRect(rx + 0.3, my + 0.3, 13.4, 11.4);
    ctx.fillStyle = "#fff"; ctx.font = monoFont(7.4, true);
    ctx.textAlign = "center";
    ctx.fillText(rm.label, rx + 7, my + 8.8);
    ctx.textAlign = "left";
    if (i < areaRooms.length - 1) {
      ctx.fillStyle = "#6c5f87";
      ctx.fillRect(rx + 14, my + 5, 6, 2);
    }
  }

  // Active Enemy / Boss Multi-Bar HP Gauge (Top-Center, classic arcade style)
  const boss = game.enemies.find(e => e.type === "boss" || e.type === "frost_boss");
  const target = boss || (game.lastTargetTimer > 0 && game.lastTarget && game.lastTarget.hp > 0 ? game.lastTarget : null);
  if (target) {
    const targetIsBoss = target.type === "boss" || target.type === "frost_boss";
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
    ctx.font = uiFont(7.8, true);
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
      ctx.fillStyle = "#ffd347"; ctx.font = monoFont(7.6, true);
      ctx.textAlign = "right";
      ctx.fillText(`x${Math.max(0, remBars)}`, bx + bw, by + 6.8);
      ctx.textAlign = "left";
    }
    // Stagger / Poise Break gauge for Elites & Boss
    if (hasPoise) {
      ctx.fillStyle = "#1c1522";
      ctx.fillRect(bx, by + 19, bw, 4);
      const frac = target.staggeredT > 0 ? Math.max(0, target.staggeredT / 2.5) : Math.min(1, (target.stagger || 0) / target.maxStagger);
      const flash = target.staggeredT > 0 && Math.floor(game.time * 14) % 2 === 0;
      ctx.fillStyle = target.staggeredT > 0 ? (flash ? "#ffffff" : "#ffd347") : "#f5a623";
      ctx.fillRect(bx, by + 19, Math.round(bw * frac), 4);
      ctx.fillStyle = "rgba(255,255,255,0.28)";
      ctx.fillRect(bx, by + 19, Math.round(bw * frac), 1);
    }
    // Crisp status tags right below target HP/stagger bar
    const badges = [];
    if (target.staggeredT > 0) badges.push([`破防 ${target.staggeredT.toFixed(1)}s`, "#ffd347"]);
    if (target.enraged) badges.push(["狂暴", "#ff4757"]);
    if (target.status?.freeze > 0) badges.push([`冻结 ${target.status.freeze.toFixed(1)}s`, "#8cf0ff"]);
    if (target.status?.root > 0) badges.push([`困住 ${target.status.root.toFixed(1)}s`, "#8fe08a"]);
    if (target.status?.burn > 0) badges.push([`灼烧 ${target.status.burn.toFixed(0)}s`, "#ff8c2e"]);
    if (target.status?.slow > 0) badges.push([`减速 ${target.status.slow.toFixed(0)}s`, "#58d5ff"]);
    if (target.superArmor || target.stoneT > 0) badges.push(["霸体", "#ffcf40"]);
    if (badges.length) {
      let sx = bx;
      const sy = by + boxH + 1;
      ctx.font = uiFont(6.5, true);
      ctx.lineWidth = 0.6;
      for (const [txt, col] of badges) {
        const w = txt.length * 6 + 6;
        ctx.fillStyle = "rgba(10, 8, 16, 0.86)";
        ctx.fillRect(sx, sy, w, 10);
        ctx.strokeStyle = col;
        ctx.strokeRect(sx + 0.3, sy + 0.3, w - 0.6, 9.4);
        ctx.fillStyle = col;
        ctx.fillText(txt, sx + 3, sy + 7.5);
        sx += w + 3;
      }
    }
  } else if (r.safe) {
    const tip = CLASSES[h.classId]?.tip || "F 篝火升级/换装 · L 完美闪避必暴击";
    const tw = Math.min(256, tip.length * 7 + 20);
    const tx = Math.round((W - tw) / 2);
    const ty = (typeof document !== "undefined" && document.body?.classList?.contains("fs-mode")) ? 25 : 7;
    ctx.fillStyle = "rgba(10, 8, 16, 0.78)";
    ctx.fillRect(tx, ty, tw, 15);
    ctx.lineWidth = 0.6;
    ctx.strokeStyle = "#483a63";
    ctx.strokeRect(tx + 0.3, ty + 0.3, tw - 0.6, 14.4);
    ctx.fillStyle = CLASSES[h.classId]?.accent || "#ffd347";
    ctx.font = uiFont(6.9, true);
    ctx.textAlign = "center";
    ctx.fillText(`✦ ${tip}`, W / 2, ty + 10);
    if (r.key === "camp") {
      const drill = game.maxCombo >= 5
        ? "★ 连招热身完成！向右进「暗影地牢」，或向左进「寒霜古墓」"
        : "木桩练招: [J]三连 → 连按[K/U]变招 · [L]闪避";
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
  const hint = currentHint();
  if (hint) {
    ctx.fillStyle = "rgba(12, 10, 18, 0.86)"; ctx.fillRect(160, 53, 224, 16);
    ctx.lineWidth = 0.7;
    ctx.strokeStyle = "#ffd347"; ctx.strokeRect(160.3, 53.3, 223.4, 15.4);
    ctx.fillStyle = "#ffe9a8"; ctx.font = uiFont(8.2, true); ctx.textAlign = "center";
    ctx.fillText(hint.text(document.body.classList.contains("touch-on")), 272, 64);
    ctx.textAlign = "left";
  }

  // Combo Counter (Top-Right below minimap)
  if (game.combo >= 2) {
    const cx = W - 92, cy = fsOn ? 56 : 42;
    const rank = game.combo >= 25 ? "UNSTOPPABLE!" : game.combo >= 15 ? "SICK!!" : game.combo >= 8 ? "AWESOME!" : "GOOD!";
    const comboSz = 18 + Math.round(game.comboPop / 0.14 * 9);
    ctx.font = monoFont(comboSz, true);
    ctx.lineWidth = 2.2; ctx.lineJoin = "round"; ctx.strokeStyle = "rgba(14, 6, 18, 0.9)";
    ctx.strokeText(`${game.combo}`, cx, cy);
    ctx.fillStyle = "#ffd347";
    ctx.fillText(`${game.combo}`, cx, cy);
    ctx.fillStyle = "#ff5e6c";
    ctx.font = monoFont(8.5, true);
    ctx.fillText("HIT!", cx + 32, cy - 2);
    ctx.fillStyle = "#fff0a8";
    ctx.font = monoFont(7.6, true);
    ctx.fillText(rank, cx, cy + 10);
    // Decay bar
    ctx.fillStyle = "#2b2238";
    ctx.fillRect(cx, cy + 13, 76, 3);
    ctx.fillStyle = "#ff5e6c";
    ctx.fillRect(cx, cy + 13, Math.round(76 * (game.comboTimer / 2.6)), 3);
  }

  // NEXT ROOM flashing arrow (within same area)
  const hasNextInArea = game.roomIdx < ROOMS.length - 1 && (ROOMS[game.roomIdx + 1]?.area || 1) === area;
  if (game.roomCleared && hasNextInArea) {
    if (Math.floor(game.time * 4) % 2 === 0) {
      ctx.fillStyle = "rgba(12, 10, 20, 0.84)";
      ctx.fillRect(W - 96, 102, 86, 22);
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = "#ffd347"; ctx.strokeRect(W - 95.6, 102.4, 85.2, 21.2);
      ctx.fillStyle = "#ffd347"; ctx.font = monoFont(10, true);
      ctx.textAlign = "center";
      ctx.fillText("GO NEXT →", W - 53, 116.5);
      ctx.textAlign = "left";
    }
  }

  // ========================
  // BOTTOM HUD BAR (y: 242..270)
  // ========================
  const hy = H - 28;
  const cls = CLASSES[h.classId] || CLASSES.swordsman;
  ctx.fillStyle = "rgba(11, 9, 17, 0.95)";
  ctx.fillRect(0, hy, W, 28);
  ctx.fillStyle = "#4e3f6c";
  ctx.fillRect(0, hy, W, 1);

  // Class Portrait Frame (bottom-left)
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

  // Name & Level + Active Buffs
  const barX = 34, barW = 94;
  ctx.fillStyle = "#f2eafc"; ctx.font = uiFont(7.4, true);
  ctx.fillText(`${cls.name} LV.${level(game.progress)}`, barX, hy + 8);

  const BUFFS = { lifesteal: ["吸血", "#ff5e6c"], stone: ["霸体", "#ffcf40"], haste: ["急速", "#ff8ae0"] };
  let bx0 = 6;
  if (h.critNext > 0) {
    ctx.fillStyle = "rgba(12, 18, 28, 0.88)"; ctx.fillRect(bx0, hy - 13, 44, 11);
    ctx.fillStyle = "#7ee8ff"; ctx.font = uiFont(7.0, true);
    ctx.fillText(`必暴 ${h.critNext.toFixed(1)}`, bx0 + 3, hy - 5.2);
    bx0 += 47;
  }
  for (const k in BUFFS) {
    if (!(h.buffs[k] > 0)) continue;
    ctx.fillStyle = "rgba(12, 10, 18, 0.86)"; ctx.fillRect(bx0, hy - 13, 44, 11);
    ctx.fillStyle = BUFFS[k][1]; ctx.font = uiFont(7.0, true);
    ctx.fillText(`${BUFFS[k][0]} ${h.buffs[k].toFixed(1)}`, bx0 + 3, hy - 5.2);
    bx0 += 47;
  }

  // HP
  ctx.fillStyle = "#28141c"; ctx.fillRect(barX, hy + 10, barW, 6);
  ctx.fillStyle = "#ffd9a0"; ctx.fillRect(barX, hy + 10, Math.round(barW * (h.lagHp / h.maxHp)), 6);
  ctx.fillStyle = "#e53946"; ctx.fillRect(barX, hy + 10, Math.round(barW * (h.hp / h.maxHp)), 6);
  ctx.fillStyle = "rgba(255,255,255,0.22)"; ctx.fillRect(barX, hy + 10, Math.round(barW * (h.hp / h.maxHp)), 2);
  ctx.font = monoFont(6.0, true);
  const hpTxt = `HP ${Math.ceil(h.hp)}/${h.maxHp}`;
  ctx.fillStyle = "#100712"; ctx.fillText(hpTxt, barX + 3.5, hy + 15.3);
  ctx.fillStyle = "#fff"; ctx.fillText(hpTxt, barX + 3, hy + 14.8);

  // MP
  ctx.fillStyle = "#141d2e"; ctx.fillRect(barX, hy + 17, barW, 6);
  ctx.fillStyle = "#2f8cff"; ctx.fillRect(barX, hy + 17, Math.round(barW * (h.mp / h.maxMp)), 6);
  ctx.fillStyle = "rgba(255,255,255,0.22)"; ctx.fillRect(barX, hy + 17, Math.round(barW * (h.mp / h.maxMp)), 2);
  const mpTxt = `MP ${Math.floor(h.mp)}/${h.maxMp}`;
  ctx.fillStyle = "#080f1a"; ctx.fillText(mpTxt, barX + 3.5, hy + 22.3);
  ctx.fillStyle = "#fff"; ctx.fillText(mpTxt, barX + 3, hy + 21.8);

  // Stamina; turns grey while too winded to sprint or dodge
  ctx.fillStyle = "#16241a"; ctx.fillRect(barX, hy + 24, barW, 3);
  ctx.fillStyle = h.winded ? "#8a8f86" : "#5fc46a"; ctx.fillRect(barX, hy + 24, Math.round(barW * (h.stamina / h.maxStamina)), 3);

  // Skill Hotkeys (Center, with crisp 16x16 pixel-art icons)
  const slots = [{ iconCanvas: getBasicIconCanvas(h.classId), label: cls.atkIcon || "斩", key: "J", cd: 0, maxCd: 1, mp: 0, col: cls.accent || "#e0e0e0" }];
  for (const [slot, key] of [["launcher", "K"], ["weapon", "U"], ["relic", "I"], ["awaken", "O"]]) {
    const cast = activeSlot(h, slot), id = h.slots[cast], sk = SKILLS[id];
    const next = h.slots[CHAINS[slot]];
    slots.push({
      iconCanvas: getSkillIconCanvas(id),
      link: cast !== slot ? h.links[slot] / LINK_WINDOW : 0,
      next: next && h.cds[next] <= 0 && SKILLS[next].color,
      label: sk.icon, key,
      cd: sealed(game, "skill") ? 999 : h.cds[id],
      maxCd: sealed(game, "skill") ? 999 : skillCooldown(h, cast),
      mp: skillCost(h, id),
      col: sk.color,
    });
  }
  const sx0 = 134, pitch = 33, sw = 29, sh = 22;
  slots.forEach((s, idx) => {
    const x = sx0 + idx * pitch;
    const y = hy + 3;
    const ready = s.cd <= 0 && h.mp >= s.mp;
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
    // Key pill bottom-left + MP cost bottom-right
    ctx.fillStyle = "rgba(8, 6, 14, 0.78)";
    ctx.fillRect(x + 1, y + 13, 9, 8);
    ctx.fillStyle = ready ? "#f5efff" : "#807796"; ctx.font = monoFont(6.2, true);
    ctx.fillText(s.key, x + 2.5, y + 19.6);
    if (s.mp > 0) {
      ctx.textAlign = "right";
      ctx.fillStyle = h.mp >= s.mp ? "#78c8ff" : "#ff6b6b";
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
      ctx.fillStyle = "#fff"; ctx.font = monoFont(8.0, true);
      ctx.textAlign = "center";
      ctx.fillText(s.cd >= 100 ? "封" : s.cd.toFixed(1), x + sw / 2, y + 14);
      ctx.textAlign = "left";
    }
  });

  // Potions & Menu shortcut (Right side of HUD)
  const px0 = 304;
  // What the running wager has taken away, labelled where the player would look for it
  const tabu = sealed(game, "skill") ? [sx0 + pitch, (slots.length - 1) * pitch - 4, "技能被封住"] : sealed(game, "flask") ? [px0, 114, "瓶子被封住"] : null;
  if (tabu) {
    ctx.fillStyle = "#b3202f"; ctx.fillRect(tabu[0], hy - 11, tabu[1], 11);
    ctx.fillStyle = "#fff"; ctx.font = uiFont(7.4, true); ctx.textAlign = "center";
    ctx.fillText(tabu[2], tabu[0] + tabu[1] / 2, hy - 3);
    ctx.textAlign = "left";
  }
  // HP Pot
  ctx.lineWidth = 0.6;
  ctx.fillStyle = "#241724"; ctx.fillRect(px0, hy + 3, 54, 22);
  ctx.strokeStyle = "#8a2f40"; ctx.strokeRect(px0 + 0.3, hy + 3.3, 53.4, 21.4);
  if (IMG.props.hp) ctx.drawImage(IMG.props.hp.img, px0 + 4, hy + 5, 11, 16);
  ctx.fillStyle = h.hpPots > 0 ? "#ff8590" : "#6c5966"; ctx.font = monoFont(7.4, true);
  ctx.fillText(`[1] x${h.hpPots}`, px0 + 17, hy + 16.8);

  // MP Pot
  ctx.fillStyle = "#161d2e"; ctx.fillRect(px0 + 58, hy + 3, 54, 22);
  ctx.strokeStyle = "#2e5c99"; ctx.strokeRect(px0 + 58.3, hy + 3.3, 53.4, 21.4);
  if (IMG.props.mp) ctx.drawImage(IMG.props.mp.img, px0 + 62, hy + 5, 10, 16);
  ctx.fillStyle = h.mpPots > 0 ? "#7cc4ff" : "#566378"; ctx.font = monoFont(7.4, true);
  ctx.fillText(`[2] x${h.mpPots}`, px0 + 75, hy + 16.8);

  // Compact in-game hotkey reminders (B Equip / ESC Menu)
  const mx0 = 420;
  ctx.fillStyle = "#191526"; ctx.fillRect(mx0, hy + 3, 54, 22);
  ctx.strokeStyle = "#483a63"; ctx.strokeRect(mx0 + 0.3, hy + 3.3, 53.4, 21.4);
  ctx.fillStyle = "#c9bede"; ctx.font = monoFont(6.3, true);
  ctx.fillText("[B]  装备", mx0 + 5, hy + 12.2);
  ctx.fillText("[ESC] 菜单", mx0 + 5, hy + 21.2);

  // Stage / Warning Banner (suppressed while cinematic Boss Intro plaque is active)
  if (game.bannerTimer > 0 && !(game.bossIntro && game.bossIntro.timer > 0)) {
    const a = Math.min(1, game.bannerTimer * 1.5);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = "rgba(10, 6, 16, 0.82)";
    ctx.fillRect(0, 74, W, 42);
    ctx.fillStyle = r.boss && !game.roomCleared ? "#ff3c4d" : "#ffd347";
    ctx.fillRect(0, 74, W, 1.5);
    ctx.fillRect(0, 114.5, W, 1.5);
    ctx.textAlign = "center";
    ctx.font = uiFont(15, true);
    ctx.lineWidth = 1.6; ctx.lineJoin = "round"; ctx.strokeStyle = "rgba(12, 6, 16, 0.9)";
    ctx.strokeText(game.bannerText, W / 2, 95);
    ctx.fillText(game.bannerText, W / 2, 95);
    ctx.fillStyle = "#e3daf2";
    ctx.font = uiFont(8.4, false);
    ctx.fillText(game.bannerSub, W / 2, 108);
    ctx.textAlign = "left";
    ctx.restore();
  }
}

export function renderOverlay() {
  if (game.mode === "title") {
    const selectedId = currentClassId();
    const selectedCls = CLASSES[selectedId] || CLASSES.swordsman;
    const p = game.progress;

    ctx.fillStyle = "rgba(7, 5, 13, 0.78)";
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center";
    ctx.fillStyle = "#d95b6a";
    ctx.font = monoFont(6.8, true);
    ctx.fillText("SHADOW DUNGEON · 暗 影 地 下 城", W / 2, 14);

    ctx.font = uiFont(15.5, true);
    ctx.fillStyle = "#180a10";
    ctx.fillText("暗影地下城 · 抉择你的宿命", W / 2 + 0.8, 32.8);
    ctx.fillStyle = "#ffd347";
    ctx.fillText("暗影地下城 · 抉择你的宿命", W / 2, 32);

    // 4 Hero Cards
    const frameKey = Math.floor(game.time * 4) % 2 === 0 ? "idle0" : "idle1";
    const statLabels = [["攻", "atk"], ["速", "spd"], ["距", "rng"]];
    for (let i = 0; i < TITLE_LAYOUT.cards.length; i++) {
      const card = TITLE_LAYOUT.cards[i];
      const cls = CLASSES[card.id];
      const selected = card.id === selectedId;
      const saved = charProgress(card.id);
      const hasSaved = hasCharProgress(card.id);
      const cx = card.x + card.w / 2;

      ctx.fillStyle = selected ? (cls.accentBg || "rgba(42, 20, 32, 0.94)") : "rgba(15, 12, 24, 0.92)";
      ctx.fillRect(card.x, card.y, card.w, card.h);
      ctx.strokeStyle = selected ? "#ffd347" : "#443a5c";
      ctx.lineWidth = selected ? 1.2 : 0.6;
      ctx.strokeRect(card.x + 0.4, card.y + 0.4, card.w - 0.8, card.h - 0.8);
      ctx.lineWidth = 0.6;

      if (selected) {
        ctx.fillStyle = cls.accent || "#e03c48";
        ctx.fillRect(card.x + 2, card.y + 2, card.w - 4, 2.5);
      }

      // Slot key [1]..[4] + saved level badge
      ctx.textAlign = "left";
      ctx.fillStyle = selected ? "#ffd347" : "#8a80a3";
      ctx.font = monoFont(7.2, true);
      ctx.fillText(`[${i + 1}]`, card.x + 6, card.y + 14);
      if (hasSaved && saved) {
        ctx.textAlign = "right";
        ctx.fillStyle = "#9fe8ff";
        ctx.fillText(`LV.${level(saved)}`, card.x + card.w - 6, card.y + 14);
      } else if (selected) {
        ctx.textAlign = "right";
        ctx.fillStyle = "#ffd347";
        ctx.font = uiFont(7.0, true);
        ctx.fillText("已选择", card.x + card.w - 6, card.y + 14);
      }

      // Ground shadow + animated Hi-bit sprite preview
      ctx.fillStyle = "rgba(0, 0, 0, 0.48)";
      ctx.beginPath();
      ctx.ellipse(cx, card.y + 68, 19, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      const sp = IMG[cls.sprites]?.[frameKey] || IMG[cls.sprites]?.idle0;
      if (sp) {
        const feetY = card.y + 69;
        const sc = Math.min(1, 56 / Math.max(1, sp.h), 90 / Math.max(1, sp.w));
        const dw = Math.round(sp.w * sc);
        const dh = Math.round(sp.h * sc);
        ctx.drawImage(sp.img, Math.round(cx - sp.ax * sc), Math.round(feetY - sp.ay * sc), dw, dh);
      }

      // Name & role
      ctx.textAlign = "center";
      ctx.fillStyle = selected ? "#ffd347" : "#f0e8fc";
      ctx.font = uiFont(9.5, true);
      ctx.fillText(cls.name, cx, card.y + 85);
      ctx.fillStyle = cls.accent || "#ff8590";
      ctx.font = uiFont(6.6, true);
      ctx.fillText(cls.role || "", cx, card.y + 95.5);

      // Stat bars (攻 / 速 / 距)
      const stats = cls.stats || { atk: 4, spd: 4, rng: 4 };
      ctx.textAlign = "left";
      for (let s = 0; s < statLabels.length; s++) {
        const [lbl, key] = statLabels[s];
        const sy = card.y + 103 + s * 9.5;
        ctx.fillStyle = "#b7adc9";
        ctx.font = uiFont(6.6, false);
        ctx.fillText(lbl, card.x + 8, sy + 5.8);
        ctx.fillStyle = "#261f36";
        ctx.fillRect(card.x + 22, sy + 1, 80, 4.5);
        ctx.fillStyle = selected ? (cls.accent || "#e03c48") : "#6a5d8a";
        ctx.fillRect(card.x + 22, sy + 1, Math.round(80 * (Math.min(5, stats[key]) / 5)), 4.5);
      }

      // Bottom progress summary: collection + best area ranks
      ctx.textAlign = "center";
      ctx.font = uiFont(6.4, false);
      if (hasSaved && saved) {
        const col = collectionStats(card.id, saved);
        const r1 = saved.records?.area1?.bestRank;
        const r2 = saved.records?.area2?.bestRank;
        const rankTag = r2 ? `一:${r1 || "-"} 二:${r2}` : r1 ? `一区 ${r1}` : `魂 ${saved.souls}`;
        ctx.fillStyle = r2 ? "#ffd347" : "#9fe8ff";
        ctx.fillText(`图鉴 ${col.count}/${col.total} · ${rankTag}`, cx, card.y + 143);
      } else {
        ctx.fillStyle = "#8f85a6";
        ctx.fillText("未启程 · 按 ENTER 开始", cx, card.y + 143);
      }
    }

    // Selected class mechanic highlight
    ctx.textAlign = "center";
    ctx.fillStyle = selectedCls.accent || "#ffd347";
    ctx.font = uiFont(7.6, true);
    ctx.fillText(`✦ ${selectedCls.name}：${selectedCls.tip || selectedCls.role}`, W / 2, 206);

    // Left Pill: Loot-Unlock Adventure vs Free Sandbox Mode
    const mb = TITLE_LAYOUT.modeBtn;
    const isLoot = p ? !!p.lootMode : true;
    ctx.fillStyle = isLoot ? "rgba(38, 22, 48, 0.92)" : "rgba(22, 38, 48, 0.92)";
    ctx.fillRect(mb.x, mb.y, mb.w, mb.h);
    ctx.lineWidth = 0.7;
    ctx.strokeStyle = isLoot ? "#f5c249" : "#6ee7ff";
    ctx.strokeRect(mb.x + 0.3, mb.y + 0.3, mb.w - 0.6, mb.h - 0.6);
    ctx.fillStyle = isLoot ? "#ffd347" : "#8cf0ff";
    ctx.font = uiFont(7.4, true);
    ctx.fillText(isLoot ? "⚔ 刷宝冒险 (TAB切换)" : "🎯 全装练习 (TAB切换)", mb.x + mb.w / 2, mb.y + 13.8);

    // Center CTA: Start / Continue
    const btn = TITLE_LAYOUT.startBtn;
    const pulse = 0.86 + 0.14 * Math.sin(game.time * 5.2);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = selectedCls.accent || "#d93644";
    ctx.fillRect(btn.x, btn.y, btn.w, btn.h);
    ctx.lineWidth = 0.9;
    ctx.strokeStyle = "#ffd347";
    ctx.strokeRect(btn.x + 0.4, btn.y + 0.4, btn.w - 0.8, btn.h - 0.8);
    ctx.fillStyle = "#fff";
    ctx.font = uiFont(9.6, true);
    const cta = hasProgress()
      ? `继续「${selectedCls.name}」(ENTER)`
      : `以「${selectedCls.name}」启程 (ENTER)`;
    ctx.fillText(cta, btn.x + btn.w / 2, btn.y + 16.5);
    ctx.globalAlpha = 1;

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
    ctx.font = uiFont(7.2, true);
    ctx.fillText(canAbyss ? (abyssOn ? "🔥 深渊试炼：开启" : "深渊试炼：关闭") : "🔒 通关二区解锁深渊", ab.x + ab.w / 2, ab.y + 13.8);

    ctx.fillStyle = "#968cab";
    ctx.font = uiFont(6.5, false);
    ctx.fillText("←/→ 或 1-4 选职业 · TAB 切换刷宝/练习 · 游戏内按 ESC 打开暂停与设置", W / 2, 261.5);
    ctx.textAlign = "left";
  }
  else if (game.mode === "pause") {
    ctx.fillStyle = "rgba(6, 4, 12, 0.62)";
    ctx.fillRect(0, 0, W, H);
  }
  else if (game.mode === "gameover") {
    const { lost, dropped, bet } = game.lastDeath || {};
    const dt = Math.max(0, game.time - game.overlayAt);
    const bgA = Math.min(0.84, dt * 1.4);
    const bandP = Math.min(1, Math.max(0, (dt - 0.16) / 0.38));
    const titleA = Math.min(1, Math.max(0, (dt - 0.24) / 0.42));
    const infoA = Math.min(1, Math.max(0, (dt - 0.56) / 0.38));

    ctx.save();
    ctx.fillStyle = `rgba(8, 3, 7, ${bgA.toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);

    // Souls-style expanding crimson ribbon behind title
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
      ctx.font = uiFont(28, true);
      ctx.lineWidth = 2.4; ctx.lineJoin = "round"; ctx.strokeStyle = "rgba(18, 4, 8, 0.95)";
      ctx.strokeText("你  死  了", W / 2, 110);
      ctx.fillStyle = "#d42436";
      ctx.fillText("你  死  了", W / 2, 110);
    }

    if (infoA > 0) {
      ctx.globalAlpha = infoA;
      ctx.font = uiFont(9.2, false);
      ctx.fillStyle = "#9fe8ff";
      ctx.fillText(dropped ? `掉落了 ${dropped} 魂，回到此处可以取回` : "身上没有魂可以掉落", W / 2, 146);
      if (lost) {
        ctx.fillStyle = "#a8909a";
        ctx.fillText(`之前未取回的 ${lost} 魂已经消散`, W / 2, 162);
      }
      if (bet) {
        ctx.fillStyle = "#ff5e6c"; ctx.font = uiFont(10.5, true);
        ctx.fillText(bet, W / 2, 180);
        ctx.font = uiFont(9.2, false);
      }
      const promptPulse = dt > 0.8 ? 0.72 + 0.28 * Math.sin(game.time * 4.5) : 0.4;
      ctx.globalAlpha = infoA * promptPulse;
      ctx.fillStyle = "#ebe2f8";
      ctx.fillText("按 ENTER 或点击，在篝火醒来", W / 2, bet ? 204 : 190);
    }
    ctx.textAlign = "left";
    ctx.restore();
  }
  else if (game.mode === "victory") {
    const v = game.lastVictory || {};
    const area = v.area || ROOMS[game.roomIdx]?.area || 1;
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
    ctx.font = uiFont(15.5, true);
    const clearTitle = isFrost
      ? (v.abyss ? "深渊 · 寒霜古墓征服!!" : "寒霜古墓 · 征服达成!")
      : (v.abyss ? "深渊 · 暗影地牢通关!!" : "DUNGEON CLEAR · 地下城通关!");
    ctx.fillText(clearTitle, W / 2, 56);

    if (v.unlockedAbyss) {
      ctx.fillStyle = "#ff8590"; ctx.font = uiFont(8.2, true);
      ctx.fillText("🔥 终局挑战「深渊试炼 (NG+)」已解锁！可在篝火或标题页开启", W / 2, 71);
    } else if (v.unlockedArea2 || ROOMS[game.roomIdx]?.key === "throne") {
      ctx.fillStyle = "#6ee7ff"; ctx.font = uiFont(8.2, false);
      ctx.fillText("✦ 第二区域「寒霜古墓」已开放：营地左侧传送门", W / 2, 71);
    } else if (isFrost) {
      ctx.fillStyle = "#a8e6ff"; ctx.font = uiFont(8.2, false);
      ctx.fillText("✦ 永冻霜骸领主已陨落 · 寒霜之冠归于沉寂", W / 2, 71);
    }

    // Rank stamp
    ctx.font = monoFont(28, true);
    ctx.lineWidth = 2; ctx.lineJoin = "round"; ctx.strokeStyle = "rgba(18, 6, 18, 0.9)";
    ctx.strokeText(rank, W / 2 + 104, 114);
    ctx.fillStyle = rank === "SSS" ? "#ffd347" : "#ff5e6c";
    ctx.fillText(rank, W / 2 + 104, 114);
    ctx.fillStyle = "#ffd347"; ctx.font = uiFont(7.6, true);
    ctx.fillText(v.isNewRank ? "★ 新最高评价" : "通关评价", W / 2 + 104, 127);

    ctx.textAlign = "left";
    ctx.fillStyle = "#ebe2f8"; ctx.font = uiFont(8.8, false);
    ctx.fillText(`通关用时:  ${game.runTime.toFixed(1)} 秒${v.isNewTime ? "  ★新纪录" : ""}`, 98, 92);
    ctx.fillText(`最高连击:  ${game.maxCombo} HIT`, 98, 110);
    ctx.fillText(`击杀怪物:  ${game.kills} 只`, 98, 128);
    ctx.fillText(`受击次数:  ${game.hitsTaken} 次 · 死亡 ${game.deaths} 次`, 98, 146);
    ctx.fillStyle = "#ffd347";
    ctx.fillText(`总得分:    ${game.score}  |  持有 ${game.progress.souls} 魂`, 98, 164);
    ctx.fillStyle = "#ffcf40";
    ctx.fillText(`★ 战利品:  ${epicLabel}${v.epicIsNew ? " [新解锁!]" : ""}`, 98, 182);
    const col = collectionStats(game.hero?.classId || "swordsman", game.progress);
    ctx.fillStyle = "#9fe8ff";
    ctx.font = uiFont(8.0, false);
    ctx.fillText(`装备图鉴:  ${col.count} / ${col.total}（${game.progress.lootMode ? "刷宝冒险" : "全装练习"}）`, 98, 198);

    ctx.textAlign = "center";
    ctx.fillStyle = isFrost ? "#2b6cb0" : "#d93644";
    ctx.fillRect(156, 206, 168, 22);
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = "#ffd347";
    ctx.strokeRect(156.4, 206.4, 167.2, 21.2);
    ctx.fillStyle = "#fff"; ctx.font = uiFont(9.2, true);
    ctx.fillText(isFrost ? "按 ENTER 返回极寒前哨" : "按 ENTER 返回余烬营地", W / 2, 220.5);
    ctx.textAlign = "left";
  }
}
