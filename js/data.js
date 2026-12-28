/* Blocky Cars Offline v4.0 — Central Data Catalog:
 * 6 categories, 40 textured parts (each with intrinsic texId & defaultColor — no custom painting),
 * 6-direction orientation (dir: 0..5, backward-compatible with rot: 0..3),
 * 6 balanced starter slots, 6 AI archetypes, 3 supply chests, 4 repeatable offline missions,
 * connectivity validation, engineering stats, v4 save with lossless v3 migration, and JSON blueprint I/O.
 */
(function (global) {
  'use strict';

  const SAVE_KEY = 'blocky_cars_offline_v4';
  const LEGACY_SAVE_KEY = 'blocky_cars_offline_v3';
  const GRID_LIMIT = { minX: -5, maxX: 5, minY: 0, maxY: 7, minZ: -6, maxZ: 6 };
  const MAX_BLOCKS = 120;
  const GRAVITY = 20.0;

  /* Texture tile indices from window.BC_TEXTURES.TEX (with safe offline fallback) */
  const TEX = (global.BC_TEXTURES && global.BC_TEXTURES.TEX) ? global.BC_TEXTURES.TEX : {
    NONE: -1,
    STEEL: 0,
    HEAVY_CAMO: 1,
    WOOD: 2,
    CARBON: 3,
    HAZARD: 4,
    TECH: 5,
    TREAD: 6,
    GRASS_TOP: 7,
    GRASS_SIDE: 8,
    DIRT_ROCK: 9,
    ASPHALT: 10,
    URBAN_WALL: 11,
    NEON_GRID: 12,
    CRATE: 13,
    STONE_BRICK: 14,
    GUNMETAL: 15,
  };

  /* Kept empty for v4.0 — custom color painting removed; every part uses its intrinsic texId & defaultColor */
  const PALETTE = [];

  /* 6 part categories */
  const PART_CATEGORIES = [
    { id: 'armor',   name: '基础装甲' },
    { id: 'shape',   name: '造型斜甲' },
    { id: 'drive',   name: '轮履磁悬' },
    { id: 'aero',    name: '喷气航空' },
    { id: 'weapon',  name: '炮塔武器' },
    { id: 'utility', name: '辅助功能' },
  ];

  const RARITY_INFO = {
    common:    { name: '普通', color: '#94a3b8' },
    rare:      { name: '稀有', color: '#38bdf8' },
    epic:      { name: '史诗', color: '#c084fc' },
    legendary: { name: '传奇', color: '#fbbf24' },
  };

  /* 40 Vehicle Modules across 6 Categories — strictly aligned with DESIGN_SPEC.md v4.0 §2.3 & TECH_CONTRACT.md v4.0 */
  const PART_TYPES = {
    /* ===== 1. 基础装甲 (armor, 6) ===== */
    wood_block: {
      id: 'wood_block', name: '轻木块', desc: '超轻像素木板 · 极速赛车与轻型滑翔机首选',
      cat: 'armor', buildable: true, rarity: 'common',
      texId: TEX.WOOD, defaultColor: '#f4e3c9',
      hp: 45, mass: 0.45, dragFactor: 1.0,
      unlockCoins: 0, unlockGems: 0,
    },
    carbon_frame: {
      id: 'carbon_frame', name: '碳纤维骨架', desc: '航空级超轻高刚度编织骨架 · 战机与尾梁首选',
      cat: 'armor', buildable: true, rarity: 'common',
      texId: TEX.CARBON, defaultColor: '#cbd5e1',
      hp: 65, mass: 0.35, dragFactor: 0.92,
      unlockCoins: 0, unlockGems: 0,
    },
    steel_block: {
      id: 'steel_block', name: '强化钢块', desc: '拉丝铆钉均衡装甲 · 通用底盘与车身主结构',
      cat: 'armor', buildable: true, rarity: 'common',
      texId: TEX.STEEL, defaultColor: '#e2e8f0',
      hp: 110, mass: 1.10, dragFactor: 1.0,
      unlockCoins: 0, unlockGems: 0,
    },
    reactive_armor: {
      id: 'reactive_armor', name: '重型反应装甲', desc: '战术迷彩重甲 · 爆炸溅射减伤 35%',
      cat: 'armor', buildable: true, rarity: 'epic',
      texId: TEX.HEAVY_CAMO, defaultColor: '#d9e4cc',
      hp: 240, mass: 2.20, blastResist: 0.35, dragFactor: 1.05,
      unlockCoins: 260, unlockGems: 0,
    },
    bumper: {
      id: 'bumper', name: '防撞保险杠', desc: '黄黑警示重杠 · 撞击伤害 +80%，自身碰撞减伤 50%',
      cat: 'armor', buildable: true, rarity: 'common',
      texId: TEX.HAZARD, defaultColor: '#f8fafc',
      hp: 140, mass: 1.30, ramBonus: 1.8, ramSelfResist: 0.5, dragFactor: 0.95,
      unlockCoins: 0, unlockGems: 0,
    },
    neon_block: {
      id: 'neon_block', name: '霓虹光块', desc: '高亮自发光赛博网格装甲 · 炫酷光效机身',
      cat: 'armor', buildable: true, rarity: 'rare',
      texId: TEX.NEON_GRID, defaultColor: '#38bdf8',
      hp: 95, mass: 0.85, emissive: 0.95, dragFactor: 1.0,
      unlockCoins: 140, unlockGems: 0,
    },

    /* ===== 2. 造型斜甲 (shape, 5) ===== */
    slope_45: {
      id: 'slope_45', name: '45°斜甲', desc: '低风阻钢制斜甲 · 放置后单击可切换 6 向朝向',
      cat: 'shape', buildable: true, rarity: 'common',
      texId: TEX.STEEL, defaultColor: '#e2e8f0',
      hp: 105, mass: 0.90, dragFactor: 0.72,
      unlockCoins: 0, unlockGems: 0,
    },
    slope_inner: {
      id: 'slope_inner', name: '内角斜甲', desc: '凹角过渡斜甲 · 放置后单击可切换 6 向朝向',
      cat: 'shape', buildable: true, rarity: 'common',
      texId: TEX.STEEL, defaultColor: '#d8e1ec',
      hp: 100, mass: 0.88, dragFactor: 0.78,
      unlockCoins: 0, unlockGems: 0,
    },
    slope_outer: {
      id: 'slope_outer', name: '外角斜甲', desc: '碳纤凸角锥形斜甲 · 显著降低正面空气阻力',
      cat: 'shape', buildable: true, rarity: 'common',
      texId: TEX.CARBON, defaultColor: '#dce4ef',
      hp: 95, mass: 0.75, dragFactor: 0.65,
      unlockCoins: 0, unlockGems: 0,
    },
    wedge_nose: {
      id: 'wedge_nose', name: '楔形车头', desc: '尖锐流线鼻锥 · 最低风阻机头与赛车铲头',
      cat: 'shape', buildable: true, rarity: 'common',
      texId: TEX.CARBON, defaultColor: '#eef2f6',
      hp: 115, mass: 0.85, dragFactor: 0.55,
      unlockCoins: 0, unlockGems: 0,
    },
    bulletproof_glass: {
      id: 'bulletproof_glass', name: '防弹玻璃舱', desc: '半透明科技装甲座舱罩 · 视野与防护兼备',
      cat: 'shape', buildable: true, rarity: 'common',
      texId: TEX.TECH, defaultColor: '#bae6fd',
      hp: 80, mass: 0.60, alpha: 0.58, dragFactor: 0.82,
      unlockCoins: 0, unlockGems: 0,
    },

    /* ===== 3. 轮履与磁悬浮 (drive, 7) ===== */
    offroad_wheel: {
      id: 'offroad_wheel', name: '越野车轮', desc: '全地形长行程悬架 · 高抓地爬坡稳健',
      cat: 'drive', buildable: true, rarity: 'common',
      texId: TEX.TREAD, defaultColor: '#e2e8f0',
      hp: 95, mass: 0.90, dragFactor: 1.0,
      unlockCoins: 0, unlockGems: 0,
      wheel: {
        driveForce: 52, maxSpeed: 30, restLength: 0.65, radius: 0.48,
        springK: 340, damperC: 36, lateralGrip: 1.15, steerMax: 0.52,
      },
    },
    race_wheel: {
      id: 'race_wheel', name: '竞速光头胎', desc: '极速 44 m/s · 高侧向抓地与可控手刹漂移',
      cat: 'drive', buildable: true, rarity: 'common',
      texId: TEX.TREAD, defaultColor: '#fecaca',
      hp: 75, mass: 0.70, dragFactor: 0.92,
      unlockCoins: 0, unlockGems: 0,
      wheel: {
        driveForce: 68, maxSpeed: 44, restLength: 0.48, radius: 0.45,
        springK: 420, damperC: 42, lateralGrip: 1.40, steerMax: 0.48,
      },
    },
    monster_wheel: {
      id: 'monster_wheel', name: '巨型怪兽轮', desc: '超长 0.95m 悬架与大轮径 · 轻松碾压障碍坡',
      cat: 'drive', buildable: true, rarity: 'rare',
      texId: TEX.TREAD, defaultColor: '#fef08a',
      hp: 175, mass: 1.65, dragFactor: 1.12,
      unlockCoins: 220, unlockGems: 0,
      wheel: {
        driveForce: 78, maxSpeed: 33, restLength: 0.95, radius: 0.72,
        springK: 380, damperC: 40, lateralGrip: 1.25, steerMax: 0.46,
      },
    },
    tank_tread: {
      id: 'tank_tread', name: '坦克履带', desc: '高耐久强爬坡 · 左右履带差速原地转向',
      cat: 'drive', buildable: true, rarity: 'common',
      texId: TEX.TREAD, defaultColor: '#cbd5e1',
      hp: 190, mass: 1.85, dragFactor: 1.10,
      unlockCoins: 0, unlockGems: 0,
      wheel: {
        driveForce: 64, maxSpeed: 23, restLength: 0.55, radius: 0.46,
        springK: 520, damperC: 58, lateralGrip: 1.65, steerMax: 0, skidSteer: true,
      },
    },
    maglev_wheel: {
      id: 'maglev_wheel', name: '磁悬浮车轮', desc: '1.55m 竖直 PID 悬停 · 无视坑洼全向滑行',
      cat: 'drive', buildable: true, rarity: 'rare',
      texId: TEX.TECH, defaultColor: '#bae6fd',
      hp: 120, mass: 0.95, dragFactor: 0.85,
      unlockCoins: 0, unlockGems: 0,
      hover: {
        targetHeight: 1.55, maxRayDist: 3.4, maxForce: 120, kp: 190, kd: 34,
        thrustForce: 48, strafeForce: 34, maxSpeed: 38, jumpBoost: 0.55,
      },
    },
    hover_pad: {
      id: 'hover_pad', name: '反重力悬浮垫', desc: '2.15m 强力气垫托举 · 高机动全向横移与跃升',
      cat: 'drive', buildable: true, rarity: 'epic',
      texId: TEX.TECH, defaultColor: '#a5f3fc',
      hp: 135, mass: 1.10, dragFactor: 0.88,
      unlockCoins: 0, unlockGems: 0,
      hover: {
        targetHeight: 2.15, maxRayDist: 4.4, maxForce: 195, kp: 240, kd: 44,
        thrustForce: 55, strafeForce: 48, maxSpeed: 36, jumpBoost: 0.85,
      },
    },
    mech_leg: {
      id: 'mech_leg', name: '机甲步行腿', desc: '稳健双足步态支撑 · 全向横移 + Space 液压高跳',
      cat: 'drive', buildable: true, rarity: 'epic',
      texId: TEX.HAZARD, defaultColor: '#f1f5f9',
      hp: 185, mass: 1.70, dragFactor: 1.05,
      unlockCoins: 0, unlockGems: 0,
      mechLeg: {
        standHeight: 1.45, maxRayDist: 2.4, maxSupportForce: 460, kp: 520, kd: 68,
        walkForce: 165, strafeForce: 125, maxSpeed: 21, jumpImpulse: 185, jumpCooldown: 2.0,
      },
    },

    /* ===== 4. 喷气与航空飞行 (aero, 7) ===== */
    jet_engine: {
      id: 'jet_engine', name: '喷气加速引擎', desc: '68/125 kN 矢量推力 · 单击切换 6 向（朝上可 VTOL 垂直起降）',
      cat: 'aero', buildable: true, rarity: 'common',
      texId: TEX.GUNMETAL, defaultColor: '#e2e8f0',
      hp: 90, mass: 0.95, dragFactor: 0.90,
      unlockCoins: 0, unlockGems: 0,
      jet: {
        cruiseThrust: 68, boostThrust: 125, energyDrain: 11, heatRate: 6, gimbalTorque: 6,
      },
    },
    afterburner: {
      id: 'afterburner', name: '矢量加力涡扇', desc: '112/205 kN 超强推力 + 矢量控制 · 支持 6 向安装',
      cat: 'aero', buildable: true, rarity: 'epic',
      texId: TEX.TECH, defaultColor: '#bfdbfe',
      hp: 115, mass: 1.25, dragFactor: 0.86,
      unlockCoins: 0, unlockGems: 0,
      jet: {
        cruiseThrust: 112, boostThrust: 205, energyDrain: 18, heatRate: 11, gimbalTorque: 26,
      },
    },
    heli_rotor: {
      id: 'heli_rotor', name: '直升机主旋翼', desc: '640 kN 垂直升力 + 周期变距机动 · 需配尾桨抗反扭',
      cat: 'aero', buildable: true, rarity: 'epic',
      texId: TEX.GUNMETAL, defaultColor: '#f1f5f9',
      hp: 130, mass: 1.35, dragFactor: 1.0,
      unlockCoins: 0, unlockGems: 0,
      rotor: {
        maxLift: 640, cyclicTorque: 125, yawTorqueDrag: 38, spinRate: 28,
      },
    },
    tail_rotor: {
      id: 'tail_rotor', name: '直升机尾桨', desc: '抵消主旋翼反扭矩 · 提供 Q/E 精准偏航控制',
      cat: 'aero', buildable: true, rarity: 'common',
      texId: TEX.HAZARD, defaultColor: '#f8fafc',
      hp: 75, mass: 0.45, dragFactor: 0.85,
      unlockCoins: 0, unlockGems: 0,
      tailRotor: {
        antiTorque: 48, yawTorque: 95,
      },
    },
    aero_wing: {
      id: 'aero_wing', name: '航空升力机翼', desc: '3.2 m² 碳纤气动升力面 + 副翼滚转 · 跑道拉起升空',
      cat: 'aero', buildable: true, rarity: 'common',
      texId: TEX.CARBON, defaultColor: '#f1f5f9',
      hp: 75, mass: 0.45, dragFactor: 0.60,
      unlockCoins: 0, unlockGems: 0,
      wing: {
        area: 3.2, cl0: 0.20, clSlope: 2.8, stallRad: 0.42, cd0: 0.035,
        rollTorque: 52, pitchTorque: 16,
      },
    },
    tail_fin: {
      id: 'tail_fin', name: '尾翼稳定器', desc: '方向风标稳定 + 升降舵/方向舵 · 防止战机失控',
      cat: 'aero', buildable: true, rarity: 'common',
      texId: TEX.CARBON, defaultColor: '#fecaca',
      hp: 70, mass: 0.35, dragFactor: 0.65,
      unlockCoins: 0, unlockGems: 0,
      tailFin: {
        area: 1.8, yawStability: 24, pitchTorque: 55, yawTorque: 44,
      },
    },
    landing_gear: {
      id: 'landing_gear', name: '航空起落架', desc: '低阻起飞轮组 · 离地 >3m 自动收起减阻',
      cat: 'aero', buildable: true, rarity: 'common',
      texId: TEX.STEEL, defaultColor: '#e2e8f0',
      hp: 80, mass: 0.50, dragFactor: 0.85,
      unlockCoins: 0, unlockGems: 0,
      wheel: {
        driveForce: 18, maxSpeed: 48, restLength: 0.62, radius: 0.36,
        springK: 320, damperC: 38, lateralGrip: 1.1, steerMax: 0.35, isLandingGear: true,
      },
    },

    /* ===== 5. 炮塔与武器 (weapon, 9) ===== */
    tank_turret: {
      id: 'tank_turret', name: '主战坦克炮塔', desc: '迷彩高爆重炮 · 支持 6 向挂载，抛物弹道强后坐力',
      cat: 'weapon', buildable: true, rarity: 'common',
      texId: TEX.HEAVY_CAMO, defaultColor: '#e2e8f0',
      hp: 130, mass: 2.10, dragFactor: 1.0,
      unlockCoins: 0, unlockGems: 0,
      weapon: {
        type: 'tank_turret', damage: 85, cooldown: 1.25, speed: 78, range: 110,
        splash: 4.0, spread: 0.012, recoil: 28, heat: 18, gravity: 9.5,
        pellets: 1, homing: false, shieldMult: 1.0, burstCount: 1,
        turretType: 'full360', pitchMin: -0.25, pitchMax: 0.68, color: '#fde047',
      },
    },
    twin_cannon: {
      id: 'twin_cannon', name: '双联重炮', desc: '58×2 枪钢双管齐射 · 毁灭级爆发拆甲重炮',
      cat: 'weapon', buildable: true, rarity: 'epic',
      texId: TEX.GUNMETAL, defaultColor: '#f1f5f9',
      hp: 145, mass: 2.45, dragFactor: 1.05,
      unlockCoins: 320, unlockGems: 0,
      weapon: {
        type: 'twin_cannon', damage: 58, cooldown: 1.35, speed: 82, range: 105,
        splash: 3.2, spread: 0.018, recoil: 34, heat: 24, gravity: 8.5,
        pellets: 1, homing: false, shieldMult: 1.0, burstCount: 2,
        turretType: 'full360', pitchMin: -0.24, pitchMax: 0.68, color: '#fbbf24',
      },
    },
    mg: {
      id: 'mg', name: '轻机枪', desc: '高频枪钢连射压制 · 支持 6 向侧挂/倒挂',
      cat: 'weapon', buildable: true, rarity: 'common',
      texId: TEX.GUNMETAL, defaultColor: '#e2e8f0',
      hp: 85, mass: 0.90, dragFactor: 0.90,
      unlockCoins: 0, unlockGems: 0,
      weapon: {
        type: 'mg', damage: 14, cooldown: 0.13, speed: 110, range: 85,
        splash: 0, spread: 0.028, recoil: 2.5, heat: 2.5, gravity: 2.0,
        pellets: 1, homing: false, shieldMult: 1.0, burstCount: 1,
        turretType: 'full360', pitchMin: -0.35, pitchMax: 0.85, color: '#fef08a',
      },
    },
    minigun: {
      id: 'minigun', name: '六管加特林', desc: '旋转六管暴雨弹幕 · 建议搭配液氮冷却核心',
      cat: 'weapon', buildable: true, rarity: 'epic',
      texId: TEX.GUNMETAL, defaultColor: '#fde68a',
      hp: 115, mass: 1.75, dragFactor: 1.0,
      unlockCoins: 280, unlockGems: 0,
      weapon: {
        type: 'minigun', damage: 11, cooldown: 0.065, speed: 115, range: 80,
        splash: 0, spread: 0.048, recoil: 3.5, heat: 2.2, gravity: 2.0,
        pellets: 1, homing: false, shieldMult: 1.0, burstCount: 1,
        turretType: 'full360', pitchMin: -0.32, pitchMax: 0.82, color: '#fb923c',
      },
    },
    sniper: {
      id: 'sniper', name: '电磁狙击炮', desc: '210 m/s 零下坠穿甲电磁束 · 超远防空狙击',
      cat: 'weapon', buildable: true, rarity: 'epic',
      texId: TEX.TECH, defaultColor: '#bae6fd',
      hp: 95, mass: 1.65, dragFactor: 0.95,
      unlockCoins: 0, unlockGems: 18,
      weapon: {
        type: 'sniper', damage: 135, cooldown: 1.75, speed: 210, range: 175,
        splash: 1.2, spread: 0.001, recoil: 32, heat: 28, gravity: 0,
        pellets: 1, homing: false, shieldMult: 1.15, burstCount: 1,
        turretType: 'full360', pitchMin: -0.30, pitchMax: 0.85, color: '#22d3ee',
      },
    },
    rocket_pod: {
      id: 'rocket_pod', name: '四联追踪火箭巢', desc: '红外锁定敌方载具 · 自动转弯高爆飞弹',
      cat: 'weapon', buildable: true, rarity: 'legendary',
      texId: TEX.HAZARD, defaultColor: '#fecdd3',
      hp: 110, mass: 1.70, dragFactor: 0.98,
      unlockCoins: 0, unlockGems: 26,
      weapon: {
        type: 'rocket_pod', damage: 64, cooldown: 1.55, speed: 56, range: 125,
        splash: 4.6, spread: 0.035, recoil: 14, heat: 22, gravity: 1.5,
        pellets: 1, homing: true, shieldMult: 1.0, burstCount: 1,
        turretType: 'limited', pitchMin: -0.30, pitchMax: 0.72, color: '#fb7185',
      },
    },
    plasma: {
      id: 'plasma', name: '等离子脉冲炮', desc: '高速赛博光球 · 对能量护盾造成 1.6× 破盾伤害',
      cat: 'weapon', buildable: true, rarity: 'rare',
      texId: TEX.NEON_GRID, defaultColor: '#7dd3fc',
      hp: 100, mass: 1.35, dragFactor: 0.92,
      unlockCoins: 220, unlockGems: 0,
      weapon: {
        type: 'plasma', damage: 42, cooldown: 0.42, speed: 128, range: 105,
        splash: 1.8, spread: 0.012, recoil: 8, heat: 10, gravity: 0,
        pellets: 1, homing: false, shieldMult: 1.6, burstCount: 1,
        turretType: 'full360', pitchMin: -0.32, pitchMax: 0.82, color: '#38bdf8',
      },
    },
    flamer: {
      id: 'flamer', name: '火焰喷射器', desc: '近距持续烈焰喷射 · 穿透灼烧多块相邻装甲',
      cat: 'weapon', buildable: true, rarity: 'rare',
      texId: TEX.HAZARD, defaultColor: '#fed7aa',
      hp: 105, mass: 1.20, dragFactor: 0.95,
      unlockCoins: 180, unlockGems: 0,
      weapon: {
        type: 'flamer', damage: 12, cooldown: 0.055, speed: 38, range: 28,
        splash: 2.0, spread: 0.13, recoil: 0.5, heat: 2.8, gravity: -1.2,
        pellets: 1, homing: false, shieldMult: 0.9, burstCount: 1,
        turretType: 'limited', pitchMin: -0.25, pitchMax: 0.55, color: '#f97316',
      },
    },
    mortar: {
      id: 'mortar', name: '重型榴弹迫击炮', desc: '高抛曲射重榴弹 · 6.8m 超大溅射越障轰炸',
      cat: 'weapon', buildable: true, rarity: 'legendary',
      texId: TEX.HEAVY_CAMO, defaultColor: '#e7e5e4',
      hp: 125, mass: 2.20, dragFactor: 1.05,
      unlockCoins: 0, unlockGems: 22,
      weapon: {
        type: 'mortar', damage: 125, cooldown: 2.10, speed: 48, range: 120,
        splash: 6.8, spread: 0.025, recoil: 42, heat: 26, gravity: 24.0,
        pellets: 1, homing: false, shieldMult: 1.0, burstCount: 1,
        turretType: 'full360', pitchMin: 0.12, pitchMax: 1.15, color: '#facc15',
      },
    },

    /* ===== 6. 核心与辅助功能 (utility, 6) ===== */
    core: {
      id: 'core', name: '核心驾驶舱', desc: '唯一必需核心 · 自带 100 基础能源与基础陀螺阻尼',
      cat: 'utility', buildable: false, isCore: true, rarity: 'common',
      texId: TEX.HAZARD, defaultColor: '#fde68a',
      hp: 260, mass: 2.80, dragFactor: 0.95,
      baseEnergy: 100, baseEnergyRegen: 16, baseGyroDamping: 10,
      unlockCoins: 0, unlockGems: 0,
    },
    shield_gen: {
      id: 'shield_gen', name: '能量护盾发生器', desc: '+220 可回充能量护盾（脱战 3.5s 后 32/s 回复）',
      cat: 'utility', buildable: true, rarity: 'legendary',
      texId: TEX.NEON_GRID, defaultColor: '#7dd3fc',
      hp: 110, mass: 1.45, dragFactor: 0.95,
      shieldBonus: 220, shieldRegen: 32, shieldDelay: 3.5,
      unlockCoins: 0, unlockGems: 24,
    },
    gyro: {
      id: 'gyro', name: '陀螺稳定仪', desc: '强力角阻尼与自动扶正力矩 · 显著提升抗翻滚稳定',
      cat: 'utility', buildable: true, rarity: 'common',
      texId: TEX.TECH, defaultColor: '#ddd6fe',
      hp: 95, mass: 0.90, dragFactor: 0.95,
      unlockCoins: 0, unlockGems: 0,
      gyro: { damping: 28, autoLevelTorque: 65 },
    },
    cooler: {
      id: 'cooler', name: '液氮冷却核心', desc: '武器与喷气散热 +35%/个 · 过热上限 +25/个',
      cat: 'utility', buildable: true, rarity: 'common',
      texId: TEX.TECH, defaultColor: '#a5f3fc',
      hp: 90, mass: 0.80, dragFactor: 0.95,
      unlockCoins: 0, unlockGems: 0,
      cooler: { coolBonus: 0.35, heatCapBonus: 25 },
    },
    fuel_cell: {
      id: 'fuel_cell', name: '高能燃料电池', desc: '喷气能量上限 +60/个 · 回复速度 +12/s',
      cat: 'utility', buildable: true, rarity: 'rare',
      texId: TEX.HAZARD, defaultColor: '#a7f3d0',
      hp: 85, mass: 0.75, dragFactor: 0.92,
      unlockCoins: 180, unlockGems: 0,
      fuelCell: { energyBonus: 60, regenBonus: 12 },
    },
    repair_module: {
      id: 'repair_module', name: '战地修复核心', desc: '脱战 4s 后以 18 HP/s 自动修复受损未脱落方块',
      cat: 'utility', buildable: true, rarity: 'epic',
      texId: TEX.TECH, defaultColor: '#bbf7d0',
      hp: 105, mass: 1.15, dragFactor: 0.98,
      unlockCoins: 240, unlockGems: 0,
      repair: { hpPerSec: 18, delaySec: 4.0 },
    },
  };

  /* 27 Initially Unlocked Parts (covering all 6 default slots & all propulsion types) */
  const DEFAULT_UNLOCKED_PARTS = Object.values(PART_TYPES)
    .filter((p) => p.unlockCoins === 0 && p.unlockGems === 0)
    .map((p) => p.id);

  /* Safe 6-direction normalizer (uses BC_MATH.normalizeDir when loaded) */
  function normalizeDirSafe(blockOrDir) {
    if (global.BC_MATH && typeof global.BC_MATH.normalizeDir === 'function') {
      return global.BC_MATH.normalizeDir(blockOrDir);
    }
    let raw = 0;
    if (typeof blockOrDir === 'number') {
      raw = blockOrDir;
    } else if (blockOrDir && typeof blockOrDir === 'object') {
      raw = (blockOrDir.dir !== undefined && blockOrDir.dir !== null)
        ? blockOrDir.dir
        : (blockOrDir.rot || 0);
    }
    const n = Math.floor(Number(raw) || 0);
    return (n >= 0 && n <= 5) ? n : (((n % 4) + 4) % 4);
  }

  /* Helper to construct clean textured block entries using intrinsic part defaultColor & dir: 0..5 */
  function b(x, y, z, t, dir) {
    const def = PART_TYPES[t] || PART_TYPES.steel_block;
    const d = normalizeDirSafe(dir || 0);
    return {
      x: x | 0,
      y: y | 0,
      z: z | 0,
      t,
      c: def.defaultColor,
      dir: d,
      rot: d < 4 ? d : 0,
      flip: false,
    };
  }

  /* ============================================================================
   * 6 Iconic, Balanced, 100%-Connected Default Vehicle Slots (v4.0 textured intrinsic palette)
   * Coordinate System: +Y up, +Z forward, +X left, -X right.
   * ============================================================================ */
  const DEFAULT_SLOTS = [
    /* Slot 1: Heavy Main Battle Tank */
    {
      id: 'slot_tank',
      name: '钢铁堡垒 MK-IV',
      desc: '6履带差速重坦 · 铆钉倾斜正面装甲、迷彩主战炮塔、双联机枪与尾部涡轮',
      blocks: [
        // y=0: 6x tank_tread + lightweight carbon/steel underbelly with gyro & cooler
        b(-2, 0,  1, 'tank_tread', 0), b(2, 0,  1, 'tank_tread', 0),
        b(-2, 0,  0, 'tank_tread', 0), b(2, 0,  0, 'tank_tread', 0),
        b(-2, 0, -1, 'tank_tread', 0), b(2, 0, -1, 'tank_tread', 0),
        b(-1, 0,  1, 'carbon_frame', 0), b(0, 0,  1, 'carbon_frame', 0), b(1, 0,  1, 'carbon_frame', 0),
        b(-1, 0,  0, 'steel_block',  0), b(0, 0,  0, 'gyro',         0), b(1, 0,  0, 'steel_block',  0),
        b(-1, 0, -1, 'carbon_frame', 0), b(0, 0, -1, 'cooler',       0), b(1, 0, -1, 'carbon_frame', 0),
        // y=1: Main sloped hull, core cockpit, front hazard bumper & twin rear jets
        b(0,  1,  0, 'core',        0),
        b(-1, 1,  0, 'steel_block', 0), b(1, 1,  0, 'steel_block', 0),
        b(-2, 1,  0, 'slope_45',    3), b(2, 1,  0, 'slope_45',    1),
        b(-1, 1,  1, 'steel_block', 0), b(0, 1,  1, 'steel_block', 0), b(1, 1,  1, 'steel_block', 0),
        b(-1, 1,  2, 'slope_45',    0), b(0, 1,  2, 'wedge_nose',  0), b(1, 1,  2, 'slope_45',    0),
        b(0,  1,  3, 'bumper',      0),
        b(-1, 1, -1, 'steel_block', 0), b(0, 1, -1, 'steel_block', 0), b(1, 1, -1, 'steel_block', 0),
        b(-1, 1, -2, 'jet_engine',  0), b(0, 1, -2, 'slope_45',    2), b(1, 1, -2, 'jet_engine',  0),
        // y=2: Turret ring, sloped cheek armor & flanking MGs
        b(0,  2,  0, 'steel_block', 0),
        b(0,  2, -1, 'steel_block', 0),
        b(-1, 2,  0, 'slope_45',    3), b(1, 2,  0, 'slope_45',    1),
        b(-1, 2, -1, 'mg',          0), b(1, 2, -1, 'mg',          0),
        // y=3: Main Battle Tank Cannon centered over CoM
        b(0,  3,  0, 'tank_turret', 0),
      ],
    },

    /* Slot 2: Maglev Hover Assault Craft */
    {
      id: 'slot_maglev',
      name: '幽灵磁悬艇',
      desc: '4磁悬浮轮 + 2反重力悬浮垫 · 全向平滑横移、双喷气加速与主炮火力',
      blocks: [
        // y=0: Wide 4-corner maglev + 2 central high-lift hover pads + carbon spine
        b(-2, 0,  2, 'maglev_wheel', 0), b(2, 0,  2, 'maglev_wheel', 0),
        b(-2, 0, -2, 'maglev_wheel', 0), b(2, 0, -2, 'maglev_wheel', 0),
        b(0,  0,  1, 'hover_pad',    0), b(0, 0, -1, 'hover_pad',    0),
        b(0,  0,  0, 'gyro',         0),
        b(-1, 0,  2, 'carbon_frame', 0), b(0, 0,  2, 'carbon_frame', 0), b(1, 0,  2, 'carbon_frame', 0),
        b(-1, 0,  0, 'carbon_frame', 0), b(1, 0,  0, 'carbon_frame', 0),
        b(-1, 0, -2, 'carbon_frame', 0), b(0, 0, -2, 'carbon_frame', 0), b(1, 0, -2, 'carbon_frame', 0),
        // y=1: Sleek low-drag hovercraft fuselage + twin rear jets
        b(0,  1,  0, 'core',              0),
        b(0,  1,  1, 'bulletproof_glass', 0),
        b(0,  1,  2, 'wedge_nose',        0),
        b(-1, 1,  2, 'slope_outer',       3), b(1, 1,  2, 'slope_outer',  0),
        b(-1, 1,  1, 'slope_45',          0), b(1, 1,  1, 'slope_45',     0),
        b(-1, 1,  0, 'carbon_frame',      0), b(1, 1,  0, 'carbon_frame', 0),
        b(-1, 1, -1, 'carbon_frame',      0), b(0, 1, -1, 'cooler',       0), b(1, 1, -1, 'carbon_frame', 0),
        b(-1, 1, -2, 'jet_engine',        0), b(0, 1, -2, 'slope_45',     2), b(1, 1, -2, 'jet_engine',   0),
        // y=2: Turret & twin rapid-fire MGs
        b(0,  2, -1, 'tank_turret', 0),
        b(-1, 2,  0, 'mg',          0), b(1, 2, 0, 'mg', 0),
      ],
    },

    /* Slot 3: Fixed-Wing Vector Jet Fighter — truly takes off from runway! */
    {
      id: 'slot_jet',
      name: '苍穹矢量战机',
      desc: '6片碳纤航空升力主翼 + 双垂尾 + 双加力涡扇与起落架 · 跑道拉起真正升空',
      blocks: [
        // y=0: Retractable tricycle landing gear (nose + twin main)
        b(0,  0,  2, 'landing_gear', 0),
        b(-1, 0, -1, 'landing_gear', 0), b(1, 0, -1, 'landing_gear', 0),
        // y=1: Sleek carbon centerline fuselage (CoM & CoT co-planar at y=1!)
        b(0,  1,  4, 'wedge_nose',        0),
        b(0,  1,  3, 'carbon_frame',      0),
        b(0,  1,  2, 'bulletproof_glass', 0),
        b(0,  1,  1, 'core',              0),
        b(0,  1,  0, 'gyro',              0),
        b(0,  1, -1, 'cooler',            0),
        b(0,  1, -2, 'carbon_frame',      0),
        b(0,  1, -3, 'jet_engine',        0),
        // Twin engine nacelles + twin vector afterburners
        b(-1, 1,  1, 'slope_45',     0), b(1, 1,  1, 'slope_45',     0),
        b(-1, 1,  0, 'carbon_frame', 0), b(1, 1,  0, 'carbon_frame', 0),
        b(-1, 1, -1, 'carbon_frame', 0), b(1, 1, -1, 'carbon_frame', 0),
        b(-1, 1, -2, 'carbon_frame', 0), b(1, 1, -2, 'carbon_frame', 0),
        b(-1, 1, -3, 'afterburner',  0), b(1, 1, -3, 'afterburner',  0),
        // 6x aero_wing swept delta main wings (S = 19.2 m², CoL closely aligned with CoM!)
        b(-2, 1,  0, 'aero_wing', 0), b(2, 1,  0, 'aero_wing', 0),
        b(-3, 1,  0, 'aero_wing', 0), b(3, 1,  0, 'aero_wing', 0),
        b(-2, 1, -1, 'aero_wing', 0), b(2, 1, -1, 'aero_wing', 0),
        // Wing-root autocannons
        b(-2, 1,  1, 'mg', 0), b(2, 1, 1, 'mg', 0),
        // y=2: Dorsal spine fairing & twin vertical tail fins
        b(0,  2,  0, 'slope_45', 2),
        b(-1, 2, -2, 'tail_fin', 0), b(1, 2, -2, 'tail_fin', 0),
      ],
    },

    /* Slot 4: Apache Attack Helicopter */
    {
      id: 'slot_heli',
      name: '阿帕奇武直',
      desc: '主旋翼 + 抗扭尾桨 + 双涡轮推进 + 短翼炮架 · 垂直起降悬停火力压制',
      blocks: [
        // y=0: 4-point cushioned landing gear skids
        b(-1, 0,  1, 'landing_gear', 0), b(1, 0,  1, 'landing_gear', 0),
        b(-1, 0, -1, 'landing_gear', 0), b(1, 0, -1, 'landing_gear', 0),
        // y=1: Tandem fuselage, forward nose cannon (balances tail boom), twin jet pods
        b(0,  1,  2, 'tank_turret',       0),
        b(0,  1,  1, 'bulletproof_glass', 0),
        b(0,  1,  0, 'core',              0),
        b(-1, 1,  1, 'slope_45',          0), b(1, 1,  1, 'slope_45',     0),
        b(-1, 1,  0, 'carbon_frame',      0), b(1, 1,  0, 'carbon_frame', 0),
        b(-2, 1,  0, 'carbon_frame',      0), b(2, 1,  0, 'carbon_frame', 0),
        b(0,  1, -1, 'gyro',              0),
        b(-1, 1, -1, 'jet_engine',        0), b(1, 1, -1, 'jet_engine',   0),
        // Lightweight carbon tail boom + tail fin + tail rotor
        b(0,  1, -2, 'carbon_frame', 0),
        b(0,  1, -3, 'carbon_frame', 0),
        b(0,  1, -4, 'carbon_frame', 0),
        b(0,  1, -5, 'tail_rotor',   0),
        // y=2: Rotor mast, forward cooler (aligns CoM Z under rotor!), stub-wing guns & tail fin
        b(0,  2,  0, 'carbon_frame', 0),
        b(0,  2,  1, 'cooler',       0),
        b(-2, 2,  0, 'mg',           0), b(2, 2, 0, 'mg', 0),
        b(0,  2, -4, 'tail_fin',     0),
        // y=3: Main Helicopter Rotor directly over CoM (x=0, z=0)
        b(0,  3,  0, 'heli_rotor',   0),
      ],
    },

    /* Slot 5: Turbo Jet GT Racer */
    {
      id: 'slot_racer',
      name: '氮气狂飙 GT',
      desc: '超低重心轻木碳纤底盘 + 4竞速光头胎 + 三联喷气加力与尾翼 · 漂移竞速之王',
      blocks: [
        // y=0: Wide stance 4x race_wheel + ultra-light carbon/wood floorpan with gyro & cooler
        b(-2, 0,  2, 'race_wheel',   0), b(2, 0,  2, 'race_wheel',   0),
        b(-2, 0, -2, 'race_wheel',   0), b(2, 0, -2, 'race_wheel',   0),
        b(-1, 0,  2, 'carbon_frame', 0), b(0, 0,  2, 'carbon_frame', 0), b(1, 0,  2, 'carbon_frame', 0),
        b(0,  0,  1, 'wood_block',   0),
        b(-1, 0,  0, 'carbon_frame', 0), b(0, 0,  0, 'gyro',         0), b(1, 0,  0, 'carbon_frame', 0),
        b(0,  0, -1, 'cooler',       0),
        b(-1, 0, -2, 'carbon_frame', 0), b(0, 0, -2, 'carbon_frame', 0), b(1, 0, -2, 'carbon_frame', 0),
        // y=1: Aerodynamic GT body + triple rear jet/afterburner bank
        b(0,  1,  0, 'core',              0),
        b(0,  1,  1, 'bulletproof_glass', 0),
        b(0,  1,  2, 'wedge_nose',        0),
        b(0,  1,  3, 'bumper',            0),
        b(-1, 1,  1, 'slope_45',          0), b(1, 1,  1, 'slope_45',     0),
        b(-1, 1,  0, 'wood_block',        0), b(1, 1,  0, 'wood_block',   0),
        b(-1, 1, -1, 'carbon_frame',      0), b(0, 1, -1, 'carbon_frame', 0), b(1, 1, -1, 'carbon_frame', 0),
        b(-1, 1, -2, 'jet_engine',        0), b(0, 1, -2, 'afterburner',  0), b(1, 1, -2, 'jet_engine',   0),
        // y=2: Single rear aero_wing GT spoiler (keeps profile = 'ground'!) + roof gun
        b(-1, 2, -2, 'carbon_frame', 0),
        b(0,  2, -2, 'aero_wing',    0),
        b(1,  2, -2, 'carbon_frame', 0),
        b(0,  2, -1, 'mg',           0),
      ],
    },

    /* Slot 6: Heavy Walking Battle Mech */
    {
      id: 'slot_mech',
      name: '泰坦步行者',
      desc: '双足警示机甲腿 + 重装肩甲 + 双肩重炮与喷气助跳 · 全向横移立体压制',
      blocks: [
        // y=0: Twin heavy bipedal mech legs
        b(-1, 0,  0, 'mech_leg', 0), b(1, 0, 0, 'mech_leg', 0),
        // y=1: Reinforced pelvis & hip gyro
        b(-1, 1,  0, 'steel_block', 0), b(0, 1, 0, 'steel_block', 0), b(1, 1, 0, 'steel_block', 0),
        b(0,  1,  1, 'bumper',      0),
        b(0,  1, -1, 'gyro',        0),
        // y=2: Broad armored chest, core cockpit, twin arm MGs & backpack jump jets
        b(0,  2,  0, 'core',              0),
        b(0,  2,  1, 'bulletproof_glass', 0),
        b(-1, 2,  0, 'steel_block',       0), b(1, 2,  0, 'steel_block',  0),
        b(-2, 2,  0, 'carbon_frame',      0), b(2, 2,  0, 'carbon_frame', 0),
        b(-1, 2,  1, 'slope_45',          0), b(1, 2,  1, 'slope_45',     0),
        b(-2, 2,  1, 'mg',                0), b(2, 2,  1, 'mg',           0),
        b(-1, 2, -1, 'jet_engine',        0), b(0, 2, -1, 'cooler',       0), b(1, 2, -1, 'jet_engine', 0),
        // y=3: Shoulder pauldrons, armored head, upper gyro & dual shoulder tank turrets!
        b(-2, 3,  0, 'tank_turret', 0), b(2, 3, 0, 'tank_turret', 0),
        b(-1, 3,  0, 'slope_inner', 3), b(1, 3, 0, 'slope_inner', 1),
        b(0,  3,  0, 'slope_45',    0),
        b(0,  3, -1, 'gyro',        0),
      ],
    },
  ];

  /* ============================================================================
   * 6 Distinct Combat-Ready AI Archetypes (intrinsic textures + epic/legendary showcase)
   * ============================================================================ */
  const AI_ARCHETYPES = {
    tank: {
      id: 'tank', name: '铁锤反应重坦', role: 'tank', preferredRange: 34,
      blocks: [
        b(-2, 0,  1, 'tank_tread', 0), b(2, 0,  1, 'tank_tread', 0),
        b(-2, 0,  0, 'tank_tread', 0), b(2, 0,  0, 'tank_tread', 0),
        b(-2, 0, -1, 'tank_tread', 0), b(2, 0, -1, 'tank_tread', 0),
        b(-1, 0,  1, 'carbon_frame', 0), b(0, 0,  1, 'carbon_frame', 0), b(1, 0,  1, 'carbon_frame', 0),
        b(-1, 0,  0, 'steel_block',  0), b(0, 0,  0, 'gyro',         0), b(1, 0,  0, 'steel_block',  0),
        b(-1, 0, -1, 'carbon_frame', 0), b(0, 0, -1, 'cooler',       0), b(1, 0, -1, 'carbon_frame', 0),
        b(0,  1,  0, 'core',           0),
        b(-1, 1,  0, 'reactive_armor', 0), b(1, 1,  0, 'reactive_armor', 0),
        b(-1, 1,  1, 'reactive_armor', 0), b(0, 1,  1, 'reactive_armor', 0), b(1, 1,  1, 'reactive_armor', 0),
        b(-1, 1,  2, 'slope_45',       0), b(0, 1,  2, 'bumper',         0), b(1, 1,  2, 'slope_45',       0),
        b(-1, 1, -1, 'steel_block',    0), b(0, 1, -1, 'repair_module',  0), b(1, 1, -1, 'steel_block',    0),
        b(-1, 1, -2, 'jet_engine',     0), b(1, 1, -2, 'jet_engine',     0),
        b(0,  2,  0, 'steel_block',    0),
        b(-1, 2,  0, 'flamer',         0), b(1, 2,  0, 'mg',             0),
        b(0,  3,  0, 'twin_cannon',    0),
      ],
    },

    maglev: {
      id: 'maglev', name: '幻影等离子悬艇', role: 'maglev', preferredRange: 32,
      blocks: [
        b(-2, 0,  2, 'maglev_wheel', 0), b(2, 0,  2, 'maglev_wheel', 0),
        b(-2, 0, -2, 'maglev_wheel', 0), b(2, 0, -2, 'maglev_wheel', 0),
        b(0,  0,  1, 'hover_pad',    0), b(0, 0, -1, 'hover_pad',    0),
        b(0,  0,  0, 'gyro',         0),
        b(-1, 0,  2, 'carbon_frame', 0), b(0, 0,  2, 'carbon_frame', 0), b(1, 0,  2, 'carbon_frame', 0),
        b(-1, 0,  0, 'carbon_frame', 0), b(1, 0,  0, 'carbon_frame', 0),
        b(-1, 0, -2, 'carbon_frame', 0), b(0, 0, -2, 'carbon_frame', 0), b(1, 0, -2, 'carbon_frame', 0),
        b(0,  1,  0, 'core',         0),
        b(0,  1,  1, 'neon_block',   0),
        b(0,  1,  2, 'wedge_nose',   0),
        b(-1, 1,  1, 'slope_45',     0), b(1, 1,  1, 'slope_45',     0),
        b(-1, 1,  0, 'carbon_frame', 0), b(1, 1,  0, 'carbon_frame', 0),
        b(-1, 1, -1, 'cooler',       0), b(0, 1, -1, 'shield_gen',   0), b(1, 1, -1, 'fuel_cell', 0),
        b(-1, 1, -2, 'jet_engine',   0), b(1, 1, -2, 'jet_engine',   0),
        b(0,  2, -1, 'plasma',       0),
        b(-1, 2,  0, 'minigun',      0), b(1, 2,  0, 'plasma',       0),
      ],
    },

    jet: {
      id: 'jet', name: '猎隼电磁战机', role: 'jet', preferredRange: 52,
      blocks: [
        b(0,  0,  2, 'landing_gear', 0),
        b(-1, 0, -1, 'landing_gear', 0), b(1, 0, -1, 'landing_gear', 0),
        b(0,  1,  4, 'wedge_nose',        0),
        b(0,  1,  3, 'carbon_frame',      0),
        b(0,  1,  2, 'bulletproof_glass', 0),
        b(0,  1,  1, 'core',              0),
        b(0,  1,  0, 'gyro',              0),
        b(0,  1, -1, 'fuel_cell',         0),
        b(0,  1, -2, 'carbon_frame',      0),
        b(0,  1, -3, 'jet_engine',        0),
        b(-1, 1,  1, 'slope_45',     0), b(1, 1,  1, 'slope_45',     0),
        b(-1, 1,  0, 'carbon_frame', 0), b(1, 1,  0, 'carbon_frame', 0),
        b(-1, 1, -1, 'carbon_frame', 0), b(1, 1, -1, 'carbon_frame', 0),
        b(-1, 1, -2, 'carbon_frame', 0), b(1, 1, -2, 'carbon_frame', 0),
        b(-1, 1, -3, 'afterburner',  0), b(1, 1, -3, 'afterburner',  0),
        b(-2, 1,  0, 'aero_wing', 0), b(2, 1,  0, 'aero_wing', 0),
        b(-3, 1,  0, 'aero_wing', 0), b(3, 1,  0, 'aero_wing', 0),
        b(-2, 1, -1, 'aero_wing', 0), b(2, 1, -1, 'aero_wing', 0),
        b(-2, 1,  1, 'plasma',    0), b(2, 1,  1, 'plasma',    0),
        b(0,  2,  0, 'cooler',    0),
        b(-1, 2, -2, 'tail_fin',  0), b(1, 2, -2, 'tail_fin',  0),
      ],
    },

    heli: {
      id: 'heli', name: '毒蛇飞弹武直', role: 'heli', preferredRange: 40,
      blocks: [
        b(-1, 0,  1, 'landing_gear', 0), b(1, 0,  1, 'landing_gear', 0),
        b(-1, 0, -1, 'landing_gear', 0), b(1, 0, -1, 'landing_gear', 0),
        b(0,  1,  2, 'sniper',            0),
        b(0,  1,  1, 'bulletproof_glass', 0),
        b(0,  1,  0, 'core',              0),
        b(-1, 1,  1, 'slope_45',          0), b(1, 1,  1, 'slope_45',     0),
        b(-1, 1,  0, 'carbon_frame',      0), b(1, 1,  0, 'carbon_frame', 0),
        b(-2, 1,  0, 'carbon_frame',      0), b(2, 1,  0, 'carbon_frame', 0),
        b(0,  1, -1, 'gyro',              0),
        b(-1, 1, -1, 'jet_engine',        0), b(1, 1, -1, 'jet_engine',   0),
        b(0,  1, -2, 'carbon_frame',      0),
        b(0,  1, -3, 'carbon_frame',      0),
        b(0,  1, -4, 'carbon_frame',      0),
        b(0,  1, -5, 'tail_rotor',        0),
        b(0,  2,  0, 'carbon_frame',      0),
        b(0,  2,  1, 'cooler',            0),
        b(-2, 2,  0, 'rocket_pod',        0), b(2, 2, 0, 'minigun', 0),
        b(0,  2, -4, 'tail_fin',          0),
        b(0,  3,  0, 'heli_rotor',        0),
      ],
    },

    racer: {
      id: 'racer', name: '霓虹超跑 GT-R', role: 'racer', preferredRange: 26,
      blocks: [
        b(-2, 0,  2, 'race_wheel',   0), b(2, 0,  2, 'race_wheel',   0),
        b(-2, 0, -2, 'race_wheel',   0), b(2, 0, -2, 'race_wheel',   0),
        b(-1, 0,  2, 'carbon_frame', 0), b(0, 0,  2, 'carbon_frame', 0), b(1, 0,  2, 'carbon_frame', 0),
        b(0,  0,  1, 'wood_block',   0),
        b(-1, 0,  0, 'carbon_frame', 0), b(0, 0,  0, 'gyro',         0), b(1, 0,  0, 'carbon_frame', 0),
        b(0,  0, -1, 'fuel_cell',    0),
        b(-1, 0, -2, 'carbon_frame', 0), b(0, 0, -2, 'carbon_frame', 0), b(1, 0, -2, 'carbon_frame', 0),
        b(0,  1,  0, 'core',              0),
        b(0,  1,  1, 'bulletproof_glass', 0),
        b(0,  1,  2, 'wedge_nose',        0),
        b(0,  1,  3, 'bumper',            0),
        b(-1, 1,  1, 'neon_block',        0), b(1, 1,  1, 'neon_block',   0),
        b(-1, 1,  0, 'carbon_frame',      0), b(1, 1,  0, 'carbon_frame', 0),
        b(-1, 1, -1, 'carbon_frame',      0), b(0, 1, -1, 'cooler',       0), b(1, 1, -1, 'carbon_frame', 0),
        b(-1, 1, -2, 'jet_engine',        0), b(0, 1, -2, 'afterburner',  0), b(1, 1, -2, 'jet_engine',   0),
        b(-1, 2, -2, 'carbon_frame', 0),
        b(0,  2, -2, 'aero_wing',    0),
        b(1,  2, -2, 'carbon_frame', 0),
        b(0,  2, -1, 'plasma',       0),
      ],
    },

    mech: {
      id: 'mech', name: '风暴护盾泰坦', role: 'mech', preferredRange: 36,
      blocks: [
        b(-1, 0,  0, 'mech_leg', 0), b(1, 0, 0, 'mech_leg', 0),
        b(-1, 1,  0, 'steel_block', 0), b(0, 1, 0, 'steel_block', 0), b(1, 1, 0, 'steel_block', 0),
        b(0,  1,  1, 'bumper',      0),
        b(0,  1, -1, 'gyro',        0),
        b(0,  2,  0, 'core',           0),
        b(0,  2,  1, 'reactive_armor', 0),
        b(-1, 2,  0, 'steel_block',    0), b(1, 2,  0, 'steel_block',  0),
        b(-2, 2,  0, 'carbon_frame',   0), b(2, 2,  0, 'carbon_frame', 0),
        b(-2, 2,  1, 'minigun',        0), b(2, 2,  1, 'plasma',       0),
        b(-1, 2, -1, 'jet_engine',     0), b(0, 2, -1, 'shield_gen',   0), b(1, 2, -1, 'jet_engine', 0),
        b(-2, 3,  0, 'mortar',         0), b(2, 3,  0, 'rocket_pod',   0),
        b(-1, 3,  0, 'slope_inner',    3), b(1, 3,  0, 'slope_inner',  1),
        b(0,  3,  0, 'cooler',         0),
        b(0,  3, -1, 'gyro',           0),
      ],
    },
  };

  /* 3 Supply Chests */
  const CHESTS = [
    {
      id: 'basic_crate',
      name: '基础补给箱',
      desc: '普通 55% · 稀有 35% · 史诗 9% · 传奇 1%（开出部件解锁/强化或资源包）',
      costCoins: 120, costGems: 0, color: '#d97706',
      weights: { common: 55, rare: 35, epic: 9, legendary: 1 },
    },
    {
      id: 'tech_crate',
      name: '精密军工箱',
      desc: '稀有 45% · 史诗 30% · 传奇 10%（高概率开出反应装甲/双联重炮/加特林）',
      costCoins: 280, costGems: 0, color: '#3b82f6',
      weights: { common: 15, rare: 45, epic: 30, legendary: 10 },
    },
    {
      id: 'apex_crate',
      name: '传奇航空箱',
      desc: '史诗 50% · 传奇 40%（极高概率开出追踪火箭巢/迫击炮/能量护盾！）',
      costCoins: 0, costGems: 25, color: '#f59e0b',
      weights: { common: 0, rare: 10, epic: 50, legendary: 40 },
    },
  ];

  /* 4 Offline Repeatable Missions */
  const MISSION_TEMPLATES = [
    {
      id: 'destroy_6',
      title: '钢铁猎手',
      desc: '累计击毁 6 台敌方载具',
      metric: 'kills',
      goal: 6,
      rewardCoins: 150,
      rewardGems: 6,
    },
    {
      id: 'win_1',
      title: '立体主宰',
      desc: '赢得 1 场团战或死斗',
      metric: 'wins',
      goal: 1,
      rewardCoins: 180,
      rewardGems: 8,
    },
    {
      id: 'race_1',
      title: '极速先锋',
      desc: '完成 1 场 3 圈极速竞速',
      metric: 'races',
      goal: 1,
      rewardCoins: 160,
      rewardGems: 6,
    },
    {
      id: 'rings_5',
      title: '苍穹特技',
      desc: '在试驾场穿过 5 个高空飞行圆环或摧毁 5 台靶车',
      metric: 'rings',
      goal: 5,
      rewardCoins: 140,
      rewardGems: 6,
    },
  ];

  /* ===== Helper Utilities ===== */

  function getPartDef(partId) {
    return PART_TYPES[partId] || PART_TYPES.steel_block;
  }

  function cloneBlocks(blocks) {
    if (!Array.isArray(blocks)) return [];
    return blocks.map((bk) => {
      const def = getPartDef(bk.t);
      const dir = normalizeDirSafe(bk);
      return {
        x: bk.x | 0,
        y: bk.y | 0,
        z: bk.z | 0,
        t: bk.t,
        c: (typeof bk.c === 'string' && /^#[0-9a-fA-F]{6}$/.test(bk.c)) ? bk.c : def.defaultColor,
        dir,
        rot: dir < 4 ? dir : 0,
        flip: Boolean(bk.flip),
      };
    });
  }

  function blockKey(x, y, z) {
    return `${x},${y},${z}`;
  }

  function getPartLevel(save, partId) {
    const lv = (save && save.partLevels && save.partLevels[partId]) || 1;
    return Math.max(1, Math.min(5, lv | 0));
  }

  /* Lv.1 -> 1.0, Lv.5 -> 1.40 (+10% per level; only HP / damage / shield, never mass!) */
  function getPartMultiplier(save, partId) {
    return 1 + (getPartLevel(save, partId) - 1) * 0.10;
  }

  function findConnectedSet(blocks) {
    if (!Array.isArray(blocks) || blocks.length === 0) return new Set();
    const core = blocks.find((bk) => bk && bk.t === 'core' && bk.alive !== false);
    if (!core) return new Set();
    const map = new Map();
    for (let i = 0; i < blocks.length; i++) {
      const bk = blocks[i];
      if (bk && bk.alive !== false) {
        map.set(blockKey(bk.x, bk.y, bk.z), bk);
      }
    }
    const coreKey = blockKey(core.x, core.y, core.z);
    const visited = new Set([coreKey]);
    const queue = [core];
    const dirs = [
      [1, 0, 0], [-1, 0, 0],
      [0, 1, 0], [0, -1, 0],
      [0, 0, 1], [0, 0, -1],
    ];
    while (queue.length > 0) {
      const cur = queue.pop();
      for (let d = 0; d < 6; d++) {
        const nk = blockKey(cur.x + dirs[d][0], cur.y + dirs[d][1], cur.z + dirs[d][2]);
        if (map.has(nk) && !visited.has(nk)) {
          visited.add(nk);
          queue.push(map.get(nk));
        }
      }
    }
    return visited;
  }

  function isConnectedWithout(blocks, removeIndices) {
    const rmSet = new Set(Array.isArray(removeIndices) ? removeIndices : [removeIndices]);
    const remaining = [];
    for (let i = 0; i < blocks.length; i++) {
      if (!rmSet.has(i)) remaining.push(blocks[i]);
    }
    if (remaining.length === 0) return false;
    const vis = findConnectedSet(remaining);
    return vis.size === remaining.length;
  }

  function computeVehicleStats(blocks, save) {
    const list = Array.isArray(blocks) ? blocks : [];
    let maxHp = 0, shieldMax = 0, mass = 0, dps = 0;
    let energyMax = 100, energyRegen = 16, heatMax = 100, coolBonus = 0;
    let wheelCount = 0, treadCount = 0, hoverCount = 0, mechLegCount = 0;
    let jetCount = 0, rotorCount = 0, tailRotorCount = 0, wingCount = 0, tailFinCount = 0;
    let weaponCount = 0, gyroCount = 0;
    let driveWheelCount = 0, raceWheelCount = 0, monsterWheelCount = 0, landingGearCount = 0;

    let comX = 0, comY = 0, comZ = 0;
    let horizCotY = 0, horizThrustW = 0;
    let maxCruiseThrust = 0, maxBoostThrust = 0, maxRotorLift = 0, maxHoverLift = 0;

    for (let i = 0; i < list.length; i++) {
      const bk = list[i];
      if (!bk || bk.alive === false) continue;
      const def = PART_TYPES[bk.t] || PART_TYPES.steel_block;
      const mult = save ? getPartMultiplier(save, bk.t) : 1;

      maxHp += def.hp * mult;
      mass += def.mass;
      comX += bk.x * def.mass;
      comY += bk.y * def.mass;
      comZ += bk.z * def.mass;

      if (def.shieldBonus) shieldMax += def.shieldBonus * mult;
      if (def.fuelCell) {
        energyMax += def.fuelCell.energyBonus;
        energyRegen += def.fuelCell.regenBonus;
      }
      if (def.cooler) {
        coolBonus += def.cooler.coolBonus;
        heatMax += def.cooler.heatCapBonus;
      }
      if (def.gyro) gyroCount++;

      if (def.wheel) {
        if (def.wheel.skidSteer) {
          treadCount++;
        } else {
          wheelCount++;
          if (def.wheel.isLandingGear) landingGearCount++;
          else {
            driveWheelCount++;
            if (bk.t === 'race_wheel') raceWheelCount++;
            if (bk.t === 'monster_wheel') monsterWheelCount++;
          }
        }
      }
      if (def.hover) {
        hoverCount++;
        maxHoverLift += def.hover.maxForce;
      }
      if (def.mechLeg) mechLegCount++;
      if (def.jet) {
        jetCount++;
        maxCruiseThrust += def.jet.cruiseThrust;
        maxBoostThrust += def.jet.boostThrust;
        const dir = normalizeDirSafe(bk);
        if (dir < 4) {
          horizCotY += bk.y * def.jet.cruiseThrust;
          horizThrustW += def.jet.cruiseThrust;
        }
      }
      if (def.rotor) {
        rotorCount++;
        maxRotorLift += def.rotor.maxLift;
      }
      if (def.tailRotor) tailRotorCount++;
      if (def.wing) wingCount++;
      if (def.tailFin) tailFinCount++;
      if (def.weapon) {
        weaponCount++;
        const burst = def.weapon.burstCount || 1;
        const pellets = def.weapon.pellets || 1;
        dps += (def.weapon.damage * burst * pellets * mult) / def.weapon.cooldown;
      }
    }

    if (mass > 0) {
      comX /= mass;
      comY /= mass;
      comZ /= mass;
    }
    const weightKn = Math.max(1, mass * GRAVITY);
    const coolRate = Number((22 * (1 + coolBonus)).toFixed(1));

    /* Control profile & className classification */
    let controlProfile = 'ground';
    let className = '全地形战车';

    if (rotorCount > 0) {
      controlProfile = 'heli';
      className = '武装直升机';
    } else if (wingCount >= 2 && jetCount > 0 && driveWheelCount === 0 && treadCount === 0 && mechLegCount === 0) {
      controlProfile = 'plane';
      className = '固定翼喷气战机';
    } else if (mechLegCount > 0) {
      controlProfile = 'mech';
      className = '重装步行机甲';
    } else if (hoverCount > 0 && hoverCount >= driveWheelCount + treadCount) {
      controlProfile = 'hover';
      className = '磁悬浮突击艇';
    } else {
      controlProfile = 'ground';
      if (treadCount >= 2) className = '重装主战坦克';
      else if (raceWheelCount >= 2 && jetCount >= 1) className = '喷气竞速赛车';
      else if (raceWheelCount >= 2) className = '极速竞速赛车';
      else if (monsterWheelCount >= 2) className = '巨轮越野战车';
      else if (driveWheelCount >= 2 && jetCount >= 1) className = '喷气突击战车';
      else if (driveWheelCount > 0) className = '全地形战车';
      else if (jetCount > 0) className = '喷气推进载具';
      else className = '固定炮台底座';
    }

    /* Engineering Diagnostics Warnings */
    const warnings = [];
    const totalMobility = wheelCount + treadCount + hoverCount + mechLegCount + jetCount + rotorCount;
    if (totalMobility === 0) {
      warnings.push('缺少动力系统：请安装车轮、履带、磁悬、步行腿或喷气/旋翼');
    }
    if (weaponCount === 0) {
      warnings.push('未安装武器：仅适合试驾与竞速，战斗模式无法开火');
    }
    if (rotorCount > 0 && tailRotorCount === 0) {
      warnings.push('直升机缺少尾桨：起飞后机身会因反扭矩持续自旋');
    }
    if (rotorCount > 0 && maxRotorLift / weightKn < 1.12) {
      warnings.push(`旋翼升重比偏低 (${(maxRotorLift / weightKn).toFixed(2)})：载具过重难以垂直起飞`);
    }
    if (controlProfile === 'plane') {
      if (tailFinCount === 0) {
        warnings.push('固定翼缺少尾翼稳定器：高速飞行易偏航失控');
      }
      if (maxCruiseThrust / weightKn < 0.38) {
        warnings.push(`固定翼推重比偏低 (${(maxCruiseThrust / weightKn).toFixed(2)})：建议加装喷气或减轻质量`);
      }
      if (landingGearCount === 0 && driveWheelCount === 0) {
        warnings.push('未安装航空起落架：跑道滑跑阻力较大，建议加装起落架');
      }
    }
    if (controlProfile === 'hover' && maxHoverLift / weightKn < 1.15) {
      warnings.push(`悬浮托举裕度偏低 (${(maxHoverLift / weightKn).toFixed(2)})：建议减重或增配悬浮垫`);
    }
    if (controlProfile === 'mech' && mechLegCount < 2) {
      warnings.push('仅装 1 条机甲步行腿：建议对称安装 2 条保证步态稳定');
    }
    if (Math.abs(comX) > 0.35) {
      warnings.push(`左右重心偏移 (X=${comX.toFixed(2)}m)：建议开启对称搭建平衡机身`);
    }
    if (horizThrustW > 0) {
      const avgCotY = horizCotY / horizThrustW;
      if (Math.abs(avgCotY - comY) > 0.85) {
        warnings.push(`喷气推力心与质心高度偏差较大 (ΔY=${(avgCotY - comY).toFixed(2)}m)`);
      }
    }
    if (list.length > 0 && findConnectedSet(list).size < list.filter((x) => x && x.alive !== false).length) {
      warnings.push('存在未与核心驾驶舱连通的悬空方块');
    }

    return {
      count: list.length,
      maxHp: Math.round(maxHp),
      shieldMax: Math.round(shieldMax),
      mass: Number(mass.toFixed(1)),
      dps: Math.round(dps),
      energyMax: Math.round(energyMax),
      energyRegen: Number(energyRegen.toFixed(1)),
      heatMax: Math.round(heatMax),
      coolRate,
      wheelCount,
      treadCount,
      hoverCount,
      mechLegCount,
      jetCount,
      rotorCount,
      tailRotorCount,
      wingCount,
      tailFinCount,
      weaponCount,
      gyroCount,
      controlProfile,
      className,
      warnings,
    };
  }

  /* ===== Save / Load / v3->v4 Migration / XP / Missions ===== */

  function defaultSave() {
    return {
      version: 4,
      coins: 800,
      gems: 60,
      xp: 0,
      level: 1,
      activeSlot: 0,
      slots: DEFAULT_SLOTS.map((s) => ({
        id: s.id,
        name: s.name,
        desc: s.desc,
        blocks: cloneBlocks(s.blocks),
      })),
      unlockedParts: DEFAULT_UNLOCKED_PARTS.slice(),
      partLevels: {},
      missions: MISSION_TEMPLATES.map((m) => ({ id: m.id, progress: 0 })),
      stats: {
        kills: 0,
        wins: 0,
        races: 0,
        rings: 0,
        targets: 0,
        matches: 0,
        topSpeedKmh: 0,
      },
      mode: 'sandbox',
      map: 'proving_ground',
      muted: false,
      sandboxUnlocked: false,
    };
  }

  function sanitizeSlot(rawSlot, fallbackSlot, resetToIntrinsicColors) {
    if (!rawSlot || !Array.isArray(rawSlot.blocks) || rawSlot.blocks.length === 0) {
      return {
        id: fallbackSlot.id,
        name: fallbackSlot.name,
        desc: fallbackSlot.desc,
        blocks: cloneBlocks(fallbackSlot.blocks),
      };
    }
    const clean = [];
    const seen = new Set();
    let hasCore = false;
    for (let i = 0; i < rawSlot.blocks.length && clean.length < MAX_BLOCKS; i++) {
      const bk = rawSlot.blocks[i];
      if (!bk || !PART_TYPES[bk.t]) continue;
      const x = bk.x | 0, y = bk.y | 0, z = bk.z | 0;
      if (x < GRID_LIMIT.minX || x > GRID_LIMIT.maxX ||
          y < GRID_LIMIT.minY || y > GRID_LIMIT.maxY ||
          z < GRID_LIMIT.minZ || z > GRID_LIMIT.maxZ) continue;
      const k = blockKey(x, y, z);
      if (seen.has(k)) continue;
      if (bk.t === 'core') {
        if (hasCore) continue;
        hasCore = true;
      }
      seen.add(k);
      const def = PART_TYPES[bk.t];
      const dir = normalizeDirSafe(bk);
      const color = (!resetToIntrinsicColors && typeof bk.c === 'string' && /^#[0-9a-fA-F]{6}$/.test(bk.c))
        ? bk.c
        : def.defaultColor;
      clean.push({
        x, y, z, t: bk.t,
        c: color,
        dir,
        rot: dir < 4 ? dir : 0,
        flip: Boolean(bk.flip),
      });
    }
    if (!hasCore || findConnectedSet(clean).size !== clean.length) {
      return {
        id: fallbackSlot.id,
        name: fallbackSlot.name,
        desc: fallbackSlot.desc,
        blocks: cloneBlocks(fallbackSlot.blocks),
      };
    }
    return {
      id: rawSlot.id || fallbackSlot.id,
      name: (typeof rawSlot.name === 'string' && rawSlot.name.trim()) ? rawSlot.name.trim().slice(0, 24) : fallbackSlot.name,
      desc: typeof rawSlot.desc === 'string' ? rawSlot.desc : (fallbackSlot.desc || ''),
      blocks: clean,
    };
  }

  function loadSave() {
    const base = defaultSave();
    try {
      if (typeof localStorage === 'undefined') return base;
      let raw = localStorage.getItem(SAVE_KEY);
      let migratedFromV3 = false;
      if (!raw) {
        raw = localStorage.getItem(LEGACY_SAVE_KEY);
        if (raw) migratedFromV3 = true;
      }
      if (!raw) return base;

      const p = JSON.parse(raw);
      if (!p || typeof p !== 'object') return base;

      const unlockedSet = new Set(DEFAULT_UNLOCKED_PARTS);
      if (Array.isArray(p.unlockedParts)) {
        for (let i = 0; i < p.unlockedParts.length; i++) {
          if (PART_TYPES[p.unlockedParts[i]]) unlockedSet.add(p.unlockedParts[i]);
        }
      }

      const partLevels = {};
      if (p.partLevels && typeof p.partLevels === 'object') {
        for (const key of Object.keys(p.partLevels)) {
          if (PART_TYPES[key]) {
            partLevels[key] = Math.max(1, Math.min(5, p.partLevels[key] | 0));
          }
        }
      }

      const slots = DEFAULT_SLOTS.map((tpl, idx) =>
        sanitizeSlot(Array.isArray(p.slots) ? p.slots[idx] : null, tpl, migratedFromV3)
      );

      const missions = MISSION_TEMPLATES.map((tpl) => {
        const found = Array.isArray(p.missions) ? p.missions.find((m) => m && m.id === tpl.id) : null;
        const prog = found ? Math.max(0, Math.min(tpl.goal, Number(found.progress) || 0)) : 0;
        return { id: tpl.id, progress: prog };
      });

      const activeSlot = Math.max(0, Math.min(slots.length - 1, (p.activeSlot | 0)));

      const result = {
        ...base,
        version: 4,
        coins: Number.isFinite(p.coins) ? Math.max(0, Math.floor(p.coins)) : base.coins,
        gems: Number.isFinite(p.gems) ? Math.max(0, Math.floor(p.gems)) : base.gems,
        xp: Number.isFinite(p.xp) ? Math.max(0, Math.floor(p.xp)) : base.xp,
        level: Number.isFinite(p.level) ? Math.max(1, Math.floor(p.level)) : base.level,
        activeSlot,
        slots,
        unlockedParts: Array.from(unlockedSet),
        partLevels,
        missions,
        stats: { ...base.stats, ...(p.stats && typeof p.stats === 'object' ? p.stats : {}) },
        mode: ['sandbox', 'team', 'deathmatch', 'race'].includes(p.mode) ? p.mode : base.mode,
        map: ['proving_ground', 'skyport_city', 'neon_circuit'].includes(p.map) ? p.map : base.map,
        muted: Boolean(p.muted),
        sandboxUnlocked: Boolean(p.sandboxUnlocked),
      };

      if (migratedFromV3) persistSave(result);
      return result;
    } catch {
      return base;
    }
  }

  function persistSave(save) {
    try {
      if (typeof localStorage !== 'undefined' && save) {
        localStorage.setItem(SAVE_KEY, JSON.stringify(save));
      }
    } catch {
      /* Ignore storage quota / private mode errors */
    }
  }

  function addXp(save, amount) {
    if (!save || !(amount > 0)) return false;
    let leveledUp = false;
    save.xp = (save.xp || 0) + Math.round(amount);
    while (save.xp >= save.level * 140) {
      save.xp -= save.level * 140;
      save.level++;
      save.coins += 100;
      save.gems += 6;
      leveledUp = true;
    }
    return leveledUp;
  }

  function recordMissionProgress(save, metric, delta) {
    if (!save || !metric) return;
    const d = (delta === undefined) ? 1 : delta;
    if (!(d > 0)) return;
    if (!save.stats) save.stats = {};
    save.stats[metric] = (save.stats[metric] || 0) + d;
    if (!Array.isArray(save.missions)) return;

    const isSandboxFeat = (metric === 'rings' || metric === 'targets' || metric === 'sandboxFeats');
    for (let i = 0; i < save.missions.length; i++) {
      const ms = save.missions[i];
      const tpl = MISSION_TEMPLATES.find((t) => t.id === ms.id);
      if (!tpl) continue;
      if (tpl.metric === metric || (isSandboxFeat && tpl.id === 'rings_5')) {
        ms.progress = Math.min(tpl.goal, (ms.progress || 0) + d);
      }
    }
  }

  /* ===== Blueprint JSON Export / Import (v4 dir: 0..5 + legacy v3 rot compatibility) ===== */

  function exportBlueprint(slot) {
    if (!slot || !Array.isArray(slot.blocks)) return '{}';
    return JSON.stringify({
      version: 4,
      name: slot.name || '自定义载具',
      desc: slot.desc || '',
      blocks: cloneBlocks(slot.blocks),
    }, null, 2);
  }

  function importBlueprint(jsonStr) {
    if (typeof jsonStr !== 'string' || !jsonStr.trim()) {
      return { ok: false, msg: '请输入有效的蓝图 JSON 字符串' };
    }
    let parsed;
    try {
      parsed = JSON.parse(jsonStr);
    } catch {
      return { ok: false, msg: 'JSON 格式解析失败，请检查内容是否完整' };
    }

    const rawBlocks = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.blocks) ? parsed.blocks : null);
    if (!rawBlocks || rawBlocks.length === 0) {
      return { ok: false, msg: '蓝图中未找到有效的方块数据 (blocks)' };
    }
    if (rawBlocks.length > MAX_BLOCKS) {
      return { ok: false, msg: `方块数量超过上限（最多 ${MAX_BLOCKS} 块）` };
    }

    const isLegacyImport = !Array.isArray(parsed) && parsed && Number(parsed.version) > 0 && Number(parsed.version) < 4;
    const clean = [];
    const seen = new Set();
    let coreCount = 0;

    for (let i = 0; i < rawBlocks.length; i++) {
      const bk = rawBlocks[i];
      if (!bk || typeof bk !== 'object') {
        return { ok: false, msg: `第 ${i + 1} 块数据格式无效` };
      }
      if (!PART_TYPES[bk.t]) {
        return { ok: false, msg: `未知的部件 ID：${String(bk.t)}` };
      }
      const x = Math.round(Number(bk.x));
      const y = Math.round(Number(bk.y));
      const z = Math.round(Number(bk.z));
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
        return { ok: false, msg: `第 ${i + 1} 块坐标无效` };
      }
      if (x < GRID_LIMIT.minX || x > GRID_LIMIT.maxX ||
          y < GRID_LIMIT.minY || y > GRID_LIMIT.maxY ||
          z < GRID_LIMIT.minZ || z > GRID_LIMIT.maxZ) {
        return { ok: false, msg: `方块 (${x},${y},${z}) 超出建造网格范围` };
      }
      const key = blockKey(x, y, z);
      if (seen.has(key)) {
        return { ok: false, msg: `坐标 (${x},${y},${z}) 存在重复重叠的方块` };
      }
      seen.add(key);
      if (bk.t === 'core') coreCount++;
      const def = PART_TYPES[bk.t];
      const dir = normalizeDirSafe(bk);
      const color = (!isLegacyImport && typeof bk.c === 'string' && /^#[0-9a-fA-F]{6}$/.test(bk.c))
        ? bk.c
        : def.defaultColor;
      clean.push({
        x, y, z, t: bk.t,
        c: color,
        dir,
        rot: dir < 4 ? dir : 0,
        flip: Boolean(bk.flip),
      });
    }

    if (coreCount !== 1) {
      return { ok: false, msg: `蓝图必须包含且仅包含 1 个核心驾驶舱 (core)，当前为 ${coreCount} 个` };
    }
    if (findConnectedSet(clean).size !== clean.length) {
      return { ok: false, msg: '蓝图存在未与核心驾驶舱相连的悬空方块，已拒绝导入' };
    }

    const name = (!Array.isArray(parsed) && typeof parsed.name === 'string' && parsed.name.trim())
      ? parsed.name.trim().slice(0, 24)
      : '导入蓝图';
    const desc = (!Array.isArray(parsed) && typeof parsed.desc === 'string')
      ? parsed.desc.trim().slice(0, 80)
      : '自定义导入载具';

    return {
      ok: true,
      slot: { name, desc, blocks: clean },
    };
  }

  global.BC_DATA = {
    SAVE_KEY,
    GRID_LIMIT,
    MAX_BLOCKS,

    PALETTE,
    PART_CATEGORIES,
    PART_TYPES,
    RARITY_INFO,
    DEFAULT_UNLOCKED_PARTS,
    DEFAULT_SLOTS,
    AI_ARCHETYPES,
    CHESTS,
    MISSION_TEMPLATES,

    cloneBlocks,
    blockKey,
    getPartDef,
    getPartLevel,
    getPartMultiplier,
    findConnectedSet,
    isConnectedWithout,
    computeVehicleStats,
    loadSave,
    persistSave,
    addXp,
    recordMissionProgress,
    exportBlueprint,
    importBlueprint,
  };
})(window);
