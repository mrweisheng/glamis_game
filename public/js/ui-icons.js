// 界面图标库：24×24 网格、1.75px 描边、圆角端点/连接，纯内联 SVG（离线、无外部资源）。
// 仅作装饰与快速识别辅助，所有图标旁都保留简体中文文案，不单独用图标表意。
export const ICON_NAMES = Object.freeze([
  'play', 'map', 'tasks', 'car', 'archive', 'keyboard', 'sliders', 'recover', 'book', 'exit',
  'flag', 'target', 'wrench', 'check', 'warning', 'arrow', 'compass', 'record', 'stamp',
  'back', 'close', 'pickup', 'power', 'sound', 'pin',
]);

const PATHS = {
  play: '<path d="M8 5l11 7-11 7z" fill="currentColor" stroke="none"/>',
  map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>',
  tasks: '<rect x="5" y="5" width="14" height="16" rx="2"/><path d="M9 3h6v3H9z"/><path d="M8.5 11h7M8.5 14.5h7M8.5 18h4"/>',
  car: '<path d="M3 15l1.8-4.2L8 8h6.5l3.2 3.6L21 13v4h-2.2"/><path d="M8.2 17H5v-2"/><path d="M8.2 17h5.6"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/>',
  archive: '<rect x="4" y="4" width="16" height="5" rx="1"/><path d="M5.5 9v10h13V9"/><path d="M9 13h6"/>',
  keyboard: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M6 10h.01M9 10h.01M12 10h.01M15 10h.01M18 10h.01M7 14h10"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17" r="2"/>',
  recover: '<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v5h-5"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19a2 2 0 0 1 2-2h13"/>',
  exit: '<path d="M10 4H6v16h4M14 8l4 4-4 4M9 12h9"/>',
  flag: '<path d="M6 21V4M6 4h11l-2 4 2 4H6"/>',
  target: '<path d="M12 3l9 9-9 9-9-9z"/><circle cx="12" cy="12" r="2.2"/>',
  wrench: '<path d="M14.6 6.4a4 4 0 0 0-5.3 5.1L4 16.8 7.2 20l5.3-5.3a4 4 0 0 0 5.1-5.3l-2.3 2.3-2.7-2.7z"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  warning: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17h.01"/>',
  arrow: '<path d="M12 3l6.5 16.5L12 15.6 5.5 19.5z" fill="currentColor" stroke="none"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  record: '<path d="M5 4h11a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2z"/><path d="M8 8h7M8 12h7M8 16h4"/>',
  stamp: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4.5"/><path d="M9.5 12.2l1.8 1.8 3.4-3.6"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  pickup: '<path d="M3 16V9h5l2-3h5v4h5v6h-2"/><path d="M8 16h7"/><circle cx="7" cy="16.5" r="2"/><circle cx="17.5" cy="16.5" r="2"/><path d="M10 9V6"/>',
  power: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>',
  sound: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 8a5 5 0 0 1 0 8"/>',
  pin: '<path d="M12 21s6-5.3 6-10a6 6 0 1 0-12 0c0 4.7 6 10 6 10z"/><circle cx="12" cy="11" r="2.2"/>',
};

/** 返回图标的 SVG 标记字符串（内容固定，不接受外部输入）。 */
export function iconSvg(name, size = 16, cls = '') {
  const body = PATHS[name] || '';
  return `<svg class="ui-ico${cls ? ' ' + cls : ''}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
}

/** 把图标写入元素的 innerHTML（替换原内容）。 */
export function setIcon(el, name, size = 16) {
  if (el) el.innerHTML = iconSvg(name, size);
  return el;
}
