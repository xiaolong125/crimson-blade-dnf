import { IMG } from "./assets.js";
import { H, W } from "./config.js";
import { CLASSES } from "./data/classes.js";
import { ROOMS } from "./data/rooms.js";
import { SKILLS } from "./data/skills.js";
import { skillCooldown, skillCost } from "./equipment.js";
import { level } from "./progress.js";
import { hasProgress } from "./save.js";
import { ctx } from "./screen.js";
import { game } from "./state.js";

export function renderHUD() {
  const h = game.hero;
  const r = ROOMS[game.roomIdx];

  // Top-left Room Info
  ctx.fillStyle = "rgba(12, 10, 18, 0.72)";
  ctx.fillRect(6, 6, 126, 22);
  ctx.strokeStyle = "#4c3e68"; ctx.lineWidth = 1;
  ctx.strokeRect(6.5, 6.5, 125, 21);
  ctx.fillStyle = "#f5c249";
  ctx.font = "bold 9px monospace";
  ctx.fillText(`${r.title} ${r.name}`, 10, 16);
  ctx.fillStyle = "#b8aecf";
  ctx.font = "8px monospace";
  ctx.fillText(`魂 ${game.progress.souls}`, 10, 25);

  // Top-right minimap
  const mx = W - 6 - ROOMS.length * 20, my = 8;
  for (let i = 0; i < ROOMS.length; i++) {
    const rx = mx + i * 20;
    ctx.fillStyle = i < game.roomIdx ? "#397a54" : i === game.roomIdx ? "#e03c48" : "#242033";
    ctx.fillRect(rx, my, 14, 12);
    ctx.strokeStyle = i === game.roomIdx ? "#ffd347" : "#5a4d75";
    ctx.strokeRect(rx + 0.5, my + 0.5, 13, 11);
    ctx.fillStyle = "#fff"; ctx.font = "bold 8px monospace";
    ctx.fillText(ROOMS[i].label, rx + (ROOMS[i].safe ? 3 : 5), my + 9);
    if (i < ROOMS.length - 1) {
      ctx.fillStyle = "#6c5f87";
      ctx.fillRect(rx + 14, my + 5, 6, 2);
    }
  }

  // Active Enemy / Boss Multi-Bar HP Gauge (Top-Center, classic arcade style)
  const boss = game.enemies.find(e => e.type === "boss");
  const target = boss || (game.lastTargetTimer > 0 && game.lastTarget && game.lastTarget.hp > 0 ? game.lastTarget : null);
  if (target) {
    const bw = target.type === "boss" ? 196 : 148;
    const bx = Math.round((W - bw) / 2);
    const by = 8;
    ctx.fillStyle = "rgba(10, 8, 16, 0.84)";
    ctx.fillRect(bx - 4, by - 2, bw + 8, 22);
    ctx.strokeStyle = target.type === "boss" ? "#ff4757" : "#584b70";
    ctx.strokeRect(bx - 3.5, by - 1.5, bw + 7, 21);

    ctx.fillStyle = target.type === "boss" ? "#ffd347" : "#f0eaf8";
    ctx.font = "bold 8px monospace";
    ctx.fillText(target.name, bx, by + 7);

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
      ctx.fillStyle = "#ffd347"; ctx.font = "bold 8px monospace";
      ctx.fillText(`x${Math.max(0, remBars)}`, bx + bw - 16, by + 7);
    }
  }

  // Combo Counter (Top-Right below minimap)
  if (game.combo >= 2) {
    const cx = W - 92, cy = 42;
    const rank = game.combo >= 25 ? "UNSTOPPABLE!" : game.combo >= 15 ? "SICK!!" : game.combo >= 8 ? "AWESOME!" : "GOOD!";
    ctx.fillStyle = "#ffd347";
    ctx.font = `bold ${18 + Math.round(game.comboPop / 0.14 * 9)}px monospace`;
    ctx.fillText(`${game.combo}`, cx, cy);
    ctx.fillStyle = "#ff5e6c";
    ctx.font = "bold 9px monospace";
    ctx.fillText("HIT!", cx + 32, cy - 2);
    ctx.fillStyle = "#fff0a8";
    ctx.font = "bold 8px monospace";
    ctx.fillText(rank, cx, cy + 10);
    // Decay bar
    ctx.fillStyle = "#2b2238";
    ctx.fillRect(cx, cy + 13, 76, 3);
    ctx.fillStyle = "#ff5e6c";
    ctx.fillRect(cx, cy + 13, Math.round(76 * (game.comboTimer / 2.6)), 3);
  }

  // NEXT ROOM flashing arrow
  if (game.roomCleared && game.roomIdx < ROOMS.length - 1) {
    if (Math.floor(game.time * 4) % 2 === 0) {
      ctx.fillStyle = "rgba(12, 10, 20, 0.78)";
      ctx.fillRect(W - 96, 102, 86, 22);
      ctx.strokeStyle = "#ffd347"; ctx.strokeRect(W - 95.5, 102.5, 85, 21);
      ctx.fillStyle = "#ffd347"; ctx.font = "bold 11px monospace";
      ctx.fillText("GO NEXT →", W - 86, 117);
    }
  }

  // ========================
  // BOTTOM HUD BAR (y: 244..270)
  // ========================
  const hy = H - 28;
  ctx.fillStyle = "rgba(12, 10, 18, 0.92)";
  ctx.fillRect(0, hy, W, 28);
  ctx.fillStyle = "#483a63";
  ctx.fillRect(0, hy, W, 1);

  // HP Bar (Red) & MP Bar (Blue)
  ctx.fillStyle = "#f2eafc"; ctx.font = "bold 8px monospace";
  ctx.fillText(`${CLASSES[h.classId].name} LV.${level(game.progress)}`, 8, hy + 8);

  // Active buffs, just above the bar
  const BUFFS = { lifesteal: ["血誓", "#ff5e6c"], stone: ["石像", "#ffcf40"] };
  let bx0 = 8;
  for (const k in BUFFS) {
    if (!(h.buffs[k] > 0)) continue;
    ctx.fillStyle = "rgba(12, 10, 18, 0.8)"; ctx.fillRect(bx0, hy - 13, 44, 11);
    ctx.fillStyle = BUFFS[k][1]; ctx.font = "bold 8px monospace";
    ctx.fillText(`${BUFFS[k][0]} ${h.buffs[k].toFixed(1)}`, bx0 + 3, hy - 5);
    bx0 += 47;
  }

  // HP
  ctx.fillStyle = "#28141c"; ctx.fillRect(8, hy + 10, 112, 6);
  ctx.fillStyle = "#ffd9a0"; ctx.fillRect(8, hy + 10, Math.round(112 * (h.lagHp / h.maxHp)), 6);
  ctx.fillStyle = "#e53946"; ctx.fillRect(8, hy + 10, Math.round(112 * (h.hp / h.maxHp)), 6);
  ctx.fillStyle = "rgba(255,255,255,0.22)"; ctx.fillRect(8, hy + 10, Math.round(112 * (h.hp / h.maxHp)), 2);
  ctx.font = "bold 7px monospace";
  const hpTxt = `HP ${Math.ceil(h.hp)}/${h.maxHp}`;
  ctx.fillStyle = "#100712"; ctx.fillText(hpTxt, 12, hy + 16);
  ctx.fillStyle = "#fff"; ctx.fillText(hpTxt, 11, hy + 15);

  // MP
  ctx.fillStyle = "#141d2e"; ctx.fillRect(8, hy + 17, 112, 6);
  ctx.fillStyle = "#2f8cff"; ctx.fillRect(8, hy + 17, Math.round(112 * (h.mp / h.maxMp)), 6);
  ctx.fillStyle = "rgba(255,255,255,0.22)"; ctx.fillRect(8, hy + 17, Math.round(112 * (h.mp / h.maxMp)), 2);
  const mpTxt = `MP ${Math.floor(h.mp)}/${h.maxMp}`;
  ctx.fillStyle = "#080f1a"; ctx.fillText(mpTxt, 12, hy + 23);
  ctx.fillStyle = "#fff"; ctx.fillText(mpTxt, 11, hy + 22);

  // Stamina; turns grey while too winded to sprint
  ctx.fillStyle = "#16241a"; ctx.fillRect(8, hy + 24, 112, 3);
  ctx.fillStyle = h.winded ? "#8a8f86" : "#5fc46a"; ctx.fillRect(8, hy + 24, Math.round(112 * (h.stamina / h.maxStamina)), 3);

  // 5 Skill Hotkeys (Center)
  const slots = [{ label: "斩", key: "J", cd: 0, maxCd: 1, mp: 0, col: "#e0e0e0" }];
  for (const [slot, key] of [["launcher", "K"], ["weapon", "U"], ["relic", "I"], ["awaken", "O"]]) {
    const id = h.slots[slot], sk = SKILLS[id];
    slots.push({ label: sk.icon, key, cd: h.cds[id], maxCd: skillCooldown(h, slot), mp: skillCost(h, id), col: sk.color });
  }
  const sx0 = 148;
  slots.forEach((s, idx) => {
    const x = sx0 + idx * 38;
    const y = hy + 3;
    const ready = s.cd <= 0 && h.mp >= s.mp;
    ctx.fillStyle = ready ? "#241d33" : "#15121f";
    ctx.fillRect(x, y, 32, 22);
    ctx.strokeStyle = ready ? s.col : "#463d59";
    ctx.strokeRect(x + 0.5, y + 0.5, 31, 21);

    ctx.fillStyle = ready ? s.col : "#6f6782";
    ctx.font = "bold 9px monospace";
    ctx.fillText(s.label, x + 11, y + 12);
    ctx.fillStyle = "#d9d0eb"; ctx.font = "7px monospace";
    ctx.fillText(s.key, x + 3, y + 20);
    if (s.mp > 0) {
      ctx.fillStyle = "#66b8ff";
      ctx.fillText(`${s.mp}`, x + 19, y + 20);
    }
    if (s.cd > 0) {
      const ch = Math.round(22 * (s.cd / s.maxCd));
      ctx.fillStyle = "rgba(8, 6, 14, 0.72)";
      ctx.fillRect(x + 1, y + 22 - ch, 30, ch);
      ctx.fillStyle = "#fff"; ctx.font = "bold 9px monospace";
      ctx.fillText(s.cd.toFixed(1), x + 7, y + 14);
    }
  });

  // Potions (Right side of HUD)
  const px0 = 352;
  // HP Pot
  ctx.fillStyle = "#241724"; ctx.fillRect(px0, hy + 3, 56, 22);
  ctx.strokeStyle = "#8a2f40"; ctx.strokeRect(px0 + 0.5, hy + 3.5, 55, 21);
  if (IMG.props.hp) ctx.drawImage(IMG.props.hp.img, px0 + 4, hy + 5, 11, 16);
  ctx.fillStyle = "#ff8590"; ctx.font = "bold 8px monospace";
  ctx.fillText(`[1] x${h.hpPots}`, px0 + 18, hy + 17);

  // MP Pot
  ctx.fillStyle = "#161d2e"; ctx.fillRect(px0 + 62, hy + 3, 56, 22);
  ctx.strokeStyle = "#2e5c99"; ctx.strokeRect(px0 + 62.5, hy + 3.5, 55, 21);
  if (IMG.props.mp) ctx.drawImage(IMG.props.mp.img, px0 + 66, hy + 5, 10, 16);
  ctx.fillStyle = "#7cc4ff"; ctx.font = "bold 8px monospace";
  ctx.fillText(`[2] x${h.mpPots}`, px0 + 80, hy + 17);

  // Stage / Warning Banner
  if (game.bannerTimer > 0) {
    const a = Math.min(1, game.bannerTimer * 1.5);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = "rgba(10, 6, 16, 0.78)";
    ctx.fillRect(0, 74, W, 42);
    ctx.fillStyle = r.boss && !game.roomCleared ? "#ff3c4d" : "#ffd347";
    ctx.fillRect(0, 74, W, 2);
    ctx.fillRect(0, 114, W, 2);
    ctx.textAlign = "center";
    ctx.font = "bold 16px monospace";
    ctx.fillText(game.bannerText, W / 2, 95);
    ctx.fillStyle = "#e3daf2";
    ctx.font = "9px monospace";
    ctx.fillText(game.bannerSub, W / 2, 108);
    ctx.textAlign = "left";
    ctx.restore();
  }
}

export function renderOverlay() {
  if (game.mode === "title") {
    ctx.fillStyle = "rgba(8, 6, 14, 0.58)";
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center";
    ctx.fillStyle = "#e03c48";
    ctx.font = "bold 10px monospace";
    ctx.fillText("AGENT SPRITE FORGE · HI-BIT PIXEL EDITION", W / 2, 52);

    ctx.fillStyle = "#180a10";
    ctx.font = "bold 26px monospace";
    ctx.fillText("赤鬼刃客 · 暗影地下城", W / 2 + 2, 84);
    ctx.fillStyle = "#ffd347";
    ctx.fillText("赤鬼刃客 · 暗影地下城", W / 2, 82);

    // Draw hero preview on left of title box
    ctx.fillStyle = "rgba(18, 14, 28, 0.88)";
    ctx.fillRect(88, 100, 304, 88);
    ctx.strokeStyle = "#e03c48";
    ctx.strokeRect(88.5, 100.5, 303, 87);
    ctx.fillStyle = "#eee6fa";
    ctx.font = "9px monospace";
    ctx.fillText("经典 2.5D 横版地下城清版动作 · 三幕闯关 + 牛头领主 Boss 战", W / 2, 118);
    ctx.fillStyle = "#b9b0cc";
    ctx.font = "8px monospace";
    ctx.fillText("移动: WASD / 方向键 (双击或Shift冲刺)    跳跃: Space / C", W / 2, 136);
    ctx.fillText("普攻连段: J / X    升月斩: K / Z    武器战技: U / Q", W / 2, 150);
    ctx.fillText("遗物技能: I / E    觉醒: O / R    红蓝瓶: 1 / 2", W / 2, 164);
    ctx.fillStyle = "#ff8590";
    ctx.fillText("闪避: L / V    篝火互动: F    装备: B    死亡会掉魂，记得回去捡", W / 2, 179);

    const pulse = 0.72 + 0.28 * Math.sin(game.time * 5.5);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = "#d93644";
    ctx.fillRect(156, 202, 168, 28);
    ctx.strokeStyle = "#ffd347";
    ctx.strokeRect(156.5, 202.5, 167, 27);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 12px monospace";
    ctx.fillText(hasProgress() ? "点击画面 或 按 ENTER 继续" : "点击画面 或 按 ENTER 开始", W / 2, 220);
    ctx.globalAlpha = 1;
    ctx.textAlign = "left";
  }
  else if (game.mode === "pause") {
    ctx.fillStyle = "rgba(8, 6, 14, 0.65)";
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffd347"; ctx.font = "bold 18px monospace";
    ctx.fillText("PAUSED · 已暂停", W / 2, 124);
    ctx.fillStyle = "#ddd4ec"; ctx.font = "10px monospace";
    ctx.fillText("按 P 或 ESC 继续战斗", W / 2, 144);
    ctx.textAlign = "left";
  }
  else if (game.mode === "gameover") {
    const { lost, dropped } = game.lastDeath;
    ctx.fillStyle = "rgba(8, 4, 8, 0.78)";
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center";
    ctx.fillStyle = "#c8202f"; ctx.font = "bold 30px monospace";
    ctx.fillText("你死了", W / 2, 112);
    ctx.font = "10px monospace";
    ctx.fillStyle = "#9fe8ff";
    ctx.fillText(dropped ? `掉落了 ${dropped} 魂，回去可以取回` : "身上没有魂可以掉落", W / 2, 138);
    if (lost) {
      ctx.fillStyle = "#a8909a";
      ctx.fillText(`之前掉落的 ${lost} 魂已经消散`, W / 2, 154);
    }
    ctx.fillStyle = "#ddd4ec";
    ctx.fillText("按 ENTER 或点击，在篝火醒来", W / 2, 186);
    ctx.textAlign = "left";
  }
  else if (game.mode === "victory") {
    ctx.fillStyle = "rgba(8, 6, 14, 0.78)";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "rgba(20, 16, 32, 0.95)";
    ctx.fillRect(92, 42, 296, 184);
    ctx.strokeStyle = "#ffd347";
    ctx.lineWidth = 2;
    ctx.strokeRect(92, 42, 296, 184);
    ctx.lineWidth = 1;

    ctx.textAlign = "center";
    ctx.fillStyle = "#ffd347";
    ctx.font = "bold 18px monospace";
    ctx.fillText("DUNGEON CLEAR · 地下城通关!", W / 2, 68);

    // Rank calculation
    const rankScore = 50 + Math.min(30, game.maxCombo * 1.4) + Math.max(0, 25 - game.hitsTaken * 4 - game.deaths * 10) + (game.runTime < 120 ? 15 : 5);
    const rank = rankScore >= 95 ? "SSS" : rankScore >= 82 ? "SS" : rankScore >= 68 ? "S" : rankScore >= 50 ? "A" : "B";
    ctx.fillStyle = "#ff5e6c"; ctx.font = "bold 30px monospace";
    ctx.fillText(rank, W / 2 + 95, 118);
    ctx.fillStyle = "#ffd347"; ctx.font = "8px monospace";
    ctx.fillText("通关评价", W / 2 + 95, 130);

    ctx.textAlign = "left";
    ctx.fillStyle = "#ebe2f8"; ctx.font = "10px monospace";
    ctx.fillText(`通关用时:  ${game.runTime.toFixed(1)} 秒`, 114, 98);
    ctx.fillText(`最高连击:  ${game.maxCombo} HIT`, 114, 116);
    ctx.fillText(`击杀怪物:  ${game.kills} 只`, 114, 134);
    ctx.fillText(`受击次数:  ${game.hitsTaken} 次 · 死亡 ${game.deaths} 次`, 114, 152);
    ctx.fillStyle = "#ffd347";
    ctx.fillText(`总得分:    ${game.score}  |  持有 ${game.progress.souls} 魂`, 114, 170);
    ctx.fillStyle = "#ffcf40";
    ctx.fillText("★ 战利品: [史诗] 赤炎魔剑", 114, 186);

    ctx.textAlign = "center";
    ctx.fillStyle = "#d93644";
    ctx.fillRect(164, 196, 152, 22);
    ctx.strokeStyle = "#ffd347";
    ctx.strokeRect(164.5, 196.5, 151, 21);
    ctx.fillStyle = "#fff"; ctx.font = "bold 10px monospace";
    ctx.fillText("按 ENTER 或点击 返回营地", W / 2, 211);
    ctx.textAlign = "left";
  }
}
