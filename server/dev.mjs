// Local server: static files from public/ plus the AI endpoint.
// Listens on this machine only unless HOST says otherwise: whoever can reach it can spend the AI quota.
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createDm } from "./dm.mjs";

const ROOT = fileURLToPath(new URL("../public/", import.meta.url));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".png": "image/png" };
const port = Number(process.env.PORT || 8080);
const host = process.env.HOST || "127.0.0.1";
const dm = createDm(process.env);

async function readBody(req) {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 100_000) break; // the handler rejects anything this long anyway
  }
  return body;
}

async function answer(req) {
  const { pathname } = new URL(req.url, "http://localhost");
  if (pathname === "/api/dm") {
    const body = req.method === "POST" ? await readBody(req) : undefined;
    return dm(new Request("http://localhost/api/dm", { method: req.method, headers: req.headers, body }));
  }
  const file = path.join(ROOT, decodeURIComponent(pathname === "/" ? "/index.html" : pathname));
  if (!file.startsWith(ROOT)) return new Response("Not found", { status: 404 });
  try {
    return new Response(await fs.readFile(file), { headers: { "content-type": TYPES[path.extname(file)] || "application/octet-stream", "cache-control": "no-cache" } });
  } catch (err) {
    if (err.code === "ENOENT" || err.code === "EISDIR") return new Response("Not found", { status: 404 });
    throw err;
  }
}

http.createServer(async (req, res) => {
  let r;
  try { r = await answer(req); } catch (err) { console.error(err); r = new Response("Server error", { status: 500 }); }
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
}).on("error", (err) => {
  console.error(err.code === "EADDRINUSE" ? `端口 ${port} 已被占用。先关掉旧的服务，或换个端口：PORT=8090 npm run dev` : err);
  process.exit(1);
}).listen(port, host, async () => {
  const { ready } = await (await dm(new Request("http://localhost/api/dm"))).json();
  console.log(`游戏地址：http://localhost:${port}`);
  if (host === "0.0.0.0") {
    const lan = Object.values(os.networkInterfaces()).flat().filter((a) => a.family === "IPv4" && !a.internal);
    for (const a of lan) console.log(`局域网地址：http://${a.address}:${port}`);
    console.log("同一网络的设备都能访问，并共用 AI 的每日次数");
  }
  console.log(ready ? `地下城主：已接入 AI（模型 ${process.env.AI_MODEL}）` : "地下城主：未配置 AI，使用预设事件。把 .env.example 复制为 .env 并填写后重启");
});
