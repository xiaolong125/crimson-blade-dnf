import { loadAllAssets } from "./assets.js";
import { sfx } from "./audio.js";
import { STEP } from "./config.js";
import { ROOMS } from "./data/rooms.js";
import { buffer, syncTouchUI, updateMuteBtn } from "./input.js";
import { closeMenu, toggleMenu } from "./menu.js";
import { render } from "./render.js";
import { loadSave, writeSave } from "./save.js";
import { game } from "./state.js";
import { createHero, loadRoom, nearBonfire, startRun, tick } from "./world.js";

let lastTs = 0, acc = 0;

function loop(ts) {
  if (!lastTs) lastTs = ts;
  let dt = Math.min(0.05, (ts - lastTs) / 1000);
  // Snap near-60Hz frames to exactly one step; timer jitter otherwise yields
  // occasional 0-tick / 2-tick frames that read as stutter.
  if (Math.abs(dt - STEP) < 0.0025) dt = STEP;
  lastTs = ts;
  acc += dt;
  while (acc >= STEP) {
    tick(STEP);
    acc -= STEP;
  }
  render();
  syncTouchUI();
  interactBtn.hidden = !(game.mode === "play" && nearBonfire());
  requestAnimationFrame(loop);
}

document.getElementById("btn-touch").onclick = () => {
  sfx.unlock();
  document.body.classList.toggle("touch-on");
};

document.getElementById("btn-mute").onclick = () => { sfx.unlock(); sfx.muted = !sfx.muted; updateMuteBtn(); };

document.getElementById("btn-equip").onclick = (e) => { sfx.unlock(); e.currentTarget.blur(); toggleMenu(); };
document.getElementById("btn-restart").onclick = () => { sfx.unlock(); if (game.mode === "title") return; closeMenu(); startRun(); };

const interactBtn = document.getElementById("interact");
interactBtn.onclick = () => { buffer.interact = 0.14; interactBtn.blur(); };
// Souls picked up since the last bonfire live only in memory until something saves them
document.addEventListener("visibilitychange", () => { if (document.hidden) writeSave(); });
window.addEventListener("pagehide", writeSave);

document.getElementById("btn-full").onclick = () => {
  const wrap = document.getElementById("stage-wrap");
  if (!document.fullscreenElement) wrap.requestFullscreen?.().catch(() => {});
  else document.exitFullscreen?.().catch(() => {});
};

window.addEventListener("error", () => { game.errorCount += 1; });

// Read-only testability snapshot
window.__GAME_DEBUG__ = {
  getState: () => ({
    mode: game.mode,
    roomIdx: game.roomIdx,
    waveIdx: game.waveIdx,
    roomCleared: game.roomCleared,
    score: game.score,
    progress: structuredClone(game.progress),
    gold: game.gold,
    combo: game.combo,
    maxCombo: game.maxCombo,
    kills: game.kills,
    errorCount: game.errorCount,
    hero: game.hero ? {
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
};

loadAllAssets().then(() => {
  loadSave();
  game.hero = createHero();
  game.mode = "title";
  requestAnimationFrame(loop);
}).catch(err => {
  game.errorCount += 1;
  console.error("Asset load failed:", err);
});
