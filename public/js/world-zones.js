// 世界地表区域布置（纯数据）：把关卡卡 §8 的五种地表落到真实地图坐标上。
// 坐标口径与 mission-data.js 一致：米；+x 向东，-z 向北。
// 标注 calibration: 'pending' 的区域来自文档范围而非实机标定，后续只标定这里的数值。
import { MISSION_BY_ID } from './mission-data.js';
import { SurfaceMap, SURFACE_TYPES } from './surface-map.js';

const point = (id) => MISSION_BY_ID[id]?.interaction?.point || null;

const O01 = point('O01') || { x: 1500, z: -300 };
const O02 = point('O02') || { x: 1200, z: -3000 };
const O03 = point('O03') || { x: 2882, z: -4127 };
const M06 = point('M06') || { x: -2139, z: -3109 };

export const SURFACE_ZONES = Object.freeze([
  {
    id: 'roadbed-main',
    type: SURFACE_TYPES.COMPACTED_ROAD,
    shape: 'corridor',
    points: [
      { x: O01.x - 420, z: O01.z - 260 },
      { x: O01.x - 160, z: O01.z - 110 },
      { x: O01.x, z: O01.z },
      { x: O01.x + 260, z: O01.z + 150 },
      { x: O01.x + 520, z: O01.z + 240 },
    ],
    width: 16,
    blendM: 40,
    calibration: 'pending',
    note: '主活动区旧路基与道班房连线；落点待实机标定。',
  },
  {
    id: 'wash-gravel-edge',
    type: SURFACE_TYPES.GRAVEL,
    shape: 'circle',
    x: O02.x,
    z: O02.z,
    r: 190,
    blendM: 80,
    calibration: 'pending',
    note: '河床与浅沟边缘的砾石带。',
  },
  {
    id: 'wash-hardpan',
    type: SURFACE_TYPES.WASH_HARDPAN,
    shape: 'corridor',
    points: [
      { x: O02.x - 260, z: O02.z - 70 },
      { x: O02.x - 90, z: O02.z - 20 },
      { x: O02.x, z: O02.z },
      { x: O02.x + 150, z: O02.z + 40 },
      { x: O02.x + 320, z: O02.z + 60 },
    ],
    width: 34,
    blendM: 50,
    calibration: 'pending',
    note: '冲沟硬底；夹在砾石带中间。',
  },
  {
    id: 'osborne-rock',
    type: SURFACE_TYPES.BARE_ROCK,
    shape: 'circle',
    x: M06.x,
    z: M06.z,
    r: 230,
    blendM: 90,
    calibration: 'documented',
    note: 'Osborne Overlook 岩坡。',
  },
  {
    id: 'glamis-flats-hard',
    type: SURFACE_TYPES.COMPACTED_ROAD,
    shape: 'circle',
    x: O03.x,
    z: O03.z,
    r: 420,
    blendM: 160,
    calibration: 'documented',
    note: 'Glamis Flats 平整硬地。',
  },
]);

export const SURFACE_ZONE_IDS = Object.freeze(SURFACE_ZONES.map((z) => z.id));

export function createWorldSurfaceMap(options = {}) {
  return new SurfaceMap({
    baseType: SURFACE_TYPES.SAND,
    zones: options.zones || SURFACE_ZONES,
    transitionSec: options.transitionSec,
  });
}
