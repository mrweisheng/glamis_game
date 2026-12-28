import test from 'node:test';
import assert from 'node:assert/strict';
import { SURFACE_ZONES, SURFACE_ZONE_IDS, createWorldSurfaceMap } from '../public/js/world-zones.js';
import { SURFACE_IDS, SURFACE_TYPES, SURFACE_TRANSITION } from '../public/js/surface-map.js';
import { MISSION_BY_ID } from '../public/js/mission-data.js';

test('地表区域：只使用五种地表类型，且每种至少布置一处', () => {
  for (const zone of SURFACE_ZONES) {
    assert.ok(SURFACE_IDS.includes(zone.type), `${zone.id} 使用了未知地表 ${zone.type}`);
    assert.ok(['circle', 'box', 'corridor'].includes(zone.shape));
  }
  const types = new Set(SURFACE_ZONES.map((z) => z.type));
  for (const type of SURFACE_IDS) {
    if (type === SURFACE_TYPES.SAND) continue; // 沙地是全图默认基底
    assert.ok(types.has(type), `缺少 ${type} 区域布置`);
  }
  assert.equal(new Set(SURFACE_ZONE_IDS).size, SURFACE_ZONES.length);
});

test('地表区域：出生点保持沙地，任务现场落在对应材质上', () => {
  const map = createWorldSurfaceMap();
  assert.equal(map.query(940, -800).type, SURFACE_TYPES.SAND);

  const rock = map.query(MISSION_BY_ID.M06.interaction.point.x, MISSION_BY_ID.M06.interaction.point.z);
  assert.equal(rock.type, SURFACE_TYPES.BARE_ROCK);

  const wash = map.query(MISSION_BY_ID.O02.interaction.point.x, MISSION_BY_ID.O02.interaction.point.z);
  assert.ok([SURFACE_TYPES.GRAVEL, SURFACE_TYPES.WASH_HARDPAN].includes(wash.type));

  const road = map.query(MISSION_BY_ID.O01.interaction.point.x, MISSION_BY_ID.O01.interaction.point.z);
  assert.equal(road.type, SURFACE_TYPES.COMPACTED_ROAD);
});

test('地表区域：材质切换在 0.1～0.3 s 内平滑过渡，沙地参数保持基准', () => {
  const map = createWorldSurfaceMap();
  assert.ok(map.transitionSec >= SURFACE_TRANSITION.minSec && map.transitionSec <= SURFACE_TRANSITION.maxSec);
  const sand = map.query(940, -800).params;
  assert.equal(sand.gripLong, 1);
  assert.equal(sand.sinkage, 1);
  assert.equal(sand.rollingResistance, 1);

  const rock = MISSION_BY_ID.M06.interaction.point;
  map.snap(map.query(940, -800));
  map.update(0.05, rock.x, rock.z);
  const mid = map.getCurrent();
  assert.equal(mid.transitioning, true);
  assert.ok(mid.params.gripLong > 1 && mid.params.gripLong < 1.22);
  for (let i = 0; i < 10; i++) map.update(0.05, rock.x, rock.z);
  const done = map.getCurrent();
  assert.equal(done.transitioning, false);
  assert.equal(done.type, SURFACE_TYPES.BARE_ROCK);
  assert.ok(done.params.sinkage < 0.05);
});
