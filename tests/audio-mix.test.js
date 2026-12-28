import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  SAND_SOUND_BASELINE, VOICE_PROFILES, engineVoiceProfile, surfaceSoundParams,
} from '../public/js/audio-mix.js';
import { SURFACE_PARAMS, SURFACE_TYPES, blendSurfaceParams } from '../public/js/surface-map.js';

const SAND = SURFACE_PARAMS[SURFACE_TYPES.SAND];

test('沙地车与沙地地表等于现有基线，不因皮卡与地表接入而改变', () => {
  const voice = engineVoiceProfile('sandrail');
  assert.equal(voice, VOICE_PROFILES.sandrail);
  assert.equal(voice.useSamples, true);
  assert.equal(voice.refRpm, 7500);
  assert.equal(voice.pulsesPerRev, 4);
  for (const key of ['lowpassScale', 'gain', 'whine', 'lope', 'thumpPitch', 'thumpDecay', 'clunkGain']) {
    assert.equal(voice[key], 1, `沙地车 ${key} 必须保持 1`);
  }
  assert.equal(voice.lowRpmBoost, 0);
  assert.deepEqual(surfaceSoundParams(SAND), { ...SAND_SOUND_BASELINE });
});

test('皮卡音色与沙地车可辨，且不靠单纯提高音量', () => {
  const sand = engineVoiceProfile('sandrail');
  for (const mode of ['4H', '4L', null]) {
    const pickup = engineVoiceProfile('pickup', mode);
    assert.equal(pickup.useSamples, false, '皮卡不使用沙地车采样');
    assert.ok(pickup.pulsesPerRev < sand.pulsesPerRev, '皮卡脉冲更少、音调更低');
    assert.ok(pickup.lowpassScale < sand.lowpassScale, '皮卡更闷更克制');
    assert.ok(pickup.whine < sand.whine, '皮卡没有机械增压啸叫');
    assert.ok(pickup.thumpPitch < sand.thumpPitch, '皮卡车身闷响更沉');
    assert.ok(pickup.gain <= sand.gain, '不得靠提高音量制造差异');
  }
});

test('4L 比 4H 低转扭矩声更明显，切换档位不改变物理', () => {
  const high = engineVoiceProfile('pickup', '4H');
  const low = engineVoiceProfile('pickup', '4L');
  assert.ok(low.lowRpmBoost > high.lowRpmBoost);
  assert.ok(low.lowpassScale < high.lowpassScale);
  assert.ok(low.clunkGain >= high.clunkGain);
  assert.equal(engineVoiceProfile('pickup', '4h'), high, '模式大小写不敏感');
  assert.equal(engineVoiceProfile('pickup', 'unknown'), high, '未知模式回落到 4H');
});

test('五种地表的听感可区分：砾石最碎、裸岩最硬、压实路沙声最少', () => {
  const road = surfaceSoundParams(SURFACE_PARAMS[SURFACE_TYPES.COMPACTED_ROAD]);
  const gravel = surfaceSoundParams(SURFACE_PARAMS[SURFACE_TYPES.GRAVEL]);
  const rock = surfaceSoundParams(SURFACE_PARAMS[SURFACE_TYPES.BARE_ROCK]);
  const hardpan = surfaceSoundParams(SURFACE_PARAMS[SURFACE_TYPES.WASH_HARDPAN]);
  const sand = surfaceSoundParams(SAND);

  // 颗粒敲击：砾石最明显，裸岩几乎没有沙声。
  assert.ok(gravel.grit > hardpan.grit && hardpan.grit > road.grit);
  assert.ok(rock.grit < sand.grit);
  // 喷沙与扬沙：硬地明显更少。
  for (const s of [road, gravel, rock, hardpan]) {
    assert.ok(s.spray < sand.spray);
    assert.ok(s.roost < sand.roost);
  }
  assert.ok(rock.spray <= road.spray);
  // 悬挂冲击：裸岩最清楚。
  assert.ok(rock.thump > gravel.thump && gravel.thump > sand.thump);
  assert.ok(rock.thumpPitch > sand.thumpPitch);
  // 硬地才有连续滚动声，沙地为 0。
  assert.equal(sand.roll, 0);
  for (const s of [road, gravel, rock, hardpan]) assert.ok(s.roll > 0);
  // 冲沟硬底介于压实路与砾石之间。
  assert.ok(hardpan.grit > road.grit && hardpan.grit < gravel.grit);
});

test('材质过渡期间听感连续变化，不跳变', () => {
  const gravel = SURFACE_PARAMS[SURFACE_TYPES.GRAVEL];
  const sandOut = surfaceSoundParams(SAND);
  const gravelOut = surfaceSoundParams(gravel);
  let prev = sandOut;
  for (const t of [0.25, 0.5, 0.75, 1]) {
    const cur = surfaceSoundParams(blendSurfaceParams(SAND, gravel, t));
    for (const key of Object.keys(SAND_SOUND_BASELINE)) {
      assert.ok(Number.isFinite(cur[key]));
      // 0.1～0.3 s 的过渡里每一步的变化都必须平缓，不能突然换声。
      assert.ok(Math.abs(cur[key] - prev[key]) <= 0.6, `${key} 在过渡中跳变`);
    }
    prev = cur;
  }
  assert.deepEqual(surfaceSoundParams(blendSurfaceParams(SAND, gravel, 0)), sandOut);
  for (const key of Object.keys(SAND_SOUND_BASELINE)) {
    assert.ok(Math.abs(prev[key] - gravelOut[key]) < 1e-9, `${key} 过渡终点应等于砾石地表`);
  }
});

test('缺失或异常的地表参数回落到沙地基准', () => {
  for (const bad of [undefined, null, {}, { sinkage: NaN, dust: 'x', roughness: null }]) {
    const out = surfaceSoundParams(bad);
    assert.deepEqual(out, { ...SAND_SOUND_BASELINE });
  }
});
