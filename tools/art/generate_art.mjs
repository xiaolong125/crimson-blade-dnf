// Ask an OpenAI-compatible image API for game art in the style of the existing art.
//
// Usage: node --env-file=.env tools/art/generate_art.mjs KIND OUT.png "description"
//   repaint  same layout as the dungeon plate, new materials and mood
//   scene    a new layout that keeps only the camera, the floor line and the art style
//   mob      a sheet of 4 poses: idle, step, wind-up, attack
//   boss     a sheet of 4 poses: idle, roar, rush, smash
// Reads AI_BASE_URL and AI_API_KEY; AI_IMAGE_MODEL is optional. Every run is one paid image, so it never retries.
// Shrink a scene with fit_scene.py. Enemy sheets still have to be cut into sprites by hand.
import fs from "node:fs/promises";

const PLATE = "../../public/assets/scene/plate.png", FOES = "style-foes.png";
const STYLE = "Same art style as the reference: crisp hi-bit pixel art, large visible square pixels, limited palette, dark outlines, no blur, no smooth gradients.";
const SCENE_RULES = `${STYLE}
The floor starts at 63% of the image height, seen from the same slightly raised camera. It stays a flat, uncluttered walkable surface down to the bottom edge.
Darker and less saturated than typical characters, so sprites in front stay readable.
The left and right edges must continue into each other, because the image is tiled horizontally.
Flames, sparks, smoke, falling liquid and floating particles are animated separately by the game: paint every torch, candle, brazier and lantern unlit and empty.
No characters, creatures, text, UI, border or watermark.`;
const sheet = (poses) => `Exactly four full-body poses of the same character in one horizontal row, in this order: ${poses}.
Every pose faces right, has the same scale and stands on the same ground line. Wide empty gaps between poses; nothing overlaps or touches the image edge.
${STYLE} Light from the upper left. The reference only shows the style, do not copy its characters.
The background is one flat solid magenta (#FF00FF) everywhere, with no shadow, ground, glow, text or frame. No magenta or pink on the character.`;
const KINDS = {
  repaint: { ref: PLATE, prompt: (d) => `Repaint this 2D side-scrolling action game background as a new location: ${d}
Keep the exact composition of the reference: the four pillars at the same horizontal positions, one wall sconce at the same spot on each pillar and three openings between them.
${SCENE_RULES}` },
  scene: { ref: PLATE, prompt: (d) => `Paint a new background for the same 2D side-scrolling action game: ${d}
Use a clearly different composition and silhouette from the reference, not a row of identical pillars and arches.
${SCENE_RULES}` },
  mob: { ref: FOES, prompt: (d) => `Sprite sheet of an enemy for a 2D side-scrolling action game: ${d}
${sheet("relaxed idle stance; mid-step walking; wind-up with the attack drawn back; the attack at full extension")}` },
  boss: { ref: FOES, prompt: (d) => `Sprite sheet of a huge boss for a 2D side-scrolling action game: ${d}
${sheet("imposing idle stance; roaring with the weapon raised; charging forward, leaning low; weapon smashed down onto the ground in front")}` },
};

const [kind, out, description] = process.argv.slice(2);
const { AI_BASE_URL, AI_API_KEY, AI_IMAGE_MODEL = "gpt-image-2.6-sunburst" } = process.env;
if (!Object.hasOwn(KINDS, kind ?? "") || !out || !description) throw new Error(`用法：node --env-file=.env tools/art/generate_art.mjs ${Object.keys(KINDS).join("|")} OUT.png "描述"`);
if (!AI_BASE_URL || !AI_API_KEY) throw new Error("缺少 AI_BASE_URL 或 AI_API_KEY");

const { ref, prompt } = KINDS[kind];
const form = new FormData();
form.set("model", AI_IMAGE_MODEL);
form.set("prompt", prompt(description));
form.set("size", "1536x864"); // 16:9 like the 480x270 plate
form.set("quality", "high");
form.set("image", new Blob([await fs.readFile(new URL(ref, import.meta.url))], { type: "image/png" }), "reference.png");

const res = await fetch(`${AI_BASE_URL.trim().replace(/\/+$/, "")}/images/edits`, {
  method: "POST", headers: { authorization: `Bearer ${AI_API_KEY}` }, body: form, signal: AbortSignal.timeout(300_000),
});
const text = await res.text();
if (!res.ok) throw new Error(`出图失败 ${res.status}：${text.slice(0, 500)}`);
const { data } = JSON.parse(text);
if (!data?.[0]?.b64_json) throw new Error(`接口没有返回图片：${text.slice(0, 500)}`);
await fs.writeFile(out, Buffer.from(data[0].b64_json, "base64"));
console.log(`${out}（${AI_IMAGE_MODEL}）`);
