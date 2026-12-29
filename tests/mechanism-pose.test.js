import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mechanismPose, stageProgress } from '../public/js/mechanism-pose.js';

test('机构分段：M02 阀轮、表针与出口板依次到位', () => {
  const p0 = mechanismPose('M02', 0);
  assert.deepEqual(p0, { wheel: 0, needle: 0, reflector: 0 });
  const early = mechanismPose('M02', 0.1);
  assert.ok(early.wheel > 0 && early.needle === 0 && early.reflector === 0);
  const mid = mechanismPose('M02', 0.65);
  assert.equal(mid.wheel, 1);
  assert.ok(mid.needle > 0 && mid.needle < 1);
  assert.equal(mid.reflector, 0);
  const late = mechanismPose('M02', 0.8);
  assert.equal(late.wheel, 1);
  assert.equal(late.needle, 1);
  assert.ok(late.reflector > 0 && late.reflector < 1);
  assert.deepEqual(mechanismPose('M02', 1), { wheel: 1, needle: 1, reflector: 1 });
});

test('机构分段：M03 手轮、连杆与指示片按 55/85/100 顺序完成', () => {
  const p = mechanismPose('M03', 0.5);
  assert.ok(p.wheel > 0.9 && p.lever === 0 && p.indicator === 0);
  const q = mechanismPose('M03', 0.7);
  assert.equal(q.wheel, 1);
  assert.ok(q.lever > 0 && q.lever < 1);
  assert.equal(q.indicator, 0);
  const r = mechanismPose('M03', 0.95);
  assert.equal(r.lever, 1);
  assert.ok(r.indicator > 0 && r.indicator < 1);
  assert.deepEqual(mechanismPose('M03', 1), { wheel: 1, lever: 1, indicator: 1 });
});

test('机构进度对非法值与反向阶段保持安全', () => {
  assert.equal(stageProgress(NaN, 0, 1), 0);
  assert.equal(stageProgress(-2, 0, 1), 0);
  assert.equal(stageProgress(2, 0, 1), 1);
  assert.equal(stageProgress(0.5, 0.8, 0.2), 0);
  assert.deepEqual(mechanismPose('M01', 0.4), { flip: 0.4, roofFlag: 0.4 });
  assert.deepEqual(mechanismPose('unknown', 2), { wheel: 1, lever: 1, indicator: 1, needle: 1, reflector: 1, flip: 1, roofFlag: 1 });
});