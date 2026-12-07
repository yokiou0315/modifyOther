'use strict';

/*
 * Clack Clack 动图后台 —— 零依赖 Node.js 服务
 * 启动: node admin/server.js   (默认 http://127.0.0.1:4317)
 * 环境变量: PORT 端口 / HOST 监听地址 / NO_OPEN=1 不自动打开浏览器
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

const ROOT = __dirname;
const PROJECT_ROOT = path.resolve(ROOT, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const UPLOAD_DIR = path.join(ROOT, 'uploads');
const DATA_DIR = path.join(ROOT, 'data');
const MANIFEST_PATH = path.join(DATA_DIR, 'animations.json');

const PORT = Number(process.env.PORT) || 4317;
const HOST = process.env.HOST || '127.0.0.1';
const MAX_BYTES = 25 * 1024 * 1024; // 单文件上限 25MB

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.gif': 'image/gif',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.apng': 'image/apng',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

for (const d of [UPLOAD_DIR, DATA_DIR]) fs.mkdirSync(d, { recursive: true });

// ---------------- 清单读写 ----------------
function readManifest() {
  try {
    const m = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
    if (!m || typeof m !== 'object') throw new Error('bad manifest');
    if (!m.slots || typeof m.slots !== 'object') m.slots = {};
    return m;
  } catch {
    return { slots: {} };
  }
}

function writeManifest(m) {
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(m, null, 2), 'utf8');
}

// 首次运行: 把项目根目录里已有的 gif 导入为默认动图
function seedDefaults() {
  const m = readManifest();
  const seeds = [
    ['typing', 'typing.gif', '敲键盘'],
    ['mouse', 'mouse.gif', '移动鼠标'],
    ['handover', 'handover.gif', '换班对峙'],
  ];
  let changed = false;
  for (const [slot, file, label] of seeds) {
    if (m.slots[slot]) continue;
    const src = path.join(PROJECT_ROOT, file);
    if (!fs.existsSync(src)) continue;
    const ext = path.extname(file).toLowerCase();
    const destName = slot + ext;
    fs.copyFileSync(src, path.join(UPLOAD_DIR, destName));
    const st = fs.statSync(src);
    m.slots[slot] = { label, file: destName, size: st.size, updatedAt: new Date().toISOString() };
    changed = true;
  }
  if (changed) writeManifest(m);
}
seedDefaults();

// ---------------- 工具函数 ----------------
// 读取文件头魔术字节，判断真实图片类型（防止仅改扩展名）
function detectExt(buf) {
  if (buf.length >= 6) {
    const head = buf.slice(0, 6).toString('latin1');
    if (head === 'GIF87a' || head === 'GIF89a') return '.gif';
  }
  if (buf.length >= 8 &&
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
    buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) return '.png';
  if (buf.length >= 12 &&
    buf.slice(0, 4).toString('latin1') === 'RIFF' &&
    buf.slice(8, 12).toString('latin1') === 'WEBP') return '.webp';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return '.jpg';
  return null;
}

const SLOT_RE = /^[A-Za-z0-9_-]{1,40}$/;

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function publicSlot(slot, info) {
  return {
    slot,
    label: info.label || slot,
    url: '/uploads/' + encodeURIComponent(info.file),
    file: info.file,
    size: info.size || 0,
    updatedAt: info.updatedAt || null,
  };
}

function listAnimations() {
  const m = readManifest();
  return Object.entries(m.slots).map(([slot, info]) => publicSlot(slot, info));
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (c) => {
      total += c.length;
      if (total > limit) {
        reject(Object.assign(new Error('file too large'), { code: 'TOO_LARGE' }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function serveFile(res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': CONTENT_TYPES[ext] || 'application/octet-stream',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
}

// ---------------- HTTP 服务 ----------------
const server = http.createServer(async (req, res) => {
  let pathname = '/';
  let parsed = null;
  try {
    parsed = new URL(req.url, 'http://' + (req.headers.host || HOST));
    pathname = decodeURIComponent(parsed.pathname);
  } catch {
    return sendJson(res, 400, { error: '请求地址非法' });
  }

  // CORS 预检
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,PUT,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type,x-filename',
    });
    return res.end();
  }

  try {
    // 列表
    if (pathname === '/api/animations' && req.method === 'GET') {
      return sendJson(res, 200, { slots: listAnimations() });
    }

    // 单个动图：PUT 上传/替换、DELETE 删除
    const m = pathname.match(/^\/api\/animations\/([^/]+)$/);
    if (m) {
      const slot = m[1];
      if (!SLOT_RE.test(slot)) {
        return sendJson(res, 400, { error: '标识名非法，仅支持字母、数字、- 和 _（1-40 位）' });
      }

      if (req.method === 'PUT') {
        let buf;
        try {
          buf = await readBody(req, MAX_BYTES);
        } catch {
          return sendJson(res, 413, { error: '文件过大，上限 25MB' });
        }
        if (!buf || buf.length === 0) return sendJson(res, 400, { error: '文件为空' });

        const ext = detectExt(buf);
        if (!ext) return sendJson(res, 400, { error: '不支持的图片格式（仅 GIF / PNG / WEBP / JPEG）' });

        let label = parsed.searchParams.get('label');
        if (label) label = label.slice(0, 60);

        const manifest = readManifest();
        const prev = manifest.slots[slot];
        const destName = slot + ext;
        fs.writeFileSync(path.join(UPLOAD_DIR, destName), buf);
        if (prev && prev.file && prev.file !== destName) {
          try { fs.unlinkSync(path.join(UPLOAD_DIR, prev.file)); } catch { /* ignore */ }
        }
        manifest.slots[slot] = {
          label: label || (prev && prev.label) || slot,
          file: destName,
          size: buf.length,
          updatedAt: new Date().toISOString(),
        };
        writeManifest(manifest);
        return sendJson(res, 200, { ok: true, slot: publicSlot(slot, manifest.slots[slot]) });
      }

      if (req.method === 'DELETE') {
        const manifest = readManifest();
        const prev = manifest.slots[slot];
        if (!prev) return sendJson(res, 404, { error: '不存在该动图' });
        try { fs.unlinkSync(path.join(UPLOAD_DIR, prev.file)); } catch { /* ignore */ }
        delete manifest.slots[slot];
        writeManifest(manifest);
        return sendJson(res, 200, { ok: true });
      }
    }

    // 上传目录静态访问
    if (pathname.startsWith('/uploads/')) {
      const name = path.basename(pathname);
      return serveFile(res, path.join(UPLOAD_DIR, name));
    }

    // 管理页面静态资源
    if (req.method === 'GET') {
      const rel = pathname === '/' ? '/index.html' : pathname;
      const safe = path.normalize(rel).replace(/^(\.\.[/\\])+/, '');
      const filePath = path.join(PUBLIC_DIR, safe);
      if (filePath.startsWith(PUBLIC_DIR) && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        return serveFile(res, filePath);
      }
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
  } catch (err) {
    console.error('[error]', err);
    sendJson(res, 500, { error: '服务器内部错误' });
  }
});

server.listen(PORT, HOST, () => {
  const url = 'http://' + HOST + ':' + PORT;
  console.log('Clack Clack 动图后台已启动');
  console.log('  地址: ' + url);
  console.log('  目录: ' + ROOT);
  if (!process.env.NO_OPEN) openBrowser(url);
});

function openBrowser(url) {
  try {
    if (process.platform === 'win32') exec('start "" "' + url + '"');
    else if (process.platform === 'darwin') exec('open "' + url + '"');
    else exec('xdg-open "' + url + '"');
  } catch { /* ignore */ }
}
