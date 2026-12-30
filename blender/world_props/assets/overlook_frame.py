"""M06 Osborne 岩坡观景：开口式方位框 + 刻度盘 + 岩台。

本地坐标：+X 向右、-Y 为正面、+Z 向上，原点在岩台中心地面。
交互节点：Dial（刻度盘，绕本地 Z 轴逐格转动）；材质节点：GaugeFace（刻度盘画布，游戏贴方位盘贴图）、
LampGlow（状态灯罩）。木构架开口保持通透，框内始终看得见远处沙脊。
"""
import math
import common as C
import kit as K

NAME = 'overlook_frame'


def build(preview=True):
    C.std('Steel', 'SteelDark', 'Iron', 'Rust', 'RustDark', 'Cream', 'Orange', 'Yellow',
          'Concrete', 'ConcreteDark', 'Timber', 'TimberDark', 'Brass', 'Stencil', 'White', 'Black',
          'GlassDark', 'Rock', 'RockDark', 'LampGlow', 'GaugeFace')
    static = []

    # ---------- 岩台与散石基座 ----------
    static.append(C.box('terrace_slab', (2.9, 2.3, 0.20), (0, 0.18, 0.0), material='ConcreteDark', bevel=0.05, seg=2))
    static.append(C.box('terrace_top', (2.7, 2.1, 0.08), (0, 0.18, 0.10), material='Concrete', bevel=0.03, seg=2))
    K.boulder(static, -1.98, 0.55, z=0.0, sx=0.78, sy=0.68, sz=0.85, seed=71, material='Rock')
    K.boulder(static, 2.02, 0.42, z=0.0, sx=0.70, sy=0.62, sz=0.68, seed=72, material='Rock')
    K.boulder(static, -1.55, -1.05, z=0.0, sx=0.36, sy=0.32, sz=0.25, seed=73, material='RockDark')
    K.boulder(static, 1.72, -1.0, z=0.0, sx=0.32, sy=0.28, sz=0.22, seed=74, material='RockDark')
    # 前踏步石板
    static.append(C.box('step_a', (0.92, 0.48, 0.12), (-0.42, -1.18, 0.05), material='Concrete', bevel=0.035, seg=2))
    static.append(C.box('step_b', (0.86, 0.46, 0.10), (0.68, -1.42, 0.04), material='ConcreteDark', bevel=0.03, seg=2))

    # ---------- 门式旧木框 ----------
    PX, PY, BASE, TOP = 1.12, 0.44, 0.14, 3.06
    for sx in (-PX, PX):
        static.append(C.box('frame_post', (0.23, 0.23, TOP - BASE), (sx, PY, (TOP + BASE) / 2),
                            material='TimberDark', bevel=0.032, seg=2))
        static.append(C.box('post_shoe', (0.34, 0.34, 0.16), (sx, PY, BASE + 0.07), material='SteelDark', bevel=0.018, seg=2))
        for bx in (-0.11, 0.11):
            for by in (-0.11, 0.11):
                static.append(C.bolt('shoe_bolt', (sx + bx, PY + by, BASE + 0.17), r=0.02, h=0.04, material='Steel'))
        static.append(C.box('post_band', (0.245, 0.245, 0.14), (sx, PY, 0.72), material='Orange', bevel=0.022, seg=2))
        # 柱顶斜撑
        static.append(C.box('knee', (0.10, 0.10, 0.86), (sx * 0.80, PY, TOP - 0.34), rot=(0, sx * 0.72, 0), material='Timber', bevel=0.018, seg=2))
    static.append(C.box('top_beam', (2.92, 0.25, 0.23), (0, PY, TOP + 0.03), material='TimberDark', bevel=0.032, seg=2))
    static.append(C.box('beam_strap', (0.10, 0.29, 0.27), (0, PY, TOP + 0.03), material='SteelDark', bevel=0.014, seg=1))
    for sx in (-1.38, 1.38):
        static.append(C.box('beam_end', (0.08, 0.29, 0.27), (sx, PY, TOP + 0.03), material='SteelDark', bevel=0.012, seg=1))
    # 顶部小披檐（波纹铁皮）
    static.append(C.corrugated('cap_roof', 3.12, 0.66, loc=(0, PY, TOP + 0.24), rot=(0.10, 0, 0),
                               material='Rust', amp=0.02, period=0.115, thick=0.006))
    for sx in (-1.48, 1.48):
        static.append(C.box('cap_trim', (0.05, 0.70, 0.11), (sx, PY, TOP + 0.21), material='SteelDark', bevel=0.01, seg=1))

    # ---------- 框内基准件：水平视线短杆（中间留空）+ 吊锤 ----------
    SIGHT_Z = 2.36
    for sx in (-0.80, 0.80):
        static.append(C.box('sight_bar', (0.50, 0.04, 0.05), (sx, PY - 0.02, SIGHT_Z), material='Steel', bevel=0.01, seg=1))
        static.append(C.box('sight_tip', (0.05, 0.05, 0.14), (sx * 0.42, PY - 0.02, SIGHT_Z), material='Cream', bevel=0.01, seg=1))
    static.append(C.cyl('plumb_line', 0.009, 0.68, loc=(0, PY - 0.02, TOP - 0.30), segs=8, material='Steel'))
    static.append(C.lathe('plumb_bob', [(0.0, 0.0), (0.055, 0.03), (0.075, 0.11), (0.04, 0.19), (0.0, 0.21)],
                          segs=14, loc=(0, PY - 0.02, SIGHT_Z - 0.08), material='Brass'))

    # ---------- 顶梁木牌：方位框 · 来路 ----------
    static.append(C.box('plaque', (1.46, 0.045, 0.30), (0, PY - 0.14, TOP + 0.03), material='SteelDark', bevel=0.014, seg=2))
    static.append(C.text('plaque_txt', '方位框 · 来路', size=0.125, loc=(0, PY - 0.172, TOP + 0.045), extrude=0.008, material='Stencil', cjk=True))
    static.append(C.text('plaque_sub', 'OSBORNE OVERLOOK', size=0.042, loc=(0, PY - 0.172, TOP - 0.065), extrude=0.004, material='Stencil', cjk=False))

    # ---------- 刻度盘（右柱）：铸铁表壳 + 黄铜表圈 + 可动表盘 ----------
    GX, GY, GZ = PX, PY - 0.20, 1.66
    static.append(C.box('dial_arm', (0.14, 0.26, 0.12), (GX, PY - 0.10, GZ + 0.26), material='SteelDark', bevel=0.014, seg=1))
    static.append(C.cyl('dial_housing', 0.335, 0.16, loc=(GX, GY + 0.03, GZ), rot=(math.pi / 2, 0, 0), segs=28,
                        material='Iron', bevel=0.018))
    static.append(C.torus('dial_bezel', 0.305, 0.036, loc=(GX, GY - 0.075, GZ), rot=(math.pi / 2, 0, 0),
                          material='Brass', seg_major=30, seg_minor=10))
    for i in range(6):
        a = math.tau * i / 6 + 0.2
        static.append(C.bolt('bezel_bolt', (GX + math.cos(a) * 0.305, GY - 0.095, GZ + math.sin(a) * 0.305),
                             r=0.015, h=0.03, rot=(math.pi / 2, 0, 0), material='Steel'))
    # 固定在 12 点方向的基准指针
    static.append(C.box('dial_index', (0.05, 0.04, 0.16), (GX, GY - 0.10, GZ + 0.30), material='Orange', bevel=0.01, seg=1))
    static.append(C.box('dial_index_base', (0.12, 0.05, 0.06), (GX, GY - 0.10, GZ + 0.39), material='SteelDark', bevel=0.01, seg=1))

    # 表盘节点（Dial）
    dial_face = C.cyl('dial_face', 0.27, 0.016, loc=(0, 0, 0), rot=(math.pi / 2, 0, 0), segs=30, material='GaugeFace')
    C.uv_planar_y(dial_face, 'GaugeFace')
    dial_parts = [
        dial_face,
        C.cyl('dial_cap', 0.045, 0.05, loc=(0, -0.03, 0), rot=(math.pi / 2, 0, 0), segs=14, material='Brass', bevel=0.01),
        C.box('dial_mark', (0.035, 0.02, 0.19), (0, -0.022, 0.12), material='Orange', bevel=0.006, seg=1),
    ]
    for i in range(12):
        a = math.tau * i / 12
        dial_parts.append(C.box('dial_tick', (0.022, 0.014, 0.055 if i % 3 else 0.075),
                                (math.sin(a) * 0.225, -0.012, math.cos(a) * 0.225), rot=(0, a, 0),
                                material='Iron', bevel=0.004, seg=1))
    C.make_node('Dial', dial_parts, loc=(GX, GY - 0.095, GZ))

    # ---------- 状态灯（左柱挑臂）与长凳、路锥 ----------
    static.append(C.box('lamp_arm', (0.05, 0.34, 0.05), (-PX, PY - 0.14, 2.62), material='SteelDark', bevel=0.01, seg=1))
    _, metal, _ = C.lamp_fixture('site_lamp', (-PX, PY - 0.36, 2.60), kind='beacon', material='LampGlow', scale=0.95)
    static.extend(metal)
    # 观景木凳（左前）
    bx, by = -0.74, 0.78
    static.append(C.box('bench_seat', (1.20, 0.36, 0.06), (bx, by, 0.62), material='Timber', bevel=0.014, seg=2))
    static.append(C.box('bench_back', (1.20, 0.06, 0.34), (bx, by + 0.18, 0.86), rot=(-0.14, 0, 0), material='Timber', bevel=0.012, seg=2))
    for sx in (-0.45, 0.45):
        static.append(C.box('bench_leg', (0.08, 0.34, 0.44), (bx + sx, by, 0.40), material='TimberDark', bevel=0.012, seg=2))
    K.traffic_cone(static, 1.74, -1.18, ground=0.10)

    C.join(static, 'OverlookFrame_Static')
    C.asset_meta(theme='instrument', role='site', archetype='overlook-azimuth-frame',
                 movable=['Dial'], budgetTris=16000)
    C.anchor('Beacon', (0, 0, 0.06))
    C.anchor('Glow_0', (-PX, PY - 0.36, 2.87))
    C.anchor('Label', (0, 0, 4.35))
    path = C.export_glb(NAME)
    if preview:
        C.render_views(NAME, [
            {'file': 'overlook_frame_hero.png', 'pos': (4.6, -6.4, 3.1), 'target': (0.0, 0.1, 1.75), 'lens': 42},
            {'file': 'overlook_frame_front.png', 'pos': (0.0, -6.6, 2.2), 'target': (0.0, 0.0, 1.85), 'lens': 44},
        ], sun_az=28, sun_el=40)
    return path
