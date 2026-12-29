// How the striker's blows look: straight pressure and lightning instead of a sword's arc.
// Drawing only. Everything is whole-pixel rectangles, because canvas strokes blur at 480x270.
import { ctx } from "./screen.js";
import { game } from "./state.js";

const BLUE = ["#183a8a", "#4aa3ff", "#bfefff", "#ffffff"];
const GOLD = ["#8a4a10", "#ffb62e", "#fff0a0", "#ffffff"];
const JADE = ["#0f5a52", "#3fe0b4", "#c4ffe9", "#ffffff"];

// Repeatable noise in -1..1. Effects must not draw from Math.random: that sequence also decides crits.
const noise = (n) => { const s = Math.sin(n * 127.1) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };
const block = (x, y, w, h = w) => ctx.fillRect(Math.round(x - w / 2), Math.round(y - h / 2), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));

// Jagged line, thick to thin from the first point to the last
function bolt(x0, y0, x1, y1, { pal = BLUE, amp = 7, w = 5, seed = 0 } = {}) {
  const len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(2, Math.round(len / 14));
  const nx = -(y1 - y0) / (len || 1), ny = (x1 - x0) / (len || 1), pts = [];
  for (let i = 0; i <= n; i++) {
    const off = i === 0 || i === n ? 0 : noise(seed * 13.7 + i) * amp;
    pts.push([x0 + (x1 - x0) * i / n + nx * off, y0 + (y1 - y0) * i / n + ny * off]);
  }
  for (const [col, m] of [[pal[1], 1], [pal[2], 0.6], [pal[3], 0.25]]) {
    ctx.fillStyle = col;
    for (let i = 0; i < n; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1], steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 2));
      for (let s = 0; s < steps; s++) block(ax + (bx - ax) * s / steps, ay + (by - ay) * s / steps, Math.max(1, w * m * (1 - 0.6 * (i + s / steps) / n)));
    }
  }
}

// Part of an ellipse, crumbling as `gone` goes from 0 to 1
function ring(cx, cy, rx, ry, w, { pal = BLUE, from = 0, to = Math.PI * 2, gone = 0 } = {}) {
  const n = Math.max(8, Math.ceil(Math.max(rx, ry) * Math.abs(to - from) / 2));
  for (const [col, m] of [[pal[1], 1], [pal[2], 0.45]]) {
    ctx.fillStyle = col;
    for (let i = 0; i <= n; i++) {
      if (noise(i * 3.1) * 0.5 + 0.5 < gone) continue;
      const a = from + (to - from) * i / n;
      block(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, Math.max(1, w * m));
    }
  }
}

// A blow travelling forward: speed lines that end in a pressure ring around the fist or foot
function thrust(x, y, len, size, t, pal, seed) {
  const reach = x + len * Math.min(1, t * 2.4), left = 1 - t;
  for (const [col, m] of [[pal[0], 1], [pal[1], 0.7], [pal[2], 0.35]]) {
    ctx.fillStyle = col;
    for (let i = 0; i < 12; i++) {
      const u = i / 12;
      if (u < t * 0.8) continue; // the tail catches up with the fist
      block(x - 14 + (reach - x + 14) * u, y, (len + 14) / 12 + 1, size * 1.35 * m * (0.25 + 0.75 * u) * left);
    }
  }
  const r = size * (0.7 + t * 1.3);
  ring(reach, y, r * 0.36, r, 3 * left + 1, { pal, gone: t * 0.9 });
  for (let i = 0; i < 3; i++) {
    const a = noise(seed + i) * 1.1;
    bolt(reach, y, reach + Math.cos(a) * size * (0.8 + t), y + Math.sin(a) * size * (0.8 + t), { pal, amp: 4, w: 4 * left + 2, seed: seed + i });
  }
}

// kind -> (t, seed, slash). Origin at the owner's feet, +x is where the blow goes. t runs 0 -> 1.
// Offsets are where the fist or foot is in the matching sprite.
const DRAW = {
  jab: (t, seed) => thrust(32, -47, 16, 13, t, BLUE, seed),
  hook: (t, seed) => {
    ring(8, -46, 24, 30, 7 * (1 - t) + 1, { from: 1.1 - t * 0.8, to: -0.9 - t * 0.7, gone: t * 0.8 });
    bolt(22, -59, 34 + t * 8, -76 - t * 8, { amp: 4, w: 3, seed });
  },
  straight: (t, seed) => {
    thrust(36, -45, 34, 26, t, BLUE, seed);
    ring(40 + t * 14, -45, 5 + t * 5, 14 + t * 16, 2, { pal: GOLD, gone: t });
  },
  dropKick: (t, seed) => thrust(32, -23, 26, 20, t, BLUE, seed),

  // Rising dragon: two strands wind up around the body
  dragon: (t, seed) => {
    const top = 104 * Math.min(1, t * 2.2);
    for (const [phase, pal] of [[0, GOLD], [Math.PI, BLUE]]) {
      for (const [col, w] of [[pal[1], 6], [pal[2], 3]]) {
        ctx.fillStyle = col;
        for (let y = Math.max(0, (t - 0.45) * 190); y < top; y += 2) {
          const a = y * 0.085 - t * 9 + phase, r = 9 + y * 0.14;
          block(8 + Math.cos(a) * r, -y, w * (0.55 + 0.45 * Math.sin(a)) * (1 - t * 0.6) + 1);
        }
      }
    }
    bolt(14, -66, 18 + noise(seed) * 12, -118, { pal: GOLD, amp: 6, w: 4, seed });
    ring(8, 0, 14 + t * 26, 5 + t * 8, 2, { pal: GOLD, gone: t });
  },

  // One-inch punch: power runs into the fist, then leaves it as three rings
  gather: (t, seed) => {
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9 + noise(i) * 0.4, d = 44 * (1 - t) + 6;
      bolt(36 + Math.cos(a) * d, -45 + Math.sin(a) * d, 36, -45, { amp: 4, w: 2, seed: seed + i });
    }
    ctx.fillStyle = BLUE[3]; block(36, -45, 5 + t * 6);
  },
  inchBlast: (t, seed) => {
    for (let i = 0; i < 3; i++) {
      const u = Math.min(1, t * 1.5 - i * 0.18);
      if (u > 0) ring(38 + i * 20 + u * 22, -42, 6 + u * 9, 18 + u * (30 - i * 5), 5 * (1 - u) + 1, { pal: i === 1 ? GOLD : BLUE, gone: u * 0.85 });
    }
    for (let i = 0; i < 6; i++) {
      const a = -1 + i * 0.4;
      bolt(38, -42, 38 + Math.cos(a) * (46 + t * 44), -42 + Math.sin(a) * (30 + t * 26), { pal: i % 2 ? GOLD : BLUE, w: 7 * (1 - t) + 2, seed: seed + i });
    }
  },

  // Whirlwind that the spinning kicks carry along
  cyclone: (t) => {
    const fade = Math.max(0, (t - 0.7) / 0.3);
    for (let i = 0; i < 6; i++) {
      const a = t * 34 + i * 1.3, r = 17 + i * 5;
      ring(Math.sin(t * 20 + i) * 3, -4 - i * 13, r, r * 0.3, 4, { pal: i % 3 === 2 ? BLUE : JADE, from: a, to: a + 3.6, gone: fade });
    }
  },
  kickBurst: (t, seed) => {
    thrust(34, -30, 36, 28, t, JADE, seed);
    ring(20, -30, 20 + t * 34, 20 + t * 26, 5 * (1 - t) + 1, { pal: JADE, from: -1.2, to: 1.2, gone: t * 0.8 });
  },
  palm: (t, seed) => {
    ring(38, -36, 5 + t * 8, 12 + t * 14, 4 * (1 - t) + 1, { gone: t * 0.8 });
    bolt(36, -36, 52, -36 + noise(seed) * 20, { amp: 4, w: 3, seed });
  },

  // Awakening: lightning crawls over the body
  aura: (t, seed) => {
    for (let i = 0; i < 5; i++) {
      const x = noise(seed + i * 7) * 22, y = -8 - (i * 15 + seed * 5) % 62;
      bolt(x, y, x + noise(seed + i) * 16, y - 22, { pal: i % 2 ? GOLD : BLUE, amp: 6, w: 3, seed: seed + i });
    }
    ring(0, 0, 20 + (t * 90) % 34, 7 + (t * 90) % 34 * 0.3, 2, { gone: t * 0.6 });
  },
  // Thunder step: the bolt stretches from where it began to where the hero is now
  step: (t, seed, sl) => {
    const dx = (sl.x - sl.owner.x) * sl.facing, dz = sl.z - sl.owner.z;
    for (const [y, w] of [[-38, 9], [-14, 7]]) bolt(-6, y, dx, dz + y, { amp: 9, w: w * (1 - t) + 2, seed: seed + y });
    ring(dx, dz, 8 + t * 16, 3 + t * 6, 2, { gone: t });
  },
};
const PLANTED = new Set(["inchBlast"]); // stays where it went off instead of following the hero

export const isStrike = (kind) => Object.hasOwn(DRAW, kind);
export function renderStrike(sl) {
  const from = PLANTED.has(sl.kind) ? sl : sl.owner, t = 1 - sl.life / sl.maxLife;
  ctx.save();
  ctx.translate(Math.round(from.x - game.camX), Math.round(from.z - from.h));
  if (sl.facing < 0) ctx.scale(-1, 1);
  ctx.globalAlpha = Math.min(1, (1 - t) * 2.5);
  DRAW[sl.kind](t, Math.floor(sl.life * 30), sl);
  ctx.restore();
}

// Sparks snapping at the heels of a sprint
export function renderSprintArcs(h) {
  const seed = Math.floor(game.time * 24);
  ctx.save();
  ctx.translate(Math.round(h.x - game.camX), Math.round(h.z));
  if (h.facing < 0) ctx.scale(-1, 1);
  for (let i = 0; i < 3; i++) bolt(-6, -6 - i * 17, -30 - (noise(seed + i) + 1) * 14, -3 - i * 17 + noise(seed + i * 5) * 6, { amp: 5, w: 3, seed: seed + i });
  ctx.restore();
}

// A thunder ball. The last one of a volley is thrown harder and drawn bigger.
export function renderOrb(p, x, y) {
  const seed = Math.floor(p.age * 24), r = p.opts.heavy ? 15 : 10;
  ctx.save();
  ctx.translate(x, y);
  if (p.dir < 0) ctx.scale(-1, 1);
  ctx.globalAlpha = Math.min(1, p.left / 40);
  for (const dy of [-0.5, 0.5]) bolt(0, dy * r, -r * 3.4, dy * r * 1.6, { amp: 6, w: 4, seed: seed + dy });
  for (const [col, m] of [[BLUE[0], 1.25], [BLUE[1], 1], [BLUE[2], 0.7], [BLUE[3], 0.42]]) {
    ctx.fillStyle = col;
    const rr = r * m;
    for (let dy = -Math.floor(rr); dy <= rr; dy += 2) block(0, dy, 2 * Math.sqrt(Math.max(0, rr * rr - dy * dy)), 2);
  }
  ring(0, 0, r * 1.5, r * (0.5 + 0.4 * Math.abs(noise(seed))), 2, { from: seed, to: seed + 4 });
  ctx.restore();
}

// Lightning from the ceiling, in place of the swordsman's blood pillars
export function renderSkyBolt(p, x, y) {
  ctx.save();
  if (p.delay > 0) {
    ctx.globalAlpha = 0.7;
    ring(x, y, 20, 7, 2, { gone: 0.35 });
  } else {
    const t = p.age / p.dur, left = 1 - t, seed = Math.floor(p.age * 22) + p.x;
    ctx.globalAlpha = Math.min(1, left * 1.8);
    bolt(x + noise(p.x) * 34, 0, x, y, { amp: 15, w: 15 * left + 2, seed });
    bolt(x + noise(p.x + 1) * 60, 0, x, y, { pal: GOLD, amp: 20, w: 5 * left + 1, seed: seed + 9 });
    for (const side of [-1, 1]) bolt(x, y - 6, x + side * (24 + t * 26), y - 16 + noise(seed + side) * 14, { amp: 6, w: 4 * left + 1, seed: seed + side });
    ring(x, y, 16 + t * 34, 6 + t * 12, 5 * left + 1, { gone: t * 0.8 });
    ring(x, y, 9 + t * 20, 4 + t * 7, 3, { pal: GOLD, gone: t });
  }
  ctx.restore();
}
