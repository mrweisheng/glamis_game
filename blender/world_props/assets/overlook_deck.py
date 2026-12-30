"""Osborne Overlook 观景木台：架空防腐木平台 + 钢索栏杆 + 入口台阶 + 投币望远镜 + 长凳。

本地坐标：+X 向右、-Y 为正面（入口台阶与观景面，对应 Three.js +Z）、+Z 向上，
原点在平台中心地面。平台面高 1.15 米，占地 7.6 × 4.4 米，与 M06 方位框落点保持原有相对位置。
"""
import math
import bmesh
import common as C
import kit as K

NAME = 'overlook_deck'
DECK_Z = 1.15


def build(preview=True):
    C.std('Steel', 'SteelDark', 'Iron', 'Rust', 'RustDark', 'Cream', 'Orange', 'Yellow',
          'Concrete', 'ConcreteDark', 'Timber', 'TimberDark', 'Brass', 'Stencil', 'White', 'Black',
          'GlassDark', 'Rubber', 'Rock', 'RockDark')
    static = []

    # ---------- 混凝土墩 + 木柱 + 主梁/搁栅 ----------
    for px in (-3.4, 0.0, 3.4):
        for py in (-1.8, 1.8):
            static.append(C.box('pier', (0.46, 0.46, 1.05), (px, py, 0.08), material='ConcreteDark', bevel=0.04, seg=2))
            static.append(C.box('pier_cap', (0.52, 0.52, 0.08), (px, py, 0.63), material='Concrete', bevel=0.02, seg=2))
            static.append(C.box('post', (0.16, 0.16, 0.42), (px, py, 0.76), material='TimberDark', bevel=0.02, seg=2))
            static.append(C.box('post_shoe', (0.22, 0.22, 0.10), (px, py, 0.66), material='Iron', bevel=0.012, seg=1))
    for by in (-1.85, -0.62, 0.62, 1.85):
        static.append(C.box('main_beam', (7.5, 0.12, 0.20), (0, by, 0.94), material='TimberDark', bevel=0.018, seg=2))
    # 搁栅（沿 Y）：每 0.42 米一道
    jx = -3.65
    while jx <= 3.66:
        static.append(C.box('joist', (0.055, 4.35, 0.11), (jx, 0, 1.055), material='Timber', bevel=0.01, seg=1))
        jx += 0.42
    # 边梁（封边木）
    for sy in (-2.2, 2.2):
        static.append(C.box('rim_joist', (7.72, 0.07, 0.24), (0, sy, 1.02), material='TimberDark', bevel=0.014, seg=2))
    for sx in (-3.8, 3.8):
        static.append(C.box('rim_side', (0.07, 4.42, 0.24), (sx, 0, 1.02), material='TimberDark', bevel=0.014, seg=2))
    # 斜撑（墩与主梁之间）
    for px in (-3.4, 3.4):
        for py in (-1.8, 1.8):
            static.append(C.pipe('pier_brace', [(px, py, 0.72), (px * 0.82, py * 0.82, 0.92), (px * 0.68, py * 0.68, 1.02)], 0.03, 'SteelDark'))

    # ---------- 甲板木板（沿 X 铺设，留缝，轻微色差） ----------
    planks = 20
    step = 4.4 / planks
    for i in range(planks):
        py = -2.2 + step * (i + 0.5)
        mat = 'Timber' if i % 3 else 'TimberDark'
        static.append(C.box('deck_plank', (7.62, step - 0.018, 0.055), (0, py, DECK_Z - 0.028), material=mat, bevel=0.008, seg=1))
        for sx in (-3.55, 3.55):
            static.append(C.bolt('deck_screw', (sx, py, DECK_Z + 0.004), r=0.013, h=0.012, material='Iron'))

    # ---------- 栏杆：后侧 + 两侧（正面留空观景），木扶手 + 钢索 ----------
    # 立柱
    rail_posts = []
    for px in (-3.72, -1.86, 0.0, 1.86, 3.72):
        rail_posts.append((px, 2.12))
    for py in (-0.55, 0.78, 2.10):
        rail_posts.append((-3.72, py))
        rail_posts.append((3.72, py))
    for (px, py) in rail_posts:
        static.append(C.box('rail_post', (0.095, 0.095, 1.08), (px, py, DECK_Z + 0.54), material='TimberDark', bevel=0.016, seg=2))
        static.append(C.box('rail_base', (0.16, 0.16, 0.03), (px, py, DECK_Z + 0.015), material='Iron', bevel=0.008, seg=1))
        for bz in (0.42, 0.80):
            static.append(C.bolt('rail_bolt', (px, py - 0.052, DECK_Z + bz), r=0.012, h=0.02, rot=(math.pi / 2, 0, 0), material='Steel'))
    # 顶部木扶手（后侧 + 两侧）
    static.append(C.box('top_rail_back', (7.64, 0.105, 0.07), (0, 2.12, DECK_Z + 1.10), material='Timber', bevel=0.018, seg=2))
    for sx in (-3.72, 3.72):
        static.append(C.box('top_rail_side', (0.105, 2.78, 0.07), (sx, 0.775, DECK_Z + 1.10), material='Timber', bevel=0.018, seg=2))
        static.append(C.box('top_rail_return', (0.105, 0.10, 0.07), (sx, -0.60, DECK_Z + 1.10), material='Timber', bevel=0.015, seg=1))
    # 横向钢索（3 道）+ 底部踢脚板
    for cz in (0.38, 0.62, 0.86):
        static.append(C.pipe('rail_cable_back', [(-3.74, 2.12, DECK_Z + cz), (0, 2.12, DECK_Z + cz - 0.025), (3.74, 2.12, DECK_Z + cz)], 0.013, 'Steel'))
        for sx in (-3.72, 3.72):
            static.append(C.pipe('rail_cable_side', [(sx, -0.58, DECK_Z + cz), (sx, 0.8, DECK_Z + cz - 0.025), (sx, 2.12, DECK_Z + cz)], 0.013, 'Steel'))
    for sx in (-3.72, 3.72):
        static.append(C.box('kick_board', (0.035, 2.7, 0.14), (sx, 0.775, DECK_Z + 0.09), material='TimberDark', bevel=0.008, seg=1))

    # ---------- 正面入口台阶（4 级 + 侧扶手 + 斜梁） ----------
    SW = 1.84
    for i in range(4):
        sz = DECK_Z - 0.22 * (i + 1)
        sy = -2.36 - i * 0.34
        static.append(C.box('step_tread', (SW, 0.34, 0.055), (0, sy, sz - 0.03), material='Timber', bevel=0.01, seg=1))
        static.append(C.box('step_riser', (SW - 0.08, 0.045, 0.17), (0, sy - 0.15, sz - 0.12), material='TimberDark', bevel=0.006, seg=1))
    for sx in (-SW / 2 + 0.06, SW / 2 - 0.06):
        static.append(C.box('stair_stringer', (0.07, 1.52, 0.26), (sx, -2.82, 0.56), rot=(-0.57, 0, 0), material='TimberDark', bevel=0.014, seg=2))
        # 台阶侧扶手：下端立柱落地、上端立柱落在台阶顶口甲板上
        static.append(C.box('stair_post', (0.075, 0.075, 0.95), (sx, -3.54, 0.48), material='TimberDark', bevel=0.014, seg=2))
        static.append(C.box('stair_top_post', (0.085, 0.085, 1.06), (sx, -2.16, DECK_Z + 0.53), material='TimberDark', bevel=0.014, seg=2))
        static.append(C.pipe('stair_handrail', [(sx, -3.54, 0.98), (sx, -2.9, 1.36), (sx, -2.16, 2.04)], 0.034, 'Timber'))
        static.append(C.cyl('stair_post_foot', 0.14, 0.10, loc=(sx, -3.54, 0.04), segs=12, material='ConcreteDark', bevel=0.02))

    # ---------- 投币望远镜（右后侧：基座 + 云台 + 双筒 + 投币盒） ----------
    TX, TY = 2.20, 0.90
    static.append(C.cyl('scope_base', 0.20, 0.06, loc=(TX, TY, DECK_Z + 0.03), segs=16, material='Iron', bevel=0.012))
    static.append(C.cyl('scope_pedestal', 0.075, 1.02, loc=(TX, TY, DECK_Z + 0.54), r2=0.06, segs=14, material='SteelDark', bevel=0.008))
    static.append(C.cyl('scope_collar', 0.10, 0.07, loc=(TX, TY, DECK_Z + 1.06), segs=14, material='Steel', bevel=0.01))
    static.append(C.box('scope_yoke', (0.30, 0.09, 0.06), (TX, TY, DECK_Z + 1.12), material='SteelDark', bevel=0.012, seg=2))
    for sx in (-0.11, 0.11):
        static.append(C.box('scope_arm', (0.05, 0.06, 0.22), (TX + sx, TY, DECK_Z + 1.22), material='SteelDark', bevel=0.01, seg=1))
    # 双筒镜身（朝前 -Y，略上仰）
    for sx in (-0.115, 0.115):
        static.append(C.cyl('scope_barrel', 0.085, 0.62, loc=(TX + sx, TY - 0.10, DECK_Z + 1.29), rot=(math.pi / 2 - 0.16, 0, 0),
                            r2=0.098, segs=18, material='Steel', bevel=0.012))
        static.append(C.cyl('scope_eyepiece', 0.045, 0.14, loc=(TX + sx, TY + 0.25, DECK_Z + 1.34), rot=(math.pi / 2 - 0.16, 0, 0),
                            segs=14, material='Rubber', bevel=0.01))
        static.append(C.cyl('scope_lens', 0.072, 0.02, loc=(TX + sx, TY - 0.415, DECK_Z + 1.24), rot=(math.pi / 2 - 0.16, 0, 0),
                            segs=16, material='GlassDark'))
    static.append(C.box('scope_bridge', (0.30, 0.09, 0.05), (TX, TY - 0.12, DECK_Z + 1.33), material='SteelDark', bevel=0.012, seg=1))
    static.append(C.box('scope_coin', (0.14, 0.09, 0.24), (TX + 0.20, TY + 0.06, DECK_Z + 1.24), material='SteelDark', bevel=0.014, seg=2))
    static.append(C.box('scope_coin_slot', (0.02, 0.03, 0.06), (TX + 0.275, TY + 0.03, DECK_Z + 1.28), material='Brass', bevel=0.004, seg=1))

    # ---------- 后侧长凳（靠栏杆）与角部散石 ----------
    bx, by = -1.25, 1.66
    static.append(C.box('bench_seat', (1.75, 0.40, 0.06), (bx, by, DECK_Z + 0.46), material='Timber', bevel=0.014, seg=2))
    static.append(C.box('bench_back', (1.75, 0.06, 0.34), (bx, by + 0.20, DECK_Z + 0.74), rot=(-0.12, 0, 0), material='Timber', bevel=0.012, seg=2))
    for sx in (-0.68, 0.68):
        static.append(C.box('bench_leg', (0.09, 0.36, 0.44), (bx + sx, by, DECK_Z + 0.22), material='TimberDark', bevel=0.012, seg=2))
    K.boulder(static, -4.35, 1.55, z=-0.04, sx=0.55, sy=0.48, sz=0.42, seed=121, material='Rock')
    K.boulder(static, 4.30, -1.25, z=-0.04, sx=0.48, sy=0.42, sz=0.36, seed=122, material='RockDark')
    K.boulder(static, 4.15, 2.10, z=-0.04, sx=0.42, sy=0.36, sz=0.30, seed=123, material='Rock')

    C.join(static, 'OverlookDeck_Static')
    C.asset_meta(theme='camp', role='landmark', archetype='overlook-deck',
                 movable=[], budgetTris=28000)
    C.anchor('Label', (0, 0, 3.35))
    path = C.export_glb(NAME)
    if preview:
        C.render_views(NAME, [
            {'file': 'overlook_deck_hero.png', 'pos': (8.4, -10.6, 5.2), 'target': (0.0, 0.1, 1.45), 'lens': 38},
            {'file': 'overlook_deck_detail.png', 'pos': (5.0, -5.6, 3.4), 'target': (1.4, -0.2, 1.9), 'lens': 46},
        ], sun_az=28, sun_el=40)
    return path
