import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { env, fresh, game, render, world } from "./harness.mjs";
import { ROOMS } from "../public/js/data/rooms.js";
import { SPRITES } from "../public/js/data/sprites.js";
import { SCENERY } from "../public/js/scenery.js";

test("每个房间的背景都已登记，图片正好是 480x270，并且有会动的元素", () => {
  for (const r of ROOMS) assert.ok(SPRITES.scene[r.plate ?? "plate"], `${r.key} 的背景没有登记`);
  for (const [name, meta] of Object.entries(SPRITES.scene)) {
    const png = fs.readFileSync(new URL(`../public/assets/scene/${name}.png`, import.meta.url));
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [480, 270], name);
    assert.deepEqual([meta.w, meta.h], [480, 270], name);
    assert.ok(Object.keys(SCENERY[name] ?? {}).length, `${name} 没有会动的元素`);
  }
});

test("场景动画不消耗随机数，镜头移到哪里都能画", () => {
  fresh();
  ROOMS.forEach((r, i) => {
    world.loadRoom(i);
    const { randCount } = env;
    for (let k = 0; k < 40; k++) { game.time += 0.37; game.camX = ((r.width - 480) * k) / 39; render(); }
    assert.equal(env.randCount, randCount, r.key);
  });
});
