'use strict';

// migrate-to-atlas.js
// One-shot (idempotent) migration of MSP 2016 seed data into MongoDB Atlas.
// Usage: node tools/migrate-to-atlas.js [--dry-run] [--force]
// Env: MONGO_URL (or MONGODB_URI), MONGODB_DB

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const SEED_DIR = path.join(ROOT, 'seed', 'msp2016');

function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
function flag(name) { return process.argv.includes('--' + name); }

async function main() {
  const { MongoClient } = require(path.join(ROOT, 'node_modules', 'mongodb'));
  const { EJSON } = require(path.join(ROOT, 'node_modules', 'bson'));

  const url = arg('url', process.env.MONGO_URL || process.env.MONGODB_URI || 'mongodb+srv://oskarkurasz6_db:EgCiQyVjupuIMFi3@msp-2016.41q4fdz.mongodb.net/?retryWrites=true&w=majority');
  const dbName = arg('db', process.env.MONGODB_DB || 'msp_2016');
  const dryRun = flag('dry-run');
  const force = flag('force');

  const client = await MongoClient.connect(url, { serverSelectionTimeoutMS: 15000 });
  const db = client.db(dbName);
  console.log(`[MIGRATE] database ${db.databaseName} (dry-run=${dryRun})`);

  const contentFile = path.join(SEED_DIR, 'content.json');
  const personasFile = path.join(SEED_DIR, 'personas.json');
  if (!fs.existsSync(contentFile)) throw new Error(`content seed missing: ${contentFile}`);
  if (!fs.existsSync(personasFile)) throw new Error(`persona seed missing: ${personasFile}`);

  const seed = EJSON.parse(fs.readFileSync(contentFile, 'utf8'));
  const personas = EJSON.parse(fs.readFileSync(personasFile, 'utf8')).personas;

  // 1. Content collections: upsert by unique key, skip if already present
  for (const [name, docs] of Object.entries(seed)) {
    if (!Array.isArray(docs) || !docs.length) continue;
    const existing = await db.collection(name).countDocuments();
    console.log(`[MIGRATE] ${name}: existing=${existing}, seed=${docs.length}`);
    if (existing > 0 && !force) {
      console.log(`[MIGRATE] ${name}: already populated, skipping (use --force to override)`);
      continue;
    }
    if (dryRun) continue;
    const rows = docs.map((d) => { const c = { ...d }; delete c._id; return c; });
    // Use insertMany with ordered:false to skip duplicates
    try {
      await db.collection(name).insertMany(rows, { ordered: false });
      console.log(`[MIGRATE] ${name}: inserted ${rows.length}`);
    } catch (e) {
      console.log(`[MIGRATE] ${name}: ${e.message} (some may already exist)`);
    }
  }

  // 2. Personas (accounts): upsert by actorId
  const pw = process.env.MSP2016_DEFAULT_PASSWORD || 'npc123';
  for (const persona of personas) {
    const existing = await db.collection('accounts').findOne({ actorId: persona.actorId });
    const salt = crypto.randomBytes(16).toString('hex');
    const doc = { ...persona };
    delete doc._id;
    if (!existing || !existing.passwordHash) {
      doc.passwordSalt = salt;
      doc.passwordHash = crypto.scryptSync(pw, salt, 64).toString('hex');
    }
    doc.accessToken = doc.accessToken || crypto.randomBytes(16).toString('hex');
    doc.moderator = doc.moderator || 1;
    if (dryRun) continue;
    await db.collection('accounts').updateOne(
      { actorId: doc.actorId },
      { $setOnInsert: doc },
      { upsert: true }
    );
    console.log(`[MIGRATE] account ${persona.username} (actorId=${persona.actorId}): ensured`);
  }

  // 3. Verify counts
  console.log('\n[MIGRATE] Verification:');
  for (const [name, docs] of Object.entries(seed)) {
    if (!Array.isArray(docs)) continue;
    const count = await db.collection(name).countDocuments();
    console.log(`  ${name}: db=${count}, seed=${docs.length} ${count >= docs.length ? 'OK' : 'MISMATCH'}`);
  }
  const accCount = await db.collection('accounts').countDocuments();
  console.log(`  accounts: ${accCount}`);

  await client.close();
  console.log('\n[MIGRATE] done');
}

main().catch(err => { console.error('[MIGRATE] failed: ' + err.message); process.exit(1); });


