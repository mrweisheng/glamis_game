import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const JS_DIR = path.join(ROOT, 'public/js');

function walk(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else if (e.name.endsWith('.js')) out.push(p);
  }
  return out;
}

function exportsOf(src) {
  const set = new Set();
  for (const m of src.matchAll(/export\s+(?:async\s+)?(?:function|class|const|let|var)\s+([A-Za-z_$][\w$]*)/g)) set.add(m[1]);
  for (const m of src.matchAll(/export\s*\{([^}]*)\}(?:\s*from\s*['"][^'"]+['"])?/g)) {
    for (const part of m[1].split(',')) {
      const s = part.trim();
      if (!s) continue;
      const as = s.split(/\s+as\s+/);
      set.add((as[1] || as[0]).trim());
    }
  }
  return set;
}

function importsOf(src) {
  const list = [];
  for (const m of src.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"](\.[^'"]+\.js)['"]/g)) {
    const target = m[2].replace(/^\.\//, '');
    for (const part of m[1].split(',')) {
      const s = part.trim();
      if (!s) continue;
      list.push({ name: s.split(/\s+as\s+/)[0].trim(), target });
    }
  }
  return list;
}

test('导入导出契约：public/js 内所有具名相对导入都能在目标模块中找到导出', () => {
  const files = walk(JS_DIR);
  const exportCache = new Map();
  for (const file of files) exportCache.set(path.resolve(file), exportsOf(fs.readFileSync(file, 'utf8')));
  const problems = [];
  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    for (const { name, target } of importsOf(src)) {
      const resolved = path.resolve(path.dirname(file), target);
      if (!fs.existsSync(resolved)) { problems.push(`${path.relative(ROOT, file)} -> 缺失文件 ${target}`); continue; }
      if (!exportCache.has(resolved)) exportCache.set(resolved, exportsOf(fs.readFileSync(resolved, 'utf8')));
      if (!exportCache.get(resolved).has(name)) problems.push(`${path.relative(ROOT, file)} 导入了 ${target} 未导出的 ${name}`);
    }
  }
  assert.deepEqual(problems, []);
});

test('单人离线边界：源码与本地服务器不包含联机、手柄、多语言切换残留', () => {
  const sources = [...walk(JS_DIR).map(f => ({ file: f, src: fs.readFileSync(f, 'utf8') })),
    { file: path.join(ROOT, 'server.js'), src: fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8') },
    { file: path.join(ROOT, 'public/index.html'), src: fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8') }];
  const forbidden = [
    ['Gamepad', /navigator\.getGamepads|padName|padValue|isAxis|gamepad/i],
    ['联机/WebSocket', /WebSocketServer|\bNetClient\b|WebSocket\(|net\.js/i],
    ['多语言切换', /glamis-lang|\?lang=|setLang|data-i18n/i],
  ];
  const problems = [];
  for (const { file, src } of sources) {
    for (const [label, re] of forbidden) {
      if (re.test(src)) problems.push(`${path.relative(ROOT, file)} 残留 ${label}`);
    }
  }
  assert.deepEqual(problems, []);
  assert.equal(fs.existsSync(path.join(JS_DIR, 'net.js')), false, 'net.js 应已移除');
  assert.equal(fs.existsSync(path.join(JS_DIR, 'i18n.js')), false, 'i18n.js 应已移除');
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal('ws' in (pkg.dependencies || {}), false, 'package.json 不应再依赖 ws');
});

test('车辙本地持久化：track-log.js 使用浏览器 IndexedDB 而不是服务端', () => {
  const src = fs.readFileSync(path.join(JS_DIR, 'track-log.js'), 'utf8');
  assert.match(src, /indexedDB/);
  assert.doesNotMatch(src, /WebSocket|fetch\(|XMLHttpRequest/);
});
