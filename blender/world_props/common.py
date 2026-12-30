"""世界建筑与设施建模公共库。

坐标约定：Blender 中 +X 向右、-Y 为建筑正面（朝向玩家来车方向）、+Z 向上；
导出 glTF 后正面朝向 Three.js 的 +Z，+Y 向上，与现有 world-props.js / landmarks.js 的
“牌面与操作面朝 +Z”约定一致。所有尺寸单位为米。

用法：每个资产脚本调用 reset() 后，用 box / cyl / lathe / pipe / corrugated / text 等函数
直接在世界坐标里搭建几何体（交互节点例外：以枢轴为原点建模，便于游戏里绕本地轴旋转），
最后 export_glb() 与 render_views()。
"""
import bpy
import bmesh
import math
import os
import random
import struct
import json
import zlib
from mathutils import Vector, Matrix, Euler

ROOT = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(ROOT, '..', '..'))
OUT_DIR = os.path.join(REPO, 'assets', 'world')
TEX_DIR = os.path.join(ROOT, 'textures')
PREVIEW_DIR = os.path.join(REPO, 'docs', 'previews', 'world')
FONT_CJK = 'C:/Windows/Fonts/msyhbd.ttc'
FONT_LATIN = 'C:/Windows/Fonts/bahnschrift.ttf'

# ---------- 色板（sRGB 十六进制；最终写入 GLB 的 baseColorFactor 会转成线性值） ----------
PAL = {
    'steel': '#a7aaa6',       # 镀锌钢
    'steel_dark': '#454c4f',  # 深色钢构
    'iron': '#565a5b',        # 铸铁机壳
    'rust': '#8c5c40',        # 锈蚀钢/耐候钢
    'rust_dark': '#644131',   # 深锈
    'cream': '#ddd3ba',       # 旧奶油色漆
    'orange': '#d4671f',      # 安全橙漆
    'yellow': '#d9a72e',      # 警示黄
    'red': '#a8352a',         # 警示红
    'blue': '#4a6374',        # 旧蓝漆
    'timber': '#8a6f4d',      # 风化木
    'timber_dark': '#574430',  # 深色木
    'concrete': '#a39882',    # 混凝土
    'concrete_dark': '#766e60',  # 旧混凝土
    'rubber': '#232527',      # 橡胶
    'brass': '#b88936',       # 黄铜
    'copper': '#a8602e',      # 紫铜
    'ceramic': '#ddd7c6',     # 陶瓷绝缘子
    'glass_dark': '#1d2b33',  # 深色玻璃
    'solar': '#16222f',       # 太阳能板
    'lamp_glow': '#f4b64c',   # 琥珀警示灯罩（运行时按现场状态改色）
    'lamp_shelter': '#ffe9b8',  # 车棚/检修线暖白灯罩
    'stencil': '#f2e7cc',     # 喷印文字
    'flip_front': '#cfc4aa',  # 翻片正面（运行时贴旧面板纹理）
    'flip_back': '#d9d0b8',   # 翻片背面（运行时贴斜纹警示纹理）
    'gauge_face': '#ece6d6',  # 压力表表盘（运行时贴表盘纹理）
    'reflector_face': '#e2dccb',  # 反光板正面（运行时贴反光纹理）
    'sign_face': '#e6dfcc',   # 通用牌面（运行时贴文字纹理）
    'banner_face': '#d9cfb8',  # 拱门横幅（运行时贴标题纹理）
    'white': '#e8e2d2',
    'black': '#151719',
}

# 材质定义缓存：name -> dict(color 线性, metallic, roughness, texture, emissive, strength, double)
MATERIALS = {}
_MAT_BLENDERS = {}
# 当前资产的附加元数据（写入 assets/world/manifest.json）：theme/role/archetype/budgetTris 等
ASSET_META = {}

# 统一材质表：颜色取自色板，金属度/粗糙度按材质类型标定，做旧贴图提供细小明暗变化
STD = {
    'Steel': dict(color=PAL['steel'], metallic=0.72, rough=0.48, texture='grunge'),
    'SteelDark': dict(color=PAL['steel_dark'], metallic=0.65, rough=0.55, texture='grunge'),
    'Iron': dict(color=PAL['iron'], metallic=0.5, rough=0.72, texture='grunge'),
    'Rust': dict(color=PAL['rust'], metallic=0.2, rough=0.88, texture='grunge'),
    'RustDark': dict(color=PAL['rust_dark'], metallic=0.18, rough=0.9, texture='grunge'),
    'Cream': dict(color=PAL['cream'], metallic=0.05, rough=0.66, texture='grunge'),
    'Orange': dict(color=PAL['orange'], metallic=0.05, rough=0.6, texture='grunge'),
    'Yellow': dict(color=PAL['yellow'], metallic=0.05, rough=0.6, texture='grunge'),
    'Red': dict(color=PAL['red'], metallic=0.08, rough=0.62, texture='grunge'),
    'Blue': dict(color=PAL['blue'], metallic=0.1, rough=0.65, texture='grunge'),
    'Timber': dict(color=PAL['timber'], metallic=0.0, rough=0.88, texture='wood'),
    'TimberDark': dict(color=PAL['timber_dark'], metallic=0.0, rough=0.9, texture='wood'),
    'Concrete': dict(color=PAL['concrete'], metallic=0.0, rough=0.95, texture='grunge'),
    'ConcreteDark': dict(color=PAL['concrete_dark'], metallic=0.0, rough=0.95, texture='grunge'),
    'Rubber': dict(color=PAL['rubber'], metallic=0.0, rough=0.92),
    'Brass': dict(color=PAL['brass'], metallic=0.85, rough=0.35, texture='grunge'),
    'Copper': dict(color=PAL['copper'], metallic=0.8, rough=0.45),
    'Ceramic': dict(color=PAL['ceramic'], metallic=0.0, rough=0.22),
    'GlassDark': dict(color=PAL['glass_dark'], metallic=0.55, rough=0.08),
    'Solar': dict(color=PAL['solar'], metallic=0.6, rough=0.18),
    'Stencil': dict(color=PAL['stencil'], metallic=0.0, rough=0.8),
    'White': dict(color=PAL['white'], metallic=0.0, rough=0.75),
    'Black': dict(color=PAL['black'], metallic=0.1, rough=0.8),
    'LampGlow': dict(color=PAL['lamp_glow'], metallic=0.0, rough=0.35, emissive='#ffb347', emissive_strength=2.6, cloneable=True),
    'LampShelter': dict(color=PAL['lamp_shelter'], metallic=0.0, rough=0.32, emissive='#ffe0a0', emissive_strength=2.2, cloneable=True),
    'LampRed': dict(color='#d4372a', metallic=0.0, rough=0.35, emissive='#ff4a2a', emissive_strength=2.0, cloneable=True),
    'FlipFront': dict(color=PAL['flip_front'], metallic=0.05, rough=0.8, cloneable=True),
    'FlipBack': dict(color=PAL['flip_back'], metallic=0.05, rough=0.78, cloneable=True),
    'GaugeFace': dict(color=PAL['gauge_face'], metallic=0.0, rough=0.35, cloneable=True),
    'ReflectorFace': dict(color=PAL['reflector_face'], metallic=0.25, rough=0.35, cloneable=True),
    'SignFace': dict(color=PAL['sign_face'], metallic=0.0, rough=0.75, cloneable=True),
    'BannerFace': dict(color=PAL['banner_face'], metallic=0.0, rough=0.85, cloneable=True),
    'Rock': dict(color='#9a8b75', metallic=0.0, rough=0.96, texture='grunge'),
    'RockDark': dict(color='#6d6254', metallic=0.0, rough=0.97, texture='grunge'),
    'RockCrack': dict(color='#463c31', metallic=0.0, rough=0.98),
    'CatEye': dict(color='#ffb347', metallic=0.15, rough=0.28, emissive='#ff9b3d', emissive_strength=1.8, cloneable=True),
    'LampSegA': dict(color=PAL['lamp_shelter'], metallic=0.0, rough=0.32, emissive='#ffe0a0', emissive_strength=2.2, cloneable=True),
    'LampSegB': dict(color=PAL['lamp_shelter'], metallic=0.0, rough=0.32, emissive='#ffe0a0', emissive_strength=2.2, cloneable=True),
    'LampSegC': dict(color=PAL['lamp_shelter'], metallic=0.0, rough=0.32, emissive='#ffe0a0', emissive_strength=2.2, cloneable=True),
}


def std(*names):
    """注册并返回标准材质名（同名只建一次）。"""
    for n in names:
        if n not in MATERIALS:
            spec = dict(STD[n])
            col = spec.pop('color')
            M(n, col, **spec)
    return names


def srgb(hex_color):
    """sRGB 十六进制 -> 线性 RGBA（用于 GLB baseColorFactor 与 Blender 节点）。"""
    h = hex_color.lstrip('#')
    vals = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]

    def conv(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return tuple(conv(c) for c in vals)


def reset():
    """清空场景与缓存，准备构建下一个资产。"""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    for engine in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'):
        try:
            scene.render.engine = engine
            break
        except TypeError:
            continue
    MATERIALS.clear()
    ASSET_META.clear()
    _MAT_BLENDERS.clear()
    _TEXT_CACHE.clear()
    ASSET_OBJECTS.clear()


# ---------- 贴图生成（256×256 可平铺灰度图，直接写 PNG，避免 Blender 色彩管理偏差） ----------
def _write_png_gray(path, w, h, rows):
    raw = b''.join(b'\x00' + bytes(r) for r in rows)

    def chunk(tag, data):
        c = struct.pack('>I', len(data)) + tag + data
        return c + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)

    png = b'\x89PNG\r\n\x1a\n'
    png += chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 0, 0, 0, 0))
    png += chunk(b'IDAT', zlib.compress(raw, 9))
    png += chunk(b'IEND', b'')
    with open(path, 'wb') as f:
        f.write(png)


def _noise_comps(seed, n, kmin, kmax, amp):
    rnd = random.Random(seed)
    comps = []
    for _ in range(n):
        kx = rnd.randint(kmin, kmax)
        ky = rnd.randint(kmin, kmax)
        comps.append((kx, ky, rnd.uniform(-amp, amp), rnd.uniform(0, math.tau)))
    return comps


def ensure_textures():
    """生成两张基础做旧贴图：金属/混凝土通用污渍（grunge.png）与木纹（wood.png）。"""
    os.makedirs(TEX_DIR, exist_ok=True)
    grunge = os.path.join(TEX_DIR, 'grunge.png')
    wood = os.path.join(TEX_DIR, 'wood.png')
    if not os.path.exists(grunge):
        w = h = 256
        comps = _noise_comps(11, 9, 1, 7, 0.055) + _noise_comps(12, 5, 8, 20, 0.028)
        streak = _noise_comps(13, 4, 1, 3, 0.05)
        rnd = random.Random(7)
        specks = [(rnd.randrange(w), rnd.randrange(h), rnd.uniform(0.04, 0.12), rnd.uniform(0, 6.28)) for _ in range(70)]
        scratches = []
        for _ in range(26):
            x0, y0 = rnd.randrange(w), rnd.randrange(h)
            dx = rnd.randint(10, 70) * rnd.choice((-1, 1))
            dy = rnd.randint(-6, 6)
            scratches.append((x0, y0, dx, dy, rnd.uniform(0.03, 0.08)))
        rows = []
        for y in range(h):
            row = []
            for x in range(w):
                u, v = x / w, y / h
                n = sum(a * math.sin(math.tau * (kx * u + ky * v) + ph) for kx, ky, a, ph in comps)
                st = sum(a * math.sin(math.tau * (kx * u + ky * v) + ph) for kx, ky, a, ph in streak)
                val = 0.92 + n + st * 0.5
                # 稀疏污点
                for sx, sy, sa, sph in specks:
                    dx = (x - sx + w / 2) % w - w / 2
                    dy = (y - sy + h / 2) % h - h / 2
                    if dx * dx + dy * dy < 16:
                        val -= sa * (0.5 + 0.5 * math.sin(sph))
                # 细划痕
                for sx, sy, dx, dy, sa in scratches:
                    t = ((x - sx) * dx + (y - sy) * dy) / max(1.0, dx * dx + dy * dy)
                    if 0.0 <= t <= 1.0:
                        px, py = sx + dx * t, sy + dy * t
                        if abs(x - px) <= 0.8 and abs(y - py) <= 0.8:
                            val -= sa
                g = max(0.60, min(1.0, val))
                row.append(int(round(g * 255)))
            rows.append(row)
        _write_png_gray(grunge, w, h, rows)
    if not os.path.exists(wood):
        w = h = 256
        comps = _noise_comps(21, 7, 1, 5, 0.06)
        rnd = random.Random(31)
        knots = [(rnd.randrange(w), rnd.randrange(h), rnd.uniform(3, 6)) for _ in range(5)]
        rows = []
        for y in range(h):
            row = []
            for x in range(w):
                u, v = x / w, y / h
                warp = sum(a * 2.4 * math.sin(math.tau * (kx * u + ky * v) + ph) for kx, ky, a, ph in comps)
                grain = 0.5 + 0.5 * math.sin(math.tau * (v * 9.0 + warp))
                grain2 = 0.5 + 0.5 * math.sin(math.tau * (v * 23.0 + warp * 2.1))
                val = 0.82 + grain * 0.10 + grain2 * 0.055 + 0.02 * math.sin(math.tau * (u * 3 + v * 2))
                for kx, ky, kr in knots:
                    dx = (x - kx + w / 2) % w - w / 2
                    dy = (y - ky + h / 2) % h - h / 2
                    d = math.sqrt(dx * dx + dy * dy)
                    if d < kr * 2.2:
                        val -= 0.12 * max(0.0, 1.0 - d / (kr * 2.2)) * (0.5 + 0.5 * math.sin(d * 2.2))
                row.append(int(round(max(0.62, min(1.0, val)) * 255)))
            rows.append(row)
        _write_png_gray(wood, w, h, rows)
    return grunge, wood


def _ensure_image(path):
    img = bpy.data.images.get(os.path.basename(path))
    if img is None:
        img = bpy.data.images.load(path)
        img.colorspace_settings.name = 'sRGB'
    return img


# ---------- 材质 ----------
def M(name, color=None, metallic=0.5, rough=0.6, texture=None, emissive=None,
      emissive_strength=1.0, double=False, cloneable=False):
    """获取/创建 PBR 材质。

    name 以开关开头（Lamp*/Flip*/GaugeFace/ReflectorFace/SignFace 等）的材质在游戏里需要
    按实例单独克隆或替换贴图；颜色在导出时写入 baseColorFactor，贴图只提供中性做旧明暗。
    """
    if name in MATERIALS:
        return name
    if color is None:
        color = PAL[name.lower()] if name.lower() in PAL else '#808080'
    lin = srgb(color)
    MATERIALS[name] = {
        'color': lin, 'metallic': metallic, 'roughness': rough, 'texture': texture,
        'emissive': srgb(emissive) if emissive else None, 'emissive_strength': emissive_strength,
        'double': double, 'cloneable': cloneable,
    }
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = not double
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*lin, 1.0)
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = rough
    if emissive:
        e = srgb(emissive)
        bsdf.inputs['Emission Color'].default_value = (*e, 1.0)
        bsdf.inputs['Emission Strength'].default_value = emissive_strength
    if texture:
        grunge, wood = ensure_textures()
        img = _ensure_image(wood if texture == 'wood' else grunge)
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = img
        tex.location = (-620, 220)
        mix = nt.nodes.new('ShaderNodeMixRGB')
        mix.blend_type = 'MULTIPLY'
        mix.inputs[0].default_value = 1.0
        mix.inputs[1].default_value = (*lin, 1.0)
        mix.location = (-320, 220)
        nt.links.new(tex.outputs['Color'], mix.inputs[2])
        nt.links.new(mix.outputs['Color'], bsdf.inputs['Base Color'])
        # 贴图是 sRGB 灰度，乘法系数按中性提亮，避免做旧后整体偏暗
        base = lin
        lift = min(1.45, max(1.0, 0.94 / max(0.05, max(base[:3]))))
        MATERIALS[name]['color'] = tuple(min(1.0, c * lift) for c in base)
    return name


def mat(name):
    target = bpy.data.materials.get(name)
    if target is None:
        raise KeyError('未定义材质: ' + name)
    return target


# ---------- 几何构建 ----------
ASSET_OBJECTS = []


def _link(ob):
    bpy.context.scene.collection.objects.link(ob)
    ASSET_OBJECTS.append(ob)
    return ob


def empty(name, loc=(0, 0, 0), rot_z=0.0):
    """导出为 glTF 空节点（可在 Three.js 里 getObjectByName 找到）。"""
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.25
    e.location = loc
    e.rotation_euler = (0, 0, rot_z)
    _link(e)
    return e


def anchor(name, loc=(0, 0, 0)):
    """世界资产锚点：导出为 glTF 空节点 Anchor_<name>，供游戏读取发光/标签/接线/缩放基准等本地坐标。
    这里用 Blender 坐标 (x 右, y 前(-Y 为正面), z 上) 传入，导出后自动成为 Three 本地坐标。"""
    e = bpy.data.objects.new('Anchor_' + name, None)
    e.empty_display_type = 'PLAIN_AXES'
    e.empty_display_size = 0.2
    e.location = loc
    _link(e)
    return e


def asset_meta(**kw):
    """登记当前资产的元数据（写入 manifest.json）：theme、role、archetype、budgetTris、movable 等。"""
    ASSET_META.update(kw)


def _mesh_obj(name, bm, material, origin=(0, 0, 0), rot=(0, 0, 0), uv_tile=1.6, shade_angle=46.0):
    """把 bmesh 转成网格对象。origin/rot 为对象变换（交互节点用）；普通静态件保持原点在 0，
    几何体直接在世界坐标里构建。"""
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    _link(ob)
    if material:
        me.materials.append(mat(material))
    ob.location = origin
    ob.rotation_euler = rot
    # 盒式 UV 投影 + 平滑着色（锐边按角度标记）
    uv_box(ob, uv_tile)
    if shade_angle is not None:
        shade(ob, math.radians(shade_angle))
    return ob


def uv_box(ob, tile=1.6):
    me = ob.data
    layer = me.uv_layers.new(name='UVMap') if not me.uv_layers else me.uv_layers[0]
    for poly in me.polygons:
        n = poly.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for li in poly.loop_indices:
            v = me.vertices[me.loops[li].vertex_index].co
            if ax == 0:
                u, w = v.y, v.z
            elif ax == 1:
                u, w = v.x, v.z
            else:
                u, w = v.x, v.y
            layer.data[li].uv = (u / tile, w / tile)


def shade(ob, angle=math.radians(46)):
    me = ob.data
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    bm = bmesh.new()
    bm.from_mesh(me)
    for e in bm.edges:
        if len(e.link_faces) == 2:
            e.smooth = e.calc_face_angle(0.0) < angle
        else:
            e.smooth = True
    bm.to_mesh(me)
    bm.free()
    me.update()


def uv_planar_y(ob, names=None):
    """给朝前/朝后的牌面做 0..1 归一化 UV：正面(-Y)按 +X 向右，背面(+Y)自动水平翻转，
    保证游戏里贴上的画布文字从两面看都正着读。"""
    me = ob.data
    layer = me.uv_layers[0] if me.uv_layers else me.uv_layers.new(name='UVMap')
    if isinstance(names, str):
        names = [names]
    mat_idx = [i for i, m in enumerate(me.materials) if (names is None or m.name in names)]
    if not mat_idx:
        return
    pts = []
    for poly in me.polygons:
        if poly.material_index in mat_idx:
            for vi in poly.vertices:
                pts.append(me.vertices[vi].co)
    if not pts:
        return
    minx, maxx = min(p.x for p in pts), max(p.x for p in pts)
    minz, maxz = min(p.z for p in pts), max(p.z for p in pts)
    dx, dz = max(1e-6, maxx - minx), max(1e-6, maxz - minz)
    for poly in me.polygons:
        if poly.material_index not in mat_idx:
            continue
        back = poly.normal.y > 0.25
        for li in poly.loop_indices:
            v = me.vertices[me.loops[li].vertex_index].co
            u = (v.x - minx) / dx
            if back:
                u = 1.0 - u
            layer.data[li].uv = (u, (v.z - minz) / dz)


def _bevel(bm, width, segments=2, angle=math.radians(35)):
    if not width or width <= 0:
        return
    edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > angle]
    if edges:
        bmesh.ops.bevel(bm, geom=edges, offset=width, offset_type='OFFSET', segments=segments,
                        profile=0.5, affect='EDGES', clamp_overlap=True, loop_slide=True)


def _xform(bm, loc=(0, 0, 0), rot=(0, 0, 0)):
    if any(rot):
        m = Euler(rot, 'XYZ').to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    if any(loc):
        bmesh.ops.translate(bm, vec=Vector(loc), verts=bm.verts)


def box(name, size, loc=(0, 0, 0), rot=(0, 0, 0), material='Steel', bevel=0.014,
        seg=2, uv_tile=1.6, shade_angle=46.0):
    """倒角长方体。size=(X, Y, Z)，Z 为高度。"""
    sx, sy, sz = size
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
    _bevel(bm, min(bevel, min(sx, sy, sz) * 0.32), seg)
    _xform(bm, loc, rot)
    return _mesh_obj(name, bm, material, uv_tile=uv_tile, shade_angle=shade_angle)


def cyl(name, r, h, loc=(0, 0, 0), rot=(0, 0, 0), r2=None, segs=24, material='Steel',
        bevel=0.0, uv_tile=1.4, bm_rot=None, shade_angle=46.0):
    """圆柱/圆台，沿本地 Z 轴，r 为底半径、r2 为顶半径。"""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs,
                          radius1=r, radius2=(r if r2 is None else r2), depth=h)
    if bevel and bevel > 0:
        _bevel(bm, bevel, 2)
    if bm_rot:
        _xform(bm, (0, 0, 0), bm_rot)
    _xform(bm, loc, rot)
    return _mesh_obj(name, bm, material, uv_tile=uv_tile, shade_angle=shade_angle)


def lathe(name, profile, segs=24, loc=(0, 0, 0), rot=(0, 0, 0), material='Steel',
          uv_tile=1.4, smooth=True):
    """旋转体：profile 为 [(半径, Z), ...] 从下到上。半径为 0 的端点生成封口。"""
    bm = bmesh.new()
    rings = []
    for (r, z) in profile:
        if r <= 1e-6:
            rings.append([bm.verts.new((0, 0, z))])
        else:
            rings.append([bm.verts.new((r * math.cos(math.tau * i / segs),
                                        r * math.sin(math.tau * i / segs), z)) for i in range(segs)])
    for a, b in zip(rings[:-1], rings[1:]):
        if len(a) == 1 and len(b) == 1:
            continue
        for i in range(segs):
            j = (i + 1) % segs
            if len(a) == 1:
                bm.faces.new((a[0], b[j], b[i]))
            elif len(b) == 1:
                bm.faces.new((a[i], a[j], b[0]))
            else:
                bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    _xform(bm, loc, rot)
    return _mesh_obj(name, bm, material, uv_tile=uv_tile, shade_angle=179.0 if smooth else 30.0)


def _curve_to_mesh(name, spline_type, points, radius, material, resolution=10,
                   loc=(0, 0, 0), rot=(0, 0, 0), spread=0.0, caps=True, uv_tile=1.4):
    cu = bpy.data.curves.new(name + '_cu', type='CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = radius
    cu.bevel_resolution = 2
    cu.resolution_u = resolution
    cu.use_fill_caps = caps
    sp = cu.splines.new(spline_type)
    if spline_type == 'BEZIER':
        sp.bezier_points.add(len(points) - 1)
        for bp, p in zip(sp.bezier_points, points):
            bp.co = p
            bp.handle_left_type = 'AUTO'
            bp.handle_right_type = 'AUTO'
    else:
        sp.points.add(len(points) - 1)
        for sp_p, p in zip(sp.points, points):
            sp_p.co = (*p, 1.0)
    ob = bpy.data.objects.new(name + '_tmp', cu)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = rot
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(cu)
    me.name = name
    out = bpy.data.objects.new(name, me)
    _link(out)
    me.materials.clear()
    me.materials.append(mat(material))
    uv_box(out, uv_tile)
    shade(out, math.radians(60))
    return out


def pipe(name, points, r=0.05, material='Steel', resolution=12, loc=(0, 0, 0), rot=(0, 0, 0)):
    """平滑弯管（自动贝塞尔圆滑转角）。"""
    return _curve_to_mesh(name, 'BEZIER', points, r, material, resolution, loc, rot)


def cable(name, points, r=0.022, material='Rubber', resolution=2):
    """折线钢索/电缆（自带下垂采样点）。"""
    return _curve_to_mesh(name, 'POLY', points, r, material, resolution)


def corrugated(name, w, l, loc=(0, 0, 0), rot=(0, 0, 0), material='Rust', amp=0.022,
               period=0.11, thick=0.008, ridge_along='X'):
    """波纹铁皮：w 沿 X、l 沿 Y，波纹周期 period 沿 X 起伏（ridge_along='Y' 时交换）。"""
    bm = bmesh.new()
    nx = max(8, int(round(w / (period / 4))))
    ny = max(2, int(round(l / 0.35)))
    grid = []
    for iy in range(ny + 1):
        row = []
        y = -l / 2 + l * iy / ny
        for ix in range(nx + 1):
            x = -w / 2 + w * ix / nx
            z = amp * math.sin(math.tau * x / period)
            row.append(bm.verts.new((x, y, z)))
        grid.append(row)
    for iy in range(ny):
        for ix in range(nx):
            bm.faces.new((grid[iy][ix], grid[iy][ix + 1], grid[iy + 1][ix + 1], grid[iy + 1][ix]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = _mesh_obj(name, bm, material, uv_tile=1.2)
    solidify(ob, thick)
    # 变换放到顶点上，方便后续合并
    if ridge_along == 'Y':
        apply_matrix(ob, Matrix.Rotation(math.pi / 2, 4, 'Z'))
    apply_matrix(ob, Euler(rot, 'XYZ').to_matrix().to_4x4())
    apply_matrix(ob, Matrix.Translation(loc))
    return ob


def solidify(ob, thick, offset=-1.0):
    mod = ob.modifiers.new('solidify', 'SOLIDIFY')
    mod.thickness = thick
    mod.offset = offset
    mod.use_even_offset = True
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.modifier_apply(modifier=mod.name)
    ob.select_set(False)


def apply_matrix(ob, m):
    ob.data.transform(m)
    ob.data.update()


def _flatten(items):
    """把单个对象/嵌套列表压平成网格对象列表。"""
    out = []
    for it in items:
        if it is None:
            continue
        if isinstance(it, (list, tuple)):
            out.extend(_flatten(it))
        else:
            out.append(it)
    return out


def join(objs, name):
    """把若干网格对象合并成一个多材质网格（减少 draw call）。"""
    objs = [o for o in _flatten(objs) if o and o.type == 'MESH']
    if not objs:
        return None
    if len(objs) == 1:
        objs[0].name = name
        return objs[0]
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    out = bpy.context.view_layer.objects.active
    out.name = name
    out.select_set(False)
    return out


def parent_child(child, parent):
    """把子节点挂到父节点下：子节点坐标变为相对父节点本地坐标。"""
    if child is not None and parent is not None:
        child.parent = parent
        child.matrix_parent_inverse = Matrix.Identity(4)
    return child


def make_node(name, parts, loc=(0, 0, 0), rot_z=0.0):
    """把在“本地坐标系”里搭好的零件合并成一个可独立变换的节点（交互机构用），
    节点原点放在 loc，绕 Z 轴初始偏航 rot_z。Three.js 中节点本地 Z 旋转对应 Blender 本地 Y 轴，
    建模时把圆盘/面板放在 XZ 平面即可绕本地 Z 自转。"""
    ob = join(parts, name)
    if ob is not None:
        ob.location = loc
        ob.rotation_euler = (0, 0, rot_z)
    return ob


def bolt(name, loc, r=0.018, h=0.03, material='Steel', rot=(0, 0, 0), segs=6):
    """六角螺栓头（默认朝上，rot 可转向）。"""
    return cyl(name, r, h, loc=loc, rot=rot, segs=segs, material=material, bevel=min(0.004, r * 0.25),
               uv_tile=0.6, shade_angle=40)


def bolt_ring(prefix, center, radius, count, axis='Z-', r=0.016, h=0.03, material='Steel', phase=0.0):
    """沿圆周布置一圈螺栓，axis 为螺栓头朝向（'Z-' 朝下，'Y-' 朝正面，'Z+' 朝上）。"""
    out = []
    cx, cy, cz = center
    for i in range(count):
        a = phase + math.tau * i / count
        if axis == 'Y-':
            p = (cx + math.cos(a) * radius, cy, cz + math.sin(a) * radius)
            rot = (math.pi / 2, 0, 0)
        elif axis == 'Y+':
            p = (cx + math.cos(a) * radius, cy, cz + math.sin(a) * radius)
            rot = (-math.pi / 2, 0, 0)
        elif axis == 'Z+':
            p = (cx + math.cos(a) * radius, cy + math.sin(a) * radius, cz)
            rot = (0, 0, 0)
        elif axis == 'X+':
            p = (cx, cy + math.cos(a) * radius, cz + math.sin(a) * radius)
            rot = (0, math.pi / 2, 0)
        else:
            p = (cx + math.cos(a) * radius, cy + math.sin(a) * radius, cz)
            rot = (math.pi, 0, 0)
        out.append(bolt(f'{prefix}_{i}', p, r=r, h=h, material=material, rot=rot))
    return out


_TEXT_CACHE = {}


def _font(path):
    if path in _TEXT_CACHE:
        return _TEXT_CACHE[path]
    try:
        f = bpy.data.fonts.load(path)
    except Exception:
        f = None
    _TEXT_CACHE[path] = f
    return f


def text(name, body, size=0.3, loc=(0, 0, 0), rot_z=0.0, extrude=0.008, material='Stencil',
         cjk=True, align='CENTER', valign='CENTER', uv_tile=0.8):
    """立体文字牌：默认竖立在 XZ 平面、字面朝 -Y（Three.js 的 +Z）。"""
    cu = bpy.data.curves.new(name + '_cu', type='FONT')
    cu.body = body
    f = _font(FONT_CJK if cjk else FONT_LATIN)
    if f:
        cu.font = f
    cu.size = size
    cu.extrude = extrude
    cu.align_x = align
    cu.align_y = valign
    cu.resolution_u = 3
    ob = bpy.data.objects.new(name + '_tmp', cu)
    bpy.context.scene.collection.objects.link(ob)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(cu)
    me.name = name
    out = bpy.data.objects.new(name, me)
    _link(out)
    me.materials.clear()
    me.materials.append(mat(material))
    # 文字默认在 XY 平面、朝 +Z；绕 X 转 +90° 后竖立在 XZ 平面、朝 -Y
    m = Matrix.Translation(loc) @ Matrix.Rotation(rot_z, 4, 'Z') @ Matrix.Rotation(math.pi / 2, 4, 'X')
    apply_matrix(out, m)
    shade(out, math.radians(35))
    return out


# ---------- 通用结构细节 ----------
def _poly_clip(poly, xmin, xmax, zmin, zmax):
    """把 XZ 平面多边形裁剪到矩形内（Sutherland–Hodgman）。"""

    def clip_edge(pts, inside, cut):
        if not pts:
            return []
        out = []
        for i in range(len(pts)):
            a, b = pts[i - 1], pts[i]
            ina, inb = inside(a), inside(b)
            if ina and inb:
                out.append(b)
            elif ina and not inb:
                out.append(cut(a, b))
            elif not ina and inb:
                out.append(cut(a, b))
                out.append(b)
        return out

    def cut_x(a, b, x0):
        t = (x0 - a[0]) / (b[0] - a[0]) if abs(b[0] - a[0]) > 1e-9 else 0.0
        return (x0, a[1] + (b[1] - a[1]) * t)

    def cut_z(a, b, z0):
        t = (z0 - a[1]) / (b[1] - a[1]) if abs(b[1] - a[1]) > 1e-9 else 0.0
        return (a[0] + (b[0] - a[0]) * t, z0)

    poly = clip_edge(poly, lambda p: p[0] >= xmin, lambda a, b: cut_x(a, b, xmin))
    poly = clip_edge(poly, lambda p: p[0] <= xmax, lambda a, b: cut_x(a, b, xmax))
    poly = clip_edge(poly, lambda p: p[1] >= zmin, lambda a, b: cut_z(a, b, zmin))
    poly = clip_edge(poly, lambda p: p[1] <= zmax, lambda a, b: cut_z(a, b, zmax))
    return poly


def hazard_stripes(name, w, h, loc, rot=(0, 0, 0), count=5, base='Yellow', stripe='Black',
                   thickness=0.012, tilt=0.62):
    """斜纹警示板：倒角底板 + 裁剪到板面内的斜向凸条（几何条纹）。原点在板面中心、朝 -Y。"""
    out = []
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(w, thickness, h), verts=bm.verts)
    _bevel(bm, min(0.006, thickness * 0.35), 1)
    out.append(_mesh_obj(name + '_base', bm, base, uv_tile=0.8))
    step = w / (count * 1.15)
    ct, st = math.cos(tilt), math.sin(tilt)
    half_w, half_l = step * 0.23, max(w, h) * 1.2
    y_front, y_back = -thickness / 2 - 0.006, -thickness / 2 + 0.002
    for i in range(-count, count + 1):
        x0 = i * step
        if abs(x0) > w * 0.55:
            continue
        poly = []
        for (lx, lz) in ((-half_w, -half_l), (half_w, -half_l), (half_w, half_l), (-half_w, half_l)):
            px = x0 + lx * ct + lz * st
            pz = -lx * st + lz * ct
            poly.append((px, pz))
        poly = _poly_clip(poly, -w / 2 + 0.008, w / 2 - 0.008, -h / 2 + 0.008, h / 2 - 0.008)
        if len(poly) < 3:
            continue
        bm = bmesh.new()
        front = [bm.verts.new((p[0], y_front, p[1])) for p in poly]
        back = [bm.verts.new((p[0], y_back, p[1])) for p in poly]
        n = len(poly)
        bm.faces.new(front)
        bm.faces.new(list(reversed(back)))
        for k in range(n):
            j = (k + 1) % n
            bm.faces.new((front[k], back[k], back[j], front[j]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        out.append(_mesh_obj(f'{name}_s{i}', bm, stripe, uv_tile=0.8, shade_angle=30))
    m = Matrix.Translation(loc) @ Euler(rot, 'XYZ').to_matrix().to_4x4()
    for o in out:
        apply_matrix(o, m)
    return out


def torus(name, major, minor, loc=(0, 0, 0), rot=(0, 0, 0), material='Rubber',
          seg_major=24, seg_minor=10):
    bm = bmesh.new()
    rings = []
    for i in range(seg_major):
        a = math.tau * i / seg_major
        ring = []
        for j in range(seg_minor):
            b = math.tau * j / seg_minor
            rr = major + math.cos(b) * minor
            ring.append(bm.verts.new((math.cos(a) * rr, math.sin(a) * rr, math.sin(b) * minor)))
        rings.append(ring)
    for i in range(seg_major):
        r0, r1 = rings[i], rings[(i + 1) % seg_major]
        for j in range(seg_minor):
            k = (j + 1) % seg_minor
            bm.faces.new((r0[j], r1[j], r1[k], r0[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    _xform(bm, loc, rot)
    return _mesh_obj(name, bm, material, uv_tile=0.8, shade_angle=179.0)


def ibeam(name, length, depth, flange, web, loc=(0, 0, 0), rot=(0, 0, 0), material='Steel',
          axis='X', bevel=0.008):
    """工字钢：沿 axis 方向长度 length，截面高 depth。"""
    parts = []
    for dz in (depth / 2 - flange / 2, -depth / 2 + flange / 2):
        fo = box(name + '_f', (length, flange, flange) if axis == 'X' else (flange, length, flange),
                 material=material, bevel=bevel, seg=1)
        apply_matrix(fo, Matrix.Translation((0, 0, dz)))
        parts.append(fo)
    wo = box(name + '_w', (length, web, depth - flange * 2) if axis == 'X' else (web, length, depth - flange * 2),
             material=material, bevel=bevel * 0.5, seg=1)
    parts.append(wo)
    m = Matrix.Translation(loc) @ Euler(rot, 'XYZ').to_matrix().to_4x4()
    for o in parts:
        apply_matrix(o, m)
    return parts


def sign_plate(name, w, h, loc, rot=(0, 0, 0), frame='SteelDark', face='SignFace',
               frame_w=0.05, depth=0.05, face_inset=0.0):
    """带边框的实体牌面（牌面在 XZ 平面、朝 -Y，原点在牌面中心）。返回 (frame_obj, face_obj)；
    face_obj 单独保留，游戏可把画布文字贴到名为 SignFace 的材质上。"""
    frames = []
    # 外框四边
    t = frame_w
    d = depth
    for (sx, sy, sz, ox, oz) in (
        (w + t * 2, d, t, 0, h / 2 + t / 2),
        (w + t * 2, d, t, 0, -h / 2 - t / 2),
        (t, d, h, -w / 2 - t / 2, 0),
        (t, d, h, w / 2 + t / 2, 0),
    ):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
        _bevel(bm, min(0.01, t * 0.3), 1)
        _xform(bm, (ox, 0, oz), (0, 0, 0))
        frames.append(_mesh_obj(name + '_f', bm, frame, uv_tile=1.0))
    # 背板
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(w + t * 1.6, d * 0.55, h + t * 1.6), verts=bm.verts)
    _bevel(bm, 0.008, 1)
    _xform(bm, (0, d * 0.25, 0), (0, 0, 0))
    frames.append(_mesh_obj(name + '_back', bm, frame, uv_tile=1.0))
    frame_obj = join(frames, name + '_Frame')
    # 牌面（薄板，朝 -Y）
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(w, 0.02, h), verts=bm.verts)
    _xform(bm, (0, -d * 0.16, 0), (0, 0, 0))
    face_obj = _mesh_obj(name + '_Face', bm, face, uv_tile=1.0, shade_angle=30)
    # 整体绕原点旋转 + 平移
    m = Matrix.Translation(loc) @ Euler(rot, 'XYZ').to_matrix().to_4x4()
    apply_matrix(frame_obj, m)
    apply_matrix(face_obj, m)
    return frame_obj, face_obj


def wheel_spokes(name, center, radius, rim_r, hub_r, count=5, material='Steel',
                 handle=None, face_normal='-Y', depth=0.0):
    """手轮：轮缘 + 辐条 + 轮毂（交互节点用，几何体围绕本地原点、在 XZ 平面内、绕 Y 轴）。
    face_normal='-Y' 表示轮面朝正面（Three.js +Z）；返回 objs 列表（由调用者合并为节点）。"""
    objs = []
    # 轮缘：用车削圆环（旋转体）生成
    prof = [(1.0, -rim_r * 0.5), (1.0 + 1.0, 0)]  # 占位，下面直接用环面
    bm = bmesh.new()
    # 环面：主半径 radius，管半径 rim_r，绕本地 Y 轴（环面位于 XZ 平面）
    major, minor = radius, rim_r
    seg_major, seg_minor = 28, 10
    rings = []
    for i in range(seg_major):
        a = math.tau * i / seg_major
        ring = []
        cx, cz = math.cos(a) * major, math.sin(a) * major
        for j in range(seg_minor):
            b = math.tau * j / seg_minor
            rr = major + math.cos(b) * minor
            ring.append(bm.verts.new((math.cos(a) * rr, math.sin(b) * minor, math.sin(a) * rr)))
        rings.append(ring)
    for i in range(seg_major):
        r0, r1 = rings[i], rings[(i + 1) % seg_major]
        for j in range(seg_minor):
            k = (j + 1) % seg_minor
            bm.faces.new((r0[j], r1[j], r1[k], r0[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    _xform(bm, center, (0, 0, 0))
    objs.append(_mesh_obj(name + '_rim', bm, material, uv_tile=0.8))
    # 辐条（部分略弯，像铸造手轮）
    for i in range(count):
        a = math.tau * i / count + 0.25
        x2, z2 = math.cos(a) * (radius - rim_r * 0.4), math.sin(a) * (radius - rim_r * 0.4)
        mx, mz = x2 * 0.55, z2 * 0.55
        pts = [(0, 0, 0), (mx, depth * 0.35, mz), (x2, 0, z2)]
        objs.append(pipe(f'{name}_spoke{i}', [(center[0] + p[0], center[1] + p[1], center[2] + p[2]) for p in pts],
                         rim_r * 0.42, material, resolution=8))
    # 轮毂
    objs.append(cyl(name + '_hub', hub_r, rim_r * 1.4, loc=center, rot=(math.pi / 2, 0, 0),
                    segs=18, material=material, bevel=rim_r * 0.2))
    if handle:
        ha, hr = handle
        hx, hz = math.cos(ha) * radius * hr, math.sin(ha) * radius * hr
        objs.append(cyl(name + '_handle', rim_r * 0.55, rim_r * 2.6,
                        loc=(center[0] + hx, center[1] - rim_r * 1.4, center[2] + hz),
                        rot=(math.pi / 2, 0, 0), segs=12, material='SteelDark', bevel=rim_r * 0.15))
    return objs


def lamp_fixture(prefix, loc, kind='beacon', material='LampGlow', rot_z=0.0, scale=1.0):
    """灯具模型：kind='beacon' 为立式带笼罩琥珀警示灯，'yard' 为杆顶挑臂照明灯，
    'tube' 为棚下条形灯。返回 (lens_obj, glow_pos_list)；lens_obj 单独保留并命名为 prefix，
    以便游戏按材质名找到灯罩并改色。"""
    x, y, z = loc
    metal = []
    lens_mat = material
    if kind == 'beacon':
        s = scale
        # 底座法兰 + 灯座 + 蜂窝灯罩 + 金属笼罩
        metal.append(cyl(prefix + '_base', 0.13 * s, 0.05 * s, loc=(x, y, z), segs=18,
                         material='SteelDark', bevel=0.012 * s))
        metal.append(cyl(prefix + '_coll', 0.105 * s, 0.16 * s, loc=(x, y, z + 0.10 * s), segs=18,
                         material='SteelDark', bevel=0.02 * s))
        # 灯罩（独立对象）
        prof = [(0.095 * s, 0.17 * s), (0.115 * s, 0.20 * s), (0.118 * s, 0.27 * s),
                (0.10 * s, 0.34 * s), (0.06 * s, 0.39 * s), (0.0, 0.40 * s)]
        lens = lathe(prefix + '_Lens', prof, segs=20, loc=(x, y, z), material=lens_mat)
        # 顶盖
        metal.append(cyl(prefix + '_cap', 0.075 * s, 0.04 * s, loc=(x, y, z + 0.415 * s),
                         segs=16, material='SteelDark', bevel=0.012 * s))
        # 笼罩竖筋与两道箍
        for i in range(6):
            a = math.tau * i / 6
            px, py = x + math.cos(a) * 0.13 * s, y + math.sin(a) * 0.13 * s
            metal.append(cyl(f'{prefix}_guard{i}', 0.009 * s, 0.28 * s, loc=(px, py, z + 0.28 * s),
                             segs=6, material='Steel', uv_tile=0.4))
        for dz in (0.2, 0.35):
            bm = bmesh.new()
            seg_major, seg_minor = 22, 6
            major, minor = 0.125 * s, 0.007 * s
            rings = []
            for i in range(seg_major):
                a = math.tau * i / seg_major
                ring = []
                for j in range(seg_minor):
                    b = math.tau * j / seg_minor
                    rr = major + math.cos(b) * minor
                    ring.append(bm.verts.new((x + math.cos(a) * rr, y + math.sin(a) * rr, z + dz * s + math.sin(b) * minor)))
                rings.append(ring)
            for i in range(seg_major):
                r0, r1 = rings[i], rings[(i + 1) % seg_major]
                for j in range(seg_minor):
                    k = (j + 1) % seg_minor
                    bm.faces.new((r0[j], r1[j], r1[k], r0[k]))
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            metal.append(_mesh_obj(f'{prefix}_hoop{dz}', bm, 'Steel', uv_tile=0.4))
        return lens, metal, (x, y, z + 0.28 * s)
    if kind == 'yard':
        s = scale
        # 挑臂灯：吊杆 + 搪瓷灯伞 + 透光灯罩
        metal.append(cyl(prefix + '_stem', 0.035 * s, 0.22 * s, loc=(x, y, z + 0.11 * s), segs=10,
                         material='SteelDark', bevel=0.006 * s))
        shade_prof = [(0.06 * s, 0.22 * s), (0.15 * s, 0.145 * s), (0.34 * s, 0.03 * s),
                      (0.355 * s, 0.0), (0.325 * s, 0.02 * s), (0.13 * s, 0.12 * s)]
        metal.append(lathe(prefix + '_shade', shade_prof, segs=24, loc=(x, y, z), material='SteelDark'))
        lens = lathe(prefix + '_Lens',
                     [(0.0, 0.05 * s), (0.16 * s, 0.055 * s), (0.18 * s, 0.085 * s), (0.10 * s, 0.12 * s)],
                     segs=20, loc=(x, y, z), material=lens_mat)
        return lens, metal, (x, y, z + 0.04 * s)
    # 条形灯
    s = scale
    metal.append(box(prefix + '_housing', (0.92 * s, 0.14 * s, 0.07 * s), loc=(x, y, z + 0.05 * s),
                     material='SteelDark', bevel=0.012 * s))
    lens = box(prefix + '_Lens', (0.84 * s, 0.095 * s, 0.035 * s), loc=(x, y, z - 0.008 * s),
               material=lens_mat, bevel=0.01 * s)
    return lens, metal, None


# ---------- 导出与 GLB 材质后处理 ----------
def _patch_glb(path):
    with open(path, 'rb') as f:
        data = f.read()
    magic, version, total = struct.unpack_from('<III', data, 0)
    assert magic == 0x46546C67, '不是 GLB 文件'
    offset, chunks = 12, []
    while offset < total:
        clen, ctype = struct.unpack_from('<II', data, offset)
        chunks.append((ctype, data[offset + 8:offset + 8 + clen]))
        offset += 8 + clen
    js = json.loads(chunks[0][1].decode('utf-8'))
    used_ext = set(js.get('extensionsUsed', []))
    for m in js.get('materials', []):
        info = MATERIALS.get(m.get('name'))
        if not info:
            continue
        pbr = m.setdefault('pbrMetallicRoughness', {})
        pbr['baseColorFactor'] = [round(float(c), 5) for c in info['color']] + [1.0]
        pbr['metallicFactor'] = round(float(info['metallic']), 4)
        pbr['roughnessFactor'] = round(float(info['roughness']), 4)
        m['doubleSided'] = bool(info.get('double', False))
        if info.get('emissive'):
            e = info['emissive']
            strength = info.get('emissive_strength', 1.0)
            m['emissiveFactor'] = [round(float(min(1.0, c)), 4) for c in e[:3]]
            if strength > 1.001:
                m.setdefault('extensions', {})['KHR_materials_emissive_strength'] = {
                    'emissiveStrength': round(float(strength), 3)}
                used_ext.add('KHR_materials_emissive_strength')
    if used_ext:
        js['extensionsUsed'] = sorted(used_ext)
    new_json = json.dumps(js, separators=(',', ':'), ensure_ascii=False).encode('utf-8')
    new_json += b' ' * ((4 - len(new_json) % 4) % 4)
    bin_payload = chunks[1][1] if len(chunks) > 1 else b''
    out = bytearray()
    total_len = 12 + 8 + len(new_json) + ((8 + len(bin_payload)) if bin_payload else 0)
    out += struct.pack('<III', 0x46546C67, 2, total_len)
    out += struct.pack('<II', len(new_json), 0x4E4F534A) + new_json
    if bin_payload:
        out += struct.pack('<II', len(bin_payload), 0x004E4942) + bin_payload
    with open(path, 'wb') as f:
        f.write(out)


def _round3(v):
    # 统一把 -0.0 归零，避免 manifest 出现 "-0" 影响 JSON 对比
    return [0.0 if abs(c) < 0.0005 else round(float(c), 3) for c in v]


def _update_manifest(name, entry):
    """把当前资产条目合并进 assets/world/manifest.json（供文档、契约检查与运行时查表）。"""
    path = os.path.join(OUT_DIR, 'manifest.json')
    data = {
        'version': 1,
        'generatedBy': 'blender/world_props/build.py',
        'coordinateSystem': 'glTF/Three: +X right, +Y up, +Z front (Blender -Y is front)',
        'assets': {},
    }
    if os.path.exists(path):
        try:
            with open(path, 'r', encoding='utf-8') as f:
                old = json.load(f)
            if isinstance(old.get('assets'), dict):
                data['assets'] = old['assets']
        except Exception:
            pass
    data['assets'][name] = entry
    data['assets'] = {k: data['assets'][k] for k in sorted(data['assets'])}
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write('\n')


def export_glb(name, **meta):
    """导出当前场景中所有网格与空节点到 assets/world/<name>.glb，回填材质因子并更新 manifest.json。"""
    os.makedirs(OUT_DIR, exist_ok=True)
    path = os.path.join(OUT_DIR, name + '.glb')
    bpy.ops.object.select_all(action='DESELECT')
    exported = [o for o in bpy.context.scene.objects if o.type in ('MESH', 'EMPTY')]
    for o in exported:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True, export_apply=True,
        export_yup=True, export_texcoords=True, export_normals=True, export_materials='EXPORT',
        export_cameras=False, export_lights=False, export_extras=False, export_animations=False,
    )
    _patch_glb(path)
    bpy.context.view_layer.update()
    tris = 0
    materials_used = set()
    lo = [1e9, 1e9, 1e9]
    hi = [-1e9, -1e9, -1e9]
    for o in exported:
        if o.type != 'MESH':
            continue
        o.data.calc_loop_triangles()
        tris += len(o.data.loop_triangles)
        for slot in o.material_slots:
            if slot.material:
                materials_used.add(slot.material.name)
        for v in o.data.vertices:
            w = o.matrix_world @ v.co
            pt = (w.x, w.z, -w.y)
            for i in range(3):
                lo[i] = min(lo[i], pt[i])
                hi[i] = max(hi[i], pt[i])
    nodes = sorted(o.name for o in exported)
    anchors = {o.name[7:]: _round3((o.location.x, o.location.z, -o.location.y))
               for o in exported if o.type == 'EMPTY' and o.name.startswith('Anchor_')}
    dynamic = sorted(k for k in materials_used if MATERIALS.get(k, {}).get('cloneable'))
    info = dict(ASSET_META)
    info.update(meta)
    entry = {
        'file': f'assets/world/{name}.glb',
        'bytes': os.path.getsize(path),
        'tris': tris,
        'meta': info,
        'nodes': nodes,
        'movable': list(info.get('movable', [])),
        'materials': sorted(materials_used),
        'dynamicMaterials': dynamic,
        'anchors': anchors,
        'bounds': {
            'min': _round3(lo) if tris else [0, 0, 0],
            'max': _round3(hi) if tris else [0, 0, 0],
            'size': _round3([hi[i] - lo[i] for i in range(3)]) if tris else [0, 0, 0],
        },
    }
    _update_manifest(name, entry)
    size_kb = entry['bytes'] / 1024
    print(f'[导出] {name}.glb  {size_kb:.1f} KB  三角面 {tris}  节点 {len(nodes)}  锚点 {len(anchors)}')
    return path


# ---------- 预览渲染 ----------
def _preview_world(sun_az=35.0, sun_el=42.0):
    scene = bpy.context.scene
    world = bpy.data.worlds.new('WPPreviewWorld')
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes.get('Background')
    bg.inputs['Color'].default_value = (0.34, 0.47, 0.66, 1.0)
    bg.inputs['Strength'].default_value = 0.85
    # 太阳光
    sd = bpy.data.lights.new('WPPreviewSun', 'SUN')
    sd.energy = 4.2
    sd.angle = math.radians(2.0)
    sd.color = (1.0, 0.93, 0.82)
    so = bpy.data.objects.new('WPPreviewSun', sd)
    scene.collection.objects.link(so)
    so.rotation_euler = Euler((math.radians(90 - sun_el), 0, math.radians(sun_az)), 'XYZ')
    # 补光
    ad = bpy.data.lights.new('WPPreviewFill', 'AREA')
    ad.energy = 380
    ad.size = 9.0
    ad.color = (0.68, 0.80, 1.0)
    ao = bpy.data.objects.new('WPPreviewFill', ad)
    scene.collection.objects.link(ao)
    ao.location = (-6, -7, 7)
    ao.rotation_euler = (Vector((0, 0, 1.5)) - ao.location).to_track_quat('-Z', 'Y').to_euler()
    # 沙地
    bpy.ops.mesh.primitive_plane_add(size=140, location=(0, 0, 0.0))
    ground = bpy.context.object
    ground.name = 'WPPreviewGround'
    gm = bpy.data.materials.new('WPPreviewSand')
    gm.use_nodes = True
    gb = gm.node_tree.nodes.get('Principled BSDF')
    gb.inputs['Base Color'].default_value = (*srgb('#c79a63'), 1.0)
    gb.inputs['Roughness'].default_value = 0.96
    ground.data.materials.append(gm)
    return ground


def render_views(name, views, sun_az=35.0, sun_el=42.0, res=(1280, 720), shadows=True):
    """渲染预览图：views=[{file, pos, target, lens}]，保存到 docs/previews/world/。"""
    os.makedirs(PREVIEW_DIR, exist_ok=True)
    scene = bpy.context.scene
    ground = _preview_world(sun_az, sun_el)
    cam_data = bpy.data.cameras.new('WPPreviewCam')
    cam = bpy.data.objects.new('WPPreviewCam', cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    scene.render.resolution_x, scene.render.resolution_y = res
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.film_transparent = False
    for attr, val in (('taa_render_samples', 24), ('use_gtao', True), ('use_shadows', bool(shadows))):
        try:
            setattr(scene.eevee, attr, val)
        except Exception:
            pass
    try:
        scene.view_settings.look = 'AgX - Medium High Contrast'
    except Exception:
        pass
    scene.view_settings.exposure = 0.05
    paths = []
    for v in views:
        cam_data.lens = v.get('lens', 42)
        cam.location = v['pos']
        cam.rotation_euler = (Vector(v['target']) - Vector(v['pos'])).to_track_quat('-Z', 'Y').to_euler()
        path = os.path.join(PREVIEW_DIR, v['file'])
        scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        paths.append(path)
        print('[预览]', path)
    return paths


def finish(name, views, sun_az=35.0, sun_el=42.0):
    """统一收尾：导出 GLB 后渲染预览。"""
    path = export_glb(name)
    render_views(name, views, sun_az=sun_az, sun_el=sun_el)
    return path
