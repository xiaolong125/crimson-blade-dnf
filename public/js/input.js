import { sfx } from "./audio.js";
import { SKILLS } from "./data/skills.js";
import { skillCost } from "./equipment.js";
import { handleMenuKey, openMenu } from "./menu.js";
import { canvas } from "./screen.js";
import { game } from "./state.js";
import { continueFromOverlay } from "./world.js";

const isOverlay = () => ["title", "victory", "gameover"].includes(game.mode);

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
  if (game.mode === "menu") {
    e.preventDefault();
    // Auto-repeat may only move the cursor: a held F would close the menu it just opened, a held Enter would keep spending souls
    if (!e.repeat || e.code.startsWith("Arrow")) handleMenuKey(e.code);
    return;
  }
  if ((e.code === "KeyB" || e.code === "Tab") && game.mode === "play") {
    e.preventDefault();
    if (!e.repeat) openMenu(false);
    return;
  }
  if (e.code === "KeyP" || e.code === "Escape") {
    if (!e.repeat && (game.mode === "play" || game.mode === "pause")) {
      game.mode = game.mode === "play" ? "pause" : "play";
    }
    return;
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
    if (act) buffer[act] = 0.14; // 140ms generous fighting-game input buffer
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

canvas.addEventListener("mousedown", () => {
  sfx.unlock();
  if (isOverlay()) continueFromOverlay();
});

canvas.addEventListener("touchstart", (e) => {
  e.preventDefault();
  sfx.unlock();
  enableTouchUI();
  if (isOverlay()) continueFromOverlay();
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
  const dx = clientX - cx;
  const dy = clientY - cy;
  const dist = Math.hypot(dx, dy);
  const clamped = Math.min(JOY_MAX, dist);
  const ang = Math.atan2(dy, dx);
  const kx = dist > 0 ? Math.cos(ang) * clamped : 0;
  const ky = dist > 0 ? Math.sin(ang) * clamped : 0;
  joyKnob.style.transform = `translate(${kx.toFixed(1)}px, ${ky.toFixed(1)}px)`;

  if (dist < 8) {
    touchStick.ix = 0; touchStick.iz = 0; touchStick.sprint = false;
  } else {
    const nx = dx / dist, ny = dy / dist;
    touchStick.ix = Math.abs(nx) > 0.28 ? (nx > 0 ? 1 : -1) : 0;
    touchStick.iz = Math.abs(ny) > 0.32 ? (ny > 0 ? 1 : -1) : 0;
    touchStick.sprint = dist >= JOY_MAX * 0.78;
  }
  joyBase.classList.toggle("sprint", touchStick.sprint);
}

function resetJoy() {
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
    buffer[act] = 0.14;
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

export function syncTouchUI() {
  if (!game.hero || !document.body.classList.contains("touch-on")) return;
  const h = game.hero;
  document.getElementById("tb-hp").textContent = `红瓶x${h.hpPots}`;
  document.getElementById("tb-mp").textContent = `蓝瓶x${h.mpPots}`;
  document.getElementById("tb-hp").classList.toggle("disabled", h.hpPots <= 0);
  document.getElementById("tb-mp").classList.toggle("disabled", h.mpPots <= 0);
  for (const [slot, id] of Object.entries(h.slots)) {
    const el = document.getElementById("tb-" + slot);
    if (!el) continue;
    const cd = h.cds[id];
    const sk = SKILLS[id];
    el.firstChild.nodeValue = sk.short;
    el.classList.toggle("on-cd", cd > 0);
    el.classList.toggle("disabled", cd <= 0 && h.mp < skillCost(h, id));
    const span = el.querySelector(".cd-txt");
    if (span && cd > 0) span.textContent = cd.toFixed(1);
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
  document.getElementById("btn-mute").textContent = sfx.muted ? "🔇 静音" : "🔊 音效";
}
