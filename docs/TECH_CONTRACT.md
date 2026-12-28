# Blocky Cars 离线重制版（v4.0）模块划分与全局接口契约 (`TECH_CONTRACT.md`)

> **用途**：本契约是 v4.0 升级中 5 名并行工程师（`phys-engineer`、`art-voxel`、`garage-engineer`、`gameplay-engineer`、`ui-integrator`）及离线贴图资产管线（`js/textures.js`）的唯一单一真相源（SSOT）。  
> **铁律**：
> 1. **100% 离线零构建**：禁止 ES Modules (`import`/`export`)、禁止任何外部 CDN/字体/图片 URL，所有贴图以内联 Base64 Data URI 打包进 `js/textures.js`，双击 `index.html`（`file://`）零 CORS 报错直接运行。
> 2. **严格文件边界**：每名工程师只编辑自己名下文件，绝不触碰他人文件或由协调者/资产管线维护的 `js/textures.js`。
> 3. **严格遵守接口签名、6 向编码与 52B 顶点步幅契约**：所有跨模块数据结构与调用必须 100% 对齐本文档。

---

## 1. 文件所有权与 `<script>` 加载顺序（v4.0）

### 1.1 文件所有权总表（零重叠）

| 角色 / 工程师 | 拥有文件（仅限下列文件） | 导出全局命名空间 | v4.0 核心职责 |
|---|---|---|---|
| **资产管线（协调者维护）** | `js/textures.js` | `window.BC_TEXTURES` | 离线 `4×4`（512×512，单格 128px）无缝体素贴图图集 Base64 Data URI、`TEX` 索引常量表与 CSS Sprite 定位工具（只读依赖，5 名工程师勿修改） |
| **`phys-engineer`** | `js/math.js`<br>`js/physics.js` | `window.BC_MATH`<br>`window.BC_PHYSICS` | 新增 6 向朝向数学 API（`normalizeDir`/`dirToVecLocal`/`dirToQuatLocal`/`cycleDir6`/`mirrorDirX`/`DIR_*`）；升级 6-DOF 刚体物理全面支持 6 向喷气矢量推力（含 VTOL 朝上与下压朝下）及 6 向部件零 NaN 兼容 |
| **`art-voxel`** | `js/renderer.js`<br>`js/voxel-parts.js`<br>`js/audio.js` | `window.BC_RENDERER`<br>`window.BC_PARTS_MESH`<br>`window.BC_AUDIO` | WebGL1 52B 顶点格式（新增 `aTexId`）与离线 `uAtlas` 贴图采样、`MeshBuilder` 新增 `setTex`/`boxFaces`/`setLocalTransform`/`clearLocalTransform`；40 种零件全面贴图化并按 `dirToQuatLocal(dir)` 支持 6 向渲染与半透明虚影预览；程序化音效 |
| **`garage-engineer`** | `js/data.js`<br>`js/chest.js`<br>`js/garage.js` | `window.BC_DATA`<br>`window.BC_PROGRESSION`<br>`window.BC_GARAGE` | 取消 16 色自定义涂装，为 40 种部件绑定 `defaultColor` 与 `texId`；蓝图支持 `dir: 0..5` 向下兼容 `rot`；v4 车库实现 3 工具（`place`/`rotate`/`remove`）、放置前真实 3D 网格虚影预览、放置后聚焦单击 6 向旋转及 6 向直选 API |
| **`gameplay-engineer`** | `js/maps.js`<br>`js/ai.js`<br>`js/battle.js` | `window.BC_MAPS`<br>`window.BC_AI`<br>`window.BC_BATTLE` | 3 张地图全面扩容（`halfSize = 185/140/165`）并贴图化构建体素生态草地山丘、树木、石砖堡垒、沥青路、幕墙摩天楼、霓虹看台、木箱与远山天际线；战斗保留载具固有贴图色改用队标区分阵营、6 向武器瞄准解算、带贴图木箱渲染与优化追尾尾焰视野 |
| **`ui-integrator`** | `index.html`<br>`css/style.css`<br>`js/main.js` | `window.BC_APP` | 新增 `js/textures.js` 严格加载顺序；移除调色板/涂装 UI；升级 3 态工具栏（搭建/旋转/拆除）+ 6 向快捷按钮条（前/后/左/右/上/下）；零件卡接入图集 CSS Sprite 贴图底纹与稀有度边框；更新大厅大尺度生态地图卡片 |

> **废弃文件说明**：原仓库遗留的 `js/skin-editor.js` 不再使用，`index.html` 中不得加载。

### 1.2 `index.html` 严格 `<script>` 加载顺序（13 个脚本，严格无环 DAG）

```html
<script src="js/math.js"></script>         <!-- 1.  window.BC_MATH        (无依赖) -->
<script src="js/audio.js"></script>        <!-- 2.  window.BC_AUDIO       (无依赖) -->
<script src="js/textures.js"></script>     <!-- 3.  window.BC_TEXTURES    (无依赖，v4.0 新增) -->
<script src="js/data.js"></script>         <!-- 4.  window.BC_DATA        (可选依赖 BC_MATH, BC_TEXTURES) -->
<script src="js/chest.js"></script>        <!-- 5.  window.BC_PROGRESSION (依赖 BC_DATA, BC_AUDIO) -->
<script src="js/renderer.js"></script>     <!-- 6.  window.BC_RENDERER    (依赖 BC_MATH, BC_TEXTURES) -->
<script src="js/voxel-parts.js"></script>  <!-- 7.  window.BC_PARTS_MESH  (依赖 BC_MATH, BC_TEXTURES, BC_RENDERER, BC_DATA) -->
<script src="js/physics.js"></script>      <!-- 8.  window.BC_PHYSICS     (依赖 BC_MATH, BC_DATA) -->
<script src="js/maps.js"></script>         <!-- 9.  window.BC_MAPS        (依赖 BC_MATH, BC_TEXTURES, BC_RENDERER) -->
<script src="js/garage.js"></script>       <!-- 10. window.BC_GARAGE      (依赖 BC_MATH, BC_DATA, BC_PROGRESSION, BC_RENDERER, BC_PARTS_MESH, BC_PHYSICS, BC_AUDIO) -->
<script src="js/ai.js"></script>           <!-- 11. window.BC_AI          (依赖 BC_MATH, BC_DATA, BC_MAPS) -->
<script src="js/battle.js"></script>       <!-- 12. window.BC_BATTLE      (依赖 BC_MATH, BC_DATA, BC_AUDIO, BC_RENDERER, BC_PARTS_MESH, BC_PHYSICS, BC_MAPS, BC_AI) -->
<script src="js/main.js"></script>         <!-- 13. window.BC_APP         (依赖全部) -->
```

---

## 2. 全局坐标系、6 向朝向编码与质心对齐规范

1. **右手 3D 坐标系**：
   - `+Y` = 竖直向上（天空）
   - `+Z` = 载具正前方（车头 / 机头朝向）
   - `+X` = 载具左侧（`-X` = 载具右侧；验证：`(+Z) × (+Y) = (-X)` 为右）
2. **四元数与欧拉角约定**：
   - 四元数 `[x, y, z, w]`，单位元 `[0, 0, 0, 1]`，表示从**机体局部空间 → 世界空间**旋转。
   - `+yaw`（绕 `+Y`）向左转；`+pitch`（绕局部 `+X`）机头下压（抬头爬升为 `-pitch`，仪表盘 `pitchDeg` 取反使抬头为正）；`+roll`（绕局部 `+Z`）向右压坡度。
3. **6 向朝向编码（`dir: 0..5`，100% 向下兼容旧 `rot: 0..3`）**：
   - 蓝图方块标准结构：`{ x: int, y: int, z: int, t: string, c: string, dir: 0..5, rot: dir < 4 ? dir : 0, flip: false }`
   - 六向权威映射表：

| `dir` | 方向名 (`DIR_LABELS`) | 简称 (`DIR_SHORT`) | `dirToVecLocal(dir)` | `dirToQuatLocal(dir)` | `mirrorDirX(dir)` | `cycleDir6(dir)` 下一个 |
|---:|---|---|---|---|---:|---:|
| `0` | `朝前 (+Z)` | `前` | `[0, 0, 1]` | `[0, 0, 0, 1]` | `0` | `2`（后） |
| `1` | `朝左 (+X)` | `左` | `[1, 0, 0]` | `fromAxisAngle([0,1,0], +PI/2)` | `3` | `3`（右） |
| `2` | `朝后 (-Z)` | `后` | `[0, 0, -1]` | `fromAxisAngle([0,1,0], PI)` | `2` | `1`（左） |
| `3` | `朝右 (-X)` | `右` | `[-1, 0, 0]` | `fromAxisAngle([0,1,0], -PI/2)` | `1` | `4`（上） |
| `4` | `朝上 (+Y)` | `上` | `[0, 1, 0]` | `fromAxisAngle([1,0,0], -PI/2)` | `4` | `5`（下） |
| `5` | `朝下 (-Y)` | `下` | `[0, -1, 0]` | `fromAxisAngle([1,0,0], +PI/2)` | `5` | `0`（前） |

   - 校验：`dirToQuatLocal(dir)` 将基准前向 `[0, 0, 1]` 严格旋转至 `dirToVecLocal(dir)`；UI 显示与旋转循环顺序固定为 `DIR_ORDER_UI = [0, 2, 1, 3, 4, 5]`（前→后→左→右→上→下）。
   - `flip` 字段在 v4.0 蓝图中保持 `false` 兼容旧蓝图，日常朝向统一由 `dir: 0..5` 表达。
4. **物理质心 (`body.pos`) 与蓝图网格原点零跳变对齐**：
   - `blueprintOriginWorld = Vec3.sub(body.pos, Quat.rotateVec3(body.quat, body.comLocal))`。
   - 方块损毁重算质心时，`BC_PHYSICS.recomputeMassProperties(body, true)` 将 `body.pos` 同步平移 `+Quat.rotateVec3(body.quat, Δcom)`，画面零瞬移抖动。

---

## 3. 各命名空间精确 API 契约（v4.0）

### 3.1 `window.BC_MATH` (`js/math.js` · `phys-engineer`)

在 v3.0 全部已有导出（`clamp`, `lerp`, `normAngle`, `lerpAngle`, `rotY90`, `rotToDirLocal`, `Vec3`, `Quat`, `Mat4`, `raycastAABB`）基础上，**v4.0 新增以下必需导出**：

```js
window.BC_MATH = {
  // ...v3.0 全部已有数学导出保持完全兼容...

  // === v4.0 6 向朝向常量与函数 ===
  DIR_ORDER_UI: [0, 2, 1, 3, 4, 5],
  DIR_LABELS: ['朝前 (+Z)', '朝左 (+X)', '朝后 (-Z)', '朝右 (-X)', '朝上 (+Y)', '朝下 (-Y)'],
  DIR_SHORT: ['前', '左', '后', '右', '上', '下'],

  // 兼容传入数字 dir 或方块对象 { dir?, rot? }，始终返回 0..5 整数
  normalizeDir(blockOrDir),

  // 返回方向对应的局部单位向量 [dx, dy, dz]
  dirToVecLocal(dir),

  // 返回将基准 +Z 旋转到 dir 方向的局部单位四元数 [qx, qy, qz, qw]
  dirToQuatLocal(dir),

  // 按 前(0) -> 后(2) -> 左(1) -> 右(3) -> 上(4) -> 下(5) -> 前(0) 循环
  // 查表实现：const NEXT = [2, 3, 1, 4, 5, 0]; return NEXT[normalizeDir(dir)];
  cycleDir6(dir),

  // X 轴左右镜像方向映射：[0, 3, 2, 1, 4, 5][normalizeDir(dir)]
  mirrorDirX(dir),
};
```

---

### 3.2 `window.BC_AUDIO` (`js/audio.js` · `art-voxel`)

接口与 v3.0 保持完全一致（保留 `paint()` 空安全兼容或复用为轻微提示音，不影响任何调用方）：
`unlock()`, `setMuted(m)`, `isMuted()`, `fire(weaponId, gain)`, `hit(isKill)`, `blockBreak(gain)`, `explosion(gain)`, `collision(intensity)`, `boost(gain)`, `jump(gain)`, `ringPass()`, `place()`, `remove()`, `paint()`, `click()`, `pickup()`, `countdown(isGo)`, `lap()`, `chestOpen()`, `victory()`, `defeat()`, `updateEngineSound(telemetry)`。

---

### 3.3 `window.BC_TEXTURES` (`js/textures.js` · 离线 4×4 贴图图集，v4.0 新增)

```js
window.BC_TEXTURES = {
  COLS: 4,
  ROWS: 4,
  TILE_PX: 128,
  TEX: {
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
  },
  ATLAS_URI: 'data:image/png;base64,...', // 512x512 离线内联图集，零网络请求、file:// 零 CORS
  // 供零件卡片 CSS background-size: 400% 400% 使用的定位字符串，例如 "33.3333% 0%"
  // col = texId % 4, row = Math.floor(texId / 4)
  // xPct = (col / 3) * 100, yPct = (row / 3) * 100
  getCssBgPosition(texId), // -> string (texId < 0 返回 "0% 0%")
};
```

---

### 3.4 `window.BC_DATA` (`js/data.js` · `garage-engineer`)

#### v4.0 关键变更
1. **取消自定义涂装**：不再需要 `PALETTE` 调色板 UI（可保留空兼容或不再由 UI 使用），**所有 40 种 `PART_TYPES[id]` 必须包含以下两项新字段**：
   - `texId`: `number`（取自 `BC_TEXTURES.TEX`，`0..15`）
   - `defaultColor`: `string`（十六进制固有色偏，**偏向中高明度如 `#e2e8f0`/`#f8fafc`/`#bae6fd` 等**，用于与图集纹理相乘而不致过暗；完整映射表见 `DESIGN_SPEC.md` §2.3！）
2. **蓝图与存档兼容**：
   - `SAVE_KEY = 'blocky_cars_offline_v4'`（`loadSave()` 优先读 v4，若不存在则自动尝试读取 `blocky_cars_offline_v3` 并无损迁移货币、等级、解锁、任务、车位蓝图）。
   - `cloneBlocks(blocks)` 统一规范化每个方块为：
     `{ x, y, z, t, c: bk.c || getPartDef(bk.t).defaultColor, dir, rot: dir < 4 ? dir : 0, flip: Boolean(bk.flip) }`
     其中 `dir = BC_MATH.normalizeDir(bk)`。
   - **6 套预设 (`DEFAULT_SLOTS`) 与 `AI_ARCHETYPES`** 的每个方块均使用各部件固有 `defaultColor`（不依赖手动涂装色）及规范的 `dir: 0..5`。
3. 其余导出（`GRID_LIMIT`, `MAX_BLOCKS`, `PART_CATEGORIES`, `PART_TYPES`, `RARITY_INFO`, `DEFAULT_UNLOCKED_PARTS`, `DEFAULT_SLOTS`, `AI_ARCHETYPES`, `CHESTS`, `MISSION_TEMPLATES`, `blockKey`, `getPartDef`, `getPartLevel`, `getPartMultiplier`, `findConnectedSet`, `isConnectedWithout`, `computeVehicleStats`, `loadSave`, `persistSave`, `addXp`, `recordMissionProgress`, `exportBlueprint`, `importBlueprint`）签名与返回结构保持与 v3.0 100% 兼容。

---

### 3.5 `window.BC_PROGRESSION` (`js/chest.js` · `garage-engineer`)

与 v3.0 保持完全一致：`openChest(save, chestId)`, `unlockPart(save, partId)`, `upgradePart(save, partId)`, `unlockAllSandbox(save)`, `claimMission(save, missionId)`。

---

### 3.6 `window.BC_RENDERER` (`js/renderer.js` · `art-voxel`)

#### v4.0 WebGL1 离线贴图图集与 52B 顶点步幅契约
1. **顶点缓冲格式（Stride = 52 Bytes = 13 × `gl.FLOAT`）**：
   | Attribute | 分量数 | 字节偏移 | 说明 |
   |---|---:|---:|---|
   | `aPos` | 3 | `0` | 顶点局部位置 `(x, y, z)` |
   | `aNormal` | 3 | `12` | 顶点法线 `(nx, ny, nz)` |
   | `aColor` | 3 | `24` | 固有色偏 / 顶点色 `(r, g, b)` |
   | `aUv` | 2 | `36` | 重复局部 UV `(u, v)`（着色器用 `fract(vUv)` 平铺） |
   | `aEmit` | 1 | `44` | 自发光系数 `0..1` |
   | `aTexId` | 1 | `48` | 图集瓦片索引 `-1`（纯色无贴图）或 `0..15` |

2. **离线 `uAtlas` 纹理初始化与防串色采样规范**：
   - 构造 `VoxelRenderer` 时在 `TEXTURE0` 创建 `atlasTex`，先写入 `1×1` 纯白 RGBA 像素 `[255, 255, 255, 255]` 绑定至 `uniform sampler2D uAtlas`，确保异步图片解码前首帧绝不黑屏。
   - 若 `window.BC_TEXTURES && BC_TEXTURES.ATLAS_URI` 存在，创建 `new Image()` 加载 Base64 Data URI；在 `onload` 中：
     - `gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)`（顶部行 `row = 0` 对应 `v ∈ [0, 0.25]`，与 CSS Sprite 完全一致）
     - `gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)`
     - `gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)`
     - `gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)`（近距清晰体素像素风格！）
     - `gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)`
     - `gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)`
     - **严禁调用 `generateMipmap`**（避免 WebGL1 4×4 图集跨格串色）。
   - 片元着色器瓦片采样（内置 `pad = 0.002` 半纹素内缩防止 `LINEAR` 缩小时边缘串色）：
     ```glsl
     if (vTexId >= -0.5) {
       float tid = floor(vTexId + 0.5);
       float col = mod(tid, 4.0);
       float row = floor(tid / 4.0);
       vec2 localUv = fract(vUv);
       float pad = 0.002;
       vec2 tileUv = (vec2(col, row) + mix(vec2(pad), vec2(1.0 - pad), localUv)) * 0.25;
       baseCol *= texture2D(uAtlas, tileUv).rgb;
     }
     ```
   - `uBevel` 倒角逻辑在贴图存在时适当柔化（例如与贴图并存时柔和描边，保留清晰立体体素块感）。

3. **`MeshBuilder` v4.0 扩展方法**：
   - 保留全部 v3.0 方法：`tri`, `quad`, `box`, `slope`, `slopeInner`, `slopeOuter`, `wedgeNose`, `cylinder`, `worldRamp`, `torusRing`, `build(gl)`（所有顶点发射均写入当前 `this.currentTexId`，默认 `-1`）。
   - **新增必需方法**：
     - `setTex(texId)`：设置当前后续图元使用的 `aTexId`（`texId == null ? -1 : texId`），支持链式返回 `this`。
     - `boxFaces(cx, cy, cz, sx, sy, sz, rgb, texMap, uvScaleXZ = [1, 1], uvScaleY = [1, 1], emit = 0)`：
       - 按面分别指定贴图的立方体构建器，用于体素草地山丘、建筑、木箱等。
       - `texMap` 格式：`{ top?, bottom?, side?, front?, back?, left?, right?, all? }`（优先级：单面 > `side` > `all` > 当前 `currentTexId`）。
       - **UV 方向铁律**（配合 `UNPACK_FLIP_Y_WEBGL = false`）：四个侧面（`+Z/-Z/+X/-X`）的**顶边 UV 为 `v = 0`、底边 UV 为 `v = uvScaleY`**，确保 `GRASS_SIDE` 绿色草皮垂边始终位于方块上方！
     - `setLocalTransform(cx, cy, cz, quat)`：开启局部空间变换（之后发射的每个点执行 `p' = [cx,cy,cz] + Quat.rotateVec3(quat, p)`，法线执行 `n' = Quat.rotateVec3(quat, n)`），用于将任意零件原生几何无损旋转到 6 向 `dir`！
     - `clearLocalTransform()`：清除局部变换恢复直通模式。

4. **`VoxelRenderer`** 其余方法（`setTheme`, `resize`, `setCamera`, `beginFrame`, `drawMesh`, `drawCube`, `drawSphere`, `drawCone`, `drawShadow`, `deleteMesh`, `screenToRay`, `intersectPlaneY`, `raycastBox`, `projectToScreen`）保持与 v3.0 100% 兼容，内置基础图元网格均升级为 52B 格式（`aTexId = -1`）。

---

### 3.7 `window.BC_PARTS_MESH` (`js/voxel-parts.js` · `art-voxel`)

1. **全面贴图化 + 6 向朝向构建**：
   - 全部 40 种零件在构建静态与动态子网格时，读取 `BC_DATA.getPartDef(bk.t)` 的 `texId` 与 `defaultColor`（辅以功能细节辅色，如炮管用 `TEX.GUNMETAL`、胎面用 `TEX.TREAD`、发光条用 `TEX.NEON_GRID`/`TEX.TECH` 或纯自发光 `TEX.NONE`）。
   - 静态零件与动态零件底座统一按 `dir = BC_MATH.normalizeDir(bk)` 与 `qDir = BC_MATH.dirToQuatLocal(dir)` 正确定向（使用 `mb.setLocalTransform(x, y, z, qDir)` / `mb.clearLocalTransform()`）；`dynamicParts[i]` 新增记录 `dir` 与 `dirQuat`！
   - 喷气引擎 (`jet_engine`, `afterburner`) 的 `thrustDirLocal = BC_MATH.dirToVecLocal(dir)`，尾喷火焰锥沿 `-thrustDirLocal` 严格反向喷出（朝上 VTOL 喷气火焰向下喷！朝下压迫喷气火焰向上喷！）。
   - 武器炮塔记录安装基座四元数 `dirQuat = BC_MATH.dirToQuatLocal(dir)`，渲染炮塔偏航/俯仰与计算炮口位置均在 `dirQuat` 基座坐标系内完成。
2. **车库 3D 虚影预览支持**：
   - `buildVehicleVisuals(renderer, blocks, { aliveOnly, garagePreview })` 与 `drawVehicleVisuals(renderer, visuals, transform, animState, opts)` 必须完整支持 `opts = { alpha, tint, unlit }`：
     - 当 `opts.alpha !== undefined && opts.alpha < 1` 时，对 `hullMesh`、`glassMesh` 以及所有 `dynamicParts` 子网格统一叠加 `alpha`、`tint` 并设置 `depthWrite: false`，确保车库放置前预览能以清晰半透明真实 3D 模型呈现在任意位置！
   - 额外导出 `BC_PARTS_MESH.buildPartPreviewVisuals`（可选别名，直接调用 `buildVehicleVisuals(renderer, previewBlocks, { garagePreview: true })` 即可）。

---

### 3.8 `window.BC_PHYSICS` (`js/physics.js` · `phys-engineer`)

1. **6 向推进与无 NaN 兼容**：
   - `analyzeVehicleLayout(blocks, save)` 与 `stepVehicle(body, input, mapCollider, dt)` 统一通过 `BC_MATH.normalizeDir(bk)` 与 `BC_MATH.dirToVecLocal(dir)` / `BC_MATH.dirToQuatLocal(dir)` 读取方块朝向：
     - **喷气 (`jet_engine`, `afterburner`)**：推力方向 `dirLocal = BC_MATH.dirToVecLocal(dir)`。
       - 朝前(`0`) / 朝后(`2`)：响应油门与加力推进/反推；
       - 朝左(`1`) / 朝右(`3`)：按 `strafe` 或 `boost` 提供侧向矢量推力；
       - 朝上(`4`, VTOL)：响应 `vertical > 0`、`boost` 或油门产生真实竖直向上推力（可造纯喷气垂直起降飞行器！）；
       - 朝下(`5`, Downforce)：高速前进/加力时将车体下压贴地，大幅增强过弯抓地力！
       - 推力点偏移质心产生真实 3D 俯仰/偏航/滚转力矩（经过安全钳制防发散）。
     - **旋翼 (`heli_rotor`)**：升力轴按 `Quat.rotateVec3(dirToQuatLocal(dir), [0, 1, 0])` 决定（默认 `dir < 4` 保持 `[0, 1, 0]` 竖直升力；`dir = 4/5` 时转为水平推进螺旋桨，无奇异值/NaN）。
     - **轮履 / 磁悬 / 悬浮垫 / 机甲腿 / 机翼 / 尾翼**：完整兼容 `dir: 0..5`，任何朝向安装均保证安全无 `NaN`/`Infinity`。
2. 其余 `BC_PHYSICS` API 签名与 `RigidVehicleBody` / `LayoutAnalysis` / `ControlInput` 字段与 v3.0 100% 兼容。

---

### 3.9 `window.BC_GARAGE` (`js/garage.js` · `garage-engineer`)

#### v4.0 车库编辑器契约变更
- **工具枚举（3 项）**：`tool ∈ { 'place', 'rotate', 'remove' }`（彻底移除 `'paint'`、`'pick'`、`selectedColor`、`setColor()`）。
- **默认朝向状态**：`blockDir`（`0..5`，默认 `0`），同时维护 `focusedBlockKey`（刚放置或刚旋转的非核心方块 `"x,y,z"`，或 `null`）。
- **新增回调**：
  - `callbacks`: `{ onBlueprintChange(stats, analysis), onFeedback(msg), onSelectChange(), onFocusChange(info) }`
- **精确交互状态机**：
  1. **`place` 模式悬停逻辑**：
     - 对所有已有方块做射线拾取；若命中某个方块 `bk` 且 `blockKey(bk) === this.focusedBlockKey`、非 `core` 且未按住 `Shift`：
       - `this.hover = { action: 'rotate_focused', x: bk.x, y: bk.y, z: bk.z, hitIdx }`；
       - 渲染该焦点块的 3D 高亮线框 + 朝向指示箭头（沿 `dirToVecLocal(bk.dir)`）；
       - 左键单击直接调用 `this.cycleFocusedBlockDir()`！
     - 否则若命中方块面（或地面网格 `y = 0`）：
       - `this.hover = { action: 'place', x: nx, y: ny, z: nz, hitIdx }`；
       - 校验边界、占位与邻接连通性得 `valid`；
       - **使用缓存的 `BC_PARTS_MESH.buildVehicleVisuals(renderer, previewBlocks, { garagePreview: true })`** 构建真实 3D 预览网格（含对称镜像块，`dir = mirrorDirX(blockDir)`），并以 `BC_PARTS_MESH.drawVehicleVisuals(renderer, previewVisuals, { blueprintOriginWorld:[0,0,0], quat:[0,0,0,1] }, animState, { alpha: 0.60, tint: valid ? [0.65, 1.0, 0.85] : [1.0, 0.35, 0.35] })` 绘制！
       - 左键单击落块（使用部件固有 `defaultColor` 与当前 `blockDir`），并将新落主块设为 `focusedBlockKey`，触发 `onFocusChange(this.getFocusedBlockInfo())`。
  2. **`rotate` 模式悬停逻辑**：
     - 射线命中任意非 `core` 方块时，`this.hover = { action: 'rotate', x: bk.x, y: bk.y, z: bk.z, hitIdx }`，渲染高亮与朝向箭头；
     - 左键单击选中为 `focusedBlockKey` 并调用 `cycleFocusedBlockDir()`（镜像开启时同步将 `(-x, y, z)` 对称块设为 `mirrorDirX(newDir)`）。
  3. **`remove` 模式（或右键快捷拆除）**：
     - 命中非 `core` 方块红色高亮，单击拆除并检查连通性；若拆除了焦点块则清空 `focusedBlockKey` 并通知 `onFocusChange(null)`。
- **v4.0 `GarageEditor` 公开方法清单**：
  - 保留：`onEnterWorkshop(isLobby)`, `rebuildVisuals()`, `selectSlot(index)`, `renameSlot(name)`, `resetSlotTemplate()`, `clearToCore()`, `undo()`, `redo()`, `setTool(tool)`, `setCategory(catId)`, `setPart(partId)`, `toggleMirror()`, `rotateBlock()`, `toggleIndicators()`, `exportCurrentSlot()`, `importIntoCurrentSlot(jsonStr)`, `handlePointerDown(x, y, button, shiftKey?)`, `handlePointerMove(x, y, shiftKey?)`, `handlePointerUp(x, y, button, shiftKey?)`, `handleWheel(deltaY)`, `renderWorkshop(dt)`, `renderLobbyShowcase(dt)`。
  - **v4.0 新增必需方法**：
    - `setFocusedBlockDir(dir)`：将 `dir` 规范化至 `0..5`；若存在有效 `focusedBlockKey` 则直接修改该焦点块（及镜像对称块 `mirrorDirX(dir)`）的 `dir` 并入撤销栈、重建网格、通知 `onFocusChange`；同时更新 `this.blockDir = dir`；若无焦点块则直接更新待放朝向 `this.blockDir = dir` 并通知 `onFocusChange`。
    - `cycleFocusedBlockDir()`：将当前焦点块（或待放 `blockDir`）按 `BC_MATH.cycleDir6` 顺次切换至下一方向（同步镜像块），入撤销栈并触发 `onFocusChange`。
    - `getFocusedBlockInfo()`：返回 `{ key, blockIndex, partId, partName, dir, dirLabel, dirShort, isMirrorPaired, isDefaultPlacement }`（若无焦点块，可返回 `null` 或 `isDefaultPlacement: true` 携带当前 `blockDir`；UI 侧通过 `info ? info.dir : garage.blockDir` 安全高亮 6 向按钮条！）。
  - 兼容保留 `setShiftHeld(held)` 以便键盘按下/松开 `Shift` 时实时切换悬停态（`rotate_focused` ↔ `place`）。

---

### 3.10 `window.BC_MAPS` (`js/maps.js` · `gameplay-engineer`)

- 3 张地图新尺度与生态贴图风格：
  - `proving_ground`：`halfSize = 185`, `ceilingY = 130`
  - `skyport_city`：`halfSize = 140`, `ceilingY = 125`
  - `neon_circuit`：`halfSize = 165`, `ceilingY = 115`
- 统一使用 `BC_RENDERER.MeshBuilder` 的 `setTex` / `boxFaces` 与 `BC_TEXTURES.TEX` 构建全部环境体素几何：
  - 阶梯状草皮/泥岩体素山丘（`GRASS_TOP` 顶面 + `GRASS_SIDE` 侧面 + `DIRT_ROCK` 基层与岩壁）；
  - 体素树木（`WOOD` 树干 + `GRASS_TOP` 分层树冠）；
  - 沥青跑道/道路/赛道（`ASPHALT`）、城市玻璃幕墙大楼（`URBAN_WALL`）、石砖堡垒与桥墩（`STONE_BRICK`）、霓虹护栏与看台（`NEON_GRID`）、远山/天际线轮廓；
  - `MapInstance` 新增导出 `crateMesh`（1×1×1 绑定 `TEX.CRATE` 贴图的独立木箱网格），供 `battle.js` 渲染可破坏木箱（销毁时在 `battle._cleanup()` 一并释放）。
- `MapInstance.collider`（`raycast` / `queryPointPenetration` / `getBoostPadAt` / `hasLineOfSight` / `getGroundHeightAt`）必须完整覆盖新增的阶梯山丘、树木、石砖堡垒与扩容边界，保证陆地车可爬阶梯/绕树、磁悬可贴坡起伏、飞行器可越山穿林。

---

### 3.11 `window.BC_AI` (`js/ai.js`) & `window.BC_BATTLE` (`js/battle.js` · `gameplay-engineer`)

- **`recolorBlueprintForTeam` 变更**：保留所有方块的固有贴图色 `defaultColor`（不再把敌方/友方整车刷成纯红纯蓝）；在 2D HUD Overlay 中为每台可见载具绘制清晰的**阵营色悬浮队标/名称/血条**（蓝队 `#38bdf8`、红队 `#fb7185`、死斗对手 `#f59e0b`、靶车 `#facc15`）及小地图阵营圆点。
- **6 向武器解算**：每个武器部件以 `dirQuat = BC_MATH.dirToQuatLocal(BC_MATH.normalizeDir(bk))` 作为炮塔局部安装基准，将瞄准目标转换到炮塔安装局部空间计算 `yawLocal` / `pitchLocal` 与炮口世界发射方向，支持侧挂、后置、朝上防空炮、倒挂机腹炮。
- **带贴图木箱**：战斗中渲染可破坏木箱使用 `map.crateMesh`（带 `TEX.CRATE` 贴图与受击白闪）。
- **追尾尾焰视野优化**：玩家自身喷气/加力烟雾粒子在追尾镜头附近适当缩小半径与降低不透明度，确保 200+ km/h 冲刺时前方视野通透清晰。
- `BattleEngine` 所有公开方法与 `hudSnapshot` / `result` 契约与 v3.0 100% 兼容。

---

### 3.12 `window.BC_APP` (`index.html`, `css/style.css`, `js/main.js` · `ui-integrator`)

1. **`index.html`**：
   - 严格按 §1.2 顺序引入 13 个脚本（`js/textures.js` 位于 `js/audio.js` 之后、`js/data.js` 之前）。
   - 彻底移除 `#palette-strip` / 颜色色板节点与「涂装」按钮。
   - 车库工具栏仅保留 3 态按钮：`搭建 (1)` (`data-tool="place"`)、`旋转 (2/R)` (`data-tool="rotate"`)、`拆除 (3/X)` (`data-tool="remove"`)，紧随其下新增 **6 向快捷朝向条**（按 `BC_MATH.DIR_ORDER_UI = [0, 2, 1, 3, 4, 5]` 渲染 `前 / 后 / 左 / 右 / 上 / 下` 6 枚按钮及当前焦点部件提示文本）。
   - 保留离线内联 SVG favicon（零 404）。
2. **`css/style.css`**：
   - 零件卡片引入像素体素贴图缩略图（`.part-thumb` 使用 `background-image: url(BC_TEXTURES.ATLAS_URI); background-size: 400% 400%; image-rendering: pixelated;` + `BC_TEXTURES.getCssBgPosition(part.texId)`），叠加稀有度边框光效（普通灰蓝、稀有天青、史诗紫晶、传奇流金）与固有色角标。
   - 6 向快捷按钮条简洁单行紧凑排布，清晰显示激活态；大厅 3 张地图卡展示新生态主题与扩容尺寸标注。
3. **`js/main.js`**：
   - 移除所有调色板与 `paint` 绑定；将键盘 `1/2/3/R/X` 绑定到 `place`/`rotate`/`remove` 与 `cycleFocusedBlockDir()`，监听 `Shift` 按下/松开调用 `garage.setShiftHeld(...)`。
   - 监听 `garage` 的 `onFocusChange(info)` 实时刷新 6 向快捷条激活按钮与焦点部件说明；点击 6 向按钮调用 `garage.setFocusedBlockDir(dir)`。
   - 点击当前已选中的部件卡可快捷切入 `rotate` 模式或保持清晰状态提示；继续保留竞速 `3 → 2 → 1 → GO!` 精确倒计时、6 车位切换、宝箱、任务与全解锁按钮。

---

## 4. v4.0 并行开发与验收清单

1. **离线零报错**：双击 `index.html`（`file://`）或本地 HTTP 启动，控制台错误 0、WebGL 错误 0、网络失败 0，16 格 Base64 贴图图集瞬间加载无 CORS 污染、无跨格串色。
2. **体素贴图全覆盖**：40 种载具零件、3 张大尺度生态地图（草丘/树/石砖/沥青/幕墙/霓虹/木箱）与车库零件卡片雪碧缩略图均清晰呈现对应像素贴图，无纯色塑料感或过暗发黑。
3. **车库全新交互全通过**：
   - 无调色板、无涂装工具；
   - `place` 模式悬停网格呈现**真实部件 3D 半透明虚影**（含对称镜像）；
   - 放置方块后不移鼠直接左键单击，按 `前→后→左→右→上→下` 6 向循环旋转并镜像同步；
   - `rotate` 模式单击任意非核心块均可 6 向旋转；底部 6 向快捷按钮点击精准生效。
4. **6 向物理验证**：朝上安装喷气引擎可产生 VTOL 垂直升空推力，朝下安装可产生下压力；任意 6 向旋转部件在物理步进 200+ 步内零 `NaN`、不炸飞。
5. **大尺度生态地图与团队辨识**：3 张地图扩容至 `185 / 140 / 165` 半宽且碰撞完全贴合地形与山丘树木；4v4 团战各载具保留原材质贴图，阵营悬浮队标/血条/小地图清晰易辨。
