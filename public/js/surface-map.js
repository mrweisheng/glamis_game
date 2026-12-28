// 轻量地表查询层：五种地表参数、可摆放区域与 0.1～0.3 s 平滑过渡。
// 不修改现有物理核心；物理层只需读取 current.params 的倍率。
export const SURFACE_TYPES = Object.freeze({
  SAND: 'sand',
  COMPACTED_ROAD: 'compacted_road',
  GRAVEL: 'gravel',
  BARE_ROCK: 'bare_rock',
  WASH_HARDPAN: 'wash_hardpan',
});

export const SURFACE_IDS = Object.freeze([
  SURFACE_TYPES.SAND,
  SURFACE_TYPES.COMPACTED_ROAD,
  SURFACE_TYPES.GRAVEL,
  SURFACE_TYPES.BARE_ROCK,
  SURFACE_TYPES.WASH_HARDPAN,
]);

export const SURFACE_TRANSITION = Object.freeze({
  minSec: 0.1,
  maxSec: 0.3,
  defaultSec: 0.2,
});

// 数值是相对沙地的倍率，用于接入现有抓地 / 沉陷 / 滚动阻力公式，
// 不是替代现有轮胎物理的绝对值。后续实机标定只调整此表。
export const SURFACE_PARAMS = Object.freeze({
  [SURFACE_TYPES.SAND]: Object.freeze({
    gripLong: 1.00,
    gripLat: 1.00,
    sinkage: 1.00,
    rollingResistance: 1.00,
    roughness: 0.25,
    impact: 0.20,
    dust: 1.00,
  }),
  [SURFACE_TYPES.COMPACTED_ROAD]: Object.freeze({
    gripLong: 1.18,
    gripLat: 1.05,
    sinkage: 0.16,
    rollingResistance: 0.40,
    roughness: 0.18,
    impact: 0.20,
    dust: 0.25,
  }),
  [SURFACE_TYPES.GRAVEL]: Object.freeze({
    gripLong: 0.94,
    gripLat: 0.72,
    sinkage: 0.46,
    rollingResistance: 0.62,
    roughness: 0.72,
    impact: 0.55,
    dust: 0.55,
  }),
  [SURFACE_TYPES.BARE_ROCK]: Object.freeze({
    gripLong: 1.22,
    gripLat: 1.18,
    sinkage: 0.02,
    rollingResistance: 0.38,
    roughness: 0.55,
    impact: 0.90,
    dust: 0.10,
  }),
  [SURFACE_TYPES.WASH_HARDPAN]: Object.freeze({
    gripLong: 1.05,
    gripLat: 0.86,
    sinkage: 0.34,
    rollingResistance: 0.58,
    roughness: 0.60,
    impact: 0.45,
    dust: 0.38,
  }),
});

const PARAM_KEYS = Object.freeze(Object.keys(SURFACE_PARAMS[SURFACE_TYPES.SAND]));
const EPSILON = 1e-6;

function clamp01(value) {
  return value < 0 ? 0 : (value > 1 ? 1 : value);
}

function smoothstep(t) {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

function isSurfaceType(value) {
  return typeof value === 'string' && SURFACE_IDS.includes(value);
}

function finite(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function zeroWeights() {
  return Object.fromEntries(SURFACE_IDS.map((id) => [id, 0]));
}

function normalizeWeights(weights) {
  const out = zeroWeights();
  let total = 0;
  for (const id of SURFACE_IDS) {
    const value = finite(weights?.[id]) && weights[id] > 0 ? weights[id] : 0;
    out[id] = value;
    total += value;
  }
  if (total <= EPSILON) {
    out[SURFACE_TYPES.SAND] = 1;
  } else {
    for (const id of SURFACE_IDS) out[id] /= total;
  }
  return out;
}

export function blendSurfaceWeights(from, to, t) {
  const a = normalizeWeights(from);
  const b = normalizeWeights(to);
  const alpha = clamp01(finite(t) ? t : 0);
  const out = {};
  for (const id of SURFACE_IDS) out[id] = a[id] + (b[id] - a[id]) * alpha;
  return out;
}

export function blendSurfaceParams(from, to, t) {
  const alpha = clamp01(finite(t) ? t : 0);
  const out = {};
  for (const key of PARAM_KEYS) {
    const a = finite(from?.[key]) ? from[key] : 0;
    const b = finite(to?.[key]) ? to[key] : a;
    out[key] = a + (b - a) * alpha;
  }
  return out;
}

export function paramsFromWeights(weights) {
  const normalized = normalizeWeights(weights);
  const out = {};
  for (const key of PARAM_KEYS) {
    let value = 0;
    for (const id of SURFACE_IDS) value += SURFACE_PARAMS[id][key] * normalized[id];
    out[key] = value;
  }
  return out;
}

function dominantSurface(weights) {
  let bestId = SURFACE_TYPES.SAND;
  let best = -1;
  for (const id of SURFACE_IDS) {
    if (weights[id] > best) {
      best = weights[id];
      bestId = id;
    }
  }
  return bestId;
}

function normalizeCircle(raw, index) {
  if (!finite(raw.x) || !finite(raw.z) || !finite(raw.r) || raw.r <= 0) return null;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `zone-${index}`,
    type: raw.type,
    shape: 'circle',
    x: raw.x,
    z: raw.z,
    r: raw.r,
    blendM: finite(raw.blendM) && raw.blendM >= 0 ? raw.blendM : 60,
  };
}

function normalizeBox(raw, index) {
  if (!finite(raw.xMin) || !finite(raw.xMax) || !finite(raw.zMin) || !finite(raw.zMax)) return null;
  if (raw.xMax <= raw.xMin || raw.zMax <= raw.zMin) return null;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `zone-${index}`,
    type: raw.type,
    shape: 'box',
    xMin: raw.xMin,
    xMax: raw.xMax,
    zMin: raw.zMin,
    zMax: raw.zMax,
    blendM: finite(raw.blendM) && raw.blendM >= 0 ? raw.blendM : 60,
  };
}

function normalizeCorridor(raw, index) {
  if (!Array.isArray(raw.points) || raw.points.length < 2) return null;
  const points = [];
  for (const point of raw.points) {
    if (!finite(point?.x) || !finite(point?.z)) return null;
    points.push({ x: point.x, z: point.z });
  }
  if (!finite(raw.width) || raw.width <= 0) return null;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `zone-${index}`,
    type: raw.type,
    shape: 'corridor',
    points,
    width: raw.width,
    blendM: finite(raw.blendM) && raw.blendM >= 0 ? raw.blendM : 60,
  };
}

function normalizeZone(raw, index) {
  if (!raw || typeof raw !== 'object' || !isSurfaceType(raw.type)) return null;
  if (raw.shape === 'circle') return normalizeCircle(raw, index);
  if (raw.shape === 'box') return normalizeBox(raw, index);
  if (raw.shape === 'corridor') return normalizeCorridor(raw, index);
  return null;
}

function pointSegmentDistance2(px, pz, ax, az, bx, bz) {
  const vx = bx - ax;
  const vz = bz - az;
  const len2 = vx * vx + vz * vz;
  if (len2 <= EPSILON) return (px - ax) ** 2 + (pz - az) ** 2;
  const t = clamp01(((px - ax) * vx + (pz - az) * vz) / len2);
  const dx = px - (ax + vx * t);
  const dz = pz - (az + vz * t);
  return dx * dx + dz * dz;
}

function falloff(distOutside, blendM) {
  if (distOutside <= 0) return 1;
  if (blendM <= 0 || distOutside >= blendM) return 0;
  return smoothstep(1 - distOutside / blendM);
}

function zoneInfluence(zone, x, z) {
  if (zone.shape === 'circle') {
    return falloff(Math.hypot(x - zone.x, z - zone.z) - zone.r, zone.blendM);
  }
  if (zone.shape === 'box') {
    const dx = x < zone.xMin ? zone.xMin - x : (x > zone.xMax ? x - zone.xMax : 0);
    const dz = z < zone.zMin ? zone.zMin - z : (z > zone.zMax ? z - zone.zMax : 0);
    return falloff(Math.hypot(dx, dz), zone.blendM);
  }
  if (zone.shape === 'corridor') {
    let best2 = Infinity;
    for (let i = 1; i < zone.points.length; i++) {
      const a = zone.points[i - 1];
      const b = zone.points[i];
      const d2 = pointSegmentDistance2(x, z, a.x, a.z, b.x, b.z);
      if (d2 < best2) best2 = d2;
    }
    return falloff(Math.sqrt(best2) - zone.width * 0.5, zone.blendM);
  }
  return 0;
}

function sameWeights(a, b) {
  for (const id of SURFACE_IDS) {
    if (Math.abs((a?.[id] || 0) - (b?.[id] || 0)) > EPSILON) return false;
  }
  return true;
}

function makeSurfaceSample(weights, extra = {}) {
  const normalized = normalizeWeights(weights);
  return {
    type: dominantSurface(normalized),
    weights: normalized,
    params: paramsFromWeights(normalized),
    ...extra,
  };
}

export class SurfaceMap {
  constructor(options = {}) {
    const transition = finite(options.transitionSec) ? options.transitionSec : SURFACE_TRANSITION.defaultSec;
    this.transitionSec = Math.min(SURFACE_TRANSITION.maxSec, Math.max(SURFACE_TRANSITION.minSec, transition));
    this.baseType = isSurfaceType(options.baseType) ? options.baseType : SURFACE_TYPES.SAND;
    this.zones = [];
    this._transition = null;
    this.setZones(options.zones || []);
    const initial = zeroWeights();
    initial[this.baseType] = 1;
    this.current = {
      ...makeSurfaceSample(initial),
      progress: 1,
      transitioning: false,
    };
  }

  setBaseType(type) {
    if (!isSurfaceType(type)) return false;
    this.baseType = type;
    if (this.zones.length === 0) this.snap(this.query(0, 0));
    return true;
  }

  setZones(zones = []) {
    this.zones = [];
    if (Array.isArray(zones)) {
      for (let i = 0; i < zones.length; i++) {
        const zone = normalizeZone(zones[i], i);
        if (zone) this.zones.push(zone);
      }
    }
    return this.zones.length;
  }

  addZone(zone) {
    const normalized = normalizeZone(zone, this.zones.length);
    if (!normalized) return null;
    this.zones.push(normalized);
    return normalized;
  }

  removeZone(id) {
    const before = this.zones.length;
    this.zones = this.zones.filter((zone) => zone.id !== id);
    return this.zones.length !== before;
  }

  query(x, z) {
    if (!finite(x) || !finite(z)) {
      const weights = zeroWeights();
      weights[this.baseType] = 1;
      return makeSurfaceSample(weights, { valid: false, zoneIds: [] });
    }
    const influences = zeroWeights();
    const activeZoneIds = [];
    for (const zone of this.zones) {
      const strength = zoneInfluence(zone, x, z);
      if (strength <= EPSILON) continue;
      if (zone.type !== this.baseType) {
        influences[zone.type] = Math.max(influences[zone.type], strength);
        activeZoneIds.push(zone.id);
      }
    }

    const weights = zeroWeights();
    let maxInfluence = 0;
    for (const id of SURFACE_IDS) {
      if (id === this.baseType) continue;
      weights[id] = influences[id];
      if (influences[id] > maxInfluence) maxInfluence = influences[id];
    }
    weights[this.baseType] = Math.max(0, 1 - maxInfluence);
    if (maxInfluence <= EPSILON) weights[this.baseType] = 1;
    return makeSurfaceSample(weights, { valid: true, zoneIds: [...new Set(activeZoneIds)] });
  }

  sample(x, z) {
    return this.query(x, z);
  }

  snap(sample = this.current) {
    this.current = {
      ...makeSurfaceSample(sample.weights),
      progress: 1,
      transitioning: false,
    };
    this._transition = null;
    return this.current;
  }

  // 每次物理帧调用；dt 为秒，x/z 为当前车辆位置。
  update(dt, x, z) {
    const target = this.query(x, z);
    const step = finite(dt) && dt > 0 ? dt : 0;
    const targetNeedsTransition = !sameWeights(this.current.weights, target.weights);

    if (!targetNeedsTransition && !this._transition) {
      this.current.progress = 1;
      this.current.transitioning = false;
      return this.current;
    }

    if (!this._transition || !sameWeights(this._transition.targetWeights, target.weights)) {
      this._transition = {
        fromWeights: { ...this.current.weights },
        targetWeights: { ...target.weights },
        elapsed: 0,
        target,
      };
    }

    const transition = this._transition;
    transition.elapsed += step;
    const progress = clamp01(transition.elapsed / this.transitionSec);
    const weights = blendSurfaceWeights(transition.fromWeights, transition.targetWeights, progress);
    this.current = {
      ...makeSurfaceSample(weights),
      progress,
      transitioning: progress < 1,
    };

    if (progress >= 1) {
      this.current = {
        ...makeSurfaceSample(transition.targetWeights),
        progress: 1,
        transitioning: false,
      };
      this._transition = null;
    }
    return this.current;
  }

  getCurrent() {
    return {
      ...this.current,
      weights: { ...this.current.weights },
      params: { ...this.current.params },
    };
  }

  serialize() {
    return {
      version: 1,
      baseType: this.baseType,
      transitionSec: this.transitionSec,
      zones: JSON.parse(JSON.stringify(this.zones)),
      current: {
        weights: { ...this.current.weights },
        progress: this.current.progress,
      },
    };
  }

  load(snapshot) {
    if (!snapshot || typeof snapshot !== 'object') return this;
    if (isSurfaceType(snapshot.baseType)) this.baseType = snapshot.baseType;
    if (finite(snapshot.transitionSec)) {
      this.transitionSec = Math.min(
        SURFACE_TRANSITION.maxSec,
        Math.max(SURFACE_TRANSITION.minSec, snapshot.transitionSec),
      );
    }
    if (Array.isArray(snapshot.zones)) this.setZones(snapshot.zones);
    this._transition = null;
    if (snapshot.current && typeof snapshot.current === 'object' && snapshot.current.weights) {
      this.current = {
        ...makeSurfaceSample(snapshot.current.weights),
        progress: clamp01(finite(snapshot.current.progress) ? snapshot.current.progress : 1),
        transitioning: false,
      };
    } else {
      this.snap(this.query(0, 0));
    }
    return this;
  }

  static deserialize(snapshot) {
    return new SurfaceMap().load(snapshot);
  }
}

export function createSurfaceMap(options = {}) {
  return new SurfaceMap(options);
}
