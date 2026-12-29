"""M01 奥兹莫比尔计时站：波纹铁皮棚顶的计程棚。

本地坐标：+X 向右、-Y 为正面（面向停车带）、+Z 向上，原点在混凝土基座中心地面。
交互节点：FlipPanel（翻片，绕本地 X 轴翻转翻面）、RoofFlag（棚顶旗，绕竖轴与 X 缩放）；
材质节点：FlipFront / FlipBack（游戏贴旧面板与斜纹贴图）、LampGlow（状态灯罩）。
"""
import math
import bmesh
import common as C

NAME = 'm01_shelter'
PAD_TOP = 0.185
ROOF_ANG = 0.1206
ROOF_TAN = math.tan(ROOF_ANG)


def roof_z(y):
    """屋面板中心高度（沿 Y 向 +Y 下坡）。"""
    return 2.72 - (y + 0.05) * ROOF_TAN


def cloth(name, x0, x1, z0, z1, material, nx=8, nz=2, wave=0.05, thick=0.003):
    """带柔和飘动起伏的双面旗布（把旗面细分为网格并做出正反两面）。"""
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
                w = math.sin(tx * math.tau * 1.15 + tz * 0.6) * wave * tx
                y = w + (thick if side else -thick)
                row.append(bm.verts.new((x, y, z)))
            grid.append(row)
        for iz in range(nz):
            for ix in range(nx):
                a, b, c, d = grid[iz][ix], grid[iz][ix + 1], grid[iz + 1][ix + 1], grid[iz + 1][ix]
                bm.faces.new((a, b, c, d) if side == 0 else (d, c, b, a))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return C._mesh_obj(name, bm, material, uv_tile=0.8, shade_angle=60.0)


def build(preview=True):
    C.std('Steel', 'SteelDark', 'Iron', 'Rust', 'RustDark', 'Cream', 'Orange', 'Yellow', 'Red',
          'Concrete', 'ConcreteDark', 'Rubber', 'Brass', 'Solar', 'Stencil', 'White', 'Black',
          'TimberDark', 'GlassDark', 'FlipFront', 'FlipBack', 'LampGlow')
    C.M('ClothOrange', C.PAL['orange'], metallic=0.0, rough=0.86, double=True)
    C.M('ClothCream', C.PAL['cream'], metallic=0.0, rough=0.86, double=True)

    static = []

    # ---------- 混凝土基座：下沉裙边 + 倒角台面 + 伸缩缝 ----------
    static.append(C.box('pad_base', (4.2, 3.0, 0.62), (0, 0, -0.125), material='ConcreteDark', bevel=0.05, seg=2))
    static.append(C.box('pad_top', (4.34, 3.14, 0.10), (0, 0, 0.135), material='Concrete', bevel=0.032, seg=2))
    for gy in (-0.56, 0.56):
        static.append(C.box('pad_joint', (4.16, 0.024, 0.008), (0, gy, PAD_TOP + 0.001), material='ConcreteDark', bevel=0.002, seg=1))

    # ---------- 四根方钢立柱 + 锚固底板 / 柱脚警示套 ----------
    posts = [(-1.35, -0.85, 2.66, True), (0.95, -0.85, 2.66, True),
             (-1.35, 0.85, 2.34, False), (0.95, 0.85, 2.34, False)]
    for (px, py, top, front) in posts:
        static.append(C.box('post_plate', (0.34, 0.34, 0.035), (px, py, PAD_TOP + 0.0175), material='SteelDark', bevel=0.01, seg=1))
        static.append(C.box('post', (0.12, 0.12, top - 0.22), (px, py, (top + 0.22) / 2), material='SteelDark', bevel=0.018, seg=2))
        for dx in (-0.115, 0.115):
            for dy in (-0.115, 0.115):
                static.append(C.bolt('anchor_bolt', (px + dx, py + dy, PAD_TOP + 0.043), r=0.02, h=0.04, material='Steel'))
        if front:
            # 橙白相间的柱脚警示套
            static.append(C.box('post_sleeve', (0.127, 0.127, 0.40), (px, py, 0.60), material='Orange', bevel=0.012, seg=1))
            for bz in (0.46, 0.62, 0.78):
                static.append(C.box('post_band', (0.131, 0.131, 0.055), (px, py, bz), material='Cream', bevel=0.01, seg=1))
        # 柱顶连接钢板
        static.append(C.box('post_cap', (0.16, 0.16, 0.03), (px, py, top + 0.015), material='Iron', bevel=0.008, seg=1))

    # ---------- 立柱斜撑与后侧交叉拉杆 ----------
    for px in (-1.35, 0.95):
        static.append(C.pipe('knee_front', [(px, -0.80, 1.96), (px, -0.55, 2.28), (px, -0.28, 2.50)], 0.028, 'SteelDark'))
        static.append(C.box('knee_gusset', (0.03, 0.16, 0.12), (px, -0.81, 1.99), material='Iron', bevel=0.006, seg=1))
        static.append(C.pipe('knee_rear', [(px, 0.80, 1.90), (px, 0.58, 2.12), (px, 0.36, 2.30)], 0.026, 'SteelDark'))
    static.append(C.pipe('brace_a', [(-1.35, 0.865, 0.42), (0.95, 0.865, 2.0)], 0.012, 'Steel'))
    static.append(C.pipe('brace_b', [(-1.35, 0.875, 2.0), (0.95, 0.875, 0.42)], 0.012, 'Steel'))
    static.append(C.cyl('turnbuckle', 0.03, 0.24, loc=(-0.2, 0.87, 1.21), rot=(0, math.pi / 2 - 0.94, 0),
                        segs=10, material='Iron', bevel=0.006))

    # ---------- 单坡棚顶：方钢椽条 + 檩条 + 波纹铁皮 + 封檐板 ----------
    for rx in (-1.35, 0.95):
        static.append(C.box('rafter', (0.075, 3.16, 0.14), (rx, -0.05, 2.55), rot=(ROOF_ANG * -1, 0, 0),
                            material='SteelDark', bevel=0.012, seg=2))
        # 椽条后端封头与斜撑连接板
        static.append(C.box('rafter_tail', (0.085, 0.12, 0.16), (rx, 1.50, roof_z(1.50) - 0.14),
                            rot=(-ROOF_ANG, 0, 0), material='Iron', bevel=0.01, seg=1))
    for py in (-1.38, 0.05, 1.36):
        static.append(C.box('purlin', (3.96, 0.06, 0.07), (0, py, roof_z(py) - 0.065 - 0.01), material='SteelDark', bevel=0.01, seg=1))
    # 两块搭接的主屋面（左钢 / 右锈），加一块补丁铁皮
    static.append(C.corrugated('roof_a', 2.12, 3.16, loc=(-0.99, -0.05, roof_z(-0.05) + 0.025), rot=(-ROOF_ANG, 0, 0),
                               material='Steel', amp=0.026, period=0.118, thick=0.007))
    static.append(C.corrugated('roof_b', 1.97, 3.16, loc=(1.02, -0.05, roof_z(-0.05) + 0.042), rot=(-ROOF_ANG, 0, 0),
                               material='Rust', amp=0.026, period=0.118, thick=0.007))
    static.append(C.corrugated('roof_patch', 0.96, 0.92, loc=(-1.22, 0.42, roof_z(0.42) + 0.075), rot=(-ROOF_ANG, 0, 0),
                               material='RustDark', amp=0.021, period=0.105, thick=0.006))
    # 屋脊封边（前檐口 / 两侧滴水边）
    static.append(C.box('fascia_front', (3.98, 0.05, 0.17), (0, -1.60, roof_z(-1.60) - 0.035), rot=(-ROOF_ANG, 0, 0),
                        material='SteelDark', bevel=0.01, seg=1))
    for sx in (-2.04, 2.04):
        static.append(C.box('fascia_side', (0.05, 3.16, 0.13), (sx, -0.05, roof_z(-0.05) - 0.04), rot=(-ROOF_ANG, 0, 0),
                            material='SteelDark', bevel=0.01, seg=1))
    # 铁皮固定螺栓（沿三排檩条）
    for py in (-1.38, 0.05, 1.36):
        k = -6
        while k <= 6:
            bx = k * 0.30 + 0.04
            static.append(C.cyl('roof_bolt', 0.015, 0.022, loc=(bx, py, roof_z(py) + 0.048), segs=6,
                                material='Iron', bevel=0.004))
            k += 1
    # 屋顶压载旧轮胎
    static.append(C.torus('roof_tire_a', 0.25, 0.105, loc=(-1.32, 0.82, roof_z(0.82) + 0.105),
                          rot=(-ROOF_ANG, 0, 0.55), material='Rubber'))
    static.append(C.torus('roof_tire_b', 0.25, 0.105, loc=(1.30, -1.02, roof_z(-1.02) + 0.105),
                          rot=(-ROOF_ANG, 0, -0.35), material='Rubber'))
    static.append(C.cyl('roof_tire_hub_a', 0.105, 0.03, loc=(-1.32, 0.82, roof_z(0.82) + 0.10), rot=(-ROOF_ANG, 0, 0),
                        segs=16, material='RustDark', bevel=0.008))
    static.append(C.cyl('roof_tire_hub_b', 0.105, 0.03, loc=(1.30, -1.02, roof_z(-1.02) + 0.10), rot=(-ROOF_ANG, 0, 0),
                        segs=16, material='RustDark', bevel=0.008))

    # ---------- 前檐牌匾：立体字 “M01 计时站” ----------
    static.append(C.text('sign_m01', 'M01 计时站', size=0.205, loc=(-0.22, -1.645, roof_z(-1.60) - 0.035),
                         extrude=0.012, material='Stencil', cjk=True))
    static.append(C.text('sign_small', 'OLDSMOBILE TIMING', size=0.058, loc=(-0.22, -1.645, roof_z(-1.60) - 0.165),
                         extrude=0.006, material='Stencil', cjk=False))

    # ---------- 前横梁与悬挂翻片机构 ----------
    # 工字钢横梁（上下翼缘 + 腹板 + 端板螺栓）
    static.append(C.box('beam_top', (2.68, 0.095, 0.028), (-0.2, -0.85, 2.405), material='SteelDark', bevel=0.008, seg=1))
    static.append(C.box('beam_bot', (2.68, 0.095, 0.028), (-0.2, -0.85, 2.275), material='SteelDark', bevel=0.008, seg=1))
    static.append(C.box('beam_web', (2.64, 0.045, 0.105), (-0.2, -0.85, 2.34), material='SteelDark', bevel=0.006, seg=1))
    for ex in (-1.51, 1.11):
        static.append(C.box('beam_end', (0.03, 0.14, 0.20), (ex, -0.85, 2.34), material='Iron', bevel=0.008, seg=1))
        for dz in (-0.06, 0.06):
            static.append(C.bolt('beam_end_bolt', (ex - 0.014, -0.85, 2.34 + dz), r=0.016, h=0.028,
                                 rot=(0, -math.pi / 2 * (1 if ex < 0 else -1), 0), material='Steel'))
    # 吊耳与轴承座
    for hx in (-0.77, 0.07):
        static.append(C.box('hanger', (0.055, 0.02, 0.40), (hx, -0.80, 2.09), material='SteelDark', bevel=0.008, seg=1))
        static.append(C.cyl('bearing', 0.052, 0.075, loc=(hx, -0.80, 1.86), rot=(0, math.pi / 2, 0), segs=16,
                            material='Iron', bevel=0.012))
    static.append(C.cyl('hinge_rod', 0.022, 1.02, loc=(-0.35, -0.80, 1.86), rot=(0, math.pi / 2, 0), segs=14,
                        material='Steel', bevel=0.004))
    # 翻片上方防雨罩
    static.append(C.box('flip_hood', (1.10, 0.36, 0.028), (-0.35, -0.88, 2.24), rot=(0.32, 0, 0),
                        material='Steel', bevel=0.008, seg=1))
    for hx in (-0.86, 0.16):
        static.append(C.box('hood_brace', (0.022, 0.03, 0.18), (hx, -0.85, 2.20), material='SteelDark', bevel=0.005, seg=1))

    # 翻片节点：本地原点在板心（中置耳轴），面板绕本地 X 轴原地翻转，不与横梁/防雨罩相撞
    flip_parts = [
        C.box('fp_top', (0.88, 0.05, 0.055), (0, 0, 0.30), material='SteelDark', bevel=0.008, seg=1),
        C.box('fp_bot', (0.88, 0.05, 0.055), (0, 0, -0.30), material='SteelDark', bevel=0.008, seg=1),
        C.box('fp_l', (0.05, 0.05, 0.60), (-0.415, 0, 0), material='SteelDark', bevel=0.008, seg=1),
        C.box('fp_r', (0.05, 0.05, 0.60), (0.415, 0, 0), material='SteelDark', bevel=0.008, seg=1),
        C.box('fp_front', (0.79, 0.016, 0.54), (0, -0.027, 0), material='FlipFront', bevel=0.004, seg=1),
        C.box('fp_back', (0.79, 0.016, 0.54), (0, 0.027, 0), material='FlipBack', bevel=0.004, seg=1),
        C.cyl('fp_axle_a', 0.022, 0.09, loc=(-0.44, 0, 0), rot=(0, math.pi / 2, 0), segs=12, material='Iron', bevel=0.004),
        C.cyl('fp_axle_b', 0.022, 0.09, loc=(0.44, 0, 0), rot=(0, math.pi / 2, 0), segs=12, material='Iron', bevel=0.004),
        C.box('fp_handle', (0.26, 0.032, 0.032), (0, -0.06, -0.34), material='Steel', bevel=0.008, seg=1),
    ]
    for rx in (-0.375, 0.375):
        for rz in (-0.27, 0.27):
            flip_parts.append(C.cyl('fp_rivet', 0.013, 0.056, loc=(rx, 0.012, rz), rot=(math.pi / 2, 0, 0),
                                    segs=8, material='Iron'))
    flip_node = C.make_node('FlipPanel', flip_parts, loc=(-0.35, -0.80, 1.86))
    C.uv_planar_y(flip_node, ['FlipFront', 'FlipBack'])

    # ---------- 计时控制箱（右前柱）与表盘 ----------
    static.append(C.box('ctl_mount', (0.42, 0.035, 0.56), (0.95, -0.925, 1.43), material='SteelDark', bevel=0.01, seg=1))
    static.append(C.box('ctl_body', (0.38, 0.17, 0.48), (0.95, -1.02, 1.43), material='SteelDark', bevel=0.022, seg=2))
    static.append(C.box('ctl_door', (0.33, 0.024, 0.43), (0.95, -1.115, 1.43), material='Cream', bevel=0.012, seg=2))
    for hz in (1.27, 1.59):
        static.append(C.cyl('ctl_hinge', 0.014, 0.085, loc=(0.78, -1.12, hz), segs=10, material='Iron', bevel=0.004))
    static.append(C.box('ctl_latch', (0.045, 0.03, 0.10), (1.095, -1.128, 1.43), material='Brass', bevel=0.008, seg=1))
    # 黄铜怀表式计时表
    static.append(C.torus('clock_bezel', 0.088, 0.015, loc=(0.95, -1.135, 1.52), rot=(math.pi / 2, 0, 0),
                          material='Brass', seg_major=24, seg_minor=8))
    static.append(C.cyl('clock_face', 0.082, 0.012, loc=(0.95, -1.128, 1.52), rot=(math.pi / 2, 0, 0),
                        segs=24, material='White', bevel=0.003))
    static.append(C.box('clock_hand_h', (0.012, 0.008, 0.058), (0.975, -1.142, 1.542), rot=(0, 0.55, 0),
                        material='Black', bevel=0.002, seg=1))
    static.append(C.box('clock_hand_m', (0.009, 0.008, 0.082), (0.936, -1.142, 1.50), rot=(0, -1.05, 0),
                        material='Black', bevel=0.002, seg=1))
    static.append(C.cyl('clock_pin', 0.012, 0.016, loc=(0.95, -1.14, 1.52), rot=(math.pi / 2, 0, 0),
                        segs=10, material='Brass'))
    for ix, im in ((0.86, 'Red'), (1.04, 'Yellow')):
        static.append(C.torus('ind_ring', 0.024, 0.006, loc=(ix, -1.132, 1.345), rot=(math.pi / 2, 0, 0),
                              material='Brass', seg_major=12, seg_minor=6))
        static.append(C.cyl('ind_lens', 0.018, 0.012, loc=(ix, -1.130, 1.345), rot=(math.pi / 2, 0, 0),
                            segs=12, material=im, bevel=0.004))
    # 线管：控制箱 -> 横梁；控制箱 -> 地面
    static.append(C.pipe('ctl_conduit_up', [(1.06, -1.00, 1.67), (1.08, -0.95, 1.92), (1.0, -0.86, 2.30)], 0.02, 'Steel'))
    static.append(C.pipe('ctl_conduit_dn', [(0.95, -1.00, 1.19), (0.95, -0.95, 0.72), (0.93, -0.90, 0.30)], 0.019, 'Steel'))

    # ---------- 太阳能板支架（左后角） ----------
    static.append(C.cyl('solar_mast', 0.04, 2.78, loc=(-1.68, 0.98, PAD_TOP + 1.39), segs=14, material='SteelDark', bevel=0.008))
    static.append(C.box('solar_base', (0.24, 0.24, 0.03), (-1.68, 0.98, PAD_TOP + 0.015), material='Iron', bevel=0.008, seg=1))
    static.append(C.box('solar_arm', (0.68, 0.05, 0.05), (-1.68, 0.92, 2.88), material='SteelDark', bevel=0.01, seg=1))
    panel_parts = [
        C.box('sp_frame', (0.98, 0.045, 0.66), (0, 0, 0), material='Steel', bevel=0.012, seg=2),
        C.box('sp_cells', (0.89, 0.018, 0.57), (0, -0.028, 0), material='Solar', bevel=0.004, seg=1),
    ]
    for gx in (-0.15, 0.0, 0.15):
        panel_parts.append(C.box('sp_grid', (0.009, 0.008, 0.57), (gx, -0.040, 0), material='Steel', bevel=0.001, seg=1))
    for gz in (-0.14, 0.14):
        panel_parts.append(C.box('sp_grid', (0.89, 0.008, 0.009), (0, -0.040, gz), material='Steel', bevel=0.001, seg=1))
    panel = C.join(panel_parts, 'solar_panel')
    m = C.Matrix.Translation((-1.68, 0.74, 3.14)) @ C.Euler((-0.95, 0, 0), 'XYZ').to_matrix().to_4x4()
    C.apply_matrix(panel, m)
    static.append(panel)
    static.append(C.pipe('solar_brace', [(-1.68, 0.95, 2.88), (-1.68, 0.86, 3.00), (-1.68, 0.78, 3.08)], 0.022, 'SteelDark'))
    static.append(C.cable('solar_cable', [(-1.66, 0.80, 2.98), (-1.62, 0.62, 2.84), (-1.35, 0.25, 2.74),
                                          (-0.85, -0.25, 2.72), (-0.25, -0.70, 2.60), (-0.12, -0.84, 2.42)], 0.013, 'Rubber'))

    # ---------- 车顶天线与测速小旗 ----------
    ant_base = roof_z(0.42)
    static.append(C.box('ant_base', (0.10, 0.10, 0.06), (1.58, 0.42, ant_base + 0.06), material='SteelDark', bevel=0.012, seg=1))
    static.append(C.cyl('ant_whip', 0.011, 1.45, loc=(1.58, 0.42, ant_base + 0.80), r2=0.004, segs=8, material='Iron'))
    static.append(C.box('ant_tip', (0.13, 0.012, 0.06), (1.64, 0.42, ant_base + 1.46), material='Orange', bevel=0.004, seg=1))

    # ---------- 状态灯：立柱挑臂上的笼罩琥珀警示灯 ----------
    static.append(C.box('beacon_arm', (0.30, 0.05, 0.05), (1.10, -0.92, 1.97), material='SteelDark', bevel=0.01, seg=1))
    static.append(C.box('beacon_gusset', (0.03, 0.03, 0.16), (1.02, -0.90, 1.90), rot=(0, 0.5, 0), material='SteelDark', bevel=0.006, seg=1))
    lens, beacon_metal, beacon_center = C.lamp_fixture('BeaconLens', (1.28, -0.98, 1.99), kind='beacon',
                                                       material='LampGlow', scale=1.05)
    static.extend(beacon_metal)

    # ---------- 棚顶旗杆与旗布节点 ----------
    flag_base = roof_z(-0.55)
    static.append(C.cyl('flag_pole', 0.028, 1.20, loc=(0.75, -0.55, flag_base + 0.60), r2=0.019, segs=12,
                        material='Steel', bevel=0.004))
    static.append(C.cyl('flag_socket', 0.05, 0.10, loc=(0.75, -0.55, flag_base + 0.07), segs=14, material='SteelDark', bevel=0.012))
    static.append(C.lathe('flag_finial', [(0.0, 0.0), (0.024, 0.012), (0.036, 0.045), (0.020, 0.078), (0.0, 0.095)],
                          segs=14, loc=(0.75, -0.55, flag_base + 1.185), material='Brass'))
    flag_parts = [
        cloth('rf_orange', 0.0, 0.80, -0.18, 0.18, 'ClothOrange', nx=8, nz=2, wave=0.05),
        cloth('rf_stripe', 0.27, 0.385, -0.185, 0.185, 'ClothCream', nx=2, nz=2, wave=0.05, thick=0.005),
    ]
    C.make_node('RoofFlag', flag_parts, loc=(0.75, -0.55, flag_base + 1.00))

    # 合并静态网格，减少绘制调用
    C.join(static, 'M01_Static')
    C.asset_meta(theme='timing', role='hero', archetype='timing-shelter',
                 movable=['FlipPanel', 'RoofFlag'], budgetTris=40000)
    C.anchor('Beacon', (0, 0, 0.04))
    C.anchor('Glow_0', (1.28, -0.98, 2.28))
    C.anchor('Label', (0.1, 0, 4.35))

    C.export_glb(NAME)
    if preview:
        views = [
            {'file': 'm01_shelter_hero.png', 'pos': (5.4, -6.6, 2.9), 'target': (-0.25, -0.3, 1.85), 'lens': 40},
            {'file': 'm01_shelter_front.png', 'pos': (0.3, -6.4, 2.35), 'target': (-0.2, -0.7, 1.95), 'lens': 42},
            {'file': 'm01_shelter_detail.png', 'pos': (2.3, -3.9, 2.35), 'target': (0.15, -0.85, 1.85), 'lens': 52},
        ]
        C.render_views(NAME, views, sun_az=28, sun_el=40)
