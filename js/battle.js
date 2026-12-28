/* Blocky Cars Offline v4.0 — Core Multi-Mode Battle & Sandbox Physics Engine
   Exports: window.BC_BATTLE = { BattleEngine }
   Modes: sandbox (Physics Test Range), team (4v4), deathmatch (8-FFA), race (3-Lap Circuit) */
(function (global) {
  'use strict';

  const BLUE_NAMES = ['蓝翼·阿杰', '铁盾·老陈', '疾风·小北', '天枢·林航'];
  const RED_NAMES = ['赤狼·K7', '铁牛·重炮', '影刃·诺亚', '寒霜·V9', '猎鹰·Z3', '雷霆·麦克斯', '孤狼·里昂'];

  const MODE_LABELS = {
    sandbox: '物理试驾',
    team: '4v4 团战',
    deathmatch: '8人死斗',
    race: '极速竞速',
  };

  function clamp(v, min, max) {
    return v < min ? min : (v > max ? max : v);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function normAngle(a) {
    if (global.BC_MATH && global.BC_MATH.normAngle) return global.BC_MATH.normAngle(a);
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function lerpAngle(a, b, t) {
    return a + normAngle(b - a) * t;
  }

  function hexToRgb(hex) {
    if (global.BC_RENDERER && global.BC_RENDERER.hexToRgb) return global.BC_RENDERER.hexToRgb(hex);
    return [0.8, 0.85, 0.9];
  }

  // v4.0: Preserve every part's intrinsic textured defaultColor (factions are identified via floating badges & minimap!)
  function recolorBlueprintForTeam(blocks) {
    const M = global.BC_MATH;
    const getDef = global.BC_DATA && global.BC_DATA.getPartDef;
    return blocks.map((bk) => {
      const dir = (M && typeof M.normalizeDir === 'function') ? M.normalizeDir(bk) : ((bk.rot || 0) & 3);
      const def = getDef ? getDef(bk.t) : null;
      return {
        ...bk,
        dir,
        rot: dir < 4 ? dir : 0,
        c: (def && def.defaultColor) ? def.defaultColor : (bk.c || '#e2e8f0'),
      };
    });
  }

  // Solve elevation angle for ballistic projectile (especially high-arc mortar!)
  function solveBallisticElevation(horizDist, dy, speed, gravity, preferHighArc) {
    if (!(gravity > 0.1) || horizDist < 1.5) {
      return Math.atan2(dy, Math.max(0.5, horizDist));
    }
    const v2 = speed * speed;
    const v4 = v2 * v2;
    const disc = v4 - gravity * (gravity * horizDist * horizDist + 2 * dy * v2);
    if (disc < 0) {
      return preferHighArc ? 0.78 : 0.48;
    }
    const root = Math.sqrt(disc);
    const num = preferHighArc ? (v2 + root) : (v2 - root);
    return Math.atan2(num, gravity * horizDist);
  }

  class BattleEngine {
    constructor(renderer, overlayCanvas, minimapCanvas, save, callbacks) {
      this.renderer = renderer;
      this.overlay = overlayCanvas;
      this.octx = overlayCanvas ? overlayCanvas.getContext('2d') : null;
      this.minimap = minimapCanvas;
      this.mctx = minimapCanvas ? minimapCanvas.getContext('2d') : null;
      this.save = save;
      this.cb = callbacks || {};

      this.active = false;
      this.paused = false;
      this.mode = 'sandbox';
      this.mapId = 'proving_ground';
      this.pointerLocked = false;

      this.map = null;
      this.vehicles = [];
      this.playerVehicle = null;
      this.projectiles = [];
      this.beams = [];
      this.particles = [];
      this.debris = [];
      this.pickups = [];
      this.floaters = [];
      this.killFeed = [];

      // Match timers & scores
      this.matchTime = 0;
      this.timeLimit = 180;
      this.scoreBlue = 0;
      this.scoreRed = 0;
      this.scoreGoal = 20;
      this.matchEnded = false;

      // Race tracking
      this.raceTotalLaps = 3;
      this.raceCountdown = 0;
      this.lastCountdownDigit = 4;
      this.raceFinishedCount = 0;
      this.raceStartTime = 0;

      // Sandbox metrics
      this.sandboxRingsPassed = 0;
      this.sandboxRingsTotal = 0;
      this.sandboxTargetsDestroyed = 0;
      this.sandboxTopSpeedKmh = 0;
      this.sandboxCoinsEarned = 0;

      // Player combat stats
      this.playerStats = { kills: 0, deaths: 0, damage: 0, shots: 0, hits: 0 };

      // Camera & aiming state
      this.cameraMode = 'chase'; // 'chase' | 'fps' | 'orbit'
      this.camYaw = 0;
      this.camPitch = -0.14;
      this.camDist = 14.0;
      this.camPos = [0, 8, -14];
      this.camTarget = [0, 2, 0];
      this.camForward = [0, 0, 1];
      this.aimWorldPoint = [0, 2, 40];
      this.lockedTarget = null;
      this.adsZoom = false;
      this.shake = 0;
      this.damageVignette = 0;
      this.hitMarker = 0;
      this.hitMarkerKill = false;

      // Controls state
      this.keys = {};
      this.mouseDown = false;
      this.rightMouseDown = false;
      this.gyroAssist = true;
      this.pendingFlipPulse = false;
      this.flipCooldown = 0;
      this.pickupSpawnTimer = 6.0;
      this.nextVehicleId = 1;
      this.hudTimer = 0;
    }

    // =======================================================================
    // LIFECYCLE & PUBLIC API
    // =======================================================================

    _cleanup() {
      for (let i = 0; i < this.vehicles.length; i++) {
        const v = this.vehicles[i];
        if (v.visuals && typeof v.visuals.dispose === 'function') {
          v.visuals.dispose(this.renderer);
        }
      }
      this.vehicles = [];
      this.playerVehicle = null;
      this.projectiles = [];
      this.beams = [];
      this.particles = [];
      this.debris = [];
      this.pickups = [];
      this.floaters = [];
      this.killFeed = [];
      this.lockedTarget = null;

      if (this.map) {
        if (this.map.mesh) this.renderer.deleteMesh(this.map.mesh);
        if (this.map.ringMesh) this.renderer.deleteMesh(this.map.ringMesh);
        if (this.map.crateMesh) this.renderer.deleteMesh(this.map.crateMesh);
        this.map = null;
      }
    }

    start(mode, mapId) {
      this._cleanup();

      this.mode = ['sandbox', 'team', 'deathmatch', 'race'].includes(mode) ? mode : 'sandbox';
      if (mapId && global.BC_MAPS && global.BC_MAPS.MAP_DEFS[mapId]) {
        this.mapId = mapId;
      } else if (this.mode === 'race') {
        this.mapId = 'neon_circuit';
      } else if (this.mode === 'sandbox') {
        this.mapId = 'proving_ground';
      } else {
        this.mapId = 'skyport_city';
      }

      this.map = global.BC_MAPS.buildMapInstance(this.renderer, this.mapId);
      this.renderer.setTheme(this.map.def.theme);

      this.active = true;
      this.paused = false;
      this.matchEnded = false;
      this.matchTime = 0;
      this.scoreBlue = 0;
      this.scoreRed = 0;
      this.scoreGoal = this.mode === 'team' ? 20 : (this.mode === 'deathmatch' ? 12 : 0);
      this.timeLimit = this.mode === 'sandbox' ? 0 : (this.mode === 'race' ? 240 : 180);

      this.raceTotalLaps = 3;
      this.raceCountdown = this.mode === 'race' ? 3.5 : 0;
      this.lastCountdownDigit = 4;
      this.raceFinishedCount = 0;
      this.raceStartTime = 0;

      this.sandboxRingsPassed = 0;
      this.sandboxRingsTotal = this.map.skyRings.length;
      this.sandboxTargetsDestroyed = 0;
      this.sandboxTopSpeedKmh = 0;
      this.sandboxCoinsEarned = 0;

      this.playerStats = { kills: 0, deaths: 0, damage: 0, shots: 0, hits: 0 };
      this.keys = {};
      this.mouseDown = false;
      this.rightMouseDown = false;
      this.adsZoom = false;
      this.gyroAssist = true;
      this.pendingFlipPulse = false;
      this.flipCooldown = 0;
      this.shake = 0;
      this.damageVignette = 0;
      this.hitMarker = 0;
      this.pickupSpawnTimer = 5.0;
      this.nextVehicleId = 1;

      if (this.cb.onKillFeed) this.cb.onKillFeed([]);

      this._spawnAllVehicles();
      this._spawnInitialPickups();

      if (this.playerVehicle) {
        this.camYaw = this.playerVehicle.spawnYaw || 0;
        this.camPitch = -0.14;
        this.camDist = clamp(this.playerVehicle.body.boundingRadius * 2.8 + 5.5, 11, 20);
        const p = this.playerVehicle.body.pos;
        this.camPos = [p[0] - Math.sin(this.camYaw) * this.camDist, p[1] + 5.5, p[2] - Math.cos(this.camYaw) * this.camDist];
        this.camTarget = [p[0], p[1] + 1.5, p[2]];
      }

      if (this.cb.onToast) {
        if (this.mode === 'sandbox') {
          this.cb.onToast('物理试驾场已就绪！跑道起飞 · 跳台飞跃 · 穿环打靶 · R回起点');
        } else if (this.mode === 'race') {
          this.cb.onToast('3 圈极速拉力即将发车！准备冲刺！');
        } else if (this.mode === 'team') {
          this.cb.onToast('4v4 多栖立体团战开始！率先达成 20 击杀获胜！');
        } else {
          this.cb.onToast('8 人立体混战开始！率先达成 12 击杀夺冠！');
        }
      }

      this._emitHud();
    }

    stop() {
      this.active = false;
      this.paused = false;
      this.keys = {};
      this.mouseDown = false;
      this.rightMouseDown = false;
      if (global.BC_AUDIO) global.BC_AUDIO.updateEngineSound({ active: false });
      this._cleanup();
    }

    setPaused(paused) {
      this.paused = Boolean(paused);
      if (this.paused) {
        this.keys = {};
        this.mouseDown = false;
        this.rightMouseDown = false;
        if (global.BC_AUDIO) global.BC_AUDIO.updateEngineSound({ active: false });
      }
    }

    toggleCameraMode() {
      const order = ['chase', 'fps', 'orbit'];
      const next = order[(order.indexOf(this.cameraMode) + 1) % order.length];
      this.cameraMode = next;
      const names = { chase: '追尾战术视角', fps: '座舱第一人称', orbit: '自由环绕视角' };
      if (this.cb.onToast) this.cb.onToast(`视角切换：${names[next]}`);
    }

    toggleGyroAssist() {
      this.gyroAssist = !this.gyroAssist;
      if (this.cb.onToast) {
        this.cb.onToast(this.gyroAssist ? '陀螺自动稳定：已开启' : '陀螺自动稳定：已关闭（纯手控）');
      }
    }

    triggerFlipUpright() {
      if (!this.playerVehicle || !this.playerVehicle.alive || this.flipCooldown > 0) return;
      this.pendingFlipPulse = true;
      this.flipCooldown = 1.6;
      if (global.BC_AUDIO) global.BC_AUDIO.jump(0.75);
      if (this.cb.onToast) this.cb.onToast('已触发车体自扶正脉冲！');
    }

    sandboxResetPosition() {
      if (!this.playerVehicle || !this.map) return;
      const sp = this.map.def.spawnSandbox || { x: 0, y: 2.0, z: -96, yaw: 0 };
      const groundH = this.map.collider.getGroundHeightAt(sp.x, sp.z, 60);
      const y = Math.max(sp.y || 2.0, groundH + 2.0);
      this._respawnVehicleAt(this.playerVehicle, [sp.x, y, sp.z], sp.yaw || 0);
      this.camYaw = sp.yaw || 0;
      this.camPitch = -0.14;
      if (global.BC_AUDIO) global.BC_AUDIO.pickup();
      if (this.cb.onToast) this.cb.onToast('已重置回跑道起点并修复全部方块！');
    }

    sandboxRespawnTargets() {
      if (!this.map) return;
      // Restore all target dummies
      for (let i = 0; i < this.vehicles.length; i++) {
        const v = this.vehicles[i];
        if (v.team === 'target') {
          this._respawnVehicleAt(v, v.spawnPos, v.spawnYaw);
        }
      }
      // Restore all destructible crates
      for (let i = 0; i < this.map.crates.length; i++) {
        const c = this.map.crates[i];
        c.alive = true;
        c.hp = c.maxHp;
        c.flash = 0;
      }
      // Reset all aerial flight rings
      for (let i = 0; i < this.map.skyRings.length; i++) {
        this.map.skyRings[i].passed = false;
        this.map.skyRings[i].cooldown = 0;
      }
      this.sandboxRingsPassed = 0;
      if (global.BC_AUDIO) global.BC_AUDIO.pickup();
      if (this.cb.onToast) this.cb.onToast('全部靶车、木箱与空中穿环已刷新！');
    }

    // Input handlers
    onKeyDown(code) {
      this.keys[code] = true;
    }

    onKeyUp(code) {
      this.keys[code] = false;
    }

    onMouseMove(dx, dy, buttons) {
      const canRotate = this.pointerLocked || ((buttons & 2) !== 0) || ((buttons & 4) !== 0);
      if (!canRotate) return;
      const sens = this.adsZoom ? 0.0014 : 0.0028;
      // Remember right-handed +Y yaw: dragging mouse RIGHT (+dx) turns camera RIGHT (-yaw)!
      this.camYaw = normAngle(this.camYaw - dx * sens);
      this.camPitch = clamp(this.camPitch + dy * sens, -1.05, 1.05);
    }

    onMouseDown(button) {
      if (button === 0) {
        this.mouseDown = true;
      } else if (button === 2) {
        this.rightMouseDown = true;
        if (this.pointerLocked) this.adsZoom = true;
      }
    }

    onMouseUp(button) {
      if (button === 0) {
        this.mouseDown = false;
      } else if (button === 2) {
        this.rightMouseDown = false;
        this.adsZoom = false;
      }
    }

    onWheel(deltaY) {
      this.camDist = clamp(this.camDist + Math.sign(deltaY) * 1.4, 7.5, 28.0);
    }

    onPointerLockChange(locked) {
      this.pointerLocked = Boolean(locked);
      if (!this.pointerLocked) {
        this.adsZoom = false;
      }
    }

    onBlur() {
      this.keys = {};
      this.mouseDown = false;
      this.rightMouseDown = false;
      this.adsZoom = false;
    }

    // =======================================================================
    // VEHICLE SPAWNING & RESPAWN
    // =======================================================================

    _createVehicleEntity(opts) {
      const BC_DATA = global.BC_DATA;
      const BC_PHYSICS = global.BC_PHYSICS;
      const BC_PARTS_MESH = global.BC_PARTS_MESH;
      const BC_AI = global.BC_AI;

      const sourceBlocks = BC_DATA.cloneBlocks(opts.blocks);
      const saveForLvl = opts.isPlayer ? this.save : null;
      const groundH = this.map.collider.getGroundHeightAt(opts.spawnPos[0], opts.spawnPos[2], Math.max(60, opts.spawnPos[1] + 20));
      const spawnY = Math.max(opts.spawnPos[1], groundH + 2.0);
      const startPos = [opts.spawnPos[0], spawnY, opts.spawnPos[2]];

      const body = BC_PHYSICS.createRigidVehicle(sourceBlocks, startPos, opts.spawnYaw || 0, saveForLvl);
      const visuals = BC_PARTS_MESH.buildVehicleVisuals(this.renderer, body.blocks, { aliveOnly: true });
      const stats = BC_DATA.computeVehicleStats(sourceBlocks, saveForLvl);

      const v = {
        id: this.nextVehicleId++,
        name: opts.name || '战车',
        team: opts.team || 'ffa',
        isPlayer: Boolean(opts.isPlayer),
        role: opts.role || 'tank',
        archetype: opts.archetype || opts.role || 'tank',
        sourceBlocks,
        saveForLvl,
        body,
        visuals,
        visualsDirty: false,
        stats,
        ai: null,
        aiOpts: opts.aiOpts || {},
        alive: true,
        respawnTimer: 0,
        spawnPos: [startPos[0], startPos[1], startPos[2]],
        spawnYaw: opts.spawnYaw || 0,
        hp: 1,
        maxHp: 1,
        aliveBlocks: body.blocks.length,
        totalBlocks: body.blocks.length,
        shield: stats.shieldMax || 0,
        shieldMax: stats.shieldMax || 0,
        lastDamagedTime: -10,
        repairRate: 0,
        repairDelay: 4.0,
        shieldRegen: 32,
        shieldDelay: 3.5,
        weapons: [],
        turretStates: {},
        primaryWeaponSpeed: 85,
        primaryWeaponRange: 95,
        primaryWeaponGravity: 0,
        flash: 0,
        kills: 0,
        deaths: 0,
        damageDealt: 0,
        lastAttackerId: null,
        lastAttackerTime: -10,
        raceLap: 1,
        raceCp: 0,
        raceFinished: false,
        raceFinishTime: 0,
        raceProgress: 0,
        lastBoostSfx: -10,
        fxTimer: 0,
        isBoosting: false,
        jetThrottleVis: 0,
      };

      this._syncVehicleDerivedData(v);
      if (!v.isPlayer && BC_AI) {
        v.ai = BC_AI.createAIController(v, v.role, v.aiOpts);
      }
      return v;
    }

    _syncVehicleDerivedData(v) {
      const parts = global.BC_DATA.PART_TYPES;
      const blocks = v.body.blocks;
      let hp = 0;
      let maxHp = 0;
      let aliveBlocks = 0;
      let repairRate = 0;
      let shieldBonusTotal = 0;
      let bestDmg = -1;

      const dpByIdx = {};
      if (v.visuals && v.visuals.dynamicParts) {
        for (let i = 0; i < v.visuals.dynamicParts.length; i++) {
          const dp = v.visuals.dynamicParts[i];
          dpByIdx[dp.blockIndex] = dp;
        }
      }

      const oldWeaponsByIdx = {};
      for (let i = 0; i < v.weapons.length; i++) {
        oldWeaponsByIdx[v.weapons[i].blockIndex] = v.weapons[i];
      }

      const weapons = [];
      for (let i = 0; i < blocks.length; i++) {
        const bk = blocks[i];
        maxHp += bk.maxHp || 100;
        if (!bk.alive) continue;
        aliveBlocks++;
        hp += Math.max(0, bk.hp || 0);
        const def = parts[bk.t];
        if (!def) continue;

        if (def.repair) {
          repairRate += def.repair.hpPerSec || 18;
          v.repairDelay = def.repair.delaySec || 4.0;
        }
        if (def.shieldBonus) {
          const mult = v.saveForLvl ? global.BC_DATA.getPartMultiplier(v.saveForLvl, bk.t) : 1.0;
          shieldBonusTotal += def.shieldBonus * mult;
        }
        if (def.weapon) {
          const w = def.weapon;
          const prev = oldWeaponsByIdx[i];
          const dp = dpByIdx[i];
          const M = global.BC_MATH;
          const dir = (M && typeof M.normalizeDir === 'function') ? M.normalizeDir(bk) : ((bk.rot || 0) & 3);
          const dirQuat = (dp && dp.dirQuat)
            ? dp.dirQuat
            : ((M && typeof M.dirToQuatLocal === 'function') ? M.dirToQuatLocal(dir) : [0, 0, 0, 1]);
          const wObj = {
            blockIndex: i,
            partId: bk.t,
            def: w,
            dir,
            dirQuat,
            yawMount: prev ? prev.yawMount : 0,
            elevation: prev ? prev.elevation : clamp(0, w.pitchMin || -0.25, w.pitchMax || 0.7),
            recoil: prev ? prev.recoil : 0,
            cooldownTimer: prev ? prev.cooldownTimer : 0,
            burstRemain: prev ? prev.burstRemain : 0,
            burstTimer: prev ? prev.burstTimer : 0,
            barrelToggle: prev ? prev.barrelToggle : 0,
            pivotOffset: (dp && dp.pivotOffset) ? dp.pivotOffset : [0, 0.25, 0],
            muzzleOffset: (dp && dp.muzzleOffset) ? dp.muzzleOffset : [0, 0.05, 1.05],
          };
          weapons.push(wObj);
          v.turretStates[i] = {
            yawLocal: wObj.yawMount,
            pitchLocal: -wObj.elevation,
            recoil: wObj.recoil,
          };
          if (w.damage > bestDmg) {
            bestDmg = w.damage;
            v.primaryWeaponSpeed = w.speed || 85;
            v.primaryWeaponRange = w.range || 95;
            v.primaryWeaponGravity = w.gravity || 0;
          }
        }
      }

      v.hp = hp;
      v.maxHp = Math.max(1, maxHp);
      v.aliveBlocks = aliveBlocks;
      v.totalBlocks = blocks.length;
      v.repairRate = repairRate;
      v.shieldMax = Math.round(shieldBonusTotal);
      if (v.shield > v.shieldMax) v.shield = v.shieldMax;
      v.weapons = weapons;
    }

    _rebuildVehicleVisuals(v) {
      if (v.visuals && typeof v.visuals.dispose === 'function') {
        v.visuals.dispose(this.renderer);
      }
      v.visuals = global.BC_PARTS_MESH.buildVehicleVisuals(this.renderer, v.body.blocks, { aliveOnly: true });
      v.visualsDirty = false;
      this._syncVehicleDerivedData(v);
    }

    _respawnVehicleAt(v, pos, yaw) {
      const groundH = this.map.collider.getGroundHeightAt(pos[0], pos[2], Math.max(60, pos[1] + 25));
      const y = Math.max(pos[1], groundH + 2.0);
      const freshBlocks = global.BC_DATA.cloneBlocks(v.sourceBlocks);
      v.body = global.BC_PHYSICS.createRigidVehicle(freshBlocks, [pos[0], y, pos[2]], yaw || 0, v.saveForLvl);
      v.alive = true;
      v.respawnTimer = 0;
      v.flash = 0;
      v.lastDamagedTime = -10;
      v.lastAttackerId = null;
      v.weapons = [];
      v.turretStates = {};
      this._rebuildVehicleVisuals(v);
      v.shield = v.shieldMax;
      if (!v.isPlayer && global.BC_AI) {
        v.ai = global.BC_AI.createAIController(v, v.role, v.aiOpts);
      }
    }

    _spawnAllVehicles() {
      const BC_DATA = global.BC_DATA;
      const activeSlot = this.save.slots[this.save.activeSlot] || this.save.slots[0];
      const playerBlocks = BC_DATA.cloneBlocks(activeSlot.blocks);
      const archetypes = BC_DATA.AI_ARCHETYPES || {};
      const getArch = (key) => (archetypes[key] && archetypes[key].blocks)
        ? archetypes[key]
        : (BC_DATA.DEFAULT_SLOTS[0] || { name: '战车', blocks: playerBlocks });

      if (this.mode === 'sandbox') {
        const sp = this.map.def.spawnSandbox || { x: 0, y: 2.0, z: -96, yaw: 0 };
        this.playerVehicle = this._createVehicleEntity({
          name: activeSlot.name || '我的战车',
          team: 'blue',
          isPlayer: true,
          role: 'player',
          blocks: playerBlocks,
          spawnPos: [sp.x, sp.y || 2.0, sp.z],
          spawnYaw: sp.yaw || 0,
        });
        this.vehicles.push(this.playerVehicle);

        // Spawn proving ground target dummies (static, patrolling & hovering aerial target!)
        const targets = this.map.targetSpawns || [];
        for (let i = 0; i < targets.length; i++) {
          const ts = targets[i];
          const arch = getArch(ts.archetype || 'tank');
          const tinted = recolorBlueprintForTeam(arch.blocks, '#f97316');
          const dummy = this._createVehicleEntity({
            name: `靶车 #${i + 1} (${ts.patrol ? '巡航' : '固定'})`,
            team: 'target',
            isPlayer: false,
            role: 'target_dummy',
            archetype: ts.archetype || 'tank',
            blocks: tinted,
            spawnPos: [ts.x, ts.y || 2.0, ts.z],
            spawnYaw: ts.yaw || Math.PI,
            aiOpts: {
              homePos: [ts.x, ts.y || 2.0, ts.z],
              patrol: ts.patrol,
              archetype: ts.archetype || 'tank',
            },
          });
          this.vehicles.push(dummy);
        }
        return;
      }

      if (this.mode === 'race') {
        const grid = this.map.def.spawnsRace || [
          [-87, -30, 0], [-77, -30, 0], [-87, -39, 0], [-77, -39, 0], [-87, -48, 0], [-77, -50, 0],
        ];
        // Place player on the rear grid slot so zero AI cars block the chase camera during countdown!
        const pSlot = grid[grid.length - 1];
        this.playerVehicle = this._createVehicleEntity({
          name: activeSlot.name || '我的赛车',
          team: 'blue',
          isPlayer: true,
          role: 'player',
          blocks: playerBlocks,
          spawnPos: [pSlot[0], 2.0, pSlot[1]],
          spawnYaw: pSlot[2] || 0,
        });
        this.vehicles.push(this.playerVehicle);

        const raceRoles = ['racer', 'maglev', 'racer', 'maglev', 'racer'];
        const raceColors = ['#ec4899', '#06b6d4', '#f59e0b', '#8b5cf6', '#10b981'];
        for (let i = 0; i < 5; i++) {
          const g = grid[i] || grid[0];
          const archKey = raceRoles[i % raceRoles.length];
          const arch = getArch(archKey);
          const bot = this._createVehicleEntity({
            name: RED_NAMES[i % RED_NAMES.length],
            team: 'ffa',
            isPlayer: false,
            role: 'racer',
            archetype: archKey,
            blocks: recolorBlueprintForTeam(arch.blocks, raceColors[i % raceColors.length]),
            spawnPos: [g[0], 2.0, g[1]],
            spawnYaw: g[2] || 0,
            aiOpts: { difficulty: 0.78 + (i % 3) * 0.08 },
          });
          this.vehicles.push(bot);
        }
        return;
      }

      if (this.mode === 'team') {
        const sb = this.map.def.spawnsBlue || [[-20, -60, 0], [0, -64, 0], [20, -60, 0], [-36, -54, 0]];
        const sr = this.map.def.spawnsRed || [[20, 60, Math.PI], [0, 64, Math.PI], [-20, 60, Math.PI], [36, 54, Math.PI]];

        // Player on Blue #0
        this.playerVehicle = this._createVehicleEntity({
          name: activeSlot.name || '我的战车',
          team: 'blue',
          isPlayer: true,
          role: 'player',
          blocks: playerBlocks,
          spawnPos: [sb[0][0], 2.2, sb[0][1]],
          spawnYaw: sb[0][2] || 0,
        });
        this.vehicles.push(this.playerVehicle);

        // 3 Diverse Blue Allies (multi-domain mix!)
        const blueMix = ['tank', 'maglev', 'heli'];
        for (let i = 0; i < 3; i++) {
          const sp = sb[(i + 1) % sb.length];
          const role = blueMix[i];
          const arch = getArch(role);
          const yOff = role === 'heli' ? 14 : 2.2;
          this.vehicles.push(this._createVehicleEntity({
            name: BLUE_NAMES[i % BLUE_NAMES.length],
            team: 'blue',
            isPlayer: false,
            role,
            archetype: role,
            blocks: recolorBlueprintForTeam(arch.blocks, '#3b82f6'),
            spawnPos: [sp[0], yOff, sp[1]],
            spawnYaw: sp[2] || 0,
            aiOpts: { difficulty: 0.80 },
          }));
        }

        // 4 Diverse Red Enemies (Tank, Maglev, Heli, Jet/Mech!)
        const redMix = ['tank', 'maglev', 'heli', 'jet'];
        for (let i = 0; i < 4; i++) {
          const sp = sr[i % sr.length];
          const role = redMix[i];
          const arch = getArch(role);
          const yOff = role === 'jet' ? 28 : (role === 'heli' ? 15 : 2.2);
          const bot = this._createVehicleEntity({
            name: RED_NAMES[i % RED_NAMES.length],
            team: 'red',
            isPlayer: false,
            role,
            archetype: role,
            blocks: recolorBlueprintForTeam(arch.blocks, '#e85d4a'),
            spawnPos: [sp[0], yOff, sp[1]],
            spawnYaw: sp[2] || Math.PI,
            aiOpts: { difficulty: 0.82 },
          });
          // Give spawned airborne jet initial cruising airspeed so it immediately soars!
          if (role === 'jet') {
            const yaw = sp[2] || Math.PI;
            bot.body.vel = [Math.sin(yaw) * 32, 0, Math.cos(yaw) * 32];
            bot.body.throttleState = 0.85;
          }
          this.vehicles.push(bot);
        }
        return;
      }

      // Deathmatch (8-vehicle FFA)
      const ffa = this.map.def.spawnsFFA || [
        [-60, -60], [60, 60], [-60, 60], [60, -60],
        [0, -66], [0, 66], [-66, 0], [66, 0],
      ];
      const p0 = ffa[0];
      const pYaw = Math.atan2(-p0[0], -p0[1]);
      this.playerVehicle = this._createVehicleEntity({
        name: activeSlot.name || '我的战车',
        team: 'ffa',
        isPlayer: true,
        role: 'player',
        blocks: playerBlocks,
        spawnPos: [p0[0], 2.2, p0[1]],
        spawnYaw: pYaw,
      });
      this.vehicles.push(this.playerVehicle);

      const ffaRoles = ['tank', 'maglev', 'heli', 'mech', 'jet', 'racer', 'tank'];
      const ffaColors = ['#e85d4a', '#06b6d4', '#10b981', '#eab308', '#f97316', '#ec4899', '#8b5cf6'];
      for (let i = 0; i < 7; i++) {
        const sp = ffa[(i + 1) % ffa.length];
        const role = ffaRoles[i];
        const arch = getArch(role);
        const yaw = Math.atan2(-sp[0], -sp[1]);
        const yOff = role === 'jet' ? 28 : (role === 'heli' ? 15 : 2.2);
        const bot = this._createVehicleEntity({
          name: RED_NAMES[i % RED_NAMES.length],
          team: 'ffa',
          isPlayer: false,
          role,
          archetype: role,
          blocks: recolorBlueprintForTeam(arch.blocks, ffaColors[i % ffaColors.length]),
          spawnPos: [sp[0], yOff, sp[1]],
          spawnYaw: yaw,
          aiOpts: { difficulty: 0.78 + (i % 3) * 0.06 },
        });
        if (role === 'jet') {
          bot.body.vel = [Math.sin(yaw) * 32, 0, Math.cos(yaw) * 32];
          bot.body.throttleState = 0.85;
        }
        this.vehicles.push(bot);
      }
    }

    _spawnInitialPickups() {
      if (this.mode === 'race') return;
      const types = ['repair', 'battery', 'coins'];
      const spots = [
        [0, 0], [-36, 0], [36, 0], [0, -40], [0, 40],
      ];
      for (let i = 0; i < spots.length; i++) {
        const sx = spots[i][0];
        const sz = spots[i][1];
        const gy = this.map.collider.getGroundHeightAt(sx, sz, 60);
        this.pickups.push({
          x: sx, y: gy + 1.4, z: sz,
          type: types[i % types.length],
          phase: i * 1.3,
          alive: true,
        });
      }
    }

    // =======================================================================
    // MAIN UPDATE LOOP
    // =======================================================================

    update(dt) {
      if (!this.active || this.paused) return;
      const safeDt = clamp(dt || 0.016, 0.001, 0.05);

      this.matchTime += safeDt;
      this.flipCooldown = Math.max(0, this.flipCooldown - safeDt);
      this.shake = Math.max(0, this.shake - safeDt * 2.8);
      this.damageVignette = Math.max(0, this.damageVignette - safeDt * 1.8);
      this.hitMarker = Math.max(0, this.hitMarker - safeDt * 3.8);

      // Drift ambient clouds
      if (this.map && this.map.clouds) {
        const lim = this.map.halfSize * 1.45;
        for (let i = 0; i < this.map.clouds.length; i++) {
          const cl = this.map.clouds[i];
          cl.x += cl.speed * safeDt;
          if (cl.x > lim) cl.x = -lim;
        }
      }

      // Decay crate hit flash
      if (this.map && this.map.crates) {
        for (let i = 0; i < this.map.crates.length; i++) {
          if (this.map.crates[i].flash > 0) {
            this.map.crates[i].flash = Math.max(0, this.map.crates[i].flash - safeDt * 5);
          }
        }
      }

      // Race 3-2-1-GO countdown (3.5s -> 0.5s displays 3, 2, 1; 0.5s -> 0 displays GO!)
      let raceFrozen = false;
      if (this.mode === 'race' && this.raceCountdown > 0) {
        this.raceCountdown = Math.max(0, this.raceCountdown - safeDt);
        const digit = Math.ceil(this.raceCountdown - 0.5);
        if (digit < this.lastCountdownDigit && digit >= 1 && digit <= 3) {
          this.lastCountdownDigit = digit;
          if (global.BC_AUDIO) global.BC_AUDIO.countdown(false);
        } else if (this.raceCountdown <= 0.5 && this.lastCountdownDigit > 0) {
          this.lastCountdownDigit = 0;
          this.raceStartTime = this.matchTime;
          if (global.BC_AUDIO) global.BC_AUDIO.countdown(true);
        }
        if (this.raceCountdown > 0.5) raceFrozen = true;
      }

      // Update camera first so player aimWorldPoint is crisp & frame-accurate
      this._updateCamera(safeDt);

      // Update every vehicle (input/AI -> physics -> weapons -> regen -> VFX)
      const worldContext = {
        mode: this.mode,
        map: this.map,
        vehicles: this.vehicles,
        time: this.matchTime,
        checkpoints: this.map.checkpoints,
      };

      for (let i = 0; i < this.vehicles.length; i++) {
        const v = this.vehicles[i];
        if (!v.alive) {
          v.respawnTimer -= safeDt;
          if (v.respawnTimer <= 0) {
            this._handleVehicleRespawn(v);
          }
          continue;
        }

        v.flash = Math.max(0, v.flash - safeDt * 4.5);

        let controlInput;
        let aimPt;
        let shouldFire = false;

        if (v.isPlayer) {
          controlInput = this._buildPlayerControlInput(v, raceFrozen);
          aimPt = this.aimWorldPoint;
          shouldFire = this.mouseDown && !raceFrozen;
        } else {
          if (raceFrozen) {
            controlInput = {
              throttle: 0, steer: 0, strafe: 0, vertical: 0, pitch: 0, roll: 0, yaw: 0,
              boost: false, brake: true, stabilize: true, flipUpright: false, aimDirWorld: null,
            };
            aimPt = [v.body.pos[0], v.body.pos[1] + 1, v.body.pos[2] + 20];
            shouldFire = false;
          } else {
            const res = global.BC_AI.updateAI(v.ai, v, worldContext, safeDt);
            controlInput = res.controlInput;
            aimPt = res.aimWorldPoint;
            shouldFire = res.shouldFire;
          }
        }

        v.isBoosting = Boolean(controlInput.boost && v.body.energy > 1 && !v.body.overheated);
        v.jetThrottleVis = v.body.controlProfile === 'plane'
          ? clamp(v.body.throttleState || 0, 0, 1)
          : clamp(Math.max(0, controlInput.throttle) * (v.isBoosting ? 1.0 : 0.45) + (v.isBoosting ? 0.55 : 0), 0, 1);

        // Step 6-DOF multi-modal rigid body physics!
        global.BC_PHYSICS.stepVehicle(v.body, controlInput, this.map.collider, safeDt);

        // Check boost pad audio & VFX feedback (physics force already applied inside stepVehicle!)
        const pad = this.map.collider.getBoostPadAt(v.body.pos);
        if (pad && this.matchTime - v.lastBoostSfx > 0.65) {
          v.lastBoostSfx = this.matchTime;
          if (v.isPlayer && global.BC_AUDIO) global.BC_AUDIO.boost(0.85);
          this._spawnBoostBurst(v.body.pos, [pad.dx, pad.dy, pad.dz]);
        }

        // Update 3D turrets & weapon firing
        this._updateVehicleWeapons(v, aimPt, shouldFire, safeDt);

        // Shield regeneration & repair_module auto-heal
        this._updateVehicleRegen(v, safeDt);

        // Emit jet exhaust smoke & maglev ground glow dust
        this._emitVehicleTrails(v, safeDt);

        // Rebuild damaged visuals immediately if blocks broke
        if (v.visualsDirty) {
          this._rebuildVehicleVisuals(v);
        }

        // Track player sandbox top speed
        if (v.isPlayer) {
          const kmh = (v.body.speedMs || 0) * 3.6;
          if (kmh > this.sandboxTopSpeedKmh) {
            this.sandboxTopSpeedKmh = kmh;
            if (this.save && this.save.stats && kmh > (this.save.stats.topSpeedKmh || 0)) {
              this.save.stats.topSpeedKmh = Math.round(kmh);
            }
          }
        }
      }

      // Vehicle-to-vehicle 3D rigid body collisions & bumper ramming!
      this._resolveAllVehicleCollisions();

      // Update projectiles, railgun beams, particles, voxel debris, floaters & pickups
      this._updateProjectiles(safeDt);
      this._updateBeams(safeDt);
      this._updateParticles(safeDt);
      this._updateDebris(safeDt);
      this._updateFloaters(safeDt);
      this._updatePickups(safeDt);

      // Mode-specific rules: sandbox skyRings, race checkpoints, match win/timer
      if (this.mode === 'sandbox') {
        this._updateSandboxRings(safeDt);
      } else if (this.mode === 'race') {
        this._updateRaceProgress();
      }
      this._checkMatchEnd();

      // Continuous procedural engine/rotor/jet/maglev audio
      this._updateEngineAudio();

      // Push standardized HUD telemetry snapshot
      this.hudTimer += safeDt;
      if (this.hudTimer >= 0.033) {
        this.hudTimer = 0;
        this._emitHud();
      }
    }

    _buildPlayerControlInput(v, frozen) {
      const k = this.keys;
      const profile = v.body.controlProfile || 'ground';
      const inp = {
        throttle: 0,
        steer: 0,
        strafe: 0,
        vertical: 0,
        pitch: 0,
        roll: 0,
        yaw: 0,
        boost: false,
        brake: false,
        stabilize: this.gyroAssist,
        flipUpright: false,
        aimDirWorld: null,
      };

      if (this.pendingFlipPulse) {
        inp.flipUpright = true;
        this.pendingFlipPulse = false;
      }

      if (frozen) {
        inp.brake = true;
        return inp;
      }

      if (k.KeyW || k.ArrowUp) inp.throttle += 1;
      if (k.KeyS || k.ArrowDown) inp.throttle -= 1;

      if (k.KeyA || k.ArrowLeft) {
        if (profile === 'plane') inp.roll -= 1; // bank left
        else inp.steer += 1; // turn left
      }
      if (k.KeyD || k.ArrowRight) {
        if (profile === 'plane') inp.roll += 1; // bank right
        else inp.steer -= 1; // turn right
      }

      if (k.KeyQ) {
        inp.strafe += 1;
        if (profile === 'heli' || profile === 'plane') inp.yaw += 1;
      }
      if (k.KeyE) {
        inp.strafe -= 1;
        if (profile === 'heli' || profile === 'plane') inp.yaw -= 1;
      }

      const spaceDown = Boolean(k.Space);
      const downKey = Boolean(k.ControlLeft || k.ControlRight || k.KeyC);

      if (profile === 'ground') {
        if (spaceDown) inp.brake = true;
      } else if (profile === 'plane') {
        if (spaceDown) inp.pitch += 1; // pull nose UP!
        if (downKey) inp.pitch -= 1;   // push nose DOWN!
        // Ground taxi steering on runway with A/D
        if (v.body.grounded) {
          if (k.KeyA || k.ArrowLeft) inp.steer += 1;
          if (k.KeyD || k.ArrowRight) inp.steer -= 1;
        }
        // Intuitive fly-by-wire mouse guidance when airborne & not manually rolling/pitching
        if (
          this.cameraMode !== 'orbit' &&
          !v.body.grounded &&
          Math.abs(inp.pitch) < 0.05 &&
          Math.abs(inp.roll) < 0.05 &&
          this.gyroAssist
        ) {
          inp.aimDirWorld = [this.camForward[0], this.camForward[1], this.camForward[2]];
        }
      } else {
        // hover / mech / heli
        if (spaceDown) inp.vertical += 1;
        if (downKey) inp.vertical -= 1;
        if (profile === 'heli' && this.cameraMode !== 'orbit' && Math.abs(inp.yaw) < 0.05 && Math.abs(inp.steer) < 0.05) {
          inp.aimDirWorld = [this.camForward[0], 0, this.camForward[2]];
        }
      }

      inp.boost = Boolean(k.ShiftLeft || k.ShiftRight);
      return inp;
    }

    // =======================================================================
    // CAMERA & CROSSHAIR RAYCAST AIMING
    // =======================================================================

    _updateCamera(dt) {
      const pv = this.playerVehicle;
      if (!pv) return;
      const body = pv.body;
      const Q = global.BC_MATH.Quat;
      const pos = body.pos;
      const fwd = Q.rotateVec3(body.quat, [0, 0, 1]);
      const up = Q.rotateVec3(body.quat, [0, 1, 0]);
      const vehYaw = Math.atan2(fwd[0], fwd[2]);

      // Gentle auto-align behind vehicle in race or when flying without pointer lock dragging
      if (this.cameraMode === 'chase' && !this.pointerLocked && !this.rightMouseDown) {
        const alignRate = (body.controlProfile === 'plane') ? 3.2 : (this.mode === 'race' ? 4.2 : 1.6);
        this.camYaw = lerpAngle(this.camYaw, vehYaw, clamp(dt * alignRate, 0, 1));
      }

      // Compute camera forward vector from (camYaw, camPitch)
      // +camPitch tilts view DOWN (-Y), -camPitch tilts view UP (+Y)
      const cp = Math.cos(this.camPitch);
      const sp = Math.sin(this.camPitch);
      const sy = Math.sin(this.camYaw);
      const cy = Math.cos(this.camYaw);
      this.camForward = [sy * cp, -sp, cy * cp];

      const shakeX = this.shake > 0 ? (Math.random() - 0.5) * this.shake * 0.55 : 0;
      const shakeY = this.shake > 0 ? (Math.random() - 0.5) * this.shake * 0.55 : 0;

      if (this.cameraMode === 'fps' && pv.alive) {
        // Cockpit first-person: sit just above core block
        const coreBk = body.blocks[body.coreIndex] || { x: 0, y: 1, z: 0 };
        const eyeW = global.BC_PHYSICS.localBlockToWorld(body, coreBk.x, coreBk.y + 1.05, coreBk.z + 0.35);
        this.camPos = [eyeW[0] + shakeX * 0.4, eyeW[1] + shakeY * 0.4, eyeW[2]];
        this.camTarget = [
          this.camPos[0] + this.camForward[0] * 40,
          this.camPos[1] + this.camForward[1] * 40,
          this.camPos[2] + this.camForward[2] * 40,
        ];
      } else {
        // Chase or Orbit camera with smooth spring + wall anti-clipping
        const pivot = [pos[0], pos[1] + 1.85, pos[2]];
        const dist = this.adsZoom ? Math.max(6.0, this.camDist * 0.62) : this.camDist;
        const desiredEye = [
          pivot[0] - this.camForward[0] * dist,
          pivot[1] - this.camForward[1] * dist + (this.cameraMode === 'chase' ? 2.1 : 1.2),
          pivot[2] - this.camForward[2] * dist,
        ];

        // Pull camera inside terrain/walls so view never clips underground or through skyscrapers
        const dVec = [desiredEye[0] - pivot[0], desiredEye[1] - pivot[1], desiredEye[2] - pivot[2]];
        const dLen = Math.hypot(dVec[0], dVec[1], dVec[2]) || 1;
        const hit = this.map.collider.raycast(pivot, [dVec[0] / dLen, dVec[1] / dLen, dVec[2] / dLen], dLen);
        let safeEye = desiredEye;
        if (hit && hit.t < dLen - 0.5) {
          const pull = Math.max(2.6, hit.t - 0.65);
          safeEye = [
            pivot[0] + (dVec[0] / dLen) * pull,
            pivot[1] + (dVec[1] / dLen) * pull,
            pivot[2] + (dVec[2] / dLen) * pull,
          ];
        }
        if (safeEye[1] < 0.85) safeEye[1] = 0.85;

        const smooth = clamp(dt * 14, 0, 1);
        this.camPos[0] = lerp(this.camPos[0], safeEye[0], smooth) + shakeX;
        this.camPos[1] = lerp(this.camPos[1], safeEye[1], smooth) + shakeY;
        this.camPos[2] = lerp(this.camPos[2], safeEye[2], smooth);

        this.camTarget = [
          pivot[0] + this.camForward[0] * 36,
          pivot[1] + this.camForward[1] * 36,
          pivot[2] + this.camForward[2] * 36,
        ];
      }

      // Compute exact 3D crosshair aimWorldPoint & infrared rocket lock-on candidate!
      const rayO = this.camPos;
      const rayD = this.camForward;
      let bestDist = 260;
      const wHit = this.map.collider.raycast(rayO, rayD, bestDist);
      if (wHit && wHit.t > 4.0) bestDist = wHit.t;

      let bestLock = null;
      let bestLockAngle = 0.14; // ~8 deg lock cone
      for (let i = 0; i < this.vehicles.length; i++) {
        const other = this.vehicles[i];
        if (!other.alive || other === pv) continue;
        if (this.mode === 'team' && other.team === pv.team) continue;

        const op = other.body.pos;
        const toX = op[0] - rayO[0], toY = op[1] - rayO[1], toZ = op[2] - rayO[2];
        const proj = toX * rayD[0] + toY * rayD[1] + toZ * rayD[2];
        if (proj < 5 || proj > 190) continue;

        const perpSq = (toX * toX + toY * toY + toZ * toZ) - proj * proj;
        const r = other.body.boundingRadius + 1.0;
        if (perpSq < r * r) {
          const hitB = global.BC_PHYSICS.raycastVehicleBlocks(other.body, rayO, rayD, bestDist);
          if (hitB && hitB.t < bestDist && hitB.t > 4.0) {
            bestDist = hitB.t;
          }
        }
        const ang = Math.atan2(Math.sqrt(Math.max(0, perpSq)), proj);
        if (ang < bestLockAngle && proj < 135) {
          bestLockAngle = ang;
          bestLock = other;
        }
      }

      this.lockedTarget = bestLock;
      this.aimWorldPoint = [
        rayO[0] + rayD[0] * bestDist,
        rayO[1] + rayD[1] * bestDist,
        rayO[2] + rayD[2] * bestDist,
      ];
      void up;
    }

    // =======================================================================
    // 9-WEAPON 3D TURRET AIMING, BALLISTICS, RECOIL & PER-BLOCK DESTRUCTION
    // =======================================================================

    _updateVehicleWeapons(v, aimWorldPoint, shouldFire, dt) {
      const body = v.body;
      const Q = global.BC_MATH.Quat;
      const aimLocal = global.BC_PHYSICS.worldToBlueprintLocal(body, aimWorldPoint);

      // Find nearest enemy target for homing rockets
      let homingTarget = v.isPlayer ? this.lockedTarget : null;
      if (!homingTarget && shouldFire) {
        let bestD = 125;
        for (let i = 0; i < this.vehicles.length; i++) {
          const o = this.vehicles[i];
          if (!o.alive || o === v) continue;
          if (this.mode === 'team' && o.team === v.team) continue;
          const d = Math.hypot(
            o.body.pos[0] - aimWorldPoint[0],
            o.body.pos[1] - aimWorldPoint[1],
            o.body.pos[2] - aimWorldPoint[2]
          );
          if (d < bestD) { bestD = d; homingTarget = o; }
        }
      }

      const heatScale = v.weapons.length > 2 ? (2.2 / v.weapons.length) : 1.0;

      for (let i = 0; i < v.weapons.length; i++) {
        const wObj = v.weapons[i];
        const bk = body.blocks[wObj.blockIndex];
        if (!bk || !bk.alive) continue;

        const wDef = wObj.def;
        wObj.cooldownTimer = Math.max(0, wObj.cooldownTimer - dt);
        wObj.recoil = Math.max(0, wObj.recoil - dt * 5.2);

        // v4.0 6-Way Turret Aiming: transform aim target into turret's dirQuat mount-local frame!
        const relVeh = [aimLocal[0] - bk.x, aimLocal[1] - bk.y, aimLocal[2] - bk.z];
        const relMount = Q.invRotateVec3(wObj.dirQuat, relVeh);
        const horiz = Math.hypot(relMount[0], relMount[2]);

        let wantYawMount = Math.atan2(relMount[0], relMount[2]);
        let wantElev;
        if (wObj.partId === 'mortar' && wObj.dir < 4) {
          const worldDx = aimWorldPoint[0] - body.pos[0];
          const worldDz = aimWorldPoint[2] - body.pos[2];
          const worldDy = aimWorldPoint[1] - body.pos[1];
          wantElev = solveBallisticElevation(Math.hypot(worldDx, worldDz), worldDy, wDef.speed || 48, wDef.gravity || 24, false);
        } else {
          wantElev = Math.atan2(relMount[1], Math.max(0.25, horiz));
          // Slight ballistic gravity compensation for horizontally mounted cannons
          if (wObj.dir < 4 && wDef.gravity > 3 && horiz > 12) {
            const tFlight = clamp(horiz / Math.max(30, wDef.speed || 78), 0, 1.5);
            wantElev += Math.atan2(0.5 * wDef.gravity * tFlight * tFlight, horiz);
          }
        }

        if (wDef.turretType === 'fixed') {
          wantYawMount = clamp(wantYawMount, -0.14, 0.14);
        } else if (wDef.turretType === 'limited') {
          wantYawMount = clamp(wantYawMount, -0.88, 0.88);
        }
        wantElev = clamp(wantElev, wDef.pitchMin !== undefined ? wDef.pitchMin : -0.25, wDef.pitchMax !== undefined ? wDef.pitchMax : 0.72);

        // Smooth turret slewing inside mount-local frame
        const turnSpeed = (wObj.partId === 'mg' || wObj.partId === 'minigun') ? 10.5 : 6.2;
        const yawDiff = normAngle(wantYawMount - wObj.yawMount);
        wObj.yawMount = normAngle(wObj.yawMount + clamp(yawDiff, -turnSpeed * dt, turnSpeed * dt));
        wObj.elevation += clamp(wantElev - wObj.elevation, -turnSpeed * dt, turnSpeed * dt);

        // Publish to animState (mount-relative yawLocal & pitchLocal = -elevation)
        v.turretStates[wObj.blockIndex] = {
          yawLocal: wObj.yawMount,
          pitchLocal: -wObj.elevation,
          recoil: wObj.recoil,
        };

        // Handle twin_cannon burst follow-up shot
        if (wObj.burstRemain > 0) {
          wObj.burstTimer -= dt;
          if (wObj.burstTimer <= 0) {
            wObj.burstRemain--;
            wObj.burstTimer = 0.09;
            this._fireWeaponShot(v, wObj, bk, homingTarget, heatScale * 0.45);
          }
        }

        // Trigger new shot!
        if (shouldFire && wObj.cooldownTimer <= 0 && !body.overheated) {
          if (Math.abs(yawDiff) < 0.75 || wDef.turretType === 'fixed') {
            wObj.cooldownTimer = wDef.cooldown || 0.5;
            this._fireWeaponShot(v, wObj, bk, homingTarget, heatScale);
            if ((wDef.burstCount || 1) > 1) {
              wObj.burstRemain = (wDef.burstCount || 1) - 1;
              wObj.burstTimer = 0.09;
            }
          }
        }
      }
    }

    _fireWeaponShot(v, wObj, bk, homingTarget, heatScale) {
      const body = v.body;
      const Q = global.BC_MATH.Quat;
      const wDef = wObj.def;

      // Exact 6-way world muzzle position & barrel direction in dirQuat mount frame
      const qDir = wObj.dirQuat || [0, 0, 0, 1];
      const qYawLocal = Q.mul(qDir, Q.fromAxisAngle([0, 1, 0], wObj.yawMount));
      const pOff = Q.rotateVec3(qYawLocal, wObj.pivotOffset);
      const qBarrelLocal = Q.mul(qDir, Q.fromEuler(wObj.yawMount, -wObj.elevation, 0));

      // Alternate left/right twin barrels on twin_cannon!
      const baseMuzzle = wObj.muzzleOffset || [0, 0.05, 1.05];
      let lateralShift = 0;
      if (wObj.partId === 'twin_cannon') {
        wObj.barrelToggle = 1 - wObj.barrelToggle;
        lateralShift = wObj.barrelToggle ? 0.16 : -0.16;
      }
      const mOff = Q.rotateVec3(qBarrelLocal, [baseMuzzle[0] + lateralShift, baseMuzzle[1], baseMuzzle[2]]);
      const muzzleWorld = global.BC_PHYSICS.localBlockToWorld(
        body,
        bk.x + pOff[0] + mOff[0],
        bk.y + pOff[1] + mOff[1],
        bk.z + pOff[2] + mOff[2]
      );

      // Apply organic spread around 6-way barrel axis
      const spread = wDef.spread || 0.01;
      const spX = (Math.random() - 0.5) * 2 * spread;
      const spY = (Math.random() - 0.5) * 2 * spread;
      const localDir = Q.rotateVec3(qBarrelLocal, [spX, spY, 1.0]);
      const dLen = Math.hypot(localDir[0], localDir[1], localDir[2]) || 1;
      const fireDirW = Q.rotateVec3(body.quat, [localDir[0] / dLen, localDir[1] / dLen, localDir[2] / dLen]);

      // Damage scales with upgrade level for player (never affects mass!)
      const mult = v.saveForLvl ? global.BC_DATA.getPartMultiplier(v.saveForLvl, wObj.partId) : 1.0;
      const damage = (wDef.damage || 20) * mult;
      const speed = wDef.speed || 85;
      const damageType = wObj.partId === 'flamer'
        ? 'fire'
        : (wObj.partId === 'plasma' || wObj.partId === 'sniper'
          ? 'energy'
          : (wDef.splash >= 3 ? 'blast' : 'kinetic'));

      const pellets = wDef.pellets || 1;
      for (let p = 0; p < pellets; p++) {
        const vx = fireDirW[0] * speed + body.vel[0] * 0.25;
        const vy = fireDirW[1] * speed + body.vel[1] * 0.25;
        const vz = fireDirW[2] * speed + body.vel[2] * 0.25;
        const life = (wDef.range || 100) / Math.max(15, speed) * 1.18;

        this.projectiles.push({
          owner: v,
          weaponId: wObj.partId,
          pos: [muzzleWorld[0], muzzleWorld[1], muzzleWorld[2]],
          prevPos: [muzzleWorld[0], muzzleWorld[1], muzzleWorld[2]],
          vel: [vx, vy, vz],
          speed,
          gravity: wDef.gravity || 0,
          damage,
          damageType,
          splash: wDef.splash || 0,
          shieldMult: wDef.shieldMult || 1.0,
          homing: Boolean(wDef.homing),
          homingTarget: wDef.homing ? homingTarget : null,
          color: hexToRgb(wDef.color || '#fde047'),
          radius: wObj.partId === 'mortar' ? 0.34 : (wObj.partId === 'flamer' ? 0.36 : (wObj.partId === 'plasma' ? 0.28 : 0.19)),
          life,
          maxLife: life,
          trailTimer: 0,
        });
      }

      // Inject REAL physical recoil impulse at the muzzle! (rocks tanks & heavy cannons!)
      const recoilMag = wDef.recoil || 0;
      if (recoilMag > 0.1) {
        global.BC_PHYSICS.applyWorldImpulseAtPoint(
          body,
          [-fireDirW[0] * recoilMag, -fireDirW[1] * recoilMag, -fireDirW[2] * recoilMag],
          muzzleWorld
        );
      }

      // Visual recoil kick & weapon heat
      wObj.recoil = 1.0;
      body.heat = Math.min(body.heatMax, body.heat + (wDef.heat || 5) * heatScale);
      if (body.heat >= body.heatMax) {
        body.overheated = true;
      }

      if (v.isPlayer) {
        this.playerStats.shots++;
        if (recoilMag >= 20) this.shake = Math.min(0.65, this.shake + recoilMag * 0.008);
      }

      // Muzzle flash particle & sniper electromagnetic beam tracer
      const flashCol = hexToRgb(wDef.color || '#fde047');
      this.particles.push({
        x: muzzleWorld[0], y: muzzleWorld[1], z: muzzleWorld[2],
        vx: fireDirW[0] * 4, vy: fireDirW[1] * 4, vz: fireDirW[2] * 4,
        size: wObj.partId === 'flamer' ? 0.48 : (recoilMag > 20 ? 0.78 : 0.36),
        grow: 1.8,
        life: 0.08, maxLife: 0.08,
        color: flashCol,
        unlit: true,
        isSphere: true,
        gravity: 0,
      });

      // Audio with 3D distance attenuation
      if (global.BC_AUDIO) {
        let gain = 1.0;
        if (!v.isPlayer && this.playerVehicle) {
          const d = Math.hypot(
            muzzleWorld[0] - this.playerVehicle.body.pos[0],
            muzzleWorld[1] - this.playerVehicle.body.pos[1],
            muzzleWorld[2] - this.playerVehicle.body.pos[2]
          );
          gain = clamp(1.0 - d / 115, 0, 0.55);
        }
        if (gain > 0.04) global.BC_AUDIO.fire(wObj.partId, gain);
      }
    }

    _updateProjectiles(dt) {
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i];
        p.life -= dt;
        if (p.life <= 0) {
          if (p.splash > 0 && p.weaponId !== 'flamer') {
            this._detonateSplash(p.pos, p);
          }
          this.projectiles.splice(i, 1);
          continue;
        }

        p.prevPos[0] = p.pos[0];
        p.prevPos[1] = p.pos[1];
        p.prevPos[2] = p.pos[2];

        // Infrared homing steering for rocket_pod
        if (p.homing && p.homingTarget && p.homingTarget.alive) {
          const tp = p.homingTarget.body.pos;
          const dx = tp[0] - p.pos[0], dy = tp[1] + 0.8 - p.pos[1], dz = tp[2] - p.pos[2];
          const dl = Math.hypot(dx, dy, dz) || 1;
          const curLen = Math.hypot(p.vel[0], p.vel[1], p.vel[2]) || p.speed;
          const turn = clamp(dt * 4.8, 0, 1);
          const nx = lerp(p.vel[0] / curLen, dx / dl, turn);
          const ny = lerp(p.vel[1] / curLen, dy / dl, turn);
          const nz = lerp(p.vel[2] / curLen, dz / dl, turn);
          const nl = Math.hypot(nx, ny, nz) || 1;
          p.vel[0] = (nx / nl) * p.speed;
          p.vel[1] = (ny / nl) * p.speed;
          p.vel[2] = (nz / nl) * p.speed;
        } else {
          p.vel[1] -= p.gravity * dt;
        }

        const stepX = p.vel[0] * dt;
        const stepY = p.vel[1] * dt;
        const stepZ = p.vel[2] * dt;
        const stepLen = Math.hypot(stepX, stepY, stepZ);
        if (stepLen < 1e-6) continue;
        const dir = [stepX / stepLen, stepY / stepLen, stepZ / stepLen];

        // Emit trails for rockets, mortars, plasma & flames
        p.trailTimer -= dt;
        if (p.trailTimer <= 0) {
          if (p.weaponId === 'rocket_pod' || p.weaponId === 'mortar') {
            p.trailTimer = 0.025;
            this.particles.push({
              x: p.pos[0], y: p.pos[1], z: p.pos[2],
              vx: (Math.random() - 0.5) * 1.4, vy: 0.8, vz: (Math.random() - 0.5) * 1.4,
              size: p.weaponId === 'mortar' ? 0.36 : 0.28, grow: 1.5,
              life: 0.32, maxLife: 0.32,
              color: p.weaponId === 'rocket_pod' ? [0.95, 0.82, 0.68] : [0.45, 0.48, 0.54],
              unlit: false, isSphere: true, gravity: -0.5,
            });
          } else if (p.weaponId === 'sniper') {
            p.trailTimer = 0.02;
            this.beams.push({
              p0: [p.prevPos[0], p.prevPos[1], p.prevPos[2]],
              p1: [p.pos[0] + stepX, p.pos[1] + stepY, p.pos[2] + stepZ],
              color: [0.16, 0.88, 1.0],
              life: 0.14, maxLife: 0.14,
            });
          }
        }

        // Swept collision check against map & crates
        let hitT = stepLen + 0.05;
        let hitKind = null;
        let hitPoint = null;
        let hitVehicle = null;
        let hitBlockIndex = -1;
        let hitCrateId = null;

        const wHit = this.map.collider.raycast(p.prevPos, dir, stepLen + 0.05);
        if (wHit && wHit.t <= hitT) {
          hitT = wHit.t;
          hitKind = wHit.surfaceType === 'crate' ? 'crate' : 'world';
          hitPoint = wHit.point;
          hitCrateId = wHit.crateId;
        }

        // Swept exact per-block raycast against all enemy/target vehicles!
        for (let vi = 0; vi < this.vehicles.length; vi++) {
          const other = this.vehicles[vi];
          if (!other.alive || other === p.owner) continue;
          if (this.mode === 'team' && p.owner && other.team === p.owner.team) continue;

          // Quick broadphase sphere reject
          const op = other.body.pos;
          const relX = op[0] - p.prevPos[0], relY = op[1] - p.prevPos[1], relZ = op[2] - p.prevPos[2];
          const maxR = other.body.boundingRadius + stepLen + 1.4;
          if (relX * relX + relY * relY + relZ * relZ > maxR * maxR) continue;

          const bHit = global.BC_PHYSICS.raycastVehicleBlocks(other.body, p.prevPos, dir, hitT + 0.25);
          if (bHit && bHit.hit && bHit.t <= hitT + 0.25) {
            hitT = bHit.t;
            hitKind = 'vehicle';
            hitPoint = bHit.point;
            hitVehicle = other;
            hitBlockIndex = bHit.blockIndex;
          }
        }

        if (hitKind) {
          if (hitKind === 'vehicle' && hitVehicle) {
            this._applyDirectProjectileHit(hitVehicle, hitBlockIndex, hitPoint, dir, p);
          } else if (hitKind === 'crate' && hitCrateId) {
            this._damageCrate(hitCrateId, p.damage, hitPoint);
          }
          if (p.splash > 0) {
            this._detonateSplash(hitPoint, p, hitVehicle);
          } else {
            this._spawnImpactSparks(hitPoint, p.color, 6);
          }
          this.projectiles.splice(i, 1);
        } else {
          p.pos[0] += stepX;
          p.pos[1] += stepY;
          p.pos[2] += stepZ;
        }
      }
    }

    _applyDirectProjectileHit(target, blockIndex, hitPoint, dir, proj) {
      let remainingDmg = proj.damage;
      let totalShown = 0;

      // Energy shield absorption (plasma shreds shields 1.6x!)
      if (target.shield > 0) {
        const shieldDmg = remainingDmg * (proj.shieldMult || 1.0);
        const absorbed = Math.min(target.shield, shieldDmg);
        target.shield -= absorbed;
        totalShown += absorbed;
        remainingDmg = Math.max(0, remainingDmg - absorbed / Math.max(0.1, proj.shieldMult || 1.0));
        this._spawnImpactSparks(hitPoint, [0.20, 0.88, 1.0], 8);
      }

      let coreDestroyed = false;
      if (remainingDmg > 0.2) {
        const res = global.BC_PHYSICS.damageVehicleBlock(target.body, blockIndex, remainingDmg, proj.damageType);
        totalShown += res.totalDamageDealt || remainingDmg;
        if (res.destroyedBlocks && res.destroyedBlocks.length > 0) {
          target.visualsDirty = true;
          this._spawnDestroyedBlockDebris(res.destroyedBlocks, hitPoint, proj.splash > 2 ? 12 : 6);
          if (global.BC_AUDIO) global.BC_AUDIO.blockBreak(target.isPlayer || (proj.owner && proj.owner.isPlayer) ? 0.85 : 0.35);
        }
        if (res.coreDestroyed) coreDestroyed = true;
      }

      // Impact knockback impulse at hit block point
      const knock = clamp(proj.damage * 0.22, 2, 26);
      global.BC_PHYSICS.applyWorldImpulseAtPoint(
        target.body,
        [dir[0] * knock, dir[1] * knock + 1.2, dir[2] * knock],
        hitPoint
      );

      this._onVehicleDamaged(target, proj.owner, totalShown, hitPoint, coreDestroyed);
    }

    _detonateSplash(center, proj, excludeDirectVehicle) {
      const radius = proj.splash;
      const isFire = proj.weaponId === 'flamer';

      // Explosion fireball + smoke + radial sparks
      if (!isFire) {
        this.particles.push({
          x: center[0], y: center[1], z: center[2],
          vx: 0, vy: 0.6, vz: 0,
          size: radius * 0.42, grow: radius * 1.4,
          life: 0.28, maxLife: 0.28,
          color: proj.weaponId === 'plasma' ? [0.25, 0.88, 1.0] : [1.0, 0.56, 0.14],
          unlit: true, isSphere: true, gravity: 0,
        });
        this._spawnImpactSparks(center, [1.0, 0.78, 0.28], Math.min(18, Math.round(radius * 3)));
        for (let s = 0; s < 5; s++) {
          this.particles.push({
            x: center[0] + (Math.random() - 0.5) * radius * 0.4,
            y: center[1] + 0.3,
            z: center[2] + (Math.random() - 0.5) * radius * 0.4,
            vx: (Math.random() - 0.5) * 4,
            vy: 3.5 + Math.random() * 4,
            vz: (Math.random() - 0.5) * 4,
            size: 0.65 + Math.random() * 0.5, grow: 2.2,
            life: 0.75, maxLife: 0.75,
            color: [0.24, 0.26, 0.30],
            unlit: false, isSphere: true, gravity: -1.5,
          });
        }
        if (global.BC_AUDIO) {
          let gain = 0.85;
          if (this.playerVehicle) {
            const d = Math.hypot(
              center[0] - this.playerVehicle.body.pos[0],
              center[1] - this.playerVehicle.body.pos[1],
              center[2] - this.playerVehicle.body.pos[2]
            );
            gain = clamp(1.0 - d / 120, 0.08, 0.95);
            if (d < radius * 2.5) this.shake = Math.min(0.95, this.shake + 0.42 * (1 - d / (radius * 2.5)));
          }
          global.BC_AUDIO.explosion(gain);
        }
      }

      // Splash damage to nearby destructible crates
      for (let ci = 0; ci < this.map.crates.length; ci++) {
        const c = this.map.crates[ci];
        if (!c.alive) continue;
        const d = Math.hypot(c.x - center[0], c.y - center[1], c.z - center[2]);
        if (d < radius + 1.4) {
          this._damageCrate(c.id, proj.damage * (1 - d / (radius + 2.0)), [c.x, c.y, c.z]);
        }
      }

      // Splash damage & shockwave to nearby vehicles
      for (let vi = 0; vi < this.vehicles.length; vi++) {
        const v = this.vehicles[vi];
        if (!v.alive) continue;
        if (this.mode === 'team' && proj.owner && v.team === proj.owner.team && v !== proj.owner) continue;
        if (v === proj.owner && !isFire) continue;

        const dCenter = Math.hypot(
          v.body.pos[0] - center[0],
          v.body.pos[1] - center[1],
          v.body.pos[2] - center[2]
        );
        if (dCenter > radius + v.body.boundingRadius + 0.8) continue;

        // Collect up to 4 closest alive blocks within blast radius
        const hits = [];
        for (let bi = 0; bi < v.body.blocks.length; bi++) {
          const bk = v.body.blocks[bi];
          if (!bk.alive) continue;
          const bw = global.BC_PHYSICS.localBlockToWorld(v.body, bk.x, bk.y, bk.z);
          const db = Math.hypot(bw[0] - center[0], bw[1] - center[1], bw[2] - center[2]);
          if (db <= radius + 0.85) {
            hits.push({ bi, db, bw });
          }
        }
        if (hits.length === 0) continue;
        hits.sort((a, b) => a.db - b.db);

        const maxHits = isFire ? 2 : 4;
        const splashScale = (v === excludeDirectVehicle) ? 0.35 : 0.72;
        let totalBlastDmg = 0;
        let coreDestroyed = false;

        for (let k = 0; k < Math.min(maxHits, hits.length); k++) {
          const h = hits[k];
          if (!v.body.blocks[h.bi].alive) continue;
          const falloff = clamp(1 - h.db / (radius + 1.0), 0.2, 1.0);
          let dmg = proj.damage * splashScale * falloff / Math.max(1, Math.min(maxHits, hits.length) * 0.55);

          if (v.shield > 0) {
            const abs = Math.min(v.shield, dmg * (proj.shieldMult || 1.0));
            v.shield -= abs;
            totalBlastDmg += abs;
            dmg = Math.max(0, dmg - abs / Math.max(0.1, proj.shieldMult || 1.0));
          }
          if (dmg > 0.2) {
            const res = global.BC_PHYSICS.damageVehicleBlock(v.body, h.bi, dmg, isFire ? 'fire' : 'blast');
            totalBlastDmg += res.totalDamageDealt || dmg;
            if (res.destroyedBlocks && res.destroyedBlocks.length > 0) {
              v.visualsDirty = true;
              this._spawnDestroyedBlockDebris(res.destroyedBlocks, center, isFire ? 4 : 14);
            }
            if (res.coreDestroyed) {
              coreDestroyed = true;
              break;
            }
          }
        }

        // Shockwave push impulse
        if (!isFire && dCenter > 0.05) {
          const imp = clamp(proj.damage * 0.45 * (1 - dCenter / (radius + v.body.boundingRadius + 1.5)), 4, 52);
          global.BC_PHYSICS.applyWorldImpulseAtPoint(
            v.body,
            [
              ((v.body.pos[0] - center[0]) / dCenter) * imp,
              imp * 0.45,
              ((v.body.pos[2] - center[2]) / dCenter) * imp,
            ],
            hits[0].bw
          );
        }

        if (totalBlastDmg > 0.5 || coreDestroyed) {
          this._onVehicleDamaged(v, proj.owner, totalBlastDmg, hits[0].bw, coreDestroyed);
        }
      }
    }

    _onVehicleDamaged(target, attacker, dmgAmount, hitPoint, coreDestroyed) {
      target.flash = 1.0;
      target.lastDamagedTime = this.matchTime;
      if (attacker && attacker !== target) {
        target.lastAttackerId = attacker.id;
        target.lastAttackerTime = this.matchTime;
      }

      // Sync HP count right away
      let hp = 0;
      let aliveBlocks = 0;
      for (let i = 0; i < target.body.blocks.length; i++) {
        const bk = target.body.blocks[i];
        if (bk.alive) {
          aliveBlocks++;
          hp += Math.max(0, bk.hp || 0);
        }
      }
      target.hp = hp;
      target.aliveBlocks = aliveBlocks;

      if (target.isPlayer) {
        this.damageVignette = Math.min(0.9, this.damageVignette + clamp(dmgAmount / 95, 0.15, 0.55));
        this.shake = Math.min(0.85, this.shake + clamp(dmgAmount / 130, 0.08, 0.45));
      }

      if (attacker && attacker.isPlayer && target !== attacker) {
        this.playerStats.hits++;
        this.playerStats.damage += dmgAmount;
        this.hitMarker = 1.0;
        this.hitMarkerKill = Boolean(coreDestroyed);
        if (global.BC_AUDIO) global.BC_AUDIO.hit(Boolean(coreDestroyed));
        if (dmgAmount >= 5) {
          this.floaters.push({
            x: hitPoint[0], y: hitPoint[1] + 1.0, z: hitPoint[2],
            vy: 3.2,
            text: `-${Math.round(dmgAmount)}`,
            color: coreDestroyed ? '#ef4444' : (target.shield > 0 ? '#38bdf8' : '#fde047'),
            life: 0.9, maxLife: 0.9,
          });
        }
      }

      if (coreDestroyed || aliveBlocks <= 0) {
        this._destroyVehicle(target, attacker);
      }
    }

    _destroyVehicle(target, attacker) {
      if (!target.alive) return;
      target.alive = false;
      target.deaths++;
      target.hp = 0;
      target.shield = 0;
      target.respawnTimer = this.mode === 'race' ? 2.0 : (target.team === 'target' ? 6.0 : 3.5);

      // Shatter all remaining blocks into spectacular tumbling 3D voxel debris!
      const pos = target.body.pos;
      const remains = [];
      for (let i = 0; i < target.body.blocks.length; i++) {
        const bk = target.body.blocks[i];
        if (bk.alive) {
          const wp = global.BC_PHYSICS.localBlockToWorld(target.body, bk.x, bk.y, bk.z);
          remains.push({ blockIndex: i, block: bk, worldPos: wp, worldVel: [target.body.vel[0], target.body.vel[1], target.body.vel[2]] });
          bk.alive = false;
        }
      }
      this._spawnDestroyedBlockDebris(remains, pos, 18);

      // Big explosion fireball
      this.particles.push({
        x: pos[0], y: pos[1] + 0.5, z: pos[2],
        vx: 0, vy: 1.5, vz: 0,
        size: 1.6, grow: 9.0,
        life: 0.48, maxLife: 0.48,
        color: [1.0, 0.52, 0.12],
        unlit: true, isSphere: true, gravity: 0,
      });
      this._spawnImpactSparks(pos, [1.0, 0.85, 0.3], 22);
      if (global.BC_AUDIO) global.BC_AUDIO.explosion(1.0);

      // Score & progression updates
      const killer = (attacker && attacker !== target) ? attacker : null;
      if (target.team === 'target') {
        this.sandboxTargetsDestroyed++;
        if (this.save) {
          global.BC_DATA.recordMissionProgress(this.save, 'targets', 1);
          if (this.sandboxCoinsEarned < 300) {
            const reward = Math.min(20, 300 - this.sandboxCoinsEarned);
            this.sandboxCoinsEarned += reward;
            this.save.coins += reward;
            global.BC_DATA.persistSave(this.save);
            if (this.cb.onToast) this.cb.onToast(`击毁靶车！+${reward} 金币`);
          } else if (this.cb.onToast) {
            this.cb.onToast(`击毁靶车！累计 ${this.sandboxTargetsDestroyed} 台`);
          }
        }
        return;
      }

      if (killer) {
        killer.kills++;
        if (killer.isPlayer) {
          this.playerStats.kills++;
          if (this.save) {
            global.BC_DATA.recordMissionProgress(this.save, 'kills', 1);
          }
        }
        if (this.mode === 'team') {
          if (killer.team === 'blue') this.scoreBlue++;
          else if (killer.team === 'red') this.scoreRed++;
        } else if (this.mode === 'deathmatch') {
          this._recomputeDMScore();
        }
        this._pushKillFeed(`${killer.name} 击毁 ${target.name}`, killer.team === 'blue' || killer.isPlayer);
      } else {
        this._pushKillFeed(`${target.name} 解体损毁`, false);
      }
    }

    _recomputeDMScore() {
      let bestAiKills = 0;
      for (let i = 0; i < this.vehicles.length; i++) {
        const v = this.vehicles[i];
        if (!v.isPlayer && v.kills > bestAiKills) bestAiKills = v.kills;
      }
      this.scoreBlue = this.playerVehicle ? this.playerVehicle.kills : 0;
      this.scoreRed = bestAiKills;
    }

    _handleVehicleRespawn(v) {
      if (this.mode === 'race' && this.map.checkpoints.length > 0) {
        const cps = this.map.checkpoints;
        const lastIdx = (v.raceCp - 1 + cps.length) % cps.length;
        const cp = cps[lastIdx];
        this._respawnVehicleAt(v, [cp.x, (cp.y || 0) + 2.2, cp.z], cp.yaw);
        return;
      }

      let sp = v.spawnPos;
      let yaw = v.spawnYaw;
      if (this.mode === 'team') {
        const arr = v.team === 'blue' ? this.map.def.spawnsBlue : this.map.def.spawnsRed;
        if (arr && arr.length > 0) {
          const pick = arr[Math.floor(Math.random() * arr.length)];
          const yOff = v.role === 'jet' ? 28 : (v.role === 'heli' ? 15 : 2.2);
          sp = [pick[0], yOff, pick[1]];
          yaw = pick[2] || 0;
        }
      } else if (this.mode === 'deathmatch') {
        const arr = this.map.def.spawnsFFA;
        if (arr && arr.length > 0) {
          const pick = arr[Math.floor(Math.random() * arr.length)];
          const yOff = v.role === 'jet' ? 28 : (v.role === 'heli' ? 15 : 2.2);
          sp = [pick[0], yOff, pick[1]];
          yaw = Math.atan2(-pick[0], -pick[1]);
        }
      }

      this._respawnVehicleAt(v, sp, yaw);
      if (v.role === 'jet') {
        v.body.vel = [Math.sin(yaw) * 32, 0, Math.cos(yaw) * 32];
        v.body.throttleState = 0.85;
      }
    }

    _resolveAllVehicleCollisions() {
      const n = this.vehicles.length;
      for (let i = 0; i < n; i++) {
        const a = this.vehicles[i];
        if (!a.alive) continue;
        for (let j = i + 1; j < n; j++) {
          const b = this.vehicles[j];
          if (!b.alive) continue;

          const col = global.BC_PHYSICS.resolveVehiclePairCollision(a.body, b.body);
          if (!col || !col.collided || col.impactSpeed < 5.5) continue;

          const intensity = clamp(col.impactSpeed / 28, 0.15, 1.0);
          if ((a.isPlayer || b.isPlayer) && global.BC_AUDIO) {
            global.BC_AUDIO.collision(intensity);
            this.shake = Math.min(0.65, this.shake + intensity * 0.35);
          }
          this._spawnImpactSparks(col.contactPoint, [1.0, 0.84, 0.4], 7);

          // High-speed ramming damage (bumper gives +80% ram bonus!)
          if (col.impactSpeed > 10.5 && this.mode !== 'race') {
            const sameTeam = (this.mode === 'team' && a.team === b.team);
            if (!sameTeam) {
              const baseDmg = (col.impactSpeed - 9.0) * 3.2;
              const dmgToB = baseDmg * (col.ramFactorA || 1.0);
              const dmgToA = baseDmg * (col.ramFactorB || 1.0);
              const bIdxB = this._findClosestAliveBlock(b.body, col.contactPoint);
              const bIdxA = this._findClosestAliveBlock(a.body, col.contactPoint);

              if (bIdxB >= 0 && dmgToB > 4) {
                const resB = global.BC_PHYSICS.damageVehicleBlock(b.body, bIdxB, dmgToB, 'ram');
                if (resB.destroyedBlocks.length > 0) {
                  b.visualsDirty = true;
                  this._spawnDestroyedBlockDebris(resB.destroyedBlocks, col.contactPoint, 8);
                }
                this._onVehicleDamaged(b, a, resB.totalDamageDealt || dmgToB, col.contactPoint, resB.coreDestroyed);
              }
              if (bIdxA >= 0 && dmgToA > 4 && a.alive) {
                const resA = global.BC_PHYSICS.damageVehicleBlock(a.body, bIdxA, dmgToA, 'ram');
                if (resA.destroyedBlocks.length > 0) {
                  a.visualsDirty = true;
                  this._spawnDestroyedBlockDebris(resA.destroyedBlocks, col.contactPoint, 8);
                }
                this._onVehicleDamaged(a, b, resA.totalDamageDealt || dmgToA, col.contactPoint, resA.coreDestroyed);
              }
            }
          }
        }
      }
    }

    _findClosestAliveBlock(body, worldPt) {
      let bestIdx = -1;
      let bestDistSq = Infinity;
      for (let i = 0; i < body.blocks.length; i++) {
        const bk = body.blocks[i];
        if (!bk.alive) continue;
        const wp = global.BC_PHYSICS.localBlockToWorld(body, bk.x, bk.y, bk.z);
        const dx = wp[0] - worldPt[0], dy = wp[1] - worldPt[1], dz = wp[2] - worldPt[2];
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestIdx = i;
        }
      }
      return bestIdx;
    }

    _damageCrate(crateId, dmg, hitPos) {
      for (let i = 0; i < this.map.crates.length; i++) {
        const c = this.map.crates[i];
        if (c.id !== crateId || !c.alive) continue;
        c.hp -= dmg;
        c.flash = 1.0;
        if (c.hp <= 0) {
          c.alive = false;
          const col = hexToRgb(c.color || '#d97706');
          for (let k = 0; k < 6; k++) {
            this.debris.push({
              pos: [c.x + (Math.random() - 0.5) * 1.2, c.y + (Math.random() - 0.5) * 1.0, c.z + (Math.random() - 0.5) * 1.2],
              vel: [(Math.random() - 0.5) * 12, 4 + Math.random() * 8, (Math.random() - 0.5) * 12],
              quat: [0, 0, 0, 1],
              angVel: [(Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10],
              size: 0.65,
              color: col,
              life: 3.2, maxLife: 3.2,
            });
          }
          if (global.BC_AUDIO) global.BC_AUDIO.blockBreak(0.7);
          // 35% chance to drop a supply pickup from shattered crate
          if (Math.random() < 0.35 && this.pickups.length < 10) {
            const types = ['repair', 'battery', 'coins'];
            this.pickups.push({
              x: c.x, y: Math.max(1.2, c.y), z: c.z,
              type: types[Math.floor(Math.random() * types.length)],
              phase: Math.random() * 6,
              alive: true,
            });
          }
        } else {
          this._spawnImpactSparks(hitPos, hexToRgb(c.color || '#d97706'), 4);
        }
        break;
      }
    }

    _updateVehicleRegen(v, dt) {
      const sinceDmg = this.matchTime - v.lastDamagedTime;
      if (v.shieldMax > 0 && v.shield < v.shieldMax && sinceDmg >= v.shieldDelay) {
        v.shield = Math.min(v.shieldMax, v.shield + v.shieldRegen * dt);
      }
      if (v.repairRate > 0 && sinceDmg >= v.repairDelay) {
        let healed = false;
        let budget = v.repairRate * dt;
        for (let i = 0; i < v.body.blocks.length && budget > 0; i++) {
          const bk = v.body.blocks[i];
          if (!bk.alive || bk.hp >= bk.maxHp) continue;
          const add = Math.min(bk.maxHp - bk.hp, budget);
          bk.hp += add;
          budget -= add;
          healed = true;
        }
        if (healed) {
          let hp = 0;
          for (let i = 0; i < v.body.blocks.length; i++) {
            if (v.body.blocks[i].alive) hp += v.body.blocks[i].hp;
          }
          v.hp = hp;
        }
      }
    }

    // =======================================================================
    // SANDBOX RINGS, RACE CHECKPOINTS, PICKUPS & MATCH END
    // =======================================================================

    _updateSandboxRings(dt) {
      const pv = this.playerVehicle;
      if (!pv || !pv.alive) return;
      const pos = pv.body.pos;

      for (let i = 0; i < this.map.skyRings.length; i++) {
        const ring = this.map.skyRings[i];
        if (ring.cooldown > 0) ring.cooldown = Math.max(0, ring.cooldown - dt);
        if (ring.passed || ring.cooldown > 0) continue;

        const d = Math.hypot(pos[0] - ring.x, pos[1] - ring.y, pos[2] - ring.z);
        if (d <= ring.radius + 1.8) {
          ring.passed = true;
          ring.cooldown = 3.0;
          this.sandboxRingsPassed++;
          if (global.BC_AUDIO) global.BC_AUDIO.ringPass();
          this._spawnImpactSparks([ring.x, ring.y, ring.z], [0.22, 0.94, 1.0], 18);

          if (this.save) {
            global.BC_DATA.recordMissionProgress(this.save, 'rings', 1);
            if (this.sandboxCoinsEarned < 300) {
              const reward = Math.min(15, 300 - this.sandboxCoinsEarned);
              this.sandboxCoinsEarned += reward;
              this.save.coins += reward;
              global.BC_DATA.persistSave(this.save);
            }
          }

          if (this.sandboxRingsPassed >= this.sandboxRingsTotal) {
            if (global.BC_AUDIO) global.BC_AUDIO.victory();
            if (this.cb.onToast) this.cb.onToast(`全部 ${this.sandboxRingsTotal} 道高空飞行环通关！点击「刷新靶车」可再次挑战！`);
          } else if (this.cb.onToast) {
            this.cb.onToast(`穿过高空圆环 #${ring.id}！(${this.sandboxRingsPassed}/${this.sandboxRingsTotal})`);
          }
        }
      }
    }

    _updateRaceProgress() {
      const cps = this.map.checkpoints;
      if (!cps || cps.length === 0) return;
      const n = cps.length;

      for (let i = 0; i < this.vehicles.length; i++) {
        const v = this.vehicles[i];
        if (!v.alive || v.raceFinished) continue;

        const cp = cps[v.raceCp % n];
        const dx = v.body.pos[0] - cp.x;
        const dy = v.body.pos[1] - (cp.y || 0);
        const dz = v.body.pos[2] - cp.z;
        const horizDist = Math.hypot(dx, dz);

        if (horizDist <= (cp.radius || 14) + 3.0 && Math.abs(dy) < 16) {
          v.raceCp++;
          if (v.raceCp >= n) {
            v.raceCp = 0;
            v.raceLap++;
            if (v.raceLap > this.raceTotalLaps) {
              v.raceFinished = true;
              v.raceFinishTime = Math.max(0.1, this.matchTime - this.raceStartTime);
              this.raceFinishedCount++;
              v.raceProgress = this.raceTotalLaps * n + 100 - this.raceFinishedCount;
              if (v.isPlayer) {
                this._finishMatch();
                return;
              }
            } else if (v.isPlayer) {
              if (global.BC_AUDIO) global.BC_AUDIO.lap();
              if (this.cb.onToast) {
                this.cb.onToast(v.raceLap === this.raceTotalLaps ? '最后一圈！全速冲刺！' : `第 ${v.raceLap}/${this.raceTotalLaps} 圈！`);
              }
            }
          } else if (v.isPlayer && global.BC_AUDIO) {
            global.BC_AUDIO.click();
          }
        }

        const curCp = cps[v.raceCp % n];
        const prevCp = cps[(v.raceCp - 1 + n) % n];
        const segLen = Math.max(10, Math.hypot(curCp.x - prevCp.x, curCp.z - prevCp.z));
        const dNext = Math.hypot(v.body.pos[0] - curCp.x, v.body.pos[2] - curCp.z);
        v.raceProgress = (v.raceLap - 1) * n + v.raceCp + clamp(1 - dNext / segLen, 0, 0.99);
      }
    }

    _getPlayerRaceRank() {
      if (!this.playerVehicle) return 1;
      const myProg = this.playerVehicle.raceProgress || 0;
      let rank = 1;
      for (let i = 0; i < this.vehicles.length; i++) {
        const v = this.vehicles[i];
        if (v !== this.playerVehicle && (v.raceProgress || 0) > myProg) {
          rank++;
        }
      }
      return rank;
    }

    _updatePickups(dt) {
      if (this.mode === 'race') return;
      this.pickupSpawnTimer -= dt;
      if (this.pickupSpawnTimer <= 0 && this.pickups.length < 7) {
        this.pickupSpawnTimer = 10.0;
        const lim = this.map.halfSize * 0.65;
        const px = (Math.random() * 2 - 1) * lim;
        const pz = (Math.random() * 2 - 1) * lim;
        const gy = this.map.collider.getGroundHeightAt(px, pz, 60);
        const types = ['repair', 'battery', 'coins'];
        this.pickups.push({
          x: px, y: gy + 1.4, z: pz,
          type: types[Math.floor(Math.random() * types.length)],
          phase: Math.random() * 6,
          alive: true,
        });
      }

      for (let i = this.pickups.length - 1; i >= 0; i--) {
        const pk = this.pickups[i];
        pk.phase += dt * 3.0;

        let taken = false;
        for (let vi = 0; vi < this.vehicles.length; vi++) {
          const v = this.vehicles[vi];
          if (!v.alive || v.team === 'target') continue;
          const d = Math.hypot(v.body.pos[0] - pk.x, v.body.pos[1] - pk.y, v.body.pos[2] - pk.z);
          if (d <= v.body.boundingRadius + 1.6) {
            if (pk.type === 'repair') {
              for (let bi = 0; bi < v.body.blocks.length; bi++) {
                const bk = v.body.blocks[bi];
                if (bk.alive) bk.hp = Math.min(bk.maxHp, bk.hp + bk.maxHp * 0.45);
              }
              v.shield = Math.min(v.shieldMax, v.shield + v.shieldMax * 0.4);
              this._syncVehicleDerivedData(v);
              if (v.isPlayer && this.cb.onToast) this.cb.onToast('拾取修复包：车体耐久与护盾已回复！');
            } else if (pk.type === 'battery') {
              v.body.energy = v.body.energyMax;
              v.body.heat = 0;
              v.body.overheated = false;
              if (v.isPlayer && this.cb.onToast) this.cb.onToast('拾取高能电池：能源满格 & 瞬间冷却！');
            } else if (pk.type === 'coins' && v.isPlayer && this.save) {
              this.save.coins += 35;
              global.BC_DATA.persistSave(this.save);
              if (this.cb.onToast) this.cb.onToast('拾取金币补给箱：+35 金币！');
            }
            if (v.isPlayer && global.BC_AUDIO) global.BC_AUDIO.pickup();
            this._spawnImpactSparks([pk.x, pk.y, pk.z], [0.3, 1.0, 0.65], 10);
            taken = true;
            break;
          }
        }
        if (taken) this.pickups.splice(i, 1);
      }
    }

    _checkMatchEnd() {
      if (this.matchEnded || this.mode === 'sandbox') return;
      if (this.mode === 'team') {
        if (this.scoreBlue >= this.scoreGoal || this.scoreRed >= this.scoreGoal || this.matchTime >= this.timeLimit) {
          this._finishMatch();
        }
      } else if (this.mode === 'deathmatch') {
        if (this.scoreBlue >= this.scoreGoal || this.scoreRed >= this.scoreGoal || this.matchTime >= this.timeLimit) {
          this._finishMatch();
        }
      } else if (this.mode === 'race') {
        if (this.matchTime >= this.timeLimit) {
          this._finishMatch();
        }
      }
    }

    _finishMatch() {
      if (this.matchEnded) return;
      this.matchEnded = true;
      this.active = false;
      if (global.BC_AUDIO) global.BC_AUDIO.updateEngineSound({ active: false });

      let won = false;
      let coinsEarned = 60;
      let gemsEarned = 2;
      let xpEarned = 70;
      let raceRank = 1;
      let raceTimeSec = 0;
      let subtitle = '';

      const acc = this.playerStats.shots > 0
        ? Math.round((this.playerStats.hits / this.playerStats.shots) * 100)
        : 0;

      if (this.mode === 'race') {
        raceRank = this._getPlayerRaceRank();
        raceTimeSec = this.playerVehicle && this.playerVehicle.raceFinishTime > 0
          ? this.playerVehicle.raceFinishTime
          : Math.max(1, this.matchTime - this.raceStartTime);
        won = raceRank <= 3;
        if (raceRank === 1) { coinsEarned = 220; gemsEarned = 12; xpEarned = 160; }
        else if (raceRank === 2) { coinsEarned = 160; gemsEarned = 8; xpEarned = 125; }
        else if (raceRank === 3) { coinsEarned = 120; gemsEarned = 5; xpEarned = 100; }
        else { coinsEarned = 80; gemsEarned = 3; xpEarned = 75; }
        subtitle = `3 圈拉力完赛 · 最终排名第 ${raceRank} 名`;
        if (this.save) global.BC_DATA.recordMissionProgress(this.save, 'races', 1);
      } else {
        won = this.scoreBlue >= this.scoreRed;
        coinsEarned = 60
          + (won ? 120 : 0)
          + this.playerStats.kills * 25
          + Math.floor(this.playerStats.damage / 500) * 15;
        gemsEarned = won ? 8 : 2;
        xpEarned = 80 + this.playerStats.kills * 20 + (won ? 60 : 0);
        subtitle = `比分 ${this.scoreBlue} : ${this.scoreRed} · 命中率 ${acc}%`;
        if (won && this.save) {
          global.BC_DATA.recordMissionProgress(this.save, 'wins', 1);
        }
      }

      if (this.save) {
        this.save.coins += coinsEarned;
        this.save.gems += gemsEarned;
        if (this.save.stats) this.save.stats.matches = (this.save.stats.matches || 0) + 1;
        global.BC_DATA.addXp(this.save, xpEarned);
        global.BC_DATA.persistSave(this.save);
      }

      if (global.BC_AUDIO) {
        if (won) global.BC_AUDIO.victory();
        else global.BC_AUDIO.defeat();
      }

      if (this.cb.onGameOver) {
        this.cb.onGameOver({
          won,
          subtitle,
          mode: this.mode,
          scoreBlue: this.scoreBlue,
          scoreRed: this.scoreRed,
          kills: this.playerStats.kills,
          damage: Math.round(this.playerStats.damage),
          accuracy: acc,
          raceRank,
          raceTimeSec,
          coinsEarned,
          gemsEarned,
          xpEarned,
        });
      }
    }

    // =======================================================================
    // PARTICLES, DEBRIS, TRAILS & ENGINE AUDIO
    // =======================================================================

    _spawnImpactSparks(pos, color, count) {
      for (let i = 0; i < count; i++) {
        this.particles.push({
          x: pos[0], y: pos[1], z: pos[2],
          vx: (Math.random() - 0.5) * 18,
          vy: 2 + Math.random() * 12,
          vz: (Math.random() - 0.5) * 18,
          size: 0.14 + Math.random() * 0.14,
          grow: -0.25,
          life: 0.25 + Math.random() * 0.2,
          maxLife: 0.45,
          color,
          unlit: true,
          isSphere: false,
          gravity: 16,
        });
      }
    }

    _spawnBoostBurst(pos, dir) {
      for (let i = 0; i < 8; i++) {
        this.particles.push({
          x: pos[0] + (Math.random() - 0.5) * 2.5,
          y: pos[1] + 0.3,
          z: pos[2] + (Math.random() - 0.5) * 2.5,
          vx: -dir[0] * 10 + (Math.random() - 0.5) * 4,
          vy: 1.5 + Math.random() * 2.5,
          vz: -dir[2] * 10 + (Math.random() - 0.5) * 4,
          size: 0.32, grow: 0.8,
          life: 0.35, maxLife: 0.35,
          color: [0.15, 0.92, 1.0],
          unlit: true, isSphere: true, gravity: 0,
        });
      }
    }

    _spawnDestroyedBlockDebris(destroyedBlocks, blastCenter, impulse) {
      for (let i = 0; i < destroyedBlocks.length; i++) {
        if (this.debris.length > 90) this.debris.shift();
        const db = destroyedBlocks[i];
        const wp = db.worldPos;
        const wv = db.worldVel || [0, 0, 0];
        const dx = wp[0] - blastCenter[0];
        const dy = wp[1] - blastCenter[1] + 0.5;
        const dz = wp[2] - blastCenter[2];
        const dl = Math.hypot(dx, dy, dz) || 1;
        const kick = (impulse || 8) * (0.65 + Math.random() * 0.7);
        this.debris.push({
          pos: [wp[0], wp[1], wp[2]],
          vel: [
            wv[0] * 0.5 + (dx / dl) * kick + (Math.random() - 0.5) * 4,
            wv[1] * 0.5 + (dy / dl) * kick + 3.5 + Math.random() * 4.5,
            wv[2] * 0.5 + (dz / dl) * kick + (Math.random() - 0.5) * 4,
          ],
          quat: [0, 0, 0, 1],
          angVel: [(Math.random() - 0.5) * 11, (Math.random() - 0.5) * 11, (Math.random() - 0.5) * 11],
          size: 0.76,
          color: hexToRgb((db.block && db.block.c) || '#64748b'),
          life: 3.4 + Math.random() * 1.4,
          maxLife: 4.5,
        });
      }
    }

    _emitVehicleTrails(v, dt) {
      v.fxTimer -= dt;
      if (v.fxTimer > 0) return;
      v.fxTimer = v.isPlayer ? 0.045 : 0.095;
      if (this.particles.length > 260) return;

      const body = v.body;
      const Q = global.BC_MATH.Quat;

      // Jet exhaust smoke contrails (sleek & translucent for player so high-speed chase camera stays crystal clear!)
      if (v.visuals && v.visuals.dynamicParts && (v.jetThrottleVis > 0.25 || v.isBoosting)) {
        for (let i = 0; i < v.visuals.dynamicParts.length; i++) {
          const dp = v.visuals.dynamicParts[i];
          if (dp.kind === 'jet') {
            const noz = dp.nozzleOffset || [0, 0, -0.55];
            const nozW = global.BC_PHYSICS.localBlockToWorld(body, dp.x + noz[0], dp.y + noz[1], dp.z + noz[2]);
            const backW = Q.rotateVec3(body.quat, dp.thrustDirLocal ? [-dp.thrustDirLocal[0], -dp.thrustDirLocal[1], -dp.thrustDirLocal[2]] : [0, 0, -1]);
            const isPl = v.isPlayer;
            this.particles.push({
              x: nozW[0] + backW[0] * 0.25,
              y: nozW[1] + backW[1] * 0.25,
              z: nozW[2] + backW[2] * 0.25,
              vx: backW[0] * (isPl ? 9 : 6) + (Math.random() - 0.5) * 1.1,
              vy: backW[1] * (isPl ? 9 : 6) + (isPl ? 0.35 : 0.7),
              vz: backW[2] * (isPl ? 9 : 6) + (Math.random() - 0.5) * 1.1,
              size: isPl ? (v.isBoosting ? 0.17 : 0.12) : (v.isBoosting ? 0.28 : 0.20),
              grow: isPl ? 0.55 : 1.05,
              life: isPl ? 0.22 : 0.32,
              maxLife: isPl ? 0.22 : 0.32,
              color: v.isBoosting ? [0.38, 0.88, 1.0] : [0.85, 0.90, 0.95],
              alphaScale: isPl ? 0.32 : 0.55,
              unlit: v.isBoosting,
              isSphere: true,
              gravity: -0.4,
            });
          }
        }
      }

      // Maglev & hover ground cyan mist particles
      if (body.hoverStates) {
        const keys = Object.keys(body.hoverStates);
        for (let i = 0; i < keys.length; i++) {
          const hs = body.hoverStates[keys[i]];
          if (hs && hs.groundDist < 2.6 && hs.thrustRatio > 0.15) {
            const bk = body.blocks[keys[i]];
            if (!bk || !bk.alive) continue;
            const bw = global.BC_PHYSICS.localBlockToWorld(body, bk.x, bk.y, bk.z);
            this.particles.push({
              x: bw[0] + (Math.random() - 0.5) * 0.6,
              y: Math.max(0.12, bw[1] - hs.groundDist + 0.12),
              z: bw[2] + (Math.random() - 0.5) * 0.6,
              vx: (Math.random() - 0.5) * 3.5,
              vy: 0.6 + Math.random() * 0.8,
              vz: (Math.random() - 0.5) * 3.5,
              size: 0.22, grow: 0.9,
              life: 0.24, maxLife: 0.24,
              color: [0.18, 0.90, 1.0],
              unlit: true, isSphere: true, gravity: 0,
            });
            break; // 1 clean hover ground sparkle burst per tick per craft
          }
        }
      }
    }

    _updateParticles(dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.life -= dt;
        if (pt.life <= 0) {
          this.particles.splice(i, 1);
          continue;
        }
        pt.vy -= (pt.gravity || 0) * dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.z += pt.vz * dt;
        pt.size = Math.max(0.04, pt.size + (pt.grow || 0) * dt);
      }
    }

    _updateBeams(dt) {
      for (let i = this.beams.length - 1; i >= 0; i--) {
        this.beams[i].life -= dt;
        if (this.beams[i].life <= 0) this.beams.splice(i, 1);
      }
    }

    _updateDebris(dt) {
      const Q = global.BC_MATH.Quat;
      for (let i = this.debris.length - 1; i >= 0; i--) {
        const d = this.debris[i];
        d.life -= dt;
        if (d.life <= 0) {
          this.debris.splice(i, 1);
          continue;
        }
        d.vel[1] -= 20.0 * dt;
        d.pos[0] += d.vel[0] * dt;
        d.pos[1] += d.vel[1] * dt;
        d.pos[2] += d.vel[2] * dt;
        d.quat = Q.integrate(d.quat, d.angVel, dt);

        // Bounce cleanly off world geometry & ground
        const pen = this.map.collider.queryPointPenetration(d.pos, d.size * 0.5);
        if (pen && pen.hit) {
          const n = pen.normal;
          d.pos[0] += n[0] * pen.depth;
          d.pos[1] += n[1] * pen.depth;
          d.pos[2] += n[2] * pen.depth;
          const vn = d.vel[0] * n[0] + d.vel[1] * n[1] + d.vel[2] * n[2];
          if (vn < 0) {
            d.vel[0] = (d.vel[0] - 1.42 * vn * n[0]) * 0.72;
            d.vel[1] = (d.vel[1] - 1.42 * vn * n[1]) * 0.72;
            d.vel[2] = (d.vel[2] - 1.42 * vn * n[2]) * 0.72;
            d.angVel[0] *= 0.75;
            d.angVel[1] *= 0.75;
            d.angVel[2] *= 0.75;
          }
        }
      }
    }

    _updateFloaters(dt) {
      for (let i = this.floaters.length - 1; i >= 0; i--) {
        const f = this.floaters[i];
        f.life -= dt;
        if (f.life <= 0) {
          this.floaters.splice(i, 1);
          continue;
        }
        f.y += f.vy * dt;
      }
    }

    _pushKillFeed(text, isBlue) {
      this.killFeed.push({ text, isBlue: Boolean(isBlue) });
      if (this.killFeed.length > 5) this.killFeed.shift();
      if (this.cb.onKillFeed) this.cb.onKillFeed(this.killFeed.slice());
    }

    _updateEngineAudio() {
      if (!global.BC_AUDIO || typeof global.BC_AUDIO.updateEngineSound !== 'function') return;
      const pv = this.playerVehicle;
      if (!pv || !pv.alive || this.paused) {
        global.BC_AUDIO.updateEngineSound({ active: false });
        return;
      }
      const b = pv.body;
      let hoverLoad = 0;
      if (b.hoverStates) {
        const hKeys = Object.keys(b.hoverStates);
        for (let i = 0; i < hKeys.length; i++) {
          hoverLoad = Math.max(hoverLoad, b.hoverStates[hKeys[i]].thrustRatio || 0);
        }
      }
      const jetLoad = clamp((b.lastThrustKn || 0) / 140, 0, 1);
      global.BC_AUDIO.updateEngineSound({
        active: true,
        speed: b.speedMs || 0,
        throttle: Math.abs(b.throttleState || 0),
        boost: pv.isBoosting,
        rotorRpm: b.rotorRpm || 0,
        hoverLoad,
        jetLoad,
      });
    }

    _emitHud() {
      if (!this.cb.onHudUpdate) return;
      const pv = this.playerVehicle;
      const b = pv ? pv.body : null;
      const displayTime = this.timeLimit > 0 ? Math.max(0, this.timeLimit - this.matchTime) : this.matchTime;

      this.cb.onHudUpdate({
        mode: this.mode,
        modeLabel: MODE_LABELS[this.mode] || this.mode,
        mapName: this.map ? this.map.def.name : '',
        matchTime: displayTime,
        timeLimit: this.timeLimit,
        scoreBlue: this.scoreBlue,
        scoreRed: this.scoreRed,
        scoreGoal: this.scoreGoal,
        raceRank: this.mode === 'race' ? this._getPlayerRaceRank() : 1,
        raceTotal: this.vehicles.length,
        raceLap: pv ? Math.min(this.raceTotalLaps, pv.raceLap) : 1,
        raceTotalLaps: this.raceTotalLaps,
        raceCountdown: this.raceCountdown,
        alive: pv ? pv.alive : false,
        respawnTimer: pv ? pv.respawnTimer : 0,
        vehicleName: pv ? pv.name : '战车',
        className: (pv && pv.stats) ? pv.stats.className : '自定义载具',
        controlProfile: b ? b.controlProfile : 'ground',
        hp: pv ? pv.hp : 0,
        maxHp: pv ? pv.maxHp : 1,
        shield: pv ? pv.shield : 0,
        shieldMax: pv ? pv.shieldMax : 0,
        aliveBlocks: pv ? pv.aliveBlocks : 0,
        totalBlocks: pv ? pv.totalBlocks : 0,
        energy: b ? b.energy : 0,
        energyMax: b ? b.energyMax : 100,
        heat: b ? b.heat : 0,
        heatMax: b ? b.heatMax : 100,
        overheated: b ? Boolean(b.overheated) : false,
        speedKmh: b ? (b.speedMs || 0) * 3.6 : 0,
        airspeedMs: b ? (b.airspeedMs || 0) : 0,
        altitudeM: b ? (b.altitudeM || 0) : 0,
        pitchDeg: b ? (b.pitchDeg || 0) : 0,
        rollDeg: b ? (b.rollDeg || 0) : 0,
        liftKn: b ? (b.lastLiftKn || 0) : 0,
        thrustKn: b ? (b.lastThrustKn || 0) : 0,
        gyroAssist: this.gyroAssist,
        cameraMode: this.cameraMode,
        pointerLocked: this.pointerLocked,
        sandboxRingsPassed: this.sandboxRingsPassed,
        sandboxRingsTotal: this.sandboxRingsTotal,
        sandboxTargetsDestroyed: this.sandboxTargetsDestroyed,
        sandboxTopSpeedKmh: this.sandboxTopSpeedKmh,
        coins: this.save ? this.save.coins : 0,
        gems: this.save ? this.save.gems : 0,
      });
    }

    // =======================================================================
    // 3D WEBGL RENDER PASS
    // =======================================================================

    render(dt) {
      if (!this.map) return;
      const r = this.renderer;
      const M = global.BC_MATH.Mat4;
      const Q = global.BC_MATH.Quat;
      const pv = this.playerVehicle;

      // Dynamic FOV boost at high speed or ADS zoom
      const speedKmh = (pv && pv.alive) ? (pv.body.speedMs || 0) * 3.6 : 0;
      const baseFov = this.adsZoom ? 34 : clamp(58 + Math.max(0, speedKmh - 70) * 0.14, 58, 72);
      r.setCamera(this.camPos, this.camTarget, baseFov, [0, 1, 0]);
      r.beginFrame();

      // 1. Static 3D Map Terrain, Runway, Bridges, Ramps, Skyscrapers & Checkpoints
      if (this.map.mesh) {
        r.drawMesh(this.map.mesh, M.identity(), { bevel: 0.45 });
      }

      // 2. Ambient drifting voxel clouds
      for (let i = 0; i < this.map.clouds.length; i++) {
        const cl = this.map.clouds[i];
        r.drawCube(cl.x, cl.y, cl.z, cl.sx, cl.sy, cl.sz, [0.96, 0.98, 1.0], {
          alpha: 0.72, unlit: true, bevel: 0, depthWrite: false,
        });
      }

      // 3. Destructible Textured Wooden Supply Crates (map.crateMesh with TEX.CRATE!)
      const crateNorm = M.identity();
      for (let i = 0; i < this.map.crates.length; i++) {
        const c = this.map.crates[i];
        if (!c.alive) continue;
        if (this.map.crateMesh) {
          r.drawMesh(this.map.crateMesh, M.trs(c.x, c.y, c.z, 0, 0, c.sx, c.sy, c.sz), {
            normalMat: crateNorm, flash: c.flash, bevel: 0.35,
          });
        } else {
          r.drawCube(c.x, c.y, c.z, c.sx, c.sy, c.sz, hexToRgb(c.color), {
            flash: c.flash, bevel: 1.0,
          });
        }
      }

      // 4. Floating Glowing Aerial Flight Rings (skyRings)
      if (this.map.ringMesh && this.map.skyRings.length > 0 && (this.mode === 'sandbox' || this.mapId === 'proving_ground')) {
        for (let i = 0; i < this.map.skyRings.length; i++) {
          const ring = this.map.skyRings[i];
          const pulse = 1.0 + Math.sin(this.matchTime * 3.5 + ring.id) * 0.03;
          const sc = ring.radius * pulse;
          const qAxis = ring.axis === 'x' ? Q.fromAxisAngle([0, 1, 0], Math.PI * 0.5) : Q.identity();
          const qSpin = Q.fromAxisAngle([0, 0, 1], this.matchTime * 0.7 + ring.id);
          const qFinal = Q.mul(qAxis, qSpin);
          const model = M.fromQuatTranslation(qFinal, [ring.x, ring.y, ring.z], sc, sc, sc);
          const tint = ring.passed ? [0.22, 0.96, 0.45] : [0.18, 0.88, 1.0];
          r.drawMesh(this.map.ringMesh, model, {
            normalMat: M.fromQuat(qFinal),
            tint,
            alpha: ring.passed ? 0.42 : 0.88,
            unlit: true,
            bevel: 0,
            depthWrite: false,
          });
        }
      }

      // 5. Floating Rotating Pickups (repair / battery / coins)
      for (let i = 0; i < this.pickups.length; i++) {
        const pk = this.pickups[i];
        const bobY = pk.y + Math.sin(pk.phase) * 0.35;
        const col = pk.type === 'repair'
          ? [0.16, 0.92, 0.48]
          : (pk.type === 'battery' ? [0.18, 0.88, 1.0] : [0.98, 0.80, 0.16]);
        r.drawCube(pk.x, bobY, pk.z, 1.15, 1.15, 1.15, col, {
          yaw: pk.phase * 0.8, pitch: 0.45, unlit: true, bevel: 0.5,
        });
        r.drawShadow(pk.x, Math.max(0.04, pk.y - 1.3), pk.z, 2.0, 2.0, 0.25);
      }

      // 6. All Alive Vehicles (via BC_PARTS_MESH + exact blueprintOriginWorld zero-jitter transform!)
      for (let i = 0; i < this.vehicles.length; i++) {
        const v = this.vehicles[i];
        if (!v.alive || !v.visuals) continue;

        const b = v.body;
        const groundY = this.map.collider.getGroundHeightAt(b.pos[0], b.pos[2], b.pos[1] + 1.0);
        const hAbove = Math.max(0, b.pos[1] - groundY);
        if (hAbove < 42) {
          const shSize = clamp(b.boundingRadius * 1.9 * (1 + hAbove * 0.03), 3.2, 12.0);
          const shAlpha = clamp(0.38 * (1 - hAbove / 44), 0.05, 0.38);
          r.drawShadow(b.pos[0], groundY, b.pos[2], shSize, shSize, shAlpha);
        }

        const originWorld = global.BC_PHYSICS.getBlueprintOriginWorld(b);
        const animState = {
          time: this.matchTime,
          wheelStates: b.wheelStates,
          hoverStates: b.hoverStates,
          legStates: b.legStates,
          turretStates: v.turretStates,
          jetThrottle: v.jetThrottleVis,
          boostActive: v.isBoosting,
          rotorAngle: b.rotorAngle || 0,
          rotorRpm: b.rotorRpm || 0,
          gearRetract: b.gearRetract || 0,
          shieldRatio: v.shieldMax > 0 ? clamp(v.shield / v.shieldMax, 0, 1) : 0,
          flash: v.flash,
          boundingRadius: b.boundingRadius,
        };

        global.BC_PARTS_MESH.drawVehicleVisuals(
          r,
          v.visuals,
          { blueprintOriginWorld: originWorld, quat: b.quat },
          animState
        );
      }

      // 7. Tumbling Bouncing 3D Voxel Debris Cubes
      for (let i = 0; i < this.debris.length; i++) {
        const d = this.debris[i];
        const a = clamp(d.life / 0.8, 0, 1);
        r.drawCube(d.pos[0], d.pos[1], d.pos[2], d.size, d.size, d.size, d.color, {
          quat: d.quat, alpha: a, bevel: 0.9,
        });
      }

      // 8. Live Projectiles & Sniper Beams
      for (let i = 0; i < this.projectiles.length; i++) {
        const p = this.projectiles[i];
        if (p.weaponId === 'plasma' || p.weaponId === 'flamer' || p.weaponId === 'mortar') {
          r.drawSphere(p.pos[0], p.pos[1], p.pos[2], p.radius * 1.35, p.color, {
            unlit: true, bevel: 0, alpha: p.weaponId === 'flamer' ? clamp(p.life / p.maxLife, 0.2, 0.95) : 1.0,
          });
        } else {
          const yaw = Math.atan2(p.vel[0], p.vel[2]);
          const h = Math.hypot(p.vel[0], p.vel[2]);
          const pitch = -Math.atan2(p.vel[1], Math.max(0.01, h));
          const len = p.weaponId === 'sniper' ? 3.2 : (p.weaponId === 'rocket_pod' ? 1.45 : 0.95);
          r.drawCube(p.pos[0], p.pos[1], p.pos[2], p.radius, p.radius, len, p.color, {
            yaw, pitch, unlit: true, bevel: 0,
          });
        }
      }

      for (let i = 0; i < this.beams.length; i++) {
        const bm = this.beams[i];
        const mx = (bm.p0[0] + bm.p1[0]) * 0.5;
        const my = (bm.p0[1] + bm.p1[1]) * 0.5;
        const mz = (bm.p0[2] + bm.p1[2]) * 0.5;
        const dx = bm.p1[0] - bm.p0[0], dy = bm.p1[1] - bm.p0[1], dz = bm.p1[2] - bm.p0[2];
        const len = Math.hypot(dx, dy, dz) || 0.1;
        const yaw = Math.atan2(dx, dz);
        const pitch = -Math.atan2(dy, Math.max(0.01, Math.hypot(dx, dz)));
        r.drawCube(mx, my, mz, 0.14, 0.14, len, bm.color, {
          yaw, pitch, unlit: true, bevel: 0, alpha: clamp(bm.life / bm.maxLife, 0, 1), depthWrite: false, additive: true,
        });
      }

      // 9. Additive & Volumetric 3D Particles (fireballs, smoke, sparks, jet contrails)
      for (let i = 0; i < this.particles.length; i++) {
        const pt = this.particles[i];
        const alpha = clamp(pt.life / pt.maxLife, 0, 1);
        const aScale = pt.alphaScale !== undefined ? pt.alphaScale : 0.85;
        if (pt.isSphere) {
          r.drawSphere(pt.x, pt.y, pt.z, pt.size, pt.color, {
            unlit: pt.unlit, alpha: alpha * aScale, bevel: 0, depthWrite: false, additive: pt.unlit,
          });
        } else {
          r.drawCube(pt.x, pt.y, pt.z, pt.size, pt.size, pt.size, pt.color, {
            unlit: pt.unlit, alpha: alpha * (pt.alphaScale !== undefined ? pt.alphaScale : 1.0), bevel: 0, depthWrite: false,
          });
        }
      }

      // 10. 2D Tactical HUD Overlay & High-Res Minimap
      this._renderOverlay2D();
      this._renderMinimap();
      void dt;
    }

    // =======================================================================
    // 2D TACTICAL OVERLAY (#overlay-canvas)
    // Crosshair, Flight Attitude Horizon, 3D Markers, Damage Floaters
    // =======================================================================

    _renderOverlay2D() {
      const ctx = this.octx;
      if (!ctx || !this.overlay) return;
      const w = this.overlay.width;
      const h = this.overlay.height;
      ctx.clearRect(0, 0, w, h);

      const pv = this.playerVehicle;
      if (!pv) return;
      const cx = w * 0.5;
      const cy = h * 0.5;

      // 1. Damage Vignette Edge Pulse
      if (this.damageVignette > 0.01) {
        const grad = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.28, cx, cy, Math.max(w, h) * 0.72);
        grad.addColorStop(0, 'rgba(239, 68, 68, 0)');
        grad.addColorStop(1, `rgba(239, 68, 68, ${(this.damageVignette * 0.48).toFixed(3)})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }

      // 2. High-Speed / Afterburner Peripheral Speed Lines (> 115 km/h)
      const kmh = pv.alive ? (pv.body.speedMs || 0) * 3.6 : 0;
      if (kmh > 115 || pv.isBoosting) {
        const intensity = clamp((kmh - 105) / 110 + (pv.isBoosting ? 0.25 : 0), 0, 0.55);
        ctx.save();
        ctx.strokeStyle = pv.isBoosting
          ? `rgba(56, 189, 248, ${(intensity * 0.45).toFixed(3)})`
          : `rgba(255, 255, 255, ${(intensity * 0.35).toFixed(3)})`;
        ctx.lineWidth = 1.5;
        const innerR = Math.min(w, h) * 0.38;
        const outerR = Math.hypot(cx, cy);
        for (let i = 0; i < 16; i++) {
          const ang = (i / 16) * Math.PI * 2 + Math.sin(this.matchTime * 9 + i) * 0.04;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(ang) * innerR, cy + Math.sin(ang) * innerR);
          ctx.lineTo(cx + Math.cos(ang) * outerR, cy + Math.sin(ang) * outerR);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 3. 3D Artificial Horizon / Attitude Pitch-Roll HUD for Planes & Helicopters!
      if (pv.alive && (pv.body.controlProfile === 'plane' || pv.body.controlProfile === 'heli')) {
        this._drawFlightAttitudeHud(ctx, cx, cy, pv.body);
      }

      // 4. Floating Faction Badges, Health & Shield Bars (v4.0: vehicles keep native textured paint, badges distinguish teams!)
      for (let i = 0; i < this.vehicles.length; i++) {
        const v = this.vehicles[i];
        if (!v.alive || v === pv) continue;
        const p = v.body.pos;
        const dist = Math.hypot(p[0] - this.camPos[0], p[1] - this.camPos[1], p[2] - this.camPos[2]);
        if (dist > 220) continue;

        const isAlly = (this.mode === 'team' && v.team === pv.team);
        if (!isAlly && !this.map.collider.hasLineOfSight(this.camPos, [p[0], p[1] + 1.2, p[2]])) continue;

        const proj = this.renderer.projectToScreen(p[0], p[1] + v.body.boundingRadius * 0.72 + 1.4, p[2]);
        if (!proj.visible) continue;

        const isTarget = (v.team === 'target');
        const isTeamEnemy = (this.mode === 'team' && !isAlly);
        const factionColor = isAlly
          ? '#38bdf8'
          : (isTarget ? '#facc15' : (isTeamEnemy ? '#fb7185' : '#f59e0b'));
        const tagText = isAlly ? '友' : (isTarget ? '靶' : (isTeamEnemy ? '敌' : '赛'));

        const bw = clamp(80 - dist * 0.18, 46, 78);
        const bh = 6;
        const bx = proj.x - bw * 0.5;
        const by = proj.y - 10;

        // Crisp dark backing + team-colored HP bar + shield strip
        ctx.fillStyle = 'rgba(10, 16, 30, 0.84)';
        ctx.fillRect(bx - 1.5, by - 1.5, bw + 3, bh + 3);
        const hpRatio = clamp(v.hp / Math.max(1, v.maxHp), 0, 1);
        ctx.fillStyle = factionColor;
        ctx.fillRect(bx, by, bw * hpRatio, bh);

        if (v.shieldMax > 0 && v.shield > 0) {
          const shRatio = clamp(v.shield / v.shieldMax, 0, 1);
          ctx.fillStyle = '#7dd3fc';
          ctx.fillRect(bx, by - 4.5, bw * shRatio, 2.5);
        }

        // Faction diamond badge + crisp nameplate
        const label = `${v.name} · ${Math.round(dist)}m`;
        ctx.font = '700 11px system-ui, sans-serif';
        const tw = ctx.measureText(label).width;
        const pillW = tw + 24;
        const pillX = proj.x - pillW * 0.5;
        const pillY = by - 22;

        ctx.fillStyle = 'rgba(10, 16, 30, 0.76)';
        ctx.fillRect(pillX, pillY, pillW, 15);
        ctx.fillStyle = factionColor;
        ctx.fillRect(pillX, pillY, 15, 15);

        ctx.textAlign = 'center';
        ctx.fillStyle = '#0f172a';
        ctx.font = '800 10px system-ui, sans-serif';
        ctx.fillText(tagText, pillX + 7.5, pillY + 11);

        ctx.textAlign = 'left';
        ctx.fillStyle = isAlly ? '#bae6fd' : '#f8fafc';
        ctx.font = '600 11px system-ui, sans-serif';
        ctx.fillText(label, pillX + 19, pillY + 11.5);
      }

      // 5. Rocket Lock-On Diamond Bracket
      if (this.lockedTarget && this.lockedTarget.alive && pv.alive) {
        const hasRocket = pv.weapons.some((w) => w.partId === 'rocket_pod');
        if (hasRocket) {
          const lp = this.lockedTarget.body.pos;
          const sp = this.renderer.projectToScreen(lp[0], lp[1] + 0.5, lp[2]);
          if (sp.visible) {
            ctx.save();
            ctx.translate(sp.x, sp.y);
            ctx.rotate(Math.PI * 0.25);
            ctx.strokeStyle = '#fb7185';
            ctx.lineWidth = 2;
            const s = 14 + Math.sin(this.matchTime * 14) * 2;
            ctx.strokeRect(-s, -s, s * 2, s * 2);
            ctx.restore();
            ctx.font = '700 10px system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillStyle = '#fb7185';
            ctx.fillText('LOCK', sp.x, sp.y - 24);
          }
        }
      }

      // 6. Objective Waypoints: Next Sandbox SkyRing OR Next Race Checkpoint!
      if (this.mode === 'sandbox' && this.map.skyRings.length > 0) {
        let nextRing = null;
        let bestDist = Infinity;
        for (let i = 0; i < this.map.skyRings.length; i++) {
          const rg = this.map.skyRings[i];
          if (rg.passed) continue;
          const d = Math.hypot(rg.x - pv.body.pos[0], rg.y - pv.body.pos[1], rg.z - pv.body.pos[2]);
          if (d < bestDist) { bestDist = d; nextRing = rg; }
        }
        if (nextRing) {
          this._drawWaypointMarker(ctx, w, h, nextRing.x, nextRing.y, nextRing.z, `穿环 #${nextRing.id}`, '#38bdf8', bestDist);
        }
      } else if (this.mode === 'race' && this.map.checkpoints.length > 0 && pv.alive) {
        const cp = this.map.checkpoints[pv.raceCp % this.map.checkpoints.length];
        const dist = Math.hypot(cp.x - pv.body.pos[0], (cp.y || 0) - pv.body.pos[1], cp.z - pv.body.pos[2]);
        this._drawWaypointMarker(ctx, w, h, cp.x, (cp.y || 0) + 5.5, cp.z, `检查点 ${pv.raceCp + 1}/${this.map.checkpoints.length}`, '#facc15', dist);
      }

      // 7. Floating 3D Damage Numbers
      ctx.font = '800 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      for (let i = 0; i < this.floaters.length; i++) {
        const f = this.floaters[i];
        const sp = this.renderer.projectToScreen(f.x, f.y, f.z);
        if (!sp.visible) continue;
        ctx.globalAlpha = clamp(f.life / f.maxLife, 0, 1);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.75)';
        ctx.fillText(f.text, sp.x + 1, sp.y + 1);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, sp.x, sp.y);
      }
      ctx.globalAlpha = 1;

      // 8. Dynamic Center Reticle & Hitmarker
      if (pv.alive) {
        const heatRatio = clamp((pv.body.heat || 0) / Math.max(1, pv.body.heatMax || 100), 0, 1);
        const gap = (this.adsZoom ? 5 : 9) + heatRatio * 7;
        const len = this.adsZoom ? 10 : 8;
        ctx.strokeStyle = pv.body.overheated ? '#ef4444' : (this.adsZoom ? '#38bdf8' : 'rgba(248, 250, 252, 0.92)');
        ctx.lineWidth = 2;

        ctx.beginPath();
        ctx.moveTo(cx - gap - len, cy); ctx.lineTo(cx - gap, cy);
        ctx.moveTo(cx + gap, cy);       ctx.lineTo(cx + gap + len, cy);
        ctx.moveTo(cx, cy - gap - len); ctx.lineTo(cx, cy - gap);
        ctx.moveTo(cx, cy + gap);       ctx.lineTo(cx, cy + gap + len);
        ctx.stroke();

        ctx.fillStyle = pv.body.overheated ? '#ef4444' : '#38bdf8';
        ctx.beginPath();
        ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
        ctx.fill();

        if (this.hitMarker > 0.01) {
          ctx.save();
          ctx.globalAlpha = clamp(this.hitMarker, 0, 1);
          ctx.strokeStyle = this.hitMarkerKill ? '#ef4444' : '#ffffff';
          ctx.lineWidth = 2.4;
          const s1 = 6, s2 = 15;
          ctx.beginPath();
          ctx.moveTo(cx - s2, cy - s2); ctx.lineTo(cx - s1, cy - s1);
          ctx.moveTo(cx + s2, cy - s2); ctx.lineTo(cx + s1, cy - s1);
          ctx.moveTo(cx - s2, cy + s2); ctx.lineTo(cx - s1, cy + s1);
          ctx.moveTo(cx + s2, cy + s2); ctx.lineTo(cx + s1, cy + s1);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    _drawFlightAttitudeHud(ctx, cx, cy, body) {
      const pitchDeg = body.pitchDeg || 0; // + = nose up
      const rollRad = ((body.rollDeg || 0) * Math.PI) / 180; // + = bank right
      const pxPerDeg = 4.2;

      ctx.save();
      ctx.translate(cx, cy);

      // Subtle clipped artificial horizon pitch ladder
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, 128, 0, Math.PI * 2);
      ctx.clip();

      ctx.rotate(-rollRad);
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.62)';
      ctx.fillStyle = 'rgba(52, 211, 153, 0.78)';
      ctx.font = '600 10px monospace';
      ctx.lineWidth = 1.4;

      for (let deg = -40; deg <= 40; deg += 10) {
        const yOff = (pitchDeg - deg) * pxPerDeg;
        if (Math.abs(yOff) > 125) continue;
        const isHorizon = (deg === 0);
        const halfW = isHorizon ? 78 : 44;
        const innerGap = isHorizon ? 22 : 18;

        ctx.beginPath();
        if (deg < 0) ctx.setLineDash([5, 4]);
        else ctx.setLineDash([]);
        ctx.moveTo(-halfW, yOff); ctx.lineTo(-innerGap, yOff);
        ctx.moveTo(innerGap, yOff); ctx.lineTo(halfW, yOff);
        ctx.stroke();

        if (!isHorizon) {
          ctx.textAlign = 'right';
          ctx.fillText(String(deg), -halfW - 5, yOff + 3);
          ctx.textAlign = 'left';
          ctx.fillText(String(deg), halfW + 5, yOff + 3);
        }
      }
      ctx.setLineDash([]);
      ctx.restore();

      // Top Roll Bank Arc
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.50)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 134, -Math.PI * 0.75, -Math.PI * 0.25);
      ctx.stroke();

      // Bank indicator triangle
      const bAng = -Math.PI * 0.5 + clamp(rollRad, -0.78, 0.78);
      const bx = Math.cos(bAng) * 134;
      const by = Math.sin(bAng) * 134;
      ctx.fillStyle = '#34d399';
      ctx.beginPath();
      ctx.arc(bx, by, 3.5, 0, Math.PI * 2);
      ctx.fill();

      // Left Airspeed & Right Altitude AGL crisp avionics brackets
      ctx.font = '700 11px monospace';
      ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
      ctx.fillRect(-196, -14, 54, 28);
      ctx.fillRect(142, -14, 54, 28);
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.65)';
      ctx.strokeRect(-196, -14, 54, 28);
      ctx.strokeRect(142, -14, 54, 28);

      ctx.fillStyle = '#6ee7b7';
      ctx.textAlign = 'center';
      ctx.fillText(`SPD ${Math.round((body.airspeedMs || body.speedMs || 0) * 3.6)}`, -169, 4);
      ctx.fillText(`ALT ${Math.round(body.altitudeM || 0)}m`, 169, 4);

      ctx.restore();
    }

    _drawWaypointMarker(ctx, w, h, wx, wy, wz, label, color, dist) {
      const sp = this.renderer.projectToScreen(wx, wy, wz);
      const pad = 42;
      const onScreen = sp.visible && sp.x >= pad && sp.x <= w - pad && sp.y >= pad && sp.y <= h - pad;

      if (onScreen) {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sp.x, sp.y - 12);
        ctx.lineTo(sp.x + 10, sp.y);
        ctx.lineTo(sp.x, sp.y + 12);
        ctx.lineTo(sp.x - 10, sp.y);
        ctx.closePath();
        ctx.stroke();

        ctx.font = '700 11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = color;
        ctx.fillText(`${label} · ${Math.round(dist)}m`, sp.x, sp.y - 16);
        ctx.restore();
      } else {
        // Clamp directional arrow onto screen margin
        const dx = wx - this.camPos[0];
        const dy = wy - this.camPos[1];
        const dz = wz - this.camPos[2];
        const camLeft = [Math.cos(this.camYaw), 0, -Math.sin(this.camYaw)];
        const rightDot = -(dx * camLeft[0] + dz * camLeft[2]);
        const fwdDot = dx * this.camForward[0] + dy * this.camForward[1] + dz * this.camForward[2];
        const ang = Math.atan2(-dy * 0.4 - (fwdDot < 0 ? 10 : 0), rightDot);
        const rx = clamp(w * 0.5 + Math.cos(ang) * (w * 0.42), pad, w - pad);
        const ry = clamp(h * 0.5 + Math.sin(ang) * (h * 0.40), pad, h - pad);

        ctx.save();
        ctx.translate(rx, ry);
        ctx.rotate(ang);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(-7, -6);
        ctx.lineTo(-7, 6);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        ctx.font = '700 10px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = color;
        ctx.fillText(`${Math.round(dist)}m`, rx, ry + 16);
      }
    }

    // =======================================================================
    // HIGH-RES TACTICAL MINIMAP (#minimap-canvas, 148x148)
    // =======================================================================

    _renderMinimap() {
      const ctx = this.mctx;
      if (!ctx || !this.minimap || !this.map) return;

      const size = this.minimap.width || 148;
      const half = size * 0.5;
      const scale = (size - 12) / (this.map.halfSize * 2);

      // Map world (x, z) -> minimap (mx, my): +Z North is UP (-my), +X Left is LEFT (-mx)!
      const toMx = (wx) => half - wx * scale;
      const toMy = (wz) => half - wz * scale;

      ctx.clearRect(0, 0, size, size);
      ctx.fillStyle = 'rgba(10, 16, 30, 0.86)';
      ctx.fillRect(0, 0, size, size);

      // Subtle tactical grid
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1;
      for (let g = 1; g < 4; g++) {
        const p = (size / 4) * g;
        ctx.beginPath();
        ctx.moveTo(p, 0); ctx.lineTo(p, size);
        ctx.moveTo(0, p); ctx.lineTo(size, p);
        ctx.stroke();
      }

      // Runway strip (proving_ground)
      if (this.map.def.runway) {
        const rw = this.map.def.runway;
        const x1 = toMx(rw.x + rw.width * 0.5);
        const y1 = toMy(rw.zEnd);
        ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
        ctx.fillRect(x1, y1, rw.width * scale, (rw.zEnd - rw.zStart) * scale);
      }

      // Race track loop path
      if (this.map.def.isRaceMap && this.map.checkpoints.length > 2) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
        ctx.lineWidth = 6;
        ctx.beginPath();
        for (let i = 0; i < this.map.checkpoints.length; i++) {
          const cp = this.map.checkpoints[i];
          if (i === 0) ctx.moveTo(toMx(cp.x), toMy(cp.z));
          else ctx.lineTo(toMx(cp.x), toMy(cp.z));
        }
        ctx.closePath();
        ctx.stroke();
      }

      // Terraced ecological hills on minimap
      if (this.map.def.hills) {
        ctx.fillStyle = 'rgba(34, 197, 94, 0.28)';
        for (let i = 0; i < this.map.def.hills.length; i++) {
          const h = this.map.def.hills[i];
          const t0 = h.tiers && h.tiers[0];
          if (t0) {
            ctx.fillRect(toMx(h.x + t0.sx * 0.5), toMy(h.z + t0.sz * 0.5), t0.sx * scale, t0.sz * scale);
          }
        }
      }

      // Platforms, bridges & towers
      const drawRectList = (list, fill) => {
        if (!list) return;
        ctx.fillStyle = fill;
        for (let i = 0; i < list.length; i++) {
          const o = list[i];
          ctx.fillRect(toMx(o.x + o.sx * 0.5), toMy(o.z + o.sz * 0.5), o.sx * scale, o.sz * scale);
        }
      };
      drawRectList(this.map.def.platforms, 'rgba(100, 116, 139, 0.55)');
      drawRectList(this.map.def.bridges, 'rgba(56, 189, 248, 0.45)');
      drawRectList(this.map.def.towers, 'rgba(51, 65, 85, 0.85)');

      // Boost pads
      ctx.fillStyle = '#22d3ee';
      for (let i = 0; i < this.map.boostPads.length; i++) {
        const bp = this.map.boostPads[i];
        ctx.fillRect(toMx(bp.x) - 2, toMy(bp.z) - 2, 4, 4);
      }

      // Sandbox aerial flight rings
      if (this.mode === 'sandbox') {
        for (let i = 0; i < this.map.skyRings.length; i++) {
          const rg = this.map.skyRings[i];
          ctx.strokeStyle = rg.passed ? '#22c55e' : '#38bdf8';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(toMx(rg.x), toMy(rg.z), 3.6, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // Next race checkpoint highlight
      if (this.mode === 'race' && this.playerVehicle && this.map.checkpoints.length > 0) {
        const cp = this.map.checkpoints[this.playerVehicle.raceCp % this.map.checkpoints.length];
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(toMx(cp.x), toMy(cp.z), 4.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Pickups
      for (let i = 0; i < this.pickups.length; i++) {
        const pk = this.pickups[i];
        ctx.fillStyle = pk.type === 'repair' ? '#22c55e' : (pk.type === 'battery' ? '#38bdf8' : '#facc15');
        ctx.fillRect(toMx(pk.x) - 1.5, toMy(pk.z) - 1.5, 3, 3);
      }

      // Vehicles
      const pv = this.playerVehicle;
      for (let i = 0; i < this.vehicles.length; i++) {
        const v = this.vehicles[i];
        if (!v.alive || v === pv) continue;
        const mx = toMx(v.body.pos[0]);
        const my = toMy(v.body.pos[2]);
        const isAlly = (this.mode === 'team' && pv && v.team === pv.team);
        ctx.fillStyle = isAlly ? '#60a5fa' : (v.team === 'target' ? '#f59e0b' : '#f43f5e');
        ctx.beginPath();
        ctx.arc(mx, my, v.body.controlProfile === 'plane' || v.body.controlProfile === 'heli' ? 3.8 : 3.1, 0, Math.PI * 2);
        ctx.fill();
      }

      // Player directional chevron + camera FOV cone
      if (pv && pv.alive) {
        const px = toMx(pv.body.pos[0]);
        const py = toMy(pv.body.pos[2]);
        const fwd = global.BC_MATH.Quat.rotateVec3(pv.body.quat, [0, 0, 1]);
        // Screen angle on minimap where (-fwdX, -fwdZ) is direction
        const dirAng = Math.atan2(-fwd[2], -fwd[0]);
        const camAng = Math.atan2(-Math.cos(this.camYaw), -Math.sin(this.camYaw));

        // Subtle FOV cone
        ctx.fillStyle = 'rgba(248, 250, 252, 0.14)';
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.arc(px, py, 24, camAng - 0.45, camAng + 0.45);
        ctx.closePath();
        ctx.fill();

        // Player bright directional arrow
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(dirAng);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(6.5, 0);
        ctx.lineTo(-4.5, -4.2);
        ctx.lineTo(-2.5, 0);
        ctx.lineTo(-4.5, 4.2);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
  }

  global.BC_BATTLE = {
    BattleEngine,
  };
})(window);
