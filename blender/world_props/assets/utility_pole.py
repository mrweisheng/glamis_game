"""旧路基残存木电线杆（utility_pole）：风化木杆 + 双层横担 + 陶瓷绝缘子 + 脚钉 + 基础石墩。

本地坐标：+X 向右、-Y 为正面、+Z 向上，原点在柱脚地面。
横担沿本地 X 方向（2.6 米），运行时按路段法线朝向并实例化排列；电线锚点见 WireL / WireR。
"""
import math
import common as C
import kit as K

NAME = 'utility_pole'


def build(preview=True):
    C.std('Steel', 'SteelDark', 'Iron', 'Rust', 'RustDark', 'Cream', 'Orange', 'Concrete', 'ConcreteDark',
          'Timber', 'TimberDark', 'Ceramic', 'Rock', 'RockDark', 'Rubber')
    static = []

    # ---------- 基础石墩 + 木杆（略收分） ----------
    static.append(C.box('footing', (0.56, 0.56, 0.36), (0, 0, -0.02), material='ConcreteDark', bevel=0.05, seg=2))
    static.append(C.box('footing_cap', (0.46, 0.46, 0.08), (0, 0, 0.18), material='Concrete', bevel=0.02, seg=2))
    static.append(C.cyl('pole', 0.165, 8.25, loc=(0, 0, 0.12 + 4.125), r2=0.105, segs=14, material='Timber', bevel=0.02))
    # 杆身铁箍与锈带
    for bz, mat in ((0.55, 'Iron'), (2.05, 'RustDark'), (6.55, 'Iron')):
        static.append(C.cyl('pole_band', 0.185 if bz < 2.5 else 0.165, 0.10, loc=(0, 0, bz), segs=14, material=mat, bevel=0.012))
    # 杆顶铁帽
    static.append(C.lathe('top_cap', [(0.0, 0.0), (0.115, 0.0), (0.13, 0.04), (0.07, 0.10), (0.0, 0.12)],
                          segs=12, loc=(0, 0, 8.36), material='RustDark'))
    # 脚钉（两侧交错）
    for k in range(9):
        hz = 1.6 + k * 0.62
        sx = 0.13 if k % 2 == 0 else -0.13
        r_at = 0.165 - 0.06 * (hz / 8.25)
        static.append(C.bolt('climb_peg', (sx + (0.06 if sx > 0 else -0.06), 0, hz), r=0.02, h=0.08,
                             rot=(0, math.pi / 2, 0), material='SteelDark'))

    # ---------- 双层横担（上 7.55 / 下 6.95 米） ----------
    for ai, (az, arm_len, ins_xs) in enumerate(((7.55, 2.62, (-1.12, 0.0, 1.12)), (6.95, 2.10, (-0.80, 0.80)))):
        static.append(C.box('arm', (arm_len, 0.12, 0.13), (0, 0.0, az), material='TimberDark', bevel=0.016, seg=2))
        # 钢夹板与螺栓
        static.append(C.box('arm_clamp', (0.16, 0.24, 0.22), (0, 0, az), material='Iron', bevel=0.016, seg=2))
        for bx in (-0.07, 0.07):
            static.append(C.bolt('clamp_bolt', (bx, -0.13, az), r=0.02, h=0.05, rot=(math.pi / 2, 0, 0), material='Steel'))
            static.append(C.bolt('clamp_bolt', (bx, 0.13, az), r=0.02, h=0.05, rot=(-math.pi / 2, 0, 0), material='Steel'))
        # 斜撑（杆身到横担两端）
        for sx in (-1, 1):
            static.append(C.pipe('arm_brace', [(0, sx * 0.05, az - 0.62), (sx * 0.72, 0, az - 0.12), (sx * 0.98, 0, az - 0.04)],
                                 0.024, 'SteelDark', resolution=6))
        # 陶瓷绝缘子（立式：钢脚螺栓 + 瓷裙 + 顶帽）
        for ix in ins_xs:
            static.append(C.bolt('insul_pin', (ix, 0, az + 0.09), r=0.03, h=0.10, material='Iron'))
            static.append(C.lathe('insulator', [(0.0, 0.0), (0.055, 0.0), (0.085, 0.045), (0.055, 0.085), (0.08, 0.125),
                                                (0.05, 0.165), (0.065, 0.195), (0.045, 0.225), (0.0, 0.24)],
                                  segs=14, loc=(ix, 0, az + 0.12), material='Ceramic'))
            static.append(C.box('insul_tie', (0.03, 0.05, 0.06), (ix - 0.055, 0, az + 0.20), material='SteelDark', bevel=0.008, seg=1))
        # 横担端部防电环/加强片
        for sx in (-arm_len / 2 + 0.03, arm_len / 2 - 0.03):
            static.append(C.box('arm_end', (0.04, 0.15, 0.16), (sx, 0, az), material='Iron', bevel=0.01, seg=1))

    # 杆脚散石与一截断落旧线（垂在杆侧）
    K.boulder(static, -0.48, 0.34, z=-0.04, sx=0.34, sy=0.28, sz=0.22, seed=701, material='Rock')
    K.boulder(static, 0.42, -0.38, z=-0.03, sx=0.26, sy=0.22, sz=0.16, seed=702, material='RockDark')
    static.append(C.pipe('old_wire_stub', [(1.12, 0, 7.80), (1.22, 0.12, 7.42), (1.18, 0.16, 6.98), (1.04, 0.10, 6.72)], 0.012, 'Rubber', resolution=5))

    C.join(static, 'UtilityPole_Static')
    C.asset_meta(theme='trail', role='landmark', archetype='old-utility-pole', movable=[], budgetTris=9000)
    C.anchor('Top', (0, 0, 8.42))
    C.anchor('WireL', (-1.12, 0, 7.90))
    C.anchor('WireR', (1.12, 0, 7.90))
    path = C.export_glb(NAME)
    if preview:
        C.render_views(NAME, [
            {'file': 'utility_pole_hero.png', 'pos': (7.4, -11.2, 8.4), 'target': (0.0, 0.0, 4.5), 'lens': 40},
            {'file': 'utility_pole_top.png', 'pos': (2.6, -4.4, 8.4), 'target': (0.0, 0.0, 7.35), 'lens': 50},
        ], sun_az=28, sun_el=40)
    return path
