import { sfx } from "./audio.js";
import { CLASSES } from "./data/classes.js";
import { settings } from "./settings.js";
import { game } from "./state.js";

export function addShake(amount) {
  game.shake = Math.max(game.shake, amount * settings.shakeScale);
}

export function addPopup(x, y, text, color = "#ffffff", scale = 1) {
  game.popups.push({
    x: x + (Math.random() - 0.5) * 10,
    y, vy: -38 - Math.random() * 14,
    text, color, scale,
    life: 0.72, maxLife: 0.72,
  });
}

export const MAX_PARTICLES = 500;

export function pushParticle(pt) {
  if (game.particles.length >= MAX_PARTICLES) game.particles.shift();
  game.particles.push(pt);
}

export function burstParticles(x, z, h, count, color, speed = 95, gravity = 320) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = speed * (0.35 + Math.random() * 0.75);
    pushParticle({
      x, z, h: h + Math.random() * 12,
      vx: Math.cos(a) * sp,
      vz: Math.sin(a) * sp * 0.35,
      vh: -40 - Math.random() * speed * 1.1,
      size: Math.random() < 0.45 ? 3 : 2,
      color, gravity,
      life: 0.25 + Math.random() * 0.32,
      maxLife: 0.57,
    });
  }
}

export const MAX_DEBRIS = 42;

export function spawnDebris(group, spriteName, x, z, h, dir, color = "#ffd347") {
  game.debris.push({
    group, spriteName, x, z, h,
    vx: dir * (78 + Math.random() * 44),
    vz: (Math.random() - 0.5) * 28,
    vh: -165 - Math.random() * 45,
    spin: dir * (13 + Math.random() * 6),
    angle: Math.random() * 8,
    bounces: 0,
    color,
    life: 6.0,
    maxLife: 6.0,
  });
}

// Crisp dark-outlined pixel debris recipes matched to barrel / crate / chest palettes
const PROP_SHARDS = {
  barrel: [
    { shape: "stave", w: 8, h: 3, pal: ["#24140d", "#b27742", "#7d4a26"], dust: "#b27742" },
    { shape: "stave", w: 9, h: 3, pal: ["#24140d", "#c2864d", "#7d4a26"], dust: "#b27742" },
    { shape: "stave", w: 7, h: 3, pal: ["#24140d", "#9e6434", "#63381c"], dust: "#9e6434" },
    { shape: "stave", w: 8, h: 3, pal: ["#24140d", "#b27742", "#6e3f20"], dust: "#b27742" },
    { shape: "hoop", w: 9, h: 2, pal: ["#1b1822", "#6e6e7a", "#9c9da8"], dust: "#8c8d98" },
    { shape: "hoop", w: 8, h: 2, pal: ["#1b1822", "#5c5b66", "#8c8d98"], dust: "#8c8d98" },
    { shape: "chip", w: 5, h: 3, pal: ["#24140d", "#c99254", "#8a562e"], dust: "#c99254" },
  ],
  crate: [
    { shape: "plank", w: 10, h: 3, pal: ["#24140d", "#b8824d", "#8b5830"], dust: "#b8824d" },
    { shape: "plank", w: 9, h: 3, pal: ["#24140d", "#c48f58", "#7d4d28"], dust: "#b8824d" },
    { shape: "plank", w: 8, h: 3, pal: ["#24140d", "#a6703d", "#623a1e"], dust: "#a6703d" },
    { shape: "plank", w: 10, h: 3, pal: ["#24140d", "#b8824d", "#744724"], dust: "#b8824d" },
    { shape: "bracket", w: 5, h: 5, pal: ["#1b1822", "#787a86", "#a8aab8"], dust: "#8d909e" },
    { shape: "bracket", w: 5, h: 5, pal: ["#1b1822", "#686a76", "#989aa8"], dust: "#8d909e" },
    { shape: "chip", w: 6, h: 3, pal: ["#24140d", "#c8965c", "#704222"], dust: "#c8965c" },
  ],
  chest: [
    { shape: "lid", w: 14, h: 6, pal: ["#24140d", "#8a542c", "#e6b347", "#fff09a"], dust: "#ffd754" },
    { shape: "clasp", w: 6, h: 4, pal: ["#24140d", "#e6b347", "#fff4b0"], dust: "#ffd754" },
    { shape: "clasp", w: 5, h: 4, pal: ["#24140d", "#d49c36", "#fff09a"], dust: "#ffd754" },
    { shape: "plank", w: 9, h: 3, pal: ["#24140d", "#7a4c28", "#4d2c15"], dust: "#9e683a" },
    { shape: "plank", w: 8, h: 3, pal: ["#24140d", "#8a5630", "#543018"], dust: "#9e683a" },
    { shape: "plank", w: 8, h: 3, pal: ["#24140d", "#6e4222", "#472712"], dust: "#9e683a" },
    { shape: "bracket", w: 5, h: 5, pal: ["#1b1822", "#7d7f8c", "#c6c8d4"], dust: "#b0b2c0" },
  ],
};

export function spawnPropDebris(kind, x, z, dir = 1) {
  const shards = PROP_SHARDS[kind];
  if (!shards) return;
  for (let i = 0; i < shards.length; i++) {
    if (game.debris.length >= MAX_DEBRIS) {
      const oldIdx = game.debris.findIndex((d) => d.procedural);
      if (oldIdx >= 0) game.debris.splice(oldIdx, 1);
    }
    const s = shards[i];
    const spread = ((i / Math.max(1, shards.length - 1)) - 0.5) * 2;
    const kick = s.shape === "lid" ? 0.55 : 1;
    const life = 3.2 + Math.random() * 1.1;
    game.debris.push({
      procedural: true,
      shape: s.shape,
      w: s.w,
      hSize: s.h,
      pal: s.pal,
      x: x + (Math.random() - 0.5) * 10,
      z: z + (Math.random() - 0.5) * 6,
      h: (s.shape === "lid" ? 14 : 6) + Math.random() * 10,
      vx: (dir * (38 + Math.random() * 34) + spread * 62) * kick,
      vz: (Math.random() - 0.5) * 34,
      vh: -(118 + Math.random() * 78) * (s.shape === "lid" ? 1.18 : 1),
      spin: (dir >= 0 ? 1 : -1) * (10 + Math.random() * 11) * (i % 2 === 0 ? 1 : -1),
      angle: Math.random() * 8,
      bounces: 0,
      color: s.dust,
      life,
      maxLife: life,
    });
  }
}

export function spawnSlash(owner, kind, life = 0.18) {
  const sl = { owner, facing: owner.facing, kind, x: owner.x, z: owner.z, h: owner.h, life, maxLife: life };
  game.slashes.push(sl);
  return sl;
}

// Directional streaks + star flash at the contact point
export function spawnImpact(x, z, h, dir, color, big) {
  game.impacts.push({ x, z, h, big, color, rot: Math.random() * 0.8 - 0.4, life: big ? 0.17 : 0.12, maxLife: big ? 0.17 : 0.12 });
  const n = big ? 12 : 6;
  for (let i = 0; i < n; i++) {
    const a = (Math.random() - 0.5) * 1.7;
    const sp = (big ? 300 : 220) * (0.45 + Math.random() * 0.75);
    const life = 0.12 + Math.random() * 0.16;
    pushParticle({
      x, z, h, streak: true,
      vx: Math.cos(a) * sp * dir, vz: 0, vh: Math.sin(a) * sp,
      size: 2, color: i % 3 === 0 ? "#fff6d8" : color, gravity: 260,
      life, maxLife: life,
    });
  }
}

// pal: crack while hot, crack, outer ring and shards, inner ring
export function spawnShock(x, z, radius, pal = ["#ffb35c", "#ff5a34", "#ff3c4d", "#ffd98a"]) {
  const cracks = [];
  for (let i = 0; i < 8; i++) {
    let a = (i / 8) * Math.PI * 2 + Math.random() * 0.5, px = 0, py = 0;
    const pts = [[0, 0]];
    for (let j = 0; j < 3; j++) {
      const len = radius * (0.18 + Math.random() * 0.2);
      a += (Math.random() - 0.5) * 1.8;
      px += Math.cos(a) * len; py += Math.sin(a) * len * 0.36;
      pts.push([Math.round(px), Math.round(py)]);
    }
    cracks.push(pts);
  }
  // Integer origin: keeps the decal locked to the floor pixels while the camera pans
  game.shocks.push({ x: Math.round(x), z: Math.round(z), radius, pal, cracks, age: 0, dur: 1.1 });
  burstParticles(x, z, 4, Math.round(radius / 7), "#8c829e", 130, 420);
}

export function spawnPickup(kind, x, z, value = 0, extra = null) {
  const p = {
    kind, x, z, h: 12,
    vx: (Math.random() - 0.5) * 70,
    vz: (Math.random() - 0.5) * 26,
    vh: -150 - Math.random() * 60,
    value,
    age: 0,
    label: kind === "epic" ? (CLASSES[game.hero?.classId]?.epicName || "[史诗] 赤炎魔剑") : null,
    ...(extra || {}),
  };
  game.pickups.push(p);
  if (kind === "epic" || (kind === "loot" && p.rarity !== "common")) {
    sfx.epicBeam();
    addShake(kind === "epic" ? 6 : 3);
  }
}

export function registerCombo(hits = 1) {
  game.combo += hits;
  if (game.combo > game.maxCombo) game.maxCombo = game.combo;
  game.comboTimer = 2.6;
  game.comboPop = 0.14;
}

// Purely cosmetic layer. Also runs during hit-stop: actors and blades freeze on
// contact while sparks, numbers and shake keep moving, which is what sells the impact.
export function updateFx(dt) {
  if (game.comboPop > 0) game.comboPop = Math.max(0, game.comboPop - dt);
  for (const a of [game.hero, ...game.enemies]) {
    a.lagHp = Math.max(a.hp, (a.lagHp ?? a.maxHp) - a.maxHp * 0.35 * dt);
  }
  for (const list of [game.impacts, game.ghosts]) {
    for (let i = list.length - 1; i >= 0; i--) {
      list[i].life -= dt;
      if (list[i].life <= 0) list.splice(i, 1);
    }
  }
  for (let i = game.particles.length - 1; i >= 0; i--) {
    const pt = game.particles[i];
    pt.life -= dt;
    pt.x += pt.vx * dt; pt.z += pt.vz * dt;
    pt.vh += pt.gravity * dt;
    pt.h -= pt.vh * dt;
    if (pt.h < 0) { pt.h = 0; pt.vh = -pt.vh * 0.35; pt.vx *= 0.7; }
    if (pt.life <= 0) game.particles.splice(i, 1);
  }
  for (let i = game.debris.length - 1; i >= 0; i--) {
    const db = game.debris[i];
    db.life -= dt;
    if (db.h > 0 || db.vh < 0 || Math.abs(db.vx) > 2) {
      db.x += db.vx * dt;
      db.z += db.vz * dt;
      db.vh += 560 * dt;
      db.h -= db.vh * dt;
      db.angle += db.spin * dt;
      if (db.h <= 0) {
        db.h = 0;
        const maxBounces = db.procedural ? 2 : 3;
        if (db.vh > 75 && db.bounces < maxBounces) {
          db.vh = -db.vh * (db.procedural ? 0.38 : 0.44);
          db.vx *= 0.62;
          db.vz *= 0.55;
          db.spin *= 0.68;
          db.bounces += 1;
          burstParticles(db.x, db.z, 3, db.procedural ? 2 : 6, db.color, db.procedural ? 52 : 75, 220);
        } else {
          db.vh = 0;
          db.vx *= Math.pow(0.02, dt);
          db.vz *= Math.pow(0.02, dt);
          db.spin = 0;
        }
      }
    }
    if (db.life <= 0) game.debris.splice(i, 1);
  }
  for (let i = game.popups.length - 1; i >= 0; i--) {
    const pp = game.popups[i];
    pp.life -= dt;
    pp.y += pp.vy * dt;
    pp.vy *= Math.pow(0.12, dt);
    if (pp.life <= 0) game.popups.splice(i, 1);
  }

  // Camera shake decay, plus a short directional kick away from the hit
  game.kickX = Math.abs(game.kickX) > 0.3 ? game.kickX * Math.pow(0.00002, dt) : 0;
  if (game.shake > 0.1 || game.kickX !== 0) {
    game.shakeX = Math.round((Math.random() * 2 - 1) * game.shake + game.kickX);
    game.shakeY = Math.round((Math.random() * 2 - 1) * game.shake);
    game.shake *= Math.pow(0.0008, dt);
  } else {
    game.shake = 0; game.shakeX = 0; game.shakeY = 0;
  }
}
