import { SLASH_FRAMES, SLASH_SIZE } from "./assets.js";
import { applyZoneHit } from "./combat.js";
import { FLOOR_BOT, FLOOR_TOP } from "./config.js";
import { ROOMS } from "./data/rooms.js";
import { CLASSES } from "./data/classes.js";
import { ACTIONS } from "./data/skills.js";
import { burstParticles, spawnSlash } from "./fx.js";
import { bulletHeight, renderBullet } from "./gunfire.js";
import { EMBER, GOLD, ROSE } from "./pixels.js";
import { heroFrame, onSprite } from "./render.js";
import { ctx } from "./screen.js";
import { game } from "./state.js";
import { renderOrb } from "./strikes.js";

// kind -> flight & look. Wave kinds use baked slash frames, `orb` is a thunder ball; the rest are bullets
// (`look` in gunfire.js) with a `flash` at the barrel ([size, palette, light])
// and a `burst` where they hit ([kind, seconds]).
// `tick` lets a slow one strike the same target again every so many seconds; `splash` is the [rx, rz] of an explosion on impact.
const KINDS = {
  fireWave:     { speed: 330, range: 300, rx: 16, rz: 26, up: 30, frames: "wave", trail: "#ff8c2e" },
  thunderWave:  { speed: 350, range: 290, rx: 16, rz: 26, up: 30, orb: true, trail: "#5cc8ff" },
  bullet:       { speed: 460, range: 320, rx: 14, rz: 28, up: 34, look: "tracer", flash: [11, GOLD, "gold"], burst: ["spark", 0.16], trail: "#ffd347", singleHit: true },
  pierceBullet: { speed: 530, range: 380, rx: 18, rz: 30, up: 31, look: "rail", flash: [17, ROSE, "rose"], burst: ["pierced", 0.26], trail: "#ff5e8a" },
  frostWave:    { speed: 340, range: 320, rx: 18, rz: 28, up: 30, frames: "frostWave", trail: "#9be0ff" },
  clawWave:     { speed: 380, range: 230, rx: 16, rz: 24, up: 30, frames: "clawWave", trail: "#3fe0b4" },
  thunderOrb:   { speed: 130, range: 220, rx: 24, rz: 30, up: 34, orb: true, tick: 0.2, trail: "#5cc8ff" },
  pellet:       { speed: 520, range: 180, rx: 14, rz: 26, up: 33, look: "tracer", flash: [15, GOLD, "gold"], burst: ["spark", 0.16], trail: "#ffd347", singleHit: true },
  shell:        { speed: 430, range: 360, rx: 16, rz: 28, up: 32, look: "flame", flash: [19, EMBER, "ember"], burst: ["blast", 0.42], trail: "#ff8c2e", singleHit: true, splash: [72, 38] },
  stoneBullet:  { speed: 480, range: 380, rx: 20, rz: 30, up: 31, look: "rail", pal: GOLD, light: "gold", flash: [17, GOLD, "gold"], burst: ["spark", 0.2], trail: "#ffcf40" },
  boneBullet:   { speed: 400, range: 260, rx: 14, rz: 28, up: 34, look: "tracer", burst: ["spark", 0.16], trail: "#58d5ff", singleHit: true },
  fireBullet:   { speed: 490, range: 350, rx: 16, rz: 28, up: 32, look: "flame", flash: [15, EMBER, "ember"], burst: ["blast", 0.34], trail: "#ff6b35" },
};

// `opts.slope` drifts across the lanes, in pixels per pixel flown (for the ranger's scatter shot).
// `dirMul` = -1 shoots behind the hero (for Ranger's Wild Shot & 360° Awakening).
export function spawnProjectile(kind, opts, dirMul = 1) {
  const h = game.hero, k = KINDS[kind];
  const dir = h.facing * dirMul;
  game.projectiles.push({ kind, opts, dir, x: h.x + dir * 24, z: h.z, left: k.range, age: 0, hitIds: new Set(), slope: opts.slope || 0, ...(k.flash && fireFrom(h, k, dirMul)) });
}

// The summoned gunner has no barrel data of its own: shots are drawn from in front of it, but start at its body to reach a target up close
export function spawnAllyShot(a, opts) {
  const k = KINDS.boneBullet;
  game.projectiles.push({ kind: "boneBullet", opts, dir: a.facing, x: a.x, z: a.z, left: k.range, age: 0, hitIds: new Set(), slope: 0, fromX: a.x + a.facing * 24, up: k.up, drop: 0 });
}

// Flash and ejected shell at the barrel that fires. Returns the line the bullet is drawn along: { fromX, up, drop }.
function fireFrom(h, k, dirMul) {
  const spin = ACTIONS[h.state]?.spin, turned = spin && Math.floor(h.stateTime / spin) % 2 ? -1 : 1; // a spinning body swaps its guns
  const [front, back] = CLASSES[h.classId].look.muzzles[heroFrame(h)] || [[24, k.up]];
  const [ahead, up] = onSprite(h, dirMul * turned > 0 ? front : back || front), x = ahead * turned;
  const sl = spawnSlash(h, "muzzle", 0.14);
  Object.assign(sl, { at: [x, up], dir: dirMul, size: k.flash[0], pal: k.flash[1], light: k.flash[2] });
  // Fixed speeds instead of Math.random, which also decides crits
  const vary = (game.projectiles.length * 7) % 5;
  game.particles.push({ x: h.x + h.facing * (x - dirMul * 16), z: h.z, h: h.h + up, vx: -h.facing * dirMul * (38 + vary * 9), vz: 6 + vary * 3,
    vh: -120 - vary * 14, size: 2, color: "#ffcf5a", gravity: 460, life: 0.7, maxLife: 0.7 });
  const fromX = h.x + h.facing * x, from = h.h + up;
  if (h.h <= 0) return { fromX, up: from, drop: 0 };
  // From the air it goes for the chest of the nearest enemy in the lane, else slants down to the end of its range
  const away = (e) => (e.x - fromX) * h.facing * dirMul;
  const target = game.enemies.filter((e) => e.hp > 0 && Math.abs(e.z - h.z) <= k.rz && away(e) > 12 && away(e) < k.range).sort((a, b) => away(a) - away(b))[0];
  return { fromX, up: from, drop: target ? Math.min(1.4, (from - target.h - 26) / away(target)) : (from - k.up) / k.range };
}

export function updateProjectiles(dt) {
  const room = ROOMS[game.roomIdx];
  for (let i = game.projectiles.length - 1; i >= 0; i--) {
    const p = game.projectiles[i], k = KINDS[p.kind];
    p.age += dt;
    p.x += p.dir * k.speed * dt;
    p.z += p.slope * k.speed * dt;
    p.left -= k.speed * dt;
    if (k.tick && Math.floor(p.age / k.tick) > Math.floor((p.age - dt) / k.tick)) p.hitIds.clear();
    const prevHits = p.hitIds.size;
    applyZoneHit(p.x, p.z, k.rx, k.rz, p.opts, p.dir, p.hitIds);
    if (k.burst && p.hitIds.size > prevHits) {
      const [kind, life] = k.burst;
      spawnSlash({ x: p.x, z: p.z, h: bulletHeight(p, p.x), facing: p.dir }, kind === "blast" && p.opts.heavy ? "bigBlast" : kind, life);
    }
    const hitStopped = k.singleHit && p.hitIds.size > prevHits;
    if (hitStopped && k.splash) applyZoneHit(p.x, p.z, ...k.splash, p.opts, p.dir, p.hitIds); // whoever took the direct hit is not hit twice
    if (Math.random() < (k.frames || k.orb ? 0.7 : 0.35)) burstParticles(p.x - p.dir * 10, p.z, k.up - 10, 1, k.trail, 40, -50);
    if (hitStopped || p.left <= 0 || p.x < 10 || p.x > room.width - 10 || p.z < FLOOR_TOP || p.z > FLOOR_BOT) {
      burstParticles(p.x, p.z, k.up - 4, k.frames || k.orb ? 8 : 5, k.trail, 90, 60);
      game.projectiles.splice(i, 1);
    }
  }
}

export function renderProjectile(p) {
  const k = KINDS[p.kind];
  if (k.orb) return renderOrb(p, Math.round(p.x - game.camX), Math.round(p.z - k.up));
  if (k.look) return renderBullet(p, k);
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
