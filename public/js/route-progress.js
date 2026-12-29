// 连续路线进度判定（纯逻辑）：按物理帧的连续线段检测圆区与方向门，
// 支持高速穿透、同帧多门、逆行拒绝、边缘锁存、车辆连续性与跳点保护。
// 不依赖 DOM、物理或存档模块；main.js 只负责传入相邻两帧位置与所属车辆。

export const ROUTE_EVENT = Object.freeze({
  STEP: 'route.step',
  COMPLETED: 'route.completed',
});

export const ROUTE_REASON = Object.freeze({
  DISCONTINUITY: 'route.discontinuity',
  INVALID_POSITION: 'route.invalidPosition',
  JUMP: 'route.jump',
  VEHICLE_MISMATCH: 'route.vehicleMismatch',
});

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const finitePoint = (p) => !!p && Number.isFinite(p.x) && Number.isFinite(p.z);

function segmentCircleHit(a, b, target) {
  const cx = target.center.x, cz = target.center.z, r = target.radius;
  const dx = b.x - a.x, dz = b.z - a.z;
  const fx = a.x - cx, fz = a.z - cz;
  const aa = dx * dx + dz * dz;
  if (aa < 1e-12) return fx * fx + fz * fz <= r * r ? 0 : null;
  const cc = fx * fx + fz * fz - r * r;
  if (cc <= 0) return 0; // 当前已在圈内：按当前位置命中，不做扫掠结算停车
  const bb = 2 * (fx * dx + fz * dz);
  const disc = bb * bb - 4 * aa * cc;
  if (disc < 0) return null;
  const t = (-bb - Math.sqrt(disc)) / (2 * aa);
  return t >= 0 && t <= 1 ? t : null;
}

function gateNormal(target) {
  if (finitePoint(target.normal)) {
    const len = Math.hypot(target.normal.x, target.normal.z);
    if (len > 1e-9) return { x: target.normal.x / len, z: target.normal.z / len };
  }
  const ex = target.b.x - target.a.x, ez = target.b.z - target.a.z;
  const len = Math.hypot(ex, ez);
  return len > 1e-9 ? { x: -ez / len, z: ex / len } : null;
}

function segmentGateHit(a, b, target) {
  if (!finitePoint(target.a) || !finitePoint(target.b)) return null;
  const normal = gateNormal(target);
  if (!normal) return null;
  const mx = (target.a.x + target.b.x) * 0.5, mz = (target.a.z + target.b.z) * 0.5;
  const sideA = (a.x - mx) * normal.x + (a.z - mz) * normal.z;
  const sideB = (b.x - mx) * normal.x + (b.z - mz) * normal.z;
  const direction = target.direction || 'both';
  let crossed = false;
  if (direction === 'positive') crossed = sideA <= 0 && sideB > 0;
  else if (direction === 'negative') crossed = sideA >= 0 && sideB < 0;
  else crossed = (sideA <= 0 && sideB > 0) || (sideA >= 0 && sideB < 0);
  if (!crossed) return null;
  const denom = sideA - sideB;
  const t = Math.abs(denom) > 1e-12 ? clamp(sideA / denom, 0, 1) : 0;
  const px = a.x + (b.x - a.x) * t, pz = a.z + (b.z - a.z) * t;
  const ex = target.b.x - target.a.x, ez = target.b.z - target.a.z;
  const len2 = ex * ex + ez * ez;
  if (len2 < 1e-12) return null;
  const s = ((px - target.a.x) * ex + (pz - target.a.z) * ez) / len2;
  if (s < -1e-6 || s > 1 + 1e-6) return null;
  return t;
}

function targetHit(target, prev, curr, grounded) {
  if (target.allowAirborne !== true && grounded === false) return null;
  if (target.kind === 'circle') return segmentCircleHit(prev, curr, target);
  if (target.kind === 'gate') return segmentGateHit(prev, curr, target);
  return null;
}

function freshEntryHit(target, prev, curr, grounded) {
  if (target.allowAirborne !== true && grounded === false) return null;
  if (target.kind === 'circle') {
    // 已经在圈内不算“重新从入口进入”；必须由外向内跨过圈边。
    const dx = prev.x - target.center.x, dz = prev.z - target.center.z;
    if (dx * dx + dz * dz <= target.radius * target.radius) return null;
    return segmentCircleHit(prev, curr, target);
  }
  if (target.kind === 'gate') return segmentGateHit(prev, curr, target);
  return null;
}

function routeBranchIds(route) {
  const out = new Set();
  for (const step of route?.steps || []) {
    for (const target of step?.targets || []) {
      if (typeof target?.branch === 'string' && target.branch.trim()) out.add(target.branch);
    }
  }
  return out;
}
export function validateRouteDefinition(route) {
  const problems = [];
  if (!route || typeof route !== 'object') return ['路线定义必须是对象'];
  if (!Number.isInteger(route.version) || route.version <= 0) problems.push('version 必须是正整数');
  if (!Array.isArray(route.steps) || route.steps.length === 0) {
    problems.push('steps 必须是非空数组');
    return problems;
  }
  const stepIds = new Set();
  for (const [i, step] of route.steps.entries()) {
    if (!step || typeof step.id !== 'string' || !step.id) problems.push(`step[${i}] 缺少 id`);
    else if (stepIds.has(step.id)) problems.push(`step id 重复：${step.id}`);
    else stepIds.add(step.id);
    if (typeof step.objectiveText !== 'string' || !step.objectiveText.trim()) problems.push(`step ${step.id || i} 缺少 objectiveText`);
    if (step.shared !== undefined && typeof step.shared !== 'boolean') problems.push(`step ${step.id || i} 的 shared 必须是布尔值`);
    if (!Array.isArray(step.targets) || step.targets.length === 0) {
      problems.push(`step ${step.id || i} 缺少 targets`);
      continue;
    }
    const targetIds = new Set();
    for (const [j, target] of step.targets.entries()) {
      const name = `step ${step.id || i} target[${j}]`;
      if (!target || typeof target !== 'object') { problems.push(`${name} 不是对象`); continue; }
      if (target.id !== undefined) {
        if (targetIds.has(target.id)) problems.push(`${name} 的 target id 重复：${target.id}`);
        targetIds.add(target.id);
      }
      if (target.allowAirborne !== undefined && typeof target.allowAirborne !== 'boolean') problems.push(`${name} 的 allowAirborne 必须是布尔值`);
      if (target.kind === 'circle') {
        if (!finitePoint(target.center)) problems.push(`${name} 缺少 center`);
        if (!(Number.isFinite(target.radius) && target.radius > 0)) problems.push(`${name} 的 radius 必须为正数`);
      } else if (target.kind === 'gate') {
        if (!finitePoint(target.a) || !finitePoint(target.b)) problems.push(`${name} 缺少 a/b 端点`);
        else if (Math.hypot(target.b.x - target.a.x, target.b.z - target.a.z) < 1e-6) problems.push(`${name} 的 a/b 不能重合`);
        if (target.direction !== undefined && !['both', 'positive', 'negative'].includes(target.direction)) problems.push(`${name} 的 direction 非法`);
        if (target.normal !== undefined && !finitePoint(target.normal)) problems.push(`${name} 的 normal 非法`);
      } else {
        problems.push(`${name} 的 kind 只能是 circle 或 gate`);
      }
    }
  }
  return problems;
}

export function normalizeRouteState(route, snapshot = null, options = {}) {
  const steps = Array.isArray(route?.steps) ? route.steps : [];
  const version = Number.isInteger(route?.version) && route.version > 0 ? route.version : 0;
  const branches = routeBranchIds(route);
  const branchOf = (value) => (typeof value === 'string' && branches.has(value) ? value : null);
  const base = { version, stepIndex: 0, completed: false, ownerVehicleId: null, branchId: null };
  if (options.missionCompleted === true) {
    return { ...base, stepIndex: steps.length, completed: steps.length > 0, branchId: branchOf(snapshot?.branchId) };
  }
  if (!snapshot || typeof snapshot !== 'object' || snapshot.version !== version) return base;
  let stepIndex = Number.isInteger(snapshot.stepIndex) ? clamp(snapshot.stepIndex, 0, steps.length) : 0;
  const completed = snapshot.completed === true || (steps.length > 0 && stepIndex >= steps.length);
  if (completed) stepIndex = steps.length;
  return {
    version,
    stepIndex: completed ? steps.length : stepIndex,
    completed,
    ownerVehicleId: typeof snapshot.ownerVehicleId === 'string' ? snapshot.ownerVehicleId : null,
    branchId: branchOf(snapshot.branchId),
  };
}

// 输入：{ route, state, vehicleId, prev, curr, dt, discontinuity, grounded }
// 输出：{ state, events, changed, reason }。state 不可变；调用方只在 changed 时提交。
export function stepRouteProgress({
  route,
  state = null,
  vehicleId = null,
  prev = null,
  curr = null,
  dt = 0,
  discontinuity = false,
  grounded = true,
} = {}) {
  const steps = Array.isArray(route?.steps) ? route.steps : [];
  const safeState = normalizeRouteState(route, state);
  const noAdvance = (reason = null) => ({ state: safeState, events: [], changed: false, reason });
  if (safeState.completed || !steps.length || safeState.stepIndex >= steps.length) return noAdvance();
  if (discontinuity) return noAdvance(ROUTE_REASON.DISCONTINUITY);
  if (!finitePoint(prev) || !finitePoint(curr)) return noAdvance(ROUTE_REASON.INVALID_POSITION);
  const maxStepM = Number.isFinite(route.maxStepM) && route.maxStepM > 0 ? route.maxStepM : 120;
  if (Math.hypot(curr.x - prev.x, curr.z - prev.z) > maxStepM) return noAdvance(ROUTE_REASON.JUMP);

  let idx = safeState.stepIndex;
  let owner = safeState.ownerVehicleId || null;
  let branch = safeState.branchId || null;
  let cursorT = 0;
  let advanced = false;
  const events = [];

  // 另一辆车只有真正从入口重新进入，才原子替换这次未完成尝试；单纯切车不清掉原车成绩。
  const current = steps[idx];
  if (idx > 0 && current && current.shared !== true && owner && vehicleId && owner !== vehicleId) {
    const restart = (steps[0].targets || []).some((target) => freshEntryHit(target, prev, curr, grounded) !== null);
    if (!restart) return noAdvance(ROUTE_REASON.VEHICLE_MISMATCH);
    idx = 0;
    owner = null;
    branch = null;
  }

  while (idx < steps.length) {
    const step = steps[idx];
    const vehicleBound = step.shared !== true;
    if (vehicleBound && owner && vehicleId && owner !== vehicleId) {
      if (!advanced) return noAdvance(ROUTE_REASON.VEHICLE_MISMATCH);
      break;
    }
    let best = null;
    for (const target of step.targets || []) {
      const t = targetHit(target, prev, curr, grounded);
      if (t === null) continue;
      if (t < cursorT - 1e-9) continue; // 同一帧内必须按交点时间顺序推进
      if (!best || t < best.t) best = { t, target };
    }
    if (!best) break;
    if (vehicleBound && !owner) owner = vehicleId || null;
    if (typeof best.target.branch === 'string' && best.target.branch.trim()) branch = best.target.branch;
    events.push({
      type: ROUTE_EVENT.STEP,
      missionId: route.missionId ?? null,
      stepId: step.id,
      targetId: best.target.id ?? null,
      branchId: best.target.branch ?? null,
      vehicleId,
      t: best.t,
    });
    cursorT = best.t;
    idx++;
    advanced = true;
  }

  if (!advanced) return { state: safeState, events: [], changed: false, reason: null };
  const completed = idx >= steps.length;
  if (completed) events.push({ type: ROUTE_EVENT.COMPLETED, missionId: route.missionId ?? null, vehicleId });
  const nextState = {
    ...safeState,
    stepIndex: idx,
    completed,
    ownerVehicleId: completed ? null : owner,
    branchId: branch,
  };
  return { state: nextState, events, changed: true, reason: null };
}
