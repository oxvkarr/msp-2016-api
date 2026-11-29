




const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');

const db = require('./database');
const guards = require('./guards');
const config = require('./config');

const router = express.Router();
const COOKIE = 'msp_admin';
const SESSION_TTL_MS = Number(process.env.ADMIN_SESSION_TTL_MS) || 8 * 60 * 60 * 1000;

const sessions = new Map();

console.log('[ADMIN] console sign-in is a moderator account and its game password.');
if (config.isPublicBind) {
  console.warn('[ADMIN] the console is reachable from outside this machine, so the anchor');
  console.warn('[ADMIN] accounts\' default password is an administrator credential. Change it.');
  console.warn(`[ADMIN] sign-in attempts are capped at ${config.adminLoginRatePerMinute}`
    + ' per address per minute (MSP2016_ADMIN_LOGIN_RATE_PER_MIN, 0 to disable).');
}

  function sweepSessions() {
    const now = Date.now();
    for (const [k, s] of sessions) {
      const exp = s && typeof s === 'object' ? s.exp : s;
      if (exp <= now) sessions.delete(k);
    }
  }

  function sessionOf(req) {
    const token = req.cookies ? req.cookies[COOKIE] : null;
    if (!token) return null;
    const s = sessions.get(token);
    if (!s) return null;
    const exp = s && typeof s === 'object' ? s.exp : s;
    if (exp <= Date.now()) { sessions.delete(token); return null; }
    return s && typeof s === 'object' ? s : { exp: s };
  }

  function isAuthed(req) {
    return !!sessionOf(req);
  }


router.use((req, res, next) => {
  req.cookies = {};
  const raw = req.headers.cookie;
  if (raw) {
    for (const part of raw.split(';')) {
      const i = part.indexOf('=');
      if (i > 0) req.cookies[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
    }
  }
  next();
});

  router.post('/admin/login', express.json(), async (req, res) => {
    try {
      const retryAfter = guards.adminLoginAllowed(req.ip);
      if (retryAfter) {
        res.setHeader('Retry-After', String(retryAfter));
        return res.status(429).json({ error: `Too many sign-in attempts. Try again in ${retryAfter}s.` });
      }
      const username = String((req.body && req.body.username) || '').trim();
      const password = String((req.body && req.body.password) || '');
      if (!username || !password) return res.status(401).json({ error: 'Username and password required.' });
      const account = await db.findAccountByUsername(username);
      const valid = account && db.verifyPassword(password, account.password_salt, account.password_hash);
      if (!valid) {
        console.log(`[ADMIN] failed login attempt from ${req.ip}`);
        return res.status(401).json({ error: 'Wrong username or password.' });
      }
      if (!account.moderator) {
        console.log(`[ADMIN] non-moderator login refused for ${account.username} from ${req.ip}`);
        return res.status(403).json({ error: 'Staff only — this account is not a moderator.' });
      }
      sweepSessions();
      const token = crypto.randomBytes(24).toString('hex');
      sessions.set(token, { exp: Date.now() + SESSION_TTL_MS, username: account.username, actorId: account.actor_id });
      res.cookie(COOKIE, token, {
        httpOnly: true, sameSite: 'strict', path: '/admin', maxAge: SESSION_TTL_MS,
      });
      console.log(`[ADMIN] login ok for ${account.username} from ${req.ip}`);
      res.json({ ok: true, expiresInMs: SESSION_TTL_MS, username: account.username, actorId: account.actor_id });
    } catch (e) { fail(res, e); }
  });

router.post('/admin/logout', (req, res) => {
  const token = req.cookies ? req.cookies[COOKIE] : null;
  if (token) sessions.delete(token);
  res.clearCookie(COOKIE, { path: '/admin' });
  res.json({ ok: true });
});

  router.get('/admin/session', (req, res) => {
    const s = sessionOf(req);
    if (!s) return res.json({ authed: false });
    res.json({ authed: true, username: s.username || null, actorId: s.actorId || null });
  });


router.use('/admin/api', (req, res, next) => {
  if (!isAuthed(req)) return res.status(401).json({ error: 'Not signed in.' });
  next();
});
router.use('/admin/api', express.json({ limit: '2mb' }));

const ok = (res, data) => res.json({ ok: true, ...data });
const fail = (res, err) => {

  const status = Number((err && err.status)) || 500;
  if (status >= 500) console.error('[ADMIN]', err);
  res.status(status).json({ error: String((err && err.message) || err) });
};
const intOf = (v, dflt) => (Number.isFinite(Number(v)) ? Number(v) : dflt);


const SECRET_KEYS = /^(password_?hash|password_?salt|access_?token)$/i;
function scrubAccount(row) {
  if (!row || typeof row !== 'object') return row;
  const out = {};
  for (const [k, v] of Object.entries(row)) {
    if (SECRET_KEYS.test(k)) continue;
    out[k] = v;
  }
  return out;
}


router.get('/admin/api/accounts', async (req, res) => {
  try {
    ok(res, { accounts: await db.searchAccounts(req.query.q, req.query.limit) });
  } catch (e) { fail(res, e); }
});

router.get('/admin/api/account/:actorId', async (req, res) => {
  try {
    const actorId = Number(req.params.actorId);
    const account = await db.findAccountByActorId(actorId);
    if (!account) return res.status(404).json({ error: 'No such actor.' });
    const [clothes, worn, colors, relationships, wallposts, levelGifts] = await Promise.all([
      db.getClothesForActor(actorId),
      db.getWornClothesForActor(actorId),
      db.getWornClothesColors(actorId),
      db.getRelationships(actorId),
      db.listWallPosts(actorId, 0, 25),
      db.getLevelGiftsGranted(actorId),
    ]);

    res.json({
      account: scrubAccount(account),
      clothes, worn, colors, levelGifts,
      relationships,
      wallposts: wallposts.rows,
      wallpostTotal: wallposts.total,
    });
  } catch (e) { fail(res, e); }
});

router.post('/admin/api/account/:actorId', async (req, res) => {
  try {
    const actorId = Number(req.params.actorId);
    const before = await db.findAccountByActorId(actorId);
    if (!before) return res.status(404).json({ error: 'No such actor.' });
    const body = req.body || {};
    const patch = {};
      for (const k of ['username', 'money', 'diamonds', 'fame', 'level', 'vipTier',
        'totalVipDays', 'membershipTimeout', 'moderator', 'gender', 'skinSwf',
        'banned', 'warned']) {
      if (Object.prototype.hasOwnProperty.call(body, k)) patch[k] = body[k];
    }
    if (body.clearMembership) patch.membershipTimeout = '';
    const after = await db.updateAccountFields(actorId, patch);


    if (Number.isFinite(Number(body.addMoney))) await db.addMoney(actorId, Number(body.addMoney));
    if (Number.isFinite(Number(body.addFame))) await db.addFame(actorId, Number(body.addFame));
    if (Number.isFinite(Number(body.addDiamonds))) await db.addDiamonds(actorId, Number(body.addDiamonds));
    if (Number.isFinite(Number(body.setLevel))) await db.setLevel(actorId, Number(body.setLevel));
    if (body.mood && typeof body.mood === 'object') {
      await db.updateMood(actorId, {
        moodText: String(body.mood.TextLine || ''),
        moodFigure: String(body.mood.FigureAnimation || ''),
        moodFace: String(body.mood.FaceAnimation || 'neutral'),
        moodMouth: String(body.mood.MouthAnimation || 'none'),
        moodIsBrag: !!body.mood.IsBrag,
      });
    }
    if (Array.isArray(body.addClothes)) {
      await db.addClothes(actorId, body.addClothes.map(Number).filter(Number.isFinite));
    }
    if (Array.isArray(body.removeClothes)) {
      const remove = body.removeClothes.map(Number).filter(Number.isFinite);
      if (remove.length) await db.removeClothes(actorId, remove);
    }
    const final = await db.findAccountByActorId(actorId);
    const changed = Object.keys(patch).filter((k) => String(before[k]) !== String(final[k]));
    console.log(`[ADMIN] account ${actorId} updated: ${changed.join(', ') || 'no-op'} by ${req.ip}`);
    res.json({ ok: true, account: scrubAccount(final), changed });
  } catch (e) { fail(res, e); }
});


router.get('/admin/api/clothes', async (req, res) => {
  try {
    let catalog = [];
    try {

      const gateway = require('./gateway-server');
      catalog = typeof gateway.clothesCatalogSummary === 'function' ? gateway.clothesCatalogSummary() : [];
    } catch (e) {
      console.error('[ADMIN] catalog unavailable:', e.message);
    }
    let owned = [];
    if (req.query.actorId) owned = await db.getClothesForActor(Number(req.query.actorId));
    ok(res, { catalog, owned });
  } catch (e) { fail(res, e); }
});

router.get('/admin/api/categories', async (req, res) => {
  try {
    const gateway = require('./gateway-server');
    const catalog = typeof gateway.clothesCatalogSummary === 'function' ? gateway.clothesCatalogSummary() : [];
    const byCategory = {};
    for (const item of catalog) {
      const key = item.categoryId;
      byCategory[key] = byCategory[key] || { categoryId: key, categoryName: item.categoryName, items: [] };
      byCategory[key].items.push(item);
    }

    if (!CATEGORY_TABLE.length) refreshCategoryTable();
    ok(res, { categories: Object.values(byCategory), rows: CATEGORY_TABLE });
  } catch (e) { fail(res, e); }
});



const LOG_FILES = {
  requests: 'requests.log',
  gateway: 'gateway-unhandled.log',
  soap: 'soap-unhandled.log',
  mood: 'mood.log',
  behavior: 'behavior.log',
  timing: 'gateway-timing.log',
};
router.get('/admin/api/logs', (req, res) => {
  res.json({ files: Object.entries(LOG_FILES).map(([k, v]) => ({ key: k, file: v })) });
});
router.get('/admin/api/logs/:name', (req, res) => {
  const file = LOG_FILES[req.params.name];
  if (!file) return res.status(400).json({ error: 'Unknown log.' });
  const full = path.join(__dirname, '..', 'logs', file);
  let text = '';
  try {
    text = fs.readFileSync(full, 'utf8');
  } catch (e) {
    return res.status(200).json({ text: `(no ${file} yet)`, size: 0 });
  }
  const lines = Math.min(5000, Math.max(1, intOf(req.query.lines, 300)));
  const filter = String(req.query.filter || '').toLowerCase();
  let out = text.split(/\r?\n/);
  if (filter) out = out.filter((l) => l.toLowerCase().includes(filter));
  const total = out.length;
  ok(res, { text: out.slice(-lines).join('\n'), total, size: text.length });
});


router.get('/admin/api/data/:what', async (req, res) => {
  try {
    const limit = intOf(req.query.limit, 200);
    switch (req.params.what) {
      case 'relationships': return ok(res, { rows: await db.listRelationships(limit) });
      case 'wallposts': {
        const { rows, total } = await db.listWallPosts(intOf(req.query.actorId, 586684), 0, limit);
        return ok(res, { rows, total });
      }
      case 'tickets': return ok(res, { rows: await db.listTickets(limit) });
      case 'snapshots': return ok(res, { rows: await db.listSnapshotsMeta(limit) });
      case 'highscores': return ok(res, { rows: await db.listHighscoreActors() });
      case 'counts': return ok(res, { counts: await db.adminCounts() });
      default: return res.status(400).json({ error: 'Unknown dataset.' });
    }
  } catch (e) { fail(res, e); }
});




  router.get('/admin/api/snapshot-image/:actorId', async (req, res) => {
    try {
      const img = await db.latestSnapshotImage(Number(req.params.actorId), req.query.type);
      if (!img) return res.status(404).send('');
      res.type('image/jpeg').send(img);
    } catch (e) { fail(res, e); }
  });




  router.get('/admin/api/stats', async (req, res) => {
    try {
      return ok(res, await db.adminStats());
    } catch (e) { fail(res, e); }
  });



  router.get('/admin/api/account/:actorId/detail', async (req, res) => {
    try {
      const actorId = Number(req.params.actorId);
      const account = await db.findAccountByActorId(actorId);
      if (!account) return res.status(404).json({ error: 'No such actor.' });
      const counts = await db.userDetailCounts(actorId);
      return ok(res, { account: scrubAccount(account), counts });
    } catch (e) { fail(res, e); }
  });


  router.get('/admin/api/looks', async (req, res) => {
    try {
      return ok(res, { rows: await db.listAllLooks(intOf(req.query.limit, 50)) });
    } catch (e) { fail(res, e); }
  });
  router.delete('/admin/api/looks/:lookId', async (req, res) => {
    try {
      const gone = await db.deleteLook(req.params.lookId);
      console.log(`[ADMIN] look ${req.params.lookId} deleted by ${req.ip}`);
      return ok(res, { deleted: !!gone });
    } catch (e) { fail(res, e); }
  });



  router.get('/admin/api/wallposts/recent', async (req, res) => {
    try {
      return ok(res, { rows: await db.listRecentWallPosts(intOf(req.query.limit, 50)) });
    } catch (e) { fail(res, e); }
  });
  router.delete('/admin/api/wallposts/:wallPostId', async (req, res) => {
    try {
      const gone = await db.deleteWallPost(Number(req.params.wallPostId));
      console.log(`[ADMIN] wallpost ${req.params.wallPostId} deleted by ${req.ip}`);
      return ok(res, { deleted: !!gone });
    } catch (e) { fail(res, e); }
  });



  router.get('/admin/api/autographs/top', async (req, res) => {
    try {
      return ok(res, { rows: await db.topAutographs(intOf(req.query.limit, 25)) });
    } catch (e) { fail(res, e); }
  });


router.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'admin.html'));
});





const UPLOAD_ROOT = path.join(__dirname, '..', 'public');


const CLOTH_FOLDER = {
  1: 'hair', 2: 'tops', 3: 'bottoms', 10: 'footwear', 11: 'footwear',
  13: 'headwear', 14: 'headwear', 15: 'headwear', 25: 'accessories',
  26: 'accessories', 27: 'accessories', 45: 'accessories',
  6: 'tops', 7: 'tops', 8: 'bottoms', 9: 'bottoms', 60: 'bottoms', 61: 'bottoms',
  12: 'footwear', 24: 'stuff', 46: 'stuff',
};
const FACE_FOLDER = { eye: 'faceparts/eyes', nose: 'faceparts/noses', mouth: 'faceparts/mouths', eyeshadow: 'faceparts/eyeshadow' };

const ASSET_FOLDER = {
  pet: 'clickitems',
  monster: 'bonsters',
  animation: 'animations',
  movie: 'movies',
  background: 'pictures',
  picture: 'pictures',
  poster: 'pictures',
};

const ASSET_KIND = {
  pet: 'clickitem',
  monster: 'clickitem',
  animation: 'animation',
};

const ANIMATION_CATEGORY_NAMES = {
  14: 'Acting & Dancing', 15: 'Love & Emotions', 16: 'Fighting', 17: 'Poses',
  18: 'Fun & Cool', 19: 'Party & Fashion', 20: 'Wild & Crazy', 21: 'Sporty',
  22: 'Animals & Pets', 23: 'Basic',
};

const IMAGE_TYPES = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif' };

function safeName(name, ext) {

  const base = String(name || '').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 60) || 'asset';
  return base + (ext || '');
}


const DRAGONBONE_SET_FILES = ['skeleton.jsonc', 'texture.jsonc', 'texture.dbswf'];
const DRAGONBONE_PART_DIR = { eye: 'eyes', nose: 'noses', mouth: 'mouths', eyeshadow: 'eyeshadow' };


function dragonboneSetStatus(kind, setName) {
  const part = DRAGONBONE_PART_DIR[kind];
  const set = String(setName || '').replace(/^\/+/, '');
  if (!part || !set || set.split('/').includes('..')) return [];
  const dir = path.join(UPLOAD_ROOT, 'swf', 'dragonbone_faceparts', part, set);
  return DRAGONBONE_SET_FILES.filter((f) => {
    try { return fs.statSync(path.join(dir, f)).isFile(); } catch { return false; }
  });
}

function catalogArtPath(row) {
  const swfRel = String(row.swf || '').replace(/^\/+/, '');
  if (!swfRel || swfRel.split('/').includes('..')) return null;

  if (row.dragonBone && FACE_FOLDER[row.kind]) {
    const present = dragonboneSetStatus(row.kind, swfRel);
    return present.length === DRAGONBONE_SET_FILES.length ? present : null;
  }
  let folder;
  if (row.kind === 'cloth') folder = CLOTH_FOLDER[Number(row.categoryId)];
  else if (FACE_FOLDER[row.kind]) folder = FACE_FOLDER[row.kind];
  if (!folder) return null;
  const base = path.join(UPLOAD_ROOT, 'swf', folder);
  for (const ext of row.kind === 'cloth' ? ['.swf'] : ['.swf', '.png']) {
    const p = path.join(base, swfRel + ext);
    if (fs.existsSync(p)) return p;
  }
  return null;
}





const zlib = require('zlib');


const SWF_PART_NAMES = [
  'FrontHead', 'BehindFrontHead', 'SideHead', 'BehindSideHead',
  'FrontNeck', 'SideNeck',
  'FrontTorso', 'SideTorso',
  'FrontHips', 'SideHips',
  'FrontLeftUpperArm', 'SideLeftUpperArm', 'FrontRightUpperArm', 'SideRightUpperArm',
  'FrontLeftLowerArm', 'SideLeftLowerArm', 'FrontRightLowerArm', 'SideRightLowerArm',
  'FrontLeftUpperLeg', 'SideLeftUpperLeg', 'FrontRightUpperLeg', 'SideRightUpperLeg',
  'FrontLeftLowerLeg', 'SideLeftLowerLeg', 'FrontRightLowerLeg', 'SideRightLowerLeg',
  'FrontLeftFoot', 'SideLeftFoot', 'FrontRightFoot', 'SideRightFoot',
];

const SWF_PART_REGION = [
  [/head/i, 'head'], [/neck/i, 'neck'], [/torso/i, 'torso'], [/hips/i, 'hips'],
  [/foot/i, 'foot'], [/leg/i, 'leg'], [/arm/i, 'arm'],
];
function regionOfPartName(name) {
  for (const [rx, region] of SWF_PART_REGION) if (rx.test(name)) return region;
  return null;
}

const REGION_PRIORITY = ['foot', 'hips', 'torso', 'head', 'neck', 'leg', 'arm'];


const REGION_SUGGESTIONS = {
  head: [13, 27, 26, 1],
  torso: [2, 25, 45],
  hips: [3, 61, 60, 9, 8],
  foot: [11, 10, 12],
  arm: [], leg: [], neck: [],
};


const FILENAME_HINTS = [
  [/hair/i, 1], [/top|shirt|sweater|blouse/i, 2], [/jumper|hoodie/i, 6], [/tee/i, 7],
  [/pant|jean|short|skirt|bottom|trouser/i, 3], [/shoe|sneak/i, 11], [/boot/i, 12],
  [/hat|cap|helmet|bow|beanie|headphone|headset/i, 13],
  [/glass|sunglass|shade/i, 27], [/earring/i, 26], [/bag|purse/i, 25],
  [/scarf|shawl/i, 45], [/gloss/i, 25],
];


function endsOnNameBoundary(body, at, len) {
  const after = body[at + len];
  return !(after >= 0x41 && after <= 0x5a) && !(after >= 0x61 && after <= 0x7a)
    && !(after >= 0x30 && after <= 0x39) && after !== 0x5f;
}

function analyzeClothSwf(buffer, filename = '') {
  let body = buffer;
  let compressed = false;
  if (buffer.length > 3 && buffer[0] === 0x43 && buffer[1] === 0x57 && buffer[2] === 0x53) {

    try {
      body = zlib.inflateSync(buffer.subarray(8));
      compressed = true;
    } catch {
      return { ok: false, reason: 'Could not decompress this SWF (corrupt or unusual compression). Pick a category manually.', regions: [], clips: [] };
    }
  } else if (!(buffer.length > 3 && buffer[0] === 0x46 && buffer[1] === 0x57 && buffer[2] === 0x53)) {
    return { ok: false, reason: 'Not an SWF file (expected a CWS or FWS header). Pick a category manually.', regions: [], clips: [] };
  }

  const clips = [];
  for (const name of SWF_PART_NAMES) {
    const bytes = Buffer.from(name, 'ascii');
    let from = 0;
    for (;;) {
      const at = body.indexOf(bytes, from);
      if (at === -1) break;
      if (endsOnNameBoundary(body, at, bytes.length)) clips.push(name);
      from = at + 1;
    }
  }
  const unique = [...new Set(clips)];
  const regions = [...new Set(unique.map(regionOfPartName).filter(Boolean))];
  const primary = REGION_PRIORITY.find((r) => regions.includes(r)) || null;


  const hint = FILENAME_HINTS.find(([rx]) => rx.test(filename));
  const regionCats = REGION_SUGGESTIONS[primary] || [];
  let suggested = [];
  let basis = null;
  if (hint && (!primary || regionCats.includes(hint[1]) || !CATEGORY_REGION[hint[1]])) {
    suggested = [hint[1]];
    basis = 'the file name';
  } else if (regionCats.length) {
    suggested = [regionCats[0]];
    basis = 'the body-part clips inside the file';
  }
  return {
    ok: true,
    compressed,
    regions,
    primaryRegion: primary,
    clips: unique.sort(),
    suggestedCategories: suggested,
    confidence: regions.length === 0 ? 'none' : 'good',
    basis,
    note: regions.length === 0
      ? 'No body-part clip names found in this file, so the category could not be guessed from the art. Pick one manually.'
      : `The art clips attach to the ${regions.join(', ')}.`
        + (suggested.length
          ? ` Guessed ${suggested.length === 1 ? 'a category' : 'categories'} from ${basis}.`
          : ' No category matched that body part - pick one manually.'),
  };
}


const CATEGORY_REGION = {
  1: 'head', 13: 'head', 14: 'head', 15: 'head', 26: 'head', 27: 'head', 28: 'head', 29: 'head', 30: 'head',
  2: 'torso', 6: 'torso', 7: 'torso', 25: 'torso', 45: 'torso', 32: 'torso',
  3: 'hips', 8: 'hips', 9: 'hips', 60: 'hips', 61: 'hips', 43: 'hips',
  10: 'foot', 11: 'foot', 12: 'foot',
  34: 'arm', 35: 'arm', 36: 'arm', 37: 'arm',
  38: 'leg', 39: 'leg', 40: 'leg', 41: 'leg',
  42: 'torso', 44: 'neck',
};

const CATEGORY_NO_REGION = new Set([19, 20, 21, 22, 23, 24, 33, 46, 47, 31, 5]);


function categoryTable() {
  const gw = require('./gateway-server');
  const rows = typeof gw.clothesCategoryTable === 'function' ? gw.clothesCategoryTable() : [];
  return rows.map((r) => Object.assign({}, r, {
    folder: CLOTH_FOLDER[r.id] || null,
    region: CATEGORY_REGION[r.id] || null,
    noRegion: CATEGORY_NO_REGION.has(r.id),

    sharesSlotWith: (typeof gw.categoriesSharingSlot === 'function'
      ? gw.categoriesSharingSlot(r.slotTypeId) : [])
      .filter((x) => x.id !== r.id).map((x) => x.name),
  }));
}
const CATEGORY_TABLE = [];
function refreshCategoryTable() {
  CATEGORY_TABLE.length = 0;
  for (const r of categoryTable()) CATEGORY_TABLE.push(r);
}
refreshCategoryTable();





const FACEPART_TOKENS = {
  eye: ['Eye', 'eye', 'Eyes', 'eyes', 'Eyebrow', 'Eyelash', 'Iris', 'Eyelid'],
  nose: ['Nose', 'nose', 'Noses', 'noses', 'Nostril'],
  mouth: ['Mouth', 'mouth', 'Mouths', 'mouths', 'Lips', 'lips', 'Lip'],
};
const FACEPART_PALETTES = {
  eye: '0x0000ff,0x000000',
  nose: '',
  mouth: '0xff0000',
  eyeshadow: '0x000000,0x808080',
};
function analyzeFacepartSwf(buffer, filename = '') {
  let body = buffer;
  if (buffer.length > 3 && buffer[0] === 0x43 && buffer[1] === 0x57 && buffer[2] === 0x53) {
    try { body = zlib.inflateSync(buffer.subarray(8)); }
    catch {
      return { ok: false, reason: 'Could not decompress this SWF. Pick the part manually.', regions: [] };
    }
  } else if (!(buffer.length > 3 && buffer[0] === 0x46 && buffer[1] === 0x57 && buffer[2] === 0x53)) {
    return { ok: false, reason: 'Not an SWF file. Pick the part manually.', regions: [] };
  }
  const text = body.toString('latin1');
  const isWord = (t, at, len) => {
    const before = at > 0 ? text.charCodeAt(at - 1) : 0;
    const after = at + len < text.length ? text.charCodeAt(at + len) : 0;
    const word = (c) => (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c === 95;
    return !word(before) && !word(after);
  };
  const scores = { eye: 0, nose: 0, mouth: 0 };
  const hits = { eye: [], nose: [], mouth: [] };
  for (const [kind, tokens] of Object.entries(FACEPART_TOKENS)) {
    for (const tok of tokens) {
      let at = -1, n = 0;
      while ((at = text.indexOf(tok, at + 1)) >= 0 && n < 4) {
        if (isWord(text, at, tok.length)) { n++; if (!hits[kind].includes(tok)) hits[kind].push(tok); }
      }
      scores[kind] += n;
    }
  }

  const lower = String(filename || '').toLowerCase();
  const hinted = /eye|brow|lash/.test(lower) ? 'eye' : /nose|nostril/.test(lower) ? 'nose'
    : /mouth|lip/.test(lower) ? 'mouth' : /shadow/.test(lower) ? 'eyeshadow' : null;
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  let kind = ranked[0][1] > 0 ? ranked[0][0] : (hinted && hinted !== 'eyeshadow' ? hinted : null);

  if (hinted && hinted !== 'eyeshadow' && ranked[0][1] <= 1 && scores[hinted] !== undefined) kind = hinted;
  if (!kind) {
    return {
      ok: true, kind: null, confidence: 'none', palette: '',
      regions: [], folder: null,
      note: 'No part-type tokens found in this file, so the part could not be guessed. Pick one manually - the palette fills in once you do.',
    };
  }
  return {
    ok: true, kind, confidence: 'good',
    palette: FACEPART_PALETTES[kind] || '',
    regions: hits[kind],
    folder: 'faceparts/' + (kind === 'eye' ? 'eyes' : kind === 'nose' ? 'noses' : 'mouths'),
    basis: ranked[0][1] > 1 ? 'the symbols inside the file' : 'the file name',
    note: `The art looks like ${kind === 'eye' ? 'eyes' : kind} - it goes in swf/faceparts/` +
      (kind === 'eye' ? 'eyes' : kind === 'nose' ? 'noses' : 'mouths') + '/.',
  };
}

router.post('/admin/api/analyze-facepart', express.raw({ type: '*/*', limit: '25mb' }), async (req, res) => {
  try {
    const file = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (file.length < 32) return res.status(400).json({ error: 'File missing or too small.' });
    res.json(analyzeFacepartSwf(file, String(req.query.name || '')));
  } catch (e) { fail(res, e); }
});

router.post('/admin/api/analyze-cloth', express.raw({ type: '*/*', limit: '25mb' }), async (req, res) => {
  try {
    const file = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (file.length < 32) return res.status(400).json({ error: 'File missing or too small.' });
    res.json(analyzeClothSwf(file, String(req.query.name || '')));
  } catch (e) { fail(res, e); }
});



router.get('/admin/api/catalog', async (req, res) => {
  try {
    const rows = await db.listCatalogItems(req.query.kind);
    const gw = require('./gateway-server');
    const metaOf = (id) => (typeof gw.clothesCategoryMeta === 'function' ? gw.clothesCategoryMeta(id) : null);
    const withFlags = rows.map((r) => {
      const meta = r.kind === 'cloth' ? metaOf(Number(r.categoryId)) : null;
      const conflicts = meta && typeof gw.categoriesSharingSlot === 'function'
        ? gw.categoriesSharingSlot(meta.SlotTypeId).filter((x) => x.id !== Number(r.categoryId))
        : [];
      return Object.assign({}, r, {
        missingArt: catalogArtPath(r) === null,

        setPresent: r.dragonBone && FACE_FOLDER[r.kind] ? dragonboneSetStatus(r.kind, r.swf) : null,
        folder: r.kind === 'cloth' ? (CLOTH_FOLDER[Number(r.categoryId)] || null) : (FACE_FOLDER[r.kind] ? FACE_FOLDER[r.kind].split('/').pop() : null),
        slotTypeId: meta ? meta.SlotTypeId : null,
        slotName: meta ? meta.SlotTypeName : null,
        categoryName: meta ? meta.Name : null,
        region: r.kind === 'cloth' ? (CATEGORY_REGION[Number(r.categoryId)] || null) : null,

        conflictsWithItems: r.kind === 'cloth'
          ? rows.filter((o) => o.kind === 'cloth' && Number(o.id) !== Number(r.id)
            && Number(o.categoryId) !== Number(r.categoryId)
            && meta && metaOf(Number(o.categoryId))
            && metaOf(Number(o.categoryId)).SlotTypeId === meta.SlotTypeId)
            .map((o) => ({ id: Number(o.id), name: String(o.name), categoryId: Number(o.categoryId) }))
          : [],
      });
    });
    if (!CATEGORY_TABLE.length) refreshCategoryTable();
    ok(res, {
      rows: withFlags,
      categoryNames: Object.fromEntries(CATEGORY_TABLE.map((c) => [c.id, c.name])),
      categories: CATEGORY_TABLE,
      clothFolders: CLOTH_FOLDER,
      missingArtCount: withFlags.filter((r) => r.missingArt).length,
    });
  } catch (e) { fail(res, e); }
});


router.post('/admin/api/catalog/prune-missing', async (req, res) => {
  try {
    const rows = await db.listCatalogItems();
    const dead = rows.filter((r) => catalogArtPath(r) === null);
    for (const d of dead) await db.deleteCatalogItem(d.kind, d.id);
    const gateway = require('./gateway-server');
    if (typeof gateway.ensureCatalogReady === 'function') await gateway.ensureCatalogReady();
    if (typeof gateway.refreshCatalogs === 'function') await gateway.refreshCatalogs();
    console.log(`[ADMIN] pruned ${dead.length} catalog item(s) with no art on disk`);
    ok(res, { removed: dead.length, names: dead.map((d) => `${d.kind}/${d.id} ${d.name}`) });
  } catch (e) { fail(res, e); }
});


router.post('/admin/api/upload', express.raw({ type: '*/*', limit: '25mb' }), async (req, res) => {
  try {
    const q = req.query || {};
    const kind = String(q.kind || 'cloth');
    const name = String(q.name || '').trim();
    const categoryId = intOf(q.categoryId, 0);
    const file = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (file.length < 32) return res.status(400).json({ error: 'File missing or too small.' });
    if (!name) return res.status(400).json({ error: 'Give the item a name.' });

    const isImage = IMAGE_TYPES[String(req.headers['content-type'] || '').toLowerCase()];
    const isSwf = file[0] === 0x43 && file[1] === 0x57 && file[2] === 0x53
      || file[0] === 0x46 && file[1] === 0x57 && file[2] === 0x53;
    const isKnownImage = !!isImage;


    if (kind === 'asset') {
      const slot = String(q.slot || '');
      const folder = ASSET_FOLDER[slot];
      if (!folder) {
        return res.status(400).json({ error: `Unknown upload slot "${slot}". Use pet, monster, animation, movie, background, picture or poster.` });
      }
      if (!isSwf && !isKnownImage) {
        return res.status(400).json({ error: 'Use an SWF, PNG, JPG or GIF.' });
      }
      const assetExt = isSwf ? '.swf' : path.extname(safeName(name, '')).toLowerCase() || isImage || '.png';
      const assetDir = path.join(UPLOAD_ROOT, 'swf', folder);
      await fs.promises.mkdir(assetDir, { recursive: true });
      const base = safeName(name, '');
      const assetFile = base + assetExt;
      await fs.promises.writeFile(path.join(assetDir, assetFile), file);

      const assetKind = ASSET_KIND[slot];
      let catalogInfo = null;

      if (assetKind === 'clickitem') {

        const rows = await db.listClickItems();
        const used = new Set(rows.map((r) => Number(r.clickItemId)));
        let id = intOf(q.id, 0);
        if (!id || used.has(id)) { id = 100; while (used.has(id)) id += 1; }
        await fs.promises.writeFile(path.join(assetDir, `${base}_1.swf`), file);
        const doc = {
          clickItemId: id,
          name: name || base,
          description: String(q.description || ''),
          swf: base,
          price: intOf(q.price, 1000),
          diamondsPrice: intOf(q.diamondsPrice, 0),
          maxStage: 1,
          themeId: 0,
          discount: 0,
          uploaded: true,
        };
        const saved = await db.upsertClickItem(doc);
        catalogInfo = { type: 'clickitem', id: saved.clickItemId, file: `${base}_1.swf` };
      } else if (assetKind === 'animation') {

        const rows = await db.listAnimations();
        const used = new Set(rows.map((r) => Number(r.animationId)));
        let id = intOf(q.id, 0);
        if (!id || used.has(id)) { id = 1000; while (used.has(id)) id += 1; }
        const frameLabel = String(q.frameLabel || base);
        const doc = {
          animationId: id,
          name: name || frameLabel,
          frameLabel,
          animationCategoryId: intOf(q.categoryId, 23),
          price: intOf(q.price, 100),
          diamondsPrice: intOf(q.diamondsPrice, 0),
          level: intOf(q.level, 1),
          levelId: intOf(q.level, 1),
          vip: intOf(q.vip, -1),
          isLoop: q.isLoop !== '0',
          givenFreeToUsers: q.free === '1',
          uploaded: true,
        };
        const saved = await db.upsertAnimation(doc);
        catalogInfo = { type: 'animation', id: saved.animationId, file: `${frameLabel}.swf` };

        await db.ensureAnimationSnapshots();
      }

      console.log(`[ADMIN] uploaded ${slot} "${name}" -> swf/${folder}/${assetFile} (${file.length} bytes)`
        + (catalogInfo ? ` + catalog ${catalogInfo.type}#${catalogInfo.id}` : ''));
      return res.json({
        ok: true,
        item: { kind: assetKind || 'asset', slot, name: name || slot, id: catalogInfo ? catalogInfo.id : 0, swf: path.basename(assetFile, assetExt) },
        catalog: catalogInfo,
        url: `/assets/swf/${folder}/${assetFile}`,
        bytes: file.length,
        isImage: !isSwf,

        playUrl: catalogInfo && catalogInfo.type === 'clickitem' ? `/assets/swf/${folder}/${catalogInfo.file}` : null,
      });
    }


    let folder, fileName, ext, swfName;
    const wantDragon = q.dragonBone === '1';
    if (kind === 'cloth') {
      folder = CLOTH_FOLDER[categoryId];
      if (!folder) {
        return res.status(400).json({ error: `Category ${categoryId} has no asset folder. Pick a clothing category.` });
      }
      if (!isSwf) return res.status(400).json({ error: 'Clothing must be an SWF (CWS/FWS). Animated art only - a PNG would load as a non-wearable image.' });
      ext = '.swf';
      swfName = safeName(name, '');
      fileName = swfName + ext;
    } else if (wantDragon) {

      if (!FACE_FOLDER[kind]) return res.status(400).json({ error: `Unknown kind "${kind}".` });
      if (!isSwf && !isKnownImage && !/\.(jsonc|dbswf|swf|png|jpg|gif)$/i.test(String(q.filename || ''))) {
        return res.status(400).json({ error: 'A DragonBones set needs its skeleton.jsonc, texture.jsonc and texture.dbswf files (one upload each).' });
      }
      const setName = safeName(String(q.set || name), '');
      if (!setName) return res.status(400).json({ error: 'Give the set a name first.' });
      const member = String(q.filename || 'upload.bin').split(/[\\/]/).pop().replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 80) || 'upload.bin';
      const part = DRAGONBONE_PART_DIR[kind];
      const setDir = path.join(UPLOAD_ROOT, 'swf', 'dragonbone_faceparts', part, setName);
      await fs.promises.mkdir(setDir, { recursive: true });
      await fs.promises.writeFile(path.join(setDir, member), file);

      const rows = await db.listCatalogItems(kind);
      const used = new Set(rows.map((r) => Number(r.id)));
      let id = intOf(q.id, 0);
      const sameSet = rows.find((r) => r.dragonBone && r.swf === setName);
      if (sameSet) id = Number(sameSet.id);
      if (!id || (used.has(id) && !sameSet)) { id = 1; while (used.has(id)) id += 1; }
      const doc = {
        kind, id, name: name || setName, swf: setName, filename: '',
        categoryId: 0, price: intOf(q.price, 100), diamondsPrice: intOf(q.diamondsPrice, 0),
        shopId: q.hidden === '1' ? -100 : 0, skinId: intOf(q.skinId, 0),
        regNewUser: intOf(q.regNewUser, 3), dragonBone: true, hidden: q.hidden === '1',
        defaultColors: String(q.defaultColors || ''), uploaded: true,
      };
      await db.upsertCatalogItem(doc);
      const gateway = require('./gateway-server');
      if (typeof gateway.ensureCatalogReady === 'function') await gateway.ensureCatalogReady();
      if (typeof gateway.refreshCatalogs === 'function') await gateway.refreshCatalogs();
      const present = dragonboneSetStatus(kind, setName);
      const missing = DRAGONBONE_SET_FILES.filter((f) => !present.includes(f));
      console.log(`[ADMIN] uploaded dragonbones ${kind}/${setName}/${member} (${file.length} bytes) present=[${present.join(',')}]`);
      return res.json({
        ok: true, item: doc,
        url: `/assets/swf/dragonbone_faceparts/${part}/${setName}/${member}`,
        bytes: file.length, isImage: false,
        setComplete: missing.length === 0,
        setPresent: present, setMissing: missing,
      });
    } else {

      if (!FACE_FOLDER[kind]) return res.status(400).json({ error: `Unknown kind "${kind}".` });
      folder = FACE_FOLDER[kind];
      if (!isSwf && !isImage) return res.status(400).json({ error: 'Beauty items must be an SWF or a PNG/JPG/GIF.' });
      ext = isSwf ? '.swf' : (isImage || '.png');
      swfName = safeName(name, '');
      fileName = swfName + ext;
    }

    const dir = path.join(UPLOAD_ROOT, 'swf', folder);
    await fs.promises.mkdir(dir, { recursive: true });
    const dest = path.join(dir, fileName);
    await fs.promises.writeFile(dest, file);


    const rows = await db.listCatalogItems(kind);
    const used = new Set(rows.map((r) => Number(r.id)));
    let id = intOf(q.id, 0);
    if (!id || used.has(id)) {
      id = 1;
      while (used.has(id)) id += 1;
    }

      const doc = {
        kind,
        id,
        name,
        swf: swfName,
        filename: '',
        categoryId: kind === 'cloth' ? categoryId : 0,
        price: intOf(q.price, 100),
        diamondsPrice: intOf(q.diamondsPrice, 0),

        shopId: q.hidden === '1' ? -100 : 0,
        skinId: intOf(q.skinId, 0),
        regNewUser: intOf(q.regNewUser, 3),
        dragonBone: q.dragonBone === '1',
        hidden: q.hidden === '1',




        showInRegister: q.showInRegister === '1',

        defaultColors: String(q.defaultColors || ''),
        uploaded: true,
      };
      if (doc.showInRegister && kind === 'cloth') {
        const okCats = [1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 60, 61, 70, 71];
        if (!okCats.includes(Number(doc.categoryId))) {
          return res.status(400).json({ error: `Category ${doc.categoryId} is not understood by the signup picker (safe: ${okCats.join(',')}). Uncheck "show in registration" or pick a safe category.` });
        }
      }
    await db.upsertCatalogItem(doc);


    const gateway = require('./gateway-server');
    if (typeof gateway.ensureCatalogReady === 'function') await gateway.ensureCatalogReady();
    if (typeof gateway.refreshCatalogs === 'function') await gateway.refreshCatalogs();

    console.log(`[ADMIN] uploaded ${kind} "${name}" id=${id} -> swf/${folder}/${fileName} (${file.length} bytes)`);
    res.json({
      ok: true, item: doc,
      url: `/assets/swf/${folder}/${fileName}`,
      bytes: file.length,
      isImage: !!isImage,
    });
  } catch (e) { fail(res, e); }
});

router.post('/admin/api/catalog/update', async (req, res) => {
  try {
    const b = req.body || {};
    if (!b.kind || !Number.isFinite(Number(b.id))) return res.status(400).json({ error: 'kind and id required.' });
    const patch = {};
    for (const k of ['name', 'swf', 'filename', 'categoryId', 'price', 'diamondsPrice', 'skinId', 'regNewUser', 'defaultColors']) {
      if (Object.prototype.hasOwnProperty.call(b, k)) patch[k] = b[k];
    }
      for (const k of ['dragonBone', 'hidden', 'showInRegister']) {
        if (Object.prototype.hasOwnProperty.call(b, k)) patch[k] = !!b[k];
      }
    if (Object.prototype.hasOwnProperty.call(b, 'hidden')) patch.shopId = b.hidden ? -100 : 0;
    const doc = await db.upsertCatalogItem(Object.assign({ kind: b.kind, id: Number(b.id) }, patch));
    const gateway = require('./gateway-server');
    if (typeof gateway.refreshCatalogs === 'function') await gateway.refreshCatalogs();
    res.json({ ok: true, item: doc });
  } catch (e) { fail(res, e); }
});

router.delete('/admin/api/catalog/:kind/:id', async (req, res) => {
  try {
    const removed = await db.deleteCatalogItem(req.params.kind, Number(req.params.id));
    const gateway = require('./gateway-server');
    if (typeof gateway.refreshCatalogs === 'function') await gateway.refreshCatalogs();
    console.log(`[ADMIN] deleted catalog ${req.params.kind}/${req.params.id} (removed=${removed})`);
    res.json({ ok: true, removed });
  } catch (e) { fail(res, e); }
});






const VIP_TIERS = [
  { tier: -1, name: 'None', badge: 'none' },
  { tier: 0, name: 'Blue VIP', badge: 'blue' },
  { tier: 1, name: 'Super VIP', badge: 'super' },
  { tier: 2, name: 'Elite VIP', badge: 'elite' },
  { tier: 3, name: 'Star VIP', badge: 'star' },
];
const BADGES = [
  { key: 'jury', name: 'Jury', needs: { totalVipDays: 90 }, hint: '90 VIP days' },
  { key: 'judge', name: 'Judge', needs: { totalVipDays: 180 }, hint: '180 VIP days' },
  { key: 'celeb', name: 'Celeb', needs: { friendCountVip: 100 }, hint: '100 VIP friends' },
];

const VIP_NEVER_EXPIRES = '2056-10-03T22:08:17.974Z';

router.get('/admin/api/vip/options', (req, res) => {
  ok(res, { tiers: VIP_TIERS, badges: BADGES, neverExpires: VIP_NEVER_EXPIRES });
});

function vipPatchFromBody(b) {
  const patch = {};
  if (Object.prototype.hasOwnProperty.call(b, 'tier')) {
    const t = Number(b.tier);
    if (!VIP_TIERS.some((v) => v.tier === t)) throw Object.assign(new Error('Unknown VIP tier.'), { status: 400 });
    patch.vipTier = t;

    patch.membershipTimeout = VIP_NEVER_EXPIRES;
  }

  if (Object.prototype.hasOwnProperty.call(b, 'totalVipDays')) {
    patch.totalVipDays = Math.max(0, Number(b.totalVipDays) || 0);
  }
  if (Object.prototype.hasOwnProperty.call(b, 'friendCountVip')) {
    patch.friendCountVip = Math.max(0, Number(b.friendCountVip) || 0);
  }

  for (const badge of BADGES) {
    if (!Array.isArray(b.badges) || !b.badges.includes(badge.key)) continue;
    for (const [field, threshold] of Object.entries(badge.needs)) {
      patch[field] = Math.max(Number(patch[field]) || 0, threshold);
    }
  }
  if (!Object.keys(patch).length) throw Object.assign(new Error('Nothing to change.'), { status: 400 });
  return patch;
}

router.get('/admin/api/vip/accounts', async (req, res) => {
  try {
    const accounts = await db.searchAccounts(String(req.query.q || ''), 200);
    const rows = (accounts || []).map((a) => {

      const num = (...keys) => {
        for (const k of keys) {
          if (Number.isFinite(Number(a[k]))) return Number(a[k]);
        }
        return 0;
      };
      const days = num('totalVipDays', 'total_vip_days');
      const friends = num('friendCountVip', 'friend_count_vip');

      const tierFound = ['vipTier', 'vip_tier'].some((k) => Number.isFinite(Number(a[k])));
      const tierRaw = num('vipTier', 'vip_tier');
      return {
        actorId: a.actorId,
        name: a.username,
        level: a.level || 1,
        tier: tierFound ? tierRaw : -1,
        totalVipDays: days,
        friendCountVip: friends,
        moderator: !!a.moderator,
        badges: BADGES.filter((x) => (x.needs.totalVipDays ? days >= x.needs.totalVipDays : friends >= x.needs.friendCountVip)).map((x) => x.key),
      };
    });
    ok(res, { rows });
  } catch (e) { fail(res, e); }
});


router.post('/admin/api/vip/grant', async (req, res) => {
  try {
    const b = req.body || {};
    const ids = (Array.isArray(b.actorIds) ? b.actorIds : [b.actorId])
      .map((x) => Number(x))
      .filter((x) => Number.isFinite(x));
    if (!ids.length) return res.status(400).json({ error: 'Pick at least one account.' });
    if (ids.length > 500) return res.status(400).json({ error: 'Max 500 at a time.' });

    const patch = vipPatchFromBody(b);
    const results = [];
    for (const actorId of ids) {
      try {
        await db.updateAccountFields(actorId, patch);
        const acct = await db.findAccountByActorId(actorId);
        results.push({ actorId, ok: true, name: acct ? acct.username : null, applied: patch });
      } catch (e) {
        results.push({ actorId, ok: false, error: e.message });
      }
    }
    const good = results.filter((r) => r.ok).length;
    console.log(`[ADMIN] VIP grant ${good}/${results.length} account(s): ${JSON.stringify(patch)}`);
    res.json({ ok: true, granted: good, failed: results.length - good, results });
  } catch (e) { fail(res, e); }
});


router.get('/admin/api/pet-catalog', async (req, res) => {
  try {
    ok(res, {
      clickItems: await db.listClickItems(),
      animations: await db.listAnimations(),
      categories: ANIMATION_CATEGORY_NAMES,
    });
  } catch (e) { fail(res, e); }
});


router.post('/admin/api/grant-asset', async (req, res) => {
  try {
    const b = req.body || {};
    const ids = (Array.isArray(b.actorIds) ? b.actorIds : [b.actorId])
      .map(Number).filter((n) => Number.isSafeInteger(n) && n > 0);
    if (!ids.length) return res.status(400).json({ error: 'Pick at least one account.' });
    if (!b.type) return res.status(400).json({ error: 'type is required (clickitem or animation).' });
    const assetId = Number(b.assetId);
    if (!Number.isSafeInteger(assetId)) return res.status(400).json({ error: 'assetId is required.' });

    const results = [];
    for (const actorId of ids) {
      try {
        if (b.type === 'clickitem') {
          const item = (await db.listClickItems()).find((c) => Number(c.clickItemId) === assetId);
          if (!item) { results.push({ actorId, ok: false, error: 'no such pet' }); continue; }
          const rel = await db.grantClickItem(actorId, assetId, { name: String(item.name || '') });
          results.push({ actorId, ok: true, name: rel.name, relId: rel.actorClickItemRelId });
        } else if (b.type === 'animation') {
          const anim = (await db.listAnimations()).find((a) => Number(a.animationId) === assetId);
          if (!anim) { results.push({ actorId, ok: false, error: 'no such animation' }); continue; }
          const rel = await db.grantAnimation(actorId, assetId);
          results.push({ actorId, ok: true, name: anim.name, relId: rel.actorAnimationRelId });
        } else {
          results.push({ actorId, ok: false, error: 'unknown type' });
        }
      } catch (e) { results.push({ actorId, ok: false, error: e.message }); }
    }
    const good = results.filter((r) => r.ok).length;
    console.log(`[ADMIN] granted ${b.type}#${assetId} to ${good}/${results.length} account(s)`);
    ok(res, { granted: good, failed: results.length - good, results });
  } catch (e) { fail(res, e); }
});

router.delete('/admin/api/pet-catalog/:type/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const removed = req.params.type === 'clickitem'
      ? await db.deleteClickItem(id)
      : req.params.type === 'animation' ? await db.deleteAnimation(id) : 0;
    ok(res, { removed });
  } catch (e) { fail(res, e); }
});

router.get('/uploads', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'uploads.html'));
});

module.exports = router;
