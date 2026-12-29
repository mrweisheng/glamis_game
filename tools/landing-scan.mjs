// B1 离线落点扫描：直接用本地真实高程数据（含局部细节）统计候选停车点的坡度分布。
// 不替代白模、两车四向实车与刹车距离验收；只把报告 §5 的候选值换算成可复现的离线证据。
// 运行：npm run scan
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TerrainData } from '../public/js/terrain-data.js';
import { MISSION_DATA, MISSION_BY_ID } from '../public/js/mission-data.js';
import { STABLE_FORBIDDEN_RADIUS_M, PICKUP_RECOVERY_ANCHOR } from '../public/js/vehicle-slots.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'public', 'data');
const SPAWN = { x: 940, z: -800 };
const NORTH_POLE = MISSION_BY_ID.M03.interaction.point;

function u16(file) {
  const buf = fs.readFileSync(file);
  const u8 = new Uint8Array(buf);
  return new Uint16Array(u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength));
}

export function loadTerrain() {
  const meta = JSON.parse(fs.readFileSync(path.join(DATA, 'terrain.json'), 'utf8'));
  return new TerrainData(meta, u16(path.join(DATA, 'height_fine.u16')), u16(path.join(DATA, 'height_coarse.u16')));
}

// 对半径 r 的圆按 1 m 整格采样坡度角（度），返回中位 / P90 / 最大与中心高程。
export function slopeCircle(terrain, x, z, radius = 8) {
  // 用含局部细节的 sample(x,z) 采样，按 atan(hypot(dx,dz)) 统计坡度角。
  const values = [];
  const step = 1;
  for (let dz = -radius; dz <= radius; dz += step) {
    for (let dx = -radius; dx <= radius; dx += step) {
      if (dx * dx + dz * dz > radius * radius) continue;
      const s = terrain.sample(x + dx, z + dz);
      values.push(Math.atan(Math.hypot(s.dx, s.dz)) * 180 / Math.PI);
    }
  }
  values.sort((a, b) => a - b);
  const at = (q) => values[Math.floor(values.length * q)];
  return {
    n: values.length,
    median: at(0.5),
    p90: at(0.9),
    max: values[values.length - 1],
    height: terrain.height(x, z),
  };
}

const CANDIDATES = Object.freeze({
  M01: { x: 1106, z: -971 },
  M02: { x: -108, z: -2026 },
  M03: { x: 624, z: -1314 },
  M04: { x: -497, z: -2935 },
  M05: { x: 2800, z: 1108 },
  M06: { x: -2123, z: -3049 },
  O01: { x: 1576, z: -364 },
  O02: { x: 1200, z: -3000 },
  O03: { x: 2882, z: -4127 },
  O04: { x: -3011, z: 1769 },
  O05: { x: 4013, z: 2986 },
  O06: { x: 6516, z: 4768 },
  O07: { x: 6388, z: 7151 },
});

function row(terrain, id, label, x, z) {
  const s = slopeCircle(terrain, x, z, 8);
  return {
    id, label, x, z,
    distanceFromSpawnM: Math.hypot(x - SPAWN.x, z - SPAWN.z),
    elevationM: s.height,
    medianDeg: s.median,
    p90Deg: s.p90,
    maxDeg: s.max,
    withinNorthPole60m: Math.hypot(x - NORTH_POLE.x, z - NORTH_POLE.z) < STABLE_FORBIDDEN_RADIUS_M,
  };
}

export function scanAll() {
  const terrain = loadTerrain();
  const current = [];
  for (const m of MISSION_DATA) {
    const p = m.interaction?.point || m.position;
    current.push(row(terrain, m.id, 'current', p.x, p.z));
  }
  const candidates = [];
  for (const [id, p] of Object.entries(CANDIDATES)) {
    candidates.push(row(terrain, id, 'candidate', p.x, p.z));
  }
  const anchors = [
    row(terrain, 'pickup-spawn', 'spawn', 618, -1290),
    row(terrain, 'pickup-recovery', 'anchor', PICKUP_RECOVERY_ANCHOR.x, PICKUP_RECOVERY_ANCHOR.z),
  ];
  return { current, candidates, anchors };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const result = scanAll();
  console.log('B1 离线落点扫描（8 m 圆，1 m 整格采样；仅坡度初筛，不等于实车验收）');
  for (const [title, rows] of [['当前任务交互点', result.current], ['报告 §5 候选停车点', result.candidates], ['皮卡出场/安全锚', result.anchors]]) {
    console.log('\n' + title);
    console.table(rows.map((r) => ({
      编号: r.id, 位置: r.label, x: r.x, z: r.z, 距出生米: Math.round(r.distanceFromSpawnM),
      高程米: Number(r.elevationM.toFixed(1)),
      中位坡度: Number(r.medianDeg.toFixed(1)), P90坡度: Number(r.p90Deg.toFixed(1)),
      最大坡度: Number(r.maxDeg.toFixed(1)),
      北杆60米内: r.withinNorthPole60m ? '是' : '否',
      超P90目标: r.p90Deg > 5 ? '是' : '否',
    })));
  }
}
