"""Glamis 沙漠实用主义组件库（kit）：可拼装的成品级子装配。

约定：所有函数把生成的对象追加进传入的 parts 列表（最后统一 join 成 <Asset>_Static 合并网格）；
坐标为 Blender 口径（+X 右、-Y 正面、+Z 上），尺寸单位为米；所有细节都带倒角与连接件，
沿用 common.std() 的统一材质色板。新增点位时优先在这里找能直接用的组件，再写点位独有的轮廓件。

组件目录：
- pad / anchor_plate：下沉混凝土基座、钢柱脚底板与地脚螺栓
- h_column：H 型钢柱 + 柱脚/柱顶钢板 + 加劲肋（车棚、门架、料仓骨架）
- solar_panel：带铝合金边框、电池片与栅线的太阳能板
- flagpole / cloth：钢旗杆 + 双面波纹旗布（可自定义配色）
- beacon_post：独立灯柱 + 笼罩警示灯（返回灯罩中心，便于登记 Anchor_Glow）
- drum / crate / tire / traffic_cone / cooler / jerry_can：现场杂项陈列件
"""
import math
import bmesh
import common as C


# ---------- 基础与结构 ----------
def pad(parts, size=3.5, top=0.25, sub='ConcreteDark', cap='Concrete'):
    """带下沉裙边的倒角混凝土基座：顶面在 z=top，裙边沉到 -0.47，适应沙丘起伏。"""
    parts.append(C.box('pad_sub', (size - 0.16, size - 0.16, 0.62), (0, 0, top - 0.41), material=sub, bevel=0.05, seg=2))
    parts.append(C.box('pad_top', (size, size, 0.10), (0, 0, top - 0.05), material=cap, bevel=0.032, seg=2))
    for gy in (-0.55, 0.55):
        parts.append(C.box('pad_joint', (size - 0.2, 0.022, 0.008), (0, gy, top + 0.003), material=sub, bevel=0.002, seg=1))


def anchor_plate(parts, x, y, z, plate=0.34, bolt_r=0.02, bolt_h=0.04, material='SteelDark'):
    """钢柱底钢板 + 四颗地脚螺栓；z 为混凝土/地面顶面高度。"""
    parts.append(C.box('base_plate', (plate, plate, 0.035), (x, y, z + 0.0175), material=material, bevel=0.01, seg=1))
    off = plate * 0.34
    for dx in (-off, off):
        for dy in (-off, off):
            parts.append(C.bolt('anchor_bolt', (x + dx, y + dy, z + 0.0175 + bolt_h * 0.5 - 0.004),
                                r=bolt_r, h=bolt_h, material='Steel'))


def h_column(parts, x, y, base_z=0.20, top_z=3.06, depth=0.17, flange_t=0.026, web_depth=0.12,
             plate=0.36, anchor_r=0.022):
    """H 型钢柱：两片翼缘 + 腹板，柱脚钢板/地脚螺栓、柱脚加劲肋与柱顶钢板。
    翼缘板在 X 方向前后张开（强轴位于刚架平面 XZ 内），与车棚门式刚架受力一致。"""
    h = top_z - base_z
    cz = base_z + h / 2
    fx = depth / 2 - flange_t / 2
    for sx in (-fx, fx):
        parts.append(C.box('col_flange', (flange_t, depth, h), (x + sx, y, cz), material='SteelDark', bevel=0.008, seg=1))
    parts.append(C.box('col_web', (web_depth, 0.026, h), (x, y, cz), material='SteelDark', bevel=0.006, seg=1))
    anchor_plate(parts, x, y, base_z, plate=plate, bolt_r=anchor_r, bolt_h=0.045, material='Iron')
    for sx in (-1, 1):
        parts.append(C.box('col_gusset', (0.03, 0.14, 0.18), (x + sx * 0.13, y, base_z + 0.11),
                           material='SteelDark', bevel=0.006, seg=1))
    parts.append(C.box('col_cap', (0.24, 0.22, 0.03), (x, y, top_z + 0.015), material='Iron', bevel=0.008, seg=1))


# ---------- 旗帜与光伏 ----------
def cloth(name, x0, x1, z0, z1, material, nx=8, nz=2, wave=0.05, thick=0.003):
    """双面旗布（细分网格 + 柔和起伏），本地坐标：旗面在 XZ 平面、从旗杆向 +X 展开。"""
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


def flagpole(parts, x, y, ground=0.25, height=3.25, color_a='ClothOrange', color_b='ClothCream', side=1, yaw=-0.25):
    """钢旗杆 + 混凝土护墩 + 黄铜顶珠 + 双色双面旗布。"""
    parts.append(C.cyl('flag_base', 0.16, 0.12, loc=(x, y, ground + 0.06), segs=14, material='ConcreteDark', bevel=0.02))
    parts.append(C.cyl('flag_pole', 0.036, height, loc=(x, y, ground + height / 2), r2=0.024, segs=12, material='Steel', bevel=0.004))
    parts.append(C.lathe('flag_finial', [(0.0, 0.0), (0.028, 0.014), (0.042, 0.05), (0.024, 0.086), (0.0, 0.104)],
                         segs=12, loc=(x, y, ground + height), material='Brass'))
    fz = ground + height - 0.30
    flag = cloth('flag_cloth', 0.0, 0.66 * side, -0.19, 0.19, color_a, nx=7, nz=2, wave=0.055)
    stripe = cloth('flag_stripe', 0.22 * side, 0.33 * side, -0.195, 0.195, color_b, nx=2, nz=2, wave=0.055, thick=0.005)
    ob = C.join([flag, stripe], 'flag')
    m = C.Matrix.Translation((x, y, fz)) @ C.Matrix.Rotation(yaw, 4, 'Z')
    C.apply_matrix(ob, m)
    parts.append(ob)


def solar_panel(parts, loc, rot, w=0.96, h=0.62, name='sp', frame='Steel', cell='Solar'):
    """带边框、电池片与银栅线的太阳能板；loc/rot 为整板中心位姿。"""
    pw, ph = w, h
    panel_parts = [
        C.box(f'{name}_frame', (pw, 0.045, ph), (0, 0, 0), material=frame, bevel=0.012, seg=2),
        C.box(f'{name}_cells', (pw * 0.92, 0.018, ph * 0.87), (0, -0.028, 0), material=cell, bevel=0.004, seg=1),
    ]
    for gx in (-pw * 0.156, 0.0, pw * 0.156):
        panel_parts.append(C.box(f'{name}_grid', (0.009, 0.008, ph * 0.87), (gx, -0.040, 0), material='Steel', bevel=0.001, seg=1))
    for gz in (-ph * 0.21, ph * 0.21):
        panel_parts.append(C.box(f'{name}_grid', (pw * 0.92, 0.008, 0.009), (0, -0.040, gz), material='Steel', bevel=0.001, seg=1))
    panel = C.join(panel_parts, f'{name}_panel')
    m = C.Matrix.Translation(loc) @ C.Euler(rot, 'XYZ').to_matrix().to_4x4()
    C.apply_matrix(panel, m)
    parts.append(panel)
    return panel


# ---------- 灯具与现场杂项 ----------
def beacon_post(parts, x, y, ground=0.0, post_h=1.72, material='LampGlow', scale=1.12, post_mat='SteelDark',
                lamp_z=None):
    """独立钢灯柱 + 笼罩警示灯；返回灯罩中心坐标（用于登记 Anchor_Glow）。"""
    parts.append(C.cyl('beacon_post', 0.055, post_h, loc=(x, y, ground + post_h / 2), segs=14, material=post_mat, bevel=0.008))
    parts.append(C.cyl('beacon_post_base', 0.13, 0.08, loc=(x, y, ground + 0.04), segs=16, material='Iron', bevel=0.012))
    lz = ground + post_h if lamp_z is None else lamp_z
    _, metal, _ = C.lamp_fixture('site_lamp', (x, y, lz), kind='beacon', material=material, scale=scale)
    parts.extend(metal)
    return (x, y, lz + 0.28 * scale)


def drum(parts, x, y, ground=0.0, mat='Blue', r=0.28, h=0.86):
    """油桶：桶身 + 两道箍 + 桶盖。"""
    parts.append(C.cyl('drum', r, h, loc=(x, y, ground + h / 2), segs=20, material=mat, bevel=0.02))
    for dz in (0.34 * h, 0.72 * h):
        parts.append(C.torus('drum_rib', r + 0.006, 0.017, loc=(x, y, ground + dz), material=mat, seg_major=20, seg_minor=6))
    parts.append(C.cyl('drum_bung', 0.045, 0.05, loc=(x - r * 0.45, y, ground + h + 0.018), segs=10, material='SteelDark', bevel=0.008))
    parts.append(C.cyl('drum_bung2', 0.028, 0.045, loc=(x + r * 0.42, y, ground + h + 0.014), segs=8, material='Brass', bevel=0.006))


def crate(parts, x, y, ground=0.0, size=0.56, rot_z=0.0, height=None, mat='Timber', band='TimberDark'):
    """木条箱 + 打包带。"""
    hh = height if height else size * 0.78
    parts.append(C.box('crate', (size, size, hh), (x, y, ground + hh / 2), rot=(0, 0, rot_z), material=mat, bevel=0.02, seg=2))
    parts.append(C.box('crate_band', (size + 0.03, 0.06, 0.055), (x, y, ground + hh * 0.5), rot=(0, 0, rot_z), material=band, bevel=0.01, seg=1))


def tire(parts, x, y, ground=0.0, major=0.34, minor=0.135, yaw=0.35, lean=0.14, mat='Rubber'):
    """斜靠旧轮胎：外胎 + 钢圈。"""
    cz = ground + major + minor * 0.92
    rot = (math.pi / 2 - lean, 0, yaw)
    parts.append(C.torus('old_tire', major, minor, loc=(x, y, cz), rot=rot, material=mat))
    parts.append(C.cyl('tire_rim', major * 0.60, 0.09, loc=(x, y, cz), rot=rot, segs=16, material='SteelDark', bevel=0.012))


def traffic_cone(parts, x, y, ground=0.0, rot_z=0.0):
    """路锥：方底座 + 橙锥体 + 白反光带。"""
    parts.append(C.box('cone_base', (0.34, 0.34, 0.035), (x, y, ground + 0.02), rot=(0, 0, rot_z), material='Orange', bevel=0.012, seg=1))
    parts.append(C.cyl('cone', 0.14, 0.52, loc=(x, y, ground + 0.28), r2=0.035, segs=14, material='Orange', bevel=0.008))
    parts.append(C.cyl('cone_band', 0.092, 0.09, loc=(x, y, ground + 0.35), r2=0.072, segs=14, material='White', bevel=0.004))


def cooler(parts, x, y, ground=0.0, rot_z=0.0):
    """便携保温箱：蓝箱体 + 白盖 + 卡扣。"""
    parts.append(C.box('cooler_body', (0.66, 0.42, 0.32), (x, y, ground + 0.16), rot=(0, 0, rot_z), material='Blue', bevel=0.03, seg=2))
    parts.append(C.box('cooler_lid', (0.68, 0.44, 0.07), (x, y, ground + 0.35), rot=(0, 0, rot_z), material='White', bevel=0.02, seg=1))
    parts.append(C.box('cooler_latch', (0.10, 0.04, 0.07), (x - 0.02, y - 0.21, ground + 0.30), rot=(0, 0, rot_z), material='SteelDark', bevel=0.008, seg=1))


def jerry_can(parts, x, y, ground=0.0, rot_z=0.0, mat='Orange'):
    """军用油桶：压筋桶身 + 提手 + 加油盖。"""
    parts.append(C.box('jerry_can', (0.34, 0.17, 0.42), (x, y, ground + 0.21), rot=(0, 0, rot_z), material=mat, bevel=0.025, seg=2))
    for dz in (0.14, 0.28):
        parts.append(C.box('jerry_rib', (0.24, 0.19, 0.03), (x, y, ground + dz), rot=(0, 0, rot_z), material=mat, bevel=0.006, seg=1))
    parts.append(C.cyl('jerry_cap', 0.035, 0.07, loc=(x + 0.11, y, ground + 0.44), segs=10, material='Black', bevel=0.008))
    parts.append(C.box('jerry_handle', (0.20, 0.05, 0.03), (x - 0.03, y, ground + 0.44), material=mat, bevel=0.008, seg=1))


# ---------- 自然物、护栏与灯串 ----------
def boulder(parts, x, y, z=0.0, sx=1.0, sy=0.8, sz=1.0, seed=1, material='Rock', name='boulder'):
    """低模风化岩块：细分二十面体 + 确定性顶点扰动，底部压平并略埋入地面。"""
    import random
    rnd = random.Random(seed)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
    for v in bm.verts:
        n = 0.80 + rnd.random() * 0.40
        nx = v.co.x * sx * n + rnd.uniform(-0.06, 0.06) * sx
        ny = v.co.y * sy * n + rnd.uniform(-0.06, 0.06) * sy
        nz = v.co.z * sz * n + rnd.uniform(-0.05, 0.05) * sz
        if nz < -0.22 * sz:
            nz = -0.22 * sz + (nz + 0.22 * sz) * 0.2
        v.co = (nx, ny, nz)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    C._xform(bm, (x, y, z), (0, 0, 0))
    parts.append(C._mesh_obj(name, bm, material, uv_tile=1.3, shade_angle=50))


def rail_guard(parts, x0, x1, y, ground=0.25, post_h=0.72, rail_z=0.68, posts=None,
               post_mat='TimberDark', rail_mat='Steel'):
    """公路式波形梁护栏：木/钢立柱 + 上下波形梁 + 反光片。沿 X 方向从 x0 到 x1。"""
    if posts is None:
        n = max(2, int(round(abs(x1 - x0) / 1.05)) + 1)
        posts = [x0 + (x1 - x0) * i / (n - 1) for i in range(n)]
    for px in posts:
        parts.append(C.box('rail_post', (0.14, 0.16, post_h), (px, y, ground + post_h / 2), material=post_mat, bevel=0.018, seg=2))
        parts.append(C.box('rail_post_cap', (0.18, 0.20, 0.03), (px, y, ground + post_h + 0.015), material='SteelDark', bevel=0.008, seg=1))
    span = abs(x1 - x0) + 0.24
    cx = (x0 + x1) / 2
    for dz in (-0.115, 0.115):
        parts.append(C.box('rail_beam', (span, 0.055, 0.13), (cx, y - 0.10, rail_z + dz), material=rail_mat, bevel=0.012, seg=1))
    parts.append(C.box('rail_rib', (span, 0.035, 0.07), (cx, y - 0.135, rail_z), material=rail_mat, bevel=0.008, seg=1))
    for ex in (min(x0, x1) - 0.11, max(x0, x1) + 0.11):
        parts.append(C.box('rail_end', (0.05, 0.09, 0.30), (ex, y - 0.10, rail_z), material='Iron', bevel=0.008, seg=1))
    for px in posts:
        parts.append(C.bolt('rail_bolt', (px, y - 0.145, rail_z), r=0.02, h=0.035, rot=(math.pi / 2, 0, 0), material='Steel'))
        parts.append(C.box('rail_reflector', (0.11, 0.02, 0.09), (px, y - 0.158, rail_z + 0.02), material='Yellow', bevel=0.005, seg=1))


def bulb_string(parts, p0, p1, count=8, sag=0.25, material='LampSegA', wire_mat='Rubber', r=0.042, wire_r=0.012):
    """悬垂灯串：下垂电线 + 等距小灯泡（指定灯段材质）。"""
    segs = 14
    pts = []
    for i in range(segs + 1):
        t = i / segs
        pts.append((p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t,
                    p0[2] + (p1[2] - p0[2]) * t - math.sin(t * math.pi) * sag))
    parts.append(C.cable('bulb_wire', pts, wire_r, wire_mat))
    for i in range(1, count + 1):
        t = i / (count + 1)
        x = p0[0] + (p1[0] - p0[0]) * t
        y = p0[1] + (p1[1] - p0[1]) * t
        z = p0[2] + (p1[2] - p0[2]) * t - math.sin(t * math.pi) * sag
        parts.append(C.cyl('bulb_socket', r * 0.42, r * 0.5, loc=(x, y, z - 0.02), segs=8, material='SteelDark'))
        parts.append(C.lathe('bulb', [(0.0, -r * 1.35), (r * 0.62, -r * 1.2), (r * 0.96, -r * 0.55),
                                      (r * 0.96, 0.0), (r * 0.55, r * 0.5), (0.0, r * 0.72)],
                             segs=10, loc=(x, y, z - 0.055), material=material))


def marker_stake(parts, x, y, ground=0.0, h=0.62, material='SteelDark', band='Orange'):
    """矮木桩/钢桩 + 橙色反光箍（路肩、沟岸、标记线）。"""
    parts.append(C.box('stake', (0.07, 0.07, h), (x, y, ground + h / 2), material=material, bevel=0.012, seg=1))
    parts.append(C.box('stake_band', (0.076, 0.076, 0.11), (x, y, ground + h - 0.11), material=band, bevel=0.008, seg=1))
    parts.append(C.box('stake_cap', (0.085, 0.085, 0.025), (x, y, ground + h + 0.012), material='Cream', bevel=0.006, seg=1))
