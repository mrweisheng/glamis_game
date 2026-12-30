// 世界资产 GLB 文件清单（纯数据模块，不依赖 three/DOM，供 world-assets.js 与 Node 测试共用）。
// 新增资产时在这里登记路径；默认预览图在 docs/previews/world/，规格与锚点见 assets/world/manifest.json。
export const WORLD_ASSET_FILES = {
  // 英雄站点 / 地标
  m01Shelter: 'assets/world/m01_shelter.glb',
  m02Pump: 'assets/world/m02_pump.glb',
  northPole: 'assets/world/north_pole.glb',
  carport: 'assets/world/pickup_carport.glb',
  servicePole: 'assets/world/service_pole.glb',
  siteNormal: 'assets/world/site_normal.glb',
  siteFacility: 'assets/world/site_facility.glb',
  brakeBoard: 'assets/world/brake_board.glb',
  cabin: 'assets/world/glamis_cabin.glb',
  compArch: 'assets/world/comp_arch.glb',
  // 十个主题站点（按审核报告 §6.3 的逐点资产卡制作）
  railSignBoard: 'assets/world/rail_sign_board.glb',
  windSockMast: 'assets/world/wind_sock_mast.glb',
  overlookFrame: 'assets/world/overlook_frame.glb',
  oldMileMarker: 'assets/world/old_mile_marker.glb',
  gaugeStaff: 'assets/world/gauge_staff.glb',
  cabinPowerKit: 'assets/world/cabin_power_kit.glb',
  loopBoard: 'assets/world/loop_board.glb',
  twinRock: 'assets/world/twin_rock.glb',
  gapPaddle: 'assets/world/gap_paddle.glb',
  lookbackFrame: 'assets/world/lookback_frame.glb',
};
