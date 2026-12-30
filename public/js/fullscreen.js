// Landscape fullscreen: the native one where the browser has it, otherwise a rotated full-page canvas
import { H, W } from "./config.js";
import { resetJoy } from "./input.js";
import { syncScreen } from "./screen.js";

let fsMode = false;
let usedNativeFs = false;

function syncLandscapeRotation() {
  const vw = window.innerWidth || document.documentElement?.clientWidth || 0;
  const vh = window.innerHeight || document.documentElement?.clientHeight || 0;
  const isTouch = ("ontouchstart" in window) || (navigator.maxTouchPoints > 0) || !!window.matchMedia?.("(pointer: coarse)")?.matches;
  const needRotate = fsMode && vh > vw && vw > 0 && (isTouch || vw <= 900);
  document.body.classList.toggle("rotated-landscape", needRotate);
  const canvasEl = document.getElementById("game");
  if (fsMode && canvasEl && vw > 0 && vh > 0) {
    const availW = needRotate ? vh : vw;
    const availH = needRotate ? vw : vh;
    const scale = Math.min(availW / W, availH / H);
    canvasEl.style.width = `${Math.floor(W * scale)}px`;
    canvasEl.style.height = `${Math.floor(H * scale)}px`;
  } else if (canvasEl) {
    canvasEl.style.width = "";
    canvasEl.style.height = "";
  }
  syncScreen();
  resetJoy();
}

export function enterLandscapeFullscreen() {
  fsMode = true;
  usedNativeFs = false;
  document.body.classList.add("fs-mode");
  // Apply rotation & exact 16:9 canvas sizing synchronously so mobile/headless browsers never stall or stretch
  syncLandscapeRotation();
  const rootEl = document.documentElement;
  const reqFs = rootEl?.requestFullscreen || rootEl?.webkitRequestFullscreen;
  if (reqFs) {
    try {
      Promise.resolve(reqFs.call(rootEl))
        .then(() => {
          usedNativeFs = !!(document.fullscreenElement || document.webkitFullscreenElement);
          try {
            Promise.resolve(window.screen?.orientation?.lock?.("landscape"))
              .catch(() => {})
              .finally(() => { if (fsMode) syncLandscapeRotation(); });
          } catch {}
        })
        .catch(() => { usedNativeFs = false; })
        .finally(() => { if (fsMode) syncLandscapeRotation(); });
    } catch {
      usedNativeFs = false;
    }
  } else {
    try {
      Promise.resolve(window.screen?.orientation?.lock?.("landscape"))
        .catch(() => {})
        .finally(() => { if (fsMode) syncLandscapeRotation(); });
    } catch {}
  }
}

export async function exitLandscapeFullscreen() {
  fsMode = false;
  usedNativeFs = false;
  document.body.classList.remove("fs-mode");
  document.body.classList.remove("rotated-landscape");
  const canvasEl = document.getElementById("game");
  if (canvasEl) { canvasEl.style.width = ""; canvasEl.style.height = ""; }
  syncScreen();
  try { window.screen?.orientation?.unlock?.(); } catch {}
  if (document.fullscreenElement || document.webkitFullscreenElement) {
    try { await (document.exitFullscreen || document.webkitExitFullscreen)?.call(document); } catch {}
  }
  resetJoy();
}

export function toggleLandscapeFullscreen() {
  if (fsMode) exitLandscapeFullscreen();
  else enterLandscapeFullscreen();
}

const onFsChange = () => {
  if (fsMode && usedNativeFs && !document.fullscreenElement && !document.webkitFullscreenElement) {
    exitLandscapeFullscreen();
  } else if (fsMode) {
    syncLandscapeRotation();
  }
};
document.addEventListener("fullscreenchange", onFsChange);
document.addEventListener("webkitfullscreenchange", onFsChange);
window.addEventListener("resize", () => { if (fsMode) syncLandscapeRotation(); });
window.addEventListener("orientationchange", () => { if (fsMode) setTimeout(syncLandscapeRotation, 120); });
