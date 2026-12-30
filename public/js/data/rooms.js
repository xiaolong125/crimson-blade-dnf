// `key` is what save files refer to, so it must stay stable even if rooms are added or reordered.
// Safe rooms have no enemies and hold a bonfire; `label` is the minimap letter.
// `plate` names the background in SPRITES.scene; without it the room uses the default dungeon plate.
// `weather` is an effect from WEATHER in scenery.js that fills the air: snow or embers.
export const ROOMS = [
  {
    key: "camp", label: "营", title: "营地", safe: true, area: 1,
    leftPortal: "frost_camp", leftLabel: "← 寒霜古墓",
    name: "余烬营地",
    sub: "在篝火旁按 F 休息、升级和更换装备",
    width: 480,
    tint: "rgba(70, 34, 10, 0.20)",
    torchColor: ["#ff7a24", "#ffc84a", "#fff4b8"],
    bonfire: { x: 236, z: 206 },
    props: [
      { kind: "dummy", x: 356, z: 212 },
    ],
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
    key: "altar", label: "祭", title: "祭坛", safe: true,
    name: "无光祭坛",
    sub: "前方是领主的殿堂",
    width: 480,
    tint: "rgba(18, 34, 86, 0.30)",
    torchColor: ["#3694ff", "#7ee0ff", "#e8fbff"],
    bonfire: { x: 236, z: 206 },
    props: [
      { kind: "dummy", x: 356, z: 212 },
    ],
    waves: [],
  },
  {
    key: "throne", label: "B", title: "STAGE 1-3", boss: true,
    name: "深渊领主殿",
    sub: "STAGE 1-3 · OBSIDIAN THRONE",
    bossName: "暗影牛头巨兽 · 巴尔萨泽",
    bossTitle: "OBSIDIAN MINOTAUR OVERLORD",
    bossQuote: "「踏入黑曜王座者，唯有鲜血与骸骨留存。」",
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

  // ========================
  // AREA 2: 寒霜古墓 (FROST CRYPT)
  // ========================
  {
    key: "frost_camp", label: "霜", title: "前哨", safe: true, area: 2, plate: "frost_plate", weather: "snow",
    leftPortal: "camp", leftLabel: "← 余烬营地",
    name: "极寒前哨",
    sub: "第二区域 · 寒霜古墓（左回营地 · 右入冰封长廊）",
    width: 480,
    tint: "rgba(10, 28, 62, 0.16)",
    torchColor: ["#3694ff", "#7ee0ff", "#e8fbff"],
    bonfire: { x: 236, z: 206 },
    props: [
      { kind: "dummy", x: 356, z: 212 },
    ],
    waves: [],
  },
  {
    key: "frost_hall", label: "1", title: "STAGE 2-1", area: 2, plate: "frost_plate", weather: "snow",
    name: "冰封长廊",
    sub: "STAGE 2-1 · FROZEN GALLERY",
    width: 780,
    tint: "rgba(10, 30, 68, 0.12)",
    torchColor: ["#3694ff", "#7ee0ff", "#e8fbff"],
    props: [
      { kind: "barrel", x: 190, z: 182 },
      { kind: "crate", x: 400, z: 236 },
      { kind: "barrel", x: 610, z: 184 },
    ],
    waves: [
      [
        { type: "frost_knight", x: 380, z: 196 },
        { type: "wraith", x: 495, z: 226 },
        { type: "wraith", x: 520, z: 186 },
      ],
      [
        { type: "frost_knight", x: 640, z: 218 },
        { type: "frost_knight", x: 270, z: 192 },
        { type: "wraith", x: 700, z: 188 },
        { type: "goblin", x: 670, z: 236 },
      ],
    ],
    waveVariants: [
      [
        [
          { type: "frost_knight", x: 380, z: 196 },
          { type: "wraith", x: 495, z: 226 },
          { type: "wraith", x: 520, z: 186 },
        ],
        [
          { type: "frost_knight", x: 640, z: 218 },
          { type: "frost_knight", x: 270, z: 192 },
          { type: "wraith", x: 700, z: 188 },
          { type: "goblin", x: 670, z: 236 },
        ],
      ],
      [
        [
          { type: "wraith", x: 440, z: 184 },
          { type: "frost_knight", x: 410, z: 228 },
          { type: "goblin", x: 470, z: 204 },
        ],
        [
          { type: "frost_knight", x: 660, z: 192 },
          { type: "wraith", x: 260, z: 226 },
          { type: "wraith", x: 710, z: 234 },
          { type: "skeleton", x: 620, z: 214 },
        ],
      ],
    ],
  },
  {
    key: "frost_vault", label: "2", title: "STAGE 2-2", area: 2, plate: "crypt",
    name: "霜骨密室",
    sub: "STAGE 2-2 · GLACIAL VAULT",
    width: 780,
    tint: "rgba(18, 22, 72, 0.18)",
    torchColor: ["#58b8ff", "#a4e8ff", "#ffffff"],
    props: [
      { kind: "crate", x: 205, z: 184 },
      { kind: "chest", x: 420, z: 182 },
      { kind: "barrel", x: 620, z: 234 },
    ],
    waves: [
      [
        { type: "frost_knight", x: 390, z: 192 },
        { type: "frost_knight", x: 465, z: 232 },
        { type: "wraith", x: 535, z: 196 },
        { type: "wraith", x: 560, z: 228 },
      ],
      [
        { type: "frost_knight", x: 655, z: 208, elite: true },
        { type: "wraith", x: 710, z: 184 },
        { type: "wraith", x: 260, z: 228 },
        { type: "frost_knight", x: 615, z: 234 },
      ],
    ],
    waveVariants: [
      [
        [
          { type: "frost_knight", x: 390, z: 192 },
          { type: "frost_knight", x: 465, z: 232 },
          { type: "wraith", x: 535, z: 196 },
          { type: "wraith", x: 560, z: 228 },
        ],
        [
          { type: "frost_knight", x: 655, z: 208, elite: true },
          { type: "wraith", x: 710, z: 184 },
          { type: "wraith", x: 260, z: 228 },
          { type: "frost_knight", x: 615, z: 234 },
        ],
      ],
      [
        [
          { type: "skeleton", x: 395, z: 200 },
          { type: "wraith", x: 485, z: 184 },
          { type: "wraith", x: 510, z: 234 },
          { type: "frost_knight", x: 540, z: 210 },
        ],
        [
          { type: "frost_knight", x: 660, z: 204, elite: true },
          { type: "skeleton", x: 615, z: 184 },
          { type: "wraith", x: 715, z: 232 },
          { type: "frost_knight", x: 265, z: 216 },
        ],
      ],
    ],
  },
  {
    key: "frost_altar", label: "祭", title: "寒祭", safe: true, area: 2, plate: "crypt", weather: "snow",
    name: "寒渊祭坛",
    sub: "前方是永冻霜骸领主的冰封王座",
    width: 480,
    tint: "rgba(12, 34, 82, 0.24)",
    torchColor: ["#3694ff", "#7ee0ff", "#e8fbff"],
    bonfire: { x: 236, z: 206 },
    props: [],
    waves: [],
  },
  {
    key: "frost_throne", label: "B", title: "STAGE 2-3", boss: true, area: 2, plate: "frost_plate", weather: "snow",
    name: "霜龙王座",
    sub: "STAGE 2-3 · THRONE OF PERMAFROST",
    bossName: "永冻霜骸领主 · 弗罗斯特",
    bossTitle: "ETERNAL FROST LICH OVERLORD",
    bossQuote: "「万物终将在永冻王座前归于无声的沉寂。」",
    width: 580,
    tint: "rgba(12, 24, 68, 0.20)",
    torchColor: ["#4aa3ff", "#b8f4ff", "#ffffff"],
    props: [
      { kind: "barrel", x: 110, z: 178 },
      { kind: "barrel", x: 480, z: 178 },
    ],
    waves: [
      [
        { type: "frost_boss", x: 440, z: 210 },
      ],
    ],
  },
];
