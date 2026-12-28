import test from 'node:test';
import assert from 'node:assert/strict';
import { TrackLog, TrackPen, REC, KEEP_S, nowS } from '../public/js/track-log.js';

function record(x, z, t = nowS()) {
  const r = new Float32Array(REC);
  r[0] = x; r[1] = z; r[2] = x + 1; r[3] = z; r[4] = 0.2; r[15] = t;
  return r;
}

test('车辙：无 IndexedDB 时退化为会话内记录，并仍能按区域查询', () => {
  const tlog = new TrackLog();
  let tiles = 0;
  tlog.onTile = () => { tiles++; };
  tlog.update(1, [{ x: 0, z: 0 }]);
  assert.ok(tlog.tiles.size > 0);
  assert.ok(tiles > 0);
  const r = record(10, 20);
  tlog.addOwn(r);
  const found = [];
  tlog.forEachIn(9, 19, 12, 21, (a, o) => found.push([a[o], a[o + 1]]));
  assert.deepEqual(found, [[10, 20]]);
});

test('车辙：超过 48 小时的记录会被清理并标记为待写回', () => {
  const tlog = new TrackLog();
  const old = record(10, 20, nowS() - KEEP_S - 10);
  const fresh = record(11, 20, nowS());
  tlog.addOwn(old);
  tlog.addOwn(fresh);
  const tile = [...tlog.tiles.values()][0];
  assert.equal(tile.n, 2);
  assert.equal(tlog.expire(), true);
  assert.equal(tile.n, 1);
  assert.equal(tile.a[0], 11);
  assert.equal(tile.dirty, true);
});

test('车辙轨迹笔：连续压痕合并成一条线段，抬轮时收尾', () => {
  const pen = new TrackPen();
  const s = new Float32Array(REC);
  s[0] = 0; s[1] = 0; s[2] = 0; s[3] = 0; s[4] = 0.2; s[6] = 0.03; s[8] = 0; s[9] = 0; s[12] = 0;
  assert.equal(pen.feed(s, 1), null);
  s[0] = 0.05; s[1] = 0; s[2] = 0.95; s[3] = 0; s[4] = 0.2; s[6] = 0.04; s[8] = 0.05; s[9] = 0.95; s[12] = 0;
  const out = pen.feed(s, 0.5);
  assert.ok(out);
  assert.equal(out.length, REC);
  assert.ok(out[15] > 0);
  assert.ok(Math.abs(out[2] - 0.95) < 1e-6);
  const last = pen.lift();
  assert.equal(last, null);
});
