// 全屏探索地图：已探索地形浮雕 + 未探索淡黑雾、已发现任务标记、两车位置与任务/车辆侧栏。
// 打开时由主程序暂停世界；不画路线、不自动寻路、不显示未发现的可选任务。
// 默认聚焦玩家周边约 4 km 范围，支持滚轮缩放、拖动平移与键盘 +/-/Home。
import { fmt, t as T } from './text.js';
import { PLACES, placeXZ } from './places.js';
import { EXPLORATION } from './exploration.js';
import { MISSION_STATUS } from './mission-status.js';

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
    this._bindCanvas();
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
    this._needCenter = true;
    this.render();
  }

  close() {
    if (!this.isOpenFlag) return;
    this.isOpenFlag = false;
    this.root.classList.remove('open');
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

  _centerOnCurrent(state) {
    const cur = state?.vehicles?.find((v) => v.current);
    if (cur) { this.centerX = cur.x; this.centerZ = cur.z; }
    this.zoom = 4;
    this._clampCenter();
    this._needCenter = false;
  }

  // ---------- 侧栏 ----------
  _buildSide(state) {
    const side = this.side;
    const previousKey = this._focusKey;
    side.innerHTML = '';
    side.append(el('h2', '', fmt('地图')));
    this.focusables = [];
    this.groups = [];

    const tracked = state.missions.find((m) => m.tracked) || null;
    side.append(el('h3', '', fmt('当前任务')));
    if (tracked) {
      const card = el('div', 'map-item tracked');
      card.append(el('strong', '', tracked.title));
      card.append(el('small', '', tracked.objective));
      if (Number.isFinite(tracked.distanceM)) card.append(el('small', '', fmt('距离 {d}', { d: state.formatDistance(tracked.distanceM) })));
      side.append(card);
    } else {
      side.append(el('div', 'map-item', fmt('无追踪任务')));
      side.append(el('div', 'menu-note', fmt('打开地图或任务页选择一条主线任务。')));
    }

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
        const b = el('button', 'map-item');
        b.type = 'button';
        b.dataset.focusKey = `mission:${m.id}`;
        b.append(el('strong', '', m.title));
        b.append(el('small', '', m.tracked ? fmt('当前追踪') : (m.status === MISSION_STATUS.COMPLETED ? fmt('已完成') : fmt('可追踪'))));
        if (m.landmark) b.append(el('small', '', fmt('地标：{name}', { name: m.landmark })));
        if (m.status !== MISSION_STATUS.COMPLETED) {
          b.onclick = () => {
            this._focusKey = `mission:${m.id}`;
            state.onTrack?.(m.id);
            const next = this.getState();
            if (next) { this._buildSide(next); this._draw(next); }
          };
        } else {
          b.disabled = true;
        }
        side.append(b);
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
      b.append(el('strong', '', v.name));
      b.append(el('small', '', v.current ? fmt('当前车辆') : (v.unlocked ? fmt('切换车辆') : fmt('皮卡未解锁'))));
      if (v.driveMode) b.append(el('small', '', v.driveMode));
      if (!v.unlocked) {
        b.disabled = true;
        b.append(el('small', '', fmt('完成北杆通电解锁')));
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

    const closeBtn = el('button', 'map-item', fmt('返回'));
    closeBtn.type = 'button';
    closeBtn.dataset.focusKey = 'close';
    closeBtn.onclick = () => { state.onClose?.(); this.close(); };
    side.append(closeBtn);
    const cStart = this.focusables.length;
    this.focusables.push(closeBtn);
    this.groups.push({ key: 'close', start: cStart, end: cStart + 1, buttons: [closeBtn] });

    if (previousKey) this._focusKey = previousKey;
    if (!this._focusKey && tracked) this._focusKey = `mission:${tracked.id}`;
    this._applyFocus();
    side.append(el('div', 'menu-note', fmt('滚轮缩放 · 拖动平移 · 方向键移动焦点 · Enter 追踪或切车 · Esc 返回')));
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

  // 返回 true 表示按键已被地图消费。
  handleKey(e) {
    if (!this.isOpenFlag) return false;
    switch (e.code) {
      case 'ArrowUp': case 'KeyW': this._move(-1); return true;
      case 'ArrowDown': case 'KeyS': this._move(1); return true;
      case 'ArrowLeft': case 'KeyA': this._moveGroup(-1); return true;
      case 'ArrowRight': case 'KeyD': this._moveGroup(1); return true;
      case 'Equal': case 'NumpadAdd': this._zoomCenter(1.3); return true;
      case 'Minus': case 'NumpadSubtract': this._zoomCenter(1 / 1.3); return true;
      case 'Home': { const st = this.getState(); if (st) { this._centerOnCurrent(st); this._draw(st); } return true; }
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
      // 未探索区域：深色淡黑雾（保留约 15% 的粗轮廓可见）；已探索区域：完全透明，露出地形浮雕。
      img.data[o] = 10; img.data[o + 1] = 7; img.data[o + 2] = 5;
      img.data[o + 3] = explored ? 0 : 200;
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
      // 西北方向光照的 hillshade，让沙丘脊线与碗地在地图上可读
      const shade = clamp(0.68 + (-DX[k] * 0.72 - DZ[k] * 0.72) * 1.15, 0.28, 1.5);
      const o = k * 4;
      d[o] = clamp((128 + 104 * e) * shade, 0, 255);
      d[o + 1] = clamp((100 + 82 * e) * shade, 0, 255);
      d[o + 2] = clamp((66 + 56 * e) * shade, 0, 255);
      d[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    this._relief = c;
    return c;
  }

  _drawTag(ctx, text, x, y, { color = '#ffcf7a', bold = false, clip }) {
    ctx.font = `${bold ? '700 ' : ''}12px ${FONT}`;
    const tw = ctx.measureText(text).width;
    const th = 18;
    let tx = x;
    const { ox, oy, size } = clip;
    tx = clamp(tx, ox + 6, Math.max(ox + 6, ox + size - tw - 10));
    const ty = clamp(y - th / 2, oy + 6, Math.max(oy + 6, oy + size - th - 6));
    ctx.fillStyle = 'rgba(14,9,6,0.82)';
    ctx.fillRect(tx - 5, ty, tw + 10, th);
    ctx.strokeStyle = 'rgba(255,207,122,0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(tx - 5 + 0.5, ty + 0.5, tw + 9, th - 1);
    ctx.fillStyle = color;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(text, tx, ty + th / 2 + 1);
  }

  _draw(state) {
    if (!this.isOpenFlag || !state) return;
    const canvas = this.canvas;
    const wrap = canvas.parentElement;
    const w = Math.max(200, wrap.clientWidth), h = Math.max(200, wrap.clientHeight);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#0b0705';
    ctx.fillRect(0, 0, w, h);

    const size = Math.min(w, h) - 24;
    const ox = (w - size) / 2, oy = (h - size) / 2;
    const span = EXPLORATION.worldSize / this.zoom;
    const scale = size / span;
    const x0 = this.centerX - span / 2, z0 = this.centerZ - span / 2;
    const toX = (x) => ox + (x - x0) * scale;
    const toY = (z) => oy + (z - z0) * scale;
    this.view = { ox, oy, size, scale, x0, z0 };

    ctx.save();
    ctx.beginPath(); ctx.rect(ox, oy, size, size); ctx.clip();
    ctx.fillStyle = '#15100b'; ctx.fillRect(ox, oy, size, size);

    // 地形底图 + 探索迷雾
    const relief = this._ensureRelief();
    ctx.imageSmoothingEnabled = true;
    const dx = toX(-HALF_WORLD), dy = toY(-HALF_WORLD), ds = EXPLORATION.worldSize * scale;
    if (relief) ctx.drawImage(relief, dx, dy, ds, ds);
    ctx.drawImage(this._drawFog(state.exploration), dx, dy, ds, ds);

    // 任务标记与标签
    const clip = { ox, oy, size };
    for (const m of state.missions) {
      const marker = m.objectivePoint || m.position;
      if (!marker) continue;
      const done = m.status === MISSION_STATUS.COMPLETED;
      const x = toX(marker.x), y = toY(marker.z);
      if (x < ox - 20 || x > ox + size + 20 || y < oy - 20 || y > oy + size + 20) continue;
      ctx.beginPath();
      ctx.arc(x, y, m.tracked ? 6.5 : 4.5, 0, Math.PI * 2);
      ctx.fillStyle = done ? 'rgba(160,170,160,.65)' : (m.tracked ? '#ff7a3c' : '#ffcf7a');
      ctx.fill();
      ctx.strokeStyle = m.tracked ? '#fff' : 'rgba(0,0,0,.7)';
      ctx.lineWidth = m.tracked ? 2 : 1.2;
      ctx.stroke();
      if (m.tracked) {
        ctx.beginPath(); ctx.arc(x, y, 12, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,122,60,.85)'; ctx.lineWidth = 1.5; ctx.stroke();
      }
      if (this.zoom >= 2.2 || m.tracked) {
        const text = done ? `${m.title} · 已完成` : (m.tracked ? `${m.title} · 追踪中` : m.title);
        const color = done ? '#b9c9b9' : (m.tracked ? '#ffb37a' : '#ffcf7a');
        this._drawTag(ctx, text, x + 10, y - 14, { color, bold: m.tracked, clip });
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
        ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(220,196,150,.75)'; ctx.fill();
        const name = T('place.' + pl.id) || pl.name;
        if (this.zoom >= 1.8) this._drawTag(ctx, name, x + 8, y + 12, { color: '#d8c7a8', clip });
      }
    }

    // 两车位置：当前车带朝向箭头，另一辆在已解锁且位置已知时显示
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
        ctx.fillStyle = '#ffffff'; ctx.fill();
        ctx.strokeStyle = '#000'; ctx.lineWidth = 1.4; ctx.stroke();
        ctx.restore();
        if (this.zoom >= 2.2) this._drawTag(ctx, fmt('当前车辆'), x + 10, y + 14, { color: '#ffffff', clip });
      } else {
        ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2);
        ctx.fillStyle = v.unlocked ? '#7cd4ff' : 'rgba(124,212,255,.35)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.lineWidth = 1.2; ctx.stroke();
        if (this.zoom >= 2.2) this._drawTag(ctx, v.name, x + 10, y + 14, { color: '#9fe0ff', clip });
      }
    }

    // 指北与动态比例尺
    ctx.fillStyle = '#ffcf7a';
    ctx.font = `700 12px ${FONT}`; ctx.textAlign = 'right'; ctx.textBaseline = 'top';
    ctx.fillText(fmt('北'), ox + size - 10, oy + 8);
    const nice = [100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];
    const barM = nice.find((d) => d * scale >= 70) || nice[nice.length - 1];
    const barPx = barM * scale;
    const bx = ox + 14, by = oy + size - 14;
    const label = barM >= 1000 ? fmt('{v} 公里', { v: barM / 1000 }) : fmt('{v} 米', { v: barM });
    ctx.strokeStyle = 'rgba(0,0,0,.75)'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + barPx, by); ctx.stroke();
    ctx.strokeStyle = '#ffcf7a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + barPx, by); ctx.moveTo(bx, by - 5); ctx.lineTo(bx, by + 5); ctx.moveTo(bx + barPx, by - 5); ctx.lineTo(bx + barPx, by + 5); ctx.stroke();
    ctx.font = `12px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
    ctx.fillStyle = 'rgba(0,0,0,.75)'; ctx.fillText(label, bx + 2, by - 7);
    ctx.fillStyle = '#ffcf7a'; ctx.fillText(label, bx + 1, by - 8);
    ctx.restore();

    // 地图边框
    ctx.strokeStyle = 'rgba(255,207,122,.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(ox + 0.5, oy + 0.5, size - 1, size - 1);

    if (this.legend) {
      this.legend.innerHTML = '';
      this.legend.append(
        el('div', '', `${fmt('已探索地形')} · ${fmt('未探索迷雾')}`),
        el('div', '', `${fmt('当前车辆')} · ${fmt('另一辆车')}`),
        el('div', '', `${fmt('已发现任务')} · ${fmt('追踪目标')}`),
        el('div', '', fmt('不提供自动寻路')),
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
