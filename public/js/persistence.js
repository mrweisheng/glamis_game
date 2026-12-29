// 3 槽本地存档：快照构建、读档恢复与定时自动保存。
// 所有数据保存在浏览器 localStorage，不依赖服务端。
import { createSaveManager, createAutoSaver, SAVE_VERSION } from './save-game.js';
import { VEHICLE_SANDRAIL, VEHICLE_PICKUP } from './vehicle-slots.js';

export function createPersistence({ storage, slots, vehicles, missions, exploration, settings, sfx, nodePulse, activateVehicle, yawOf, getPlayTimeSec, setPlayTimeSec, onError, onGameplaySettings }) {
  const ACTIVE_SLOT_KEY = 'glamis-active-slot';
  const saveManager = createSaveManager(storage);
  const readActiveSlot = () => {
    const n = Number(storage.getItem(ACTIVE_SLOT_KEY));
    return Number.isInteger(n) && n >= 1 && n <= 3 ? n : 1;
  };
  let activeSlot = readActiveSlot();
  let autosaveEnabled = true;

  function vehicleSnapshot(id) {
    const c = vehicles[id].car;
    return {
      position: { x: c.pos.x, y: c.pos.y, z: c.pos.z },
      yaw: yawOf(c),
      physics: c.serializeState(),
      driveMode: id === VEHICLE_PICKUP ? slots.getDriveMode(id) : null,
    };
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
      settings: { gameplay: { skin: settings.car } },
    };
  }

  const autoSaver = createAutoSaver({
    manager: saveManager,
    getSnapshot: buildSnapshot,
    intervalMs: 45000,
    onError: (e) => { if (onError) onError(e); else console.warn('自动保存失败', e); },
  });

  function saveNow() { if (autosaveEnabled) autoSaver.flush(activeSlot); }
  function setActiveSlot(slot) {
    activeSlot = slot;
    try { storage.setItem(ACTIVE_SLOT_KEY, String(slot)); } catch { /* private mode */ }
  }

  function applySnapshot(snapshot) {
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
      if (!saved) continue;
      const restored = saved.physics ? v.car.restoreState(saved.physics) : false;
      if (!restored && saved.position) v.car.reset(saved.position.x, saved.position.z, saved.yaw || 0);
      if (v.drive && slots.getDriveMode(id)) v.drive.load({ vehicleId: VEHICLE_PICKUP, mode: slots.getDriveMode(id) });
    }
    setPlayTimeSec(snapshot.playTimeSec || 0);
    onGameplaySettings?.(snapshot.settings?.gameplay);
    activateVehicle(slots.current);
    exploration.markDiscontinuity();   // 读档后轨迹从断点重新开始
  }

  return {
    saveManager, autoSaver, buildSnapshot, applySnapshot, saveNow, setActiveSlot,
    get activeSlot() { return activeSlot; },
    get autosaveEnabled() { return autosaveEnabled; },
    startAutosave() { if (autosaveEnabled) autoSaver.start(activeSlot); },
    pauseAutosave() { autosaveEnabled = false; autoSaver.stop(); },
    resumeAutosave() { autosaveEnabled = true; autoSaver.start(activeSlot); },
  };
}
