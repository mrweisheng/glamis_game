"""原创越野皮卡程序化建模脚本（Blender 5.x，无界面运行）。

坐标约定：Blender 建模阶段 +X 向右、+Y 向前、+Z 向上；导出 glTF 后为 +X 向右、+Y 向上、-Z 向前。
车辆尺寸、轮心、驱动形式与关键节点保持既有物理基线；本脚本只精修外观比例、曲面、轮胎轮毂、材质和预览灯光。

运行：
  blender --background --python blender/offroad_pickup/build.py
"""
import bpy
import bmesh
import json
import math
import os
from mathutils import Vector, Matrix

ROOT = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(ROOT, '..', '..'))
OUT_GLB = os.path.join(REPO, 'assets', 'offroad_pickup', 'pickup.glb')
OUT_PHYS = os.path.join(REPO, 'assets', 'offroad_pickup', 'pickup.physics.json')
OUT_PREVIEW = os.path.join(REPO, 'docs', 'previews', 'offroad_pickup_preview.png')
OUT_PREVIEW_REAR = os.path.join(REPO, 'docs', 'previews', 'offroad_pickup_rear_preview.png')
OUT_PREVIEW_SIDE = os.path.join(REPO, 'docs', 'previews', 'offroad_pickup_side_preview.png')

# ---------- 车辆主尺寸与物理基线（米） ----------
WHEEL_R = 0.47
WHEEL_W = 0.34
FRONT_Z = 1.62
REAR_Z = -1.58
TRACK_F = 1.78
TRACK_R = 1.76
HUB_Y = WHEEL_R
CG_BLENDER = (0.0, 0.18, 0.74)
EYE = (0.34, 0.18, 1.57)
PASSENGER_EYE = (-0.34, 0.18, 1.57)

# ---------- 外观色板 ----------
BODY_COLOR = '#3b5362'
BODY_HIGHLIGHT = '#486575'
BODY_DARK = '#1d2a32'
TRIM_BLACK = '#101519'
STEEL = '#9aa5ab'
STEEL_DARK = '#46525a'
TIRE = '#0c0e10'
RIM = '#3d4a54'
CHROME = '#c7d0d5'
ORANGE = '#d7661f'
ORANGE_DARK = '#9e4519'
GLASS = '#0d1d27'
HEAD = '#fff0c2'
DRL = '#e8f5ff'
TAIL = '#a51512'
AMBER = '#ff9a2e'
BED_LINER = '#151b1f'

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
for engine in ('BLENDER_EEVEE_NEXT', 'BLENDER_EEVEE'):
    try:
        scene.render.engine = engine
        break
    except TypeError:
        continue


def srgb(hex_color):
    h = hex_color.lstrip('#')
    vals = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]

    def conv(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return tuple(conv(c) for c in vals) + (1.0,)


_mats = {}


def mat(name, color, metallic=0.0, rough=0.55, emission=None, coat=0.0):
    if name in _mats:
        return _mats[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = False
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = srgb(color)
    b.inputs['Metallic'].default_value = metallic
    b.inputs['Roughness'].default_value = rough
    if coat:
        for key in ('Coat Weight', 'Clearcoat'):
            if key in b.inputs:
                b.inputs[key].default_value = coat
                break
    if emission:
        b.inputs['Emission Color'].default_value = srgb(emission[0])
        b.inputs['Emission Strength'].default_value = emission[1]
    _mats[name] = m
    return m


MAT_BODY = mat('Pickup_Body_Paint', BODY_COLOR, metallic=0.35, rough=0.40, coat=0.12)
MAT_BODY_HI = mat('Pickup_Body_Highlight', BODY_HIGHLIGHT, metallic=0.32, rough=0.42, coat=0.10)
MAT_BODY_DARK = mat('Pickup_Body_Dark', BODY_DARK, metallic=0.10, rough=0.70)
MAT_TRIM = mat('Pickup_Trim_Black', '#151a1d', metallic=0.06, rough=0.86)
MAT_STEEL = mat('Pickup_Suspension_Steel', '#808c94', metallic=0.72, rough=0.36)
MAT_STEEL_DARK = mat('Pickup_Suspension_Dark', STEEL_DARK, metallic=0.58, rough=0.44)
MAT_TIRE = mat('Pickup_Tire_Rubber', '#171a1b', rough=0.96)
MAT_TIRE_DEEP = mat('Pickup_Tire_Deep', '#0b0d0e', rough=0.98)
MAT_RIM = mat('Pickup_Rim_Gunmetal', RIM, metallic=0.62, rough=0.38)
MAT_CHROME = mat('Pickup_Chrome', '#aeb9c0', metallic=0.82, rough=0.30)
MAT_ORANGE = mat('Pickup_Accent_Orange', ORANGE, metallic=0.22, rough=0.40, coat=0.10)
MAT_ORANGE_DARK = mat('Pickup_Accent_Dark', ORANGE_DARK, metallic=0.20, rough=0.50)
MAT_GLASS = mat('Pickup_Glass_Smoked', GLASS, metallic=0.26, rough=0.10, coat=0.30)
MAT_HEAD = mat('Pickup_Headlamp_Lens', HEAD, rough=0.18, emission=(HEAD, 0.34))
MAT_DRL = mat('Pickup_DRL_Lens', DRL, rough=0.18, emission=(DRL, 0.48))
MAT_AUX = mat('Pickup_Aux_Lamp_Lens', '#d8c08d', rough=0.22, emission=('#d8c08d', 0.16))
MAT_TAIL = mat('Pickup_Taillamp_Lens', TAIL, rough=0.24, emission=(TAIL, 0.46))
MAT_AMBER = mat('Pickup_Amber_Lens', AMBER, rough=0.24, emission=(AMBER, 0.42))
MAT_BED = mat('Pickup_Bed_Liner', BED_LINER, rough=0.88)

# ---------- 集合、根节点与基础建模工具 ----------
coll = bpy.data.collections.new('Pickup')
scene.collection.children.link(coll)
root = bpy.data.objects.new('Pickup_Root', None)
coll.objects.link(root)


def link(o, parent=None):
    for c in list(o.users_collection):
        c.objects.unlink(o)
    coll.objects.link(o)
    if parent is not None:
        o.parent = parent
    return o


def empty(name, loc=(0, 0, 0), parent=None):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = 'PLAIN_AXES'
    e.location = loc
    coll.objects.link(e)
    if parent is not None:
        e.parent = parent
    return e


def apply_mods(o):
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    for m in list(o.modifiers):
        try:
            bpy.ops.object.modifier_apply(modifier=m.name)
        except Exception:
            pass
    o.select_set(False)


def set_smooth(o, weighted=True):
    if o.type != 'MESH':
        return
    for p in o.data.polygons:
        p.use_smooth = True
    if weighted:
        try:
            mod = o.modifiers.new('WeightedNormal', 'WEIGHTED_NORMAL')
            mod.keep_sharp = True
            apply_mods(o)
        except Exception:
            pass


def add_bevel(o, width, segments=2):
    if width <= 0:
        return
    mod = o.modifiers.new('Bevel', 'BEVEL')
    mod.width = width
    mod.segments = segments
    mod.limit_method = 'ANGLE'
    try:
        apply_mods(o)
    except Exception:
        pass


def mesh_obj(name, verts, faces, material, bevel=0.0, smooth=True, weighted=True, recalc=True):
    me = bpy.data.meshes.new(name + '_mesh')
    me.from_pydata(verts, [], faces)
    me.validate()
    if recalc:
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
    me.update()
    o = bpy.data.objects.new(name, me)
    coll.objects.link(o)
    me.materials.append(material)
    add_bevel(o, bevel, 2)
    if smooth:
        set_smooth(o, weighted)
    return o


def cube(name, loc, scale, material, bevel=0.04, bevel_segments=3, parent=None, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object
    o.name = name
    o.dimensions = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(material)
    add_bevel(o, bevel, bevel_segments)
    link(o, parent)
    set_smooth(o)
    return o


def box_between(name, a, b, width, depth, material, bevel=0.02, parent=None):
    a, b = Vector(a), Vector(b)
    vec = b - a
    mid = (a + b) * 0.5
    bpy.ops.mesh.primitive_cube_add(size=1, location=mid)
    o = bpy.context.object
    o.name = name
    o.dimensions = (width, depth, vec.length)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = vec.to_track_quat('Z', 'Y')
    o.data.materials.append(material)
    add_bevel(o, bevel, 2)
    link(o, parent)
    set_smooth(o)
    return o


def cyl_between(name, a, b, radius, material, sides=14, parent=None, r2=None):
    a, b = Vector(a), Vector(b)
    vec = b - a
    mid = (a + b) * 0.5
    bpy.ops.mesh.primitive_cone_add(vertices=sides, radius1=radius, radius2=(radius if r2 is None else r2), depth=vec.length, location=mid)
    o = bpy.context.object
    o.name = name
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = vec.to_track_quat('Z', 'Y')
    o.data.materials.append(material)
    link(o, parent)
    set_smooth(o)
    return o


def cyl(name, loc, radius, depth, material, sides=28, axis='Y', parent=None, rot_extra=0.0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=sides, radius=radius, depth=depth, location=loc)
    o = bpy.context.object
    o.name = name
    if axis == 'Y':
        o.rotation_euler = (math.radians(90), 0, 0)
    elif axis == 'X':
        o.rotation_euler = (0, math.radians(90), 0)
    if rot_extra:
        o.rotation_euler.rotate_axis('Z', rot_extra)
    o.data.materials.append(material)
    link(o, parent)
    set_smooth(o)
    return o


def torus(name, loc, major, minor, material, rotation=(0, 0, 0), parent=None, major_segments=32, minor_segments=8):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, major_segments=major_segments, minor_segments=minor_segments, location=loc, rotation=rotation)
    o = bpy.context.object
    o.name = name
    o.data.materials.append(material)
    link(o, parent)
    set_smooth(o)
    return o


def torus_x(name, loc, major, minor, material, parent=None, major_segments=32, minor_segments=8):
    return torus(name, loc, major, minor, material, rotation=(0, math.pi / 2, 0), parent=parent, major_segments=major_segments, minor_segments=minor_segments)


def sphere(name, loc, scale, material, parent=None, segments=20, rings=12):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, radius=1, location=loc)
    o = bpy.context.object
    o.name = name
    o.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(material)
    link(o, parent)
    set_smooth(o)
    return o


def oriented_box(name, center, u, v, w, half, material, bevel=0.01):
    c = Vector(center)
    u, v, w = Vector(u).normalized(), Vector(v).normalized(), Vector(w).normalized()
    hu, hv, hw = half
    verts = []
    for sw in (-1, 1):
        for sv in (-1, 1):
            for su in (-1, 1):
                verts.append(tuple(c + u * (su * hu) + v * (sv * hv) + w * (sw * hw)))
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    return mesh_obj(name, verts, faces, material, bevel=bevel, smooth=True, weighted=True, recalc=True)


def oriented_quad(name, pts, material, normal_hint):
    p = [Vector(v) for v in pts]
    n = (p[1] - p[0]).cross(p[2] - p[0])
    if n.dot(Vector(normal_hint)) < 0:
        p.reverse()
    return mesh_obj(name, [tuple(v) for v in p], [(0, 1, 2, 3)], material, bevel=0.0, smooth=False, weighted=False, recalc=False)


def arch_band(name, sx, yy, z_hub, r_in, r_out, x_in, x_out, material, bevel=0.012, segments=24, a0=-0.08, a1=math.pi + 0.08):
    xa, xb = sorted((sx * x_in, sx * x_out))
    verts = []
    for i in range(segments + 1):
        ang = a0 + (a1 - a0) * i / segments
        cy, sz = math.cos(ang), math.sin(ang)
        y_in, z_in = yy + r_in * cy, z_hub + r_in * sz
        y_out, z_out = yy + r_out * cy, z_hub + r_out * sz
        verts.extend([(xa, y_in, z_in), (xb, y_in, z_in), (xb, y_out, z_out), (xa, y_out, z_out)])
    faces = []
    for i in range(segments):
        a = i * 4
        b = (i + 1) * 4
        faces.extend([
            (a + 3, a + 2, b + 2, b + 3),
            (a + 0, a + 1, b + 1, b + 0),
            (a + 0, a + 3, b + 3, b + 0),
            (a + 1, a + 2, b + 2, b + 1),
        ])
    faces.extend([(0, 1, 2, 3), (segments * 4, segments * 4 + 3, segments * 4 + 2, segments * 4 + 1)])
    return mesh_obj(name, verts, faces, material, bevel=bevel, smooth=True, weighted=True, recalc=True)


def fender_panel(name, sx, yy, y_front, y_rear, z_top, z_bot, r_arch, x_in, x_out, material, bevel=0.016, segments=32):
    """生成带真实圆弧轮拱开口的整块侧围，避免用独立半圆环遮住车身。"""
    a_low = math.asin((z_bot - HUB_Y) / r_arch)
    arc = []
    for i in range(segments + 1):
        ang = (math.pi - a_low) + (a_low - (math.pi - a_low)) * i / segments
        arc.append((yy + r_arch * math.cos(ang), HUB_Y + r_arch * math.sin(ang)))
    profile = [(y_front, z_top), (y_rear, z_top), (y_rear, z_bot)] + arc + [(y_front, z_bot)]
    xa, xb = sorted((sx * x_in, sx * x_out))
    verts = []
    for y, z in profile:
        verts.extend([(xa, y, z), (xb, y, z)])
    n = len(profile)
    faces = []
    for i in range(n):
        j = (i + 1) % n
        faces.append((2 * i, 2 * j, 2 * j + 1, 2 * i + 1))
    faces.append(tuple(2 * i for i in range(n)))
    faces.append(tuple(2 * i + 1 for i in reversed(range(n))))
    return mesh_obj(name, verts, faces, material, bevel=bevel, smooth=True, weighted=True, recalc=True)


def join(objs, name, parent=None):
    objs = [o for o in objs if o is not None]
    if not objs:
        return None
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    out = bpy.context.object
    out.name = name
    if parent is not None:
        out.parent = parent
    return out


def parent_local(o, parent):
    o.parent = parent
    o.matrix_parent_inverse = Matrix.Identity(4)
    o.matrix_local = Matrix.Identity(4)
    return o


def set_origin_midpoint(o, a, b):
    a, b = Vector(a), Vector(b)
    mid = (a + b) * 0.5
    q = (b - a).to_track_quat('Z', 'Y')
    o.matrix_world = Matrix.Translation(mid) @ q.to_matrix().to_4x4()
    o["link_a"] = tuple(a)
    o["link_b"] = tuple(b)

# ---------- 车身：精修比例的双排座舱、短货斗、轮拱与保险杠 ----------
body_parts = []

# 车架纵梁与底盘护板：只作为视觉基础，轮架节点独立保留
for sx in (-1, 1):
    body_parts.append(cube(f'frame_rail_{sx}', (sx * 0.47, 0.02, 0.72), (0.14, 4.16, 0.20), MAT_STEEL_DARK, 0.025))
body_parts.append(cube('frame_cross_front', (0, 1.45, 0.72), (1.40, 0.14, 0.15), MAT_STEEL_DARK, 0.02))
body_parts.append(cube('frame_cross_rear', (0, -1.48, 0.72), (1.38, 0.14, 0.15), MAT_STEEL_DARK, 0.02))
body_parts.append(cube('fuel_tank', (0, -0.24, 0.70), (0.72, 0.78, 0.16), MAT_TRIM, 0.04))
body_parts.append(cube('skid_center', (0, 1.78, 0.72), (1.22, 0.52, 0.075), MAT_STEEL, 0.028, rot=(math.radians(7), 0, 0)))
body_parts.append(cube('skid_rear', (0, -1.90, 0.76), (1.08, 0.47, 0.075), MAT_STEEL_DARK, 0.025, rot=(math.radians(-8), 0, 0)))

# 主车身下体：中央核心收窄到车轮内侧，把四个轮拱位置真正让出来
body_parts.append(cube('body_lower_center', (0, -0.10, 1.025), (1.44, 3.70, 0.45), MAT_BODY, 0.085, bevel_segments=4))
for sx in (-1, 1):
    body_parts.append(cube(f'body_sill_{sx}', (sx * 0.915, 0.00, 0.875), (0.13, 2.10, 0.17), MAT_BODY_DARK, 0.040, bevel_segments=4))
    body_parts.append(cube(f'cab_lower_side_{sx}', (sx * 0.825, 0.06, 1.035), (0.145, 1.46, 0.47), MAT_BODY, 0.045, bevel_segments=4))

# 引擎盖：前低后高，中央有隆起折线
body_parts.append(cube('hood_main', (0, 1.47, 1.32), (1.67, 1.08, 0.16), MAT_BODY, 0.085, bevel_segments=4, rot=(math.radians(-3.6), 0, 0)))
body_parts.append(cube('hood_center', (0, 1.46, 1.405), (0.78, 0.92, 0.055), MAT_BODY_HI, 0.065, bevel_segments=4, rot=(math.radians(-3.6), 0, 0)))
for sx in (-1, 1):
    body_parts.append(cube(f'hood_crease_{sx}', (sx * 0.48, 1.42, 1.405), (0.040, 0.82, 0.030), MAT_BODY_DARK, 0.012, rot=(math.radians(-3.6), 0, 0)))
    body_parts.append(cube(f'hood_vent_{sx}', (sx * 0.44, 1.62, 1.425), (0.24, 0.12, 0.025), MAT_TRIM, 0.008, rot=(math.radians(-3.6), 0, 0)))
for i in range(4):
    body_parts.append(cube(f'hood_vent_slat_{i}', (-0.44, 1.565 + i * 0.035, 1.447 - i * 0.002), (0.21, 0.012, 0.015), MAT_STEEL_DARK, 0.004, rot=(math.radians(-3.6), 0, 0)))
    body_parts.append(cube(f'hood_vent_slat_r_{i}', (0.44, 1.565 + i * 0.035, 1.447 - i * 0.002), (0.21, 0.012, 0.015), MAT_STEEL_DARK, 0.004, rot=(math.radians(-3.6), 0, 0)))

# 前翼子板：整块侧围带真实圆弧轮拱开口，轮眉只是贴合开口的薄外扩唇
for sx in (-1, 1):
    body_parts.append(fender_panel(f'front_fender_side_{sx}', sx, FRONT_Z, 2.11, 0.80, 1.325, 0.79, 0.535, 0.765, 0.985, MAT_BODY, 0.016))
    body_parts.append(arch_band(f'front_wheel_well_{sx}', sx, FRONT_Z, HUB_Y, 0.478, 0.535, 0.735, 0.968, MAT_TRIM, 0.004, 32, 0.0, math.pi))
    body_parts.append(arch_band(f'front_fender_flare_{sx}', sx, FRONT_Z, HUB_Y, 0.517, 0.575, 0.950, 1.055, MAT_BODY, 0.014, 32, 0.03, math.pi - 0.03))
    body_parts.append(cube(f'front_marker_{sx}', (sx * 0.996, 2.01, 1.235), (0.030, 0.16, 0.060), MAT_AMBER, 0.018))

# 发动机舱前端、格栅与灯具：圆形反光碗放大，DRL 与转向灯保留层级
body_parts.append(cube('front_fascia', (0, 2.135, 1.18), (1.73, 0.12, 0.48), MAT_BODY, 0.065, bevel_segments=4))
body_parts.append(cube('grille_recess', (0, 2.205, 1.285), (0.86, 0.045, 0.275), MAT_TRIM, 0.030, bevel_segments=3))
for i in range(7):
    body_parts.append(cube(f'grille_bar_{i}', (-0.36 + i * 0.12, 2.234, 1.285), (0.055, 0.030, 0.27), MAT_STEEL_DARK, 0.012))
body_parts.append(cube('grille_center_badge', (0, 2.247, 1.285), (0.105, 0.022, 0.072), MAT_ORANGE, 0.020))
for sx in (-1, 1):
    body_parts.append(cube(f'headlamp_housing_{sx}', (sx * 0.645, 2.205, 1.295), (0.36, 0.055, 0.235), MAT_TRIM, 0.060, bevel_segments=4))
    body_parts.append(cyl(f'headlamp_reflector_{sx}', (sx * 0.610, 2.246, 1.300), 0.094, 0.022, MAT_STEEL, 28, axis='Y'))
    body_parts.append(cyl(f'headlamp_lens_{sx}', (sx * 0.610, 2.258, 1.300), 0.064, 0.016, MAT_HEAD, 28, axis='Y'))
    body_parts.append(cyl(f'headlamp_projector_{sx}', (sx * 0.610, 2.267, 1.300), 0.030, 0.010, MAT_CHROME, 20, axis='Y'))
    body_parts.append(cube(f'headlamp_drl_{sx}', (sx * 0.766, 2.248, 1.305), (0.026, 0.022, 0.140), MAT_DRL, 0.010))
    body_parts.append(cube(f'headlamp_amber_{sx}', (sx * 0.770, 2.242, 1.205), (0.082, 0.024, 0.035), MAT_AMBER, 0.012))

# 前保险杠、护杠与拖车钩：保留硬派工具感，但不加入玩法系统
body_parts.append(cube('front_bumper_center', (0, 2.270, 0.865), (1.080, 0.19, 0.19), MAT_STEEL_DARK, 0.060, bevel_segments=4))
for sx in (-1, 1):
    body_parts.append(cube(f'front_bumper_end_{sx}', (sx * 0.755, 2.255, 0.885), (0.40, 0.18, 0.18), MAT_STEEL_DARK, 0.060, bevel_segments=4))
    body_parts.append(cyl_between(f'front_bumper_upright_{sx}', (sx * 0.64, 2.315, 0.82), (sx * 0.64, 2.30, 1.13), 0.036, MAT_STEEL_DARK, 12))
    body_parts.append(cyl_between(f'front_hoop_top_{sx}', (sx * 0.64, 2.30, 1.13), (sx * 0.32, 2.275, 1.155), 0.032, MAT_STEEL_DARK, 12))
body_parts.append(cyl_between('front_hoop_cross', (-0.32, 2.275, 1.155), (0.32, 2.275, 1.155), 0.032, MAT_STEEL_DARK, 12))
for sx in (-1, 1):
    body_parts.append(cube(f'front_bumper_light_{sx}', (sx * 0.735, 2.360, 0.885), (0.105, 0.022, 0.055), MAT_AMBER, 0.012))
    body_parts.append(cube(f'front_bumper_skid_cap_{sx}', (sx * 0.54, 2.370, 0.985), (0.13, 0.028, 0.070), MAT_STEEL, 0.016))

# 双排座舱：车顶与下车身同宽，A/B/C 柱落到车窗框上，玻璃收在立柱内侧
body_parts.append(cube('cab_lower', (0, 0.08, 1.33), (1.79, 1.46, 0.50), MAT_BODY, 0.075, bevel_segments=4))
body_parts.append(cube('cab_roof', (0, 0.08, 1.995), (1.78, 1.28, 0.105), MAT_BODY_DARK, 0.095, bevel_segments=4))
# 深色哑光顶棚配车身同色冲压加强筋，避免高光发白和全景天窗错觉
body_parts.append(cube('roof_center_panel', (0, 0.08, 2.052), (1.16, 1.08, 0.018), MAT_BODY_DARK, 0.028))
for i, x in enumerate((-0.35, 0.0, 0.35)):
    body_parts.append(cube(f'roof_stamp_rib_{i}', (x, 0.08, 2.066), (0.070, 0.98, 0.014), MAT_BODY_DARK, 0.016))
for sx in (-1, 1):
    body_parts.append(cube(f'roof_drip_rail_{sx}', (sx * 0.882, 0.075, 1.942), (0.045, 1.25, 0.040), MAT_TRIM, 0.014))
    body_parts.append(cube(f'side_belt_trim_{sx}', (sx * 0.902, 0.075, 1.568), (0.022, 1.255, 0.038), MAT_TRIM, 0.010))
    body_parts.append(cyl_between(f'pillar_a_{sx}', (sx * 0.900, 0.800, 1.30), (sx * 0.875, 0.675, 1.985), 0.038, MAT_BODY_DARK, 14))
    body_parts.append(cyl_between(f'pillar_b_{sx}', (sx * 0.902, 0.075, 1.30), (sx * 0.878, 0.075, 1.985), 0.040, MAT_BODY_DARK, 14))
    body_parts.append(cyl_between(f'pillar_c_{sx}', (sx * 0.900, -0.650, 1.30), (sx * 0.876, -0.535, 1.985), 0.048, MAT_BODY_DARK, 14))
    body_parts.append(oriented_quad(f'side_window_front_{sx}', [
        (sx * 0.887, 0.755, 1.575), (sx * 0.887, 0.668, 1.925),
        (sx * 0.887, 0.092, 1.925), (sx * 0.887, 0.092, 1.575),
    ], MAT_GLASS, (sx, 0, 0)))
    body_parts.append(oriented_quad(f'side_window_rear_{sx}', [
        (sx * 0.887, 0.058, 1.575), (sx * 0.887, 0.058, 1.925),
        (sx * 0.887, -0.535, 1.925), (sx * 0.887, -0.610, 1.575),
    ], MAT_GLASS, (sx, 0, 0)))
    body_parts.append(cube(f'door_seam_front_{sx}', (sx * 0.906, 0.075, 1.25), (0.012, 0.018, 0.50), MAT_TRIM, 0.004))
    body_parts.append(cube(f'door_seam_lower_{sx}', (sx * 0.906, 0.02, 1.015), (0.012, 1.20, 0.016), MAT_TRIM, 0.004))
    body_parts.append(cube(f'door_handle_{sx}', (sx * 0.925, 0.245, 1.345), (0.040, 0.20, 0.047), MAT_CHROME, 0.014))
    body_parts.append(cube(f'mirror_cap_{sx}', (sx * 1.02, 0.785, 1.59), (0.20, 0.13, 0.14), MAT_BODY_DARK, 0.045, bevel_segments=4))
    body_parts.append(cube(f'mirror_glass_{sx}', (sx * 0.925, 0.785, 1.59), (0.025, 0.105, 0.105), MAT_GLASS, 0.012, rot=(math.radians(0), 0, math.radians(8 if sx > 0 else -8))))
    body_parts.append(cyl_between(f'mirror_arm_{sx}', (sx * 0.825, 0.79, 1.56), (sx * 0.97, 0.785, 1.59), 0.028, MAT_TRIM, 10))

# 前挡风玻璃、后窗与车顶接缝：全部并入 Chassis_Mesh，避免出现悬浮玻璃
body_parts.append(oriented_quad('windshield_gasket', [(-0.855, 0.945, 1.375), (0.855, 0.945, 1.375), (0.825, 0.665, 1.980), (-0.825, 0.665, 1.980)], MAT_TRIM, (0, 1, 0.5)))
body_parts.append(oriented_quad('windshield', [(-0.820, 0.925, 1.415), (0.820, 0.925, 1.415), (0.790, 0.690, 1.948), (-0.790, 0.690, 1.948)], MAT_GLASS, (0, 1, 0.5)))
body_parts.append(oriented_quad('windshield_top_trim', [(-0.800, 0.675, 1.930), (0.800, 0.675, 1.930), (0.770, 0.630, 1.985), (-0.770, 0.630, 1.985)], MAT_BODY_DARK, (0, 0, 1)))
body_parts.append(oriented_quad('rear_window_gasket', [(-0.790, -0.660, 1.410), (0.790, -0.660, 1.410), (0.790, -0.575, 1.955), (-0.790, -0.575, 1.955)], MAT_TRIM, (0, -1, 0.5)))
body_parts.append(oriented_quad('rear_window', [(-0.750, -0.662, 1.440), (0.750, -0.662, 1.440), (0.750, -0.585, 1.925), (-0.750, -0.585, 1.925)], MAT_GLASS, (0, -1, 0.5)))
body_parts.append(cube('wiper_left', (-0.20, 0.915, 1.52), (0.48, 0.018, 0.022), MAT_TRIM, 0.006, rot=(math.radians(0), math.radians(-10), math.radians(58))))
body_parts.append(cube('wiper_right', (0.20, 0.915, 1.52), (0.48, 0.018, 0.022), MAT_TRIM, 0.006, rot=(math.radians(0), math.radians(-10), math.radians(122))))

# 货斗：翼子板直接承接货斗下半段，上半段围板与轮拱外表面齐平，不再叠出一块补丁
body_parts.append(cube('bed_floor', (0, -1.56, 1.17), (1.72, 1.88, 0.105), MAT_BED, 0.035))
for sx in (-1, 1):
    body_parts.append(cube(f'bed_wall_outer_{sx}', (sx * 0.845, -1.55, 1.468), (0.14, 1.96, 0.285), MAT_BODY, 0.048, bevel_segments=4))
    body_parts.append(cube(f'bed_cap_{sx}', (sx * 0.915, -1.55, 1.610), (0.160, 1.96, 0.050), MAT_BODY_DARK, 0.022))
    body_parts.append(cube(f'bed_wall_inner_{sx}', (sx * 0.815, -1.55, 1.405), (0.045, 1.84, 0.37), MAT_BED, 0.018))
    body_parts.append(cube(f'bed_tie_down_{sx}', (sx * 0.990, -0.84, 1.46), (0.04, 0.10, 0.06), MAT_STEEL, 0.012))
    body_parts.append(cube(f'bed_tie_down_rear_{sx}', (sx * 0.990, -2.24, 1.46), (0.04, 0.10, 0.06), MAT_STEEL, 0.012))
body_parts.append(cube('bed_front_wall', (0, -0.675, 1.37), (1.73, 0.11, 0.48), MAT_BODY_DARK, 0.045))
body_parts.append(cube('tailgate', (0, -2.495, 1.39), (1.72, 0.105, 0.43), MAT_BODY, 0.050, bevel_segments=4))
body_parts.append(cube('tailgate_cap', (0, -2.495, 1.61), (1.73, 0.13, 0.050), MAT_BODY_DARK, 0.020))
body_parts.append(cube('tailgate_stamp_upper', (0, -2.556, 1.46), (1.24, 0.025, 0.055), MAT_BODY_HI, 0.012))
body_parts.append(cube('tailgate_stamp_lower', (0, -2.556, 1.32), (1.24, 0.025, 0.055), MAT_BODY_HI, 0.012))
body_parts.append(cube('tailgate_handle_well', (0, -2.56, 1.525), (0.46, 0.030, 0.085), MAT_TRIM, 0.018))
body_parts.append(cube('tailgate_handle', (0, -2.578, 1.525), (0.28, 0.030, 0.042), MAT_STEEL, 0.012))

# 后轮拱、尾灯腔与后保险杠
for sx in (-1, 1):
    body_parts.append(fender_panel(f'rear_fender_side_{sx}', sx, REAR_Z, -0.72, -2.50, 1.325, 0.79, 0.535, 0.765, 0.985, MAT_BODY, 0.016))
    body_parts.append(arch_band(f'rear_wheel_well_{sx}', sx, REAR_Z, HUB_Y, 0.478, 0.535, 0.735, 0.968, MAT_TRIM, 0.004, 32, 0.0, math.pi))
    body_parts.append(arch_band(f'rear_fender_flare_{sx}', sx, REAR_Z, HUB_Y, 0.517, 0.575, 0.950, 1.045, MAT_BODY, 0.014, 32, 0.03, math.pi - 0.03))
    body_parts.append(cube(f'taillamp_housing_{sx}', (sx * 0.802, -2.565, 1.40), (0.235, 0.050, 0.34), MAT_TRIM, 0.045, bevel_segments=4))
    body_parts.append(cube(f'taillamp_lens_{sx}', (sx * 0.802, -2.595, 1.40), (0.155, 0.028, 0.26), MAT_TAIL, 0.035))
    body_parts.append(cube(f'taillamp_amber_{sx}', (sx * 0.802, -2.608, 1.49), (0.13, 0.018, 0.045), MAT_AMBER, 0.014))
    body_parts.append(cube(f'rear_bumper_end_{sx}', (sx * 0.785, -2.530, 0.905), (0.40, 0.18, 0.17), MAT_STEEL_DARK, 0.055, bevel_segments=4))
    body_parts.append(cube(f'rear_step_pad_{sx}', (sx * 0.78, -2.584, 1.025), (0.28, 0.11, 0.035), MAT_TRIM, 0.014))
body_parts.append(cube('rear_bumper_center', (0, -2.550, 0.885), (1.08, 0.18, 0.17), MAT_STEEL_DARK, 0.055, bevel_segments=4))

# 侧踏板：圆管加软胶踏面，减少方块感
for sx in (-1, 1):
    body_parts.append(cyl_between(f'side_step_tube_{sx}', (sx * 1.005, -0.92, 0.67), (sx * 1.005, 0.86, 0.67), 0.055, MAT_STEEL_DARK, 12))
    for j in range(4):
        y = -0.74 + j * 0.46
        body_parts.append(cube(f'side_step_pad_{sx}_{j}', (sx * 1.008, y, 0.724), (0.16, 0.34, 0.030), MAT_TRIM, 0.012))
    for j in range(3):
        y = -0.70 + j * 0.68
        body_parts.append(cyl_between(f'side_step_bracket_{sx}_{j}', (sx * 0.83, y, 0.81), (sx * 1.00, y, 0.69), 0.035, MAT_STEEL_DARK, 10))
    # 橙色腰线贴合车门蒙皮，后段延伸到货斗侧围
    body_parts.append(cube(f'side_accent_front_{sx}', (sx * 0.906, 0.45, 1.205), (0.014, 0.58, 0.050), MAT_ORANGE, 0.008))
    body_parts.append(cube(f'side_accent_rear_{sx}', (sx * 0.906, -0.25, 1.205), (0.014, 0.76, 0.050), MAT_ORANGE, 0.008))
    body_parts.append(cube(f'side_accent_dark_{sx}', (sx * 0.992, -1.02, 1.205), (0.014, 0.55, 0.050), MAT_ORANGE_DARK, 0.008))

# 车顶行李架与四盏射灯：低矮支架、独立灯壳和透镜，避免发光团
body_parts.append(cube('roof_rack_front', (0, 0.555, 2.085), (1.38, 0.055, 0.055), MAT_TRIM, 0.018))
body_parts.append(cube('roof_rack_rear', (0, -0.405, 2.085), (1.38, 0.055, 0.055), MAT_TRIM, 0.018))
for sx in (-1, 1):
    body_parts.append(cube(f'roof_rack_side_{sx}', (sx * 0.665, 0.075, 2.085), (0.055, 1.01, 0.055), MAT_TRIM, 0.018))
    body_parts.append(cube(f'roof_rack_foot_front_{sx}', (sx * 0.665, 0.50, 2.055), (0.075, 0.09, 0.055), MAT_TRIM, 0.015))
    body_parts.append(cube(f'roof_rack_foot_rear_{sx}', (sx * 0.665, -0.35, 2.055), (0.075, 0.09, 0.055), MAT_TRIM, 0.015))
for i, x in enumerate((-0.45, -0.15, 0.15, 0.45)):
    body_parts.append(cube(f'roof_lamp_mount_{i}', (x, 0.565, 2.105), (0.10, 0.10, 0.05), MAT_TRIM, 0.012))
    body_parts.append(cyl(f'roof_lamp_housing_{i}', (x, 0.675, 2.165), 0.077, 0.12, MAT_TRIM, 22, axis='Y'))
    body_parts.append(cyl(f'roof_lamp_bezel_{i}', (x, 0.742, 2.165), 0.082, 0.025, MAT_STEEL_DARK, 22, axis='Y'))
    body_parts.append(cyl(f'roof_lamp_lens_{i}', (x, 0.758, 2.165), 0.052, 0.018, MAT_AUX, 22, axis='Y'))
    body_parts.append(torus_x(f'roof_lamp_ring_{i}', (x, 0.752, 2.165), 0.058, 0.007, MAT_STEEL_DARK, major_segments=22, minor_segments=6))

# 内饰：只保留能透过玻璃读到的结构
body_parts.append(cube('dashboard', (0, 0.785, 1.50), (1.48, 0.22, 0.18), MAT_BODY_DARK, 0.04))
body_parts.append(cube('dashboard_trim', (0, 0.675, 1.54), (1.18, 0.035, 0.055), MAT_STEEL_DARK, 0.012))
body_parts.append(cube('center_console', (0, 0.265, 1.37), (0.29, 0.75, 0.30), MAT_TRIM, 0.04))
for sx in (-1, 1):
    body_parts.append(cube(f'seat_cushion_{sx}', (sx * 0.42, 0.09, 1.45), (0.47, 0.52, 0.30), MAT_TRIM, 0.075, bevel_segments=4))
    body_parts.append(cube(f'seat_back_{sx}', (sx * 0.42, -0.22, 1.69), (0.47, 0.16, 0.56), MAT_TRIM, 0.065, bevel_segments=4, rot=(math.radians(11), 0, 0)))
body_parts.append(cyl_between('steering_column', (0.38, 0.77, 1.54), (0.38, 0.61, 1.63), 0.035, MAT_STEEL_DARK, 12))

chassis = join(body_parts, 'Chassis_Mesh')
link(chassis, root)
chassis["role"] = "vehicle_body"

# ---------- 四个独立车轮：环形轮胎、交错胎块、内凹轮辋与六孔轮毂 ----------
wheel_nodes = {}
for c, sx, yy, track in [('FL', -1, FRONT_Z, TRACK_F), ('FR', 1, FRONT_Z, TRACK_F), ('RL', -1, REAR_Z, TRACK_R), ('RR', 1, REAR_Z, TRACK_R)]:
    cx = sx * track * 0.5
    node = empty('Wheel_' + c, (cx, yy, HUB_Y), parent=root)
    wheel_nodes[c] = node
    parts = []

    # 胎体：环形胎侧与胎肩，胎块略微高出胎面但不超过 0.94 m 外径包络
    parts.append(torus_x('tire_carcass_' + c, (0, 0, 0), WHEEL_R - 0.112, 0.094, MAT_TIRE, major_segments=48, minor_segments=12))
    parts.append(torus_x('tire_shoulder_in_' + c, (sx * 0.110, 0, 0), WHEEL_R - 0.093, 0.052, MAT_TIRE, major_segments=44, minor_segments=8))
    parts.append(torus_x('tire_shoulder_out_' + c, (-sx * 0.110, 0, 0), WHEEL_R - 0.093, 0.052, MAT_TIRE, major_segments=44, minor_segments=8))

    # 三排交错全地形胎块：提高到 32 节，花纹更细密，最外沿严格落在 0.47 m 半径上
    for row, (xoff, yaw) in enumerate(((-0.110, math.radians(-12)), (0.0, 0.0), (0.110, math.radians(12)))):
        for k in range(32):
            ang = 2 * math.pi * k / 32 + row * math.pi / 96
            radial = Vector((0, math.cos(ang), math.sin(ang)))
            tangent = Vector((0, -math.sin(ang), math.cos(ang)))
            tan_dir = tangent * math.cos(yaw) + radial * math.sin(yaw)
            rad_dir = radial * math.cos(yaw) - tangent * math.sin(yaw)
            center = Vector((xoff, 0, 0)) + radial * 0.452
            parts.append(oriented_box(
                f'tread_{c}_{row}_{k}', center, (1, 0, 0), tan_dir, rad_dir,
                (0.055, 0.037, 0.017), MAT_TIRE_DEEP, bevel=0.006,
            ))

    # 轮辋：枪灰色桶身与胎唇，外唇略外移，所有部件仍收在 0.34 m 胎宽内
    outer_x = sx * 0.135
    parts.append(cyl('rim_barrel_' + c, (0, 0, 0), 0.305, 0.270, MAT_RIM, 36, axis='X'))
    parts.append(cyl('rim_inner_disc_' + c, (-sx * 0.080, 0, 0), 0.255, 0.025, MAT_STEEL_DARK, 32, axis='X'))
    parts.append(torus_x('rim_lip_outer_' + c, (outer_x, 0, 0), 0.262, 0.019, MAT_RIM, major_segments=36, minor_segments=8))
    parts.append(torus_x('rim_lip_bead_' + c, (-outer_x, 0, 0), 0.272, 0.020, MAT_STEEL_DARK, major_segments=36, minor_segments=8))

    # 六辐轮毂：辐条与轮圈齐平，不再伸出胎侧之外
    spoke_x = outer_x - sx * 0.010
    for k in range(6):
        ang = k * math.pi / 3 + math.pi / 6
        radial = Vector((0, math.cos(ang), math.sin(ang)))
        tangent = Vector((0, -math.sin(ang), math.cos(ang)))
        center = Vector((spoke_x, 0, 0)) + radial * 0.160
        parts.append(oriented_box(
            f'spoke_{c}_{k}', center, radial, tangent, (1, 0, 0),
            (0.085, 0.031, 0.012), MAT_RIM, bevel=0.006,
        ))

    # 刹车盘、卡钳、中央轮毂、六颗螺栓和橙色中心盖
    parts.append(cyl('brake_disc_' + c, (sx * 0.025, 0, 0), 0.170, 0.018, MAT_TRIM, 30, axis='X'))
    caliper_ang = 0.62
    caliper_rad = Vector((0, math.cos(caliper_ang), math.sin(caliper_ang)))
    caliper_tan = Vector((0, -math.sin(caliper_ang), math.cos(caliper_ang)))
    parts.append(oriented_box(
        f'caliper_{c}', Vector((sx * 0.042, 0, 0)) + caliper_rad * 0.175,
        caliper_rad, caliper_tan, (1, 0, 0), (0.055, 0.045, 0.045), MAT_ORANGE_DARK, bevel=0.015,
    ))
    parts.append(cyl('hub_' + c, (outer_x, 0, 0), 0.094, 0.050, MAT_RIM, 24, axis='X'))
    for k in range(6):
        ang = k * math.pi / 3
        lug = Vector((outer_x + sx * 0.020, math.cos(ang) * 0.064, math.sin(ang) * 0.064))
        parts.append(oriented_box(f'lug_{c}_{k}', lug, (0, 1, 0), (0, 0, 1), (1, 0, 0), (0.014, 0.014, 0.010), MAT_STEEL, bevel=0.004))
    parts.append(cyl('cap_' + c, (outer_x + sx * 0.018, 0, 0), 0.044, 0.020, MAT_ORANGE, 18, axis='X'))

    joined = join(parts, 'Wheel_' + c + '_Mesh')
    # 合并后活动胎体仍带着绕 Y 轴 90° 的旋转；先烘焙进网格，再清空变换。
    # 否则直接重置 matrix_local 会把整个车轮恢复成水平放置。
    joined.data.transform(joined.matrix_world)
    joined.matrix_world = Matrix.Identity(4)
    joined.parent = node
    joined.matrix_parent_inverse = Matrix.Identity(4)
    joined.matrix_local = Matrix.Identity(4)
    link(joined, node)

    # 导出前硬校验：轮宽沿 X，轮面必须在 Y/Z 平面内竖直朝向地面
    mesh_points = [v.co for v in joined.data.vertices]
    size_x = max(v.x for v in mesh_points) - min(v.x for v in mesh_points)
    size_y = max(v.y for v in mesh_points) - min(v.y for v in mesh_points)
    size_z = max(v.z for v in mesh_points) - min(v.z for v in mesh_points)
    wheel_ok = (
        size_y > size_x * 1.8
        and size_z > size_x * 1.8
        and abs(size_y - size_z) < 0.08
        and 0.28 < size_x < 0.40
        and 0.88 < size_y < 1.00
        and 0.88 < size_z < 1.00
    )
    if not wheel_ok:
        raise RuntimeError(
            f'车轮 {c} 朝向校验失败：X={size_x:.3f} m, Y={size_y:.3f} m, Z={size_z:.3f} m；'
            '应为轮宽沿 X、直径沿 Y/Z 的竖直轮面'
        )
    print(f'车轮 {c} 校验通过：宽 {size_x:.3f} m，直径 Y/Z {size_y:.3f}/{size_z:.3f} m')
    node["radius"] = WHEEL_R
    node["width"] = WHEEL_W
    node["steer"] = c[0] == 'F'
    node["drive"] = True

# ---------- 转向节、悬挂链接与减震节点：沿用既有物理节点命名与安装点 ----------
uprights = {}
for c, sx, yy in [('FL', -1, FRONT_Z), ('FR', 1, FRONT_Z), ('RL', -1, REAR_Z), ('RR', 1, REAR_Z)]:
    cx = sx * (TRACK_F if c[0] == 'F' else TRACK_R) * 0.5
    u = empty('Upright_' + c, (cx, yy, HUB_Y), parent=root)
    # 轮架视觉体用局部原点，让物理节点继续保持原有世界坐标
    part = cube('upright_body_' + c, (0, 0, 0), (0.135, 0.22, 0.245), MAT_STEEL, 0.028, parent=u)
    parent_local(part, u)
    part2 = cyl('upright_pin_' + c, (0, 0, 0), 0.083, 0.31, MAT_STEEL_DARK, 16, axis='X', parent=u)
    parent_local(part2, u)
    uprights[c] = u

links = []
shocks = []


def add_link(name, wheel, a, b, shock=False):
    r = 0.050 if shock else 0.040
    part = cyl_between(name, a, b, r, MAT_STEEL_DARK if shock else MAT_STEEL, 14)
    set_origin_midpoint(part, a, b)
    part.parent = root
    part.matrix_parent_inverse = root.matrix_world.inverted()
    data = {'node': name, 'wheel': wheel, 'a': a, 'b': b}
    (shocks if shock else links).append(data)
    return part


corners = [('FL', -1, FRONT_Z, TRACK_F), ('FR', 1, FRONT_Z, TRACK_F), ('RL', -1, REAR_Z, TRACK_R), ('RR', 1, REAR_Z, TRACK_R)]
for c, sx, yy, track in corners:
    hub = (sx * track * 0.5, yy, HUB_Y)
    inner_x = 0.55 * sx
    add_link(f'Link_{c}_Lower_0', c, (inner_x, yy - 0.34, 0.56), (hub[0] - sx * 0.18, yy, 0.61))
    add_link(f'Link_{c}_Lower_2', c, (inner_x, yy + 0.34, 0.56), (hub[0] - sx * 0.18, yy, 0.61))
    add_link(f'Link_{c}_Upper_0', c, (inner_x * 0.95, yy - 0.25, 0.91), (hub[0] - sx * 0.18, yy, 0.91))
    if c[0] == 'R':
        add_link(f'Link_{c}_Upper_2', c, (inner_x * 0.95, yy + 0.25, 0.91), (hub[0] - sx * 0.18, yy, 0.91))
    if c[0] == 'F':
        add_link(f'TieRod_{c}', c, (sx * 0.34, yy - 0.26, 0.82), (hub[0] - sx * 0.12, yy - 0.34, 0.79))
    add_link(f'Halfshaft_{c}', c, (sx * 0.18, yy, HUB_Y), (hub[0] - sx * 0.24, yy, HUB_Y))
    add_link(f'Shock_{c}', c, (sx * 0.62, yy - 0.12, 1.30), (hub[0] - sx * 0.20, yy, 0.57), shock=True)
    if c[0] == 'F':
        add_link(f'Shock_{c}_2', c, (sx * 0.72, yy + 0.22, 1.28), (hub[0] - sx * 0.11, yy + 0.12, 0.64), shock=True)

# ---------- 方向盘 ----------
steer_pos = (0.38, 0.84, 1.59)
steer_empty = empty('SteeringWheel', steer_pos, parent=root)
steer_mesh = torus('steering_wheel_mesh', (0, 0, 0), 0.165, 0.020, MAT_TRIM, rotation=(0, 0, 0), parent=steer_empty, major_segments=28, minor_segments=8)
steer_mesh.rotation_euler = (math.radians(72), 0, 0)
parent_local(steer_mesh, steer_empty)
# 三条辐条组成轮毂，方向盘节点仍可被游戏单独旋转
# 三条辐条：先建成一个独立网格，再与方向盘网格合并，保持 SteeringWheel 可单独旋转
steer_parts = [steer_mesh]
for k in range(3):
    ang = k * 2 * math.pi / 3 + math.pi / 2
    a = Vector((math.cos(ang) * 0.035, math.sin(ang) * 0.035, 0.0))
    b = Vector((math.cos(ang) * 0.155, math.sin(ang) * 0.155, 0.0))
    steer_parts.append(cyl_between(f'steer_spoke_{k}', a, b, 0.018, MAT_STEEL_DARK, 10))
steer_joined = join(steer_parts, 'SteeringWheel_Mesh')
steer_joined.data.transform(Matrix.Rotation(math.radians(72), 4, 'X'))
parent_local(steer_joined, steer_empty)

# ---------- 视点、镜头与灯光节点 ----------
empty('DriverEye', (EYE[0], EYE[1], EYE[2]), parent=root)
empty('PassengerEye', (PASSENGER_EYE[0], PASSENGER_EYE[1], PASSENGER_EYE[2]), parent=root)
empty('CenterOfMass', (CG_BLENDER[0], CG_BLENDER[1], CG_BLENDER[2]), parent=root)
empty('CameraChase', (0, -6.7, 3.1), parent=root)

head_names, tail_names = [], []
for sx in (-1, 1):
    h = empty('HeadLamp_' + ('L' if sx < 0 else 'R'), (sx * 0.61, 2.255, 1.295), parent=root)
    t = empty('TailLamp_' + ('L' if sx < 0 else 'R'), (sx * 0.802, -2.61, 1.40), parent=root)
    h.matrix_parent_inverse = Matrix.Identity(4)
    t.matrix_parent_inverse = Matrix.Identity(4)
    head_names.append(h.name)
    tail_names.append(t.name)

# 车顶灯条：保留 LightBar 节点，游戏可用它控制射灯亮度
lb_parts = []
for i, x in enumerate((-0.45, -0.15, 0.15, 0.45)):
    lb_parts.append(cyl(f'lightbar_lens_{i}', (x, 0.758, 2.165), 0.061, 0.018, MAT_DRL, 22, axis='Y'))
lb = join(lb_parts, 'LightBar')
link(lb, root)

# 清理场景集合外对象
for o in list(scene.collection.objects):
    if o not in coll.objects.values():
        try:
            scene.collection.objects.unlink(o)
        except Exception:
            pass

# ---------- 物理节点清单输出（不改既有物理字段） ----------
def gl_point(p):
    return [round(p[0], 4), round(p[2], 4), round(-p[1], 4)]


def gl_link(d):
    return {'node': d['node'], 'wheel': d['wheel'], 'a': gl_point(d['a']), 'b': gl_point(d['b'])}

coords_links = [gl_link(d) for d in links]
coords_shocks = [gl_link(d) for d in shocks]
wheels_json = []
for c, sx, yy, track in corners:
    wheels_json.append({
        'name': c, 'node': 'Wheel_' + c,
        'center': gl_point((sx * track * 0.5, yy, HUB_Y)),
        'radius': WHEEL_R, 'width': WHEEL_W,
        'steer': c[0] == 'F', 'drive': True,
        'rest_length': 0.55, 'travel': 0.70,
    })

physics = {
    'units': 'meters',
    'coordinates': 'glTF: +X right, +Y up, -Z forward',
    'name': '原创越野皮卡',
    'model': 'offroad_pickup',
    'mass_kg': 2150,
    'wheelbase_m': round(FRONT_Z - REAR_Z, 3),
    'track_front_m': TRACK_F,
    'track_rear_m': TRACK_R,
    'length_m': 5.28,
    'width_m': 2.12,
    'height_m': 2.35,
    'inertia_box': {'height': 1.55, 'length': 5.28, 'width': 2.12},
    'bump_m': 0.38,
    'droop_m': 0.32,
    'engine_torque_nm': 780,
    'wheels': wheels_json,
    'links': coords_links,
    'shocks': coords_shocks,
    'driver_eye': gl_point(EYE),
    'passenger_eye': gl_point(PASSENGER_EYE),
    'center_of_mass': gl_point(CG_BLENDER),
    'head_lamps': head_names,
    'tail_lamps': tail_names,
    'light_bar': True,
    'drivetrain': {'type': '4WD', 'modes': ['4H', '4L'], 'switch_max_kmh': 15},
}

os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
with open(OUT_PHYS, 'w', encoding='utf-8') as f:
    json.dump(physics, f, ensure_ascii=False, indent=2)

# ---------- 导出 GLB ----------
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(
    filepath=OUT_GLB, export_format='GLB', export_apply=True, export_yup=True,
    export_texcoords=False, export_normals=True, export_materials='EXPORT',
    export_cameras=False, export_lights=False, export_extras=True, export_animations=False,
)

# ---------- 预览渲染：棚拍、三灯、地面接触阴影与暖色轮廓光 ----------
preview_col = bpy.data.collections.new('PreviewStudio')
scene.collection.children.link(preview_col)


def preview_link(o):
    for c in list(o.users_collection):
        c.objects.unlink(o)
    preview_col.objects.link(o)
    return o


world = bpy.data.worlds.new('PickupPreviewWorld')
scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes.get('Background')
bg.inputs['Color'].default_value = (0.025, 0.036, 0.052, 1)
bg.inputs['Strength'].default_value = 0.38

# 地面：暗色棚拍地面，只用于离线预览，不导出 GLB
bpy.ops.mesh.primitive_plane_add(size=80, location=(0, 0, 0.001))
ground = bpy.context.object
ground.name = 'Preview_Ground'
preview_link(ground)
ground_mat = bpy.data.materials.new('Preview_Ground_Mat')
ground_mat.use_nodes = True
gb = ground_mat.node_tree.nodes.get('Principled BSDF')
gb.inputs['Base Color'].default_value = srgb('#1a222b')
gb.inputs['Roughness'].default_value = 0.82
gb.inputs['Metallic'].default_value = 0.05
ground.data.materials.append(ground_mat)

def area_light(name, loc, energy, size, color, target=(0, 0, 1.0)):
    data = bpy.data.lights.new(name, type='AREA')
    data.energy = energy
    data.shape = 'DISK'
    data.size = size
    data.color = color
    obj = bpy.data.objects.new(name, data)
    preview_col.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()
    return obj


# 主光、冷色补光、暖色轮廓光：压低顶面高光，保留金属层次
key = area_light('Preview_Key', (5.8, 4.2, 7.2), 860, 6.5, (1.0, 0.92, 0.82))
fill = area_light('Preview_Fill', (-5.8, 2.8, 4.2), 420, 5.5, (0.50, 0.69, 1.0))
rim = area_light('Preview_Rim', (-4.2, -6.0, 5.2), 620, 4.5, (1.0, 0.50, 0.27))
sun_data = bpy.data.lights.new('Preview_Sun', type='SUN')
sun_data.energy = 0.8
sun_data.color = (1.0, 0.93, 0.83)
sun = bpy.data.objects.new('Preview_Sun', sun_data)
preview_col.objects.link(sun)
sun.rotation_euler = (math.radians(38), math.radians(-22), math.radians(32))

cam_data = bpy.data.cameras.new('PreviewCamera')
cam_data.lens = 62
cam = bpy.data.objects.new('PreviewCamera', cam_data)
preview_col.objects.link(cam)
cam.location = (6.45, 7.45, 3.62)
cam.rotation_euler = (Vector((0, 0.12, 1.18)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
scene.camera = cam
scene.render.resolution_x = 1440
scene.render.resolution_y = 810
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.film_transparent = False
scene.render.image_settings.color_mode = 'RGBA'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.view_settings.exposure = -0.14
scene.render.filepath = OUT_PREVIEW
os.makedirs(os.path.dirname(OUT_PREVIEW), exist_ok=True)
bpy.ops.render.render(write_still=True)

# 后侧视角：看清货斗、尾门、尾灯和后轮拱
cam.location = (-6.20, -7.25, 3.60)
cam.rotation_euler = (Vector((0, -0.05, 1.18)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
scene.camera = cam
scene.render.filepath = OUT_PREVIEW_REAR
bpy.ops.render.render(write_still=True)

# 正侧视角：检查轴距、轮拱间隙、车顶和货斗比例
cam.location = (10.2, 0.05, 2.80)
cam.rotation_euler = (Vector((0, 0.02, 1.16)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
cam_data.lens = 58
scene.camera = cam
scene.render.filepath = OUT_PREVIEW_SIDE
bpy.ops.render.render(write_still=True)

print('已导出原创越野皮卡：', OUT_GLB)
print('节点数：', len(bpy.data.objects), '链接：', len(coords_links), '减震：', len(coords_shocks))
