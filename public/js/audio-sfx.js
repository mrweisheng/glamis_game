// 一次性合成音效总线：四驱切换、停车交互、任务、解锁、节点扩散、切车、脱困与界面提示音。
// 全部用 WebAudio 合成，不新增音频资产；与发动机共用 audio.js 的 AudioContext，音量跟随设置页的 volume。
// 口径（音频方向包-v2.md）：
// - 按下后 100 ms 内必须有反馈：所有音效的起音都在同一帧内开始。
// - 取消没有惩罚音：只停止过程声，不播放失败音。
// - 世界暂停（菜单 / 地图打开）时不播放世界音效，只保留界面提示音。
import { audioContext } from './audio.js';

const LOOP_GAIN = 0.14;
// 同名音效的最小间隔（毫秒）：连续触发时错峰，避免机械重复。
const MIN_GAP_MS = { 'ui.move': 25, 'ui.step': 25, default: 40 };
const clamp = (v, lo, hi) => (v < lo ? lo : (v > hi ? hi : v));

// 各主题站点的过程声底色（variant -> 振荡器/滤波/噪声参数）：
// 只改波形、基频与噪声频段，保持 100 ms 内起音、时长由现场进度决定，不新增音频资产。
const LOOP_PROFILES = {
  M01: { type: 'triangle', f: 74, lp: 520, nf: 1800, nq: 2.2, ng: 0.35, lvl: 1.05 }, // 翻片绞盘与棘轮摩擦
  M02: { type: 'sawtooth', f: 46, lp: 300, nf: 820, nq: 1.1, ng: 0.62, lvl: 1.18 },   // 泵机低转与水锤
  M03: { type: 'triangle', f: 55, lp: 380, nf: 1400, nq: 1.8, ng: 0.42, lvl: 1.05 },  // 闸刀与继电器低频
  M04: { type: 'square', f: 66, lp: 420, nf: 2100, nq: 2.4, ng: 0.45, lvl: 0.95 },    // 锁销与木牌转动
  M05: { type: 'sawtooth', f: 52, lp: 360, nf: 1150, nq: 0.9, ng: 0.75, lvl: 1.12 },  // 绞盘与风袋布抖
  M06: { type: 'triangle', f: 82, lp: 480, nf: 2600, nq: 3.0, ng: 0.35, lvl: 0.92 },  // 方位盘黄铜棘轮
  O02: { type: 'triangle', f: 70, lp: 420, nf: 1900, nq: 2.4, ng: 0.40, lvl: 1.0 },   // 水尺锁扣与标尺
  O03: { type: 'square', f: 58, lp: 360, nf: 1500, nq: 2.0, ng: 0.45, lvl: 1.0 },     // 配电分段继电器
  O04: { type: 'triangle', f: 64, lp: 400, nf: 2050, nq: 2.2, ng: 0.40, lvl: 1.0 },   // 翻板铰链
  default: { type: 'sawtooth', f: 58, lp: 420, nf: 1200, nq: 1.0, ng: 0.50, lvl: 1.0 },
};

export const SFX_NAMES = Object.freeze([
  'drive.shift', 'drive.reject',
  'parking.press', 'parking.loop', 'parking.done',
  'mission.discover', 'mission.complete',
  'unlock', 'node.pulse',
  'vehicle.switch', 'recover',
  'ui.move', 'ui.confirm', 'ui.back', 'ui.step',
]);

export class SfxBus {
  constructor() {
    this.volume = 1;
    this.paused = false;
    this.ctx = null;
    this.out = null;
    this.master = null;
    this.noiseBuf = null;
    this.last = new Map();
    this.loops = new Map();
  }

  // 首次播放时建立总线；浏览器要求用户手势后才能发声，因此这里惰性创建。
  // 浏览器不支持 WebAudio 时返回 false：音效缺失不能影响玩法流程。
  _ensure() {
    if (this.out) return true;
    let ctx = null;
    try { ctx = audioContext(); } catch { return false; }
    if (!ctx) return false;
    if (ctx.state === 'suspended') ctx.resume();
    this.ctx = ctx;
    const master = ctx.createGain(); master.gain.value = 0.9 * this.volume;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4;
    comp.connect(master); master.connect(ctx.destination);
    this.out = comp; this.master = master;
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = nb.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = nb;
    return true;
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.setTargetAtTime(0.9 * v, this.ctx.currentTime, 0.05);
  }

  // 世界暂停时静音进行中的过程声，并拒绝新的世界音效；界面提示音不受影响。
  setPaused(paused) {
    const next = !!paused;
    if (next === this.paused) return;
    this.paused = next;
    if (!this.ctx) return;
    for (const loop of this.loops.values()) {
      loop.g.gain.setTargetAtTime(next ? 0 : loop.gain, this.ctx.currentTime, 0.05);
    }
  }

  _tone({ type = 'sine', f, f2 = null, dur = 0.1, gain = 0.2, attack = 0.004, delay = 0, jitter = 0.02 }) {
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const k = jitter ? 1 + (Math.random() - 0.5) * 2 * jitter : 1;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f * k, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2 * k), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.out);
    o.start(t); o.stop(t + dur + 0.02);
  }

  _noise({ type = 'bandpass', f = 1000, q = 1, dur = 0.08, gain = 0.2, attack = 0.003, delay = 0, rate = 1 }) {
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const n = ctx.createBufferSource(); n.buffer = this.noiseBuf; n.playbackRate.value = rate;
    const flt = ctx.createBiquadFilter(); flt.type = type; flt.frequency.value = f; flt.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(flt); flt.connect(g); g.connect(this.out);
    n.start(t, Math.random()); n.stop(t + dur + 0.02);
  }

  // 关键动作过程声：按站点 variant 选音色（低频机械运转），取消或完成时用 stop() 收掉。
  _loop(name, opts = {}) {
    if (this.loops.has(name)) return;
    const p = LOOP_PROFILES[opts.variant] || LOOP_PROFILES.default;
    const ctx = this.ctx, t = ctx.currentTime;
    const g = ctx.createGain(); g.gain.value = 0;
    const osc = ctx.createOscillator(); osc.type = p.type; osc.frequency.value = p.f;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = p.lp;
    const n = ctx.createBufferSource(); n.buffer = this.noiseBuf; n.loop = true;
    const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = p.nf; nf.Q.value = p.nq;
    const ng = ctx.createGain(); ng.gain.value = p.ng;
    osc.connect(lp); lp.connect(g);
    n.connect(nf); nf.connect(ng); ng.connect(g);
    g.connect(this.out);
    osc.start(t); n.start(t, Math.random());
    const gain = LOOP_GAIN * p.lvl;
    g.gain.setTargetAtTime(this.paused ? 0 : gain, t, 0.03);
    this.loops.set(name, { g, gain, nodes: [osc, n], variant: opts.variant || 'default' });
  }

  stop(name) {
    const loop = this.loops.get(name);
    if (!loop || !this.ctx) return false;
    const t = this.ctx.currentTime;
    loop.g.gain.setTargetAtTime(0, t, 0.02);
    for (const node of loop.nodes) node.stop(t + 0.15);
    this.loops.delete(name);
    return true;
  }

  stopAll() { for (const name of [...this.loops.keys()]) this.stop(name); }

  // 返回 true 表示这次确实播放了；被暂停、被错峰或名称未知时返回 false。
  play(name, opts = {}) {
    if (!SFX_NAMES.includes(name)) return false;
    if (this.paused && !name.startsWith('ui.')) return false;
    if (!this._ensure()) return false;
    const now = performance.now();
    const gap = MIN_GAP_MS[name] ?? MIN_GAP_MS.default;
    if (now - (this.last.get(name) ?? -Infinity) < gap) return false;
    this.last.set(name, now);
    if (name === 'parking.loop') { this._loop(name, opts); return true; }
    const make = SOUNDS[name];
    if (make) make(this, opts);
    return true;
  }

  // 供测试与调试读取当前状态
  debug() {
    return {
      ready: !!this.out, state: this.ctx?.state ?? null, volume: this.volume, paused: this.paused,
      loops: [...this.loops.keys()],
    };
  }
}

const SOUNDS = {
  // 4H / 4L 切换成功：短促机械与传动声，100 ms 内起音
  'drive.shift': (bus) => {
    bus._noise({ f: 1800, q: 2, dur: 0.06, gain: 0.32 });
    bus._tone({ type: 'triangle', f: 190, f2: 95, dur: 0.09, gain: 0.28 });
    bus._noise({ f: 2600, q: 2.5, dur: 0.04, gain: 0.18, delay: 0.07 });
  },
  // 切换被拒绝：短促提示，不重复蜂鸣、不带惩罚感
  'drive.reject': (bus) => {
    bus._tone({ f: 420, dur: 0.07, gain: 0.16 });
    bus._tone({ f: 360, dur: 0.09, gain: 0.14, delay: 0.09 });
  },
  // 停车交互按下：机械接触与继电器声
  'parking.press': (bus) => {
    bus._noise({ f: 900, q: 1.5, dur: 0.05, gain: 0.34 });
    bus._tone({ type: 'square', f: 140, f2: 70, dur: 0.08, gain: 0.2 });
  },
  // 交互完成：稳定结果音；北杆额外带通电确认的低频
  'parking.done': (bus, o) => {
    bus._tone({ f: 520, dur: 0.12, gain: 0.22 });
    bus._tone({ f: 780, dur: 0.18, gain: 0.2, delay: 0.1 });
    if (o.variant === 'northPole') bus._tone({ type: 'triangle', f: 60, f2: 45, dur: 0.5, gain: 0.2, delay: 0.05 });
  },
  // 可选任务发现：轻量提示
  'mission.discover': (bus) => {
    bus._tone({ f: 660, dur: 0.09, gain: 0.14 });
    bus._tone({ f: 880, dur: 0.14, gain: 0.12, delay: 0.09 });
  },
  // 任务当场结算：按任务 id 给一组有辨识度的短结果音（同一事件只播这一组，不叠停车成功声）。
  'mission.complete': (bus, o) => {
    const v = o.variant;
    if (v === 'M01') {
      // 计程棚翻片撞限位：木/金属“咔哒”+ 确认音
      bus._noise({ f: 2200, q: 2.2, dur: 0.05, gain: 0.26 });
      bus._tone({ type: 'triangle', f: 196, f2: 132, dur: 0.14, gain: 0.22 });
      bus._tone({ type: 'triangle', f: 392, dur: 0.1, gain: 0.16, delay: 0.09 });
      bus._tone({ type: 'triangle', f: 587, dur: 0.16, gain: 0.15, delay: 0.18 });
    } else if (v === 'M02') {
      // 泵站压力回稳：低频泄压 + 水汽尾音
      bus._tone({ type: 'triangle', f: 82, f2: 52, dur: 0.42, gain: 0.22 });
      bus._noise({ f: 1500, q: 0.8, dur: 0.46, gain: 0.14, attack: 0.04 });
      bus._tone({ type: 'triangle', f: 392, dur: 0.12, gain: 0.16, delay: 0.22 });
      bus._tone({ type: 'triangle', f: 587, dur: 0.18, gain: 0.14, delay: 0.32 });
    } else if (v === 'M03' || v === 'northPole') {
      // 北杆通电：继电器合闸 + 低频尾音
      bus._noise({ f: 1000, q: 1.6, dur: 0.06, gain: 0.18 });
      bus._tone({ type: 'triangle', f: 392, dur: 0.1, gain: 0.2 });
      bus._tone({ type: 'triangle', f: 587, dur: 0.16, gain: 0.18, delay: 0.09 });
      bus._tone({ type: 'triangle', f: 60, f2: 45, dur: 0.5, gain: 0.2, delay: 0.05 });
    } else if (v === 'M04') {
      // 路牌锁销落位 + 确认
      bus._noise({ f: 1000, q: 1.6, dur: 0.06, gain: 0.28 });
      bus._tone({ type: 'square', f: 150, f2: 90, dur: 0.1, gain: 0.16 });
      bus._tone({ type: 'triangle', f: 392, dur: 0.1, gain: 0.16, delay: 0.1 });
      bus._tone({ type: 'triangle', f: 587, dur: 0.16, gain: 0.14, delay: 0.2 });
    } else if (v === 'M05') {
      // 风袋升满：布面鼓风 + 锁扣
      bus._noise({ f: 700, q: 0.6, dur: 0.34, gain: 0.18, attack: 0.05 });
      bus._noise({ f: 2400, q: 2.0, dur: 0.05, gain: 0.16, delay: 0.03 });
      bus._tone({ type: 'triangle', f: 392, dur: 0.12, gain: 0.15, delay: 0.14 });
      bus._tone({ type: 'triangle', f: 587, dur: 0.18, gain: 0.13, delay: 0.24 });
    } else if (v === 'M06') {
      // 方位盘黄铜刻度：清脆双音 + 棘轮细响
      bus._noise({ f: 2800, q: 3, dur: 0.04, gain: 0.12 });
      bus._tone({ f: 784, dur: 0.09, gain: 0.18 });
      bus._tone({ f: 1175, dur: 0.15, gain: 0.16, delay: 0.08 });
      bus._tone({ type: 'triangle', f: 392, dur: 0.12, gain: 0.12, delay: 0.17 });
    } else if (v === 'O01') {
      // 登记点：笔尖划纸 + 轻确认
      bus._noise({ f: 3600, q: 2.0, dur: 0.17, gain: 0.12, attack: 0.02 });
      bus._tone({ f: 523, dur: 0.12, gain: 0.16, delay: 0.07 });
      bus._tone({ f: 784, dur: 0.16, gain: 0.14, delay: 0.17 });
    } else if (v === 'O02') {
      // 水尺锁扣 + 短促水声
      bus._noise({ f: 1200, q: 2.4, dur: 0.05, gain: 0.24 });
      bus._tone({ f: 900, f2: 520, dur: 0.2, gain: 0.12, delay: 0.04 });
      bus._tone({ type: 'triangle', f: 392, dur: 0.12, gain: 0.14, delay: 0.14 });
      bus._tone({ type: 'triangle', f: 587, dur: 0.16, gain: 0.12, delay: 0.23 });
    } else if (v === 'O03') {
      // 道班房配电分段接通：三下继电器 + 确认
      [0, 0.09, 0.18].forEach((d, i) => {
        bus._noise({ f: 1600 + i * 500, q: 2.4, dur: 0.035, gain: 0.2, delay: d });
        bus._tone({ type: 'square', f: 180 + i * 40, dur: 0.04, gain: 0.1, delay: d });
      });
      bus._tone({ type: 'triangle', f: 392, dur: 0.16, gain: 0.16, delay: 0.26 });
      bus._tone({ type: 'triangle', f: 587, dur: 0.22, gain: 0.14, delay: 0.34 });
    } else if (v === 'O04') {
      // 翻板信息牌：板面碰挡 + 确认
      bus._noise({ f: 1400, q: 1.8, dur: 0.06, gain: 0.26 });
      bus._tone({ type: 'triangle', f: 170, f2: 110, dur: 0.12, gain: 0.18 });
      bus._tone({ type: 'triangle', f: 392, dur: 0.1, gain: 0.15, delay: 0.09 });
      bus._tone({ type: 'triangle', f: 587, dur: 0.16, gain: 0.13, delay: 0.18 });
    } else if (v === 'O05') {
      // 自然点双石：低沉石音 + 克制确认
      bus._tone({ type: 'triangle', f: 98, f2: 70, dur: 0.18, gain: 0.2 });
      bus._tone({ type: 'triangle', f: 392, dur: 0.14, gain: 0.14, delay: 0.07 });
      bus._tone({ type: 'triangle', f: 587, dur: 0.2, gain: 0.12, delay: 0.17 });
    } else if (v === 'O06') {
      // 缺口箭头板：薄板弹响 + 确认
      bus._noise({ f: 2000, q: 2.2, dur: 0.05, gain: 0.24 });
      bus._tone({ type: 'square', f: 240, f2: 150, dur: 0.08, gain: 0.14 });
      bus._tone({ type: 'triangle', f: 392, dur: 0.1, gain: 0.15, delay: 0.09 });
      bus._tone({ type: 'triangle', f: 587, dur: 0.15, gain: 0.13, delay: 0.18 });
    } else if (v === 'O07') {
      // 回望旧木框：温厚木音
      bus._tone({ type: 'triangle', f: 147, f2: 98, dur: 0.2, gain: 0.18 });
      bus._tone({ type: 'triangle', f: 392, dur: 0.14, gain: 0.13, delay: 0.11 });
      bus._tone({ type: 'triangle', f: 587, dur: 0.2, gain: 0.11, delay: 0.21 });
    } else {
      // 未单独定制的站点：稳定通用确认音
      bus._tone({ type: 'triangle', f: 392, dur: 0.1, gain: 0.2 });
      bus._tone({ type: 'triangle', f: 587, dur: 0.16, gain: 0.18, delay: 0.09 });
    }
  },
  // 解锁横幅：一次性、克制，不用胜利音乐
  'unlock': (bus) => {
    [392, 523, 659].forEach((f, i) => bus._tone({ f, dur: 0.16, gain: 0.18, delay: i * 0.13 }));
    bus._noise({ type: 'lowpass', f: 600, q: 0.7, dur: 0.5, gain: 0.08 });
  },
  // 节点扩散：与 0.8～1.2 s 动画同步，只播放一次
  'node.pulse': (bus, o) => {
    const dur = clamp(Number.isFinite(o.durationSec) ? o.durationSec : 1, 0.8, 1.2);
    bus._tone({ f: 180, f2: 520, dur, gain: 0.16, attack: dur * 0.35, jitter: 0 });
    bus._noise({ f: 900, q: 0.8, dur, gain: 0.06, attack: dur * 0.4 });
  },
  // 切车：短促，不做长转场
  'vehicle.switch': (bus) => {
    bus._noise({ f: 700, q: 1.2, dur: 0.07, gain: 0.22 });
    bus._tone({ f: 220, f2: 160, dur: 0.1, gain: 0.16 });
  },
  // 翻正与脱困：短促确认
  'recover': (bus) => {
    bus._noise({ type: 'lowpass', f: 500, q: 0.7, dur: 0.12, gain: 0.22 });
    bus._tone({ f: 120, f2: 80, dur: 0.14, gain: 0.18 });
  },
  // 界面：焦点移动、确认、返回、滑块步进（不做音高抖动，避免听起来像故障）
  'ui.move': (bus) => bus._tone({ f: 1200, dur: 0.025, gain: 0.05, jitter: 0 }),
  'ui.confirm': (bus) => bus._tone({ f: 880, dur: 0.05, gain: 0.09, jitter: 0 }),
  'ui.back': (bus) => bus._tone({ f: 520, dur: 0.05, gain: 0.07, jitter: 0 }),
  'ui.step': (bus) => bus._tone({ f: 1000, dur: 0.02, gain: 0.045, jitter: 0 }),
};
