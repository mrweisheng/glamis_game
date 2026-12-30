// 世界分区与站点归属（纯数据 / 纯逻辑）：扩展地图前的 Region → Site 数据入口。
// 一个 Region 负责一段可驶入的世界范围；站点（= mission-data 的一条任务）通过 siteIds 归属到 Region。
// 新增区域时先在这里登记一个 Region 并列出它的 siteIds，地图分组、统计与验收即可按 regionId 读取，
// 不需要在多个文件里重复硬编码坐标范围。这里只描述“归属与粗范围”，不承担地形/渲染/存档。
import { MISSION_DATA, MISSION_BY_ID } from './mission-data.js';

// approxBounds 只用于运行时粗判（例如区域标签），精确归属一律以 siteIds 为准。
// 文档推荐的主活动区为 x∈[-1500,3300]、z∈[-4200,1800]；这里向外扩到能包住实际站点
// （M06 Osborne 在 x≈-2139、O04 Gecko Loop 在 x≈-3061，位于推荐边界外），边界本身仍待 CAL-18 实机标定。
export const WORLD_REGIONS = Object.freeze([
  Object.freeze({
    id: 'main-activity',
    name: '主活动区',
    role: 'high-density',
    approxBounds: Object.freeze({ xMin: -3300, xMax: 3200, zMin: -4300, zMax: 1900 }),
    siteIds: Object.freeze(['M01', 'M02', 'M03', 'M04', 'M05', 'M06', 'O01', 'O02', 'O03', 'O04']),
  }),
  Object.freeze({
    id: 'outer',
    name: '外围自由探索',
    role: 'free-roam',
    approxBounds: Object.freeze({ xMin: -8192, xMax: 8192, zMin: -8192, zMax: 8192 }),
    siteIds: Object.freeze(['O05', 'O06', 'O07']),
  }),
]);

export const REGION_IDS = Object.freeze(WORLD_REGIONS.map((r) => r.id));
const REGION_BY_ID = Object.freeze(Object.fromEntries(WORLD_REGIONS.map((r) => [r.id, r])));

export function getRegion(regionId) {
  return REGION_BY_ID[regionId] || null;
}

export function isRegion(regionId) {
  return Object.prototype.hasOwnProperty.call(REGION_BY_ID, regionId);
}

function inBounds(b, x, z) {
  return Number.isFinite(x) && Number.isFinite(z)
    && x >= b.xMin && x <= b.xMax && z >= b.zMin && z <= b.zMax;
}

// 运行时粗判：先查主活动区（小范围），再退回外围（大范围覆盖全球）。
export function regionOfPoint(x, z) {
  for (const r of WORLD_REGIONS) {
    if (r.id === 'outer') continue;
    if (inBounds(r.approxBounds, x, z)) return r.id;
  }
  for (const r of WORLD_REGIONS) {
    if (inBounds(r.approxBounds, x, z)) return r.id;
  }
  return null;
}

export function regionOfMission(missionId) {
  for (const r of WORLD_REGIONS) {
    if (r.siteIds.includes(missionId)) return r.id;
  }
  return null;
}

export function missionsInRegion(regionId) {
  const region = getRegion(regionId);
  if (!region) return [];
  return region.siteIds.map((id) => MISSION_BY_ID[id]).filter(Boolean);
}

export function summarizeRegions() {
  return WORLD_REGIONS.map((r) => {
    const missions = missionsInRegion(r.id);
    return {
      id: r.id,
      name: r.name,
      role: r.role,
      siteCount: missions.length,
      mainCount: missions.filter((m) => m.type === 'main').length,
      optionalCount: missions.filter((m) => m.type === 'optional').length,
    };
  });
}

// 数据体检：siteIds 与 MISSION_DATA 必须一一对应、无重复、无未知 ID。
export function validateRegionData() {
  const problems = [];
  const seen = new Map();
  for (const r of WORLD_REGIONS) {
    for (const id of r.siteIds) {
      if (!MISSION_BY_ID[id]) problems.push(`区域 ${r.id} 引用了不存在的站点 ${id}`);
      if (seen.has(id)) problems.push(`站点 ${id} 同时出现在 ${seen.get(id)} 与 ${r.id}`);
      seen.set(id, r.id);
    }
  }
  for (const m of MISSION_DATA) {
    if (!seen.has(m.id)) problems.push(`站点 ${m.id} 未归属到任何区域`);
  }
  return problems;
}
