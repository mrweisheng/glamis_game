// 浏览器端到端 smoke：启动本地服务器，用 agent-browser 验证核心流程。
// 需要本机已安装 agent-browser（npm i -g agent-browser）。
// 运行：npm run smoke   （或 node tools/e2e-smoke.mjs）
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.SMOKE_PORT || 8099);
const SESSION = `glamis-e2e-${process.pid}`;
const URL = `http://localhost:${PORT}/`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function fail(msg) {
  console.error('SMOKE FAIL:', msg);
  throw new Error(msg);
}

function resolveBinary() {
  if (process.env.AGENT_BROWSER_BIN) return process.env.AGENT_BROWSER_BIN;
  if (process.platform !== 'win32') return 'agent-browser';
  const exe = process.arch === 'arm64' ? 'agent-browser-win32-arm64.exe' : 'agent-browser-win32-x64.exe';
  const bases = [
    path.join(path.dirname(process.execPath), 'node_global', 'node_modules', 'agent-browser', 'bin'),
    path.join(process.env.APPDATA || '', 'npm', 'node_modules', 'agent-browser', 'bin'),
  ];
  for (const b of bases) {
    const p = path.join(b, exe);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

const AB_BIN = resolveBinary();
if (!AB_BIN) {
  console.error('未找到 agent-browser。请先安装：npm i -g agent-browser（并运行 agent-browser install）。');
  process.exit(2);
}

function ab(args, { input, timeout = 60000, quiet = false } = {}) {
  // Windows 下 agent-browser 的原生可执行文件启动后台 daemon 后会继承 stdout 管道，
  // 用管道捕获会一直等到超时；改为写入临时文件并忽略继承的句柄。
  const tmp = path.join(os.tmpdir(), `glamis-ab-${process.pid}-${Math.random().toString(36).slice(2)}.txt`);
  const fd = fs.openSync(tmp, 'w');
  let r;
  try {
    r = spawnSync(AB_BIN, ['--session', SESSION, ...args], {
      stdio: ['pipe', fd, fd], encoding: 'utf8', input, timeout,
    });
  } finally {
    fs.closeSync(fd);
  }
  let out = '';
  try { out = fs.readFileSync(tmp, 'utf8'); } catch { /* ignore */ }
  try { fs.unlinkSync(tmp); } catch { /* ignore */ }
  if (r.error) {
    if (r.error.code === 'ENOENT') {
      console.error('未找到 agent-browser。请先安装：npm i -g agent-browser（并运行 agent-browser install）。');
      process.exit(2);
    }
    fail(`agent-browser 调用失败: ${r.error.message}`);
  }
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

async function waitReady() {
  for (let i = 0; i < 60; i++) {
    try {
      const ready = evalJs('!!(window.__game && window.__game.mapView && window.__game.worldProps)', true);
      if (ready) return;
    } catch { /* 页面还在加载 */ }
    await sleep(500);
  }
  fail('游戏在 30 秒内未就绪');
}

const server = spawn(process.execPath, ['server.js', String(PORT)], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
let serverLog = '';
server.stdout.on('data', (d) => { serverLog += d; });
server.stderr.on('data', (d) => { serverLog += d; });

async function main() {
  // 等待本地服务器响应
  let up = false;
  for (let i = 0; i < 30; i++) {
    try { const r = await fetch(URL); if (r.ok) { up = true; break; } } catch { /* retry */ }
    await sleep(200);
  }
  if (!up) fail('本地服务器未启动: ' + serverLog.slice(0, 300));

  ab(['open', URL]);
  await waitReady();

  // 标题页：应显示当前存档摘要，按 Enter 进入游戏
  const title = JSON.parse(evalJs(`JSON.stringify({
    open: window.__game.titleScreen.isOpen(),
    overlay: document.getElementById('title').classList.contains('open'),
    summary: document.getElementById('title-slot').textContent,
    label: document.getElementById('title-continue').textContent,
    paused: window.__game.paused,
  })`));
  if (!title.open || !title.overlay || !title.paused) fail('标题页未正常显示/暂停: ' + JSON.stringify(title));
  if (title.label !== '开始游戏') fail('空槽标题主按钮应显示“开始游戏”: ' + JSON.stringify(title));
  // 标题页 Tab 只移动焦点，不能把地图打开或把按键透给驾驶。
  ab(['press', 'Tab']);
  await sleep(120);
  const titleTab = JSON.parse(evalJs(`JSON.stringify({ open: window.__game.titleScreen.isOpen(), map: window.__game.mapView.isOpen(), active: document.activeElement?.id || '' })`));
  if (!titleTab.open || titleTab.map) fail('标题页 Tab 输入隔离失败: ' + JSON.stringify(titleTab));
  // 焦点在“存档槽”上时 Enter 必须走原生按钮，不能误触发默认开始游戏。
  evalJs(`document.getElementById('title-saves').focus(); true`);
  ab(['press', 'Enter']);
  await sleep(260);
  const titleSaves = JSON.parse(evalJs(`JSON.stringify({
    menuOpen: window.__game.menu.open, page: window.__game.menu.page,
    titleOpen: window.__game.titleScreen.isOpen(), closeLabel: document.querySelector('.menu-close')?.textContent || '',
  })`));
  if (!titleSaves.menuOpen || titleSaves.page !== 'saves' || !titleSaves.titleOpen) fail('标题存档槽焦点未走原生按钮: ' + JSON.stringify(titleSaves));
  if (titleSaves.closeLabel !== '返回标题') fail('从标题进存档页后退出文案应为返回标题: ' + JSON.stringify(titleSaves));
  ab(['press', 'Escape']);
  await sleep(180);
  const titleReturned = JSON.parse(evalJs(`JSON.stringify({ menuOpen: window.__game.menu.open, titleOpen: window.__game.titleScreen.isOpen() })`));
  if (titleReturned.menuOpen || !titleReturned.titleOpen) fail('从标题存档页返回后未回到标题: ' + JSON.stringify(titleReturned));
  evalJs(`document.getElementById('title-continue').focus(); true`);
  ab(['press', 'Enter']);
  await sleep(350);
  const entered = evalJs(`!window.__game.titleScreen.isOpen() && !document.getElementById('title').classList.contains('open') && !window.__game.paused`);
  if (!entered) fail('标题页 Enter 未能进入游戏');

  const setup = evalJs(`(() => {
    window.__smokeErrors = [];
    addEventListener('error', (e) => window.__smokeErrors.push(String(e.message || e.error)));
    addEventListener('unhandledrejection', (e) => window.__smokeErrors.push('unhandledrejection: ' + (e.reason?.message || e.reason)));
    const bushes = window.__game.scene.getObjectByName('desert-bushes');
    const rocks = window.__game.scene.getObjectByName('desert-rocks');
    return JSON.stringify({
      ready: !!window.__game,
      helpHidden: document.getElementById('help')?.classList.contains('hidden'),
      tracked: window.__game.missions.getTracked()?.id || null,
      props: window.__game.worldProps.props.length,
      northPole: !!window.__game.worldProps.props.find(p => p.isNorthPole),
      northSite: (() => { const p = window.__game.worldProps.props.find((x) => x.isNorthPole); return { anchorFinite: Number.isFinite(p?.anchor?.x) && Number.isFinite(p?.anchor?.z), hasLight: !!p?.pointLight }; })(),
      pickupCockpitLight: window.__game.vehicles.pickup.model.live?.cockpitLight !== undefined,
      pickupPrewarm: window.__game.pickupPrewarm?.ran === true,
      m01GateFlagsAligned: (() => { const gate = window.__game.missions.getMission('M01').route.steps[0].targets[0]; const flags = []; window.__game.worldProps.root.traverse((o) => { if (o.name === 'm01-route-gate-flag') flags.push(o); }); const ends = [gate.a, gate.b]; return flags.length === 2 && flags.every((f) => ends.some((e) => Math.hypot(f.position.x - e.x, f.position.z - e.z) < 0.01)); })(),
      routeGateFlagsAligned: (() => { const ids = ['M04','M05','M06','O01','O02']; let ok = true; for (const id of ids) { const route = window.__game.missions.getMission(id).route; const flags = []; window.__game.worldProps.root.traverse((o) => { if (o.name === id.toLowerCase() + '-route-gate-flag') flags.push(o); }); const ends = route ? route.steps.flatMap((st) => st.targets.filter((x) => x.kind === 'gate')).flatMap((g) => [g.a, g.b]) : []; ok = ok && ends.length > 0 && flags.length === ends.length && flags.every((f) => ends.some((e) => Math.hypot(f.position.x - e.x, f.position.z - e.z) < 0.01)); } return ok; })(),
      northLayout: (() => { const g = window.__game, p = g.worldProps.props.find((x) => x.mission.id === 'M03'); const c = p?.carportInfo || {}; const v = g.vehicles.pickup.car.pos; return { covered: Math.hypot((c.centerX ?? 9999) - v.x, (c.centerZ ?? 9999) - v.z) < 0.05, width: c.bayWidth, length: c.bayLength, clearance: c.eaveClearance, lamps: c.lampCount, servicePoles: p?.serviceInfo?.poleCount, cableSegments: p?.serviceInfo?.cableSegments, light: !!p?.shelterLight }; })(),
      m01BrakeBoards: window.__game.worldProps.root.getObjectByName('m01-brake-boards')?.children?.length || 0,
      m02Detail: window.__game.worldProps.props.find((x) => x.mission.id === 'M02')?.details || null,
      m02BranchMarkers: Object.keys(window.__game.worldProps.props.find((x) => x.mission.id === 'M02')?.branchMarkers || {}).length,
      gpuHidden: document.getElementById('gpu')?.style.display === 'none',
      landmarks: window.__game.landmarks?.groups?.length + window.__game.landmarks?.flags?.length + window.__game.landmarks?.birds?.length,
      bushes: (() => { const m = bushes?.isMesh ? bushes : bushes?.children?.find((c) => c.isMesh && c.count > 20)?.children?.[0] || bushes?.children?.[0]?.children?.[0] || null; return !!m && m.geometry.attributes.position.count > 100; })(),
      rocks: (() => { const m = rocks?.isMesh ? rocks : rocks?.children?.find((c) => c.isMesh && c.count > 20)?.children?.[0] || rocks?.children?.[0]?.children?.[0] || null; return !!m && m.geometry.attributes.position.count > 100; })(),
      zoneMask: window.__game.terrain?.uniforms?.uZoneInfo?.value?.w === 1,
      bots: window.__game.bots.length,
      radarinfo: document.getElementById('radarinfo')?.textContent || '',
      mechanisms: ['M01','M02','M03'].map((id) => {
        const p = window.__game.worldProps.props.find((x) => x.mission.id === id);
        return { id, keys: Object.keys(p?.mechanism || {}).sort() };
      }),
    });
  })()`);
  const s = JSON.parse(setup);
  if (s.helpHidden !== true) fail('首屏帮助面板应默认收起: ' + setup);
  if (s.tracked !== 'M01') fail('新档应自动追踪 M01: ' + setup);
  if (s.props < 13 || !s.northPole) fail('世界任务物件未完整创建: ' + setup);
  if (s.gpuHidden !== true) fail('正常模式应隐藏调试 GPU 信息: ' + setup);
  if (!(s.landmarks > 10) || !s.bushes || !s.rocks || !s.zoneMask) fail('地标/植被/地表视觉分区未就绪: ' + setup);
  if (s.bots === 0 && s.radarinfo.includes('0/0')) fail('单人无电脑车时不应显示 0/0 雷达提示: ' + setup);
  const mechById = Object.fromEntries(s.mechanisms.map((x) => [x.id, x.keys]));
  if (!mechById.M01.includes('flip') || !mechById.M01.includes('roofFlag')) fail('M01 计程棚机构节点不完整: ' + setup);
  if (!mechById.M02.includes('wheel') || !mechById.M02.includes('needle') || !mechById.M02.includes('reflector')) fail('M02 泵站机构节点不完整: ' + setup);
  if (!mechById.M03.includes('wheel') || !mechById.M03.includes('indicator')) fail('M03 北杆机构节点不完整: ' + setup);
  if (!s.northSite.anchorFinite || !s.northSite.hasLight) fail('M03 北杆坐标锚与点光未分开保存: ' + setup);
  if (s.pickupCockpitLight) fail('皮卡风挡前视不应创建零强度座舱点光: ' + setup);
  if (!s.m01GateFlagsAligned) fail('M01 可见高旗未与路线真门端点对齐: ' + setup);
  if (!s.routeGateFlagsAligned) fail('M04/M05/M06/O01/O02 路线门旗未与判定端点对齐: ' + setup);
  if (!s.northLayout.covered || s.northLayout.width < 4.2 || s.northLayout.length < 6.4 || s.northLayout.clearance < 3 || s.northLayout.lamps !== 2 || s.northLayout.servicePoles !== 2 || s.northLayout.cableSegments < 7 || !s.northLayout.light) fail('M03 车棚/电缆/灯与皮卡出场位未对齐: ' + JSON.stringify(s.northLayout));
  if (s.m01BrakeBoards !== 2) fail('M01 旗口前缺少两组提前收油折角板: ' + s.m01BrakeBoards);
  if (!s.m02Detail || s.m02Detail.pipeMeshes !== 2 || !(s.m02Detail.reflectorThickness > 0.03)) fail('M02 连续管路或双面反光板构造不完整: ' + JSON.stringify(s.m02Detail));
  if (s.m02BranchMarkers !== 2) fail('M02 应分别建立西肩与东侧两块出口牌: ' + s.m02BranchMarkers);
  const m02Stages = JSON.parse(evalJs(`JSON.stringify((() => {
    const wp = window.__game.worldProps;
    const mech = wp.props.find((p) => p.mission.id === 'M02').mechanism;
    wp.setProgress('M02', 0.5);
    const mid = { wheel: mech.wheel.rotation.z, needle: mech.needle.rotation.z, reflector: mech.reflector.rotation.y };
    wp.setProgress('M02', 0.85);
    const late = { wheel: mech.wheel.rotation.z, needle: mech.needle.rotation.z, reflector: mech.reflector.rotation.y };
    wp.clearProgress('M02');
    return { mid, late, resetWheel: mech.wheel.rotation.z };
  })())`));
  if (!(m02Stages.mid.wheel > 0 && m02Stages.mid.wheel < Math.PI * 2)) fail('M02 阀轮中段进度异常: ' + JSON.stringify(m02Stages));
  if (!(m02Stages.mid.needle > -1.1 && m02Stages.mid.needle < 1.1)) fail('M02 压力表应滞后阀轮运动: ' + JSON.stringify(m02Stages));
  if (!(m02Stages.late.wheel > Math.PI * 2 - 1e-6 && m02Stages.late.needle > 1.1 - 1e-6)) fail('M02 后段阀轮/表针未到位: ' + JSON.stringify(m02Stages));
  if (!(m02Stages.late.reflector < m02Stages.mid.reflector - 0.5)) fail('M02 出口板应在建压后才翻面: ' + JSON.stringify(m02Stages));
  if (Math.abs(m02Stages.resetWheel) > 1e-6) fail('M02 取消/未完成时应复位机构: ' + JSON.stringify(m02Stages));

  const menuRoot = JSON.parse(evalJs(`(() => {
    const g = window.__game;
    g.menu.toggle(true);
    const open = g.menu.open;
    const closeBtn = !!document.querySelector('.menu-close');
    const labels = [...document.querySelectorAll('.menu-opt strong')].map((x) => x.textContent);
    const continues = labels.filter((x) => x === '继续').length;
    const first = labels[0] || '';
    g.menu.toggle(false);
    return JSON.stringify({ open, closeBtn, continues, first, closed: !g.menu.open });
  })()`));
  if (!menuRoot.open || menuRoot.closeBtn || menuRoot.continues !== 1 || menuRoot.first !== '继续' || !menuRoot.closed) fail('暂停根页应只保留一个继续主操作: ' + JSON.stringify(menuRoot));

  // 为局部高清浮雕准备一格已探索区域；正式驾驶中由 recordDrivingPosition 自动写入。
  evalJs(`(() => { const e = window.__game.exploration; e.markDiscontinuity(); e.recordDrivingPosition(940, -800); e.recordDrivingPosition(970, -800); return true; })()`);

  // 地图打开/暂停/缩放
  ab(['press', 'Tab']);
  await sleep(650);
  const map = JSON.parse(evalJs(`JSON.stringify({
    open: window.__game.mapView.isOpen(), paused: window.__game.paused,
    zoom: window.__game.mapView.zoom, view: !!window.__game.mapView.view,
    hasRelief: !!window.__game.mapView._relief,
    detailTiles: window.__game.mapView._detailTiles.size,
    summaryCards: document.querySelectorAll('#map-side .map-summary').length,
    currentTaskHeads: [...document.querySelectorAll('#map-side h3')].filter((x) => x.textContent === '当前任务').length,
    sidebarText: document.getElementById('map-side')?.textContent || '',
  })`));
  if (!map.open || !map.paused || !map.hasRelief) fail('地图打开/暂停/浮雕异常: ' + JSON.stringify(map));
  if (!(map.detailTiles > 0)) fail('放大地图未生成局部高清浮雕瓦片: ' + JSON.stringify(map));
  if (map.summaryCards !== 1 || map.currentTaskHeads !== 0) fail('地图侧栏仍重复堆叠当前任务卡片: ' + JSON.stringify(map));
  if (map.sidebarText.includes('Oldsmobile') || map.sidebarText.includes('Filler')) fail('地图侧栏仍显示原始英文地标: ' + map.sidebarText.slice(0, 240));
  const mapFocus = JSON.parse(evalJs(`JSON.stringify({
    tag: document.activeElement?.tagName || '', key: document.activeElement?.dataset?.focusKey || '',
    allButtons: window.__game.mapView.focusables.every((b) => b.tagName === 'BUTTON' && !!b.dataset.focusKey),
  })`));
  if (mapFocus.tag !== 'BUTTON' || mapFocus.key !== 'mission:M01' || !mapFocus.allButtons) fail('地图初始焦点未落在当前追踪任务的真实按钮: ' + JSON.stringify(mapFocus));
  ab(['press', 'Tab']);
  await sleep(80);
  const mapCanvasFocus = JSON.parse(evalJs(`JSON.stringify({
    area: window.__game.mapView.focusArea,
    canvasClass: document.getElementById('map-canvas').classList.contains('canvas-focus'),
    hintHidden: document.getElementById('map-focus-hint').classList.contains('hidden'),
  })`));
  if (mapCanvasFocus.area !== 'canvas' || !mapCanvasFocus.canvasClass || mapCanvasFocus.hintHidden) fail('地图画布获得键盘控制时缺少清晰焦点与短说明: ' + JSON.stringify(mapCanvasFocus));
  ab(['press', 'Tab']);
  await sleep(100);
  if (evalJs(`window.__game.mapView.focusArea`) !== 'side') fail('地图 Tab 未切回侧栏焦点');
  ab(['press', 'ArrowDown']);
  await sleep(100);
  const mapDown = evalJs(`document.activeElement?.dataset?.focusKey || ''`);
  if (mapDown !== 'mission:M02') fail('地图下移应真正移动焦点到下一任务: ' + mapDown);
  ab(['press', 'ArrowUp']);
  await sleep(100);
  const mapUp = evalJs(`document.activeElement?.dataset?.focusKey || ''`);
  if (mapUp !== 'mission:M01') fail('地图上移应回到原任务: ' + mapUp);
  ab(['press', 'ArrowRight']);
  await sleep(120);
  const mapRight = JSON.parse(evalJs(`JSON.stringify({ tag: document.activeElement?.tagName || '', key: document.activeElement?.dataset?.focusKey || '' })`));
  if (mapRight.tag !== 'BUTTON' || mapRight.key !== 'close') fail('地图右移应跳过全禁用车辆组并落到返回: ' + JSON.stringify(mapRight));
  const mapTime = JSON.parse(evalJs(`(() => { const g = window.__game; const before = g.settings.tod; window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyT', bubbles: true })); return JSON.stringify({ before, after: g.settings.tod }); })()`));
  if (mapTime.before !== mapTime.after) fail('地图打开时未处理的 T 键不应透给驾驶动作: ' + JSON.stringify(mapTime));
  ab(['press', 'Escape']);
  await sleep(150);
  const hudHide = JSON.parse(evalJs(`(() => { const send = (type) => window.dispatchEvent(new KeyboardEvent(type, { code: 'KeyH', bubbles: true })); send('keydown'); const on = document.body.classList.contains('hud-hidden'); send('keyup'); send('keydown'); const off = document.body.classList.contains('hud-hidden'); send('keyup'); return JSON.stringify({ on, off }); })()`));
  if (!hudHide.on || hudHide.off) fail('隐藏 HUD 应覆盖兄弟节点并支持再次恢复: ' + JSON.stringify(hudHide));

  // M01 路线：直达收车区不结算；先驶过试跑旗口，再进坡顶收车区并停稳操作。
  evalJs(`(() => { const g = window.__game, p = g.missions.getMission('M01').interaction.point; g.car.reset(p.x, p.z, 0); return true; })()`);
  await sleep(350);
  const m01Direct = evalJs(`window.__game.parking.getState().target?.id || null`);
  if (m01Direct === 'M01') fail('M01 未过试跑旗口不应开放收车停车');
  evalJs(`(() => {
    const g = window.__game, gate = g.missions.getMission('M01').route.steps[0].targets[0];
    const cx = (gate.a.x + gate.b.x) / 2, cz = (gate.a.z + gate.b.z) / 2;
    const ex = gate.b.x - gate.a.x, ez = gate.b.z - gate.a.z, len = Math.hypot(ex, ez);
    const nx = -ez / len, nz = ex / len;
    window.__smokeGate = { before: { x: cx - nx * 18, z: cz - nz * 18 }, after: { x: cx + nx * 18, z: cz + nz * 18 } };
    g.car.reset(window.__smokeGate.before.x, window.__smokeGate.before.z, Math.atan2(nx, nz));
    return true;
  })()`);
  await sleep(250);
  evalJs(`(() => { const g = window.__game; g.car.reset(window.__smokeGate.after.x, window.__smokeGate.after.z, 0); return true; })()`);
  await sleep(250);
  evalJs(`(() => { const g = window.__game, p = g.missions.getMission('M01').interaction.point; g.car.reset(p.x, p.z, 0); return true; })()`);
  await sleep(500);
  const nearMission = JSON.parse(evalJs(`JSON.stringify({
    parking: window.__game.parking.getState().state,
    target: window.__game.parking.getState().target?.id || null,
    route: window.__game.missions.getRouteState('M01'),
    labelVisible: window.__game.worldProps.props.find((p) => p.mission.id === 'M01').label.sprite.visible,
    beaconVisible: window.__game.worldProps.props.find((p) => p.mission.id === 'M01').beacon.visible,
  })`));
  if (nearMission.parking !== 'ready' || nearMission.target !== 'M01' || !nearMission.route?.completed) fail('M01 路线/收车交互未就绪: ' + JSON.stringify(nearMission));
  if (nearMission.labelVisible || nearMission.beaconVisible) fail('接近现场后追踪光柱与悬浮标签应淡出: ' + JSON.stringify(nearMission));
  evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' })); true`);
  await sleep(400);
  const m01 = JSON.parse(evalJs(`(() => {
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyF' }));
    return JSON.stringify({ status: window.__game.missions.getStatus('M01'), errors: window.__smokeErrors });
  })()`));
  if (m01.status !== 'completed' || m01.errors.length) fail('M01 现场交互未完成: ' + JSON.stringify(m01));
  const m01Mech = evalJs(`window.__game.worldProps.props.find((p) => p.mission.id === 'M01').mechanismProgress`);
  if (m01Mech !== 1) fail('M01 翻片机构未落到完成位: ' + m01Mech);
  const m01Record = JSON.parse(evalJs(`JSON.stringify({
    record: window.__game.menu.api.getMissionRecord('M01')?.body || '',
    card: document.getElementById('record-body')?.textContent || '',
    bannerHidden: document.getElementById('banner').classList.contains('hidden'),
    recordOpen: !document.getElementById('record-card').classList.contains('hidden'),
    toast: document.getElementById('toast')?.textContent || '',
  })`));
  if (!m01Record.record || !m01Record.card.includes(m01Record.record)) fail('M01 完成记录卡应显示结果记录而非目标文案: ' + JSON.stringify(m01Record));
  if (!m01Record.bannerHidden || !m01Record.recordOpen || m01Record.toast.includes('核心已点亮')) fail('M01 完成反馈应只保留一张结果卡，不叠加横幅或节点 Toast: ' + JSON.stringify(m01Record));

  // M02 路线：从外侧直达泵站、台地短挪都不结算；必须下低区、正向穿宽出口门，再到台地停稳。
  evalJs(`(() => { const g = window.__game, p = g.missions.getMission('M02').interaction.point; g.car.reset(p.x, p.z, 0); return true; })()`);
  await sleep(350);
  const m02Direct = evalJs(`window.__game.parking.getState().target?.id || null`);
  if (m02Direct === 'M02') fail('M02 未进低区不应开放泵站停车');
  evalJs(`(() => {
    const g = window.__game, route = g.missions.getMission('M02').route;
    const bowl = route.steps[0].targets[0].center;
    g.car.reset(bowl.x, bowl.z, 0);
    return true;
  })()`);
  await sleep(300);
  evalJs(`(() => {
    const g = window.__game, route = g.missions.getMission('M02').route;
    const gate = route.steps[1].targets[0];
    const cx = (gate.a.x + gate.b.x) * 0.5, cz = (gate.a.z + gate.b.z) * 0.5;
    g.car.reset(cx + gate.normal.x * 6, cz + gate.normal.z * 6, 0);
    return true;
  })()`);
  await sleep(350);
  evalJs(`(() => { const g = window.__game, m = g.missions.getMission('M02'), p = m.interaction.point, a = m.propAnchor; g.car.reset(p.x, p.z, Math.atan2(a.x - p.x, a.z - p.z)); return true; })()`);
  await sleep(500);
  const nearM02 = JSON.parse(evalJs(`JSON.stringify({
    parking: window.__game.parking.getState().state,
    target: window.__game.parking.getState().target?.id || null,
    route: window.__game.missions.getRouteState('M02'),
    prompt: document.getElementById('interact-text')?.textContent || '',
  })`));
  if (nearM02.parking !== 'ready' || nearM02.target !== 'M02' || !nearM02.route?.completed || nearM02.route?.branchId !== 'west') fail('M02 碗底→西肩→泵站路线未就绪: ' + JSON.stringify(nearM02));
  const m02Prompt = JSON.parse(evalJs(`JSON.stringify({ visible: document.getElementById('world-prompt')?.classList.contains('visible'), key: document.getElementById('wp-key')?.textContent || '', action: document.getElementById('wp-action')?.textContent || '', interactDisplay: getComputedStyle(document.getElementById('interact')).display })`));
  if (!m02Prompt.visible || m02Prompt.key !== 'F' || m02Prompt.action !== '启动泵站' || m02Prompt.interactDisplay !== 'none') fail('M02 可操作时应显示锚定在泵站上的世界空间键帽提示并隐藏重复底部条: ' + JSON.stringify(m02Prompt));
  if (!nearM02.prompt.includes('启动泵站')) fail('M02 现场操作句应直接写明启动泵站: ' + JSON.stringify(nearM02));
  // 第一次 F 用于关闭 M01 的现场记录卡，不能顺带激活停车；松开后第二次按下才开始 M02 过程交互。
  evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' })); true`);
  await sleep(160);
  evalJs(`window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyF' })); true`);
  await sleep(160);
  evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' })); true`);
  await sleep(400);
  evalJs(`window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyF' })); true`);
  let m02 = '';
  for (let i = 0; i < 24; i++) {
    await sleep(250);
    m02 = evalJs(`window.__game.missions.getStatus('M02')`);
    if (m02 === 'completed') break;
  }
  if (m02 !== 'completed') {
    const ps = evalJs(`JSON.stringify({ state: window.__game.parking.getState().state, progress: window.__game.parking.getState().progress })`);
    fail('M02 泵站过程交互未完成: ' + m02 + ' ' + ps);
  }
  const m02Record = evalJs(`window.__game.menu.api.getMissionRecord('M02')?.body || ''`);
  if (!m02Record.includes('西肩短线上来')) fail('M02 完成记录未保留实际走过的出口: ' + m02Record);
  const m02BranchPanels = JSON.parse(evalJs(`JSON.stringify((() => { const m = window.__game.worldProps.props.find((p) => p.mission.id === 'M02').branchMarkers; return { west: m.west.panel.rotation.y, east: m.east.panel.rotation.y }; })())`));
  if (Math.abs(m02BranchPanels.west) > 1e-6 || m02BranchPanels.east < 0.5) fail('M02 只应翻走过的西肩出口牌: ' + JSON.stringify(m02BranchPanels));
  const m02Mech = evalJs(`window.__game.worldProps.props.find((p) => p.mission.id === 'M02').mechanismProgress`);
  if (m02Mech !== 1) fail('M02 泵站机构未落到完成位: ' + m02Mech);

  const lockedPickup = JSON.parse(evalJs(`JSON.stringify({ unlocked: window.__game.slots.isUnlocked('pickup'), visible: window.__game.vehicles.pickup.model.root.visible })`));
  if (lockedPickup.unlocked || lockedPickup.visible) fail('未解锁皮卡不应显示为可驾驶实体: ' + JSON.stringify(lockedPickup));

  // 解锁皮卡 → 切车 → 座舱（此前的 P0：皮卡 eye 数组导致相机 NaN 与主循环中断）→ 驾驶 → 4L
  const switched = JSON.parse(evalJs(`(() => {
    window.__game.completeMission('M03');
    const cardBody = document.getElementById('record-body').textContent;
    const bannerHidden = document.getElementById('banner').classList.contains('hidden');
    const toastText = document.getElementById('toast').textContent;
    const ok = window.__game.switchVehicle('pickup');
    window.__game.setCam(2);
    const slot = window.__game.vehicles.pickup;
    return JSON.stringify({
      ok, current: window.__game.slots.current, unlocked: window.__game.slots.isUnlocked('pickup'),
      visible: slot.model.root.visible,
      synced: slot.model.root.position.distanceTo(slot.car.pos) < 0.05,
      cardBody, bannerHidden, toastText,
    });
  })()`));
  if (!switched.ok || switched.current !== 'pickup' || !switched.unlocked) fail('北杆解锁/切车失败: ' + JSON.stringify(switched));
  if (!switched.visible || !switched.synced) fail('皮卡解锁后模型未同步到物理位置: ' + JSON.stringify(switched));
  if (!switched.cardBody.includes('皮卡已经可用') || !switched.cardBody.includes('探索范围已点亮')) fail('北杆结果卡应合并解锁与探索提示: ' + JSON.stringify(switched));
  if (!switched.bannerHidden || switched.toastText.includes('核心已点亮')) fail('北杆完成不应再叠加解锁横幅或节点 Toast: ' + JSON.stringify(switched));
  await sleep(700);
  const cockpit = JSON.parse(evalJs(`JSON.stringify({
    cam: window.__game.camera.position.toArray().map(v => Number.isFinite(v)),
    dist: Number.isFinite(window.__game.camera.position.distanceTo(window.__game.car.pos)),
    northPoleMech: window.__game.worldProps.props.find((p) => p.mission.id === 'M03').mechanismProgress,
    northPower: (() => { const p = window.__game.worldProps.props.find((x) => x.mission.id === 'M03'); return { glows: p.glows.length, allVisible: p.glows.every((g) => g.visible), shelter: p.shelterLight?.intensity || 0, lamp: p.shelterLampMat?.color?.getHex?.() || 0 }; })(),
    errors: window.__smokeErrors,
  })`));
  if (!cockpit.cam.every(Boolean) || !cockpit.dist || cockpit.northPoleMech !== 1 || cockpit.errors.length) fail('皮卡座舱相机/主循环或北杆机构异常: ' + JSON.stringify(cockpit));
  if (cockpit.northPower.glows < 7 || !cockpit.northPower.allVisible || !(cockpit.northPower.shelter > 0) || cockpit.northPower.lamp !== 0xfff2b8) fail('北杆通电后车棚与检修线灯光未全部点亮: ' + JSON.stringify(cockpit.northPower));

  evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' })); true`);
  await sleep(900);
  const drove = JSON.parse(evalJs(`(() => {
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' }));
    return JSON.stringify({ speed: window.__game.car.speed, errors: window.__smokeErrors });
  })()`));
  if (!(drove.speed > 1)) fail('皮卡驾驶后速度未增加: ' + JSON.stringify(drove));
  if (drove.errors.length) fail('驾驶过程中出现运行时错误: ' + JSON.stringify(drove.errors));
  // 手刹减速到 15 km/h 以下后才能切换 4L
  evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' })); true`);
  await sleep(1200);
  const driven = JSON.parse(evalJs(`(() => {
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }));
    window.__game.toggleDriveMode();
    return JSON.stringify({
      speed: window.__game.car.speed,
      mode: window.__game.slots.getDriveMode('pickup'),
      errors: window.__smokeErrors,
    });
  })()`));
  if (driven.mode !== '4L') fail('4H/4L 切换失败: ' + JSON.stringify(driven));
  if (driven.errors.length) fail('切换过程中出现运行时错误: ' + JSON.stringify(driven.errors));
  await sleep(500);

  // 手动保存并刷新，确认任务状态、当前车辆、四驱模式读回
  evalJs(`window.__game.saveNow(); true`);
  ab(['open', URL]);
  await waitReady();
  const restored = JSON.parse(evalJs(`JSON.stringify({
    m03: window.__game.missions.getStatus('M03'),
    current: window.__game.slots.current,
    mode: window.__game.slots.getDriveMode('pickup'),
    tracked: window.__game.missions.getTracked()?.id || null,
    m02Branch: window.__game.missions.getRouteState('M02')?.branchId || null,
    m02Record: window.__game.menu.api.getMissionRecord('M02')?.body || '',
    pointer: localStorage.getItem('glamis-save-slot-1:ptr'),
    copies: [localStorage.getItem('glamis-save-slot-1'), localStorage.getItem('glamis-save-slot-1:b')].filter(Boolean).length,
    label: document.getElementById('title-continue').textContent,
  })`));
  if (restored.m03 !== 'completed' || restored.current !== 'pickup' || restored.mode !== '4L' || restored.tracked !== 'M04') fail('刷新读档未恢复状态或批次 2 未开放: ' + JSON.stringify(restored));
  if (!['a', 'b'].includes(restored.pointer) || restored.copies < 1) fail('双副本存档指针或副本缺失: ' + JSON.stringify(restored));
  if (restored.m02Branch !== 'west' || !restored.m02Record.includes('西肩短线上来')) fail('M02 出口分支未随存档正确读回: ' + JSON.stringify(restored));
  if (restored.label !== '继续游戏') fail('有档标题主按钮应显示“继续游戏”: ' + JSON.stringify(restored));

  // 退出到标题：应回到标题页并可再次进入
  evalJs(`window.__game.menu.api.quitToTitle(); true`);
  await sleep(300);
  const backToTitle = evalJs(`window.__game.titleScreen.isOpen() && window.__game.paused`);
  if (!backToTitle) fail('退出到标题未显示标题页或世界未暂停');
  ab(['press', 'Enter']);
  await sleep(250);
  if (evalJs(`window.__game.titleScreen.isOpen()`)) fail('从标题页再次进入失败');

  // M04 候选路线（第二体验样板）：错位双门 → 22 m 岔口圈 → 指示板旁停稳按 F。
  {
    const m04Gate = JSON.parse(evalJs(`JSON.stringify((() => {
      const route = window.__game.missions.getMission('M04').route;
      return { g1: route.steps[0].targets[0], g2: route.steps[1].targets[0], zone: route.steps[2].targets[0] };
    })())`));
    const mid = (g) => ({ x: (g.a.x + g.b.x) / 2, z: (g.a.z + g.b.z) / 2 });
    const resetTo = (p, yaw) => evalJs(`(() => { window.__game.car.reset(${p.x}, ${p.z}, ${yaw}); return true; })()`);
    const c1 = mid(m04Gate.g1), c2 = mid(m04Gate.g2);
    const n1 = m04Gate.g1.normal, n2 = m04Gate.g2.normal;

    // 未经旗门直接到岔口：路线不应推进
    resetTo(m04Gate.zone.center, 0);
    await sleep(300);
    const m04Direct = JSON.parse(evalJs(`JSON.stringify(window.__game.missions.getRouteState('M04'))`));
    if (m04Direct.completed || m04Direct.stepIndex !== 0) fail('M04 未经旗门直接到岔口不应推进路线: ' + JSON.stringify(m04Direct));

    // 第一道错位旗门
    resetTo({ x: c1.x - n1.x * 16, z: c1.z - n1.z * 16 }, 0);
    await sleep(300);
    resetTo({ x: c1.x + n1.x * 16, z: c1.z + n1.z * 16 }, 0);
    await sleep(300);
    let m04State = JSON.parse(evalJs(`JSON.stringify(window.__game.missions.getRouteState('M04'))`));
    if (m04State.stepIndex !== 1) fail('M04 过第一道旗门后应进入第二步: ' + JSON.stringify(m04State));

    // 第二道错位旗门（转向约 40°）
    resetTo({ x: c2.x - n2.x * 16, z: c2.z - n2.z * 16 }, 0);
    await sleep(300);
    resetTo({ x: c2.x + n2.x * 16, z: c2.z + n2.z * 16 }, 0);
    await sleep(300);
    m04State = JSON.parse(evalJs(`JSON.stringify(window.__game.missions.getRouteState('M04'))`));
    if (m04State.stepIndex !== 2) fail('M04 过第二道旗门后应进入岔口阶段: ' + JSON.stringify(m04State));

    // 岔口圈 → 停稳 → 按 F
    resetTo(m04Gate.zone.center, 0);
    await sleep(400);
    const m04AtJunction = JSON.parse(evalJs(`JSON.stringify({
      route: window.__game.missions.getRouteState('M04'),
      parking: window.__game.parking.getState().state,
      target: window.__game.parking.getState().target?.id || null,
    })`));
    if (!m04AtJunction.route?.completed) fail('M04 进入岔口 22 m 圈后路线应完成: ' + JSON.stringify(m04AtJunction));
    if (m04AtJunction.parking !== 'ready' || m04AtJunction.target !== 'M04') fail('M04 岔口停稳后应开放现场交互: ' + JSON.stringify(m04AtJunction));
    evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' })); true`);
    await sleep(200);
    evalJs(`window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyF' })); true`);
    let m04Status = '';
    for (let i = 0; i < 24; i++) {
      await sleep(250);
      m04Status = evalJs(`window.__game.missions.getStatus('M04')`);
      if (m04Status === 'completed') break;
    }
    if (m04Status !== 'completed') fail('M04 岔口指示板交互未完成: ' + m04Status);
    const m04Record = evalJs(`window.__game.menu.api.getMissionRecord('M04')?.body || ''`);
    if (!m04Record.includes('道班房')) fail('M04 完成记录未保留: ' + m04Record);
  }

  // M05（横切分支）与 M06（岩坡爬升）：同法用 car.reset 跨门走线，确认路线完成、停车 ready 并按 F 结算。
  {
    const defs = JSON.parse(evalJs(`JSON.stringify(['M05','M06'].map((id) => {
      const r = window.__game.missions.getMission(id).route;
      return { id, steps: r.steps.map((s) => s.targets.map((t) => ({ kind: t.kind, a: t.a, b: t.b, normal: t.normal, center: t.center, branch: t.branch }))) };
    }))`));
    for (const def of defs) {
      for (const targets of def.steps) {
        const t = targets[0];
        if (t.kind === 'gate') {
          const mx = (t.a.x + t.b.x) / 2, mz = (t.a.z + t.b.z) / 2, n = t.normal;
          evalJs(`(() => { window.__game.car.reset(${mx - n.x * 16}, ${mz - n.z * 16}, 0); return true; })()`);
          await sleep(280);
          evalJs(`(() => { window.__game.car.reset(${mx + n.x * 16}, ${mz + n.z * 16}, 0); return true; })()`);
          await sleep(280);
        } else {
          evalJs(`(() => { window.__game.car.reset(${t.center.x}, ${t.center.z}, 0); return true; })()`);
          await sleep(300);
        }
      }
      const st = JSON.parse(evalJs(`JSON.stringify({ route: window.__game.missions.getRouteState('${def.id}'), parking: window.__game.parking.getState().state, target: window.__game.parking.getState().target?.id || null })`));
      if (!st.route.completed) fail(def.id + ' 路线未完成: ' + JSON.stringify(st));
      if (st.parking !== 'ready' || st.target !== def.id) fail(def.id + ' 停稳后未开放现场交互: ' + JSON.stringify(st));
      if (def.id === 'M05' && st.route.branchId !== 'cross') fail('M05 应记录横切分支: ' + JSON.stringify(st));
      // 上一次结算的现场记录卡可能占用第一次 F：先关卡片，再按一次启动过程交互。
      evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' })); true`);
      await sleep(160);
      evalJs(`window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyF' })); true`);
      await sleep(160);
      evalJs(`window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' })); true`);
      await sleep(400);
      evalJs(`window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyF' })); true`);
      let status = '';
      for (let i = 0; i < 24; i++) { await sleep(250); status = evalJs(`window.__game.missions.getStatus('${def.id}')`); if (status === 'completed') break; }
      if (status !== 'completed') fail(def.id + ' 现场交互未完成: ' + status);
    }
    const m05Record = evalJs(`window.__game.menu.api.getMissionRecord('M05')?.body || ''`);
    if (!m05Record.includes('横切')) fail('M05 横切分支记录未保留: ' + m05Record);
  }

  // 渲染上下文丢失：必须锁存故障、停输入/自动保存/写入入口并显示纯 DOM 恢复层。
  const faultBefore = JSON.parse(evalJs(`JSON.stringify({
    mode: window.__game.slots.getDriveMode('pickup'),
    raw: localStorage.getItem('glamis-save-slot-1'),
    backup: localStorage.getItem('glamis-save-slot-1:b'),
  })`));
  const faultStarted = JSON.parse(evalJs(`(() => { const gl = window.__game.renderer.getContext(); const ext = gl.getExtension('WEBGL_lose_context'); if (!ext) return JSON.stringify({ skipped: true }); ext.loseContext(); return JSON.stringify({ skipped: false }); })()`));
  let fault = null;
  if (!faultStarted.skipped) {
    await sleep(500);
    evalJs(`(() => {
      const g = window.__game;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyX' }));
      g.toggleDriveMode();
      return true;
    })()`);
    await sleep(250);
    fault = JSON.parse(evalJs(`JSON.stringify({
      active: window.__game.renderFault,
      overlay: document.getElementById('render-fault')?.classList.contains('open'),
      aria: document.getElementById('render-fault')?.getAttribute('aria-hidden'),
      text: document.getElementById('render-fault-text')?.textContent || '',
      paused: window.__game.paused,
      autoSaver: window.__game.autoSaver.isRunning(),
      saveReason: window.__game.saveNow()?.reason || null,
      mode: window.__game.slots.getDriveMode('pickup'),
      raw: localStorage.getItem('glamis-save-slot-1'),
      backup: localStorage.getItem('glamis-save-slot-1:b'),
    })`));
    if (!fault.active || !fault.overlay || fault.aria !== 'false') fail('渲染故障未锁存或恢复层未显示: ' + JSON.stringify(fault));
    if (!fault.paused || fault.autoSaver || fault.saveReason !== 'save.renderFault') fail('渲染故障后仍可推进、自动保存或写入: ' + JSON.stringify(fault));
    const sameStorage = fault.raw === faultBefore.raw && fault.backup === faultBefore.backup;
    delete fault.raw; delete fault.backup;
    if (fault.mode !== faultBefore.mode || !sameStorage) fail('渲染故障后键盘/接口仍改变存档或四驱模式: ' + JSON.stringify({ modeBefore: faultBefore.mode, modeAfter: fault.mode, sameStorage }));
  }

  console.log('SMOKE PASS:', JSON.stringify({ title, map, nearMission, nearM02, m01, m02, cockpit, drove, driven, restored, fault }));
}

try {
  await main();
} catch (e) {
  console.error('SMOKE ERROR:', e?.stack || e);
  process.exitCode = 1;
} finally {
  try { ab(['close']); } catch { /* ignore */ }
  try { server.kill(); } catch { /* ignore */ }
}
