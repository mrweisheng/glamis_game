"""Competition Hill 发车拱门：重型木柱 + 钢桁架横梁 + 双面横幅。

本地坐标：+X 向右、-Y 为正面、+Z 向上，原点在拱门跨中地面。
横幅两面使用材质 BannerFace，游戏里把标题画布贴图贴到该材质；
立柱跨距 ±3.7 米、横幅中心高约 5.2 米，与原拱门占地保持对应。
"""
import math
import common as C

NAME = 'comp_arch'
POST_X = 3.7


def build(preview=True):
    C.std('Steel', 'SteelDark', 'Iron', 'Rust', 'Cream', 'Orange', 'Yellow', 'Red', 'Concrete',
          'ConcreteDark', 'Rubber', 'Brass', 'Timber', 'TimberDark', 'Stencil', 'White', 'Black')
    C.M('BannerFace', C.PAL['banner_face'], metallic=0.0, rough=0.85, cloneable=True, double=False)

    parts = []

    # ---------- 柱脚混凝土基础 ----------
    for sx in (-POST_X, POST_X):
        parts.append(C.box('arch_found', (1.05, 1.05, 0.66), (sx, 0, -0.01), material='ConcreteDark', bevel=0.05, seg=2))
        parts.append(C.box('arch_found_top', (0.94, 0.94, 0.14), (sx, 0, 0.34), material='Concrete', bevel=0.03, seg=2))
        parts.append(C.box('arch_base_plate', (0.54, 0.54, 0.045), (sx, 0, 0.43), material='Iron', bevel=0.012, seg=2))
        for bx in (-0.19, 0.19):
            for by in (-0.19, 0.19):
                parts.append(C.bolt('arch_anchor', (sx + bx, by, 0.49), r=0.028, h=0.06, material='Steel'))

    # ---------- 主木柱 + 钢包角 + 前后 A 字斜撑 ----------
    for sx in (-POST_X, POST_X):
        parts.append(C.box('arch_post', (0.32, 0.32, 5.85), (sx, 0, 0.45 + 2.925), material='TimberDark', bevel=0.03, seg=2))
        # 柱脚钢箍
        parts.append(C.box('post_shoe', (0.38, 0.38, 0.22), (sx, 0, 0.56), material='SteelDark', bevel=0.02, seg=2))
        # 橙白警示带
        parts.append(C.box('post_band', (0.34, 0.34, 0.34), (sx, 0, 1.05), material='Orange', bevel=0.022, seg=2))
        parts.append(C.box('post_band_c', (0.345, 0.345, 0.09), (sx, 0, 1.16), material='Cream', bevel=0.02, seg=2))
        # 前后斜撑（木方 + 钢节点板）
        for sy in (-1, 1):
            foot = (sx, sy * 1.32, 0.40)
            head = (sx, sy * 0.12, 2.55)
            dy, dz = head[1] - foot[1], head[2] - foot[2]
            length = math.hypot(dy, dz)
            ang = math.atan2(dy, dz)
            parts.append(C.box('rake', (0.17, 0.17, length), ((foot[0] + head[0]) / 2, (foot[1] + head[1]) / 2, (foot[2] + head[2]) / 2),
                               rot=(-ang, 0, 0), material='Timber', bevel=0.02, seg=2))
            parts.append(C.box('rake_foot', (0.28, 0.34, 0.10), (sx, sy * 1.32, 0.39), material='SteelDark', bevel=0.015, seg=1))
            parts.append(C.bolt('rake_foot_bolt', (sx, sy * 1.32, 0.45), r=0.024, h=0.05, material='Steel'))
            parts.append(C.box('rake_gusset', (0.24, 0.22, 0.34), (sx, sy * 0.20, 2.42), material='Iron', bevel=0.015, seg=1))
            parts.append(C.bolt('rake_head_bolt', (sx + 0.125, sy * 0.22, 2.44), r=0.02, h=0.045,
                                rot=(0, math.pi / 2, 0), material='Steel'))
            parts.append(C.bolt('rake_head_bolt', (sx - 0.125, sy * 0.22, 2.44), r=0.02, h=0.045,
                                rot=(0, -math.pi / 2, 0), material='Steel'))

    # ---------- 顶部双弦木钢组合桁架横梁 ----------
    TOP = 6.02
    # 下弦与上弦（圆木方，贯通 9.4 米）
    parts.append(C.box('chord_bot', (9.40, 0.20, 0.22), (0, 0, TOP), material='Timber', bevel=0.03, seg=2))
    parts.append(C.box('chord_top', (9.40, 0.18, 0.19), (0, 0, TOP + 0.60), material='Timber', bevel=0.025, seg=2))
    # 端部钢包箍
    for ex in (-4.70, 4.70, -POST_X, POST_X):
        parts.append(C.box('beam_shoe', (0.16, 0.28, 0.86), (ex, 0, TOP + 0.30), material='SteelDark', bevel=0.018, seg=2))
        for dz in (-0.22, 0.22):
            parts.append(C.bolt('beam_shoe_bolt', (ex, -0.15, TOP + 0.30 + dz), r=0.02, h=0.04,
                                rot=(math.pi / 2, 0, 0), material='Steel'))
            parts.append(C.bolt('beam_shoe_bolt', (ex, 0.15, TOP + 0.30 + dz), r=0.02, h=0.04,
                                rot=(-math.pi / 2, 0, 0), material='Steel'))
    # 钢腹杆（W 形折线：下弦节点与上弦节点交替相连）与节点钢板
    nodes = [-4.35, -3.45, -2.58, -1.72, -0.86, 0.0, 0.86, 1.72, 2.58, 3.45, 4.35]
    for i in range(len(nodes) - 1):
        za = TOP + (0.10 if i % 2 == 0 else 0.50)
        zb = TOP + (0.50 if i % 2 == 0 else 0.10)
        for gy in (-0.05, 0.05):
            parts.append(C.pipe('web_diag', [(nodes[i], gy, za), (nodes[i + 1], gy, zb)], 0.034, 'SteelDark'))
    for i, gx in enumerate(nodes):
        gz = TOP + (0.10 if i % 2 == 0 else 0.50)
        parts.append(C.box('truss_gusset', (0.22, 0.28, 0.28), (gx, 0, gz), material='Iron', bevel=0.015, seg=2))
        for gy in (-0.155, 0.155):
            parts.append(C.bolt('truss_bolt', (gx, gy, gz + 0.07), r=0.017, h=0.035,
                                rot=(math.pi / 2 * (1 if gy > 0 else -1), 0, 0), material='Steel'))
    # 顶部橙旗（小三角旗两面）
    for sx in (-POST_X, POST_X):
        parts.append(C.cyl('post_finial', 0.06, 0.26, loc=(sx, 0, TOP + 0.96), r2=0.018, segs=12, material='SteelDark', bevel=0.01))
        # 三角旗（XZ 平面，双面薄片）
        import bmesh
        bm = bmesh.new()
        a = bm.verts.new((sx - 0.02, 0.015, TOP + 0.86))
        b = bm.verts.new((sx - 0.60, 0.015, TOP + 0.74))
        c = bm.verts.new((sx - 0.02, 0.015, TOP + 0.62))
        bm.faces.new((a, b, c))
        a2 = bm.verts.new((sx - 0.02, -0.015, TOP + 0.86))
        b2 = bm.verts.new((sx - 0.60, -0.015, TOP + 0.74))
        c2 = bm.verts.new((sx - 0.02, -0.015, TOP + 0.62))
        bm.faces.new((c2, b2, a2))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        parts.append(C._mesh_obj('post_pennant', bm, 'Orange', uv_tile=0.8, shade_angle=30))

    # ---------- 双面横幅：边框 + 正反两面 BannerFace 牌面 + 吊带 ----------
    BW, BH, BZ = 6.60, 1.10, 5.20
    # 上下横档与两侧竖档
    parts.append(C.box('banner_top', (BW + 0.16, 0.24, 0.10), (0, 0, BZ + BH / 2 + 0.03), material='SteelDark', bevel=0.016, seg=2))
    parts.append(C.box('banner_bot', (BW + 0.16, 0.24, 0.10), (0, 0, BZ - BH / 2 - 0.03), material='SteelDark', bevel=0.016, seg=2))
    for sx in (-BW / 2 - 0.03, BW / 2 + 0.03):
        parts.append(C.box('banner_side', (0.10, 0.24, BH), (sx, 0, BZ), material='SteelDark', bevel=0.016, seg=2))
    # 正反牌面（各为独立的薄板，材质 BannerFace）
    bf = C.box('banner_front', (BW, 0.03, BH), (0, -0.095, BZ), material='BannerFace', bevel=0.004, seg=1)
    bb = C.box('banner_back', (BW, 0.03, BH), (0, 0.095, BZ), material='BannerFace', bevel=0.004, seg=1)
    C.uv_planar_y(bf, 'BannerFace')
    C.uv_planar_y(bb, 'BannerFace')
    parts.extend([bf, bb])
    # 吊带与花篮螺栓（从上弦/下弦吊住横幅）
    for hx in (-2.7, -0.9, 0.9, 2.7):
        parts.append(C.box('banner_strap', (0.05, 0.06, 0.22), (hx, 0, BZ + BH / 2 + 0.16), material='Steel', bevel=0.008, seg=1))
        parts.append(C.cyl('banner_turnbuckle', 0.036, 0.16, loc=(hx, 0, BZ + BH / 2 + 0.20), segs=8, material='Iron', bevel=0.008))
    # 底边压杆（防风）
    parts.append(C.cyl('banner_weight', 0.035, BW - 0.3, loc=(0, 0, BZ - BH / 2 - 0.14), rot=(0, math.pi / 2, 0),
                       segs=10, material='Iron', bevel=0.008))
    # 横幅两侧立柱到横梁的钢拉杆
    for sx in (-POST_X, POST_X):
        parts.append(C.pipe('stay_cable', [(sx, 0, 4.55), (sx * 0.72, 0, 5.05), (sx * 0.42, 0, 5.62)], 0.022, 'Steel'))

    C.join(parts, 'CompArch_Static')
    C.asset_meta(theme='timing', role='landmark', archetype='start-arch',
                 movable=[], budgetTris=28000)
    C.anchor('Label', (0, 0, 6.9))
    path = C.export_glb(NAME)
    if preview:
        views = [
            {'file': 'comp_arch_hero.png', 'pos': (7.2, -11.5, 4.2), 'target': (0.0, 0.0, 3.4), 'lens': 38},
            {'file': 'comp_arch_front.png', 'pos': (0.0, -12.5, 3.4), 'target': (0.0, 0.0, 3.5), 'lens': 42},
            {'file': 'comp_arch_detail.png', 'pos': (3.2, -5.6, 4.6), 'target': (2.4, 0.0, 4.6), 'lens': 46},
        ]
        C.render_views(NAME, views, sun_az=30, sun_el=42)
    return path
