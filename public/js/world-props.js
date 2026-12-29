// 世界现场物件：北杆、任务现场路牌与状态灯、追踪信标。
// 这是任务在世界里的可读锚点：玩家在接近现场时必须能看见“在哪停、这里是什么任务、是否已完成”。
// 首批三站（M01 计程棚、M02 泵站、M03 北杆）使用差异化程序化构图与独立可动节点；其余站点保留通用现场牌。
import * as THREE from 'three';
import { MISSION_DATA } from './mission-data.js';
import { MISSION_STATUS } from './mission-status.js';
import { t as T } from './text.js';

const SIGN_W = 720, SIGN_H = 160;

function makeLabel() {
  const cv = document.createElement('canvas');
  cv.width = SIGN_W; cv.height = SIGN_H;
  const ctx = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sprite.scale.set(6.2, 1.38, 1);
  sprite.renderOrder = 6; // 永远画在信标与半透明物体之上，保证文字可读
  let last = null, lastColor = null;
  function set(text, color = '#ffcf7a') {
    if (text === last && color === lastColor) return;
    last = text; lastColor = color;
    ctx.clearRect(0, 0, SIGN_W, SIGN_H);
    ctx.fillStyle = 'rgba(18,12,8,0.96)';
    ctx.strokeStyle = 'rgba(255,207,122,0.62)';
    ctx.lineWidth = 5;
    const r = 22, x = 6, y = 8, w = SIGN_W - 12, h = SIGN_H - 16;
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    let size = 58;
    ctx.font = `700 ${size}px "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif`;
    while (ctx.measureText(text).width > SIGN_W - 64 && size > 28) {
      size -= 4;
      ctx.font = `700 ${size}px "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif`;
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(text, SIGN_W / 2, SIGN_H / 2 + 2);
    tex.needsUpdate = true;
  }
  return { sprite, set };
}

let _beamTex = null, _glowTex = null;
let _stripeTex = null, _panelTex = null, _gaugeTex = null, _reflectorTex = null;

function beamTexture() {
  if (_beamTex) return _beamTex;
  const cv = document.createElement('canvas');
  cv.width = 8; cv.height = 128;
  const g = cv.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.18)');
  grad.addColorStop(0.8, 'rgba(255,255,255,0.72)');
  grad.addColorStop(1, 'rgba(255,255,255,0.95)');
  g.fillStyle = grad; g.fillRect(0, 0, 8, 128);
  _beamTex = new THREE.CanvasTexture(cv);
  _beamTex.colorSpace = THREE.SRGBColorSpace;
  return _beamTex;
}

function glowTexture() {
  if (_glowTex) return _glowTex;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  grad.addColorStop(0.6, 'rgba(255,255,255,0.14)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  _glowTex = new THREE.CanvasTexture(cv);
  _glowTex.colorSpace = THREE.SRGBColorSpace;
  return _glowTex;
}

// 斜纹警示面：翻片箱背面、折角板与反光板共用，靠磨损噪点避免均匀铺图。
function stripeTexture() {
  if (_stripeTex) return _stripeTex;
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 96;
  const g = cv.getContext('2d');
  g.fillStyle = '#d8c8a8'; g.fillRect(0, 0, 128, 96);
  g.strokeStyle = '#c65714'; g.lineWidth = 18;
  for (let i = -120; i < 220; i += 44) {
    g.beginPath(); g.moveTo(i, 96); g.lineTo(i + 80, 0); g.stroke();
  }
  // 砂磨褪色与划痕
  g.fillStyle = 'rgba(240,232,214,0.25)';
  for (let i = 0; i < 40; i++) {
    g.fillRect((i * 37) % 128, (i * 23) % 96, 12 + (i % 7) * 3, 3);
  }
  g.strokeStyle = 'rgba(40,28,18,0.35)'; g.lineWidth = 1;
  for (let i = 0; i < 8; i++) { g.beginPath(); g.moveTo(i * 17, 8 + i * 9); g.lineTo(i * 17 + 24, 10 + i * 9); g.stroke(); }
  _stripeTex = new THREE.CanvasTexture(cv);
  _stripeTex.colorSpace = THREE.SRGBColorSpace;
  return _stripeTex;
}

function wornPanelTexture() {
  if (_panelTex) return _panelTex;
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 96;
  const g = cv.getContext('2d');
  g.fillStyle = '#cfc6b2'; g.fillRect(0, 0, 128, 96);
  g.fillStyle = 'rgba(120,102,78,0.22)';
  for (let i = 0; i < 30; i++) g.fillRect((i * 41) % 128, (i * 29) % 96, 10 + (i % 5) * 4, 4);
  g.strokeStyle = 'rgba(70,52,34,0.55)'; g.lineWidth = 3;
  g.strokeRect(6, 6, 116, 84);
  _panelTex = new THREE.CanvasTexture(cv);
  _panelTex.colorSpace = THREE.SRGBColorSpace;
  return _panelTex;
}

function gaugeTexture() {
  if (_gaugeTex) return _gaugeTex;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  g.fillStyle = '#e6ddc8'; g.beginPath(); g.arc(64, 64, 62, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#2b2219'; g.lineWidth = 4; g.stroke();
  g.strokeStyle = '#a33a1c'; g.lineWidth = 6;
  g.beginPath(); g.arc(64, 64, 46, Math.PI * 0.78, Math.PI * 2.22); g.stroke();
  g.strokeStyle = '#2b2219'; g.lineWidth = 2;
  for (let i = 0; i < 13; i++) {
    const a = Math.PI * 0.78 + (Math.PI * 1.44 * i) / 12;
    g.beginPath();
    g.moveTo(64 + Math.cos(a) * 38, 64 + Math.sin(a) * 38);
    g.lineTo(64 + Math.cos(a) * 50, 64 + Math.sin(a) * 50);
    g.stroke();
  }
  g.fillStyle = '#2b2219'; g.font = '700 13px sans-serif'; g.textAlign = 'center';
  g.fillText('压力', 64, 88);
  _gaugeTex = new THREE.CanvasTexture(cv);
  _gaugeTex.colorSpace = THREE.SRGBColorSpace;
  return _gaugeTex;
}

function reflectorTexture() {
  if (_reflectorTex) return _reflectorTex;
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 64;
  const g = cv.getContext('2d');
  g.fillStyle = '#e4d8b8'; g.fillRect(0, 0, 128, 64);
  g.fillStyle = '#c65714'; g.fillRect(0, 0, 128, 10); g.fillRect(0, 54, 128, 10);
  g.fillStyle = '#ff9a3c';
  g.beginPath(); g.moveTo(34, 32); g.lineTo(78, 32); g.lineTo(70, 22); g.lineTo(92, 32); g.lineTo(70, 42); g.lineTo(78, 32); g.fill();
  g.fillStyle = '#2b2219'; g.font = '700 13px sans-serif'; g.fillText('出口', 12, 36);
  _reflectorTex = new THREE.CanvasTexture(cv);
  _reflectorTex.colorSpace = THREE.SRGBColorSpace;
  return _reflectorTex;
}

function makeGlow(color = 0xffcf7a, scale = 2.4) {
  const mat = new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scale, scale, 1);
  sprite.visible = false;
  sprite.renderOrder = 4;
  return sprite;
}

function makeBeacon(color) {
  const geo = new THREE.CylinderGeometry(0.55, 1.35, 70, 16, 1, true);
  geo.translate(0, 35, 0);
  const mat = new THREE.MeshBasicMaterial({
    map: beamTexture(), color, transparent: true, opacity: 0.12, depthWrite: false,
    side: THREE.DoubleSide, fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.visible = false;
  mesh.renderOrder = 3;
  return mesh;
}

// ---------- 通用几何辅助 ----------
function box(parent, mat, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}

function cyl(parent, mat, rt, rb, h, x, y, z, rx = 0, ry = 0, rz = 0, seg = 10) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}

function tubeBetween(parent, mat, a, b, r = 0.03) {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
  const dir = vb.clone().sub(va);
  const len = dir.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), mat);
  m.position.copy(va).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  m.castShadow = true;
  parent.add(m);
  return m;
}

function commonMaterials() {
  return {
    concrete: new THREE.MeshStandardMaterial({ color: 0x777065, roughness: 0.95, metalness: 0.02 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x8a9498, roughness: 0.48, metalness: 0.72 }),
    darkMetal: new THREE.MeshStandardMaterial({ color: 0x3d4244, roughness: 0.62, metalness: 0.55 }),
    rust: new THREE.MeshStandardMaterial({ color: 0x7a4a2e, roughness: 0.9, metalness: 0.15 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x6a5a46, roughness: 0.84, metalness: 0.1 }),
    white: new THREE.MeshStandardMaterial({ color: 0xd6d0c0, roughness: 0.7, metalness: 0.1 }),
    orange: new THREE.MeshStandardMaterial({ color: 0xd96b1e, roughness: 0.7, metalness: 0.12 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x1f2224, roughness: 0.95, metalness: 0.02 }),
    ceramic: new THREE.MeshStandardMaterial({ color: 0xd9d6cc, roughness: 0.35, metalness: 0.05 }),
  };
}

function makeFlagPole(parent, mats, x, z, height = 3.4) {
  cyl(parent, mats.wood, 0.025, 0.03, height, x, height / 2 + 0.18, z, 0, 0, 0, 6);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.34), new THREE.MeshBasicMaterial({ color: 0xd96b1e, side: THREE.DoubleSide }));
  flag.position.set(x + 0.33, height + 0.03, z);
  parent.add(flag);
  return flag;
}

// ---------- M01 沙丘试跑：开阔的试跑终点 ----------
function makeM01() {
  const g = new THREE.Group();
  const mats = commonMaterials();
  const lampMat = new THREE.MeshBasicMaterial({ color: 0x5a2a1a });
  // 压实停靠位与半埋基座
  box(g, mats.concrete, 4.2, 0.16, 3.0, 0, 0.08, 0);
  // 入口高旗由路线第一道方向门的真实端点生成，不再堆在计程棚旁误导玩家。
  // 右侧两道由高到低的收油折角板
  const stripeMat = new THREE.MeshStandardMaterial({ map: stripeTexture(), roughness: 0.78, metalness: 0.08, side: THREE.DoubleSide });
  for (let i = 0; i < 2; i++) {
    const h = 1.5 - i * 0.42;
    cyl(g, mats.darkMetal, 0.04, 0.05, h, 1.55 + i * 0.55, h / 2 + 0.16, 1.15 - i * 0.5, 0, 0, 0, 6);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.42), stripeMat);
    board.position.set(1.55 + i * 0.55, h + 0.02, 1.1 - i * 0.5);
    board.rotation.set(-0.35, 0.55, 0.12);
    g.add(board);
  }
  // 约 3 米宽矮计程棚，向车道挑出一角；棚柱不占停车中心
  cyl(g, mats.metal, 0.06, 0.07, 2.35, -1.3, 1.33, 0.85, 0, 0, 0, 8);
  cyl(g, mats.metal, 0.06, 0.07, 2.35, 0.9, 1.33, 0.85, 0, 0, 0, 8);
  const roof = box(g, mats.rust, 3.3, 0.1, 1.75, -0.15, 2.55, 0.35, -0.12, 0, 0);
  roof.receiveShadow = true;
  box(g, mats.metal, 3.3, 0.09, 0.08, -0.15, 2.42, 1.2, -0.12, 0, 0); // 遮雨檐
  // 棚下横臂与翻片箱（离地约 1.5 米，双面不同图形）
  tubeBetween(g, mats.metal, [0.9, 2.05, 0.85], [-1.3, 1.95, 0.7], 0.035);
  box(g, mats.darkMetal, 1.0, 0.82, 0.34, -0.35, 1.5, 0.35);
  box(g, mats.darkMetal, 1.08, 0.06, 0.42, -0.35, 1.94, 0.35); // 遮雨盖
  const blankMat = new THREE.MeshStandardMaterial({ map: wornPanelTexture(), roughness: 0.82, metalness: 0.05, side: THREE.DoubleSide });
  const stripedMat = new THREE.MeshStandardMaterial({ map: stripeTexture(), roughness: 0.78, metalness: 0.08, side: THREE.DoubleSide });
  const flip = new THREE.Group();
  flip.position.set(-0.35, 1.84, 0.5);
  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.56, 0.045), [mats.darkMetal, mats.darkMetal, mats.darkMetal, mats.darkMetal, blankMat, stripedMat]);
  panel.position.y = -0.28;
  panel.castShadow = true;
  flip.add(panel);
  cyl(flip, mats.metal, 0.025, 0.025, 0.9, 0, 0, 0, 0, 0, Math.PI / 2, 8); // 转轴
  g.add(flip);
  // 棚顶短旗：完成后展开
  const flagPole = cyl(g, mats.wood, 0.02, 0.025, 1.3, 0.75, 2.95, 0.55, 0, 0, 0, 6);
  flagPole.castShadow = true;
  const roofFlag = new THREE.Group();
  roofFlag.position.set(0.75, 3.45, 0.55);
  const flagGeo = new THREE.PlaneGeometry(0.7, 0.34);
  flagGeo.translate(0.35, 0, 0);
  const flagMesh = new THREE.Mesh(flagGeo, new THREE.MeshBasicMaterial({ color: 0xd96b1e, side: THREE.DoubleSide }));
  roofFlag.add(flagMesh);
  g.add(roofFlag);
  // 状态灯
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8), lampMat);
  lamp.position.set(0.9, 2.22, 0.85); g.add(lamp);
  const glow = makeGlow(0xffb34d, 2.2); glow.position.copy(lamp.position); g.add(glow);
  const label = makeLabel(); label.sprite.position.set(0.1, 4.35, 0); g.add(label.sprite);
  const beacon = makeBeacon(0xffcf7a); g.add(beacon);
  return { group: g, label, beacon, lampMat, glows: [glow], mechanism: { flip, roofFlag } };
}

// ---------- M02 软沙出碗：顺着管道找到泵站 ----------
function makeM02() {
  const g = new THREE.Group();
  const mats = commonMaterials();
  const lampMat = new THREE.MeshBasicMaterial({ color: 0x5a2a1a });
  // 半埋混凝土基座与 4×3 米撬装泵架：厚底座压进沙里，消除近看“悬浮平台”的观感。
  box(g, mats.concrete, 4.7, 0.7, 3.5, 0, 0.05, 0);
  box(g, mats.darkMetal, 4.0, 0.22, 0.24, 0, 0.5, 1.0);
  box(g, mats.darkMetal, 4.0, 0.22, 0.24, 0, 0.5, -1.0);
  for (const x of [-1.65, 0, 1.65]) box(g, mats.darkMetal, 0.2, 0.18, 2.0, x, 0.48, 0);
  // 主泵蜗壳与带螺栓法兰
  const volute = cyl(g, mats.metal, 0.6, 0.6, 0.5, 0.8, 1.18, 0, Math.PI / 2, 0, 0, 20);
  volute.castShadow = true;
  const flange = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.075, 8, 22), mats.darkMetal);
  flange.position.set(0.8, 1.18, 0.28); g.add(flange);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    cyl(g, mats.metal, 0.032, 0.032, 0.1, 0.8 + Math.cos(a) * 0.48, 1.18 + Math.sin(a) * 0.48, 0.33, Math.PI / 2, 0, 0, 6);
  }
  box(g, mats.darkMetal, 0.9, 0.62, 0.78, 0.8, 0.78, 0); // 泵座
  // 电机与传动护网
  box(g, mats.rust, 1.3, 0.74, 0.74, -0.95, 1.02, 0);
  for (let i = 0; i < 4; i++) box(g, mats.metal, 0.045, 0.9, 0.88, -0.05 + i * 0.15, 1.0, 0);
  box(g, mats.metal, 0.62, 0.055, 0.92, 0.14, 1.52, 0);
  // 带白色辐条的阀轮（独立旋转组）与偏心把手
  const wheel = new THREE.Group();
  wheel.position.set(0.8, 1.9, 0.62);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.055, 8, 22), mats.darkMetal);
  wheel.add(rim);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.4, 0.035), mats.white);
    spoke.position.set(Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0);
    spoke.rotation.z = a - Math.PI / 2;
    wheel.add(spoke);
  }
  wheel.add(new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), mats.metal));
  cyl(wheel, mats.rust, 0.028, 0.028, 0.2, 0, 0.42, 0, 0, 0, 0, 6);
  g.add(wheel);
  // 大指针压力表
  const gaugeY = 2.12, gaugeZ = 0.44;
  const gaugeFace = new THREE.Mesh(new THREE.CircleGeometry(0.3, 24), new THREE.MeshStandardMaterial({ map: gaugeTexture(), roughness: 0.55, side: THREE.DoubleSide }));
  gaugeFace.position.set(-0.15, gaugeY, gaugeZ); g.add(gaugeFace);
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.035, 8, 24), mats.darkMetal);
  bezel.position.set(-0.15, gaugeY, gaugeZ + 0.012); g.add(bezel);
  const needle = new THREE.Group();
  needle.position.set(-0.15, gaugeY, gaugeZ + 0.03);
  needle.rotation.z = -1.1;
  box(needle, new THREE.MeshBasicMaterial({ color: 0xff7a3c }), 0.03, 0.21, 0.018, 0, 0.105, 0);
  g.add(needle);
  cyl(g, mats.darkMetal, 0.05, 0.05, 0.7, -0.15, gaugeY - 0.52, gaugeZ - 0.08, 0, 0, 0, 8);
  // 两根露出沙面的粗弯管，从碗底和台地外侧都提示出口方向
  const arc1 = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.1, 8, 16, Math.PI * 0.55), mats.rust);
  arc1.position.set(-1.65, 0.85, 0.2); arc1.rotation.set(0, 0.35, -0.2); g.add(arc1);
  const arc2 = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.085, 8, 16, Math.PI * 0.5), mats.darkMetal);
  arc2.position.set(1.85, 0.72, -0.3); arc2.rotation.set(0, -0.4, 0.35); g.add(arc2);
  // 出口反光板：完成后翻面，面向停车带
  cyl(g, mats.wood, 0.045, 0.055, 2.0, -1.75, 1.25, -0.78, 0, 0, 0, 8);
  const reflector = new THREE.Group();
  reflector.position.set(-1.75, 1.88, -0.72);
  const panelMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.64), new THREE.MeshStandardMaterial({ map: reflectorTexture(), roughness: 0.45, metalness: 0.25, side: THREE.DoubleSide }));
  reflector.add(panelMesh);
  reflector.rotation.y = Math.PI * 0.85;
  g.add(reflector);
  // 状态灯
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 8), lampMat);
  lamp.position.set(-1.75, 2.32, -0.78); g.add(lamp);
  const glow = makeGlow(0xffb34d, 2.2); glow.position.copy(lamp.position); g.add(glow);
  const label = makeLabel(); label.sprite.position.set(0, 4.5, 0); g.add(label.sprite);
  const beacon = makeBeacon(0xffcf7a); g.add(beacon);
  return { group: g, label, beacon, lampMat, glows: [glow], mechanism: { wheel, needle, reflector } };
}

// ---------- M03 北杆通电：沿检修线恢复通电 ----------
function makeNorthPole() {
  const g = new THREE.Group();
  const mats = commonMaterials();
  const lampMat = new THREE.MeshBasicMaterial({ color: 0x4a2c14 });
  const shelterLampMat = new THREE.MeshBasicMaterial({ color: 0x3a2414 });
  // 混凝土基座与独立检修底座
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.9, 0.4, 20), mats.concrete);
  pad.position.y = 0.2; pad.castShadow = true; pad.receiveShadow = true; g.add(pad);
  // 11 米主杆
  cyl(g, mats.metal, 0.16, 0.24, 11, 0, 5.7, 0, 0, 0, 0, 12);
  // 不对称横担：主臂向一侧伸出，短臂在另一侧低一层
  box(g, mats.metal, 3.6, 0.16, 0.16, 0.8, 10.7, 0);
  box(g, mats.metal, 1.5, 0.12, 0.12, -0.55, 9.75, 0);
  // 绝缘子与横担灯罩
  const lampPositions = [-0.4, 0.9, 2.2];
  const glows = [];
  for (const x of [-0.9, 0.5, 1.5, 2.3]) {
    cyl(g, mats.ceramic, 0.07, 0.09, 0.26, x, 10.95, 0, 0, 0, 0, 8);
    cyl(g, mats.ceramic, 0.05, 0.07, 0.16, x, 11.15, 0, 0, 0, 0, 8);
  }
  for (const x of lampPositions) {
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.22, 12, 1, true), mats.darkMetal);
    shade.position.set(x, 10.88, 0); g.add(shade);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 8), lampMat);
    bulb.position.set(x, 10.75, 0); g.add(bulb);
    const glow = makeGlow(0xffe2a8, 3.4);
    glow.position.set(x, 10.72, 0); g.add(glow); glows.push(glow);
  }
  // 接入柜转向停车带一侧（独立检修底座 + 柜门 + 散热格栅 + 接线）
  const cab = new THREE.Group();
  cab.position.set(1.45, 0, -0.65);
  cab.rotation.y = -0.6;
  box(cab, mats.concrete, 1.9, 0.26, 1.45, 0, 0.13, 0);
  box(cab, mats.darkMetal, 1.25, 1.85, 0.85, 0, 1.22, 0);
  box(cab, mats.metal, 1.08, 1.62, 0.05, 0, 1.22, 0.45); // 柜门
  for (let i = 0; i < 5; i++) box(cab, mats.rust, 0.7, 0.05, 0.04, 0, 0.62 + i * 0.12, 0.49);
  for (const [x, y] of [[-0.5, 0.45], [0.5, 0.45], [-0.5, 1.98], [0.5, 1.98]]) {
    cyl(cab, mats.metal, 0.035, 0.035, 0.05, x, y, 0.47, Math.PI / 2, 0, 0, 6);
  }
  // 带实体辐条、偏心把手与机械限位的手轮
  const wheel = new THREE.Group();
  wheel.position.set(-0.18, 1.32, 0.56);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.045, 8, 20), mats.metal);
  wheel.add(rim);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI;
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.56, 0.035), mats.metal);
    spoke.rotation.z = a; wheel.add(spoke);
  }
  wheel.add(new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), mats.darkMetal));
  cyl(wheel, mats.rust, 0.022, 0.022, 0.17, 0.22, 0.22, 0.07, Math.PI / 2, 0, 0, 6); // 偏心把手
  cab.add(wheel);
  box(cab, mats.rust, 0.09, 0.26, 0.12, 0.36, 0.98, 0.54); // 机械限位
  // 连杆与外露开合指示片
  const leverPivot = new THREE.Group();
  leverPivot.position.set(0.1, 1.0, 0.53);
  box(leverPivot, mats.metal, 0.055, 0.42, 0.055, 0, 0.18, 0, 0, 0, 0.25);
  cab.add(leverPivot);
  const indicator = new THREE.Group();
  indicator.position.set(0.42, 1.58, 0.54);
  indicator.rotation.z = -0.55;
  box(indicator, mats.white, 0.16, 0.34, 0.03, 0, 0, 0);
  box(indicator, mats.orange, 0.16, 0.14, 0.035, 0, 0.1, 0);
  cab.add(indicator);
  g.add(cab);
  // 布线：从柜体沿横担下引线，并延续到停车棚
  tubeBetween(g, mats.rubber, [1.0, 1.9, -0.55], [0.8, 10.5, 0], 0.028);
  tubeBetween(g, mats.rubber, [0.3, 1.85, -0.35], [0.4, 9.55, 0], 0.024);
  for (const x of [1.0, 2.2]) cyl(g, mats.metal, 0.035, 0.035, 0.16, x, 10.78, 0, 0, 0, 0, 6); // 电缆卡箍
  // 停车棚：棚灯夜里照亮停车位，即使皮卡已开走也照亮空车位
  const shelter = new THREE.Group();
  shelter.position.set(2.55, 0, -1.35);
  for (const [x, z] of [[-1.25, -0.85], [1.25, -0.85], [-1.25, 0.85], [1.25, 0.85]]) {
    cyl(shelter, mats.metal, 0.055, 0.065, 2.5, x, 1.35, z, 0, 0, 0, 8);
  }
  box(shelter, mats.rust, 3.1, 0.1, 2.3, 0, 2.62, 0, -0.08, 0, 0);
  box(shelter, mats.metal, 3.1, 0.08, 0.07, 0, 2.48, 1.15, -0.08, 0, 0);
  const shelterLamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), shelterLampMat);
  shelterLamp.position.set(0, 2.36, 0.2); shelter.add(shelterLamp);
  const shelterLight = new THREE.PointLight(0xffe2a8, 0, 42, 2);
  shelterLight.position.set(0, 2.2, 0.2); shelter.add(shelterLight);
  g.add(shelter);
  tubeBetween(g, mats.rubber, [1.45, 1.9, -0.65], [2.55, 2.5, -1.35], 0.026);
  // 顶部点光只在通电后开启
  const point = new THREE.PointLight(0xffe2a8, 0, 90, 2);
  point.position.set(0, 10.2, 0); g.add(point);
  const label = makeLabel();
  label.sprite.position.set(0, 6.2, 0);
  g.add(label.sprite);
  const beacon = makeBeacon(0xffcf7a);
  g.add(beacon);
  // 灯杆反光条，帮助白天辨认
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xe06a1c, roughness: 0.6, metalness: 0.2 });
  for (const y of [2.4, 4.4, 6.4]) {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.18, 12), stripeMat);
    ring.position.y = y; g.add(ring);
  }
  return {
    group: g, label, beacon, lampMat, shelterLampMat, shelterLight, pointLight: point, glows,
    mechanism: { wheel, leverPivot, indicator },
  };
}

// ---------- 其余站点的通用现场牌（待 C1 继续替换为逐点资产） ----------
function makeSiteProp(m) {
  const g = new THREE.Group();
  const mats = commonMaterials();
  const postMat = mats.wood;
  const darkMat = mats.darkMetal;
  const lampMat = new THREE.MeshBasicMaterial({ color: 0x5a2a1a });
  box(g, mats.concrete, 3.6, 0.22, 3.6, 0, 0.11, 0);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.7, 8), postMat);
  post.position.y = 1.5; post.castShadow = true; g.add(post);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 8), lampMat);
  lamp.position.y = 2.95; g.add(lamp);
  const glow = makeGlow(0xffb34d, 2.2);
  glow.position.y = 2.95; g.add(glow);
  const label = makeLabel();
  label.sprite.position.set(0, 3.85, 0);
  g.add(label.sprite);
  // 现场的差异化轮廓与可驱动机构
  const kind = m.nodeType || 'normal';
  let mechanism = {};
  if (kind === 'facility') {
    // 设施点：工具柜 + 短桅杆
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.35, 0.7), darkMat);
    cab.position.set(-1.1, 0.85, 0.1); cab.castShadow = true; g.add(cab);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 5.2, 6), postMat);
    mast.position.set(-1.1, 2.85, 0.1); g.add(mast);
  } else {
    // 普通站点：两面小旗，形成可辨认的剪影
    makeFlagPole(g, mats, -1.15, 0, 3.2);
    makeFlagPole(g, mats, 1.15, 0, 3.2);
  }
  const beacon = makeBeacon(0xffcf7a);
  g.add(beacon);
  return { group: g, label, beacon, lampMat, glows: [glow], mechanism };
}

export function createWorldProps({ scene, terrainData, missions }) {
  const root = new THREE.Group();
  root.name = 'world-props';
  scene.add(root);
  const props = [];
  for (const m of MISSION_DATA) {
    const point = m.interaction?.point || m.position;
    if (!point) continue;
    const isNorthPole = m.id === 'M03';
    const built = isNorthPole ? makeNorthPole() : (m.id === 'M01' ? makeM01() : (m.id === 'M02' ? makeM02() : makeSiteProp(m)));
    const y = terrainData.height(point.x, point.z);
    built.group.position.set(point.x, y + 0.04, point.z);
    root.add(built.group);
    // point 是用作地图/标签距离的锚点；北杆的 PointLight 必须另名保存，避免展开 built 时覆盖坐标。
    props.push({ mission: m, anchor: point, isNorthPole, ...built, key: '' });
  }

  // M01 真旗口：旗杆与判定门共用 mission-data 的端点，保证玩家看到的入口就是程序检查的入口。
  {
    const m01 = MISSION_DATA.find((m) => m.id === 'M01');
    const gate = m01?.route?.steps?.[0]?.targets?.find((t) => t.kind === 'gate');
    if (gate?.a && gate?.b) {
      const mats = commonMaterials();
      const flagMat = new THREE.MeshBasicMaterial({ color: 0xff6a24, side: THREE.DoubleSide });
      for (const end of [gate.a, gate.b]) {
        const marker = new THREE.Group();
        marker.name = 'm01-route-gate-flag';
        marker.position.set(end.x, terrainData.height(end.x, end.z) + 0.02, end.z);
        cyl(marker, mats.concrete, 0.38, 0.5, 0.35, 0, 0.17, 0, 0, 0, 0, 10);
        cyl(marker, mats.metal, 0.055, 0.08, 5.4, 0, 2.7, 0, 0, 0, 0, 8);
        const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.72), flagMat);
        flag.position.set(0.78, 4.72, 0); marker.add(flag);
        const band = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.72), mats.white);
        band.position.set(0.22, 4.72, 0.006); marker.add(band);
        root.add(marker);
      }
    }
  }

  const LAMP = {
    hidden: 0x6b3a2a,
    available: 0xffb34d,
    tracked: 0xff7a3c,
    completed: 0x86e39a,
  };

  const clamp01 = (v) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0);
  function applyMechanism(p, progress) {
    const pr = clamp01(progress);
    const mech = p.mechanism || {};
    if (mech.wheel) mech.wheel.rotation.z = pr * Math.PI * 2;
    if (mech.leverPivot) mech.leverPivot.rotation.z = 0.2 + pr * Math.PI * 0.75;
    if (mech.flip) mech.flip.rotation.x = -pr * Math.PI;
    if (mech.needle) mech.needle.rotation.z = -1.1 + pr * 2.2;
    if (mech.reflector) mech.reflector.rotation.y = (1 - pr) * Math.PI * 0.85;
    if (mech.indicator) mech.indicator.rotation.z = -0.55 + pr * 1.1;
    if (mech.roofFlag) {
      mech.roofFlag.scale.x = 0.15 + 0.85 * pr;
      mech.roofFlag.rotation.y = (1 - pr) * 1.1;
    }
    p.mechanismProgress = pr;
  }
  function setProgress(missionId, progress) {
    const p = props.find((x) => x.mission.id === missionId);
    if (!p) return;
    const pr = clamp01(progress);
    p._inProgress = pr > 0 && pr < 1;
    applyMechanism(p, pr);
  }
  function clearProgress(missionId) {
    const p = props.find((x) => x.mission.id === missionId);
    if (!p) return;
    p._inProgress = false;
    applyMechanism(p, missions.isCompleted(missionId) ? 1 : 0);
  }

  function sync() {
    for (const p of props) {
      const m = p.mission;
      const st = missions.getStatus(m.id);
      const tracked = missions.trackedId === m.id;
      const key = `${st}:${tracked ? 1 : 0}`;
      if (key === p.key) continue;
      p.key = key;
      const title = T(m.titleKey) || m.title;
      const done = st === MISSION_STATUS.COMPLETED;
      const hidden = st === MISSION_STATUS.HIDDEN;
      let text = title, color = '#ffcf7a';
      if (hidden) { text = '现场线索'; color = '#cdb79a'; }
      else if (done) { text = `${title} · 已完成`; color = '#9fe0ad'; }
      else if (tracked) { text = `${title} · 追踪中`; color = '#ff9a5c'; }
      p.label.set(text, color);
      const lampColor = done ? LAMP.completed : tracked ? LAMP.tracked : hidden ? LAMP.hidden : LAMP.available;
      if (p.isNorthPole) {
        const powered = done;
        p.lampMat.color.setHex(powered ? 0xfff2b8 : 0x4a2c14);
        if (p.pointLight) p.pointLight.intensity = powered ? 80 : 0;
        if (p.shelterLampMat) p.shelterLampMat.color.setHex(powered ? 0xfff2b8 : 0x3a2414);
        if (p.shelterLight) p.shelterLight.intensity = powered ? 45 : 0;
        p.beacon.material.color.setHex(powered ? 0xffe2a8 : 0xffcf7a);
        p.beacon.visible = !powered && !hidden;
        for (const gl of p.glows) { gl.visible = powered; gl.material.opacity = powered ? 0.85 : 0; }
      } else {
        p.lampMat.color.setHex(lampColor);
        p.beacon.material.color.setHex(tracked ? 0xff8a4a : 0xffcf7a);
        p.beacon.visible = !done && !hidden;
        const gl = p.glows[0];
        if (gl) {
          gl.visible = !hidden;
          gl.material.color.setHex(done ? 0x9fe0ad : tracked ? 0xff8a4a : 0xffb34d);
          gl.material.opacity = done ? 0.55 : tracked ? 0.72 : hidden ? 0 : 0.32;
        }
      }
      if (done) { applyMechanism(p, 1); p._inProgress = false; }
      else if (!p._inProgress) applyMechanism(p, 0);
      p.tracked = tracked;
      p.state = st;
    }
  }
  sync();

  let t = 0;
  function update(dt, viewPos = null) {
    t += dt;
    sync();
    const hasView = !!(viewPos && Number.isFinite(viewPos.x) && Number.isFinite(viewPos.z));
    for (const p of props) {
      const tracked = p.tracked === true;
      const done = p.state === MISSION_STATUS.COMPLETED;
      const hidden = p.state === MISSION_STATUS.HIDDEN;
      if (hasView) {
        const a = p.anchor || p.mission?.interaction?.point || p.mission?.position;
        const d = a ? Math.hypot(viewPos.x - a.x, viewPos.z - a.z) : Infinity;
        // 未发现/未追踪不立光柱、不挂悬浮字；追踪时远处才保留辅助标记，接近主体后淡出。
        const labelFade = tracked && !done ? clamp01((d - 28) / 42) : 0;
        p.label.sprite.visible = labelFade > 0.02;
        p.label.sprite.material.opacity = labelFade;
        p.beacon.visible = tracked && !done && !hidden && d > 48;
        if (p.beacon.visible) {
          const beaconFade = clamp01((d - 45) / 55);
          const base = tracked ? 0.2 : 0.07;
          p.beacon.material.opacity = base * beaconFade * (tracked ? (0.82 + 0.18 * Math.sin(t * 2.4)) : 1);
        }
      } else {
        // 没有视角位置时（例如初始化）按任务状态给出保守值，不显示未追踪光柱。
        p.label.sprite.visible = tracked && !done;
        p.label.sprite.material.opacity = tracked && !done ? 1 : 0;
        p.beacon.visible = tracked && !done && !hidden;
      }
    }
  }

  return { root, props, update, sync, setProgress, clearProgress };
}
