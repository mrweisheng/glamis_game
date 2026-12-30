// 下载第三方 CC0 资产源文件（默认 Poly Haven，CC0 公有领域）到 out-assets/raw/<id>/。
// 原始文件不入库（out-* 已忽略）；处理后的 GLB 由 blender/third_party/process.py 输出到 assets/world/。
// 用法：node tools/fetch-cc0-assets.mjs [--key nature_rock_a] [--force]
// 网络：默认尝试直连与本地代理 http://127.0.0.1:7890（可用 HTTP_PROXY 覆盖，或 DISABLE_PROXY=1 关闭）。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCES_PATH = path.join(ROOT, 'assets', 'third_party', 'sources.json');
const RAW_DIR = path.join(ROOT, 'out-assets', 'raw');
const PROXY = process.env.HTTP_PROXY || process.env.HTTPS_PROXY || 'http://127.0.0.1:7890';
const args = new Set(process.argv.slice(2));
const onlyKey = process.argv.includes('--key') ? process.argv[process.argv.indexOf('--key') + 1] : null;
const FORCE = args.has('--force');
const CONCURRENCY = 4;

function runCurl(url, dest, useProxy) {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const out = fs.openSync(dest + '.part', 'w');
    const cargs = ['-sS', '-L', '--fail', '--max-time', '180', '-o', dest + '.part'];
    if (useProxy) cargs.push('-x', PROXY);
    cargs.push(url);
    const p = spawn('curl', cargs, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => { err += d; });
    p.on('error', (e) => { fs.closeSync(out); reject(e); });
    p.on('close', (code) => {
      fs.closeSync(out);
      if (code === 0 && fs.existsSync(dest + '.part') && fs.statSync(dest + '.part').size > 0) {
        fs.renameSync(dest + '.part', dest);
        resolve(true);
      } else {
        try { fs.unlinkSync(dest + '.part'); } catch { /* ignore */ }
        reject(new Error(`curl ${code}: ${err.slice(0, 160)}`));
      }
    });
  });
}

/** 依次尝试直连与本地代理（顺序可被已有成功姿势影响：默认先代理再直连，env 可关闭代理）。 */
let preferProxy = !process.env.DISABLE_PROXY;
async function fetchText(url) {
  const order = preferProxy ? [true, false] : [false];
  if (!process.env.DISABLE_PROXY && !order.includes(true)) order.push(true);
  let lastErr;
  for (const useProxy of order) {
    try {
      const res = await curlText(url, useProxy);
      preferProxy = useProxy;
      return res;
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}
function curlText(url, useProxy) {
  return new Promise((resolve, reject) => {
    const cargs = ['-sS', '-L', '--fail', '--max-time', '60'];
    if (useProxy) cargs.push('-x', PROXY);
    cargs.push(url);
    const p = spawn('curl', cargs, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`curl ${code}: ${err.slice(0, 120)}`))));
  });
}
async function download(url, dest) {
  if (!FORCE && fs.existsSync(dest) && fs.statSync(dest).size > 0) return false;
  const order = preferProxy ? [true, false] : [false, true];
  let lastErr;
  for (const useProxy of order) {
    try { await runCurl(url, dest, useProxy); return true; } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

async function fetchAsset(src, modelInfo) {
  const dir = path.join(RAW_DIR, src.id);
  if (!FORCE && fs.existsSync(path.join(dir, `${src.id}_1k.gltf`))) {
    return { key: src.key, skipped: true };
  }
  const files = JSON.parse(await fetchText(`https://api.polyhaven.com/files/${src.id}`));
  const entry = files?.gltf?.['1k']?.gltf;
  if (!entry?.url) throw new Error(`无 1k glTF 链接: ${src.id}`);
  await download(entry.url, path.join(dir, `${src.id}_1k.gltf`));
  for (const [rel, inc] of Object.entries(entry.include || {})) {
    await download(inc.url, path.join(dir, rel));
  }
  // 作者/许可信息（Poly Haven 全站 CC0）
  const info = JSON.parse(await fetchText(`https://api.polyhaven.com/info/${src.id}`));
  const authors = Object.entries(info.authors || {}).map(([name, role]) => `${name}（${role}）`).join('、');
  fs.writeFileSync(path.join(dir, 'source.json'), JSON.stringify({
    provider: 'Poly Haven', license: 'CC0 1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    id: src.id, name: info.name, url: `https://polyhaven.com/a/${src.id}`, authors, dimensions_mm: info.dimensions,
  }, null, 2) + '\n');
  return { key: src.key, files: 1 + Object.keys(entry.include || {}).length + 1 };
}

async function main() {
  const { sources } = JSON.parse(fs.readFileSync(SOURCES_PATH, 'utf8'));
  const list = sources.filter((s) => !onlyKey || s.key === onlyKey);
  if (!list.length) { console.error('没有匹配的资产键:', onlyKey); process.exitCode = 1; return; }
  console.log(`下载 ${list.length} 个 CC0 资产 → ${path.relative(ROOT, RAW_DIR)}（代理 ${preferProxy ? PROXY : '直连优先'}）`);
  let i = 0, ok = 0, skipped = 0, failed = 0;
  const next = async () => {
    while (i < list.length) {
      const src = list[i++];
      try {
        const r = await fetchAsset(src);
        if (r.skipped) { skipped++; console.log(`  [缓存] ${src.key} (${src.id})`); }
        else { ok++; console.log(`  [下载] ${src.key} ← ${src.id}（${r.files} 个文件）`); }
      } catch (e) {
        failed++; console.error(`  [失败] ${src.key} (${src.id}): ${e.message}`);
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, next));
  console.log(`完成：下载 ${ok}，缓存 ${skipped}，失败 ${failed}`);
  if (failed) process.exitCode = 1;
}
main().catch((e) => { console.error('FETCH FAIL:', e.message); process.exitCode = 1; });
