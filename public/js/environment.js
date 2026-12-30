// 渲染环境：WebGPU / WebGL2 选择、天空与太阳、地形、沙地变形、粒子、天气与画质设置。
// 只负责把场景搭建好并返回给主程序，不再把整段初始化塞在 main() 里。
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { TerrainData } from './terrain-data.js';
import { TerrainRenderer } from './terrain-render.js';
import { tracksFor } from './sand-tracks.js';
import { SandDeformer } from './deform.js';
import { TrackLog, TILE } from './track-log.js';
import { SandParticles } from './particles.js';
import { PostFX } from './post.js';
import { Weather } from './weather.js';
import { makeNightSky, MOON_DIR } from './night-sky.js';
import { setLookDaylight, setLookBackend } from './gltf-sandrail.js';
import { LAYER_ARMS, LAYER_MIRROR } from './cockpit-live.js';
import { buildVisualZoneMask } from './visual-zones.js';
import { resolveRenderPixelRatio } from './game-config.js';

export async function createEnvironment({ params, settings, Q, qName, status, fmt, SPAWN }) {
  // ---------- 渲染器 ----------
  // 画质/设置优先于 URL 参数（?renderer=webgpu|webgl）选择 three.js WebGPU 渲染器（实验性）；
  // 默认 WebGL2，WebGPU 不可用或初始化失败时自动回退。
  let renderer = null, gpu = null, gpuName = 'GPU';
  const wantGPU = (params.get('renderer') || settings.renderer) === 'webgpu';
  if (wantGPU && navigator.gpu) {
    try {
      const W = await import('three/webgpu');
      renderer = new W.WebGPURenderer({ antialias: Q.msaa, powerPreference: 'high-performance' });
      await renderer.init();
      if (!renderer.backend.isWebGPUBackend) throw new Error('no WebGPU backend');
      gpu = { W, terrain: await import('./gpu/terrain-gpu.js'), fx: await import('./gpu/effects-gpu.js'), car: await import('./gpu/car-gpu.js'), merge: await import('./gpu/merge-gpu.js'), post: await import('./gpu/post-gpu.js'), SkyMesh: (await import('three/addons/objects/SkyMesh.js')).SkyMesh };
      setLookBackend(gpu.car.convertCarLooks);
      const info = renderer.backend.adapter?.info || {};
      gpuName = 'WebGPU · ' + (info.description || `${info.vendor || ''} ${info.architecture || ''}`.trim() || 'GPU');
      const device = renderer.backend?.device;
      if (device && typeof device.lost?.then === 'function') {
        device.lost.then((lost) => {
          window.dispatchEvent(new CustomEvent('glamis-render-fault', { detail: { reason: 'WebGPU 设备丢失：' + (lost?.message || '未知原因') } }));
        }).catch(() => { /* ignore */ });
      }
    } catch (e) {
      console.warn('WebGPU unavailable, using WebGL2:', e);
      try { renderer?.dispose(); } catch { /* ignore */ }
      renderer = null; gpu = null;
    }
  }
  if (!renderer) renderer = new THREE.WebGLRenderer({ antialias: Q.msaa, powerPreference: 'high-performance', reversedDepthBuffer: params.get('rd') !== '0', preserveDrawingBuffer: params.has('shot') });
  // 启动参数 ss 只在启动时提供初值；运行时滑杆必须更新同一个倍率源，不能继续引用旧闭包值。
  let requestedRenderScale = params.has('ss') ? Number(params.get('ss')) : settings.renderScale;
  const pixelRatioFor = (w = window.innerWidth, h = window.innerHeight) => resolveRenderPixelRatio({
    width: w, height: h, basePixelRatio: Q.pixelRatio, requestedScale: requestedRenderScale, pixelBudget: Q.pixelBudget, maxPixelRatio: 2,
  });
  renderer.setPixelRatio(pixelRatioFor());
  renderer.setSize(window.innerWidth, window.innerHeight);
  // ACES 0.53 是沙地与天空调色基线；?tm=neutral|agx&exp=x 可试其他色调映射
  const TM = { neutral: [THREE.NeutralToneMapping, 0.8], agx: [THREE.AgXToneMapping, 0.9] }[params.get('tm')] || [THREE.ACESFilmicToneMapping, 0.45];
  const EXPO = Number(params.get('exp')) || TM[1];
  renderer.toneMapping = TM[0];
  renderer.toneMappingExposure = EXPO;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  document.body.appendChild(renderer.domElement);
  if (!gpu) {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    gpuName = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'GPU';
  }
  // WebGPU：天空使用 three.js 节点版，并保留旧 uniform 名以便共用同一套设置
  const makeSky = () => {
    if (!gpu) return new Sky();
    const s = new gpu.SkyMesh();
    s.material.uniforms = { turbidity: s.turbidity, rayleigh: s.rayleigh, mieCoefficient: s.mieCoefficient, mieDirectionalG: s.mieDirectionalG,
      sunPosition: s.sunPosition, cloudScale: s.cloudScale, cloudSpeed: s.cloudSpeed, cloudCoverage: s.cloudCoverage, cloudDensity: s.cloudDensity,
      cloudElevation: s.cloudElevation, showSunDisc: s.showSunDisc, time: { value: 0 } };
    return s;
  };

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.15, 150000);
  // 屏幕特效（M → 设置 → 画面）；'auto' 跟随画质预设：极高/高全开，低画质只保留调色
  const post = gpu ? new gpu.post.PostFXGPU(renderer, scene, camera, Q.msaa) : new PostFX(renderer, scene, camera, Q.msaa);
  const POST_KEYS = { bloom: 'bloom', heatHaze: 'shimmer', colorGrade: 'grade' };
  const postAuto = (k) => qName !== 'low' || k === 'colorGrade';
  function applyPost() { const o = {}; for (const [k, n] of Object.entries(POST_KEYS)) o[n] = settings[k] === 'auto' || settings[k] === undefined ? postAuto(k) : !!settings[k]; post.set(o); }
  applyPost();
  const light = { el: 1, warm: 0, night: false };
  camera.layers.enable(LAYER_ARMS); camera.layers.enable(LAYER_MIRROR);   // 后视镜相机看不到手臂和镜面层

  status(fmt('正在加载 Glamis 高程数据（USGS 3DEP）…'));
  const terrainData = await TerrainData.load('data/');

  // ---------- 天空 + 太阳 ----------
  const sky = makeSky();
  sky.scale.setScalar(140000);
  const su = sky.material.uniforms;
  su.turbidity.value = 2.2; su.rayleigh.value = 1.1; su.mieCoefficient.value = 0.004; su.mieDirectionalG.value = 0.86;
  su.cloudCoverage.value = 0.12; su.cloudDensity.value = 0.35; su.cloudScale.value = 0.00012;
  scene.add(sky);
  const nightSky = gpu ? gpu.fx.makeNightSkyGPU(MOON_DIR) : makeNightSky();
  scene.add(nightSky);
  const SUN_I = 7.5;
  const sun = new THREE.DirectionalLight(0xfff1dd, SUN_I);
  sun.castShadow = true;
  sun.shadow.mapSize.set(Q.shadow, Q.shadow);
  const sc = sun.shadow.camera;
  sc.left = -Q.shadowBox; sc.right = Q.shadowBox; sc.top = Q.shadowBox; sc.bottom = -Q.shadowBox;
  sc.near = 1; sc.far = 1200;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 2;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xa8c8ff, 0xd9a66e, 0.15); // sky above, light bounced off the bright sand below
  scene.add(hemi);
  scene.fog = new THREE.FogExp2(0xc8d4e2, 0.000032);

  const sunDir = new THREE.Vector3();
  const pmrem = gpu ? new gpu.W.PMREMGenerator(renderer) : new THREE.PMREMGenerator(renderer);
  let envRT = null;
  let terrain = null, particles = null;
  let weather = null;
  function setSun(hours) {
    const night = !!settings.night;
    let el, warm, noonF = 0;
    const wx = weather ? weather.p : { sun: 1, env: 1 };
    if (night) {
      // full moon: cool, dim light from high in the sky
      sunDir.copy(MOON_DIR);
      el = Math.asin(MOON_DIR.y); warm = 0;
      su.sunPosition.value.set(0, -1, 0);
      sun.color.setRGB(0.42, 0.58, 1.0);
      // 月光与天光略提亮：保持夜色，同时让地形起伏、车辙与站点轮廓可辨（原 0.7 / 0.06 偏黑）。
      sun.intensity = 1.05 * wx.sun;
      hemi.intensity = 0.12 * wx.env;
    } else {
      // simple solar path for Glamis in spring: rises E, sets W, max elevation ~62 deg
      const t = (hours - 6) / 13.6; // 0 sunrise .. 1 sunset
      el = Math.max(-0.05, Math.sin(Math.PI * t)) * 62 * Math.PI / 180;
      noonF = Math.min(1, Math.max(0, (el * 180 / Math.PI - 35) / 25));
      const az = (90 + 180 * t) * Math.PI / 180; // from north, clockwise
      sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
      su.sunPosition.value.copy(sunDir);
      warm = 1 - Math.min(1, Math.max(0, (el * 180 / Math.PI - 4) / 45));
      sun.color.setRGB(1, 0.97 - warm * 0.2, 0.92 - warm * 0.38);
      sun.intensity = SUN_I * wx.sun * Math.min(1, Math.max(0.05, el * 180 / Math.PI / 8));
      hemi.intensity = 0.42 * wx.env * (1 - 0.2 * noonF);   // less flat sky fill at midday: the ripples keep their relief
    }
    // a touch less exposure under a high sun, so the bright sand stays out of the tone curve's white shoulder
    renderer.toneMappingExposure = night ? EXPO * 0.95 / 0.45 : EXPO * (1 - 0.12 * noonF);
    light.el = el; light.warm = warm; light.night = night;
    // the cars' orange lift / cabin fill follow the daylight
    setLookDaylight(night ? 0 : Math.min(1, Math.max(0, el * 180 / Math.PI / 8)) * wx.sun);
    // environment for reflections / sky light
    const envScene = new THREE.Scene();
    const sky2 = makeSky(); sky2.scale.setScalar(1000);
    // (very turbid skies render far too bright as a light source; haze is added below as a dust dome)
    sky2.material.uniforms.turbidity.value = Math.min(su.turbidity.value, 3.5);
    sky2.material.uniforms.rayleigh.value = Math.min(su.rayleigh.value, 1.3);
    sky2.material.uniforms.mieCoefficient.value = su.mieCoefficient.value;
    sky2.material.uniforms.mieDirectionalG.value = su.mieDirectionalG.value;
    sky2.material.uniforms.sunPosition.value.copy(sunDir);
    sky2.material.uniforms.showSunDisc.value = 0;
    sky2.material.uniforms.cloudCoverage.value = su.cloudCoverage.value;
    sky2.material.uniforms.cloudDensity.value = su.cloudDensity.value;
    if (!night) envScene.add(sky2);
    else envScene.add(new THREE.Mesh(new THREE.SphereGeometry(800, 32, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.012, 0.018, 0.04), side: THREE.BackSide })));
    if (weather && weather.p.tint > 0) {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(800, 32, 16), new THREE.MeshBasicMaterial({
        color: new THREE.Color(0.78, 0.62, 0.44).multiplyScalar(0.25 + 0.9 * Math.max(0.1, Math.sin(el)) * wx.sun),
        side: THREE.BackSide, transparent: true, opacity: Math.min(0.97, weather.p.tint * 0.97), depthWrite: false }));
      envScene.add(dome);
    }
    // sand-coloured ground hemisphere so chrome reflects the desert floor
    const ground = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.43, 0.30).multiplyScalar(night ? 0.04 : 0.6 + 0.6 * Math.sin(el)), side: THREE.BackSide }));
    envScene.add(ground);
    if (envRT) envRT.dispose();
    envRT = pmrem.fromScene(envScene, 0, 0.1, 2000);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.45 * wx.env;   // less sky in the reflections: black paint stays black
    if (terrain) { terrain.material.envMap = envRT.texture; terrain.material.envMapIntensity = 0.38 * wx.env; terrain.material.needsUpdate = true; }
    // fog colour: a pale blue-grey desert haze, darker than the horizon sky (fogging into the near-white sky turned the far dunes white)
    const fogC = night ? new THREE.Color(0.30, 0.40, 0.62) : new THREE.Color().setRGB(0.50, 0.47, 0.48).lerp(new THREE.Color(0.63, 0.50, 0.37), warm * 0.6);
    if (weather) weather.tintFog(fogC);
    if (night) {
      fogC.multiplyScalar(0.07);
      if (sky.visible) { sky.visible = false; nightSky.visible = true; } else { nightSky.visible = false; scene.background = fogC.clone(); }
    } else nightSky.visible = false;
    scene.fog.color.copy(fogC);
    if (terrain) {
      // sunlit sand all around throws warm light back into the shade
      terrain.uniforms.uBounce.value.setRGB(1.0, 0.8, 0.62).multiply(sun.color).multiplyScalar(sun.intensity * Math.max(0, sunDir.y) * 0.32);
      terrain.uniforms.uSunDir.value.copy(sunDir);
      terrain.bakeSunShadow(sunDir);
    }
    if (particles) {
      particles.uniforms.uSunDir.value.copy(sunDir);
      particles.uniforms.uSunColor.value.copy(sun.color).multiplyScalar(sun.intensity / SUN_I);
      particles.uniforms.uFogColor.value.copy(fogC);
      // dust picks up the colour of the haze it hangs in (tan in a sandstorm, cool blue sky light when clear)
      particles.uniforms.uAmbient.value.setRGB(0.44, 0.40, 0.38).lerp(fogC, weather ? Math.min(1, weather.p.tint * 1.2) : 0).multiplyScalar(0.5 + 0.5 * Math.max(0.2, Math.sin(el)) * (weather ? weather.p.env : 1));
      if (night) {
        // moonlit dust should read as faint sand, not grey smoke: same brightness as the moonlit dunes, warm sand tint
        // warm-neutral so the dust keeps the sand's tan colour (a blue moon tint turned it grey)
        particles.uniforms.uAmbient.value.setRGB(0.03, 0.024, 0.019);
        particles.uniforms.uSunColor.value.setRGB(0.11, 0.085, 0.064);
      }
    }
  }

  // ---------- 地形 ----------
  status(fmt('正在生成地形（CDLOD，GPU 梯度与阴影烘焙）…'));
  terrain = new TerrainRenderer(renderer, terrainData, { patchRes: Q.patchRes, leafSize: Q.leafSize, lodRange0: Q.lodRange0, gradRes: Q.gradRes, sunShadowRes: Q.sunShadowRes, gpu: gpu?.terrain });
  terrain.sunLight = sun;
  if (gpu) sun.shadow.camera.layers.enable(gpu.merge.SHADOW_LAYER);   // the cars' merged shadow casters
  scene.add(terrain.mesh);
  if (!gpu) {
    // 把五种地表的视觉分区烘焙成 RGBA 遮罩（WebGL 地形着色器直接按世界坐标采样）
    const zm = buildVisualZoneMask();
    const ztex = new THREE.DataTexture(zm.data, zm.size, zm.size, THREE.RGBAFormat, THREE.UnsignedByteType);
    ztex.wrapS = ztex.wrapT = THREE.ClampToEdgeWrapping;
    ztex.magFilter = ztex.minFilter = THREE.LinearFilter;
    ztex.needsUpdate = true;
    terrain.uniforms.uZoneMask.value = ztex;
    terrain.uniforms.uZoneInfo.value.set(zm.worldSize, 0, 0, 1);
  }
  const Deformer = gpu ? gpu.fx.SandDeformerGPU : SandDeformer;
  const deform = new Deformer(renderer, { res: Q.deformRes, texel: Q.deformTexel });
  terrain.uniforms.uDeform.value = deform.texture;
  // a coarser rut map reaching 200+ m out, so tracks are already there before you get close
  const deformFar = new Deformer(renderer, { res: Q.farRes, texel: Q.farTexel, coarse: true });
  terrain.uniforms.uDeform2.value = deformFar.texture;
  const deforms = [deform, deformFar];
  // 车辙记录：浏览器本地内存 + IndexedDB 保留 48 小时，不写入服务端
  const tlog = new TrackLog();
  const ruts = tracksFor(terrainData);
  deform.log = tlog; deformFar.log = tlog; ruts.log = tlog;
  tlog.onTile = (t) => { for (const d of deforms) d.replay(t.tx * TILE - 4, t.tz * TILE - 4, (t.tx + 1) * TILE + 4, (t.tz + 1) * TILE + 4); };
  particles = new SandParticles(scene, { grains: Q.grains, dust: Q.dust, makeMaterial: gpu ? gpu.fx.makeParticleMaterialFactory(terrain) : undefined });
  for (const k of ['uLP', 'uLD', 'uLC']) particles.uniforms[k] = terrain.uniforms[k]; // same car lights light the dust
  particles.uniforms.uFogDensity.value = scene.fog.density;
  particles.emitScale = settings.particles;
  // 实拍沙地贴图（assets/textures，Poly Haven CC0）：默认全图，可在设置中关闭或只保留起点测试区
  const texLoader = new THREE.TextureLoader();
  const loadTex = (f, srgb) => texLoader.loadAsync('assets/textures/' + f).then((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = Q.aniso; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    return t;
  });
  let sandTexReady = false;
  Promise.all([loadTex('sand_03_diff_2k.webp', true), loadTex('sand_03_nor_gl_2k.webp'), loadTex('aerial_beach_01_diff_2k.webp', true), loadTex('aerial_beach_01_nor_gl_2k.jpg')])
    .then(([a, b, c, d]) => {
      const u = terrain.uniforms;
      u.uSandTex.value = a; u.uSandNor.value = b; u.uRipTex.value = c; u.uRipNor.value = d;
      u.uTexAvg.value.set(0.122, 0.25); // mean linear luminance of the two diffuse maps
      sandTexReady = true; applySandTex(settings.sandTex);
    }).catch((e) => console.warn('sand textures not found in assets/textures, using procedural sand only', e));
  function applySandTex(mode) {
    terrain.uniforms.uTexInfo.value.set(SPAWN.x, SPAWN.z, 160, sandTexReady ? ({ off: 0, patch: 1, all: 2 }[mode] ?? 1) : 0);
  }
  weather = new Weather({ scene, sky, particles });
  weather.windScale = settings.wind;
  weather.set(settings.weather);
  function applyShadows(level) {
    const size = { low: 2048, high: 4096, ultra: Q.shadow }[level];
    sun.castShadow = level !== 'off';
    if (size && sun.shadow.mapSize.x !== size) {
      sun.shadow.mapSize.set(size, size);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
  }
  applyShadows(settings.shadows);
  function resize(w = window.innerWidth, h = window.innerHeight) {
    const width = Math.max(1, Number.isFinite(w) && w > 0 ? w : window.innerWidth);
    const height = Math.max(1, Number.isFinite(h) && h > 0 ? h : window.innerHeight);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(pixelRatioFor(width, height));
    renderer.setSize(width, height);
    post.setSize(width, height);
  }
  // 滑杆、启动与尺寸变化都经这里更新同一份倍率，再由预算函数统一封顶。
  function setRenderScale(value) {
    requestedRenderScale = Number(value);
    resize();
  }
  resize();

  return {
    renderer, gpu, gpuName, scene, camera, post, light, sky, su, nightSky, sun, hemi, sunDir, SUN_I, terrainData,
    terrain, particles, deform, deformFar, deforms, tlog, ruts, weather, setSun, applyPost, applySandTex, applyShadows, resize, setRenderScale,
  };
}
