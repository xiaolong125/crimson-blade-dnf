import { SLASH_FRAMES, SLASH_SIZE } from "./assets.js";
import { applyZoneHit } from "./combat.js";
import { ROOMS } from "./data/rooms.js";
import { burstParticles } from "./fx.js";
import { ctx } from "./screen.js";
import { game } from "./state.js";
import { renderOrb } from "./strikes.js";

// kind -> flight & look. Wave kinds use baked slash frames, `orb` is a thunder ball; bullet kinds render crisp pixel tracers.
const KINDS = {
  fireWave:     { speed: 330, range: 300, rx: 16, rz: 26, up: 30, frames: "wave", trail: "#ff8c2e" },
  thunderWave:  { speed: 350, range: 290, rx: 16, rz: 26, up: 30, orb: true, trail: "#5cc8ff" },
  bullet:       { speed: 460, range: 320, rx: 14, rz: 28, up: 34, len: 14, thick: 3, col: "#ffd347", core: "#ffffff", trail: "#ffd347", singleHit: true },
  pierceBullet: { speed: 530, range: 380, rx: 18, rz: 30, up: 31, len: 26, thick: 5, col: "#ff477e", core: "#fff7c2", trail: "#ff5e8a" },
  fireBullet:   { speed: 490, range: 350, rx: 16, rz: 28, up: 32, len: 22, thick: 4, col: "#ff8c2e", core: "#fff8c4", trail: "#ff6b35" },
};

// `dirMul` = -1 shoots behind the hero (for Ranger's Wild Shot & 360° Awakening).
export function spawnProjectile(kind, opts, dirMul = 1) {
  const h = game.hero, k = KINDS[kind];
  const dir = h.facing * dirMul;
  game.projectiles.push({ kind, opts, dir, x: h.x + dir * 24, z: h.z, left: k.range, age: 0, hitIds: new Set() });
}

export function updateProjectiles(dt) {
  const room = ROOMS[game.roomIdx];
  for (let i = game.projectiles.length - 1; i >= 0; i--) {
    const p = game.projectiles[i], k = KINDS[p.kind];
    p.age += dt;
    p.x += p.dir * k.speed * dt;
    p.left -= k.speed * dt;
    const prevHits = p.hitIds.size;
    applyZoneHit(p.x, p.z, k.rx, k.rz, p.opts, p.dir, p.hitIds);
    const hitStopped = k.singleHit && p.hitIds.size > prevHits;
    if (Math.random() < (k.frames || k.orb ? 0.7 : 0.35)) burstParticles(p.x - p.dir * 10, p.z, k.up - 10, 1, k.trail, 40, -50);
    if (hitStopped || p.left <= 0 || p.x < 10 || p.x > room.width - 10) {
      burstParticles(p.x, p.z, k.up - 4, k.frames || k.orb ? 8 : 5, k.trail, 90, 60);
      game.projectiles.splice(i, 1);
    }
  }
}

export function renderProjectile(p) {
  const k = KINDS[p.kind];
  if (k.orb) return renderOrb(p, Math.round(p.x - game.camX), Math.round(p.z - k.up));
  if (!k.frames) {
    const sx = Math.round(p.x - game.camX), sy = Math.round(p.z - k.up);
    ctx.save();
    ctx.globalAlpha = Math.min(1, p.left / 40);
    ctx.fillStyle = k.col;
    ctx.fillRect(p.dir > 0 ? sx - k.len : sx, sy - Math.floor(k.thick / 2), k.len, k.thick);
    ctx.fillStyle = k.core;
    const cl = Math.floor(k.len * 0.55), ct = Math.max(1, Math.floor(k.thick * 0.6));
    ctx.fillRect(p.dir > 0 ? sx - cl : sx, sy - Math.floor(ct / 2), cl, ct);
    ctx.restore();
    return;
  }
  const frames = SLASH_FRAMES[k.frames];
  const frame = frames[1 + Math.floor(p.age * 20) % 2]; // two fullest frames alternate as a flicker
  ctx.save();
  ctx.translate(Math.round(p.x - p.dir * 26 - game.camX), Math.round(p.z - k.up));
  if (p.dir < 0) ctx.scale(-1, 1);
  ctx.globalAlpha = Math.min(1, p.left / 60);
  ctx.drawImage(frame, -SLASH_SIZE / 2, -SLASH_SIZE / 2);
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha *= 0.5;
  ctx.drawImage(frame, -SLASH_SIZE / 2, -SLASH_SIZE / 2);
  ctx.restore();
}
