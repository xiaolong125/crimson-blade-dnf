import { isArcane, isUnderfoot, renderArcane, renderBlinkMote, renderBroomTrail, renderFrozen, renderMeteor, renderStaffGlow, renderWard } from "./arcane.js";
import { IMG, SLASH_FRAME_COUNT, SLASH_KINDS, SLASH_SIZE, slashFrames } from "./assets.js";
import { isBlade, renderBlade, renderBladeIdle, renderBladeTrail } from "./blade.js";
import { FLOOR_BOT, FLOOR_TOP, H, W } from "./config.js";
import { CLASSES } from "./data/classes.js";
import { isBoss } from "./data/enemies.js";
import { WEAPONS } from "./data/items.js";
import { ROOMS } from "./data/rooms.js";
import { ACTIONS, ATTACKS } from "./data/skills.js";
import { FOE_LOOKS, SPRITES } from "./data/sprites.js";
import { renderHUD, renderOverlay } from "./hud.js";
import { renderCoatTails, renderGunTwirl, renderHaste } from "./gunfire.js";
import { TEXT, beginFrame, ctx, radialGrad, uiFont } from "./screen.js";
import { renderProjectile } from "./projectiles.js";
import { SCENERY, renderAir, renderBonfire, renderForegroundParallax, renderVignette, renderWallMotion } from "./scenery.js";
import { game } from "./state.js";
import { isBehind, isStrike, renderSkyBolt, renderSprintArcs, renderStrike } from "./strikes.js";

const hurtGrad = ctx.createRadialGradient(W / 2, H / 2, 110, W / 2, H / 2, 285);
hurtGrad.addColorStop(0, "rgba(200, 10, 30, 0)");
hurtGrad.addColorStop(1, "rgba(200, 10, 30, 0.45)");

function makeFloorLightGrad(r, g, b) {
  const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  gr.addColorStop(0, `rgba(${r}, ${g}, ${b}, 1)`);
  gr.addColorStop(0.45, `rgba(${r}, ${g}, ${b}, 0.42)`);
  gr.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
  return gr;
}
const FLOOR_GRADS = {
  warm: makeFloorLightGrad(255, 152, 58),
  cold: makeFloorLightGrad(96, 218, 255),
  crimson: makeFloorLightGrad(255, 62, 92),
  violet: makeFloorLightGrad(210, 108, 255),
};

function drawSprite(sp, wx, wz, wh, facing, opts = {}) {
  if (!sp) return;
  const sx = Math.round(wx - game.camX + (opts.jitterX || 0));
  const sy = Math.round(wz - wh);
  const src = opts.flash ? sp.flash : opts.ghost ? sp[opts.ghost] : opts.gold ? sp.gold : sp.img;
  const pad = opts.gold ? 1 : 0;

  ctx.save();
  if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
  ctx.translate(sx, sy);
  if (facing < 0) ctx.scale(-1, 1);
  if (opts.rot) { ctx.translate(0, -sp.h / 2); ctx.rotate(opts.rot); ctx.translate(0, sp.h / 2); }
  if (opts.squash) ctx.scale(1 + opts.squash, 1 - opts.squash);
  ctx.drawImage(src, Math.round(-sp.ax - pad), Math.round(-sp.ay - pad));
  if (opts.tint > 0 && !opts.flash) {
    ctx.globalAlpha *= opts.tint;
    ctx.drawImage(sp.redTint, Math.round(-sp.ax), Math.round(-sp.ay));
  }
  if (opts.cold > 0 && !opts.flash) {
    ctx.globalAlpha *= opts.cold;
    ctx.drawImage(sp[opts.coldTint || "coldTint"], Math.round(-sp.ax), Math.round(-sp.ay));
  }
  if (opts.rim > 0 && !opts.flash && !opts.gold) {
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = (opts.alpha ?? 1) * opts.rim;
    const rx = (opts.rimDir || 1) * (facing < 0 ? -1 : 1);
    if (opts.rimTone === "cold") {
      ctx.drawImage(sp.coldTint, Math.round(-sp.ax + rx), Math.round(-sp.ay));
    } else if (opts.rimTone === "violet") {
      ctx.drawImage(sp.violetTint, Math.round(-sp.ax + rx), Math.round(-sp.ay));
    } else {
      ctx.drawImage(sp.gold, Math.round(-sp.ax - 1 + rx), Math.round(-sp.ay - 1));
    }
    ctx.globalCompositeOperation = "source-over";
  }
  ctx.restore();
}

const RUN_FRAMES = 8;
// How each class carries itself. `walk` and `sprint`: run sprites per second, 8 make a cycle.
// pose() adjusts { rot, lift, squash, glow, shift, turned, hidden } on top of the sprite.
const GAITS = {
  blade: {
    walk: 20, sprint: 28, trail: renderBladeTrail, idle: renderBladeIdle,
    pose(h, pose, { dodge }) {
      if (h.state === "dodge" && h.dodge.rolling) {
        pose.rot = Math.min(1, h.stateTime / dodge.dur) * Math.PI * 2;
        pose.lift = -Math.sin(pose.rot / 2) * 14;
      } else if (h.state === "run" && h.sprinting) {
        pose.rot = 0.11;
      }
    },
  },
  boxer: {
    walk: 18, sprint: 28, flips: true, dodge: "run0", trail: renderSprintArcs,
    pose(h, pose, { dodge }) {
      if (h.state === "dodge") {
        // Thunder step: slides low and long, and turns to lightning exactly while it cannot be hit
        pose.rot = h.dodge.rolling ? 0.2 : -0.2;
        pose.squash = 0.16 * (1 - h.stateTime / dodge.dur);
      } else if (h.state === "idle" && h.landT <= 0) pose.lift = Math.abs(Math.sin(game.time * 7)) * 2.4; // light on the toes
      else if (h.state === "run" && h.sprinting) pose.rot = 0.17;
      // A sprinting jump goes into a front flip, finished well before landing
      else if (h.state === "jump" && sprintJump(h)) pose.rot = Math.max(0, Math.min(1, (h.stateTime - 0.1) / 0.38)) * Math.PI * 2;
    },
  },
  gunslinger: {
    walk: 14, sprint: 28, flips: true, trail: renderCoatTails, idle: renderGunTwirl,
    pose(h, pose, { dodge, airRun }) {
      const flash = game.slashes.findLast((s) => s.kind === "muzzle" && s.owner === h);
      if (flash) pose.shift = -flash.dir * 4 * flash.life / flash.maxLife; // recoil
      if (h.state === "dodge") {
        const t = Math.min(1, h.stateTime / dodge.dur);
        if (h.dodge.rolling) { pose.turned = Math.floor(t * 4) % 2 === 1; pose.rot = 0.15; pose.squash = 0.1 * (1 - t); } // whirls past
        else { pose.rot = -t * Math.PI * 2; pose.lift = Math.sin(t * Math.PI) * 20; } // backflip
      } else if (h.state === "run" && h.sprinting) pose.rot = 0.12;
      else if (h.state === "run") pose.rot = Math.sin(h.animTimer * 7 * Math.PI / 2) * 0.04 - 0.03; // unhurried, leaning back
      // A sprinting jump turns twice around itself, coat flying
      else if (h.state === "jump" && h.airSpeed >= airRun && !h.airSwings) pose.turned = h.stateTime > 0.1 && h.stateTime < 0.42 && Math.floor((h.stateTime - 0.1) / 0.08) % 2 === 0;
      else if (h.state === "air_atk") pose.rot = 0.18; // aims down at the floor
      // Braced to shoot: lowers the guns from above a goblin's head to its face, so that level shots visibly connect
      else if (["atk1", "atk2"].includes(heroFrame(h))) { pose.rot = 0.09; pose.squash = 0.08; }
      else if (heroFrame(h) === "dash") pose.squash = 0.14;
    },
  },
  witch: {
    walk: 9, sprint: 13, dodge: "dash", flies: true, trail: renderBroomTrail, idle: renderStaffGlow,
    pose(h, pose, { dodge }) {
      if (h.state === "dodge") {
        const t = h.stateTime / dodge.dur;
        pose.hidden = t > 0.12 && t < 0.78; // blinks: gone between the two flashes
        pose.squash = pose.hidden ? 0 : -0.25 * (t < 0.5 ? t / 0.12 : (1 - t) / 0.22); // drawn out thin at both ends
        pose.lift = 4;
      } else if (h.state === "run") {
        pose.lift = 4 + Math.sin(h.animTimer * 6) * 2.5; // hovers
        pose.rot = (h.sprinting ? 0.12 : 0.02) + Math.sign(h.vz) * 0.07; // noses into the turn
      } else if (gliding(h)) pose.rot = Math.max(-0.3, Math.min(0.3, h.vh / 700)); // climbs, tips over, dives
    },
  },
};
const sprintJump = (h) => h.airSpeed >= CLASSES[h.classId].airRun && !h.airSwings; // >=: haste adds to the speed
// A sprinting jump stays on the broom until the first shot
const gliding = (h) => h.state === "jump" && sprintJump(h);
const gaitOf = (h) => GAITS[CLASSES[h.classId].look?.gait];

const airSwing = (h) => h.state === "air_atk" ? CLASSES[h.classId].air.swings[h.airSwings - 1] : null;

// Looks only, hitboxes never read it
export function heroPose(h) {
  const cls = CLASSES[h.classId], gait = gaitOf(h), pose = { rot: 0, lift: 0, squash: 0, glow: 0, shift: 0, turned: false };
  if (gait) {
    gait.pose(h, pose, cls);
    if (h.state === "dodge" && h.stateTime >= cls.dodge.iFrom && h.stateTime <= cls.dodge.iTo) pose.glow = 0.6;
  } else if (h.state === "dodge" && h.dodge.rolling) {
    // Forward roll: one full turn over the dodge. Backsteps stay upright.
    pose.rot = Math.min(1, h.stateTime / cls.dodge.dur) * Math.PI * 2;
    pose.lift = -Math.sin(pose.rot / 2) * 14; // the tucked body turns lower than standing height
  }
  const lean = airSwing(h)?.lean;
  if (lean) {
    const left = 1 - Math.min(1, h.stateTime / cls.air.dur);
    pose.rot = lean[1] + (lean[0] - lean[1]) * left * left; // fast into the blow, then settles
  }
  return pose;
}

// Where a point of the current sprite ([ahead, up] from the feet) ends up on screen, same steps as drawSprite
export function onSprite(h, [ahead, up]) {
  const { rot, squash, lift } = heroPose(h), mid = getHeroSprite().h / 2;
  const x = ahead * (1 + squash), y = mid - up * (1 - squash);
  return [x * Math.cos(rot) - y * Math.sin(rot), mid - x * Math.sin(rot) - y * Math.cos(rot) + lift];
}

const runFrame = (h, gait) => "run" + Math.floor(h.animTimer * (h.sprinting || gait.flies && h.state !== "run" ? gait.sprint : gait.walk)) % RUN_FRAMES;

// Whether a direction is still held shows one tick after touchdown: until then a moving hero must not crouch, or running on would flicker
function landFrame(h, gait) {
  if (!h.vx && !h.vz) return "jump5";
  return gait.flies && sprintJump(h) ? runFrame(h, gait) : "jump4";
}

// Follows the vertical speed, so jumps cut short by an air attack or a hit still match the movement
function jumpFrame(h, gait) {
  // Somersaults and spins turn the compact old pose: the others are not centred on their middle
  if (gait.flips && sprintJump(h) && h.stateTime < 0.48) return "jump";
  if (h.h <= 0) return landFrame(h, gait); // touchdown clears the speed one tick before the state changes
  if (h.stateTime < 0.04 && !h.airSwings) return "jump0";
  return h.vh < -130 ? "jump1" : h.vh < -20 ? "jump2" : h.vh < 90 ? "jump3" : "jump4";
}

// 6-frame breathing cadence with gentle holds at full inhale (0) and deepest exhale (3)
const BREATH_CYCLE = [0, 0, 1, 2, 3, 3, 4, 5];
export const idleBreathIndex = (t, rate = 3.8) => BREATH_CYCLE[Math.floor(t * rate) % BREATH_CYCLE.length];

// Name of the sprite the hero shows right now
export function heroFrame(h) {
  const gait = gaitOf(h);
  if (h.state === "hurt") return "hurt";
  if (h.state === "dodge" && gait?.dodge && (h.dodge.rolling || gait.flies)) return gait.dodge;
  if (gait?.flies && gliding(h)) return runFrame(h, gait);
  if (h.state === "jump") return jumpFrame(h, gait);
  if (h.state === "dodge") return "jump";
  const s = airSwing(h) || ACTIONS[h.state]?.sprite;
  if (s) {
    if (typeof s === "string") return s;
    if (s.phases) return (s.phases.find(([until]) => h.stateTime < until) || s.phases[s.phases.length - 1])[1];
    if (s.cycle) return s.cycle[Math.floor(h.stateTime / s.every) % s.cycle.length];
    if (s.rise) return h.vh < 0 ? s.rise : s.fall;
    return h.stateTime < s.until ? s.first : s.then;
  }
  if (h.state === "run") return runFrame(h, gait);
  if (h.landT > 0) return landFrame(h, gait);
  return "idle" + idleBreathIndex(game.time);
}

// Sprite group of an enemy. Taking turns instead of rolling keeps neighbours different and leaves the fight's random numbers alone
const looks = new WeakMap(), nextLook = {};
export function foeLook(e) {
  const all = FOE_LOOKS[e.type];
  if (!all || e.foe) return e.type; // a named foe comes back, so it has to stay recognisable
  if (!looks.has(e)) {
    const n = nextLook[e.type] ?? 0;
    looks.set(e, all[n]);
    nextLook[e.type] = (n + 1) % all.length;
  }
  return looks.get(e);
}

// Name of the sprite a common enemy shows right now
export function foeFrame(e) {
  const grp = SPRITES[foeLook(e)], quick = e.type === "goblin";
  if (e.state === "hurt" || e.state === "dead") return "hurt";
  if (["windup", "cast", "axe_windup", "shot_windup", "lance_windup"].includes(e.state)) return grp.windup ? "windup" : "atk";
  if (e.state === "attack" || e.state === "lance_dash") return "atk";
  if (e.state !== "chase") return "idle";
  if (grp.walk0) return "walk" + Math.floor(game.time * (quick ? 10 : 7)) % 4;
  return Math.floor(game.time * (quick ? 8 : 6.5)) % 2 ? "walk" : "idle";
}
export const getHeroSprite = () => IMG[CLASSES[game.hero.classId].sprites][heroFrame(game.hero)];

function drawPortalArch(px, col, core, open, label, alignRight) {
  const topY = FLOOR_TOP - 32;
  const hgt = FLOOR_BOT - FLOOR_TOP + 26;
  const pulse = open ? 0.5 + 0.5 * Math.sin(game.time * 5.8 + px * 0.05) : 0;
  ctx.save();
  // Stone pillar frame around the rift
  ctx.fillStyle = "#191525";
  ctx.fillRect(px - 13, topY - 4, 26, 6);
  ctx.fillRect(px - 13, topY, 4, hgt);
  ctx.fillRect(px + 9, topY, 4, hgt);
  ctx.fillStyle = "#3c3452";
  ctx.fillRect(px - 12, topY - 3, 24, 2);
  ctx.fillRect(px - 12, topY + 2, 2, hgt - 4);
  ctx.fillRect(px + 10, topY + 2, 2, hgt - 4);
  // Glowing runic energy curtain
  ctx.globalAlpha = open ? 0.34 + pulse * 0.24 : 0.16;
  ctx.fillStyle = col;
  ctx.fillRect(px - 9, topY + 2, 18, hgt - 3);
  if (open) {
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.28 + pulse * 0.22;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.ellipse(px, topY + hgt * 0.55, 16, hgt * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
    // Deterministic rising energy wisps inside the portal
    for (let i = 0; i < 6; i++) {
      const f = (game.time * (0.55 + i * 0.09) + i * 0.19) % 1;
      const wy = Math.round(topY + hgt - 4 - f * (hgt - 8));
      const wx = Math.round(px + Math.sin(game.time * 4 + i * 2.1) * 5);
      ctx.globalAlpha = (1 - f) * 0.85;
      ctx.fillStyle = i % 2 === 0 ? core : col;
      ctx.fillRect(wx - 1, wy, 2, 3);
    }
  }
  ctx.globalAlpha = open ? 0.82 : 0.35;
  ctx.fillStyle = core;
  ctx.fillRect(px - 3, topY + 6, 6, hgt - 10);
  // Floating destination sign
  if (label) {
    ctx.globalAlpha = 0.94;
    const lw = Math.max(54, label.length * 7.2 + 12);
    const lx = alignRight ? px - lw - 12 : px + 12;
    const ly = topY + 2;
    ctx.fillStyle = "rgba(10, 8, 20, 0.86)";
    ctx.fillRect(lx, ly, lw, 13);
    ctx.lineWidth = 0.7;
    ctx.strokeStyle = col;
    ctx.strokeRect(lx + 0.3, ly + 0.3, lw - 0.6, 12.4);
    ctx.fillStyle = col;
    ctx.font = uiFont(TEXT.tiny, true);
    ctx.textAlign = "center";
    ctx.fillText(label, lx + lw / 2, ly + 9.2);
    ctx.textAlign = "left";
  }
  ctx.restore();
}

function renderBackground(room) {
  // Seamless horizontal tiling of the room's 480x270 ASF Hi-bit dungeon plate
  // round(), like the sprites: floor() made props jitter 1px against the floor while panning
  const ox = Math.round(-game.camX) % W, name = room.plate ?? "plate";
  const plate = IMG.scene[name].img;
  ctx.drawImage(plate, ox, 0);
  if (ox < 0) ctx.drawImage(plate, ox + W, 0);
  renderWallMotion(plate, name, game.camX, game.time);

  // Room atmospheric tint
  if (room.tint) {
    ctx.fillStyle = room.tint;
    ctx.fillRect(0, 0, W, H);
  }
  renderAir(plate, name, room, game.camX, game.time);

  // Right-side glowing room portal when room is cleared (within same area)!
  const nextSameArea = game.roomIdx < ROOMS.length - 1 && (ROOMS[game.roomIdx + 1]?.area || 1) === (room.area || 1);
  if (game.roomCleared && nextSameArea) {
    const px = Math.round(room.width - 18 - game.camX);
    if (px < W + 34) {
      const nextRoom = ROOMS[game.roomIdx + 1];
      const col = nextRoom?.boss ? "#ff4757" : (room.area === 2 ? "#6ee7ff" : "#58d5ff");
      const core = nextRoom?.boss ? "#ffd0a0" : "#e6fbff";
      drawPortalArch(px, col, core, true, `${nextRoom?.name || "下一房间"} →`, true);
    }
  }
  // Left-side Frost Crypt / Camp Rift portal
  if (room.leftPortal && game.roomCleared) {
    const lx = Math.round(16 - game.camX);
    if (lx > -34) {
      const open = game.progress.visited.includes(room.leftPortal);
      const col = !open ? "#8a86a0" : room.area === 2 ? "#ff9b42" : "#6ee7ff";
      const core = !open ? "#3c3a4c" : room.area === 2 ? "#fff0c2" : "#e6fbff";
      drawPortalArch(lx, col, core, open, open ? (room.leftLabel || "← 传送门") : "通关一区开启", false);
    }
  }
}

function renderShadow(wx, wz, rx, ry, hAir = 0) {
  const sx = Math.round(wx - game.camX);
  const sy = Math.round(wz);
  const shrink = Math.max(0.45, 1 - hAir / 160);
  ctx.save();
  ctx.fillStyle = "rgba(8, 6, 14, 0.52)";
  ctx.beginPath();
  ctx.ellipse(sx, sy, Math.round(rx * shrink), Math.round(ry * shrink), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function renderSlash(sl) {
  if (isArcane(sl.kind)) return renderArcane(sl);
  if (isBlade(sl.kind)) return renderBlade(sl);
  if (isStrike(sl.kind)) return renderStrike(sl);
  const k = SLASH_KINDS[sl.kind], o = sl.owner;
  const t = 1 - sl.life / sl.maxLife;
  const frame = slashFrames(sl.kind)[Math.min(SLASH_FRAME_COUNT - 1, Math.floor(t * SLASH_FRAME_COUNT))];
  ctx.save();
  ctx.translate(Math.round(o.x + sl.facing * k.ox - game.camX), Math.round(o.z - o.h - k.oy));
  if (sl.facing < 0) ctx.scale(-1, 1);
  ctx.drawImage(frame, -SLASH_SIZE / 2, -SLASH_SIZE / 2);
  // Additive second pass = cheap bloom
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = 0.45 * (1 - t);
  ctx.drawImage(frame, -SLASH_SIZE / 2, -SLASH_SIZE / 2);
  ctx.restore();
}

function renderShockGround(s) {
  ctx.save();
  ctx.translate(Math.round(s.x - game.camX), s.z);
  const fade = 1 - s.age / s.dur;
  const path = () => {
    ctx.beginPath();
    for (const pts of s.cracks) {
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    }
    ctx.stroke();
  };
  ctx.globalAlpha = Math.min(1, fade * 1.6);
  ctx.strokeStyle = "#12080e"; ctx.lineWidth = 3; path();
  ctx.globalAlpha = Math.max(0, 1 - s.age / 0.6);
  ctx.strokeStyle = s.age < 0.12 ? s.pal[0] : s.pal[1]; ctx.lineWidth = 1.5; path();
  const t = s.age / 0.32;
  if (t < 1) {
    const rad = s.radius * (0.3 + 0.8 * (1 - (1 - t) * (1 - t)));
    ctx.globalAlpha = 1 - t;
    ctx.strokeStyle = s.pal[2]; ctx.lineWidth = 1 + 5 * (1 - t);
    ctx.beginPath(); ctx.ellipse(0, 0, rad, rad * 0.36, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = s.pal[3]; ctx.lineWidth = 1 + 2 * (1 - t);
    ctx.beginPath(); ctx.ellipse(0, 0, rad * 0.82, rad * 0.29, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}

// Tapered shards thrown up by the shockwave
function renderShockSpikes(s) {
  const t = s.age / 0.26;
  if (t >= 1) return;
  const x0 = Math.round(s.x - game.camX);
  const grow = t < 0.25 ? t / 0.25 : 1 - (t - 0.25) / 0.75;
  for (let k = -3; k <= 3; k++) {
    const sh = Math.round(grow * s.radius * (0.62 - Math.abs(k) * 0.12));
    const bx = x0 + Math.round(k * s.radius * 0.17);
    const lean = k * 0.22;
    for (let y = 0; y < sh; y += 2) {
      const w = Math.max(1, Math.round(7 * (1 - y / sh)));
      const x = bx + Math.round(y * lean) - (w >> 1);
      ctx.fillStyle = s.pal[2]; ctx.fillRect(x, s.z - y - 2, w, 2);
      if (w > 3) { ctx.fillStyle = s.pal[3]; ctx.fillRect(x + 2, s.z - y - 2, w - 4, 2); }
    }
  }
}

function renderImpact(im) {
  const t = 1 - im.life / im.maxLife;
  const len = (im.big ? 30 : 18) * (0.55 + 0.45 * Math.sin(Math.min(1, t * 1.6) * Math.PI / 2));
  const thick = (im.big ? 7 : 4.5) * (1 - t);
  ctx.save();
  ctx.translate(Math.round(im.x - game.camX), Math.round(im.z - im.h));
  ctx.rotate(im.rot);
  ctx.globalCompositeOperation = "lighter";
  for (const [col, m] of [[im.color, 1], ["#ffffff", 0.6]]) {
    const l = len * m, w = thick * m;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(l, 0); ctx.lineTo(w, w); ctx.lineTo(0, l * 0.6); ctx.lineTo(-w, w);
    ctx.lineTo(-l, 0); ctx.lineTo(-w, -w); ctx.lineTo(0, -l * 0.6); ctx.lineTo(w, -w);
    ctx.fill();
  }
  ctx.restore();
}

function renderBossTelegraphs() {
  for (const e of game.enemies) {
    if (!e.telegraph) continue;
    const tg = e.telegraph;
    const blink = 0.25 + 0.10 * Math.sin(game.time * 28);
    const fill = Math.min(1, e.stateTime / tg.dur); // fills up exactly when the hit lands
    ctx.save();
    if (tg.kind === "smash") {
      const sx = Math.round(tg.x - game.camX);
      ctx.fillStyle = `rgba(255, 45, 65, ${blink})`;
      ctx.beginPath(); ctx.ellipse(sx, tg.z, tg.rx, tg.rz, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(sx, tg.z, tg.rx * fill, tg.rz * fill, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(255, 210, 75, 0.85)"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(sx, tg.z, tg.rx, tg.rz, 0, 0, Math.PI * 2); ctx.stroke();
    } else if (tg.kind === "frost_rain" && tg.spots) {
      for (const sp of tg.spots) {
        const sx = Math.round(sp.x - game.camX);
        ctx.fillStyle = `rgba(72, 198, 255, ${blink})`;
        ctx.beginPath(); ctx.ellipse(sx, sp.z, sp.rx, sp.rz, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(sx, sp.z, sp.rx * fill, sp.rz * fill, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "rgba(216, 250, 255, 0.9)"; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.ellipse(sx, sp.z, sp.rx, sp.rz, 0, 0, Math.PI * 2); ctx.stroke();
      }
    } else if (tg.kind === "lane") {
      const xStart = Math.round(tg.x0 - game.camX);
      const len = 210 * tg.dir;
      const rx = Math.min(xStart, xStart + len);
      ctx.fillStyle = `rgba(255, 45, 65, ${blink})`;
      ctx.fillRect(rx, tg.z - 18, Math.abs(len), 36);
      ctx.fillRect(tg.dir > 0 ? xStart : xStart + len * fill, tg.z - 18, Math.abs(len) * fill, 36);
      ctx.strokeStyle = "rgba(255, 210, 75, 0.85)"; ctx.lineWidth = 1.5;
      ctx.strokeRect(rx, tg.z - 18, Math.abs(len), 36);
    }
    ctx.restore();
  }
}

function renderTrainingDummy(p) {
  const sx = Math.round(p.x - game.camX), sy = Math.round(p.z);
  const wobble = p.shakeT > 0 ? Math.sin(p.shakeT * 52) * 0.26 * (p.wobbleDir || 1) * (p.shakeT / 0.22) : 0;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(wobble);
  // Wooden base & post
  ctx.fillStyle = p.flash > 0 ? "#ffffff" : "#4b2e1e";
  ctx.fillRect(-10, -4, 20, 4);
  ctx.fillRect(-3, -44, 6, 42);
  // Crossbeam arms
  ctx.fillStyle = p.flash > 0 ? "#ffffff" : "#6b432b";
  ctx.fillRect(-17, -34, 34, 5);
  // Straw torso & head
  ctx.fillStyle = p.flash > 0 ? "#ffffff" : "#c99b52";
  ctx.fillRect(-9, -38, 18, 22);
  ctx.fillRect(-6, -50, 12, 11);
  ctx.fillStyle = p.flash > 0 ? "#ffffff" : "#9c6d2c";
  ctx.fillRect(-9, -29, 18, 2);
  ctx.fillRect(-9, -22, 18, 2);
  // Red/white bullseye on chest
  if (p.flash <= 0) {
    ctx.fillStyle = "#e03c48";
    ctx.fillRect(-5, -34, 10, 10);
    ctx.fillStyle = "#fff4d6";
    ctx.fillRect(-3, -32, 6, 6);
    ctx.fillStyle = "#e03c48";
    ctx.fillRect(-1, -30, 2, 2);
  }
  ctx.restore();
  // Label
  ctx.fillStyle = "rgba(12, 8, 20, 0.76)";
  ctx.fillRect(sx - 22, sy - 64, 44, 10);
  ctx.fillStyle = "#ffd347";
  ctx.font = uiFont(TEXT.tiny, true);
  ctx.textAlign = "center";
  ctx.fillText("训练木桩", sx, sy - 56.5);
  ctx.textAlign = "left";
}

function renderHitboxes() {
  if (!game.debugHitbox) return;
  ctx.save();
  ctx.lineWidth = 1;
  // Hero hurtbox (green)
  if (game.hero) {
    const h = game.hero, hx = Math.round(h.x - game.camX);
    ctx.strokeStyle = "#4ade80";
    ctx.strokeRect(hx - 14.5, Math.round(h.z - h.h - 56.5), 29, 56);
    ctx.beginPath(); ctx.ellipse(hx, Math.round(h.z), 14, 7, 0, 0, Math.PI * 2); ctx.stroke();
  }
  // Enemy hurtboxes (cyan)
  ctx.strokeStyle = "#38bdf8";
  for (const e of game.enemies) {
    if (e.hp <= 0) continue;
    const ex = Math.round(e.x - game.camX);
    const rw = isBoss(e) ? 34 : 16;
    const rh = isBoss(e) ? 86 : 52;
    ctx.strokeRect(ex - rw + 0.5, Math.round(e.z - e.h - rh) + 0.5, rw * 2 - 1, rh - 1);
    ctx.beginPath(); ctx.ellipse(ex, Math.round(e.z), rw, 10, 0, 0, Math.PI * 2); ctx.stroke();
  }
  // Projectiles (yellow)
  ctx.strokeStyle = "#facc15";
  for (const p of [...game.projectiles, ...game.enemyProjectiles]) {
    const px = Math.round(p.x - game.camX), py = Math.round(p.z - (p.h || 24));
    ctx.beginPath(); ctx.arc(px, py, p.rx || 12, 0, Math.PI * 2); ctx.stroke();
  }
  // Active attack hitboxes (red / orange)
  for (const hb of game.hitboxFlashes) {
    ctx.globalAlpha = Math.min(0.65, hb.life * 5);
    ctx.fillStyle = hb.color;
    ctx.strokeStyle = "#ffffff";
    if (hb.kind === "rect") {
      const rx = Math.round(hb.xMin - game.camX), rw = Math.max(2, Math.round(hb.xMax - hb.xMin));
      ctx.fillRect(rx, Math.round(hb.z - hb.zTol), rw, Math.round(hb.zTol * 2));
      ctx.strokeRect(rx + 0.5, Math.round(hb.z - hb.zTol) + 0.5, rw - 1, Math.round(hb.zTol * 2) - 1);
    } else if (hb.kind === "ellipse") {
      ctx.beginPath();
      ctx.ellipse(Math.round(hb.x - game.camX), Math.round(hb.z), hb.rx, hb.rz, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    }
  }
  ctx.restore();
}

function renderSoulPile(sx, sy) {
  const t = game.time;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = 0.22 + 0.06 * Math.sin(t * 5);
  ctx.fillStyle = "#48c8ff";
  ctx.beginPath(); ctx.ellipse(sx, sy, 20, 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(sx, sy - 12, 14, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  for (const [h0, w0, col] of [[24, 10, "#2f8cd8"], [17, 7, "#7ee0ff"], [9, 4, "#f0fdff"]]) {
    for (let y = 0; y < h0; y += 2) {
      const w = Math.max(1, Math.round(w0 * (1 - y / h0)));
      ctx.fillStyle = col;
      ctx.fillRect(sx + Math.round(Math.sin(t * 6 + y * 0.3) * y * 0.12) - (w >> 1), sy - 4 - y, w, 2);
    }
  }
}

function renderPillars() {
  const pal = CLASSES[game.hero?.classId]?.pillarPal || ["#7a0c34", "#ff2e5c", "#ff9ab4", "#fff5e6"];
  for (const p of game.pillars) {
    const sx = Math.round(p.x - game.camX);
    const sy = Math.round(p.z);
    if (CLASSES[game.hero?.classId]?.look?.skyBolts) { renderSkyBolt(p, sx, sy); continue; }
    if (CLASSES[game.hero?.classId]?.look?.meteors) { renderMeteor(p, sx, sy); continue; }
    ctx.save();
    if (p.delay > 0) {
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = pal[1];
      ctx.beginPath(); ctx.ellipse(sx, sy, 20, 7, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      continue;
    }
    const t = p.age / p.dur;
    const height = 168 * Math.min(1, 0.35 + p.age / 0.08);
    const base = 40 * (t < 0.35 ? 1 : 1 - (t - 0.35) / 0.65);
    const seed = Math.floor(game.time * 30);
    ctx.globalAlpha = Math.min(1, (1 - t) * 1.8);
    for (const [col, m] of [[pal[0], 1], [pal[1], 0.72], [pal[2], 0.42], [pal[3], 0.2]]) {
      ctx.fillStyle = col;
      for (let y = 0; y < height; y += 4) {
        const taper = 1 - Math.pow(y / height, 2.4);
        const n = ((y * 31 + seed * 57 + Math.round(p.x) * 7) % 11) / 11;
        const w = Math.round(base * m * taper * (0.78 + n * 0.4));
        if (w > 0) ctx.fillRect(sx - (w >> 1), sy - y - 4, w, 4);
      }
    }
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = (1 - t) * 0.3;
    ctx.fillStyle = pal[1];
    ctx.beginPath(); ctx.ellipse(sx, sy, 34 + t * 22, 12 + t * 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1 - t;
    ctx.strokeStyle = pal[2]; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(sx, sy, 22 + t * 26, 8 + t * 9, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
}

function drawProp(p) {
  if (p.kind === "dummy") {
    renderShadow(p.x, p.z, 12, 5, 0);
    renderTrainingDummy(p);
    return;
  }
  renderShadow(p.x, p.z, 13, 5, 0);
  const jx = p.shakeT > 0 ? Math.sin(game.time * 70) * 2 : 0;
  drawSprite(IMG.props[p.kind], p.x, p.z, 0, 1, { flash: p.flash > 0, jitterX: jx });
}

function drawLoot(pk, sx, sy) {
  // DNF-style rarity vertical loot beam (silver / sky-blue / gold)
  const col = pk.rarity === "epic" ? "#ffd347" : pk.rarity === "rare" ? "#4cc3ff" : "#dcd6eb";
  const core = pk.rarity === "epic" ? "#fff4ad" : pk.rarity === "rare" ? "#d6f5ff" : "#ffffff";
  const pulse = 0.65 + 0.35 * Math.sin(game.time * 7 + pk.x);
  const beamW = pk.rarity === "epic" ? 28 : pk.rarity === "rare" ? 20 : 14;
  ctx.save();
  ctx.globalAlpha = 0.24 * pulse;
  ctx.fillStyle = col;
  ctx.fillRect(sx - beamW / 2, 0, beamW, pk.z + 2);
  ctx.globalAlpha = 0.52 * pulse;
  ctx.fillStyle = core;
  ctx.fillRect(sx - Math.max(2, beamW / 5), 0, Math.max(4, beamW / 2.5), pk.z + 1);
  ctx.globalAlpha = 0.85;
  ctx.strokeStyle = col; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.ellipse(sx, pk.z, 13 + Math.sin(game.time * 6) * 2, 4.5, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
  // Glowing orb / chest icon
  ctx.fillStyle = col; ctx.fillRect(sx - 4, sy - 9, 8, 8);
  ctx.fillStyle = core; ctx.fillRect(sx - 2, sy - 7, 4, 4);
  if (pk.label) {
    const lw = Math.max(66, pk.label.length * 7 + 10);
    ctx.fillStyle = "rgba(12, 8, 20, 0.88)";
    ctx.fillRect(sx - lw / 2, sy - 27, lw, 12);
    ctx.lineWidth = 0.6;
    ctx.strokeStyle = col; ctx.strokeRect(sx - lw / 2 + 0.3, sy - 26.7, lw - 0.6, 11.4);
    ctx.fillStyle = col; ctx.font = uiFont(TEXT.tiny, true);
    ctx.textAlign = "center";
    ctx.fillText(pk.label, sx, sy - 18.8);
    ctx.textAlign = "left";
  }
}

function drawEpic(pk, sx, sy, bob) {
  // Golden loot beam
  const pulse = 0.65 + 0.35 * Math.sin(game.time * 8);
  ctx.save();
  ctx.globalAlpha = 0.28 * pulse;
  ctx.fillStyle = "#ffbe2e";
  ctx.fillRect(sx - 18, 0, 36, pk.z + 4);
  ctx.globalAlpha = 0.55 * pulse;
  ctx.fillStyle = "#fff199";
  ctx.fillRect(sx - 7, 0, 14, pk.z + 2);
  ctx.globalAlpha = 0.85;
  ctx.strokeStyle = "#ffd347"; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.ellipse(sx, pk.z, 18 + Math.sin(game.time * 6) * 3, 6, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
  drawSprite(IMG.props.epic, pk.x, pk.z, bob + 4, 1);
  // Floating Epic Nameplate
  ctx.fillStyle = "rgba(12, 8, 20, 0.88)";
  ctx.fillRect(sx - 38, sy - 46, 76, 13);
  ctx.lineWidth = 0.7;
  ctx.strokeStyle = "#ffd347"; ctx.strokeRect(sx - 37.6, sy - 45.6, 75.2, 12.2);
  ctx.fillStyle = "#ffd347"; ctx.font = uiFont(TEXT.small, true);
  ctx.textAlign = "center";
  ctx.fillText(pk.label, sx, sy - 37);
  ctx.textAlign = "left";
}

function drawPickup(pk) {
  const bob = pk.h <= 0 ? Math.sin(game.time * 5 + pk.x) * 2 + 2 : pk.h;
  renderShadow(pk.x, pk.z, pk.kind === "epic" ? 12 : 6, 3, bob);
  const sx = Math.round(pk.x - game.camX);
  const sy = Math.round(pk.z - bob);

  if (pk.kind === "souls") {
    renderSoulPile(sx, Math.round(pk.z));
  } else if (pk.kind === "loot") {
    drawLoot(pk, sx, sy);
  } else if (pk.kind === "epic") {
    drawEpic(pk, sx, sy, bob);
  } else if (pk.kind === "soul") {
    ctx.fillStyle = "#1f5a8a"; ctx.fillRect(sx - 3, sy - 6, 6, 6);
    ctx.fillStyle = "#8fe4ff"; ctx.fillRect(sx - 2, sy - 5, 4, 4);
    ctx.fillStyle = "#ffffff"; ctx.fillRect(sx - 1, sy - 4, 2, 2);
  } else {
    drawSprite(IMG.props[pk.kind], pk.x, pk.z, bob, 1);
  }
}

function drawDizzyStars(e, sp) {
  const sx = Math.round(e.x - game.camX);
  const sy = Math.round(e.z - e.h - sp.h * 0.88);
  for (let k = 0; k < 3; k++) {
    const a = game.time * 7 + (k * Math.PI * 2) / 3;
    const px = Math.round(sx + Math.cos(a) * 16);
    const py = Math.round(sy + Math.sin(a) * 5);
    ctx.fillStyle = "#ffd347";
    ctx.fillRect(px - 2, py, 5, 1);
    ctx.fillRect(px, py - 2, 1, 5);
  }
}

function drawFoeName(e, sp) {
  const fx = Math.round(e.x - game.camX), fy = Math.round(e.z - e.h - sp.h - 10);
  ctx.textAlign = "center"; ctx.font = uiFont(TEXT.small, true);
  ctx.lineWidth = 1.2; ctx.lineJoin = "round"; ctx.strokeStyle = "rgba(14, 6, 18, 0.9)";
  ctx.strokeText(e.name, fx, fy);
  ctx.fillStyle = "#ff8590";
  ctx.fillText(e.name, fx, fy);
  ctx.textAlign = "left";
}

// Small overhead HP bar with a pip for each status (burn / slow / freeze / root / armor / staggered)
function drawEnemyBar(e, sp) {
  const sx = Math.round(e.x - game.camX);
  const sy = Math.round(e.z - e.h - sp.h - 6);
  ctx.fillStyle = "#160e1c"; ctx.fillRect(sx - 16, sy, 32, 4);
  ctx.fillStyle = e.elite ? "#ffaa2b" : "#e53946";
  ctx.fillRect(sx - 15, sy + 1, Math.round(30 * (e.hp / e.maxHp)), 2);
  const tags = [];
  if (e.status.freeze > 0) tags.push(["冻", "#8cf0ff"]);
  if (e.status.root > 0) tags.push(["缚", "#8fe08a"]);
  if (e.status.burn > 0) tags.push(["炎", "#ff7836"]);
  if (e.status.slow > 0) tags.push(["寒", "#58d5ff"]);
  if (e.staggeredT > 0) tags.push(["破", "#ffd347"]);
  else if (e.superArmor || e.stoneT > 0) tags.push(["霸", "#ffcf40"]);
  if (tags.length) {
    ctx.font = uiFont(TEXT.tiny, true);
    ctx.textAlign = "center";
    tags.forEach(([ch, col], ti) => {
      const bx = sx - 16 + ti * 11, by = sy - 9;
      ctx.fillStyle = "rgba(12, 8, 20, 0.88)";
      ctx.fillRect(bx, by, 10, 8);
      ctx.fillStyle = col;
      ctx.fillText(ch, bx + 5, by + 6.5);
    });
    ctx.textAlign = "left";
  }
}

const WINDING = new Set(["windup", "cast", "roar", "rush_windup", "magma_windup", "leap_windup", "axe_windup", "shot_windup", "lance_windup", "frost_cast", "frost_wave_windup"]);
const BOSS_SPRITES = {
  roar: "roar", magma_windup: "roar", leap_windup: "roar", frost_cast: "roar", frost_wave_windup: "roar",
  smash: "smash", leap_air: "smash", rush: "rush", rush_windup: "rush",
  staggered: "staggered",
};
function bossIdleSprite(e) {
  const grp = IMG[e.type];
  const idx = idleBreathIndex(game.time, 3.2);
  const broken = e.brokenParts?.length || 0;
  if (broken >= 2 && grp[`b12_${idx}`]) return grp[`b12_${idx}`];
  if (broken >= 1 && grp[`b1_${idx}`]) return grp[`b1_${idx}`];
  return (idx === 0 ? grp.idle : grp[`idle${idx}`]) || grp.idle;
}
const enemySprite = (e) => {
  if (!isBoss(e)) return IMG[foeLook(e)][foeFrame(e)];
  const key = BOSS_SPRITES[e.state];
  return key && IMG[e.type][key] ? IMG[e.type][key] : bossIdleSprite(e);
};

function collectSceneLights(room, plateName) {
  const lights = [];
  const t = game.time;
  const s = SCENERY[plateName];
  const torch0 = room.torchColor?.[0] || "#ff7a24";
  const coldTorch = room.area === 2 || torch0 === "#3694ff" || torch0 === "#4aa3ff" || torch0 === "#58b8ff";
  const torchTone = coldTorch ? "cold" : "warm";

  // Wall torches (floor light already painted in scenery.js; used for actor rim lighting)
  for (const [fx] of s?.flames ?? []) {
    const breath = 0.78 + 0.22 * Math.sin(t * 7.3 + fx * 0.37);
    for (let sx = Math.round(fx - game.camX) % W - W; sx < W + 80; sx += W) {
      if (sx <= -80) continue;
      lights.push({ x: sx + game.camX, z: FLOOR_TOP + 12, radius: 108, color: torch0, tone: torchTone, strength: 0.44 * breath, floor: false });
    }
  }

  // Camp / altar bonfire
  if (room.bonfire) {
    const pulse = 0.88 + 0.12 * Math.sin(t * 9.2);
    lights.push({ x: room.bonfire.x, z: room.bonfire.z, radius: 124, color: "#ff9a3c", tone: "warm", strength: 0.92 * pulse, floor: true });
  }

  // Open portals spill light onto the floor & passing hero
  const nextSameArea = game.roomIdx < ROOMS.length - 1 && (ROOMS[game.roomIdx + 1]?.area || 1) === (room.area || 1);
  if (game.roomCleared && nextSameArea) {
    const nextRoom = ROOMS[game.roomIdx + 1];
    const isBossNext = !!nextRoom?.boss;
    const pulse = 0.8 + 0.2 * Math.sin(t * 5.8);
    lights.push({
      x: room.width - 18, z: (FLOOR_TOP + FLOOR_BOT) * 0.5,
      radius: 96, color: isBossNext ? "#ff4757" : "#58d5ff",
      tone: isBossNext ? "warm" : "cold", strength: 0.68 * pulse, floor: true,
    });
  }
  if (room.leftPortal && game.roomCleared && game.progress?.visited?.includes(room.leftPortal)) {
    const toCamp = room.area === 2;
    const pulse = 0.8 + 0.2 * Math.sin(t * 5.8 + 1.4);
    lights.push({
      x: 16, z: (FLOOR_TOP + FLOOR_BOT) * 0.5,
      radius: 96, color: toCamp ? "#ff9b42" : "#6ee7ff",
      tone: toCamp ? "warm" : "cold", strength: 0.68 * pulse, floor: true,
    });
  }

  // Active Awakening Pillars illuminate the arena floor and nearby combatants
  const cls = CLASSES[game.hero?.classId];
  const pillarPal = cls?.pillarPal || ["#7a0c34", "#ff2e5c", "#ff9ab4", "#fff5e6"];
  const pillarTone = cls?.look?.skyBolts ? "cold" : cls?.look?.meteors ? "violet" : "warm";
  for (const p of game.pillars) {
    if (p.delay > 0) continue;
    const fade = Math.max(0, 1 - p.age / p.dur);
    lights.push({ x: p.x, z: p.z, radius: 118, color: pillarPal[1], tone: pillarTone, strength: 0.96 * fade, floor: true });
  }

  // Ground shockwaves flash warm/arcane light onto surrounding actors
  for (const sh of game.shocks) {
    if (sh.age >= 0.48) continue;
    const fade = 1 - sh.age / 0.48;
    const tone = sh.pal[2] === "#4aa3ff" || sh.pal[2] === "#58d5ff" ? "cold"
      : sh.pal[2] === "#d66bff" ? "violet" : "warm";
    lights.push({ x: sh.x, z: sh.z, radius: Math.max(76, sh.radius * 1.35), color: sh.pal[2], tone, strength: 0.72 * fade, floor: true });
  }

  // Glowing projectiles cast a travelling floor light spot
  for (const pr of game.projectiles) {
    if (pr.kind === "bullet") continue;
    const cold = pr.kind === "iceOrb" || pr.kind === "frostNova" || pr.kind === "thunderBall";
    const violet = pr.kind === "arcaneOrb" || pr.kind === "voidZone";
    lights.push({
      x: pr.x, z: pr.z, radius: 64,
      color: cold ? "#6ee7ff" : violet ? "#c96bff" : "#ff8838",
      tone: cold ? "cold" : violet ? "violet" : "warm",
      strength: 0.48, floor: true,
    });
  }
  for (const ep of game.enemyProjectiles) {
    if (ep.kind === "enemyAxe") continue;
    const ice = ep.kind === "enemyIceArrow";
    lights.push({
      x: ep.x, z: ep.z, radius: ice ? 56 : 74,
      color: ice ? "#6ee7ff" : "#ff5a2c",
      tone: ice ? "cold" : "warm",
      strength: ice ? 0.44 : 0.62, floor: true,
    });
  }
  return lights;
}

function renderDynamicFloorLights(lights, room) {
  const boost = room.area === 2 ? 1.2 : 1;
  ctx.save();
  ctx.beginPath();
  ctx.rect(-24, FLOOR_TOP - 4, W + 48, H - FLOOR_TOP + 24);
  ctx.clip();
  ctx.globalCompositeOperation = "lighter";
  for (const l of lights) {
    if (!l.floor || l.strength <= 0.02) continue;
    const sx = Math.round(l.x - game.camX);
    if (sx < -l.radius - 20 || sx > W + l.radius + 20) continue;
    const sy = Math.round(l.z);
    const grad = l.color === "#ff2e5c" || l.color === "#ff4757" ? FLOOR_GRADS.crimson
      : l.tone === "cold" ? FLOOR_GRADS.cold
      : l.tone === "violet" ? FLOOR_GRADS.violet
      : FLOOR_GRADS.warm;
    const rx = Math.round(l.radius * 0.72), ry = Math.round(l.radius * 0.25);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(rx, ry);
    ctx.globalAlpha = Math.min(0.28, l.strength * 0.20 * boost);
    ctx.fillStyle = grad;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  ctx.restore();
}

function sampleActorLight(wx, wz, lights) {
  let best = 0, rimDir = 1, rimTone = "warm";
  for (const l of lights) {
    const dx = l.x - wx;
    const dz = (l.z - wz) * 1.85;
    const d = Math.hypot(dx, dz);
    if (d >= l.radius) continue;
    const f = (1 - d / l.radius);
    const score = f * f * l.strength;
    if (score > best) {
      best = score;
      rimDir = dx >= 0 ? 1 : -1;
      rimTone = l.tone;
    }
  }
  if (best < 0.04) return null;
  return { rim: Math.min(0.24, best * 0.28), rimDir, rimTone };
}

function drawReflectedSprite(sp, wx, wz, wh, facing, alpha, rot = 0) {
  if (!sp || alpha <= 0.01) return;
  const shimmer = Math.round(Math.sin(game.time * 2.4 + wx * 0.05) * 0.6);
  const sx = Math.round(wx - game.camX) + shimmer;
  if (sx < -sp.w || sx > W + sp.w) return;
  const sy = Math.round(wz + 1 + wh * 0.52);
  ctx.save();
  ctx.translate(sx, sy);
  ctx.scale(facing < 0 ? -1 : 1, -0.52);
  if (rot) { ctx.translate(0, -sp.h / 2); ctx.rotate(rot); ctx.translate(0, sp.h / 2); }
  ctx.globalAlpha = alpha;
  ctx.drawImage(sp.img, Math.round(-sp.ax), Math.round(-sp.ay));
  if (sp.coldTint) {
    ctx.globalAlpha = alpha * 0.36;
    ctx.drawImage(sp.coldTint, Math.round(-sp.ax), Math.round(-sp.ay));
  }
  ctx.restore();
}

// Area 2 real-time translucent reflections across the glossy icy stone floor
function renderIceReflections(room, plateName) {
  if (room.area !== 2 && !SCENERY[plateName]?.icy) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(-24, FLOOR_TOP - 2, W + 48, H - FLOOR_TOP + 24);
  ctx.clip();

  // Reflected portal light smears on the icy floor
  const nextSameArea = game.roomIdx < ROOMS.length - 1 && (ROOMS[game.roomIdx + 1]?.area || 1) === (room.area || 1);
  if (game.roomCleared && nextSameArea) {
    const px = Math.round(room.width - 18 - game.camX);
    if (px < W + 40) {
      const nextRoom = ROOMS[game.roomIdx + 1];
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.16 + 0.06 * Math.sin(game.time * 5.8);
      ctx.fillStyle = nextRoom?.boss ? "#ff4757" : "#6ee7ff";
      ctx.fillRect(px - 11, FLOOR_TOP, 22, FLOOR_BOT - FLOOR_TOP + 20);
      ctx.globalCompositeOperation = "source-over";
    }
  }
  if (room.leftPortal && game.roomCleared && game.progress?.visited?.includes(room.leftPortal)) {
    const lx = Math.round(16 - game.camX);
    if (lx > -40) {
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.16 + 0.06 * Math.sin(game.time * 5.8 + 1.4);
      ctx.fillStyle = room.area === 2 ? "#ff9b42" : "#6ee7ff";
      ctx.fillRect(lx - 11, FLOOR_TOP, 22, FLOOR_BOT - FLOOR_TOP + 20);
      ctx.globalCompositeOperation = "source-over";
    }
  }

  // Reflected warm tapered bonfire tongues on frozen flagstones
  if (room.bonfire) {
    const bx = Math.round(room.bonfire.x - game.camX);
    const bz = Math.round(room.bonfire.z);
    ctx.globalCompositeOperation = "lighter";
    for (const [dx, h0, col, a] of [[-5, 11, "#e2481c", 0.20], [5, 12, "#ff7a24", 0.22], [-1, 18, "#ffc84a", 0.24], [1, 10, "#fff4b8", 0.20]]) {
      const h = Math.round(h0 + Math.sin(game.time * 13 + dx * 1.7) * 2);
      ctx.fillStyle = col;
      for (let y = 0; y < h; y += 2) {
        const p = y / h;
        const w = Math.max(1, Math.round(7 * (1 - p)));
        ctx.globalAlpha = a * (1 - p * 0.75);
        ctx.fillRect(bx + dx + Math.round(Math.sin(game.time * 8 + y * 0.4) * p * 1.5) - (w >> 1), bz + 3 + y, w, 2);
      }
    }
    ctx.globalCompositeOperation = "source-over";
  }

  // Props reflections
  for (const p of game.props) {
    if (!p.alive || p.kind === "dummy") continue;
    drawReflectedSprite(IMG.props[p.kind], p.x, p.z, 0, 1, 0.16);
  }

  // Enemies & Bosses reflections
  for (const e of game.enemies) {
    const sp = enemySprite(e);
    const airFade = Math.max(0.22, 1 - e.h / 115);
    const deadFade = e.state === "dead" ? Math.max(0, e.deadTimer / 0.55) : 1;
    const base = isBoss(e) ? 0.28 : 0.23;
    drawReflectedSprite(sp, e.x, e.z, e.h, e.facing, base * airFade * deadFade);
  }

  // Allies reflections
  for (const a of game.allies) {
    drawReflectedSprite(a.state === "attack" ? IMG.skeleton.atk : IMG.skeleton.idle, a.x, a.z, 0, a.facing, 0.18);
  }

  // Hero reflection
  if (game.hero && game.mode !== "title") {
    const h = game.hero;
    const pose = heroPose(h);
    const deadT = game.mode === "gameover" ? Math.min(1, Math.max(0, (game.time - game.overlayAt) / 0.48)) : 0;
    if (!pose.hidden && deadT < 0.95) {
      const spin = ACTIONS[h.state]?.spin;
      const facing = pose.turned || (spin && Math.floor(h.stateTime / spin) % 2) ? -h.facing : h.facing;
      const airFade = Math.max(0.24, 1 - (h.h + Math.max(0, pose.lift)) / 115);
      drawReflectedSprite(getHeroSprite(), h.x + pose.shift * h.facing, h.z, h.h + pose.lift, facing, 0.28 * airFade * (1 - deadT * 0.5), pose.rot);
    }
  }

  // Active Awakening Pillars cast tapered reflected light beams downward into the ice
  const pal = CLASSES[game.hero?.classId]?.pillarPal || ["#7a0c34", "#ff2e5c", "#ff9ab4", "#fff5e6"];
  for (const p of game.pillars) {
    if (p.delay > 0) continue;
    const sx = Math.round(p.x - game.camX);
    const sy = Math.round(p.z);
    const fade = Math.max(0, 1 - p.age / p.dur);
    ctx.globalCompositeOperation = "lighter";
    for (let y = 0; y < 34; y += 2) {
      const fracY = y / 34;
      const w = Math.max(2, Math.round(28 * (1 - fracY * 0.72)));
      ctx.globalAlpha = 0.24 * fade * (1 - fracY);
      ctx.fillStyle = pal[1];
      ctx.fillRect(sx - (w >> 1), sy + 2 + y, w, 2);
      if (w > 6) {
        const cw = Math.max(2, Math.round(w * 0.42));
        ctx.globalAlpha = 0.20 * fade * (1 - fracY);
        ctx.fillStyle = pal[2];
        ctx.fillRect(sx - (cw >> 1), sy + 2 + y, cw, 2);
      }
    }
    ctx.globalCompositeOperation = "source-over";
  }

  ctx.restore();
}

function drawEnemy(e, lights) {
  const boss = isBoss(e);
  const rx = boss ? 30 : (e.type === "skeleton" || e.type === "frost_knight") ? 18 : 14;
  renderShadow(e.x, e.z, rx, Math.round(rx * 0.34), e.h);
  const jx = e.shakeT > 0 ? Math.round(Math.sin(game.time * 85) * 3) : 0;
  const bob = (e.state === "chase" && e.h <= 0 && !SPRITES[foeLook(e)].walk0) ? Math.abs(Math.sin(game.time * (e.type === "goblin" ? 13 : 9))) * 2.5 : 0;
  const sp = enemySprite(e);
  const hasKneel = boss && !!IMG[e.type].staggered;
  // Launched mobs tip backwards; staggered elites hunch down while bosses use dedicated kneeling sprites
  const rot = e.state === "staggered" ? (hasKneel ? 0 : 0.14)
    : boss ? 0
    : e.state === "dead" ? -1.35 * (1 - e.deadTimer / 0.55)
    : e.state === "hurt" ? -0.65 * Math.min(1, e.h / 36) : 0;
  const alpha = e.state === "dead" ? Math.max(0, e.deadTimer / 0.55) : 1;
  // Phase 2 Enraged aura behind Boss so phase transition is unmistakable
  if (boss && e.enraged && e.hp > 0) {
    const sx = Math.round(e.x - game.camX), sy = Math.round(e.z - e.h);
    const frost = e.type === "frost_boss";
    const pulse = 0.5 + 0.5 * Math.sin(game.time * 10);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.16 + pulse * 0.10;
    ctx.fillStyle = frost ? "#48c8ff" : "#ff2e4c";
    ctx.beginPath(); ctx.ellipse(sx, sy - 42, 46 + pulse * 6, 54 + pulse * 4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.55;
    for (let k = 0; k < 8; k++) {
      const p = (game.time * (1.2 + k * 0.14) + k * 0.17) % 1;
      const ex = Math.round(sx + Math.sin(game.time * 5 + k * 1.9) * 34);
      const ey = Math.round(sy - 8 - p * 92);
      ctx.fillStyle = k % 2 === 0 ? (frost ? "#d8f8ff" : "#ffd347") : (frost ? "#4aa3ff" : "#ff4757");
      ctx.fillRect(ex, ey, 2, 3);
    }
    ctx.restore();
  }
  const lit = e.hp > 0 ? sampleActorLight(e.x, e.z, lights) : null;
  drawSprite(sp, e.x, e.z, e.h + bob, e.facing, {
    flash: e.flash > 0,
    gold: e.superArmor && e.flash <= 0,
    jitterX: jx,
    alpha,
    rot,
    squash: e.state === "staggered" && !hasKneel ? 0.12 : 0,
    cold: e.status.slow > 0 ? 0.35 : 0,
    tint: WINDING.has(e.state) ? Math.min(0.28, e.stateTime * 0.8) : 0,
    rim: lit?.rim || 0,
    rimDir: lit?.rimDir || 1,
    rimTone: lit?.rimTone || "warm",
  });
  if (e.status.freeze > 0 && e.state !== "dead") renderFrozen(Math.round(e.x - game.camX), Math.round(e.z - e.h), sp.w, sp.h);
  if (e.state === "staggered" && e.hp > 0) drawDizzyStars(e, sp);
  if (e.foe && e.hp > 0) drawFoeName(e, sp);
  if (!boss && e.hp > 0 && (e.hp < e.maxHp || e.status.burn > 0 || e.status.slow > 0 || e.status.freeze > 0 || e.status.root > 0 || e.staggeredT > 0)) drawEnemyBar(e, sp);
}

function drawDebris(db) {
  const alpha = db.life < 1.0 ? Math.max(0, db.life) : 1;
  if (db.procedural) {
    const sx = Math.round(db.x - game.camX);
    const sy = Math.round(db.z - db.h - 2);
    const stepAngle = (((Math.floor(db.angle) % 8) + 8) % 8) * (Math.PI / 4);
    const w = db.w || 8, h = db.hSize || 3, [out, hi, lo, glint] = db.pal;
    renderShadow(db.x, db.z, Math.max(3, Math.round(w * 0.45)), 2, db.h);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(sx, sy);
    ctx.rotate(stepAngle);
    const hw = Math.round(w / 2), hh = Math.round(h / 2);
    if (db.shape === "lid") {
      // Domed wooden chest lid with dark outline and gold bands
      ctx.fillStyle = out;
      ctx.fillRect(-hw - 1, -hh - 1, w + 2, h + 2);
      ctx.fillStyle = hi;
      ctx.fillRect(-hw, -hh, w, h);
      ctx.fillStyle = lo;
      ctx.fillRect(-hw + 2, -hh, 2, h);
      ctx.fillRect(hw - 4, -hh, 2, h);
      ctx.fillRect(-hw, hh - 1, w, 1);
      if (glint) {
        ctx.fillStyle = glint;
        ctx.fillRect(-hw + 2, -hh, 2, 1);
        ctx.fillRect(hw - 4, -hh, 2, 1);
      }
    } else if (db.shape === "bracket") {
      // L-shaped iron corner bracket
      ctx.fillStyle = out;
      ctx.fillRect(-3, -3, 6, 3);
      ctx.fillRect(-3, -3, 3, 6);
      ctx.fillStyle = hi;
      ctx.fillRect(-2, -2, 4, 1);
      ctx.fillRect(-2, -2, 1, 4);
      ctx.fillStyle = lo;
      ctx.fillRect(-2, -2, 1, 1);
    } else if (db.shape === "clasp") {
      ctx.fillStyle = out;
      ctx.fillRect(-hw - 1, -hh - 1, w + 2, h + 2);
      ctx.fillStyle = hi;
      ctx.fillRect(-hw, -hh, w, h);
      ctx.fillStyle = lo;
      ctx.fillRect(-hw, -hh, Math.max(2, w - 2), 1);
    } else {
      // Barrel stave, crate plank, iron hoop, or splinter chip
      ctx.fillStyle = out;
      ctx.fillRect(-hw - 1, -hh - 1, w + 2, h + 2);
      ctx.fillStyle = hi;
      ctx.fillRect(-hw, -hh, w, Math.max(1, h - 1));
      ctx.fillStyle = lo;
      ctx.fillRect(-hw, hh - 1, w, 1);
      if (db.shape === "stave" || db.shape === "plank") {
        ctx.fillStyle = out;
        ctx.fillRect(-hw + 1, -hh, 1, 1);
        ctx.fillRect(hw - 2, hh - 1, 1, 1);
      }
    }
    ctx.restore();
    return;
  }
  const sp = IMG[db.group]?.[db.spriteName];
  if (!sp || !sp.side) return;
  const turns = sp.turns || 8;
  const frame = ((Math.floor(db.angle) % turns) + turns) % turns;
  const sx = Math.round(db.x - game.camX);
  const sy = Math.round(db.z - db.h - sp.ay);
  renderShadow(db.x, db.z, Math.max(6, Math.round(sp.side * 0.35)), 4, db.h);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(sp.img, frame * sp.side, 0, sp.side, sp.side, Math.round(sx - sp.ax), sy, sp.side, sp.side);
  ctx.restore();
}

function drawAlly(a) {
  renderShadow(a.x, a.z, 17, 6, 0);
  const bob = a.state === "chase" ? Math.abs(Math.sin(game.time * 9)) * 2.5 : 0;
  // Blinks for its last second as a warning
  const fading = a.life < 1 && Math.floor(game.time * 12) % 2 === 0;
  drawSprite(a.state === "attack" ? IMG.skeleton.atk : IMG.skeleton.idle, a.x, a.z, bob, a.facing,
    { flash: a.flash > 0, cold: 0.5, alpha: fading ? 0.35 : 0.9 });
}

function drawEnemyProjectile(ep) {
  const sx = Math.round(ep.x - game.camX), sy = Math.round(ep.z - ep.h);
  renderShadow(ep.x, ep.z, ep.kind === "enemyMagma" ? 16 : 9, 4, ep.h);
  ctx.save();
  ctx.translate(sx, sy);
  if (ep.kind === "enemyAxe") {
    ctx.rotate(ep.age * 20 * ep.dir);
    ctx.fillStyle = "#4c3626"; ctx.fillRect(-10, -2, 20, 4);
    ctx.fillStyle = "#c8d2e2"; ctx.fillRect(3, -10, 7, 20);
    ctx.fillStyle = "#ffffff"; ctx.fillRect(8, -8, 2, 16);
    ctx.fillStyle = "#a45cff"; ctx.fillRect(4, -2, 3, 4);
  } else if (ep.kind === "enemyIceArrow") {
    if (ep.dir < 0) ctx.scale(-1, 1);
    ctx.fillStyle = "#2b6cb0"; ctx.fillRect(-14, -3, 24, 6);
    ctx.fillStyle = "#7ee8ff"; ctx.fillRect(-10, -2, 22, 4);
    ctx.fillStyle = "#ffffff"; ctx.fillRect(4, -4, 8, 8);
    ctx.fillRect(10, -2, 5, 4);
  } else {
    // Blazing Magma Wave crest
    if (ep.dir < 0) ctx.scale(-1, 1);
    ctx.fillStyle = "#5c1410"; ctx.fillRect(-18, -10, 36, 18);
    ctx.fillStyle = "#ff4724"; ctx.fillRect(-14, -14, 28, 20);
    ctx.fillStyle = "#ffaa2b"; ctx.fillRect(-8, -11, 18, 13);
    ctx.fillStyle = "#fff5b8"; ctx.fillRect(-2, -7, 10, 6);
  }
  ctx.restore();
}

function getTintedBlade(sp, color) {
  if (!sp?.bladeMask || !sp.bladeCache || typeof document === "undefined") return null;
  let cached = sp.bladeCache.get(color);
  if (cached) return cached;
  const c = document.createElement("canvas");
  c.width = sp.bladeMask.width;
  c.height = sp.bladeMask.height;
  const x = c.getContext("2d");
  x.imageSmoothingEnabled = false;
  x.drawImage(sp.bladeMask, 0, 0);
  x.globalCompositeOperation = "source-in";
  x.fillStyle = color;
  x.fillRect(0, 0, c.width, c.height);
  sp.bladeCache.set(color, c);
  return c;
}

// DNF-style weapon aura tier & color spec (adapted to MAX_FORGE=5 + Dungeon Master ★ reforging).
// Starter +0 common weapons stay clean natural steel; Rare/Epic/+1+/★ weapons glow!
export function weaponAuraSpec(h, progress = game.progress) {
  const wid = h?.loadout?.weapon;
  const wDef = wid ? WEAPONS[wid] : null;
  const forgeLv = progress?.forged?.[wid] || 0;
  const reforgedLv = progress?.dm?.reforged?.[wid] || 0;
  const totalForge = forgeLv + reforgedLv;
  const active = totalForge >= 1 || wDef?.rarity === "rare" || wDef?.rarity === "epic";
  if (!active) return { active: false, color: null, power: 0, totalForge, hasRing: false };

  // Classic DNF Reinforcement tiers: +5 Gold, +4 Pink, +3 Cyan, +2 Sky, +1 Silver; fallback to weapon theme color
  const forgeCol = totalForge >= 5 ? "#ffd347"
    : totalForge >= 4 ? "#ff7ae6"
    : totalForge >= 3 ? "#58d5ff"
    : totalForge >= 2 ? "#8ce6ff"
    : totalForge >= 1 ? "#dff4ff"
    : null;
  const color = forgeCol || wDef?.vfxColor || CLASSES[h.classId]?.accent || "#ffd347";
  const rarBoost = wDef?.rarity === "epic" ? 0.38 : wDef?.rarity === "rare" ? 0.22 : 0.08;
  const forgeBoost = Math.min(0.55, totalForge * 0.11);
  const power = Math.min(1, 0.32 + rarBoost + forgeBoost);
  const hasRing = totalForge >= 3 || wDef?.rarity === "epic";
  return { active: true, color, power, totalForge, rarity: wDef?.rarity || "common", hasRing };
}

// Authentic DNF glowing weapon aura — hugs the exact per-frame weapon silhouette with soft feathered glow
// (never detached during run/jump/attack, never a flat neon bar). 100% deterministic (zero Math.random).
function renderWeaponAura(h, sp, pose, facing, opts = {}, aura = weaponAuraSpec(h)) {
  if (!aura.active) return;
  const { color: glowCol, power, totalForge, rarity } = aura;
  const t = game.time;
  const pulse = 0.8 + 0.2 * Math.sin(t * 6.5);
  const baseAlpha = opts.alpha ?? 1;
  const sx = Math.round(h.x + (pose.shift || 0) * h.facing - game.camX);
  const sy = Math.round(h.z - (h.h + (pose.lift || 0)));
  const f = facing;
  const sparkCount = totalForge >= 4 ? 5 : totalForge >= 2 || rarity === "epic" ? 4 : 2;

  if ((h.classId === "swordsman" || h.classId === "ranger") && sp?.bladeMask) {
    const tinted = getTintedBlade(sp, glowCol);
    if (tinted) {
      ctx.save();
      ctx.translate(sx, sy);
      if (f < 0) ctx.scale(-1, 1);
      if (opts.rot) { ctx.translate(0, -sp.h / 2); ctx.rotate(opts.rot); ctx.translate(0, sp.h / 2); }
      if (opts.squash) ctx.scale(1 + opts.squash, 1 - opts.squash);

      // Layer 1: Soft feathered outer aura hugging the exact steel weapon silhouette
      ctx.globalCompositeOperation = "lighter";
      ctx.shadowColor = glowCol;
      ctx.shadowBlur = 6 + power * 8;
      ctx.globalAlpha = 0.52 * power * pulse * baseAlpha;
      ctx.drawImage(tinted, Math.round(-sp.ax), Math.round(-sp.ay), sp.w, sp.h);

      // Layer 2: Subtle translucent colored steel sheen directly on the weapon (keeps dark outlines crisp)
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 0.28 * power * pulse * baseAlpha;
      ctx.drawImage(tinted, Math.round(-sp.ax), Math.round(-sp.ay), sp.w, sp.h);

      // Layer 3: Delicate rising elemental sparks spawning right along the real weapon pixels
      const pts = sp.bladePts;
      if (pts?.length) {
        const cnt = h.classId === "ranger" ? Math.max(2, sparkCount - 1) : sparkCount;
        for (let i = 0; i < cnt; i++) {
          const k = (t * 1.15 + i / cnt) % 1;
          const slot = Math.floor(t * 0.8 + i * 2.3) % pts.length;
          const [bx, by] = pts[(slot + pts.length) % pts.length];
          const px = bx + Math.sin(t * 3.1 + i * 1.9) * 1.4;
          const py = by - k * 14;
          ctx.globalAlpha = Math.sin(k * Math.PI) * 0.85 * power * baseAlpha;
          ctx.fillStyle = i % 2 === 0 ? "#ffffff" : glowCol;
          ctx.beginPath(); ctx.arc(px, py, 1.0 + power * 0.65, 0, Math.PI * 2); ctx.fill();
        }
      } else if (sp.bladeBox) {
        const b = sp.bladeBox;
        for (let i = 0; i < sparkCount; i++) {
          const k = (t * 1.15 + i / sparkCount) % 1;
          const u = ((i * 0.37 + Math.sin(t * 2.2 + i) * 0.15) % 1 + 1) % 1;
          const px = b.x0 + (b.x1 - b.x0) * u;
          const py = b.y0 + (b.y1 - b.y0) * u - k * 14;
          ctx.globalAlpha = Math.sin(k * Math.PI) * 0.85 * power * baseAlpha;
          ctx.fillStyle = i % 2 === 0 ? "#ffffff" : glowCol;
          ctx.beginPath(); ctx.arc(px, py, 1.0 + power * 0.65, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.restore();
      if (h.classId === "swordsman") return;
    }
  }

  const baseY = Math.round(h.z - h.h);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  if (h.classId === "mage") {
    const frameKey = heroFrame(h);
    const pt = CLASSES.mage.look?.staff?.[frameKey] || CLASSES.mage.look?.staff?.idle0 || [33, 55];
    const [ox, oy] = onSprite(h, pt);
    const cx = sx + ox * f, cy = baseY - oy;
    const r = 12 + power * 6;
    ctx.globalAlpha = 0.52 * power * pulse * baseAlpha;
    ctx.fillStyle = radialGrad(cx, cy, 1, cx, cy, r, [
      [0, "#ffffff"], [0.4, glowCol], [1, "rgba(0,0,0,0)"],
    ], glowCol);
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    // Rising astral sparks from the staff moon
    for (let i = 0; i < sparkCount; i++) {
      const k = (t * 1.1 + i / sparkCount) % 1;
      const px = cx + Math.cos(t * 3.4 + i * 2.1) * (4 + power * 3);
      const py = cy - k * 15;
      ctx.globalAlpha = Math.sin(k * Math.PI) * 0.8 * power * baseAlpha;
      ctx.fillStyle = i % 2 === 0 ? "#ffffff" : glowCol;
      ctx.beginPath(); ctx.arc(px, py, 1.0 + power * 0.6, 0, Math.PI * 2); ctx.fill();
    }
  } else if (h.classId === "ranger") {
    const frameKey = heroFrame(h);
    const muzzles = CLASSES.ranger.look?.muzzles?.[frameKey];
    const pts = muzzles || (sp?.bladeMask ? null : [[28, 52]]);
    if (pts) {
      for (const pt of pts) {
        const [ox, oy] = onSprite(h, pt);
        const gx = sx + ox * f, gy = baseY - oy;
        const r = 8 + power * 5;
        ctx.globalAlpha = (muzzles ? 0.44 : 0.36) * power * pulse * baseAlpha;
        ctx.fillStyle = radialGrad(gx, gy, 1, gx, gy, r, [
          [0, "#ffffff"], [0.4, glowCol], [1, "rgba(0,0,0,0)"],
        ], glowCol);
        ctx.beginPath(); ctx.arc(gx, gy, r, 0, Math.PI * 2); ctx.fill();
      }
    }
  } else if (h.classId === "striker") {
    // Glowing gauntlet aura at lead fist + rising elemental fist sparks
    const [ox, oy] = onSprite(h, [15, 42]);
    const cx = sx + ox * f, cy = baseY - oy;
    const r = 10 + power * 5;
    ctx.globalAlpha = 0.42 * power * pulse * baseAlpha;
    ctx.fillStyle = radialGrad(cx, cy, 1, cx, cy, r, [
      [0, "#ffffff"], [0.42, glowCol], [1, "rgba(0,0,0,0)"],
    ], glowCol);
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < sparkCount; i++) {
      const k = (t * 1.3 + i / sparkCount) % 1;
      const fx = cx + Math.cos(t * 5 + i * 2) * 5 * f;
      const fy = cy + 4 - k * 14;
      ctx.globalAlpha = Math.sin(k * Math.PI) * 0.78 * power * baseAlpha;
      ctx.fillStyle = i % 2 === 0 ? "#ffffff" : glowCol;
      ctx.beginPath(); ctx.arc(fx, fy, 1.2 + power * 0.65, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

function drawHero(h, lights) {
  renderShadow(h.x, h.z, 19, 6, h.h);
  const deadT = game.mode === "gameover" ? Math.min(1, Math.max(0, (game.time - game.overlayAt) / 0.48)) : 0;
  if (deadT > 0) {
    const sp = IMG[CLASSES[h.classId].sprites]?.hurt || getHeroSprite();
    drawSprite(sp, h.x - h.facing * deadT * 8, h.z, Math.max(0, h.h * (1 - deadT)), h.facing, {
      rot: -1.42 * (1 - Math.pow(1 - deadT, 2)),
      alpha: 1 - deadT * 0.22,
    });
    return;
  }
  const aura = weaponAuraSpec(h);
  if (aura.active) {
    const hx = Math.round(h.x - game.camX), hz = Math.round(h.z);
    const pulse = 0.65 + 0.35 * Math.sin(game.time * 6);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.22 * aura.power;
    ctx.fillStyle = radialGrad(hx, hz, 1, hx, hz, 24, [
      [0, aura.color], [1, "rgba(0,0,0,0)"],
    ], aura.color);
    ctx.beginPath(); ctx.ellipse(hx, hz, 24, 8, 0, 0, Math.PI * 2); ctx.fill();
    if (aura.hasRing) {
      const hy = Math.round(h.z - h.h - 32);
      ctx.globalAlpha = (aura.totalForge >= 3 ? 0.26 : 0.18) * pulse;
      ctx.fillStyle = radialGrad(hx, hy, 3, hx, hy, 34, [
        [0, "#ffffff"], [0.4, aura.color], [1, "rgba(0,0,0,0)"],
      ], aura.color);
      ctx.beginPath(); ctx.arc(hx, hy, 34, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.68 * pulse;
      ctx.strokeStyle = aura.color; ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.ellipse(hx, hz, 21 + pulse * 2.5, 6.8, 0, game.time * 2.4, game.time * 2.4 + 4.2); ctx.stroke();
    }
    ctx.restore();
  }
  const blink = h.invuln > 0 && Math.floor(game.time * 22) % 2 === 0 && !h.state.endsWith("awaken");
  const swingPop = h.state in ATTACKS && h.stateTime < 0.06 ? 0.06 : 0;
  const spin = ACTIONS[h.state]?.spin;
  const pose = heroPose(h), gait = gaitOf(h);
  const facing = pose.turned || (spin && Math.floor(h.stateTime / spin) % 2) ? -h.facing : h.facing;
  if (h.buffs.haste > 0) renderHaste(h);
  if (gait && ((h.state === "run" && (h.sprinting || gait.flies)) || (gait.flies && gliding(h)))) gait.trail(h);
  if (pose.hidden) return renderBlinkMote(h);
  const lit = sampleActorLight(h.x, h.z, lights);
  const heroSp = getHeroSprite();
  const heroOpts = {
    rot: pose.rot,
    cold: pose.glow, coldTint: CLASSES[h.classId].look?.ghost,
    flash: h.flash > 0,
    gold: (h.superArmor || h.buffs.stone > 0) && h.flash <= 0,
    alpha: blink ? 0.55 : 1,
    squash: h.landT > 0 && h.state !== "idle" ? h.landT * 1.4 : pose.squash || swingPop,
    rim: lit?.rim || 0,
    rimDir: lit?.rimDir || 1,
    rimTone: lit?.rimTone || "warm",
  };
  drawSprite(heroSp, h.x + pose.shift * h.facing, h.z, h.h + pose.lift, facing, heroOpts);
  if (h.state === "idle" && h.landT <= 0) gait?.idle?.(h);
  if (h.buffs.ward > 0) renderWard(h);
  renderWeaponAura(h, heroSp, pose, facing, heroOpts, aura);
}

// Batched by colour to minimise fillStyle switches
function renderParticles() {
  if (!game.particles.length) return;
  const byColor = new Map();
  for (const pt of game.particles) {
    let arr = byColor.get(pt.color);
    if (!arr) { arr = []; byColor.set(pt.color, arr); }
    arr.push(pt);
  }
  ctx.save();
  for (const [col, list] of byColor) {
    ctx.fillStyle = col;
    for (const pt of list) {
      const sx = Math.round(pt.x - game.camX);
      const sy = Math.round(pt.z - pt.h);
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillRect(sx, sy, pt.size, pt.size);
      if (pt.streak) {
        for (let i = 1; i <= 5; i++) {
          const w = i < 3 ? 2 : 1;
          ctx.fillRect(Math.round(sx - pt.vx * 0.008 * i), Math.round(sy - pt.vh * 0.008 * i), w, w);
        }
      }
    }
  }
  ctx.restore();
}

function renderMotes() {
  ctx.fillStyle = "#ffe5ad";
  for (const m of game.motes) {
    ctx.globalAlpha = m.a * 0.45;
    ctx.fillRect(Math.round(m.x), Math.round(m.y), 1, 1);
  }
  ctx.globalAlpha = 1;
}

function renderPopups() {
  for (const pp of game.popups) {
    const sx = Math.round(pp.x - game.camX);
    const sy = Math.round(pp.y);
    ctx.save();
    ctx.globalAlpha = Math.min(1, (pp.life / pp.maxLife) * 1.6);
    ctx.textAlign = "center";
    const punch = 1 + 0.7 * Math.max(0, 1 - (pp.maxLife - pp.life) / 0.1);
    const sz = Math.round(9.5 * pp.scale * punch);
    ctx.font = uiFont(sz, true);
    ctx.lineWidth = Math.max(1.2, sz * 0.16);
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(14, 6, 18, 0.92)";
    ctx.strokeText(pp.text, sx, sy);
    ctx.fillStyle = pp.color;
    ctx.fillText(pp.text, sx, sy);
    ctx.restore();
  }
}

export function render() {
  beginFrame();
  const room = ROOMS[game.roomIdx];
  const plateName = room.plate ?? "plate";
  const lights = collectSceneLights(room, plateName);
  // Underlay: the shaken frame leaves an uncovered strip at the edges, which would
  // otherwise show smeared pixels from the previous frame.
  if (game.shakeX || game.shakeY) renderBackground(room);
  ctx.save();
  ctx.translate(game.shakeX, game.shakeY);
  renderBackground(room);

  // Awakening dramatic dim overlay behind actors
  if (game.dimAlpha > 0) {
    ctx.fillStyle = `rgba(12, 4, 16, ${game.dimAlpha})`;
    ctx.fillRect(-20, -20, W + 40, H + 40);
  }

  renderIceReflections(room, plateName);
  renderDynamicFloorLights(lights, room);

  for (const s of game.shocks) renderShockGround(s);
  renderBossTelegraphs();
  const ghost = CLASSES[game.hero?.classId]?.look?.ghost || "redTint";
  for (const g of game.ghosts) {
    drawSprite(g.sp, g.x, g.z, g.h, g.facing, { ghost, rot: g.rot, alpha: 0.5 * g.life / g.maxLife });
  }

  for (const sl of game.slashes) if (isBehind(sl.kind) || isUnderfoot(sl.kind)) renderSlash(sl);

  // Build Y-sorted (2.5D Z-depth sorted) render list
  const drawables = [];

  for (const p of game.props) if (p.alive) drawables.push({ z: p.z, draw: () => drawProp(p) });

  if (room.bonfire) drawables.push({ z: room.bonfire.z, draw: () => renderBonfire(room.bonfire.x, room.bonfire.z, game.camX, game.time) });

  for (const pk of game.pickups) drawables.push({ z: pk.z, draw: () => drawPickup(pk) });

  for (const db of game.debris) drawables.push({ z: db.z, draw: () => drawDebris(db) });

  for (const e of game.enemies) drawables.push({ z: e.z, draw: () => drawEnemy(e, lights) });

  for (const a of game.allies) drawables.push({ z: a.z, draw: () => drawAlly(a) });
  for (const p of game.projectiles) {
    drawables.push({ z: p.z, draw: () => renderProjectile(p) });
    if (p.front) drawables.push({ z: p.z + 0.5, draw: () => renderProjectile(p, true) }); // the half that passes in front of the hero
  }
  for (const ep of game.enemyProjectiles) drawables.push({ z: ep.z, draw: () => drawEnemyProjectile(ep) });

  if (game.hero && game.mode !== "title") drawables.push({ z: game.hero.z, draw: () => drawHero(game.hero, lights) });

  drawables.sort((a, b) => a.z - b.z);
  for (const d of drawables) d.draw();

  // Slashes, shock spikes & Awakening Pillars
  for (const s of game.shocks) renderShockSpikes(s);
  for (const sl of game.slashes) if (!isBehind(sl.kind) && !isUnderfoot(sl.kind)) renderSlash(sl);
  renderPillars();

  renderParticles();
  for (const im of game.impacts) renderImpact(im);
  renderHitboxes();

  renderForegroundParallax(plateName, room, game.camX, game.time);
  renderMotes();
  renderPopups();
  ctx.restore();

  renderVignette(room, game.time);

  if (game.hurtVig > 0) {
    ctx.globalAlpha = game.hurtVig;
    ctx.fillStyle = hurtGrad;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
  }
  if (game.screenFlash > 0) {
    ctx.fillStyle = `rgba(255, 236, 214, ${game.screenFlash})`;
    ctx.fillRect(0, 0, W, H);
  }

  if (game.hero && ["play", "pause", "menu"].includes(game.mode)) renderHUD();

  renderAwakeningCutin();
  renderPartBreakBanner();
  renderBossIntroCinematic();

  // Smooth fade-in curtain when entering a room
  if (game.roomFade > 0 && game.mode === "play") {
    ctx.fillStyle = `rgba(7, 5, 12, ${(game.roomFade * 0.92).toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);
  }

  renderOverlay();
}

function renderAwakeningCutin() {
  const c = game.cutin;
  if (!c || c.timer <= 0 || game.mode !== "play") return;
  const cls = CLASSES[c.classId] || CLASSES.swordsman;
  const pal = cls.pillarPal || ["#7a0c34", "#ff2e5c", "#ff9ab4", "#fff5e6"];
  const p = 1 - c.timer / c.dur;
  const enter = Math.min(1, p / 0.14);
  const exit = p > 0.76 ? (p - 0.76) / 0.24 : 0;
  const easeIn = 1 - Math.pow(1 - enter, 3);
  const alpha = Math.max(0, Math.min(1, enter * 1.4) * (1 - exit));
  const slideX = Math.round((1 - easeIn) * -140 + exit * 90);
  const bandY = 76;
  const bandH = 62;

  ctx.save();
  ctx.globalAlpha = alpha;
  // Dark dramatic backdrop band + class-colored edge trim
  ctx.fillStyle = "rgba(8, 5, 14, 0.86)";
  ctx.fillRect(0, bandY, W, bandH);
  ctx.fillStyle = pal[0];
  ctx.globalAlpha = alpha * 0.65;
  ctx.fillRect(0, bandY + 4, W, bandH - 8);
  // Crisp horizontal speedlines (100% deterministic)
  ctx.globalAlpha = alpha * 0.55;
  for (let i = 0; i < 14; i++) {
    const sy = bandY + 5 + ((i * 19) % (bandH - 10));
    const speed = 380 + (i % 4) * 140;
    const len = 48 + (i % 5) * 28;
    const sx = ((Math.round(game.time * speed) + i * 97) % (W + len)) - len;
    ctx.fillStyle = i % 3 === 0 ? pal[3] : pal[2];
    ctx.fillRect(sx, sy, len, i % 3 === 0 ? 2 : 1);
  }
  // Top & bottom glowing neon trim
  ctx.globalAlpha = alpha;
  ctx.fillStyle = pal[2];
  ctx.fillRect(0, bandY, W, 2);
  ctx.fillRect(0, bandY + bandH - 2, W, 2);
  ctx.fillStyle = pal[3];
  ctx.fillRect(0, bandY + 2, W, 1);
  ctx.fillRect(0, bandY + bandH - 3, W, 1);

  // Clipped zoomed Hi-bit Hero portrait bust inside the cut-in strip (framed around head & upper torso)
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, bandY + 2, W, bandH - 4);
  ctx.clip();
  const grp = IMG[cls.sprites];
  const sp = (c.classId === "ranger" ? grp?.atk1 : grp?.idle0) || grp?.upper || grp?.idle0;
  if (sp) {
    const sc = 1.45;
    const dw = Math.round(sp.w * sc), dh = Math.round(sp.h * sc);
    const dx = Math.round(92 + slideX * 0.65 - sp.ax * sc);
    const dy = Math.round(bandY - 4);
    // Glowing ghost rim behind portrait
    ctx.globalAlpha = alpha * 0.55;
    ctx.drawImage(sp.gold, dx - 3, dy, dw, dh);
    ctx.globalAlpha = alpha;
    ctx.drawImage(sp.img, dx, dy, dw, dh);
  }
  ctx.restore();

  // Bold Awakening Skill Calligraphy
  const tx = Math.round(288 - slideX * 0.45);
  ctx.textAlign = "center";
  ctx.fillStyle = pal[2];
  ctx.font = uiFont(TEXT.small, true);
  ctx.fillText(`✦ ${c.sub} ✦`, tx, bandY + 19);

  ctx.font = uiFont(TEXT.title, true);
  ctx.lineWidth = 3;
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(10, 4, 14, 0.96)";
  ctx.strokeText(`${c.title}!!`, tx, bandY + 44);
  ctx.fillStyle = pal[3];
  ctx.fillText(`${c.title}!!`, tx, bandY + 44);
  ctx.textAlign = "left";
  ctx.restore();
}

function renderPartBreakBanner() {
  const pb = game.partBreak;
  if (!pb || pb.timer <= 0 || game.mode !== "play") return;
  const p = 1 - pb.timer / pb.dur;
  const enter = Math.min(1, (p + 0.03) / 0.08);
  const exit = p > 0.78 ? (p - 0.78) / 0.22 : 0;
  const ease = 1 - Math.pow(1 - enter, 3);
  const alpha = Math.max(0, Math.min(1, enter * 1.4) * (1 - exit));
  const bw = 228, bh = 44;
  const bx = Math.round((W - bw) / 2 + (1 - ease) * 70 - exit * 48);
  const by = 76;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = "rgba(10, 6, 16, 0.90)";
  ctx.fillRect(bx, by, bw, bh);
  ctx.fillStyle = pb.color || "#ffd347";
  ctx.fillRect(bx, by, bw, 1.5);
  ctx.fillRect(bx, by + bh - 1.5, bw, 1.5);
  ctx.fillRect(bx, by, 3, bh);
  ctx.fillRect(bx + bw - 3, by, 3, bh);

  ctx.textAlign = "center";
  const cx = bx + bw / 2;
  ctx.fillStyle = pb.color || "#ffd347";
  ctx.font = uiFont(TEXT.small, true);
  ctx.fillText("✦ 部位破坏 ✦", cx, by + 12);

  ctx.font = uiFont(TEXT.title, true);
  ctx.lineWidth = 2.4;
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(10, 4, 14, 0.96)";
  ctx.strokeText(pb.title, cx, by + 29);
  ctx.fillStyle = "#fff5d6";
  ctx.fillText(pb.title, cx, by + 29);

  if (pb.sub) {
    ctx.fillStyle = "#e2daf2";
    ctx.font = uiFont(TEXT.tiny, true);
    ctx.fillText(pb.sub, cx, by + 40);
  }
  ctx.textAlign = "left";
  ctx.restore();
}

function renderBossIntroCinematic() {
  const bi = game.bossIntro;
  if (!bi || bi.timer <= 0 || game.mode !== "play") return;
  const p = 1 - bi.timer / bi.dur;
  const barIn = Math.min(1, p / 0.12);
  const barOut = p > 0.80 ? (p - 0.80) / 0.20 : 0;
  const barH = Math.round(18 * barIn * (1 - barOut));
  const cardAlpha = Math.max(0, Math.min(1, (p - 0.06) / 0.14) * (1 - barOut));
  const isFrost = bi.area === 2;
  const accent = isFrost ? "#6ee7ff" : "#ff4757";
  const accentSoft = isFrost ? "#b8f4ff" : "#ffd347";

  ctx.save();
  // Cinematic letterbox bars
  if (barH > 0) {
    ctx.fillStyle = "rgba(6, 4, 10, 0.92)";
    ctx.fillRect(0, 0, W, barH);
    ctx.fillRect(0, H - barH, W, barH);
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.6 * (1 - barOut);
    ctx.fillRect(0, barH, W, 1);
    ctx.fillRect(0, H - barH - 1, W, 1);
  }
  // Dramatic Boss Title Plaque
  if (cardAlpha > 0) {
    ctx.globalAlpha = cardAlpha;
    const cy = 82;
    const ch = 64;
    ctx.fillStyle = "rgba(8, 5, 14, 0.84)";
    ctx.fillRect(0, cy, W, ch);
    ctx.fillStyle = accent;
    ctx.fillRect(0, cy, W, 1.5);
    ctx.fillRect(0, cy + ch - 1.5, W, 1.5);

    ctx.textAlign = "center";
    ctx.fillStyle = accent;
    ctx.font = uiFont(TEXT.small, true);
    ctx.fillText(game.progress?.abyss ? "深渊领主降临" : "领主降临", W / 2, cy + 16);

    ctx.font = uiFont(TEXT.title, true);
    ctx.lineWidth = 2.2;
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(10, 4, 12, 0.95)";
    ctx.strokeText(bi.name, W / 2, cy + 37);
    ctx.fillStyle = accentSoft;
    ctx.fillText(bi.name, W / 2, cy + 37);

    if (bi.quote) {
      ctx.fillStyle = "#e2daf0";
      ctx.font = uiFont(TEXT.body);
      ctx.fillText(bi.quote, W / 2, cy + 54);
    }
    ctx.textAlign = "left";
  }
  ctx.restore();
}
