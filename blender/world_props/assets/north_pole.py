"""M03 北杆：11 米钢制配电杆 + 户外高压配电柜。

本地坐标：+X 向右、-Y 为正面、+Z 向上，原点在杆脚地面中心（与 propAnchor 对齐）。
杆体含不对称横担、陶瓷绝缘子、三盏挑臂照明灯、爬梯、反光带与编号牌；
配电柜在杆的右后方 (1.45, +0.65)，偏航 -0.6 弧度，正面朝向前方停车带。
交互节点（配电柜子节点）：Wheel（手轮）、Lever（合闸手柄）、Indicator（分合指示牌）；
共用材质：LampGlow（杆顶三盏灯灯罩，通电后发光变色）。
"""
import math
from mathutils import Vector, Matrix
import common as C

NAME = 'north_pole'


def insulator(parts, name, x, y, z, material='Ceramic', scale=1.0):
    """针式陶瓷绝缘子：钢脚 + 多裙边瓷体 + 金属帽。"""
    s = scale
    parts.append(C.cyl(name + '_pin', 0.032 * s, 0.14 * s, loc=(x, y, z + 0.06 * s), segs=10, material='SteelDark'))
    prof = [(0.0, 0.0), (0.055 * s, 0.0), (0.062 * s, 0.02 * s), (0.095 * s, 0.045 * s), (0.11 * s, 0.065 * s),
            (0.07 * s, 0.095 * s), (0.06 * s, 0.105 * s), (0.108 * s, 0.135 * s), (0.122 * s, 0.16 * s),
            (0.075 * s, 0.19 * s), (0.064 * s, 0.20 * s), (0.112 * s, 0.23 * s), (0.125 * s, 0.255 * s),
            (0.078 * s, 0.285 * s), (0.066 * s, 0.295 * s), (0.10 * s, 0.32 * s), (0.108 * s, 0.34 * s),
            (0.062 * s, 0.365 * s), (0.045 * s, 0.375 * s), (0.0, 0.38 * s)]
    parts.append(C.lathe(name + '_ceramic', prof, segs=18, loc=(x, y, z + 0.12 * s), material=material))
    parts.append(C.cyl(name + '_cap', 0.036 * s, 0.05 * s, loc=(x, y, z + 0.545 * s), segs=10, material='Steel', bevel=0.008))
    parts.append(C.cyl(name + '_nut', 0.042 * s, 0.025 * s, loc=(x, y, z + 0.495 * s), segs=6, material='Steel', bevel=0.006))


def build(preview=True):
    C.std('Steel', 'SteelDark', 'Iron', 'Rust', 'RustDark', 'Cream', 'Orange', 'Yellow', 'Red',
          'Blue', 'Concrete', 'ConcreteDark', 'Rubber', 'Brass', 'Copper', 'Ceramic', 'Stencil',
          'White', 'Black', 'GlassDark', 'LampGlow')

    static = []

    # ---------- 杆脚基础：两级混凝土圆台 + 地脚螺栓 + 杆底法兰 ----------
    static.append(C.cyl('found_sub', 2.72, 0.62, loc=(0, 0, -0.02), segs=36, material='ConcreteDark', bevel=0.05))
    static.append(C.cyl('found_top', 2.48, 0.20, loc=(0, 0, 0.36), segs=36, material='Concrete', bevel=0.035))
    static.append(C.cyl('pole_flange', 0.44, 0.07, loc=(0, 0, 0.495), segs=24, material='SteelDark', bevel=0.015))
    for i in range(8):
        a = math.tau * i / 8 + 0.2
        static.append(C.bolt('flange_bolt', (math.cos(a) * 0.35, math.sin(a) * 0.35, 0.545),
                             r=0.026, h=0.055, material='Steel'))
        # 加劲肋板
    for i in range(6):
        a = math.tau * i / 6
        gx, gy = math.cos(a) * 0.24, math.sin(a) * 0.24
        static.append(C.box('flange_gusset', (0.035, 0.18, 0.26), (gx, gy, 0.66), rot=(0, 0, a + math.pi / 2),
                            material='SteelDark', bevel=0.008, seg=1))

    # ---------- 11 米锥形钢杆 + 爬梯踏钉 + 反光带 ----------
    POLE_BASE, POLE_TOP = 0.50, 11.62
    static.append(C.cyl('pole', 0.24, POLE_TOP - POLE_BASE, loc=(0, 0, (POLE_TOP + POLE_BASE) / 2), r2=0.135,
                        segs=28, material='Steel', bevel=0.01))
    # 杆顶封盖与避雷针
    static.append(C.lathe('pole_cap', [(0.0, 0.0), (0.16, 0.0), (0.165, 0.06), (0.12, 0.12), (0.0, 0.15)],
                          segs=20, loc=(0, 0, POLE_TOP - 0.02), material='SteelDark'))
    static.append(C.cyl('lightning_rod', 0.018, 0.85, loc=(0, 0, POLE_TOP + 0.52), r2=0.006, segs=8, material='Steel'))
    # 爬梯踏钉（左右交替）
    z = 2.72
    idx = 0
    while z < 8.45:
        side = 1 if idx % 2 == 0 else -1
        static.append(C.cyl('step_peg', 0.016, 0.34, loc=(side * 0.16, 0, z), rot=(0, math.pi / 2, 0),
                            segs=8, material='Steel', bevel=0.003))
        static.append(C.cyl('step_peg', 0.016, 0.12, loc=(-side * 0.29, 0, z), rot=(0, math.pi / 2, 0),
                            segs=8, material='Steel', bevel=0.003))
        z += 0.42
        idx += 1
    # 橙白反光警示带（三道）
    for bz in (2.42, 4.42, 6.42):
        r = 0.24 - (bz - POLE_BASE) / (POLE_TOP - POLE_BASE) * 0.105
        static.append(C.cyl('band_orange', r + 0.012, 0.20, loc=(0, 0, bz), segs=24, material='Orange', bevel=0.006))
        static.append(C.cyl('band_cream', r + 0.014, 0.05, loc=(0, 0, bz + 0.14), segs=24, material='Cream', bevel=0.004))
    # 杆号牌（杆前侧）
    static.append(C.box('pole_plate', (0.34, 0.026, 0.22), (0, -0.238, 2.02), material='SteelDark', bevel=0.008, seg=1))
    static.append(C.text('pole_id', 'N-03', size=0.105, loc=(0, -0.254, 2.065), extrude=0.008, material='Stencil', cjk=False))
    static.append(C.text('pole_name', '北杆', size=0.072, loc=(0, -0.254, 1.965), extrude=0.007, material='Stencil', cjk=True))
    # 杆身检修小箱与线缆卡箍
    static.append(C.box('pole_jbox', (0.28, 0.16, 0.36), (0.02, -0.245, 3.10), material='SteelDark', bevel=0.018, seg=1))
    static.append(C.box('pole_jbox_lid', (0.24, 0.02, 0.30), (0.02, -0.33, 3.10), material='Iron', bevel=0.008, seg=1))
    static.append(C.bolt('jbox_latch', (0.02, -0.345, 3.10), r=0.02, h=0.035, rot=(math.pi / 2, 0, 0), material='Brass'))
    for cz in (4.9, 6.9, 8.9):
        static.append(C.torus('cable_clamp', 0.175, 0.016, loc=(0, 0, cz), material='SteelDark', seg_major=18, seg_minor=6))

    # ---------- 不对称横担：主臂 + 短臂 + 斜撑 + 绝缘子 ----------
    ARM_Z = 10.62
    # 主横臂（槽钢双拼：上下翼缘 + 腹板 + 端板）
    static.append(C.box('arm_main_top', (3.72, 0.13, 0.026), (0.8, 0, ARM_Z + 0.075), material='SteelDark', bevel=0.008, seg=1))
    static.append(C.box('arm_main_bot', (3.72, 0.13, 0.026), (0.8, 0, ARM_Z - 0.075), material='SteelDark', bevel=0.008, seg=1))
    static.append(C.box('arm_main_web', (3.68, 0.04, 0.13), (0.8, 0, ARM_Z), material='SteelDark', bevel=0.006, seg=1))
    for ex in (-1.06, 2.66):
        static.append(C.box('arm_main_end', (0.03, 0.16, 0.20), (ex, 0, ARM_Z), material='Iron', bevel=0.008, seg=1))
    # 短横臂（另一侧低一层）
    ARM2_Z = 9.72
    static.append(C.box('arm_short', (1.56, 0.10, 0.13), (-0.58, 0, ARM2_Z), material='SteelDark', bevel=0.012, seg=2))
    static.append(C.box('arm_short_top', (1.58, 0.12, 0.022), (-0.58, 0, ARM2_Z + 0.065), material='SteelDark', bevel=0.006, seg=1))
    static.append(C.box('arm_short_end', (0.03, 0.13, 0.16), (-1.36, 0, ARM2_Z), material='Iron', bevel=0.008, seg=1))
    # 横担 U 型抱箍与斜撑
    for hz, hw in ((ARM_Z, 0.42), (ARM2_Z, 0.36)):
        static.append(C.box('arm_clamp', (hw, 0.09, 0.10), (0, 0, hz), material='Iron', bevel=0.015, seg=1))
        for sy in (-1, 1):
            static.append(C.bolt('arm_clamp_bolt', (0, sy * 0.065, hz), r=0.02, h=0.04,
                                 rot=(math.pi / 2 * sy, 0, 0), material='Steel'))
    static.append(C.pipe('arm_brace_r', [(0.16, 0, 10.02), (0.85, 0, 10.28), (1.78, 0, ARM_Z - 0.08)], 0.032, 'SteelDark'))
    static.append(C.pipe('arm_brace_l', [(-0.12, 0, 9.34), (-0.45, 0, 9.54), (-0.86, 0, ARM2_Z - 0.07)], 0.028, 'SteelDark'))
    static.append(C.pipe('arm_brace_l2', [(0.12, 0, 9.82), (-0.30, 0, 10.10), (-0.92, 0, ARM_Z - 0.08)], 0.028, 'SteelDark'))
    # 绝缘子：主臂 4 只、短臂 2 只
    for i, ix in enumerate((-0.9, 0.5, 1.5, 2.3)):
        insulator(static, f'ins_main_{i}', ix, 0, ARM_Z + 0.088, scale=1.0)
    for i, ix in enumerate((-1.18, -0.14)):
        insulator(static, f'ins_short_{i}', ix, 0, ARM2_Z + 0.076, scale=0.86)
    # 绝缘子之间的跳线电弧（细铜线）
    static.append(C.cable('jumper_a', [(-0.9, 0, ARM_Z + 0.68), (-0.45, -0.08, ARM_Z + 0.42), (0.5, 0, ARM_Z + 0.68)], 0.016, 'Rubber'))
    static.append(C.cable('jumper_b', [(0.5, 0, ARM_Z + 0.68), (1.0, 0.08, ARM_Z + 0.46), (1.5, 0, ARM_Z + 0.68)], 0.016, 'Rubber'))
    static.append(C.cable('jumper_c', [(1.5, 0, ARM_Z + 0.68), (1.9, -0.08, ARM_Z + 0.44), (2.3, 0, ARM_Z + 0.68)], 0.016, 'Rubber'))

    # ---------- 三盏挑臂照明灯（LampGlow 灯罩，通电点亮） ----------
    for i, lx in enumerate((-0.4, 0.9, 2.2)):
        static.append(C.pipe(f'lamp_arm_{i}', [(lx, 0.02, ARM_Z - 0.10), (lx, -0.22, ARM_Z + 0.16),
                                                (lx, -0.44, ARM_Z + 0.10), (lx, -0.48, ARM_Z - 0.06)], 0.028, 'SteelDark'))
        lens, metal, center = C.lamp_fixture(f'pole_lamp_{i}', (lx, -0.48, ARM_Z - 0.30), kind='yard',
                                             material='LampGlow', scale=1.22)
        static.extend(metal)

    # ---------- 户外高压配电柜（独立节点 Cabinet，正面朝 -Y） ----------
    cab_parts = []
    # 基础：下沉基座 + 台面 + 槽钢底座
    cab_parts.append(C.box('cab_found_sub', (2.05, 1.62, 0.55), (0, 0, -0.02), material='ConcreteDark', bevel=0.04, seg=2))
    cab_parts.append(C.box('cab_found_top', (2.0, 1.56, 0.12), (0, 0, 0.24), material='Concrete', bevel=0.03, seg=2))
    cab_parts.append(C.box('cab_plinth', (1.40, 1.00, 0.12), (0, 0, 0.36), material='SteelDark', bevel=0.014, seg=2))
    for bx in (-0.55, 0.55):
        for by in (-0.38, 0.38):
            cab_parts.append(C.bolt('cab_anchor', (bx, by, 0.44), r=0.022, h=0.04, material='Steel'))
    # 柜体与防雨顶盖
    cab_parts.append(C.box('cab_body', (1.30, 0.90, 1.70), (0, 0, 1.24), material='Cream', bevel=0.028, seg=2))
    cab_parts.append(C.box('cab_base_trim', (1.36, 0.96, 0.12), (0, 0, 0.47), material='SteelDark', bevel=0.016, seg=2))
    cab_parts.append(C.box('cab_roof_low', (1.44, 1.04, 0.06), (0, 0, 2.10), material='SteelDark', bevel=0.018, seg=2))
    cab_parts.append(C.box('cab_roof_cap', (1.28, 0.90, 0.07), (0, 0, 2.16), material='SteelDark', bevel=0.02, seg=2))
    cab_parts.append(C.box('cab_roof_top', (1.10, 0.72, 0.05), (0, 0, 2.215), material='SteelDark', bevel=0.016, seg=2))
    # 双开门（左门略宽，含观察窗/仪表）
    for sx, dw in ((-0.315, 0.58), (0.315, 0.58)):
        cab_parts.append(C.box('cab_door', (dw, 0.036, 1.44), (sx, -0.465, 1.32), material='Cream', bevel=0.016, seg=2))
        cab_parts.append(C.box('cab_door_rib', (dw - 0.06, 0.012, 0.03), (sx, -0.486, 0.72), material='Cream', bevel=0.005, seg=1))
        # 门边框压条
        cab_parts.append(C.box('cab_door_edge', (0.022, 0.048, 1.44), (sx - dw / 2 + 0.012, -0.466, 1.32), material='SteelDark', bevel=0.006, seg=1))
        cab_parts.append(C.box('cab_door_edge', (0.022, 0.048, 1.44), (sx + dw / 2 - 0.012, -0.466, 1.32), material='SteelDark', bevel=0.006, seg=1))
    # 门铰链（外侧各 3 只）
    for hz in (0.78, 1.32, 1.86):
        for hx in (-0.605, 0.605):
            cab_parts.append(C.cyl('cab_hinge', 0.02, 0.11, loc=(hx, -0.487, hz), segs=10, material='Iron', bevel=0.004))
    # 门把手（黄铜转舌锁 + 竖拉手）
    for hx in (-0.065, 0.065):
        cab_parts.append(C.box('cab_handle', (0.028, 0.035, 0.24), (hx, -0.505, 1.28), material='SteelDark', bevel=0.008, seg=1))
        cab_parts.append(C.cyl('cab_lock', 0.032, 0.03, loc=(hx * 1.6, -0.50, 1.28), rot=(math.pi / 2, 0, 0),
                               segs=12, material='Brass', bevel=0.006))
    # 顶部散热百叶（两扇各四条斜叶片）
    for sx in (-0.315, 0.315):
        for k in range(4):
            lz = 1.80 + k * 0.062
            cab_parts.append(C.box('cab_louver', (0.38, 0.022, 0.045), (sx, -0.492, lz), rot=(0.5, 0, 0),
                                   material='SteelDark', bevel=0.005, seg=1))
        cab_parts.append(C.box('cab_louver_frame', (0.44, 0.02, 0.30), (sx, -0.482, 1.895), material='SteelDark', bevel=0.008, seg=1))
    # 侧面散热格栅（左右）
    for sx in (-0.655, 0.655):
        for k in range(5):
            cab_parts.append(C.box('cab_side_vent', (0.02, 0.52, 0.045), (sx, 0.1, 0.78 + k * 0.065), rot=(0, 0.55, 0),
                                   material='SteelDark', bevel=0.005, seg=1))
    # 警示牌与柜号
    cab_parts.extend(C.hazard_stripes('cab_hazard', 0.52, 0.095, (0.0, -0.488, 2.025), count=5,
                                      base='Yellow', stripe='Black', thickness=0.012, tilt=0.62))
    cab_parts.append(C.box('cab_warn_plate', (0.34, 0.016, 0.20), (-0.33, -0.492, 1.50), material='Yellow', bevel=0.008, seg=1))
    cab_parts.append(C.text('cab_warn_txt', '高压危险', size=0.070, loc=(-0.33, -0.505, 1.52), extrude=0.006, material='Black', cjk=True))
    cab_parts.append(C.text('cab_warn_txt2', 'DANGER', size=0.052, loc=(-0.33, -0.505, 1.435), extrude=0.005, material='Red', cjk=False))
    cab_parts.append(C.box('cab_id_plate', (0.36, 0.016, 0.17), (0.33, -0.492, 1.50), material='SteelDark', bevel=0.008, seg=1))
    cab_parts.append(C.text('cab_id_txt', 'N-03 配电柜', size=0.062, loc=(0.33, -0.505, 1.50), extrude=0.006, material='Stencil', cjk=True))
    # 手轮底板与机械连杆箱（手轮本体是独立节点 Wheel）
    cab_parts.append(C.box('cab_gear', (0.30, 0.14, 0.30), (-0.18, -0.49, 1.30), material='SteelDark', bevel=0.018, seg=2))
    cab_parts.append(C.cyl('cab_gear_boss', 0.055, 0.16, loc=(-0.18, -0.58, 1.30), rot=(math.pi / 2, 0, 0), segs=14,
                           material='Iron', bevel=0.01))
    for gx in (-0.29, -0.07):
        for gz in (1.19, 1.41):
            cab_parts.append(C.bolt('cab_gear_bolt', (gx, -0.565, gz), r=0.014, h=0.03, rot=(math.pi / 2, 0, 0), material='Steel'))
    # 手柄滑槽座与指示牌底座
    cab_parts.append(C.box('cab_lever_quad', (0.26, 0.03, 0.44), (0.10, -0.492, 1.12), material='SteelDark', bevel=0.012, seg=2))
    cab_parts.append(C.box('cab_lever_slot', (0.045, 0.02, 0.30), (0.10, -0.512, 1.12), material='Black', bevel=0.006, seg=1))
    for qa in (0.35, 0.72):
        for sgn in (-1, 1):
            cab_parts.append(C.box('cab_quad_tick', (0.07, 0.012, 0.012),
                                   (0.10 + sgn * math.sin(qa) * 0.15, -0.512, 1.12 - math.cos(qa) * 0.15),
                                   rot=(0, sgn * qa, 0), material='Cream', bevel=0.002, seg=1))
    cab_parts.append(C.box('cab_ind_base', (0.24, 0.04, 0.42), (0.42, -0.492, 1.58), material='SteelDark', bevel=0.012, seg=2))
    cab_parts.append(C.cyl('cab_ind_pin', 0.028, 0.08, loc=(0.42, -0.525, 1.58), rot=(math.pi / 2, 0, 0), segs=10, material='Steel'))
    # 柜底进出线电缆与接地
    for gx in (-0.42, -0.18, 0.22, 0.46):
        cab_parts.append(C.cyl('cab_gland', 0.036, 0.09, loc=(gx, 0.08, 0.36), segs=10, material='Iron', bevel=0.008))
    cab_parts.append(C.pipe('cab_cable_dn_a', [(-0.42, 0.08, 0.34), (-0.44, 0.10, 0.18), (-0.48, 0.14, 0.02)], 0.028, 'Rubber'))
    cab_parts.append(C.pipe('cab_cable_dn_b', [(0.46, 0.08, 0.34), (0.50, 0.10, 0.16), (0.58, 0.16, 0.02)], 0.028, 'Rubber'))
    cab_parts.append(C.pipe('cab_ground', [(0.68, 0.38, 0.42), (0.76, 0.56, 0.34), (0.82, 0.72, 0.02)], 0.018, 'Copper'))

    cab = C.join(cab_parts, 'Cabinet')
    cab.location = (1.45, 0.65, 0)
    cab.rotation_euler = (0, 0, -0.6)

    # 手轮节点（绕本地 Z 轴自转，正面朝 -Y）
    wheel_parts = [
        C.torus('cw_rim', 0.30, 0.040, rot=(math.pi / 2, 0, 0), material='SteelDark', seg_major=28, seg_minor=10),
        C.cyl('cw_hub', 0.072, 0.12, rot=(math.pi / 2, 0, 0), segs=16, material='SteelDark', bevel=0.012),
        C.cyl('cw_cap', 0.042, 0.05, loc=(0, -0.07, 0), rot=(math.pi / 2, 0, 0), segs=12, material='Brass', bevel=0.008),
        C.cyl('cw_crank', 0.026, 0.16, loc=(0.24, -0.08, 0.18), rot=(math.pi / 2, 0, 0), segs=10,
              material='SteelDark', bevel=0.006),
        C.box('cw_crank_arm', (0.045, 0.045, 0.10), (0.26, -0.035, 0.12), rot=(0, -0.55, 0), material='SteelDark', bevel=0.008, seg=1),
    ]
    for i in range(4):
        a = i * math.pi / 4
        wheel_parts.append(C.box('cw_spoke', (0.030, 0.030, 0.50), (0, 0, 0), rot=(0, a, 0), material='SteelDark', bevel=0.007, seg=1))
    wheel = C.join(wheel_parts, 'Wheel')
    C.parent_child(wheel, cab)
    wheel.location = (-0.18, -0.64, 1.30)
    wheel.rotation_euler = (0, 0, 0)

    # 合闸手柄节点（枢轴在滑槽下端，手柄朝上；绕本地 Z 轴摆动）
    lever_parts = [
        C.box('lv_arm', (0.052, 0.04, 0.42), (0, -0.04, 0.20), material='Steel', bevel=0.010, seg=1),
        C.cyl('lv_knob', 0.038, 0.10, loc=(0, -0.09, 0.40), rot=(math.pi / 2, 0, 0), segs=12, material='Orange', bevel=0.012),
        C.cyl('lv_pivot', 0.04, 0.09, loc=(0, -0.045, 0), rot=(math.pi / 2, 0, 0), segs=12, material='SteelDark', bevel=0.008),
        C.box('lv_tab', (0.07, 0.02, 0.07), (0, -0.03, 0.04), material='Iron', bevel=0.006, seg=1),
    ]
    lever = C.join(lever_parts, 'Lever')
    C.parent_child(lever, cab)
    lever.location = (0.10, -0.535, 1.02)
    lever.rotation_euler = (0, 0, 0)

    # 分合指示牌节点（中心在枢轴，绕本地 Z 轴转动）
    ind_parts = [
        C.box('ind_plate', (0.16, 0.025, 0.34), (0, 0, 0), material='White', bevel=0.006, seg=1),
        C.box('ind_band', (0.16, 0.03, 0.12), (0, 0, 0.09), material='Orange', bevel=0.006, seg=1),
        C.cyl('ind_hub', 0.026, 0.05, loc=(0, -0.03, 0), rot=(math.pi / 2, 0, 0), segs=10, material='Steel', bevel=0.005),
    ]
    indicator = C.join(ind_parts, 'Indicator')
    C.parent_child(indicator, cab)
    indicator.location = (0.42, -0.545, 1.58)
    indicator.rotation_euler = (0, 0, 0)

    # 柜顶到横担的引上电缆与抱箍（世界/杆本地坐标）
    static.append(C.cable('cab_feed_up', [(1.80, 0.92, 2.16), (1.55, 0.72, 2.42), (0.95, 0.42, 2.72),
                                           (0.42, 0.16, 3.15), (0.26, 0.02, 3.72), (0.21, 0.0, 5.6),
                                           (0.18, 0.0, 8.0), (0.19, 0.0, 9.6), (0.22, 0.0, 10.42)], 0.030, 'Rubber'))
    static.append(C.box('feed_jbox', (0.26, 0.17, 0.34), (0.98, 0.44, 2.72), material='SteelDark', bevel=0.016, seg=1))
    # 引下线管沿杆固定卡箍
    for cz in (4.0, 6.0, 8.6):
        static.append(C.box('feed_clamp', (0.16, 0.14, 0.06), (0.18, 0.02, cz), material='Iron', bevel=0.01, seg=1))

    C.join(static, 'NorthPole_Static')
    C.asset_meta(theme='utility', role='hero', archetype='utility-pole',
                 movable=['Wheel', 'Lever', 'Indicator'], budgetTris=46000)
    C.anchor('Beacon', (0, 0, 0))
    for i, ax in enumerate((-0.4, 0.9, 2.2)):
        C.anchor(f'Glow_{i}', (ax, -0.48, 10.37))
    C.anchor('Label', (0, 0, 6.2))
    C.anchor('Light', (0, 0, 10.2))
    C.anchor('CableStart', (1.8, 0.92, 2.16))

    C.export_glb(NAME)
    if preview:
        views = [
            {'file': 'north_pole_hero.png', 'pos': (14.5, -16.0, 7.0), 'target': (0.2, 0.2, 5.2), 'lens': 34},
            {'file': 'north_pole_cabinet.png', 'pos': (5.8, -6.2, 2.9), 'target': (1.25, 0.55, 1.35), 'lens': 44},
            {'file': 'north_pole_top.png', 'pos': (6.8, -8.5, 11.0), 'target': (0.7, 0.0, 10.4), 'lens': 46},
        ]
        C.render_views(NAME, views, sun_az=28, sun_el=42)
