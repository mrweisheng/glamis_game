"""北杆四驱整备棚（车库）：双坡波纹铁皮车棚。

本地坐标：+X 向右、-Y 为前口（皮卡驶出方向，对应 Three.js +Z）、+Z 向上，
原点在车棚中心地面（与 PICKUP_SPAWN 对齐）。
柱距：X ±2.35（净宽 4.7 米），Y ±3.65（净长 7.3 米）；檐口净高 3.05 米。
两盏棚下条形灯使用材质 LampShelter（通电后点亮）；
前右柱顶检修接线盒对应 service link 的 attach 锚点 (2.35, -3.65, 3.15)。
"""
import math
from mathutils import Vector, Matrix
import common as C

NAME = 'pickup_carport'
HALF_W = 2.35
HALF_L = 3.65
EAVE_Z = 3.05
RIDGE_Z = 3.74
SLOPE = (RIDGE_Z - 3.18) / HALF_W  # 椽条中心线坡度：0.2383
ANG = math.atan(SLOPE)
SHEET_LIFT = 0.205  # 屋面板中心线相对椽条中心线的抬高量（檩条 + 板厚）


def h_column(parts, x, y, h=2.86):
    """H 型钢柱：两片翼缘 + 腹板，柱顶柱脚加钢板。"""
    for sx in (-0.072, 0.072):
        parts.append(C.box('col_flange', (0.026, 0.17, h), (x + sx, y, 0.20 + h / 2), material='SteelDark', bevel=0.008, seg=1))
    parts.append(C.box('col_web', (0.12, 0.026, h), (x, y, 0.20 + h / 2), material='SteelDark', bevel=0.006, seg=1))
    parts.append(C.box('col_base', (0.36, 0.36, 0.035), (x, y, 0.218), material='Iron', bevel=0.01, seg=1))
    for bx in (-0.12, 0.12):
        for by in (-0.12, 0.12):
            parts.append(C.bolt('col_anchor', (x + bx, y + by, 0.26), r=0.022, h=0.045, material='Steel'))
    parts.append(C.box('col_cap', (0.24, 0.22, 0.03), (x, y, 3.075), material='Iron', bevel=0.008, seg=1))
    # 柱脚加劲肋
    for sx in (-1, 1):
        parts.append(C.box('col_gusset', (0.03, 0.14, 0.18), (x + sx * 0.13, y, 0.31),
                           rot=(0, 0, 0), material='SteelDark', bevel=0.006, seg=1))


def sheet_bolts(parts, y_list, material='Iron'):
    """屋面固定螺栓（沿檩条位置）。"""
    for px in (-2.3, -1.18, 0.0, 1.18, 2.3):
        z = RIDGE_Z + SHEET_LIFT - SLOPE * abs(px) + 0.045
        for py in y_list:
            parts.append(C.cyl('roof_bolt', 0.016, 0.024, loc=(px, py, z), segs=6, material=material, bevel=0.004))


def build(preview=True):
    C.std('Steel', 'SteelDark', 'Iron', 'Rust', 'RustDark', 'Cream', 'Orange', 'Yellow', 'Red',
          'Blue', 'Concrete', 'ConcreteDark', 'Rubber', 'Brass', 'Copper', 'Stencil', 'White',
          'Black', 'Timber', 'TimberDark', 'LampShelter', 'Ceramic')

    static = []

    # ---------- 地坪与各柱混凝土墩 ----------
    static.append(C.box('apron', (5.7, 8.5, 0.16), (0, 0, -0.05), material='ConcreteDark', bevel=0.04, seg=2))
    for px in (-HALF_W, HALF_W):
        for py in (-HALF_L, 0.0, HALF_L):
            if py == 0.0 and px < 0:
                pass  # 中柱靠左墙有斜撑，墩子同样落位
            static.append(C.cyl('pier', 0.30, 0.42, loc=(px, py, 0.02), segs=18, material='ConcreteDark', bevel=0.03))
            static.append(C.cyl('pier_cap', 0.27, 0.07, loc=(px, py, 0.25), segs=18, material='Concrete', bevel=0.015))

    # ---------- 三榀门式刚架：H 柱 + 桁架梁 ----------
    for fy in (-HALF_L, 0.0, HALF_L):
        for px in (-HALF_W, HALF_W):
            h_column(static, px, fy, h=2.86)
            # 柱顶内侧膝撑（沿 X）
            static.append(C.pipe('knee_x', [(px * 0.93, fy, 2.52), (px * 0.78, fy, 2.86), (px * 0.62, fy, 3.06)], 0.032, 'SteelDark'))
        # 下弦拉梁（工字钢：上下翼缘 + 腹板）
        static.append(C.box('tie_top', (4.86, 0.10, 0.024), (0, fy, 3.125), material='SteelDark', bevel=0.008, seg=1))
        static.append(C.box('tie_bot', (4.86, 0.10, 0.024), (0, fy, 3.02), material='SteelDark', bevel=0.008, seg=1))
        static.append(C.box('tie_web', (4.82, 0.028, 0.085), (0, fy, 3.072), material='SteelDark', bevel=0.006, seg=1))
        # 斜梁（左右各一根，从檐口柱顶升到屋脊）
        for sgn in (-1, 1):
            cx = sgn * 1.175
            cz = (3.18 + RIDGE_Z) / 2 + 0.07
            static.append(C.box('rafter', (2.56, 0.085, 0.14), (cx, fy, cz), rot=(0, sgn * ANG, 0),
                                material='SteelDark', bevel=0.012, seg=2))
            # 脊节点连接板
        static.append(C.box('ridge_gusset', (0.34, 0.12, 0.24), (0, fy, RIDGE_Z + 0.06), material='Iron', bevel=0.015, seg=1))
        for sgn in (-1, 1):
            static.append(C.box('eave_plate', (0.26, 0.14, 0.20), (sgn * 2.28, fy, 3.16), material='Iron', bevel=0.012, seg=1))
        # 桁架腹杆：中柱 + 两根竖杆 + 两根斜腹杆
        static.append(C.box('king_post', (0.09, 0.075, 0.66), (0, fy, 3.46), material='SteelDark', bevel=0.01, seg=1))
        for sgn in (-1, 1):
            static.append(C.box('queen_post', (0.075, 0.07, 0.34), (sgn * 1.18, fy, 3.34), material='SteelDark', bevel=0.009, seg=1))
            # 斜腹杆：中柱底 -> 1.18 椽节点
            static.append(C.box('web_diag', (0.07, 0.06, 1.12), (sgn * 0.57, fy, 3.44), rot=(0, sgn * 1.06, 0),
                                material='SteelDark', bevel=0.008, seg=1))
        # 前后端刚架的外侧斜撑（沿 Y 撑住端部拉梁）
        if abs(fy) > 1:
            ys = 1 if fy > 0 else -1
            for px in (-HALF_W, HALF_W):
                static.append(C.pipe('knee_y', [(px, fy - ys * 0.08, 2.50), (px, fy - ys * 0.48, 2.88),
                                                (px, fy - ys * 0.86, 3.04)], 0.03, 'SteelDark'))

    # ---------- 檩条（沿 Y 贯通） ----------
    for px in (-HALF_W, -1.18, 0.0, 1.18, HALF_W):
        zc = RIDGE_Z + SHEET_LIFT - SLOPE * abs(px)
        static.append(C.box('purlin', (0.065, 8.52, 0.085), (px, 0, zc - 0.045), material='SteelDark', bevel=0.01, seg=1))

    # ---------- 双坡波纹铁皮屋面：左右各前后两块搭接 ----------
    slope_len = 2.96
    ang_len_half = 2.92 / math.cos(ANG) / 2
    for sgn, front_mat, rear_mat in ((-1, 'Rust', 'Steel'), (1, 'Steel', 'Rust')):
        cx = sgn * (2.92 / 2)
        cz = RIDGE_Z + SHEET_LIFT - SLOPE * (2.92 / 2)
        for hy, hm in ((-2.08, front_mat), (2.08, rear_mat)):
            static.append(C.corrugated(f'roof_{sgn}_{hy}', slope_len, 4.28, loc=(cx, hy, cz), rot=(0, sgn * ANG, 0),
                                       material=hm, amp=0.026, period=0.12, thick=0.007))
    # 左侧前坡补丁铁皮
    static.append(C.corrugated('roof_patch', 1.5, 1.1, loc=(-1.75, -2.5, RIDGE_Z + SHEET_LIFT - SLOPE * 1.75 + 0.028),
                               rot=(0, -ANG, 0), material='RustDark', amp=0.021, period=0.105, thick=0.006))
    # 屋脊盖板与檐口封边
    for sgn in (-1, 1):
        static.append(C.box('ridge_cap', (0.28, 8.56, 0.028), (sgn * 0.125, 0, RIDGE_Z + SHEET_LIFT + 0.035),
                            rot=(0, sgn * ANG, 0), material='SteelDark', bevel=0.008, seg=1))
        static.append(C.box('eave_trim', (0.055, 8.48, 0.15), (sgn * 2.90, 0, RIDGE_Z + SHEET_LIFT - SLOPE * 2.90 - 0.01),
                            material='SteelDark', bevel=0.01, seg=1))
    sheet_bolts(static, [-3.5, -2.95, -2.4, -1.85, -1.3, -0.75, 0.75, 1.3, 1.85, 2.4, 2.95, 3.5])

    # ---------- 前山墙招牌：北杆整备棚 ----------
    static.append(C.box('gable_board', (2.7, 0.06, 0.46), (0, -3.72, 3.42), material='SteelDark', bevel=0.015, seg=2))
    static.append(C.box('gable_board_trim', (2.78, 0.03, 0.04), (0, -3.74, 3.66), material='Iron', bevel=0.008, seg=1))
    static.append(C.box('gable_board_trim', (2.78, 0.03, 0.04), (0, -3.74, 3.18), material='Iron', bevel=0.008, seg=1))
    static.append(C.text('gable_txt', '北杆整备棚', size=0.29, loc=(0, -3.755, 3.445), extrude=0.012, material='Stencil', cjk=True))
    static.append(C.text('gable_sub', 'NORTH POLE SERVICE BAY', size=0.072, loc=(0, -3.755, 3.255), extrude=0.006, material='Stencil', cjk=False))

    # ---------- 左侧半高波纹墙板 + 墙筋 + 斜撑 ----------
    static.append(C.corrugated('side_wall', 1.30, 7.6, loc=(-2.43, 0, 0.96), rot=(0, math.pi / 2, 0),
                               material='Rust', amp=0.022, period=0.115, thick=0.007))
    for gz in (0.40, 1.56):
        static.append(C.box('wall_girt', (0.055, 7.75, 0.075), (-2.40, 0, gz), material='SteelDark', bevel=0.01, seg=1))
    static.append(C.pipe('side_brace', [(-2.385, -3.55, 0.42), (-2.385, -1.2, 1.55), (-2.385, 1.6, 2.72)], 0.022, 'Steel'))
    for wy in (-3.45, -1.9, 0.0, 1.9, 3.45):
        static.append(C.box('wall_stud', (0.045, 0.05, 1.36), (-2.49, wy, 0.97), material='SteelDark', bevel=0.008, seg=1))

    # ---------- 工作台与工具（左墙外侧，不占车位） ----------
    by = 1.25
    bx = -2.73
    # 台面：三块木板拼成
    for k in (-1, 0, 1):
        static.append(C.box('bench_plank', (0.17, 2.35, 0.055), (bx + k * 0.175, by, 0.92), material='Timber', bevel=0.01, seg=1))
    for leg_y in (by - 1.0, by + 1.0):
        for leg_x in (bx - 0.22, bx + 0.22):
            static.append(C.box('bench_leg', (0.055, 0.055, 0.88), (leg_x, leg_y, 0.46), material='SteelDark', bevel=0.01, seg=1))
        static.append(C.box('bench_rail', (0.48, 0.05, 0.06), (bx, leg_y, 0.80), material='SteelDark', bevel=0.008, seg=1))
    static.append(C.box('bench_lower', (0.44, 2.15, 0.04), (bx, by, 0.30), material='TimberDark', bevel=0.008, seg=1))
    # 红色工具柜
    static.append(C.box('tool_chest', (0.50, 0.30, 0.36), (bx - 0.06, by + 0.62, 1.15), material='Red', bevel=0.018, seg=2))
    for dz in (1.04, 1.15, 1.26):
        static.append(C.box('chest_drawer', (0.05, 0.26, 0.075), (bx + 0.20, by + 0.62, dz), material='Red', bevel=0.008, seg=1))
        static.append(C.box('chest_pull', (0.03, 0.16, 0.018), (bx + 0.235, by + 0.62, dz), material='Steel', bevel=0.004, seg=1))
    static.append(C.box('chest_handle', (0.04, 0.24, 0.03), (bx - 0.06, by + 0.62, 1.355), material='SteelDark', bevel=0.008, seg=1))
    # 机油壶/油桶
    static.append(C.box('jerry_can', (0.34, 0.17, 0.42), (bx - 0.02, by - 0.35, 1.17), material='Orange', bevel=0.025, seg=2))
    static.append(C.box('jerry_rib', (0.24, 0.19, 0.03), (bx - 0.02, by - 0.35, 1.24), material='Orange', bevel=0.006, seg=1))
    static.append(C.box('jerry_rib', (0.24, 0.19, 0.03), (bx - 0.02, by - 0.35, 1.10), material='Orange', bevel=0.006, seg=1))
    static.append(C.cyl('jerry_cap', 0.035, 0.07, loc=(bx + 0.11, by - 0.35, 1.40), segs=10, material='Black', bevel=0.008))
    static.append(C.box('jerry_handle', (0.20, 0.05, 0.03), (bx - 0.03, by - 0.35, 1.42), material='Orange', bevel=0.008, seg=1))
    # 台钳
    static.append(C.box('vise_base', (0.16, 0.18, 0.07), (bx + 0.10, by - 0.86, 0.985), material='Iron', bevel=0.012, seg=1))
    static.append(C.box('vise_jaw', (0.12, 0.22, 0.12), (bx + 0.10, by - 0.86, 1.08), material='SteelDark', bevel=0.012, seg=1))
    static.append(C.cyl('vise_screw', 0.018, 0.30, loc=(bx + 0.26, by - 0.86, 1.06), rot=(0, math.pi / 2, 0),
                        segs=8, material='Steel'))
    static.append(C.cyl('vise_handle', 0.012, 0.22, loc=(bx + 0.42, by - 0.86, 1.06), rot=(math.pi / 2, 0, 0),
                        segs=8, material='Steel'))
    # 台下木箱
    static.append(C.box('crate_a', (0.42, 0.55, 0.44), (bx, by - 0.55, 0.48), material='Timber', bevel=0.015, seg=2))
    static.append(C.box('crate_b', (0.38, 0.45, 0.34), (bx, by + 0.35, 0.43), material='TimberDark', bevel=0.015, seg=2))

    # ---------- 右后角：备胎 + 油桶 ----------
    for i, (tx, ty, tz, ry, tilt) in enumerate(((2.72, 3.28, 0.48, 0.15, 0.14), (2.68, 3.02, 0.48, -0.1, 0.2))):
        static.append(C.torus('spare_tire', 0.37, 0.145, loc=(tx, ty, tz), rot=(math.pi / 2 - tilt, 0, ry),
                              material='Rubber', seg_major=26, seg_minor=10))
        static.append(C.cyl('spare_rim', 0.22, 0.12, loc=(tx, ty - 0.02, tz), rot=(math.pi / 2 - tilt, 0, ry),
                            segs=18, material='SteelDark', bevel=0.015))
    static.append(C.cyl('fuel_drum', 0.29, 0.88, loc=(2.72, 1.75, 0.46), segs=22, material='Blue', bevel=0.02))
    for dz in (0.30, 0.62):
        static.append(C.torus('drum_rib', 0.295, 0.018, loc=(2.72, 1.75, dz), material='Blue', seg_major=22, seg_minor=6))
    static.append(C.cyl('drum_cap', 0.045, 0.05, loc=(2.72 - 0.14, 1.75, 0.92), segs=10, material='SteelDark', bevel=0.008))
    static.append(C.cyl('drum_cap', 0.028, 0.045, loc=(2.72 + 0.12, 1.75, 0.915), segs=8, material='Brass', bevel=0.006))

    # ---------- 棚下两盏条形灯（LampShelter，通电点亮） ----------
    for i, ly in enumerate((-1.8, 1.8)):
        static.append(C.cyl('lamp_rod', 0.012, 0.18, loc=(-0.36, ly, 3.03), segs=8, material='SteelDark'))
        static.append(C.cyl('lamp_rod', 0.012, 0.18, loc=(0.36, ly, 3.03), segs=8, material='SteelDark'))
        lens, metal, _ = C.lamp_fixture(f'carport_lamp_{i}', (0, ly, 2.90), kind='tube',
                                        material='LampShelter', scale=1.0)
        static.extend(metal)

    # ---------- 前右柱顶检修接线盒（service link 接入点） ----------
    static.append(C.box('svc_jbox', (0.18, 0.13, 0.26), (2.46, -3.62, 3.04), material='SteelDark', bevel=0.016, seg=1))
    static.append(C.box('svc_jbox_lid', (0.15, 0.02, 0.21), (2.46, -3.695, 3.04), material='Iron', bevel=0.006, seg=1))
    for iz in (0.07, -0.05):
        static.append(C.cyl('svc_insul', 0.032, 0.07, loc=(2.46, -3.62, 3.17 + iz), segs=10, material='Ceramic', bevel=0.008))
    static.append(C.cable('svc_feed', [(2.46, -3.62, 3.17), (2.42, -3.5, 3.25), (2.2, -3.2, 3.08), (1.9, -2.6, 3.0),
                                       (1.2, -2.25, 2.98), (0.4, -1.95, 3.0)], 0.020, 'Rubber'))

    C.join(static, 'Carport_Static')

    C.export_glb(NAME)
    if preview:
        views = [
            {'file': 'pickup_carport_hero.png', 'pos': (8.6, -10.6, 4.6), 'target': (-0.2, 0.2, 2.0), 'lens': 38},
            {'file': 'pickup_carport_front.png', 'pos': (0.6, -10.4, 2.6), 'target': (0.0, 0.0, 2.2), 'lens': 42},
            {'file': 'pickup_carport_side.png', 'pos': (-9.2, -5.2, 3.1), 'target': (-1.0, 0.4, 1.9), 'lens': 40},
        ]
        C.render_views(NAME, views, sun_az=32, sun_el=40)
