// `key` is what save files refer to, so it must stay stable even if rooms are added or reordered.
// Safe rooms have no enemies and hold a bonfire; `label` is the minimap letter.
// `plate` names the background in SPRITES.scene; without it the room uses the default dungeon plate.
// `weather` is an effect from WEATHER in scenery.js that fills the air: snow or embers.
export const ROOMS = [
  {
    key: "camp", label: "营", title: "营地", safe: true,
    name: "余烬营地",
    sub: "在篝火旁按 F 休息、升级和更换装备",
    width: 480,
    tint: "rgba(70, 34, 10, 0.20)",
    torchColor: ["#ff7a24", "#ffc84a", "#fff4b8"],
    bonfire: { x: 236, z: 206 },
    props: [],
    waves: [],
  },
  {
    key: "corridor", label: "1", title: "STAGE 1-1",
    name: "幽暗石廊",
    sub: "STAGE 1-1 · SHADOW CORRIDOR",
    width: 760,
    tint: null,
    torchColor: ["#ff7a24", "#ffc84a", "#fff4b8"],
    props: [
      { kind: "barrel", x: 185, z: 180 },
      { kind: "crate", x: 375, z: 236 },
      { kind: "barrel", x: 560, z: 184 },
      { kind: "crate", x: 645, z: 230 },
    ],
    waves: [
      [
        { type: "goblin", x: 360, z: 188 },
        { type: "goblin", x: 430, z: 226 },
        { type: "goblin", x: 470, z: 196 },
      ],
      [
        { type: "goblin", x: 640, z: 186 },
        { type: "skeleton", x: 685, z: 215 },
        { type: "goblin", x: 250, z: 232 },
        { type: "skeleton", x: 710, z: 238 },
      ],
    ],
  },
  {
    key: "sanctum", label: "2", title: "STAGE 1-2",
    name: "祭坛前厅",
    sub: "STAGE 1-2 · SANCTUM ANTECHAMBER",
    width: 760,
    tint: "rgba(18, 34, 86, 0.24)",
    torchColor: ["#3694ff", "#7ee0ff", "#e8fbff"],
    props: [
      { kind: "crate", x: 210, z: 184 },
      { kind: "chest", x: 410, z: 182 },
      { kind: "barrel", x: 590, z: 234 },
    ],
    waves: [
      [
        { type: "skeleton", x: 390, z: 190 },
        { type: "goblin", x: 440, z: 232 },
        { type: "goblin", x: 485, z: 202 },
        { type: "skeleton", x: 520, z: 228 },
      ],
      [
        { type: "skeleton", x: 650, z: 192, elite: true },
        { type: "skeleton", x: 690, z: 234 },
        { type: "goblin", x: 280, z: 212 },
        { type: "goblin", x: 610, z: 220 },
      ],
    ],
  },
  {
    key: "crypt", label: "3", title: "STAGE 1-3",
    name: "冰封墓穴",
    sub: "STAGE 1-3 · FROZEN CRYPT",
    width: 760,
    plate: "crypt", weather: "snow",
    tint: null,
    torchColor: ["#1fa6c8", "#6fe6f2", "#eaffff"],
    props: [
      { kind: "barrel", x: 200, z: 182 },
      { kind: "crate", x: 455, z: 236 },
      { kind: "barrel", x: 620, z: 184 },
    ],
    waves: [
      [
        { type: "skeleton", x: 380, z: 188 },
        { type: "skeleton", x: 440, z: 234 },
        { type: "goblin", x: 480, z: 208 },
        { type: "goblin", x: 530, z: 192 },
      ],
      [
        { type: "skeleton", x: 660, z: 210, elite: true },
        { type: "skeleton", x: 700, z: 186 },
        { type: "skeleton", x: 260, z: 230 },
        { type: "goblin", x: 620, z: 236 },
      ],
    ],
  },
  {
    key: "altar", label: "祭", title: "祭坛", safe: true,
    name: "无光祭坛",
    sub: "前方是领主的殿堂",
    width: 480,
    tint: "rgba(18, 34, 86, 0.30)",
    torchColor: ["#3694ff", "#7ee0ff", "#e8fbff"],
    bonfire: { x: 236, z: 206 },
    props: [],
    waves: [],
  },
  {
    key: "throne", label: "B", title: "STAGE 1-4", boss: true,
    name: "深渊领主殿",
    sub: "STAGE 1-4 · OBSIDIAN THRONE",
    width: 560,
    tint: "rgba(92, 12, 22, 0.22)", weather: "embers",
    torchColor: ["#e62e3d", "#ff8c38", "#fff0a8"],
    props: [
      { kind: "barrel", x: 110, z: 178 },
      { kind: "barrel", x: 465, z: 178 },
    ],
    waves: [
      [
        { type: "boss", x: 425, z: 210 },
      ],
    ],
  },
];
