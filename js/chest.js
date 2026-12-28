/* Blocky Cars Offline v3.0 — Progression System:
 * 3-tier supply chests, 40-part unlock/upgrade (Lv.1-5, mass-neutral), sandbox unlock-all, repeatable missions.
 */
(function (global) {
  'use strict';

  function playSfx(fnName) {
    if (global.BC_AUDIO && typeof global.BC_AUDIO[fnName] === 'function') {
      global.BC_AUDIO[fnName]();
    }
  }

  function pickRarity(weights) {
    const entries = Object.entries(weights);
    let total = 0;
    for (let i = 0; i < entries.length; i++) total += entries[i][1];
    let r = Math.random() * total;
    for (let i = 0; i < entries.length; i++) {
      r -= entries[i][1];
      if (r <= 0) return entries[i][0];
    }
    return entries[0] ? entries[0][0] : 'common';
  }

  function openChest(save, chestId) {
    const data = global.BC_DATA;
    const chest = data.CHESTS.find((c) => c.id === chestId);
    if (!chest) return { ok: false, msg: '宝箱不存在' };
    if (chest.costCoins > 0 && save.coins < chest.costCoins) {
      return { ok: false, msg: `金币不足（需要 ${chest.costCoins} 金币）` };
    }
    if (chest.costGems > 0 && save.gems < chest.costGems) {
      return { ok: false, msg: `宝石不足（需要 ${chest.costGems} 宝石）` };
    }

    save.coins -= chest.costCoins;
    save.gems -= chest.costGems;

    const rarity = pickRarity(chest.weights);
    const rarityMeta = data.RARITY_INFO[rarity] || data.RARITY_INFO.common;
    const allParts = Object.values(data.PART_TYPES);

    // 1. Try unlocking a locked buildable part of matching rarity (or high-tier fallback for apex crate)
    let lockedCandidates = allParts.filter(
      (p) => p.buildable && !save.unlockedParts.includes(p.id) && p.rarity === rarity
    );
    if (lockedCandidates.length === 0 && (rarity === 'epic' || rarity === 'legendary')) {
      lockedCandidates = allParts.filter(
        (p) => p.buildable && !save.unlockedParts.includes(p.id) &&
               (p.rarity === 'legendary' || p.rarity === 'epic' || p.rarity === 'rare')
      );
    }

    let reward;
    if (lockedCandidates.length > 0 && Math.random() < 0.72) {
      const part = lockedCandidates[Math.floor(Math.random() * lockedCandidates.length)];
      save.unlockedParts.push(part.id);
      const pRarityMeta = data.RARITY_INFO[part.rarity] || rarityMeta;
      reward = {
        kind: 'part',
        title: `新模块：${part.name}`,
        desc: part.desc,
        rarity: part.rarity,
        rarityMeta: pRarityMeta,
        partId: part.id,
      };
    } else {
      // 2. Try granting a free +1 upgrade to an unlocked part (< Lv.5)
      let upgradePool = save.unlockedParts.filter((id) => {
        const def = data.PART_TYPES[id];
        return def && def.rarity === rarity && data.getPartLevel(save, id) < 5;
      });
      if (upgradePool.length === 0) {
        upgradePool = save.unlockedParts.filter(
          (id) => data.PART_TYPES[id] && data.getPartLevel(save, id) < 5
        );
      }

      if (upgradePool.length > 0 && Math.random() < 0.62) {
        const pid = upgradePool[Math.floor(Math.random() * upgradePool.length)];
        const newLv = data.getPartLevel(save, pid) + 1;
        if (!save.partLevels) save.partLevels = {};
        save.partLevels[pid] = newLv;
        const pdef = data.PART_TYPES[pid];
        reward = {
          kind: 'upgrade',
          title: `免费强化：${pdef.name} Lv.${newLv}`,
          desc: 'HP / 火力 / 护盾永久 +10%（不增加质量，不破坏重心）',
          rarity,
          rarityMeta,
          partId: pid,
        };
      } else {
        // 3. Currency jackpot scaled by rolled rarity
        const bonusCoins = rarity === 'legendary' ? 480 : rarity === 'epic' ? 280 : rarity === 'rare' ? 160 : 100;
        const bonusGems = rarity === 'legendary' ? 22 : rarity === 'epic' ? 12 : rarity === 'rare' ? 6 : 3;
        save.coins += bonusCoins;
        save.gems += bonusGems;
        reward = {
          kind: 'currency',
          title: '军工资源补给包',
          desc: `+${bonusCoins} 金币 · +${bonusGems} 宝石`,
          rarity,
          rarityMeta,
        };
      }
    }

    data.persistSave(save);
    playSfx('chestOpen');
    return { ok: true, reward };
  }

  function unlockPart(save, partId) {
    const data = global.BC_DATA;
    const def = data.PART_TYPES[partId];
    if (!def) return { ok: false, msg: '无效的部件 ID' };
    if (save.unlockedParts.includes(partId)) {
      return { ok: true, msg: `已拥有【${def.name}】` };
    }
    if (def.unlockCoins > 0) {
      if (save.coins < def.unlockCoins) {
        return { ok: false, msg: `金币不足（解锁【${def.name}】需要 ${def.unlockCoins} 金币）` };
      }
      save.coins -= def.unlockCoins;
    } else if (def.unlockGems > 0) {
      if (save.gems < def.unlockGems) {
        return { ok: false, msg: `宝石不足（解锁【${def.name}】需要 ${def.unlockGems} 宝石）` };
      }
      save.gems -= def.unlockGems;
    }
    save.unlockedParts.push(partId);
    data.persistSave(save);
    playSfx('pickup');
    return { ok: true, msg: `已解锁【${def.name}】！` };
  }

  function upgradePart(save, partId) {
    const data = global.BC_DATA;
    const def = data.PART_TYPES[partId];
    if (!def) return { ok: false, msg: '无效的部件 ID' };
    if (!save.unlockedParts.includes(partId)) {
      return { ok: false, msg: '尚未解锁该部件' };
    }
    const lv = data.getPartLevel(save, partId);
    if (lv >= 5) {
      return { ok: false, msg: `【${def.name}】已达最高等级 Lv.5` };
    }
    const cost = lv * 100; // Lv.1->2: 100, Lv.2->3: 200, Lv.3->4: 300, Lv.4->5: 400
    if (save.coins < cost) {
      return { ok: false, msg: `金币不足（强化至 Lv.${lv + 1} 需要 ${cost} 金币）` };
    }
    save.coins -= cost;
    if (!save.partLevels) save.partLevels = {};
    const newLevel = lv + 1;
    save.partLevels[partId] = newLevel;
    data.persistSave(save);
    playSfx('pickup');
    return {
      ok: true,
      msg: `【${def.name}】已强化至 Lv.${newLevel}（HP/伤害/护盾 +10%，质量不变）`,
      newLevel,
    };
  }

  function unlockAllSandbox(save) {
    const data = global.BC_DATA;
    const allIds = Object.keys(data.PART_TYPES);
    const set = new Set(save.unlockedParts || []);
    let newlyUnlocked = 0;
    for (let i = 0; i < allIds.length; i++) {
      if (!set.has(allIds[i])) {
        set.add(allIds[i]);
        newlyUnlocked++;
      }
    }
    save.unlockedParts = Array.from(set);
    save.sandboxUnlocked = true;
    data.persistSave(save);
    playSfx('chestOpen');
    const msg = newlyUnlocked > 0
      ? `创意沙盒已开启：新解锁 ${newlyUnlocked} 种部件，全部 ${allIds.length} 种模块免费畅拼！`
      : `全部 ${allIds.length} 种载具模块已处于解锁状态！`;
    return { ok: true, msg };
  }

  function claimMission(save, missionId) {
    const data = global.BC_DATA;
    const ms = Array.isArray(save.missions) ? save.missions.find((m) => m.id === missionId) : null;
    const tpl = data.MISSION_TEMPLATES.find((t) => t.id === missionId);
    if (!ms || !tpl) return { ok: false, msg: '任务不存在' };
    if ((ms.progress || 0) < tpl.goal) return { ok: false, msg: '任务尚未完成' };

    save.coins += tpl.rewardCoins;
    save.gems += tpl.rewardGems;
    ms.progress = 0; // Repeatable offline mission
    data.persistSave(save);
    playSfx('chestOpen');
    return {
      ok: true,
      msg: `任务奖励已领取：+${tpl.rewardCoins} 金币，+${tpl.rewardGems} 宝石`,
      coins: tpl.rewardCoins,
      gems: tpl.rewardGems,
    };
  }

  global.BC_PROGRESSION = {
    openChest,
    unlockPart,
    upgradePart,
    unlockAllSandbox,
    claimMission,
  };
})(window);
