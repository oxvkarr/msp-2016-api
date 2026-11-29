


const path = require('path');
process.chdir(path.join(__dirname, '..'));
const db = require('../server/database.js');

(async () => {
  const username = process.argv[2];
  if (!username) {
    console.error('usage: node scripts/normalize-level.js <username>');
    process.exit(1);
  }
  const acc = await db.findAccountByUsername(username);
  if (!acc) {
    console.error(`no account named "${username}"`);
    process.exit(2);
  }
  const level = db.levelForFame(acc.fame);
  await db.setLevel(acc.actor_id, level);
  console.log(`${username}: fame=${acc.fame} level=${acc.level} -> level=${level}`);
  process.exit(0);
})().catch((e) => {
  console.error('failed: ' + (e && e.message));
  process.exit(3);
});
