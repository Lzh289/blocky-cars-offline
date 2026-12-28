/* Blocky Cars Offline v3.0 — Multi-Archetype Autonomous Vehicle AI
   Exports: window.BC_AI = { createAIController, updateAI }
   Roles: tank, maglev, jet, heli, racer, mech, target_dummy */
(function (global) {
  'use strict';

  function clamp(v, min, max) {
    return v < min ? min : (v > max ? max : v);
  }

  function normAngle(a) {
    if (global.BC_MATH && global.BC_MATH.normAngle) return global.BC_MATH.normAngle(a);
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function rotateVec3(q, v) {
    if (global.BC_MATH && global.BC_MATH.Quat) {
      return global.BC_MATH.Quat.rotateVec3(q, v);
    }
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

  function quatToEuler(q) {
    if (global.BC_MATH && global.BC_MATH.Quat) {
      return global.BC_MATH.Quat.toEuler(q);
    }
    const fwd = rotateVec3(q, [0, 0, 1]);
    const left = rotateVec3(q, [1, 0, 0]);
    const yaw = Math.atan2(fwd[0], fwd[2]);
    const pitch = -Math.asin(clamp(fwd[1], -1, 1));
    const roll = Math.asin(clamp(left[1], -1, 1));
    return { yaw, pitch, roll };
  }

  function createEmptyControl() {
    return {
      throttle: 0,
      steer: 0,
      strafe: 0,
      vertical: 0,
      pitch: 0,
      roll: 0,
      yaw: 0,
      boost: false,
      brake: false,
      stabilize: true,
      flipUpright: false,
      aimDirWorld: null,
    };
  }

  function getVehicleBody(v) {
    return (v && v.body) ? v.body : v;
  }

  function getVehicleWeaponStats(vehicle) {
    if (vehicle && vehicle.primaryWeaponSpeed) {
      return {
        speed: vehicle.primaryWeaponSpeed,
        range: vehicle.primaryWeaponRange || 100,
        gravity: vehicle.primaryWeaponGravity || 0,
      };
    }
    const body = getVehicleBody(vehicle);
    const parts = global.BC_DATA && global.BC_DATA.PART_TYPES;
    if (body && body.blocks && parts) {
      let bestSpeed = 85;
      let bestRange = 95;
      let bestGrav = 0;
      let bestDmg = -1;
      for (let i = 0; i < body.blocks.length; i++) {
        const bk = body.blocks[i];
        if (!bk.alive) continue;
        const def = parts[bk.t];
        if (def && def.weapon && def.weapon.damage > bestDmg) {
          bestDmg = def.weapon.damage;
          bestSpeed = def.weapon.speed || 85;
          bestRange = def.weapon.range || 95;
          bestGrav = def.weapon.gravity || 0;
        }
      }
      return { speed: bestSpeed, range: bestRange, gravity: bestGrav };
    }
    return { speed: 85, range: 95, gravity: 0 };
  }

  function createAIController(vehicle, role, opts) {
    const o = opts || {};
    const body = getVehicleBody(vehicle);
    const startPos = body && body.pos ? [body.pos[0], body.pos[1], body.pos[2]] : [0, 2, 0];

    const seed = Math.random() * Math.PI * 2;
    const strafeSign = Math.random() < 0.5 ? 1 : -1;

    return {
      role: role || 'tank',
      archetype: o.archetype || role || 'tank',
      difficulty: o.difficulty !== undefined ? o.difficulty : 0.82,
      homePos: o.homePos ? [o.homePos[0], o.homePos[1], o.homePos[2]] : startPos,
      patrol: !!o.patrol,
      patrolDir: 1,
      patrolPoints: o.patrolPoints || null,
      patrolIndex: 0,
      phase: seed,
      strafeDir: strafeSign,
      strafeFlipTimer: 2.5 + Math.random() * 3.0,
      roamTarget: [startPos[0], startPos[1], startPos[2]],
      roamTimer: 0,
      stuckTimer: 0,
      stuckCheckPos: [startPos[0], startPos[1], startPos[2]],
      reverseTimer: 0,
      reverseSteer: 1,
      flipCooldown: 0,
      jumpTimer: 1.5 + Math.random() * 2.5,
      breakawayTimer: 0,
      breakawaySign: strafeSign,
      cruiseAlt: o.cruiseAlt || (role === 'jet' ? 32 + Math.random() * 14 : 16 + Math.random() * 6),
      fireBurstTimer: 0,
      aimOffsetSeed: Math.random() * 100,
    };
  }

  // Pick best enemy target for combat roles
  function selectTarget(vehicle, worldContext) {
    const vehicles = (worldContext && worldContext.vehicles) || [];
    const mode = worldContext ? worldContext.mode : 'team';
    const collider = worldContext && worldContext.map ? worldContext.map.collider : null;
    const myBody = getVehicleBody(vehicle);
    const myPos = myBody.pos;

    let best = null;
    let bestScore = Infinity;

    for (let i = 0; i < vehicles.length; i++) {
      const other = vehicles[i];
      if (!other || other === vehicle || !other.alive) continue;
      if (other.team === 'target') continue;
      if (mode === 'team' && other.team === vehicle.team) continue;

      const ob = getVehicleBody(other);
      if (!ob || !ob.pos) continue;

      const dx = ob.pos[0] - myPos[0];
      const dy = ob.pos[1] - myPos[1];
      const dz = ob.pos[2] - myPos[2];
      const dist = Math.hypot(dx, dy, dz);
      if (dist > 265) continue;

      let score = dist;
      // Favor targets in line of sight
      if (collider) {
        const p0 = [myPos[0], myPos[1] + 1.4, myPos[2]];
        const p1 = [ob.pos[0], ob.pos[1] + 1.1, ob.pos[2]];
        if (!collider.hasLineOfSight(p0, p1)) {
          score += 36;
        }
      }
      // Slight preference to finish weakened opponents
      if (other.maxHp > 0 && other.hp < other.maxHp * 0.4) {
        score -= 12;
      }
      if (score < bestScore) {
        bestScore = score;
        best = other;
      }
    }

    return best;
  }

  // Ballistic lead prediction with subtle organic aim error
  function computeAimPoint(ai, vehicle, target, time) {
    const myBody = getVehicleBody(vehicle);
    const tBody = getVehicleBody(target);
    const myPos = myBody.pos;
    const tPos = tBody.pos;
    const tVel = tBody.vel || [0, 0, 0];

    const wStats = getVehicleWeaponStats(vehicle);
    const dx = tPos[0] - myPos[0];
    const dy = tPos[1] - myPos[1];
    const dz = tPos[2] - myPos[2];
    const dist = Math.hypot(dx, dy, dz);

    const leadTime = clamp(dist / Math.max(25, wStats.speed), 0, 1.65) * (0.65 + ai.difficulty * 0.35);
    const gravityDrop = 0.5 * (wStats.gravity || 0) * leadTime * leadTime;

    // Subtle organic sway proportional to distance and inverse difficulty
    const errMag = (1.12 - ai.difficulty) * clamp(dist * 0.045, 0.35, 3.2);
    const jx = Math.sin(time * 2.1 + ai.aimOffsetSeed) * errMag;
    const jy = Math.cos(time * 1.7 + ai.aimOffsetSeed * 1.3) * errMag * 0.5;
    const jz = Math.sin(time * 1.9 + ai.aimOffsetSeed * 0.7) * errMag;

    return [
      tPos[0] + tVel[0] * leadTime + jx,
      tPos[1] + tVel[1] * leadTime + 0.5 + gravityDrop + jy,
      tPos[2] + tVel[2] * leadTime + jz,
    ];
  }

  // 3-whisker obstacle avoidance for ground / hover / mech / racer
  function computeObstacleAvoidance(collider, pos, yaw, probeDist) {
    if (!collider || !collider.raycast) {
      return { blocked: false, avoidSteer: 0, leftClear: probeDist, rightClear: probeDist };
    }
    const origin = [pos[0], pos[1] + 0.85, pos[2]];
    const angles = [0, 0.46, -0.46]; // center, left (+yaw), right (-yaw)
    const clears = [probeDist, probeDist, probeDist];
    let centerBlocked = false;

    for (let i = 0; i < 3; i++) {
      const a = yaw + angles[i];
      const dir = [Math.sin(a), -0.02, Math.cos(a)];
      const hit = collider.raycast(origin, dir, probeDist);
      if (hit && hit.surfaceType !== 'ramp' && hit.surfaceType !== 'ground') {
        // Ignore hits where obstacle top is low enough to drive onto or far enough
        clears[i] = hit.t;
        if (i === 0 && hit.t < probeDist * 0.82) {
          centerBlocked = true;
        }
      }
    }

    let avoidSteer = 0;
    if (centerBlocked || clears[1] < probeDist * 0.65 || clears[2] < probeDist * 0.65) {
      if (clears[1] > clears[2] + 0.6) {
        avoidSteer = clamp(1.0 - clears[0] / probeDist + 0.45, 0.4, 1.0); // turn left
      } else if (clears[2] > clears[1] + 0.6) {
        avoidSteer = -clamp(1.0 - clears[0] / probeDist + 0.45, 0.4, 1.0); // turn right
      } else {
        avoidSteer = centerBlocked ? 0.85 : 0;
      }
    }
    return {
      blocked: centerBlocked,
      avoidSteer,
      leftClear: clears[1],
      rightClear: clears[2],
    };
  }

  // Stuck detection + upright recovery helper
  function applyStuckAndFlipCheck(ai, body, up, input, dt) {
    ai.flipCooldown = Math.max(0, ai.flipCooldown - dt);
    if (up[1] < 0.28 && ai.flipCooldown <= 0) {
      input.flipUpright = true;
      ai.flipCooldown = 2.6;
    }

    if (ai.reverseTimer > 0) {
      ai.reverseTimer -= dt;
      input.throttle = -0.82;
      input.steer = ai.reverseSteer;
      input.boost = false;
      return true;
    }

    if (Math.abs(input.throttle) > 0.35) {
      ai.stuckTimer += dt;
      if (ai.stuckTimer >= 1.25) {
        const dx = body.pos[0] - ai.stuckCheckPos[0];
        const dz = body.pos[2] - ai.stuckCheckPos[2];
        const moved = Math.hypot(dx, dz);
        ai.stuckCheckPos[0] = body.pos[0];
        ai.stuckCheckPos[1] = body.pos[1];
        ai.stuckCheckPos[2] = body.pos[2];
        ai.stuckTimer = 0;
        if (moved < 1.6) {
          ai.reverseTimer = 0.85;
          ai.reverseSteer = Math.random() < 0.5 ? 1 : -1;
          return true;
        }
      }
    } else {
      ai.stuckTimer = 0;
      ai.stuckCheckPos[0] = body.pos[0];
      ai.stuckCheckPos[1] = body.pos[1];
      ai.stuckCheckPos[2] = body.pos[2];
    }
    return false;
  }

  // Soft arena wall repulsion for navigation target
  function clampGoalToArena(goal, halfSize, margin) {
    const lim = Math.max(10, (halfSize || 90) - (margin || 14));
    return [
      clamp(goal[0], -lim, lim),
      goal[1],
      clamp(goal[2], -lim, lim),
    ];
  }

  function pickRoamWaypoint(ai, halfSize) {
    const lim = Math.max(20, (halfSize || 80) * 0.68);
    ai.roamTarget = [
      (Math.random() * 2 - 1) * lim,
      0,
      (Math.random() * 2 - 1) * lim,
    ];
    ai.roamTimer = 4.0 + Math.random() * 4.0;
  }

  // =========================================================================
  // ROLE HANDLERS
  // =========================================================================

  function updateTargetDummy(ai, vehicle, worldContext, dt, input) {
    const body = getVehicleBody(vehicle);
    const pos = body.pos;
    const fwd = rotateVec3(body.quat, [0, 0, 1]);
    const up = rotateVec3(body.quat, [0, 1, 0]);
    const yaw = Math.atan2(fwd[0], fwd[2]);
    const collider = worldContext && worldContext.map ? worldContext.map.collider : null;
    const time = worldContext ? worldContext.time : 0;

    const aimWorldPoint = [pos[0] + fwd[0] * 25, pos[1] + 1.0, pos[2] + fwd[2] * 25];

    if (!ai.patrol) {
      input.brake = true;
      input.stabilize = true;
      if (up[1] < 0.3 && ai.flipCooldown <= 0) {
        input.flipUpright = true;
        ai.flipCooldown = 3.0;
      }
      ai.flipCooldown = Math.max(0, ai.flipCooldown - dt);
      return { controlInput: input, aimWorldPoint, shouldFire: false };
    }

    // Aerial helicopter target dummy: gentle figure-8 hover at 18m altitude!
    if (body.controlProfile === 'heli' || ai.archetype === 'heli') {
      const targetX = ai.homePos[0] + Math.sin(time * 0.42 + ai.phase) * 20;
      const targetZ = ai.homePos[2] + Math.sin(time * 0.84 + ai.phase) * 10;
      const groundH = collider ? collider.getGroundHeightAt(pos[0], pos[2], pos[1] + 20) : 0;
      const targetY = Math.max(ai.homePos[1], groundH + 16.5);

      const dx = targetX - pos[0];
      const dz = targetZ - pos[2];
      const desiredYaw = Math.atan2(dx, dz);
      const yawErr = normAngle(desiredYaw - yaw);

      input.vertical = clamp((targetY - pos[1]) * 0.16 - body.vel[1] * 0.12, -0.7, 0.9);
      input.yaw = clamp(yawErr * 1.1, -0.65, 0.65);
      input.throttle = clamp(Math.hypot(dx, dz) * 0.05, 0, 0.45);
      input.stabilize = true;
      return { controlInput: input, aimWorldPoint, shouldFire: false };
    }

    // Ground/Maglev patrolling target dummy: oscillate cleanly around homePos
    const span = 22;
    const targetX = ai.homePos[0] + ai.patrolDir * span;
    const targetZ = ai.homePos[2];
    const dx = targetX - pos[0];
    const dz = targetZ - pos[2];
    if (Math.hypot(dx, dz) < 5.0) {
      ai.patrolDir = -ai.patrolDir;
    }

    const desiredYaw = Math.atan2(dx, dz);
    const yawErr = normAngle(desiredYaw - yaw);
    const obs = computeObstacleAvoidance(collider, pos, yaw, 10);

    input.steer = obs.blocked ? obs.avoidSteer : clamp(yawErr * 1.4, -0.85, 0.85);
    input.throttle = Math.abs(yawErr) > 1.2 ? 0.25 : 0.52;
    input.stabilize = true;
    applyStuckAndFlipCheck(ai, body, up, input, dt);

    return { controlInput: input, aimWorldPoint, shouldFire: false };
  }

  function updateRacer(ai, vehicle, worldContext, dt, input) {
    const body = getVehicleBody(vehicle);
    const pos = body.pos;
    const fwd = rotateVec3(body.quat, [0, 0, 1]);
    const up = rotateVec3(body.quat, [0, 1, 0]);
    const yaw = Math.atan2(fwd[0], fwd[2]);
    const map = worldContext ? worldContext.map : null;
    const collider = map ? map.collider : null;
    const checkpoints = (worldContext && worldContext.checkpoints) || (map && map.checkpoints) || [];
    const time = worldContext ? worldContext.time : 0;

    let goalX = pos[0] + fwd[0] * 30;
    let goalZ = pos[2] + fwd[2] * 30;
    let sharpness = 0;

    if (checkpoints.length > 0) {
      const idx = (vehicle.raceCp || 0) % checkpoints.length;
      const cp = checkpoints[idx];
      const nextCp = checkpoints[(idx + 1) % checkpoints.length];
      const distToCp = Math.hypot(cp.x - pos[0], cp.z - pos[2]);

      // Smooth apex look-ahead as vehicle approaches current gate
      const blend = distToCp < 24 ? clamp((24 - distToCp) / 24, 0, 0.58) : 0;
      goalX = cp.x + (nextCp.x - cp.x) * blend;
      goalZ = cp.z + (nextCp.z - cp.z) * blend;

      // Measure upcoming corner angle to modulate speed
      const ang1 = Math.atan2(cp.x - pos[0], cp.z - pos[2]);
      const ang2 = Math.atan2(nextCp.x - cp.x, nextCp.z - cp.z);
      sharpness = Math.abs(normAngle(ang2 - ang1));

      // Magnetize gently onto nearby boost pads aligned with track
      if (map && map.boostPads && distToCp > 12) {
        for (let i = 0; i < map.boostPads.length; i++) {
          const bp = map.boostPads[i];
          const bdx = bp.x - pos[0];
          const bdz = bp.z - pos[2];
          const bDist = Math.hypot(bdx, bdz);
          if (bDist > 4 && bDist < 28) {
            const bYaw = Math.atan2(bdx, bdz);
            if (Math.abs(normAngle(bYaw - ang1)) < 0.36) {
              goalX = goalX * 0.45 + bp.x * 0.55;
              goalZ = goalZ * 0.45 + bp.z * 0.55;
              break;
            }
          }
        }
      }
    }

    const desiredYaw = Math.atan2(goalX - pos[0], goalZ - pos[2]);
    const yawErr = normAngle(desiredYaw - yaw);
    const probeDist = clamp(10 + body.speedMs * 0.38, 10, 22);
    const obs = computeObstacleAvoidance(collider, pos, yaw, probeDist);

    let steer = clamp(yawErr * 1.95, -1, 1);
    if (obs.blocked) {
      steer = clamp(steer * 0.35 + obs.avoidSteer * 0.85, -1, 1);
    }

    const speed = body.speedMs || 0;
    let throttle = 1.0;
    let brake = false;
    if (Math.abs(yawErr) > 1.15) {
      throttle = 0.48;
      if (speed > 24) brake = true;
    } else if (sharpness > 0.95 && speed > 28) {
      throttle = 0.72;
    }

    const straightAligned = Math.abs(yawErr) < 0.24 && !obs.blocked;
    const canBoost = straightAligned && (body.energy > body.energyMax * 0.24) && !body.overheated;

    input.throttle = throttle;
    input.steer = steer;
    input.brake = brake;
    input.boost = canBoost;
    input.stabilize = true;

    // Hover/maglev racers also strafe subtly into corners for crisp cornering!
    if (body.controlProfile === 'hover') {
      input.strafe = clamp(yawErr * 0.6, -0.6, 0.6);
    }

    applyStuckAndFlipCheck(ai, body, up, input, dt);

    // Opportunistic firing on nearby rivals ahead during race
    let aimWorldPoint = [goalX, pos[1] + 1.2, goalZ];
    let shouldFire = false;
    const target = selectTarget(vehicle, worldContext);
    if (target) {
      const tPos = getVehicleBody(target).pos;
      const tDist = Math.hypot(tPos[0] - pos[0], tPos[2] - pos[2]);
      const tYawErr = Math.abs(normAngle(Math.atan2(tPos[0] - pos[0], tPos[2] - pos[2]) - yaw));
      if (tDist < 62 && tYawErr < 0.65) {
        aimWorldPoint = computeAimPoint(ai, vehicle, target, time);
        if (collider && collider.hasLineOfSight([pos[0], pos[1] + 1.3, pos[2]], [tPos[0], tPos[1] + 1.0, tPos[2]])) {
          shouldFire = !body.overheated;
        }
      }
    }

    return { controlInput: input, aimWorldPoint, shouldFire };
  }

  function updateGroundOrMaglevOrMech(ai, vehicle, worldContext, dt, input) {
    const body = getVehicleBody(vehicle);
    const pos = body.pos;
    const fwd = rotateVec3(body.quat, [0, 0, 1]);
    const up = rotateVec3(body.quat, [0, 1, 0]);
    const yaw = Math.atan2(fwd[0], fwd[2]);
    const map = worldContext ? worldContext.map : null;
    const collider = map ? map.collider : null;
    const halfSize = map ? map.halfSize : 95;
    const time = worldContext ? worldContext.time : 0;
    const role = ai.role;

    const target = selectTarget(vehicle, worldContext);

    ai.strafeFlipTimer -= dt;
    if (ai.strafeFlipTimer <= 0) {
      ai.strafeDir = -ai.strafeDir;
      ai.strafeFlipTimer = (role === 'maglev' ? 2.4 : 3.6) + Math.random() * 2.5;
    }

    let aimWorldPoint = [pos[0] + fwd[0] * 30, pos[1] + 1.2, pos[2] + fwd[2] * 30];
    let shouldFire = false;

    const isMaglev = (role === 'maglev' || body.controlProfile === 'hover');
    const isMech = (role === 'mech' || body.controlProfile === 'mech');
    const idealMin = isMaglev ? 22 : (isMech ? 20 : 25);
    const idealMax = isMaglev ? 42 : (isMech ? 40 : 48);

    const probeDist = clamp(10 + (body.speedMs || 0) * 0.35, 10, 19);
    const obs = computeObstacleAvoidance(collider, pos, yaw, probeDist);

    if (target) {
      const tBody = getVehicleBody(target);
      const tPos = tBody.pos;
      const dx = tPos[0] - pos[0];
      const dy = tPos[1] - pos[1];
      const dz = tPos[2] - pos[2];
      const horizDist = Math.hypot(dx, dz);
      const dist3D = Math.hypot(dx, dy, dz);

      aimWorldPoint = computeAimPoint(ai, vehicle, target, time);
      const wStats = getVehicleWeaponStats(vehicle);

      const hasLOS = !collider || collider.hasLineOfSight(
        [pos[0], pos[1] + 1.4, pos[2]],
        [tPos[0], tPos[1] + 1.1, tPos[2]]
      );

      if (hasLOS && dist3D <= wStats.range * 0.96 && !body.overheated) {
        shouldFire = true;
      }

      const toTargetYaw = Math.atan2(dx, dz);
      const yawErr = normAngle(toTargetYaw - yaw);

      if (isMaglev) {
        // Maglev glides sideways at high speed orbiting around the enemy while keeping nose aimed!
        input.steer = clamp(yawErr * 1.9, -1, 1);
        if (horizDist > idealMax) {
          input.throttle = 0.95;
          input.strafe = ai.strafeDir * 0.55;
        } else if (horizDist < idealMin) {
          input.throttle = -0.55;
          input.strafe = ai.strafeDir * 0.95;
        } else {
          input.throttle = clamp((horizDist - (idealMin + idealMax) * 0.5) * 0.06, -0.45, 0.55);
          input.strafe = ai.strafeDir * 0.95;
        }
        if (obs.blocked) {
          input.steer = clamp(obs.avoidSteer, -1, 1);
          input.strafe = obs.avoidSteer > 0 ? 0.9 : -0.9;
          input.vertical = 0.85; // hover hop over low barrier!
          ai.strafeDir = obs.avoidSteer > 0 ? 1 : -1;
        }
        input.boost = (horizDist > 48 || (vehicle.hp < vehicle.maxHp * 0.35)) && body.energy > body.energyMax * 0.35;
      } else if (isMech) {
        // Mech walks steadily, strafe-steps while firing, and uses hydraulic jump!
        input.steer = obs.blocked ? obs.avoidSteer : clamp(yawErr * 1.75, -1, 1);
        if (!hasLOS || horizDist > idealMax) {
          input.throttle = 0.92;
          input.strafe = ai.strafeDir * 0.35;
        } else if (horizDist < idealMin) {
          input.throttle = -0.45;
          input.strafe = ai.strafeDir * 0.78;
        } else {
          input.throttle = 0.18;
          input.strafe = ai.strafeDir * 0.82;
        }
        ai.jumpTimer -= dt;
        if (ai.jumpTimer <= 0 && (obs.blocked || dy > 2.5 || horizDist < 24)) {
          input.vertical = 1.0;
          ai.jumpTimer = 3.2 + Math.random() * 2.5;
        }
        input.boost = (horizDist > 52) && body.energy > body.energyMax * 0.4;
      } else {
        // Tank / Ground skirmisher: maintain optimal standoff, flank around walls, lead shots
        let desiredHeading = toTargetYaw;
        if (horizDist >= idealMin && horizDist <= idealMax && hasLOS) {
          // Slight oblique angle to keep moving & harder to hit
          desiredHeading = toTargetYaw + ai.strafeDir * 0.52;
        }
        const hErr = normAngle(desiredHeading - yaw);
        input.steer = obs.blocked ? obs.avoidSteer : clamp(hErr * 1.85, -1, 1);

        if (!hasLOS || horizDist > idealMax) {
          input.throttle = Math.abs(hErr) > 1.3 ? 0.3 : 0.95;
        } else if (horizDist < idealMin) {
          input.throttle = -0.65;
          input.steer = clamp(-yawErr * 1.2, -1, 1);
        } else {
          input.throttle = 0.55;
        }
        input.boost = (!hasLOS || horizDist > 56) && Math.abs(hErr) < 0.35 && body.energy > body.energyMax * 0.4;
      }
    } else {
      // Roam across arena looking for action
      ai.roamTimer -= dt;
      const rDist = Math.hypot(ai.roamTarget[0] - pos[0], ai.roamTarget[2] - pos[2]);
      if (ai.roamTimer <= 0 || rDist < 12) {
        pickRoamWaypoint(ai, halfSize);
      }
      const goal = clampGoalToArena(ai.roamTarget, halfSize, 16);
      const dYaw = Math.atan2(goal[0] - pos[0], goal[2] - pos[2]);
      const yErr = normAngle(dYaw - yaw);
      input.steer = obs.blocked ? obs.avoidSteer : clamp(yErr * 1.6, -1, 1);
      input.throttle = 0.78;
    }

    // Soft edge repulsion so ground AI doesn't hug perimeter walls
    const edgeLimit = halfSize - 11;
    if (Math.abs(pos[0]) > edgeLimit || Math.abs(pos[2]) > edgeLimit) {
      const backYaw = Math.atan2(-pos[0], -pos[2]);
      const backErr = normAngle(backYaw - yaw);
      input.steer = clamp(backErr * 2.0, -1, 1);
      input.throttle = 0.75;
    }

    input.stabilize = true;
    applyStuckAndFlipCheck(ai, body, up, input, dt);

    return { controlInput: input, aimWorldPoint, shouldFire };
  }

  function updateHeli(ai, vehicle, worldContext, dt, input) {
    const body = getVehicleBody(vehicle);
    const pos = body.pos;
    const fwd = rotateVec3(body.quat, [0, 0, 1]);
    const yaw = Math.atan2(fwd[0], fwd[2]);
    const map = worldContext ? worldContext.map : null;
    const collider = map ? map.collider : null;
    const halfSize = map ? map.halfSize : 95;
    const ceilingY = map ? map.ceilingY : 100;
    const time = worldContext ? worldContext.time : 0;

    const target = selectTarget(vehicle, worldContext);
    ai.strafeFlipTimer -= dt;
    if (ai.strafeFlipTimer <= 0) {
      ai.strafeDir = -ai.strafeDir;
      ai.strafeFlipTimer = 4.0 + Math.random() * 3.5;
    }

    // Sample terrain beneath AND ahead so heli climbs smoothly over skyscrapers!
    const groundHere = collider ? collider.getGroundHeightAt(pos[0], pos[2], pos[1] + 40) : 0;
    const lookX = clamp(pos[0] + fwd[0] * 16, -halfSize + 4, halfSize - 4);
    const lookZ = clamp(pos[2] + fwd[2] * 16, -halfSize + 4, halfSize - 4);
    const groundAhead = collider ? collider.getGroundHeightAt(lookX, lookZ, pos[1] + 40) : 0;
    const floorRef = Math.max(groundHere, groundAhead);

    // Desired cruising altitude: 14-22m above terrain/rooftops
    let desiredAlt = clamp(floorRef + clamp(ai.cruiseAlt, 14, 22), 14, ceilingY - 12);

    let aimWorldPoint = [pos[0] + fwd[0] * 35, Math.max(2, pos[1] - 6), pos[2] + fwd[2] * 35];
    let shouldFire = false;

    if (target) {
      const tBody = getVehicleBody(target);
      const tPos = tBody.pos;
      const dx = tPos[0] - pos[0];
      const dy = tPos[1] - pos[1];
      const dz = tPos[2] - pos[2];
      const horizDist = Math.hypot(dx, dz);
      const dist3D = Math.hypot(dx, dy, dz);

      aimWorldPoint = computeAimPoint(ai, vehicle, target, time);
      const wStats = getVehicleWeaponStats(vehicle);

      // Dip slightly during attack hover, stay well above target
      desiredAlt = clamp(Math.max(floorRef + 14, tPos[1] + 15), 14, ceilingY - 12);

      const toTargetYaw = Math.atan2(dx, dz);
      const yawErr = normAngle(toTargetYaw - yaw);

      input.yaw = clamp(yawErr * 1.8, -1, 1);

      // Orbit standoff 26-50m while firing down
      if (horizDist > 48) {
        input.throttle = 0.85;
        input.strafe = ai.strafeDir * 0.4;
      } else if (horizDist < 24) {
        input.throttle = -0.55;
        input.strafe = ai.strafeDir * 0.85;
      } else {
        input.throttle = clamp((horizDist - 36) * 0.04, -0.35, 0.45);
        input.strafe = ai.strafeDir * 0.82;
      }

      // Check skyscraper horizontal avoidance at current height
      const obs = computeObstacleAvoidance(collider, [pos[0], pos[1] - 0.5, pos[2]], yaw, 18);
      if (obs.blocked) {
        input.strafe = obs.avoidSteer > 0 ? 0.95 : -0.95;
        desiredAlt = Math.min(ceilingY - 10, desiredAlt + 8);
      }

      const hasLOS = !collider || collider.hasLineOfSight(pos, [tPos[0], tPos[1] + 1.0, tPos[2]]);
      if (hasLOS && dist3D < wStats.range * 1.05 && Math.abs(yawErr) < 0.72 && !body.overheated) {
        shouldFire = true;
      }
      input.boost = (horizDist > 68) && body.energy > body.energyMax * 0.4;
    } else {
      // Patrol circle over arena
      const orbitAng = time * 0.25 + ai.phase;
      const r = halfSize * 0.45;
      const gx = Math.cos(orbitAng) * r;
      const gz = Math.sin(orbitAng) * r;
      const dYaw = Math.atan2(gx - pos[0], gz - pos[2]);
      const yErr = normAngle(dYaw - yaw);
      input.yaw = clamp(yErr * 1.4, -0.8, 0.8);
      input.throttle = 0.65;
      input.strafe = 0.25 * ai.strafeDir;
    }

    // Arena edge boundary return
    const edgeLim = halfSize - 16;
    if (Math.abs(pos[0]) > edgeLim || Math.abs(pos[2]) > edgeLim) {
      const backYaw = Math.atan2(-pos[0], -pos[2]);
      const backErr = normAngle(backYaw - yaw);
      input.yaw = clamp(backErr * 1.8, -1, 1);
      input.throttle = 0.75;
    }

    // Altitude PD collective control
    const altErr = desiredAlt - pos[1];
    input.vertical = clamp(altErr * 0.14 - (body.vel[1] || 0) * 0.11, -0.85, 1.0);
    input.stabilize = true;

    return { controlInput: input, aimWorldPoint, shouldFire };
  }

  function updateJet(ai, vehicle, worldContext, dt, input) {
    const body = getVehicleBody(vehicle);
    const pos = body.pos;
    const vel = body.vel || [0, 0, 0];
    const fwd = rotateVec3(body.quat, [0, 0, 1]);
    const euler = quatToEuler(body.quat);
    const yaw = Math.atan2(fwd[0], fwd[2]);
    const curClimb = Math.asin(clamp(fwd[1], -1, 1));
    const curRoll = euler.roll;
    const map = worldContext ? worldContext.map : null;
    const collider = map ? map.collider : null;
    const halfSize = map ? map.halfSize : 100;
    const ceilingY = map ? map.ceilingY : 105;
    const time = worldContext ? worldContext.time : 0;

    const airspeed = body.airspeedMs || body.speedMs || Math.hypot(vel[0], vel[1], vel[2]);
    const groundHere = collider ? collider.getGroundHeightAt(pos[0], pos[2], pos[1] + 35) : 0;
    const altAGL = pos[1] - groundHere;

    // Predict position 1.6s ahead for terrain & hill avoidance on expanded v4.0 maps!
    const predX = clamp(pos[0] + vel[0] * 1.6, -halfSize + 4, halfSize - 4);
    const predZ = clamp(pos[2] + vel[2] * 1.6, -halfSize + 4, halfSize - 4);
    const predY = pos[1] + vel[1] * 1.6;
    const groundAhead = collider ? collider.getGroundHeightAt(predX, predZ, Math.max(pos[1] + 55, 65)) : 0;

    let aimWorldPoint = [pos[0] + fwd[0] * 60, pos[1] + fwd[1] * 60, pos[2] + fwd[2] * 60];
    let shouldFire = false;

    input.throttle = 1.0;
    input.stabilize = true;

    // 1. Takeoff roll phase when low & slow
    if (altAGL < 9 && airspeed < 20) {
      input.boost = body.energy > 10;
      input.roll = clamp(-curRoll * 2.5, -1, 1);
      input.pitch = airspeed > 13 ? 0.55 : 0.15;
      // Steer away from perimeter during takeoff roll
      const edgeLim = halfSize - 24;
      if (Math.abs(pos[0]) > edgeLim || Math.abs(pos[2]) > edgeLim) {
        const backYaw = Math.atan2(-pos[0], -pos[2]);
        const err = normAngle(backYaw - yaw);
        input.steer = clamp(err * 1.6, -1, 1);
        input.yaw = clamp(err * 1.2, -1, 1);
      }
      return { controlInput: input, aimWorldPoint, shouldFire: false };
    }

    // 2. Hard Ground-Collision Pull-Up Override!
    if (altAGL < 14 || predY < groundAhead + 10) {
      const targetClimb = 0.42;
      input.roll = clamp(-curRoll * 2.6, -1, 1); // wings level fast!
      input.pitch = clamp((targetClimb - curClimb) * 3.0 + 0.35, 0.25, 1.0);
      input.boost = body.energy > 12;
      ai.breakawayTimer = Math.max(ai.breakawayTimer, 1.4);
      return { controlInput: input, aimWorldPoint, shouldFire: false };
    }

    // 3. Ceiling Guard
    if (pos[1] > ceilingY - 14) {
      input.roll = clamp(-curRoll * 2.0, -1, 1);
      input.pitch = clamp((-0.28 - curClimb) * 2.4, -0.85, 0.2);
      return { controlInput: input, aimWorldPoint, shouldFire: false };
    }

    const target = selectTarget(vehicle, worldContext);
    ai.breakawayTimer = Math.max(0, ai.breakawayTimer - dt);

    // Determine desired 3D flight waypoint
    let goalX, goalY, goalZ;
    let isAttackRun = false;

    const edgeTurnLim = halfSize - 26;
    if (Math.abs(pos[0]) > edgeTurnLim || Math.abs(pos[2]) > edgeTurnLim) {
      // Smooth bank back toward arena center
      goalX = 0;
      goalY = clamp(ai.cruiseAlt, 26, ceilingY - 20);
      goalZ = 0;
    } else if (target && ai.breakawayTimer <= 0) {
      const tBody = getVehicleBody(target);
      const tPos = tBody.pos;
      const dist = Math.hypot(tPos[0] - pos[0], tPos[1] - pos[1], tPos[2] - pos[2]);
      if (dist < 32) {
        // Pull out & climb for next strafing pass!
        ai.breakawayTimer = 2.6 + Math.random() * 1.2;
        ai.breakawaySign = -ai.breakawaySign;
        goalX = pos[0] + fwd[0] * 60 + Math.cos(yaw) * ai.breakawaySign * 30;
        goalY = clamp(ai.cruiseAlt + 12, 30, ceilingY - 18);
        goalZ = pos[2] + fwd[2] * 60 - Math.sin(yaw) * ai.breakawaySign * 30;
      } else {
        isAttackRun = true;
        aimWorldPoint = computeAimPoint(ai, vehicle, target, time);
        goalX = aimWorldPoint[0];
        goalY = Math.max(groundAhead + 18, aimWorldPoint[1] + 5);
        goalZ = aimWorldPoint[2];
      }
    } else {
      // Orbit high over arena preparing next pass
      const ang = time * 0.36 + ai.phase;
      const r = halfSize * 0.56;
      goalX = Math.cos(ang) * r;
      goalY = clamp(ai.cruiseAlt, 28, ceilingY - 18);
      goalZ = Math.sin(ang) * r;
    }

    const dx = goalX - pos[0];
    const dy = goalY - pos[1];
    const dz = goalZ - pos[2];
    const horizDist = Math.max(10, Math.hypot(dx, dz));
    const desiredYaw = Math.atan2(dx, dz);
    const yawErr = normAngle(desiredYaw - yaw);

    // Bank-to-turn flight control: +yawErr (target left) -> negative roll (bank left!)
    const targetRoll = clamp(-yawErr * 1.25, -0.82, 0.82);
    const rollErr = normAngle(targetRoll - curRoll);
    input.roll = clamp(rollErr * 2.4, -1, 1);

    const targetClimb = clamp(Math.atan2(dy, horizDist), -0.36, 0.44);
    const bankPull = Math.abs(curRoll) * 0.34;
    input.pitch = clamp((targetClimb - curClimb) * 2.5 + bankPull, -0.85, 1.0);
    input.yaw = clamp(yawErr * 0.55, -0.5, 0.5);

    // Maintain healthy airspeed using boost when climbing or slow
    input.boost = (airspeed < 26 || curClimb > 0.22) && body.energy > body.energyMax * 0.22 && !body.overheated;

    // Fire during strafing pass when nose aligned toward target
    if (isAttackRun && target && !body.overheated) {
      const tPos = getVehicleBody(target).pos;
      const toAimX = aimWorldPoint[0] - pos[0];
      const toAimY = aimWorldPoint[1] - pos[1];
      const toAimZ = aimWorldPoint[2] - pos[2];
      const aDist = Math.hypot(toAimX, toAimY, toAimZ) || 1;
      const alignDot = (fwd[0] * toAimX + fwd[1] * toAimY + fwd[2] * toAimZ) / aDist;
      const wStats = getVehicleWeaponStats(vehicle);
      if (aDist < Math.max(115, wStats.range * 1.1) && alignDot > 0.88) {
        const hasLOS = !collider || collider.hasLineOfSight(pos, [tPos[0], tPos[1] + 1.0, tPos[2]]);
        if (hasLOS) shouldFire = true;
      }
    }

    return { controlInput: input, aimWorldPoint, shouldFire };
  }

  // =========================================================================
  // MAIN AI DISPATCHER
  // =========================================================================
  function updateAI(ai, vehicle, worldContext, dt) {
    const input = createEmptyControl();
    if (!ai || !vehicle || !vehicle.alive) {
      return { controlInput: input, aimWorldPoint: [0, 2, 0], shouldFire: false };
    }

    const safeDt = clamp(dt || 0.016, 0.001, 0.1);
    const body = getVehicleBody(vehicle);
    const mode = worldContext ? worldContext.mode : 'team';

    if (ai.role === 'target_dummy') {
      return updateTargetDummy(ai, vehicle, worldContext, safeDt, input);
    }
    if (mode === 'race' || ai.role === 'racer') {
      return updateRacer(ai, vehicle, worldContext, safeDt, input);
    }
    if (ai.role === 'jet' || body.controlProfile === 'plane') {
      return updateJet(ai, vehicle, worldContext, safeDt, input);
    }
    if (ai.role === 'heli' || body.controlProfile === 'heli') {
      return updateHeli(ai, vehicle, worldContext, safeDt, input);
    }
    return updateGroundOrMaglevOrMech(ai, vehicle, worldContext, safeDt, input);
  }

  global.BC_AI = {
    createAIController,
    updateAI,
  };
})(window);
