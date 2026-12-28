// 相机模式与座舱头部防晕系统：追尾、远景、座舱、引擎盖、侧面。
// 由主程序注入当前车辆、模型、地形与雷达显示回调，避免直接依赖主循环状态。
import * as THREE from 'three';

export const CAM_MODES = ['chase', 'far', 'cockpit', 'hood', 'side'];

export function createCameraController({ camera, terrainData, settings, getCar, getModel, getRadarVis }) {
  let camMode = settings.camMode;
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  let camInit = false;
  let orbitYaw = 0, orbitPitch = 0, dragging = false, camDist = 1;
  const _f = new THREE.Vector3(), _u = new THREE.Vector3(), _t = new THREE.Vector3(), _qi = new THREE.Quaternion();
  // up: the head's steadied 'up' (gaze stabilisation); j / jV: a stiff head spring kicked by old ruts (x roll, y lift, z pitch)
  const head = { prevVel: new THREE.Vector3(), acc: new THREE.Vector3(), off: new THREE.Vector3(), offV: new THREE.Vector3(), t: 0,
    up: new THREE.Vector3(0, 1, 0), j: new THREE.Vector3(), jV: new THREE.Vector3(), echo: [] };
  const _qs = new THREE.Quaternion(), _ms = new THREE.Matrix4(), _sl = new THREE.Vector3(), _sf = new THREE.Vector3(), _su = new THREE.Vector3();

  function update(dt) {
    const car = getCar(), model = getModel();
    const mode = CAM_MODES[camMode];
    _f.set(0, 0, 1).applyQuaternion(car.quat);
    const yaw = Math.atan2(_f.x, _f.z) + orbitYaw;
    const fov = mode === 'cockpit' ? THREE.MathUtils.clamp(Number(settings.cockpitFov) || 78, 50, 90) : mode === 'hood' ? 70 : 62;
    if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
    if (model.arms) { model.arms.setVisible(mode === 'cockpit' && settings.driverArms === true); model.arms.update(car.steerAngle * 5); }
    if (model.live) model.live.setActive(mode === 'cockpit');
    const radarVis = getRadarVis();
    if ((mode === 'cockpit') !== radarVis.cockpit) { radarVis.cockpit = mode === 'cockpit'; radarVis(); }
    if (mode === 'cockpit' || mode === 'hood') {
      const eye = model.eye;
      const ex = Array.isArray(eye) ? eye[0] : eye?.x;
      const ey = Array.isArray(eye) ? eye[1] : eye?.y;
      const ez = Array.isArray(eye) ? eye[2] : eye?.z;
      const hasEye = Number.isFinite(ex) && Number.isFinite(ey) && Number.isFinite(ez);
      // 皮卡驾驶舱模型较低矮、仪表台与方向盘偏高：把座舱视点抬高并略向后收，避免视线被方向盘/仪表台挡住。
      const pickup = model.id === 'pickup';
      // 皮卡模型是外观级低模，风挡内侧被一整块深色饰板遮住；皮卡座舱视角改用风挡上沿/引擎盖视角，
      // 保证玩家能看清前方（沙地车仍保留完整座舱视角）。
      const cabMode = mode === 'cockpit' && !pickup;
      const eyeY = cabMode ? ey + 0.03 : (pickup ? ey - 0.02 : ey - 0.02);
      const eyeZ = cabMode ? ez : (pickup ? ez + 1.28 : ez + 1.45);
      const local = hasEye
        ? (cabMode ? new THREE.Vector3(ex, eyeY, eyeZ) : new THREE.Vector3(0, eyeY, eyeZ))
        : (cabMode ? new THREE.Vector3(0.38, 1.38, 0.30) : new THREE.Vector3(0, 1.25, 1.35));
      local.sub(new THREE.Vector3(...car.spec.cg));
      const h = head;
      if (mode === 'cockpit') {
        // the driver's head: lags behind the car's acceleration on the neck. Smooth sand rides smooth (no
        // made-up shake); old tire impressions under the front tires jolt the head, and the rears a wheelbase later
        const sdt = Math.min(dt, 0.05), W = car.wheels;
        if (!camInit) {
          h.prevVel.copy(car.vel); h.acc.set(0, 0, 0); h.off.set(0, 0, 0); h.offV.set(0, 0, 0);
          h.up.set(0, 1, 0).applyQuaternion(car.quat); h.j.set(0, 0, 0); h.jV.set(0, 0, 0); h.echo.length = 0;
          for (const w of W) w.rutJolt = 0;
        }
        _t.copy(car.vel).sub(h.prevVel).divideScalar(Math.max(sdt, 1e-3)); h.prevVel.copy(car.vel);
        _t.applyQuaternion(_qi.copy(car.quat).invert());
        h.acc.lerp(_t, 1 - Math.exp(-sdt * 25));
        const K = 140, C = 2 * Math.sqrt(K) * 0.55;
        _u.copy(h.off).multiplyScalar(-K).addScaledVector(h.offV, -C).addScaledVector(h.acc, -1);
        h.offV.addScaledVector(_u, sdt); h.off.addScaledVector(h.offV, sdt);
        h.off.x = THREE.MathUtils.clamp(h.off.x, -0.07, 0.07); h.off.y = THREE.MathUtils.clamp(h.off.y, -0.06, 0.05); h.off.z = THREE.MathUtils.clamp(h.off.z, -0.07, 0.05);
        // rut jolts (vehicle-physics rutJolt: change of old rut depth + berm ahead of each tire; a dead band drops sand grain noise)
        h.t += sdt;
        const dead = 0.35 * sdt, jl = Math.max(0, (W[0].rutJolt || 0) - dead), jr = Math.max(0, (W[1].rutJolt || 0) - dead);
        for (const w of W) w.rutJolt = 0;
        const ws = car.spec.wheels, wb = Math.abs(ws[0].z - ws[2].z) || 3;
        if (jl + jr > 0) h.echo.push([h.t + wb / Math.max(car.speed, 1), jl * 0.8, jr * 0.8]);
        let el = 0, er = 0;
        while (h.echo.length && h.echo[0][0] <= h.t) { const e = h.echo.shift(); el += e[1]; er += e[2]; }
        if (h.echo.length > 64) h.echo.shift();
        const kl = jl + el, kr = jr + er;
        if (kl + kr > 0) {
          h.jV.y += Math.min(0.8, (kl + kr) * 12);
          h.jV.x += THREE.MathUtils.clamp((kl - kr) * 8, -0.5, 0.5);
          h.jV.z += THREE.MathUtils.clamp((jl + jr - el - er) * 12, -0.6, 0.6); // fronts lift the nose, rears drop it
        }
        // 7 Hz is too stiff for one Euler step at low frame rates (it blew up below ~40 fps): sub-step it
        const JW = 2 * Math.PI * 7, JZ = 0.35, jn = Math.ceil(sdt / 0.004), jdt = sdt / jn;
        for (let i = 0; i < jn; i++) {
          _u.copy(h.j).multiplyScalar(-JW * JW).addScaledVector(h.jV, -2 * JZ * JW);
          h.jV.addScaledVector(_u, jdt); h.j.addScaledVector(h.jV, jdt);
        }
        h.j.clampScalar(-0.03, 0.03);
        local.add(h.off); local.y += h.j.y;
        // gaze stabilisation: the eyes hold the horizon steadier than the chassis over small fast bumps (up lags ~0.1 s);
        // the view still looks straight ahead along the car
        _su.set(0, 1, 0).applyQuaternion(car.quat);
        h.up.lerp(_su, camInit ? 1 - Math.exp(-sdt / 0.1) : 1).normalize();
        _sf.set(0, 0, 1).applyQuaternion(car.quat);
        _su.copy(h.up);
        _sl.crossVectors(_su, _sf).normalize();
        _su.applyAxisAngle(_sl, -h.j.z).applyAxisAngle(_sf, h.j.x);
        _sf.addScaledVector(_su, -_sf.dot(_su)).normalize();
        _sl.crossVectors(_su, _sf);
        _qs.setFromRotationMatrix(_ms.makeBasis(_sl, _su, _sf));
      }
      camera.position.copy(local).applyQuaternion(car.quat).add(car.pos);
      // the driver's seat looks straight ahead over the hood, locked to the car
      const ly = mode === 'cockpit' ? 0 : orbitYaw, qv = mode === 'cockpit' ? _qs : car.quat;
      const pitch = mode === 'cockpit' ? (pickup ? -0.6 : -1.0) : -0.6 - orbitPitch * 4;
      const look = new THREE.Vector3(Math.sin(ly) * 10, pitch, Math.cos(ly) * 10).applyQuaternion(qv);
      camera.up.set(0, 1, 0).applyQuaternion(qv);
      camera.lookAt(camera.position.clone().add(look));
      camInit = mode === 'cockpit';
      return;
    }
    camera.up.set(0, 1, 0);
    const dist = (mode === 'far' ? 15 : mode === 'side' ? 9 : 8.2) * camDist;
    const height = (mode === 'far' ? 5.5 : mode === 'side' ? 2.2 : 2.9) * camDist + orbitPitch * dist * 0.6;
    const yawC = mode === 'side' ? yaw + Math.PI / 2 : yaw;
    _t.set(car.pos.x - Math.sin(yawC) * dist, car.pos.y + height, car.pos.z - Math.cos(yawC) * dist);
    const gh = terrainData.height(_t.x, _t.z) + 0.8;
    if (_t.y < gh) _t.y = gh;
    if (!camInit) { camPos.copy(_t); camLook.copy(car.pos); camInit = true; }
    const k = 1 - Math.exp(-dt * (mode === 'side' ? 6 : 5));
    camPos.lerp(_t, k);
    camLook.lerp(_u.copy(car.pos).add(new THREE.Vector3(0, 0.6, 0)).addScaledVector(car.vel, 0.05), 1 - Math.exp(-dt * 12));
    camera.position.copy(camPos);
    const g2 = terrainData.height(camPos.x, camPos.z) + 0.5;
    if (camera.position.y < g2) camera.position.y = g2;
    camera.lookAt(camLook);
  }

  return {
    update,
    get modeIndex() { return camMode; },
    get modeName() { return CAM_MODES[camMode]; },
    isCockpit: () => CAM_MODES[camMode] === 'cockpit',
    setMode(m) { camMode = m; camInit = false; },
    reset() { camInit = false; },
    setOrbit(y, p, d) { orbitYaw = y; orbitPitch = p; camDist = d; camInit = false; },
    beginDrag() { dragging = true; },
    endDrag() { dragging = false; },
    drag(dx, dy) {
      if (!dragging) return;
      orbitYaw -= dx * 0.005;
      orbitPitch = Math.max(-0.4, Math.min(1.2, orbitPitch + dy * 0.004 * (settings.invertLook ? -1 : 1)));
    },
    zoom(deltaY) { camDist = Math.max(0.5, Math.min(4, camDist * (1 + Math.sign(deltaY) * 0.1))); },
  };
}
