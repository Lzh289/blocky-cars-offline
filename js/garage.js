/* Blocky Cars Offline v3.0 — 3D Garage Workshop & Lobby Showcase:
 * 6 slots, X-axis symmetry (with smart rot mirroring), R 90° rotation, F vertical flip,
 * eyedropper pick tool, undo/redo, JSON blueprint I/O,
 * real-time 3D CoM (amber) / CoT (cyan arrow) / CoL (emerald arrow) physics indicators,
 * and animated 3D Lobby Showcase turntable.
 */
(function (global) {
  'use strict';

  function playSfx(fnName) {
    if (global.BC_AUDIO && typeof global.BC_AUDIO[fnName] === 'function') {
      global.BC_AUDIO[fnName]();
    }
  }

  /* Mirror a block's yaw rotation across the X = 0 symmetry plane:
   * rot 0 (+Z) -> 0, rot 2 (-Z) -> 2, rot 1 (+X left) <-> rot 3 (-X right) */
  function mirrorRot(rot) {
    const r = (rot | 0) & 3;
    if (r === 1) return 3;
    if (r === 3) return 1;
    return r;
  }

  class GarageEditor {
    constructor(renderer, save, callbacks) {
      this.renderer = renderer;
      this.save = save;
      this.cb = callbacks || {};

      this.tool = 'place'; // 'place' | 'paint' | 'pick' | 'delete'
      this.category = 'armor';
      this.selectedPart = 'steel_block';
      this.selectedColor = '#3b82f6';
      this.mirrorX = true;
      this.blockRot = 0;
      this.blockFlip = false;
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

    _buildPlatform() {
      const R = global.BC_RENDERER;
      const mb = new R.MeshBuilder();
      const hex = R.hexToRgb;

      // Hangar floor
      mb.quad([-80, -0.64, -80], [-80, -0.64, 80], [80, -0.64, 80], [80, -0.64, -80], [0, 1, 0], hex('#0f172a'), [16, 16]);
      // Turntable steel base matching X in [-5, 5] (11m), Z in [-6, 6] (13m)
      mb.box(0, -0.56, 0, 13.0, 0.20, 15.0, hex('#1e293b'), 0, [13, 15]);
      // Perimeter accent trim bars
      mb.box(0, -0.49,  7.45, 13.0, 0.08, 0.16, hex('#f59e0b'), 0.65);
      mb.box(0, -0.49, -7.45, 13.0, 0.08, 0.16, hex('#38bdf8'), 0.55);
      mb.box(-6.45, -0.49, 0, 0.16, 0.08, 15.0, hex('#334155'), 0.15);
      mb.box( 6.45, -0.49, 0, 0.16, 0.08, 15.0, hex('#334155'), 0.15);

      const cA = hex('#334155');
      const cB = hex('#273449');
      const cAxis = hex('#475569');
      const cOrigin = hex('#f59e0b');
      const GL = global.BC_DATA.GRID_LIMIT;

      for (let x = GL.minX; x <= GL.maxX; x++) {
        for (let z = GL.minZ; z <= GL.maxZ; z++) {
          const isOrigin = (x === 0 && z === 0);
          const isMirrorAxis = (x === 0);
          const even = ((x + z) & 1) === 0;
          const col = isOrigin ? cOrigin : (isMirrorAxis ? cAxis : (even ? cA : cB));
          const emit = isOrigin ? 0.45 : (isMirrorAxis ? 0.12 : 0);
          mb.quad(
            [x - 0.48, -0.49, z - 0.48],
            [x - 0.48, -0.49, z + 0.48],
            [x + 0.48, -0.49, z + 0.48],
            [x + 0.48, -0.49, z - 0.48],
            [0, 1, 0], col, [1, 1], emit
          );
        }
      }

      // Forward (+Z) glowing chevron indicator at front edge
      mb.box(0, -0.47, 6.80, 1.9, 0.06, 0.36, cOrigin, 0.78);
      mb.box(0, -0.47, 7.16, 0.95, 0.06, 0.32, cOrigin, 0.85);

      // Industrial hangar columns & overhead light rails
      const pillar = hex('#172033');
      mb.box(-19, 5.0, -19, 3.2, 11.2, 3.2, pillar);
      mb.box( 19, 5.0, -19, 3.2, 11.2, 3.2, pillar);
      mb.box(-19, 5.0,  19, 3.2, 11.2, 3.2, pillar);
      mb.box( 19, 5.0,  19, 3.2, 11.2, 3.2, pillar);
      mb.box(0, 9.2, -20, 34, 0.42, 0.42, hex('#38bdf8'), 0.85);
      mb.box(0, 9.2,  20, 34, 0.42, 0.42, hex('#f59e0b'), 0.85);
      mb.box(-20, 9.2, 0, 0.42, 0.42, 34, hex('#06b6d4'), 0.65);
      mb.box( 20, 9.2, 0, 0.42, 0.42, 34, hex('#06b6d4'), 0.65);

      this.platformMesh = mb.build(this.renderer.gl);
    }

    onEnterWorkshop(isLobby) {
      const lobby = Boolean(isLobby);
      this.renderer.setTheme(lobby ? {
        sky: [0.10, 0.16, 0.28],
        fog: [0.09, 0.14, 0.24],
        sun: [1.10, 0.98, 0.88],
        sunDir: [0.55, 0.84, 0.46],
        ground: [0.22, 0.28, 0.38],
        fogStart: 32,
        fogEnd: 96,
      } : {
        sky: [0.09, 0.14, 0.22],
        fog: [0.08, 0.12, 0.20],
        sun: [1.08, 0.98, 0.88],
        sunDir: [0.52, 0.85, 0.44],
        ground: [0.24, 0.29, 0.39],
        fogStart: 30,
        fogEnd: 92,
      });
      this.rebuildVisuals();
      this._emitUpdate();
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

    _emitUpdate() {
      global.BC_DATA.persistSave(this.save);
      this.analysis = this._computeAnalysis();
      this.stats = global.BC_DATA.computeVehicleStats(this.blueprint, this.save);
      if (this.cb && typeof this.cb.onBlueprintChange === 'function') {
        this.cb.onBlueprintChange(this.stats, this.analysis);
      }
    }

    selectSlot(index) {
      if (index < 0 || index >= this.save.slots.length) return;
      this.save.activeSlot = index;
      this.undoStack = [];
      this.redoStack = [];
      this.rebuildVisuals();
      this._emitUpdate();
      this._notifySelect();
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
      this.rebuildVisuals();
      this._emitUpdate();
      playSfx('place');
      this._feedback(`已恢复车位默认预设：${tpl.name}`);
    }

    clearToCore() {
      this._pushUndo();
      this.currentSlot.blocks = [
        { x: 0, y: 1, z: 0, t: 'core', c: '#f59e0b', rot: 0, flip: false },
        { x: 0, y: 0, z: 0, t: 'steel_block', c: '#475569', rot: 0, flip: false },
      ];
      this.rebuildVisuals();
      this._emitUpdate();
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
      this.rebuildVisuals();
      this._emitUpdate();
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
      this.rebuildVisuals();
      this._emitUpdate();
      playSfx('click');
      this._feedback('已重做操作');
    }

    setTool(tool) {
      if (!['place', 'paint', 'pick', 'delete'].includes(tool)) return;
      this.tool = tool;
      playSfx('click');
      this._updateHover();
      this._notifySelect();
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
      this._updateHover();
      this._notifySelect();
    }

    setColor(hex) {
      if (typeof hex !== 'string') return;
      this.selectedColor = hex;
      playSfx('click');
      this._notifySelect();
    }

    toggleMirror() {
      this.mirrorX = !this.mirrorX;
      playSfx('click');
      this._feedback(this.mirrorX ? '已开启 X 轴左右对称搭建' : '已关闭左右对称搭建');
      this._notifySelect();
    }

    rotateBlock() {
      this.blockRot = (this.blockRot + 1) % 4;
      playSfx('click');
      const dirLabels = ['前 (+Z)', '左 (+X)', '后 (-Z)', '右 (-X)'];
      this._feedback(`部件朝向：${this.blockRot * 90}° (${dirLabels[this.blockRot]})`);
      this._notifySelect();
    }

    flipBlock() {
      this.blockFlip = !this.blockFlip;
      playSfx('click');
      this._feedback(this.blockFlip ? '已开启部件上下翻转 (倒置)' : '已恢复部件正向放置');
      this._notifySelect();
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
      this.rebuildVisuals();
      this._emitUpdate();
      playSfx('place');
      const msg = `成功导入蓝图【${res.slot.name}】（共 ${res.slot.blocks.length} 块）`;
      this._feedback(msg);
      return { ok: true, msg };
    }

    /* ===== Pointer & Camera Input ===== */

    handlePointerDown(x, y, button) {
      this.dragging = true;
      this.dragMoved = false;
      this.dragButton = button || 0;
      this.lastX = x;
      this.lastY = y;
      this.pointerX = x;
      this.pointerY = y;
    }

    handlePointerMove(x, y) {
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

    handlePointerUp(x, y, button) {
      if (!this.dragging) return;
      this.dragging = false;
      this.pointerX = x;
      this.pointerY = y;
      const btn = (button === undefined) ? this.dragButton : button;
      if (!this.dragMoved) {
        this._updateHover();
        if (btn === 2) {
          this._deleteHovered();
        } else if (btn === 1 || this.tool === 'pick') {
          this._pickHovered();
        } else if (this.tool === 'delete') {
          this._deleteHovered();
        } else if (this.tool === 'paint') {
          this._paintHovered();
        } else {
          this._placeHovered();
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

    _updateHover() {
      const ray = this.renderer.screenToRay(this.pointerX, this.pointerY);
      const blocks = this.blueprint;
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

      if (bestIdx >= 0) {
        const bk = blocks[bestIdx];
        if (this.tool === 'place') {
          this.hover = {
            mode: 'place',
            x: bk.x + Math.round(bestNormal[0]),
            y: bk.y + Math.round(bestNormal[1]),
            z: bk.z + Math.round(bestNormal[2]),
            hitIdx: bestIdx,
          };
        } else {
          this.hover = {
            mode: this.tool,
            x: bk.x, y: bk.y, z: bk.z,
            hitIdx: bestIdx,
          };
        }
        return;
      }

      const pl = this.renderer.intersectPlaneY(ray, -0.49);
      if (pl && this.tool === 'place') {
        const tx = Math.round(pl[0]);
        const tz = Math.round(pl[2]);
        if (this._inBounds(tx, 0, tz)) {
          this.hover = { mode: 'place', x: tx, y: 0, z: tz, hitIdx: -1 };
          return;
        }
      }
      this.hover = null;
    }

    _placeHovered() {
      if (!this.hover || this.hover.mode !== 'place') return;
      const data = global.BC_DATA;
      const def = data.PART_TYPES[this.selectedPart];
      if (!def || !def.buildable) return;
      if (!this.save.unlockedParts.includes(this.selectedPart)) {
        this._feedback(`部件【${def.name}】尚未解锁`);
        return;
      }

      const targets = [{
        x: this.hover.x, y: this.hover.y, z: this.hover.z,
        rot: this.blockRot, flip: this.blockFlip,
      }];
      if (this.mirrorX && this.hover.x !== 0) {
        targets.push({
          x: -this.hover.x, y: this.hover.y, z: this.hover.z,
          rot: mirrorRot(this.blockRot), flip: this.blockFlip,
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
          c: this.selectedColor,
          rot: t.rot,
          flip: t.flip,
        });
        occupied.add(k);
      }

      if (toAdd.length === 0) return;
      this._pushUndo();
      for (let i = 0; i < toAdd.length; i++) blocks.push(toAdd[i]);
      this.rebuildVisuals();
      this._emitUpdate();
      playSfx('place');
      this._updateHover();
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
      rmIndices.sort((a, b) => b - a);
      for (let i = 0; i < rmIndices.length; i++) blocks.splice(rmIndices[i], 1);
      this.rebuildVisuals();
      this._emitUpdate();
      playSfx('remove');
      this._updateHover();
    }

    _paintHovered() {
      if (!this.hover || this.hover.hitIdx < 0) return;
      const blocks = this.blueprint;
      const bk = blocks[this.hover.hitIdx];
      if (!bk) return;
      this._pushUndo();
      bk.c = this.selectedColor;
      if (this.mirrorX && bk.x !== 0) {
        const mirrorBk = blocks.find((o) => o.x === -bk.x && o.y === bk.y && o.z === bk.z);
        if (mirrorBk) mirrorBk.c = this.selectedColor;
      }
      this.rebuildVisuals();
      this._emitUpdate();
      playSfx('paint');
    }

    _pickHovered() {
      if (!this.hover || this.hover.hitIdx < 0) return;
      const data = global.BC_DATA;
      const bk = this.blueprint[this.hover.hitIdx];
      if (!bk) return;
      const def = data.getPartDef(bk.t);
      this.selectedColor = bk.c || this.selectedColor;

      if (bk.t === 'core') {
        this._feedback('已吸取核心驾驶舱涂装颜色');
      } else if (def.buildable && this.save.unlockedParts.includes(bk.t)) {
        this.selectedPart = bk.t;
        this.category = def.cat;
        this.blockRot = (bk.rot | 0) & 3;
        this.blockFlip = Boolean(bk.flip);
        this.tool = 'place';
        this._feedback(`已吸取【${def.name}】与当前涂装颜色`);
      } else {
        this._feedback(`已吸取涂装颜色（【${def.name}】尚未解锁）`);
      }
      playSfx('click');
      this._updateHover();
      this._notifySelect();
    }

    /* ===== 3D Physics Center Indicators (CoM / CoT / CoL) ===== */

    _computeNetThrustDir() {
      const blocks = this.blueprint;
      const data = global.BC_DATA;
      const M = global.BC_MATH;
      let tx = 0, ty = 0, tz = 0;
      for (let i = 0; i < blocks.length; i++) {
        const bk = blocks[i];
        const def = data.getPartDef(bk.t);
        if (!def.jet) continue;
        const d = M.rotToDirLocal(bk.rot || 0);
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
      const shaftLen = Math.max(0.25, length - 0.36);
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

      // Build quaternion aligning local +Z (or +Y for cone) with dir
      const yaw = Math.atan2(dir[0], dir[2]);
      const horiz = Math.hypot(dir[0], dir[2]);
      const pitch = -Math.atan2(dir[1], horiz);
      const shaftQuat = M.Quat.fromEuler(yaw, pitch, 0);

      r.drawCube(mid[0], mid[1], mid[2], 0.11, 0.11, shaftLen, rgb, {
        quat: shaftQuat, unlit: true, alpha: 0.92, depthWrite: false, bevel: 0,
      });

      // Unit cone base sits at local (0,0,0) and apex points along local +Z, so shaftQuat aligns it directly!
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
        // 1. Center of Thrust (CoT) — Cyan Sphere + Net Thrust Vector Arrow
        if (a.cotLocal) {
          const [tx, ty, tz] = a.cotLocal;
          const thrustDir = this._computeNetThrustDir();
          this._drawArrow([tx, ty, tz], thrustDir, 2.2, cyan);
          r.drawSphere(tx, ty, tz, 0.28 * pulse, cyan, { unlit: true, alpha: 0.94, depthWrite: false });
          r.drawSphere(tx, ty, tz, 0.11, white, { unlit: true, alpha: 0.92, depthWrite: false });
        }

        // 2. Center of Lift (CoL) — Emerald Sphere + Upward Lift Arrow
        if (a.colLocal) {
          const [lx, ly, lz] = a.colLocal;
          this._drawArrow([lx, ly, lz], [0, 1, 0], 1.95, emerald);
          r.drawSphere(lx, ly, lz, 0.28 * pulse, emerald, { unlit: true, alpha: 0.94, depthWrite: false });
          r.drawSphere(lx, ly, lz, 0.11, white, { unlit: true, alpha: 0.92, depthWrite: false });
        }

        // 3. Center of Mass (CoM) — Amber Core Sphere drawn last for highest priority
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
      const R = global.BC_RENDERER;
      const target = [0, 1.4, 0];
      const eye = [
        Math.sin(this.yaw) * Math.cos(this.pitch) * this.distance,
        target[1] + Math.sin(this.pitch) * this.distance,
        Math.cos(this.yaw) * Math.cos(this.pitch) * this.distance,
      ];
      r.setCamera(eye, target, 46);
      r.beginFrame();

      const ident = M.Mat4.identity();
      r.drawMesh(this.platformMesh, ident, { bevel: 0.35 });
      const rad = this.analysis ? Math.max(4.5, this.analysis.boundingRadius * 1.9) : 8.4;
      r.drawShadow(0, -0.485, 0, rad, rad, 0.36);

      if (this.visuals) {
        global.BC_PARTS_MESH.drawVehicleVisuals(
          r,
          this.visuals,
          { blueprintOriginWorld: [0, 0, 0], quat: M.Quat.identity() },
          this._buildIdleAnimState(this.workshopTime, false)
        );
      }

      // Draw hover ghost (+ mirror ghost + orientation indicator)
      if (this.hover) {
        const selRgb = R.hexToRgb(this.selectedColor);
        const drawGhost = (x, y, z, rot) => {
          if (!this._inBounds(x, y, z)) return;
          if (this.hover.mode === 'place') {
            r.drawCube(x, y, z, 1.01, 1.01, 1.01, selRgb, { alpha: 0.44, unlit: true, depthWrite: false });
            const dir = M.rotToDirLocal(rot);
            const flipOffset = this.blockFlip ? -0.34 : 0.34;
            r.drawCube(
              x + dir[0] * 0.46, y + flipOffset * 0.4, z + dir[2] * 0.46,
              0.24, 0.16, 0.24, [1.0, 0.86, 0.25], { alpha: 0.90, unlit: true }
            );
          } else if (this.hover.mode === 'delete') {
            r.drawCube(x, y, z, 1.07, 1.07, 1.07, [1.0, 0.24, 0.30], { alpha: 0.44, unlit: true, depthWrite: false });
          } else if (this.hover.mode === 'paint') {
            r.drawCube(x, y, z, 1.05, 1.05, 1.05, selRgb, { alpha: 0.46, unlit: true, depthWrite: false });
          } else if (this.hover.mode === 'pick') {
            r.drawCube(x, y, z, 1.07, 1.07, 1.07, [0.15, 0.90, 1.0], { alpha: 0.44, unlit: true, depthWrite: false });
          }
        };

        drawGhost(this.hover.x, this.hover.y, this.hover.z, this.blockRot);
        if (this.mirrorX && this.hover.x !== 0 && this.hover.mode !== 'pick') {
          drawGhost(-this.hover.x, this.hover.y, this.hover.z, mirrorRot(this.blockRot));
        }
      }

      // Draw real-time 3D CoM / CoT / CoL engineering balance indicators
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
      r.drawMesh(this.platformMesh, ident, { bevel: 0.32 });
      r.drawShadow(0, -0.485, 0, boundR * 2.1, boundR * 2.1, 0.36);

      if (this.visuals) {
        const quat = M.Quat.fromEuler(this.lobbyAngle, 0, 0);
        // Hovercraft/heli gentle showcase bob on the turntable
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
