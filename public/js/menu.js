// 暂停菜单（M / Esc / 手柄 Start）：继续、地图、任务/记录、车辆、存档槽、操作与重绑定、
// 画面/音频设置、脱困并回到最近稳定位置、帮助、退出到标题。
// 正常玩法不提供 Teleport 页与景点传送入口；调试传送只保留在主程序的调试钩子里。
// 所有控件支持鼠标、键盘与手柄焦点导航，滑块可按步进调整。
import { ACTIONS, loadBindings, resetBindings, assign, keyName, padName, padPressed, RESERVED_KEYS } from './controls.js';
import { tr, t as T, getLang, isZh } from './i18n.js';

const KEY = 'glamis-settings-v1';

export const DEFAULTS = {
  lang: 'zh',
  quality: 'ultra', renderer: 'webgl', renderScale: 1, shadows: 'ultra', particles: 1,
  weather: 'clear', tod: 16.8, night: false, wind: 1,
  autoTrans: true, wheelieControl: true, steerAssist: true, steerSens: 1, volume: 0.8, camMode: 0, cockpitFov: 78, radarCockpit: 'hud', liveMirrors: true, driverArms: false, invertLook: false,
  car: 'pro',
  gravity: 9.81, grip: 1, softness: 1, sandTex: 'all',
  bloom: 'auto', heatHaze: 'auto', colorGrade: 'auto', scenery: 'auto',
  // 单人正式模式默认关闭 AI 车与联机；两者只作为可选沙盒能力保留。
  aiCount: 0, aiSkill: 1, sandboxOnline: false,
  radar: true, radarRange: 600, labels: true, showHelp: true,
};

// 联机沙盒开启时才会同步给其他玩家的世界设置；单人离线模式下不产生任何依赖。
export const GLOBAL_KEYS = ['weather', 'tod', 'night', 'wind', 'gravity', 'grip', 'softness', 'wheelieControl', 'steerAssist', 'aiCount', 'aiSkill'];

export function loadSettings() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { s = {}; }
  // the photo sand texture went from a test patch to the whole map
  if (s.sandTexV !== 2) { s.sandTex = 'all'; s.sandTexV = 2; }
  // the new GLX pro rail: start everyone in it once
  if (s.proCarV !== 1) { s.car = 'pro'; s.proCarV = 1; }
  // Q / E used to switch to the manual gearbox for good: back to automatic once
  if (s.autoTransV !== 1) { s.autoTrans = true; s.autoTransV = 1; }
  // cockpit field of view: back to the wide 78 deg default
  if (s.cockpitFovV !== 3) { if (s.cockpitFov === undefined || [58, 68].includes(Number(s.cockpitFov))) s.cockpitFov = 78; s.cockpitFovV = 3; }
  // 单人正式模式：AI 车默认关闭（一次性迁移，之后尊重玩家在沙盒区里的选择）
  if (s.aiV !== 1) { s.aiCount = 0; s.aiV = 1; }
  return { ...DEFAULTS, ...s, lang: getLang() };
}
export function saveSettings(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ } }

const fmtTod = (h) => {
  const tot = Math.round(h * 60), hh = Math.floor(tot / 60), mm = tot % 60;
  if (isZh()) return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  const ap = hh >= 12 ? 'PM' : 'AM';
  return `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${ap}`;
};

// ---------- 操作与重绑定 ----------
const CONTROLS_ITEMS = [
  { key: 'autoTrans', label: 'Gearbox', type: 'choice', options: [[true, 'Automatic'], [false, 'Manual (Q / E)']], hint: 'In automatic, Q / E shift for a few seconds, then it goes back to automatic' },
  { key: 'wheelieControl', label: 'Wheelie control', type: 'choice', options: [[true, 'On'], [false, 'Off (full send)']], hint: 'Key V' },
  { key: 'steerAssist', label: 'Countersteer assist', type: 'choice', options: [[true, 'On'], [false, 'Off']], hint: 'Key G' },
  { key: 'steerSens', label: 'Steering speed', type: 'range', min: 0.5, max: 1.8, step: 0.05, fmt: v => Math.round(v * 100) + '%' },
  { key: 'camMode', label: 'Camera', type: 'choice', options: [[0, 'Chase'], [1, 'Far'], [2, 'Cockpit'], [3, 'Hood'], [4, 'Side']], hint: 'Key C' },
  { key: 'cockpitFov', label: 'Cockpit field of view', type: 'range', min: 60, max: 90, step: 1, fmt: v => T('set.cockpitFov.fmt', { v, h: Math.round(2 * Math.atan(Math.tan(v * Math.PI / 360) * 16 / 9) * 180 / Math.PI) }), hint: 'Vertical angle of the cockpit camera' },
  { key: 'invertLook', label: 'Invert look up/down', type: 'choice', options: [[false, 'Off'], [true, 'On']] },
  { type: 'keys', rows: [
    ['Mouse', 'Drag to look around, scroll to zoom'], ['M or Esc', 'This menu (controller: Start)'],
    ['Controller', 'Right stick looks around. Change any key or button below.'],
  ] },
  { type: 'bindings' },
];

// ---------- 画面 / 音频 / 沙盒 ----------
const SETTINGS_PAGE_ITEMS = [
  { type: 'section', label: 'settings.video' },
  { key: 'quality', label: 'Graphics preset', type: 'choice', options: [['ultra', 'Ultra (RTX 5090)'], ['high', 'High'], ['low', 'Low']], hint: 'Terrain detail and tire-track resolution. Reloads the game.', reload: true },
  { key: 'renderer', label: 'Renderer', type: 'choice', options: [['webgl', 'WebGL 2'], ['webgpu', 'WebGPU (experimental)']], hint: 'WebGPU needs a recent Chrome or Edge; falls back to WebGL 2 by itself. Reloads the game.', reload: true },
  { key: 'renderScale', label: 'Render resolution', type: 'range', min: 0.5, max: 2, step: 0.25, fmt: v => Math.round(v * 100) + '%', hint: 'Above 100% supersamples for the sharpest image.' },
  { key: 'shadows', label: 'Shadows', type: 'choice', options: [['off', 'Off'], ['low', 'Low'], ['high', 'High'], ['ultra', 'Ultra']] },
  { key: 'sandTex', label: 'Photo sand textures', type: 'choice', options: [['off', 'Off'], ['patch', 'Test patch at start'], ['all', 'Everywhere']], hint: 'Poly Haven scanned sand. Turn off for slower PCs.' },
  { key: 'liveMirrors', label: 'Live mirrors (cockpit)', type: 'choice', options: [[true, 'On'], [false, 'Off']], hint: 'Real reflections in the rear-view mirrors. Turn off for more fps in the cockpit view.' },
  { key: 'driverArms', label: 'Driver arms (cockpit)', type: 'choice', options: [[true, 'Show'], [false, 'Hide']], hint: 'The driver\'s arms and gloves on the steering wheel in the driver\'s seat view.' },
  { key: 'scenery', label: 'Desert life', type: 'choice', options: [['auto', 'On'], [false, 'Off']], hint: 'Camps with RVs, flags and parked rails at Glamis Flats and Osborne Overlook' },
  { key: 'bloom', label: 'Bloom (glow)', type: 'choice', options: [['auto', 'Auto'], [true, 'On'], [false, 'Off']], hint: 'Light bars, whips and lamps glow at night. Auto: on at Ultra and High' },
  { key: 'heatHaze', label: 'Heat shimmer', type: 'choice', options: [['auto', 'Auto'], [true, 'On'], [false, 'Off']], hint: 'The far sand wavers in the midday heat' },
  { key: 'colorGrade', label: 'Colour grading', type: 'choice', options: [['auto', 'Auto'], [true, 'On'], [false, 'Off']], hint: 'Warmer light, golden hour glow and a soft vignette' },
  { key: 'particles', label: 'Sand and dust amount', type: 'range', min: 0.25, max: 2, step: 0.25, fmt: v => Math.round(v * 100) + '%' },
  { key: 'weather', label: 'Weather', type: 'choice', options: [['clear', 'Clear'], ['hazy', 'Hazy'], ['cloudy', 'Partly cloudy'], ['overcast', 'Overcast'], ['windy', 'Windy'], ['sandstorm', 'Sandstorm']] },
  { key: 'night', label: 'Night mode', type: 'choice', options: [[false, 'Off'], [true, 'On (moonlight, N for light bars)']], hint: 'Key T steps through the day into night' },
  { key: 'tod', label: 'Time of day', type: 'range', min: 6.2, max: 19.4, step: 0.1, fmt: fmtTod, lazy: true },
  { key: 'wind', label: 'Wind strength', type: 'range', min: 0, max: 2, step: 0.05, fmt: v => Math.round(v * 100) + '%' },
  { type: 'section', label: 'settings.audio' },
  { key: 'volume', label: 'Sound volume', type: 'range', min: 0, max: 1, step: 0.05, fmt: v => Math.round(v * 100) + '%' },
  { type: 'section', label: 'settings.gameplay' },
  { key: 'radar', label: 'Radar', type: 'choice', options: [[true, 'On'], [false, 'Off']] },
  { key: 'radarCockpit', label: 'Radar in the cockpit', type: 'choice', options: [['hud', 'Screen corner'], ['dash', 'Dash screen only']], hint: 'Cars with a dash GPS screen (GLX pro) always show the map there too' },
  { key: 'radarRange', label: 'Radar range', type: 'choice', options: [[300, '300 m'], [600, '600 m'], [1200, '1.2 km'], [2500, '2.5 km']] },
  { key: 'labels', label: 'Name tags', type: 'choice', options: [[true, 'On'], [false, 'Off']] },
  { key: 'showHelp', label: 'Help panel', type: 'choice', options: [[true, 'On'], [false, 'Off']] },
  { type: 'section', label: 'menu.sandbox' },
  { key: 'aiCount', label: 'Computer sandrails', type: 'range', min: 0, max: 12, step: 1, fmt: v => String(v), hint: 'Optional sandbox: computer riders are off by default and never affect missions, exploration or saves.' },
  { key: 'aiSkill', label: 'Computer driving', type: 'choice', options: [[0.75, 'Cruising'], [1, 'Normal'], [1.3, 'Aggressive']] },
  { key: 'sandboxOnline', label: 'Online sandbox', type: 'choice', options: [[false, 'Off (single player)'], [true, 'On (shared world)']], hint: 'Optional sandbox: single-player progress is never written to or read from the network.' },
  { key: 'gravity', label: 'Gravity', type: 'range', min: 1, max: 20, step: 0.01, fmt: v => `${v.toFixed(2)} m/s² · ${(v / 9.81).toFixed(2)} g`,
    presets: [[1.62, 'Moon'], [3.71, 'Mars'], [9.81, 'Earth'], [14.7, '1.5 g']], hint: 'Arrow keys fine-tune by 0.01.' },
  { key: 'softness', label: 'Sand softness', type: 'range', min: 0.4, max: 2, step: 0.05, fmt: v => Math.round(v * 100) + '%', hint: 'How deep tires sink.' },
  { key: 'grip', label: 'Sand grip', type: 'range', min: 0.5, max: 1.5, step: 0.01, fmt: v => Math.round(v * 100) + '%', hint: 'Lower lets the rails slide more.' },
];

// 扁平导出，供主程序按 key 查找设置项（用来显示“某项被改了”的提示）。
export const SETTINGS_ITEMS = [...CONTROLS_ITEMS, ...SETTINGS_PAGE_ITEMS];

const PAGE_ORDER = ['root', 'missions', 'vehicles', 'saves', 'controls', 'settings', 'help'];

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
    this._padPrev = {};
    this._padRaf = 0;
    this._status = '';
    addEventListener('keydown', (e) => this._onKey(e), true);
  }

  // ---------- 页面 ----------
  build() { this._render(); }

  _render() {
    const r = this.root;
    r.innerHTML = '';
    const panel = el('div', 'menu-panel');
    const head = el('div', 'menu-head');
    head.append(el('div', 'menu-title', 'GLAMIS'));
    head.append(el('div', 'menu-crumb', this.page === 'root' ? T('menu.title') : this._pageTitle(this.page)));
    const close = el('button', 'menu-close', T('menu.continue'));
    close.type = 'button';
    close.onclick = () => { this._sound('back'); this.toggle(false); };
    head.append(close);
    panel.append(head);

    const page = el('div', 'menu-page show');
    page.append(this._buildPage(this.page));
    panel.append(page);
    r.append(panel);
    this.pageEl = page;
    this._collectFocus();
  }

  _pageTitle(page) {
    switch (page) {
      case 'missions': return T('menu.missions');
      case 'vehicles': return T('menu.vehicles');
      case 'saves': return T('menu.slots');
      case 'controls': return T('menu.controls');
      case 'settings': return T('menu.settings');
      case 'help': return T('menu.help');
      default: return T('menu.title');
    }
  }

  _goto(page) {
    this.page = page;
    this.focusIndex = 0;
    this._pending = null;
    this._render();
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
      const back = el('button', 'menu-opt', T('menu.back'));
      back.type = 'button';
      back.onclick = () => this._goto('root');
      const row = el('div', 'menu-actions');
      const ctl = el('div', 'menu-ctl');
      ctl.append(back);
      row.append(ctl);
      box.append(row);
    }
    box.append(el('div', 'menu-note', T('controls.hint')));
    return box;
  }

  _listButton(label, sub, onClick, opts = {}) {
    const b = el('button', 'menu-opt');
    b.type = 'button';
    b.append(el('strong', '', label));
    if (sub) b.append(el('small', '', sub));
    if (opts.disabled) b.disabled = true;
    b.onclick = () => onClick(b);
    return b;
  }

  _rootPage() {
    const list = el('div', 'menu-list');
    const api = this.api;
    const add = (label, sub, fn, opts) => list.append(this._listButton(label, sub, fn, opts));
    add(T('menu.continue'), null, () => this.toggle(false));
    add(T('menu.map'), T('map.paused'), () => { this.toggle(false); api.openMap?.(); });
    add(T('menu.missions'), null, () => this._goto('missions'));
    add(T('menu.vehicles'), null, () => this._goto('vehicles'));
    add(T('menu.slots'), null, () => this._goto('saves'));
    add(T('menu.controls'), null, () => this._goto('controls'));
    add(T('menu.settings'), null, () => this._goto('settings'));
    add(T('menu.recover'), T('recover.confirm'), (b) => this._confirm(b, T('menu.confirm'), () => { api.recover?.(); this.toggle(false); }));
    add(T('menu.help'), null, () => this._goto('help'));
    add(T('menu.quitTitle'), null, (b) => this._confirm(b, T('menu.confirm'), () => { api.quitToTitle?.(); }));
    return list;
  }

  _missionsPage() {
    const box = el('div');
    const missions = this.api.getMissions?.() || [];
    const groups = [
      ['mission.tabMain', missions.filter((m) => m.type === 'main' && m.status !== 'completed')],
      ['mission.tabOptional', missions.filter((m) => m.type === 'optional' && m.status !== 'completed')],
      ['mission.tabCompleted', missions.filter((m) => m.status === 'completed')],
    ];
    for (const [titleKey, items] of groups) {
      box.append(el('div', 'menu-section', T(titleKey)));
      if (!items.length) {
        box.append(el('div', 'menu-note', titleKey === 'mission.tabCompleted' ? T('mission.emptyCompleted') : T('mission.emptyOptional')));
        continue;
      }
      const list = el('div', 'menu-list');
      for (const m of items) {
        const done = m.status === 'completed';
        const sub = done
          ? T('mission.completedStatus')
          : (m.tracked ? `${T('mission.trackedBadge')} · ${T('mission.untrack')}` : `${T('mission.available')} · ${T('mission.track')}`);
        const b = this._listButton(m.title, sub, () => {
          if (m.tracked) this.api.untrackMission?.(m.id); else this.api.trackMission?.(m.id);
          this._render();
        }, { disabled: done });
        if (m.tracked) b.classList.add('on');
        list.append(b);
        if (m.objective) list.append(el('div', 'menu-note', m.objective));
      }
      box.append(list);
    }
    return box;
  }

  _vehiclesPage() {
    const box = el('div');
    const vehicles = this.api.getVehicles?.() || [];
    box.append(el('div', 'menu-section', T('menu.vehicles')));
    const list = el('div', 'menu-list');
    for (const v of vehicles) {
      const sub = v.current
        ? T('vehicle.current')
        : (v.unlocked ? T('vehicle.switch') : T('vehicle.pickup.locked'));
      const b = this._listButton(v.name, sub, () => { this.api.switchVehicle?.(v.id); this._render(); }, { disabled: v.current || !v.unlocked });
      if (v.current) b.classList.add('on');
      list.append(b);
      if (v.desc) list.append(el('div', 'menu-note', v.desc));
      if (v.spec) list.append(el('div', 'menu-note', v.spec));
      if (v.driveMode) list.append(el('div', 'menu-note', T('drive.mode.' + String(v.driveMode).toLowerCase())));
      if (!v.unlocked) list.append(el('div', 'menu-note', T('map.vehicleLockedHint')));
    }
    box.append(list);

    const skins = this.api.getSkins?.() || [];
    if (skins.length) {
      box.append(el('div', 'menu-section', T('vehicle.skin')));
      box.append(el('div', 'menu-note', T('vehicle.skinHint')));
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

  _savesPage() {
    const box = el('div');
    const slots = this.api.getSaveSlots?.() || [];
    const active = this.api.getActiveSlot?.() ?? null;
    for (const s of slots) {
      const row = el('div', 'menu-slot');
      const info = el('div', 'menu-slot-info');
      info.append(el('strong', '', T('save.slotTitle', { n: s.slot }) + (s.slot === active ? ` · ${T('save.saved')}` : '')));
      if (s.ok && s.summary) {
        info.append(el('small', '', T('save.mainProgress', { done: s.summary.mainCompleted, total: s.summary.mainTotal })));
        info.append(el('small', '', T('save.pickupStatus', { status: s.summary.pickupUnlocked ? T('save.unlocked') : T('save.locked') })));
        info.append(el('small', '', T('save.currentVehicle', { vehicle: s.summary.currentVehicle === 'pickup' ? T('vehicle.pickup.name') : T('vehicle.sandrail.name') })));
        info.append(el('small', '', T('save.playTime', { time: formatPlayTime(s.summary.playTimeSec) })));
        info.append(el('small', '', T('save.lastSaved', { time: formatTimestamp(s.summary.savedAt) })));
      } else if (s.empty) {
        info.append(el('small', '', T('save.empty')));
      } else {
        info.append(el('small', '', T(s.reason === 'save.incompatible' ? 'save.incompatible' : 'save.corrupt')));
      }
      row.append(info);

      const ctl = el('div', 'menu-ctl');
      const newBtn = el('button', 'menu-opt', T('save.newGame'));
      newBtn.type = 'button';
      newBtn.onclick = () => this._confirm(newBtn, s.ok && !s.empty ? T('save.overwriteConfirm') : T('menu.confirm'), () => { this.api.newGame?.(s.slot); });
      const loadBtn = el('button', 'menu-opt', T('save.read'));
      loadBtn.type = 'button';
      loadBtn.disabled = !(s.ok && !s.empty);
      loadBtn.onclick = () => { this.api.loadSlot?.(s.slot); };
      const resetBtn = el('button', 'menu-opt', T('save.reset'));
      resetBtn.type = 'button';
      resetBtn.disabled = s.empty;
      resetBtn.onclick = () => this._confirm(resetBtn, T('save.resetConfirm'), () => { this.api.resetSlot?.(s.slot); this._render(); });
      ctl.append(newBtn, loadBtn, resetBtn);
      row.append(ctl);
      box.append(row);
    }
    box.append(el('div', 'menu-note', T('save.noSlots')));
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
    box.append(el('div', 'menu-note', T('help.menuClean')));
    return box;
  }

  // ---------- 设置项 ----------
  item(it) {
    if (it.type === 'section') return el('div', 'menu-section', T(it.label));
    if (it.type === 'actions') {
      const box = el('div', 'menu-actions');
      if (it.label) box.append(el('div', 'menu-label', tr(it.label)));
      const grid = el('div', 'menu-ctl');
      for (const [id, text] of it.list) {
        const b = el('button', 'menu-opt', tr(text));
        b.type = 'button';
        b.onclick = () => this.api.onAction?.(it.key, id);
        grid.append(b);
      }
      box.append(grid);
      if (it.hint) box.append(el('small', '', tr(it.hint)));
      return box;
    }
    if (it.type === 'bindings') return this.bindingsTable();
    if (it.type === 'keys') {
      const box = el('div', 'menu-keys');
      for (const [k, d] of it.rows) {
        const row = el('div', 'menu-keyrow');
        row.append(el('b', '', tr(k)), el('span', '', tr(d)));
        box.append(row);
      }
      return box;
    }
    const row = el('div', 'menu-row');
    const lab = el('div', 'menu-label', tr(it.label));
    if (it.hint) lab.append(el('small', '', tr(it.hint)));
    row.append(lab);
    const ctl = el('div', 'menu-ctl');
    if (it.type === 'choice') {
      const btns = it.options.map(([v, text]) => {
        const b = el('button', 'menu-opt', tr(text));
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
        const b = el('button', 'menu-opt', tr(text));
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
    box.append(el('div', 'menu-bindnote', tr('Click a box, then press the key or controller button for it. Backspace clears it, Esc cancels. M, Esc and Start always open this menu.')));
    const table = el('div', 'menu-bindgrid');
    this.bindBtns = [];
    for (const h of ['Action', 'Key', 'Second key', 'Controller', 'Second controller']) table.append(el('div', 'menu-bindhead', tr(h)));
    let group = null;
    for (const a of ACTIONS) {
      if (a.group !== group) { group = a.group; table.append(el('div', 'menu-bindgroup', tr(group))); }
      table.append(el('div', 'menu-bindlabel', tr(a.label)));
      for (const [kind, slot] of [['keys', 0], ['keys', 1], ['pad', 0], ['pad', 1]]) {
        const b = el('button', 'menu-bind');
        b.type = 'button';
        b.onclick = () => this._startCapture(a.id, kind, slot, b);
        table.append(b);
        this.bindBtns.push({ id: a.id, kind, slot, b });
      }
    }
    const foot = el('div', 'menu-ctl');
    const reset = el('button', 'menu-opt', tr('Reset all to defaults'));
    reset.type = 'button';
    reset.onclick = () => { this._stopCapture(); resetBindings(this.bindings); this._refreshBinds(); this.status.textContent = T('bind.resetDone'); this.onBindings?.(); };
    this.status = el('small', 'menu-bindstatus', this._status);
    foot.append(reset, this.status);
    box.append(table, foot);
    this._refreshBinds();
    return box;
  }

  _refreshBinds() {
    if (!this.bindBtns) return;
    for (const { id, kind, slot, b } of this.bindBtns) {
      const code = this.bindings[id][kind][slot];
      b.textContent = kind === 'keys' ? keyName(code) : padName(code);
      b.classList.toggle('empty', !code);
      b.classList.remove('wait');
    }
  }

  _startCapture(id, kind, slot, btn) {
    this._stopCapture();
    this.capture = { id, kind, slot, btn, armed: false, rest: {} };
    btn.classList.add('wait');
    btn.textContent = kind === 'keys' ? T('bind.captureKey') : T('bind.capturePad');
    if (this.status) this.status.textContent = '';
    if (kind === 'pad') {
      const pads = navigator.getGamepads ? [...navigator.getGamepads()] : [];
      for (const gp of pads) if (gp) this.capture.rest[gp.index] = [...gp.axes];
      if (!pads.some(Boolean) && this.status) this.status.textContent = T('bind.noPad');
      const poll = () => {
        const c = this.capture;
        if (!c || c.btn !== btn) return;
        const code = padPressed(navigator.getGamepads ? [...navigator.getGamepads()] : [], c.rest);
        if (!code) c.armed = true; // wait until everything is released first
        else if (c.armed) { this._finish(code); return; }
        requestAnimationFrame(poll);
      };
      requestAnimationFrame(poll);
    }
  }

  _stopCapture() { if (this.capture) { this.capture = null; this._refreshBinds(); } }

  _finish(code) {
    const { id, kind, slot } = this.capture;
    this.capture = null;
    const moved = assign(this.bindings, id, kind, slot, code);
    this._refreshBinds();
    const name = code ? (kind === 'keys' ? keyName(code) : padName(code)) : null;
    const label = (x) => tr(ACTIONS.find(a => a.id === x)?.label);
    this._status = !code ? T('bind.cleared') : moved && moved !== id ? T('bind.taken', { name, action: label(id), other: label(moved) }) : T('bind.set', { name, action: label(id) });
    if (this.status) this.status.textContent = this._status;
    this.onBindings?.();
  }

  _captureKey(e) {
    const c = this.capture;
    if (!c || !this.open) return false;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.code === 'Escape') { this._stopCapture(); if (this.status) this.status.textContent = T('bind.cancelled'); return true; }
    if (c.kind !== 'keys') return true;
    if (e.code === 'Backspace' || e.code === 'Delete') { this._finish(null); return true; }
    if (RESERVED_KEYS.includes(e.code)) { if (this.status) this.status.textContent = T('bind.reserved'); return true; }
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

  _pollPad() {
    if (!this.open) { this._padRaf = 0; return; }
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp) continue;
      const prev = this._padPrev[gp.index] || (this._padPrev[gp.index] = {});
      const down = (i) => !!gp.buttons[i]?.pressed;
      const axis = (i) => (Math.abs(gp.axes[i] || 0) > 0.6 ? Math.sign(gp.axes[i]) : 0);
      const edge = (name, now) => { const was = prev[name]; prev[name] = now; return now && !was; };
      if (edge('up', down(12) || axis(1) < 0)) this._move(-1);
      if (edge('down', down(13) || axis(1) > 0)) this._move(1);
      if (edge('left', down(14) || axis(0) < 0)) { if (!this._adjust(-1)) this._move(-1); }
      if (edge('right', down(15) || axis(0) > 0)) { if (!this._adjust(1)) this._move(1); }
      if (edge('confirm', down(0))) this._activate();
      if (edge('back', down(1))) this._back();
      if (edge('prevPage', down(4))) this._goto(PAGE_ORDER[Math.max(0, PAGE_ORDER.indexOf(this.page) - 1)]);
      if (edge('nextPage', down(5))) this._goto(PAGE_ORDER[Math.min(PAGE_ORDER.length - 1, PAGE_ORDER.indexOf(this.page) + 1)]);
    }
    this._padRaf = requestAnimationFrame(() => this._pollPad());
  }

  set(it, v) {
    if (this.s[it.key] === v) return;
    this.s[it.key] = v;
    saveSettings(this.s);
    this.refresh(it.key);
    this.onChange(it.key, v, it);
  }

  // external change (hotkey / another player) -> keep the menu in sync
  refresh(key) {
    if (key) this.controls.get(key)?.();
    else for (const f of this.controls.values()) f();
  }

  toggle(force) {
    const next = force ?? !this.open;
    if (next === this.open) return this.open;
    this.open = next;
    if (!this.open) { this._stopCapture(); this._clearPending(); }
    this.root.classList.toggle('open', this.open);
    if (this.open) {
      this.page = 'root';
      this.focusIndex = 0;
      this._render();
      if (!this._padRaf) this._padRaf = requestAnimationFrame(() => this._pollPad());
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
  try { return new Date(ms).toLocaleString(isZh() ? 'zh-CN' : 'en-US', { hour12: false }); } catch { return String(ms); }
}
