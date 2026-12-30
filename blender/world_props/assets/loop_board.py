"""O04 Gecko Loop 环线：缺口式入口标 + 双面环线图板 + 定位销。

本地坐标：+X 向右、-Y 为正面、+Z 向上，原点在基座中心地面。
交互节点：LoopBoard（绕本地 Y 轴翻面转正；正面贴 SignFace 环线画布）、Pin（定位销，indicator 角色）；
材质节点：LampGlow（状态灯罩）。
"""
import math
import common as C
import kit as K

NAME = 'loop_board'


def build(preview=True):
    C.std('Steel', 'SteelDark', 'Iron', 'Rust', 'RustDark', 'Cream', 'Orange', 'Yellow',
          'Concrete', 'ConcreteDark', 'Timber', 'TimberDark', 'Stencil', 'White', 'Black',
          'Brass', 'RockDark', 'LampGlow', 'SignFace')
    static = []
    K.pad(static, 3.4)

    # ---------- 门形入口架：两根木柱 + 中间带缺口的横梁 ----------
    PX, PY, BASE, TOP = 1.28, 0.40, 0.25, 2.56
    for sx in (-PX, PX):
        static.append(C.box('post', (0.17, 0.17, TOP - BASE), (sx, PY, (TOP + BASE) / 2), material='TimberDark', bevel=0.026, seg=2))
        static.append(C.box('post_shoe', (0.28, 0.28, 0.14), (sx, PY, BASE + 0.06), material='SteelDark', bevel=0.016, seg=2))
        for bx in (-0.09, 0.09):
            for by in (-0.09, 0.09):
                static.append(C.bolt('shoe_bolt', (sx + bx, PY + by, BASE + 0.15), r=0.018, h=0.036, material='Steel'))
        static.append(C.box('post_band', (0.185, 0.185, 0.14), (sx, PY, 0.78), material='Orange', bevel=0.018, seg=1))
        static.append(C.box('post_band_c', (0.188, 0.188, 0.05), (sx, PY, 0.92), material='Cream', bevel=0.014, seg=1))
    # 横梁左右两段，中间留 0.34m 缺口（“缺口式入口标”）
    BEAM_Z = 2.58
    for sx in (-1, 1):
        static.append(C.box('beam', (1.16, 0.17, 0.21), (sx * 0.76, PY, BEAM_Z), material='TimberDark', bevel=0.024, seg=2))
        static.append(C.box('beam_cap', (0.06, 0.20, 0.25), (sx * 0.18, PY, BEAM_Z), material='Orange', bevel=0.012, seg=1))
    # 缺口上方的小支杆与悬挂轴
    static.append(C.box('notch_bridge', (0.46, 0.10, 0.09), (0, PY, BEAM_Z + 0.17), material='SteelDark', bevel=0.014, seg=1))
    static.append(C.cyl('spindle', 0.04, 0.44, loc=(0, PY - 0.10, BEAM_Z - 0.14), segs=14, material='Steel', bevel=0.006))
    # 斜撑
    for sx in (-PX, PX):
        static.append(C.box('brace', (0.09, 0.09, 0.70), (sx * 0.82, PY, BEAM_Z - 0.30), rot=(0, sx * 0.72, 0), material='Timber', bevel=0.016, seg=2))

    # ---------- 双面环线图板节点（LoopBoard） ----------
    BZ = 1.72
    board_parts = [
        C.box('lb_top', (1.58, 0.07, 0.075), (0, 0, 0.56), material='SteelDark', bevel=0.014, seg=2),
        C.box('lb_bot', (1.58, 0.07, 0.075), (0, 0, -0.56), material='SteelDark', bevel=0.014, seg=2),
        C.box('lb_l', (0.075, 0.07, 1.05), (-0.755, 0, 0), material='SteelDark', bevel=0.014, seg=2),
        C.box('lb_r', (0.075, 0.07, 1.05), (0.755, 0, 0), material='SteelDark', bevel=0.014, seg=2),
        C.box('lb_back', (1.44, 0.026, 0.94), (0, 0.042, 0), material='SteelDark', bevel=0.004, seg=1),
        C.box('lb_drum', (0.16, 0.13, 1.10), (0, 0.02, 0), material='Iron', bevel=0.03, seg=2),
        C.box('lb_hanger', (0.09, 0.10, 0.24), (0, 0.02, 0.64), material='SteelDark', bevel=0.014, seg=1),
    ]
    front = C.box('lb_front', (1.44, 0.026, 0.94), (0, -0.042, 0), material='SignFace', bevel=0.004, seg=1)
    C.uv_planar_y(front, 'SignFace')
    board_parts.append(front)
    # 背面：交叉加强筋 + 铆钉（转正前看到的一面）
    for ang in (0.62, -0.62):
        board_parts.append(C.box('lb_back_rib', (1.30, 0.03, 0.075), (0, 0.062, 0), rot=(0, ang, 0), material='TimberDark', bevel=0.01, seg=1))
    for rx in (-0.66, 0.66):
        for rz in (-0.46, 0.46):
            board_parts.append(C.bolt('lb_rivet', (rx, 0.064, rz), r=0.017, h=0.03, rot=(-math.pi / 2, 0, 0), material='Steel'))
    C.make_node('LoopBoard', board_parts, loc=(0, PY - 0.10, BZ))

    # ---------- 定位销节点（Pin）：装在右柱内侧，锁住板面 ----------
    static.append(C.box('pin_plate', (0.26, 0.04, 0.30), (1.06, PY - 0.10, 1.72), material='Iron', bevel=0.012, seg=1))
    pin_parts = [
        C.box('pin_arm', (0.05, 0.05, 0.24), (0, -0.04, 0.12), material='Steel', bevel=0.01, seg=1),
        C.cyl('pin_knob', 0.04, 0.09, loc=(0, -0.08, 0.24), rot=(math.pi / 2, 0, 0), segs=12, material='Orange', bevel=0.01),
        C.cyl('pin_hub', 0.035, 0.09, loc=(0, -0.03, 0), rot=(math.pi / 2, 0, 0), segs=10, material='Iron', bevel=0.008),
    ]
    C.make_node('Pin', pin_parts, loc=(1.06, PY - 0.125, 1.60))

    # ---------- 状态灯与现场小件 ----------
    _, metal, _ = C.lamp_fixture('site_lamp', (-PX, PY, TOP + 0.03), kind='beacon', material='LampGlow', scale=0.98)
    static.extend(metal)
    K.marker_stake(static, -1.08, -0.82, ground=0.25, h=0.58)
    K.marker_stake(static, 1.08, -0.82, ground=0.25, h=0.52)
    K.traffic_cone(static, -1.42, 0.62, ground=0.25)
    K.boulder(static, 1.42, 0.85, z=0.25, sx=0.2, sy=0.18, sz=0.13, seed=45, material='RockDark')

    C.join(static, 'LoopBoard_Static')
    C.asset_meta(theme='trail-sign', role='site', archetype='loop-board',
                 movable=['LoopBoard', 'Pin'], budgetTris=8500)
    C.anchor('Beacon', (0, 0, 0.02))
    C.anchor('Glow_0', (-PX, PY, TOP + 0.31))
    C.anchor('Label', (0, 0, 4.05))
    path = C.export_glb(NAME)
    if preview:
        C.render_views(NAME, [
            {'file': 'loop_board_hero.png', 'pos': (4.4, -5.8, 3.0), 'target': (0.0, 0.1, 1.65), 'lens': 42},
            {'file': 'loop_board_front.png', 'pos': (0.0, -6.4, 2.0), 'target': (0.0, 0.0, 1.65), 'lens': 44},
        ], sun_az=28, sun_el=40)
    return path
