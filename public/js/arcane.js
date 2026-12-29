// Visual effects for the Astral Witch (mage): starlight broom trails, ice spikes,
// frost nova rings, chain lightning arcs, arcane orbs, and falling astral meteors.
// Drawing only: whole-pixel blocks so 480x270 canvas rendering stays razor crisp.
import { ctx } from "./screen.js";
import { game } from "./state.js";

const CYAN = ["#1e468a", "#52d1ff", "#c4f4ff", "#ffffff"];
const VIOLET = ["#3b166e", "#a45cff", "#e2b8ff", "#ffffff"];
const FIRE = ["#7a1610", "#ff5424", "#ffc247", "#fff7cc"];
const GOLD = ["#8a5410", "#ffd347", "#fff5b8", "#ffffff"];

const noise = (n) => { const s = Math.sin(n * 127.1) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };
const block = (x, y, w, h = w) => ctx.fillRect(Math.round(x - w / 2), Math.round(y - h / 2), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));

function arcLine(x0, y0, x1, y1, { pal = CYAN, amp = 8, w = 4, seed = 0 } = {}) {
  const len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(2, Math.round(len / 14));
  const nx = -(y1 - y0) / (len || 1), ny = (x1 - x0) / (len || 1), pts = [];
  for (let i = 0; i <= n; i++) {
    const off = i === 0 || i === n ? 0 : noise(seed * 17.3 + i) * amp;
    pts.push([x0 + (x1 - x0) * i / n + nx * off, y0 + (y1 - y0) * i / n + ny * off]);
  }
  for (const [col, m] of [[pal[0], 1.25], [pal[1], 0.9], [pal[2], 0.55], [pal[3], 0.25]]) {
    ctx.fillStyle = col;
    for (let i = 0; i < n; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 2));
      for (let s = 0; s < steps; s++) {
        block(ax + (bx - ax) * s / steps, ay + (by - ay) * s / steps, Math.max(1, w * m));
      }
    }
  }
}

function star(cx, cy, r, pal = CYAN) {
  ctx.fillStyle = pal[1];
  block(cx, cy, r * 2.2, Math.max(2, r * 0.55));
  block(cx, cy, Math.max(2, r * 0.55), r * 2.2);
  ctx.fillStyle = pal[3];
  block(cx, cy, r * 1.1, Math.max(1, r * 0.35));
  block(cx, cy, Math.max(1, r * 0.35), r * 1.1);
}

function ring(cx, cy, rx, ry, w, pal = CYAN, gone = 0) {
  const n = Math.max(12, Math.ceil(Math.max(rx, ry) * 2.2));
  for (const [col, m] of [[pal[1], 1], [pal[2], 0.5]]) {
    ctx.fillStyle = col;
    for (let i = 0; i <= n; i++) {
      if (noise(i * 4.3) * 0.5 + 0.5 < gone) continue;
      const a = (i / n) * Math.PI * 2;
      block(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, Math.max(1, w * m));
    }
  }
}

const DRAW = {
  // Crescent flash at staff tip when launching a magic bolt
  castFlash: (t) => {
    const r = (9 + t * 8) * (1 - t * 0.65);
    star(34, -44, r, CYAN);
    ring(34, -44, 6 + t * 14, 10 + t * 16, 2 * (1 - t) + 1, VIOLET, t * 0.7);
  },

  // Rising jagged ice crystal spikes in front of the mage (K launcher)
  iceSpikes: (t, seed) => {
    const grow = t < 0.28 ? t / 0.28 : 1 - (t - 0.28) / 0.72;
    const spikes = [[32, 34], [54, 48], [76, 40], [96, 28]];
    for (let i = 0; i < spikes.length; i++) {
      const [bx, maxH] = spikes[i];
      const h = Math.max(2, Math.round(maxH * Math.max(0, grow)));
      for (let y = 0; y < h; y += 2) {
        const w = Math.max(2, Math.round(12 * (1 - y / h)));
        ctx.fillStyle = CYAN[0]; block(bx, -y, w + 2, 2);
        ctx.fillStyle = CYAN[1]; block(bx, -y, w, 2);
        if (w > 4) { ctx.fillStyle = CYAN[2]; block(bx - 1, -y, w - 4, 2); }
        if (w > 7) { ctx.fillStyle = CYAN[3]; block(bx - 1, -y, 2, 2); }
      }
      if (t < 0.65) star(bx + noise(seed + i) * 6, -h - 4, 4 * (1 - t), CYAN);
    }
    ring(60, 0, 38 + t * 18, 12 + t * 5, 3 * (1 - t) + 1, CYAN, t * 0.75);
  },

  // Expanding frost nova ring around the mage (Frost Staff U skill)
  frostRing: (t, seed) => {
    const rx = 24 + t * 86, ry = 9 + t * 30;
    ring(0, -6, rx, ry, 5 * (1 - t) + 1, CYAN, t * 0.65);
    ring(0, -6, rx * 0.72, ry * 0.72, 3 * (1 - t) + 1, VIOLET, t * 0.8);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + t * 1.4;
      const sx = Math.cos(a) * rx, sy = -6 + Math.sin(a) * ry;
      star(sx, sy - 6 * (1 - t), 5 * (1 - t * 0.7), i % 2 ? CYAN : GOLD);
      if (i % 2 === 0 && t < 0.6) {
        // Mini crystal shard around perimeter
        ctx.fillStyle = CYAN[2];
        block(sx, sy - 8, 4, Math.round(14 * (1 - t)));
      }
    }
    if (seed % 2 === 0) star(0, -34, 8 * (1 - t), CYAN);
  },

  // Arcane blink starlight streak on dodge
  blinkFlash: (t, seed, sl) => {
    const dx = (sl.x - sl.owner.x) * sl.facing, dz = sl.z - sl.owner.z;
    arcLine(0, -34, dx, dz - 34, { pal: VIOLET, amp: 5, w: 4 * (1 - t) + 1, seed });
    star(dx, dz - 34, 10 * (1 - t), CYAN);
    star(0, -34, 7 * (1 - t), VIOLET);
  },

  // Chain lightning jumping across up to 4 world-space points stored in sl.pts
  chainArc: (t, seed, sl) => {
    const pts = sl.pts || [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      arcLine(a.x - game.camX, a.z - a.h, b.x - game.camX, b.z - b.h, {
        pal: i % 2 === 0 ? CYAN : GOLD,
        amp: 9,
        w: 5 * (1 - t) + 2,
        seed: seed + i * 11,
      });
      star(b.x - game.camX, b.z - b.h, 8 * (1 - t * 0.5), GOLD);
    }
  },

  // Ground starlight magic circle during Meteor awakening
  meteorAura: (t, seed) => {
    const r = 34 + Math.sin(t * Math.PI) * 14;
    ring(0, 0, r, r * 0.34, 3, VIOLET, t * 0.45);
    ring(0, 0, r * 0.65, r * 0.22, 2, GOLD, t * 0.55);
    for (let i = 0; i < 6; i++) {
      const a = t * 5 + (i / 6) * Math.PI * 2;
      star(Math.cos(a) * r, Math.sin(a) * r * 0.34 - 4, 4, i % 2 ? CYAN : GOLD);
    }
    if (seed % 2 === 0) star(0, -68, 9 * (1 - t * 0.4), GOLD);
  },
};

const WORLD_SPACE = new Set(["chainArc"]);
const PLANTED = new Set(["iceSpikes", "frostRing"]);

export const isArcane = (kind) => Object.hasOwn(DRAW, kind);

export function renderArcane(sl) {
  const t = 1 - sl.life / sl.maxLife;
  const seed = Math.floor(sl.life * 28);
  ctx.save();
  ctx.globalAlpha = Math.min(1, (1 - t) * 2.2);
  if (WORLD_SPACE.has(sl.kind)) {
    DRAW[sl.kind](t, seed, sl);
  } else {
    const from = PLANTED.has(sl.kind) ? sl : sl.owner;
    ctx.translate(Math.round(from.x - game.camX), Math.round(from.z - from.h));
    if (sl.facing < 0) ctx.scale(-1, 1);
    DRAW[sl.kind](t, seed, sl);
  }
  ctx.restore();
}

// Sparkling starlight dust behind the broomstick while flying
export function renderBroomTrail(h) {
  const seed = Math.floor(game.time * 22);
  ctx.save();
  ctx.translate(Math.round(h.x - game.camX), Math.round(h.z - h.h));
  if (h.facing < 0) ctx.scale(-1, 1);
  for (let i = 0; i < 4; i++) {
    const tx = -24 - i * 9 + noise(seed + i * 3) * 3;
    const ty = -18 + noise(seed + i * 7) * 8;
    star(tx, ty, Math.max(2, 4.5 - i * 0.8), i % 2 === 0 ? CYAN : VIOLET);
  }
  ctx.restore();
}

// Crisp pixel projectiles for the Mage (arcaneBolt, starOrb, fireball)
export function renderArcaneOrb(p, x, y) {
  const style = p.kind === "fireball" ? FIRE : p.kind === "starOrb" ? GOLD : CYAN;
  const r = p.kind === "fireball" ? 11 : p.kind === "starOrb" ? 9 : 6;
  const seed = Math.floor(p.age * 24);
  ctx.save();
  ctx.translate(x, y);
  if (p.dir < 0) ctx.scale(-1, 1);
  ctx.globalAlpha = Math.min(1, p.left / 35);

  // Comet tail
  for (let i = 1; i <= 5; i++) {
    const w = Math.max(2, r * 1.45 * (1 - i / 6));
    ctx.fillStyle = i < 3 ? style[1] : style[0];
    block(-i * 5, noise(seed + i) * 2, w, w * 0.85);
  }
  // Core orb
  for (const [col, m] of [[style[0], 1.2], [style[1], 0.95], [style[2], 0.65], [style[3], 0.35]]) {
    ctx.fillStyle = col;
    const rr = r * m;
    for (let dy = -Math.floor(rr); dy <= rr; dy += 2) {
      block(0, dy, 2 * Math.sqrt(Math.max(0, rr * rr - dy * dy)), 2);
    }
  }
  star(0, 0, r * 1.15, style);
  ctx.restore();
}

// Blazing Astral Meteor plummeting diagonally from the sky (replaces swordsman blood pillars)
export function renderMeteor(p, x, y) {
  ctx.save();
  if (p.delay > 0) {
    // Ground target sigil while meteor descends
    ctx.globalAlpha = 0.72;
    ring(x, y, 22, 8, 2, VIOLET, 0.25);
    star(x, y, 5, GOLD);
    const lead = Math.min(1, p.delay / 0.32);
    const mx = x - 65 * lead, my = y - 190 * lead;
    if (my > -20) {
      arcLine(mx, my, mx - 24, my - 56, { pal: FIRE, amp: 4, w: 6, seed: Math.round(p.x) });
      for (const [col, r] of [[FIRE[0], 14], [FIRE[1], 11], [FIRE[2], 7], [FIRE[3], 4]]) {
        ctx.fillStyle = col; block(mx, my, r * 2, r * 2);
      }
    }
  } else {
    const t = p.age / p.dur, left = 1 - t, seed = Math.floor(p.age * 24) + Math.round(p.x);
    ctx.globalAlpha = Math.min(1, left * 1.9);
    // Impact meteor streak + astral blast column
    arcLine(x - 42, 0, x, y - 4, { pal: FIRE, amp: 8, w: 12 * left + 2, seed });
    arcLine(x - 24, 0, x, y - 4, { pal: VIOLET, amp: 10, w: 6 * left + 1, seed: seed + 5 });
    ring(x, y, 18 + t * 38, 7 + t * 14, 5 * left + 1, FIRE, t * 0.75);
    ring(x, y, 12 + t * 26, 4 + t * 10, 3 * left + 1, VIOLET, t * 0.65);
    star(x, y - 10, 14 * left + 3, GOLD);
  }
  ctx.restore();
}
