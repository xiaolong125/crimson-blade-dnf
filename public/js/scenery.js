// Everything that moves in the scenery: flames, banners, weather. Looks only, nothing here affects play.
// It is all computed from the clock instead of stored, and must not call Math.random: that would shift the crit rolls.
import { H, W } from "./config.js";
import { noise } from "./pixels.js";
import { ctx } from "./screen.js";

const frac = (v) => v - Math.floor(v);
const hash = (n) => (noise(n) + 1) / 2; // 0..1, same n, same value: gives each flake its own path
const FLOOR_LINE = 170; // where the wall meets the floor in the plates; actors stand a little above it, from FLOOR_TOP

export function oval(x, y, rx, ry = rx) {
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
}

// Coordinates are pixels in the 480x270 plate, which repeats every 480px.
//   flames   [x, y] of the rim the fire sits on
//   banners  [x, y, w, h, phase]: hanging cloth or chain plus 2px of wall on each side, so the swaying copy hides the still one
//   eyes     [x, y] in the dark behind the bars
//   glows    [x, y, w, h] parts of the plate that brighten and dim
//   drips    [x, y] tips that water falls from
export const SCENERY = {
  plate: {
    flames: [[34, 85], [170, 85], [310, 85], [445, 85]],
    // The first and last are two halves of one banner across the tile edge, so they share a phase
    banners: [[0, 49, 18, 68, 0], [131, 47, 24, 71, 1.7], [188, 47, 23, 71, 3.1], [267, 47, 24, 70, 4.4], [325, 46, 24, 71, 5.9], [461, 47, 19, 69, 0]],
    eyes: [[111, 82], [232, 101], [379, 84]],
  },
  crypt: {
    flames: [[35, 84], [170, 84], [309, 84], [445, 84]],
    banners: [[0, 49, 16, 64, 0], [56, 49, 20, 62, 1.1], [132, 49, 21, 65, 2.6], [189, 49, 21, 64, 3.9], [268, 49, 21, 66, 5.2], [326, 49, 20, 66, 0.8], [404, 49, 19, 62, 2.2], [463, 49, 17, 62, 0]],
    glows: [[106, 82, 18, 20], [240, 70, 19, 32], [361, 80, 32, 22]],
    drips: [[114, 151], [68, 148], [205, 148], [244, 151], [335, 150], [372, 150], [411, 149]],
    mist: "#9fd8e8",
  },
  frost_plate: {
    flames: [[61, 101], [180, 101], [299, 101], [418, 101]],
    banners: [[100, 27, 22, 54, 0], [358, 27, 23, 54, 2.4], [145, 0, 10, 48, 1.2], [446, 0, 9, 64, 4.1]],
    glows: [[36, 124, 20, 24], [18, 158, 16, 22], [212, 157, 11, 20], [274, 131, 16, 17], [424, 123, 22, 25], [446, 158, 16, 21]],
    drips: [[40, 159], [83, 160], [202, 164], [278, 159], [320, 163], [438, 160]],
    mist: "#9fd8e8",
  },
};

// Calls draw(x) for every repeat of the tile in which x is on screen
function tiled(x, camX, draw, margin = 40) {
  for (let sx = Math.round(x - camX) % W - W; sx < W + margin; sx += W) if (sx > -margin) draw(sx);
}

function banner(img, [x, y, w, h, phase], camX, t) {
  tiled(x, camX, (sx) => {
    for (let row = 0; row < h; row += 2) {
      const drop = row / h; // pinned at the pole, loose at the tip
      const shift = Math.round((Math.sin(t * 1.9 + phase - row * 0.09) + Math.sin(t * 0.7 + phase * 2) * 0.7) * 1.3 * drop);
      if (shift) ctx.drawImage(img, x, y + row, w, 2, sx + shift, y + row, w, 2);
    }
  });
}

function glow(img, [x, y, w, h], camX, t) {
  ctx.globalAlpha = 0.25 + 0.25 * Math.sin(t * 1.4 + x);
  tiled(x, camX, (sx) => ctx.drawImage(img, x, y, w, h, sx, y, w, h));
}

function eyes([x, y], camX, t) {
  const cycle = t / 7 + hash(x), n = Math.floor(cycle), p = frac(cycle);
  if (p > 0.45 || (p > 0.2 && p < 0.22) || (p > 0.33 && p < 0.35)) return; // away, or blinking
  const dx = Math.round(hash(n + x) * 12 - 6 + Math.sin(t * 0.8) * 2), dy = Math.round(hash(n * 3 + x) * 16 - 8);
  tiled(x + dx, camX, (sx) => {
    ctx.fillStyle = "#8c1f1c"; ctx.fillRect(sx - 4, y + dy, 3, 2); ctx.fillRect(sx + 2, y + dy, 3, 2);
    ctx.fillStyle = "#ffb03c"; ctx.fillRect(sx - 3, y + dy, 1, 1); ctx.fillRect(sx + 3, y + dy, 1, 1);
  });
}

// Light on the wall and on the floor below follows the size of the fire
function firelight(sx, y, breath, color) {
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.05 + 0.05 * breath;
  for (const r of [34, 23, 14]) oval(sx, y - 8, r + breath * 4);
  ctx.globalAlpha = 0.05 + 0.09 * breath;
  oval(sx, FLOOR_LINE + 11, 40 + breath * 6, 8 + breath * 2);
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
}

function sparks(sx, x, y, t, mid, core) {
  for (let i = 0; i < 4; i++) {
    const p = frac(t * (0.45 + 0.12 * i) + hash(x + i));
    ctx.globalAlpha = 1 - p;
    ctx.fillStyle = p < 0.4 ? core : mid;
    ctx.fillRect(Math.round(sx + (hash(x * 3 + i) - 0.5) * 9 + Math.sin(t * 3 + i * 2) * 4 * p), Math.round(y - 14 - p * 40), 1, 1);
  }
  ctx.globalAlpha = 1;
}

function flame([x, y], camX, t, [outer, mid, core]) {
  const seed = x * 0.37, ft = Math.floor(t * 14) / 14; // 14 drawings a second, like hand-made frames
  const lean = Math.sin(ft * 2.3 + seed) * 1.6 + Math.sin(ft * 5.1 + seed * 2);
  const breath = 0.5 + 0.3 * Math.sin(ft * 7.3 + seed) + 0.2 * Math.sin(ft * 11.9 + seed * 3);
  const layers = [[outer, 13, 20 + breath * 8], [mid, 9, 13 + breath * 6], [core, 5, 7 + breath * 3]];
  const torn = frac(ft * 1.3 + seed); // a tongue that tears off the tip and shrinks as it rises
  tiled(x, camX, (sx) => {
    firelight(sx, y, breath, outer);
    for (const [color, width, height] of layers) {
      ctx.fillStyle = color;
      for (let row = 0; row < height; row++) {
        const up = row / height;
        const w = Math.round(width * Math.min(1, 0.72 + up * 1.6) * Math.pow(1 - up, 0.75));
        if (w < 1) break;
        const sway = Math.round(lean * up * up * 2 + Math.sin(ft * 9 + row * 0.55 + seed) * up * 1.8);
        ctx.fillRect(sx - (w >> 1) + sway, y - row, w, 1);
      }
    }
    if (torn < 0.6) {
      const [w, h] = torn < 0.3 ? [3, 4] : [2, 2];
      ctx.fillStyle = outer;
      ctx.fillRect(sx + Math.round(lean * 2) - 1, Math.round(y - 25 - torn * 16), w, h);
    }
    sparks(sx, x, y, t, mid, core);
  }, 80);
}

function drip([x, y], camX, t) {
  const p = frac(t / (2.6 + hash(x) * 2.4) + hash(x * 2)), fall = (p - 0.7) / 0.2;
  if (p <= 0.35) return; // dry between two drops
  tiled(x, camX, (sx) => {
    ctx.fillStyle = "#d4f7ff";
    if (p < 0.7) ctx.fillRect(sx, y, 1, p > 0.55 ? 2 : 1); // gathering at the tip
    else if (fall < 1) ctx.fillRect(sx, Math.round(y + (FLOOR_LINE + 3 - y) * fall * fall), 1, 3);
    else { // splash
      const s = Math.round((p - 0.9) * 40);
      ctx.fillRect(sx - s, FLOOR_LINE + 2, 1, 1);
      ctx.fillRect(sx + s, FLOOR_LINE + 2, 1, 1);
    }
  });
}

function mist(color, camX, t) {
  ctx.fillStyle = color;
  for (let i = 0; i < 7; i++) {
    const w = 60 + hash(i + 5) * 60, y = FLOOR_LINE + 2 + hash(i) * 26;
    const span = W + w * 2, x = frac(hash(i * 7) + (t * (5 + i) - camX) / span) * span - w;
    for (const k of [1, 0.62]) {
      ctx.globalAlpha = 0.05 + 0.02 * Math.sin(t * 0.6 + i);
      oval(Math.round(x), Math.round(y), w * k, 7 * k);
    }
  }
  ctx.globalAlpha = 1;
}

export const WEATHER = {
  snow(camX, t) {
    for (let i = 0; i < 84; i++) {
      const near = i % 3 === 0; // near flakes are bigger, faster and slide more with the camera
      const y = frac(hash(i) + t * (near ? 0.13 : 0.075)) * (H + 8) - 4;
      const x = frac(hash(i * 5) + (Math.sin(t * 0.9 + i) * 8 - t * 7 - camX * (near ? 1.15 : 0.9)) / W) * W;
      ctx.globalAlpha = near ? 0.9 : 0.6;
      ctx.fillStyle = "#dff6ff";
      const size = near ? 2 : 1;
      ctx.fillRect(Math.round(x), Math.round(y), size, size);
    }
    ctx.globalAlpha = 1;
  },
  embers(camX, t) {
    for (let i = 0; i < 38; i++) {
      const p = frac(hash(i) + t * (0.07 + hash(i * 3) * 0.08));
      const x = frac(hash(i * 5) + (Math.sin(t * 1.3 + i * 2) * 10 + t * 5 - camX) / W) * W;
      ctx.globalAlpha = Math.min(1, (1 - p) * 1.4) * (0.6 + 0.4 * Math.sin(t * 9 + i));
      ctx.fillStyle = p < 0.35 ? "#ffd27a" : p < 0.7 ? "#ff7a2c" : "#b8321e";
      const size = i % 4 ? 1 : 2;
      ctx.fillRect(Math.round(x), Math.round(H - p * 230), size, size);
    }
    ctx.globalAlpha = 1;
  },
};

export function renderBonfire(x, z, camX, t) {
  const sx = Math.round(x - camX);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = 0.10 + 0.02 * Math.sin(t * 9);
  ctx.fillStyle = "#ff9a3c";
  oval(sx, z, 62, 22);
  oval(sx, z - 20, 34);
  ctx.restore();
  // Ash bed and logs
  ctx.fillStyle = "#1c1418"; ctx.fillRect(sx - 18, z - 3, 36, 6); ctx.fillRect(sx - 13, z - 5, 26, 10);
  ctx.fillStyle = "#4a2c1e"; ctx.fillRect(sx - 15, z - 5, 30, 4); ctx.fillRect(sx - 9, z - 9, 18, 4);
  ctx.fillStyle = "#7a4a2c"; ctx.fillRect(sx - 15, z - 5, 30, 1); ctx.fillRect(sx - 9, z - 9, 18, 1);
  // Flame tongues, same blocky style as the wall torches
  for (const [dx, h0, col] of [[-7, 13, "#e2481c"], [6, 15, "#e2481c"], [-2, 24, "#ff7a24"], [3, 18, "#ffc84a"], [0, 11, "#fff4b8"]]) {
    const h = Math.round(h0 + Math.sin(t * 13 + dx * 1.7) * 3);
    for (let y = 0; y < h; y += 2) {
      const w = Math.max(1, Math.round(8 * (1 - y / h) * (h0 < 12 ? 0.7 : 1)));
      ctx.fillStyle = col;
      ctx.fillRect(sx + dx + Math.round(Math.sin(t * 9 + y * 0.35) * y * 0.08) - (w >> 1), z - 8 - y, w, 2);
    }
  }
  // The planted sword
  ctx.fillStyle = "#c8cede"; ctx.fillRect(sx - 1, z - 38, 3, 32);
  ctx.fillStyle = "#7d8398"; ctx.fillRect(sx + 1, z - 38, 1, 32);
  ctx.fillStyle = "#6e4a2a"; ctx.fillRect(sx - 6, z - 40, 13, 3); ctx.fillRect(sx - 1, z - 48, 3, 8);
}

// Parts of the wall itself: goes under the room tint
export function renderWallMotion(img, plate, camX, t) {
  const s = SCENERY[plate];
  for (const b of s.banners ?? []) banner(img, b, camX, t);
  for (const e of s.eyes ?? []) eyes(e, camX, t);
}

// Lights and air: goes over the room tint, behind the actors
export function renderAir(img, plate, room, camX, t) {
  const s = SCENERY[plate];
  ctx.save();
  if (s.glows) {
    ctx.globalCompositeOperation = "lighter";
    for (const g of s.glows) glow(img, g, camX, t);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
  }
  for (const f of s.flames ?? []) flame(f, camX, t, room.torchColor);
  for (const d of s.drips ?? []) drip(d, camX, t);
  if (s.mist) mist(s.mist, camX, t);
  if (room.weather) WEATHER[room.weather](camX, t);
  ctx.restore();
}
