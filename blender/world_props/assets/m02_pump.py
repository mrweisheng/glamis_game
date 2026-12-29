"""M02 菲勒坑泵站：撬装离心泵机组 + 手轮阀门 + 大压力表 + 反光板。

本地坐标：+X 向右、-Y 为正面（操作面，阀轮与压力表朝此面）、+Z 向上，原点在混凝土基座中心地面。
交互节点：Wheel（阀轮，绕本地 Z 轴自转）、GaugeNeedle（表针，绕本地 Z 轴转动）、
Reflector（反光板，绕本地 Y 轴翻转）；材质节点：GaugeFace（表盘贴图）、ReflectorFace（反光贴图）、
LampGlow（状态灯罩）。
"""
import math
from mathutils import Vector, Matrix
import common as C

NAME = 'm02_pump'
PAD_TOP = 0.25


def flange(parts, name, center, direction, radius=0.19, hole=0.13, material='SteelDark'):
    """带螺栓的管路法兰盘：圆盘平面垂直于 direction。"""
    v = Vector(direction).normalized()
    q = v.to_track_quat('Z', 'Y')
    rot = q.to_euler()
    m = Matrix.Translation(center) @ q.to_matrix().to_4x4()
    parts.append(C.cyl(name + '_plate', radius, 0.052, loc=center, rot=rot, segs=20, material=material, bevel=0.01))
    for i in range(8):
        a = math.tau * i / 8 + 0.2
        p = m @ Vector((math.cos(a) * radius * 0.80, math.sin(a) * radius * 0.80, 0.042))
        parts.append(C.cyl(name + '_bolt', 0.017, 0.032, loc=p, rot=rot, segs=6, material='Steel', bevel=0.004))
    # 中央凸台
    parts.append(C.cyl(name + '_boss', hole, 0.075, loc=center, rot=rot, segs=18, material=material, bevel=0.01))


def build(preview=True):
    C.std('Steel', 'SteelDark', 'Iron', 'Rust', 'RustDark', 'Cream', 'Orange', 'Yellow', 'Red',
          'Blue', 'Concrete', 'ConcreteDark', 'Rubber', 'Brass', 'Copper', 'Ceramic', 'Stencil',
          'White', 'Black', 'Timber', 'TimberDark', 'GlassDark', 'GaugeFace', 'ReflectorFace',
          'LampGlow')

    static = []

    # ---------- 混凝土基础：下沉基座 + 倒角台面 + 撬装槽钢底架 ----------
    static.append(C.box('pad_sub', (4.7, 3.5, 0.60), (0, 0, -0.05), material='ConcreteDark', bevel=0.06, seg=2))
    static.append(C.box('pad_top', (4.84, 3.64, 0.14), (0, 0, PAD_TOP - 0.07), material='Concrete', bevel=0.035, seg=2))
    # 纵向槽钢撬座（前后两根）与横向连接梁
    for sy in (-1.02, 1.02):
        static.append(C.box('skid_rail', (4.0, 0.16, 0.18), (0, sy, 0.34), material='SteelDark', bevel=0.014, seg=2))
        for ex in (-1.82, 1.82):
            static.append(C.box('skid_end', (0.12, 0.22, 0.10), (ex, sy, 0.34), material='Iron', bevel=0.01, seg=1))
            static.append(C.bolt('skid_bolt', (ex - 0.14, sy, 0.445), r=0.02, h=0.035, material='Steel'))
    for sx in (-1.65, -0.55, 0.55, 1.65):
        static.append(C.box('skid_cross', (0.14, 2.2, 0.14), (sx, 0, 0.33), material='SteelDark', bevel=0.012, seg=1))
    # 泵与电机共用钢底座（二次灌浆垫层）
    static.append(C.box('bed', (3.15, 1.06, 0.12), (-0.35, 0, 0.47), material='SteelDark', bevel=0.014, seg=2))
    static.append(C.box('grout', (2.9, 0.9, 0.035), (-0.35, 0, 0.41), material='ConcreteDark', bevel=0.008, seg=1))
    # 前缘警示板与站名牌
    static.extend(C.hazard_stripes('skid_hazard', 1.35, 0.20, (-1.45, -1.115, 0.34), count=5,
                                   base='Yellow', stripe='Black', thickness=0.014, tilt=0.62))
    static.append(C.box('name_plate', (1.55, 0.018, 0.17), (0.28, -1.118, 0.34), material='SteelDark', bevel=0.006, seg=1))
    static.append(C.text('sign_pump', "FILLER'S PUMP · 02", size=0.095, loc=(0.28, -1.135, 0.34),
                         extrude=0.008, material='Stencil', cjk=False))

    # ---------- 进、出口混凝土镇墩 ----------
    for (bx, by) in ((-2.28, -0.44), (2.28, -0.42)):
        static.append(C.box('pipe_block', (0.62, 0.62, 0.34), (bx, by, 0.17), material='Concrete', bevel=0.035, seg=2))
        static.append(C.cyl('pipe_block_sleeve', 0.17, 0.10, loc=(bx, by, 0.36), segs=16, material='ConcreteDark', bevel=0.02))

    # ---------- 主泵：蜗壳、吸入法兰、轴承座、底座 ----------
    # 泵脚与铸铁支座
    static.append(C.box('pump_ped', (1.08, 0.88, 0.20), (0.8, 0, 0.60), material='Iron', bevel=0.03, seg=2))
    for fx in (0.5, 1.1):
        static.append(C.box('pump_foot', (0.22, 1.0, 0.10), (fx, 0, 0.53), material='Iron', bevel=0.015, seg=1))
        static.append(C.bolt('pump_anchor', (fx, -0.42, 0.61), r=0.022, h=0.05, material='Steel'))
        static.append(C.bolt('pump_anchor', (fx, 0.42, 0.61), r=0.022, h=0.05, material='Steel'))
    # 蜗壳主体（沿 Y 轴，朝正面开口）
    static.append(C.cyl('volute', 0.62, 0.52, loc=(0.8, 0.06, 1.24), rot=(math.pi / 2, 0, 0), segs=32,
                        material='Iron', bevel=0.03))
    # 蜗壳外圈加强筋（两道环）
    for gy in (-0.16, 0.28):
        static.append(C.torus('volute_rib', 0.60, 0.035, loc=(0.8, gy, 1.24), rot=(math.pi / 2, 0, 0),
                              material='Iron', seg_major=32, seg_minor=8))
    # 正面吸入法兰（大法兰 + 螺栓圈）与吸入口
    static.append(C.torus('suction_flange', 0.36, 0.055, loc=(0.8, -0.24, 1.24), rot=(math.pi / 2, 0, 0),
                          material='SteelDark', seg_major=28, seg_minor=10))
    static.append(C.cyl('suction_neck', 0.33, 0.16, loc=(0.8, -0.30, 1.24), rot=(math.pi / 2, 0, 0), segs=28,
                        material='Iron', bevel=0.025))
    static.append(C.cyl('suction_bore', 0.25, 0.05, loc=(0.8, -0.385, 1.24), rot=(math.pi / 2, 0, 0), segs=24,
                        material='Black'))
    for i in range(10):
        a = math.tau * i / 10
        static.append(C.cyl('suction_bolt', 0.022, 0.05,
                            loc=(0.8 + math.cos(a) * 0.315, -0.275, 1.24 + math.sin(a) * 0.315),
                            rot=(math.pi / 2, 0, 0), segs=6, material='Steel', bevel=0.005))
    # 蜗舌/排出接管（顶部）
    static.append(C.box('volute_neck', (0.34, 0.40, 0.36), (0.8, 0.06, 1.80), material='Iron', bevel=0.06, seg=2))
    # 轴承座与端盖
    static.append(C.box('bearing_house', (0.50, 0.46, 0.46), (0.20, 0, 1.16), material='Iron', bevel=0.04, seg=2))
    static.append(C.cyl('bearing_cap', 0.20, 0.10, loc=(0.02, 0, 1.16), rot=(0, math.pi / 2, 0), segs=20,
                        material='Iron', bevel=0.02))
    for i in range(6):
        a = math.tau * i / 6
        static.append(C.bolt('bearing_bolt', (-0.04, math.cos(a) * 0.15, 1.16 + math.sin(a) * 0.15),
                             r=0.015, h=0.03, rot=(0, -math.pi / 2, 0), material='Steel'))
    static.append(C.cyl('shaft', 0.055, 0.42, loc=(-0.06, 0, 1.16), rot=(0, math.pi / 2, 0), segs=14,
                        material='Steel', bevel=0.006))
    # 联轴器护罩：半弧笼条 + 三道箍
    for i in range(11):
        a = -0.35 + i / 10 * (math.pi + 0.70)
        cy, cz = math.cos(a) * 0.245, math.sin(a) * 0.245
        static.append(C.cyl('guard_bar', 0.011, 0.36, loc=(-0.28, cy, 1.16 + cz), rot=(0, math.pi / 2, 0),
                            segs=6, material='Orange', uv_tile=0.4))
    for gx in (-0.44, -0.28, -0.12):
        static.append(C.torus('guard_hoop', 0.245, 0.014, loc=(gx, 0, 1.16), rot=(0, math.pi / 2, 0),
                              material='Orange', seg_major=20, seg_minor=6))
    static.append(C.box('guard_bracket', (0.5, 0.52, 0.03), (-0.28, 0, 0.86), material='SteelDark', bevel=0.008, seg=1))

    # ---------- 电机：散热翅片、端盖、风罩、接线盒 ----------
    motor_x, motor_z = -1.02, 1.06
    static.append(C.cyl('motor_body', 0.33, 1.02, loc=(motor_x, 0, motor_z), rot=(0, math.pi / 2, 0), segs=28,
                        material='Blue', bevel=0.025))
    for i in range(13):
        fx = motor_x - 0.40 + i * 0.066
        static.append(C.cyl('motor_fin', 0.375, 0.022, loc=(fx, 0, motor_z), rot=(0, math.pi / 2, 0), segs=28,
                            material='Blue', bevel=0.008))
    # 前后端盖
    static.append(C.cyl('motor_end_r', 0.35, 0.11, loc=(motor_x + 0.54, 0, motor_z), rot=(0, math.pi / 2, 0), segs=28,
                        material='SteelDark', bevel=0.03))
    static.append(C.cyl('motor_end_l', 0.35, 0.10, loc=(motor_x - 0.53, 0, motor_z), rot=(0, math.pi / 2, 0), segs=28,
                        material='SteelDark', bevel=0.03))
    for i in range(8):
        a = math.tau * i / 8
        static.append(C.bolt('motor_bolt_r', (motor_x + 0.60, math.cos(a) * 0.27, motor_z + math.sin(a) * 0.27),
                             r=0.018, h=0.035, rot=(0, math.pi / 2, 0), material='Steel'))
    # 风扇罩（左端）
    cowl = C.lathe('motor_cowl', [(0.0, 0.0), (0.26, 0.0), (0.36, 0.06), (0.365, 0.20), (0.34, 0.26),
                                  (0.20, 0.285), (0.0, 0.29)],
                   segs=28, loc=(motor_x - 0.58, 0, motor_z), rot=(0, math.pi / 2, 0), material='SteelDark')
    static.append(cowl)
    # 接线盒、吊环、铭牌
    static.append(C.box('term_box', (0.34, 0.30, 0.20), (motor_x, 0, motor_z + 0.42), material='SteelDark', bevel=0.02, seg=2))
    static.append(C.box('term_lid', (0.37, 0.33, 0.03), (motor_x, 0, motor_z + 0.535), material='SteelDark', bevel=0.012, seg=1))
    for tx in (-0.13, 0.13):
        for ty in (-0.12, 0.12):
            static.append(C.bolt('term_bolt', (motor_x + tx, ty, motor_z + 0.55), r=0.013, h=0.025, material='Steel'))
    static.append(C.torus('lift_eye', 0.055, 0.016, loc=(motor_x + 0.1, 0, motor_z + 0.40), rot=(math.pi / 2, 0, 0),
                          material='Steel', seg_major=14, seg_minor=6))
    static.append(C.box('motor_plate', (0.22, 0.012, 0.13), (motor_x + 0.15, -0.345, motor_z + 0.06),
                        material='Brass', bevel=0.004, seg=1))
    # 电机底脚
    for fx in (motor_x - 0.30, motor_x + 0.30):
        static.append(C.box('motor_foot', (0.16, 0.86, 0.16), (fx, 0, 0.62), material='SteelDark', bevel=0.012, seg=1))
        static.append(C.bolt('motor_anchor', (fx, -0.36, 0.72), r=0.02, h=0.045, material='Steel'))
        static.append(C.bolt('motor_anchor', (fx, 0.36, 0.72), r=0.02, h=0.045, material='Steel'))
    # 电机接地铜排与进线软管
    static.append(C.pipe('motor_feed', [(motor_x - 0.13, 0.12, motor_z + 0.58), (motor_x - 0.20, 0.16, motor_z + 0.72),
                                        (motor_x - 0.42, 0.34, 0.86), (motor_x - 0.52, 0.42, 0.52)], 0.022, 'Rubber'))

    # ---------- 进水管：泵前法兰 -> 弯头 -> 左前镇墩 ----------
    static.append(C.pipe('intake_pipe', [
        (0.8, -0.36, 1.24), (0.8, -0.62, 1.24), (0.68, -0.78, 1.16), (0.38, -0.84, 1.02),
        (-0.10, -0.82, 0.90), (-0.72, -0.74, 0.82), (-1.42, -0.62, 0.74), (-1.92, -0.52, 0.58),
        (-2.22, -0.46, 0.36), (-2.32, -0.44, 0.12)], 0.125, 'RustDark', resolution=16))
    flange(static, 'intake_flange_a', (-0.10, -0.82, 0.90), (1, 0.1, 0.12), radius=0.20, hole=0.125)
    flange(static, 'intake_flange_b', (-1.42, -0.62, 0.74), (1, 0.12, 0.09), radius=0.20, hole=0.125)
    # 管墩（支撑进水管）
    static.append(C.box('pipe_support_a', (0.24, 0.42, 0.44), (-0.72, -0.74, 0.43), material='ConcreteDark', bevel=0.02, seg=1))
    static.append(C.box('pipe_support_b', (0.24, 0.40, 0.30), (-1.42, -0.62, 0.40), material='ConcreteDark', bevel=0.02, seg=1))

    # ---------- 出水立管、闸阀阀体与右侧排出管 ----------
    static.append(C.pipe('riser_pipe', [(0.8, 0.06, 1.92), (0.8, 0.06, 2.30), (0.86, 0.06, 2.46),
                                         (1.10, 0.04, 2.54), (1.48, -0.02, 2.46), (1.78, -0.12, 2.18),
                                         (2.02, -0.26, 1.72), (2.22, -0.38, 1.10), (2.32, -0.42, 0.52),
                                         (2.30, -0.42, 0.16), (2.16, -0.40, 0.08)], 0.13, 'SteelDark', resolution=18))
    flange(static, 'discharge_flange_a', (1.52, -0.03, 2.45), (0.72, -0.22, -0.55), radius=0.21, hole=0.13)
    flange(static, 'discharge_flange_b', (2.30, -0.42, 0.56), (0.04, 0.02, -1), radius=0.21, hole=0.13)
    # 管卡与支架
    static.append(C.box('riser_clamp', (0.36, 0.30, 0.06), (0.8, 0.06, 2.62), material='SteelDark', bevel=0.012, seg=1))
    static.append(C.box('riser_frame', (0.06, 0.06, 1.12), (0.98, 0.20, 2.04), material='SteelDark', bevel=0.012, seg=1))
    static.append(C.box('riser_frame_b', (0.06, 0.06, 1.04), (0.62, 0.20, 2.08), material='SteelDark', bevel=0.012, seg=1))
    static.append(C.box('riser_base', (0.46, 0.34, 0.05), (0.8, 0.20, 1.46), material='SteelDark', bevel=0.01, seg=1))
    # 闸阀：阀体 + 阀盖 + 阀杆 + 填料压盖（手轮位于正面 -Y，中心在 (0.8, -0.62, 1.90)）
    static.append(C.box('valve_body', (0.40, 0.34, 0.40), (0.8, -0.02, 1.90), material='Iron', bevel=0.05, seg=2))
    static.append(C.box('valve_top', (0.30, 0.26, 0.10), (0.8, -0.02, 2.13), material='Iron', bevel=0.02, seg=1))
    for vz in (2.14, 2.18):
        static.append(C.cyl('valve_stud', 0.018, 0.12, loc=(0.8 - 0.10, -0.10, vz), segs=6, material='Steel'))
        static.append(C.cyl('valve_stud', 0.018, 0.12, loc=(0.8 + 0.10, -0.10, vz), segs=6, material='Steel'))
    static.append(C.cyl('valve_bonnet', 0.115, 0.20, loc=(0.8, -0.24, 1.90), rot=(math.pi / 2, 0, 0), segs=18,
                        material='Iron', bevel=0.025))
    static.append(C.cyl('valve_packing', 0.075, 0.08, loc=(0.8, -0.36, 1.90), rot=(math.pi / 2, 0, 0), segs=6,
                        material='Brass', bevel=0.012))
    static.append(C.cyl('valve_stem', 0.032, 0.30, loc=(0.8, -0.49, 1.90), rot=(math.pi / 2, 0, 0), segs=12,
                        material='Steel', bevel=0.005))
    # 阀体加强筋与流向铸字块
    static.append(C.box('valve_rib', (0.44, 0.06, 0.06), (0.8, -0.19, 1.90), material='Iron', bevel=0.012, seg=1))
    static.append(C.text('valve_dir', '→', size=0.14, loc=(0.8, -0.135, 2.02), extrude=0.008, material='Yellow', cjk=True))

    # 手轮节点：轮面在 XZ 平面、朝正面（-Y），绕本地 Z 轴（Three.js 本地 Z）自转
    wheel_parts = [
        C.torus('wp_rim', 0.40, 0.045, rot=(math.pi / 2, 0, 0), material='SteelDark', seg_major=30, seg_minor=10),
        # 白色辐条（方截面，比圆管更接近铸造手轮）
        C.box('wp_spoke_sq', (0.036, 0.036, 0.34), (0, 0, 0.19), material='Cream', bevel=0.008, seg=1),
        C.cyl('wp_hub', 0.085, 0.13, rot=(math.pi / 2, 0, 0), segs=18, material='SteelDark', bevel=0.015),
        C.cyl('wp_cap', 0.05, 0.05, loc=(0, -0.07, 0), rot=(math.pi / 2, 0, 0), segs=14, material='Brass', bevel=0.01),
        # 偏心摇把
        C.cyl('wp_handle', 0.03, 0.18, loc=(0.36, -0.10, 0.10), rot=(math.pi / 2, 0, 0), segs=12,
              material='SteelDark', bevel=0.008),
        C.box('wp_crank', (0.05, 0.05, 0.12), (0.37, -0.05, 0.06), rot=(0, 0.5, 0), material='SteelDark', bevel=0.01, seg=1),
    ]
    for i in range(1, 5):
        a = math.tau * i / 5
        wheel_parts.append(C.box('wp_spoke_sq', (0.036, 0.036, 0.34),
                                 (math.cos(a) * 0.19, 0, math.sin(a) * 0.19), rot=(0, -a + math.pi / 2, 0),
                                 material='Cream', bevel=0.008, seg=1))
    C.make_node('Wheel', wheel_parts, loc=(0.8, -0.62, 1.90))

    # ---------- 大压力表：铸铁表壳 + 黄铜表圈 + 独立表针 + 表管立柱 ----------
    GX, GY, GZ = -0.15, -0.44, 2.12
    # 表管立柱与底座法兰
    static.append(C.cyl('gauge_post', 0.055, 1.62, loc=(GX, GY, PAD_TOP + 0.81), segs=16, material='SteelDark', bevel=0.008))
    static.append(C.cyl('gauge_post_base', 0.13, 0.05, loc=(GX, GY, PAD_TOP + 0.025), segs=16, material='Iron', bevel=0.012))
    for i in range(4):
        a = math.tau * i / 4 + 0.4
        static.append(C.bolt('gauge_base_bolt', (GX + math.cos(a) * 0.10, GY + math.sin(a) * 0.10, PAD_TOP + 0.055),
                             r=0.016, h=0.03, material='Steel'))
    static.append(C.cyl('gauge_socket', 0.085, 0.28, loc=(GX, GY, 1.88), segs=16, material='Brass', bevel=0.015))
    # 表壳（后盖 + 筒体 + 表圈）
    static.append(C.lathe('gauge_back', [(0.0, 0.0), (0.15, 0.0), (0.26, 0.025), (0.32, 0.07), (0.33, 0.10)],
                          segs=28, loc=(GX, -0.34, GZ), rot=(math.pi / 2, 0, 0), material='Iron'))
    static.append(C.cyl('gauge_body', 0.325, 0.10, loc=(GX, -0.39, GZ), rot=(math.pi / 2, 0, 0), segs=28,
                        material='Iron', bevel=0.012))
    static.append(C.torus('gauge_bezel', 0.305, 0.038, loc=(GX, -0.462, GZ), rot=(math.pi / 2, 0, 0),
                          material='Brass', seg_major=30, seg_minor=10))
    gauge_plate = C.cyl('gauge_face_plate', 0.28, 0.014, loc=(GX, -0.450, GZ), rot=(math.pi / 2, 0, 0),
                        segs=30, material='GaugeFace')
    C.uv_planar_y(gauge_plate, 'GaugeFace')
    static.append(gauge_plate)
    for i in range(6):
        a = math.tau * i / 6 + 0.25
        static.append(C.cyl('gauge_bezel_bolt', 0.014, 0.03,
                            loc=(GX + math.cos(a) * 0.305, -0.494, GZ + math.sin(a) * 0.305),
                            rot=(math.pi / 2, 0, 0), segs=6, material='Steel', bevel=0.003))
    # 表壳与立柱之间的后托架
    static.append(C.box('gauge_yoke', (0.16, 0.22, 0.16), (GX, -0.26, GZ), material='Iron', bevel=0.02, seg=1))
    # 引压细管：立管 -> 表座（带黄铜针阀）
    static.append(C.pipe('impulse_line', [(0.70, -0.08, 1.74), (0.42, -0.30, 1.74), (0.08, -0.42, 1.76),
                                          (-0.13, -0.44, 1.80)], 0.022, 'Copper', resolution=14))
    static.append(C.cyl('needle_valve', 0.032, 0.09, loc=(0.28, -0.37, 1.75), rot=(0.3, 0.5, 0), segs=10,
                        material='Brass', bevel=0.008))
    static.append(C.box('needle_valve_handle', (0.11, 0.02, 0.025), (0.28, -0.39, 1.80), rot=(0, 0.4, 0),
                        material='Red', bevel=0.005, seg=1))

    # 表针节点：本地原点在表心，指向 +Z；绕本地 Z 轴（Three.js 本地 Z）旋转
    needle_parts = [
        C.box('gn_blade', (0.034, 0.016, 0.23), (0, 0, 0.115), material='White', bevel=0.006, seg=1),
        C.box('gn_tip', (0.030, 0.018, 0.075), (0, 0, 0.205), material='Orange', bevel=0.005, seg=1),
        C.box('gn_tail', (0.05, 0.018, 0.075), (0, 0, -0.062), material='Orange', bevel=0.006, seg=1),
        C.cyl('gn_hub', 0.045, 0.045, loc=(0, 0, 0), rot=(math.pi / 2, 0, 0), segs=16, material='Brass', bevel=0.01),
    ]
    C.make_node('GaugeNeedle', needle_parts, loc=(GX, -0.470, GZ))

    # ---------- 反光板：木柱 + 旋转抱箍 + 双面反光板 ----------
    RX, RY = -1.75, 0.72
    static.append(C.cyl('ref_post', 0.065, 2.06, loc=(RX, RY, PAD_TOP + 1.03), r2=0.05, segs=14,
                        material='TimberDark', bevel=0.01))
    static.append(C.cyl('ref_post_base', 0.17, 0.24, loc=(RX, RY, PAD_TOP + 0.12), segs=14, material='ConcreteDark', bevel=0.02))
    static.append(C.cyl('ref_post_cap', 0.075, 0.05, loc=(RX, RY, 2.335), segs=14, material='SteelDark', bevel=0.012))
    # 抱箍（固定在立柱上不随板转动）
    static.append(C.torus('ref_collar', 0.065, 0.022, loc=(RX, RY, 2.20), material='SteelDark', seg_major=16, seg_minor=8))
    # 反光板节点：本地原点在板心，面板初始朝 -Y；绕本地 Y 轴翻转
    OY = -0.17  # 板面相对转轴前移，绕柱心翻转时不穿过木柱
    ref_parts = [
        C.box('rf_top', (1.24, 0.075, 0.06), (0, OY, 0.34), material='SteelDark', bevel=0.012, seg=1),
        C.box('rf_bot', (1.24, 0.075, 0.06), (0, OY, -0.34), material='SteelDark', bevel=0.012, seg=1),
        C.box('rf_l', (0.06, 0.075, 0.62), (-0.59, OY, 0), material='SteelDark', bevel=0.012, seg=1),
        C.box('rf_r', (0.06, 0.075, 0.62), (0.59, OY, 0), material='SteelDark', bevel=0.012, seg=1),
        C.box('rf_front', (1.10, 0.022, 0.60), (0, OY - 0.032, 0), material='ReflectorFace', bevel=0.006, seg=1),
        C.box('rf_back', (1.10, 0.022, 0.60), (0, OY + 0.032, 0), material='Steel', bevel=0.006, seg=1),
        # 悬挂臂与抱箍连接（绕柱旋转）
        C.box('rf_arm', (0.07, 0.07, 0.30), (0, OY * 0.5, 0.58), material='SteelDark', bevel=0.012, seg=1),
        C.box('rf_arm_top', (0.07, abs(OY) + 0.06, 0.07), (0, OY * 0.5, 0.70), material='SteelDark', bevel=0.012, seg=1),
        C.box('rf_arm_plate', (0.24, 0.05, 0.16), (0, OY * 0.5, 0.44), material='Iron', bevel=0.01, seg=1),
        C.torus('rf_arm_clamp', 0.085, 0.024, loc=(0, 0, 0.70), material='SteelDark', seg_major=16, seg_minor=8),
        C.box('rf_lip', (1.18, 0.10, 0.03), (0, OY - 0.02, 0.375), material='SteelDark', bevel=0.008, seg=1),
    ]
    for rx in (-0.52, 0.52):
        for rz in (-0.27, 0.27):
            ref_parts.append(C.bolt('rf_rivet', (rx, OY - 0.075, rz), r=0.016, h=0.03, rot=(math.pi / 2, 0, 0),
                                    material='Steel'))
    ref_node = C.make_node('Reflector', ref_parts, loc=(RX, RY, 1.88))
    C.uv_planar_y(ref_node, 'ReflectorFace')

    # 柱顶状态灯（笼罩琥珀警示灯）
    lens, beacon_metal, beacon_center = C.lamp_fixture('BeaconLens', (RX, RY, 2.36), kind='beacon',
                                                       material='LampGlow', scale=1.08)
    static.extend(beacon_metal)

    # ---------- 小件：撬座旁备件、软管盘、警示锥 ----------
    # 靠柱脚放一只备用滤网盖 / 工具桶
    static.append(C.cyl('parts_bucket', 0.19, 0.36, loc=(1.72, 1.02, PAD_TOP + 0.18), segs=16, material='Blue', bevel=0.012))
    static.append(C.torus('bucket_handle', 0.19, 0.014, loc=(1.72, 1.02, PAD_TOP + 0.34), rot=(math.pi / 2, 0, 0),
                          material='Steel', seg_major=18, seg_minor=6))
    static.append(C.cyl('spare_flange', 0.17, 0.045, loc=(1.32, 1.04, PAD_TOP + 0.025), segs=18, material='RustDark', bevel=0.01))
    # 软管盘（挂在后侧撬座）
    for i in range(3):
        static.append(C.torus('hose_coil', 0.26 - i * 0.02, 0.032, loc=(-0.35, 1.07, 0.62 + i * 0.058),
                              rot=(math.pi / 2, 0, 0), material='Rubber', seg_major=24, seg_minor=8))

    # 合并静态网格
    C.join(static, 'M02_Static')
    C.asset_meta(theme='utility', role='hero', archetype='pump-skid',
                 movable=['Wheel', 'GaugeNeedle', 'Reflector'], budgetTris=52000)
    C.anchor('Beacon', (0, 0, 0))
    C.anchor('Glow_0', (-1.75, 0.72, 2.66))
    C.anchor('Label', (0, 0, 4.5))

    C.export_glb(NAME)
    if preview:
        views = [
            {'file': 'm02_pump_hero.png', 'pos': (4.6, -6.2, 3.0), 'target': (0.0, -0.1, 1.25), 'lens': 40},
            {'file': 'm02_pump_front.png', 'pos': (-0.6, -6.4, 2.2), 'target': (0.0, -0.3, 1.35), 'lens': 42},
            {'file': 'm02_pump_detail.png', 'pos': (1.6, -3.3, 2.25), 'target': (0.15, -0.5, 1.55), 'lens': 50},
            {'file': 'm02_pump_rear.png', 'pos': (-4.4, 5.2, 2.8), 'target': (-0.4, 0.2, 1.3), 'lens': 42},
        ]
        C.render_views(NAME, views, sun_az=28, sun_el=40)
