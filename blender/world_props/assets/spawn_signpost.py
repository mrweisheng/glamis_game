"""出生点方向路标（spawn_signpost）：一根风化木柱 + 三块带钢支架的方向牌板。

本地坐标：+X 向右、-Y 为正面（三块牌面朝向，对应 Three.js +Z）、+Z 向上，原点在柱脚地面。
三块牌板高 2.72 / 2.16 / 1.60 米，板面 2.55 × 0.45 米（与原程序化路标同位置同尺寸）。
牌面材质分别为 SignFaceA / SignFaceB / SignFaceC，运行时贴各自的“地名 · 距离 方向”画布。
"""
import math
import common as C
import kit as K

NAME = 'spawn_signpost'


def build(preview=True):
    C.std('Steel', 'SteelDark', 'Iron', 'Rust', 'RustDark', 'Cream', 'Orange', 'Yellow',
          'Concrete', 'ConcreteDark', 'Timber', 'TimberDark', 'Stencil', 'White', 'Black',
          'Rock', 'RockDark')
    for m in ('SignFaceA', 'SignFaceB', 'SignFaceC'):
        C.M(m, C.PAL['sign_face'], metallic=0.0, rough=0.75, cloneable=True)
    static = []

    # ---------- 柱脚石墩 + 木柱 + 柱顶雨帽 ----------
    static.append(C.box('footing', (0.54, 0.54, 0.34), (0, 0.02, 0.0), material='ConcreteDark', bevel=0.04, seg=2))
    static.append(C.box('footing_cap', (0.46, 0.46, 0.08), (0, 0.02, 0.20), material='Concrete', bevel=0.02, seg=2))
    static.append(C.box('post', (0.15, 0.15, 3.30), (0, 0.02, 0.24 + 1.65), material='TimberDark', bevel=0.022, seg=2))
    static.append(C.box('post_shoe', (0.20, 0.20, 0.14), (0, 0.02, 0.36), material='Iron', bevel=0.014, seg=2))
    static.append(C.bolt('shoe_bolt', (-0.065, -0.065, 0.36), r=0.016, h=0.03, material='Steel'))
    static.append(C.bolt('shoe_bolt', (0.065, -0.065, 0.36), r=0.016, h=0.03, material='Steel'))
    static.append(C.box('post_band', (0.156, 0.156, 0.24), (0, 0.02, 0.62), material='Orange', bevel=0.008, seg=1))
    static.append(C.box('post_band_c', (0.162, 0.162, 0.05), (0, 0.02, 0.72), material='Cream', bevel=0.006, seg=1))
    static.append(C.lathe('post_cap', [(0.0, 0.0), (0.13, 0.0), (0.15, 0.05), (0.04, 0.12), (0.0, 0.16)],
                          segs=12, loc=(0, 0.02, 3.54), material='RustDark'))
    # 柱身旧挂钉/爬钉
    for i, (hx, hz) in enumerate(((-0.10, 1.15), (0.10, 1.45), (-0.10, 1.75), (0.10, 2.95))):
        static.append(C.bolt('post_peg', (hx, 0.02, hz), r=0.018, h=0.06, rot=(0, math.pi / 2, 0), material='Steel'))

    # ---------- 三块方向牌（每块带轻微偏转） ----------
    boards = [
        (2.72, 0.08, 'SignFaceA'),
        (2.16, -0.06, 'SignFaceB'),
        (1.60, 0.04, 'SignFaceC'),
    ]
    BW, BH = 2.55, 0.45
    for idx, (bz, yaw, face_mat) in enumerate(boards):
        c, s = math.cos(yaw), math.sin(yaw)
        def P(lx, ly):
            """板局部坐标 -> 绕 Z 轴（Blender 竖轴）偏转后的世界 XY。"""
            return (0.10 + lx * c - ly * s, 0.02 + lx * s + ly * c)
        # 背面木板与上下压条、左右钢包角
        for k, (oz, oh, mat) in enumerate(((-0.17, 0.10, 'Timber'), (0.0, 0.045, 'TimberDark'), (0.17, 0.10, 'Timber'))):
            px, py = P(0, 0.085)
            static.append(C.box('board_back', (BW, 0.045, oh), (px, py, bz + oz), rot=(0, 0, yaw), material=mat, bevel=0.008, seg=1))
        for oz in (-BH / 2 + 0.012, BH / 2 - 0.012):
            px, py = P(0, 0.055)
            static.append(C.box('board_trim', (BW + 0.06, 0.075, 0.035), (px, py, bz + oz), rot=(0, 0, yaw), material='SteelDark', bevel=0.008, seg=1))
        for ox in (-BW / 2 + 0.018, BW / 2 - 0.018):
            px, py = P(ox, 0.055)
            static.append(C.box('board_side', (0.04, 0.085, BH), (px, py, bz), rot=(0, 0, yaw), material='SteelDark', bevel=0.008, seg=1))
        # 正面牌面（SignFaceN）
        px, py = P(0, -0.005)
        face = C.box('board_face', (BW - 0.06, 0.024, BH - 0.05), (px, py, bz), rot=(0, 0, yaw), material=face_mat, bevel=0.004, seg=1)
        C.uv_planar_y(face, face_mat)
        static.append(face)
        # 背面钉帽
        for ox in (-0.95, 0.0, 0.95):
            px, py = P(ox, 0.112)
            static.append(C.bolt('board_screw', (px, py, bz), r=0.013, h=0.02, rot=(-math.pi / 2, 0, 0), material='Steel'))
        # 与木柱连接的钢托臂（上下两对）
        for oz in (-0.13, 0.13):
            px, py = P(-0.10, 0.12)
            static.append(C.box('bracket', (0.24, 0.10, 0.055), (px, py, bz + oz), rot=(0, 0, yaw), material='SteelDark', bevel=0.01, seg=1))
            static.append(C.bolt('bracket_bolt', (0.0, 0.085, bz + oz), r=0.016, h=0.03, rot=(math.pi / 2, 0, 0), material='Steel'))

    # 柱旁小石与一盏低矮地标石堆（方便远看认出是路标）
    K.boulder(static, -0.42, -0.28, z=-0.02, sx=0.26, sy=0.22, sz=0.17, seed=601, material='Rock')
    K.boulder(static, 0.44, 0.34, z=-0.02, sx=0.22, sy=0.20, sz=0.15, seed=602, material='RockDark')

    C.join(static, 'SpawnSignpost_Static')
    C.asset_meta(theme='trail-sign', role='landmark', archetype='spawn-signpost', movable=[], budgetTris=6000)
    C.anchor('Label', (0, 0, 3.95))
    path = C.export_glb(NAME)
    if preview:
        C.render_views(NAME, [
            {'file': 'spawn_signpost_hero.png', 'pos': (3.2, -5.2, 3.2), 'target': (0.1, 0.0, 2.15), 'lens': 44},
            {'file': 'spawn_signpost_front.png', 'pos': (0.1, -5.6, 2.2), 'target': (0.1, 0.0, 2.15), 'lens': 46},
        ], sun_az=28, sun_el=40)
    return path
