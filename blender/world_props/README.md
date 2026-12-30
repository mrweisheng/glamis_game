# Glamis 世界建筑与设施：Blender 源脚本

本目录用 Python 脚本在 Blender（5.x，本机实测 5.3.1）里程序化建模游戏的任务现场建筑、车库与地标，
导出 GLB 到 `assets/world/`，并自动生成 `assets/world/manifest.json`（节点 / 材质 / 锚点 / 包围盒 / 预算）。
所有模型、材质、贴图与预览都可重复重建，不依赖外部素材或插件。
完整的复用方法、主题原型与新增点位流程见 [`docs/世界资产与复用规范-v1.md`](../../docs/世界资产与复用规范-v1.md)。

## 重建

在项目根目录运行（路径按本机 Blender 安装位置调整）：

```bash
# 构建全部资产（导出 GLB + 渲染预览到 docs/previews/world/）
"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --python blender/world_props/build.py -- --all

# 只重建某个资产（键见下表）
"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --python blender/world_props/build.py -- --asset m02

# 只导出、不渲染预览
"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --python blender/world_props/build.py -- --asset carport --no-preview
```

运行后检查 `docs/previews/world/` 里的预览图；`textures/grunge.png`、`textures/wood.png`
是公共库自动生成的 256×256 可平铺做旧贴图（缺失时自动重建）。

## 资产清单

| 键 | 脚本 | 输出 | 游戏内用途 |
| --- | --- | --- | --- |
| `m01` | `assets/m01_shelter.py` | `assets/world/m01_shelter.glb` | M01 奥兹莫比尔计时站（计程棚） |
| `m02` | `assets/m02_pump.py` | `assets/world/m02_pump.glb` | M02 菲勒坑泵站（撬装离心泵） |
| `north_pole` | `assets/north_pole.py` | `assets/world/north_pole.glb` | M03 北杆钢杆 + 户外高压配电柜 |
| `carport` | `assets/pickup_carport.py` | `assets/world/pickup_carport.glb` | 北杆四驱整备棚（车库，皮卡出场位） |
| `service_pole` | `assets/service_pole.py` | `assets/world/service_pole.glb` | 北杆检修线支杆（实例 2 根，按地形高度做 Y 缩放） |
| `site` | `assets/site_station.py` | `assets/world/site_normal.glb`、`site_facility.glb` | 通用任务现场站（普通点 / 设施点） |
| `brake_board` | `assets/brake_board.py` | `assets/world/brake_board.glb` | M01 旗口前收油折角警示板（实例 2 块） |
| `cabin` | `assets/glamis_cabin.py` | `assets/world/glamis_cabin.glb` | Glamis Flats 道班房/维护站（含外置储水罐） |
| `arch` | `assets/comp_arch.py` | `assets/world/comp_arch.glb` | Competition Hill 发车拱门（双面横幅） |
| `rail_sign` | `assets/rail_sign_board.py` | `assets/world/rail_sign_board.glb` | M04 Dogleg 错位护栏 + 岔路指向板 |
| `wind_sock` | `assets/wind_sock_mast.py` | `assets/world/wind_sock_mast.glb` | M05 Brawley Slide 测风架 + 收拢/展开风袋 + 绞盘 |
| `overlook_frame` | `assets/overlook_frame.py` | `assets/world/overlook_frame.glb` | M06 Osborne 开口方位框 + 刻度盘 + 岩台 |
| `old_mile` | `assets/old_mile_marker.py` | `assets/world/old_mile_marker.glb` | O01 旧里程牌 + 成对猫眼反光片 |
| `gauge_staff` | `assets/gauge_staff.py` | `assets/world/gauge_staff.glb` | O02 冲沟岸台 + 折叠水位尺 + 锁扣 |
| `cabin_power` | `assets/cabin_power_kit.py` | `assets/world/cabin_power_kit.glb` | O03 道班房分路开关箱 + 三段屋檐灯串 + 院灯（附加件） |
| `loop_board` | `assets/loop_board.py` | `assets/world/loop_board.glb` | O04 缺口入口架 + 双面环线图板 + 定位销 |
| `twin_rock` | `assets/twin_rock.py` | `assets/world/twin_rock.glb` | O05 双峰观景巨石 + 双峰刻痕石板（自然点） |
| `gap_paddle` | `assets/gap_paddle.py` | `assets/world/gap_paddle.glb` | O06 墙脚矮石墙缺口 + 低矮方向桩 + 转动标片 |
| `lookback_frame` | `assets/lookback_frame.py` | `assets/world/lookback_frame.glb` | O07 回望退台 + 旧木框 + 压印铭记石（自然点） |

## 坐标与轴向约定

- Blender 中 `+X` 向右、`-Y` 为建筑正面（面向玩家来车方向）、`+Z` 向上；原点在地面中心。
- 导出 glTF（`export_yup=True`）后正面朝向 Three.js 的 `+Z`，与 `world-props.js` 中
  `rotation.y = propAnchor.yaw` 的既有约定一致。
- 需要游戏里绕本地轴旋转的交互节点按“本地坐标系”单独建模，再用 `common.make_node(name, parts, loc)`
  把节点原点放到枢轴；`parent_child()` 可把节点挂到带偏航的父节点（如 `Cabinet`）下。

## 交互节点与动态材质契约（`public/js/world-props.js` / `landmarks.js`）

| 资产 | 节点（`getObjectByName`） | 动态材质（实例化时 `isolate` 克隆） |
| --- | --- | --- |
| `m01_shelter` | `FlipPanel`（绕本地 X 轴原地翻面）、`RoofFlag`（缩放 X / 绕本地 Y 轴） | `LampGlow` 状态灯；`FlipFront` / `FlipBack` 贴旧面板与斜纹画布 |
| `m02_pump` | `Wheel`（绕本地 Z 轴自转）、`GaugeNeedle`（绕本地 Z 轴）、`Reflector`（绕本地 Y 轴翻转） | `LampGlow`；`GaugeFace` 贴压力表画布、`ReflectorFace` 贴反光板画布 |
| `north_pole` | 子节点 `Cabinet` → `Wheel` / `Lever` / `Indicator` | `LampGlow` 杆顶三盏灯（通电后与车棚同步变亮） |
| `pickup_carport` | 无交互节点；前右柱顶接线盒对应 `attach` 锚点 | `LampShelter` 两盏棚下条形灯 |
| `service_pole` | 无；游戏按 `(topY-baseY)/2.70` 缩放 Y，使杆顶绝缘子落在电缆支撑点 | `LampShelter`（被 `adoptLampMaterial` 替换为车棚同一材质） |
| `site_normal` / `site_facility` | 无 | `LampGlow` 笼罩警示灯 |
| `brake_board` | 无 | `BrakeFace` 贴斜纹警示画布（正反面归一化 UV） |
| `glamis_cabin` | 无 | 无（文字均为立体字/几何细节） |
| `comp_arch` | 无 | `BannerFace` 贴标题横幅画布（双面，背面自动水平翻转） |

- 灯罩材质在 GLB 中带 `KHR_materials_emissive_strength`；游戏里 `setLampColor()` 同时改 `color` 与 `emissive` 强度。
- 牌面/表盘等需要贴画布贴图的材质在建模时由 `common.uv_planar_y()` 写入 0..1 归一化 UV；
  glTF 导出会翻转 V，因此运行时 `applyCanvasMap()` 会把 `CanvasTexture.flipY` 设为 `false`。
- 相机/灯光等预览对象在导出后创建，不会写入 GLB。

## 组件库（`kit.py`）

`kit.py` 沉淀了可跨点位复用的成品子装配，新增点位优先从这里拼装，再补独有的轮廓件：

| 组件 | 函数 | 用途 |
| --- | --- | --- |
| 下沉混凝土基座 | `pad` | 任务站点/设备底座，裙边沉入沙丘避免悬空 |
| 柱脚钢板 + 地脚螺栓 | `anchor_plate` | 钢柱、桅杆、灯柱 |
| H 型钢柱 | `h_column` | 车棚刚架、门架、塔架 |
| 太阳能板 | `solar_panel` | 离网站点、监测设备 |
| 旗杆 + 双面旗布 | `flagpole` / `cloth` | 任务点、赛道口、营地 |
| 笼罩警示灯柱 | `beacon_post` | 所有状态灯点位（返回灯罩中心坐标） |
| 现场陈列件 | `drum` / `crate` / `tire` / `traffic_cone` / `cooler` / `jerry_can` | 环境叙事小件 |
| 护栏 / 灯串 / 矮桩 / 岩块 | `rail_guard` / `bulb_string` / `marker_stake` / `boulder` | 岔路口护栏、屋檐灯串、路肩标记、自然岩石与路肩散石 |

`assets/site_station.py` 是使用 `kit.py` 的标准范式；`pickup_carport.py` 的 H 型钢柱也已改用 `kit.h_column`。

## 锚点与清单（`manifest.json`）

- 用 `C.anchor('Glow_0', (x, y_bl, z_bl))` 创建空节点 `Anchor_*`：导出后为 Three 本地坐标（x, y, z_three），
  供发光、标签、点光源、接线与缩放基准使用；运行时不需在 JS 里写死坐标。
- `C.asset_meta(theme=..., role=..., archetype=..., movable=[...], budgetTris=...)` 登记元数据。
- `export_glb()` 会把资产条目合并进 `assets/world/manifest.json`（含 `file/bytes/tris/meta/nodes/movable/
  materials/dynamicMaterials/anchors/bounds`），并打印节点与锚点数量。
- 导出后在仓库根目录运行 `npm run assets:check`（`tools/world-assets-check.mjs`）校验 GLB 与清单一致性、
  命名契约、动态材质、UV、自发光与预算；`tests/world-assets.test.js` 也会在 `npm test` 中执守。
  新增资产需同时在 `tools/world-assets-check.mjs` 的 `CONTRACT` 里登记 `movable`/`dynamic`/`anchors`。

## 公共库（`common.py`）要点

- 材质：`std(...)` 注册统一 PBR 色板材质（镀锌钢、深色钢、铸铁、锈蚀、奶油漆、安全橙、混凝土、木料等），
  `M()` 定义专用材质；带做旧贴图的材质在导出后由 `_patch_glb()` 回填 `baseColorFactor`（含线性色彩转换）。
- 几何：`box`（倒角方体）、`cyl`、`lathe`（车削件）、`pipe`（平滑弯管）、`cable`（折线缆）、
  `corrugated`（真实波纹铁皮）、`torus`、`ibeam`、`hazard_stripes`（裁剪到板面的几何斜纹）、
  `lamp_fixture`（笼罩警示灯 / 挑臂庭院灯 / 条形灯）、`wheel_spokes`、`text`（中文字体转立体字，使用系统 `msyhbd.ttc`）。
- 收尾：`join(static, 'XXX_Static')` 把静态件按材质合并为一个网格（减少绘制调用），
  `export_glb()` 导出并回填材质因子，`render_views()` 用 EEVEE 渲染无界面预览图。
