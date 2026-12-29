// 皮卡独立物理规格：从 pickup.physics.json 与模型测量值生成 SandrailPhysics 可直接消费的纯数据。
// 不依赖 DOM、场景或加载器；浏览器与 Node 回归测试共用同一份构建逻辑。
import * as THREE from '../vendor/three.module.js';

// 皮卡扭矩曲线形状（峰值 780 Nm @ 1800 rpm）；实际峰值由 physics.json 的 engine_torque_nm 缩放。
const PICKUP_TORQUE_SHAPE = [[0, 300], [800, 480], [1200, 700], [1800, 780], [2600, 760], [3400, 610], [4200, 430], [4800, 120]];

// 皮卡独立物理规格：车身坐标与沙地车一致（+X 左、+Y 上、+Z 前），
// 数值来自 pickup.physics.json；沙地车不调用此函数。
export function buildPickupSpec(def, phys, wheels, toBody) {
  const p = phys || {};
  const corners = ['FL', 'FR', 'RL', 'RR'];
  const physWheels = new Map((p.wheels || []).map((w) => [w.name || w.id, w]));
  // 悬挂行程：优先用 physics.json 的 bump_m + droop_m，其次用每轮 travel，最后回落到 0.7 m。
  const bump = Number.isFinite(p.bump_m) ? p.bump_m : null;
  const droop = Number.isFinite(p.droop_m) ? p.droop_m : null;
  const jsonTravel = bump !== null && droop !== null ? bump + droop : null;
  // 静载 sag 取下垂行程 droop_m（0.32 m 压缩、0.38 m 上跳、0.32 m 下垂）。
  const jsonSag = droop !== null ? droop : 0.32;
  const specWheels = corners.map((c, i) => {
    const measured = wheels[i];
    const source = physWheels.get(c) || {};
    const center = Array.isArray(source.center)
      ? toBody(new THREE.Vector3(...source.center))
      : toBody(measured.p);
    const radius = Number.isFinite(source.radius) ? source.radius : Math.min(measured.radius, center.y);
    const width = Number.isFinite(source.width) ? source.width : Math.min(0.55, measured.width * 0.85);
    const travel = jsonTravel !== null ? jsonTravel : (Number.isFinite(source.travel) ? source.travel : 0.7);
    return {
      id: c,
      x: center.x,
      y: center.y,
      z: center.z,
      r: radius,
      w: width,
      travel,
      sag: Math.min(jsonSag, travel * 0.8),
      front: c[0] === 'F',
    };
  });
  const frontZ = (specWheels[0].z + specWheels[1].z) * 0.5;
  const rearZ = (specWheels[2].z + specWheels[3].z) * 0.5;
  const wheelbase = Number.isFinite(p.wheelbase_m) ? p.wheelbase_m : frontZ - rearZ;
  const comGltf = Array.isArray(p.center_of_mass) ? new THREE.Vector3(...p.center_of_mass) : new THREE.Vector3(0, 0.74, -0.18);
  const cgBody = toBody(comGltf);
  const eyeGltf = Array.isArray(p.driver_eye) ? new THREE.Vector3(...p.driver_eye) : new THREE.Vector3(-0.34, 1.57, -0.18);
  const eye = toBody(eyeGltf);
  // 惯性张量由 physics.json 的 inertia_box（长方体）与质量算出：I = m/12 · (另两轴边长平方和)。
  const mass = Number.isFinite(p.mass_kg) ? p.mass_kg : 2150;
  const peakTorque = Number.isFinite(p.engine_torque_nm) ? p.engine_torque_nm : 780;
  const box = p.inertia_box && Number.isFinite(p.inertia_box.height) && Number.isFinite(p.inertia_box.length) && Number.isFinite(p.inertia_box.width)
    ? p.inertia_box : null;
  const inertia = box
    ? [
      mass / 12 * (box.height ** 2 + box.length ** 2),   // 俯仰 (x)
      mass / 12 * (box.width ** 2 + box.length ** 2),    // 偏航 (y)
      mass / 12 * (box.width ** 2 + box.height ** 2),    // 侧倾 (z)
    ]
    : [5430, 5800, 1235];
  const halfW = Number.isFinite(p.width_m) ? p.width_m * 0.5 : 1.06;
  const halfL = Number.isFinite(p.length_m) ? p.length_m * 0.5 : 2.64;
  const hull = [
    [halfW * 0.92, 0.54, halfL * 0.94], [-halfW * 0.92, 0.54, halfL * 0.94],
    [halfW * 0.92, 0.54, -halfL * 0.94], [-halfW * 0.92, 0.54, -halfL * 0.94],
    [0, 0.42, halfL * 0.72], [0, 0.42, -halfL * 0.72],
    [halfW * 0.96, 0.46, 0.7], [-halfW * 0.96, 0.46, 0.7],
    [halfW * 0.96, 0.46, -0.8], [-halfW * 0.96, 0.46, -0.8],
    [halfW * 0.78, 1.9, 0.15], [-halfW * 0.78, 1.9, 0.15],
    [halfW * 0.78, 1.85, -0.75], [-halfW * 0.78, 1.85, -0.75],
  ];
  return {
    name: def.label,
    mass,
    inertia,
    cg: [cgBody.x, cgBody.y, cgBody.z],
    wheelbase,
    wheels: specWheels,
    // 扭矩曲线形状固定，峰值取 physics.json 的 engine_torque_nm（780 Nm 柴油/增压机）：
    // 三挡自动与现有变速箱逻辑兼容，4L 由终传倍率放大。
    torqueCurve: PICKUP_TORQUE_SHAPE.map(([rpm, nm]) => [rpm, Math.round(nm * peakTorque / 780)]),
    idleRpm: 800, revLimit: 4500, engineInertia: 0.55,
    converterK: 78,
    gears: [3.40, 1.90, 1.00], reverse: 3.00, finalDrive: 4.10,
    shiftUp: 3850, shiftDown: 1700, shiftTime: 0.26,
    maxSteer: 0.52,
    brakeFront: 4200, brakeRear: 5000,
    cdA: 1.05,
    arb: [28000, 34000],
    hull,
    drivetrain: {
      type: '4WD',
      modes: Array.isArray(p.drivetrain?.modes) ? [...p.drivetrain.modes] : ['4H', '4L'],
      switchMaxKmh: Number.isFinite(p.drivetrain?.switch_max_kmh) ? p.drivetrain.switch_max_kmh : 15,
    },
    eye: [eye.x, eye.y, eye.z],
  };
}
