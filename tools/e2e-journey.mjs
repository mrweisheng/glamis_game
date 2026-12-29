// 真实键鼠路线验证：标题 → 出生 → 真实驾驶过 M01 旗口收车 → 北杆停车合闸 →
// 地图键盘切皮卡 → X 切 4L。全程不使用 car.reset、completeMission、teleport 或直接修改进度；
// 只通过真实键盘事件（W/A/S/D/F/X/Tab/ArrowDown/Enter）驱动，读取车体与界面状态做闭环控制。
// 人工模式：JOURNEY_MANUAL=1 npm run journey —— 只打开游戏并记录，由玩家自己驾驶。
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.JOURNEY_PORT || 8095);
const SESSION = `glamis-journey-${process.pid}`;
const URL = `http://localhost:${PORT}/`;
const MANUAL = process.env.JOURNEY_MANUAL === '1';
const TIMEOUT_MS = Number(process.env.JOURNEY_TIMEOUT_MS || (MANUAL ? 600000 : 190000));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function fail(msg) { console.error('JOURNEY FAIL:', msg); throw new Error(msg); }

function resolveBinary() {
  if (process.env.AGENT_BROWSER_BIN) return process.env.AGENT_BROWSER_BIN;
  if (process.platform !== 'win32') return 'agent-browser';
  const exe = process.arch === 'arm64' ? 'agent-browser-win32-arm64.exe' : 'agent-browser-win32-x64.exe';
  const bases = [
    path.join(path.dirname(process.execPath), 'node_global', 'node_modules', 'agent-browser', 'bin'),
    path.join(process.env.APPDATA || '', 'npm', 'node_modules', 'agent-browser', 'bin'),
  ];
  for (const b of bases) { const p = path.join(b, exe); if (fs.existsSync(p)) return p; }
  return null;
}

const AB_BIN = resolveBinary();
if (!AB_BIN) {
  console.error('未找到 agent-browser。请先安装：npm i -g agent-browser（并运行 agent-browser install）。');
  process.exit(2);
}

function ab(args, { input, timeout = 90000, quiet = false } = {}) {
  const tmp = path.join(os.tmpdir(), `glamis-journey-ab-${process.pid}-${Math.random().toString(36).slice(2)}.txt`);
  const fd = fs.openSync(tmp, 'w');
  let r;
  try {
    r = spawnSync(AB_BIN, ['--session', SESSION, ...args], { stdio: ['pipe', fd, fd], encoding: 'utf8', input, timeout });
  } finally { fs.closeSync(fd); }
  let out = '';
  try { out = fs.readFileSync(tmp, 'utf8'); } catch { /* ignore */ }
  try { fs.unlinkSync(tmp); } catch { /* ignore */ }
  if (r.error) fail(`agent-browser 调用失败: ${r.error.message}`);
  if (r.status !== 0) { if (quiet) throw new Error('agent-browser 暂不可用'); fail(`agent-browser ${args[0]} 失败: ${out.trim().slice(0, 400)}`); }
  return out;
}

function evalJs(script, quiet = false) {
  const out = ab(['eval', '--json', '--stdin'], { input: script, quiet });
  let parsed;
  try { parsed = JSON.parse(out); } catch { if (quiet) throw new Error('eval 输出无法解析'); fail('无法解析 eval 输出: ' + out.slice(0, 200)); }
  if (!parsed?.success) { if (quiet) throw new Error('eval 尚未可用'); fail('eval 执行失败: ' + JSON.stringify(parsed?.error)); }
  return parsed.data?.result;
}

// 只发真实键盘事件并读取车体/任务/地图状态；所有操作都经过 input.js 的正常输入路径。
const AUTOPILOT = `(() => {
  if (window.__journeyAutopilot) return 'already';
  const g = window.__game;
  const state = { stage: 'm01', phase: 'start', log: [], done: false, failed: null, startedAt: performance.now() };
  window.__journey = state;
  const keysDown = new Set();
  const setKey = (code, down) => {
    if (down === keysDown.has(code)) return;
    if (down) { keysDown.add(code); window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true })); }
    else { keysDown.delete(code); window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true })); }
  };
  const releaseAll = () => { for (const c of [...keysDown]) setKey(c, false); };
  const press = (code, ms = 80) => { setKey(code, true); setTimeout(() => setKey(code, false), ms); };
  const mission1 = g.missions.getMission('M01');
  const gate = mission1.route.steps[0].targets[0];
  const gateC = { x: (gate.a.x + gate.b.x) / 2, z: (gate.a.z + gate.b.z) / 2 };
  const finish = mission1.interaction.point;
  const m03Point = g.missions.getMission('M03').interaction.point;
  const yawOf = () => {
    const q = g.car.quat;
    const fx = 2 * (q.x * q.z + q.w * q.y);
    const fz = 1 - 2 * (q.x * q.x + q.y * q.y);
    return Math.atan2(fx, fz);
  };
  const angleDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
  const record = (tag, extra) => { if (state.log.length < 300) state.log.push({ t: Math.round(performance.now() - state.startedAt), tag, ...extra }); };
  let stageT = performance.now(), navAt = 0, fDown = false, handbrake = false, mapTries = 0, modeTries = 0, retries = 0;
  const setStage = (s) => { state.stage = s; state.phase = s; stageT = performance.now(); record('stage', { s }); };
  const observe = (target) => {
    const car = g.car;
    const x = car.pos.x, z = car.pos.z;
    const dx = target.x - x, dz = target.z - z;
    const dist = Math.hypot(dx, dz);
    const speedKmh = Math.hypot(car.vel.x, car.vel.z) * 3.6;
    const grounded = car.wheels.some((w) => w.onGround);
    state.x = +x.toFixed(1); state.z = +z.toFixed(1); state.dist = +dist.toFixed(1); state.speed = +speedKmh.toFixed(1);
    return { x, z, dx, dz, dist, speedKmh, grounded };
  };
  const driveTo = (target, maxSpeed) => {
    const o = observe(target);
    let desired;
    if (o.dist > 80) desired = maxSpeed;
    else if (o.dist > 40) desired = Math.min(maxSpeed, 25 + (o.dist - 40) * 1.05);
    else if (o.dist > 12) desired = Math.min(maxSpeed, 4 + (o.dist - 12) * 0.75);
    else desired = 4;
    if (!o.grounded) desired = Math.min(desired, 28);
    const hysteresis = o.speedKmh < 12 ? 1.2 : 4;
    if (o.speedKmh > desired + hysteresis) { setKey('KeyW', false); setKey('KeyS', true); state.phase = 'brake'; }
    else if (o.speedKmh < desired - hysteresis) { setKey('KeyS', false); setKey('KeyW', true); state.phase = 'drive'; }
    else { setKey('KeyW', false); setKey('KeyS', false); state.phase = 'coast'; }
    const err = angleDiff(Math.atan2(o.dx, o.dz), yawOf());
    state.err = +err.toFixed(2);
    const dead = 0.045;
    // 本作 +Y 轴向为正偏航对应 A/左，D/右使偏航减小（按车体轴实测）。
    if (err > dead) { setKey('KeyD', false); setKey('KeyA', true); }
    else if (err < -dead) { setKey('KeyA', false); setKey('KeyD', true); }
    else { setKey('KeyA', false); setKey('KeyD', false); }
    return o;
  };
  const tick = () => {
    try {
      if (state.done || state.failed) { releaseAll(); return; }
      if (performance.now() - state.startedAt > 175000) { releaseAll(); state.failed = 'timeout'; return; }
      if (g.titleScreen?.isOpen()) { releaseAll(); state.phase = 'wait-title'; requestAnimationFrame(tick); return; }
      const mapStage = state.stage === 'map-open' || state.stage === 'map-nav' || state.stage === 'map-switch-wait';
      if (g.paused && !mapStage) { releaseAll(); state.phase = 'paused'; requestAnimationFrame(tick); return; }
      const now = performance.now();
      const st = state.stage;

      if (st === 'm01') {
        if (g.missions.getStatus('M01') === 'completed') {
          releaseAll(); record('m01-complete', { x: state.x, z: state.z }); setStage('m01-dismiss'); requestAnimationFrame(tick); return;
        }
        const route = g.missions.getRouteState('M01');
        const needGate = !route || route.stepIndex < 1;
        const target = needGate ? gateC : finish;
        const o = driveTo(target, 68);
        state.routeStep = route ? route.stepIndex : null;
        if (!needGate && o.dist < 7.0) {
          setKey('KeyW', false); setKey('KeyA', false); setKey('KeyD', false);
          if (o.speedKmh > 2.2) setKey('KeyS', true); else setKey('KeyS', false);
          state.phase = 'stop';
          if (o.speedKmh <= 2.5 && o.dist < 7.5 && !fDown) {
            fDown = true; press('KeyF');
            record('press-interact', { stage: 'M01', dist: +o.dist.toFixed(1), speed: +o.speedKmh.toFixed(1) });
          }
          if (fDown && o.speedKmh > 4) { fDown = false; record('cancel-retry', { stage: 'M01', speed: +o.speedKmh.toFixed(1) }); }
        } else {
          fDown = false;
        }
        requestAnimationFrame(tick); return;
      }

      if (st === 'm01-dismiss') {
        releaseAll();
        if (now - stageT > 600) { fDown = false; press('KeyF'); record('dismiss-card', { stage: 'M01' }); setStage('m01-dismiss-wait'); }
        requestAnimationFrame(tick); return;
      }
      if (st === 'm01-dismiss-wait') {
        releaseAll();
        if (now - stageT > 350) setStage('m03-drive');
        requestAnimationFrame(tick); return;
      }

      if (st === 'm03-drive') {
        const o = driveTo(m03Point, 58);
        state.routeStep = null;
        if (o.dist < 13) {
          setKey('KeyW', false); setKey('KeyA', false); setKey('KeyD', false);
          setStage('m03-stop');
        }
        requestAnimationFrame(tick); return;
      }
      if (st === 'm03-stop') {
        const o = observe(m03Point);
        if (o.dist > 6.8) {
          // 停车圈外继续低速爬近，不做死停；接近后手刹才介入。
          if (handbrake) { setKey('Space', false); handbrake = false; }
          const err = angleDiff(Math.atan2(o.dx, o.dz), yawOf());
          if (err > 0.05) { setKey('KeyD', false); setKey('KeyA', true); }
          else if (err < -0.05) { setKey('KeyA', false); setKey('KeyD', true); }
          else { setKey('KeyA', false); setKey('KeyD', false); }
          const desired = Math.max(2.5, Math.min(7, (o.dist - 6) * 2.0));
          if (o.speedKmh > desired + 1.5) { setKey('KeyW', false); setKey('KeyS', true); }
          else if (o.speedKmh < desired - 0.8) { setKey('KeyS', false); setKey('KeyW', true); }
          else { setKey('KeyW', false); setKey('KeyS', false); }
          state.phase = 'm03-approach';
        } else {
          setKey('KeyW', false); setKey('KeyS', false);
          setKey('KeyA', false); setKey('KeyD', false);
          if (!handbrake) { setKey('Space', true); handbrake = true; }
          if (o.speedKmh > 3) setKey('KeyS', true); else setKey('KeyS', false);
          state.phase = 'm03-stop';
          if (o.speedKmh <= 2.5 && o.dist < 7.5 && !fDown) {
            fDown = true; press('KeyF');
            record('press-interact', { stage: 'M03', dist: +o.dist.toFixed(1), speed: +o.speedKmh.toFixed(1) });
            setStage('m03-wait');
          }
        }
        requestAnimationFrame(tick); return;
      }
      if (st === 'm03-wait') {
        const o = observe(m03Point);
        setKey('KeyW', false); setKey('KeyS', false);
        if (!handbrake) { setKey('Space', true); handbrake = true; }
        if (o.speedKmh > 3.2) {
          fDown = false; retries++; record('m03-cancel-retry', { speed: +o.speedKmh.toFixed(1) }); setStage('m03-stop');
          requestAnimationFrame(tick); return;
        }
        if (g.missions.getStatus('M03') === 'completed') {
          setKey('Space', false); handbrake = false;
          record('m03-complete', { x: state.x, z: state.z });
          setStage('m03-dismiss');
          requestAnimationFrame(tick); return;
        }
        if (now - stageT > 5000) { releaseAll(); state.failed = 'm03-interaction-timeout'; }
        requestAnimationFrame(tick); return;
      }

      if (st === 'm03-dismiss') {
        releaseAll();
        if (now - stageT > 550) { press('KeyF'); record('dismiss-card', { stage: 'M03' }); setStage('m03-dismiss-wait'); }
        requestAnimationFrame(tick); return;
      }
      if (st === 'm03-dismiss-wait') {
        releaseAll();
        if (now - stageT > 350) setStage('map-open');
        requestAnimationFrame(tick); return;
      }

      if (st === 'map-open') {
        releaseAll();
        if (!g.mapView.isOpen()) {
          if (now - stageT > 260) { press('Tab'); record('open-map'); setStage('map-nav'); }
        }
        requestAnimationFrame(tick); return;
      }
      if (st === 'map-nav') {
        releaseAll();
        if (!g.mapView.isOpen()) {
          mapTries++;
          if (mapTries > 3) { state.failed = 'map-not-open'; return; }
          if (now - stageT > 300) { press('Tab'); stageT = now; }
          requestAnimationFrame(tick); return;
        }
        const key = document.activeElement?.dataset?.focusKey || '';
        state.map = { area: g.mapView.focusArea, key, idx: g.mapView.focusIndex, keys: (g.mapView.focusables || []).map((b) => b.dataset.focusKey + (b.disabled ? '*' : '')).join(',') };
        if (key === 'vehicle:pickup') {
          press('Enter'); record('map-enter-pickup'); setStage('map-switch-wait');
          requestAnimationFrame(tick); return;
        }
        if (now - navAt > 140) {
          navAt = now; mapTries++;
          if (mapTries > 60) { state.failed = 'map-nav-timeout:' + key; return; }
          press('ArrowDown');
        }
        requestAnimationFrame(tick); return;
      }
      if (st === 'map-switch-wait') {
        releaseAll();
        if (now - stageT > 500) {
          if (g.slots.current === 'pickup') { record('switched-pickup'); setStage('drive-mode'); }
          else { state.failed = 'vehicle-switch-failed:' + g.slots.current; }
        }
        requestAnimationFrame(tick); return;
      }
      if (st === 'drive-mode') {
        releaseAll();
        if (g.slots.getDriveMode('pickup') === '4L') {
          record('mode-4L'); state.done = true; state.phase = 'completed'; return;
        }
        if (now - stageT > 250) {
          modeTries++;
          if (modeTries > 4) { state.failed = 'drive-mode-failed:' + g.slots.getDriveMode('pickup'); return; }
          press('KeyX'); stageT = now;
        }
        requestAnimationFrame(tick); return;
      }
    } catch (e) {
      state.failed = String(e && e.message || e);
      releaseAll();
      return;
    }
    requestAnimationFrame(tick);
  };
  window.__journeyAutopilot = true;
  window.__journeyStop = () => { releaseAll(); state.failed = state.failed || 'stopped'; };
  requestAnimationFrame(tick);
  return 'started';
})()`;

const server = spawn(process.execPath, ['server.js', String(PORT)], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
let serverLog = '';
server.stdout.on('data', (d) => { serverLog += d; });
server.stderr.on('data', (d) => { serverLog += d; });

async function waitReady() {
  for (let i = 0; i < 90; i++) {
    try {
      if (evalJs('!!(window.__game && window.__game.missions && window.__game.mapView && window.__game.templates?.pickup)', true)) return;
    } catch { /* loading */ }
    await sleep(500);
  }
  fail('游戏在 45 秒内未就绪: ' + serverLog.slice(-300));
}

async function snapshot() {
  return JSON.parse(evalJs(`JSON.stringify({
    journey: window.__journey || null,
    open: window.__game.titleScreen.isOpen(),
    paused: window.__game.paused,
    status: window.__game.missions.getStatus('M01'),
    m03: window.__game.missions.getStatus('M03'),
    current: window.__game.slots.current,
    mode: window.__game.slots.getDriveMode('pickup'),
    route: window.__game.missions.getRouteState('M01'),
    pos: { x: window.__game.car.pos.x, z: window.__game.car.pos.z },
    speed: Math.hypot(window.__game.car.vel.x, window.__game.car.vel.z) * 3.6,
    errors: window.__journeyErrors || [],
    mapDirect: { open: window.__game.mapView.isOpen(), area: window.__game.mapView.focusArea, key: document.activeElement?.dataset?.focusKey || '', idx: window.__game.mapView.focusIndex, keys: (window.__game.mapView.focusables || []).map((b) => b.dataset.focusKey + (b.disabled ? '*' : '')).join(',') },
  })`));
}

async function main() {
  let up = false;
  for (let i = 0; i < 30; i++) {
    try { const r = await fetch(URL); if (r.ok) { up = true; break; } } catch { /* retry */ }
    await sleep(200);
  }
  if (!up) fail('本地服务器未启动: ' + serverLog.slice(0, 300));
  ab(['open', URL]);
  await waitReady();
  evalJs(`(() => {
    window.__journeyErrors = [];
    addEventListener('error', (e) => window.__journeyErrors.push(String(e.message || e.error)));
    addEventListener('unhandledrejection', (e) => window.__journeyErrors.push('unhandledrejection: ' + (e.reason?.message || e.reason)));
    return true;
  })()`);
  ab(['press', 'Enter']); // 真实 Enter 离开标题
  await sleep(400);
  const started = JSON.parse(evalJs(`JSON.stringify({ open: window.__game.titleScreen.isOpen(), paused: window.__game.paused })`));
  if (started.open || started.paused) fail('Enter 未能进入可操作世界: ' + JSON.stringify(started));
  if (MANUAL) {
    console.log('JOURNEY MANUAL: 请在浏览器中手动完成 M01 收车（Ctrl+C 结束）。');
  } else {
    const res = evalJs(AUTOPILOT);
    if (res !== 'started' && res !== 'already') fail('无法启动真实输入驾驶循环: ' + res);
  }
  const wall = Date.now();
  let last = null;
  let lastPrint = 0;
  while (Date.now() - wall < TIMEOUT_MS) {
    await sleep(400);
    last = await snapshot();
    const j = last.journey;
    if (j && Date.now() - lastPrint > 4000) {
      lastPrint = Date.now();
      console.log(`JOURNEY ... stage=${j.stage} x=${j.x} z=${j.z} dist=${j.dist} speed=${j.speed} step=${j.routeStep}`);
    }
    if (last.errors.length) fail('驾驶过程中出现运行时错误: ' + JSON.stringify(last.errors));
    if (j && j.failed) { try { ab(['screenshot', path.join(ROOT, 'out-perf', 'journey-failure.png')]); } catch { /* ignore */ } fail('驾驶循环失败: ' + j.failed + ' ' + JSON.stringify({ stage: j.stage, x: j.x, z: j.z, dist: j.dist, speed: j.speed, map: j.map })); }
    if (MANUAL ? last.status === 'completed' : (j && j.done)) break;
  }
  const shotPath = path.join(ROOT, 'out-perf', `journey-${Date.now()}.png`);
  try { fs.mkdirSync(path.dirname(shotPath), { recursive: true }); ab(['screenshot', shotPath]); } catch { /* 截图失败不影响结论 */ }
  const finished = MANUAL ? last?.status === 'completed' : !!(last?.journey?.done);
  if (!finished) {
    console.error('JOURNEY DIAGNOSTIC:', JSON.stringify(last, null, 2).slice(0, 4000));
    fail('真实键鼠路线未在限定时间内完成');
  }
  const result = JSON.parse(evalJs(`JSON.stringify({
    statusM01: window.__game.missions.getStatus('M01'),
    statusM03: window.__game.missions.getStatus('M03'),
    route: window.__game.missions.getRouteState('M01'),
    recordM01: window.__game.menu.api.getMissionRecord('M01')?.body || '',
    recordM03: window.__game.menu.api.getMissionRecord('M03')?.body || '',
    unlocked: window.__game.slots.isUnlocked('pickup'),
    current: window.__game.slots.current,
    mode: window.__game.slots.getDriveMode('pickup'),
    pickupVisible: window.__game.vehicles.pickup.model.root.visible,
    errors: window.__journeyErrors,
    journey: window.__journey,
  })`));
  if (!result.route?.completed) fail('M01 完成但路线状态未完成: ' + JSON.stringify(result.route));
  if (result.errors.length) fail('完成后存在运行时错误: ' + JSON.stringify(result.errors));
  if (MANUAL) {
    if (result.statusM01 !== 'completed') fail('人工模式未完成 M01');
    console.log('JOURNEY MANUAL PASS:', JSON.stringify({ m01: result.statusM01, route: result.route, record: result.recordM01 }));
    return;
  }
  if (result.statusM01 !== 'completed') fail('M01 未完成');
  if (result.statusM03 !== 'completed') fail('M03 未完成: ' + JSON.stringify({ stage: result.journey?.stage, x: result.journey?.x, z: result.journey?.z, dist: result.journey?.dist, speed: result.journey?.speed }));
  if (!result.recordM03.includes('北杆已通电')) fail('M03 完成记录异常: ' + result.recordM03);
  if (!result.unlocked || result.current !== 'pickup' || !result.pickupVisible) fail('皮卡解锁/地图切车失败: ' + JSON.stringify({ unlocked: result.unlocked, current: result.current, visible: result.pickupVisible }));
  if (result.mode !== '4L') fail('地图切车后按 X 未切到 4L: ' + result.mode);
  const timeline = (result.journey?.log || [])
    .filter((e) => e.tag !== 'stage' ? ['press-interact', 'm01-complete', 'm03-complete', 'switched-pickup', 'mode-4L'].includes(e.tag) : ['m01-dismiss', 'm03-drive', 'm03-stop', 'm03-dismiss', 'map-open'].includes(e.s))
    .map((e) => e.tag === 'press-interact'
      ? (e.t + 'ms:F@' + e.stage + '/' + e.dist + 'm/' + e.speed + 'kmh')
      : (e.t + 'ms:' + (e.tag === 'stage' ? e.s : e.tag)));
  console.log('JOURNEY PASS:', JSON.stringify({
    mode: 'auto-keyboard',
    elapsedSec: +((Date.now() - wall) / 1000).toFixed(1),
    final: { x: result.journey?.x, z: result.journey?.z, dist: result.journey?.dist, speed: result.journey?.speed },
    m01: { status: result.statusM01, route: result.route, record: result.recordM01 },
    m03: { status: result.statusM03, record: result.recordM03 },
    pickup: { unlocked: result.unlocked, current: result.current, mode: result.mode, visible: result.pickupVisible },
    m03Retries: (result.journey?.log || []).filter((e) => e.tag === 'm03-cancel-retry').length,
    timeline,
    screenshot: path.relative(ROOT, shotPath),
  }));
}

try { await main(); }
catch (e) { console.error('JOURNEY ERROR:', e?.message || e); process.exitCode = 1; }
finally {
  try { ab(['close']); } catch { /* ignore */ }
  try { server.kill(); } catch { /* ignore */ }
}
