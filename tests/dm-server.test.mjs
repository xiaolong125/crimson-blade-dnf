import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import http from "node:http";
import { test } from "node:test";
import { createDm, extractJson } from "../server/dm.mjs";

const KEY = "sk-very-secret-123", ENV = { AI_BASE_URL: "https://ai.example/v1", AI_API_KEY: KEY, AI_MODEL: "some-model" };
const post = (body, headers = { "content-type": "application/json" }) => new Request("http://x/api/dm", { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) });
const chat = (content) => new Response(JSON.stringify({ choices: [{ message: { content } }] }));

test("按 OpenAI 格式请求；地址写到 /v1 或写完整都行；额外参数会合并", async () => {
  for (const [base, extra] of [["https://ai.example/v1", ""], ["https://ai.example/v1/", ""], ["https://ai.example/v1/chat/completions", '{"temperature":1}']]) {
    let got; const handle = createDm({ ...ENV, AI_BASE_URL: base, AI_EXTRA: extra }, { fetch: async (url, o) => { got = { url, ...o }; return chat('{"say":"来了"}'); }, log: () => {} });
    const res = await handle(post({ kind: "clear" })); assert.deepEqual(await res.json(), { event: { say: "来了" } });
    assert.equal(got.url, "https://ai.example/v1/chat/completions"); assert.equal(got.headers.authorization, `Bearer ${KEY}`);
    const body = JSON.parse(got.body); assert.equal(body.model, "some-model"); assert.equal(body.messages.at(-1).content, '{"kind":"clear"}'); assert.equal(body.temperature, extra ? 1 : undefined);
  }
});

test("能从代码块、思考过程和废话里取出 JSON", () => {
  for (const t of ['{"say":"a"}', '```json\n{"say":"a"}\n```', '<think>{"no":1}</think>好的：{"say":"a"} 完毕']) assert.deepEqual(extractJson(t), { say: "a" });
  for (const t of ["", null, "没有", "{坏的}"]) assert.throws(() => extractJson(t));
});

test("出错时不泄漏密钥，返回可识别的失败", async () => {
  const logs = [];
  for (const send of [async () => new Response(`Incorrect API key: ${KEY}`, { status: 401 }), async () => { throw new Error(`connect ${KEY}`); }, async () => chat("胡说"), async () => new Response("<html>")]) {
    const res = await createDm(ENV, { fetch: send, log: (m) => logs.push(m) })(post({})); const text = await res.text();
    assert.equal(res.status, 502); assert.ok(!text.includes(KEY));
  }
  assert.equal(logs.length, 4); assert.ok(logs.every((l) => !l.includes(KEY))); assert.ok(logs[0].includes("401"));
});

test("成功的请求会留下记录：台词、手段、用量和次数", async () => {
  const logs = []; const send = async () => new Response(JSON.stringify({ choices: [{ message: { content: `{"say":"你好 ${KEY}","effect":{"type":"none"}}` } }], usage: { total_tokens: 321 } }));
  await createDm(ENV, { fetch: send, log: (m) => logs.push(m) })(post({ kind: "clear" }));
  assert.equal(logs.length, 1); for (const part of ["AI 成功", "clear", "321 tokens", "1/200", "你好 ***", '"none"']) assert.ok(logs[0].includes(part), part);
});

test("每日上限：失败也计数，第二天重置", async () => {
  let calls = 0, t = Date.UTC(2026, 0, 1); const handle = createDm({ ...ENV, AI_DAILY_LIMIT: "2" }, { fetch: async () => { calls++; if (calls === 1) throw new Error("x"); return chat('{"say":"a"}'); }, log: () => {}, now: () => t });
  const codes = []; for (let i = 0; i < 4; i++) codes.push((await handle(post({}))).status);
  assert.deepEqual(codes, [502, 200, 429, 429]); assert.equal(calls, 2);
  t += 864e5; assert.equal((await handle(post({}))).status, 200);
  assert.throws(() => createDm({ ...ENV, AI_DAILY_LIMIT: "很多" }));
});

test("拒绝不该处理的请求，且不会因此花钱", async () => {
  let calls = 0; const send = async () => { calls++; return chat("{}"); }, handle = createDm(ENV, { fetch: send });
  assert.equal((await handle(post("{}", { "content-type": "text/plain" }))).status, 415); // what another website could send without preflight
  assert.equal((await handle(post("x".repeat(9000)))).status, 413); assert.equal((await handle(post("{bad"))).status, 400);
  assert.equal((await handle(new Request("http://x/api/dm", { method: "DELETE" }))).status, 405);
  assert.equal((await createDm({}, { fetch: send })(post({}))).status, 503); assert.equal(calls, 0);
  assert.deepEqual(await (await handle(new Request("http://x/api/dm"))).json(), { ready: true });
});

test("本地服务：能玩、能走通 AI 接口、读不到 public 以外的文件", async () => {
  const ai = http.createServer((q, r) => { let b = ""; q.on("data", (d) => { b += d; }).on("end", () => { r.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ say: JSON.parse(b).model }) } }] })); }); });
  await new Promise((r) => ai.listen(0, "127.0.0.1", r));
  const port = 20000 + (process.pid % 20000);
  const srv = spawn(process.execPath, [new URL("../server/dev.mjs", import.meta.url).pathname], { env: { PATH: process.env.PATH, PORT: port, AI_BASE_URL: `http://127.0.0.1:${ai.address().port}/v1`, AI_API_KEY: KEY, AI_MODEL: "假模型" } });
  try {
    let out = ""; srv.stderr.on("data", (d) => { out += d; });
    await new Promise((r, j) => { srv.stdout.on("data", (d) => { out += d; if (out.includes("地下城主")) r(); }); srv.on("exit", () => j(new Error(out))); });
    assert.ok(!out.includes(KEY)); const at = `http://127.0.0.1:${port}`;
    const page = await fetch(at); assert.equal(page.status, 200); assert.match(page.headers.get("content-type"), /html/);
    assert.match((await fetch(`${at}/js/main.js`)).headers.get("content-type"), /javascript/);
    const res = await fetch(`${at}/api/dm`, { method: "POST", headers: { "content-type": "application/json" }, body: '{"kind":"arrive"}' });
    assert.deepEqual(await res.json(), { event: { say: "假模型" } });
    for (const path of ["/..%2f.env", "/..%2fpackage.json", "/%2e%2e%2fserver/dm.mjs", "/nope.js", "/js"]) assert.equal((await fetch(at + path)).status, 404, path);
  } finally { srv.kill(); ai.close(); }
});
