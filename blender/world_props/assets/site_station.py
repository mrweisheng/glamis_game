"""通用任务现场站：普通点（site_normal.glb）与设施点（site_facility.glb）。

本地坐标：+X 向右、-Y 为正面、+Z 向上，原点在混凝土基座中心地面。
- site_normal：钢柱任务牌 + 两根旗杆 + 笼罩警示灯（LampGlow）+ 补给箱/路锥/木箱/旧轮胎。
- site_facility：工具柜 + 四米支架（太阳能板/天线）+ 笼罩警示灯（LampGlow）+ 旗杆。
基座、旗杆、太阳能板、灯柱与杂项陈列件都来自 kit.py 的公共组件，本脚本只保留
两个点位的独有轮廓（任务牌 / 工具柜与四米支架）；新增主题点位可照此结构快速拼装。
"""
import math
import common as C
import kit as K

NAME_NORMAL = 'site_normal'
NAME_FACILITY = 'site_facility'


def build_normal(preview=True):
    C.reset()
    C.std('Steel', 'SteelDark', 'Iron', 'Rust', 'Cream', 'Orange', 'Yellow', 'Red', 'Blue',
          'Concrete', 'ConcreteDark', 'Rubber', 'Brass', 'Copper', 'Stencil', 'White', 'Black',
          'Timber', 'TimberDark', 'LampGlow')
    C.M('ClothOrange', C.PAL['orange'], metallic=0.0, rough=0.86, double=True)
    C.M('ClothCream', C.PAL['cream'], metallic=0.0, rough=0.86, double=True)

    static = []
    K.pad(static, 3.5)

    # ---------- 中央任务牌钢柱 ----------
    px, py = 0.0, 0.10
    K.anchor_plate(static, px, py, 0.25, plate=0.40, bolt_r=0.022, bolt_h=0.04)
    static.append(C.box('post', (0.12, 0.12, 2.86), (px, py, 0.27 + 1.43), material='SteelDark', bevel=0.018, seg=2))
    # 柱脚警示带
    static.append(C.box('post_band', (0.128, 0.128, 0.16), (px, py, 0.52), material='Orange', bevel=0.01, seg=1))
    static.append(C.box('post_band2', (0.131, 0.131, 0.05), (px, py, 0.64), material='Cream', bevel=0.008, seg=1))
    # 柱顶托架与任务牌（牌面 -Y）
    static.append(C.box('sign_bracket', (0.86, 0.10, 0.10), (px, py - 0.04, 2.84), material='SteelDark', bevel=0.012, seg=1))
    static.append(C.box('sign_back', (1.86, 0.055, 0.78), (px, py - 0.09, 2.78), material='SteelDark', bevel=0.018, seg=2))
    static.append(C.box('sign_face_rim', (1.70, 0.03, 0.62), (px, py - 0.125, 2.78), material='Iron', bevel=0.01, seg=1))
    for sx in (-0.78, 0.78):
        for sz in (-0.24, 0.24):
            static.append(C.bolt('sign_rivet', (px + sx, py - 0.145, 2.78 + sz), r=0.016, h=0.03,
                                 rot=(math.pi / 2, 0, 0), material='Steel'))
    static.append(C.text('sign_title', '任务现场', size=0.25, loc=(px, py - 0.148, 2.80), extrude=0.012,
                         material='Stencil', cjk=True))
    static.append(C.text('sign_sub', 'GLAMIS DUNES', size=0.062, loc=(px, py - 0.148, 2.615), extrude=0.005,
                         material='Stencil', cjk=False))
    # 柱侧线管
    static.append(C.pipe('conduit', [(px + 0.08, py, 0.34), (px + 0.08, py + 0.02, 1.4), (px + 0.07, py + 0.02, 2.72)],
                         0.018, 'Steel'))
    # 柱顶笼罩警示灯
    _, metal, _ = C.lamp_fixture('site_lamp', (px, py, 2.92), kind='beacon', material='LampGlow', scale=1.12)
    static.extend(metal)

    # ---------- 两侧旗杆（kit） ----------
    K.flagpole(static, -1.16, 0.25, ground=0.25, height=3.25, side=1)
    K.flagpole(static, 1.16, 0.25, ground=0.25, height=2.90, color_a='ClothCream', color_b='ClothOrange', side=1)

    # ---------- 现场小件（kit） ----------
    K.cooler(static, 1.06, -0.86, ground=0.25, rot_z=-0.25)
    K.traffic_cone(static, -1.16, -0.92, ground=0.25)
    K.crate(static, -1.05, 0.95, ground=0.25, size=0.56, rot_z=0.22)
    K.tire(static, 0.92, 0.98, ground=0.25, major=0.27, minor=0.11, yaw=0.4, lean=0.12)

    C.join(static, 'SiteNormal_Static')
    C.asset_meta(theme='trail', role='site', archetype='waypoint-station',
                 movable=[], budgetTris=14000)
    C.anchor('Beacon', (0, 0, 0.02))
    C.anchor('Glow_0', (0, 0.10, 3.23))
    C.anchor('Label', (0, 0, 3.98))
    path = C.export_glb(NAME_NORMAL)
    if preview:
        views = [
            {'file': 'site_normal_hero.png', 'pos': (4.6, -5.6, 2.7), 'target': (0.0, 0.0, 1.75), 'lens': 42},
            {'file': 'site_normal_front.png', 'pos': (0.2, -6.0, 2.2), 'target': (0.0, 0.0, 1.85), 'lens': 44},
        ]
        C.render_views(NAME_NORMAL, views, sun_az=28, sun_el=40)
    return path


def build_facility(preview=True):
    C.reset()
    C.std('Steel', 'SteelDark', 'Iron', 'Rust', 'RustDark', 'Cream', 'Orange', 'Yellow', 'Red',
          'Blue', 'Concrete', 'ConcreteDark', 'Rubber', 'Brass', 'Copper', 'Stencil', 'White',
          'Black', 'Timber', 'TimberDark', 'Solar', 'LampGlow')
    C.M('ClothOrange', C.PAL['orange'], metallic=0.0, rough=0.86, double=True)
    C.M('ClothCream', C.PAL['cream'], metallic=0.0, rough=0.86, double=True)

    static = []
    K.pad(static, 3.6)

    # ---------- 四米支架：主杆 + 双斜撑 + 太阳能板 + 天线 ----------
    mx, my = -0.78, 0.32
    K.anchor_plate(static, mx, my, 0.25, plate=0.42, bolt_r=0.022, bolt_h=0.04)
    static.append(C.cyl('mast', 0.075, 4.05, loc=(mx, my, 0.27 + 2.025), r2=0.045, segs=18, material='Steel', bevel=0.008))
    static.append(C.pipe('mast_brace_l', [(mx - 0.70, my + 0.50, 0.27), (mx - 0.36, my + 0.24, 1.55), (mx - 0.06, my + 0.02, 2.72)], 0.028, 'SteelDark'))
    static.append(C.pipe('mast_brace_r', [(mx + 0.62, my - 0.44, 0.27), (mx + 0.30, my - 0.18, 1.55), (mx + 0.05, my - 0.02, 2.72)], 0.028, 'SteelDark'))
    for bx, by in ((mx - 0.70, my + 0.50), (mx + 0.62, my - 0.44)):
        static.append(C.box('brace_foot', (0.20, 0.20, 0.03), (bx, by, 0.27), material='Iron', bevel=0.008, seg=1))
        static.append(C.bolt('brace_bolt', (bx, by, 0.30), r=0.018, h=0.035, material='Steel'))
    # 反光带与杆号
    static.append(C.cyl('mast_band', 0.079, 0.22, loc=(mx, my, 1.05), segs=18, material='Orange', bevel=0.006))
    static.append(C.cyl('mast_band_c', 0.082, 0.05, loc=(mx, my, 1.15), segs=18, material='Cream', bevel=0.004))
    # 顶部横担与太阳能板（kit）
    static.append(C.box('mast_arm', (0.86, 0.07, 0.07), (mx, my, 3.72), material='SteelDark', bevel=0.012, seg=1))
    K.solar_panel(static, (mx + 0.30, my - 0.18, 3.98), (-0.92, 0, 0.25), w=0.96, h=0.62)
    static.append(C.pipe('panel_brace', [(mx + 0.05, my - 0.02, 3.78), (mx + 0.20, my - 0.12, 3.92), (mx + 0.30, my - 0.16, 3.98)], 0.02, 'SteelDark'))
    # 天线与风向标
    static.append(C.box('ant_base', (0.09, 0.09, 0.06), (mx - 0.30, my, 4.36), material='SteelDark', bevel=0.01, seg=1))
    static.append(C.cyl('ant_whip', 0.011, 1.35, loc=(mx - 0.30, my, 5.04), r2=0.004, segs=8, material='Iron'))
    static.append(C.box('wind_vane', (0.34, 0.02, 0.05), (mx - 0.18, my, 5.58), material='Orange', bevel=0.005, seg=1))
    # 支臂照明灯（朝正面停车带）
    static.append(C.pipe('lamp_arm', [(mx + 0.02, my - 0.02, 3.30), (mx + 0.10, my - 0.42, 3.44), (mx + 0.10, my - 0.66, 3.34)], 0.026, 'SteelDark'))
    _, metal2, _ = C.lamp_fixture('mast_lamp', (mx + 0.10, my - 0.66, 3.06), kind='yard', material='LampGlow', scale=0.95)
    static.extend(metal2)

    # ---------- 工具柜（右侧，正面朝 -Y） ----------
    cx, cy = 0.88, 0.30
    static.append(C.box('locker_plinth', (1.28, 0.86, 0.14), (cx, cy, 0.31), material='ConcreteDark', bevel=0.02, seg=1))
    static.append(C.box('locker_body', (1.18, 0.76, 1.42), (cx, cy, 1.07), material='Blue', bevel=0.026, seg=2))
    static.append(C.box('locker_roof', (1.26, 0.84, 0.07), (cx, cy, 1.81), material='SteelDark', bevel=0.016, seg=2))
    static.append(C.box('locker_base', (1.24, 0.82, 0.10), (cx, cy, 0.40), material='SteelDark', bevel=0.014, seg=1))
    for sx in (-0.295, 0.295):
        static.append(C.box('locker_door', (0.56, 0.032, 1.20), (cx + sx, cy - 0.385, 1.08), material='Cream', bevel=0.014, seg=2))
        static.append(C.box('locker_hinge', (0.02, 0.045, 1.20), (cx + sx - 0.28 * (1 if sx < 0 else -1), cy - 0.386, 1.08),
                            material='SteelDark', bevel=0.006, seg=1))
        static.append(C.box('locker_handle', (0.03, 0.035, 0.22), (cx + sx * 0.18, cy - 0.415, 1.08), material='SteelDark', bevel=0.008, seg=1))
        for k in range(3):
            static.append(C.box('locker_louver', (0.34, 0.02, 0.04), (cx + sx, cy - 0.408, 1.46 + k * 0.055), rot=(0.5, 0, 0),
                                material='SteelDark', bevel=0.005, seg=1))
    static.append(C.cyl('locker_lock', 0.032, 0.03, loc=(cx, cy - 0.42, 1.08), rot=(math.pi / 2, 0, 0), segs=12,
                        material='Brass', bevel=0.006))
    # 柜顶：木箱 + 油桶（kit）
    K.crate(static, cx - 0.30, cy, ground=1.845, size=0.46, height=0.30)
    K.jerry_can(static, cx + 0.32, cy, ground=1.845, mat='Orange')

    # ---------- 旗杆、路锥、木箱、软管盘（kit + 现场件） ----------
    K.flagpole(static, 1.24, -0.98, ground=0.25, height=3.05, side=1)
    K.traffic_cone(static, -1.22, -0.98, ground=0.25)
    K.crate(static, -0.92, -0.82, ground=0.25, size=0.52, rot_z=-0.2)
    static.append(C.torus('hose_coil', 0.27, 0.045, loc=(0.05, 1.12, 0.56), rot=(math.pi / 2, 0, 0), material='Rubber', seg_major=22, seg_minor=8))

    # 笼罩警示灯（独立短柱，kit）
    lx, ly = 0.05, -0.34
    K.beacon_post(static, lx, ly, ground=0.25, post_h=1.72, material='LampGlow', scale=1.12, lamp_z=1.94)
    # 太阳能板到灯柱的电缆
    static.append(C.cable('solar_cable', [(mx + 0.28, my - 0.16, 3.96), (mx + 0.18, my - 0.04, 3.62), (mx + 0.02, my, 3.30),
                                          (mx + 0.03, my - 0.02, 2.60), (-0.30, 0.02, 2.30), (lx, ly, 2.20)], 0.014, 'Rubber'))

    C.join(static, 'SiteFacility_Static')
    C.asset_meta(theme='utility', role='site', archetype='supply-station',
                 movable=[], budgetTris=15000)
    C.anchor('Beacon', (0, 0, 0.02))
    C.anchor('Glow_0', (0.05, -0.34, 2.25))
    C.anchor('Label', (0, 0, 4.55))
    path = C.export_glb(NAME_FACILITY)
    if preview:
        views = [
            {'file': 'site_facility_hero.png', 'pos': (4.9, -5.9, 2.9), 'target': (-0.05, 0.0, 1.9), 'lens': 42},
            {'file': 'site_facility_front.png', 'pos': (0.0, -6.6, 2.4), 'target': (-0.05, 0.0, 1.95), 'lens': 44},
        ]
        C.render_views(NAME_FACILITY, views, sun_az=28, sun_el=40)
    return path


def build(preview=True):
    build_normal(preview)
    build_facility(preview)
