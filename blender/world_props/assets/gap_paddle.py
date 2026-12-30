"""O06 China Wall 远景：墙脚风口 + 低矮方向桩 + 转动标片。

本地坐标：+X 向右、-Y 为正面、+Z 向上，原点在地面中心。
交互节点：Paddle（带缺角的箭头标片，绕本地 Y 轴转向风口；indicator 角色为低矮校准杆）；
材质节点：CatEye（缺口侧反光片）、LampGlow（低矮状态灯）。现场不立高柱，靠矮石墙缺口与矮桩定位。
"""
import math
import bmesh
import common as C
import kit as K

NAME = 'gap_paddle'


def paddle_prism(parts):
    """带缺角的箭头标片（本地原点在转轴中心，面朝 ±Y）：左上角切角 + 右向箭头。"""
    outline = [(-0.36, 0.19), (0.20, 0.19), (0.20, 0.075), (0.50, 0.075),
               (0.50, -0.075), (0.20, -0.075), (0.20, -0.19), (-0.36, -0.19), (-0.36, 0.11), (-0.28, 0.19)]
    # 去掉重复点，得到 9 个角（左上角切去一角）
    pts = [(-0.36, 0.19), (0.20, 0.19), (0.20, 0.075), (0.50, 0.075), (0.50, -0.075),
           (0.20, -0.075), (0.20, -0.19), (-0.36, -0.19), (-0.36, 0.11)]
    # 插回切角顶点，形成真正的斜切
    pts.insert(1, (-0.28, 0.19))
    pts.append((-0.36, 0.11))
    pts = [(-0.36, 0.19), (-0.28, 0.19)][0:0] + [(-0.36, 0.11), (-0.28, 0.19), (0.20, 0.19), (0.20, 0.075), (0.50, 0.075),
                                                  (0.50, -0.075), (0.20, -0.075), (0.20, -0.19), (-0.36, -0.19)]
    thickness = 0.036
    bm = bmesh.new()
    front = [bm.verts.new((px, -thickness / 2, pz)) for (px, pz) in pts]
    back = [bm.verts.new((px, thickness / 2, pz)) for (px, pz) in pts]
    bm.faces.new(front)
    bm.faces.new(list(reversed(back)))
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((front[i], back[i], back[j], front[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    parts.append(C._mesh_obj('paddle_body', bm, 'SteelDark', uv_tile=0.8, shade_angle=35))
    # 正面：奶油漆面板 + 斜向反光条（缺口侧）
    parts.append(C.box('paddle_face', (0.42, 0.016, 0.24), (-0.10, -thickness / 2 - 0.006, 0), material='Cream', bevel=0.006, seg=1))
    for k in range(3):
        parts.append(C.box('paddle_chevron', (0.085, 0.014, 0.26), (-0.22 + k * 0.12, -thickness / 2 - 0.014, 0),
                           rot=(0, 0.62, 0), material='CatEye', bevel=0.004, seg=1))
    parts.append(C.box('paddle_notch_mark', (0.12, 0.03, 0.05), (-0.30, -thickness / 2 - 0.012, 0.145), rot=(0, 0.78, 0),
                       material='Orange', bevel=0.005, seg=1))
    # 背面加强筋与铆钉
    parts.append(C.box('paddle_back_rib', (0.62, 0.03, 0.06), (-0.02, thickness / 2 + 0.01, 0), material='Iron', bevel=0.008, seg=1))
    parts.append(C.cyl('paddle_hub', 0.085, 0.12, loc=(0, 0, 0), rot=(math.pi / 2, 0, 0), segs=16, material='Iron', bevel=0.012))


def build(preview=True):
    C.std('Steel', 'SteelDark', 'Iron', 'Rust', 'RustDark', 'Cream', 'Orange', 'Yellow',
          'ConcreteDark', 'Timber', 'TimberDark', 'Stencil', 'White', 'Black',
          'Rubber', 'CatEye', 'Rock', 'RockDark', 'LampGlow')

    static = []
    # 墙脚压实地面（低矮、半埋，不抢自然墙轮廓）
    static.append(C.box('apron', (3.2, 2.0, 0.22), (0, 0.35, -0.06), material='ConcreteDark', bevel=0.05, seg=2))

    # ---------- 残墙与缺口：一列矮石墩，中间偏左留出风口 ----------
    wall_rocks = [(-1.42, 0.92, 0.56, 0.42, 0.50, 111, 'Rock'), (-0.82, 0.95, 0.62, 0.44, 0.58, 112, 'RockDark'),
                  # 缺口留在 x≈-0.15 处
                  (0.52, 0.94, 0.58, 0.42, 0.52, 113, 'Rock'), (1.10, 0.90, 0.60, 0.40, 0.44, 114, 'RockDark'),
                  (1.66, 0.98, 0.46, 0.36, 0.34, 115, 'Rock')]
    for (bx, by, sx, sy, sz, seed, mat) in wall_rocks:
        K.boulder(static, bx, by, z=0.02, sx=sx, sy=sy, sz=sz, seed=seed, material=mat)
    # 缺口两侧的橙色标片（低矮）
    K.marker_stake(static, -0.34, 0.74, ground=0.06, h=0.62)
    K.marker_stake(static, 0.14, 0.78, ground=0.06, h=0.58)

    # ---------- 低矮方向桩 + 转动标片 ----------
    PX, PY, PZ = 0.0, 0.22, 1.08
    static.append(C.box('post_base', (0.42, 0.42, 0.26), (PX, PY, 0.09), material='ConcreteDark', bevel=0.03, seg=2))
    static.append(C.box('post', (0.13, 0.13, 1.16), (PX, PY, 0.22 + 0.58), material='TimberDark', bevel=0.02, seg=2))
    static.append(C.box('post_band', (0.142, 0.142, 0.16), (PX, PY, 0.56), material='Orange', bevel=0.014, seg=1))
    static.append(C.box('post_band_c', (0.146, 0.146, 0.05), (PX, PY, 0.68), material='Cream', bevel=0.01, seg=1))
    static.append(C.box('post_cap', (0.18, 0.18, 0.04), (PX, PY, 1.40), material='SteelDark', bevel=0.012, seg=1))
    # 固定支架与转轴
    static.append(C.box('paddle_yoke', (0.10, 0.30, 0.08), (PX, PY - 0.10, 1.33), material='SteelDark', bevel=0.012, seg=1))
    static.append(C.cyl('paddle_axle', 0.028, 0.46, loc=(PX, PY - 0.16, PZ), segs=12, material='Steel', bevel=0.004))
    paddle_parts = []
    paddle_prism(paddle_parts)
    C.make_node('Paddle', paddle_parts, loc=(PX, PY - 0.16, PZ))

    # ---------- 低照度状态灯（装在矮桩顶部，不立高杆） ----------
    _, metal, _ = C.lamp_fixture('site_lamp', (PX, PY, 1.40), kind='beacon', material='LampGlow', scale=0.86)
    static.extend(metal)

    # ---------- 碎石与小标桩 ----------
    K.traffic_cone(static, -1.22, -0.55, ground=0.05)
    K.marker_stake(static, 1.32, -0.48, ground=0.05, h=0.52)
    K.boulder(static, 1.62, 0.12, z=0.02, sx=0.30, sy=0.26, sz=0.18, seed=116, material='Rock')
    K.boulder(static, -1.66, -0.10, z=0.02, sx=0.24, sy=0.20, sz=0.14, seed=117, material='RockDark')

    C.join(static, 'GapPaddle_Static')
    C.asset_meta(theme='trail-sign', role='site', archetype='gap-paddle',
                 movable=['Paddle'], budgetTris=8500)
    C.anchor('Beacon', (0, 0, 0.04))
    C.anchor('Glow_0', (PX, PY, 1.40 + 0.24))
    C.anchor('Label', (0, 0, 2.95))
    path = C.export_glb(NAME)
    if preview:
        C.render_views(NAME, [
            {'file': 'gap_paddle_hero.png', 'pos': (4.4, -5.6, 2.8), 'target': (0.0, 0.35, 1.0), 'lens': 42},
            {'file': 'gap_paddle_front.png', 'pos': (0.0, -6.0, 1.7), 'target': (0.0, 0.35, 1.0), 'lens': 44},
        ], sun_az=28, sun_el=40)
    return path
