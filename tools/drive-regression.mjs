// 四驱台架回归：真实浏览器 + 本地游戏模板，验证报告 §3 的 12 组起步矩阵。
// 运行：npm run regression
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.DRIVE_PORT || 8097);
const SESSION = `glamis-drive-${process.pid}`;
const URL = `http://localhost:${PORT}/`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function fail(msg) { console.error('DRIVE REGRESSION FAIL:', msg); throw new Error(msg); }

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
  for (const [x,z,yaw] of [[671,-1273,0],[2882,-4086,Math.PI]])
  for (const expectedMode of ['4H','4L']) for (const hz of [30,60,120]) {
    const terrain = Object.assign(Object.create(base), {_tracks:new SandTracks()});
    const c = new g.car.constructor(terrain, g.templates.pickup.spec);
    if (c.tracks === base._tracks || c.tracks.chunks.size) throw Error('车辙未隔离');
    const d = createDriveModeController({vehicleId:'pickup'}), s = createWorldSurfaceMap();
    c.reset(x,z,yaw);
    Object.assign(c,{autoTrans:true,gravity:9.81,grip:1,softness:1,wheelieControl:true,steerAssist:true});
    let bad = null, peak = 0;
    for (let i = -2*hz; i < 4*hz; i++) {
      if (i === -hz && expectedMode === '4L') d.toggle(c.speed*3.6);
      c.input.throttle = Math.max(0,Math.min(1,(i+1)*5/hz));
      c.update(1/hz);
      c.applyDriveMode(d.update(1/hz,c.speed*3.6).params);
      c.applySurface(s.update(1/hz,c.pos.x,c.pos.z).params);
      if (!c.isStateFinite()) bad ??= (i+1)/hz;
      else peak = Math.max(peak,c.rpm);
    }
    const along = (c.pos.x-x)*Math.sin(yaw) + (c.pos.z-z)*Math.cos(yaw);
    rows.push({x, expectedMode, mode:d.mode, hz, along:+along.toFixed(2), kmh:+(c.forwardSpeed*3.6).toFixed(1), gear:c.gear, bad, peak:Math.round(peak)});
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
  for (const r of rows) {
    if (r.mode !== r.expectedMode) fail(`${r.x}/${r.expectedMode}/${r.hz}Hz 未进入指定模式`);
    if (r.bad !== null) fail(`${r.x}/${r.mode}/${r.hz}Hz 在第 ${r.bad} 秒出现非有限值`);
    if (!(r.along > 0)) fail(`${r.x}/${r.mode}/${r.hz}Hz 反向/零位移: ${r.along}`);
    if (!(r.kmh > 0)) fail(`${r.x}/${r.mode}/${r.hz}Hz 末速非正: ${r.kmh}`);
    if (!(r.peak > 0 && r.peak < 5200)) fail(`${r.x}/${r.mode}/${r.hz}Hz 峰值转速失控: ${r.peak}`);
  }
  for (const x of [671, 2882]) for (const mode of ['4H', '4L']) {
    const g = rows.filter((r) => r.x === x && r.expectedMode === mode).map((r) => r.along);
    const max = Math.max(...g), min = Math.min(...g);
    if ((max - min) / max > 0.05) fail(`${x}/${mode} 跨外层频率位移差超过 5%: ${g.join(' / ')}`);
  }
  console.table(rows.map((r) => ({ x: r.x, mode: r.mode, hz: r.hz, 位移米: r.along, 末速kmh: r.kmh, 档位: r.gear, 峰值转速: r.peak, 非有限秒: r.bad ?? '-' })));
  console.log('DRIVE REGRESSION PASS:', JSON.stringify(rows));
}

try { await main(); }
catch (e) { process.exitCode = 1; }
finally {
  try { ab(['close']); } catch { /* ignore */ }
  try { server.kill(); } catch { /* ignore */ }
}
