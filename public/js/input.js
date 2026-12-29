// 键盘输入：按键状态、可重绑定动作触发、驾驶输入平滑与现场记录卡关闭。
// 本游戏只支持键盘与鼠标；鼠标视角由相机模块处理。
import { RESERVED_KEYS, actionForKey } from './controls.js';

export function createKeyboardInput({ settings, getAudio, getBinds, isTitleOpen, isMenuOpen, isMapOpen, isBlocked, closeMap, toggleMenu, handleMapKey, actions, getHud, getCar }) {
  const keys = new Set();
  const input = { steer: 0, throttle: 0, brake: 0, interact: false, interactTrigger: false };
  // 现场记录卡 / 横幅的关闭：按下沿优先用于关闭，关闭后必须松开再按才会触发停车交互。
  let prevInteract = false, dismissLatch = false, interactPulse = false;

  function clear() {
    keys.clear();
    input.steer = 0; input.throttle = 0; input.brake = 0;
    input.interact = false; input.interactTrigger = false; interactPulse = false;
    prevInteract = false; dismissLatch = false;
    const car = getCar?.();
    if (car?.input) Object.assign(car.input, { steer: 0, throttle: 0, brake: 0, handbrake: false });
  }

  addEventListener('keydown', (e) => {
    // 渲染故障等锁存状态优先于全部输入层；DOM 恢复按钮不受这里影响。
    if (isBlocked?.()) return;
    // 标题页只允许标题自己的键盘流程（Tab 移焦、Enter/Space 激活），不能把按键透给驾驶或地图。
    if (isTitleOpen?.()) return;
    const binds = getBinds();
    if (!binds) return;
    if (RESERVED_KEYS.includes(e.code)) {
      // 地图打开时 M / Esc 先关地图，不叠加打开暂停菜单。
      if (isMapOpen()) { closeMap(); clear(); e.preventDefault(); return; }
      toggleMenu(); clear(); getAudio().start(); e.preventDefault(); return;
    }
    if (isMenuOpen()) return;
    if (isMapOpen()) {
      // 地图是顶层输入拥有者：它没处理的键也必须在这里终止，绝不回落到驾驶动作。
      if (handleMapKey(e)) e.preventDefault();
      return;
    }
    // 持续按住产生的系统重复事件不重新填回按键集合：切层恢复后必须重新按下。
    if (e.repeat) return;
    keys.add(e.code);
    const act = actionForKey(binds, e.code);
    if (act && (e.code === 'F1' || e.code === 'Space' || e.code.startsWith('Arrow') || e.code === 'Slash' || e.code === 'Tab')) e.preventDefault();
    if (act && !e.repeat) {
      // 交互键按帧消费：即使按下与松开都落在两帧之间，也保留一次按下沿。
      if (act === 'interact') interactPulse = true;
      if (actions[act]) actions[act]();
    }
    getAudio().start();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  // a key released while the window was in the background never sends keyup
  addEventListener('blur', clear);

  function read(dt) {
    if (isBlocked?.()) { clear(); return; }
    if (isTitleOpen?.() || isMenuOpen() || isMapOpen()) {
      clear();
      return;
    }
    const binds = getBinds();
    const hud = getHud();
    const car = getCar();
    const k = (id) => binds[id].keys.some(x => x && keys.has(x));
    const steerT = (k('right') ? 1 : 0) - (k('left') ? 1 : 0);
    const thr = k('throttle') ? 1 : 0;
    const brk = k('brake') ? 1 : 0;
    const hb = k('handbrake');
    // 停车交互按键按帧读取：停车交互控制器自己判断“按下沿”，按住不会重复触发。
    const interactDown = k('interact') || interactPulse;
    interactPulse = false;
    const rate = ((steerT === 0 || Math.sign(steerT) !== Math.sign(input.steer)) ? 9 : 6.5) * settings.steerSens;
    input.steer += Math.max(-rate * dt, Math.min(rate * dt, steerT - input.steer));
    // keyboard throttle ramps in quickly (feathering by tapping still works)
    input.throttle += Math.max(-8 * dt, Math.min(5 * dt, thr - input.throttle));
    input.brake = brk;
    input.interact = interactDown;
    // 现场记录卡与解锁横幅不阻断驾驶：按确认键（interact）即可关闭。
    if (!interactDown) dismissLatch = false;
    else if (!prevInteract && (hud.isRecordCardOpen() || hud.isBannerOpen())) {
      hud.hideRecordCard(); hud.hideBanner();
      dismissLatch = true;
    }
    prevInteract = interactDown;
    input.interactTrigger = interactDown && !dismissLatch;
    Object.assign(car.input, { steer: input.steer, throttle: input.throttle, brake: input.brake, handbrake: hb });
  }

  return { keys, input, read, clear };
}
