// 全屏探索地图：已探索地形浮雕 + 未探索淡黑雾、已发现任务标记、两车位置与任务/车辆侧栏。
// 打开时由主程序暂停世界；不画路线、不自动寻路、不显示未发现的可选任务。
// 默认聚焦玩家周边约 4 km 范围，支持滚轮缩放、拖动平移与键盘 +/-/Home。
import { fmt, t as T } from './text.js';
import { PLACES, placeXZ } from './places.js';
import { EXPLORATION } from './exploration.js';
import { MISSION_STATUS } from './mission-status.js';
import { iconSvg } from './ui-icons.js';

const HALF_WORLD = EXPLORATION.worldSize / 2;
const MIN_ZOOM = 1, MAX_ZOOM = 24;
const FONT = '"Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", system-ui, sans-serif';

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export class MapView {
  constructor(options = {}) {
    this.root = options.root || document.getElementById('map');
    this.canvas = options.canvas || document.getElementById('map-canvas');
    this.side = options.side || document.getElementById('map-side');
    this.legend = options.legend || document.getElementById('map-legend');
    this.focusHint = options.focusHint || document.getElementById('map-focus-hint');
    this.terrainData = options.terrainData || null;
    this.getState = typeof options.getState === 'function' ? options.getState : () => null;
    this.onSound = typeof options.onSound === 'function' ? options.onSound : null;
    this.isOpenFlag = false;
    this.focusIndex = 0;
    this.groupIndex = 0;
    this._fog = null;
    this._relief = null;
    this.zoom = 4;
    this.centerX = 0;
    this.centerZ = 0;
    this._needCenter = true;
    this.dragging = false;
    this._last = null;
    this.view = null;
    this._recordId = null;
    this.focusArea = 'side';
    this._detailTiles = new Map();
    this._detailPending = new Set();
    this._detailTimer = 0;
    this._reliefRange = null;
    this._bindCanvas();
    this.side?.addEventListener('pointerdown', () => { this.focusArea = 'side'; this._syncFocusVisual(); });
  }

  isOpen() { return this.isOpenFlag; }

  // 界面提示音由主程序提供（audio-sfx.js 的 ui.*）；没有接线时静默。
  _sound(kind) { this.onSound?.(kind); }

  open() {
    if (this.isOpenFlag) return;
    this.isOpenFlag = true;
    this.root.classList.add('open');
    this.focusIndex = 0;
    this.groupIndex = 0;
    this._focusKey = null;
    this._recordId = null;
    this.focusArea = 'side';
    this._detailPending.clear();
    this._needCenter = true;
    this.render();
    this._syncFocusVisual();
  }

  close() {
    if (!this.isOpenFlag) return;
    this.isOpenFlag = false;
    this.root.classList.remove('open');
    this.focusArea = 'side';
    this._syncFocusVisual();
    this._detailPending.clear();
    if (this._detailTimer) { clearTimeout(this._detailTimer); this._detailTimer = 0; }
    this._focusKey = null;
    this._sound('back');
  }

  toggle(force) {
    const next = force ?? !this.isOpenFlag;
    if (next) this.open(); else this.close();
    return this.isOpenFlag;
  }

  // ---------- 画布交互：缩放与平移 ----------
  _bindCanvas() {
    const cv = this.canvas;
    if (!cv) return;
    cv.addEventListener('pointerdown', (e) => {
      if (!this.isOpenFlag) return;
      this.focusArea = 'canvas';
      this._syncFocusVisual();
      this.dragging = true;
      this._last = [e.clientX, e.clientY];
      cv.classList.add('dragging');
      try { cv.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      e.preventDefault();
    });
    cv.addEventListener('pointermove', (e) => {
      if (!this.dragging || !this.view) return;
      const dx = e.clientX - this._last[0], dy = e.clientY - this._last[1];
      this._last = [e.clientX, e.clientY];
      const mpp = (EXPLORATION.worldSize / this.zoom) / this.view.size;
      this.centerX -= dx * mpp;
      this.centerZ -= dy * mpp;
      this._clampCenter();
      this._draw(this.getState());
    });
    const end = () => {
      if (!this.dragging) return;
      this.dragging = false;
      cv.classList.remove('dragging');
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    cv.addEventListener('wheel', (e) => {
      if (!this.isOpenFlag || !this.view) return;
      e.preventDefault();
      this._zoomAt(e.clientX, e.clientY, e.deltaY < 0 ? 1.25 : 0.8);
    }, { passive: false });
  }

  _clampCenter() {
    const half = EXPLORATION.worldSize / this.zoom / 2;
    if (half >= HALF_WORLD) { this.centerX = 0; this.centerZ = 0; return; }
    const lim = HALF_WORLD - half;
    this.centerX = clamp(this.centerX, -lim, lim);
    this.centerZ = clamp(this.centerZ, -lim, lim);
  }

  _zoomAt(clientX, clientY, factor) {
    if (!this.view) return;
    const rect = this.canvas.getBoundingClientRect();
    const px = clientX - rect.left, py = clientY - rect.top;
    const { ox, oy, size } = this.view;
    const oldScale = size / (EXPLORATION.worldSize / this.zoom);
    const wx = this.centerX + (px - (ox + size / 2)) / oldScale;
    const wz = this.centerZ + (py - (oy + size / 2)) / oldScale;
    const nz = clamp(this.zoom * factor, MIN_ZOOM, MAX_ZOOM);
    if (nz === this.zoom) return;
    const newScale = size / (EXPLORATION.worldSize / nz);
    this.zoom = nz;
    this.centerX = wx - (px - (ox + size / 2)) / newScale;
    this.centerZ = wz - (py - (oy + size / 2)) / newScale;
    this._clampCenter();
    this._draw(this.getState());
  }

  _zoomCenter(factor) {
    if (!this.view) return;
    const nz = clamp(this.zoom * factor, MIN_ZOOM, MAX_ZOOM);
    if (nz === this.zoom) return;
    this.zoom = nz;
    this._clampCenter();
    this._draw(this.getState());
  }

  // 首次打开：优先把当前车与追踪目标同时纳入视野，没有追踪目标时才只聚焦当前车。
  _centerOnCurrent(state) {
    const cur = state?.vehicles?.find((v) => v.current);
    const tracked = state?.missions?.find((m) => m.tracked);
    const tp = tracked ? (tracked.objectivePoint || tracked.position) : null;
    if (cur && tp) {
      const minX = Math.min(cur.x, tp.x), maxX = Math.max(cur.x, tp.x);
      const minZ = Math.min(cur.z, tp.z), maxZ = Math.max(cur.z, tp.z);
      const span = Math.max(900, maxX - minX, maxZ - minZ) * 1.5;
      this.centerX = (minX + maxX) / 2;
      this.centerZ = (minZ + maxZ) / 2;
      this.zoom = clamp(EXPLORATION.worldSize / span, MIN_ZOOM, 12);
    } else if (cur) {
      this.centerX = cur.x; this.centerZ = cur.z;
      this.zoom = 4;
    }
    this._clampCenter();
    this._needCenter = false;
  }

  // ---------- 侧栏 ----------
  _buildSide(state) {
    const side = this.side;
    const previousKey = this._focusKey;
    side.innerHTML = '';
    const mapTitle = el('h2', 'map-title');
    mapTitle.innerHTML = iconSvg('map', 18);
    mapTitle.append(document.createTextNode(fmt('地图')));
    side.append(mapTitle);
    this.focusables = [];
    this.groups = [];

    const tracked = state.missions.find((m) => m.tracked) || null;
    const summary = el('div', 'map-summary');
    summary.append(el('div', '', tracked
      ? `${fmt('当前追踪：{title}', { title: tracked.title })}${Number.isFinite(tracked.distanceM) ? ` · ${state.formatDistance(tracked.distanceM)}` : ''}`
      : fmt('未选择追踪任务 · 在下方主线中选择一项')));
    if (tracked?.objective) summary.append(el('small', '', tracked.objective));
    side.append(summary);

    const groups = [
      { key: 'main', title: fmt('主线'), items: state.missions.filter((m) => m.type === 'main' && m.status !== MISSION_STATUS.COMPLETED) },
      { key: 'optional', title: fmt('可选'), items: state.missions.filter((m) => m.type === 'optional' && m.status !== MISSION_STATUS.COMPLETED) },
      { key: 'done', title: fmt('已完成'), items: state.missions.filter((m) => m.status === MISSION_STATUS.COMPLETED) },
    ];
    for (const group of groups) {
      side.append(el('h3', '', group.title));
      if (!group.items.length) {
        const empty = group.key === 'main'
          ? fmt('当前没有可追踪的主线任务')
          : group.key === 'optional'
            ? fmt('尚未发现新的可选任务')
            : fmt('还没有已完成的任务');
        side.append(el('div', 'menu-note', empty));
        continue;
      }
      const start = this.focusables.length;
      const buttons = [];
      for (const m of group.items) {
        const done = m.status === MISSION_STATUS.COMPLETED;
        const b = el('button', 'map-item');
        b.type = 'button';
        b.dataset.focusKey = `mission:${m.id}`;
        const mIco = el('span', 'map-item-ico');
        mIco.innerHTML = done ? iconSvg('check', 15) : (m.tracked ? iconSvg('target', 15) : (m.type === 'optional' ? iconSvg('pin', 15) : iconSvg('flag', 15)));
        b.append(mIco);
        const head = el('span', 'map-item-head');
        head.append(el('strong', '', m.title));
        head.append(el('em', 'map-badge', m.tracked ? fmt('追踪中') : (done ? fmt('已完成') : fmt('可追踪'))));
        b.append(head);
        if (!done) {
          const meta = [m.type === 'optional' ? fmt('可选') : fmt('主线')];
          if (m.landmark) meta.push(fmt('地标：{name}', { name: m.landmark }));
          if (Number.isFinite(m.distanceM)) meta.push(state.formatDistance(m.distanceM));
          b.append(el('small', '', meta.join(' · ')));
        } else {
          b.append(el('small', '', this._recordId === m.id ? fmt('点按收起记录') : fmt('查看现场记录')));
        }
        if (!done) {
          b.onclick = () => {
            this._focusKey = `mission:${m.id}`;
            this.focusArea = 'side';
            state.onTrack?.(m.id);
            const next = this.getState();
            if (next) { this._buildSide(next); this._draw(next); }
          };
        } else {
          // 已完成点只读：点击展开现场记录，不可重新接取。
          if (this._recordId === m.id) b.classList.add('tracked');
          b.onclick = () => {
            this._focusKey = `mission:${m.id}`;
            this.focusArea = 'side';
            this._recordId = this._recordId === m.id ? null : m.id;
            this._sound('confirm');
            const next = this.getState();
            if (next) { this._buildSide(next); this._draw(next); }
          };
        }
        side.append(b);
        if (done && this._recordId === m.id) {
          const rec = el('div', 'map-record');
          rec.append(el('strong', '', fmt('现场记录')));
          rec.append(el('div', '', m.recordText || m.objective || fmt('既有记录')));
          if (Number.isFinite(m.completedAt)) rec.append(el('small', '', fmt('完成时间：{time}', { time: new Date(m.completedAt).toLocaleString('zh-CN', { hour12: false }) })));
          rec.append(el('small', '', fmt('只读记录；不可重新接取。')));
          side.append(rec);
        }
        buttons.push(b);
        this.focusables.push(b);
      }
      this.groups.push({ key: group.key, start, end: this.focusables.length, buttons });
    }

    side.append(el('h3', '', fmt('车辆')));
    const vStart = this.focusables.length;
    const vehicleButtons = [];
    for (const v of state.vehicles) {
      const b = el('button', 'map-item');
      b.type = 'button';
      b.dataset.focusKey = `vehicle:${v.id}`;
      const vIco = el('span', 'map-item-ico');
      vIco.innerHTML = iconSvg(v.id === 'pickup' ? 'pickup' : 'car', 15);
      b.append(vIco);
      const vHead = el('span', 'map-item-head');
      vHead.append(el('strong', '', v.name));
      if (v.current) vHead.append(el('em', 'map-badge tracked', fmt('当前')));
      b.append(vHead);
      b.append(el('small', '', v.current ? fmt('当前车辆') : (v.unlocked ? fmt('切换车辆') : fmt('完成北杆通电解锁'))));
      if (v.unlocked && v.known && Number.isFinite(v.x) && Number.isFinite(v.z)) b.append(el('small', '', fmt('位置 {x}, {z}{mode}', { x: Math.round(v.x), z: Math.round(v.z), mode: v.driveMode ? ` · ${v.driveMode}` : '' })));
      if (!v.unlocked) {
        b.disabled = true;
      } else if (v.current) {
        b.disabled = true;
      } else {
        b.onclick = () => { state.onSwitchVehicle?.(v.id); this.close(); };
      }
      side.append(b);
      vehicleButtons.push(b);
      this.focusables.push(b);
    }
    this.groups.push({ key: 'vehicles', start: vStart, end: this.focusables.length, buttons: vehicleButtons });

    const closeBtn = el('button', 'map-item map-close', fmt('返回'));
    closeBtn.type = 'button';
    closeBtn.dataset.focusKey = 'close';
    closeBtn.onclick = () => { state.onClose?.(); this.close(); };
    side.append(closeBtn);
    const cStart = this.focusables.length;
    this.focusables.push(closeBtn);
    this.groups.push({ key: 'close', start: cStart, end: cStart + 1, buttons: [closeBtn] });

    if (previousKey) this._focusKey = previousKey;
    if (!this._focusKey && tracked) this._focusKey = `mission:${tracked.id}`;
    if (this.focusArea === 'side') this._applyFocus();
    side.append(el('div', 'menu-note', fmt('滚轮缩放 · 拖动平移 · 方向键移动焦点 · Enter 追踪/切车/看记录 · Tab 切换侧栏与画布焦点 · Esc 返回')));
    if (this.focusArea === 'canvas') side.append(el('div', 'menu-note', fmt('画布焦点：方向键平移 · 加减缩放 · Home 回到当前车 · Tab 返回侧栏')));
  }

  _syncFocusVisual() {
    const canvasFocus = this.focusArea === 'canvas';
    this.canvas?.classList.toggle('canvas-focus', canvasFocus);
    this.focusHint?.classList.toggle('hidden', !canvasFocus);
  }

  _applyFocus() {
    if (!this.focusables || !this.focusables.length) return;
    let idx = Math.max(0, Math.min(this.focusables.length - 1, this.focusIndex));
    if (this._focusKey) {
      const byKey = this.focusables.findIndex((b) => b.dataset.focusKey === this._focusKey);
      if (byKey >= 0) idx = byKey;
    }
    if (this.focusables[idx]?.disabled) {
      const next = this.focusables.findIndex((b, i) => i >= idx && !b.disabled);
      const first = this.focusables.findIndex((b) => !b.disabled);
      idx = next >= 0 ? next : (first >= 0 ? first : idx);
    }
    this.focusIndex = idx;
    this._syncFocusVisual();
    const target = this.focusables[idx];
    this.focusables.forEach((b, i) => b.classList.toggle('focus', i === idx));
    this._focusKey = target?.dataset?.focusKey || null;
    const gIdx = this.groups.findIndex((g) => idx >= g.start && idx < g.end);
    if (gIdx >= 0) this.groupIndex = gIdx;
    if (target && typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'nearest' });
    if (target && typeof target.focus === 'function') {
      try { target.focus({ preventScroll: true }); } catch { target.focus(); }
    }
  }

  _move(delta) {
    if (!this.focusables || !this.focusables.length) return;
    let idx = this.focusIndex;
    for (let i = 0; i < this.focusables.length; i++) {
      idx = (idx + delta + this.focusables.length) % this.focusables.length;
      if (!this.focusables[idx].disabled) break;
    }
    this.focusIndex = idx;
    // 主动移动焦点后清掉旧的恢复键，否则 _applyFocus 会把焦点拉回上次对象。
    this._focusKey = null;
    this._applyFocus();
    this._sound('move');
  }

  _moveGroup(delta) {
    if (!this.groups || !this.groups.length) return;
    const n = this.groups.length;
    for (let i = 0; i < n; i++) {
      this.groupIndex = (this.groupIndex + delta + n) % n;
      const group = this.groups[this.groupIndex];
      const firstEnabled = group.buttons.findIndex((b) => !b.disabled);
      if (firstEnabled < 0) continue;
      this.focusIndex = group.start + firstEnabled;
      this._focusKey = group.buttons[firstEnabled].dataset.focusKey || null;
      this._applyFocus();
      this._sound('move');
      return;
    }
  }

  _activate() {
    const target = this.focusables?.[this.focusIndex];
    if (target && !target.disabled) { this._sound('confirm'); target.click(); }
  }

  _panBy(dx, dz) {
    const span = EXPLORATION.worldSize / this.zoom;
    this.centerX += dx * span * 0.12;
    this.centerZ += dz * span * 0.12;
    this._clampCenter();
    const st = this.getState();
    if (st) this._draw(st);
  }

  _currentHome() {
    const st = this.getState();
    if (!st) return;
    this._centerOnCurrent(st);
    this._needCenter = false;
    this._draw(st);
  }

  // 返回 true 表示按键已被地图消费。
  handleKey(e) {
    if (!this.isOpenFlag) return false;
    if (e.code === 'Tab') {
      e.preventDefault();
      this.focusArea = this.focusArea === 'side' ? 'canvas' : 'side';
      this._syncFocusVisual();
      this._sound('move');
      const st = this.getState();
      if (st) { this._buildSide(st); this._draw(st); }
      if (this.focusArea === 'side') this._applyFocus();
      return true;
    }
    if (this.focusArea === 'canvas') {
      switch (e.code) {
        case 'ArrowUp': case 'KeyW': this._panBy(0, -1); return true;
        case 'ArrowDown': case 'KeyS': this._panBy(0, 1); return true;
        case 'ArrowLeft': case 'KeyA': this._panBy(-1, 0); return true;
        case 'ArrowRight': case 'KeyD': this._panBy(1, 0); return true;
        case 'Equal': case 'NumpadAdd': this._zoomCenter(1.3); return true;
        case 'Minus': case 'NumpadSubtract': this._zoomCenter(1 / 1.3); return true;
        case 'Home': this._currentHome(); return true;
        case 'Escape': case 'Backspace': this.close(); this.getState()?.onClose?.(); return true;
        case 'Enter': case 'Space':
          this.focusArea = 'side';
          this._applyFocus();
          return true;
        default: return true; // 画布焦点下未处理键也终止于地图层
      }
    }
    switch (e.code) {
      case 'ArrowUp': case 'KeyW': this._move(-1); return true;
      case 'ArrowDown': case 'KeyS': this._move(1); return true;
      case 'ArrowLeft': case 'KeyA': this._moveGroup(-1); return true;
      case 'ArrowRight': case 'KeyD': this._moveGroup(1); return true;
      case 'Equal': case 'NumpadAdd': this._zoomCenter(1.3); return true;
      case 'Minus': case 'NumpadSubtract': this._zoomCenter(1 / 1.3); return true;
      case 'Home': this._currentHome(); return true;
      case 'Enter': case 'Space': this._activate(); return true;
      case 'Escape': case 'Backspace': this.close(); this.getState()?.onClose?.(); return true;
      default: return false;
    }
  }

  // ---------- 画布 ----------
  _drawFog(exploration) {
    const n = exploration.gridSize;
    const version = Number.isFinite(exploration.version) ? exploration.version : null;
    if (this._fog && this._fog.width === n && this._fogExploration === exploration && version !== null && this._fogVersion === version) return this._fog;
    if (!this._fog || this._fog.width !== n) {
      this._fog = document.createElement('canvas');
      this._fog.width = n; this._fog.height = n;
    }
    const ctx = this._fog.getContext('2d');
    const img = ctx.createImageData(n, n);
    const bitmap = exploration.bitmap;
    for (let i = 0; i < bitmap.length; i++) {
      const explored = bitmap[i] === 1;
      const o = i * 4;
      // 未探索区域：墨色淡雾（保留约 15% 的粗轮廓可见）；已探索区域：完全透明，露出纸面地形晕渲。
      img.data[o] = 34; img.data[o + 1] = 25; img.data[o + 2] = 17;
      img.data[o + 3] = explored ? 0 : 208;
    }
    ctx.putImageData(img, 0, 0);
    this._fogExploration = exploration;
    this._fogVersion = version;
    return this._fog;
  }

  // 地形浮雕底图（整张 16 km 地图一次性烘焙，缓存复用）
  _ensureRelief() {
    if (this._relief) return this._relief;
    if (!this.terrainData) return null;
    const N = 384;
    const H = new Float32Array(N * N);
    const DX = new Float32Array(N * N), DZ = new Float32Array(N * N);
    let hmin = Infinity, hmax = -Infinity;
    for (let j = 0; j < N; j++) {
      const z = -HALF_WORLD + (j + 0.5) / N * EXPLORATION.worldSize;
      for (let i = 0; i < N; i++) {
        const x = -HALF_WORLD + (i + 0.5) / N * EXPLORATION.worldSize;
        const s = this.terrainData.sampleBase(x, z);
        const k = j * N + i;
        H[k] = s.h; DX[k] = s.dx; DZ[k] = s.dz;
        if (s.h < hmin) hmin = s.h;
        if (s.h > hmax) hmax = s.h;
      }
    }
    const c = document.createElement('canvas'); c.width = c.height = N;
    const g = c.getContext('2d');
    const img = g.createImageData(N, N), d = img.data;
    const span = (hmax - hmin) || 1;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = j * N + i;
      const e = (H[k] - hmin) / span;
      // 测绘纸风格：暖沙纸底 + 深褐墨水晕渲（西北光），让沙丘脊线与碗地像手绘地形图
      const shade = clamp(0.68 + (-DX[k] * 0.72 - DZ[k] * 0.72) * 1.15, 0.28, 1.5);
      const ink = clamp((1.45 - shade) / 1.2, 0, 1) * 0.88;
      const o = k * 4;
      const lift = 1 - e * 0.06;
      d[o] = clamp((244 * (1 - ink) + 138 * ink) * lift, 0, 255);
      d[o + 1] = clamp((234 * (1 - ink) + 106 * ink) * lift, 0, 255);
      d[o + 2] = clamp((214 * (1 - ink) + 68 * ink) * lift, 0, 255);
      d[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    this._relief = c;
    this._reliefRange = { min: hmin, max: hmax };
    return c;
  }

  // 局部浮雕：放大后按 512 米瓦片补 4 米级高程采样，先画粗图，再在空闲回调中逐块补细。
  _tileHasExplored(exploration, wx, wz, tileSize) {
    if (!exploration?.isExploredAt) return false;
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
      if (exploration.isExploredAt(wx + tileSize * i / 2, wz + tileSize * j / 2)) return true;
    }
    return false;
  }

  _getDetailTile(tx, tz, exploration = null, version = 0) {
    const key = `${version}:${tx}:${tz}`;
    if (this._detailTiles.has(key)) {
      const cached = this._detailTiles.get(key);
      this._detailTiles.delete(key); this._detailTiles.set(key, cached);
      return cached;
    }
    if (!this.terrainData) return null;
    const N = 128, tileSize = 512;
    const c = document.createElement('canvas'); c.width = c.height = N;
    const g = c.getContext('2d');
    const img = g.createImageData(N, N), d = img.data;
    const range = this._reliefRange || { min: 0, max: 1 };
    const elevSpan = (range.max - range.min) || 1;
    const wx0 = -HALF_WORLD + tx * tileSize, wz0 = -HALF_WORLD + tz * tileSize;
    const step = tileSize / N;
    for (let j = 0; j < N; j++) {
      const z = wz0 + (j + 0.5) * step;
      for (let i = 0; i < N; i++) {
        const x = wx0 + (i + 0.5) * step;
        const sm = this.terrainData.sample(x, z);
        const e = clamp((sm.h - range.min) / elevSpan, 0, 1);
        const shade = clamp(0.68 + (-sm.dx * 0.72 - sm.dz * 0.72) * 1.15, 0.28, 1.5);
        const ink = clamp((1.45 - shade) / 1.2, 0, 1) * 0.88;
        const o = (j * N + i) * 4;
        const lift = 1 - e * 0.06;
        d[o] = clamp((244 * (1 - ink) + 138 * ink) * lift, 0, 255);
        d[o + 1] = clamp((234 * (1 - ink) + 106 * ink) * lift, 0, 255);
        d[o + 2] = clamp((214 * (1 - ink) + 68 * ink) * lift, 0, 255);
        // 瓦片本身按 32 m 探索格裁透明，避免高清纹理在未探索区透出矩形边界。
        d[o + 3] = (!exploration?.isExploredAt || exploration.isExploredAt(x, z)) ? 255 : 0;
      }
    }
    g.putImageData(img, 0, 0);
    if (this._detailTiles.size >= 64) this._detailTiles.delete(this._detailTiles.keys().next().value);
    this._detailTiles.set(key, c);
    return c;
  }

  _scheduleDetailTiles() {
    if (this._detailTimer || !this._detailPending.size) return;
    this._detailTimer = setTimeout(() => {
      this._detailTimer = 0;
      if (!this.isOpenFlag || !this._detailPending.size) return;
      const key = this._detailPending.values().next().value;
      this._detailPending.delete(key);
      const [version, tx, tz] = key.split(':').map(Number);
      const state = this.getState();
      this._getDetailTile(tx, tz, state?.exploration || null, version);
      if (this.isOpenFlag && state) this._draw(state);
    }, 16);
  }

  _drawLocalDetail(ctx, state, view) {
    if (!state || !this.terrainData || this.zoom < 6) return;
    const tileSize = 512, tilesPerSide = EXPLORATION.worldSize / tileSize;
    const span = EXPLORATION.worldSize / this.zoom;
    const wx0 = this.centerX - span / 2, wz0 = this.centerZ - span / 2;
    const tx0 = clamp(Math.floor((wx0 + HALF_WORLD) / tileSize), 0, tilesPerSide - 1);
    const tx1 = clamp(Math.floor((wx0 + span + HALF_WORLD) / tileSize), 0, tilesPerSide - 1);
    const tz0 = clamp(Math.floor((wz0 + HALF_WORLD) / tileSize), 0, tilesPerSide - 1);
    const tz1 = clamp(Math.floor((wz0 + span + HALF_WORLD) / tileSize), 0, tilesPerSide - 1);
    for (let tz = tz0; tz <= tz1; tz++) for (let tx = tx0; tx <= tx1; tx++) {
      const wx = -HALF_WORLD + tx * tileSize, wz = -HALF_WORLD + tz * tileSize;
      if (!this._tileHasExplored(state.exploration, wx, wz, tileSize)) continue;
      const version = Number.isFinite(state.exploration?.version) ? state.exploration.version : 0;
      const key = `${version}:${tx}:${tz}`;
      if (this._detailTiles.has(key)) {
        const tile = this._getDetailTile(tx, tz, state.exploration, version);
        ctx.drawImage(tile, view.toX(wx), view.toY(wz), tileSize * view.scale, tileSize * view.scale);
      } else {
        this._detailPending.add(key);
      }
    }
    if (this._detailPending.size) this._scheduleDetailTiles();
  }

  // 标签避让：按优先级（当前车 > 追踪目标 > 其他任务 > 地名）尝试多个位置；
  // 碰撞时换位或加短引线，全部冲突则只保留标记形状，保证地图不堆字。
  _tagLayout(ctx, text, anchorX, anchorY, opts, occupied, clip) {
    ctx.font = `${opts.bold ? '700 ' : ''}12px ${FONT}`;
    const tw = ctx.measureText(text).width + 10;
    const th = 18;
    const { ox, oy, size } = clip;
    const candidates = [
      [anchorX + 10, anchorY - 14],
      [anchorX + 10, anchorY + 14],
      [anchorX - tw - 10, anchorY - 14],
      [anchorX - tw - 10, anchorY + 14],
      [anchorX - tw / 2, anchorY - 32],
      [anchorX - tw / 2, anchorY + 22],
      [anchorX + 10, anchorY - 40],
      [anchorX + 10, anchorY + 42],
    ];
    for (const [cx, cy] of candidates) {
      const tx = clamp(cx, ox + 4, Math.max(ox + 4, ox + size - tw - 4));
      const ty = clamp(cy, oy + 4, Math.max(oy + 4, oy + size - th - 4));
      const rect = { x: tx, y: ty, w: tw, h: th };
      const hit = occupied.some((o) => !(rect.x + rect.w + 3 < o.x || o.x + o.w + 3 < rect.x
        || rect.y + rect.h + 3 < o.y || o.y + o.h + 3 < rect.y));
      if (hit) continue;
      occupied.push(rect);
      const leader = Math.hypot((tx + tw / 2) - anchorX, (ty + th / 2) - anchorY) > 16;
      return { tx, ty, tw, th, leader };
    }
    return null;
  }

  _drawTags(ctx, tags, clip, reserved = []) {
    if (!tags.length) return;
    tags.sort((a, b) => a.priority - b.priority);
    const occupied = reserved.slice();
    for (const tag of tags) {
      const lay = this._tagLayout(ctx, tag.text, tag.x, tag.y, tag, occupied, clip);
      if (!lay) continue;
      if (lay.leader) {
        ctx.strokeStyle = 'rgba(74,55,34,.5)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(tag.x, tag.y);
        ctx.lineTo(lay.tx + lay.tw / 2, lay.ty + lay.th / 2);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(247,239,221,0.94)';
      ctx.fillRect(lay.tx, lay.ty, lay.tw, lay.th);
      ctx.strokeStyle = 'rgba(74,55,34,0.42)';
      ctx.lineWidth = 1;
      ctx.strokeRect(lay.tx + 0.5, lay.ty + 0.5, lay.tw - 1, lay.th - 1);
      ctx.fillStyle = tag.color || '#3d2c1c';
      ctx.font = `${tag.bold ? '700 ' : ''}12px ${FONT}`;
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(tag.text, lay.tx + 5, lay.ty + lay.th / 2 + 1);
    }
  }

  _draw(state) {
    if (!this.isOpenFlag || !state) return;
    const canvas = this.canvas;
    const wrap = canvas.parentElement;
    const w = Math.max(200, wrap.clientWidth), h = Math.max(200, wrap.clientHeight);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const ctx = canvas.getContext('2d');
    // 深墨台面 → 中央铺一张测绘图纸
    ctx.fillStyle = '#17110b';
    ctx.fillRect(0, 0, w, h);

    const size = Math.min(w, h) - 32;
    const ox = Math.round((w - size) / 2), oy = Math.round((h - size) / 2);
    const span = EXPLORATION.worldSize / this.zoom;
    const scale = size / span;
    const x0 = this.centerX - span / 2, z0 = this.centerZ - span / 2;
    const toX = (x) => ox + (x - x0) * scale;
    const toY = (z) => oy + (z - z0) * scale;
    this.view = { ox, oy, size, scale, x0, z0 };

    // 图纸投影
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 8;
    ctx.fillStyle = '#efe3cb';
    ctx.fillRect(ox, oy, size, size);
    ctx.restore();

    ctx.save();
    ctx.beginPath(); ctx.rect(ox, oy, size, size); ctx.clip();
    ctx.fillStyle = '#efe3cb'; ctx.fillRect(ox, oy, size, size);

    // 地形底图 + 探索迷雾
    const relief = this._ensureRelief();
    ctx.imageSmoothingEnabled = true;
    const dx = toX(-HALF_WORLD), dy = toY(-HALF_WORLD), ds = EXPLORATION.worldSize * scale;
    if (relief) ctx.drawImage(relief, dx, dy, ds, ds);
    this._drawLocalDetail(ctx, state, { toX, toY, scale });
    ctx.drawImage(this._drawFog(state.exploration), dx, dy, ds, ds);

    // 测绘方格网与边缘刻度
    ctx.strokeStyle = 'rgba(64,46,28,.14)'; ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const gx = ox + size * i / 4, gy = oy + size * i / 4;
      ctx.beginPath(); ctx.moveTo(gx + .5, oy); ctx.lineTo(gx + .5, oy + size);
      ctx.moveTo(ox, gy + .5); ctx.lineTo(ox + size, gy + .5); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(58,42,26,.5)';
    for (let i = 0; i <= 16; i++) {
      const t = ox + size * i / 16;
      const len = i % 4 === 0 ? 7 : 4;
      ctx.beginPath(); ctx.moveTo(t, oy); ctx.lineTo(t, oy + len);
      ctx.moveTo(t, oy + size); ctx.lineTo(t, oy + size - len);
      ctx.moveTo(ox, oy + size * i / 16); ctx.lineTo(ox + len, oy + size * i / 16);
      ctx.moveTo(ox + size, oy + size * i / 16); ctx.lineTo(ox + size - len, oy + size * i / 16); ctx.stroke();
    }

    // 任务标记与标签（主线圆点 / 可选三角 / 追踪菱形；形状+颜色双编码）
    const clip = { ox, oy, size };
    const tags = [];
    const ink = '#2a2118';
    for (const m of state.missions) {
      const marker = m.objectivePoint || m.position;
      if (!marker) continue;
      const done = m.status === MISSION_STATUS.COMPLETED;
      const optional = m.type === 'optional';
      const x = toX(marker.x), y = toY(marker.z);
      if (x < ox - 20 || x > ox + size + 20 || y < oy - 20 || y > oy + size + 20) continue;
      if (done) {
        ctx.fillStyle = 'rgba(92,116,88,.85)';
        ctx.strokeStyle = ink; ctx.lineWidth = 1.1;
        ctx.beginPath(); ctx.rect(x - 4, y - 4, 8, 8); ctx.fill(); ctx.stroke();
      } else if (m.tracked) {
        ctx.beginPath(); ctx.arc(x, y, 13, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(196,72,18,.78)'; ctx.lineWidth = 1.6; ctx.stroke();
        ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#d24f16'; ctx.strokeStyle = ink; ctx.lineWidth = 1.4;
        ctx.fillRect(-5.5, -5.5, 11, 11); ctx.strokeRect(-5.5, -5.5, 11, 11); ctx.restore();
      } else if (optional) {
        ctx.beginPath(); ctx.moveTo(x, y - 7); ctx.lineTo(x + 6.5, y + 5); ctx.lineTo(x - 6.5, y + 5); ctx.closePath();
        ctx.fillStyle = '#3f7f7a'; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 1.2; ctx.stroke();
      } else {
        ctx.beginPath(); ctx.arc(x, y, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = '#c9761f'; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 1.2; ctx.stroke();
      }
      if (this.zoom >= 2.2 || m.tracked) {
        const text = done ? `${m.title} · 已完成` : (m.tracked ? `${m.title} · 追踪中` : m.title);
        const color = done ? '#5e6657' : (m.tracked ? '#a8420e' : (optional ? '#2c6662' : '#3d2c1c'));
        tags.push({ text, x, y, color, bold: m.tracked, priority: m.tracked ? 1 : (done ? 4 : 2) });
      }
    }

    // 已探索到的真实地标名称（未探索区域不泄露）
    if (this.terrainData) {
      const missionPts = state.missions.flatMap((m) => [m.position, m.objectivePoint]).filter(Boolean);
      for (const pl of PLACES) {
        if (pl.id === 'start') continue;
        const p = placeXZ(pl, this.terrainData.meta);
        if (!state.exploration.isExploredAt?.(p.x, p.z)) continue;
        if (missionPts.some((m) => Math.hypot(m.x - p.x, m.z - p.z) < 40)) continue;
        const x = toX(p.x), y = toY(p.z);
        if (x < ox + 6 || x > ox + size - 6 || y < oy + 6 || y > oy + size - 6) continue;
        ctx.beginPath(); ctx.arc(x, y, 2.8, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(74,55,34,.7)'; ctx.fill();
        const name = T('place.' + pl.id) || pl.name;
        if (this.zoom >= 1.8) tags.push({ text: name, x, y, color: '#5e4a34', priority: 3 });
      }
    }

    // 两车位置：当前车墨色箭头 + 纸色描边，另一辆青蓝圆点
    for (const v of state.vehicles) {
      if (!v.known) continue;
      const x = toX(v.x), y = toY(v.z);
      if (x < ox - 20 || x > ox + size + 20 || y < oy - 20 || y > oy + size + 20) continue;
      if (v.current) {
        const yaw = v.yaw || 0;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.atan2(Math.sin(yaw), Math.cos(yaw)) * -1 + Math.PI);
        ctx.beginPath();
        ctx.moveTo(0, -10); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8); ctx.closePath();
        ctx.fillStyle = '#231910'; ctx.fill();
        ctx.strokeStyle = '#f7edda'; ctx.lineWidth = 1.8; ctx.stroke();
        ctx.restore();
        if (this.zoom >= 2.2) tags.push({ text: fmt('当前车辆'), x, y, color: '#231910', bold: true, priority: 0 });
      } else {
        ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2);
        ctx.fillStyle = v.unlocked ? '#1f5f86' : 'rgba(31,95,134,.35)';
        ctx.fill();
        ctx.strokeStyle = '#f7edda'; ctx.lineWidth = 1.2; ctx.stroke();
        if (this.zoom >= 2.2) tags.push({ text: `${v.name}${v.driveMode ? ` · ${v.driveMode}` : ''}`, x, y, color: '#1f5f86', priority: 2 });
      }
    }
    const reserved = [
      { x: 0, y: 0, w: 240, h: 34 },
      { x: 0, y: h - 108, w: 360, h: 108 },
      { x: ox + size - 52, y: oy + 2, w: 50, h: 62 },
      { x: ox + size - 178, y: oy + size - 58, w: 176, h: 56 },
    ];
    this._drawTags(ctx, tags, clip, reserved);

    // 指北针（右上角，墨线圈 + 橙针）
    const ncx = ox + size - 28, ncy = oy + 30;
    ctx.strokeStyle = 'rgba(64,46,28,.55)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(ncx, ncy, 13, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(ncx, ncy - 15); ctx.lineTo(ncx, ncy - 3); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(ncx - 4.5, ncy + 1); ctx.lineTo(ncx, ncy - 11); ctx.lineTo(ncx + 4.5, ncy + 1); ctx.closePath();
    ctx.fillStyle = '#a8420e'; ctx.fill();
    ctx.fillStyle = '#3d2c1c'; ctx.font = `700 10px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(fmt('北'), ncx, ncy + 6);

    // 动态比例尺（右下角，墨线 + 刻度）
    const nice = [100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];
    const barM = nice.find((d) => d * scale >= 70) || nice[nice.length - 1];
    const barPx = barM * scale;
    const bx = ox + size - 16 - barPx, by = oy + size - 16;
    const label = barM >= 1000 ? fmt('{v} 公里', { v: barM / 1000 }) : fmt('{v} 米', { v: barM });
    ctx.strokeStyle = 'rgba(247,239,221,.9)'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + barPx, by); ctx.stroke();
    ctx.strokeStyle = '#3d2c1c'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + barPx, by);
    ctx.moveTo(bx, by - 5); ctx.lineTo(bx, by + 5); ctx.moveTo(bx + barPx, by - 5); ctx.lineTo(bx + barPx, by + 5);
    ctx.moveTo(bx + barPx / 2, by - 3); ctx.lineTo(bx + barPx / 2, by + 3); ctx.stroke();
    ctx.font = `12px ${FONT}`; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
    ctx.fillStyle = '#3d2c1c'; ctx.fillText(label, bx + barPx, by - 8);
    ctx.restore();

    // 图框：双线墨框 + 四角角规
    ctx.strokeStyle = 'rgba(42,33,24,.75)'; ctx.lineWidth = 1.2;
    ctx.strokeRect(ox + 0.5, oy + 0.5, size - 1, size - 1);
    ctx.strokeStyle = 'rgba(42,33,24,.3)'; ctx.lineWidth = 1;
    ctx.strokeRect(ox + 4.5, oy + 4.5, size - 9, size - 9);
    ctx.strokeStyle = 'rgba(232,214,184,.55)'; ctx.lineWidth = 1;
    for (const [px, py, sx, sy] of [[ox, oy, -1, -1], [ox + size, oy, 1, -1], [ox, oy + size, -1, 1], [ox + size, oy + size, 1, 1]]) {
      ctx.beginPath(); ctx.moveTo(px + sx * 16, py); ctx.lineTo(px + sx * 6, py);
      ctx.moveTo(px, py + sy * 16); ctx.lineTo(px, py + sy * 6); ctx.stroke();
    }

    if (this.legend) {
      this.legend.innerHTML = '';
      const row = (...items) => {
        const r = el('div', 'legend-row');
        for (const [cls, text] of items) {
          const it = el('span', 'legend-item');
          it.append(el('span', 'legend-dot ' + cls), el('span', '', text));
          r.append(it);
        }
        return r;
      };
      this.legend.append(
        row(['explored', fmt('已探索地形')], ['fog', fmt('未探索迷雾')]),
        row(['main', fmt('主线任务')], ['optional', fmt('可选任务')], ['target', fmt('追踪目标')]),
        row(['car', fmt('当前车辆')], ['other', fmt('另一辆车')]),
        el('div', 'legend-note', fmt('不提供自动寻路')),
      );
    }
  }

  render() {
    if (!this.isOpenFlag) return;
    const state = this.getState();
    if (!state) return;
    if (this._needCenter) this._centerOnCurrent(state);
    this._buildSide(state);
    this._draw(state);
  }
}
