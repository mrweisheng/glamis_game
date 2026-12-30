"""把第三方 CC0 资产（Poly Haven glTF 1k 源文件）规范化并导出为游戏 GLB。

运行（项目根目录）：
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --python blender/third_party/process.py -- --all
  ... -- --key nature_rock_a
  ... -- --all --no-preview

处理步骤：导入 glTF -> 只保留网格并合并 -> 原点居中落地 -> 按 normalize/targetSize 归一化 ->
Decimate 到 budgetTris -> 贴图缩到 textureSize -> 合并为 <key>_Static -> C.export_glb（写 manifest +
thirdParty 元数据）-> 渲染预览 docs/previews/world/<key>.png。
原始文件位于 out-assets/raw/<id>/，不入库；assets/third_party/sources.json 登记来源、许可与预算。
"""
import argparse
import json
import os
import sys
import traceback

import bpy
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(ROOT, '..', '..'))
if os.path.join(REPO, 'blender', 'world_props') not in sys.path:
    sys.path.insert(0, os.path.join(REPO, 'blender', 'world_props'))

import common as C  # noqa: E402

SOURCES_PATH = os.path.join(REPO, 'assets', 'third_party', 'sources.json')
RAW_DIR = os.path.join(REPO, 'out-assets', 'raw')


def mesh_tris(ob):
    ob.data.calc_loop_triangles()
    return len(ob.data.loop_triangles)


def import_and_prepare(src):
    """导入 glTF，返回单个已应用变换的网格对象。"""
    key, oid = src['key'], src['id']
    gltf = os.path.join(RAW_DIR, oid, f'{oid}_1k.gltf')
    if not os.path.exists(gltf):
        raise FileNotFoundError(f'缺少源文件 {gltf}（先运行 node tools/fetch-cc0-assets.mjs）')
    C.reset()
    bpy.ops.import_scene.gltf(filepath=gltf)
    bpy.context.view_layer.update()
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    if not meshes:
        raise RuntimeError(f'{oid} 没有网格')
    # 清理非网格对象（相机、灯光、空节点）
    for o in list(bpy.context.scene.objects):
        if o.type != 'MESH':
            bpy.data.objects.remove(o, do_unlink=True)
    # 解除父级并应用变换
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # 组合件（modular_*）：pick=tallest 只保留最高对象；pick=cluster 保留最高对象附近的同组零件
    if src.get('pick') in ('tallest', 'cluster') and len(meshes) > 1:
        def bounds(ob):
            pts = [ob.matrix_world @ v.co for v in ob.data.vertices]
            xs = [p.x for p in pts]; ys = [p.y for p in pts]; zs = [p.z for p in pts]
            return min(xs), max(xs), min(ys), max(ys), min(zs), max(zs)
        bi = {o: bounds(o) for o in meshes}
        best = max(meshes, key=lambda o: bi[o][5])
        b = bi[best]
        bcx, bcy = (b[0] + b[1]) / 2, (b[2] + b[3]) / 2
        height = max(1e-3, b[5] - b[4])
        if src.get('pick') == 'tallest':
            keep = [best]
        else:
            radius = max(0.4, height * 0.35)
            keep = []
            for o in meshes:
                q = bi[o]
                ocx, ocy = (q[0] + q[1]) / 2, (q[2] + q[3]) / 2
                # 以最高对象包围盒范围 + 半径判断同组零件
                near = (q[1] >= b[0] - radius and q[0] <= b[1] + radius and
                        q[3] >= b[2] - radius and q[2] <= b[3] + radius)
                if near:
                    keep.append(o)
            if best not in keep:
                keep.append(best)
        for o in meshes:
            if o not in keep:
                bpy.data.objects.remove(o, do_unlink=True)
        meshes = keep
        bpy.ops.object.select_all(action='DESELECT')
        for o in meshes:
            o.select_set(True)
        bpy.context.view_layer.objects.active = best

    # 合并为单个对象
    if len(meshes) > 1:
        bpy.ops.object.select_all(action='DESELECT')
        for o in meshes:
            o.select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active or meshes[0]
    ob.name = f"{key}_Static"
    ob.data.name = f"{key}_Static"
    return ob


def normalize_object(ob, src):
    """按 normalize/targetSize 归一化：水平居中、底面落地、缩放。"""
    me = ob.data
    xs = [v.co.x for v in me.vertices]
    ys = [v.co.y for v in me.vertices]
    zs = [v.co.z for v in me.vertices]
    minx, maxx = min(xs), max(xs)
    miny, maxy = min(ys), max(ys)
    minz, maxz = min(zs), max(zs)
    dims = [maxx - minx, maxy - miny, maxz - minz]
    mode = src.get('normalize', 'max')
    ref = dims[2] if mode == 'height' else max(dims)
    if not (ref > 1e-6):
        raise RuntimeError(f"{src['id']} 尺寸异常: {dims}")
    scale = float(src.get('targetSize', 1.0)) / ref
    cx, cy = (minx + maxx) / 2, (miny + maxy) / 2
    m = Matrix.Diagonal((scale, scale, scale, 1.0)) @ Matrix.Translation((-cx, -cy, -minz))
    me.transform(m)
    me.update()
    ob.location = (0, 0, 0)
    ob.rotation_euler = (0, 0, 0)


def decimate_to_budget(ob, budget):
    tris = mesh_tris(ob)
    if tris <= budget * 1.12:
        return tris, tris
    ratio = max(0.01, min(1.0, budget / float(tris)))
    mod = ob.modifiers.new('decimate', 'DECIMATE')
    mod.decimate_type = 'COLLAPSE'
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.modifier_apply(modifier=mod.name)
    ob.select_set(False)
    after = mesh_tris(ob)
    return tris, after


def resize_images(limit):
    for img in bpy.data.images:
        if img.source != 'FILE' or not img.size[0] or not img.size[1]:
            continue
        w, h = img.size[0], img.size[1]
        if max(w, h) <= limit:
            continue
        k = limit / float(max(w, h))
        img.scale(max(1, int(round(w * k))), max(1, int(round(h * k))))


def process_one(src, preview=True):
    key = src['key']
    source_meta = {}
    sp = os.path.join(RAW_DIR, src['id'], 'source.json')
    if os.path.exists(sp):
        source_meta = json.load(open(sp, encoding='utf-8'))
    print(f"===== 处理 {key} ← {src['id']} =====")
    ob = import_and_prepare(src)
    normalize_object(ob, src)
    before, after = decimate_to_budget(ob, src['budgetTris'])
    resize_images(int(src.get('textureSize', 512)))
    # 清理未使用材质槽/图像
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)

    third_party = {
        'provider': 'Poly Haven',
        'license': 'CC0 1.0',
        'licenseUrl': 'https://creativecommons.org/publicdomain/zero/1.0/',
        'id': src['id'],
        'name': source_meta.get('name', src['id']),
        'url': f"https://polyhaven.com/a/{src['id']}",
        'authors': source_meta.get('authors', ''),
    }
    C.asset_meta(theme=src.get('theme', 'third-party'), role=src.get('role', 'prop'),
                 archetype=src.get('archetype', 'third-party'), movable=[],
                 budgetTris=src['budgetTris'], thirdParty=third_party,
                 normalize=src.get('normalize', 'max'), targetSize=src.get('targetSize'))
    path = C.export_glb(key)
    print(f"[处理] {key}: 三角面 {before} → {after}（预算 {src['budgetTris']}）")

    if preview:
        xs = [v.co.x for v in ob.data.vertices]
        ys = [v.co.y for v in ob.data.vertices]
        zs = [v.co.z for v in ob.data.vertices]
        size = max(max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs))
        cx, cy, cz = 0.0, 0.0, (min(zs) + max(zs)) / 2
        d = size * 1.9 + 0.5
        C.render_views(key, [{
            'file': f'{key}.png',
            'pos': (d * 0.72, -d * 1.05, cz + max(size * 0.55, 0.4)),
            'target': (cx, cy, cz),
            'lens': 46,
        }], sun_az=30, sun_el=42)


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument('--key', action='append', default=[])
    ap.add_argument('--all', action='store_true')
    ap.add_argument('--no-preview', action='store_true')
    args = ap.parse_args(argv)
    data = json.load(open(SOURCES_PATH, encoding='utf-8'))
    todo = [s for s in data['sources'] if args.all or s['key'] in set(args.key)]
    if not todo:
        todo = data['sources'] if not args.key else []
    if not todo:
        print('未找到匹配资产:', args.key)
        return 1
    failed = []
    for src in todo:
        try:
            process_one(src, preview=not args.no_preview)
        except Exception:
            traceback.print_exc()
            failed.append(src['key'])
    if failed:
        print('处理失败:', failed)
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
