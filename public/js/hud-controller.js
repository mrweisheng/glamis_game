// 驾驶 HUD 呈现：追踪任务、四驱状态、停车交互提示、速度/转速/雷达/提示消息。
// 只读写 DOM 与雷达画布，状态由主程序传入，不写死键位字母。
import * as THREE from 'three';
import { fmt } from './text.js';
import { PARKING_STATE, PARKING_REASON } from './parking-interaction.js';
import { groundSpeedKmh } from './speed.js';
import { tachometerState } from './hud-ui.js';

const $ = (id) => document.getElementById(id);

export function createHudController({ hud, radar, settings, missions, parking, vehicles, slots, getCar, keyLabel, radarOnDash, T, formatDistance }) {
  let fpsAcc = 0, fpsN = 0;
  let toastTimer = 0;
  const _f = new THREE.Vector3();

  function toast(text) {
    const el = $('toast');
    el.textContent = text;
    el.style.opacity = 1;
    toastTimer = 2.2;
  }

  function updateMissionHud(dt) {
    const car = getCar();
    const tracked = missions.getTracked();
    if (tracked) {
      const obj = missions.getObjective?.(tracked.id);
      const point = obj?.point || tracked.position;
      const objective = obj?.textKey ? (T(obj.textKey) || obj.text) : (obj?.text || T(tracked.objectiveKey));
      const d = Math.hypot(car.pos.x - point.x, car.pos.z - point.z);
      hud.setMission({ title: T(tracked.titleKey), objective, distanceText: formatDistance(d) });
    } else {
      hud.setMission(null);
    }
    const slot = vehicles[slots.current];
    if (slot.drive) {
      const st = slot.drive.getState();
      hud.setDriveMode({
        mode: st.mode,
        canToggle: st.canToggle,
        hint: st.canToggle ? keyLabel('driveMode') : '',
      });
    } else {
      hud.setDriveMode(null);
    }
    const ps = parking.getState();
    if (!ps.target || ps.state === PARKING_STATE.FAR || ps.state === PARKING_STATE.IDLE || ps.state === PARKING_STATE.COMPLETED) {
      hud.setInteraction(null);
    } else if (ps.state === PARKING_STATE.TOO_FAST) {
      const max = ps.target.startSpeedKmh ?? (ps.target.immediate ? ps.target.stopSpeedKmh : ps.target.cancelSpeedKmh);
      const sub = ps.reason === PARKING_REASON.AIRBORNE
        ? fmt('车辆落地后再操作')
        : fmt('减速到 {max} km/h 以下再按', { max });
      hud.setInteraction({ text: fmt('停稳后可操作'), sub, showBar: false });
    } else if (ps.state === PARKING_STATE.READY) {
      hud.setInteraction({ text: fmt('{key} {action}', { key: keyLabel('interact'), action: ps.target.actionLabel }), sub: '', showBar: false });
    } else if (ps.target.id === 'M02') {
      hud.setInteraction({ text: fmt('阀门打开，保持停车'), sub: fmt('移车可取消'), showBar: true, progress: ps.progress });
    } else if (ps.target.id === 'M03') {
      hud.setInteraction({ text: fmt('正在送电，移车可取消'), sub: '', showBar: true, progress: ps.progress });
    } else {
      hud.setInteraction({ text: fmt('正在操作，保持车辆静止'), sub: fmt('移车可取消'), showBar: true, progress: ps.progress });
    }
    hud.update(dt);
  }

  function updateFrameHud(dt, car, bots) {
    // 与停车/四驱判断共用同一份地面水平速率读数，横滑不会被纵向速度掩盖。
    $('speed').textContent = Math.round(groundSpeedKmh(car));
    $('gear').textContent = (car.gear === -1 ? 'R' : car.gear === 0 ? 'N' : car.gear) + (car.autoTrans ? '' : 'M');
    const rpmGauge = tachometerState(car.spec, car.rpm);
    $('rpmbar').style.width = `${Math.round(rpmGauge.ratio * 100)}%`;
    $('rpmbar').style.background = rpmGauge.hot ? '#ff3b30' : '#ffb000';    $('rpm').textContent = Math.round(car.rpm / 10) * 10;
    fpsAcc += dt; fpsN++;
    if (fpsAcc > 0.5) { $('fps').textContent = Math.round(fpsN / fpsAcc) + ' fps'; fpsAcc = 0; fpsN = 0; }
    if (settings.radar && !radarOnDash() && (fpsN & 1) === 0) {
      _f.set(0, 0, 1).applyQuaternion(car.quat);
      const blips = bots.map(b => ({ x: b.car.pos.x, z: b.car.pos.z, color: '#' + new THREE.Color(b.tint).getHexString(), kind: 'bot' }));
      const tracked = missions.getTracked();
      const trackedPoint = tracked ? (missions.getObjective?.(tracked.id)?.point || tracked.position) : null;
      if (trackedPoint) blips.push({ x: trackedPoint.x, z: trackedPoint.z, color: '#ff8a3c', kind: 'target' });
      radar.draw({ x: car.pos.x, z: car.pos.z, fx: _f.x, fz: _f.z }, blips);
      const vehicles = blips.filter(b => b.kind !== 'target');
      const inRange = vehicles.filter(b => Math.hypot(b.x - car.pos.x, b.z - car.pos.z) <= radar.range).length;
      const rng = radar.range >= 1000 ? fmt('{v} 公里', { v: radar.range / 1000 }) : fmt('{v} 米', { v: radar.range });
      // 单人离线默认无电脑车：不显示误导性的“范围内 0/0”，只保留范围刻度说明。
      $('radarinfo').textContent = vehicles.length ? fmt('范围内 {n}/{total} · {range}', { n: inRange, total: vehicles.length, range: rng }) : '';
    }
    if (toastTimer > 0) { toastTimer -= dt; if (toastTimer <= 0) $('toast').style.opacity = 0; }
  }

  return { toast, updateMissionHud, updateFrameHud };
}
