"""沙漠营地旅行房车（拖挂式）：白漆车身 + 褪色蓝条 + 遮阳篷卷 + 侧门 + 车窗 + 双轴/单轴轮组 + 前牵引架。

本地坐标：+X 向右、-Y 为正面（牵引架与车头，对应 Three.js +Z）、+Z 向上，原点在地面中心。
尺寸约 2.35 宽 × 7.2 长 × 3.1 高，可供 scenery.js 的营地实例化替换盒子 RV。
"""
import math
import common as C
import kit as K

NAME = 'camper_trailer'


def build(preview=True):
    C.std('Steel', 'SteelDark', 'Iron', 'Rust', 'RustDark', 'Cream', 'Orange', 'Yellow', 'Blue',
          'ConcreteDark', 'Rubber', 'Brass', 'White', 'Black', 'GlassDark', 'Stencil', 'TimberDark')
    static = []

    # ---------- 车身：底裙 + 主体箱 + 弧形车顶 ----------
    static.append(C.box('chassis', (2.10, 6.9, 0.22), (0, 0.28, 0.62), material='SteelDark', bevel=0.02, seg=2))
    static.append(C.box('body_main', (2.34, 7.05, 2.16), (0, 0, 1.86), material='White', bevel=0.09, seg=2))
    static.append(C.box('body_skirt', (2.36, 6.98, 0.34), (0, 0, 0.84), material='SteelDark', bevel=0.03, seg=2))
    # 车顶（圆角顶盖）
    static.append(C.box('roof_cap', (2.06, 6.86, 0.18), (0, 0, 3.00), material='Cream', bevel=0.08, seg=2))
    static.append(C.box('roof_vent', (0.34, 6.2, 0.05), (0, 0, 3.10), material='SteelDark', bevel=0.012, seg=1))
    # 侧面色带（褪色蓝 + 橙细条）
    for sx in (-1.175, 1.175):
        static.append(C.box('stripe_blue', (0.022, 6.82, 0.30), (sx, 0, 1.18), material='Blue', bevel=0.004, seg=1))
        static.append(C.box('stripe_orange', (0.024, 6.82, 0.07), (sx, 0, 1.40), material='Orange', bevel=0.004, seg=1))
        static.append(C.box('side_trim', (0.03, 7.10, 0.10), (sx, 0, 2.84), material='SteelDark', bevel=0.006, seg=1))
    # 前后圆角防撞条
    for ey in (-3.55, 3.55):
        static.append(C.box('end_trim', (2.38, 0.06, 0.16), (0, ey, 1.18), material='SteelDark', bevel=0.01, seg=1))

    # ---------- 两扇侧窗 + 前窗 + 后窗 ----------
    for sx in (-1.185, 1.185):
        for wy in (-1.75, 0.35):
            static.append(C.box('win_frame', (0.05, 1.28, 0.72), (sx, wy, 2.22), material='SteelDark', bevel=0.02, seg=2))
            static.append(C.box('win_glass', (0.03, 1.14, 0.58), (sx + (0.02 if sx > 0 else -0.02), wy, 2.22), material='GlassDark', bevel=0.012, seg=1))
            static.append(C.box('win_mullion', (0.04, 0.035, 0.58), (sx + (0.03 if sx > 0 else -0.03), wy, 2.22), material='SteelDark', bevel=0.006, seg=1))
    static.append(C.box('win_front_frame', (1.30, 0.05, 0.62), (0, -3.53, 2.18), material='SteelDark', bevel=0.02, seg=2))
    static.append(C.box('win_front_glass', (1.16, 0.03, 0.48), (0, -3.555, 2.18), material='GlassDark', bevel=0.012, seg=1))

    # ---------- 右侧车门（x=+1.19）与踏步 ----------
    static.append(C.box('door_frame', (0.06, 0.86, 1.92), (1.185, 1.65, 1.72), material='SteelDark', bevel=0.022, seg=2))
    static.append(C.box('door', (0.055, 0.74, 1.78), (1.205, 1.65, 1.72), material='Cream', bevel=0.018, seg=2))
    static.append(C.box('door_window', (0.03, 0.50, 0.60), (1.235, 1.65, 2.14), material='GlassDark', bevel=0.012, seg=1))
    static.append(C.box('door_handle', (0.045, 0.10, 0.035), (1.245, 1.95, 1.72), material='SteelDark', bevel=0.008, seg=1))
    static.append(C.box('door_step', (0.34, 0.58, 0.05), (1.36, 1.65, 0.52), material='SteelDark', bevel=0.012, seg=1))
    static.append(C.bolt('door_hinge', (1.22, 1.32, 1.0), r=0.014, h=0.04, rot=(0, 0, math.pi / 2), material='Steel'))
    static.append(C.bolt('door_hinge', (1.22, 1.32, 2.5), r=0.014, h=0.04, rot=(0, 0, math.pi / 2), material='Steel'))

    # ---------- 遮阳篷：收纳盒 + 卷起的帆布筒 + 支臂 ----------
    static.append(C.box('awning_box', (0.14, 4.4, 0.16), (1.24, 0.35, 2.86), material='SteelDark', bevel=0.02, seg=2))
    static.append(C.cyl('awning_roll', 0.085, 4.3, loc=(1.34, 0.35, 2.84), rot=(math.pi / 2, 0, 0), segs=14, material='Cream', bevel=0.01))
    for sy in (-1.55, 2.25):
        static.append(C.box('awning_arm', (0.05, 0.05, 0.92), (1.36, sy, 2.38), rot=(0, -0.18, 0), material='Steel', bevel=0.01, seg=1))

    # ---------- 车顶设备：空调 + 通风帽 + 天线 ----------
    static.append(C.box('ac_unit', (0.86, 0.92, 0.26), (0.10, -0.55, 3.16), material='Cream', bevel=0.05, seg=2))
    for k in range(4):
        static.append(C.box('ac_slot', (0.68, 0.045, 0.03), (0.10, -0.88 + k * 0.2, 3.30), material='SteelDark', bevel=0.006, seg=1))
    static.append(C.box('ac_grille', (0.05, 0.72, 0.16), (0.56, -0.55, 3.16), material='SteelDark', bevel=0.01, seg=1))
    static.append(C.lathe('roof_vent', [(0.0, 0.0), (0.16, 0.0), (0.17, 0.05), (0.12, 0.11), (0.0, 0.14)],
                          segs=14, loc=(-0.55, 1.70, 3.07), material='Steel'))
    static.append(C.cyl('ant_whip', 0.012, 1.25, loc=(-0.72, 2.6, 3.72), r2=0.004, segs=8, material='SteelDark'))

    # ---------- 轮组：单轴双轮 + 轮眉 + 挡泥板 ----------
    for sx in (-1.10, 1.10):
        static.append(C.cyl('wheel', 0.36, 0.22, loc=(sx, 0.55, 0.38), rot=(0, math.pi / 2, 0), segs=22, material='Rubber', bevel=0.04))
        static.append(C.cyl('rim', 0.20, 0.24, loc=(sx, 0.55, 0.38), rot=(0, math.pi / 2, 0), segs=18, material='Steel', bevel=0.02))
        static.append(C.cyl('hub', 0.07, 0.28, loc=(sx, 0.55, 0.38), rot=(0, math.pi / 2, 0), segs=12, material='SteelDark', bevel=0.012))
        # 轮眉（弧形板：用三段盒子近似）
        for k, (ay, az, ang) in enumerate(((-0.46, 0.42, 0.8), (0.54, 0.42, -0.8), (0.04, 0.78, 0.0))):
            static.append(C.box('fender', (0.30, 0.52, 0.06), (sx, 0.55 + ay, az), rot=(ang, 0, 0),
                                material='SteelDark', bevel=0.012, seg=1))
        # 轮后挡泥板
        static.append(C.box('mud_flap', (0.26, 0.05, 0.34), (sx, 1.02, 0.35), material='Rubber', bevel=0.01, seg=1))

    # ---------- 前牵引架：A 字架 + 支撑轮 + 气瓶 ----------
    for sx in (-0.48, 0.48):
        static.append(C.box('tongue_beam', (0.09, 1.35, 0.12), (sx * 0.55, -4.12, 0.62), rot=(0, 0, -sx * 0.34), material='SteelDark', bevel=0.014, seg=1))
    static.append(C.box('tongue_coupler', (0.22, 0.38, 0.16), (0, -4.78, 0.64), material='Steel', bevel=0.03, seg=2))
    static.append(C.cyl('jack_post', 0.035, 0.72, loc=(0, -4.45, 0.38), segs=10, material='Steel'))
    static.append(C.torus('jack_wheel', 0.11, 0.045, loc=(0, -4.45, 0.10), rot=(math.pi / 2, 0, 0), material='Rubber', seg_major=18, seg_minor=8))
    for sx in (-0.30, 0.30):
        static.append(C.cyl('propane_tank', 0.17, 0.62, loc=(sx, -3.78, 1.03), segs=16, material='White', bevel=0.04))
        static.append(C.cyl('propane_collar', 0.12, 0.10, loc=(sx, -3.78, 1.39), segs=14, material='SteelDark', bevel=0.02))
        static.append(C.cyl('propane_valve', 0.045, 0.09, loc=(sx, -3.78, 1.47), segs=10, material='Brass', bevel=0.01))
    static.append(C.box('propane_tray', (0.94, 0.46, 0.06), (0, -3.78, 0.72), material='SteelDark', bevel=0.014, seg=1))

    # ---------- 车尾：保险杠 + 爬梯 + 备胎架 + 牌照 ----------
    static.append(C.box('rear_bumper', (2.24, 0.14, 0.16), (0, 3.58, 0.62), material='SteelDark', bevel=0.02, seg=2))
    static.append(C.box('bike_rack', (1.60, 0.06, 0.10), (0, 3.68, 0.64), material='Steel', bevel=0.012, seg=1))
    # 竖向爬梯（车尾右侧）
    for sx in (0.78, 1.14):
        static.append(C.cyl('ladder_rail', 0.018, 2.50, loc=(sx, 3.57, 2.20), segs=8, material='Steel'))
    for k in range(7):
        static.append(C.cyl('ladder_rung', 0.014, 0.36, loc=(0.96, 3.57, 1.15 + k * 0.34), rot=(0, math.pi / 2, 0), segs=8, material='Steel'))
    static.append(C.box('rear_plate', (0.42, 0.025, 0.22), (0, 3.575, 1.02), material='Cream', bevel=0.008, seg=1))
    static.append(C.text('plate_txt', 'GLM RV', size=0.075, loc=(0, 3.595, 1.02), rot_z=math.pi, extrude=0.006, material='Stencil', cjk=False))
    # 电动支腿
    for sx in (-0.92, 0.92):
        static.append(C.cyl('stab_jack', 0.028, 0.52, loc=(sx, 3.35, 0.30), segs=8, material='SteelDark'))
        static.append(C.box('stab_foot', (0.16, 0.16, 0.04), (sx, 3.35, 0.05), material='Iron', bevel=0.01, seg=1))

    C.join(static, 'CamperTrailer_Static')
    C.asset_meta(theme='camp', role='prop', archetype='camper-trailer',
                 movable=[], budgetTris=12000)
    path = C.export_glb(NAME)
    if preview:
        C.render_views(NAME, [
            {'file': 'camper_trailer_hero.png', 'pos': (7.2, -8.6, 4.0), 'target': (0.0, -0.1, 1.6), 'lens': 40},
            {'file': 'camper_trailer_side.png', 'pos': (9.4, 0.6, 2.9), 'target': (0.0, 0.2, 1.7), 'lens': 42},
        ], sun_az=28, sun_el=40)
    return path
