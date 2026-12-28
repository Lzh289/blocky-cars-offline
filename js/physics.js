(function (global) {
  'use strict';

  var M = global.BC_MATH;
  var Vec3 = M.Vec3;
  var Quat = M.Quat;
  var clamp = M.clamp;
  var lerp = M.lerp;

  var GRAVITY = 20.0;
  var FIXED_DT = 1 / 120;
  var AERO_RHO = 0.16;

  var MAX_SUBSTEPS = 6;
  var MAX_LIN_VEL = 115.0;
  var MAX_ANG_VEL = 10.0;
  var MAX_LIN_ACCEL = 220.0;
  var MAX_ANG_ACCEL = 85.0;
  var RAD_TO_DEG = 180 / Math.PI;

  // Fallback definitions strictly matching TECH_CONTRACT.md §3.3 & DESIGN_SPEC.md §2.2
  // Used only if BC_DATA is unavailable or omits a specific field.
  var FALLBACK_PARTS = {
    core: { hp: 260, mass: 2.8, dragFactor: 1.0 },
    wood_block: { hp: 45, mass: 0.45, dragFactor: 1.0 },
    carbon_frame: { hp: 65, mass: 0.35, dragFactor: 0.92 },
    steel_block: { hp: 110, mass: 1.1, dragFactor: 1.0 },
    reactive_armor: { hp: 240, mass: 2.2, blastResist: 0.35, dragFactor: 1.05 },
    bumper: { hp: 140, mass: 1.3, ramBonus: 1.8, dragFactor: 0.9 },
    neon_block: { hp: 95, mass: 0.85, dragFactor: 1.0 },
    slope_45: { hp: 105, mass: 0.9, dragFactor: 0.72 },
    slope_inner: { hp: 100, mass: 0.88, dragFactor: 0.8 },
    slope_outer: { hp: 95, mass: 0.75, dragFactor: 0.65 },
    wedge_nose: { hp: 115, mass: 0.85, dragFactor: 0.55 },
    bulletproof_glass: { hp: 80, mass: 0.6, dragFactor: 0.82 },
    offroad_wheel: {
      hp: 95, mass: 0.9, dragFactor: 1.0,
      wheel: { driveForce: 52, maxSpeed: 30, restLength: 0.65, radius: 0.48, springK: 340, damperC: 36, lateralGrip: 1.15, steerMax: 0.52 },
    },
    race_wheel: {
      hp: 75, mass: 0.7, dragFactor: 0.92,
      wheel: { driveForce: 68, maxSpeed: 44, restLength: 0.48, radius: 0.45, springK: 420, damperC: 42, lateralGrip: 1.4, steerMax: 0.48 },
    },
    monster_wheel: {
      hp: 175, mass: 1.65, dragFactor: 1.15,
      wheel: { driveForce: 78, maxSpeed: 33, restLength: 0.95, radius: 0.72, springK: 380, damperC: 40, lateralGrip: 1.25, steerMax: 0.46 },
    },
    tank_tread: {
      hp: 190, mass: 1.85, dragFactor: 1.1,
      wheel: { driveForce: 64, maxSpeed: 23, restLength: 0.55, radius: 0.46, springK: 520, damperC: 58, lateralGrip: 1.65, steerMax: 0, skidSteer: true },
    },
    landing_gear: {
      hp: 80, mass: 0.5, dragFactor: 0.8,
      wheel: { driveForce: 18, maxSpeed: 48, restLength: 0.62, radius: 0.36, springK: 320, damperC: 38, lateralGrip: 1.1, steerMax: 0.35, isLandingGear: true },
    },
    maglev_wheel: {
      hp: 120, mass: 0.95, dragFactor: 0.85,
      hover: { targetHeight: 1.55, maxRayDist: 3.4, maxForce: 120, kp: 190, kd: 34, thrustForce: 48, strafeForce: 34, maxSpeed: 38, jumpBoost: 0.55 },
    },
    hover_pad: {
      hp: 135, mass: 1.1, dragFactor: 0.85,
      hover: { targetHeight: 2.15, maxRayDist: 4.4, maxForce: 195, kp: 240, kd: 44, thrustForce: 55, strafeForce: 48, maxSpeed: 36, jumpBoost: 0.85 },
    },
    mech_leg: {
      hp: 185, mass: 1.7, dragFactor: 1.0,
      mechLeg: { standHeight: 1.45, maxRayDist: 2.4, maxSupportForce: 460, kp: 520, kd: 68, walkForce: 165, strafeForce: 125, maxSpeed: 21, jumpImpulse: 185, jumpCooldown: 2.0 },
    },
    jet_engine: {
      hp: 90, mass: 0.95, dragFactor: 0.85,
      jet: { cruiseThrust: 68, boostThrust: 125, energyDrain: 11, heatRate: 6, gimbalTorque: 6 },
    },
    afterburner: {
      hp: 115, mass: 1.25, dragFactor: 0.82,
      jet: { cruiseThrust: 112, boostThrust: 205, energyDrain: 18, heatRate: 11, gimbalTorque: 26 },
    },
    heli_rotor: {
      hp: 130, mass: 1.35, dragFactor: 0.9,
      rotor: { maxLift: 640, cyclicTorque: 125, yawTorqueDrag: 38, spinRate: 28 },
    },
    tail_rotor: {
      hp: 75, mass: 0.45, dragFactor: 0.75,
      tailRotor: { antiTorque: 48, yawTorque: 95 },
    },
    aero_wing: {
      hp: 75, mass: 0.45, dragFactor: 0.6,
      wing: { area: 3.2, cl0: 0.2, clSlope: 2.8, stallRad: 0.42, cd0: 0.035, rollTorque: 52, pitchTorque: 16 },
    },
    tail_fin: {
      hp: 70, mass: 0.35, dragFactor: 0.6,
      tailFin: { area: 1.8, yawStability: 24, pitchTorque: 55, yawTorque: 44 },
    },
    gyro: { hp: 95, mass: 0.9, gyro: { damping: 28, autoLevelTorque: 65 } },
    cooler: { hp: 90, mass: 0.8, cooler: { coolBonus: 0.35, heatCapBonus: 25 } },
    fuel_cell: { hp: 85, mass: 0.75, fuelCell: { energyBonus: 60, regenBonus: 12 } },
    shield_gen: { hp: 110, mass: 1.45, shieldBonus: 220 },
    repair_module: { hp: 105, mass: 1.15, repair: { hpPerSec: 18, delaySec: 4 } },
    tank_turret: { hp: 130, mass: 2.1 },
    twin_cannon: { hp: 145, mass: 2.45 },
    mg: { hp: 85, mass: 0.9 },
    minigun: { hp: 115, mass: 1.75 },
    sniper: { hp: 95, mass: 1.65 },
    rocket_pod: { hp: 110, mass: 1.7 },
    plasma: { hp: 100, mass: 1.35 },
    flamer: { hp: 105, mass: 1.2 },
    mortar: { hp: 125, mass: 2.2 },
  };

  function getPartDef(partId) {
    var data = global.BC_DATA;
    var def = null;
    if (data) {
      if (typeof data.getPartDef === 'function') {
        def = data.getPartDef(partId);
      } else if (data.PART_TYPES) {
        def = data.PART_TYPES[partId];
      }
    }
    if (def) return def;
    return FALLBACK_PARTS[partId] || FALLBACK_PARTS.steel_block;
  }

  function getPartMultiplier(save, partId) {
    var data = global.BC_DATA;
    if (save && data && typeof data.getPartMultiplier === 'function') {
      return data.getPartMultiplier(save, partId);
    }
    return 1.0;
  }

  function blockKey(x, y, z) {
    return x + ',' + y + ',' + z;
  }

  function findConnectedSetFallback(blocks) {
    var map = {};
    var core = null;
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      if (b.alive === false) continue;
      map[blockKey(b.x, b.y, b.z)] = b;
      if (b.t === 'core') core = b;
    }
    var visited = new Set();
    if (!core) return visited;
    var queue = [core];
    visited.add(blockKey(core.x, core.y, core.z));
    var dirs = [
      [1, 0, 0], [-1, 0, 0],
      [0, 1, 0], [0, -1, 0],
      [0, 0, 1], [0, 0, -1],
    ];
    var head = 0;
    while (head < queue.length) {
      var cur = queue[head++];
      for (var d = 0; d < 6; d++) {
        var nk = blockKey(cur.x + dirs[d][0], cur.y + dirs[d][1], cur.z + dirs[d][2]);
        if (!visited.has(nk) && map[nk]) {
          visited.add(nk);
          queue.push(map[nk]);
        }
      }
    }
    return visited;
  }

  // Implicit flat ground plane collider when mapCollider is omitted
  var FALLBACK_COLLIDER = {
    halfSize: 500,
    ceilingY: 160,
    raycast: function (origin, dir, maxDist) {
      if (dir[1] >= -1e-6) return null;
      var t = -origin[1] / dir[1];
      if (t < 0 || t > maxDist) return null;
      return {
        hit: true,
        t: t,
        point: [origin[0] + dir[0] * t, 0, origin[2] + dir[2] * t],
        normal: [0, 1, 0],
        surfaceType: 'ground',
      };
    },
    queryPointPenetration: function (pt, radius) {
      var depth = radius - pt[1];
      if (depth > 0) {
        return { hit: true, normal: [0, 1, 0], depth: depth, surfaceType: 'ground' };
      }
      return null;
    },
    getBoostPadAt: function () { return null; },
    hasLineOfSight: function () { return true; },
    getGroundHeightAt: function () { return 0; },
  };

  function classifyControlProfile(counts) {
    if (counts.rotors > 0) return 'heli';
    if (counts.wings >= 2 && (counts.jets > 0 || counts.tailFins > 0 || (counts.driveWheels === 0 && counts.hovers === 0 && counts.legs === 0))) {
      return 'plane';
    }
    if (counts.legs > 0 && counts.driveWheels === 0 && counts.hovers === 0) return 'mech';
    if (counts.hovers > 0 && counts.hovers >= counts.driveWheels) return 'hover';
    if (counts.legs > 0 && counts.legs >= counts.driveWheels) return 'mech';
    return 'ground';
  }

  // ==================== Static Layout & Mass Analysis ====================
  function analyzeVehicleLayout(blocks, save) {
    var list = blocks || [];
    var totalMass = 0;
    var cx = 0, cy = 0, cz = 0;

    var cotX = 0, cotY = 0, cotZ = 0, cotW = 0;
    var colX = 0, colY = 0, colZ = 0, colW = 0;

    var maxCruiseThrust = 0;
    var maxBoostThrust = 0;
    var maxRotorLift = 0;
    var maxHoverLift = 0;
    var wingArea = 0;

    var counts = {
      driveWheels: 0,
      landingGears: 0,
      hovers: 0,
      legs: 0,
      jets: 0,
      rotors: 0,
      tailRotors: 0,
      wings: 0,
      tailFins: 0,
    };

    var aliveBlocks = [];
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      if (!b || b.alive === false) continue;
      var def = getPartDef(b.t);
      var m = (def && typeof def.mass === 'number' && def.mass > 0) ? def.mass : 1.0;
      aliveBlocks.push({ b: b, def: def, m: m });
      totalMass += m;
      cx += b.x * m;
      cy += b.y * m;
      cz += b.z * m;

      if (def.wheel) {
        if (def.wheel.isLandingGear) counts.landingGears++;
        else counts.driveWheels++;
      }
      if (def.hover) {
        counts.hovers++;
        maxHoverLift += def.hover.maxForce || 0;
      }
      if (def.mechLeg) {
        counts.legs++;
      }
      if (def.jet) {
        counts.jets++;
        var ct = def.jet.cruiseThrust || 0;
        var bt = def.jet.boostThrust || ct;
        maxCruiseThrust += ct;
        maxBoostThrust += bt;
        cotX += b.x * ct;
        cotY += b.y * ct;
        cotZ += b.z * ct;
        cotW += ct;
      }
      if (def.rotor) {
        var rDirA = M.normalizeDir(b);
        var rAxisA = Quat.rotateVec3(M.dirToQuatLocal(rDirA), [0, 1, 0]);
        if (Math.abs(rAxisA[1]) > 0.5) {
          counts.rotors++;
          var rl = def.rotor.maxLift || 0;
          maxRotorLift += rl;
          var rw = rl * 0.02;
          colX += b.x * rw;
          colY += b.y * rw;
          colZ += b.z * rw;
          colW += rw;
        }
      }
      if (def.tailRotor) {
        counts.tailRotors++;
      }
      if (def.wing) {
        counts.wings++;
        var wa = def.wing.area || 0;
        wingArea += wa;
        colX += b.x * wa;
        colY += b.y * wa;
        colZ += b.z * wa;
        colW += wa;
      }
      if (def.tailFin) {
        counts.tailFins++;
        var tfa = (def.tailFin.area || 0) * 0.5;
        colX += b.x * tfa;
        colY += b.y * tfa;
        colZ += b.z * tfa;
        colW += tfa;
      }
    }

    if (totalMass <= 1e-6 || aliveBlocks.length === 0) {
      return {
        mass: 2.8,
        comLocal: [0, 0, 0],
        inertiaLocal: [2.0, 2.0, 2.0],
        cotLocal: null,
        colLocal: null,
        maxCruiseThrust: 0,
        maxBoostThrust: 0,
        maxRotorLift: 0,
        maxHoverLift: 0,
        wingArea: 0,
        twr: 0,
        boostTwr: 0,
        hoverRatio: 0,
        rotorRatio: 0,
        controlProfile: 'ground',
        comMinY: -0.5,
        comMaxY: 0.5,
        boundingRadius: 1.0,
      };
    }

    var invM = 1 / totalMass;
    cx *= invM;
    cy *= invM;
    cz *= invM;

    var ix = 0, iy = 0, iz = 0;
    var minY = Infinity;
    var maxY = -Infinity;
    var maxDistSq = 0;
    var cubeTerm = 1 / 6;

    for (var j = 0; j < aliveBlocks.length; j++) {
      var item = aliveBlocks[j];
      var blk = item.b;
      var bm = item.m;
      var dx = blk.x - cx;
      var dy = blk.y - cy;
      var dz = blk.z - cz;
      ix += bm * (cubeTerm + dy * dy + dz * dz);
      iy += bm * (cubeTerm + dx * dx + dz * dz);
      iz += bm * (cubeTerm + dx * dx + dy * dy);
      if (blk.y - 0.5 < minY) minY = blk.y - 0.5;
      if (blk.y + 0.5 > maxY) maxY = blk.y + 0.5;
      var dsq = dx * dx + dy * dy + dz * dz;
      if (dsq > maxDistSq) maxDistSq = dsq;
    }

    var minInertia = Math.max(totalMass * 0.65, 1.2);
    ix = Math.max(ix, minInertia);
    iy = Math.max(iy, minInertia);
    iz = Math.max(iz, minInertia);

    var weight = Math.max(0.1, totalMass * GRAVITY);

    return {
      mass: totalMass,
      comLocal: [cx, cy, cz],
      inertiaLocal: [ix, iy, iz],
      cotLocal: cotW > 1e-5 ? [cotX / cotW, cotY / cotW, cotZ / cotW] : null,
      colLocal: colW > 1e-5 ? [colX / colW, colY / colW, colZ / colW] : null,
      maxCruiseThrust: maxCruiseThrust,
      maxBoostThrust: maxBoostThrust,
      maxRotorLift: maxRotorLift,
      maxHoverLift: maxHoverLift,
      wingArea: wingArea,
      twr: maxCruiseThrust / weight,
      boostTwr: maxBoostThrust / weight,
      hoverRatio: maxHoverLift / weight,
      rotorRatio: maxRotorLift / weight,
      controlProfile: classifyControlProfile(counts),
      comMinY: minY - cy,
      comMaxY: maxY - cy,
      boundingRadius: Math.max(1.0, Math.sqrt(maxDistSq) + 0.866),
    };
  }

  // ==================== Coordinate Helpers ====================
  function getBlueprintOriginWorld(body) {
    var comWorld = Quat.rotateVec3(body.quat, body.comLocal);
    return [
      body.pos[0] - comWorld[0],
      body.pos[1] - comWorld[1],
      body.pos[2] - comWorld[2],
    ];
  }

  function localBlockToWorld(body, bx, by, bz) {
    var com = body.comLocal;
    var rel = [bx - com[0], by - com[1], bz - com[2]];
    var rot = Quat.rotateVec3(body.quat, rel);
    return [
      body.pos[0] + rot[0],
      body.pos[1] + rot[1],
      body.pos[2] + rot[2],
    ];
  }

  function worldToBlueprintLocal(body, worldPt) {
    var relW = [
      worldPt[0] - body.pos[0],
      worldPt[1] - body.pos[1],
      worldPt[2] - body.pos[2],
    ];
    var relL = Quat.invRotateVec3(body.quat, relW);
    var com = body.comLocal;
    return [relL[0] + com[0], relL[1] + com[1], relL[2] + com[2]];
  }

  function velocityAtWorldPoint(body, worldPt) {
    var rx = worldPt[0] - body.pos[0];
    var ry = worldPt[1] - body.pos[1];
    var rz = worldPt[2] - body.pos[2];
    var wx = body.angVel[0], wy = body.angVel[1], wz = body.angVel[2];
    return [
      body.vel[0] + (wy * rz - wz * ry),
      body.vel[1] + (wz * rx - wx * rz),
      body.vel[2] + (wx * ry - wy * rx),
    ];
  }

  // ==================== Recompute Mass & Cached Subsystems ====================
  function recomputeMassProperties(body, preserveWorldAnchor) {
    var preserve = preserveWorldAnchor !== false;
    var oldCom = body.comLocal ? [body.comLocal[0], body.comLocal[1], body.comLocal[2]] : null;

    var analysis = analyzeVehicleLayout(body.blocks, body._save);
    var newCom = analysis.comLocal;

    if (preserve && body._hasMassInit && oldCom) {
      var dComLocal = [
        newCom[0] - oldCom[0],
        newCom[1] - oldCom[1],
        newCom[2] - oldCom[2],
      ];
      if (Math.abs(dComLocal[0]) + Math.abs(dComLocal[1]) + Math.abs(dComLocal[2]) > 1e-7) {
        var dComWorld = Quat.rotateVec3(body.quat, dComLocal);
        body.pos[0] += dComWorld[0];
        body.pos[1] += dComWorld[1];
        body.pos[2] += dComWorld[2];
        // Maintain continuous world velocity of all surviving points during CoM shift
        var wx = body.angVel[0], wy = body.angVel[1], wz = body.angVel[2];
        body.vel[0] += (wy * dComWorld[2] - wz * dComWorld[1]);
        body.vel[1] += (wz * dComWorld[0] - wx * dComWorld[2]);
        body.vel[2] += (wx * dComWorld[1] - wy * dComWorld[0]);
      }
    }

    body.mass = analysis.mass;
    body.invMass = 1 / Math.max(0.1, analysis.mass);
    body.comLocal = newCom;
    body.inertiaLocal = analysis.inertiaLocal;
    body.invInertiaLocal = [
      1 / Math.max(0.2, analysis.inertiaLocal[0]),
      1 / Math.max(0.2, analysis.inertiaLocal[1]),
      1 / Math.max(0.2, analysis.inertiaLocal[2]),
    ];
    body.boundingRadius = analysis.boundingRadius;
    body.controlProfile = analysis.controlProfile;
    body._comMinY = analysis.comMinY;
    body._comMaxY = analysis.comMaxY;
    body._analysis = analysis;
    body._hasMassInit = true;

    // Rebuild cached subsystem lists & energy/heat capacities
    var wheels = [];
    var hovers = [];
    var legs = [];
    var jets = [];
    var rotors = [];
    var tailRotors = [];
    var wings = [];
    var tailFins = [];
    var gyros = [];
    var aliveIndices = [];

    var energyMax = 100;
    var energyRegen = 16;
    var heatMax = 100;
    var baseCoolRate = 18;
    var coolRate = baseCoolRate;
    var bodyDragArea = 0;
    var hasFrontWheels = false;

    for (var i = 0; i < body.blocks.length; i++) {
      var bk = body.blocks[i];
      if (!bk || !bk.alive) {
        if (body.wheelStates[i]) body.wheelStates[i].grounded = false;
        if (body.hoverStates[i]) body.hoverStates[i].thrustRatio = 0;
        if (body.legStates[i]) body.legStates[i].grounded = false;
        continue;
      }
      aliveIndices.push(i);
      var def = getPartDef(bk.t);

      if (def.wheel) {
        var wDir = M.normalizeDir(bk);
        wheels.push({ idx: i, bk: bk, w: def.wheel, dir: wDir, dirQuat: M.dirToQuatLocal(wDir) });
        if (bk.z - newCom[2] > 0.15 && !def.wheel.skidSteer) {
          hasFrontWheels = true;
        }
        if (!body.wheelStates[i]) {
          body.wheelStates[i] = { steerAngle: 0, spinAngle: 0, compression: 0, grounded: false };
        }
      }
      if (def.hover) {
        var hDir = M.normalizeDir(bk);
        var hQuat = M.dirToQuatLocal(hDir);
        var hRayLocal = Quat.rotateVec3(hQuat, [0, -1, 0]);
        hovers.push({ idx: i, bk: bk, hv: def.hover, dir: hDir, dirQuat: hQuat, rayLocal: hRayLocal, isVertical: hRayLocal[1] < -0.5 });
        if (!body.hoverStates[i]) {
          body.hoverStates[i] = { thrustRatio: 0, groundDist: def.hover.targetHeight || 1.5 };
        }
      }
      if (def.mechLeg) {
        var lDir = M.normalizeDir(bk);
        legs.push({ idx: i, bk: bk, lg: def.mechLeg, dir: lDir });
        if (!body.legStates[i]) {
          body.legStates[i] = { phase: 0, strideOffset: 0, grounded: false };
        }
      }
      if (def.jet) {
        var jDir = M.normalizeDir(bk);
        jets.push({ idx: i, bk: bk, jt: def.jet, dir: jDir, dirLocal: M.dirToVecLocal(jDir) });
      }
      if (def.rotor) {
        var rDir = M.normalizeDir(bk);
        var rQuat = M.dirToQuatLocal(rDir);
        var rAxisL = Quat.rotateVec3(rQuat, [0, 1, 0]);
        rotors.push({ idx: i, bk: bk, rt: def.rotor, dir: rDir, axisLocal: rAxisL, isVertical: Math.abs(rAxisL[1]) > 0.5 });
      }
      if (def.tailRotor) {
        tailRotors.push({ idx: i, bk: bk, tr: def.tailRotor });
      }
      if (def.wing) {
        wings.push({ idx: i, bk: bk, wg: def.wing });
      }
      if (def.tailFin) {
        tailFins.push({ idx: i, bk: bk, tf: def.tailFin });
      }
      if (def.gyro) {
        gyros.push({ idx: i, bk: bk, gy: def.gyro });
      }
      if (def.fuelCell) {
        energyMax += def.fuelCell.energyBonus || 0;
        energyRegen += def.fuelCell.regenBonus || 0;
      }
      if (def.cooler) {
        heatMax += def.cooler.heatCapBonus || 0;
        var cb = def.cooler.coolBonus || 0;
        coolRate += (cb <= 2.5 ? baseCoolRate * cb : cb);
      }

      if (!def.wing) {
        bodyDragArea += 0.042 * (def.dragFactor || 1.0);
      }
    }

    body._wheels = wheels;
    body._hasFrontWheels = hasFrontWheels;
    body._hovers = hovers;
    body._legs = legs;
    body._jets = jets;
    body._rotors = rotors;
    body._tailRotors = tailRotors;
    body._wings = wings;
    body._tailFins = tailFins;
    body._gyros = gyros;
    body._aliveIndices = aliveIndices;
    // Cap parasitic hull drag for huge block counts so big tanks still accelerate crisply
    body._bodyDragArea = Math.min(bodyDragArea, 1.45);

    body.energyMax = energyMax;
    body.energyRegen = energyRegen;
    body.heatMax = heatMax;
    body.coolRate = coolRate;
    if (typeof body.energy === 'number') {
      body.energy = clamp(body.energy, 0, energyMax);
    }
    if (typeof body.heat === 'number') {
      body.heat = clamp(body.heat, 0, heatMax);
    }

    return analysis;
  }

  // ==================== Create Rigid Vehicle ====================
  function createRigidVehicle(blocks, spawnPos, spawnYaw, save) {
    var src = blocks || [];
    var cloned = [];
    var coreIndex = 0;

    for (var i = 0; i < src.length; i++) {
      var b = src[i];
      if (!b) continue;
      var def = getPartDef(b.t);
      var mult = getPartMultiplier(save, b.t);
      var maxHp = Math.max(1, Math.round(((def && def.hp) || 100) * mult));
      var bDir = M.normalizeDir(b);
      var entry = {
        x: b.x | 0,
        y: b.y | 0,
        z: b.z | 0,
        t: b.t,
        c: b.c || (def && def.defaultColor) || '#64748b',
        dir: bDir,
        rot: bDir < 4 ? bDir : 0,
        flip: !!b.flip,
        alive: true,
        hp: maxHp,
        maxHp: maxHp,
      };
      if (entry.t === 'core') coreIndex = cloned.length;
      cloned.push(entry);
    }

    if (cloned.length === 0) {
      var coreDef = getPartDef('core');
      var coreHp = Math.round(((coreDef && coreDef.hp) || 260) * getPartMultiplier(save, 'core'));
      cloned.push({ x: 0, y: 0, z: 0, t: 'core', c: (coreDef && coreDef.defaultColor) || '#fde68a', dir: 0, rot: 0, flip: false, alive: true, hp: coreHp, maxHp: coreHp });
      coreIndex = 0;
    }

    var sp = spawnPos || [0, 2, 0];
    var body = {
      blocks: cloned,
      coreIndex: coreIndex,
      pos: [sp[0] || 0, sp[1] || 0, sp[2] || 0],
      vel: [0, 0, 0],
      quat: Quat.fromEuler(spawnYaw || 0, 0, 0),
      angVel: [0, 0, 0],

      mass: 1,
      invMass: 1,
      comLocal: [0, 0, 0],
      inertiaLocal: [1, 1, 1],
      invInertiaLocal: [1, 1, 1],
      boundingRadius: 1.5,
      controlProfile: 'ground',

      energy: 100,
      energyMax: 100,
      energyRegen: 16,
      heat: 0,
      heatMax: 100,
      coolRate: 18,
      overheated: false,

      throttleState: 0,
      grounded: false,
      groundContactCount: 0,

      speedMs: 0,
      airspeedMs: 0,
      altitudeM: Math.max(0, sp[1] || 0),
      pitchDeg: 0,
      rollDeg: 0,
      lastLiftKn: 0,
      lastThrustKn: 0,

      rotorRpm: 0,
      rotorAngle: 0,
      gearRetract: 0,
      jumpCooldown: 0,

      wheelStates: {},
      hoverStates: {},
      legStates: {},

      // Internal accumulators & state
      _save: save || null,
      _hasMassInit: false,
      _extForce: [0, 0, 0],
      _extTorque: [0, 0, 0],
      _gaitClock: 0,
      _jumpGrace: 0,
      _flipCooldown: 0,
      _comMinY: -0.5,
      _comMaxY: 0.5,
    };

    recomputeMassProperties(body, false);
    body.energy = body.energyMax;
    body.heat = 0;
    body.rotorRpm = body._rotors.length > 0 ? 0.82 : 0;

    return body;
  }

  // ==================== External Force / Impulse / Torque ====================
  function applyWorldForceAtPoint(body, forceWorld, pointWorld) {
    if (!body || !forceWorld) return;
    var fx = forceWorld[0], fy = forceWorld[1], fz = forceWorld[2];
    if (!isFinite(fx) || !isFinite(fy) || !isFinite(fz)) return;
    body._extForce[0] += fx;
    body._extForce[1] += fy;
    body._extForce[2] += fz;
    if (pointWorld) {
      var rx = pointWorld[0] - body.pos[0];
      var ry = pointWorld[1] - body.pos[1];
      var rz = pointWorld[2] - body.pos[2];
      body._extTorque[0] += (ry * fz - rz * fy);
      body._extTorque[1] += (rz * fx - rx * fz);
      body._extTorque[2] += (rx * fy - ry * fx);
    }
  }

  function applyWorldImpulseAtPoint(body, impulseWorld, pointWorld) {
    if (!body || !impulseWorld) return;
    var ix = impulseWorld[0], iy = impulseWorld[1], iz = impulseWorld[2];
    if (!isFinite(ix) || !isFinite(iy) || !isFinite(iz)) return;

    // Guard single impulse against extreme velocity spikes
    var maxImp = body.mass * 38.0;
    var impLenSq = ix * ix + iy * iy + iz * iz;
    if (impLenSq > maxImp * maxImp) {
      var sc = maxImp / Math.sqrt(impLenSq);
      ix *= sc; iy *= sc; iz *= sc;
    }

    body.vel[0] += ix * body.invMass;
    body.vel[1] += iy * body.invMass;
    body.vel[2] += iz * body.invMass;
    body.vel = Vec3.clampLen(body.vel, MAX_LIN_VEL);

    if (pointWorld) {
      var rx = pointWorld[0] - body.pos[0];
      var ry = pointWorld[1] - body.pos[1];
      var rz = pointWorld[2] - body.pos[2];
      var angImpW = [
        ry * iz - rz * iy,
        rz * ix - rx * iz,
        rx * iy - ry * ix,
      ];
      var angImpL = Quat.invRotateVec3(body.quat, angImpW);
      var invI = body.invInertiaLocal;
      var dOmegaL = [
        angImpL[0] * invI[0],
        angImpL[1] * invI[1],
        angImpL[2] * invI[2],
      ];
      var dOmegaW = Quat.rotateVec3(body.quat, dOmegaL);
      body.angVel[0] += dOmegaW[0];
      body.angVel[1] += dOmegaW[1];
      body.angVel[2] += dOmegaW[2];
      body.angVel = Vec3.clampLen(body.angVel, MAX_ANG_VEL);
    }
  }

  function applyLocalTorque(body, torqueLocal) {
    if (!body || !torqueLocal) return;
    if (!isFinite(torqueLocal[0]) || !isFinite(torqueLocal[1]) || !isFinite(torqueLocal[2])) return;
    var tw = Quat.rotateVec3(body.quat, torqueLocal);
    body._extTorque[0] += tw[0];
    body._extTorque[1] += tw[1];
    body._extTorque[2] += tw[2];
  }

  // ==================== Internal Substep Helper ====================
  function projectOntoPlane(v, normal) {
    var d = v[0] * normal[0] + v[1] * normal[1] + v[2] * normal[2];
    return [v[0] - normal[0] * d, v[1] - normal[1] * d, v[2] - normal[2] * d];
  }

  function safeTangent(v, normal, fallback) {
    var p = projectOntoPlane(v, normal);
    if (Vec3.lenSq(p) > 1e-6) return Vec3.norm(p);
    if (fallback) {
      var pf = projectOntoPlane(fallback, normal);
      if (Vec3.lenSq(pf) > 1e-6) return Vec3.norm(pf);
    }
    var alt = Math.abs(normal[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1];
    return Vec3.norm(Vec3.cross(alt, normal));
  }

  function addForceAt(forceAccum, torqueAccum, bodyPos, forceW, pointW) {
    forceAccum[0] += forceW[0];
    forceAccum[1] += forceW[1];
    forceAccum[2] += forceW[2];
    if (pointW) {
      var rx = pointW[0] - bodyPos[0];
      var ry = pointW[1] - bodyPos[1];
      var rz = pointW[2] - bodyPos[2];
      torqueAccum[0] += (ry * forceW[2] - rz * forceW[1]);
      torqueAccum[1] += (rz * forceW[0] - rx * forceW[2]);
      torqueAccum[2] += (rx * forceW[1] - ry * forceW[0]);
    }
  }

  function normalizeInput(raw) {
    var inp = raw || {};
    return {
      throttle: clamp(inp.throttle || 0, -1, 1),
      steer: clamp(inp.steer || 0, -1, 1),
      strafe: clamp(inp.strafe || 0, -1, 1),
      vertical: clamp(inp.vertical || 0, -1, 1),
      pitch: clamp(inp.pitch || 0, -1, 1),
      roll: clamp(inp.roll || 0, -1, 1),
      yaw: clamp(inp.yaw || 0, -1, 1),
      boost: !!inp.boost,
      brake: !!inp.brake,
      stabilize: inp.stabilize === undefined ? true : !!inp.stabilize,
      flipUpright: !!inp.flipUpright,
      aimDirWorld: inp.aimDirWorld || null,
    };
  }

  function updateTelemetry(body, collider, lastLiftKn, lastThrustKn) {
    var speed = Vec3.len(body.vel);
    var vLocal = Quat.invRotateVec3(body.quat, body.vel);
    var euler = Quat.toEuler(body.quat);

    var groundY = 0;
    if (collider && typeof collider.getGroundHeightAt === 'function') {
      var gh = collider.getGroundHeightAt(body.pos[0], body.pos[2], body.pos[1] + 2.5);
      if (isFinite(gh)) groundY = gh;
    }

    body.speedMs = speed;
    body.airspeedMs = Math.max(0, vLocal[2]);
    body.altitudeM = Math.max(0, (body.pos[1] + body._comMinY) - groundY);
    // Contract §2.2: +pitch is nose down; HUD pitchDeg shows nose UP as positive (+°)
    body.pitchDeg = -euler.pitch * RAD_TO_DEG;
    body.rollDeg = euler.roll * RAD_TO_DEG;
    body.lastLiftKn = lastLiftKn;
    body.lastThrustKn = lastThrustKn;
  }

  // ==================== Core 6-DOF Multiphysics Step ====================
  function stepVehicle(body, rawInput, mapCollider, dt) {
    if (!body) return;
    var collider = mapCollider || FALLBACK_COLLIDER;
    var inp = normalizeInput(rawInput);
    var clampedDt = clamp(dt || 0, 0, FIXED_DT * MAX_SUBSTEPS);

    if (clampedDt <= 1e-6) {
      updateTelemetry(body, collider, body.lastLiftKn || 0, body.lastThrustKn || 0);
      return;
    }

    var steps = Math.min(MAX_SUBSTEPS, Math.max(1, Math.ceil(clampedDt / FIXED_DT)));
    var h = clampedDt / steps;

    // Backup for NaN failsafe
    var safePos = [body.pos[0], body.pos[1], body.pos[2]];
    var safeQuat = [body.quat[0], body.quat[1], body.quat[2], body.quat[3]];

    // Flip upright pulse (G key)
    if (body._flipCooldown > 0) body._flipCooldown = Math.max(0, body._flipCooldown - clampedDt);
    if (inp.flipUpright && body._flipCooldown <= 0) {
      var curEuler = Quat.toEuler(body.quat);
      var uprightQ = Quat.fromEuler(curEuler.yaw, 0, 0);
      body.quat = Quat.slerp(body.quat, uprightQ, 0.92);
      body.vel[1] = Math.max(body.vel[1], 7.5);
      body.angVel[0] *= 0.1;
      body.angVel[2] *= 0.1;
      body._flipCooldown = 0.65;
    }

    // Divide accumulated external force/torque evenly across substeps
    var extFx = body._extForce[0], extFy = body._extForce[1], extFz = body._extForce[2];
    var extTx = body._extTorque[0], extTy = body._extTorque[1], extTz = body._extTorque[2];
    body._extForce[0] = 0; body._extForce[1] = 0; body._extForce[2] = 0;
    body._extTorque[0] = 0; body._extTorque[1] = 0; body._extTorque[2] = 0;

    var finalLiftKn = 0;
    var finalThrustKn = 0;
    var totalContactsLast = 0;

    for (var s = 0; s < steps; s++) {
      var fWorld = [extFx, extFy - body.mass * GRAVITY, extFz];
      var tWorld = [extTx, extTy, extTz];
      var tLocal = [0, 0, 0];

      var stepLiftKn = 0;
      var stepThrustKn = 0;
      var stepGroundContacts = 0;

      // Body basis vectors in world space
      var bodyLeft = Quat.rotateVec3(body.quat, [1, 0, 0]);
      var bodyUp = Quat.rotateVec3(body.quat, [0, 1, 0]);
      var bodyFwd = Quat.rotateVec3(body.quat, [0, 0, 1]);
      var bodyDown = [-bodyUp[0], -bodyUp[1], -bodyUp[2]];

      var vLocal = Quat.invRotateVec3(body.quat, body.vel);
      var wLocal = Quat.invRotateVec3(body.quat, body.angVel);
      var euler = Quat.toEuler(body.quat);
      var speed = Vec3.len(body.vel);

      // Update cooldowns & timers
      if (body.jumpCooldown > 0) body.jumpCooldown = Math.max(0, body.jumpCooldown - h);
      if (body._jumpGrace > 0) body._jumpGrace = Math.max(0, body._jumpGrace - h);

      // Heat cooling & overheat recovery
      body.heat = Math.max(0, body.heat - body.coolRate * h);
      if (body.overheated && body.heat <= body.heatMax * 0.35) {
        body.overheated = false;
      }

      // Smooth throttle state (planes maintain cruise throttle while airborne)
      var profile = body.controlProfile;
      if (profile === 'plane') {
        if (inp.throttle > 0.05) {
          body.throttleState = clamp(body.throttleState + 1.25 * inp.throttle * h, 0, 1);
        } else if (inp.throttle < -0.05) {
          body.throttleState = clamp(body.throttleState + 1.45 * inp.throttle * h, body.grounded ? -0.5 : 0, 1);
        } else if (!body.grounded && body.altitudeM > 2.5 && body.throttleState > 0.35) {
          // Gently hold cruise throttle while flying
          if (body.throttleState > 0.68) {
            body.throttleState = Math.max(0.68, body.throttleState - 0.06 * h);
          }
        } else if (body.grounded) {
          body.throttleState = lerp(body.throttleState, 0, Math.min(1, 3.2 * h));
        }
        if (inp.boost && body.energy > 0.5 && !body.overheated) {
          body.throttleState = Math.max(body.throttleState, 0.85);
        }
      } else {
        body.throttleState = lerp(body.throttleState, inp.throttle, Math.min(1, 10 * h));
      }

      // Compute unified aero/flight control commands (pitch/roll/yaw)
      var effPitch = inp.pitch;
      var effRoll = inp.roll;
      var effYaw = inp.yaw;
      if (profile === 'plane') {
        if (Math.abs(effPitch) < 0.05 && Math.abs(inp.vertical) > 0.05) effPitch = inp.vertical;
        if (Math.abs(effRoll) < 0.05 && Math.abs(inp.steer) > 0.05) effRoll = -inp.steer;
        if (Math.abs(effYaw) < 0.05 && Math.abs(inp.strafe) > 0.05) effYaw = inp.strafe;

        // Optional fly-by-wire mouse guidance when pilot isn't overriding pitch/roll
        if (inp.aimDirWorld && !body.grounded && Math.abs(effPitch) < 0.05 && Math.abs(effRoll) < 0.05) {
          var aimUnit = Vec3.norm(inp.aimDirWorld);
          if (Vec3.lenSq(aimUnit) > 0.5) {
            var aimLoc = Quat.invRotateVec3(body.quat, aimUnit);
            effPitch = clamp(aimLoc[1] * 2.4, -0.85, 0.85);
            effRoll = clamp(-aimLoc[0] * 1.9 - euler.roll * 0.45, -0.85, 0.85);
            if (Math.abs(effYaw) < 0.05) {
              effYaw = clamp(aimLoc[0] * 1.2, -0.6, 0.6);
            }
          }
        }
        // Coordinated turn rudder assist during banking
        if (!body.grounded && Math.abs(effRoll) > 0.1 && Math.abs(effYaw) < 0.1) {
          effYaw = clamp(-effRoll * 0.28, -0.45, 0.45);
        }
      }

      // Landing gear auto-retract when plane is airborne above 3.2m
      var targetGear = (body._wings.length > 0 && !body.grounded && body.altitudeM > 3.2) ? 1 : 0;
      body.gearRetract = lerp(body.gearRetract, targetGear, Math.min(1, 2.5 * h));

      // Map boost pad check
      if (typeof collider.getBoostPadAt === 'function') {
        var padQueryPt = [body.pos[0], body.pos[1] + body._comMinY + 0.5, body.pos[2]];
        var pad = collider.getBoostPadAt(padQueryPt);
        if (pad) {
          var pwr = (pad.power || 22) * body.mass;
          fWorld[0] += (pad.dx || 0) * pwr;
          fWorld[1] += (pad.dy || 0) * pwr;
          fWorld[2] += (pad.dz || 0) * pwr;
        }
      }

      // ---------------- 1. WHEEL / TREAD / LANDING GEAR SUSPENSION ----------------
      var wheels = body._wheels;
      var wheelCount = wheels.length;
      if (wheelCount > 0) {
        var wheelGroundedCount = 0;
        var skidGroundedCount = 0;
        var massPerWheel = body.mass / Math.max(1, wheelCount);
        var forwardSpeedAbs = Math.abs(vLocal[2]);
        var speedSteerFade = 1 / (1 + forwardSpeedAbs * forwardSpeedAbs * 0.0012);

        for (var wi = 0; wi < wheelCount; wi++) {
          var wItem = wheels[wi];
          var wIdx = wItem.idx;
          var wBk = wItem.bk;
          var wDef = wItem.w;
          var ws = body.wheelStates[wIdx];

          if (wDef.isLandingGear && body.gearRetract > 0.72) {
            ws.grounded = false;
            ws.compression = lerp(ws.compression, 0, Math.min(1, 10 * h));
            continue;
          }

          var relX = wBk.x - body.comLocal[0];
          var relZ = wBk.z - body.comLocal[2];

          // Steering angle update
          var targetSteer = 0;
          if (!wDef.skidSteer && wDef.steerMax > 0) {
            var steerSign = 0;
            if (relZ > 0.15) {
              steerSign = 1.0;
            } else if (relZ < -0.15) {
              steerSign = body._hasFrontWheels ? -0.15 * clamp(1 - forwardSpeedAbs / 24, 0, 1) : -1.0;
            } else {
              steerSign = 0.5;
            }
            targetSteer = inp.steer * wDef.steerMax * steerSign * speedSteerFade;
          }
          ws.steerAngle = lerp(ws.steerAngle, targetSteer, Math.min(1, 14 * h));

          var mountW = localBlockToWorld(body, wBk.x, wBk.y, wBk.z);
          var rayTopOffset = 0.25;
          var rayOrigin = [
            mountW[0] + bodyUp[0] * rayTopOffset,
            mountW[1] + bodyUp[1] * rayTopOffset,
            mountW[2] + bodyUp[2] * rayTopOffset,
          ];
          var maxRayLen = rayTopOffset + wDef.restLength + wDef.radius;
          var wHit = collider.raycast(rayOrigin, bodyDown, maxRayLen);

          if (wHit && wHit.t >= 0 && wHit.t <= maxRayLen && Vec3.dot(wHit.normal, bodyUp) > 0.22) {
            wheelGroundedCount++;
            stepGroundContacts++;
            if (wDef.skidSteer) skidGroundedCount++;

            var distFromCenter = wHit.t - rayTopOffset;
            var comp = clamp((wDef.restLength + wDef.radius) - distFromCenter, 0, wDef.restLength * 1.25);
            ws.compression = clamp(comp / Math.max(0.05, wDef.restLength), 0, 1);
            ws.grounded = true;

            var hitN = wHit.normal;
            var contactPt = wHit.point;
            var vContact = velocityAtWorldPoint(body, contactPt);
            var vNorm = Vec3.dot(vContact, hitN);

            // Spring + progressive bump-stop + damper
            var bumpStop = comp > wDef.restLength * 0.85
              ? wDef.springK * 2.4 * (comp - wDef.restLength * 0.85)
              : 0;
            var fn = Math.max(0, wDef.springK * comp + bumpStop - wDef.damperC * vNorm);
            var maxFn = Math.min(body.mass * GRAVITY * 1.7, wDef.springK * wDef.restLength * 2.6);
            fn = clamp(fn, 0, maxFn);

            // Stabilized application point avoids artificial high-CG rollovers on boxy voxel cars
            var suspPt = [
              lerp(contactPt[0], mountW[0], 0.45),
              lerp(contactPt[1], mountW[1], 0.45),
              lerp(contactPt[2], mountW[2], 0.45),
            ];
            addForceAt(fWorld, tWorld, body.pos, [hitN[0] * fn, hitN[1] * fn, hitN[2] * fn], suspPt);

            // Wheel forward & left basis respecting 6-dir orientation (dir=2 reverse, dir=1/3 lateral, dir=4/5 safe caster)
            var wDir = wItem.dir;
            var sinS = Math.sin(ws.steerAngle);
            var cosS = Math.cos(ws.steerAngle);
            var baseFwdL, baseLeftL;
            var isVerticalWheel = (wDir === 4 || wDir === 5);
            if (isVerticalWheel) {
              baseFwdL = [0, 0, 1];
              baseLeftL = [1, 0, 0];
            } else {
              baseFwdL = M.dirToVecLocal(wDir);
              baseLeftL = Quat.rotateVec3(wItem.dirQuat, [1, 0, 0]);
            }
            var steeredFwdL = [
              baseFwdL[0] * cosS + baseLeftL[0] * sinS,
              0,
              baseFwdL[2] * cosS + baseLeftL[2] * sinS,
            ];
            var steeredLeftL = [
              baseLeftL[0] * cosS - baseFwdL[0] * sinS,
              0,
              baseLeftL[2] * cosS - baseFwdL[2] * sinS,
            ];
            var wFwdW = safeTangent(Quat.rotateVec3(body.quat, steeredFwdL), hitN, bodyFwd);
            var wLeftW = safeTangent(Quat.rotateVec3(body.quat, steeredLeftL), hitN, bodyLeft);

            var vFwd = Vec3.dot(vContact, wFwdW);
            var vLat = Vec3.dot(vContact, wLeftW);

            ws.spinAngle += (vFwd / Math.max(0.25, wDef.radius)) * h;

            // Longitudinal drive & braking
            var driveCmd = inp.throttle;
            if (wDef.skidSteer) {
              var sideSign = relX >= 0 ? -1 : 1; // +X is left; left backward + right forward => +Y yaw left
              if (wDir === 2) sideSign = -sideSign;
              driveCmd = clamp(inp.throttle + sideSign * inp.steer * 1.15, -1.15, 1.15);
            } else if (wDef.isLandingGear && profile === 'plane') {
              driveCmd = body.throttleState;
            } else if ((wDir === 1 || wDir === 3) && Math.abs(inp.strafe) > 0.05 && Math.abs(inp.throttle) < 0.05) {
              // Side-mounted wheels also respond cleanly to Q/E strafe
              driveCmd = inp.strafe * (wDir === 1 ? 1 : -1);
            }
            if (isVerticalWheel) driveCmd *= 0.35;

            var isRearHandbrake = inp.brake && profile === 'ground' && relZ <= 0.15;
            var loadFactor = clamp(fn / Math.max(10, (body.mass * GRAVITY) / Math.max(1, wheelCount)), 0.45, 1.35);
            var vMaxEff = wDef.maxSpeed * ((inp.boost && body.energy > 0.5 && !body.overheated) ? 1.25 : 1.0);
            var fDrive = 0;

            if (isRearHandbrake) {
              fDrive = clamp(-vFwd * massPerWheel * 12.0, -wDef.driveForce * 1.8, wDef.driveForce * 1.8);
            } else if (Math.abs(driveCmd) > 0.04) {
              var pushingPastMax = (driveCmd > 0 && vFwd > vMaxEff) || (driveCmd < 0 && vFwd < -vMaxEff * 0.65);
              if (!pushingPastMax) {
                var reversing = driveCmd * vFwd < -1.0;
                var boostDrive = (inp.boost && body.energy > 0.5 && !body.overheated && !wDef.isLandingGear) ? 1.28 : 1.0;
                fDrive = driveCmd * wDef.driveForce * boostDrive * (0.55 + 0.45 * loadFactor) * (reversing ? 1.55 : 1.0);
              }
            } else {
              // Natural rolling resistance
              var rollDrag = wDef.isLandingGear ? 0.55 : (wDef.skidSteer ? 3.8 : 2.1);
              fDrive = clamp(-vFwd * massPerWheel * rollDrag, -wDef.driveForce * 0.9, wDef.driveForce * 0.9);
            }

            // Lateral tire grip / drift
            var grip = wDef.lateralGrip || 1.15;
            if (isRearHandbrake) grip *= 0.36;
            if (wDef.skidSteer && Math.abs(inp.steer) > 0.12) grip *= 0.35;
            var maxLat = Math.max(fn * grip * 1.15, wDef.driveForce * grip * 1.25);
            var fLat = clamp(-vLat * grip * massPerWheel * 7.8, -maxLat, maxLat);

            var tireForceW = [
              wFwdW[0] * fDrive + wLeftW[0] * fLat,
              wFwdW[1] * fDrive + wLeftW[1] * fLat,
              wFwdW[2] * fDrive + wLeftW[2] * fLat,
            ];
            var tirePt = [
              lerp(contactPt[0], mountW[0], 0.58),
              lerp(contactPt[1], mountW[1], 0.58),
              lerp(contactPt[2], mountW[2], 0.58),
            ];
            addForceAt(fWorld, tWorld, body.pos, tireForceW, tirePt);
          } else {
            ws.grounded = false;
            ws.compression = lerp(ws.compression, 0, Math.min(1, 10 * h));
            ws.spinAngle += inp.throttle * 6.0 * h;
          }
        }

        // Grounded anti-roll sway bar & clean skid-steer yaw assist for tanks
        if (wheelGroundedCount > 0) {
          var groundFrac = wheelGroundedCount / wheelCount;
          if (profile === 'ground') {
            var antiRoll = body.inertiaLocal[2] * 4.5 * groundFrac;
            tLocal[2] += clamp(-euler.roll * antiRoll - wLocal[2] * body.inertiaLocal[2] * 1.6 * groundFrac, -antiRoll, antiRoll);
          }
          if (skidGroundedCount > 0 && Math.abs(inp.steer) > 0.05) {
            var targetYawRate = inp.steer * 1.48;
            var yawErr = targetYawRate - wLocal[1];
            tLocal[1] += clamp(yawErr * body.inertiaLocal[1] * 4.2, -body.inertiaLocal[1] * 7.5, body.inertiaLocal[1] * 7.5);
          }
        }
      }

      // ---------------- 2. MAGLEV WHEELS & ANTI-GRAVITY HOVER PADS ----------------
      var hovers = body._hovers;
      var hoverCount = hovers.length;
      if (hoverCount > 0) {
        var activeHovers = 0;
        var activeVerticalHovers = 0;
        var verticalHoverTotal = 0;
        for (var hvc = 0; hvc < hoverCount; hvc++) {
          if (hovers[hvc].isVertical) verticalHoverTotal++;
        }
        var avgGroundNorm = [0, 0, 0];
        var hoverWeightShare = (body.mass * GRAVITY) / Math.max(1, verticalHoverTotal);
        var hoverMassShare = body.mass / Math.max(1, verticalHoverTotal || hoverCount);
        var downHoverRayDir = Vec3.norm([
          lerp(bodyDown[0], 0, 0.38),
          lerp(bodyDown[1], -1, 0.38),
          lerp(bodyDown[2], 0, 0.38),
        ]);

        for (var hi = 0; hi < hoverCount; hi++) {
          var hItem = hovers[hi];
          var hIdx = hItem.idx;
          var hBk = hItem.bk;
          var hv = hItem.hv;
          var hs = body.hoverStates[hIdx];

          var hTarget = hv.targetHeight;
          if (hItem.isVertical) {
            if (inp.vertical > 0.05) {
              hTarget += (hv.jumpBoost || 0.6) * 1.55 * inp.vertical;
            } else if (inp.vertical < -0.05) {
              hTarget = Math.max(0.7, hTarget + 0.5 * inp.vertical);
            }
          }

          var hMountW = localBlockToWorld(body, hBk.x, hBk.y, hBk.z);
          var hoverRayDir = hItem.isVertical
            ? downHoverRayDir
            : Vec3.norm(Quat.rotateVec3(body.quat, hItem.rayLocal));
          if (Vec3.lenSq(hoverRayDir) < 0.25) hoverRayDir = downHoverRayDir;
          var hHit = collider.raycast(hMountW, hoverRayDir, hv.maxRayDist);

          if (hHit && hHit.t >= 0 && hHit.t <= hv.maxRayDist) {
            activeHovers++;
            var distH = hHit.t;
            var hNorm = hHit.normal;
            var liftDir;
            if (hItem.isVertical) {
              activeVerticalHovers++;
              stepGroundContacts++;
              avgGroundNorm[0] += hNorm[0];
              avgGroundNorm[1] += hNorm[1];
              avgGroundNorm[2] += hNorm[2];
              // Blend world up + ramp normal for smooth ramp climbing
              liftDir = Vec3.norm([
                lerp(0, hNorm[0], 0.38),
                lerp(1, hNorm[1], 0.38),
                lerp(0, hNorm[2], 0.38),
              ]);
            } else {
              // Side/wall-facing hover pad repulses smoothly along surface normal without NaN
              liftDir = Vec3.norm(hNorm);
              if (Vec3.lenSq(liftDir) < 0.25) liftDir = [0, 1, 0];
            }
            var vHoverPt = velocityAtWorldPoint(body, hMountW);
            var vUp = Vec3.dot(vHoverPt, liftDir);

            // Smooth feedforward tapers smoothly beyond target height so craft never floats away off cliffs
            var prox = distH <= hTarget
              ? 1.0
              : clamp(1.0 - (distH - hTarget) / Math.max(0.65, hv.maxRayDist - hTarget), 0, 1);
            var ff = hItem.isVertical ? hoverWeightShare * prox : 0;
            var err = hTarget - distH;
            var lowCushion = distH < hTarget * 0.65
              ? hv.kp * 2.2 * (hTarget * 0.65 - distH)
              : 0;
            // Ensure damping is at least ~0.65 critical for light hover builds to guarantee zero oscillation
            var effKd = Math.max(hv.kd, 1.15 * Math.sqrt(hv.kp * Math.max(0.6, hoverMassShare)));
            var fHover = clamp(ff + hv.kp * err + lowCushion - effKd * vUp, 0, hv.maxForce);

            var hoverAppPt = [
              lerp(hMountW[0], body.pos[0], 0.25),
              lerp(hMountW[1], body.pos[1], 0.25),
              lerp(hMountW[2], body.pos[2], 0.25),
            ];
            addForceAt(fWorld, tWorld, body.pos, [liftDir[0] * fHover, liftDir[1] * fHover, liftDir[2] * fHover], hoverAppPt);
            if (hItem.isVertical) stepLiftKn += fHover;

            // Low-friction omnidirectional horizontal hover propulsion (for downward hover pads)
            if (hItem.isVertical) {
              var hFwd = safeTangent(bodyFwd, liftDir, [0, 0, 1]);
              var hLeft = safeTangent(bodyLeft, liftDir, [1, 0, 0]);
              var vHFwd = Vec3.dot(body.vel, hFwd);
              var vHLeft = Vec3.dot(body.vel, hLeft);

              var hBoost = (inp.boost && body.energy > 0.5 && !body.overheated) ? 1.32 : 1.0;
              var hMaxSpd = hv.maxSpeed * hBoost;

              var fHFwd = 0;
              if (Math.abs(inp.throttle) > 0.04) {
                if (!((inp.throttle > 0 && vHFwd > hMaxSpd) || (inp.throttle < 0 && vHFwd < -hMaxSpd * 0.7))) {
                  fHFwd = inp.throttle * hv.thrustForce * hBoost;
                }
              } else {
                fHFwd = -vHFwd * hoverMassShare * 0.9;
              }

              var fHLat = 0;
              if (Math.abs(inp.strafe) > 0.04) {
                if (!((inp.strafe > 0 && vHLeft > hMaxSpd * 0.85) || (inp.strafe < 0 && vHLeft < -hMaxSpd * 0.85))) {
                  fHLat = inp.strafe * hv.strafeForce * hBoost;
                }
              } else {
                // Smooth drifty lateral glide damping
                fHLat = -vHLeft * hoverMassShare * 1.45;
              }

              if (inp.brake) {
                fHFwd += -vHFwd * hoverMassShare * 4.2;
                fHLat += -vHLeft * hoverMassShare * 4.2;
              }

              fWorld[0] += hFwd[0] * fHFwd + hLeft[0] * fHLat;
              fWorld[1] += hFwd[1] * fHFwd + hLeft[1] * fHLat;
              fWorld[2] += hFwd[2] * fHFwd + hLeft[2] * fHLat;
            }

            hs.thrustRatio = clamp(fHover / Math.max(1, hv.maxForce), 0, 1);
            hs.groundDist = distH;
          } else {
            hs.thrustRatio = lerp(hs.thrustRatio, 0.12, Math.min(1, 8 * h));
            hs.groundDist = hv.maxRayDist;
          }
        }

        if (activeVerticalHovers > 0) {
          // Hover smooth yaw steering + terrain-aligned auto-level
          var yawTarget = inp.steer * 2.35;
          var yawGain = body.inertiaLocal[1] * 5.2;
          tLocal[1] += clamp((yawTarget - wLocal[1]) * yawGain, -yawGain * 2.2, yawGain * 2.2);

          var terrainUp = Vec3.norm([
            lerp(0, avgGroundNorm[0] / activeVerticalHovers, 0.55),
            lerp(1, avgGroundNorm[1] / activeVerticalHovers, 0.55),
            lerp(0, avgGroundNorm[2] / activeVerticalHovers, 0.55),
          ]);
          var alignAxis = Vec3.cross(bodyUp, terrainUp);
          var alignLocal = Quat.invRotateVec3(body.quat, alignAxis);
          tLocal[0] += alignLocal[0] * body.inertiaLocal[0] * 14.0 - wLocal[0] * body.inertiaLocal[0] * 4.2;
          tLocal[2] += alignLocal[2] * body.inertiaLocal[2] * 14.0 - wLocal[2] * body.inertiaLocal[2] * 4.2;
        }
      }

      // ---------------- 3. MECH WALKING LEGS ----------------
      var legs = body._legs;
      var legCount = legs.length;
      if (legCount > 0) {
        var groundedLegs = 0;
        var totalJumpImpulse = 0;
        var maxJumpCd = 2.0;
        var legWeightShare = (body.mass * GRAVITY) / legCount;
        var legMassShare = body.mass / legCount;
        var horizSpeed = Math.sqrt(body.vel[0] * body.vel[0] + body.vel[2] * body.vel[2]);
        body._gaitClock += horizSpeed * h * 3.0;

        var legRayDir = Vec3.norm([
          lerp(0, bodyDown[0], 0.2),
          lerp(-1, bodyDown[1], 0.2),
          lerp(0, bodyDown[2], 0.2),
        ]);

        var mFwd = Vec3.norm([bodyFwd[0], 0, bodyFwd[2]]);
        if (Vec3.lenSq(mFwd) < 0.1) mFwd = [0, 0, 1];
        var mLeft = Vec3.norm([bodyLeft[0], 0, bodyLeft[2]]);
        if (Vec3.lenSq(mLeft) < 0.1) mLeft = [1, 0, 0];

        for (var li = 0; li < legCount; li++) {
          var lItem = legs[li];
          var lIdx = lItem.idx;
          var lBk = lItem.bk;
          var lg = lItem.lg;
          var ls = body.legStates[lIdx];

          totalJumpImpulse += lg.jumpImpulse || 185;
          if ((lg.jumpCooldown || 2.0) > maxJumpCd) maxJumpCd = lg.jumpCooldown;

          var lMountW = localBlockToWorld(body, lBk.x, lBk.y, lBk.z);
          var lTopOffset = 0.3;
          var lOrigin = [lMountW[0], lMountW[1] + lTopOffset, lMountW[2]];
          var lHit = collider.raycast(lOrigin, legRayDir, lg.maxRayDist + lTopOffset);

          var isLegGrounded = false;
          if (lHit && lHit.t >= 0 && lHit.t <= lg.maxRayDist + lTopOffset) {
            var distL = lHit.t - lTopOffset;
            isLegGrounded = true;
            groundedLegs++;
            stepGroundContacts++;

            if (body._jumpGrace <= 0) {
              var standH = lg.standHeight + (inp.vertical < -0.05 ? -0.35 : 0);
              var proxL = distL <= standH ? 1.0 : clamp(1.0 - (distL - standH) / Math.max(0.5, lg.maxRayDist - standH), 0, 1);
              var vLegY = velocityAtWorldPoint(body, lMountW)[1];
              var effLegKd = Math.max(lg.kd, 1.2 * Math.sqrt(lg.kp * Math.max(1.0, legMassShare)));
              var fSup = clamp(legWeightShare * proxL + lg.kp * (standH - distL) - effLegKd * vLegY, 0, lg.maxSupportForce);
              var legAppPt = [
                lerp(lMountW[0], body.pos[0], 0.4),
                lerp(lMountW[1], body.pos[1], 0.4),
                lerp(lMountW[2], body.pos[2], 0.4),
              ];
              addForceAt(fWorld, tWorld, body.pos, [0, fSup, 0], legAppPt);
            }

            // Walking & strafing traction
            var vMFwd = Vec3.dot(body.vel, mFwd);
            var vMLat = Vec3.dot(body.vel, mLeft);
            var mBoost = (inp.boost && body.energy > 0.5 && !body.overheated) ? 1.28 : 1.0;
            var fWalk = 0;
            if (Math.abs(inp.throttle) > 0.04) {
              if (!((inp.throttle > 0 && vMFwd > lg.maxSpeed * mBoost) || (inp.throttle < 0 && vMFwd < -lg.maxSpeed * 0.75))) {
                fWalk = inp.throttle * lg.walkForce * mBoost;
              }
            } else {
              fWalk = -vMFwd * legMassShare * 6.5;
            }

            var fStrafe = 0;
            if (Math.abs(inp.strafe) > 0.04) {
              if (!((inp.strafe > 0 && vMLat > lg.maxSpeed * 0.85) || (inp.strafe < 0 && vMLat < -lg.maxSpeed * 0.85))) {
                fStrafe = inp.strafe * lg.strafeForce * mBoost;
              }
            } else {
              fStrafe = -vMLat * legMassShare * 6.5;
            }

            fWorld[0] += mFwd[0] * fWalk + mLeft[0] * fStrafe;
            fWorld[2] += mFwd[2] * fWalk + mLeft[2] * fStrafe;
          }

          var sidePhase = (lBk.x > 0 || (lBk.x === 0 && li % 2 === 0)) ? 0 : Math.PI;
          var legPhase = body._gaitClock + sidePhase;
          var strideAmp = clamp(horizSpeed / 10.0, 0, 1) * 0.46;
          ls.phase = legPhase;
          ls.grounded = isLegGrounded;
          ls.strideOffset = isLegGrounded ? Math.sin(legPhase) * strideAmp : lerp(ls.strideOffset, 0.25, Math.min(1, 8 * h));
        }

        if (groundedLegs > 0) {
          // Active bipedal hip/ankle stabilization keeps tall 2-legged mechs upright with subtle dynamic stride lean
          var leanPitch = inp.throttle * 0.09;
          var leanRoll = -inp.strafe * 0.08;
          tLocal[0] += (leanPitch - euler.pitch) * body.inertiaLocal[0] * 26.0 - wLocal[0] * body.inertiaLocal[0] * 7.5;
          tLocal[2] += (leanRoll - euler.roll) * body.inertiaLocal[2] * 26.0 - wLocal[2] * body.inertiaLocal[2] * 7.5;
          // Crisp mech yaw turning
          var mYawTarget = inp.steer * 2.2;
          tLocal[1] += (mYawTarget - wLocal[1]) * body.inertiaLocal[1] * 6.5;

          // Burst hydraulic jump (Space)
          if (inp.vertical > 0.25 && body.jumpCooldown <= 0) {
            body.vel[1] = Math.max(body.vel[1], 0) + totalJumpImpulse * body.invMass;
            body.jumpCooldown = maxJumpCd;
            body._jumpGrace = 0.16;
          }
        }
      }

      // ---------------- 4. 6-DIRECTION JET ENGINES & VECTORING AFTERBURNERS ----------------
      var jets = body._jets;
      var jetBoosting = false;
      if (jets.length > 0) {
        var canBoost = inp.boost && body.energy > 0.5 && !body.overheated;
        var hasGroundProp = (wheels.length + hovers.length + legs.length) > 0;
        var hasFwdJet = false;
        var hasLeftJet = false;
        var hasRightJet = false;
        for (var jk = 0; jk < jets.length; jk++) {
          var jd = jets[jk].dir;
          if (jd === 0) hasFwdJet = true;
          else if (jd === 1) hasLeftJet = true;
          else if (jd === 3) hasRightJet = true;
        }

        var fwdJetThrottle = 0;
        var fwdJetBoost = false;
        if (profile === 'plane') {
          fwdJetBoost = canBoost && body.throttleState >= -0.05;
          fwdJetThrottle = clamp(body.throttleState, 0, 1);
        } else if (profile === 'heli') {
          fwdJetBoost = canBoost;
          fwdJetThrottle = fwdJetBoost ? 1.0 : Math.max(0, inp.throttle * 0.55);
        } else {
          fwdJetBoost = canBoost;
          if (fwdJetBoost) {
            fwdJetThrottle = 1.0;
          } else if (inp.throttle > 0.05) {
            fwdJetThrottle = hasGroundProp ? 0.3 * inp.throttle : inp.throttle;
          }
        }

        var leverScale = (inp.stabilize || body._gyros.length > 0) ? 0.22 : 0.42;
        for (var ji = 0; ji < jets.length; ji++) {
          var jItem = jets[ji];
          var jBk = jItem.bk;
          var jt = jItem.jt;
          var jDir = jItem.dir;
          var dirL = jItem.dirLocal;

          var thrust = 0;
          var thisJetBoost = false;

          if (jDir === 0) {
            // Forward (+Z) main jet
            if (fwdJetBoost) {
              thrust = jt.boostThrust;
              thisJetBoost = true;
            } else if (fwdJetThrottle > 0.01) {
              thrust = jt.cruiseThrust * fwdJetThrottle;
            }
          } else if (jDir === 2) {
            // Backward (-Z) retro / reverse jet
            if (inp.throttle < -0.05) {
              if (canBoost) {
                thrust = jt.boostThrust;
                thisJetBoost = true;
              } else {
                thrust = jt.cruiseThrust * Math.abs(inp.throttle);
              }
            } else if (inp.brake && vLocal[2] > 1.0) {
              thrust = jt.cruiseThrust * 0.85;
            } else if (canBoost && !hasFwdJet && Math.abs(inp.throttle) < 0.05) {
              thrust = jt.boostThrust;
              thisJetBoost = true;
            }
          } else if (jDir === 1) {
            // Left (+X) lateral RCS / strafe jet
            if (inp.strafe > 0.05) {
              if (canBoost) {
                thrust = jt.boostThrust;
                thisJetBoost = true;
              } else {
                thrust = jt.cruiseThrust * inp.strafe;
              }
            } else if (canBoost && !hasRightJet && inp.strafe >= -0.05) {
              thrust = jt.boostThrust;
              thisJetBoost = true;
            }
          } else if (jDir === 3) {
            // Right (-X) lateral RCS / strafe jet
            if (inp.strafe < -0.05) {
              if (canBoost) {
                thrust = jt.boostThrust;
                thisJetBoost = true;
              } else {
                thrust = jt.cruiseThrust * Math.abs(inp.strafe);
              }
            } else if (canBoost && !hasLeftJet && inp.strafe <= 0.05) {
              thrust = jt.boostThrust;
              thisJetBoost = true;
            }
          } else if (jDir === 4) {
            // Upward (+Y) VTOL lift jet (nozzle downward)
            if (inp.vertical > 0.05) {
              if (canBoost) {
                thrust = jt.boostThrust;
                thisJetBoost = true;
              } else {
                // Strong VTOL climb thrust on Space so even light single-jet VTOL craft lift cleanly
                var vtolPower = lerp(jt.cruiseThrust, jt.boostThrust, 0.55);
                thrust = vtolPower * inp.vertical;
                if (body.energy > 0.5 && !body.overheated) {
                  body.energy = Math.max(0, body.energy - (jt.energyDrain || 11) * 0.35 * h);
                  body.heat = Math.min(body.heatMax, body.heat + (jt.heatRate || 6) * 0.35 * h);
                }
              }
            } else if (canBoost && inp.vertical >= -0.05) {
              thrust = jt.boostThrust;
              thisJetBoost = true;
            } else if (inp.throttle > 0.05 && !hasGroundProp && !hasFwdJet) {
              thrust = lerp(jt.cruiseThrust, jt.boostThrust, 0.35) * inp.throttle;
            }
          } else if (jDir === 5) {
            // Downward (-Y) downforce / track-glue jet (nozzle upward)
            if (canBoost) {
              thrust = jt.boostThrust;
              thisJetBoost = true;
            } else if (inp.vertical < -0.05) {
              thrust = jt.cruiseThrust * Math.abs(inp.vertical);
            } else if (Math.abs(inp.throttle) > 0.05 || speed > 10.0) {
              var dfFactor = clamp(Math.max(Math.abs(inp.throttle), speed / 34.0), 0, 1);
              thrust = jt.cruiseThrust * dfFactor;
            }
          }

          if (thisJetBoost) {
            jetBoosting = true;
            body.energy = Math.max(0, body.energy - (jt.energyDrain || 11) * h);
            body.heat = Math.min(body.heatMax, body.heat + (jt.heatRate || 6) * h);
            if (body.heat >= body.heatMax) body.overheated = true;
          }

          if (thrust > 0.01) {
            var dirW = Quat.rotateVec3(body.quat, dirL);
            fWorld[0] += dirW[0] * thrust;
            fWorld[1] += dirW[1] * thrust;
            fWorld[2] += dirW[2] * thrust;
            stepThrustKn += thrust;
            if (jDir === 4) stepLiftKn += thrust;

            // Real 3D CoT offset torque (damped & clamped to stay fun and non-divergent)
            var rxL = jBk.x - body.comLocal[0];
            var ryL = jBk.y - body.comLocal[1];
            var rzL = jBk.z - body.comLocal[2];
            var fxL = dirL[0] * thrust;
            var fyL = dirL[1] * thrust;
            var fzL = dirL[2] * thrust;
            var rawTx = (ryL * fzL - rzL * fyL) * leverScale;
            var rawTy = (rzL * fxL - rxL * fzL) * leverScale;
            var rawTz = (rxL * fyL - ryL * fxL) * leverScale;
            var maxOffsetTau = Math.min(body.mass * 12.0, thrust * 1.4);
            var rawLen = Math.sqrt(rawTx * rawTx + rawTy * rawTy + rawTz * rawTz);
            if (rawLen > maxOffsetTau && rawLen > 1e-6) {
              var kOff = maxOffsetTau / rawLen;
              rawTx *= kOff; rawTy *= kOff; rawTz *= kOff;
            }
            tLocal[0] += rawTx;
            tLocal[1] += rawTy;
            tLocal[2] += rawTz;

            // Thrust vectoring gimbal control (especially afterburner)
            if (jt.gimbalTorque > 0 && (profile === 'plane' || jDir === 4 || !body.grounded)) {
              var gScale = clamp(thrust / Math.max(1, jt.cruiseThrust), 0.35, 1.5);
              tLocal[0] += -effPitch * jt.gimbalTorque * 1.25 * gScale;
              tLocal[1] += effYaw * jt.gimbalTorque * 0.8 * gScale;
              tLocal[2] += effRoll * jt.gimbalTorque * 0.45 * gScale;
            }
          }
        }
      }

      // Regenerate energy when not afterburning
      if (!jetBoosting) {
        body.energy = Math.min(body.energyMax, body.energy + body.energyRegen * h);
      }

      // ---------------- 5. HELICOPTER MAIN ROTOR (6-DIR) & TAIL ROTOR ----------------
      var rotors = body._rotors;
      var hasTailRotor = body._tailRotors.length > 0;
      var hasVerticalRotor = false;
      if (rotors.length > 0) {
        var sumVertMaxLift = 0;
        var maxSpinRate = 28;
        var sumCyclicTorque = 0;
        var vertRotorCount = 0;
        for (var ri = 0; ri < rotors.length; ri++) {
          if (rotors[ri].rt.spinRate > maxSpinRate) maxSpinRate = rotors[ri].rt.spinRate;
          if (rotors[ri].isVertical) {
            vertRotorCount++;
            sumVertMaxLift += rotors[ri].rt.maxLift;
            sumCyclicTorque += rotors[ri].rt.cyclicTorque;
          }
        }
        hasVerticalRotor = vertRotorCount > 0;

        var heliActive = inp.vertical > 0.05 || Math.abs(inp.throttle) > 0.08 || Math.abs(inp.steer) > 0.08 || !body.grounded;
        var targetRpm = heliActive ? 1.0 : 0.72;
        body.rotorRpm = lerp(body.rotorRpm, targetRpm, Math.min(1, 3.0 * h));
        body.rotorAngle += maxSpinRate * body.rotorRpm * h;

        // Horizontal propeller rotors (dir = 4/5): thrust cleanly along Quat.rotateVec3(dirQuat, [0,1,0])
        for (var rp = 0; rp < rotors.length; rp++) {
          if (rotors[rp].isVertical) continue;
          var rpItem = rotors[rp];
          var propCmd = profile === 'plane' ? clamp(body.throttleState, 0, 1) : clamp(inp.throttle, -0.6, 1);
          if (Math.abs(propCmd) > 0.02 || inp.boost) {
            var propMag = rpItem.rt.maxLift * 0.35 * body.rotorRpm * (inp.boost ? 1.25 : Math.abs(propCmd));
            var propSign = propCmd < -0.02 ? -1 : 1;
            var axisW = Quat.rotateVec3(body.quat, rpItem.axisLocal);
            fWorld[0] += axisW[0] * propMag * propSign;
            fWorld[1] += axisW[1] * propMag * propSign;
            fWorld[2] += axisW[2] * propMag * propSign;
            stepThrustKn += propMag;
          }
        }

        if (hasVerticalRotor) {
          var availLift = sumVertMaxLift * body.rotorRpm;
          var weightH = body.mass * GRAVITY;
          var upY = clamp(bodyUp[1], 0.42, 1.0);
          var hoverNeeded = weightH / upY;

          var desiredLift = 0;
          var heliMovingCmd = Math.abs(inp.throttle) > 0.08 || Math.abs(inp.strafe) > 0.08 || Math.abs(inp.steer) > 0.08;
          if (inp.vertical > 0.05) {
            var targetClimbVy = inp.vertical * 12.5;
            var climbLift = hoverNeeded + (targetClimbVy - body.vel[1]) * body.mass * 3.6;
            desiredLift = clamp(climbLift, hoverNeeded * 0.65, availLift);
          } else if (inp.vertical < -0.05) {
            var targetDescVy = inp.vertical * 11.0;
            var descLift = hoverNeeded + (targetDescVy - body.vel[1]) * body.mass * 3.2;
            desiredLift = clamp(descLift, weightH * 0.22, availLift);
          } else if (!body.grounded || body.altitudeM > 1.35 || heliMovingCmd) {
            // Intelligent auto-hover collective holds altitude cleanly even while pitching forward
            var minActiveLift = heliMovingCmd ? hoverNeeded * 0.78 : hoverNeeded * 0.52;
            var holdLift = hoverNeeded - body.vel[1] * body.mass * 3.0;
            desiredLift = clamp(holdLift, minActiveLift, availLift);
          } else {
            // Idle on landing pad
            desiredLift = Math.min(weightH * 0.32, availLift);
          }

          var rawRotorYawDrag = 0;
          for (var rj = 0; rj < rotors.length; rj++) {
            var rItem = rotors[rj];
            if (!rItem.isVertical) continue;
            var rBk = rItem.bk;
            var rt = rItem.rt;
            var shareLift = desiredLift * (rt.maxLift / Math.max(1, sumVertMaxLift));
            var rAxisW = Quat.rotateVec3(body.quat, rItem.axisLocal);
            var rMountW = localBlockToWorld(body, rBk.x, rBk.y, rBk.z);
            var rAppPt = [
              lerp(rMountW[0], body.pos[0], 0.72),
              lerp(rMountW[1], body.pos[1], 0.72),
              lerp(rMountW[2], body.pos[2], 0.72),
            ];
            addForceAt(fWorld, tWorld, body.pos, [rAxisW[0] * shareLift, rAxisW[1] * shareLift, rAxisW[2] * shareLift], rAppPt);
            stepLiftKn += shareLift;
            var liftFrac = clamp(shareLift / Math.max(1, rt.maxLift), 0, 1);
            rawRotorYawDrag += rt.yawTorqueDrag * (0.45 + 0.55 * liftFrac) * body.rotorRpm;
          }

          // Cyclic pitch & roll control
          // W (throttle=+1) tilts nose DOWN (+pitch) to accelerate forward; A/Q tilts LEFT (-roll)
          var cmdPitch = clamp(inp.throttle - inp.pitch, -1, 1);
          var cmdRoll = clamp(inp.roll - inp.steer * 0.72 - inp.strafe * 0.88, -1, 1);

          if (inp.stabilize) {
            var tgtPitch = cmdPitch * 0.42;
            var tgtRoll = cmdRoll * 0.42;
            tLocal[0] += clamp((tgtPitch - euler.pitch) * sumCyclicTorque * 3.6 - wLocal[0] * sumCyclicTorque * 1.05, -sumCyclicTorque * 1.8, sumCyclicTorque * 1.8);
            tLocal[2] += clamp((tgtRoll - euler.roll) * sumCyclicTorque * 3.6 - wLocal[2] * sumCyclicTorque * 1.05, -sumCyclicTorque * 1.8, sumCyclicTorque * 1.8);
          } else {
            tLocal[0] += cmdPitch * sumCyclicTorque * 1.1 - wLocal[0] * sumCyclicTorque * 0.35;
            tLocal[2] += cmdRoll * sumCyclicTorque * 1.1 - wLocal[2] * sumCyclicTorque * 0.35;
          }

          // Gentle airborne horizontal hover damping so releasing WASD settles into crisp hover
          if (!body.grounded && Math.abs(cmdPitch) < 0.08 && Math.abs(cmdRoll) < 0.08) {
            fWorld[0] -= body.vel[0] * body.mass * 0.45;
            fWorld[2] -= body.vel[2] * body.mass * 0.45;
          }

          // Tail rotor anti-torque & yaw authority
          var totalAntiTorque = 0;
          var totalTailYaw = 0;
          for (var ti = 0; ti < body._tailRotors.length; ti++) {
            totalAntiTorque += body._tailRotors[ti].tr.antiTorque || 0;
            totalTailYaw += body._tailRotors[ti].tr.yawTorque || 0;
          }

          // Uncompensated rotor reaction torque -> unmistakable yaw spin if tail rotor is missing/destroyed!
          var uncompYaw = Math.max(0, rawRotorYawDrag - totalAntiTorque);
          if (uncompYaw > 0.01) {
            tLocal[1] -= uncompYaw * 2.25;
          }

          if (totalTailYaw > 0) {
            var heliYawCmd = inp.yaw;
            if (Math.abs(heliYawCmd) < 0.05 && Math.abs(inp.steer) > 0.05) {
              heliYawCmd = inp.steer * 0.72;
            }
            if (Math.abs(heliYawCmd) < 0.05 && inp.aimDirWorld) {
              var aimH = Quat.invRotateVec3(body.quat, Vec3.norm(inp.aimDirWorld));
              var aimYawErr = Math.atan2(aimH[0], Math.max(0.1, aimH[2]));
              heliYawCmd = clamp(aimYawErr * 1.1, -0.65, 0.65);
            }
            tLocal[1] += heliYawCmd * totalTailYaw - wLocal[1] * totalTailYaw * 0.65;
          } else {
            // Weak air yaw drag only so tail-rotor loss produces a vivid, controllable spinout (~1.5-2.8 rad/s)
            tLocal[1] -= wLocal[1] * 12.0;
          }
        }
      }

      // ---------------- 6. FIXED-WING AERODYNAMICS (WINGS + TAIL FINS) ----------------
      var wings = body._wings;
      var tailFins = body._tailFins;
      var velDir = speed > 0.2 ? [body.vel[0] / speed, body.vel[1] / speed, body.vel[2] / speed] : [0, 0, 0];

      if (wings.length > 0) {
        var vf = Math.max(0, vLocal[2]);
        var qDyn = 0.5 * AERO_RHO * vf * vf;
        // +vUp means moving upward relative to body -> negative AoA; -vUp (nose pitched up vs velocity) -> positive AoA
        var aoa = Math.atan2(-vLocal[1], Math.max(2.0, vf));
        var groundEff = (body.altitudeM < 3.5 && vf > 10) ? 1.15 : 1.0;
        var ctrlQ = clamp(vf / 16.0, 0.22, 1.85);
        // Normalize control surface torque across arbitrary wing counts so 6+ wing craft don't twitch-roll
        var wingCtrlNorm = Math.min(1.0, 3.2 / Math.max(1, wings.length));

        for (var wgi = 0; wgi < wings.length; wgi++) {
          var wgItem = wings[wgi];
          var wgBk = wgItem.bk;
          var wg = wgItem.wg;

          var cl;
          if (Math.abs(aoa) <= wg.stallRad) {
            cl = wg.cl0 + wg.clSlope * aoa;
          } else {
            var sgn = aoa >= 0 ? 1 : -1;
            var peakCl = wg.cl0 + wg.clSlope * wg.stallRad * sgn;
            var excess = Math.abs(aoa) - wg.stallRad;
            var stallFactor = Math.max(0.25, Math.cos(Math.min(excess * 1.4, Math.PI * 0.45)));
            cl = peakCl * stallFactor;
          }
          cl = clamp(cl, -1.5, 1.85);

          var fLift = clamp(qDyn * wg.area * cl * groundEff, -body.mass * 28, body.mass * 36);
          fWorld[0] += bodyUp[0] * fLift;
          fWorld[1] += bodyUp[1] * fLift;
          fWorld[2] += bodyUp[2] * fLift;
          if (fLift > 0) stepLiftKn += fLift;

          // Subtle pitching moment from CoL offset relative to CoM
          var dzCol = wgBk.z - body.comLocal[2];
          tLocal[0] += clamp(-dzCol * fLift * 0.08, -body.mass * 4.5, body.mass * 4.5);

          // Parasitic + induced wing drag opposing velocity
          var cd = wg.cd0 + 0.055 * cl * cl;
          var fWingDrag = qDyn * wg.area * cd;
          fWorld[0] -= velDir[0] * fWingDrag;
          fWorld[1] -= velDir[1] * fWingDrag;
          fWorld[2] -= velDir[2] * fWingDrag;

          // Aileron roll & elevon pitch torques
          if (profile === 'plane' || !body.grounded) {
            tLocal[2] += effRoll * wg.rollTorque * 0.85 * wingCtrlNorm * ctrlQ;
            tLocal[0] += -effPitch * wg.pitchTorque * 0.95 * wingCtrlNorm * ctrlQ;
          }
        }
      }

      if (tailFins.length > 0) {
        var vfT = Math.max(0, vLocal[2]);
        var ctrlQT = clamp(vfT / 15.0, 0.25, 1.95);
        var weatherQ = clamp(vfT / 14.0, 0, 2.2);
        var finCtrlNorm = Math.min(1.0, 2.0 / Math.max(1, tailFins.length));
        var beta = Math.atan2(vLocal[0], Math.max(3.0, Math.abs(vLocal[2])));
        var aoaT = Math.atan2(-vLocal[1], Math.max(3.0, Math.abs(vLocal[2])));

        for (var tfi = 0; tfi < tailFins.length; tfi++) {
          var tf = tailFins[tfi].tf;

          // Weathervane yaw & pitch static stability (scales with forward airflow so hovering helis aren't fought)
          if (weatherQ > 0.02) {
            tLocal[1] += beta * tf.yawStability * weatherQ;
            if (profile !== 'heli') {
              tLocal[0] += aoaT * tf.yawStability * 0.35 * weatherQ;
            }
          }

          // Lateral fuselage/fin sideforce eliminates ugly sideslip
          var fSide = clamp(-vLocal[0] * Math.abs(vLocal[2]) * AERO_RHO * tf.area * 0.6, -body.mass * 28, body.mass * 28);
          fWorld[0] += bodyLeft[0] * fSide;
          fWorld[1] += bodyLeft[1] * fSide;
          fWorld[2] += bodyLeft[2] * fSide;

          // Elevator (pitch) & Rudder (yaw) control surfaces
          if (profile === 'plane' || (profile !== 'heli' && !body.grounded)) {
            tLocal[0] += -effPitch * tf.pitchTorque * 1.45 * finCtrlNorm * ctrlQT;
            tLocal[1] += effYaw * tf.yawTorque * 1.25 * finCtrlNorm * ctrlQT;
          }
        }
      }

      // Plane aerodynamic angular damping, fly-by-wire envelope & airbrakes
      if (profile === 'plane') {
        var planeCtrlQ = clamp(Math.max(0, vLocal[2]) / 16.0, 0.4, 2.2);
        tLocal[0] -= wLocal[0] * body.inertiaLocal[0] * 3.8 * planeCtrlQ;
        tLocal[1] -= wLocal[1] * body.inertiaLocal[1] * 3.4 * planeCtrlQ;
        tLocal[2] -= wLocal[2] * body.inertiaLocal[2] * 4.2 * planeCtrlQ;

        // Fly-by-wire flight envelope protection when stabilize (T) is ON:
        // Keeps banked turns locked around +-58 deg and prevents accidental vertical stalls on cruise takeoff
        // Toggle T off for unlimited raw 6-DOF barrel rolls and loops!
        if (inp.stabilize && !body.grounded) {
          var maxBankRad = 1.02; // ~58 deg smooth coordinated turn bank
          if (Math.abs(euler.roll) > maxBankRad) {
            var bankOver = euler.roll - (euler.roll > 0 ? maxBankRad : -maxBankRad);
            tLocal[2] -= bankOver * body.inertiaLocal[2] * 14.0;
          }
          var maxClimbRad = jetBoosting ? 1.18 : 0.62; // ~35 deg cruise climb, ~68 deg afterburner climb
          var pitchUpRad = -euler.pitch;
          if (pitchUpRad > maxClimbRad) {
            var pitchOver = pitchUpRad - maxClimbRad;
            tLocal[0] += pitchOver * body.inertiaLocal[0] * 12.0; // +X pitches nose back down
          } else if (pitchUpRad < -0.95) {
            tLocal[0] -= (-0.95 - pitchUpRad) * body.inertiaLocal[0] * 10.0;
          }
          // Smooth bank-induced yaw turn coordination when banked in flight
          if (Math.abs(euler.roll) > 0.12) {
            tLocal[1] += clamp(-Math.sin(euler.roll) * body.inertiaLocal[1] * 1.55 * planeCtrlQ, -body.inertiaLocal[1] * 2.5, body.inertiaLocal[1] * 2.5);
          }
        }

        if (inp.brake && !body.grounded && speed > 10) {
          var fAirBrake = 0.5 * AERO_RHO * speed * speed * 1.35;
          fWorld[0] -= velDir[0] * fAirBrake;
          fWorld[1] -= velDir[1] * fAirBrake;
          fWorld[2] -= velDir[2] * fAirBrake;
        }
      }

      // General parasitic hull aerodynamic drag (+ retracted/extended landing gear drag)
      if (speed > 0.2) {
        var gearDrag = (body._wheels.length > 0 && profile === 'plane') ? (1 - body.gearRetract) * 0.16 : 0;
        var fHullDrag = 0.5 * AERO_RHO * speed * speed * (body._bodyDragArea + gearDrag);
        fWorld[0] -= velDir[0] * fHullDrag;
        fWorld[1] -= velDir[1] * fHullDrag;
        fWorld[2] -= velDir[2] * fHullDrag;
      }

      // ---------------- 7. GYRO STABILIZERS & AUTO-LEVELING ----------------
      // gy.damping is torque damping in kN*m*s/rad (e.g. 28 in BC_DATA.PART_TYPES.gyro)
      var gyroTorqueDamp = 0;
      var gyroLevel = 22.0; // Base core gentle stability
      for (var gi = 0; gi < body._gyros.length; gi++) {
        var gy = body._gyros[gi].gy;
        gyroTorqueDamp += (gy.damping || 24);
        gyroLevel += (gy.autoLevelTorque || 65);
      }

      // Angular velocity damping (preserve tail-rotor-loss helicopter spin on local Y!)
      var heliNoTail = hasVerticalRotor && !hasTailRotor;
      var baseDampX = body.inertiaLocal[0] * 0.65 + gyroTorqueDamp;
      var baseDampY = heliNoTail ? (body.inertiaLocal[1] * 0.08 + gyroTorqueDamp * 0.12) : (body.inertiaLocal[1] * 0.55 + gyroTorqueDamp * 0.65);
      var baseDampZ = body.inertiaLocal[2] * 0.65 + gyroTorqueDamp;
      tLocal[0] -= wLocal[0] * Math.min(baseDampX, body.inertiaLocal[0] * 0.42 / h);
      tLocal[1] -= wLocal[1] * Math.min(baseDampY, body.inertiaLocal[1] * 0.42 / h);
      tLocal[2] -= wLocal[2] * Math.min(baseDampZ, body.inertiaLocal[2] * 0.42 / h);

      if (inp.stabilize) {
        if (profile === 'plane') {
          // Gentle wings-level trim only when pilot releases roll & plane isn't inverted
          if (Math.abs(effRoll) < 0.05 && Math.abs(effPitch) < 0.05 && bodyUp[1] > 0.35 && !body.grounded) {
            tLocal[2] += clamp(-euler.roll * gyroLevel * 0.65, -gyroLevel, gyroLevel);
          }
        } else if (profile !== 'heli') {
          // Upright restoring torque for ground / hover / mech (stronger when tilted or mid-jump)
          var upErrW = Vec3.cross(bodyUp, [0, 1, 0]);
          var upErrL = Quat.invRotateVec3(body.quat, upErrW);
          var tiltFactor = bodyUp[1] < 0.5 ? 2.2 : 1.0;
          var levelGain = gyroLevel * (stepGroundContacts === 0 ? 1.35 : 0.85) * tiltFactor;
          tLocal[0] += clamp(upErrL[0] * levelGain, -levelGain * 1.8, levelGain * 1.8);
          tLocal[2] += clamp(upErrL[2] * levelGain, -levelGain * 1.8, levelGain * 1.8);
        }
      }

      // ---------------- 8. INTEGRATE 6-DOF RIGID BODY ----------------
      // Combine world torque + local torque
      var tLocalInW = Quat.rotateVec3(body.quat, tLocal);
      var totalTorqueW = [
        tWorld[0] + tLocalInW[0],
        tWorld[1] + tLocalInW[1],
        tWorld[2] + tLocalInW[2],
      ];
      var totalTorqueL = Quat.invRotateVec3(body.quat, totalTorqueW);

      // Linear acceleration clamp & semi-implicit Euler velocity update
      var maxForce = body.mass * MAX_LIN_ACCEL;
      fWorld = Vec3.clampLen(fWorld, maxForce);
      body.vel[0] += fWorld[0] * body.invMass * h;
      body.vel[1] += fWorld[1] * body.invMass * h;
      body.vel[2] += fWorld[2] * body.invMass * h;
      body.vel = Vec3.clampLen(body.vel, MAX_LIN_VEL);

      // Euler's rotational equations in body principal frame (with clamped gyroscopic coupling)
      var I = body.inertiaLocal;
      var invI = body.invInertiaLocal;
      var gyroX = (I[1] - I[2]) * wLocal[1] * wLocal[2] * 0.35;
      var gyroY = (I[2] - I[0]) * wLocal[2] * wLocal[0] * 0.35;
      var gyroZ = (I[0] - I[1]) * wLocal[0] * wLocal[1] * 0.35;

      var axL = clamp((totalTorqueL[0] + gyroX) * invI[0], -MAX_ANG_ACCEL, MAX_ANG_ACCEL);
      var ayL = clamp((totalTorqueL[1] + gyroY) * invI[1], -MAX_ANG_ACCEL, MAX_ANG_ACCEL);
      var azL = clamp((totalTorqueL[2] + gyroZ) * invI[2], -MAX_ANG_ACCEL, MAX_ANG_ACCEL);

      wLocal[0] += axL * h;
      wLocal[1] += ayL * h;
      wLocal[2] += azL * h;
      wLocal = Vec3.clampLen(wLocal, MAX_ANG_VEL);
      body.angVel = Quat.rotateVec3(body.quat, wLocal);

      // Integrate position & orientation
      body.pos[0] += body.vel[0] * h;
      body.pos[1] += body.vel[1] * h;
      body.pos[2] += body.vel[2] * h;
      body.quat = Quat.integrate(body.quat, body.angVel, h);

      // ---------------- 9. HULL BLOCKS VS STATIC WORLD COLLISION ----------------
      if (typeof collider.queryPointPenetration === 'function') {
        var aliveIds = body._aliveIndices;
        var pushX = 0, pushY = 0, pushZ = 0;
        var hullHits = [];

        for (var ai = 0; ai < aliveIds.length; ai++) {
          var bIdx = aliveIds[ai];
          var bObj = body.blocks[bIdx];
          var bDef = getPartDef(bObj.t);
          // Slightly smaller collision sphere on suspension wheels/legs so springs absorb normal floor contact
          var colRadius = (bDef.wheel || bDef.mechLeg) ? 0.34 : 0.48;
          var bWorld = localBlockToWorld(body, bObj.x, bObj.y, bObj.z);
          var pen = collider.queryPointPenetration(bWorld, colRadius);
          if (pen && pen.hit && pen.depth > 1e-4) {
            var pn = pen.normal;
            var pd = Math.min(pen.depth, 1.5);
            // Track envelope push vector per axis so multi-block contacts don't double-push
            var px = pn[0] * pd, py = pn[1] * pd, pz = pn[2] * pd;
            if (Math.abs(px) > Math.abs(pushX)) pushX = px;
            if (Math.abs(py) > Math.abs(pushY)) pushY = py;
            if (Math.abs(pz) > Math.abs(pushZ)) pushZ = pz;
            hullHits.push({ pt: bWorld, n: pn, depth: pd });
            if (pn[1] > 0.45) stepGroundContacts++;
          }
        }

        var hitCount = hullHits.length;
        if (hitCount > 0) {
          // Soft depenetration
          body.pos[0] += pushX * 0.72;
          body.pos[1] += pushY * 0.72;
          body.pos[2] += pushZ * 0.72;

          var shareScale = 1 / Math.sqrt(hitCount);
          for (var hi2 = 0; hi2 < hitCount; hi2++) {
            var ch = hullHits[hi2];
            var n = ch.n;
            var vPt = velocityAtWorldPoint(body, ch.pt);
            var vn = Vec3.dot(vPt, n);
            if (vn < 0) {
              var rest = vn < -3.2 ? 0.16 : 0.0;
              var rx = ch.pt[0] - body.pos[0];
              var ry = ch.pt[1] - body.pos[1];
              var rz = ch.pt[2] - body.pos[2];
              var rCrossN = [
                ry * n[2] - rz * n[1],
                rz * n[0] - rx * n[2],
                rx * n[1] - ry * n[0],
              ];
              var rcnLocal = Quat.invRotateVec3(body.quat, rCrossN);
              var angDenom =
                rcnLocal[0] * rcnLocal[0] * invI[0] +
                rcnLocal[1] * rcnLocal[1] * invI[1] +
                rcnLocal[2] * rcnLocal[2] * invI[2];
              var denom = body.invMass + angDenom;
              if (denom > 1e-6) {
                var jNorm = (-(1 + rest) * vn / denom) * shareScale;
                var impW = [n[0] * jNorm, n[1] * jNorm, n[2] * jNorm];

                // Tangential friction
                var vTan = [vPt[0] - n[0] * vn, vPt[1] - n[1] * vn, vPt[2] - n[2] * vn];
                var vTanLen = Vec3.len(vTan);
                if (vTanLen > 1e-4) {
                  var mu = 0.42;
                  var jtMag = Math.min(mu * jNorm, (vTanLen / denom) * shareScale * 0.55);
                  var invTL = 1 / vTanLen;
                  impW[0] -= vTan[0] * invTL * jtMag;
                  impW[1] -= vTan[1] * invTL * jtMag;
                  impW[2] -= vTan[2] * invTL * jtMag;
                }

                // Apply contact impulse (with slight lever arm damping to avoid micro-jitter)
                var impPt = [
                  lerp(ch.pt[0], body.pos[0], 0.25),
                  lerp(ch.pt[1], body.pos[1], 0.25),
                  lerp(ch.pt[2], body.pos[2], 0.25),
                ];
                applyWorldImpulseAtPoint(body, impW, impPt);
              }
            }
          }
        }
      }

      // ---------------- 10. WORLD BOUNDS & FLIGHT CEILING ----------------
      var halfSize = (collider && collider.halfSize) ? collider.halfSize : 200;
      var bound = Math.max(10, halfSize - Math.min(body.boundingRadius * 0.65, 4.0));
      if (body.pos[0] > bound) { body.pos[0] = bound; if (body.vel[0] > 0) body.vel[0] *= -0.35; }
      if (body.pos[0] < -bound) { body.pos[0] = -bound; if (body.vel[0] < 0) body.vel[0] *= -0.35; }
      if (body.pos[2] > bound) { body.pos[2] = bound; if (body.vel[2] > 0) body.vel[2] *= -0.35; }
      if (body.pos[2] < -bound) { body.pos[2] = -bound; if (body.vel[2] < 0) body.vel[2] *= -0.35; }

      var ceilingY = (collider && collider.ceilingY) ? collider.ceilingY : 120;
      if (body.pos[1] > ceilingY - 4.0) {
        var over = body.pos[1] - (ceilingY - 4.0);
        body.vel[1] -= over * 8.0 * h;
      }
      if (body.pos[1] > ceilingY) {
        body.pos[1] = ceilingY;
        if (body.vel[1] > 0) body.vel[1] = -Math.min(body.vel[1] * 0.3, 4.0);
      }
      if (body.pos[1] < -20) {
        // Emergency under-world safety net
        body.pos[1] = 2.0;
        body.vel[1] = Math.max(0, body.vel[1]);
      }

      body.grounded = stepGroundContacts > 0;
      body.groundContactCount = stepGroundContacts;
      totalContactsLast = stepGroundContacts;
      finalLiftKn = stepLiftKn;
      finalThrustKn = stepThrustKn;
    }

    // Ironclad NaN / Infinity Failsafe
    var bad =
      !isFinite(body.pos[0]) || !isFinite(body.pos[1]) || !isFinite(body.pos[2]) ||
      !isFinite(body.vel[0]) || !isFinite(body.vel[1]) || !isFinite(body.vel[2]) ||
      !isFinite(body.quat[0]) || !isFinite(body.quat[1]) || !isFinite(body.quat[2]) || !isFinite(body.quat[3]) ||
      !isFinite(body.angVel[0]) || !isFinite(body.angVel[1]) || !isFinite(body.angVel[2]);
    if (bad) {
      body.pos = safePos;
      body.vel = [0, 0, 0];
      body.quat = Quat.norm(safeQuat);
      body.angVel = [0, 0, 0];
    }

    body.grounded = totalContactsLast > 0;
    body.groundContactCount = totalContactsLast;
    updateTelemetry(body, collider, finalLiftKn, finalThrustKn);
  }

  // ==================== Vehicle-vs-Vehicle 3D Collision ====================
  function resolveVehiclePairCollision(bodyA, bodyB) {
    var none = { collided: false, impactSpeed: 0, contactPoint: null, ramFactorA: 1, ramFactorB: 1 };
    if (!bodyA || !bodyB || bodyA === bodyB) return none;

    var dx = bodyB.pos[0] - bodyA.pos[0];
    var dy = bodyB.pos[1] - bodyA.pos[1];
    var dz = bodyB.pos[2] - bodyA.pos[2];
    var rSum = bodyA.boundingRadius + bodyB.boundingRadius;
    var distSq = dx * dx + dy * dy + dz * dz;
    if (distSq >= rSum * rSum) return none;

    // Narrowphase block-sphere overlap test
    var idsA = bodyA._aliveIndices || [];
    var idsB = bodyB._aliveIndices || [];
    var worldA = [];
    var minAx = Infinity, minAy = Infinity, minAz = Infinity;
    var maxAx = -Infinity, maxAy = -Infinity, maxAz = -Infinity;
    for (var i = 0; i < idsA.length; i++) {
      var bkA = bodyA.blocks[idsA[i]];
      var pA = localBlockToWorld(bodyA, bkA.x, bkA.y, bkA.z);
      worldA.push({ pt: pA, bk: bkA });
      if (pA[0] < minAx) minAx = pA[0]; if (pA[0] > maxAx) maxAx = pA[0];
      if (pA[1] < minAy) minAy = pA[1]; if (pA[1] > maxAy) maxAy = pA[1];
      if (pA[2] < minAz) minAz = pA[2]; if (pA[2] > maxAz) maxAz = pA[2];
    }

    var blockDiam = 1.04;
    var blockDiamSq = blockDiam * blockDiam;
    var bestDepth = 0;
    var contactSum = [0, 0, 0];
    var normSum = [0, 0, 0];
    var pairCount = 0;
    var ramFactorA = 1.0;
    var ramFactorB = 1.0;

    for (var j = 0; j < idsB.length; j++) {
      var bkB = bodyB.blocks[idsB[j]];
      var pB = localBlockToWorld(bodyB, bkB.x, bkB.y, bkB.z);
      if (
        pB[0] < minAx - blockDiam || pB[0] > maxAx + blockDiam ||
        pB[1] < minAy - blockDiam || pB[1] > maxAy + blockDiam ||
        pB[2] < minAz - blockDiam || pB[2] > maxAz + blockDiam
      ) {
        continue;
      }
      var defB = getPartDef(bkB.t);
      for (var k = 0; k < worldA.length; k++) {
        var pA2 = worldA[k].pt;
        var ox = pB[0] - pA2[0];
        var oy = pB[1] - pA2[1];
        var oz = pB[2] - pA2[2];
        var d2 = ox * ox + oy * oy + oz * oz;
        if (d2 < blockDiamSq) {
          var d = Math.sqrt(d2);
          var depth = blockDiam - d;
          if (depth > bestDepth) bestDepth = depth;
          var nx, ny, nz;
          if (d > 1e-5) {
            nx = ox / d; ny = oy / d; nz = oz / d;
          } else {
            var fb = Vec3.norm([dx, dy, dz]);
            nx = fb[0] || 0; ny = fb[1] || 0; nz = fb[2] || 1;
          }
          normSum[0] += nx; normSum[1] += ny; normSum[2] += nz;
          contactSum[0] += (pA2[0] + pB[0]) * 0.5;
          contactSum[1] += (pA2[1] + pB[1]) * 0.5;
          contactSum[2] += (pA2[2] + pB[2]) * 0.5;
          pairCount++;

          var defA = getPartDef(worldA[k].bk.t);
          if (defA && defA.ramBonus && defA.ramBonus > ramFactorA) ramFactorA = defA.ramBonus;
          if (defB && defB.ramBonus && defB.ramBonus > ramFactorB) ramFactorB = defB.ramBonus;
        }
      }
    }

    if (pairCount === 0) return none;

    var normal = Vec3.norm(normSum);
    if (Vec3.lenSq(normal) < 0.25) {
      normal = Vec3.norm([dx, dy, dz]);
      if (Vec3.lenSq(normal) < 0.25) normal = [0, 0, 1];
    }
    var contactPoint = [
      contactSum[0] / pairCount,
      contactSum[1] / pairCount,
      contactSum[2] / pairCount,
    ];

    // Positional separation
    var totalInvM = bodyA.invMass + bodyB.invMass;
    var sep = Math.min(bestDepth, 1.0) * 0.78;
    if (totalInvM > 1e-6) {
      var sepA = sep * (bodyA.invMass / totalInvM);
      var sepB = sep * (bodyB.invMass / totalInvM);
      bodyA.pos[0] -= normal[0] * sepA;
      bodyA.pos[1] -= normal[1] * sepA;
      bodyA.pos[2] -= normal[2] * sepA;
      bodyB.pos[0] += normal[0] * sepB;
      bodyB.pos[1] += normal[1] * sepB;
      bodyB.pos[2] += normal[2] * sepB;
    }

    // Relative impact velocity along normal (pointing A -> B)
    var vA = velocityAtWorldPoint(bodyA, contactPoint);
    var vB = velocityAtWorldPoint(bodyB, contactPoint);
    var vRel = [vB[0] - vA[0], vB[1] - vA[1], vB[2] - vA[2]];
    var vn = Vec3.dot(vRel, normal);
    var impactSpeed = Math.max(0, -vn);

    if (vn < 0) {
      var rest = 0.26;
      var rA = Vec3.sub(contactPoint, bodyA.pos);
      var rB = Vec3.sub(contactPoint, bodyB.pos);
      var rcnA = Quat.invRotateVec3(bodyA.quat, Vec3.cross(rA, normal));
      var rcnB = Quat.invRotateVec3(bodyB.quat, Vec3.cross(rB, normal));
      var angA =
        rcnA[0] * rcnA[0] * bodyA.invInertiaLocal[0] +
        rcnA[1] * rcnA[1] * bodyA.invInertiaLocal[1] +
        rcnA[2] * rcnA[2] * bodyA.invInertiaLocal[2];
      var angB =
        rcnB[0] * rcnB[0] * bodyB.invInertiaLocal[0] +
        rcnB[1] * rcnB[1] * bodyB.invInertiaLocal[1] +
        rcnB[2] * rcnB[2] * bodyB.invInertiaLocal[2];
      var denom = totalInvM + angA + angB;
      if (denom > 1e-6) {
        var jMag = -(1 + rest) * vn / denom;
        // Bumper on A transmits ramFactorA extra knockback into B, and vice versa
        var impOnB = [normal[0] * jMag * ramFactorA, normal[1] * jMag * ramFactorA, normal[2] * jMag * ramFactorA];
        var impOnA = [-normal[0] * jMag * ramFactorB, -normal[1] * jMag * ramFactorB, -normal[2] * jMag * ramFactorB];
        applyWorldImpulseAtPoint(bodyB, impOnB, contactPoint);
        applyWorldImpulseAtPoint(bodyA, impOnA, contactPoint);
      }
    }

    return {
      collided: true,
      impactSpeed: impactSpeed,
      contactPoint: contactPoint,
      ramFactorA: ramFactorA,
      ramFactorB: ramFactorB,
    };
  }

  // ==================== Per-Block 3D Raycast ====================
  function raycastVehicleBlocks(body, rayOrigin, rayDir, maxDist) {
    if (!body || !rayOrigin || !rayDir) return null;
    var limit = maxDist === undefined ? 200 : maxDist;

    // Fast broadphase ray-sphere test
    var ocX = rayOrigin[0] - body.pos[0];
    var ocY = rayOrigin[1] - body.pos[1];
    var ocZ = rayOrigin[2] - body.pos[2];
    var dirLenSq = rayDir[0] * rayDir[0] + rayDir[1] * rayDir[1] + rayDir[2] * rayDir[2];
    if (dirLenSq < 1e-10) return null;
    var rSphere = body.boundingRadius + 0.55;
    var bTerm = ocX * rayDir[0] + ocY * rayDir[1] + ocZ * rayDir[2];
    var cTerm = ocX * ocX + ocY * ocY + ocZ * ocZ - rSphere * rSphere;
    if (cTerm > 0 && bTerm > 0) return null;
    var disc = bTerm * bTerm - dirLenSq * cTerm;
    if (disc < 0) return null;

    // Transform ray into blueprint local space (rigid rotation preserves t)
    var originL = worldToBlueprintLocal(body, rayOrigin);
    var dirL = Quat.invRotateVec3(body.quat, rayDir);

    var bestT = limit;
    var bestIdx = -1;
    var bestNormL = null;

    var blocks = body.blocks;
    for (var i = 0; i < blocks.length; i++) {
      var bk = blocks[i];
      if (!bk || !bk.alive) continue;
      var hit = M.raycastAABB(
        originL, dirL,
        bk.x - 0.5, bk.y - 0.5, bk.z - 0.5,
        bk.x + 0.5, bk.y + 0.5, bk.z + 0.5,
        bestT
      );
      if (hit && hit.t <= bestT) {
        bestT = hit.t;
        bestIdx = i;
        bestNormL = hit.normal;
      }
    }

    if (bestIdx < 0) return null;

    return {
      hit: true,
      t: bestT,
      point: [
        rayOrigin[0] + rayDir[0] * bestT,
        rayOrigin[1] + rayDir[1] * bestT,
        rayOrigin[2] + rayDir[2] * bestT,
      ],
      normal: Quat.rotateVec3(body.quat, bestNormL),
      blockIndex: bestIdx,
    };
  }

  // ==================== Per-Block Damage & Cascade Detachment ====================
  function damageVehicleBlock(body, blockIndex, damage, damageType) {
    var empty = { destroyedBlocks: [], coreDestroyed: false, totalDamageDealt: 0 };
    if (!body || !body.blocks || blockIndex < 0 || blockIndex >= body.blocks.length) return empty;

    var bk = body.blocks[blockIndex];
    if (!bk || !bk.alive) return empty;

    var dtype = damageType || 'kinetic';
    var def = getPartDef(bk.t);
    var effDamage = Math.max(0, damage || 0);

    if (dtype === 'blast' && def && def.blastResist) {
      effDamage *= (1 - clamp(def.blastResist, 0, 0.85));
    }
    if (dtype === 'ram' && def && def.ramBonus && def.ramBonus > 1) {
      effDamage *= 0.5;
    }

    var dealt = Math.min(bk.hp, effDamage);
    bk.hp -= effDamage;

    if (bk.hp > 0) {
      return { destroyedBlocks: [], coreDestroyed: false, totalDamageDealt: dealt };
    }

    // Destroy target block
    bk.hp = 0;
    bk.alive = false;

    var destroyedBlocks = [];
    var wPos = localBlockToWorld(body, bk.x, bk.y, bk.z);
    var wVel = velocityAtWorldPoint(body, wPos);
    destroyedBlocks.push({
      blockIndex: blockIndex,
      block: bk,
      worldPos: wPos,
      worldVel: wVel,
    });

    var coreDestroyed = (bk.t === 'core' || blockIndex === body.coreIndex);
    var i, b, bp, bv;

    if (coreDestroyed) {
      // Core destroyed -> detach every remaining alive block into flying debris
      for (i = 0; i < body.blocks.length; i++) {
        b = body.blocks[i];
        if (!b || !b.alive) continue;
        bp = localBlockToWorld(body, b.x, b.y, b.z);
        bv = velocityAtWorldPoint(body, bp);
        b.alive = false;
        b.hp = 0;
        destroyedBlocks.push({
          blockIndex: i,
          block: b,
          worldPos: bp,
          worldVel: bv,
        });
      }
      recomputeMassProperties(body, true);
    } else {
      // BFS connectivity check from core -> cascade detach disconnected clusters
      var aliveList = [];
      for (i = 0; i < body.blocks.length; i++) {
        if (body.blocks[i] && body.blocks[i].alive) aliveList.push(body.blocks[i]);
      }
      var data = global.BC_DATA;
      var connected = (data && typeof data.findConnectedSet === 'function')
        ? data.findConnectedSet(aliveList)
        : findConnectedSetFallback(aliveList);

      for (i = 0; i < body.blocks.length; i++) {
        b = body.blocks[i];
        if (!b || !b.alive) continue;
        if (!connected.has(blockKey(b.x, b.y, b.z))) {
          bp = localBlockToWorld(body, b.x, b.y, b.z);
          bv = velocityAtWorldPoint(body, bp);
          b.alive = false;
          b.hp = 0;
          destroyedBlocks.push({
            blockIndex: i,
            block: b,
            worldPos: bp,
            worldVel: bv,
          });
        }
      }

      // Immediately recompute mass/CoM/inertia while shifting body.pos for ZERO visual jump!
      recomputeMassProperties(body, true);
    }

    return {
      destroyedBlocks: destroyedBlocks,
      coreDestroyed: coreDestroyed,
      totalDamageDealt: dealt,
    };
  }

  global.BC_PHYSICS = {
    GRAVITY: GRAVITY,
    FIXED_DT: FIXED_DT,
    AERO_RHO: AERO_RHO,

    analyzeVehicleLayout: analyzeVehicleLayout,
    createRigidVehicle: createRigidVehicle,
    recomputeMassProperties: recomputeMassProperties,

    getBlueprintOriginWorld: getBlueprintOriginWorld,
    localBlockToWorld: localBlockToWorld,
    worldToBlueprintLocal: worldToBlueprintLocal,

    applyWorldForceAtPoint: applyWorldForceAtPoint,
    applyWorldImpulseAtPoint: applyWorldImpulseAtPoint,
    applyLocalTorque: applyLocalTorque,

    stepVehicle: stepVehicle,
    resolveVehiclePairCollision: resolveVehiclePairCollision,
    raycastVehicleBlocks: raycastVehicleBlocks,
    damageVehicleBlock: damageVehicleBlock,
  };
})(typeof window !== 'undefined' ? window : globalThis);
