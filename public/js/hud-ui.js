// 驾驶 HUD 的新增部分：追踪任务、皮卡四驱状态、停车交互提示、解锁/世界事件横幅与现场记录卡。
// 只负责 DOM 呈现；任务、交互与四驱状态由主程序传入，不在这里写死键位字母。
import { fmt } from './text.js';

const $ = (id) => document.getElementById(id);

export function formatDistance(meters) {
  if (!Number.isFinite(meters)) return '';
  if (Math.abs(meters) < 1000) return fmt('{v} 米', { v: Math.round(meters) });
  return fmt('{v} 公里', { v: (meters / 1000).toFixed(1) });
}

// 仪表量程必须按当前车辆规格归一化：皮卡 4500 断油不能只显示在固定 7500 量程的六成处。
export function tachometerState(spec = {}, rpm = 0) {
  const rawLimit = Number(spec?.revLimit);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : 7500;
  const rawRed = Number(spec?.redline ?? spec?.shiftUp);
  const redline = Number.isFinite(rawRed) && rawRed > 0 && rawRed <= limit ? rawRed : limit * 0.93;
  const rawRpm = Number(rpm);
  const safeRpm = Number.isFinite(rawRpm) ? Math.max(0, rawRpm) : 0;
  return {
    limit,
    redline,
    ratio: Math.max(0, Math.min(1, safeRpm / limit)),
    hot: safeRpm > redline,
  };
}

export class HudUI {
  constructor() {
    this.mission = $('mission-hud');
    this.missionTag = $('mission-tag');
    this.missionName = $('mission-name');
    this.missionObjective = $('mission-objective');
    this.missionDistance = $('mission-distance');
    this.drive = $('drive-hud');
    this.driveMode = $('drive-mode');
    this.driveHint = $('drive-hint');
    this.interact = $('interact');
    this.interactText = $('interact-text');
    this.interactSub = $('interact-sub');
    this.interactBar = $('interact-bar');
    this.interactFill = $('interact-fill');
    this.banner = $('banner');
    this.bannerTitle = $('banner-title');
    this.bannerBody = $('banner-body');
    this.bannerHint = $('banner-hint');
    this.record = $('record-card');
    this.recordTitle = $('record-title');
    this.recordBody = $('record-body');
    this.recordHint = $('record-hint');
    this.bannerTimer = 0;
    this.recordTimer = 0;
    this._missionKey = '';
    this._driveKey = '';
    this._interactKey = '';
  }

  setMission(mission) {
    const key = mission ? `${mission.tag || ''}|${mission.title}|${mission.objective}|${mission.distanceText}|${mission.stepText || ''}` : '';
    if (key === this._missionKey) return;
    this._missionKey = key;
    this.mission.classList.toggle('hidden', !mission);
    if (!mission) return;
    if (this.missionTag) this.missionTag.textContent = mission.tag || fmt('正在追踪');
    this.missionName.textContent = mission.title || '';
    this.missionObjective.textContent = mission.objective || '';
    this.missionDistance.textContent = [mission.distanceText, mission.stepText].filter(Boolean).join(' · ');
  }

  setDriveMode(state) {
    const key = state ? `${state.mode}|${state.hint}|${state.canToggle}` : '';
    if (key === this._driveKey) return;
    this._driveKey = key;
    this.drive.classList.toggle('hidden', !state);
    if (!state) return;
    this.driveMode.textContent = state.mode;
    this.driveMode.classList.toggle('low', state.mode === '4L');
    this.driveHint.textContent = state.hint || '';
  }

  // state: { key, text, sub, progress (0..1 | null), showBar }
  setInteraction(state) {
    const key = state ? `${state.key || ''}|${state.text}|${state.sub}|${state.showBar}|${Math.round((state.progress || 0) * 100)}` : '';
    if (key === this._interactKey) return;
    this._interactKey = key;
    this.interact.classList.toggle('hidden', !state);
    if (!state) return;
    // 键帽 + 动作词分开展示；textContent 仍为“F 启动泵站”这类完整短句，保持既有断言与读屏可读。
    this.interactText.textContent = '';
    if (state.key) {
      const k = document.createElement('kbd');
      k.className = 'keycap';
      k.textContent = state.key;
      this.interactText.append(k);
    }
    const label = document.createElement('span');
    label.textContent = (state.key && state.text ? ' ' : '') + (state.text || '');
    this.interactText.append(label);
    this.interact.dataset.mode = state.showBar ? 'busy' : (state.key ? 'ready' : 'hint');
    this.interactSub.textContent = state.sub || '';
    this.interactBar.classList.toggle('hidden', !state.showBar);
    this.interactFill.style.width = `${Math.round(Math.max(0, Math.min(1, state.progress || 0)) * 100)}%`;
  }

  showBanner({ title, body = '', hint = '', seconds = 6 } = {}) {
    if (!title) return;
    // 结果确认面互斥：同一时刻只保留一个需要玩家确认的横幅/记录卡。
    this.hideRecordCard();
    this.bannerTitle.textContent = title;
    this.bannerBody.textContent = body;
    this.bannerHint.textContent = hint;
    this.banner.classList.remove('hidden');
    this.bannerTimer = seconds;
  }

  hideBanner() {
    this.banner.classList.add('hidden');
    this.bannerTimer = 0;
  }

  isBannerOpen() { return !this.banner.classList.contains('hidden'); }

  showRecordCard({ title, body = '', hint = '', seconds = 12 } = {}) {
    if (!title) return;
    this.hideBanner();
    this.recordTitle.textContent = title;
    this.recordBody.textContent = body;
    this.recordHint.textContent = hint;
    this.record.classList.remove('hidden');
    this.recordTimer = seconds;
  }

  hideRecordCard() { this.record.classList.add('hidden'); this.recordTimer = 0; }

  isRecordCardOpen() { return !this.record.classList.contains('hidden'); }

  update(dt) {
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.hideBanner();
    }
    if (this.recordTimer > 0) {
      this.recordTimer -= dt;
      if (this.recordTimer <= 0) this.hideRecordCard();
    }
  }
}
