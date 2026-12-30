import { sfx } from "./audio.js";
import { bgm } from "./bgm.js";
import { H, W } from "./config.js";
import { CLASSES } from "./data/classes.js";
import { SKILLS } from "./data/skills.js";
import { LINK_WINDOW, activeSlot, applyLoadout, skillCost } from "./equipment.js";
import { CLASS_ORDER, TITLE_LAYOUT } from "./hud.js";
import { sealed } from "./dm-events.js";
import { handleDmKey } from "./dungeon-master.js";
import { isUnlocked } from "./loot.js";
import { handleMenuKey, openMenu } from "./menu.js";
import { handlePauseKey, togglePause } from "./pause.js";
import { abyssUnlocked } from "./progress.js";
import { currentClassId, writeSave } from "./save.js";
import { canvas } from "./screen.js";
import { game } from "./state.js";
import { continueFromOverlay, selectClass } from "./world.js";

const isOverlay = () => ["title", "victory", "gameover"].includes(game.mode);
export const isRotatedLandscape = () => document.body.classList.contains("rotated-landscape");

function canvasPointFromClient(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const rw = rect.width || 1, rh = rect.height || 1;
  if (isRotatedLandscape()) {
    const right = rect.right ?? (rect.left + rw);
    return {
      x: ((clientY - rect.top) / rh) * W,
      y: ((right - clientX) / rw) * H,
    };
  }
  return {
    x: ((clientX - rect.left) / rw) * W,
    y: ((clientY - rect.top) / rh) * H,
  };
}

function toggleTitleLootMode() {
  const p = game.progress, h = game.hero;
  if (!p) return;
  p.lootMode = !p.lootMode;
  if (p.lootMode && h) {
    const def = CLASSES[h.classId].loadout;
    for (const slot in p.loadout) {
      if (p.loadout[slot] && !isUnlocked(p, p.loadout[slot])) p.loadout[slot] = def[slot];
    }
    applyLoadout(h);
  }
  writeSave();
  sfx.uiConfirm();
}

function toggleTitleAbyssMode() {
  const p = game.progress;
  if (!p || !abyssUnlocked(p)) { sfx.uiDeny(); return; }
  p.abyss = !p.abyss;
  writeSave();
  sfx.uiConfirm();
}

function inBox(pt, box) {
  return pt.x >= box.x && pt.x <= box.x + box.w && pt.y >= box.y && pt.y <= box.y + box.h;
}

function handleCanvasTap(clientX, clientY) {
  if (game.mode === "title") {
    if (typeof clientX === "number" && typeof clientY === "number") {
      const pt = canvasPointFromClient(clientX, clientY);
      if (inBox(pt, TITLE_LAYOUT.modeBtn)) { toggleTitleLootMode(); return; }
      if (inBox(pt, TITLE_LAYOUT.abyssBtn)) { toggleTitleAbyssMode(); return; }
      for (const card of TITLE_LAYOUT.cards) {
        if (inBox(pt, card)) {
          if (card.id !== currentClassId()) {
            selectClass(card.id);
            sfx.uiMove();
            return;
          }
          sfx.uiConfirm();
          continueFromOverlay();
          return;
        }
      }
    }
    sfx.uiConfirm();
    continueFromOverlay();
    return;
  }
  if (game.mode === "play" && typeof clientX === "number" && typeof clientY === "number") {
    const pt = canvasPointFromClient(clientX, clientY);
    if (pt.x >= 420 && pt.x <= 474 && pt.y >= H - 25 && pt.y <= H - 3) {
      if (pt.y < H - 14) openMenu(false);
      else togglePause();
      return;
    }
  }
  if (isOverlay()) continueFromOverlay();
}

export const keys = {};

export const buffer = {}; // action -> timestamp remaining (seconds)
let lastDirTap = { dir: 0, time: -99 };

// Live (non-buffered) input state shared with the hero update
export const held = { dashTap: false, attack: false, attackTime: 0 };

export const touchStick = { active: false, id: null, ix: 0, iz: 0, sprint: false };



const ACTION_MAP = {
  KeyJ: "attack", KeyX: "attack",
  Space: "jump", KeyC: "jump",
  KeyK: "launcher", KeyZ: "launcher",
  KeyU: "weapon", KeyQ: "weapon",
  KeyI: "relic", KeyE: "relic",
  KeyO: "awaken", KeyR: "awaken",
  KeyL: "dodge", KeyV: "dodge",
  KeyF: "interact",
  Digit1: "use_hp", Digit2: "use_mp",
};

// Normal attacks keep crisp 140ms buffer; longer skills & awakening get 260-300ms so early presses aren't eaten
export const BUFFER_WINDOW = {
  attack: 0.14,
  jump: 0.16,
  interact: 0.16,
  use_hp: 0.20,
  use_mp: 0.20,
  dodge: 0.22,
  launcher: 0.26,
  talent: 0.26,
  weapon: 0.28,
  weapon2: 0.28,
  relic: 0.28,
  awaken: 0.30,
};

export function queueAction(act) {
  buffer[act] = BUFFER_WINDOW[act] ?? 0.14;
}

window.addEventListener("keydown", (e) => {
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) {
    e.preventDefault();
  }
  sfx.unlock();
  if (e.code === "KeyM" && !e.repeat) {
    sfx.muted = !sfx.muted;
    updateMuteBtn();
    return;
  }
  if (e.code === "KeyN" && !e.repeat) {
    bgm.toggleMute();
    updateBgmBtn();
    return;
  }
  if (game.mode === "dm") {
    e.preventDefault();
    if (!e.repeat) handleDmKey(e.code);
    return;
  }
  if (game.mode === "menu") {
    e.preventDefault();
    // Auto-repeat may only move the cursor: a held F would close the menu it just opened, a held Enter would keep spending souls
    if (!e.repeat || e.code.startsWith("Arrow")) handleMenuKey(e.code);
    return;
  }
  if (game.mode === "pause") {
    e.preventDefault();
    if (!e.repeat) handlePauseKey(e.code);
    return;
  }
  if ((e.code === "KeyB" || e.code === "Tab") && game.mode === "play") {
    e.preventDefault();
    if (!e.repeat) openMenu(false);
    return;
  }
  if (e.code === "KeyP" || e.code === "Escape") {
    if (!e.repeat && game.mode === "play") {
      togglePause();
    }
    return;
  }
  if (game.mode === "title" && !e.repeat) {
    const idx = CLASS_ORDER.indexOf(currentClassId());
    if (e.code === "Tab") {
      e.preventDefault();
      toggleTitleLootMode();
      return;
    }
    if (e.code === "ArrowLeft" || e.code === "KeyA") {
      selectClass(CLASS_ORDER[(idx - 1 + CLASS_ORDER.length) % CLASS_ORDER.length]);
      sfx.uiMove();
      return;
    }
    if (e.code === "ArrowRight" || e.code === "KeyD") {
      selectClass(CLASS_ORDER[(idx + 1) % CLASS_ORDER.length]);
      sfx.uiMove();
      return;
    }
    if (e.code === "Digit1" || e.code === "Digit2" || e.code === "Digit3" || e.code === "Digit4") {
      const pick = CLASS_ORDER[Number(e.code.slice(-1)) - 1];
      if (pick) { selectClass(pick); sfx.uiMove(); }
      return;
    }
    if (e.code === "Enter" || e.code === "Space" || e.code === "KeyJ") {
      sfx.uiConfirm();
      continueFromOverlay();
      return;
    }
  }
  if (e.code === "Enter" && !e.repeat) {
    if (isOverlay()) { continueFromOverlay(); return; }
  }

  if (!e.repeat) {
    const now = performance.now() / 1000;
    if (e.code === "KeyD" || e.code === "ArrowRight") {
      if (lastDirTap.dir === 1 && now - lastDirTap.time < 0.26) held.dashTap = true;
      lastDirTap = { dir: 1, time: now };
    } else if (e.code === "KeyA" || e.code === "ArrowLeft") {
      if (lastDirTap.dir === -1 && now - lastDirTap.time < 0.26) held.dashTap = true;
      lastDirTap = { dir: -1, time: now };
    }
    const act = ACTION_MAP[e.code];
    if (act) queueAction(act);
  }
  keys[e.code] = true;
});

window.addEventListener("keyup", (e) => {
  keys[e.code] = false;
  if (!keys.KeyA && !keys.KeyD && !keys.ArrowLeft && !keys.ArrowRight) held.dashTap = false;
});

// keyup never arrives once the window loses focus; without this the hero keeps
// running / auto-attacking after alt-tab.
export function releaseInput() {
  for (const k in keys) keys[k] = false;
  for (const k in buffer) buffer[k] = 0;
  held.dashTap = false;
  held.attack = false;
}
window.addEventListener("blur", releaseInput);

canvas.addEventListener("mousedown", (e) => {
  sfx.unlock();
  handleCanvasTap(e?.clientX, e?.clientY);
});

canvas.addEventListener("touchstart", (e) => {
  e.preventDefault();
  sfx.unlock();
  enableTouchUI();
  const t = e.changedTouches?.[0];
  handleCanvasTap(t?.clientX, t?.clientY);
}, { passive: false });

function enableTouchUI() {
  if (!document.body.classList.contains("touch-on")) {
    document.body.classList.add("touch-on");
  }
}

// Auto-enable virtual gamepad on touch-capable mobile devices
if (("ontouchstart" in window) || navigator.maxTouchPoints > 0 || window.matchMedia("(pointer: coarse)").matches) {
  enableTouchUI();
}

window.addEventListener("touchstart", () => { sfx.unlock(); enableTouchUI(); }, { passive: true, once: true });

// Virtual Floating Joystick (multi-touch by identifier)
const joyZone = document.getElementById("joy-zone");

const joyBase = document.getElementById("joy-base");

const joyKnob = document.getElementById("joy-knob");

const JOY_MAX = 44;

function updateJoyFromPoint(clientX, clientY) {
  const rect = joyBase.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const rawDx = clientX - cx;
  const rawDy = clientY - cy;
  const dx = isRotatedLandscape() ? rawDy : rawDx;
  const dy = isRotatedLandscape() ? -rawDx : rawDy;
  const dist = Math.hypot(dx, dy);
  const clamped = Math.min(JOY_MAX, dist);
  const ang = Math.atan2(dy, dx);
  const kx = dist > 0 ? Math.cos(ang) * clamped : 0;
  const ky = dist > 0 ? Math.sin(ang) * clamped : 0;
  joyKnob.style.transform = `translate(${kx.toFixed(1)}px, ${ky.toFixed(1)}px)`;

  if (dist < 7) {
    touchStick.ix = 0; touchStick.iz = 0; touchStick.sprint = false;
  } else {
    // Analog magnitude (0..1) lets mobile players fine-tune Y/Z lane alignment smoothly
    const mag = Math.min(1, (dist - 7) / (JOY_MAX - 7));
    const ax = (dx / dist) * mag;
    const az = (dy / dist) * mag;
    touchStick.ix = Math.abs(ax) < 0.08 ? 0 : ax;
    touchStick.iz = Math.abs(az) < 0.08 ? 0 : az;
    touchStick.sprint = dist >= JOY_MAX * 0.78;
  }
  joyBase.classList.toggle("sprint", touchStick.sprint);
}

export function resetJoy() {
  touchStick.active = false;
  touchStick.id = null;
  touchStick.ix = 0; touchStick.iz = 0; touchStick.sprint = false;
  joyKnob.style.transform = "translate(0px, 0px)";
  joyBase.classList.remove("sprint");
}

joyZone.addEventListener("touchstart", (e) => {
  e.preventDefault();
  sfx.unlock();
  if (touchStick.active) return;
  const t = e.changedTouches[0];
  touchStick.active = true;
  touchStick.id = t.identifier;
  updateJoyFromPoint(t.clientX, t.clientY);
}, { passive: false });

joyZone.addEventListener("touchmove", (e) => {
  e.preventDefault();
  if (!touchStick.active) return;
  for (const t of e.changedTouches) {
    if (t.identifier === touchStick.id) { updateJoyFromPoint(t.clientX, t.clientY); break; }
  }
}, { passive: false });

const endJoy = (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier === touchStick.id) { resetJoy(); break; }
  }
};

joyZone.addEventListener("touchend", endJoy, { passive: false });

joyZone.addEventListener("touchcancel", endJoy, { passive: false });

// Also support mouse drag on joystick when testing touch-ui on desktop
let joyMouseDown = false;

joyZone.addEventListener("mousedown", (e) => {
  sfx.unlock(); joyMouseDown = true; touchStick.active = true;
  updateJoyFromPoint(e.clientX, e.clientY);
});

window.addEventListener("mousemove", (e) => { if (joyMouseDown) updateJoyFromPoint(e.clientX, e.clientY); });

window.addEventListener("mouseup", () => { if (joyMouseDown) { joyMouseDown = false; resetJoy(); } });

// Multi-touch Action & Skill Buttons
document.querySelectorAll("#touch-ui .tbtn").forEach((btn) => {
  const act = btn.dataset.act;
  const press = (e) => {
    e.preventDefault();
    sfx.unlock();
    if (isOverlay()) { continueFromOverlay(); return; }
    btn.classList.add("active");
    queueAction(act);
    if (act === "attack") held.attack = true;
  };
  const release = (e) => {
    e.preventDefault();
    btn.classList.remove("active");
    if (act === "attack") held.attack = false;
  };
  btn.addEventListener("touchstart", press, { passive: false });
  btn.addEventListener("touchend", release, { passive: false });
  btn.addEventListener("touchcancel", release, { passive: false });
  btn.addEventListener("mousedown", press);
  btn.addEventListener("mouseup", release);
  btn.addEventListener("mouseleave", release);
});

// Cache previous DOM state so mobile frames with no change do zero DOM/style writes
const touchCache = { inPlay: null, atk: null, hpTxt: null, hpOff: null, mpTxt: null, mpOff: null, slots: {} };

export function syncTouchUI() {
  const inPlay = game.mode === "play";
  if (touchCache.inPlay !== inPlay) {
    touchCache.inPlay = inPlay;
    document.body.classList.toggle("in-play", inPlay);
  }
  if (!game.hero || !document.body.classList.contains("touch-on")) return;
  const h = game.hero;
  const atkIcon = CLASSES[h.classId]?.atkIcon || "斩";
  if (touchCache.atk !== atkIcon) {
    touchCache.atk = atkIcon;
    const atkBtn = document.getElementById("tb-atk");
    if (atkBtn) atkBtn.textContent = atkIcon;
  }
  const flaskSealed = sealed(game, "flask");
  const hpTxt = `红瓶x${h.hpPots}`, hpOff = h.hpPots <= 0 || flaskSealed;
  if (touchCache.hpTxt !== hpTxt || touchCache.hpOff !== hpOff) {
    const el = document.getElementById("tb-hp");
    if (el) {
      if (touchCache.hpTxt !== hpTxt) el.textContent = hpTxt;
      if (touchCache.hpOff !== hpOff) el.classList.toggle("disabled", hpOff);
    }
    touchCache.hpTxt = hpTxt; touchCache.hpOff = hpOff;
  }
  const mpTxt = `蓝瓶x${h.mpPots}`, mpOff = h.mpPots <= 0 || flaskSealed;
  if (touchCache.mpTxt !== mpTxt || touchCache.mpOff !== mpOff) {
    const el = document.getElementById("tb-mp");
    if (el) {
      if (touchCache.mpTxt !== mpTxt) el.textContent = mpTxt;
      if (touchCache.mpOff !== mpOff) el.classList.toggle("disabled", mpOff);
    }
    touchCache.mpTxt = mpTxt; touchCache.mpOff = mpOff;
  }
  const skillSealed = sealed(game, "skill");
  for (const slot in h.slots) {
    const cast = activeSlot(h, slot), id = h.slots[cast];
    const shadow = cast !== slot ? `0 0 0 ${(2 + 6 * h.links[slot] / LINK_WINDOW).toFixed(1)}px #ffd347` : "";
    const cd = skillSealed ? 999 : h.cds[id];
    const onCd = cd > 0;
    const disabled = !onCd && h.mp < skillCost(h, id);
    const short = SKILLS[id].short;
    const cdTxt = onCd ? (cd >= 100 ? `${cd}` : cd.toFixed(1)) : "";
    const prev = touchCache.slots[slot];
    if (prev && prev.short === short && prev.onCd === onCd && prev.disabled === disabled && prev.cdTxt === cdTxt && prev.shadow === shadow) continue;
    const el = document.getElementById("tb-" + slot);
    if (!el) continue;
    if (!prev || prev.shadow !== shadow) el.style.boxShadow = shadow;
    if (!prev || prev.short !== short) {
      if (el.firstChild) el.firstChild.nodeValue = short;
    }
    if (!prev || prev.onCd !== onCd) el.classList.toggle("on-cd", onCd);
    if (!prev || prev.disabled !== disabled) el.classList.toggle("disabled", disabled);
    if (onCd && (!prev || prev.cdTxt !== cdTxt)) {
      const span = el.querySelector(".cd-txt");
      if (span) span.textContent = cdTxt;
    }
    touchCache.slots[slot] = { short, onCd, disabled, cdTxt, shadow };
  }
}

export function consumeBuffer(act) {
  if (buffer[act] > 0) { buffer[act] = 0; return true; }
  return false;
}

export function tickBuffers(dt) {
  for (const k in buffer) {
    if (buffer[k] > 0) buffer[k] = Math.max(0, buffer[k] - dt);
  }
}

export function updateMuteBtn() {
  const icon = sfx.muted ? "🔇" : "🔊";
  for (const id of ["btn-mute", "fs-mute"]) {
    const el = document.getElementById(id);
    if (el) el.textContent = icon;
  }
}

export function updateBgmBtn() {
  const icon = bgm.muted ? "🔕" : "🎵";
  for (const id of ["btn-bgm", "fs-bgm"]) {
    const el = document.getElementById(id);
    if (el) el.textContent = icon;
  }
}
