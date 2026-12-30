import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { env, fresh, game, roomIndex, world } from "./harness.mjs";
import { IMG, spriteProgress } from "../public/js/assets.js";
import { CLASSES } from "../public/js/data/classes.js";
import { ROOMS } from "../public/js/data/rooms.js";
import { SPRITES } from "../public/js/data/sprites.js";
import { TITLE_SPRITES, loadOrder, spritesInUse } from "../public/js/preload.js";
import { render } from "../public/js/render.js";
import { drawLoading, drawLoadingFade, failLoading, setProgress } from "../public/js/loading.js";

test("加载画面只依赖几个小文件，能抢在游戏代码之前出现", () => {
  const seen = new Set(), visit = (name) => {
    if (seen.has(name)) return;
    seen.add(name);
    for (const [, dep] of fs.readFileSync(new URL(`../public/js/${name}`, import.meta.url), "utf8").matchAll(/from "\.\/(.+?)"/g)) visit(dep);
  };
  visit("loading.js");
  assert.deepEqual([...seen].sort(), ["config.js", "loading.js", "pixels.js", "scenery.js", "screen.js"]);
  const html = fs.readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  for (const f of seen) assert.ok(html.includes(`<link rel="modulepreload" href="js/${f}" />`), `${f} 没有预加载`);
  assert.ok(html.indexOf('src="js/loading.js"') < html.indexOf('src="js/main.js"'));
});

test("加载画面在各个阶段都能画，不消耗随机数", () => {
  const { randCount } = env;
  for (const step of [() => setProgress(0, 0), () => setProgress(3, 10), () => setProgress(10, 10), failLoading]) {
    step();
    for (let ts = 0; ts < 20000; ts += 777) { drawLoading(ts); drawLoadingFade(ts); }
  }
  assert.equal(env.randCount, randCount);
});

test("所有模块都写进了 index.html 的预加载列表", () => {
  const js = new URL("../public/js/", import.meta.url), html = fs.readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  const files = fs.readdirSync(js, { recursive: true }).filter((f) => f.endsWith(".js")).map((f) => `js/${f}`).sort();
  assert.deepEqual([...html.matchAll(/<link rel="modulepreload" href="(.+?)"/g)].map((m) => m[1]).sort(), files);
});

// Records which sprites a frame reads, as "group/name"
function spritesDrawn(draw) {
  const seen = new Set(), real = { ...IMG };
  for (const grp in real) IMG[grp] = new Proxy(real[grp], { get: (t, name) => { seen.add(`${grp}/${String(name)}`); return t[name]; } });
  try { draw(); } finally { Object.assign(IMG, real); }
  return seen;
}
const names = (keys) => new Set(keys.flatMap((k) => k.includes("/") ? [k] : Object.keys(SPRITES[k]).map((n) => `${k}/${n}`)));

test("进菜单只等标题要用的图，进房间前会等齐房间要用的图", () => {
  const title = names(TITLE_SPRITES), all = names(Object.keys(SPRITES));
  assert.ok(title.size < all.size / 5, `标题要等 ${title.size} 张`);
  for (const classId of Object.keys(CLASSES)) {
    fresh({ classId });
    world.openCharacterSelect();
    for (const id of spritesDrawn(() => { for (let i = 0; i < 40; i++) { world.tick(1 / 60); render(); } })) assert.ok(title.has(id), `标题用到了没等的 ${id}`);
    for (const room of ROOMS) {
      fresh({ classId });
      world.loadRoom(roomIndex(room.key));
      const waited = names(spritesInUse());
      for (const type of ["goblin", "skeleton"]) game.enemies.push(world.spawnEnemy({ type, x: 300, z: 200 })); // sent by the dungeon master
      for (const id of names(spritesInUse())) waited.add(id);
      for (const id of spritesDrawn(render)) assert.ok(waited.has(id), `${room.key} 用到了没等的 ${id}`);
    }
    assert.deepEqual([...names(loadOrder(classId))].sort(), [...all].sort(), "后台要把所有图都下完");
  }
});

test("进度按图片张数算，重复的只算一次", () => {
  assert.deepEqual(spriteProgress(["goblin", "goblin/idle", "goblin"]), { done: Object.keys(SPRITES.goblin).length, total: Object.keys(SPRITES.goblin).length });
});
