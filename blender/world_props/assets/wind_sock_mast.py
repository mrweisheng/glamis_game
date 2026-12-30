"""M05 Brawley Slide 侧坡：坡肩测风架 + 收拢风袋 + 卷索绞盘。

本地坐标：+X 向右、-Y 为正面、+Z 向上，原点在基座中心地面。
交互节点：Wheel（卷索绞盘，绕本地 Z 轴自转）、SockOpen（展开风袋，随环境风摆动）、
SockFurled（收拢风袋，完成前显示）；材质节点：LampGlow（笼罩状态灯）。
"""
import math
import common as C
import kit as K

NAME = 'wind_sock_mast'

# 风袋水平展开方向（Three 本地 +X）
MAST_X, MAST_Y = 0.0, 0.18
MAST_TOP = 5.52
SOCK_MOUNT = (0.0, -0.44, 5.36)


def build(preview=True):
    C.std('Steel', 'SteelDark', 'Iron', 'Rust', 'Cream', 'Orange', 'Yellow', 'Concrete',
          'ConcreteDark', 'Rubber', 'Brass', 'Stencil', 'White', 'Black', 'LampGlow', 'Timber', 'TimberDark', 'Rock', 'RockDark')
    C.M('ClothSockOrange', C.PAL['orange'], metallic=0.0, rough=0.86, double=True)
    C.M('ClothSockWhite', C.PAL['cream'], metallic=0.0, rough=0.86, double=True)

    static = []
    K.pad(static, 3.2)

    # ---------- 主杆、斜撑与地锚拉索 ----------
    K.anchor_plate(static, MAST_X, MAST_Y, 0.25, plate=0.40, bolt_r=0.022, bolt_h=0.04)
    static.append(C.cyl('mast', 0.088, 5.30, loc=(MAST_X, MAST_Y, 0.25 + 2.65), r2=0.05, segs=18,
                        material='Steel', bevel=0.008))
    static.append(C.lathe('mast_cap', [(0.0, 0.0), (0.08, 0.0), (0.085, 0.06), (0.05, 0.12), (0.0, 0.15)],
                          segs=14, loc=(MAST_X, MAST_Y, MAST_TOP - 0.02), material='SteelDark'))
    for i, a in enumerate((math.radians(90), math.radians(210), math.radians(330))):
        ax, ay = MAST_X + math.cos(a) * 1.32, MAST_Y + math.sin(a) * 1.32
        static.append(C.cyl('guy_block', 0.16, 0.22, loc=(ax, ay, 0.31), segs=12, material='ConcreteDark', bevel=0.02))
        static.append(C.box('guy_foot', (0.20, 0.20, 0.035), (ax, ay, 0.44), material='Iron', bevel=0.008, seg=1))
        static.append(C.torus('guy_eye', 0.045, 0.012, loc=(ax, ay, 0.50), rot=(math.pi / 2, 0, 0), material='Steel', seg_major=12, seg_minor=6))
        static.append(C.cable(f'guy_{i}', [(ax, ay, 0.50), (MAST_X + math.cos(a) * 0.22, MAST_Y + math.sin(a) * 0.22, 4.55)], 0.011, 'Steel'))
    # 反光带
    for bz in (1.05, 1.35):
        r = 0.088 - (bz - 0.25) / 5.30 * 0.038
        static.append(C.cyl('mast_band', r + 0.008, 0.16, loc=(MAST_X, MAST_Y, bz), segs=18,
                            material='Cream' if bz > 1.2 else 'Orange', bevel=0.004))

    # ---------- 顶部横担：风速计 + 风向标 + 风袋挑臂 ----------
    ARM_Z = 4.86
    static.append(C.box('arm', (1.56, 0.07, 0.075), (MAST_X, MAST_Y, ARM_Z), material='SteelDark', bevel=0.012, seg=2))
    for sx in (-0.70, 0.70):
        static.append(C.pipe('arm_brace', [(MAST_X + sx * 0.12, MAST_Y, ARM_Z - 0.55), (MAST_X + sx * 0.45, MAST_Y, ARM_Z - 0.22),
                                           (MAST_X + sx * 0.78, MAST_Y, ARM_Z - 0.02)], 0.022, 'SteelDark'))
    # 风速计（左端）
    ax = MAST_X - 0.62
    static.append(C.cyl('anemo_rod', 0.022, 0.46, loc=(ax, MAST_Y, ARM_Z + 0.24), segs=10, material='Steel'))
    static.append(C.cyl('anemo_hub', 0.05, 0.10, loc=(ax, MAST_Y, ARM_Z + 0.47), segs=12, material='SteelDark', bevel=0.01))
    for i in range(3):
        a = math.tau * i / 3 + 0.3
        cx, cy = ax + math.cos(a) * 0.26, MAST_Y + math.sin(a) * 0.26
        static.append(C.pipe('anemo_arm', [(ax, MAST_Y, ARM_Z + 0.47), (cx, cy, ARM_Z + 0.47)], 0.011, 'Steel'))
        static.append(C.lathe('anemo_cup', [(0.0, 0.0), (0.075, 0.015), (0.085, 0.06), (0.06, 0.085), (0.0, 0.09)],
                              segs=12, loc=(cx, cy, ARM_Z + 0.43), material='Steel'))
    # 风向标（右端）
    vx = MAST_X + 0.60
    static.append(C.cyl('vane_rod', 0.022, 0.42, loc=(vx, MAST_Y, ARM_Z + 0.22), segs=10, material='Steel'))
    static.append(C.box('vane_arrow', (0.58, 0.022, 0.10), (vx, MAST_Y, ARM_Z + 0.42), material='SteelDark', bevel=0.008, seg=1))
    static.append(C.box('vane_tail', (0.22, 0.022, 0.24), (vx + 0.22, MAST_Y, ARM_Z + 0.42), material='Orange', bevel=0.008, seg=1))
    static.append(C.cyl('vane_tip', 0.055, 0.14, loc=(vx - 0.34, MAST_Y, ARM_Z + 0.42), rot=(0, -math.pi / 2, 0), segs=4,
                        material='Orange', bevel=0.006))
    # 风袋挑臂与回转座（朝正面挑出）
    static.append(C.pipe('sock_boom', [(MAST_X, MAST_Y, 5.42), (0.0, 0.0, 5.50), (0.0, -0.28, 5.44), SOCK_MOUNT], 0.03, 'SteelDark'))
    static.append(C.cyl('sock_swivel', 0.07, 0.10, loc=(0.0, -0.30, 5.42), segs=12, material='Iron', bevel=0.012))

    # ---------- 展开风袋节点（SockOpen） ----------
    sock_parts = []
    # 袋口钢圈（位于 YZ 平面）
    sock_parts.append(C.torus('sock_hoop', 0.25, 0.018, loc=(0.02, 0, 0), rot=(0, math.pi / 2, 0), material='Steel', seg_major=22, seg_minor=6))
    # 五段锥形布袋（橙白相间，双面材质）
    bands = [('ClothSockOrange', 0.245, 0.215), ('ClothSockWhite', 0.215, 0.185), ('ClothSockOrange', 0.185, 0.155),
             ('ClothSockWhite', 0.155, 0.128), ('ClothSockOrange', 0.128, 0.105)]
    xcur = 0.05
    for i, (mat, r0, r1) in enumerate(bands):
        seg = 0.37
        sock_parts.append(C.cyl(f'sock_band{i}', r0, seg, loc=(xcur + seg / 2, 0, 0), rot=(0, math.pi / 2, 0),
                                r2=r1, segs=20, material=mat, bevel=0.0))
        xcur += seg
    for hx in (0.42, 0.80, 1.18, 1.56):
        rr = 0.25 - (hx / 1.90) * 0.145
        sock_parts.append(C.torus('sock_ring', rr + 0.012, 0.009, loc=(hx, 0, 0), rot=(0, math.pi / 2, 0),
                                  material='SteelDark', seg_major=18, seg_minor=5))
    sock_open = C.make_node('SockOpen', sock_parts, loc=SOCK_MOUNT)

    # ---------- 收拢风袋节点（SockFurled） ----------
    furled_parts = [
        C.torus('furled_strap_a', 0.085, 0.015, loc=(0.0, 0.0, -0.16), material='Rubber', seg_major=14, seg_minor=6),
        C.torus('furled_strap_b', 0.08, 0.015, loc=(0.0, 0.0, -0.68), material='Rubber', seg_major=14, seg_minor=6),
        C.lathe('furled_roll', [(0.0, -0.98), (0.06, -0.94), (0.085, -0.86), (0.10, -0.60), (0.105, -0.22),
                                (0.09, -0.02), (0.05, 0.04), (0.0, 0.06)],
                segs=16, loc=(0.0, 0.0, 0.0), material='ClothSockOrange'),
        C.cyl('furled_band_a', 0.102, 0.10, loc=(0.0, 0.0, -0.28), segs=16, material='ClothSockWhite'),
        C.cyl('furled_band_b', 0.10, 0.10, loc=(0.0, 0.0, -0.66), segs=16, material='ClothSockWhite'),
    ]
    sock_furled = C.make_node('SockFurled', furled_parts, loc=SOCK_MOUNT)

    # ---------- 绞盘节点（Wheel）：盘面在 XZ 平面、朝正面 -Y，绕本地 Z 轴（Three 本地 Z）自转 ----------
    wx, wy, wz = 0.0, MAST_Y - 0.30, 1.12
    static.append(C.box('winch_plate', (0.50, 0.05, 0.44), (wx, MAST_Y - 0.10, wz), material='SteelDark', bevel=0.014, seg=2))
    static.append(C.box('winch_arm', (0.10, 0.24, 0.09), (wx, MAST_Y - 0.06, wz + 0.26), material='Iron', bevel=0.012, seg=1))
    wheel_parts = [
        C.cyl('spool_a', 0.17, 0.035, loc=(0, 0.10, 0), rot=(math.pi / 2, 0, 0), segs=20, material='SteelDark', bevel=0.01),
        C.cyl('spool_b', 0.17, 0.035, loc=(0, -0.10, 0), rot=(math.pi / 2, 0, 0), segs=20, material='SteelDark', bevel=0.01),
        C.cyl('spool_core', 0.115, 0.18, loc=(0, 0, 0), rot=(math.pi / 2, 0, 0), segs=18, material='Rubber'),
        C.torus('spool_rope', 0.125, 0.028, loc=(0, -0.05, 0), rot=(math.pi / 2, 0, 0), material='Rubber', seg_major=18, seg_minor=7),
        C.torus('spool_rope_b', 0.125, 0.028, loc=(0, 0.03, 0), rot=(math.pi / 2, 0, 0), material='Rubber', seg_major=18, seg_minor=7),
        C.box('crank_arm', (0.05, 0.045, 0.30), (0.15, -0.14, 0.11), rot=(0, 0.72, 0), material='SteelDark', bevel=0.01, seg=1),
        C.cyl('crank_knob', 0.032, 0.16, loc=(0.27, -0.22, 0.20), rot=(math.pi / 2, 0, 0), segs=10, material='Orange', bevel=0.008),
        C.cyl('spool_hub', 0.055, 0.14, loc=(0, -0.14, 0), rot=(math.pi / 2, 0, 0), segs=14, material='Brass', bevel=0.01),
    ]
    C.make_node('Wheel', wheel_parts, loc=(wx, wy, wz))
    # 卷索：从绞盘引到风袋回转座
    static.append(C.cable('rope', [(wx + 0.04, wy - 0.02, wz + 0.16), (0.06, MAST_Y - 0.05, 2.55),
                                   (0.03, MAST_Y + 0.02, 4.25), (0.0, -0.32, 5.36)], 0.015, 'Rubber'))

    # ---------- 控制箱与状态灯 ----------
    static.append(C.box('ctl_box', (0.26, 0.18, 0.34), (0.0, MAST_Y - 0.20, 1.78), material='SteelDark', bevel=0.018, seg=2))
    static.append(C.box('ctl_lid', (0.22, 0.02, 0.28), (0.0, MAST_Y - 0.30, 1.78), material='Iron', bevel=0.008, seg=1))
    static.append(C.cyl('ctl_dial', 0.075, 0.03, loc=(0.0, MAST_Y - 0.315, 1.83), rot=(math.pi / 2, 0, 0), segs=16, material='White', bevel=0.006))
    static.append(C.pipe('ctl_conduit', [(0.08, MAST_Y - 0.14, 1.95), (0.08, MAST_Y - 0.10, 2.45), (0.05, MAST_Y - 0.06, 2.78)], 0.018, 'Steel'))
    # 状态灯挑臂（约 2.5 米高，正面）
    static.append(C.box('lamp_arm', (0.05, 0.34, 0.05), (0.0, MAST_Y - 0.16, 2.52), material='SteelDark', bevel=0.01, seg=1))
    _, metal, _ = C.lamp_fixture('site_lamp', (0.0, MAST_Y - 0.36, 2.50), kind='beacon', material='LampGlow', scale=0.95)
    static.extend(metal)

    # ---------- 现场小件 ----------
    K.crate(static, 0.95, 0.95, ground=0.25, size=0.50, rot_z=0.30)
    K.traffic_cone(static, -1.05, -0.88, ground=0.25)
    K.marker_stake(static, 1.28, -0.72, ground=0.25, h=0.56)
    K.marker_stake(static, -1.26, 0.62, ground=0.25, h=0.52)
    K.boulder(static, 1.42, 0.96, z=0.25, sx=0.22, sy=0.2, sz=0.15, seed=52, material='RockDark')

    C.join(static, 'WindSock_Static')
    C.asset_meta(theme='instrument', role='site', archetype='wind-sock-mast',
                 movable=['Wheel', 'SockOpen', 'SockFurled'], budgetTris=14000)
    C.anchor('Beacon', (0, 0, 0.02))
    C.anchor('Glow_0', (0.0, MAST_Y - 0.36, 2.77))
    C.anchor('Label', (0, 0, 6.15))
    path = C.export_glb(NAME)
    if preview:
        C.render_views(NAME, [
            {'file': 'wind_sock_hero.png', 'pos': (8.6, -12.2, 5.4), 'target': (0.0, 0.1, 2.85), 'lens': 34},
            {'file': 'wind_sock_top.png', 'pos': (3.6, -5.2, 6.1), 'target': (0.2, 0.2, 4.9), 'lens': 40},
        ], sun_az=28, sun_el=40)
    return path
