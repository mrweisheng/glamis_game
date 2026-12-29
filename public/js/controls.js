// 驾驶操作的键位绑定：玩家可以在暂停菜单（M / Esc → 操作与重绑定）里自行改键。
// 每个动作有两个键盘槽位，只保存在本机浏览器里。
// 本游戏不支持手柄，旧存档里遗留的 pad 字段在读取时会被忽略。
import { fmt } from './text.js';

const KEY = 'glamis-bindings-v1';

export const ACTIONS = [
  { id: 'throttle', label: '油门', group: '驾驶' },
  { id: 'brake', label: '刹车 / 倒车', group: '驾驶' },
  { id: 'left', label: '左转', group: '驾驶' },
  { id: 'right', label: '右转', group: '驾驶' },
  { id: 'handbrake', label: '手刹', group: '驾驶' },
  { id: 'shiftUp', label: '升挡', group: '驾驶' },
  { id: 'shiftDown', label: '降挡', group: '驾驶' },
  { id: 'driveMode', label: '切换四驱 4H / 4L', group: '驾驶' },
  { id: 'interact', label: '交互', group: '其他' },
  { id: 'map', label: '探索地图', group: '其他' },
  { id: 'camera', label: '切换视角', group: '其他' },
  { id: 'reset', label: '翻正车身', group: '其他' },
  // 脱困入口：默认不占键位，只能从暂停菜单触发；玩家可自行绑定。
  { id: 'recover', label: '脱困并回到最近稳定位置', group: '其他' },
  { id: 'lights', label: '开关灯条与旗杆灯', group: '其他' },
  { id: 'wheelie', label: '开关防翘头控制', group: '其他' },
  { id: 'assist', label: '开关反打辅助', group: '其他' },
  { id: 'time', label: '时间 / 夜晚', group: '其他' },
  { id: 'hud', label: '隐藏 HUD', group: '其他' },
  { id: 'help', label: '隐藏帮助', group: '其他' },
  { id: 'name', label: '车手名字', group: '其他' },
];

export const DEFAULT_BINDINGS = {
  throttle: { keys: ['KeyW', 'ArrowUp'] },
  brake: { keys: ['KeyS', 'ArrowDown'] },
  left: { keys: ['KeyA', 'ArrowLeft'] },
  right: { keys: ['KeyD', 'ArrowRight'] },
  handbrake: { keys: ['Space', null] },
  shiftUp: { keys: ['KeyE', null] },
  shiftDown: { keys: ['KeyQ', null] },
  driveMode: { keys: ['KeyX', null] },
  interact: { keys: ['KeyF', null] },
  map: { keys: ['Tab', null] },
  camera: { keys: ['KeyC', null] },
  reset: { keys: ['KeyR', null] },
  recover: { keys: [null, null] },
  lights: { keys: ['KeyN', null] },
  wheelie: { keys: ['KeyV', null] },
  assist: { keys: ['KeyG', null] },
  time: { keys: ['KeyT', null] },
  hud: { keys: ['KeyH', null] },
  help: { keys: ['F1', 'Slash'] },
  name: { keys: ['KeyP', null] },
};

// 永远用于打开菜单的按键，避免玩家把自己锁在外面
export const RESERVED_KEYS = ['KeyM', 'Escape'];

const clone = (o) => JSON.parse(JSON.stringify(o));

export function loadBindings() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { s = {}; }
  const b = clone(DEFAULT_BINDINGS);
  const s0 = s && typeof s === 'object' ? s : {};
  for (const id of Object.keys(b)) {
    const v = s0[id];
    if (!v) continue;
    // 只读取键盘槽位；旧存档里的 pad 字段直接忽略
    if (Array.isArray(v.keys)) b[id].keys = [v.keys[0] ?? null, v.keys[1] ?? null];
  }
  return b;
}
export function saveBindings(b) { try { localStorage.setItem(KEY, JSON.stringify(b)); } catch { /* private mode */ } }
export function resetBindings(b) { const d = clone(DEFAULT_BINDINGS); for (const id of Object.keys(d)) b[id] = d[id]; saveBindings(b); }

// 把一个按键放进某个槽位。冲突时优先交换双方按键；若会抹掉其他动作的最后一键则拒绝。
export function assign(b, id, slot, code) {
  if (!b || !b[id]) return { ok: false, conflict: null, moved: null, swapped: false, reason: 'unknownAction' };
  const old = b[id].keys[slot] || null;
  const conflicts = code
    ? Object.entries(b).filter(([other, v]) => other !== id && v.keys.includes(code))
    : [];
  if (conflicts.length) {
    const emptyAfter = conflicts.filter(([, v]) => v.keys.every((k) => !k || k === code)).length;
    if (!old && emptyAfter > 0) {
      return { ok: false, conflict: conflicts[0][0], moved: null, swapped: false, reason: 'lastKey' };
    }
    if (emptyAfter > 1) {
      return { ok: false, conflict: conflicts[1][0], moved: null, swapped: false, reason: 'lastKey' };
    }
  }
  let swapped = false;
  for (const [other, v] of conflicts) {
    const remaining = v.keys.map((k) => (k === code ? null : k));
    if (!remaining.some(Boolean) && old && !swapped) {
      remaining[0] = old;
      swapped = true;
    }
    b[other].keys = remaining;
  }
  b[id].keys[slot] = code || null;
  saveBindings(b);
  return { ok: true, conflict: conflicts[0]?.[0] || null, moved: conflicts[0]?.[0] || null, swapped };
}

export function actionForKey(b, code) {
  for (const [id, v] of Object.entries(b)) if (v.keys.includes(code)) return id;
  return null;
}

const KEY_NAMES = { Space: '空格', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Slash: '/', Backquote: '`', Minus: '-', Equal: '=',
  BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', ShiftLeft: '左 Shift', ShiftRight: '右 Shift',
  ControlLeft: '左 Ctrl', ControlRight: '右 Ctrl', AltLeft: '左 Alt', AltRight: '右 Alt', Enter: '回车', Tab: 'Tab', Backspace: '退格', CapsLock: '大写锁定' };
export function keyName(code) {
  if (!code) return '-';
  if (KEY_NAMES[code]) return KEY_NAMES[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad/.test(code)) return fmt('小键盘 {n}', { n: code.slice(6) });
  return code;
}
