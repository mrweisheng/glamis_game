export const MISSION_STATUS = Object.freeze({
  HIDDEN: 'hidden',
  AVAILABLE: 'available',
  TRACKED: 'tracked',
  COMPLETED: 'completed',
});

export const MISSION_EVENT = Object.freeze({
  COMPLETED: 'mission.completed',
  DISCOVERED: 'mission.discovered',
  VEHICLE_UNLOCKED: 'vehicle.unlocked',
  BATCH_UNLOCKED: 'mission.batchUnlocked',
  TRACKED: 'mission.tracked',
  UNTRACKED: 'mission.untracked',
});
