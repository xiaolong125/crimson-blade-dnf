import { loadInBackground, loadSprites, spriteProgress } from "./assets.js";
import { sfx } from "./audio.js";
import { bgm } from "./bgm.js";
import { STEP } from "./config.js";
import { CLASSES } from "./data/classes.js";
import { isBoss } from "./data/enemies.js";
import { ROOMS } from "./data/rooms.js";
import { connectDm, loadDmFont } from "./dungeon-master.js";
import { enterLandscapeFullscreen, exitLandscapeFullscreen, toggleLandscapeFullscreen } from "./fullscreen.js";
import { buffer, syncTouchUI, updateBgmBtn, updateMuteBtn } from "./input.js";
import { drawLoading, drawLoadingFade, failLoading, finishLoading, setProgress } from "./loading.js";
import { closeMenu, toggleMenu } from "./menu.js";
import { closePause, setPauseCallbacks, togglePause } from "./pause.js";
import { TITLE_SPRITES, loadOrder, spritesInUse } from "./preload.js";
import { render } from "./render.js";
import { currentClassId, loadSave, writeSave } from "./save.js";
import { game } from "./state.js";
import { createHero, loadRoom, nearBonfire, openCharacterSelect, startRun, tick } from "./world.js";

const HOLD_MS = 150; // a shorter wait only freezes the picture; the loading screen would just flicker

let lastTs = 0, acc = 0, heldSince = 0;

// True while something about to be drawn is still downloading: the game stands still until it is there
function holdForSprites(ts) {
  const keys = spritesInUse(), { done, total } = spriteProgress(keys);
  if (done === total) { heldSince = 0; finishLoading(); return false; }
  loadSprites(keys); // ahead of the background queue
  heldSince ||= ts;
  if (ts - heldSince >= HOLD_MS) { setProgress(done, total); drawLoading(ts); }
  return true;
}

function syncBgm() {
  if (game.mode === "title") {
    bgm.setTrack("title", 1);
    bgm.setDuck(1);
  } else if (game.mode === "victory") {
    bgm.setTrack("victory", 1);
    bgm.setDuck(1);
  } else if (game.mode === "gameover") {
    bgm.setTrack(null, 1);
  } else if (game.mode === "play" || game.mode === "menu" || game.mode === "pause" || game.mode === "dm") {
    const r = ROOMS[game.roomIdx] || ROOMS[0];
    if (r.safe) {
      bgm.setTrack("camp", 1);
    } else if (r.boss) {
      const boss = game.enemies.find((e) => isBoss(e) && e.hp > 0);
      const baseTempo = r.area === 2 ? 1.05 : 1;
      bgm.setTrack("boss", boss?.enraged ? baseTempo * 1.1 : baseTempo);
    } else {
      bgm.setTrack("dungeon", r.area === 2 ? 0.94 : 1);
    }
    bgm.setDuck(game.mode === "play" ? 1 : 0.42);
  }
  bgm.update();
}

function loop(ts) {
  if (!lastTs) lastTs = ts;
  let dt = Math.min(0.05, (ts - lastTs) / 1000);
  // Snap near-60Hz frames to exactly one step; timer jitter otherwise yields
  // occasional 0-tick / 2-tick frames that read as stutter.
  if (Math.abs(dt - STEP) < 0.0025) dt = STEP;
  lastTs = ts;
  acc = heldSince ? 0 : acc + dt;
  while (acc >= STEP) {
    tick(STEP);
    acc -= STEP;
  }
  syncBgm();
  if (!holdForSprites(ts)) { render(); drawLoadingFade(ts); }
  syncTouchUI();
  interactBtn.hidden = !(game.mode === "play" && nearBonfire());
  if (pausePanel && game.mode !== "pause") pausePanel.hidden = true;
  requestAnimationFrame(loop);
}

const bindBtn = (id, fn) => {
  const el = document.getElementById(id);
  if (el) el.onclick = (e) => { e?.currentTarget?.blur?.(); fn(e); };
};

const doToggleTouch = () => { sfx.unlock(); document.body.classList.toggle("touch-on"); };
const doToggleBgm = () => { sfx.unlock(); bgm.toggleMute(); updateBgmBtn(); };
const doToggleMute = () => { sfx.unlock(); sfx.muted = !sfx.muted; updateMuteBtn(); };
const doToggleEquip = () => { sfx.unlock(); closePause(true); toggleMenu(); };
const doTogglePause = () => { sfx.unlock(); closeMenu(true); togglePause(); };
const doRestart = () => { sfx.unlock(); if (game.mode === "title" || game.mode === "dm") return; closeMenu(true); closePause(true); startRun(); };
const doSelectHero = () => { sfx.unlock(); if (game.mode === "dm") return; writeSave(); closeMenu(true); closePause(true); openCharacterSelect(); };

setPauseCallbacks({ onToggleFullscreen: toggleLandscapeFullscreen });

bindBtn("btn-pause", doTogglePause);
bindBtn("fs-pause", doTogglePause);
bindBtn("btn-touch", doToggleTouch);
bindBtn("fs-touch", doToggleTouch);
bindBtn("btn-bgm", doToggleBgm);
bindBtn("fs-bgm", doToggleBgm);
bindBtn("btn-mute", doToggleMute);
bindBtn("fs-mute", doToggleMute);
updateBgmBtn();
updateMuteBtn();
bindBtn("btn-equip", doToggleEquip);
bindBtn("fs-equip", doToggleEquip);
bindBtn("btn-restart", doRestart);
bindBtn("fs-restart", doRestart);
bindBtn("btn-select", doSelectHero);
bindBtn("fs-select", doSelectHero);
bindBtn("btn-full", () => { sfx.unlock(); toggleLandscapeFullscreen(); });
bindBtn("mobile-land-btn", () => { sfx.unlock(); enterLandscapeFullscreen(); });
bindBtn("fs-exit", () => { sfx.unlock(); exitLandscapeFullscreen(); });

const interactBtn = document.getElementById("interact");
const pausePanel = document.getElementById("pause-menu");
interactBtn.onclick = () => { buffer.interact = 0.14; interactBtn.blur?.(); };
// Souls picked up since the last bonfire live only in memory until something saves them
document.addEventListener("visibilitychange", () => {
  bgm.setHidden(!!document.hidden);
  if (document.hidden) writeSave();
});
window.addEventListener("pagehide", writeSave);

window.addEventListener("error", () => { game.errorCount += 1; });

const URL_PARAMS = new URLSearchParams(globalThis.location?.search || "");
game.debugHitbox = URL_PARAMS.get("hitbox") === "1";

// Mount debug handle only when explicitly requested via ?debug=1
if (URL_PARAMS.get("debug") === "1") {
  window.__GAME_DEBUG__ = {
    getState: () => ({
      mode: game.mode,
      classId: currentClassId(),
      bgmTrack: bgm.trackId,
      bgmMuted: bgm.muted,
      fsMode: document.body.classList.contains("fs-mode"),
      rotatedLandscape: document.body.classList.contains("rotated-landscape"),
      roomIdx: game.roomIdx,
      waveIdx: game.waveIdx,
      roomCleared: game.roomCleared,
      score: game.score,
      progress: structuredClone(game.progress),
      combo: game.combo,
      maxCombo: game.maxCombo,
      kills: game.kills,
      errorCount: game.errorCount,
      hero: game.hero ? {
        classId: game.hero.classId,
        x: Math.round(game.hero.x), z: Math.round(game.hero.z), h: Math.round(game.hero.h),
        hp: Math.round(game.hero.hp), mp: Math.round(game.hero.mp),
        slots: game.hero.slots, atk: game.hero.atk, maxHp: game.hero.maxHp,
        state: game.hero.state, facing: game.hero.facing,
      } : null,
      enemies: game.enemies.map(e => ({ id: e.id, type: e.type, x: Math.round(e.x), z: Math.round(e.z), hp: e.hp, state: e.state })),
      propsAlive: game.props.filter(p => p.alive).length,
      pickupsCount: game.pickups.length,
    }),
    jumpRoom: (idx) => { if (game.mode === "play" && ROOMS[idx]) loadRoom(idx); },
    toggleHitbox: (flag) => { game.debugHitbox = flag ?? !game.debugHitbox; },
  };
}

async function boot() {
  loadSave();
  const showProgress = () => { const { done, total } = spriteProgress(TITLE_SPRITES); setProgress(done, total); };
  showProgress();
  await Promise.all([connectDm(), ...TITLE_SPRITES.map((key) => loadSprites([key]).then(showProgress))]);
  game.hero = createHero();
  game.mode = "title";
  finishLoading();
  requestAnimationFrame(loop);
  await loadSprites([CLASSES[currentClassId()].sprites]);
  loadDmFont(); // the biggest file, so it lets the hero go first
  await loadInBackground(loadOrder(currentClassId()));
}
boot().catch((err) => {
  game.errorCount += 1;
  console.error("Asset load failed:", err);
  failLoading();
});
