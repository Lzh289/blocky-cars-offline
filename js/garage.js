/* Blocky Cars Offline v4.0 — 3D Garage Workshop & Lobby Showcase:
 * 3-tool streamlined workflow ('place' | 'rotate' | 'remove' — custom painting removed),
 * real 3D mesh translucent ghost preview before placement (cached with proper GPU disposal),
 * click-to-cycle 6-direction rotation on newly focused blocks (前->后->左->右->上->下 + X-mirror sync),
 * direct 6-way orientation API, textured hangar turntable, X-Ray CoM/CoT/CoL indicators, and Lobby Showcase.
 */
(function (global) {
  'use strict';

  function playSfx(fnName) {
    if (global.BC_AUDIO && typeof global.BC_AUDIO[fnName] === 'function') {
      global.BC_AUDIO[fnName]();
    }
  }

  function getDirHelpers() {
    const M = global.BC_MATH || {};
    const DIR_LABELS = M.DIR_LABELS || ['朝前 (+Z)', '朝左 (+X)', '朝后 (-Z)', '朝右 (-X)', '朝上 (+Y)', '朝下 (-Y)'];
    const DIR_SHORT = M.DIR_SHORT || ['前', '左', '后', '右', '上', '下'];
    const normalizeDir = (typeof M.normalizeDir === 'function')
      ? M.normalizeDir
      : function (v) {
          let raw = (v && typeof v === 'object') ? (v.dir !== undefined ? v.dir : (v.rot || 0)) : (v || 0);
          const n = Math.floor(Number(raw) || 0);
          return (n >= 0 && n <= 5) ? n : (((n % 4) + 4) % 4);
        };
    const dirToVecLocal = (typeof M.dirToVecLocal === 'function')
      ? M.dirToVecLocal
      : function (d) {
          const tbl = [[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0], [0, 1, 0], [0, -1, 0]];
          return tbl[normalizeDir(d)].slice();
        };
    const cycleDir6 = (typeof M.cycleDir6 === 'function')
      ? M.cycleDir6
      : function (d) {
          const NEXT = [2, 3, 1, 4, 5, 0];
          return NEXT[normalizeDir(d)];
        };
    const mirrorDirX = (typeof M.mirrorDirX === 'function')
      ? M.mirrorDirX
      : function (d) {
          const MIR = [0, 3, 2, 1, 4, 5];
          return MIR[normalizeDir(d)];
        };
    return { DIR_LABELS, DIR_SHORT, normalizeDir, dirToVecLocal, cycleDir6, mirrorDirX };
  }

  class GarageEditor {
    constructor(renderer, save, callbacks) {
      this.renderer = renderer;
      this.save = save;
      this.cb = callbacks || {};

      this.tool = 'place'; // 'place' | 'rotate' | 'remove'
      this.category = 'armor';
      this.selectedPart = 'steel_block';
      this.mirrorX = true;
      this.blockDir = 0; // 0..5 (0:+Z前, 1:+X左, 2:-Z后, 3:-X右, 4:+Y上, 5:-Y下)
      this.focusedBlockKey = null;
      this.shiftHeld = false;
      this.showIndicators = true;

      this.yaw = 0.70;
      this.pitch = 0.38;
      this.distance = 14.5;
      this.lobbyAngle = 0.45;
      this.workshopTime = 0;
      this.lobbyTime = 0;

      this.hover = null;
      this.undoStack = [];
      this.redoStack = [];
      this.visuals = null;
      this.analysis = null;
      this.stats = null;
      this.platformMesh = null;

      // Cached real 3D mesh preview for pre-placement ghost (zero per-frame VBO churn)
      this._previewKey = '';
      this._previewVisuals = null;

      this.dragging = false;
      this.dragMoved = false;
      this.dragButton = 0;
      this.lastX = 0;
      this.lastY = 0;
      this.pointerX = 0;
      this.pointerY = 0;

      this._buildPlatform();
      this.rebuildVisuals();
    }

    get currentSlot() {
      return this.save.slots[this.save.activeSlot] || this.save.slots[0];
    }

    get blueprint() {
      return this.currentSlot.blocks;
    }

    /* Backward-compatible read-only alias */
    get blockRot() {
      return this.blockDir < 4 ? this.blockDir : 0;
    }

    _disposePreviewVisuals() {
      if (this._previewVisuals && typeof this._previewVisuals.dispose === 'function') {
        this._previewVisuals.dispose(this.renderer);
      }
      this._previewVisuals = null;
      this._previewKey = '';
    }

    _buildPlatform() {
      const R = global.BC_RENDERER;
      const mb = new R.MeshBuilder();
      const hex = R.hexToRgb;
      const TEX = (global.BC_TEXTURES && global.BC_TEXTURES.TEX) ? global.BC_TEXTURES.TEX : {
        NONE: -1, STEEL: 0, CARBON: 3, HAZARD: 4, ASPHALT: 10, URBAN_WALL: 11, STONE_BRICK: 14,
      };
      const setTex = (id) => { if (typeof mb.setTex === 'function') mb.setTex(id); };

      // Textured asphalt hangar floor (bright soft daylight-studio neutral tone)
      setTex(TEX.ASPHALT);
      mb.quad([-88, -0.64, -88], [-88, -0.64, 88], [88, -0.64, 88], [88, -0.64, -88], [0, 1, 0], hex('#9aa8b8'), [28, 28]);

      // Raised steel turntable slab matching X in [-5, 5] (11m), Z in [-6, 6] (13m)
      setTex(TEX.STEEL);
      mb.box(0, -0.57, 0, 13.0, 0.18, 15.0, hex('#cbd5e1'), 0, [13, 15]);

      // Industrial yellow-black HAZARD warning trim rails around turntable perimeter
      setTex(TEX.HAZARD);
      mb.box(0, -0.49,  7.48, 13.4, 0.10, 0.42, hex('#f8fafc'), 0.12, [13, 1]);
      mb.box(0, -0.49, -7.48, 13.4, 0.10, 0.42, hex('#f8fafc'), 0.12, [13, 1]);
      mb.box(-6.52, -0.49, 0, 0.42, 0.10, 14.56, hex('#f8fafc'), 0.12, [1, 14]);
      mb.box( 6.52, -0.49, 0, 0.42, 0.10, 14.56, hex('#f8fafc'), 0.12, [1, 14]);

      // Carbon-fiber textured 11x13 voxel build grid with subtle contrast & mirror axis strip
      const cA = hex('#b8c4d4');
      const cB = hex('#95a3b6');
      const cAxis = hex('#bae6fd');
      const cOrigin = hex('#fde68a');
      const GL = global.BC_DATA.GRID_LIMIT;

      setTex(TEX.CARBON);
      for (let x = GL.minX; x <= GL.maxX; x++) {
        for (let z = GL.minZ; z <= GL.maxZ; z++) {
          const isOrigin = (x === 0 && z === 0);
          const isMirrorAxis = (x === 0);
          const even = ((x + z) & 1) === 0;
          const col = isOrigin ? cOrigin : (isMirrorAxis ? cAxis : (even ? cA : cB));
          const emit = isOrigin ? 0.35 : (isMirrorAxis ? 0.10 : 0);
          mb.quad(
            [x - 0.48, -0.49, z - 0.48],
            [x - 0.48, -0.49, z + 0.48],
            [x + 0.48, -0.49, z + 0.48],
            [x + 0.48, -0.49, z - 0.48],
            [0, 1, 0], col, [1, 1], emit
          );
        }
      }

      // Forward (+Z) bright glowing directional chevron on the front lip
      setTex(TEX.NONE);
      mb.box(0, -0.46, 6.72, 2.0, 0.06, 0.34, hex('#f59e0b'), 0.85);
      mb.box(0, -0.46, 7.06, 1.0, 0.06, 0.30, hex('#fbbf24'), 0.90);

      // Sunlit hangar structural pillars (textured stone/urban wall) & overhead light beams
      setTex(TEX.URBAN_WALL);
      const pillar = hex('#b0becf');
      mb.box(-20, 5.2, -20, 3.2, 11.6, 3.2, pillar, 0, [2, 6]);
      mb.box( 20, 5.2, -20, 3.2, 11.6, 3.2, pillar, 0, [2, 6]);
      mb.box(-20, 5.2,  20, 3.2, 11.6, 3.2, pillar, 0, [2, 6]);
      mb.box( 20, 5.2,  20, 3.2, 11.6, 3.2, pillar, 0, [2, 6]);

      setTex(TEX.STONE_BRICK);
      mb.box(-20, 0.1, -20, 4.0, 1.4, 4.0, hex('#cbd5e1'), 0, [2, 1]);
      mb.box( 20, 0.1, -20, 4.0, 1.4, 4.0, hex('#cbd5e1'), 0, [2, 1]);
      mb.box(-20, 0.1,  20, 4.0, 1.4, 4.0, hex('#cbd5e1'), 0, [2, 1]);
      mb.box( 20, 0.1,  20, 4.0, 1.4, 4.0, hex('#cbd5e1'), 0, [2, 1]);

      setTex(TEX.NONE);
      mb.box(0, 9.6, -21, 36, 0.42, 0.42, hex('#7dd3fc'), 0.88);
      mb.box(0, 9.6,  21, 36, 0.42, 0.42, hex('#fde68a'), 0.88);
      mb.box(-21, 9.6, 0, 0.42, 0.42, 36, hex('#e0f2fe'), 0.72);
      mb.box( 21, 9.6, 0, 0.42, 0.42, 36, hex('#e0f2fe'), 0.72);

      this.platformMesh = mb.build(this.renderer.gl);
    }

    onEnterWorkshop(isLobby) {
      const lobby = Boolean(isLobby);
      // Soft bright daylight-hangar atmosphere so pixel-art textures pop cleanly
      this.renderer.setTheme(lobby ? {
        sky: [0.34, 0.56, 0.82],
        fog: [0.32, 0.48, 0.68],
        sun: [1.12, 1.04, 0.94],
        sunDir: [0.54, 0.85, 0.48],
        ground: [0.36, 0.42, 0.52],
        fogStart: 36,
        fogEnd: 112,
      } : {
        sky: [0.22, 0.35, 0.52],
        fog: [0.20, 0.30, 0.44],
        sun: [1.10, 1.04, 0.96],
        sunDir: [0.52, 0.86, 0.46],
        ground: [0.34, 0.40, 0.50],
        fogStart: 34,
        fogEnd: 105,
      });
      this.rebuildVisuals();
      this._emitUpdate();
      this._notifyFocus();
    }

    _computeAnalysis() {
      if (global.BC_PHYSICS && typeof global.BC_PHYSICS.analyzeVehicleLayout === 'function') {
        return global.BC_PHYSICS.analyzeVehicleLayout(this.blueprint, this.save);
      }
      // Safe fallback analysis if BC_PHYSICS is absent
      const data = global.BC_DATA;
      const blocks = this.blueprint;
      let mass = 0, cx = 0, cy = 0, cz = 0;
      let cotX = 0, cotY = 0, cotZ = 0, cotW = 0;
      let colX = 0, colY = 0, colZ = 0, colW = 0;
      let maxCruiseThrust = 0, maxBoostThrust = 0, maxRotorLift = 0, maxHoverLift = 0, wingArea = 0;
      let minY = Infinity, maxY = -Infinity, maxR = 1.5;

      for (let i = 0; i < blocks.length; i++) {
        const bk = blocks[i];
        const def = data.getPartDef(bk.t);
        mass += def.mass;
        cx += bk.x * def.mass; cy += bk.y * def.mass; cz += bk.z * def.mass;
        if (bk.y < minY) minY = bk.y;
        if (bk.y > maxY) maxY = bk.y;
        if (def.jet) {
          maxCruiseThrust += def.jet.cruiseThrust;
          maxBoostThrust += def.jet.boostThrust;
          cotX += bk.x * def.jet.cruiseThrust;
          cotY += bk.y * def.jet.cruiseThrust;
          cotZ += bk.z * def.jet.cruiseThrust;
          cotW += def.jet.cruiseThrust;
        }
        if (def.wing) {
          wingArea += def.wing.area;
          colX += bk.x * def.wing.area;
          colY += bk.y * def.wing.area;
          colZ += bk.z * def.wing.area;
          colW += def.wing.area;
        }
        if (def.rotor) {
          maxRotorLift += def.rotor.maxLift;
          const rw = def.rotor.maxLift * 0.05;
          colX += bk.x * rw; colY += bk.y * rw; colZ += bk.z * rw; colW += rw;
        }
        if (def.hover) maxHoverLift += def.hover.maxForce;
      }
      const comLocal = mass > 0 ? [cx / mass, cy / mass, cz / mass] : [0, 1, 0];
      for (let i = 0; i < blocks.length; i++) {
        const bk = blocks[i];
        const d = Math.hypot(bk.x - comLocal[0], bk.y - comLocal[1], bk.z - comLocal[2]) + 0.86;
        if (d > maxR) maxR = d;
      }
      const weight = Math.max(1, mass * 20.0);
      const stats = data.computeVehicleStats(blocks, this.save);
      return {
        mass,
        comLocal,
        inertiaLocal: [mass * 4, mass * 4, mass * 4],
        cotLocal: cotW > 0 ? [cotX / cotW, cotY / cotW, cotZ / cotW] : null,
        colLocal: colW > 0 ? [colX / colW, colY / colW, colZ / colW] : null,
        maxCruiseThrust,
        maxBoostThrust,
        maxRotorLift,
        maxHoverLift,
        wingArea,
        twr: maxCruiseThrust / weight,
        boostTwr: maxBoostThrust / weight,
        hoverRatio: maxHoverLift / weight,
        rotorRatio: maxRotorLift / weight,
        controlProfile: stats.controlProfile,
        comMinY: Number.isFinite(minY) ? minY : 0,
        comMaxY: Number.isFinite(maxY) ? maxY : 1,
        boundingRadius: maxR,
      };
    }

    rebuildVisuals() {
      if (this.visuals && typeof this.visuals.dispose === 'function') {
        this.visuals.dispose(this.renderer);
      }
      this.visuals = global.BC_PARTS_MESH.buildVehicleVisuals(
        this.renderer,
        this.blueprint,
        { garagePreview: true }
      );
      this.analysis = this._computeAnalysis();
      this.stats = global.BC_DATA.computeVehicleStats(this.blueprint, this.save);
    }

    /* Compatibility alias */
    rebuildMesh() {
      this.rebuildVisuals();
    }

    _feedback(msg) {
      if (this.cb && typeof this.cb.onFeedback === 'function') this.cb.onFeedback(msg);
    }

    _notifySelect() {
      if (this.cb && typeof this.cb.onSelectChange === 'function') this.cb.onSelectChange();
    }

    _notifyFocus() {
      if (this.cb && typeof this.cb.onFocusChange === 'function') {
        this.cb.onFocusChange(this.getFocusedBlockInfo());
      }
    }

    _emitUpdate() {
      global.BC_DATA.persistSave(this.save);
      this.analysis = this._computeAnalysis();
      this.stats = global.BC_DATA.computeVehicleStats(this.blueprint, this.save);
      if (this.cb && typeof this.cb.onBlueprintChange === 'function') {
        this.cb.onBlueprintChange(this.stats, this.analysis);
      }
    }

    /* ===== Focus & 6-Direction Orientation API ===== */

    _getFocusedBlockIndex() {
      if (!this.focusedBlockKey) return -1;
      const data = global.BC_DATA;
      const blocks = this.blueprint;
      for (let i = 0; i < blocks.length; i++) {
        const bk = blocks[i];
        if (bk && bk.t !== 'core' && data.blockKey(bk.x, bk.y, bk.z) === this.focusedBlockKey) {
          return i;
        }
      }
      this.focusedBlockKey = null;
      return -1;
    }

    getFocusedBlockInfo() {
      const H = getDirHelpers();
      const data = global.BC_DATA;
      const idx = this._getFocusedBlockIndex();
      if (idx < 0) return null;

      const bk = this.blueprint[idx];
      const def = data.getPartDef(bk.t);
      const dir = H.normalizeDir(bk);
      const isMirrorPaired = Boolean(
        this.mirrorX && bk.x !== 0 &&
        this.blueprint.some((o, i) => i !== idx && o.x === -bk.x && o.y === bk.y && o.z === bk.z && o.t !== 'core')
      );
      return {
        key: this.focusedBlockKey,
        blockIndex: idx,
        partId: bk.t,
        partName: def.name,
        dir,
        dirLabel: H.DIR_LABELS[dir],
        dirShort: H.DIR_SHORT[dir],
        isMirrorPaired,
        isDefaultPlacement: false,
      };
    }

    setFocusedBlockDir(dir) {
      const H = getDirHelpers();
      const data = global.BC_DATA;
      const newDir = H.normalizeDir(dir);
      this.blockDir = newDir;

      const idx = this._getFocusedBlockIndex();
      if (idx >= 0) {
        const blocks = this.blueprint;
        const bk = blocks[idx];
        const prevDir = H.normalizeDir(bk);
        const def = data.getPartDef(bk.t);

        if (prevDir !== newDir) {
          this._pushUndo();
          bk.dir = newDir;
          bk.rot = newDir < 4 ? newDir : 0;

          if (this.mirrorX && bk.x !== 0) {
            const mIdx = blocks.findIndex(
              (o, i) => i !== idx && o.x === -bk.x && o.y === bk.y && o.z === bk.z && o.t !== 'core'
            );
            if (mIdx >= 0) {
              const mDir = H.mirrorDirX(newDir);
              blocks[mIdx].dir = mDir;
              blocks[mIdx].rot = mDir < 4 ? mDir : 0;
            }
          }

          this.rebuildVisuals();
          this._emitUpdate();
        }
        playSfx('click');
        this._feedback(`【${def.name}】已旋转为：${H.DIR_LABELS[newDir]}`);
      } else {
        playSfx('click');
        this._feedback(`预设放置朝向：${H.DIR_LABELS[newDir]}`);
      }

      this._updateHover();
      this._notifyFocus();
      this._notifySelect();
    }

    cycleFocusedBlockDir() {
      const H = getDirHelpers();
      const idx = this._getFocusedBlockIndex();
      const curDir = idx >= 0 ? H.normalizeDir(this.blueprint[idx]) : H.normalizeDir(this.blockDir);
      const nextDir = H.cycleDir6(curDir);
      this.setFocusedBlockDir(nextDir);
    }

    setShiftHeld(held) {
      const next = Boolean(held);
      if (this.shiftHeld === next) return;
      this.shiftHeld = next;
      this._updateHover();
    }

    /* ===== Slot / Blueprint / Tool Management ===== */

    selectSlot(index) {
      if (index < 0 || index >= this.save.slots.length) return;
      this.save.activeSlot = index;
      this.undoStack = [];
      this.redoStack = [];
      this.focusedBlockKey = null;
      this._disposePreviewVisuals();
      this.rebuildVisuals();
      this._emitUpdate();
      this._notifySelect();
      this._notifyFocus();
      playSfx('click');
      this._feedback(`已切换至车位 ${index + 1}：${this.currentSlot.name}`);
    }

    renameSlot(name) {
      if (typeof name !== 'string') return;
      const trimmed = name.trim().slice(0, 24);
      if (!trimmed) return;
      this.currentSlot.name = trimmed;
      this._emitUpdate();
      this._feedback(`载具已重命名为：${trimmed}`);
    }

    resetSlotTemplate() {
      const data = global.BC_DATA;
      const idx = this.save.activeSlot;
      const tpl = data.DEFAULT_SLOTS[idx] || data.DEFAULT_SLOTS[0];
      this._pushUndo();
      this.currentSlot.blocks = data.cloneBlocks(tpl.blocks);
      this.currentSlot.name = tpl.name;
      this.currentSlot.desc = tpl.desc || '';
      this.focusedBlockKey = null;
      this.rebuildVisuals();
      this._emitUpdate();
      this._notifyFocus();
      playSfx('place');
      this._feedback(`已恢复车位默认预设：${tpl.name}`);
    }

    clearToCore() {
      const data = global.BC_DATA;
      const coreDef = data.getPartDef('core');
      const steelDef = data.getPartDef('steel_block');
      this._pushUndo();
      this.currentSlot.blocks = [
        { x: 0, y: 1, z: 0, t: 'core', c: coreDef.defaultColor, dir: 0, rot: 0, flip: false },
        { x: 0, y: 0, z: 0, t: 'steel_block', c: steelDef.defaultColor, dir: 0, rot: 0, flip: false },
      ];
      this.focusedBlockKey = null;
      this.rebuildVisuals();
      this._emitUpdate();
      this._notifyFocus();
      playSfx('remove');
      this._feedback('已清空为核心底盘，点击方块表面自由拼装');
    }

    _pushUndo() {
      this.undoStack.push(global.BC_DATA.cloneBlocks(this.blueprint));
      if (this.undoStack.length > 50) this.undoStack.shift();
      this.redoStack = [];
    }

    undo() {
      if (this.undoStack.length === 0) {
        this._feedback('没有可撤销的操作');
        return;
      }
      this.redoStack.push(global.BC_DATA.cloneBlocks(this.blueprint));
      this.currentSlot.blocks = this.undoStack.pop();
      this._getFocusedBlockIndex(); // auto-clears stale focus
      this.rebuildVisuals();
      this._emitUpdate();
      this._updateHover();
      this._notifyFocus();
      playSfx('click');
      this._feedback('已撤销上一步操作');
    }

    redo() {
      if (this.redoStack.length === 0) {
        this._feedback('没有可重做的操作');
        return;
      }
      this.undoStack.push(global.BC_DATA.cloneBlocks(this.blueprint));
      this.currentSlot.blocks = this.redoStack.pop();
      this._getFocusedBlockIndex();
      this.rebuildVisuals();
      this._emitUpdate();
      this._updateHover();
      this._notifyFocus();
      playSfx('click');
      this._feedback('已重做操作');
    }

    setTool(tool) {
      const normalized = (tool === 'delete') ? 'remove' : tool;
      if (!['place', 'rotate', 'remove'].includes(normalized)) return;
      this.tool = normalized;
      if (normalized !== 'place') this._disposePreviewVisuals();
      playSfx('click');
      this._updateHover();
      this._notifySelect();
      this._notifyFocus();
    }

    setCategory(catId) {
      this.category = catId;
      playSfx('click');
      this._notifySelect();
    }

    setPart(partId) {
      const data = global.BC_DATA;
      const def = data.PART_TYPES[partId];
      if (!def || !def.buildable) return;
      if (!this.save.unlockedParts.includes(partId)) {
        const res = global.BC_PROGRESSION.unlockPart(this.save, partId);
        this._feedback(res.msg);
        if (!res.ok) return;
        this._emitUpdate();
      }
      this.selectedPart = partId;
      this.category = def.cat;
      this.tool = 'place';
      this.focusedBlockKey = null;
      this._disposePreviewVisuals();
      this._updateHover();
      this._notifySelect();
      this._notifyFocus();
    }

    toggleMirror() {
      this.mirrorX = !this.mirrorX;
      this._disposePreviewVisuals();
      playSfx('click');
      this._feedback(this.mirrorX ? '已开启 X 轴左右对称搭建与镜像旋转' : '已关闭左右对称搭建');
      this._notifySelect();
      this._notifyFocus();
    }

    rotateBlock() {
      this.cycleFocusedBlockDir();
    }

    toggleIndicators() {
      this.showIndicators = !this.showIndicators;
      playSfx('click');
      this._feedback(this.showIndicators ? '已显示 3D 物理中心指示器 (CoM / CoT / CoL)' : '已隐藏 3D 物理中心指示器');
      this._notifySelect();
    }

    exportCurrentSlot() {
      return global.BC_DATA.exportBlueprint(this.currentSlot);
    }

    importIntoCurrentSlot(jsonStr) {
      const res = global.BC_DATA.importBlueprint(jsonStr);
      if (!res.ok) {
        this._feedback(res.msg);
        return res;
      }
      this._pushUndo();
      this.currentSlot.name = res.slot.name;
      this.currentSlot.desc = res.slot.desc;
      this.currentSlot.blocks = res.slot.blocks;
      this.focusedBlockKey = null;
      this._disposePreviewVisuals();
      this.rebuildVisuals();
      this._emitUpdate();
      this._notifyFocus();
      playSfx('place');
      const msg = `成功导入蓝图【${res.slot.name}】（共 ${res.slot.blocks.length} 块）`;
      this._feedback(msg);
      return { ok: true, msg };
    }

    /* ===== Pointer & Camera Input ===== */

    handlePointerDown(x, y, button, shiftKey) {
      if (typeof shiftKey === 'boolean') this.shiftHeld = shiftKey;
      this.dragging = true;
      this.dragMoved = false;
      this.dragButton = button || 0;
      this.lastX = x;
      this.lastY = y;
      this.pointerX = x;
      this.pointerY = y;
    }

    handlePointerMove(x, y, shiftKey) {
      if (typeof shiftKey === 'boolean') this.shiftHeld = shiftKey;
      this.pointerX = x;
      this.pointerY = y;
      if (this.dragging) {
        const dx = x - this.lastX;
        const dy = y - this.lastY;
        if (Math.hypot(dx, dy) > 2.5) this.dragMoved = true;
        if (this.dragMoved) {
          this.yaw -= dx * 0.0085;
          this.pitch = Math.max(0.06, Math.min(1.32, this.pitch + dy * 0.007));
        }
        this.lastX = x;
        this.lastY = y;
      } else {
        this._updateHover();
      }
    }

    handlePointerUp(x, y, button, shiftKey) {
      if (typeof shiftKey === 'boolean') this.shiftHeld = shiftKey;
      if (!this.dragging) return;
      this.dragging = false;
      this.pointerX = x;
      this.pointerY = y;
      const btn = (button === undefined) ? this.dragButton : button;
      if (!this.dragMoved) {
        this._updateHover();
        if (btn === 2) {
          this._deleteHovered();
        } else if (btn === 0 && this.hover) {
          if (this.hover.action === 'rotate_focused') {
            this.cycleFocusedBlockDir();
          } else if (this.hover.action === 'rotate') {
            this._rotateHovered();
          } else if (this.hover.action === 'remove') {
            this._deleteHovered();
          } else if (this.hover.action === 'place') {
            this._placeHovered();
          }
        }
      }
    }

    handleWheel(deltaY) {
      this.distance = Math.max(6.0, Math.min(28.0, this.distance + deltaY * 0.012));
    }

    _inBounds(x, y, z) {
      const GL = global.BC_DATA.GRID_LIMIT;
      return x >= GL.minX && x <= GL.maxX &&
             y >= GL.minY && y <= GL.maxY &&
             z >= GL.minZ && z <= GL.maxZ;
    }

    _validatePlacement(x, y, z) {
      const data = global.BC_DATA;
      if (!this._inBounds(x, y, z)) return { valid: false, reason: '超出建造网格边界' };
      const blocks = this.blueprint;
      if (blocks.length >= data.MAX_BLOCKS) {
        return { valid: false, reason: `单台载具最多安装 ${data.MAX_BLOCKS} 个方块` };
      }
      const targetKey = data.blockKey(x, y, z);
      const dirs = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
      const occupied = new Set();
      for (let i = 0; i < blocks.length; i++) {
        occupied.add(data.blockKey(blocks[i].x, blocks[i].y, blocks[i].z));
      }
      if (occupied.has(targetKey)) return { valid: false, reason: '该网格位置已被占用' };
      const adj = dirs.some(([dx, dy, dz]) => occupied.has(data.blockKey(x + dx, y + dy, z + dz)));
      if (!adj) return { valid: false, reason: '新方块必须与核心驾驶舱相连（禁止悬空）' };
      return { valid: true };
    }

    _updateHover() {
      const ray = this.renderer.screenToRay(this.pointerX, this.pointerY);
      const blocks = this.blueprint;
      const data = global.BC_DATA;
      let bestT = Infinity, bestIdx = -1, bestNormal = null;

      for (let i = 0; i < blocks.length; i++) {
        const bk = blocks[i];
        const hit = this.renderer.raycastBox(
          ray,
          bk.x - 0.5, bk.y - 0.5, bk.z - 0.5,
          bk.x + 0.5, bk.y + 0.5, bk.z + 0.5
        );
        if (hit && hit.t < bestT) {
          bestT = hit.t;
          bestIdx = i;
          bestNormal = hit.normal;
        }
      }

      if (this.tool === 'place') {
        if (bestIdx >= 0) {
          const bk = blocks[bestIdx];
          const bkKey = data.blockKey(bk.x, bk.y, bk.z);
          // Hovering newly focused non-core block without Shift -> click rotates in place!
          if (this.focusedBlockKey && bkKey === this.focusedBlockKey && bk.t !== 'core' && !this.shiftHeld) {
            this.hover = {
              action: 'rotate_focused',
              x: bk.x, y: bk.y, z: bk.z,
              hitIdx: bestIdx,
              valid: true,
            };
            return;
          }
          const nx = bk.x + Math.round(bestNormal[0]);
          const ny = bk.y + Math.round(bestNormal[1]);
          const nz = bk.z + Math.round(bestNormal[2]);
          const check = this._validatePlacement(nx, ny, nz);
          this.hover = {
            action: 'place',
            x: nx, y: ny, z: nz,
            hitIdx: bestIdx,
            valid: check.valid,
            reason: check.reason || '',
          };
          return;
        }

        const pl = this.renderer.intersectPlaneY(ray, -0.49);
        if (pl) {
          const tx = Math.round(pl[0]);
          const tz = Math.round(pl[2]);
          if (this._inBounds(tx, 0, tz)) {
            const check = this._validatePlacement(tx, 0, tz);
            this.hover = {
              action: 'place',
              x: tx, y: 0, z: tz,
              hitIdx: -1,
              valid: check.valid,
              reason: check.reason || '',
            };
            return;
          }
        }
        this.hover = null;
        return;
      }

      if (bestIdx >= 0) {
        const bk = blocks[bestIdx];
        this.hover = {
          action: this.tool, // 'rotate' | 'remove'
          x: bk.x, y: bk.y, z: bk.z,
          hitIdx: bestIdx,
          valid: bk.t !== 'core',
        };
        return;
      }
      this.hover = null;
    }

    _placeHovered() {
      if (!this.hover || this.hover.action !== 'place') return;
      const data = global.BC_DATA;
      const H = getDirHelpers();
      const def = data.PART_TYPES[this.selectedPart];
      if (!def || !def.buildable) return;
      if (!this.save.unlockedParts.includes(this.selectedPart)) {
        this._feedback(`部件【${def.name}】尚未解锁`);
        return;
      }

      const dir = H.normalizeDir(this.blockDir);
      const targets = [{
        x: this.hover.x, y: this.hover.y, z: this.hover.z,
        dir,
      }];
      if (this.mirrorX && this.hover.x !== 0) {
        targets.push({
          x: -this.hover.x, y: this.hover.y, z: this.hover.z,
          dir: H.mirrorDirX(dir),
        });
      }

      const blocks = this.blueprint;
      if (blocks.length + targets.length > data.MAX_BLOCKS) {
        this._feedback(`单台载具最多安装 ${data.MAX_BLOCKS} 个方块`);
        return;
      }

      const dirs = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
      const occupied = new Set(blocks.map((bk) => data.blockKey(bk.x, bk.y, bk.z)));
      const toAdd = [];

      for (let i = 0; i < targets.length; i++) {
        const t = targets[i];
        if (!this._inBounds(t.x, t.y, t.z)) {
          if (i === 0) this._feedback('超出建造网格边界');
          continue;
        }
        const k = data.blockKey(t.x, t.y, t.z);
        if (occupied.has(k)) continue;
        const adjExisting = dirs.some(([dx, dy, dz]) => occupied.has(data.blockKey(t.x + dx, t.y + dy, t.z + dz)));
        if (!adjExisting) {
          if (i === 0) {
            this._feedback('新方块必须与核心驾驶舱相连（禁止悬空）');
            return;
          }
          continue;
        }
        toAdd.push({
          x: t.x, y: t.y, z: t.z,
          t: this.selectedPart,
          c: def.defaultColor,
          dir: t.dir,
          rot: t.dir < 4 ? t.dir : 0,
          flip: false,
        });
        occupied.add(k);
      }

      if (toAdd.length === 0) return;
      this._pushUndo();
      for (let i = 0; i < toAdd.length; i++) blocks.push(toAdd[i]);

      // Focus the newly placed primary block so immediate re-click cycles its 6-way orientation!
      this.focusedBlockKey = data.blockKey(toAdd[0].x, toAdd[0].y, toAdd[0].z);
      this.rebuildVisuals();
      this._emitUpdate();
      playSfx('place');
      this._updateHover();
      this._notifyFocus();
      this._feedback(`已放置【${def.name}】(${H.DIR_SHORT[dir]}) — 原地再点可切换 6 向朝向`);
    }

    _rotateHovered() {
      if (!this.hover || this.hover.hitIdx < 0) return;
      const data = global.BC_DATA;
      const bk = this.blueprint[this.hover.hitIdx];
      if (!bk) return;
      if (bk.t === 'core') {
        this._feedback('核心驾驶舱保持朝前 (+Z)，不可旋转');
        return;
      }
      this.focusedBlockKey = data.blockKey(bk.x, bk.y, bk.z);
      this.cycleFocusedBlockDir();
    }

    _deleteHovered() {
      if (!this.hover || this.hover.hitIdx < 0) return;
      const data = global.BC_DATA;
      const blocks = this.blueprint;
      const bk = blocks[this.hover.hitIdx];
      if (!bk) return;
      if (bk.t === 'core') {
        this._feedback('核心驾驶舱不可拆除');
        return;
      }

      const rmIndices = [this.hover.hitIdx];
      if (this.mirrorX && bk.x !== 0) {
        const mIdx = blocks.findIndex(
          (o, idx) => idx !== this.hover.hitIdx && o.x === -bk.x && o.y === bk.y && o.z === bk.z && o.t !== 'core'
        );
        if (mIdx >= 0) rmIndices.push(mIdx);
      }

      if (!data.isConnectedWithout(blocks, rmIndices)) {
        this._feedback('无法拆除：会导致外侧方块与核心断开悬空');
        return;
      }

      this._pushUndo();
      let focusCleared = false;
      rmIndices.sort((a, b) => b - a);
      for (let i = 0; i < rmIndices.length; i++) {
        const rmBk = blocks[rmIndices[i]];
        if (this.focusedBlockKey && data.blockKey(rmBk.x, rmBk.y, rmBk.z) === this.focusedBlockKey) {
          this.focusedBlockKey = null;
          focusCleared = true;
        }
        blocks.splice(rmIndices[i], 1);
      }
      this.rebuildVisuals();
      this._emitUpdate();
      playSfx('remove');
      this._updateHover();
      if (focusCleared) this._notifyFocus();
    }

    /* ===== Real 3D Pre-Placement Ghost & Hover Overlays ===== */

    _ensurePreviewVisuals(hx, hy, hz) {
      const data = global.BC_DATA;
      const H = getDirHelpers();
      const def = data.getPartDef(this.selectedPart);
      const dir = H.normalizeDir(this.blockDir);
      const useMirror = Boolean(this.mirrorX && hx !== 0 && this._inBounds(-hx, hy, hz));
      const key = `${this.selectedPart}|${hx},${hy},${hz}|${dir}|${useMirror ? 1 : 0}`;
      if (key === this._previewKey && this._previewVisuals) {
        return this._previewVisuals;
      }
      this._disposePreviewVisuals();
      const previewBlocks = [{
        x: hx, y: hy, z: hz,
        t: this.selectedPart,
        c: def.defaultColor,
        dir,
        rot: dir < 4 ? dir : 0,
        flip: false,
      }];
      if (useMirror) {
        const mDir = H.mirrorDirX(dir);
        previewBlocks.push({
          x: -hx, y: hy, z: hz,
          t: this.selectedPart,
          c: def.defaultColor,
          dir: mDir,
          rot: mDir < 4 ? mDir : 0,
          flip: false,
        });
      }
      this._previewVisuals = global.BC_PARTS_MESH.buildVehicleVisuals(
        this.renderer,
        previewBlocks,
        { garagePreview: true }
      );
      this._previewKey = key;
      return this._previewVisuals;
    }

    _drawHoverOverlay() {
      if (!this.hover) return;
      const r = this.renderer;
      const M = global.BC_MATH;
      const H = getDirHelpers();
      const hx = this.hover.x, hy = this.hover.y, hz = this.hover.z;

      if (this.hover.action === 'place') {
        if (!this._inBounds(hx, hy, hz)) return;
        const pv = this._ensurePreviewVisuals(hx, hy, hz);
        const valid = Boolean(this.hover.valid);
        const tint = valid ? [0.68, 1.0, 0.86] : [1.0, 0.35, 0.35];

        if (pv) {
          global.BC_PARTS_MESH.drawVehicleVisuals(
            r,
            pv,
            { blueprintOriginWorld: [0, 0, 0], quat: M.Quat.identity() },
            { time: this.workshopTime, jetThrottle: 0.2, rotorAngle: this.workshopTime * 3.0, rotorRpm: 0.2 },
            { alpha: 0.60, tint }
          );
        }

        // Direction arrow on preview so player immediately sees 6-way facing before clicking
        const arrowColor = valid ? [0.20, 0.96, 0.72] : [1.0, 0.32, 0.32];
        const dir = H.normalizeDir(this.blockDir);
        const gl = r.gl;
        const hasDepth = Boolean(gl && typeof gl.disable === 'function' && typeof gl.enable === 'function' && gl.DEPTH_TEST !== undefined);
        if (hasDepth) gl.disable(gl.DEPTH_TEST);
        try {
          this._drawArrow([hx, hy, hz], H.dirToVecLocal(dir), 1.35, arrowColor);
          if (this.mirrorX && hx !== 0 && this._inBounds(-hx, hy, hz)) {
            this._drawArrow([-hx, hy, hz], H.dirToVecLocal(H.mirrorDirX(dir)), 1.35, arrowColor);
          }
        } finally {
          if (hasDepth) gl.enable(gl.DEPTH_TEST);
        }
        return;
      }

      if (this.hover.action === 'rotate_focused' || this.hover.action === 'rotate') {
        const bk = this.blueprint[this.hover.hitIdx];
        if (!bk) return;
        const canRot = bk.t !== 'core';
        const boxCol = canRot ? [0.18, 0.88, 1.0] : [1.0, 0.45, 0.25];
        const arrowCol = [1.0, 0.84, 0.18];
        const dir = H.normalizeDir(bk);
        const gl = r.gl;
        const hasDepth = Boolean(gl && typeof gl.disable === 'function' && typeof gl.enable === 'function' && gl.DEPTH_TEST !== undefined);

        r.drawCube(hx, hy, hz, 1.08, 1.08, 1.08, boxCol, { alpha: 0.30, unlit: true, depthWrite: false, bevel: 0 });
        if (canRot) {
          if (hasDepth) gl.disable(gl.DEPTH_TEST);
          try {
            this._drawArrow([hx, hy, hz], H.dirToVecLocal(dir), 1.55, arrowCol);
            if (this.mirrorX && hx !== 0) {
              const mBk = this.blueprint.find((o, i) => i !== this.hover.hitIdx && o.x === -hx && o.y === hy && o.z === hz && o.t !== 'core');
              if (mBk) {
                r.drawCube(-hx, hy, hz, 1.06, 1.06, 1.06, boxCol, { alpha: 0.22, unlit: true, depthWrite: false, bevel: 0 });
                this._drawArrow([-hx, hy, hz], H.dirToVecLocal(H.normalizeDir(mBk)), 1.55, arrowCol);
              }
            }
          } finally {
            if (hasDepth) gl.enable(gl.DEPTH_TEST);
          }
        }
        return;
      }

      if (this.hover.action === 'remove') {
        const drawDel = (x, y, z) => {
          r.drawCube(x, y, z, 1.08, 1.08, 1.08, [1.0, 0.24, 0.30], { alpha: 0.46, unlit: true, depthWrite: false, bevel: 0 });
        };
        drawDel(hx, hy, hz);
        if (this.mirrorX && hx !== 0) {
          const mBk = this.blueprint.find((o, i) => i !== this.hover.hitIdx && o.x === -hx && o.y === hy && o.z === hz && o.t !== 'core');
          if (mBk) drawDel(-hx, hy, hz);
        }
      }
    }

    /* ===== 3D X-Ray Physics Center Indicators (CoM / CoT / CoL) ===== */

    _computeNetThrustDir() {
      const blocks = this.blueprint;
      const data = global.BC_DATA;
      const H = getDirHelpers();
      let tx = 0, ty = 0, tz = 0;
      for (let i = 0; i < blocks.length; i++) {
        const bk = blocks[i];
        const def = data.getPartDef(bk.t);
        if (!def.jet) continue;
        const d = H.dirToVecLocal(H.normalizeDir(bk));
        const w = def.jet.cruiseThrust;
        tx += d[0] * w;
        ty += d[1] * w;
        tz += d[2] * w;
      }
      const len = Math.hypot(tx, ty, tz);
      if (len < 1e-4) return [0, 0, 1];
      return [tx / len, ty / len, tz / len];
    }

    _drawArrow(origin, dir, length, rgb) {
      const r = this.renderer;
      const M = global.BC_MATH;
      const shaftLen = Math.max(0.25, length - 0.38);
      const mid = [
        origin[0] + dir[0] * (shaftLen * 0.5),
        origin[1] + dir[1] * (shaftLen * 0.5),
        origin[2] + dir[2] * (shaftLen * 0.5),
      ];
      const tip = [
        origin[0] + dir[0] * shaftLen,
        origin[1] + dir[1] * shaftLen,
        origin[2] + dir[2] * shaftLen,
      ];

      // Build quaternion aligning local +Z with dir (handles vertical +/-Y cleanly too!)
      const yaw = Math.atan2(dir[0], dir[2]);
      const horiz = Math.hypot(dir[0], dir[2]);
      const pitch = -Math.atan2(dir[1], horiz);
      const shaftQuat = M.Quat.fromEuler(yaw, pitch, 0);

      r.drawCube(mid[0], mid[1], mid[2], 0.11, 0.11, shaftLen, rgb, {
        quat: shaftQuat, unlit: true, alpha: 0.92, depthWrite: false, bevel: 0,
      });

      // Unit cone base sits at local (0,0,0) and apex points along local +Z
      r.drawCone(tip[0], tip[1], tip[2], 0.24, 0.48, rgb, {
        quat: shaftQuat, unlit: true, alpha: 0.96, depthWrite: false, bevel: 0,
      });
    }

    _drawPhysicsIndicators() {
      if (!this.showIndicators || !this.analysis) return;
      const r = this.renderer;
      const gl = r.gl;
      const a = this.analysis;
      const pulse = 1.0 + 0.08 * Math.sin(this.workshopTime * 4.5);

      // X-Ray overlay pass: disable depth test so CoM / CoT / CoL inside solid armor remain 100% visible
      const hasDepthControl = Boolean(
        gl && typeof gl.disable === 'function' && typeof gl.enable === 'function' && gl.DEPTH_TEST !== undefined
      );
      if (hasDepthControl) gl.disable(gl.DEPTH_TEST);

      try {
        const amber = [1.0, 0.68, 0.10];
        const cyan = [0.08, 0.88, 1.0];
        const emerald = [0.12, 0.94, 0.56];
        const white = [1.0, 1.0, 1.0];

        // Pass 1: Reference lines & soft halos
        if (a.comLocal) {
          const [cx, cy, cz] = a.comLocal;
          const plumbH = Math.max(0.05, cy - (-0.48));
          r.drawCube(cx, -0.48 + plumbH * 0.5, cz, 0.06, plumbH, 0.06, amber, { unlit: true, alpha: 0.72, depthWrite: false, bevel: 0 });
          r.drawCube(cx, -0.46, cz, 0.46, 0.04, 0.46, amber, { unlit: true, alpha: 0.88, depthWrite: false, bevel: 0 });
          r.drawCube(cx, cy, cz, 2.4, 0.045, 0.045, amber, { unlit: true, alpha: 0.55, depthWrite: false, bevel: 0 });
          r.drawSphere(cx, cy, cz, 0.54 * pulse, amber, { unlit: true, alpha: 0.26, depthWrite: false });
        }
        if (a.cotLocal) {
          const [tx, ty, tz] = a.cotLocal;
          r.drawSphere(tx, ty, tz, 0.46 * pulse, cyan, { unlit: true, alpha: 0.24, depthWrite: false });
        }
        if (a.colLocal) {
          const [lx, ly, lz] = a.colLocal;
          r.drawCube(lx, ly, lz, 2.6, 0.045, 0.045, emerald, { unlit: true, alpha: 0.58, depthWrite: false, bevel: 0 });
          r.drawSphere(lx, ly, lz, 0.46 * pulse, emerald, { unlit: true, alpha: 0.24, depthWrite: false });
        }

        // Pass 2: High-contrast vector arrows & bright core spheres
        if (a.cotLocal) {
          const [tx, ty, tz] = a.cotLocal;
          const thrustDir = this._computeNetThrustDir();
          this._drawArrow([tx, ty, tz], thrustDir, 2.2, cyan);
          r.drawSphere(tx, ty, tz, 0.28 * pulse, cyan, { unlit: true, alpha: 0.94, depthWrite: false });
          r.drawSphere(tx, ty, tz, 0.11, white, { unlit: true, alpha: 0.92, depthWrite: false });
        }

        if (a.colLocal) {
          const [lx, ly, lz] = a.colLocal;
          this._drawArrow([lx, ly, lz], [0, 1, 0], 1.95, emerald);
          r.drawSphere(lx, ly, lz, 0.28 * pulse, emerald, { unlit: true, alpha: 0.94, depthWrite: false });
          r.drawSphere(lx, ly, lz, 0.11, white, { unlit: true, alpha: 0.92, depthWrite: false });
        }

        if (a.comLocal) {
          const [cx, cy, cz] = a.comLocal;
          r.drawSphere(cx, cy, cz, 0.34 * pulse, amber, { unlit: true, alpha: 0.95, depthWrite: false });
          r.drawSphere(cx, cy, cz, 0.13, white, { unlit: true, alpha: 0.95, depthWrite: false });
        }
      } finally {
        if (hasDepthControl) gl.enable(gl.DEPTH_TEST);
      }
    }

    /* ===== Idle Animation State Builder ===== */

    _buildIdleAnimState(time, isLobby) {
      const blocks = this.blueprint;
      const data = global.BC_DATA;
      const hoverStates = {};
      for (let i = 0; i < blocks.length; i++) {
        const def = data.getPartDef(blocks[i].t);
        if (def.hover) {
          hoverStates[i] = {
            thrustRatio: isLobby ? (0.55 + 0.15 * Math.sin(time * 3.5 + i)) : 0.28,
            groundDist: 1.25,
          };
        }
      }
      return {
        time,
        hoverStates,
        jetThrottle: isLobby ? (0.30 + 0.10 * Math.sin(time * 3.8)) : 0.14,
        boostActive: false,
        rotorAngle: time * (isLobby ? 11.0 : 4.2),
        rotorRpm: isLobby ? 0.55 : 0.25,
        gearRetract: 0,
        shieldRatio: (isLobby && this.stats && this.stats.shieldMax > 0)
          ? (0.30 + 0.08 * Math.sin(time * 2.2))
          : 0,
        flash: 0,
        boundingRadius: this.analysis ? this.analysis.boundingRadius : 4.0,
      };
    }

    /* ===== Workshop Render ===== */

    renderWorkshop(dt) {
      const step = Number.isFinite(dt) ? Math.min(0.1, Math.max(0, dt)) : 0.016;
      this.workshopTime += step;

      const r = this.renderer;
      const M = global.BC_MATH;
      const target = [0, 1.4, 0];
      const eye = [
        Math.sin(this.yaw) * Math.cos(this.pitch) * this.distance,
        target[1] + Math.sin(this.pitch) * this.distance,
        Math.cos(this.yaw) * Math.cos(this.pitch) * this.distance,
      ];
      r.setCamera(eye, target, 46);
      r.beginFrame();

      const ident = M.Mat4.identity();
      r.drawMesh(this.platformMesh, ident, { bevel: 0.25 });
      const rad = this.analysis ? Math.max(4.5, this.analysis.boundingRadius * 1.9) : 8.4;
      r.drawShadow(0, -0.485, 0, rad, rad, 0.34);

      if (this.visuals) {
        global.BC_PARTS_MESH.drawVehicleVisuals(
          r,
          this.visuals,
          { blueprintOriginWorld: [0, 0, 0], quat: M.Quat.identity() },
          this._buildIdleAnimState(this.workshopTime, false)
        );
      }

      // Draw real 3D pre-placement ghost / focus-rotate arrow / remove highlight
      this._drawHoverOverlay();

      // Draw real-time 3D X-Ray CoM / CoT / CoL engineering balance indicators
      this._drawPhysicsIndicators();
    }

    /* ===== Lobby Rotating 3D Showcase Turntable ===== */

    renderLobbyShowcase(dt) {
      const step = Number.isFinite(dt) ? Math.min(0.1, Math.max(0, dt)) : 0.016;
      this.lobbyTime += step;
      this.lobbyAngle += step * 0.34;

      const r = this.renderer;
      const M = global.BC_MATH;

      const boundR = this.analysis ? Math.max(3.6, this.analysis.boundingRadius) : 4.5;
      const camDist = Math.max(11.5, Math.min(18.5, boundR * 2.65 + 2.2));
      const camY = Math.max(4.2, boundR * 0.92 + 1.2);
      const targetY = this.analysis ? Math.max(1.1, Math.min(2.2, this.analysis.comLocal[1] + 0.35)) : 1.35;

      const eye = [
        Math.sin(0.32) * camDist,
        camY,
        Math.cos(0.32) * camDist,
      ];
      r.setCamera(eye, [0, targetY, 0], 44);
      r.beginFrame();

      const ident = M.Mat4.identity();
      r.drawMesh(this.platformMesh, ident, { bevel: 0.25 });
      r.drawShadow(0, -0.485, 0, boundR * 2.1, boundR * 2.1, 0.34);

      if (this.visuals) {
        const quat = M.Quat.fromEuler(this.lobbyAngle, 0, 0);
        const profile = this.stats ? this.stats.controlProfile : 'ground';
        const bobY = (profile === 'hover') ? (0.35 + 0.10 * Math.sin(this.lobbyTime * 2.4)) : 0;
        global.BC_PARTS_MESH.drawVehicleVisuals(
          r,
          this.visuals,
          { blueprintOriginWorld: [0, bobY, 0], quat },
          this._buildIdleAnimState(this.lobbyTime, true)
        );
      }
    }
  }

  global.BC_GARAGE = {
    GarageEditor,
  };
})(window);
