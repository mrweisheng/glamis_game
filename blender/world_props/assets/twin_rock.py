"""O05 Lizard Hill 远眺：两块错位观景石 + 双峰测绘刻痕（自然纪念点）。

本地坐标：+X 向右、-Y 为正面、+Z 向上，原点在地面中心。
自然点不设混凝土基座、不装灯具、不带可动机构；现场靠双峰剪影与刻痕石板被记住，
完成后只更新手记与悬浮状态。锚点：Beacon、Label。
"""
import math
import common as C
import kit as K

NAME = 'twin_rock'


def build(preview=True):
    C.std('Rock', 'RockDark', 'RockCrack', 'Brass', 'SteelDark')

    static = []

    # ---------- 双峰主体：左高右低、前后错位的两块巨石 ----------
    K.boulder(static, -0.88, 0.62, z=-0.10, sx=0.94, sy=0.80, sz=1.82, seed=91, material='Rock', name='peak_main')
    K.boulder(static, 0.78, 0.76, z=-0.10, sx=0.76, sy=0.70, sz=1.26, seed=92, material='Rock', name='peak_second')
    # 基座岩群与可坐矮石
    K.boulder(static, -1.95, 0.35, z=-0.04, sx=0.62, sy=0.52, sz=0.52, seed=93, material='RockDark')
    K.boulder(static, 1.80, 0.48, z=-0.04, sx=0.54, sy=0.46, sz=0.44, seed=94, material='RockDark')
    K.boulder(static, 0.10, 1.42, z=-0.04, sx=0.72, sy=0.58, sz=0.40, seed=95, material='RockDark')
    K.boulder(static, -0.48, -0.88, z=0.0, sx=0.46, sy=0.38, sz=0.28, seed=96, material='Rock')
    K.boulder(static, 1.38, -0.92, z=0.0, sx=0.24, sy=0.20, sz=0.15, seed=97, material='RockDark')
    K.boulder(static, -1.62, -1.02, z=0.0, sx=0.20, sy=0.18, sz=0.12, seed=98, material='RockDark')
    K.boulder(static, 0.92, -1.42, z=0.0, sx=0.16, sy=0.14, sz=0.10, seed=99, material='RockDark')
    # 前方平整退台石
    static.append(C.box('ledge_stone', (1.50, 0.78, 0.16), (0.12, -1.32, 0.03), rot=(0, 0.03, 0), material='RockDark', bevel=0.07, seg=2))

    # ---------- 刻痕石板（面向来车的一侧，刻着双峰轮廓与水准点） ----------
    SX, SY, SZ = 0.0, -0.42, 0.40
    static.append(C.box('etch_slab', (1.34, 0.30, 0.74), (SX, SY, SZ), rot=(0.05, 0, 0.015), material='Rock', bevel=0.12, seg=2))
    FY = SY - 0.158  # 石板正面（略带倾斜，刻痕贴近正面）
    # 双峰轮廓：左峰高、右峰低，共用一条基线（低处看只剩一峰的对照）
    for cx, half_w, h, tilt in ((-0.24, 0.27, 0.31, 0.0), (0.25, 0.23, 0.22, 0.0)):
        base_z = SZ - 0.17
        apex_z = base_z + h
        slope = math.atan2(h, half_w)
        length = math.hypot(half_w, h)
        mid_z = (base_z + apex_z) / 2
        static.append(C.box('etch_left', (length, 0.012, 0.028), (cx - half_w / 2, FY, mid_z), rot=(0, -slope, 0),
                            material='RockCrack', bevel=0.004, seg=1))
        static.append(C.box('etch_right', (length, 0.012, 0.028), (cx + half_w / 2, FY, mid_z), rot=(0, slope, 0),
                            material='RockCrack', bevel=0.004, seg=1))
    static.append(C.box('etch_base', (0.92, 0.012, 0.028), (0.0, FY, SZ - 0.17), material='RockCrack', bevel=0.004, seg=1))
    # 刻字与铜水准点
    static.append(C.text('etch_txt', '双峰', size=0.088, loc=(0.0, FY - 0.002, SZ + 0.255), extrude=0.005, material='RockCrack', cjk=True))
    static.append(C.cyl('benchmark', 0.065, 0.03, loc=(0.50, FY, SZ - 0.02), rot=(math.pi / 2, 0, 0), segs=16, material='Brass', bevel=0.008))
    static.append(C.box('benchmark_slot', (0.085, 0.014, 0.018), (0.50, FY - 0.02, SZ - 0.02), material='RockCrack', bevel=0.003, seg=1))
    # 刻痕下的小标尺
    for i in range(5):
        static.append(C.box('etch_tick', (0.02, 0.012, 0.05 if i % 2 == 0 else 0.03),
                            (-0.36 + i * 0.18, FY, SZ - 0.255), material='RockCrack', bevel=0.003, seg=1))

    C.join(static, 'TwinRock_Static')
    C.asset_meta(theme='natural', role='site', archetype='twin-view-rock',
                 movable=[], budgetTris=9000)
    C.anchor('Beacon', (0, 0, 0.04))
    C.anchor('Label', (0, 0, 3.25))
    path = C.export_glb(NAME)
    if preview:
        C.render_views(NAME, [
            {'file': 'twin_rock_hero.png', 'pos': (4.6, -6.6, 2.9), 'target': (0.0, 0.2, 1.05), 'lens': 42},
            {'file': 'twin_rock_front.png', 'pos': (0.0, -7.0, 1.9), 'target': (0.0, 0.2, 1.05), 'lens': 44},
        ], sun_az=28, sun_el=40)
    return path
