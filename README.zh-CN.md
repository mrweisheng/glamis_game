# Glamis 沙丘越野（Glamis game）

**在浏览器里驾驶沙地车与原创四驱皮卡，探索加州格拉米斯（Imperial Sand Dunes）的真实沙丘。**

本项目是单人离线越野探索游戏，使用 [three.js](https://threejs.org)（WebGL2）和零依赖的本地 Node.js 静态服务器构建。地图为 Gecko Road 与 Highway 78 周边 **16 × 16 km** 的真实帝国沙丘，地形来自 USGS 高程数据，外围还有 **98 × 98 km** 远景。单机离线运行，不依赖网络、账号或服务端。

## 主要玩法

- **沙地车出生即用**：1200 马力 V8、后驱、3 挡自动/手动变速箱、长行程悬挂、桨叶胎、防翘头与反打辅助，保留高速沙丘驾驶手感。
- **原创四驱越野皮卡**：在北杆完成通电互动后立即解锁；固定四驱，只有 `4H / 4L` 两种模式，约 15 km/h 以下可切换。
- **双车独立状态槽**：两辆车各自保存位置、朝向、物理状态与四驱模式；通过车辆页或全屏地图切换，不复制坐标。
- **任务与探索**：6 条主线 + 7 条可选任务；每个任务现场有路牌、状态灯与追踪信标（北杆有独立塔架与通电状态）；真实驾驶轨迹按 32 m 网格、约 150 m 连续点亮全屏地图；未探索区域为淡黑迷雾；关键节点 450 m / 800 m 扩散点亮。
- **地图与雷达**：全屏地图默认聚焦玩家周边约 4 km，支持滚轮缩放、拖动平移、地形浮雕和任务标签；雷达显示追踪目标，超出范围时沿边缘给出方向箭头。
- **停车交互**：约 6～10 m、不限车头方向；5 km/h 以下显示实际绑定键；关键动作约 1～2 秒，移动超过 3 km/h 自动取消且无惩罚。
- **本地存档**：浏览器 `localStorage` 3 个存档槽，关键事件立即保存并定期自动保存。
- **本地车辙**：车辙会压进沙面并影响轮胎物理；按 64 m 地图块保存在浏览器 IndexedDB 中，保留 48 小时，刷新后仍可回放。
- **真实地标与氛围**：Oldsmobile Hill 旗阵看台与天幕、Competition Hill 发车拱门、Glamis Flats 道班房/秋千/排球网/旗阵、Osborne Overlook 观景木台与凉棚、旧路基电线杆与垂线；营地有天幕、串灯、野餐桌、轮胎堆、油桶、路锥和篝火等杂物；五种地表面域有画面区分（旧路基磨损、砾石颗粒、冲沟硬底裂纹、裸岩裂隙），还有成簇灌木、岩石群与盘旋的鸟群。
- **桌面显示**：实拍沙地贴图、动态天气与昼夜、夜间灯条、热浪扭曲、GLX pro 完整座舱、实时后视镜与 DuneNav 仪表屏。

## 约束

- 仅支持**单人离线**，不做联机、WebSocket 中继、在线车库或在线服务。
- 仅支持**键盘与鼠标**，不支持手柄，不提供手柄震动。
- 仅提供**简体中文**，不保留英文回退、双语字典、语言切换入口或 `?lang=` 参数。

## 快速开始

需要 [Node.js](https://nodejs.org) LTS 与支持 WebGL2 的桌面浏览器（推荐 Chrome / Edge）。

### Windows

双击 **`START-GAME.bat`**，出现服务器窗口后会自动打开 http://localhost:8080。

### 任意系统

```bash
node server.js 8080
```

然后打开 **http://localhost:8080**。`npm start` 等价；`./start.sh` 可在 macOS / Linux 上启动并打开浏览器。服务器只负责加载本地静态资源，游戏进度与车辙保存在浏览器本地。

## 操作方式

所有按键均可在 **M 菜单 → 操作与重绑定** 中修改；每个动作有两个键盘槽位。**M** 与 **Esc** 始终用于打开/关闭菜单。下表为默认键位。

| 动作 | 按键 |
| --- | --- |
| 油门 | `W` 或 `↑` |
| 刹车 / 倒车（停稳后按住） | `S` 或 `↓` |
| 左转 / 右转 | `A` / `D` 或 `←` / `→` |
| 手刹 | `Space` |
| 降挡 / 升挡 | `Q` / `E` |
| 切换视角（追尾、远景、座舱、引擎盖、侧面） | `C` |
| 翻正车身 | `R` |
| 开关灯条与旗杆灯 | `N` |
| 开关防翘头控制 | `V` |
| 开关反打辅助 | `G` |
| 时间（晚 7 点后进入夜晚） | `T` |
| 停车交互 | `F` |
| 全屏地图（打开时暂停世界） | `Tab` |
| 皮卡 4H / 4L 切换（15 km/h 以下） | `X` |
| 隐藏 HUD | `H` |
| 隐藏帮助面板 | `F1` 或 `/` |
| 车手名字 | `P` |
| 菜单 | `M` 或 `Esc` |
| 环顾四周 / 缩放镜头 | 拖动鼠标 / 滚轮 |

正常玩法没有景点传送入口；`?debug` 下才保留调试传送钩子 `window.__game.teleport`。

## 菜单与设置

启动游戏后先进入标题页（显示当前存档摘要，可继续游戏或进入存档槽）；游戏世界在背后预加载并暂停。暂停菜单包含：继续、地图、任务/记录、车辆、存档槽、操作与重绑定、设置、脱困并回到最近稳定位置、帮助、退出到标题。

- **车辆**：沙地车多种涂装只改外观不改物理；皮卡解锁后可在车辆页或地图切换。
- **操作**：自动/手动变速箱、防翘头控制、反打辅助、转向速度、视角、座舱视野、反转上下视角、按键重绑定。
- **画面/音频**：画质预设（默认“高”；“极高”仅面向 RTX 5090 级显卡，对显存/GPU 要求很高）、WebGL 2 / WebGPU（实验性）、渲染分辨率、阴影、实拍沙地贴图、实时后视镜、车手手臂、营地场景、泛光、热浪扭曲、色彩分级、粒子数量、天气、夜间模式、时间、风力、音量。
- **可选本地沙盒**：AI 演示车辆默认关闭（0～12 台，不影响任务、探索、解锁与存档）、重力、沙地松软度、抓地力。

地址栏参数（如 `http://localhost:8080/?q=high&ss=1.5`）：`q=ultra|high|low`、`ss=渲染缩放`、`tod=小时`、`tm=agx|neutral`、`exp=曝光`、`renderer=webgpu|webgl`、`debug`（调试传送）。

## 项目结构

| 路径 | 内容 |
| --- | --- |
| `START-GAME.bat`、`start.sh` | 启动本地服务器并打开浏览器 |
| `server.js` | 零依赖本地静态资源服务器（不含联机或服务端存档） |
| `public/` | 游戏本体：`index.html`、`js/`、`fonts/`（本地界面字体与 OFL 许可）、`vendor/`（three.js r186） |
| `public/data/` | 格拉米斯高程数据（`height_fine.u16`、`height_coarse.u16`、`terrain.json`） |
| `assets/` | 车辆模型（`.glb` + `physics.json`）、车手手臂、引擎录音、沙地贴图 |
| `assets/world/` | 任务三站、整车间棚、通用现场站、道班房与发车拱门、十主题站点、观景台/凉棚/天幕/看台/秋千/旅行房车，路牌/出生点方向路标/旧路基电线杆，以及 24 件 Poly Haven CC0 环境道具的 Blender/规范化模型（53 个 `.glb`） |
| `blender/offroad_pickup/` | 原创皮卡 Blender 源脚本与构建文件 |
| `blender/world_props/` | 世界建筑与设施 Blender 源脚本（含公共建模库、资源脚本与预览渲染） |
| `docs/` | 设计案、关卡卡、UI、视觉/音频方向包、Gate 与内审记录 |
| `tests/` | Node 自动化测试（`npm test`） |
| `tools/` | 无头物理测试脚本与浏览器 E2E smoke（`e2e-smoke.mjs`） |

核心模块拆分（`public/js/`）：

- `main.js`：装配、双车/任务流程、主循环与调试钩子。
- `game-config.js`：画质预设与出生点。
- `environment.js`：渲染器、天空/太阳、地形、车辙变形、粒子、天气与画质应用。
- `vehicle-assets.js`：车辆 GLB 加载与外观/座舱模型组装。
- `camera.js`：相机模式、座舱头部防晕与鼠标环顾。
- `input.js`：键盘输入、重绑定动作触发与驾驶输入平滑。
- `debug-teleport.js`：`?debug` 调试传送。
- `hud-controller.js`：任务/四驱/停车交互 HUD、速度转速、方位箭头、雷达与提示消息。
- `hud-ui.js`：HUD DOM 呈现与界面令牌（任务步骤点阵、交互键帽/进度、记录卡倒计时、图标注入）。
- `ui-icons.js`：本地内联 SVG 图标库（24 网格、1.75px 描边，纯数据无网络依赖）。
- `persistence.js`：3 槽快照、读档恢复与自动保存。
- `world-asset-files.js`：世界资产 GLB 路径清单（纯数据，供运行时与 Node 测试共用）。
- `world-assets.js`：世界建筑与设施 GLB 预加载、实例克隆、`Anchor_*` 锚点读取、牌面画布贴图与灯具材质控制。
- `site-recipes.js`：任务现场配方表（任务 → GLB / 动态材质 / 发光与标签锚点 / 机制节点），新主题点位登记即用。
- `world-regions.js`：世界分区与站点归属（Region → Site 数据入口，主活动区 / 外围站点清单与粗范围）。
- `world-props.js`：北杆、任务现场路牌/状态灯、追踪信标与完成状态变化（三站 GLB 专用工厂 + 配方驱动通用现场站）。
- `audio-sfx.js`：WebAudio 合成音效总线（操作反馈、按站点分层的停车过程声与任务结果音）。
- `scenery.js`：营地生活带（`camper_trailer.glb` 实例化房车、双坡帆布天幕、鞭旗与夜间门廊灯）。
- `nature-scatter.js`：第三方 CC0 岩石/灌木/沙漠树的 `InstancedMesh` 散布（缺失时回退低模）。
- `landmarks.js`：真实地标场景（Oldsmobile Hill、Competition Hill、Glamis Flats、Osborne Overlook 等）、旧路基电线杆、灌木/岩石散布与鸟群（道班房、拱门、观景台、凉棚、天幕、看台、秋千、路牌、出生点方向路标与电线杆使用 GLB 模型，生活杂物用 CC0 道具/`InstancedMesh` 散布，旗布逐帧摆动）。
- `visual-zones.js`：把五种地表面域烘焙成地形视觉遮罩。
- `track-log.js`：本地车辙记录与 IndexedDB 48 小时持久化。
- `text.js`：简体中文文本表与 `fmt` / `T` 工具，无英文回退或语言切换。
- 以及任务/探索/存档/地表/四驱/物理/音频/地图/菜单等纯逻辑模块（见 `docs/设计案-v2.md` 与测试）。

## 测试

```bash
npm test
npm run assets:check
npm run regression
npm run low-speed
npm run smoke
```

`npm test` 覆盖控制重绑定、双车状态槽、四驱、任务与路线、探索、停车交互、存档、局部地表、音频混音、导入导出契约、禁用残留、车辙本地记录、站点数据体检（`tests/site-data.test.js`）以及世界资产契约（`tests/world-assets.test.js`）。
`npm run assets:check` 校验 `assets/world/` 的 GLB 与 `manifest.json` 一致性、节点/材质/锚点命名与三角面预算。
`npm run regression` 是四驱台架回归（12 组起步矩阵）；`npm run low-speed` 是 4H/4L 低速点按台架（12 组挪车位移对比）。两者都需要本机安装 `agent-browser`。
`npm run smoke` 是浏览器端到端检查（需本机安装 `agent-browser`）：启动本地服务器，验证地图打开与暂停、北杆解锁、皮卡切换、座舱视角、驾驶、4H/4L 切换以及保存刷新后的读档恢复。

世界资产与地图扩展的美术规范、主题原型、组件库与新增点位流程见 [`docs/世界资产与复用规范-v1.md`](docs/世界资产与复用规范-v1.md)。

## 许可与来源

**本游戏以 [Unlicense](UNLICENSE) 释放到公有领域**。代码、车辆模型、车手手臂与引擎录音均由作者制作或录制；车辆与座舱中出现的品牌名称与标识均为游戏虚构。

保留原有提交历史与开源许可证归属；本项目自有远端为 `https://github.com/mrweisheng/glamis_game.git`。

部分内置第三方内容保留各自许可：

| 内容 | 来源 | 许可 |
| --- | --- | --- |
| three.js r186 及插件（`public/vendor/`） | [three.js](https://github.com/mrdoob/three.js) | MIT |
| 界面字体（`public/fonts/`） | Barlow Condensed（The Barlow Project Authors）、JetBrains Mono（The JetBrains Mono Project Authors） | SIL Open Font License 1.1（许可文本随文件存放） |
| 沙地贴图（`assets/textures/`） | [Poly Haven](https://polyhaven.com)：Sand 03、Aerial Beach 01（Rob Tuytel） | CC0 |
| 环境与道具模型（`assets/world/nature_*`、`prop_*`） | [Poly Haven](https://polyhaven.com)：Namaqualand 岩石/植物、箭筒树、篷布车、野餐桌、油桶等 24 件（作者见 [CREDITS](assets/third_party/CREDITS.md)） | CC0 |
| 高程数据（`public/data/`） | USGS 3DEP（AWS Terrain Tiles 开放数据集） | 美国公有领域 |
| 地标坐标（`public/js/places.js`） | 美国土地管理局（BLM）地标列表 | 美国公有领域（事实数据） |
