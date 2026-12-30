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

  // 现场过程交互的定制短句（与各站点的过程声、机构动作一致）
  const PROCESS_TEXT = {
    M01: fmt('翻片落位，保持停车'),
    M02: fmt('阀门打开，保持停车'),
    M03: fmt('正在送电，保持停车'),
    M04: fmt('校正指向板，保持停车'),
    M05: fmt('放开风袋，保持停车'),
    M06: fmt('校准观景框，保持停车'),
  };

  function updateMissionHud(dt) {
    const car = getCar();
    const tracked = missions.getTracked();
    if (tracked) {
      const obj = missions.getObjective?.(tracked.id);
      const point = obj?.point || tracked.position;
      const objective = obj?.textKey ? (T(obj.textKey) || obj.text) : (obj?.text || T(tracked.objectiveKey));
      const d = Math.hypot(car.pos.x - point.x, car.pos.z - point.z);
      // 已停在现场交互点旁时不再显示“0 米”，改为明确的状态词。
      const onsite = obj?.kind !== 'route' && !obj?.completed && d <= (tracked.interaction?.radiusM || 8);
      const isRoute = obj?.kind === 'route';
      const steps = isRoute ? (tracked.route?.steps?.length || 0) : 0;
      const stepText = isRoute && steps > 1 && Number.isInteger(obj.stepIndex)
        ? fmt('步骤 {i}/{n}', { i: obj.stepIndex + 1, n: steps }) : '';
      // 目标相对车头的方位角：供任务追踪条的小箭头指示方向（关雷达/座舱模式也能看）
      let bearing = null;
      if (!onsite && point && d > 1) {
        _f.set(0, 0, 1).applyQuaternion(car.quat);
        const heading = Math.atan2(_f.x, _f.z);
        const targetYaw = Math.atan2(point.x - car.pos.x, point.z - car.pos.z);
        let rel = targetYaw - heading;
        while (rel > Math.PI) rel -= Math.PI * 2;
        while (rel < -Math.PI) rel += Math.PI * 2;
        bearing = rel;
      }
      hud.setMission({
        title: T(tracked.titleKey), objective,
        distanceText: onsite ? fmt('已在现场') : formatDistance(d),
        stepText,
        stepIndex: isRoute && Number.isInteger(obj.stepIndex) ? obj.stepIndex : -1,
        stepTotal: steps,
        optional: tracked.type === 'optional',
        tag: tracked.type === 'optional' ? fmt('可选 · 正在追踪') : fmt('正在追踪'),
        bearing,
      });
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
      const rec = ps.target.record;
      hud.setInteraction({
        key: keyLabel('interact'),
        text: ps.target.actionLabel,
        sub: rec?.titleKey ? T(rec.titleKey) : '',
        showBar: false,
      });
    } else {
      hud.setInteraction({
        text: PROCESS_TEXT[ps.target.id] || fmt('正在操作，保持车辆静止'),
        sub: fmt('移车可取消'),
        showBar: true,
        progress: ps.progress,
      });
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
      $('radarinfo').textContent = vehicles.length
        ? fmt('范围内 {n}/{total} · {range}', { n: inRange, total: vehicles.length, range: rng })
        : fmt('范围 {range}', { range: rng });
    }
    if (toastTimer > 0) { toastTimer -= dt; if (toastTimer <= 0) $('toast').style.opacity = 0; }
  }

  return { toast, updateMissionHud, updateFrameHud };
}
