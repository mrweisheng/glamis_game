"""O03 Glamis Flats 平原线：道班房分路开关箱 + 屋檐灯串 + 停车带院灯（附加件）。

本地坐标与 glamis_cabin.glb 完全一致（+X 向右、-Y 为正面、+Z 向上，原点在房屋中心地面），
游戏把它放在与道班房地标相同的落点与朝向上，不重复生成房屋本体。
- 交互节点：Lever（分路闸刀手柄，绕本地 Z 轴扳动）。
- 动态灯段材质：LampSegA（门廊）/ LampSegB（左屋檐）/ LampSegC（右屋檐 + 停车带院灯），
  由游戏按任务进度分段点亮，不跟随全局夜灯。
- 锚点：Glow_0/1/2（三组灯的中心光晕）、Label、Beacon（前院中心）。
"""
import math
import common as C
import kit as K

NAME = 'cabin_power_kit'


def build(preview=True):
    C.std('Steel', 'SteelDark', 'Iron', 'Rust', 'RustDark', 'Cream', 'Orange', 'Yellow', 'Blue',
          'Concrete', 'ConcreteDark', 'Rubber', 'Brass', 'Stencil', 'White', 'Black',
          'LampSegA', 'LampSegB', 'LampSegC')

    static = []

    # ---------- 分路开关箱（门与窗之间的墙面） ----------
    BX, BZ = 0.36, 1.52
    static.append(C.box('sw_box', (0.42, 0.18, 0.60), (BX, -2.35, BZ), material='SteelDark', bevel=0.022, seg=2))
    static.append(C.box('sw_door', (0.35, 0.026, 0.51), (BX, -2.452, BZ), material='Cream', bevel=0.012, seg=2))
    for hz in (BZ - 0.17, BZ + 0.17):
        static.append(C.cyl('sw_hinge', 0.014, 0.08, loc=(BX - 0.185, -2.46, hz), segs=10, material='Iron', bevel=0.004))
    static.append(C.box('sw_stripe', (0.31, 0.02, 0.085), (BX, -2.47, BZ + 0.185), material='Yellow', bevel=0.006, seg=1))
    static.append(C.text('sw_txt', '分路开关', size=0.052, loc=(BX, -2.484, BZ + 0.186), extrude=0.005, material='Black', cjk=True))
    static.append(C.box('sw_latch', (0.04, 0.03, 0.10), (BX + 0.13, -2.472, BZ - 0.02), material='Brass', bevel=0.008, seg=1))
    # 箱顶铭牌
    static.append(C.box('sw_label', (0.46, 0.03, 0.12), (BX, -2.36, BZ + 0.36), material='SteelDark', bevel=0.008, seg=1))
    # 闸刀手柄节点（Lever）：枢轴在箱门下部，手柄朝上
    lever_parts = [
        C.box('lv_arm', (0.048, 0.042, 0.29), (0, -0.05, 0.145), material='Steel', bevel=0.01, seg=1),
        C.cyl('lv_knob', 0.04, 0.10, loc=(0, -0.10, 0.275), rot=(math.pi / 2, 0, 0), segs=12, material='Orange', bevel=0.012),
        C.cyl('lv_hub', 0.045, 0.09, loc=(0, -0.04, 0), rot=(math.pi / 2, 0, 0), segs=12, material='Iron', bevel=0.008),
    ]
    C.make_node('Lever', lever_parts, loc=(BX, -2.475, BZ - 0.19))

    # 开关箱上引线管 -> 檐口接线盒 -> 左右屋檐
    static.append(C.pipe('sw_conduit', [(BX, -2.315, BZ + 0.30), (BX, -2.36, 2.55), (BX, -2.60, 2.86), (BX, -2.92, 2.94)], 0.022, 'Steel'))
    static.append(C.box('eave_jbox', (0.24, 0.16, 0.20), (BX, -2.96, 2.94), material='SteelDark', bevel=0.016, seg=1))
    static.append(C.pipe('eave_run_l', [(BX - 0.12, -2.98, 2.95), (-1.6, -2.99, 2.97), (-3.45, -2.98, 2.96)], 0.016, 'Steel'))
    static.append(C.pipe('eave_run_r', [(BX + 0.12, -2.98, 2.95), (1.9, -2.99, 2.97), (3.45, -2.98, 2.96)], 0.016, 'Steel'))

    # ---------- 门廊灯（LampSegA）：小壁灯 + 门廊灯泡串 ----------
    static.append(C.box('sconce_base', (0.13, 0.05, 0.20), (BX, -2.325, 2.08), material='SteelDark', bevel=0.012, seg=1))
    static.append(C.pipe('sconce_arm', [(BX, -2.36, 2.14), (BX, -2.50, 2.22), (BX, -2.58, 2.14)], 0.018, 'SteelDark'))
    static.append(C.lathe('sconce_shade', [(0.03, 0.10), (0.15, 0.05), (0.19, 0.0), (0.17, 0.012), (0.05, 0.08)],
                          segs=18, loc=(BX, -2.58, 2.02), material='SteelDark'))
    static.append(C.lathe('sconce_bulb', [(0.0, 0.0), (0.075, 0.006), (0.088, 0.045), (0.05, 0.085), (0.0, 0.095)],
                          segs=16, loc=(BX, -2.58, 2.03), material='LampSegA'))
    # 门廊两侧挂点与灯泡串
    for hx in (-2.62, 0.02):
        static.append(C.cyl('porch_eye', 0.035, 0.05, loc=(hx, -2.50, 2.76), rot=(math.pi / 2, 0, 0), segs=10, material='Iron'))
    K.bulb_string(static, (-2.62, -2.50, 2.74), (0.02, -2.50, 2.74), count=5, sag=0.20, material='LampSegA')

    # ---------- 屋檐左侧灯串（LampSegB） ----------
    for hx in (-3.52, 0.02):
        static.append(C.box('eave_hook', (0.05, 0.05, 0.10), (hx, -3.02, 2.99), material='Iron', bevel=0.008, seg=1))
    K.bulb_string(static, (-3.52, -3.03, 2.94), (0.0, -3.03, 2.94), count=7, sag=0.24, material='LampSegB')

    # ---------- 屋檐右侧灯串（LampSegC） ----------
    K.bulb_string(static, (0.0, -3.03, 2.94), (3.52, -3.03, 2.94), count=7, sag=0.24, material='LampSegC')

    # ---------- 停车带院灯（LampSegC）：前院右侧矮灯柱 ----------
    YX, YY = 2.55, -5.05
    static.append(C.box('yard_base', (0.34, 0.34, 0.40), (YX, YY, 0.10), material='ConcreteDark', bevel=0.03, seg=2))
    static.append(C.cyl('yard_pole', 0.055, 2.32, loc=(YX, YY, 0.28 + 1.16), r2=0.042, segs=14, material='SteelDark', bevel=0.008))
    static.append(C.cyl('yard_band', 0.062, 0.22, loc=(YX, YY, 0.85), segs=14, material='Orange', bevel=0.006))
    static.append(C.box('yard_arm', (0.05, 0.42, 0.05), (YX, YY + 0.20, 2.56), material='SteelDark', bevel=0.01, seg=1))
    static.append(C.lathe('yard_shade', [(0.05, 0.16), (0.16, 0.10), (0.27, 0.02), (0.29, 0.0), (0.26, 0.015), (0.12, 0.10)],
                          segs=22, loc=(YX, YY + 0.42, 2.38), material='SteelDark'))
    static.append(C.lathe('yard_bulb', [(0.0, 0.0), (0.10, 0.008), (0.13, 0.06), (0.08, 0.11), (0.0, 0.125)],
                          segs=16, loc=(YX, YY + 0.42, 2.37), material='LampSegC'))
    static.append(C.pipe('yard_conduit', [(YX, YY, 0.30), (YX + 0.08, YY + 0.02, 0.9), (YX + 0.06, YY + 0.02, 1.9)], 0.018, 'Steel'))

    C.join(static, 'CabinPower_Static')
    C.asset_meta(theme='camp-addon', role='site', archetype='cabin-power-kit',
                 movable=['Lever'], budgetTris=9500)
    C.anchor('Beacon', (0.0, -5.0, 0.06))
    C.anchor('Glow_0', (BX, -2.58, 2.09))
    C.anchor('Glow_1', (0.0, -3.04, 2.72))
    C.anchor('Glow_2', (YX, YY + 0.42, 2.18))
    C.anchor('Label', (0, -2.2, 5.0))
    path = C.export_glb(NAME)
    if preview:
        C.render_views(NAME, [
            {'file': 'cabin_power_kit_hero.png', 'pos': (5.8, -11.6, 3.6), 'target': (0.4, -3.0, 1.9), 'lens': 40},
            {'file': 'cabin_power_kit_front.png', 'pos': (0.4, -10.4, 2.6), 'target': (0.0, -2.6, 1.8), 'lens': 42},
        ], sun_az=30, sun_el=40)
    return path
