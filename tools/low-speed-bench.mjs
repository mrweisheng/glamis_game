// 4H/4L 低速点按台架：真实浏览器 + 本地游戏模板，量皮卡在平地与皮卡位用 0.15 / 0.30 / 0.50 s
// 油门点按挪车时的位移与峰值速度，验证 4L 的油门响应与低端扭矩是否更易把车收在停车带内。
// 运行：npm run low-speed
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.LOW_SPEED_PORT || 8098);
const SESSION = `glamis-low-${process.pid}`;
const URL = `http://localhost:${PORT}/`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function fail(msg) { console.error('LOW SPEED BENCH FAIL:', msg); throw new Error(msg); }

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

function ab(args, { input, timeout = 60000, quiet = false } = {}) {
  const tmp = path.join(os.tmpdir(), `glamis-drive-ab-${process.pid}-${Math.random().toString(36).slice(2)}.txt`);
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

const PROBE = `(async () => {
  const g = window.__game, base = g.mapView.terrainData;
  const { SandTracks } = await import('/js/sand-tracks.js');
  const { createDriveModeController } = await import('/js/drive-mode.js');
  const { createWorldSurfaceMap } = await import('/js/world-zones.js');
  const rows = [];
  const PRESS = [0.15, 0.30, 0.50];
  for (const [label,x,z,yaw] of [['flat',2882,-4086,Math.PI],['pickup-bay',671,-1273,0]])
  for (const mode of ['4H','4L']) for (const press of PRESS) {
    const terrain = Object.assign(Object.create(base), {_tracks:new SandTracks()});
    const c = new g.car.constructor(terrain, g.templates.pickup.spec);
    const d = createDriveModeController({vehicleId:'pickup'}), s = createWorldSurfaceMap();
    if (mode === '4L') d.setMode('4L', 0);
    c.reset(x,z,yaw);
    Object.assign(c,{autoTrans:true,gravity:9.81,grip:1,softness:1,wheelieControl:true,steerAssist:true});
    const hz = 60, dt = 1/hz, settle = 1.0, coast = 4.0, total = settle + press + coast;
    let throttle = 0, peak = 0, stopT = null, alongMax = 0;
    let gone = false;
    for (let i = 0; i < Math.round(total*hz); i++) {
      const t = i * dt;
      if (t < settle) { c.input.handbrake = true; c.input.brake = 0; c.input.throttle = 0; throttle = 0; }
      else {
        c.input.handbrake = false; c.input.brake = 0;
        const target = t < settle + press ? 1 : 0;
        throttle += Math.max(-8*dt, Math.min(5*dt, target - throttle));
        c.input.throttle = throttle;
      }
      c.update(dt);
      c.applyDriveMode(d.update(dt, c.speed*3.6).params);
      c.applySurface(s.update(dt, c.pos.x, c.pos.z).params);
      const kmh = Math.abs(c.forwardSpeed*3.6);
      if (t >= settle) peak = Math.max(peak, kmh);
      if (t >= settle + press) {
        if (stopT === null && kmh < 0.3) stopT = t - (settle + press);
      }
      if (t >= settle) {
        const along = (c.pos.x-x)*Math.sin(yaw) + (c.pos.z-z)*Math.cos(yaw);
        if (along > alongMax) alongMax = along;
      }
    }
    const along = (c.pos.x-x)*Math.sin(yaw) + (c.pos.z-z)*Math.cos(yaw);
    rows.push({ site: label, mode, press, alongM: +along.toFixed(2), peakKmh: +peak.toFixed(2), stopSec: stopT === null ? null : +stopT.toFixed(2) });
  }
  return rows;
})()`;

const server = spawn(process.execPath, ['server.js', String(PORT)], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
let serverLog = '';
server.stdout.on('data', (d) => { serverLog += d; });
server.stderr.on('data', (d) => { serverLog += d; });

async function waitReady() {
  for (let i = 0; i < 80; i++) {
    try {
      if (evalJs('!!(window.__game && window.__game.mapView && window.__game.templates?.pickup)', true)) return;
    } catch { /* 页面或 GLB 仍在加载 */ }
    await sleep(500);
  }
  fail('游戏或皮卡模板在 40 秒内未就绪: ' + serverLog.slice(-300));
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
  const rows = evalJs(PROBE);
  if (!Array.isArray(rows) || rows.length !== 12) fail('台架应返回 12 组结果: ' + JSON.stringify(rows));
  console.table(rows);
  const get = (site, mode, press) => rows.find((r) => r.site === site && r.mode === mode && r.press === press);
  for (const r of rows) {
    if (!(r.alongM > 0)) fail(`${r.site}/${r.mode}/${r.press}s 位移应向前: ${r.alongM}`);
    if (!(r.peakKmh > 0 && Number.isFinite(r.peakKmh))) fail(`${r.site}/${r.mode}/${r.press}s 峰值速度异常: ${r.peakKmh}`);
  }
  // 平地是主判据点：0.3 s / 0.5 s 点按，4L 位移应显著小于 4H（更易把车收在停车带里）。
  for (const press of [0.3, 0.5]) {
    const h = get('flat', '4H', press), l = get('flat', '4L', press);
    const ratio = l.alongM / (h.alongM || 1);
    if (ratio > 0.85) fail(`flat ${press}s 点按 4L 位移未显著小于 4H: ${ratio.toFixed(2)}`);
    console.log(`flat ${press}s 点按 4L/4H 位移比 ${ratio.toFixed(2)}`);
  }
  const bayH = get('pickup-bay', '4H', 0.5), bayL = get('pickup-bay', '4L', 0.5);
  if (bayL.alongM > bayH.alongM) fail('pickup-bay 0.5s 点按 4L 位移不应大于 4H');
  console.log(`pickup-bay 0.5s 点按 4L/4H 位移比 ${(bayL.alongM / (bayH.alongM || 1)).toFixed(2)}`);
  console.log('LOW SPEED BENCH PASS:', JSON.stringify(rows));
}

try { await main(); }
catch (e) { process.exitCode = 1; }
finally {
  try { ab(['close']); } catch { /* ignore */ }
  try { server.kill(); } catch { /* ignore */ }
}
