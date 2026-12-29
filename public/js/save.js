// Persistence. One localStorage entry holds every class; the player's data is never silently discarded.
import { CLASSES } from "./data/classes.js";
import { newProgress, sanitizeProgress } from "./progress.js";
import { game } from "./state.js";

const KEY = "crimson-blade-save";
const VERSION = 1;
let save = null; // { version, current, chars: { classId: progress } }

function parse(text) {
  const raw = JSON.parse(text);
  if (!raw || typeof raw !== "object" || !raw.chars || typeof raw.chars !== "object") throw new Error("不是本游戏的存档");
  if (raw.version !== VERSION) throw new Error(`存档版本 ${raw.version} 无法识别`);
  const chars = {};
  for (const id in CLASSES) if (Object.hasOwn(raw.chars, id)) chars[id] = sanitizeProgress(id, raw.chars[id]);
  const current = Object.hasOwn(chars, raw.current) ? raw.current : Object.keys(chars)[0];
  if (!current) throw new Error("存档里没有可用角色");
  return { version: VERSION, current, chars };
}

function use(next) {
  save = next;
  game.progress = save.chars[save.current];
}
const blank = () => ({ version: VERSION, current: "swordsman", chars: { swordsman: newProgress("swordsman") } });

export function loadSave() {
  let text = null;
  try {
    text = localStorage.getItem(KEY);
    use(text ? parse(text) : blank());
  } catch (err) {
    use(blank());
    game.saveNotice = text === null ? "浏览器禁止存储，进度不会保存" : "存档无法读取，已另存备份并重新开始";
    // Keep the unreadable original: the next write to KEY would otherwise destroy it
    if (text !== null) {
      try { localStorage.setItem(`${KEY}-backup-${Date.now()}`, text); } catch { game.saveBlocked = true; }
    }
    console.warn("Save not loaded:", err);
  }
}

export function writeSave() {
  if (!save) return false; // nothing loaded yet (page closed while still loading)
  if (game.saveBlocked) return false; // backing up failed, so overwriting would lose the player's only copy
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
    return true;
  } catch (err) {
    if (!game.saveNotice) console.warn("Save failed:", err);
    game.saveNotice = "存档失败，进度可能丢失，请导出备份";
    return false;
  }
}

export const currentClassId = () => save?.current || "swordsman";
export const charProgress = (classId) => save?.chars?.[classId] || null;
export const hasCharProgress = (classId) => {
  const p = charProgress(classId);
  return !!p && (p.souls > 0 || p.clears > 0 || p.visited.length > 1 || Object.values(p.levels).some((n) => n > 0));
};

export function switchClass(classId) {
  if (!save || !Object.hasOwn(CLASSES, classId)) return false;
  if (!save.chars[classId]) save.chars[classId] = newProgress(classId);
  save.current = classId;
  use(save);
  writeSave();
  return true;
}

export const hasProgress = () => {
  const p = game.progress;
  return p.souls > 0 || p.clears > 0 || p.visited.length > 1 || Object.values(p.levels).some((n) => n > 0);
};
export const exportSave = () => JSON.stringify(save, null, 2);

// Throws with a readable reason and leaves the current save untouched when the text is not valid
export function importSave(text) {
  use(parse(text));
  game.saveBlocked = false;
  return writeSave();
}

export function resetCurrent() {
  save.chars[save.current] = newProgress(save.current);
  use(save);
  return writeSave();
}
