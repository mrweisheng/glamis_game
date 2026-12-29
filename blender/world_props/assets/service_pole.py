"""北杆检修线支杆：小截面钢杆 + 针式绝缘子 + 挑臂照明灯（LampShelter 灯罩）。

本地坐标：原点在地面中心、+Z 向上；杆顶绝缘子顶面在本地高度 2.70 米，
游戏里按 (topY - baseY) / 2.70 做 Y 向缩放，使电缆端点准确落在绝缘子顶部。
"""
import math
import common as C

NAME = 'service_pole'
TOP_LOCAL = 2.70


def build(preview=True):
    C.std('Steel', 'SteelDark', 'Iron', 'Rust', 'Cream', 'Orange', 'Concrete', 'ConcreteDark',
          'Rubber', 'Ceramic', 'LampShelter', 'Stencil')

    parts = []
    # 混凝土基础与地脚
    parts.append(C.cyl('svc_found', 0.17, 0.34, loc=(0, 0, 0.05), segs=16, material='ConcreteDark', bevel=0.02))
    parts.append(C.cyl('svc_found_top', 0.14, 0.06, loc=(0, 0, 0.22), segs=16, material='Concrete', bevel=0.012))
    # 锥形钢杆
    parts.append(C.cyl('svc_pole', 0.07, 2.36, loc=(0, 0, 0.18 + 1.18), r2=0.048, segs=18, material='Steel', bevel=0.006))
    # 顶部针式绝缘子（高度 2.52 -> 2.70）
    parts.append(C.cyl('svc_pin', 0.026, 0.10, loc=(0, 0, 2.55), segs=10, material='SteelDark'))
    prof = [(0.0, 0.0), (0.045, 0.0), (0.05, 0.018), (0.075, 0.04), (0.088, 0.055), (0.055, 0.078),
            (0.05, 0.088), (0.082, 0.11), (0.092, 0.128), (0.058, 0.15), (0.048, 0.16), (0.06, 0.18), (0.0, 0.185)]
    parts.append(C.lathe('svc_insul', prof, segs=16, loc=(0, 0, 2.515), material='Ceramic'))
    parts.append(C.cyl('svc_cap', 0.03, 0.035, loc=(0, 0, 2.70), segs=10, material='Steel', bevel=0.006))
    # 反光警示带
    parts.append(C.cyl('svc_band', 0.066, 0.24, loc=(0, 0, 0.62), segs=18, material='Orange', bevel=0.006))
    parts.append(C.cyl('svc_band_c', 0.068, 0.05, loc=(0, 0, 0.72), segs=18, material='Cream', bevel=0.004))
    # 挑臂照明灯（朝 +X 一侧挑出，灯罩 LampShelter）
    parts.append(C.pipe('svc_arm', [(0.01, 0, 2.20), (0.16, 0, 2.36), (0.32, 0, 2.30), (0.36, 0, 2.16)], 0.024, 'SteelDark'))
    lens, metal, _ = C.lamp_fixture('svc_lamp', (0.36, 0, 2.02), kind='yard', material='LampShelter', scale=0.86)
    parts.extend(metal)
    # 检修小箱与线管
    parts.append(C.box('svc_jbox', (0.16, 0.11, 0.24), (-0.02, -0.085, 1.46), material='SteelDark', bevel=0.015, seg=1))
    parts.append(C.box('svc_jbox_lid', (0.13, 0.02, 0.19), (-0.02, -0.148, 1.46), material='Iron', bevel=0.006, seg=1))
    parts.append(C.pipe('svc_conduit', [(0.03, -0.05, 1.60), (0.06, -0.04, 1.86), (0.09, -0.02, 2.10)], 0.016, 'Steel'))
    parts.append(C.pipe('svc_conduit_dn', [(-0.04, -0.06, 1.34), (-0.07, -0.05, 0.86), (-0.08, -0.04, 0.36)], 0.016, 'Steel'))
    parts.append(C.cyl('svc_clamp', 0.064, 0.045, loc=(0, 0, 1.90), segs=16, material='Iron', bevel=0.006))

    C.join(parts, 'ServicePole_Static')
    C.asset_meta(theme='utility', role='connector', archetype='service-pole',
                 movable=[], budgetTris=6000)
    C.anchor('Top', (0, 0, TOP_LOCAL))
    C.anchor('Glow_0', (0.36, 0, 2.05))
    C.export_glb(NAME)
    if preview:
        views = [
            {'file': 'service_pole_hero.png', 'pos': (2.6, -3.4, 1.9), 'target': (0.1, 0.0, 1.35), 'lens': 44},
        ]
        C.render_views(NAME, views, sun_az=28, sun_el=42)
