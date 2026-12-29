import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { TerrainData } from '../public/js/terrain-data.js';
import { PICKUP_SPAWN, MISSION_BY_ID } from '../public/js/mission-data.js';

const DATA = path.resolve('public', 'data');
function loadTerrain() {
  const meta = JSON.parse(fs.readFileSync(path.join(DATA, 'terrain.json'), 'utf8'));
  const u16 = (file) => {
    const b = fs.readFileSync(file);
    return new Uint16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  };
  return new TerrainData(meta, u16(path.join(DATA, 'height_fine.u16')), u16(path.join(DATA, 'height_coarse.u16')));
}

test('北杆皮卡出场位：位于停车操作视野内、远离设备与交互区且坡地合格', () => {
  const terrain = loadTerrain();
  const pole = MISSION_BY_ID.M03.interaction.point;
  const device = MISSION_BY_ID.M03.propAnchor;
  const dx = PICKUP_SPAWN.x - pole.x, dz = PICKUP_SPAWN.z - pole.z;
  const distance = Math.hypot(dx, dz);
  assert.ok(distance > 20, '皮卡出场位不能让两辆车重叠');
  assert.ok(Math.hypot(device.x - pole.x, device.z - pole.z) > MISSION_BY_ID.M03.interaction.radiusM + 3.4,
    '设备基座必须离停车圈边缘至少留出半车安全距离');
  const view = { x: device.x - pole.x, z: device.z - pole.z };
  const vlen = Math.hypot(view.x, view.z);
  const cos = (dx * view.x + dz * view.z) / (distance * vlen);
  const angleDeg = Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI;
  assert.ok(angleDeg <= 45, `皮卡车棚不在停车操作视野内：${angleDeg.toFixed(1)}°`);

  const slopes = [];
  for (let oz = -8; oz <= 8; oz++) for (let ox = -8; ox <= 8; ox++) {
    if (ox * ox + oz * oz > 64) continue;
    const s = terrain.sample(PICKUP_SPAWN.x + ox, PICKUP_SPAWN.z + oz);
    slopes.push(Math.atan(Math.hypot(s.dx, s.dz)) * 180 / Math.PI);
  }
  slopes.sort((a, b) => a - b);
  const p90 = slopes[Math.floor(slopes.length * 0.9)];
  assert.ok(p90 <= 5, `皮卡出场位 8 米圆 P90 坡度过高：${p90.toFixed(1)}°`);

  const cornerH = [[-2.35, -3.65], [2.35, -3.65], [-2.35, 3.65], [2.35, 3.65]]
    .map(([x, z]) => terrain.height(PICKUP_SPAWN.x + x, PICKUP_SPAWN.z + z));
  assert.ok(Math.max(...cornerH) - Math.min(...cornerH) <= 0.6, '车棚四角高差过大');
});