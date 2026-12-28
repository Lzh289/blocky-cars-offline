(function (global) {
  'use strict';

  var TWO_PI = Math.PI * 2;

  function clamp(v, min, max) {
    return v < min ? min : (v > max ? max : v);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function normAngle(rad) {
    var a = (rad + Math.PI) % TWO_PI;
    if (a < 0) a += TWO_PI;
    return a - Math.PI;
  }

  function lerpAngle(a, b, t) {
    var d = normAngle(b - a);
    return normAngle(a + d * t);
  }

  function rotY90(x, z, rot) {
    var r = ((rot | 0) % 4 + 4) % 4;
    if (r === 1) return [z, -x];
    if (r === 2) return [-x, -z];
    if (r === 3) return [-z, x];
    return [x, z];
  }

  function rotToDirLocal(rot) {
    var r = ((rot | 0) % 4 + 4) % 4;
    if (r === 1) return [1, 0, 0];
    if (r === 2) return [0, 0, -1];
    if (r === 3) return [-1, 0, 0];
    return [0, 0, 1];
  }

  // ==================== Vec3 ====================
  var Vec3 = {
    create: function (x, y, z) {
      return [x || 0, y || 0, z || 0];
    },

    clone: function (v) {
      return [v[0], v[1], v[2]];
    },

    add: function (a, b) {
      return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
    },

    sub: function (a, b) {
      return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    },

    scale: function (v, s) {
      return [v[0] * s, v[1] * s, v[2] * s];
    },

    addScaled: function (a, b, s) {
      return [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
    },

    dot: function (a, b) {
      return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    },

    cross: function (a, b) {
      return [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
      ];
    },

    lenSq: function (v) {
      return v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
    },

    len: function (v) {
      return Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
    },

    norm: function (v) {
      var l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
      if (l < 1e-9 || !isFinite(l)) return [0, 0, 0];
      var inv = 1 / l;
      return [v[0] * inv, v[1] * inv, v[2] * inv];
    },

    dist: function (a, b) {
      var dx = a[0] - b[0];
      var dy = a[1] - b[1];
      var dz = a[2] - b[2];
      return Math.sqrt(dx * dx + dy * dy + dz * dz);
    },

    lerp: function (a, b, t) {
      return [
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t,
      ];
    },

    clampLen: function (v, maxLen) {
      var lsq = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
      if (lsq <= maxLen * maxLen || maxLen < 0) return [v[0], v[1], v[2]];
      var l = Math.sqrt(lsq);
      if (l < 1e-9) return [0, 0, 0];
      var s = maxLen / l;
      return [v[0] * s, v[1] * s, v[2] * s];
    },
  };

  // ==================== Quat [x, y, z, w] ====================
  // Represents local -> world rotation.
  // Euler convention: intrinsic Y(yaw) -> X(pitch) -> Z(roll)
  //   +yaw around +Y turns +Z toward +X (left)
  //   +pitch around +X pitches +Z toward -Y (nose down)
  //   +roll around +Z banks right (+X left wing up, -X right wing down)
  var Quat = {
    identity: function () {
      return [0, 0, 0, 1];
    },

    clone: function (q) {
      return [q[0], q[1], q[2], q[3]];
    },

    norm: function (q) {
      var l = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]);
      if (l < 1e-10 || !isFinite(l)) return [0, 0, 0, 1];
      var inv = 1 / l;
      return [q[0] * inv, q[1] * inv, q[2] * inv, q[3] * inv];
    },

    conjugate: function (q) {
      return [-q[0], -q[1], -q[2], q[3]];
    },

    mul: function (a, b) {
      var ax = a[0], ay = a[1], az = a[2], aw = a[3];
      var bx = b[0], by = b[1], bz = b[2], bw = b[3];
      return [
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz,
      ];
    },

    fromAxisAngle: function (axis, rad) {
      var ax = axis[0], ay = axis[1], az = axis[2];
      var l = Math.sqrt(ax * ax + ay * ay + az * az);
      if (l < 1e-9 || !isFinite(l)) return [0, 0, 0, 1];
      var half = rad * 0.5;
      var s = Math.sin(half) / l;
      return [ax * s, ay * s, az * s, Math.cos(half)];
    },

    fromEuler: function (yaw, pitch, roll) {
      var hy = (yaw || 0) * 0.5;
      var hp = (pitch || 0) * 0.5;
      var hr = (roll || 0) * 0.5;
      var cy = Math.cos(hy), sy = Math.sin(hy);
      var cp = Math.cos(hp), sp = Math.sin(hp);
      var cr = Math.cos(hr), sr = Math.sin(hr);
      // q = qY * qX * qZ
      return [
        cy * sp * cr + sy * cp * sr,
        sy * cp * cr - cy * sp * sr,
        cy * cp * sr - sy * sp * cr,
        cy * cp * cr + sy * sp * sr,
      ];
    },

    toEuler: function (q) {
      var qx = q[0], qy = q[1], qz = q[2], qw = q[3];
      // From R = Ry(yaw) * Rx(pitch) * Rz(roll):
      // R12 = -sin(pitch) = 2*(qy*qz - qw*qx)
      var sinPitch = clamp(2 * (qw * qx - qy * qz), -1, 1);
      var pitch = Math.asin(sinPitch);
      var yaw, roll;
      if (Math.abs(sinPitch) < 0.99995) {
        var r02 = 2 * (qx * qz + qw * qy);
        var r22 = 1 - 2 * (qx * qx + qy * qy);
        yaw = Math.atan2(r02, r22);
        var r10 = 2 * (qx * qy + qw * qz);
        var r11 = 1 - 2 * (qx * qx + qz * qz);
        roll = Math.atan2(r10, r11);
      } else {
        // Gimbal lock fallback: set roll = 0 and recover yaw from R00 & R20
        var r00 = 1 - 2 * (qy * qy + qz * qz);
        var r20 = 2 * (qx * qz - qw * qy);
        yaw = Math.atan2(-r20, r00);
        roll = 0;
      }
      return { yaw: yaw, pitch: pitch, roll: roll };
    },

    rotateVec3: function (q, v) {
      var qx = q[0], qy = q[1], qz = q[2], qw = q[3];
      var vx = v[0], vy = v[1], vz = v[2];
      var tx = 2 * (qy * vz - qz * vy);
      var ty = 2 * (qz * vx - qx * vz);
      var tz = 2 * (qx * vy - qy * vx);
      return [
        vx + qw * tx + (qy * tz - qz * ty),
        vy + qw * ty + (qz * tx - qx * tz),
        vz + qw * tz + (qx * ty - qy * tx),
      ];
    },

    invRotateVec3: function (q, v) {
      var qx = -q[0], qy = -q[1], qz = -q[2], qw = q[3];
      var vx = v[0], vy = v[1], vz = v[2];
      var tx = 2 * (qy * vz - qz * vy);
      var ty = 2 * (qz * vx - qx * vz);
      var tz = 2 * (qx * vy - qy * vx);
      return [
        vx + qw * tx + (qy * tz - qz * ty),
        vy + qw * ty + (qz * tx - qx * tz),
        vz + qw * tz + (qx * ty - qy * tx),
      ];
    },

    integrate: function (q, angVelWorld, dt) {
      var wx = angVelWorld[0], wy = angVelWorld[1], wz = angVelWorld[2];
      var wLen = Math.sqrt(wx * wx + wy * wy + wz * wz);
      if (wLen < 1e-8 || !dt) {
        return Quat.norm(q);
      }
      // Exponential map integration (exact for constant omega, matches q + 0.5*dt*[w,0]*q to O(dt^2))
      var halfAngle = 0.5 * wLen * dt;
      var s = Math.sin(halfAngle) / wLen;
      var c = Math.cos(halfAngle);
      var sx = wx * s, sy = wy * s, sz = wz * s;
      var qx = q[0], qy = q[1], qz = q[2], qw = q[3];
      var nx = c * qx + sx * qw + sy * qz - sz * qy;
      var ny = c * qy - sx * qz + sy * qw + sz * qx;
      var nz = c * qz + sx * qy - sy * qx + sz * qw;
      var nw = c * qw - sx * qx - sy * qy - sz * qz;
      var l = Math.sqrt(nx * nx + ny * ny + nz * nz + nw * nw);
      if (l < 1e-10 || !isFinite(l)) return [0, 0, 0, 1];
      var inv = 1 / l;
      return [nx * inv, ny * inv, nz * inv, nw * inv];
    },

    slerp: function (a, b, t) {
      var ax = a[0], ay = a[1], az = a[2], aw = a[3];
      var bx = b[0], by = b[1], bz = b[2], bw = b[3];
      var dot = ax * bx + ay * by + az * bz + aw * bw;
      if (dot < 0) {
        dot = -dot;
        bx = -bx; by = -by; bz = -bz; bw = -bw;
      }
      if (dot > 0.9995) {
        return Quat.norm([
          ax + (bx - ax) * t,
          ay + (by - ay) * t,
          az + (bz - az) * t,
          aw + (bw - aw) * t,
        ]);
      }
      var theta0 = Math.acos(clamp(dot, -1, 1));
      var sin0 = Math.sin(theta0);
      var s0 = Math.sin((1 - t) * theta0) / sin0;
      var s1 = Math.sin(t * theta0) / sin0;
      return [
        ax * s0 + bx * s1,
        ay * s0 + by * s1,
        az * s0 + bz * s1,
        aw * s0 + bw * s1,
      ];
    },
  };

  // ==================== Mat4 (Column-Major Float32Array(16)) ====================
  var Mat4 = {
    identity: function () {
      var m = new Float32Array(16);
      m[0] = 1; m[5] = 1; m[10] = 1; m[15] = 1;
      return m;
    },

    multiply: function (a, b, out) {
      var dst = out || new Float32Array(16);
      var a00 = a[0],  a01 = a[1],  a02 = a[2],  a03 = a[3];
      var a10 = a[4],  a11 = a[5],  a12 = a[6],  a13 = a[7];
      var a20 = a[8],  a21 = a[9],  a22 = a[10], a23 = a[11];
      var a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];

      var b0, b1, b2, b3;

      b0 = b[0]; b1 = b[1]; b2 = b[2]; b3 = b[3];
      dst[0] = a00 * b0 + a10 * b1 + a20 * b2 + a30 * b3;
      dst[1] = a01 * b0 + a11 * b1 + a21 * b2 + a31 * b3;
      dst[2] = a02 * b0 + a12 * b1 + a22 * b2 + a32 * b3;
      dst[3] = a03 * b0 + a13 * b1 + a23 * b2 + a33 * b3;

      b0 = b[4]; b1 = b[5]; b2 = b[6]; b3 = b[7];
      dst[4] = a00 * b0 + a10 * b1 + a20 * b2 + a30 * b3;
      dst[5] = a01 * b0 + a11 * b1 + a21 * b2 + a31 * b3;
      dst[6] = a02 * b0 + a12 * b1 + a22 * b2 + a32 * b3;
      dst[7] = a03 * b0 + a13 * b1 + a23 * b2 + a33 * b3;

      b0 = b[8]; b1 = b[9]; b2 = b[10]; b3 = b[11];
      dst[8]  = a00 * b0 + a10 * b1 + a20 * b2 + a30 * b3;
      dst[9]  = a01 * b0 + a11 * b1 + a21 * b2 + a31 * b3;
      dst[10] = a02 * b0 + a12 * b1 + a22 * b2 + a32 * b3;
      dst[11] = a03 * b0 + a13 * b1 + a23 * b2 + a33 * b3;

      b0 = b[12]; b1 = b[13]; b2 = b[14]; b3 = b[15];
      dst[12] = a00 * b0 + a10 * b1 + a20 * b2 + a30 * b3;
      dst[13] = a01 * b0 + a11 * b1 + a21 * b2 + a31 * b3;
      dst[14] = a02 * b0 + a12 * b1 + a22 * b2 + a32 * b3;
      dst[15] = a03 * b0 + a13 * b1 + a23 * b2 + a33 * b3;

      return dst;
    },

    perspective: function (fovRad, aspect, near, far) {
      var m = new Float32Array(16);
      var f = 1 / Math.tan((fovRad || Math.PI / 3) * 0.5);
      var asp = aspect > 1e-5 ? aspect : 1;
      var nf = 1 / (near - far);
      m[0] = f / asp;
      m[5] = f;
      m[10] = (far + near) * nf;
      m[11] = -1;
      m[14] = 2 * far * near * nf;
      return m;
    },

    lookAt: function (eye, target, up) {
      var u = up || [0, 1, 0];
      var zx = eye[0] - target[0];
      var zy = eye[1] - target[1];
      var zz = eye[2] - target[2];
      var zl = Math.sqrt(zx * zx + zy * zy + zz * zz);
      if (zl < 1e-8) {
        zx = 0; zy = 0; zz = 1;
      } else {
        zx /= zl; zy /= zl; zz /= zl;
      }

      var ux = u[0], uy = u[1], uz = u[2];
      var xx = uy * zz - uz * zy;
      var xy = uz * zx - ux * zz;
      var xz = ux * zy - uy * zx;
      var xl = Math.sqrt(xx * xx + xy * xy + xz * xz);
      if (xl < 1e-6) {
        // Fallback up axis if eye->target is nearly vertical
        ux = 0; uy = 0; uz = 1;
        xx = uy * zz - uz * zy;
        xy = uz * zx - ux * zz;
        xz = ux * zy - uy * zx;
        xl = Math.sqrt(xx * xx + xy * xy + xz * xz);
        if (xl < 1e-6) {
          ux = 1; uy = 0; uz = 0;
          xx = uy * zz - uz * zy;
          xy = uz * zx - ux * zz;
          xz = ux * zy - uy * zx;
          xl = Math.sqrt(xx * xx + xy * xy + xz * xz) || 1;
        }
      }
      xx /= xl; xy /= xl; xz /= xl;

      var yx = zy * xz - zz * xy;
      var yy = zz * xx - zx * xz;
      var yz = zx * xy - zy * xx;

      var m = new Float32Array(16);
      m[0] = xx; m[1] = yx; m[2]  = zx; m[3]  = 0;
      m[4] = xy; m[5] = yy; m[6]  = zy; m[7]  = 0;
      m[8] = xz; m[9] = yz; m[10] = zz; m[11] = 0;
      m[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
      m[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
      m[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
      m[15] = 1;
      return m;
    },

    fromQuat: function (q) {
      var x = q[0], y = q[1], z = q[2], w = q[3];
      var x2 = x + x, y2 = y + y, z2 = z + z;
      var xx = x * x2, xy = x * y2, xz = x * z2;
      var yy = y * y2, yz = y * z2, zz = z * z2;
      var wx = w * x2, wy = w * y2, wz = w * z2;

      var m = new Float32Array(16);
      m[0]  = 1 - (yy + zz);
      m[1]  = xy + wz;
      m[2]  = xz - wy;
      m[3]  = 0;

      m[4]  = xy - wz;
      m[5]  = 1 - (xx + zz);
      m[6]  = yz + wx;
      m[7]  = 0;

      m[8]  = xz + wy;
      m[9]  = yz - wx;
      m[10] = 1 - (xx + yy);
      m[11] = 0;

      m[12] = 0; m[13] = 0; m[14] = 0; m[15] = 1;
      return m;
    },

    fromQuatTranslation: function (q, pos, sx, sy, sz) {
      var _sx = sx === undefined ? 1 : sx;
      var _sy = sy === undefined ? 1 : sy;
      var _sz = sz === undefined ? 1 : sz;
      var x = q[0], y = q[1], z = q[2], w = q[3];
      var x2 = x + x, y2 = y + y, z2 = z + z;
      var xx = x * x2, xy = x * y2, xz = x * z2;
      var yy = y * y2, yz = y * z2, zz = z * z2;
      var wx = w * x2, wy = w * y2, wz = w * z2;

      var m = new Float32Array(16);
      m[0]  = (1 - (yy + zz)) * _sx;
      m[1]  = (xy + wz) * _sx;
      m[2]  = (xz - wy) * _sx;
      m[3]  = 0;

      m[4]  = (xy - wz) * _sy;
      m[5]  = (1 - (xx + zz)) * _sy;
      m[6]  = (yz + wx) * _sy;
      m[7]  = 0;

      m[8]  = (xz + wy) * _sz;
      m[9]  = (yz - wx) * _sz;
      m[10] = (1 - (xx + yy)) * _sz;
      m[11] = 0;

      m[12] = pos[0];
      m[13] = pos[1];
      m[14] = pos[2];
      m[15] = 1;
      return m;
    },

    trs: function (x, y, z, yaw, pitch, sx, sy, sz, roll) {
      var q = Quat.fromEuler(yaw || 0, pitch || 0, roll || 0);
      return Mat4.fromQuatTranslation(
        q,
        [x || 0, y || 0, z || 0],
        sx === undefined ? 1 : sx,
        sy === undefined ? 1 : sy,
        sz === undefined ? 1 : sz
      );
    },

    invert: function (m) {
      var a00 = m[0],  a01 = m[1],  a02 = m[2],  a03 = m[3];
      var a10 = m[4],  a11 = m[5],  a12 = m[6],  a13 = m[7];
      var a20 = m[8],  a21 = m[9],  a22 = m[10], a23 = m[11];
      var a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];

      var b00 = a00 * a11 - a01 * a10;
      var b01 = a00 * a12 - a02 * a10;
      var b02 = a00 * a13 - a03 * a10;
      var b03 = a01 * a12 - a02 * a11;
      var b04 = a01 * a13 - a03 * a11;
      var b05 = a02 * a13 - a03 * a12;
      var b06 = a20 * a31 - a21 * a30;
      var b07 = a20 * a32 - a22 * a30;
      var b08 = a20 * a33 - a23 * a30;
      var b09 = a21 * a32 - a22 * a31;
      var b10 = a21 * a33 - a23 * a31;
      var b11 = a22 * a33 - a23 * a32;

      var det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
      if (Math.abs(det) < 1e-14 || !isFinite(det)) return null;
      var invDet = 1 / det;

      var out = new Float32Array(16);
      out[0]  = (a11 * b11 - a12 * b10 + a13 * b09) * invDet;
      out[1]  = (a02 * b10 - a01 * b11 - a03 * b09) * invDet;
      out[2]  = (a31 * b05 - a32 * b04 + a33 * b03) * invDet;
      out[3]  = (a22 * b04 - a21 * b05 - a23 * b03) * invDet;
      out[4]  = (a12 * b08 - a10 * b11 - a13 * b07) * invDet;
      out[5]  = (a00 * b11 - a02 * b08 + a03 * b07) * invDet;
      out[6]  = (a32 * b02 - a30 * b05 - a33 * b01) * invDet;
      out[7]  = (a20 * b05 - a22 * b02 + a23 * b01) * invDet;
      out[8]  = (a10 * b10 - a11 * b08 + a13 * b06) * invDet;
      out[9]  = (a01 * b08 - a00 * b10 - a03 * b06) * invDet;
      out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * invDet;
      out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * invDet;
      out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * invDet;
      out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * invDet;
      out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * invDet;
      out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * invDet;
      return out;
    },

    transformPoint: function (m, p) {
      var x = p[0], y = p[1], z = p[2];
      var ox = m[0] * x + m[4] * y + m[8]  * z + m[12];
      var oy = m[1] * x + m[5] * y + m[9]  * z + m[13];
      var oz = m[2] * x + m[6] * y + m[10] * z + m[14];
      var ow = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (Math.abs(ow) > 1e-8 && ow !== 1) {
        var invW = 1 / ow;
        return [ox * invW, oy * invW, oz * invW];
      }
      return [ox, oy, oz];
    },

    transformDir: function (m, d) {
      var x = d[0], y = d[1], z = d[2];
      return [
        m[0] * x + m[4] * y + m[8]  * z,
        m[1] * x + m[5] * y + m[9]  * z,
        m[2] * x + m[6] * y + m[10] * z,
      ];
    },
  };

  // ==================== Raycast AABB ====================
  function raycastAABB(origin, dir, minX, minY, minZ, maxX, maxY, maxZ, maxDist) {
    var limit = maxDist === undefined ? Infinity : maxDist;
    var ox = origin[0], oy = origin[1], oz = origin[2];
    var dx = dir[0], dy = dir[1], dz = dir[2];

    var tmin = -Infinity;
    var tmax = limit;
    var nx = 0, ny = 0, nz = 0;

    // X slab
    if (Math.abs(dx) < 1e-9) {
      if (ox < minX || ox > maxX) return null;
    } else {
      var invX = 1 / dx;
      var tx1 = (minX - ox) * invX;
      var tx2 = (maxX - ox) * invX;
      var tEnterX = tx1;
      var tExitX = tx2;
      var sX = -1;
      if (tx1 > tx2) {
        tEnterX = tx2;
        tExitX = tx1;
        sX = 1;
      }
      if (tEnterX > tmin) {
        tmin = tEnterX;
        nx = sX; ny = 0; nz = 0;
      }
      if (tExitX < tmax) tmax = tExitX;
      if (tmin > tmax) return null;
    }

    // Y slab
    if (Math.abs(dy) < 1e-9) {
      if (oy < minY || oy > maxY) return null;
    } else {
      var invY = 1 / dy;
      var ty1 = (minY - oy) * invY;
      var ty2 = (maxY - oy) * invY;
      var tEnterY = ty1;
      var tExitY = ty2;
      var sY = -1;
      if (ty1 > ty2) {
        tEnterY = ty2;
        tExitY = ty1;
        sY = 1;
      }
      if (tEnterY > tmin) {
        tmin = tEnterY;
        nx = 0; ny = sY; nz = 0;
      }
      if (tExitY < tmax) tmax = tExitY;
      if (tmin > tmax) return null;
    }

    // Z slab
    if (Math.abs(dz) < 1e-9) {
      if (oz < minZ || oz > maxZ) return null;
    } else {
      var invZ = 1 / dz;
      var tz1 = (minZ - oz) * invZ;
      var tz2 = (maxZ - oz) * invZ;
      var tEnterZ = tz1;
      var tExitZ = tz2;
      var sZ = -1;
      if (tz1 > tz2) {
        tEnterZ = tz2;
        tExitZ = tz1;
        sZ = 1;
      }
      if (tEnterZ > tmin) {
        tmin = tEnterZ;
        nx = 0; ny = 0; nz = sZ;
      }
      if (tExitZ < tmax) tmax = tExitZ;
      if (tmin > tmax) return null;
    }

    if (tmax < 0 || tmin > limit) return null;

    if (tmin < 0) {
      // Ray origin is inside the AABB: pick nearest face normal and t = 0
      var dMinX = Math.abs(ox - minX);
      var dMaxX = Math.abs(maxX - ox);
      var dMinY = Math.abs(oy - minY);
      var dMaxY = Math.abs(maxY - oy);
      var dMinZ = Math.abs(oz - minZ);
      var dMaxZ = Math.abs(maxZ - oz);
      var best = dMinX;
      nx = -1; ny = 0; nz = 0;
      if (dMaxX < best) { best = dMaxX; nx = 1; ny = 0; nz = 0; }
      if (dMinY < best) { best = dMinY; nx = 0; ny = -1; nz = 0; }
      if (dMaxY < best) { best = dMaxY; nx = 0; ny = 1; nz = 0; }
      if (dMinZ < best) { best = dMinZ; nx = 0; ny = 0; nz = -1; }
      if (dMaxZ < best) { nx = 0; ny = 0; nz = 1; }
      return {
        t: 0,
        point: [ox, oy, oz],
        normal: [nx, ny, nz],
      };
    }

    return {
      t: tmin,
      point: [ox + dx * tmin, oy + dy * tmin, oz + dz * tmin],
      normal: [nx, ny, nz],
    };
  }

  var DIR_ORDER_UI = [0, 2, 1, 3, 4, 5];
  var DIR_LABELS = ['朝前 (+Z)', '朝左 (+X)', '朝后 (-Z)', '朝右 (-X)', '朝上 (+Y)', '朝下 (-Y)'];
  var DIR_SHORT = ['前', '左', '后', '右', '上', '下'];
  var DIR_NEXT_6 = [2, 3, 1, 4, 5, 0];
  var DIR_MIRROR_X = [0, 3, 2, 1, 4, 5];
  var SQRT1_2 = Math.SQRT1_2;

  function normalizeDir(blockOrDir) {
    if (blockOrDir !== null && blockOrDir !== undefined) {
      if (typeof blockOrDir === 'object') {
        if (typeof blockOrDir.dir === 'number' && isFinite(blockOrDir.dir)) {
          var bd = blockOrDir.dir | 0;
          return (bd >= 0 && bd <= 5) ? bd : ((bd % 6) + 6) % 6;
        }
        if (typeof blockOrDir.rot === 'number' && isFinite(blockOrDir.rot)) {
          return ((blockOrDir.rot | 0) % 4 + 4) % 4;
        }
        return 0;
      }
      if (typeof blockOrDir === 'number' && isFinite(blockOrDir)) {
        var d = blockOrDir | 0;
        return (d >= 0 && d <= 5) ? d : ((d % 6) + 6) % 6;
      }
    }
    return 0;
  }

  function dirToVecLocal(dir) {
    var d = normalizeDir(dir);
    if (d === 1) return [1, 0, 0];
    if (d === 2) return [0, 0, -1];
    if (d === 3) return [-1, 0, 0];
    if (d === 4) return [0, 1, 0];
    if (d === 5) return [0, -1, 0];
    return [0, 0, 1];
  }

  function dirToQuatLocal(dir) {
    var d = normalizeDir(dir);
    if (d === 1) return [0, SQRT1_2, 0, SQRT1_2];   // +90 deg around +Y (+Z -> +X)
    if (d === 2) return [0, 1, 0, 0];               // 180 deg around +Y (+Z -> -Z)
    if (d === 3) return [0, -SQRT1_2, 0, SQRT1_2];  // -90 deg around +Y (+Z -> -X)
    if (d === 4) return [-SQRT1_2, 0, 0, SQRT1_2];  // -90 deg around +X (+Z -> +Y)
    if (d === 5) return [SQRT1_2, 0, 0, SQRT1_2];   // +90 deg around +X (+Z -> -Y)
    return [0, 0, 0, 1];
  }

  function cycleDir6(dir) {
    return DIR_NEXT_6[normalizeDir(dir)];
  }

  function mirrorDirX(dir) {
    return DIR_MIRROR_X[normalizeDir(dir)];
  }

  global.BC_MATH = {
    clamp: clamp,
    lerp: lerp,
    normAngle: normAngle,
    lerpAngle: lerpAngle,
    rotY90: rotY90,
    rotToDirLocal: rotToDirLocal,
    DIR_ORDER_UI: DIR_ORDER_UI,
    DIR_LABELS: DIR_LABELS,
    DIR_SHORT: DIR_SHORT,
    normalizeDir: normalizeDir,
    dirToVecLocal: dirToVecLocal,
    dirToQuatLocal: dirToQuatLocal,
    cycleDir6: cycleDir6,
    mirrorDirX: mirrorDirX,
    Vec3: Vec3,
    Quat: Quat,
    Mat4: Mat4,
    raycastAABB: raycastAABB,
  };
})(typeof window !== 'undefined' ? window : globalThis);
