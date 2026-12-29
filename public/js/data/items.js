// Equipment. `mods` keys are the ones listed in NO_MODS (equipment.js); fractions are bonuses (0.15 = +15%).

export const RARITY = {
  common: { name: "普通", color: "#c9c2d6" },
  rare: { name: "稀有", color: "#58b8ff" },
  epic: { name: "史诗", color: "#ffcf40" },
};

export const WEAPONS = {
  // 赤鬼刃客
  rusty_greatsword: { name: "锈铁阔剑", rarity: "common", classId: "swordsman", atk: 0, skill: "slam", desc: "攻守均衡的旧剑" },
  gale_rapier: { name: "疾风细剑", rarity: "rare", classId: "swordsman", atk: -2, skill: "dash3", desc: "攻击略低，换来高速突进" },
  crimson_sword: { name: "赤炎魔剑", rarity: "epic", classId: "swordsman", atk: 5, skill: "fire_wave", extraPillars: 2, desc: "觉醒额外召出 2 根剑柱" },
  // 雷鸣拳皇
  brass_gauntlets: { name: "黄铜重拳套", rarity: "common", classId: "striker", atk: 0, skill: "str_inch", desc: "刚猛破防的霸体寸拳" },
  cyclone_greaves: { name: "疾风战胫", rarity: "rare", classId: "striker", atk: -1, skill: "str_kick", desc: "高速腾空连环飞踢穿怪" },
  thunder_gloves: { name: "雷帝破极拳套", rarity: "epic", classId: "striker", atk: 5, skill: "str_bolt", extraPillars: 2, desc: "觉醒额外召出 2 道雷柱" },
  // 绯影枪侠
  twin_revolvers: { name: "银管双轮", rarity: "common", classId: "ranger", atk: 0, skill: "rng_pierce", desc: "跪姿三连高伤穿甲狙击" },
  wild_pistols: { name: "绯影连发枪", rarity: "rare", classId: "ranger", atk: -1, skill: "rng_wild", desc: "霸体移动同时前后倾泻弹幕" },
  crimson_revolver: { name: "死亡左轮", rarity: "epic", classId: "ranger", atk: 5, skill: "rng_fan", haste: { move: 0.25, fire: 0.35 }, desc: "炽炎灼烧弹幕，觉醒后的加速更强" },
  // 星辉魔女（法师）
  apprentice_staff: { name: "学徒法杖", rarity: "common", classId: "mage", atk: 0, skill: "mag_fireball", desc: "蓄力发射命中范围爆炸的炽炎火球" },
  frost_staff: { name: "霜晶法杖", rarity: "rare", classId: "mage", atk: -1, skill: "mag_frost_ring", desc: "以自身为中心展开极寒冰环控场减速" },
  thunder_grimoire: { name: "雷枢魔典", rarity: "epic", classId: "mage", atk: 5, skill: "mag_chain_lightning", extraPillars: 2, desc: "召唤最多跳跃 4 目标的连锁闪电，觉醒多召 2 颗陨星" },
};

export const RELICS = {
  whirl_axe: { name: "旋风斧印", rarity: "common", skill: "whirl" },
  bone_horn: { name: "骸骨号角", rarity: "rare", skill: "summon_bones" },
  thorn_seed: { name: "荆棘种子", rarity: "common", skill: "thorn_burst" },
  blood_grail: { name: "血誓圣杯", rarity: "rare", skill: "blood_oath" },
  shadow_cloak: { name: "暗影披风", rarity: "rare", skill: "shadow_step" },
  stone_heart: { name: "石像之心", rarity: "common", skill: "stone_skin" },
};

export const ARMORS = {
  leather_vest: { name: "皮甲", rarity: "common", mods: { staRegen: 0.2 }, desc: "体力恢复速度 +20%" },
  knight_plate: { name: "骑士甲", rarity: "rare", mods: { hp: 0.25, dodgeCost: 5 }, desc: "生命上限 +25%，但闪避多耗 5 点体力" },
  mage_robe: { name: "法袍", rarity: "common", mods: { mpCost: 0.15 }, desc: "技能蓝耗 -15%" },
  thorn_mail: { name: "荆棘甲", rarity: "rare", mods: { thorns: 1.5 }, desc: "受到近战伤害时，反弹 150%" },
};

export const RINGS = {
  greed_ring: { name: "贪魂之戒", rarity: "rare", mods: { souls: 0.2 }, desc: "获得的魂 +20%" },
  assassin_ring: { name: "刺客之戒", rarity: "rare", mods: { back: 0.15 }, desc: "背击伤害 +15%" },
  sky_ring: { name: "逐空之戒", rarity: "rare", mods: { air: 0.2 }, desc: "对浮空敌人伤害 +20%" },
  soul_drinker: { name: "饮魔之戒", rarity: "common", mods: { killMp: 6 }, desc: "击杀回复 6 点蓝" },
  desperate_ring: { name: "绝境之戒", rarity: "epic", mods: { lowHp: 0.25 }, desc: "生命低于 35% 时伤害 +25%" },
  haste_ring: { name: "疾咒之戒", rarity: "common", mods: { weaponCd: 0.15 }, desc: "武器战技冷却 -15%" },
};

export const EQUIP_SLOTS = {
  weapon: { name: "武器", key: "U", items: WEAPONS },
  relic: { name: "遗物", key: "I", items: RELICS },
  armor: { name: "护甲", items: ARMORS },
  ring: { name: "戒指", items: RINGS },
};
