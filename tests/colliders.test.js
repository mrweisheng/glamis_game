import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createColliderWorld, pushOutCircle } from '../public/js/colliders.js';

function fakeCar(x, z, yaw = 0) {
  const s = Math.sin(yaw / 2), c = Math.cos(yaw / 2);
  return {
    pos: { x, y: 0, z },
    vel: { x: 0, y: 0, z: 0 },
    quat: { x: 0, y: s, z: 0, w: c },
  };
}

test('碰撞：圆形障碍把车辆推离并消除法向速度', () => {
  const world = createColliderWorld();
  world.addCircle(10, 0, 2, { kind: 'tree' });
  const car = fakeCar(8.4, 0); // 车宽半径 1.05，距树心 1.6 < 3.05
  car.vel.x = 10; car.vel.z = 0;
  const res = world.resolveVehicle(car, null);
  assert.ok(res.hits > 0);
  // 车身三圆（前/中/后）都应离开树，中心圆约束为 10 - 2 - 1.05
  assert.ok(car.pos.x <= 10 - 2 - 1.05 + 0.35, `车辆应被推到树外: ${car.pos.x}`);
  for (const off of [1.45, 0, -1.45]) {
    assert.ok(Math.hypot(10 - car.pos.x, car.pos.z + off) >= 2 + 1.05 - 1e-3, '车身任一点都不得与树重叠');
  }
  assert.ok(car.vel.x <= 0.5, `朝向障碍的速度应被吸收: ${car.vel.x}`);
});

test('碰撞：定向矩形障碍支持旋转并阻止穿模', () => {
  const world = createColliderWorld();
  // 4×8 米建筑，绕 Y 旋转 90° 后长边沿 X
  world.addBox(20, 0, 2, 4, Math.PI / 2, { kind: 'building' });
  const car = fakeCar(20, 3.2); // 车尾已伸进建筑
  car.vel.z = -8;
  const res = world.resolveVehicle(car, null);
  assert.ok(res.hits > 0);
  // 建筑世界 z 半宽 2；车尾圆在中心 -1.45，车宽半径 1.05 → 中心至少 4.5
  assert.ok(car.pos.z >= 4.5 - 1e-3, `车辆应被挡在长边外: ${car.pos.z}`);
  assert.ok(car.vel.z >= -0.5, '法向速度应衰减');
});

test('碰撞：高速单帧位移不会穿过细障碍（扫掠检测）', () => {
  const world = createColliderWorld();
  world.addCircle(0, 0, 0.4, { kind: 'pole' });
  const car = fakeCar(6, 0);
  car.vel.x = -50;
  // 模拟一帧从 (6,0) 跳到 (-6,0)，中间穿过电线杆
  car.pos.x = -6;
  const res = world.resolveVehicle(car, { x: 6, z: 0 });
  assert.ok(res.hits > 0, '应检测到穿透并回退');
  assert.ok(car.pos.x > 0, `不应越过障碍到另一侧: ${car.pos.x}`);
});

test('碰撞：无重叠时保持原样，夹缝多障碍可收敛', () => {
  const world = createColliderWorld();
  world.addCircle(0, 0, 1);
  world.addCircle(4, 0, 1);
  const free = fakeCar(50, 50);
  assert.equal(world.resolveVehicle(free, null).hits, 0);
  assert.equal(free.pos.x, 50);

  const between = pushOutCircle(1.9, 0.1, 1, [
    { type: 'circle', x: 0, z: 0, r: 1 },
    { type: 'circle', x: 4, z: 0, r: 1 },
  ]);
  assert.equal(between.hit, true);
  // 推离后不应与任一圆重叠
  for (const [cx, r] of [[0, 1], [4, 1]]) {
    const d = Math.hypot(between.x - cx, between.z);
    assert.ok(d >= r + 1 - 0.02, `仍与障碍重叠: ${d}`);
  }
});
