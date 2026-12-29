// 3 槽本地存档：快照构建、读档恢复与定时自动保存。
// 所有数据保存在浏览器 localStorage，不依赖服务端；写入协议由 save-game.js 的双副本加指针负责。
import { createSaveManager, createAutoSaver, SAVE_VERSION, GAMEPLAY_SETTING_KEYS } from './save-game.js';
import { VEHICLE_SANDRAIL, VEHICLE_PICKUP } from './vehicle-slots.js';

export function createPersistence({
  storage, slots, vehicles, missions, exploration, settings, sfx, nodePulse,
  activateVehicle, yawOf, getPlayTimeSec, setPlayTimeSec,
  onError, onGameplaySettings, onSaveState,
}) {
  const ACTIVE_SLOT_KEY = 'glamis-active-slot';
  const saveManager = createSaveManager(storage);
  const readActiveSlot = () => {
    const n = Number(storage.getItem(ACTIVE_SLOT_KEY));
    return Number.isInteger(n) && n >= 1 && n <= 3 ? n : 1;
  };
  let activeSlot = readActiveSlot();
  let autosaveEnabled = true;
  let readOnly = false;
  let readOnlyReason = '';
  let lastSaveAt = null;
  let lastSaveError = null;

  function vehicleSnapshot(id) {
    const c = vehicles[id].car;
    return {
      position: { x: c.pos.x, y: c.pos.y, z: c.pos.z },
      yaw: yawOf(c),
      physics: c.serializeState(),
      driveMode: id === VEHICLE_PICKUP ? slots.getDriveMode(id) : null,
    };
  }

  // 槽内只保存影响驾驶的偏好白名单；画质、声音、按键、舒适度等仍为设备级设置。
  function gameplaySnapshot() {
    const out = {};
    if (typeof settings.car === 'string') out.skin = settings.car;
    for (const key of GAMEPLAY_SETTING_KEYS) {
      if (key === 'skin' || settings[key] === undefined) continue;
      out[key] = settings[key];
    }
    return out;
  }

  function buildSnapshot() {
    const s = slots.serialize();
    return {
      version: SAVE_VERSION,
      savedAt: Date.now(),
      playTimeSec: getPlayTimeSec(),
      missions: missions.serialize(),
      exploration: exploration.serialize(),
      unlockedVehicles: s.unlocked,
      currentVehicle: s.current,
      vehicles: { sandrail: vehicleSnapshot(VEHICLE_SANDRAIL), pickup: vehicleSnapshot(VEHICLE_PICKUP) },
      worldChanges: [...missions.worldChanges],
      nodes: exploration.activeNodes,
      lastStablePositions: s.stable,
      settings: { gameplay: gameplaySnapshot() },
    };
  }

  function reportState(ok, extra = {}) {
    onSaveState?.({ ok, lastSaveAt, error: lastSaveError, readOnly, readOnlyReason, ...extra });
  }

  // 定时保存与手动保存统一从这两个出口回报，避免页首成功时间与槽摘要各说各话。
  function handleSaveSuccess(result) {
    lastSaveAt = result?.savedAt ?? Date.now();
    lastSaveError = null;
    reportState(true, { result });
  }
  function handleSaveFailure(result) {
    lastSaveError = result;
    if (onError) onError(result); else console.warn('自动保存失败', result);
    reportState(false, { error: result });
  }

  const autoSaver = createAutoSaver({
    manager: saveManager,
    getSnapshot: buildSnapshot,
    intervalMs: 45000,
    onSuccess: handleSaveSuccess,
    onError: handleSaveFailure,
  });

  function saveNow(slot = activeSlot) {
    if (readOnly) {
      const res = { ok: false, slot, reason: 'save.readOnly', readOnly: true };
      lastSaveError = res;
      reportState(false, { error: res });
      return res;
    }
    if (!autosaveEnabled) return { ok: false, slot, reason: 'save.paused' };
    return autoSaver.flush(slot);
  }
  function setActiveSlot(slot) {
    activeSlot = slot;
    try { storage.setItem(ACTIVE_SLOT_KEY, String(slot)); } catch { /* private mode */ }
  }

  function applySnapshot(snapshot) {
    const warnings = [];
    sfx.stopAll();              // 读档：进行中的过程声全部收掉
    nodePulse.cancel();         // 读档：进行中的扩散动画作废，探索位图以存档为准
    missions.load(snapshot.missions);
    exploration.load(snapshot.exploration);
    slots.load({
      unlocked: snapshot.unlockedVehicles,
      current: snapshot.currentVehicle,
      driveModes: { pickup: snapshot.vehicles?.pickup?.driveMode },
      positions: {},
      stable: snapshot.lastStablePositions,
    });
    for (const id of [VEHICLE_SANDRAIL, VEHICLE_PICKUP]) {
      const saved = snapshot.vehicles?.[id];
      const v = vehicles[id];
      let restored = false;
      const hasPhysics = saved?.physics && Object.keys(saved.physics).length > 0;
      if (hasPhysics) restored = v.car.restoreState(saved.physics);
      if (restored) {
        // 物理快照已完整恢复
      } else if (saved?.position) {
        v.car.reset(saved.position.x, saved.position.z, saved.yaw || 0);
        if (hasPhysics) warnings.push(`${id}.physicsRebuiltFromPosition`);
      } else {
        // 无效/缺失的局部车态：用本槽受验稳定点（或出场安全锚）重建。
        const pose = slots.getStable(id);
        v.car.reset(pose.x, pose.z, pose.yaw || 0);
        warnings.push(`${id}.poseRebuiltFromAnchor`);
      }
      if (v.drive && slots.getDriveMode(id)) v.drive.load({ vehicleId: VEHICLE_PICKUP, mode: slots.getDriveMode(id) });
    }
    setPlayTimeSec(snapshot.playTimeSec || 0);
    onGameplaySettings?.(snapshot.settings?.gameplay);
    activateVehicle(slots.current);
    exploration.markDiscontinuity();   // 读档后轨迹从断点重新开始
    return { warnings };
  }

  return {
    saveManager, autoSaver, buildSnapshot, applySnapshot, saveNow, setActiveSlot,
    get activeSlot() { return activeSlot; },
    get autosaveEnabled() { return autosaveEnabled; },
    get readOnly() { return readOnly; },
    get readOnlyReason() { return readOnlyReason; },
    get lastSaveAt() { return lastSaveAt; },
    get lastSaveError() { return lastSaveError; },
    startAutosave() { if (autosaveEnabled && !readOnly) autoSaver.start(activeSlot); },
    pauseAutosave() { autosaveEnabled = false; autoSaver.stop(); },
    resumeAutosave() { autosaveEnabled = true; if (!readOnly) autoSaver.start(activeSlot); },
    // 另一窗口改动了当前槽：只读并停写，等玩家重新载入，绝不静默覆盖。
    markExternalChange(reason = '另一个窗口修改了存档') {
      readOnly = true;
      readOnlyReason = reason;
      autoSaver.stop();
      reportState(false, { error: { ok: false, reason: 'save.externalChange' } });
    },
    markSaveSuccess() { lastSaveAt = Date.now(); lastSaveError = null; reportState(true); },
  };
}
