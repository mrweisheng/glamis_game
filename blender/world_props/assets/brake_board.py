"""M01 收油折角警示板（A 字木马支架 + 双折面斜纹板）。

本地坐标：+X 向右、-Y 为正面（朝向驶来车辆）、+Z 向上，原点在两块板中线正下方地面。
牌面材质 BrakeFace（正反面），游戏里贴斜纹警示画布贴图。
"""
import math
import common as C

NAME = 'brake_board'


def build(preview=True):
    C.std('Steel', 'SteelDark', 'Iron', 'Rust', 'Cream', 'Orange', 'Yellow', 'White', 'Black', 'Concrete',
          'ConcreteDark')
    C.M('BrakeFace', C.PAL['flip_back'], metallic=0.05, rough=0.78, cloneable=True)

    parts = []

    # ---------- 两榀 A 字木马胎架 ----------
    for tx in (-0.68, 0.68):
        # 两根斜腿（在 YZ 平面张开）
        for sgn in (-1, 1):
            ang = sgn * 0.30
            parts.append(C.box('trestle_leg', (0.06, 0.07, 1.56), (tx, sgn * 0.215, 0.73),
                               rot=(ang, 0, 0), material='SteelDark', bevel=0.012, seg=2))
            parts.append(C.box('trestle_foot', (0.13, 0.40, 0.035), (tx, sgn * 0.42, 0.035),
                               material='Iron', bevel=0.01, seg=1))
        # 顶部铰接座与横撑
        parts.append(C.box('trestle_head', (0.10, 0.26, 0.08), (tx, 0, 1.46), material='Iron', bevel=0.012, seg=1))
        parts.append(C.bolt('trestle_bolt', (tx, -0.09, 1.46), r=0.02, h=0.045, rot=(math.pi / 2, 0, 0), material='Steel'))
        parts.append(C.bolt('trestle_bolt', (tx, 0.09, 1.46), r=0.02, h=0.045, rot=(-math.pi / 2, 0, 0), material='Steel'))
        parts.append(C.box('trestle_tie', (0.05, 0.82, 0.055), (tx, 0, 0.52), material='SteelDark', bevel=0.01, seg=1))
        # 反光片
        parts.append(C.cyl('trestle_reflector', 0.045, 0.022, loc=(tx, -0.27, 1.38), rot=(math.pi / 2, 0, 0),
                           segs=14, material='Yellow', bevel=0.005))

    # ---------- 顶部通长横杆 ----------
    parts.append(C.box('top_bar', (1.80, 0.075, 0.075), (0, 0, 1.52), material='SteelDark', bevel=0.014, seg=2))
    for ex in (-0.88, 0.88):
        parts.append(C.box('top_bar_end', (0.05, 0.11, 0.11), (ex, 0, 1.52), material='Iron', bevel=0.01, seg=1))

    # ---------- 两块折角牌面：中间略向前折出 V 形，正反面均可贴警示画布 ----------
    for sgn in (-1, 1):
        px = sgn * 0.52
        pz = 1.510
        fold = sgn * 0.24  # 绕竖轴外折
        panel = []
        # 外框
        panel.append(C.box('panel_frame_t', (1.04, 0.055, 0.05), (0, 0, 0.265), material='SteelDark', bevel=0.01, seg=1))
        panel.append(C.box('panel_frame_b', (1.04, 0.055, 0.05), (0, 0, -0.265), material='SteelDark', bevel=0.01, seg=1))
        panel.append(C.box('panel_frame_l', (0.05, 0.055, 0.48), (-0.495, 0, 0), material='SteelDark', bevel=0.01, seg=1))
        panel.append(C.box('panel_frame_r', (0.05, 0.055, 0.48), (0.495, 0, 0), material='SteelDark', bevel=0.01, seg=1))
        # 正反牌面
        pf = C.box('panel_face_f', (0.94, 0.02, 0.47), (0, -0.03, 0), material='BrakeFace', bevel=0.004, seg=1)
        pb = C.box('panel_face_b', (0.94, 0.02, 0.47), (0, 0.03, 0), material='BrakeFace', bevel=0.004, seg=1)
        C.uv_planar_y(pf, 'BrakeFace')
        C.uv_planar_y(pb, 'BrakeFace')
        panel.extend([pf, pb])
        # 吊耳
        panel.append(C.box('panel_hanger', (0.06, 0.07, 0.12), (0, 0, 0.32), material='Iron', bevel=0.01, seg=1))
        for hx in (-0.42, 0.42):
            panel.append(C.bolt('panel_rivet', (hx, -0.045, 0.24), r=0.014, h=0.028, rot=(math.pi / 2, 0, 0), material='Steel'))
            panel.append(C.bolt('panel_rivet', (hx, -0.045, -0.24), r=0.014, h=0.028, rot=(math.pi / 2, 0, 0), material='Steel'))
        m = C.Matrix.Translation((px, 0, pz)) @ C.Matrix.Rotation(fold, 4, 'Z')
        for o in panel:
            C.apply_matrix(o, m)
        parts.extend(panel)

    # ---------- 两侧沙地压脚与警示小旗 ----------
    for sx in (-0.99, 0.99):
        parts.append(C.cyl('sand_spike', 0.018, 0.36, loc=(sx, 0.0, 0.18), segs=8, material='Iron', bevel=0.004))
        parts.append(C.box('spike_head', (0.05, 0.05, 0.04), (sx, 0, 0.37), material='Orange', bevel=0.008, seg=1))

    C.join(parts, 'BrakeBoard_Static')
    C.asset_meta(theme='timing', role='dressing', archetype='barricade-board',
                 movable=[], budgetTris=7000)
    path = C.export_glb(NAME)
    if preview:
        views = [
            {'file': 'brake_board_hero.png', 'pos': (2.9, -4.2, 1.9), 'target': (0.0, 0.0, 0.95), 'lens': 46},
        ]
        C.render_views(NAME, views, sun_az=28, sun_el=42)
    return path
