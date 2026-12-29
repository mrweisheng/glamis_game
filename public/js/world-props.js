// 世界现场物件：北杆、任务现场路牌与状态灯、追踪信标。
// 这是任务在世界里的可读锚点：玩家在接近现场时必须能看见“在哪停、这里是什么任务、是否已完成”。
// 首批三站（M01 计程棚、M02 泵站、M03 北杆）使用差异化程序化构图与独立可动节点；其余站点保留通用现场牌。
import * as THREE from 'three';
import { MISSION_DATA, INITIAL_SPAWN, PICKUP_SPAWN } from './mission-data.js';
import { MISSION_STATUS } from './mission-status.js';
import { t as T } from './text.js';
import { mechanismPose } from './mechanism-pose.js';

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

function wornPanelTexture() {  if (_panelTex) return _panelTex;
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
  const stripe = new THREE.MeshStandardMaterial({ map: brakeBoardTexture(), roughness: 0.82, metalness: 0.05, side: THREE.DoubleSide });
  for (const [side, h] of [[-1, 1.62], [1, 1.34]]) {
    const x = bx + sx * side * 3.8, z = bz + sz * side * 3.8;
    const g = new THREE.Group();
    g.position.set(x, terrainData.height(x, z) + 0.02, z);
    box(g, mats.darkMetal, 0.08, h, 0.08, -0.64, h / 2, 0);
    box(g, mats.darkMetal, 0.08, h, 0.08, 0.64, h / 2, 0);
    box(g, mats.metal, 2.18, 0.07, 0.07, 0, h - 0.04, 0.02);
    for (const k of [-1, 1]) {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.04, 0.52), stripe);
      panel.position.set(k * 0.52, h + 0.02, 0.02);
      panel.rotation.y = -k * 0.24;
      panel.castShadow = true;
      g.add(panel);
    }
    g.rotation.y = Math.atan2(spawn.x - x, spawn.z - z);
    root.add(g);
  }
  return root;
}

// M03：按真实皮卡出场位生成整车间棚。四根立柱各自落到地面，棚顶保持同一水平面。
function makePickupCarport(terrainData, spawn, lampMat) {
  const g = new THREE.Group();
  g.name = 'pickup-carport';
  const mats = commonMaterials();
  const cx = spawn.x, cz = spawn.z;
  const centerY = terrainData.height(cx, cz);
  g.position.set(cx, centerY, cz);
  const halfW = 2.35, halfL = 3.65;
  const corners = [[-halfW, -halfL], [halfW, -halfL], [-halfW, halfL], [halfW, halfL]];
  const localGround = corners.map(([x, z]) => terrainData.height(cx + x, cz + z) - centerY);
  const eaveY = Math.max(...localGround) + 3.15;
  const roofY = eaveY + 0.24;
  for (let i = 0; i < 4; i++) {
    const [x, z] = corners[i], gy = localGround[i];
    cyl(g, mats.concrete, 0.29, 0.34, 0.30, x, gy + 0.11, z, 0, 0, 0, 10);
    const bottom = gy + 0.18, top = eaveY + 0.05, h = top - bottom;
    box(g, mats.metal, 0.16, h, 0.16, x, (top + bottom) * 0.5, z);
  }
  for (const x of [-halfW, halfW]) box(g, mats.metal, 0.16, 0.20, 2 * halfL + 0.5, x, eaveY, 0);
  for (const z of [-halfL, halfL]) box(g, mats.metal, 2 * halfW + 0.45, 0.18, 0.16, 0, eaveY, z);
  for (const z of [-halfL, halfL]) for (const side of [-1, 1]) {
    tubeBetween(g, mats.metal, [side * halfW, eaveY - 0.95, z], [side * (halfW - 0.95), eaveY - 0.08, z], 0.035);
  }
  box(g, mats.rust, 2 * halfW + 0.95, 0.10, 2 * halfL + 0.95, 0, roofY, 0);
  for (const x of [-2.47, -1.23, 0, 1.23, 2.47]) box(g, mats.darkMetal, 0.07, 0.07, 2 * halfL + 0.8, x, roofY + 0.09, 0);
  box(g, mats.darkMetal, 0.08, 0.09, 2 * halfL + 0.8, 0, roofY + 0.11, 0);
  const glows = [];
  for (const z of [-1.8, 1.8]) {
    box(g, mats.darkMetal, 2.65, 0.12, 0.22, 0, eaveY - 0.18, z);
    box(g, lampMat, 2.45, 0.045, 0.13, 0, eaveY - 0.25, z);
    const gl = makeGlow(0xffe2a8, 3.0); gl.position.set(0, eaveY - 0.28, z); g.add(gl); glows.push(gl);
  }
  const light = new THREE.PointLight(0xffe2a8, 0, 38, 2);
  light.position.set(0, eaveY - 0.35, 0); g.add(light);
  return {
    group: g, light, glows,
    attach: { x: cx + halfW, y: centerY + eaveY, z: cz + halfL },
    info: {
      centerX: cx, centerZ: cz, bayWidth: halfW * 2, bayLength: halfL * 2,
      eaveClearance: eaveY - Math.max(...localGround),
      cornerGroundSpread: Math.max(...localGround) - Math.min(...localGround), lampCount: 2,
    },
  };
}

// 北杆配电柜到车棚的检修线：两根基杆加悬垂电缆，通电后沿路径依次提供低亮度照明。
function makeNorthServiceLink(terrainData, start, end, lampMat) {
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
    const baseY = gy + 0.06, h = Math.max(1.2, topY - baseY);
    box(g, mats.concrete, 0.28, 0.20, 0.28, x, gy + 0.08, z);
    box(g, mats.metal, 0.11, h, 0.11, x, baseY + h * 0.5, z);
    box(g, mats.darkMetal, 0.36, 0.12, 0.18, x, topY - 0.62, z);
    box(g, lampMat, 0.27, 0.045, 0.11, x, topY - 0.69, z);
    const gl = makeGlow(0xffe2a8, 3.0); gl.position.set(x, topY - 0.72, z); g.add(gl); glows.push(gl);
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
  pipeThrough(g, mats.rubber, pts.map((p) => [p.x, p.y, p.z]), 0.028, 44);
  return { group: g, glows, info: { poleCount: 2, cableSegments: pts.length } };
}

function makeFlagPole(parent, mats, x, z, height = 3.4) {  cyl(parent, mats.wood, 0.025, 0.03, height, x, height / 2 + 0.18, z, 0, 0, 0, 6);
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
  // 入口高旗和收油折角板分别由路线真门端点与提前制动位置生成，不再堆在计程棚旁。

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
  // 大指针压力表：表盘只朝停车带一面，背面为实心金属壳，避免从泵后看到镜像答案。
  const gaugeY = 2.12, gaugeZ = 0.44;
  const gaugeBack = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.08, 24), mats.darkMetal);
  gaugeBack.rotation.x = Math.PI / 2; gaugeBack.position.set(-0.15, gaugeY, gaugeZ - 0.05); g.add(gaugeBack);
  const gaugeFace = new THREE.Mesh(new THREE.CircleGeometry(0.3, 24), new THREE.MeshStandardMaterial({ map: gaugeTexture(), roughness: 0.55 }));
  gaugeFace.position.set(-0.15, gaugeY, gaugeZ); g.add(gaugeFace);
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.035, 8, 24), mats.darkMetal);
  bezel.position.set(-0.15, gaugeY, gaugeZ + 0.012); g.add(bezel);
  const needle = new THREE.Group();
  needle.position.set(-0.15, gaugeY, gaugeZ + 0.03);
  needle.rotation.z = -1.1;
  box(needle, new THREE.MeshBasicMaterial({ color: 0xff7a3c }), 0.03, 0.21, 0.018, 0, 0.105, 0);
  g.add(needle);
  cyl(g, mats.darkMetal, 0.05, 0.05, 0.7, -0.15, gaugeY - 0.52, gaugeZ - 0.08, 0, 0, 0, 8);
  // 进、出口各一根连续管路：泵壳/底座 -> 弯头 -> 支撑 -> 半埋管口，端点都落回设备或地面。
  const sandMat = new THREE.MeshStandardMaterial({ color: 0xc89556, roughness: 1, metalness: 0 });
  for (const [x, z, s] of [[-2.38, 0.44, 0.68], [2.28, 0.36, 0.62]]) {
    const mound = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), sandMat);
    mound.scale.set(s, 0.15, s * 0.78); mound.position.set(x, 0.02, z); mound.receiveShadow = true; g.add(mound);
  }
  box(g, mats.concrete, 0.52, 0.44, 0.56, -2.25, 0.22, 0.44);
  box(g, mats.concrete, 0.58, 0.34, 0.58, 2.30, 0.17, 0.32);
  pipeThrough(g, mats.rust, [[-2.46, 0.12, 0.44], [-2.44, 0.44, 0.42], [-2.15, 0.72, 0.28], [-1.52, 0.93, 0.10], [-0.25, 1.02, 0.04]], 0.095, 36);
  cyl(g, mats.darkMetal, 0.15, 0.15, 0.15, -0.25, 1.02, 0.04, 0, 0, Math.PI / 2, 12);
  pipeThrough(g, mats.darkMetal, [[1.34, 1.18, 0.0], [1.78, 1.18, 0.02], [2.16, 1.10, 0.15], [2.50, 0.82, 0.28], [2.56, 0.40, 0.34], [2.46, 0.10, 0.42], [2.04, 0.06, 0.30]], 0.11, 40);
  cyl(g, mats.darkMetal, 0.18, 0.18, 0.16, 1.40, 1.18, 0.01, 0, 0, Math.PI / 2, 12);
  cyl(g, mats.metal, 0.15, 0.15, 0.14, 2.54, 0.56, 0.32, 0.4, 0, 0.3, 12);
  // 出口反光板：有厚度的两面两材质，背面不再透出答案。
  cyl(g, mats.wood, 0.045, 0.055, 2.0, -1.75, 1.25, -0.78, 0, 0, 0, 8);
  const reflector = new THREE.Group();
  reflector.position.set(-1.75, 1.88, -0.72);
  const reflectorFront = new THREE.MeshStandardMaterial({ map: reflectorTexture(), roughness: 0.45, metalness: 0.25 });
  const reflectorBack = new THREE.MeshStandardMaterial({ color: 0x7e888b, roughness: 0.72, metalness: 0.30 });
  const panelMesh = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.64, 0.055),
    [mats.darkMetal, mats.darkMetal, mats.darkMetal, mats.darkMetal, reflectorFront, reflectorBack]);
  panelMesh.castShadow = true;
  reflector.add(panelMesh);
  reflector.rotation.y = Math.PI * 0.85;
  g.add(reflector);
  // 状态灯
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 8), lampMat);
  lamp.position.set(-1.75, 2.32, -0.78); g.add(lamp);
  const glow = makeGlow(0xffb34d, 2.2); glow.position.copy(lamp.position); g.add(glow);
  const label = makeLabel(); label.sprite.position.set(0, 4.5, 0); g.add(label.sprite);
  const beacon = makeBeacon(0xffcf7a); g.add(beacon);
  return {
    group: g, label, beacon, lampMat, glows: [glow], mechanism: { wheel, needle, reflector },
    details: { pipeMeshes: 2, gaugeDepth: 0.08, reflectorThickness: 0.055 },
  };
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
  // 整车间棚与检修电缆按真实皮卡出场位单独搭建，见 createWorldProps 中的服务区施工。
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
    group: g, label, beacon, lampMat, shelterLampMat, pointLight: point, glows,
    mechanism: { wheel, leverPivot, indicator }, serviceOrigin: { x: 1.0, y: 1.9, z: -0.55 },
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
    const propAnchor = m.propAnchor || point;
    const isNorthPole = m.id === 'M03';
    const built = isNorthPole ? makeNorthPole() : (m.id === 'M01' ? makeM01() : (m.id === 'M02' ? makeM02() : makeSiteProp(m)));
    const y = terrainData.height(propAnchor.x, propAnchor.z);
    built.group.position.set(propAnchor.x, y + 0.04, propAnchor.z);
    if (Number.isFinite(propAnchor.yaw)) built.group.rotation.y = propAnchor.yaw;
    root.add(built.group);
    if (m.id === 'M02') {
      const markers = makeM02BranchMarkers(terrainData, m.route);
      for (const marker of Object.values(markers)) root.add(marker.group);
      built.branchMarkers = markers;
    }
    if (isNorthPole) {
      // 车棚放在真实皮卡出场位上，大小按皮卡外廓留出前后与两侧余量；
      // 检修灯沿电缆从配电柜逐段指向车棚，而不是把全部零件挤在杆脚。
      const carport = makePickupCarport(terrainData, PICKUP_SPAWN, built.shelterLampMat);
      root.add(carport.group);
      built.carport = carport.group;
      built.carportInfo = carport.info;
      built.shelterLight = carport.light;
      built.glows.push(...carport.glows);
      const so = built.serviceOrigin || { x: 1.0, y: 1.9, z: -0.55 };
      const ay = Number.isFinite(propAnchor.yaw) ? propAnchor.yaw : 0;
      const start = {
        x: propAnchor.x + so.x * Math.cos(ay) + so.z * Math.sin(ay),
        y: y + so.y,
        z: propAnchor.z - so.x * Math.sin(ay) + so.z * Math.cos(ay),
      };
      const link = makeNorthServiceLink(terrainData, start, carport.attach, built.shelterLampMat);
      root.add(link.group);
      built.serviceLink = link.group;
      built.serviceInfo = link.info;
      built.glows.push(...link.glows);
    }
    // point 是用作地图/标签距离的锚点；北杆的 PointLight 必须另名保存，避免展开 built 时覆盖坐标。
    props.push({ mission: m, anchor: point, propAnchor, isNorthPole, ...built, key: '' });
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
        p.lampMat.color.setHex(powered ? 0xfff2b8 : 0x4a2c14);
        if (p.pointLight) p.pointLight.intensity = powered ? 80 : 0;
        if (p.shelterLampMat) p.shelterLampMat.color.setHex(powered ? 0xfff2b8 : 0x3a2414);
        if (p.shelterLight) p.shelterLight.intensity = powered ? 70 : 0;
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
