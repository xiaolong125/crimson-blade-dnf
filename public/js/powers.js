// Player skills in enemy hands. Every power winds up visibly first, so it can be read and dodged.
import { sfx } from "./audio.js";
import { ROOMS } from "./data/rooms.js";
import { SKILLS } from "./data/skills.js";
import { powerOf } from "./dm-events.js";
import { strikeFriends } from "./enemies.js";
import { addPopup, addShake, burstParticles, spawnShock, spawnSlash } from "./fx.js";
import { game } from "./state.js";
import { spawnEnemy } from "./world.js";

const near = (e, rx, rz) => (t) => Math.abs(t.x - e.x) <= rx && Math.abs(t.z - e.z) <= rz && t.h < 34;
const ahead = (e, len) => (t) => (t.x - e.x) * e.facing >= -16 && (t.x - e.x) * e.facing <= len && Math.abs(t.z - e.z) <= 20 && t.h < 34;
const lane = (e, dur) => ({ kind: "lane", dur, x0: e.x, dir: e.facing, z: e.z });

// wind: seconds of warning; cd: seconds between uses; range: how close the target must be;
// mark: telegraph on the floor; fire: the effect
const POWERS = {
  shadow_step: { wind: 0.45, cd: 6, range: 320, fire: (e, t) => {
    burstParticles(e.x, e.z, 26, 14, "#b48cff", 90, -60);
    e.x = Math.max(26, Math.min(ROOMS[game.roomIdx].width - 26, t.x - t.facing * 38));
    e.z = t.z;
    e.facing = t.x >= e.x ? 1 : -1;
    burstParticles(e.x, e.z, 26, 14, "#b48cff", 90, -60);
    e.aiCd = 0; // goes straight into its normal, still readable, swing
  } },
  whirl: { wind: 0.6, cd: 6, range: 90,
    mark: (e, t, dur) => ({ kind: "smash", dur, x: e.x, z: e.z, rx: 76, rz: 30 }),
    fire: (e) => { spawnShock(e.x, e.z, 80); sfx.slam(); strikeFriends(e, near(e, 76, 30), e.atk, e.x, 120, 0); } },
  thorn_burst: { wind: 0.65, cd: 6, range: 260,
    mark: (e, t, dur) => ({ kind: "smash", dur, x: t.x, z: t.z, rx: 40, rz: 22 }),
    fire: (e, t, tg) => {
      spawnShock(tg.x, tg.z, 48); sfx.slam();
      burstParticles(tg.x, tg.z, 8, 22, "#8fe08a", 120, 260);
      strikeFriends(e, near({ x: tg.x, z: tg.z }, 40, 22), e.atk, e.x, 60, 170);
    } },
  dash3: { wind: 0.5, cd: 5, range: 210, mark: (e, t, dur) => lane(e, dur), fire: (e) => {
    strikeFriends(e, ahead(e, 200), Math.round(e.atk * 1.1), e.x, 130, 0);
    for (let i = 0; i < 5; i++) burstParticles(e.x + e.facing * i * 38, e.z, 22, 5, SKILLS[e.power].color, 70);
    e.x += e.facing * 170;
    spawnSlash(e, "enemy"); sfx.swing(1.3);
  } },
  fire_wave: { wind: 0.65, cd: 6, range: 210, mark: (e, t, dur) => lane(e, dur), fire: (e) => {
    for (let i = 0; i < 6; i++) burstParticles(e.x + e.facing * i * 36, e.z, 14, 9, SKILLS[e.power].color, 110, 120);
    sfx.slam(); addShake(5);
    strikeFriends(e, ahead(e, 210), Math.round(e.atk * 1.2), e.x, 100, 0);
  } },
  stone_skin: { wind: 0.4, cd: 11, range: 200, fire: (e) => { e.stoneT = 3; burstParticles(e.x, e.z, 24, 18, "#ffcf40", 80); } },
  blood_oath: { wind: 0.4, cd: 12, range: 200, fire: (e) => { e.leechT = 6; burstParticles(e.x, e.z, 24, 18, "#ff2e4c", 80); } },
  summon_bones: { wind: 0.7, cd: 14, range: 400, fire: (e) => {
    const add = spawnEnemy({ type: "skeleton", x: e.x - e.facing * 40, z: e.z });
    add.hp = add.maxHp = 70;
    game.enemies.push(add);
    burstParticles(add.x, add.z, 20, 20, "#58d5ff", 90, -60);
  } },
};

// Returns true while the power has control of the enemy
export function updatePower(e, dt, target) {
  const w = POWERS[powerOf(e.power)];
  e.powerCd = Math.max(0, e.powerCd - dt);
  if (e.leechT > 0) e.leechT -= dt;
  if (e.stoneT > 0) e.stoneT -= dt;
  if (e.state === "cast") {
    if (e.stateTime >= w.wind) {
      const mark = e.telegraph;
      e.telegraph = null;
      e.superArmor = false;
      e.state = "idle"; e.stateTime = 0; e.aiCd = 0.5;
      w.fire(e, target, mark);
    }
    return true;
  }
  if (e.powerCd > 0 || e.h > 0 || (e.state !== "idle" && e.state !== "chase")) return false;
  const dx = target.x - e.x;
  if (Math.abs(dx) > w.range || (w.mark && Math.abs(target.z - e.z) > 40)) return false;
  Object.assign(e, { state: "cast", stateTime: 0, powerCd: w.cd, facing: dx >= 0 ? 1 : -1, superArmor: true, vx: 0, vz: 0 });
  e.telegraph = w.mark?.(e, target, w.wind) || null;
  addPopup(e.x, e.z - 92, SKILLS[e.power].name, "#ff9b42", 1);
  sfx.launch();
  return true;
}
