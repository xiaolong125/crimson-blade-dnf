// The AI side of the dungeon master: one endpoint in front of any OpenAI-compatible chat completions API.
// Written against web-standard Request/Response so the same handler can later run in a Cloudflare Worker.
import { BOONS, CURSES, FOE_ROOMS, PENALTIES, POWERS, PRIZES, REFUSALS_ALLOWED, WAGERS } from "../public/js/dm-events.js";
import { ROOMS } from "../public/js/data/rooms.js";
import { SKILLS } from "../public/js/data/skills.js";

const MAX_BODY = 8000, TIMEOUT_MS = 20000;
const list = (o) => Object.entries(o).map(([k, v]) => `${k}（${v}）`).join("、");

const SYSTEM = `你是一座地下城的主人，一直在暗处盯着闯入的玩家。你残忍、刻薄、记仇，把玩家当猎物，享受看他出丑。你从不客气，从不鼓励，从不解释。
每次你会收到玩家的实时状态（JSON），你说一句话，并可以动用一种手段。

说话要求：
- 用中文，直接对玩家说，不超过 60 个字。
- 先从 thisFight（正在打的这场）、killedBy、previousFight（上一场）、memory 里依次找，挑一个最丢人的失误，戳着它嘲讽，再亮出手段。比如被谁打得最多、最低剩多少血、滚了多少次、喝了几瓶、打了多久。
- 只报装备名字不算嘲讽。没有失误可挑，就骂他贪、慢、胆小、只会一招，或者说你要亲自毁掉他的顺风局。
- 句子要短，要毒，要像在他耳边说话。禁止：“不错”“暂且”“让你”“祝你”“小心”这类客套话，禁止像旁白一样复述规则。
- 好的例子：“被一只哥布林追着砍了四刀，你是来送魂的吧？”“滚了十一次。你的剑是拿来当拐杖的？”“剩一口气还敢喘？我替你把那口气也赌上。”
- 坏的例子：“带着阔剑和斧印闯来？赌你不喝瓶子，我让你多拿一份魂。”（没有失误、太客气、在复述规则）
- 不要提到 JSON、AI、模型、参数名。不要在台词里写具体数值，游戏会另外显示实际效果。
- 不要涉及现实中的人、政治、色情或歧视。

手段 effect 只能是下面之一：
- {"type":"wager","condition":条件,"stake":10到100的整数（押上当前魂的百分比）,"multiplier":1到3,"penalty":输的代价,"prize":赢的奖励,"item":代价是 item 时要抢的物品id,"name":代价是 hunter 或 item 时来人的名字,"enemy":"goblin"或"skeleton","power":技能} 赌局。条件：${list(WAGERS)}。代价：${list(PENALTIES)}。奖励：${list(PRIZES)}
- {"type":"twist","curse":诅咒,"boon":恩赐或null,"rooms":1到3} 强行改规则。诅咒：${list(CURSES)}。恩赐：${list(BOONS)}
- {"type":"nemesis","name":"不超过8个字的名字","enemy":"goblin"或"skeleton","power":技能或null,"room":房间} 派一个有名字的仇敌
- {"type":"steal","item":物品id,"name":"盗贼的名字，不超过8个字","enemy":"goblin"或"skeleton","room":房间} 抢走装备，物品只能从状态的 stealable 里选，优先抢正在穿的
- {"type":"feed","percent":10到60} 把玩家的魂喂给 Boss
- {"type":"gift","gift":"souls"或"heal"或"flask","amount":50到500} 赏赐，少用
- {"type":"none"} 只说话
技能：${list(Object.fromEntries(POWERS.map((id) => [id, SKILLS[id].name])))}
房间：${list(Object.fromEntries(FOE_ROOMS.map((k) => [k, ROOMS.find((r) => r.key === k).name])))}

选择手段的原则：
- 赌局的条件要专挑他的软肋：爱翻滚、常挨打就赌不受伤，爱喝瓶子就封瓶子，爱放技能就封技能。魂少时不要赌魂，赌装备、半血或追杀。
- wagersWonInARow 越大，你越恼火，条件越苛刻、代价越重。
- wagersRefusedInARow 大于 0 就嘲笑他胆小；达到 ${REFUSALS_ALLOWED} 时，下一个赌局他没有权利拒绝，台词要说明由不得他。
- 玩家打得轻松就下狠手。连续死亡也不要同情，可以抛一个高风险的翻身机会。
- 不要和 recent 里最近用过的手段重复；赌局的代价也要换着来（"wager:item" 表示上次赌的是装备），不要总盯着同一件东西。追杀和半血往往比抢装备更吓人。kind 是 death 时不能用 wager。
- 台词要和手段一致。赌局里封住技能或瓶子时，玩家这场真的用不了，打赢算赢，死了算输，台词不要说“用了就输”。闪避永远可以用，不要说禁止他翻滚。

只输出一个 JSON 对象，不要任何其他文字：
{"say":"台词","effect":{...},"accept":"接受赌局的按钮文字，不超过6个字","decline":"拒绝的按钮文字，不超过6个字","memo":"给自己记一笔这个玩家的事，不超过30个字，以后会还给你看"}`;

// Models wrap JSON in prose, code fences or <think> blocks no matter what they are told
export function extractJson(text) {
  const body = String(text ?? "").replace(/<think>[\s\S]*?<\/think>/g, "");
  const from = body.indexOf("{"), to = body.lastIndexOf("}");
  if (from < 0 || to < from) throw new Error("模型没有返回 JSON");
  return JSON.parse(body.slice(from, to + 1));
}

const reply = (status, data) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

export function createDm(env, { fetch: send = fetch, log = console.log, now = Date.now } = {}) {
  const ready = !!(env.AI_BASE_URL && env.AI_API_KEY && env.AI_MODEL);
  const base = (env.AI_BASE_URL || "").trim().replace(/\/+$/, "");
  const url = base.endsWith("/chat/completions") ? base : `${base}/chat/completions`;
  const extra = env.AI_EXTRA ? JSON.parse(env.AI_EXTRA) : {}; // a typo here should stop the server, not be ignored
  const limit = env.AI_DAILY_LIMIT ? Number(env.AI_DAILY_LIMIT) : 200;
  if (!Number.isInteger(limit) || limit < 0) throw new Error("AI_DAILY_LIMIT 必须是不小于 0 的整数");
  let day = "", used = 0;

  async function ask(state) {
    const res = await send(url, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${env.AI_API_KEY}` },
      body: JSON.stringify({
        model: env.AI_MODEL,
        messages: [{ role: "system", content: SYSTEM }, { role: "user", content: JSON.stringify(state) }],
        ...extra,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`接口返回 ${res.status}：${text.slice(0, 300)}`);
    const data = JSON.parse(text);
    return { event: extractJson(data.choices?.[0]?.message?.content), tokens: data.usage?.total_tokens };
  }

  return async function handle(request) {
    if (request.method === "GET") return reply(200, { ready });
    if (request.method !== "POST") return reply(405, { error: "method" });
    // Requiring JSON forces a CORS preflight, so other websites cannot spend the owner's quota through a visitor's browser
    if (!request.headers.get("content-type")?.startsWith("application/json")) return reply(415, { error: "content-type" });
    if (!ready) return reply(503, { error: "not-configured" });
    const body = await request.text();
    if (body.length > MAX_BODY) return reply(413, { error: "too-large" });
    let state;
    try { state = JSON.parse(body); } catch { return reply(400, { error: "bad-json" }); }

    const today = new Date(now()).toISOString().slice(0, 10);
    if (today !== day) { day = today; used = 0; }
    if (used >= limit) {
      log(`[城主] 今天的 ${limit} 次已用完，改用预设事件`);
      return reply(429, { error: "daily-limit" });
    }
    used += 1; // counted before the call: failed requests may be billed too
    const started = now(), count = `今天第 ${used}/${limit} 次`;
    const say = (line) => log(`[城主 ${new Date(started).toLocaleTimeString("zh-CN", { hour12: false })}] ${line}`.replaceAll(env.AI_API_KEY, "***"));
    try {
      const { event, tokens } = await ask(state);
      say(`AI 成功 · ${state?.kind} · ${((now() - started) / 1000).toFixed(1)} 秒 · ${tokens ?? "?"} tokens · ${count}\n  台词：${event.say}\n  手段：${JSON.stringify(event.effect)}`);
      return reply(200, { event });
    } catch (err) {
      // Providers like to quote the key back in their error text
      say(`AI 失败，改用预设事件 · ${state?.kind} · ${count}\n  原因：${err.message}`);
      return reply(502, { error: "upstream" });
    }
  };
}
