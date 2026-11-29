// Online mode helpers for the desktop shell: nothing here stores accounts or game state locally.
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');

function loadRemoteUrl(dir) {
  let url = process.env.MSP2016_REMOTE_URL || '';
  if (!url) {
    try { url = JSON.parse(fs.readFileSync(path.join(dir, 'remote.json'), 'utf8')).remoteUrl || ''; } catch (_) {}
  }
  url = String(url).trim().replace(/\/+$/, '');
  try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? url : ''; } catch (_) { return ''; }
}

const clientFor = (u) => (u.protocol === 'https:' ? https : http);

// GET <remote>/api/ready -> true only on HTTP 200 (database connected).
function checkBackend(remoteUrl, timeoutMs = 20000) {
  return new Promise((resolve) => {
    let u;
    try { u = new URL('/api/ready', remoteUrl); } catch (_) { return resolve(false); }
    const req = clientFor(u).get(u, { timeout: timeoutMs }, (res) => { res.resume(); resolve(res.statusCode === 200); });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(false));
  });
}

// The SWF has a compiled-in local endpoint (127.0.0.1:1600). Forward it to the central server.
function startForwarder(remoteUrl, port = 1600) {
  const target = new URL(remoteUrl);
  const server = http.createServer((req, res) => {
    const headers = { ...req.headers, host: target.host };
    delete headers.connection;
    const up = clientFor(target).request(
      { protocol: target.protocol, hostname: target.hostname, port: target.port || undefined, method: req.method, path: req.url, headers, timeout: 60000 },
      (r) => { res.writeHead(r.statusCode || 502, r.headers); r.pipe(res); }
    );
    up.on('timeout', () => up.destroy(new Error('timeout')));
    up.on('error', () => {
      if (!res.headersSent) res.writeHead(503, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
      res.end('Server unavailable');
    });
    req.pipe(up);
  });
  server.on('error', (e) => console.error(`[forwarder] port ${port}: ${e.code || e.message}`));
  server.listen(port, '127.0.0.1');
  return server;
}

module.exports = { loadRemoteUrl, checkBackend, startForwarder };
