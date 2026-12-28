// 传动系纯逻辑：负责四驱判断、4H/4L 参数规范化与轮端扭矩分配。
// 不依赖 DOM 或 three.js，可由 Node 直接测试，也供车辆物理层逐帧调用。
export const BASE_DRIVE_PARAMS = Object.freeze({
  finalDriveMultiplier: 1,
  wheelTorqueMultiplier: 1,
  throttleResponse: 1,
  engineBraking: 1,
});

function finitePositive(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}

function finiteRange(value, min, max, fallback) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
}

export function isFourWheelDrive(spec) {
  return spec?.drivetrain?.type === '4WD';
}

export function normalizeDriveModeParams(params) {
  const p = params && typeof params === 'object' ? params : {};
  return {
    finalDriveMultiplier: finitePositive(p.finalDriveMultiplier, BASE_DRIVE_PARAMS.finalDriveMultiplier),
    wheelTorqueMultiplier: finitePositive(p.wheelTorqueMultiplier, BASE_DRIVE_PARAMS.wheelTorqueMultiplier),
    throttleResponse: finiteRange(p.throttleResponse, 0.2, 1, BASE_DRIVE_PARAMS.throttleResponse),
    engineBraking: finiteRange(p.engineBraking, 0.5, 2.5, BASE_DRIVE_PARAMS.engineBraking),
  };
}

// 4L 的终传倍率已经作用于变速箱输出；轮端额外倍率只补差额，避免平方叠加。
export function getDriveTorqueScale(params) {
  const p = normalizeDriveModeParams(params);
  return p.wheelTorqueMultiplier / p.finalDriveMultiplier;
}

// 四驱按固定 50/50 分配到前后桥，每桥左右等扭矩；轮速由各轮独立求解，不锁止。
export function allocateFourWheelDriveTorque(totalTorque, params) {
  const torque = typeof totalTorque === 'number' && Number.isFinite(totalTorque) ? totalTorque : 0;
  const scaled = torque * getDriveTorqueScale(params);
  const axleTorque = scaled * 0.5;
  return {
    total: scaled,
    frontAxle: axleTorque,
    rearAxle: axleTorque,
    frontWheel: axleTorque * 0.5,
    rearWheel: axleTorque * 0.5,
  };
}

export function shapeDriveModeThrottle(throttle, response) {
  const input = typeof throttle === 'number' && Number.isFinite(throttle) ? Math.max(0, Math.min(1, throttle)) : 0;
  const r = finiteRange(response, 0.2, 1, 1);
  return Math.max(0, Math.min(1, Math.pow(input, 1 + (1 - r) * 1.4)));
}

// 单轮角速度积分：驱动/地面反力作用于轮轴，制动与滚动阻力只消耗当前转动，不把轮子反向拖动。
export function stepWheelOmega(omega, driveTorque, roadTorque, resistanceTorque, inertia, dt) {
  const w = typeof omega === 'number' && Number.isFinite(omega) ? omega : 0;
  const I = finitePositive(inertia, 1);
  const step = typeof dt === 'number' && Number.isFinite(dt) && dt > 0 ? dt : 0;
  const drive = typeof driveTorque === 'number' && Number.isFinite(driveTorque) ? driveTorque : 0;
  const road = typeof roadTorque === 'number' && Number.isFinite(roadTorque) ? roadTorque : 0;
  const resist = Math.max(0, typeof resistanceTorque === 'number' && Number.isFinite(resistanceTorque) ? resistanceTorque : 0);
  let next = w + (drive - road) / I * step;
  const dec = resist / I * step;
  if (Math.abs(next) <= dec) next = 0;
  else next -= Math.sign(next) * dec;
  return next;
}
