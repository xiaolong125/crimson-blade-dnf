import { SLASH_FRAMES, SLASH_SIZE } from "./assets.js";
import { applyZoneHit } from "./combat.js";
import { ROOMS } from "./data/rooms.js";
import { burstParticles } from "./fx.js";
import { ctx } from "./screen.js";
import { game } from "./state.js";

// kind -> flight & look. Sprites are baked slash frames, so no extra art is needed.
const KINDS = {
  fireWave: { speed: 330, range: 300, rx: 16, rz: 26, up: 30, frames: "wave", trail: "#ff8c2e" },
};

// Every projectile pierces; hitIds guarantees one hit per target per projectile.
export function spawnProjectile(kind, opts) {
  const h = game.hero, k = KINDS[kind];
  game.projectiles.push({ kind, opts, dir: h.facing, x: h.x + h.facing * 26, z: h.z, left: k.range, age: 0, hitIds: new Set() });
}

export function updateProjectiles(dt) {
  const room = ROOMS[game.roomIdx];
  for (let i = game.projectiles.length - 1; i >= 0; i--) {
    const p = game.projectiles[i], k = KINDS[p.kind];
    p.age += dt;
    p.x += p.dir * k.speed * dt;
    p.left -= k.speed * dt;
    applyZoneHit(p.x, p.z, k.rx, k.rz, p.opts, p.dir, p.hitIds);
    if (Math.random() < 0.7) burstParticles(p.x - p.dir * 14, p.z, k.up - 14, 1, k.trail, 40, -60);
    if (p.left <= 0 || p.x < 10 || p.x > room.width - 10) {
      burstParticles(p.x, p.z, k.up - 6, 8, k.trail, 90, 60);
      game.projectiles.splice(i, 1);
    }
  }
}

export function renderProjectile(p) {
  const k = KINDS[p.kind], frames = SLASH_FRAMES[k.frames];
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
