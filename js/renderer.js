/* Blocky Cars v4.0 — Pure WebGL1 3D Voxel Renderer with Offline 4x4 Texture Atlas & 6-Dir Transforms */
(function (global) {
  'use strict';

  function hexToRgb(hex) {
    const clean = (hex || '#ffffff').replace('#', '');
    const full = clean.length === 3 ? clean.split('').map(function (c) { return c + c; }).join('') : clean;
    const n = parseInt(full, 16);
    const v = Number.isNaN(n) ? 0xffffff : n;
    return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
  }

  function shadeRgb(rgb, factor) {
    return [
      Math.max(0, Math.min(1, rgb[0] * factor)),
      Math.max(0, Math.min(1, rgb[1] * factor)),
      Math.max(0, Math.min(1, rgb[2] * factor)),
    ];
  }

  /* Fallback math helpers (delegates to window.BC_MATH when loaded per TECH_CONTRACT load order) */
  function rotY90(x, z, rot) {
    if (global.BC_MATH && global.BC_MATH.rotY90) return global.BC_MATH.rotY90(x, z, rot);
    const r = ((rot || 0) % 4 + 4) % 4;
    if (r === 1) return [z, -x];
    if (r === 2) return [-x, -z];
    if (r === 3) return [-z, x];
    return [x, z];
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

  const LocalMat4 = {
    identity() {
      const m = new Float32Array(16);
      m[0] = m[5] = m[10] = m[15] = 1;
      return m;
    },
    multiply(a, b, out) {
      const res = out || new Float32Array(16);
      const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
      const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
      const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
      const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
      for (let i = 0; i < 4; i++) {
        const b0 = b[i * 4], b1 = b[i * 4 + 1], b2 = b[i * 4 + 2], b3 = b[i * 4 + 3];
        res[i * 4] = a00 * b0 + a10 * b1 + a20 * b2 + a30 * b3;
        res[i * 4 + 1] = a01 * b0 + a11 * b1 + a21 * b2 + a31 * b3;
        res[i * 4 + 2] = a02 * b0 + a12 * b1 + a22 * b2 + a32 * b3;
        res[i * 4 + 3] = a03 * b0 + a13 * b1 + a23 * b2 + a33 * b3;
      }
      return res;
    },
    perspective(fovRad, aspect, near, far) {
      const f = 1 / Math.tan(fovRad * 0.5);
      const nf = 1 / (near - far);
      const m = new Float32Array(16);
      m[0] = f / aspect;
      m[5] = f;
      m[10] = (far + near) * nf;
      m[11] = -1;
      m[14] = (2 * far * near) * nf;
      return m;
    },
    lookAt(eye, target, up) {
      const u = up || [0, 1, 0];
      let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
      let zl = Math.hypot(zx, zy, zz) || 1;
      zx /= zl; zy /= zl; zz /= zl;
      let xx = u[1] * zz - u[2] * zy;
      let xy = u[2] * zx - u[0] * zz;
      let xz = u[0] * zy - u[1] * zx;
      let xl = Math.hypot(xx, xy, xz);
      if (xl < 1e-5) {
        xx = 1; xy = 0; xz = 0;
      } else {
        xx /= xl; xy /= xl; xz /= xl;
      }
      const yx = zy * xz - zz * xy;
      const yy = zz * xx - zx * xz;
      const yz = zx * xy - zy * xx;
      const m = new Float32Array(16);
      m[0] = xx; m[1] = yx; m[2] = zx;
      m[4] = xy; m[5] = yy; m[6] = zy;
      m[8] = xz; m[9] = yz; m[10] = zz;
      m[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
      m[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
      m[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
      m[15] = 1;
      return m;
    },
    fromQuat(q) {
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
    },
    fromQuatTranslation(q, pos, sx, sy, sz) {
      const m = LocalMat4.fromQuat(q);
      const rx = sx === undefined ? 1 : sx;
      const ry = sy === undefined ? 1 : sy;
      const rz = sz === undefined ? 1 : sz;
      m[0] *= rx; m[1] *= rx; m[2] *= rx;
      m[4] *= ry; m[5] *= ry; m[6] *= ry;
      m[8] *= rz; m[9] *= rz; m[10] *= rz;
      m[12] = pos[0]; m[13] = pos[1]; m[14] = pos[2];
      m[15] = 1;
      return m;
    },
    trs(x, y, z, yaw, pitch, sx, sy, sz, roll) {
      const cy = Math.cos(yaw || 0), syw = Math.sin(yaw || 0);
      const cp = Math.cos(pitch || 0), sp = Math.sin(pitch || 0);
      const cr = Math.cos(roll || 0), sr = Math.sin(roll || 0);
      const rx = sx === undefined ? 1 : sx;
      const ry = sy === undefined ? 1 : sy;
      const rz = sz === undefined ? 1 : sz;
      const r00 = cy * cr + syw * sp * sr, r01 = sr * cp, r02 = -syw * cr + cy * sp * sr;
      const r10 = -cy * sr + syw * sp * cr, r11 = cr * cp, r12 = sr * syw + cy * sp * cr;
      const r20 = syw * cp, r21 = -sp, r22 = cy * cp;
      const m = new Float32Array(16);
      m[0] = r00 * rx; m[1] = r01 * rx; m[2] = r02 * rx;
      m[4] = r10 * ry; m[5] = r11 * ry; m[6] = r12 * ry;
      m[8] = r20 * rz; m[9] = r21 * rz; m[10] = r22 * rz;
      m[12] = x; m[13] = y; m[14] = z; m[15] = 1;
      return m;
    },
    invert(m) {
      const inv = new Float32Array(16);
      inv[0] = m[5] * m[10] * m[15] - m[5] * m[11] * m[14] - m[9] * m[6] * m[15] + m[9] * m[7] * m[14] + m[13] * m[6] * m[11] - m[13] * m[7] * m[10];
      inv[4] = -m[4] * m[10] * m[15] + m[4] * m[11] * m[14] + m[8] * m[6] * m[15] - m[8] * m[7] * m[14] - m[12] * m[6] * m[11] + m[12] * m[7] * m[10];
      inv[8] = m[4] * m[9] * m[15] - m[4] * m[11] * m[13] - m[8] * m[5] * m[15] + m[8] * m[7] * m[13] + m[12] * m[5] * m[11] - m[12] * m[7] * m[9];
      inv[12] = -m[4] * m[9] * m[14] + m[4] * m[10] * m[13] + m[8] * m[5] * m[14] - m[8] * m[6] * m[13] - m[12] * m[5] * m[10] + m[12] * m[6] * m[9];
      inv[1] = -m[1] * m[10] * m[15] + m[1] * m[11] * m[14] + m[9] * m[2] * m[15] - m[9] * m[3] * m[14] - m[13] * m[2] * m[11] + m[13] * m[3] * m[10];
      inv[5] = m[0] * m[10] * m[15] - m[0] * m[11] * m[14] - m[8] * m[2] * m[15] + m[8] * m[3] * m[14] + m[12] * m[2] * m[11] - m[12] * m[3] * m[10];
      inv[9] = -m[0] * m[9] * m[15] + m[0] * m[11] * m[13] + m[8] * m[1] * m[15] - m[8] * m[3] * m[13] - m[12] * m[1] * m[11] + m[12] * m[3] * m[9];
      inv[13] = m[0] * m[9] * m[14] - m[0] * m[10] * m[13] - m[8] * m[1] * m[14] + m[8] * m[2] * m[13] + m[12] * m[1] * m[10] - m[12] * m[2] * m[9];
      inv[2] = m[1] * m[6] * m[15] - m[1] * m[7] * m[14] - m[5] * m[2] * m[15] + m[5] * m[3] * m[14] + m[13] * m[2] * m[7] - m[13] * m[3] * m[6];
      inv[6] = -m[0] * m[6] * m[15] + m[0] * m[7] * m[14] + m[4] * m[2] * m[15] - m[4] * m[3] * m[14] - m[12] * m[2] * m[7] + m[12] * m[3] * m[6];
      inv[10] = m[0] * m[5] * m[15] - m[0] * m[7] * m[13] - m[4] * m[1] * m[15] + m[4] * m[3] * m[13] + m[12] * m[1] * m[7] - m[12] * m[3] * m[5];
      inv[14] = -m[0] * m[5] * m[14] + m[0] * m[6] * m[13] + m[4] * m[1] * m[14] - m[4] * m[2] * m[13] - m[12] * m[1] * m[6] + m[12] * m[2] * m[5];
      inv[3] = -m[1] * m[6] * m[11] + m[1] * m[7] * m[10] + m[5] * m[2] * m[11] - m[5] * m[3] * m[10] - m[9] * m[2] * m[7] + m[9] * m[3] * m[6];
      inv[7] = m[0] * m[6] * m[11] - m[0] * m[7] * m[10] - m[4] * m[2] * m[11] + m[4] * m[3] * m[10] + m[8] * m[2] * m[7] - m[8] * m[3] * m[6];
      inv[11] = -m[0] * m[5] * m[11] + m[0] * m[7] * m[9] + m[4] * m[1] * m[11] - m[4] * m[3] * m[9] - m[8] * m[1] * m[7] + m[8] * m[3] * m[5];
      inv[15] = m[0] * m[5] * m[10] - m[0] * m[6] * m[9] - m[4] * m[1] * m[10] + m[4] * m[2] * m[9] + m[8] * m[1] * m[6] - m[8] * m[2] * m[5];
      let det = m[0] * inv[0] + m[1] * inv[4] + m[2] * inv[8] + m[3] * inv[12];
      if (!det) return LocalMat4.identity();
      det = 1 / det;
      for (let i = 0; i < 16; i++) inv[i] *= det;
      return inv;
    },
  };

  function getMat4() {
    return (global.BC_MATH && global.BC_MATH.Mat4) ? global.BC_MATH.Mat4 : LocalMat4;
  }

  function norm3(x, y, z) {
    const l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l];
  }

  /* Guarantee CCW outward winding against expected outward normal n */
  function isCCW(p0, p1, p2, n) {
    const e1x = p1[0] - p0[0], e1y = p1[1] - p0[1], e1z = p1[2] - p0[2];
    const e2x = p2[0] - p0[0], e2y = p2[1] - p0[1], e2z = p2[2] - p0[2];
    const cx = e1y * e2z - e1z * e2y;
    const cy = e1z * e2x - e1x * e2z;
    const cz = e1x * e2y - e1y * e2x;
    return (cx * n[0] + cy * n[1] + cz * n[2]) >= 0;
  }

  /* Prevent fract(integer) wraparound at bottom of vertically-oriented side textures (e.g. GRASS_SIDE) */
  function safeEndUv(scale) {
    const s = scale || 1;
    return s > 0.004 ? (s - 0.0015) : s;
  }

  class MeshBuilder {
    constructor() {
      this.verts = [];
      this.count = 0;
      this.currentTexId = -1;
      this._localOffset = null;
      this._localQuat = null;
    }

    setTex(texId) {
      this.currentTexId = (texId === null || texId === undefined) ? -1 : texId;
      return this;
    }

    setLocalTransform(cx, cy, cz, quat) {
      this._localOffset = [cx || 0, cy || 0, cz || 0];
      this._localQuat = quat || [0, 0, 0, 1];
      return this;
    }

    clearLocalTransform() {
      this._localOffset = null;
      this._localQuat = null;
      return this;
    }

    tri(p0, p1, p2, n, c, u0, u1, u2, emit) {
      const uv0 = u0 || [0, 0];
      const uv1 = u1 || [1, 0];
      const uv2 = u2 || [0, 1];
      const em = emit || 0;
      const tid = this.currentTexId;

      let a = p0, b = p1, d = p2, nn = n;
      if (this._localQuat && this._localOffset) {
        const q = this._localQuat;
        const o = this._localOffset;
        const ra = qRotVec(q, p0);
        const rb = qRotVec(q, p1);
        const rd = qRotVec(q, p2);
        a = [o[0] + ra[0], o[1] + ra[1], o[2] + ra[2]];
        b = [o[0] + rb[0], o[1] + rb[1], o[2] + rb[2]];
        d = [o[0] + rd[0], o[1] + rd[1], o[2] + rd[2]];
        nn = qRotVec(q, n);
      }

      this.verts.push(
        a[0], a[1], a[2], nn[0], nn[1], nn[2], c[0], c[1], c[2], uv0[0], uv0[1], em, tid,
        b[0], b[1], b[2], nn[0], nn[1], nn[2], c[0], c[1], c[2], uv1[0], uv1[1], em, tid,
        d[0], d[1], d[2], nn[0], nn[1], nn[2], c[0], c[1], c[2], uv2[0], uv2[1], em, tid
      );
      this.count += 3;
    }

    /* Outward-verified triangle */
    _triCCW(p0, p1, p2, n, c, u0, u1, u2, emit) {
      const uv0 = u0 || [0, 0];
      const uv1 = u1 || [1, 0];
      const uv2 = u2 || [0, 1];
      if (isCCW(p0, p1, p2, n)) {
        this.tri(p0, p1, p2, n, c, uv0, uv1, uv2, emit);
      } else {
        this.tri(p0, p2, p1, n, c, uv0, uv2, uv1, emit);
      }
    }

    /* Outward-verified quad with explicit per-vertex UVs */
    _quadUV(p0, p1, p2, p3, u0, u1, u2, u3, n, c, emit) {
      const em = emit || 0;
      if (isCCW(p0, p1, p2, n)) {
        this.tri(p0, p1, p2, n, c, u0, u1, u2, em);
        this.tri(p0, p2, p3, n, c, u0, u2, u3, em);
      } else {
        this.tri(p0, p3, p2, n, c, u0, u3, u2, em);
        this.tri(p0, p2, p1, n, c, u0, u2, u1, em);
      }
    }

    quad(p0, p1, p2, p3, n, c, uvScale, emit) {
      const uv = Array.isArray(uvScale) ? uvScale : (uvScale ? [uvScale, uvScale] : [1, 1]);
      const uMax = uv[0] || 1;
      const vMax = uv[1] !== undefined ? uv[1] : uMax;
      const u0 = [0, 0], u1 = [uMax, 0], u2 = [uMax, vMax], u3 = [0, vMax];
      this._quadUV(p0, p1, p2, p3, u0, u1, u2, u3, n, c, emit);
    }

    /* Side faces have top edge v=0 and bottom edge v=uvScale[1] (matches UNPACK_FLIP_Y_WEBGL=false) */
    box(cx, cy, cz, sx, sy, sz, rgb, emit, uvScale) {
      const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
      const x0 = cx - hx, x1 = cx + hx;
      const y0 = cy - hy, y1 = cy + hy;
      const z0 = cz - hz, z1 = cz + hz;
      const uv = Array.isArray(uvScale) ? uvScale : (uvScale ? [uvScale, uvScale] : [1, 1]);
      const su = safeEndUv(uv[0] || 1);
      const sv = safeEndUv(uv[1] !== undefined ? uv[1] : (uv[0] || 1));
      const em = emit || 0;

      // Side faces: top edge v=0, bottom edge v=sv
      this._quadUV([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, sv], [su, sv], [su, 0], [0, 0], [0, 0, 1], rgb, em);
      this._quadUV([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, sv], [su, sv], [su, 0], [0, 0], [0, 0, -1], rgb, em);
      this._quadUV([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [0, sv], [su, sv], [su, 0], [0, 0], [1, 0, 0], rgb, em);
      this._quadUV([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [0, sv], [su, sv], [su, 0], [0, 0], [-1, 0, 0], rgb, em);
      // Top & bottom faces
      this._quadUV([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 0], [su, 0], [su, sv], [0, sv], [0, 1, 0], rgb, em);
      this._quadUV([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, 0], [su, 0], [su, sv], [0, sv], [0, -1, 0], rgb, em);
    }

    /* Per-face textured box: texMap { top?, bottom?, side?, front?, back?, left?, right?, all? }
     * Side faces enforce top edge v=0, bottom edge v=uvScaleY so GRASS_SIDE grass overhang sits on top! */
    boxFaces(cx, cy, cz, sx, sy, sz, rgb, texMap, uvScaleXZ, uvScaleY, emit) {
      const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
      const x0 = cx - hx, x1 = cx + hx;
      const y0 = cy - hy, y1 = cy + hy;
      const z0 = cz - hz, z1 = cz + hz;
      const em = emit || 0;
      const tm = texMap || {};
      const prevTex = this.currentTexId;
      const fallback = tm.all !== undefined ? tm.all : prevTex;
      const sideDef = tm.side !== undefined ? tm.side : fallback;

      const tTop    = tm.top !== undefined ? tm.top : fallback;
      const tBottom = tm.bottom !== undefined ? tm.bottom : fallback;
      const tFront  = tm.front !== undefined ? tm.front : sideDef;
      const tBack   = tm.back !== undefined ? tm.back : sideDef;
      const tLeft   = tm.left !== undefined ? tm.left : sideDef;
      const tRight  = tm.right !== undefined ? tm.right : sideDef;

      const uxRaw = Array.isArray(uvScaleXZ) ? (uvScaleXZ[0] || 1) : (uvScaleXZ || 1);
      const uzRaw = Array.isArray(uvScaleXZ) ? (uvScaleXZ[1] !== undefined ? uvScaleXZ[1] : uxRaw) : (uvScaleXZ || 1);
      const vyRaw = Array.isArray(uvScaleY)
        ? (uvScaleY[1] !== undefined ? uvScaleY[1] : (uvScaleY[0] || 1))
        : (uvScaleY || 1);

      const ux = safeEndUv(uxRaw);
      const uz = safeEndUv(uzRaw);
      const vy = safeEndUv(vyRaw);

      // +Z Front (top edge y1 -> v=0, bottom edge y0 -> v=vy)
      this.setTex(tFront);
      this._quadUV([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, vy], [ux, vy], [ux, 0], [0, 0], [0, 0, 1], rgb, em);
      // -Z Back
      this.setTex(tBack);
      this._quadUV([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, vy], [ux, vy], [ux, 0], [0, 0], [0, 0, -1], rgb, em);
      // +X Left
      this.setTex(tLeft);
      this._quadUV([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [0, vy], [uz, vy], [uz, 0], [0, 0], [1, 0, 0], rgb, em);
      // -X Right
      this.setTex(tRight);
      this._quadUV([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [0, vy], [uz, vy], [uz, 0], [0, 0], [-1, 0, 0], rgb, em);
      // +Y Top
      this.setTex(tTop);
      this._quadUV([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 0], [ux, 0], [ux, uz], [0, uz], [0, 1, 0], rgb, em);
      // -Y Bottom
      this.setTex(tBottom);
      this._quadUV([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, 0], [ux, 0], [ux, uz], [0, uz], [0, -1, 0], rgb, em);

      this.currentTexId = prevTex;
      return this;
    }

    /* 45-deg armor slope: rot=0 has high back (-Z) and slopes down toward +Z; flip=true mirrors along Y */
    slope(cx, cy, cz, sx, sy, sz, rgb, rot, flip, emit) {
      const r = rot || 0;
      const fl = Boolean(flip);
      const em = emit || 0;
      const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
      const fy = fl ? -1 : 1;

      const pt = function (lx, ly, lz) {
        const p = rotY90(lx, lz, r);
        return [cx + p[0], cy + ly * fy, cz + p[1]];
      };
      const nr = function (nx, ny, nz) {
        const p = rotY90(nx, nz, r);
        return [p[0], ny * fy, p[1]];
      };

      // Back (-Z local)
      this._quadUV(pt(hx, -hy, -hz), pt(-hx, -hy, -hz), pt(-hx, hy, -hz), pt(hx, hy, -hz), [0, 0.998], [0.998, 0.998], [0.998, 0], [0, 0], nr(0, 0, -1), rgb, em);
      // Base (-Y when !flip, +Y when flip)
      this._quadUV(pt(-hx, -hy, -hz), pt(hx, -hy, -hz), pt(hx, -hy, hz), pt(-hx, -hy, hz), [0, 0], [0.998, 0], [0.998, 0.998], [0, 0.998], nr(0, -1, 0), rgb, em);
      // Sloped face (facing +Y, +Z in unflipped local space)
      const sn = norm3(0, sz, sy);
      this._quadUV(pt(-hx, -hy, hz), pt(hx, -hy, hz), pt(hx, hy, -hz), pt(-hx, hy, -hz), [0, 0.998], [0.998, 0.998], [0.998, 0], [0, 0], nr(sn[0], sn[1], sn[2]), rgb, em);
      // +X and -X triangular side cheeks
      this._triCCW(pt(hx, -hy, hz), pt(hx, -hy, -hz), pt(hx, hy, -hz), nr(1, 0, 0), rgb, [0, 0.998], [0.998, 0.998], [0.998, 0], em);
      this._triCCW(pt(-hx, -hy, -hz), pt(-hx, -hy, hz), pt(-hx, hy, -hz), nr(-1, 0, 0), rgb, [0, 0.998], [0.998, 0.998], [0, 0], em);
    }

    /* Inner concave corner slope: union of rot=0 and rot=1 slopes (7 watertight faces) */
    slopeInner(cx, cy, cz, sx, sy, sz, rgb, rot, flip) {
      const r = rot || 0;
      const fl = Boolean(flip);
      const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
      const fy = fl ? -1 : 1;

      const pt = function (lx, ly, lz) {
        const p = rotY90(lx, lz, r);
        return [cx + p[0], cy + ly * fy, cz + p[1]];
      };
      const nr = function (nx, ny, nz) {
        const p = rotY90(nx, nz, r);
        return [p[0], ny * fy, p[1]];
      };

      const b00 = pt(-hx, -hy, -hz), b10 = pt(hx, -hy, -hz), b11 = pt(hx, -hy, hz), b01 = pt(-hx, -hy, hz);
      const t00 = pt(-hx, hy, -hz),  t10 = pt(hx, hy, -hz),  t01 = pt(-hx, hy, hz);

      this.quad(b00, b10, b11, b01, nr(0, -1, 0), rgb, [0.998, 0.998]);
      this.quad(b10, b00, t00, t10, nr(0, 0, -1), rgb, [0.998, 0.998]);
      this.quad(b00, b01, t01, t00, nr(-1, 0, 0), rgb, [0.998, 0.998]);
      this._triCCW(t00, t01, t10, nr(0, 1, 0), rgb, [0, 0], [0, 0.998], [0.998, 0]);
      this._triCCW(b01, b11, t01, nr(0, 0, 1), rgb, [0, 0.998], [0.998, 0.998], [0, 0]);
      this._triCCW(b11, b10, t10, nr(1, 0, 0), rgb, [0, 0.998], [0.998, 0.998], [0.998, 0]);
      const diagN = norm3(sy * sz, sx * sz, sx * sy);
      this._triCCW(b11, t10, t01, nr(diagN[0], diagN[1], diagN[2]), rgb, [0.5, 0.998], [0.998, 0], [0, 0]);
    }

    /* Outer convex corner slope: intersection of rot=0 and rot=1 slopes (5 watertight faces) */
    slopeOuter(cx, cy, cz, sx, sy, sz, rgb, rot, flip) {
      const r = rot || 0;
      const fl = Boolean(flip);
      const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
      const fy = fl ? -1 : 1;

      const pt = function (lx, ly, lz) {
        const p = rotY90(lx, lz, r);
        return [cx + p[0], cy + ly * fy, cz + p[1]];
      };
      const nr = function (nx, ny, nz) {
        const p = rotY90(nx, nz, r);
        return [p[0], ny * fy, p[1]];
      };

      const b00 = pt(-hx, -hy, -hz), b10 = pt(hx, -hy, -hz), b11 = pt(hx, -hy, hz), b01 = pt(-hx, -hy, hz);
      const apex = pt(-hx, hy, -hz);

      this.quad(b00, b10, b11, b01, nr(0, -1, 0), rgb, [0.998, 0.998]);
      this._triCCW(b10, b00, apex, nr(0, 0, -1), rgb, [0, 0.998], [0.998, 0.998], [0.998, 0]);
      this._triCCW(b00, b01, apex, nr(-1, 0, 0), rgb, [0, 0.998], [0.998, 0.998], [0, 0]);
      const fn = norm3(0, sz, sy);
      this._triCCW(b01, b11, apex, nr(fn[0], fn[1], fn[2]), rgb, [0, 0.998], [0.998, 0.998], [0, 0]);
      const ln = norm3(sy, sx, 0);
      this._triCCW(b11, b10, apex, nr(ln[0], ln[1], ln[2]), rgb, [0, 0.998], [0.998, 0.998], [0.998, 0]);
    }

    /* Streamlined aerodynamic dual-taper wedge nose cone */
    wedgeNose(cx, cy, cz, sx, sy, sz, rgb, rot, flip) {
      const r = rot || 0;
      const fl = Boolean(flip);
      const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
      const tipX = hx * 0.16;
      const tipY = -hy + sy * 0.16;
      const fy = fl ? -1 : 1;

      const pt = function (lx, ly, lz) {
        const p = rotY90(lx, lz, r);
        return [cx + p[0], cy + ly * fy, cz + p[1]];
      };
      const nr = function (nx, ny, nz) {
        const p = rotY90(nx, nz, r);
        return [p[0], ny * fy, p[1]];
      };

      const bBL = pt(hx, -hy, -hz),  bBR = pt(-hx, -hy, -hz);
      const tBL = pt(hx, hy, -hz),   tBR = pt(-hx, hy, -hz);
      const fBL = pt(tipX, -hy, hz), fBR = pt(-tipX, -hy, hz);
      const fTL = pt(tipX, tipY, hz), fTR = pt(-tipX, tipY, hz);

      this.quad(bBL, bBR, tBR, tBL, nr(0, 0, -1), rgb, [0.998, 0.998]);
      this.quad(bBR, bBL, fBL, fBR, nr(0, -1, 0), rgb, [0.998, 0.998]);
      this.quad(fBR, fBL, fTL, fTR, nr(0, 0, 1), shadeRgb(rgb, 0.94), [0.998, 0.998]);
      const topN = norm3(0, sz, sy * 0.84);
      this.quad(fTR, fTL, tBL, tBR, nr(topN[0], topN[1], topN[2]), rgb, [0.998, 0.998]);
      const sideN = norm3(sz, sy * 0.14, (hx - tipX));
      this.quad(fBL, bBL, tBL, fTL, nr(sideN[0], sideN[1], sideN[2]), rgb, [0.998, 0.998]);
      this.quad(bBR, fBR, fTR, tBR, nr(-sideN[0], sideN[1], sideN[2]), rgb, [0.998, 0.998]);
    }

    /* Closed polygonal cylinder along axis 'x' | 'y' | 'z' */
    cylinder(cx, cy, cz, radius, length, segments, axis, rgb, emit) {
      const segs = Math.max(6, Math.floor(segments || 12));
      const ax = axis || 'y';
      const half = length * 0.5;
      const em = emit || 0;
      const capRgb = shadeRgb(rgb, 0.96);

      const mapPt = function (u, v, w) {
        if (ax === 'x') return [cx + w, cy + u, cz + v];
        if (ax === 'z') return [cx + u, cy + v, cz + w];
        return [cx + u, cy + w, cz + v];
      };
      const mapNorm = function (u, v, w) {
        if (ax === 'x') return [w, u, v];
        if (ax === 'z') return [u, v, w];
        return [u, w, v];
      };

      const capPosN = mapNorm(0, 0, 1);
      const capNegN = mapNorm(0, 0, -1);
      const centerPos = mapPt(0, 0, half);
      const centerNeg = mapPt(0, 0, -half);

      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1) / segs) * Math.PI * 2;
        const am = (a0 + a1) * 0.5;
        const c0 = Math.cos(a0), s0 = Math.sin(a0);
        const c1 = Math.cos(a1), s1 = Math.sin(a1);

        const p0Neg = mapPt(c0 * radius, s0 * radius, -half);
        const p1Neg = mapPt(c1 * radius, s1 * radius, -half);
        const p1Pos = mapPt(c1 * radius, s1 * radius, half);
        const p0Pos = mapPt(c0 * radius, s0 * radius, half);

        const sideN = mapNorm(Math.cos(am), Math.sin(am), 0);
        this.quad(p0Neg, p1Neg, p1Pos, p0Pos, sideN, rgb, [0.998, 0.998], em);

        this._triCCW(centerPos, p0Pos, p1Pos, capPosN, capRgb, [0.5, 0.5], [0.5 + c0 * 0.48, 0.5 + s0 * 0.48], [0.5 + c1 * 0.48, 0.5 + s1 * 0.48], em);
        this._triCCW(centerNeg, p1Neg, p0Neg, capNegN, capRgb, [0.5, 0.5], [0.5 + c1 * 0.48, 0.5 + s1 * 0.48], [0.5 + c0 * 0.48, 0.5 + s0 * 0.48], em);
      }
    }

    /* World ramp rising from yLow to yHigh along dir ('+z' | '-z' | '+x' | '-x') */
    worldRamp(cx, cz, sx, sz, yLow, yHigh, dir, rgb, sideRgb) {
      const sc = sideRgb || shadeRgb(rgb, 0.80);
      const x0 = cx - sx * 0.5, x1 = cx + sx * 0.5;
      const z0 = cz - sz * 0.5, z1 = cz + sz * 0.5;
      const h = yHigh - yLow;
      const uW = safeEndUv(Math.max(1, Math.round(sx / 3)));
      const uD = safeEndUv(Math.max(1, Math.round(sz / 3)));
      const uH = safeEndUv(Math.max(1, Math.round(Math.abs(h) / 3)));

      if (dir === '+z') {
        const nSlope = norm3(0, sz, -h);
        this.quad([x0, yLow, z0], [x1, yLow, z0], [x1, yHigh, z1], [x0, yHigh, z1], nSlope, rgb, [uW, uD]);
        this._quadUV([x0, yLow, z1], [x1, yLow, z1], [x1, yHigh, z1], [x0, yHigh, z1], [0, uH], [uW, uH], [uW, 0], [0, 0], [0, 0, 1], sc);
        this._triCCW([x1, yLow, z0], [x1, yLow, z1], [x1, yHigh, z1], [1, 0, 0], sc, [0, uH], [uD, uH], [uD, 0]);
        this._triCCW([x0, yLow, z1], [x0, yLow, z0], [x0, yHigh, z1], [-1, 0, 0], sc, [0, uH], [uD, uH], [0, 0]);
      } else if (dir === '-z') {
        const nSlope = norm3(0, sz, h);
        this.quad([x1, yLow, z1], [x0, yLow, z1], [x0, yHigh, z0], [x1, yHigh, z0], nSlope, rgb, [uW, uD]);
        this._quadUV([x1, yLow, z0], [x0, yLow, z0], [x0, yHigh, z0], [x1, yHigh, z0], [0, uH], [uW, uH], [uW, 0], [0, 0], [0, 0, -1], sc);
        this._triCCW([x1, yLow, z0], [x1, yLow, z1], [x1, yHigh, z0], [1, 0, 0], sc, [0, uH], [uD, uH], [0, 0]);
        this._triCCW([x0, yLow, z1], [x0, yLow, z0], [x0, yHigh, z0], [-1, 0, 0], sc, [0, uH], [uD, uH], [uD, 0]);
      } else if (dir === '+x') {
        const nSlope = norm3(-h, sx, 0);
        this.quad([x0, yLow, z1], [x0, yLow, z0], [x1, yHigh, z0], [x1, yHigh, z1], nSlope, rgb, [uD, uW]);
        this._quadUV([x1, yLow, z1], [x1, yLow, z0], [x1, yHigh, z0], [x1, yHigh, z1], [0, uH], [uD, uH], [uD, 0], [0, 0], [1, 0, 0], sc);
        this._triCCW([x0, yLow, z1], [x1, yLow, z1], [x1, yHigh, z1], [0, 0, 1], sc, [0, uH], [uW, uH], [uW, 0]);
        this._triCCW([x1, yLow, z0], [x0, yLow, z0], [x1, yHigh, z0], [0, 0, -1], sc, [0, uH], [uW, uH], [0, 0]);
      } else {
        const nSlope = norm3(h, sx, 0);
        this.quad([x1, yLow, z0], [x1, yLow, z1], [x0, yHigh, z1], [x0, yHigh, z0], nSlope, rgb, [uD, uW]);
        this._quadUV([x0, yLow, z0], [x0, yLow, z1], [x0, yHigh, z1], [x0, yHigh, z0], [0, uH], [uD, uH], [uD, 0], [0, 0], [-1, 0, 0], sc);
        this._triCCW([x0, yLow, z1], [x1, yLow, z1], [x0, yHigh, z1], [0, 0, 1], sc, [0, uH], [uW, uH], [0, 0]);
        this._triCCW([x1, yLow, z0], [x0, yLow, z0], [x0, yHigh, z0], [0, 0, -1], sc, [0, uH], [uW, uH], [uW, 0]);
      }
      this.quad([x0, yLow, z0], [x1, yLow, z0], [x1, yLow, z1], [x0, yLow, z1], [0, -1, 0], sc);
    }

    /* 3D Torus ring around axis ('x' | 'y' | 'z') for flight rings & hover halos */
    torusRing(cx, cy, cz, radius, tubeR, segments, axis, rgb, emit) {
      const majSegs = Math.max(10, Math.floor(segments || 20));
      const minSegs = 8;
      const ax = axis || 'z';
      const em = emit === undefined ? 0.85 : emit;

      const mapPt = function (u, v, w) {
        if (ax === 'x') return [cx + w, cy + u, cz + v];
        if (ax === 'y') return [cx + u, cy + w, cz + v];
        return [cx + u, cy + v, cz + w];
      };
      const mapNorm = function (u, v, w) {
        if (ax === 'x') return [w, u, v];
        if (ax === 'y') return [u, w, v];
        return [u, v, w];
      };

      const ringPt = function (a, b) {
        const rr = radius + tubeR * Math.cos(b);
        return mapPt(rr * Math.cos(a), rr * Math.sin(a), tubeR * Math.sin(b));
      };

      for (let i = 0; i < majSegs; i++) {
        const a0 = (i / majSegs) * Math.PI * 2;
        const a1 = ((i + 1) / majSegs) * Math.PI * 2;
        const am = (a0 + a1) * 0.5;
        for (let j = 0; j < minSegs; j++) {
          const b0 = (j / minSegs) * Math.PI * 2;
          const b1 = ((j + 1) / minSegs) * Math.PI * 2;
          const bm = (b0 + b1) * 0.5;
          const p00 = ringPt(a0, b0);
          const p10 = ringPt(a1, b0);
          const p11 = ringPt(a1, b1);
          const p01 = ringPt(a0, b1);
          const cb = Math.cos(bm);
          const n = norm3(cb * Math.cos(am), cb * Math.sin(am), Math.sin(bm));
          this.quad(p00, p10, p11, p01, mapNorm(n[0], n[1], n[2]), rgb, [0.998, 0.998], em);
        }
      }
    }

    build(gl) {
      if (this.count === 0) return null;
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this.verts), gl.STATIC_DRAW);
      return { buffer: buf, count: this.count };
    }
  }

  /* Procedural UV Sphere & Cone builders for shared renderer primitives (52B format, aTexId=-1) */
  function buildUnitSphere(gl, latSegs, lonSegs) {
    const mb = new MeshBuilder();
    mb.setTex(-1);
    const white = [1, 1, 1];
    for (let lat = 0; lat < latSegs; lat++) {
      const t0 = (lat / latSegs) * Math.PI;
      const t1 = ((lat + 1) / latSegs) * Math.PI;
      const tm = (t0 + t1) * 0.5;
      const y0 = Math.cos(t0), r0 = Math.sin(t0);
      const y1 = Math.cos(t1), r1 = Math.sin(t1);
      for (let lon = 0; lon < lonSegs; lon++) {
        const p0 = (lon / lonSegs) * Math.PI * 2;
        const p1 = ((lon + 1) / lonSegs) * Math.PI * 2;
        const pm = (p0 + p1) * 0.5;
        const v00 = [r0 * Math.cos(p0), y0, r0 * Math.sin(p0)];
        const v10 = [r0 * Math.cos(p1), y0, r0 * Math.sin(p1)];
        const v11 = [r1 * Math.cos(p1), y1, r1 * Math.sin(p1)];
        const v01 = [r1 * Math.cos(p0), y1, r1 * Math.sin(p0)];
        const n = [Math.sin(tm) * Math.cos(pm), Math.cos(tm), Math.sin(tm) * Math.sin(pm)];
        if (lat === 0) {
          mb._triCCW(v00, v11, v01, n, white);
        } else if (lat === latSegs - 1) {
          mb._triCCW(v00, v10, v01, n, white);
        } else {
          mb.quad(v00, v10, v11, v01, n, white);
        }
      }
    }
    return mb.build(gl);
  }

  /* Unit cone: base circle (radius 1) at z=0, apex at z=+1 along +Z */
  function buildUnitCone(gl, segs) {
    const mb = new MeshBuilder();
    mb.setTex(-1);
    const white = [1, 1, 1];
    const apex = [0, 0, 1];
    const baseCenter = [0, 0, 0];
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const am = (a0 + a1) * 0.5;
      const p0 = [Math.cos(a0), Math.sin(a0), 0];
      const p1 = [Math.cos(a1), Math.sin(a1), 0];
      const sideN = norm3(Math.cos(am), Math.sin(am), 1.0);
      mb._triCCW(p0, p1, apex, sideN, white, [0, 0], [1, 0], [0.5, 1], 0.85);
      mb._triCCW(baseCenter, p1, p0, [0, 0, -1], white, [0.5, 0.5], [1, 0], [0, 0], 0.85);
    }
    return mb.build(gl);
  }

  /* v4.0 WebGL1 Shaders: 52B stride with aTexId + 4x4 offline atlas sampling (pad=0.002) + softened textured bevel */
  const VERT_SRC = `
    attribute vec3 aPos;
    attribute vec3 aNormal;
    attribute vec3 aColor;
    attribute vec2 aUv;
    attribute float aEmit;
    attribute float aTexId;

    uniform mat4 uViewProj;
    uniform mat4 uModel;
    uniform mat4 uNormalMat;

    varying vec3 vNormal;
    varying vec3 vColor;
    varying vec2 vUv;
    varying float vEmit;
    varying float vTexId;
    varying vec3 vWorldPos;

    void main() {
      vec4 wp = uModel * vec4(aPos, 1.0);
      vWorldPos = wp.xyz;
      vNormal = normalize((uNormalMat * vec4(aNormal, 0.0)).xyz);
      vColor = aColor;
      vUv = aUv;
      vEmit = aEmit;
      vTexId = aTexId;
      gl_Position = uViewProj * wp;
    }
  `;

  const FRAG_SRC = `
    precision mediump float;

    varying vec3 vNormal;
    varying vec3 vColor;
    varying vec2 vUv;
    varying float vEmit;
    varying float vTexId;
    varying vec3 vWorldPos;

    uniform sampler2D uAtlas;
    uniform vec3 uSunDir;
    uniform vec3 uSunColor;
    uniform vec3 uSkyColor;
    uniform vec3 uGroundColor;
    uniform vec3 uFogColor;
    uniform float uFogStart;
    uniform float uFogEnd;
    uniform vec3 uEyePos;
    uniform float uFlash;
    uniform float uAlpha;
    uniform vec3 uTint;
    uniform float uBevel;
    uniform float uUnlit;
    uniform float uShadow;

    void main() {
      if (uShadow > 0.5) {
        vec2 c = vUv - vec2(0.5);
        float d = length(c) * 2.0;
        float a = (1.0 - smoothstep(0.24, 1.0, d)) * uAlpha;
        if (a < 0.008) discard;
        gl_FragColor = vec4(0.04, 0.06, 0.13, a);
        return;
      }

      vec3 baseCol = vColor * uTint;
      float hasTex = step(-0.5, vTexId);
      if (hasTex > 0.5) {
        float tid = floor(vTexId + 0.5);
        float col = mod(tid, 4.0);
        float row = floor(tid / 4.0);
        vec2 localUv = fract(vUv);
        float pad = 0.002;
        vec2 tileUv = (vec2(col, row) + mix(vec2(pad), vec2(1.0 - pad), localUv)) * 0.25;
        baseCol *= texture2D(uAtlas, tileUv).rgb;
      }

      // Procedural voxel micro-bevel shading (softened when pixel texture is active)
      float edgeShade = 1.0;
      float effBevel = uBevel * mix(1.0, 0.36, hasTex);
      if (effBevel > 0.03) {
        vec2 f = fract(vUv);
        vec2 d = min(f, 1.0 - f);
        float border = min(d.x, d.y);
        float seam = smoothstep(0.0, 0.048, border);
        float innerRim = smoothstep(0.048, 0.10, border) - seam;
        float s = mix(0.83, 1.0, seam) + innerRim * 0.055;
        edgeShade = mix(1.0, s, effBevel);
      }

      vec3 finalCol;
      if (uUnlit > 0.5 || vEmit > 0.88) {
        finalCol = baseCol * (1.0 + vEmit * 0.34);
      } else {
        vec3 n = normalize(vNormal);
        float ndl = max(dot(n, uSunDir), 0.0);
        float diff = smoothstep(-0.08, 1.0, ndl) * 0.70 + ndl * 0.30;

        // Sky / ground hemisphere fill
        float hemi = n.y * 0.5 + 0.5;
        vec3 amb = mix(uGroundColor, uSkyColor, hemi) * 0.62;

        // Subtle crisp Blinn-Phong specular highlight + Fresnel rim
        vec3 viewDir = normalize(uEyePos - vWorldPos);
        vec3 halfDir = normalize(uSunDir + viewDir);
        float spec = pow(max(dot(n, halfDir), 0.0), 26.0) * 0.14 * ndl;
        float rim = pow(1.0 - max(dot(viewDir, n), 0.0), 3.0) * 0.22;

        vec3 lit = baseCol * edgeShade * (amb + uSunColor * diff) + uSunColor * spec + uSkyColor * rim * 0.44;
        finalCol = mix(lit, baseCol * 1.28, vEmit * 0.68);
      }

      // Hit white-gold flash
      finalCol = mix(finalCol, vec3(1.0, 0.98, 0.90), uFlash);

      // Atmospheric distance fog
      float dist = length(vWorldPos - uEyePos);
      float fog = clamp((dist - uFogStart) / max(1.0, uFogEnd - uFogStart), 0.0, 1.0);
      float fogResist = max(uUnlit * 0.55, vEmit * 0.45);
      finalCol = mix(finalCol, uFogColor, fog * (1.0 - fogResist));

      gl_FragColor = vec4(finalCol, uAlpha);
    }
  `;

  function compileShader(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(s) || 'WebGL Shader compilation failed');
    }
    return s;
  }

  class VoxelRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      const gl = canvas.getContext('webgl', {
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
      if (!gl) throw new Error('浏览器未启用 WebGL，无法启动 3D 渲染');
      this.gl = gl;

      const prog = gl.createProgram();
      gl.attachShader(prog, compileShader(gl, gl.VERTEX_SHADER, VERT_SRC));
      gl.attachShader(prog, compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(prog) || 'WebGL Program link failed');
      }
      this.prog = prog;
      gl.useProgram(prog);

      this.attribs = {
        pos: gl.getAttribLocation(prog, 'aPos'),
        normal: gl.getAttribLocation(prog, 'aNormal'),
        color: gl.getAttribLocation(prog, 'aColor'),
        uv: gl.getAttribLocation(prog, 'aUv'),
        emit: gl.getAttribLocation(prog, 'aEmit'),
        texId: gl.getAttribLocation(prog, 'aTexId'),
      };
      this.uniforms = {
        viewProj: gl.getUniformLocation(prog, 'uViewProj'),
        model: gl.getUniformLocation(prog, 'uModel'),
        normalMat: gl.getUniformLocation(prog, 'uNormalMat'),
        atlas: gl.getUniformLocation(prog, 'uAtlas'),
        sunDir: gl.getUniformLocation(prog, 'uSunDir'),
        sunColor: gl.getUniformLocation(prog, 'uSunColor'),
        skyColor: gl.getUniformLocation(prog, 'uSkyColor'),
        groundColor: gl.getUniformLocation(prog, 'uGroundColor'),
        fogColor: gl.getUniformLocation(prog, 'uFogColor'),
        fogStart: gl.getUniformLocation(prog, 'uFogStart'),
        fogEnd: gl.getUniformLocation(prog, 'uFogEnd'),
        eyePos: gl.getUniformLocation(prog, 'uEyePos'),
        flash: gl.getUniformLocation(prog, 'uFlash'),
        alpha: gl.getUniformLocation(prog, 'uAlpha'),
        tint: gl.getUniformLocation(prog, 'uTint'),
        bevel: gl.getUniformLocation(prog, 'uBevel'),
        unlit: gl.getUniformLocation(prog, 'uUnlit'),
        shadow: gl.getUniformLocation(prog, 'uShadow'),
      };

      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      // Initialize offline 4x4 texture atlas on TEXTURE0 (1x1 white placeholder -> Base64 ATLAS_URI)
      this.atlasLoaded = false;
      this.atlasTex = this._initAtlasTexture(gl);
      gl.uniform1i(this.uniforms.atlas, 0);

      // Pre-built shared geometry primitives (52B stride, aTexId = -1)
      const uc = new MeshBuilder();
      uc.setTex(-1).box(0, 0, 0, 1, 1, 1, [1, 1, 1]);
      this.unitCube = uc.build(gl);

      const fq = new MeshBuilder();
      fq.setTex(-1).quad([-0.5, 0, -0.5], [-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 0, -0.5], [0, 1, 0], [1, 1, 1]);
      this.flatQuad = fq.build(gl);

      this.sphereMesh = buildUnitSphere(gl, 10, 16);
      this.coneMesh = buildUnitCone(gl, 12);

      const rm = new MeshBuilder();
      rm.setTex(-1).torusRing(0, 0, 0, 1.0, 0.10, 24, 'y', [1, 1, 1], 0.92);
      this.ringMesh = rm.build(gl);

      this.width = 1;
      this.height = 1;
      this.eye = [0, 12, -20];
      this.target = [0, 1, 0];
      const M = getMat4();
      this.view = M.identity();
      this.proj = M.identity();
      this.viewProj = M.identity();
      this.invViewProj = M.identity();

      this.resize();
      this.setTheme({
        sky: [0.46, 0.74, 0.96],
        fog: [0.74, 0.85, 0.95],
        sun: [1.05, 0.97, 0.86],
        sunDir: [0.54, 0.84, 0.36],
        ground: [0.48, 0.54, 0.62],
        fogStart: 105,
        fogEnd: 360,
      });
    }

    _initAtlasTexture(gl) {
      const tex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      // 1x1 pure white fallback prevents black frames before async Base64 image decode finishes
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      const self = this;
      const uri = global.BC_TEXTURES && global.BC_TEXTURES.ATLAS_URI;
      if (uri && typeof global.Image !== 'undefined') {
        const img = new global.Image();
        img.onload = function () {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          // No generateMipmap: prevents 4x4 atlas cross-tile bleeding in WebGL1
          self.atlasLoaded = true;
        };
        img.src = uri;
      }
      return tex;
    }

    setTheme(theme) {
      const gl = this.gl;
      this.theme = theme;
      gl.useProgram(this.prog);
      const sd = theme.sunDir || [0.5, 0.8, 0.35];
      const l = Math.hypot(sd[0], sd[1], sd[2]) || 1;
      gl.uniform3f(this.uniforms.sunDir, sd[0] / l, sd[1] / l, sd[2] / l);
      gl.uniform3fv(this.uniforms.sunColor, theme.sun || [1, 0.96, 0.86]);
      gl.uniform3fv(this.uniforms.skyColor, theme.sky || [0.48, 0.76, 0.98]);
      gl.uniform3fv(this.uniforms.groundColor, theme.ground || [0.48, 0.54, 0.62]);
      gl.uniform3fv(this.uniforms.fogColor, theme.fog || [0.75, 0.85, 0.96]);
      gl.uniform1f(this.uniforms.fogStart, theme.fogStart !== undefined ? theme.fogStart : 100);
      gl.uniform1f(this.uniforms.fogEnd, theme.fogEnd !== undefined ? theme.fogEnd : 360);
    }

    resize() {
      const dpr = Math.min(global.devicePixelRatio || 1, 2);
      const cw = this.canvas.clientWidth || global.innerWidth || 1;
      const ch = this.canvas.clientHeight || global.innerHeight || 1;
      const w = Math.max(1, Math.floor(cw * dpr));
      const h = Math.max(1, Math.floor(ch * dpr));
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
      }
      this.width = cw;
      this.height = ch;
      this.gl.viewport(0, 0, w, h);
    }

    setCamera(eye, target, fovDeg, up) {
      const M = getMat4();
      this.eye = eye;
      this.target = target;
      const aspect = Math.max(0.2, this.width / Math.max(1, this.height));
      const fov = (fovDeg === undefined ? 58 : fovDeg) * Math.PI / 180;
      // Extended far clip to 640m to cleanly cover v4.0 expanded 370m maps & distant mountains
      this.proj = M.perspective(fov, aspect, 0.22, 640);
      this.view = M.lookAt(eye, target, up || [0, 1, 0]);
      this.viewProj = M.multiply(this.proj, this.view);
      this.invViewProj = M.invert(this.viewProj);
    }

    beginFrame() {
      const gl = this.gl;
      const c = (this.theme && this.theme.sky) ? this.theme.sky : [0.1, 0.14, 0.22];
      gl.clearColor(c[0], c[1], c[2], 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(this.prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
      gl.uniform1i(this.uniforms.atlas, 0);
      gl.uniformMatrix4fv(this.uniforms.viewProj, false, this.viewProj);
      gl.uniform3fv(this.uniforms.eyePos, this.eye);
    }

    _bind(mesh) {
      const gl = this.gl;
      const stride = 52; // 13 floats: pos(3) + normal(3) + color(3) + uv(2) + emit(1) + texId(1)
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
      gl.enableVertexAttribArray(this.attribs.pos);
      gl.vertexAttribPointer(this.attribs.pos, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(this.attribs.normal);
      gl.vertexAttribPointer(this.attribs.normal, 3, gl.FLOAT, false, stride, 12);
      gl.enableVertexAttribArray(this.attribs.color);
      gl.vertexAttribPointer(this.attribs.color, 3, gl.FLOAT, false, stride, 24);
      gl.enableVertexAttribArray(this.attribs.uv);
      gl.vertexAttribPointer(this.attribs.uv, 2, gl.FLOAT, false, stride, 36);
      gl.enableVertexAttribArray(this.attribs.emit);
      gl.vertexAttribPointer(this.attribs.emit, 1, gl.FLOAT, false, stride, 44);
      if (this.attribs.texId >= 0) {
        gl.enableVertexAttribArray(this.attribs.texId);
        gl.vertexAttribPointer(this.attribs.texId, 1, gl.FLOAT, false, stride, 48);
      }
    }

    drawMesh(mesh, modelMat, opts) {
      if (!mesh || !mesh.buffer || !mesh.count) return;
      const gl = this.gl;
      const o = opts || {};

      const disableDepthWrite = o.depthWrite === false || Boolean(o.shadow);
      const isDoubleSided = Boolean(o.doubleSided);
      const isAdditive = Boolean(o.additive);

      if (disableDepthWrite) gl.depthMask(false);
      if (isDoubleSided) gl.disable(gl.CULL_FACE);
      if (isAdditive) gl.blendFunc(gl.SRC_ALPHA, gl.ONE);

      this._bind(mesh);
      gl.uniformMatrix4fv(this.uniforms.model, false, modelMat);
      gl.uniformMatrix4fv(this.uniforms.normalMat, false, o.normalMat || modelMat);
      gl.uniform1f(this.uniforms.flash, o.flash || 0);
      gl.uniform1f(this.uniforms.alpha, o.alpha !== undefined ? o.alpha : 1);
      gl.uniform3fv(this.uniforms.tint, o.tint || [1, 1, 1]);
      gl.uniform1f(this.uniforms.bevel, o.bevel === false ? 0 : (typeof o.bevel === 'number' ? o.bevel : 1));
      gl.uniform1f(this.uniforms.unlit, o.unlit ? 1 : 0);
      gl.uniform1f(this.uniforms.shadow, o.shadow ? 1 : 0);

      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);

      if (isAdditive) gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      if (isDoubleSided) gl.enable(gl.CULL_FACE);
      if (disableDepthWrite) gl.depthMask(true);
    }

    _buildModelAndNormal(x, y, z, sx, sy, sz, opts) {
      const M = getMat4();
      const o = opts || {};
      if (o.quat) {
        return {
          model: M.fromQuatTranslation(o.quat, [x, y, z], sx, sy, sz),
          normal: M.fromQuat(o.quat),
        };
      }
      const yaw = o.yaw || 0, pitch = o.pitch || 0, roll = o.roll || 0;
      return {
        model: M.trs(x, y, z, yaw, pitch, sx, sy, sz, roll),
        normal: M.trs(0, 0, 0, yaw, pitch, 1, 1, 1, roll),
      };
    }

    drawCube(x, y, z, sx, sy, sz, rgb, opts) {
      const o = opts || {};
      const col = typeof rgb === 'string' ? hexToRgb(rgb) : (rgb || [1, 1, 1]);
      const mats = this._buildModelAndNormal(x, y, z, sx, sy, sz, o);
      this.drawMesh(this.unitCube, mats.model, {
        normalMat: mats.normal,
        tint: col,
        flash: o.flash || 0,
        alpha: o.alpha !== undefined ? o.alpha : 1,
        bevel: o.bevel !== undefined ? o.bevel : true,
        unlit: Boolean(o.unlit),
        doubleSided: Boolean(o.doubleSided),
        depthWrite: o.depthWrite,
        additive: Boolean(o.additive),
      });
    }

    drawSphere(x, y, z, radius, rgb, opts) {
      const o = opts || {};
      const col = typeof rgb === 'string' ? hexToRgb(rgb) : (rgb || [1, 1, 1]);
      const rx = Array.isArray(radius) ? radius[0] : radius;
      const ry = Array.isArray(radius) ? radius[1] : radius;
      const rz = Array.isArray(radius) ? radius[2] : radius;
      const mats = this._buildModelAndNormal(x, y, z, rx, ry, rz, o);
      this.drawMesh(this.sphereMesh, mats.model, {
        normalMat: mats.normal,
        tint: col,
        flash: o.flash || 0,
        alpha: o.alpha !== undefined ? o.alpha : 1,
        bevel: o.bevel !== undefined ? o.bevel : 0,
        unlit: Boolean(o.unlit),
        doubleSided: Boolean(o.doubleSided),
        depthWrite: o.depthWrite,
        additive: Boolean(o.additive),
      });
    }

    drawCone(x, y, z, radius, length, rgb, quatOrOpts) {
      const col = typeof rgb === 'string' ? hexToRgb(rgb) : (rgb || [1, 0.65, 0.2]);
      let o;
      if (Array.isArray(quatOrOpts) && quatOrOpts.length === 4) {
        o = { quat: quatOrOpts, unlit: true, bevel: 0 };
      } else {
        o = quatOrOpts || {};
      }
      const mats = this._buildModelAndNormal(x, y, z, radius, radius, length, o);
      this.drawMesh(this.coneMesh, mats.model, {
        normalMat: mats.normal,
        tint: col,
        flash: o.flash || 0,
        alpha: o.alpha !== undefined ? o.alpha : 1,
        bevel: o.bevel !== undefined ? o.bevel : 0,
        unlit: o.unlit !== undefined ? Boolean(o.unlit) : true,
        doubleSided: o.doubleSided !== undefined ? Boolean(o.doubleSided) : true,
        depthWrite: o.depthWrite,
        additive: Boolean(o.additive),
      });
    }

    drawShadow(x, y, z, sx, sz, alpha) {
      const M = getMat4();
      const a = alpha !== undefined ? alpha : 0.34;
      this.drawMesh(this.flatQuad, M.trs(x, y + 0.04, z, 0, 0, sx, 1, sz, 0), {
        alpha: a,
        unlit: true,
        bevel: 0,
        shadow: true,
        depthWrite: false,
      });
    }

    deleteMesh(mesh) {
      if (mesh && mesh.buffer) {
        this.gl.deleteBuffer(mesh.buffer);
        mesh.buffer = null;
        mesh.count = 0;
      }
    }

    screenToRay(sx, sy) {
      const nx = (sx / Math.max(1, this.width)) * 2 - 1;
      const ny = 1 - (sy / Math.max(1, this.height)) * 2;
      const m = this.invViewProj;
      const unp = function (x, y, z) {
        const w = (m[3] * x + m[7] * y + m[11] * z + m[15]) || 1;
        return [
          (m[0] * x + m[4] * y + m[8] * z + m[12]) / w,
          (m[1] * x + m[5] * y + m[9] * z + m[13]) / w,
          (m[2] * x + m[6] * y + m[10] * z + m[14]) / w,
        ];
      };
      const p0 = unp(nx, ny, -1);
      const p1 = unp(nx, ny, 1);
      const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
      const l = Math.hypot(dx, dy, dz) || 1;
      return { origin: p0, dir: [dx / l, dy / l, dz / l] };
    }

    intersectPlaneY(ray, y) {
      const py = y || 0;
      if (Math.abs(ray.dir[1]) < 1e-4) return null;
      const t = (py - ray.origin[1]) / ray.dir[1];
      if (t < 0) return null;
      return [ray.origin[0] + ray.dir[0] * t, py, ray.origin[2] + ray.dir[2] * t];
    }

    raycastBox(ray, minX, minY, minZ, maxX, maxY, maxZ) {
      if (global.BC_MATH && global.BC_MATH.raycastAABB) {
        const hit = global.BC_MATH.raycastAABB(ray.origin, ray.dir, minX, minY, minZ, maxX, maxY, maxZ);
        return hit ? { t: hit.t, normal: hit.normal } : null;
      }
      const ox = ray.origin[0], oy = ray.origin[1], oz = ray.origin[2];
      const dx = ray.dir[0], dy = ray.dir[1], dz = ray.dir[2];
      let tmin = -Infinity, tmax = Infinity;
      let nx = 0, ny = 0, nz = 0;
      const checkAxis = function (o, d, mn, mx, ax) {
        if (Math.abs(d) < 1e-6) return o >= mn && o <= mx;
        let t1 = (mn - o) / d, t2 = (mx - o) / d, s = -1;
        if (t1 > t2) {
          const tmp = t1; t1 = t2; t2 = tmp; s = 1;
        }
        if (t1 > tmin) {
          tmin = t1;
          nx = ax === 0 ? s : 0;
          ny = ax === 1 ? s : 0;
          nz = ax === 2 ? s : 0;
        }
        tmax = Math.min(tmax, t2);
        return tmin <= tmax;
      };
      if (!checkAxis(ox, dx, minX, maxX, 0) || !checkAxis(oy, dy, minY, maxY, 1) || !checkAxis(oz, dz, minZ, maxZ, 2)) {
        return null;
      }
      if (tmin < 0) return null;
      return { t: tmin, normal: [nx, ny, nz] };
    }

    projectToScreen(x, y, z) {
      const m = this.viewProj;
      const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
      const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
      const cz = m[2] * x + m[6] * y + m[10] * z + m[14];
      const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (cw <= 0.1) return { x: -100, y: -100, visible: false, depth: 999 };
      return {
        x: ((cx / cw) * 0.5 + 0.5) * this.width,
        y: (0.5 - (cy / cw) * 0.5) * this.height,
        visible: (cz / cw) >= -1 && (cz / cw) <= 1,
        depth: cw,
      };
    }
  }

  global.BC_RENDERER = {
    hexToRgb: hexToRgb,
    shadeRgb: shadeRgb,
    MeshBuilder: MeshBuilder,
    VoxelRenderer: VoxelRenderer,
  };
})(window);
