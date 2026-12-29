// 世界现场物件：北杆、任务现场路牌与状态灯、追踪信标。
// 这是任务在世界里的可读锚点：玩家在接近现场时必须能看见“在哪停、这里是什么任务、是否已完成”。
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

function makeNorthPole() {
  const g = new THREE.Group();
  const concrete = new THREE.MeshStandardMaterial({ color: 0x6f6a60, roughness: 0.95, metalness: 0.02 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x5d6468, roughness: 0.55, metalness: 0.65 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x3d4244, roughness: 0.6, metalness: 0.55 });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0x4a2c14 });
  const box = (w, h, d, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
    g.add(m); return m;
  };
  // 混凝土基座
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.9, 0.4, 20), concrete);
  pad.position.y = 0.2; pad.castShadow = true; pad.receiveShadow = true; g.add(pad);
  // 主杆与横担
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 11, 12), metal);
  pole.position.y = 5.7; pole.castShadow = true; g.add(pole);
  box(3.6, 0.16, 0.16, metal, 0, 10.7, 0);
  box(2.4, 0.12, 0.12, metal, 0, 9.5, 0);
  // 三个灯头
  const lampPositions = [[-1.4, 10.95], [0, 10.95], [1.4, 10.95]];
  const glows = [];
  for (const [x, y] of lampPositions) {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), lampMat);
    bulb.position.set(x, y, 0); g.add(bulb);
    const glow = makeGlow(0xffe2a8, 3.4);
    glow.position.set(x, y, 0); g.add(glow); glows.push(glow);
  }
  // 变压器、配电箱与阀门轮
  box(1.8, 2.0, 1.3, darkMetal, 1.8, 1.4, 0.2);
  box(0.9, 1.25, 0.55, metal, -1.5, 0.95, 0.5);
  for (let i = 0; i < 4; i++) box(0.08, 1.5, 0.9, metal, 0.78 + i * 0.17, 1.4, 0.2);
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.05, 8, 18), metal);
  wheel.position.set(-1.5, 1.15, 0.83); g.add(wheel);
  const leverPivot = new THREE.Group();
  leverPivot.position.set(-1.5, 1.15, 0.86);
  const lever = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.5, 0.07), metal);
  lever.position.set(0.18, 0.18, 0); lever.castShadow = true;
  leverPivot.add(lever); leverPivot.rotation.z = 0.2; g.add(leverPivot);
  // 顶部点光只在通电后开启
  const point = new THREE.PointLight(0xffe2a8, 0, 90, 2);
  point.position.set(0, 10.2, 0); g.add(point);
  const label = makeLabel();
  label.sprite.position.set(0, 6.3, 0);
  g.add(label.sprite);
  const beacon = makeBeacon(0xffcf7a);
  g.add(beacon);
  // 灯杆上的一圈反光条，帮助在白天辨认
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xe06a1c, roughness: 0.6, metalness: 0.2 });
  for (const y of [2.4, 4.4, 6.4]) {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.18, 12), stripeMat);
    ring.position.y = y; g.add(ring);
  }
  return { group: g, label, beacon, lampMat, point, glows, mechanism: { wheel, leverPivot } };
}

function makeSiteProp(m) {
  const g = new THREE.Group();
  const concrete = new THREE.MeshStandardMaterial({ color: 0x777065, roughness: 0.95, metalness: 0.02 });
  const postMat = new THREE.MeshStandardMaterial({ color: 0x6a5a46, roughness: 0.82, metalness: 0.25 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x3d3f40, roughness: 0.7, metalness: 0.4 });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0x5a2a1a });
  const base = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.22, 3.6), concrete);
  base.position.y = 0.11; base.receiveShadow = true; g.add(base);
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
  if (m.id === 'M02') {
    // 碗地抽水/机械装置：小泵体与阀门
    const pump = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.8, 0.7), darkMat);
    pump.position.set(1.1, 0.65, 0.1); pump.castShadow = true; g.add(pump);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.05, 8, 16), postMat);
    wheel.position.set(1.1, 1.1, 0.48); g.add(wheel);
    const gauge = new THREE.Mesh(new THREE.CircleGeometry(0.17, 18), new THREE.MeshBasicMaterial({ color: 0xd9c2a0, side: THREE.DoubleSide }));
    gauge.position.set(1.1, 1.5, 0.49); g.add(gauge);
    const needle = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.14, 0.015), new THREE.MeshBasicMaterial({ color: 0xff7a3c }));
    needle.geometry.translate(0, 0.07, 0); needle.position.set(1.1, 1.5, 0.51); needle.rotation.z = -1.1; g.add(needle);
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.6, 8), darkMat);
    pipe.rotation.z = Math.PI / 2; pipe.position.set(1.8, 0.45, 0); g.add(pipe);
    mechanism = { wheel, needle };
  } else if (kind === 'facility') {
    // 设施点：工具柜 + 短桅杆
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.35, 0.7), darkMat);
    cab.position.set(-1.1, 0.85, 0.1); cab.castShadow = true; g.add(cab);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 5.2, 6), postMat);
    mast.position.set(-1.1, 2.85, 0.1); g.add(mast);
  } else {
    // 普通站点：两面小旗，形成可辨认的剪影
    for (const side of [-1, 1]) {
      const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 3.4, 6), postMat);
      flagPole.position.set(side * 1.15, 1.8, 0); g.add(flagPole);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.34), new THREE.MeshBasicMaterial({ color: 0xd96b1e, side: THREE.DoubleSide }));
      flag.position.set(side * 1.15 + 0.33, 3.25, 0); g.add(flag);
    }
    if (m.id === 'M01') {
      // 试跑翻片箱：停车推进时翻片落下，完成后面板转平。
      const cabinet = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.72, 0.4), darkMat);
      cabinet.position.set(-1.3, 0.58, 0.18); cabinet.castShadow = true; g.add(cabinet);
      const flip = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.52), new THREE.MeshStandardMaterial({ color: 0xd96b1e, roughness: 0.72, metalness: 0.12, side: THREE.DoubleSide }));
      flip.position.set(-1.3, 1.14, 0.42); g.add(flip);
      mechanism = { flip };
    }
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
    const built = isNorthPole ? makeNorthPole() : makeSiteProp(m);
    const y = terrainData.height(point.x, point.z);
    built.group.position.set(point.x, y + 0.04, point.z);
    root.add(built.group);
    props.push({ mission: m, point, isNorthPole, ...built, key: '' });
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
    if (mech.flip) mech.flip.rotation.x = -pr * Math.PI * 0.5;
    if (mech.needle) mech.needle.rotation.z = -1.1 + pr * 2.2;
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
        p.point.intensity = powered ? 80 : 0;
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
  function update(dt) {
    t += dt;
    sync();
    for (const p of props) {
      if (!p.beacon.visible) continue;
      const base = p.tracked ? 0.2 : 0.07;
      p.beacon.material.opacity = base * (p.tracked ? (0.82 + 0.18 * Math.sin(t * 2.4)) : 1);
    }
  }

  return { root, props, update, sync, setProgress, clearProgress };
}
