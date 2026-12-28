/* Blocky Cars Offline v4.0 — Expanded Textured Ecological 3D Maps & Unified Physics Collider
   Exports: window.BC_MAPS = { MAP_DEFS, buildMapInstance }
   Maps: proving_ground (halfSize=185), skyport_city (halfSize=140), neon_circuit (halfSize=165) */
(function (global) {
  'use strict';

  function clamp(v, min, max) {
    return v < min ? min : (v > max ? max : v);
  }

  function getTex() {
    if (global.BC_TEXTURES && global.BC_TEXTURES.TEX) {
      return global.BC_TEXTURES.TEX;
    }
    return {
      NONE: -1, STEEL: 0, HEAVY_CAMO: 1, WOOD: 2, CARBON: 3, HAZARD: 4, TECH: 5, TREAD: 6,
      GRASS_TOP: 7, GRASS_SIDE: 8, DIRT_ROCK: 9, ASPHALT: 10, URBAN_WALL: 11, NEON_GRID: 12,
      CRATE: 13, STONE_BRICK: 14, GUNMETAL: 15,
    };
  }

  function hexToRgb(hex) {
    if (global.BC_RENDERER && global.BC_RENDERER.hexToRgb) {
      return global.BC_RENDERER.hexToRgb(hex);
    }
    const h = String(hex || '#94a3b8').replace('#', '');
    const n = parseInt(h.length === 3 ? h.replace(/(.)/g, '$1$1') : h, 16) || 0;
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  function shadeRgb(rgb, factor) {
    if (global.BC_RENDERER && global.BC_RENDERER.shadeRgb) {
      return global.BC_RENDERER.shadeRgb(rgb, factor);
    }
    return [
      clamp(rgb[0] * factor, 0, 1),
      clamp(rgb[1] * factor, 0, 1),
      clamp(rgb[2] * factor, 0, 1),
    ];
  }

  // Safe v4.0 MeshBuilder helpers (graceful if called against mock/minimal MeshBuilder)
  function setTexSafe(mb, texId) {
    if (mb && typeof mb.setTex === 'function') {
      mb.setTex(texId === undefined ? -1 : texId);
    }
  }

  function boxFacesSafe(mb, cx, cy, cz, sx, sy, sz, rgb, texMap, uvScaleXZ, uvScaleY, emit) {
    if (!mb) return;
    if (typeof mb.boxFaces === 'function') {
      mb.boxFaces(cx, cy, cz, sx, sy, sz, rgb, texMap, uvScaleXZ || [1, 1], uvScaleY || [1, 1], emit || 0);
    } else {
      const fallbackTex = (texMap && (texMap.all !== undefined ? texMap.all : (texMap.side !== undefined ? texMap.side : texMap.top)));
      setTexSafe(mb, fallbackTex !== undefined ? fallbackTex : -1);
      mb.box(cx, cy, cz, sx, sy, sz, rgb, emit || 0, uvScaleXZ || [1, 1]);
      setTexSafe(mb, -1);
    }
  }

  // Helper to generate paired smooth wave bumps (up-ramp + down-ramp meeting seamlessly)
  function makeWaveCourse(x, zStart, count, spacing, width, halfLen, hMin, hMax, color, texKey) {
    const ramps = [];
    for (let i = 0; i < count; i++) {
      const cz = zStart + i * spacing;
      const h = hMin + ((i % 2 === 0) ? 0 : (hMax - hMin));
      ramps.push({
        x, z: cz - halfLen * 0.5, sx: width, sz: halfLen,
        yLow: 0, yHigh: h, dir: '+z', color, texKey: texKey || 'DIRT_ROCK',
      });
      ramps.push({
        x, z: cz + halfLen * 0.5, sx: width, sz: halfLen,
        yLow: 0, yHigh: h, dir: '-z', color, texKey: texKey || 'DIRT_ROCK',
      });
    }
    return ramps;
  }

  // Helper to compute exact tangent yaw along closed checkpoint loop
  function buildLoopCheckpoints(rawPoints, defaultRadius) {
    const n = rawPoints.length;
    return rawPoints.map((pt, i) => {
      const nxt = rawPoints[(i + 1) % n];
      const yaw = pt.yaw !== undefined ? pt.yaw : Math.atan2(nxt.x - pt.x, nxt.z - pt.z);
      return {
        x: pt.x,
        y: pt.y || 0,
        z: pt.z,
        yaw,
        radius: pt.radius || defaultRadius || 15,
      };
    });
  }

  // =========================================================================
  // 3 EXPANDED v4.0 ECOLOGICAL TEXTURED 3D MAP DEFINITIONS
  // =========================================================================

  const PROVING_GROUND_RAMPS = [
    // Runway north end gentle ski-jump launch ramp (z in [98, 120], y: 0 -> 4.4)
    { x: 0, z: 109, sx: 22, sz: 22, yLow: 0, yHigh: 4.4, dir: '+z', color: '#f1f5f9', texKey: 'ASPHALT', sideTexKey: 'HAZARD' },

    // Zone B: 3-Tier Stunt Jump Arena (East)
    { x: 58, z: -36, sx: 14, sz: 18, yLow: 0, yHigh: 4.0, dir: '+z', color: '#f8fafc', texKey: 'HAZARD', sideTexKey: 'STEEL' },
    { x: 84, z: -30, sx: 14, sz: 22, yLow: 0, yHigh: 6.8, dir: '+z', color: '#f8fafc', texKey: 'HAZARD', sideTexKey: 'STEEL' },
    // Tier 2 landing deck exit ramp
    { x: 84, z: 42, sx: 16, sz: 20, yLow: 0, yHigh: 5.0, dir: '-z', color: '#e2e8f0', texKey: 'ASPHALT', sideTexKey: 'STONE_BRICK' },
    // Tier 3 Mega Stunt Launch Ramp
    { x: 112, z: -26, sx: 16, sz: 26, yLow: 0, yHigh: 10.5, dir: '+z', color: '#fef2f2', texKey: 'HAZARD', sideTexKey: 'STEEL' },
    // Observation Stone Fortress Helipad Access Ramp (x in [62, 90], y: 0 -> 8.5)
    { x: 76, z: -114, sx: 28, sz: 12, yLow: 0, yHigh: 8.5, dir: '+x', color: '#e2e8f0', texKey: 'ASPHALT', sideTexKey: 'STONE_BRICK' },

    // Zone C: Washboard Wave Track (6 smooth up/down humps at x = -56)
    ...makeWaveCourse(-56, -86, 6, 17, 14, 6.8, 1.5, 2.35, '#f5ebe0', 'DIRT_ROCK'),

    // Staggered Diagonal Moguls (alternating left/right at x = -86 and x = -100)
    { x: -86,  z: -74,   sx: 12, sz: 6.0, yLow: 0, yHigh: 2.2, dir: '+z', color: '#f5ebe0', texKey: 'DIRT_ROCK' },
    { x: -86,  z: -68,   sx: 12, sz: 6.0, yLow: 0, yHigh: 2.2, dir: '-z', color: '#f5ebe0', texKey: 'DIRT_ROCK' },
    { x: -100, z: -52,   sx: 12, sz: 6.0, yLow: 0, yHigh: 2.4, dir: '+z', color: '#f5ebe0', texKey: 'DIRT_ROCK' },
    { x: -100, z: -46,   sx: 12, sz: 6.0, yLow: 0, yHigh: 2.4, dir: '-z', color: '#f5ebe0', texKey: 'DIRT_ROCK' },
    { x: -86,  z: -30,   sx: 12, sz: 6.0, yLow: 0, yHigh: 2.3, dir: '+z', color: '#f5ebe0', texKey: 'DIRT_ROCK' },
    { x: -86,  z: -24,   sx: 12, sz: 6.0, yLow: 0, yHigh: 2.3, dir: '-z', color: '#f5ebe0', texKey: 'DIRT_ROCK' },
    { x: -100, z: -8,    sx: 12, sz: 6.0, yLow: 0, yHigh: 2.5, dir: '+z', color: '#f5ebe0', texKey: 'DIRT_ROCK' },
    { x: -100, z: -2,    sx: 12, sz: 6.0, yLow: 0, yHigh: 2.5, dir: '-z', color: '#f5ebe0', texKey: 'DIRT_ROCK' },

    // Steep Maglev & Heavy Crawler Test Bridge Ramps (x = -68, bridge deck at z = 54..78)
    { x: -68, z: 43, sx: 16, sz: 22, yLow: 0, yHigh: 6.8, dir: '+z', color: '#bae6fd', texKey: 'TECH', sideTexKey: 'STEEL' },
    { x: -68, z: 89, sx: 16, sz: 22, yLow: 0, yHigh: 6.8, dir: '-z', color: '#bae6fd', texKey: 'TECH', sideTexKey: 'STEEL' },
  ];

  const NEON_RAW_CHECKPOINTS = [
    { x: -112, y: 0,   z: -26,  radius: 16 }, // CP 0: Start/Finish straight (+Z)
    { x: -112, y: 0,   z: 52,   radius: 16 }, // CP 1: Main straight speed trap
    { x: -84,  y: 0,   z: 110,  radius: 17 }, // CP 2: NW sweeping apex
    { x: -24,  y: 0,   z: 116,  radius: 16 }, // CP 3: North overpass climb approach
    { x: 28,   y: 5.0, z: 116,  radius: 16 }, // CP 4: Elevated neon overpass crest
    { x: 106,  y: 0,   z: 98,   radius: 17 }, // CP 5: NE wide sweeping bend
    { x: 114,  y: 0,   z: 2,    radius: 17 }, // CP 6: Post-stunt-jump landing gate
    { x: 108,  y: 0,   z: -74,  radius: 17 }, // CP 7: SE fast corner entry
    { x: 64,   y: 0,   z: -116, radius: 17 }, // CP 8: South chicane entry
    { x: 6,    y: 0,   z: -86,  radius: 17 }, // CP 9: South chicane inner apex
    { x: -62,  y: 0,   z: -116, radius: 17 }, // CP 10: SW return straight
    { x: -112, y: 0,   z: -88,  radius: 17 }, // CP 11: Final corner onto main straight
  ];

  const MAP_DEFS = {
    proving_ground: {
      id: 'proving_ground',
      name: '绿茵峡谷试驾场',
      desc: '370m 生态山谷 · 248m 沥青跑道 · 阶梯草丘与树林 · 10 空中穿环与石砖靶场',
      halfSize: 185,
      ceilingY: 130,
      isSandboxMap: true,
      isRaceMap: false,
      groundTexKey: 'GRASS_TOP',
      groundTint: [0.95, 1.0, 0.94],
      horizonStyle: 'mountains',
      theme: {
        sky: [0.36, 0.72, 0.99],
        fog: [0.74, 0.88, 0.98],
        sun: [1.06, 0.98, 0.88],
        sunDir: [0.48, 0.84, 0.34],
        ground: [0.56, 0.74, 0.42],
        fogStart: 155,
        fogEnd: 460,
      },
      spawnSandbox: { x: 0, y: 1.8, z: -138, yaw: 0 },
      spawnsBlue: [
        [-10, -124, 0], [10, -124, 0], [-26, -114, 0.15], [26, -114, -0.15],
      ],
      spawnsRed: [
        [-16, 128, Math.PI], [16, 128, Math.PI], [-44, 124, Math.PI - 0.2], [44, 124, Math.PI + 0.2],
      ],
      spawnsFFA: [
        [0, -128], [0, 128], [-128, -96], [128, 96],
        [-128, 96], [128, -96], [-48, 0], [48, 0],
      ],
      spawnsRace: [
        [-5, -112, 0], [5, -112, 0], [-5, -122, 0], [5, -122, 0], [-5, -132, 0], [5, -134, 0],
      ],
      runway: { x: 0, zStart: -152, zEnd: 98, width: 24 },
      platforms: [
        // Tier-2 jump stone landing plateau
        { x: 84, z: 18, sx: 18, sz: 28, yTop: 5.0, color: '#f1f5f9', roof: '#e2e8f0', wallTexKey: 'STONE_BRICK', roofTexKey: 'ASPHALT' },
        // Stone Brick Observation Fortress & Helipad Deck
        { x: 104, z: -114, sx: 28, sz: 28, yTop: 8.5, color: '#f1f5f9', roof: '#cbd5e1', wallTexKey: 'STONE_BRICK', roofTexKey: 'STEEL', helipad: true },
        // North Stone Brick Target Range Fortress Wall & Bunker
        { x: 0, z: 150, sx: 40, sz: 14, yTop: 5.0, color: '#f1f5f9', roof: '#cbd5e1', wallTexKey: 'STONE_BRICK', roofTexKey: 'STONE_BRICK', battlements: true },
      ],
      bridges: [
        // Maglev & Suspension Elevated Test Bridge (drivable over AND under!)
        { x: -68, z: 66, sx: 18, sz: 24, yBottom: 5.2, yTop: 6.8, color: '#e2e8f0', roof: '#bae6fd', pillarColor: '#e2e8f0', deckTexKey: 'STEEL', roofTexKey: 'TECH', pillarTexKey: 'STONE_BRICK' },
      ],
      ramps: PROVING_GROUND_RAMPS,
      // Terraced Voxel Grass/Dirt Hills (boxFaces with GRASS_TOP / GRASS_SIDE / DIRT_ROCK + solid colliders!)
      hills: [
        {
          x: -146, z: -136,
          tiers: [
            { sx: 44, sz: 42, h: 4.5 },
            { sx: 32, sz: 30, h: 4.0, dx: -3, dz: -2 },
            { sx: 18, sz: 18, h: 3.5, dx: -5, dz: -4 },
          ],
        },
        {
          x: -150, z: 24,
          tiers: [
            { sx: 40, sz: 54, h: 4.2 },
            { sx: 26, sz: 38, h: 3.8, dx: -4, dz: 2 },
            { sx: 14, sz: 22, h: 3.2, dx: -6, dz: 4 },
          ],
        },
        {
          x: -138, z: 140,
          tiers: [
            { sx: 46, sz: 40, h: 4.8 },
            { sx: 30, sz: 28, h: 4.2, dx: -4, dz: 3 },
            { sx: 16, sz: 16, h: 3.6, dx: -6, dz: 5 },
          ],
        },
        {
          x: 148, z: 138,
          tiers: [
            { sx: 44, sz: 44, h: 5.0 },
            { sx: 30, sz: 30, h: 4.5, dx: 4, dz: 3 },
            { sx: 18, sz: 18, h: 4.0, dx: 6, dz: 5 },
          ],
        },
        {
          x: 154, z: 28,
          tiers: [
            { sx: 36, sz: 48, h: 4.2 },
            { sx: 24, sz: 34, h: 3.6, dx: 3, dz: 0 },
            { sx: 14, sz: 18, h: 3.0, dx: 5, dz: -2 },
          ],
        },
        {
          x: 152, z: -142,
          tiers: [
            { sx: 40, sz: 38, h: 4.5 },
            { sx: 26, sz: 24, h: 4.0, dx: 4, dz: -3 },
          ],
        },
      ],
      // 26 Voxel Trees (WOOD trunks + layered GRASS_TOP blocky foliage, completely clear of runway & jumps!)
      trees: [
        // West meadow & hilltop woods
        { x: -120, z: -116, style: 'pine', s: 1.2 },
        { x: -134, z: -96,  style: 'oak',  s: 1.1 },
        { x: -118, z: -72,  style: 'pine', s: 1.0 },
        { x: -124, z: -30,  style: 'oak',  s: 1.15 },
        { x: -122, z: 14,   style: 'pine', s: 1.25 },
        { x: -126, z: 58,   style: 'oak',  s: 1.1 },
        { x: -112, z: 102,  style: 'pine', s: 1.2 },
        { x: -94,  z: 142,  style: 'oak',  s: 1.15 },
        { x: -146, y: 12.0, z: -136, style: 'pine', s: 1.0 }, // atop SW hill!
        { x: -154, y: 11.2, z: 26,   style: 'pine', s: 1.1 }, // atop W hill!
        { x: -142, y: 12.6, z: 144,  style: 'oak',  s: 1.0 }, // atop NW hill!
        // South-west & south-east scenic groves (clear of runway |x| > 34)
        { x: -42,  z: -144, style: 'oak',  s: 1.1 },
        { x: -72,  z: -148, style: 'pine', s: 1.25 },
        { x: -98,  z: -136, style: 'oak',  s: 1.0 },
        { x: 42,   z: -146, style: 'pine', s: 1.15 },
        { x: 64,   z: -150, style: 'oak',  s: 1.1 },
        { x: 128,  z: -94,  style: 'pine', s: 1.2 },
        // East flank & hilltops (clear of x=58/84/112 jump lanes)
        { x: 142,  z: -62,  style: 'oak',  s: 1.15 },
        { x: 138,  z: -16,  style: 'pine', s: 1.2 },
        { x: 136,  z: 68,   style: 'oak',  s: 1.1 },
        { x: 122,  z: 108,  style: 'pine', s: 1.25 },
        { x: 96,   z: 144,  style: 'oak',  s: 1.1 },
        { x: 152,  y: 13.5, z: 142,  style: 'pine', s: 1.05 }, // atop NE hill!
        { x: 158,  y: 10.8, z: 28,   style: 'oak',  s: 1.0 },  // atop E hill!
        // Mid-range flank accent trees
        { x: -34,  z: -102, style: 'oak',  s: 0.95 },
        { x: 36,   z: -92,  style: 'pine', s: 1.0 },
      ],
      towers: [
        // Aerospace Control & Radar Tower near Helipad Fortress
        { x: 134, z: -116, sx: 14, sy: 32, sz: 14, color: '#f1f5f9', roof: '#38bdf8', texKey: 'URBAN_WALL', isTower: true },
        // West Valley Stone Watchtower
        { x: -142, z: -56, sx: 12, sy: 22, sz: 12, color: '#f1f5f9', roof: '#f59e0b', texKey: 'STONE_BRICK', isTower: false },
      ],
      arches: [
        // Runway Radar Speed Arch (32m clear span, 16m vertical clearance!)
        { x: 0, z: 76, spanX: 32, clearY: 16.0, thickness: 2.4, color: '#38bdf8', pillarColor: '#e2e8f0', pillarTexKey: 'STONE_BRICK' },
      ],
      boostPads: [
        // Runway takeoff accelerators
        { x: 0,   y: 0, z: -105, sx: 11, sz: 16, dx: 0, dy: 0, dz: 1, power: 30 },
        { x: 0,   y: 0, z: -32,  sx: 11, sz: 16, dx: 0, dy: 0, dz: 1, power: 30 },
        // Stunt jump approach pads
        { x: 58,  y: 0, z: -60,  sx: 9,  sz: 14, dx: 0, dy: 0, dz: 1, power: 32 },
        { x: 84,  y: 0, z: -60,  sx: 9,  sz: 14, dx: 0, dy: 0, dz: 1, power: 36 },
        { x: 112, y: 0, z: -62,  sx: 10, sz: 16, dx: 0, dy: 0, dz: 1, power: 42 },
        // Maglev bridge approach pad
        { x: -68, y: 0, z: 22,   sx: 9,  sz: 12, dx: 0, dy: 0, dz: 1, power: 28 },
      ],
      skyRings: [
        { id: 1,  x: 0,    y: 18, z: 128,  radius: 10.5, axis: 'z' },
        { id: 2,  x: 70,   y: 28, z: 122,  radius: 10.5, axis: 'x' },
        { id: 3,  x: 112,  y: 20, z: 20,   radius: 10.0, axis: 'z' },
        { id: 4,  x: 118,  y: 38, z: -74,  radius: 10.5, axis: 'z' },
        { id: 5,  x: 56,   y: 48, z: -132, radius: 10.5, axis: 'x' },
        { id: 6,  x: -48,  y: 54, z: -120, radius: 10.5, axis: 'x' },
        { id: 7,  x: -116, y: 42, z: -36,  radius: 10.5, axis: 'z' },
        { id: 8,  x: -68,  y: 28, z: 66,   radius: 10.0, axis: 'z' },
        { id: 9,  x: -24,  y: 38, z: 22,   radius: 10.5, axis: 'z' },
        { id: 10, x: 0,    y: 22, z: -62,  radius: 10.5, axis: 'z' },
      ],
      targetSpawns: [
        { x: -28, y: 2.0, z: 54,  yaw: Math.PI,        patrol: false, archetype: 'tank' },
        { x: 28,  y: 2.2, z: 54,  yaw: Math.PI,        patrol: false, archetype: 'mech' },
        { x: -34, y: 2.0, z: 102, yaw: Math.PI * 0.5,  patrol: true,  archetype: 'tank' },
        { x: 34,  y: 2.4, z: 102, yaw: -Math.PI * 0.5, patrol: true,  archetype: 'maglev' },
        { x: 74,  y: 1.8, z: 84,  yaw: Math.PI,        patrol: true,  archetype: 'racer' },
        { x: -38, y: 20.0, z: 118, yaw: Math.PI,       patrol: true,  archetype: 'heli' },
      ],
      crates: [
        // Destructible Wooden Supply Crate Towers West of runway
        { x: -25,   y: 1.1, z: 12, sx: 2.2, sy: 2.2, sz: 2.2, hp: 55, color: '#ffffff' },
        { x: -25,   y: 3.3, z: 12, sx: 2.2, sy: 2.2, sz: 2.2, hp: 55, color: '#ffffff' },
        { x: -25,   y: 5.5, z: 12, sx: 2.2, sy: 2.2, sz: 2.2, hp: 55, color: '#ffffff' },
        { x: -27.4, y: 1.1, z: 12, sx: 2.2, sy: 2.2, sz: 2.2, hp: 55, color: '#ffffff' },
        { x: -27.4, y: 3.3, z: 12, sx: 2.2, sy: 2.2, sz: 2.2, hp: 55, color: '#ffffff' },
        // Destructible Wooden Supply Crate Towers East of runway
        { x: 25,    y: 1.1, z: 12, sx: 2.2, sy: 2.2, sz: 2.2, hp: 55, color: '#ffffff' },
        { x: 25,    y: 3.3, z: 12, sx: 2.2, sy: 2.2, sz: 2.2, hp: 55, color: '#ffffff' },
        { x: 25,    y: 5.5, z: 12, sx: 2.2, sy: 2.2, sz: 2.2, hp: 55, color: '#ffffff' },
        { x: 27.4,  y: 1.1, z: 12, sx: 2.2, sy: 2.2, sz: 2.2, hp: 55, color: '#ffffff' },
        { x: 27.4,  y: 3.3, z: 12, sx: 2.2, sy: 2.2, sz: 2.2, hp: 55, color: '#ffffff' },
        // Mid-range & North Stone Fortress crates
        { x: -28, y: 1.1, z: -32, sx: 2.2, sy: 2.2, sz: 2.2, hp: 65, color: '#ffffff' },
        { x: 28,  y: 1.1, z: -32, sx: 2.2, sy: 2.2, sz: 2.2, hp: 65, color: '#ffffff' },
        { x: -10, y: 6.1, z: 148, sx: 2.2, sy: 2.2, sz: 2.2, hp: 70, color: '#ffffff' },
        { x: -4,  y: 6.1, z: 148, sx: 2.2, sy: 2.2, sz: 2.2, hp: 70, color: '#ffffff' },
        { x: 4,   y: 6.1, z: 148, sx: 2.2, sy: 2.2, sz: 2.2, hp: 70, color: '#ffffff' },
        { x: 10,  y: 6.1, z: 148, sx: 2.2, sy: 2.2, sz: 2.2, hp: 70, color: '#ffffff' },
        { x: -34, y: 1.1, z: 74,  sx: 2.2, sy: 2.2, sz: 2.2, hp: 65, color: '#ffffff' },
        { x: 34,  y: 1.1, z: 74,  sx: 2.2, sy: 2.2, sz: 2.2, hp: 65, color: '#ffffff' },
      ],
      checkpoints: buildLoopCheckpoints([
        { x: 0, y: 0, z: -80 }, { x: 0, y: 0, z: 62 }, { x: 74, y: 0, z: 102 },
        { x: 112, y: 0, z: 0 }, { x: 64, y: 0, z: -106 }, { x: -56, y: 0, z: -106 },
        { x: -68, y: 6.8, z: 66 }, { x: -42, y: 0, z: 122 },
      ], 17),
    },

    skyport_city: {
      id: 'skyport_city',
      name: '云港立体都市',
      desc: '280m 海滨立体城 · 玻璃幕墙摩天楼 · 双层立交桥 · 绿化公园与战术货柜区',
      halfSize: 140,
      ceilingY: 125,
      isSandboxMap: false,
      isRaceMap: false,
      groundTexKey: 'ASPHALT',
      groundTint: [0.92, 0.94, 0.98],
      horizonStyle: 'skyline',
      theme: {
        sky: [0.38, 0.73, 0.99],
        fog: [0.74, 0.87, 0.98],
        sun: [1.05, 0.97, 0.90],
        sunDir: [0.54, 0.82, 0.34],
        ground: [0.46, 0.52, 0.58],
        fogStart: 125,
        fogEnd: 380,
      },
      spawnSandbox: { x: 0, y: 1.8, z: -102, yaw: 0 },
      spawnsBlue: [
        [-26, -104, 0], [0, -108, 0], [26, -104, 0], [-62, -96, 0.3],
      ],
      spawnsRed: [
        [26, 104, Math.PI], [0, 108, Math.PI], [-26, 104, Math.PI], [62, 96, Math.PI + 0.3],
      ],
      spawnsFFA: [
        [-96, -96], [96, 96], [-96, 96], [96, -96],
        [0, -108], [0, 108], [-108, 0], [108, 0],
      ],
      spawnsRace: [
        [-96, -24, 0], [-86, -24, 0], [-96, -34, 0], [-86, -34, 0], [-96, -44, 0], [-86, -46, 0],
      ],
      // Urban grass park strips (flush textured park lawns at y=0.03)
      parkLawns: [
        { x: -116, z: 0,   sx: 38, sz: 180 },
        { x: 116,  z: 0,   sx: 38, sz: 180 },
        { x: 0,    z: -122, sx: 170, sz: 28 },
        { x: 0,    z: 122,  sx: 170, sz: 28 },
      ],
      platforms: [
        // 4 Driveable Multi-Level Quadrant Building Decks
        { x: -50, z: 46,  sx: 26, sz: 24, yTop: 7.0, color: '#dbeafe', roof: '#e2e8f0', wallTexKey: 'URBAN_WALL', roofTexKey: 'STONE_BRICK' },
        { x: 50,  z: 46,  sx: 26, sz: 24, yTop: 7.0, color: '#fee2e2', roof: '#e2e8f0', wallTexKey: 'URBAN_WALL', roofTexKey: 'STONE_BRICK' },
        { x: -50, z: -46, sx: 26, sz: 24, yTop: 7.0, color: '#d1fae5', roof: '#e2e8f0', wallTexKey: 'URBAN_WALL', roofTexKey: 'STONE_BRICK' },
        { x: 50,  z: -46, sx: 26, sz: 24, yTop: 7.0, color: '#fef3c7', roof: '#e2e8f0', wallTexKey: 'URBAN_WALL', roofTexKey: 'STONE_BRICK' },
        // 2 Elevated Skyport Helipad Towers (West & East)
        { x: -88, z: 0,   sx: 22, sz: 24, yTop: 10.0, color: '#e2e8f0', roof: '#cbd5e1', wallTexKey: 'STONE_BRICK', roofTexKey: 'STEEL', helipad: true },
        { x: 88,  z: 0,   sx: 22, sz: 24, yTop: 10.0, color: '#e2e8f0', roof: '#cbd5e1', wallTexKey: 'STONE_BRICK', roofTexKey: 'STEEL', helipad: true },
      ],
      bridges: [
        // Central Dual-Level Overpass Skybridge (wide clear drive-through underneath!)
        { x: 0, z: 0, sx: 32, sz: 26, yBottom: 5.5, yTop: 7.0, color: '#e2e8f0', roof: '#f1f5f9', pillarColor: '#e2e8f0', deckTexKey: 'STEEL', roofTexKey: 'ASPHALT', pillarTexKey: 'STONE_BRICK', neonEdge: '#38bdf8' },
      ],
      ramps: [
        // Central Skybridge South & North Ramps
        { x: 0,   z: -23, sx: 14, sz: 20, yLow: 0, yHigh: 7.0, dir: '+z', color: '#f1f5f9', texKey: 'ASPHALT', sideTexKey: 'STONE_BRICK' },
        { x: 0,   z: 23,  sx: 14, sz: 20, yLow: 0, yHigh: 7.0, dir: '-z', color: '#f1f5f9', texKey: 'ASPHALT', sideTexKey: 'STONE_BRICK' },
        // 4 Dedicated Rooftop Access Ramps
        { x: -27, z: 46,  sx: 20, sz: 12, yLow: 0, yHigh: 7.0, dir: '-x', color: '#dbeafe', texKey: 'ASPHALT', sideTexKey: 'STEEL' },
        { x: 50,  z: 24,  sx: 12, sz: 20, yLow: 0, yHigh: 7.0, dir: '+z', color: '#fee2e2', texKey: 'ASPHALT', sideTexKey: 'STEEL' },
        { x: -50, z: -24, sx: 12, sz: 20, yLow: 0, yHigh: 7.0, dir: '-z', color: '#d1fae5', texKey: 'ASPHALT', sideTexKey: 'STEEL' },
        { x: 27,  z: -46, sx: 20, sz: 12, yLow: 0, yHigh: 7.0, dir: '+x', color: '#fef3c7', texKey: 'ASPHALT', sideTexKey: 'STEEL' },
      ],
      // Tactical Cargo Containers (HEAVY_CAMO / STEEL / HAZARD ground cover!)
      containers: [
        { x: -22, z: -76, sx: 8.5, sy: 3.4, sz: 3.6, texKey: 'HEAVY_CAMO', color: '#e2ecd5' },
        { x: 22,  z: 76,  sx: 8.5, sy: 3.4, sz: 3.6, texKey: 'HEAVY_CAMO', color: '#e2ecd5' },
        { x: 24,  z: -74, sx: 3.8, sy: 3.4, sz: 8.5, texKey: 'STEEL',      color: '#dbeafe' },
        { x: -24, z: 74,  sx: 3.8, sy: 3.4, sz: 8.5, texKey: 'STEEL',      color: '#fee2e2' },
        { x: -64, z: 22,  sx: 7.5, sy: 3.2, sz: 3.6, texKey: 'HAZARD',     color: '#f8fafc' },
        { x: 64,  z: -22, sx: 7.5, sy: 3.2, sz: 3.6, texKey: 'HAZARD',     color: '#f8fafc' },
      ],
      // 4 Lush Urban Park Terraced Hills in outer park corners
      hills: [
        { x: -116, z: -114, tiers: [{ sx: 30, sz: 30, h: 3.5 }, { sx: 18, sz: 18, h: 3.0, dx: -3, dz: -3 }] },
        { x: 116,  z: 114,  tiers: [{ sx: 30, sz: 30, h: 3.5 }, { sx: 18, sz: 18, h: 3.0, dx: 3, dz: 3 }] },
        { x: -116, z: 114,  tiers: [{ sx: 28, sz: 28, h: 3.2 }, { sx: 16, sz: 16, h: 2.8, dx: -3, dz: 3 }] },
        { x: 116,  z: -114, tiers: [{ sx: 28, sz: 28, h: 3.2 }, { sx: 16, sz: 16, h: 2.8, dx: 3, dz: -3 }] },
      ],
      // 18 Urban Park & Avenue Voxel Trees
      trees: [
        { x: -116, z: -56, style: 'oak',  s: 1.05 },
        { x: -116, z: -26, style: 'pine', s: 1.1 },
        { x: -116, z: 26,  style: 'oak',  s: 1.05 },
        { x: -116, z: 56,  style: 'pine', s: 1.1 },
        { x: 116,  z: -56, style: 'pine', s: 1.1 },
        { x: 116,  z: -26, style: 'oak',  s: 1.05 },
        { x: 116,  z: 26,  style: 'pine', s: 1.1 },
        { x: 116,  z: 56,  style: 'oak',  s: 1.05 },
        { x: -64,  z: -120, style: 'oak', s: 1.0 },
        { x: -32,  z: -122, style: 'pine', s: 1.05 },
        { x: 32,   z: -122, style: 'oak', s: 1.0 },
        { x: 64,   z: -120, style: 'pine', s: 1.05 },
        { x: -64,  z: 120,  style: 'pine', s: 1.05 },
        { x: -32,  z: 122,  style: 'oak', s: 1.0 },
        { x: 32,   z: 122,  style: 'pine', s: 1.05 },
        { x: 64,   z: 120,  style: 'oak', s: 1.0 },
        { x: -118, y: 6.5, z: -116, style: 'oak', s: 0.95 },
        { x: 118,  y: 6.5, z: 116,  style: 'oak', s: 0.95 },
      ],
      towers: [
        // 10 Glass-Curtain Urban Skyscrapers (URBAN_WALL + glowing neon window bands + roof beacons)
        { x: -94, z: 68,   sx: 18, sy: 38, sz: 18, color: '#e2e8f0', roof: '#38bdf8', texKey: 'URBAN_WALL', isTower: true },
        { x: 94,  z: -68,  sx: 18, sy: 44, sz: 18, color: '#e2e8f0', roof: '#f43f5e', texKey: 'URBAN_WALL', isTower: true },
        { x: -94, z: -68,  sx: 17, sy: 30, sz: 17, color: '#dbeafe', roof: '#38bdf8', texKey: 'URBAN_WALL', isTower: true },
        { x: 94,  z: 68,   sx: 17, sy: 34, sz: 17, color: '#fef3c7', roof: '#f59e0b', texKey: 'URBAN_WALL', isTower: true },
        { x: -36, z: 96,   sx: 15, sy: 26, sz: 15, color: '#f1f5f9', roof: '#38bdf8', texKey: 'URBAN_WALL', isTower: true },
        { x: 36,  z: -96,  sx: 15, sy: 28, sz: 15, color: '#f1f5f9', roof: '#f43f5e', texKey: 'URBAN_WALL', isTower: true },
        { x: 68,  z: 96,   sx: 16, sy: 24, sz: 16, color: '#e2e8f0', roof: '#22d3ee', texKey: 'URBAN_WALL', isTower: true },
        { x: -68, z: -96,  sx: 16, sy: 25, sz: 16, color: '#e2e8f0', roof: '#22d3ee', texKey: 'URBAN_WALL', isTower: true },
        { x: -120, z: 0,   sx: 14, sy: 32, sz: 16, color: '#cbd5e1', roof: '#38bdf8', texKey: 'STONE_BRICK', isTower: true },
        { x: 120,  z: 0,   sx: 14, sy: 32, sz: 16, color: '#cbd5e1', roof: '#f59e0b', texKey: 'STONE_BRICK', isTower: true },
      ],
      arches: [],
      boostPads: [
        { x: -24, y: 0, z: 0,   sx: 7, sz: 12, dx: 0, dy: 0, dz: 1,  power: 30 },
        { x: 24,  y: 0, z: 0,   sx: 7, sz: 12, dx: 0, dy: 0, dz: -1, power: 30 },
        { x: 0,   y: 0, z: -56, sx: 9, sz: 10, dx: 0, dy: 0, dz: 1,  power: 28 },
        { x: 0,   y: 0, z: 56,  sx: 9, sz: 10, dx: 0, dy: 0, dz: -1, power: 28 },
        { x: -72, y: 0, z: -46, sx: 8, sz: 10, dx: 0, dy: 0, dz: 1,  power: 28 },
        { x: 72,  y: 0, z: 46,  sx: 8, sz: 10, dx: 0, dy: 0, dz: -1, power: 28 },
      ],
      skyRings: [
        { id: 1, x: 0,   y: 26, z: 0,   radius: 10.0, axis: 'z' },
        { id: 2, x: -74, y: 34, z: 30,  radius: 10.0, axis: 'z' },
        { id: 3, x: 74,  y: 36, z: -30, radius: 10.0, axis: 'z' },
        { id: 4, x: 0,   y: 42, z: 82,  radius: 10.0, axis: 'x' },
        { id: 5, x: 0,   y: 40, z: -82, radius: 10.0, axis: 'x' },
        { id: 6, x: 56,  y: 30, z: 56,  radius: 10.0, axis: 'x' },
      ],
      targetSpawns: [
        { x: 0,   y: 8.8, z: 0,   yaw: Math.PI, patrol: false, archetype: 'tank' },
        { x: -50, y: 8.8, z: 46,  yaw: 0,       patrol: false, archetype: 'mech' },
        { x: 50,  y: 8.8, z: -46, yaw: Math.PI, patrol: false, archetype: 'tank' },
        { x: -24, y: 2.2, z: 26,  yaw: 0,       patrol: true,  archetype: 'maglev' },
        { x: 30,  y: 24,  z: 30,  yaw: Math.PI, patrol: true,  archetype: 'heli' },
      ],
      crates: [
        { x: -7,  y: 8.1, z: 0,   sx: 2.2, sy: 2.2, sz: 2.2, hp: 70, color: '#ffffff' },
        { x: 7,   y: 8.1, z: 0,   sx: 2.2, sy: 2.2, sz: 2.2, hp: 70, color: '#ffffff' },
        { x: -18, y: 1.1, z: -18, sx: 2.2, sy: 2.2, sz: 2.2, hp: 65, color: '#ffffff' },
        { x: 18,  y: 1.1, z: 18,  sx: 2.2, sy: 2.2, sz: 2.2, hp: 65, color: '#ffffff' },
        { x: -18, y: 1.1, z: 18,  sx: 2.2, sy: 2.2, sz: 2.2, hp: 65, color: '#ffffff' },
        { x: 18,  y: 1.1, z: -18, sx: 2.2, sy: 2.2, sz: 2.2, hp: 65, color: '#ffffff' },
        { x: -72, y: 1.1, z: 24,  sx: 2.2, sy: 2.2, sz: 2.2, hp: 65, color: '#ffffff' },
        { x: 72,  y: 1.1, z: -24, sx: 2.2, sy: 2.2, sz: 2.2, hp: 65, color: '#ffffff' },
        { x: -50, y: 8.1, z: 46,  sx: 2.2, sy: 2.2, sz: 2.2, hp: 70, color: '#ffffff' },
        { x: 50,  y: 8.1, z: -46, sx: 2.2, sy: 2.2, sz: 2.2, hp: 70, color: '#ffffff' },
        { x: 0,   y: 1.1, z: -76, sx: 2.2, sy: 2.2, sz: 2.2, hp: 65, color: '#ffffff' },
        { x: 0,   y: 1.1, z: 76,  sx: 2.2, sy: 2.2, sz: 2.2, hp: 65, color: '#ffffff' },
        { x: -88, y: 11.1, z: 0,  sx: 2.2, sy: 2.2, sz: 2.2, hp: 70, color: '#ffffff' },
        { x: 88,  y: 11.1, z: 0,  sx: 2.2, sy: 2.2, sz: 2.2, hp: 70, color: '#ffffff' },
      ],
      checkpoints: buildLoopCheckpoints([
        { x: -84, y: 0, z: -24 }, { x: -84, y: 0, z: 68 }, { x: 0, y: 0, z: 82 },
        { x: 84, y: 0, z: 68 }, { x: 84, y: 0, z: -24 }, { x: 76, y: 0, z: -84 },
        { x: 0, y: 0, z: -76 }, { x: -76, y: 0, z: -84 },
      ], 16),
    },

    neon_circuit: {
      id: 'neon_circuit',
      name: '霓虹立体赛道',
      desc: '330m 霓虹生态拉力环道 · 12 发光拱门 · 立交桥 · 飞跃跳台 · 赛博看台与内场树林',
      halfSize: 165,
      ceilingY: 115,
      isSandboxMap: false,
      isRaceMap: true,
      groundTexKey: 'GRASS_TOP',
      groundTint: [0.46, 0.62, 0.56],
      horizonStyle: 'cyber',
      theme: {
        sky: [0.09, 0.14, 0.30],
        fog: [0.13, 0.21, 0.40],
        sun: [0.95, 0.93, 1.06],
        sunDir: [0.42, 0.85, 0.34],
        ground: [0.16, 0.24, 0.28],
        fogStart: 145,
        fogEnd: 420,
      },
      spawnSandbox: { x: -112, y: 1.8, z: -48, yaw: 0 },
      // Rear-clear 6-slot starting grid (player takes grid[5] = [-107, -58, 0] with ZERO AI behind!)
      spawnsRace: [
        [-117, -36, 0], [-107, -36, 0],
        [-117, -46, 0], [-107, -46, 0],
        [-117, -56, 0], [-107, -58, 0],
      ],
      spawnsBlue: [
        [-116, -42, 0], [-106, -42, 0], [-116, -56, 0], [-106, -56, 0],
      ],
      spawnsRed: [
        [108, 42, Math.PI], [118, 42, Math.PI], [108, 56, Math.PI], [118, 56, Math.PI],
      ],
      spawnsFFA: [
        [-112, -26], [-112, 52], [28, 116], [114, 48],
        [110, -68], [6, -86], [-44, 12], [44, 12],
      ],
      platforms: [
        // Central stadium infield elevated cyber-stone plaza (playable for DM/Team/Sandbox!)
        { x: 0, z: 14, sx: 32, sz: 32, yTop: 5.0, color: '#cbd5e1', roof: '#7dd3fc', wallTexKey: 'STONE_BRICK', roofTexKey: 'NEON_GRID', helipad: true },
        // Outer Spectator Grandstand Terraces (clear of track lanes!)
        { x: -146, z: 12,   sx: 18, sz: 72, yTop: 8.0, color: '#dbeafe', roof: '#38bdf8', wallTexKey: 'URBAN_WALL', roofTexKey: 'NEON_GRID' },
        { x: 148,  z: 10,   sx: 18, sz: 72, yTop: 8.0, color: '#fae8ff', roof: '#e879f9', wallTexKey: 'URBAN_WALL', roofTexKey: 'NEON_GRID' },
      ],
      bridges: [
        // North Track Elevated Neon Overpass (seamless join at x = +4 and x = +52!)
        { x: 28, z: 116, sx: 48, sz: 26, yBottom: 3.6, yTop: 5.0, color: '#cbd5e1', roof: '#e2e8f0', pillarColor: '#e2e8f0', deckTexKey: 'STEEL', roofTexKey: 'ASPHALT', pillarTexKey: 'STONE_BRICK', neonEdge: '#38bdf8' },
      ],
      ramps: [
        // North Overpass West Climb Ramp: x in [-20, +4], y: 0 -> 5.0
        { x: -8, z: 116, sx: 24, sz: 26, yLow: 0, yHigh: 5.0, dir: '+x', color: '#e2e8f0', texKey: 'ASPHALT', sideTexKey: 'NEON_GRID' },
        // North Overpass East Descent Ramp: x in [+52, +76], y: 5.0 -> 0
        { x: 64, z: 116, sx: 24, sz: 26, yLow: 0, yHigh: 5.0, dir: '-x', color: '#e2e8f0', texKey: 'ASPHALT', sideTexKey: 'NEON_GRID' },
        // East Straight Stunt Jump Ramp (heading -Z: z from +42 -> +26 rises 0 -> 3.0m)
        { x: 114, z: 34, sx: 22, sz: 16, yLow: 0, yHigh: 3.0, dir: '-z', color: '#f8fafc', texKey: 'ASPHALT', sideTexKey: 'HAZARD' },
        // Infield Plaza access ramps
        { x: 0, z: -10, sx: 12, sz: 16, yLow: 0, yHigh: 5.0, dir: '+z', color: '#bae6fd', texKey: 'TECH', sideTexKey: 'STONE_BRICK' },
        { x: 0, z: 38,  sx: 12, sz: 16, yLow: 0, yHigh: 5.0, dir: '-z', color: '#bae6fd', texKey: 'TECH', sideTexKey: 'STONE_BRICK' },
      ],
      // Infield terraced eco-cyber hills (strictly inside track loop!)
      hills: [
        { x: -58, z: 54,  tiers: [{ sx: 26, sz: 24, h: 3.6 }, { sx: 16, sz: 14, h: 3.2, dx: 0, dz: 0 }] },
        { x: 58,  z: 54,  tiers: [{ sx: 26, sz: 24, h: 3.6 }, { sx: 16, sz: 14, h: 3.2, dx: 0, dz: 0 }] },
        { x: -58, z: -32, tiers: [{ sx: 24, sz: 24, h: 3.2 }, { sx: 14, sz: 14, h: 2.8, dx: 0, dz: 0 }] },
        { x: 58,  z: -32, tiers: [{ sx: 24, sz: 24, h: 3.2 }, { sx: 14, sz: 14, h: 2.8, dx: 0, dz: 0 }] },
      ],
      // Stylized Infield & Perimeter Voxel Trees (well off track!)
      trees: [
        { x: -34, z: 68,  style: 'pine', s: 1.1 },
        { x: 34,  z: 68,  style: 'pine', s: 1.1 },
        { x: -62, z: 12,  style: 'oak',  s: 1.05 },
        { x: 62,  z: 12,  style: 'oak',  s: 1.05 },
        { x: -36, z: -48, style: 'pine', s: 1.05 },
        { x: 36,  z: -48, style: 'pine', s: 1.05 },
        { x: -58, y: 6.8, z: 54,  style: 'pine', s: 0.95 },
        { x: 58,  y: 6.8, z: 54,  style: 'pine', s: 0.95 },
        { x: -144, z: -72, style: 'pine', s: 1.15 },
        { x: -144, z: 86,  style: 'pine', s: 1.15 },
        { x: 144,  z: -72, style: 'pine', s: 1.15 },
        { x: 144,  z: 86,  style: 'pine', s: 1.15 },
        { x: -94,  z: -144, style: 'oak', s: 1.1 },
        { x: 94,   z: -144, style: 'oak', s: 1.1 },
      ],
      towers: [
        // Stadium Cyber Pylons & Floodlights (well outside track width!)
        { x: -42,  z: 14,   sx: 10, sy: 26, sz: 10, color: '#dbeafe', roof: '#38bdf8', texKey: 'URBAN_WALL', isTower: true },
        { x: 42,   z: 14,   sx: 10, sy: 28, sz: 10, color: '#fae8ff', roof: '#e879f9', texKey: 'URBAN_WALL', isTower: true },
        { x: -146, z: 136,  sx: 14, sy: 34, sz: 14, color: '#e2e8f0', roof: '#38bdf8', texKey: 'URBAN_WALL', isTower: true },
        { x: 146,  z: 136,  sx: 14, sy: 34, sz: 14, color: '#e2e8f0', roof: '#e879f9', texKey: 'URBAN_WALL', isTower: true },
        { x: -146, z: -136, sx: 14, sy: 30, sz: 14, color: '#e2e8f0', roof: '#facc15', texKey: 'URBAN_WALL', isTower: true },
        { x: 146,  z: -136, sx: 14, sy: 30, sz: 14, color: '#e2e8f0', roof: '#38bdf8', texKey: 'URBAN_WALL', isTower: true },
        { x: 0,    z: 150,  sx: 20, sy: 26, sz: 10, color: '#dbeafe', roof: '#facc15', texKey: 'URBAN_WALL', isTower: true },
        { x: 0,    z: -150, sx: 20, sy: 26, sz: 10, color: '#dbeafe', roof: '#38bdf8', texKey: 'URBAN_WALL', isTower: true },
      ],
      arches: [],
      boostPads: [
        // 5 Cyan Nitro Boost Pads along racing straights
        { x: -112, y: 0, z: 12,   sx: 11, sz: 16, dx: 0,     dy: 0, dz: 1,     power: 36 },
        { x: -48,  y: 0, z: 116,  sx: 16, sz: 11, dx: 1,     dy: 0, dz: 0,     power: 34 },
        { x: 114,  y: 0, z: 58,   sx: 11, sz: 16, dx: 0,     dy: 0, dz: -1,    power: 38 },
        { x: 110,  y: 0, z: -38,  sx: 11, sz: 16, dx: 0,     dy: 0, dz: -1,    power: 34 },
        { x: -30,  y: 0, z: -102, sx: 16, sz: 11, dx: -0.92, dy: 0, dz: -0.38, power: 34 },
      ],
      checkpoints: buildLoopCheckpoints(NEON_RAW_CHECKPOINTS, 16),
      skyRings: [
        { id: 1, x: -112, y: 22, z: 12,  radius: 10.5, axis: 'z' },
        { id: 2, x: 28,   y: 26, z: 116, radius: 10.5, axis: 'x' },
        { id: 3, x: 114,  y: 24, z: 12,  radius: 10.5, axis: 'z' },
        { id: 4, x: 6,    y: 26, z: -86, radius: 10.5, axis: 'x' },
        { id: 5, x: 0,    y: 30, z: 14,  radius: 10.5, axis: 'z' },
      ],
      targetSpawns: [
        { x: 0,   y: 6.8, z: 14,  yaw: 0,       patrol: false, archetype: 'tank' },
        { x: -24, y: 2.0, z: 14,  yaw: 0,       patrol: true,  archetype: 'racer' },
        { x: 24,  y: 2.2, z: 14,  yaw: Math.PI, patrol: true,  archetype: 'maglev' },
        { x: 0,   y: 20,  z: 62,  yaw: Math.PI, patrol: true,  archetype: 'heli' },
      ],
      crates: [
        // Infield supply crates (never obstructing track!)
        { x: -20, y: 1.1, z: 14,  sx: 2.2, sy: 2.2, sz: 2.2, hp: 65, color: '#ffffff' },
        { x: 20,  y: 1.1, z: 14,  sx: 2.2, sy: 2.2, sz: 2.2, hp: 65, color: '#ffffff' },
        { x: -20, y: 1.1, z: -28, sx: 2.2, sy: 2.2, sz: 2.2, hp: 65, color: '#ffffff' },
        { x: 20,  y: 1.1, z: -28, sx: 2.2, sy: 2.2, sz: 2.2, hp: 65, color: '#ffffff' },
        { x: 0,   y: 6.1, z: 14,  sx: 2.2, sy: 2.2, sz: 2.2, hp: 70, color: '#ffffff' },
      ],
    },
  };

  // =========================================================================
  // EXACT GEOMETRIC COLLIDER PRIMITIVES & QUERIES
  // =========================================================================

  function makeBoxPrimitive(minX, minY, minZ, maxX, maxY, maxZ, topSurfaceType) {
    return {
      minX, minY, minZ, maxX, maxY, maxZ,
      topSurfaceType: topSurfaceType || 'platform',
    };
  }

  function makeRampPrimitive(r) {
    const minX = r.x - r.sx * 0.5;
    const maxX = r.x + r.sx * 0.5;
    const minZ = r.z - r.sz * 0.5;
    const maxZ = r.z + r.sz * 0.5;
    const yBase = r.yBase !== undefined ? r.yBase : 0;
    const yLow = r.yLow || 0;
    const yHigh = r.yHigh;
    const rise = yHigh - yLow;

    let snx = 0, sny = 1, snz = 0, p0x = minX, p0y = yLow, p0z = minZ;
    if (r.dir === '+z') {
      const len = Math.hypot(r.sz, rise) || 1;
      snx = 0; sny = r.sz / len; snz = -rise / len;
      p0x = r.x; p0y = yLow; p0z = minZ;
    } else if (r.dir === '-z') {
      const len = Math.hypot(r.sz, rise) || 1;
      snx = 0; sny = r.sz / len; snz = rise / len;
      p0x = r.x; p0y = yLow; p0z = maxZ;
    } else if (r.dir === '+x') {
      const len = Math.hypot(r.sx, rise) || 1;
      snx = -rise / len; sny = r.sx / len; snz = 0;
      p0x = minX; p0y = yLow; p0z = r.z;
    } else {
      const len = Math.hypot(r.sx, rise) || 1;
      snx = rise / len; sny = r.sx / len; snz = 0;
      p0x = maxX; p0y = yLow; p0z = r.z;
    }
    const slopeD = snx * p0x + sny * p0y + snz * p0z;

    const planes = [
      { nx: -1, ny: 0, nz: 0, d: -minX, type: 'wall' },
      { nx: 1,  ny: 0, nz: 0, d: maxX,  type: 'wall' },
      { nx: 0,  ny: 0, nz: -1, d: -minZ, type: 'wall' },
      { nx: 0,  ny: 0, nz: 1,  d: maxZ,  type: 'wall' },
      { nx: 0,  ny: -1, nz: 0, d: -yBase, type: 'wall' },
      { nx: snx, ny: sny, nz: snz, d: slopeD, type: 'ramp' },
    ];

    return {
      minX, maxX, minZ, maxZ, yBase, yLow, yHigh,
      sx: r.sx, sz: r.sz, dir: r.dir, rise,
      snx, sny, snz, slopeD, planes,
    };
  }

  function rampHeightAt(rp, x, z) {
    let t = 0;
    if (rp.dir === '+z') t = (z - rp.minZ) / rp.sz;
    else if (rp.dir === '-z') t = (rp.maxZ - z) / rp.sz;
    else if (rp.dir === '+x') t = (x - rp.minX) / rp.sx;
    else t = (rp.maxX - x) / rp.sx;
    return rp.yLow + rp.rise * clamp(t, 0, 1);
  }

  function raycastBoxPrim(ox, oy, oz, dx, dy, dz, minX, minY, minZ, maxX, maxY, maxZ, maxDist) {
    let tmin = 0;
    let tmax = maxDist;
    let nx = 0, ny = 0, nz = 0;
    let entered = false;

    if (Math.abs(dx) < 1e-8) {
      if (ox < minX || ox > maxX) return null;
    } else {
      const inv = 1 / dx;
      let t1 = (minX - ox) * inv;
      let t2 = (maxX - ox) * inv;
      let s = -1;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
      if (t1 > tmin) { tmin = t1; nx = s; ny = 0; nz = 0; entered = true; }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }

    if (Math.abs(dy) < 1e-8) {
      if (oy < minY || oy > maxY) return null;
    } else {
      const inv = 1 / dy;
      let t1 = (minY - oy) * inv;
      let t2 = (maxY - oy) * inv;
      let s = -1;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
      if (t1 > tmin) { tmin = t1; nx = 0; ny = s; nz = 0; entered = true; }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }

    if (Math.abs(dz) < 1e-8) {
      if (oz < minZ || oz > maxZ) return null;
    } else {
      const inv = 1 / dz;
      let t1 = (minZ - oz) * inv;
      let t2 = (maxZ - oz) * inv;
      let s = -1;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
      if (t1 > tmin) { tmin = t1; nx = 0; ny = 0; nz = s; entered = true; }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }

    if (tmin > maxDist || tmax < 0) return null;

    if (!entered) {
      const dL = ox - minX, dR = maxX - ox;
      const dB = oy - minY, dT = maxY - oy;
      const dN = oz - minZ, dF = maxZ - oz;
      let m = dT; nx = 0; ny = 1; nz = 0;
      if (dB < m) { m = dB; nx = 0; ny = -1; nz = 0; }
      if (dL < m) { m = dL; nx = -1; ny = 0; nz = 0; }
      if (dR < m) { m = dR; nx = 1; ny = 0; nz = 0; }
      if (dN < m) { m = dN; nx = 0; ny = 0; nz = -1; }
      if (dF < m) { m = dF; nx = 0; ny = 0; nz = 1; }
    }

    return { t: tmin, nx, ny, nz };
  }

  function raycastRampPrim(ox, oy, oz, dx, dy, dz, rp, maxDist) {
    if (
      (ox < rp.minX && dx <= 0) || (ox > rp.maxX && dx >= 0) ||
      (oz < rp.minZ && dz <= 0) || (oz > rp.maxZ && dz >= 0) ||
      (oy < rp.yBase && dy <= 0) || (oy > rp.yHigh && dy >= 0)
    ) {
      return null;
    }

    let tEnter = 0;
    let tExit = maxDist;
    let hitPlane = null;
    const planes = rp.planes;

    for (let i = 0; i < 6; i++) {
      const pl = planes[i];
      const num = pl.d - (pl.nx * ox + pl.ny * oy + pl.nz * oz);
      const den = pl.nx * dx + pl.ny * dy + pl.nz * dz;
      if (Math.abs(den) < 1e-8) {
        if (num < 0) return null;
      } else {
        const t = num / den;
        if (den < 0) {
          if (t > tEnter) {
            tEnter = t;
            hitPlane = pl;
          }
        } else {
          if (t < tExit) tExit = t;
        }
        if (tEnter > tExit) return null;
      }
    }

    if (tEnter > maxDist || tExit < 0) return null;

    if (!hitPlane) {
      let bestSlack = Infinity;
      for (let i = 0; i < 6; i++) {
        const pl = planes[i];
        const slack = pl.d - (pl.nx * ox + pl.ny * oy + pl.nz * oz);
        if (slack < bestSlack) {
          bestSlack = slack;
          hitPlane = pl;
        }
      }
    }

    return {
      t: tEnter,
      nx: hitPlane.nx,
      ny: hitPlane.ny,
      nz: hitPlane.nz,
      surfaceType: hitPlane.type,
    };
  }

  function sphereBoxPenetration(px, py, pz, radius, minX, minY, minZ, maxX, maxY, maxZ, topType) {
    if (
      px + radius <= minX || px - radius >= maxX ||
      py + radius <= minY || py - radius >= maxY ||
      pz + radius <= minZ || pz - radius >= maxZ
    ) {
      return null;
    }
    const cx = clamp(px, minX, maxX);
    const cy = clamp(py, minY, maxY);
    const cz = clamp(pz, minZ, maxZ);
    const vx = px - cx;
    const vy = py - cy;
    const vz = pz - cz;
    const distSq = vx * vx + vy * vy + vz * vz;

    if (distSq >= radius * radius) return null;

    if (distSq > 1e-10) {
      const dist = Math.sqrt(distSq);
      const inv = 1 / dist;
      const ny = vy * inv;
      return {
        nx: vx * inv,
        ny,
        nz: vz * inv,
        depth: radius - dist,
        surfaceType: ny > 0.55 ? topType : 'wall',
      };
    }

    const dL = px - minX, dR = maxX - px;
    const dB = py - minY, dT = maxY - py;
    const dN = pz - minZ, dF = maxZ - pz;
    let m = dT, nx = 0, ny = 1, nz = 0, st = topType;
    if (dB < m) { m = dB; nx = 0; ny = -1; nz = 0; st = 'wall'; }
    if (dL < m) { m = dL; nx = -1; ny = 0; nz = 0; st = 'wall'; }
    if (dR < m) { m = dR; nx = 1; ny = 0; nz = 0; st = 'wall'; }
    if (dN < m) { m = dN; nx = 0; ny = 0; nz = -1; st = 'wall'; }
    if (dF < m) { m = dF; nx = 0; ny = 0; nz = 1; st = 'wall'; }
    return { nx, ny, nz, depth: m + radius, surfaceType: st };
  }

  function sphereRampPenetration(px, py, pz, radius, rp) {
    if (
      px + radius <= rp.minX || px - radius >= rp.maxX ||
      pz + radius <= rp.minZ || pz - radius >= rp.maxZ ||
      py + radius <= rp.yBase || py - radius >= rp.yHigh
    ) {
      return null;
    }

    const sdSlope = rp.snx * px + rp.sny * py + rp.snz * pz - rp.slopeD;
    if (sdSlope >= radius) return null;

    const inside =
      px >= rp.minX && px <= rp.maxX &&
      pz >= rp.minZ && pz <= rp.maxZ &&
      py >= rp.yBase && sdSlope <= 0;

    if (inside) {
      let bestSlack = Infinity;
      let bestPl = rp.planes[5];
      for (let i = 0; i < 6; i++) {
        const pl = rp.planes[i];
        const slack = pl.d - (pl.nx * px + pl.ny * py + pl.nz * pz);
        if (slack < bestSlack) {
          bestSlack = slack;
          bestPl = pl;
        }
      }
      return {
        nx: bestPl.nx,
        ny: bestPl.ny,
        nz: bestPl.nz,
        depth: bestSlack + radius,
        surfaceType: bestPl.type,
      };
    }

    const ax = clamp(px - sdSlope * rp.snx, rp.minX, rp.maxX);
    const az = clamp(pz - sdSlope * rp.snz, rp.minZ, rp.maxZ);
    const ay = rampHeightAt(rp, ax, az);
    const adx = px - ax, ady = py - ay, adz = pz - az;
    const aDistSq = adx * adx + ady * ady + adz * adz;

    const bx = clamp(px, rp.minX, rp.maxX);
    const bz = clamp(pz, rp.minZ, rp.maxZ);
    const maxYAtB = rampHeightAt(rp, bx, bz);
    const by = clamp(py, rp.yBase, maxYAtB);
    const bdx = px - bx, bdy = py - by, bdz = pz - bz;
    const bDistSq = bdx * bdx + bdy * bdy + bdz * bdz;

    let vx, vy, vz, distSq;
    if (aDistSq <= bDistSq) {
      vx = adx; vy = ady; vz = adz; distSq = aDistSq;
    } else {
      vx = bdx; vy = bdy; vz = bdz; distSq = bDistSq;
    }

    if (distSq >= radius * radius) return null;

    if (distSq > 1e-10) {
      const dist = Math.sqrt(distSq);
      const inv = 1 / dist;
      const ny = vy * inv;
      return {
        nx: vx * inv,
        ny,
        nz: vz * inv,
        depth: radius - dist,
        surfaceType: ny > 0.42 ? 'ramp' : 'wall',
      };
    }

    return {
      nx: rp.snx,
      ny: rp.sny,
      nz: rp.snz,
      depth: radius,
      surfaceType: 'ramp',
    };
  }

  // =========================================================================
  // TEXTURED ECOLOGICAL VOXEL ENVIRONMENT BUILDERS (v4.0)
  // =========================================================================

  // Stepped Terraced Voxel Hill (DIRT_ROCK cliff base + GRASS_SIDE/GRASS_TOP cap!)
  function addTerracedHill(mb, boxes, hill, tint) {
    const TEX = getTex();
    const tiers = hill.tiers || [];
    const rgb = tint || [1.0, 1.0, 1.0];
    let curY = hill.y || 0;

    for (let i = 0; i < tiers.length; i++) {
      const t = tiers[i];
      const cx = hill.x + (t.dx || 0);
      const cz = hill.z + (t.dz || 0);
      const sx = t.sx;
      const sz = t.sz;
      const h = t.h;

      // Exact AABB collider for entire tier
      boxes.push(makeBoxPrimitive(
        cx - sx * 0.5, curY, cz - sz * 0.5,
        cx + sx * 0.5, curY + h, cz + sz * 0.5,
        'platform'
      ));

      if (mb) {
        const uX = Math.max(1, Math.round(sx / 3.5));
        const uZ = Math.max(1, Math.round(sz / 3.5));
        const capH = Math.min(h, 2.2);
        const rockH = h - capH;

        // Lower rocky dirt foundation (tiling seamlessly vertically)
        if (rockH > 0.15) {
          const uYRock = Math.max(1, Math.round(rockH / 3.2));
          boxFacesSafe(
            mb, cx, curY + rockH * 0.5, cz, sx, rockH, sz, rgb,
            { top: TEX.DIRT_ROCK, bottom: TEX.DIRT_ROCK, side: TEX.DIRT_ROCK },
            [uX, uZ], [Math.max(uX, uZ), uYRock], 0
          );
        }

        // Upper grass-cap layer (uvScaleY vertical = 1 so green grass overhang sits cleanly at the top edge!)
        boxFacesSafe(
          mb, cx, curY + rockH + capH * 0.5, cz, sx, capH, sz, rgb,
          { top: TEX.GRASS_TOP, bottom: TEX.DIRT_ROCK, side: TEX.GRASS_SIDE },
          [uX, uZ], [Math.max(uX, uZ), 1], 0
        );
      }
      curY += h;
    }
  }

  // Stylized Voxel Pine / Oak Tree (WOOD trunk + layered GRASS_TOP foliage + colliders)
  function addVoxelTree(mb, boxes, tr, isNight) {
    const TEX = getTex();
    const s = tr.s || 1.0;
    const baseY = tr.y || 0;
    const tx = tr.x;
    const tz = tr.z;

    const trunkW = 1.45 * s;
    const trunkH = (tr.style === 'pine' ? 4.4 : 4.8) * s;

    // Trunk collider
    boxes.push(makeBoxPrimitive(
      tx - trunkW * 0.5, baseY, tz - trunkW * 0.5,
      tx + trunkW * 0.5, baseY + trunkH, tz + trunkW * 0.5,
      'wall'
    ));

    const woodRgb = isNight ? [0.68, 0.64, 0.72] : [0.98, 0.94, 0.88];
    if (mb) {
      boxFacesSafe(
        mb, tx, baseY + trunkH * 0.5, tz, trunkW, trunkH, trunkW, woodRgb,
        { all: TEX.WOOD }, [1, 1], [1, Math.max(1, Math.round(trunkH / 2.2))], 0
      );
    }

    if (tr.style === 'pine') {
      const layers = [
        { w: 5.4 * s, h: 2.6 * s, dy: trunkH - 0.6 * s, col: isNight ? [0.42, 0.72, 0.68] : [0.76, 0.92, 0.74] },
        { w: 3.9 * s, h: 2.5 * s, dy: trunkH + 1.8 * s, col: isNight ? [0.48, 0.80, 0.76] : [0.84, 0.96, 0.80] },
        { w: 2.2 * s, h: 2.2 * s, dy: trunkH + 4.1 * s, col: isNight ? [0.56, 0.88, 0.84] : [0.92, 1.0, 0.86] },
      ];
      // Canopy bounding collider for aerial collision
      boxes.push(makeBoxPrimitive(
        tx - layers[0].w * 0.45, baseY + trunkH - 0.3 * s, tz - layers[0].w * 0.45,
        tx + layers[0].w * 0.45, baseY + trunkH + 6.0 * s, tz + layers[0].w * 0.45,
        'platform'
      ));
      if (mb) {
        for (let i = 0; i < layers.length; i++) {
          const L = layers[i];
          const u = Math.max(1, Math.round(L.w / 2.2));
          boxFacesSafe(
            mb, tx, baseY + L.dy + L.h * 0.5, tz, L.w, L.h, L.w, L.col,
            { all: TEX.GRASS_TOP }, [u, u], [u, 1], 0
          );
        }
      }
    } else {
      // Oak blocky double-tier canopy
      const w1 = 5.6 * s, h1 = 3.0 * s;
      const w2 = 3.8 * s, h2 = 2.0 * s;
      const y1 = baseY + trunkH - 0.4 * s;
      const y2 = y1 + h1;
      boxes.push(makeBoxPrimitive(
        tx - w1 * 0.46, y1, tz - w1 * 0.46,
        tx + w1 * 0.46, y2 + h2, tz + w1 * 0.46,
        'platform'
      ));
      if (mb) {
        const col1 = isNight ? [0.46, 0.74, 0.66] : [0.82, 0.96, 0.76];
        const col2 = isNight ? [0.54, 0.84, 0.76] : [0.92, 1.0, 0.82];
        boxFacesSafe(mb, tx, y1 + h1 * 0.5, tz, w1, h1, w1, col1, { all: TEX.GRASS_TOP }, [2, 2], [2, 1], 0);
        boxFacesSafe(mb, tx, y2 + h2 * 0.5, tz, w2, h2, w2, col2, { all: TEX.GRASS_TOP }, [2, 2], [2, 1], 0);
      }
    }
  }

  // Outer Scenic Horizon Silhouette Ring (pure visual backdrop outside arena walls, zero collider overhead!)
  function addHorizonBackdrop(mb, halfSize, style) {
    if (!mb) return;
    const TEX = getTex();
    const count = 24;
    const baseDist = halfSize + 36;

    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + 0.13;
      const jitter = ((i * 37) % 19) - 9;
      const d = baseDist + Math.abs(jitter) * 1.8;
      // Place squarely outside arena bounds along perimeter ring
      const cx = Math.cos(ang) * d * 1.12;
      const cz = Math.sin(ang) * d * 1.12;
      if (Math.abs(cx) < halfSize + 14 && Math.abs(cz) < halfSize + 14) continue;

      if (style === 'mountains') {
        const w = 34 + ((i * 23) % 26);
        const h1 = 18 + ((i * 17) % 22);
        const h2 = 10 + ((i * 13) % 14);
        boxFacesSafe(
          mb, cx, h1 * 0.5, cz, w, h1, w, [0.90, 0.92, 0.90],
          { top: TEX.GRASS_TOP, side: TEX.DIRT_ROCK, bottom: TEX.DIRT_ROCK },
          [4, 4], [4, 3], 0
        );
        boxFacesSafe(
          mb, cx, h1 + h2 * 0.5, cz, w * 0.58, h2, w * 0.58, [0.94, 0.98, 0.94],
          { top: TEX.GRASS_TOP, side: TEX.GRASS_SIDE, bottom: TEX.DIRT_ROCK },
          [3, 3], [3, 1], 0
        );
      } else if (style === 'skyline') {
        const w = 18 + ((i * 19) % 16);
        const h = 32 + ((i * 29) % 44);
        boxFacesSafe(
          mb, cx, h * 0.5, cz, w, h, w, [0.76, 0.84, 0.94],
          { top: TEX.STEEL, side: TEX.URBAN_WALL, bottom: TEX.STEEL },
          [2, 2], [2, Math.max(2, Math.round(h / 10))], 0
        );
        setTexSafe(mb, TEX.NONE);
        mb.box(cx, h + 1.2, cz, 1.4, 2.4, 1.4, [0.98, 0.30, 0.32], 0.92);
      } else {
        // cyber skyline spires
        const w = 16 + ((i * 17) % 14);
        const h = 28 + ((i * 31) % 42);
        const accent = (i % 2 === 0) ? [0.16, 0.88, 1.0] : [0.92, 0.34, 0.96];
        boxFacesSafe(
          mb, cx, h * 0.5, cz, w, h, w, [0.58, 0.64, 0.82],
          { top: TEX.NEON_GRID, side: TEX.URBAN_WALL, bottom: TEX.STEEL },
          [2, 2], [2, Math.max(2, Math.round(h / 10))], 0
        );
        setTexSafe(mb, TEX.NONE);
        mb.box(cx, h + 0.6, cz, w * 0.82, 0.9, w * 0.82, accent, 0.9);
      }
    }
    setTexSafe(mb, TEX.NONE);
  }

  function addBridgeGeometryAndColliders(mb, boxes, br) {
    const TEX = getTex();
    const deckH = br.yTop - br.yBottom;
    const deckCy = br.yBottom + deckH * 0.5;
    const mainRgb = hexToRgb(br.color || '#e2e8f0');
    const roofRgb = hexToRgb(br.roof || '#f1f5f9');
    const pillarRgb = hexToRgb(br.pillarColor || '#e2e8f0');
    const deckTex = br.deckTexKey ? TEX[br.deckTexKey] : TEX.STEEL;
    const roofTex = br.roofTexKey ? TEX[br.roofTexKey] : TEX.ASPHALT;
    const pillarTex = br.pillarTexKey ? TEX[br.pillarTexKey] : TEX.STONE_BRICK;

    boxes.push(makeBoxPrimitive(
      br.x - br.sx * 0.5, br.yBottom, br.z - br.sz * 0.5,
      br.x + br.sx * 0.5, br.yTop, br.z + br.sz * 0.5,
      'platform'
    ));

    if (mb) {
      const uX = Math.max(1, Math.round(br.sx / 4));
      const uZ = Math.max(1, Math.round(br.sz / 4));
      boxFacesSafe(
        mb, br.x, deckCy, br.z, br.sx, deckH, br.sz, mainRgb,
        { top: roofTex, bottom: deckTex, side: deckTex },
        [uX, uZ], [Math.max(uX, uZ), 1], 0
      );

      // Flush top surface tint trim if different
      setTexSafe(mb, roofTex);
      mb.quad(
        [br.x - br.sx * 0.5, br.yTop + 0.02, br.z - br.sz * 0.5],
        [br.x - br.sx * 0.5, br.yTop + 0.02, br.z + br.sz * 0.5],
        [br.x + br.sx * 0.5, br.yTop + 0.02, br.z + br.sz * 0.5],
        [br.x + br.sx * 0.5, br.yTop + 0.02, br.z - br.sz * 0.5],
        [0, 1, 0], roofRgb, [uX, uZ], 0
      );

      if (br.neonEdge) {
        const neonRgb = hexToRgb(br.neonEdge);
        setTexSafe(mb, TEX.NEON_GRID);
        mb.box(br.x, br.yTop + 0.30, br.z - br.sz * 0.5 + 0.4, br.sx, 0.55, 0.6, neonRgb, 0.88, [uX, 1]);
        mb.box(br.x, br.yTop + 0.30, br.z + br.sz * 0.5 - 0.4, br.sx, 0.55, 0.6, neonRgb, 0.88, [uX, 1]);
      }
      setTexSafe(mb, TEX.NONE);
    }

    const pw = 2.6;
    const ox = br.sx * 0.5 - pw * 0.5 - 0.35;
    const oz = br.sz * 0.5 - pw * 0.5 - 0.35;
    const corners = [
      [br.x - ox, br.z - oz],
      [br.x + ox, br.z - oz],
      [br.x - ox, br.z + oz],
      [br.x + ox, br.z + oz],
    ];
    for (let i = 0; i < corners.length; i++) {
      const px = corners[i][0];
      const pz = corners[i][1];
      boxes.push(makeBoxPrimitive(
        px - pw * 0.5, 0, pz - pw * 0.5,
        px + pw * 0.5, br.yBottom, pz + pw * 0.5,
        'wall'
      ));
      if (mb) {
        boxFacesSafe(
          mb, px, br.yBottom * 0.5, pz, pw, br.yBottom, pw, pillarRgb,
          { all: pillarTex }, [1, 1], [1, Math.max(1, Math.round(br.yBottom / 2.6))], 0
        );
      }
    }
    setTexSafe(mb, TEX.NONE);
  }

  function addHelipadDecal(mb, cx, yTop, cz, size) {
    if (!mb) return;
    const TEX = getTex();
    setTexSafe(mb, TEX.NONE);
    const y = yTop + 0.04;
    const cyan = [0.22, 0.85, 0.98];
    const r = size * 0.34;
    mb.box(cx, y + 0.03, cz - r, r * 2, 0.06, 0.48, cyan, 0.78);
    mb.box(cx, y + 0.03, cz + r, r * 2, 0.06, 0.48, cyan, 0.78);
    mb.box(cx - r, y + 0.03, cz, 0.48, 0.06, r * 2, cyan, 0.78);
    mb.box(cx + r, y + 0.03, cz, 0.48, 0.06, r * 2, cyan, 0.78);
    const hW = r * 0.45;
    mb.box(cx - hW, y + 0.04, cz, 0.6, 0.06, r * 1.1, [0.98, 0.82, 0.2], 0.85);
    mb.box(cx + hW, y + 0.04, cz, 0.6, 0.06, r * 1.1, [0.98, 0.82, 0.2], 0.85);
    mb.box(cx, y + 0.04, cz, hW * 2, 0.06, 0.6, [0.98, 0.82, 0.2], 0.85);
  }

  function addRunwayVisuals(mb, rw) {
    if (!mb || !rw) return;
    const TEX = getTex();
    const w = rw.width;
    const edgeLine = [0.95, 0.97, 1.0];
    const dashLine = [0.98, 0.85, 0.28];
    const lightCyan = [0.22, 0.88, 1.0];
    const lightAmber = [1.0, 0.65, 0.16];

    // Textured ASPHALT flush tarmac at y=0.025 (zero step collision!)
    setTexSafe(mb, TEX.ASPHALT);
    mb.quad(
      [rw.x - w * 0.5, 0.025, rw.zStart],
      [rw.x - w * 0.5, 0.025, rw.zEnd],
      [rw.x + w * 0.5, 0.025, rw.zEnd],
      [rw.x + w * 0.5, 0.025, rw.zStart],
      [0, 1, 0], [0.95, 0.97, 1.0], [4, 34], 0
    );

    // Side threshold & dashed markings (crisp untextured white/gold paint)
    setTexSafe(mb, TEX.NONE);
    const ex = w * 0.5 - 0.85;
    mb.quad(
      [rw.x - ex - 0.28, 0.04, rw.zStart + 2],
      [rw.x - ex - 0.28, 0.04, rw.zEnd - 2],
      [rw.x - ex + 0.28, 0.04, rw.zEnd - 2],
      [rw.x - ex + 0.28, 0.04, rw.zStart + 2],
      [0, 1, 0], edgeLine, [1, 1], 0.28
    );
    mb.quad(
      [rw.x + ex - 0.28, 0.04, rw.zStart + 2],
      [rw.x + ex - 0.28, 0.04, rw.zEnd - 2],
      [rw.x + ex + 0.28, 0.04, rw.zEnd - 2],
      [rw.x + ex + 0.28, 0.04, rw.zStart + 2],
      [0, 1, 0], edgeLine, [1, 1], 0.28
    );

    // Threshold piano keys
    for (let k = -3; k <= 3; k++) {
      if (k === 0) continue;
      const kx = rw.x + k * 2.6;
      mb.quad(
        [kx - 0.65, 0.045, rw.zStart + 3],
        [kx - 0.65, 0.045, rw.zStart + 12],
        [kx + 0.65, 0.045, rw.zStart + 12],
        [kx + 0.65, 0.045, rw.zStart + 3],
        [0, 1, 0], edgeLine, [1, 1], 0.32
      );
    }

    // Center dashed takeoff guidelines + glowing runway edge beacons
    for (let z = rw.zStart + 18; z < rw.zEnd - 6; z += 16) {
      mb.quad(
        [rw.x - 0.35, 0.045, z],
        [rw.x - 0.35, 0.045, z + 8.5],
        [rw.x + 0.35, 0.045, z + 8.5],
        [rw.x + 0.35, 0.045, z],
        [0, 1, 0], dashLine, [1, 1], 0.48
      );
      const lampColor = z > rw.zEnd - 48 ? lightAmber : lightCyan;
      mb.box(rw.x - w * 0.5 - 0.8, 0.32, z + 3, 0.6, 0.6, 0.6, lampColor, 0.92);
      mb.box(rw.x + w * 0.5 + 0.8, 0.32, z + 3, 0.6, 0.6, 0.6, lampColor, 0.92);
    }
  }

  function addRaceTrackVisuals(mb, checkpoints) {
    if (!mb || !checkpoints || checkpoints.length < 3) return;
    const TEX = getTex();
    const roadRgb = [0.92, 0.95, 1.0];
    const curbCyan = [0.14, 0.92, 1.0];
    const curbMag = [0.96, 0.28, 0.82];
    const goldRgb = [1.0, 0.84, 0.24];
    const trackHalfW = 12.8;

    const n = checkpoints.length;
    for (let i = 0; i < n; i++) {
      const a = checkpoints[i];
      const b = checkpoints[(i + 1) % n];

      const overBridge = (a.y > 0.5 || b.y > 0.5);
      if (!overBridge) {
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const len = Math.hypot(dx, dz) || 1;
        const lx = (dz / len) * trackHalfW;
        const lz = (-dx / len) * trackHalfW;
        const y = 0.035;

        // Textured ASPHALT highway track deck
        setTexSafe(mb, TEX.ASPHALT);
        mb.quad(
          [a.x - lx, y, a.z - lz],
          [b.x - lx, y, b.z - lz],
          [b.x + lx, y, b.z + lz],
          [a.x + lx, y, a.z + lz],
          [0, 1, 0], roadRgb, [3, Math.max(3, Math.round(len / 5))], 0
        );

        // Glowing NEON_GRID side curb strips
        const sx = (dz / len) * (trackHalfW - 0.6);
        const sz = (-dx / len) * (trackHalfW - 0.6);
        const swx = (dz / len) * 0.72;
        const swz = (-dx / len) * 0.72;
        const cLeft = (i % 2 === 0) ? curbCyan : curbMag;
        const cRight = (i % 2 === 0) ? curbMag : curbCyan;

        setTexSafe(mb, TEX.NEON_GRID);
        mb.quad(
          [a.x + sx - swx, y + 0.025, a.z + sz - swz],
          [b.x + sx - swx, y + 0.025, b.z + sz - swz],
          [b.x + sx + swx, y + 0.025, b.z + sz + swz],
          [a.x + sx + swx, y + 0.025, a.z + sz + swz],
          [0, 1, 0], cLeft, [1, Math.max(2, Math.round(len / 8))], 0.85
        );
        mb.quad(
          [a.x - sx - swx, y + 0.025, a.z - sz - swz],
          [b.x - sx - swx, y + 0.025, b.z - sz - swz],
          [b.x - sx + swx, y + 0.025, b.z - sz + swz],
          [a.x - sx + swx, y + 0.025, a.z - sz + swz],
          [0, 1, 0], cRight, [1, Math.max(2, Math.round(len / 8))], 0.85
        );
      }

      // Checkpoint Gate Arch (wide 30m clear gap so cars never snag pillars!)
      const cp = a;
      const cosY = Math.cos(cp.yaw);
      const sinY = Math.sin(cp.yaw);
      const gateHalf = 15.2;
      const lx = cosY * gateHalf;
      const lz = -sinY * gateHalf;
      const baseY = cp.y || 0;
      const archH = 10.2;
      const isStart = (i === 0);
      const gateColor = isStart ? goldRgb : ((i % 2 === 0) ? curbCyan : curbMag);

      boxFacesSafe(mb, cp.x + lx, baseY + archH * 0.5, cp.z + lz, 1.6, archH, 1.6, [0.9, 0.94, 1.0], { all: TEX.STEEL }, [1, 1], [1, 3], 0);
      boxFacesSafe(mb, cp.x - lx, baseY + archH * 0.5, cp.z - lz, 1.6, archH, 1.6, [0.9, 0.94, 1.0], { all: TEX.STEEL }, [1, 1], [1, 3], 0);

      setTexSafe(mb, TEX.NEON_GRID);
      mb.box(cp.x + lx, baseY + archH * 0.5, cp.z + lz, 1.9, 1.4, 1.9, gateColor, 0.92);
      mb.box(cp.x - lx, baseY + archH * 0.5, cp.z - lz, 1.9, 1.4, 1.9, gateColor, 0.92);

      const beamTop = baseY + archH + 1.0;
      const beamBot = baseY + archH - 0.35;
      const fwdX = sinY * 0.8;
      const fwdZ = cosY * 0.8;
      const p1 = [cp.x - lx - fwdX, beamBot, cp.z - lz - fwdZ];
      const p2 = [cp.x + lx - fwdX, beamBot, cp.z + lz - fwdZ];
      const p3 = [cp.x + lx - fwdX, beamTop, cp.z + lz - fwdZ];
      const p4 = [cp.x - lx - fwdX, beamTop, cp.z - lz - fwdZ];
      mb.quad(p1, p2, p3, p4, [-sinY, 0, -cosY], gateColor, [6, 1], 0.92);

      const q1 = [cp.x + lx + fwdX, beamBot, cp.z + lz + fwdZ];
      const q2 = [cp.x - lx + fwdX, beamBot, cp.z - lz + fwdZ];
      const q3 = [cp.x - lx + fwdX, beamTop, cp.z - lz + fwdZ];
      const q4 = [cp.x + lx + fwdX, beamTop, cp.z + lz + fwdZ];
      mb.quad(q1, q2, q3, q4, [sinY, 0, cosY], gateColor, [6, 1], 0.92);
      mb.quad(p4, p3, q1, q2, [0, 1, 0], gateColor, [6, 1], 0.78);
      mb.quad(q2, q1, p2, p1, [0, -1, 0], gateColor, [6, 1], 0.78);

      // Start/Finish checkered line on CP 0
      if (isStart) {
        setTexSafe(mb, TEX.NONE);
        for (let c = -6; c <= 6; c++) {
          const sx = cp.x + cosY * (c * 2.0);
          const sz = cp.z - sinY * (c * 2.0);
          const col = (c % 2 === 0) ? [0.97, 0.98, 1.0] : [0.08, 0.10, 0.14];
          mb.box(sx, baseY + 0.06, sz, 1.9, 0.05, 2.4, col, c % 2 === 0 ? 0.35 : 0);
        }
      }
    }
    setTexSafe(mb, TEX.NONE);
  }

  // =========================================================================
  // MAIN MAP INSTANCE BUILDER
  // =========================================================================

  function buildMapInstance(renderer, mapId) {
    const def = MAP_DEFS[mapId] || MAP_DEFS.proving_ground;
    const TEX = getTex();
    const halfSize = def.halfSize;
    const ceilingY = def.ceilingY || 115;

    const boxes = [];
    const rampPrims = [];

    const hasGl = !!(renderer && renderer.gl && global.BC_RENDERER && global.BC_RENDERER.MeshBuilder);
    const mb = hasGl ? new global.BC_RENDERER.MeshBuilder() : null;

    // 1. Textured Ground Plane + Perimeter Retaining Walls
    if (mb) {
      const groundTex = def.groundTexKey ? TEX[def.groundTexKey] : TEX.GRASS_TOP;
      const gTint = def.groundTint || [0.96, 1.0, 0.95];
      const gTintAlt = shadeRgb(gTint, 0.94);
      const tile = 25;
      const steps = Math.ceil((halfSize * 2) / tile);
      const start = -halfSize;

      setTexSafe(mb, groundTex);
      for (let ix = 0; ix < steps; ix++) {
        for (let iz = 0; iz < steps; iz++) {
          const x0 = start + ix * tile;
          const z0 = start + iz * tile;
          const x1 = Math.min(halfSize, x0 + tile);
          const z1 = Math.min(halfSize, z0 + tile);
          const col = ((ix + iz) & 1) === 0 ? gTint : gTintAlt;
          const uX = Math.max(1, Math.round((x1 - x0) / 4));
          const uZ = Math.max(1, Math.round((z1 - z0) / 4));
          mb.quad(
            [x0, 0, z0], [x0, 0, z1], [x1, 0, z1], [x1, 0, z0],
            [0, 1, 0], col, [uX, uZ], 0
          );
        }
      }

      // Optional Urban Grass Park Lawns (skyport_city)
      if (def.parkLawns) {
        setTexSafe(mb, TEX.GRASS_TOP);
        for (let i = 0; i < def.parkLawns.length; i++) {
          const pl = def.parkLawns[i];
          const x0 = pl.x - pl.sx * 0.5, x1 = pl.x + pl.sx * 0.5;
          const z0 = pl.z - pl.sz * 0.5, z1 = pl.z + pl.sz * 0.5;
          mb.quad(
            [x0, 0.03, z0], [x0, 0.03, z1], [x1, 0.03, z1], [x1, 0.03, z0],
            [0, 1, 0], [0.95, 1.0, 0.94], [Math.max(2, Math.round(pl.sx / 4)), Math.max(2, Math.round(pl.sz / 4))], 0
          );
        }
      }

      // Perimeter textured retaining walls + neon/hazard trim
      const wallH = def.isRaceMap ? 5.0 : 6.0;
      const wallT = 2.6;
      const wallTex = def.isRaceMap ? TEX.STEEL : TEX.STONE_BRICK;
      const wallRgb = def.isRaceMap ? [0.76, 0.82, 0.92] : [0.92, 0.94, 0.92];
      const trimTex = def.isRaceMap ? TEX.NEON_GRID : TEX.HAZARD;
      const trimRgb = def.isRaceMap ? [0.16, 0.92, 1.0] : [1.0, 0.98, 0.92];
      const span = halfSize * 2 + wallT * 2;
      const wallRep = Math.max(12, Math.round(span / 5));

      boxFacesSafe(mb, 0, wallH * 0.5, -halfSize - wallT * 0.5, span, wallH, wallT, wallRgb, { all: wallTex }, [wallRep, 1], [wallRep, 2], 0);
      boxFacesSafe(mb, 0, wallH * 0.5, halfSize + wallT * 0.5, span, wallH, wallT, wallRgb, { all: wallTex }, [wallRep, 1], [wallRep, 2], 0);
      boxFacesSafe(mb, -halfSize - wallT * 0.5, wallH * 0.5, 0, wallT, wallH, span, wallRgb, { all: wallTex }, [1, wallRep], [wallRep, 2], 0);
      boxFacesSafe(mb, halfSize + wallT * 0.5, wallH * 0.5, 0, wallT, wallH, span, wallRgb, { all: wallTex }, [1, wallRep], [wallRep, 2], 0);

      setTexSafe(mb, trimTex);
      const trimEmit = def.isRaceMap ? 0.85 : 0.25;
      mb.box(0, wallH + 0.3, -halfSize - 0.5, span, 0.55, 0.65, trimRgb, trimEmit, [wallRep, 1]);
      mb.box(0, wallH + 0.3, halfSize + 0.5, span, 0.55, 0.65, trimRgb, trimEmit, [wallRep, 1]);
      mb.box(-halfSize - 0.5, wallH + 0.3, 0, 0.65, 0.55, span, trimRgb, trimEmit, [1, wallRep]);
      mb.box(halfSize + 0.5, wallH + 0.3, 0, 0.65, 0.55, span, trimRgb, trimEmit, [1, wallRep]);
      setTexSafe(mb, TEX.NONE);
    }

    // 2. Textured Runway (Proving Ground)
    if (def.runway) {
      addRunwayVisuals(mb, def.runway);
    }

    // 3. Solid Elevated Platforms (Stone Brick fortresses, Urban rooftop decks, Cyber plazas)
    const platforms = def.platforms || [];
    for (let i = 0; i < platforms.length; i++) {
      const p = platforms[i];
      boxes.push(makeBoxPrimitive(
        p.x - p.sx * 0.5, 0, p.z - p.sz * 0.5,
        p.x + p.sx * 0.5, p.yTop, p.z + p.sz * 0.5,
        'platform'
      ));
      if (mb) {
        const bodyRgb = hexToRgb(p.color || '#f1f5f9');
        const roofRgb = hexToRgb(p.roof || '#e2e8f0');
        const wallTex = p.wallTexKey ? TEX[p.wallTexKey] : TEX.STONE_BRICK;
        const roofTex = p.roofTexKey ? TEX[p.roofTexKey] : TEX.STEEL;
        const uX = Math.max(1, Math.round(p.sx / 4));
        const uZ = Math.max(1, Math.round(p.sz / 4));
        const uY = Math.max(1, Math.round(p.yTop / 3.5));

        boxFacesSafe(
          mb, p.x, p.yTop * 0.5, p.z, p.sx, p.yTop, p.sz, bodyRgb,
          { top: roofTex, bottom: wallTex, side: wallTex },
          [uX, uZ], [Math.max(uX, uZ), uY], 0
        );
        setTexSafe(mb, roofTex);
        mb.quad(
          [p.x - p.sx * 0.5, p.yTop + 0.02, p.z - p.sz * 0.5],
          [p.x - p.sx * 0.5, p.yTop + 0.02, p.z + p.sz * 0.5],
          [p.x + p.sx * 0.5, p.yTop + 0.02, p.z + p.sz * 0.5],
          [p.x + p.sx * 0.5, p.yTop + 0.02, p.z - p.sz * 0.5],
          [0, 1, 0], roofRgb, [uX, uZ], 0
        );

        // Optional Stone Brick Fortress Battlements along the back parapet
        if (p.battlements) {
          const zBack = p.z + p.sz * 0.5 - 1.1;
          for (let bx = p.x - p.sx * 0.5 + 2.5; bx <= p.x + p.sx * 0.5 - 2.5; bx += 5.0) {
            boxes.push(makeBoxPrimitive(bx - 1.3, p.yTop, zBack - 1.0, bx + 1.3, p.yTop + 1.8, zBack + 1.0, 'wall'));
            boxFacesSafe(mb, bx, p.yTop + 0.9, zBack, 2.6, 1.8, 2.0, [0.95, 0.95, 0.94], { all: TEX.STONE_BRICK }, [1, 1], [1, 1], 0);
          }
        }
        if (p.helipad) {
          addHelipadDecal(mb, p.x, p.yTop, p.z, Math.min(p.sx, p.sz));
        }
        setTexSafe(mb, TEX.NONE);
      }
    }

    // 4. Dual-Level Floating Bridges
    const bridges = def.bridges || [];
    for (let i = 0; i < bridges.length; i++) {
      addBridgeGeometryAndColliders(mb, boxes, bridges[i]);
    }

    // 5. Drivable Ramps, Stunt Jumps & Wave Bumps (Textured!)
    const ramps = def.ramps || [];
    for (let i = 0; i < ramps.length; i++) {
      const r = ramps[i];
      rampPrims.push(makeRampPrimitive(r));
      if (mb) {
        const topRgb = hexToRgb(r.color || '#f1f5f9');
        const sideRgb = shadeRgb(topRgb, 0.85);
        const rTex = r.texKey ? TEX[r.texKey] : TEX.ASPHALT;
        setTexSafe(mb, rTex);
        mb.worldRamp(r.x, r.z, r.sx, r.sz, r.yLow || 0, r.yHigh, r.dir, topRgb, sideRgb);
        setTexSafe(mb, TEX.NONE);
      }
    }

    // 6. Tactical Cargo Containers (skyport_city)
    const containers = def.containers || [];
    for (let i = 0; i < containers.length; i++) {
      const ct = containers[i];
      boxes.push(makeBoxPrimitive(
        ct.x - ct.sx * 0.5, 0, ct.z - ct.sz * 0.5,
        ct.x + ct.sx * 0.5, ct.sy, ct.z + ct.sz * 0.5,
        'platform'
      ));
      if (mb) {
        const cTex = ct.texKey ? TEX[ct.texKey] : TEX.STEEL;
        const col = hexToRgb(ct.color || '#e2e8f0');
        boxFacesSafe(
          mb, ct.x, ct.sy * 0.5, ct.z, ct.sx, ct.sy, ct.sz, col,
          { all: cTex }, [Math.max(1, Math.round(ct.sx / 3)), Math.max(1, Math.round(ct.sz / 3))], [2, 1], 0
        );
      }
    }

    // 7. Terraced Voxel Grass/Dirt Hills (with full AABB colliders!)
    const hills = def.hills || [];
    const hillTint = def.isRaceMap ? [0.58, 0.74, 0.68] : [0.98, 1.0, 0.96];
    for (let i = 0; i < hills.length; i++) {
      addTerracedHill(mb, boxes, hills[i], hillTint);
    }

    // 8. Voxel Trees (WOOD trunks + layered GRASS_TOP foliage + colliders!)
    const trees = def.trees || [];
    for (let i = 0; i < trees.length; i++) {
      addVoxelTree(mb, boxes, trees[i], Boolean(def.isRaceMap));
    }

    // 9. Tall Glass-Curtain Skyscrapers & Control Towers
    const towers = def.towers || [];
    for (let i = 0; i < towers.length; i++) {
      const tw = towers[i];
      boxes.push(makeBoxPrimitive(
        tw.x - tw.sx * 0.5, 0, tw.z - tw.sz * 0.5,
        tw.x + tw.sx * 0.5, tw.sy, tw.z + tw.sz * 0.5,
        'platform'
      ));
      if (mb) {
        const col = hexToRgb(tw.color || '#e2e8f0');
        const roofCol = hexToRgb(tw.roof || '#38bdf8');
        const twTex = tw.texKey ? TEX[tw.texKey] : TEX.URBAN_WALL;
        const uX = Math.max(1, Math.round(tw.sx / 5));
        const uZ = Math.max(1, Math.round(tw.sz / 5));
        const uY = Math.max(2, Math.round(tw.sy / 6));

        boxFacesSafe(
          mb, tw.x, tw.sy * 0.5, tw.z, tw.sx, tw.sy, tw.sz, col,
          { top: TEX.STEEL, bottom: TEX.STEEL, side: twTex },
          [uX, uZ], [Math.max(uX, uZ), uY], 0
        );
        setTexSafe(mb, TEX.NONE);
        mb.box(tw.x, tw.sy + 0.25, tw.z, tw.sx - 0.6, 0.5, tw.sz - 0.6, roofCol, tw.isTower ? 0.5 : 0);
        if (tw.isTower) {
          for (let wy = 6; wy < tw.sy - 3; wy += 7.5) {
            mb.box(tw.x, wy, tw.z, tw.sx + 0.16, 0.65, tw.sz + 0.16, roofCol, 0.72);
          }
          mb.box(tw.x, tw.sy + 1.4, tw.z, 1.0, 2.0, 1.0, [0.98, 0.24, 0.24], 0.95);
        }
      }
    }

    // 10. Overhead Radar Arches (Proving Ground Runway Speed Gate)
    const arches = def.arches || [];
    for (let i = 0; i < arches.length; i++) {
      const a = arches[i];
      const halfSpan = a.spanX * 0.5;
      const t = a.thickness || 2.2;
      const topH = a.clearY + t;
      boxes.push(makeBoxPrimitive(a.x - halfSpan - t, 0, a.z - t * 0.5, a.x - halfSpan, topH, a.z + t * 0.5, 'wall'));
      boxes.push(makeBoxPrimitive(a.x + halfSpan, 0, a.z - t * 0.5, a.x + halfSpan + t, topH, a.z + t * 0.5, 'wall'));
      boxes.push(makeBoxPrimitive(a.x - halfSpan - t, a.clearY, a.z - t * 0.5, a.x + halfSpan + t, topH, a.z + t * 0.5, 'platform'));
      if (mb) {
        const pCol = hexToRgb(a.pillarColor || '#e2e8f0');
        const cCol = hexToRgb(a.color || '#38bdf8');
        const pTex = a.pillarTexKey ? TEX[a.pillarTexKey] : TEX.STONE_BRICK;
        boxFacesSafe(mb, a.x - halfSpan - t * 0.5, topH * 0.5, a.z, t, topH, t, pCol, { all: pTex }, [1, 1], [1, 5], 0);
        boxFacesSafe(mb, a.x + halfSpan + t * 0.5, topH * 0.5, a.z, t, topH, t, pCol, { all: pTex }, [1, 1], [1, 5], 0);
        boxFacesSafe(mb, a.x, a.clearY + t * 0.5, a.z, a.spanX + t * 2, t, t, [0.98, 0.98, 0.98], { all: TEX.HAZARD }, [8, 1], [8, 1], 0);
        setTexSafe(mb, TEX.NONE);
        mb.box(a.x, a.clearY + t * 0.5, a.z, a.spanX + 0.4, 0.55, t + 0.18, cCol, 0.92);
      }
    }

    // 11. Race Track Paving & Illuminated Checkpoint Gate Arches (Neon Circuit)
    if (def.isRaceMap && def.checkpoints) {
      addRaceTrackVisuals(mb, def.checkpoints);
    }

    // 12. Distant Scenic Mountain / Skyline Horizon Backdrop
    addHorizonBackdrop(mb, halfSize, def.horizonStyle || 'mountains');

    // 13. Boost Pads
    const boostPads = (def.boostPads || []).map((bp) => {
      const len = Math.hypot(bp.dx || 0, bp.dy || 0, bp.dz || 0) || 1;
      return {
        x: bp.x,
        y: bp.y || 0,
        z: bp.z,
        sx: bp.sx || 7,
        sz: bp.sz || 12,
        dx: (bp.dx || 0) / len,
        dy: (bp.dy || 0) / len,
        dz: (bp.dz || 0) / len,
        power: bp.power || 30,
      };
    });

    if (mb) {
      const padBase = [0.22, 0.45, 0.65];
      const padGlow = [0.14, 0.94, 1.0];
      for (let i = 0; i < boostPads.length; i++) {
        const bp = boostPads[i];
        const y = bp.y + 0.05;
        setTexSafe(mb, TEX.TECH);
        mb.box(bp.x, y, bp.z, bp.sx, 0.08, bp.sz, padBase, 0.25, [2, 2]);
        setTexSafe(mb, TEX.NONE);
        const stripes = 3;
        const alongX = Math.abs(bp.dx) > Math.abs(bp.dz);
        for (let s = 0; s < stripes; s++) {
          const f = ((s + 0.5) / stripes - 0.5) * 0.72;
          if (alongX) {
            mb.box(bp.x + f * bp.sx, y + 0.05, bp.z, bp.sx * 0.14, 0.06, bp.sz * 0.82, padGlow, 0.95);
          } else {
            mb.box(bp.x, y + 0.05, bp.z + f * bp.sz, bp.sx * 0.82, 0.06, bp.sz * 0.14, padGlow, 0.95);
          }
        }
      }
    }

    // 14. Runtime Destructible Wooden Supply Crates
    const crates = (def.crates || []).map((c, idx) => ({
      id: idx + 1,
      x: c.x,
      y: c.y !== undefined ? c.y : 1.1,
      z: c.z,
      sx: c.sx || 2.2,
      sy: c.sy || 2.2,
      sz: c.sz || 2.2,
      hp: c.hp || 65,
      maxHp: c.hp || 65,
      alive: true,
      flash: 0,
      color: c.color || '#ffffff',
    }));

    // 15. Floating Aerial Flight Rings
    const skyRings = (def.skyRings || []).map((r, idx) => ({
      id: r.id || (idx + 1),
      x: r.x,
      y: r.y,
      z: r.z,
      radius: r.radius || 10.0,
      axis: r.axis || 'z',
      passed: false,
      cooldown: 0,
    }));

    // 16. Target Spawns & Checkpoints clones
    const targetSpawns = (def.targetSpawns || []).map((t) => ({
      x: t.x,
      y: t.y || 2.0,
      z: t.z,
      yaw: t.yaw || 0,
      patrol: !!t.patrol,
      archetype: t.archetype || 'tank',
    }));

    const checkpoints = (def.checkpoints || []).map((cp) => ({
      x: cp.x,
      y: cp.y || 0,
      z: cp.z,
      yaw: cp.yaw || 0,
      radius: cp.radius || 15,
    }));

    // 17. Atmospheric Voxel Clouds
    const clouds = [];
    const cloudCount = 18;
    for (let i = 0; i < cloudCount; i++) {
      const ang = (i / cloudCount) * Math.PI * 2 + 0.35;
      const dist = halfSize * (0.42 + ((i * 37) % 100) / 105);
      clouds.push({
        x: Math.cos(ang) * dist,
        y: 78 + ((i * 19) % 30),
        z: Math.sin(ang) * dist,
        sx: 20 + ((i * 13) % 22),
        sy: 3.8 + ((i * 7) % 3),
        sz: 12 + ((i * 11) % 14),
        speed: 1.5 + (i % 4) * 0.55,
      });
    }

    // Build shared unit-radius glowing torus mesh for skyRings & textured 1x1x1 crateMesh!
    let ringMesh = null;
    let crateMesh = null;
    if (hasGl) {
      const rmb = new global.BC_RENDERER.MeshBuilder();
      setTexSafe(rmb, TEX.NONE);
      rmb.torusRing(0, 0, 0, 1.0, 0.085, 24, 'z', [1.0, 1.0, 1.0], 0.92);
      ringMesh = rmb.build(renderer.gl);

      const cmb = new global.BC_RENDERER.MeshBuilder();
      setTexSafe(cmb, TEX.CRATE);
      cmb.box(0, 0, 0, 1.0, 1.0, 1.0, [1.0, 1.0, 1.0], 0, [1, 1]);
      setTexSafe(cmb, TEX.NONE);
      crateMesh = cmb.build(renderer.gl);
    }

    const staticMesh = mb ? mb.build(renderer.gl) : null;

    // =======================================================================
    // UNIFIED 3D PHYSICS COLLIDER (map.collider)
    // =======================================================================
    function raycastInternal(origin, dir, maxDist, includeCrates) {
      const ox = origin[0], oy = origin[1], oz = origin[2];
      let dx = dir[0], dy = dir[1], dz = dir[2];
      const lenSq = dx * dx + dy * dy + dz * dz;
      if (lenSq < 1e-12) return null;
      if (Math.abs(lenSq - 1) > 1e-4) {
        const inv = 1 / Math.sqrt(lenSq);
        dx *= inv; dy *= inv; dz *= inv;
      }

      const limit = (maxDist !== undefined && maxDist !== null) ? maxDist : 550;
      let bestT = limit;
      let hitFound = false;
      let bnx = 0, bny = 1, bnz = 0;
      let bType = 'ground';
      let bCrateId = null;

      // 1. Ground plane y = 0
      if (dy < -1e-6 && oy >= -0.25) {
        const t = oy <= 0 ? 0 : (oy / -dy);
        if (t <= bestT) {
          const px = ox + dx * t;
          const pz = oz + dz * t;
          if (Math.abs(px) <= halfSize + 1.0 && Math.abs(pz) <= halfSize + 1.0) {
            bestT = t; hitFound = true;
            bnx = 0; bny = 1; bnz = 0; bType = 'ground'; bCrateId = null;
          }
        }
      }

      // 2. Arena perimeter walls
      if (dx > 1e-6) {
        const t = (halfSize - ox) / dx;
        if (t >= 0 && t < bestT) {
          const py = oy + dy * t, pz = oz + dz * t;
          if (py >= -0.5 && py <= ceilingY + 1 && Math.abs(pz) <= halfSize + 0.5) {
            bestT = t; hitFound = true; bnx = -1; bny = 0; bnz = 0; bType = 'wall'; bCrateId = null;
          }
        }
      } else if (dx < -1e-6) {
        const t = (-halfSize - ox) / dx;
        if (t >= 0 && t < bestT) {
          const py = oy + dy * t, pz = oz + dz * t;
          if (py >= -0.5 && py <= ceilingY + 1 && Math.abs(pz) <= halfSize + 0.5) {
            bestT = t; hitFound = true; bnx = 1; bny = 0; bnz = 0; bType = 'wall'; bCrateId = null;
          }
        }
      }
      if (dz > 1e-6) {
        const t = (halfSize - oz) / dz;
        if (t >= 0 && t < bestT) {
          const py = oy + dy * t, px = ox + dx * t;
          if (py >= -0.5 && py <= ceilingY + 1 && Math.abs(px) <= halfSize + 0.5) {
            bestT = t; hitFound = true; bnx = 0; bny = 0; bnz = -1; bType = 'wall'; bCrateId = null;
          }
        }
      } else if (dz < -1e-6) {
        const t = (-halfSize - oz) / dz;
        if (t >= 0 && t < bestT) {
          const py = oy + dy * t, px = ox + dx * t;
          if (py >= -0.5 && py <= ceilingY + 1 && Math.abs(px) <= halfSize + 0.5) {
            bestT = t; hitFound = true; bnx = 0; bny = 0; bnz = 1; bType = 'wall'; bCrateId = null;
          }
        }
      }

      const isVerticalDown = (Math.abs(dx) < 1e-4 && Math.abs(dz) < 1e-4 && dy < 0);

      // 3. Static AABBs (platforms, bridges, pillars, hills, trees, containers, towers, arches)
      for (let i = 0; i < boxes.length; i++) {
        const b = boxes[i];
        if (isVerticalDown) {
          if (ox < b.minX || ox > b.maxX || oz < b.minZ || oz > b.maxZ || oy < b.minY) continue;
        }
        const hit = raycastBoxPrim(ox, oy, oz, dx, dy, dz, b.minX, b.minY, b.minZ, b.maxX, b.maxY, b.maxZ, bestT);
        if (hit && hit.t < bestT) {
          bestT = hit.t;
          hitFound = true;
          bnx = hit.nx; bny = hit.ny; bnz = hit.nz;
          bType = hit.ny > 0.5 ? b.topSurfaceType : 'wall';
          bCrateId = null;
        }
      }

      // 4. Static Ramps (exact sloped prisms)
      for (let i = 0; i < rampPrims.length; i++) {
        const rp = rampPrims[i];
        if (isVerticalDown) {
          if (ox < rp.minX || ox > rp.maxX || oz < rp.minZ || oz > rp.maxZ || oy < rp.yBase) continue;
        }
        const hit = raycastRampPrim(ox, oy, oz, dx, dy, dz, rp, bestT);
        if (hit && hit.t < bestT) {
          bestT = hit.t;
          hitFound = true;
          bnx = hit.nx; bny = hit.ny; bnz = hit.nz;
          bType = hit.surfaceType;
          bCrateId = null;
        }
      }

      // 5. Destructible Crates
      if (includeCrates) {
        for (let i = 0; i < crates.length; i++) {
          const c = crates[i];
          if (!c.alive) continue;
          const hx = c.sx * 0.5, hy = c.sy * 0.5, hz = c.sz * 0.5;
          if (isVerticalDown) {
            if (ox < c.x - hx || ox > c.x + hx || oz < c.z - hz || oz > c.z + hz) continue;
          }
          const hit = raycastBoxPrim(
            ox, oy, oz, dx, dy, dz,
            c.x - hx, c.y - hy, c.z - hz,
            c.x + hx, c.y + hy, c.z + hz,
            bestT
          );
          if (hit && hit.t < bestT) {
            bestT = hit.t;
            hitFound = true;
            bnx = hit.nx; bny = hit.ny; bnz = hit.nz;
            bType = 'crate';
            bCrateId = c.id;
          }
        }
      }

      if (!hitFound) return null;
      return {
        hit: true,
        t: bestT,
        point: [ox + dx * bestT, oy + dy * bestT, oz + dz * bestT],
        normal: [bnx, bny, bnz],
        surfaceType: bType,
        crateId: bCrateId,
      };
    }

    const collider = {
      halfSize,
      ceilingY,

      raycast(origin, dir, maxDist) {
        return raycastInternal(origin, dir, maxDist, true);
      },

      queryPointPenetration(worldPoint, radius) {
        const px = worldPoint[0];
        const py = worldPoint[1];
        const pz = worldPoint[2];
        const r = radius > 0 ? radius : 0.5;

        let bestDepth = 0;
        let bnx = 0, bny = 1, bnz = 0;
        let bType = 'ground';

        if (py < r) {
          bestDepth = r - py;
          bnx = 0; bny = 1; bnz = 0; bType = 'ground';
        }

        const dPosX = (px + r) - halfSize;
        if (dPosX > bestDepth) { bestDepth = dPosX; bnx = -1; bny = 0; bnz = 0; bType = 'wall'; }
        const dNegX = (-halfSize) - (px - r);
        if (dNegX > bestDepth) { bestDepth = dNegX; bnx = 1; bny = 0; bnz = 0; bType = 'wall'; }
        const dPosZ = (pz + r) - halfSize;
        if (dPosZ > bestDepth) { bestDepth = dPosZ; bnx = 0; bny = 0; bnz = -1; bType = 'wall'; }
        const dNegZ = (-halfSize) - (pz - r);
        if (dNegZ > bestDepth) { bestDepth = dNegZ; bnx = 0; bny = 0; bnz = 1; bType = 'wall'; }
        const dCeil = (py + r) - ceilingY;
        if (dCeil > bestDepth) { bestDepth = dCeil; bnx = 0; bny = -1; bnz = 0; bType = 'wall'; }

        for (let i = 0; i < boxes.length; i++) {
          const b = boxes[i];
          const p = sphereBoxPenetration(px, py, pz, r, b.minX, b.minY, b.minZ, b.maxX, b.maxY, b.maxZ, b.topSurfaceType);
          if (p && p.depth > bestDepth) {
            bestDepth = p.depth;
            bnx = p.nx; bny = p.ny; bnz = p.nz; bType = p.surfaceType;
          }
        }

        for (let i = 0; i < rampPrims.length; i++) {
          const p = sphereRampPenetration(px, py, pz, r, rampPrims[i]);
          if (p && p.depth > bestDepth) {
            bestDepth = p.depth;
            bnx = p.nx; bny = p.ny; bnz = p.nz; bType = p.surfaceType;
          }
        }

        for (let i = 0; i < crates.length; i++) {
          const c = crates[i];
          if (!c.alive) continue;
          const hx = c.sx * 0.5, hy = c.sy * 0.5, hz = c.sz * 0.5;
          const p = sphereBoxPenetration(
            px, py, pz, r,
            c.x - hx, c.y - hy, c.z - hz,
            c.x + hx, c.y + hy, c.z + hz,
            'crate'
          );
          if (p && p.depth > bestDepth) {
            bestDepth = p.depth;
            bnx = p.nx; bny = p.ny; bnz = p.nz; bType = 'crate';
          }
        }

        if (bestDepth <= 0) return null;
        return {
          hit: true,
          normal: [bnx, bny, bnz],
          depth: bestDepth,
          surfaceType: bType,
        };
      },

      getBoostPadAt(worldPos) {
        const x = worldPos[0], y = worldPos[1], z = worldPos[2];
        for (let i = 0; i < boostPads.length; i++) {
          const bp = boostPads[i];
          if (
            Math.abs(x - bp.x) <= bp.sx * 0.5 + 1.0 &&
            Math.abs(z - bp.z) <= bp.sz * 0.5 + 1.0 &&
            y >= bp.y - 1.2 && y <= bp.y + 4.8
          ) {
            return { dx: bp.dx, dy: bp.dy, dz: bp.dz, power: bp.power };
          }
        }
        return null;
      },

      hasLineOfSight(p0, p1) {
        const dx = p1[0] - p0[0];
        const dy = p1[1] - p0[1];
        const dz = p1[2] - p0[2];
        const dist = Math.hypot(dx, dy, dz);
        if (dist < 0.25) return true;
        const inv = 1 / dist;
        const hit = raycastInternal(p0, [dx * inv, dy * inv, dz * inv], dist - 0.35, true);
        return !hit;
      },

      getGroundHeightAt(x, z, fromY) {
        const startY = (fromY !== undefined && fromY !== null) ? fromY : 135;
        const hit = raycastInternal([x, startY, z], [0, -1, 0], startY + 5, false);
        return hit ? hit.point[1] : 0;
      },
    };

    return {
      id: def.id,
      def,
      halfSize,
      ceilingY,
      mesh: staticMesh,
      ringMesh,
      crateMesh,
      clouds,
      crates,
      boostPads,
      skyRings,
      targetSpawns,
      checkpoints,
      collider,
    };
  }

  global.BC_MAPS = {
    MAP_DEFS,
    buildMapInstance,
  };
})(window);
