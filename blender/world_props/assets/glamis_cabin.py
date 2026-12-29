"""Glamis Flats 道班房/维护站：低矮坡屋顶站房 + 推拉谷仓门 + 铁窗 + 屋顶通风器 + 外置水箱。

本地坐标：+X 向右、-Y 为正面（面向集结区入口路牌）、+Z 向上，原点在房屋中心地面。
主体 7.4 × 4.6 米，檐口高约 2.95 米、屋脊约 3.8 米；左侧带卧式储水罐，右侧带配电箱与落水管。
"""
import math
from mathutils import Vector, Matrix
import common as C

NAME = 'glamis_cabin'
WALL_S = 5.2


def build(preview=True):
    C.std('Steel', 'SteelDark', 'Iron', 'Rust', 'RustDark', 'Cream', 'Orange', 'Yellow', 'Red',
          'Blue', 'Concrete', 'ConcreteDark', 'Rubber', 'Brass', 'Copper', 'Stencil', 'White',
          'Black', 'Timber', 'TimberDark', 'GlassDark', 'Solar')

    parts = []

    # ---------- 台基与墙体 ----------
    parts.append(C.box('plinth', (7.9, 5.05, 0.68), (0, 0, 0.04), material='ConcreteDark', bevel=0.05, seg=2))
    parts.append(C.box('plinth_top', (7.78, 4.94, 0.08), (0, 0, 0.365), material='Concrete', bevel=0.025, seg=2))
    BASE = 0.40
    TOP = 2.92
    parts.append(C.box('wall_main', (7.4, 4.6, TOP - BASE), (0, 0, (TOP + BASE) / 2), material='Cream', bevel=0.045, seg=2))
    # 墙裙（旧混凝土/砌块基座带）与顶部圈梁
    parts.append(C.box('wainscot', (7.47, 4.67, 0.70), (0, 0, BASE + 0.35), material='ConcreteDark', bevel=0.03, seg=2))
    parts.append(C.box('bond_beam', (7.56, 4.76, 0.20), (0, 0, TOP - 0.10), material='ConcreteDark', bevel=0.028, seg=2))
    # 四角壁柱
    for px in (-3.62, 3.62):
        for py in (-2.22, 2.22):
            parts.append(C.box('pilaster', (0.32, 0.32, TOP - BASE - 0.06), (px, py, (TOP + BASE) / 2),
                               material='ConcreteDark', bevel=0.028, seg=2))
    # 墙面雨渍/锈痕压条（细窄装饰）
    for sx in (-3.72, 3.72):
        parts.append(C.box('corner_flash', (0.045, 0.16, 2.1), (sx, -1.55, 1.75), material='Rust', bevel=0.008, seg=1))

    # ---------- 双坡屋顶：檩条/椽尾 + 波纹铁皮 + 屋脊盖板 + 檐沟 ----------
    RIDGE_Z = 3.66
    EAVE_Y = 2.86
    SLOPE = 0.246
    ANG = math.atan(SLOPE)
    SHEET_UP = 0.165

    def sheet_z(y):
        return RIDGE_Z + SHEET_UP - SLOPE * abs(y)

    # 椽条（含外露椽尾，贯通前后坡）×5
    for rx in (-3.7, -1.85, 0.0, 1.85, 3.7):
        for sgn in (-1, 1):
            cy = sgn * 1.42
            parts.append(C.box('rafter', (0.085, 3.16, 0.145), (rx, cy, RIDGE_Z - 0.075 - SLOPE * 1.42),
                               rot=(-sgn * ANG, 0, 0), material='TimberDark', bevel=0.014, seg=2))
    # 檩条
    for sgn in (-1, 1):
        for py in (0.62, 1.66, 2.66):
            parts.append(C.box('purlin', (8.46, 0.065, 0.08), (0, sgn * py, sheet_z(py) - 0.055),
                               material='TimberDark', bevel=0.01, seg=1))
    # 屋面板（左右拼缝 + 前后坡，钢/锈混拼）
    for sgn, front_mat, rear_mat in ((-1, 'Steel', 'Rust'), (1, 'Rust', 'Steel')):
        cy = sgn * 1.52
        cz = sheet_z(1.52) - 0.01
        for cx, hm in ((-2.08, front_mat), (2.08, rear_mat)):
            parts.append(C.corrugated(f'roof_{sgn}_{cx}', 4.30, 3.32, loc=(cx, cy, cz), rot=(-sgn * ANG, 0, 0),
                                      material=hm, amp=0.026, period=0.125, thick=0.007))
    # 左侧前坡补丁铁皮
    parts.append(C.corrugated('roof_patch', 1.4, 1.05, loc=(-2.6, -2.15, sheet_z(2.15) + 0.012),
                              rot=(ANG, 0, 0), material='RustDark', amp=0.02, period=0.11, thick=0.006))
    # 屋脊盖板与山墙封檐板
    for sgn in (-1, 1):
        parts.append(C.box('ridge_cap', (8.62, 0.34, 0.028), (0, sgn * 0.145, RIDGE_Z + SHEET_UP + 0.045),
                           rot=(-sgn * ANG, 0, 0), material='SteelDark', bevel=0.008, seg=1))
        # 山墙斜封檐（沿坡向）
        for sx in (-4.22, 4.22):
            parts.append(C.box('barge_board', (0.05, 3.34, 0.16), (sx, sgn * 1.50, sheet_z(1.50) - 0.02),
                               rot=(-sgn * ANG, 0, 0), material='TimberDark', bevel=0.012, seg=2))
    # 前檐沟与落水管
    parts.append(C.cyl('gutter', 0.068, 8.4, loc=(0, -3.06, 3.02), rot=(0, math.pi / 2, 0), segs=14,
                       material='SteelDark', bevel=0.01))
    parts.append(C.pipe('downspout', [(4.02, -3.05, 3.0), (4.04, -2.62, 2.86), (4.04, -2.48, 2.35),
                                      (4.04, -2.46, 0.55), (4.10, -2.56, 0.14)], 0.048, 'SteelDark'))
    for bz in (1.2, 2.4):
        parts.append(C.box('downspout_clamp', (0.14, 0.10, 0.05), (4.0, -2.45, bz), material='Iron', bevel=0.008, seg=1))
    # 檐下木封檐板
    parts.append(C.box('eave_fascia', (8.6, 0.05, 0.17), (0, -2.99, 3.06), material='TimberDark', bevel=0.012, seg=2))

    # ---------- 正面：推拉谷仓门（x=-1.2） ----------
    DX, DZ0, DZ1 = -1.2, BASE, 2.60
    # 门洞包边
    parts.append(C.box('door_trim_t', (2.36, 0.12, 0.11), (DX, -2.34, 2.655), material='TimberDark', bevel=0.016, seg=2))
    for sx in (-1.12, 1.12):
        parts.append(C.box('door_trim_s', (0.115, 0.12, DZ1 - DZ0), (DX + sx, -2.34, (DZ0 + DZ1) / 2),
                           material='TimberDark', bevel=0.016, seg=2))
    # 门扇：竖木板拼门 + 横档 + 斜撑 + 铁件
    door = []
    for k in range(5):
        door.append(C.box('door_plank', (0.40, 0.055, 2.16), (-0.84 + k * 0.42, 0, 1.08), material='Timber', bevel=0.012, seg=2))
    for dz in (0.22, 1.08, 1.94):
        door.append(C.box('door_rail', (2.12, 0.03, 0.13), (0, -0.045, dz), material='TimberDark', bevel=0.01, seg=1))
        for bx in (-0.96, -0.32, 0.32, 0.96):
            door.append(C.bolt('door_stud', (bx, -0.065, dz), r=0.016, h=0.03, rot=(math.pi / 2, 0, 0), material='Iron'))
    # 斜撑（Z 形）
    for bx, ang in ((-0.42, 0.72), (0.42, -0.72)):
        door.append(C.box('door_brace', (1.92, 0.025, 0.10), (bx * 0.55, -0.045, 1.08), rot=(0, ang, 0),
                          material='TimberDark', bevel=0.008, seg=1))
    # 门把与铁条
    door.append(C.box('door_handle', (0.045, 0.055, 0.34), (-0.86, -0.10, 1.12), material='SteelDark', bevel=0.01, seg=1))
    door.append(C.box('door_handle_l', (0.15, 0.03, 0.03), (-0.80, -0.08, 1.27), material='SteelDark', bevel=0.008, seg=1))
    # 顶部吊轮与轨道
    for wx in (-0.72, 0.72):
        door.append(C.box('door_hanger', (0.06, 0.04, 0.30), (wx, 0.03, 2.20), material='SteelDark', bevel=0.009, seg=1))
        door.append(C.cyl('door_roller', 0.062, 0.04, loc=(wx, 0.045, 2.34), rot=(math.pi / 2, 0, 0), segs=16,
                          material='SteelDark', bevel=0.01))
    dm = C.Matrix.Translation((DX, -2.40, DZ0 + 0.02))
    for o in door:
        C.apply_matrix(o, dm)
        parts.append(o)
    # 滑轨
    parts.append(C.box('door_track', (3.7, 0.07, 0.075), (DX + 0.40, -2.40, 2.40), material='SteelDark', bevel=0.012, seg=1))
    for bx in (DX - 1.45, DX - 0.2, DX + 1.0, DX + 2.15):
        parts.append(C.box('track_bracket', (0.06, 0.09, 0.20), (bx, -2.36, 2.46), material='Iron', bevel=0.01, seg=1))

    # ---------- 正面：铁窗（x=1.55） ----------
    WX, WZ = 1.55, 1.82
    WW, WH = 1.55, 0.95
    parts.append(C.box('win_recess', (WW + 0.06, 0.04, WH + 0.06), (WX, -2.315, WZ), material='Black', bevel=0.008, seg=1))
    parts.append(C.box('win_glass', (WW - 0.04, 0.03, WH - 0.04), (WX, -2.33, WZ), material='GlassDark', bevel=0.006, seg=1))
    # 窗框
    parts.append(C.box('win_frame_t', (WW + 0.22, 0.13, 0.09), (WX, -2.36, WZ + WH / 2 + 0.035), material='TimberDark', bevel=0.014, seg=2))
    parts.append(C.box('win_frame_b', (WW + 0.22, 0.13, 0.09), (WX, -2.36, WZ - WH / 2 - 0.035), material='TimberDark', bevel=0.014, seg=2))
    parts.append(C.box('win_frame_l', (0.09, 0.13, WH), (WX - WW / 2 - 0.035, -2.36, WZ), material='TimberDark', bevel=0.014, seg=2))
    parts.append(C.box('win_frame_r', (0.09, 0.13, WH), (WX + WW / 2 + 0.035, -2.36, WZ), material='TimberDark', bevel=0.014, seg=2))
    parts.append(C.box('win_mullion_v', (0.045, 0.06, WH - 0.05), (WX, -2.35, WZ), material='TimberDark', bevel=0.008, seg=1))
    parts.append(C.box('win_mullion_h', (WW - 0.05, 0.06, 0.045), (WX, -2.35, WZ + 0.03), material='TimberDark', bevel=0.008, seg=1))
    # 窗台
    parts.append(C.box('win_sill', (WW + 0.34, 0.24, 0.075), (WX, -2.40, WZ - WH / 2 - 0.10), material='ConcreteDark', bevel=0.016, seg=2))
    # 防盗铁栅
    for i in range(5):
        parts.append(C.cyl('win_bar', 0.014, WH + 0.06, loc=(WX - 0.58 + i * 0.29, -2.435, WZ), segs=8, material='SteelDark'))
    for dz in (-0.28, 0.28):
        parts.append(C.cyl('win_bar_h', 0.013, WW + 0.02, loc=(WX, -2.45, WZ + dz), rot=(0, math.pi / 2, 0), segs=8, material='SteelDark'))

    # ---------- 正面：墙上蒸发冷风机 + 门头灯 + 站名牌 ----------
    CX, CZ = 3.02, 2.06
    parts.append(C.box('cooler_body', (0.74, 0.58, 0.80), (CX, -2.62, CZ), material='Steel', bevel=0.03, seg=2))
    parts.append(C.box('cooler_top', (0.80, 0.64, 0.06), (CX, -2.62, CZ + 0.43), material='SteelDark', bevel=0.016, seg=2))
    parts.append(C.box('cooler_front', (0.62, 0.03, 0.62), (CX, -2.925, CZ), material='SteelDark', bevel=0.012, seg=1))
    for k in range(5):
        parts.append(C.box('cooler_slat', (0.58, 0.035, 0.075), (CX, -2.945, CZ - 0.22 + k * 0.11), rot=(0.55, 0, 0),
                           material='Steel', bevel=0.008, seg=1))
    for sy in (-2.86, -2.40):
        parts.append(C.box('cooler_bracket', (0.06, 0.50, 0.07), (CX, sy, CZ - 0.46), material='SteelDark', bevel=0.01, seg=1))
    parts.append(C.box('cooler_leg', (0.06, 0.06, 0.86), (CX, -2.42, CZ - 0.86), material='SteelDark', bevel=0.01, seg=1))
    parts.append(C.pipe('cooler_water', [(CX - 0.2, -2.48, CZ - 0.42), (CX - 0.24, -2.42, 1.3), (CX - 0.26, -2.38, 0.5)], 0.018, 'Copper'))
    # 铜质门头灯/壁灯（门上偏右，避开滑轨）
    parts.append(C.box('porch_lamp_base', (0.16, 0.05, 0.22), (0.25, -2.36, 2.52), material='SteelDark', bevel=0.012, seg=1))
    parts.append(C.pipe('porch_lamp_arm', [(0.25, -2.39, 2.58), (0.25, -2.54, 2.66), (0.25, -2.62, 2.58)], 0.02, 'SteelDark'))
    parts.append(C.lathe('porch_lamp_shade', [(0.03, 0.10), (0.16, 0.05), (0.20, 0.0), (0.18, 0.01), (0.05, 0.08)],
                         segs=18, loc=(0.25, -2.62, 2.42), material='SteelDark'))
    parts.append(C.lathe('porch_lamp_glass', [(0.0, 0.0), (0.085, 0.005), (0.10, 0.05), (0.06, 0.09), (0.0, 0.10)],
                         segs=16, loc=(0.25, -2.62, 2.42), material='White'))
    # 站名牌（窗上）
    parts.append(C.box('plaque', (1.86, 0.05, 0.36), (WX, -2.35, 2.64), material='SteelDark', bevel=0.014, seg=2))
    parts.append(C.text('plaque_txt', '格拉米斯道班房', size=0.175, loc=(WX, -2.385, 2.665), extrude=0.010, material='Stencil', cjk=True))
    parts.append(C.text('plaque_sub', 'GLAMIS FLATS · 维护站', size=0.055, loc=(WX, -2.385, 2.505), extrude=0.005, material='Stencil', cjk=False))

    # ---------- 正面门廊台阶与长凳 ----------
    parts.append(C.box('stoop', (2.6, 1.15, 0.20), (DX, -3.02, 0.16), material='Concrete', bevel=0.03, seg=2))
    parts.append(C.box('stoop_step', (2.7, 0.42, 0.13), (DX, -3.76, 0.065), material='ConcreteDark', bevel=0.02, seg=2))
    # 木长凳（窗右侧墙边）
    BX, BY = 0.35, -2.78
    parts.append(C.box('bench_seat', (1.25, 0.36, 0.055), (BX, BY, 0.52), material='Timber', bevel=0.012, seg=2))
    for sx in (-0.48, 0.48):
        parts.append(C.box('bench_leg', (0.07, 0.32, 0.50), (BX + sx, BY, 0.26), material='TimberDark', bevel=0.012, seg=1))

    # ---------- 右侧墙（+X）：小窗 + 电表箱 + 线管 ----------
    RX = 3.7
    parts.append(C.box('sw_win_frame', (0.12, 1.20, 0.96), (RX + 0.01, -0.35, 1.86), material='TimberDark', bevel=0.02, seg=2))
    parts.append(C.box('sw_win_glass', (0.05, 1.04, 0.80), (RX + 0.055, -0.35, 1.86), material='GlassDark', bevel=0.008, seg=1))
    parts.append(C.box('sw_win_bar', (0.03, 0.04, 0.82), (RX + 0.085, -0.35, 1.86), material='TimberDark', bevel=0.006, seg=1))
    parts.append(C.box('sw_win_sill', (0.16, 1.36, 0.07), (RX + 0.07, -0.35, 1.37), material='ConcreteDark', bevel=0.014, seg=2))
    for i in range(4):
        parts.append(C.cyl('sw_win_barv', 0.013, 0.84, loc=(RX + 0.10, -0.72 + i * 0.25, 1.86), segs=8, material='SteelDark'))
    # 电表箱与线管
    parts.append(C.box('meter_box', (0.16, 0.42, 0.56), (RX + 0.08, 1.35, 1.62), material='SteelDark', bevel=0.02, seg=2))
    parts.append(C.box('meter_door', (0.035, 0.34, 0.44), (RX + 0.17, 1.35, 1.62), material='Iron', bevel=0.01, seg=1))
    parts.append(C.cyl('meter_dial', 0.10, 0.04, loc=(RX + 0.19, 1.35, 1.68), rot=(0, math.pi / 2, 0), segs=18,
                       material='White', bevel=0.008))
    parts.append(C.pipe('meter_conduit_up', [(RX + 0.05, 1.18, 1.90), (RX + 0.05, 1.14, 2.5), (RX + 0.04, 1.1, 2.94)], 0.022, 'Steel'))
    parts.append(C.pipe('meter_conduit_dn', [(RX + 0.05, 1.18, 1.34), (RX + 0.05, 1.14, 0.72), (RX + 0.06, 1.10, 0.34)], 0.022, 'Steel'))
    parts.append(C.box('meter_warn', (0.02, 0.20, 0.14), (RX + 0.19, 1.35, 1.46), material='Yellow', bevel=0.006, seg=1))

    # ---------- 左侧墙（-X）：小窗 + 大号站号喷字 ----------
    LX = -3.7
    parts.append(C.box('lw_win_frame', (0.12, 1.10, 0.90), (LX - 0.01, 0.45, 1.86), material='TimberDark', bevel=0.02, seg=2))
    parts.append(C.box('lw_win_glass', (0.05, 0.94, 0.74), (LX - 0.055, 0.45, 1.86), material='GlassDark', bevel=0.008, seg=1))
    parts.append(C.box('lw_win_sill', (0.16, 1.26, 0.07), (LX - 0.07, 0.45, 1.37), material='ConcreteDark', bevel=0.014, seg=2))
    for i in range(4):
        parts.append(C.cyl('lw_win_barv', 0.013, 0.78, loc=(LX - 0.10, 0.10 + i * 0.235, 1.86), segs=8, material='SteelDark'))
    # 站号喷字：窄钢板 + 立体字，面向 -X
    parts.append(C.box('station_plate', (0.04, 1.72, 0.52), (LX - 0.045, -0.75, 2.35), material='SteelDark', bevel=0.014, seg=2))
    st = C.text('station_no', 'GF-04', size=0.36, loc=(LX - 0.060, -0.75, 2.35), rot_z=-math.pi / 2,
                extrude=0.010, material='Stencil', cjk=False)
    parts.append(st)

    # ---------- 后墙（+Y）：小窗 + 排气管 ----------
    parts.append(C.box('bw_win_frame', (1.30, 0.12, 0.94), (1.35, 2.31, 1.90), material='TimberDark', bevel=0.02, seg=2))
    parts.append(C.box('bw_win_glass', (1.14, 0.05, 0.78), (1.35, 2.355, 1.90), material='GlassDark', bevel=0.008, seg=1))
    parts.append(C.box('bw_win_sill', (1.42, 0.16, 0.07), (1.35, 2.38, 1.42), material='ConcreteDark', bevel=0.014, seg=2))
    for i in range(4):
        parts.append(C.cyl('bw_win_barv', 0.013, 0.80, loc=(0.93 + i * 0.28, 2.385, 1.90), segs=8, material='SteelDark'))
    parts.append(C.pipe('vent_pipe', [(-2.2, 2.30, 2.55), (-2.2, 2.48, 2.72), (-2.2, 2.48, 3.28), (-2.2, 2.64, 3.38)], 0.07, 'SteelDark'))
    parts.append(C.lathe('vent_hood', [(0.10, 0.0), (0.14, 0.03), (0.13, 0.10), (0.0, 0.12)], segs=16,
                         loc=(-2.2, 2.64, 3.36), material='SteelDark'))

    # ---------- 屋顶：两台涡轮通风器 + 排气管 + 小天线 ----------
    for i, (tx, ty) in enumerate(((-1.90, 0.55), (1.75, -0.35))):
        base_z = sheet_z(ty) + 0.02
        parts.append(C.cyl('turbine_collar', 0.23, 0.22, loc=(tx, ty, base_z + 0.08), segs=18, material='SteelDark', bevel=0.015))
        parts.append(C.lathe('turbine_head', [(0.0, 0.0), (0.17, 0.0), (0.27, 0.07), (0.30, 0.19), (0.27, 0.31),
                                              (0.17, 0.39), (0.08, 0.42), (0.03, 0.46), (0.0, 0.46)],
                             segs=20, loc=(tx, ty, base_z + 0.20), material='Steel'))
        for k in range(6):
            a = math.tau * k / 6
            parts.append(C.box('turbine_vane', (0.025, 0.16, 0.22),
                               (tx + math.cos(a) * 0.29, ty + math.sin(a) * 0.29, base_z + 0.46),
                               rot=(0.25, 0, a + 0.4), material='Steel', bevel=0.006, seg=1))
    parts.append(C.cyl('roof_stack', 0.075, 0.56, loc=(2.85, 1.15, sheet_z(1.15) + 0.30), segs=14, material='SteelDark', bevel=0.008))
    parts.append(C.lathe('roof_stack_cap', [(0.0, 0.0), (0.10, 0.0), (0.14, 0.10), (0.11, 0.16), (0.0, 0.18)],
                         segs=14, loc=(2.85, 1.15, sheet_z(1.15) + 0.56), material='SteelDark'))
    parts.append(C.cyl('ant_pole', 0.016, 1.25, loc=(-3.2, -0.6, sheet_z(0.6) + 0.70), segs=8, material='SteelDark'))
    for dz in (0.55, 0.82):
        parts.append(C.cyl('ant_arm', 0.008, 0.62, loc=(-3.2, -0.6, sheet_z(0.6) + 0.55 + dz),
                           rot=(math.pi / 2, 0, 0), segs=6, material='Steel'))

    # ---------- 左侧卧式储水罐与支架、管线 ----------
    TX, TY, TZ = -5.35, 0.52, 1.06
    # 混凝土基础墩 + 木鞍架
    for sx in (-6.20, -4.50):
        parts.append(C.box('tank_block', (0.34, 1.30, 0.28), (sx, TY, 0.14), material='ConcreteDark', bevel=0.025, seg=1))
        for sy in (-0.26, 0.26):
            parts.append(C.box('tank_beam', (0.26, 0.16, 0.90), (sx, TY + sy * 1.15, 0.62), rot=(sy * 0.9, 0, 0),
                               material='TimberDark', bevel=0.016, seg=2))
    # 罐体（卧式）+ 加强箍 + 端盖
    parts.append(C.cyl('tank_body', 0.62, 2.15, loc=(TX, TY, TZ), rot=(0, math.pi / 2, 0), segs=26,
                       material='Steel', bevel=0.03))
    for bx in (-6.24, -5.35, -4.46):
        parts.append(C.torus('tank_rib', 0.625, 0.022, loc=(bx, TY, TZ), rot=(0, math.pi / 2, 0),
                             material='SteelDark', seg_major=26, seg_minor=6))
    for ex, sgn in ((TX - 1.075, -1), (TX + 1.075, 1)):
        parts.append(C.lathe('tank_end', [(0.0, 0.0), (0.22, 0.02), (0.42, 0.09), (0.56, 0.18)],
                             segs=24, loc=(ex, TY, TZ), rot=(0, sgn * math.pi / 2, 0), material='Steel'))
        parts.append(C.cyl('tank_boss', 0.10, 0.10, loc=(ex + sgn * 0.24, TY, TZ), rot=(0, math.pi / 2, 0), segs=14,
                           material='SteelDark', bevel=0.012))
    # 顶部人孔盖与液位计
    parts.append(C.cyl('tank_hatch', 0.20, 0.09, loc=(-5.75, TY, TZ + 0.63), segs=16, material='SteelDark', bevel=0.012))
    parts.append(C.cyl('tank_hatch_bolt', 0.035, 0.05, loc=(-5.75, TY, TZ + 0.70), segs=8, material='Brass', bevel=0.006))
    parts.append(C.box('tank_gauge', (0.03, 0.05, 0.52), (TX + 0.50, TY - 0.615, TZ + 0.02), material='GlassDark', bevel=0.006, seg=1))
    # 出水管与阀门
    parts.append(C.pipe('tank_pipe', [(-4.42, TY - 0.1, 0.78), (-4.18, TY - 0.05, 0.62), (-3.90, 0.30, 0.58), (-3.727, 0.18, 0.62)], 0.045, 'Copper'))
    parts.append(C.cyl('tank_valve', 0.075, 0.14, loc=(-4.10, TY - 0.08, 0.66), rot=(0, math.pi / 2, 0), segs=10, material='Brass', bevel=0.012))
    parts.append(C.torus('tank_valve_wheel', 0.10, 0.018, loc=(-4.10, TY - 0.08, 0.80), material='Red', seg_major=16, seg_minor=6))

    # ---------- 房屋周边小件：油桶、旧轮胎、木箱、路锥 ----------
    parts.append(C.cyl('drum', 0.28, 0.86, loc=(3.05, 2.72, 0.44), segs=20, material='Blue', bevel=0.02))
    for dz in (0.30, 0.60):
        parts.append(C.torus('drum_rib', 0.285, 0.017, loc=(3.05, 2.72, dz), material='Blue', seg_major=20, seg_minor=6))
    parts.append(C.torus('old_tire', 0.34, 0.135, loc=(-3.15, -2.78, 0.46), rot=(math.pi / 2 - 0.15, 0, 0.35), material='Rubber'))
    for i, (cx2, cy2, cz2, ry) in enumerate(((2.72, -3.42, 0.27, 0.3), (3.05, -3.24, 0.22, -0.2))):
        parts.append(C.box('crate', (0.56, 0.50, 0.44), (cx2, cy2, cz2), rot=(0, 0, ry), material='Timber', bevel=0.02, seg=2))
    parts.append(C.cyl('cone_base', 0.17, 0.03, loc=(4.5, -2.4, 0.03), segs=4, material='Orange', bevel=0.01))
    parts.append(C.cyl('cone', 0.14, 0.52, loc=(4.5, -2.4, 0.30), r2=0.035, segs=14, material='Orange', bevel=0.008))
    parts.append(C.cyl('cone_band', 0.092, 0.09, loc=(4.5, -2.4, 0.37), r2=0.072, segs=14, material='White', bevel=0.004))

    # ---------- 山墙封板与山花百叶（封住两侧屋架下方空隙） ----------
    import bmesh
    gable_pts = [(-2.30, 2.88), (-2.30, 3.19), (0.0, 3.76), (2.30, 3.19), (2.30, 2.88)]
    gn = len(gable_pts)
    for gx in (-3.62, 3.62):
        bm = bmesh.new()
        left = [bm.verts.new((gx - 0.10, py, pz)) for (py, pz) in gable_pts]
        right = [bm.verts.new((gx + 0.10, py, pz)) for (py, pz) in gable_pts]
        bm.faces.new(list(reversed(left)))
        bm.faces.new(right)
        for k in range(gn):
            j = (k + 1) % gn
            bm.faces.new((left[k], left[j], right[j], right[k]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        parts.append(C._mesh_obj('gable_wall', bm, 'Cream', uv_tile=1.4, shade_angle=40))
        out_x = gx + (0.12 if gx > 0 else -0.12)
        parts.append(C.box('gable_vent_frame', (0.03, 0.62, 0.36), (out_x, 0, 3.30), material='SteelDark', bevel=0.01, seg=1))
        for k in range(3):
            parts.append(C.box('gable_vent_slat', (0.025, 0.52, 0.05), (out_x + (0.012 if gx > 0 else -0.012), 0, 3.21 + k * 0.085),
                               rot=(0, (0.5 if gx > 0 else -0.5), 0), material='Iron', bevel=0.006, seg=1))

    C.join(parts, 'Cabin_Static')
    C.asset_meta(theme='camp', role='landmark', archetype='maintenance-station',
                 movable=[], budgetTris=60000)
    C.anchor('Label', (0, 0, 4.7))
    path = C.export_glb(NAME)
    if preview:
        views = [
            {'file': 'glamis_cabin_hero.png', 'pos': (9.4, -12.4, 4.8), 'target': (-0.3, -0.2, 2.0), 'lens': 38},
            {'file': 'glamis_cabin_front.png', 'pos': (0.4, -13.0, 3.0), 'target': (-0.3, -0.2, 2.0), 'lens': 40},
            {'file': 'glamis_cabin_side.png', 'pos': (12.4, 1.8, 3.1), 'target': (0.2, 0.2, 2.0), 'lens': 40},
        ]
        C.render_views(NAME, views, sun_az=30, sun_el=40)
    return path
