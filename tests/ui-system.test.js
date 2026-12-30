// UI 视觉系统护栏：设计令牌对比度（WCAG AA）、本地字体与图标库契约。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ICON_NAMES, iconSvg } from '../public/js/ui-icons.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');

function tokens() {
  const m = html.match(/:root\s*\{([^}]+)\}/);
  assert.ok(m, 'index.html 缺少 :root 设计令牌');
  const out = {};
  for (const line of m[1].split(';')) {
    const kv = line.match(/--([\w-]+)\s*:\s*([^;]+)/);
    if (kv) out[kv[1].trim()] = kv[2].trim();
  }
  return out;
}
function luminance(hex) {
  const c = hex.replace('#', '');
  const full = c.length === 3 ? c.split('').map((x) => x + x).join('') : c;
  const v = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255)
    .map((x) => (x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)));
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}
function contrast(a, b) {
  const l1 = luminance(a), l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

test('界面令牌：正文/次级文字/强调色在深底与纸底上满足 WCAG AA 对比度', () => {
  const t = tokens();
  for (const k of ['ink-0', 'ink-1', 'paper-0', 'paper-1', 'ink-text', 'ink-sub', 'text-0', 'text-1', 'amber', 'amber-hi', 'orange', 'teal']) {
    assert.ok(t[k] && /^#[0-9a-fA-F]{6}$/.test(t[k]), `令牌 --${k} 缺失或不是十六进制颜色：${t[k]}`);
  }
  const deep = t['ink-1'];
  const paper = t['paper-0'];
  const pairs = [
    ['text-0', t['text-0'], deep],
    ['text-1', t['text-1'], deep],
    ['amber', t.amber, deep],
    ['amber-hi', t['amber-hi'], deep],
    ['orange', t.orange, deep],
    ['paper ink', t['ink-text'], paper],
    ['paper sub', t['ink-sub'], paper],
    ['paper accent', '#a8420e', paper],
    ['paper on accent', t['paper-1'], '#a8420e'],
    ['paper on primary btn', t['paper-1'], '#b23a0b'],
  ];
  for (const [name, fg, bg] of pairs) {
    const ratio = contrast(fg, bg);
    assert.ok(ratio >= 4.5, `${name} 对比度 ${ratio.toFixed(2)} < 4.5（${fg} on ${bg}）`);
  }
  assert.ok(/@font-face/.test(html), 'index.html 缺少本地字体声明');
});

test('界面资源：本地字体与 OFL 许可文件齐全，不引用外网字体', () => {
  for (const f of ['barlow-condensed-600.woff2', 'barlow-condensed-700.woff2', 'jetbrains-mono.woff2']) {
    const p = path.join(ROOT, 'public', 'fonts', f);
    assert.ok(fs.existsSync(p), `缺少本地字体 ${f}`);
    assert.ok(fs.statSync(p).size > 8000, `字体文件过小：${f}`);
  }
  assert.ok(fs.existsSync(path.join(ROOT, 'public', 'fonts', 'OFL-BarlowCondensed.txt')), '缺少 Barlow Condensed OFL 许可');
  assert.ok(fs.existsSync(path.join(ROOT, 'public', 'fonts', 'OFL-JetBrainsMono.txt')), '缺少 JetBrains Mono OFL 许可');
  assert.ok(!/fonts\.(googleapis|gstatic)\.com/.test(html), 'index.html 不应请求外网字体');
  assert.ok(html.includes("url('fonts/barlow-condensed-600.woff2')"), '@font-face 应指向本地字体路径');
});

test('界面图标：所有图标为 24 网格内联 SVG，不包含脚本或外部链接', () => {
  assert.ok(ICON_NAMES.length >= 20, '图标数量不足');
  for (const name of ICON_NAMES) {
    const svg = iconSvg(name, 18);
    assert.ok(svg.startsWith('<svg'), `${name} 未生成 SVG`);
    assert.ok(svg.includes('viewBox="0 0 24 24"'), `${name} 未使用 24 网格`);
    assert.ok(svg.includes('aria-hidden="true"'), `${name} 缺少无障碍隐藏`);
    assert.ok(!/https?:|<script|onerror/i.test(svg), `${name} 含外部内容或脚本`);
  }
  const fallback = iconSvg('__missing__');
  assert.ok(fallback.startsWith('<svg') && !fallback.includes('<path'), '未知图标应返回空图标而不是报错');
});

test('界面挂载：HUD 新结构（步骤点阵/方位箭头/记录进度/界面缩放类）存在', () => {
  for (const id of ['mission-pips', 'mission-bearing', 'record-progress', 'drive-hud', 'drive-mode', 'drive-hint']) {
    assert.ok(html.includes(`id="${id}"`), `缺少 #${id}`);
  }
  assert.ok(html.includes('class="ui-zoomable"'), '缺少界面缩放类');
  assert.ok(html.includes('--ui-scale'), '缺少 --ui-scale 变量');
  const hudStart = html.indexOf('<div id="hud"');
  const hudEnd = html.indexOf('</div>', html.indexOf('<div id="drive-hud"'));
  assert.ok(hudStart > 0 && hudEnd > hudStart, '四驱状态应并入右上仪表组');
});
