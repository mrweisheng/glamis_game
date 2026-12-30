// 探索位图与关键节点扩散：纯逻辑模块，不依赖 DOM / WebGL / 物理引擎。
// 口径：16×16 km 世界、32 m 网格、约 30 m 驾驶采样、约 150 m 轨迹周围点亮；
// 节点激活只登记并返回扩散动画，探索位图在动画结束后由 commitNode() 写入，每个节点只扩张一次；
// 传送 / 脱困 / 翻正 / 切车通过 markDiscontinuity() 强制断线。
import { NODE_RADIUS } from './mission-data.js';

export const EXPLORATION = Object.freeze({
  worldSize: 16384,
  cellSize: 32,
  gridSize: 512,
  sampleDistance: 30,
  trailRadius: 150,
  maxLinkDistance: 600,
  nodeRadius: NODE_RADIUS,
  nodeAnimationSec: 1.0,
});

const HALF_WORLD = EXPLORATION.worldSize / 2;
const GRID_N = EXPLORATION.gridSize;
const CELL = EXPLORATION.cellSize;

function clampInt(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

// 探索位图编码：rle-v1 = 三元组 [值, 长度低字节, 长度高字节]，只表达 0/1 两种格子。
// 未探索区（大片 0）与连续点亮区在真实存档里高度连续，压缩后字符数大幅下降；
// 旧存档的全量 base64 位图（无 bitmapEncoding）仍可读取，不做破坏性迁移。
export const BITMAP_ENCODING = Object.freeze({ RAW: 'raw-v1', RLE: 'rle-v1' });

export function encodeBitmapRle(bytes) {
  const out = [];
  let i = 0;
  while (i < bytes.length) {
    const v = bytes[i] ? 1 : 0;
    let run = 1;
    while (i + run < bytes.length && (bytes[i + run] ? 1 : 0) === v && run < 0xffff) run++;
    out.push(v, run & 0xff, (run >> 8) & 0xff);
    i += run;
  }
  return Uint8Array.from(out);
}

export function decodeBitmapRle(rle, expectedLength) {
  if (!(rle instanceof Uint8Array) || rle.length === 0 || rle.length % 3 !== 0) return null;
  let total = 0;
  for (let i = 1; i < rle.length; i += 3) total += rle[i] | (rle[i + 1] << 8);
  if (total !== expectedLength) return null;
  const out = new Uint8Array(total);
  let p = 0;
  for (let i = 0; i < rle.length; i += 3) {
    const v = rle[i] ? 1 : 0;
    const run = rle[i + 1] | (rle[i + 2] << 8);
    if (run === 0) return null;
    out.fill(v, p, p + run);
    p += run;
  }
  return out;
}

function bytesToBase64(bytes) {
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

function base64ToBytes(text) {
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(text, 'base64'));
  const bin = atob(text);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export class ExplorationMap {
  constructor(initial = null) {
    this.gridSize = GRID_N;
    this.bitmap = new Uint8Array(GRID_N * GRID_N);
    this.activeNodes = {};
    this.nodeHistory = {};
    this.lastSample = null;
    this.discontinuity = true;
    this.version = 0;
    if (initial) this.load(initial);
  }

  _cellIndex(x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return -1;
    const ix = Math.floor((x + HALF_WORLD) / CELL);
    const iz = Math.floor((z + HALF_WORLD) / CELL);
    if (ix < 0 || ix >= GRID_N || iz < 0 || iz >= GRID_N) return -1;
    return iz * GRID_N + ix;
  }

  _cellCenter(ix, iz) {
    return { x: -HALF_WORLD + (ix + 0.5) * CELL, z: -HALF_WORLD + (iz + 0.5) * CELL };
  }

  isExploredAt(x, z) {
    const i = this._cellIndex(x, z);
    return i >= 0 && this.bitmap[i] === 1;
  }

  getExploredCount() {
    let n = 0;
    for (let i = 0; i < this.bitmap.length; i++) n += this.bitmap[i];
    return n;
  }

  _revealCircle(cx, cz, radius) {
    if (!(radius > 0)) return 0;
    const minX = clampInt(Math.floor((cx - radius + HALF_WORLD) / CELL), 0, GRID_N - 1);
    const maxX = clampInt(Math.floor((cx + radius + HALF_WORLD) / CELL), 0, GRID_N - 1);
    const minZ = clampInt(Math.floor((cz - radius + HALF_WORLD) / CELL), 0, GRID_N - 1);
    const maxZ = clampInt(Math.floor((cz + radius + HALF_WORLD) / CELL), 0, GRID_N - 1);
    const r2 = radius * radius;
    let revealed = 0;
    for (let iz = minZ; iz <= maxZ; iz++) {
      const z = -HALF_WORLD + (iz + 0.5) * CELL;
      const dz = z - cz;
      for (let ix = minX; ix <= maxX; ix++) {
        const x = -HALF_WORLD + (ix + 0.5) * CELL;
        const dx = x - cx;
        if (dx * dx + dz * dz > r2) continue;
        const idx = iz * GRID_N + ix;
        if (!this.bitmap[idx]) { this.bitmap[idx] = 1; revealed++; }
      }
    }
    if (revealed > 0) this.version = (this.version || 0) + 1;
    return revealed;
  }

  // 沿线段周围按半径连续点亮，避免只点亮采样点所在的单个 32 m 网格。
  _revealCapsule(ax, az, bx, bz, radius) {
    if (!(radius > 0)) return 0;
    const minX = clampInt(Math.floor((Math.min(ax, bx) - radius + HALF_WORLD) / CELL), 0, GRID_N - 1);
    const maxX = clampInt(Math.floor((Math.max(ax, bx) + radius + HALF_WORLD) / CELL), 0, GRID_N - 1);
    const minZ = clampInt(Math.floor((Math.min(az, bz) - radius + HALF_WORLD) / CELL), 0, GRID_N - 1);
    const maxZ = clampInt(Math.floor((Math.max(az, bz) + radius + HALF_WORLD) / CELL), 0, GRID_N - 1);
    const vx = bx - ax, vz = bz - az;
    const len2 = vx * vx + vz * vz;
    const r2 = radius * radius;
    let revealed = 0;
    for (let iz = minZ; iz <= maxZ; iz++) {
      const z = -HALF_WORLD + (iz + 0.5) * CELL;
      for (let ix = minX; ix <= maxX; ix++) {
        const x = -HALF_WORLD + (ix + 0.5) * CELL;
        let t = len2 > 0 ? ((x - ax) * vx + (z - az) * vz) / len2 : 0;
        t = t < 0 ? 0 : (t > 1 ? 1 : t);
        const px = ax + vx * t, pz = az + vz * t;
        const dx = x - px, dz = z - pz;
        if (dx * dx + dz * dz > r2) continue;
        const idx = iz * GRID_N + ix;
        if (!this.bitmap[idx]) { this.bitmap[idx] = 1; revealed++; }
      }
    }
    if (revealed > 0) this.version = (this.version || 0) + 1;
    return revealed;
  }

  // 在传送 / 脱困 / 翻正 / 切车 / 新起点时调用；下一点只作为新锚点，不连线。
  markDiscontinuity() {
    this.discontinuity = true;
    this.lastSample = null;
  }

  recordDrivingPosition(x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return { connected: false, revealed: 0 };
    if (this.discontinuity || !this.lastSample) {
      this.discontinuity = false;
      this.lastSample = { x, z };
      return { connected: false, revealed: 0 };
    }
    const dx = x - this.lastSample.x, dz = z - this.lastSample.z;
    const dist = Math.hypot(dx, dz);
    if (dist > EXPLORATION.maxLinkDistance) {
      // 超长跳点默认按断点处理，避免把异常坐标当作真实驾驶轨迹。
      this.lastSample = { x, z };
      return { connected: false, revealed: 0 };
    }
    if (dist < EXPLORATION.sampleDistance) {
      return { connected: true, revealed: 0 };
    }
    const revealed = this._revealCapsule(
      this.lastSample.x, this.lastSample.z, x, z, EXPLORATION.trailRadius,
    );
    this.lastSample = { x, z };
    return { connected: true, revealed };
  }

  // 激活只登记节点并返回扩散动画；探索位图要等动画结束后由 commitNode() 写入。
  activateNode(nodeId, x, z, type = 'normal') {
    if (this.activeNodes[nodeId]) {
      return { activated: false, revealed: 0, radius: 0, animation: null, pending: false };
    }
    const radius = EXPLORATION.nodeRadius[type] ?? (Number.isFinite(type) ? type : 0);
    this.activeNodes[nodeId] = { type, x, z, radius, activatedAt: null, committed: radius <= 0 };
    this.nodeHistory[nodeId] = { type, x, z, radius };
    const animation = radius > 0
      ? { nodeId, x, z, radius, durationSec: EXPLORATION.nodeAnimationSec, played: true }
      : null;
    return { activated: true, revealed: 0, radius, animation, pending: radius > 0 };
  }

  // 扩散动画结束后写入探索位图；每个节点只扩张一次，重复调用不会重复扩张。
  commitNode(nodeId) {
    const node = this.activeNodes[nodeId];
    if (!node) return { committed: false, revealed: 0, radius: 0 };
    if (node.committed) return { committed: false, revealed: 0, radius: node.radius };
    const revealed = this._revealCircle(node.x, node.z, node.radius);
    node.committed = true;
    return { committed: true, revealed, radius: node.radius };
  }

  isNodeActive(nodeId) {
    return !!this.activeNodes[nodeId];
  }

  getActiveNodeIds() {
    return Object.keys(this.activeNodes);
  }

  serialize() {
    return {
      version: 1,
      worldSize: EXPLORATION.worldSize,
      cellSize: CELL,
      bitmapEncoding: BITMAP_ENCODING.RLE,
      bitmap: bytesToBase64(encodeBitmapRle(this.bitmap)),
      activeNodes: JSON.parse(JSON.stringify(this.activeNodes)),
    };
  }

  load(snapshot) {
    if (!snapshot || typeof snapshot !== 'object') return this;
    // 先清空旧世界，再按快照重建；不完整快照不得保留上一槽的探索与节点。
    this.bitmap = new Uint8Array(GRID_N * GRID_N);
    this.activeNodes = {};
    this.nodeHistory = {};
    this.lastSample = null;
    this.discontinuity = true;
    this.version = (this.version || 0) + 1;
    if (snapshot.worldSize && snapshot.worldSize !== EXPLORATION.worldSize) return this;
    if (snapshot.cellSize && snapshot.cellSize !== CELL) return this;
    let bytes = null;
    if (typeof snapshot.bitmap === 'string' && snapshot.bitmap.length > 0) {
      try {
        const raw = base64ToBytes(snapshot.bitmap);
        if (snapshot.bitmapEncoding === BITMAP_ENCODING.RLE) {
          bytes = decodeBitmapRle(raw, this.bitmap.length);
        } else if (snapshot.bitmapEncoding === undefined || snapshot.bitmapEncoding === BITMAP_ENCODING.RAW) {
          bytes = raw;
        }
      } catch { bytes = null; }
    } else if (Array.isArray(snapshot.bitmap)) {
      bytes = Uint8Array.from(snapshot.bitmap);
    } else if (snapshot.bitmap instanceof Uint8Array) {
      bytes = snapshot.bitmap;
    }
    if (!bytes || bytes.length !== this.bitmap.length) return this;
    this.bitmap = new Uint8Array(bytes);
    this.activeNodes = {};
    if (snapshot.activeNodes && typeof snapshot.activeNodes === 'object') {
      for (const [id, node] of Object.entries(snapshot.activeNodes)) {
        if (!node || !Number.isFinite(node.x) || !Number.isFinite(node.z)) continue;
        this.activeNodes[id] = {
          type: node.type || 'normal', x: node.x, z: node.z,
          radius: Number.isFinite(node.radius) ? node.radius : 0,
          activatedAt: node.activatedAt ?? null,
          committed: false,
        };
      }
    }
    // 读档不重播扩散动画，但已激活节点的位图必须补齐（例如存档时动画还没播完）。
    for (const node of Object.values(this.activeNodes)) {
      this._revealCircle(node.x, node.z, node.radius);
      node.committed = true;
    }
    // 读档后轨道从断点重新开始，下一次驾驶位置只作锚点，不生成连线。
    this.markDiscontinuity();
    return this;
  }

  static deserialize(snapshot) {
    return new ExplorationMap(snapshot);
  }
}

export function createExplorationMap(initial = null) {
  return new ExplorationMap(initial);
}

