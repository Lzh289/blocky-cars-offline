/* Blocky Cars v3.0 — 40 High-Detail Voxel Parts & Animated Multi-Modal Vehicle Renderer */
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

  /* Math helpers delegating to window.BC_MATH with safe fallbacks */
  function rotY90(x, z, rot) {
    if (global.BC_MATH && global.BC_MATH.rotY90) return global.BC_MATH.rotY90(x, z, rot);
    const r = ((rot || 0) % 4 + 4) % 4;
    if (r === 1) return [z, -x];
    if (r === 2) return [-x, -z];
    if (r === 3) return [-z, x];
    return [x, z];
  }

  function rotToDirLocal(rot) {
    if (global.BC_MATH && global.BC_MATH.rotToDirLocal) return global.BC_MATH.rotToDirLocal(rot);
    const r = ((rot || 0) % 4 + 4) % 4;
    if (r === 1) return [1, 0, 0];
    if (r === 2) return [0, 0, -1];
    if (r === 3) return [-1, 0, 0];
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
    m[0] = 1 - (yy + zz); m[1] = xy + wz; m[2] = xz - wy;
    m[4] = xy - wz; m[5] = 1 - (xx + zz); m[6] = yz + wx;
    m[8] = xz + wy; m[9] = yz - wx; m[10] = 1 - (xx + yy);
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

  /* Curated industrial sci-fi accent palette */
  const COL = {
    iron:       [0.12, 0.16, 0.23],
    darkSteel:  [0.21, 0.27, 0.35],
    steel:      [0.36, 0.43, 0.52],
    lightSteel: [0.62, 0.69, 0.78],
    silver:     [0.82, 0.87, 0.92],
    carbon:     [0.10, 0.12, 0.16],
    rubber:     [0.09, 0.10, 0.13],
    rubberDark: [0.05, 0.06, 0.08],
    gold:       [0.95, 0.74, 0.16],
    amber:      [0.98, 0.84, 0.22],
    orange:     [0.98, 0.48, 0.12],
    red:        [0.96, 0.26, 0.30],
    crimson:    [0.78, 0.14, 0.20],
    cyan:       [0.14, 0.86, 0.98],
    iceBlue:    [0.58, 0.90, 1.00],
    electric:   [0.26, 0.62, 1.00],
    plasma:     [0.44, 0.88, 1.00],
    violet:     [0.64, 0.36, 0.98],
    green:      [0.18, 0.88, 0.46],
    emerald:    [0.10, 0.78, 0.42],
    white:      [0.97, 0.98, 1.00],
    skin:       [0.95, 0.76, 0.60],
    visor:      [0.12, 0.82, 0.96],
    glassBlue:  [0.54, 0.84, 0.98],
    woodDark:   [0.44, 0.28, 0.15],
  };

  /* Local block coordinate cursor supporting block origin, rot (0..3), and flip (Y mirror) */
  function makeCursor(mb, ox, oy, oz, rot, flip) {
    const r = ((rot || 0) % 4 + 4) % 4;
    const fl = Boolean(flip);
    const fy = fl ? -1 : 1;
    const swapXZ = (r % 2) === 1;

    function pt(lx, ly, lz) {
      const p = rotY90(lx, lz, r);
      return [ox + p[0], oy + ly * fy, oz + p[1]];
    }

    function mapAxis(ax) {
      if (!swapXZ || ax === 'y') return ax;
      return ax === 'x' ? 'z' : 'x';
    }

    return {
      pt: pt,
      box: function (lx, ly, lz, sx, sy, sz, rgb, emit, uv) {
        const c = pt(lx, ly, lz);
        mb.box(c[0], c[1], c[2], swapXZ ? sz : sx, sy, swapXZ ? sx : sz, rgb, emit || 0, uv);
      },
      cyl: function (lx, ly, lz, radius, length, segs, axis, rgb, emit) {
        const c = pt(lx, ly, lz);
        mb.cylinder(c[0], c[1], c[2], radius, length, segs || 10, mapAxis(axis || 'y'), rgb, emit || 0);
      },
      torus: function (lx, ly, lz, radius, tubeR, segs, axis, rgb, emit) {
        const c = pt(lx, ly, lz);
        mb.torusRing(c[0], c[1], c[2], radius, tubeR, segs || 16, mapAxis(axis || 'y'), rgb, emit === undefined ? 0.85 : emit);
      },
      slope: function (lx, ly, lz, sx, sy, sz, rgb, subRot, subFlip, emit) {
        const c = pt(lx, ly, lz);
        const totalRot = (r + (subRot || 0)) % 4;
        const totalFlip = fl !== Boolean(subFlip);
        mb.slope(c[0], c[1], c[2], sx, sy, sz, rgb, totalRot, totalFlip, emit || 0);
      },
      slopeInner: function (lx, ly, lz, sx, sy, sz, rgb, subRot, subFlip) {
        const c = pt(lx, ly, lz);
        const totalRot = (r + (subRot || 0)) % 4;
        const totalFlip = fl !== Boolean(subFlip);
        mb.slopeInner(c[0], c[1], c[2], sx, sy, sz, rgb, totalRot, totalFlip);
      },
      slopeOuter: function (lx, ly, lz, sx, sy, sz, rgb, subRot, subFlip) {
        const c = pt(lx, ly, lz);
        const totalRot = (r + (subRot || 0)) % 4;
        const totalFlip = fl !== Boolean(subFlip);
        mb.slopeOuter(c[0], c[1], c[2], sx, sy, sz, rgb, totalRot, totalFlip);
      },
      wedgeNose: function (lx, ly, lz, sx, sy, sz, rgb, subRot, subFlip) {
        const c = pt(lx, ly, lz);
        const totalRot = (r + (subRot || 0)) % 4;
        const totalFlip = fl !== Boolean(subFlip);
        mb.wedgeNose(c[0], c[1], c[2], sx, sy, sz, rgb, totalRot, totalFlip);
      },
    };
  }

  /* =========================================================================
   *  STATIC PART GEOMETRY BUILDERS (Armor, Shape, Aero Fixed, Utility Fixed)
   * ========================================================================= */

  function buildStaticPart(mb, glassMb, partId, x, y, z, rot, flip, rgb) {
    const c = makeCursor(mb, x, y, z, rot, flip);
    const gc = glassMb ? makeCursor(glassMb, x, y, z, rot, flip) : null;
    const dark = shadeRgb(rgb, 0.58);
    const mid = shadeRgb(rgb, 0.80);
    const hi = shadeRgb(rgb, 1.15);

    switch (partId) {
      /* ---------------- 1. ARMOR (6 parts) ---------------- */
      case 'wood_block':
        c.box(0, 0, 0, 0.98, 0.98, 0.98, rgb);
        // Wood grain planks & cross-battens + corner metal brackets
        c.box(0, 0.24, 0, 1.00, 0.08, 1.00, dark);
        c.box(0, -0.24, 0, 1.00, 0.08, 1.00, dark);
        c.box(0, 0, 0, 0.10, 1.00, 1.00, shadeRgb(rgb, 0.72));
        c.box(0, 0, 0, 1.00, 1.00, 0.10, shadeRgb(rgb, 0.72));
        // Corner nails/brackets
        [[-0.43, -0.43], [0.43, -0.43], [-0.43, 0.43], [0.43, 0.43]].forEach(function (p) {
          c.box(p[0], 0.45, p[1], 0.14, 0.11, 0.14, COL.darkSteel);
          c.box(p[0], -0.45, p[1], 0.14, 0.11, 0.14, COL.darkSteel);
        });
        return true;

      case 'carbon_frame':
        // Lightweight carbon truss cube with recessed painted honeycomb core
        c.box(0, 0, 0, 0.76, 0.76, 0.76, mid);
        c.box(0, 0, 0, 0.84, 0.22, 0.84, rgb);
        c.box(0, 0, 0, 0.22, 0.84, 0.84, rgb);
        c.box(0, 0, 0, 0.84, 0.84, 0.22, rgb);
        // 12 outer carbon struts
        [[-0.43, -0.43], [0.43, -0.43], [-0.43, 0.43], [0.43, 0.43]].forEach(function (p) {
          c.box(p[0], 0, p[1], 0.14, 0.98, 0.14, COL.carbon);
          c.box(0, p[0], p[1], 0.98, 0.14, 0.14, COL.carbon);
          c.box(p[0], p[1], 0, 0.14, 0.14, 0.98, COL.carbon);
        });
        // Titanium corner nodes
        [[-0.44, 0.44], [0.44, 0.44], [-0.44, -0.44], [0.44, -0.44]].forEach(function (p) {
          c.box(p[0], 0.44, p[1], 0.16, 0.16, 0.16, COL.lightSteel);
          c.box(p[0], -0.44, p[1], 0.16, 0.16, 0.16, COL.lightSteel);
        });
        return true;

      case 'steel_block':
        c.box(0, 0, 0, 0.98, 0.98, 0.98, rgb);
        // Recessed seam plate on top & sides + 4 corner steel rivets
        c.box(0, 0.46, 0, 0.78, 0.08, 0.78, hi);
        c.box(0, 0, 0.46, 0.76, 0.76, 0.08, mid);
        c.box(0, 0, -0.46, 0.76, 0.76, 0.08, mid);
        c.box(0.46, 0, 0, 0.08, 0.76, 0.76, mid);
        c.box(-0.46, 0, 0, 0.08, 0.76, 0.76, mid);
        [[-0.32, -0.32], [0.32, -0.32], [-0.32, 0.32], [0.32, 0.32]].forEach(function (p) {
          c.box(p[0], 0.50, p[1], 0.09, 0.04, 0.09, COL.silver);
        });
        return true;

      case 'reactive_armor':
        // Heavy composite core + bolted ERA explosive reactive armor bricks + hazard band
        c.box(0, 0, 0, 0.94, 0.94, 0.94, dark);
        // Four side ERA layered reactive tiles
        c.box(0, 0.18, 0.49, 0.86, 0.36, 0.10, rgb);
        c.box(0, -0.22, 0.49, 0.86, 0.34, 0.10, mid);
        c.box(0, 0.18, -0.49, 0.86, 0.36, 0.10, rgb);
        c.box(0, -0.22, -0.49, 0.86, 0.34, 0.10, mid);
        c.box(0.49, 0.18, 0, 0.10, 0.36, 0.86, rgb);
        c.box(0.49, -0.22, 0, 0.10, 0.34, 0.86, mid);
        c.box(-0.49, 0.18, 0, 0.10, 0.36, 0.86, rgb);
        c.box(-0.49, -0.22, 0, 0.10, 0.34, 0.86, mid);
        // Top reinforced hatch plate & hazard accent bolts
        c.box(0, 0.48, 0, 0.82, 0.10, 0.82, hi);
        c.box(0, 0.0, 0, 1.02, 0.09, 1.02, COL.iron);
        [[-0.30, -0.30], [0.30, -0.30], [-0.30, 0.30], [0.30, 0.30]].forEach(function (p) {
          c.box(p[0], 0.53, p[1], 0.12, 0.05, 0.12, COL.gold);
        });
        return true;

      case 'bumper':
        // Heavy front (+Z) ramming steel bullbar with yellow/black chevron hazard stripes & fog lights
        c.box(0, 0, -0.16, 0.96, 0.82, 0.64, dark);
        c.box(0, -0.02, 0.24, 1.04, 0.68, 0.44, COL.darkSteel);
        // Reinforced front steel crash beam
        c.box(0, -0.06, 0.48, 1.06, 0.44, 0.20, rgb);
        // Alternating yellow-black hazard warning blocks across front
        c.box(-0.34, -0.06, 0.58, 0.16, 0.24, 0.06, COL.amber, 0.18);
        c.box(-0.17, -0.06, 0.58, 0.16, 0.24, 0.06, COL.iron);
        c.box(0.00,  -0.06, 0.58, 0.16, 0.24, 0.06, COL.amber, 0.18);
        c.box(0.17,  -0.06, 0.58, 0.16, 0.24, 0.06, COL.iron);
        c.box(0.34,  -0.06, 0.58, 0.16, 0.24, 0.06, COL.amber, 0.18);
        // Twin bullbar ram guards & glowing headlights
        c.box(-0.32, 0.26, 0.42, 0.14, 0.30, 0.24, COL.lightSteel);
        c.box(0.32,  0.26, 0.42, 0.14, 0.30, 0.24, COL.lightSteel);
        c.box(-0.38, 0.24, 0.52, 0.14, 0.12, 0.06, COL.iceBlue, 0.85);
        c.box(0.38,  0.24, 0.52, 0.14, 0.12, 0.06, COL.iceBlue, 0.85);
        // Bottom skid plate slope
        c.slope(0, -0.34, 0.34, 0.94, 0.24, 0.38, COL.steel, 0, true);
        return true;

      case 'neon_block':
        // High-luminance glowing neon core framed by dark obsidian rail housing
        c.box(0, 0, 0, 0.86, 0.86, 0.86, rgb, 0.96);
        // Glowing outer energy strip bands
        c.box(0, 0, 0, 0.98, 0.24, 0.68, hi, 0.98);
        c.box(0, 0, 0, 0.68, 0.24, 0.98, hi, 0.98);
        c.box(0, 0, 0, 0.68, 0.98, 0.24, hi, 0.98);
        // Sleek dark corner rails
        [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]].forEach(function (p) {
          c.box(p[0], 0, p[1], 0.12, 0.98, 0.12, COL.carbon);
          c.box(0, p[0], p[1], 0.98, 0.12, 0.12, COL.carbon);
          c.box(p[0], p[1], 0, 0.12, 0.12, 0.98, COL.carbon);
        });
        return true;

      /* ---------------- 2. SHAPE (5 parts) ---------------- */
      case 'slope_45':
        c.slope(0, 0, 0, 0.98, 0.98, 0.98, rgb, 0, false);
        // Subtle recessed rear/bottom armor rib
        c.box(0, -0.45, -0.36, 0.82, 0.10, 0.22, dark);
        return true;

      case 'slope_inner':
        c.slopeInner(0, 0, 0, 0.98, 0.98, 0.98, rgb, 0, false);
        return true;

      case 'slope_outer':
        c.slopeOuter(0, 0, 0, 0.98, 0.98, 0.98, rgb, 0, false);
        return true;

      case 'wedge_nose':
        c.wedgeNose(0, 0, 0, 0.98, 0.98, 1.02, rgb, 0, false);
        // Aerodynamic dorsal racing stripe & pitot nose probe accent
        c.box(0, -0.36, 0.48, 0.14, 0.12, 0.14, COL.lightSteel);
        c.box(0, -0.45, -0.10, 0.64, 0.10, 0.72, dark);
        return true;

      case 'bulletproof_glass':
        // Reinforced metallic frame in opaque hullMesh
        c.box(0, -0.44, 0, 0.98, 0.12, 0.98, COL.darkSteel);
        c.box(0, 0.44, 0, 0.98, 0.10, 0.98, COL.darkSteel);
        [[-0.44, -0.44], [0.44, -0.44], [-0.44, 0.44], [0.44, 0.44]].forEach(function (p) {
          c.box(p[0], 0, p[1], 0.11, 0.96, 0.11, COL.steel);
        });
        // Translucent armored blue-tinted canopy batched separately into glassMesh!
        if (gc) {
          gc.box(0, 0, 0, 0.88, 0.84, 0.88, COL.glassBlue, 0.22);
        } else {
          // Single-block preview fallback
          c.box(0, 0, 0, 0.88, 0.84, 0.88, COL.glassBlue, 0.25);
        }
        return true;

      /* ---------------- 4. AERO STATIC (2 parts) ---------------- */
      case 'aero_wing':
        // High-aspect swept airfoil wing (spans ±X = 2.6m) with aileron seam, pylon & nav lights
        c.box(0, 0, 0.04, 2.56, 0.16, 0.72, rgb);
        // Streamlined leading-edge bevel (+Z)
        c.slope(0, 0, 0.50, 2.48, 0.16, 0.22, hi, 0, false);
        // Tapered trailing-edge control surface / aileron (-Z)
        c.box(0, -0.01, -0.40, 2.44, 0.10, 0.20, dark);
        c.box(-0.75, 0.02, -0.34, 0.84, 0.12, 0.18, mid);
        c.box(0.75,  0.02, -0.34, 0.84, 0.12, 0.18, mid);
        // Root mounting spar & underwing hardpoint pylon
        c.box(0, -0.02, 0.02, 0.56, 0.24, 0.86, COL.darkSteel);
        c.box(0, -0.14, 0.06, 0.12, 0.16, 0.52, COL.steel);
        // Wingtip winglets + aviation red (left +X? port=left=red, starboard=right=green!) nav lights
        c.box(1.30, 0.09, -0.02, 0.08, 0.28, 0.62, hi);
        c.box(-1.30, 0.09, -0.02, 0.08, 0.28, 0.62, hi);
        c.box(1.32, 0.04, 0.28, 0.10, 0.10, 0.14, COL.red, 0.95);
        c.box(-1.32, 0.04, 0.28, 0.10, 0.10, 0.14, COL.green, 0.95);
        return true;

      case 'tail_fin':
        // Swept fighter vertical stabilizer (1.72m tall) + rudder + horizontal root stubs + top beacon
        c.box(0, -0.38, 0, 0.54, 0.22, 0.94, COL.darkSteel);
        // Horizontal tailplane root fins
        c.box(0, -0.30, -0.08, 1.32, 0.12, 0.56, mid);
        // Main swept vertical fin (tiered trapezoidal silhouette)
        c.box(0, 0.04, -0.12, 0.16, 0.72, 0.72, rgb);
        c.slope(0, 0.04, 0.36, 0.16, 0.72, 0.28, rgb, 0, false);
        c.box(0, 0.68, -0.22, 0.14, 0.64, 0.52, hi);
        c.slope(0, 0.68, 0.16, 0.14, 0.64, 0.26, hi, 0, false);
        // Articulated rudder strip (-Z)
        c.box(0, 0.36, -0.48, 0.12, 1.18, 0.16, dark);
        // Aviation anti-collision red top strobe light
        c.box(0, 1.05, -0.26, 0.16, 0.14, 0.24, COL.red, 0.95);
        return true;

      /* ---------------- 6. UTILITY STATIC (4 parts) ---------------- */
      case 'core':
        // Armored hero cockpit tub with integrated voxel pilot, roll cage & glass windshield
        // Armored floor pan & side tubs
        c.box(0, -0.38, 0, 0.98, 0.24, 0.98, rgb);
        c.box(0, 0.04, -0.40, 0.96, 0.76, 0.20, dark);
        c.box(0.42, -0.06, 0, 0.16, 0.44, 0.90, rgb);
        c.box(-0.42, -0.06, 0, 0.16, 0.44, 0.90, rgb);
        // Dashboard & glowing holographic HUD display
        c.box(0, -0.04, 0.40, 0.88, 0.46, 0.18, COL.iron);
        c.box(0, 0.10, 0.30, 0.54, 0.16, 0.08, COL.cyan, 0.92);
        c.box(-0.24, 0.04, 0.49, 0.18, 0.10, 0.06, COL.amber, 0.85);
        c.box(0.24,  0.04, 0.49, 0.18, 0.10, 0.06, COL.amber, 0.85);
        // Heavy roll cage bars
        c.box(0.42, 0.32, -0.38, 0.10, 0.56, 0.10, COL.darkSteel);
        c.box(-0.42, 0.32, -0.38, 0.10, 0.56, 0.10, COL.darkSteel);
        c.box(0, 0.56, -0.38, 0.94, 0.10, 0.10, COL.darkSteel);
        c.box(0.42, 0.38, 0.02, 0.09, 0.09, 0.74, COL.steel);
        c.box(-0.42, 0.38, 0.02, 0.09, 0.09, 0.74, COL.steel);
        // Cute blocky voxel pilot inside cockpit!
        c.box(0, -0.04, -0.10, 0.44, 0.40, 0.30, COL.darkSteel); // flight suit torso
        c.box(0, 0.02, 0.06, 0.28, 0.22, 0.06, COL.orange);      // harness vest
        c.box(0, 0.30, -0.08, 0.36, 0.34, 0.34, COL.white);      // pilot helmet
        c.box(0, 0.32, 0.10, 0.30, 0.14, 0.06, COL.visor, 0.75); // glowing visor goggles
        c.box(0, 0.18, 0.08, 0.22, 0.08, 0.06, COL.skin);        // chin
        // Translucent front armored windshield in glassMesh
        if (gc) {
          gc.slope(0, 0.28, 0.32, 0.82, 0.38, 0.30, COL.glassBlue, 0, false, 0.22);
        } else {
          c.slope(0, 0.28, 0.32, 0.82, 0.38, 0.30, COL.glassBlue, 0, false, 0.25);
        }
        return true;

      case 'cooler':
        // Cryogenic liquid nitrogen cooling module: frosted glowing blue canisters + stacked heatsink fins
        c.box(0, -0.38, 0, 0.94, 0.22, 0.94, COL.darkSteel);
        c.box(0, 0.38, 0, 0.90, 0.18, 0.90, rgb);
        // Stacked silver aluminum radiator fins
        for (let fy = -0.22; fy <= 0.24; fy += 0.115) {
          c.box(0, fy, 0, 0.94, 0.045, 0.94, COL.lightSteel);
        }
        // Twin glowing liquid-nitrogen core cylinders
        c.cyl(-0.22, 0, 0, 0.20, 0.86, 10, 'y', COL.iceBlue, 0.85);
        c.cyl(0.22,  0, 0, 0.20, 0.86, 10, 'y', COL.cyan, 0.85);
        // Top cryo exhaust fan ring
        c.torus(0, 0.48, 0, 0.28, 0.055, 14, 'y', COL.iceBlue, 0.75);
        return true;

      case 'fuel_cell':
        // High-energy triple-chamber glowing green/teal fuel battery pack
        c.box(0, -0.40, 0, 0.96, 0.18, 0.96, COL.iron);
        c.box(0, 0.40, 0, 0.96, 0.18, 0.96, rgb);
        // Protective side busbars
        c.box(-0.44, 0, 0, 0.10, 0.76, 0.78, COL.darkSteel);
        c.box(0.44,  0, 0, 0.10, 0.76, 0.78, COL.darkSteel);
        // 3 vertical energy cells glowing emerald-green
        [-0.28, 0, 0.28].forEach(function (oz) {
          c.cyl(-0.18, 0, oz, 0.13, 0.74, 10, 'y', COL.green, 0.90);
          c.cyl(0.18,  0, oz, 0.13, 0.74, 10, 'y', COL.green, 0.90);
        });
        // Center charge-level bar indicator on front/back
        c.box(0, 0.14, 0.46, 0.56, 0.10, 0.08, COL.cyan, 0.92);
        c.box(0, -0.06, 0.46, 0.56, 0.10, 0.08, COL.green, 0.92);
        c.box(0, -0.24, 0.46, 0.56, 0.10, 0.08, COL.amber, 0.80);
        return true;

      case 'repair_module':
        // Field engineering repair unit: clean armored housing + glowing emerald medical/repair crosses + welder arm
        c.box(0, 0, 0, 0.94, 0.92, 0.94, rgb);
        c.box(0, -0.40, 0, 1.00, 0.18, 1.00, COL.darkSteel);
        // Glowing emerald crosses on top, front, back, left, right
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
        // Compact folded welding emitter node
        c.box(0.28, 0.56, -0.26, 0.14, 0.18, 0.14, COL.lightSteel);
        c.box(0.28, 0.64, -0.14, 0.10, 0.08, 0.24, COL.cyan, 0.80);
        return true;

      default:
        return false;
    }
  }

  /* =========================================================================
   *  DYNAMIC PART SUB-MESH BUILDERS (Drive, Aero Dynamic, 9 Weapons, Utility)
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

  /* Build wheel/drive/aero/turret sub-builders into provided MeshBuilders (centered at each part's local pivot) */
  function populateDynamicBuilders(partId, rgb, rot, flip, builders) {
    const mount = builders.mount;
    const spin = builders.spin;
    const yaw = builders.yaw;
    const pitch = builders.pitch;

    const dark = shadeRgb(rgb, 0.56);
    const mid = shadeRgb(rgb, 0.82);
    const hi = shadeRgb(rgb, 1.16);

    // Cursor for mount mesh (centered at block origin 0,0,0, baked with rot & flip)
    const mc = makeCursor(mount, 0, 0, 0, rot, flip);
    // Spin/yaw/pitch meshes are always built in canonical +Z forward local pivot space!
    const sc = spin ? makeCursor(spin, 0, 0, 0, 0, false) : null;
    const yc = yaw ? makeCursor(yaw, 0, 0, 0, 0, false) : null;
    const pc = pitch ? makeCursor(pitch, 0, 0, 0, 0, false) : null;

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
        // Suspension strut + wishbone arm
        mc.box(0, 0.34, 0, 0.56, 0.24, 0.44, COL.darkSteel);
        mc.cyl(0, 0.22, 0, 0.10, 0.36, 8, 'y', COL.amber); // coil spring
        mc.box(0, 0.08, 0, 0.72, 0.10, 0.16, COL.steel);   // axle housing
        // Spinning knobby offroad tire + colored rim + lug nuts + red brake hub
        sc.cyl(0, 0, 0, 0.48, 0.54, 12, 'x', COL.rubber);
        sc.cyl(0, 0, 0, 0.30, 0.58, 10, 'x', COL.lightSteel);
        sc.cyl(0, 0, 0, 0.17, 0.62, 8,  'x', rgb);
        sc.cyl(0, 0, 0, 0.08, 0.65, 8,  'x', COL.red);
        // 8 protruding rubber tread lugs around perimeter for crisp visible spin!
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          sc.box(0, Math.cos(a) * 0.48, Math.sin(a) * 0.48, 0.52, 0.10, 0.10, COL.rubberDark);
        }
        // Crossed rim spokes so wheel spin reads instantly
        sc.box(0, 0, 0, 0.61, 0.46, 0.09, rgb);
        sc.box(0, 0, 0, 0.61, 0.09, 0.46, rgb);
        meta.pivotOffset = [0, -0.05, 0];
        return meta;
      }

      case 'race_wheel': {
        // Low-profile carbon wishbone + gold race damper
        mc.box(0, 0.36, 0, 0.64, 0.18, 0.40, COL.carbon);
        mc.cyl(0, 0.24, 0, 0.08, 0.28, 8, 'y', COL.gold);
        // Wide slick racing tire + fluorescent/gold sidewall rings + 5-spoke rim + red brake caliper
        sc.cyl(0, 0, 0, 0.45, 0.68, 14, 'x', COL.rubberDark);
        sc.torus(0.32, 0, 0, 0.35, 0.038, 14, 'x', COL.amber, 0.45);
        sc.torus(-0.32, 0, 0, 0.35, 0.038, 14, 'x', COL.amber, 0.45);
        sc.cyl(0, 0, 0, 0.29, 0.70, 12, 'x', COL.iron);
        sc.cyl(0, 0, 0, 0.12, 0.74, 8,  'x', COL.red, 0.25);
        // Crisp star spokes
        sc.box(0, 0, 0, 0.72, 0.52, 0.08, rgb);
        sc.box(0, 0, 0, 0.72, 0.08, 0.52, rgb);
        meta.pivotOffset = [0, -0.04, 0];
        return meta;
      }

      case 'monster_wheel': {
        // Heavy lifted twin-shock axle bridge
        mc.box(0, 0.36, 0, 0.66, 0.26, 0.52, COL.darkSteel);
        mc.cyl(-0.18, 0.16, 0, 0.09, 0.52, 8, 'y', COL.orange);
        mc.cyl(0.18,  0.16, 0, 0.09, 0.52, 8, 'y', COL.orange);
        // Massive monster truck tire (r = 0.72, width = 0.74) + deep lugs + beadlock rim
        sc.cyl(0, 0, 0, 0.70, 0.74, 14, 'x', COL.rubber);
        sc.cyl(0, 0, 0, 0.40, 0.78, 12, 'x', COL.steel);
        sc.cyl(0, 0, 0, 0.26, 0.82, 10, 'x', rgb);
        sc.cyl(0, 0, 0, 0.13, 0.86, 8,  'x', COL.gold);
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          sc.box(0, Math.cos(a) * 0.71, Math.sin(a) * 0.71, 0.72, 0.14, 0.14, COL.rubberDark);
        }
        sc.box(0, 0, 0, 0.80, 0.68, 0.12, rgb);
        sc.box(0, 0, 0, 0.80, 0.12, 0.68, rgb);
        meta.pivotOffset = [0, -0.14, 0];
        return meta;
      }

      case 'tank_tread': {
        // Heavy armored side skirt + upper mudguards + tread belt housing
        mc.box(0, 0.32, 0, 0.94, 0.24, 1.06, rgb);
        mc.box(0, 0.42, 0, 0.84, 0.08, 0.98, hi);
        mc.box(0, -0.06, 0, 0.84, 0.68, 1.08, COL.rubberDark);
        // Angled front & rear track belt plates
        mc.box(0, -0.40, 0, 0.88, 0.12, 0.94, COL.iron);
        mc.box(0, 0.16, 0, 0.88, 0.10, 1.06, COL.darkSteel);
        // Grouser cleats along track bottom
        [-0.36, -0.12, 0.12, 0.36].forEach(function (gz) {
          mc.box(0, -0.46, gz, 0.90, 0.06, 0.09, COL.steel);
        });
        // Individual toothed roadwheel (drawn at 3 axle stations in drawVehicleVisuals!)
        sc.cyl(0, 0, 0, 0.22, 0.90, 10, 'x', COL.steel);
        sc.cyl(0, 0, 0, 0.12, 0.94, 8,  'x', rgb);
        sc.box(0, 0, 0, 0.92, 0.38, 0.07, COL.lightSteel);
        sc.box(0, 0, 0, 0.92, 0.07, 0.38, COL.lightSteel);
        meta.pivotOffset = [0, -0.12, 0];
        return meta;
      }

      case 'maglev_wheel': {
        // Armored magnetic shroud arch + electromagnetic induction coils + cooling fins
        mc.box(0, 0.34, 0, 0.72, 0.26, 0.84, rgb);
        mc.box(0, 0.12, 0.38, 0.68, 0.48, 0.16, COL.darkSteel);
        mc.box(0, 0.12, -0.38, 0.68, 0.48, 0.16, COL.darkSteel);
        mc.box(0.32, 0.08, 0, 0.12, 0.56, 0.76, mid);
        mc.box(-0.32, 0.08, 0, 0.12, 0.56, 0.76, mid);
        // Side glowing cyan coil strips
        mc.box(0.39, 0.20, 0, 0.05, 0.12, 0.58, COL.cyan, 0.92);
        mc.box(-0.39, 0.20, 0, 0.05, 0.12, 0.58, COL.cyan, 0.92);
        // Spinning internal glowing cyan maglev flywheel ring!
        sc.torus(0, 0, 0, 0.36, 0.075, 16, 'x', COL.cyan, 0.95);
        sc.cyl(0, 0, 0, 0.16, 0.46, 10, 'x', COL.iron);
        sc.box(0, 0, 0, 0.10, 0.64, 0.10, COL.iceBlue, 0.90);
        sc.box(0, 0, 0, 0.10, 0.10, 0.64, COL.iceBlue, 0.90);
        meta.pivotOffset = [0, -0.12, 0];
        return meta;
      }

      case 'hover_pad': {
        // Octagonal armored anti-gravity thruster pad + 4 attitude vents + top cooling grill
        mc.cyl(0, 0.12, 0, 0.56, 0.36, 8, 'y', rgb);
        mc.cyl(0, 0.30, 0, 0.42, 0.14, 8, 'y', COL.darkSteel);
        mc.cyl(0, -0.06, 0, 0.50, 0.18, 8, 'y', COL.iron);
        // 4 corner vector exhaust louvers
        [[-0.36, -0.36], [0.36, -0.36], [-0.36, 0.36], [0.36, 0.36]].forEach(function (p) {
          mc.box(p[0], 0.16, p[1], 0.18, 0.24, 0.18, COL.steel);
          mc.box(p[0], 0.29, p[1], 0.12, 0.05, 0.12, COL.cyan, 0.85);
        });
        // Spinning recessed anti-gravity vortex ring under the pad
        sc.torus(0, 0, 0, 0.38, 0.068, 16, 'y', COL.cyan, 0.96);
        sc.torus(0, -0.04, 0, 0.20, 0.055, 12, 'y', COL.electric, 0.96);
        sc.box(0, 0, 0, 0.72, 0.06, 0.09, COL.iceBlue, 0.92);
        sc.box(0, 0, 0, 0.09, 0.06, 0.72, COL.iceBlue, 0.92);
        meta.pivotOffset = [0, -0.16, 0];
        return meta;
      }

      case 'mech_leg': {
        // Hip ball-socket armor mounted on chassis
        mc.box(0, 0.36, 0, 0.68, 0.28, 0.68, COL.darkSteel);
        mc.cyl(0, 0.18, 0, 0.22, 0.56, 10, 'x', COL.steel);
        // Upper thigh segment (yawMesh, pivot at hip [0, +0.18, 0], knee at [0, -0.44, 0])
        yc.box(0, -0.20, 0.02, 0.42, 0.48, 0.44, rgb);
        yc.box(0, -0.18, 0.24, 0.28, 0.36, 0.10, hi);
        yc.cyl(0.24, -0.22, -0.06, 0.065, 0.40, 8, 'y', COL.gold); // hydraulic piston
        yc.cyl(-0.24, -0.22, -0.06, 0.065, 0.40, 8, 'y', COL.gold);
        yc.cyl(0, -0.44, 0, 0.18, 0.48, 10, 'x', COL.iron);        // knee joint drum
        // Lower shin & heavy dual-claw mech foot (pitchMesh, pivot at knee [0, 0, 0])
        pc.box(0, -0.26, -0.04, 0.36, 0.52, 0.38, mid);
        pc.box(0, -0.20, 0.16, 0.26, 0.40, 0.12, COL.darkSteel);   // shin guard
        pc.box(0, -0.56, 0.06, 0.62, 0.22, 0.78, COL.iron);        // main armored foot
        // Dual armored front toes + rear stabilizer heel + hazard toe light
        pc.box(-0.18, -0.58, 0.46, 0.22, 0.16, 0.24, COL.steel);
        pc.box(0.18,  -0.58, 0.46, 0.22, 0.16, 0.24, COL.steel);
        pc.box(0, -0.58, -0.36, 0.36, 0.16, 0.22, COL.steel);
        pc.box(0, -0.46, 0.44, 0.34, 0.08, 0.08, COL.amber, 0.85);
        meta.pivotOffset = [0, 0.18, 0];
        return meta;
      }

      /* ---------------- 4. AERO DYNAMIC (5 parts) ---------------- */
      case 'jet_engine': {
        // Turbojet pod: intake at +Z, thruster nozzle at -Z, thrust toward +Z
        mc.cyl(0, 0, 0.04, 0.42, 0.86, 12, 'z', rgb);
        mc.box(0, 0.34, 0.02, 0.32, 0.22, 0.72, COL.darkSteel);    // top mounting pylon
        mc.box(0, -0.34, 0.02, 0.32, 0.22, 0.72, COL.darkSteel);
        // Silver front intake lip + central inlet cone (+Z)
        mc.torus(0, 0, 0.46, 0.38, 0.055, 14, 'z', COL.silver, 0.08);
        mc.cyl(0, 0, 0.44, 0.13, 0.20, 8, 'z', COL.lightSteel);
        // Dark titanium converging exhaust nozzle (-Z) + glowing inner burner ring
        mc.cyl(0, 0, -0.46, 0.33, 0.22, 12, 'z', COL.iron);
        mc.torus(0, 0, -0.53, 0.25, 0.05, 12, 'z', COL.orange, 0.92);
        // Spinning front intake turbine fan blades
        sc.cyl(0, 0, 0, 0.12, 0.14, 8, 'z', COL.silver);
        sc.box(0, 0, 0, 0.66, 0.09, 0.05, COL.lightSteel);
        sc.box(0, 0, 0, 0.09, 0.66, 0.05, COL.lightSteel);
        meta.pivotOffset = [0, 0, 0.36];
        const np = rotY90(0, -0.56, rot);
        meta.nozzleOffset = [np[0], 0, np[1]];
        meta.thrustDirLocal = rotToDirLocal(rot);
        return meta;
      }

      case 'afterburner': {
        // Military stealth vectoring afterburner turbofan (longer, sharper, electric blue burner)
        mc.cyl(0, 0, 0.04, 0.46, 0.94, 10, 'z', rgb);
        mc.box(0, 0, 0.04, 0.88, 0.24, 0.82, mid);                 // side fairing strakes
        mc.box(0, 0.38, 0.06, 0.36, 0.22, 0.78, COL.darkSteel);
        // Twin side fuel feed conduits
        mc.cyl(-0.46, 0.12, 0, 0.065, 0.78, 8, 'z', COL.gold);
        mc.cyl(0.46,  0.12, 0, 0.065, 0.78, 8, 'z', COL.gold);
        // Front intake shroud (+Z)
        mc.torus(0, 0, 0.50, 0.42, 0.06, 14, 'z', COL.lightSteel, 0.1);
        // Multi-petal vectoring titanium turkey-feather nozzle (-Z)
        mc.cyl(0, 0, -0.50, 0.39, 0.26, 10, 'z', COL.darkSteel);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          mc.box(Math.cos(a) * 0.35, Math.sin(a) * 0.35, -0.54, 0.13, 0.13, 0.28, COL.iron);
        }
        // Electric cyan afterburner flameholder ring
        mc.torus(0, 0, -0.60, 0.29, 0.055, 14, 'z', COL.cyan, 0.98);
        // Spinning 6-blade turbofan
        sc.cyl(0, 0, 0, 0.14, 0.16, 8, 'z', COL.cyan, 0.55);
        sc.box(0, 0, 0, 0.74, 0.09, 0.05, COL.silver);
        sc.box(0, 0, 0, 0.09, 0.74, 0.05, COL.silver);
        sc.box(0, 0, 0, 0.52, 0.52, 0.04, COL.lightSteel);
        meta.pivotOffset = [0, 0, 0.40];
        const np = rotY90(0, -0.64, rot);
        meta.nozzleOffset = [np[0], 0, np[1]];
        meta.thrustDirLocal = rotToDirLocal(rot);
        return meta;
      }

      case 'heli_rotor': {
        // Heavy gearbox housing + tall titanium rotor mast + swashplate linkage
        mc.box(0, -0.26, 0, 0.78, 0.46, 0.84, rgb);
        mc.box(0, -0.18, 0.44, 0.46, 0.24, 0.12, COL.iron);        // air intake grill
        mc.cyl(0, 0.24, 0, 0.14, 0.68, 10, 'y', COL.steel);        // main mast
        mc.cyl(0, 0.34, 0, 0.28, 0.10, 10, 'y', COL.darkSteel);    // swashplate
        // Large 4-blade helicopter main rotor (5.4m wingspan!) with yellow warning tips
        sc.cyl(0, 0.04, 0, 0.24, 0.20, 10, 'y', COL.darkSteel);
        sc.cyl(0, 0.16, 0, 0.14, 0.10, 8,  'y', COL.gold);
        // X-axis pair of blades
        sc.box(0, 0, 0, 5.40, 0.06, 0.24, COL.iron);
        sc.box(0, 0.02, -0.08, 4.60, 0.04, 0.08, rgb);
        sc.box(2.50, 0.01, 0, 0.42, 0.07, 0.25, COL.amber, 0.55);
        sc.box(-2.50, 0.01, 0, 0.42, 0.07, 0.25, COL.amber, 0.55);
        // Z-axis pair of blades
        sc.box(0, 0, 0, 0.24, 0.06, 5.40, COL.iron);
        sc.box(0.08, 0.02, 0, 0.08, 0.04, 4.60, rgb);
        sc.box(0, 0.01, 2.50, 0.25, 0.07, 0.42, COL.amber, 0.55);
        sc.box(0, 0.01, -2.50, 0.25, 0.07, 0.42, COL.amber, 0.55);
        meta.pivotOffset = [0, 0.60, 0];
        return meta;
      }

      case 'tail_rotor': {
        // Swept tail pylon + 90-deg gearbox + Fenestron-inspired protective half-ring
        mc.box(0, -0.18, 0.08, 0.24, 0.58, 0.72, rgb);
        mc.box(0, 0.22, -0.06, 0.20, 0.48, 0.44, hi);
        mc.cyl(0.14, 0.14, -0.06, 0.14, 0.34, 8, 'x', COL.darkSteel);
        mc.box(0, 0.48, -0.08, 0.16, 0.10, 0.24, COL.red, 0.92);   // tail strobe light
        // High-speed 4-blade lateral tail rotor (1.56m diameter) with red/white tips
        sc.cyl(0, 0, 0, 0.12, 0.14, 8, 'x', COL.silver);
        sc.box(0, 0, 0, 0.05, 1.56, 0.14, COL.iron);
        sc.box(0, 0, 0, 0.05, 0.14, 1.56, COL.iron);
        sc.box(0, 0.68, 0, 0.06, 0.20, 0.15, COL.red, 0.65);
        sc.box(0, -0.68, 0, 0.06, 0.20, 0.15, COL.red, 0.65);
        sc.box(0, 0, 0.68, 0.06, 0.15, 0.20, COL.white, 0.45);
        sc.box(0, 0, -0.68, 0.06, 0.15, 0.20, COL.white, 0.45);
        const tp = rotY90(0.32, -0.06, rot);
        meta.pivotOffset = [tp[0], flip ? -0.14 : 0.14, tp[1]];
        return meta;
      }

      case 'landing_gear': {
        // Belly landing gear bay frame & open hatch doors
        mc.box(0, 0.40, 0, 0.64, 0.16, 0.74, rgb);
        mc.box(0.34, 0.24, 0, 0.06, 0.26, 0.64, COL.darkSteel);
        mc.box(-0.34, 0.24, 0, 0.06, 0.26, 0.64, COL.darkSteel);
        // Retractable oleo strut + twin aircraft rubber tires (pivots at y=+0.34)
        sc.cyl(0, -0.26, 0, 0.075, 0.56, 8, 'y', COL.silver);
        sc.box(0, -0.18, -0.10, 0.08, 0.34, 0.08, COL.steel);      // diagonal drag brace
        sc.cyl(0, -0.54, 0, 0.06, 0.44, 8, 'x', COL.lightSteel);   // wheel axle
        sc.cyl(-0.16, -0.54, 0, 0.24, 0.14, 10, 'x', COL.rubberDark);
        sc.cyl(0.16,  -0.54, 0, 0.24, 0.14, 10, 'x', COL.rubberDark);
        sc.cyl(-0.16, -0.54, 0, 0.11, 0.16, 8,  'x', COL.silver);
        sc.cyl(0.16,  -0.54, 0, 0.11, 0.16, 8,  'x', COL.silver);
        meta.pivotOffset = [0, 0.34, 0];
        return meta;
      }

      /* ---------------- 5. WEAPONS — ALL 9 TURRETS (9 parts) ---------------- */
      case 'tank_turret': {
        // Armored turret ring base
        mc.cyl(0, -0.36, 0, 0.48, 0.24, 12, 'y', COL.darkSteel);
        // Yawing MBT wedge turret with bustle ammo rack, commander cupola, optics & radio whip
        yc.box(0, 0.06, -0.06, 0.94, 0.54, 1.02, rgb);
        yc.slope(0, 0.08, 0.52, 0.84, 0.44, 0.26, hi, 0, false);   // composite front cheek armor
        yc.box(0, 0.10, -0.62, 0.78, 0.38, 0.24, dark);            // rear bustle rack
        yc.cyl(-0.22, 0.38, -0.14, 0.18, 0.14, 8, 'y', mid);       // commander hatch
        yc.box(0.24, 0.40, 0.18, 0.18, 0.18, 0.24, COL.iron);      // thermal optic sight
        yc.box(0.24, 0.40, 0.31, 0.12, 0.10, 0.04, COL.green, 0.9);// sight lens
        yc.box(-0.34, 0.72, -0.46, 0.04, 0.86, 0.04, COL.lightSteel); // radio antenna
        // Pitching mantlet + bore evacuator barrel + double-baffle muzzle brake
        pc.box(0, 0, 0.28, 0.42, 0.32, 0.26, COL.darkSteel);
        pc.cyl(0, 0, 0.96, 0.115, 1.44, 10, 'z', COL.iron);
        pc.cyl(0, 0, 0.82, 0.165, 0.34, 10, 'z', COL.steel);       // fume extractor bulge
        pc.box(0, 0, 1.72, 0.30, 0.26, 0.26, COL.lightSteel);      // muzzle brake
        pc.box(0, 0, 1.72, 0.33, 0.10, 0.12, COL.carbon);          // brake baffles
        meta.pivotOffset = [0, 0.12, 0.12];
        meta.muzzleOffset = [0, 0.12, 1.88];
        meta.recoilDist = 0.36;
        return meta;
      }

      case 'twin_cannon': {
        mc.cyl(0, -0.36, 0, 0.50, 0.24, 12, 'y', COL.darkSteel);
        // Wide heavy twin-cannon armored turret + dual ammo drums + center FCS tower
        yc.box(0, 0.08, -0.06, 1.06, 0.56, 0.94, rgb);
        yc.box(0, 0.42, -0.04, 0.34, 0.22, 0.46, COL.iron);
        yc.box(0, 0.44, 0.20, 0.24, 0.10, 0.05, COL.amber, 0.92);  // targeting rangefinder
        yc.cyl(-0.36, 0.14, -0.58, 0.18, 0.28, 10, 'x', dark);
        yc.cyl(0.36,  0.14, -0.58, 0.18, 0.28, 10, 'x', dark);
        // Pitching twin parallel heavy barrels + linked mantlet & dual muzzle brakes
        pc.box(0, 0, 0.24, 0.72, 0.30, 0.24, COL.darkSteel);
        [-0.22, 0.22].forEach(function (bx) {
          pc.cyl(bx, 0, 0.84, 0.105, 1.24, 10, 'z', COL.iron);
          pc.cyl(bx, 0, 0.62, 0.135, 0.24, 10, 'z', COL.steel);
          pc.box(bx, 0, 1.48, 0.24, 0.22, 0.22, COL.lightSteel);
        });
        pc.box(0, 0, 0.92, 0.42, 0.08, 0.14, COL.steel);           // barrel stabilizer tie
        meta.pivotOffset = [0, 0.14, 0.10];
        meta.muzzleOffset = [0, 0.14, 1.62];
        meta.recoilDist = 0.30;
        return meta;
      }

      case 'mg': {
        mc.cyl(0, -0.36, 0, 0.38, 0.24, 10, 'y', COL.darkSteel);
        // Compact light turret cradle + side ammo box
        yc.box(0, 0.02, -0.04, 0.66, 0.40, 0.66, rgb);
        yc.box(-0.42, 0.04, -0.02, 0.20, 0.28, 0.40, COL.emerald); // ammo feed crate
        yc.box(0.38, 0.04, -0.02, 0.12, 0.22, 0.32, dark);
        // Pitching twin-barrel light machine gun + holo sight + flash hiders
        pc.box(0, 0, 0.16, 0.46, 0.24, 0.36, COL.darkSteel);
        pc.box(0, 0.20, 0.10, 0.14, 0.14, 0.20, COL.iron);
        pc.box(0, 0.20, 0.21, 0.09, 0.08, 0.04, COL.cyan, 0.85);
        [-0.14, 0.14].forEach(function (bx) {
          pc.cyl(bx, 0, 0.62, 0.06, 0.84, 8, 'z', COL.iron);
          pc.cyl(bx, 0, 1.02, 0.08, 0.12, 8, 'z', COL.lightSteel);
        });
        meta.pivotOffset = [0, 0.10, 0.08];
        meta.muzzleOffset = [0, 0.10, 1.12];
        meta.recoilDist = 0.09;
        return meta;
      }

      case 'minigun': {
        mc.cyl(0, -0.36, 0, 0.44, 0.24, 10, 'y', COL.darkSteel);
        // Heavy electric motor housing + large rear cylindrical ammo drum
        yc.box(0, 0.06, -0.10, 0.78, 0.50, 0.70, rgb);
        yc.cyl(0, 0.08, -0.52, 0.32, 0.42, 10, 'x', COL.darkSteel);
        yc.box(0, 0.34, -0.10, 0.52, 0.10, 0.46, COL.steel);
        // Pitching shroud collar & glowing heated clamp band
        pc.box(0, 0, 0.18, 0.48, 0.42, 0.28, COL.darkSteel);
        pc.torus(0, 0, 0.96, 0.19, 0.045, 12, 'z', COL.orange, 0.65);
        // Spinning 6-barrel rotary Gatling cluster (in spinMesh!)
        sc.cyl(0, 0, 0.56, 0.07, 0.98, 8, 'z', COL.steel);         // center shaft
        sc.cyl(0, 0, 0.76, 0.20, 0.08, 10, 'z', COL.lightSteel);   // barrel spacer disc
        sc.cyl(0, 0, 1.12, 0.20, 0.08, 10, 'z', COL.lightSteel);   // front clamp disc
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          sc.cyl(Math.cos(a) * 0.145, Math.sin(a) * 0.145, 0.72, 0.042, 1.06, 6, 'z', COL.iron);
        }
        meta.pivotOffset = [0, 0.10, 0.08];
        meta.muzzleOffset = [0, 0.10, 1.38];
        meta.recoilDist = 0.07;
        return meta;
      }

      case 'sniper': {
        mc.cyl(0, -0.36, 0, 0.42, 0.24, 10, 'y', COL.darkSteel);
        // Sleek railgun receiver + rear capacitor bank + high-mag cyan optic scope
        yc.box(0, 0.06, -0.10, 0.70, 0.46, 0.92, rgb);
        yc.box(0, 0.10, -0.58, 0.52, 0.32, 0.26, COL.darkSteel);
        yc.box(0, 0.12, -0.72, 0.34, 0.14, 0.06, COL.cyan, 0.95);
        yc.cyl(0, 0.40, 0.04, 0.11, 0.52, 8, 'z', COL.iron);       // sniper scope
        yc.cyl(0, 0.40, 0.31, 0.12, 0.06, 8, 'z', COL.cyan, 0.95); // scope lens
        // Pitching extra-long dual-rail electromagnetic sniper barrel with glowing cyan plasma rail!
        pc.box(0, 0, 0.26, 0.36, 0.28, 0.44, COL.darkSteel);
        pc.box(-0.12, 0, 1.14, 0.09, 0.20, 1.72, COL.iron);        // left rail
        pc.box(0.12,  0, 1.14, 0.09, 0.20, 1.72, COL.iron);        // right rail
        pc.box(0, 0, 1.16, 0.10, 0.09, 1.66, COL.cyan, 0.98);      // glowing core magnetic rail
        // Electromagnetic acceleration coil rings
        [0.64, 1.04, 1.44, 1.82].forEach(function (cz) {
          pc.box(0, 0, cz, 0.32, 0.26, 0.08, COL.lightSteel);
          pc.box(0, 0, cz, 0.35, 0.10, 0.05, COL.iceBlue, 0.92);
        });
        meta.pivotOffset = [0, 0.14, 0.06];
        meta.muzzleOffset = [0, 0.14, 2.08];
        meta.recoilDist = 0.32;
        return meta;
      }

      case 'rocket_pod': {
        mc.cyl(0, -0.36, 0, 0.44, 0.24, 10, 'y', COL.darkSteel);
        // Twin elevating trunnion yoke arms + target acquisition radar dish
        yc.box(0, -0.14, 0, 0.78, 0.20, 0.54, dark);
        yc.box(-0.44, 0.12, 0, 0.12, 0.52, 0.38, COL.steel);
        yc.box(0.44,  0.12, 0, 0.12, 0.52, 0.38, COL.steel);
        yc.cyl(0.48, 0.42, -0.10, 0.18, 0.08, 10, 'z', COL.lightSteel); // seeker radar dish
        yc.box(0.48, 0.42, -0.04, 0.08, 0.08, 0.08, COL.red, 0.90);
        // Pitching armored quad missile pod with 4 visible glowing red warhead tips!
        pc.box(0, 0.04, 0, 0.78, 0.66, 0.88, rgb);
        pc.box(0, 0.04, -0.45, 0.68, 0.56, 0.08, COL.iron);        // rear blast exhaust louvers
        [[-0.20, 0.18], [0.20, 0.18], [-0.20, -0.12], [0.20, -0.12]].forEach(function (p) {
          pc.cyl(p[0], p[1], 0.44, 0.13, 0.14, 8, 'z', COL.iron);
          pc.cyl(p[0], p[1], 0.52, 0.105, 0.14, 8, 'z', COL.white);
          pc.cyl(p[0], p[1], 0.60, 0.075, 0.10, 8, 'z', COL.red, 0.94); // glowing red homing seeker tip
        });
        meta.pivotOffset = [0, 0.16, 0];
        meta.muzzleOffset = [0, 0.16, 0.70];
        meta.recoilDist = 0.14;
        return meta;
      }

      case 'plasma': {
        mc.cyl(0, -0.36, 0, 0.44, 0.24, 12, 'y', COL.darkSteel);
        // Sleek sci-fi armored plasma emitter turret + rear pulse battery
        yc.box(0, 0.06, -0.08, 0.76, 0.46, 0.82, rgb);
        yc.cyl(0, 0.12, -0.50, 0.24, 0.30, 10, 'z', COL.violet, 0.70);
        yc.box(-0.40, 0.08, -0.06, 0.10, 0.24, 0.54, COL.cyan, 0.88);
        yc.box(0.40,  0.08, -0.06, 0.10, 0.24, 0.54, COL.cyan, 0.88);
        // Pitching twin-ring coaxial plasma accelerator barrel
        pc.cyl(0, 0, 0.58, 0.12, 0.92, 10, 'z', COL.plasma, 0.96); // central plasma core tube
        pc.box(-0.22, 0, 0.64, 0.08, 0.12, 0.96, COL.silver);      // side containment rails
        pc.box(0.22,  0, 0.64, 0.08, 0.12, 0.96, COL.silver);
        pc.torus(0, 0, 0.46, 0.24, 0.055, 14, 'z', COL.cyan, 0.95);
        pc.torus(0, 0, 0.86, 0.22, 0.052, 14, 'z', COL.electric, 0.95);
        pc.torus(0, 0, 1.18, 0.18, 0.048, 14, 'z', COL.iceBlue, 0.98);
        meta.pivotOffset = [0, 0.12, 0.06];
        meta.muzzleOffset = [0, 0.12, 1.32];
        meta.recoilDist = 0.16;
        return meta;
      }

      case 'flamer': {
        mc.cyl(0, -0.36, 0, 0.42, 0.24, 10, 'y', COL.darkSteel);
        // Twin pressurized bright orange napalm canisters + industrial frame
        yc.box(0, 0.02, -0.06, 0.58, 0.42, 0.68, dark);
        yc.cyl(-0.34, 0.10, -0.10, 0.18, 0.72, 10, 'z', COL.orange);
        yc.cyl(0.34,  0.10, -0.10, 0.18, 0.72, 10, 'z', COL.orange);
        yc.cyl(-0.34, 0.10, -0.10, 0.195, 0.14, 10, 'z', COL.amber); // hazard band
        yc.cyl(0.34,  0.10, -0.10, 0.195, 0.14, 10, 'z', COL.amber);
        // Pitching insulated heavy nozzle + pilot-flame igniter prong
        pc.cyl(0, 0, 0.54, 0.17, 0.88, 10, 'z', COL.iron);
        pc.cyl(0, 0, 0.96, 0.21, 0.18, 10, 'z', COL.steel);
        pc.box(0, -0.18, 0.96, 0.07, 0.10, 0.42, COL.lightSteel);  // igniter bracket
        pc.box(0, -0.08, 1.14, 0.10, 0.12, 0.12, COL.amber, 0.98); // glowing pilot flame
        pc.torus(0, 0, 1.06, 0.15, 0.04, 10, 'z', COL.orange, 0.92);
        meta.pivotOffset = [0, 0.10, 0.06];
        meta.muzzleOffset = [0, 0.10, 1.24];
        meta.recoilDist = 0.06;
        return meta;
      }

      case 'mortar': {
        // Ultra-heavy braced siege baseplate
        mc.box(0, -0.36, 0, 0.94, 0.24, 0.94, COL.darkSteel);
        mc.cyl(0, -0.22, 0, 0.46, 0.16, 12, 'y', COL.iron);
        // Heavy twin side trunnions + hydraulic elevation jacks
        yc.box(-0.40, 0.12, -0.04, 0.18, 0.56, 0.66, rgb);
        yc.box(0.40,  0.12, -0.04, 0.18, 0.56, 0.66, rgb);
        yc.box(0, -0.08, -0.24, 0.72, 0.24, 0.36, dark);
        yc.cyl(-0.30, 0.10, 0.22, 0.07, 0.38, 8, 'y', COL.gold);
        yc.cyl(0.30,  0.10, 0.22, 0.07, 0.38, 8, 'y', COL.gold);
        // Short, stubby, massive-caliber thick-walled siege mortar barrel (aligned +Z; default pitched upward -0.46 rad!)
        pc.cyl(0, 0, -0.18, 0.28, 0.30, 10, 'z', COL.darkSteel);   // heavy breech block
        pc.cyl(0, 0, 0.42, 0.25, 0.94, 12, 'z', COL.iron);         // massive bore barrel
        pc.cyl(0, 0, 0.32, 0.285, 0.14, 12, 'z', COL.steel);       // reinforcement cooling ring
        pc.cyl(0, 0, 0.64, 0.285, 0.12, 12, 'z', COL.steel);       // reinforcement cooling ring
        pc.torus(0, 0, 0.90, 0.24, 0.075, 12, 'z', COL.lightSteel, 0.14); // heavy muzzle crown
        pc.cyl(0, 0, 0.92, 0.18, 0.08, 10, 'z', COL.orange, 0.48);        // glowing bore rim
        meta.pivotOffset = [0, 0.14, 0];
        meta.muzzleOffset = [0, 0.14, 1.00];
        meta.recoilDist = 0.34;
        return meta;
      }

      /* ---------------- 6. UTILITY DYNAMIC (2 parts) ---------------- */
      case 'gyro': {
        // Open industrial protective frame cage so the spinning brass/cyan flywheel is clearly visible!
        mc.box(0, -0.42, 0, 0.94, 0.14, 0.94, rgb);
        mc.box(0, 0.42, 0, 0.94, 0.14, 0.94, rgb);
        [[-0.40, -0.40], [0.40, -0.40], [-0.40, 0.40], [0.40, 0.40]].forEach(function (p) {
          mc.box(p[0], 0, p[1], 0.12, 0.84, 0.12, COL.darkSteel);
        });
        mc.cyl(0, 0, 0, 0.08, 0.82, 8, 'y', COL.silver);
        // Spinning dual-axis precision gyroscope flywheel & glowing balance ring
        sc.torus(0, 0, 0, 0.34, 0.07, 16, 'y', COL.gold, 0.45);
        sc.torus(0, 0, 0, 0.26, 0.05, 14, 'z', COL.cyan, 0.85);
        sc.box(0, 0, 0, 0.64, 0.08, 0.08, COL.lightSteel);
        sc.box(0, 0, 0, 0.08, 0.08, 0.64, COL.lightSteel);
        meta.pivotOffset = [0, 0, 0];
        return meta;
      }

      case 'shield_gen': {
        // Armored octagonal shield generator plinth + 4 emitter pylons
        mc.cyl(0, -0.34, 0, 0.48, 0.28, 8, 'y', COL.darkSteel);
        mc.cyl(0, -0.18, 0, 0.38, 0.12, 8, 'y', rgb);
        [[-0.32, -0.32], [0.32, -0.32], [-0.32, 0.32], [0.32, 0.32]].forEach(function (p) {
          mc.box(p[0], 0.04, p[1], 0.12, 0.56, 0.12, COL.steel);
          mc.box(p[0] * 0.85, 0.34, p[1] * 0.85, 0.10, 0.12, 0.10, COL.cyan, 0.92);
        });
        // Floating rotating glowing cyan crystal core & orbital halo ring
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
   *  Single-MeshBuilder dump for ghost previews, thumbnails, and debris cubes
   * ========================================================================= */
  function addPartGeometry(mb, block, opts) {
    if (!mb || !block) return;
    const o = opts || {};
    const partId = block.t || 'steel_block';
    const x = block.x || 0, y = block.y || 0, z = block.z || 0;
    const rot = block.rot || 0;
    const flip = Boolean(block.flip);
    const rgb = hexToRgb(block.c || '#e2e8f0');

    if (buildStaticPart(mb, o.glassMb || null, partId, x, y, z, rot, flip, rgb)) {
      return;
    }

    const kind = DYNAMIC_PART_KINDS[partId];
    if (!kind) {
      mb.box(x, y, z, 0.98, 0.98, 0.98, rgb);
      return;
    }

    // For static single-mesh preview of dynamic parts, compose all sub-pieces at their neutral pose!
    const MeshBuilder = getRendererLib().MeshBuilder;
    const tempMount = new MeshBuilder();
    const tempSpin = new MeshBuilder();
    const tempYaw = new MeshBuilder();
    const tempPitch = new MeshBuilder();

    const meta = populateDynamicBuilders(partId, rgb, rot, flip, {
      mount: tempMount,
      spin: tempSpin,
      yaw: tempYaw,
      pitch: tempPitch,
    });

    // Helper to copy a MeshBuilder's vertices into mb with offset and optional Y rotation
    function appendBaked(srcMb, ox, oy, oz, applyRot) {
      if (!srcMb || srcMb.count === 0) return;
      const v = srcMb.verts;
      const r = applyRot ? (((rot || 0) % 4 + 4) % 4) : 0;
      for (let i = 0; i < v.length; i += 12) {
        const px = v[i], py = v[i + 1], pz = v[i + 2];
        const nx = v[i + 3], ny = v[i + 4], nz = v[i + 5];
        const rp = r ? rotY90(px, pz, r) : [px, pz];
        const rn = r ? rotY90(nx, nz, r) : [nx, nz];
        mb.verts.push(
          ox + rp[0], oy + py, oz + rp[1],
          rn[0], ny, rn[1],
          v[i + 6], v[i + 7], v[i + 8],
          v[i + 9], v[i + 10], v[i + 11]
        );
      }
      mb.count += srcMb.count;
    }

    appendBaked(tempMount, x, y, z, false);

    const piv = meta.pivotOffset || [0, 0, 0];
    const rpiv = (partId === 'tail_rotor') ? [piv[0], piv[2]] : rotY90(piv[0], piv[2], rot);
    const px = x + rpiv[0], py = y + piv[1], pz = z + rpiv[1];

    if (kind === 'tread') {
      [-0.32, 0, 0.32].forEach(function (dz) {
        const rd = rotY90(0, dz, rot);
        appendBaked(tempSpin, x + rd[0], py, z + rd[1], true);
      });
    } else if (kind === 'mech_leg') {
      appendBaked(tempYaw, px, py, pz, true);
      appendBaked(tempPitch, px, py - 0.44, pz, true);
    } else if (kind === 'turret') {
      appendBaked(tempYaw, x, y, z, true);
      appendBaked(tempPitch, px, py, pz, true);
      if (partId === 'minigun') {
        appendBaked(tempSpin, px, py, pz, true);
      }
    } else {
      appendBaked(tempSpin, px, py, pz, true);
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
      const rot = bk.rot || 0;
      const flip = Boolean(bk.flip);
      const partId = bk.t || 'steel_block';
      const rgb = hexToRgb(bk.c || '#e2e8f0');

      aliveCount++;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;

      if (buildStaticPart(hullMb, glassMb, partId, x, y, z, rot, flip, rgb)) {
        continue;
      }

      const kind = DYNAMIC_PART_KINDS[partId];
      if (!kind) {
        hullMb.box(x, y, z, 0.98, 0.98, 0.98, rgb);
        continue;
      }

      const mountMb = new MeshBuilder();
      const spinMb = new MeshBuilder();
      const yawMb = new MeshBuilder();
      const pitchMb = new MeshBuilder();

      const meta = populateDynamicBuilders(partId, rgb, rot, flip, {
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
        rot: rot,
        flip: flip,
        colorRgb: rgb,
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

    const visuals = {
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

    return visuals;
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
      renderer.drawMesh(mesh, m, {
        normalMat: nm,
        flash: flash,
        alpha: extraOpts && extraOpts.alpha !== undefined ? extraOpts.alpha : alpha,
        tint: extraOpts && extraOpts.tint ? extraOpts.tint : tint,
        bevel: extraOpts && extraOpts.bevel !== undefined ? extraOpts.bevel : bevel,
        unlit: extraOpts ? Boolean(extraOpts.unlit) : false,
        doubleSided: extraOpts ? Boolean(extraOpts.doubleSided) : false,
        depthWrite: extraOpts ? extraOpts.depthWrite : undefined,
        additive: extraOpts ? Boolean(extraOpts.additive) : false,
      });
    }

    /* Pass 1: Opaque Static Hull Batch */
    if (visuals.hullMesh) {
      renderer.drawMesh(visuals.hullMesh, vehModel, {
        normalMat: vehNormal,
        flash: flash,
        alpha: alpha,
        tint: tint,
        bevel: bevel,
      });
    }

    /* Pass 2: Opaque Dynamic Mechanical Parts (collect translucent effects for Pass 4!) */
    const jetEffects = [];
    const hoverEffects = [];
    const rotorDiscEffects = [];

    const parts = visuals.dynamicParts;
    for (let i = 0; i < parts.length; i++) {
      const dp = parts[i];
      const baseYaw = dp.rot * Math.PI * 0.5;
      const qBase = qFromAxisAngle([0, 1, 0], baseYaw);
      const idx = dp.blockIndex;

      // Rigid mount mesh anchored at block position
      if (dp.mountMesh) {
        if (dp.kind === 'tread') {
          const ws = wheelStates && wheelStates[idx];
          const comp = ws ? clamp(ws.compression || 0, -0.18, 0.35) * 0.32 : 0;
          drawSubMesh(dp.mountMesh, dp.x, dp.y + comp, dp.z, null);
        } else {
          drawSubMesh(dp.mountMesh, dp.x, dp.y, dp.z, null);
        }
      }

      switch (dp.kind) {
        case 'wheel': {
          const ws = wheelStates && wheelStates[idx];
          const steer = ws ? (ws.steerAngle || 0) : 0;
          const spin = ws ? (ws.spinAngle || 0) : 0;
          const comp = ws ? clamp(ws.compression || 0, -0.25, 0.55) : 0;
          const compScale = dp.partId === 'monster_wheel' ? 0.62 : 0.52;
          const py = dp.y + dp.pivotOffset[1] + comp * compScale;
          const qWheel = qMul(qFromAxisAngle([0, 1, 0], baseYaw + steer), qFromAxisAngle([1, 0, 0], spin));
          drawSubMesh(dp.spinMesh, dp.x, py, dp.z, qWheel, { bevel: 0.45 });
          break;
        }

        case 'tread': {
          const ws = wheelStates && wheelStates[idx];
          const spin = ws ? (ws.spinAngle || 0) : 0;
          const comp = ws ? clamp(ws.compression || 0, -0.18, 0.35) * 0.32 : 0;
          const qRoller = qMul(qBase, qFromAxisAngle([1, 0, 0], spin));
          const py = dp.y + dp.pivotOffset[1] + comp;
          const offsets = [-0.32, 0, 0.32];
          for (let k = 0; k < 3; k++) {
            const rd = rotY90(0, offsets[k], dp.rot);
            drawSubMesh(dp.spinMesh, dp.x + rd[0], py, dp.z + rd[1], qRoller, { bevel: 0.4 });
          }
          break;
        }

        case 'maglev': {
          const hs = hoverStates && hoverStates[idx];
          const ratio = hs ? clamp(hs.thrustRatio || 0, 0, 1.5) : (visuals.garagePreview ? 0.35 : 0.25);
          const spinSpeed = 3.2 + ratio * 7.5 + (boostActive ? 6.0 : 0);
          const bob = Math.sin(time * 5.2 + idx * 1.7) * 0.035;
          const qRing = qMul(qBase, qFromAxisAngle([1, 0, 0], time * spinSpeed + idx));
          drawSubMesh(dp.spinMesh, dp.x, dp.y + dp.pivotOffset[1] + bob, dp.z, qRing, { bevel: 0.2 });
          hoverEffects.push({
            x: dp.x, y: dp.y - 0.46, z: dp.z,
            radius: 0.52,
            ratio: ratio,
            groundDist: hs ? (hs.groundDist || 1.4) : 0.7,
            isPad: false,
            seed: idx,
          });
          break;
        }

        case 'hover': {
          const hs = hoverStates && hoverStates[idx];
          const ratio = hs ? clamp(hs.thrustRatio || 0, 0, 1.5) : (visuals.garagePreview ? 0.45 : 0.30);
          const spinSpeed = 4.5 + ratio * 9.0 + (boostActive ? 7.0 : 0);
          const qVortex = qFromAxisAngle([0, 1, 0], time * spinSpeed + idx * 1.1);
          drawSubMesh(dp.spinMesh, dp.x, dp.y + dp.pivotOffset[1], dp.z, qVortex, { bevel: 0.15 });
          hoverEffects.push({
            x: dp.x, y: dp.y - 0.32, z: dp.z,
            radius: 0.68,
            ratio: ratio,
            groundDist: hs ? (hs.groundDist || 1.9) : 0.8,
            isPad: true,
            seed: idx,
          });
          break;
        }

        case 'mech_leg': {
          const ls = legStates && legStates[idx];
          let thighPitch = 0;
          let kneeBend = 0.14;
          if (ls) {
            const stride = ls.strideOffset !== undefined ? ls.strideOffset : Math.sin(ls.phase || 0) * 0.42;
            // Right-handed +X rotation: negative angle swings hanging leg forward (+Z), positive swings backward (-Z)
            thighPitch = clamp(-stride * 1.15, -0.78, 0.78);
            if (ls.grounded === false) {
              // Tuck knees dynamically rearward when jumping/airborne
              thighPitch = -0.34;
              kneeBend = 0.62;
            } else {
              kneeBend = Math.max(0, -thighPitch) * 0.68 + 0.14;
            }
          } else if (visuals.garagePreview) {
            thighPitch = Math.sin(time * 1.8 + idx) * 0.04;
            kneeBend = 0.14 + Math.abs(thighPitch) * 0.5;
          }
          const hipX = dp.x, hipY = dp.y + dp.pivotOffset[1], hipZ = dp.z;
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
          const fp = rotY90(dp.pivotOffset[0], dp.pivotOffset[2], dp.rot);
          const qFan = qMul(qBase, qFromAxisAngle([0, 0, 1], time * fanSpeed + idx));
          drawSubMesh(dp.spinMesh, dp.x + fp[0], dp.y + dp.pivotOffset[1], dp.z + fp[1], qFan, { bevel: 0.2 });

          const eff = clamp(jetThrottle + (boostActive ? 0.90 : 0), 0, 1.9);
          if (eff > 0.04 || visuals.garagePreview) {
            jetEffects.push({
              dp: dp,
              isAB: isAB,
              power: visuals.garagePreview ? (isAB ? 0.42 : 0.30) : eff,
              boost: boostActive,
              baseYaw: baseYaw,
              seed: idx,
            });
          }
          break;
        }

        case 'heli_rotor': {
          const qRot = qFromAxisAngle([0, 1, 0], rotorAngle + idx * 0.5);
          const ry = dp.y + dp.pivotOffset[1];
          drawSubMesh(dp.spinMesh, dp.x, ry, dp.z, qRot, { bevel: 0.3 });
          if (rotorRpm > 0.45) {
            rotorDiscEffects.push({ x: dp.x, y: ry + 0.02, z: dp.z, radius: 2.55, rpm: rotorRpm, isTail: false });
          }
          break;
        }

        case 'tail_rotor': {
          const qTail = qMul(qBase, qFromAxisAngle([1, 0, 0], rotorAngle * 2.45 + idx));
          drawSubMesh(dp.spinMesh, dp.x + dp.pivotOffset[0], dp.y + dp.pivotOffset[1], dp.z + dp.pivotOffset[2], qTail, { bevel: 0.25 });
          break;
        }

        case 'landing_gear': {
          const ws = wheelStates && wheelStates[idx];
          const comp = ws ? clamp(ws.compression || 0, -0.15, 0.35) * 0.35 : 0;
          // Positive +X rotation folds hanging strut smoothly rearward (-Z) into belly bay
          const foldAngle = gearRetract * 1.48;
          const qGear = qMul(qBase, qFromAxisAngle([1, 0, 0], foldAngle));
          const gy = dp.y + dp.pivotOffset[1] + comp * (1 - gearRetract);
          drawSubMesh(dp.spinMesh, dp.x, gy, dp.z, qGear, { bevel: 0.4 });
          break;
        }

        case 'turret': {
          const ts = turretStates && turretStates[idx];
          const yawRad = (ts && ts.yawLocal !== undefined) ? ts.yawLocal : baseYaw;
          const defaultPitch = dp.partId === 'mortar' ? -0.46 : 0;
          const pitchRad = (ts && ts.pitchLocal !== undefined) ? ts.pitchLocal : defaultPitch;
          const recoil = ts ? clamp(ts.recoil || 0, 0, 1) : 0;

          const qYaw = qFromAxisAngle([0, 1, 0], yawRad);
          if (dp.yawMesh) {
            drawSubMesh(dp.yawMesh, dp.x, dp.y, dp.z, qYaw);
          }

          // Compute barrel pivot transformed by yawLocal
          const pOff = qRotVec(qYaw, dp.pivotOffset);
          const qBarrel = qFromEuler(yawRad, pitchRad, 0);
          const recoilVec = recoil > 0.001 ? qRotVec(qBarrel, [0, 0, -recoil * dp.recoilDist]) : [0, 0, 0];
          const bx = dp.x + pOff[0] + recoilVec[0];
          const by = dp.y + pOff[1] + recoilVec[1];
          const bz = dp.z + pOff[2] + recoilVec[2];

          if (dp.pitchMesh) {
            drawSubMesh(dp.pitchMesh, bx, by, bz, qBarrel);
          }
          // Minigun spinning 6-barrel cluster rotates rapidly when firing!
          if (dp.partId === 'minigun' && dp.spinMesh) {
            const barrelSpin = recoil > 0.01 ? (time * 34.0 + idx) : (time * 1.6 + idx);
            const qMini = qMul(qBarrel, qFromAxisAngle([0, 0, 1], barrelSpin));
            drawSubMesh(dp.spinMesh, bx, by, bz, qMini, { bevel: 0.25 });
          }
          break;
        }

        case 'gyro': {
          const qSpin = qMul(qFromAxisAngle([0, 1, 0], time * 9.5 + idx), qFromAxisAngle([1, 0, 0], Math.sin(time * 2.5 + idx) * 0.28));
          drawSubMesh(dp.spinMesh, dp.x, dp.y, dp.z, qSpin, { bevel: 0.2 });
          break;
        }

        case 'shield_gen': {
          const bob = Math.sin(time * 3.8 + idx) * 0.05;
          const qCrystal = qMul(qFromAxisAngle([0, 1, 0], time * 3.2 + idx), qFromAxisAngle([0, 0, 1], 0.35));
          drawSubMesh(dp.spinMesh, dp.x, dp.y + dp.pivotOffset[1] + bob, dp.z, qCrystal, { bevel: 0.1 });
          break;
        }

        default:
          break;
      }
    }

    /* Pass 3: Translucent Armored Canopy Glass (batched in glassMesh, drawn after all opaque parts!) */
    if (visuals.glassMesh) {
      renderer.drawMesh(visuals.glassMesh, vehModel, {
        normalMat: vehNormal,
        flash: flash,
        alpha: 0.54 * alpha,
        tint: tint,
        bevel: 0.35,
        depthWrite: false,
        doubleSided: true,
      });
    }

    /* Pass 4: Additive / Translucent Dynamic VFX (Jet Exhaust Cones, Maglev/Hover Glow Rings, Rotor Blur Discs) */
    for (let j = 0; j < jetEffects.length; j++) {
      const je = jetEffects[j];
      const dp = je.dp;
      const flick = 0.86 + 0.14 * Math.sin(time * 52.0 + je.seed * 2.7) + 0.09 * Math.cos(time * 83.0 + je.seed);
      const noz = dp.nozzleOffset || [0, 0, -0.55];
      const nozW = localToWorld(dp.x + noz[0], dp.y + noz[1], dp.z + noz[2]);
      // Point cone +Z axis directly opposite to thrustDirLocal!
      const qConeLocal = qFromAxisAngle([0, 1, 0], je.baseYaw + Math.PI);
      const qConeW = qMul(quat, qConeLocal);

      const baseLen = (je.isAB ? 1.45 : 1.05) * (0.45 + je.power * 0.95) * flick;
      const baseRad = (je.isAB ? 0.31 : 0.25) * (0.78 + je.power * 0.24) * (0.94 + 0.06 * flick);

      const outerCol = je.isAB
        ? (je.boost ? [0.22, 0.58, 1.0] : [0.20, 0.72, 1.0])
        : (je.boost ? [0.24, 0.78, 1.0] : [1.0, 0.44, 0.10]);
      const innerCol = je.isAB
        ? [0.85, 0.98, 1.0]
        : (je.boost ? [0.88, 0.99, 1.0] : [1.0, 0.94, 0.68]);

      renderer.drawCone(nozW[0], nozW[1], nozW[2], baseRad, baseLen, outerCol, {
        quat: qConeW,
        alpha: clamp(0.45 + je.power * 0.30, 0.35, 0.82) * alpha,
        unlit: true,
        bevel: 0,
        depthWrite: false,
        doubleSided: true,
        additive: true,
      });
      renderer.drawCone(nozW[0], nozW[1], nozW[2], baseRad * 0.54, baseLen * 0.68, innerCol, {
        quat: qConeW,
        alpha: clamp(0.65 + je.power * 0.28, 0.50, 0.95) * alpha,
        unlit: true,
        bevel: 0,
        depthWrite: false,
        doubleSided: true,
        additive: true,
      });

      // Signature Mach shock diamonds on afterburner boost!
      if (je.isAB && je.boost && renderer.ringMesh) {
        const qMach = qMul(qConeW, qFromAxisAngle([1, 0, 0], Math.PI * 0.5));
        const dirNeg = qRotVec(qConeW, [0, 0, 1]);
        for (let mIdx = 1; mIdx <= 2; mIdx++) {
          const dist = baseLen * (0.28 * mIdx);
          const mr = baseRad * (0.66 - mIdx * 0.16);
          const mx = nozW[0] + dirNeg[0] * dist;
          const my = nozW[1] + dirNeg[1] * dist;
          const mz = nozW[2] + dirNeg[2] * dist;
          const mm = mFromQuatTrans(qMach, [mx, my, mz], mr, mr * 0.7, mr);
          renderer.drawMesh(renderer.ringMesh, mm, {
            normalMat: mFromQuat(qMach),
            tint: [0.78, 0.96, 1.0],
            alpha: 0.72 * alpha,
            unlit: true,
            bevel: 0,
            depthWrite: false,
            additive: true,
          });
        }
      }
    }

    // Pulsing anti-gravity / maglev underglow rings
    if (renderer.ringMesh) {
      for (let h = 0; h < hoverEffects.length; h++) {
        const he = hoverEffects[h];
        const pulse = (time * 2.2 + he.seed * 0.37) % 1.0;
        const glowBoost = clamp(0.35 + he.ratio * 0.65 + (boostActive ? 0.3 : 0), 0.25, 1.35);
        const ringCol = he.isPad ? [0.22, 0.80, 1.0] : [0.14, 0.92, 0.98];

        // Primary tight emitter halo
        const p1 = localToWorld(he.x, he.y - 0.08, he.z);
        const r1 = he.radius * (0.86 + Math.sin(time * 9.0 + he.seed) * 0.08);
        const m1 = mFromQuatTrans(quat, p1, r1, 0.55, r1);
        renderer.drawMesh(renderer.ringMesh, m1, {
          normalMat: vehNormal,
          tint: ringCol,
          alpha: clamp(0.55 * glowBoost, 0.18, 0.85) * alpha,
          unlit: true,
          bevel: 0,
          depthWrite: false,
          additive: true,
        });

        // Secondary downward expanding anti-gravity wave ring
        const dropDist = clamp(he.groundDist * 0.45, 0.25, 1.15) * pulse;
        const p2 = localToWorld(he.x, he.y - 0.10 - dropDist, he.z);
        const r2 = he.radius * (0.72 + pulse * 0.78);
        const m2 = mFromQuatTrans(quat, p2, r2, 0.38, r2);
        renderer.drawMesh(renderer.ringMesh, m2, {
          normalMat: vehNormal,
          tint: [0.45, 0.92, 1.0],
          alpha: (1.0 - pulse) * clamp(0.48 * glowBoost, 0.14, 0.75) * alpha,
          unlit: true,
          bevel: 0,
          depthWrite: false,
          additive: true,
        });
      }

      // Subtle helicopter high-RPM rotor motion blur disc
      for (let r = 0; r < rotorDiscEffects.length; r++) {
        const rd = rotorDiscEffects[r];
        const rp = localToWorld(rd.x, rd.y, rd.z);
        const rm = mFromQuatTrans(quat, rp, rd.radius, 0.08, rd.radius);
        renderer.drawMesh(renderer.ringMesh, rm, {
          normalMat: vehNormal,
          tint: [0.78, 0.88, 0.98],
          alpha: clamp((rd.rpm - 0.4) * 0.24, 0, 0.22) * alpha,
          unlit: true,
          bevel: 0,
          depthWrite: false,
        });
      }
    }

    /* Pass 5: Translucent Breathing Cyan Energy Shield Shell (when animState.shieldRatio > 0) */
    if (anim.shieldRatio && anim.shieldRatio > 0.005) {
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

      // Equatorial orbiting shield energy ring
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

  /* Registry of all 40 supported part IDs for self-verification & tooling */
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
    drawVehicleVisuals: drawVehicleVisuals,
  };
})(window);
