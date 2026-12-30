"""M04 Dogleg 连续转向：错位护栏 + 带铰链的岔路指向板（校正路标）。

本地坐标：+X 向右、-Y 为正面、+Z 向上，原点在基座中心地面。
交互节点：SignBoard（绕本地 Y 轴转正；正面贴 SignFace 画布，背面为几何双折纹）、
LockLever（锁销手柄，indicator 角色摆动）；材质节点：LampGlow（状态灯罩）。
"""
import math
import common as C
import kit as K

NAME = 'rail_sign_board'


def build(preview=True):
    C.std('Steel', 'SteelDark', 'Iron', 'Rust', 'RustDark', 'Cream', 'Orange', 'Yellow',
          'Concrete', 'ConcreteDark', 'Timber', 'TimberDark', 'Stencil', 'White', 'Black', 'LampGlow', 'SignFace', 'Rock', 'RockDark')
    static = []
    K.pad(static, 3.8)

    # ---------- 错位护栏：左右两段前后错开，形成岔口轮廓 ----------
    K.rail_guard(static, -1.74, -0.42, 0.78, ground=0.25, post_h=0.74, rail_z=0.68, posts=[-1.64, -0.52])
    K.rail_guard(static, 0.42, 1.74, 0.16, ground=0.25, post_h=0.80, rail_z=0.76, posts=[0.52, 1.64])

    # ---------- 主立柱与旋转支座 ----------
    px, py = 0.0, 0.28
    K.anchor_plate(static, px, py, 0.25, plate=0.46, bolt_r=0.024, bolt_h=0.045)
    static.append(C.box('post', (0.16, 0.16, 2.08), (px, py, 0.25 + 1.04), material='SteelDark', bevel=0.022, seg=2))
    for bz in (0.52, 0.68, 0.84):
        static.append(C.box('post_band', (0.166, 0.166, 0.075), (px, py, bz),
                            material='Cream' if bz == 0.68 else 'Orange', bevel=0.012, seg=1))
    static.append(C.pipe('post_brace', [(px, py - 0.08, 1.86), (0.36, -0.20, 1.42), (0.62, -0.34, 0.95),
                                         (0.66, -0.38, 0.36)], 0.026, 'SteelDark'))
    # 固定轴承座与吊臂
    static.append(C.box('arm_top', (0.10, 0.42, 0.09), (px, -0.02, 1.95), material='SteelDark', bevel=0.012, seg=1))
    static.append(C.box('arm_low', (0.12, 0.34, 0.08), (px, -0.02, 1.44), material='Iron', bevel=0.012, seg=1))
    static.append(C.cyl('spindle', 0.036, 0.52, loc=(px, -0.46, 1.72), segs=14, material='Steel', bevel=0.006))
    static.append(C.cyl('bearing', 0.095, 0.07, loc=(px, -0.46, 1.46), segs=16, material='Iron', bevel=0.012))

    # ---------- 指向板节点（SignBoard） ----------
    board_parts = [
        C.box('sb_top', (1.64, 0.07, 0.075), (0, 0, 0.39), material='SteelDark', bevel=0.012, seg=2),
        C.box('sb_bot', (1.64, 0.07, 0.075), (0, 0, -0.39), material='SteelDark', bevel=0.012, seg=2),
        C.box('sb_l', (0.075, 0.07, 0.72), (-0.785, 0, 0), material='SteelDark', bevel=0.012, seg=2),
        C.box('sb_r', (0.075, 0.07, 0.72), (0.785, 0, 0), material='SteelDark', bevel=0.012, seg=2),
        C.box('sb_back', (1.50, 0.024, 0.64), (0, 0.040, 0), material='SteelDark', bevel=0.004, seg=1),
        C.box('sb_drum', (0.15, 0.16, 0.86), (0, 0.02, 0), material='Iron', bevel=0.025, seg=2),
    ]
    front = C.box('sb_front', (1.50, 0.024, 0.64), (0, -0.040, 0), material='SignFace', bevel=0.004, seg=1)
    C.uv_planar_y(front, 'SignFace')
    board_parts.append(front)
    # 背面双折纹（两道人字形折带）
    for ci, (ccx, cmat) in enumerate(((-0.24, 'Orange'), (0.20, 'Cream'))):
        for sgn in (-1, 1):
            board_parts.append(C.box('sb_chevron', (0.44, 0.016, 0.09), (ccx + sgn * 0.13, 0.058, 0),
                                     rot=(0, sgn * 0.72, 0), material=cmat, bevel=0.005, seg=1))
    for rx in (-0.70, 0.70):
        for rz in (-0.33, 0.33):
            board_parts.append(C.bolt('sb_rivet', (rx, 0.062, rz), r=0.016, h=0.03, rot=(-math.pi / 2, 0, 0), material='Steel'))
    C.make_node('SignBoard', board_parts, loc=(px, -0.46, 1.72))

    # ---------- 锁销手柄（LockLever）与限位板 ----------
    static.append(C.box('lock_plate', (0.20, 0.035, 0.34), (0.30, py - 0.095, 1.24), material='Iron', bevel=0.012, seg=1))
    static.append(C.box('lock_slot', (0.05, 0.02, 0.22), (0.30, py - 0.118, 1.24), material='Black', bevel=0.006, seg=1))
    lever_parts = [
        C.box('lk_arm', (0.05, 0.05, 0.32), (0, -0.03, 0.16), material='Steel', bevel=0.01, seg=1),
        C.cyl('lk_knob', 0.045, 0.09, loc=(0, -0.07, 0.32), rot=(math.pi / 2, 0, 0), segs=12, material='Orange', bevel=0.012),
        C.cyl('lk_pin', 0.035, 0.10, loc=(0, 0.0, 0), rot=(math.pi / 2, 0, 0), segs=10, material='SteelDark', bevel=0.008),
    ]
    C.make_node('LockLever', lever_parts, loc=(0.30, py - 0.13, 1.12))

    # ---------- 状态灯与围护件 ----------
    _, metal, _ = C.lamp_fixture('site_lamp', (px, py, 2.33), kind='beacon', material='LampGlow', scale=1.0)
    static.extend(metal)
    K.traffic_cone(static, -1.42, -1.02, ground=0.25)
    K.marker_stake(static, 1.45, -0.98, ground=0.25, h=0.58)
    K.marker_stake(static, -1.60, 0.20, ground=0.25, h=0.52)
    # 路肩碎石
    K.boulder(static, 1.48, 1.05, z=0.25, sx=0.22, sy=0.18, sz=0.14, seed=41, material='RockDark')

    C.join(static, 'RailSign_Static')
    C.asset_meta(theme='trail-sign', role='site', archetype='rail-sign-board',
                 movable=['SignBoard', 'LockLever'], budgetTris=15000)
    C.anchor('Beacon', (0, 0, 0.02))
    C.anchor('Glow_0', (0, py, 2.61))
    C.anchor('Label', (0, 0, 3.65))
    path = C.export_glb(NAME)
    if preview:
        C.render_views(NAME, [
            {'file': 'rail_sign_hero.png', 'pos': (4.4, -5.8, 2.9), 'target': (0.0, 0.1, 1.35), 'lens': 42},
            {'file': 'rail_sign_front.png', 'pos': (0.0, -6.2, 1.9), 'target': (0.0, 0.0, 1.35), 'lens': 44},
        ], sun_az=28, sun_el=40)
    return path
