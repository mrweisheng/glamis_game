// 真实格拉米斯地标与环境叙事：
// - 依据 BLM / 玩家实际使用的参照物（Oldsmobile Hill、Competition Hill、Glamis Flats、Osborne Overlook、
//   Glamis 秋千、旧路基电线杆、砾石/冲沟石块等）放置朴素、可远眺辨认的场景物件；
// - 只做视觉与环境叙事，不参与物理碰撞或任务结算；
// - 大量灌木/岩石/电线杆按确定性种子散布，合并成少量 draw call。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PLACES, placeXZ } from './places.js';
import { MISSION_DATA } from './mission-data.js';
import { SURFACE_ZONES, createWorldSurfaceMap } from './world-zones.js';
import { instantiateWorldAsset, applyCanvasMap, hasWorldAsset, createInstancedAsset } from './world-assets.js';
import { createNatureScatter } from './nature-scatter.js';

const FONT = '"Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", system-ui, sans-serif';
const UP = new THREE.Vector3(0, 1, 0);

function hash2(x, z, s = 0) {
  const v = Math.sin(x * 127.1 + z * 311.7 + s * 74.7) * 43758.5453;
  return v - Math.floor(v);
}
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeSignTexture(title, subtitle = '', accent = '#ffcf7a') {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 256;
  const g = cv.getContext('2d');
  // 风化木板底
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#3a2d20'); grad.addColorStop(0.55, '#2c2218'); grad.addColorStop(1, '#241b13');
  g.fillStyle = grad; g.fillRect(0, 0, 512, 256);
  // 木纹
  for (let i = 0; i < 26; i++) {
    const y = hash2(i, 3) * 256;
    g.strokeStyle = `rgba(${i % 2 ? 255 : 0},${i % 2 ? 220 : 0},${i % 2 ? 170 : 0},0.05)`;
    g.lineWidth = 1 + (i % 3);
    g.beginPath(); g.moveTo(0, y); g.lineTo(512, y + (hash2(i, 9) - 0.5) * 8); g.stroke();
  }
  g.strokeStyle = accent; g.lineWidth = 6; g.strokeRect(10, 10, 492, 236);
  g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 2; g.strokeRect(18, 18, 476, 220);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  let size = 58;
  g.font = `800 ${size}px ${FONT}`;
  while (g.measureText(title).width > 430 && size > 26) { size -= 4; g.font = `800 ${size}px ${FONT}`; }
  g.fillStyle = '#f4dfb4';
  g.fillText(title, 256, subtitle ? 104 : 132);
  if (subtitle) {
    g.font = `600 28px ${FONT}`;
    g.fillStyle = accent;
    g.fillText(subtitle, 256, 172);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBoardTexture(text, accent = '#ffcf7a', bg = null, ink = '#f4dfb4') {
  const cv = document.createElement('canvas');
  cv.width = 640; cv.height = 112;
  const g = cv.getContext('2d');
  if (bg) {
    g.fillStyle = bg; g.fillRect(0, 0, 640, 112);
    g.fillStyle = 'rgba(0,0,0,0.16)'; g.fillRect(0, 78, 640, 34);
  } else {
    const grad = g.createLinearGradient(0, 0, 0, 112);
    grad.addColorStop(0, '#3c2e20'); grad.addColorStop(1, '#261d14');
    g.fillStyle = grad; g.fillRect(0, 0, 640, 112);
  }
  g.strokeStyle = accent; g.lineWidth = 5; g.strokeRect(5, 5, 630, 102);
  let size = 54;
  g.font = `800 ${size}px ${FONT}`;
  while (g.measureText(text).width > 590 && size > 24) { size -= 3; g.font = `800 ${size}px ${FONT}`; }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = ink;
  g.fillText(text, 320, 58);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSign({ title, subtitle = '', width = 4.0, height = 2.0, postH = 2.1, accent = '#ffcf7a', twoPosts = true }) {
  // 优先使用 trail_sign.glb（双木柱钢框路牌，按牌宽等比缩放；SignFace 贴各自标题画布）
  const inst = instantiateWorldAsset('trailSign', { isolate: ['SignFace'] });
  if (inst) {
    inst.root.userData.keep = true;
    inst.root.scale.setScalar(width / 4.4);
    applyCanvasMap(inst.materials.SignFace, makeSignTexture(title, subtitle, accent), { roughness: 0.82, metalness: 0.04 });
    return inst.root;
  }
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x5b4732, roughness: 0.92, metalness: 0.02 });
  const back = new THREE.MeshStandardMaterial({ color: 0x2d2319, roughness: 0.95 });
  const face = new THREE.MeshStandardMaterial({ map: makeSignTexture(title, subtitle, accent), roughness: 0.82, metalness: 0.04 });
  const board = new THREE.Mesh(new THREE.BoxGeometry(width, height, 0.08), [wood, wood, wood, wood, face, back]);
  board.position.y = postH + height / 2; board.castShadow = true; board.receiveShadow = true;
  g.add(board);
  const postGeo = new THREE.CylinderGeometry(0.07, 0.09, postH + height * 0.35, 7);
  for (const sx of (twoPosts ? [-width * 0.34, width * 0.34] : [0])) {
    const post = new THREE.Mesh(postGeo, wood);
    post.position.set(sx, (postH + height * 0.35) / 2, 0); post.castShadow = true;
    g.add(post);
  }
  return g;
}

function makeStripeTexture(a, b) {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 64;
  const g = cv.getContext('2d');
  g.fillStyle = a; g.fillRect(0, 0, 128, 64);
  g.fillStyle = b;
  for (let i = 0; i < 4; i++) g.fillRect(i * 32 + 14, 0, 16, 64);
  g.fillStyle = 'rgba(0,0,0,0.10)';
  for (let y = 0; y < 64; y += 8) g.fillRect(0, y, 128, 1);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeNetTexture() {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 32;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, 128, 32);
  g.strokeStyle = 'rgba(235,232,220,0.85)'; g.lineWidth = 1;
  for (let x = 0; x <= 128; x += 8) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 32); g.stroke(); }
  for (let y = 0; y <= 32; y += 8) { g.beginPath(); g.moveTo(0, y); g.lineTo(128, y); g.stroke(); }
  g.strokeStyle = 'rgba(240,235,220,0.95)'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(0, 1); g.lineTo(128, 1); g.stroke();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let _glowTex = null;
function makeGlowTexture() {
  if (_glowTex) return _glowTex;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.3, 'rgba(255,255,255,0.5)');
  grad.addColorStop(0.65, 'rgba(255,255,255,0.12)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  _glowTex = new THREE.CanvasTexture(cv);
  _glowTex.colorSpace = THREE.SRGBColorSpace;
  return _glowTex;
}

function makeMaterials() {
  return {
    wood: new THREE.MeshStandardMaterial({ color: 0x5d4934, roughness: 0.92, metalness: 0.02 }),
    darkWood: new THREE.MeshStandardMaterial({ color: 0x3c2e20, roughness: 0.95 }),
    weathered: new THREE.MeshStandardMaterial({ color: 0x6d6250, roughness: 0.88, metalness: 0.05 }),
    rust: new THREE.MeshStandardMaterial({ color: 0x6f5442, roughness: 0.78, metalness: 0.35 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x818a8d, roughness: 0.45, metalness: 0.7 }),
    darkSteel: new THREE.MeshStandardMaterial({ color: 0x3f474a, roughness: 0.5, metalness: 0.65 }),
    concrete: new THREE.MeshStandardMaterial({ color: 0x8a8273, roughness: 0.95 }),
    rope: new THREE.MeshStandardMaterial({ color: 0x8a7a5a, roughness: 1 }),
    swingSeat: new THREE.MeshStandardMaterial({ color: 0x703028, roughness: 0.85 }),
    canopyOrange: new THREE.MeshStandardMaterial({ map: makeStripeTexture('#b9481c', '#efe4cc'), roughness: 0.88, side: THREE.DoubleSide }),
    canopyBlue: new THREE.MeshStandardMaterial({ map: makeStripeTexture('#2f5c8a', '#e9e2d0'), roughness: 0.88, side: THREE.DoubleSide }),
    canopyTan: new THREE.MeshStandardMaterial({ map: makeStripeTexture('#9c7a4b', '#e7dbc2'), roughness: 0.9, side: THREE.DoubleSide }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x17191b, roughness: 0.96 }),
    cone: new THREE.MeshStandardMaterial({ color: 0xd85a1a, roughness: 0.72 }),
    coneBand: new THREE.MeshStandardMaterial({ color: 0xefe8d8, roughness: 0.8 }),
    coolerBlue: new THREE.MeshStandardMaterial({ color: 0x2b6aa3, roughness: 0.55, metalness: 0.1 }),
    coolerWhite: new THREE.MeshStandardMaterial({ color: 0xd8d4c7, roughness: 0.65 }),
    barrelBlue: new THREE.MeshStandardMaterial({ color: 0x2c5b86, roughness: 0.48, metalness: 0.35 }),
    barrelRed: new THREE.MeshStandardMaterial({ color: 0x8f3424, roughness: 0.55, metalness: 0.3 }),
    net: new THREE.MeshStandardMaterial({ map: makeNetTexture(), transparent: true, roughness: 0.9, side: THREE.DoubleSide, depthWrite: false }),
    bulb: new THREE.MeshBasicMaterial({ color: 0x5c4a36 }),
    ember: new THREE.MeshBasicMaterial({ color: 0x2a1a12 }),
    flags: {
      orange: new THREE.MeshStandardMaterial({ color: 0xe66a1e, roughness: 0.85, side: THREE.DoubleSide }),
      red: new THREE.MeshStandardMaterial({ color: 0xbe2f24, roughness: 0.85, side: THREE.DoubleSide }),
      blue: new THREE.MeshStandardMaterial({ color: 0x2457a8, roughness: 0.85, side: THREE.DoubleSide }),
      yellow: new THREE.MeshStandardMaterial({ color: 0xe0b32a, roughness: 0.85, side: THREE.DoubleSide }),
      teal: new THREE.MeshStandardMaterial({ color: 0x1f8a78, roughness: 0.85, side: THREE.DoubleSide }),
      white: new THREE.MeshStandardMaterial({ color: 0xe8e3d5, roughness: 0.85, side: THREE.DoubleSide }),
    },
  };
}

export function createLandmarks({ scene, terrainData, spawn, spawnYaw = 0 }) {
  const root = new THREE.Group();
  root.name = 'landmarks';
  // 各地标最终落点（flatAround 选出的真实位置与朝向），供 world-props 把现场装置对齐到既有场景
  const spots = {};
  const noteSpot = (id, x, z, yaw) => { spots[id] = { x, z, yaw, y: terrainData.height(x, z) }; };
  scene.add(root);
  const mats = makeMaterials();
  const flags = [];
  const groups = [];
  const colliders = [];
  const addCircleCollider = (x, z, r, meta = {}) => colliders.push({ type: 'circle', x, z, r, meta });
  const addBoxCollider = (x, z, hx, hz, yaw = 0, meta = {}) => colliders.push({ type: 'box', x, z, hx, hz, yaw, meta });
  const localPoint = (sx, sz, yaw, lx, lz) => ({ x: sx + lx * Math.cos(yaw) + lz * Math.sin(yaw), z: sz - lx * Math.sin(yaw) + lz * Math.cos(yaw) });
  const nightGlows = [];
  const tmpN = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), tmpM = new THREE.Matrix4(), tmpS = new THREE.Vector3();
  const place = (x, z) => ({ x, z, y: terrainData.height(x, z) });
  const slopeAt = (x, z) => {
    const e = 3;
    const dx = (terrainData.height(x + e, z) - terrainData.height(x - e, z)) / (2 * e);
    const dz = (terrainData.height(x, z + e) - terrainData.height(x, z - e)) / (2 * e);
    return Math.hypot(dx, dz);
  };
  const flatAround = (cx, cz, r0 = 22, r1 = 85) => {
    let best = { x: cx, z: cz, s: slopeAt(cx, cz) };
    for (const r of [r0, (r0 + r1) * 0.5, r1]) {
      for (let a = 0; a < 16; a++) {
        const ang = a / 16 * Math.PI * 2;
        const x = cx + Math.cos(ang) * r, z = cz + Math.sin(ang) * r;
        const s = slopeAt(x, z);
        if (s < best.s) best = { x, z, s };
      }
    }
    return best;
  };
  // 把地标里不动的单材质网格按材质合并，减少 draw call 与阴影绘制次数（旗面/多材质牌面/电线保留独立）。
  function mergeStatic(g) {
    g.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(g.matrixWorld).invert();
    const byMat = new Map(), drop = [];
    const visit = (o) => {
      if (o.userData.keep || o.isLine || o.isSprite) return;
      if (o.isMesh && !Array.isArray(o.material)) {
        const geo = o.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
        for (const key of Object.keys(geo.attributes)) {
          if (key !== 'position' && key !== 'normal' && key !== 'uv') geo.deleteAttribute(key);
        }
        const id = o.material.uuid;
        if (!byMat.has(id)) byMat.set(id, { mat: o.material, geos: [], cast: false });
        const e = byMat.get(id);
        e.geos.push(geo.index ? geo.toNonIndexed() : geo);
        if (o.castShadow) e.cast = true;
        drop.push(o);
      }
      for (const c of o.children) visit(c);
    };
    for (const c of [...g.children]) visit(c);
    for (const o of drop) o.parent?.remove(o);
    for (const { mat, geos, cast } of byMat.values()) {
      if (!geos.length) continue;
      const geo = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
      if (!geo) continue;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = cast; mesh.receiveShadow = true;
      g.add(mesh);
    }
  }

  const addGroup = (g, x, z, yaw = 0, tilt = false) => {
    const y = terrainData.height(x, z);
    mergeStatic(g);
    g.position.set(x, y, z);
    if (tilt) {
      terrainData.normal(x, z, tmpN);
      g.quaternion.setFromUnitVectors(UP, tmpN).multiply(tmpQ.setFromAxisAngle(UP, yaw));
    } else g.rotation.y = yaw;
    root.add(g);
    groups.push(g);
    return g;
  };

  // 第三方 CC0 道具（Poly Haven）：直接克隆 assets/world/prop_*.glb，缺失时由调用方回退程序化件
  const addProp = (g, key, x, z, yaw = 0, scale = 1, y = 0.02) => {
    const inst = instantiateWorldAsset(key);
    if (!inst) return null;
    inst.root.userData.keep = true;
    inst.root.position.set(x, y, z);
    inst.root.rotation.y = yaw;
    if (scale !== 1) inst.root.scale.setScalar(scale);
    g.add(inst.root);
    return inst.root;
  };

  // 手工地标 GLB（观景台/秋千/看台/天幕/凉棚）：直接实例化并标 keep，跳过 mergeStatic 二次拆分
  const addAsset = (g, key, { x = 0, y = 0, z = 0, yaw = 0, sx = 1, sy = 1, sz = 1, isolate = [] } = {}) => {
    const inst = instantiateWorldAsset(key, { isolate });
    if (!inst) return null;
    inst.root.userData.keep = true;
    inst.root.position.set(x, y, z);
    inst.root.rotation.y = yaw;
    inst.root.scale.set(sx, sy, sz);
    g.add(inst.root);
    return inst;
  };

  const addBox = (g, w, h, d, mat, x, y, z, ry = 0, rx = 0, rz = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
  };
  const addCyl = (g, rt, rb, h, mat, x, y, z, rx = 0, ry = 0, rz = 0, seg = 8) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
  };
  function addLight(g, x, y, z, scale = 4, color = 0xffcf8a) {
    // 用发光 Sprite 代替真实点光源：保持全局灯光数量不变，避免所有标准材质重编译与性能下降。
    const mat = new THREE.SpriteMaterial({ map: makeGlowTexture(), color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(x, y, z); sprite.scale.set(scale, scale, 1); sprite.visible = false;
    g.add(sprite); nightGlows.push(sprite);
    return sprite;
  }
  function addStringLights(g, ax, ay, az, bx, by, bz, count = 12) {
    // 营地串灯：一条下垂绳 + 合并的灯泡网格（夜间统一点亮）
    const pts = [];
    const segs = 12;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs, sag = Math.sin(t * Math.PI) * 0.55;
      pts.push(new THREE.Vector3(ax + (bx - ax) * t, ay + (by - ay) * t - sag, az + (bz - az) * t));
    }
    const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
    g.add(new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0x2a231c })));
    const geos = [];
    for (let i = 1; i <= count; i++) {
      const t = i / (count + 1), sag = Math.sin(t * Math.PI) * 0.55;
      const sg = new THREE.SphereGeometry(0.075, 6, 4);
      sg.translate(ax + (bx - ax) * t, ay + (by - ay) * t - sag - 0.1, az + (bz - az) * t);
      geos.push(sg);
    }
    const bulbs = new THREE.Mesh(mergeGeometries(geos, false), mats.bulb);
    bulbs.castShadow = false; g.add(bulbs);
  }
  // 帆布在背光面补一点同色自发光，模拟阳光透过布面的透光感（避免仰视时天幕底面死黑）
  const glowCloth = (inst, names, intensity = 0.42) => {
    for (const name of names) {
      const m = inst?.materials?.[name];
      if (!m || !m.emissive) continue;
      m.emissive.copy(m.color);
      m.emissiveIntensity = intensity;
      m.needsUpdate = true;
    }
  };
  function addCanopy(g, x, z, w, d, h, mat, ry = 0, poles = 4, tone = 'orange') {
    // 钢架帆布大天幕（camp_canopy.glb，按占地与檐高缩放；布面色带按营地独立克隆换色）
    const inst = addAsset(g, 'campCanopy', {
      x, z, yaw: ry, sx: w / 9.7, sy: (h - 0.1) / 3.34, sz: d / 5.48,
      isolate: ['ClothCream', 'ClothOrange', 'ClothSand'],
    });
    if (inst) {
      const m = inst.materials;
      if (tone === 'blue') {
        m.ClothCream?.color.setHex(0xe9e4d4);
        m.ClothOrange?.color.setHex(0x3f6fa0);
        m.ClothSand?.color.setHex(0x9aa2a6);
      } else if (tone === 'tan') {
        m.ClothOrange?.color.setHex(0x9c7a4b);
      }
      glowCloth(inst, ['ClothCream', 'ClothOrange', 'ClothSand'], 0.42);
      return inst.root;
    }
    const cg = new THREE.Group();
    cg.position.set(x, 0, z); cg.rotation.y = ry;
    const px = poles > 4 ? [-w / 2, 0, w / 2] : [-w / 2, w / 2];
    for (const sx of px) for (const sz of [-d / 2, d / 2]) addCyl(cg, 0.06, 0.08, h, mats.darkWood, sx, h / 2, sz, 0, 0, 0, 6);
    if (poles > 4) for (const sz of [-d / 2, d / 2]) addBox(cg, w + 0.2, 0.12, 0.12, mats.darkWood, 0, h - 0.05, sz);
    const roof = addBox(cg, w + 0.6, 0.07, d + 0.5, mat, 0, h + 0.08, 0);
    roof.castShadow = true;
    // 帐篷檐边
    addBox(cg, w + 0.62, 0.22, 0.04, mat, 0, h + 0.01, d / 2 + 0.25);
    addBox(cg, w + 0.62, 0.22, 0.04, mat, 0, h + 0.01, -d / 2 - 0.25);
    g.add(cg);
    return cg;
  }
  function addPicnicTable(g, x, z, ry = 0) {
    const cg = new THREE.Group(); cg.position.set(x, 0, z); cg.rotation.y = ry;
    addBox(cg, 1.9, 0.08, 0.78, mats.wood, 0, 0.78, 0);
    for (const sz of [-0.58, 0.58]) addBox(cg, 1.9, 0.06, 0.28, mats.wood, 0, 0.45, sz);
    for (const sx of [-0.75, 0.75]) {
      addBox(cg, 0.08, 0.78, 0.72, mats.darkWood, sx, 0.39, 0);
      addBox(cg, 0.08, 0.08, 1.42, mats.darkWood, sx, 0.4, 0);
    }
    g.add(cg);
  }
  function addTireStack(g, x, z, n = 3) {
    const geo = new THREE.TorusGeometry(0.34, 0.13, 6, 14);
    for (let i = 0; i < n; i++) {
      const t = new THREE.Mesh(geo, mats.rubber);
      t.rotation.x = Math.PI / 2; t.rotation.y = i * 0.35;
      t.position.set(x + (i % 2) * 0.08, 0.13 + i * 0.27, z + (i % 2 ? 0.05 : -0.04));
      t.castShadow = true; g.add(t);
    }
  }
  function addBarrel(g, x, z, mat = mats.barrelBlue) {
    addCyl(g, 0.29, 0.29, 0.88, mat, x, 0.44, z, 0, 0, 0, 12);
    addCyl(g, 0.31, 0.31, 0.05, mats.darkSteel, x, 0.88, z, 0, 0, 0, 12);
  }
  function addCrate(g, x, z, s = 0.58, ry = 0) {
    addBox(g, s, s * 0.8, s, mats.wood, x, s * 0.4, z, ry);
    addBox(g, s * 0.82, 0.05, s * 0.82, mats.darkWood, x, s * 0.81, z, ry);
  }
  function addCooler(g, x, z, ry = 0) {
    const cg = new THREE.Group(); cg.position.set(x, 0, z); cg.rotation.y = ry;
    addBox(cg, 0.68, 0.34, 0.4, mats.coolerBlue, 0, 0.17, 0);
    addBox(cg, 0.70, 0.07, 0.42, mats.coolerWhite, 0, 0.38, 0);
    g.add(cg);
  }
  function addTrashCan(g, x, z) {
    addCyl(g, 0.26, 0.23, 0.8, mats.darkSteel, x, 0.4, z, 0, 0, 0, 10);
    addCyl(g, 0.28, 0.28, 0.06, mats.darkSteel, x, 0.82, z, 0, 0, 0, 10);
  }
  function addTrafficCone(g, x, z) {
    addBox(g, 0.36, 0.04, 0.36, mats.cone, x, 0.02, z);
    addCyl(g, 0.04, 0.16, 0.55, mats.cone, x, 0.3, z, 0, 0, 0, 8);
    addCyl(g, 0.095, 0.115, 0.08, mats.coneBand, x, 0.3, z, 0, 0, 0, 8);
  }
  function addFireRing(g, x, z) {
    const stone = new THREE.DodecahedronGeometry(0.24, 0);
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * Math.PI * 2;
      const m = new THREE.Mesh(stone, mats.weathered);
      m.position.set(x + Math.cos(a) * 0.62, 0.12, z + Math.sin(a) * 0.62);
      m.rotation.set(i * 0.7, i * 1.3, i * 0.5); m.castShadow = true; g.add(m);
    }
    for (const a of [0.4, 1.9, 3.0]) {
      addCyl(g, 0.06, 0.07, 0.85, mats.darkWood, x, 0.2, z, Math.PI / 2 + 0.12, a, 0, 6);
    }
    const ember = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.05, 8), mats.ember);
    ember.position.set(x, 0.07, z); g.add(ember);
    addLight(g, x, 0.7, z, 2.6, 0xff8a3a);
  }
  function addVolleyballNet(g, x, z, ry = 0) {
    const cg = new THREE.Group(); cg.position.set(x, 0, z); cg.rotation.y = ry;
    for (const sx of [-3.05, 3.05]) addCyl(cg, 0.045, 0.06, 2.5, mats.steel, sx, 1.25, 0, 0, 0, 0, 8);
    const net = new THREE.Mesh(new THREE.PlaneGeometry(6.0, 1.0), mats.net);
    net.position.y = 1.5; cg.add(net);
    addBox(cg, 6.1, 0.05, 0.05, mats.rope, 0, 2.02, 0);
    g.add(cg);
  }
  function addBench(g, x, z, ry = 0) {
    const cg = new THREE.Group(); cg.position.set(x, 0, z); cg.rotation.y = ry;
    addBox(cg, 1.6, 0.08, 0.46, mats.wood, 0, 0.46, 0);
    addBox(cg, 1.6, 0.42, 0.07, mats.wood, 0, 0.86, -0.22, 0, -0.16, 0);
    for (const sx of [-0.62, 0.62]) addBox(cg, 0.09, 0.46, 0.42, mats.darkWood, sx, 0.23, 0);
    g.add(cg);
  }
  function addRamada(g, x, z, w, d, h, ry = 0) {
    // 木柱格栅凉棚 + 半幅帆布遮阳（camp_ramada.glb，按跨度与檐高缩放）
    const inst = addAsset(g, 'campRamada', {
      x, z, yaw: ry, sx: w / 5.5, sy: h / 3.55, sz: d / 3.4,
      isolate: ['ClothCream', 'ClothSand'],
    });
    if (inst) {
      glowCloth(inst, ['ClothCream', 'ClothSand'], 0.38);
      return inst.root;
    }
    const cg = new THREE.Group(); cg.position.set(x, 0, z); cg.rotation.y = ry;
    for (const sx of [-w / 2, 0, w / 2]) for (const sz of [-d / 2, d / 2]) addCyl(cg, 0.07, 0.09, h, mats.darkWood, sx, h / 2, sz, 0, 0, 0, 6);
    for (const sz of [-d / 2, d / 2]) addBox(cg, w + 0.5, 0.13, 0.13, mats.darkWood, 0, h, sz);
    for (let i = -4; i <= 4; i++) addBox(cg, w + 0.7, 0.09, 0.09, mats.wood, 0, h + 0.1, i * (d / 9));
    g.add(cg);
    return cg;
  }

  function addFlag(g, x, y, z, height = 5.4, color = 'orange', size = 1, yaw = 0) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, height, 6), mats.darkSteel);
    pole.position.set(x, y + height / 2, z); pole.castShadow = true; g.add(pole);
    const w = 1.1 * size;
    const geo = new THREE.PlaneGeometry(w, 0.62 * size, 8, 2);
    geo.translate(w / 2, 0, 0);
    const flag = new THREE.Mesh(geo, mats.flags[color] || mats.flags.orange);
    flag.position.set(x, y + height - 0.4 * size, z);
    flag.rotation.y = yaw;
    // 旗面保持独立网格（不并进 mergeStatic），逐帧做布面波动并绕旗杆轻摆
    flag.userData = {
      ph: flags.length * 1.7, base: yaw, amp: 0.28,
      keep: true, waveW: w, waveK: 1,
      basePos: geo.attributes.position.array.slice(),
    };
    g.add(flag); flags.push(flag);
    return flag;
  }

  function addFlagArc(g, cx, cz, radius, count, colors, height = 5.2) {
    for (let i = 0; i < count; i++) {
      const a = -0.9 + (i / Math.max(1, count - 1)) * 1.8;
      const x = cx + Math.sin(a) * radius, z = cz + Math.cos(a) * radius;
      addFlag(g, x, terrainData.height(x, z) - terrainData.height(cx, cz), z, height + (i % 2) * 0.7, colors[i % colors.length], 0.9 + (i % 3) * 0.12, a);
    }
  }

  function addBleachers(g) {
    // Oldsmobile Hill 看台：三层木座板 + 钢排架 + 侧扶手（bleachers.glb）
    const inst = addAsset(g, 'bleachers');
    if (inst) return inst.root;
    const box = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
    for (let i = 0; i < 3; i++) {
      box(7.2, 0.14, 0.7, mats.wood, 0, 0.45 + i * 0.5, -0.8 + i * 0.7);
      box(7.2, 0.12, 0.5, mats.darkWood, 0, 1.05 + i * 0.5, -0.35 + i * 0.7);
    }
    for (const sx of [-3.2, 0, 3.2]) box(0.16, 2.0, 2.2, mats.darkWood, sx, 1.0, 0.05);
  }

  function addSwingSet(g) {
    // Glamis 秋千：钢管 A 字架 + 锈蚀横梁 + 双秋千（swing_set.glb）
    const inst = addAsset(g, 'swingSet');
    if (inst) return inst.root;
    const beamY = 3.15;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 5.8, 7), mats.rust);
    beam.rotation.z = Math.PI / 2; beam.position.set(0, beamY, 0); beam.castShadow = true; g.add(beam);
    for (const sx of [-2.65, 2.65]) {
      for (const sz of [-0.85, 0.85]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 3.5, 6), mats.rust);
        leg.position.set(sx, beamY / 2, sz * 0.45); leg.rotation.x = sz > 0 ? 0.46 : -0.46; leg.castShadow = true; g.add(leg);
      }
    }
    for (const sx of [-0.95, 0.95]) {
      for (const dz of [-0.22, 0.22]) {
        const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 2.55, 5), mats.darkSteel);
        chain.position.set(sx + dz, 1.75, 0); g.add(chain);
      }
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.06, 0.32), mats.swingSeat);
      seat.position.set(sx, 0.52, 0); seat.castShadow = true; g.add(seat);
    }
  }

  function addOverlookDeck(g) {
    // Osborne 观景台：架空木平台 + 钢索栏杆 + 台阶 + 投币望远镜 + 长凳（overlook_deck.glb）
    // 解说牌立在台阶左侧地面上，避免旧版牌柱穿过甲板。
    const sign = makeSign({ title: 'OSBORNE OVERLOOK', subtitle: '奥斯本观景台 · 帝国沙丘', width: 3.2, height: 1.55, postH: 1.7, accent: '#ffcf7a' });
    sign.position.set(-3.15, 0, 3.35); sign.rotation.y = 0.1; g.add(sign);
    const inst = addAsset(g, 'overlookDeck');
    if (inst) return inst.root;
    const box = (w, h, d, mat, x, y, z, rx = 0, ry = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.rotation.x = rx; m.rotation.y = ry; m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
    const deckY = 1.15;
    box(7.6, 0.18, 4.4, mats.wood, 0, deckY, 0);
    for (const sx of [-3.4, 3.4]) for (const sz of [-1.8, 1.8]) box(0.2, deckY + 0.8, 0.2, mats.darkWood, sx, (deckY - 0.8) / 2, sz);
    for (const sx of [-3.7, 3.7]) {
      box(0.1, 1.05, 0.1, mats.darkWood, sx, deckY + 0.62, -2.05);
      box(0.1, 1.05, 0.1, mats.darkWood, sx, deckY + 0.62, 0.7);
      box(0.08, 0.08, 2.8, mats.wood, sx, deckY + 1.1, -0.7);
      box(0.08, 0.08, 2.8, mats.wood, sx, deckY + 0.68, -0.7);
    }
    box(7.4, 0.08, 0.08, mats.wood, 0, deckY + 1.1, -2.05);
    box(7.4, 0.08, 0.08, mats.wood, 0, deckY + 0.68, -2.05);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 1.15, 8), mats.darkSteel);
    post.position.set(2.2, deckY + 0.6, -0.9); g.add(post);
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.62, 10), mats.steel);
    scope.rotation.x = -0.9; scope.rotation.z = 0.3; scope.position.set(2.2, deckY + 1.25, -1.12); scope.castShadow = true; g.add(scope);
    for (let i = 0; i < 3; i++) box(1.6, 0.16, 0.35, mats.wood, 0, 0.55 - i * 0.3, 2.3 + i * 0.35);
  }

  function addCabin(g) {
    // Glamis Flats 道班房/维护站：Blender 建模的坡屋顶站房（含外置水箱、谷仓门、铁窗与屋顶通风器）
    const inst = instantiateWorldAsset('cabin');
    if (!inst) {
      // 模型未加载时的最简兜底体块
      const box = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
      box(7.2, 2.7, 4.2, mats.concrete, 0, 1.35, 0);
      box(7.8, 0.22, 4.8, mats.weathered, 0, 2.82, 0);
      return;
    }
    inst.root.userData.keep = true; // 已是合并网格，跳过 mergeStatic 二次拆分
    g.add(inst.root);
  }

  function addArch(g, title) {
    // Competition Hill 发车拱门：Blender 建模木柱钢桁架，双面横幅贴标题画布
    const inst = instantiateWorldAsset('compArch', { isolate: ['BannerFace'] });
    if (!inst) {
      const wood = mats.wood;
      for (const sx of [-3.7, 3.7]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.34, 6.2, 0.34), wood);
        p.position.set(sx, 3.1, 0); p.castShadow = true; g.add(p);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.34, 0.34), wood);
      beam.position.y = 6.15; beam.castShadow = true; g.add(beam);
      const tex = makeBoardTexture(title, '#ffe2b0', '#a83d12', '#fff3d6');
      const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, emissive: 0x241008, emissiveIntensity: 0.25 });
      const banner = new THREE.Mesh(new THREE.BoxGeometry(6.4, 1.12, 0.06), [mats.darkWood, mats.darkWood, mats.darkWood, mats.darkWood, mat, mat]);
      banner.position.y = 5.3; banner.castShadow = true; g.add(banner);
      return;
    }
    inst.root.userData.keep = true;
    const tex = makeBoardTexture(title, '#ffe2b0', '#a83d12', '#fff3d6');
    for (const m of Object.values(inst.materials)) {
      if (m.name === 'BannerFace') applyCanvasMap(m, tex, { roughness: 0.85, metalness: 0.02 });
    }
    g.add(inst.root);
  }

  function addCairn(g, x, z, scale = 1) {
    const stone = mats.weathered;
    for (let i = 0; i < 4; i++) {
      const r = (0.42 - i * 0.075) * scale, h = (0.18 + (i % 2) * 0.05) * scale;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.85, r, h, 7), stone);
      m.position.set(x, (0.1 + i * 0.22) * scale, z);
      m.castShadow = true; g.add(m);
    }
  }

  // ---------- 地标布置 ----------
  const placeOf = (id) => {
    const p = PLACES.find((q) => q.id === id);
    return p ? placeXZ(p, terrainData.meta) : null;
  };

  // 出生点路标：不需要打开地图也能知道附近值得去哪
  if (spawn) {
    // 出生点正前方偏右的木路标：不用打开地图也能看到附近值得去的地标方向
    const fx = Math.sin(spawnYaw), fz = Math.cos(spawnYaw);
    const rx = fz, rz = -fx;
    const sx = spawn.x + fx * 24 + rx * 9, sz = spawn.z + fz * 24 + rz * 9;
    const g = new THREE.Group();
    const signYaw = spawnYaw + Math.PI + 0.18;
    const arrows = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
    const entries = [
      ['M01', '奥兹莫比尔丘', '#ff9a4a'],
      ['M03', '北杆', '#ffcf7a'],
      ['M02', '菲勒坑', '#ffcf7a'],
    ];
    const each = entries.map(([id, name, accent], i) => {
      const m = MISSION_DATA.find((x) => x.id === id);
      const target = m?.interaction?.point || m?.position || spawn;
      const dx = target.x - sx, dz = target.z - sz;
      const localX = dx * Math.cos(signYaw) - dz * Math.sin(signYaw);
      const localZ = dx * Math.sin(signYaw) + dz * Math.cos(signYaw);
      const angle = Math.atan2(localX, -localZ);
      const arrow = arrows[((Math.round(angle / (Math.PI / 4)) % 8) + 8) % 8];
      const dist = Math.hypot(dx, dz);
      const distText = dist >= 1000 ? `${(dist / 1000).toFixed(1)} 公里` : `${Math.round(dist)} 米`;
      return [`${name} · ${distText} ${arrow}`, 2.72 - i * 0.56, accent];
    });
    // 优先使用 spawn_signpost.glb（木柱 + 三块钢架牌板，SignFaceA/B/C 分别贴方向画布）
    const postInst = instantiateWorldAsset('spawnSignpost', { isolate: ['SignFaceA', 'SignFaceB', 'SignFaceC'] });
    if (postInst) {
      postInst.root.userData.keep = true;
      ['SignFaceA', 'SignFaceB', 'SignFaceC'].forEach((name, i) => {
        const [label, , accent] = each[i];
        applyCanvasMap(postInst.materials[name], makeBoardTexture(label, accent), { roughness: 0.85 });
      });
      g.add(postInst.root);
    } else {
      for (const [label, y, accent] of each) {
        const mat = new THREE.MeshStandardMaterial({ map: makeBoardTexture(label, accent), roughness: 0.85 });
        const board = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.45, 0.06), [mats.wood, mats.wood, mats.wood, mats.wood, mat, mats.wood]);
        board.position.set(0.1, y, 0); board.rotation.y = (y > 2.3 ? 0.08 : y > 1.9 ? -0.06 : 0.04); board.castShadow = true; g.add(board);
      }
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.3, 7), mats.wood);
      post.position.y = 1.65; post.castShadow = true; g.add(post);
    }
    // 牌面 +Z 朝向车辆出生位置
    addGroup(g, sx, sz, signYaw);
    addCircleCollider(sx, sz, 0.65, { kind: 'signpost' });
  }

  // Oldsmobile Hill：格拉米斯最具人气的聚会坡
  {
    const c = placeOf('olds');
    if (c) {
      const spot = flatAround(c.x, c.z, 26, 70);
      const g = new THREE.Group();
      // 高旗杆 + 大旗
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 11.5, 8), mats.steel);
      pole.position.y = 5.75; pole.castShadow = true; g.add(pole);
      const bigW = 2.6;
      const flagGeo = new THREE.PlaneGeometry(bigW, 1.35, 8, 2); flagGeo.translate(bigW / 2, 0, 0);
      const big = new THREE.Mesh(flagGeo, mats.flags.orange);
      big.position.set(0, 10.4, 0);
      big.userData = {
        ph: 0.3, base: 0.4, amp: 0.35, keep: true, waveW: bigW, waveK: 0.85,
        basePos: flagGeo.attributes.position.array.slice(),
      };
      g.add(big); flags.push(big);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 0.5, 10), mats.concrete);
      base.position.y = 0.25; g.add(base);
      addFlagArc(g, 0, 0, 9, 7, ['orange', 'red', 'yellow', 'blue', 'teal', 'white', 'orange'], 5.4);
      addBleachers(g);
      addCanopy(g, 0, 0.7, 8.8, 4.8, 3.5, mats.canopyOrange, 0, 4, 'orange');
      addStringLights(g, 0, 9.5, 0, 0, 3.72, 0.7, 10);
      addStringLights(g, -4.4, 3.42, 0.7, -4.2, 2.6, -3.6, 8);
      addStringLights(g, 4.4, 3.42, 0.7, 4.8, 3.2, 3.4, 8);
      if (!addProp(g, 'propPicnicTable', -3.4, 3.4, 0.25)) addPicnicTable(g, -3.4, 3.4, 0.25);
      if (!addProp(g, 'propPicnicTable', 3.4, 3.6, -0.3)) addPicnicTable(g, 3.4, 3.6, -0.3);
      addProp(g, 'propCoveredCar', -6.6, 4.8, 0.55);
      addProp(g, 'propChairA', 5.9, -2.7, -2.3);
      addProp(g, 'propChairA', 3.8, -2.6, 0.6);
      addCooler(g, -1.8, 4.2, 0.2);
      addCooler(g, 4.5, 4.3, -0.3);
      addTireStack(g, -5.3, 2.2, 3);
      addTireStack(g, 5.6, 1.2, 2);
      if (!addProp(g, 'propBarrelA', -5.2, -1.4, 0.4)) addBarrel(g, -5.2, -1.4, mats.barrelBlue);
      if (!addProp(g, 'propBarrelB', 5.3, -1.6, -0.5)) addBarrel(g, 5.3, -1.6, mats.barrelRed);
      addTrashCan(g, 5.5, 4.1);
      if (!addProp(g, 'propFirePit', 4.8, -2.0, 0.4)) addFireRing(g, 4.8, -2.0);
      addLight(g, 4.8, 0.7, -2.0, 2.6, 0xff8a3a);
      addTrafficCone(g, -6.0, 4.3);
      addTrafficCone(g, 6.0, 4.5);
      addLight(g, 0, 3.9, 0.7, 7);
      const sign = makeSign({ title: 'OLDSMOBILE HILL', subtitle: '奥兹莫比尔丘 · 冲坡与聚会', width: 4.6, height: 2.1, postH: 2.3, accent: '#ff9a4a' });
      sign.position.set(-4.2, 0, -3.6); sign.rotation.y = 0.25; g.add(sign);
      addGroup(g, spot.x, spot.z, 0.4);
      noteSpot('olds', spot.x, spot.z, 0.4);
      addCircleCollider(spot.x, spot.z, 0.5, { kind: 'landmark-pole', id: 'olds' });
      addBoxCollider(spot.x, spot.z, 3.6, 1.5, 0.4, { kind: 'bleachers', id: 'olds' });
      for (const [lx, lz] of [[-4.4, -1.7], [4.4, -1.7], [-4.4, 3.1], [4.4, 3.1]]) {
        const w = localPoint(spot.x, spot.z, 0.4, lx, lz); addCircleCollider(w.x, w.z, 0.2, { kind: 'canopy-pole', id: 'olds' });
      }
      { const w = localPoint(spot.x, spot.z, 0.4, -6.6, 4.8); addBoxCollider(w.x, w.z, 1.25, 2.5, 0.4 + 0.55, { kind: 'covered-car', id: 'olds' }); }
      { const w = localPoint(spot.x, spot.z, 0.4, -4.2, -3.6); addBoxCollider(w.x, w.z, 2.35, 0.45, 0.4 + 0.25, { kind: 'sign', id: 'olds' }); }
    }
  }

  // Competition Hill：发车拱门
  {
    const c = placeOf('comp');
    if (c) {
      const spot = flatAround(c.x, c.z, 28, 75);
      const g = new THREE.Group();
      addArch(g, 'COMPETITION HILL');
      addFlag(g, -4.8, 0, 1.2, 5.2, 'red', 1.0, 0.2);
      addFlag(g, 4.8, 0, 1.2, 5.2, 'yellow', 1.0, 0.2);
      addProp(g, 'propBarrierA', -4.7, 2.6, 0.35);
      addProp(g, 'propBarrierA', 4.7, 2.6, -0.35);
      addGroup(g, spot.x, spot.z, 0.2, true);
      noteSpot('comp', spot.x, spot.z, 0.2);
      for (const lx of [-3.7, 3.7]) { const w = localPoint(spot.x, spot.z, 0.2, lx, 0); addCircleCollider(w.x, w.z, 0.45, { kind: 'arch-pillar', id: 'comp' }); }
      for (const lx of [-4.7, 4.7]) { const w = localPoint(spot.x, spot.z, 0.2, lx, 2.6); addBoxCollider(w.x, w.z, 1.1, 0.35, 0.2, { kind: 'barrier', id: 'comp' }); }
    }
  }

  // 其他沙丘坡与碗地：朴素地标牌 + 旗杆 + 石堆
  const hillSigns = [
    ['brawley', 'BRAWLEY SLIDE', '布劳利滑沙坡', '#ffcf7a'],
    ['dogleg', 'DOGLEG', '狗腿弯碗地', '#ffcf7a'],
    ['fillers', "FILLER'S HOLE", '菲勒坑', '#ffcf7a'],
    ['lizard', 'LIZARD HILL', '蜥蜴丘', '#ffcf7a'],
    ['china', 'CHINA WALL', '中国墙 · 陡坡挑战', '#ff8a4a'],
    ['wall', 'THE WALL', '大墙', '#ff8a4a'],
  ];
  for (const [id, title, sub, accent] of hillSigns) {
    const c = placeOf(id);
    if (!c) continue;
    const spot = flatAround(c.x, c.z, 24, 62);
    const g = new THREE.Group();
    const s = makeSign({ title, subtitle: sub, width: 4.1, height: 1.85, postH: 2.0, accent });
    s.position.set(0, 0, 0); g.add(s);
    addFlag(g, -2.7, 0, 0.5, 5.8, id === 'china' || id === 'wall' ? 'red' : 'orange', 1.0, 0.3);
    addFlag(g, 2.8, 0, -0.4, 5.2, 'yellow', 0.9, -0.2);
    addCairn(g, 3.8, 1.2, 1.1);
    addGroup(g, spot.x, spot.z, -0.25);
    noteSpot(id, spot.x, spot.z, -0.25);
    addBoxCollider(spot.x, spot.z, 2.25, 0.5, -0.25, { kind: 'sign', id });
  }

  // Glamis Flats：入口标志、道班房、秋千与旗阵
  {
    const c = placeOf('glamisflats');
    if (c) {
      const spot = flatAround(c.x, c.z, 45, 110);
      const g = new THREE.Group();
      const sign = makeSign({ title: 'GLAMIS FLATS', subtitle: '格拉米斯平地 · 集结区', width: 5.4, height: 2.4, postH: 2.6, accent: '#ffcf7a' });
      sign.position.set(0, 0, 8.5); g.add(sign);
      addCabin(g);
      const swing = new THREE.Group();
      addSwingSet(swing); swing.position.set(11, 0, -4.5); swing.rotation.y = 0.45; g.add(swing);
      // 营地天幕、野餐桌与活动区
      addCanopy(g, -10.5, 1.8, 9.6, 5.4, 3.4, mats.canopyBlue, 0.08, 6, 'blue');
      if (!addProp(g, 'propPicnicTable', -12.0, 1.4, 0.08)) addPicnicTable(g, -11.8, 1.5, 0.08);
      if (!addProp(g, 'propPicnicTable', -8.4, 2.6, -0.06)) addPicnicTable(g, -9.0, 2.2, -0.06);
      addProp(g, 'propCoveredCar', -7.8, -6.8, 0.9);
      addProp(g, 'propToolChest', 2.6, 3.0, 0.4);
      addProp(g, 'propBarrierA', -2.6, 10.4, 0.15);
      addProp(g, 'propBarrierA', 2.6, 10.4, -0.15);
      addStringLights(g, -3.4, 3.05, -1.8, -5.75, 3.3, 1.8, 9);
      addStringLights(g, -5.75, 3.3, 1.8, -14.4, 3.3, 1.8, 10);
      addStringLights(g, -14.4, 3.3, 1.8, -6.0, 4.6, 12.5, 9);
      addLight(g, -10.5, 3.8, 1.8, 7);
      addLight(g, -1.7, 2.6, 3.0, 3.2);
      addVolleyballNet(g, 8.0, 4.2, 0.55);
      addBench(g, 3.8, -5.2, 0.3);
      addBench(g, 6.2, -6.0, -0.2);
      if (!addProp(g, 'propFirePit', 4.5, -7.5, 0.3)) addFireRing(g, 4.5, -7.5);
      addProp(g, 'propChairA', 3.4, -6.6, -2.1);
      addProp(g, 'propChairA', 5.7, -6.7, 0.5);
      addLight(g, 4.5, 0.7, -7.5, 2.6, 0xff8a3a);
      addTireStack(g, 13.8, -2.0, 4);
      addTireStack(g, -14.6, -2.4, 3);
      if (!addProp(g, 'propBarrelA', -15.2, 4.4, 0.2)) addBarrel(g, -15.2, 4.4, mats.barrelBlue);
      if (!addProp(g, 'propBarrelB', 2.9, 5.6, -0.3)) addBarrel(g, 2.9, 5.6, mats.barrelRed);
      addCrate(g, -1.8, -3.8, 0.62, 0.2);
      addCrate(g, -2.4, -4.4, 0.48, -0.3);
      addCrate(g, 1.6, 6.2, 0.55, 0.5);
      addCooler(g, -8.2, 4.0, 0.2);
      addCooler(g, 5.4, -4.6, -0.4);
      addCooler(g, -13.4, 3.6, 0.5);
      addTrashCan(g, -3.9, 3.2);
      addTrashCan(g, 7.0, 1.8);
      addTrafficCone(g, -4.6, 10.8);
      addTrafficCone(g, 4.6, 10.8);
      // 入口旗阵
      for (let i = 0; i < 7; i++) addFlag(g, -9 + i * 3, 0, 12.5, 4.6 + (i % 2) * 0.7, ['orange', 'red', 'yellow', 'blue', 'teal', 'orange', 'white'][i], 1.05, 0.2);
      addGroup(g, spot.x, spot.z, 0.18);
      noteSpot('glamisflats', spot.x, spot.z, 0.18);
      addBoxCollider(spot.x, spot.z, 4.0, 2.8, 0.18, { kind: 'cabin', id: 'glamisflats' });
      { const w = localPoint(spot.x, spot.z, 0.18, 11, -4.5); addBoxCollider(w.x, w.z, 3.0, 1.3, 0.18 + 0.45, { kind: 'swing', id: 'glamisflats' }); }
      for (const [lx, lz] of [[-15.3, -0.9], [-5.7, -0.9], [-15.3, 4.5], [-5.7, 4.5]]) {
        const w = localPoint(spot.x, spot.z, 0.18, lx, lz); addCircleCollider(w.x, w.z, 0.2, { kind: 'canopy-pole', id: 'glamisflats' });
      }
      { const w = localPoint(spot.x, spot.z, 0.18, -7.8, -6.8); addBoxCollider(w.x, w.z, 1.25, 2.5, 0.18 + 0.9, { kind: 'covered-car', id: 'glamisflats' }); }
      { const w = localPoint(spot.x, spot.z, 0.18, 0, 8.5); addBoxCollider(w.x, w.z, 2.8, 0.5, 0.18, { kind: 'sign', id: 'glamisflats' }); }
    }
  }

  // Osborne Overlook：山脊观景台
  {
    const c = placeOf('osborne');
    if (c) {
      const spot = flatAround(c.x, c.z, 18, 55);
      const g = new THREE.Group();
      addOverlookDeck(g);
      // 凉棚移到观景台左侧地面（旧版凉棚柱穿过甲板、长凳被压在平台下）
      addRamada(g, -6.7, 0.0, 5.4, 3.2, 3.35, 0.04);
      addBench(g, 4.9, 2.5, -0.5);
      addBench(g, -4.9, 2.9, 0.3);
      addTrashCan(g, -3.5, 3.25);
      addTrafficCone(g, 1.7, 4.35);
      addFlag(g, -9.9, 0, 2.5, 5.0, 'red', 0.95, 0.2);
      // 入口石板（避开新台阶底部）与矮石堆
      for (let i = 0; i < 4; i++) addBox(g, 1.5, 0.08, 0.55, mats.weathered, 0.1, 0.04, 3.95 + i * 0.7, 0.04 * (i - 1));
      addCairn(g, 6.0, 1.9, 1.0);
      if (!addProp(g, 'propPicnicTable', -6.7, 0.05, 0.06)) addPicnicTable(g, -6.7, 0.05, 0.06);
      addProp(g, 'propChairA', -4.75, 1.45, 1.2);
      addProp(g, 'propChairA', 4.9, 0.5, -1.9);
      addGroup(g, spot.x, spot.z, -0.5, true);
      noteSpot('osborne', spot.x, spot.z, -0.5);
      addBoxCollider(spot.x, spot.z, 4.2, 2.6, -0.5, { kind: 'overlook-deck', id: 'osborne' });
      for (const [lx, lz] of [[-8.2, -1.6], [-5.2, -1.6], [-8.2, 1.6], [-5.2, 1.6]]) {
        const w = localPoint(spot.x, spot.z, -0.5, lx, lz); addCircleCollider(w.x, w.z, 0.18, { kind: 'ramada-pole', id: 'osborne' });
      }
    }
  }

  // Gecko Loop：环形路线入口牌与桩
  {
    const c = placeOf('gecko');
    if (c) {
      const spot = flatAround(c.x, c.z, 30, 80);
      const g = new THREE.Group();
      const sign = makeSign({ title: 'GECKO LOOP', subtitle: '壁虎环路 · 外围自由探索', width: 4.0, height: 1.85, postH: 2.0 });
      g.add(sign);
      addFlag(g, 2.8, 0, -0.5, 5.0, 'teal', 0.95, 0.2);
      addGroup(g, spot.x, spot.z, 0.3);
      noteSpot('gecko', spot.x, spot.z, 0.3);
      addBoxCollider(spot.x, spot.z, 2.2, 0.5, 0.3, { kind: 'sign', id: 'gecko' });
    }
  }

  // 旧路基：沿线残存电线杆与下垂电线
  {
    const zone = SURFACE_ZONES.find((z) => z.id === 'roadbed-main');
    if (zone?.points?.length >= 2) {
      const g = new THREE.Group();
      const ends = [];   // 每根杆两根电线的端点 {l, r}
      const pts = [];
      for (let i = 1; i < zone.points.length; i++) {
        const a = zone.points[i - 1], b = zone.points[i];
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        const n = Math.max(1, Math.round(len / 170));
        for (let k = 0; k < n; k++) {
          const t = (k + (i === 1 ? 0.15 : 0.55)) / n;
          pts.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, tx: (b.x - a.x) / len, tz: (b.z - a.z) / len });
        }
      }
      const usePole = hasWorldAsset('utilityPole');
      const items = [];
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const nx = p.tz, nz = -p.tx;
        const x = p.x + nx * 11, z = p.z + nz * 11;
        const y = terrainData.height(x, z);
        addCircleCollider(x, z, 0.35, { kind: 'utility-pole' });
        if (usePole) {
          // utility_pole.glb：横担沿本地 X，法线朝路段外侧，带轻微随机倾斜
          const yaw = Math.atan2(p.tx, p.tz);
          const lean = (i % 3 - 1) * 0.025;
          const q = new THREE.Quaternion().setFromAxisAngle(UP, yaw)
            .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), lean));
          const pos = new THREE.Vector3(x, y, z);
          items.push(new THREE.Matrix4().compose(pos, q, new THREE.Vector3(1, 1, 1)));
          ends.push({
            l: new THREE.Vector3(-1.12, 7.90, 0).applyQuaternion(q).add(pos),
            r: new THREE.Vector3(1.12, 7.90, 0).applyQuaternion(q).add(pos),
          });
        } else {
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 8.2, 7), mats.wood);
          pole.position.set(x, y + 4.0, z); pole.rotation.z = (i % 3 - 1) * 0.025; pole.castShadow = true; g.add(pole);
          const arm = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 0.14), mats.darkWood);
          arm.position.set(x, y + 7.55, z); arm.rotation.y = Math.atan2(p.tx, p.tz) + Math.PI / 2; g.add(arm);
          const arm2 = arm.clone(); arm2.position.y = y + 6.95; g.add(arm2);
          ends.push({
            l: new THREE.Vector3(x - 0.9, y + 7.62, z),
            r: new THREE.Vector3(x + 0.9, y + 7.62, z),
          });
        }
      }
      if (items.length) {
        const poleGroup = createInstancedAsset('utilityPole', items, { name: 'old-utility-poles', castShadow: true, receiveShadow: true });
        if (poleGroup) root.add(poleGroup);
      }
      const wireMat = new THREE.LineBasicMaterial({ color: 0x2a2520, transparent: true, opacity: 0.75 });
      for (let i = 1; i < ends.length; i++) {
        const a = ends[i - 1], b = ends[i];
        const seg = 14;
        for (const key of ['l', 'r']) {
          const A = a[key], B = b[key];
          const arr = [];
          for (let k = 0; k <= seg; k++) {
            const t = k / seg;
            const sag = Math.sin(t * Math.PI) * 1.15;
            arr.push(new THREE.Vector3(A.x + (B.x - A.x) * t, A.y + (B.y - A.y) * t - sag, A.z + (B.z - A.z) * t));
          }
          g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(arr), wireMat));
        }
      }
      mergeStatic(g);
      root.add(g); groups.push(g);
    }
  }

  // ---------- 环境植被与岩石：优先第三方 CC0 扫描模型 InstancedMesh；缺失时回退原低模合并网格 ----------
  let cc0Scatter = false;
  if (hasWorldAsset('natureRockA') && hasWorldAsset('natureBushA')) {
    const scatter = createNatureScatter({ root, terrainData, spawn });
    cc0Scatter = !!(scatter && scatter.ok);
    if (scatter?.colliders?.length) colliders.push(...scatter.colliders);
  }
  if (!cc0Scatter) {
  // ---------- 环境植被与岩石（低模回退，合并为两个大网格） ----------
  {
    const surf = createWorldSurfaceMap();
    const missionPts = MISSION_DATA.map((m) => m.interaction?.point || m.position).filter(Boolean);
    const nearMission = (x, z, r = 18) => missionPts.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < r * r);
    const inMain = (x, z) => x > -1600 && x < 3400 && z > -4300 && z < 1900;

    // 灌木基元：两团低模灰绿色灌丛，合并为单一 draw call
    const ico = new THREE.IcosahedronGeometry(1, 0);
    const mkBlob = (sx, sy, sz, ox, oy, oz, tone) => {
      const g = ico.clone();
      g.scale(sx, sy, sz); g.translate(ox, oy, oz);
      const n = g.attributes.position.count, col = new Float32Array(n * 3);
      for (let k = 0; k < n; k++) {
        const s = tone * (0.82 + hash2(k, ox * 10) * 0.36);
        col[k * 3] = 0.145 * s; col[k * 3 + 1] = 0.185 * s; col[k * 3 + 2] = 0.085 * s;
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      return g;
    };
    const bushBase = mergeGeometries([
      mkBlob(0.62, 0.52, 0.62, 0, 0.42, 0, 1),
      mkBlob(0.44, 0.38, 0.44, 0.34, 0.28, -0.18, 0.88),
    ], false);
    const bushes = [];
    const rand = rng(20261229);
    const addBushAt = (x, z, scale, force = false) => {
      if (!inMain(x, z) || slopeAt(x, z) > (force ? 0.32 : 0.22)) return false;
      const su = surf.query(x, z);
      if (su.type === 'bare_rock') return false;
      if (nearMission(x, z, 14) || Math.hypot(x - spawn.x, z - spawn.z) < 28) return false;
      const g = bushBase.clone();
      tmpM.compose(new THREE.Vector3(x, terrainData.height(x, z) - 0.06, z), tmpQ.setFromAxisAngle(UP, rand() * 6.28), tmpS.set(scale, scale * (0.7 + rand() * 0.55), scale));
      g.applyMatrix4(tmpM);
      bushes.push(g);
      return true;
    };
    const cluster = (cx, cz, n, rad, force = false) => {
      for (let i = 0; i < n && bushes.length < 3600; i++) {
        const a = rand() * Math.PI * 2, rr = Math.sqrt(rand()) * rad;
        addBushAt(cx + Math.cos(a) * rr, cz + Math.sin(a) * rr, 0.5 + rand() * 0.95, force);
      }
    };
    // 每个真实地标周围保证有植被带：接近营地/坡地时不至于像纯沙球
    for (const pl of PLACES) {
      if (pl.id === 'start') continue;
      const c = placeXZ(pl, terrainData.meta);
      for (let k = 0; k < 5; k++) {
        const a = rand() * Math.PI * 2, r = 35 + rand() * 185;
        cluster(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r, 3 + Math.floor(rand() * 4), 22, true);
      }
    }
    // 旧路基两侧与冲沟/砾石带（开着车能看到窗外掠过灌木）
    {
      const road = SURFACE_ZONES.find((z) => z.id === 'roadbed-main');
      if (road?.points) {
        for (let i = 1; i < road.points.length; i++) {
          const a = road.points[i - 1], b = road.points[i];
          for (let k = 0; k < 6; k++) {
            const t = (k + 0.3) / 6;
            const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
            const side = rand() < 0.5 ? 1 : -1;
            const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
            const off = side * (14 + rand() * 34);
            cluster(x + (b.z - a.z) / len * off + (rand() - 0.5) * 25, z - (b.x - a.x) / len * off + (rand() - 0.5) * 25, 3 + Math.floor(rand() * 4), 16, true);
          }
        }
      }
      for (const zona of SURFACE_ZONES) {
        if (zona.shape === 'circle' && (zona.type === 'gravel' || zona.type === 'wash_hardpan')) {
          for (let k = 0; k < 8; k++) {
            const a = rand() * Math.PI * 2, r = rand() * zona.r * 0.9;
            cluster(zona.x + Math.cos(a) * r, zona.z + Math.sin(a) * r, 4 + Math.floor(rand() * 5), 26, true);
          }
        }
        if (zona.shape === 'corridor' && zona.id === 'wash-hardpan') {
          for (let i = 1; i < zona.points.length; i++) {
            const a = zona.points[i - 1], b = zona.points[i];
            for (let k = 0; k < 4; k++) {
              const t = (k + 0.4) / 4;
              cluster(a.x + (b.x - a.x) * t + (rand() - 0.5) * 70, a.z + (b.z - a.z) * t + (rand() - 0.5) * 70, 3 + Math.floor(rand() * 4), 18, true);
            }
          }
        }
      }
    }
    // 大范围成簇分布，开阔纯沙丘保持留白
    for (let c = 0; c < 1500 && bushes.length < 3400; c++) {
      const cx = -1500 + rand() * 4800, cz = -4200 + rand() * 6000;
      if (!inMain(cx, cz) || slopeAt(cx, cz) > 0.2) continue;
      const su = surf.query(cx, cz);
      if (su.type === 'bare_rock' || su.type === 'compacted_road') continue;
      const wet = su.type === 'gravel' || su.type === 'wash_hardpan';
      if (!wet && rand() > 0.45) continue;
      cluster(cx, cz, wet ? 6 + Math.floor(rand() * 7) : 3 + Math.floor(rand() * 5), wet ? 20 + rand() * 25 : 16 + rand() * 24);
    }
    if (bushes.length) {
      const mesh = new THREE.Mesh(mergeGeometries(bushes, false), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }));
      mesh.receiveShadow = true; mesh.name = 'desert-bushes';
      root.add(mesh);
    }

    // 岩石：裸岩坡与砾石/冲沟带保证有石块群，其余稀疏分布
    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const rocks = [];
    const randR = rng(1982);
    let rockSeed = 0;
    const addRockAt = (x, z, zoneType) => {
      const sc = 0.22 + randR() * (zoneType === 'bare_rock' ? 2.2 : 0.8);
      const g = rockGeo.clone();
      const n = g.attributes.position.count, col = new Float32Array(n * 3);
      const warm = 0.62 + randR() * 0.38;
      for (let k = 0; k < n; k++) {
        const d = 0.14 + hash2(k, rockSeed) * 0.11;
        col[k * 3] = d * warm; col[k * 3 + 1] = d * 0.85 * warm; col[k * 3 + 2] = d * 0.68 * warm;
      }
      rockSeed++;
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      tmpM.compose(
        new THREE.Vector3(x, terrainData.height(x, z) + sc * 0.2, z),
        tmpQ.setFromEuler(new THREE.Euler(randR() * 0.6, randR() * 6.28, randR() * 0.6)),
        tmpS.set(sc * (0.8 + randR() * 0.8), sc * (0.5 + randR() * 0.45), sc * (0.8 + randR() * 0.8)),
      );
      g.applyMatrix4(tmpM);
      rocks.push(g);
    };
    const rockCluster = (cx, cz, n, rad, zoneType) => {
      for (let i = 0; i < n && rocks.length < 1500; i++) {
        const a = randR() * Math.PI * 2, rr = Math.sqrt(randR()) * rad;
        const x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
        if (!inMain(x, z) || nearMission(x, z, 14) || Math.hypot(x - spawn.x, z - spawn.z) < 22) continue;
        addRockAt(x, z, zoneType);
      }
    };
    for (const zona of SURFACE_ZONES) {
      if (zona.type === 'bare_rock') {
        for (let k = 0; k < 10; k++) {
          const a = randR() * Math.PI * 2, r = randR() * zona.r;
          rockCluster(zona.x + Math.cos(a) * r, zona.z + Math.sin(a) * r, 4 + Math.floor(randR() * 5), 28, 'bare_rock');
        }
      }
      if (zona.type === 'gravel' && zona.shape === 'circle') {
        for (let k = 0; k < 9; k++) {
          const a = randR() * Math.PI * 2, r = randR() * zona.r * 0.95;
          rockCluster(zona.x + Math.cos(a) * r, zona.z + Math.sin(a) * r, 3 + Math.floor(randR() * 4), 22, 'gravel');
        }
      }
    }
    for (let c = 0; c < 1800 && rocks.length < 1300; c++) {
      const cx = -1500 + randR() * 4800, cz = -4200 + randR() * 6000;
      if (!inMain(cx, cz)) continue;
      const su = surf.query(cx, cz);
      const pZone = su.type === 'bare_rock' ? 0.9 : su.type === 'gravel' ? 0.55 : su.type === 'wash_hardpan' ? 0.3 : 0.1;
      if (randR() > pZone) continue;
      rockCluster(cx, cz, 2 + Math.floor(randR() * 4), 12 + randR() * 30, su.type);
    }
    if (rocks.length) {
      const mesh = new THREE.Mesh(mergeGeometries(rocks, false), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.98, metalness: 0 }));
      mesh.receiveShadow = true; mesh.name = 'desert-rocks';
      root.add(mesh);
    }
  }

  }

  // ---------- 盘旋的鸟群（氛围，低模剪影） ----------
  const birds = [];
  {
    const birdMat = new THREE.MeshBasicMaterial({ color: 0x2a2420, side: THREE.DoubleSide });
    const makeBirdGeo = () => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
        0, 0, 0, -1.2, 0.25, -0.35, -0.25, 0, 0.25,
        0, 0, 0, 0.25, 0, 0.25, 1.2, 0.25, -0.35,
      ]), 3));
      g.computeVertexNormals();
      return g;
    };
    const geo = makeBirdGeo();
    const centers = [placeOf('olds'), placeOf('osborne'), placeOf('fillers')].filter(Boolean);
    for (let i = 0; i < 7; i++) {
      const c = centers[i % centers.length];
      const mesh = new THREE.Mesh(geo, birdMat);
      mesh.scale.setScalar(1.4 + (i % 3) * 0.5);
      root.add(mesh);
      birds.push({ mesh, cx: c.x, cz: c.z, r: 55 + (i * 37) % 150, h: 70 + (i * 19) % 55, speed: 0.07 + (i % 4) * 0.018, phase: i * 1.9 });
    }
  }

  let time = 0;
  let nightNow = null;
  function update(dt, night = false) {
    time += dt;
    if (night !== nightNow) {
      nightNow = night;
      mats.bulb.color.setHex(night ? 0xffd98a : 0x5c4a36);
      mats.ember.color.setHex(night ? 0xff7a2a : 0x2a1a12);
      for (const sp of nightGlows) { sp.visible = night; sp.material.opacity = night ? 0.55 : 0; }
    }
    for (const f of flags) {
      const u = f.userData;
      f.rotation.y = u.base + Math.sin(time * 3.0 + u.ph) * u.amp;
      f.rotation.z = Math.sin(time * 1.7 + u.ph * 1.3) * 0.055;
      if (u.basePos) {
        // 旗面布波：越靠自由端摆幅越大（旗杆侧 x=0 固定）
        const pos = f.geometry.attributes.position;
        const arr = pos.array, base = u.basePos;
        const w = u.waveW || 1, k = u.waveK ?? 1;
        for (let i = 0; i < arr.length; i += 3) {
          const px = base[i], py = base[i + 1];
          const r = Math.max(0, Math.min(1, px / w));
          arr[i + 2] = (Math.sin(px * 4.6 - time * 6.2 + u.ph) * 0.16 + Math.sin(py * 4.0 + time * 2.6 + u.ph) * 0.04)
            * r * (w / 1.1) * k;
        }
        pos.needsUpdate = true;
        f.geometry.computeVertexNormals();
      }
    }
    for (const b of birds) {
      const a = time * b.speed + b.phase;
      const x = b.cx + Math.cos(a) * b.r, z = b.cz + Math.sin(a) * b.r * 0.72;
      const y = terrainData.height(x, z) + b.h + Math.sin(time * 0.3 + b.phase) * 6;
      b.mesh.position.set(x, y, z);
      b.mesh.rotation.y = -a;
      b.mesh.rotation.z = Math.sin(time * 4 + b.phase) * 0.12;
    }
  }

  return { root, flags, birds, update, groups, spots, colliders, getColliders: () => colliders };
}
