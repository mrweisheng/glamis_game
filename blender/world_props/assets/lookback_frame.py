"""O07 The Wall 边缘：回望退台 + 朝内陆的旧木框 + 压印图样（自然纪念点）。

本地坐标：+X 向右、-Y 为正面、+Z 向上，原点在地面中心。
自然点不设基座、不装灯具、无机构；完成只更新手记与悬浮状态。锚点：Beacon、Label。
"""
import math
import common as C
import kit as K

NAME = 'lookback_frame'


def build(preview=True):
    C.std('Rock', 'RockDark', 'RockCrack', 'Timber', 'TimberDark', 'Iron', 'Rust', 'RustDark',
          'SteelDark', 'Cream', 'Orange', 'Rubber', 'Brass')

    static = []

    # ---------- 岩质退台与散石 ----------
    static.append(C.box('terrace_slab', (2.15, 1.20, 0.18), (0.00, -0.72, 0.03), rot=(0, 0.02, 0), material='RockDark', bevel=0.07, seg=2))
    static.append(C.box('step_stone', (0.98, 0.52, 0.13), (-0.10, -1.48, 0.02), rot=(0, -0.04, 0), material='Rock', bevel=0.05, seg=2))
    K.boulder(static, -1.62, 0.35, z=-0.05, sx=0.72, sy=0.60, sz=0.58, seed=101, material='Rock')
    K.boulder(static, 1.66, 0.48, z=-0.05, sx=0.60, sy=0.52, sz=0.48, seed=102, material='Rock')
    K.boulder(static, 0.20, 1.02, z=-0.05, sx=0.74, sy=0.58, sz=0.46, seed=103, material='RockDark')
    K.boulder(static, -1.30, -1.05, z=0.0, sx=0.26, sy=0.22, sz=0.14, seed=104, material='RockDark')
    K.boulder(static, 1.42, -0.96, z=0.0, sx=0.20, sy=0.18, sz=0.12, seed=105, material='RockDark')

    # ---------- 朝内陆的旧木框（两柱一梁，风化倾斜） ----------
    FX, FY, BASE, TOP = 0.94, 0.34, 0.02, 2.06
    static.append(C.box('post_l', (0.17, 0.17, TOP - BASE + 0.06), (-FX, FY, (TOP + BASE) / 2), rot=(-0.02, 0, 0.035),
                        material='TimberDark', bevel=0.026, seg=2))
    static.append(C.box('post_r', (0.17, 0.17, TOP - BASE - 0.02), (FX, FY, (TOP + BASE) / 2), rot=(0.025, 0, -0.05),
                        material='TimberDark', bevel=0.026, seg=2))
    static.append(C.box('beam', (2.20, 0.18, 0.17), (0, FY, TOP + 0.10), rot=(0, 0, -0.015), material='Timber', bevel=0.026, seg=2))
    # 端部绑扎与锈蚀铁件
    for sx in (-FX, FX):
        static.append(C.box('lash_strap', (0.20, 0.22, 0.07), (sx, FY, TOP + 0.07), material='RustDark', bevel=0.012, seg=1))
        static.append(C.bolt('frame_bolt', (sx, FY - 0.11, TOP + 0.07), r=0.018, h=0.035, rot=(math.pi / 2, 0, 0), material='Iron'))
        static.append(C.box('post_foot', (0.30, 0.30, 0.16), (sx, FY, 0.08), material='RockDark', bevel=0.04, seg=2))
    # 斜撑（一端断开，留在框上）
    static.append(C.box('brace', (0.10, 0.09, 1.22), (-0.36, FY + 0.02, 1.40), rot=(0, -0.80, 0), material='Timber', bevel=0.018, seg=2))
    # 挂在横梁上的断绳
    static.append(C.cable('rope_a', [(0.58, FY - 0.02, TOP + 0.02), (0.54, FY - 0.04, 1.78), (0.60, FY - 0.02, 1.52)], 0.014, 'Rubber'))
    static.append(C.cable('rope_b', [(-0.52, FY - 0.02, TOP + 0.02), (-0.50, FY - 0.05, 1.82), (-0.45, FY - 0.03, 1.66)], 0.014, 'Rubber'))

    # ---------- 压印图样的铭记石（面向来车侧） ----------
    SX, SY, SZ = 0.52, -0.68, 0.50
    static.append(C.box('stamp_stone', (0.84, 0.20, 0.78), (SX, SY, SZ), rot=(0.04, 0, -0.02), material='Rock', bevel=0.08, seg=2))
    FY2 = SY - 0.11
    # 印记外环 + 内环
    static.append(C.torus('stamp_ring_o', 0.216, 0.018, loc=(SX, FY2, SZ + 0.02), rot=(math.pi / 2, 0, 0), material='RockCrack', seg_major=26, seg_minor=6))
    static.append(C.torus('stamp_ring_i', 0.150, 0.012, loc=(SX, FY2, SZ + 0.02), rot=(math.pi / 2, 0, 0), material='RockCrack', seg_major=22, seg_minor=6))
    # 印记中央：指向内陆（左后方）的箭头 + 两道沙脊折线
    static.append(C.box('stamp_arrow', (0.16, 0.012, 0.05), (SX + 0.03, FY2 - 0.004, SZ + 0.02), rot=(0, -0.95, 0), material='RockCrack', bevel=0.003, seg=1))
    static.append(C.box('stamp_arrow_head', (0.05, 0.012, 0.15), (SX - 0.02, FY2 - 0.004, SZ + 0.075), rot=(0, 0.35, 0), material='RockCrack', bevel=0.003, seg=1))
    static.append(C.box('stamp_arrow_head2', (0.05, 0.012, 0.15), (SX - 0.02, FY2 - 0.004, SZ - 0.035), rot=(0, -0.35, 0), material='RockCrack', bevel=0.003, seg=1))
    static.append(C.text('stamp_txt', '回望', size=0.085, loc=(SX, FY2 - 0.006, SZ - 0.16), extrude=0.005, material='RockCrack', cjk=True))
    # 小铜印钉
    static.append(C.cyl('stamp_pin', 0.028, 0.03, loc=(SX - 0.28, FY2, SZ + 0.26), rot=(math.pi / 2, 0, 0), segs=12, material='Brass', bevel=0.006))

    C.join(static, 'LookbackFrame_Static')
    C.asset_meta(theme='natural', role='site', archetype='lookback-frame',
                 movable=[], budgetTris=9000)
    C.anchor('Beacon', (0, 0, 0.04))
    C.anchor('Label', (0, 0, 2.98))
    path = C.export_glb(NAME)
    if preview:
        C.render_views(NAME, [
            {'file': 'lookback_frame_hero.png', 'pos': (4.4, -5.8, 2.8), 'target': (0.0, 0.1, 1.25), 'lens': 42},
            {'file': 'lookback_frame_front.png', 'pos': (0.0, -6.2, 1.8), 'target': (0.0, 0.1, 1.25), 'lens': 44},
        ], sun_az=28, sun_el=40)
    return path
