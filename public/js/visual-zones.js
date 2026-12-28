// 地表视觉分区：把 world-zones.js 的五种地表面域烘焙成 RGBA 遮罩纹理。
// R = 压实旧路基/硬地，G = 砾石，B = 冲沟硬底，A = 裸岩；世界坐标覆盖 16×16 km。
import { SURFACE_ZONES } from './world-zones.js';
import { SURFACE_TYPES } from './surface-map.js';

export const ZONE_MASK_WORLD = 16384;

const CHANNEL = {
  [SURFACE_TYPES.COMPACTED_ROAD]: 0,
  [SURFACE_TYPES.GRAVEL]: 1,
  [SURFACE_TYPES.WASH_HARDPAN]: 2,
  [SURFACE_TYPES.BARE_ROCK]: 3,
};

function smoothstep(t) {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

function falloff(outside, blend) {
  if (outside <= 0) return 1;
  if (blend <= 0 || outside >= blend) return 0;
  return smoothstep(1 - outside / blend);
}

function segDist2(px, pz, ax, az, bx, bz) {
  const vx = bx - ax, vz = bz - az;
  const len2 = vx * vx + vz * vz;
  let t = len2 > 1e-9 ? ((px - ax) * vx + (pz - az) * vz) / len2 : 0;
  t = t < 0 ? 0 : (t > 1 ? 1 : t);
  const dx = px - (ax + vx * t), dz = pz - (az + vz * t);
  return dx * dx + dz * dz;
}

export function buildVisualZoneMask(zones = SURFACE_ZONES, size = 512, worldSize = ZONE_MASK_WORLD) {
  const data = new Uint8Array(size * size * 4);
  const half = worldSize / 2;
  const cell = worldSize / size;
  const paint = (ix, iz, ch, w) => {
    if (ix < 0 || iz < 0 || ix >= size || iz >= size || w <= 0) return;
    const o = (iz * size + ix) * 4 + ch;
    const v = Math.round(Math.max(0, Math.min(1, w)) * 255);
    if (v > data[o]) data[o] = v;
  };
  for (const zone of zones || []) {
    const ch = CHANNEL[zone.type];
    if (ch === undefined) continue;
    if (zone.shape === 'circle') {
      const reach = zone.r + (zone.blendM || 0);
      const ix0 = Math.max(0, Math.floor((zone.x - reach + half) / cell));
      const ix1 = Math.min(size - 1, Math.floor((zone.x + reach + half) / cell));
      const iz0 = Math.max(0, Math.floor((zone.z - reach + half) / cell));
      const iz1 = Math.min(size - 1, Math.floor((zone.z + reach + half) / cell));
      for (let iz = iz0; iz <= iz1; iz++) {
        const z = -half + (iz + 0.5) * cell;
        for (let ix = ix0; ix <= ix1; ix++) {
          const x = -half + (ix + 0.5) * cell;
          const w = falloff(Math.hypot(x - zone.x, z - zone.z) - zone.r, zone.blendM || 0);
          paint(ix, iz, ch, w);
        }
      }
    } else if (zone.shape === 'corridor' && zone.points?.length >= 2) {
      const reach = zone.width * 0.5 + (zone.blendM || 0);
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const p of zone.points) {
        minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
        minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
      }
      const ix0 = Math.max(0, Math.floor((minX - reach + half) / cell));
      const ix1 = Math.min(size - 1, Math.floor((maxX + reach + half) / cell));
      const iz0 = Math.max(0, Math.floor((minZ - reach + half) / cell));
      const iz1 = Math.min(size - 1, Math.floor((maxZ + reach + half) / cell));
      for (let iz = iz0; iz <= iz1; iz++) {
        const z = -half + (iz + 0.5) * cell;
        for (let ix = ix0; ix <= ix1; ix++) {
          const x = -half + (ix + 0.5) * cell;
          let best2 = Infinity;
          for (let i = 1; i < zone.points.length; i++) {
            const a = zone.points[i - 1], b = zone.points[i];
            const d2 = segDist2(x, z, a.x, a.z, b.x, b.z);
            if (d2 < best2) best2 = d2;
          }
          const w = falloff(Math.sqrt(best2) - zone.width * 0.5, zone.blendM || 0);
          paint(ix, iz, ch, w);
        }
      }
    } else if (zone.shape === 'box') {
      const reach = zone.blendM || 0;
      const ix0 = Math.max(0, Math.floor((zone.xMin - reach + half) / cell));
      const ix1 = Math.min(size - 1, Math.floor((zone.xMax + reach + half) / cell));
      const iz0 = Math.max(0, Math.floor((zone.zMin - reach + half) / cell));
      const iz1 = Math.min(size - 1, Math.floor((zone.zMax + reach + half) / cell));
      for (let iz = iz0; iz <= iz1; iz++) {
        const z = -half + (iz + 0.5) * cell;
        for (let ix = ix0; ix <= ix1; ix++) {
          const x = -half + (ix + 0.5) * cell;
          const dx = x < zone.xMin ? zone.xMin - x : (x > zone.xMax ? x - zone.xMax : 0);
          const dz = z < zone.zMin ? zone.zMin - z : (z > zone.zMax ? z - zone.zMax : 0);
          paint(ix, iz, ch, falloff(Math.hypot(dx, dz), reach));
        }
      }
    }
  }
  return { size, worldSize, data };
}

// 采样遮罩（用于测试/调试；与 GPU 纹理的线性过滤近似）
export function sampleVisualZoneMask(mask, x, z) {
  const { size, worldSize, data } = mask;
  const ix = Math.max(0, Math.min(size - 1, Math.floor((x + worldSize / 2) / worldSize * size)));
  const iz = Math.max(0, Math.min(size - 1, Math.floor((z + worldSize / 2) / worldSize * size)));
  const o = (iz * size + ix) * 4;
  return {
    compacted_road: data[o] / 255,
    gravel: data[o + 1] / 255,
    wash_hardpan: data[o + 2] / 255,
    bare_rock: data[o + 3] / 255,
  };
}
