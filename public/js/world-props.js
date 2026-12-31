// 世界现场物件：北杆、任务现场路牌与状态灯、追踪信标。
// 三站主体建筑（M01 计程棚、M02 泵站、M03 北杆/配电柜/车棚）与通用现场站使用 Blender 建模的 GLB 资产
// （assets/world/*.glb，由 blender/world_props/build.py 生成），本模块负责实例摆放、交互节点驱动、
// 画布牌面贴图与灯光/状态联动，保持“在哪停、这里是什么任务、是否已完成”的可读锚点。
import * as THREE from 'three';
import { MISSION_DATA, INITIAL_SPAWN, PICKUP_SPAWN, getNewGameStart } from './mission-data.js';
import { MISSION_STATUS } from './mission-status.js';
import { t as T } from './text.js';
import { mechanismPose } from './mechanism-pose.js';
import { instantiateWorldAsset, anchorOf, applyCanvasMap, setLampColor, adoptLampMaterial } from './world-assets.js';
import { siteRecipeFor } from './site-recipes.js';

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
let _stripeTex = null, _brakeTex = null, _panelTex = null, _gaugeTex = null, _reflectorTex = null;
const _branchTex = {};

// 追踪信标画布：左半为竖向柔边光柱（横向渐隐 × 自下而上衰减），右半为地面光环（径向渐变环）。
function beamTexture() {
  if (_beamTex) return _beamTex;
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 256;
  const g = cv.getContext('2d');
  const bw = 256;
  const hg = g.createLinearGradient(0, 0, bw, 0);
  hg.addColorStop(0.0, 'rgba(255,255,255,0)');
  hg.addColorStop(0.34, 'rgba(255,255,255,0.26)');
  hg.addColorStop(0.5, 'rgba(255,255,255,0.92)');
  hg.addColorStop(0.66, 'rgba(255,255,255,0.26)');
  hg.addColorStop(1.0, 'rgba(255,255,255,0)');
  g.fillStyle = hg; g.fillRect(0, 0, bw, 256);
  g.globalCompositeOperation = 'destination-in';
  const vg = g.createLinearGradient(0, 256, 0, 0);
  vg.addColorStop(0.0, 'rgba(255,255,255,0)');
  vg.addColorStop(0.02, 'rgba(255,255,255,1)');
  vg.addColorStop(0.16, 'rgba(255,255,255,0.66)');
  vg.addColorStop(0.48, 'rgba(255,255,255,0.26)');
  vg.addColorStop(0.82, 'rgba(255,255,255,0.08)');
  vg.addColorStop(1.0, 'rgba(255,255,255,0)');
  g.fillStyle = vg; g.fillRect(0, 0, bw, 256);
  g.globalCompositeOperation = 'source-over';
  // 右半：地面光环
  const cx = bw + 128, cy = 128;
  const rg = g.createRadialGradient(cx, cy, 0, cx, cy, 126);
  rg.addColorStop(0.0, 'rgba(255,255,255,0)');
  rg.addColorStop(0.46, 'rgba(255,255,255,0.05)');
  rg.addColorStop(0.62, 'rgba(255,255,255,0.30)');
  rg.addColorStop(0.74, 'rgba(255,255,255,0.95)');
  rg.addColorStop(0.84, 'rgba(255,255,255,0.32)');
  rg.addColorStop(1.0, 'rgba(255,255,255,0)');
  g.fillStyle = rg; g.fillRect(bw, 0, 256, 256);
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

function brakeBoardTexture() {
  if (_brakeTex) return _brakeTex;
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 96;
  const g = cv.getContext('2d');
  g.fillStyle = '#221a14'; g.fillRect(0, 0, 256, 96);
  g.fillStyle = '#e4d6b8'; g.fillRect(8, 8, 240, 80);
  g.fillStyle = '#d85b16';
  for (let i = -80; i < 320; i += 78) {
    g.beginPath();
    g.moveTo(i, 88); g.lineTo(i + 42, 88); g.lineTo(i + 92, 8); g.lineTo(i + 50, 8); g.closePath(); g.fill();
  }
  g.strokeStyle = '#2d241b'; g.lineWidth = 7; g.strokeRect(5, 5, 246, 86);
  g.fillStyle = 'rgba(50,36,24,0.24)';
  for (let i = 0; i < 28; i++) g.fillRect((i * 43) % 240 + 8, (i * 17) % 72 + 10, 10 + (i % 5) * 5, 3);
  _brakeTex = new THREE.CanvasTexture(cv);
  _brakeTex.colorSpace = THREE.SRGBColorSpace;
  return _brakeTex;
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
  g.strokeStyle = '#40372e'; g.lineWidth = 7;
  g.beginPath(); g.arc(64, 64, 46, Math.PI * 0.78, Math.PI * 2.22); g.stroke();
  g.strokeStyle = '#b34a22'; g.lineWidth = 6;
  g.beginPath(); g.arc(64, 64, 46, Math.PI * 0.78, Math.PI * 1.56); g.stroke();
  g.strokeStyle = '#2f8a58'; g.lineWidth = 7;
  g.beginPath(); g.arc(64, 64, 46, Math.PI * 1.56, Math.PI * 2.22); g.stroke();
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

let _railSignTex = null, _loopBoardTex = null, _overlookDialTex = null;
function railSignTexture() {
  if (_railSignTex) return _railSignTex;
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256;
  const g = cv.getContext('2d');
  g.fillStyle = '#22352c'; g.fillRect(0, 0, 512, 256);
  const bg = g.createLinearGradient(0, 0, 0, 256);
  bg.addColorStop(0, 'rgba(255,255,255,0.08)'); bg.addColorStop(1, 'rgba(0,0,0,0.20)');
  g.fillStyle = bg; g.fillRect(0, 0, 512, 256);
  g.strokeStyle = '#e8dcc0'; g.lineWidth = 8; g.strokeRect(10, 10, 492, 236);
  g.strokeStyle = 'rgba(232,220,192,0.35)'; g.lineWidth = 2; g.strokeRect(22, 22, 468, 212);
  // 向右的大箭头（指向平原方向）
  g.fillStyle = '#ff8a3c';
  g.beginPath();
  g.moveTo(300, 112); g.lineTo(392, 112); g.lineTo(392, 82); g.lineTo(468, 132);
  g.lineTo(392, 182); g.lineTo(392, 152); g.lineTo(300, 152); g.closePath(); g.fill();
  g.fillStyle = '#f2e7cc'; g.textAlign = 'left'; g.textBaseline = 'middle';
  g.font = '800 92px "Microsoft YaHei", "PingFang SC", sans-serif';
  g.fillText('平原', 48, 118);
  g.font = '600 28px "Microsoft YaHei", "PingFang SC", sans-serif'; g.fillStyle = '#ffb070';
  g.fillText('旧道岔口 · DOGLEG', 50, 198);
  _railSignTex = new THREE.CanvasTexture(cv);
  _railSignTex.colorSpace = THREE.SRGBColorSpace;
  return _railSignTex;
}

function loopBoardTexture() {
  if (_loopBoardTex) return _loopBoardTex;
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 340;
  const g = cv.getContext('2d');
  g.fillStyle = '#20302e'; g.fillRect(0, 0, 512, 340);
  g.strokeStyle = '#eadfbe'; g.lineWidth = 10; g.strokeRect(10, 10, 492, 320);
  g.strokeStyle = 'rgba(234,223,190,0.35)'; g.lineWidth = 3; g.strokeRect(24, 24, 464, 292);
  // 带缺口的闭合环线 + 方向箭头
  g.strokeStyle = '#ff9a4c'; g.lineWidth = 20; g.lineCap = 'round';
  g.beginPath(); g.arc(256, 168, 94, -Math.PI * 0.40, Math.PI * 1.44); g.stroke();
  g.fillStyle = '#ff9a4c';
  g.beginPath(); g.moveTo(332, 96); g.lineTo(366, 146); g.lineTo(304, 138); g.closePath(); g.fill();
  g.strokeStyle = '#eadfbe'; g.lineWidth = 6;
  g.beginPath(); g.moveTo(316, 62); g.lineTo(346, 72); g.lineTo(316, 82); g.stroke();
  g.fillStyle = '#f2e7cc'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '800 78px "Microsoft YaHei", "PingFang SC", sans-serif';
  g.fillText('环线', 256, 166);
  g.font = '600 23px "Microsoft YaHei", "PingFang SC", sans-serif'; g.fillStyle = '#ffb070';
  g.fillText('GECKO LOOP', 256, 226);
  g.font = '600 21px "Microsoft YaHei", "PingFang SC", sans-serif'; g.fillStyle = '#cdbf9f';
  g.fillText('缺口通行 · 双向同环', 256, 288);
  _loopBoardTex = new THREE.CanvasTexture(cv);
  _loopBoardTex.colorSpace = THREE.SRGBColorSpace;
  return _loopBoardTex;
}

function overlookDialTexture() {
  if (_overlookDialTex) return _overlookDialTex;
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const g = cv.getContext('2d'); const cx = 128, cy = 128;
  g.fillStyle = '#e8dfc8'; g.beginPath(); g.arc(cx, cy, 125, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#2b2219'; g.lineWidth = 6; g.beginPath(); g.arc(cx, cy, 120, 0, Math.PI * 2); g.stroke();
  // 四分之一扇区 + 正北基准刻线（对齐固定在表壳上方的橙色指针）
  g.fillStyle = 'rgba(255,138,60,0.32)';
  g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, 82, -Math.PI / 2, 0); g.closePath(); g.fill();
  g.strokeStyle = '#2b2219';
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2; const major = i % 6 === 0; const mid = i % 2 === 0;
    g.lineWidth = major ? 5 : 2;
    const r0 = major ? 82 : mid ? 96 : 102;
    g.beginPath(); g.moveTo(cx + Math.sin(a) * r0, cy - Math.cos(a) * r0);
    g.lineTo(cx + Math.sin(a) * 110, cy - Math.cos(a) * 110); g.stroke();
  }
  g.strokeStyle = '#ff8a3c'; g.lineWidth = 7;
  g.beginPath(); g.moveTo(cx, cy - 36); g.lineTo(cx, cy - 110); g.stroke();
  g.fillStyle = '#2b2219'; g.font = '800 25px "Microsoft YaHei", "PingFang SC", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('北', cx, cy - 64); g.fillText('东', cx + 64, cy); g.fillText('南', cx, cy + 64); g.fillText('西', cx - 64, cy);
  g.beginPath(); g.arc(cx, cy, 9, 0, Math.PI * 2); g.fill();
  _overlookDialTex = new THREE.CanvasTexture(cv);
  _overlookDialTex.colorSpace = THREE.SRGBColorSpace;
  return _overlookDialTex;
}
const FACE_TEXTURES = { railSign: railSignTexture, loopBoard: loopBoardTexture, overlookDial: overlookDialTexture };

function branchMarkerTexture(branch) {
  if (_branchTex[branch]) return _branchTex[branch];
  const cv = document.createElement('canvas');
  cv.width = 160; cv.height = 112;
  const g = cv.getContext('2d');
  g.fillStyle = branch === 'west' ? '#e7ddc6' : '#d9e7dd'; g.fillRect(0, 0, 160, 112);
  g.strokeStyle = '#2a2118'; g.lineWidth = 7; g.strokeRect(4, 4, 152, 104);
  g.fillStyle = '#d95e18';
  const rings = branch === 'west' ? 1 : 2;
  for (let i = 0; i < rings; i++) {
    g.beginPath(); g.arc(80, 34 + i * 26, 12, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#e7ddc6'; g.beginPath(); g.arc(80, 34 + i * 26, 5.5, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#d95e18';
  }
  g.fillStyle = '#2a2118'; g.font = '700 24px sans-serif'; g.textAlign = 'center';
  g.fillText(branch === 'west' ? '西肩' : '东侧', 80, 102);
  _branchTex[branch] = new THREE.CanvasTexture(cv);
  _branchTex[branch].colorSpace = THREE.SRGBColorSpace;
  return _branchTex[branch];
}

// ---------- 通用几何辅助（出口分支牌、旗门、电缆等小件仍由程序化几何构建） ----------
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

// 连续弯管：用同一根 TubeGeometry 连接法兰、弯头与半埋管口，避免圆弧零件彼此悬空。
function pipeThrough(parent, mat, points, radius = 0.1, segments = 36) {
  const vecs = points.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const curve = new THREE.CatmullRomCurve3(vecs, false, 'catmullrom', 0.32);
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, segments, radius, 8, false), mat);
  mesh.castShadow = true; mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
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

function makeM02BranchMarkers(terrainData, route) {
  const out = {}, mats = commonMaterials();
  const step = route?.steps?.find((s) => s.id === 'm02-pump-exit');
  for (const target of step?.targets || []) {
    if (!target.branch || !target.a || !target.b) continue;
    const cx = (target.a.x + target.b.x) * 0.5, cz = (target.a.z + target.b.z) * 0.5;
    const nx = target.normal?.x || 0, nz = target.normal?.z || 1;
    // 牌面放在出口上坡侧，朝回低区；完成前折叠，只有实际走过的出口才翻面。
    const x = cx + nx * 4.5, z = cz + nz * 4.5;
    const g = new THREE.Group();
    g.name = `m02-branch-marker-${target.branch}`;
    g.position.set(x, terrainData.height(x, z) + 0.02, z);
    g.rotation.y = Math.atan2(-nx, -nz);
    cyl(g, mats.concrete, 0.24, 0.30, 0.26, 0, 0.10, 0, 0, 0, 0, 10);
    cyl(g, mats.metal, 0.045, 0.055, 1.72, 0, 0.96, 0, 0, 0, 0, 8);
    const panel = new THREE.Group();
    panel.position.set(0, 1.72, 0.03);
    panel.rotation.y = 1.15;
    const front = new THREE.MeshStandardMaterial({ map: branchMarkerTexture(target.branch), roughness: 0.62, metalness: 0.12 });
    const back = new THREE.MeshStandardMaterial({ color: 0x5e6769, roughness: 0.78, metalness: 0.25 });
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.68, 0.05),
      [mats.darkMetal, mats.darkMetal, mats.darkMetal, mats.darkMetal, front, back]);
    board.castShadow = true; panel.add(board); g.add(panel);
    out[target.branch] = { group: g, panel };
  }
  return out;
}

function makeGlow(color = 0xffcf7a, scale = 2.4) {
  const mat = new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scale, scale, 1);
  sprite.visible = false;
  sprite.renderOrder = 4;
  return sprite;
}

// ---------- 追踪信标：交叉柔边光柱 + 地面光环（单个网格、单材质，保持旧接口） ----------
let _beaconGeo = null;
function beaconGeometry() {
  if (_beaconGeo) return _beaconGeo;
  const pos = [], uv = [], idx = [];
  const quad = (a, b, c, d, u0, v0, u1, v1) => {
    const i0 = pos.length / 3;
    pos.push(...a, ...b, ...c, ...d);
    uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
  };
  const H = 68, WB = 2.1, WT = 0.72;
  // 两片正交竖直光幕（UV 落于画布左半）
  quad([-WB, 0.06, 0], [WB, 0.06, 0], [WT, H, 0], [-WT, H, 0], 0.005, 0.01, 0.495, 1.0);
  quad([0, 0.06, WB], [0, 0.06, -WB], [0, H, -WT], [0, H, WT], 0.005, 0.01, 0.495, 1.0);
  // 地面光环（UV 落于画布右半，平面映射到径向渐变环）
  const R0 = 1.5, R1 = 4.3, SEG = 56, Y = 0.16;
  for (let i = 0; i < SEG; i++) {
    const a0 = (i / SEG) * Math.PI * 2, a1 = ((i + 1) / SEG) * Math.PI * 2;
    const ca0 = Math.cos(a0), sa0 = Math.sin(a0), ca1 = Math.cos(a1), sa1 = Math.sin(a1);
    const p = (r, ca, sa) => [ca * r, Y, sa * r];
    const t = (r, ca, sa) => [0.5 + 0.5 * (ca * r / R1), 0.5 + 0.5 * (sa * r / R1)];
    const i0 = pos.length / 3;
    pos.push(...p(R0, ca0, sa0), ...p(R1, ca0, sa0), ...p(R1, ca1, sa1), ...p(R0, ca1, sa1));
    uv.push(...t(R0, ca0, sa0), ...t(R1, ca0, sa0), ...t(R1, ca1, sa1), ...t(R0, ca1, sa1));
    idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, H * 0.5, 0), Math.hypot(H * 0.5, R1) + 2);
  _beaconGeo = geo;
  return geo;
}

function makeBeacon(color) {
  const mat = new THREE.MeshBasicMaterial({
    map: beamTexture(), color, transparent: true, opacity: 0.15, depthWrite: false,
    side: THREE.DoubleSide, fog: false,
  });
  const mesh = new THREE.Mesh(beaconGeometry(), mat);
  mesh.visible = false;
  mesh.renderOrder = 3;
  mesh.frustumCulled = false;
  mesh.userData.noCollide = true;
  return mesh;
}

// ---------- 贴地色带 / 圆环（逐顶点贴合地形，用于白环出口、停车圈与路线引导） ----------
function terrainRibbonGeometry(terrainData, points, width, { closed = false, lift = 0.07 } = {}) {
  const pts = points.map((p) => ({ x: p.x, z: p.z }));
  if (closed && pts.length > 2) pts.push({ ...pts[0] });
  const positions = [], indices = [];
  const half = width / 2;
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(pts.length - 1, i + 1)];
    let tx = next.x - prev.x, tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    tx /= len; tz /= len;
    const nx = tz, nz = -tx;
    for (const s of [-1, 1]) {
      const x = pts[i].x + nx * half * s, z = pts[i].z + nz * half * s;
      positions.push(x, terrainData.height(x, z) + lift, z);
    }
    if (i > 0) {
      const a = (i - 1) * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function circlePoints(cx, cz, radius, segments = 64) {
  const out = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    out.push({ x: cx + Math.cos(a) * radius, z: cz + Math.sin(a) * radius });
  }
  return out;
}

function linePoints(ax, az, bx, bz, step = 2) {
  const len = Math.hypot(bx - ax, bz - az);
  const n = Math.max(1, Math.ceil(len / step));
  const out = [];
  for (let i = 0; i <= n; i++) out.push({ x: ax + (bx - ax) * i / n, z: az + (bz - az) * i / n });
  return out;
}

function makeTerrainRing(terrainData, cx, cz, radius, width, color, opacity = 0.55) {
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(terrainRibbonGeometry(terrainData, circlePoints(cx, cz, radius), width, { closed: true }), mat);
  mesh.renderOrder = 2;
  mesh.userData.noCollide = true;
  return mesh;
}

function makeTerrainBand(terrainData, ax, az, bx, bz, width, color, opacity = 0.75) {
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(terrainRibbonGeometry(terrainData, linePoints(ax, az, bx, bz), width), mat);
  mesh.renderOrder = 2;
  mesh.userData.noCollide = true;
  return mesh;
}

let _focusTex = null;
function focusRingTexture() {
  if (_focusTex) return _focusTex;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(255,255,255,0.95)';
  g.lineWidth = 7;
  g.beginPath(); g.arc(64, 64, 46, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 3;
  g.beginPath(); g.arc(64, 64, 30, 0, Math.PI * 2); g.stroke();
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    g.beginPath();
    g.moveTo(64 + Math.cos(a) * 38, 64 + Math.sin(a) * 38);
    g.lineTo(64 + Math.cos(a) * 58, 64 + Math.sin(a) * 58);
    g.stroke();
  }
  _focusTex = new THREE.CanvasTexture(cv);
  _focusTex.colorSpace = THREE.SRGBColorSpace;
  return _focusTex;
}

function makeFocusHalo() {
  const mat = new THREE.SpriteMaterial({ map: focusRingTexture(), color: 0xffe2a8, transparent: true, opacity: 0.55, depthWrite: false, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.4, 2.4, 1);
  sprite.renderOrder = 7;
  sprite.visible = false;
  sprite.userData.noCollide = true;
  return sprite;
}

function routeObjectivePoint(step) {
  const p = step?.objectivePoint;
  if (p && Number.isFinite(p.x) && Number.isFinite(p.z)) return { x: p.x, z: p.z };
  const t = step?.targets?.[0];
  if (!t) return null;
  if (t.kind === 'circle' && t.center) return { x: t.center.x, z: t.center.z };
  if (t.kind === 'gate' && t.a && t.b) return { x: (t.a.x + t.b.x) / 2, z: (t.a.z + t.b.z) / 2 };
  return null;
}

function makeRouteGuide() {
  const group = new THREE.Group();
  group.name = 'route-guide';
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(4.1, 4.55, 56), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.14;
  ring.renderOrder = 2;
  ring.userData.noCollide = true;
  group.add(ring);
  const beam = makeRouteGuideBeam();
  group.add(beam);
  group.visible = false;
  return { group, ring, beam };
}

function makeRouteGuideBeam() {
  const mat = new THREE.MeshBasicMaterial({
    map: beamTexture(), color: 0xffd27a, transparent: true, opacity: 0.42, depthWrite: false,
    side: THREE.DoubleSide, fog: false,
  });
  const geo = new THREE.CylinderGeometry(0.55, 1.35, 15, 12, 1, true);
  geo.translate(0, 7.5, 0);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 3;
  mesh.userData.noCollide = true;
  return mesh;
}

// ---------- M02 白桩与白环出口（与 mission-data 的判定点共用同一份坐标） ----------
function makeM02RouteMarkers(terrainData, route) {
  const group = new THREE.Group();
  group.name = 'm02-white-route-markers';
  const whiteMat = new THREE.MeshBasicMaterial({ color: 0xf5f1e4 });
  const post = (x, z, h = 1.75) => {
    const y = terrainData.height(x, z);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, h, 10), whiteMat);
    m.position.set(x, y + h / 2, z);
    m.castShadow = true;
    m.userData.noCollide = true;
    group.add(m);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), whiteMat);
    cap.position.set(x, y + h + 0.04, z); cap.userData.noCollide = true; group.add(cap);
    return m;
  };
  const stepBowl = route?.steps?.find((s) => s.id === 'm02-bowl-bottom');
  const bowlTarget = stepBowl?.targets?.find((t) => t.kind === 'circle');
  let bowlRing = null;
  if (bowlTarget?.center) {
    const { x, z } = bowlTarget.center;
    const start = getNewGameStart();
    let ax = start.x - x, az = start.z - z;
    const al = Math.hypot(ax, az) || 1; ax /= al; az /= al;
    const px = -az, pz = ax;
    post(x + px * 5.5, z + pz * 5.5, 1.6);
    post(x - px * 5.5, z - pz * 5.5, 1.6);
    bowlRing = makeTerrainRing(terrainData, x, z, bowlTarget.radius, 0.32, 0xf5f1e4, 0.6);
    group.add(bowlRing);
    const inner = makeTerrainRing(terrainData, x, z, 5.5, 0.24, 0xf5f1e4, 0.45);
    group.add(inner);
  }
  const stepExit = route?.steps?.find((s) => s.id === 'm02-pump-exit');
  const gateBands = { west: [], east: [] };
  for (const t of stepExit?.targets || []) {
    if (t.kind !== 'gate' || !t.branch || !t.a || !t.b) continue;
    const nx = t.normal?.x || 0, nz = t.normal?.z || 0;
    const bands = t.branch === 'east' ? [-0.75, 0.75] : [0];
    for (const off of bands) {
      const band = makeTerrainBand(terrainData,
        t.a.x + nx * off, t.a.z + nz * off,
        t.b.x + nx * off, t.b.z + nz * off,
        t.branch === 'east' ? 0.55 : 0.8, 0xf5f1e4, 0.72);
      group.add(band);
      gateBands[t.branch].push(band);
    }
    post(t.a.x, t.a.z, 1.9);
    post(t.b.x, t.b.z, 1.9);
  }
  return { group, bowlRing, gateBands, materials: { whiteMat } };
}

// ---------- M01 计程棚（GLB 资产 + 画布牌面与机构节点） ----------
function makeM01(inst) {
  const g = new THREE.Group();
  g.add(inst.root);
  const { materials } = inst;
  const lampMat = materials.LampGlow;
  applyCanvasMap(materials.FlipFront, wornPanelTexture(), { roughness: 0.8, metalness: 0.05 });
  applyCanvasMap(materials.FlipBack, stripeTexture(), { roughness: 0.78, metalness: 0.08 });
  const flip = inst.root.getObjectByName('FlipPanel');
  const roofFlag = inst.root.getObjectByName('RoofFlag');
  const glow = makeGlow(0xffb34d, 2.6);
  glow.position.copy(anchorOf(inst, 'Glow_0', [1.28, 2.28, 0.98]));
  g.add(glow);
  const label = makeLabel();
  label.sprite.position.copy(anchorOf(inst, 'Label', [0.1, 4.35, 0]));
  g.add(label.sprite);
  const beacon = makeBeacon(0xffcf7a); g.add(beacon);
  return { group: g, label, beacon, lampMat, glows: [glow], mechanism: { flip, roofFlag } };
}

// ---------- M02 泵站（GLB 资产 + 表盘/反光画布 + 管口沙堆） ----------
function makeM02(inst) {
  const g = new THREE.Group();
  g.add(inst.root);
  const { materials } = inst;
  const lampMat = materials.LampGlow;
  applyCanvasMap(materials.GaugeFace, gaugeTexture(), { roughness: 0.35, metalness: 0 });
  applyCanvasMap(materials.ReflectorFace, reflectorTexture(), { roughness: 0.45, metalness: 0.25 });
  const wheel = inst.root.getObjectByName('Wheel');
  const needle = inst.root.getObjectByName('GaugeNeedle');
  const reflector = inst.root.getObjectByName('Reflector');
  const glow = makeGlow(0xffb34d, 2.4);
  glow.position.copy(anchorOf(inst, 'Glow_0', [-1.75, 2.66, -0.72]));
  g.add(glow);
  const label = makeLabel();
  label.sprite.position.copy(anchorOf(inst, 'Label', [0, 4.5, 0]));
  g.add(label.sprite);
  const beacon = makeBeacon(0xffcf7a); g.add(beacon);
  return {
    group: g, label, beacon, lampMat, glows: [glow], mechanism: { wheel, needle, reflector },
    details: { pipeMeshes: 2, gaugeDepth: 0.10, reflectorThickness: 0.07 },
  };
}

// ---------- M03 北杆（GLB 杆体 + 配电柜 + 手轮/手柄/指示牌节点） ----------
function makeNorthPole(inst) {
  const g = new THREE.Group();
  g.add(inst.root);
  const { materials } = inst;
  const lampMat = materials.LampGlow;
  const glows = [];
  const glowFallbacks = [[-0.4, 10.37, 0.48], [0.9, 10.37, 0.48], [2.2, 10.37, 0.48]];
  glowFallbacks.forEach((fb, i) => {
    const gl = makeGlow(0xffe2a8, 3.4);
    gl.position.copy(anchorOf(inst, `Glow_${i}`, fb));
    g.add(gl); glows.push(gl);
  });
  const point = new THREE.PointLight(0xffe2a8, 0, 90, 2);
  point.position.copy(anchorOf(inst, 'Light', [0, 10.2, 0]));
  g.add(point);
  const label = makeLabel();
  label.sprite.position.copy(anchorOf(inst, 'Label', [0, 6.2, 0]));
  g.add(label.sprite);
  const beacon = makeBeacon(0xffcf7a); g.add(beacon);
  const wheel = inst.root.getObjectByName('Wheel');
  const leverPivot = inst.root.getObjectByName('Lever');
  const indicator = inst.root.getObjectByName('Indicator');
  const cableStart = anchorOf(inst, 'CableStart', [1.8, 2.16, -0.92]);
  return {
    group: g, label, beacon, lampMat, pointLight: point, glows,
    mechanism: { wheel, leverPivot, indicator },
    // 引上电缆起点（配电柜顶出线盒，来自 GLB 的 Anchor_CableStart）
    serviceOrigin: { x: cableStart.x, y: cableStart.y, z: cableStart.z },
  };
}

// ---------- 整车间棚（车库，GLB 资产，放在真实皮卡出场位） ----------
function makePickupCarport(inst, terrainData, spawn) {
  const g = new THREE.Group();
  g.name = 'pickup-carport';
  g.add(inst.root);
  const cx = spawn.x, cz = spawn.z;
  const centerY = terrainData.height(cx, cz);
  const corners = [[-2.35, -3.65], [2.35, -3.65], [-2.35, 3.65], [2.35, 3.65]];
  const localGround = corners.map(([x, z]) => terrainData.height(cx + x, cz + z) - centerY);
  const gMax = Math.max(...localGround), gMin = Math.min(...localGround);
  const avg = (gMax + gMin) / 2;
  g.position.set(cx, centerY + avg, cz);
  const lampMat = inst.materials.LampShelter;
  const glows = [];
  [[0, 2.88, -1.8], [0, 2.88, 1.8]].forEach((fb, i) => {
    const gl = makeGlow(0xffe2a8, 3.0);
    gl.position.copy(anchorOf(inst, `Glow_${i}`, fb));
    g.add(gl); glows.push(gl);
  });
  const light = new THREE.PointLight(0xffe2a8, 0, 38, 2);
  light.position.copy(anchorOf(inst, 'Light', [0, 2.85, 0]));
  g.add(light);
  const attach = anchorOf(inst, 'Attach', [2.35, 3.12, 3.65]);
  return {
    group: g, light, glows, lampMat,
    attach: { x: cx + attach.x, y: centerY + avg + attach.y, z: cz + attach.z },
    info: {
      centerX: cx, centerZ: cz, bayWidth: 4.7, bayLength: 7.3,
      eaveClearance: 3.05 + (gMax - avg),
      cornerGroundSpread: gMax - gMin, lampCount: 2,
    },
  };
}

// ---------- 北杆检修线：两根 GLB 支杆 + 悬垂电缆（通电后与车棚同步亮起） ----------
function makeNorthServiceLink(terrainData, start, end, shelterLampMat) {
  const g = new THREE.Group();
  g.name = 'north-service-link';
  const mats = commonMaterials();
  const glows = [];
  const supports = [{ x: start.x, y: start.y, z: start.z }];
  const total = Math.hypot(end.x - start.x, end.z - start.z) || 1;
  // 检修线沿车道右侧敷设，两根中间支杆让出车辆从车棚驶出的直线通道。
  const sideX = -(end.z - start.z) / total * 3.4, sideZ = (end.x - start.x) / total * 3.4;
  for (const t of [0.34, 0.68]) {
    const x = start.x + (end.x - start.x) * t + sideX;
    const z = start.z + (end.z - start.z) * t + sideZ;
    const gy = terrainData.height(x, z);
    const desired = start.y + (end.y - start.y) * t;
    const topY = Math.max(desired, gy + 2.65);
    const baseY = gy + 0.06;
    const h = Math.max(1.2, topY - baseY);
    const inst = instantiateWorldAsset('servicePole');
    if (inst) {
      adoptLampMaterial(inst.root, 'LampShelter', shelterLampMat);
      const top = anchorOf(inst, 'Top', [0, 2.70, 0]);
      const sy = h / Math.max(0.1, top.y); // 模型本地杆顶（绝缘子顶）高度，来自 Anchor_Top
      inst.root.position.set(x, baseY - 0.02, z);
      inst.root.scale.set(1, sy, 1);
      g.add(inst.root);
      const gAnchor = anchorOf(inst, 'Glow_0', [0.36, 2.05, 0]);
      const gl = makeGlow(0xffe2a8, 3.0);
      gl.position.set(x + gAnchor.x, baseY - 0.02 + gAnchor.y * sy, z + gAnchor.z);
      g.add(gl); glows.push(gl);
    } else {
      // 兜底：简易灯杆（模型缺失时仍保持通电灯效与电缆高度）
      cyl(g, mats.darkMetal, 0.06, 0.08, h, x, baseY + h / 2, z, 0, 0, 0, 8);
      box(g, mats.darkMetal, 0.34, 0.06, 0.06, x + 0.14, baseY + h - 0.18, z);
      const gl = makeGlow(0xffe2a8, 3.0);
      gl.position.set(x + 0.28, baseY + h - 0.26, z);
      g.add(gl); glows.push(gl);
    }
    supports.push({ x, y: topY, z });
  }
  supports.push({ x: end.x, y: end.y, z: end.z });
  const pts = [];
  for (let i = 0; i < supports.length; i++) {
    pts.push(supports[i]);
    if (i < supports.length - 1) {
      const a = supports[i], b = supports[i + 1];
      pts.push({ x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 - 0.26, z: (a.z + b.z) * 0.5 });
    }
  }
  const cableMat = new THREE.MeshStandardMaterial({ color: 0x1b1d1f, roughness: 0.78, metalness: 0.12 });
  pipeThrough(g, cableMat, pts.map((p) => [p.x, p.y, p.z]), 0.028, 44);
  return { group: g, glows, info: { poleCount: 2, cableSegments: pts.length } };
}

// ---------- 通用任务现场站（配方驱动：普通点 / 设施点 / 主题点位共用） ----------
function makeSiteProp(m, inst, recipe) {
  const g = new THREE.Group();
  g.add(inst.root);
  const lampMat = inst.materials.LampGlow;
  // 画布牌面：按配方把 SignFace / GaugeFace 等贴图贴到实例克隆出来的材质上
  for (const [matName, texId] of Object.entries(recipe.faceMaps || {})) {
    const mat = inst.materials[matName];
    const fn = FACE_TEXTURES[texId];
    if (!mat || !fn) continue;
    const gauge = matName === 'GaugeFace';
    applyCanvasMap(mat, fn(), { roughness: gauge ? 0.35 : 0.78, metalness: gauge ? 0 : 0.05 });
  }
  const glows = [];
  const glowCfg = recipe.glow || { anchors: ['Glow_0'], color: 0xffb34d, scale: 2.5 };
  (glowCfg.anchors || []).forEach((name, i) => {
    const fb = (glowCfg.fallback && glowCfg.fallback[i]) || [0, 3, 0];
    const gl = makeGlow(glowCfg.color ?? 0xffb34d, glowCfg.scale ?? 2.5);
    gl.position.copy(anchorOf(inst, name, fb));
    g.add(gl); glows.push(gl);
  });
  const labelCfg = recipe.label || { anchor: 'Label', fallback: [0, 3.98, 0] };
  const label = makeLabel();
  label.sprite.position.copy(anchorOf(inst, labelCfg.anchor || 'Label', labelCfg.fallback || [0, 3.98, 0]));
  g.add(label.sprite);
  const beacon = makeBeacon(0xffcf7a);
  beacon.position.copy(anchorOf(inst, 'Beacon', [0, 0, 0]));
  g.add(beacon);
  const mechanism = {};
  for (const [role, nodeName] of Object.entries(recipe.mechanism || {})) {
    const node = inst.root.getObjectByName(nodeName);
    if (node) mechanism[role] = node;
  }
  const segLamps = (recipe.segments || []).map((name) => inst.materials[name]).filter(Boolean);
  const built = {
    group: g, label, beacon, lampMat, glows, mechanism, segLamps,
    glowRequiresDone: !!recipe.glowRequiresDone,
    glowDoneColor: glowCfg.doneColor,
  };
  // 风袋（M05）：完成后按环境风向与风速自然摆动，无风时下垂，不指向任何任务方向
  if (mechanism.sockOpen) {
    const propYaw = Number.isFinite(m.propAnchor?.yaw) ? m.propAnchor.yaw : 0;
    built.animate = (dt, time, weather) => {
      const sock = mechanism.sockOpen;
      if (!sock.visible) return;
      const windDir = Number.isFinite(weather?.windDir) ? weather.windDir : Math.PI * 0.35;
      const wind = Number.isFinite(weather?.windSpeed) ? weather.windSpeed : 2.2;
      sock.rotation.y = windDir - Math.PI / 2 - propYaw + Math.sin(time * 0.7) * 0.16;
      const strength = Math.max(0, Math.min(1, wind / 10));
      sock.rotation.z = -0.05 - (1 - strength) * 0.95 + Math.sin(time * 2.1) * 0.06 * (0.35 + strength);
      sock.rotation.x = Math.sin(time * 3.2) * 0.07 * (0.35 + strength);
    };
  }
  return built;
}

// ---------- 模型缺失时的兜底现场牌（保证任务逻辑与测试契约仍可用） ----------
function makeFallbackProp(m) {
  const g = new THREE.Group();
  const mats = commonMaterials();
  box(g, mats.concrete, 3.6, 0.22, 3.6, 0, 0.11, 0);
  cyl(g, mats.darkMetal, 0.07, 0.09, 2.7, 0, 1.5, 0, 0, 0, 0, 8);
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x5a2a1a, roughness: 0.4 });
  box(g, lampMat, 0.26, 0.26, 0.26, 0, 2.95, 0);
  const glow = makeGlow(0xffb34d, 2.4); glow.position.set(0, 2.95, 0); g.add(glow);
  const label = makeLabel(); label.sprite.position.set(0, 3.9, 0); g.add(label.sprite);
  const beacon = makeBeacon(0xffcf7a); g.add(beacon);
  const node = (name) => { const o = new THREE.Group(); o.name = name; o.position.set(0, 1.6, 0.3); g.add(o); return o; };
  const mechanism = {};
  if (m.id === 'M01') { mechanism.flip = node('FlipPanel'); mechanism.roofFlag = node('RoofFlag'); }
  else if (m.id === 'M02') { mechanism.wheel = node('Wheel'); mechanism.needle = node('GaugeNeedle'); mechanism.reflector = node('Reflector'); }
  else if (m.id === 'M03') { mechanism.wheel = node('Wheel'); mechanism.leverPivot = node('Lever'); mechanism.indicator = node('Indicator'); }
  const built = { group: g, label, beacon, lampMat, glows: [glow], mechanism };
  if (m.id === 'M02') built.details = { pipeMeshes: 2, gaugeDepth: 0.08, reflectorThickness: 0.055 };
  if (m.id === 'M03') {
    const point = new THREE.PointLight(0xffe2a8, 0, 90, 2); point.position.set(0, 10.2, 0); g.add(point);
    built.pointLight = point;
    built.serviceOrigin = { x: 1.0, y: 1.9, z: -0.55 };
  }
  return built;
}

// M01：把第一组收油折角板前移到旗口前约 44 米，给高速越脊留下真实制动距离。
function makeBrakeBoards(terrainData, gate) {
  const root = new THREE.Group();
  root.name = 'm01-brake-boards';
  if (!gate?.a || !gate?.b) return root;
  const spawn = INITIAL_SPAWN;
  const cx = (gate.a.x + gate.b.x) * 0.5, cz = (gate.a.z + gate.b.z) * 0.5;
  const dx = cx - spawn.x, dz = cz - spawn.z, len = Math.hypot(dx, dz);
  if (!(len > 80)) return root;
  const ux = dx / len, uz = dz / len;
  const bx = cx - ux * 44, bz = cz - uz * 44;
  const sx = -uz, sz = ux;
  const mats = commonMaterials();
  for (const [side, scaleY] of [[-1, 1.02], [1, 0.88]]) {
    const x = bx + sx * side * 3.8, z = bz + sz * side * 3.8;
    const g = new THREE.Group();
    g.position.set(x, terrainData.height(x, z) + 0.02, z);
    g.rotation.y = Math.atan2(spawn.x - x, spawn.z - z);
    const inst = instantiateWorldAsset('brakeBoard', { isolate: ['BrakeFace'] });
    if (inst) {
      const face = inst.materials.BrakeFace;
      applyCanvasMap(face, brakeBoardTexture(), { roughness: 0.78, metalness: 0.08 });
      inst.root.scale.set(1, scaleY, 1);
      g.add(inst.root);
    } else {
      box(g, mats.darkMetal, 0.08, 1.4, 0.08, -0.64, 0.7, 0);
      box(g, mats.darkMetal, 0.08, 1.4, 0.08, 0.64, 0.7, 0);
      const stripe = new THREE.MeshStandardMaterial({ map: brakeBoardTexture(), roughness: 0.82, metalness: 0.05, side: THREE.DoubleSide });
      for (const k of [-1, 1]) {
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.04, 0.52), stripe);
        panel.position.set(k * 0.52, 1.46, 0.02);
        panel.rotation.y = -k * 0.24;
        panel.castShadow = true;
        g.add(panel);
      }
    }
    root.add(g);
  }
  return root;
}

// 路线门旗：按 mission-data 的 gate 端点摆旗杆（两道错位门各两根），让玩家看到的就是判定门。
function makeRouteGateFlags(terrainData, mission) {
  const root = new THREE.Group();
  root.name = `${mission.id.toLowerCase()}-route-gate-flags`;
  const gates = [];
  for (const step of mission.route?.steps || []) {
    for (const target of step.targets || []) {
      if (target.kind === 'gate' && target.a && target.b) gates.push(target);
    }
  }
  if (!gates.length) return root;
  const mats = commonMaterials();
  const flagMat = new THREE.MeshBasicMaterial({ color: 0xf4efe2, side: THREE.DoubleSide });
  const stripeMat = new THREE.MeshBasicMaterial({ color: 0xff6a24, side: THREE.DoubleSide });
  for (const gate of gates) {
    for (const end of [gate.a, gate.b]) {
      const marker = new THREE.Group();
      marker.name = `${mission.id.toLowerCase()}-route-gate-flag`;
      marker.position.set(end.x, terrainData.height(end.x, end.z) + 0.02, end.z);
      cyl(marker, mats.concrete, 0.30, 0.42, 0.30, 0, 0.15, 0, 0, 0, 0, 10);
      cyl(marker, mats.metal, 0.05, 0.075, 4.4, 0, 2.2, 0, 0, 0, 0, 8);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 0.6), flagMat);
      flag.position.set(0.65, 3.85, 0); marker.add(flag);
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.6), stripeMat);
      stripe.position.set(0.18, 3.85, 0.006); marker.add(stripe);
      root.add(marker);
    }
  }
  return root;
}

export function createWorldProps({ scene, terrainData, missions, landmarkSpots = null }) {
  const root = new THREE.Group();
  root.name = 'world-props';
  scene.add(root);
  const props = [];
  for (const m of MISSION_DATA) {
    const point = m.interaction?.point || m.position;
    if (!point) continue;
    const propAnchor = m.propAnchor || point;
    const isNorthPole = m.id === 'M03';
    let built = null;
    let recipe = null;
    if (m.id === 'M01') {
      const inst = instantiateWorldAsset('m01Shelter', { isolate: ['LampGlow', 'FlipFront', 'FlipBack'] });
      built = inst ? makeM01(inst) : makeFallbackProp(m);
    } else if (m.id === 'M02') {
      const inst = instantiateWorldAsset('m02Pump', { isolate: ['LampGlow', 'GaugeFace', 'ReflectorFace'] });
      built = inst ? makeM02(inst) : makeFallbackProp(m);
    } else if (isNorthPole) {
      const inst = instantiateWorldAsset('northPole', { isolate: ['LampGlow'] });
      built = inst ? makeNorthPole(inst) : makeFallbackProp(m);
    } else {
      recipe = siteRecipeFor(m);
      const inst = instantiateWorldAsset(recipe.asset, { isolate: recipe.isolate || ['LampGlow'] });
      built = inst ? makeSiteProp(m, inst, recipe) : makeFallbackProp(m);
    }
    const y = terrainData.height(propAnchor.x, propAnchor.z);
    let gx = propAnchor.x, gy = y + 0.04, gz = propAnchor.z, gyaw = propAnchor.yaw;
    if (recipe?.place?.landmark && landmarkSpots && landmarkSpots[recipe.place.landmark]) {
      // 贴在既有地标上（M06 观景框在奥斯本木台旁 / O03 道班房电路在房屋本位）
      const sp = landmarkSpots[recipe.place.landmark];
      const off = recipe.place.offset || [0, 0];
      const c = Math.cos(sp.yaw || 0), sn = Math.sin(sp.yaw || 0);
      gx = sp.x + off[0] * c + off[1] * sn;
      gz = sp.z - off[0] * sn + off[1] * c;
      gy = (off[0] === 0 && off[1] === 0 && Number.isFinite(sp.y)) ? sp.y : terrainData.height(gx, gz) + 0.04;
      gyaw = (sp.yaw || 0) + (recipe.place.yawOffset || 0);
    }
    built.group.position.set(gx, gy, gz);
    if (Number.isFinite(gyaw)) built.group.rotation.y = gyaw;
    if (recipe) built.recipe = recipe;
    root.add(built.group);
    if (m.id === 'M02') {
      const markers = makeM02BranchMarkers(terrainData, m.route);
      for (const marker of Object.values(markers)) root.add(marker.group);
      built.branchMarkers = markers;
    }
    if (isNorthPole) {
      // 车棚放在真实皮卡出场位上；检修灯沿电缆从配电柜逐段指向车棚。
      const carportInst = instantiateWorldAsset('carport', { isolate: ['LampShelter'] });
      if (carportInst) {
        const carport = makePickupCarport(carportInst, terrainData, PICKUP_SPAWN);
        root.add(carport.group);
        built.carport = carport.group;
        built.carportInfo = carport.info;
        built.shelterLampMat = carport.lampMat;
        built.shelterLight = carport.light;
        built.glows.push(...carport.glows);
        const so = built.serviceOrigin || { x: 1.8, y: 2.16, z: -0.92 };
        const ay = Number.isFinite(propAnchor.yaw) ? propAnchor.yaw : 0;
        const start = {
          x: propAnchor.x + so.x * Math.cos(ay) + so.z * Math.sin(ay),
          y: y + 0.04 + so.y,
          z: propAnchor.z - so.x * Math.sin(ay) + so.z * Math.cos(ay),
        };
        const link = makeNorthServiceLink(terrainData, start, carport.attach, built.shelterLampMat);
        root.add(link.group);
        built.serviceLink = link.group;
        built.serviceInfo = link.info;
        built.glows.push(...link.glows);
      }
    }
    // 交互锚点：优先指向真正会动的机构节点（阀轮/翻片/手轮），其次牌面锚点，最后模型中心上方。
    built.group.updateMatrixWorld(true);
    const mechNode = built.mechanism && (built.mechanism.wheel || built.mechanism.flip
      || built.mechanism.leverPivot || built.mechanism.reflector || built.mechanism.hinge || built.mechanism.sockOpen);
    const interactWorld = new THREE.Vector3();
    if (mechNode && typeof mechNode.getWorldPosition === 'function') mechNode.getWorldPosition(interactWorld);
    else {
      const lp = built.label?.sprite?.position || new THREE.Vector3(0, 1.6, 0);
      interactWorld.copy(lp).applyMatrix4(built.group.matrixWorld);
    }
    // 停车圈地面环 + 交互对象聚焦光环：仅在靠近/追踪时显示，告诉玩家“停哪、操作哪个部件”。
    const parkingRing = makeTerrainRing(terrainData, point.x, point.z,
      Math.max(3, (m.interaction?.radiusM || 8) - 0.5), 0.3, 0xffd27a, 0.42);
    parkingRing.visible = false;
    root.add(parkingRing);
    const focusHalo = makeFocusHalo();
    focusHalo.position.copy(interactWorld);
    root.add(focusHalo);
    let routeGuide = null;
    if (m.route) {
      routeGuide = makeRouteGuide();
      root.add(routeGuide.group);
    }
    // point 是用作地图/标签距离的锚点；北杆的 PointLight 必须另名保存，避免展开 built 时覆盖坐标。
    props.push({ mission: m, anchor: point, propAnchor, isNorthPole, ...built, interactWorld, parkingRing, focusHalo, routeGuide, key: '' });
  }

  const m02Prop = props.find((p) => p.mission.id === 'M02');
  if (m02Prop) {
    const markers = makeM02RouteMarkers(terrainData, m02Prop.mission.route);
    root.add(markers.group);
    m02Prop.m02Markers = markers;
  }

  // 站点/建筑碰撞体：按实际低处网格在设施本地坐标的占地生成定向盒，避免穿模；
  // 高处的横担/屋顶不参与，车棚只保留四根立柱碰撞，保证皮卡能停在棚内。
  const propColliders = [];
  const _cv = new THREE.Vector3();
  for (const p of props) {
    p.group.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(p.group.matrixWorld).invert();
    const groundY = terrainData.height(p.propAnchor.x, p.propAnchor.z);
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, any = false;
    p.group.traverse((o) => {
      if (!o.isMesh || o.isSprite || o.userData.noCollide || !o.geometry) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const bb = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
      if (bb.min.y > groundY + 2.2) return;
      for (const cx of [bb.min.x, bb.max.x]) for (const cz of [bb.min.z, bb.max.z]) {
        _cv.set(cx, 0, cz).applyMatrix4(inv);
        minX = Math.min(minX, _cv.x); maxX = Math.max(maxX, _cv.x);
        minZ = Math.min(minZ, _cv.z); maxZ = Math.max(maxZ, _cv.z);
        any = true;
      }
    });
    if (any && maxX - minX > 0.05 && maxZ - minZ > 0.05) {
      const cLocal = new THREE.Vector3((minX + maxX) / 2, 0, (minZ + maxZ) / 2).applyMatrix4(p.group.matrixWorld);
      propColliders.push({
        type: 'box', x: cLocal.x, z: cLocal.z,
        hx: Math.max(0.4, (maxX - minX) / 2), hz: Math.max(0.4, (maxZ - minZ) / 2),
        yaw: p.group.rotation.y, meta: { kind: 'site', id: p.mission.id },
      });
    } else {
      propColliders.push({ type: 'circle', x: p.propAnchor.x, z: p.propAnchor.z, r: 1.2, meta: { kind: 'site', id: p.mission.id } });
    }
    if (p.carportInfo) {
      const info = p.carportInfo;
      for (const [ox, oz] of [[-2.35, -3.65], [2.35, -3.65], [-2.35, 3.65], [2.35, 3.65]]) {
        propColliders.push({ type: 'circle', x: info.centerX + ox, z: info.centerZ + oz, r: 0.28, meta: { kind: 'carport-post', id: p.mission.id } });
      }
    }
    if (p.branchMarkers) {
      for (const marker of Object.values(p.branchMarkers)) {
        if (marker?.group) propColliders.push({ type: 'circle', x: marker.group.position.x, z: marker.group.position.z, r: 0.4, meta: { kind: 'branch-sign', id: p.mission.id } });
      }
    }
    if (p.m02Markers) {
      const stepExit = p.mission.route?.steps?.find((s) => s.id === 'm02-pump-exit');
      for (const t of stepExit?.targets || []) {
        if (t.kind !== 'gate') continue;
        propColliders.push({ type: 'circle', x: t.a.x, z: t.a.z, r: 0.24, meta: { kind: 'white-post', id: p.mission.id } });
        propColliders.push({ type: 'circle', x: t.b.x, z: t.b.z, r: 0.24, meta: { kind: 'white-post', id: p.mission.id } });
      }
    }
  }
  // 所有路线门旗端点都落实体细柱碰撞（门中央保持可通行）。
  for (const m of MISSION_DATA) {
    for (const step of m.route?.steps || []) for (const t of step.targets || []) {
      if (t.kind !== 'gate' || !t.a || !t.b) continue;
      propColliders.push({ type: 'circle', x: t.a.x, z: t.a.z, r: 0.28, meta: { kind: 'gate-post', id: m.id } });
      propColliders.push({ type: 'circle', x: t.b.x, z: t.b.z, r: 0.28, meta: { kind: 'gate-post', id: m.id } });
    }
  }

  // M01 真旗口：旗杆与判定门共用 mission-data 的端点，保证玩家看到的入口就是程序检查的入口。
  {
    const m01 = MISSION_DATA.find((m) => m.id === 'M01');
    const gate = m01?.route?.steps?.[0]?.targets?.find((t) => t.kind === 'gate');
    if (gate?.a && gate?.b) {
      const mats = commonMaterials();
      root.add(makeBrakeBoards(terrainData, gate));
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

  // 路线门旗：与判定门共用端点（M01 有自己的橙旗门；M02 的出口门由分支牌承担）。
  for (const m of MISSION_DATA) {
    if (!m.route || m.id === 'M01' || m.id === 'M02') continue;
    root.add(makeRouteGateFlags(terrainData, m));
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
    const pose = mechanismPose(p.mission?.id, pr);
    const mech = p.mechanism || {};
    if (mech.wheel) mech.wheel.rotation.z = (pose.wheel ?? pr) * Math.PI * 2;
    if (mech.leverPivot) mech.leverPivot.rotation.z = 0.2 + (pose.lever ?? pr) * Math.PI * 0.75;
    if (mech.flip) mech.flip.rotation.x = -(pose.flip ?? pr) * Math.PI;
    if (mech.needle) mech.needle.rotation.z = -1.1 + (pose.needle ?? pr) * 2.2;
    if (mech.reflector) mech.reflector.rotation.y = (1 - (pose.reflector ?? pr)) * Math.PI * 0.85;
    if (mech.indicator) mech.indicator.rotation.z = -0.55 + (pose.indicator ?? pr) * 1.1;
    if (mech.hinge) mech.hinge.rotation.z = -(1 - (pose.hinge ?? pr)) * Math.PI * 0.5;
    if (mech.sockOpen) mech.sockOpen.visible = pr >= 0.72;
    if (mech.sockFurled) mech.sockFurled.visible = pr < 0.72;
    if (p.segLamps && p.segLamps.length) {
      // 分段灯串：门廊 -> 左屋檐 -> 右屋檐与停车带院灯按进度依次吸合（不跟随全局夜灯）
      p.segLamps.forEach((mat, i) => {
        const on = pr >= 0.05 + i * 0.30;
        setLampColor(mat, on ? 0xfff2b8 : 0x3a2414, on ? 2.2 : 0.04);
      });
    }
    if (mech.roofFlag) {
      const rf = pose.roofFlag ?? pr;
      mech.roofFlag.scale.x = 0.15 + 0.85 * rf;
      mech.roofFlag.rotation.y = (1 - rf) * 1.1;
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
      const branchId = m.id === 'M02' ? (missions.getRouteState(m.id)?.branchId || '') : '';
      const key = `${st}:${tracked ? 1 : 0}:${branchId}`;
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
        setLampColor(p.lampMat, powered ? 0xfff2b8 : 0x4a2c14, powered ? 2.4 : 0.05);
        if (p.pointLight) p.pointLight.intensity = powered ? 80 : 0;
        if (p.shelterLampMat) setLampColor(p.shelterLampMat, powered ? 0xfff2b8 : 0x3a2414, powered ? 2.2 : 0.04);
        if (p.shelterLight) p.shelterLight.intensity = powered ? 70 : 0;
        p.beacon.material.color.setHex(powered ? 0xffe2a8 : 0xffcf7a);
        p.beacon.visible = !powered && !hidden;
        for (const gl of p.glows) { gl.visible = powered; gl.material.opacity = powered ? 0.85 : 0; }
      } else {
        setLampColor(p.lampMat, lampColor, done ? 1.1 : tracked ? 2.2 : hidden ? 0.05 : 1.5);
        p.beacon.material.color.setHex(tracked ? 0xff8a4a : 0xffcf7a);
        p.beacon.visible = !done && !hidden;
        for (const gl of p.glows) {
          if (p.glowRequiresDone && !done) { gl.visible = false; gl.material.opacity = 0; continue; }
          gl.visible = !hidden;
          gl.material.color.setHex(done ? (p.glowDoneColor ?? 0x9fe0ad) : tracked ? 0xff8a4a : 0xffb34d);
          gl.material.opacity = done ? 0.55 : tracked ? 0.72 : hidden ? 0 : 0.32;
        }
      }
      if (p.branchMarkers) {
        for (const id of ['west', 'east']) {
          const marker = p.branchMarkers[id];
          if (marker) marker.panel.rotation.y = done && branchId === id ? 0 : 1.15;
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
  function update(dt, viewPos = null, weather = null, focus = null) {
    t += dt;
    sync();
    const hasView = !!(viewPos && Number.isFinite(viewPos.x) && Number.isFinite(viewPos.z));
    const activeId = focus?.id || null;
    const activeState = focus?.state || null;
    for (const p of props) {
      if (p.animate) p.animate(dt, t, weather);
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
          const base = tracked ? 0.68 : 0.18;
          p.beacon.material.opacity = base * beaconFade * (tracked ? (0.82 + 0.18 * Math.sin(t * 2.4)) : 1);
        }
      } else {
        // 没有视角位置时（例如初始化）按任务状态给出保守值，不显示未追踪光柱。
        p.label.sprite.visible = tracked && !done;
        p.label.sprite.material.opacity = tracked && !done ? 1 : 0;
        p.beacon.visible = tracked && !done && !hidden;
      }
      // 停车圈与交互对象聚焦光环：只在追踪或当前交互目标附近显示，完成后隐藏。
      const isActive = activeId === p.mission.id;
      const siteDist = hasView && p.anchor ? Math.hypot(viewPos.x - p.anchor.x, viewPos.z - p.anchor.z) : Infinity;
      const anchorDist = hasView && p.interactWorld ? Math.hypot(viewPos.x - p.interactWorld.x, viewPos.z - p.interactWorld.z) : Infinity;
      const showRing = hasView && !done && !hidden && (isActive || (tracked && siteDist < 46));
      if (p.parkingRing) {
        p.parkingRing.visible = showRing;
        if (showRing) {
          const ready = isActive && activeState === 'ready';
          const busy = isActive && activeState === 'inProgress';
          p.parkingRing.material.color.setHex(ready ? 0xfff1c2 : busy ? 0xffb347 : 0xffd27a);
          p.parkingRing.material.opacity = ready ? 0.78 + 0.16 * Math.sin(t * 4.2) : busy ? 0.7 : 0.36;
        }
      }
      if (p.focusHalo) {
        const showHalo = hasView && !done && !hidden && (isActive || (tracked && anchorDist < 34));
        p.focusHalo.visible = showHalo;
        if (showHalo) {
          const ready = isActive && activeState === 'ready';
          const busy = isActive && activeState === 'inProgress';
          const scale = (ready ? 2.9 : 2.25) + 0.22 * Math.sin(t * (ready ? 5.2 : 2.8));
          p.focusHalo.scale.set(scale, scale, 1);
          p.focusHalo.material.color.setHex(ready ? 0xfff6d8 : busy ? 0xffb347 : 0xffe2a8);
          p.focusHalo.material.opacity = ready ? 0.9 : busy ? 0.75 : 0.42;
        }
      }
      // 当前路线阶段引导：地面环 + 光柱指向当前步骤目标，接近后淡出。
      if (p.routeGuide) {
        const g = p.routeGuide;
        const rs = p.mission.route ? missions.getRouteState(p.mission.id) : null;
        let show = tracked && !done && rs && !rs.completed;
        let pt = null;
        if (show) {
          const step = p.mission.route.steps[rs.stepIndex];
          pt = routeObjectivePoint(step);
          if (!pt) show = false;
        }
        if (show) {
          const gy = terrainData.height(pt.x, pt.z);
          g.group.position.set(pt.x, gy + 0.05, pt.z);
          const gd = hasView ? Math.hypot(viewPos.x - pt.x, viewPos.z - pt.z) : 999;
          const fade = clamp01((gd - 9) / 24);
          g.group.visible = fade > 0.02;
          if (g.group.visible) {
            g.ring.material.opacity = (0.38 + 0.16 * Math.sin(t * 3.1)) * fade;
            g.beam.material.opacity = 0.34 * fade;
          }
        } else {
          g.group.visible = false;
        }
      }
      // M02 白桩/白环：当前路线步骤对应的出口轻微呼吸，其余保持常亮。
      if (p.m02Markers) {
        const rs = missions.getRouteState('M02');
        const activeStep = tracked && rs && !rs.completed ? rs.stepIndex : -1;
        const pulse = 0.62 + 0.22 * Math.sin(t * 3.4);
        if (p.m02Markers.bowlRing) p.m02Markers.bowlRing.material.opacity = activeStep === 0 ? pulse : 0.48;
        for (const branch of ['west', 'east']) {
          for (const band of p.m02Markers.gateBands[branch] || []) {
            band.material.opacity = activeStep === 1 ? pulse : 0.58;
          }
        }
      }
    }
  }

  function getColliders() { return propColliders; }
  function getInteractAnchor(missionId) {
    const p = props.find((x) => x.mission.id === missionId);
    return p?.interactWorld ? { x: p.interactWorld.x, y: p.interactWorld.y, z: p.interactWorld.z } : null;
  }

  return { root, props, update, sync, setProgress, clearProgress, getColliders, getInteractAnchor };
}
