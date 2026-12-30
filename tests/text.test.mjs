// What the player reads: one language, one name per thing, one font and a fixed set of sizes.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { fresh, game, render, step, world } from "./harness.mjs";
import { CLASSES } from "../public/js/data/classes.js";
import { ROOMS } from "../public/js/data/rooms.js";
import { FONT_UI, TEXT, ctx, uiFont } from "../public/js/screen.js";

const KEYS = new Set(["WASD", "Enter", "Esc", "Tab"]);
const RANKS = new Set(["SSS", "SS"]);
const foreign = (text) => (text.match(/[A-Za-z]{2,}/g) || []).filter((w) => !KEYS.has(w) && !RANKS.has(w));

test("文字：每个画面都用中文，只有按键名和评级例外，字体字号统一", () => {
  const seen = new Map(), sizes = new Set(Object.values(TEXT).flatMap((s) => [uiFont(s), uiFont(s, true)]));
  const { fillText } = ctx;
  ctx.fillText = (text) => seen.set(text, ctx.font);
  try {
    for (const classId of Object.keys(CLASSES)) {
      fresh({ classId });
      game.mode = "title"; render();
      for (let i = 0; i < ROOMS.length; i++) {
        world.startRun(); world.loadRoom(i); game.lastTarget = game.enemies[0]; game.lastTargetTimer = 4; game.popups = []; step(20); render();
      }
      for (const combo of [2, 8, 15, 25]) { game.combo = combo; game.comboTimer = 2; game.comboPop = 0; render(); }
      world.loadRoom(1); game.enemies = []; game.activeWaves = [[]]; step(2, render);
      game.lastDeath = { lost: 10, dropped: 20, bet: "" };
      for (const mode of ["pause", "gameover", "victory"]) { game.mode = mode; game.roomIdx = 4; render(); }
    }
  } finally { ctx.fillText = fillText; }
  assert.ok(seen.has("领主降临") && seen.has("前进 →") && seen.has("已暂停") && seen.has("无双!"), [...seen.keys()].join(" | "));
  for (const [text, font] of seen) {
    assert.deepEqual(foreign(text), [], text);
    if (!/^\d+$/.test(text)) assert.ok(sizes.has(font), `${text} 用了 ${font}`); // the combo number grows as it pops
  }
});

test("文字：飘字、横幅和菜单里没有英文单词", () => {
  const dir = new URL("../public/js/", import.meta.url), bad = [];
  for (const file of fs.readdirSync(dir, { recursive: true }).filter((f) => f.endsWith(".js"))) {
    for (const line of fs.readFileSync(new URL(file, dir), "utf8").split("\n")) {
      if (!/addPopup\(|"popup"|bannerText =|bannerSub =|html: |act: |return .*[\u4e00-\u9fff]/.test(line)) continue;
      let plain = line, before; // drops the code inside templates, innermost first
      do { before = plain; plain = plain.replace(/\$\{[^{}]*\}/g, ""); } while (plain !== before);
      for (const [quoted] of plain.matchAll(/"[^"]*"|`[^`]*`/g)) {
        const text = quoted.replace(/<[^>]*>/g, "");
        if (/[\u4e00-\u9fff!]/.test(text) && foreign(text).length) bad.push(`${file}: ${text}`);
      }
    }
  }
  assert.deepEqual(bad, []);
});

test("文字：网页和画布同一套字体，只有地下城主用像素字体", () => {
  const css = fs.readFileSync(new URL("../public/index.html", import.meta.url), "utf8").match(/<style>([\s\S]*)<\/style>/)[1].replace(/@font-face \{[^}]*\}/, "");
  const families = [...css.matchAll(/([^{}]+)\{[^}]*font-family:\s*([^;}]+)/g)].map(([, selector, family]) => [selector.replace(/\/\*[\s\S]*?\*\//g, "").trim(), family.trim()]);
  const own = families.filter(([, family]) => family !== "inherit");
  assert.deepEqual(own.map(([selector]) => selector), ["html, body", "#dm, #dm .btn"]);
  assert.equal(own[0][1], FONT_UI);
  assert.ok(own[1][1].startsWith('"Fusion Pixel"'));
  // Browsers give key caps a monospace font of their own unless told otherwise
  assert.ok(families.some(([selector, family]) => selector === "kbd" && family === "inherit"));
});
