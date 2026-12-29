// 任务现场配方（数据驱动）：把“用哪个 GLB、按实例克隆哪些材质、发光与标签取哪个锚点、
// 机制节点叫什么名字”从 world-props.js 的专用分支里抽出来。
//
// 新增主题点位时的推荐流程（详见 docs/世界资产与复用规范-v1.md）：
//   1. 在 blender/world_props/assets/ 下按资产契约建 GLB：静态网格命名为 <Asset>_Static，
//      导出 Anchor_Label / Anchor_Glow_0 / Anchor_Beacon 等锚点，可动件保留独立节点；
//   2. 在 world-assets.js 的 WORLD_ASSET_FILES 登记 GLB 路径；
//   3. 在下面的 SITE_RECIPES 按任务 ID 登记一条配方；
//   4. world-props.js 通过 siteRecipeFor(mission) 自动完成摆放、发光、标签与节点绑定，无需改 JS 逻辑。
//
// 当前 M01 / M02 / M03 有专属的复杂机构与画布牌面，仍由 world-props.js 的专用工厂构建；
// 其余站点以及后续地图扩展的普通/主题点位走这里。

export const SITE_RECIPE_DEFAULTS = Object.freeze({
  // 普通记录点：两旗任务牌 + 笼罩警示灯
  normal: Object.freeze({
    archetype: 'waypoint-station',
    asset: 'siteNormal',
    isolate: ['LampGlow'],
    glow: Object.freeze({ anchors: ['Glow_0'], fallback: [[0, 3.23, -0.10]], color: 0xffb34d, scale: 2.6 }),
    label: Object.freeze({ anchor: 'Label', fallback: [0, 3.98, 0] }),
    mechanism: Object.freeze({}),
  }),
  // 设施点：工具柜 + 四米支架（太阳能板/天线）+ 笼罩警示灯
  facility: Object.freeze({
    archetype: 'supply-station',
    asset: 'siteFacility',
    isolate: ['LampGlow'],
    glow: Object.freeze({ anchors: ['Glow_0'], fallback: [[0.05, 2.25, 0.34]], color: 0xffb34d, scale: 2.4 }),
    label: Object.freeze({ anchor: 'Label', fallback: [0, 4.55, 0] }),
    mechanism: Object.freeze({}),
  }),
});

// 按任务 ID 覆盖默认配方。当前十点仍共用普通/设施两套现场站；
// 按 docs/修订审核报告-v2.md §6.3 做逐点主题模型后，在此登记即可切换（asset / 锚点 / 机制节点名）。
// 示例（接入 M04 岔路指向板后取消注释并替换资产名）：
//   M04: {
//     archetype: 'rail-sign',
//     asset: 'railSignBoard',
//     isolate: ['LampGlow', 'SignFace'],
//     glow: { anchors: ['Glow_0'], fallback: [[0, 2.6, 0]], color: 0xffb34d, scale: 2.4 },
//     label: { anchor: 'Label', fallback: [0, 4.0, 0] },
//     mechanism: { leverPivot: 'Lever', indicator: 'Indicator' },
//   },
export const SITE_RECIPES = Object.freeze({});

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
