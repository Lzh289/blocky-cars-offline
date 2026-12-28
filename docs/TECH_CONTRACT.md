# Blocky Cars 离线重制版（v3.0）模块划分与全局接口契约 (`TECH_CONTRACT.md`)

> **用途**：本契约是 5 名并行工程师（`art-voxel`、`phys-engineer`、`garage-engineer`、`gameplay-engineer`、`ui-integrator`）的唯一单一真相源（SSOT）。  
> **铁律**：
> 1. **100% 离线零构建**：禁止 ES Modules (`import`/`export`)、禁止任何外部 CDN/字体/库，必须使用经典 IIFE + 全局命名空间 `window.BC_*`，双击 `index.html`（`file://`）直接运行。
> 2. **严格文件边界**：每名工程师只编辑自己名下文件，绝不触碰他人文件。
> 3. **严格遵守接口签名与坐标系约定**：调用方与实现方严格按本文档字段名、参数顺序与返回值结构编写代码。

---

## 1. 五人并行文件所有权与 `<script>` 加载顺序

### 1.1 工程师文件所有权总表（零重叠）

| 工程师 | 拥有文件（仅限下列文件） | 导出全局命名空间 | 核心职责 |
|---|---|---|---|
| **`phys-engineer`** | `js/math.js`<br>`js/physics.js` | `window.BC_MATH`<br>`window.BC_PHYSICS` | 3D 向量/四元数/矩阵数学库；6-DOF 实时质心/惯量刚体物理引擎（轮履悬架、磁悬/气垫 PID、机甲步行、喷气矢量推力、直升机旋翼与尾桨、固定翼空气动力升力/失速、陀螺仪、后坐力、逐块碰撞与断连重算） |
| **`art-voxel`** | `js/renderer.js`<br>`js/voxel-parts.js`<br>`js/audio.js` | `window.BC_RENDERER`<br>`window.BC_PARTS_MESH`<br>`window.BC_AUDIO` | 纯 WebGL 3D 渲染管线（支持四元数矩阵、斜角阴影、自发光、半透明玻璃/护盾、雾效）；40 种方块/模块体素网格与动态部件（转动车轮、旋翼、喷气尾焰、3D 独立炮塔、磁悬光环、起落架）；Web Audio 程序化音效 |
| **`garage-engineer`** | `js/data.js`<br>`js/chest.js`<br>`js/garage.js` | `window.BC_DATA`<br>`window.BC_PROGRESSION`<br>`window.BC_GARAGE` | 40 种部件完整数值目录、16 色调色板、6 套开箱即用平衡预设、AI 载具库、宝箱与循环任务、离线存档与蓝图导入导出；3D 车库建造编辑器（对称/旋转/翻转/撤销重做/CoM-CoT-CoL 3D 指示器/大厅展台） |
| **`gameplay-engineer`** | `js/maps.js`<br>`js/ai.js`<br>`js/battle.js` | `window.BC_MAPS`<br>`window.BC_AI`<br>`window.BC_BATTLE` | 3 张立体 3D 地图与统一几何碰撞查询器（物理试驾沙盒场、云港立体都市、霓虹立体赛道）；多栖载具 AI（地面/磁悬/机甲/直升机/战机/竞速）；4 模式对战与沙盒主模拟循环、弹道武器、飞散残骸、自适应相机与 2D HUD 准星/姿态仪/小地图绘制 |
| **`ui-integrator`** | `index.html`<br>`css/style.css`<br>`js/main.js` | `window.BC_APP` | 语义化 HTML 骨架与 `<script>` 严格顺序引入；工业科幻玻璃态暗色 CSS 设计系统；主应用状态路由、大厅/车库/宝箱/战斗 HUD DOM 绑定与全键鼠/指针锁定输入桥接 |

> **废弃文件说明**：原仓库遗留的 `js/skin-editor.js` 不再使用，`index.html` 中不得加载。

### 1.2 `index.html` 严格 `<script>` 加载顺序（严格有向无环依赖）

```html
<script src="js/math.js"></script>         <!-- 1. window.BC_MATH        (无依赖) -->
<script src="js/audio.js"></script>        <!-- 2. window.BC_AUDIO       (无依赖) -->
<script src="js/data.js"></script>         <!-- 3. window.BC_DATA        (可选依赖 BC_MATH) -->
<script src="js/chest.js"></script>        <!-- 4. window.BC_PROGRESSION (依赖 BC_DATA, BC_AUDIO) -->
<script src="js/renderer.js"></script>     <!-- 5. window.BC_RENDERER    (依赖 BC_MATH) -->
<script src="js/voxel-parts.js"></script>  <!-- 6. window.BC_PARTS_MESH  (依赖 BC_MATH, BC_RENDERER, BC_DATA) -->
<script src="js/physics.js"></script>      <!-- 7. window.BC_PHYSICS     (依赖 BC_MATH, BC_DATA) -->
<script src="js/maps.js"></script>         <!-- 8. window.BC_MAPS        (依赖 BC_MATH, BC_RENDERER) -->
<script src="js/garage.js"></script>       <!-- 9. window.BC_GARAGE      (依赖 BC_MATH, BC_DATA, BC_PROGRESSION, BC_RENDERER, BC_PARTS_MESH, BC_PHYSICS, BC_AUDIO) -->
<script src="js/ai.js"></script>           <!-- 10. window.BC_AI         (依赖 BC_MATH, BC_DATA, BC_MAPS) -->
<script src="js/battle.js"></script>       <!-- 11. window.BC_BATTLE     (依赖 BC_MATH, BC_DATA, BC_AUDIO, BC_RENDERER, BC_PARTS_MESH, BC_PHYSICS, BC_MAPS, BC_AI) -->
<script src="js/main.js"></script>         <!-- 12. window.BC_APP        (依赖全部) -->
```

---

## 2. 全局坐标系、方向与质心对齐规范（所有模块必读）

1. **右手 3D 坐标系**：
   - `+Y` = 竖直向上（天空）
   - `+Z` = 载具正前方（车头 / 机头朝向）
   - `+X` = 载具左侧（`-X` = 载具右侧；验证：`(+Z) × (+Y) = (-X)` 为右）
2. **四元数与欧拉角约定**：
   - 四元数格式为 `[x, y, z, w]`，单位四元数为 `[0, 0, 0, 1]`，表示从**机体局部空间到世界空间**的旋转。
   - **正偏航 `+yaw`**（绕 `+Y` 右手旋转）：向左转（`+Z` 转向 `+X`）。
   - **正俯仰 `+pitch`**（绕局部 `+X` 右手旋转）：机头**下压**（`+Z` 转向 `-Y`）；**抬头爬升为 `-pitch`**（UI 仪表盘显示 `pitchDeg` 时取反，即抬头为正角度 `+°`）。
   - **正滚转 `+roll`**（绕局部 `+Z` 右手旋转）：向**右**压坡度（左翼 `+X` 向上抬、右翼 `-X` 向下压）。
3. **方块旋转 `rot` 与翻转 `flip` 约定**：
   - 每个蓝图方块数据：`{ x: int, y: int, z: int, t: string, c: string, rot: 0|1|2|3, flip: boolean }`。
   - `rotY90(lx, lz, rot)` 映射局部点绕 `+Y` 旋转 `rot × 90°`：
     - `rot = 0`: `(lx, lz)` —— 朝向 `+Z`（前）
     - `rot = 1`: `(lz, -lx)` —— 朝向 `+X`（左）
     - `rot = 2`: `(-lx, -lz)` —— 朝向 `-Z`（后）
     - `rot = 3`: `(-lz, lx)` —— 朝向 `-X`（右）
   - 喷气引擎（`jet_engine`, `afterburner`）在 `rot = 0` 时喷口朝 `-Z`，**推力方向为 `+Z`（前进）**；`BC_MATH.rotToDirLocal(rot)` 直接给出推力单位向量。
   - `flip = true` 表示沿局部 `Y` 轴倒置（仅对斜甲、机翼、悬吊件等产生视觉与碰撞翻转效果）。
4. **物理质心 (`body.pos`) 与蓝图网格原点对齐规则（零跳变核心！）**：
   - `body.pos` 永远是世界空间下的**质心 (CoM)** 坐标；`body.comLocal` 是蓝图网格空间下的质心坐标 `[cx, cy, cz]`。
   - 蓝图网格原点 `(0, 0, 0)` 在世界空间的坐标为：
     `blueprintOriginWorld = Vec3.sub(body.pos, Quat.rotateVec3(body.quat, body.comLocal))`
   - 渲染整车静态网格与动态子网格时，统一以 `blueprintOriginWorld` 和 `body.quat` 构建世界矩阵；当有方块被击毁、质心发生 `Δcom` 偏移时，`BC_PHYSICS.recomputeMassProperties(body, true)` 会把 `body.pos` 同步平移 `+Quat.rotateVec3(body.quat, Δcom)`，从而**保证存活车体在画面中纹丝不动、零瞬移抖动**！

---

## 3. 各命名空间精确 API 契约

### 3.1 `window.BC_MATH` (`js/math.js` · `phys-engineer`)

```js
window.BC_MATH = {
  clamp(v, min, max),
  lerp(a, b, t),
  normAngle(rad),           // 归一化到 [-PI, PI]
  lerpAngle(a, b, t),
  rotY90(x, z, rot),        // -> [rx, rz]
  rotToDirLocal(rot),       // -> [dx, 0, dz] (0:[0,0,1], 1:[1,0,0], 2:[0,0,-1], 3:[-1,0,0])

  Vec3: {
    create(x = 0, y = 0, z = 0), // -> [x, y, z]
    clone(v),
    add(a, b),
    sub(a, b),
    scale(v, s),
    addScaled(a, b, s),     // a + b * s
    dot(a, b),
    cross(a, b),
    len(v),
    lenSq(v),
    norm(v),                // 零向量安全返回 [0, 0, 0]
    dist(a, b),
    lerp(a, b, t),
    clampLen(v, maxLen),
  },

  Quat: {
    identity(),                           // -> [0, 0, 0, 1]
    clone(q),
    norm(q),
    conjugate(q),                         // 单位四元数即逆旋转
    mul(a, b),
    fromAxisAngle(axis, rad),
    fromEuler(yaw, pitch, roll),          // 应用顺序 Y(yaw) -> X(pitch) -> Z(roll)
    toEuler(q),                           // -> { yaw, pitch, roll } (弧度)
    rotateVec3(q, v),                     // 局部 -> 世界
    invRotateVec3(q, v),                  // 世界 -> 局部
    integrate(q, angVelWorld, dt),        // q' = norm(q + 0.5 * dt * [wx,wy,wz,0] * q)
    slerp(a, b, t),
  },

  Mat4: {
    identity(),                           // -> Float32Array(16) 列主序
    multiply(a, b, out),
    perspective(fovRad, aspect, near, far),
    lookAt(eye, target, up = [0, 1, 0]),
    fromQuat(q),                          // 纯旋转 4x4，用作 normalMat
    fromQuatTranslation(q, pos, sx = 1, sy = 1, sz = 1),
    trs(x, y, z, yaw = 0, pitch = 0, sx = 1, sy = 1, sz = 1, roll = 0),
    invert(m),
    transformPoint(m, p),                 // -> [x, y, z]
    transformDir(m, d),                   // -> [x, y, z]
  },

  // 射线与 AABB 求交：命中返回 { t, point: [x,y,z], normal: [nx,ny,nz] }，否则 null
  raycastAABB(origin, dir, minX, minY, minZ, maxX, maxY, maxZ, maxDist = Infinity),
};
```

---

### 3.2 `window.BC_AUDIO` (`js/audio.js` · `art-voxel`)

```js
window.BC_AUDIO = {
  unlock(),
  setMuted(muted),
  isMuted(),                              // -> boolean
  fire(weaponId, gain = 1),               // 覆盖全部 9 种武器独特音色
  hit(isKill = false),
  blockBreak(gain = 1),
  explosion(gain = 1),
  collision(intensity = 0.5),             // 0..1 撞击闷响
  boost(gain = 1),
  jump(gain = 1),
  ringPass(),                             // 穿环清脆上升和弦
  place(),
  remove(),
  paint(),
  click(),
  pickup(),
  countdown(isGo = false),
  lap(),
  chestOpen(),
  victory(),
  defeat(),
  // 连续载具动力氛围音（每帧调用，静音或未解锁时安全空操作）
  updateEngineSound(telemetry),           // telemetry: { active, speed, throttle, boost, rotorRpm, hoverLoad, jetLoad }
};
```

---

### 3.3 `window.BC_DATA` (`js/data.js` · `garage-engineer`)

#### 物理单位统一约定（与 `BC_PHYSICS` 严格对齐）
- 重力加速度 `GRAVITY = 20.0 m/s²`，空气密度系数 `AERO_RHO = 0.16`（配合质量 `t` 与力 `kN`，满足 $a = F / M$）。
- 下表为 `PART_TYPES` 中物理与武器字段的**权威数值契约**（`garage-engineer` 在 `js/data.js` 中照此定义，`phys-engineer` 与 `gameplay-engineer` 直接读取 `PART_TYPES[id]` 字段，严禁在各自代码中硬编码冲突常数）：

| 部件类别 | `PART_TYPES[id]` 扩展子对象结构 |
|---|---|
| `wheel`（`offroad_wheel`, `race_wheel`, `monster_wheel`, `tank_tread`, `landing_gear`） | `wheel: { driveForce, maxSpeed, restLength, radius, springK, damperC, lateralGrip, steerMax, skidSteer?, isLandingGear? }`<br>参考标定值：`offroad_wheel` `{ driveForce: 52, maxSpeed: 30, restLength: 0.65, radius: 0.48, springK: 340, damperC: 36, lateralGrip: 1.15, steerMax: 0.52 }`；<br>`race_wheel` `{ driveForce: 68, maxSpeed: 44, restLength: 0.48, radius: 0.45, springK: 420, damperC: 42, lateralGrip: 1.40, steerMax: 0.48 }`；<br>`monster_wheel` `{ driveForce: 78, maxSpeed: 33, restLength: 0.95, radius: 0.72, springK: 380, damperC: 40, lateralGrip: 1.25, steerMax: 0.46 }`；<br>`tank_tread` `{ driveForce: 64, maxSpeed: 23, restLength: 0.55, radius: 0.46, springK: 520, damperC: 58, lateralGrip: 1.65, steerMax: 0, skidSteer: true }`；<br>`landing_gear` `{ driveForce: 18, maxSpeed: 48, restLength: 0.62, radius: 0.36, springK: 320, damperC: 38, lateralGrip: 1.1, steerMax: 0.35, isLandingGear: true }` |
| `hover`（`maglev_wheel`, `hover_pad`） | `hover: { targetHeight, maxRayDist, maxForce, kp, kd, thrustForce, strafeForce, maxSpeed, jumpBoost }`<br>参考标定值：`maglev_wheel` `{ targetHeight: 1.55, maxRayDist: 3.4, maxForce: 120, kp: 190, kd: 34, thrustForce: 48, strafeForce: 34, maxSpeed: 38, jumpBoost: 0.55 }`；<br>`hover_pad` `{ targetHeight: 2.15, maxRayDist: 4.4, maxForce: 195, kp: 240, kd: 44, thrustForce: 55, strafeForce: 48, maxSpeed: 36, jumpBoost: 0.85 }` |
| `mechLeg`（`mech_leg`） | `mechLeg: { standHeight, maxRayDist, maxSupportForce, kp, kd, walkForce, strafeForce, maxSpeed, jumpImpulse, jumpCooldown }`<br>参考标定值：`{ standHeight: 1.45, maxRayDist: 2.4, maxSupportForce: 460, kp: 520, kd: 68, walkForce: 165, strafeForce: 125, maxSpeed: 21, jumpImpulse: 185, jumpCooldown: 2.0 }` |
| `jet`（`jet_engine`, `afterburner`） | `jet: { cruiseThrust, boostThrust, energyDrain, heatRate, gimbalTorque }`<br>参考标定值：`jet_engine` `{ cruiseThrust: 68, boostThrust: 125, energyDrain: 11, heatRate: 6, gimbalTorque: 6 }`；<br>`afterburner` `{ cruiseThrust: 112, boostThrust: 205, energyDrain: 18, heatRate: 11, gimbalTorque: 26 }` |
| `rotor`（`heli_rotor`） | `rotor: { maxLift, cyclicTorque, yawTorqueDrag, spinRate }`<br>参考标定值：`{ maxLift: 640, cyclicTorque: 125, yawTorqueDrag: 38, spinRate: 28 }` |
| `tailRotor`（`tail_rotor`） | `tailRotor: { antiTorque, yawTorque }`<br>参考标定值：`{ antiTorque: 48, yawTorque: 95 }` |
| `wing`（`aero_wing`） | `wing: { area, cl0, clSlope, stallRad, cd0, rollTorque, pitchTorque }`<br>参考标定值：`{ area: 3.2, cl0: 0.20, clSlope: 2.8, stallRad: 0.42, cd0: 0.035, rollTorque: 52, pitchTorque: 16 }` |
| `tailFin`（`tail_fin`） | `tailFin: { area, yawStability, pitchTorque, yawTorque }`<br>参考标定值：`{ area: 1.8, yawStability: 24, pitchTorque: 55, yawTorque: 44 }` |
| `weapon`（全部 9 种武器） | `weapon: { type, damage, cooldown, speed, range, splash, spread, recoil, heat, gravity, pellets?, homing?, shieldMult?, burstCount?, turretType, pitchMin, pitchMax, color }`<br>`turretType`: `'full360' | 'limited' | 'fixed'` |
| 辅助字段（`utility` / `armor`） | `shieldBonus`, `gyro: { damping, autoLevelTorque }`, `cooler: { coolBonus, heatCapBonus }`, `fuelCell: { energyBonus, regenBonus }`, `repair: { hpPerSec, delaySec }`, `blastResist`, `ramBonus`, `dragFactor` |

#### `window.BC_DATA` 导出清单
```js
window.BC_DATA = {
  SAVE_KEY: 'blocky_cars_offline_v3',
  GRID_LIMIT: { minX: -5, maxX: 5, minY: 0, maxY: 7, minZ: -6, maxZ: 6 },
  MAX_BLOCKS: 120,

  PALETTE,                // 16 色 [{ id, name, hex }]
  PART_CATEGORIES,        // 6 大类 [{ id, name }]: armor, shape, drive, aero, weapon, utility
  PART_TYPES,             // 40 种部件对象字典（key 为精确 id）
  RARITY_INFO,            // { common, rare, epic, legendary }
  DEFAULT_UNLOCKED_PARTS, // 27 个初始解锁部件 id
  DEFAULT_SLOTS,          // 6 套预设 [{ id, name, desc, blocks }]
  AI_ARCHETYPES,          // 至少 6 套 AI 蓝图字典 { tank, maglev, jet, heli, racer, mech }
  CHESTS,                 // 3 档宝箱 [{ id, name, desc, costCoins, costGems, color, weights }]
  MISSION_TEMPLATES,      // 4 项离线循环任务 [{ id, title, desc, metric, goal, rewardCoins, rewardGems }]

  cloneBlocks(blocks),
  blockKey(x, y, z),
  getPartDef(partId),
  getPartLevel(save, partId),
  getPartMultiplier(save, partId),       // 1 + (lv - 1) * 0.10（仅用于 HP/伤害/护盾，不影响 mass）
  findConnectedSet(blocks),              // -> Set<string> ("x,y,z")
  isConnectedWithout(blocks, removeIndices), // -> boolean
  computeVehicleStats(blocks, save),     // -> VehicleStats（见下）
  loadSave(),
  persistSave(save),
  addXp(save, amount),
  recordMissionProgress(save, metric, delta = 1),
  exportBlueprint(slot),                 // -> JSON string
  importBlueprint(jsonStr),              // -> { ok, slot?, msg? }
};
```

`VehicleStats` 返回结构：
```js
{
  count, maxHp, shieldMax, mass, dps,
  energyMax, energyRegen, heatMax, coolRate,
  wheelCount, treadCount, hoverCount, mechLegCount,
  jetCount, rotorCount, tailRotorCount, wingCount, tailFinCount, weaponCount, gyroCount,
  controlProfile,   // 'ground' | 'hover' | 'mech' | 'heli' | 'plane'
  className,        // 如 '重装主战坦克' / '磁悬浮突击艇' / '固定翼喷气战机' / '武装直升机' / '喷气竞速赛车' / '重装步行机甲'
  warnings,         // string[] 工程诊断提示（如缺少动力/缺尾桨/重心偏移等）
}
```

---

### 3.4 `window.BC_PROGRESSION` (`js/chest.js` · `garage-engineer`)

```js
window.BC_PROGRESSION = {
  openChest(save, chestId),       // -> { ok, msg?, reward?: { kind, title, desc, rarity, rarityMeta, partId? } }
  unlockPart(save, partId),       // -> { ok, msg }
  upgradePart(save, partId),      // -> { ok, msg, newLevel? }
  unlockAllSandbox(save),         // -> { ok, msg } 一键创意解锁全部 40 部件（沙盒体验快捷开关）
  claimMission(save, missionId),  // -> { ok, msg, coins?, gems? }
};
```

---

### 3.5 `window.BC_RENDERER` (`js/renderer.js` · `art-voxel`)

```js
window.BC_RENDERER = {
  hexToRgb(hex),                  // -> [r, g, b] (0..1)
  shadeRgb(rgb, factor),          // -> [r, g, b]
  MeshBuilder,                    // 见下
  VoxelRenderer,                  // 见下
};
```

`MeshBuilder` 方法：
- `tri(p0, p1, p2, n, c, u0, u1, u2, emit = 0)`
- `quad(p0, p1, p2, p3, n, c, uvScale = [1, 1], emit = 0)`
- `box(cx, cy, cz, sx, sy, sz, rgb, emit = 0, uvScale = [1, 1])`
- `slope(cx, cy, cz, sx, sy, sz, rgb, rot = 0, flip = false, emit = 0)`（45° 斜甲与楔形基础）
- `slopeInner(cx, cy, cz, sx, sy, sz, rgb, rot = 0, flip = false)`（内角凹斜甲）
- `slopeOuter(cx, cy, cz, sx, sy, sz, rgb, rot = 0, flip = false)`（外角凸斜锥）
- `wedgeNose(cx, cy, cz, sx, sy, sz, rgb, rot = 0, flip = false)`（双斜楔形流线车头/机头）
- `cylinder(cx, cy, cz, radius, length, segments, axis, rgb, emit = 0)`（`axis`: `'x' | 'y' | 'z'`，用于车轮、炮管、喷口、旋翼轴）
- `worldRamp(cx, cz, sx, sz, yLow, yHigh, dir, rgb, sideRgb)`（`dir`: `'+z' | '-z' | '+x' | '-x'`）
- `torusRing(cx, cy, cz, radius, tubeR, segments, axis, rgb, emit = 0.85)`（用于试驾场空中飞行圆环与悬浮光环）
- `build(gl)` -> `{ buffer: WebGLBuffer, count: number } | null`

`VoxelRenderer` 方法与属性：
- 属性：`canvas`, `gl`, `width`, `height`, `eye`, `target`, `view`, `proj`, `viewProj`, `invViewProj`, `unitCube`, `flatQuad`, `sphereMesh`, `coneMesh`, `ringMesh`
- `setTheme(theme)`（`theme`: `{ sky, fog, sun, sunDir, ground, fogStart, fogEnd }`）
- `resize()`
- `setCamera(eye, target, fovDeg = 58, up = [0, 1, 0])`
- `beginFrame()`
- `drawMesh(mesh, modelMat, opts = {})`（`opts`: `{ normalMat?, flash?, alpha?, tint?, bevel?, unlit?, shadow?, doubleSided?, depthWrite? }`）
- `drawCube(x, y, z, sx, sy, sz, rgb, opts = {})`（`opts` 除 `yaw/pitch/roll` 外**必须支持 `quat`**！）
- `drawSphere(x, y, z, radius, rgb, opts = {})`
- `drawCone(x, y, z, radius, length, rgb, quatOrOpts)`（用于喷气火焰尾锥）
- `drawShadow(x, y, z, sx, sz, alpha = 0.34)`
- `deleteMesh(mesh)`
- `screenToRay(sx, sy)` -> `{ origin: Vec3, dir: Vec3 }`
- `intersectPlaneY(ray, y = 0)` -> `Vec3 | null`
- `raycastBox(ray, minX, minY, minZ, maxX, maxY, maxZ)` -> `{ t, normal } | null`
- `projectToScreen(x, y, z)` -> `{ x, y, visible, depth }`

---

### 3.6 `window.BC_PARTS_MESH` (`js/voxel-parts.js` · `art-voxel`)

```js
window.BC_PARTS_MESH = {
  // 向 MeshBuilder 追加指定方块的体素几何（用于静态预览或调试）
  addPartGeometry(mb, block, opts = {}),

  // 构建整车分层渲染对象：静态装甲合批 1 个 VBO + 各类可动部件独立子网格
  // opts: { aliveOnly?: boolean, garagePreview?: boolean }
  buildVehicleVisuals(renderer, blocks, opts = {}), // -> VehicleVisuals

  // 统一渲染整车（车库与战斗共用！）
  // transform: { blueprintOriginWorld: Vec3, quat: Quat }
  // animState: {
  //   time: number,
  //   wheelStates?: Object<blockIndex, { steerAngle, spinAngle, compression, grounded }>,
  //   hoverStates?: Object<blockIndex, { thrustRatio, groundDist }>,
  //   legStates?: Object<blockIndex, { phase, strideOffset, grounded }>,
  //   turretStates?: Object<blockIndex, { yawLocal, pitchLocal, recoil }>,
  //   jetThrottle?: number,       // 0..1
  //   boostActive?: boolean,
  //   rotorAngle?: number,
  //   rotorRpm?: number,          // 0..1
  //   gearRetract?: number,       // 0(放下)..1(收起)
  //   shieldRatio?: number,       // 0..1 (>0 时渲染半透明六边形/球形护盾罩)
  //   flash?: number,             // 0..1 受击白闪
  //   boundingRadius?: number,
  // }
  drawVehicleVisuals(renderer, visuals, transform, animState = {}, opts = {}),
};
```

`VehicleVisuals` 结构：
```js
{
  hullMesh,       // MeshHandle | null（所有静态块合批）
  glassMesh,      // MeshHandle | null（半透明防弹玻璃单独合批，延后半透明绘制！）
  dynamicParts: [
    {
      blockIndex, // 原 blocks 数组下标，与 physics.js telemetry 1:1 对应
      kind,       // 'wheel'|'tread'|'maglev'|'hover'|'mech_leg'|'jet'|'heli_rotor'|'tail_rotor'|'landing_gear'|'turret'|'gyro'|'shield_gen'
      partId, x, y, z, rot, flip, colorRgb,
      mountMesh,  // 固定支架/底座（随车体刚性运动）
      spinMesh,   // 旋转轮毂/桨叶/陀螺环
      yawMesh,    // 炮塔水平旋转体
      pitchMesh,  // 炮管俯仰体
      muzzleOffset,   // [x, y, z] 相对炮管枢轴的炮口偏移（武器必填）
      nozzleOffset,   // [x, y, z] 相对方块中心的尾焰起点（喷气必填）
      thrustDirLocal, // [dx, dy, dz] 推力方向（喷气必填）
    }
  ],
  dispose(renderer),
}
```

---

### 3.7 `window.BC_PHYSICS` (`js/physics.js` · `phys-engineer`)

```js
window.BC_PHYSICS = {
  GRAVITY: 20.0,
  FIXED_DT: 1 / 120,
  AERO_RHO: 0.16,

  // 静态工程分析：实时计算质心、惯量、推力中心、升力中心与推重比（车库与战斗共用）
  analyzeVehicleLayout(blocks, save = null), // -> LayoutAnalysis

  // 创建 6-DOF 刚体载具实例
  createRigidVehicle(blocks, spawnPos, spawnYaw = 0, save = null), // -> RigidVehicleBody

  // 依据当前存活方块重算质量、质心与转动惯量；preserveWorldAnchor=true 时平移 body.pos 保证零视觉跳变
  recomputeMassProperties(body, preserveWorldAnchor = true),

  // 坐标变换辅助（必须与渲染完全一致）
  getBlueprintOriginWorld(body),            // -> Vec3
  localBlockToWorld(body, bx, by, bz),      // -> Vec3
  worldToBlueprintLocal(body, worldPt),     // -> Vec3

  // 外力与冲量注入（武器后坐力、爆炸冲击波、撞击冲量）
  applyWorldForceAtPoint(body, forceWorld, pointWorld),
  applyWorldImpulseAtPoint(body, impulseWorld, pointWorld),
  applyLocalTorque(body, torqueLocal),

  // 单帧刚体与多模态推进物理步进（内部按 FIXED_DT 子步积分，最多 6 步）
  stepVehicle(body, input, mapCollider, dt),

  // 载具间 3D 刚体碰撞响应（返回碰撞强度与防撞杠加成供战斗扣血使用）
  resolveVehiclePairCollision(bodyA, bodyB), // -> { collided, impactSpeed, contactPoint, ramFactorA, ramFactorB }

  // 逐块 3D 精准射线检测（射线转到局部空间，逐一测试所有 alive 方块）
  raycastVehicleBlocks(body, rayOrigin, rayDir, maxDist = 200), // -> { hit, t, point, normal, blockIndex } | null

  // 指定方块受击扣血 + 断连 BFS 级联脱落 + 立即重算质心与惯量
  // damageType: 'kinetic' | 'blast' | 'energy' | 'fire' | 'ram'
  damageVehicleBlock(body, blockIndex, damage, damageType = 'kinetic'),
  // -> { destroyedBlocks: [{ blockIndex, block, worldPos, worldVel }], coreDestroyed: boolean, totalDamageDealt: number }
};
```

#### 核心数据结构契约

1. `LayoutAnalysis`：
   ```js
   {
     mass, comLocal: [x,y,z], inertiaLocal: [ix,iy,iz],
     cotLocal: [x,y,z] | null,     // 推力中心（无喷气时为 null）
     colLocal: [x,y,z] | null,     // 升力中心（无机翼/旋翼时为 null）
     maxCruiseThrust, maxBoostThrust, maxRotorLift, maxHoverLift, wingArea,
     twr, boostTwr, hoverRatio, rotorRatio,
     controlProfile,               // 'ground' | 'hover' | 'mech' | 'heli' | 'plane'
     comMinY, comMaxY, boundingRadius,
   }
   ```

2. `ControlInput`（由玩家输入或 `BC_AI` 每帧传入 `stepVehicle`）：
   ```js
   {
     throttle: 0,        // -1..+1 (W/S)
     steer: 0,           // -1..+1 (A=+1 左转, D=-1 右转)
     strafe: 0,          // -1..+1 (Q=+1 左移, E=-1 右移)
     vertical: 0,        // -1..+1 (Space=+1 升空/跳, Ctrl/C=-1 降落)
     pitch: 0,           // -1..+1 (+1 抬头爬升, -1 压头俯冲)
     roll: 0,            // -1..+1 (+1 向右滚转, -1 向左滚转)
     yaw: 0,             // -1..+1 (+1 向左偏航, -1 向右偏航)
     boost: false,       // Shift 加力喷气/过载
     brake: false,       // 手刹漂移 / 减速板
     stabilize: true,    // 陀螺自动扶正/悬停配平开关 (T)
     flipUpright: false, // 翻车扶正脉冲 (G)
     aimDirWorld: null,  // 可选 Vec3：固定翼/直升机电传鼠标引导方向
   }
   ```

3. `RigidVehicleBody` 关键公开字段（`battle.js` 与 `ai.js` 直接读取）：
   ```js
   {
     blocks,             // [{ x, y, z, t, c, rot, flip, alive, hp, maxHp }]
     coreIndex,
     pos: [x, y, z],     // 世界质心
     vel: [vx, vy, vz],  // 世界线速度
     quat: [x, y, z, w], // 局部->世界四元数
     angVel: [wx,wy,wz], // 世界角速度
     mass, invMass, comLocal, inertiaLocal, invInertiaLocal,
     boundingRadius, controlProfile,
     // 能源、热能与状态遥测
     energy, energyMax, energyRegen,
     heat, heatMax, coolRate, overheated,
     throttleState,      // 平滑油门（飞机支持保持巡航油门）
     grounded, groundContactCount,
     speedMs, airspeedMs, altitudeM, pitchDeg, rollDeg,
     lastLiftKn, lastThrustKn,
     rotorRpm, rotorAngle, gearRetract, jumpCooldown,
     // 分块实时动画遥测（键为 blockIndex，直接喂给 BC_PARTS_MESH.drawVehicleVisuals）
     wheelStates,        // { [idx]: { steerAngle, spinAngle, compression, grounded } }
     hoverStates,        // { [idx]: { thrustRatio, groundDist } }
     legStates,          // { [idx]: { phase, strideOffset, grounded } }
   }
   ```

---

### 3.8 `window.BC_MAPS` (`js/maps.js` · `gameplay-engineer`)

```js
window.BC_MAPS = {
  MAP_DEFS,             // { proving_ground, skyport_city, neon_circuit }
  buildMapInstance(renderer, mapId), // -> MapInstance
};
```

`MapInstance` 结构与 `collider` 契约（供 `BC_PHYSICS`、`BC_AI`、`BC_BATTLE` 共同消费）：
```js
{
  id, def, halfSize, ceilingY,
  mesh,                 // WebGL 静态地形与建筑网格
  ringMesh,             // 试驾场空中圆环共用网格（或逐环绘制）
  clouds,               // [{ x, y, z, sx, sy, sz, speed }]
  crates,               // 可破坏掩体箱 [{ id, x, y, z, sx, sy, sz, hp, maxHp, alive, flash, color }]
  boostPads,            // [{ x, y, z, sx, sz, dx, dy, dz, power }]
  skyRings,             // 试驾场高空飞行圆环 [{ id, x, y, z, radius, axis, passed, cooldown }]
  targetSpawns,         // 试驾场靶车出生点 [{ x, y, z, yaw, patrol, archetype }]
  checkpoints,          // 竞速检查点 [{ x, y, z, yaw, radius }]
  collider: {
    halfSize,
    ceilingY,
    // 3D 射线与静态世界（地面、坡道、高架桥面与桥墩、楼体、围墙、存活掩体箱）求交
    raycast(origin, dir, maxDist),
    // -> { hit: true, t, point: Vec3, normal: Vec3, surfaceType: 'ground'|'ramp'|'platform'|'wall'|'crate' } | null
    // 球体/点与世界静态实体穿透检测（用于刚体存活块外壳碰撞）
    queryPointPenetration(worldPoint, radius),
    // -> { hit: true, normal: Vec3, depth, surfaceType } | null
    getBoostPadAt(worldPos),     // -> { dx, dy, dz, power } | null
    hasLineOfSight(p0, p1),      // -> boolean
    getGroundHeightAt(x, z, fromY = 120), // -> number
  },
}
```

---

### 3.9 `window.BC_AI` (`js/ai.js` · `gameplay-engineer`)

```js
window.BC_AI = {
  // role: 'tank' | 'maglev' | 'jet' | 'heli' | 'racer' | 'mech' | 'target_dummy'
  createAIController(vehicle, role, opts = {}), // -> AIController
  // worldContext: { mode, map, vehicles, time, checkpoints }
  updateAI(ai, vehicle, worldContext, dt),      // -> { controlInput: ControlInput, aimWorldPoint: Vec3, shouldFire: boolean }
};
```

---

### 3.10 `window.BC_GARAGE` (`js/garage.js` · `garage-engineer`)

```js
window.BC_GARAGE = {
  GarageEditor, // class
};
```

`GarageEditor` 构造与公共接口：
- `new GarageEditor(renderer, save, callbacks)`
  - `callbacks`: `{ onBlueprintChange(stats, analysis), onFeedback(msg), onSelectChange() }`
- 只读属性：`currentSlot`, `blueprint`, `tool`, `category`, `selectedPart`, `selectedColor`, `mirrorX`, `blockRot`, `blockFlip`, `showIndicators`
- 公共方法：
  - `onEnterWorkshop(isLobby = false)`
  - `rebuildVisuals()`
  - `selectSlot(index)`（0..5）
  - `renameSlot(name)`
  - `resetSlotTemplate()`
  - `clearToCore()`
  - `undo()`, `redo()`
  - `setTool(tool)`（`'place' | 'paint' | 'pick' | 'delete'`）
  - `setCategory(catId)`（6 大类之一）
  - `setPart(partId)`
  - `setColor(hex)`
  - `toggleMirror()`, `rotateBlock()`, `flipBlock()`, `toggleIndicators()`
  - `exportCurrentSlot()` -> `string`
  - `importIntoCurrentSlot(jsonStr)` -> `{ ok, msg }`
  - `handlePointerDown(x, y, button)`, `handlePointerMove(x, y)`, `handlePointerUp(x, y, button)`, `handleWheel(deltaY)`
  - `renderWorkshop(dt)`（含 CoM 琥珀球、CoT 蓝箭/球、CoL 绿球 3D 实时物理中心指示器！）
  - `renderLobbyShowcase(dt)`

---

### 3.11 `window.BC_BATTLE` (`js/battle.js` · `gameplay-engineer`)

```js
window.BC_BATTLE = {
  BattleEngine, // class
};
```

`BattleEngine` 构造与公共接口：
- `new BattleEngine(renderer, overlayCanvas, minimapCanvas, save, callbacks)`
  - `callbacks`: `{ onToast(text), onKillFeed(items), onHudUpdate(hudSnapshot), onGameOver(result) }`
- 属性：`active`, `paused`, `mode`, `mapId`, `pointerLocked`
- 公共方法：
  - `start(mode, mapId)`（`mode`: `'sandbox' | 'team' | 'deathmatch' | 'race'`）
  - `stop()`
  - `setPaused(paused)`
  - `toggleCameraMode()`（`'chase' | 'fps' | 'orbit'`）
  - `toggleGyroAssist()`
  - `triggerFlipUpright()`
  - `sandboxResetPosition()`（试驾场一键回跑道起点）
  - `sandboxRespawnTargets()`（试驾场一键刷新所有靶车与圆环）
  - `update(dt)`, `render(dt)`
  - 输入方法：`onKeyDown(code)`, `onKeyUp(code)`, `onMouseMove(dx, dy, buttons)`, `onMouseDown(button)`, `onMouseUp(button)`, `onWheel(deltaY)`, `onPointerLockChange(locked)`, `onBlur()`

`hudSnapshot` 结构（每帧传给 `callbacks.onHudUpdate`）：
```js
{
  mode, modeLabel, mapName, matchTime, timeLimit,
  scoreBlue, scoreRed, scoreGoal,
  raceRank, raceTotal, raceLap, raceTotalLaps, raceCountdown,
  alive, respawnTimer,
  vehicleName, className, controlProfile,
  hp, maxHp, shield, shieldMax, aliveBlocks, totalBlocks,
  energy, energyMax, heat, heatMax, overheated,
  speedKmh, airspeedMs, altitudeM, pitchDeg, rollDeg,
  liftKn, thrustKn, gyroAssist, cameraMode, pointerLocked,
  sandboxRingsPassed, sandboxRingsTotal, sandboxTargetsDestroyed, sandboxTopSpeedKmh,
  coins, gems,
}
```

`result` 结构（对局结束传给 `callbacks.onGameOver`）：
```js
{
  won, subtitle, mode,
  scoreBlue, scoreRed, kills, damage, accuracy,
  raceRank, raceTimeSec,
  coinsEarned, gemsEarned, xpEarned,
}
```

---

### 3.12 `window.BC_APP` (`js/main.js` · `ui-integrator`)

- 挂载 `window.BC_APP = { save, renderer, garage, battle, switchView, startBattle }` 便于调试与自检。
- DOM 画布固定 ID：
  - `#gl-canvas`（WebGL 主画布）
  - `#overlay-canvas`（2D 准星、飞行姿态地平仪、伤害飘字、敌方指示箭头）
  - `#minimap-canvas`（右上角小地图，`148×148`）
- 视图枚举：`'lobby' | 'garage' | 'chests' | 'battle'`。
- 所有交互按钮均先触发 `BC_AUDIO.unlock()`，确保浏览器自动播放策略下音效立即生效。

---

## 4. 并行开发自检清单（合并验收标准）

1. **离线纯静态启动**：双击 `index.html`（`file://`）零控制台报错，WebGL 正常渲染大厅 3D 载具展台。
2. **6 大类 40 部件完整闭环**：`BC_DATA.PART_TYPES`、`BC_PARTS_MESH`、`BC_PHYSICS`、`BC_GARAGE` 对全部 40 个 `id` 100% 一致，无 `undefined` 回退。
3. **6 套预设即刻可用**：切换 6 个车位均满足连通性、在 `GRID_LIMIT` 范围内，且在试驾场可立即正常行驶/悬浮/起飞/悬停/步行。
4. **真实物理验证**：
   - 坦克开炮车体产生肉眼可见后坐力点头；
   - 磁悬浮艇驶过波浪坡与障碍坡保持气垫悬停不触底；
   - 固定翼喷气战机在试驾场跑道加速拉起机头真正升空、压坡度转弯与穿环；
   - 直升机 `Space` 垂直起飞、`W` 前倾加速，尾桨被击毁后失去偏航稳定；
   - 载具外侧块被打断时产生级联脱落飞散残骸，并即时重算质心无视觉跳变。
5. **4 模式 + 3 地图完整流转**：`sandbox` / `team` / `deathmatch` / `race` 与 `proving_ground` / `skyport_city` / `neon_circuit` 均可正常进入、暂停、结算并写入 `localStorage`。
