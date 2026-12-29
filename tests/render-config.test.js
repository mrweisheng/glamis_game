import test from 'node:test';
import assert from 'node:assert/strict';
import { QUALITY, resolveRenderPixelRatio, shouldCreateCockpitPointLight } from '../public/js/game-config.js';

test('画质预算：三档均声明有限像素预算，高/低档采用报告候选值', () => {
  assert.equal(QUALITY.high.pixelBudget, 3.7e6);
  assert.equal(QUALITY.low.pixelBudget, 1.5e6);
  for (const q of Object.values(QUALITY)) {
    assert.ok(Number.isFinite(q.pixelBudget) && q.pixelBudget > 0);
    assert.ok(Number.isFinite(q.pixelRatio) && q.pixelRatio > 0);
  }
});

test('渲染像素倍率：按视口面积、请求缩放和设备上限取最小值', () => {
  // 1440×900、高画质 DPR 1.5：约 2.91 百万像素，低于 3.7 百万预算，保持 1.5。
  const wide = resolveRenderPixelRatio({ width: 1440, height: 900, basePixelRatio: 1.5, requestedScale: 1, pixelBudget: 3.7e6 });
  assert.ok(Math.abs(wide - 1.5) < 1e-6);
  // 1080p、ss=2：请求 3.0，预算只允许 sqrt(3.7M / 2.0736M) ≈ 1.336。
  const capped = resolveRenderPixelRatio({ width: 1920, height: 1080, basePixelRatio: 1.5, requestedScale: 2, pixelBudget: 3.7e6 });
  assert.ok(Math.abs(capped - Math.sqrt(3.7e6 / (1920 * 1080))) < 1e-6);
  assert.ok(capped * capped * 1920 * 1080 <= 3.7e6 + 1);
  // 低画质 1080p：预算把 1.0 压到约 0.85，但 DOM 字号不受影响。
  const low = resolveRenderPixelRatio({ width: 1920, height: 1080, basePixelRatio: 1, requestedScale: 1, pixelBudget: 1.5e6 });
  assert.ok(low < 1 && low > 0.8);
  assert.ok(low * low * 1920 * 1080 <= 1.5e6 + 1);
  // 小窗口请求 ss=2 时由 maxPixelRatio 封顶，避免低分辨率下无意义超采样。
  const small = resolveRenderPixelRatio({ width: 320, height: 200, basePixelRatio: 1.5, requestedScale: 2, pixelBudget: 3.7e6, maxPixelRatio: 2 });
  assert.equal(small, 2);
});

test('渲染像素倍率：非法尺寸/缩放/预算安全回落到有限正数', () => {
  const bad = resolveRenderPixelRatio({ width: NaN, height: -1, basePixelRatio: 0, requestedScale: Infinity, pixelBudget: -5 });
  assert.ok(Number.isFinite(bad) && bad > 0);
  const tiny = resolveRenderPixelRatio({ width: 16384, height: 16384, basePixelRatio: 2, requestedScale: 2, pixelBudget: 3.7e6 });
  assert.ok(tiny >= 0.1 && tiny * tiny * 16384 * 16384 <= 3.7e6 + 1);
});

test('皮卡风挡前视不创建零强度座舱点光，真正需要补光的车型仍保留入口', () => {
  assert.equal(shouldCreateCockpitPointLight({ id: 'pickup', cabin: null }), false);
  assert.equal(shouldCreateCockpitPointLight({ id: 'pro', cabin: { intensity: 3 } }), false);
  assert.equal(shouldCreateCockpitPointLight({ id: 'future-car', cabin: null }), true);
});
