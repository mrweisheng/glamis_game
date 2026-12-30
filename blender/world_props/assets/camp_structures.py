"""营地与地标公共结构：秋千架（swing_set）、看台（bleachers）、大天幕（camp_canopy）、
木凉棚（camp_ramada）。

本地坐标统一：+X 向右、-Y 为正面（对应 Three.js +Z）、+Z 向上，原点在地面中心。
四件资产对应 Glamis Flats 秋千、Olds 看台、Olds/Flats 天幕与 Osborne 凉棚，
替换 landmarks.js 中旧的程序化盒拼件；原有位置与占地尺寸保持兼容（可在运行时按比例缩放）。
"""
import math
import bmesh
import common as C
import kit as K


def _cloth_grid(name, x0, x1, y0, y1, nx, ny, zfunc, material, thick=0.012, uv_tile=1.4, cast_shadow=True):
    """按参数曲面生成帆布/遮阳布：z = zfunc(u, v)，u/v 为 0..1 归一化参数。"""
    bm = bmesh.new()
    grid = []
    for iy in range(ny + 1):
        v = iy / ny
        row = []
        for ix in range(nx + 1):
            u = ix / nx
            x = x0 + (x1 - x0) * u
            y = y0 + (y1 - y0) * v
            row.append(bm.verts.new((x, y, zfunc(u, v))))
        grid.append(row)
    for iy in range(ny):
        for ix in range(nx):
            bm.faces.new((grid[iy][ix], grid[iy][ix + 1], grid[iy + 1][ix + 1], grid[iy + 1][ix]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    avg_z = sum(f.normal.z for f in bm.faces)
    if avg_z < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    ob = C._mesh_obj(name, bm, material, uv_tile=uv_tile, shade_angle=70)
    if thick > 0:
        C.solidify(ob, thick, offset=0.0)
    try:
        ob.visible_shadow = cast_shadow
    except Exception:
        pass
    return ob


def build_swing_set(preview=True):
    C.reset()
    C.std('Steel', 'SteelDark', 'Iron', 'Rust', 'RustDark', 'Cream', 'Orange', 'Timber', 'TimberDark',
          'Concrete', 'ConcreteDark', 'Rubber', 'Brass', 'Rock')
    static = []

    BEAM_X = 2.65
    BEAM_Z = 3.12
    # 顶梁（圆钢管）+ 端盖 + 吊环
    static.append(C.cyl('beam', 0.082, 5.9, loc=(0, 0, BEAM_Z), rot=(0, math.pi / 2, 0), segs=20, material='SteelDark', bevel=0.012))
    for sx in (-BEAM_X - 0.12, BEAM_X + 0.12):
        static.append(C.cyl('beam_cap', 0.095, 0.06, loc=(sx, 0, BEAM_Z), rot=(0, math.pi / 2, 0), segs=18, material='Iron', bevel=0.014))
    for hx in (-1.26, -0.74, 0.74, 1.26):
        static.append(C.torus('beam_hook', 0.05, 0.014, loc=(hx, 0, BEAM_Z - 0.105), rot=(0, math.pi / 2, 0), material='Steel', seg_major=12, seg_minor=6))

    # A 字腿（每端两根斜管 + 横撑 + 混凝土脚墩 + 顶连接板）
    for ex in (-BEAM_X, BEAM_X):
        static.append(C.box('apex_plate', (0.24, 0.30, 0.26), (ex, 0, BEAM_Z + 0.06), material='Iron', bevel=0.02, seg=2))
        for sy in (-1, 1):
            static.append(C.pipe('leg', [(ex, 0, BEAM_Z - 0.02), (ex, sy * 1.02, 0.08)], 0.056, 'SteelDark', resolution=10))
            static.append(C.cyl('footing', 0.19, 0.12, loc=(ex, sy * 1.04, 0.02), segs=14, material='ConcreteDark', bevel=0.03))
            static.append(C.box('foot_plate', (0.22, 0.22, 0.035), (ex, sy * 1.02, 0.10), material='Iron', bevel=0.01, seg=1))
            for bx, by in ((-0.07, -0.07), (0.07, 0.07)):
                static.append(C.bolt('foot_bolt', (ex + bx, sy * 1.02 + by, 0.125), r=0.014, h=0.025, material='Steel'))
        # 中横撑（两腿之间）
        static.append(C.pipe('leg_cross', [(ex, -0.56, 1.42), (ex, 0, 1.38), (ex, 0.56, 1.42)], 0.038, 'SteelDark', resolution=8))
        # 顶下斜撑
        for sy in (-1, 1):
            static.append(C.pipe('apex_brace', [(ex, sy * 0.10, BEAM_Z - 0.10), (ex, sy * 0.44, BEAM_Z - 0.58)], 0.032, 'Steel', resolution=8))
    # 顶梁端部抱箍
    for ex in (-BEAM_X, BEAM_X):
        for sy in (-1, 1):
            static.append(C.box('beam_clamp', (0.16, 0.035, 0.20), (ex, sy * 0.105, BEAM_Z), material='Iron', bevel=0.012, seg=1))
            static.append(C.bolt('clamp_bolt', (ex, sy * 0.128, BEAM_Z), r=0.017, h=0.03, rot=(math.pi / 2, 0, 0), material='Steel'))

    # 两副秋千：链条（分段微弯）+ 木座板 + 金属包边
    for si, sx0 in enumerate((-1.0, 1.0)):
        seat_z = 0.54
        sway = 0.055 if si == 1 else 0.0
        tilt = 0.10 if si == 1 else 0.0
        for off in (-0.27, 0.27):
            hx = sx0 + off
            top = (hx, 0, BEAM_Z - 0.11)
            bot = (sx0 + off + sway, 0.01, seat_z + 0.03)
            mid = ((top[0] + bot[0]) / 2, 0.04, (top[2] + bot[2]) / 2)
            static.append(C.pipe('chain', [top, mid, bot], 0.016, 'SteelDark', resolution=5))
            # 链节颗粒（每 0.34 米一个小环，增加近看细节）
            for k in range(7):
                t = (k + 1) / 8.0
                cx = top[0] + (bot[0] - top[0]) * t
                cz = top[2] + (bot[2] - top[2]) * t
                static.append(C.torus('chain_link', 0.024, 0.008, loc=(cx, 0.015, cz), rot=(0, math.pi / 2 if k % 2 else 0, 0),
                                      material='Steel', seg_major=10, seg_minor=5))
            # 座板吊耳
            static.append(C.box('seat_hanger', (0.035, 0.05, 0.16), (sx0 + off + sway, 0.0, seat_z - 0.04), material='SteelDark', bevel=0.008, seg=1))
        static.append(C.box('seat', (0.62, 0.31, 0.055), (sx0 + sway, 0, seat_z), rot=(tilt, 0, 0), material='Timber', bevel=0.014, seg=2))
        for off in (-0.29, 0.29):
            static.append(C.box('seat_edge', (0.035, 0.32, 0.065), (sx0 + sway + off, 0, seat_z), rot=(tilt, 0, 0), material='SteelDark', bevel=0.008, seg=1))
        for off in (-0.27, 0.27):
            static.append(C.bolt('seat_bolt', (sx0 + sway + off, 0, seat_z + 0.038), r=0.018, h=0.025, material='Steel'))

    # 场地小件：沙地边一块散石
    K.boulder(static, 2.25, -1.25, z=-0.04, sx=0.34, sy=0.30, sz=0.24, seed=311, material='Rock')

    C.join(static, 'SwingSet_Static')
    C.asset_meta(theme='camp', role='landmark', archetype='swing-set', movable=[], budgetTris=12000)
    C.anchor('Label', (0, 0, 4.15))
    path = C.export_glb('swing_set')
    if preview:
        C.render_views('swing_set', [
            {'file': 'swing_set_hero.png', 'pos': (6.6, -8.8, 4.2), 'target': (0.0, 0.0, 1.9), 'lens': 40},
            {'file': 'swing_set_detail.png', 'pos': (2.8, -4.4, 2.5), 'target': (0.9, 0.0, 1.4), 'lens': 46},
        ], sun_az=26, sun_el=40)
    return path


def build_bleachers(preview=True):
    C.reset()
    C.std('Steel', 'SteelDark', 'Iron', 'Rust', 'RustDark', 'Cream', 'Orange', 'Yellow', 'Timber',
          'TimberDark', 'Concrete', 'ConcreteDark', 'Rubber', 'Stencil', 'White')
    static = []

    WID = 7.2
    ROWS = [(-0.82, 0.46), (-0.12, 0.96), (0.58, 1.46)]  # (Blender y, 座面高度)
    # 混凝土条形基础 + 5 榀钢/木排架
    for bx in (-3.42, -1.71, 0.0, 1.71, 3.42):
        for fy in (-0.92, 0.76):
            static.append(C.box('footing', (0.34, 0.34, 0.34), (bx, fy, -0.05), material='ConcreteDark', bevel=0.03, seg=2))
            static.append(C.box('foot_plate', (0.20, 0.22, 0.025), (bx, fy, 0.125), material='Iron', bevel=0.008, seg=1))
        # 前排短柱、中排柱、后排高柱 + 后支撑
        for (ry, rz) in ROWS:
            static.append(C.box('frame_post', (0.07, 0.09, rz - 0.10), (bx, ry - 0.13, 0.14 + (rz - 0.10) / 2), material='SteelDark', bevel=0.01, seg=1))
        static.append(C.box('frame_rear', (0.07, 0.09, 1.50), (bx, 0.86, 0.87), material='SteelDark', bevel=0.01, seg=1))
        # 台阶状纵梁（沿 Y 连接三层）
        static.append(C.box('frame_stringer', (0.07, 0.12, 1.60), (bx, 0.86, 1.30), material='SteelDark', bevel=0.012, seg=1))
        # 斜撑
        static.append(C.pipe('frame_brace', [(bx, 0.86, 1.65), (bx, -0.30, 0.55), (bx, -0.86, 0.32)], 0.028, 'SteelDark', resolution=7))
        static.append(C.pipe('frame_brace2', [(bx, 0.86, 0.75), (bx, 0.10, 0.50)], 0.024, 'SteelDark', resolution=7))
        # 横梁托座（每排座板下）
        for (ry, rz) in ROWS:
            static.append(C.box('seat_cleat', (0.16, 0.10, 0.10), (bx, ry - 0.04, rz - 0.08), material='TimberDark', bevel=0.012, seg=1))
    # 座板（每排 4 块木板拼成，留缝）+ 前缘金属包边 + 靠背板
    for ri, (ry, rz) in enumerate(ROWS):
        seg_w = WID / 4 - 0.015
        for si in range(4):
            px = -WID / 2 + (WID / 4) * (si + 0.5)
            mat = 'Timber' if (si + ri) % 3 else 'TimberDark'
            static.append(C.box('seat_plank', (seg_w, 0.36, 0.055), (px, ry, rz), material=mat, bevel=0.012, seg=2))
            for lx in (-seg_w / 2 + 0.22, seg_w / 2 - 0.22):
                static.append(C.bolt('seat_bolt', (px + lx, ry - 0.13, rz + 0.035), r=0.015, h=0.02, material='Steel'))
        static.append(C.box('seat_nose', (WID + 0.06, 0.035, 0.085), (0, ry - 0.195, rz + 0.005), material='SteelDark', bevel=0.01, seg=1))
        # 立板（封住每排前沿下方）
        static.append(C.box('riser_board', (WID - 0.08, 0.04, rz - 0.08), (0, ry - 0.16, 0.12 + (rz - 0.08) / 2), material='RustDark', bevel=0.008, seg=1))
        # 靠背板（略带后倾，最高一排保留）
        bz = rz + 0.44
        static.append(C.box('seat_back', (WID, 0.05, 0.30), (0, ry + 0.21, bz), rot=(-0.16, 0, 0), material='Timber', bevel=0.012, seg=2))
        static.append(C.box('seat_back_pipe', (WID + 0.08, 0.045, 0.045), (0, ry + 0.245, bz + 0.17), material='SteelDark', bevel=0.01, seg=1))
        for bx in (-3.42, -1.71, 0.0, 1.71, 3.42):
            static.append(C.box('back_upright', (0.06, 0.06, 0.56), (bx, ry + 0.24, rz + 0.22), material='SteelDark', bevel=0.01, seg=1))
    # 两端侧扶手（钢管栏杆）
    for sx in (-WID / 2 - 0.06, WID / 2 + 0.06):
        static.append(C.pipe('side_rail', [(sx, -0.95, 0.55), (sx, -0.82, 1.32), (sx, -0.10, 1.82), (sx, 0.62, 2.32), (sx, 0.86, 2.34)], 0.034, 'Steel', resolution=8))
        for (ry, rz) in ROWS:
            static.append(C.pipe('side_stanchion', [(sx, ry, rz), (sx, ry, rz + 0.86)], 0.03, 'SteelDark', resolution=7))
        static.append(C.pipe('side_stanchion_end', [(sx, 0.86, 1.50), (sx, 0.86, 2.34)], 0.03, 'SteelDark', resolution=7))
    # 前缘警示漆条与编号牌
    static.append(C.box('front_kick', (WID + 0.02, 0.05, 0.16), (0, -1.03, 0.28), material='SteelDark', bevel=0.012, seg=1))
    static.append(C.box('front_stripe', (WID - 0.6, 0.02, 0.07), (0, -1.062, 0.30), material='Yellow', bevel=0.006, seg=1))
    static.append(C.box('num_plate', (0.62, 0.03, 0.34), (-2.6, 0.90, 1.98), material='Cream', bevel=0.012, seg=1))
    static.append(C.text('num_txt', 'OLDS', size=0.13, loc=(-2.6, 0.897, 1.98), extrude=0.006, material='Stencil', cjk=False))

    C.join(static, 'Bleachers_Static')
    C.asset_meta(theme='camp', role='landmark', archetype='bleachers', movable=[], budgetTris=16000)
    C.anchor('Label', (0, 0, 2.85))
    path = C.export_glb('bleachers')
    if preview:
        C.render_views('bleachers', [
            {'file': 'bleachers_hero.png', 'pos': (8.8, -9.6, 4.6), 'target': (0.0, 0.1, 1.15), 'lens': 40},
            {'file': 'bleachers_front.png', 'pos': (1.4, -7.8, 2.4), 'target': (0.0, 0.1, 1.15), 'lens': 44},
        ], sun_az=26, sun_el=40)
    return path


def build_camp_canopy(preview=True):
    C.reset()
    C.std('Steel', 'SteelDark', 'Iron', 'Rust', 'Cream', 'Orange', 'Yellow', 'Concrete', 'ConcreteDark', 'Rubber', 'Brass',
          'Timber', 'TimberDark')
    C.M('ClothCream', C.PAL['cream'], metallic=0.0, rough=0.9, double=True)
    C.M('ClothOrange', C.PAL['orange'], metallic=0.0, rough=0.88, double=True)
    C.M('ClothSand', '#c9b58c', metallic=0.0, rough=0.92, double=True)
    static = []

    PX = (-4.4, 0.0, 4.4)
    PY = 2.45
    EAVE = 3.34
    RIDGE = 3.86
    HALF_X = 4.85
    HALF_Y = 2.74
    # 六根钢柱 + 柱脚板 + 混凝土墩
    for px in PX:
        for sy in (-1, 1):
            py = sy * PY
            static.append(C.box('post', (0.10, 0.10, 3.20), (px, py, 1.72), material='SteelDark', bevel=0.014, seg=2))
            static.append(C.box('post_plate', (0.28, 0.28, 0.03), (px, py, 0.16), material='Iron', bevel=0.01, seg=1))
            static.append(C.box('post_footing', (0.36, 0.36, 0.34), (px, py, -0.01), material='ConcreteDark', bevel=0.03, seg=2))
            for bx, by in ((-0.10, -0.10), (0.10, 0.10)):
                static.append(C.bolt('plate_bolt', (px + bx, py + by, 0.19), r=0.016, h=0.03, material='Steel'))
            # 柱脚防撞条
            static.append(C.box('post_band', (0.106, 0.106, 0.30), (px, py, 0.42), material='Yellow', bevel=0.008, seg=1))
    # 檐口纵梁（沿 X）+ 横梁（沿 Y，三轴）+ 中脊梁
    for sy in (-1, 1):
        static.append(C.box('eave_beam', (9.10, 0.09, 0.15), (0, sy * PY, EAVE - 0.02), material='SteelDark', bevel=0.014, seg=2))
    for px in PX:
        static.append(C.box('cross_beam', (0.09, 5.06, 0.15), (px, 0, EAVE - 0.02), material='SteelDark', bevel=0.014, seg=2))
    static.append(C.box('ridge_beam', (9.10, 0.08, 0.13), (0, 0, RIDGE - 0.06), material='SteelDark', bevel=0.014, seg=2))
    # 斜椽（沿 Y，从檐口到屋脊）
    for rx in (-4.4, -2.2, 0.0, 2.2, 4.4):
        for sy in (-1, 1):
            static.append(C.pipe('rafter', [(rx, sy * PY, EAVE + 0.03), (rx, sy * (HALF_Y + 0.04), EAVE - 0.06), (rx, 0, RIDGE + 0.02)],
                                 0.036, 'Steel', resolution=6))
    # 帆布顶棚：主布 + 两条纵向橙条 + 檐口包边（带垂度与波浪边）
    def z_roof(u, v, sign, lift=0.0):
        x = -HALF_X + 2 * HALF_X * u
        y = sign * HALF_Y * v
        line_z = RIDGE - (RIDGE - EAVE) * v
        sag = 0.15 * math.sin(math.pi * v) ** 0.8 * (0.55 + 0.45 * math.sin(math.pi * u))
        edge = 0.05 * math.sin(math.pi * v) * math.sin(math.pi * u * 2.0) * v
        return line_z - sag + edge + lift

    for sign in (-1, 1):
        # 主布
        y0, y1 = (0.0, HALF_Y) if sign > 0 else (-HALF_Y, 0.0)
        static.append(_cloth_grid('canvas_main', -HALF_X, HALF_X, y0, y1, 18, 8,
                                  lambda u, v: z_roof(u, v, sign, 0.0), 'ClothCream', thick=0.04, uv_tile=1.6, cast_shadow=False))
        # 两条褪色橙条（从屋脊到檐口），浮在主布上方 0.016
        for (u0, u1) in ((0.22, 0.32), (0.68, 0.78)):
            x0 = -HALF_X + 2 * HALF_X * u0
            x1 = -HALF_X + 2 * HALF_X * u1
            static.append(_cloth_grid('canvas_stripe', x0, x1, y0, y1, 4, 8,
                                      lambda u, v, x0=x0, x1=x1: z_roof((x0 + (x1 - x0) * u + HALF_X) / (2 * HALF_X), v, sign, 0.016),
                                      'ClothOrange', thick=0.02, uv_tile=1.4, cast_shadow=False))
        # 檐口包边（略浮高，形成双层卷边观感）
        static.append(_cloth_grid('canvas_hem', -HALF_X, HALF_X, y0, y1, 18, 2,
                                  lambda u, v, sign=sign: z_roof(u, 0.955 + 0.045 * v, sign, 0.014), 'ClothSand', thick=0.02, uv_tile=1.4, cast_shadow=False))
    # 屋脊压条与檐口扣眼
    static.append(C.box('ridge_cap', (9.72, 0.12, 0.05), (0, 0, RIDGE + 0.035), material='ClothSand'))
    for sx in (-4.6, -2.3, 0.0, 2.3, 4.6):
        for sy in (-1, 1):
            static.append(C.torus('grommet', 0.04, 0.012, loc=(sx, sy * 2.68, EAVE - 0.05), rot=(math.pi / 2, 0, 0), material='Brass', seg_major=12, seg_minor=6))
    # 四角抗风拉绳与地锚
    for sx in (-1, 1):
        for sy in (-1, 1):
            anchor_pt = (sx * 4.62, sy * 2.68, EAVE - 0.04)
            stake_pt = (sx * 5.05, sy * 3.25, 0.12)
            static.append(C.pipe('guy_rope', [anchor_pt, ((anchor_pt[0] + stake_pt[0]) / 2, (anchor_pt[1] + stake_pt[1]) / 2, 1.62), stake_pt],
                                 0.014, 'Rubber', resolution=5))
            static.append(C.cyl('guy_stake', 0.035, 0.42, loc=(stake_pt[0], stake_pt[1], 0.10), rot=(0.35 * sy, 0, -0.25 * sx), segs=8, material='SteelDark', bevel=0.01))
    C.join(static, 'CampCanopy_Static')
    C.asset_meta(theme='camp', role='landmark', archetype='camp-canopy', movable=[], budgetTris=16000)
    C.anchor('Label', (0, 0, 4.55))
    path = C.export_glb('camp_canopy')
    if preview:
        C.render_views('camp_canopy', [
            {'file': 'camp_canopy_hero.png', 'pos': (9.6, -11.2, 5.8), 'target': (0.0, 0.0, 1.9), 'lens': 40},
            {'file': 'camp_canopy_front.png', 'pos': (0.4, -10.4, 2.8), 'target': (0.0, 0.0, 2.0), 'lens': 44},
        ], sun_az=26, sun_el=40, shadows=False)  # 大幅单层帆布在 EEVEE 预览会自阴影，预览关阴影；Three 侧材质/阴影正常
    return path


def build_camp_ramada(preview=True):
    C.reset()
    C.std('Steel', 'SteelDark', 'Iron', 'Rust', 'RustDark', 'Cream', 'Orange', 'Timber', 'TimberDark',
          'Concrete', 'ConcreteDark', 'Rubber', 'Brass', 'Rock', 'RockDark')
    C.M('ClothCream', C.PAL['cream'], metallic=0.0, rough=0.9, double=True)
    C.M('ClothSand', '#c9b58c', metallic=0.0, rough=0.92, double=True)
    static = []

    PX = (-2.45, 0.0, 2.45)
    PY = 1.42
    TOP = 3.30
    # 木柱 + 混凝土墩 + 斜撑
    for px in PX:
        for sy in (-1, 1):
            py = sy * PY
            static.append(C.box('post', (0.14, 0.14, 3.28), (px, py, 1.68), material='TimberDark', bevel=0.02, seg=2))
            static.append(C.box('post_cap', (0.19, 0.19, 0.06), (px, py, TOP + 0.02), material='Timber', bevel=0.012, seg=1))
            static.append(C.box('footing', (0.34, 0.34, 0.22), (px, py, 0.03), material='ConcreteDark', bevel=0.03, seg=2))
            static.append(C.box('post_band', (0.155, 0.155, 0.22), (px, py, 0.30), material='Iron', bevel=0.012, seg=1))
            for bx, by in ((-0.07, -0.07), (0.07, 0.07)):
                static.append(C.bolt('band_bolt', (px + bx, py + by, 0.30), r=0.013, h=0.025, material='Steel'))
            # 梁下斜撑（沿 Y 向内顶住檐梁）
            static.append(C.box('knee_brace', (0.08, 0.09, 0.78), (px, py - sy * 0.28, TOP - 0.34),
                                rot=(sy * 0.72, 0, 0), material='Timber', bevel=0.012, seg=1))
    # 主梁（沿 X，前后 + 中间）
    for sy in (-1, 1):
        static.append(C.box('beam_front', (5.40, 0.10, 0.18), (0, sy * PY, TOP + 0.12), material='TimberDark', bevel=0.016, seg=2))
    static.append(C.box('beam_mid', (5.20, 0.08, 0.14), (0, 0, TOP + 0.20), material='TimberDark', bevel=0.014, seg=2))
    # 椽条（沿 Y，11 根）
    for i in range(11):
        rx = -2.60 + i * 0.52
        static.append(C.box('rafter', (0.065, 3.30, 0.11), (rx, 0, TOP + 0.27), material='Timber', bevel=0.012, seg=1))
    # 顶部木格栅（沿 X，间隔 0.42 米，形成遮阴条纹）
    for j in range(9):
        ry = -1.68 + j * 0.42
        static.append(C.box('slat', (5.55, 0.055, 0.055), (0, ry, TOP + 0.36), material='TimberDark', bevel=0.01, seg=1))
    # 半幅帆布遮阳（靠后侧，带垂度）
    def z_cloth(u, v):
        x = -2.55 + 5.1 * u
        y = -1.55 + 1.75 * v
        return TOP + 0.415 - 0.05 * math.sin(math.pi * v) * (0.5 + 0.5 * math.sin(math.pi * u))
    static.append(_cloth_grid('shade_cloth', -2.55, 2.55, -1.55, 0.20, 10, 5, z_cloth, 'ClothCream', thick=0.012, uv_tile=1.4))
    # 前沿挂绳一条橙条装饰
    static.append(_cloth_grid('shade_stripe', -2.55, 2.55, -1.50, -1.18, 10, 2, z_cloth, 'ClothSand', thick=0.01, uv_tile=1.2))
    # 柱间低木栏（后侧留座）与长凳
    static.append(C.box('bench_seat', (1.90, 0.42, 0.06), (0.95, 1.00, 0.50), material='Timber', bevel=0.014, seg=2))
    for lx in (-0.78, 0.78):
        static.append(C.box('bench_leg', (0.09, 0.36, 0.46), (0.95 + lx, 1.00, 0.25), material='TimberDark', bevel=0.012, seg=2))
    static.append(C.box('low_rail', (2.30, 0.07, 0.09), (-1.28, 1.36, 0.86), material='TimberDark', bevel=0.012, seg=1))
    for lx in (-2.42, -0.14):
        static.append(C.box('low_rail_post', (0.08, 0.08, 0.86), (lx, 1.36, 0.50), material='TimberDark', bevel=0.012, seg=1))
    # 角部沙地散石
    K.boulder(static, 2.95, -1.65, z=-0.04, sx=0.42, sy=0.36, sz=0.30, seed=401, material='Rock')
    K.boulder(static, -2.95, 1.72, z=-0.04, sx=0.34, sy=0.30, sz=0.24, seed=402, material='RockDark')

    C.join(static, 'CampRamada_Static')
    C.asset_meta(theme='camp', role='landmark', archetype='camp-ramada', movable=[], budgetTris=11000)
    C.anchor('Label', (0, 0, 4.10))
    path = C.export_glb('camp_ramada')
    if preview:
        C.render_views('camp_ramada', [
            {'file': 'camp_ramada_hero.png', 'pos': (6.2, -7.6, 4.6), 'target': (0.0, 0.0, 1.85), 'lens': 40},
            {'file': 'camp_ramada_detail.png', 'pos': (3.0, -5.2, 3.0), 'target': (0.0, 0.2, 2.2), 'lens': 46},
        ], sun_az=26, sun_el=40)
    return path


def build(preview=True):
    build_swing_set(preview=preview)
    build_bleachers(preview=preview)
    build_camp_canopy(preview=preview)
    build_camp_ramada(preview=preview)
