"""O02 砾石浅沟：冲沟岸台 + 折叠水位尺 + 锁扣。

本地坐标：+X 向右、-Y 为正面、+Z 向上，原点在地面中心（浅沟低岸一侧）。
交互节点：StaffTop（上段尺身，绕本地 Z 轴从水平折叠位立起）、Latch（锁扣，indicator 角色）；
材质节点：LampGlow（笼罩状态灯）。
"""
import math
import common as C
import kit as K

NAME = 'gauge_staff'


def build(preview=True):
    C.std('Steel', 'SteelDark', 'Iron', 'Rust', 'RustDark', 'Cream', 'Orange', 'Yellow',
          'Concrete', 'ConcreteDark', 'Timber', 'TimberDark', 'Stencil', 'White', 'Black',
          'Rubber', 'Brass', 'Rock', 'RockDark', 'LampGlow')

    static = []
    # ---------- 低岸混凝土翼墙（中间留出过水缺口）+ 背墙 ----------
    for sx in (-1.06, 1.06):
        static.append(C.box('bank_wall', (1.16, 0.62, 0.80), (sx, 0.16, 0.32), material='Concrete', bevel=0.045, seg=2))
        static.append(C.box('bank_cap', (1.22, 0.68, 0.11), (sx, 0.16, 0.765), material='ConcreteDark', bevel=0.03, seg=2))
        # 翼墙上的砌缝与泄水孔
        static.append(C.box('bank_joint', (0.025, 0.63, 0.74), (sx - 0.24, 0.16, 0.34), material='ConcreteDark', bevel=0.004, seg=1))
        static.append(C.box('bank_drain', (0.14, 0.04, 0.08), (sx + 0.22, -0.16, 0.46), material='Black', bevel=0.01, seg=1))
    static.append(C.box('bank_back', (2.42, 0.34, 0.58), (0, 0.80, 0.22), material='ConcreteDark', bevel=0.04, seg=2))
    static.append(C.box('channel_floor', (2.3, 1.2, 0.08), (0, 0.10, -0.01), material='ConcreteDark', bevel=0.03, seg=2))
    # 沟内砾石与岸台石块
    for i, (gx, gy, gs, gm, sd) in enumerate(((-0.55, 0.12, 0.20, 'Rock', 81), (-0.22, 0.46, 0.15, 'RockDark', 82),
                                               (0.28, 0.20, 0.17, 'Rock', 83), (0.58, 0.56, 0.13, 'RockDark', 84),
                                               (-0.82, 0.58, 0.12, 'Rock', 85), (0.84, -0.30, 0.16, 'Rock', 86))):
        K.boulder(static, gx, gy, z=0.02, sx=gs * 1.15, sy=gs, sz=gs * 0.72, seed=sd, material=gm)

    # ---------- 固定下段水位尺（黑白刻度） + 导轨立柱 ----------
    SX, SY = 0.42, -0.16
    static.append(C.box('staff_base', (0.28, 0.16, 0.12), (SX, SY, 0.16), material='SteelDark', bevel=0.016, seg=1))
    for bx in (-0.09, 0.09):
        for by in (-0.045, 0.045):
            static.append(C.bolt('staff_bolt', (SX + bx, SY + by, 0.235), r=0.016, h=0.03, material='Steel'))
    # 下段尺身（白底黑格）
    static.append(C.box('staff_low', (0.15, 0.055, 1.06), (SX, SY, 0.22 + 0.53), material='White', bevel=0.012, seg=1))
    for i in range(5):
        z = 0.22 + 0.11 + i * 0.22
        static.append(C.box('staff_low_band', (0.152, 0.062, 0.105), (SX, SY, z), material='Black', bevel=0.006, seg=1))
    # 顶部铰接轴与固定导轨柱
    static.append(C.cyl('staff_hinge', 0.05, 0.16, loc=(SX, SY, 1.28), rot=(math.pi / 2, 0, 0), segs=14, material='Iron', bevel=0.01))
    static.append(C.box('guide_post', (0.09, 0.09, 2.36), (SX, SY + 0.13, 0.36 + 1.18), material='SteelDark', bevel=0.014, seg=2))
    static.append(C.box('guide_post_base', (0.26, 0.24, 0.09), (SX, SY + 0.15, 0.14), material='ConcreteDark', bevel=0.02, seg=1))
    static.append(C.box('guide_clamp', (0.22, 0.20, 0.08), (SX, SY + 0.06, 2.42), material='Iron', bevel=0.014, seg=1))
    static.append(C.bolt('guide_bolt', (SX, SY - 0.08, 2.42), r=0.018, h=0.035, rot=(math.pi / 2, 0, 0), material='Steel'))

    # ---------- 可动上段尺身节点（StaffTop）：本地 +Z 为尺身方向，绕本地 Z 轴立起 ----------
    top_parts = [
        C.box('staff_up', (0.145, 0.05, 1.02), (0, 0, 0.54), material='White', bevel=0.012, seg=1),
        C.box('staff_up_cap', (0.17, 0.075, 0.06), (0, 0, 1.08), material='SteelDark', bevel=0.012, seg=1),
        C.cyl('staff_up_pin', 0.035, 0.15, loc=(0, 0, 0), rot=(math.pi / 2, 0, 0), segs=12, material='Iron', bevel=0.008),
    ]
    for i in range(4):
        top_parts.append(C.box('staff_up_band', (0.147, 0.056, 0.10), (0, 0, 0.14 + i * 0.22), material='Black', bevel=0.006, seg=1))
    top_parts.append(C.box('staff_flag', (0.24, 0.03, 0.12), (0.14, 0, 0.94), material='Orange', bevel=0.008, seg=1))
    C.make_node('StaffTop', top_parts, loc=(SX, SY, 1.28))

    # ---------- 锁扣节点（Latch）：夹住下段尺身 ----------
    static.append(C.box('latch_plate', (0.20, 0.035, 0.26), (SX, SY - 0.10, 1.06), material='SteelDark', bevel=0.012, seg=1))
    latch_parts = [
        C.box('latch_arm', (0.055, 0.055, 0.24), (0, -0.04, 0.12), material='Steel', bevel=0.01, seg=1),
        C.cyl('latch_knob', 0.04, 0.09, loc=(0, -0.08, 0.24), rot=(math.pi / 2, 0, 0), segs=12, material='Orange', bevel=0.01),
        C.cyl('latch_hub', 0.038, 0.10, loc=(0, -0.03, 0), rot=(math.pi / 2, 0, 0), segs=10, material='Iron', bevel=0.008),
    ]
    C.make_node('Latch', latch_parts, loc=(SX, SY - 0.115, 0.94))

    # ---------- 左翼墙上的旧水位标尺与标高牌 ----------
    static.append(C.box('wall_gauge', (0.34, 0.03, 0.52), (-0.78, -0.17, 0.44), material='Cream', bevel=0.01, seg=1))
    for i in range(4):
        static.append(C.box('wall_gauge_band', (0.345, 0.036, 0.065), (-0.78, -0.17, 0.26 + i * 0.13), material='SteelDark', bevel=0.006, seg=1))
        static.append(C.box('wall_gauge_tick', (0.14, 0.04, 0.02), (-0.73, -0.175, 0.33 + i * 0.13), material='Orange', bevel=0.004, seg=1))
    static.append(C.box('sign_plate', (0.96, 0.04, 0.26), (-0.56, 0.12, 0.92), material='SteelDark', bevel=0.014, seg=2))
    static.append(C.text('sign_txt', '水位尺 · 低岸', size=0.115, loc=(-0.56, 0.093, 0.935), extrude=0.008, material='Stencil', cjk=True))
    static.append(C.text('sign_sub', 'WASH GAUGE', size=0.048, loc=(-0.56, 0.093, 0.835), extrude=0.004, material='Stencil', cjk=False))

    # ---------- 状态灯、矮桩与路锥 ----------
    lens_center = K.beacon_post(static, -0.86, -0.05, ground=0.80, post_h=1.10, material='LampGlow', scale=0.92)
    K.marker_stake(static, -0.92, -0.92, ground=0.02, h=0.55)
    K.marker_stake(static, 1.05, -0.92, ground=0.02, h=0.50)
    K.traffic_cone(static, 1.34, 0.44, ground=0.02)

    C.join(static, 'GaugeStaff_Static')
    C.asset_meta(theme='instrument', role='site', archetype='gauge-staff',
                 movable=['StaffTop', 'Latch'], budgetTris=9500)
    C.anchor('Beacon', (0, 0, 0.03))
    C.anchor('Glow_0', lens_center)
    C.anchor('Label', (0, 0, 3.25))
    path = C.export_glb(NAME)
    if preview:
        C.render_views(NAME, [
            {'file': 'gauge_staff_hero.png', 'pos': (4.6, -5.6, 2.7), 'target': (0.0, 0.1, 1.25), 'lens': 42},
            {'file': 'gauge_staff_front.png', 'pos': (0.0, -6.2, 1.9), 'target': (0.0, 0.1, 1.2), 'lens': 44},
        ], sun_az=28, sun_el=40)
    return path
