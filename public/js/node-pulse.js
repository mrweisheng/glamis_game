// 节点扩散动画（0.8～1.2 s）：在叠加画布上以节点中心为圆心画一圈扩散环，只播放一次。
// 不改动 3D 着色器；动画结束后由主程序调用 exploration.commitNode() 写入探索位图。
// 世界暂停时主程序不调用 update()，动画随之冻结，恢复后继续。

const clamp01 = (v) => (v < 0 ? 0 : (v > 1 ? 1 : v));

export class NodePulse {
  // project(x, y, z) → { x, y, visible }（CSS 像素）；getRight() → 相机右方向单位向量
  constructor({ canvas = null, project = null, getRight = null } = {}) {
    this.canvas = canvas;
    this.project = typeof project === 'function' ? project : null;
    this.getRight = typeof getRight === 'function' ? getRight : null;
    this.active = null;
    this._dirty = false;
  }

  isActive() { return !!this.active; }

  play({ x, y = 0, z, radiusM, durationSec = 1, onDone = null } = {}) {
    if (!Number.isFinite(x) || !Number.isFinite(z) || !(radiusM > 0)) return false;
    // 同一时间只播一个：上一个必须先结算，保证位图不会漏写。
    if (this.active) this._finish();
    this.active = {
      x, y, z, radiusM,
      durationSec: Math.min(1.2, Math.max(0.8, Number.isFinite(durationSec) ? durationSec : 1)),
      elapsed: 0,
      onDone: typeof onDone === 'function' ? onDone : null,
    };
    return true;
  }

  update(dt) {
    if (!this.active) {
      if (this._dirty) this._clear();
      return;
    }
    this.active.elapsed += Number.isFinite(dt) && dt > 0 ? dt : 0;
    const p = clamp01(this.active.elapsed / this.active.durationSec);
    this._draw(p);
    this._dirty = true;
    if (p >= 1) this._finish();
  }

  // 立即结束当前动画并结算（切车或再次触发时使用）
  finish() { if (this.active) this._finish(); }

  // 丢弃当前动画且不结算（读档时使用：探索位图以存档为准）
  cancel() { this.active = null; this._clear(); }

  _finish() {
    const a = this.active;
    this.active = null;
    this._clear();
    if (a && a.onDone) a.onDone();
  }

  _clear() {
    this._dirty = false;
    const c = this.canvas;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, c.width, c.height);
  }

  _draw(p) {
    const c = this.canvas;
    if (!c || !this.project) return;
    const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    const w = c.clientWidth || 0, h = c.clientHeight || 0;
    if (!w || !h) return;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const a = this.active;
    const center = this.project(a.x, a.y, a.z);
    if (!center || !center.visible) return;
    const right = this.getRight ? this.getRight() : { x: 1, y: 0, z: 0 };
    const edge = this.project(a.x + right.x * a.radiusM, a.y + right.y * a.radiusM, a.z + right.z * a.radiusM);
    const maxR = edge && edge.visible
      ? Math.hypot(edge.x - center.x, edge.y - center.y)
      : Math.min(w, h) * 0.4;
    const r = Math.max(2, maxR * (1 - (1 - p) ** 2));   // 缓出：先快后慢
    const alpha = (1 - p) * 0.85;

    ctx.beginPath();
    ctx.arc(center.x, center.y, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,207,122,${(alpha * 0.12).toFixed(3)})`;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = `rgba(255,207,122,${alpha.toFixed(3)})`;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(center.x, center.y, r * 0.6, 0, Math.PI * 2);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = `rgba(255,255,255,${(alpha * 0.6).toFixed(3)})`;
    ctx.stroke();
  }
}
