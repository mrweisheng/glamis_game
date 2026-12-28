// Glamis 沙丘越野：本地静态资源服务器。
// 用法：node server.js [端口]（默认 8080），然后打开 http://localhost:8080
// 服务器只负责加载本地静态资源；游戏进度保存在浏览器本地存档中，不提供联机或在线服务。
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(__dirname, 'public');
const ASSETS = path.join(__dirname, 'assets'); // 沙地车与皮卡模型（.glb）等资源，通过 /assets/ 访问
const PORT = Number(process.argv[2] || process.env.PORT || 8080);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.u16': 'application/octet-stream', '.ico': 'image/x-icon',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.jpg': 'image/jpeg', '.ktx2': 'image/ktx2',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.m4a': 'audio/mp4',
};

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/index.html';
  const base = p.startsWith('/assets/') ? ASSETS : PUBLIC;
  if (base === ASSETS) p = p.slice('/assets'.length);
  const file = path.normalize(path.join(base, p));
  if (!file.startsWith(base)) { res.writeHead(403); res.end(); return; }
  fs.stat(file, (err, st) => {
    // /assets/audio/ 返回目录列表，游戏只请求实际存在的可选音效文件
    if (!err && st.isDirectory() && path.resolve(file) === path.join(ASSETS, 'audio')) {
      fs.readdir(file, (e, names) => { res.writeHead(200, { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-cache' }); res.end(JSON.stringify(e ? [] : names)); });
      return;
    }
    if (err || !st.isFile()) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
  });
});

server.listen(PORT, () => {
  console.log(`\nGlamis 沙丘越野 本地服务器已启动（仅加载本地资源与本地存档）。`);
  console.log(`  游戏地址：http://localhost:${PORT}`);
  console.log('');
});
