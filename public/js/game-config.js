// 顶层画质配置、像素预算与出生点常量。
import { INITIAL_SPAWN } from './mission-data.js';
const DEVICE_DPR = typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio) && window.devicePixelRatio > 0
  ? window.devicePixelRatio
  : 1;

export const QUALITY = {
  // 极高预设：在保留高细节的同时用绘制像素预算封顶，避免高 DPR + 渲染缩放把显存压爆。
  ultra: { pixelRatio: Math.min(DEVICE_DPR, 2), pixelBudget: 4.8e6, shadow: 4096, shadowBox: 90, patchRes: 128, leafSize: 16, lodRange0: 52, gradRes: 4096, sunShadowRes: 4096, deformRes: 4096, deformTexel: 0.035, farRes: 4096, farTexel: 0.13, grains: 60000, dust: 8000, msaa: true, aniso: 16 },
  // 高预设：DPR 上限 1.5，1080p 以上或 ss>1 时按 370 万绘制像素预算自动收紧。
  high: { pixelRatio: Math.min(DEVICE_DPR, 1.5), pixelBudget: 3.7e6, shadow: 4096, shadowBox: 80, patchRes: 64, leafSize: 16, lodRange0: 40, gradRes: 4096, sunShadowRes: 2048, deformRes: 2048, deformTexel: 0.06, farRes: 2048, farTexel: 0.2, grains: 30000, dust: 4500, msaa: true, aniso: 8 },
  // 低预设：150 万绘制像素预算，优先保住物理、交互和界面文字清晰度。
  low: { pixelRatio: 1, pixelBudget: 1.5e6, shadow: 2048, shadowBox: 60, patchRes: 32, leafSize: 16, lodRange0: 32, gradRes: 2048, sunShadowRes: 1024, deformRes: 1024, deformTexel: 0.1, farRes: 2048, farTexel: 0.22, grains: 8000, dust: 1200, msaa: false, aniso: 4 },
};

export const SPAWN = INITIAL_SPAWN;

// 皮卡当前只有风挡前视、没有真实座舱内饰；不创建仅靠可见性触发的零强度点光。
// 真正需要局部补光的车型应在未来拥有内饰后再显式接入固定灯预算，避免解锁帧新增灯数。
export function shouldCreateCockpitPointLight(model = {}) {
  return !model.cabin && model.id !== 'pickup';
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const finitePositive = (v, fallback) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : fallback);

// 渲染倍率 = min(请求倍率, sqrt(像素预算 / 视口面积), 设备尺寸上限允许倍率)。
// 所有输入都做有限正数校验，非法设置回落到默认倍率，不让 URL/滑杆值把画布变成 0 或 NaN。
export function resolveRenderPixelRatio({
  width,
  height,
  basePixelRatio = 1,
  requestedScale = 1,
  pixelBudget = 3.7e6,
  maxPixelRatio = 2,
} = {}) {
  const w = finitePositive(width, 1);
  const h = finitePositive(height, 1);
  const cap = clamp(finitePositive(maxPixelRatio, 2), 0.5, 4);
  const base = clamp(finitePositive(basePixelRatio, 1), 0.25, cap);
  const scale = clamp(finitePositive(requestedScale, 1), 0.25, 4);
  const budget = finitePositive(pixelBudget, 3.7e6);
  const budgetRatio = Math.sqrt(budget / (w * h));
  return Math.max(0.1, Math.min(base * scale, budgetRatio, cap));
}

export function resolveQuality(params, settings) {
  return QUALITY[params.get('q')] ? params.get('q') : (QUALITY[settings.quality] ? settings.quality : 'high');
}
