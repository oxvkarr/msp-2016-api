

const path = require('path');
process.chdir(path.join(__dirname, '..'));
const db = require('../server/database.js');
const crypto = require('crypto');
const mongoose = require('mongoose');

(async () => {
  const [username, password] = process.argv.slice(2);
  if (!username || !password) {
    console.error('usage: node scripts/reset-password.js <username> <newpassword>');
    process.exit(1);
  }
  const acc = await db.findAccountByUsername(username);
  if (!acc) {
    console.error(`no account named "${username}"`);
    process.exit(2);
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = db.hashPassword(password, salt);
  const Account = mongoose.connection.collection('accounts');
  const r = await Account.updateOne(
    { actorId: acc.actor_id },
    { $set: { passwordHash, passwordSalt: salt } }
  );
  console.log(`${username} (actor ${acc.actor_id}): password reset, matched=${r.matchedCount} modified=${r.modifiedCount}`);
  process.exit(0);
})().catch((e) => {
  console.error('failed: ' + (e && e.message));
  process.exit(3);
});
