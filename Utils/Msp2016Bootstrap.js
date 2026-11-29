'use strict';

// Msp2016Bootstrap.js
// Bootstrap for MSP 2016: idempotently seeds MongoDB Atlas from seed/msp2016/.
// Never overwrites existing accounts, never resets existing collections that already hold data.
// Safe to re-run: uses upsert-by-unique-key and skips non-empty collections.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const SEED_DIR = path.join(ROOT, 'seed', 'msp2016');

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

async function bootstrap(db, EJSON) {
  const contentFile = path.join(SEED_DIR, 'content.json');
  const personasFile = path.join(SEED_DIR, 'personas.json');

  if (!fs.existsSync(contentFile)) throw new Error(`content seed missing: ${contentFile}`);
  if (!fs.existsSync(personasFile)) throw new Error(`persona seed missing: ${personasFile}`);

  const seed = EJSON.parse(fs.readFileSync(contentFile, 'utf8'));
  const personas = EJSON.parse(fs.readFileSync(personasFile, 'utf8')).personas;

  // 1. Content collections: only seed if empty (never overwrite)
  for (const [name, docs] of Object.entries(seed)) {
    if (!Array.isArray(docs) || !docs.length) continue;
    const existing = await db.collection(name).countDocuments();
    if (existing > 0) {
      console.log(`[BOOTSTRAP] ${name}: already has ${existing} docs, skipping`);
      continue;
    }
    const rows = docs.map((d) => { const c = { ...d }; delete c._id; return c; });
    await db.collection(name).insertMany(rows, { ordered: false });
    console.log(`[BOOTSTRAP] ${name}: seeded ${rows.length} docs`);
  }

  // 2. Personas (accounts): upsert by actorId, never overwrite passwordHash if present
  const pw = process.env.MSP2016_DEFAULT_PASSWORD || 'npc123';
  for (const persona of personas) {
    const existing = await db.collection('accounts').findOne({ actorId: persona.actorId }).lean ? 
      await db.collection('accounts').findOne({ actorId: persona.actorId }) : null;
    
    const salt = crypto.randomBytes(16).toString('hex');
    const doc = { ...persona };
    delete doc._id;
    
    // Only set password if account doesn't exist or has no password
    if (!existing || !existing.passwordHash) {
      doc.passwordSalt = salt;
      doc.passwordHash = hashPassword(pw, salt);
    }
    doc.accessToken = doc.accessToken || crypto.randomBytes(16).toString('hex');
    doc.moderator = doc.moderator || 1;
    
    await db.collection('accounts').updateOne(
      { actorId: doc.actorId },
      { $setOnInsert: doc },
      { upsert: true }
    );
    console.log(`[BOOTSTRAP] account ${persona.username} (actorId=${persona.actorId}): ensured`);
  }

  console.log('[BOOTSTRAP] done');
}

module.exports = { bootstrap };
