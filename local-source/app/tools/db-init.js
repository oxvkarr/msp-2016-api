#!/usr/bin/env node
'use strict';

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..', '..');

const WHITELIST = [
  { username: 'Pixi Star', actorId: 586684, moderator: 1 },
  { username: 'Zac Sky', actorId: 288826, moderator: 1 },
];

const GLOBAL = [
  'catalog_items', 'click_items', 'animations', 'backgrounds', 'music',
  'counters', 'videos',
];



const MIXED = {
  designs: 'ownerId',
  forum_topics: 'actorId',
  forum_posts: 'actorId',
};



const PURGE = [
  'accounts', 'tickets', 'notification_records', 'todos', 'wallposts',
  'friendships', 'relationships', 'messages', 'conversations',
  'actor_click_items', 'actor_animations', 'actor_backgrounds', 'actor_blocks',
  'actor_bonsters', 'actor_music', 'piggy_banks', 'daily_awards',
  'movie_ratings', 'movie_watches', 'movies', 'movie_competitions',
  'competition_entries', 'competition_votes',
  'daily_competition_votes', 'daily_competition_submissions',
  'daily_competition_states', 'diamonds', 'gifts', 'reports', 'wishlist_items',
  'looks', 'look_blobs', 'scrapblogs', 'snapshots', 'image_uploads',
  'entity_comments', 'vip_certificates', 'video_playlists', 'polls',
  'external_videos', 'clubs',
];



const SEEDED_AT_BOOT = [
  'clubs', 'looks', 'movie_competitions', 'polls', 'external_videos', 'movies',
  'scrapblogs',
];

function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
function flag(name) { return process.argv.includes('--' + name); }

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function makePassword() {
  return { value: 'npc123' };
}

function report(rows) {
  const width = Math.max(10, ...rows.map(r => String(r[0]).length));
  for (const r of rows) console.log('  ' + String(r[0]).padEnd(width) + '  ' + r[1]);
}

async function main() {
  const { MongoClient } = require(path.join(ROOT, 'app', 'node_modules', 'mongodb'));
  const { EJSON } = require(path.join(ROOT, 'app', 'node_modules', 'bson'));
  const url = arg('url', process.env.MONGO_URL || 'mongodb://127.0.0.1:27017/msp2016');
  const mode = arg('mode', 'init');
  const dryRun = flag('dry-run');

  const client = await MongoClient.connect(url, { serverSelectionTimeoutMS: 10000 });
  const db = client.db();
  console.log(`database ${db.databaseName} (${mode}${dryRun ? ', dry-run' : ''})`);

  const present = new Set((await db.listCollections().toArray()).map(c => c.name));
  const counts = new Map();
  for (const name of present) counts.set(name, await db.collection(name).countDocuments());

  if (mode === 'report') {
    const rows = [...counts.entries()].map(([n, c]) => [n, `${c} docs  ${classify(n)}`]);
    report(rows.length ? rows : [['(none)', 'empty database']]);
    await client.close();
    return;
  }

  if (mode === 'sanitize' && !flag('force') && counts.get('accounts', 0) > WHITELIST.length) {
    if (!flag('confirm')) {
      await client.close();
      console.error(`\nrefusing to sanitize a database holding ${counts.get('accounts')} accounts without --confirm.`);
      console.error('this deletes player data. run --mode report first to review it.');
      process.exit(4);
    }
  }

  if (mode === 'init' && counts.get('accounts', 0) > 0 && !flag('force')) {
    console.log('database already holds accounts; leaving it untouched (use --mode sanitize to purge, --force to override)');
    await client.close();
    return;
  }

  const backupPath = path.join(ROOT, 'runtime', `purged-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  if (!dryRun && !flag('no-backup') && mode === 'sanitize') {
    fs.mkdirSync(path.dirname(backupPath), { recursive: true });
    const dump = { accounts: await db.collection('accounts').find({}).toArray() };
    fs.writeFileSync(backupPath, EJSON.stringify(dump, { canonical: true }));
    console.log(`pre-purge backup: ${backupPath}`);
  }

  const keepIds = new Set(WHITELIST.map(w => w.actorId));
  const actions = [];

  if (!dryRun) await db.collection('accounts').deleteMany({ actorId: { $nin: [...keepIds] } });
  actions.push(['accounts', 'kept whitelist only']);

  for (const [name, field] of Object.entries(MIXED)) {
    if (!present.has(name)) continue;
    const q = { $and: [{ [field]: { $ne: null } }, { [field]: { $nin: [0, ...keepIds] } }] };
    const n = await db.collection(name).countDocuments(q);
    if (!dryRun) await db.collection(name).deleteMany(q);
    actions.push([name, `${n} row(s) not owned by whitelist removed`]);
  }

  for (const name of PURGE) {
    if (!present.has(name) || name === 'accounts') continue;
    const n = counts.get(name);
    if (!dryRun && n) await db.collection(name).deleteMany({});
    actions.push([name, `${n} row(s) removed`]);
  }

  for (const name of GLOBAL) {
    if (present.has(name)) actions.push([name, `kept (${counts.get(name)} docs, shared content)`]);
  }

  if (!dryRun) await importContent(db, EJSON);
  if (!dryRun) await repairDerivedState(db, keepIds);
  const pw = makePassword();
  if (!dryRun) await seedPersonas(db, keepIds, pw, EJSON);

  const unhandled = [...present].filter(n => classify(n) === 'unhandled');
  if (unhandled.length) actions.push(['UNCLASSIFIED', unhandled.join(', ') + ' - left untouched, review the table at the top of this file']);

  report(actions);

  if (!dryRun) writeCredentials(pw);

  await client.close();
}

function writeCredentials(pw) {
  const target = path.join(ROOT, 'runtime', 'admin-credentials.txt');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target,
    'MovieStarPlanet 2016 local server - system persona sign-in details\n\n' +
    WHITELIST.map(w => `  ${w.username}  /  ${pw.value}`).join('\n') + '\n');
  console.log(`\nsign-in details written to ${target}`);
}

function classify(name) {
  if (name === 'accounts') return 'whitelist only';
  if (MIXED[name]) return 'mixed (owner ' + MIXED[name] + ')';
  if (SEEDED_AT_BOOT.includes(name)) return 'player data (server reseeds it at boot)';
  if (name === 'look_blobs') return 'derived (follows looks)';
  if (PURGE.includes(name)) return 'player data';
  if (GLOBAL.includes(name)) return 'shared content';
  return 'unhandled';
}

async function repairDerivedState(db, keepIds) {
  for (const topic of await db.collection('forum_topics').find({}, { projection: { topicId: 1 } }).toArray()) {
    const actual = await db.collection('forum_posts').countDocuments({ topicId: topic.topicId, isDeleted: 0 });
    await db.collection('forum_topics').updateOne({ _id: topic._id }, { $set: { postCount: actual } });
  }

  for (const poll of await db.collection('polls').find({}).toArray()) {
    const votes = poll.votes || {};
    let removed = 0;
    for (const [actor, choice] of Object.entries(votes)) {
      if (keepIds.has(Number(actor))) continue;
      const idx = Number(choice);
      if (Array.isArray(poll.counts) && poll.counts[idx] > 0) poll.counts[idx] -= 1;
      delete votes[actor];
      removed++;
    }
    if (removed) await db.collection('polls').updateOne({ _id: poll._id }, { $set: { votes, counts: poll.counts } });
  }



  const liveLooks = await db.collection('looks').find({}, { projection: { lookId: 1 } }).toArray();
  await db.collection('look_blobs').deleteMany({ lookId: { $nin: liveLooks.map(l => l.lookId) } });
}

async function importContent(db, EJSON) {
  const seedFile = path.join(ROOT, 'app', 'seed', 'content.json');
  if (!fs.existsSync(seedFile)) throw new Error(`content seed missing: ${seedFile}`);
  const seed = EJSON.parse(fs.readFileSync(seedFile, 'utf8'));
  const loaded = [];

  for (const [name, docs] of Object.entries(seed)) {
    if (!Array.isArray(docs) || !docs.length) continue;
    if (await db.collection(name).countDocuments()) continue;
    const rows = docs.map((d) => { const c = { ...d }; delete c._id; return c; });
    await db.collection(name).insertMany(rows, { ordered: false });
    loaded.push(name + '=' + rows.length);
  }
  if (loaded.length) console.log('content seeded: ' + loaded.join(', '));
}

async function seedPersonas(db, keepIds, pw, EJSON) {
  const seedFile = path.join(ROOT, 'app', 'seed', 'personas.json');
  if (!fs.existsSync(seedFile)) throw new Error(`persona seed missing: ${seedFile}`);
  const personas = EJSON.parse(fs.readFileSync(seedFile, 'utf8')).personas;

  const owned = new Set(personas.map(p => p.actorId));
  for (const id of keepIds) {
    if (!owned.has(id)) throw new Error(`whitelist actor ${id} is not present in the persona seed`);
  }

  for (const persona of personas) {
    const salt = crypto.randomBytes(16).toString('hex');
    const doc = { ...persona };
    delete doc._id;
    doc.passwordSalt = salt;
    doc.passwordHash = hashPassword(pw.value, salt);
    doc.accessToken = crypto.randomBytes(16).toString('hex');
    doc.moderator = doc.moderator || 1;
    doc.lastLogin = null;
    await db.collection('accounts').updateOne(
      { actorId: doc.actorId },
      { $set: doc },
      { upsert: true },
    );
  }
}

main().catch(err => { console.error('db-init failed: ' + err.message); process.exit(1); });
