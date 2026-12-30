// 世界资产契约检查（纯 Node，不依赖浏览器与 three）：
// 校验 assets/world/ 下的 GLB、manifest.json、节点/材质/锚点命名、预算与 UV。
// 运行：npm run assets:check（也可被 tests/world-assets.test.js 直接调用）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const WORLD_DIR = path.join(ROOT, 'assets', 'world');
export const MANIFEST_PATH = path.join(WORLD_DIR, 'manifest.json');

// 每个资产必须满足的运行时契约（新增资产时先在这里登记）。budgetTris 同时写在 manifest 的 meta 里。
export const CONTRACT = {
  m01_shelter: {
    movable: ['FlipPanel', 'RoofFlag'],
    dynamic: ['LampGlow', 'FlipFront', 'FlipBack'],
    anchors: ['Beacon', 'Glow_0', 'Label'],
  },
  m02_pump: {
    movable: ['Wheel', 'GaugeNeedle', 'Reflector'],
    dynamic: ['LampGlow', 'GaugeFace', 'ReflectorFace'],
    anchors: ['Beacon', 'Glow_0', 'Label'],
  },
  north_pole: {
    movable: ['Wheel', 'Lever', 'Indicator'],
    dynamic: ['LampGlow'],
    anchors: ['Beacon', 'Glow_0', 'Glow_1', 'Glow_2', 'Label', 'Light', 'CableStart'],
  },
  pickup_carport: {
    movable: [],
    dynamic: ['LampShelter'],
    anchors: ['Glow_0', 'Glow_1', 'Light', 'Attach'],
  },
  service_pole: {
    movable: [],
    dynamic: ['LampShelter'],
    anchors: ['Top', 'Glow_0'],
  },
  site_normal: {
    movable: [],
    dynamic: ['LampGlow'],
    anchors: ['Beacon', 'Glow_0', 'Label'],
  },
  site_facility: {
    movable: [],
    dynamic: ['LampGlow'],
    anchors: ['Beacon', 'Glow_0', 'Label'],
  },
  brake_board: {
    movable: [],
    dynamic: ['BrakeFace'],
    anchors: [],
  },
  glamis_cabin: {
    movable: [],
    dynamic: [],
    anchors: ['Label'],
  },
  comp_arch: {
    movable: [],
    dynamic: ['BannerFace'],
    anchors: ['Label'],
  },
  // ---- 十个主题站点（审核报告 §6.3）----
  rail_sign_board: {
    movable: ['SignBoard', 'LockLever'],
    dynamic: ['LampGlow', 'SignFace'],
    anchors: ['Beacon', 'Glow_0', 'Label'],
  },
  wind_sock_mast: {
    movable: ['Wheel', 'SockOpen', 'SockFurled'],
    dynamic: ['LampGlow'],
    anchors: ['Beacon', 'Glow_0', 'Label'],
  },
  overlook_frame: {
    movable: ['Dial'],
    dynamic: ['LampGlow', 'GaugeFace'],
    anchors: ['Beacon', 'Glow_0', 'Label'],
  },
  old_mile_marker: {
    movable: [],
    dynamic: ['CatEye', 'LampGlow'],
    anchors: ['Beacon', 'Glow_0', 'Label'],
  },
  gauge_staff: {
    movable: ['StaffTop', 'Latch'],
    dynamic: ['LampGlow'],
    anchors: ['Beacon', 'Glow_0', 'Label'],
  },
  cabin_power_kit: {
    movable: ['Lever'],
    dynamic: ['LampSegA', 'LampSegB', 'LampSegC'],
    anchors: ['Beacon', 'Glow_0', 'Glow_1', 'Glow_2', 'Label'],
  },
  loop_board: {
    movable: ['LoopBoard', 'Pin'],
    dynamic: ['LampGlow', 'SignFace'],
    anchors: ['Beacon', 'Glow_0', 'Label'],
  },
  twin_rock: {
    movable: [],
    dynamic: [],
    anchors: ['Beacon', 'Label'],
  },
  gap_paddle: {
    movable: ['Paddle'],
    dynamic: ['CatEye', 'LampGlow'],
    anchors: ['Beacon', 'Glow_0', 'Label'],
  },
  lookback_frame: {
    movable: [],
    dynamic: [],
    anchors: ['Beacon', 'Label'],
  },
  // ---- 营地与地标结构（landmarks.js / scenery.js 使用，可缩放复用）----
  overlook_deck: { movable: [], dynamic: [], anchors: ['Label'] },
  swing_set: { movable: [], dynamic: [], anchors: ['Label'] },
  bleachers: { movable: [], dynamic: [], anchors: ['Label'] },
  camp_canopy: { movable: [], dynamic: [], anchors: ['Label'] },
  camp_ramada: { movable: [], dynamic: [], anchors: ['Label'] },
  camper_trailer: { movable: [], dynamic: [], anchors: [] },
  // ---- 路牌、出生点方向路标与旧路基电线杆（画布牌面材质按实例隔离贴图）----
  trail_sign: { movable: [], dynamic: [], anchors: ['Label'] },
  spawn_signpost: { movable: [], dynamic: [], anchors: ['Label'] },
  utility_pole: { movable: [], dynamic: [], anchors: ['Top', 'WireL', 'WireR'] },
};

const MAX_BYTES = 3.5 * 1024 * 1024;
const MAX_MATERIALS = 24;
const DEFAULT_NAME = /^(Cube|Sphere|Cylinder|Plane|Object|Empty|BezierCurve|Circle|Cone|Torus|Icosphere)(\.\d+)?$/;

function readGlbJson(file) {
  const buf = fs.readFileSync(file);
  if (buf.length < 20 || buf.readUInt32LE(0) !== 0x46546c67) throw new Error('不是有效的 GLB 文件');
  const jsonLen = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
}

function glbTriangles(js) {
  let tris = 0;
  for (const mesh of js.meshes || []) {
    for (const p of mesh.primitives || []) {
      if (p.indices != null) tris += Math.floor(js.accessors[p.indices].count / 3);
      else if (p.attributes?.POSITION != null) tris += Math.floor(js.accessors[p.attributes.POSITION].count / 3);
    }
  }
  return tris;
}

const round3 = (v) => v.map((c) => Math.round(c * 1000) / 1000);
const sameSet = (a, b) => a.length === b.length && a.every((v) => b.includes(v));

/** 执行全部契约检查；返回 { ok, errors, warnings, rows }。 */
export function validateWorldAssets() {
  const errors = [];
  const warnings = [];
  const rows = [];
  if (!fs.existsSync(MANIFEST_PATH)) {
    return { ok: false, errors: ['缺少 assets/world/manifest.json（先运行 blender/world_props/build.py --all）'], warnings, rows };
  }
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  if (manifest.version !== 1) errors.push(`manifest.version 应为 1，实际 ${manifest.version}`);
  const listed = Object.keys(manifest.assets || {}).sort();
  const onDisk = fs.readdirSync(WORLD_DIR).filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4)).sort();
  for (const k of onDisk) if (!listed.includes(k)) errors.push(`GLB 未登记进 manifest：${k}.glb`);
  for (const k of listed) if (!onDisk.includes(k)) errors.push(`manifest 登记但缺少 GLB 文件：${k}.glb`);
  for (const k of listed) if (!CONTRACT[k] && !manifest.assets[k]?.meta?.thirdParty) errors.push(`资产 ${k} 未在 tools/world-assets-check.mjs 的 CONTRACT 登记`);
  for (const k of Object.keys(CONTRACT)) if (!listed.includes(k)) errors.push(`CONTRACT 登记的资产 ${k} 不在 manifest 中`);

  for (const key of listed) {
    const entry = manifest.assets[key];
    const file = path.join(WORLD_DIR, `${key}.glb`);
    if (!fs.existsSync(file)) continue;
    const errs = [];
    const push = (msg) => { errs.push(msg); errors.push(`${key}: ${msg}`); };
    let js;
    try { js = readGlbJson(file); } catch (e) { push(e.message); continue; }

    const bytes = fs.statSync(file).size;
    const tris = glbTriangles(js);
    const nodeNames = (js.nodes || []).map((n) => n.name || '').filter(Boolean);
    const matNames = (js.materials || []).map((m) => m.name || '');
    if (bytes !== entry.bytes) push(`字节数不一致（manifest ${entry.bytes} / 实际 ${bytes}），请重新构建`);
    if (tris !== entry.tris) push(`三角面数不一致（manifest ${entry.tris} / 实际 ${tris}），请重新构建`);
    if (!sameSet([...entry.nodes].sort(), [...new Set(nodeNames)].sort())) {
      push(`节点列表与 GLB 不一致：manifest=[${entry.nodes.join(',')}] glb=[${nodeNames.join(',')}]`);
    }
    if (!sameSet([...entry.materials].sort(), [...new Set(matNames)].sort())) {
      push(`材质列表与 GLB 不一致：manifest=[${entry.materials.join(',')}] glb=[${matNames.join(',')}]`);
    }

    // 命名规范
    for (const n of nodeNames) {
      if (DEFAULT_NAME.test(n)) push(`存在未命名的默认节点 ${n}`);
    }
    if (!nodeNames.some((n) => n.endsWith('_Static'))) push('缺少 <Asset>_Static 静态合并网格节点');
    for (const n of nodeNames) {
      if (n.startsWith('Anchor_') && entry.anchors[n.slice(7)] == null) push(`GLB 锚点 ${n} 未写入 manifest.anchors`);
    }
    // 锚点坐标一致性
    const anchorNodes = Object.fromEntries((js.nodes || []).filter((n) => n.name?.startsWith('Anchor_'))
      .map((n) => [n.name.slice(7), round3(n.translation || [0, 0, 0])]));
    for (const [name, pos] of Object.entries(entry.anchors || {})) {
      const nm = anchorNodes[name];
      if (!nm) { push(`manifest 锚点 ${name} 在 GLB 中不存在`); continue; }
      if (nm.some((c, i) => Math.abs(c - pos[i]) > 0.002)) push(`锚点 ${name} 坐标不一致：manifest ${JSON.stringify(pos)} glb ${JSON.stringify(nm)}`);
    }

    // 预算
    const meta = entry.meta || {};
    for (const field of ['theme', 'role', 'archetype', 'budgetTris']) {
      if (meta[field] == null || meta[field] === '') push(`meta.${field} 缺失`);
    }
    if (meta.budgetTris && tris > meta.budgetTris) push(`三角面 ${tris} 超出预算 ${meta.budgetTris}`);
    if (bytes > MAX_BYTES) push(`体积 ${(bytes / 1024).toFixed(0)}KB 超过上限 ${(MAX_BYTES / 1024).toFixed(0)}KB`);
    if (matNames.length > MAX_MATERIALS) push(`材质数 ${matNames.length} 超过上限 ${MAX_MATERIALS}`);

    // 动态材质与贴图 UV
    const matsByName = Object.fromEntries((js.materials || []).map((m) => [m.name, m]));
    for (const mName of entry.dynamicMaterials || []) {
      const m = matsByName[mName];
      if (!m) { push(`动态材质 ${mName} 不在 GLB 中`); continue; }
      if (mName.startsWith('Lamp')) {
        if (!m.emissiveFactor) push(`灯具材质 ${mName} 缺少 emissiveFactor`);
        const strength = m.extensions?.KHR_materials_emissive_strength?.emissiveStrength;
        if (!(strength > 1)) push(`灯具材质 ${mName} 缺少 KHR_materials_emissive_strength (>1)`);
      }
    }
    for (const mesh of js.meshes || []) {
      for (const p of mesh.primitives || []) {
        const mat = js.materials?.[p.material];
        if (mat?.pbrMetallicRoughness?.baseColorTexture != null && p.attributes?.TEXCOORD_0 == null) {
          push(`网格 ${mesh.name || '?'} 使用贴图材质 ${mat.name} 但缺少 TEXCOORD_0`);
        }
      }
    }

    // 第三方 CC0 资产的来源/许可台账
    if (meta.thirdParty) {
      const tp = meta.thirdParty;
      for (const field of ['provider', 'license', 'id', 'url']) if (!tp[field]) push(`thirdParty.${field} 缺失`);
    }
    // 运行时契约
    const c = CONTRACT[key];
    if (c) {
      for (const n of c.movable || []) if (!nodeNames.includes(n)) push(`缺少可动节点 ${n}`);
      for (const m of c.dynamic || []) if (!(entry.dynamicMaterials || []).includes(m)) push(`缺少动态材质 ${m}`);
      for (const a of c.anchors || []) if (entry.anchors?.[a] == null) push(`缺少锚点 Anchor_${a}`);
      if (!sameSet([...(entry.movable || [])].sort(), [...(c.movable || [])].sort())) {
        push(`movable 列表应与 CONTRACT 一致：[${(c.movable || []).join(',')}]`);
      }
    }
    rows.push({
      asset: key, tris, kb: Math.round(bytes / 102.4) / 10, budget: meta.budgetTris || '-',
      nodes: nodeNames.length, materials: matNames.length, anchors: Object.keys(entry.anchors || {}).length,
      archetype: meta.archetype || '-', ok: errs.length === 0,
    });
  }
  return { ok: errors.length === 0, errors, warnings, rows };
}

function main() {
  const res = validateWorldAssets();
  console.log('\n世界资产契约检查（assets/world）');
  console.table(res.rows);
  if (res.warnings.length) console.log('提示：\n' + res.warnings.map((w) => '  - ' + w).join('\n'));
  if (!res.ok) {
    console.error('WORLD ASSETS CHECK FAIL:\n' + res.errors.map((e) => '  - ' + e).join('\n'));
    process.exitCode = 1;
    return;
  }
  console.log(`WORLD ASSETS CHECK PASS：${res.rows.length} 个 GLB 全部符合契约。`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
