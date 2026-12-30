// 任务状态机：只处理任务开放、发现、追踪、当场结算与序列化，
// 不依赖 DOM / 物理 / 存档实现，也不硬编码玩家可见文案。
import {
  MISSION_DATA, MISSION_BY_ID, MAIN_BATCH_REQUIREMENTS,
} from './mission-data.js';
import { MISSION_STATUS, MISSION_EVENT } from './mission-status.js';
import { normalizeRouteState } from './route-progress.js';

export { MISSION_STATUS, MISSION_EVENT } from './mission-status.js';
export { MAIN_BATCH_RULES } from './mission-data.js';

const clone = (v) => JSON.parse(JSON.stringify(v));
const result = (ok, reason, events = [], extra = {}) => ({ ok, reason: reason || null, events, ...extra });
const RELATED_PREFIX = 'related:main:';
const methodMatches = (methods, method) => methods.includes(method)
  || (method.startsWith(RELATED_PREFIX) && methods.some((x) => x.startsWith(RELATED_PREFIX)))
  || (method === 'proximity' && methods.includes('proximity'));

export class MissionSystem {
  constructor(initial = null) {
    this.status = {};
    this.discoveredBy = {};
    this.discoveredAt = {};
    this.completedAt = {};
    this.unlockedVehicles = ['sandrail'];
    this.trackedId = null;
    this.worldChanges = new Set();
    this.pendingRelatedDiscoveries = new Map();
    this.relatedUnlockable = {};
    this.initialize();
    if (initial) this.load(initial);
  }

  initialize() {
    for (const m of MISSION_DATA) {
      this.status[m.id] = m.type === 'main' && m.batch === 1
        ? MISSION_STATUS.AVAILABLE : MISSION_STATUS.HIDDEN;
    }
    this.discoveredBy = {}; this.discoveredAt = {}; this.completedAt = {};
    this.unlockedVehicles = ['sandrail']; this.trackedId = null;
    this.worldChanges = new Set(); this.pendingRelatedDiscoveries = new Map();
    this.relatedUnlockable = {}; this.routeProgress = {};
  }

  getMission(id) { return MISSION_BY_ID[id] || null; }
  getStatus(id) { return this.status[id] || MISSION_STATUS.HIDDEN; }
  isCompleted(id) { return this.getStatus(id) === MISSION_STATUS.COMPLETED; }
  getDiscoveredOptionalIds() { return MISSION_DATA.filter((m) => m.type === 'optional' && this.getStatus(m.id) !== MISSION_STATUS.HIDDEN).map((m) => m.id); }
  getAvailableMainIds() { return MISSION_DATA.filter((m) => m.type === 'main' && this.getStatus(m.id) !== MISSION_STATUS.HIDDEN && this.getStatus(m.id) !== MISSION_STATUS.COMPLETED).map((m) => m.id); }
  getVisibleIds() { return MISSION_DATA.filter((m) => this.getStatus(m.id) !== MISSION_STATUS.HIDDEN).map((m) => m.id); }
  getTracked() { return this.trackedId ? this.getMission(this.trackedId) : null; }

  _routePoint(step) {
    const stepPoint = step?.objectivePoint;
    if (stepPoint && Number.isFinite(stepPoint.x) && Number.isFinite(stepPoint.z)) return { x: stepPoint.x, z: stepPoint.z };
    const t = step?.targets?.[0];
    if (!t) return null;
    if (t.objectivePoint && Number.isFinite(t.objectivePoint.x) && Number.isFinite(t.objectivePoint.z)) return { x: t.objectivePoint.x, z: t.objectivePoint.z };
    if (t.kind === 'circle' && t.center) return { x: t.center.x, z: t.center.z };
    if (t.kind === 'gate' && t.a && t.b) return { x: (t.a.x + t.b.x) * 0.5, z: (t.a.z + t.b.z) * 0.5 };
    return null;
  }

  getRouteState(id, route = null) {
    const m = this.getMission(id);
    const def = route || m?.route || null;
    if (!m || !def) return null;
    return normalizeRouteState(def, this.routeProgress[id] || null, { missionCompleted: this.isCompleted(id) });
  }

  setRouteState(id, state) {
    const m = this.getMission(id);
    if (!m || !state || typeof state !== 'object') return false;
    this.routeProgress[id] = {
      version: Number.isInteger(state.version) ? state.version : 0,
      stepIndex: Number.isInteger(state.stepIndex) ? Math.max(0, state.stepIndex) : 0,
      completed: state.completed === true,
      ownerVehicleId: typeof state.ownerVehicleId === 'string' ? state.ownerVehicleId : null,
      branchId: typeof state.branchId === 'string' ? state.branchId : null,
    };
    return true;
  }

  // HUD、地图和世界引导统一读取同一个当前目标；没有 route 的任务仍走原现场交互。
  getObjective(id, route = null) {
    const m = this.getMission(id);
    if (!m) return null;
    const status = this.getStatus(id);
    const def = route || m.route || null;
    if (def && Array.isArray(def.steps) && def.steps.length) {
      const rs = this.getRouteState(id, def);
      const step = rs && !rs.completed ? def.steps[rs.stepIndex] : null;
      if (step) {
        return {
          text: step.objectiveText || '', textKey: null, point: this._routePoint(step),
          kind: 'route', canInteract: false, stepIndex: rs.stepIndex, branchId: rs.branchId || null, completed: false,
        };
      }
    }
    const completed = status === MISSION_STATUS.COMPLETED;
    return {
      text: m.objective || '', textKey: m.objectiveKey || null,
      point: m.interaction?.point || m.position || null, kind: 'onsite',
      canInteract: status !== MISSION_STATUS.HIDDEN && !completed, completed,
    };
  }

  isBatchOpen(batch) {
    if (batch === 1) return true;
    const req = MAIN_BATCH_REQUIREMENTS[batch];
    if (!req) return false;
    return this.completedCountInBatch(req.fromBatch) >= req.required;
  }

  completedCountInBatch(batch) {
    return MISSION_DATA.filter((m) => m.type === 'main' && m.batch === batch && this.isCompleted(m.id)).length;
  }

  _refreshMainBatches(events) {
    for (const batch of [2, 3]) {
      if (!this.isBatchOpen(batch)) continue;
      let newlyOpen = false;
      for (const m of MISSION_DATA) {
        if (m.type !== 'main' || m.batch !== batch) continue;
        if (this.status[m.id] === MISSION_STATUS.HIDDEN) {
          this.status[m.id] = MISSION_STATUS.AVAILABLE;
          newlyOpen = true;
          events.push({ type: MISSION_EVENT.BATCH_UNLOCKED, missionId: m.id, batch });
        }
      }
      if (newlyOpen) events.push({ type: MISSION_EVENT.BATCH_UNLOCKED, batch });
    }
  }

  track(id) {
    const m = this.getMission(id);
    if (!m) return result(false, 'mission.notFound');
    const st = this.getStatus(id);
    if (st === MISSION_STATUS.HIDDEN) return result(false, 'mission.hidden');
    if (st === MISSION_STATUS.COMPLETED) return result(false, 'mission.completed');
    if (this.trackedId && this.trackedId !== id && this.status[this.trackedId] === MISSION_STATUS.TRACKED) {
      this.status[this.trackedId] = MISSION_STATUS.AVAILABLE;
    }
    this.trackedId = id;
    if (this.status[id] === MISSION_STATUS.AVAILABLE) this.status[id] = MISSION_STATUS.TRACKED;
    return result(true, null, [{ type: MISSION_EVENT.TRACKED, missionId: id }]);
  }

  untrack() {
    if (!this.trackedId) return result(true, null, []);
    const id = this.trackedId;
    this.trackedId = null;
    if (this.status[id] === MISSION_STATUS.TRACKED) this.status[id] = MISSION_STATUS.AVAILABLE;
    return result(true, null, [{ type: MISSION_EVENT.UNTRACKED, missionId: id }]);
  }

  discover(id, method = 'proximity', payload = {}) {
    const m = this.getMission(id);
    if (!m || m.type !== 'optional') return [];
    if (this.getStatus(id) !== MISSION_STATUS.HIDDEN) return [];

    if (method.startsWith(RELATED_PREFIX)) {
      const related = method.slice(RELATED_PREFIX.length);
      if (!this.isCompleted(related)) {
        if (!this.pendingRelatedDiscoveries.has(related)) this.pendingRelatedDiscoveries.set(related, new Set());
        this.pendingRelatedDiscoveries.get(related).add(id);
        return [];
      }
    }

    if (method === 'related-main') {
      const related = payload.relatedMainId;
      if (!related || !this.isCompleted(related)) return [];
    }

    const methods = m.discovery?.methods || [];
    if (!methodMatches(methods, method) && method !== 'related-main' && !method.startsWith(RELATED_PREFIX)) return [];

    this.status[id] = MISSION_STATUS.AVAILABLE;
    this.discoveredBy[id] = payload.source || method;
    this.discoveredAt[id] = payload.time ?? null;
    return [{ type: MISSION_EVENT.DISCOVERED, missionId: id, method }];
  }

  checkProximity(x, z, time = null) {
    const events = [];
    for (const m of MISSION_DATA) {
      if (m.type !== 'optional' || this.getStatus(m.id) !== MISSION_STATUS.HIDDEN) continue;
      const methods = Array.isArray(m.discovery?.methods) ? m.discovery.methods : [];
      const radius = m.discovery?.radiusM ?? 100;
      // 场景线索：以现场物件锚点（propAnchor，其次交互点/坐标）为圆心，接近即发现。
      if (methods.includes('scene_clue')) {
        const anchor = m.propAnchor || m.interaction?.point || m.position;
        if (anchor) {
          const dx = x - anchor.x, dz = z - anchor.z;
          if (dx * dx + dz * dz <= radius * radius) {
            events.push(...this.discover(m.id, 'scene_clue', { source: 'scene_clue', time }));
            continue;
          }
        }
      }
      // 普通 proximity 仍以任务地标坐标（position）为圆心。
      if (methods.includes('proximity') && m.position) {
        const dx = x - m.position.x, dz = z - m.position.z;
        if (dx * dx + dz * dz <= radius * radius) {
          events.push(...this.discover(m.id, 'proximity', { source: 'proximity', time }));
        }
      }
    }
    return events;
  }

  complete(id, payload = {}) {
    const m = this.getMission(id);
    if (!m) return result(false, 'mission.notFound');
    const st = this.getStatus(id);
    if (st === MISSION_STATUS.HIDDEN) return result(false, 'mission.hidden');
    if (st === MISSION_STATUS.COMPLETED) return result(false, 'mission.completed');
    if (m.type === 'main' && !this.isBatchOpen(m.batch)) return result(false, 'mission.batchLocked');
    if (m.route && Array.isArray(m.route.steps) && m.route.steps.length) {
      const routeState = this.getRouteState(id);
      if (!routeState || !routeState.completed) return result(false, 'mission.routeIncomplete');
    }

    this.status[id] = MISSION_STATUS.COMPLETED;
    this.completedAt[id] = payload.time ?? null;
    if (this.trackedId === id) this.trackedId = null;
    const events = [{ type: MISSION_EVENT.COMPLETED, missionId: id }];

    for (const change of m.worldChanges || []) this.worldChanges.add(change);

    if (m.unlocksVehicle && !this.unlockedVehicles.includes(m.unlocksVehicle)) {
      this.unlockedVehicles.push(m.unlocksVehicle);
      events.push({ type: MISSION_EVENT.VEHICLE_UNLOCKED, vehicleId: m.unlocksVehicle, missionId: id });
    }

    if (m.type === 'main') {
      for (const optionalId of this.pendingRelatedDiscoveries.get(id) || []) {
        if (this.getStatus(optionalId) === MISSION_STATUS.HIDDEN) {
          events.push(...this.discover(optionalId, `${RELATED_PREFIX}${id}`, { source: `related:${id}`, time: payload.time ?? null }));
        }
      }
      for (const optional of MISSION_DATA) {
        if (optional.type !== 'optional' || !optional.discovery?.relatedMainIds?.includes(id)) continue;
        if (this.getStatus(optional.id) === MISSION_STATUS.HIDDEN) {
          events.push(...this.discover(optional.id, `${RELATED_PREFIX}${id}`, { source: `related:${id}`, time: payload.time ?? null }));
        }
      }
    }

    this._refreshMainBatches(events);
    return result(true, null, events);
  }

  serialize() {
    return {
      version: 1,
      status: clone(this.status),
      discoveredBy: clone(this.discoveredBy),
      discoveredAt: clone(this.discoveredAt),
      completedAt: clone(this.completedAt),
      trackedId: this.trackedId,
      unlockedVehicles: [...this.unlockedVehicles],
      worldChanges: [...this.worldChanges],
      pendingRelatedDiscoveries: Object.fromEntries([...this.pendingRelatedDiscoveries].map(([k, v]) => [k, [...v]])),
      relatedUnlockable: clone(this.relatedUnlockable || {}),
      routeProgress: clone(this.routeProgress || {}),
    };
  }

  load(snapshot) {
    if (!snapshot || typeof snapshot !== 'object') return this;
    // 热加载先在干净状态上重建，缺少字段的旧档/空快照不能继承上一槽的任务与解锁。
    this.initialize();
    if (snapshot.status && typeof snapshot.status === 'object') {
      for (const m of MISSION_DATA) {
        const s = snapshot.status[m.id];
        if (s && Object.values(MISSION_STATUS).includes(s)) this.status[m.id] = s;
      }
    }
    if (snapshot.discoveredBy && typeof snapshot.discoveredBy === 'object') this.discoveredBy = clone(snapshot.discoveredBy);
    if (snapshot.discoveredAt && typeof snapshot.discoveredAt === 'object') this.discoveredAt = clone(snapshot.discoveredAt);
    if (snapshot.completedAt && typeof snapshot.completedAt === 'object') this.completedAt = clone(snapshot.completedAt);
    if (Array.isArray(snapshot.unlockedVehicles)) this.unlockedVehicles = [...new Set(['sandrail', ...snapshot.unlockedVehicles])];
    if (Array.isArray(snapshot.worldChanges)) this.worldChanges = new Set(snapshot.worldChanges);
    if (snapshot.pendingRelatedDiscoveries && typeof snapshot.pendingRelatedDiscoveries === 'object') {
      this.pendingRelatedDiscoveries = new Map(Object.entries(snapshot.pendingRelatedDiscoveries).map(([k, v]) => [k, new Set(Array.isArray(v) ? v : [])]));
    } else this.pendingRelatedDiscoveries = new Map();
    this.relatedUnlockable = snapshot.relatedUnlockable && typeof snapshot.relatedUnlockable === 'object' ? clone(snapshot.relatedUnlockable) : {};
    this.routeProgress = {};
    if (snapshot.routeProgress && typeof snapshot.routeProgress === 'object') {
      for (const [id, state] of Object.entries(snapshot.routeProgress)) {
        if (this.getMission(id) && state && typeof state === 'object') this.routeProgress[id] = clone(state);
      }
    }
    const tracked = snapshot.trackedId;
    if (tracked && this.getMission(tracked) && this.getStatus(tracked) !== MISSION_STATUS.HIDDEN && this.getStatus(tracked) !== MISSION_STATUS.COMPLETED) {
      this.trackedId = tracked;
      this.status[tracked] = MISSION_STATUS.TRACKED;
    } else this.trackedId = null;
    // 存档恢复后重算批次开放，兼容旧档中仅记录完成集合的情况。
    for (const batch of [2, 3]) {
      if (!this.isBatchOpen(batch)) continue;
      for (const m of MISSION_DATA) {
        if (m.type === 'main' && m.batch === batch && this.status[m.id] === MISSION_STATUS.HIDDEN) this.status[m.id] = MISSION_STATUS.AVAILABLE;
      }
    }
    return this;
  }

  static deserialize(snapshot) { return new MissionSystem(snapshot); }
}

export function createMissionSystem(initial = null) { return new MissionSystem(initial); }
