// 世界建筑与设施的 Blender 模型（assets/world/*.glb）：统一预加载、实例克隆与动态材质处理。
// 模型由 blender/world_props/build.py 生成：静态结构已按材质合并为一个网格，交互机构是独立节点
// （FlipPanel / RoofFlag / Wheel / GaugeNeedle / Reflector / Lever / Indicator / Cabinet 等），
// 灯罩与牌面材质按名称暴露给任务逻辑改色或贴画布贴图。
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

import { WORLD_ASSET_FILES } from './world-asset-files.js';
export { WORLD_ASSET_FILES };

let loadPromise = null;
const templates = {};
const failed = new Set();

function prepareScene(scene) {
  scene.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m) continue;
      // 世界模型不参与车辆那套每车材质调校，只把贴图各向异性提到 4，斜看屋面/墙面更稳。
      if (m.map) m.map.anisotropy = Math.max(m.map.anisotropy || 1, 4);
    }
  });
  scene.updateMatrixWorld(true);
  return scene;
}

export function loadWorldAssets() {
  if (loadPromise) return loadPromise;
  const loader = new GLTFLoader();
  const entries = Object.entries(WORLD_ASSET_FILES);
  loadPromise = Promise.all(entries.map(async ([key, url]) => {
    try {
      const gltf = await loader.loadAsync(url);
      templates[key] = prepareScene(gltf.scene);
    } catch (e) {
      failed.add(key);
      console.warn(`[world-assets] 模型加载失败 ${key} (${url})：`, e?.message || e);
    }
  })).then(() => ({ loaded: Object.keys(templates), failed: [...failed] }));
  return loadPromise;
}

/** 是否已加载某资产（供调用方决定是否走兜底几何）。 */
export function hasWorldAsset(key) {
  return !!templates[key];
}

/**
 * 克隆一份资产实例。
 * isolate：需要按实例独立克隆的材质名（灯罩按现场状态变色、牌面各自贴画布贴图时使用）。
 * 返回 { root, materials, anchors }；anchors 是 GLB 里 Anchor_* 空节点在实例根坐标系的本地坐标
 * （Three 坐标，+X 右、+Y 上、+Z 正面），用于发光、标签、点光源、接线等，避免在 JS 里写死坐标。
 * 未加载成功时返回 null。
 */
export function instantiateWorldAsset(key, { isolate = [] } = {}) {
  const tpl = templates[key];
  if (!tpl) return null;
  const root = tpl.clone(true);
  const isolateSet = new Set(isolate);
  const cloned = new Map();
  const materials = {};
  const anchors = {};
  root.traverse((o) => {
    if (!o.isMesh) return;
    const src = Array.isArray(o.material) ? o.material : [o.material];
    const out = src.map((m) => {
      if (!m) return m;
      if (m.name && !materials[m.name]) materials[m.name] = m;
      if (isolateSet.has(m.name)) {
        if (!cloned.has(m.name)) {
          const c = m.clone();
          c.name = m.name;
          cloned.set(m.name, c);
        }
        const cm = cloned.get(m.name);
        materials[m.name] = cm;
        return cm;
      }
      return m;
    });
    o.material = Array.isArray(o.material) ? out : out[0];
  });
  // 收集锚点：换算到实例根坐标系，保证节点挂在父级下也能取到正确位置
  root.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  root.traverse((o) => {
    if (o.name && o.name.startsWith('Anchor_')) {
      const v = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).applyMatrix4(invRoot);
      anchors[o.name.slice(7)] = v;
    }
  });
  return { root, materials, anchors };
}

/** 读取资产锚点：优先用 GLB 的 Anchor_<name>，缺失时退回 JS 里的保守常量（Three 本地坐标）。 */
export function anchorOf(inst, name, fallback = [0, 0, 0]) {
  const a = inst?.anchors?.[name];
  if (a) return a.clone();
  return new THREE.Vector3(fallback[0] || 0, fallback[1] || 0, fallback[2] || 0);
}

/** 把画布贴图贴到牌面/表盘材质上（覆盖原有做旧底色，保留 PBR 金属度/粗糙度可调）。 */
export function applyCanvasMap(mat, tex, { roughness, metalness } = {}) {
  if (!mat) return;
  // glTF 的 UV 已在 Blender 导出时翻转过 V；运行时贴 CanvasTexture 需要关闭 flipY 才与模型 UV 对齐
  if (tex.flipY !== false) { tex.flipY = false; tex.needsUpdate = true; }
  mat.map = tex;
  mat.color.setHex(0xffffff);
  if (Number.isFinite(roughness)) mat.roughness = roughness;
  if (Number.isFinite(metalness)) mat.metalness = metalness;
  if (mat.emissive) mat.emissive.setHex(0x000000);
  mat.needsUpdate = true;
}

/** 设置灯具材质颜色与自发光：glow=0 表示熄灭，数值越大越亮（供 bloom 拾取）。 */
export function setLampColor(mat, hex, glow = 0) {
  if (!mat) return;
  mat.color.setHex(hex);
  if (mat.emissive) {
    mat.emissive.setHex(hex);
    mat.emissiveIntensity = glow;
  }
}

/** 把一个节点的灯罩材质替换为共享材质（北杆车棚与检修线共用同一盏“通电”灯罩）。 */
export function adoptLampMaterial(root, materialName, target) {
  if (!root || !target) return;
  root.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const mapped = mats.map((m) => (m && m.name === materialName ? target : m));
    if (Array.isArray(o.material)) o.material = mapped;
    else o.material = mapped[0];
  });
}

/** 克隆并替换指定名称的材质，返回新材质数组（用于同一资产有多个实例且各自贴图/变色）。 */
export function isolateNamedMaterials(root, names) {
  const set = new Set(names);
  const out = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const mapped = mats.map((m) => {
      if (m && set.has(m.name)) {
        const c = m.clone();
        c.name = m.name;
        out.push(c);
        return c;
      }
      return m;
    });
    o.material = Array.isArray(o.material) ? mapped : mapped[0];
  });
  return out;
}

/**
 * 用已加载的资产模板生成 InstancedMesh 集合（植被/岩石等高频散布件）。
 * items: Array<THREE.Matrix4 | { matrix: THREE.Matrix4, color?: [r,g,b] }>
 * 返回 THREE.Group（模板的每个 primitive 各建一个 InstancedMesh，共享实例矩阵与逐实例颜色）。
 */
export function createInstancedAsset(key, items, { name = `instanced:${key}`, castShadow = true, receiveShadow = true } = {}) {
  const tpl = templates[key];
  if (!tpl || !items || !items.length) return null;
  const entries = items.map((it) => (it && it.isMatrix4 ? { matrix: it } : it));
  const count = entries.length;
  const group = new THREE.Group();
  group.name = name;
  tpl.updateMatrixWorld(true);
  const mul = new THREE.Matrix4();
  const col = new THREE.Color();
  let meshes = 0;
  tpl.traverse((o) => {
    if (!o.isMesh) return;
    const material = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!material) return;
    const mesh = new THREE.InstancedMesh(o.geometry, material, count);
    mesh.name = `${name}:${o.name || 'mesh'}`;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    let hasColor = false;
    for (let i = 0; i < count; i++) {
      mul.multiplyMatrices(entries[i].matrix, o.matrixWorld);
      mesh.setMatrixAt(i, mul);
      const c = entries[i].color;
      if (c) { col.setRGB(c[0], c[1], c[2]); mesh.setColorAt(i, col); hasColor = true; }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (hasColor && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.computeBoundingBox();
    group.add(mesh);
    meshes++;
  });
  return meshes ? group : null;
}

/** 供界面状态判断的加载统计（调试/测试用）。 */
export function worldAssetStats() {
  return { loaded: Object.keys(templates), failed: [...failed] };
}

export { THREE };
