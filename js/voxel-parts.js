/* Blocky Cars v4.0 — 40 Textured Voxel Parts, 6-Dir Orientation & Animated Multi-Modal Vehicle Renderer */
(function (global) {
  'use strict';

  function getRendererLib() {
    return global.BC_RENDERER;
  }

  function hexToRgb(hex) {
    return getRendererLib().hexToRgb(hex);
  }

  function shadeRgb(rgb, f) {
    return getRendererLib().shadeRgb(rgb, f);
  }

  function clamp(v, min, max) {
    return v < min ? min : (v > max ? max : v);
  }

  /* Texture index constants synced with window.BC_TEXTURES.TEX */
  function getTexTable() {
    if (global.BC_TEXTURES && global.BC_TEXTURES.TEX) return global.BC_TEXTURES.TEX;
    return {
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
  }

  /* Authoritative fallback (texId, defaultColor) per DESIGN_SPEC.md §2.3 (also reads BC_DATA.getPartDef live) */
  const PART_MATERIAL_DEFAULTS = {
    // armor (6)
    wood_block:        { texId: 2,  color: '#f4e3c9' },
    carbon_frame:      { texId: 3,  color: '#cbd5e1' },
    steel_block:       { texId: 0,  color: '#e2e8f0' },
    reactive_armor:    { texId: 1,  color: '#d9e4cc' },
    bumper:            { texId: 4,  color: '#f8fafc' },
    neon_block:        { texId: 12, color: '#38bdf8' },
    // shape (5)
    slope_45:          { texId: 0,  color: '#e2e8f0' },
    slope_inner:       { texId: 0,  color: '#d8e1ec' },
    slope_outer:       { texId: 3,  color: '#dce4ef' },
    wedge_nose:        { texId: 3,  color: '#eef2f6' },
    bulletproof_glass: { texId: 5,  color: '#bae6fd' },
    // drive (7)
    offroad_wheel:     { texId: 6,  color: '#e2e8f0' },
    race_wheel:        { texId: 6,  color: '#fecaca' },
    monster_wheel:     { texId: 6,  color: '#fef08a' },
    tank_tread:        { texId: 6,  color: '#cbd5e1' },
    maglev_wheel:      { texId: 5,  color: '#bae6fd' },
    hover_pad:         { texId: 5,  color: '#a5f3fc' },
    mech_leg:          { texId: 4,  color: '#f1f5f9' },
    // aero (7)
    jet_engine:        { texId: 15, color: '#e2e8f0' },
    afterburner:       { texId: 5,  color: '#bfdbfe' },
    heli_rotor:        { texId: 15, color: '#f1f5f9' },
    tail_rotor:        { texId: 4,  color: '#f8fafc' },
    aero_wing:         { texId: 3,  color: '#f1f5f9' },
    tail_fin:          { texId: 3,  color: '#fecaca' },
    landing_gear:      { texId: 0,  color: '#e2e8f0' },
    // weapon (9)
    tank_turret:       { texId: 1,  color: '#e2e8f0' },
    twin_cannon:       { texId: 15, color: '#f1f5f9' },
    mg:                { texId: 15, color: '#e2e8f0' },
    minigun:           { texId: 15, color: '#fde68a' },
    sniper:            { texId: 5,  color: '#bae6fd' },
    rocket_pod:        { texId: 4,  color: '#fecdd3' },
    plasma:            { texId: 12, color: '#7dd3fc' },
    flamer:            { texId: 4,  color: '#fed7aa' },
    mortar:            { texId: 1,  color: '#e7e5e4' },
    // utility (6)
    core:              { texId: 4,  color: '#fde68a' },
    shield_gen:        { texId: 12, color: '#7dd3fc' },
    gyro:              { texId: 5,  color: '#ddd6fe' },
    cooler:            { texId: 5,  color: '#a5f3fc' },
    fuel_cell:         { texId: 4,  color: '#a7f3d0' },
    repair_module:     { texId: 5,  color: '#bbf7d0' },
  };

  function resolvePartMaterial(partId, block) {
    const def = (global.BC_DATA && global.BC_DATA.getPartDef) ? global.BC_DATA.getPartDef(partId) : null;
    const fb = PART_MATERIAL_DEFAULTS[partId] || { texId: 0, color: '#e2e8f0' };
    const texId = (def && def.texId !== undefined && def.texId !== null) ? def.texId : fb.texId;
    const hex = (def && def.defaultColor) || fb.color || (block && block.c) || '#e2e8f0';
    return { texId: texId, rgb: hexToRgb(hex) };
  }

  /* 6-Dir math helpers delegating to window.BC_MATH with exact fallbacks */
  function normalizeDir(blockOrDir) {
    if (global.BC_MATH && global.BC_MATH.normalizeDir) return global.BC_MATH.normalizeDir(blockOrDir);
    if (typeof blockOrDir === 'number') {
      const n = Math.floor(blockOrDir);
      return (n >= 0 && n <= 5) ? n : (((n % 4) + 4) % 4);
    }
    if (blockOrDir && typeof blockOrDir === 'object') {
      if (blockOrDir.dir !== undefined && blockOrDir.dir !== null) {
        const d = Math.floor(blockOrDir.dir);
        if (d >= 0 && d <= 5) return d;
      }
      if (blockOrDir.rot !== undefined && blockOrDir.rot !== null) {
        return (((Math.floor(blockOrDir.rot) % 4) + 4) % 4);
      }
    }
    return 0;
  }

  function dirToVecLocal(dir) {
    if (global.BC_MATH && global.BC_MATH.dirToVecLocal) return global.BC_MATH.dirToVecLocal(dir);
    const d = normalizeDir(dir);
    if (d === 1) return [1, 0, 0];
    if (d === 2) return [0, 0, -1];
    if (d === 3) return [-1, 0, 0];
    if (d === 4) return [0, 1, 0];
    if (d === 5) return [0, -1, 0];
    return [0, 0, 1];
  }

  function qMul(a, b) {
    if (global.BC_MATH && global.BC_MATH.Quat) return global.BC_MATH.Quat.mul(a, b);
    const ax = a[0], ay = a[1], az = a[2], aw = a[3];
    const bx = b[0], by = b[1], bz = b[2], bw = b[3];
    return [
      aw * bx + ax * bw + ay * bz - az * by,
      aw * by - ax * bz + ay * bw + az * bx,
      aw * bz + ax * by - ay * bx + az * bw,
      aw * bw - ax * bx - ay * by - az * bz,
    ];
  }

  function qFromAxisAngle(axis, rad) {
    if (global.BC_MATH && global.BC_MATH.Quat) return global.BC_MATH.Quat.fromAxisAngle(axis, rad);
    const h = rad * 0.5;
    const s = Math.sin(h);
    return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(h)];
  }

  function qFromEuler(yaw, pitch, roll) {
    if (global.BC_MATH && global.BC_MATH.Quat) return global.BC_MATH.Quat.fromEuler(yaw, pitch, roll);
    const qy = qFromAxisAngle([0, 1, 0], yaw || 0);
    const qx = qFromAxisAngle([1, 0, 0], pitch || 0);
    const qz = qFromAxisAngle([0, 0, 1], roll || 0);
    return qMul(qMul(qy, qx), qz);
  }

  function dirToQuatLocal(dir) {
    if (global.BC_MATH && global.BC_MATH.dirToQuatLocal) return global.BC_MATH.dirToQuatLocal(dir);
    const d = normalizeDir(dir);
    if (d === 1) return qFromAxisAngle([0, 1, 0], Math.PI * 0.5);
    if (d === 2) return qFromAxisAngle([0, 1, 0], Math.PI);
    if (d === 3) return qFromAxisAngle([0, 1, 0], -Math.PI * 0.5);
    if (d === 4) return qFromAxisAngle([1, 0, 0], -Math.PI * 0.5);
    if (d === 5) return qFromAxisAngle([1, 0, 0], Math.PI * 0.5);
    return [0, 0, 0, 1];
  }

  function qRotVec(q, v) {
    if (global.BC_MATH && global.BC_MATH.Quat) return global.BC_MATH.Quat.rotateVec3(q, v);
    const qx = q[0], qy = q[1], qz = q[2], qw = q[3];
    const vx = v[0], vy = v[1], vz = v[2];
    const tx = 2 * (qy * vz - qz * vy);
    const ty = 2 * (qz * vx - qx * vz);
    const tz = 2 * (qx * vy - qy * vx);
    return [
      vx + qw * tx + (qy * tz - qz * ty),
      vy + qw * ty + (qz * tx - qx * tz),
      vz + qw * tz + (qx * ty - qy * tx),
    ];
  }

  function mFromQuat(q) {
    if (global.BC_MATH && global.BC_MATH.Mat4) return global.BC_MATH.Mat4.fromQuat(q);
    const x = q[0], y = q[1], z = q[2], w = q[3];
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2;
    const yy = y * y2, yz = y * z2, zz = z * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;
    const m = new Float32Array(16);
    m[0] = 1 - (yy + zz); m[1] = xy + wz;       m[2] = xz - wy;
    m[4] = xy - wz;       m[5] = 1 - (xx + zz); m[6] = yz + wx;
    m[8] = xz + wy;       m[9] = yz - wx;       m[10] = 1 - (xx + yy);
    m[15] = 1;
    return m;
  }

  function mFromQuatTrans(q, pos, sx, sy, sz) {
    if (global.BC_MATH && global.BC_MATH.Mat4) {
      return global.BC_MATH.Mat4.fromQuatTranslation(q, pos, sx === undefined ? 1 : sx, sy === undefined ? 1 : sy, sz === undefined ? 1 : sz);
    }
    const m = mFromQuat(q);
    const rx = sx === undefined ? 1 : sx;
    const ry = sy === undefined ? 1 : sy;
    const rz = sz === undefined ? 1 : sz;
    m[0] *= rx; m[1] *= rx; m[2] *= rx;
    m[4] *= ry; m[5] *= ry; m[6] *= ry;
    m[8] *= rz; m[9] *= rz; m[10] *= rz;
    m[12] = pos[0]; m[13] = pos[1]; m[14] = pos[2];
    return m;
  }

  /* Curated accent & emissive colors (textured surfaces use higher brightness to avoid multiplying dark!) */
  const COL = {
    pure:       [1.00, 1.00, 1.00],
    brightTint: [0.94, 0.96, 0.98],
    metalTint:  [0.86, 0.90, 0.95],
    tireTint:   [0.82, 0.85, 0.89],
    iron:       [0.14, 0.18, 0.25],
    darkSteel:  [0.24, 0.30, 0.38],
    steel:      [0.42, 0.49, 0.58],
    lightSteel: [0.70, 0.76, 0.84],
    silver:     [0.86, 0.90, 0.95],
    carbon:     [0.16, 0.19, 0.24],
    rubberDark: [0.10, 0.12, 0.15],
    gold:       [0.96, 0.76, 0.18],
    amber:      [0.99, 0.85, 0.24],
    orange:     [0.98, 0.50, 0.14],
    red:        [0.96, 0.26, 0.30],
    cyan:       [0.16, 0.88, 0.99],
    iceBlue:    [0.64, 0.92, 1.00],
    electric:   [0.28, 0.65, 1.00],
    plasma:     [0.46, 0.90, 1.00],
    violet:     [0.66, 0.40, 0.99],
    green:      [0.20, 0.90, 0.48],
    emerald:    [0.14, 0.80, 0.44],
    white:      [0.98, 0.99, 1.00],
    skin:       [0.96, 0.77, 0.61],
    visor:      [0.14, 0.84, 0.98],
    glassBlue:  [0.58, 0.86, 0.99],
  };

  /* Canonical local cursor: emits textured/untextured primitives in canonical +Z forward space */
  function makeCanonicalCursor(mb, flip) {
    const fl = Boolean(flip);
    const fy = fl ? -1 : 1;

    return {
      tex: function (texId) {
        mb.setTex(texId);
        return this;
      },
      box: function (lx, ly, lz, sx, sy, sz, rgb, emit, uv) {
        mb.box(lx, ly * fy, lz, sx, sy, sz, rgb, emit || 0, uv);
      },
      cyl: function (lx, ly, lz, radius, length, segs, axis, rgb, emit) {
        mb.cylinder(lx, ly * fy, lz, radius, length, segs || 10, axis || 'y', rgb, emit || 0);
      },
      torus: function (lx, ly, lz, radius, tubeR, segs, axis, rgb, emit) {
        mb.torusRing(lx, ly * fy, lz, radius, tubeR, segs || 16, axis || 'y', rgb, emit === undefined ? 0.85 : emit);
      },
      slope: function (lx, ly, lz, sx, sy, sz, rgb, subRot, subFlip, emit) {
        mb.slope(lx, ly * fy, lz, sx, sy, sz, rgb, subRot || 0, fl !== Boolean(subFlip), emit || 0);
      },
      slopeInner: function (lx, ly, lz, sx, sy, sz, rgb, subRot, subFlip) {
        mb.slopeInner(lx, ly * fy, lz, sx, sy, sz, rgb, subRot || 0, fl !== Boolean(subFlip));
      },
      slopeOuter: function (lx, ly, lz, sx, sy, sz, rgb, subRot, subFlip) {
        mb.slopeOuter(lx, ly * fy, lz, sx, sy, sz, rgb, subRot || 0, fl !== Boolean(subFlip));
      },
      wedgeNose: function (lx, ly, lz, sx, sy, sz, rgb, subRot, subFlip) {
        mb.wedgeNose(lx, ly * fy, lz, sx, sy, sz, rgb, subRot || 0, fl !== Boolean(subFlip));
      },
    };
  }

  /* =========================================================================
   *  STATIC PART GEOMETRY BUILDERS (Armor, Shape, Aero Fixed, Utility Fixed)
   *  Built in canonical +Z space while mb.setLocalTransform(x, y, z, qDir) is active!
   * ========================================================================= */

  function buildStaticPartCanonical(mb, glassMb, partId, flip, rgb, partTexId) {
    const T = getTexTable();
    const c = makeCanonicalCursor(mb, flip);
    const gc = glassMb ? makeCanonicalCursor(glassMb, flip) : null;
    const dark = shadeRgb(rgb, 0.78);
    const hi = shadeRgb(rgb, 1.08);
    const prevTex = mb.currentTexId;
    const prevGlassTex = glassMb ? glassMb.currentTexId : -1;

    let handled = true;

    switch (partId) {
      /* ---------------- 1. ARMOR (6 parts) ---------------- */
      case 'wood_block':
        c.tex(T.WOOD);
        c.box(0, 0, 0, 0.98, 0.98, 0.98, rgb);
        // Reinforced timber trim & corner iron brackets
        c.tex(T.STEEL);
        [[-0.43, -0.43], [0.43, -0.43], [-0.43, 0.43], [0.43, 0.43]].forEach(function (p) {
          c.box(p[0], 0.44, p[1], 0.14, 0.12, 0.14, COL.metalTint);
          c.box(p[0], -0.44, p[1], 0.14, 0.12, 0.14, COL.metalTint);
        });
        break;

      case 'carbon_frame':
        c.tex(T.CARBON);
        c.box(0, 0, 0, 0.80, 0.80, 0.80, rgb);
        c.box(0, 0, 0, 0.88, 0.24, 0.88, hi);
        c.box(0, 0, 0, 0.24, 0.88, 0.88, hi);
        c.box(0, 0, 0, 0.88, 0.88, 0.24, hi);
        // 12 outer structural carbon rails
        [[-0.43, -0.43], [0.43, -0.43], [-0.43, 0.43], [0.43, 0.43]].forEach(function (p) {
          c.box(p[0], 0, p[1], 0.14, 0.98, 0.14, COL.brightTint);
          c.box(0, p[0], p[1], 0.98, 0.14, 0.14, COL.brightTint);
          c.box(p[0], p[1], 0, 0.14, 0.14, 0.98, COL.brightTint);
        });
        // Brushed titanium corner connectors
        c.tex(T.STEEL);
        [[-0.44, 0.44], [0.44, 0.44], [-0.44, -0.44], [0.44, -0.44]].forEach(function (p) {
          c.box(p[0], 0.44, p[1], 0.16, 0.16, 0.16, COL.pure);
          c.box(p[0], -0.44, p[1], 0.16, 0.16, 0.16, COL.pure);
        });
        break;

      case 'steel_block':
        c.tex(T.STEEL);
        c.box(0, 0, 0, 0.98, 0.98, 0.98, rgb);
        c.box(0, 0.46, 0, 0.78, 0.08, 0.78, hi);
        c.box(0, 0, 0.46, 0.76, 0.76, 0.08, dark);
        c.box(0, 0, -0.46, 0.76, 0.76, 0.08, dark);
        c.box(0.46, 0, 0, 0.08, 0.76, 0.76, dark);
        c.box(-0.46, 0, 0, 0.08, 0.76, 0.76, dark);
        c.tex(T.NONE);
        [[-0.32, -0.32], [0.32, -0.32], [-0.32, 0.32], [0.32, 0.32]].forEach(function (p) {
          c.box(p[0], 0.50, p[1], 0.09, 0.04, 0.09, COL.silver);
        });
        break;

      case 'reactive_armor':
        // Heavy tactical camo core + bolted ERA layered reactive tiles + gold locking bolts
        c.tex(T.HEAVY_CAMO);
        c.box(0, 0, 0, 0.94, 0.94, 0.94, COL.pure);
        c.box(0, 0.18, 0.49, 0.86, 0.36, 0.10, rgb);
        c.box(0, -0.22, 0.49, 0.86, 0.34, 0.10, dark);
        c.box(0, 0.18, -0.49, 0.86, 0.36, 0.10, rgb);
        c.box(0, -0.22, -0.49, 0.86, 0.34, 0.10, dark);
        c.box(0.49, 0.18, 0, 0.10, 0.36, 0.86, rgb);
        c.box(0.49, -0.22, 0, 0.10, 0.34, 0.86, dark);
        c.box(-0.49, 0.18, 0, 0.10, 0.36, 0.86, rgb);
        c.box(-0.49, -0.22, 0, 0.10, 0.34, 0.86, dark);
        c.box(0, 0.48, 0, 0.82, 0.10, 0.82, COL.pure);
        c.tex(T.GUNMETAL);
        c.box(0, 0, 0, 1.02, 0.09, 1.02, COL.metalTint);
        c.tex(T.NONE);
        [[-0.30, -0.30], [0.30, -0.30], [-0.30, 0.30], [0.30, 0.30]].forEach(function (p) {
          c.box(p[0], 0.53, p[1], 0.12, 0.05, 0.12, COL.gold);
        });
        break;

      case 'bumper':
        // Industrial steel rear chassis + bold full-color HAZARD stripe front ramming bullbar + LED lights
        c.tex(T.GUNMETAL);
        c.box(0, 0, -0.16, 0.96, 0.82, 0.64, COL.brightTint);
        c.tex(T.STEEL);
        c.box(0, -0.02, 0.22, 1.02, 0.68, 0.42, COL.brightTint);
        c.tex(T.HAZARD);
        c.box(0, -0.06, 0.48, 1.06, 0.44, 0.22, COL.pure, 0.08);
        c.tex(T.STEEL);
        c.box(-0.32, 0.26, 0.42, 0.14, 0.30, 0.24, COL.pure);
        c.box(0.32,  0.26, 0.42, 0.14, 0.30, 0.24, COL.pure);
        c.slope(0, -0.34, 0.34, 0.94, 0.24, 0.38, COL.metalTint, 0, true);
        c.tex(T.NONE);
        c.box(-0.38, 0.24, 0.53, 0.14, 0.12, 0.06, COL.iceBlue, 0.88);
        c.box(0.38,  0.24, 0.53, 0.14, 0.12, 0.06, COL.iceBlue, 0.88);
        break;

      case 'neon_block':
        // Glowing cyber NEON_GRID core framed by sleek carbon corner rails
        c.tex(T.NEON_GRID);
        c.box(0, 0, 0, 0.88, 0.88, 0.88, COL.pure, 0.94);
        c.tex(T.NONE);
        c.box(0, 0, 0, 0.98, 0.20, 0.66, rgb, 0.96);
        c.box(0, 0, 0, 0.66, 0.20, 0.98, rgb, 0.96);
        c.box(0, 0, 0, 0.66, 0.98, 0.20, rgb, 0.96);
        c.tex(T.CARBON);
        [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]].forEach(function (p) {
          c.box(p[0], 0, p[1], 0.12, 0.98, 0.12, COL.brightTint);
          c.box(0, p[0], p[1], 0.98, 0.12, 0.12, COL.brightTint);
          c.box(p[0], p[1], 0, 0.12, 0.12, 0.98, COL.brightTint);
        });
        break;

      /* ---------------- 2. SHAPE (5 parts) ---------------- */
      case 'slope_45':
        c.tex(partTexId !== undefined ? partTexId : T.STEEL);
        c.slope(0, 0, 0, 0.98, 0.98, 0.98, rgb, 0, false);
        c.box(0, -0.45, -0.36, 0.82, 0.10, 0.22, dark);
        break;

      case 'slope_inner':
        c.tex(partTexId !== undefined ? partTexId : T.STEEL);
        c.slopeInner(0, 0, 0, 0.98, 0.98, 0.98, rgb, 0, false);
        break;

      case 'slope_outer':
        c.tex(partTexId !== undefined ? partTexId : T.CARBON);
        c.slopeOuter(0, 0, 0, 0.98, 0.98, 0.98, rgb, 0, false);
        break;

      case 'wedge_nose':
        c.tex(partTexId !== undefined ? partTexId : T.CARBON);
        c.wedgeNose(0, 0, 0, 0.98, 0.98, 1.02, rgb, 0, false);
        c.tex(T.STEEL);
        c.box(0, -0.36, 0.48, 0.14, 0.12, 0.14, COL.pure);
        c.box(0, -0.45, -0.10, 0.64, 0.10, 0.72, COL.metalTint);
        break;

      case 'bulletproof_glass':
        // Sci-fi TECH / STEEL outer armor frame in opaque hullMesh
        c.tex(T.TECH);
        c.box(0, -0.44, 0, 0.98, 0.12, 0.98, rgb);
        c.box(0, 0.44, 0, 0.98, 0.10, 0.98, rgb);
        c.tex(T.STEEL);
        [[-0.44, -0.44], [0.44, -0.44], [-0.44, 0.44], [0.44, 0.44]].forEach(function (p) {
          c.box(p[0], 0, p[1], 0.11, 0.96, 0.11, COL.brightTint);
        });
        // Translucent armored blue-tinted glass batched into glassMesh (untextured pure crystal)
        if (gc) {
          gc.tex(T.NONE);
          gc.box(0, 0, 0, 0.88, 0.84, 0.88, COL.glassBlue, 0.24);
        } else {
          c.tex(T.NONE);
          c.box(0, 0, 0, 0.88, 0.84, 0.88, COL.glassBlue, 0.25);
        }
        break;

      /* ---------------- 4. AERO STATIC (2 parts) ---------------- */
      case 'aero_wing':
        // High-aspect carbon fiber swept airfoil wing (2.56m span) + metal spar + aviation nav lights
        c.tex(T.CARBON);
        c.box(0, 0, 0.04, 2.56, 0.16, 0.72, rgb);
        c.slope(0, 0, 0.50, 2.48, 0.16, 0.22, hi, 0, false);
        c.tex(T.STEEL);
        c.box(0, -0.01, -0.40, 2.44, 0.10, 0.20, COL.metalTint);
        c.box(-0.75, 0.02, -0.34, 0.84, 0.12, 0.18, COL.brightTint);
        c.box(0.75,  0.02, -0.34, 0.84, 0.12, 0.18, COL.brightTint);
        c.box(0, -0.02, 0.02, 0.56, 0.24, 0.86, COL.metalTint);
        c.box(0, -0.14, 0.06, 0.12, 0.16, 0.52, COL.brightTint);
        c.tex(T.CARBON);
        c.box(1.30, 0.09, -0.02, 0.08, 0.28, 0.62, hi);
        c.box(-1.30, 0.09, -0.02, 0.08, 0.28, 0.62, hi);
        // Aviation port(left +X)=red, starboard(right -X)=green wingtip nav lights
        c.tex(T.NONE);
        c.box(1.32, 0.04, 0.28, 0.10, 0.10, 0.14, COL.red, 0.95);
        c.box(-1.32, 0.04, 0.28, 0.10, 0.10, 0.14, COL.green, 0.95);
        break;

      case 'tail_fin':
        c.tex(T.STEEL);
        c.box(0, -0.38, 0, 0.54, 0.22, 0.94, COL.metalTint);
        c.tex(T.CARBON);
        c.box(0, -0.30, -0.08, 1.32, 0.12, 0.56, COL.brightTint);
        c.box(0, 0.04, -0.12, 0.16, 0.72, 0.72, rgb);
        c.slope(0, 0.04, 0.36, 0.16, 0.72, 0.28, rgb, 0, false);
        c.box(0, 0.68, -0.22, 0.14, 0.64, 0.52, hi);
        c.slope(0, 0.68, 0.16, 0.14, 0.64, 0.26, hi, 0, false);
        c.tex(T.GUNMETAL);
        c.box(0, 0.36, -0.48, 0.12, 1.18, 0.16, COL.brightTint);
        c.tex(T.NONE);
        c.box(0, 1.05, -0.26, 0.16, 0.14, 0.24, COL.red, 0.95);
        break;

      /* ---------------- 6. UTILITY STATIC (4 parts) ---------------- */
      case 'core':
        // Signature armored cockpit tub with HAZARD trim, STEEL armor, crisp voxel pilot & glass windshield
        c.tex(T.HAZARD);
        c.box(0, -0.38, 0, 0.98, 0.24, 0.98, COL.pure);
        c.tex(T.STEEL);
        c.box(0, 0.04, -0.40, 0.96, 0.76, 0.20, rgb);
        c.box(0.42, -0.06, 0, 0.16, 0.44, 0.90, rgb);
        c.box(-0.42, -0.06, 0, 0.16, 0.44, 0.90, rgb);
        c.tex(T.GUNMETAL);
        c.box(0, -0.04, 0.40, 0.88, 0.46, 0.18, COL.brightTint);
        // Roll cage bars
        c.box(0.42, 0.32, -0.38, 0.10, 0.56, 0.10, COL.brightTint);
        c.box(-0.42, 0.32, -0.38, 0.10, 0.56, 0.10, COL.brightTint);
        c.box(0, 0.56, -0.38, 0.94, 0.10, 0.10, COL.brightTint);
        c.tex(T.STEEL);
        c.box(0.42, 0.38, 0.02, 0.09, 0.09, 0.74, COL.pure);
        c.box(-0.42, 0.38, 0.02, 0.09, 0.09, 0.74, COL.pure);
        // Untextured crisp glowing HUD + voxel pilot inside cockpit!
        c.tex(T.NONE);
        c.box(0, 0.10, 0.30, 0.54, 0.16, 0.08, COL.cyan, 0.92);
        c.box(-0.24, 0.04, 0.49, 0.18, 0.10, 0.06, COL.amber, 0.85);
        c.box(0.24,  0.04, 0.49, 0.18, 0.10, 0.06, COL.amber, 0.85);
        c.box(0, -0.04, -0.10, 0.44, 0.40, 0.30, COL.darkSteel); // flight suit
        c.box(0, 0.02, 0.06, 0.28, 0.22, 0.06, COL.orange);      // harness
        c.box(0, 0.30, -0.08, 0.36, 0.34, 0.34, COL.white);      // helmet
        c.box(0, 0.32, 0.10, 0.30, 0.14, 0.06, COL.visor, 0.78); // visor
        c.box(0, 0.18, 0.08, 0.22, 0.08, 0.06, COL.skin);        // chin
        // Translucent front armored windshield in glassMesh
        if (gc) {
          gc.tex(T.NONE);
          gc.slope(0, 0.28, 0.32, 0.82, 0.38, 0.30, COL.glassBlue, 0, false, 0.24);
        } else {
          c.slope(0, 0.28, 0.32, 0.82, 0.38, 0.30, COL.glassBlue, 0, false, 0.25);
        }
        break;

      case 'cooler':
        c.tex(T.TECH);
        c.box(0, -0.38, 0, 0.94, 0.22, 0.94, rgb);
        c.box(0, 0.38, 0, 0.90, 0.18, 0.90, rgb);
        c.tex(T.STEEL);
        for (let fy = -0.22; fy <= 0.24; fy += 0.115) {
          c.box(0, fy, 0, 0.94, 0.045, 0.94, COL.pure);
        }
        c.tex(T.NONE);
        c.cyl(-0.22, 0, 0, 0.20, 0.86, 10, 'y', COL.iceBlue, 0.86);
        c.cyl(0.22,  0, 0, 0.20, 0.86, 10, 'y', COL.cyan, 0.86);
        c.torus(0, 0.48, 0, 0.28, 0.055, 14, 'y', COL.iceBlue, 0.78);
        break;

      case 'fuel_cell':
        c.tex(T.HAZARD);
        c.box(0, -0.40, 0, 0.96, 0.18, 0.96, COL.pure);
        c.box(0, 0.40, 0, 0.96, 0.18, 0.96, COL.pure);
        c.tex(T.GUNMETAL);
        c.box(-0.44, 0, 0, 0.10, 0.76, 0.78, COL.brightTint);
        c.box(0.44,  0, 0, 0.10, 0.76, 0.78, COL.brightTint);
        c.tex(T.NONE);
        [-0.28, 0, 0.28].forEach(function (oz) {
          c.cyl(-0.18, 0, oz, 0.13, 0.74, 10, 'y', COL.green, 0.90);
          c.cyl(0.18,  0, oz, 0.13, 0.74, 10, 'y', COL.green, 0.90);
        });
        c.box(0, 0.14, 0.46, 0.56, 0.10, 0.08, COL.cyan, 0.92);
        c.box(0, -0.06, 0.46, 0.56, 0.10, 0.08, COL.green, 0.92);
        c.box(0, -0.24, 0.46, 0.56, 0.10, 0.08, COL.amber, 0.82);
        break;

      case 'repair_module':
        c.tex(T.TECH);
        c.box(0, 0, 0, 0.94, 0.92, 0.94, rgb);
        c.tex(T.STEEL);
        c.box(0, -0.40, 0, 1.00, 0.18, 1.00, COL.metalTint);
        c.box(0.28, 0.56, -0.26, 0.14, 0.18, 0.14, COL.pure);
        // Glowing emerald crosses on all 5 visible faces
        c.tex(T.NONE);
        c.box(0, 0.48, 0, 0.54, 0.08, 0.18, COL.green, 0.94);
        c.box(0, 0.48, 0, 0.18, 0.08, 0.54, COL.green, 0.94);
        c.box(0, 0.06, 0.49, 0.48, 0.16, 0.06, COL.green, 0.94);
        c.box(0, 0.06, 0.49, 0.16, 0.48, 0.06, COL.green, 0.94);
        c.box(0, 0.06, -0.49, 0.48, 0.16, 0.06, COL.green, 0.94);
        c.box(0, 0.06, -0.49, 0.16, 0.48, 0.06, COL.green, 0.94);
        c.box(0.49, 0.06, 0, 0.06, 0.16, 0.48, COL.green, 0.94);
        c.box(0.49, 0.06, 0, 0.06, 0.48, 0.16, COL.green, 0.94);
        c.box(-0.49, 0.06, 0, 0.06, 0.16, 0.48, COL.green, 0.94);
        c.box(-0.49, 0.06, 0, 0.06, 0.48, 0.16, COL.green, 0.94);
        c.box(0.28, 0.64, -0.14, 0.10, 0.08, 0.24, COL.cyan, 0.85);
        break;

      default:
        handled = false;
        break;
    }

    mb.setTex(prevTex);
    if (glassMb) glassMb.setTex(prevGlassTex);
    return handled;
  }

  /* =========================================================================
   *  DYNAMIC PART SUB-MESH BUILDERS (Drive, Aero Dynamic, 9 Weapons, Utility)
   *  All sub-meshes built in canonical +Z forward space; oriented at runtime via dirQuat!
   * ========================================================================= */

  const DYNAMIC_PART_KINDS = {
    offroad_wheel: 'wheel',
    race_wheel:    'wheel',
    monster_wheel: 'wheel',
    tank_tread:    'tread',
    maglev_wheel:  'maglev',
    hover_pad:     'hover',
    mech_leg:      'mech_leg',
    jet_engine:    'jet',
    afterburner:   'jet',
    heli_rotor:    'heli_rotor',
    tail_rotor:    'tail_rotor',
    landing_gear:  'landing_gear',
    tank_turret:   'turret',
    twin_cannon:   'turret',
    mg:            'turret',
    minigun:       'turret',
    sniper:        'turret',
    rocket_pod:    'turret',
    plasma:        'turret',
    flamer:        'turret',
    mortar:        'turret',
    gyro:          'gyro',
    shield_gen:    'shield_gen',
  };

  function populateDynamicBuilders(partId, rgb, dir, dirQuat, flip, builders) {
    const T = getTexTable();
    const mount = builders.mount;
    const spin = builders.spin;
    const yaw = builders.yaw;
    const pitch = builders.pitch;

    const dark = shadeRgb(rgb, 0.78);
    const hi = shadeRgb(rgb, 1.08);

    // Every builder uses canonical +Z forward space; dirQuat handles all 6 directions cleanly!
    const mc = makeCanonicalCursor(mount, flip);
    const sc = spin ? makeCanonicalCursor(spin, false) : null;
    const yc = yaw ? makeCanonicalCursor(yaw, false) : null;
    const pc = pitch ? makeCanonicalCursor(pitch, false) : null;

    const meta = {
      pivotOffset: [0, 0, 0],
      muzzleOffset: null,
      nozzleOffset: null,
      thrustDirLocal: null,
      recoilDist: 0.16,
    };

    switch (partId) {
      /* ---------------- 3. DRIVE (7 parts) ---------------- */
      case 'offroad_wheel': {
        mc.tex(T.STEEL);
        mc.box(0, 0.34, 0, 0.56, 0.24, 0.44, COL.metalTint);
        mc.box(0, 0.08, 0, 0.72, 0.10, 0.16, COL.brightTint);
        mc.tex(T.NONE);
        mc.cyl(0, 0.22, 0, 0.10, 0.36, 8, 'y', COL.amber);
        // Textured knobby rubber offroad tire + steel rim + crimson hub
        sc.tex(T.TREAD);
        sc.cyl(0, 0, 0, 0.48, 0.54, 12, 'x', COL.tireTint);
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          sc.box(0, Math.cos(a) * 0.48, Math.sin(a) * 0.48, 0.52, 0.10, 0.10, COL.metalTint);
        }
        sc.tex(T.STEEL);
        sc.cyl(0, 0, 0, 0.30, 0.58, 10, 'x', COL.pure);
        sc.cyl(0, 0, 0, 0.17, 0.62, 8,  'x', rgb);
        sc.box(0, 0, 0, 0.61, 0.46, 0.09, rgb);
        sc.box(0, 0, 0, 0.61, 0.09, 0.46, rgb);
        sc.tex(T.NONE);
        sc.cyl(0, 0, 0, 0.08, 0.65, 8, 'x', COL.red);
        meta.pivotOffset = [0, -0.05, 0];
        return meta;
      }

      case 'race_wheel': {
        mc.tex(T.CARBON);
        mc.box(0, 0.36, 0, 0.64, 0.18, 0.40, COL.brightTint);
        mc.tex(T.NONE);
        mc.cyl(0, 0.24, 0, 0.08, 0.28, 8, 'y', COL.gold);
        // Wide treaded race slicks + gold sidewall ring + painted 5-spoke rim
        sc.tex(T.TREAD);
        sc.cyl(0, 0, 0, 0.45, 0.68, 14, 'x', COL.tireTint);
        sc.tex(T.GUNMETAL);
        sc.cyl(0, 0, 0, 0.29, 0.70, 12, 'x', COL.brightTint);
        sc.tex(T.STEEL);
        sc.box(0, 0, 0, 0.72, 0.52, 0.08, rgb);
        sc.box(0, 0, 0, 0.72, 0.08, 0.52, rgb);
        sc.tex(T.NONE);
        sc.torus(0.32, 0, 0, 0.35, 0.038, 14, 'x', COL.amber, 0.45);
        sc.torus(-0.32, 0, 0, 0.35, 0.038, 14, 'x', COL.amber, 0.45);
        sc.cyl(0, 0, 0, 0.12, 0.74, 8, 'x', COL.red, 0.28);
        meta.pivotOffset = [0, -0.04, 0];
        return meta;
      }

      case 'monster_wheel': {
        mc.tex(T.STEEL);
        mc.box(0, 0.36, 0, 0.66, 0.26, 0.52, COL.metalTint);
        mc.tex(T.NONE);
        mc.cyl(-0.18, 0.16, 0, 0.09, 0.52, 8, 'y', COL.orange);
        mc.cyl(0.18,  0.16, 0, 0.09, 0.52, 8, 'y', COL.orange);
        // Massive monster truck tire + deep lugs + yellow beadlock rim
        sc.tex(T.TREAD);
        sc.cyl(0, 0, 0, 0.70, 0.74, 14, 'x', COL.tireTint);
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          sc.box(0, Math.cos(a) * 0.71, Math.sin(a) * 0.71, 0.72, 0.14, 0.14, COL.metalTint);
        }
        sc.tex(T.STEEL);
        sc.cyl(0, 0, 0, 0.40, 0.78, 12, 'x', COL.brightTint);
        sc.cyl(0, 0, 0, 0.26, 0.82, 10, 'x', rgb);
        sc.box(0, 0, 0, 0.80, 0.68, 0.12, rgb);
        sc.box(0, 0, 0, 0.80, 0.12, 0.68, rgb);
        sc.tex(T.NONE);
        sc.cyl(0, 0, 0, 0.13, 0.86, 8, 'x', COL.gold);
        meta.pivotOffset = [0, -0.14, 0];
        return meta;
      }

      case 'tank_tread': {
        // Armored side skirt + rugged TREAD belt shell + 3 rotating steel roadwheels
        mc.tex(T.HEAVY_CAMO);
        mc.box(0, 0.32, 0, 0.94, 0.24, 1.06, COL.pure);
        mc.tex(T.STEEL);
        mc.box(0, 0.42, 0, 0.84, 0.08, 0.98, hi);
        mc.tex(T.TREAD);
        mc.box(0, -0.06, 0, 0.84, 0.68, 1.08, COL.tireTint);
        mc.box(0, -0.40, 0, 0.88, 0.12, 0.94, COL.metalTint);
        mc.box(0, 0.16, 0, 0.88, 0.10, 1.06, COL.metalTint);
        mc.tex(T.GUNMETAL);
        [-0.36, -0.12, 0.12, 0.36].forEach(function (gz) {
          mc.box(0, -0.46, gz, 0.90, 0.06, 0.09, COL.brightTint);
        });
        // Individual toothed roadwheel (drawn at 3 axle stations)
        sc.tex(T.STEEL);
        sc.cyl(0, 0, 0, 0.22, 0.90, 10, 'x', COL.brightTint);
        sc.cyl(0, 0, 0, 0.12, 0.94, 8,  'x', rgb);
        sc.box(0, 0, 0, 0.92, 0.38, 0.07, COL.pure);
        sc.box(0, 0, 0, 0.92, 0.07, 0.38, COL.pure);
        meta.pivotOffset = [0, -0.12, 0];
        return meta;
      }

      case 'maglev_wheel': {
        mc.tex(T.TECH);
        mc.box(0, 0.34, 0, 0.72, 0.26, 0.84, rgb);
        mc.box(0.32, 0.08, 0, 0.12, 0.56, 0.76, rgb);
        mc.box(-0.32, 0.08, 0, 0.12, 0.56, 0.76, rgb);
        mc.tex(T.GUNMETAL);
        mc.box(0, 0.12, 0.38, 0.68, 0.48, 0.16, COL.brightTint);
        mc.box(0, 0.12, -0.38, 0.68, 0.48, 0.16, COL.brightTint);
        mc.tex(T.NONE);
        mc.box(0.39, 0.20, 0, 0.05, 0.12, 0.58, COL.cyan, 0.94);
        mc.box(-0.39, 0.20, 0, 0.05, 0.12, 0.58, COL.cyan, 0.94);
        // Spinning glowing cyan maglev flywheel core
        sc.tex(T.NONE);
        sc.torus(0, 0, 0, 0.36, 0.075, 16, 'x', COL.cyan, 0.96);
        sc.box(0, 0, 0, 0.10, 0.64, 0.10, COL.iceBlue, 0.92);
        sc.box(0, 0, 0, 0.10, 0.10, 0.64, COL.iceBlue, 0.92);
        sc.tex(T.GUNMETAL);
        sc.cyl(0, 0, 0, 0.16, 0.46, 10, 'x', COL.brightTint);
        meta.pivotOffset = [0, -0.12, 0];
        return meta;
      }

      case 'hover_pad': {
        mc.tex(T.TECH);
        mc.cyl(0, 0.12, 0, 0.56, 0.36, 8, 'y', rgb);
        mc.tex(T.GUNMETAL);
        mc.cyl(0, 0.30, 0, 0.42, 0.14, 8, 'y', COL.brightTint);
        mc.cyl(0, -0.06, 0, 0.50, 0.18, 8, 'y', COL.metalTint);
        [[-0.36, -0.36], [0.36, -0.36], [-0.36, 0.36], [0.36, 0.36]].forEach(function (p) {
          mc.tex(T.STEEL);
          mc.box(p[0], 0.16, p[1], 0.18, 0.24, 0.18, COL.brightTint);
          mc.tex(T.NONE);
          mc.box(p[0], 0.29, p[1], 0.12, 0.05, 0.12, COL.cyan, 0.90);
        });
        // Spinning recessed anti-gravity vortex core
        sc.tex(T.NONE);
        sc.torus(0, 0, 0, 0.38, 0.068, 16, 'y', COL.cyan, 0.96);
        sc.torus(0, -0.04, 0, 0.20, 0.055, 12, 'y', COL.electric, 0.96);
        sc.box(0, 0, 0, 0.72, 0.06, 0.09, COL.iceBlue, 0.92);
        sc.box(0, 0, 0, 0.09, 0.06, 0.72, COL.iceBlue, 0.92);
        meta.pivotOffset = [0, -0.16, 0];
        return meta;
      }

      case 'mech_leg': {
        mc.tex(T.GUNMETAL);
        mc.box(0, 0.36, 0, 0.68, 0.28, 0.68, COL.brightTint);
        mc.tex(T.STEEL);
        mc.cyl(0, 0.18, 0, 0.22, 0.56, 10, 'x', COL.pure);
        // Upper thigh segment (yawMesh, pivot at hip [0, +0.18, 0], knee at [0, -0.44, 0])
        yc.tex(T.HAZARD);
        yc.box(0, -0.20, 0.02, 0.42, 0.48, 0.44, COL.pure);
        yc.tex(T.STEEL);
        yc.box(0, -0.18, 0.24, 0.28, 0.36, 0.10, rgb);
        yc.tex(T.GUNMETAL);
        yc.cyl(0, -0.44, 0, 0.18, 0.48, 10, 'x', COL.brightTint);
        yc.tex(T.NONE);
        yc.cyl(0.24, -0.22, -0.06, 0.065, 0.40, 8, 'y', COL.gold);
        yc.cyl(-0.24, -0.22, -0.06, 0.065, 0.40, 8, 'y', COL.gold);
        // Lower shin & heavy dual-claw mech foot (pitchMesh, pivot at knee [0, 0, 0])
        pc.tex(T.STEEL);
        pc.box(0, -0.26, -0.04, 0.36, 0.52, 0.38, rgb);
        pc.tex(T.HAZARD);
        pc.box(0, -0.20, 0.16, 0.26, 0.40, 0.12, COL.pure);
        pc.tex(T.GUNMETAL);
        pc.box(0, -0.56, 0.06, 0.62, 0.22, 0.78, COL.brightTint);
        pc.tex(T.STEEL);
        pc.box(-0.18, -0.58, 0.46, 0.22, 0.16, 0.24, COL.metalTint);
        pc.box(0.18,  -0.58, 0.46, 0.22, 0.16, 0.24, COL.metalTint);
        pc.box(0, -0.58, -0.36, 0.36, 0.16, 0.22, COL.metalTint);
        pc.tex(T.NONE);
        pc.box(0, -0.46, 0.44, 0.34, 0.08, 0.08, COL.amber, 0.86);
        meta.pivotOffset = [0, 0.18, 0];
        return meta;
      }

      /* ---------------- 4. AERO DYNAMIC (5 parts) ---------------- */
      case 'jet_engine': {
        // Canonical: intake at +Z, exhaust nozzle at -Z, thrust along +Z (transformed via dirQuat to all 6 dirs!)
        mc.tex(T.GUNMETAL);
        mc.cyl(0, 0, 0.04, 0.42, 0.86, 12, 'z', rgb);
        mc.tex(T.STEEL);
        mc.box(0, 0.34, 0.02, 0.32, 0.22, 0.72, COL.metalTint);
        mc.box(0, -0.34, 0.02, 0.32, 0.22, 0.72, COL.metalTint);
        mc.torus(0, 0, 0.46, 0.38, 0.055, 14, 'z', COL.pure, 0.08);
        mc.cyl(0, 0, 0.44, 0.13, 0.20, 8, 'z', COL.pure);
        mc.tex(T.GUNMETAL);
        mc.cyl(0, 0, -0.46, 0.33, 0.22, 12, 'z', COL.metalTint);
        mc.tex(T.NONE);
        mc.torus(0, 0, -0.53, 0.25, 0.05, 12, 'z', COL.orange, 0.92);
        // Spinning front intake turbine fan
        sc.tex(T.STEEL);
        sc.cyl(0, 0, 0, 0.12, 0.14, 8, 'z', COL.pure);
        sc.box(0, 0, 0, 0.66, 0.09, 0.05, COL.brightTint);
        sc.box(0, 0, 0, 0.09, 0.66, 0.05, COL.brightTint);
        meta.pivotOffset = [0, 0, 0.36];
        meta.nozzleOffset = qRotVec(dirQuat, [0, 0, -0.56]);
        meta.thrustDirLocal = dirToVecLocal(dir);
        return meta;
      }

      case 'afterburner': {
        mc.tex(T.TECH);
        mc.cyl(0, 0, 0.04, 0.46, 0.94, 10, 'z', rgb);
        mc.box(0, 0, 0.04, 0.88, 0.24, 0.82, rgb);
        mc.tex(T.STEEL);
        mc.box(0, 0.38, 0.06, 0.36, 0.22, 0.78, COL.metalTint);
        mc.torus(0, 0, 0.50, 0.42, 0.06, 14, 'z', COL.pure, 0.10);
        mc.tex(T.GUNMETAL);
        mc.cyl(0, 0, -0.50, 0.39, 0.26, 10, 'z', COL.brightTint);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          mc.box(Math.cos(a) * 0.35, Math.sin(a) * 0.35, -0.54, 0.13, 0.13, 0.28, COL.metalTint);
        }
        mc.tex(T.NONE);
        mc.cyl(-0.46, 0.12, 0, 0.065, 0.78, 8, 'z', COL.gold);
        mc.cyl(0.46,  0.12, 0, 0.065, 0.78, 8, 'z', COL.gold);
        mc.torus(0, 0, -0.60, 0.29, 0.055, 14, 'z', COL.cyan, 0.98);
        // Spinning 6-blade turbofan
        sc.tex(T.NONE);
        sc.cyl(0, 0, 0, 0.14, 0.16, 8, 'z', COL.cyan, 0.55);
        sc.tex(T.STEEL);
        sc.box(0, 0, 0, 0.74, 0.09, 0.05, COL.pure);
        sc.box(0, 0, 0, 0.09, 0.74, 0.05, COL.pure);
        sc.box(0, 0, 0, 0.52, 0.52, 0.04, COL.brightTint);
        meta.pivotOffset = [0, 0, 0.40];
        meta.nozzleOffset = qRotVec(dirQuat, [0, 0, -0.64]);
        meta.thrustDirLocal = dirToVecLocal(dir);
        return meta;
      }

      case 'heli_rotor': {
        mc.tex(T.GUNMETAL);
        mc.box(0, -0.26, 0, 0.78, 0.46, 0.84, rgb);
        mc.box(0, -0.18, 0.44, 0.46, 0.24, 0.12, COL.metalTint);
        mc.tex(T.STEEL);
        mc.cyl(0, 0.24, 0, 0.14, 0.68, 10, 'y', COL.pure);
        mc.cyl(0, 0.34, 0, 0.28, 0.10, 10, 'y', COL.metalTint);
        // Large 4-blade helicopter main rotor (5.4m wingspan!)
        sc.tex(T.GUNMETAL);
        sc.cyl(0, 0.04, 0, 0.24, 0.20, 10, 'y', COL.brightTint);
        sc.box(0, 0, 0, 5.40, 0.06, 0.24, COL.brightTint);
        sc.box(0, 0, 0, 0.24, 0.06, 5.40, COL.brightTint);
        sc.tex(T.CARBON);
        sc.box(0, 0.02, -0.08, 4.60, 0.04, 0.08, rgb);
        sc.box(0.08, 0.02, 0, 0.08, 0.04, 4.60, rgb);
        sc.tex(T.NONE);
        sc.cyl(0, 0.16, 0, 0.14, 0.10, 8, 'y', COL.gold);
        sc.box(2.50, 0.01, 0, 0.42, 0.07, 0.25, COL.amber, 0.58);
        sc.box(-2.50, 0.01, 0, 0.42, 0.07, 0.25, COL.amber, 0.58);
        sc.box(0, 0.01, 2.50, 0.25, 0.07, 0.42, COL.amber, 0.58);
        sc.box(0, 0.01, -2.50, 0.25, 0.07, 0.42, COL.amber, 0.58);
        meta.pivotOffset = [0, 0.60, 0];
        return meta;
      }

      case 'tail_rotor': {
        mc.tex(T.HAZARD);
        mc.box(0, -0.18, 0.08, 0.24, 0.58, 0.72, COL.pure);
        mc.tex(T.STEEL);
        mc.box(0, 0.22, -0.06, 0.20, 0.48, 0.44, rgb);
        mc.tex(T.GUNMETAL);
        mc.cyl(0.14, 0.14, -0.06, 0.14, 0.34, 8, 'x', COL.brightTint);
        mc.tex(T.NONE);
        mc.box(0, 0.48, -0.08, 0.16, 0.10, 0.24, COL.red, 0.92);
        // High-speed 4-blade lateral tail rotor (1.56m diameter)
        sc.tex(T.STEEL);
        sc.cyl(0, 0, 0, 0.12, 0.14, 8, 'x', COL.pure);
        sc.tex(T.GUNMETAL);
        sc.box(0, 0, 0, 0.05, 1.56, 0.14, COL.brightTint);
        sc.box(0, 0, 0, 0.05, 0.14, 1.56, COL.brightTint);
        sc.tex(T.NONE);
        sc.box(0, 0.68, 0, 0.06, 0.20, 0.15, COL.red, 0.65);
        sc.box(0, -0.68, 0, 0.06, 0.20, 0.15, COL.red, 0.65);
        sc.box(0, 0, 0.68, 0.06, 0.15, 0.20, COL.white, 0.45);
        sc.box(0, 0, -0.68, 0.06, 0.15, 0.20, COL.white, 0.45);
        meta.pivotOffset = [0.32, flip ? -0.14 : 0.14, -0.06];
        return meta;
      }

      case 'landing_gear': {
        mc.tex(T.STEEL);
        mc.box(0, 0.40, 0, 0.64, 0.16, 0.74, rgb);
        mc.tex(T.GUNMETAL);
        mc.box(0.34, 0.24, 0, 0.06, 0.26, 0.64, COL.brightTint);
        mc.box(-0.34, 0.24, 0, 0.06, 0.26, 0.64, COL.brightTint);
        // Retractable oleo strut + twin treaded aircraft rubber tires
        sc.tex(T.STEEL);
        sc.cyl(0, -0.26, 0, 0.075, 0.56, 8, 'y', COL.pure);
        sc.box(0, -0.18, -0.10, 0.08, 0.34, 0.08, COL.metalTint);
        sc.cyl(0, -0.54, 0, 0.06, 0.44, 8, 'x', COL.pure);
        sc.cyl(-0.16, -0.54, 0, 0.11, 0.16, 8, 'x', COL.pure);
        sc.cyl(0.16,  -0.54, 0, 0.11, 0.16, 8, 'x', COL.pure);
        sc.tex(T.TREAD);
        sc.cyl(-0.16, -0.54, 0, 0.24, 0.14, 10, 'x', COL.tireTint);
        sc.cyl(0.16,  -0.54, 0, 0.24, 0.14, 10, 'x', COL.tireTint);
        meta.pivotOffset = [0, 0.34, 0];
        return meta;
      }

      /* ---------------- 5. WEAPONS — ALL 9 TURRETS (9 parts) ---------------- */
      case 'tank_turret': {
        mc.tex(T.GUNMETAL);
        mc.cyl(0, -0.36, 0, 0.48, 0.24, 12, 'y', COL.brightTint);
        // Heavy Camo MBT turret + optics + radio whip
        yc.tex(T.HEAVY_CAMO);
        yc.box(0, 0.06, -0.06, 0.94, 0.54, 1.02, COL.pure);
        yc.slope(0, 0.08, 0.52, 0.84, 0.44, 0.26, COL.pure, 0, false);
        yc.box(0, 0.10, -0.62, 0.78, 0.38, 0.24, COL.metalTint);
        yc.cyl(-0.22, 0.38, -0.14, 0.18, 0.14, 8, 'y', COL.brightTint);
        yc.tex(T.GUNMETAL);
        yc.box(0.24, 0.40, 0.18, 0.18, 0.18, 0.24, COL.brightTint);
        yc.tex(T.STEEL);
        yc.box(-0.34, 0.72, -0.46, 0.04, 0.86, 0.04, COL.pure);
        yc.tex(T.NONE);
        yc.box(0.24, 0.40, 0.31, 0.12, 0.10, 0.04, COL.green, 0.92);
        // Pitching gunmetal barrel + fume extractor + double-baffle muzzle brake
        pc.tex(T.HEAVY_CAMO);
        pc.box(0, 0, 0.28, 0.42, 0.32, 0.26, COL.pure);
        pc.tex(T.GUNMETAL);
        pc.cyl(0, 0, 0.96, 0.115, 1.44, 10, 'z', COL.brightTint);
        pc.tex(T.STEEL);
        pc.cyl(0, 0, 0.82, 0.165, 0.34, 10, 'z', COL.brightTint);
        pc.box(0, 0, 1.72, 0.30, 0.26, 0.26, COL.pure);
        pc.tex(T.NONE);
        pc.box(0, 0, 1.72, 0.33, 0.10, 0.12, COL.carbon);
        meta.pivotOffset = [0, 0.12, 0.12];
        meta.muzzleOffset = [0, 0.12, 1.88];
        meta.recoilDist = 0.36;
        return meta;
      }

      case 'twin_cannon': {
        mc.tex(T.GUNMETAL);
        mc.cyl(0, -0.36, 0, 0.50, 0.24, 12, 'y', COL.brightTint);
        yc.tex(T.GUNMETAL);
        yc.box(0, 0.08, -0.06, 1.06, 0.56, 0.94, rgb);
        yc.tex(T.STEEL);
        yc.box(0, 0.42, -0.04, 0.34, 0.22, 0.46, COL.metalTint);
        yc.cyl(-0.36, 0.14, -0.58, 0.18, 0.28, 10, 'x', COL.metalTint);
        yc.cyl(0.36,  0.14, -0.58, 0.18, 0.28, 10, 'x', COL.metalTint);
        yc.tex(T.NONE);
        yc.box(0, 0.44, 0.20, 0.24, 0.10, 0.05, COL.amber, 0.92);
        pc.tex(T.GUNMETAL);
        pc.box(0, 0, 0.24, 0.72, 0.30, 0.24, COL.brightTint);
        [-0.22, 0.22].forEach(function (bx) {
          pc.tex(T.GUNMETAL);
          pc.cyl(bx, 0, 0.84, 0.105, 1.24, 10, 'z', COL.brightTint);
          pc.tex(T.STEEL);
          pc.cyl(bx, 0, 0.62, 0.135, 0.24, 10, 'z', COL.brightTint);
          pc.box(bx, 0, 1.48, 0.24, 0.22, 0.22, COL.pure);
        });
        pc.tex(T.STEEL);
        pc.box(0, 0, 0.92, 0.42, 0.08, 0.14, COL.brightTint);
        meta.pivotOffset = [0, 0.14, 0.10];
        meta.muzzleOffset = [0, 0.14, 1.62];
        meta.recoilDist = 0.30;
        return meta;
      }

      case 'mg': {
        mc.tex(T.GUNMETAL);
        mc.cyl(0, -0.36, 0, 0.38, 0.24, 10, 'y', COL.brightTint);
        yc.tex(T.GUNMETAL);
        yc.box(0, 0.02, -0.04, 0.66, 0.40, 0.66, rgb);
        yc.box(0.38, 0.04, -0.02, 0.12, 0.22, 0.32, COL.metalTint);
        yc.tex(T.HEAVY_CAMO);
        yc.box(-0.42, 0.04, -0.02, 0.20, 0.28, 0.40, COL.pure); // camo ammo box
        pc.tex(T.GUNMETAL);
        pc.box(0, 0, 0.16, 0.46, 0.24, 0.36, COL.brightTint);
        pc.box(0, 0.20, 0.10, 0.14, 0.14, 0.20, COL.metalTint);
        [-0.14, 0.14].forEach(function (bx) {
          pc.tex(T.GUNMETAL);
          pc.cyl(bx, 0, 0.62, 0.06, 0.84, 8, 'z', COL.brightTint);
          pc.tex(T.STEEL);
          pc.cyl(bx, 0, 1.02, 0.08, 0.12, 8, 'z', COL.pure);
        });
        pc.tex(T.NONE);
        pc.box(0, 0.20, 0.21, 0.09, 0.08, 0.04, COL.cyan, 0.88);
        meta.pivotOffset = [0, 0.10, 0.08];
        meta.muzzleOffset = [0, 0.10, 1.12];
        meta.recoilDist = 0.09;
        return meta;
      }

      case 'minigun': {
        mc.tex(T.GUNMETAL);
        mc.cyl(0, -0.36, 0, 0.44, 0.24, 10, 'y', COL.brightTint);
        yc.tex(T.GUNMETAL);
        yc.box(0, 0.06, -0.10, 0.78, 0.50, 0.70, rgb);
        yc.tex(T.HAZARD);
        yc.cyl(0, 0.08, -0.52, 0.32, 0.42, 10, 'x', COL.pure); // yellow/black rotary ammo drum
        yc.tex(T.STEEL);
        yc.box(0, 0.34, -0.10, 0.52, 0.10, 0.46, COL.brightTint);
        pc.tex(T.GUNMETAL);
        pc.box(0, 0, 0.18, 0.48, 0.42, 0.28, COL.brightTint);
        pc.tex(T.NONE);
        pc.torus(0, 0, 0.96, 0.19, 0.045, 12, 'z', COL.orange, 0.68);
        // Spinning 6-barrel rotary cluster
        sc.tex(T.STEEL);
        sc.cyl(0, 0, 0.56, 0.07, 0.98, 8, 'z', COL.brightTint);
        sc.cyl(0, 0, 0.76, 0.20, 0.08, 10, 'z', COL.pure);
        sc.cyl(0, 0, 1.12, 0.20, 0.08, 10, 'z', COL.pure);
        sc.tex(T.GUNMETAL);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          sc.cyl(Math.cos(a) * 0.145, Math.sin(a) * 0.145, 0.72, 0.042, 1.06, 6, 'z', COL.brightTint);
        }
        meta.pivotOffset = [0, 0.10, 0.08];
        meta.muzzleOffset = [0, 0.10, 1.38];
        meta.recoilDist = 0.07;
        return meta;
      }

      case 'sniper': {
        mc.tex(T.GUNMETAL);
        mc.cyl(0, -0.36, 0, 0.42, 0.24, 10, 'y', COL.brightTint);
        yc.tex(T.TECH);
        yc.box(0, 0.06, -0.10, 0.70, 0.46, 0.92, rgb);
        yc.tex(T.GUNMETAL);
        yc.box(0, 0.10, -0.58, 0.52, 0.32, 0.26, COL.brightTint);
        yc.cyl(0, 0.40, 0.04, 0.11, 0.52, 8, 'z', COL.brightTint);
        yc.tex(T.NONE);
        yc.box(0, 0.12, -0.72, 0.34, 0.14, 0.06, COL.cyan, 0.95);
        yc.cyl(0, 0.40, 0.31, 0.12, 0.06, 8, 'z', COL.cyan, 0.95);
        // Pitching extra-long dual-rail electromagnetic sniper barrel
        pc.tex(T.TECH);
        pc.box(0, 0, 0.26, 0.36, 0.28, 0.44, rgb);
        pc.tex(T.GUNMETAL);
        pc.box(-0.12, 0, 1.14, 0.09, 0.20, 1.72, COL.brightTint);
        pc.box(0.12,  0, 1.14, 0.09, 0.20, 1.72, COL.brightTint);
        pc.tex(T.NONE);
        pc.box(0, 0, 1.16, 0.10, 0.09, 1.66, COL.cyan, 0.98);
        [0.64, 1.04, 1.44, 1.82].forEach(function (cz) {
          pc.tex(T.STEEL);
          pc.box(0, 0, cz, 0.32, 0.26, 0.08, COL.pure);
          pc.tex(T.NONE);
          pc.box(0, 0, cz, 0.35, 0.10, 0.05, COL.iceBlue, 0.92);
        });
        meta.pivotOffset = [0, 0.14, 0.06];
        meta.muzzleOffset = [0, 0.14, 2.08];
        meta.recoilDist = 0.32;
        return meta;
      }

      case 'rocket_pod': {
        mc.tex(T.GUNMETAL);
        mc.cyl(0, -0.36, 0, 0.44, 0.24, 10, 'y', COL.brightTint);
        yc.tex(T.STEEL);
        yc.box(0, -0.14, 0, 0.78, 0.20, 0.54, COL.metalTint);
        yc.box(-0.44, 0.12, 0, 0.12, 0.52, 0.38, COL.brightTint);
        yc.box(0.44,  0.12, 0, 0.12, 0.52, 0.38, COL.brightTint);
        yc.cyl(0.48, 0.42, -0.10, 0.18, 0.08, 10, 'z', COL.pure);
        yc.tex(T.NONE);
        yc.box(0.48, 0.42, -0.04, 0.08, 0.08, 0.08, COL.red, 0.92);
        // Pitching HAZARD-striped quad missile pod + 4 red homing warheads
        pc.tex(T.HAZARD);
        pc.box(0, 0.04, 0, 0.78, 0.66, 0.88, COL.pure);
        pc.tex(T.GUNMETAL);
        pc.box(0, 0.04, -0.45, 0.68, 0.56, 0.08, COL.brightTint);
        [[-0.20, 0.18], [0.20, 0.18], [-0.20, -0.12], [0.20, -0.12]].forEach(function (p) {
          pc.tex(T.GUNMETAL);
          pc.cyl(p[0], p[1], 0.44, 0.13, 0.14, 8, 'z', COL.brightTint);
          pc.tex(T.NONE);
          pc.cyl(p[0], p[1], 0.52, 0.105, 0.14, 8, 'z', COL.white);
          pc.cyl(p[0], p[1], 0.60, 0.075, 0.10, 8, 'z', COL.red, 0.94);
        });
        meta.pivotOffset = [0, 0.16, 0];
        meta.muzzleOffset = [0, 0.16, 0.70];
        meta.recoilDist = 0.14;
        return meta;
      }

      case 'plasma': {
        mc.tex(T.TECH);
        mc.cyl(0, -0.36, 0, 0.44, 0.24, 12, 'y', COL.brightTint);
        yc.tex(T.NEON_GRID);
        yc.box(0, 0.06, -0.08, 0.76, 0.46, 0.82, rgb, 0.25);
        yc.tex(T.NONE);
        yc.cyl(0, 0.12, -0.50, 0.24, 0.30, 10, 'z', COL.violet, 0.72);
        yc.box(-0.40, 0.08, -0.06, 0.10, 0.24, 0.54, COL.cyan, 0.88);
        yc.box(0.40,  0.08, -0.06, 0.10, 0.24, 0.54, COL.cyan, 0.88);
        pc.tex(T.STEEL);
        pc.box(-0.22, 0, 0.64, 0.08, 0.12, 0.96, COL.pure);
        pc.box(0.22,  0, 0.64, 0.08, 0.12, 0.96, COL.pure);
        pc.tex(T.NONE);
        pc.cyl(0, 0, 0.58, 0.12, 0.92, 10, 'z', COL.plasma, 0.96);
        pc.torus(0, 0, 0.46, 0.24, 0.055, 14, 'z', COL.cyan, 0.95);
        pc.torus(0, 0, 0.86, 0.22, 0.052, 14, 'z', COL.electric, 0.95);
        pc.torus(0, 0, 1.18, 0.18, 0.048, 14, 'z', COL.iceBlue, 0.98);
        meta.pivotOffset = [0, 0.12, 0.06];
        meta.muzzleOffset = [0, 0.12, 1.32];
        meta.recoilDist = 0.16;
        return meta;
      }

      case 'flamer': {
        mc.tex(T.GUNMETAL);
        mc.cyl(0, -0.36, 0, 0.42, 0.24, 10, 'y', COL.brightTint);
        yc.tex(T.HAZARD);
        yc.box(0, 0.02, -0.06, 0.58, 0.42, 0.68, COL.pure);
        yc.tex(T.NONE);
        yc.cyl(-0.34, 0.10, -0.10, 0.18, 0.72, 10, 'z', COL.orange);
        yc.cyl(0.34,  0.10, -0.10, 0.18, 0.72, 10, 'z', COL.orange);
        yc.tex(T.HAZARD);
        yc.cyl(-0.34, 0.10, -0.10, 0.196, 0.16, 10, 'z', COL.pure);
        yc.cyl(0.34,  0.10, -0.10, 0.196, 0.16, 10, 'z', COL.pure);
        pc.tex(T.GUNMETAL);
        pc.cyl(0, 0, 0.54, 0.17, 0.88, 10, 'z', COL.brightTint);
        pc.tex(T.STEEL);
        pc.cyl(0, 0, 0.96, 0.21, 0.18, 10, 'z', COL.pure);
        pc.box(0, -0.18, 0.96, 0.07, 0.10, 0.42, COL.pure);
        pc.tex(T.NONE);
        pc.box(0, -0.08, 1.14, 0.10, 0.12, 0.12, COL.amber, 0.98);
        pc.torus(0, 0, 1.06, 0.15, 0.04, 10, 'z', COL.orange, 0.92);
        meta.pivotOffset = [0, 0.10, 0.06];
        meta.muzzleOffset = [0, 0.10, 1.24];
        meta.recoilDist = 0.06;
        return meta;
      }

      case 'mortar': {
        mc.tex(T.HEAVY_CAMO);
        mc.box(0, -0.36, 0, 0.94, 0.24, 0.94, COL.pure);
        mc.tex(T.GUNMETAL);
        mc.cyl(0, -0.22, 0, 0.46, 0.16, 12, 'y', COL.brightTint);
        yc.tex(T.HEAVY_CAMO);
        yc.box(-0.40, 0.12, -0.04, 0.18, 0.56, 0.66, COL.pure);
        yc.box(0.40,  0.12, -0.04, 0.18, 0.56, 0.66, COL.pure);
        yc.box(0, -0.08, -0.24, 0.72, 0.24, 0.36, COL.metalTint);
        yc.tex(T.NONE);
        yc.cyl(-0.30, 0.10, 0.22, 0.07, 0.38, 8, 'y', COL.gold);
        yc.cyl(0.30,  0.10, 0.22, 0.07, 0.38, 8, 'y', COL.gold);
        // Stubby massive-caliber siege mortar barrel
        pc.tex(T.HEAVY_CAMO);
        pc.cyl(0, 0, -0.18, 0.28, 0.30, 10, 'z', COL.pure);
        pc.tex(T.GUNMETAL);
        pc.cyl(0, 0, 0.42, 0.25, 0.94, 12, 'z', COL.brightTint);
        pc.tex(T.STEEL);
        pc.cyl(0, 0, 0.32, 0.285, 0.14, 12, 'z', COL.brightTint);
        pc.cyl(0, 0, 0.64, 0.285, 0.12, 12, 'z', COL.brightTint);
        pc.torus(0, 0, 0.90, 0.24, 0.075, 12, 'z', COL.pure, 0.14);
        pc.tex(T.NONE);
        pc.cyl(0, 0, 0.92, 0.18, 0.08, 10, 'z', COL.orange, 0.48);
        meta.pivotOffset = [0, 0.14, 0];
        meta.muzzleOffset = [0, 0.14, 1.00];
        meta.recoilDist = 0.34;
        return meta;
      }

      /* ---------------- 6. UTILITY DYNAMIC (2 parts) ---------------- */
      case 'gyro': {
        mc.tex(T.TECH);
        mc.box(0, -0.42, 0, 0.94, 0.14, 0.94, rgb);
        mc.box(0, 0.42, 0, 0.94, 0.14, 0.94, rgb);
        mc.tex(T.GUNMETAL);
        [[-0.40, -0.40], [0.40, -0.40], [-0.40, 0.40], [0.40, 0.40]].forEach(function (p) {
          mc.box(p[0], 0, p[1], 0.12, 0.84, 0.12, COL.brightTint);
        });
        mc.tex(T.STEEL);
        mc.cyl(0, 0, 0, 0.08, 0.82, 8, 'y', COL.pure);
        // Spinning precision gyroscope flywheel
        sc.tex(T.NONE);
        sc.torus(0, 0, 0, 0.34, 0.07, 16, 'y', COL.gold, 0.48);
        sc.torus(0, 0, 0, 0.26, 0.05, 14, 'z', COL.cyan, 0.88);
        sc.tex(T.STEEL);
        sc.box(0, 0, 0, 0.64, 0.08, 0.08, COL.pure);
        sc.box(0, 0, 0, 0.08, 0.08, 0.64, COL.pure);
        meta.pivotOffset = [0, 0, 0];
        return meta;
      }

      case 'shield_gen': {
        mc.tex(T.NEON_GRID);
        mc.cyl(0, -0.34, 0, 0.48, 0.28, 8, 'y', rgb, 0.32);
        mc.tex(T.TECH);
        mc.cyl(0, -0.18, 0, 0.38, 0.12, 8, 'y', rgb);
        [[-0.32, -0.32], [0.32, -0.32], [-0.32, 0.32], [0.32, 0.32]].forEach(function (p) {
          mc.tex(T.STEEL);
          mc.box(p[0], 0.04, p[1], 0.12, 0.56, 0.12, COL.brightTint);
          mc.tex(T.NONE);
          mc.box(p[0] * 0.85, 0.34, p[1] * 0.85, 0.10, 0.12, 0.10, COL.cyan, 0.94);
        });
        // Floating rotating glowing cyan crystal core
        sc.tex(T.NONE);
        sc.box(0, 0, 0, 0.30, 0.30, 0.30, COL.cyan, 0.98);
        sc.torus(0, 0, 0, 0.34, 0.045, 16, 'y', COL.iceBlue, 0.98);
        sc.box(0, 0.26, 0, 0.14, 0.14, 0.14, COL.white, 0.98);
        meta.pivotOffset = [0, 0.18, 0];
        return meta;
      }

      default:
        return meta;
    }
  }

  /* =========================================================================
   *  PUBLIC API 1: addPartGeometry(mb, block, opts = {})
   *  Single-MeshBuilder dump for previews & debris (supports all 6 dirs & 52B stride!)
   * ========================================================================= */
  function addPartGeometry(mb, block, opts) {
    if (!mb || !block) return;
    const o = opts || {};
    const partId = block.t || 'steel_block';
    const x = block.x || 0, y = block.y || 0, z = block.z || 0;
    const dir = normalizeDir(block);
    const qDir = dirToQuatLocal(dir);
    const flip = Boolean(block.flip);
    const mat = resolvePartMaterial(partId, block);

    const glassMb = o.glassMb || null;
    mb.setLocalTransform(x, y, z, qDir);
    if (glassMb) glassMb.setLocalTransform(x, y, z, qDir);
    const isStatic = buildStaticPartCanonical(mb, glassMb, partId, flip, mat.rgb, mat.texId);
    mb.clearLocalTransform();
    if (glassMb) glassMb.clearLocalTransform();
    if (isStatic) return;

    const kind = DYNAMIC_PART_KINDS[partId];
    if (!kind) {
      mb.setLocalTransform(x, y, z, qDir);
      mb.setTex(mat.texId).box(0, 0, 0, 0.98, 0.98, 0.98, mat.rgb);
      mb.setTex(-1).clearLocalTransform();
      return;
    }

    // Compose all dynamic sub-pieces at neutral canonical pose, then bake through qDir into mb (13 floats/vert)
    const MeshBuilder = getRendererLib().MeshBuilder;
    const tempMount = new MeshBuilder();
    const tempSpin = new MeshBuilder();
    const tempYaw = new MeshBuilder();
    const tempPitch = new MeshBuilder();

    const meta = populateDynamicBuilders(partId, mat.rgb, dir, qDir, flip, {
      mount: tempMount,
      spin: tempSpin,
      yaw: tempYaw,
      pitch: tempPitch,
    });

    function appendBaked(srcMb, localOff, extraQuat) {
      if (!srcMb || srcMb.count === 0) return;
      const v = srcMb.verts;
      const qAll = extraQuat ? qMul(qDir, extraQuat) : qDir;
      const offRot = localOff ? qRotVec(qDir, localOff) : [0, 0, 0];
      const ox = x + offRot[0], oy = y + offRot[1], oz = z + offRot[2];
      for (let i = 0; i < v.length; i += 13) {
        const rp = qRotVec(qAll, [v[i], v[i + 1], v[i + 2]]);
        const rn = qRotVec(qAll, [v[i + 3], v[i + 4], v[i + 5]]);
        mb.verts.push(
          ox + rp[0], oy + rp[1], oz + rp[2],
          rn[0], rn[1], rn[2],
          v[i + 6], v[i + 7], v[i + 8],
          v[i + 9], v[i + 10], v[i + 11], v[i + 12]
        );
      }
      mb.count += srcMb.count;
    }

    appendBaked(tempMount, [0, 0, 0], null);
    const piv = meta.pivotOffset || [0, 0, 0];

    if (kind === 'tread') {
      [-0.32, 0, 0.32].forEach(function (dz) {
        appendBaked(tempSpin, [0, piv[1], dz], null);
      });
    } else if (kind === 'mech_leg') {
      appendBaked(tempYaw, piv, null);
      appendBaked(tempPitch, [piv[0], piv[1] - 0.44, piv[2]], null);
    } else if (kind === 'turret') {
      const pitchQ = partId === 'mortar' ? qFromAxisAngle([1, 0, 0], -0.46) : null;
      appendBaked(tempYaw, [0, 0, 0], null);
      appendBaked(tempPitch, piv, pitchQ);
      if (partId === 'minigun') {
        appendBaked(tempSpin, piv, pitchQ);
      }
    } else {
      appendBaked(tempSpin, piv, null);
    }
  }

  /* =========================================================================
   *  PUBLIC API 2: buildVehicleVisuals(renderer, blocks, opts = {})
   * ========================================================================= */
  function buildVehicleVisuals(renderer, blocks, opts) {
    const o = opts || {};
    const gl = renderer.gl;
    const MeshBuilder = getRendererLib().MeshBuilder;

    const hullMb = new MeshBuilder();
    const glassMb = new MeshBuilder();
    const dynamicParts = [];

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    let aliveCount = 0;

    for (let i = 0; i < blocks.length; i++) {
      const bk = blocks[i];
      if (!bk) continue;
      if (o.aliveOnly && bk.alive === false) continue;

      const x = bk.x || 0, y = bk.y || 0, z = bk.z || 0;
      const dir = normalizeDir(bk);
      const qDir = dirToQuatLocal(dir);
      const rot = dir < 4 ? dir : 0;
      const flip = Boolean(bk.flip);
      const partId = bk.t || 'steel_block';
      const mat = resolvePartMaterial(partId, bk);

      aliveCount++;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;

      hullMb.setLocalTransform(x, y, z, qDir);
      glassMb.setLocalTransform(x, y, z, qDir);
      const isStatic = buildStaticPartCanonical(hullMb, glassMb, partId, flip, mat.rgb, mat.texId);
      hullMb.clearLocalTransform();
      glassMb.clearLocalTransform();
      if (isStatic) continue;

      const kind = DYNAMIC_PART_KINDS[partId];
      if (!kind) {
        hullMb.setLocalTransform(x, y, z, qDir);
        hullMb.setTex(mat.texId).box(0, 0, 0, 0.98, 0.98, 0.98, mat.rgb);
        hullMb.setTex(-1).clearLocalTransform();
        continue;
      }

      const mountMb = new MeshBuilder();
      const spinMb = new MeshBuilder();
      const yawMb = new MeshBuilder();
      const pitchMb = new MeshBuilder();

      const meta = populateDynamicBuilders(partId, mat.rgb, dir, qDir, flip, {
        mount: mountMb,
        spin: spinMb,
        yaw: yawMb,
        pitch: pitchMb,
      });

      dynamicParts.push({
        blockIndex: i,
        kind: kind,
        partId: partId,
        x: x,
        y: y,
        z: z,
        dir: dir,
        dirQuat: qDir,
        rot: rot,
        flip: flip,
        colorRgb: mat.rgb,
        mountMesh: mountMb.build(gl),
        spinMesh: spinMb.build(gl),
        yawMesh: yawMb.build(gl),
        pitchMesh: pitchMb.build(gl),
        pivotOffset: meta.pivotOffset || [0, 0, 0],
        muzzleOffset: meta.muzzleOffset || null,
        nozzleOffset: meta.nozzleOffset || null,
        thrustDirLocal: meta.thrustDirLocal || null,
        recoilDist: meta.recoilDist || 0.16,
      });
    }

    const centerLocal = aliveCount > 0
      ? [(minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5]
      : [0, 0, 0];
    const spanX = aliveCount > 0 ? (maxX - minX + 1.4) : 2;
    const spanY = aliveCount > 0 ? (maxY - minY + 1.4) : 2;
    const spanZ = aliveCount > 0 ? (maxZ - minZ + 1.4) : 2;
    const boundingRadius = Math.hypot(spanX, spanY, spanZ) * 0.5;

    return {
      hullMesh: hullMb.build(gl),
      glassMesh: glassMb.build(gl),
      dynamicParts: dynamicParts,
      centerLocal: centerLocal,
      boundingRadius: boundingRadius,
      garagePreview: Boolean(o.garagePreview),
      dispose: function (ren) {
        const r = ren || renderer;
        if (!r) return;
        if (this.hullMesh) { r.deleteMesh(this.hullMesh); this.hullMesh = null; }
        if (this.glassMesh) { r.deleteMesh(this.glassMesh); this.glassMesh = null; }
        for (let j = 0; j < this.dynamicParts.length; j++) {
          const dp = this.dynamicParts[j];
          if (dp.mountMesh) { r.deleteMesh(dp.mountMesh); dp.mountMesh = null; }
          if (dp.spinMesh) { r.deleteMesh(dp.spinMesh); dp.spinMesh = null; }
          if (dp.yawMesh) { r.deleteMesh(dp.yawMesh); dp.yawMesh = null; }
          if (dp.pitchMesh) { r.deleteMesh(dp.pitchMesh); dp.pitchMesh = null; }
        }
        this.dynamicParts.length = 0;
      },
    };
  }

  /* Convenience alias for garage 3D ghost part previews */
  function buildPartPreviewVisuals(renderer, previewBlocks, opts) {
    const o = opts ? Object.assign({}, opts, { garagePreview: true }) : { garagePreview: true };
    return buildVehicleVisuals(renderer, previewBlocks, o);
  }

  /* =========================================================================
   *  PUBLIC API 3: drawVehicleVisuals(renderer, visuals, transform, animState, opts)
   * ========================================================================= */
  function drawVehicleVisuals(renderer, visuals, transform, animState, opts) {
    if (!renderer || !visuals) return;

    const tr = transform || {};
    const origin = tr.blueprintOriginWorld || [0, 0, 0];
    const quat = tr.quat || [0, 0, 0, 1];
    const anim = animState || {};
    const o = opts || {};

    const time = anim.time || 0;
    const flash = anim.flash !== undefined ? anim.flash : (o.flash || 0);
    const alpha = o.alpha !== undefined ? o.alpha : 1;
    const tint = o.tint || [1, 1, 1];
    const bevel = o.bevel !== undefined ? o.bevel : 0.85;
    const forceUnlit = Boolean(o.unlit);
    const isGhost = alpha < 0.99 || o.depthWrite === false;
    const baseDepthWrite = isGhost ? false : o.depthWrite;

    const wheelStates = anim.wheelStates || null;
    const hoverStates = anim.hoverStates || null;
    const legStates = anim.legStates || null;
    const turretStates = anim.turretStates || null;
    const jetThrottle = clamp(anim.jetThrottle || 0, 0, 1.5);
    const boostActive = Boolean(anim.boostActive);
    const rotorRpm = clamp(anim.rotorRpm !== undefined ? anim.rotorRpm : (visuals.garagePreview ? 0.15 : 0), 0, 1.5);
    const rotorAngle = anim.rotorAngle !== undefined ? anim.rotorAngle : (time * 3.8);
    const gearRetract = clamp(anim.gearRetract || 0, 0, 1);

    const vehModel = mFromQuatTrans(quat, origin, 1, 1, 1);
    const vehNormal = mFromQuat(quat);

    function localToWorld(lx, ly, lz) {
      const r = qRotVec(quat, [lx, ly, lz]);
      return [origin[0] + r[0], origin[1] + r[1], origin[2] + r[2]];
    }

    function drawSubMesh(mesh, lx, ly, lz, qLocal, extraOpts) {
      if (!mesh) return;
      const wp = localToWorld(lx, ly, lz);
      const qW = qLocal ? qMul(quat, qLocal) : quat;
      const m = mFromQuatTrans(qW, wp, 1, 1, 1);
      const nm = mFromQuat(qW);
      const eo = extraOpts || {};
      renderer.drawMesh(mesh, m, {
        normalMat: nm,
        flash: flash,
        alpha: eo.alpha !== undefined ? eo.alpha : alpha,
        tint: eo.tint ? eo.tint : tint,
        bevel: eo.bevel !== undefined ? eo.bevel : bevel,
        unlit: eo.unlit !== undefined ? Boolean(eo.unlit) : forceUnlit,
        doubleSided: Boolean(eo.doubleSided),
        depthWrite: isGhost ? false : eo.depthWrite,
        additive: Boolean(eo.additive),
      });
    }

    /* Pass 1: Static Hull Batch */
    if (visuals.hullMesh) {
      renderer.drawMesh(visuals.hullMesh, vehModel, {
        normalMat: vehNormal,
        flash: flash,
        alpha: alpha,
        tint: tint,
        bevel: bevel,
        unlit: forceUnlit,
        depthWrite: baseDepthWrite,
      });
    }

    /* Pass 2: Dynamic Mechanical Parts (all oriented via dp.dirQuat!) */
    const jetEffects = [];
    const hoverEffects = [];
    const rotorDiscEffects = [];

    const parts = visuals.dynamicParts;
    for (let i = 0; i < parts.length; i++) {
      const dp = parts[i];
      const qBase = dp.dirQuat || dirToQuatLocal(dp.dir !== undefined ? dp.dir : dp.rot);
      const idx = dp.blockIndex;

      // Rigid mount mesh anchored at block position with full 6-dir orientation
      if (dp.mountMesh) {
        if (dp.kind === 'tread') {
          const ws = wheelStates && wheelStates[idx];
          const comp = ws ? clamp(ws.compression || 0, -0.18, 0.35) * 0.32 : 0;
          const cOff = qRotVec(qBase, [0, comp, 0]);
          drawSubMesh(dp.mountMesh, dp.x + cOff[0], dp.y + cOff[1], dp.z + cOff[2], qBase);
        } else {
          drawSubMesh(dp.mountMesh, dp.x, dp.y, dp.z, qBase);
        }
      }

      switch (dp.kind) {
        case 'wheel': {
          const ws = wheelStates && wheelStates[idx];
          const steer = ws ? (ws.steerAngle || 0) : 0;
          const spin = ws ? (ws.spinAngle || 0) : 0;
          const comp = ws ? clamp(ws.compression || 0, -0.25, 0.55) : 0;
          const compScale = dp.partId === 'monster_wheel' ? 0.62 : 0.52;
          const pOff = qRotVec(qBase, [0, dp.pivotOffset[1] + comp * compScale, 0]);
          const qWheel = qMul(qBase, qMul(qFromAxisAngle([0, 1, 0], steer), qFromAxisAngle([1, 0, 0], spin)));
          drawSubMesh(dp.spinMesh, dp.x + pOff[0], dp.y + pOff[1], dp.z + pOff[2], qWheel, { bevel: 0.45 });
          break;
        }

        case 'tread': {
          const ws = wheelStates && wheelStates[idx];
          const spin = ws ? (ws.spinAngle || 0) : 0;
          const comp = ws ? clamp(ws.compression || 0, -0.18, 0.35) * 0.32 : 0;
          const qRoller = qMul(qBase, qFromAxisAngle([1, 0, 0], spin));
          const offsets = [-0.32, 0, 0.32];
          for (let k = 0; k < 3; k++) {
            const pOff = qRotVec(qBase, [0, dp.pivotOffset[1] + comp, offsets[k]]);
            drawSubMesh(dp.spinMesh, dp.x + pOff[0], dp.y + pOff[1], dp.z + pOff[2], qRoller, { bevel: 0.4 });
          }
          break;
        }

        case 'maglev': {
          const hs = hoverStates && hoverStates[idx];
          const ratio = hs ? clamp(hs.thrustRatio || 0, 0, 1.5) : (visuals.garagePreview ? 0.35 : 0.25);
          const spinSpeed = 3.2 + ratio * 7.5 + (boostActive ? 6.0 : 0);
          const bob = Math.sin(time * 5.2 + idx * 1.7) * 0.035;
          const pOff = qRotVec(qBase, [0, dp.pivotOffset[1] + bob, 0]);
          const qRing = qMul(qBase, qFromAxisAngle([1, 0, 0], time * spinSpeed + idx));
          drawSubMesh(dp.spinMesh, dp.x + pOff[0], dp.y + pOff[1], dp.z + pOff[2], qRing, { bevel: 0.2 });
          if (!isGhost) {
            hoverEffects.push({
              dp: dp, qBase: qBase, localY: -0.46,
              radius: 0.50, ratio: ratio,
              groundDist: hs ? (hs.groundDist || 1.4) : 0.7,
              isPad: false, seed: idx,
            });
          }
          break;
        }

        case 'hover': {
          const hs = hoverStates && hoverStates[idx];
          const ratio = hs ? clamp(hs.thrustRatio || 0, 0, 1.5) : (visuals.garagePreview ? 0.45 : 0.30);
          const spinSpeed = 4.5 + ratio * 9.0 + (boostActive ? 7.0 : 0);
          const pOff = qRotVec(qBase, [0, dp.pivotOffset[1], 0]);
          const qVortex = qMul(qBase, qFromAxisAngle([0, 1, 0], time * spinSpeed + idx * 1.1));
          drawSubMesh(dp.spinMesh, dp.x + pOff[0], dp.y + pOff[1], dp.z + pOff[2], qVortex, { bevel: 0.15 });
          if (!isGhost) {
            hoverEffects.push({
              dp: dp, qBase: qBase, localY: -0.32,
              radius: 0.66, ratio: ratio,
              groundDist: hs ? (hs.groundDist || 1.9) : 0.8,
              isPad: true, seed: idx,
            });
          }
          break;
        }

        case 'mech_leg': {
          const ls = legStates && legStates[idx];
          let thighPitch = 0;
          let kneeBend = 0.14;
          if (ls) {
            const stride = ls.strideOffset !== undefined ? ls.strideOffset : Math.sin(ls.phase || 0) * 0.42;
            thighPitch = clamp(-stride * 1.15, -0.78, 0.78);
            if (ls.grounded === false) {
              thighPitch = -0.34;
              kneeBend = 0.62;
            } else {
              kneeBend = Math.max(0, -thighPitch) * 0.68 + 0.14;
            }
          } else if (visuals.garagePreview) {
            thighPitch = Math.sin(time * 1.8 + idx) * 0.04;
            kneeBend = 0.14 + Math.abs(thighPitch) * 0.5;
          }
          const hipOff = qRotVec(qBase, dp.pivotOffset);
          const hipX = dp.x + hipOff[0], hipY = dp.y + hipOff[1], hipZ = dp.z + hipOff[2];
          const qThigh = qMul(qBase, qFromAxisAngle([1, 0, 0], thighPitch));
          drawSubMesh(dp.yawMesh, hipX, hipY, hipZ, qThigh);
          const kneeDelta = qRotVec(qThigh, [0, -0.44, 0]);
          const qShin = qMul(qThigh, qFromAxisAngle([1, 0, 0], kneeBend));
          drawSubMesh(dp.pitchMesh, hipX + kneeDelta[0], hipY + kneeDelta[1], hipZ + kneeDelta[2], qShin);
          break;
        }

        case 'jet': {
          const isAB = dp.partId === 'afterburner';
          const fanSpeed = 6.0 + jetThrottle * 24.0 + (boostActive ? 18.0 : 0);
          const fp = qRotVec(qBase, dp.pivotOffset);
          const qFan = qMul(qBase, qFromAxisAngle([0, 0, 1], time * fanSpeed + idx));
          drawSubMesh(dp.spinMesh, dp.x + fp[0], dp.y + fp[1], dp.z + fp[2], qFan, { bevel: 0.2 });

          const eff = clamp(jetThrottle + (boostActive ? 0.85 : 0), 0, 1.8);
          if (!isGhost && (eff > 0.04 || visuals.garagePreview)) {
            jetEffects.push({
              dp: dp,
              qBase: qBase,
              isAB: isAB,
              power: visuals.garagePreview ? (isAB ? 0.36 : 0.26) : eff,
              boost: boostActive,
              seed: idx,
            });
          }
          break;
        }

        case 'heli_rotor': {
          const qRot = qMul(qBase, qFromAxisAngle([0, 1, 0], rotorAngle + idx * 0.5));
          const pOff = qRotVec(qBase, dp.pivotOffset);
          drawSubMesh(dp.spinMesh, dp.x + pOff[0], dp.y + pOff[1], dp.z + pOff[2], qRot, { bevel: 0.3 });
          if (!isGhost && rotorRpm > 0.45) {
            rotorDiscEffects.push({
              x: dp.x + pOff[0], y: dp.y + pOff[1], z: dp.z + pOff[2],
              qBase: qBase, radius: 2.55, rpm: rotorRpm,
            });
          }
          break;
        }

        case 'tail_rotor': {
          const pOff = qRotVec(qBase, dp.pivotOffset);
          const qTail = qMul(qBase, qFromAxisAngle([1, 0, 0], rotorAngle * 2.45 + idx));
          drawSubMesh(dp.spinMesh, dp.x + pOff[0], dp.y + pOff[1], dp.z + pOff[2], qTail, { bevel: 0.25 });
          break;
        }

        case 'landing_gear': {
          const ws = wheelStates && wheelStates[idx];
          const comp = ws ? clamp(ws.compression || 0, -0.15, 0.35) * 0.35 : 0;
          const foldAngle = gearRetract * 1.48;
          const qGear = qMul(qBase, qFromAxisAngle([1, 0, 0], foldAngle));
          const pOff = qRotVec(qBase, [0, dp.pivotOffset[1] + comp * (1 - gearRetract), 0]);
          drawSubMesh(dp.spinMesh, dp.x + pOff[0], dp.y + pOff[1], dp.z + pOff[2], qGear, { bevel: 0.4 });
          break;
        }

        case 'turret': {
          const ts = turretStates && turretStates[idx];
          // yawLocal & pitchLocal live in the turret's 6-dir mount frame (qBase)!
          const yawRad = (ts && ts.yawLocal !== undefined) ? ts.yawLocal : 0;
          const defaultPitch = dp.partId === 'mortar' ? -0.46 : 0;
          const pitchRad = (ts && ts.pitchLocal !== undefined) ? ts.pitchLocal : defaultPitch;
          const recoil = ts ? clamp(ts.recoil || 0, 0, 1) : 0;

          const qYaw = qMul(qBase, qFromAxisAngle([0, 1, 0], yawRad));
          if (dp.yawMesh) {
            drawSubMesh(dp.yawMesh, dp.x, dp.y, dp.z, qYaw);
          }

          const pOff = qRotVec(qYaw, dp.pivotOffset);
          const qBarrel = qMul(qBase, qFromEuler(yawRad, pitchRad, 0));
          const recoilVec = recoil > 0.001 ? qRotVec(qBarrel, [0, 0, -recoil * dp.recoilDist]) : [0, 0, 0];
          const bx = dp.x + pOff[0] + recoilVec[0];
          const by = dp.y + pOff[1] + recoilVec[1];
          const bz = dp.z + pOff[2] + recoilVec[2];

          if (dp.pitchMesh) {
            drawSubMesh(dp.pitchMesh, bx, by, bz, qBarrel);
          }
          if (dp.partId === 'minigun' && dp.spinMesh) {
            const barrelSpin = recoil > 0.01 ? (time * 34.0 + idx) : (time * 1.6 + idx);
            const qMini = qMul(qBarrel, qFromAxisAngle([0, 0, 1], barrelSpin));
            drawSubMesh(dp.spinMesh, bx, by, bz, qMini, { bevel: 0.25 });
          }
          break;
        }

        case 'gyro': {
          const qSpin = qMul(qBase, qMul(qFromAxisAngle([0, 1, 0], time * 9.5 + idx), qFromAxisAngle([1, 0, 0], Math.sin(time * 2.5 + idx) * 0.28)));
          drawSubMesh(dp.spinMesh, dp.x, dp.y, dp.z, qSpin, { bevel: 0.2 });
          break;
        }

        case 'shield_gen': {
          const bob = Math.sin(time * 3.8 + idx) * 0.05;
          const pOff = qRotVec(qBase, [0, dp.pivotOffset[1] + bob, 0]);
          const qCrystal = qMul(qBase, qMul(qFromAxisAngle([0, 1, 0], time * 3.2 + idx), qFromAxisAngle([0, 0, 1], 0.35)));
          drawSubMesh(dp.spinMesh, dp.x + pOff[0], dp.y + pOff[1], dp.z + pOff[2], qCrystal, { bevel: 0.1 });
          break;
        }

        default:
          break;
      }
    }

    /* Pass 3: Translucent Armored Canopy Glass */
    if (visuals.glassMesh) {
      renderer.drawMesh(visuals.glassMesh, vehModel, {
        normalMat: vehNormal,
        flash: flash,
        alpha: 0.54 * alpha,
        tint: tint,
        bevel: 0.35,
        unlit: forceUnlit,
        depthWrite: false,
        doubleSided: true,
      });
    }

    /* Pass 4: Additive / Translucent Dynamic VFX (6-Dir Jet Plumes, Hover Rings, Rotor Blur) */
    for (let j = 0; j < jetEffects.length; j++) {
      const je = jetEffects[j];
      const dp = je.dp;
      const flick = 0.88 + 0.12 * Math.sin(time * 52.0 + je.seed * 2.7) + 0.07 * Math.cos(time * 83.0 + je.seed);
      const noz = dp.nozzleOffset || qRotVec(je.qBase, [0, 0, -0.55]);
      const nozW = localToWorld(dp.x + noz[0], dp.y + noz[1], dp.z + noz[2]);
      // Exhaust plume strictly fires along -thrustDirLocal for all 6 directions (including VTOL up/down!)
      const qConeLocal = qMul(je.qBase, qFromAxisAngle([0, 1, 0], Math.PI));
      const qConeW = qMul(quat, qConeLocal);

      // Tightened radius & alpha per QA #21 feedback for crisp high-speed chase-cam visibility
      const baseLen = (je.isAB ? 1.32 : 0.96) * (0.42 + je.power * 0.86) * flick;
      const baseRad = (je.isAB ? 0.26 : 0.21) * (0.78 + je.power * 0.20) * (0.94 + 0.06 * flick);

      const outerCol = je.isAB
        ? (je.boost ? [0.22, 0.58, 1.0] : [0.20, 0.72, 1.0])
        : (je.boost ? [0.24, 0.78, 1.0] : [1.0, 0.44, 0.10]);
      const innerCol = je.isAB
        ? [0.85, 0.98, 1.0]
        : (je.boost ? [0.88, 0.99, 1.0] : [1.0, 0.94, 0.68]);

      renderer.drawCone(nozW[0], nozW[1], nozW[2], baseRad, baseLen, outerCol, {
        quat: qConeW,
        alpha: clamp(0.36 + je.power * 0.22, 0.28, 0.66) * alpha,
        unlit: true,
        bevel: 0,
        depthWrite: false,
        doubleSided: true,
        additive: true,
      });
      renderer.drawCone(nozW[0], nozW[1], nozW[2], baseRad * 0.50, baseLen * 0.64, innerCol, {
        quat: qConeW,
        alpha: clamp(0.55 + je.power * 0.22, 0.42, 0.82) * alpha,
        unlit: true,
        bevel: 0,
        depthWrite: false,
        doubleSided: true,
        additive: true,
      });

      if (je.isAB && je.boost && renderer.ringMesh) {
        const qMach = qMul(qConeW, qFromAxisAngle([1, 0, 0], Math.PI * 0.5));
        const dirNeg = qRotVec(qConeW, [0, 0, 1]);
        for (let mIdx = 1; mIdx <= 2; mIdx++) {
          const dist = baseLen * (0.28 * mIdx);
          const mr = baseRad * (0.64 - mIdx * 0.16);
          const mx = nozW[0] + dirNeg[0] * dist;
          const my = nozW[1] + dirNeg[1] * dist;
          const mz = nozW[2] + dirNeg[2] * dist;
          const mm = mFromQuatTrans(qMach, [mx, my, mz], mr, mr * 0.65, mr);
          renderer.drawMesh(renderer.ringMesh, mm, {
            normalMat: mFromQuat(qMach),
            tint: [0.78, 0.96, 1.0],
            alpha: 0.60 * alpha,
            unlit: true,
            bevel: 0,
            depthWrite: false,
            additive: true,
          });
        }
      }
    }

    if (renderer.ringMesh) {
      for (let h = 0; h < hoverEffects.length; h++) {
        const he = hoverEffects[h];
        const dp = he.dp;
        const pulse = (time * 2.2 + he.seed * 0.37) % 1.0;
        const glowBoost = clamp(0.35 + he.ratio * 0.65 + (boostActive ? 0.3 : 0), 0.25, 1.35);
        const ringCol = he.isPad ? [0.22, 0.80, 1.0] : [0.14, 0.92, 0.98];
        const qRingW = qMul(quat, he.qBase);
        const nRingW = mFromQuat(qRingW);

        const o1 = qRotVec(he.qBase, [0, he.localY - 0.08, 0]);
        const p1 = localToWorld(dp.x + o1[0], dp.y + o1[1], dp.z + o1[2]);
        const r1 = he.radius * (0.86 + Math.sin(time * 9.0 + he.seed) * 0.08);
        const m1 = mFromQuatTrans(qRingW, p1, r1, 0.55, r1);
        renderer.drawMesh(renderer.ringMesh, m1, {
          normalMat: nRingW,
          tint: ringCol,
          alpha: clamp(0.52 * glowBoost, 0.18, 0.82) * alpha,
          unlit: true,
          bevel: 0,
          depthWrite: false,
          additive: true,
        });

        const dropDist = clamp(he.groundDist * 0.45, 0.25, 1.15) * pulse;
        const o2 = qRotVec(he.qBase, [0, he.localY - 0.10 - dropDist, 0]);
        const p2 = localToWorld(dp.x + o2[0], dp.y + o2[1], dp.z + o2[2]);
        const r2 = he.radius * (0.72 + pulse * 0.78);
        const m2 = mFromQuatTrans(qRingW, p2, r2, 0.38, r2);
        renderer.drawMesh(renderer.ringMesh, m2, {
          normalMat: nRingW,
          tint: [0.45, 0.92, 1.0],
          alpha: (1.0 - pulse) * clamp(0.45 * glowBoost, 0.14, 0.72) * alpha,
          unlit: true,
          bevel: 0,
          depthWrite: false,
          additive: true,
        });
      }

      for (let r = 0; r < rotorDiscEffects.length; r++) {
        const rd = rotorDiscEffects[r];
        const rp = localToWorld(rd.x, rd.y, rd.z);
        const qDisc = qMul(quat, rd.qBase);
        const rm = mFromQuatTrans(qDisc, rp, rd.radius, 0.08, rd.radius);
        renderer.drawMesh(renderer.ringMesh, rm, {
          normalMat: mFromQuat(qDisc),
          tint: [0.78, 0.88, 0.98],
          alpha: clamp((rd.rpm - 0.4) * 0.22, 0, 0.20) * alpha,
          unlit: true,
          bevel: 0,
          depthWrite: false,
        });
      }
    }

    /* Pass 5: Translucent Breathing Cyan Energy Shield Shell */
    if (!isGhost && anim.shieldRatio && anim.shieldRatio > 0.005) {
      const sr = clamp(anim.shieldRatio, 0, 1);
      const breath = 1.0 + Math.sin(time * 4.2) * 0.028;
      const baseR = Math.max(visuals.boundingRadius || 2.2, anim.boundingRadius || 0) * 1.12 * breath;
      const scWorld = localToWorld(visuals.centerLocal[0], visuals.centerLocal[1], visuals.centerLocal[2]);

      renderer.drawSphere(scWorld[0], scWorld[1], scWorld[2], [baseR * 1.02, baseR * 0.88, baseR * 1.08], [0.16, 0.86, 1.0], {
        quat: quat,
        alpha: (0.11 + sr * 0.16 + Math.sin(time * 6.0) * 0.025) * alpha,
        unlit: false,
        bevel: 0,
        doubleSided: true,
        depthWrite: false,
        additive: true,
      });

      if (renderer.ringMesh) {
        const qHalo = qMul(quat, qMul(qFromAxisAngle([0, 1, 0], time * 1.8), qFromAxisAngle([1, 0, 0], 0.22)));
        const mHalo = mFromQuatTrans(qHalo, scWorld, baseR * 1.03, 0.45, baseR * 1.03);
        renderer.drawMesh(renderer.ringMesh, mHalo, {
          normalMat: mFromQuat(qHalo),
          tint: [0.38, 0.94, 1.0],
          alpha: (0.24 + sr * 0.30) * alpha,
          unlit: true,
          bevel: 0,
          depthWrite: false,
          additive: true,
        });
      }
    }
  }

  const SUPPORTED_PART_IDS = [
    // armor (6)
    'wood_block', 'carbon_frame', 'steel_block', 'reactive_armor', 'bumper', 'neon_block',
    // shape (5)
    'slope_45', 'slope_inner', 'slope_outer', 'wedge_nose', 'bulletproof_glass',
    // drive (7)
    'offroad_wheel', 'race_wheel', 'monster_wheel', 'tank_tread', 'maglev_wheel', 'hover_pad', 'mech_leg',
    // aero (7)
    'jet_engine', 'afterburner', 'heli_rotor', 'tail_rotor', 'aero_wing', 'tail_fin', 'landing_gear',
    // weapon (9)
    'tank_turret', 'twin_cannon', 'mg', 'minigun', 'sniper', 'rocket_pod', 'plasma', 'flamer', 'mortar',
    // utility (6)
    'core', 'shield_gen', 'gyro', 'cooler', 'fuel_cell', 'repair_module',
  ];

  global.BC_PARTS_MESH = {
    SUPPORTED_PART_IDS: SUPPORTED_PART_IDS,
    addPartGeometry: addPartGeometry,
    buildVehicleVisuals: buildVehicleVisuals,
    buildPartPreviewVisuals: buildPartPreviewVisuals,
    drawVehicleVisuals: drawVehicleVisuals,
  };
})(window);
