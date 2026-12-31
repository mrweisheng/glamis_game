// 任务现场配方（数据驱动）：把“用哪个 GLB、按实例克隆哪些材质、发光与标签取哪个锚点、
// 机制节点叫什么名字、是否贴在既有地标上”从 world-props.js 的专用分支里抽出来。
//
// 新增主题点位时的推荐流程（详见 docs/世界资产与复用规范-v1.md）：
//   1. 在 blender/world_props/assets/ 下按资产契约建 GLB：静态网格命名为 <Asset>_Static，
//      导出 Anchor_Label / Anchor_Glow_0 / Anchor_Beacon 等锚点，可动件保留独立节点；
//   2. 在 world-assets.js 的 WORLD_ASSET_FILES 登记 GLB 路径；
//   3. 在 tools/world-assets-check.mjs 的 CONTRACT 登记 movable/dynamic/anchors；
//   4. 在下面的 SITE_RECIPES 按任务 ID 登记一条配方；
//   5. world-props.js 通过 siteRecipeFor(mission) 自动完成摆放、发光、标签与节点绑定，无需改 JS 逻辑。
//
// 机制角色（mechanism 的键）与 world-props.js 的 applyMechanism 对应：
//   wheel（本地 Z 自转）、leverPivot（本地 Z 扳动）、flip（本地 X 翻转）、needle（本地 Z）、
//   reflector（本地 Y 转向/翻面）、indicator（本地 Z 小幅摆动）、hinge（本地 Z 0→90°立起）、
//   sockOpen / sockFurled（按进度切换显示的风袋节点）。

export const SITE_RECIPE_DEFAULTS = Object.freeze({
  // 普通记录点（未单独登记的任务回退到此）
  normal: Object.freeze({
    archetype: 'waypoint-station',
    asset: 'siteNormal',
    isolate: ['LampGlow'],
    glow: Object.freeze({ anchors: ['Glow_0'], fallback: [[0, 3.23, -0.10]], color: 0xffb34d, scale: 2.6 }),
    label: Object.freeze({ anchor: 'Label', fallback: [0, 3.98, 0] }),
    mechanism: Object.freeze({}),
  }),
  // 设施点
  facility: Object.freeze({
    archetype: 'supply-station',
    asset: 'siteFacility',
    isolate: ['LampGlow'],
    glow: Object.freeze({ anchors: ['Glow_0'], fallback: [[0.05, 2.25, 0.34]], color: 0xffb34d, scale: 2.4 }),
    label: Object.freeze({ anchor: 'Label', fallback: [0, 4.55, 0] }),
    mechanism: Object.freeze({}),
  }),
});

export const SITE_RECIPES = Object.freeze({
  // ---------- 主线 ----------
  M04: Object.freeze({
    archetype: 'rail-sign-board',
    asset: 'railSignBoard',
    isolate: ['LampGlow', 'SignFace'],
    glow: { anchors: ['Glow_0'], fallback: [[0, 2.61, -0.28]], color: 0xffb34d, scale: 2.5 },
    label: { anchor: 'Label', fallback: [0, 3.65, 0] },
    faceMaps: { SignFace: 'railSign' },
    mechanism: { reflector: 'SignBoard', indicator: 'LockLever' },
  }),
  M05: Object.freeze({
    archetype: 'wind-sock-mast',
    asset: 'windSockMast',
    isolate: ['LampGlow'],
    glow: { anchors: ['Glow_0'], fallback: [[0, 2.77, 0.18]], color: 0xffb34d, scale: 2.4 },
    label: { anchor: 'Label', fallback: [0, 6.15, 0] },
    // Wheel 旋转收索；SockOpen/SockFurled 按进度切换显示，展开后由 update 按环境风摆动
    mechanism: { wheel: 'Wheel', sockFurled: 'SockFurled', sockOpen: 'SockOpen' },
  }),
  M06: Object.freeze({
    archetype: 'overlook-azimuth-frame',
    asset: 'overlookFrame',
    isolate: ['LampGlow', 'GaugeFace'],
    glow: { anchors: ['Glow_0'], fallback: [[-1.12, 2.87, -0.08]], color: 0xffb34d, scale: 2.4 },
    label: { anchor: 'Label', fallback: [0, 4.35, 0] },
    faceMaps: { GaugeFace: 'overlookDial' },
    mechanism: { wheel: 'Dial' },
    // 贴在奥斯本观景木台旁：以 landmarks.spots.osborne 为基准，前院右前偏移 [x, z]
    place: { landmark: 'osborne', offset: [3.54, -3.35] },
  }),

  // ---------- 可选 ----------
  O01: Object.freeze({
    archetype: 'old-mile-marker',
    asset: 'oldMileMarker',
    isolate: ['LampGlow', 'CatEye'],
    glow: { anchors: ['Glow_0'], fallback: [[1.52, 1.49, -0.66]], color: 0xffb34d, scale: 2.2 },
    label: { anchor: 'Label', fallback: [0, 3.05, 0] },
    mechanism: {},
  }),
  O02: Object.freeze({
    archetype: 'gauge-staff',
    asset: 'gaugeStaff',
    isolate: ['LampGlow'],
    glow: { anchors: ['Glow_0'], fallback: [[-0.86, 2.16, 0.05]], color: 0xffb34d, scale: 2.3 },
    label: { anchor: 'Label', fallback: [0, 3.25, 0] },
    // StaffTop 绕 Z 从折叠位立起；Latch 锁扣小幅摆动
    mechanism: { hinge: 'StaffTop', indicator: 'Latch' },
  }),
  O03: Object.freeze({
    archetype: 'cabin-power-kit',
    asset: 'cabinPowerKit',
    isolate: ['LampSegA', 'LampSegB', 'LampSegC'],
    // 三段灯（门廊/左屋檐/右屋檐与院灯）：完成前一律熄灭，过程里按进度依次亮起
    glow: { anchors: ['Glow_0', 'Glow_1', 'Glow_2'], fallback: [[0.36, 2.09, 2.58], [0, 2.72, 3.04], [2.55, 2.18, 4.63]], color: 0xffe2a8, scale: 2.6, doneColor: 0xffe2a8 },
    label: { anchor: 'Label', fallback: [0, 5.0, 2.2] },
    mechanism: { leverPivot: 'Lever' },
    segments: ['LampSegA', 'LampSegB', 'LampSegC'],
    glowRequiresDone: true,
    // 贴在道班房原地标上（本地坐标与 glamis_cabin 一致）
    place: { landmark: 'glamisflats', offset: [0, 0] },
  }),
  O04: Object.freeze({
    archetype: 'loop-board',
    asset: 'loopBoard',
    isolate: ['LampGlow', 'SignFace'],
    glow: { anchors: ['Glow_0'], fallback: [[-1.28, 2.87, -0.4]], color: 0xffb34d, scale: 2.4 },
    label: { anchor: 'Label', fallback: [0, 4.05, 0] },
    faceMaps: { SignFace: 'loopBoard' },
    mechanism: { reflector: 'LoopBoard', indicator: 'Pin' },
  }),
  O05: Object.freeze({
    archetype: 'twin-view-rock',
    asset: 'twinRock',
    isolate: [],
    glow: { anchors: [], fallback: [] },
    label: { anchor: 'Label', fallback: [0, 3.25, 0] },
    mechanism: {},
  }),
  O06: Object.freeze({
    archetype: 'gap-paddle',
    asset: 'gapPaddle',
    isolate: ['LampGlow', 'CatEye'],
    glow: { anchors: ['Glow_0'], fallback: [[0, 1.64, -0.22]], color: 0xffb34d, scale: 2.2 },
    label: { anchor: 'Label', fallback: [0, 2.95, 0] },
    mechanism: { reflector: 'Paddle' },
  }),
  O07: Object.freeze({
    archetype: 'lookback-frame',
    asset: 'lookbackFrame',
    isolate: [],
    glow: { anchors: [], fallback: [] },
    label: { anchor: 'Label', fallback: [0, 2.98, 0] },
    mechanism: {},
  }),
});

/** 取得某任务最终使用的站点配方（默认主题 + 任务覆写，glow/label 局部合并）。 */
export function siteRecipeFor(mission) {
  const kind = mission?.nodeType === 'facility' ? 'facility' : 'normal';
  const base = SITE_RECIPE_DEFAULTS[kind];
  const custom = SITE_RECIPES[mission?.id];
  if (!custom) return base;
  return {
    ...base,
    ...custom,
    glow: { ...base.glow, ...(custom.glow || {}) },
    label: { ...base.label, ...(custom.label || {}) },
    mechanism: { ...(custom.mechanism || {}) },
  };
}
