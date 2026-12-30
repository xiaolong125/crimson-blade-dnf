// The loading screen. It has to be on screen while the rest of the game is still downloading, so it is its own
// script and may only import the few small modules it draws with (tests/loading.test.mjs checks this).
import { H, W } from "./config.js";
import { WEATHER, oval, renderBonfire } from "./scenery.js";
import { TEXT, beginFrame, ctx, uiFont } from "./screen.js";

const TIPS = [
  "看准时机闪避，下一击必定暴击",
  "连续普攻打中敌人会回蓝",
  "红瓶回 45% 生命，在篝火补满",
  "只有在安全房间才能换装",
  "死后魂会掉在原地，捡回前再死就没了",
];
const BAR = { x: 150, y: 214, w: 180, h: 9 };
const FLOOR = 172;
const DARK = "#0b0910";
const STATUS_FONT = uiFont(TEXT.body, true);
const FADE_MS = 380;
const firstTip = Date.now() % TIPS.length;

let done = 0, total = 0, shown = 0; // images loaded, images to load, and the share the bar shows
let state = "loading", endedAt = 0; // loading, failed, finished

// Also brings the screen back when a room has to wait for its sprites
export function setProgress(loaded, all) {
  if (state === "finished") { state = "loading"; shown = 0; }
  done = loaded; total = all;
}
export function finishLoading() {
  if (state === "finished") return;
  state = "finished"; endedAt = performance.now();
}
export function failLoading() { state = "failed"; }

function backdrop() {
  ctx.fillStyle = DARK; ctx.fillRect(0, 0, W, H);
  // Pillars at the same spots as in the dungeon plate, lit from the fire between them
  for (const [x, lit] of [[34, 0], [170, 1], [310, -1], [446, 0]]) {
    ctx.fillStyle = "#15121f";
    ctx.fillRect(x - 12, 0, 24, FLOOR); ctx.fillRect(x - 16, FLOOR - 20, 32, 20); ctx.fillRect(x - 16, 36, 32, 8);
    if (!lit) continue;
    ctx.fillStyle = "#33202a";
    ctx.fillRect(x + lit * 11 - 1, 44, 2, FLOOR - 64); ctx.fillRect(x + lit * 15 - 1, FLOOR - 20, 2, 20);
  }
  ctx.fillStyle = "#120f1a"; ctx.fillRect(0, FLOOR, W, H - FLOOR);
  ctx.fillStyle = "#1c1726"; ctx.fillRect(0, FLOOR, W, 1);
  // Firelight in steps: against this dark the bonfire's own halo would end in a hard edge
  ctx.fillStyle = "rgba(255, 140, 60, 0.022)";
  for (let r = 40; r <= 150; r += 11) oval(W / 2, FLOOR - 2, r, r * 0.62);
}

function label(text, y, font, color) {
  ctx.font = font;
  ctx.fillStyle = "#180a10"; ctx.fillText(text, W / 2 + 0.7, y + 0.7);
  ctx.fillStyle = color; ctx.fillText(text, W / 2, y);
}

// Same frame and red as the HUD's health bar
function progressBar(t) {
  const { x, y, w, h } = BAR, [fill, shine] = state === "failed" ? ["#5a4d75", "#7a6d95"] : ["#e03c48", "#ff8590"];
  ctx.fillStyle = "rgba(12, 10, 18, 0.85)"; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = "#4c3e68"; ctx.lineWidth = 0.6; ctx.strokeRect(x - 0.3, y - 0.3, w + 0.6, h + 0.6);
  let from = 0, len = w * shown;
  if (!total) { // still fetching code: nothing to count yet, so a spark runs along instead of a made-up number
    const head = ((t * 0.7) % 1) * (w + 50);
    from = Math.max(0, head - 50); len = Math.min(w, head) - from;
  }
  from = Math.round(from); len = Math.round(len);
  ctx.fillStyle = fill; ctx.fillRect(x + from, y, len, h);
  ctx.fillStyle = shine; ctx.fillRect(x + from, y + 1, len, 2);
}

function statusText() {
  if (!total) return "正在点燃篝火…";
  return done < total ? `正在布置地下城… ${Math.floor((done / total) * 100)}%` : "地下城主正在醒来…";
}

export function drawLoading(ts) {
  shown += ((total ? done / total : 0) - shown) * 0.25;
  beginFrame();
  const t = ts / 1000;
  ctx.save();
  backdrop();
  WEATHER.embers(0, t);
  renderBonfire(W / 2, 184, 0, t);
  progressBar(t);
  ctx.textAlign = "center";
  label("暗影地下城", 78, uiFont(TEXT.title, true), "#ffd347");
  if (state === "failed") label("加载失败，请检查网络后刷新页面", BAR.y + 22, STATUS_FONT, "#ff8590");
  else {
    label(statusText(), BAR.y + 22, STATUS_FONT, "#f0eaf8");
    label(`✦ ${TIPS[(firstTip + Math.floor(t / 3.5)) % TIPS.length]}`, BAR.y + 40, uiFont(TEXT.small), "#b8aecf");
  }
  ctx.restore();
}

// Drawn over the first frames of the game so the title does not pop in
export function drawLoadingFade(ts) {
  const left = 1 - (ts - endedAt) / FADE_MS;
  if (left <= 0) return;
  beginFrame();
  ctx.save();
  ctx.globalAlpha = Math.min(1, left); ctx.fillStyle = DARK; ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

function loop(ts) {
  if (state === "finished") return; // the game's own loop draws from here on
  drawLoading(ts);
  requestAnimationFrame(loop);
}
loop(performance.now());
// Fires when any file of the game's code cannot be fetched; without it the fire would burn forever
document.getElementById("main-script").addEventListener("error", failLoading);
