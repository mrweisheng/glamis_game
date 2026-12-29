// 真实键鼠路线验证（第一段）：标题 → 出生 → 真实驾驶过 M01 旗口 → 停稳按 F 收车。
// 约束：不使用 car.reset、completeMission、teleport 或直接修改任务/探索进度；
// 只通过真实键盘事件（KeyW/A/S/D/F）驱动，读取车体与任务状态用于闭环控制，失败即停并输出诊断。
// 人工模式：JOURNEY_MANUAL=1 npm run journey  —— 只打开游戏并记录，由玩家自己驾驶。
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
const TIMEOUT_MS = Number(process.env.JOURNEY_TIMEOUT_MS || (MANUAL ? 600000 : 110000));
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

// 只发真实键盘事件并读取车体/任务状态；所有操作都经过 input.js 的正常输入路径。
const AUTOPILOT = `(() => {
  if (window.__journeyAutopilot) return 'already';
  const g = window.__game;
  const state = { phase: 'start', log: [], done: false, failed: null, startedAt: performance.now() };
  window.__journey = state;
  const keysDown = new Set();
  const setKey = (code, down) => {
    if (down === keysDown.has(code)) return;
    if (down) { keysDown.add(code); window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true })); }
    else { keysDown.delete(code); window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true })); }
  };
  const releaseAll = () => { for (const c of [...keysDown]) setKey(c, false); };
  const mission = g.missions.getMission('M01');
  const gate = mission.route.steps[0].targets[0];
  const gateC = { x: (gate.a.x + gate.b.x) / 2, z: (gate.a.z + gate.b.z) / 2 };
  const finish = mission.interaction.point;
  const yawOf = () => {
    const q = g.car.quat;
    const fx = 2 * (q.x * q.z + q.w * q.y);
    const fz = 1 - 2 * (q.x * q.x + q.y * q.y);
    return Math.atan2(fx, fz);
  };
  const angleDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
  const record = (tag, extra) => { if (state.log.length < 240) state.log.push({ t: Math.round(performance.now() - state.startedAt), tag, ...extra }); };
  let lastPhase = '';
  const phase = (p) => { if (p !== lastPhase) { lastPhase = p; state.phase = p; record('phase', { p }); } };
  let fDown = false;
  const tick = () => {
    try {
      if (state.done || state.failed) { releaseAll(); return; }
      if (performance.now() - state.startedAt > 100000) {
        releaseAll(); state.failed = 'timeout'; phase('failed'); return;
      }
      if (g.titleScreen?.isOpen()) { releaseAll(); phase('wait-title'); requestAnimationFrame(tick); return; }
      if (g.paused) { releaseAll(); phase('paused'); requestAnimationFrame(tick); return; }
      if (g.missions.getStatus('M01') === 'completed') {
        releaseAll(); phase('completed'); state.done = true; record('done'); return;
      }
      const car = g.car;
      const x = car.pos.x, z = car.pos.z;
      const route = g.missions.getRouteState('M01');
      const needGate = !route || route.stepIndex < 1;
      const target = needGate ? gateC : finish;
      const dx = target.x - x, dz = target.z - z;
      const dist = Math.hypot(dx, dz);
      const speedKmh = Math.hypot(car.vel.x, car.vel.z) * 3.6;
      const grounded = car.wheels.some((w) => w.onGround);
      state.x = +x.toFixed(1); state.z = +z.toFixed(1); state.dist = +dist.toFixed(1);
      state.speed = +speedKmh.toFixed(1); state.routeStep = route ? route.stepIndex : null;
      const finalTarget = !needGate && dist < 7.0;
      if (finalTarget) {
        phase('stop');
        setKey('KeyW', false);
        setKey('KeyA', false); setKey('KeyD', false);
        if (speedKmh > 2.2) setKey('KeyS', true); else setKey('KeyS', false);
        if (speedKmh <= 2.5 && dist < 7.5 && !fDown) {
          fDown = true;
          setKey('KeyF', true);
          record('press-interact', { dist: +dist.toFixed(1), speed: +speedKmh.toFixed(1) });
          setTimeout(() => setKey('KeyF', false), 90);
        }
        if (fDown && speedKmh > 4) { fDown = false; record('cancel-retry', { speed: +speedKmh.toFixed(1) }); }
        requestAnimationFrame(tick);
        return;
      }
      fDown = false;
      let desired;
      if (dist > 80) desired = 68;
      else if (dist > 40) desired = 25 + (dist - 40) * 1.05;
      else if (dist > 12) desired = 4 + (dist - 12) * 0.75;
      else desired = 4;
      if (!grounded) desired = Math.min(desired, 30);
      const hysteresis = speedKmh < 12 ? 1.2 : 4;
      if (speedKmh > desired + hysteresis) { setKey('KeyW', false); setKey('KeyS', true); phase('brake'); }
      else if (speedKmh < desired - hysteresis) { setKey('KeyS', false); setKey('KeyW', true); phase('drive'); }
      else { setKey('KeyW', false); setKey('KeyS', false); phase('coast'); }
      const desiredYaw = Math.atan2(dx, dz);
      const err = angleDiff(desiredYaw, yawOf());
      state.err = +err.toFixed(2);
      const dead = 0.045;
      // 本作 +Y 轴向为正偏航对应 A/左，D/右使偏航减小（按车体轴实测）。
      if (err > dead) { setKey('KeyD', false); setKey('KeyA', true); }
      else if (err < -dead) { setKey('KeyA', false); setKey('KeyD', true); }
      else { setKey('KeyA', false); setKey('KeyD', false); }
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
    route: window.__game.missions.getRouteState('M01'),
    pos: { x: window.__game.car.pos.x, z: window.__game.car.pos.z },
    speed: Math.hypot(window.__game.car.vel.x, window.__game.car.vel.z) * 3.6,
    errors: window.__journeyErrors || [],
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
    console.log('JOURNEY MANUAL: 请在浏览器中手动从出生点开到 M01 旗口、在坡顶停稳并按 F（Ctrl+C 结束）。');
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
      console.log(`JOURNEY ... phase=${j.phase} x=${j.x} z=${j.z} dist=${j.dist} speed=${j.speed} step=${j.routeStep}`);
    }
    if (last.errors.length) fail('驾驶过程中出现运行时错误: ' + JSON.stringify(last.errors));
    if (j && j.failed) fail('驾驶循环失败: ' + j.failed + ' ' + JSON.stringify({ x: j.x, z: j.z, dist: j.dist, speed: j.speed, phase: j.phase }));
    if (last.status === 'completed') break;
  }
  const shotPath = path.join(ROOT, 'out-perf', `journey-m01-${Date.now()}.png`);
  try { fs.mkdirSync(path.dirname(shotPath), { recursive: true }); ab(['screenshot', shotPath]); } catch { /* 截图失败不影响结论 */ }
  if (last?.status !== 'completed') {
    console.error('JOURNEY DIAGNOSTIC:', JSON.stringify(last, null, 2).slice(0, 4000));
    fail('M01 未在限定时间内由真实键鼠路线完成');
  }
  const result = JSON.parse(evalJs(`JSON.stringify({
    status: window.__game.missions.getStatus('M01'),
    route: window.__game.missions.getRouteState('M01'),
    recordBody: document.getElementById('record-body')?.textContent || '',
    recordOpen: !document.getElementById('record-card').classList.contains('hidden'),
    bannerHidden: document.getElementById('banner').classList.contains('hidden'),
    errors: window.__journeyErrors,
    journey: window.__journey,
  })`));
  if (!result.route?.completed) fail('M01 完成但路线状态未完成: ' + JSON.stringify(result.route));
  if (!result.recordOpen || !result.recordBody.includes('这段先下后上')) fail('M01 现场记录卡异常: ' + JSON.stringify(result));
  if (!result.bannerHidden) fail('M01 完成后仍有叠加横幅');
  if (result.errors.length) fail('完成后存在运行时错误: ' + JSON.stringify(result.errors));
  console.log('JOURNEY PASS:', JSON.stringify({
    mode: MANUAL ? 'manual' : 'auto-keyboard',
    elapsedSec: +((Date.now() - wall) / 1000).toFixed(1),
    final: { x: result.journey?.x, z: result.journey?.z, dist: result.journey?.dist, speed: result.journey?.speed },
    route: result.route,
    record: result.recordBody,
    timeline: (result.journey?.log || []).filter((e) => e.tag === 'press-interact' || e.p === 'stop' || e.p === 'completed').map((e) => `${e.t}ms:${e.p || ('F@' + e.dist + 'm/' + e.speed + 'kmh')}`),
    screenshot: path.relative(ROOT, shotPath),
  }));
}

try { await main(); }
catch (e) { console.error('JOURNEY ERROR:', e?.message || e); process.exitCode = 1; }
finally {
  try { ab(['close']); } catch { /* ignore */ }
  try { server.kill(); } catch { /* ignore */ }
}
