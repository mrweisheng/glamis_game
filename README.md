# Glamis 沙丘越野（Glamis game）

单人离线沙丘越野探索游戏：在浏览器中驾驶沙地车与原创四驱皮卡，探索真实格拉米斯（Imperial Sand Dunes）地形。

- 仅支持单人离线：不做联机、WebSocket 中继、在线车库或在线服务。
- 仅支持键盘与鼠标：不支持手柄与手柄震动。
- 仅提供简体中文：不保留英文回退、语言切换入口或 `?lang=` 参数。
- 完整玩法、操作、设置与项目结构见 [README.zh-CN.md](./README.zh-CN.md)。
- 设计文档入口见 [docs/README-v2.md](./docs/README-v2.md)。

## 快速开始

需要 Node.js LTS 与支持 WebGL2 的桌面浏览器：

```bash
node server.js 8080
```

打开 http://localhost:8080（Windows 也可直接双击 `START-GAME.bat`）。`server.js` 是零依赖本地静态服务器，只负责加载本地资源；进度与车辙保存在浏览器本地。

## 许可

以 [Unlicense](UNLICENSE) 释放到公有领域；第三方内容许可见 [README.zh-CN.md](./README.zh-CN.md)。
