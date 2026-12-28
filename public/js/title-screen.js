// 标题页：继续游戏、存档摘要、进入存档槽；游戏世界在标题页背后预加载，但不推进物理。
import { fmt } from './text.js';

export function createTitleScreen({ root, getSummary, onContinue, onSaves, onSound }) {
  const slotEl = document.getElementById('title-slot');
  const continueBtn = document.getElementById('title-continue');
  const savesBtn = document.getElementById('title-saves');
  let open = false;

  function refreshSummary() {
    const text = getSummary?.() || '';
    slotEl.textContent = text;
    slotEl.classList.toggle('hidden', !text);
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

  continueBtn?.addEventListener('click', () => {
    sound('confirm');
    hide();
    onContinue?.();
  });
  savesBtn?.addEventListener('click', () => {
    sound('confirm');
    hide();
    onSaves?.();
  });

  // Enter / Space 在标题页直接开始游戏；截获后不再传给驾驶输入。
  addEventListener('keydown', (e) => {
    if (!open) return;
    if (e.code === 'Enter' || e.code === 'Space') {
      e.preventDefault();
      e.stopPropagation();
      continueBtn?.click();
    }
  }, true);

  return { show, hide, refreshSummary, isOpen: () => open };
}
