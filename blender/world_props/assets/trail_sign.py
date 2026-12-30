"""荒漠大型地标路牌（trail_sign）：双木柱 + 钢框木背板 + 画布牌面。

本地坐标：+X 向右、-Y 为正面（牌面朝向，对应 Three.js +Z）、+Z 向上，原点在双柱中心地面。
标准板面 4.4 × 1.9 米、板心高 3.0 米；运行时按宽度等比缩放并给 SignFace 贴各自标题画布
（替代 landmarks.js 里 makeSign 的盒拼木柱牌）。
牌面朝正面单面贴图，背面为风化木板 + 交叉钢拉杆，适合从各方向辨认牌背轮廓。
"""
import math
import common as C
import kit as K

NAME = 'trail_sign'


def build(preview=True):
    C.std('Steel', 'SteelDark', 'Iron', 'Rust', 'RustDark', 'Cream', 'Orange', 'Yellow',
          'Concrete', 'ConcreteDark', 'Timber', 'TimberDark', 'Stencil', 'White', 'Black',
          'SignFace', 'Rock', 'RockDark')
    static = []
    POST_X = 1.42
    BW, BH, BZ = 4.4, 1.9, 3.0

    # ---------- 混凝土柱墩 + 木柱 ----------
    for sx in (-POST_X, POST_X):
        static.append(C.box('footing', (0.66, 0.66, 0.52), (sx, 0.12, 0.02), material='ConcreteDark', bevel=0.04, seg=2))
        static.append(C.box('footing_cap', (0.56, 0.56, 0.10), (sx, 0.12, 0.30), material='Concrete', bevel=0.025, seg=2))
        static.append(C.box('post', (0.20, 0.20, 3.55), (sx, 0.12, 0.34 + 1.775), material='TimberDark', bevel=0.026, seg=2))
        static.append(C.box('post_shoe', (0.26, 0.26, 0.16), (sx, 0.12, 0.56), material='Iron', bevel=0.016, seg=2))
        for bx in (-0.085, 0.085):
            static.append(C.bolt('shoe_bolt', (sx + bx, 0.02, 0.56), r=0.018, h=0.03, material='Steel'))
            static.append(C.bolt('shoe_bolt', (sx + bx, 0.22, 0.56), r=0.018, h=0.03, material='Steel'))
        # 柱脚警示环（褪色橙）
        static.append(C.box('post_band', (0.206, 0.206, 0.26), (sx, 0.12, 0.86), material='Orange', bevel=0.01, seg=1))
        static.append(C.box('post_band_c', (0.212, 0.212, 0.06), (sx, 0.12, 0.96), material='Cream', bevel=0.008, seg=1))
        # 后侧斜拉杆 + 地锚
        anchor_y = 1.18
        static.append(C.pipe('back_stay', [(sx, 0.24, 2.05), (sx, 0.72, 1.12), (sx, anchor_y, 0.16)], 0.036, 'SteelDark', resolution=8))
        static.append(C.box('stay_anchor', (0.42, 0.42, 0.34), (sx, anchor_y, -0.08), material='ConcreteDark', bevel=0.03, seg=2))
        static.append(C.box('stay_eye', (0.08, 0.18, 0.06), (sx, anchor_y, 0.12), material='Iron', bevel=0.012, seg=1))
        static.append(C.bolt('stay_pin', (sx, anchor_y, 0.17), r=0.022, h=0.12, material='Steel'))
        static.append(C.box('stay_clamp', (0.24, 0.06, 0.10), (sx, 0.26, 2.02), material='Iron', bevel=0.012, seg=1))
        for bz in (1.99, 2.06):
            static.append(C.bolt('stay_clamp_bolt', (sx, 0.30, bz), r=0.015, h=0.03, rot=(math.pi / 2, 0, 0), material='Steel'))

    # ---------- 牌背横梁（钢槽）+ 竖撑 ----------
    for bz in (2.18, 3.0, 3.82):
        static.append(C.box('back_rail', (4.18, 0.07, 0.10), (0, 0.21, bz), material='SteelDark', bevel=0.012, seg=2))
    for sx in (-1.42, 0.0, 1.42):
        static.append(C.box('back_stud', (0.07, 0.06, 1.74), (sx, 0.225, BZ), material='SteelDark', bevel=0.01, seg=1))
    # 背面交叉钢拉杆（X 形，带花篮螺栓）
    static.append(C.pipe('cross_stay', [(-1.92, 0.26, 2.16), (0, 0.27, 3.0), (1.92, 0.26, 3.84)], 0.02, 'Steel', resolution=6))
    static.append(C.pipe('cross_stay', [(1.92, 0.26, 2.16), (0, 0.27, 3.0), (-1.92, 0.26, 3.84)], 0.02, 'Steel', resolution=6))
    static.append(C.torus('turnbuckle', 0.065, 0.022, loc=(0, 0.27, BZ), rot=(math.pi / 2, 0, 0), material='Iron', seg_major=12, seg_minor=6))

    # ---------- 牌体：钢边框 + 背面风化木板 + 正面画布 ----------
    # 钢边框（四周，包住木板与牌面）
    static.append(C.box('frame_top', (BW + 0.10, 0.20, 0.085), (0, 0.10, BZ + BH / 2 - 0.042), material='SteelDark', bevel=0.016, seg=2))
    static.append(C.box('frame_bot', (BW + 0.10, 0.20, 0.085), (0, 0.10, BZ - BH / 2 + 0.042), material='SteelDark', bevel=0.016, seg=2))
    for sx in (-BW / 2 + 0.042, BW / 2 - 0.042):
        static.append(C.box('frame_side', (0.085, 0.20, BH), (sx, 0.10, BZ), material='SteelDark', bevel=0.016, seg=2))
    # 背面木板（5 条横向风化板，留缝）
    for i in range(5):
        pz = BZ - BH / 2 + 0.13 + i * (BH - 0.26) / 4
        mat = 'Timber' if i % 2 == 0 else 'TimberDark'
        static.append(C.box('back_plank', (BW - 0.14, 0.045, 0.32), (0, 0.085, pz), material=mat, bevel=0.008, seg=1))
        for sx in (-1.78, -0.6, 0.6, 1.78):
            static.append(C.bolt('plank_screw', (sx, 0.11, pz), r=0.014, h=0.02, rot=(math.pi / 2, 0, 0), material='Steel'))
    # 正面画布（SignFace，运行时贴标题/副标题画布）
    front = C.box('sign_front', (BW - 0.22, 0.028, BH - 0.22), (0, -0.015, BZ), material='SignFace', bevel=0.004, seg=1)
    C.uv_planar_y(front, 'SignFace')
    static.append(front)
    # 边框铆钉（正面四周）
    for sx in (-BW / 2 + 0.14, -BW * 0.25, 0.0, BW * 0.25, BW / 2 - 0.14):
        for sz in (BZ - BH / 2 + 0.05, BZ + BH / 2 - 0.05):
            static.append(C.bolt('frame_rivet', (sx, 0.0, sz), r=0.018, h=0.03, rot=(math.pi / 2, 0, 0), material='Steel'))
    # 牌顶小压条（防雨檐，略前伸）
    static.append(C.box('top_drip', (BW + 0.16, 0.24, 0.05), (0, 0.06, BZ + BH / 2 + 0.035), material='RustDark', bevel=0.012, seg=1))

    # 基座散石
    K.boulder(static, -2.05, 0.55, z=-0.04, sx=0.40, sy=0.34, sz=0.28, seed=511, material='Rock')
    K.boulder(static, 2.12, 0.78, z=-0.04, sx=0.32, sy=0.28, sz=0.22, seed=512, material='RockDark')
    K.boulder(static, 1.92, -0.55, z=-0.02, sx=0.24, sy=0.20, sz=0.16, seed=513, material='Rock')

    C.join(static, 'TrailSign_Static')
    C.asset_meta(theme='trail-sign', role='landmark', archetype='trail-signboard', movable=[], budgetTris=13000)
    C.anchor('Label', (0, 0, 4.35))
    path = C.export_glb(NAME)
    if preview:
        C.render_views(NAME, [
            {'file': 'trail_sign_hero.png', 'pos': (5.6, -9.4, 4.4), 'target': (0.0, 0.0, 2.35), 'lens': 40},
            {'file': 'trail_sign_back.png', 'pos': (-4.8, 8.4, 4.0), 'target': (0.0, 0.0, 2.3), 'lens': 42},
        ], sun_az=28, sun_el=40)
    return path
