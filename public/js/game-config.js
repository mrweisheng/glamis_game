// 顶层画质配置与出生点常量。
export const QUALITY = {
  // Tuned for an RTX 5090 class GPU
  // 极高预设：降低阴影与高度梯度贴图分辨率，显存占用约减半，避免 8GB 级笔记本显卡在桌面合成器/虚拟显示器环境下触发黑屏。
  ultra: { pixelRatio: Math.min(window.devicePixelRatio || 1, 2), shadow: 4096, shadowBox: 90, patchRes: 128, leafSize: 16, lodRange0: 52, gradRes: 4096, sunShadowRes: 4096, deformRes: 4096, deformTexel: 0.035, farRes: 4096, farTexel: 0.13, grains: 60000, dust: 8000, msaa: true, aniso: 16 },
  high: { pixelRatio: Math.min(window.devicePixelRatio || 1, 1.5), shadow: 4096, shadowBox: 80, patchRes: 64, leafSize: 16, lodRange0: 40, gradRes: 4096, sunShadowRes: 2048, deformRes: 2048, deformTexel: 0.06, farRes: 2048, farTexel: 0.2, grains: 30000, dust: 4500, msaa: true, aniso: 8 },
  low: { pixelRatio: 1, shadow: 2048, shadowBox: 60, patchRes: 32, leafSize: 16, lodRange0: 32, gradRes: 2048, sunShadowRes: 1024, deformRes: 1024, deformTexel: 0.1, farRes: 2048, farTexel: 0.22, grains: 8000, dust: 1200, msaa: false, aniso: 4 },
};

export const SPAWN = { x: 940, z: -800 };

export function resolveQuality(params, settings) {
  return QUALITY[params.get('q')] ? params.get('q') : (QUALITY[settings.quality] ? settings.quality : 'high');
}
