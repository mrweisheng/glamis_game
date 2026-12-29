"""通用任务现场站：普通点（site_normal.glb）与设施点（site_facility.glb）。

本地坐标：+X 向右、-Y 为正面、+Z 向上，原点在混凝土基座中心地面。
- site_normal：钢柱任务牌 + 两根旗杆 + 笼罩警示灯（LampGlow）+ 补给箱/路锥。
- site_facility：工具柜 + 四米支架（太阳能板/天线）+ 笼罩警示灯（LampGlow）+ 旗杆。
"""
import math
import bmesh
import common as C

NAME_NORMAL = 'site_normal'
NAME_FACILITY = 'site_facility'


def cloth(name, x0, x1, z0, z1, material, nx=8, nz=2, wave=0.05, thick=0.003):
    """双面旗布（细分网格 + 起伏），本地坐标：旗面在 XZ 平面、从旗杆向 +X 展开。"""
    bm = bmesh.new()
    for side in (0, 1):
        grid = []
        for iz in range(nz + 1):
            row = []
            tz = iz / nz
            z = z0 + (z1 - z0) * tz
            for ix in range(nx + 1):
                tx = ix / nx
                x = x0 + (x1 - x0) * tx
                y = math.sin(tx * math.tau * 1.15 + tz * 0.6) * wave * tx + (thick if side else -thick)
                row.append(bm.verts.new((x, y, z)))
            grid.append(row)
        for iz in range(nz):
            for ix in range(nx):
                a, b, c, d = grid[iz][ix], grid[iz][ix + 1], grid[iz + 1][ix + 1], grid[iz + 1][ix]
                bm.faces.new((a, b, c, d) if side == 0 else (d, c, b, a))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return C._mesh_obj(name, bm, material, uv_tile=0.8, shade_angle=60.0)


def pad(static, size=3.5):
    h = size / 2
    static.append(C.box('pad_sub', (size - 0.16, size - 0.16, 0.62), (0, 0, -0.06), material='ConcreteDark', bevel=0.05, seg=2))
    static.append(C.box('pad_top', (size, size, 0.10), (0, 0, 0.20), material='Concrete', bevel=0.032, seg=2))
    for gy in (-0.55, 0.55):
        static.append(C.box('pad_joint', (size - 0.2, 0.022, 0.008), (0, gy, 0.253), material='ConcreteDark', bevel=0.002, seg=1))


def flagpole(static, x, y, height=3.35, color_a='ClothOrange', color_b='ClothCream', side=1):
    static.append(C.cyl('flag_base', 0.16, 0.12, loc=(x, y, 0.31), segs=14, material='ConcreteDark', bevel=0.02))
    static.append(C.cyl('flag_pole', 0.036, height, loc=(x, y, 0.25 + height / 2), r2=0.024, segs=12,
                        material='Steel', bevel=0.004))
    static.append(C.lathe('flag_finial', [(0.0, 0.0), (0.028, 0.014), (0.042, 0.05), (0.024, 0.086), (0.0, 0.104)],
                          segs=12, loc=(x, y, 0.25 + height), material='Brass'))
    fz = 0.25 + height - 0.30
    flag = cloth('flag_cloth', 0.0, 0.66 * side, -0.19, 0.19, color_a, nx=7, nz=2, wave=0.055)
    stripe = cloth('flag_stripe', 0.22 * side, 0.33 * side, -0.195, 0.195, color_b, nx=2, nz=2, wave=0.055, thick=0.005)
    ob = C.join([flag, stripe], 'flag')
    m = C.Matrix.Translation((x, y, fz)) @ C.Matrix.Rotation(-0.25, 4, 'Z')
    C.apply_matrix(ob, m)
    static.append(ob)


def build_normal(preview=True):
    C.reset()
    C.std('Steel', 'SteelDark', 'Iron', 'Rust', 'Cream', 'Orange', 'Yellow', 'Red', 'Blue',
          'Concrete', 'ConcreteDark', 'Rubber', 'Brass', 'Copper', 'Stencil', 'White', 'Black',
          'Timber', 'TimberDark', 'LampGlow')
    C.M('ClothOrange', C.PAL['orange'], metallic=0.0, rough=0.86, double=True)
    C.M('ClothCream', C.PAL['cream'], metallic=0.0, rough=0.86, double=True)

    static = []
    pad(static, 3.5)

    # ---------- 中央任务牌钢柱 ----------
    px, py = 0.0, 0.10
    static.append(C.box('post_plate', (0.40, 0.40, 0.035), (px, py, 0.268), material='SteelDark', bevel=0.01, seg=1))
    for dx in (-0.14, 0.14):
        for dy in (-0.14, 0.14):
            static.append(C.bolt('post_anchor', (px + dx, py + dy, 0.31), r=0.022, h=0.04, material='Steel'))
    static.append(C.box('post', (0.12, 0.12, 2.86), (px, py, 0.27 + 1.43), material='SteelDark', bevel=0.018, seg=2))
    # 柱脚警示带
    static.append(C.box('post_band', (0.128, 0.128, 0.16), (px, py, 0.52), material='Orange', bevel=0.01, seg=1))
    static.append(C.box('post_band2', (0.131, 0.131, 0.05), (px, py, 0.64), material='Cream', bevel=0.008, seg=1))
    # 柱顶托架与任务牌（略向前倾，牌面 -Y）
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
    lens, metal, _ = C.lamp_fixture('site_lamp', (px, py, 2.92), kind='beacon', material='LampGlow', scale=1.12)
    static.extend(metal)

    # ---------- 两侧旗杆 ----------
    flagpole(static, -1.16, 0.25, 3.25, side=1)
    flagpole(static, 1.16, 0.25, 2.90, color_a='ClothCream', color_b='ClothOrange', side=1)

    # ---------- 现场小件：补给箱、路锥、木箱 ----------
    # 补给箱（蓝身白盖）
    static.append(C.box('cooler_body', (0.66, 0.42, 0.32), (1.06, -0.86, 0.41), rot=(0, 0, -0.25), material='Blue', bevel=0.03, seg=2))
    static.append(C.box('cooler_lid', (0.68, 0.44, 0.07), (1.06, -0.86, 0.60), rot=(0, 0, -0.25), material='White', bevel=0.02, seg=1))
    static.append(C.box('cooler_latch', (0.10, 0.04, 0.07), (1.04, -1.07, 0.53), rot=(0, 0, -0.25), material='SteelDark', bevel=0.008, seg=1))
    # 路锥
    cx, cy = -1.16, -0.92
    static.append(C.box('cone_base', (0.34, 0.34, 0.035), (cx, cy, 0.27), material='Orange', bevel=0.012, seg=1))
    static.append(C.cyl('cone', 0.14, 0.52, loc=(cx, cy, 0.53), r2=0.035, segs=14, material='Orange', bevel=0.008))
    static.append(C.cyl('cone_band', 0.092, 0.09, loc=(cx, cy, 0.60), r2=0.072, segs=14, material='White', bevel=0.004))
    # 木箱与旧轮胎
    static.append(C.box('crate', (0.56, 0.56, 0.44), (-1.05, 0.95, 0.47), rot=(0, 0, 0.22), material='Timber', bevel=0.02, seg=2))
    static.append(C.box('crate_band', (0.60, 0.06, 0.06), (-1.05, 0.95, 0.47), rot=(0, 0, 0.22), material='TimberDark', bevel=0.01, seg=1))
    static.append(C.torus('tire', 0.27, 0.11, loc=(0.92, 0.98, 0.39), rot=(math.pi / 2 - 0.12, 0, 0.4), material='Rubber'))

    C.join(static, 'SiteNormal_Static')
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
    pad(static, 3.6)

    # ---------- 四米支架：主杆 + 双斜撑 + 太阳能板 + 天线 ----------
    mx, my = -0.78, 0.32
    static.append(C.box('mast_plate', (0.42, 0.42, 0.035), (mx, my, 0.268), material='SteelDark', bevel=0.01, seg=1))
    for dx in (-0.15, 0.15):
        for dy in (-0.15, 0.15):
            static.append(C.bolt('mast_anchor', (mx + dx, my + dy, 0.31), r=0.022, h=0.04, material='Steel'))
    static.append(C.cyl('mast', 0.075, 4.05, loc=(mx, my, 0.27 + 2.025), r2=0.045, segs=18, material='Steel', bevel=0.008))
    static.append(C.pipe('mast_brace_l', [(mx - 0.70, my + 0.50, 0.27), (mx - 0.36, my + 0.24, 1.55), (mx - 0.06, my + 0.02, 2.72)], 0.028, 'SteelDark'))
    static.append(C.pipe('mast_brace_r', [(mx + 0.62, my - 0.44, 0.27), (mx + 0.30, my - 0.18, 1.55), (mx + 0.05, my - 0.02, 2.72)], 0.028, 'SteelDark'))
    for bx, by in ((mx - 0.70, my + 0.50), (mx + 0.62, my - 0.44)):
        static.append(C.box('brace_foot', (0.20, 0.20, 0.03), (bx, by, 0.27), material='Iron', bevel=0.008, seg=1))
        static.append(C.bolt('brace_bolt', (bx, by, 0.30), r=0.018, h=0.035, material='Steel'))
    # 反光带与杆号
    static.append(C.cyl('mast_band', 0.079, 0.22, loc=(mx, my, 1.05), segs=18, material='Orange', bevel=0.006))
    static.append(C.cyl('mast_band_c', 0.082, 0.05, loc=(mx, my, 1.15), segs=18, material='Cream', bevel=0.004))
    # 顶部横担与太阳能板（朝前上方倾斜）
    static.append(C.box('mast_arm', (0.86, 0.07, 0.07), (mx, my, 3.72), material='SteelDark', bevel=0.012, seg=1))
    panel_parts = [
        C.box('sp_frame', (0.96, 0.045, 0.62), (0, 0, 0), material='Steel', bevel=0.012, seg=2),
        C.box('sp_cells', (0.88, 0.018, 0.54), (0, -0.028, 0), material='Solar', bevel=0.004, seg=1),
    ]
    for gx in (-0.15, 0.0, 0.15):
        panel_parts.append(C.box('sp_grid', (0.009, 0.008, 0.54), (gx, -0.040, 0), material='Steel', bevel=0.001, seg=1))
    for gz in (-0.13, 0.13):
        panel_parts.append(C.box('sp_grid', (0.88, 0.008, 0.009), (0, -0.040, gz), material='Steel', bevel=0.001, seg=1))
    panel = C.join(panel_parts, 'solar_panel')
    m = C.Matrix.Translation((mx + 0.30, my - 0.18, 3.98)) @ C.Euler((-0.92, 0, 0.25), 'XYZ').to_matrix().to_4x4()
    C.apply_matrix(panel, m)
    static.append(panel)
    static.append(C.pipe('panel_brace', [(mx + 0.05, my - 0.02, 3.78), (mx + 0.20, my - 0.12, 3.92), (mx + 0.30, my - 0.16, 3.98)], 0.02, 'SteelDark'))
    # 天线与风向标
    static.append(C.box('ant_base', (0.09, 0.09, 0.06), (mx - 0.30, my, 4.36), material='SteelDark', bevel=0.01, seg=1))
    static.append(C.cyl('ant_whip', 0.011, 1.35, loc=(mx - 0.30, my, 5.04), r2=0.004, segs=8, material='Iron'))
    static.append(C.box('wind_vane', (0.34, 0.02, 0.05), (mx - 0.18, my, 5.58), material='Orange', bevel=0.005, seg=1))
    # 支臂照明灯（朝正面停车带）
    static.append(C.pipe('lamp_arm', [(mx + 0.02, my - 0.02, 3.30), (mx + 0.10, my - 0.42, 3.44), (mx + 0.10, my - 0.66, 3.34)], 0.026, 'SteelDark'))
    lens2, metal2, _ = C.lamp_fixture('mast_lamp', (mx + 0.10, my - 0.66, 3.06), kind='yard', material='LampGlow', scale=0.95)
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
    # 柜顶：油桶 + 木箱
    static.append(C.box('locker_crate', (0.46, 0.40, 0.30), (cx - 0.30, cy, 2.00), material='Timber', bevel=0.015, seg=2))
    static.append(C.box('locker_crate_band', (0.50, 0.05, 0.05), (cx - 0.30, cy, 2.00), material='TimberDark', bevel=0.008, seg=1))
    static.append(C.box('locker_jerry', (0.32, 0.17, 0.40), (cx + 0.32, cy, 2.05), material='Orange', bevel=0.022, seg=2))
    static.append(C.box('locker_jerry_handle', (0.18, 0.05, 0.03), (cx + 0.32, cy, 2.28), material='Orange', bevel=0.008, seg=1))
    static.append(C.cyl('locker_jerry_cap', 0.034, 0.06, loc=(cx + 0.42, cy, 2.27), segs=10, material='Black', bevel=0.008))

    # ---------- 旗杆、警示锥、木箱 ----------
    flagpole(static, 1.24, -0.98, 3.05, side=1)
    cx2, cy2 = -1.22, -0.98
    static.append(C.box('cone_base', (0.34, 0.34, 0.035), (cx2, cy2, 0.27), material='Orange', bevel=0.012, seg=1))
    static.append(C.cyl('cone', 0.14, 0.52, loc=(cx2, cy2, 0.53), r2=0.035, segs=14, material='Orange', bevel=0.008))
    static.append(C.cyl('cone_band', 0.092, 0.09, loc=(cx2, cy2, 0.60), r2=0.072, segs=14, material='White', bevel=0.004))
    static.append(C.box('crate', (0.52, 0.52, 0.40), (-0.92, -0.82, 0.45), rot=(0, 0, -0.2), material='Timber', bevel=0.02, seg=2))
    static.append(C.torus('hose_coil', 0.27, 0.045, loc=(0.05, 1.12, 0.56), rot=(math.pi / 2, 0, 0), material='Rubber', seg_major=22, seg_minor=8))

    # 笼罩警示灯（独立短柱，位于基座前中）
    lx, ly = 0.05, -0.34
    static.append(C.cyl('beacon_post', 0.055, 1.72, loc=(lx, ly, 0.25 + 0.86), segs=14, material='SteelDark', bevel=0.008))
    static.append(C.cyl('beacon_post_base', 0.13, 0.08, loc=(lx, ly, 0.29), segs=16, material='Iron', bevel=0.012))
    lens, metal, _ = C.lamp_fixture('site_lamp', (lx, ly, 1.94), kind='beacon', material='LampGlow', scale=1.12)
    static.extend(metal)
    # 太阳能板到灯柱的电缆
    static.append(C.cable('solar_cable', [(mx + 0.28, my - 0.16, 3.96), (mx + 0.18, my - 0.04, 3.62), (mx + 0.02, my, 3.30),
                                          (mx + 0.03, my - 0.02, 2.60), (-0.30, 0.02, 2.30), (lx, ly, 2.20)], 0.014, 'Rubber'))

    C.join(static, 'SiteFacility_Static')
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
