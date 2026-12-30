// Radar: heading-up minimap with a shaded-relief view of the dunes and a blip
// for every sandrail in range, including the optional local demo vehicles.
import { dune } from './terrain-data.js';
import { fmt } from './text.js';

export class Radar {
  constructor(canvas, terrain) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.range = 600; // metres from centre to edge
    this.terrain = terrain;
    this.reduceMotion = false;
    this.buildRelief();
  }

  buildRelief() {
    const T = this.terrain, N = 2048, src = T.fineN, step = src / N;
    const c = document.createElement('canvas'); c.width = c.height = N;
    const g = c.getContext('2d'), img = g.createImageData(N, N), d = img.data;
    const H = T.fine, cell = T.fineCell * step;
    // DEM plus the procedural dunes, one height per radar pixel
    const G = new Float32Array(N * N), half = T.fineSize / 2;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      G[j * N + i] = H[Math.min(src - 1, Math.round(j * step)) * src + Math.min(src - 1, Math.round(i * step))] + dune((i + 0.5) * cell - half, (j + 0.5) * cell - half).h;
    }
    const at = (i, j) => G[Math.min(N - 1, Math.max(0, j)) * N + Math.min(N - 1, Math.max(0, i))];
    let hmin = 1e9, hmax = -1e9;
    for (let k = 0; k < H.length; k += 97) { hmin = Math.min(hmin, H[k]); hmax = Math.max(hmax, H[k]); }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const dx = (at(i + 1, j) - at(i - 1, j)) / (2 * cell), dz = (at(i, j + 1) - at(i, j - 1)) / (2 * cell);
      // light from the north-west
      const shade = Math.max(0, Math.min(1, 0.62 + (-dx * 0.7 - dz * 0.7) * 1.6 / Math.sqrt(1 + dx * dx + dz * dz)));
      const e = (at(i, j) - hmin) / (hmax - hmin);
      const o = (j * N + i) * 4;
      d[o] = (120 + 110 * e) * shade; d[o + 1] = (92 + 80 * e) * shade; d[o + 2] = (62 + 48 * e) * shade; d[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    this.relief = c; this.reliefN = N; this.reliefM = T.fineSize / N; // metres per pixel
  }

  // me: { x, z, fx, fz }, blips: [{ x, z, color, kind }]
  draw(me, blips) {
    const cv = this.cv, g = this.ctx;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const css = cv.clientWidth;
    if (cv.width !== Math.round(css * dpr)) { cv.width = cv.height = Math.round(css * dpr); }
    const W = cv.width, R = W / 2 - 3 * dpr, cx = W / 2, cy = W / 2;
    const s = R / this.range; // px per metre
    const rot = -Math.PI / 2 - Math.atan2(me.fz, me.fx); // heading-up
    g.clearRect(0, 0, W, W);
    g.save();
    g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.clip();
    g.fillStyle = '#2a1f15'; g.fillRect(0, 0, W, W);
    g.translate(cx, cy); g.rotate(rot);
    // relief: world (x,z) -> pixel ((x + size/2)/m, (z + size/2)/m)
    const half = this.terrain.fineSize / 2, m = this.reliefM;
    g.globalAlpha = 0.9;
    g.imageSmoothingEnabled = true;
    g.drawImage(this.relief, (-half - me.x) * s, (-half - me.z) * s, this.reliefN * m * s, this.reliefN * m * s);
    g.globalAlpha = 1;
    // north tick
    g.restore();
    g.save();
    g.translate(cx, cy);
    // range rings
    g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = dpr;
    for (const f of [0.33, 0.66]) { g.beginPath(); g.arc(0, 0, R * f, 0, Math.PI * 2); g.stroke(); }
    g.beginPath(); g.moveTo(-R, 0); g.lineTo(R, 0); g.moveTo(0, -R); g.lineTo(0, R); g.stroke();
    // sweep（暖琥珀扫描，和仪表菜单同一冷暖；减少动态时关闭）
    const nowSec = performance.now() / 1000;
    const t = nowSec * 1.4;
    if (!this.reduceMotion) {
      const grad = g.createConicGradient ? g.createConicGradient(t, 0, 0) : null;
      if (grad) {
        grad.addColorStop(0, 'rgba(242,182,90,0.24)'); grad.addColorStop(0.14, 'rgba(242,182,90,0)'); grad.addColorStop(1, 'rgba(242,182,90,0)');
        g.fillStyle = grad; g.beginPath(); g.arc(0, 0, R, 0, Math.PI * 2); g.fill();
      }
    }
    // blips
    const cr = Math.cos(rot), sr = Math.sin(rot);
    for (const b of blips) {
      const dx = (b.x - me.x) * s, dz = (b.z - me.z) * s;
      let px = dx * cr - dz * sr, py = dx * sr + dz * cr;
      const d = Math.hypot(px, py);
      const edge = d > R - 6 * dpr;
      if (edge) { px *= (R - 6 * dpr) / d; py *= (R - 6 * dpr) / d; }
      if (b.kind === 'target') {
        // 追踪目标：范围内菱形标记，范围外沿雷达边缘画橙色方向箭头（不画路线）
        const col = b.color || '#ff8a3c';
        g.fillStyle = col; g.strokeStyle = 'rgba(0,0,0,0.85)'; g.lineWidth = 1.8 * dpr;
        if (edge) {
          const a = Math.atan2(py, px);
          g.save(); g.translate(px, py); g.rotate(a);
          g.beginPath(); g.moveTo(8 * dpr, 0); g.lineTo(-5 * dpr, -5.5 * dpr); g.lineTo(-5 * dpr, 5.5 * dpr); g.closePath();
          g.fill(); g.stroke(); g.restore();
        } else {
          // 150 米内给追踪目标加一圈轻微脉冲，提示“快到了”
          const worldDist = Math.hypot(b.x - me.x, b.z - me.z);
          if (worldDist < 150) {
            const pulse = this.reduceMotion ? 0.55 : 0.35 + 0.35 * Math.sin(nowSec * 4.2);
            g.beginPath(); g.arc(px, py, (9 + (this.reduceMotion ? 0 : 1.8 * Math.sin(nowSec * 4.2))) * dpr, 0, Math.PI * 2);
            g.strokeStyle = `rgba(255,138,60,${pulse.toFixed(2)})`; g.lineWidth = 1.5 * dpr; g.stroke();
          }
          g.save(); g.translate(px, py); g.rotate(Math.PI / 4);
          g.beginPath(); g.rect(-5 * dpr, -5 * dpr, 10 * dpr, 10 * dpr); g.fill();
          g.strokeStyle = '#fff'; g.lineWidth = 1.4 * dpr; g.stroke(); g.restore();
        }
        continue;
      }
      g.fillStyle = b.color; g.strokeStyle = 'rgba(0,0,0,0.8)'; g.lineWidth = 1.5 * dpr;
      g.beginPath();
      if (edge) {
        // arrow on the rim pointing toward an out-of-range car
        const a = Math.atan2(py, px);
        g.save(); g.translate(px, py); g.rotate(a);
        g.moveTo(5 * dpr, 0); g.lineTo(-4 * dpr, -4 * dpr); g.lineTo(-4 * dpr, 4 * dpr); g.closePath();
        g.fill(); g.stroke(); g.restore();
      } else if (b.kind === 'player') {
        g.rect(px - 4.5 * dpr, py - 4.5 * dpr, 9 * dpr, 9 * dpr); g.fill(); g.stroke();
      } else {
        g.arc(px, py, 4.5 * dpr, 0, Math.PI * 2); g.fill(); g.stroke();
      }
    }
    // me: arrow at centre
    g.fillStyle = '#ffffff'; g.strokeStyle = '#000'; g.lineWidth = 1.5 * dpr;
    g.beginPath(); g.moveTo(0, -8 * dpr); g.lineTo(6 * dpr, 7 * dpr); g.lineTo(0, 3 * dpr); g.lineTo(-6 * dpr, 7 * dpr); g.closePath(); g.fill(); g.stroke();
    // 30° 罗盘刻度（随车头旋转）+ 北向标记
    const na = rot - Math.PI / 2; // world north is -z
    g.strokeStyle = 'rgba(246,239,226,0.34)'; g.lineWidth = 1 * dpr;
    for (let k = 0; k < 12; k++) {
      const a = na + k * Math.PI / 6;
      const major = k % 3 === 0;
      const r0 = R - (major ? 7 : 4) * dpr, r1 = R - 1 * dpr;
      g.beginPath(); g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); g.stroke();
    }
    const nx = Math.cos(na) * (R - 15 * dpr), ny = Math.sin(na) * (R - 15 * dpr);
    g.font = `bold ${11 * dpr}px "Microsoft YaHei", "PingFang SC", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#ffd58f'; g.fillText(fmt('北'), nx, ny);
    g.restore();
    // rim：琥珀细边 + 内圈发丝线
    g.strokeStyle = 'rgba(242,182,90,0.55)'; g.lineWidth = 1.6 * dpr;
    g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = 'rgba(246,239,226,0.12)'; g.lineWidth = 1 * dpr;
    g.beginPath(); g.arc(cx, cy, R - 5 * dpr, 0, Math.PI * 2); g.stroke();
  }
}
