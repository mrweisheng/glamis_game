// Glamis game - main game loop.
import * as THREE from 'three';
import { TrackPen, REC, TILE } from './track-log.js';
import { SandrailPhysics, SANDRAIL_SPEC } from './vehicle-physics.js';
import { PostFX } from './post.js';
import { Scenery } from './scenery.js';
import { EngineAudio, setListener } from './audio.js';
import { SfxBus } from './audio-sfx.js';
import { engineVoiceProfile, surfaceSoundParams } from './audio-mix.js';
import { NodePulse } from './node-pulse.js';
import { AIDriver, resolveCarContacts } from './ai-driver.js';
import { keyName } from './controls.js';
import { PLACES, placeXZ } from './places.js';
import { Radar } from './radar.js';
import { CAM_MODES, createCameraController } from './camera.js';
import { createKeyboardInput } from './input.js';
import { createDebugTeleport } from './debug-teleport.js';
import { createHudController } from './hud-controller.js';
import { createEnvironment } from './environment.js';
import { createWorldProps } from './world-props.js';
import { createLandmarks } from './landmarks.js';
import { createVehicleAssets } from './vehicle-assets.js';
import { Menu, loadSettings, saveSettings, formatPlayTime, formatTimestamp } from './menu.js';
import { createTitleScreen } from './title-screen.js';
import { CARS, CAR_IDS, GltfSandrail } from './gltf-sandrail.js';
import { t as T, fmt } from './text.js';
import { createDriveModeController, DRIVE_MODE, isDriveModeSupported } from './drive-mode.js';
import { createExplorationMap } from './exploration.js';
import { createMissionSystem, MISSION_STATUS, MISSION_EVENT } from './missions.js';
import { MISSION_DATA, MISSION_BY_ID, PICKUP_SPAWN, getNewGameStart } from './mission-data.js';
import { createParkingInteractionController, PARKING_STATE, PARKING_EVENT } from './parking-interaction.js';
import { SAVE_REASONS, SAVE_KEY_PREFIX, createEmptySnapshot, parseSaveText } from './save-game.js';
import { createPersistence } from './persistence.js';
import { QUALITY, SPAWN, resolveQuality } from './game-config.js';
import { createWorldSurfaceMap } from './world-zones.js';
import { createVehicleSlots, VEHICLE_SANDRAIL, VEHICLE_PICKUP } from './vehicle-slots.js';
import { HudUI, formatDistance } from './hud-ui.js';
import { MapView } from './map-view.js';
import { stepRouteProgress, ROUTE_EVENT, ROUTE_REASON } from './route-progress.js';
import { groundSpeedKmh, isVehicleGrounded, groundedWheelCount, evaluateStableMotion, evaluateStableTerrain, advanceStableHold } from './speed.js';
import { landmarkInSight, createSightingTracker } from './discovery.js';
import { loadWorldAssets } from './world-assets.js';
import { createColliderWorld } from './colliders.js';
import { createWorldPrompt } from './world-prompt.js';

const params = new URLSearchParams(location.search);
const settings = loadSettings();
const qName = resolveQuality(params, settings);
const Q = QUALITY[qName];

const $ = (id) => document.getElementById(id);
const status = (t) => { const el = $('loading-status'); if (el) el.textContent = t; };
// 本地耗时标记：不代替性能结论，仅供 tools/perf-route.mjs 拆分启动/首帧/控制/地图/切车/保存阶段。
const perfMark = (name) => { try { performance.mark(name); } catch { /* ignore */ } };
perfMark('glamis:start');

async function main() {
  const env = await createEnvironment({ params, settings, Q, qName, status, fmt, SPAWN });
  const { renderer, gpu, gpuName, scene, camera, post, light, sky, su, nightSky, sun, hemi, sunDir, SUN_I, terrainData,
    terrain, particles, deform, deformFar, deforms, tlog, ruts, weather, setSun, applyPost, applySandTex, applyShadows, resize: resizeViewport, setRenderScale: setRenderScaleRequest } = env;
  resizeViewport();
  // 世界建筑与设施模型（assets/world/*.glb）与地形并行加载完成后再搭建地标、任务现场与车棚。
  status(fmt('正在加载现场建筑与设施模型…'));
  await loadWorldAssets();
  // 暂停时冻结静态 3D：只有视口、画面设置或车辆/镜头变化才标脏重绘一帧，菜单与滑块仍响应。
  let viewDirty = true;
  addEventListener('resize', () => { resizeViewport(); viewDirty = true; });
  let renderFault = false, renderFaultReason = '';
  let timeOfDay = Number(params.get('tod') ?? settings.tod); // hours
  setSun(timeOfDay);

  // ---------- local car ----------
  let lightsOn = !!settings.night; // N toggles the light bars and whips (they come on at night)
  // Only your own car is loaded before the game starts. The light models the computer riders drive
  // follow in the background; the big detailed ones (GLX pro, GLX pro 2, Trax) only when someone drives one.
  const vehicleAssets = createVehicleAssets({ gpu, scene, settings, getLightsOn: () => lightsOn, getRadar: () => radar, getTerrain: () => terrain });
  const { templates, ensureCar, BOT_CARS, specFor, makeVisual, makePlayerModel } = vehicleAssets;
  if (settings.car !== 'classic' && !CARS[settings.car]) settings.car = CAR_IDS[0];
  if (CARS[settings.car]) {
    status(fmt('正在加载你的沙地车…'));
    const loads = [ensureCar(settings.car, (f) => status(fmt('正在加载你的沙地车… {pct}%', { pct: Math.round(f * 100) })))];
    // 物理规格不随涂装漂移：即使换了其他模型，也固定使用默认 pro 的已标定规格。
    if (settings.car !== 'pro') loads.push(ensureCar('pro'));
    await Promise.all(loads);
  } else {
    await ensureCar('pro');
  }
  const availableCars = Object.keys(templates);
  if (!availableCars.length) console.warn('No .glb sandrails found in assets/, using the built-in model');
  if (settings.car !== 'classic' && !templates[settings.car]) settings.car = 'classic';
  status(fmt('正在组装沙地车…'));

  // ---------- 双车独立状态槽 ----------
  // 两辆车同时存在，各自保存位置、朝向、物理状态与四驱模式；切车只切换“当前车辆”，绝不复制另一辆车的坐标。
  const slots = createVehicleSlots();
  const vehicles = {};
  // 沙地车：出生即可驾驶。涂装只改变外观，本次会话的物理规格固定为出生时那套。
  const sandrailCar = new SandrailPhysics(terrainData, templates.pro?.spec || SANDRAIL_SPEC);
  // 新档固定出生点并朝向 M01 试跑入口（旗口中心）；与显式新建共用同一份纯数据。
  const newGameStart = getNewGameStart();
  const bestYaw = newGameStart.yaw;
  sandrailCar.reset(newGameStart.x, newGameStart.z, bestYaw);
  // 皮卡：独立四驱规格；未解锁时停在北杆附近且不可选。
  status(fmt('正在加载你的沙地车…'));
  const pickupTemplate = await ensureCar('pickup', (f) => status(fmt('正在加载你的沙地车… {pct}%', { pct: Math.round(f * 100) })));
  const pickupAvailable = !!pickupTemplate;
  const pickupCar = new SandrailPhysics(terrainData, pickupTemplate?.spec || SANDRAIL_SPEC);
  pickupCar.reset(PICKUP_SPAWN.x, PICKUP_SPAWN.z, 0);
  function makeSlot(id, carObj, modelId) {
    return {
      id,
      car: carObj,
      model: makePlayerModel(modelId),
      drive: id === VEHICLE_PICKUP ? createDriveModeController({ vehicleId: VEHICLE_PICKUP }) : null,
      surface: createWorldSurfaceMap(),
      surfaceType: 'sand',
      prevContact: null, prevDist: null, pens: null,
    };
  }
  vehicles[VEHICLE_SANDRAIL] = makeSlot(VEHICLE_SANDRAIL, sandrailCar, settings.car);
  vehicles[VEHICLE_PICKUP] = makeSlot(VEHICLE_PICKUP, pickupCar, 'pickup');
  let car = vehicles[slots.current].car;
  let model = vehicles[slots.current].model;
  function syncVehicleVisual(id) {
    const slot = vehicles[id];
    if (!slot) return;
    const st = slot.car.getState();
    slot.model.root.position.copy(slot.car.pos);
    slot.model.root.quaternion.copy(slot.car.quat);
    slot.model.update(st.w, slot.car.steerAngle);
    // 未解锁的皮卡不是玩家可驾驶实体，不能在场景原点或北杆提前露出。
    slot.model.root.visible = id === VEHICLE_SANDRAIL || (slots.isUnlocked(id) && (id !== VEHICLE_PICKUP || pickupAvailable));
  }
  function syncAllVehicleVisuals() { for (const id of [VEHICLE_SANDRAIL, VEHICLE_PICKUP]) syncVehicleVisual(id); }
  syncAllVehicleVisuals();
  for (const v of Object.values(vehicles)) {
    v.car.autoTrans = settings.autoTrans; v.car.wheelieControl = settings.wheelieControl; v.car.steerAssist = settings.steerAssist;
  }
  // 沙地车换涂装：只换外观模型，物理对象与坐标保持不变。
  function applySkin(id) {
    const slot = vehicles[VEHICLE_SANDRAIL];
    const old = slot.model;
    scene.remove(old.root);
    old.live?.dispose();
    slot.model = makePlayerModel(id);
    if (slots.current === VEHICLE_SANDRAIL) { model = slot.model; cameraCtrl.reset(); radarVis(); }
    syncVehicleVisual(VEHICLE_SANDRAIL);
    setLights(lightsOn);
  }

  // ---------- computer-driven sandrails ----------
  const bots = [];
  function setBotCount(n) {
    while (bots.length > n) { const b = bots.pop(); scene.remove(b.model.root); b.label.remove(); }
    while (bots.length < n) {
      // each computer car gets one of your models, the others before repeats
      const ready = BOT_CARS.filter(id => templates[id]);
      const pool = ready.filter(id => id !== settings.car);
      const carId = pool.length ? pool[bots.length % pool.length] : (ready[0] || 'classic');
      const b = new AIDriver(terrainData, bots.length, specFor(carId));
      b.carId = carId;
      if (CARS[carId] && templates[carId]) b.tint = parseInt(CARS[carId].color.slice(1), 16);
      b.spawnNear(car.pos.x, car.pos.z, 80, 450);
      b.skill = settings.aiSkill;
      b.car.gravity = settings.gravity; b.car.grip = settings.grip; b.car.softness = settings.softness;
      b.model = makeVisual(carId, b.tint);
      scene.add(b.model.root);
      b.label = document.createElement('div'); b.label.className = 'tag'; document.body.appendChild(b.label);
      b.prevContact = [null, null, null, null]; b.prevDist = [0, 0, 0, 0];
      b.pens = [new TrackPen(), new TrackPen(), new TrackPen(), new TrackPen()];
      bots.push(b);
    }
    updatePlayerList?.();
  }

  // ---------- 单人玩家信息 ----------
  const playerName = localStorage.getItem('glamis-name') || fmt('车手 {n}', { n: Math.floor(Math.random() * 900 + 100) });
  function updatePlayerList() {
    $('players').textContent = bots.length ? fmt('{n} 台电脑沙地车', { n: bots.length }) : '';
  }
  setBotCount(settings.aiCount);
  updatePlayerList();
  // scenery: bushes on the flats, camps with RVs and parked rails at Glamis Flats and Osborne Overlook
  const SCN = { ultra: { budget: 3500, radius: 550, shadows: true, parked: 3 }, high: { budget: 2500, radius: 420, shadows: true, parked: 2 }, low: { budget: 1000, radius: 260, shadows: false, parked: 0 } }[qName];
  const scenery = new Scenery(scene, terrainData, SCN);
  const landmarks = createLandmarks({ scene, terrainData, spawn: SPAWN, spawnYaw: bestYaw });
  const parkedModel = (k) => { const ready = BOT_CARS.filter(id => templates[id]); return ready.length ? new GltfSandrail(templates[ready[(k + 3) % ready.length]]).root : null; };
  scenery.buildCamps(terrainData.meta, parkedModel);
  scenery.setEnabled(settings.scenery !== false);
  Promise.all(BOT_CARS.map(id => ensureCar(id))).then(() => {
    scenery.addParked(parkedModel);
    if (!bots.length) return;
    const n = bots.length; setBotCount(0); setBotCount(n);
  });

  // ---------- input ----------
  // 每个动作都可以在暂停菜单（M → 操作与重绑定）里改键（仅键盘与鼠标）
  let binds = null; // menu.bindings, once the menu exists
  let titleScreen = null;
  let titleStale = false;
  let sessionStarted = false;
  let physicsFaultNotified = false;
  const ACT = {
    camera: () => setSetting('camMode', (cameraCtrl.modeIndex + 1) % CAM_MODES.length),
    reset: () => flipUpright(),
    hud: () => document.body.classList.toggle('hud-hidden'),
    help: () => setSetting('showHelp', !settings.showHelp),
    shiftUp: () => shift(true), shiftDown: () => shift(false),
    assist: () => { setSetting('steerAssist', !car.steerAssist); toast(T(car.steerAssist ? 'toast.assist.on' : 'toast.assist.off')); },
    wheelie: () => { setSetting('wheelieControl', !car.wheelieControl); toast(T(car.wheelieControl ? 'toast.wheelie.on' : 'toast.wheelie.off')); },
    time: () => {
      // 7 AM ... 7 PM, then night, then morning again
      if (settings.night) { setSetting('night', false); setSetting('tod', 7); toast(fmt('时间 {t}', { t: '07:00' })); }
      else if (timeOfDay >= 19) { setSetting('night', true); toast(fmt('夜晚（按 {key} 开关灯条）', { key: keyName(binds.lights.keys[0]) })); }
      else {
        setSetting('tod', Math.floor(timeOfDay) + 1);
        const hh = Math.floor(timeOfDay), mm = String(Math.round((timeOfDay % 1) * 60)).padStart(2, '0');
        toast(fmt('时间 {t}', { t: `${String(hh).padStart(2, '0')}:${mm}` }));
      }
    },
    // 正常玩法没有景点传送：传送只保留在调试钩子 window.__game.teleport 里。
    driveMode: () => toggleDriveMode(),
    map: () => toggleMap(),
    recover: () => recover(),
    lights: () => { setLights(!lightsOn); toast(T(lightsOn ? 'toast.lights.on' : 'toast.lights.off')); },
    name: () => { const n = prompt(fmt('你的车手名字'), playerName); if (n) { localStorage.setItem('glamis-name', n); location.reload(); } },
  };
  function shift(up) {
    // in automatic this is a short paddle-shift override (vehicle-physics.js); the full manual gearbox is in M > Controls
    if (up) car.input.shiftUp = true; else car.input.shiftDown = true;
  }
  const keyInput = createKeyboardInput({
    settings, getAudio: () => audio,
    getBinds: () => binds,
    isTitleOpen: () => !!titleScreen?.isOpen(),
    isMenuOpen: () => menu.open,
    isMapOpen: () => mapView.isOpen(),
    isBlocked: () => renderFault,
    closeMap: () => mapView.close(),
    toggleMenu: () => menu.toggle(),
    handleMapKey: (e) => mapView.handleKey(e),
    actions: ACT,
    getHud: () => hud,
    getCar: () => car,
  });
  const { keys, input } = keyInput;
  // help panel lists the player's own keys
  const KEY_HELP = [['throttle', 'help.throttle'], ['brake', 'help.brake'], [['left', 'right'], 'help.steer'], ['handbrake', 'help.handbrake'],
    ['camera', 'help.camera'], ['reset', 'help.reset'], ['time', 'help.time'],
    ['lights', 'help.lights'], ['interact', 'help.interact'], ['map', 'help.map'], ['driveMode', 'help.driveMode'], [['shiftDown', 'shiftUp'], 'help.shift'],
    ['wheelie', 'help.wheelie'], ['assist', 'help.assist'], ['name', 'help.name'], [['hud', 'help'], 'help.hide']];
  function renderHelp() {
    const sep = ' 或 ';
    const k = (id) => binds[id].keys.filter(Boolean).map(keyName).join(sep) || '-';
    const rows = KEY_HELP.map(([ids, dk]) => `<div><b>${(Array.isArray(ids) ? ids.map(k).join(' · ') : k(ids)).replace(/</g, '&lt;')}</b>${T(dk)}</div>`);
    rows.push(`<div><b>M / Esc</b>${fmt('暂停菜单：地图、任务、车辆、存档、操作、设置')}</div>`);
    $('help').innerHTML = rows.join('');
  }
  addEventListener('pointerdown', () => audio.start());

  let flipT = 0; const _upChk = new THREE.Vector3();
  const prevComp = [], prevGround = [], _lf = new THREE.Vector3(), _lu = new THREE.Vector3(); let airT = 0, thumpT = 0, lastGear = 1;


  // ---------- camera ----------
  const cameraCtrl = createCameraController({ camera, terrainData, settings, getCar: () => car, getModel: () => model, getRadarVis: () => radarVis });
  const _f = new THREE.Vector3();
  renderer.domElement.addEventListener('pointerdown', (e) => { cameraCtrl.beginDrag(); renderer.domElement.setPointerCapture(e.pointerId); });
  renderer.domElement.addEventListener('pointerup', () => cameraCtrl.endDrag());
  renderer.domElement.addEventListener('pointermove', (e) => cameraCtrl.drag(e.movementX, e.movementY));
  renderer.domElement.addEventListener('wheel', (e) => cameraCtrl.zoom(e.deltaY));

  // ---------- tracks ----------
  // 每辆车各自保留轨迹笔与上一点接触；切车时整体交换，不共享、不复制坐标。
  let prevContact = [null, null, null, null];
  let prevDist = [0, 0, 0, 0];
  let pens = [new TrackPen(), new TrackPen(), new TrackPen(), new TrackPen()];
  const _rec = new Float32Array(REC);
  // 本车与电脑车的车辙写入本地会话记录（48 小时内有效）
  function stampWheel(idx, contact, fwd, sink, surf, vLat, onGround, front, dist, prev, prevD, halfW, pen, hill = 0) {
    if (!onGround) { if (pen) { const r = pen.lift(); if (r) tlog.addOwn(r); } return false; }
    let x0 = contact.x, z0 = contact.z, d0 = dist;
    if (prev && Math.hypot(prev.x - contact.x, prev.z - contact.z) < 4) { x0 = prev.x; z0 = prev.z; d0 = prevD; }
    const slip = Math.min(1, Math.max(0, (Math.abs(surf) - 0.6) / 3));
    const turnDig = Math.min(0.05, Math.abs(vLat) * 0.012);
    const soft = 1 + 0.5 * hill; // loose sand on dune faces takes deeper prints
    const r = _rec;
    r[0] = x0; r[1] = z0; r[2] = contact.x; r[3] = contact.z;
    r[4] = halfW; r[5] = (front ? 0.12 : 0.20) * soft;
    r[6] = (front ? 0.03 : 0.045) + sink * 1.25 * soft + turnDig + slip * 0.05;
    r[7] = 0.02 + (sink + turnDig) * 0.5 * soft + slip * 0.03;
    r[8] = d0; r[9] = dist;
    r[10] = front ? 0.012 : 0.025 + slip * 0.03; r[11] = slip; r[12] = front ? 1 : 0;
    r[13] = front ? Math.min(1, 0.25 + Math.abs(vLat) * 0.08) : Math.min(1, 0.35 + slip);
    r[14] = sink; r[15] = 0;
    for (const d of deforms) if (d.inWindow(contact.x, contact.z)) d.stamp(r);
    if (pen) { const out = pen.feed(r, pen === pens[idx] ? 1.0 : 1.5); if (out) tlog.addOwn(out); }
    return true;
  }


  // ---------- lights ----------
  function setLights(on) {
    lightsOn = on;
    for (const v of Object.values(vehicles)) { v.model.lights?.setOn(on); v.model.setLamps?.(on); }
    for (const b of bots) { b.model.lights?.setOn(on); b.model.setLamps?.(on); } // computer sandrails follow yours
  }
  const _lp = new THREE.Vector3(), _ld = new THREE.Vector3(), _wind = new THREE.Vector3();
  const BAR_C = new THREE.Color(1.0, 0.96, 0.9), _wc = new THREE.Color();
  // light the sand: light bars of the nearest cars, whip glow of the closest few
  function updateCarLights(dt, list) {
    _wind.set(Math.sin(weather.windDir), 0, Math.cos(weather.windDir)).multiplyScalar(weather.windSpeed);
    for (const it of list) it.model.lights?.update(dt, it.vel, it.model.root.quaternion, it.d, _wind, it.rough || 0);
    const U = terrain.uniforms;
    let n = 0;
    // in daylight the sun drowns the LEDs out; they show at dusk and at night
    const dark = settings.night ? 1 : Math.max(0.03, Math.min(1, (0.25 - sunDir.y) / 0.25));
    const lit = list.filter(it => it.model.lights?.on).sort((a, b) => a.d - b.d);
    for (const it of lit) {
      if (n >= 10) break;
      it.model.lights.barWorld(_lp, _ld);
      U.uLP.value[n].set(_lp.x, _lp.y, _lp.z, 1100 * dark);
      U.uLD.value[n].set(_ld.x, _ld.y, _ld.z, 1);
      U.uLC.value[n].set(BAR_C.r, BAR_C.g, BAR_C.b);
      n++;
    }
    for (const it of lit) {
      if (n >= 16 || it.d > 120) break;
      for (let i = 0; i < 2 && n < 16; i++) {
        it.model.lights.whipWorld(i, _lp);
        U.uLP.value[n].set(_lp.x, _lp.y, _lp.z, 1.6 * dark);
        U.uLD.value[n].set(0, 0, 0, 0);
        _wc.set(0xffffff).lerp(it.model.lights.color, 0.3);
        U.uLC.value[n].set(_wc.r, _wc.g, _wc.b);
        n++;
      }
    }
    U.uLN.value = n; particles.uniforms.uLN.value = n;
  }

  // ---------- HUD ----------
  const audio = new EngineAudio();
  // HUD 控制器在任务/停车/雷达创建后初始化；这里保留同名 toast 供初始化阶段使用。
  let hudCtrl = null;
  function toast(t) { hudCtrl?.toast(t); }
  $('gpu').textContent = fmt('{gpu} · {q} 画质', { gpu: gpuName, q: qName.toUpperCase() });
  if (!params.has('debug')) { $('gpu').style.display = 'none'; $('fps').style.display = 'none'; }
  // 最近两台电脑沙地车的 3D 引擎声（可选音效文件缺失时静默）
  const otherVoices = [new EngineAudio({ nearby: true, spatial: true }), new EngineAudio({ nearby: true, spatial: true })];
  const botAudio = otherVoices[0];
  audio.setVolume(settings.volume); for (const v of otherVoices) v.setVolume(0);
  window.__audio = { player: audio, bot: botAudio, others: otherVoices }; // tests: __audio.player.debug()
  // 一次性合成音效总线（audio-sfx.js）：音量跟随设置页的 volume；世界暂停时只放行界面提示音。
  const sfx = new SfxBus();
  sfx.setVolume(settings.volume);
  // 节点扩散动画（node-pulse.js）：叠加在 3D 画面上，动画结束后才把探索位图写进去。
  const _pulseV = new THREE.Vector3(), _pulseR = new THREE.Vector3();
  const nodePulse = new NodePulse({
    canvas: $('fx'),
    project: (x, y, z) => {
      _pulseV.set(x, y, z).project(camera);
      return {
        x: (_pulseV.x * 0.5 + 0.5) * innerWidth, y: (-_pulseV.y * 0.5 + 0.5) * innerHeight,
        visible: _pulseV.z < 1 && Math.abs(_pulseV.x) < 1.1 && Math.abs(_pulseV.y) < 1.1,
      };
    },
    getRight: () => _pulseR.set(1, 0, 0).applyQuaternion(camera.quaternion),
  });
  // the engine sound follows the driver's pedal, not throttleEff: wheelie control and steering
  // priority trim the engine torque all the time, and the sound should not drop out while W is held
  const pedal = (c) => c.gear === -1 && c.autoTrans ? c.input.brake : c.input.throttle;
  const _audioStart = audio.start.bind(audio);
  audio.start = () => { _audioStart(); for (const v of otherVoices) v.start(); };

  // the HUD minimap is hidden in the cockpit view (it would cover the chart plotter and the right
  // mirror; the DuneNav screen in the dash shows the map there)
  // optional: in the cockpit of a car with a live chart plotter (DuneNav) show the radar only on that screen
  function radarOnDash() { return !!(settings.radarCockpit === 'dash' && radarVis.cockpit && model?.live?.screens?.lowrance); }
  function radarVis() { $('radarwrap').classList.toggle('hidden', !settings.radar || radarOnDash()); }

  // ---------- menu (M) ----------
  status(fmt('正在绘制雷达地图…'));
  const radar = new Radar($('radar'), terrainData);
  radar.range = settings.radarRange;
  function applySetting(key, v) {
    viewDirty = true;
    const playerCars = Object.values(vehicles).map((s) => s.car);
    switch (key) {
      case 'autoTrans': for (const c of playerCars) { c.autoTrans = v; if (v && c.gear < 1) c.gear = 1; } break;
      case 'wheelieControl': for (const c of playerCars) c.wheelieControl = v; break;
      case 'steerAssist': for (const c of playerCars) c.steerAssist = v; break;
      case 'camMode': cameraCtrl.setMode(v); break;
      case 'volume': audio.setVolume(v); sfx.setVolume(v); break;
      case 'quality': {
        const u = new URL(location.href); u.searchParams.delete('q'); location.href = u.toString(); break;
      }
      case 'renderer': {
        const u = new URL(location.href); u.searchParams.delete('renderer'); location.href = u.toString(); break;
      }
      case 'renderScale': setRenderScaleRequest(v); break;
      case 'bloom': case 'heatHaze': case 'colorGrade': applyPost(); break;
      case 'scenery': scenery.setEnabled(v !== false); break;
      case 'shadows': applyShadows(v); break;
      case 'particles': particles.emitScale = v; break;
      case 'weather': weather.set(v); setSun(timeOfDay); break;
      case 'tod': timeOfDay = v; setSun(v); break;
      case 'night': setSun(timeOfDay); setLights(!!v); break;
      case 'wind': weather.windScale = v; weather.applyWind(); break;
      case 'aiCount': setBotCount(v); break;
      case 'car': {
        // 沙地车涂装：只换外观模型，物理对象与坐标保持不变。
        const go = () => { if (settings.car !== v) return; applySkin(v); setBotCount(0); setBotCount(settings.aiCount); };
        if (!CARS[v] || templates[v]) go();
        else {
          const name = CARS[v].label;
          toast(fmt('正在加载 {car}…', { car: name }));
          ensureCar(v, (f) => toast(fmt('正在加载 {car}… {pct}%', { car: name, pct: Math.round(f * 100) }))).then(go);
        }
        break;
      }
      case 'gravity': for (const c of playerCars) c.gravity = v; for (const b of bots) b.car.gravity = v; particles.gravity = v; break;
      case 'sandTex': applySandTex(v); break;
      case 'softness': for (const c of playerCars) c.softness = v; for (const b of bots) b.car.softness = v; break;
      case 'grip': for (const c of playerCars) c.grip = v; for (const b of bots) b.car.grip = v; break;
      case 'aiSkill': for (const b of bots) b.skill = v; break;
      case 'radar': case 'radarCockpit': radarVis(); break;
      case 'liveMirrors': for (const s of Object.values(vehicles)) s.model.live?.setMirrorsLive(v); break;
      case 'radarRange': radar.range = v; break;
      case 'showHelp': $('help').classList.toggle('hidden', !v); break;
      case 'uiScale': case 'hudOpacity': case 'reduceMotion': applyUiPrefs(); break;
    }
  }
  // 界面缩放 / HUD 不透明度 / 减少动态：只改 CSS 变量与根类，不改 3D 渲染管线
  const rootStyle = document.documentElement.style;
  function applyUiPrefs() {
    const scale = Math.min(125, Math.max(90, Number(settings.uiScale) || 100)) / 100;
    const opacity = Math.min(100, Math.max(60, Number(settings.hudOpacity) || 100)) / 100;
    rootStyle.setProperty('--ui-scale', String(scale));
    rootStyle.setProperty('--ui-inv', String(1 / scale));
    rootStyle.setProperty('--hud-opacity', String(opacity));
    document.body.classList.toggle('reduce-motion', !!settings.reduceMotion);
    if (radar) radar.reduceMotion = !!settings.reduceMotion;
    viewDirty = true;
  }
  // 热键或菜单改设置：应用、保存并同步菜单显示
  function setSetting(key, v) { settings[key] = v; saveSettings(settings); applySetting(key, v); menu.refresh(key); }
  const menu = new Menu($('menu'), settings, (key, v) => applySetting(key, v), {});
  binds = menu.bindings;
  renderHelp();
  menu.onBindings = renderHelp;
  for (const k of ['gravity', 'grip', 'softness']) applySetting(k, settings[k]);
  applySetting('radar', settings.radar);
  applySetting('showHelp', settings.showHelp);
  applyUiPrefs();

  // ---------- 任务 / 探索 / 停车交互 / 存档 / 地图 ----------
  const hud = new HudUI();
  const worldPrompt = createWorldPrompt({
    root: $('world-prompt'), keyEl: $('wp-key'), actionEl: $('wp-action'), subEl: $('wp-sub'),
    barEl: $('wp-bar'), fillEl: $('wp-fill'),
  });
  const missions = createMissionSystem();
  const exploration = createExplorationMap();
  const worldProps = createWorldProps({ scene, terrainData, missions, landmarkSpots: landmarks.spots });
  // 障碍碰撞世界：站点建筑、地标、营地房车/停放车辆与自然树木岩石；不阻挡地形物理。
  const colliderWorld = createColliderWorld();
  colliderWorld.addMany(worldProps.getColliders());
  colliderWorld.addMany(landmarks.getColliders?.() || []);
  colliderWorld.addMany(scenery.getColliders?.() || []);
  const debugTeleport = createDebugTeleport({
    params, terrainData, spawn: SPAWN, spawnYaw: bestYaw,
    getCar: () => car, getBots: () => bots, getPens: () => pens,
    clearContacts: (i) => { prevContact[i] = null; },
    getTlog: () => tlog, exploration, menu,
    resetCamera: () => cameraCtrl.reset(), onTeleport: () => resetRouteContinuity(), toast, fmt,
  });
  const teleport = (id) => debugTeleport.teleport(id, PLACES, placeXZ);
  let playTimeSec = 0;
  let parkingTargetId = null;
  let stableHoldSec = 0;
  let activeVehicleId = slots.current;
  let routePrev = null, routePrevVehicle = null, routeDiscontinuity = true;
  const routeNoticeByMission = new Map();
  function resetRouteContinuity() { routePrev = null; routePrevVehicle = null; routeDiscontinuity = true; stableHoldSec = 0; routeNoticeByMission.clear(); }
  // 远眺发现：每秒 4 次检查邻近候选，连续可见 0.6 秒才算发现；只吃模拟时间。
  const sightingTracker = createSightingTracker();
  let sightingAccum = 0;
  const _sightDir = new THREE.Vector3();

  const keyLabel = (id) => {
    const b = binds?.[id];
    if (!b) return '-';
    const keys = b.keys.filter(Boolean).map(keyName);
    return keys.length ? keys.join(' / ') : '-';
  };
  const vehicleName = (id) => T(id === VEHICLE_PICKUP ? 'vehicle.pickup.name' : 'vehicle.sandrail.name');
  const yawOf = (c) => { const f = new THREE.Vector3(0, 0, 1).applyQuaternion(c.quat); return Math.atan2(f.x, f.z); };

  const recordTextFor = (m) => {
    const branchId = missions.getRouteState?.(m.id)?.branchId || null;
    return m.recordTextByBranch?.[branchId] || m.recordText || T(m.objectiveKey) || m.objective || fmt('既有记录');
  };

  const landmarkLabel = (m) => ({
    M01: '奥兹莫比尔丘', M02: '菲勒坑', M03: '北杆', M04: '狗腿弯旧道', M05: '布劳利滑沙坡', M06: '奥斯本观景台',
    O01: '旧路基', O02: '砾石浅沟', O03: '格拉米斯平地', O04: '壁虎环路', O05: '蜥蜴丘', O06: '中国墙', O07: '大墙',
  })[m.id] || m.landmark || '';

  const missionView = (m) => {
    const objective = missions.getObjective(m.id);
    const objectivePoint = objective?.point || m.position;
    return {
      id: m.id,
      type: m.type,
      status: missions.getStatus(m.id),
      tracked: missions.trackedId === m.id,
      title: T(m.titleKey) || m.title,
      objective: objective?.textKey ? (T(objective.textKey) || objective.text) : (objective?.text || T(m.objectiveKey) || m.objective),
      objectiveKind: objective?.kind || 'onsite',
      landmark: landmarkLabel(m),
      position: m.position,
      objectivePoint,
      recordText: recordTextFor(m),
      completedAt: missions.completedAt[m.id] ?? null,
      distanceM: Math.hypot(car.pos.x - objectivePoint.x, car.pos.z - objectivePoint.z),
    };
  };
  const visibleMissions = () => MISSION_DATA.filter((m) => missions.getStatus(m.id) !== MISSION_STATUS.HIDDEN).map(missionView);

  const ACTION_LABEL = {
    M01: 'parking.action.confirm', M02: 'parking.action.restore', M03: 'parking.action.northPole',
    M04: 'parking.action.inspect', M05: 'parking.action.record', M06: 'parking.action.calibrate',
  };
  const actionLabelFor = (m) => T(ACTION_LABEL[m.id] || 'parking.action.record');
  const NODE_TOAST = { facility: 'map.node.facility', core: 'map.node.core' };
  const SURFACE_TOAST = { compacted_road: 'surface.hard', wash_hardpan: 'surface.hard', gravel: 'surface.gravel', bare_rock: 'surface.rock' };

  // ---- 双车切换：只换“当前车辆”指针，两车各自保留位置、朝向、物理状态与四驱模式 ----
  function activateVehicle(id) {
    const to = vehicles[id];
    if (!to) return;
    const from = vehicles[activeVehicleId];
    if (from && from !== to) {
      from.prevContact = prevContact; from.prevDist = prevDist; from.pens = pens;
      for (let i = 0; i < 4; i++) { const r = pens[i].lift(); if (r) tlog.addOwn(r); }
    }
    activeVehicleId = id;
    car = to.car; model = to.model;
    prevContact = to.prevContact || [null, null, null, null];
    prevDist = to.prevDist || [0, 0, 0, 0];
    pens = to.pens || [new TrackPen(), new TrackPen(), new TrackPen(), new TrackPen()];
    to.prevContact = prevContact; to.prevDist = prevDist; to.pens = pens;
    if (to.drive) to.car.applyDriveMode(to.drive.getState().params);
    syncAllVehicleVisuals();
    cameraCtrl.reset();
    radarVis();
    setLights(lightsOn);
  }

  function switchVehicle(id) {
    if (renderFault) return false;
    const check = slots.canSwitch(id);
    if (!check.ok) {
      if (check.reason === 'vehicle.locked') toast(fmt('完成北杆通电解锁皮卡'));
      return false;
    }
    if (id === VEHICLE_PICKUP && !pickupAvailable) { toast(fmt('车辆加载失败，当前车辆保持不变')); return false; }
    cancelParking();
    keyInput.clear();
    nodePulse.finish();          // 切车前先结算进行中的扩散动画，位图不会漏写
    sfx.stopAll();
    slots.switchTo(id);
    activateVehicle(id);
    viewDirty = true;
    perfMark('glamis:vehicle-switch');
    resetRouteContinuity();
    exploration.markDiscontinuity();   // 切车不连线
    sfx.play('vehicle.switch');
    toast(fmt('已切换到{vehicle}', { vehicle: vehicleName(id) }));
    saveNow();
    return true;
  }

  // ---- 翻正 / 脱困 ----
  function liftPens() {
    for (let i = 0; i < 4; i++) { prevContact[i] = null; const r = pens[i].lift(); if (r) tlog.addOwn(r); }
  }
  function flipUpright() {
    if (renderFault) return;
    // 只在低风险 / 低速或翻覆时生效，避免用来刷位移。
    const upY = _upChk.set(0, 1, 0).applyQuaternion(car.quat).y;
    if (upY > 0.6 && groundSpeedKmh(car) > 15) { toast(fmt('先减速到 15 km/h 以下再翻正车辆')); return; }
    cancelParking();
    resetRouteContinuity();
    car.reset(car.pos.x, car.pos.z, yawOf(car));
    liftPens();
    exploration.markDiscontinuity();   // 翻正不连线
    sfx.play('recover');
    toast(fmt('已翻正车辆'));
  }
  function recover() {
    if (renderFault) return;
    cancelParking();
    resetRouteContinuity();
    const pose = slots.getStable(slots.current);   // 不会送回北杆：北杆附近不记录稳定位置
    car.reset(pose.x, pose.z, pose.yaw || 0);
    liftPens();
    exploration.markDiscontinuity();   // 脱困不连线、不点亮未探索区域
    cameraCtrl.reset();
    sfx.play('recover');
    toast(fmt('已回到最近稳定位置'));
    saveNow();
  }

  // ---- 四驱 4H / 4L ----
  function toggleDriveMode() {
    if (renderFault) return;
    const slot = vehicles[slots.current];
    if (!slot.drive || !isDriveModeSupported(slots.current)) { sfx.play('drive.reject'); toast(fmt('四驱 4H / 4L 仅皮卡可用')); return; }
    const res = slot.drive.toggle(groundSpeedKmh(car));
    if (!res.ok) {
      sfx.play('drive.reject');
      toast(res.reason === 'drive.tooFast'
        ? fmt('{mode}：减速到 {max} km/h 以下再切换', { mode: slot.drive.getMode(), max: slot.drive.getState().switchMaxKmh })
        : fmt('先减速到 15 km/h 以下'));
      return;
    }
    slots.setDriveMode(slots.current, res.mode);
    sfx.play('drive.shift');
    toast(fmt('已切换到 {mode}', { mode: T(res.mode === DRIVE_MODE.LOW ? 'drive.hint4L' : 'drive.hint4H') }));
    saveNow();
  }

  // ---- 任务事件 ----
  // 节点扩散：0.8～1.2 s 动画配一次声音，动画结束后才把探索位图写进去；动画起不来时当场写入，位图不会漏。
  function startNodePulse(animation) {
    if (!animation) return;
    const nodeId = animation.nodeId;
    const started = nodePulse.play({
      x: animation.x, y: terrainData.height(animation.x, animation.z), z: animation.z,
      radiusM: animation.radius, durationSec: animation.durationSec,
      onDone: () => { exploration.commitNode(nodeId); },
    });
    // 扩散动画只负责视觉：结果音由任务完成事件统一播放一次，不叠加节点音。
    if (!started) exploration.commitNode(nodeId);
  }
  function handleMissionEvent(ev) {
    const m = ev.missionId ? MISSION_BY_ID[ev.missionId] : null;
    if (ev.type === MISSION_EVENT.COMPLETED && m) {
      // 一个完成事件只呈现一张结果卡：结果句 + 解锁/探索变化合并，不再叠加横幅、Toast 与第二个关闭框。
      const lines = [recordTextFor(m)];
      if (m.unlocksVehicle === 'pickup') {
        lines.push(pickupAvailable
          ? fmt('皮卡已经可用：按 {key} 打开地图就能换车，不必现在切换。', { key: keyLabel('map') })
          : fmt('皮卡资产加载失败，解锁状态已保留；请重新加载后再使用。'));
      }
      const node = exploration.activateNode(`mission:${m.id}`, m.position.x, m.position.z, m.nodeType || 'normal');
      if (node.activated && node.radius > 0) lines.push(fmt('探索范围已点亮 +{r} 米。', { r: node.radius }));
      hud.showRecordCard({
        title: fmt('现场记录'),
        body: lines.join(' '),
        hint: fmt('按 {key} 关闭', { key: keyLabel('interact') }),
        seconds: 14,
      });
      sfx.play('mission.complete', { variant: m.id });
      if (node.activated) startNodePulse(node.animation);
    } else if (ev.type === MISSION_EVENT.VEHICLE_UNLOCKED) {
      slots.unlock(ev.vehicleId);
      syncVehicleVisual(ev.vehicleId);
      // 北杆的解锁文案已合并进现场记录卡，不再重复弹横幅与第二组音效。
      if (ev.missionId === 'M03') return;
      if (ev.vehicleId === VEHICLE_PICKUP && !pickupAvailable) {
        toast('皮卡资产加载失败，解锁状态已保留；请重新加载后再使用');
      } else {
        hud.showBanner({ title: fmt('新车辆已解锁'), body: fmt('四驱越野皮卡已可用。可随时在地图或暂停菜单切换，不必现在换车。'), hint: fmt('按 {key} 关闭', { key: keyLabel('interact') }), seconds: 10 });
        sfx.play('unlock');
      }
    } else if (ev.type === MISSION_EVENT.BATCH_UNLOCKED) {
      if (!hud.isRecordCardOpen()) toast(fmt('新的主线任务已开放'));
    } else if (ev.type === MISSION_EVENT.DISCOVERED && m) {
      if (!hud.isRecordCardOpen()) toast(fmt('发现可选任务：{title}', { title: T(m.titleKey) }));
      sfx.play('mission.discover');
    }
  }
  function completeMission(id) {
    const res = missions.complete(id, { time: Date.now() });   // 最后现场交互完成即当场结算
    if (!res.ok) return;
    for (const ev of res.events) handleMissionEvent(ev);
    // 当前追踪任务完成后，若还有开放主线，自动接上一条，避免 HUD 空着。
    if (!missions.trackedId) {
      const nextMain = missions.getAvailableMainIds()[0];
      if (nextMain) missions.track(nextMain);
    }
    saveNow();
  }

  // ---- 停车交互 ----
  const parking = createParkingInteractionController({
    onEvent: (ev) => {
      if (ev.type === PARKING_EVENT.FEEDBACK) {
        // 即时动作的结果音与结算同帧，不再额外叠一次按键声；过程动作才播按下反馈。
        if (!parking.getState().immediate) sfx.play('parking.press');
        return;
      }
      if (ev.type === PARKING_EVENT.STARTED) { if (!parking.getState().immediate) sfx.play('parking.loop', { variant: parkingTargetId }); return; }
      if (ev.type === PARKING_EVENT.CANCELLED) { sfx.stop('parking.loop'); toast(fmt('已取消，可重新操作')); return; }   // 取消没有惩罚音
      if (ev.type === PARKING_EVENT.COMPLETED) {
        sfx.stop('parking.loop');
        const m = ev.record || MISSION_BY_ID[parkingTargetId];
        parkingTargetId = null;
        parking.setTarget(null);
        // 结果音统一由任务完成事件播放一次（北杆带通电低频），不叠停车成功声。
        if (m) completeMission(m.id);
      }
    },
  });
  // 停车过程中的机械动作不能跨切车、读档、翻正或脱困延续到另一辆车。
  function cancelParking() {
    if (parking.getState().state === PARKING_STATE.IN_PROGRESS) parking.cancel();
    if (parkingTargetId) worldProps.clearProgress(parkingTargetId);
    parkingTargetId = null;
    parking.setTarget(null);
    sfx.stop('parking.loop');
  }
  function updateParkingTarget() {
    let best = null, bestD = 80;
    for (const m of MISSION_DATA) {
      const st = missions.getStatus(m.id);
      if (st === MISSION_STATUS.HIDDEN || st === MISSION_STATUS.COMPLETED) continue;
      const objective = missions.getObjective(m.id);
      if (!objective || !objective.canInteract) continue;
      const p = objective.point || m.interaction?.point;
      if (!p) continue;
      const d = Math.hypot(car.pos.x - p.x, car.pos.z - p.z);
      if (d < bestD) { bestD = d; best = m; }
    }
    const id = best ? best.id : null;
    if (id === parkingTargetId) return;
    if (parkingTargetId) worldProps.clearProgress(parkingTargetId);
    sfx.stop('parking.loop');   // 目标换了：过程声必须收掉
    parkingTargetId = id;
    if (!best) { parking.setTarget(null); return; }
    const it = best.interaction;
    parking.setTarget({
      id: best.id, x: it.point.x, z: it.point.z, radiusM: it.radiusM,
      stopSpeedKmh: it.stopSpeedKmh, cancelSpeedKmh: it.cancelSpeedKmh,
      interaction: it, actionKey: it.actionKey, actionLabel: actionLabelFor(best), record: best,
    });
  }

  hudCtrl = createHudController({
    hud, radar, settings, missions, parking, vehicles, slots,
    getCar: () => car, keyLabel, radarOnDash, T, formatDistance,
  });

  // ---- 存档 ----
  let saveErrorShownAt = -Infinity;
  // 槽内驾驶偏好白名单：应用到运行时设置与两辆车，不写回设备级设置（画质/声音/按键等仍由设备级管理）。
  function applyGameplaySettings(gameplay) {
    if (!gameplay || typeof gameplay !== 'object') return;
    for (const key of ['gravity', 'grip', 'softness', 'steerAssist', 'wheelieControl', 'autoTrans']) {
      const value = gameplay[key];
      if (value === undefined) continue;
      if (settings[key] === value) continue;
      settings[key] = value;
      applySetting(key, value);
      menu?.refresh?.(key);
    }
    const skin = gameplay.skin;
    if (typeof skin === 'string' && CARS[skin] && skin !== settings.car) {
      settings.car = skin;
      applySetting('car', skin);
      menu?.refresh?.('car');
    }
  }
  const saveStatusEl = $('save-status');
  const saveStatusText = $('save-status-text');
  function updateSaveStatus(state) {
    if (!saveStatusEl) return;
    const failed = state && state.ok === false && !state.readOnly && state.error;
    if (!failed && !state?.readOnly) {
      saveStatusEl.classList.add('hidden');
      return;
    }
    saveStatusEl.classList.remove('hidden');
    if (state?.readOnly) {
      saveStatusText.textContent = fmt('存档已在另一个窗口更新，当前会话已暂停保存；请重新载入游戏。');
    } else {
      saveStatusText.textContent = fmt('保存失败，当前进度只在内存中。请检查浏览器存储后重试。');
    }
  }
  const persistence = createPersistence({
    storage: localStorage, slots, vehicles, missions, exploration, settings, sfx, nodePulse,
    activateVehicle, yawOf,
    getPlayTimeSec: () => playTimeSec,
    setPlayTimeSec: (v) => { playTimeSec = v; },
    onGameplaySettings: (gameplay) => applyGameplaySettings(gameplay),
    onSaveState: (state) => updateSaveStatus(state),
    onError: (e) => {
      console.warn('自动保存失败', e);
      const now = performance.now();
      if (now - saveErrorShownAt > 5000) {
        saveErrorShownAt = now;
        toast('保存失败，当前进度只在内存中，请检查浏览器存储后重试');
      }
    },
  });
  const saveManager = persistence.saveManager;
  function ensureCurrentVehicleAvailable() {
    if (slots.current === VEHICLE_PICKUP && !pickupAvailable) {
      const switched = slots.switchTo(VEHICLE_SANDRAIL);
      if (switched.ok) activateVehicle(VEHICLE_SANDRAIL);
      toast('皮卡资源加载失败，已临时使用沙地车；解锁状态与进度仍保留');
    }
  }
  const autoSaver = persistence.autoSaver;
  function saveNow() {
    if (renderFault) return { ok: false, reason: 'save.renderFault' };
    if (!sessionStarted) return { ok: false, reason: 'save.notStarted' };
    perfMark('glamis:save');
    return persistence.saveNow();
  }
  // 新建槽位：先在内存构建新档快照，以双副本协议原子写入并回读校验；旧副本在写入成功前仍是有效备份。
  // 失败时保留原存档与原会话（恢复自动保存），不先删除旧档。
  function reloadFreshSlot(slot) {
    if (persistence.readOnly) { toast('存档已在另一个窗口更新，当前会话为只读；请重新载入游戏后再操作'); return false; }
    const wasStarted = sessionStarted;
    const canResume = wasStarted && persistence.autosaveEnabled;
    sessionStarted = false;
    if (wasStarted) persistence.pauseAutosave();
    cancelParking();
    keyInput.clear();
    const fresh = createEmptySnapshot({ now: Date.now() });
    const res = saveManager.save(slot, fresh);
    if (!res.ok) {
      sessionStarted = wasStarted;
      if (wasStarted && canResume) persistence.resumeAutosave();
      toast('存档操作失败，请检查浏览器存储空间后重试');
      return false;
    }
    persistence.setActiveSlot(slot);
    location.reload();
    return true;
  }
  function resetSlotToEmpty(slot) {
    if (persistence.readOnly) { toast('存档已在另一个窗口更新，当前会话为只读；请重新载入游戏后再操作'); return false; }
    const wasActive = slot === persistence.activeSlot;
    const wasStarted = sessionStarted;
    const canResume = wasStarted && persistence.autosaveEnabled;
    if (wasActive) { sessionStarted = false; if (wasStarted) persistence.pauseAutosave(); cancelParking(); keyInput.clear(); }
    const res = saveManager.deleteSlot(slot);
    if (!res.ok) {
      if (wasActive) { sessionStarted = wasStarted; if (wasStarted && canResume) persistence.resumeAutosave(); }
      toast('存档操作失败，请检查浏览器存储空间后重试');
      return false;
    }
    if (wasActive) location.reload();
    return true;
  }
  $('save-status-retry')?.addEventListener('click', () => {
    if (persistence.readOnly) { location.reload(); return; }
    const res = saveNow();
    if (res?.ok) toast('已重新保存当前进度');
  });
  // 跨窗口改动检测：另一窗口写入同一槽位/活动槽时，本会话转只读并提示重新载入。
  addEventListener('storage', (e) => {
    if (e.key === null) {
      if (sessionStarted) { persistence.markExternalChange('存储被其他窗口清空'); toast('存储已在另一个窗口被清空，当前会话已暂停保存'); }
      else if (titleScreen?.isOpen()) { titleStale = true; titleScreen.refreshSummary(); }
      return;
    }
    if (!e.key) return;
    const active = persistence.activeSlot;
    const touchesActive = e.key === 'glamis-active-slot'
      || e.key === `${SAVE_KEY_PREFIX}${active}`
      || e.key.startsWith(`${SAVE_KEY_PREFIX}${active}:`);
    if (!touchesActive) return;
    if (!sessionStarted) {
      // 标题停留期间不启动自动保存；但继续游戏前必须重读磁盘，不能用启动时的旧内存覆盖另一窗口的更新。
      if (titleScreen?.isOpen()) { titleStale = true; titleScreen.refreshSummary(); }
      return;
    }
    persistence.markExternalChange('另一个窗口修改了当前存档');
    toast('存档已在另一个窗口更新，当前会话已暂停保存；请重新载入后继续');
  });

  // ---- 全屏地图 ----
  const mapView = new MapView({
    terrainData,
    onSound: (kind) => sfx.play('ui.' + kind),
    getState: () => ({
      exploration,
      formatDistance,
      missions: visibleMissions(),
      vehicles: [VEHICLE_SANDRAIL, VEHICLE_PICKUP].map((id) => {
        const v = vehicles[id];
        const unlocked = slots.isUnlocked(id);
        return {
          id,
          name: vehicleName(id),
          current: slots.current === id,
          unlocked,
          known: unlocked || slots.current === id,
          x: v.car.pos.x, z: v.car.pos.z, yaw: yawOf(v.car),
          driveMode: id === VEHICLE_PICKUP ? slots.getDriveMode(id) : null,
        };
      }),
      onTrack: (id) => { missions.track(id); saveNow(); },
      onSwitchVehicle: (id) => { switchVehicle(id); },
      onClose: () => { keyInput.clear(); },
    }),
  });
  function toggleMap(force) {
    if (renderFault) return false;
    const open = mapView.toggle(force);
    if (open) { menu.toggle(false); keyInput.clear(); perfMark('glamis:map-open'); }
    return open;
  }

  // ---- 菜单用的游戏接口 ----
  const gameApi = {
    onSound: (kind) => sfx.play('ui.' + kind),
    isTitleOpen: () => !!titleScreen?.isOpen(),
    openMap: () => toggleMap(true),
    recover,
    quitToTitle: () => { cancelParking(); saveNow(); persistence.autoSaver.stop(); sessionStarted = false; menu.toggle(false); mapView.close(); keyInput.clear(); viewDirty = true; titleScreen.show(); },
    getMissions: () => visibleMissions(),
    getMissionRecord: (id) => {
      const m = MISSION_BY_ID[id];
      if (!m) return null;
      return {
        id,
        title: T(m.titleKey) || m.title,
        body: recordTextFor(m),
        completedAt: missions.completedAt?.[id] ?? null,
      };
    },
    trackMission: (id) => { missions.track(id); saveNow(); },
    untrackMission: () => { missions.untrack(); saveNow(); },
    getVehicles: () => [VEHICLE_SANDRAIL, VEHICLE_PICKUP].map((id) => ({
      id,
      name: vehicleName(id),
      desc: T(id === VEHICLE_PICKUP ? 'vehicle.pickup.desc' : 'vehicle.sandrail.desc'),
      spec: T(id === VEHICLE_PICKUP ? 'vehicle.pickup.spec' : 'vehicle.sandrail.spec'),
      unlocked: slots.isUnlocked(id),
      current: slots.current === id,
      driveMode: id === VEHICLE_PICKUP ? slots.getDriveMode(id) : null,
    })),
    getSkins: () => CAR_IDS.filter((id) => id !== VEHICLE_PICKUP).map((id) => ({ id, label: CARS[id].label, current: settings.car === id })),
    setSkin: (id) => setSetting('car', id),
    switchVehicle,
    getSaveSlots: () => saveManager.listSlots(),
    getActiveSlot: () => persistence.activeSlot,
    getSaveStatus: () => ({
      lastSaveAt: persistence.lastSaveAt,
      readOnly: persistence.readOnly,
      readOnlyReason: persistence.readOnlyReason,
    }),
    newGame: (slot) => { reloadFreshSlot(slot); },
    loadSlot: (slot) => {
      if (persistence.readOnly) { toast('存档已在另一个窗口更新，当前会话为只读；请重新载入游戏后再操作'); return; }
      // 切槽前先把当前会话显式保存回旧槽；保存失败就留在原会话，不丢弃当前进度。
      if (slot !== persistence.activeSlot && sessionStarted) {
        const saved = saveNow();
        if (!saved.ok) {
          toast('当前存档保存失败，已取消切换；请检查浏览器存储后重试');
          return;
        }
      }
      const res = saveManager.load(slot);
      if (!res.ok) { toast(T(res.reason === SAVE_REASONS.INCOMPATIBLE ? 'save.incompatible' : 'save.corrupt')); return; }
      cancelParking();
      keyInput.clear();
      persistence.setActiveSlot(slot);
      const applied = persistence.applySnapshot(res.save);
      ensureCurrentVehicleAvailable();
      resetRouteContinuity();
      titleStale = false;
      sessionStarted = true;
      persistence.resumeAutosave();
      menu.toggle(false);
      if (res.recovered) toast('主副本损坏，已从备用副本恢复上次进度');
      else if (applied?.warnings?.length) toast('部分载具状态无效，已用本档稳定位置或出场安全锚重建');
      else if (res.migratedFrom) toast(T('save.migrated'));
      else toast(T('save.saved'));
    },
    resetSlot: (slot) => resetSlotToEmpty(slot),
    retrySave: () => saveNow(),
    exportSlot: (slot) => {
      const res = saveManager.load(slot);
      if (!res.ok) return null;
      return JSON.stringify(res.save);
    },
    previewImportText: (text) => {
      const parsed = parseSaveText(text, { now: Date.now() });
      if (!parsed.ok) return { ok: false, reason: parsed.reason };
      const snap = parsed.snapshot;
      const statuses = snap.missions?.status || {};
      const mainDone = MISSION_DATA.filter((m) => m.type === 'main' && statuses[m.id] === 'completed').length;
      const returnPayload = {
        ok: true,
        migrateFrom: parsed.migratedFrom,
        warnings: parsed.warnings || [],
        summary: {
          savedAt: snap.savedAt,
          playTimeSec: snap.playTimeSec,
          mainCompleted: mainDone,
          mainTotal: MISSION_DATA.filter((m) => m.type === 'main').length,
          pickupUnlocked: snap.unlockedVehicles.includes('pickup'),
          currentVehicle: snap.currentVehicle,
        },
      };
      return returnPayload;
    },
    importSlotText: (slot, text) => {
      if (renderFault) return false;
      if (persistence.readOnly) { toast('存档已在另一个窗口更新，当前会话为只读；请重新载入游戏后再操作'); return false; }
      const parsed = parseSaveText(text, { now: Date.now() });
      if (!parsed.ok) { toast(T(parsed.reason === SAVE_REASONS.INCOMPATIBLE ? 'save.incompatible' : 'save.corrupt')); return false; }
      const replacesActive = slot === persistence.activeSlot;
      let wasStarted = false, canResume = false;
      if (replacesActive) {
        // 活动槽导入会替换当前世界：写入前先冻住旧会话，防止 pagehide/定时器把旧内存写回导入档。
        // 写入失败则恢复原会话；成功则保持冻结直至重载完成。
        wasStarted = sessionStarted;
        canResume = wasStarted && persistence.autosaveEnabled;
        sessionStarted = false;
        if (wasStarted) persistence.pauseAutosave();
        cancelParking();
        keyInput.clear();
        nodePulse.cancel();
        sfx.stopAll();
      }
      const saved = saveManager.save(slot, parsed.snapshot);
      if (!saved.ok) {
        if (replacesActive) {
          sessionStarted = wasStarted;
          if (wasStarted && canResume) persistence.resumeAutosave();
        }
        toast('导入写入失败，请检查浏览器存储空间后重试');
        return false;
      }
      if (replacesActive) { location.reload(); return true; }
      toast(fmt('已导入到存档 {n}', { n: slot }));
      return true;
    },
    getHelpRows: () => KEY_HELP.map(([ids, dk]) => [(Array.isArray(ids) ? ids.map(keyLabel).join(' · ') : keyLabel(ids)), T(dk)]),
  };
  menu.api = gameApi;

  // 启动时读取当前槽位：空槽从新档开始；损坏 / 过新档给出中文提示并暂停自动保存，等待玩家新建或重置。
  const initialSave = saveManager.load(persistence.activeSlot);
  if (initialSave.ok) {
    const applied = persistence.applySnapshot(initialSave.save);
    ensureCurrentVehicleAvailable();
    if (initialSave.migratedFrom) toast(fmt('存档版本较旧，已按兼容方式读取；若状态异常请新建游戏'));
    else if (initialSave.recovered) toast('主副本异常，已从备用副本恢复上次进度');
    else if (applied?.warnings?.length) toast('部分存档数据无效，已按稳定位置或出场安全锚重建');
  } else if (!initialSave.empty) {
    persistence.pauseAutosave();
    toast(T(initialSave.reason === SAVE_REASONS.INCOMPATIBLE ? 'save.incompatible' : 'save.corrupt'));
  }
  // 新档自动追踪第一条开放主线，避免开局 HUD 空着、不知道去哪。
  if (initialSave.empty && !missions.trackedId) {
    const firstMain = missions.getAvailableMainIds()[0];
    if (firstMain) missions.track(firstMain);
  }
  worldProps.sync();
  viewDirty = true;
  const titleState = () => {
    const s = saveManager.listSlots().find((x) => x.slot === persistence.activeSlot);
    if (!s) return { label: fmt('开始游戏'), summary: '' };
    if (s.ok && s.summary) {
      const savedAt = formatTimestamp(s.summary.savedAt);
      return {
        label: fmt('继续游戏'),
        summary: fmt('存档 {n} · 主线 {done}/{total} · {vehicle} · 上次保存 {time}', {
          n: s.slot, done: s.summary.mainCompleted, total: s.summary.mainTotal,
          vehicle: s.summary.pickupUnlocked ? fmt('皮卡已解锁') : fmt('沙地车'),
          time: savedAt,
        }),
      };
    }
    if (s.empty) return { label: fmt('开始游戏'), summary: fmt('存档 {n} · 空存档', { n: s.slot }) };
    return {
      label: fmt('查看存档'),
      mode: 'saves',
      summary: fmt('存档 {n} · {reason}', { n: s.slot, reason: s.reason === 'save.incompatible' ? fmt('版本较新') : fmt('无法读取') }),
    };
  };
  titleScreen = createTitleScreen({
    root: $('title'),
    getState: titleState,
    onSound: (kind) => sfx.play('ui.' + kind),
    onContinue: () => {
      audio.start(); keyInput.clear();
      if (titleStale) { titleStale = false; location.reload(); }
    },
    onSaves: () => { audio.start(); keyInput.clear(); menu.openPage('saves'); },
  });
  titleScreen.show();
  addEventListener('pagehide', () => saveNow());
  let lastT = performance.now();
  // 暂停状态边沿必须立即同步到引擎/过程声；不能等下一帧且不能落在地图早退分支之后。
  function syncWorldAudio(paused) {
    const next = !!paused;
    audio.setPaused(next); for (const v of otherVoices) v.setPaused(next); sfx.setPaused(next);
  }
  document.addEventListener('visibilitychange', () => {
    lastT = performance.now();
    if (document.hidden) { syncWorldAudio(true); saveNow(); }
  });
  addEventListener('blur', () => syncWorldAudio(true));
  // 渲染故障、标题、菜单、地图、窗口失焦与后台标签都是独立暂停原因，解除其一不得吞掉其余。
  const worldPaused = () => renderFault || titleScreen.isOpen() || menu.open || mapView.isOpen() || !document.hasFocus() || document.hidden;

  function routeProgressMessage(m, res) {
    if (res.events.some((e) => e.type === ROUTE_EVENT.COMPLETED)) {
      if (m.id === 'M01') return '已进入收车缓台，停稳后记录试跑';
      if (m.id === 'M02') return '已抵达泵站台地，停稳后启动泵站';
      return '路线阶段完成，前往现场收车';
    }
    const next = res.state.stepIndex;
    if (m.id === 'M01' && next === 1) return '旗口已通过，向计程棚旁的缓台收车';
    if (m.id === 'M02' && next === 1) return '已进入低区，选择西肩短线或东侧缓线出碗';
    if (m.id === 'M02' && next === 2) {
      if (res.state.branchId === 'west') return '沿西肩短线上坡，驶向泵站台地';
      if (res.state.branchId === 'east') return '沿东侧缓线上坡，驶向泵站台地';
      return '已越过出口，驶向泵站台地';
    }
    return null;
  }

  // ---- 每帧系统更新 ----
  function updateSystems(dt) {
    playTimeSec += dt;
    // 与 HUD、停车交互、四驱切换共用的地面水平速率与接地判断。
    const speedKmh = groundSpeedKmh(car);
    const grounded = isVehicleGrounded(car);
    // 连续路线进度：物理更新后、发现与停车前，用相邻两帧线段判定圆区与方向门。
    const routeCurr = { x: car.pos.x, z: car.pos.z };
    const routeGrounded = grounded;
    for (const m of MISSION_DATA) {
      if (!m.route) continue;
      const status = missions.getStatus(m.id);
      if (status === MISSION_STATUS.HIDDEN || status === MISSION_STATUS.COMPLETED) continue;
      const res = stepRouteProgress({
        route: m.route, state: missions.getRouteState(m.id), vehicleId: slots.current,
        prev: routePrev, curr: routeCurr, dt,
        discontinuity: routeDiscontinuity || routePrevVehicle !== slots.current,
        grounded: routeGrounded,
      });
      if (res.changed) {
        missions.setRouteState(m.id, res.state);
        routeNoticeByMission.delete(m.id);
        if (missions.trackedId === m.id) {
          const msg = routeProgressMessage(m, res);
          if (msg) toast(msg);
        }
        saveNow();
      } else if (res.reason === ROUTE_REASON.VEHICLE_MISMATCH && missions.trackedId === m.id) {
        const owner = res.state.ownerVehicleId;
        const key = `${owner || ''}:${slots.current}`;
        if (routeNoticeByMission.get(m.id) !== key) {
          routeNoticeByMission.set(m.id, key);
          toast(fmt('这一段由{vehicle}开始，可换回或从入口重跑', { vehicle: vehicleName(owner) }));
        }
      } else if (res.reason !== ROUTE_REASON.VEHICLE_MISMATCH) {
        routeNoticeByMission.delete(m.id);
      }
    }
    routePrev = routeCurr; routePrevVehicle = slots.current; routeDiscontinuity = false;
    const slot = vehicles[slots.current];
    // 四驱：控制器推进过渡并把倍率交给物理层
    if (slot.drive) {
      const st = slot.drive.update(dt, speedKmh);
      car.applyDriveMode(st.params);
    }
    // 局部地表：0.1～0.3 s 平滑过渡，只改抓地 / 沉陷 / 滚动阻力与扬尘
    const surface = slot.surface.update(dt, car.pos.x, car.pos.z);
    car.applySurface(surface.params);
    if (surface.type !== slot.surfaceType) {
      slot.surfaceType = surface.type;
      const key = SURFACE_TOAST[surface.type];
      if (key) toast(T(key));
    }
    particles.emitScale = settings.particles * surface.params.dust;
    // 听感：音色随当前车辆与四驱模式，地表与物理共用同一份参数（过渡自动平滑）
    audio.setVoice(engineVoiceProfile(slots.current, slots.getDriveMode(slots.current)));
    audio.setSurface(surfaceSoundParams(surface.params));
    // 节点扩散动画：世界暂停时不推进，恢复后接着播
    nodePulse.update(dt);
    // 探索：约 30 m 采样、150 m 连续点亮
    exploration.recordDrivingPosition(car.pos.x, car.pos.z);
    // 可选任务靠近发现
    const discovered = missions.checkProximity(car.pos.x, car.pos.z, Date.now());
    if (discovered.length) { for (const ev of discovered) handleMissionEvent(ev); saveNow(); }
    // 远眺发现：只在隐藏的 landmark_sighting 候选上做视锥/投影/遮挡检查，暂停时不累计。
    sightingAccum += dt;
    if (sightingAccum >= sightingTracker.stepSec) {
      const step = sightingAccum;
      sightingAccum = 0;
      camera.getWorldDirection(_sightDir);
      const camPos = camera.position;
      const heights = { O05: 55, O06: 42, O07: 34 };
      for (const m of MISSION_DATA) {
        if (m.type !== 'optional' || missions.getStatus(m.id) !== MISSION_STATUS.HIDDEN) continue;
        if (!m.discovery?.methods?.includes('landmark_sighting')) continue;
        const heightM = heights[m.id] || 36;
        const topY = terrainData.height(m.position.x, m.position.z) + heightM;
        const visible = landmarkInSight({
          camera: { x: camPos.x, y: camPos.y, z: camPos.z },
          forward: { x: _sightDir.x, y: _sightDir.y, z: _sightDir.z },
          target: { x: m.position.x, z: m.position.z, topY, heightM },
          fovDeg: camera.fov, aspect: camera.aspect, screenHeightPx: innerHeight,
          terrainData,
        });
        if (sightingTracker.update(m.id, visible, step)) {
          const evs = missions.discover(m.id, 'landmark_sighting', { source: 'sighting', time: Date.now() });
          if (evs.length) { for (const ev of evs) handleMissionEvent(ev); saveNow(); }
        }
      }
    }
    // 停车交互
    updateParkingTarget();
    // 只传模拟时间增量：地图/暂停/失焦期间不调用本函数，恢复后从剩余进度继续，不按墙钟补算。
    parking.update({ x: car.pos.x, z: car.pos.z, speedKmh, grounded, dt, trigger: input.interactTrigger });
    const parkingState = parking.getState();
    if (parkingState.target) worldProps.setProgress(parkingState.target.id, parkingState.progress);
    // 最近稳定位置：逐帧先查便宜条件，满足后才采样地形；必须连续满 1 秒，任一帧失败立即清零。
    let maxSideslip = 0, maxSink = 0;
    for (const w of car.wheels) {
      if (w.onGround) maxSideslip = Math.max(maxSideslip, Math.abs(w.vLat || 0));
      maxSink = Math.max(maxSink, Math.abs(w.sink || 0), Math.abs(w.digSink || 0));
    }
    const upY = _upChk.set(0, 1, 0).applyQuaternion(car.quat).y;
    const motionStable = evaluateStableMotion({
      groundedCount: groundedWheelCount(car),
      upY, speedKmh,
      angularSpeed: car.angVelB.length(),
      maxSideslip,
      hullContact: car.hullContact || 0,
      maxSink,
    });
    let stableOk = false;
    if (motionStable) {
      const fwd = _f.set(0, 0, 1).applyQuaternion(car.quat);
      const here = terrainData.sample(car.pos.x, car.pos.z);
      const slopeNormalY = 1 / Math.hypot(here.dx, 1, here.dz);
      const aheadRise = terrainData.height(car.pos.x + fwd.x * 4, car.pos.z + fwd.z * 4) - here.h;
      stableOk = evaluateStableTerrain({ slopeNormalY, aheadRise });
    }
    const hold = advanceStableHold(stableHoldSec, dt, stableOk, 1);
    stableHoldSec = hold.heldSec;
    if (hold.confirmed) {
      slots.recordStable(slots.current, { x: car.pos.x, y: car.pos.y, z: car.pos.z, yaw: yawOf(car) });
    }
  }



  // 启动加载阶段把皮卡的真实材质与阴影程序做一次离屏预热：
  // 暂时把皮卡与场景灯光移入一个最小预热场景，共享同一批灯光、雾与环境贴图，渲染到临时小目标；
  // 主画面不会提前露出皮卡，也不遍历/编译其他地形植被。GPU 渲染器暂不预热，安全跳过。
  function prewarmPickupShaders() {
    if (gpu) return { ran: false, skipped: 'webgpu' };
    const root = pickupAvailable ? vehicles[VEHICLE_PICKUP]?.model?.root : null;
    if (!root) return { ran: false, skipped: 'asset-unavailable' };
    const prevVisible = root.visible;
    const prevSun = sun.position.clone();
    const prevTarget = sun.target.position.clone();
    const prevRenderTarget = renderer.getRenderTarget();
    const warmScene = new THREE.Scene();
    warmScene.fog = scene.fog;
    warmScene.environment = scene.environment;
    warmScene.environmentIntensity = scene.environmentIntensity;
    const moved = [], seen = new Set();
    const insideRoot = (o) => { for (let x = o?.parent; x; x = x.parent) if (x === root) return true; return false; };
    const moveToWarm = (o) => {
      if (!o || seen.has(o) || insideRoot(o) || !o.parent) return;
      const parent = o.parent;
      seen.add(o); moved.push([o, parent]);
      parent.remove(o); warmScene.add(o);
    };
    let rt = null;
    try {
      root.visible = true;
      root.updateMatrixWorld(true);
      const p = root.position.clone();
      sun.position.copy(p).addScaledVector(sunDir, 500);
      sun.target.position.copy(p);
      sun.target.updateMatrixWorld(true);
      const lights = [];
      scene.traverse((o) => { if (o.isLight) lights.push(o); });
      for (const light of lights) {
        moveToWarm(light);
        if (light.target) moveToWarm(light.target);
      }
      moveToWarm(root);
      warmScene.updateMatrixWorld(true);
      const cam = new THREE.PerspectiveCamera(60, 1, 0.15, 900);
      cam.position.set(p.x + 7, p.y + 5, p.z + 7);
      cam.lookAt(p.x, p.y + 0.8, p.z);
      cam.updateMatrixWorld(true);
      rt = new THREE.WebGLRenderTarget(96, 96, { depthBuffer: true });
      renderer.setRenderTarget(rt);
      renderer.render(warmScene, cam);
      return { ran: true, programs: renderer.info.programs?.length ?? null };
    } catch (e) {
      console.warn('车辆着色器离屏预热失败，已跳过', e);
      return { ran: false, skipped: 'error' };
    } finally {
      for (let i = moved.length - 1; i >= 0; i--) {
        const [o, parent] = moved[i];
        warmScene.remove(o);
        parent.add(o);
      }
      renderer.setRenderTarget(prevRenderTarget);
      rt?.dispose();
      sun.position.copy(prevSun);
      sun.target.position.copy(prevTarget);
      sun.target.updateMatrixWorld(true);
      root.visible = prevVisible;
      root.updateMatrixWorld(true);
    }
  }
  // ---------- 世界空间交互提示（锚定到实际机构 + 停车圈 + 路线引导） ----------
  const _wpV = new THREE.Vector3(), _wpCam = new THREE.Vector3();
  let lastFocusInfo = null;
  const PROCESS_PROMPT = {
    M01: fmt('翻片落位，保持停车'),
    M02: fmt('阀门打开，保持停车'),
    M03: fmt('正在送电，保持停车'),
    M04: fmt('校正指向板，保持停车'),
    M05: fmt('放开风袋，保持停车'),
    M06: fmt('校准观景框，保持停车'),
  };
  function processPromptText(id) {
    return PROCESS_PROMPT[id] || fmt('正在操作，保持停车');
  }
  function focusInfoForPrompt() {
    const ps = parking.getState();
    if (ps.target) {
      const id = ps.target.id;
      const m = MISSION_BY_ID[id];
      if (ps.state === PARKING_STATE.READY) {
        return { id, state: 'ready', key: keyLabel('interact'), action: actionLabelFor(m), sub: '' };
      }
      if (ps.state === PARKING_STATE.TOO_FAST) {
        const max = ps.target.startSpeedKmh ?? (ps.target.immediate ? ps.target.stopSpeedKmh : ps.target.cancelSpeedKmh);
        const sub = ps.reason === 'airborne' ? fmt('落地后再操作') : fmt('减速到 {max} km/h 以下', { max });
        return { id, state: 'hint', key: '', action: fmt('停稳后操作'), sub };
      }
      if (ps.state === PARKING_STATE.IN_PROGRESS) {
        return { id, state: 'busy', key: '', action: processPromptText(id), sub: fmt('移车可取消'), progress: ps.progress };
      }
    }
    const tracked = missions.getTracked();
    if (!tracked) return null;
    const obj = missions.getObjective(tracked.id);
    if (!obj || obj.kind !== 'route') return null;
    const rs = missions.getRouteState(tracked.id);
    const ip = tracked.interaction?.point;
    const dSite = ip ? Math.hypot(car.pos.x - ip.x, car.pos.z - ip.z) : Infinity;
    // 已经开到现场但路线尚未走通：在现场物件旁说明缺哪一步，并让路线引导指回目标。
    if (ip && dSite < 30) {
      let action = fmt('现场尚未开放');
      let sub = obj.text || fmt('先完成路线目标');
      if (tracked.id === 'M02') {
        if (rs?.stepIndex === 0) { action = fmt('泵站尚未开放'); sub = fmt('先从低处的两根白桩间经过'); }
        else if (rs?.stepIndex === 1) { action = fmt('泵站尚未开放'); sub = fmt('沿白环出口驶上泵站台地'); }
      } else if (tracked.id === 'M01' && rs?.stepIndex === 0) {
        action = fmt('收车区尚未开放'); sub = fmt('先穿过前方两面高旗');
      }
      return { id: tracked.id, state: 'blocked', key: '', action, sub };
    }
    // 接近当前路线目标（白桩/白环/旗门/终点圈）：在目标点上方给一条短句。
    if (obj.point) {
      const dObj = Math.hypot(car.pos.x - obj.point.x, car.pos.z - obj.point.z);
      if (dObj < 30) {
        let action = obj.text || fmt('前往目标');
        if (tracked.id === 'M02') action = rs?.stepIndex === 0 ? fmt('从两根白桩间经过') : fmt('沿白环出口上泵站台地');
        return { id: tracked.id, state: 'route', anchorMode: 'route', routePoint: obj.point, key: '', action, sub: fmt('距离 {d} 米', { d: Math.round(dObj) }) };
      }
    }
    return null;
  }
  function projectWorldAnchor(anchor) {
    if (!anchor || !Number.isFinite(anchor.x) || !Number.isFinite(anchor.y) || !Number.isFinite(anchor.z)) return null;
    _wpV.set(anchor.x, anchor.y, anchor.z);
    _wpCam.copy(_wpV).applyMatrix4(camera.matrixWorldInverse);
    if (_wpCam.z > -0.4) return null; // 在镜头后方
    _wpV.project(camera);
    if (_wpV.x < -1.02 || _wpV.x > 1.02 || _wpV.y < -1.02 || _wpV.y > 1.02) return null;
    return { x: (_wpV.x * 0.5 + 0.5) * innerWidth, y: (-_wpV.y * 0.5 + 0.5) * innerHeight };
  }
  function updateWorldPromptState(pausedNow) {
    const info = pausedNow ? null : focusInfoForPrompt();
    let visible = false;
    if (info) {
      const m = MISSION_BY_ID[info.id];
      let anchor = null;
      if (info.anchorMode === 'route' && info.routePoint) {
        anchor = { x: info.routePoint.x, y: terrainData.height(info.routePoint.x, info.routePoint.z) + 2.1, z: info.routePoint.z };
      } else {
        const ia = worldProps.getInteractAnchor(info.id);
        if (ia) anchor = { x: ia.x, y: ia.y + 0.4, z: ia.z };
        else if (m) {
          const p = m.interaction?.point || m.propAnchor;
          anchor = { x: p.x, y: terrainData.height(p.x, p.z) + 1.8, z: p.z };
        }
      }
      const sp = projectWorldAnchor(anchor);
      if (sp) {
        visible = worldPrompt.update({
          visible: true, x: sp.x, y: sp.y - 14, state: info.state,
          key: info.key || '', action: info.action || '', sub: info.sub || '',
          progress: typeof info.progress === 'number' ? info.progress : null,
        });
      }
    }
    if (!visible) worldPrompt.update({ visible: false });
    document.body.classList.toggle('has-world-prompt', visible);
    lastFocusInfo = info;
    return info;
  }

  // ---------- loop ----------
  perfMark('glamis:prewarm-start');
  const pickupPrewarm = prewarmPickupShaders();
  if (pickupPrewarm.ran) perfMark('glamis:prewarm-end');
  status(fmt('准备就绪'));  perfMark('glamis:controllable');
  $('loading').classList.add('done');
  setTimeout(() => $('loading').remove(), 1200);
  const tmpV = new THREE.Vector3(), tmpS = new THREE.Vector3();
  const upW = new THREE.Vector3();
  const _carsXZ = []; let expireT = 0; const _lightList = [];
  let collisionCooldown = 0;

  const dayLight = () => (settings.night ? 0 : Math.min(1, sun.intensity / SUN_I));
  let firstFrameMarked = false;
  function frame() {
    if (renderFault) return;
    if (!firstFrameMarked) { firstFrameMarked = true; perfMark('glamis:first-frame'); }
    const nowT = performance.now();
    const dt = Math.min((nowT - lastT) / 1000, 0.05);
    lastT = nowT;
    // 菜单或全屏地图打开时暂停世界（物理、任务、探索、世界变化都停）。
    const paused = worldPaused();
    // 暂停时先同步静音，再决定是否省掉脏帧渲染；地图无脏帧也不能让过程声继续响。
    syncWorldAudio(paused);
    // 暂停且画面无脏标记：跳过整帧渲染、后处理、镜子、天气与世界更新，只保持调度。
    if (paused && !viewDirty) {
      lastT = nowT;
      requestAnimationFrame(frame);
      return;
    }
    if (paused) viewDirty = false;
    // 自动保存只在玩家真正离开标题并进入可操作世界后才启动；标题停留不会创建空档。
    if (!paused && !sessionStarted) { sessionStarted = true; persistence.startAutosave(); }
    if (!paused) {
    keyInput.read(dt);
    const prevCarX = car.pos.x, prevCarZ = car.pos.z;
    car.update(dt);
    collisionCooldown -= dt;
    // 障碍碰撞：站点建筑、地标、房车/停放车辆、树木与大石；只推离车体并衰减法向速度，不改地形物理。
    if (!car.fault && colliderWorld.count > 0) {
      const pickup = slots.current === VEHICLE_PICKUP;
      const hit = colliderWorld.resolveVehicle(car, { x: prevCarX, z: prevCarZ }, {
        radius: pickup ? 1.12 : 1.02,
        offsets: pickup ? [1.85, 0, -1.85] : [1.45, 0, -1.45],
        restitution: 0.04,
      });
      if (hit.hits && hit.impact > 2.5 && collisionCooldown <= 0) {
        collisionCooldown = 0.3;
        audio.thump(Math.min(0.55, hit.impact / 30));
      }
    }
    if (car.fault) {
      if (!physicsFaultNotified) {
        physicsFaultNotified = true;
        keyInput.clear();
        sfx.stopAll();
        toast('车辆状态异常，已停止当前车辆更新；请按脱困键回到最近稳定位置');
      }
    } else {
      physicsFaultNotified = false;
      updateSystems(dt);
    }
    // rolled over or stuck on its side: put it back on its wheels after a moment
    {
      const upY = _upChk.set(0, 1, 0).applyQuaternion(car.quat).y;
      if (upY < 0.35 && car.speed < 3) flipT += dt; else flipT = 0;
      if (flipT > 2.5) {
        const f = new THREE.Vector3(0, 0, 1).applyQuaternion(car.quat);
        cancelParking();                    // 自动翻正与手动翻正共用取消、断点与稳定锚清零语义
        car.reset(car.pos.x, car.pos.z, Math.atan2(f.x, f.z));
        resetRouteContinuity();
        liftPens();
        exploration.markDiscontinuity();   // 自动翻正不连线
        sfx.play('recover');
        flipT = 0; toast(fmt('已自动翻正车身（按 {key} 可随时翻正）', { key: keyName(binds.reset.keys[0]) }));
      }
    }
    const st = car.getState();

    model.root.position.copy(car.pos);
    model.root.quaternion.copy(car.quat);
    model.update(st.w, car.steerAngle);

    cameraCtrl.update(dt);
    deform.follow(car.pos.x, car.pos.z);
    if (deform.center) terrain.uniforms.uDeformInfo.value.set(deform.center.x, deform.center.y, deform.W, 1);
    deformFar.follow(car.pos.x, car.pos.z);
    if (deformFar.center) terrain.uniforms.uDeformInfo2.value.set(deformFar.center.x, deformFar.center.y, deformFar.W, 1);

    // local wheels: tracks + roost
    upW.set(1, 0, 0).applyQuaternion(car.quat);
    let roostAmt = 0;
    car.wheels.forEach((w, i) => {
      if (stampWheel(i, w.contact, w.fwdW, w.sink, w.surfSpeed, w.vLat, w.onGround, w.front, w.trackDist, prevContact[i], prevDist[i], w.w * 0.5 * 0.92, pens[i], w.hill || 0)) {
        prevContact[i] = (prevContact[i] || new THREE.Vector3()).copy(w.contact); prevDist[i] = w.trackDist;
      } else prevContact[i] = null;
      if (w.onGround) {
        particles.emitWheel(dt, w.contact, w.fwdW, upW, car.vel, w.front ? 0 : w.surfSpeed, w.vLat, !w.front, w.contact.y);
        if (!w.front) roostAmt += Math.abs(w.surfSpeed);
      }
    });

    // computer sandrails
    let nearBot = null, nearD = 1e9;
    for (const b of bots) {
      b.update(dt, car);
      const bc = b.car, bst = bc.getState();
      b.model.root.position.copy(bc.pos);
      b.model.root.quaternion.copy(bc.quat);
      b.model.update(bst.w, bc.steerAngle);
      const dCam = camera.position.distanceTo(bc.pos);
      if (dCam < nearD) { nearD = dCam; nearBot = b; }
      tmpS.set(1, 0, 0).applyQuaternion(bc.quat);
      bc.wheels.forEach((w, i) => {
        if (stampWheel(i, w.contact, w.fwdW, w.sink, w.surfSpeed, w.vLat, w.onGround, w.front, w.trackDist, b.prevContact[i], b.prevDist[i], w.w * 0.5 * 0.92, b.pens[i], w.hill || 0)) {
          b.prevContact[i] = (b.prevContact[i] || new THREE.Vector3()).copy(w.contact); b.prevDist[i] = w.trackDist;
        } else b.prevContact[i] = null;
        if (w.onGround && dCam < 450) particles.emitWheel(dt, w.contact, w.fwdW, tmpS, bc.vel, w.front ? 0 : w.surfSpeed, w.vLat, !w.front, w.contact.y);
      });
      placeLabel(b.label, bc.pos, settings.labels && dCam < Math.min(450, 1.3 / scene.fog.density), fmt('{name} · {d} 米', { name: b.name, d: Math.round(dCam) }));
    }
    if (bots.length) resolveCarContacts([car, ...bots.map(b => b.car)], dt);
    // engines of the two nearest other cars, placed where they are (the panner does the distance)
    {
      const cands = [];
      for (const b of bots) cands.push({ d: camera.position.distanceTo(b.car.pos), p: b.car.pos, rpm: b.car.rpm, thr: pedal(b.car) });
      cands.sort((a, b) => a.d - b.d);
      otherVoices.forEach((v, i) => {
        if (!v.enabled) return;
        const c = cands[i];
        if (!c || c.d > 600) { v.setVolume(0); return; }
        v.setVolume(settings.volume * 0.9);
        v.setPosition(c.p);
        v.update(c.rpm, c.thr, 0, 0);
      });
      _lf.set(0, 0, -1).applyQuaternion(camera.quaternion); _lu.set(0, 1, 0).applyQuaternion(camera.quaternion);
      setListener(camera.position, _lf, _lu);
    }
    weather.update(dt, camera, terrainData);
    sky.material.uniforms.time.value = nowT / 1000;

    // light bars and whips
    {
      const list = _lightList; list.length = 0;
      let rough = 0; for (const w of car.wheels) rough += Math.abs(w.compVel || 0);
      list.push({ model, vel: car.vel, d: camera.position.distanceTo(car.pos), rough: Math.min(400, rough * 60) });
      for (const b of bots) list.push({ model: b.model, vel: b.car.vel, d: camera.position.distanceTo(b.car.pos), rough: 0 });
      updateCarLights(dt, list);
    }
    nightSky.position.copy(camera.position);
    nightSky.material.uniforms.uTime.value = nowT / 1000;

    // 本地会话车辙：只更新本车与电脑车的轨迹笔
    _carsXZ.length = 0; _carsXZ.push(car.pos); for (const b of bots) _carsXZ.push(b.car.pos);
    tlog.update(dt, _carsXZ);
    let rasterBudget = 2;
    for (const t of tlog.tiles.values()) {
      if (rasterBudget <= 0) break;
      if (t.state !== 2 || t.raster) continue;
      const cx = (t.tx + 0.5) * TILE, cz = (t.tz + 0.5) * TILE;
      if (!_carsXZ.some(p => Math.abs(p.x - cx) < 260 && Math.abs(p.z - cz) < 260)) continue;
      for (let i = 0; i < t.n; i++) ruts.stampSeg(t.a, i * REC);
      t.raster = true; rasterBudget--;
    }
    expireT += dt;
    if (expireT > 300) { expireT = 0; if (tlog.expire()) { deform._clearAll = true; deformFar._clearAll = true; ruts.chunks.clear(); for (const t of tlog.tiles.values()) t.raster = false; } }
    deform.flush();
    deformFar.flush();
    particles.update(dt, camera);

    // shadows follow the car
    sun.position.copy(car.pos).addScaledVector(sunDir, 500);
    sun.target.position.copy(car.pos);
    // keep shadow texels stable (snap to texel grid in light space)
    // (the camera was moved this frame but its world matrix is only rebuilt inside render(): without this the
    // terrain patches were frustum culled with last frame's view, so at speed, turning or over bumps the sand at
    // the edges of the driver's view was missing for a frame and popped in late)
    camera.updateMatrixWorld();
    terrain.update(camera);

    // landings and big suspension hits thump, gear changes clunk, flying sand patters on the body
    let hit = 0;
    car.wheels.forEach((w, i) => {
      const dc = (w.comp - (prevComp[i] ?? w.comp)) / Math.max(dt, 1e-3); prevComp[i] = w.comp;
      if (w.onGround && !prevGround[i] && airT > 0.25) hit = Math.max(hit, Math.min(1, airT * 0.6 + Math.abs(car.vel.y) * 0.08));
      if (dc > 2.5) hit = Math.max(hit, Math.min(0.7, (dc - 2.5) * 0.12));
      prevGround[i] = w.onGround;
    });
    airT = car.wheels.some(w => w.onGround) ? 0 : airT + dt;
    thumpT -= dt;
    if (hit > 0.08 && thumpT <= 0) { audio.thump(hit); thumpT = 0.14; }
    if (car.gear !== lastGear) { if (car.gear >= 1 && lastGear >= 1) audio.shiftClunk(car.gear > lastGear); lastGear = car.gear; }
    const slideAmt = car.wheels.reduce((a, w) => a + (w.onGround ? Math.max(0, Math.abs(w.vLat) - 2) : 0), 0);
    audio.update(car.rpm, pedal(car), roostAmt * 0.5, car.speed, Math.min(1, roostAmt / 40 + slideAmt / 25), settings.wind ?? 1);
    } else {
      // 暂停中的单帧脏重绘：只同步镜头与车体姿态，不推进物理、任务、天气与时间；恢复后不追补墙钟。
      cameraCtrl.update(0);
      const stPaused = car.getState();
      model.root.position.copy(car.pos);
      model.root.quaternion.copy(car.quat);
      model.update(stPaused.w, car.steerAngle);
      camera.updateMatrixWorld();
      terrain.update(camera);
    }
    hudCtrl.updateMissionHud(dt);

    // HUD + 世界空间交互提示（锚定到操作机构；暂停/切层时隐藏）
    hudCtrl.updateFrameHud(dt, car, bots);
    const promptInfo = updateWorldPromptState(paused);
    worldProps.update(dt, car.pos, weather, promptInfo ? { id: promptInfo.id, state: promptInfo.state } : null);
    landmarks.update(dt, light.night);
    if (model.live) {
      _f.set(0, 0, 1).applyQuaternion(car.quat);
      model.live.update({ dt, speed: car.forwardSpeed, gear: car.gear, rpm: car.rpm, throttle: car.throttleEff || 0, pos: car.pos, fwd: _f, tod: settings.night ? 22 : timeOfDay, day: dayLight(), cockpit: radarVis.cockpit });
      if (radarVis.cockpit) model.live.renderMirrors(renderer, scene, camera);
    }
    scenery.update(dt, camera.position, light.night);
    post.render(dt, light, car.forwardSpeed, cameraCtrl.isCockpit());
    if (params.has('shot')) window.__frames = (window.__frames || 0) + 1;
    requestAnimationFrame(frame);
  }

  function placeLabel(label, p, show, text) {
    tmpV.copy(p); tmpV.y += 2.2; tmpV.project(camera);
    const vis = show && tmpV.z < 1 && Math.abs(tmpV.x) < 1.1 && Math.abs(tmpV.y) < 1.1;
    label.style.display = vis ? 'block' : 'none';
    if (!vis) return;
    if (label.textContent !== text) label.textContent = text;
    label.style.transform = `translate(${(tmpV.x * 0.5 + 0.5) * innerWidth}px, ${(-tmpV.y * 0.5 + 0.5) * innerHeight}px)`;
  }

  // 渲染故障：锁存故障态，停掉模拟、输入、音频与下一帧，不让任何系统继续覆盖最后有效状态。
  function enterRenderFault(reason = '渲染设备异常') {
    if (renderFault) return;
    renderFault = true;
    renderFaultReason = String(reason);
    // 先锁存故障并冻住会话与自动保存，再关闭交互；故障后任何键盘动作、定时回调与离页写入都必须拒绝。
    sessionStarted = false;
    persistence.pauseAutosave();
    keyInput.clear();
    cancelParking();
    menu.toggle(false);
    mapView.close();
    syncWorldAudio(true);
    const text = $('render-fault-text');
    if (text) text.textContent = fmt('已暂停车辆、任务与保存，保留最后有效状态。原因：{reason}', { reason: renderFaultReason });
    const overlay = $('render-fault');
    overlay?.classList.add('open');
    overlay?.setAttribute('aria-hidden', 'false');
  }
  addEventListener('glamis-render-fault', (e) => enterRenderFault(e.detail?.reason || '渲染设备丢失'));
  renderer.domElement.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    enterRenderFault('WebGL 上下文丢失');
  }, false);
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    const text = $('render-fault-text');
    if (text) text.textContent = fmt('显卡驱动已恢复，可重新载入继续；若再次失败请使用低画质 WebGL2。');
  }, false);
  $('render-fault-retry')?.addEventListener('click', () => location.reload());
  $('render-fault-low')?.addEventListener('click', () => {
    const u = new URL(location.href);
    u.searchParams.set('q', 'low');
    u.searchParams.set('renderer', 'webgl');
    u.searchParams.set('ss', '1');
    location.href = u.toString();
  });
  // test hooks
  window.__game = {
    teleport,                                   // 仅 ?debug 下可用；正常玩法没有传送入口
    get car() { return car; }, get model() { return model; },
    tlog, ruts, templates, bots, menu, settings, setSetting, weather, radar, camera, renderer, scene, terrain, deform, particles, setSun, input, keys, sun, sky, hemi, sunDir,
    setCam: (m) => cameraCtrl.setMode(m), setOrbit: (y, p, d) => cameraCtrl.setOrbit(y, p, d),
    // 新增系统：双车状态槽、任务、探索、停车交互、存档、地图、HUD 与音频
    slots, vehicles, missions, exploration, parking, hud, mapView, saveManager, autoSaver, worldProps, landmarks, titleScreen, worldSurface: (id) => vehicles[id].surface,
    sfx, nodePulse, pickupPrewarm, colliderWorld, worldPrompt,
    switchVehicle, toggleDriveMode, toggleMap, recover, flipUpright, saveNow, completeMission,
    get activeSlot() { return persistence.activeSlot; }, get playTimeSec() { return playTimeSec; },
    get focusInfo() { return lastFocusInfo; },
    get paused() { return worldPaused(); },
    get renderFault() { return renderFault; }, get renderFaultReason() { return renderFaultReason; },
  };
  // 初始化期间窗口可能已改变尺寸：首帧前再次同步相机、画布、后处理和像素预算。
  resizeViewport();
  frame();
}

main().catch((e) => { console.error(e); status(fmt('出错了：{msg}', { msg: e.message })); });
