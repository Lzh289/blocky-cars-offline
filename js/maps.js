/* Blocky Cars Offline v3.0 — 3D Multi-Elevation Maps & Unified Physics Collider
   Exports: window.BC_MAPS = { MAP_DEFS, buildMapInstance }
   Maps: proving_ground (Sandbox Test Range), skyport_city (3D Urban Arena), neon_circuit (3D Raceway) */
(function (global) {
  'use strict';

  function clamp(v, min, max) {
    return v < min ? min : (v > max ? max : v);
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

  // Helper to generate paired smooth wave bumps (up-ramp + down-ramp meeting seamlessly)
  function makeWaveCourse(x, zStart, count, spacing, width, halfLen, hMin, hMax, color) {
    const ramps = [];
    for (let i = 0; i < count; i++) {
      const cz = zStart + i * spacing;
      const h = hMin + ((i % 2 === 0) ? 0 : (hMax - hMin));
      ramps.push({
        x, z: cz - halfLen * 0.5, sx: width, sz: halfLen,
        yLow: 0, yHigh: h, dir: '+z', color,
      });
      ramps.push({
        x, z: cz + halfLen * 0.5, sx: width, sz: halfLen,
        yLow: 0, yHigh: h, dir: '-z', color,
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
        radius: pt.radius || defaultRadius || 14,
      };
    });
  }

  // =========================================================================
  // 3 SPECTACULAR 3D MAP DEFINITIONS
  // =========================================================================
  const PROVING_GROUND_RAMPS = [
    // Runway north end gentle ski-jump launch ramp
    { x: 0, z: 97, sx: 18, sz: 20, yLow: 0, yHigh: 4.0, dir: '+z', color: '#475569' },

    // Zone B: 3-Tier Stunt Jump Arena (East)
    { x: 46, z: -28, sx: 12, sz: 16, yLow: 0, yHigh: 3.6, dir: '+z', color: '#f59e0b' },
    { x: 68, z: -24, sx: 12, sz: 20, yLow: 0, yHigh: 6.2, dir: '+z', color: '#fb923c' },
    // Tier 2 landing deck exit ramp
    { x: 68, z: 34, sx: 14, sz: 18, yLow: 0, yHigh: 4.5, dir: '-z', color: '#94a3b8' },
    // Tier 3 Mega Stunt Launch Ramp
    { x: 92, z: -20, sx: 14, sz: 24, yLow: 0, yHigh: 9.5, dir: '+z', color: '#ef4444' },
    // Observation Helipad Deck Access Ramp
    { x: 56, z: -88, sx: 24, sz: 10, yLow: 0, yHigh: 7.5, dir: '+x', color: '#64748b' },

    // Zone C: Washboard Wave Track (6 smooth up/down humps at x = -46)
    ...makeWaveCourse(-46, -68, 6, 15, 12, 6.2, 1.45, 2.2, '#d97706'),

    // Staggered Diagonal Moguls (alternating left/right at x = -72 and x = -84)
    { x: -72, z: -56, sx: 10, sz: 5.5, yLow: 0, yHigh: 2.1, dir: '+z', color: '#b45309' },
    { x: -72, z: -50.5, sx: 10, sz: 5.5, yLow: 0, yHigh: 2.1, dir: '-z', color: '#b45309' },
    { x: -84, z: -38, sx: 10, sz: 5.5, yLow: 0, yHigh: 2.3, dir: '+z', color: '#b45309' },
    { x: -84, z: -32.5, sx: 10, sz: 5.5, yLow: 0, yHigh: 2.3, dir: '-z', color: '#b45309' },
    { x: -72, z: -20, sx: 10, sz: 5.5, yLow: 0, yHigh: 2.2, dir: '+z', color: '#b45309' },
    { x: -72, z: -14.5, sx: 10, sz: 5.5, yLow: 0, yHigh: 2.2, dir: '-z', color: '#b45309' },
    { x: -84, z: -2, sx: 10, sz: 5.5, yLow: 0, yHigh: 2.4, dir: '+z', color: '#b45309' },
    { x: -84, z: 3.5, sx: 10, sz: 5.5, yLow: 0, yHigh: 2.4, dir: '-z', color: '#b45309' },

    // Steep Maglev & Heavy Crawler Test Bridge Ramps (x = -56, bridge deck at z = 44..64)
    { x: -56, z: 34, sx: 14, sz: 20, yLow: 0, yHigh: 6.2, dir: '+z', color: '#38bdf8' },
    { x: -56, z: 74, sx: 14, sz: 20, yLow: 0, yHigh: 6.2, dir: '-z', color: '#38bdf8' },
  ];

  const NEON_RAW_CHECKPOINTS = [
    { x: -82, y: 0,   z: -24, radius: 14 }, // CP 0: Start/Finish straight (+Z)
    { x: -82, y: 0,   z: 38,  radius: 14 }, // CP 1: Main straight speed trap
    { x: -62, y: 0,   z: 84,  radius: 15 }, // CP 2: NW sweeping apex
    { x: -18, y: 0,   z: 90,  radius: 14 }, // CP 3: North overpass climb approach
    { x: 24,  y: 4.5, z: 90,  radius: 14 }, // CP 4: Elevated neon overpass crest
    { x: 80,  y: 0,   z: 74,  radius: 15 }, // CP 5: NE wide sweeping bend
    { x: 84,  y: 0,   z: -2,  radius: 15 }, // CP 6: Post-stunt-jump landing gate
    { x: 80,  y: 0,   z: -56, radius: 15 }, // CP 7: SE fast corner entry
    { x: 46,  y: 0,   z: -88, radius: 15 }, // CP 8: South chicane entry
    { x: 4,   y: 0,   z: -66, radius: 15 }, // CP 9: South chicane inner apex
    { x: -46, y: 0,   z: -88, radius: 15 }, // CP 10: SW return straight
    { x: -82, y: 0,   z: -68, radius: 15 }, // CP 11: Final corner onto main straight
  ];

  const MAP_DEFS = {
    proving_ground: {
      id: 'proving_ground',
      name: '全能物理试驾峡谷',
      desc: '200m 航空起飞跑道 · 三级飞跃跳台 · 磁悬波浪坡 · 10 道高空穿环与靶场',
      halfSize: 130,
      ceilingY: 110,
      isSandboxMap: true,
      isRaceMap: false,
      theme: {
        sky: [0.38, 0.72, 0.98],
        fog: [0.76, 0.86, 0.95],
        sun: [1.06, 0.98, 0.86],
        sunDir: [0.48, 0.84, 0.34],
        ground: [0.76, 0.63, 0.48],
        fogStart: 105,
        fogEnd: 310,
      },
      spawnSandbox: { x: 0, y: 1.8, z: -104, yaw: 0 },
      spawnsBlue: [
        [-8, -94, 0], [8, -94, 0], [-20, -86, 0.15], [20, -86, -0.15],
      ],
      spawnsRed: [
        [-14, 96, Math.PI], [14, 96, Math.PI], [-36, 94, Math.PI - 0.2], [36, 94, Math.PI + 0.2],
      ],
      spawnsFFA: [
        [0, -96], [0, 96], [-96, -70], [96, 70],
        [-96, 70], [96, -70], [-42, 0], [42, 0],
      ],
      spawnsRace: [
        [-5, -88, 0], [5, -88, 0], [-5, -97, 0], [5, -97, 0], [-5, -106, 0], [5, -106, 0],
      ],
      runway: { x: 0, zStart: -114, zEnd: 87, width: 22 },
      platforms: [
        // Tier-2 jump landing plateau
        { x: 68, z: 14, sx: 16, sz: 22, yTop: 4.5, color: '#64748b', roof: '#cbd5e1' },
        // Observation Deck & Helipad
        { x: 80, z: -88, sx: 24, sz: 24, yTop: 7.5, color: '#334155', roof: '#475569', helipad: true },
        // Range Bunker Pad
        { x: 0, z: 118, sx: 28, sz: 12, yTop: 3.5, color: '#78350f', roof: '#b45309' },
      ],
      bridges: [
        // Maglev & Suspension Elevated Test Bridge (drivable over AND under!)
        { x: -56, z: 54, sx: 16, sz: 20, yBottom: 4.8, yTop: 6.2, color: '#1e293b', roof: '#38bdf8', pillarColor: '#475569' },
      ],
      ramps: PROVING_GROUND_RAMPS,
      towers: [
        // Canyon perimeter sandstone mesas & aerospace radar tower (outside flight lanes)
        { x: -114, z: -104, sx: 18, sy: 24, sz: 18, color: '#9a5837', roof: '#b87148' },
        { x: 114,  z: 104,  sx: 18, sy: 26, sz: 18, color: '#9a5837', roof: '#b87148' },
        { x: -114, z: 102,  sx: 16, sy: 20, sz: 16, color: '#8c4c2f', roof: '#ad6843' },
        { x: 114,  z: -102, sx: 14, sy: 28, sz: 14, color: '#334155', roof: '#38bdf8', isTower: true },
        { x: -114, z: 0,    sx: 14, sy: 18, sz: 22, color: '#9a5837', roof: '#b87148' },
        { x: 115,  z: 22,   sx: 14, sy: 20, sz: 20, color: '#8c4c2f', roof: '#ad6843' },
      ],
      arches: [
        // Runway Radar Speed Arch (wide 30m span, 14m vertical clearance!)
        { x: 0, z: 68, spanX: 30, clearY: 14.5, thickness: 2.2, color: '#38bdf8', pillarColor: '#1e293b' },
      ],
      boostPads: [
        // Runway takeoff accelerators
        { x: 0,  y: 0, z: -76, sx: 10, sz: 14, dx: 0, dy: 0, dz: 1, power: 28 },
        { x: 0,  y: 0, z: -22, sx: 10, sz: 14, dx: 0, dy: 0, dz: 1, power: 28 },
        // Stunt jump approach pads
        { x: 46, y: 0, z: -50, sx: 8,  sz: 12, dx: 0, dy: 0, dz: 1, power: 30 },
        { x: 68, y: 0, z: -50, sx: 8,  sz: 12, dx: 0, dy: 0, dz: 1, power: 34 },
        { x: 92, y: 0, z: -52, sx: 9,  sz: 14, dx: 0, dy: 0, dz: 1, power: 40 },
        // Maglev bridge approach pad
        { x: -56, y: 0, z: 16, sx: 8,  sz: 10, dx: 0, dy: 0, dz: 1, power: 26 },
      ],
      skyRings: [
        { id: 1,  x: 0,   y: 16, z: 106, radius: 10.0, axis: 'z' },
        { id: 2,  x: 54,  y: 25, z: 96,  radius: 10.0, axis: 'x' },
        { id: 3,  x: 92,  y: 18, z: 14,  radius: 9.5,  axis: 'z' },
        { id: 4,  x: 92,  y: 34, z: -58, radius: 10.0, axis: 'z' },
        { id: 5,  x: 42,  y: 44, z: -96, radius: 10.0, axis: 'x' },
        { id: 6,  x: -36, y: 48, z: -86, radius: 10.0, axis: 'x' },
        { id: 7,  x: -86, y: 36, z: -26, radius: 10.0, axis: 'z' },
        { id: 8,  x: -56, y: 24, z: 54,  radius: 9.5,  axis: 'z' },
        { id: 9,  x: -18, y: 34, z: 18,  radius: 10.0, axis: 'z' },
        { id: 10, x: 0,   y: 20, z: -48, radius: 10.0, axis: 'z' },
      ],
      targetSpawns: [
        { x: -24, y: 2.0, z: 42, yaw: Math.PI, patrol: false, archetype: 'tank' },
        { x: 24,  y: 2.2, z: 42, yaw: Math.PI, patrol: false, archetype: 'mech' },
        { x: -26, y: 2.0, z: 82, yaw: Math.PI * 0.5, patrol: true, archetype: 'tank' },
        { x: 26,  y: 2.4, z: 82, yaw: -Math.PI * 0.5, patrol: true, archetype: 'maglev' },
        { x: 56,  y: 1.8, z: 66, yaw: Math.PI, patrol: true, archetype: 'racer' },
        { x: -30, y: 18.0, z: 92, yaw: Math.PI, patrol: true, archetype: 'heli' },
      ],
      crates: [
        // Destructible brick tower cluster West of runway
        { x: -22, y: 1.0, z: 8,  sx: 2.0, sy: 2.0, sz: 2.0, hp: 55, color: '#d97706' },
        { x: -22, y: 3.0, z: 8,  sx: 2.0, sy: 2.0, sz: 2.0, hp: 55, color: '#b45309' },
        { x: -22, y: 5.0, z: 8,  sx: 2.0, sy: 2.0, sz: 2.0, hp: 55, color: '#f59e0b' },
        { x: -24.2, y: 1.0, z: 8, sx: 2.0, sy: 2.0, sz: 2.0, hp: 55, color: '#b45309' },
        { x: -24.2, y: 3.0, z: 8, sx: 2.0, sy: 2.0, sz: 2.0, hp: 55, color: '#d97706' },
        // Destructible brick tower cluster East of runway
        { x: 22, y: 1.0, z: 8,  sx: 2.0, sy: 2.0, sz: 2.0, hp: 55, color: '#d97706' },
        { x: 22, y: 3.0, z: 8,  sx: 2.0, sy: 2.0, sz: 2.0, hp: 55, color: '#b45309' },
        { x: 22, y: 5.0, z: 8,  sx: 2.0, sy: 2.0, sz: 2.0, hp: 55, color: '#f59e0b' },
        { x: 24.2, y: 1.0, z: 8, sx: 2.0, sy: 2.0, sz: 2.0, hp: 55, color: '#b45309' },
        { x: 24.2, y: 3.0, z: 8, sx: 2.0, sy: 2.0, sz: 2.0, hp: 55, color: '#d97706' },
        // Mid-range crate barriers
        { x: -24, y: 1.1, z: -26, sx: 2.2, sy: 2.2, sz: 2.2, hp: 65, color: '#ca8a04' },
        { x: 24,  y: 1.1, z: -26, sx: 2.2, sy: 2.2, sz: 2.2, hp: 65, color: '#ca8a04' },
        { x: -6,  y: 4.6, z: 118, sx: 2.2, sy: 2.2, sz: 2.2, hp: 70, color: '#ea580c' },
        { x: 0,   y: 4.6, z: 118, sx: 2.2, sy: 2.2, sz: 2.2, hp: 70, color: '#ea580c' },
        { x: 6,   y: 4.6, z: 118, sx: 2.2, sy: 2.2, sz: 2.2, hp: 70, color: '#ea580c' },
      ],
      checkpoints: buildLoopCheckpoints([
        { x: 0, y: 0, z: -60 }, { x: 0, y: 0, z: 50 }, { x: 56, y: 0, z: 75 },
        { x: 86, y: 0, z: 0 }, { x: 48, y: 0, z: -80 }, { x: -46, y: 0, z: -80 },
        { x: -56, y: 6.2, z: 54 }, { x: -34, y: 0, z: 96 },
      ], 16),
    },

    skyport_city: {
      id: 'skyport_city',
      name: '云港立体都市',
      desc: '双层中央高架立交桥 · 4 座可驾驶屋顶平台 · 摩天楼立体空战圈',
      halfSize: 95,
      ceilingY: 105,
      isSandboxMap: false,
      isRaceMap: false,
      theme: {
        sky: [0.42, 0.74, 0.98],
        fog: [0.74, 0.86, 0.96],
        sun: [1.05, 0.97, 0.88],
        sunDir: [0.54, 0.82, 0.34],
        ground: [0.45, 0.50, 0.56],
        fogStart: 85,
        fogEnd: 250,
      },
      spawnSandbox: { x: 0, y: 1.8, z: -72, yaw: 0 },
      spawnsBlue: [
        [-20, -72, 0], [0, -76, 0], [20, -72, 0], [-48, -68, 0.3],
      ],
      spawnsRed: [
        [20, 72, Math.PI], [0, 76, Math.PI], [-20, 72, Math.PI], [48, 68, Math.PI + 0.3],
      ],
      spawnsFFA: [
        [-68, -68], [68, 68], [-68, 68], [68, -68],
        [0, -76], [0, 76], [-76, 0], [76, 0],
      ],
      spawnsRace: [
        [-68, -22, 0], [-58, -22, 0], [-68, -31, 0], [-58, -31, 0], [-68, -40, 0], [-58, -40, 0],
      ],
      platforms: [
        // 4 Driveable Multi-Level Rooftop Platforms
        { x: -38, z: 34,  sx: 22, sz: 20, yTop: 6.5, color: '#2563eb', roof: '#dbeafe' },
        { x: 38,  z: 34,  sx: 22, sz: 20, yTop: 6.5, color: '#dc2626', roof: '#fee2e2' },
        { x: -38, z: -34, sx: 22, sz: 20, yTop: 6.5, color: '#059669', roof: '#d1fae5' },
        { x: 38,  z: -34, sx: 22, sz: 20, yTop: 6.5, color: '#d97706', roof: '#fef3c7' },
        // Elevated Skyport North/South Helipad Decks (for vertical craft & daring jumps)
        { x: -66, z: 0,   sx: 18, sz: 20, yTop: 9.0, color: '#334155', roof: '#64748b', helipad: true },
        { x: 66,  z: 0,   sx: 18, sz: 20, yTop: 9.0, color: '#334155', roof: '#64748b', helipad: true },
      ],
      bridges: [
        // Central Dual-Level Overpass Bridge (19m clear drive-through underneath!)
        { x: 0, z: 0, sx: 26, sz: 22, yBottom: 5.0, yTop: 6.5, color: '#334155', roof: '#cbd5e1', pillarColor: '#1e293b' },
        // High Skywalk Spans linking West/East Helipad decks? Keep avenues open!
      ],
      ramps: [
        // Central Skybridge South & North Ramps
        { x: 0,   z: -20, sx: 12, sz: 18, yLow: 0, yHigh: 6.5, dir: '+z', color: '#94a3b8' },
        { x: 0,   z: 20,  sx: 12, sz: 18, yLow: 0, yHigh: 6.5, dir: '-z', color: '#94a3b8' },
        // 4 Dedicated Rooftop Drive Ramps
        { x: -19, z: 34,  sx: 16, sz: 10, yLow: 0, yHigh: 6.5, dir: '-x', color: '#93c5fd' },
        { x: 38,  z: 16,  sx: 10, sz: 16, yLow: 0, yHigh: 6.5, dir: '+z', color: '#fca5a5' },
        { x: -38, z: -16, sx: 10, sz: 16, yLow: 0, yHigh: 6.5, dir: '-z', color: '#6ee7b7' },
        { x: 19,  z: -34, sx: 16, sz: 10, yLow: 0, yHigh: 6.5, dir: '+x', color: '#fcd34d' },
      ],
      towers: [
        // Skyscraper cluster — aircraft weave between & soar above!
        { x: -74, z: 46,  sx: 15, sy: 28, sz: 15, color: '#1e293b', roof: '#38bdf8', isTower: true },
        { x: 74,  z: -46, sx: 15, sy: 32, sz: 15, color: '#1e293b', roof: '#f43f5e', isTower: true },
        { x: -74, z: -46, sx: 14, sy: 22, sz: 14, color: '#334155', roof: '#38bdf8', isTower: true },
        { x: 74,  z: 46,  sx: 14, sy: 25, sz: 14, color: '#334155', roof: '#f59e0b', isTower: true },
        { x: -22, z: 74,  sx: 12, sy: 20, sz: 12, color: '#475569', roof: '#cbd5e1', isTower: true },
        { x: 22,  z: -74, sx: 12, sy: 22, sz: 12, color: '#475569', roof: '#cbd5e1', isTower: true },
        { x: 46,  z: 74,  sx: 13, sy: 18, sz: 13, color: '#334155', roof: '#38bdf8', isTower: true },
        { x: -46, z: -74, sx: 13, sy: 19, sz: 13, color: '#334155', roof: '#38bdf8', isTower: true },
      ],
      arches: [],
      boostPads: [
        // Street avenues + skybridge deck
        { x: -20, y: 0,   z: 0,   sx: 6, sz: 10, dx: 0, dy: 0, dz: 1,  power: 28 },
        { x: 20,  y: 0,   z: 0,   sx: 6, sz: 10, dx: 0, dy: 0, dz: -1, power: 28 },
        { x: 0,   y: 0,   z: -44, sx: 8, sz: 8,  dx: 0, dy: 0, dz: 1,  power: 24 },
        { x: 0,   y: 0,   z: 44,  sx: 8, sz: 8,  dx: 0, dy: 0, dz: -1, power: 24 },
      ],
      skyRings: [
        { id: 1, x: 0,   y: 22, z: 0,   radius: 9.5, axis: 'z' },
        { id: 2, x: -56, y: 28, z: 22,  radius: 9.5, axis: 'z' },
        { id: 3, x: 56,  y: 30, z: -22, radius: 9.5, axis: 'z' },
        { id: 4, x: 0,   y: 34, z: 60,  radius: 9.5, axis: 'x' },
        { id: 5, x: 0,   y: 32, z: -60, radius: 9.5, axis: 'x' },
        { id: 6, x: 42,  y: 24, z: 42,  radius: 9.5, axis: 'x' },
      ],
      targetSpawns: [
        { x: 0,   y: 8.2, z: 0,   yaw: Math.PI, patrol: false, archetype: 'tank' },
        { x: -38, y: 8.2, z: 34,  yaw: 0,       patrol: false, archetype: 'mech' },
        { x: 38,  y: 8.2, z: -34, yaw: Math.PI, patrol: false, archetype: 'tank' },
        { x: -20, y: 2.2, z: 18,  yaw: 0,       patrol: true,  archetype: 'maglev' },
        { x: 24,  y: 20,  z: 24,  yaw: Math.PI, patrol: true,  archetype: 'heli' },
      ],
      crates: [
        { x: -6,  y: 7.6, z: 0,   sx: 2.2, sy: 2.2, sz: 2.2, hp: 70, color: '#d97706' },
        { x: 6,   y: 7.6, z: 0,   sx: 2.2, sy: 2.2, sz: 2.2, hp: 70, color: '#d97706' },
        { x: -16, y: 1.1, z: -14, sx: 2.2, sy: 2.2, sz: 2.2, hp: 65, color: '#b45309' },
        { x: 16,  y: 1.1, z: 14,  sx: 2.2, sy: 2.2, sz: 2.2, hp: 65, color: '#b45309' },
        { x: -16, y: 1.1, z: 14,  sx: 2.2, sy: 2.2, sz: 2.2, hp: 65, color: '#b45309' },
        { x: 16,  y: 1.1, z: -14, sx: 2.2, sy: 2.2, sz: 2.2, hp: 65, color: '#b45309' },
        { x: -56, y: 1.1, z: 20,  sx: 2.2, sy: 2.2, sz: 2.2, hp: 65, color: '#ca8a04' },
        { x: 56,  y: 1.1, z: -20, sx: 2.2, sy: 2.2, sz: 2.2, hp: 65, color: '#ca8a04' },
        { x: -38, y: 7.6, z: 34,  sx: 2.2, sy: 2.2, sz: 2.2, hp: 70, color: '#ea580c' },
        { x: 38,  y: 7.6, z: -34, sx: 2.2, sy: 2.2, sz: 2.2, hp: 70, color: '#ea580c' },
        { x: 0,   y: 1.1, z: -56, sx: 2.2, sy: 2.2, sz: 2.2, hp: 65, color: '#b45309' },
        { x: 0,   y: 1.1, z: 56,  sx: 2.2, sy: 2.2, sz: 2.2, hp: 65, color: '#b45309' },
      ],
      checkpoints: buildLoopCheckpoints([
        { x: -62, y: 0, z: -20 }, { x: -62, y: 0, z: 48 }, { x: 0, y: 0, z: 62 },
        { x: 62, y: 0, z: 48 }, { x: 62, y: 0, z: -20 }, { x: 56, y: 0, z: -62 },
        { x: 0, y: 0, z: -58 }, { x: -56, y: 0, z: -62 },
      ], 14),
    },

    neon_circuit: {
      id: 'neon_circuit',
      name: '霓虹立体赛道',
      desc: '闭合 12 拱门高速立体赛道 · 高架桥 · 飞跃跳台 · 青色氮气加速带',
      halfSize: 125,
      ceilingY: 95,
      isSandboxMap: false,
      isRaceMap: true,
      theme: {
        sky: [0.09, 0.14, 0.30],
        fog: [0.13, 0.20, 0.38],
        sun: [0.94, 0.92, 1.06],
        sunDir: [0.42, 0.85, 0.34],
        ground: [0.14, 0.18, 0.26],
        fogStart: 110,
        fogEnd: 320,
      },
      spawnSandbox: { x: -82, y: 1.8, z: -38, yaw: 0 },
      spawnsRace: [
        [-87, -30, 0], [-77, -30, 0],
        [-87, -39, 0], [-77, -39, 0],
        [-87, -48, 0], [-77, -50, 0],
      ],
      spawnsBlue: [
        [-86, -36, 0], [-78, -36, 0], [-86, -48, 0], [-78, -48, 0],
      ],
      spawnsRed: [
        [80, 36, Math.PI], [88, 36, Math.PI], [80, 48, Math.PI], [88, 48, Math.PI],
      ],
      spawnsFFA: [
        [-82, -24], [-82, 38], [24, 90], [84, 38],
        [84, -48], [4, -66], [-32, 0], [32, 0],
      ],
      platforms: [
        // Central stadium infield elevated cyber-plaza (scenic & playable for DM/Team!)
        { x: 0, z: 12, sx: 26, sz: 26, yTop: 4.5, color: '#1e1b4b', roof: '#312e81', helipad: true },
      ],
      bridges: [
        // North Track Elevated Neon Overpass (seamless join at x = +6 and x = +42!)
        { x: 24, z: 90, sx: 36, sz: 24, yBottom: 3.3, yTop: 4.5, color: '#1e293b', roof: '#0f172a', pillarColor: '#0ea5e9', neonEdge: '#38bdf8' },
      ],
      ramps: [
        // North Overpass West Climb Ramp: x in [-14, +6], y: 0 -> 4.5
        { x: -4, z: 90, sx: 20, sz: 24, yLow: 0, yHigh: 4.5, dir: '+x', color: '#334155' },
        // North Overpass East Descent Ramp: x in [+42, +62], y: 4.5 -> 0
        { x: 52, z: 90, sx: 20, sz: 24, yLow: 0, yHigh: 4.5, dir: '-x', color: '#334155' },
        // East Straight Stunt Jump Ramp (heading -Z: z from +31 -> +17 rises 0 -> 2.7m)
        { x: 84, z: 24, sx: 20, sz: 14, yLow: 0, yHigh: 2.7, dir: '-z', color: '#0ea5e9' },
        // Infield Plaza access ramps
        { x: 0, z: -8, sx: 10, sz: 14, yLow: 0, yHigh: 4.5, dir: '+z', color: '#4f46e5' },
        { x: 0, z: 32, sx: 10, sz: 14, yLow: 0, yHigh: 4.5, dir: '-z', color: '#4f46e5' },
      ],
      towers: [
        // Infield glowing cyber pylons & perimeter stadium floodlights (well clear of track!)
        { x: -34, z: 42,  sx: 10, sy: 24, sz: 10, color: '#1e1b4b', roof: '#38bdf8', isTower: true },
        { x: 34,  z: 42,  sx: 10, sy: 26, sz: 10, color: '#1e1b4b', roof: '#e879f9', isTower: true },
        { x: -38, z: -26, sx: 10, sy: 20, sz: 10, color: '#1e293b', roof: '#38bdf8', isTower: true },
        { x: 38,  z: -24, sx: 10, sy: 22, sz: 10, color: '#1e293b', roof: '#f43f5e', isTower: true },
        { x: -112, z: 0,   sx: 10, sy: 28, sz: 16, color: '#0f172a', roof: '#38bdf8', isTower: true },
        { x: 112,  z: 0,   sx: 10, sy: 28, sz: 16, color: '#0f172a', roof: '#e879f9', isTower: true },
        { x: 0,    z: 115, sx: 16, sy: 22, sz: 8,  color: '#0f172a', roof: '#facc15', isTower: true },
        { x: 0,    z: -114, sx: 16, sy: 22, sz: 8, color: '#0f172a', roof: '#38bdf8', isTower: true },
      ],
      arches: [],
      boostPads: [
        // 5 Cyan Nitro Boost Pads along racing straights
        { x: -82, y: 0,   z: 6,   sx: 10, sz: 14, dx: 0,  dy: 0, dz: 1,  power: 34 },
        { x: -36, y: 0,   z: 90,  sx: 14, sz: 10, dx: 1,  dy: 0, dz: 0,  power: 32 },
        { x: 84,  y: 0,   z: 44,  sx: 10, sz: 14, dx: 0,  dy: 0, dz: -1, power: 36 },
        { x: 82,  y: 0,   z: -28, sx: 10, sz: 14, dx: 0,  dy: 0, dz: -1, power: 32 },
        { x: -24, y: 0,   z: -80, sx: 14, sz: 10, dx: -0.92, dy: 0, dz: -0.38, power: 32 },
      ],
      checkpoints: buildLoopCheckpoints(NEON_RAW_CHECKPOINTS, 14),
      skyRings: [
        { id: 1, x: -82, y: 20, z: 10,  radius: 10.0, axis: 'z' },
        { id: 2, x: 24,  y: 24, z: 90,  radius: 10.0, axis: 'x' },
        { id: 3, x: 84,  y: 22, z: 10,  radius: 10.0, axis: 'z' },
        { id: 4, x: 4,   y: 24, z: -66, radius: 10.0, axis: 'x' },
        { id: 5, x: 0,   y: 28, z: 12,  radius: 10.0, axis: 'z' },
      ],
      targetSpawns: [
        { x: 0,   y: 6.2, z: 12,  yaw: 0, patrol: false, archetype: 'tank' },
        { x: -42, y: 2.0, z: 12,  yaw: 0, patrol: true,  archetype: 'racer' },
        { x: 42,  y: 2.2, z: 12,  yaw: Math.PI, patrol: true, archetype: 'maglev' },
        { x: 0,   y: 18,  z: 48,  yaw: Math.PI, patrol: true, archetype: 'heli' },
      ],
      crates: [
        // Placed in infield plaza / side zones, never obstructing track lanes!
        { x: -16, y: 1.1, z: 12, sx: 2.2, sy: 2.2, sz: 2.2, hp: 65, color: '#06b6d4' },
        { x: 16,  y: 1.1, z: 12, sx: 2.2, sy: 2.2, sz: 2.2, hp: 65, color: '#06b6d4' },
        { x: -18, y: 1.1, z: -26, sx: 2.2, sy: 2.2, sz: 2.2, hp: 65, color: '#a855f7' },
        { x: 18,  y: 1.1, z: -26, sx: 2.2, sy: 2.2, sz: 2.2, hp: 65, color: '#a855f7' },
        { x: 0,   y: 5.6, z: 12, sx: 2.2, sy: 2.2, sz: 2.2, hp: 70, color: '#f59e0b' },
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
      // '-x'
      const len = Math.hypot(r.sx, rise) || 1;
      snx = rise / len; sny = r.sx / len; snz = 0;
      p0x = maxX; p0y = yLow; p0z = r.z;
    }
    const slopeD = snx * p0x + sny * p0y + snz * p0z;

    // 6 half-space planes (outward normals): dot(n, P) <= d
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

  // Exact ray vs AABB slab intersection (supports origin just inside surface too)
  function raycastBoxPrim(ox, oy, oz, dx, dy, dz, minX, minY, minZ, maxX, maxY, maxZ, maxDist) {
    let tmin = 0;
    let tmax = maxDist;
    let nx = 0, ny = 0, nz = 0;
    let entered = false;

    // X slab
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

    // Y slab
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

    // Z slab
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
      // Origin is inside the AABB: return t=0 with shallowest outward face normal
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

  // Exact Cyrus-Beck ray vs convex ramp prism intersection
  function raycastRampPrim(ox, oy, oz, dx, dy, dz, rp, maxDist) {
    // Fast AABB reject first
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
      // Origin is inside the ramp prism: pick shallowest outward plane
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

  // Sphere vs AABB penetration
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

    // Center inside box: push out along shallowest face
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

  // Exact Sphere vs Ramp Prism penetration
  function sphereRampPenetration(px, py, pz, radius, rp) {
    if (
      px + radius <= rp.minX || px - radius >= rp.maxX ||
      pz + radius <= rp.minZ || pz - radius >= rp.maxZ ||
      py + radius <= rp.yBase || py - radius >= rp.yHigh
    ) {
      return null;
    }

    // Signed distance to the sloped plane
    const sdSlope = rp.snx * px + rp.sny * py + rp.snz * pz - rp.slopeD;
    if (sdSlope >= radius) return null;

    // Check if center is strictly inside all 6 half-spaces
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

    // Candidate A: closest point on the sloped top quad
    let ax = clamp(px - sdSlope * rp.snx, rp.minX, rp.maxX);
    let az = clamp(pz - sdSlope * rp.snz, rp.minZ, rp.maxZ);
    let ay = rampHeightAt(rp, ax, az);
    const adx = px - ax, ady = py - ay, adz = pz - az;
    const aDistSq = adx * adx + ady * ady + adz * adz;

    // Candidate B: closest point on vertical/bottom shell clamped beneath slope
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
  // MESH & COLLIDER BUILDER
  // =========================================================================

  function addBridgeGeometryAndColliders(mb, boxes, br) {
    const deckH = br.yTop - br.yBottom;
    const deckCy = br.yBottom + deckH * 0.5;
    const mainRgb = hexToRgb(br.color || '#334155');
    const roofRgb = hexToRgb(br.roof || '#cbd5e1');
    const pillarRgb = hexToRgb(br.pillarColor || '#1e293b');

    // Deck box collider (floating slab — drivable on top AND underneath!)
    boxes.push(makeBoxPrimitive(
      br.x - br.sx * 0.5, br.yBottom, br.z - br.sz * 0.5,
      br.x + br.sx * 0.5, br.yTop, br.z + br.sz * 0.5,
      'platform'
    ));

    if (mb) {
      mb.box(br.x, deckCy, br.z, br.sx, deckH, br.sz, mainRgb, 0, [Math.max(1, br.sx * 0.15), Math.max(1, br.sz * 0.15)]);
      // Smooth top deck trim
      mb.quad(
        [br.x - br.sx * 0.5, br.yTop + 0.02, br.z - br.sz * 0.5],
        [br.x - br.sx * 0.5, br.yTop + 0.02, br.z + br.sz * 0.5],
        [br.x + br.sx * 0.5, br.yTop + 0.02, br.z + br.sz * 0.5],
        [br.x + br.sx * 0.5, br.yTop + 0.02, br.z - br.sz * 0.5],
        [0, 1, 0], roofRgb, [br.sx * 0.12, br.sz * 0.12], 0
      );
      if (br.neonEdge) {
        const neonRgb = hexToRgb(br.neonEdge);
        mb.box(br.x, br.yTop + 0.25, br.z - br.sz * 0.5 + 0.35, br.sx, 0.45, 0.55, neonRgb, 0.85);
        mb.box(br.x, br.yTop + 0.25, br.z + br.sz * 0.5 - 0.35, br.sx, 0.45, 0.55, neonRgb, 0.85);
      }
    }

    // 4 Corner support pillars (leaving wide clear drive-through underneath!)
    const pw = 2.4;
    const ox = br.sx * 0.5 - pw * 0.5 - 0.3;
    const oz = br.sz * 0.5 - pw * 0.5 - 0.3;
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
        mb.box(px, br.yBottom * 0.5, pz, pw, br.yBottom, pw, pillarRgb, 0);
      }
    }
  }

  function addHelipadDecal(mb, cx, yTop, cz, size) {
    if (!mb) return;
    const y = yTop + 0.04;
    const cyan = [0.22, 0.85, 0.98];
    const r = size * 0.34;
    // Outer square frame markers
    mb.box(cx, y + 0.03, cz - r, r * 2, 0.06, 0.45, cyan, 0.75);
    mb.box(cx, y + 0.03, cz + r, r * 2, 0.06, 0.45, cyan, 0.75);
    mb.box(cx - r, y + 0.03, cz, 0.45, 0.06, r * 2, cyan, 0.75);
    mb.box(cx + r, y + 0.03, cz, 0.45, 0.06, r * 2, cyan, 0.75);
    // "H" center bars
    const hW = r * 0.45;
    mb.box(cx - hW, y + 0.04, cz, 0.55, 0.06, r * 1.1, [0.98, 0.82, 0.2], 0.8);
    mb.box(cx + hW, y + 0.04, cz, 0.55, 0.06, r * 1.1, [0.98, 0.82, 0.2], 0.8);
    mb.box(cx, y + 0.04, cz, hW * 2, 0.06, 0.55, [0.98, 0.82, 0.2], 0.8);
  }

  function addRunwayVisuals(mb, rw) {
    if (!mb || !rw) return;
    const len = rw.zEnd - rw.zStart;
    const cz = (rw.zStart + rw.zEnd) * 0.5;
    const w = rw.width;
    const asphalt = [0.24, 0.27, 0.32];
    const edgeLine = [0.92, 0.95, 0.98];
    const dashLine = [0.98, 0.85, 0.28];
    const lightCyan = [0.22, 0.88, 1.0];
    const lightAmber = [1.0, 0.65, 0.16];

    // Flush tarmac quad at y=0.025 (zero step collision!)
    mb.quad(
      [rw.x - w * 0.5, 0.025, rw.zStart],
      [rw.x - w * 0.5, 0.025, rw.zEnd],
      [rw.x + w * 0.5, 0.025, rw.zEnd],
      [rw.x + w * 0.5, 0.025, rw.zStart],
      [0, 1, 0], asphalt, [4, 24], 0
    );

    // Side threshold lines
    const ex = w * 0.5 - 0.8;
    mb.quad(
      [rw.x - ex - 0.25, 0.04, rw.zStart + 2],
      [rw.x - ex - 0.25, 0.04, rw.zEnd - 2],
      [rw.x - ex + 0.25, 0.04, rw.zEnd - 2],
      [rw.x - ex + 0.25, 0.04, rw.zStart + 2],
      [0, 1, 0], edgeLine, [1, 1], 0.25
    );
    mb.quad(
      [rw.x + ex - 0.25, 0.04, rw.zStart + 2],
      [rw.x + ex - 0.25, 0.04, rw.zEnd - 2],
      [rw.x + ex + 0.25, 0.04, rw.zEnd - 2],
      [rw.x + ex + 0.25, 0.04, rw.zStart + 2],
      [0, 1, 0], edgeLine, [1, 1], 0.25
    );

    // Threshold piano keys (south start)
    for (let k = -3; k <= 3; k++) {
      if (k === 0) continue;
      const kx = rw.x + k * 2.4;
      mb.quad(
        [kx - 0.6, 0.045, rw.zStart + 3],
        [kx - 0.6, 0.045, rw.zStart + 11],
        [kx + 0.6, 0.045, rw.zStart + 11],
        [kx + 0.6, 0.045, rw.zStart + 3],
        [0, 1, 0], edgeLine, [1, 1], 0.3
      );
    }

    // Center dashed takeoff guidelines + glowing runway edge lamps
    for (let z = rw.zStart + 16; z < rw.zEnd - 6; z += 14) {
      mb.quad(
        [rw.x - 0.32, 0.045, z],
        [rw.x - 0.32, 0.045, z + 7.5],
        [rw.x + 0.32, 0.045, z + 7.5],
        [rw.x + 0.32, 0.045, z],
        [0, 1, 0], dashLine, [1, 1], 0.45
      );
      const lampColor = z > rw.zEnd - 40 ? lightAmber : lightCyan;
      mb.box(rw.x - w * 0.5 - 0.7, 0.28, z + 3, 0.55, 0.55, 0.55, lampColor, 0.92);
      mb.box(rw.x + w * 0.5 + 0.7, 0.28, z + 3, 0.55, 0.55, 0.55, lampColor, 0.92);
    }
    void len;
    void cz;
  }

  function addRaceTrackVisuals(mb, checkpoints) {
    if (!mb || !checkpoints || checkpoints.length < 3) return;
    const roadRgb = [0.16, 0.19, 0.26];
    const curbCyan = [0.12, 0.88, 0.98];
    const curbMag = [0.94, 0.26, 0.78];
    const goldRgb = [1.0, 0.82, 0.22];
    const trackHalfW = 11.5;

    const n = checkpoints.length;
    for (let i = 0; i < n; i++) {
      const a = checkpoints[i];
      const b = checkpoints[(i + 1) % n];

      // Skip painting flat road strip directly over the elevated bridge span
      const overBridge = (a.y > 0.5 || b.y > 0.5);
      if (!overBridge) {
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const len = Math.hypot(dx, dz) || 1;
        // Left normal in XZ (remember +Z forward, +X left => left of (dx, dz) is (dz, -dx))
        const lx = (dz / len) * trackHalfW;
        const lz = (-dx / len) * trackHalfW;

        const y = 0.03;
        mb.quad(
          [a.x - lx, y, a.z - lz],
          [b.x - lx, y, b.z - lz],
          [b.x + lx, y, b.z + lz],
          [a.x + lx, y, a.z + lz],
          [0, 1, 0], roadRgb, [2, Math.max(2, len * 0.15)], 0
        );

        // Glowing neon lane side strips
        const sx = (dz / len) * (trackHalfW - 0.5);
        const sz = (-dx / len) * (trackHalfW - 0.5);
        const swx = (dz / len) * 0.55;
        const swz = (-dx / len) * 0.55;
        const cLeft = (i % 2 === 0) ? curbCyan : curbMag;
        const cRight = (i % 2 === 0) ? curbMag : curbCyan;

        mb.quad(
          [a.x + sx - swx, y + 0.02, a.z + sz - swz],
          [b.x + sx - swx, y + 0.02, b.z + sz - swz],
          [b.x + sx + swx, y + 0.02, b.z + sz + swz],
          [a.x + sx + swx, y + 0.02, a.z + sz + swz],
          [0, 1, 0], cLeft, [1, 1], 0.85
        );
        mb.quad(
          [a.x - sx - swx, y + 0.02, a.z - sz - swz],
          [b.x - sx - swx, y + 0.02, b.z - sz - swz],
          [b.x - sx + swx, y + 0.02, b.z - sz + swz],
          [a.x - sx + swx, y + 0.02, a.z - sz + swz],
          [0, 1, 0], cRight, [1, 1], 0.85
        );
      }

      // Checkpoint Gate Arch (pillars placed 13.8m outside centerline so cars never clip!)
      const cp = a;
      const cosY = Math.cos(cp.yaw);
      const sinY = Math.sin(cp.yaw);
      const gateHalf = 13.8;
      // Left vector for yaw is (cosY, 0, -sinY)
      const lx = cosY * gateHalf;
      const lz = -sinY * gateHalf;
      const baseY = cp.y || 0;
      const archH = 9.5;
      const isStart = (i === 0);
      const gateColor = isStart ? goldRgb : ((i % 2 === 0) ? curbCyan : curbMag);
      const pillarColor = [0.15, 0.18, 0.25];

      // Left & Right decorative gate pylons
      mb.box(cp.x + lx, baseY + archH * 0.5, cp.z + lz, 1.4, archH, 1.4, pillarColor, 0);
      mb.box(cp.x - lx, baseY + archH * 0.5, cp.z - lz, 1.4, archH, 1.4, pillarColor, 0);
      mb.box(cp.x + lx, baseY + archH * 0.5, cp.z + lz, 1.65, 1.2, 1.65, gateColor, 0.9);
      mb.box(cp.x - lx, baseY + archH * 0.5, cp.z - lz, 1.65, 1.2, 1.65, gateColor, 0.9);

      // Overhead glowing arch crossbar (oriented along gate span via quad beam)
      const beamTop = baseY + archH + 0.9;
      const beamBot = baseY + archH - 0.3;
      const fwdX = sinY * 0.7;
      const fwdZ = cosY * 0.7;
      const p1 = [cp.x - lx - fwdX, beamBot, cp.z - lz - fwdZ];
      const p2 = [cp.x + lx - fwdX, beamBot, cp.z + lz - fwdZ];
      const p3 = [cp.x + lx - fwdX, beamTop, cp.z + lz - fwdZ];
      const p4 = [cp.x - lx - fwdX, beamTop, cp.z - lz - fwdZ];
      mb.quad(p1, p2, p3, p4, [-sinY, 0, -cosY], gateColor, [4, 1], 0.92);

      const q1 = [cp.x + lx + fwdX, beamBot, cp.z + lz + fwdZ];
      const q2 = [cp.x - lx + fwdX, beamBot, cp.z - lz + fwdZ];
      const q3 = [cp.x - lx + fwdX, beamTop, cp.z - lz + fwdZ];
      const q4 = [cp.x + lx + fwdX, beamTop, cp.z + lz + fwdZ];
      mb.quad(q1, q2, q3, q4, [sinY, 0, cosY], gateColor, [4, 1], 0.92);
      // Top & bottom cap of crossbar
      mb.quad(p4, p3, q1, q2, [0, 1, 0], gateColor, [4, 1], 0.75);
      mb.quad(q2, q1, p2, p1, [0, -1, 0], gateColor, [4, 1], 0.75);

      // Start/Finish checkered line on CP 0
      if (isStart) {
        for (let c = -5; c <= 5; c++) {
          const sx = cp.x + cosY * (c * 2.0);
          const sz = cp.z - sinY * (c * 2.0);
          const col = (c % 2 === 0) ? [0.96, 0.97, 0.99] : [0.08, 0.10, 0.14];
          mb.box(sx, baseY + 0.05, sz, 1.9, 0.05, 2.2, col, c % 2 === 0 ? 0.35 : 0);
        }
      }
    }
  }

  function buildMapInstance(renderer, mapId) {
    const def = MAP_DEFS[mapId] || MAP_DEFS.proving_ground;
    const halfSize = def.halfSize;
    const ceilingY = def.ceilingY || 105;

    const boxes = [];
    const rampPrims = [];

    const hasGl = !!(renderer && renderer.gl && global.BC_RENDERER && global.BC_RENDERER.MeshBuilder);
    const mb = hasGl ? new global.BC_RENDERER.MeshBuilder() : null;

    // 1. Ground plane visual mesh + tactical grid lines
    if (mb) {
      const gRgb = def.theme.ground;
      const gDark = shadeRgb(gRgb, 0.88);
      const tile = 20;
      const steps = Math.ceil((halfSize * 2) / tile);
      const start = -halfSize;
      for (let ix = 0; ix < steps; ix++) {
        for (let iz = 0; iz < steps; iz++) {
          const x0 = start + ix * tile;
          const z0 = start + iz * tile;
          const x1 = Math.min(halfSize, x0 + tile);
          const z1 = Math.min(halfSize, z0 + tile);
          const col = ((ix + iz) & 1) === 0 ? gRgb : gDark;
          mb.quad(
            [x0, 0, z0], [x0, 0, z1], [x1, 0, z1], [x1, 0, z0],
            [0, 1, 0], col, [2, 2], 0
          );
        }
      }

      // Arena perimeter walls (low sleek retaining walls + glowing neon top strips)
      const wallH = def.isRaceMap ? 4.5 : 5.5;
      const wallT = 2.4;
      const wallRgb = def.isRaceMap ? [0.12, 0.16, 0.25] : [0.34, 0.39, 0.46];
      const trimRgb = def.isRaceMap ? [0.12, 0.88, 0.98] : [0.96, 0.64, 0.18];
      const span = halfSize * 2 + wallT * 2;
      mb.box(0, wallH * 0.5, -halfSize - wallT * 0.5, span, wallH, wallT, wallRgb, 0, [24, 1]);
      mb.box(0, wallH * 0.5, halfSize + wallT * 0.5, span, wallH, wallT, wallRgb, 0, [24, 1]);
      mb.box(-halfSize - wallT * 0.5, wallH * 0.5, 0, wallT, wallH, span, wallRgb, 0, [1, 24]);
      mb.box(halfSize + wallT * 0.5, wallH * 0.5, 0, wallT, wallH, span, wallRgb, 0, [1, 24]);

      // Glowing perimeter beacon strip
      mb.box(0, wallH + 0.25, -halfSize - 0.5, span, 0.45, 0.5, trimRgb, 0.85);
      mb.box(0, wallH + 0.25, halfSize + 0.5, span, 0.45, 0.5, trimRgb, 0.85);
      mb.box(-halfSize - 0.5, wallH + 0.25, 0, 0.5, 0.45, span, trimRgb, 0.85);
      mb.box(halfSize + 0.5, wallH + 0.25, 0, 0.5, 0.45, span, trimRgb, 0.85);
    }

    // 2. Runway markings (Proving Ground)
    if (def.runway) {
      addRunwayVisuals(mb, def.runway);
    }

    // 3. Solid Elevated Platforms (rooftops, helipads, jump landing plateaus)
    const platforms = def.platforms || [];
    for (let i = 0; i < platforms.length; i++) {
      const p = platforms[i];
      boxes.push(makeBoxPrimitive(
        p.x - p.sx * 0.5, 0, p.z - p.sz * 0.5,
        p.x + p.sx * 0.5, p.yTop, p.z + p.sz * 0.5,
        'platform'
      ));
      if (mb) {
        const bodyRgb = hexToRgb(p.color || '#475569');
        const roofRgb = hexToRgb(p.roof || '#cbd5e1');
        mb.box(p.x, p.yTop * 0.5, p.z, p.sx, p.yTop, p.sz, bodyRgb, 0, [Math.max(1, p.sx * 0.18), Math.max(1, p.yTop * 0.25)]);
        mb.quad(
          [p.x - p.sx * 0.5, p.yTop + 0.02, p.z - p.sz * 0.5],
          [p.x - p.sx * 0.5, p.yTop + 0.02, p.z + p.sz * 0.5],
          [p.x + p.sx * 0.5, p.yTop + 0.02, p.z + p.sz * 0.5],
          [p.x + p.sx * 0.5, p.yTop + 0.02, p.z - p.sz * 0.5],
          [0, 1, 0], roofRgb, [Math.max(1, p.sx * 0.15), Math.max(1, p.sz * 0.15)], 0
        );
        // Subtle architectural accent band
        mb.box(p.x, p.yTop - 0.35, p.z, p.sx + 0.18, 0.45, p.sz + 0.18, shadeRgb(roofRgb, 0.85), 0);
        if (p.helipad) {
          addHelipadDecal(mb, p.x, p.yTop, p.z, Math.min(p.sx, p.sz));
        }
      }
    }

    // 4. Dual-Level Floating Bridges (drivable on top AND underneath!)
    const bridges = def.bridges || [];
    for (let i = 0; i < bridges.length; i++) {
      addBridgeGeometryAndColliders(mb, boxes, bridges[i]);
    }

    // 5. Drivable Ramps, Stunt Jumps & Wave Bumps
    const ramps = def.ramps || [];
    for (let i = 0; i < ramps.length; i++) {
      const r = ramps[i];
      rampPrims.push(makeRampPrimitive(r));
      if (mb) {
        const topRgb = hexToRgb(r.color || '#94a3b8');
        const sideRgb = shadeRgb(topRgb, 0.72);
        mb.worldRamp(r.x, r.z, r.sx, r.sz, r.yLow || 0, r.yHigh, r.dir, topRgb, sideRgb);
      }
    }

    // 6. Tall Skyscrapers & Scenic Mesas
    const towers = def.towers || [];
    for (let i = 0; i < towers.length; i++) {
      const tw = towers[i];
      boxes.push(makeBoxPrimitive(
        tw.x - tw.sx * 0.5, 0, tw.z - tw.sz * 0.5,
        tw.x + tw.sx * 0.5, tw.sy, tw.z + tw.sz * 0.5,
        'platform'
      ));
      if (mb) {
        const col = hexToRgb(tw.color || '#334155');
        const roofCol = hexToRgb(tw.roof || '#64748b');
        mb.box(tw.x, tw.sy * 0.5, tw.z, tw.sx, tw.sy, tw.sz, col, 0, [Math.max(1, tw.sx * 0.2), Math.max(1, tw.sy * 0.2)]);
        // Roof cap & glowing neon window bands for urban/cyber towers
        mb.box(tw.x, tw.sy + 0.2, tw.z, tw.sx - 0.6, 0.4, tw.sz - 0.6, roofCol, tw.isTower ? 0.45 : 0);
        if (tw.isTower) {
          const winCol = roofCol;
          for (let wy = 4; wy < tw.sy - 2; wy += 4.5) {
            mb.box(tw.x, wy, tw.z, tw.sx + 0.14, 0.7, tw.sz + 0.14, winCol, 0.75);
          }
          // Roof aviation warning beacon
          mb.box(tw.x, tw.sy + 1.2, tw.z, 0.9, 1.6, 0.9, [0.98, 0.24, 0.24], 0.95);
        }
      }
    }

    // 7. Overhead Radar Arches (e.g. Proving Ground Runway Speed Gate)
    const arches = def.arches || [];
    for (let i = 0; i < arches.length; i++) {
      const a = arches[i];
      const halfSpan = a.spanX * 0.5;
      const t = a.thickness || 2.0;
      const topH = a.clearY + t;
      // Left & right pillars
      boxes.push(makeBoxPrimitive(a.x - halfSpan - t, 0, a.z - t * 0.5, a.x - halfSpan, topH, a.z + t * 0.5, 'wall'));
      boxes.push(makeBoxPrimitive(a.x + halfSpan, 0, a.z - t * 0.5, a.x + halfSpan + t, topH, a.z + t * 0.5, 'wall'));
      // Top crossbar
      boxes.push(makeBoxPrimitive(a.x - halfSpan - t, a.clearY, a.z - t * 0.5, a.x + halfSpan + t, topH, a.z + t * 0.5, 'platform'));
      if (mb) {
        const pCol = hexToRgb(a.pillarColor || '#1e293b');
        const cCol = hexToRgb(a.color || '#38bdf8');
        mb.box(a.x - halfSpan - t * 0.5, topH * 0.5, a.z, t, topH, t, pCol, 0);
        mb.box(a.x + halfSpan + t * 0.5, topH * 0.5, a.z, t, topH, t, pCol, 0);
        mb.box(a.x, a.clearY + t * 0.5, a.z, a.spanX + t * 2, t, t, pCol, 0);
        mb.box(a.x, a.clearY + t * 0.5, a.z, a.spanX + 0.4, 0.55, t + 0.16, cCol, 0.92);
      }
    }

    // 8. Race Track Paving & Illuminated Checkpoint Gate Arches (Neon Circuit)
    if (def.isRaceMap && def.checkpoints) {
      addRaceTrackVisuals(mb, def.checkpoints);
    }

    // 9. Boost Pads (visual glowing chevrons + runtime lookup list)
    const boostPads = (def.boostPads || []).map((bp) => {
      const len = Math.hypot(bp.dx || 0, bp.dy || 0, bp.dz || 0) || 1;
      return {
        x: bp.x,
        y: bp.y || 0,
        z: bp.z,
        sx: bp.sx || 6,
        sz: bp.sz || 10,
        dx: (bp.dx || 0) / len,
        dy: (bp.dy || 0) / len,
        dz: (bp.dz || 0) / len,
        power: bp.power || 28,
      };
    });

    if (mb) {
      const padBase = [0.06, 0.20, 0.32];
      const padGlow = [0.10, 0.92, 1.0];
      for (let i = 0; i < boostPads.length; i++) {
        const bp = boostPads[i];
        const y = bp.y + 0.05;
        mb.box(bp.x, y, bp.z, bp.sx, 0.08, bp.sz, padBase, 0.2);
        // Glowing accelerator ribs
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

    // 10. Runtime Destructible Crates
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
      color: c.color || '#d97706',
    }));

    // 11. Floating Aerial Flight Rings
    const skyRings = (def.skyRings || []).map((r, idx) => ({
      id: r.id || (idx + 1),
      x: r.x,
      y: r.y,
      z: r.z,
      radius: r.radius || 9.5,
      axis: r.axis || 'z',
      passed: false,
      cooldown: 0,
    }));

    // 12. Target Spawns & Checkpoints clones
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
      radius: cp.radius || 14,
    }));

    // 13. Atmospheric Voxel Clouds (high above arena)
    const clouds = [];
    const cloudCount = 14;
    for (let i = 0; i < cloudCount; i++) {
      const ang = (i / cloudCount) * Math.PI * 2 + 0.35;
      const dist = halfSize * (0.45 + ((i * 37) % 100) / 115);
      clouds.push({
        x: Math.cos(ang) * dist,
        y: 66 + ((i * 19) % 26),
        z: Math.sin(ang) * dist,
        sx: 16 + ((i * 13) % 18),
        sy: 3.4 + ((i * 7) % 3),
        sz: 10 + ((i * 11) % 12),
        speed: 1.4 + (i % 4) * 0.55,
      });
    }

    // Build shared unit-radius glowing torus mesh for skyRings
    let ringMesh = null;
    if (hasGl) {
      const rmb = new global.BC_RENDERER.MeshBuilder();
      rmb.torusRing(0, 0, 0, 1.0, 0.085, 24, 'z', [1.0, 1.0, 1.0], 0.92);
      ringMesh = rmb.build(renderer.gl);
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

      const limit = (maxDist !== undefined && maxDist !== null) ? maxDist : 500;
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

      // 2. Arena perimeter walls & flight ceiling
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

      // 3. Static AABBs (platforms, bridges, pillars, towers, arches)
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

      // 5. Destructible Crates (only alive crates)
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

        // 1. Ground plane y = 0
        if (py < r) {
          bestDepth = r - py;
          bnx = 0; bny = 1; bnz = 0; bType = 'ground';
        }

        // 2. Arena walls & flight ceiling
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

        // 3. Static Boxes
        for (let i = 0; i < boxes.length; i++) {
          const b = boxes[i];
          const p = sphereBoxPenetration(px, py, pz, r, b.minX, b.minY, b.minZ, b.maxX, b.maxY, b.maxZ, b.topSurfaceType);
          if (p && p.depth > bestDepth) {
            bestDepth = p.depth;
            bnx = p.nx; bny = p.ny; bnz = p.nz; bType = p.surfaceType;
          }
        }

        // 4. Static Ramps
        for (let i = 0; i < rampPrims.length; i++) {
          const p = sphereRampPenetration(px, py, pz, r, rampPrims[i]);
          if (p && p.depth > bestDepth) {
            bestDepth = p.depth;
            bnx = p.nx; bny = p.ny; bnz = p.nz; bType = p.surfaceType;
          }
        }

        // 5. Live Crates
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
        const startY = (fromY !== undefined && fromY !== null) ? fromY : 120;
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
