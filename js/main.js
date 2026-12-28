/* ==========================================================================
   BLOCKY CARS v3.0 — Main Application Controller (window.BC_APP)
   Views: 'lobby' | 'garage' | 'chests' | 'battle'
   Strictly adheres to TECH_CONTRACT.md (v3.0)
   ========================================================================== */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  const glCanvas = $('gl-canvas');
  const overlayCanvas = $('overlay-canvas');
  const minimapCanvas = $('minimap-canvas');
  const overlayCtx = overlayCanvas ? overlayCanvas.getContext('2d') : null;

  function showFatalError(msg) {
    const modal = $('error-modal');
    const msgEl = $('error-msg');
    if (msgEl) msgEl.textContent = msg;
    if (modal) modal.classList.remove('hidden');
  }

  const retryErrBtn = $('error-retry-btn');
  if (retryErrBtn) {
    retryErrBtn.addEventListener('click', () => window.location.reload());
  }

  // Verify core namespaces loaded in strict DAG order
  const requiredNamespaces = [
    ['BC_MATH', 'js/math.js'],
    ['BC_AUDIO', 'js/audio.js'],
    ['BC_TEXTURES', 'js/textures.js'],
    ['BC_DATA', 'js/data.js'],
    ['BC_PROGRESSION', 'js/chest.js'],
    ['BC_RENDERER', 'js/renderer.js'],
    ['BC_PARTS_MESH', 'js/voxel-parts.js'],
    ['BC_PHYSICS', 'js/physics.js'],
    ['BC_MAPS', 'js/maps.js'],
    ['BC_GARAGE', 'js/garage.js'],
    ['BC_AI', 'js/ai.js'],
    ['BC_BATTLE', 'js/battle.js'],
  ];
  for (let i = 0; i < requiredNamespaces.length; i++) {
    const [ns, file] = requiredNamespaces[i];
    if (!window[ns]) {
      showFatalError(`核心模块 ${ns} (${file}) 未正确加载，请确认所有本地脚本完整。`);
      return;
    }
  }

  const BC_AUDIO = window.BC_AUDIO;
  const BC_MATH = window.BC_MATH;
  const BC_TEXTURES = window.BC_TEXTURES;
  const BC_DATA = window.BC_DATA;
  const BC_PROGRESSION = window.BC_PROGRESSION;
  const BC_RENDERER = window.BC_RENDERER;
  const BC_PHYSICS = window.BC_PHYSICS;
  const BC_GARAGE = window.BC_GARAGE;
  const BC_BATTLE = window.BC_BATTLE;

  const {
    MAX_BLOCKS,
    PART_CATEGORIES,
    PART_TYPES,
    RARITY_INFO,
    CHESTS,
    MISSION_TEMPLATES,
    getPartLevel,
    computeVehicleStats,
    loadSave,
    persistSave,
  } = BC_DATA;

  let renderer;
  try {
    renderer = new BC_RENDERER.VoxelRenderer(glCanvas);
  } catch (err) {
    showFatalError((err && err.message) ? err.message : String(err));
    return;
  }

  const save = loadSave();
  const VALID_MODES = ['sandbox', 'team', 'deathmatch', 'race'];
  const VALID_MAPS = ['proving_ground', 'skyport_city', 'neon_circuit'];
  if (!VALID_MODES.includes(save.mode)) save.mode = 'sandbox';
  if (!VALID_MAPS.includes(save.map)) save.map = 'proving_ground';
  if (!Array.isArray(save.slots) || save.slots.length === 0) {
    showFatalError('存档车位数据异常，请清理浏览器本地存储后重试。');
    return;
  }
  if (typeof save.activeSlot !== 'number' || save.activeSlot < 0 || save.activeSlot >= save.slots.length) {
    save.activeSlot = 0;
  }

  BC_AUDIO.setMuted(Boolean(save.muted));

  const screens = {
    lobby: $('lobby-screen'),
    garage: $('garage-screen'),
    chests: $('chests-screen'),
    battle: $('hud-screen'),
  };

  let garage = null;
  let battle = null;
  let view = 'lobby';
  let toastTimeout = null;
  let blueprintModalOpen = false;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let hasLastPointer = false;

  const PROFILE_LABELS = {
    ground: '轮履操控',
    hover: '磁悬气垫',
    mech: '步行机甲',
    heli: '旋翼直升',
    plane: '固定翼航空',
  };

  const PROFILE_CONTROLS = {
    ground: 'WASD 驾驶 · Space 手刹漂移 · Shift 喷气 · 左键开火 · G 扶正',
    hover: 'WASD 推进 · Q/E 横移 · Space/C 升降 · Shift 过载 · 左键开火',
    mech: 'WASD 步行 · Q/E 横移 · Space 跳跃 · Shift 冲刺 · 左键开火',
    heli: 'Space/C 升降 · WASD 倾转 · Q/E 尾桨偏航 · T 稳态 · 左键开火',
    plane: 'W/S 油门 · A/D 滚转 · Space/C 爬升/俯冲 · Shift 加力 · 鼠标引导',
  };

  const CAM_LABELS = {
    chase: '追尾',
    fps: '座舱',
    orbit: '环绕',
  };

  const CATEGORY_SHORT_MAP = {
    armor: '基础装甲',
    shape: '造型斜甲',
    drive: '轮履磁悬',
    aero: '喷气航空',
    weapon: '炮塔武器',
    utility: '辅助功能',
  };

  const MODE_DEFAULT_NAMES = {
    sandbox: '物理试驾',
    team: '4v4 团战',
    deathmatch: '8人死斗',
    race: '极速竞速',
  };

  // Cached HUD state to prevent unnecessary DOM churn at 60fps
  const hudCache = {
    profile: '',
    coins: null,
    overheated: null,
    gyroAssist: null,
    cameraMode: '',
    pointerLocked: null,
    mode: '',
    lowHp: null,
    shieldHidden: null,
    respawnVisible: null,
    countdownText: '',
  };

  function isTextInputFocused() {
    const el = document.activeElement;
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
  }

  function blurActiveButton() {
    const el = document.activeElement;
    if (el && el.tagName === 'BUTTON' && typeof el.blur === 'function') {
      el.blur();
    }
  }

  function formatTime(sec) {
    const safe = Math.max(0, Math.floor(sec || 0));
    const m = String(Math.floor(safe / 60)).padStart(2, '0');
    const s = String(safe % 60).padStart(2, '0');
    return `${m}:${s}`;
  }

  function showToast(text) {
    const el = $('banner-toast');
    if (!el) return;
    if (toastTimeout) clearTimeout(toastTimeout);
    if (!text) {
      el.classList.add('hidden');
      return;
    }
    el.textContent = text;
    el.classList.remove('hidden');
    toastTimeout = setTimeout(() => el.classList.add('hidden'), 2800);
  }

  function syncMuteIcon() {
    const muted = Boolean(save.muted);
    const btn = $('mute-btn');
    if (!btn) return;
    const onIcon = btn.querySelector('.icon-sound-on');
    const offIcon = btn.querySelector('.icon-sound-off');
    if (onIcon) onIcon.classList.toggle('hidden', muted);
    if (offIcon) offIcon.classList.toggle('hidden', !muted);
    btn.setAttribute('aria-pressed', muted ? 'true' : 'false');
    btn.title = muted ? '取消静音 (M)' : '切换静音 (M)';
  }

  function syncCurrencies() {
    const coinsText = String(save.coins ?? 0);
    const gemsText = String(save.gems ?? 0);
    ['ui-coins', 'g-coins', 'c-coins', 'hud-coins'].forEach((id) => {
      const el = $(id);
      if (el && el.textContent !== coinsText) el.textContent = coinsText;
    });
    ['ui-gems', 'g-gems', 'c-gems'].forEach((id) => {
      const el = $(id);
      if (el && el.textContent !== gemsText) el.textContent = gemsText;
    });

    const lvlEl = $('ui-level');
    if (lvlEl) lvlEl.textContent = String(save.level ?? 1);
    const lvlBadge = $('ui-level-badge');
    if (lvlBadge && typeof save.xp === 'number') {
      lvlBadge.title = `指挥官 Lv.${save.level ?? 1} · 经验 ${Math.round(save.xp)}`;
    }

    const missions = Array.isArray(save.missions) ? save.missions : [];
    const claimable = missions.some((m) => {
      const tpl = MISSION_TEMPLATES.find((t) => t.id === m.id);
      return tpl && (m.progress || 0) >= tpl.goal;
    });
    const dot = $('mission-dot');
    if (dot) {
      dot.textContent = claimable ? '可领奖' : '开箱';
      dot.classList.toggle('notify', claimable);
    }
    syncMuteIcon();
  }

  function safeAnalyzeCurrent(blocks) {
    try {
      if (BC_PHYSICS && typeof BC_PHYSICS.analyzeVehicleLayout === 'function') {
        return BC_PHYSICS.analyzeVehicleLayout(blocks, save);
      }
    } catch {
      /* fallback safely */
    }
    return null;
  }

  function updateLobbyVehicleSummary() {
    const slot = save.slots[save.activeSlot] || save.slots[0];
    if (!slot) return;
    const blocks = slot.blocks || [];
    const stats = computeVehicleStats ? computeVehicleStats(blocks, save) : null;
    const analysis = safeAnalyzeCurrent(blocks);

    const nameEl = $('lobby-veh-name');
    if (nameEl) nameEl.textContent = slot.name || `车位 ${save.activeSlot + 1}`;
    const clsEl = $('lobby-veh-class');
    if (clsEl && stats) clsEl.textContent = stats.className || '自定义载具';
    const hpEl = $('lobby-veh-hp');
    if (hpEl && stats) hpEl.textContent = String(Math.round(stats.maxHp || 0));
    const massEl = $('lobby-veh-mass');
    if (massEl && stats) massEl.textContent = `${Number(stats.mass || 0).toFixed(1)}t`;
    const dpsEl = $('lobby-veh-dps');
    if (dpsEl && stats) dpsEl.textContent = String(Math.round(stats.dps || 0));
    const twrEl = $('lobby-veh-twr');
    if (twrEl) {
      if (analysis && analysis.rotorRatio > 0.05) {
        twrEl.textContent = `升 ${analysis.rotorRatio.toFixed(2)}×`;
      } else if (analysis && analysis.hoverRatio > 0.05) {
        twrEl.textContent = `悬 ${analysis.hoverRatio.toFixed(2)}×`;
      } else if (analysis && analysis.boostTwr > 0.05) {
        twrEl.textContent = analysis.boostTwr.toFixed(2);
      } else if (analysis && analysis.twr > 0.05) {
        twrEl.textContent = analysis.twr.toFixed(2);
      } else {
        twrEl.textContent = '--';
      }
    }
  }

  function formatRatioCell(el, val, suffix, goodThresh, warnThresh) {
    if (!el) return;
    el.classList.remove('good', 'warn', 'dim');
    if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0.005) {
      el.textContent = '--';
      el.classList.add('dim');
      return;
    }
    el.textContent = `${val.toFixed(2)}${suffix}`;
    if (val >= goodThresh) el.classList.add('good');
    else if (val >= warnThresh) el.classList.add('warn');
  }

  function updateGarageTelemetry(stats, analysis) {
    const curSlot = save.slots[save.activeSlot] || save.slots[0];
    const blocks = (garage && garage.blueprint) ? garage.blueprint : (curSlot ? curSlot.blocks : []);
    const st = stats || (computeVehicleStats ? computeVehicleStats(blocks, save) : null);
    const an = analysis || safeAnalyzeCurrent(blocks);

    if (curSlot) {
      const nameInput = $('g-slot-name');
      if (nameInput && document.activeElement !== nameInput) {
        nameInput.value = curSlot.name || '';
      }
    }

    if (st) {
      const clsEl = $('g-class');
      if (clsEl) clsEl.textContent = st.className || '自定义载具';
      const profEl = $('g-profile');
      if (profEl) profEl.textContent = PROFILE_LABELS[st.controlProfile] || st.controlProfile || '通用操控';

      const maxBlocks = MAX_BLOCKS || 120;
      const hpVal = Math.round(st.maxHp || 0);
      const shieldVal = Math.round(st.shieldMax || 0);
      const massVal = Number(st.mass || 0).toFixed(1);
      const dpsVal = Math.round(st.dps || 0);
      const countVal = st.count || blocks.length;

      $('g-hp').textContent = String(hpVal);
      $('g-shield').textContent = String(shieldVal);
      $('g-mass').textContent = `${massVal}t · ${countVal}/${maxBlocks}`;
      $('g-dps').textContent = String(dpsVal);

      $('gb-hp').style.width = `${Math.min(100, (hpVal / 4500) * 100)}%`;
      $('gb-shield').style.width = `${Math.min(100, (shieldVal / 660) * 100)}%`;
      $('gb-count').style.width = `${Math.min(100, (countVal / maxBlocks) * 100)}%`;
      $('gb-dps').style.width = `${Math.min(100, (dpsVal / 420) * 100)}%`;

      const wingArea = an && typeof an.wingArea === 'number' ? an.wingArea : 0;
      const energyMax = Math.round(st.energyMax || 100);
      const coolRate = Math.round(st.coolRate || 12);
      $('g-aero-meta').textContent = `能源 ${energyMax} · 散热 ${coolRate}/s · 翼面 ${wingArea.toFixed(1)}m²`;

      const warnWrap = $('g-warnings');
      if (warnWrap) {
        warnWrap.innerHTML = '';
        const warnings = Array.isArray(st.warnings) ? st.warnings : [];
        if (warnings.length === 0) {
          const okDiv = document.createElement('div');
          okDiv.className = 'warn-item ok';
          okDiv.textContent = '工程状态良好：连通性、重心与推进构型均衡。';
          warnWrap.appendChild(okDiv);
        } else {
          warnings.forEach((msg) => {
            const item = document.createElement('div');
            item.className = 'warn-item';
            item.textContent = msg;
            warnWrap.appendChild(item);
          });
        }
      }
    }

    formatRatioCell($('g-twr'), an ? an.twr : 0, '', 0.85, 0.45);
    formatRatioCell($('g-boost-twr'), an ? an.boostTwr : 0, '', 1.15, 0.70);
    formatRatioCell($('g-hover-ratio'), an ? an.hoverRatio : 0, '×', 1.30, 0.95);
    formatRatioCell($('g-rotor-ratio'), an ? an.rotorRatio : 0, '×', 1.25, 0.95);

    syncCurrencies();
    renderSlotBars();
    updateLobbyVehicleSummary();
  }

  function syncGarageToolStates() {
    if (!garage) return;
    document.querySelectorAll('#garage-cats .cat-tab').forEach((b) => {
      const isAct = b.dataset.cat === garage.category;
      b.classList.toggle('active', isAct);
      b.setAttribute('aria-selected', isAct ? 'true' : 'false');
    });
    document.querySelectorAll('[data-tool]').forEach((b) => {
      const isAct = b.dataset.tool === garage.tool;
      b.classList.toggle('active', isAct);
      b.setAttribute('aria-pressed', isAct ? 'true' : 'false');
    });

    const mirrorBtn = $('mirror-btn');
    if (mirrorBtn) {
      mirrorBtn.classList.toggle('active', Boolean(garage.mirrorX));
      mirrorBtn.textContent = garage.mirrorX ? '对称 X' : '对称 关';
    }

    syncDirBar(typeof garage.getFocusedBlockInfo === 'function' ? garage.getFocusedBlockInfo() : null);

    const indBtn = $('g-indicators-btn');
    if (indBtn) {
      const showInd = garage.showIndicators !== false;
      indBtn.classList.toggle('active', showInd);
      const legend = $('g-physics-legend');
      if (legend) legend.classList.toggle('hidden', !showInd);
    }

  }

  const DIR_ORDER = (BC_MATH && Array.isArray(BC_MATH.DIR_ORDER_UI)) ? BC_MATH.DIR_ORDER_UI : [0, 2, 1, 3, 4, 5];
  const DIR_SHORT = (BC_MATH && Array.isArray(BC_MATH.DIR_SHORT)) ? BC_MATH.DIR_SHORT : ['前', '左', '后', '右', '上', '下'];
  const DIR_LABELS = (BC_MATH && Array.isArray(BC_MATH.DIR_LABELS)) ? BC_MATH.DIR_LABELS : ['朝前 (+Z)', '朝左 (+X)', '朝后 (-Z)', '朝右 (-X)', '朝上 (+Y)', '朝下 (-Y)'];

  function syncDirBar(info) {
    if (!garage) return;
    const curDir = info && typeof info.dir === 'number' ? info.dir : (garage.blockDir | 0);
    document.querySelectorAll('#dir6-bar .dir-btn').forEach((b) => {
      const isAct = Number(b.dataset.dir) === curDir;
      b.classList.toggle('active', isAct);
      b.setAttribute('aria-pressed', isAct ? 'true' : 'false');
    });
    const hint = $('g-dir-hint');
    if (hint) {
      if (info && info.partName) {
        hint.textContent = `焦点：${info.partName} · ${info.dirLabel || DIR_LABELS[curDir]}${info.isMirrorPaired ? ' · 镜像同步' : ''}`;
        hint.classList.add('focused');
      } else {
        hint.textContent = `待放朝向：${DIR_LABELS[curDir] || ''}（放置后单击可循环 6 向）`;
        hint.classList.remove('focused');
      }
    }
    const meta = $('g-transform-meta');
    if (meta) meta.textContent = `朝向 ${DIR_SHORT[curDir] || '前'}`;
  }

  // Instantiate 3D Garage Editor
  garage = new BC_GARAGE.GarageEditor(renderer, save, {
    onBlueprintChange(stats, analysis) {
      updateGarageTelemetry(stats, analysis);
      syncGarageToolStates();
    },
    onFeedback(msg) {
      const el = $('g-feedback');
      if (el && msg) el.textContent = msg;
    },
    onSelectChange() {
      renderGarageParts();
    },
    onFocusChange(info) {
      syncDirBar(info || null);
    },
  });

  // Instantiate Battle Engine
  battle = new BC_BATTLE.BattleEngine(renderer, overlayCanvas, minimapCanvas, save, {
    onToast: showToast,
    onKillFeed(items) {
      const wrap = $('kill-feed');
      if (!wrap) return;
      wrap.innerHTML = '';
      const list = Array.isArray(items) ? items.slice(-4) : [];
      list.forEach((it) => {
        const div = document.createElement('div');
        const isBlue = typeof it === 'object' && it !== null ? Boolean(it.isBlue || it.team === 'blue') : false;
        const isRed = typeof it === 'object' && it !== null ? Boolean(it.isBlue === false || it.team === 'red') : false;
        div.className = 'kill-item' + (isBlue ? ' blue' : isRed ? ' red' : '');
        div.textContent = typeof it === 'string' ? it : (it && it.text ? it.text : '');
        wrap.appendChild(div);
      });
    },
    onHudUpdate(hud) {
      if (!hud) return;

      // Coins
      if (typeof hud.coins === 'number' && hud.coins !== hudCache.coins) {
        hudCache.coins = hud.coins;
        $('hud-coins').textContent = String(hud.coins);
      }

      // Mode / Map / Timer / Scoreboard
      $('hud-timer').textContent = formatTime(hud.matchTime);
      const modeText = hud.modeLabel || MODE_DEFAULT_NAMES[hud.mode] || hud.mode || '';
      $('hud-mode-label').textContent = hud.mapName ? `${modeText} · ${hud.mapName}` : modeText;

      if (hud.mode === 'race') {
        $('hud-score-blue').textContent = `#${hud.raceRank || 1}/${hud.raceTotal || 6}`;
        $('hud-score-red').textContent = `${hud.raceLap || 1}/${hud.raceTotalLaps || 3}圈`;
      } else if (hud.mode === 'sandbox') {
        $('hud-score-blue').textContent = `${hud.sandboxRingsPassed || 0}环`;
        $('hud-score-red').textContent = `${hud.sandboxTargetsDestroyed || 0}靶`;
      } else {
        $('hud-score-blue').textContent = String(hud.scoreBlue ?? 0);
        $('hud-score-red').textContent = String(hud.scoreRed ?? 0);
      }

      // Sandbox panel toggle & metrics
      if (hud.mode !== hudCache.mode) {
        hudCache.mode = hud.mode;
        $('hud-sandbox-bar').classList.toggle('hidden', hud.mode !== 'sandbox');
      }
      if (hud.mode === 'sandbox') {
        $('hud-sb-rings').textContent = `${hud.sandboxRingsPassed || 0}/${hud.sandboxRingsTotal || 10}`;
        $('hud-sb-targets').textContent = String(hud.sandboxTargetsDestroyed || 0);
        $('hud-sb-topspd').textContent = `${Math.round(hud.sandboxTopSpeedKmh || 0)} km/h`;
      }

      // Race countdown
      const cdEl = $('hud-race-countdown');
      let cdText = '';
      if (hud.mode === 'race' && typeof hud.raceCountdown === 'number' && hud.raceCountdown > 0) {
        cdText = hud.raceCountdown > 0.5 ? String(Math.max(1, Math.ceil(hud.raceCountdown - 0.5))) : 'GO!';
      }
      if (cdText !== hudCache.countdownText) {
        hudCache.countdownText = cdText;
        cdEl.classList.toggle('hidden', !cdText);
        if (cdText) cdEl.textContent = cdText;
      }

      // Vehicle title & blocks
      $('hud-vehicle-chip').textContent = hud.vehicleName || hud.className || '战车';
      $('hud-unit-name').textContent = hud.className || hud.vehicleName || '载具状态';
      $('hud-blocks-badge').textContent = `${hud.aliveBlocks ?? 0}/${hud.totalBlocks ?? 0} 块`;

      // HP bar
      const maxHp = Math.max(1, hud.maxHp || 1);
      const hp = Math.max(0, hud.hp || 0);
      const hpPct = Math.min(100, Math.max(0, (hp / maxHp) * 100));
      const hpFill = $('hud-hp-fill');
      hpFill.style.width = `${hpPct.toFixed(1)}%`;
      const isLow = hpPct < 30;
      if (isLow !== hudCache.lowHp) {
        hudCache.lowHp = isLow;
        hpFill.classList.toggle('low', isLow);
      }
      $('hud-hp-text').textContent = `${Math.round(hp)} / ${Math.round(maxHp)}`;

      // Shield bar
      const shieldMax = Math.max(0, hud.shieldMax || 0);
      const hideShield = shieldMax <= 0;
      if (hideShield !== hudCache.shieldHidden) {
        hudCache.shieldHidden = hideShield;
        $('hud-shield-row').classList.toggle('hidden', hideShield);
      }
      if (!hideShield) {
        const shield = Math.max(0, hud.shield || 0);
        $('hud-shield-fill').style.width = `${Math.min(100, (shield / shieldMax) * 100).toFixed(1)}%`;
        $('hud-shield-text').textContent = `${Math.round(shield)} / ${Math.round(shieldMax)}`;
      }

      // Energy bar
      const energyMax = Math.max(1, hud.energyMax || 100);
      const energyPct = Math.min(100, Math.max(0, ((hud.energy || 0) / energyMax) * 100));
      $('hud-energy-fill').style.width = `${energyPct.toFixed(1)}%`;
      $('hud-energy-val').textContent = `${Math.round(energyPct)}%`;

      // Thermal / Overheat bar
      const heatMax = Math.max(1, hud.heatMax || 100);
      const heatPct = Math.min(100, Math.max(0, ((hud.heat || 0) / heatMax) * 100));
      const heatFill = $('hud-heat-fill');
      const heatVal = $('hud-heat-val');
      heatFill.style.width = `${heatPct.toFixed(1)}%`;
      const overheated = Boolean(hud.overheated);
      if (overheated !== hudCache.overheated) {
        hudCache.overheated = overheated;
        heatFill.classList.toggle('overheat', overheated);
        heatVal.classList.toggle('val-overheat', overheated);
      }
      heatVal.textContent = overheated ? '过热警告!' : `${Math.round(heatPct)}%`;

      // Physical Telemetry Card (Bottom-Right)
      $('hud-speed-kmh').textContent = String(Math.max(0, Math.round(hud.speedKmh || 0)));
      $('hud-altitude').textContent = `${Math.max(0, hud.altitudeM || 0).toFixed(1)} m`;
      const pitchInt = Math.round(hud.pitchDeg || 0);
      const rollInt = Math.round(hud.rollDeg || 0);
      $('hud-pitch').textContent = `${pitchInt >= 0 ? '+' : ''}${pitchInt}°`;
      $('hud-roll').textContent = `${rollInt >= 0 ? '+' : ''}${rollInt}°`;
      $('hud-lift-kn').textContent = `${Math.round(hud.liftKn || 0)} kN`;
      $('hud-thrust-kn').textContent = `${Math.round(hud.thrustKn || 0)} kN`;

      // Gyro / Camera / Pointer Lock status chips
      const gyroOn = Boolean(hud.gyroAssist);
      if (gyroOn !== hudCache.gyroAssist) {
        hudCache.gyroAssist = gyroOn;
        const gChip = $('hud-gyro-chip');
        gChip.textContent = gyroOn ? '陀螺 T · 开' : '陀螺 T · 关';
        gChip.classList.toggle('active', gyroOn);
        $('hud-gyro-btn').classList.toggle('active', gyroOn);
      }

      const camMode = hud.cameraMode || 'chase';
      if (camMode !== hudCache.cameraMode) {
        hudCache.cameraMode = camMode;
        $('hud-cam-chip').textContent = `视角 V · ${CAM_LABELS[camMode] || camMode}`;
      }

      const locked = Boolean(hud.pointerLocked);
      if (locked !== hudCache.pointerLocked) {
        hudCache.pointerLocked = locked;
        const lChip = $('hud-lock-chip');
        lChip.textContent = locked ? '已锁定瞄准' : '点击锁鼠';
        lChip.classList.toggle('locked', locked);
      }

      // Dynamic control hints per controlProfile
      const prof = hud.controlProfile || 'ground';
      if (prof !== hudCache.profile) {
        hudCache.profile = prof;
        $('hud-controls-hint').textContent = PROFILE_CONTROLS[prof] || PROFILE_CONTROLS.ground;
      }

      // Respawn overlay
      const showRespawn = !hud.alive && (hud.respawnTimer || 0) > 0;
      if (showRespawn !== hudCache.respawnVisible) {
        hudCache.respawnVisible = showRespawn;
        $('respawn-banner').classList.toggle('hidden', !showRespawn);
      }
      if (showRespawn) {
        $('respawn-sec').textContent = Number(hud.respawnTimer).toFixed(1);
      }
    },
    onGameOver(res) {
      if (document.pointerLockElement) {
        try { document.exitPointerLock(); } catch { /* ignore */ }
      }
      BC_AUDIO.updateEngineSound({ active: false });
      $('hud-screen').classList.add('hidden');
      $('pause-modal').classList.add('hidden');
      $('result-modal').classList.remove('hidden');

      const titleEl = $('res-title');
      if (res && res.mode === 'race') {
        titleEl.textContent = res.won ? `夺得第 ${res.raceRank || 1} 名！` : `完赛 · 第 ${res.raceRank || '-'} 名`;
      } else {
        titleEl.textContent = (res && res.won) ? '战斗胜利！' : '惜败，调整配装再战！';
      }
      titleEl.style.color = (res && res.won) ? 'var(--success)' : 'var(--accent-bright)';

      const acc = res && typeof res.accuracy === 'number' ? Math.round(res.accuracy) : 0;
      const defaultSub = res && res.mode === 'race'
        ? `完赛耗时 ${formatTime(res.raceTimeSec || 0)}`
        : `比分 ${res ? (res.scoreBlue ?? 0) : 0} : ${res ? (res.scoreRed ?? 0) : 0} · 命中率 ${acc}%`;
      $('res-sub').textContent = (res && res.subtitle) ? res.subtitle : defaultSub;

      if (res && res.mode === 'race') {
        $('res-primary-label').textContent = '最终名次';
        $('res-kills').textContent = `第 ${res.raceRank || 1} 名`;
        $('res-secondary-label').textContent = '完赛用时';
        $('res-damage').textContent = formatTime(res.raceTimeSec || 0);
      } else {
        $('res-primary-label').textContent = '本局击杀';
        $('res-kills').textContent = String(res ? (res.kills ?? 0) : 0);
        $('res-secondary-label').textContent = '总伤害 / 命中率';
        $('res-damage').textContent = `${Math.round(res ? (res.damage ?? 0) : 0)} · ${acc}%`;
      }

      $('res-coins').textContent = `+${Math.round(res ? (res.coinsEarned ?? 0) : 0)}`;
      $('res-gems').textContent = `+${Math.round(res ? (res.gemsEarned ?? 0) : 0)}`;
      $('res-xp').textContent = `+${Math.round(res ? (res.xpEarned ?? 0) : 0)} XP`;
      syncCurrencies();
    },
  });

  /* -----------------------------------------------------------------------
     UI Renderers: Slot Bars, Garage Catalog, Chests & Missions
     ----------------------------------------------------------------------- */

  function renderSlotBars() {
    ['lobby-slot-bar', 'garage-slot-bar'].forEach((id) => {
      const wrap = $(id);
      if (!wrap) return;
      wrap.innerHTML = '';
      save.slots.forEach((slot, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'pill-btn' + (save.activeSlot === idx ? ' active' : '');
        btn.textContent = `${idx + 1}. ${slot.name || `车位${idx + 1}`}`;
        btn.title = slot.desc || slot.name || `车位 ${idx + 1}`;
        btn.addEventListener('click', () => {
          BC_AUDIO.unlock();
          BC_AUDIO.click();
          garage.selectSlot(idx);
          renderSlotBars();
          updateLobbyVehicleSummary();
        });
        wrap.appendChild(btn);
      });
    });
  }

  function renderGarageStatic() {
    // 6-direction quick bar (front / back / left / right / up / down)
    const dirBar = $('dir6-bar');
    if (dirBar) {
      dirBar.innerHTML = '';
      DIR_ORDER.forEach((d) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'dir-btn';
        b.dataset.dir = String(d);
        b.textContent = DIR_SHORT[d];
        b.title = DIR_LABELS[d];
        b.setAttribute('aria-label', DIR_LABELS[d]);
        b.addEventListener('click', () => {
          BC_AUDIO.unlock();
          BC_AUDIO.click();
          if (typeof garage.setFocusedBlockDir === 'function') garage.setFocusedBlockDir(d);
          syncDirBar(typeof garage.getFocusedBlockInfo === 'function' ? garage.getFocusedBlockInfo() : null);
        });
        dirBar.appendChild(b);
      });
    }

    // 6 Categories (single-row non-wrapping tabs)
    const cats = $('garage-cats');
    if (cats) {
      cats.innerHTML = '';
      PART_CATEGORIES.forEach((cat) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'cat-tab';
        b.setAttribute('role', 'tab');
        b.dataset.cat = cat.id;
        b.title = cat.name;
        b.textContent = CATEGORY_SHORT_MAP[cat.id] || cat.name;
        b.addEventListener('click', () => {
          BC_AUDIO.unlock();
          BC_AUDIO.click();
          garage.setCategory(cat.id);
          renderGarageParts();
        });
        cats.appendChild(b);
      });
    }
  }

  function formatPartSpec(p) {
    const bits = [];
    if (typeof p.hp === 'number') bits.push(`HP ${p.hp}`);
    if (typeof p.mass === 'number') bits.push(`${p.mass}t`);
    if (p.desc) bits.push(p.desc);
    return bits.join(' · ');
  }

  function renderGarageParts() {
    syncGarageToolStates();

    const allParts = Object.values(PART_TYPES);
    const unlockedCount = Array.isArray(save.unlockedParts) ? save.unlockedParts.length : 0;
    const progEl = $('g-unlock-progress');
    if (progEl) progEl.textContent = `${unlockedCount}/${allParts.length}`;

    const list = $('garage-parts');
    if (!list) return;
    list.innerHTML = '';

    const catParts = allParts.filter((p) => p.cat === garage.category);
    if (catParts.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'feedback-box';
      empty.textContent = '当前分类暂无零件。';
      list.appendChild(empty);
      return;
    }

    catParts.forEach((p) => {
      const owned = Array.isArray(save.unlockedParts) && save.unlockedParts.includes(p.id);
      const lv = getPartLevel(save, p.id);
      const isCore = p.id === 'core' || p.buildable === false;
      const isSelected = !isCore && garage.selectedPart === p.id && garage.tool === 'place';

      const card = document.createElement('div');
      card.className = 'part-card' + (isSelected ? ' active' : '');
      card.setAttribute('role', 'listitem');
      card.dataset.rarity = p.rarity || 'common';

      const thumb = document.createElement('span');
      thumb.className = 'part-thumb';
      thumb.setAttribute('aria-hidden', 'true');
      if (BC_TEXTURES && BC_TEXTURES.ATLAS_URI && typeof p.texId === 'number') {
        thumb.style.backgroundImage = `url("${BC_TEXTURES.ATLAS_URI}")`;
        thumb.style.backgroundPosition = BC_TEXTURES.getCssBgPosition(p.texId);
      }
      if (p.defaultColor) {
        const dot = document.createElement('i');
        dot.className = 'part-color-dot';
        dot.style.background = p.defaultColor;
        thumb.appendChild(dot);
      }
      if (!owned) thumb.classList.add('locked');

      const selectBtn = document.createElement('button');
      selectBtn.type = 'button';
      selectBtn.className = 'part-select-btn';

      const titleRow = document.createElement('div');
      titleRow.className = 'part-title-row';
      const strong = document.createElement('strong');
      strong.textContent = p.name;
      titleRow.appendChild(strong);

      if (owned) {
        const lvSpan = document.createElement('span');
        lvSpan.className = 'part-lv';
        lvSpan.textContent = `Lv.${lv}`;
        titleRow.appendChild(lvSpan);
      }

      const descSpan = document.createElement('span');
      descSpan.className = 'part-desc';
      descSpan.textContent = formatPartSpec(p);
      descSpan.title = descSpan.textContent;

      selectBtn.appendChild(titleRow);
      selectBtn.appendChild(descSpan);

      selectBtn.addEventListener('click', () => {
        BC_AUDIO.unlock();
        if (isCore) {
          $('g-feedback').textContent = `${p.name}：每台载具唯一必需核心，可点击右侧按钮强化等级提升耐久。`;
          return;
        }
        if (!owned) {
          const res = BC_PROGRESSION.unlockPart(save, p.id);
          if (res && res.msg) $('g-feedback').textContent = res.msg;
          if (res && res.ok) {
            garage.setPart(p.id);
            syncCurrencies();
            renderGarageParts();
          }
          return;
        }
        if (garage.selectedPart === p.id && garage.tool === 'place') {
          garage.setTool('rotate');
          $('g-feedback').textContent = '已切换至「旋转」模式：单击已放置的部件可循环 6 向朝向。';
        } else {
          garage.setPart(p.id);
          if (garage.tool !== 'place') garage.setTool('place');
        }
        renderGarageParts();
      });

      const act = document.createElement('div');
      act.className = 'part-actions';

      if (owned) {
        if (isCore) {
          const coreChip = document.createElement('span');
          coreChip.className = 'tag-chip';
          coreChip.textContent = '核心';
          act.appendChild(coreChip);
        }
        if (lv < 5) {
          const upBtn = document.createElement('button');
          upBtn.type = 'button';
          upBtn.className = 'mini-act-btn upgrade';
          upBtn.textContent = `升 ${lv * 100}`;
          upBtn.title = `消耗 ${lv * 100} 金币强化至 Lv.${lv + 1} (+10% 属性，不增重)`;
          upBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            BC_AUDIO.unlock();
            const res = BC_PROGRESSION.upgradePart(save, p.id);
            if (res && res.msg) $('g-feedback').textContent = res.msg;
            if (res && res.ok) {
              garage.rebuildVisuals();
              updateGarageTelemetry();
              renderGarageParts();
            }
          });
          act.appendChild(upBtn);
        } else {
          const maxChip = document.createElement('span');
          maxChip.className = 'tag-chip';
          maxChip.textContent = 'MAX';
          act.appendChild(maxChip);
        }
      } else {
        const isGem = (p.unlockGems || 0) > 0;
        const unlockBtn = document.createElement('button');
        unlockBtn.type = 'button';
        unlockBtn.className = 'mini-act-btn ' + (isGem ? 'unlock-gems' : 'unlock-coins');
        unlockBtn.textContent = isGem ? `${p.unlockGems}宝石` : `${p.unlockCoins || 0}金币`;
        unlockBtn.title = `解锁 ${p.name}`;
        unlockBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          BC_AUDIO.unlock();
          const res = BC_PROGRESSION.unlockPart(save, p.id);
          if (res && res.msg) $('g-feedback').textContent = res.msg;
          if (res && res.ok) {
            garage.setPart(p.id);
            syncCurrencies();
            renderGarageParts();
          }
        });
        act.appendChild(unlockBtn);
      }

      card.appendChild(thumb);
      card.appendChild(selectBtn);
      card.appendChild(act);
      list.appendChild(card);
    });
  }

  function renderChestsAndMissions() {
    const cg = $('chest-grid');
    if (cg) {
      cg.innerHTML = '';
      CHESTS.forEach((ch) => {
        const card = document.createElement('div');
        card.className = 'chest-card';

        const icon = document.createElement('div');
        icon.className = 'chest-icon';
        icon.style.background = ch.color || '#334155';
        icon.innerHTML = '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>';

        const title = document.createElement('strong');
        title.textContent = ch.name;

        const desc = document.createElement('div');
        desc.className = 'chest-desc';
        desc.textContent = ch.desc || '';

        const odds = document.createElement('div');
        odds.className = 'chest-odds';
        if (ch.weights && typeof ch.weights === 'object') {
          Object.entries(ch.weights).forEach(([rk, wt]) => {
            if (!wt) return;
            const meta = RARITY_INFO && RARITY_INFO[rk];
            const chip = document.createElement('span');
            chip.className = 'tag-chip';
            chip.textContent = `${meta ? meta.name : rk} ${Math.round(wt)}%`;
            if (meta && meta.color) chip.style.color = meta.color;
            odds.appendChild(chip);
          });
        }

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn-primary';
        btn.style.width = '100%';
        btn.textContent = (ch.costGems || 0) > 0 ? `${ch.costGems} 宝石开启` : `${ch.costCoins || 0} 金币开启`;
        btn.addEventListener('click', () => {
          BC_AUDIO.unlock();
          const res = BC_PROGRESSION.openChest(save, ch.id);
          const box = $('chest-reward-box');
          box.classList.remove('has-reward', 'is-error');
          box.innerHTML = '';

          if (!res || !res.ok) {
            box.classList.add('is-error');
            const errTitle = document.createElement('strong');
            errTitle.className = 'val-danger';
            errTitle.textContent = (res && res.msg) ? res.msg : '资源不足，无法开启宝箱。';
            box.appendChild(errTitle);
          } else {
            box.classList.add('has-reward');
            const rw = res.reward || {};
            const rMeta = rw.rarityMeta || (RARITY_INFO && RARITY_INFO[rw.rarity]) || { name: '补给', color: 'var(--accent-bright)' };
            const rBadge = document.createElement('span');
            rBadge.className = 'reward-rarity';
            rBadge.style.color = rMeta.color || 'var(--accent-bright)';
            rBadge.textContent = `[${rMeta.name || '补给'}]`;

            const rTitle = document.createElement('h4');
            rTitle.className = 'reward-title';
            rTitle.textContent = rw.title || '获得补给奖励';

            const rDesc = document.createElement('p');
            rDesc.className = 'reward-desc';
            rDesc.textContent = rw.desc || '';

            box.appendChild(rBadge);
            box.appendChild(rTitle);
            box.appendChild(rDesc);
          }
          syncCurrencies();
        });

        card.appendChild(icon);
        card.appendChild(title);
        card.appendChild(desc);
        if (odds.childElementCount > 0) card.appendChild(odds);
        card.appendChild(btn);
        cg.appendChild(card);
      });
    }

    const ml = $('mission-list');
    if (ml) {
      ml.innerHTML = '';
      const missions = Array.isArray(save.missions) ? save.missions : [];
      MISSION_TEMPLATES.forEach((tpl) => {
        const ms = missions.find((m) => m.id === tpl.id) || { id: tpl.id, progress: 0 };
        const prog = Math.min(tpl.goal, ms.progress || 0);
        const done = (ms.progress || 0) >= tpl.goal;

        const card = document.createElement('div');
        card.className = 'mission-card';

        const info = document.createElement('div');
        info.className = 'mission-info';

        const title = document.createElement('strong');
        title.textContent = `${tpl.title} (${prog}/${tpl.goal})`;

        const sub = document.createElement('div');
        sub.className = 'mission-sub';
        sub.textContent = tpl.desc || '';

        const bar = document.createElement('div');
        bar.className = 'stat-bar';
        const barInner = document.createElement('i');
        barInner.style.width = `${Math.min(100, (prog / Math.max(1, tpl.goal)) * 100)}%`;
        bar.appendChild(barInner);

        const rwLine = document.createElement('div');
        rwLine.className = 'mission-reward-line';
        rwLine.textContent = `奖励：+${tpl.rewardCoins || 0} 金币  +${tpl.rewardGems || 0} 宝石`;

        info.appendChild(title);
        info.appendChild(sub);
        info.appendChild(bar);
        info.appendChild(rwLine);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = done ? 'btn-primary' : 'btn-secondary btn-sm';
        btn.disabled = !done;
        btn.textContent = done ? '领取奖励' : '进行中';
        btn.addEventListener('click', () => {
          BC_AUDIO.unlock();
          const res = BC_PROGRESSION.claimMission(save, tpl.id);
          if (res && res.ok) showToast(res.msg || '任务奖励已领取！');
          renderChestsAndMissions();
          syncCurrencies();
        });

        card.appendChild(info);
        card.appendChild(btn);
        ml.appendChild(card);
      });
    }
  }

  /* -----------------------------------------------------------------------
     Blueprint Import / Export Modal
     ----------------------------------------------------------------------- */

  function openBlueprintModal() {
    blueprintModalOpen = true;
    const modal = $('blueprint-modal');
    const ta = $('bp-textarea');
    const st = $('bp-status');
    if (st) {
      st.classList.add('hidden');
      st.textContent = '';
    }
    try {
      ta.value = garage.exportCurrentSlot();
    } catch (err) {
      ta.value = '';
      if (st) {
        st.textContent = `导出失败：${err.message || err}`;
        st.classList.remove('hidden');
      }
    }
    modal.classList.remove('hidden');
    ta.focus();
    ta.select();
  }

  function closeBlueprintModal() {
    blueprintModalOpen = false;
    $('blueprint-modal').classList.add('hidden');
  }

  /* -----------------------------------------------------------------------
     View Router & Battle Lifecycle
     ----------------------------------------------------------------------- */

  function syncModeAndMapCards() {
    document.querySelectorAll('#mode-list .mode-card').forEach((card) => {
      const act = card.dataset.mode === save.mode;
      card.classList.toggle('active', act);
      card.setAttribute('aria-checked', act ? 'true' : 'false');
    });
    document.querySelectorAll('#map-list .map-card').forEach((card) => {
      const act = card.dataset.map === save.map;
      card.classList.toggle('active', act);
      card.setAttribute('aria-checked', act ? 'true' : 'false');
    });
  }

  function resetHudCache() {
    hudCache.profile = '';
    hudCache.coins = null;
    hudCache.overheated = null;
    hudCache.gyroAssist = null;
    hudCache.cameraMode = '';
    hudCache.pointerLocked = null;
    hudCache.mode = '';
    hudCache.lowHp = null;
    hudCache.shieldHidden = null;
    hudCache.respawnVisible = null;
    hudCache.countdownText = '';
  }

  function switchView(next) {
    if (!screens[next]) return;
    if (view === 'battle' && next !== 'battle' && battle.active) {
      battle.stop();
      BC_AUDIO.updateEngineSound({ active: false });
    }
    if (blueprintModalOpen) closeBlueprintModal();

    view = next;
    Object.entries(screens).forEach(([k, el]) => {
      if (el) el.classList.toggle('hidden', k !== next);
    });
    $('pause-modal').classList.add('hidden');
    $('result-modal').classList.add('hidden');
    $('respawn-banner').classList.add('hidden');
    $('hud-race-countdown').classList.add('hidden');

    if (document.pointerLockElement && next !== 'battle') {
      try { document.exitPointerLock(); } catch { /* ignore */ }
    }

    glCanvas.style.cursor = next === 'garage' ? 'crosshair' : 'default';

    document.querySelectorAll('.lobby-nav .nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === next);
    });

    if (next === 'lobby') {
      garage.onEnterWorkshop(true);
      renderSlotBars();
      syncModeAndMapCards();
      updateLobbyVehicleSummary();
    } else if (next === 'garage') {
      garage.onEnterWorkshop(false);
      renderSlotBars();
      renderGarageParts();
      updateGarageTelemetry();
    } else if (next === 'chests') {
      garage.onEnterWorkshop(true);
      renderChestsAndMissions();
    }
    syncCurrencies();
  }

  function startBattle(modeOverride = null, mapOverride = null) {
    const mode = VALID_MODES.includes(modeOverride) ? modeOverride : save.mode;
    let mapId = VALID_MAPS.includes(mapOverride) ? mapOverride : save.map;
    if (modeOverride === 'sandbox' && !mapOverride && save.mode !== 'sandbox') {
      mapId = 'proving_ground';
    }
    if (mode === 'race' && !mapOverride && save.mode !== 'race') {
      mapId = 'neon_circuit';
    }

    blurActiveButton();
    resetHudCache();
    $('kill-feed').innerHTML = '';
    switchView('battle');
    battle.start(mode, mapId);
  }

  function togglePause() {
    if (view !== 'battle' || !battle.active) return;
    const nextPaused = !battle.paused;
    battle.setPaused(nextPaused);
    $('pause-modal').classList.toggle('hidden', !nextPaused);
    if (nextPaused && document.pointerLockElement) {
      try { document.exitPointerLock(); } catch { /* ignore */ }
    }
    if (nextPaused) {
      BC_AUDIO.updateEngineSound({ active: false });
    }
    BC_AUDIO.click();
  }

  /* -----------------------------------------------------------------------
     DOM Event Wiring
     ----------------------------------------------------------------------- */

  // Lobby Navigation & Back Buttons
  document.querySelectorAll('.lobby-nav .nav-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      BC_AUDIO.unlock();
      BC_AUDIO.click();
      switchView(btn.dataset.tab);
    });
  });

  document.querySelectorAll('.back-lobby-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      BC_AUDIO.unlock();
      BC_AUDIO.click();
      switchView('lobby');
    });
  });

  // Mode & Map Selectors
  document.querySelectorAll('#mode-list .mode-card').forEach((card) => {
    card.addEventListener('click', () => {
      BC_AUDIO.unlock();
      BC_AUDIO.click();
      const nextMode = card.dataset.mode;
      if (!VALID_MODES.includes(nextMode)) return;
      save.mode = nextMode;
      if (nextMode === 'race') save.map = 'neon_circuit';
      else if (nextMode === 'sandbox') save.map = 'proving_ground';
      else if ((nextMode === 'team' || nextMode === 'deathmatch') && save.map === 'neon_circuit') {
        save.map = 'skyport_city';
      }
      persistSave(save);
      syncModeAndMapCards();
    });
  });

  document.querySelectorAll('#map-list .map-card').forEach((card) => {
    card.addEventListener('click', () => {
      BC_AUDIO.unlock();
      BC_AUDIO.click();
      const nextMap = card.dataset.map;
      if (!VALID_MAPS.includes(nextMap)) return;
      save.map = nextMap;
      persistSave(save);
      syncModeAndMapCards();
    });
  });

  // Lobby Action Buttons
  $('lobby-test-btn').addEventListener('click', () => {
    BC_AUDIO.unlock();
    BC_AUDIO.click();
    startBattle('sandbox', save.mode === 'sandbox' ? save.map : 'proving_ground');
  });

  $('lobby-play-btn').addEventListener('click', () => {
    BC_AUDIO.unlock();
    BC_AUDIO.click();
    startBattle(save.mode, save.map);
  });

  $('mute-btn').addEventListener('click', () => {
    BC_AUDIO.unlock();
    save.muted = !save.muted;
    BC_AUDIO.setMuted(save.muted);
    persistSave(save);
    syncMuteIcon();
  });

  // Garage Controls
  const slotNameInput = $('g-slot-name');
  if (slotNameInput) {
    slotNameInput.addEventListener('change', () => {
      const clean = slotNameInput.value.trim();
      if (clean) {
        garage.renameSlot(clean);
        renderSlotBars();
        updateLobbyVehicleSummary();
      } else {
        const cur = save.slots[save.activeSlot];
        slotNameInput.value = cur ? cur.name : '';
      }
    });
  }

  document.querySelectorAll('[data-tool]').forEach((btn) => {
    btn.addEventListener('click', () => {
      BC_AUDIO.unlock();
      BC_AUDIO.click();
      garage.setTool(btn.dataset.tool);
      renderGarageParts();
    });
  });

  $('mirror-btn').addEventListener('click', () => {
    BC_AUDIO.unlock();
    BC_AUDIO.click();
    garage.toggleMirror();
    syncGarageToolStates();
  });

  $('g-rot-btn').addEventListener('click', () => {
    BC_AUDIO.unlock();
    BC_AUDIO.click();
    if (typeof garage.cycleFocusedBlockDir === 'function') garage.cycleFocusedBlockDir();
    else garage.rotateBlock();
    syncGarageToolStates();
  });

  $('g-indicators-btn').addEventListener('click', () => {
    BC_AUDIO.unlock();
    BC_AUDIO.click();
    garage.toggleIndicators();
    syncGarageToolStates();
  });

  $('g-undo-btn').addEventListener('click', () => {
    BC_AUDIO.unlock();
    garage.undo();
  });

  $('g-redo-btn').addEventListener('click', () => {
    BC_AUDIO.unlock();
    garage.redo();
  });

  $('g-reset-btn').addEventListener('click', () => {
    BC_AUDIO.unlock();
    BC_AUDIO.click();
    garage.resetSlotTemplate();
  });

  $('g-clear-btn').addEventListener('click', () => {
    BC_AUDIO.unlock();
    BC_AUDIO.click();
    garage.clearToCore();
  });

  $('g-unlock-all-btn').addEventListener('click', () => {
    BC_AUDIO.unlock();
    BC_AUDIO.click();
    const res = BC_PROGRESSION.unlockAllSandbox(save);
    if (res && res.msg) {
      $('g-feedback').textContent = res.msg;
      showToast(res.msg);
    }
    syncCurrencies();
    renderGarageParts();
  });

  $('g-test-btn').addEventListener('click', () => {
    BC_AUDIO.unlock();
    BC_AUDIO.click();
    startBattle('sandbox', 'proving_ground');
  });

  $('g-play-btn').addEventListener('click', () => {
    BC_AUDIO.unlock();
    BC_AUDIO.click();
    startBattle(save.mode, save.map);
  });

  // Blueprint Modal Events
  $('g-blueprint-btn').addEventListener('click', () => {
    BC_AUDIO.unlock();
    BC_AUDIO.click();
    openBlueprintModal();
  });

  $('bp-close-btn').addEventListener('click', () => {
    BC_AUDIO.click();
    closeBlueprintModal();
  });

  $('blueprint-modal').addEventListener('click', (e) => {
    if (e.target === $('blueprint-modal')) closeBlueprintModal();
  });

  $('bp-copy-btn').addEventListener('click', () => {
    BC_AUDIO.unlock();
    BC_AUDIO.click();
    const ta = $('bp-textarea');
    const st = $('bp-status');
    const text = ta.value;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).then(() => {
        st.textContent = '已复制当前车位蓝图 JSON 到剪贴板！';
        st.classList.remove('hidden');
      }).catch(() => {
        ta.select();
        document.execCommand('copy');
        st.textContent = '已选中并尝试复制到剪贴板。';
        st.classList.remove('hidden');
      });
    } else {
      ta.select();
      document.execCommand('copy');
      st.textContent = '已选中并复制蓝图 JSON。';
      st.classList.remove('hidden');
    }
  });

  $('bp-import-btn').addEventListener('click', () => {
    BC_AUDIO.unlock();
    BC_AUDIO.click();
    const raw = $('bp-textarea').value.trim();
    const st = $('bp-status');
    if (!raw) {
      st.textContent = '请先粘贴有效的蓝图 JSON 内容。';
      st.classList.remove('hidden');
      return;
    }
    const res = garage.importIntoCurrentSlot(raw);
    if (res && res.ok) {
      $('g-feedback').textContent = res.msg || '蓝图导入成功！';
      renderSlotBars();
      updateGarageTelemetry();
      closeBlueprintModal();
    } else {
      st.textContent = (res && res.msg) ? res.msg : '导入失败：蓝图 JSON 格式不正确。';
      st.classList.remove('hidden');
    }
  });

  // Battle HUD & Modal Controls
  $('hud-view-btn').addEventListener('click', () => {
    BC_AUDIO.unlock();
    BC_AUDIO.click();
    blurActiveButton();
    battle.toggleCameraMode();
  });

  $('hud-flip-btn').addEventListener('click', () => {
    BC_AUDIO.unlock();
    BC_AUDIO.click();
    blurActiveButton();
    battle.triggerFlipUpright();
  });

  $('hud-gyro-btn').addEventListener('click', () => {
    BC_AUDIO.unlock();
    BC_AUDIO.click();
    blurActiveButton();
    battle.toggleGyroAssist();
  });

  $('hud-pause-btn').addEventListener('click', () => {
    BC_AUDIO.unlock();
    blurActiveButton();
    togglePause();
  });

  $('hud-sb-reset-btn').addEventListener('click', () => {
    BC_AUDIO.unlock();
    BC_AUDIO.click();
    blurActiveButton();
    battle.sandboxResetPosition();
  });

  $('hud-sb-respawn-btn').addEventListener('click', () => {
    BC_AUDIO.unlock();
    BC_AUDIO.click();
    blurActiveButton();
    battle.sandboxRespawnTargets();
  });

  $('resume-btn').addEventListener('click', () => {
    BC_AUDIO.unlock();
    togglePause();
  });

  $('pause-garage-btn').addEventListener('click', () => {
    BC_AUDIO.unlock();
    BC_AUDIO.click();
    switchView('garage');
  });

  $('pause-lobby-btn').addEventListener('click', () => {
    BC_AUDIO.unlock();
    BC_AUDIO.click();
    switchView('lobby');
  });

  $('res-retry-btn').addEventListener('click', () => {
    BC_AUDIO.unlock();
    BC_AUDIO.click();
    startBattle(battle.mode || save.mode, battle.mapId || save.map);
  });

  $('res-garage-btn').addEventListener('click', () => {
    BC_AUDIO.unlock();
    BC_AUDIO.click();
    switchView('garage');
  });

  $('res-lobby-btn').addEventListener('click', () => {
    BC_AUDIO.unlock();
    BC_AUDIO.click();
    switchView('lobby');
  });

  /* -----------------------------------------------------------------------
     Canvas Pointer, Pointer Lock, Wheel, Keyboard & Blur Bridge
     ----------------------------------------------------------------------- */

  glCanvas.addEventListener('contextmenu', (e) => e.preventDefault());

  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === glCanvas;
    battle.onPointerLockChange(locked);
    if (hudCache.pointerLocked !== locked) {
      hudCache.pointerLocked = locked;
      const chip = $('hud-lock-chip');
      if (chip) {
        chip.textContent = locked ? '已锁定瞄准' : '点击锁鼠';
        chip.classList.toggle('locked', locked);
      }
    }
  });

  glCanvas.addEventListener('pointerdown', (e) => {
    BC_AUDIO.unlock();
    const rect = glCanvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    hasLastPointer = true;

    if (view === 'garage' && !blueprintModalOpen) {
      garage.handlePointerDown(x, y, e.button, e.shiftKey);
    } else if (view === 'battle' && battle.active && !battle.paused) {
      blurActiveButton();
      battle.onMouseDown(e.button);
      if (e.button === 0 && !battle.pointerLocked && typeof glCanvas.requestPointerLock === 'function') {
        try {
          const req = glCanvas.requestPointerLock();
          if (req && typeof req.catch === 'function') req.catch(() => {});
        } catch {
          /* ignore pointer lock rejection */
        }
      }
    }
  });

  window.addEventListener('pointermove', (e) => {
    const rect = glCanvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (view === 'garage' && !blueprintModalOpen) {
      garage.handlePointerMove(x, y, e.shiftKey);
    } else if (view === 'battle' && battle.active && !battle.paused) {
      let dx = typeof e.movementX === 'number' ? e.movementX : 0;
      let dy = typeof e.movementY === 'number' ? e.movementY : 0;
      if (!battle.pointerLocked && dx === 0 && dy === 0 && hasLastPointer) {
        dx = e.clientX - lastPointerX;
        dy = e.clientY - lastPointerY;
      }
      battle.onMouseMove(dx, dy, e.buttons || 0);
    }
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    hasLastPointer = true;
  });

  window.addEventListener('pointerup', (e) => {
    const rect = glCanvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (view === 'garage' && !blueprintModalOpen) {
      garage.handlePointerUp(x, y, e.button, e.shiftKey);
    } else if (view === 'battle' && battle.active) {
      battle.onMouseUp(e.button);
    }
  });

  glCanvas.addEventListener('wheel', (e) => {
    if (view === 'garage' && !blueprintModalOpen) {
      e.preventDefault();
      garage.handleWheel(e.deltaY);
    } else if (view === 'battle' && battle.active && !battle.paused) {
      e.preventDefault();
      battle.onWheel(e.deltaY);
    }
  }, { passive: false });

  window.addEventListener('keydown', (e) => {
    if (blueprintModalOpen) {
      if (e.code === 'Escape') closeBlueprintModal();
      return;
    }
    if (isTextInputFocused()) {
      if (e.code === 'Escape') document.activeElement.blur();
      return;
    }

    if (e.code === 'KeyM' && !e.repeat && !e.ctrlKey && !e.metaKey) {
      $('mute-btn').click();
      return;
    }

    if (view === 'garage') {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.code === 'KeyZ') {
        e.preventDefault();
        BC_AUDIO.unlock();
        if (e.shiftKey) garage.redo();
        else garage.undo();
        return;
      }
      if (mod && e.code === 'KeyY') {
        e.preventDefault();
        BC_AUDIO.unlock();
        garage.redo();
        return;
      }
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        if (typeof garage.setShiftHeld === 'function') garage.setShiftHeld(true);
      }
      if (!mod && !e.repeat) {
        if (e.code === 'Digit1') {
          garage.setTool('place');
        } else if (e.code === 'Digit2') {
          garage.setTool('rotate');
        } else if (e.code === 'Digit3' || e.code === 'KeyX') {
          garage.setTool('remove');
        } else if (e.code === 'KeyR') {
          BC_AUDIO.unlock();
          if (typeof garage.cycleFocusedBlockDir === 'function') garage.cycleFocusedBlockDir();
          else garage.rotateBlock();
        } else if (e.code === 'KeyC') {
          BC_AUDIO.unlock();
          garage.toggleMirror();
        } else {
          return;
        }
        syncGarageToolStates();
        renderGarageParts();
      }
      return;
    }

    if (view === 'battle' && battle.active) {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (e.ctrlKey && ['KeyS', 'KeyA', 'KeyD', 'KeyF', 'KeyG'].includes(e.code)) {
        e.preventDefault();
      }
      if (!e.repeat && (e.code === 'KeyP' || (e.code === 'Escape' && !battle.pointerLocked))) {
        togglePause();
        return;
      }
      if (battle.paused) return;

      if (!e.repeat) {
        if (e.code === 'KeyV') {
          battle.toggleCameraMode();
          return;
        }
        if (e.code === 'KeyT') {
          battle.toggleGyroAssist();
          return;
        }
        if (e.code === 'KeyG') {
          battle.triggerFlipUpright();
          return;
        }
        if (e.code === 'KeyR' && battle.mode === 'sandbox') {
          battle.sandboxResetPosition();
          return;
        }
      }

      battle.onKeyDown(e.code);
    }
  });

  window.addEventListener('keyup', (e) => {
    if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && garage && typeof garage.setShiftHeld === 'function') {
      garage.setShiftHeld(false);
    }
    if (view === 'battle' && battle.active) {
      battle.onKeyUp(e.code);
    }
  });

  window.addEventListener('blur', () => {
    hasLastPointer = false;
    if (garage && typeof garage.setShiftHeld === 'function') garage.setShiftHeld(false);
    if (battle && typeof battle.onBlur === 'function') {
      battle.onBlur();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && battle && typeof battle.onBlur === 'function') {
      battle.onBlur();
    }
  });

  function syncOverlaySize() {
    if (!overlayCanvas) return;
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    if (overlayCanvas.width !== w || overlayCanvas.height !== h) {
      overlayCanvas.width = w;
      overlayCanvas.height = h;
    }
  }

  window.addEventListener('resize', () => {
    renderer.resize();
    syncOverlaySize();
  });

  /* -----------------------------------------------------------------------
     Boot & Main Animation Loop
     ----------------------------------------------------------------------- */

  syncOverlaySize();
  renderGarageStatic();
  renderSlotBars();
  syncModeAndMapCards();
  switchView('lobby');

  let lastTs = performance.now();
  function mainLoop(ts) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;

    if (view === 'lobby' || view === 'chests') {
      if (overlayCtx) overlayCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
      garage.renderLobbyShowcase(dt);
    } else if (view === 'garage') {
      if (overlayCtx) overlayCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
      garage.renderWorkshop(dt);
    } else if (view === 'battle') {
      battle.update(dt);
      battle.render(dt);
    }

    requestAnimationFrame(mainLoop);
  }
  requestAnimationFrame(mainLoop);

  // Public namespace per TECH_CONTRACT.md Section 3.12
  window.BC_APP = {
    save,
    renderer,
    garage,
    battle,
    switchView,
    startBattle,
  };
})();
