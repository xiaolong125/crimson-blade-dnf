// Which sprites are needed when. The title waits for a handful, the rest follows in the background,
// and a room waits only if the player gets there before its sprites do.
import { CLASSES } from "./data/classes.js";
import { ROOMS } from "./data/rooms.js";
import { FOE_LOOKS, SPRITES } from "./data/sprites.js";
import { game } from "./state.js";

const heroSprites = (classId) => CLASSES[classId].sprites;
const plateOf = (room) => `scene/${room.plate ?? "plate"}`;
const looksOf = (type) => FOE_LOOKS[type] ?? [type];

const IDLE_FRAMES = ["idle0", "idle1", "idle2", "idle3", "idle4", "idle5"];
export const TITLE_SPRITES = [plateOf(ROOMS[0]), "props", ...Object.keys(CLASSES).flatMap((id) => IDLE_FRAMES.map((f) => `${heroSprites(id)}/${f}`))];

function roomSprites(room, waves = [room.waves, ...(room.waveVariants ?? [])].flat()) {
  return [plateOf(room), ...waves.flat().flatMap((foe) => looksOf(foe.type))];
}

// Everything the next frame may draw
export function spritesInUse() {
  if (game.mode === "title") return TITLE_SPRITES;
  return ["props", heroSprites(game.hero.classId), ...roomSprites(ROOMS[game.roomIdx], game.activeWaves),
    ...game.enemies.flatMap((e) => looksOf(e.type)), // named foes and summoned ones are not part of the waves
    ...(game.allies.length ? ["skeleton"] : [])];
}

// Everything, in the order a player of this class gets to see it
export function loadOrder(classId) {
  return [...new Set([heroSprites(classId), ...ROOMS.flatMap((room) => roomSprites(room)), ...Object.keys(SPRITES)])];
}
