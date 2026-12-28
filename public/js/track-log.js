// 本地车辙记录：沙地车压进沙里的每条车辙都按短线段记录保存。
// 本次会话内保存在内存，并按 64 米地图块写入浏览器本地 IndexedDB，保留 48 小时；
// 不联网、不写入服务端，换浏览器或清除站点数据后才会丢失。
//
// 记录布局（16 个浮点数）：
//  0 x0, 1 z0, 2 x1, 3 z1, 4 halfW, 5 bermW, 6 depth, 7 berm, 8 d0, 9 d1,
//  10 paddle, 11 slip, 12 type (0 paddle, 1 ribbed front), 13 churn, 14 sink, 15 time (s since EPOCH)
export const REC = 16;
export const TILE = 64;                       // 米
export const KEEP_S = 48 * 3600;              // 车辙保留 48 小时
export const EPOCH = Date.UTC(2026, 0, 1) / 1000;
export const nowS = () => Date.now() / 1000 - EPOCH;
export const tileKey = (tx, tz) => tx * 65536 + tz;

const LOAD_R = 340;   // 每辆本地车辆周围保持可用的地图块半径（米）
const DB_NAME = 'glamis-tracks';
const DB_STORE = 'tiles';
const FLUSH_S = 2;    // 每隔几秒把改动的地图块写入本地存储

function openDb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    let req;
    try { req = indexedDB.open(DB_NAME, 1); } catch { resolve(null); return; }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE, { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

function idbGet(db, key) {
  return new Promise((resolve) => {
    try {
      const req = db.transaction(DB_STORE, 'readonly').objectStore(DB_STORE).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}

function idbPut(db, value) {
  return new Promise((resolve) => {
    try {
      const req = db.transaction(DB_STORE, 'readwrite').objectStore(DB_STORE).put(value);
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
    } catch { resolve(false); }
  });
}

function idbDelete(db, key) {
  return new Promise((resolve) => {
    try {
      const req = db.transaction(DB_STORE, 'readwrite').objectStore(DB_STORE).delete(key);
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
    } catch { resolve(false); }
  });
}

class Tile {
  constructor(tx, tz) { this.tx = tx; this.tz = tz; this.a = new Float32Array(REC * 64); this.n = 0; this.state = 0; this.raster = false; this.dirty = false; }
  push(r, o = 0) {
    if ((this.n + 1) * REC > this.a.length) { const b = new Float32Array(this.a.length * 2); b.set(this.a); this.a = b; }
    this.a.set(r.subarray ? r.subarray(o, o + REC) : r.slice(o, o + REC), this.n * REC); this.n++;
  }
}

export class TrackLog {
  constructor() {
    this.tiles = new Map();
    this.onTile = null;        // (tile) 地图块可用时回调
    this._checkT = 0;
    this._flushT = 0;
    this._hasIDB = typeof indexedDB !== 'undefined';
    this._dbReady = openDb().then((db) => {
      this._db = db;
      if (db) this._pruneExpired(db);
      return db;
    });
  }

  _tile(tx, tz, create) {
    const k = tileKey(tx, tz);
    let t = this.tiles.get(k);
    if (!t && create) { t = new Tile(tx, tz); this.tiles.set(k, t); }
    return t;
  }
  static tileOf(r, o = 0) { return [Math.floor((r[o] + r[o + 2]) * 0.5 / TILE), Math.floor((r[o + 1] + r[o + 3]) * 0.5 / TILE)]; }

  // 本地车辆刚刚压出的一段车辙（已实时绘制）
  addOwn(r) {
    const [tx, tz] = TrackLog.tileOf(r);
    const t = this._tile(tx, tz, true);
    t.push(r);
    t.dirty = true;
  }

  // 与矩形相交的地图块里的全部记录
  forEachIn(x0, z0, x1, z1, fn) {
    const m = 4;
    const tx0 = Math.floor((x0 - m) / TILE), tx1 = Math.floor((x1 + m) / TILE);
    const tz0 = Math.floor((z0 - m) / TILE), tz1 = Math.floor((z1 + m) / TILE);
    for (let tz = tz0; tz <= tz1; tz++) for (let tx = tx0; tx <= tx1; tx++) {
      const t = this.tiles.get(tileKey(tx, tz));
      if (!t || !t.n) continue;
      const a = t.a;
      for (let i = 0; i < t.n; i++) {
        const p = i * REC;
        if (Math.max(a[p], a[p + 2]) < x0 - 1 || Math.min(a[p], a[p + 2]) > x1 + 1 || Math.max(a[p + 1], a[p + 3]) < z0 - 1 || Math.min(a[p + 1], a[p + 3]) > z1 + 1) continue;
        fn(a, p);
      }
    }
  }

  // 保持车辆附近的地图块可用；首次进入的地图块从浏览器本地存储读取旧车辙
  update(dt, cars) {
    this._flushT += dt;
    if (this._flushT >= FLUSH_S) { this._flushT = 0; this._flushDirty(); }
    this._checkT += dt;
    if (this._checkT < 0.5) return;
    this._checkT = 0;
    for (const c of cars) {
      const tx0 = Math.floor((c.x - LOAD_R) / TILE), tx1 = Math.floor((c.x + LOAD_R) / TILE);
      const tz0 = Math.floor((c.z - LOAD_R) / TILE), tz1 = Math.floor((c.z + LOAD_R) / TILE);
      for (let tz = tz0; tz <= tz1; tz++) for (let tx = tx0; tx <= tx1; tx++) {
        const t = this._tile(tx, tz, true);
        if (t.state !== 0) continue;
        if (!this._hasIDB) { t.state = 2; this.onTile?.(t); continue; }
        t.state = 1;
        this._loadTile(t);
      }
    }
  }

  _loadTile(t) {
    this._dbReady.then(async (db) => {
      if (db) {
        const rec = await idbGet(db, tileKey(t.tx, t.tz));
        if (rec && rec.data) {
          const stored = new Float32Array(rec.data);
          const cut = nowS() - KEEP_S;
          const keep = [];
          for (let i = 0; i + REC <= stored.length; i += REC) if (stored[i + 15] >= cut) keep.push(stored.subarray(i, i + REC));
          if (keep.length) {
            const suffix = t.a.slice(0, t.n * REC);
            const arr = new Float32Array((keep.length * REC) + suffix.length);
            let o = 0;
            for (const r of keep) { arr.set(r, o); o += REC; }
            arr.set(suffix, o);
            t.a = arr; t.n = keep.length + t.n;
          }
          if (keep.length * REC !== stored.length) t.dirty = true;
        }
      }
      t.state = 2;
      this.onTile?.(t);
    });
  }

  // 每两秒把改动过的地图块写入本地 IndexedDB；只保存 48 小时内的记录
  _flushDirty() {
    if (!this._hasIDB) return;
    const cut = nowS() - KEEP_S;
    const jobs = [];
    for (const t of this.tiles.values()) {
      if (!t.dirty) continue;
      t.dirty = false;
      let j = 0;
      for (let i = 0; i < t.n; i++) if (t.a[i * REC + 15] >= cut) { if (i !== j) t.a.copyWithin(j * REC, i * REC, (i + 1) * REC); j++; }
      if (j !== t.n) { t.n = j; t.raster = false; }
      jobs.push({ t, n: t.n });
    }
    if (!jobs.length) return;
    this._dbReady.then(async (db) => {
      if (!db) return;
      let writes = 0;
      for (const { t, n } of jobs) {
        if (writes >= 8) break;
        const key = tileKey(t.tx, t.tz);
        if (!n) await idbDelete(db, key);
        else await idbPut(db, { key, data: t.a.slice(0, n * REC).buffer });
        writes++;
      }
    });
  }

  // 首次打开本地数据库时清理已过期地图块
  _pruneExpired(db) {
    try {
      const tx = db.transaction(DB_STORE, 'readwrite');
      const store = tx.objectStore(DB_STORE);
      const req = store.openCursor();
      const cut = nowS() - KEEP_S;
      req.onsuccess = () => {
        const cur = req.result;
        if (!cur) return;
        const rec = cur.value;
        const a = new Float32Array(rec.data || new ArrayBuffer(0));
        let keep = 0;
        for (let i = 0; i + REC <= a.length; i += REC) if (a[i + 15] >= cut) keep++;
        if (!keep) cur.delete();
        else if (keep * REC !== a.length) {
          const out = new Float32Array(keep * REC);
          let o = 0;
          for (let i = 0; i + REC <= a.length; i += REC) if (a[i + 15] >= cut) { out.set(a.subarray(i, i + REC), o); o += REC; }
          cur.update({ key: rec.key, data: out.buffer });
        }
        cur.continue();
      };
    } catch { /* 本地存储不可用时只保留会话内车辙 */ }
  }

  expire() {
    const cut = nowS() - KEEP_S;
    let changed = false;
    for (const t of this.tiles.values()) {
      let j = 0;
      for (let i = 0; i < t.n; i++) if (t.a[i * REC + 15] >= cut) { if (i !== j) t.a.copyWithin(j * REC, i * REC, (i + 1) * REC); j++; }
      if (j !== t.n) { t.n = j; changed = true; t.dirty = true; }
    }
    return changed;
  }
}

// Turns a wheel's per-frame stamps into ~1 m segments worth keeping.
export class TrackPen {
  constructor() { this.on = false; this.r = new Float32Array(REC); }
  // s: the stamp drawn this frame (deform record layout); returns a finished record or null
  feed(s, maxLen) {
    const r = this.r;
    if (!this.on) { r.set(s); r[0] = s[2]; r[1] = s[3]; r[8] = s[9]; this.on = true; return null; }
    r[2] = s[2]; r[3] = s[3]; r[9] = s[9];
    for (const k of [6, 7, 10, 11, 13, 14]) if (s[k] > r[k]) r[k] = s[k];
    r[4] = s[4]; r[5] = s[5]; r[12] = s[12];
    const dx = r[2] - r[0], dz = r[3] - r[1], len = Math.hypot(dx, dz);
    if (len < 0.05) return null;
    // done when long enough, or when the wheel turns away from the segment's line
    const hx = s[2] - s[0], hz = s[3] - s[1], hl = Math.hypot(hx, hz);
    const bend = hl > 1e-3 ? 1 - (dx * hx + dz * hz) / (len * hl) : 0;
    if (len >= maxLen || bend > 0.006 || len > 4) return this._emit(s);
    return null;
  }
  // wheel left the ground: finish what's there
  lift() { const out = this.on && Math.hypot(this.r[2] - this.r[0], this.r[3] - this.r[1]) > 0.05 ? this._emit(null) : null; this.on = false; return out; }
  _emit(s) {
    const out = this.r.slice();
    out[15] = nowS();
    if (s) { this.r.set(s); this.r[0] = s[2]; this.r[1] = s[3]; this.r[8] = s[9]; } else this.on = false;
    return out;
  }
}
