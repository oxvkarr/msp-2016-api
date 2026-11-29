

const path = require('path');
process.chdir(path.join(__dirname, '..'));
const db = require('../server/database.js');

const username = process.argv[2];
const SC = Number(process.argv[3] ?? 5000);
const diamonds = Number(process.argv[4] ?? 100);
const fame = Number(process.argv[5] ?? 300);

if (!username) {
  console.error('usage: node scripts/fund-account.js <username> [SC] [diamonds] [fame]');
  process.exit(1);
}

const GRANT_ITEM_IDS = [1, 2, 3];

(async () => {
  try {
    const account = await db.findAccountByUsername(username);
    if (!account) {
      console.error(`no account named "${username}"`);
      process.exit(2);
    }
    await db.addMoney(account.actor_id, SC, 0);
    await db.addFame(account.actor_id, fame, 0);
    if (diamonds) {
      await db.addMoney(account.actor_id, 0, 0);
    }

    await new Promise((resolve) => setTimeout(resolve, 200));
    if (diamonds) {
      const { default: mongoose } = require('mongoose');
      const Account = mongoose.connection.collection('accounts');
      await Account.updateOne({ actorId: account.actor_id }, { $set: { diamonds: diamonds } });
    }
    const ids = GRANT_ITEM_IDS.map(Number).filter((n) => Number.isSafeInteger(n) && n > 0);
    if (ids.length) {
      await db.addClothes(account.actor_id, ids);
    }
    const after = await db.findAccountByActorId(account.actor_id);
    console.log(`funded ${username} (actor ${account.actor_id}): money=${after.money} diamonds=${after.diamonds} fame=${after.fame} level=${after.level} clothes=[${(after.clothesIds || []).join(',')}]`);
    process.exit(0);
  } catch (err) {
    console.error('fund failed: ' + (err && err.message));
    process.exit(3);
  }
})();
