// 全屏探索地图：已探索地形轮廓 + 未探索淡黑雾、已发现任务标记、两车位置与任务/车辆侧栏。
// 打开时由主程序暂停世界；不画路线、不自动寻路、不显示未发现的可选任务。
import { t as T, tr } from './i18n.js';
import { EXPLORATION } from './exploration.js';
import { MISSION_STATUS } from './mission-status.js';

const HALF_WORLD = EXPLORATION.worldSize / 2;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

export class MapView {
  constructor(options = {}) {
    this.root = options.root || document.getElementById('map');
    this.canvas = options.canvas || document.getElementById('map-canvas');
    this.side = options.side || document.getElementById('map-side');
    this.legend = options.legend || document.getElementById('map-legend');
    this.getState = typeof options.getState === 'function' ? options.getState : () => null;
    this.onSound = typeof options.onSound === 'function' ? options.onSound : null;
    this.isOpenFlag = false;
    this.focusIndex = 0;
    this.groupIndex = 0;
    this._fog = null;
    this._padPrev = {};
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
    this.render();
  }

  close() {
    if (!this.isOpenFlag) return;
    this.isOpenFlag = false;
    this.root.classList.remove('open');
    this._sound('back');
  }

  toggle(force) {
    const next = force ?? !this.isOpenFlag;
    if (next) this.open(); else this.close();
    return this.isOpenFlag;
  }

  // ---------- 侧栏 ----------
  _buildSide(state) {
    const side = this.side;
    side.innerHTML = '';
    side.append(el('h2', '', T('map.title')));

    const tracked = state.missions.find((m) => m.tracked) || null;
    side.append(el('h3', '', T('map.currentTask')));
    if (tracked) {
      const card = el('div', 'map-item tracked');
      card.append(el('strong', '', tracked.title));
      card.append(el('small', '', tracked.objective));
      if (Number.isFinite(tracked.distanceM)) card.append(el('small', '', T('mission.distance', { d: state.formatDistance(tracked.distanceM) })));
      side.append(card);
    } else {
      side.append(el('div', 'map-item', T('hud.noTracked')));
      side.append(el('div', 'menu-note', T('mission.noTrackedText')));
    }

    const groups = [
      { key: 'main', title: T('mission.tabMain'), items: state.missions.filter((m) => m.type === 'main' && m.status !== MISSION_STATUS.COMPLETED) },
      { key: 'optional', title: T('mission.tabOptional'), items: state.missions.filter((m) => m.type === 'optional' && m.status !== MISSION_STATUS.COMPLETED) },
      { key: 'done', title: T('mission.tabCompleted'), items: state.missions.filter((m) => m.status === MISSION_STATUS.COMPLETED) },
    ];
    this.groups = [];
    for (const group of groups) {
      side.append(el('h3', '', group.title));
      if (!group.items.length) {
        side.append(el('div', 'menu-note', group.key === 'done' ? T('mission.emptyCompleted') : T('mission.emptyOptional')));
        continue;
      }
      const start = this.groups.length ? this.groups[this.groups.length - 1].end : 0;
      const buttons = [];
      for (const m of group.items) {
        const b = el('button', 'map-item');
        b.type = 'button';
        b.append(el('strong', '', m.title));
        b.append(el('small', '', m.tracked ? T('mission.trackedBadge') : (m.status === MISSION_STATUS.COMPLETED ? T('mission.completedStatus') : T('mission.available'))));
        if (m.landmark) b.append(el('small', '', T('mission.landmark', { name: m.landmark })));
        if (m.status !== MISSION_STATUS.COMPLETED) {
          b.onclick = () => { state.onTrack?.(m.id); this.render(); };
        } else {
          b.disabled = true;
        }
        side.append(b);
        buttons.push(b);
      }
      this.groups.push({ key: group.key, start, end: start + buttons.length, buttons });
    }

    side.append(el('h3', '', T('map.vehiclesHeader')));
    const vehicleButtons = [];
    for (const v of state.vehicles) {
      const b = el('button', 'map-item');
      b.type = 'button';
      b.append(el('strong', '', v.name));
      b.append(el('small', '', v.current ? T('map.currentVehicle') : (v.unlocked ? T('vehicle.switch') : T('map.lockedVehicle'))));
      if (v.driveMode) b.append(el('small', '', v.driveMode));
      if (!v.unlocked) {
        b.disabled = true;
        b.append(el('small', '', T('map.vehicleLockedHint')));
      } else if (v.current) {
        b.disabled = true;
      } else {
        b.onclick = () => { state.onSwitchVehicle?.(v.id); this.close(); };
      }
      side.append(b);
      vehicleButtons.push(b);
    }
    const vStart = this.groups.length ? this.groups[this.groups.length - 1].end : 0;
    this.groups.push({ key: 'vehicles', start: vStart, end: vStart + vehicleButtons.length, buttons: vehicleButtons });

    const closeBtn = el('button', 'map-item', T('map.close'));
    closeBtn.type = 'button';
    closeBtn.onclick = () => { state.onClose?.(); this.close(); };
    side.append(closeBtn);
    const cStart = this.groups.length ? this.groups[this.groups.length - 1].end : 0;
    this.groups.push({ key: 'close', start: cStart, end: cStart + 1, buttons: [closeBtn] });

    this.focusables = [...side.querySelectorAll('.map-item')];
    this._applyFocus();
    side.append(el('div', 'menu-note', T('map.legend.hint')));
  }

  _applyFocus() {
    if (!this.focusables || !this.focusables.length) return;
    const idx = Math.max(0, Math.min(this.focusables.length - 1, this.focusIndex));
    this.focusIndex = idx;
    this.focusables.forEach((b, i) => b.classList.toggle('focus', i === idx));
    const target = this.focusables[idx];
    if (target && typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'nearest' });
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
    this.groupIndex = (this.groupIndex + delta + n) % n;
    const group = this.groups[this.groupIndex];
    const firstEnabled = group.buttons.findIndex((b) => !b.disabled);
    this.focusIndex = group.start + Math.max(0, firstEnabled);
    this._applyFocus();
    this._sound('move');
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
      case 'Enter': case 'Space': this._activate(); return true;
      case 'Escape': case 'Backspace': this.close(); this.getState()?.onClose?.(); return true;
      default: return false;
    }
  }

  // 手柄：十字键/左摇杆移动，A 确认，B 返回。
  handlePad(gp) {
    if (!this.isOpenFlag || !gp) return false;
    const prev = this._padPrev[gp.index] || (this._padPrev[gp.index] = {});
    const down = (i) => !!gp.buttons[i]?.pressed;
    const axis = (i) => (Math.abs(gp.axes[i] || 0) > 0.6 ? Math.sign(gp.axes[i]) : 0);
    const edge = (name, now) => { const was = prev[name]; prev[name] = now; return now && !was; };
    if (edge('up', down(12) || axis(1) < 0)) this._move(-1);
    if (edge('down', down(13) || axis(1) > 0)) this._move(1);
    if (edge('left', down(14) || axis(0) < 0)) this._moveGroup(-1);
    if (edge('right', down(15) || axis(0) > 0)) this._moveGroup(1);
    if (edge('confirm', down(0))) this._activate();
    if (edge('back', down(1))) { this.close(); this.getState()?.onClose?.(); }
    return true;
  }

  // ---------- 画布 ----------
  _drawFog(exploration) {
    const n = exploration.gridSize;
    if (!this._fog) {
      this._fog = document.createElement('canvas');
      this._fog.width = n; this._fog.height = n;
    }
    const ctx = this._fog.getContext('2d');
    const img = ctx.createImageData(n, n);
    const bitmap = exploration.bitmap;
    for (let i = 0; i < bitmap.length; i++) {
      const explored = bitmap[i] === 1;
      const o = i * 4;
      img.data[o] = explored ? 196 : 12;
      img.data[o + 1] = explored ? 152 : 9;
      img.data[o + 2] = explored ? 104 : 7;
      img.data[o + 3] = explored ? 255 : 235;
    }
    ctx.putImageData(img, 0, 0);
    return this._fog;
  }

  render() {
    if (!this.isOpenFlag) return;
    const state = this.getState();
    if (!state) return;
    this._buildSide(state);

    const canvas = this.canvas;
    const wrap = canvas.parentElement;
    const w = Math.max(200, wrap.clientWidth), h = Math.max(200, wrap.clientHeight);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#0b0705';
    ctx.fillRect(0, 0, w, h);

    const size = Math.min(w, h) - 24;
    const ox = (w - size) / 2, oy = (h - size) / 2;
    const scale = size / EXPLORATION.worldSize;
    const toX = (x) => ox + (x + HALF_WORLD) * scale;
    const toY = (z) => oy + (z + HALF_WORLD) * scale;

    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this._drawFog(state.exploration), ox, oy, size, size);
    ctx.strokeStyle = 'rgba(255,207,122,.25)';
    ctx.strokeRect(ox, oy, size, size);

    // 已发现任务标记（未发现的可选任务不显示）
    for (const m of state.missions) {
      if (!m.position) continue;
      const done = m.status === MISSION_STATUS.COMPLETED;
      const x = toX(m.position.x), y = toY(m.position.z);
      ctx.beginPath();
      ctx.arc(x, y, m.tracked ? 6 : 4, 0, Math.PI * 2);
      ctx.fillStyle = done ? 'rgba(160,160,160,.6)' : (m.tracked ? '#ff7a3c' : '#ffcf7a');
      ctx.fill();
      if (m.tracked) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke(); }
    }

    // 两车位置：当前车带朝向箭头，另一辆仅在已解锁且位置已知时显示
    for (const v of state.vehicles) {
      if (!v.known) continue;
      const x = toX(v.x), y = toY(v.z);
      if (v.current) {
        const yaw = v.yaw || 0;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.atan2(Math.sin(yaw), Math.cos(yaw)) * -1 + Math.PI);
        ctx.beginPath();
        ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7); ctx.closePath();
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(x, y, 5, 0, Math.PI * 2);
        ctx.fillStyle = v.unlocked ? '#7cd4ff' : 'rgba(124,212,255,.35)';
        ctx.fill();
      }
    }

    // 指北与 1 km 比例尺
    ctx.fillStyle = '#ffcf7a';
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText(T('map.north'), ox + size - 18, oy + 16);
    const km = 1000 * scale;
    ctx.strokeStyle = '#ffcf7a';
    ctx.beginPath();
    ctx.moveTo(ox + 12, oy + size - 12); ctx.lineTo(ox + 12 + km, oy + size - 12);
    ctx.stroke();
    ctx.fillText(T('map.scale'), ox + 16, oy + size - 18);

    if (this.legend) {
      this.legend.innerHTML = '';
      this.legend.append(
        el('div', '', `${T('map.legend.explored')} · ${T('map.legend.fog')}`),
        el('div', '', `${T('map.legend.current')} · ${T('map.legend.other')}`),
        el('div', '', `${T('map.legend.task')} · ${T('map.legend.tracked')}`),
        el('div', '', T('map.noRoute')),
      );
    }
  }
}
