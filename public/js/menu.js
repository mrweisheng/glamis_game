// 暂停菜单（M / Esc）：继续、地图、任务/记录、车辆、存档槽、操作与重绑定、
// 画面/音频设置、脱困并回到最近稳定位置、帮助、退出到标题。
// 正常玩法不提供 Teleport 页与景点传送入口；调试传送只保留在主程序的调试钩子里。
// 所有控件支持鼠标与键盘焦点导航，滑块可按步进调整。
import { ACTIONS, loadBindings, resetBindings, assign, keyName, RESERVED_KEYS } from './controls.js';
import { fmt } from './text.js';
import { formatDistance } from './hud-ui.js';
import { setIcon } from './ui-icons.js';

const KEY = 'glamis-settings-v1';

export const DEFAULTS = {
  quality: 'high', renderer: 'webgl', renderScale: 1, shadows: 'high', particles: 1,
  weather: 'clear', tod: 16.8, night: false, wind: 1,
  autoTrans: true, wheelieControl: true, steerAssist: true, steerSens: 1, volume: 0.8, camMode: 0, cockpitFov: 78, radarCockpit: 'hud', liveMirrors: true, driverArms: false, invertLook: false,
  car: 'pro',
  gravity: 9.81, grip: 1, softness: 1, sandTex: 'all',
  bloom: 'auto', heatHaze: 'auto', colorGrade: 'auto', scenery: 'auto',
  // 单人离线正式玩法默认关闭本地演示车辆；它只是可选沙盒能力，不影响任务、探索、解锁与存档。
  aiCount: 0, aiSkill: 1,
  radar: true, radarRange: 600, labels: true, showHelp: false,
  // 界面与无障碍：缩放只作用于 HUD/菜单/地图侧栏，不影响 3D 画面
  uiScale: 100, hudOpacity: 100, reduceMotion: false,
};

export function loadSettings() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { s = {}; }
  // 旧版本遗留的多语言 / 联机字段：本项目只做单人离线中文，读取时直接丢弃。
  delete s.lang; delete s.sandboxOnline;
  // 旧默认值是面向 RTX 5090 的极高画质，8GB 级笔记本显卡长时间游玩可能压垮桌面合成器导致黑屏：
  // 一次性迁移到“高”（需要极高可在设置里手动再选）。
  if (s.qualityV !== 1) { if (!s.quality || s.quality === 'ultra') s.quality = 'high'; if (!s.shadows || s.shadows === 'ultra') s.shadows = 'high'; s.qualityV = 1; }
  // 帮助面板默认收起一次：新手看到的是紧凑提示，需要时再按 F1 展开，避免首屏被大面板遮住。
  if (s.helpV !== 1) { s.showHelp = false; s.helpV = 1; }
  // the photo sand texture went from a test patch to the whole map
  if (s.sandTexV !== 2) { s.sandTex = 'all'; s.sandTexV = 2; }
  // the new GLX pro rail: start everyone in it once
  if (s.proCarV !== 1) { s.car = 'pro'; s.proCarV = 1; }
  // Q / E used to switch to the manual gearbox for good: back to automatic once
  if (s.autoTransV !== 1) { s.autoTrans = true; s.autoTransV = 1; }
  // cockpit field of view: back to the wide 78 deg default
  if (s.cockpitFovV !== 3) { if (s.cockpitFov === undefined || [58, 68].includes(Number(s.cockpitFov))) s.cockpitFov = 78; s.cockpitFovV = 3; }
  // 单人正式模式：本地演示车辆默认关闭（一次性迁移，之后尊重玩家在沙盒区里的选择）
  if (s.aiV !== 1) { s.aiCount = 0; s.aiV = 1; }
  return { ...DEFAULTS, ...s };
}
export function saveSettings(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ } }

const fmtTod = (h) => {
  const tot = Math.round(h * 60), hh = Math.floor(tot / 60), mm = tot % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
};

// ---------- 操作与重绑定 ----------
const CONTROLS_ITEMS = [
  { key: 'autoTrans', label: '变速箱', type: 'choice', options: [[true, '自动挡'], [false, '手动挡（Q / E）']], hint: '自动挡下，Q / E 可临时换挡，几秒后自动恢复自动换挡' },
  { key: 'wheelieControl', label: '防翘头控制', type: 'choice', options: [[true, '开启'], [false, '关闭（放开玩）']], hint: '按键 V' },
  { key: 'steerAssist', label: '反打辅助', type: 'choice', options: [[true, '开启'], [false, '关闭']], hint: '按键 G' },
  { key: 'steerSens', label: '转向速度', type: 'range', min: 0.5, max: 1.8, step: 0.05, fmt: v => Math.round(v * 100) + '%' },
  { key: 'camMode', label: '视角', type: 'choice', options: [[0, '追尾'], [1, '远景'], [2, '座舱'], [3, '引擎盖'], [4, '侧面']], hint: '按键 C' },
  { key: 'cockpitFov', label: '座舱视野', type: 'range', min: 60, max: 90, step: 1, fmt: v => fmt('{v}°（横向 {h}°）', { v, h: Math.round(2 * Math.atan(Math.tan(v * Math.PI / 360) * 16 / 9) * 180 / Math.PI) }), hint: '座舱视角的纵向视角范围' },
  { key: 'invertLook', label: '反转上下视角', type: 'choice', options: [[false, '关闭'], [true, '开启']] },
  { type: 'keys', rows: [
    ['鼠标', '拖动鼠标环顾四周，滚轮缩放'], ['M 或 Esc', '打开此菜单'],
  ] },
  { type: 'bindings' },
];

// ---------- 画面 / 音频 / 可选沙盒 ----------
const SETTINGS_PAGE_ITEMS = [
  { type: 'section', label: '画面' },
  { key: 'quality', label: '画质预设', type: 'choice', options: [['ultra', '极高（仅 RTX 5090 级）'], ['high', '高'], ['low', '低']], hint: '默认“高”。极高预设对显存和 GPU 要求很高，RTX 4060 等笔记本显卡建议保持“高”或“低”，否则可能引起显卡驱动或桌面黑屏。切换后会重新加载游戏。', reload: true },
  { key: 'renderer', label: '渲染器', type: 'choice', options: [['webgl', 'WebGL 2'], ['webgpu', 'WebGPU（实验性）']], hint: 'WebGPU 需要较新的 Chrome 或 Edge；不可用时会自动回退到 WebGL 2。切换后会重新加载游戏。', reload: true },
  { key: 'renderScale', label: '渲染分辨率', type: 'range', min: 0.5, max: 2, step: 0.25, fmt: v => Math.round(v * 100) + '%', hint: '高于 100% 时启用超采样，画面更锐利。' },
  { key: 'shadows', label: '阴影', type: 'choice', options: [['off', '关闭'], ['low', '低'], ['high', '高'], ['ultra', '极高']] },
  { key: 'sandTex', label: '实拍沙地贴图', type: 'choice', options: [['off', '关闭'], ['patch', '起点测试区域'], ['all', '全图']], hint: 'Poly Haven 扫描的真实沙地贴图。低配电脑建议关闭。' },
  { key: 'liveMirrors', label: '实时后视镜（座舱）', type: 'choice', options: [[true, '开启'], [false, '关闭']], hint: '后视镜中的真实反射画面。座舱视角卡顿时可关闭。' },
  { key: 'driverArms', label: '车手手臂（座舱）', type: 'choice', options: [[true, '显示'], [false, '隐藏']], hint: '驾驶位视角中握着方向盘的手臂和手套。' },
  { key: 'scenery', label: '沙漠营地场景', type: 'choice', options: [['auto', '开启'], [false, '关闭']], hint: '在平原道班房与岩坡观景台附近显示房车、旗子和停放的沙地车' },
  { key: 'bloom', label: '泛光（辉光）', type: 'choice', options: [['auto', '自动'], [true, '开启'], [false, '关闭']], hint: '夜间灯条、旗杆灯和车灯会发光。自动：极高和高画质下开启' },
  { key: 'heatHaze', label: '热浪扭曲', type: 'choice', options: [['auto', '自动'], [true, '开启'], [false, '关闭']], hint: '正午高温下远处沙面会出现热浪扭曲' },
  { key: 'colorGrade', label: '色彩分级', type: 'choice', options: [['auto', '自动'], [true, '开启'], [false, '关闭']], hint: '更暖的光线、黄金时刻光晕与柔和暗角' },
  { key: 'particles', label: '沙尘粒子数量', type: 'range', min: 0.25, max: 2, step: 0.25, fmt: v => Math.round(v * 100) + '%' },
  { key: 'weather', label: '天气', type: 'choice', options: [['clear', '晴朗'], ['hazy', '薄雾'], ['cloudy', '局部多云'], ['overcast', '阴天'], ['windy', '大风'], ['sandstorm', '沙尘暴']] },
  { key: 'night', label: '夜间模式', type: 'choice', options: [[false, '关闭'], [true, '开启（月光，按 N 开灯条）']], hint: '按键 T 逐小时切换白天并进入夜晚' },
  { key: 'tod', label: '时间', type: 'range', min: 6.2, max: 19.4, step: 0.1, fmt: fmtTod, lazy: true },
  { key: 'wind', label: '风力', type: 'range', min: 0, max: 2, step: 0.05, fmt: v => Math.round(v * 100) + '%' },
  { type: 'section', label: '音频' },
  { key: 'volume', label: '音量', type: 'range', min: 0, max: 1, step: 0.05, fmt: v => Math.round(v * 100) + '%' },
  { type: 'section', label: '游戏' },
  { key: 'radar', label: '雷达', type: 'choice', options: [[true, '开启'], [false, '关闭']] },
  { key: 'radarCockpit', label: '座舱内的雷达', type: 'choice', options: [['hud', '屏幕角落'], ['dash', '仅仪表屏']], hint: '带仪表 GPS 屏的车型（GLX pro）也会始终在那里显示地图' },
  { key: 'radarRange', label: '雷达范围', type: 'choice', options: [[300, '300 米'], [600, '600 米'], [1200, '1.2 公里'], [2500, '2.5 公里']] },
  { key: 'labels', label: '名字标签', type: 'choice', options: [[true, '开启'], [false, '关闭']] },
  { key: 'showHelp', label: '帮助面板', type: 'choice', options: [[true, '开启'], [false, '关闭']] },
  { type: 'section', label: '界面与无障碍' },
  { key: 'uiScale', label: '界面缩放', type: 'choice', options: [[90, '90%'], [100, '100%'], [110, '110%'], [125, '125%']], hint: '缩放 HUD、菜单与地图侧栏的文字和控件；不影响 3D 画面与雷达内部分辨率。' },
  { key: 'hudOpacity', label: 'HUD 不透明度', type: 'choice', options: [[60, '60%'], [80, '80%'], [100, '100%']], hint: '调节速度、任务与雷达等常驻 HUD 的透明度；交互提示与现场记录不受影响。' },
  { key: 'reduceMotion', label: '减少动态效果', type: 'choice', options: [[false, '关闭'], [true, '开启']], hint: '关闭界面过渡动画、键帽呼吸、雷达扫描与目标脉冲。' },
  { type: 'section', label: '可选沙盒（不影响任务、探索与存档）' },
  { key: 'aiCount', label: '本地演示车辆', type: 'range', min: 0, max: 12, step: 1, fmt: v => String(v), hint: '可选沙盒：本地演示车辆默认关闭，不影响任务、探索、解锁与存档。' },
  { key: 'aiSkill', label: '本地演示驾驶风格', type: 'choice', options: [[0.75, '悠闲'], [1, '普通'], [1.3, '激进']] },
  { key: 'gravity', label: '重力', type: 'range', min: 1, max: 20, step: 0.01, fmt: v => `${v.toFixed(2)} m/s² · ${(v / 9.81).toFixed(2)} g`,
    presets: [[1.62, '月球'], [3.71, '火星'], [9.81, '地球'], [14.7, '1.5 g']], hint: '方向键可按 0.01 微调。' },
  { key: 'softness', label: '沙地松软度', type: 'range', min: 0.4, max: 2, step: 0.05, fmt: v => Math.round(v * 100) + '%', hint: '轮胎下陷的深度。' },
  { key: 'grip', label: '沙地抓地力', type: 'range', min: 0.5, max: 1.5, step: 0.01, fmt: v => Math.round(v * 100) + '%', hint: '数值越低越容易侧滑。' },
];

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

export class Menu {
  constructor(root, settings, onChange, api = {}) {
    this.root = root; this.s = settings; this.onChange = onChange; this.api = api;
    this.open = false;
    this.page = 'root';
    this.controls = new Map();
    this.bindings = loadBindings();   // read by the game every frame
    this.onBindings = null;           // called after a binding changes
    this.capture = null;
    this.focusIndex = 0;
    this._pending = null;
    this._dialog = null;
    this._recordId = null;
    this._fromTitle = false;
    this._status = '';
    addEventListener('keydown', (e) => this._onKey(e), true);
  }

  // ---------- 页面 ----------
  build() { this._render(); }

  _render() {
    const r = this.root;
    r.innerHTML = '';
    const panel = el('div', 'menu-panel ui-zoomable');
    const head = el('div', 'menu-head');
    head.append(el('div', 'menu-title', '格拉米斯'));
    head.append(el('div', 'menu-crumb', this.page === 'root' ? fmt('暂停菜单') : this._pageTitle(this.page)));
    // 根页只保留列表里的“继续”一个主操作；从标题进入子页时，右上角按钮回标题。
    if (this.page !== 'root') {
      const close = el('button', 'menu-close', this._fromTitle ? fmt('返回标题') : fmt('继续'));
      close.type = 'button';
      close.onclick = () => { this._sound('back'); this._closeDialog(true); this.toggle(false); };
      head.append(close);
    }
    panel.append(head);

    const page = el('div', 'menu-page show');
    page.append(this._dialog ? this._buildDialog() : this._buildPage(this.page));
    panel.append(page);
    r.append(panel);
    this.pageEl = page;
    this._collectFocus();
  }

  _pageTitle(page) {
    switch (page) {
      case 'missions': return fmt('任务/记录');
      case 'vehicles': return fmt('车辆');
      case 'saves': return fmt('存档槽');
      case 'controls': return fmt('操作与重绑定');
      case 'settings': return fmt('设置');
      case 'help': return fmt('帮助');
      default: return fmt('暂停菜单');
    }
  }

  _goto(page) {
    if (page === 'root' && this._fromTitle) { this.toggle(false); return; }
    this.page = page;
    this.focusIndex = 0;
    this._pending = null;
    this._dialog = null;
    this._recordId = null;
    this._render();
  }

  // 独立确认对话框：显示槽号、进度与最近保存时间，默认焦点落在“取消”，Esc 也先取消。
  _confirmDialog({ title, lines = [], confirmLabel = fmt('确认'), danger = false, onConfirm }) {
    this._dialog = { title, lines, confirmLabel, danger, onConfirm };
    this.focusIndex = 0;
    this._pending = null;
    this._render();
  }

  _closeDialog(silent = false) {
    if (!this._dialog) return false;
    this._dialog = null;
    this.focusIndex = 0;
    if (!silent) { this._sound('back'); this._render(); }
    return true;
  }

  _buildDialog() {
    const d = this._dialog;
    const box = el('div', 'menu-dialog');
    box.append(el('h3', 'menu-section', d.title));
    for (const line of d.lines) box.append(el('div', 'menu-note', line));
    const row = el('div', 'menu-actions');
    const ctl = el('div', 'menu-ctl');
    const cancel = el('button', 'menu-opt menu-dialog-cancel', fmt('取消'));
    cancel.type = 'button';
    cancel.onclick = () => this._closeDialog();
    const ok = el('button', 'menu-opt' + (d.danger ? ' menu-dialog-danger' : ''), d.confirmLabel);
    ok.type = 'button';
    ok.onclick = () => {
      const fn = d.onConfirm;
      this._dialog = null;
      this._sound('confirm');
      fn?.();
    };
    ctl.append(cancel, ok);
    row.append(ctl);
    box.append(row);
    box.append(el('div', 'menu-note', fmt('默认焦点在“取消”；确认后才会执行。')));
    return box;
  }

  // 从标题页或主程序直接打开指定菜单页
  openPage(page = 'root') {
    this._fromTitle = !!this.api?.isTitleOpen?.();
    this.toggle(true);
    if (page !== 'root') this._goto(page);
  }

  _buildPage(page) {
    const box = el('div');
    if (page === 'root') box.append(this._rootPage());
    else if (page === 'missions') box.append(this._missionsPage());
    else if (page === 'vehicles') box.append(this._vehiclesPage());
    else if (page === 'saves') box.append(this._savesPage());
    else if (page === 'controls') { for (const it of CONTROLS_ITEMS) box.append(this.item(it)); }
    else if (page === 'settings') { for (const it of SETTINGS_PAGE_ITEMS) box.append(this.item(it)); }
    else if (page === 'help') box.append(this._helpPage());
    if (page !== 'root') {
      const back = el('button', 'menu-opt', this._fromTitle ? fmt('返回标题') : fmt('返回'));
      back.type = 'button';
      back.onclick = () => this._goto('root');
      const row = el('div', 'menu-actions');
      const ctl = el('div', 'menu-ctl');
      ctl.append(back);
      row.append(ctl);
      box.append(row);
    }
    box.append(el('div', 'menu-note', fmt('方向键移动焦点；左右调整滑块；确认键选择；返回键返回上一级。')));
    return box;
  }

  _listButton(label, sub, onClick, opts = {}) {
    const b = el('button', 'menu-opt' + (opts.cls ? ' ' + opts.cls : ''));
    b.type = 'button';
    if (opts.icon) {
      const ico = el('span', 'menu-ico');
      setIcon(ico, opts.icon, 18);
      b.append(ico);
    }
    const txt = el('span', 'menu-btn-text');
    txt.append(el('strong', '', label));
    if (sub) txt.append(el('small', '', sub));
    b.append(txt);
    if (opts.disabled) b.disabled = true;
    b.onclick = () => onClick(b);
    return b;
  }

  _rootPage() {
    const list = el('div', 'menu-list menu-root');
    const api = this.api;
    const add = (label, sub, icon, fn, opts = {}) => list.append(this._listButton(label, sub, fn, { ...opts, icon }));

    add(fmt('继续'), null, 'play', () => this.toggle(false), { cls: 'menu-tile-primary menu-tile-wide' });
    add(fmt('地图'), fmt('地图打开时世界已暂停'), 'map', () => { this.toggle(false); api.openMap?.(); });
    add(fmt('任务/记录'), null, 'tasks', () => this._goto('missions'));
    add(fmt('车辆'), null, 'car', () => this._goto('vehicles'));
    add(fmt('存档槽'), null, 'archive', () => this._goto('saves'));
    add(fmt('操作与重绑定'), null, 'keyboard', () => this._goto('controls'));
    add(fmt('设置'), null, 'sliders', () => this._goto('settings'));
    add(fmt('脱困并回到最近稳定位置'), fmt('回到最近稳定位置？不会点亮新区域。'), 'recover', (b) => this._confirm(b, fmt('确认'), () => { api.recover?.(); this.toggle(false); }));
    add(fmt('帮助'), null, 'book', () => this._goto('help'));
    add(fmt('退出到标题'), null, 'exit', (b) => this._confirm(b, fmt('确认'), () => { api.quitToTitle?.(); }), { cls: 'menu-tile-wide' });
    return list;
  }

  _missionsPage() {
    const box = el('div');
    const missions = this.api.getMissions?.() || [];
    const trackedM = missions.find((m) => m.tracked);
    box.append(el('div', 'menu-summary', trackedM
      ? `${fmt('当前追踪：{title}', { title: trackedM.title })}${Number.isFinite(trackedM.distanceM) ? ` · ${formatDistance(trackedM.distanceM)}` : ''}`
      : fmt('未选择追踪任务')));
    const groups = [
      ['主线', missions.filter((m) => m.type === 'main' && m.status !== 'completed')],
      ['可选', missions.filter((m) => m.type === 'optional' && m.status !== 'completed')],
      ['已完成', missions.filter((m) => m.status === 'completed')],
    ];
    for (const [title, items] of groups) {
      box.append(el('div', 'menu-section', title));
      if (!items.length) {
        box.append(el('div', 'menu-note', title === '已完成' ? fmt('还没有已完成的任务') : fmt('尚未发现新的可选任务')));
        continue;
      }
      const list = el('div', 'menu-list');
      for (const m of items) {
        const done = m.status === 'completed';
        const expanded = done && this._recordId === m.id;
        // 单张任务卡：标题 + 状态徽标 + 目标句 + 地标/距离（或记录提示），层级比拆成多行说明更清楚
        const b = el('button', 'menu-opt menu-mission');
        b.type = 'button';
        const head = el('div', 'mission-head');
        head.append(el('strong', '', m.title));
        const badge = done ? fmt('已完成') : (m.tracked ? fmt('当前追踪') : fmt('可追踪'));
        head.append(el('span', 'mission-badge' + (done ? ' done' : m.tracked ? ' tracked' : ''), badge));
        b.append(head);
        if (m.objective) b.append(el('small', 'mission-obj', m.objective));
        const meta = [];
        if (done) meta.push(expanded ? fmt('点按收起记录') : fmt('查看现场记录'));
        else {
          if (m.landmark) meta.push(fmt('地标：{name}', { name: m.landmark }));
          if (Number.isFinite(m.distanceM)) meta.push(formatDistance(m.distanceM));
        }
        if (meta.length) b.append(el('small', 'mission-meta', meta.join(' · ')));
        b.onclick = () => {
          if (done) { this._recordId = this._recordId === m.id ? null : m.id; this._sound('confirm'); this._render(); return; }
          if (m.tracked) this.api.untrackMission?.(m.id); else this.api.trackMission?.(m.id);
          this._sound('confirm');
          this._render();
        };
        if (m.tracked || expanded) b.classList.add('on');
        list.append(b);
        if (expanded) {
          const rec = this.api.getMissionRecord?.(m.id);
          const recBox = el('div', 'menu-record');
          recBox.append(el('strong', '', fmt('现场记录')));
          recBox.append(el('div', '', rec?.body || m.objective || fmt('既有记录')));
          if (rec?.completedAt) recBox.append(el('small', '', fmt('完成时间：{time}', { time: formatTimestamp(rec.completedAt) })));
          recBox.append(el('small', '', fmt('只读现场记录；不可重新接取。')));
          list.append(recBox);
        }
      }
      box.append(list);
    }
    return box;
  }

  _vehiclesPage() {
    const box = el('div');
    const vehicles = this.api.getVehicles?.() || [];
    box.append(el('div', 'menu-section', fmt('车辆')));
    const list = el('div', 'menu-list');
    for (const v of vehicles) {
      const sub = v.current
        ? fmt('当前车辆')
        : (v.unlocked ? fmt('切换车辆') : fmt('完成北杆通电解锁皮卡'));
      const b = this._listButton(v.name, sub, () => { this.api.switchVehicle?.(v.id); this._render(); }, { disabled: v.current || !v.unlocked });
      if (v.current) b.classList.add('on');
      list.append(b);
      if (v.desc) list.append(el('div', 'menu-note', v.desc));
      if (v.spec) list.append(el('div', 'menu-note', v.spec));
      if (v.driveMode) list.append(el('div', 'menu-note', v.driveMode === '4L' ? '低速四驱 4L' : '高速四驱 4H'));
      if (!v.unlocked) list.append(el('div', 'menu-note', fmt('完成北杆通电解锁')));
    }
    box.append(list);

    const skins = this.api.getSkins?.() || [];
    if (skins.length) {
      box.append(el('div', 'menu-section', fmt('沙地车涂装')));
      box.append(el('div', 'menu-note', fmt('只改变外观，不改变物理规格')));
      const row = el('div', 'menu-actions');
      const ctl = el('div', 'menu-ctl');
      for (const skin of skins) {
        const b = el('button', 'menu-opt', skin.label);
        b.type = 'button';
        if (skin.current) b.classList.add('on');
        b.onclick = () => { this.api.setSkin?.(skin.id); this._render(); };
        ctl.append(b);
      }
      row.append(ctl);
      box.append(row);
    }
    return box;
  }

  _slotSummaryLines(s) {
    const lines = [fmt('存档 {n}{current}', { n: s.slot, current: s.slot === this.api.getActiveSlot?.() ? fmt('（当前）') : '' })];
    if (s.ok && s.summary) {
      lines.push(fmt('主线 {done}/{total} · 皮卡：{status} · 当前车辆：{vehicle}', {
        done: s.summary.mainCompleted, total: s.summary.mainTotal,
        status: s.summary.pickupUnlocked ? fmt('已解锁') : fmt('未解锁'),
        vehicle: s.summary.currentVehicle === 'pickup' ? fmt('四驱越野皮卡') : fmt('沙地车'),
      }));
      lines.push(fmt('游玩时间：{time} · 最后保存：{time2}', {
        time: formatPlayTime(s.summary.playTimeSec), time2: formatTimestamp(s.summary.savedAt),
      }));
    } else if (s.empty) lines.push(fmt('空存档'));
    else lines.push(s.reason === 'save.incompatible' ? fmt('存档版本较新，已安全暂停保存') : fmt('存档无法读取，已安全暂停保存'));
    return lines;
  }

  _savesPage() {
    const box = el('div');
    const slots = this.api.getSaveSlots?.() || [];
    const active = this.api.getActiveSlot?.() ?? null;
    const status = this.api.getSaveStatus?.() || {};
    if (status.lastSaveAt) box.append(el('div', 'menu-note', fmt('当前会话最近成功保存：{time}', { time: formatTimestamp(status.lastSaveAt) })));
    if (status.readOnly) box.append(el('div', 'menu-note', fmt('当前会话为只读：{reason}。请重新载入游戏后再保存。', { reason: status.readOnlyReason || fmt('其他窗口修改了存档') })));
    if (slots.length === 0) {
      box.append(el('div', 'menu-note', fmt('没有可用存档槽')));
      return box;
    }
    for (const s of slots) {
      const row = el('div', 'menu-slot');
      const info = el('div', 'menu-slot-info');
      info.append(el('strong', '', fmt('存档 {n}', { n: s.slot }) + (s.slot === active ? ` · ${fmt('当前')}` : '')));
      if (s.ok && s.summary) {
        info.append(el('small', '', fmt('主线 {done}/{total}', { done: s.summary.mainCompleted, total: s.summary.mainTotal })));
        info.append(el('small', '', fmt('皮卡：{status}', { status: s.summary.pickupUnlocked ? fmt('已解锁') : fmt('未解锁') })));
        info.append(el('small', '', fmt('当前车辆：{vehicle}', { vehicle: s.summary.currentVehicle === 'pickup' ? fmt('四驱越野皮卡') : fmt('沙地车') })));
        info.append(el('small', '', fmt('游玩时间：{time}', { time: formatPlayTime(s.summary.playTimeSec) })));
        info.append(el('small', '', fmt('最后保存：{time}', { time: formatTimestamp(s.summary.savedAt) })));
        if (s.summary.recovered) info.append(el('small', '', fmt('已从备用副本恢复')));
      } else if (s.empty) {
        info.append(el('small', '', fmt('空存档')));
      } else {
        info.append(el('small', '', s.reason === 'save.incompatible' ? '存档版本较新，已安全返回主菜单' : '存档无法读取，已安全返回主菜单'));
      }
      row.append(info);

      const ctl = el('div', 'menu-ctl');
      const newBtn = el('button', 'menu-opt', fmt('新建游戏'));
      newBtn.type = 'button';
      newBtn.onclick = () => {
        if (s.ok && !s.empty) {
          this._confirmDialog({
            title: fmt('覆盖存档 {n} 并新建游戏？', { n: s.slot }),
            lines: [
              ...this._slotSummaryLines(s),
              s.slot === active ? fmt('此存档正在使用；确认后将重新载入游戏。') : fmt('确认后将切换到该存档并重新载入游戏。'),
              fmt('新进度写入成功前，旧存档仍保留为备用副本。'),
            ],
            confirmLabel: fmt('确认新建'),
            danger: true,
            onConfirm: () => { this.api.newGame?.(s.slot); },
          });
        } else {
          this.api.newGame?.(s.slot);
        }
      };
      const loadBtn = el('button', 'menu-opt', fmt('读取'));
      loadBtn.type = 'button';
      loadBtn.disabled = !(s.ok && !s.empty);
      loadBtn.onclick = () => { this.api.loadSlot?.(s.slot); };
      const resetBtn = el('button', 'menu-opt', fmt('重置'));
      resetBtn.type = 'button';
      resetBtn.disabled = s.empty;
      resetBtn.onclick = () => {
        this._confirmDialog({
          title: fmt('重置存档 {n}？', { n: s.slot }),
          lines: [
            ...this._slotSummaryLines(s),
            fmt('重置会清空此存档的全部任务、探索与车辆进度，且无法恢复。'),
            s.slot === active ? fmt('此存档正在使用；确认后将返回标题页。') : fmt('其他存档不受影响。'),
          ],
          confirmLabel: fmt('确认重置'),
          danger: true,
          onConfirm: () => { this.api.resetSlot?.(s.slot); },
        });
      };
      // 本地备份导出：只导出规范化后的存档 JSON，不上传任何位置。
      const exportBtn = el('button', 'menu-opt', fmt('导出备份'));
      exportBtn.type = 'button';
      exportBtn.disabled = !(s.ok && !s.empty);
      exportBtn.onclick = () => {
        const text = this.api.exportSlot?.(s.slot);
        if (!text) { this._sound('back'); return; }
        try {
          const blob = new Blob([text], { type: 'application/json' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = `glamis-save-slot-${s.slot}-${new Date().toISOString().slice(0, 10)}.json`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(a.href), 1000);
          this._sound('confirm');
        } catch { /* 浏览器不支持下载时忽略 */ }
      };
      // 本地备份导入：先解析预览（槽号、进度、保存时间），确认后才写入。
      const importInput = document.createElement('input');
      importInput.type = 'file';
      importInput.accept = '.json,application/json';
      importInput.style.display = 'none';
      importInput.onchange = async () => {
        const file = importInput.files?.[0];
        importInput.value = '';
        if (!file) return;
        let text = '';
        try { text = await file.text(); } catch { text = ''; }
        const preview = this.api.previewImportText?.(text);
        if (!preview?.ok) {
          this._confirmDialog({
            title: fmt('无法导入此文件'),
            lines: [fmt('文件不是有效的格拉米斯存档，或使用了更新版本，未写入任何槽位。')],
            confirmLabel: fmt('知道了'),
            onConfirm: () => {},
          });
          return;
        }
        const sm = preview.summary;
        this._confirmDialog({
          title: fmt('导入到存档 {n}？', { n: s.slot }),
          lines: [
            ...this._slotSummaryLines(s),
            fmt('待导入备份：主线 {done}/{total} · 车辆：{vehicle} · 游玩 {time} · 保存于 {savedAt}', {
              done: sm.mainCompleted, total: sm.mainTotal,
              vehicle: sm.currentVehicle === 'pickup' ? fmt('四驱越野皮卡') : fmt('沙地车'),
              time: formatPlayTime(sm.playTimeSec), savedAt: formatTimestamp(sm.savedAt),
            }),
            ...(preview.warnings?.length ? [fmt('备份中有 {n} 处无效字段，已按兼容规则清理。', { n: preview.warnings.length })] : []),
            fmt('导入会替换该槽位；写入成功前旧存档仍保留为备用副本。'),
          ],
          confirmLabel: fmt('确认导入'),
          danger: true,
          onConfirm: () => { this.api.importSlotText?.(s.slot, text); this._render(); },
        });
      };
      const importBtn = el('button', 'menu-opt', fmt('导入备份'));
      importBtn.type = 'button';
      importBtn.onclick = () => importInput.click();
      row.append(importInput);
      if (s.ok && !s.empty) ctl.append(loadBtn, exportBtn, importBtn, newBtn, resetBtn);
      else ctl.append(newBtn, importBtn, loadBtn, resetBtn, exportBtn);
      row.append(ctl);
      box.append(row);
    }
    box.append(el('div', 'menu-note', fmt('存档保存在当前浏览器的本地存储中，按协议、主机与端口隔离；请固定使用同一启动地址。')));
    return box;
  }

  _helpPage() {
    const box = el('div');
    const rows = this.api.getHelpRows?.() || [];
    const keys = el('div', 'menu-keys');
    for (const [k, text] of rows) {
      const row = el('div', 'menu-keyrow');
      row.append(el('b', '', k), el('span', '', text));
      keys.append(row);
    }
    box.append(keys);
    box.append(el('div', 'menu-note', fmt('暂停菜单：地图、任务、车辆、存档、操作、设置')));
    return box;
  }

  // ---------- 设置项 ----------
  item(it) {
    if (it.type === 'section') return el('div', 'menu-section', it.label);
    if (it.type === 'actions') {
      const box = el('div', 'menu-actions');
      if (it.label) box.append(el('div', 'menu-label', it.label));
      const grid = el('div', 'menu-ctl');
      for (const [id, text] of it.list) {
        const b = el('button', 'menu-opt', text);
        b.type = 'button';
        b.onclick = () => this.api.onAction?.(it.key, id);
        grid.append(b);
      }
      box.append(grid);
      if (it.hint) box.append(el('small', '', it.hint));
      return box;
    }
    if (it.type === 'bindings') return this.bindingsTable();
    if (it.type === 'keys') {
      const box = el('div', 'menu-keys');
      for (const [k, d] of it.rows) {
        const row = el('div', 'menu-keyrow');
        row.append(el('b', '', k), el('span', '', d));
        box.append(row);
      }
      return box;
    }
    const row = el('div', 'menu-row');
    const lab = el('div', 'menu-label', it.label);
    if (it.hint) lab.append(el('small', '', it.hint));
    row.append(lab);
    const ctl = el('div', 'menu-ctl');
    if (it.type === 'choice') {
      const btns = it.options.map(([v, text]) => {
        const b = el('button', 'menu-opt', text);
        b.type = 'button';
        b.onclick = () => this.set(it, v);
        ctl.append(b);
        return [v, b];
      });
      this.controls.set(it.key, () => btns.forEach(([v, b]) => b.classList.toggle('on', v === this.s[it.key])));
    } else if (it.type === 'range') {
      const inp = document.createElement('input');
      Object.assign(inp, { type: 'range', min: it.min, max: it.max, step: it.step });
      const val = el('span', 'menu-val');
      inp.oninput = () => { val.textContent = it.fmt(+inp.value); if (!it.lazy) this.set(it, +inp.value); };
      inp.onchange = () => this.set(it, +inp.value);
      ctl.append(inp, val);
      const pbtns = (it.presets || []).map(([v, text]) => {
        const b = el('button', 'menu-opt', text);
        b.type = 'button';
        b.onclick = () => this.set(it, v);
        return [v, b];
      });
      if (pbtns.length) {
        const pr = el('div', 'menu-presets');
        for (const [, b] of pbtns) pr.append(b);
        ctl.append(pr);
      }
      this.controls.set(it.key, () => {
        inp.value = this.s[it.key]; val.textContent = it.fmt(this.s[it.key]);
        pbtns.forEach(([v, b]) => b.classList.toggle('on', Math.abs(v - this.s[it.key]) < 1e-6));
      });
    }
    row.append(ctl);
    this.controls.get(it.key)?.();
    return row;
  }

  // ---------- 按键重绑定 ----------
  bindingsTable() {
    const box = el('div', 'menu-binds');
    box.append(el('div', 'menu-bindnote', '先点击一个方框，再按下想绑定的按键。Backspace 清除，Esc 取消。M 和 Esc 始终保留用于打开菜单。'));
    const table = el('div', 'menu-bindgrid');
    this.bindBtns = [];
    for (const h of ['动作', '按键', '备用按键']) table.append(el('div', 'menu-bindhead', h));
    let group = null;
    for (const a of ACTIONS) {
      if (a.group !== group) { group = a.group; table.append(el('div', 'menu-bindgroup', group)); }
      table.append(el('div', 'menu-bindlabel', a.label));
      for (const slot of [0, 1]) {
        const b = el('button', 'menu-bind');
        b.type = 'button';
        b.onclick = () => this._startCapture(a.id, slot, b);
        table.append(b);
        this.bindBtns.push({ id: a.id, slot, b });
      }
    }
    const foot = el('div', 'menu-ctl');
    const reset = el('button', 'menu-opt', '恢复默认按键');
    reset.type = 'button';
    reset.onclick = () => { this._stopCapture(); resetBindings(this.bindings); this._refreshBinds(); this.status.textContent = fmt('已恢复默认按键。'); this.onBindings?.(); };
    this.status = el('small', 'menu-bindstatus', this._status);
    foot.append(reset, this.status);
    box.append(table, foot);
    this._refreshBinds();
    return box;
  }

  _refreshBinds() {
    if (!this.bindBtns) return;
    for (const { id, slot, b } of this.bindBtns) {
      const code = this.bindings[id].keys[slot];
      b.textContent = keyName(code);
      b.classList.toggle('empty', !code);
      b.classList.remove('wait');
    }
  }

  _startCapture(id, slot, btn) {
    this._stopCapture();
    this.capture = { id, slot, btn };
    btn.classList.add('wait');
    btn.textContent = fmt('请按键…');
    if (this.status) this.status.textContent = '';
  }

  _stopCapture() { if (this.capture) { this.capture = null; this._refreshBinds(); } }

  _finish(code) {
    if (!this.capture) return;
    const { id, slot, btn } = this.capture;
    const result = assign(this.bindings, id, slot, code);
    const label = (x) => ACTIONS.find(a => a.id === x)?.label;
    if (!result.ok) {
      const other = label(result.conflict) || result.conflict || fmt('其他动作');
      this._status = fmt('{name} 是“{other}”的最后按键；请先给它绑定备用键，或按 Esc 取消。', { name: code ? keyName(code) : '-', other });
      if (this.status) this.status.textContent = this._status;
      if (btn) btn.textContent = fmt('请按键…');
      return;
    }
    this.capture = null;
    this._refreshBinds();
    const name = code ? keyName(code) : null;
    if (!code) this._status = fmt('已清除。');
    else if (result.moved && result.swapped) this._status = fmt('已为“{action}”绑定 {name}，并将 {other} 的原按键交换到它的空位。', { name, action: label(id), other: label(result.moved) });
    else if (result.moved) this._status = fmt('{name} 已从“{other}”移至“{action}”。', { name, action: label(id), other: label(result.moved) });
    else this._status = fmt('已为“{action}”绑定 {name}。', { name, action: label(id) });
    if (this.status) this.status.textContent = this._status;
    this.onBindings?.();
  }

  _captureKey(e) {
    const c = this.capture;
    if (!c || !this.open) return false;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.code === 'Escape') { this._stopCapture(); if (this.status) this.status.textContent = fmt('已取消。'); return true; }
    if (e.code === 'Backspace' || e.code === 'Delete') { this._finish(null); return true; }
    if (RESERVED_KEYS.includes(e.code)) { if (this.status) this.status.textContent = fmt('M 和 Esc 已保留用于打开菜单，请选择其他按键。'); return true; }
    this._finish(e.code);
    return true;
  }

  // ---------- 焦点导航 ----------
  // 界面提示音由主程序提供（audio-sfx.js 的 ui.*）；没有接线时静默。
  _sound(kind) { this.api?.onSound?.(kind); }

  _collectFocus() {
    this.focusables = [...(this.pageEl?.querySelectorAll('button:not([disabled]), input[type=range]') || [])];
    this.focusables.forEach((b) => b.classList.add('menu-focus'));
    if (this.focusIndex >= this.focusables.length) this.focusIndex = 0;
    this._applyFocus();
  }

  _applyFocus() {
    if (!this.focusables) return;
    this.focusables.forEach((b, i) => b.classList.toggle('focus', i === this.focusIndex));
    const target = this.focusables[this.focusIndex];
    if (target && typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'nearest' });
  }

  _move(delta) {
    if (!this.focusables?.length) return;
    this._clearPending();
    let idx = this.focusIndex;
    for (let i = 0; i < this.focusables.length; i++) {
      idx = (idx + delta + this.focusables.length) % this.focusables.length;
      if (!this.focusables[idx].disabled) break;
    }
    this.focusIndex = idx;
    this._applyFocus();
    this._sound('move');
  }

  _adjust(dir) {
    const target = this.focusables?.[this.focusIndex];
    if (!target) return false;
    if (target.tagName === 'INPUT' && target.type === 'range') {
      const step = Number(target.step) || 1;
      const min = Number(target.min), max = Number(target.max);
      const next = Math.min(max, Math.max(min, Number(target.value) + dir * step));
      target.value = String(next);
      target.dispatchEvent(new Event('input', { bubbles: true }));
      target.dispatchEvent(new Event('change', { bubbles: true }));
      this._sound('step');
      return true;
    }
    return false;
  }

  _activate() {
    const target = this.focusables?.[this.focusIndex];
    if (target && !target.disabled && target.tagName === 'BUTTON') { this._sound('confirm'); target.click(); }
  }

  _back() {
    if (this._dialog) { this._closeDialog(); return; }
    this._sound('back');
    if (this.page === 'root') { this.toggle(false); return; }
    this._goto('root');
  }

  _clearPending() {
    if (!this._pending) return;
    const { btn, label } = this._pending;
    if (btn.isConnected) btn.querySelector('strong')?.replaceChildren(document.createTextNode(label));
    this._pending = null;
  }

  // 需要明确确认的操作：第一次按下变成确认文案，第二次才执行；移动焦点即取消。
  _confirm(btn, confirmLabel, action) {
    if (this._pending && this._pending.btn === btn) {
      this._pending = null;
      action();
      return;
    }
    this._clearPending();
    const label = btn.querySelector('strong')?.textContent || btn.textContent;
    const strong = btn.querySelector('strong');
    if (strong) strong.textContent = confirmLabel; else btn.textContent = confirmLabel;
    this._pending = { btn, label };
  }

  _onKey(e) {
    if (!this.open) return;
    if (this._captureKey(e)) return;
    const code = e.code;
    let handled = true;
    if (code === 'ArrowUp') this._move(-1);
    else if (code === 'ArrowDown') this._move(1);
    else if (code === 'Tab') this._move(e.shiftKey ? -1 : 1);
    else if (code === 'ArrowLeft') { if (!this._adjust(-1)) this._move(-1); }
    else if (code === 'ArrowRight') { if (!this._adjust(1)) this._move(1); }
    else if (code === 'Enter' || code === 'Space') this._activate();
    else if (code === 'Escape' || code === 'Backspace' || code === 'KeyM') this._back();
    else handled = false;
    if (handled) { e.preventDefault(); e.stopImmediatePropagation(); }
  }

  set(it, v) {
    if (this.s[it.key] === v) return;
    this.s[it.key] = v;
    saveSettings(this.s);
    this.refresh(it.key);
    this.onChange(it.key, v, it);
  }

  // external change (hotkey) -> keep the menu in sync
  refresh(key) {
    if (key) this.controls.get(key)?.();
    else for (const f of this.controls.values()) f();
  }

  toggle(force) {
    const next = force ?? !this.open;
    if (next === this.open) return this.open;
    this.open = next;
    if (!this.open) { this._fromTitle = false; this._stopCapture(); this._clearPending(); this._dialog = null; }
    this.root.classList.toggle('open', this.open);
    if (this.open) {
      this.page = 'root';
      this.focusIndex = 0;
      this._recordId = null;
      this._render();
    }
    return this.open;
  }
}

export function formatPlayTime(seconds) {
  const s = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return `${h}:${String(m).padStart(2, '0')}`;
}

export function formatTimestamp(ms) {
  if (!Number.isFinite(ms)) return '-';
  try { return new Date(ms).toLocaleString('zh-CN', { hour12: false }); } catch { return String(ms); }
}
