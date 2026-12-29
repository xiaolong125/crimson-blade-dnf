import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { env } from "./harness.mjs";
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
