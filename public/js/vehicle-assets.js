// 车辆资产加载与外观模型组装：沙地车 / 皮卡 GLB、灯光、车手手臂、座舱实景。
// 物理规格与双车状态槽由主程序管理；本模块只负责“模型和外观”这一层。
import { CARS, CAR_IDS, loadCar, GltfSandrail } from './gltf-sandrail.js';
import { SANDRAIL_SPEC } from './vehicle-physics.js';
import { SandrailModel } from './sandrail-model.js';
import { CarLights } from './car-lights.js';
import { DriverArms } from './driver-arms.js';
import { CockpitLive } from './cockpit-live.js';

export function createVehicleAssets({ gpu, scene, settings, getLightsOn, getRadar, getTerrain }) {
  const templates = {};
  const failed = new Set();
  const BOT_CARS = CAR_IDS.filter(id => !CARS[id].heavy);

  function ensureCar(id, onProgress) {
    if (!CARS[id] || templates[id] || failed.has(id)) return Promise.resolve(templates[id] || null);
    return loadCar(id, onProgress).then((t) => { templates[id] = t; return t; },
      (e) => { failed.add(id); console.warn('could not load', id, e); return null; });
  }

  // WebGPU：把不动的零件按材质合并成一个网格（减少绘制调用）；玩家车辆要等实景后视镜和仪表屏就绪后再合并。
  function mergeParts(m) {
    if (!gpu || !(m instanceof GltfSandrail)) return;
    const ex = new Set();
    for (const mi of m.live?.mirrors || []) ex.add(mi.mesh);
    for (const s of Object.values(m.live?.screens || {})) for (const mesh of s.meshes) ex.add(mesh);
    gpu.merge.mergeStaticParts(m, ex);
  }

  function makeVisual(id, tint, player = false) {
    const tpl = templates[id];
    let m;
    if (tpl) m = new GltfSandrail(tpl);
    else { m = new SandrailModel({ tint: tint ?? 0xb00d12 }); m.eye = null; }
    m.lights = new CarLights(m, CARS[id] && tpl ? parseInt(CARS[id].color.slice(1), 16) : (tint ?? 0xb00d12)); // LED 灯条 + 旗杆灯（顶部灯用车身颜色）
    const lightsOn = getLightsOn();
    m.lights.setOn(lightsOn);
    m.setLamps?.(lightsOn);
    if (!player) mergeParts(m);
    return m;
  }

  const specFor = (id) => templates[id]?.spec || SANDRAIL_SPEC;
  const makeLive = (m) => (m instanceof GltfSandrail ? new CockpitLive(m, { getRadar, getTerrain, mirrorsLive: settings.liveMirrors !== false }) : null);

  function makePlayerModel(id) {
    const m = makeVisual(id, undefined, true);
    m.arms = DriverArms.for(m);
    m.live = makeLive(m);
    mergeParts(m);
    scene.add(m.root);
    return m;
  }

  return { templates, failed, BOT_CARS, ensureCar, specFor, makeVisual, makePlayerModel, mergeParts };
}
