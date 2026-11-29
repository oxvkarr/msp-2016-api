// Serves game assets from a PRIVATE Cloudflare R2 bucket (via a Worker that checks X-Asset-Token)
// instead of the local public/ directory. Nothing is uploaded or listed from here: read-only GETs.
const https = require('https');
const http = require('http');
const path = require('path');

const BASE = String(process.env.R2_ASSET_BASE_URL || '').replace(/\/+$/, '');
const TOKEN = process.env.R2_ASSET_TOKEN || '';

exports.enabled = () => Boolean(BASE);

function safeRel(relDir, reqPath) {
  let p;
  try { p = decodeURIComponent(reqPath); } catch { return null; }
  if (p.includes('\0')) return null;
  const joined = path.posix.normalize(path.posix.join(relDir || '', p)).replace(/^\/+/, '');
  if (!joined || joined.startsWith('..') || joined.endsWith('/')) return null;
  return joined;
}

function fetchAsset(rel, res, { noStore = false, onMissing } = {}) {
  const url = `${BASE}/${rel.split('/').map(encodeURIComponent).join('/')}`;
  const client = url.startsWith('https:') ? https : http;
  const req = client.get(url, { headers: TOKEN ? { 'X-Asset-Token': TOKEN } : {}, timeout: 20000 }, (up) => {
    if (up.statusCode === 404 || up.statusCode === 403) {
      up.resume();
      return onMissing ? onMissing(up.statusCode) : res.status(404).end();
    }
    if (up.statusCode !== 200) {
      up.resume();
      console.error(`[R2] ${up.statusCode} for ${rel}`);
      return res.status(502).type('text/plain').send('Asset storage error');
    }
    for (const h of ['content-type', 'content-length', 'etag', 'last-modified']) {
      if (up.headers[h]) res.setHeader(h, up.headers[h]);
    }
    res.setHeader('Cache-Control', noStore ? 'no-store' : 'public, max-age=86400');
    up.pipe(res);
  });
  req.on('timeout', () => req.destroy(new Error('timeout')));
  req.on('error', (e) => {
    console.error(`[R2] request failed for ${rel}: ${e.message}`);
    if (!res.headersSent) res.status(502).type('text/plain').send('Asset storage unreachable');
  });
}
exports.fetchAsset = fetchAsset;

// Drop-in replacement for express.static(<public>/<relDir>) — falls through (next()) on a miss.
exports.middleware = (relDir, opts = {}) => (req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  const rel = safeRel(relDir, req.path);
  if (!rel) return next();
  fetchAsset(rel, res, { noStore: opts.noStore, onMissing: () => next() });
};
