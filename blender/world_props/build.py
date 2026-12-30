"""构建世界建筑与设施 GLB 资产。

运行（项目根目录）：
  blender --background --python blender/world_props/build.py -- --asset m01
  blender --background --python blender/world_props/build.py -- --all
  blender --background --python blender/world_props/build.py -- --asset m01 --no-preview

每个资产脚本位于 blender/world_props/assets/，导出 GLB 到 assets/world/，
预览图渲染到 docs/previews/world/。
"""
import argparse
import importlib
import os
import sys
import time
import traceback

ROOT = os.path.dirname(os.path.abspath(__file__))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)
ASSETS_DIR = os.path.join(ROOT, 'assets')
if ASSETS_DIR not in sys.path:
    sys.path.insert(0, ASSETS_DIR)

import common  # noqa: E402

# 资产清单：键 -> 模块名（assets/<模块>.py），按构建顺序排列
ASSET_MODULES = [
    ('m01', 'm01_shelter'),
    ('m02', 'm02_pump'),
    ('north_pole', 'north_pole'),
    ('carport', 'pickup_carport'),
    ('service_pole', 'service_pole'),
    ('site', 'site_station'),
    ('brake_board', 'brake_board'),
    ('cabin', 'glamis_cabin'),
    ('arch', 'comp_arch'),
    ('rail_sign', 'rail_sign_board'),
    ('wind_sock', 'wind_sock_mast'),
    ('overlook_frame', 'overlook_frame'),
    ('old_mile', 'old_mile_marker'),
    ('gauge_staff', 'gauge_staff'),
    ('cabin_power', 'cabin_power_kit'),
    ('loop_board', 'loop_board'),
    ('twin_rock', 'twin_rock'),
    ('gap_paddle', 'gap_paddle'),
    ('lookback_frame', 'lookback_frame'),
    ('overlook_deck', 'overlook_deck'),
    ('camper_trailer', 'camper_trailer'),
    ('camp_structures', 'camp_structures'),
    ('trail_sign', 'trail_sign'),
    ('spawn_signpost', 'spawn_signpost'),
    ('utility_pole', 'utility_pole'),
]


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument('--asset', action='append', default=[], help='要构建的资产键，可重复')
    ap.add_argument('--all', action='store_true')
    ap.add_argument('--no-preview', action='store_true')
    args = ap.parse_args(argv)
    keys = set(args.asset)
    todo = []
    for key, modname in ASSET_MODULES:
        if args.all or key in keys or (not keys and not args.all):
            todo.append((key, modname))
    if not todo:
        print('未找到匹配的资产:', keys)
        return 1
    failed = []
    for key, modname in todo:
        t0 = time.time()
        print(f'===== 构建 {key} ({modname}) =====')
        try:
            common.reset()
            mod = importlib.import_module(modname)
            mod.build(preview=not args.no_preview)
            print(f'===== {key} 完成，用时 {time.time() - t0:.1f}s =====')
        except Exception:
            traceback.print_exc()
            failed.append(key)
    if failed:
        print('构建失败:', failed)
        return 1
    return 0


if __name__ == '__main__':
    code = main()
    if code:
        raise SystemExit(code)
