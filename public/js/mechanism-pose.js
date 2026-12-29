// 三站现场机构的绝对进度分段：不同部件不再按同一个线性进度同时转动。
// 纯数据模块，不依赖 three.js 或 DOM，供世界模型与自动测试共用。
const clamp01 = (v) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0);

export function stageProgress(progress, start, end) {
  const p = clamp01(progress);
  const a = Number.isFinite(start) ? start : 0;
  const b = Number.isFinite(end) ? end : 1;
  if (b <= a) return 0;
  return clamp01((p - a) / (b - a));
}

export function mechanismPose(missionId, progress) {
  const pr = clamp01(progress);
  if (missionId === 'M01') {
    return { flip: pr, roofFlag: pr };
  }
  if (missionId === 'M02') {
    // 阀轮先行 -> 管道建压、表针滞后进入工作区 -> 到位后才翻出口板。
    return {
      wheel: stageProgress(pr, 0, 0.62),
      needle: stageProgress(pr, 0.18, 0.78),
      reflector: stageProgress(pr, 0.72, 1),
    };
  }
  if (missionId === 'M03') {
    // 手轮 0～55%，连杆越过限位 55～85%，指示片最后合位 85～100%。
    return {
      wheel: stageProgress(pr, 0, 0.55),
      lever: stageProgress(pr, 0.55, 0.85),
      indicator: stageProgress(pr, 0.85, 1),
    };
  }
  return { wheel: pr, lever: pr, indicator: pr, needle: pr, reflector: pr, flip: pr, roofFlag: pr };
}