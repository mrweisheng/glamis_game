// 环境植被与岩石散布：使用第三方 CC0 扫描资产（Poly Haven：namaqualand boulders/shrubs 等）
// 的 InstancedMesh 实例化，替代原低模合并网格。所有 GLB 经 blender/third_party/process.py
// 归一化（岩石 max=1m、植物 height=1m）并压缩到 450~2600 三角面 / 512px 贴图。
// 位置分布沿用原版思路（地标周围、旧路基两侧、砾石/冲沟带成簇，开阔沙丘留白），
// 并在每个任务点外围补少量植被与石块，避免现场像孤岛。
import * as THREE from 'three';
import { PLACES, placeXZ } from './places.js';
import { MISSION_DATA } from './mission-data.js';
import { SURFACE_ZONES, createWorldSurfaceMap } from './world-zones.js';
import { createInstancedAsset, hasWorldAsset } from './world-assets.js';

const BUSH_KEYS = ['natureBushA', 'natureBushB', 'natureBushDryA', 'natureBushFlowerA'];
const TREE_KEYS = ['natureTreeQuiverA', 'natureTreeDeadA'];
const ROCK_KEYS = ['natureRockA', 'natureRockB', 'natureRockC', 'natureRockD'];
const SMALL_ROCK_KEYS = ['natureRockSmallA', 'natureRockClusterA'];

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

export function createNatureScatter({ root, terrainData, spawn }) {
  if (!hasWorldAsset('natureRockA') || !hasWorldAsset('natureBushA')) return false;
  const surf = createWorldSurfaceMap();
  const missionPts = MISSION_DATA.map((m) => m.interaction?.point || m.position).filter(Boolean);
  const nearMission = (x, z, r = 18) => missionPts.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < r * r);
  const inMain = (x, z) => x > -1600 && x < 3400 && z > -4300 && z < 1900;
  const slopeAt = (x, z) => {
    const e = 3;
    const dx = (terrainData.height(x + e, z) - terrainData.height(x - e, z)) / (2 * e);
    const dz = (terrainData.height(x, z + e) - terrainData.height(x, z - e)) / (2 * e);
    return Math.hypot(dx, dz);
  };
  const UP = new THREE.Vector3(0, 1, 0);
  const tmpM = new THREE.Matrix4();
  const tmpQ = new THREE.Quaternion();
  const tmpS = new THREE.Vector3();
  const tmpP = new THREE.Vector3();
  const tiltQ = new THREE.Quaternion();
  const tint = (rnd, base, spread) => {
    const t = 1 + (rnd() - 0.5) * spread;
    const w = (rnd() - 0.5) * spread * 0.5;
    return [
      Math.max(0.05, Math.min(2.0, base[0] * t + w)),
      Math.max(0.05, Math.min(2.0, base[1] * t)),
      Math.max(0.05, Math.min(2.0, base[2] * t - w)),
    ];
  };

  // ---------- 灌木 / 干枝 / 小花草 / 沙漠树 ----------
  const BUSH_CAP = 620;
  const bushItems = [];
  const colliders = [];
  const rand = rng(20261230);
  const addBushAt = (x, z, scale, force = false) => {
    if (bushItems.length >= BUSH_CAP) return false;
    if (!inMain(x, z) || slopeAt(x, z) > (force ? 0.32 : 0.22)) return false;
    const su = surf.query(x, z);
    if (su.type === 'bare_rock') return false;
    if (nearMission(x, z, 14) || Math.hypot(x - spawn.x, z - spawn.z) < 28) return false;
    const roll = rand();
    let key, s;
    if (force && roll < 0.075) {
      key = TREE_KEYS[Math.floor(rand() * TREE_KEYS.length)];
      s = 2.4 + rand() * 2.4; // height 归一化：树高 2.4~4.8m
    } else if (roll < 0.13) {
      key = 'natureBushDryA';
      s = 0.5 + rand() * 0.65;
    } else if (roll < 0.24) {
      key = 'natureBushFlowerA';
      s = 0.3 + rand() * 0.45;
    } else {
      key = BUSH_KEYS[roll < 0.82 ? 0 : 1];
      s = (0.55 + scale * 0.85) * (0.78 + rand() * 0.42);
    }
    tmpM.compose(
      tmpP.set(x, terrainData.height(x, z) - 0.03, z),
      tmpQ.setFromAxisAngle(UP, rand() * 6.28),
      tmpS.set(s, s * (0.86 + rand() * 0.32), s),
    );
    // 游戏 ACES 曝光下扫描植被偏暗，逐实例颜色把叶片/枝干整体提亮（dry 枝干略低）
    const base = key === 'natureBushDryA' ? [1.52, 1.44, 1.22] : [1.74, 1.62, 1.34];
    bushItems.push({ key, matrix: tmpM.clone(), color: tint(rand, base, 0.2) });
    // 树干实体碰撞（灌木可碾过，不阻挡驾驶）
    if (TREE_KEYS.includes(key)) colliders.push({ type: 'circle', x, z, r: Math.max(0.35, s * 0.11), meta: { kind: 'tree' } });
    return true;
  };
  const clusterBush = (cx, cz, n, rad, force = false) => {
    for (let i = 0; i < n && bushItems.length < BUSH_CAP; i++) {
      const a = rand() * Math.PI * 2, rr = Math.sqrt(rand()) * rad;
      addBushAt(cx + Math.cos(a) * rr, cz + Math.sin(a) * rr, 0.55 + rand() * 0.9, force);
    }
  };
  // 每个真实地标周围保证有植被带
  for (const pl of PLACES) {
    if (pl.id === 'start') continue;
    const c = placeXZ(pl, terrainData.meta);
    for (let k = 0; k < 5; k++) {
      const a = rand() * Math.PI * 2, r = 35 + rand() * 185;
      clusterBush(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r, 3 + Math.floor(rand() * 4), 22, true);
    }
  }
  // 任务点外围少量植被（留出停车与装置空间）
  for (const m of MISSION_DATA) {
    const pt = m.propAnchor || m.interaction?.point || m.position;
    if (!pt) continue;
    for (let k = 0; k < 4; k++) {
      const a = rand() * Math.PI * 2, r = 15 + rand() * 20;
      addBushAt(pt.x + Math.cos(a) * r, pt.z + Math.sin(a) * r, 0.5 + rand() * 0.7, false);
    }
  }
  // 旧路基两侧与冲沟/砾石带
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
          clusterBush(x + (b.z - a.z) / len * off + (rand() - 0.5) * 25, z - (b.x - a.x) / len * off + (rand() - 0.5) * 25, 3 + Math.floor(rand() * 4), 16, true);
        }
      }
    }
    for (const zona of SURFACE_ZONES) {
      if (zona.shape === 'circle' && (zona.type === 'gravel' || zona.type === 'wash_hardpan')) {
        for (let k = 0; k < 8; k++) {
          const a = rand() * Math.PI * 2, r = rand() * zona.r * 0.9;
          clusterBush(zona.x + Math.cos(a) * r, zona.z + Math.sin(a) * r, 4 + Math.floor(rand() * 5), 26, true);
        }
      }
      if (zona.shape === 'corridor' && zona.id === 'wash-hardpan') {
        for (let i = 1; i < zona.points.length; i++) {
          const a = zona.points[i - 1], b = zona.points[i];
          for (let k = 0; k < 4; k++) {
            const t = (k + 0.4) / 4;
            clusterBush(a.x + (b.x - a.x) * t + (rand() - 0.5) * 70, a.z + (b.z - a.z) * t + (rand() - 0.5) * 70, 3 + Math.floor(rand() * 4), 18, true);
          }
        }
      }
    }
  }
  // 大范围成簇分布，开阔纯沙丘保持留白
  for (let c = 0; c < 1500 && bushItems.length < BUSH_CAP; c++) {
    const cx = -1500 + rand() * 4800, cz = -4200 + rand() * 6000;
    if (!inMain(cx, cz) || slopeAt(cx, cz) > 0.2) continue;
    const su = surf.query(cx, cz);
    if (su.type === 'bare_rock' || su.type === 'compacted_road') continue;
    const wet = su.type === 'gravel' || su.type === 'wash_hardpan';
    if (!wet && rand() > 0.45) continue;
    clusterBush(cx, cz, wet ? 6 + Math.floor(rand() * 7) : 3 + Math.floor(rand() * 5), wet ? 20 + rand() * 25 : 16 + rand() * 24);
  }

  // ---------- 岩石：裸岩坡与砾石/冲沟带成簇 ----------
  const ROCK_CAP = 340;
  const rockItems = [];
  const randR = rng(1982);
  const addRockAt = (x, z, zoneType) => {
    if (rockItems.length >= ROCK_CAP) return;
    if (!inMain(x, z)) return;
    const rocky = zoneType === 'bare_rock';
    const roll = randR();
    let key;
    if (rocky) {
      key = roll < 0.62 ? ROCK_KEYS[Math.floor(randR() * ROCK_KEYS.length)] : SMALL_ROCK_KEYS[Math.floor(randR() * SMALL_ROCK_KEYS.length)];
    } else if (roll < 0.35) {
      key = ROCK_KEYS[Math.floor(randR() * ROCK_KEYS.length)];
    } else {
      key = SMALL_ROCK_KEYS[Math.floor(randR() * SMALL_ROCK_KEYS.length)];
    }
    const sc = rocky ? (0.55 + randR() * 1.9) : (0.22 + randR() * 0.62);
    const y = terrainData.height(x, z) - sc * 0.05;
    tiltQ.setFromEuler(new THREE.Euler((randR() - 0.5) * 0.3, randR() * 6.28, (randR() - 0.5) * 0.3));
    tmpM.compose(
      tmpP.set(x, y, z),
      tmpQ.copy(tiltQ).multiply(new THREE.Quaternion().setFromAxisAngle(UP, randR() * 6.28)),
      tmpS.set(sc * (0.85 + randR() * 0.35), sc * (0.7 + randR() * 0.5), sc * (0.85 + randR() * 0.35)),
    );
    rockItems.push({ key, matrix: tmpM.clone(), color: tint(randR, [1.08, 1.02, 0.94], 0.16) });
    if (sc > 0.42) colliders.push({ type: 'circle', x, z, r: sc * 0.62, meta: { kind: 'rock' } });
  };
  const rockCluster = (cx, cz, n, rad, zoneType) => {
    for (let i = 0; i < n && rockItems.length < ROCK_CAP; i++) {
      const a = randR() * Math.PI * 2, rr = Math.sqrt(randR()) * rad;
      const x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
      if (nearMission(x, z, 14) || Math.hypot(x - spawn.x, z - spawn.z) < 22) continue;
      addRockAt(x, z, zoneType);
    }
  };
  // 任务点外围散石（10~26m，避开停车圈）
  for (const m of MISSION_DATA) {
    const pt = m.propAnchor || m.interaction?.point || m.position;
    if (!pt) continue;
    for (let k = 0; k < 5; k++) {
      const a = randR() * Math.PI * 2, r = 11 + randR() * 16;
      addRockAt(pt.x + Math.cos(a) * r, pt.z + Math.sin(a) * r, 'gravel');
    }
  }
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
  for (let c = 0; c < 1800 && rockItems.length < ROCK_CAP - 40; c++) {
    const cx = -1500 + randR() * 4800, cz = -4200 + randR() * 6000;
    if (!inMain(cx, cz)) continue;
    const su = surf.query(cx, cz);
    const pZone = su.type === 'bare_rock' ? 0.9 : su.type === 'gravel' ? 0.55 : su.type === 'wash_hardpan' ? 0.3 : 0.1;
    if (randR() > pZone) continue;
    rockCluster(cx, cz, 2 + Math.floor(randR() * 4), 12 + randR() * 30, su.type);
  }

  // ---------- 构建 InstancedMesh 分组 ----------
  let added = 0;
  const bushGroup = new THREE.Group();
  bushGroup.name = 'desert-bushes';
  for (const key of [...BUSH_KEYS, ...TREE_KEYS]) {
    const items = bushItems.filter((b) => b.key === key);
    if (!items.length) continue;
    const inst = createInstancedAsset(key, items, { name: `bush:${key}`, castShadow: true, receiveShadow: true });
    if (inst) { bushGroup.add(inst); added++; }
  }
  if (!bushGroup.children.length) return { ok: false, colliders: [] };
  root.add(bushGroup);
  const rockGroup = new THREE.Group();
  rockGroup.name = 'desert-rocks';
  for (const key of [...ROCK_KEYS, ...SMALL_ROCK_KEYS]) {
    const items = rockItems.filter((r) => r.key === key);
    if (!items.length) continue;
    const inst = createInstancedAsset(key, items, { name: `rock:${key}`, castShadow: true, receiveShadow: true });
    if (inst) { rockGroup.add(inst); added++; }
  }
  if (rockGroup.children.length) root.add(rockGroup);
  return { ok: added > 0, colliders };
}
