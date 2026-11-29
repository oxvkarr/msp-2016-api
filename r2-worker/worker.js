// Cloudflare Worker in front of a PRIVATE R2 bucket. Bind the bucket as BUCKET and set secret ASSET_TOKEN.
// Deploy: wrangler deploy   (wrangler.toml below)
export default {
  async fetch(req, env) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
    const given = new TextEncoder().encode(req.headers.get('X-Asset-Token') || '');
    const want = new TextEncoder().encode(env.ASSET_TOKEN || '');
    if (!want.length || given.length !== want.length || !crypto.subtle.timingSafeEqual(given, want)) {
      return new Response('Forbidden', { status: 403 });
    }
    let key;
    try { key = decodeURIComponent(new URL(req.url).pathname.slice(1)); } catch { return new Response('Bad request', { status: 400 }); }
    if (!key || key.includes('..')) return new Response('Not found', { status: 404 });
    const obj = await env.BUCKET.get(key);
    if (!obj) return new Response('Not found', { status: 404 });
    const h = new Headers();
    obj.writeHttpMetadata(h);
    h.set('etag', obj.httpEtag);
    h.set('Cache-Control', 'public, max-age=86400');
    return new Response(req.method === 'HEAD' ? null : obj.body, { headers: h });
  },
};
