import { SPRITES } from "./data/sprites.js";

// IMG[group][name] -> { img, w, h, ax, ay, flash, gold, redTint }
export const IMG = {};

function makePlaceholderCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = Math.max(8, Math.round(w || 32));
  c.height = Math.max(8, Math.round(h || 32));
  const x = c.getContext("2d");
  x.fillStyle = "#2b1c36";
  x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = "#d946ef";
  const sz = Math.max(4, Math.min(12, Math.floor(Math.min(c.width, c.height) / 4)));
  for (let py = 0; py < c.height; py += sz) {
    for (let px = 0; px < c.width; px += sz) {
      if (((px / sz) + (py / sz)) % 2 === 0) x.fillRect(px, py, sz, sz);
    }
  }
  x.strokeStyle = "#ffd347";
  x.strokeRect(0.5, 0.5, c.width - 1, c.height - 1);
  return c;
}

function registerSprite(grp, name, meta, source) {
  const weapon = (grp === "swordsman" || grp === "ranger") ? extractWeaponMask(grp, source, meta) : null;
  (IMG[grp] ??= {})[name] = {
    img: source,
    w: meta.w, h: meta.h,
    ax: meta.ax ?? meta.w / 2,
    ay: meta.ay ?? meta.h - 1,
    turns: meta.turns || 0,
    side: meta.side || 0,
    flash: makeTintedCanvas(source, "#ffffff"),
    gold: makeOutlineCanvas(source, "#ffcf40"),
    redTint: makeTintedCanvas(source, "#ff3b4a"),
    coldTint: makeTintedCanvas(source, "#58d5ff"),
    violetTint: makeTintedCanvas(source, "#d66bff"),
    bladeMask: weapon?.mask || null,
    bladeBox: weapon?.box || null,
    bladePts: weapon?.pts || null,
    bladeCache: weapon ? new Map() : null,
  };
}

// Extracts metallic weapon pixels (greatsword blade for swordsman, twin revolvers for ranger) per frame,
// so the weapon aura hugs the true silhouette in idle, run, jump, dodge, and every attack!
function extractWeaponMask(grp, source, meta) {
  const natW = source.naturalWidth || source.width;
  const natH = source.naturalHeight || source.height;
  if (!natW || !natH || typeof document === "undefined") return null;
  const sw = Math.min(natW, Math.max(16, Math.round(meta.w || natW)));
  const sh = Math.min(natH, Math.max(16, Math.round(meta.h || natH)));
  const tmp = document.createElement("canvas");
  tmp.width = sw; tmp.height = sh;
  const tx = tmp.getContext("2d");
  if (!tx || typeof tx.getImageData !== "function") return null;
  tx.drawImage(source, 0, 0, sw, sh);
  let data;
  try { data = tx.getImageData(0, 0, sw, sh)?.data; } catch { return null; }
  if (!data) return null;

  const isRanger = grp === "ranger";
  const lumMin = isRanger ? 72 : 105;
  const satMax = isRanger ? 28 : 30;
  const blueBias = isRanger ? 4 : 8;
  const minPixels = isRanger ? 8 : 18;
  const maxParts = isRanger ? 2 : 1;

  const isSteel = new Uint8Array(sw * sh);
  for (let i = 0; i < sw * sh; i++) {
    const o = i * 4;
    if (data[o + 3] <= 128) continue;
    const r = data[o], g = data[o + 1], b = data[o + 2];
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const lum = (r + g + b) / 3;
    if (lum > lumMin && (max - min) < satMax && b >= r - blueBias) isSteel[i] = 1;
  }

  // Keep the largest 5x5-connected steel component(s): 1 greatsword blade or up to 2 twin revolvers
  const vis = new Uint8Array(sw * sh);
  const queue = new Int32Array(sw * sh);
  const parts = [];
  for (let start = 0; start < sw * sh; start++) {
    if (!isSteel[start] || vis[start]) continue;
    let head = 0, tail = 0;
    queue[tail++] = start;
    vis[start] = 1;
    while (head < tail) {
      const idx = queue[head++];
      const cx = idx % sw, cy = (idx / sw) | 0;
      for (let dy = -2; dy <= 2; dy++) {
        const ny = cy + dy;
        if (ny < 0 || ny >= sh) continue;
        const row = ny * sw;
        for (let dx = -2; dx <= 2; dx++) {
          const nx = cx + dx;
          if (nx < 0 || nx >= sw) continue;
          const ni = row + nx;
          if (isSteel[ni] && !vis[ni]) {
            vis[ni] = 1;
            queue[tail++] = ni;
          }
        }
      }
    }
    if (tail >= minPixels) parts.push(queue.slice(0, tail));
  }
  if (!parts.length) return null;
  parts.sort((a, b) => b.length - a.length);
  const kept = parts.slice(0, maxParts);

  const mask = document.createElement("canvas");
  mask.width = sw; mask.height = sh;
  const mx = mask.getContext("2d");
  const out = mx.createImageData(sw, sh);
  let minX = sw, maxX = 0, minY = sh, maxY = 0;
  const allIdx = [];
  for (const comp of kept) {
    for (let k = 0; k < comp.length; k++) {
      const idx = comp[k];
      allIdx.push(idx);
      const x = idx % sw, y = (idx / sw) | 0;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      const o = idx * 4;
      out.data[o] = 255; out.data[o + 1] = 255; out.data[o + 2] = 255; out.data[o + 3] = 255;
    }
  }
  mx.putImageData(out, 0, 0);
  const sx = meta.w / sw, sy = meta.h / sh;
  const ax = meta.ax ?? meta.w / 2, ay = meta.ay ?? meta.h - 1;
  // Deterministic evenly spaced sample points right on the real weapon silhouette for rising sparks
  const sampleCount = Math.min(8, allIdx.length);
  const pts = [];
  for (let i = 0; i < sampleCount; i++) {
    const idx = allIdx[Math.floor(((i + 0.5) / sampleCount) * allIdx.length)];
    pts.push([(idx % sw) * sx - ax, ((idx / sw) | 0) * sy - ay]);
  }
  return {
    mask,
    box: { x0: minX * sx - ax, y0: minY * sy - ay, x1: maxX * sx - ax, y1: maxY * sy - ay },
    pts,
  };
}

function makeTintedCanvas(img, color) {
  const c = document.createElement("canvas");
  c.width = img.width; c.height = img.height;
  const x = c.getContext("2d");
  x.imageSmoothingEnabled = false;
  x.drawImage(img, 0, 0);
  x.globalCompositeOperation = "source-in";
  x.fillStyle = color;
  x.fillRect(0, 0, c.width, c.height);
  return c;
}

function makeOutlineCanvas(img, color) {
  const c = document.createElement("canvas");
  c.width = img.width + 2; c.height = img.height + 2;
  const x = c.getContext("2d");
  x.imageSmoothingEnabled = false;
  const solid = makeTintedCanvas(img, color);
  const dirs = [[-1,0],[1,0],[0,-1],[0,1]];
  for (const [dx, dy] of dirs) x.drawImage(solid, dx + 1, dy + 1);
  x.drawImage(img, 1, 1);
  return c;
}

// Slash arcs are baked per-pixel once at startup: canvas arc() strokes are
// anti-aliased and constant-width, which reads as a blurry ring at 480x270.
export const SLASH_SIZE = 128;

export const SLASH_FRAME_COUNT = 6;

const PAL_CRIMSON = [[255, 190, 150], [255, 248, 226], [255, 46, 76], [122, 12, 40]];

const PAL_FLAME = [[255, 214, 120], [255, 252, 228], [255, 140, 46], [150, 38, 20]];

const PAL_ENEMY = [[196, 178, 236], [240, 236, 255], [138, 112, 196], [62, 44, 104]];

const PAL_THUNDER = [[190, 238, 255], [255, 252, 224], [74, 163, 255], [24, 58, 138]];

const PAL_ROSE = [[255, 196, 236], [255, 246, 250], [255, 79, 168], [110, 21, 72]];

const PAL_VIOLET = [[244, 194, 255], [255, 248, 240], [214, 107, 255], [96, 24, 124]];

const PAL_FROST = [[214, 244, 255], [255, 255, 255], [120, 208, 255], [40, 92, 160]];

const PAL_JADE = [[196, 255, 233], [250, 255, 252], [63, 224, 180], [15, 90, 82]];

// r/w: outer radius & max thickness, sq: vertical squash, a0->a1: sweep angles,
// ox/oy: arc centre relative to the owner's feet, ring: the tail never catches up, leaving a full loop
export const SLASH_KINDS = {
  atk1:        { r: 58, w: 26, sq: 0.52, a0: -2.3, a1: 1.3,  ox: 6,  oy: 30, pal: PAL_CRIMSON },
  atk2:        { r: 60, w: 24, sq: 0.80, a0: 1.3,  a1: -2.0, ox: 4,  oy: 34, pal: PAL_CRIMSON },
  cleave:      { r: 54, w: 20, sq: 1.00, a0: -2.5, a1: 0.7,  ox: 8,  oy: 32, pal: PAL_CRIMSON },
  upper:       { r: 54, w: 18, sq: 1.00, a0: 1.0,  a1: -2.2, ox: 4,  oy: 34, pal: PAL_FLAME },
  air:         { r: 56, w: 22, sq: 0.80, a0: -2.2, a1: 1.1,  ox: 8,  oy: 28, pal: PAL_CRIMSON },
  dash:        { r: 62, w: 32, sq: 0.36, a0: -2.6, a1: 1.1,  ox: 4,  oy: 26, pal: PAL_CRIMSON },
  whirl:       { r: 62, w: 34, sq: 0.36, a0: -3.1, a1: 3.1,  ox: 0,  oy: 24, pal: PAL_CRIMSON, ring: true },
  wave:        { r: 40, w: 18, sq: 1.00, a0: -1.4, a1: 1.4,  ox: 0,  oy: 0,  pal: PAL_FLAME },
  thunderWhirl: { r: 62, w: 34, sq: 0.36, a0: -3.1, a1: 3.1, ox: 0,  oy: 24, pal: PAL_THUNDER, ring: true },
  thunderKick: { r: 56, w: 24, sq: 0.72, a0: 1.2,  a1: -2.1, ox: 6,  oy: 32, pal: PAL_THUNDER },
  violetWhirl: { r: 62, w: 34, sq: 0.36, a0: -3.1, a1: 3.1,  ox: 0,  oy: 24, pal: PAL_VIOLET, ring: true },
  gunDance:    { r: 60, w: 30, sq: 0.34, a0: -3.1, a1: 3.1,  ox: 0,  oy: 14, pal: PAL_ROSE, ring: true },
  frostWave:   { r: 44, w: 20, sq: 1.00, a0: -1.4, a1: 1.4,  ox: 0,  oy: 0,  pal: PAL_FROST },
  clawWave:    { r: 38, w: 14, sq: 1.00, a0: -1.4, a1: 1.4,  ox: 0,  oy: 0,  pal: PAL_JADE },
  clawCut:     { r: 58, w: 22, sq: 0.60, a0: -2.2, a1: 1.2,  ox: 6,  oy: 30, pal: PAL_JADE },
  rangerKick:  { r: 52, w: 20, sq: 0.78, a0: 1.1,  a1: -2.0, ox: 6,  oy: 30, pal: PAL_VIOLET },
  enemy:       { r: 34, w: 9,  sq: 0.70, a0: -2.0, a1: 1.0,  ox: 6,  oy: 22, pal: PAL_ENEMY },
};

const slashes = {};

// Baking one kind takes a few milliseconds, so it happens on first use or in loadInBackground, never all at once
export const slashFrames = (kind) => slashes[kind] ??= bakeSlash(SLASH_KINDS[kind]);

function bakeSlash(k) {
  const c0 = SLASH_SIZE / 2, frames = [];
  for (let f = 0; f < SLASH_FRAME_COUNT; f++) {
    const p = (f + 1) / SLASH_FRAME_COUNT;
    const head = Math.min(1, 0.35 + p * 1.1);
    const tail = k.ring ? 0 : Math.pow(Math.max(0, (p - 0.25) / 0.85), 1.2);
    const c = document.createElement("canvas");
    c.width = c.height = SLASH_SIZE;
    const x = c.getContext("2d");
    const im = x.createImageData(SLASH_SIZE, SLASH_SIZE);
    for (let py = 0; py < SLASH_SIZE; py++) {
      for (let px = 0; px < SLASH_SIZE; px++) {
        const dx = px + 0.5 - c0, dy = (py + 0.5 - c0) / k.sq;
        const u = (Math.atan2(dy, dx) - k.a0) / (k.a1 - k.a0);
        const v = (u - tail) / (head - tail); // 0 = fading tail, 1 = blade tip
        if (v <= 0 || v >= 1) continue;
        const width = k.w * Math.pow(v, 0.7) * Math.min(1, (1 - v) / 0.12) * (1 - tail * 0.5);
        const d = (k.r - Math.hypot(dx, dy)) / Math.max(width, 0.001);
        if (d < 0 || d > 1) continue;
        // Dithered dissolve keeps the tail crisp instead of alpha-blurred
        const noise = ((px * 37 + py * 91 + ((px * py) % 17) * 13) % 64) / 64;
        if (noise > v * 2.6 * (1 - tail * 0.6)) continue;
        const col = k.pal[d < 0.16 ? 0 : d < 0.42 ? 1 : d < 0.74 ? 2 : 3];
        const o = (py * SLASH_SIZE + px) * 4;
        im.data[o] = col[0]; im.data[o + 1] = col[1]; im.data[o + 2] = col[2]; im.data[o + 3] = 255;
      }
    }
    x.putImageData(im, 0, 0);
    frames.push(c);
  }
  return frames;
}

// Sprites are named "group/name"; a whole group goes by its name alone
const loading = new Map(), ready = new Set();
const RETRY_MS = 800;
const namesIn = (key) => key.includes("/") ? [key] : Object.keys(SPRITES[key]).map((name) => `${key}/${name}`);

function loadSprite(id) {
  const [grp, name] = id.split("/"), meta = SPRITES[grp][name];
  return new Promise((res) => {
    const im = new Image();
    let retried = false;
    const done = (source) => {
      registerSprite(grp, name, meta, source);
      ready.add(id);
      res();
    };
    im.onload = () => done(im);
    im.onerror = () => {
      // Right after a deployment a new file can be missing for a moment
      if (!retried) { retried = true; setTimeout(() => { im.src = `assets/${id}.png?retry`; }, RETRY_MS); return; }
      console.warn(`Sprite failed to load, using placeholder: assets/${id}.png`);
      done(makePlaceholderCanvas(meta.w, meta.h));
    };
    im.src = `assets/${id}.png`;
  });
}

// Asking again for something that is loaded or on its way costs nothing
export function loadSprites(keys) {
  return Promise.all(keys.flatMap(namesIn).map((id) => {
    if (!loading.has(id)) loading.set(id, loadSprite(id));
    return loading.get(id);
  }));
}

export function spriteProgress(keys) {
  const ids = new Set(keys.flatMap(namesIn));
  let done = 0;
  for (const id of ids) if (ready.has(id)) done++;
  return { done, total: ids.size };
}

// One group after the other, so that what is needed first is not competing with the rest
export async function loadInBackground(keys) {
  for (const key of keys) await loadSprites([key]);
  for (const kind of Object.keys(SLASH_KINDS)) {
    slashFrames(kind);
    await new Promise((res) => setTimeout(res, 20));
  }
}
