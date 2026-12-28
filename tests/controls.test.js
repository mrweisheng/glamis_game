import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTIONS, DEFAULT_BINDINGS, RESERVED_KEYS,
  loadBindings, actionForKey, assign, keyName,
} from '../public/js/controls.js';

function withStorage(initial) {
  const store = new Map(Object.entries(initial || {}));
  globalThis.localStorage = {
    getItem: (k) => store.has(k) ? store.get(k) : null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
  return store;
}

test('控制：默认键位包含新增的交互/地图/四驱动作并保留翻正/视角/灯光', () => {
  assert.deepEqual(DEFAULT_BINDINGS.interact, { keys: ['KeyF', null] });
  assert.deepEqual(DEFAULT_BINDINGS.map, { keys: ['Tab', null] });
  assert.deepEqual(DEFAULT_BINDINGS.driveMode, { keys: ['KeyX', null] });
  assert.deepEqual(DEFAULT_BINDINGS.reset, { keys: ['KeyR', null] });
  assert.deepEqual(DEFAULT_BINDINGS.camera, { keys: ['KeyC', null] });
  assert.deepEqual(DEFAULT_BINDINGS.lights, { keys: ['KeyN', null] });
  assert.equal('teleport' in DEFAULT_BINDINGS, false);
  assert.equal(ACTIONS.some((a) => a.id === 'teleport'), false);
  // 只保留键盘槽位，不支持手柄
  for (const v of Object.values(DEFAULT_BINDINGS)) assert.equal('pad' in v, false);
});

test('控制：默认绑定没有冲突，菜单保留键不会被占用', () => {
  const usedKeys = new Set();
  for (const [id, v] of Object.entries(DEFAULT_BINDINGS)) {
    for (const code of v.keys.filter(Boolean)) {
      assert.equal(usedKeys.has(code), false, `${id} 重复使用键盘键 ${code}`);
      usedKeys.add(code);
      assert.equal(RESERVED_KEYS.includes(code), false, `${id} 占用了保留键 ${code}`);
    }
  }
});

test('控制：旧存档中的 teleport 与手柄字段被清理，新动作可保存和读取', () => {
  withStorage({
    'glamis-bindings-v1': JSON.stringify({
      teleport: { keys: ['KeyL', null], pad: [null, null] },
      interact: { keys: ['KeyT', null], pad: ['b2', null] },
    }),
  });
  const b = loadBindings();
  assert.equal('teleport' in b, false);
  assert.deepEqual(b.interact, { keys: ['KeyT', null] });
  assert.equal(actionForKey(b, 'KeyT'), 'interact');
  assert.equal(actionForKey(b, 'KeyL'), null);
  assert.equal(actionForKey(b, 'KeyF'), null);
});

test('控制：分配新按键会释放其他动作上的同一输入', () => {
  withStorage({});
  const b = loadBindings();
  const moved = assign(b, 'interact', 0, 'KeyC');
  assert.equal(moved, 'camera');
  assert.equal(b.interact.keys[0], 'KeyC');
  assert.equal(b.camera.keys[0], null);
  const saved = JSON.parse(globalThis.localStorage.getItem('glamis-bindings-v1'));
  assert.equal(saved.interact.keys[0], 'KeyC');
  assert.equal(saved.camera.keys[0], null);
});

test('控制：键名可读并显示为中文', () => {
  assert.equal(keyName('KeyF'), 'F');
  assert.equal(keyName('Tab'), 'Tab');
  assert.equal(keyName('Space'), '空格');
  assert.equal(keyName('Numpad5'), '小键盘 5');
  assert.equal(keyName(null), '-');
});
