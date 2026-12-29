// 本地性能采集：固定本地地址与固定输入，记录启动阶段标记、逐帧未截断间隔与场景压力点。
// 结果只写本地 out-perf/（已忽略），不自动上传，也不替代参考机上的正式性能预算验收。
// 运行：npm run perf        （可用 PERF_ROUNDS / PERF_SECONDS / PERF_PORT 调整）
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PERF_PORT || 8096);
const SESSION = `glamis-perf-${process.pid}`;
const URL = `http://localhost:${PORT}/`;
const ROUNDS = Math.max(1, Number(process.env.PERF_ROUNDS || 3));
const SECONDS = Math.max(3, Number(process.env.PERF_SECONDS || 10));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function fail(msg) { console.error('PERF FAIL:', msg); throw new Error(msg); }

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

function ab(args, { input, timeout = 120000, quiet = false } = {}) {
  const tmp = path.join(os.tmpdir(), `glamis-perf-ab-${process.pid}-${Math.random().toString(36).slice(2)}.txt`);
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

function stats(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))];
  const mean = sorted.reduce((a, b) => a + b, 0) / sorted.length;
  const tail = sorted.slice(Math.floor(sorted.length * 0.99));
  return {
    frames: sorted.length,
    meanMs: +mean.toFixed(2),
    medianMs: +at(0.5).toFixed(2),
    p95Ms: +at(0.95).toFixed(2),
    p99Ms: +at(0.99).toFixed(2),
    maxMs: +sorted[sorted.length - 1].toFixed(2),
    over50ms: sorted.filter((v) => v > 50).length,
    over100ms: sorted.filter((v) => v > 100).length,
    slowest1PctAvgMs: +(tail.reduce((a, b) => a + b, 0) / tail.length).toFixed(2),
  };
}

const SAMPLE = `((rounds, seconds) => new Promise((resolve) => {
  const g = window.__game;
  const results = [];
  let round = 0;
  const raf = () => {
    if (round >= rounds) { resolve(results); return; }
    // 每轮回到同一起点，使用真实 W 键输入，不调用测试接口改进度
    g.car.reset(940, -800, 0);
    g.setCam(0);
    const deltas = [];
    let last = performance.now();
    const t0 = last;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }));
    const tick = (now) => {
      deltas.push(now - last); last = now;
      if (now - t0 < seconds * 1000) { requestAnimationFrame(tick); return; }
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' }));
      results.push({ round: ++round, deltas: deltas.slice(1) });
      requestAnimationFrame(() => raf());
    };
    requestAnimationFrame(tick);
  };
  raf();
}))`;

const server = spawn(process.execPath, ['server.js', String(PORT)], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
let serverLog = '';
server.stdout.on('data', (d) => { serverLog += d; });
server.stderr.on('data', (d) => { serverLog += d; });

async function waitReady() {
  for (let i = 0; i < 90; i++) {
    try {
      if (evalJs('!!(window.__game && window.__game.mapView && window.__game.templates?.pickup)', true)) return;
    } catch { /* still loading */ }
    await sleep(500);
  }
  fail('游戏在 45 秒内未就绪: ' + serverLog.slice(-300));
}

async function main() {
  let up = false;
  for (let i = 0; i < 30; i++) {
    try { const r = await fetch(URL); if (r.ok) { up = true; break; } } catch { /* retry */ }
    await sleep(200);
  }
  if (!up) fail('本地服务器未启动: ' + serverLog.slice(0, 300));
  const startupWall = Date.now();
  ab(['open', URL]);
  await waitReady();
  const startupMs = Date.now() - startupWall;

  // 进入游戏（真实 Enter 键）
  ab(['press', 'Enter']);
  await sleep(600);

  const env = JSON.parse(evalJs(`JSON.stringify({
    userAgent: navigator.userAgent,
    viewport: { w: innerWidth, h: innerHeight, dpr: devicePixelRatio },
    drawingBuffer: (() => { try { const gl = window.__game.renderer.getContext(); return { w: gl.drawingBufferWidth, h: gl.drawingBufferHeight }; } catch { return null; } })(),
    gpu: (() => { try { const gl = window.__game.renderer.getContext(); const ext = gl.getExtension('WEBGL_debug_renderer_info'); return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown'; } catch { return 'unknown'; } })(),
    quality: new URLSearchParams(location.search).get('q') || window.__game.settings.quality,
    weather: window.__game.settings.weather,
    car: window.__game.slots.current,
    marks: performance.getEntriesByType('mark').map((m) => ({ name: m.name, atMs: Math.round(m.startTime) })),
    totalMs: Math.round(performance.now()),
  })`));

  const rounds = evalJs(`${SAMPLE}(${ROUNDS}, ${SECONDS})`);
  if (!Array.isArray(rounds) || rounds.length !== ROUNDS) fail('性能采样未返回预期轮次: ' + JSON.stringify(rounds)?.slice(0, 200));
  const frameStats = rounds.map((r) => ({ round: r.round, ...stats(r.deltas) }));

  // 压力点：地图打开与切车、手动保存主线程耗时
  const pressure = JSON.parse(evalJs(`(() => {
    const g = window.__game;
    const t0 = performance.now();
    g.toggleMap(true);
    const mapOpenMs = performance.now() - t0;
    const t1 = performance.now();
    g.toggleMap(false);
    const mapCloseMs = performance.now() - t1;
    let vehicleSwitchMs = null;
    try {
      if (!g.slots.isUnlocked('pickup')) g.completeMission('M03');
      const t2 = performance.now();
      g.switchVehicle('pickup');
      vehicleSwitchMs = performance.now() - t2;
    } catch { /* ignore */ }
    const t3 = performance.now();
    g.saveNow();
    const saveMs = performance.now() - t3;
    return JSON.stringify({
      mapOpenMs: +mapOpenMs.toFixed(2), mapCloseMs: +mapCloseMs.toFixed(2),
      vehicleSwitchMs: vehicleSwitchMs == null ? null : +vehicleSwitchMs.toFixed(2),
      saveMs: +saveMs.toFixed(2),
    });
  })()`));

  const report = {
    generatedAt: new Date().toISOString(),
    build: (() => { try { return spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).stdout.trim(); } catch { return 'unknown'; } })(),
    startupWallMs: startupMs,
    env,
    driveRounds: frameStats,
    pressure,
  };
  const outDir = path.join(ROOT, 'out-perf');
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, `perf-${Date.now()}.json`);
  fs.writeFileSync(outFile, JSON.stringify(report, null, 2));
  console.log('PERF ROUTE SAMPLE:');
  console.table(frameStats.map((r) => ({
    轮次: r.round, 帧数: r.frames, 中位ms: r.medianMs, P95ms: r.p95Ms, P99ms: r.p99Ms,
    最大ms: r.maxMs, 超50ms: r.over50ms, 超100ms: r.over100ms, 最慢1平均: r.slowest1PctAvgMs,
  })));
  console.log('压力点:', pressure);
  console.log('启动阶段标记:', env.marks.map((m) => `${m.name}@${m.atMs}ms`).join(' · '));
  console.log('已写入本地:', path.relative(ROOT, outFile), '（不上传；样本只描述本机本次会话）');
}

try { await main(); }
catch (e) { console.error('PERF ROUTE FAIL:', e?.message || e); process.exitCode = 1; }
finally {
  try { ab(['close']); } catch { /* ignore */ }
  try { server.kill(); } catch { /* ignore */ }
}
