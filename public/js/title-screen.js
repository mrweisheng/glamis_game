// 标题页：继续游戏、存档摘要、进入存档槽；游戏世界在标题页背后预加载，但不推进物理。
// 空槽显示“开始游戏”，有档“继续游戏”，损坏或未来版本“查看存档”（只打开存档页，不直接进入世界）。
import { fmt } from './text.js';

export function createTitleScreen({ root, getState, getSummary, onContinue, onSaves, onSound }) {
  const slotEl = document.getElementById('title-slot');
  const continueBtn = document.getElementById('title-continue');
  const savesBtn = document.getElementById('title-saves');
  let open = false;

  function resolveState() {
    if (typeof getState === 'function') return getState() || {};
    return { label: fmt('继续游戏'), summary: getSummary?.() || '' };
  }

  function refreshSummary() {
    const state = resolveState();
    const text = state.summary || '';
    slotEl.textContent = text;
    slotEl.classList.toggle('hidden', !text);
    if (continueBtn && state.label) continueBtn.textContent = state.label;
  }

  function show() {
    refreshSummary();
    open = true;
    root.classList.add('open');
    document.body.classList.add('title-open');
  }

  function hide() {
    open = false;
    root.classList.remove('open');
    document.body.classList.remove('title-open');
  }

  function sound(kind) { onSound?.(kind); }

  function primaryAction() {
    const state = resolveState();
    // 损坏 / 未来版本存档：不把默认世界直接写回损坏档，先进入存档页查看与处理。
    if (state.mode === 'saves') {
      sound('confirm');
      onSaves?.();
      return;
    }
    sound('confirm');
    hide();
    onContinue?.();
  }

  continueBtn?.addEventListener('click', primaryAction);
  savesBtn?.addEventListener('click', () => {
    sound('confirm');
    // 从标题进入存档页不关闭标题；关闭菜单后仍回到标题，世界保持暂停且不启用自动保存。
    onSaves?.();
  });

  // Enter / Space 在标题页直接开始游戏；截获后不再传给驾驶输入。
  addEventListener('keydown', (e) => {
    if (!open) return;
    if (e.code !== 'Enter' && e.code !== 'Space') return;
    // 焦点在原生按钮上时让浏览器自己触发 click，避免“焦点在存档槽却误开始游戏”。
    const active = document.activeElement;
    if (active && ['BUTTON', 'A', 'INPUT'].includes(active.tagName) && root.contains(active)) return;
    e.preventDefault();
    e.stopPropagation();
    primaryAction();
  }, true);

  return { show, hide, refreshSummary, isOpen: () => open };
}
