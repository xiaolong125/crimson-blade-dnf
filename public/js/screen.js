import { H, W } from "./config.js";

export const canvas = document.getElementById("game");

export const ctx = canvas.getContext("2d", { alpha: false });

// The page uses the same family (index.html), so text on the canvas and around it matches
export const FONT_UI = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", -apple-system, BlinkMacSystemFont, sans-serif';
// Every text on the canvas uses one of these sizes; only popups and the combo number grow and shrink
export const TEXT = { tiny: 6.5, small: 7.5, body: 8.5, large: 9.5, title: 16, huge: 28 };
export const uiFont = (size, bold = false) => `${bold ? "700" : "500"} ${size}px ${FONT_UI}`;

// Safe radial gradient helper (works in both browser and minimal Node test harness)
export function radialGrad(x0, y0, r0, x1, y1, r1, stops, fallback) {
  const g = ctx.createRadialGradient?.(x0, y0, r0, x1, y1, r1);
  if (g && typeof g.addColorStop === "function") {
    for (const [p, c] of stops) g.addColorStop(p, c);
    return g;
  }
  return fallback ?? stops[0]?.[1] ?? "#ffffff";
}

const MIN_SCALE = 2;
const MAX_SCALE = 6;
let scaleX = 1, scaleY = 1;
let lastCssW = -1, lastCssH = -1, lastDpr = -1;

export function syncScreen() {
  if (!canvas) return;
  const dpr = Math.min(Math.max(Number(globalThis.devicePixelRatio) || 1, 1), 3);
  const cssW = canvas.clientWidth || 0;
  const cssH = canvas.clientHeight || 0;
  lastCssW = cssW;
  lastCssH = cssH;
  lastDpr = dpr;

  let targetScale;
  if (cssW > 0 && cssH > 0) {
    targetScale = Math.max((cssW * dpr) / W, (cssH * dpr) / H);
  } else {
    const vw = Number(globalThis.innerWidth) || 0;
    targetScale = vw > 0 ? (Math.min(vw, 1280) * dpr) / W : 3;
  }
  const s = Math.max(MIN_SCALE, Math.min(MAX_SCALE, targetScale));
  const pw = Math.round(W * s);
  const ph = Math.round(H * s);
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }
  scaleX = canvas.width / W;
  scaleY = canvas.height / H;
  ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
  ctx.imageSmoothingEnabled = false;
}

export function beginFrame() {
  const cw = canvas?.clientWidth || 0;
  const ch = canvas?.clientHeight || 0;
  const dpr = Math.min(Math.max(Number(globalThis.devicePixelRatio) || 1, 1), 3);
  if (cw !== lastCssW || ch !== lastCssH || dpr !== lastDpr) {
    syncScreen();
  } else {
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    ctx.imageSmoothingEnabled = false;
  }
}

syncScreen();

if (typeof window !== "undefined") {
  window.addEventListener?.("resize", syncScreen);
}
if (typeof ResizeObserver === "function" && canvas) {
  new ResizeObserver(syncScreen).observe(canvas);
}
