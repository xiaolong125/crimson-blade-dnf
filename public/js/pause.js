// In-game Pause & Settings modal (replaces the old web demo toolbar & bare pause text).
import { sfx } from "./audio.js";
import { bgm } from "./bgm.js";
import { CLASSES } from "./data/classes.js";
import { applyLoadout } from "./equipment.js";
import { releaseInput, updateBgmBtn, updateMuteBtn } from "./input.js";
import { collectionStats, isUnlocked } from "./loot.js";
import { openMenu } from "./menu.js";
import { abyssUnlocked, level } from "./progress.js";
import { writeSave } from "./save.js";
import { setSetting, settings } from "./settings.js";
import { game } from "./state.js";
import { openCharacterSelect, startRun } from "./world.js";

const panel = document.getElementById("pause-menu");
const ui = { tab: "main", confirmCamp: false, note: "" };
let hooks = { onToggleFullscreen: null };

export function setPauseCallbacks(cbs) {
  hooks = { ...hooks, ...(cbs || {}) };
}

export function openPause() {
  if (game.mode !== "play") return;
  game.mode = "pause";
  ui.tab = "main";
  ui.confirmCamp = false;
  ui.note = "";
  releaseInput();
  sfx.uiConfirm();
  if (panel) {
    panel.hidden = false;
    draw();
  }
}

export function closePause(silent = false) {
  if (game.mode !== "pause") return;
  game.mode = "play";
  ui.confirmCamp = false;
  if (!silent) sfx.uiCancel();
  if (panel) panel.hidden = true;
}

export function togglePause() {
  if (game.mode === "pause") closePause();
  else if (game.mode === "play") openPause();
}

export function handlePauseKey(code) {
  if (code === "Escape" || code === "KeyP") {
    closePause();
  } else if (code === "KeyB") {
    closePause(true);
    openMenu(false);
  } else if (code === "Tab") {
    ui.tab = ui.tab === "main" ? "settings" : "main";
    ui.confirmCamp = false;
    sfx.uiMove();
    draw();
  }
}

function toggleLootMode() {
  const p = game.progress, h = game.hero;
  if (!p || !h) return;
  p.lootMode = !p.lootMode;
  if (p.lootMode) {
    const def = CLASSES[h.classId].loadout;
    for (const slot in p.loadout) {
      if (p.loadout[slot] && !isUnlocked(p, p.loadout[slot])) p.loadout[slot] = def[slot];
    }
    applyLoadout(h);
  }
  writeSave();
  sfx.uiConfirm();
  ui.note = p.lootMode ? "已切换为「刷宝冒险模式」：通过战斗与宝箱解锁装备" : "已切换为「全装练习模式」：全部装备自由搭配";
  draw();
}

function toggleAbyssMode() {
  const p = game.progress;
  if (!p || !abyssUnlocked(p)) {
    sfx.uiDeny();
    ui.note = "通关第二区域「寒霜古墓」后解锁深渊试炼";
    draw();
    return;
  }
  p.abyss = !p.abyss;
  writeSave();
  sfx.uiConfirm();
  ui.note = p.abyss ? "深渊试炼已开启：下次进入房间生效（魂 +50%，掉落提升）" : "深渊试炼已关闭：下次进入房间恢复标准难度";
  draw();
}

function draw() {
  if (!panel) return;
  const h = game.hero, p = game.progress;
  const cls = CLASSES[h?.classId || "swordsman"];
  const col = collectionStats(h?.classId || "swordsman", p);
  const canAbyss = abyssUnlocked(p);
  const touchOn = document.body.classList.contains("touch-on");
  const shakeLabel = settings.shakeScale >= 0.8 ? "强 (100%)" : settings.shakeScale >= 0.3 ? "柔 (50%)" : "关闭 (0%)";

  let body = "";
  if (ui.tab === "main") {
    body = `
      <div class="pause-summary">
        <span><b>${cls.name}</b> LV.${level(p)}</span>
        <span>魂 <em>${p.souls}</em></span>
        <span>图鉴 <em>${col.count}/${col.total}</em></span>
      </div>
      <div class="pause-grid">
        <button class="btn primary" data-act="resume">继续战斗 <kbd>ESC</kbd></button>
        <button class="btn" data-act="equip">装备与图鉴 <kbd>B</kbd></button>
        <button class="btn ${ui.confirmCamp ? "danger" : ""}" data-act="camp">${ui.confirmCamp ? "再次点击确认：返回上次篝火" : "返回上次篝火（保留魂）"}</button>
        <button class="btn" data-act="select">切换职业 / 返回标题</button>
        <button class="btn" data-act="loot">${p.lootMode ? "⚔ 模式：刷宝冒险（点击切练习）" : "🎯 模式：全装练习（点击切刷宝）"}</button>
        <button class="btn ${canAbyss ? "" : "off"}" data-act="abyss">${canAbyss ? (p.abyss ? "🔥 深渊试炼：开启" : "深渊试炼：关闭") : "🔒 深渊试炼（通关二区解锁）"}</button>
      </div>
    `;
  } else {
    body = `
      <div class="settings-list">
        <label class="setting-row">
          <span>背景音乐音量 <em>${bgm.muted ? "静音" : `${Math.round(settings.bgmVol * 100)}%`}</em></span>
          <div class="setting-ctrl">
            <input type="range" min="0" max="100" value="${Math.round(settings.bgmVol * 100)}" data-range="bgm" />
            <button class="btn" data-act="toggle-bgm">${bgm.muted ? "🔕 静音" : "🎵 开启"}</button>
          </div>
        </label>
        <label class="setting-row">
          <span>战斗与界面音效 <em>${sfx.muted ? "静音" : `${Math.round(settings.sfxVol * 100)}%`}</em></span>
          <div class="setting-ctrl">
            <input type="range" min="0" max="100" value="${Math.round(settings.sfxVol * 100)}" data-range="sfx" />
            <button class="btn" data-act="toggle-sfx">${sfx.muted ? "🔇 静音" : "🔊 开启"}</button>
          </div>
        </label>
        <div class="setting-row">
          <span>打击震屏强度 <em>${shakeLabel}</em></span>
          <div class="setting-ctrl">
            <button class="btn" data-act="cycle-shake">切换：${shakeLabel}</button>
          </div>
        </div>
        <div class="setting-row">
          <span>画面与触屏控制</span>
          <div class="setting-ctrl">
            <button class="btn" data-act="toggle-touch">触屏手柄：${touchOn ? "显示" : "隐藏"}</button>
            <button class="btn" data-act="toggle-fs">⛶ 横屏全屏</button>
          </div>
        </div>
      </div>
      <div class="key-sheet">
        <div><kbd>WASD</kbd> / <kbd>↑↓←→</kbd> 移动（双击/<kbd>Shift</kbd> 冲刺）</div>
        <div><kbd>J</kbd>/<kbd>X</kbd> 普攻（长按连击） · <kbd>Space</kbd>/<kbd>C</kbd> 跳跃</div>
        <div><kbd>L</kbd>/<kbd>V</kbd> 闪避（完美闪避必暴击） · <kbd>1</kbd>/<kbd>2</kbd> 红蓝瓶</div>
        <div><kbd>K</kbd> 职业技 · <kbd>U</kbd> 武器战技（K/U 再按变招）</div>
        <div><kbd>I</kbd> 遗物技 · <kbd>O</kbd> 觉醒技 · <kbd>F</kbd> 篝火 · <kbd>B</kbd> 装备</div>
      </div>
    `;
  }

  panel.innerHTML = `<div class="box pause-box">
    <header>
      <div class="tabs">
        <button data-tab="main" class="${ui.tab === "main" ? "on" : ""}">暂停菜单</button>
        <button data-tab="settings" class="${ui.tab === "settings" ? "on" : ""}">设置与按键</button>
      </div>
      <button class="btn" data-act="resume">继续 (ESC)</button>
    </header>
    ${body}
    <footer>${ui.note ? `<strong>${ui.note}</strong>` : ""}<small>Tab 切换页签 · ESC 继续战斗</small></footer>
  </div>`;
}

if (panel) {
  panel.addEventListener("click", (e) => {
    const btn = e.target.closest?.("button");
    if (!btn) {
      if (e.target === panel) closePause();
      return;
    }
    if (btn.dataset.tab) {
      ui.tab = btn.dataset.tab;
      ui.confirmCamp = false;
      ui.note = "";
      sfx.uiMove();
      draw();
      return;
    }
    const act = btn.dataset.act;
    if (act === "resume") closePause();
    else if (act === "equip") { closePause(true); openMenu(false); }
    else if (act === "camp") {
      if (!ui.confirmCamp) {
        ui.confirmCamp = true;
        sfx.uiMove();
        draw();
      } else {
        closePause(true);
        sfx.portal();
        startRun();
      }
    } else if (act === "select") {
      closePause(true);
      writeSave();
      sfx.uiConfirm();
      openCharacterSelect();
    } else if (act === "loot") toggleLootMode();
    else if (act === "abyss") toggleAbyssMode();
    else if (act === "toggle-bgm") {
      bgm.toggleMute();
      updateBgmBtn();
      sfx.uiMove();
      draw();
    } else if (act === "toggle-sfx") {
      sfx.muted = !sfx.muted;
      updateMuteBtn();
      if (!sfx.muted) sfx.uiMove();
      draw();
    } else if (act === "cycle-shake") {
      const next = settings.shakeScale >= 0.8 ? 0.5 : settings.shakeScale >= 0.3 ? 0 : 1.0;
      setSetting("shakeScale", next);
      sfx.uiMove();
      draw();
    } else if (act === "toggle-touch") {
      document.body.classList.toggle("touch-on");
      sfx.uiMove();
      draw();
    } else if (act === "toggle-fs") {
      sfx.uiMove();
      hooks.onToggleFullscreen?.();
    }
  });

  panel.addEventListener("input", (e) => {
    const rng = e.target;
    if (!rng?.dataset?.range) return;
    const val = Math.max(0, Math.min(1, Number(rng.value) / 100));
    if (rng.dataset.range === "bgm") {
      bgm.setVolume(val);
      if (val > 0 && bgm.muted) { bgm.setMuted(false); updateBgmBtn(); }
    } else if (rng.dataset.range === "sfx") {
      sfx.setVolume(val);
      if (val > 0 && sfx.muted) { sfx.muted = false; updateMuteBtn(); }
    }
    const em = rng.closest?.(".setting-row")?.querySelector?.("em");
    if (em) em.textContent = `${Math.round(val * 100)}%`;
  });
}
