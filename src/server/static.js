import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon',
};
const TEXT = new Set(['.html', '.js', '.mjs', '.css', '.svg', '.json', '.webmanifest']);

/** Headers for every response. The app has no third-party resources, so the CSP can be strict. */
const SECURITY = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
  'content-security-policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self' ws: wss:; frame-ancestors 'none'",
};

/**
 * Static file handler. `roots` is [[urlPrefix, directory], ...], first match wins.
 * Path traversal is prevented by resolving the final path and checking it is INSIDE the directory
 * (a plain startsWith(dir) would also accept a sibling like `/public-secrets`).
 */
export function createStatic(roots) {
  const resolved = roots.map(([prefix, dir]) => [prefix, path.resolve(dir)]);
  return function serve(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'method not allowed');
    let p;
    try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return send(res, 400, 'bad request'); }
    if (p.includes('\0')) return send(res, 400, 'bad request');
    if (p === '/') p = '/index.html';
    const hit = resolved.find(([pre]) => p.startsWith(pre));
    if (!hit) return send(res, 404, 'not found');
    const [prefix, dir] = hit;
    const file = path.resolve(dir, '.' + path.sep + p.slice(prefix.length));
    if (file !== dir && !file.startsWith(dir + path.sep)) return send(res, 404, 'not found');
    let st;
    try { st = fs.statSync(file); } catch { return send(res, 404, 'not found'); }
    if (!st.isFile()) return send(res, 404, 'not found');

    const ext = path.extname(file);
    // Over a mobile link every request costs a radio round trip: compress text, let big vendor files be cached.
    const headers = {
      ...SECURITY,
      'content-type': MIME[ext] || 'application/octet-stream',
      'cache-control': p.startsWith('/vendor/') ? 'public, max-age=86400' : 'no-cache',
    };
    const gz = TEXT.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    if (gz) { headers['content-encoding'] = 'gzip'; headers.vary = 'accept-encoding'; }
    // Big vendor files (Phaser is 1.3 MB) are compressed once and kept in memory instead of on every request.
    if (gz && p.startsWith('/vendor/')) {
      const key = file + ':' + st.mtimeMs;
      let buf = gzCache.get(key);
      if (!buf) { try { buf = zlib.gzipSync(fs.readFileSync(file), { level: 9 }); } catch { return send(res, 500, 'error'); } gzCache.set(key, buf); }
      res.writeHead(200, { ...headers, 'content-length': buf.length });
      return res.end(req.method === 'HEAD' ? undefined : buf);
    }
    res.writeHead(200, headers);
    if (req.method === 'HEAD') return res.end();
    const stream = fs.createReadStream(file);
    stream.on('error', () => res.destroy());
    (gz ? stream.pipe(zlib.createGzip({ level: 6 })) : stream).pipe(res);
  };
}

const gzCache = new Map();

function send(res, code, text) {
  res.writeHead(code, { ...SECURITY, 'content-type': 'text/plain; charset=utf-8' }).end(text);
}
