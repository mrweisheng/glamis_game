// 世界空间交互提示：把键帽与短动词锚定到真实交互物件上（由主程序投影坐标）。
// 只负责一个 DOM 提示的显隐、定位与文案；不依赖 Three.js 或游戏状态。

export function createWorldPrompt({ root, keyEl, actionEl, subEl, barEl, fillEl } = {}) {
  let lastAction = null, lastSub = null, lastKey = null, lastState = null;
  function update({ visible = false, x = 0, y = 0, state = 'hint', key = '', action = '', sub = '', progress = null } = {}) {
    if (!root) return false;
    if (!visible) {
      root.classList.add('hidden');
      root.classList.remove('visible');
      lastAction = null; lastSub = null; lastKey = null; lastState = null;
      return false;
    }
    root.classList.remove('hidden');
    root.classList.add('visible');
    const vw = typeof innerWidth === 'number' ? innerWidth : 1280;
    const vh = typeof innerHeight === 'number' ? innerHeight : 720;
    const px = Math.max(130, Math.min(vw - 130, x));
    const py = Math.max(110, Math.min(vh - 110, y));
    root.style.transform = `translate(${Math.round(px)}px, ${Math.round(py)}px) translate(-50%, -100%)`;
    if (state !== lastState) { root.dataset.state = state; lastState = state; }
    if (keyEl && key !== lastKey) {
      keyEl.textContent = key || '';
      keyEl.style.display = key ? '' : 'none';
      lastKey = key;
    }
    if (actionEl && action !== lastAction) { actionEl.textContent = action || ''; lastAction = action; }
    if (subEl && sub !== lastSub) {
      subEl.textContent = sub || '';
      subEl.style.display = sub ? '' : 'none';
      lastSub = sub;
    }
    if (barEl) {
      const hasBar = typeof progress === 'number' && Number.isFinite(progress);
      barEl.classList.toggle('hidden', !hasBar);
      if (hasBar && fillEl) fillEl.style.width = `${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%`;
    }
    return true;
  }
  return { update };
}
