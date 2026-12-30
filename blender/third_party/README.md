# 第三方 CC0 资产处理管线

把手动建模之外、适合大量铺场景的物品（岩石、灌木、枯木、沙生树、油桶、野餐桌、篷布车、路障等）
从 **Poly Haven（CC0 1.0）** 引入项目：只写清单，不手搓模型。

## 三步流程

```bash
# 1. 下载原始 glTF 1k 源文件到 out-assets/raw/<id>/（原始文件不入库，gitignore 已覆盖）
node tools/fetch-cc0-assets.mjs            # 全部；可加 --key nature_rock_a；可加 --force
# 需要代理时默认使用 http://127.0.0.1:7890，可用 HTTP_PROXY=... 覆盖，或 DISABLE_PROXY=1 直连

# 2. 处理并导出到 assets/world/<key>.glb（自动写入 manifest 的 thirdParty 元数据并渲染预览）
"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background \
  --python blender/third_party/process.py -- --all
# 单个：... -- --key nature_rock_a ；只看导出：... -- --all --no-preview

# 3. 契约检查 + 单测
npm run assets:check
npm test
```

## 清单与规范化（`assets/third_party/sources.json`）

每条记录：`key`（输出资产名）、`provider`（polyhaven）、`id`（Poly Haven 资产 id）、
`theme` / `role` / `archetype`、`normalize`（`max` 最大边归一 / `height` 高度归一）、
`targetSize`（归一目标，米）、`budgetTris`（减面预算）、`textureSize`（贴图最长边）、
可选 `pick`（组合件只取 `tallest` 最高对象或 `cluster` 最高对象同组零件）。

处理脚本 `process.py` 做的事：
1. 导入 glTF，只保留网格并合并成 `<key>_Static` 单个对象；
2. 水平居中、底面落地到 z=0；按 `normalize/targetSize` 缩放（岩石统一最大边=1m、植物统一高度=1m，
   散布时直接用米制缩放；道具按真实尺寸归一）；
3. Decimate（Collapse）到预算三角面，保留 UV/法线；
4. 贴图等比缩到 512px 后打包进 GLB（约 130–600KB/个）；
5. 调用 `blender/world_props/common.py` 的 `export_glb()` 更新 `assets/world/manifest.json`
   （`meta.thirdParty` 记录 provider / license / id / url / authors），并渲染预览到 `docs/previews/world/`。

## 在游戏里怎么用

- `public/js/world-asset-files.js` 登记 GLB 路径 → `loadWorldAssets()` 启动时统一加载。
- **散布件**（`nature_*`）：`public/js/nature-scatter.js` 用 `createInstancedAsset()` 生成
  `InstancedMesh`（每变体每材质一次绘制），逐实例矩阵 + 颜色微调；缺失时自动回退原低模合并网格。
- **道具件**（`prop_*`）：`landmarks.js` 的 `addProp(g, key, x, z, yaw, scale)` 直接克隆实例放到营地/赛道；
  缺失时回退原程序化件。也可在 `world-props.js` 或新模块里按同样方式调用 `instantiateWorldAsset(key)`。
- 许可台账：`assets/third_party/CREDITS.md`（由 manifest 汇总）；全部来源为 CC0 1.0，
  个人自用与公开仓库分发都不需要署名（仍保留作者记录以便回查）。

## 选材原则

- 优先 **CC0**（Poly Haven / ambientCG），避免署名与再分发限制；
- 写实扫描优先于卡通低模（与游戏现有 ACES 暖光、旧金属/沙色基调一致）；
- 单件预算：散布植物/石块 ≤ 2,600 三角面、512px 贴图；道具 ≤ 3,200 三角面；
- 组合件（`modular_*`）在清单里用 `pick: cluster/tallest` 抽单件，或先在 Blender 里装配再入库；
- 新增大件前先用预览图检查尺寸、朝向、材质是否与现有场景协调。
