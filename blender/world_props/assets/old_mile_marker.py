"""O01 旧路基巡航：旧里程牌 + 成对猫眼反光片 + 残存路基护栏块。

本地坐标：+X 向右、-Y 为正面、+Z 向上，原点在地面中心。
无过程机构（即时「抄录里程」）；动态材质 CatEye（反光片，夜间返光）、LampGlow（矮桩状态灯）。
"""
import math
import common as C
import kit as K

NAME = 'old_mile_marker'


def build(preview=True):
    C.std('Steel', 'SteelDark', 'Iron', 'Rust', 'RustDark', 'Cream', 'Orange', 'Yellow',
          'Concrete', 'ConcreteDark', 'Timber', 'TimberDark', 'Stencil', 'White', 'Black',
          'Rubber', 'Brass', 'Rock', 'RockDark', 'CatEye', 'LampGlow')

    static = []
    # 压实路基残面（略高于沙地，边缘半埋）
    static.append(C.box('ground_apron', (3.4, 1.9, 0.24), (0, 0.25, -0.06), material='ConcreteDark', bevel=0.05, seg=2))
    static.append(C.box('ground_patch', (3.0, 1.5, 0.05), (0, 0.25, 0.075), material='Concrete', bevel=0.02, seg=1))

    # ---------- 旧里程牌（水泥桩 + 铸铁铭牌） ----------
    mx, my = 0.0, 0.30
    static.append(C.box('milepost', (0.42, 0.17, 1.38), (mx, my, 0.10 + 0.69), material='Concrete', bevel=0.05, seg=2))
    static.append(C.box('mile_cap', (0.47, 0.21, 0.07), (mx, my, 1.50), material='ConcreteDark', bevel=0.025, seg=2))
    static.append(C.box('mile_plate', (0.33, 0.025, 0.56), (mx, my - 0.095, 1.03), material='SteelDark', bevel=0.012, seg=1))
    for sz in (0.78, 1.28):
        static.append(C.bolt('plate_bolt', (mx, my - 0.115, sz), r=0.016, h=0.03, rot=(math.pi / 2, 0, 0), material='Steel'))
    static.append(C.text('mile_txt', 'MILE 12', size=0.098, loc=(mx, my - 0.118, 1.10), extrude=0.008, material='Stencil', cjk=False))
    static.append(C.text('mile_txt2', '旧路基', size=0.086, loc=(mx, my - 0.118, 0.92), extrude=0.008, material='Stencil', cjk=True))
    # 里程桩脚部旧漆环
    static.append(C.box('mile_band', (0.435, 0.185, 0.18), (mx, my, 0.42), material='Orange', bevel=0.02, seg=1))
    static.append(C.box('mile_band_c', (0.44, 0.19, 0.05), (mx, my, 0.56), material='Cream', bevel=0.015, seg=1))

    # ---------- 成对猫眼反光片（停车岔口两侧，面向来车） ----------
    for i, sx in enumerate((-1.10, 1.10)):
        py = 0.34 if i == 0 else 0.16
        lean = -0.06 if i == 0 else 0.05
        static.append(C.box('cat_post', (0.11, 0.11, 0.82), (sx, py, 0.42), rot=(0, 0, lean), material='SteelDark', bevel=0.016, seg=2))
        static.append(C.box('cat_post_base', (0.24, 0.24, 0.09), (sx, py, 0.10), material='ConcreteDark', bevel=0.02, seg=1))
        static.append(C.box('cat_cap', (0.14, 0.14, 0.035), (sx + lean * 0.4, py, 0.845), material='Iron', bevel=0.01, seg=1))
        static.append(C.box('cat_head', (0.18, 0.07, 0.24), (sx + lean * 0.3, py - 0.03, 0.68), material='Yellow', bevel=0.014, seg=1))
        for dz in (-0.055, 0.055):
            static.append(C.cyl('cat_eye', 0.045, 0.035, loc=(sx + lean * 0.3, py - 0.075, 0.68 + dz), rot=(math.pi / 2, 0, 0),
                                segs=14, material='CatEye', bevel=0.008))

    # ---------- 倾斜的旧路线牌（残留在岔口） ----------
    lx, ly = -1.42, 0.52
    static.append(C.cyl('old_post', 0.05, 1.78, loc=(lx, ly, 0.91), r2=0.04, segs=12, material='TimberDark', rot=(0.04, 0.08, 0)))
    static.append(C.box('old_board', (0.86, 0.05, 0.44), (lx + 0.03, ly - 0.05, 1.52), rot=(0.02, 0, -0.1), material='SteelDark', bevel=0.016, seg=2))
    static.append(C.box('old_board_rust', (0.30, 0.012, 0.16), (lx + 0.22, ly - 0.078, 1.44), rot=(0.02, 0, -0.1), material='RustDark', bevel=0.004, seg=1))
    static.append(C.text('old_arrow', '→', size=0.22, loc=(lx - 0.20, ly - 0.095, 1.53), rot_z=-0.1, extrude=0.01, material='Orange', cjk=True))
    static.append(C.text('old_txt', '旧路基', size=0.12, loc=(lx + 0.14, ly - 0.095, 1.57), rot_z=-0.1, extrude=0.008, material='Stencil', cjk=True))
    static.append(C.text('old_txt2', 'OLD HWY', size=0.07, loc=(lx + 0.14, ly - 0.095, 1.40), rot_z=-0.1, extrude=0.005, material='Stencil', cjk=False))

    # ---------- 残存路基护栏块、矮桩与碎石 ----------
    for i, (kx, ky, ry, rz) in enumerate(((-1.55, 0.95, 0.16, 0.04), (-0.55, 1.08, -0.08, -0.02), (0.95, 1.02, 0.12, 0.03))):
        static.append(C.box('kerb_block', (0.78, 0.28, 0.24), (kx, ky, 0.09), rot=(0, ry, rz), material='ConcreteDark', bevel=0.035, seg=2))
        static.append(C.box('kerb_paint', (0.16, 0.29, 0.12), (kx - 0.2, ky, 0.10), rot=(0, ry, rz), material='Cream', bevel=0.01, seg=1))
    # 矮桩状态灯（低照度，标记现场）
    lens_center = K.beacon_post(static, 1.52, 0.66, ground=0.06, post_h=1.18, material='LampGlow', scale=0.88)
    K.marker_stake(static, -0.78, -0.66, ground=0.08, h=0.55)
    K.marker_stake(static, 1.52, -0.62, ground=0.08, h=0.50)
    K.boulder(static, 0.72, 1.02, z=0.05, sx=0.24, sy=0.2, sz=0.16, seed=61, material='RockDark')
    K.boulder(static, -1.95, -0.62, z=0.0, sx=0.34, sy=0.28, sz=0.2, seed=62, material='Rock')

    C.join(static, 'OldMile_Static')
    C.asset_meta(theme='trail-sign', role='site', archetype='old-mile-marker',
                 movable=[], budgetTris=8000)
    C.anchor('Beacon', (0, 0, 0.04))
    C.anchor('Glow_0', lens_center)
    C.anchor('Label', (0, 0, 3.05))
    path = C.export_glb(NAME)
    if preview:
        C.render_views(NAME, [
            {'file': 'old_mile_marker_hero.png', 'pos': (4.4, -5.4, 2.5), 'target': (0.0, 0.2, 1.0), 'lens': 42},
            {'file': 'old_mile_marker_front.png', 'pos': (0.1, -6.0, 1.6), 'target': (0.0, 0.2, 1.0), 'lens': 44},
        ], sun_az=28, sun_el=40)
    return path
