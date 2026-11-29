

const mongoose = require('mongoose');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const MONGO_URL = process.env.MONGO_URL || 'mongodb://127.0.0.1:27017/msp2016';

const accountSchema = new mongoose.Schema(
  {
    actorId: { type: Number, unique: true, required: true },
    username: { type: String, required: true },
    usernameLower: { type: String, unique: true, required: true },
    passwordHash: { type: String, required: true },
    passwordSalt: { type: String, required: true },
    accessToken: { type: String, default: '' },


    banned: { type: Boolean, default: false },
    warned: { type: Boolean, default: false },




    lockedUntil: { type: String, default: '' },
    lockedText: { type: String, default: '' },
    lockedIsExtra: { type: Number, default: 0 },


    behaviourStatus: { type: Number, default: 0 },


    badWordCount: { type: Number, default: 0 },


    deleted: { type: Boolean, default: false },


    forceNameChange: { type: Number, default: 0 },


    nameBeforeDeleted: { type: String, default: '' },


    moderator: { type: Number, default: 0 },




    roomWallpaper: { type: String, default: '' },
    roomFloor: { type: String, default: '' },
    createdAt: { type: String, required: true },
    lastLogin: { type: String, default: '' },
    level: { type: Number, default: 0 },
    money: { type: Number, default: 0 },
    diamonds: { type: Number, default: 0 },
    fame: { type: Number, default: 0 },
    gender: { type: String, default: 'female' },
    skinSwf: { type: String, default: '' },
    skinColor: { type: String, default: '' },
    noseId: { type: Number, default: 1 },
    noseSwf: { type: String, default: '' },
    mouthId: { type: Number, default: 1 },
    mouthSwf: { type: String, default: '' },
    eyeId: { type: Number, default: 1 },
    eyeSwf: { type: String, default: '' },
    eyeDragonbone: { type: Number, default: 0 },
    eyeColors: { type: String, default: '' },
    eyeShadowId: { type: Number, default: 0 },
    eyeShadowColors: { type: String, default: '' },
    anchorAccepted: { type: Boolean, default: false },
    anchorGifts: { type: Number, default: 0 },
    moodText: { type: String, default: '' },
    moodFigure: { type: String, default: '' },
    moodFace: { type: String, default: 'neutral' },
    moodMouth: { type: String, default: 'none' },
    moodIsBrag: { type: Boolean, default: false },
    moodUpdated: { type: Date, default: null },
  vipTier: { type: Number, default: -1 },
  totalVipDays: { type: Number, default: 0 },


  fameBoosterUntil: { type: String, default: '' },

  greetingIds: { type: [Number], default: undefined },


  emoticonPackIds: { type: [String], default: undefined },

  bonsterIds: { type: [Number], default: undefined },



  shoppingSpreeUntil: { type: String, default: '' },
  characterEffectUntil: { type: String, default: '' },
  diamondProfileUntil: { type: String, default: '' },


  diamondTwitUntil: { type: String, default: '' },
  diamondTwitText: { type: String, default: '' },

  friendCountVip: { type: Number, default: 0 },

  profileViews: { type: Number, default: 0 },
    membershipTimeout: { type: String, default: '' },




    lastTransactionId: { type: Number, default: 0 },
    lastTransactionKey: { type: String, default: '' },
    wornClothesIds: { type: [Number], default: undefined },
    mouthColors: { type: String, default: '' },
    clothesIds: { type: [Number], default: [] },

    clothesColors: { type: Map, of: String, default: undefined },



    giftNewUser: { type: String, default: '' },
    giftDaily: { type: String, default: '' },
    giftDailyDate: { type: String, default: '' },

    autographsGiven: { type: Number, default: 0 },
    autographsReceived: { type: Number, default: 0 },
    lastAutographAt: { type: String, default: '' },

    levelGiftsGranted: { type: [Number], default: [] },
  },
  { collection: 'accounts' }
);

const ticketSchema = new mongoose.Schema(
  {
    ticket: { type: String, unique: true, required: true },
    actorId: { type: Number, required: true },
    createdAt: { type: String, required: true },
    friendListParsedAt: { type: String, default: '' },
  },
  { collection: 'tickets' }
);

const Account = mongoose.models.Account || mongoose.model('Account', accountSchema);
const Ticket = mongoose.models.Ticket || mongoose.model('Ticket', ticketSchema);







const notificationRecordSchema = new mongoose.Schema(
  {
    recipientActorId: { type: Number, required: true },
    type: { type: Number, default: 5 },
    giverActorId: { type: Number, default: 0 },
    fame: { type: Number, default: 0 },



    bonus: { type: Number, default: 0 },
    claimed: { type: Boolean, default: false },
    claimedAt: { type: String, default: '' },
    date: { type: String, default: '' },
  },
  { collection: 'notification_records' },
);
notificationRecordSchema.index({ recipientActorId: 1, type: 1, date: -1 });
const NotificationRecord = mongoose.models.NotificationRecord
  || mongoose.model('NotificationRecord', notificationRecordSchema);



const todoSchema = new mongoose.Schema(
  {
    recipientActorId: { type: Number, required: true },
    senderActorId: { type: Number, default: 0 },
    type: { type: Number, required: true },
    entityId: { type: Number, default: 0 },
    todoId: { type: Number, default: 0 },
    date: { type: String, default: '' },
  },
  { collection: 'todos' },
);
todoSchema.index({ recipientActorId: 1, todoId: 1 }, { unique: true });
const Todo = mongoose.models.Todo || mongoose.model('Todo', todoSchema);


const wallPostSchema = new mongoose.Schema(
  {
    wallPostId: { type: Number, default: 0 },
    wallActorId: { type: Number, required: true },
    actorId: { type: Number, required: true },
    message: { type: String, default: '' },
    createdAt: { type: String, default: '' },



    likes: { type: Number, default: 0 },
    likedBy: { type: [Number], default: undefined },
  },
  { collection: 'wallposts' }
);
wallPostSchema.index({ wallActorId: 1, createdAt: -1 });

const WallPost = mongoose.models.WallPost || mongoose.model('WallPost', wallPostSchema);





const entityCommentSchema = new mongoose.Schema(
  {
    entityCommentId: { type: Number, default: 0 },
    entityType: { type: String, default: '' },
    entityId: { type: Number, required: true },
    actorId: { type: Number, required: true },
    comment: { type: String, default: '' },
    createdAt: { type: String, default: '' },
    deleted: { type: Number, default: 0 },
  },
  { collection: 'entity_comments' }
);
entityCommentSchema.index({ entityType: 1, entityId: 1, createdAt: -1 });

const EntityComment = mongoose.models.EntityComment || mongoose.model('EntityComment', entityCommentSchema);


const friendshipSchema = new mongoose.Schema(
  {
    a: { type: Number, required: true },
    b: { type: Number, required: true },
    status: { type: String, default: 'pending' },
    from: { type: Number, default: 0 },
    message: { type: String, default: '' },
    todoId: { type: Number, default: 0 },
    updatedAt: { type: String, default: '' },
  },
  { collection: 'friendships' }
);
friendshipSchema.index({ a: 1, b: 1 }, { unique: true });
const Friendship = mongoose.models.Friendship || mongoose.model('Friendship', friendshipSchema);


const relationshipSchema = new mongoose.Schema(
  {
    actorId: { type: Number, required: true },
    friendId: { type: Number, required: true },
    type: { type: Number, required: true },
    status: { type: Number, default: 1 },
    todoId: { type: Number, default: 0 },
    updatedAt: { type: String, default: '' },
  },
  { collection: 'relationships' }
);
relationshipSchema.index({ actorId: 1, friendId: 1, type: 1 }, { unique: true });
const Relationship = mongoose.models.Relationship || mongoose.model('Relationship', relationshipSchema);

function pair(a, b) {
  a = Number(a); b = Number(b);
  return a < b ? [a, b] : [b, a];
}

async function requestFriend(from, to, message) {
  from = Number(from); to = Number(to);
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from === to) return 'invalid';
  const [a, b] = pair(from, to);
  const existing = await Friendship.findOne({ a, b }).lean();
  if (existing && existing.status === 'friends') return 'friends';
  if (existing && existing.status === 'pending') return existing.from === from ? 'waiting' : 'wants';
  await Friendship.create({
    a, b, status: 'pending', from, message: String(message || ''),
    todoId: await nextSeq('todo', 0), updatedAt: new Date().toISOString(),
  });
  return 'ok';
}

async function friendshipStatus(me, them) {
  me = Number(me); them = Number(them);
  if (me === them) return 0;
  const [a, b] = pair(me, them);
  const row = await Friendship.findOne({ a, b }).lean();
  if (row && row.status === 'friends') return 2;

  try {
    const rels = await Relationship.find({ actorId: me, status: 2 }).lean();
    if (rels.some((r) => Number(r.friendId) === them)) return 2;
  } catch {}
  if (!row) return 1;
  return row.from === me ? 3 : 4;
}

async function approveFriendship(me, friend) {
  me = Number(me); friend = Number(friend);
  const [a, b] = pair(me, friend);
  await Friendship.updateOne(
    { a, b },
    { $set: { status: 'friends', updatedAt: new Date().toISOString() } }
  );
  return true;
}

async function removeFriendship(me, friend) {
  me = Number(me); friend = Number(friend);
  const [a, b] = pair(me, friend);
  await Friendship.deleteOne({ a, b });

  await Relationship.deleteMany({
    $or: [{ actorId: me, friendId: friend }, { actorId: friend, friendId: me }],
  });
  return true;
}

async function listFriends(actorId) {
  actorId = Number(actorId);
  const rows = await Friendship.find({
    $or: [{ a: actorId }, { b: actorId }], status: 'friends',
  }).lean();
  return rows.map((r) => (r.a === actorId ? r.b : r.a));
}

async function countFriends(actorId) {
  return (await listFriends(actorId)).length;
}

async function askSpecial(actorId, newFriendId, type, currentId) {
  actorId = Number(actorId); newFriendId = Number(newFriendId); type = Number(type);
  const now = new Date().toISOString();
  if (Number(currentId)) {

    await Relationship.deleteMany({
      $or: [
        { actorId, friendId: Number(currentId), type },
        { actorId: Number(currentId), friendId: actorId, type },
      ],
    });
  }
  const todoId = await nextSeq('todo', 0);
  await Relationship.updateOne(
    { actorId, friendId: newFriendId, type },
    { $set: { status: 1, todoId, updatedAt: now } },
    { upsert: true }
  );
  await Relationship.updateOne(
    { actorId: newFriendId, friendId: actorId, type },
    { $set: { status: 4, todoId, updatedAt: now } },
    { upsert: true }
  );
  return true;
}

async function acceptSpecial(actorId, friendId, type, breakUpId) {
  actorId = Number(actorId); friendId = Number(friendId); type = Number(type);
  const now = new Date().toISOString();
  if (Number(breakUpId)) {
    await Relationship.deleteMany({
      $or: [
        { actorId, friendId: Number(breakUpId), type },
        { actorId: Number(breakUpId), friendId: actorId, type },
      ],
    });
  }
  await Relationship.updateOne(
    { actorId, friendId, type },
    { $set: { status: 2, updatedAt: now } },
    { upsert: true }
  );
  await Relationship.updateOne(
    { actorId: friendId, friendId: actorId, type },
    { $set: { status: 2, updatedAt: now } },
    { upsert: true }
  );
  return true;
}

async function rejectSpecial(actorId, friendId, type) {
  actorId = Number(actorId); friendId = Number(friendId); type = Number(type);
  const now = new Date().toISOString();
  await Relationship.updateOne(
    { actorId, friendId, type },
    { $set: { status: 3, updatedAt: now } },
    { upsert: true }
  );
  await Relationship.updateOne(
    { actorId: friendId, friendId: actorId, type },
    { $set: { status: 3, updatedAt: now } },
    { upsert: true }
  );
  return true;
}

async function breakUpSpecial(actorId, friendId, type) {
  actorId = Number(actorId); friendId = Number(friendId); type = Number(type);
  await Relationship.deleteMany({
    $or: [{ actorId, friendId, type }, { actorId: friendId, friendId: actorId, type }],
  });
  return true;
}

async function getRelationships(actorId) {
  return Relationship.find({ actorId: Number(actorId) }).lean();
}


async function getPendingTodos(actorId) {
  actorId = Number(actorId);
  const fr = await Friendship.find({
    $or: [{ a: actorId }, { b: actorId }], status: 'pending',
  }).lean();
  const incoming = fr.filter((r) => r.from !== actorId);
  const rel = await Relationship.find({ actorId, status: 4 }).lean();
  return { friendRequests: incoming, specialRequests: rel };
}

async function deleteTodoById(actorId, todoId) {
  actorId = Number(actorId); todoId = Number(todoId);
  await Friendship.deleteMany({
    $or: [{ a: actorId }, { b: actorId }], status: 'pending', todoId,
  });
  await Relationship.deleteMany({ actorId, todoId });
  return true;
}


function toRow(doc) {
  if (!doc) return null;
  const o = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  return {
    actor_id: o.actorId,
    username: o.username,
    password_hash: o.passwordHash,
    password_salt: o.passwordSalt,
    access_token: o.accessToken || '',
    created_at: o.createdAt,
    last_login: o.lastLogin,
    level: o.level,
    moderator: o.moderator ?? 0,
    banned: !!o.banned,
    warned: !!o.warned,
    money: o.money,
    diamonds: o.diamonds,
    fame: o.fame,
    gender: o.gender,
    skin_swf: o.skinSwf,
    skin_color: o.skinColor,
    nose_id: o.noseId,
    nose_swf: o.noseSwf,
    mouth_id: o.mouthId,
    mouth_swf: o.mouthSwf,
    eye_id: o.eyeId,
    eye_swf: o.eyeSwf,
    eye_dragonbone: o.eyeDragonbone ? 1 : 0,
    eye_colors: o.eyeColors,
    eye_shadow_id: o.eyeShadowId ?? 0,
    eye_shadow_colors: o.eyeShadowColors || '',
    anchor_accepted: !!o.anchorAccepted,
    anchor_gifts: o.anchorGifts ?? 0,
    mood_text: o.moodText || '',
    mood_figure: o.moodFigure || '',
    mood_face: o.moodFace || 'neutral',
    mood_mouth: o.moodMouth || 'none',
    mood_is_brag: !!o.moodIsBrag,
vip_tier: o.vipTier ?? -1,
  total_vip_days: o.totalVipDays ?? 0,
  friend_count_vip: o.friendCountVip ?? 0,
  profile_views: o.profileViews ?? 0,
    membership_timeout: o.membershipTimeout || '',




        fameBoosterUntil: o.fameBoosterUntil || '',
        shoppingSpreeUntil: o.shoppingSpreeUntil || '',
        characterEffectUntil: o.characterEffectUntil || '',
        diamondProfileUntil: o.diamondProfileUntil || '',
        diamondTwitUntil: o.diamondTwitUntil || '',
        diamondTwitText: o.diamondTwitText || '',

        lastTransactionId: o.lastTransactionId ?? 0,
        lastTransactionKey: o.lastTransactionKey || '',


      lockedUntil: o.lockedUntil || '',
      lockedText: o.lockedText || '',
      lockedIsExtra: o.lockedIsExtra ?? 0,
      behaviourStatus: o.behaviourStatus ?? 0,
      badWordCount: o.badWordCount ?? 0,
      deleted: !!o.deleted,
      forceNameChange: o.forceNameChange ?? 0,
      nameBeforeDeleted: o.nameBeforeDeleted || '',
      wallpaper: o.roomWallpaper || '',
      floor: o.roomFloor || '',
      worn_clothes_ids: Array.isArray(o.wornClothesIds) ? o.wornClothesIds : null,
      mouth_colors: o.mouthColors,
      autographs_given: o.autographsGiven ?? 0,
      autographs_received: o.autographsReceived ?? 0,
      last_autograph_at: o.lastAutographAt || '',


      greetingIds: Array.isArray(o.greetingIds) ? o.greetingIds : [],
      emoticonPackIds: Array.isArray(o.emoticonPackIds) ? o.emoticonPackIds : [],
    };
}

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(password, salt, expectedHash) {
  const actual = hashPassword(password, salt);
  const a = Buffer.from(actual, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function randomToken() {
  return crypto.randomBytes(16).toString('hex');
}

async function generateActorId() {

  for (let i = 0; i < 50; i++) {
    const candidate = 100000 + (crypto.randomBytes(3).readUIntBE(0, 3) % 900000);
    const existing = await Account.findOne({ actorId: candidate }).lean();
    if (!existing) return candidate;
  }
  throw new Error('Could not generate a unique actor id');
}

async function findAccountByUsername(username) {
  const doc = await Account.findOne({ usernameLower: String(username || '').toLowerCase() }).lean();
  return toRow(doc);
}

async function findAccountByActorId(actorId) {
  const doc = await Account.findOne({ actorId: Number(actorId) }).lean();
  return toRow(doc);
}

async function getClothesForActor(actorId) {
  const doc = await Account.findOne({ actorId: Number(actorId) }).lean();
  const list = (doc && Array.isArray(doc.clothesIds) ? doc.clothesIds : []).filter(
    (id) => Number.isSafeInteger(id) && id > 0
  );
  return list;
}




async function createAccount(username, password, character) {
  const requiredText = [
    'skinSwf', 'skinColor', 'noseSwf', 'mouthSwf', 'eyeSwf',
    'eyeColors', 'mouthColors',
  ];
  for (const field of requiredText) {
    if (!String(character[field] ?? '').trim()) {
      throw new Error(`Refusing to persist empty character field: ${field}`);
    }
  }

  for (const field of ['noseId', 'eyeId', 'mouthId']) {
    if (!Number.isSafeInteger(character[field]) || character[field] <= 0) {
      throw new Error(`Refusing to persist invalid character field: ${field}`);
    }
  }

  const actorId = await generateActorId();
  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = hashPassword(password, salt);
  const now = new Date().toISOString();
  const gender = character.gender === 'male' ? 'male' : 'female';
  const clothesIds = [];
  for (const clothesId of character.clothesIds || []) {
    if (Number.isSafeInteger(clothesId) && clothesId > 0 && !clothesIds.includes(clothesId)) {
      clothesIds.push(clothesId);
    }
  }




  const wornClothesIds = (Array.isArray(character.wornClothesIds) ? character.wornClothesIds : clothesIds)
    .map(Number)
    .filter((id) => clothesIds.includes(id))
    .filter((id, index, list) => list.indexOf(id) === index);


  const clothesColors = {};
  for (const [key, value] of Object.entries(character.clothesColors || {})) {
    const id = Number(key);
    if (clothesIds.includes(id) && typeof value === 'string' && value !== '') {
      clothesColors[id] = value;
    }
  }

  try {
    await Account.create({
      actorId,
      username,
      usernameLower: String(username).toLowerCase(),
      passwordHash,
      passwordSalt: salt,
      accessToken: randomToken(),
      createdAt: now,
      lastLogin: now,






      level: 1,
      money: 500,
      diamonds: 0,
      fame: 0,
      gender,
      skinSwf: character.skinSwf,
      skinColor: character.skinColor,
      noseId: character.noseId,
      noseSwf: character.noseSwf,
      mouthId: character.mouthId,
      mouthSwf: character.mouthSwf,
      eyeId: character.eyeId,
      eyeSwf: character.eyeSwf,
      eyeDragonbone: character.eyeDragonBone ? 1 : 0,
      eyeColors: character.eyeColors,
      mouthColors: character.mouthColors,
      clothesIds,
      wornClothesIds,
      ...(Object.keys(clothesColors).length > 0 ? { clothesColors } : {}),
      anchorAccepted: false,
      anchorGifts: 0,
    });
    return actorId;
  } catch (error) {

    throw error;
  }
}

async function touchLastLogin(actorId) {
  await Account.updateOne(
    { actorId: Number(actorId) },
    { $set: { lastLogin: new Date().toISOString() } }
  );
}

  async function addMoney(actorId, amount) {
    await Account.updateOne({ actorId: Number(actorId) }, { $inc: { money: amount } });
  }


  async function setFameBooster(actorId, untilIso) {
    await Account.updateOne(
      { actorId: Number(actorId) },
      { $set: { fameBoosterUntil: String(untilIso || '') } },
    );
  }


  async function addGreeting(actorId, greetingId) {
    const id = Number(greetingId);
    if (!Number.isFinite(id)) return;
    await Account.updateOne(
      { actorId: Number(actorId) },
      { $addToSet: { greetingIds: id } },
    );
  }


  async function addEmoticonPack(actorId, identifier) {
    const id = String(identifier || '');
    if (!id) return;
    await Account.updateOne(
      { actorId: Number(actorId) },
      { $addToSet: { emoticonPackIds: id } },
    );
  }


  async function addOwnedBonster(actorId, bonsterId) {
    const id = Number(bonsterId);
    if (!Number.isFinite(id) || id <= 0) return;
    await Account.updateOne(
      { actorId: Number(actorId) },
      { $addToSet: { bonsterIds: id } },
    );
  }

  async function getOwnedBonsterIds(actorId) {
    const acc = await Account.findOne({ actorId: Number(actorId) }, { bonsterIds: 1 }).lean();
    const ids = acc && acc.bonsterIds;
    return Array.isArray(ids) ? ids.map(Number).filter(Number.isFinite) : [];
  }



  async function growAllPets(actorId) {
    return growPets(actorId, 0);
  }


  async function growPets(actorId, petRelId) {
    const q = { actorId: Number(actorId) };
    if (Number.isFinite(Number(petRelId)) && Number(petRelId) > 0) {
      q.actorClickItemRelId = Number(petRelId);
    }
    const rels = await ActorClickItem.find(q).lean();
    let grown = 0;
    for (const rel of rels) {
      const cat = await ClickItem.findOne({ clickItemId: Number(rel.clickItemId) }).lean();
      const max = cat ? Number(cat.maxStage) || 1 : 1;
      if (Number(rel.stage) < max) {
        await ActorClickItem.updateOne(
          { _id: rel._id },
          { $set: { stage: max, updatedAt: new Date().toISOString() } },
        );
        grown++;
      }
    }
    return grown;
  }





  function isActiveUntil(untilIso) {
    if (!untilIso) return false;
    const t = new Date(untilIso).getTime();
    return Number.isFinite(t) && t > Date.now();
  }


  async function setSpecialUntil(actorId, field, untilIso) {
    await Account.updateOne(
      { actorId: Number(actorId) },
      { $set: { [field]: String(untilIso || '') } },
    );
  }


  async function hasActiveSpecial(actorId, field) {
    const doc = await Account.findOne({ actorId: Number(actorId) }).select(field).lean();
    return isActiveUntil(doc && doc[field]);
  }



  async function setDiamondTwit(actorId, text, untilIso) {
    await Account.updateOne(
      { actorId: Number(actorId) },
      { $set: { diamondTwitText: String(text || ''), diamondTwitUntil: String(untilIso || '') } },
    );
  }






  async function changePetSpecies(actorId, petRelId) {
    const rel = await ActorClickItem.findOne({
      actorId: Number(actorId),
      ...(Number(petRelId) > 0 ? { actorClickItemRelId: Number(petRelId) } : {}),
    }).lean();
    if (!rel) return 0;
    const current = await ClickItem.findOne({ clickItemId: Number(rel.clickItemId) }).lean();
    const currentTheme = Number(current && current.themeId) || 0;

    const pets = await ClickItem.find({ maxStage: { $gt: 1 } }).lean()
      .filter((p) => Number(p.clickItemId) !== Number(rel.clickItemId));
    if (pets.length === 0) return 0;
    const sameTheme = pets.filter((p) => Number(p.themeId) === currentTheme);
    const pool = sameTheme.length > 0 ? sameTheme : pets;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    await ActorClickItem.updateOne(
      { _id: rel._id },
      { $set: { clickItemId: Number(pick.clickItemId), name: String(pick.name || ''), updatedAt: new Date().toISOString() } },
    );
    return Number(pick.clickItemId);
  }

async function addDiamonds(actorId, amount) {
  await Account.updateOne({ actorId: Number(actorId) }, { $inc: { diamonds: amount } });
}




async function recordLastTransaction(actorId, transactionId, key) {
  await Account.updateOne(
    { actorId: Number(actorId) },
    { $set: { lastTransactionId: Number(transactionId) || 0, lastTransactionKey: String(key || '') } },
  );
}

async function addFame(actorId, amount) {



  let grant = Number(amount) || 0;
  try {
    const pre = await Account.findOne({ actorId: Number(actorId) }).lean();
    if (pre && pre.fameBoosterUntil && new Date(pre.fameBoosterUntil).getTime() > Date.now()) {
      grant *= 2;
    }
  } catch {}
  await Account.updateOne({ actorId: Number(actorId) }, { $inc: { fame: grant } });





  if (PIGGY_FAME_SHARE > 0 && grant > 0) {
    const piggyPart = Math.floor(grant * PIGGY_FAME_SHARE);
    const walletPart = grant - piggyPart;
    if (piggyPart > 0) {
      try {
        await addToPiggyBank(actorId, { fame: piggyPart });
        await Account.updateOne({ actorId: Number(actorId) }, { $inc: { fame: -piggyPart } });
      } catch {  }
    }
    void walletPart;
  }
  const doc = await Account.findOne({ actorId: Number(actorId) }).lean();
  const fame = doc ? Number(doc.fame) || 0 : 0;

  const lv = levelForFame(fame);
  if (doc && Number(doc.level) < lv) {
    await Account.updateOne({ actorId: Number(actorId) }, { $set: { level: lv } });
  }
  return fame;
}





async function addSpecialGreetingTodo(recipientId, senderId, greetingTypeId) {
  const todoId = await nextSeq('todo', 0);
  await Todo.create({
    recipientActorId: Number(recipientId),
    senderActorId: Number(senderId),
    type: 101,
    entityId: Number(greetingTypeId) || 1,
    todoId,
    date: new Date().toISOString(),
  });
  return todoId;
}


async function listOfflineTodos(actorId) {
  return Todo.find({ recipientActorId: Number(actorId) }).sort({ date: 1 }).limit(100).lean();
}

async function deleteTodo(actorId, todoId) {
  await Todo.deleteOne({ recipientActorId: Number(actorId), todoId: Number(todoId) });
}





async function listNotificationRecords(actorId) {
  return NotificationRecord.find({ recipientActorId: Number(actorId) })
    .sort({ date: -1 })
    .limit(100)
    .lean();
}



function notificationBonus(rec) {
  return rec.bonus == null ? (Number(rec.fame) || 0) : (Number(rec.bonus) || 0);
}





async function summarizeNotifications(actorId) {
  const byType = new Map();
  for (const rec of await listNotificationRecords(actorId)) {
    const type = Number(rec.type) || 5;
    let row = byType.get(type);
    if (!row) {
      row = {
        type,
        count: 0,
        fame: 0,
        bonus: 0,
        giverActorId: Number(rec.giverActorId) || 0,
      };
      byType.set(type, row);
    }
    row.count += 1;
    row.fame += Number(rec.fame) || 0;
    if (rec.claimed !== true) row.bonus += notificationBonus(rec);
  }


  const account = await Account.findOne({ actorId: Number(actorId) })
    .select('autographsReceived').lean();
  const received = Number(account && account.autographsReceived) || 0;
  if (received > 0) {
    let row = byType.get(5);
    if (!row) {
      row = { type: 5, count: 0, fame: 0, bonus: 0, giverActorId: 0 };
      byType.set(5, row);
    }
    row.count = Math.max(row.count, received);
  }
  return [...byType.values()];
}




async function claimNotificationBonuses(actorId, types = []) {
  const filter = { recipientActorId: Number(actorId), claimed: { $ne: true } };
  const wanted = (Array.isArray(types) ? types : []).map(Number).filter(Number.isFinite);
  if (wanted.length) filter.type = { $in: wanted };
  const pending = await NotificationRecord.find(filter).lean();
  if (!pending.length) return { count: 0, fame: 0 };
  const fame = pending.reduce((sum, rec) => sum + notificationBonus(rec), 0);
  await NotificationRecord.updateMany(
    { _id: { $in: pending.map((rec) => rec._id) } },
    { $set: { claimed: true, claimedAt: new Date().toISOString() } },
  );
  return { count: pending.length, fame };
}

async function recordAutograph(giverId, receiverId, fame = 0) {
  const now = new Date().toISOString();
  await Account.updateOne(
    { actorId: Number(giverId) },
    { $inc: { autographsGiven: 1 }, $set: { lastAutographAt: now } }
  );
  await Account.updateOne(
    { actorId: Number(receiverId) },
    { $inc: { autographsReceived: 1 } },
  );



  try {
    await NotificationRecord.create({
      recipientActorId: Number(receiverId),
      type: 5,
      giverActorId: Number(giverId),
      fame: Number(fame) || 0,


      bonus: Number(fame) || 0,
      claimed: false,
      date: now,
    });
  } catch (e) {
 
  }
  return now;
}
async function getLevelGiftsGranted(actorId) {
  const doc = await Account.findOne({ actorId: Number(actorId) }).select('levelGiftsGranted level').lean();
  if (!doc) return [];
  const granted = Array.isArray(doc.levelGiftsGranted) ? doc.levelGiftsGranted.map(Number) : [];





  if (granted.length === 0 && Number(doc.level) > 1) {
    const seed = [];
    for (let l = 2; l < Number(doc.level); l++) seed.push(l);
    await Account.updateOne({ actorId: Number(actorId) }, { $set: { levelGiftsGranted: seed } });
    return seed;
  }
  return granted;
}
async function addLevelGiftGranted(actorId, level) {
  await Account.updateOne(
    { actorId: Number(actorId) },
    { $addToSet: { levelGiftsGranted: Number(level) } }
  );
}
async function setLevel(actorId, level) {
  const lv = Number(level);
  await Account.updateOne({ actorId: Number(actorId) }, { $set: { level: Number.isFinite(lv) ? lv : 0 } });
}


async function getGiftHunt(actorId) {
  const id = Number(actorId);
  const today = new Date().toISOString().slice(0, 10);
  const doc = await Account.findOne({ actorId: id }).lean();
  let nu = doc && typeof doc.giftNewUser === 'string' && doc.giftNewUser ? doc.giftNewUser : '0'.repeat(18);
  let daily = doc && typeof doc.giftDaily === 'string' && doc.giftDaily ? doc.giftDaily : '0000';
  const stamp = doc ? doc.giftDailyDate : '';
  if (stamp !== today) {
    daily = '0000';
    try {
      await Account.updateOne({ actorId: id }, { $set: { giftDaily: daily, giftDailyDate: today } });
    } catch {}
  }
  if (nu.length < 18) nu = (nu + '0'.repeat(18)).slice(0, 18);
  if (daily.length < 4) daily = (daily + '0000').slice(0, 4);
  return { 1: nu.slice(0, 18), 2: daily.slice(0, 4) };
}


async function setGiftCollected(actorId, giftType, giftId) {
  const id = Number(actorId);
  const gt = Number(giftType);
  const gi = Number(giftId);
  if (!Number.isSafeInteger(id) || ![1, 2].includes(gt) || !Number.isSafeInteger(gi) || gi < 0) return false;
  const state = await getGiftHunt(id);
  const cur = state[gt];
  if (gi >= cur.length || cur[gi] === '1') return false;
  const next = cur.slice(0, gi) + '1' + cur.slice(gi + 1);
  const field = gt === 1 ? 'giftNewUser' : 'giftDaily';
  await Account.updateOne({ actorId: id }, { $set: { [field]: next } });
  return true;
}











function wornClothesGuard() {
  try {
    const gw = require('./gateway-server');
    if (!gw.catalogIsHydrated || !gw.catalogIsHydrated()) return null;
    const summary = gw.clothesCatalogSummary();
    if (!Array.isArray(summary) || summary.length === 0) return null;
    const slotById = new Map();
    for (const c of summary) {
      slotById.set(Number(c.id), gw.clothesCategoryMeta(c.categoryId).SlotTypeId);
    }
    return { catalog: new Set(slotById.keys()), slotOf: (id) => slotById.get(id) };
  } catch {
    return null;
  }
}







function keepOnePerSlot(ids, guard) {
  if (!guard) return ids;
  const lastPerSlot = new Map();
  for (const id of ids) {
    const slot = guard.slotOf(id);
    if (slot === undefined) continue;
    lastPerSlot.set(slot, id);
  }
  return ids.filter((id) => {
    const slot = guard.slotOf(id);
    return slot === undefined || lastPerSlot.get(slot) === id;
  });
}



function normalizeWornIds(ids, guard) {
  const out = [];
  const seen = new Set();
  for (const raw of Array.isArray(ids) ? ids : []) {
    const id = Number(raw);
    if (!Number.isSafeInteger(id) || id <= 0 || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return keepOnePerSlot(out, guard);
}


async function setWornClothes(actorId, relIds) {
  const doc = await Account.findOne({ actorId: Number(actorId) }).lean();
  const owned = new Set(doc && Array.isArray(doc.clothesIds) ? doc.clothesIds : []);



  const kept = (Array.isArray(relIds) ? relIds : []).filter((raw) => owned.has(Number(raw)));
  const worn = normalizeWornIds(kept, wornClothesGuard());
  await Account.updateOne({ actorId: Number(actorId) }, { $set: { wornClothesIds: worn } });
  return worn;
}

async function getWornClothesForActor(actorId) {
  const doc = await Account.findOne({ actorId: Number(actorId) }).lean();
  if (!doc) return [];
  const guard = wornClothesGuard();






  if (Array.isArray(doc.wornClothesIds)) {
    const worn = normalizeWornIds(doc.wornClothesIds, guard);
    if (worn.length !== doc.wornClothesIds.length) {
      await Account.updateOne({ actorId: Number(actorId) }, { $set: { wornClothesIds: worn } });
    }
    return worn;
  }










  const owned = (Array.isArray(doc.clothesIds) ? doc.clothesIds : []).map(Number)
    .filter((id) => Number.isSafeInteger(id) && id > 0);
  if (owned.length === 0) return [];
  if (!guard) return owned;
  const outfit = [];
  const claimed = new Set();
  for (const id of owned) {
    if (!guard.catalog.has(id)) continue;
    const slot = guard.slotOf(id);
    if (claimed.has(slot)) continue;
    claimed.add(slot);
    outfit.push(id);
  }
  await Account.updateOne({ actorId: Number(actorId) }, { $set: { wornClothesIds: outfit } });
  return outfit;
}


async function setWornClothesColors(actorId, colorPairs) {
  const entries = {};
  for (const pair of Array.isArray(colorPairs) ? colorPairs : []) {
    const id = Number(pair && pair.clothesId);
    if (!Number.isSafeInteger(id) || id <= 0) continue;
    entries[id] = String(pair.color == null ? '' : pair.color);
  }
  const set = {};
  const unset = {};
  for (const [id, color] of Object.entries(entries)) {
    if (color === '') unset[`clothesColors.${id}`] = 1;
    else set[`clothesColors.${id}`] = color;
  }
  const op = {};
  if (Object.keys(set).length > 0) op.$set = set;
  if (Object.keys(unset).length > 0) op.$unset = unset;
  if (Object.keys(op).length === 0) return false;
  await Account.updateOne({ actorId: Number(actorId) }, op);
  return true;
}

async function getWornClothesColors(actorId) {
  const doc = await Account.findOne({ actorId: Number(actorId) }).select('clothesColors').lean();
  const out = {};
  if (doc && doc.clothesColors) {
    for (const [key, value] of Object.entries(doc.clothesColors)) {
      const id = Number(key);
      if (Number.isSafeInteger(id) && typeof value === 'string' && value !== '') out[id] = value;
    }
  }
  return out;
}


async function addClothes(actorId, ids) {
  const clean = (Array.isArray(ids) ? ids : [])
    .map(Number)
    .filter((id) => Number.isSafeInteger(id) && id > 0);
  if (clean.length === 0) return [];
  const doc = await Account.findOne({ actorId: Number(actorId) }).lean();
  const have = new Set(doc && Array.isArray(doc.clothesIds) ? doc.clothesIds : []);
  for (const id of clean) have.add(id);
  const list = [...have];
  await Account.updateOne({ actorId: Number(actorId) }, { $set: { clothesIds: list } });
  return list;
}


const LEVEL_FAME_THRESHOLDS = [
  0, 3, 43, 229, 765, 2140, 4948, 10093, 18797, 32648, 53648,
  84261, 127461, 186780, 266356, 370981, 506159, 678104, 893888, 1161389, 1489389,
  1887612, 2366772, 2938612, 3615997, 4412872, 5344400, 6426965, 7678229, 9117180, 10764180,
  12641013, 14770933, 17178712, 19890688, 22934813, 26340701, 30139676, 34364820, 39051021, 44235021,
  49955464, 56252944, 63166929, 70751429, 79044720, 88096052, 97959237, 108686660, 120334652, 132958912,
  146621965, 161385805, 177315644, 194479220, 212946845, 232791787, 254088648, 276916752, 301356853, 327676111,
  355351516, 385202516, 416958485, 450775061, 486750936, 524987904, 565590909, 608668093, 654330844, 702693844,
  753875117, 807996077, 865181576, 925559961, 989263077, 1056426405, 1127189020, 1201693684, 1280086885, 1362518885,
  1449143768, 1540119488, 1635607917, 1735774893, 1840790268, 1950827956, 2066065981, 2186686525, 2312875976, 2444824976,
  2582728469, 2726785749, 2877200508, 3034180884, 3197939509, 3368693557, 3546664792, 3732079616, 3925169697, 4126203572,
  4343183693,
];

function levelForFame(fame) {
  const f = Number(fame) || 0;
  for (let i = 0; i < LEVEL_FAME_THRESHOLDS.length; i++) {
    if (LEVEL_FAME_THRESHOLDS[i] > f) return Math.max(0, i - 1);
  }
  return 101;
}

async function findAccountsByName(substr, excludeActorId, limit = 20) {
  const q = String(substr || '').trim().toLowerCase();
  if (!q) return [];

  const esc = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const docs = await Account.find({ usernameLower: new RegExp('^' + esc) })
    .sort({ usernameLower: 1 })
    .limit(limit)
    .lean();
  return docs
    .filter((d) => d.actorId !== Number(excludeActorId))
    .map((d) => ({ ActorId: d.actorId, Name: d.username, Level: d.level || 1, Status: 0, VipTier: Number(d.vipTier ?? -1) }));
}


const HIGHSCORE_EXCLUDED_ACTORS = new Set([3, 4, 586684, 288826]);
async function listHighscoreActors() {
  const docs = await Account.find({}).lean();
  return docs
    .filter((d) => !HIGHSCORE_EXCLUDED_ACTORS.has(Number(d.actorId)))
    .map((d) => ({
      actorId: Number(d.actorId),
      username: String(d.username || 'MovieStar'),
      level: Number(d.level) || 0,
      money: Number(d.money) || 0,
      fame: Number(d.fame) || 0,
      lastLogin: String(d.lastLogin || ''),
      vipTier: Number(d.vipTier ?? -1),
    }));
}

async function createTicket(actorId) {







  const ticket = `us,${Number(actorId)},${randomToken()}`;
  await Ticket.create({
    ticket,
    actorId: Number(actorId),
    createdAt: new Date().toISOString(),
  });

  await Account.updateOne({ actorId: Number(actorId) }, { $set: { accessToken: randomToken() } });
  return ticket;
}


async function removeClothes(actorId, ids) {
  const drop = new Set((Array.isArray(ids) ? ids : []).map(Number).filter(Number.isFinite));
  if (drop.size === 0) return [];
  await Account.updateOne({ actorId: Number(actorId) }, { $pull: { clothesIds: { $in: [...drop] } } });
  await Account.updateOne({ actorId: Number(actorId) }, { $pull: { wornClothesIds: { $in: [...drop] } } });
  return Account.findOne({ actorId: Number(actorId) }).select('clothesIds').lean();
}


async function addWallPost(wallActorId, actorId, message, createdAt) {
  const wallPostId = await nextSeq('wallpost', 1);
  const doc = await WallPost.create({
    wallPostId,
    wallActorId: Number(wallActorId),
    actorId: Number(actorId),
    message: String(message || ''),
    createdAt: createdAt || new Date().toISOString(),
  });
  return doc;
}

async function deleteWallPost(wallPostId, wallActorId) {
  const filter = { wallPostId: Number(wallPostId) };

  if (Number.isFinite(Number(wallActorId)) && Number(wallActorId) > 0) {
    filter.wallActorId = Number(wallActorId);
  }
  return (await WallPost.deleteOne(filter)).deletedCount;
}

async function listWallPosts(wallActorId, pageIndex = 0, pageSize = 50) {
  const skip = Math.max(0, Number(pageIndex) || 0) * Math.max(1, Number(pageSize) || 50);
  const limit = Math.max(1, Number(pageSize) || 50);
  const [rows, total] = await Promise.all([
    WallPost.find({ wallActorId: Number(wallActorId) }).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    WallPost.countDocuments({ wallActorId: Number(wallActorId) }),
  ]);
  return { rows, total };
}




async function likeWallPost(wallPostId, actorId) {
  const who = Number(actorId) || 0;
  const post = await WallPost.findOne({ wallPostId: Number(wallPostId) }).lean();
  if (!post || !who) return { liked: false, likes: 0 };
  const already = Array.isArray(post.likedBy) && post.likedBy.includes(who);
  if (!already) {
    await WallPost.updateOne({ wallPostId: Number(wallPostId) }, {
      $inc: { likes: 1 },
      $push: { likedBy: who },
    });
  }
  const after = await WallPost.findOne({ wallPostId: Number(wallPostId) }, { likes: 1 }).lean();
  return { liked: true, likes: Number(after && after.likes) || 0, firstTime: !already };
}



async function addEntityComment(entityType, entityId, actorId, comment) {
  const entityCommentId = await nextSeq('entitycomment', 1);
  const row = await EntityComment.create({
    entityCommentId,
    entityType: String(entityType || ''),
    entityId: Number(entityId) || 0,
    actorId: Number(actorId) || 0,
    comment: String(comment || ''),
    createdAt: new Date().toISOString(),
    deleted: 0,
  });
  return row.toObject();
}

async function listEntityComments(entityType, entityId, pageIndex, pageSize) {
  const query = {
    entityType: String(entityType || ''),
    entityId: Number(entityId) || 0,
    deleted: 0,
  };
  const index = Math.max(0, Number(pageIndex) || 0);
  const size = Math.max(1, Math.min(50, Number(pageSize) || 10));
  const [total, rows] = await Promise.all([
    EntityComment.countDocuments(query),
    EntityComment.find(query).sort({ createdAt: -1 }).skip(index * size).limit(size).lean(),
  ]);
  return { total, items: rows };
}



async function deleteEntityComment(entityCommentId, actorId) {
  const who = Number(actorId) || 0;
  const row = await EntityComment.findOne({ entityCommentId: Number(entityCommentId) }).lean();
  if (!row || !who) return false;
  const me = await Account.findOne({ actorId: who }, { moderator: 1 }).lean();
  if (row.actorId !== who && !(Number(me && me.moderator) > 0)) return false;
  await EntityComment.updateOne({ entityCommentId: Number(entityCommentId) }, { $set: { deleted: 1 } });
  return true;
}

async function findActorIdByTicket(ticket) {
  const t = String(ticket || '');
  if (!t) return null;
  const exact = await Ticket.findOne({ ticket: t }).lean();
  if (exact) return exact.actorId;



  const all = await Ticket.find({}).select('ticket actorId').lean();
  for (const row of all) {
    if (row.ticket && t.includes(row.ticket)) return row.actorId;
  }
  return null;
}








async function newestTicketRow(actorId) {
  return Ticket.findOne({ actorId: Number(actorId) })
    .sort({ createdAt: -1 }).lean();
}

async function markFriendListParsedForActor(actorId) {
  const row = await newestTicketRow(actorId);
  if (!row) return false;
  await Ticket.updateOne({ _id: row._id }, {
    $set: { friendListParsedAt: new Date().toISOString() },
  });
  return true;
}

async function wasFriendListParsedForActor(actorId) {
  const row = await newestTicketRow(actorId);
  if (!row || !row.friendListParsedAt) return false;
  const parsed = Date.parse(row.friendListParsedAt);
  if (!Number.isFinite(parsed)) return false;


  const issued = Date.parse(row.createdAt || '');
  return !Number.isFinite(issued) || parsed >= issued;
}



async function deleteTicket(ticket) {
  const t = String(ticket || '');
  if (!t) return null;
  const exact = await Ticket.findOne({ ticket: t }).lean();
  if (exact) {
    await Ticket.deleteOne({ _id: exact._id });
    return exact.actorId;
  }
  const all = await Ticket.find({}).select('ticket actorId').lean();
  for (const row of all) {
    if (row.ticket && t.includes(row.ticket)) {
      await Ticket.deleteOne({ _id: row._id });
      return row.actorId;
    }
  }
  return null;
}


async function updateMood(actorId, fields) {
  const allowed = ['moodText', 'moodFigure', 'moodFace', 'moodMouth', 'moodIsBrag'];
  const set = {};
  for (const k of allowed) {
    if (fields[k] !== undefined) set[k] = fields[k];
  }
  if (Object.keys(set).length === 0) return false;
  set.moodUpdated = new Date();
  await Account.updateOne({ actorId: Number(actorId) }, { $set: set });
  return true;
}





async function saveRoomLayout(actorId, wallpaper, floor) {
  const who = Number(actorId) || 0;
  if (!who) return false;
  await Account.updateOne({ actorId: who }, {
    $set: {
      roomWallpaper: String(wallpaper || ''),
      roomFloor: String(floor || ''),
    },
  });
  return true;
}
async function setAnchorState(actorId, accepted, gifts) {
  await Account.updateOne(
    { actorId: Number(actorId) },
    { $set: { anchorAccepted: !!accepted, anchorGifts: Number(gifts) || 0 } }
  );
}
async function updateFace(actorId, fields) {
  const allowed = [
    'eyeId', 'eyeSwf', 'eyeDragonbone', 'eyeColors',
    'eyeShadowId', 'eyeShadowColors',
    'noseId', 'noseSwf', 'mouthId', 'mouthSwf', 'mouthColors',
    'skinColor',
  ];
  const set = {};
  for (const k of allowed) {
    if (fields[k] !== undefined) set[k] = fields[k];
  }
  if (Object.keys(set).length === 0) return false;
  await Account.updateOne({ actorId: Number(actorId) }, { $set: set });
  return true;
}


const forumTopicSchema = new mongoose.Schema(
  {
    topicId: { type: Number, unique: true, required: true },
    forumId: { type: Number, default: 1 },
    subject: { type: String, default: '' },
    message: { type: String, default: '' },
    colorCode: { type: Number, default: 0 },
    actorId: { type: Number, default: 0 },
    actorName: { type: String, default: '' },
    dateCreated: { type: String, default: '' },
    postCount: { type: Number, default: 0 },
    sticky: { type: Boolean, default: false },



    type: { type: Number, default: 0 },

    pollId: { type: Number, default: 0 },


    chatLogId: { type: Number, default: 0 },
  },
  { collection: 'forum_topics' }
);

const forumPostSchema = new mongoose.Schema(
  {
    postId: { type: Number, unique: true, required: true },
    topicId: { type: Number, required: true },
    actorId: { type: Number, default: 0 },
    actorName: { type: String, default: '' },
    message: { type: String, default: '' },
    colorCode: { type: Number, default: 0 },
    postDate: { type: String, default: '' },
    isDeleted: { type: Number, default: 0 },
    chatLogId: { type: Number, default: 0 },
  },
  { collection: 'forum_posts' }
);

const counterSchema = new mongoose.Schema(
  { name: { type: String, unique: true }, seq: { type: Number, default: 0 } },
  { collection: 'counters' }
);

const ForumTopic = mongoose.models.ForumTopic || mongoose.model('ForumTopic', forumTopicSchema);
const ForumPost = mongoose.models.ForumPost || mongoose.model('ForumPost', forumPostSchema);
const Counter = mongoose.models.Counter || mongoose.model('Counter', counterSchema);

async function nextSeq(name, start) {
  const existing = await Counter.findOne({ name }).lean();
  if (!existing) {
    await Counter.create({ name, seq: start });
  }
  const upd = await Counter.findOneAndUpdate({ name }, { $inc: { seq: 1 } }, { new: true }).lean();
  return upd.seq;
}






const LOOK_ID_MIN = 100001;

async function nextLookId() {
  await Counter.updateOne({ name: 'lookId', seq: { $lt: LOOK_ID_MIN } }, { $set: { seq: LOOK_ID_MIN } });
  return nextSeq('lookId', LOOK_ID_MIN);
}

















const INTRO_PRESENT_TOTAL = 3;

async function getIntroPresentsClaimed(actorId) {
  const row = await Counter.findOne({ name: `introPresents:${actorId}` }).lean();
  return row && Number.isFinite(row.seq) && row.seq >= 0 ? row.seq : 0;
}



async function claimIntroPresent(actorId) {
  const key = `introPresents:${actorId}`;
  const existing = await Counter.findOne({ name: key }).lean();
  if (!existing) await Counter.create({ name: key, seq: 0 });
  const upd = await Counter.findOneAndUpdate(
    { name: key, seq: { $lt: INTRO_PRESENT_TOTAL } },
    { $inc: { seq: 1 } },
    { new: true },
  ).lean();
  if (!upd) return -1;
  return upd.seq - 1;
}







const dailyAwardSchema = new mongoose.Schema(
  {
    actorId: { type: Number, required: true },
    awardType: { type: String, required: true },
    day: { type: String, required: true },
    amount: { type: Number, default: 0 },
    claimedAt: { type: Date, default: Date.now },
  },
  { collection: 'daily_awards' },
);



dailyAwardSchema.index({ actorId: 1, awardType: 1, day: 1 });
const DailyAward = mongoose.models.DailyAward || mongoose.model('DailyAward', dailyAwardSchema);


function todayKey() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}









const DAILY_AWARD_GROUPS = {
  basicwheel: 'wheel',
  wheel: 'wheel',
  superwheel: 'wheel',
  elitewheel: 'wheel',
  starwheel: 'wheel',
  basicvipWheel: 'vipWheel',
  vipWheel: 'vipWheel',
  supervipWheel: 'vipWheel',
  eliteVipWheel: 'vipWheel',
  starVipWheel: 'vipWheel',
};
function dailyAwardGroupKey(awardType) {
  return DAILY_AWARD_GROUPS[String(awardType)] || String(awardType);
}





  async function countDailyAwardsLeft(actorId, awardTypes, perDay) {
  const day = todayKey();
  const ids = Array.isArray(awardTypes) ? awardTypes : [awardTypes];
  const taken = await DailyAward.find({ actorId: Number(actorId), day }).lean();
  const used = new Map();
  for (const r of taken) used.set(r.awardType, (used.get(r.awardType) || 0) + 1);
  return ids.map((t) => {
    const g = dailyAwardGroupKey(t);
    const n = Number(perDay[g] ?? perDay[t]);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.max(0, n - (used.get(g) || 0));
  });
}




let dailyAwardUniqueIndexDropped = false;
async function dropLegacyUniqueIndex() {
  if (dailyAwardUniqueIndexDropped) return;
  dailyAwardUniqueIndexDropped = true;
  try {
    await DailyAward.collection.dropIndex('actorId_1_awardType_1_day_1');
    console.log('[DB] dropped legacy unique index on daily_awards');
  } catch {  }
}

async function claimDailyAwardOnce(actorId, awardType, amount, limit) {
  await dropLegacyUniqueIndex();
  const day = todayKey();
  const group = dailyAwardGroupKey(awardType);
  const cap = Number(limit);
  const max = Number.isFinite(cap) && cap > 0 ? Math.floor(cap) : 1;
  const used = await DailyAward.countDocuments({
    actorId: Number(actorId), awardType: group, day,
  });
  if (used >= max) return { claimed: false, already: true };
  try {
    await DailyAward.create({
      actorId: Number(actorId),
      awardType: group,
      day,
      amount: Number(amount) || 0,
      claimedAt: new Date(),
    });
    return { claimed: true, already: false, used: used + 1, max };
  } catch (e) {
    return { claimed: false, already: true };
  }
}










const piggySchema = new mongoose.Schema({
  actorId: { type: Number, required: true, unique: true },
  starCoins: { type: Number, default: 0 },
  diamonds: { type: Number, default: 0 },
  fame: { type: Number, default: 0 },
  updatedAt: { type: Date, default: Date.now },
}, { collection: 'piggy_banks' });
const PiggyBank = mongoose.models.PiggyBank || mongoose.model('PiggyBank', piggySchema);



const PIGGY_FAME_SHARE = Number(process.env.PIGGY_FAME_SHARE || 0.25);

async function getPiggyBank(actorId) {
  let row = await PiggyBank.findOne({ actorId: Number(actorId) }).lean();
  if (!row) {
    try {
      await PiggyBank.create({ actorId: Number(actorId) });
    } catch {  }
    row = await PiggyBank.findOne({ actorId: Number(actorId) }).lean();
  }
  return {
    starCoins: Math.max(0, Number(row && row.starCoins) || 0),
    diamonds: Math.max(0, Number(row && row.diamonds) || 0),
    fame: Math.max(0, Number(row && row.fame) || 0),
  };
}

async function addToPiggyBank(actorId, amounts) {
  const add = {};
  if (Number(amounts.starCoins)) add.starCoins = Math.round(Number(amounts.starCoins));
  if (Number(amounts.diamonds)) add.diamonds = Math.round(Number(amounts.diamonds));
  if (Number(amounts.fame)) add.fame = Math.round(Number(amounts.fame));
  if (!Object.keys(add).length) return getPiggyBank(actorId);
  try {
    await PiggyBank.updateOne(
      { actorId: Number(actorId) },
      { $inc: add, $set: { updatedAt: new Date() }, $setOnInsert: { actorId: Number(actorId) } },
      { upsert: true },
    );
  } catch {  }
  return getPiggyBank(actorId);
}



async function drainPiggyBank(actorId) {
  const bank = await getPiggyBank(actorId);
  const moved = { starCoins: bank.starCoins, diamonds: bank.diamonds, fame: bank.fame };
  if (!moved.starCoins && !moved.diamonds && !moved.fame) return moved;





  const inc = {};
  if (moved.starCoins) inc.money = moved.starCoins;
  if (moved.diamonds) inc.diamonds = moved.diamonds;
  if (moved.fame) inc.fame = moved.fame;
  await Account.updateOne({ actorId: Number(actorId) }, { $inc: inc });

  await PiggyBank.updateOne(
    { actorId: Number(actorId) },
    { $set: { starCoins: 0, diamonds: 0, fame: 0, updatedAt: new Date() } },
  );
  return moved;
}




const FORUM_IDS = [9, 10, 11, 12, 13, 14];

async function seedForums() {
  const count = await ForumTopic.countDocuments();
  if (count > 0) return count;
  const pixi = 586684;
  const t1 = await nextSeq('topicId', 1000);
  const t2 = await nextSeq('topicId', 1000);
  const rows = [
    {
      topicId: t1, forumId: 14, subject: 'Welcome to the forum!',
      message: 'Hi movie stars! Talk about movies, looks and everything else here. Have fun! - Pixi Star',
      actorId: pixi, actorName: 'Pixi Star', dateCreated: new Date().toISOString(), postCount: 0,
    },
    {
      topicId: t2, forumId: 12, subject: 'Forum rules',
      message: 'Be kind to each other. No bad words, no sharing personal info. - Pixi Star',
      actorId: pixi, actorName: 'Pixi Star', dateCreated: new Date().toISOString(), postCount: 0,
    },
  ];
  await ForumTopic.create(rows);
  for (const row of rows) await ensureTopicBodyPost(row);
  const p1 = await nextSeq('postId', 5000);
  await ForumPost.create({
    postId: p1, topicId: t1, actorId: pixi, actorName: 'Pixi Star',
    message: 'First! Who is excited?', postDate: new Date().toISOString(),
  });
  await ForumTopic.updateOne({ topicId: t1 }, { $inc: { postCount: 1 } });
  return 2;
}





async function ensureTopicBodyPost(topic) {
  if (!topic || !topic.message) return false;
  if (await ForumPost.countDocuments({ topicId: topic.topicId, message: topic.message }) > 0) return false;
  const postId = await nextSeq('postId', 5000);
  const created = topic.dateCreated || new Date().toISOString();


  const earliest = await ForumPost.find({ topicId: topic.topicId }).sort({ postDate: 1 }).limit(1).lean();
  const date = earliest && earliest.postDate && earliest.postDate <= created
    ? new Date(new Date(earliest.postDate).getTime() - 1000).toISOString()
    : created;
  await ForumPost.create({
    postId, topicId: topic.topicId,
    actorId: topic.actorId, actorName: topic.actorName || '',
    message: topic.message, colorCode: topic.colorCode || 0,
    postDate: date,
    chatLogId: topic.chatLogId || 0,
  });
  await ForumTopic.updateOne({ topicId: topic.topicId }, { $inc: { postCount: 1 } });
  return true;
}



let forumTopicsRepaired = false;

async function repairForumTopics() {
  if (forumTopicsRepaired) return;
  forumTopicsRepaired = true;
  await ForumTopic.updateMany({ forumId: { $nin: FORUM_IDS } }, { $set: { forumId: 14 } });
  await ForumTopic.updateMany({ sticky: true }, { $set: { type: 1 } });
  const withoutBody = await ForumTopic.find({ message: { $ne: '' } }).lean();
  for (const t of withoutBody) await ensureTopicBodyPost(t);
}


async function ensureRealForumTopics() {
  const forums = [
    [9, 'Welcome to Friends Fun!', 'Chat, roleplay and hang out with your friends here! - Pixi Star'],
    [10, 'Welcome to Movies!', 'Talk about your favorite movies and movie stars here! - Pixi Star'],
    [11, 'Welcome to Games!', 'Talk about games and highscores here! - Pixi Star'],
    [12, 'Welcome to Help!', 'Ask questions and help other movie stars here! - Pixi Star'],
    [13, 'Welcome VIPs!', 'The VIP lounge - exclusive chat for VIP movie stars! - Pixi Star'],
    [14, 'Welcome to MovieStarPlanet!', 'Everything about MSP goes here! - Pixi Star'],
  ];
  const now = new Date().toISOString();
  for (const [forumId, subject, message] of forums) {
    const n = await ForumTopic.countDocuments({ forumId });
    if (n === 0) {
      const topicId = await nextSeq('topicId', 1000);
      await ForumTopic.create({
        topicId, forumId, subject, message,
        actorId: 586684, actorName: 'Pixi Star',
        dateCreated: now, postCount: 0,
      });
      await ensureTopicBodyPost({
        topicId, actorId: 586684, actorName: 'Pixi Star',
        message, dateCreated: now,
      });
    }
  }

  const pollTopics = await ForumTopic.countDocuments({ pollId: { $gt: 0 } });
  if (pollTopics === 0) {
    await createForumTopicPoll(14, 586684, 'What is your favorite MSP feature?', ['Movies', 'ArtBooks', 'Looks', 'Chat']);
  }
}






async function getFilteredTopics(forumId, filterId, actorId, pageIndex, pageSize) {
  await seedForums();
  await ensureRealForumTopics();
  await repairForumTopics();
  const size = Math.max(1, Math.min(50, Number(pageSize) || 10));
  const page = Math.max(0, Number(pageIndex) || 0);
  const filter = Number(filterId) || 1;
  const actor = Number(actorId) || 0;

  let q = Number(forumId) ? { forumId: Number(forumId) } : {};
  if (filter === 2) {
    q = { ...q, actorId: actor || -1 };
  } else if (filter === 3) {
    const friends = await listFriends(actor);
    q = { ...q, actorId: { $in: friends.length ? friends : [-1] } };
  } else if (filter === 4) {
    q = { ...q, pollId: { $gt: 0 } };
  }
  const sort = { type: -1, topicId: -1 };
  const total = await ForumTopic.countDocuments(q);
  const docs = await ForumTopic.find(q).sort(sort).skip(page * size).limit(size).lean();
  return { total, page, size, items: docs };
}

async function getForumTopic(topicId) {
  await seedForums();
  await repairForumTopics();
  return ForumTopic.findOne({ topicId: Number(topicId) }).lean();
}

async function getTopicPosts(topicId, pageIndex, pageSize) {
  const size = Math.max(1, Math.min(50, Number(pageSize) || 10));
  const page = Math.max(0, Number(pageIndex) || 0);
  const q = { topicId: Number(topicId), isDeleted: 0 };
  const total = await ForumPost.countDocuments(q);


  const docs = await ForumPost.find(q).sort({ postDate: 1, postId: 1 }).skip(page * size).limit(size).lean();
  return { total, page, size, items: docs };
}

async function getForumPost(postId) {
  return ForumPost.findOne({ postId: Number(postId) }).lean();
}



async function createForumTopic(forumId, actorId, subject, message, colorCode, opts = {}) {
  const topicId = await nextSeq('topicId', 1000);
  const acc = await Account.findOne({ actorId: Number(actorId) }).lean();
  const type = Number(opts.type) === 1 ? 1 : 0;
  const doc = {
    topicId, forumId: FORUM_IDS.includes(Number(forumId)) ? Number(forumId) : 14,
    subject: String(subject || '').slice(0, 200),
    message: String(message || '').slice(0, 4000),
    colorCode: Number(colorCode) || 0,
    actorId: Number(actorId) || 0,
    actorName: acc ? acc.username : '',
    dateCreated: new Date().toISOString(), postCount: 0,
    type, sticky: type === 1,
    chatLogId: Number(opts.chatLogId) || 0,
  };
  await ForumTopic.create(doc);
  await ensureTopicBodyPost(doc);
  return topicId;
}



async function createForumTopicPoll(forumId, actorId, question, answers, opts = {}) {
  const acc = await Account.findOne({ actorId: Number(actorId) }).lean();
  const pollId = await createPoll(String(question || ''), answers, { forForum: true, published: true });
  const topicId = await nextSeq('topicId', 1000);
  const type = Number(opts.type) === 1 ? 1 : 0;
  await ForumTopic.create({
    topicId, forumId: FORUM_IDS.includes(Number(forumId)) ? Number(forumId) : 14,
    subject: String(question || '').slice(0, 200),
    message: '', colorCode: 0,
    actorId: Number(actorId) || 0,
    actorName: acc ? acc.username : '',
    dateCreated: new Date().toISOString(), postCount: 0,
    type, sticky: type === 1,
    pollId,
    chatLogId: Number(opts.chatLogId) || 0,
  });
  return { topicId, pollId };
}

async function createForumPost(topicId, actorId, message, colorCode, chatLogId) {
  const postId = await nextSeq('postId', 5000);
  const acc = await Account.findOne({ actorId: Number(actorId) }).lean();
  await ForumPost.create({
    postId, topicId: Number(topicId),
    actorId: Number(actorId) || 0,
    actorName: acc ? acc.username : '',
    message: String(message || '').slice(0, 4000),
    colorCode: Number(colorCode) || 0,
    postDate: new Date().toISOString(),
    chatLogId: Number(chatLogId) || 0,
  });
  await ForumTopic.updateOne({ topicId: Number(topicId) }, { $inc: { postCount: 1 } });
  return postId;
}

async function deleteForumTopic(topicId) {
  const r = await ForumTopic.deleteOne({ topicId: Number(topicId) });
  await ForumPost.deleteMany({ topicId: Number(topicId) });
  return Number(r && r.deletedCount) > 0;
}



async function deleteForumPost(postId) {
  const post = await ForumPost.findOne({ postId: Number(postId) }).lean();
  if (!post || post.isDeleted) return null;
  await ForumPost.updateOne({ postId: Number(postId) }, { $set: { isDeleted: 1 } });
  const n = await ForumPost.countDocuments({ topicId: Number(post.topicId), isDeleted: 0 });
  await ForumTopic.updateOne({ topicId: Number(post.topicId) }, { $set: { postCount: n } });
  return post;
}



async function toggleForumSticky(topicId, want) {
  const doc = await ForumTopic.findOne({ topicId: Number(topicId) }).lean();
  if (!doc) return -1;
  const next = Number(want) === 0 || Number(want) === 1 ? Number(want) : (doc.type === 1 ? 0 : 1);
  await ForumTopic.updateOne(
    { topicId: Number(topicId) },
    { $set: { type: next, sticky: next === 1 } }
  );
  return next;
}


const lookSchema = new mongoose.Schema(
  {
    lookId: { type: Number, unique: true, required: true },
    actorId: { type: Number, required: true },
    creatorId: { type: Number, default: 0 },
    creatorName: { type: String, default: '' },
    headline: { type: String, default: '' },
    clothesIds: { type: [Number], default: [] },
    likes: { type: Number, default: 0 },
    sells: { type: Number, default: 0 },
    created: { type: String, default: '' },
    lastEdited: { type: String, default: '' },
  },
  { collection: 'looks' }
);

const lookBlobSchema = new mongoose.Schema(
  { lookId: { type: Number, unique: true, required: true }, data: { type: Buffer, default: null } },
  { collection: 'look_blobs' }
);

const Look = mongoose.models.Look || mongoose.model('Look', lookSchema);
const LookBlob = mongoose.models.LookBlob || mongoose.model('LookBlob', lookBlobSchema);






const CLUB_MEMBER_APPLICANT = 1;
const CLUB_MEMBER_OWNER = 2;
const CLUB_MEMBER_MODERATOR = 4;
const CLUB_MEMBER_FOLLOWER = 8;
const CLUB_MEMBER_ALL = 15;

const clubMemberSchema = new mongoose.Schema({
  actorId: { type: Number, required: true },
  name: { type: String, default: '' },
  memberType: { type: Number, default: CLUB_MEMBER_FOLLOWER },
  memberSince: { type: Date, default: Date.now },
  lastActivity: { type: Date, default: Date.now },
}, { _id: false });

const clubContentSchema = new mongoose.Schema({
  relId: { type: Number, required: true },
  entityType: { type: Number, default: 0 },
  entityId: { type: Number, default: 0 },
  added: { type: Date, default: Date.now },
  name: { type: String, default: '' },
  deleted: { type: Number, default: 0 },
  likes: { type: Number, default: 0 },
  sells: { type: Number, default: 0 },
  addedById: { type: Number, default: 0 },
  addedByName: { type: String, default: '' },
  creatorId: { type: Number, default: 0 },
  creatorName: { type: String, default: '' },
  ofActorId: { type: Number, default: 0 },
  ofActorName: { type: String, default: '' },
  fameEarned: { type: Number, default: 0 },
  starCoinsEarned: { type: Number, default: 0 },
  averageRating: { type: Number, default: 0 },
  watchedCount: { type: Number, default: 0 },
  externalId: { type: String, default: '' },
  externalVideoId: { type: Number, default: 0 },
}, { _id: false });

const clubSchema = new mongoose.Schema({
  clubId: { type: Number, unique: true, required: true },
  name: { type: String, default: '' },
  badgeScrapBlogId: { type: Number, default: 0 },
  descriptionScrapBlogId: { type: Number, default: 0 },
  created: { type: Date, default: Date.now },
  lastActivity: { type: Date, default: Date.now },
  deleted: { type: Number, default: 0 },
  clubType: { type: Number, default: 1 },
  category: { type: Number, default: 0 },
  ownerId: { type: Number, default: 0 },
  members: { type: [clubMemberSchema], default: [] },
  content: { type: [clubContentSchema], default: [] },
}, { collection: 'clubs' });
clubSchema.index({ ownerId: 1 });
clubSchema.index({ 'members.actorId': 1 });

const Club = mongoose.models.Club || mongoose.model('Club', clubSchema);

function clubMemberCount(doc) {
  return (doc.members || []).filter((m) => Number(m.memberType) !== CLUB_MEMBER_APPLICANT).length;
}




const CLUB_CATEGORY_OTHER = 1;
const CLUB_CATEGORY_IDS = [1, 2, 3, 4, 5, 6];

let clubCategoriesChecked = false;





async function fixupClubCategories() {
  if (clubCategoriesChecked) return false;
  clubCategoriesChecked = true;
  const relabel = [['Movie Stars United', 3], ['Pop Music Fanclub', 2], ['Fashion Police', 6]];
  for (const [name, category] of relabel) {
    await Club.updateOne({ name, category: { $ne: category } }, { $set: { category } });
  }
  await Club.updateMany({ category: { $nin: CLUB_CATEGORY_IDS } }, { $set: { category: CLUB_CATEGORY_OTHER } });
  return true;
}





async function seedClubsIfEmpty() {
  if ((await Club.estimatedDocumentCount()) > 0) return fixupClubCategories();
  const accounts = await Account.find({ banned: { $ne: true } }).sort({ actorId: 1 }).limit(12).lean();
  if (!accounts.length) return false;
  const now = Date.now();
  const seeds = [
    { name: 'Movie Stars United', category: 3, type: 1 },
    { name: 'Fashion Police', category: 6, type: 1 },
    { name: 'Pop Music Fanclub', category: 2, type: 1 },
    { name: 'Pet Lovers', category: 4, type: 0 },
    { name: 'Sports Squad', category: 5, type: 1 },
    { name: 'The Cool Club', category: CLUB_CATEGORY_OTHER, type: 1 },
  ];
  for (let i = 0; i < seeds.length; i++) {
    const owner = accounts[i % accounts.length];
    const members = [owner];
    for (let k = 1; k < 4 && accounts.length > 1; k++) {
      const acc = accounts[(i + k * 2) % accounts.length];
      if (acc && !members.some((m) => m.actorId === acc.actorId)) members.push(acc);
    }
    await Club.create({
      clubId: i + 1,
      name: seeds[i].name,
      badgeScrapBlogId: 0,
      descriptionScrapBlogId: 0,
      created: new Date(now - (i + 1) * 86400000 * 3),
      lastActivity: new Date(now - i * 3600000),
      deleted: 0,
      clubType: seeds[i].type,
      category: seeds[i].category,
      ownerId: owner.actorId,
      members: members.map((acc, idx) => ({
        actorId: acc.actorId,
        name: acc.username,
        memberType: idx === 0 ? CLUB_MEMBER_OWNER : CLUB_MEMBER_FOLLOWER,
        memberSince: new Date(now - (i + idx + 1) * 86400000),
        lastActivity: new Date(now - idx * 1800000),
      })),
      content: [],
    });
  }
  return true;
}

async function getClubActor(actorId) {
  const id = Number(actorId) || 0;
  const createdClubs = await Club.countDocuments({ ownerId: id, deleted: 0 });
  const memberships = await Club.countDocuments({
    deleted: 0,
    members: { $elemMatch: { actorId: id, memberType: { $ne: CLUB_MEMBER_APPLICANT } } },
  });
  return { actorId: id, createdClubs, memberships };
}

async function getClubActorRel(actorId, clubId) {
  const id = Number(actorId) || 0;
  const doc = await Club.findOne({ clubId: Number(clubId) || 0 }).lean();
  if (!doc) return null;
  const member = (doc.members || []).find((m) => Number(m.actorId) === id);
  if (!member) return null;
  return {
    clubId: doc.clubId,
    actorId: member.actorId,
    memberType: Number(member.memberType) || CLUB_MEMBER_FOLLOWER,
    memberSince: member.memberSince || doc.created,
    lastActivity: member.lastActivity || doc.lastActivity,
  };
}

async function getClubById(clubId) {
  await seedClubsIfEmpty();
  return Club.findOne({ clubId: Number(clubId) || 0 }).lean();
}

async function getPagedClubs(actorId, filter, sort, category, searchString, pageIndex, pageSize) {
  await seedClubsIfEmpty();
  const id = Number(actorId) || 0;
  const f = Number(filter) || 0;
  const index = Math.max(0, Number(pageIndex) || 0);
  const size = Math.max(1, Math.min(50, Number(pageSize) || 10));
  const query = {};
  if (f === 1) {
    query['members.actorId'] = id;
  } else if (f === 2) {
    const friends = await listFriends(id);
    if (!friends.length) return { totalRecords: 0, pageindex: index, pagesize: size, items: [] };
    query['members.actorId'] = { $in: friends };
    query.deleted = 0;
  } else if (f === 3) {
    query.ownerId = id;
  } else {
    query.deleted = 0;
  }
  const cat = Number(category) || 0;
  if (cat > 0) query.category = cat;
  const term = String(searchString || '').trim();
  if (term) query.name = new RegExp(String(term).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  let docs = await Club.find(query).lean();
  if (f === 0 || f === 2) docs = docs.filter((d) => Number(d.deleted) === 0);
  const s = Number(sort) || 0;
  const time = (v) => {
    const t = v instanceof Date ? v.getTime() : Date.parse(v);
    return Number.isFinite(t) ? t : 0;
  };
  docs.sort((a, b) => {
    switch (s) {
      case 1: return String(a.name).localeCompare(String(b.name));
      case 2: return time(b.lastActivity) - time(a.lastActivity);
      case 3: return time(b.created) - time(a.created);
      default: {
        const diff = clubMemberCount(b) - clubMemberCount(a);
        return diff !== 0 ? diff : String(a.name).localeCompare(String(b.name));
      }
    }
  });
  const items = docs.slice(index * size, index * size + size);
  return { totalRecords: docs.length, pageindex: index, pagesize: size, items };
}

function sortClubMembers(members = []) {
  const rank = (t) => {
    switch (Number(t)) {
      case CLUB_MEMBER_OWNER: return 0;
      case CLUB_MEMBER_MODERATOR: return 1;
      case CLUB_MEMBER_FOLLOWER: return 2;
      default: return 3;
    }
  };
  return members.slice().sort((a, b) => {
    const diff = rank(a.memberType) - rank(b.memberType);
    return diff !== 0 ? diff : timeOf(a.memberSince) - timeOf(b.memberSince);
  });
}

function timeOf(v) {
  const t = v instanceof Date ? v.getTime() : Date.parse(v);
  return Number.isFinite(t) ? t : 0;
}

async function getPagedClubMembers(clubId, memberTypes, pageIndex, pageSize) {
  const doc = await Club.findOne({ clubId: Number(clubId) || 0 }).lean();
  const index = Math.max(0, Number(pageIndex) || 0);
  const size = Math.max(1, Math.min(50, Number(pageSize) || 10));
  if (!doc) return { totalRecords: 0, pageindex: index, pagesize: size, items: [] };
  const mask = Number(memberTypes);
  const members = (doc.members || []).filter((m) => !Number.isFinite(mask) || mask === 0
    || mask === CLUB_MEMBER_ALL || (Number(m.memberType) & mask) !== 0);
  const sorted = sortClubMembers(members);
  return {
    totalRecords: sorted.length,
    pageindex: index,
    pagesize: size,
    items: sorted.slice(index * size, index * size + size),
  };
}

async function getPagedClubContent(clubId, filter, pageIndex, pageSize) {
  const doc = await Club.findOne({ clubId: Number(clubId) || 0 }).lean();
  const index = Math.max(0, Number(pageIndex) || 0);
  const size = Math.max(1, Math.min(50, Number(pageSize) || 10));
  if (!doc) return { totalRecords: 0, pageindex: index, pagesize: size, items: [] };


  const byFilter = { 1: 8, 2: 1, 3: 7, 4: 3 };
  const entityType = byFilter[Number(filter) || 0];
  const content = (doc.content || []).filter((c) => Number(c.deleted) === 0
    && (!entityType || Number(c.entityType) === entityType));
  content.sort((a, b) => timeOf(b.added) - timeOf(a.added));
  return {
    totalRecords: content.length,
    pageindex: index,
    pagesize: size,
    items: content.slice(index * size, index * size + size),
  };
}

async function saveClub(actorId, club) {
  await seedClubsIfEmpty();
  const id = Number(actorId) || 0;
  const input = club && typeof club === 'object' ? club : {};
  const read = (a, b) => (input[a] !== undefined ? input[a] : input[b]);
  const clubId = Number(read('ClubId', 'clubId')) || 0;
  const name = String(read('Name', 'name') || '').trim().slice(0, 60) || 'Club';
  const now = new Date();
  const account = await Account.findOne({ actorId: id }).lean();
  if (!account) return -1;
  if (clubId > 0) {
    const doc = await Club.findOne({ clubId });
    if (!doc) return -1;
    const mine = (doc.members || []).find((m) => Number(m.actorId) === id);
    const allowed = doc.ownerId === id
      || (mine && [CLUB_MEMBER_OWNER, CLUB_MEMBER_MODERATOR].includes(Number(mine.memberType)))
      || Number(account.moderator) > 0;
    if (!allowed) return -1;
    doc.name = name;
    const type = read('ClubType', 'clubType');
    if (type !== undefined) doc.clubType = Number(type) || 0;
    const category = read('Category', 'category');
    if (category !== undefined) doc.category = Number(category) || 0;
    const deleted = read('Deleted', 'deleted');
    if (deleted !== undefined) doc.deleted = Number(deleted) || 0;
    const badge = Number(read('BadgeScrapBlogId', 'badgeScrapBlogId'));
    if (Number.isFinite(badge) && badge >= 0) doc.badgeScrapBlogId = badge;
    const description = Number(read('DescriptionScrapBlogId', 'descriptionScrapBlogId'));
    if (Number.isFinite(description) && description >= 0) doc.descriptionScrapBlogId = description;
    doc.lastActivity = now;
    await doc.save();
    return clubId;
  }
  const isVip = Number(account.vipTier) >= 0
    || (account.membershipTimeout && Number.isFinite(Date.parse(account.membershipTimeout))
      && Date.parse(account.membershipTimeout) > Date.now());
  const owned = await Club.countDocuments({ ownerId: id, deleted: 0 });


  if (!isVip || owned >= 1) return -1;
  const newId = await nextSeq('clubId', 1000);
  const type = Number(read('ClubType', 'clubType'));
  const category = Number(read('Category', 'category'));
  const badge = Number(read('BadgeScrapBlogId', 'badgeScrapBlogId'));
  const description = Number(read('DescriptionScrapBlogId', 'descriptionScrapBlogId'));
  await Club.create({
    clubId: newId,
    name,
    badgeScrapBlogId: Number.isFinite(badge) && badge > 0 ? badge : 0,
    descriptionScrapBlogId: Number.isFinite(description) && description > 0 ? description : 0,
    created: now,
    lastActivity: now,
    deleted: 0,
    clubType: Number.isFinite(type) ? type : 1,
    category: Number.isFinite(category) ? category : 0,
    ownerId: id,
    members: [{
      actorId: id,
      name: account.username || '',
      memberType: CLUB_MEMBER_OWNER,
      memberSince: now,
      lastActivity: now,
    }],
    content: [],
  });
  return newId;
}

async function requestJoinClub(actorId, clubId) {
  const id = Number(actorId) || 0;
  const doc = await Club.findOne({ clubId: Number(clubId) || 0 });
  if (!doc || Number(doc.deleted) !== 0) return -1;
  if ((doc.members || []).some((m) => Number(m.actorId) === id)) return 0;
  const account = await Account.findOne({ actorId: id }).lean();
  if (!account) return -1;
  const now = new Date();
  doc.members.push({
    actorId: id,
    name: account.username || '',
    memberType: Number(doc.clubType) === 0 ? CLUB_MEMBER_APPLICANT : CLUB_MEMBER_FOLLOWER,
    memberSince: now,
    lastActivity: now,
  });
  doc.lastActivity = now;
  await doc.save();
  return 0;
}

async function leaveClub(actorId, clubId) {
  const id = Number(actorId) || 0;
  const doc = await Club.findOne({ clubId: Number(clubId) || 0 });
  if (!doc) return -1;
  const mine = (doc.members || []).find((m) => Number(m.actorId) === id);
  if (!mine) return 0;
  if (Number(mine.memberType) === CLUB_MEMBER_OWNER) return -1;
  doc.members = doc.members.filter((m) => Number(m.actorId) !== id);
  doc.lastActivity = new Date();
  await doc.save();
  return 0;
}

async function approveClubMember(ownerId, actorId, clubId) {
  const doc = await Club.findOne({ clubId: Number(clubId) || 0 });
  if (!doc) return -1;
  const mine = (doc.members || []).find((m) => Number(m.actorId) === Number(ownerId));
  if (!mine || ![CLUB_MEMBER_OWNER, CLUB_MEMBER_MODERATOR].includes(Number(mine.memberType))) return -1;
  const target = (doc.members || []).find((m) => Number(m.actorId) === Number(actorId));
  if (!target) return -1;
  target.memberType = CLUB_MEMBER_FOLLOWER;
  doc.lastActivity = new Date();
  await doc.save();
  return 0;
}

async function kickClubMember(ownerId, actorId, clubId) {
  const doc = await Club.findOne({ clubId: Number(clubId) || 0 });
  if (!doc) return -1;
  const mine = (doc.members || []).find((m) => Number(m.actorId) === Number(ownerId));
  if (!mine || ![CLUB_MEMBER_OWNER, CLUB_MEMBER_MODERATOR].includes(Number(mine.memberType))) return -1;
  doc.members = doc.members.filter((m) => Number(m.actorId) !== Number(actorId)
    || Number(m.memberType) === CLUB_MEMBER_OWNER);
  doc.lastActivity = new Date();
  await doc.save();
  return 0;
}

async function createClubContent(actorId, clubId, entityType, entityId) {
  const id = Number(actorId) || 0;
  const doc = await Club.findOne({ clubId: Number(clubId) || 0 });
  if (!doc) return -1;
  const mine = (doc.members || []).find((m) => Number(m.actorId) === id);
  if (!mine || Number(mine.memberType) === CLUB_MEMBER_APPLICANT) return -1;
  const type = Number(entityType) || 0;
  const eid = Number(entityId) || 0;
  if ((doc.content || []).some((c) => Number(c.deleted) === 0
    && Number(c.entityType) === type && Number(c.entityId) === eid)) return 0;
  const account = await Account.findOne({ actorId: id }).lean();
  const entry = {
    relId: await nextSeq('clubEntityRel', 1000),
    entityType: type,
    entityId: eid,
    added: new Date(),
    deleted: 0,
    addedById: id,
    addedByName: account ? account.username : '',
  };
  if (type === 1) {
    const look = await Look.findOne({ lookId: eid }).lean();
    if (look) {
      entry.name = look.headline || `Look ${eid}`;
      entry.likes = Number(look.likes) || 0;
      entry.sells = Number(look.sells) || 0;
      entry.creatorId = Number(look.creatorId) || 0;
      entry.creatorName = look.creatorName || '';
      entry.ofActorId = Number(look.actorId) || 0;
    } else {
      entry.name = `Look ${eid}`;
    }
  } else if (type === 3) {
    entry.name = `Movie ${eid}`;
  } else if (type === 7) {
    entry.name = `Artbook ${eid}`;
  } else if (type === 8) {
    entry.name = `YouTube video ${eid}`;
    entry.externalId = String(eid);
    entry.externalVideoId = eid;
  } else {
    entry.name = `Item ${eid}`;
  }
  doc.content.push(entry);
  doc.lastActivity = new Date();
  await doc.save();
  return 0;
}

async function removeClubContent(actorId, clubId, relId) {
  const id = Number(actorId) || 0;
  const doc = await Club.findOne({ clubId: Number(clubId) || 0 });
  if (!doc) return -1;
  const mine = (doc.members || []).find((m) => Number(m.actorId) === id);
  if (!mine || Number(mine.memberType) === CLUB_MEMBER_APPLICANT) return -1;
  const entry = (doc.content || []).find((c) => Number(c.relId) === Number(relId));
  if (!entry) return -1;
  entry.deleted = 1;
  doc.lastActivity = new Date();
  await doc.save();
  return 0;
}



async function resetClub(clubId, type) {
  const doc = await Club.findOne({ clubId: Number(clubId) || 0 });
  if (!doc) return -1;
  if (Number(type) === 1) doc.badgeScrapBlogId = 0;
  else doc.descriptionScrapBlogId = 0;
  doc.lastActivity = new Date();
  await doc.save();
  return 0;
}

async function getClubBadgeScrapBlogId(clubId) {
  const doc = await Club.findOne({ clubId: Number(clubId) || 0 }).lean();
  return doc ? Number(doc.badgeScrapBlogId) || 0 : 0;
}






const COMPETITION_ENTITY = { LOOK: 1, ROOM: 2, MOVIE: 3, SCRAPBLOG: 7 };

const movieCompetitionSchema = new mongoose.Schema({
  movieCompetitionId: { type: Number, unique: true, required: true },
  name: { type: String, default: '' },
  description: { type: String, default: '' },
  requiredText: { type: String, default: '' },
  startTime: { type: Date, default: () => new Date() },
  endTime: { type: Date, default: () => new Date() },
  status: { type: Number, default: 0 },
  entityType: { type: Number, default: 3 },
  newsId: { type: Number, default: 0 },
  sourceId: { type: Number, default: -1 },
  prize1: { type: Number, default: 0 },
  prize2: { type: Number, default: 0 },
  prize3: { type: Number, default: 0 },
  prize1Vip: { type: Number, default: 0 },
  prize2Vip: { type: Number, default: 0 },
  prize3Vip: { type: Number, default: 0 },
  prize1Diamonds: { type: Number, default: 0 },
  prize2Diamonds: { type: Number, default: 0 },
  prize3Diamonds: { type: Number, default: 0 },
  movie1Id: { type: Number, default: 0 },
  movie2Id: { type: Number, default: 0 },
  movie3Id: { type: Number, default: 0 },
}, { collection: 'movie_competitions' });

const competitionEntrySchema = new mongoose.Schema({
  competitionId: { type: Number, required: true },
  entityType: { type: Number, default: 3 },
  entityId: { type: Number, required: true },
  actorId: { type: Number, default: 0 },
  name: { type: String, default: '' },
  created: { type: Date, default: Date.now },
  deleted: { type: Number, default: 0 },
}, { collection: 'competition_entries' });
competitionEntrySchema.index({ competitionId: 1, actorId: 1 });
competitionEntrySchema.index({ competitionId: 1, entityType: 1 });

const competitionVoteSchema = new mongoose.Schema({
  competitionId: { type: Number, required: true },
  entityId: { type: Number, default: 0 },
  actorId: { type: Number, required: true },
  created: { type: Date, default: Date.now },
}, { collection: 'competition_votes' });
competitionVoteSchema.index({ competitionId: 1, actorId: 1 }, { unique: true });

const dailyVoteSchema = new mongoose.Schema({
  actorId: { type: Number, required: true },
  contentType: { type: Number, default: 1 },
  themeId: { type: Number, default: 0 },
  idA: { type: Number, default: 0 },
  idB: { type: Number, default: 0 },
  votedForId: { type: Number, default: 0 },
  dayKey: { type: String, default: '' },
  created: { type: Date, default: Date.now },
}, { collection: 'daily_competition_votes' });
dailyVoteSchema.index({ actorId: 1, dayKey: 1 });

const dailySubmissionSchema = new mongoose.Schema({
  actorId: { type: Number, required: true },
  contentType: { type: Number, default: 1 },
  contentId: { type: Number, default: 0 },
  dayKey: { type: String, default: '' },
  created: { type: Date, default: Date.now },
}, { collection: 'daily_competition_submissions' });

const dailyStateSchema = new mongoose.Schema({
  actorId: { type: Number, unique: true, required: true },
  submissionResets: { type: Number, default: 0 },
  dayKey: { type: String, default: '' },
}, { collection: 'daily_competition_states' });

const MovieCompetition = mongoose.models.MovieCompetition
  || mongoose.model('MovieCompetition', movieCompetitionSchema);
const CompetitionEntry = mongoose.models.CompetitionEntry
  || mongoose.model('CompetitionEntry', competitionEntrySchema);
const CompetitionVote = mongoose.models.CompetitionVote
  || mongoose.model('CompetitionVote', competitionVoteSchema);
const DailyVote = mongoose.models.DailyVote || mongoose.model('DailyVote', dailyVoteSchema);
const DailySubmission = mongoose.models.DailySubmission
  || mongoose.model('DailySubmission', dailySubmissionSchema);
const DailyState = mongoose.models.DailyState || mongoose.model('DailyState', dailyStateSchema);

const DAY_MS = 24 * 60 * 60 * 1000;

function dayKeyOf(date) {
  return new Date(date || Date.now()).toISOString().slice(0, 10);
}




async function seedCompetitionsIfEmpty() {
  if ((await MovieCompetition.estimatedDocumentCount()) > 0) return false;
  const now = Date.now();
  const seed = (id, name, entityType, description, requiredText, ended) => ({
    movieCompetitionId: id,
    name,
    description,
    requiredText,
    startTime: new Date(now - (ended ? 12 : 2) * DAY_MS),
    endTime: new Date(now + (ended ? -5 : 5) * DAY_MS),
    status: ended ? 1 : 0,
    entityType,
    newsId: 0,
    sourceId: -1,
    prize1: 500,
    prize2: 300,
    prize3: 100,
    prize1Vip: 1000,
    prize2Vip: 600,
    prize3Vip: 200,
    prize1Diamonds: 20,
    prize2Diamonds: 10,
    prize3Diamonds: 5,
  });
  await MovieCompetition.insertMany([
    seed(1, 'Movie of the Week', COMPETITION_ENTITY.MOVIE,
      'Show off your best movie! The most watched and highest rated entry wins.',
      'Include "Movie of the Week" in your movie title.'),
    seed(2, 'Look of the Week', COMPETITION_ENTITY.LOOK,
      'Dress up and submit your favourite look. Most liked look wins.',
      ''),
    seed(3, 'Artbook Challenge', COMPETITION_ENTITY.SCRAPBLOG,
      'Create an artbook page on this week\'s theme and enter it here.',
      ''),
    seed(4, 'Room Decor Battle', COMPETITION_ENTITY.ROOM,
      'Decorate your room and enter it in this week\'s battle.',
      ''),
  ]);
  return true;
}

async function listMovieCompetitions(sourceId, entityType, pageIndex, pageSize) {
  await seedCompetitionsIfEmpty();
  const size = Math.max(1, Math.min(10, Number(pageSize) || 1));
  const page = Math.max(0, Number(pageIndex) || 0);
  const q = {};
  const et = Number(entityType);
  if (Number.isFinite(et) && et > 0) q.entityType = et;
  const startId = Number(sourceId);

  if (Number.isFinite(startId) && startId > 0) q.movieCompetitionId = { $lte: startId };
  const total = await MovieCompetition.countDocuments(q);
  const items = await MovieCompetition.find(q)
    .sort({ movieCompetitionId: -1 })
    .skip(page * size)
    .limit(size)
    .lean();
  return { totalRecords: total, pageindex: page, pagesize: size, items };
}

async function getMovieCompetition(movieCompetitionId) {
  await seedCompetitionsIfEmpty();
  const id = Number(movieCompetitionId) || 0;
  return MovieCompetition.findOne({ movieCompetitionId: id }).lean();
}

async function listMovieCompetitionsByNewsId(newsId) {
  const id = Number(newsId) || 0;
  if (!id) return [];
  return MovieCompetition.find({ newsId: id }).sort({ movieCompetitionId: 1 }).lean();
}

async function saveMovieCompetition(input, awardPrizes) {
  const src = input || {};
  const num = (key, fallback) => {
    const n = Number(src[key]);
    return Number.isFinite(n) ? n : fallback;
  };
  const date = (key, fallback) => {
    const lower = key.charAt(0).toLowerCase() + key.slice(1);
    const raw = src[key] ?? src[lower];
    const d = raw instanceof Date ? raw : new Date(raw);
    return Number.isFinite(d.getTime()) ? d : new Date(fallback);
  };
  const fields = {
    name: String(src.Name ?? src.name ?? '').slice(0, 200),
    description: String(src.Description ?? src.description ?? ''),
    requiredText: String(src.RequiredText ?? src.requiredText ?? ''),
    startTime: date('StartTime', Date.now() - DAY_MS),
    endTime: date('EndTime', Date.now() + 7 * DAY_MS),
    status: num('Status', 0),
    entityType: num('EntityType', COMPETITION_ENTITY.MOVIE),
    newsId: num('NewsId', 0),
    sourceId: num('SourceId', -1),
    prize1: num('Prize1', 0),
    prize2: num('Prize2', 0),
    prize3: num('Prize3', 0),
    prize1Vip: num('Prize1VIP', 0),
    prize2Vip: num('Prize2VIP', 0),
    prize3Vip: num('Prize3VIP', 0),
    prize1Diamonds: num('Prize1Diamonds', 0),
    prize2Diamonds: num('Prize2Diamonds', 0),
    prize3Diamonds: num('Prize3Diamonds', 0),
  };
  let id = Number(src.MovieCompetitionId ?? src.movieCompetitionId) || 0;
  if (id > 0 && (await MovieCompetition.exists({ movieCompetitionId: id }))) {
    await MovieCompetition.updateOne({ movieCompetitionId: id }, { $set: fields });
  } else {
    id = await nextSeq('movieCompetitionId', 10);
    await MovieCompetition.create({ movieCompetitionId: id, ...fields });
  }
  if (awardPrizes) {



  }
  return MovieCompetition.findOne({ movieCompetitionId: id }).lean();
}

async function linkCompetitionToTheme(newsId, themeId) {
  const id = Number(newsId) || 0;
  if (!id) return false;
  await MovieCompetition.updateMany({ newsId: id }, { $set: { sourceId: Number(themeId) || 0 } });
  return true;
}

async function listCompetitionEntries(competitionId, entityType, pageIndex, pageSize) {
  const size = Math.max(1, Math.min(50, Number(pageSize) || 10));
  const page = Math.max(0, Number(pageIndex) || 0);
  const q = { competitionId: Number(competitionId) || 0, deleted: 0 };
  const et = Number(entityType);
  if (Number.isFinite(et) && et > 0) q.entityType = et;
  const total = await CompetitionEntry.countDocuments(q);
  const rows = await CompetitionEntry.find(q).sort({ created: -1 }).skip(page * size).limit(size).lean();
  if (!rows.length) return { totalRecords: total, pageindex: page, pagesize: size, items: [] };
  const type = Number(entityType) || (rows[0] && rows[0].entityType) || COMPETITION_ENTITY.MOVIE;
  const items = [];
  if (type === COMPETITION_ENTITY.LOOK) {
    const looks = await Look.find({ lookId: { $in: rows.map((r) => Number(r.entityId)) } }).lean();
    const byId = new Map(looks.map((l) => [Number(l.lookId), l]));
    for (const row of rows) {
      const look = byId.get(Number(row.entityId));
      if (!look) continue;
      items.push({
        LookId: Number(look.lookId),
        ActorId: Number(look.actorId),
        actorName: String(look.creatorName || row.name || ''),
        CreatorId: Number(look.creatorId || look.actorId),
        creatorName: String(look.creatorName || ''),
        Created: look.created ? new Date(look.created) : new Date(row.created),
        Headline: String(look.headline || ''),
        Likes: Number(look.likes) || 0,
        Sells: Number(look.sells) || 0,
        LastEditedOn: look.lastEdited ? new Date(look.lastEdited) : new Date(row.created),
      });
    }
    return { totalRecords: total, pageindex: page, pagesize: size, items };
  }
  for (const row of rows) {
    items.push({
      entryId: Number(row.entityId),
      actorId: Number(row.actorId),
      name: String(row.name || ''),
      created: row.created,
      entityType: Number(row.entityType) || type,
    });
  }
  return { totalRecords: total, pageindex: page, pagesize: size, items };
}

async function getCompetitionEntry(competitionId, actorId, entityType) {
  const q = {
    competitionId: Number(competitionId) || 0,
    actorId: Number(actorId) || 0,
    deleted: 0,
  };
  const et = Number(entityType);
  if (Number.isFinite(et) && et > 0) q.entityType = et;
  return CompetitionEntry.findOne(q).lean();
}



async function submitCompetitionEntry(competitionId, entityId, actorId) {
  const cid = Number(competitionId) || 0;
  const eid = Number(entityId) || 0;
  const aid = Number(actorId) || 0;
  if (!cid || !eid || !aid) return 0;
  const comp = await getMovieCompetition(cid);
  if (!comp) return 0;
  const now = new Date();
  const existing = await CompetitionEntry.findOne({
    competitionId: cid, actorId: aid, entityType: Number(comp.entityType) || 0, deleted: 0,
  }).lean();
  const acc = await Account.findOne({ actorId: aid }).lean();
  if (existing) {
    await CompetitionEntry.updateOne({ _id: existing._id }, { $set: { entityId: eid, created: now } });
  } else {
    await CompetitionEntry.create({
      competitionId: cid,
      entityType: Number(comp.entityType) || 0,
      entityId: eid,
      actorId: aid,
      name: acc ? acc.username : '',
      created: now,
    });
  }
  const fame = 5;
  await Account.updateOne({ actorId: aid }, { $inc: { fame } });
  return fame;
}

async function hasActorVotedInCompetition(competitionId, actorId) {
  const doc = await CompetitionVote.findOne({
    competitionId: Number(competitionId) || 0,
    actorId: Number(actorId) || 0,
  }).lean();
  return !!doc;
}

async function voteInCompetition(competitionId, entityId, actorId) {
  const cid = Number(competitionId) || 0;
  const aid = Number(actorId) || 0;
  if (!cid || !aid) return false;
  await CompetitionVote.updateOne(
    { competitionId: cid, actorId: aid },
    { $setOnInsert: { entityId: Number(entityId) || 0, created: new Date() } },
    { upsert: true },
  );
  return true;
}


const DAILY_THEMES = ['Movie Stars', 'Glamour', 'Pop Idol', 'Street Style', 'Fairytale'];

function dailyThemeFor(date) {
  const d = new Date(date || Date.now());
  const start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const day = Math.floor(start / DAY_MS);
  const id = (day % DAILY_THEMES.length) + 1;
  const secsLeft = Math.max(0, Math.floor((start + DAY_MS - Date.now()) / 1000));
  return { id, name: DAILY_THEMES[id - 1], secsLeft };
}

async function getDailyVoteState(actorId) {
  const aid = Number(actorId) || 0;
  const key = dayKeyOf();
  const progress = await DailyVote.countDocuments({ actorId: aid, dayKey: key });
  const state = await DailyState.findOne({ actorId: aid }).lean();
  let resets = state ? Number(state.submissionResets) || 0 : 0;
  if (state && state.dayKey !== key) {
    resets = 0;
    await DailyState.updateOne({ actorId: aid }, { $set: { submissionResets: 0, dayKey: key } });
  }
  return { progress, submissionResets: resets };
}

async function dailyCanSubmit(actorId, contentType) {
  const aid = Number(actorId) || 0;
  const key = dayKeyOf();
  const q = { actorId: aid, dayKey: key };
  const type = Number(contentType);
  if (Number.isFinite(type) && type > 0) q.contentType = type;
  return (await DailySubmission.countDocuments(q)) === 0;
}

async function dailyAddToComp(actorId, contentType, contentId) {
  const aid = Number(actorId) || 0;
  const cid = Number(contentId) || 0;
  if (!aid) return 0;
  await DailySubmission.updateOne(
    { actorId: aid, dayKey: dayKeyOf(), contentType: Number(contentType) || 0 },
    { $set: { contentId: cid, created: new Date() } },
    { upsert: true },
  );
  const fame = 5;
  await Account.updateOne({ actorId: aid }, { $inc: { fame } });
  return fame;
}




async function getDailyRandomItem(actorId) {
  const aid = Number(actorId) || 0;
  const theme = dailyThemeFor();
  const looks = await Look.find({ actorId: { $ne: aid } }).sort({ likes: -1 }).limit(20).lean();
  if (looks.length < 2) return { data: false, theme };
  const offset = Math.floor(Math.random() * (looks.length - 1));
  const a = looks[offset];
  const b = looks[(offset + 1) % looks.length];
  return {
    data: true,
    themeId: theme.id,
    themeName: theme.name,
    contentType: 1,
    idA: Number(a.lookId),
    idB: Number(b.lookId),
    actorIdA: Number(a.actorId),
    actorIdB: Number(b.actorId),
    scoreA: Number(a.likes) || 0,
    scoreB: Number(b.likes) || 0,
    nameA: String(a.headline || ''),
    nameB: String(b.headline || ''),
  };
}

async function dailyVote(actorId, contentType, themeId, idA, idB) {
  const aid = Number(actorId) || 0;
  if (!aid) return { scoreA: 0, scoreB: 0 };
  const a = Number(idA) || 0;
  const b = Number(idB) || 0;
  await DailyVote.create({
    actorId: aid,
    contentType: Number(contentType) || 0,
    themeId: Number(themeId) || 0,
    idA: a,
    idB: b,
    votedForId: a,
    dayKey: dayKeyOf(),
  });
  if (a) await Look.updateOne({ lookId: a }, { $inc: { likes: 1 } });
  const la = a ? await Look.findOne({ lookId: a }).lean() : null;
  const lb = b ? await Look.findOne({ lookId: b }).lean() : null;
  return {
    scoreA: la ? Number(la.likes) || 0 : 0,
    scoreB: lb ? Number(lb.likes) || 0 : 0,
  };
}

async function dailyIncrementSubmissionResets(actorId) {
  const aid = Number(actorId) || 0;
  if (!aid) return 0;
  const key = dayKeyOf();
  const state = await DailyState.findOne({ actorId: aid }).lean();
  const resets = state && state.dayKey === key ? Number(state.submissionResets) || 0 : 0;
  const next = resets + 1;
  await DailyState.updateOne(
    { actorId: aid },
    { $set: { submissionResets: next, dayKey: key } },
    { upsert: true },
  );
  return next;
}






const DESIGN_STATUS = { DESIGNED: 0, PRODUCED: 1, CANCELED: 2, SELLING: 3, SOLD_OUT: 4 };


const DESIGN_TEMPLATE_OWNER = 1755;
const DESIGN_MAX_FOR_SALE = 3;

const designSchema = new mongoose.Schema({
  designId: { type: Number, unique: true, required: true },
  actorId: { type: Number, index: true, default: 0 },
  actorName: { type: String, default: '' },
  ownerId: { type: Number, index: true, default: 0 },
  ownerName: { type: String, default: '' },
  actorClothesRelId: { type: Number, default: 0 },
  clothesId: { type: Number, default: 0 },
  created: { type: Date, default: Date.now },
  name: { type: String, default: '' },
  data: { type: Buffer, default: null },
  hash: { type: String, default: '' },
  likes: { type: Number, default: 0 },
  deleted: { type: Number, default: 0 },
  status: { type: Number, default: 0 },
  fameEarned: { type: Number, default: 0 },
  price: { type: Number, default: 0 },
  vip: { type: Number, default: 0 },
  diamondsPrice: { type: Number, default: 0 },
  amountForSale: { type: Number, default: 0 },
  dateForSale: { type: Date, default: null },
  originalActorClothesRelId: { type: Number, default: 0 },
  skinId: { type: Number, default: 1 },
  clothesCategoryId: { type: Number, default: 0 },
  templateId: { type: Number, default: 0 },
  templateColors: { type: String, default: '' },
  snapshot: { type: Buffer, default: null },
}, { collection: 'designs' });
designSchema.index({ skinId: 1, likes: -1 });
designSchema.index({ skinId: 1, created: -1 });

const Design = mongoose.models.Design || mongoose.model('Design', designSchema);

function designBuffer(bytes) {
  if (Buffer.isBuffer(bytes)) return bytes;
  if (Array.isArray(bytes)) return Buffer.from(bytes.map((n) => Number(n) & 0xff));
  if (bytes && typeof bytes === 'object' && Array.isArray(bytes.data)) {
    return Buffer.from(bytes.data.map((n) => Number(n) & 0xff));
  }
  return null;
}

async function seedDesignsIfEmpty() {
  if ((await Design.estimatedDocumentCount()) > 0) return false;
  const female = await Account.findOne({ actorId: 586684 }).lean();
  const male = await Account.findOne({ actorId: 288826 }).lean();
  const now = Date.now();

  const seeds = [
    ['Sparkle Party Dress', 586684, female, 1, 6, 48, 3, 120],
    ['Warm Winter Coat', 586684, female, 1, 1, 27, 6, 0],
    ['Rainbow Skirt', 586684, female, 1, 2, 19, 9, 0],
    ['Glitter Top', 586684, female, 1, 1, 12, 12, 0],
    ['Urban Hoodie', 288826, male, 2, 1, 35, 4, 100],
    ['Baggy Jeans', 288826, male, 2, 2, 22, 7, 0],
    ['Rock Star Jacket', 288826, male, 2, 1, 15, 10, 0],
    ['Space Suit', 288826, male, 2, 6, 9, 14, 0],
  ];
  const rows = seeds.map(([name, actorId, acc, skinId, categoryId, likes, daysAgo, price]) => {
    const forSale = price > 0;
    return {
      designId: 900000 + likes,
      actorId,
      actorName: acc ? acc.username : '',
      ownerId: actorId,
      ownerName: acc ? acc.username : '',
      created: new Date(now - daysAgo * DAY_MS),
      name,
      likes,
      status: forSale ? DESIGN_STATUS.SELLING : DESIGN_STATUS.PRODUCED,
      price,
      vip: 0,
      diamondsPrice: 0,
      amountForSale: forSale ? 5 : 0,
      dateForSale: forSale ? new Date(now - 2 * DAY_MS) : null,
      skinId,
      clothesCategoryId: categoryId,
    };
  });
  await Design.insertMany(rows);


  await Counter.updateOne({ name: 'designId' }, { $max: { seq: 900100 } }, { upsert: true });
  return true;
}

async function pagedDesigns(filter, sort, pageIndex, pageSize) {
  const size = Math.max(1, Math.min(50, Number(pageSize) || 7));
  const page = Math.max(0, Number(pageIndex) || 0);
  const totalRecords = await Design.countDocuments(filter);
  const items = await Design.find(filter).sort(sort).skip(page * size).limit(size).lean();
  return { totalRecords, pageindex: page, pagesize: size, items };
}

async function listDesigns(opts = {}) {
  await seedDesignsIfEmpty();
  const filter = { deleted: 0 };
  const skinId = Number(opts.skinId) || 0;
  if (skinId === 1 || skinId === 2) filter.skinId = skinId;
  if (Number(opts.actorId)) filter.actorId = Number(opts.actorId);
  if (Array.isArray(opts.actorIds)) filter.actorId = { $in: opts.actorIds };
  if (Number(opts.categoryId)) filter.clothesCategoryId = Number(opts.categoryId);
  if (opts.forSale) {
    filter.amountForSale = { $gt: 0 };
    filter.status = DESIGN_STATUS.SELLING;
  }
  const term = String(opts.search || '').trim();
  if (term) {
    const rx = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter[opts.searchField === 'actorName' ? 'actorName' : 'name'] = rx;
  }
  const sort = opts.sort === 'top'
    ? { likes: -1, designId: -1 }
    : { created: -1, designId: -1 };
  return pagedDesigns(filter, sort, opts.pageIndex, opts.pageSize);
}

async function getDesign(designId) {
  const id = Number(designId) || 0;
  if (!id) return null;
  return Design.findOne({ designId: id, deleted: 0 }).lean();
}




async function nextDesignId() {
  for (let i = 0; i < 50; i += 1) {
    const id = await nextSeq('designId', 900000);
    if (!(await Design.exists({ designId: id }))) return id;
  }
  const top = await Design.findOne({}).sort({ designId: -1 }).select('designId').lean();
  return Math.max(900000, Number(top && top.designId) || 0) + 1;
}

async function saveDesignRecord(actorId, input = {}) {
  const aid = Number(actorId) || 0;
  if (!aid) return null;
  const acc = await Account.findOne({ actorId: aid }).lean();
  const name = (String(input.name || '').trim() || 'My Design').slice(0, 60);
  const bytes = designBuffer(input.data);
  const existingId = Number(input.designId) || 0;
  if (existingId) {
    const doc = await Design.findOne({ designId: existingId });
    if (!doc || Number(doc.actorId) !== aid) return null;
    doc.name = name;
    if (bytes && bytes.length) doc.data = bytes;
    if (Number(input.templateId)) doc.templateId = Number(input.templateId);
    if (input.templateColors != null) doc.templateColors = String(input.templateColors);
    await doc.save();
    return doc.toObject();
  }
  const designId = await nextDesignId();
  const doc = await Design.create({
    designId,
    actorId: aid,
    actorName: acc ? acc.username : '',
    ownerId: DESIGN_TEMPLATE_OWNER,
    ownerName: 'MovieStarPlanet',
    created: new Date(),
    name,
    data: bytes,
    hash: crypto.randomBytes(16).toString('hex'),
    status: DESIGN_STATUS.DESIGNED,
    skinId: acc && acc.gender === 'male' ? 2 : 1,
    templateId: Number(input.templateId) || 0,
    templateColors: String(input.templateColors || ''),
  });
  return doc.toObject();
}

async function produceDesignRecord(actorId, designId) {
  const aid = Number(actorId) || 0;
  const doc = await Design.findOne({ designId: Number(designId) || 0 });
  if (!doc || Number(doc.actorId) !== aid || Number(doc.ownerId) !== DESIGN_TEMPLATE_OWNER) return false;
  const acc = await Account.findOne({ actorId: aid }).lean();
  doc.ownerId = aid;
  doc.ownerName = acc ? acc.username : '';
  doc.status = DESIGN_STATUS.PRODUCED;
  await doc.save();
  return true;
}

async function deleteDesignRecord(actorId, designId, moderator = false) {
  const aid = Number(actorId) || 0;
  const doc = await Design.findOne({ designId: Number(designId) || 0 });
  if (!doc) return false;
  if (!moderator && Number(doc.actorId) !== aid && Number(doc.ownerId) !== aid) return false;
  doc.deleted = 1;
  doc.amountForSale = 0;
  doc.dateForSale = null;
  doc.status = DESIGN_STATUS.CANCELED;
  await doc.save();
  return true;
}

async function renameDesignRecord(actorId, designId, name) {
  const aid = Number(actorId) || 0;
  const doc = await Design.findOne({ designId: Number(designId) || 0, deleted: 0 });
  if (!doc || (Number(doc.actorId) !== aid && Number(doc.ownerId) !== aid)) return -1;
  doc.name = (String(name || '').trim() || doc.name).slice(0, 60);
  await doc.save();
  return 0;
}

async function autoRenameDesignRecord(designId) {
  const doc = await Design.findOne({ designId: Number(designId) || 0, deleted: 0 });
  if (!doc) return -1;
  doc.name = (doc.name || `Design ${doc.designId}`).slice(0, 60);
  await doc.save();
  return 0;
}

async function sellDesignRecord(actorId, designId, amount) {
  const aid = Number(actorId) || 0;
  const count = Number(amount) || 0;
  const doc = await Design.findOne({ designId: Number(designId) || 0, deleted: 0 });
  if (!doc || Number(doc.ownerId) !== aid) return -1;
  if (![5, 20, 50].includes(count)) return -1;
  const acc = await Account.findOne({ actorId: aid }).lean();
  const memberUntil = acc && acc.membershipTimeout ? Date.parse(acc.membershipTimeout) : 0;
  const isVip = (acc && Number(acc.vipTier) >= 0) || (Number.isFinite(memberUntil) && memberUntil > Date.now());
  if (count === 50 && !isVip) return -2;
  const selling = await Design.countDocuments({
    ownerId: aid, deleted: 0, amountForSale: { $gt: 0 }, designId: { $ne: doc.designId },
  });
  if (selling >= DESIGN_MAX_FOR_SALE) return -10;
  doc.amountForSale = count;
  doc.status = DESIGN_STATUS.SELLING;
  doc.dateForSale = new Date();
  await doc.save();
  return 0;
}

async function cancelDesignSaleRecord(actorId, designId) {
  const aid = Number(actorId) || 0;
  const doc = await Design.findOne({ designId: Number(designId) || 0 });
  if (!doc || Number(doc.ownerId) !== aid) return -1;
  doc.amountForSale = 0;
  doc.dateForSale = null;
  if (Number(doc.status) === DESIGN_STATUS.SELLING) doc.status = DESIGN_STATUS.PRODUCED;
  await doc.save();
  return 0;
}

async function numberOfDesignsForSale(actorId) {
  return Design.countDocuments({ ownerId: Number(actorId) || 0, deleted: 0, amountForSale: { $gt: 0 } });
}




async function buyDesignCopyRecord(actorId, designId, clothesId) {
  const aid = Number(actorId) || 0;
  const src = await Design.findOne({ designId: Number(designId) || 0, deleted: 0 }).lean();
  if (!aid || !src || Number(src.status) !== DESIGN_STATUS.SELLING || Number(src.amountForSale) <= 0) {
    return { code: -1, data: null };
  }
  const buyer = await Account.findOne({ actorId: aid }).lean();
  if (!buyer) return { code: -1, data: null };
  const scPrice = Math.floor((Number(src.price) || 0) * 0.8);
  const diaPrice = Math.ceil((Number(src.diamondsPrice) || 0) * 0.5);
  if (scPrice > (Number(buyer.money) || 0)) return { code: -3, data: null };
  if (diaPrice > (Number(buyer.diamonds) || 0)) return { code: -4, data: null };
  if (scPrice) await Account.updateOne({ actorId: aid }, { $inc: { money: -scPrice } });
  if (diaPrice) await Account.updateOne({ actorId: aid }, { $inc: { diamonds: -diaPrice } });
  const left = Number(src.amountForSale) - 1;
  await Design.updateOne(
    { designId: src.designId },
    { $set: { amountForSale: left, status: left > 0 ? DESIGN_STATUS.SELLING : DESIGN_STATUS.SOLD_OUT } },
  );
  const relId = Number(clothesId) || Number(src.clothesId) || 0;
  const copyId = await nextDesignId();
  await Design.create({
    designId: copyId,
    actorId: src.actorId,
    actorName: src.actorName,
    ownerId: aid,
    ownerName: buyer.username,
    actorClothesRelId: relId,
    clothesId: relId,
    created: new Date(),
    name: src.name,
    data: src.data || null,
    status: DESIGN_STATUS.PRODUCED,
    skinId: src.skinId,
    clothesCategoryId: src.clothesCategoryId,
    templateId: src.templateId,
    templateColors: src.templateColors,
    originalActorClothesRelId: Number(src.actorClothesRelId) || 0,
  });
  if (Number(src.actorId)) await addFame(Number(src.actorId), 5);
  return { code: 0, data: { designId: copyId, clothesId: relId, scPrice, diaPrice } };
}

async function saveDesignSnapshot(designId, bytes) {
  const buf = designBuffer(bytes);
  if (!buf || buf.length < 100) return false;
  if (!await storeRoomFor(buf.length, 'design thumbnail')) return false;
  await Design.updateOne({ designId: Number(designId) || 0 }, { $set: { snapshot: buf } });
  return true;
}

async function getDesignSnapshot(designId) {
  const doc = await Design.findOne({ designId: Number(designId) || 0 }).select('snapshot').lean();
  return storedBytes(doc && doc.snapshot);
}










const MOVIE_STATE = { DELETED: -1, PRIVATE: 0, PUBLIC: 100, SUBMITTED: 300 };
const MOVIE_AUTOSAVE_NAME = 'Autosaved';
const MOVIE_EMPTY_DATA = Buffer.concat([
  Buffer.from([0x0a, 0x07, 0x43]),
  Buffer.from('flex.messaging.io.ArrayCollection', 'utf8'),
  Buffer.from([0x09, 0x01, 0x01]),
]);
const MOVIE_EMPTY_ACTOR_CLOTHES = (() => {


  const key = (s) => Buffer.concat([Buffer.from([(s.length << 1) | 1]), Buffer.from(s, 'utf8')]);
  return Buffer.concat([



    Buffer.from([0x0a, 0x0b, 0x01]),
    key('ClothesData'), Buffer.from([0x09, 0x01, 0x01]),
    key('MovieActorRels'), MOVIE_EMPTY_DATA,
    Buffer.from([0x01]),
  ]);
})();

const movieSchema = new mongoose.Schema({
  movieId: { type: Number, unique: true, required: true },
  actorId: { type: Number, index: true, default: 0 },
  actorName: { type: String, default: '' },
  name: { type: String, default: '' },
  guid: { type: String, index: true, default: '' },
  state: { type: Number, default: 0 },
  watchedTotalCount: { type: Number, default: 0 },
  watchedActorCount: { type: Number, default: 0 },
  ratedCount: { type: Number, default: 0 },
  ratedTotalScore: { type: Number, default: 0 },
  starCoinsEarned: { type: Number, default: 0 },
  created: { type: Date, default: Date.now },
  publishedDate: { type: Date, default: null },
  complexity: { type: Number, default: 0 },
  competitionDate: { type: Date, default: null },
  movieData: { type: Buffer, default: null },
  actorClothesData: { type: Buffer, default: null },
  movieActorIds: { type: [Number], default: [] },
  snapshot: { type: Buffer, default: null },
  snapshotBig: { type: Buffer, default: null },
  updatedAt: { type: Date, default: Date.now },
}, { collection: 'movies' });
movieSchema.index({ state: 1, watchedTotalCount: -1 });
movieSchema.index({ actorId: 1, created: -1 });

const movieRatingSchema = new mongoose.Schema({
  ratingId: { type: Number, unique: true, required: true },
  movieId: { type: Number, index: true, default: 0 },
  actorId: { type: Number, index: true, default: 0 },
  score: { type: Number, default: 0 },
  comment: { type: String, default: '' },
  rateDate: { type: Date, default: Date.now },
  deleted: { type: Number, default: 0 },
}, { collection: 'movie_ratings' });
movieRatingSchema.index({ movieId: 1, actorId: 1 }, { unique: true });

const movieWatchSchema = new mongoose.Schema({
  movieId: { type: Number, index: true, default: 0 },
  actorId: { type: Number, index: true, default: 0 },
  watchedAt: { type: Date, default: Date.now },
}, { collection: 'movie_watches' });
movieWatchSchema.index({ movieId: 1, actorId: 1 }, { unique: true });

const Movie = mongoose.models.Movie || mongoose.model('Movie', movieSchema);
const MovieRating = mongoose.models.MovieRating || mongoose.model('MovieRating', movieRatingSchema);
const MovieWatch = mongoose.models.MovieWatch || mongoose.model('MovieWatch', movieWatchSchema);





function storedBytes(bytes) {
  if (!bytes) return null;
  if (Buffer.isBuffer(bytes)) return bytes;
  if (Array.isArray(bytes)) return Buffer.from(bytes.map((n) => Number(n) & 0xff));
  if (Buffer.isBuffer(bytes.buffer)) return bytes.buffer;
  if (bytes.buffer && Array.isArray(bytes.buffer.data)) {
    return Buffer.from(bytes.buffer.data.map((n) => Number(n) & 0xff));
  }
  if (typeof bytes.value === 'function') {
    const unwrapped = bytes.value(true);
    return Buffer.isBuffer(unwrapped) ? unwrapped : storedBytes(unwrapped);
  }
  if (typeof bytes === 'object' && Array.isArray(bytes.data)) {
    return Buffer.from(bytes.data.map((n) => Number(n) & 0xff));
  }
  return null;
}

function movieRelActorIds(rels) {
  if (!rels) return [];
  const list = Array.isArray(rels)
    ? rels
    : (Array.isArray(rels.source) ? rels.source : Object.values(rels));
  return list
    .map((r) => Number(r && (r.ActorId != null ? r.ActorId : r.actorId)))
    .filter((n) => Number.isFinite(n) && n > 0);
}

async function seedMoviesIfEmpty() {
  if ((await Movie.estimatedDocumentCount()) > 0) return false;
  const female = await Account.findOne({ actorId: 586684 }).lean();
  const male = await Account.findOne({ actorId: 288826 }).lean();
  const now = Date.now();

  const seeds = [
    [700101, 'The Magic Portal', 586684, female, 128, 41, 193, 2, 420],
    [700102, 'Dance Off', 288826, male, 87, 25, 110, 5, 180],
    [700103, 'Moonlight Mystery', 586684, female, 153, 58, 271, 11, 610],
    [700104, 'Space Cadets', 288826, male, 64, 18, 77, 20, 140],
  ];
  const rows = seeds.map(([movieId, name, actorId, acc, watched, ratedCount, scoreSum, daysAgo, starCoins]) => ({
    movieId,
    actorId,
    actorName: acc ? acc.username : '',
    name,
    guid: crypto.randomBytes(16).toString('hex'),
    state: MOVIE_STATE.PUBLIC,
    watchedTotalCount: watched,
    watchedActorCount: watched,
    ratedCount,
    ratedTotalScore: scoreSum,
    starCoinsEarned: starCoins,
    created: new Date(now - daysAgo * DAY_MS),
    publishedDate: new Date(now - daysAgo * DAY_MS),
    movieData: MOVIE_EMPTY_DATA,
    actorClothesData: MOVIE_EMPTY_ACTOR_CLOTHES,
    movieActorIds: [],
  }));
  await Movie.insertMany(rows);
  return true;
}

async function pagedMovies(filter, sort, pageIndex, pageSize) {
  const size = Math.max(1, Math.min(50, Number(pageSize) || 4));
  const page = Math.max(0, Number(pageIndex) || 0);
  await seedMoviesIfEmpty();
  const totalRecords = await Movie.countDocuments(filter);
  const items = await Movie.find(filter).sort(sort).skip(page * size).limit(size).lean();
  return { totalRecords, pageindex: page, pagesize: size, items };
}

async function listMoviesForActor(opts = {}) {
  const actorId = Number(opts.actorId) || 0;
  const type = Number(opts.type);
  const filter = { state: { $gte: 0 } };
  if (type === 1) {
    filter.actorId = actorId;
    filter.state = { $gte: 0, $lt: MOVIE_STATE.PUBLIC };
  } else if (type === 2) {
    filter.actorId = actorId;
    filter.state = { $gte: MOVIE_STATE.PUBLIC };
  } else if (type === 3) {
    filter.state = { $gte: MOVIE_STATE.PUBLIC };
    filter.movieActorIds = actorId;
  } else if (type === 4) {
    const friendIds = actorId ? await listFriends(actorId) : [];
    filter.actorId = { $in: friendIds };
    filter.state = { $gte: MOVIE_STATE.PUBLIC };
  } else if (type === 5) {
    filter.state = { $gte: MOVIE_STATE.PUBLIC };
  } else if (type === 6) {
    filter.actorId = actorId;
  } else {
    filter.actorId = actorId;
  }
  return pagedMovies(filter, { created: -1, movieId: -1 }, opts.pageIndex, opts.pageSize);
}

async function getMovieRecord(movieId) {
  const id = Number(movieId) || 0;
  if (!id) return null;
  return Movie.findOne({ movieId: id }).lean();
}

async function getMovieByGuidRecord(guid) {
  const g = String(guid || '').trim();
  if (!g) return null;
  return Movie.findOne({ guid: g }).lean();
}

async function saveMovieRecord(actorId, input = {}) {
  const aid = Number(actorId) || Number(input.ActorId) || 0;
  if (!aid) return null;
  const movieId = Number(input.MovieId) || 0;
  const acc = await Account.findOne({ actorId: aid }).lean();
  const movieData = storedBytes(input.MovieData);
  const actorClothesData = storedBytes(input.ActorClothesData);
  const relIds = movieRelActorIds(input.MovieActorRels);
  const name = String(input.Name || '').trim().slice(0, 60);
  const rawState = Number(input.State);
  const state = Number.isFinite(rawState) ? rawState : undefined;
  if (movieId > 0) {
    const doc = await Movie.findOne({ movieId });
    if (!doc || Number(doc.actorId) !== aid) return null;
    if (name) doc.name = name;
    if (state !== undefined) doc.state = state;
    if (movieData && movieData.length) doc.movieData = movieData;
    if (actorClothesData && actorClothesData.length) doc.actorClothesData = actorClothesData;
    if (relIds.length) doc.movieActorIds = relIds;
    if (Number(input.Complexity)) doc.complexity = Number(input.Complexity);
    if (Number(doc.state) >= MOVIE_STATE.PUBLIC && !doc.publishedDate) doc.publishedDate = new Date();
    doc.updatedAt = new Date();
    await doc.save();
    return doc.toObject();
  }
  const id = await nextSeq('movieId', 700104);
  const doc = await Movie.create({
    movieId: id,
    actorId: aid,
    actorName: acc ? acc.username : '',
    name: name || 'My Movie',
    guid: crypto.randomBytes(16).toString('hex'),
    state: state === undefined ? MOVIE_STATE.PRIVATE : state,
    created: new Date(),
    publishedDate: state !== undefined && state >= MOVIE_STATE.PUBLIC ? new Date() : null,
    complexity: Number(input.Complexity) || 0,
    movieData: movieData && movieData.length ? movieData : MOVIE_EMPTY_DATA,
    actorClothesData: actorClothesData && actorClothesData.length
      ? actorClothesData
      : MOVIE_EMPTY_ACTOR_CLOTHES,
    movieActorIds: relIds,
  });
  return doc.toObject();
}




async function autoSavedMovieId(actorId) {
  const aid = Number(actorId) || 0;
  if (!aid) return 0;
  const doc = await Movie.findOne({
    actorId: aid,
    state: { $gte: 0, $lt: MOVIE_STATE.PUBLIC },
  }).sort({ updatedAt: -1, movieId: -1 }).lean();
  return doc ? Number(doc.movieId) : 0;
}

async function actorMovieCount(actorId) {
  return Movie.countDocuments({ actorId: Number(actorId) || 0, state: { $gte: 0 } });
}

async function publishMovieRecord(actorId, movieId) {
  const aid = Number(actorId) || 0;
  const doc = await Movie.findOne({ movieId: Number(movieId) || 0 });
  if (!doc || Number(doc.actorId) !== aid) return false;
  doc.state = MOVIE_STATE.PUBLIC;
  doc.publishedDate = new Date();
  doc.updatedAt = new Date();
  await doc.save();
  return true;
}

async function deleteMovieRecord(actorId, movieId, moderator = false) {
  const aid = Number(actorId) || 0;
  const doc = await Movie.findOne({ movieId: Number(movieId) || 0 });
  if (!doc) return false;
  if (!moderator && Number(doc.actorId) !== aid) return false;
  doc.state = MOVIE_STATE.DELETED;
  doc.updatedAt = new Date();
  await doc.save();
  return true;
}

async function movieWatched(movieId, actorId) {
  const mid = Number(movieId) || 0;
  const aid = Number(actorId) || 0;
  const doc = await Movie.findOne({ movieId: mid, state: { $gte: 0 } }).lean();
  if (!doc || !aid) return { returnType: 2, awardedFame: 0 };
  const rated = await MovieRating.exists({ movieId: mid, actorId: aid, deleted: 0, score: { $gt: 0 } });
  if (rated) return { returnType: 2, awardedFame: 0 };
  const existing = await MovieWatch.findOne({ movieId: mid, actorId: aid }).lean();
  if (!existing) {
    try {
      await MovieWatch.create({ movieId: mid, actorId: aid, watchedAt: new Date() });
      await Movie.updateOne(
        { movieId: mid },
        { $inc: { watchedTotalCount: 1, watchedActorCount: 1, starCoinsEarned: 10 } },
      );
      if (Number(doc.actorId) && Number(doc.actorId) !== aid) {
        await addMoney(Number(doc.actorId), 10);
      }
      await addFame(aid, 1);
      return { returnType: 0, awardedFame: 1 };
    } catch {  }
  }
  return { returnType: 1, awardedFame: 0 };
}




async function rateMovieRecord(actorId, input = {}) {
  const aid = Number(actorId) || Number(input.ActorId) || 0;
  const mid = Number(input.MovieId) || 0;
  if (!aid || !mid) return { rateMovieId: -1, awardedFame: 0, awardedStarCoins: 0 };
  const movie = await Movie.findOne({ movieId: mid, state: { $gte: 0 } }).lean();
  if (!movie) return { rateMovieId: -1, awardedFame: 0, awardedStarCoins: 0 };
  const score = Math.max(0, Math.min(5, Number(input.Score) || 0));
  const comment = String(input.Comment || '').slice(0, 1000);
  const existing = await MovieRating.findOne({ movieId: mid, actorId: aid });
  if (existing) {
    const hadScore = Number(existing.score) > 0;
    if (score > 0) existing.score = score;
    if (comment) existing.comment = comment;
    existing.deleted = 0;
    existing.rateDate = new Date();
    await existing.save();
    if (!hadScore && score > 0) {
      await Movie.updateOne({ movieId: mid }, { $inc: { ratedCount: 1, ratedTotalScore: score } });
    }
    return { rateMovieId: Number(existing.ratingId), awardedFame: 0, awardedStarCoins: 0 };
  }
  const ratingId = await nextSeq('movieRatingId', 800000);
  await MovieRating.create({ ratingId, movieId: mid, actorId: aid, score, comment, rateDate: new Date() });
  let awardedFame = 0;
  let awardedStarCoins = 0;
  if (score > 0) {
    await Movie.updateOne({ movieId: mid }, { $inc: { ratedCount: 1, ratedTotalScore: score } });
    if (Number(movie.actorId) && Number(movie.actorId) !== aid) {
      await addFame(Number(movie.actorId), 1);
    }
    await addFame(aid, 1);
    await addMoney(aid, 5);
    awardedFame = 1;
    awardedStarCoins = 5;
  }
  return { rateMovieId: ratingId, awardedFame, awardedStarCoins };
}

async function commentMovieRecord(actorId, input = {}) {
  const res = await rateMovieRecord(actorId, input);
  return res.rateMovieId;
}

async function listMovieRatings(movieId, pageIndex, pageSize) {
  const mid = Number(movieId) || 0;
  const size = Math.max(1, Math.min(20, Number(pageSize) || 3));
  const page = Math.max(0, Number(pageIndex) || 0);
  const filter = { movieId: mid, deleted: 0 };
  const totalRecords = await MovieRating.countDocuments(filter);
  const rows = await MovieRating.find(filter)
    .sort({ rateDate: -1, ratingId: -1 }).skip(page * size).limit(size).lean();
  const ids = rows.map((r) => Number(r.actorId)).filter((n) => n > 0);
  const accounts = ids.length
    ? await Account.find({ actorId: { $in: ids } }).lean()
    : [];
  const names = new Map(accounts.map((a) => [Number(a.actorId), a.username || '']));
  return {
    totalRecords,
    pageindex: page,
    pagesize: size,
    items: rows.map((r) => ({ ...r, actorName: names.get(Number(r.actorId)) || '' })),
  };
}

async function deleteMovieComment(actorId, movieId, commentId) {
  const res = await MovieRating.updateOne(
    { movieId: Number(movieId) || 0, ratingId: Number(commentId) || 0 },
    { $set: { deleted: 1 } },
  );
  return res.matchedCount > 0;
}

async function searchMovies(term, pageIndex, pageSize) {
  const text = String(term || '').trim().slice(0, 60);
  if (!text) {
    return { totalRecords: 0, pageindex: 0, pagesize: Math.max(1, Math.min(50, Number(pageSize) || 8)), items: [] };
  }
  const rx = new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  return pagedMovies(
    { state: { $gte: MOVIE_STATE.PUBLIC }, $or: [{ name: rx }, { actorName: rx }] },
    { watchedTotalCount: -1, movieId: -1 },
    pageIndex,
    pageSize,
  );
}

async function highscoreMovies(opts = {}) {
  await seedMoviesIfEmpty();
  const viewer = Number(opts.actorId) || 0;
  const filter = { state: { $gte: MOVIE_STATE.PUBLIC } };
  if (opts.lastWeek) filter.publishedDate = { $gte: new Date(Date.now() - 7 * DAY_MS) };
  if (opts.forFriends) {

    const friends = viewer ? await listFriends(viewer) : [];
    filter.actorId = { $in: viewer ? [...friends, viewer] : friends };
  }
  const order = String(opts.orderBy || 'TOTALWATCHED').toUpperCase();
  const sort = order === 'RATED'
    ? { ratedTotalScore: -1, ratedCount: -1, watchedTotalCount: -1 }
    : { watchedTotalCount: -1, watchedActorCount: -1, movieId: -1 };
  const size = Math.max(1, Math.min(50, Number(opts.pageSize) || 4));
  const page = Math.max(0, Number(opts.pageIndex) || 0);
  const totalRecords = await Movie.countDocuments(filter);
  const items = await Movie.find(filter).sort(sort).skip(page * size).limit(size).lean();
  return { totalRecords, pageindex: page, pagesize: size, items };
}

async function movieFlagsFor(viewerId, movieIds) {
  const vid = Number(viewerId) || 0;
  const ids = (movieIds || []).map(Number).filter((n) => n > 0);
  const flags = new Map();
  for (const id of ids) flags.set(id, { watched: false, rated: false });
  if (!vid || !ids.length) return flags;
  const [watches, ratings] = await Promise.all([
    MovieWatch.find({ movieId: { $in: ids }, actorId: vid }).lean(),
    MovieRating.find({ movieId: { $in: ids }, actorId: vid, deleted: 0, score: { $gt: 0 } }).lean(),
  ]);
  for (const w of watches) {
    const f = flags.get(Number(w.movieId));
    if (f) f.watched = true;
  }
  for (const r of ratings) {
    const f = flags.get(Number(r.movieId));
    if (f) f.rated = true;
  }
  return flags;
}

async function saveMovieSnapshot(movieId, category, bytes) {
  const buf = storedBytes(bytes);
  if (!buf || buf.length < 100) return false;
  if (!await storeRoomFor(buf.length, 'movie snapshot')) return false;
  const field = String(category || '').toLowerCase() === 'moviebig' ? 'snapshotBig' : 'snapshot';
  const res = await Movie.updateOne(
    { movieId: Number(movieId) || 0 },
    { $set: { [field]: buf } },
  );
  return res.matchedCount > 0;
}

async function getMovieSnapshot(movieId, big = false) {
  const field = big ? 'snapshotBig' : 'snapshot';
  const doc = await Movie.findOne({ movieId: Number(movieId) || 0 }).select(field).lean();
  return storedBytes(doc && doc[field]);
}

async function getMovieBlob(movieId, entityType) {
  const doc = await Movie.findOne({ movieId: Number(movieId) || 0 })
    .select('movieData actorClothesData').lean();
  if (!doc) return null;
  const t = String(entityType || '').toLowerCase();
  return t.includes('actor') ? storedBytes(doc.actorClothesData) : storedBytes(doc.movieData);
}

async function saveLook(actorId, lookItem, clothesIds) {
  const now = new Date().toISOString();



  const creatorId = Number(lookItem && lookItem.CreatorId) || Number(actorId);
  const ids = (Array.isArray(clothesIds) ? clothesIds : [])
    .map(Number).filter((id) => Number.isSafeInteger(id) && id > 0);


  const requestedId = Number(lookItem && lookItem.LookId) || 0;
  let lookId = requestedId;
  if (lookId > 0) {
    const existing = await Look.findOne({ lookId }).lean();
    if (!existing || existing.actorId !== Number(actorId)) lookId = 0;
  }
  const acc = await Account.findOne({ actorId: creatorId }).lean();
  const fields = {
    actorId: Number(actorId),
    creatorId,
    creatorName: (lookItem && (lookItem.creatorName || lookItem.CreatorName)) || (acc ? acc.username : ''),
    headline: String((lookItem && (lookItem.Headline || lookItem.headline)) || 'My Look').slice(0, 100),
    clothesIds: ids, lastEdited: now,
  };
  if (lookId > 0) {
    await Look.updateOne({ lookId }, { $set: fields });
    return lookId;
  }
  lookId = await nextLookId();
  await Look.create({ lookId, created: now, ...fields });
  return lookId;
}

async function getLook(lookId) {
  return Look.findOne({ lookId: Number(lookId) }).lean();
}

async function listLooks(actorId, pageIndex, pageSize, excludeSelf) {
  const size = Math.max(1, Math.min(50, Number(pageSize) || 10));
  const page = Math.max(0, Number(pageIndex) || 0);
  const q = excludeSelf ? { actorId: { $ne: Number(actorId) } } : { actorId: Number(actorId) };
  const total = await Look.countDocuments(q);
  const docs = await Look.find(q).sort({ lookId: -1 }).skip(page * size).limit(size).lean();
  return { total, page, size, items: docs };
}



async function listLooksAllExcept(actorId, pageIndex, pageSize) {
  const size = Math.max(1, Math.min(50, Number(pageSize) || 10));
  const page = Math.max(0, Number(pageIndex) || 0);
  const q = { actorId: { $ne: Number(actorId) || 0 } };
  const total = await Look.countDocuments(q);
  const docs = await Look.find(q).sort({ lookId: -1 }).skip(page * size).limit(size).lean();
  return { total, page, size, items: docs };
}



async function listLooksCreatedBy(actorId, pageIndex, pageSize) {
  const size = Math.max(1, Math.min(50, Number(pageSize) || 10));
  const page = Math.max(0, Number(pageIndex) || 0);
  const q = { creatorId: Number(actorId), actorId: { $ne: Number(actorId) } };
  const total = await Look.countDocuments(q);
  const docs = await Look.find(q).sort({ lookId: -1 }).skip(page * size).limit(size).lean();
  return { total, page, size, items: docs };
}


async function listLooksForOthers(actorId, pageIndex, pageSize) {
  const size = Math.max(1, Math.min(50, Number(pageSize) || 10));
  const page = Math.max(0, Number(pageIndex) || 0);
  const q = { actorId: Number(actorId), creatorId: { $ne: Number(actorId) } };
  const total = await Look.countDocuments(q);
  const docs = await Look.find(q).sort({ lookId: -1 }).skip(page * size).limit(size).lean();
  return { total, page, size, items: docs };
}




async function seedLooksIfEmpty() {
  if ((await Look.estimatedDocumentCount()) > 0) return false;
  const accounts = await Account.find({ banned: { $ne: true } }).sort({ actorId: -1 }).limit(4).lean();
  if (!accounts.length) return false;
  const seeds = [
    { owner: 586684, creator: 586684, headline: 'Pixi Star Style', clothes: [1, 2, 3, 4] },
    { owner: 288826, creator: 288826, headline: 'Zac Sky Cool', clothes: [1, 2, 3, 4] },
    { owner: accounts[0].actorId, creator: accounts[0].actorId, headline: 'My Base Look', clothes: [1, 2, 3, 4] },
    { owner: accounts[accounts.length - 1].actorId, creator: accounts[0].actorId, headline: 'Styled By A Friend', clothes: [1, 2, 3, 4] },
  ];
  const now = Date.now();
  for (let i = 0; i < seeds.length; i++) {
    const lookId = await nextLookId();
    const acc = await Account.findOne({ actorId: seeds[i].creator }).lean();
    await Look.create({
      lookId,
      actorId: seeds[i].owner,
      creatorId: seeds[i].creator,
      creatorName: acc ? acc.username : '',
      headline: seeds[i].headline,
      clothesIds: seeds[i].clothes,
      likes: (i * 7) % 20,
      sells: 0,
      created: new Date(now - (i + 1) * 3600000).toISOString(),
      lastEdited: new Date(now - (i + 1) * 3600000).toISOString(),
    });
  }
  return true;
}

async function deleteLook(lookId, actorId) {
  const r = await Look.deleteOne({ lookId: Number(lookId), actorId: Number(actorId) });
  await LookBlob.deleteOne({ lookId: Number(lookId) });
  return r.deletedCount > 0;
}

async function saveLookBlob(lookId, bytes) {
  const buf = Buffer.isBuffer(bytes) ? bytes
    : Array.isArray(bytes) ? Buffer.from(bytes.map((n) => Number(n) & 0xff))
    : null;
  if (!buf) return false;
  if (!await storeRoomFor(buf.length, 'look blob')) return false;
  await LookBlob.updateOne({ lookId: Number(lookId) }, { $set: { data: buf } }, { upsert: true });
  return true;
}

async function getLookBlob(lookId) {
  const doc = await LookBlob.findOne({ lookId: Number(lookId) }).lean();
  return storedBytes(doc && doc.data);
}


const snapshotSchema = new mongoose.Schema(
  {
    actorId: { type: Number, required: true },
    category: { type: String, default: 'moviestar' },
    filename: { type: String, default: '' },
    data: { type: Buffer, default: null },
    updatedAt: { type: String, default: '' },
  },
  { collection: 'snapshots' }
);

const Snapshot = mongoose.models.Snapshot || mongoose.model('Snapshot', snapshotSchema);

async function saveSnapshot(actorId, category, filename, bytes) {
  let buf = Buffer.isBuffer(bytes) ? bytes
    : Array.isArray(bytes) ? Buffer.from(bytes.map((n) => Number(n) & 0xff))
    : null;

  if (!buf && bytes && typeof bytes === 'object' && bytes.type === 'Buffer' && Array.isArray(bytes.data)) {
    try {
      buf = Buffer.from(bytes.data.map((n) => Number(n) & 0xff));
    } catch {}
  }
  if (!buf || buf.length < 100) return false;
  if (!await storeRoomFor(buf.length, `${category || 'moviestar'} snapshot`)) return false;
  await Snapshot.updateOne(
    { actorId: Number(actorId), category: String(category || 'moviestar') },
    { $set: { filename: String(filename || ''), data: buf, updatedAt: new Date().toISOString() } },
    { upsert: true }
  );
  return true;
}

async function getSnapshot(actorId, category) {
  const doc = await Snapshot.findOne({ actorId: Number(actorId), category: String(category || 'moviestar') }).lean();
  return storedBytes(doc && doc.data);
}


async function isCustomSnapshot(actorId, category) {
  const doc = await Snapshot.findOne({ actorId: Number(actorId), category: String(category || 'moviestar') }).lean();
  return !!(doc && doc.filename === 'custom');
}

async function deleteSnapshot(actorId, category) {
  await Snapshot.deleteOne({ actorId: Number(actorId), category: String(category || 'moviestar') });
}




async function saveEntitySnapshot(entityId, category, bytes) {
  return saveSnapshot(entityId, category, '', bytes);
}

async function getEntitySnapshot(entityId, category) {
  return getSnapshot(entityId, category);
}








const PENDING_SNAPSHOT_ID_MS = 90000;
const pendingSnapshotIds = new Map();

function rememberSnapshotId(actorId, categories, entityId) {
  const id = Number(entityId);
  if (!Number.isFinite(id) || id <= 0 || !Number.isFinite(Number(actorId))) return;
  for (const category of categories) {
    pendingSnapshotIds.set(`${Number(actorId)}|${category}`, { id, at: Date.now() });
  }
}

function lookupSnapshotId(actorId, category) {
  const key = `${Number(actorId)}|${category}`;
  const hit = pendingSnapshotIds.get(key);
  if (!hit) return 0;
  if (Date.now() - hit.at > PENDING_SNAPSHOT_ID_MS) {
    pendingSnapshotIds.delete(key);
    return 0;
  }
  return hit.id;
}







async function latestLookIdOfActor(actorId) {
  const doc = await Look.findOne({ actorId: Number(actorId) })
    .sort({ lastEdited: -1, lookId: -1 }).select('lookId').lean();
  return doc ? Number(doc.lookId) : 0;
}

async function latestMovieIdOfActor(actorId) {
  const doc = await Movie.findOne({ actorId: Number(actorId) })
    .sort({ created: -1, movieId: -1 }).select('movieId').lean();
  return doc ? Number(doc.movieId) : 0;
}










const imageUploadSchema = new mongoose.Schema(
  {
    imageUploadId: { type: Number, unique: true, required: true },
    actorId: { type: Number, required: true },
    guid: { type: String, default: '' },
    headline: { type: String, default: '' },
    uploaded: { type: String, default: '' },
    status: { type: Number, default: 0 },
    published: { type: Boolean, default: true },
    likes: { type: Number, default: 0 },
    likedBy: { type: [Number], default: [] },
    views: { type: Number, default: 0 },
    commentsCount: { type: Number, default: 0 },
    data: { type: Buffer, default: null },
    thumbData: { type: Buffer, default: null },
  },
  { collection: 'image_uploads' }
);

const ImageUploadRecord = mongoose.models.ImageUploadRecord
  || mongoose.model('ImageUploadRecord', imageUploadSchema);




const IMAGE_STATUS = { DELETED: -2, DISAPPROVED: -1, WAITING: 0, APPROVED: 1 };
const IMAGE_UPLOAD_NO_BLOBS = { data: 0, thumbData: 0 };



async function createImageUpload(actorId, guid, headline, published) {
  const imageUploadId = await nextSeq('imageUploadId', 1);
  const now = new Date().toISOString();
  const doc = await ImageUploadRecord.create({
    imageUploadId,
    actorId: Number(actorId) || 0,
    guid: String(guid || `img${imageUploadId.toString(36)}`),
    headline: String(headline || ''),
    uploaded: now,
    status: IMAGE_STATUS.APPROVED,
    published: published !== false,
  });
  return doc;
}



async function saveImageUploadPicture(actorId, guid, bytes, thumbnail) {
  const buf = toBuffer(bytes);
  if (!buf || buf.length < 100) return null;
  if (!await storeRoomFor(buf.length, thumbnail ? 'photo thumbnail' : 'photo')) return null;
  const patch = thumbnail ? { thumbData: buf } : { data: buf };
  const existing = await ImageUploadRecord.findOne({ guid: String(guid) });
  if (!existing) {
    const imageUploadId = await nextSeq('imageUploadId', 1);
    return ImageUploadRecord.create({
      imageUploadId,
      actorId: Number(actorId) || 0,
      guid: String(guid),
      uploaded: new Date().toISOString(),
      status: IMAGE_STATUS.APPROVED,
      ...patch,
    });
  }
  Object.assign(existing, patch);
  await existing.save();
  return existing.toObject();
}

function toBuffer(bytes) {
  if (Buffer.isBuffer(bytes)) return bytes;
  if (Array.isArray(bytes)) return Buffer.from(bytes.map((n) => Number(n) & 0xff));
  if (bytes && typeof bytes === 'object' && Array.isArray(bytes.data)) {
    return Buffer.from(bytes.data.map((n) => Number(n) & 0xff));
  }
  if (typeof bytes === 'string') {
    const b = Buffer.from(bytes, 'base64');
    return b.length > 100 ? b : null;
  }
  return null;
}



function pictureBuffer(value) {
  const bytes = storedBytes(value);
  return bytes && bytes.length > 100 ? bytes : null;
}

async function getImageUploadPicture(guid, thumbnail) {
  const doc = await ImageUploadRecord.findOne({ guid: String(guid) }, thumbnail ? { thumbData: 1 } : { data: 1 }).lean();
  if (!doc) return null;
  const primary = thumbnail ? doc.thumbData : doc.data;
  const secondary = thumbnail ? doc.data : doc.thumbData;
  return pictureBuffer(primary) || pictureBuffer(secondary);
}

async function getImageUpload(imageUploadId) {
  return ImageUploadRecord.findOne({ imageUploadId: Number(imageUploadId) }, IMAGE_UPLOAD_NO_BLOBS).lean();
}

async function getImageUploadByGuid(guid) {
  return ImageUploadRecord.findOne({ guid: String(guid) }, IMAGE_UPLOAD_NO_BLOBS).lean();
}





async function listImageUploads(mode, actorId, viewerId, page, size, query) {
  const limit = Math.max(1, Math.min(50, Number(size) || 12));
  const pageIndex = Math.max(0, Number(page) || 0);
  const owner = Number(actorId) || 0;
  const base = { status: { $ne: IMAGE_STATUS.DELETED }, published: true };
  const text = String(query || '').trim();
  if (text) base.headline = new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  let filter;
  if (mode === 'mine') filter = { ...base, actorId: owner };
  else if (mode === 'friends') {
    const ids = await listFriends(viewerId);
    const friends = (ids || []).map(Number).filter((n) => n > 0);
    if (Number.isFinite(Number(viewerId)) && Number(viewerId) > 0) friends.push(Number(viewerId));
    filter = { ...base, actorId: { $in: friends } };
  } else filter = { ...base, data: { $ne: null } };

  const sort = mode === 'top' ? { likes: -1, imageUploadId: -1 } : { uploaded: -1, imageUploadId: -1 };
  const total = await ImageUploadRecord.countDocuments(filter);
  const items = await ImageUploadRecord.find(filter, IMAGE_UPLOAD_NO_BLOBS)
    .sort(sort).skip(pageIndex * limit).limit(limit).lean();
  return { items: items || [], total, page: pageIndex, size: limit };
}


async function listImageUploadsForActor(actorId, limit = 12) {
  const size = Math.max(1, Math.min(50, Number(limit) || 12));
  return ImageUploadRecord.find(
    { actorId: Number(actorId) || 0, status: { $ne: IMAGE_STATUS.DELETED }, published: true },
    IMAGE_UPLOAD_NO_BLOBS
  ).sort({ uploaded: -1 }).limit(size).lean();
}

async function likeImageUpload(imageUploadId, actorId) {
  const doc = await ImageUploadRecord.findOne({ imageUploadId: Number(imageUploadId) });
  if (!doc) return false;
  const who = Number(actorId) || 0;
  if (doc.likedBy.includes(who)) return false;
  doc.likedBy.push(who);
  doc.likes = doc.likedBy.length;
  await doc.save();
  return true;
}

async function addImageUploadView(imageUploadId) {
  await ImageUploadRecord.updateOne({ imageUploadId: Number(imageUploadId) }, { $inc: { views: 1 } });
}

async function deleteImageUpload(imageUploadId, actorId) {
  const doc = await ImageUploadRecord.findOne({ imageUploadId: Number(imageUploadId) });
  if (!doc || doc.actorId !== Number(actorId)) return false;
  doc.status = IMAGE_STATUS.DELETED;
  doc.published = false;
  await doc.save();
  return true;
}

async function editImageUploadHeadline(imageUploadId, headline) {
  const r = await ImageUploadRecord.updateOne(
    { imageUploadId: Number(imageUploadId) },
    { $set: { headline: String(headline || '') } }
  );
  return r.modifiedCount > 0;
}


async function setImageUploadStatus(imageUploadId, status) {
  const doc = await ImageUploadRecord.findOne({ imageUploadId: Number(imageUploadId) });
  if (!doc) return false;
  doc.status = Number(status);
  await doc.save();
  return true;
}




async function countImageUploadsToday(actorId) {
  const dayStart = new Date();
  dayStart.setUTCHours(0, 0, 0, 0);
  return ImageUploadRecord.countDocuments({
    actorId: Number(actorId) || 0,
    status: { $ne: IMAGE_STATUS.DELETED },
    uploaded: { $gte: dayStart.toISOString() },
  });
}





const scrapBlogSchema = new mongoose.Schema(
  {
    scrapBlogId: { type: Number, unique: true, required: true },
    actorId: { type: Number, required: true, default: 0 },
    name: { type: String, default: '' },
    data: { type: Buffer, default: null },
    likes: { type: Number, default: 0 },
    deleted: { type: Number, default: 0 },
    complexity: { type: Number, default: 0 },
    status: { type: Number, default: 1 },
    fameEarned: { type: Number, default: 0 },
    scrapBlogType: { type: Number, default: 1 },
    templateType: { type: Number, default: 0 },
    created: { type: Date, default: Date.now },
    publishedDate: { type: Date, default: Date.now },
    commentsCount: { type: Number, default: 0 },
    likeActorIds: { type: [Number], default: [] },
  },
  { collection: 'scrapblogs' }
);
scrapBlogSchema.index({ scrapBlogType: 1, status: 1, created: -1 });
scrapBlogSchema.index({ actorId: 1, status: 1, created: -1 });

const ScrapBlog = mongoose.models.ScrapBlog || mongoose.model('ScrapBlog', scrapBlogSchema);

const SCRAPBLOG_STATUS_PRIVATE = 0;
const SCRAPBLOG_STATUS_PUBLIC = 1;
const SCRAPBLOG_TYPE_TEMPLATE = 0;
const SCRAPBLOG_TYPE_ARTBOOK = 1;
const SCRAPBLOG_TYPE_BIO = 5;




function emptyArtBookData(type) {
  const amf3 = require('./amf3');
  const bio = Number(type) === SCRAPBLOG_TYPE_BIO;
  return amf3.encode({
    background: {},
    itemData: [],
    sbWidth: bio ? 922 : 980,
    sbHeight: bio ? 461 : 500,
    width: bio ? 922 : 980,
    height: bio ? 500 : 461,
  });
}

async function seedScrapBlogsIfEmpty() {
  if ((await ScrapBlog.estimatedDocumentCount()) > 0) return false;
  const now = Date.now();

  await ScrapBlog.create([
    {
      scrapBlogId: 900000001,
      actorId: 0,
      name: 'Bio Template',
      data: emptyArtBookData(SCRAPBLOG_TYPE_BIO),
      status: SCRAPBLOG_STATUS_PUBLIC,
      scrapBlogType: SCRAPBLOG_TYPE_TEMPLATE,
      templateType: SCRAPBLOG_TYPE_BIO,
      created: new Date(now - 86400000 * 30),
      publishedDate: new Date(now - 86400000 * 30),
    },
    {
      scrapBlogId: 900000002,
      actorId: 0,
      name: 'ArtBook Template',
      data: emptyArtBookData(SCRAPBLOG_TYPE_ARTBOOK),
      status: SCRAPBLOG_STATUS_PUBLIC,
      scrapBlogType: SCRAPBLOG_TYPE_TEMPLATE,
      templateType: SCRAPBLOG_TYPE_ARTBOOK,
      created: new Date(now - 86400000 * 30),
      publishedDate: new Date(now - 86400000 * 30),
    },
  ]);
  const accounts = await Account.find({ banned: { $ne: true } }).sort({ actorId: 1 }).limit(8).lean();
  if (!accounts.length) return true;
  const names = ['Summer Vibes', 'Best Friends', 'My Pets', 'Dream Room', 'Pop Star', 'Travel Diary'];
  for (let i = 0; i < names.length; i++) {
    const owner = i < 2
      ? { actorId: i === 0 ? 586684 : 288826, username: '' }
      : accounts[i % accounts.length];
    const id = 900000010 + i;
    await ScrapBlog.create({
      scrapBlogId: id,
      actorId: Number(owner.actorId) || 0,
      name: names[i],
      data: emptyArtBookData(SCRAPBLOG_TYPE_ARTBOOK),
      likes: (i * 13) % 40,
      status: SCRAPBLOG_STATUS_PUBLIC,
      complexity: 2,
      scrapBlogType: SCRAPBLOG_TYPE_ARTBOOK,
      templateType: 0,
      created: new Date(now - (i + 1) * 43200000),
      publishedDate: new Date(now - (i + 1) * 43200000),
      commentsCount: i,
    });
  }
  return true;
}

async function getScrapBlog(scrapBlogId) {
  return ScrapBlog.findOne({ scrapBlogId: Number(scrapBlogId) }).lean();
}

async function getScrapBlogTemplate(type) {
  await seedScrapBlogsIfEmpty();
  const wanted = Number(type) === SCRAPBLOG_TYPE_BIO ? SCRAPBLOG_TYPE_BIO : SCRAPBLOG_TYPE_ARTBOOK;
  const doc = await ScrapBlog.findOne({ scrapBlogType: SCRAPBLOG_TYPE_TEMPLATE, templateType: wanted }).lean();
  if (doc) return doc;
  return ScrapBlog.findOne({ scrapBlogType: wanted }).sort({ scrapBlogId: 1 }).lean();
}

async function saveScrapBlog(actorId, item) {
  const owner = Number(actorId) || Number(item && item.ActorId) || 0;
  const raw = item || {};
  const dataIn = raw.ScrapBlogData || raw.data;
  let data = Buffer.isBuffer(dataIn) ? dataIn
    : Array.isArray(dataIn) ? Buffer.from(dataIn.map((n) => Number(n) & 0xff))
    : null;
  if (!data && dataIn && typeof dataIn === 'object' && dataIn.type === 'Buffer' && Array.isArray(dataIn.data)) {
    try {
      data = Buffer.from(dataIn.data.map((n) => Number(n) & 0xff));
    } catch {}
  }
  const type = Number(raw.ScrapBlogType) || SCRAPBLOG_TYPE_ARTBOOK;
  if (!data || data.length === 0) data = emptyArtBookData(type);
  const statusRaw = raw.Status;
  const status = statusRaw === undefined || statusRaw === null ? SCRAPBLOG_STATUS_PUBLIC : Number(statusRaw);
  const now = new Date();
  const name = String(raw.Name || raw.name || '').slice(0, 120);
  const complexity = Number(raw.Complexity) || 0;
  const templateType = Number(raw.TemplateType) || 0;
  const requestedId = Number(raw.ScrapBlogId) || 0;
  if (requestedId > 0) {
    const existing = await ScrapBlog.findOne({ scrapBlogId: requestedId }).lean();
    if (existing && Number(existing.actorId) === owner) {
      await ScrapBlog.updateOne(
        { scrapBlogId: requestedId },
        { $set: { name, data, status, complexity, scrapBlogType: type, templateType, publishedDate: now } }
      );
      return { scrapBlogId: requestedId, fameEarned: 0, created: false };
    }
  }
  const id = await nextSeq('scrapBlogId', 900001000);
  await ScrapBlog.create({
    scrapBlogId: id,
    actorId: owner,
    name,
    data,
    status,
    complexity,
    scrapBlogType: type,
    templateType,
    created: now,
    publishedDate: now,
  });
  return { scrapBlogId: id, fameEarned: 0, created: true };
}

async function deleteScrapBlog(scrapBlogId, actorId) {
  const q = { scrapBlogId: Number(scrapBlogId) };
  if (Number(actorId)) q.actorId = Number(actorId);
  const r = await ScrapBlog.updateOne(q, { $set: { deleted: 1, status: SCRAPBLOG_STATUS_PRIVATE } });
  return r.modifiedCount > 0 ? 0 : -1;
}

async function likeScrapBlog(actorId, scrapBlogId) {
  const doc = await ScrapBlog.findOne({ scrapBlogId: Number(scrapBlogId) }).lean();
  if (!doc || Number(doc.deleted)) return { liked: false, fameEarned: 0, likes: 0 };
  const id = Number(actorId) || 0;
  const liked = (doc.likeActorIds || []).includes(id);
  if (liked) {
    await ScrapBlog.updateOne(
      { scrapBlogId: Number(scrapBlogId) },
      { $pull: { likeActorIds: id }, $inc: { likes: -1 } }
    );
  } else {
    await ScrapBlog.updateOne(
      { scrapBlogId: Number(scrapBlogId) },
      { $addToSet: { likeActorIds: id }, $inc: { likes: 1 } }
    );
  }
  const fresh = await ScrapBlog.findOne({ scrapBlogId: Number(scrapBlogId) }).lean();
  return { liked: !liked, fameEarned: 0, likes: Number(fresh && fresh.likes) || 0 };
}

async function queryScrapBlogs(opts) {
  const o = opts || {};
  const size = Math.max(1, Math.min(100, Number(o.pageSize) || 10));
  const page = Math.max(0, Number(o.pageIndex) || 0);
  const q = { deleted: 0 };
  if (o.types) q.scrapBlogType = { $in: o.types.map(Number) };
  if (o.statuses) q.status = { $in: o.statuses.map(Number) };
  if (o.actorIds) q.actorId = { $in: o.actorIds.map(Number) };
  else if (o.actorId !== undefined) q.actorId = Number(o.actorId);
  if (o.excludeActorId !== undefined) {
    const base = q.actorId !== undefined ? { $eq: q.actorId } : {};
    q.actorId = { ...base, $ne: Number(o.excludeActorId) };
  }
  if (o.likedBy !== undefined) q.likeActorIds = Number(o.likedBy);
  else if (o.likedByAny && o.likedByAny.length) q.likeActorIds = { $in: o.likedByAny.map(Number) };
  if (o.since) q.created = { $gte: new Date(o.since) };
  if (o.search) q.name = { $regex: String(o.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  let sort = { created: -1 };
  if (String(o.orderBy || '').toUpperCase() === 'LIKES') sort = { likes: -1, created: -1 };
  const total = await ScrapBlog.countDocuments(q);
  const docs = await ScrapBlog.find(q, { data: 0 }).sort(sort).skip(page * size).limit(size).lean();
  return { total, page, size, items: docs };
}


const SQLITE_PATH = path.join(__dirname, '..', 'accounts.db');

async function importLegacySqlite() {
  const { DatabaseSync } = require('node:sqlite');
  const fs = require('fs');
  if (!fs.existsSync(SQLITE_PATH)) return 'no accounts.db present';
  const sdb = new DatabaseSync(SQLITE_PATH);
  try {
    const accounts = sdb.prepare('SELECT * FROM accounts').all();
    if (accounts.length === 0) return 'accounts.db empty';
    let clothes = [];
    try {
      clothes = sdb.prepare('SELECT * FROM actor_clothes').all();
    } catch {  }
    let tickets = [];
    try {
      tickets = sdb.prepare('SELECT * FROM tickets').all();
    } catch {  }
    const clothesByActor = new Map();
    for (const c of clothes) {
      if (!clothesByActor.has(c.actor_id)) clothesByActor.set(c.actor_id, []);
      clothesByActor.get(c.actor_id).push(c.clothes_id);
    }
    let imported = 0;
    for (const a of accounts) {
      const gender = String(a.gender || 'female').toLowerCase() === 'male' ? 'male' : 'female';
      await Account.updateOne(
        { actorId: a.actor_id },
        {
          $setOnInsert: {
            actorId: a.actor_id,
            username: a.username,
            usernameLower: String(a.username || '').toLowerCase(),
            passwordHash: a.password_hash,
            passwordSalt: a.password_salt,
            accessToken: randomToken(),
            createdAt: a.created_at || new Date().toISOString(),
            lastLogin: a.last_login || '',
            level: a.level ?? 1,
            money: a.money ?? 500,
            diamonds: a.diamonds ?? 0,
            fame: a.fame ?? 0,
            gender,
            skinSwf: a.skin_swf || '',
            skinColor: a.skin_color || '',
            noseId: a.nose_id ?? 1,
            noseSwf: a.nose_swf || '',
            mouthId: a.mouth_id ?? 1,
            mouthSwf: a.mouth_swf || '',
            eyeId: a.eye_id ?? 1,
            eyeSwf: a.eye_swf || '',
            eyeDragonbone: a.eye_dragonbone ? 1 : 0,
            eyeColors: a.eye_colors || '',
            mouthColors: a.mouth_colors || '',
            clothesIds: (clothesByActor.get(a.actor_id) || []).filter(
              (id) => Number.isSafeInteger(id) && id > 0
            ),
          },
        },
        { upsert: true }
      );
      imported++;
    }
    for (const t of tickets) {
      await Ticket.updateOne(
        { ticket: t.ticket },
        { $setOnInsert: { ticket: t.ticket, actorId: t.actor_id, createdAt: t.created_at || new Date().toISOString() } },
        { upsert: true }
      );
    }
    return `imported ${imported} accounts + ${tickets.length} tickets from accounts.db`;
  } finally {
    sdb.close();
  }
}

mongoose
  .connect(MONGO_URL, { serverSelectionTimeoutMS: 8000 })
  .then(async () => {
    console.log(`[DB] MongoDB connected (${MONGO_URL.replace(/\/\/[^@/]*@/, '//***:***@')})`);
    const count = await Account.countDocuments();
    if (count === 0) {
      try {
        console.log('[DB] ' + (await importLegacySqlite()));
      } catch (error) {
        console.log('[DB] legacy import failed (continuing with empty DB): ' + (error && error.message));
      }
    } else {
      console.log(`[DB] accounts collection already holds ${count} documents, skipping legacy import`);
    }
  })
  .catch((error) => {
    console.log('[DB] MongoDB connection FAILED: ' + (error && error.message));
    console.log('[DB] Auth/registration calls will fail until MongoDB is reachable.');
    if (process.env.MSP2016_HTTP_ONLY === '1' || process.env.RENDER) { console.error('FATAL: refusing to run without MongoDB.'); process.exit(1); }
  });



  const ADMIN_WRITABLE = new Set([
    'username', 'money', 'diamonds', 'fame', 'level', 'gender', 'skinSwf',
    'vipTier', 'totalVipDays', 'friendCountVip', 'profileViews', 'membershipTimeout', 'moderator',
    'banned', 'warned',
    'lockedUntil', 'lockedText', 'lockedIsExtra', 'behaviourStatus', 'badWordCount', 'deleted',
  ]);

async function updateAccountFields(actorId, fields) {
  const set = {};
  for (const [k, v] of Object.entries(fields || {})) {
    if (!ADMIN_WRITABLE.has(k)) continue;
    if (['money', 'diamonds', 'fame', 'level', 'vipTier', 'totalVipDays', 'friendCountVip', 'profileViews',
      'lockedIsExtra', 'behaviourStatus', 'badWordCount'].includes(k)) {
      const n = Number(v);
      if (Number.isFinite(n)) set[k] = n;
    } else if (k === 'username') {
      const s = String(v || '').trim();
      if (s) {
        set[k] = s;

        set.usernameLower = s.toLowerCase();
      }
      } else if (k === 'moderator') {
        set[k] = Number(v) ? 1 : 0;
      } else if (k === 'banned' || k === 'warned' || k === 'deleted') {
        set[k] = !!v;
      } else {
      set[k] = v === null || v === undefined ? '' : String(v);
    }
  }
  if (Object.keys(set).length === 0) return findAccountByActorId(actorId);
  await Account.updateOne({ actorId: Number(actorId) }, { $set: set });
  return findAccountByActorId(actorId);
}

async function searchAccounts(q, limit = 60) {
  const text = String(q || '').trim();
  const lim = Math.min(200, Math.max(1, Number(limit) || 60));
  const projection = { _id: 0, actorId: 1, username: 1, level: 1, money: 1, diamonds: 1, fame: 1, vipTier: 1, totalVipDays: 1, friendCountVip: 1, membershipTimeout: 1, moderator: 1, lastLogin: 1 };

  const asId = /^\d+$/.test(text) ? Number(text) : null;
  const filter = asId !== null
    ? { $or: [{ actorId: asId }, { usernameLower: text.toLowerCase() }] }
    : text
      ? { usernameLower: { $regex: `^${text.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}` } }
      : {};
  const rows = await Account.find(filter, projection).sort({ actorId: 1 }).limit(lim).lean();
  return rows;
}

async function listRelationships(limit = 300) {
  return Relationship.find({}, { _id: 0 }).sort({ updatedAt: -1 })
    .limit(Math.min(500, Math.max(1, Number(limit) || 300))).lean();
}

async function listTickets(limit = 100) {
  return Ticket.find({}, { _id: 0, ticket: 1, actorId: 1, createdAt: 1 }).sort({ createdAt: -1 })
    .limit(Math.min(300, Math.max(1, Number(limit) || 100))).lean();
}

async function listSnapshotsMeta(limit = 300) {
  return Snapshot.find({}, { _id: 0, actorId: 1, type: 1, createdAt: 1 }).sort({ createdAt: -1 })
    .limit(Math.min(500, Math.max(1, Number(limit) || 300))).lean();
}



async function userDetailCounts(actorId) {
  const id = Number(actorId);
  const [friends, looks, snapshots, wallposts, clothes] = await Promise.all([
    countFriends(id).catch(() => 0),
    Look.countDocuments({ $or: [{ actorId: id }, { creatorId: id }] }).catch(() => 0),
    Snapshot.countDocuments({ actorId: id }).catch(() => 0),
    WallPost.countDocuments({ $or: [{ actorId: id }, { wallActorId: id }] }).catch(() => 0),
    getClothesForActor(id).catch(() => []),
  ]);
  return {
    friends, looks, snapshots, wallposts,
    clothes: Array.isArray(clothes) ? clothes.length : 0,
  };
}



async function listAllLooks(limit = 50) {
  return Look.find({}).sort({ lookId: -1 })
    .limit(Math.min(200, Math.max(1, Number(limit) || 50))).lean();
}


async function deleteLook(lookId) {
  const id = Number(lookId);
  if (!Number.isFinite(id)) return false;
  const [l, b] = await Promise.all([
    Look.deleteOne({ lookId: id }),
    LookBlob.deleteMany({ lookId: id }),
  ]);
  return (l.deletedCount || 0) + (b.deletedCount || 0) > 0;
}


async function listRecentWallPosts(limit = 50) {
  const rows = await WallPost.find({}).sort({ createdAt: -1 })
    .limit(Math.min(200, Math.max(1, Number(limit) || 50))).lean();
  const ids = [...new Set(rows.flatMap((r) => [r.actorId, r.wallActorId]).map(Number).filter(Number.isFinite))];
  const accts = await Account.find({ actorId: { $in: ids } }).lean();
  const names = {};
  for (const a of accts) names[Number(a.actorId)] = a.username;
  return rows.map((r) => ({
    wallPostId: r.wallPostId,
    actorId: r.actorId,
    author: names[Number(r.actorId)] || ('#' + r.actorId),
    wallActorId: r.wallActorId,
    wallOwner: names[Number(r.wallActorId)] || ('#' + r.wallActorId),
    message: r.message,
    createdAt: r.createdAt,
  }));
}



async function topAutographs(limit = 25) {
  return Account.find({ autographsReceived: { $gt: 0 } })
    .sort({ autographsReceived: -1 })
    .limit(Math.min(100, Math.max(1, Number(limit) || 25)))
    .lean()
    .then((rows) => rows.map((a) => ({
      actorId: a.actorId,
      username: a.username,
      given: a.autographsGiven || 0,
      received: a.autographsReceived || 0,
    })));
}




async function latestSnapshotImage(actorId, preferCategory) {
  const rows = await Snapshot.find({ actorId: Number(actorId) })
    .sort({ createdAt: -1 }).limit(10).lean();
  const toBuf = (v) => {
    if (!v) return null;
    if (Buffer.isBuffer(v)) return v.length > 100 ? v : null;

    if (Buffer.isBuffer(v.buffer)) return v.buffer.length > 100 ? v.buffer : null;
    return null;
  };
  const want = String(preferCategory || 'moviestar');
  for (const r of rows) {
    if (r.category === want) {
      const b = toBuf(r.data);
      if (b) return b;
    }
  }
  for (const r of rows) {
    const b = toBuf(r.data);
    if (b) return b;
  }
  return null;
}

async function adminCounts() {
  const [accounts, relationships, wallposts, tickets, snapshots, looks] = await Promise.all([
    Account.countDocuments(), Relationship.countDocuments(), WallPost.countDocuments(),
    Ticket.countDocuments(), Snapshot.countDocuments(), Look.countDocuments(),
  ]);
  return { accounts, relationships, wallposts, tickets, snapshots, looks };
}



async function adminStats() {
  const counts = await adminCounts();
  const [moneyAgg, vipCount, bannedCount, top] = await Promise.all([
    Account.aggregate([
      { $group: { _id: null, money: { $sum: '$money' }, diamonds: { $sum: '$diamonds' }, fame: { $sum: '$fame' } } },
    ]),
    Account.countDocuments({ vipTier: { $gt: 0 } }),
    Account.countDocuments({ banned: true }),
    Account.findOne({}).sort({ fame: -1 }).lean(),
  ]);
  const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const recentTickets = await Ticket.find({ createdAt: { $gte: since } }).lean();
  const online = new Set(recentTickets.map((t) => Number(t.actorId)).filter(Number.isFinite)).size;
  const econ = moneyAgg[0] || {};



  let fameProgress = { username: null, fame: 0, level: 0, pct: 0 };
  if (top) {
    const fame = Number(top.fame) || 0;
    const level = Number.isFinite(Number(top.level)) ? Number(top.level) : levelForFame(fame);
    const lo = LEVEL_FAME_THRESHOLDS[level] || 0;
    const hi = LEVEL_FAME_THRESHOLDS[level + 1];
    const pct = hi && hi > lo ? Math.min(100, Math.max(0, ((fame - lo) / (hi - lo)) * 100)) : 100;
    fameProgress = { username: top.username, fame, level, pct: Math.round(pct * 10) / 10 };
  }
  return {
    ...counts,
    totalMoney: Number(econ.money) || 0,
    totalDiamonds: Number(econ.diamonds) || 0,
    totalFame: Number(econ.fame) || 0,
    vipCount,
    bannedCount,
    onlineNow: online,
    fameProgress,
  };
}





const catalogItemSchema = new mongoose.Schema(
  {
    kind: { type: String, required: true },
    id: { type: Number, required: true },
    name: { type: String, default: '' },
    swf: { type: String, default: '' },
    filename: { type: String, default: '' },
    categoryId: { type: Number, default: 0 },
    price: { type: Number, default: 100 },
    diamondsPrice: { type: Number, default: 0 },


    vip: { type: Number, default: 0 },
    shopId: { type: Number, default: 0 },
    skinId: { type: Number, default: 0 },
    regNewUser: { type: Number, default: 3 },
    dragonBone: { type: Boolean, default: false },

    defaultColors: { type: String, default: '' },
      hidden: { type: Boolean, default: false },
      uploaded: { type: Boolean, default: false },




      showInRegister: { type: Boolean, default: false },
      updatedAt: { type: String, default: '' },
    },
    { collection: 'catalog_items' }
  );
  catalogItemSchema.index({ kind: 1, id: 1 }, { unique: true });

const CatalogItem = mongoose.models.CatalogItem || mongoose.model('CatalogItem', catalogItemSchema);

async function listCatalogItems(kind) {
  const filter = kind ? { kind: String(kind) } : {};
  return CatalogItem.find(filter).lean();
}

async function upsertCatalogItem(item) {
  const doc = await CatalogItem.findOneAndUpdate(
    { kind: item.kind, id: Number(item.id) },
    { $set: Object.assign({}, item, { id: Number(item.id), updatedAt: new Date().toISOString() }) },
    { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true },
  ).lean();
  return doc;
}

async function deleteCatalogItem(kind, id) {
  const res = await CatalogItem.deleteOne({ kind: String(kind), id: Number(id) });
  return res.deletedCount;
}

async function countCatalogItems() {
  return CatalogItem.countDocuments();
}


async function seedCatalogItemsIfEmpty(rows) {
  const n = await CatalogItem.countDocuments();
  if (n > 0) return 0;
  if (!Array.isArray(rows) || rows.length === 0) return 0;
  await CatalogItem.insertMany(rows);
  return rows.length;
}



const clickItemSchema = new mongoose.Schema({
  clickItemId: { type: Number, required: true },
  name: { type: String, default: '' },
  description: { type: String, default: '' },
  swf: { type: String, default: '' },
  price: { type: Number, default: 1000 },
  diamondsPrice: { type: Number, default: 0 },
  maxStage: { type: Number, default: 1 },
  themeId: { type: Number, default: 0 },
  discount: { type: Number, default: 0 },
  uploaded: { type: Boolean, default: false },
  updatedAt: { type: String, default: '' },
}, { collection: 'click_items' });
clickItemSchema.index({ clickItemId: 1 }, { unique: true });
const ClickItem = mongoose.models.ClickItem || mongoose.model('ClickItem', clickItemSchema);


const actorClickItemSchema = new mongoose.Schema({
  actorClickItemRelId: { type: Number, required: true },
  actorId: { type: Number, required: true },
  clickItemId: { type: Number, required: true },
  name: { type: String, default: '' },
  stage: { type: Number, default: 1 },
  foodPoints: { type: Number, default: 0 },
  playPoints: { type: Number, default: 0 },
  x: { type: Number, default: 0 },
  y: { type: Number, default: 0 },
  atHotelUntil: { type: Date, default: () => new Date(0) },
  lastFeedTime: { type: Date, default: () => new Date(0) },
  lastWashTime: { type: Date, default: () => new Date(0) },
  updatedAt: { type: String, default: '' },
}, { collection: 'actor_click_items' });
actorClickItemSchema.index({ actorClickItemRelId: 1 }, { unique: true });
actorClickItemSchema.index({ actorId: 1 });
const ActorClickItem = mongoose.models.ActorClickItem
  || mongoose.model('ActorClickItem', actorClickItemSchema);
















const actorBonsterSchema = new mongoose.Schema({
  actorBonsterRelId: { type: Number, required: true },
  actorId: { type: Number, required: true },
  bonsterId: { type: Number, required: true },
  name: { type: String, default: '' },
  evolutionStage: { type: Number, default: 0 },
  level: { type: Number, default: 1 },
  experience: { type: Number, default: 0 },
  personality: { type: Number, default: 0 },
  foodPoints: { type: Number, default: 100 },
  washPoints: { type: Number, default: 100 },
  playPoints: { type: Number, default: 100 },
  lastFeedTime: { type: Date, default: () => new Date(0) },
  lastWashTime: { type: Date, default: () => new Date(0) },
  lastPlayTime: { type: Date, default: () => new Date(0) },
  atHotelUntil: { type: Date, default: () => new Date(0) },
  myRoomX: { type: Number, default: 0 },
  myRoomY: { type: Number, default: 0 },
  isInMyRoom: { type: Boolean, default: false },
  updatedAt: { type: String, default: '' },
}, { collection: 'actor_bonsters' });
actorBonsterSchema.index({ actorBonsterRelId: 1 }, { unique: true });
actorBonsterSchema.index({ actorId: 1 });
const ActorBonster = mongoose.models.ActorBonster
  || mongoose.model('ActorBonster', actorBonsterSchema);





async function nextActorBonsterRelId() {
  for (let i = 0; i < 50; i += 1) {
    const id = await nextSeq('actorBonsterRelId', 1);
    if (!(await ActorBonster.exists({ actorBonsterRelId: id }))) return id;
  }
  const top = await ActorBonster.findOne({}).sort({ actorBonsterRelId: -1 })
    .select('actorBonsterRelId').lean();
  return (Number(top && top.actorBonsterRelId) || 0) + 1;
}

async function listActorBonsters(actorId) {
  return ActorBonster.find({ actorId: Number(actorId) }).sort({ actorBonsterRelId: 1 }).lean();
}

async function getActorBonster(relId) {
  return ActorBonster.findOne({ actorBonsterRelId: Number(relId) }).lean();
}

async function createActorBonster(actorId, bonsterId, fields = {}) {
  const doc = Object.assign({
    actorBonsterRelId: await nextActorBonsterRelId(),
    actorId: Number(actorId),
    bonsterId: Number(bonsterId),
  }, fields, { updatedAt: new Date().toISOString() });
  return ActorBonster.findOneAndUpdate({ actorBonsterRelId: doc.actorBonsterRelId },
    { $set: doc }, { upsert: true, setDefaultsOnInsert: true, returnDocument: 'after' }).lean();
}

const BONSTER_FIELDS = ['name', 'evolutionStage', 'level', 'experience', 'personality',
  'foodPoints', 'washPoints', 'playPoints', 'lastFeedTime', 'lastWashTime', 'lastPlayTime',
  'atHotelUntil', 'myRoomX', 'myRoomY', 'isInMyRoom'];

async function updateActorBonster(relId, fields) {
  const patch = {};
  for (const k of BONSTER_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(fields, k)) patch[k] = fields[k];
  }
  patch.updatedAt = new Date().toISOString();
  return ActorBonster.findOneAndUpdate({ actorBonsterRelId: Number(relId) },
    { $set: patch }, { returnDocument: 'after' }).lean();
}






async function backfillActorBonsters(actorId) {
  const owned = await getOwnedBonsterIds(actorId);
  if (owned.length === 0) return [];
  const existing = await ActorBonster.countDocuments({ actorId: Number(actorId) });
  if (existing > 0) return listActorBonsters(actorId);
  for (const bonsterId of owned) {
    await createActorBonster(actorId, bonsterId, { evolutionStage: 1 });
  }
  console.log(`[BONSTER] backfill actor=${actorId}: ${owned.length} pet(s) from the old id list`);
  return listActorBonsters(actorId);
}




const animationSchema = new mongoose.Schema({
  animationId: { type: Number, required: true },
  name: { type: String, default: '' },
  frameLabel: { type: String, required: true },
  animationCategoryId: { type: Number, default: 23 },
  price: { type: Number, default: 100 },
  diamondsPrice: { type: Number, default: 0 },
  level: { type: Number, default: 1 },
  levelId: { type: Number, default: 1 },
  vip: { type: Number, default: -1 },
  isLoop: { type: Boolean, default: true },
  givenFreeToUsers: { type: Boolean, default: false },
  uploaded: { type: Boolean, default: false },
  updatedAt: { type: String, default: '' },
}, { collection: 'animations' });
animationSchema.index({ animationId: 1 }, { unique: true });
const Animation = mongoose.models.Animation || mongoose.model('Animation', animationSchema);

const actorAnimationSchema = new mongoose.Schema({
  actorAnimationRelId: { type: Number, required: true },
  actorId: { type: Number, required: true },
  animationId: { type: Number, required: true },
  updatedAt: { type: String, default: '' },
}, { collection: 'actor_animations' });
actorAnimationSchema.index({ actorAnimationRelId: 1 }, { unique: true });
actorAnimationSchema.index({ actorId: 1 });
const ActorAnimation = mongoose.models.ActorAnimation
  || mongoose.model('ActorAnimation', actorAnimationSchema);

async function listClickItems() { return ClickItem.find({}).sort({ clickItemId: 1 }).lean(); }
async function upsertClickItem(doc) {
  return ClickItem.findOneAndUpdate({ clickItemId: Number(doc.clickItemId) },
    { $set: Object.assign({}, doc, { updatedAt: new Date().toISOString() }) },
    { upsert: true, setDefaultsOnInsert: true, returnDocument: 'after' }).lean();
}
async function deleteClickItem(id) { return (await ClickItem.deleteOne({ clickItemId: Number(id) })).deletedCount; }

async function listActorClickItems(actorId) {
  return ActorClickItem.find({ actorId: Number(actorId) }).sort({ actorClickItemRelId: 1 }).lean();
}
async function getActorClickItem(relId) {
  return ActorClickItem.findOne({ actorClickItemRelId: Number(relId) }).lean();
}
async function grantClickItem(actorId, clickItemId, fields = {}) {
  const n = await nextSeq('actorClickItemRelId', 100000);
  const doc = Object.assign({
    actorClickItemRelId: n,
    actorId: Number(actorId),
    clickItemId: Number(clickItemId),
    stage: 1,
  }, fields, { updatedAt: new Date().toISOString() });
  const res = await ActorClickItem.findOneAndUpdate({ actorClickItemRelId: doc.actorClickItemRelId },
    { $set: doc }, { upsert: true, setDefaultsOnInsert: true, returnDocument: 'after' }).lean();
  return res;
}
async function updateActorClickItem(relId, fields) {
  const patch = {};
  for (const k of ['name', 'stage', 'foodPoints', 'playPoints', 'x', 'y', 'atHotelUntil',
    'lastFeedTime', 'lastWashTime']) {
    if (Object.prototype.hasOwnProperty.call(fields, k)) patch[k] = fields[k];
  }
  const res = await ActorClickItem.findOneAndUpdate({ actorClickItemRelId: Number(relId) },
    { $set: patch }, { returnDocument: 'after' }).lean();
  return res;
}
async function deleteActorClickItem(relId) {
  return (await ActorClickItem.deleteOne({ actorClickItemRelId: Number(relId) })).deletedCount;
}

async function listAnimations() { return Animation.find({}).sort({ animationId: 1 }).lean(); }

async function ensureAnimationCatalog() {
  const fs = require('fs');
  const path = require('path');
  const dir = path.join(__dirname, '..', 'public', 'swf', 'animations');
  let files = [];
  try {
    files = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.swf'));
  } catch { return 0; }
  const existing = new Set((await Animation.find({}).lean()).map((a) => String(a.frameLabel)));
  let added = 0;
  for (const f of files) {
    const frameLabel = f.replace(/\.swf$/i, '');
    if (existing.has(frameLabel)) continue;
    const ids = await Animation.find({}).sort({ animationId: -1 }).limit(1).lean();
    const nextId = ids.length ? Number(ids[0].animationId) + 1 : 1000;
    const pretty = frameLabel.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim() || frameLabel;
    const name = pretty.charAt(0).toUpperCase() + pretty.slice(1);
    await Animation.create({
      animationId: nextId, name, frameLabel, animationCategoryId: 23,
      price: 100, diamondsPrice: 0, level: 1, levelId: 1, vip: -1,
      isLoop: true, givenFreeToUsers: false, uploaded: false,
      updatedAt: new Date().toISOString(),
    });
    existing.add(frameLabel);
    added++;
  }
  if (added) console.log(`[ANIM] seeded ${added} animation(s) from disk`);
  await ensureAnimationSnapshots();
  return added;
}


async function ensureAnimationSnapshots() {
  const fs = require('fs');
  const path = require('path');
  const dir = path.join(__dirname, '..', 'public', 'swf', 'animations');
  const tile = path.join(dir, '_tile.png');
  let tileBuf = null;
  try { tileBuf = fs.readFileSync(tile); } catch { return 0; }
  const anims = await Animation.find({}).lean();
  let filled = 0;
  for (const a of anims) {
    for (const pre of ['m_', 'f_']) {
      const p = path.join(dir, pre + a.frameLabel + '.png');
      if (!fs.existsSync(p)) {
        fs.writeFileSync(p, tileBuf);
        filled++;
      }
    }
  }
  if (filled) console.log(`[ANIM] backfilled ${filled} missing snapshot(s) with the tile`);
  return filled;
}
async function upsertAnimation(doc) {
  return Animation.findOneAndUpdate({ animationId: Number(doc.animationId) },
    { $set: Object.assign({}, doc, { updatedAt: new Date().toISOString() }) },
    { upsert: true, setDefaultsOnInsert: true, returnDocument: 'after' }).lean();
}
async function deleteAnimation(id) { return (await Animation.deleteOne({ animationId: Number(id) })).deletedCount; }
async function listActorAnimations(actorId) {
  return ActorAnimation.find({ actorId: Number(actorId) }).sort({ actorAnimationRelId: 1 }).lean();
}
async function grantAnimation(actorId, animationId) {
  const n = await nextSeq('actorAnimationRelId', 100000);
  return ActorAnimation.findOneAndUpdate({ actorAnimationRelId: n },
    { $set: { actorAnimationRelId: n, actorId: Number(actorId), animationId: Number(animationId), updatedAt: new Date().toISOString() } },
    { upsert: true, setDefaultsOnInsert: true, returnDocument: 'after' }).lean();
}
async function deleteActorAnimation(relId) {
  return (await ActorAnimation.deleteOne({ actorAnimationRelId: Number(relId) })).deletedCount;
}







const backgroundSchema = new mongoose.Schema({
  backgroundId: { type: Number, required: true },
  name: { type: String, default: '' },
  url: { type: String, required: true },
  backgroundCategoryId: { type: Number, default: 0 },
  price: { type: Number, default: 0 },
  diamondsPrice: { type: Number, default: 0 },
  level: { type: Number, default: 1 },
  vip: { type: Number, default: -1 },
  discount: { type: Number, default: 0 },
  themeId: { type: Number, default: 0 },
  tagId: { type: Number, default: 0 },
  deleted: { type: Number, default: 0 },
  isNew: { type: Number, default: 0 },
  uploaded: { type: Boolean, default: false },
  updatedAt: { type: String, default: '' },
}, { collection: 'backgrounds' });
backgroundSchema.index({ backgroundId: 1 }, { unique: true });
const Background = mongoose.models.Background || mongoose.model('Background', backgroundSchema);

const actorBackgroundSchema = new mongoose.Schema({
  actorBackgroundRelId: { type: Number, required: true },
  actorId: { type: Number, required: true },
  backgroundId: { type: Number, required: true },
  updatedAt: { type: String, default: '' },
}, { collection: 'actor_backgrounds' });
actorBackgroundSchema.index({ actorBackgroundRelId: 1 }, { unique: true });
actorBackgroundSchema.index({ actorId: 1 });
const ActorBackground = mongoose.models.ActorBackground
  || mongoose.model('ActorBackground', actorBackgroundSchema);

const musicSchema = new mongoose.Schema({
  musicId: { type: Number, required: true },
  name: { type: String, default: '' },
  url: { type: String, required: true },
  musicCategoryId: { type: Number, default: 0 },
  price: { type: Number, default: 0 },
  diamondsPrice: { type: Number, default: 0 },
  level: { type: Number, default: 1 },
  vip: { type: Number, default: -1 },
  discount: { type: Number, default: 0 },
  deleted: { type: Number, default: 0 },
  isNew: { type: Number, default: 0 },
  uploaded: { type: Boolean, default: false },
  updatedAt: { type: String, default: '' },
}, { collection: 'music' });
musicSchema.index({ musicId: 1 }, { unique: true });
const Music = mongoose.models.Music || mongoose.model('Music', musicSchema);

const actorMusicSchema = new mongoose.Schema({
  actorMusicRelId: { type: Number, required: true },
  actorId: { type: Number, required: true },
  musicId: { type: Number, required: true },
  updatedAt: { type: String, default: '' },
}, { collection: 'actor_music' });
actorMusicSchema.index({ actorMusicRelId: 1 }, { unique: true });
actorMusicSchema.index({ actorId: 1 });
const ActorMusic = mongoose.models.ActorMusic || mongoose.model('ActorMusic', actorMusicSchema);






const FILE_CATALOGS = {




  background: {
    dir: 'backgrounds', exts: ['.swf', '.jpg', '.jpeg', '.png'], idField: 'backgroundId',
    categoryField: 'backgroundCategoryId', startId: 5000, model: () => Background,
  },
  music: {
    dir: 'music', exts: ['.mp3'], idField: 'musicId',
    categoryField: 'musicCategoryId', startId: 7000, model: () => Music,
  },
};
async function ensureFileCatalog(kind) {
  const fs = require('fs');
  const path = require('path');
  const spec = FILE_CATALOGS[kind];
  const dir = path.join(__dirname, '..', 'public', spec.dir);
  const matched = [];
  try {
    for (const f of fs.readdirSync(dir)) {
      const ext = spec.exts.find((e) => f.toLowerCase().endsWith(e));
      if (ext) matched.push({ file: f, ext });
    }
  } catch { return 0; }
  const model = spec.model();
  const known = new Set((await model.find({}).lean()).map((r) => String(r.url).toLowerCase()));
  let added = 0;
  for (const { file: f, ext } of matched) {
    if (known.has(f.toLowerCase())) continue;
    const label = f.slice(0, -ext.length);
    const pretty = label.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim() || label;
    const doc = {
      name: pretty.charAt(0).toUpperCase() + pretty.slice(1),
      url: f,
      price: 100,
      level: 1,
      updatedAt: new Date().toISOString(),
    };
    doc[spec.idField] = await nextSeq(spec.idField, spec.startId);
    doc[spec.categoryField] = 0;
    await model.create(doc);
    known.add(f.toLowerCase());
    added++;
  }
  if (added) console.log(`[${kind}] seeded ${added} ${kind}(s) from public/${spec.dir}`);
  return added;
}
async function ensureBackgroundCatalog() { return ensureFileCatalog('background'); }
async function ensureMusicCatalog() { return ensureFileCatalog('music'); }




async function ensureBackgroundSnapshots() {
  const fs = require('fs');
  const path = require('path');
  const dir = path.join(__dirname, '..', 'public', 'backgrounds', 'snapshots');
  let tileBuf = null;
  try {
    tileBuf = fs.readFileSync(path.join(__dirname, '..', 'public', 'swf', 'animations', '_tile.png'));
  } catch { return 0; }
  try { fs.mkdirSync(dir, { recursive: true }); } catch { return 0; }
  let filled = 0;
  for (const b of await Background.find({}).lean()) {
    const p = path.join(dir, `${Number(b.backgroundId)}.png`);
    if (!fs.existsSync(p)) {
      fs.writeFileSync(p, tileBuf);
      filled++;
    }
  }
  if (filled) console.log(`[background] backfilled ${filled} missing snapshot(s) with the tile`);
  return filled;
}

async function listBackgrounds() { return Background.find({}).sort({ backgroundId: 1 }).lean(); }
async function upsertBackground(doc) {
  return Background.findOneAndUpdate({ backgroundId: Number(doc.backgroundId) },
    { $set: Object.assign({}, doc, { updatedAt: new Date().toISOString() }) },
    { upsert: true, setDefaultsOnInsert: true, returnDocument: 'after' }).lean();
}
async function deleteBackground(id) { return (await Background.deleteOne({ backgroundId: Number(id) })).deletedCount; }
async function listActorBackgrounds(actorId) {
  return ActorBackground.find({ actorId: Number(actorId) }).sort({ actorBackgroundRelId: 1 }).lean();
}
async function grantBackground(actorId, backgroundId) {
  const n = await nextSeq('actorBackgroundRelId', 200000);
  return ActorBackground.findOneAndUpdate({ actorBackgroundRelId: n },
    { $set: { actorBackgroundRelId: n, actorId: Number(actorId), backgroundId: Number(backgroundId), updatedAt: new Date().toISOString() } },
    { upsert: true, setDefaultsOnInsert: true, returnDocument: 'after' }).lean();
}


async function deleteActorBackground(relId) {
  return (await ActorBackground.deleteOne({ actorBackgroundRelId: Number(relId) })).deletedCount;
}

async function listMusic() { return Music.find({}).sort({ musicId: 1 }).lean(); }
async function upsertMusic(doc) {
  return Music.findOneAndUpdate({ musicId: Number(doc.musicId) },
    { $set: Object.assign({}, doc, { updatedAt: new Date().toISOString() }) },
    { upsert: true, setDefaultsOnInsert: true, returnDocument: 'after' }).lean();
}
async function deleteMusic(id) { return (await Music.deleteOne({ musicId: Number(id) })).deletedCount; }
async function listActorMusic(actorId) {
  return ActorMusic.find({ actorId: Number(actorId) }).sort({ actorMusicRelId: 1 }).lean();
}
async function grantMusic(actorId, musicId) {
  const n = await nextSeq('actorMusicRelId', 300000);
  return ActorMusic.findOneAndUpdate({ actorMusicRelId: n },
    { $set: { actorMusicRelId: n, actorId: Number(actorId), musicId: Number(musicId), updatedAt: new Date().toISOString() } },
    { upsert: true, setDefaultsOnInsert: true, returnDocument: 'after' }).lean();
}











const vipCertificateSchema = new mongoose.Schema({
  certificateId: { type: Number, required: true },
  giverActorId: { type: Number, required: true },
  receiverActorId: { type: Number, default: 0 },
  durationInDays: { type: Number, default: 365 },





  contentId: { type: String, default: '' },
  vipTier: { type: Number, default: 0 },
  starCoins: { type: Number, default: 0 },
  diamonds: { type: Number, default: 0 },
  status: { type: Number, default: 0 },
  message: { type: String, default: '' },
  wrappingColor: { type: String, default: '' },
  createdAt: { type: String, default: '' },
  giftedAt: { type: String, default: '' },
  finalizedAt: { type: String, default: '' },
}, { collection: 'vip_certificates' });
vipCertificateSchema.index({ certificateId: 1 }, { unique: true });
vipCertificateSchema.index({ giverActorId: 1, status: 1 });
vipCertificateSchema.index({ receiverActorId: 1, status: 1 });
const VipCertificate = mongoose.models.VipCertificate
  || mongoose.model('VipCertificate', vipCertificateSchema);

const VIP_CERT_GIVABLE = 0;
const VIP_CERT_OFFERED = 1;
const VIP_CERT_REDEEMED = 2;
const VIP_CERT_REJECTED = 3;



async function createVipCertificate(giverActorId, pack) {
  const id = await nextSeq('certificateId', 500000);
  const now = new Date().toISOString();
  return VipCertificate.findOneAndUpdate({ certificateId: id }, {
    $set: {
      certificateId: id,
      giverActorId: Number(giverActorId),
      receiverActorId: 0,
      durationInDays: Number(pack && pack.DaysVip) || 365,
      contentId: String((pack && pack.ContentId) || ''),
      vipTier: Number(pack && pack.VipTier) || 0,
      starCoins: Number(pack && pack.StarCoins) || 0,
      diamonds: Number(pack && pack.Diamonds) || 0,
      status: VIP_CERT_GIVABLE,
      message: '',
      wrappingColor: '',
      createdAt: now,
      giftedAt: '',
      finalizedAt: '',
    },
  }, { upsert: true, setDefaultsOnInsert: true, returnDocument: 'after' }).lean();
}


async function listVipCertificatesGiven(actorId, status) {
  return VipCertificate.find({ giverActorId: Number(actorId), status: Number(status) })
    .sort({ certificateId: 1 }).lean();
}




async function listVipCertificatesReceived(actorId, status) {
  const filter = { receiverActorId: Number(actorId) };
  if (status !== undefined && status !== null) filter.status = Number(status);
  return VipCertificate.find(filter).sort({ certificateId: 1 }).lean();
}

async function getVipCertificate(certificateId) {
  return VipCertificate.findOne({ certificateId: Number(certificateId) }).lean();
}

async function countUnredeemedVipCertificates(actorId) {
  return VipCertificate.countDocuments({
    receiverActorId: Number(actorId), status: VIP_CERT_OFFERED,
  });
}

async function giveVipCertificate(certificateId, receiverActorId, message, wrappingColor) {
  const cert = await getVipCertificate(certificateId);
  if (!cert || cert.status !== VIP_CERT_GIVABLE) return null;
  const now = new Date().toISOString();
  return VipCertificate.findOneAndUpdate({ certificateId: Number(certificateId) }, {
    $set: {
      status: VIP_CERT_OFFERED,
      receiverActorId: Number(receiverActorId),
      message: String(message || ''),
      wrappingColor: String(wrappingColor || ''),
      giftedAt: now,
    },
  }, { returnDocument: 'after', new: true }).lean();
}




async function redeemVipCertificate(certificateId, actorId) {
  const cert = await getVipCertificate(certificateId);
  if (!cert || cert.status !== VIP_CERT_OFFERED) return null;
  if (Number(cert.receiverActorId) !== Number(actorId)) return null;
  const now = new Date().toISOString();
  return VipCertificate.findOneAndUpdate({ certificateId: Number(certificateId) }, {
    $set: { status: VIP_CERT_REDEEMED, finalizedAt: now },
  }, { returnDocument: 'after', new: true }).lean();
}

async function rejectVipCertificate(certificateId, actorId) {
  const cert = await getVipCertificate(certificateId);
  if (!cert || cert.status !== VIP_CERT_OFFERED) return null;
  if (Number(cert.receiverActorId) !== Number(actorId)) return null;
  const now = new Date().toISOString();
  return VipCertificate.findOneAndUpdate({ certificateId: Number(certificateId) }, {
    $set: { status: VIP_CERT_REJECTED, finalizedAt: now },
  }, { returnDocument: 'after', new: true }).lean();
}













const giftSchema = new mongoose.Schema({
  giftId: { type: Number, required: true },
  giverActorId: { type: Number, required: true },
  receiverActorId: { type: Number, required: true },
  giftCategory: { type: Number, default: 1 },
  clothesId: { type: Number, default: 0 },
  color: { type: String, default: '' },
  backgroundId: { type: Number, default: 0 },
  animationId: { type: Number, default: 0 },
  swf: { type: String, default: '' },
  wrappingSwf: { type: String, default: '' },
  clothesCategoryId: { type: Number, default: 0 },
  clothesName: { type: String, default: '' },
  price: { type: Number, default: 0 },
  diamondsPrice: { type: Number, default: 0 },
  vip: { type: Number, default: 0 },
  shopId: { type: Number, default: 0 },
  giftType: { type: Number, default: 0 },
  linkedGiftId: { type: Number, default: 0 },
  message: { type: String, default: '' },
  wrappingColor: { type: String, default: '' },
  state: { type: Number, default: 0 },
  createdAt: { type: String, default: '' },
  openedAt: { type: String, default: '' },
}, { collection: 'gifts' });
giftSchema.index({ giftId: 1 }, { unique: true });
giftSchema.index({ receiverActorId: 1, state: 1 });
giftSchema.index({ giverActorId: 1, createdAt: 1 });
const Gift = mongoose.models.Gift || mongoose.model('Gift', giftSchema);

const GIFT_UNOPENED = 0;
const GIFT_OPENED = 1;

async function createGift(fields) {
  const giftId = await nextSeq('giftId', 700000);
  const now = new Date().toISOString();
  return Gift.findOneAndUpdate({ giftId }, {
    $set: Object.assign({
      giftId, giftCategory: 1, clothesId: 0, color: '', backgroundId: 0, animationId: 0,
      swf: '', wrappingSwf: '', clothesCategoryId: 0, clothesName: '', price: 0, diamondsPrice: 0, vip: 0, shopId: 0, giftType: 0,
      linkedGiftId: 0, message: '', wrappingColor: '', state: GIFT_UNOPENED,
      createdAt: now, openedAt: '',
    }, fields, { giftId, createdAt: now }),
  }, { upsert: true, setDefaultsOnInsert: true, returnDocument: 'after' }).lean();
}

async function getGift(giftId) {
  return Gift.findOne({ giftId: Number(giftId) }).lean();
}

async function listGiftsReceived(actorId, state) {
  const filter = { receiverActorId: Number(actorId) };
  if (state !== undefined && state !== null) filter.state = Number(state);
  return Gift.find(filter).sort({ giftId: -1 }).lean();
}

async function listGiftsGiven(actorId) {
  return Gift.find({ giverActorId: Number(actorId) }).sort({ giftId: -1 }).lean();
}




async function listGiftsBetween(actorId, peerIds, received) {
  const side = received
    ? { receiverActorId: Number(actorId), giverActorId: { $in: peerIds } }
    : { giverActorId: Number(actorId), receiverActorId: { $in: peerIds } };
  return Gift.find(Object.assign({ state: GIFT_UNOPENED }, side)).sort({ giftId: -1 }).lean();
}



async function getGiftForReturn(giftId) {
  return Gift.findOne({ giftId: Number(giftId), state: GIFT_UNOPENED }).lean();
}

async function deleteGift(giftId) {
  return (await Gift.deleteOne({ giftId: Number(giftId) })).deletedCount;
}

async function openGift(giftId, actorId) {
  const now = new Date().toISOString();
  return Gift.findOneAndUpdate(
    { giftId: Number(giftId), receiverActorId: Number(actorId), state: GIFT_UNOPENED },
    { $set: { state: GIFT_OPENED, openedAt: now } },
    { returnDocument: 'after' },
  ).lean();
}




async function countGiftsGivenSince(actorId, sinceIso) {
  return Gift.countDocuments({ giverActorId: Number(actorId), createdAt: { $gte: sinceIso } });
}




const wishlistItemSchema = new mongoose.Schema({
  wishlistItemId: { type: Number, required: true },
  actorId: { type: Number, required: true },
  clothesId: { type: Number, required: true },
  color: { type: String, default: '' },
  createdAt: { type: String, default: '' },
}, { collection: 'wishlist_items' });
wishlistItemSchema.index({ wishlistItemId: 1 }, { unique: true });
wishlistItemSchema.index({ actorId: 1, clothesId: 1 }, { unique: true });
const WishlistItem = mongoose.models.WishlistItem
  || mongoose.model('WishlistItem', wishlistItemSchema);

async function addWishlistItems(actorId, clothesIds, colors) {
  const ids = (Array.isArray(clothesIds) ? clothesIds : []).map(Number);
  const tints = Array.isArray(colors) ? colors : [];
  let added = 0;
  for (let i = 0; i < ids.length; i++) {
    const clothesId = ids[i];
    if (!Number.isSafeInteger(clothesId) || clothesId <= 0) continue;
    const existing = await WishlistItem.findOne({ actorId: Number(actorId), clothesId }).lean();
    if (existing) continue;
    const wishlistItemId = await nextSeq('wishlistItemId', 800000);
    await WishlistItem.create({
      wishlistItemId,
      actorId: Number(actorId),
      clothesId,
      color: String(tints[i] === undefined ? '' : tints[i]),
      createdAt: new Date().toISOString(),
    });
    added++;
  }
  return added;
}

async function listWishlist(actorId) {
  return WishlistItem.find({ actorId: Number(actorId) }).sort({ wishlistItemId: 1 }).lean();
}



async function getWishlistItem(wishlistItemId) {
  return WishlistItem.findOne({ wishlistItemId: Number(wishlistItemId) }).lean();
}

async function removeWishlistItem(wishlistItemId) {
  return (await WishlistItem.deleteMany({ wishlistItemId: Number(wishlistItemId) })).deletedCount;
}









const blockSchema = new mongoose.Schema({
  blockId: { type: Number, required: true },
  actorId: { type: Number, required: true },
  blockedActorId: { type: Number, required: true },
  createdAt: { type: String, default: '' },
}, { collection: 'actor_blocks' });
blockSchema.index({ blockId: 1 }, { unique: true });
blockSchema.index({ actorId: 1, blockedActorId: 1 }, { unique: true });
blockSchema.index({ blockedActorId: 1 });
const ActorBlock = mongoose.models.ActorBlock || mongoose.model('ActorBlock', blockSchema);

async function blockActor(actorId, blockedActorId) {
  const who = Number(actorId);
  const whom = Number(blockedActorId);


  if (!Number.isSafeInteger(who) || who <= 0) return false;
  if (!Number.isSafeInteger(whom) || whom <= 0 || whom === who) return false;
  if (!(await findAccountByActorId(whom))) return false;
  const blockId = await nextSeq('actorBlockId', 600000);
  await ActorBlock.findOneAndUpdate({ actorId: who, blockedActorId: whom }, {
    $setOnInsert: {
      blockId, actorId: who, blockedActorId: whom, createdAt: new Date().toISOString(),
    },
  }, { upsert: true, setDefaultsOnInsert: true }).lean();
  return true;
}

async function unblockActor(actorId, blockedActorId) {
  return (await ActorBlock.deleteOne({
    actorId: Number(actorId), blockedActorId: Number(blockedActorId),
  })).deletedCount;
}



async function listBlockedBy(actorId) {
  const rows = await ActorBlock.find({ actorId: Number(actorId) }).sort({ blockId: 1 }).lean();
  return rows.map((r) => Number(r.blockedActorId));
}

async function listBlockingOf(actorId) {
  const rows = await ActorBlock.find({ blockedActorId: Number(actorId) }).sort({ blockId: 1 }).lean();
  return rows.map((r) => Number(r.actorId));
}

async function isBlockedEither(a, b) {
  const n = await ActorBlock.countDocuments({
    $or: [
      { actorId: Number(a), blockedActorId: Number(b) },
      { actorId: Number(b), blockedActorId: Number(a) },
    ],
  });
  return n > 0;
}





async function listModeratorActorIds() {
  const rows = await Account.find({ moderator: { $gt: 0 } }, { actorId: 1 }).lean();
  return rows.map((r) => Number(r.actorId));
}





const reportSchema = new mongoose.Schema({
  reportId: { type: Number, required: true },
  complainerActorId: { type: Number, required: true },
  reportedActorId: { type: Number, default: 0 },
  entityType: { type: Number, default: 0 },
  entityId: { type: Number, default: 0 },
  categoryId: { type: Number, default: 0 },
  comment: { type: String, default: '' },
  reportedDate: { type: String, default: '' },
  handledDate: { type: String, default: '' },
  handledByActorId: { type: Number, default: 0 },
  handledStatus: { type: Number, default: 0 },
  conclusion: { type: String, default: '' },
}, { collection: 'reports' });
reportSchema.index({ reportId: 1 }, { unique: true });
reportSchema.index({ handledStatus: 1, reportedDate: -1 });
reportSchema.index({ complainerActorId: 1, entityType: 1, entityId: 1 }, { unique: true });
const Report = mongoose.models.Report || mongoose.model('Report', reportSchema);

async function addReport(fields) {
  const complainer = Number(fields.complainerActorId);
  const entityType = Number(fields.entityType) || 0;
  const entityId = Number(fields.entityId) || 0;
  if (!Number.isSafeInteger(complainer) || complainer <= 0) return null;
  const existing = await Report.findOne({ complainerActorId: complainer, entityType, entityId }).lean();
  if (existing) return existing;
  const reportId = await nextSeq('reportId', 400000);
  const now = new Date().toISOString();
  return Report.create({
    reportId,
    complainerActorId: complainer,
    reportedActorId: Number(fields.reportedActorId) || 0,
    entityType,
    entityId,
    categoryId: Number(fields.categoryId) || 0,
    comment: String(fields.comment || ''),
    reportedDate: now,
  });
}



async function listReports(onlyUnhandled, pageIndex, pageSize) {
  const filter = onlyUnhandled ? { handledStatus: 0 } : {};
  const total = await Report.countDocuments(filter);
  const rows = await Report.find(filter)
    .sort({ reportedDate: 1 })
    .skip(Math.max(0, Number(pageIndex) || 0) * Math.max(1, Number(pageSize) || 10))
    .limit(Math.max(1, Number(pageSize) || 10))
    .lean();
  return { rows, total };
}

async function markReportHandled(reportId, moderatorActorId) {
  return Report.findOneAndUpdate(
    { reportId: Number(reportId) },
    { $set: { handledStatus: 1, handledDate: new Date().toISOString(), handledByActorId: Number(moderatorActorId) || 0 } },
    { returnDocument: 'after' },
  ).lean();
}




async function reportOverview() {
  const rows = await Report.aggregate([
    { $match: { handledStatus: 0 } },
    { $group: { _id: '$categoryId', amount: { $sum: 1 }, oldest: { $min: '$reportedDate' } } },
    { $sort: { amount: -1 } },
  ]);
  return rows.map((r) => ({
    categoryId: Number(r._id) || 0,
    amount: Number(r.amount) || 0,
    oldest: r.oldest ? new Date(r.oldest) : new Date(),
  }));
}




async function lockAccount(actorId, days, text, isExtra) {
  const until = new Date(Date.now() + Math.max(0, Number(days) || 0) * 86400000);
  await Account.updateOne({ actorId: Number(actorId) }, {
    $set: {
      lockedUntil: until.toISOString(),
      lockedText: String(text || ''),
      lockedIsExtra: Number(isExtra) || 0,
    },
  });
  return findAccountByActorId(actorId);
}

async function unlockAccount(actorId) {
  await Account.updateOne({ actorId: Number(actorId) }, {
    $set: { lockedUntil: '', lockedText: '', lockedIsExtra: 0 },
  });
  return findAccountByActorId(actorId);
}






function lockState(row) {
  const until = row && row.lockedUntil ? new Date(row.lockedUntil).getTime() : 0;
  const now = Date.now();
  return {
    untilMs: Number.isFinite(until) ? until : 0,
    isLocked: Number.isFinite(until) && until > now,
    secondsUntil: Number.isFinite(until) ? Math.max(0, Math.round((until - now) / 1000)) : 0,
    isDeleted: (Number(row && row.lockedIsExtra) || 0) === 1
      && Number.isFinite(until) && until > 0 && until <= now,
    text: String((row && row.lockedText) || ''),
    isExtra: Number(row && row.lockedIsExtra) || 0,
  };
}










function loginModerationStatus(row) {
  if (!row) return null;
  if (row.deleted) return { status: 'InvalidCredentials', statusDetails: '' };
  if (row.banned) {
    return {
      status: 'Blocked',
      statusDetails: singleLine(row.lockedText) || 'This account has been closed by the staff.',
    };
  }
  const lock = lockState(row);
  if (lock.isLocked) {
    return {
      status: 'LockedUntil',
      statusDetails: `${lock.secondsUntil}|${singleLine(lock.text)}|${lock.isExtra}`,
    };
  }
  if (row.forceNameChange) {
    return {
      status: 'ForceEntityChange',
      statusDetails: `${row.actor_id}|${row.actor_id}|1|${row.username}`,
    };
  }
  return null;
}



function singleLine(text) {
  return String(text || '').replace(/\|/g, ' ').replace(/[\r\n]+/g, ' ').trim();
}

async function setAccountDeleted(actorId, deleted) {
  if (deleted) return deleteAccountRow(Number(actorId));
  return undeleteAccountRow(Number(actorId));
}






async function deleteAccountRow(actorId) {
  const account = await Account.findOne({ actorId }).lean();
  if (!account) return null;
  const placeholder = await freeDeletedName(actorId, account.usernameLower);
  await Account.updateOne({ actorId }, {
    $set: {
      deleted: true,
      username: placeholder,
      usernameLower: placeholder.toLowerCase(),
      nameBeforeDeleted: account.username,


      lockedIsExtra: 1,
      lockedUntil: new Date(Date.now() - 1000).toISOString(),
      accessToken: '',
    },
  });
  return findAccountByActorId(actorId);
}



async function undeleteAccountRow(actorId) {
  const account = await Account.findOne({ actorId }).lean();
  if (!account) return null;
  const restored = String(account.nameBeforeDeleted || account.username);
  const password = randomToken().slice(0, 8);
  const salt = crypto.randomBytes(16).toString('hex');
  await Account.updateOne({ actorId }, {
    $set: {
      deleted: false,
      username: restored,
      usernameLower: restored.toLowerCase(),
      nameBeforeDeleted: '',
      lockedIsExtra: 0,
      lockedUntil: '',
      lockedText: '',
      behaviourStatus: 0,
      passwordSalt: salt,
      passwordHash: hashPassword(password, salt),
    },
  });
  return { account: await findAccountByActorId(actorId), password };
}

async function freeDeletedName(actorId, currentLower) {
  const base = `Deleted${actorId}`;
  if (!await Account.exists({ usernameLower: base.toLowerCase() })) return base;
  for (let i = 1; i < 1000; i++) {
    const candidate = `Deleted${actorId}${i}`;
    if (!await Account.exists({ usernameLower: candidate.toLowerCase() })) return candidate;
  }
  return `Deleted${Date.now()}`;
}



async function setBehaviourStatus(actorId, status, text) {
  await Account.updateOne({ actorId: Number(actorId) }, {
    $set: { behaviourStatus: Number(status) || 0, lockedText: String(text || '') },
  });
  return findAccountByActorId(actorId);
}



async function addBadWords(actorId, count) {
  await Account.updateOne({ actorId: Number(actorId) }, {
    $inc: { badWordCount: Math.max(1, Number(count) || 1) },
  });
  return findAccountByActorId(actorId);
}

async function clearBadWords(actorId) {
  await Account.updateOne({ actorId: Number(actorId) }, { $set: { badWordCount: 0 } });
  return findAccountByActorId(actorId);
}



async function renameAccount(actorId, newName) {
  const lower = String(newName || '').toLowerCase();
  if (!lower) return false;
  if (await Account.exists({ usernameLower: lower })) return false;
  const r = await Account.updateOne({ actorId: Number(actorId) }, {
    $set: { username: String(newName), usernameLower: lower },
  });
  return r.modifiedCount > 0;
}




async function accountNameTaken(name, exceptActorId) {
  const filter = { usernameLower: String(name || '').toLowerCase() };
  if (Number(exceptActorId)) filter.actorId = { $ne: Number(exceptActorId) };
  return !!(await Account.findOne(filter).lean());
}




async function setForceNameChange(actorId, on) {
  await Account.updateOne({ actorId: Number(actorId) }, {
    $set: { forceNameChange: Number(on) ? 1 : 0 },
  });
  return findAccountByActorId(actorId);
}



async function resetPasswordForAccount(actorId) {
  const password = randomToken().slice(0, 8);
  const salt = crypto.randomBytes(16).toString('hex');
  const r = await Account.findOneAndUpdate(
    { actorId: Number(actorId) },
    { $set: { passwordSalt: salt, passwordHash: hashPassword(password, salt), accessToken: '' } },
    { returnDocument: 'after' },
  ).lean();
  return r ? password : '';
}




async function setPasswordForAccount(actorId, password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const r = await Account.findOneAndUpdate(
    { actorId: Number(actorId) },
    { $set: { passwordSalt: salt, passwordHash: hashPassword(String(password), salt) } },
    { returnDocument: 'after' },
  ).lean();
  return !!r;
}














const conversationSchema = new mongoose.Schema(
  {
    conversationId: { type: String, unique: true, required: true },
    isGroup: { type: Boolean, default: false },



    memberKey: { type: String, index: true, default: '' },
    members: { type: [Number], default: [] },
    memberStates: {
      type: [{
        actorId: Number,
        status: Number,
        muted: Boolean,
        unread: Boolean,
      }],
      default: [],
    },
    name: { type: String, default: '' },
    roomJID: { type: String, default: '' },
    groupConversationId: { type: Number, default: 0 },
    messageType: { type: Number, default: 1 },
    activeMonths: { type: [Number], default: [] },
    latestActivity: { type: Number, default: 0 },




    latestMessage: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { collection: 'conversations' }
);
const Conversation = mongoose.models.Conversation
  || mongoose.model('Conversation', conversationSchema);

const messageSchema = new mongoose.Schema(
  {
    entityId: { type: String, required: true, unique: true },
    conversationId: { type: String, required: true },
    timestamp: { type: Number, required: true },
    senderId: { type: Number, default: 0 },
    rawMsg: { type: String, default: '' },
    whiteListMsg: { type: String, default: '' },
    blackListMsg: { type: String, default: '' },
    lastTimeUUID: { type: String, default: '' },
    system: { type: Boolean, default: false },
    agent: { type: Number, default: 0 },
    systemMsgType: { type: Number, default: 0 },
    affectedActorIds: { type: [Number], default: [] },
    parameters: { type: [mongoose.Schema.Types.Mixed], default: [] },
  },
  { collection: 'messages' }
);
messageSchema.index({ conversationId: 1, timestamp: -1, entityId: -1 });
const Message = mongoose.models.Message || mongoose.model('Message', messageSchema);

const CONVERSATION_HIDDEN = 0;
const CONVERSATION_ACTIVE = 1;
const CONVERSATION_LEFT = 2;



function splitChatBody(text) {
  const raw = String(text == null ? '' : text);
  const CODE = String.fromCharCode(29);
  const SEP = String.fromCharCode(31);
  const first = raw.indexOf(CODE);
  const last = raw.lastIndexOf(CODE);
  if (first >= 0 && last > first) {
    const parts = raw.substring(first + 1, last).split(SEP);
    const blackListMsg = parts[0] || '';
    const whiteListMsg = parts[1] || '';
    if (blackListMsg && whiteListMsg) {
      return { rawMsg: whiteListMsg, whiteListMsg, blackListMsg };
    }
  }
  return { rawMsg: raw || ' ', whiteListMsg: '', blackListMsg: '' };
}

function stateForActor(conv, actorId) {
  const id = Number(actorId);
  return (conv.memberStates || []).find((s) => Number(s.actorId) === id) || null;
}

function conversationStatusFor(conv, actorId) {
  const state = stateForActor(conv, actorId);
  return state && Number.isFinite(Number(state.status)) ? Number(state.status) : CONVERSATION_ACTIVE;
}

function messageToJson(doc) {
  const base = {
    EntityId: String(doc.entityId != null ? doc.entityId : ''),
    Timestamp: Number(doc.timestamp) || 0,
  };
  if (doc.system) {
    return Object.assign(base, {
      Agent: Number(doc.agent) || 0,
      SystemMsgType: Number(doc.systemMsgType) || 0,
      AffectedActorIds: (doc.affectedActorIds || []).map(Number),
      Parameters: Array.isArray(doc.parameters) ? doc.parameters : [],
    });
  }
  return Object.assign(base, {
    SenderId: Number(doc.senderId) || 0,
    RawMsg: String(doc.rawMsg || ' '),
    WhiteListMsg: String(doc.whiteListMsg || ''),
    BlackListMsg: String(doc.blackListMsg || ''),
    LastTimeUUID: String(doc.lastTimeUUID || ''),
  });
}

function conversationToJson(conv, actorId) {
  const state = stateForActor(conv, actorId);
  const members = (conv.members || []).map(Number);
  return {
    ConversationId: String(conv.conversationId),
    LatestActivity: Number(conv.latestActivity) || 0,
    ActiveMonths: Array.isArray(conv.activeMonths) ? conv.activeMonths.map(Number) : [],
    Members: members,
    HasUnread: !!(state && state.unread),
    ConversationStatus: conversationStatusFor(conv, actorId),
    MessageType: Number(conv.messageType) || 1,
    Muted: !!(state && state.muted),
    GroupConversation: conv.isGroup
      ? {
        ConversationId: String(conv.conversationId),
        GroupConversationId: Number(conv.groupConversationId) || 0,
        RoomJID: String(conv.roomJID || ''),
        RoomName: String(conv.name || ''),
      }
      : null,
    LatestMessage: conv.latestMessage ? messageToJson(conv.latestMessage) : null,
  };
}

async function ensureMemberState(conversationId, actorId) {
  const id = Number(actorId);
  const conv = await Conversation.findOne({ conversationId: String(conversationId) }).lean();
  if (!conv) return null;
  if (!(conv.memberStates || []).some((s) => Number(s.actorId) === id)) {
    const state = { actorId: id, status: CONVERSATION_ACTIVE, muted: false, unread: false };
    await Conversation.updateOne({ conversationId: String(conversationId) }, { $push: { memberStates: state } });
    conv.memberStates = (conv.memberStates || []).concat([state]);
  }
  return conv;
}

async function updateMemberState(conversationId, actorId, patch) {
  await ensureMemberState(conversationId, actorId);
  const set = {};
  for (const [key, value] of Object.entries(patch || {})) {
    set[`memberStates.$.${key}`] = value;
  }
  if (Object.keys(set).length === 0) return;
  await Conversation.updateOne(
    { conversationId: String(conversationId), 'memberStates.actorId': Number(actorId) },
    { $set: set }
  );
}

async function findOrCreateOneToOne(actorA, actorB) {
  const members = [Number(actorA), Number(actorB)].sort((a, b) => a - b);
  const memberKey = members.join(',');
  const existing = await Conversation.findOne({ isGroup: false, memberKey }).lean();
  if (existing) return existing;
  const seq = await nextSeq('conversation', 1000);
  const conversationId = `c${seq}`;
  try {
    await Conversation.create({
      conversationId,
      isGroup: false,
      memberKey,
      members,
      memberStates: members.map((id) => ({
        actorId: id, status: CONVERSATION_ACTIVE, muted: false, unread: false,
      })),
      messageType: 1,
      latestActivity: 0,
      latestMessage: null,
    });
  } catch (e) {


    const raced = await Conversation.findOne({ isGroup: false, memberKey }).lean();
    if (raced) return raced;
    throw e;
  }
  return Conversation.findOne({ conversationId }).lean();
}

async function createConversationForActor(actorId, addedUsers, name) {
  const self = Number(actorId);
  const others = [];
  for (const id of addedUsers || []) {
    const n = Number(id);
    if (Number.isFinite(n) && n > 0 && n !== self && !others.includes(n)) others.push(n);
  }
  if (others.length === 0) {


    return '';
  }




  const isGroup = others.length > 1;
  if (!isGroup) {
    const conv = await findOrCreateOneToOne(self, others[0]);
    return String(conv.conversationId);
  }
  const members = [self].concat(others);
  const seq = await nextSeq('conversation', 1000);
  const conversationId = `c${seq}`;
  const doc = await Conversation.create({
    conversationId,
    isGroup: true,
    memberKey: members.slice().sort((a, b) => a - b).join(','),
    members,
    memberStates: members.map((id) => ({
      actorId: id, status: CONVERSATION_ACTIVE, muted: false, unread: false,
    })),
    name: String(name || ''),
    roomJID: `${conversationId}@conference.localhost`,
    groupConversationId: Number(seq),
    messageType: 1,
    latestActivity: 0,
    latestMessage: null,
  });




  await appendSystemMessage(doc, self, 0, others);
  return String(doc.conversationId);
}

async function appendSystemMessage(conv, agentId, systemMsgType, affectedActorIds) {
  const ts = Date.now();
  const doc = {
    entityId: crypto.randomBytes(12).toString('hex'),
    conversationId: String(conv.conversationId),
    timestamp: ts,
    senderId: Number(agentId) || 0,
    rawMsg: '',
    whiteListMsg: '',
    blackListMsg: '',
    lastTimeUUID: crypto.randomBytes(16).toString('hex'),
    system: true,
    agent: Number(agentId) || 0,
    systemMsgType: Number(systemMsgType) || 0,
    affectedActorIds: (affectedActorIds || []).map(Number),
    parameters: [],
  };
  await Message.create(doc);
  const latest = Object.assign({}, doc);
  await Conversation.updateOne(
    { conversationId: String(conv.conversationId) },
    { $set: { latestActivity: ts, latestMessage: latest } }
  );
  for (const memberId of conv.members || []) {
    await updateMemberState(conv.conversationId, memberId, {
      unread: Number(memberId) !== Number(agentId),
    });
  }
  return doc;
}

async function appendMessageToConversation(conv, senderId, body, timestamp) {
  const ts = Number(timestamp) || Date.now();
  const entityId = crypto.randomBytes(12).toString('hex');
  const lastTimeUUID = crypto.randomBytes(16).toString('hex');
  const parts = splitChatBody(body);
  const doc = {
    entityId,
    conversationId: String(conv.conversationId),
    timestamp: ts,
    senderId: Number(senderId),
    rawMsg: parts.rawMsg,
    whiteListMsg: parts.whiteListMsg,
    blackListMsg: parts.blackListMsg,
    lastTimeUUID,
    system: false,
  };
  await Message.create(doc);
  const latest = {
    entityId,
    timestamp: ts,
    senderId: Number(senderId),
    rawMsg: parts.rawMsg,
    whiteListMsg: parts.whiteListMsg,
    blackListMsg: parts.blackListMsg,
    lastTimeUUID,
  };
  await Conversation.updateOne(
    { conversationId: String(conv.conversationId) },
    { $set: { latestActivity: ts, latestMessage: latest } }
  );
  for (const memberId of conv.members || []) {
    await updateMemberState(conv.conversationId, memberId, { unread: Number(memberId) !== Number(senderId) });
  }
  return doc;
}



async function saveChatMessage(actorId, message, otherActors) {
  const senderId = Number(actorId);
  const saved = [];
  for (const other of otherActors || []) {
    const recipientId = Number(other);
    if (!Number.isFinite(recipientId) || recipientId <= 0 || recipientId === senderId) continue;
    const conv = await findOrCreateOneToOne(senderId, recipientId);
    const doc = await appendMessageToConversation(conv, senderId, message, Date.now());
    saved.push(Object.assign({}, doc, { recipientId }));
  }
  return saved;
}

async function listConversations(actorId, latestTimestamp, pageSize) {
  const actor = Number(actorId);
  const limit = Math.max(1, Math.min(200, Number(pageSize) || 29));
  const activity = { $gt: 0 };
  const cursor = Number(latestTimestamp);
  if (Number.isFinite(cursor) && cursor > 0) activity.$lt = cursor;
  const rows = await Conversation.find({ members: actor, latestActivity: activity })
    .sort({ latestActivity: -1 })
    .limit(limit)
    .lean();
  return rows
    .filter((conv) => conversationStatusFor(conv, actor) !== CONVERSATION_HIDDEN)
    .map((conv) => conversationToJson(conv, actor));
}

async function getConversationForActor(conversationId, actorId) {
  const actor = Number(actorId);
  const conv = await Conversation.findOne({ conversationId: String(conversationId) }).lean();
  if (!conv) return null;
  if (!(conv.members || []).map(Number).includes(actor)) return null;
  return conversationToJson(conv, actor);
}

async function listMessagesForActor(conversationId, actorId, latestTimestamp, pageSize) {
  const actor = Number(actorId);
  const conv = await Conversation.findOne({ conversationId: String(conversationId) }).lean();
  if (!conv || !(conv.members || []).map(Number).includes(actor)) return [];
  const limit = Math.max(1, Math.min(200, Number(pageSize) || 9));
  const filter = { conversationId: String(conversationId) };
  const cursor = Number(latestTimestamp);
  if (Number.isFinite(cursor) && cursor > 0) filter.timestamp = { $lt: cursor };
  const rows = await Message.find(filter).sort({ timestamp: -1, entityId: -1 }).limit(limit).lean();
  return rows.map(messageToJson);
}

async function newMessageCount(actorId) {
  const actor = Number(actorId);
  return Conversation.countDocuments({
    members: actor,
    latestActivity: { $gt: 0 },
    memberStates: {
      $elemMatch: {
        actorId: actor,
        unread: true,
        status: { $ne: CONVERSATION_HIDDEN },
      },
    },
  });
}

async function userConversationStates(actorId) {
  const actor = Number(actorId);
  const rows = await Conversation.find({ members: actor, isGroup: true })
    .select('conversationId memberStates')
    .lean();
  const activeGroups = [];
  const muted = [];
  for (const conv of rows) {
    const state = stateForActor(conv, actor);
    if (state && state.muted) muted.push(String(conv.conversationId));
    if (state && Number(state.status) === CONVERSATION_ACTIVE) activeGroups.push(String(conv.conversationId));
  }
  return { ActiveGroupConversations: activeGroups, MutedConversations: muted };
}

async function markConversationRead(actorId, conversationId) {
  await updateMemberState(conversationId, actorId, { unread: false });
}

async function toggleConversationMute(actorId, conversationId) {
  const conv = await ensureMemberState(conversationId, actorId);
  if (!conv) return false;
  const state = stateForActor(conv, actorId);
  const muted = !(state && state.muted);
  await updateMemberState(conversationId, actorId, { muted });
  return muted;
}

async function setConversationHidden(actorId, conversationId, hidden) {
  await updateMemberState(conversationId, actorId, { status: hidden ? CONVERSATION_HIDDEN : CONVERSATION_ACTIVE });
}

async function leaveConversation(actorId, conversationId) {
  await updateMemberState(conversationId, actorId, { status: CONVERSATION_LEFT, unread: false });
}

async function addUsersToConversation(actorId, conversationId, addedUsers) {
  const conv = await Conversation.findOne({ conversationId: String(conversationId) }).lean();
  if (!conv) return false;
  const members = (conv.members || []).map(Number);
  for (const id of addedUsers || []) {
    const n = Number(id);
    if (!Number.isFinite(n) || n <= 0 || members.includes(n)) continue;
    members.push(n);
    await Conversation.updateOne({ conversationId: String(conversationId) }, { $push: { members: n } });
    await updateMemberState(conversationId, n, { status: CONVERSATION_ACTIVE, unread: false });
  }
  return true;
}

async function renameConversation(conversationId, name) {
  await Conversation.updateOne(
    { conversationId: String(conversationId) },
    { $set: { name: String(name || '') } }
  );
  return true;
}

async function getMessagingActors(actorIds) {
  const out = [];
  for (const id of actorIds || []) {
    const n = Number(id);
    if (!Number.isFinite(n) || n <= 0) continue;


    const account = await findAccountByActorId(n);
    out.push(account
      ? {
        ActorId: Number(account.actor_id),
        Name: String(account.username || ''),
        IsExtra: false,
        MembershipTimeoutDate: account.membershipTimeout ? new Date(account.membershipTimeout) : new Date(0),
      }
      : {
        ActorId: n,
        Name: '',
        IsExtra: false,
        MembershipTimeoutDate: new Date(0),
      });
  }
  return out;
}


const externalVideoSchema = new mongoose.Schema(
  {
    externalVideoId: { type: Number, required: true },
    externalRef: { type: String, default: '' },
    type: { type: Number, default: 1 },
    watchedCount: { type: Number, default: 0 },
    likes: { type: Number, default: 0 },
    title: { type: String, default: '' },
    deleted: { type: Number, default: 0 },
    creatorId: { type: Number, default: 0 },
    datePublished: { type: Date, default: Date.now },
    playlistId: { type: Number, default: 1 },
    position: { type: Number, default: 1 },
  },
  { collection: 'external_videos' }
);
const ExternalVideo = mongoose.models.ExternalVideo
  || mongoose.model('ExternalVideo', externalVideoSchema);

const pollSchema = new mongoose.Schema(
  {
    pollId: { type: Number, required: true },
    nextPollId: { type: Number, default: 0 },
    question: { type: String, default: '' },
    answers: { type: [String], default: [] },
    counts: { type: [Number], default: [] },
    votes: { type: mongoose.Schema.Types.Mixed, default: {} },
    published: { type: Boolean, default: true },


    forForum: { type: Boolean, default: false },
    created: { type: Date, default: Date.now },
  },
  { collection: 'polls' }
);
const Poll = mongoose.models.Poll || mongoose.model('Poll', pollSchema);

async function seedExternalVideosIfEmpty() {
  if ((await ExternalVideo.estimatedDocumentCount()) > 0) return false;
  const now = Date.now();
  const seeds = [
    ['dQw4w9WgXcQ', 'MSP Dance Party Mix', 3, 412, 87],
    ['jNQXAC9IVRw', 'Zoo Trip With My Pets', 5, 208, 41],
    ['9bZkp7q19f0', 'Star Style Music Video', 9, 930, 220],
    ['kJQP7kiw5Fk', 'Summer Holiday Clip', 13, 156, 33],
  ];
  await ExternalVideo.insertMany(seeds.map(([ref, title, daysAgo, watched, likes], i) => ({
    externalVideoId: 500001 + i,
    externalRef: ref,
    title,
    type: 1,
    watchedCount: watched,
    likes,
    creatorId: 586684,
    datePublished: new Date(now - daysAgo * DAY_MS),
    playlistId: 1,
    position: i + 1,
  })));
  return true;
}

async function listRecentExternalVideos(limit = 12) {
  await seedExternalVideosIfEmpty();
  const size = Math.max(1, Math.min(50, Number(limit) || 12));
  return ExternalVideo.find({ deleted: 0 }).sort({ datePublished: -1, externalVideoId: -1 }).limit(size).lean();
}

async function listRecentMoods(limit = 20) {
  const size = Math.max(1, Math.min(50, Number(limit) || 20));
  return Account.find(
    { banned: { $ne: true }, moodText: { $exists: true, $nin: ['', null] } },
    { passwordHash: 0, passwordSalt: 0, accessToken: 0, clothesColors: 0 }
  ).sort({ moodUpdated: -1, lastLogin: -1, actorId: -1 }).limit(size).lean();
}

async function listRecentMovies(limit = 12) {
  await seedMoviesIfEmpty();
  const size = Math.max(1, Math.min(50, Number(limit) || 12));
  return Movie.find({ state: { $gte: MOVIE_STATE.PUBLIC } })
    .sort({ publishedDate: -1, movieId: -1 }).limit(size).lean();
}

async function listRecentLooks(limit = 12) {
  await seedLooksIfEmpty();
  const size = Math.max(1, Math.min(50, Number(limit) || 12));
  return Look.find({}).sort({ created: -1, lookId: -1 }).limit(size).lean();
}

async function listRecentScrapBlogs(limit = 12) {
  await seedScrapBlogsIfEmpty();
  const size = Math.max(1, Math.min(50, Number(limit) || 12));
  return ScrapBlog.find(
    { deleted: 0, status: SCRAPBLOG_STATUS_PUBLIC, scrapBlogType: SCRAPBLOG_TYPE_ARTBOOK },
    { data: 0 }
  ).sort({ created: -1, scrapBlogId: -1 }).limit(size).lean();
}





async function listRecentPhotos(limit = 12) {
  const size = Math.max(1, Math.min(50, Number(limit) || 12));
  const rows = await ImageUploadRecord.find(
    { status: IMAGE_STATUS.APPROVED, published: true, data: { $ne: null } },
    IMAGE_UPLOAD_NO_BLOBS
  ).sort({ uploaded: -1, imageUploadId: -1 }).limit(size * 2).lean();
  const out = [];
  for (const r of rows) {
    const acc = await Account.findOne({ actorId: Number(r.actorId) }).lean();
    if (!acc || acc.banned) continue;
    out.push({
      imageUploadId: r.imageUploadId,
      actorId: r.actorId,
      guid: r.guid,
      headline: r.headline,
      likes: r.likes || 0,
      views: r.views || 0,
      commentsCount: r.commentsCount || 0,
      uploaded: r.uploaded,
      updatedAt: r.uploaded,
      account: acc,
    });
    if (out.length >= size) break;
  }
  return out;
}

async function seedPollsIfEmpty() {
  if ((await Poll.estimatedDocumentCount()) > 0) return false;
  const now = Date.now();
  const seeds = [
    {
      pollId: 1,
      nextPollId: 2,
      question: 'What do you love most about MovieStarPlanet?',
      answers: ['Making movies', 'Dressing up', 'Chatting with friends', 'Playing games'],
      counts: [14, 9, 7, 5],
      daysAgo: 3,
    },
    {
      pollId: 2,
      nextPollId: 3,
      question: 'Which pet is the cutest?',
      answers: ['Dog', 'Cat', 'Dragon', 'Panda'],
      counts: [11, 8, 6, 4],
      daysAgo: 2,
    },
    {
      pollId: 3,
      nextPollId: 0,
      question: 'What will you do on the front page today?',
      answers: ['Watch movies', 'Design clothes', 'Visit a friend', 'Play a game'],
      counts: [9, 6, 5, 3],
      daysAgo: 1,
    },
  ];
  await Poll.insertMany(seeds.map((s) => ({
    pollId: s.pollId,
    nextPollId: s.nextPollId,
    question: s.question,
    answers: s.answers,
    counts: s.counts,
    votes: {},
    published: true,
    created: new Date(now - s.daysAgo * DAY_MS),
  })));
  return true;
}

function pollVoteKey(actorId) {
  return String(Number(actorId) || 0);
}

async function getPollLatestForActor(actorId) {
  await seedPollsIfEmpty();
  const polls = await Poll.find({ published: true, forForum: { $ne: true } }).sort({ pollId: 1 }).lean();
  if (!polls.length) return null;
  const key = pollVoteKey(actorId);
  const answered = (p) => !!(p.votes && Object.prototype.hasOwnProperty.call(p.votes, key));
  const poll = polls.find((p) => !answered(p)) || polls[polls.length - 1];
  return { poll, answered: answered(poll) };
}

async function getPollForActor(pollId, actorId) {
  await seedPollsIfEmpty();
  const poll = await Poll.findOne({ pollId: Number(pollId) }).lean();
  if (!poll) return null;
  return { poll, answered: !!(poll.votes && poll.votes[pollVoteKey(actorId)]) };
}

async function votePoll(pollId, actorId, answer) {
  await seedPollsIfEmpty();
  const id = Number(pollId) || 0;
  const poll = await Poll.findOne({ pollId: id }).lean();
  if (!poll) return { ok: false, code: 1 };
  const idx = Number(answer) - 1;
  const counts = Array.isArray(poll.counts) ? poll.counts.slice() : [];
  if (!(idx >= 0 && idx < counts.length)) return { ok: false, code: 2 };
  const key = pollVoteKey(actorId);
  if (poll.votes && Object.prototype.hasOwnProperty.call(poll.votes, key)) {


    return { ok: false, code: 1 };
  }
  counts[idx] = (Number(counts[idx]) || 0) + 1;
  await Poll.updateOne({ pollId: id }, { $set: { counts, ['votes.' + key]: Number(answer) } });
  return { ok: true, code: 0 };
}

async function createPoll(question, answers, opts = {}) {
  await seedPollsIfEmpty();
  const last = await Poll.findOne({}).sort({ pollId: -1 }).lean();
  const pollId = Math.max(Number(last && last.pollId) || 0, 3) + 1;
  const list = (Array.isArray(answers) ? answers : [])
    .map((a) => String(a || '')).filter((a) => a.length > 0).slice(0, 4);
  await Poll.create({
    pollId,
    question: String(question || ''),
    answers: list,
    counts: list.map(() => 0),
    votes: {},
    published: !!opts.published,
    forForum: !!opts.forForum,
    created: new Date(),
  });
  return pollId;
}

async function publishPoll(pollId) {
  const id = Number(pollId) || 0;
  const last = await Poll.findOne({ published: true, pollId: { $ne: id } })
    .sort({ pollId: -1 }).lean();
  if (last) await Poll.updateOne({ pollId: last.pollId }, { $set: { nextPollId: id } });
  await Poll.updateOne({ pollId: id }, { $set: { published: true } });
  return true;
}

async function linkPolls(pollId, nextPollId) {
  await Poll.updateOne(
    { pollId: Number(pollId) || 0 },
    { $set: { nextPollId: Number(nextPollId) || 0 } }
  );
  return true;
}

function pollAdminItem(p) {
  const answers = Array.isArray(p.answers) ? p.answers : [];
  const counts = Array.isArray(p.counts) ? p.counts : [];
  return {
    PollId: Number(p.pollId) || 0,
    Question: String(p.question || ''),
    Answer1: String(answers[0] || ''),
    Answer2: String(answers[1] || ''),
    Answer3: String(answers[2] || ''),
    Answer4: String(answers[3] || ''),
    Answer1Count: Number(counts[0]) || 0,
    Answer2Count: Number(counts[1]) || 0,
    Answer3Count: Number(counts[2]) || 0,
    Answer4Count: Number(counts[3]) || 0,
    PollIsOpen: !!p.published,
    NextPollId: Number(p.nextPollId) || 0,
    HasRun: false,
    Type: 0,
  };
}

async function listPollsPaged(pageIndex, pageSize) {
  await seedPollsIfEmpty();
  const size = Math.max(1, Math.min(50, Number(pageSize) || 10));
  const page = Math.max(0, Number(pageIndex) || 0);
  const total = await Poll.countDocuments({});
  const items = await Poll.find({}).sort({ pollId: -1 }).skip(page * size).limit(size).lean();
  return {
    totalRecords: total,
    pageindex: page,
    pagesize: size,
    items: items.map(pollAdminItem),
  };
}

async function listUnusedPolls() {
  await seedPollsIfEmpty();
  const items = await Poll.find({ published: false }).sort({ pollId: -1 }).lean();
  return items.map(pollAdminItem);
}














const BINARY_STORES = [
  { name: 'snapshots', fields: ['data'] },
  { name: 'image_uploads', fields: ['data', 'thumbData'] },
  { name: 'look_blobs', fields: ['data'] },
  { name: 'movies', fields: ['movieData', 'actorClothesData', 'snapshot', 'snapshotBig'] },
  { name: 'designs', fields: ['data', 'snapshot'] },
  { name: 'scrapblogs', fields: ['data'] },
];
const BINARY_STORE_MODELS = {
  snapshots: () => Snapshot,
  image_uploads: () => ImageUploadRecord,
  look_blobs: () => LookBlob,
  movies: () => Movie,
  designs: () => Design,
  scrapblogs: () => ScrapBlog,
};

let storeSizeCache = { at: 0, bytes: 0 };
const STORE_SIZE_TTL_MS = Number(process.env.MSP2016_UPLOAD_STORE_TTL_MS) || 30000;

async function uploadStoreBytes(force = false) {
  if (!force && Date.now() - storeSizeCache.at < STORE_SIZE_TTL_MS) return storeSizeCache.bytes;
  let total = 0;
  for (const store of BINARY_STORES) {
    const model = BINARY_STORE_MODELS[store.name]();


    for (const field of store.fields) {
      try {
        const rows = await model.aggregate([
          { $project: { v: { $cond: [{ $eq: [{ $type: `$${field}` }, 'binData'] }, { $binarySize: `$${field}` }, 0] } } },
          { $group: { _id: null, bytes: { $sum: '$v' } } },
        ]).allowDiskUse(true);
        total += Number(rows[0] && rows[0].bytes) || 0;
      } catch (e) {


        console.log(`[STORE] ${store.name}.${field} size failed (${e && e.message})`);
      }
    }
  }
  storeSizeCache = { at: Date.now(), bytes: total };
  return total;
}






async function storeRoomFor(bytes, what) {
  const config = require('./config');
  if (!config.uploadGuardEnabled) return true;
  const used = await uploadStoreBytes();
  if (used + Number(bytes || 0) < config.maxUploadBytes) return true;
  console.log(`[STORE] refusing ${what} upload of ${bytes} bytes, store holds ${used}`
    + ` of ${config.maxUploadBytes} (MSP2016_MAX_UPLOAD_MB=${Math.round(config.maxUploadBytes / 1048576)}; 0 disables)`);
  return false;
}

module.exports = {
  hashPassword,
  verifyPassword,
  INTRO_PRESENT_TOTAL,
  getIntroPresentsClaimed,
  claimIntroPresent,
  countDailyAwardsLeft,
  claimDailyAwardOnce,
  getPiggyBank,
  addToPiggyBank,
  drainPiggyBank,
  PIGGY_FAME_SHARE,
  findAccountByUsername,
  findAccountByActorId,
  getClothesForActor,
  createAccount,
  touchLastLogin,
    addMoney,
    addDiamonds,
  recordLastTransaction,
setFameBooster,
  addGreeting,
  addEmoticonPack,
  addOwnedBonster,
  getOwnedBonsterIds,
  growAllPets,
  growPets,
  isActiveUntil,
  setSpecialUntil,
  hasActiveSpecial,
  setDiamondTwit,
  changePetSpecies,
  recordAutograph,
  listNotificationRecords,
  summarizeNotifications,
  claimNotificationBonuses,
  addSpecialGreetingTodo,
  listOfflineTodos,
  deleteTodo,
  getLevelGiftsGranted,
  addLevelGiftGranted,
  requestFriend,
  friendshipStatus,
  approveFriendship,
  removeFriendship,
    listFriends,
      countFriends,
    userDetailCounts,
    listAllLooks,
    deleteLook,
    listRecentWallPosts,
    topAutographs,
  askSpecial,
  acceptSpecial,
  rejectSpecial,
  breakUpSpecial,
  getRelationships,
  getPendingTodos,
  deleteTodoById,
  createTicket,
  findActorIdByTicket,
  markFriendListParsedForActor,
  wasFriendListParsedForActor,
  deleteTicket,
  updateFace,
  updateMood,
  saveRoomLayout,
  addWallPost,
  listWallPosts,
  likeWallPost,
  addEntityComment,
  listEntityComments,
  deleteEntityComment,
  deleteWallPost,
  setAnchorState,
  addFame,
  setLevel,
  addClothes,
  removeClothes,
  getWornClothesForActor,
  setWornClothes,
  setWornClothesColors,
  getWornClothesColors,
  levelForFame,
  LEVEL_FAME_THRESHOLDS,
  findAccountsByName,
  getFilteredTopics,
  getForumTopic,
  getTopicPosts,
  getForumPost,
  createForumTopic,
  createForumTopicPoll,
  createForumPost,
  deleteForumTopic,
  deleteForumPost,
  toggleForumSticky,
  saveLook,
  getLook,
  listLooks,
  listLooksAllExcept,
  listLooksCreatedBy,
  listLooksForOthers,
  seedLooksIfEmpty,
  deleteLook,
  saveLookBlob,
  getLookBlob,

  seedScrapBlogsIfEmpty,
  getScrapBlog,
  getScrapBlogTemplate,
  saveScrapBlog,
  deleteScrapBlog,
  likeScrapBlog,
  queryScrapBlogs,
  saveEntitySnapshot,
  getEntitySnapshot,
  rememberSnapshotId,
  lookupSnapshotId,
  latestLookIdOfActor,
  latestMovieIdOfActor,

  IMAGE_STATUS,
  uploadStoreBytes,
  createImageUpload,
  saveImageUploadPicture,
  getImageUploadPicture,
  getImageUpload,
  getImageUploadByGuid,
  listImageUploads,
  listImageUploadsForActor,
  likeImageUpload,
  addImageUploadView,
  deleteImageUpload,
  editImageUploadHeadline,
  setImageUploadStatus,
  countImageUploadsToday,

  seedClubsIfEmpty,
  getClubActor,
  getClubActorRel,
  getClubById,
  getPagedClubs,
  getPagedClubMembers,
  getPagedClubContent,
  saveClub,
  requestJoinClub,
  leaveClub,
  approveClubMember,
  kickClubMember,
  createClubContent,
  removeClubContent,
  resetClub,
  getClubBadgeScrapBlogId,

  seedCompetitionsIfEmpty,
  listMovieCompetitions,
  getMovieCompetition,
  listMovieCompetitionsByNewsId,
  saveMovieCompetition,
  linkCompetitionToTheme,
  listCompetitionEntries,
  getCompetitionEntry,
  submitCompetitionEntry,
  hasActorVotedInCompetition,
  voteInCompetition,
  dailyThemeFor,
  getDailyVoteState,
  dailyCanSubmit,
  dailyAddToComp,
  getDailyRandomItem,
  dailyVote,
  dailyIncrementSubmissionResets,

  seedDesignsIfEmpty,
  listDesigns,
  getDesign,
  saveDesignRecord,
  produceDesignRecord,
  deleteDesignRecord,
  renameDesignRecord,
  autoRenameDesignRecord,
  sellDesignRecord,
  cancelDesignSaleRecord,
  numberOfDesignsForSale,
  buyDesignCopyRecord,
  saveDesignSnapshot,
  getDesignSnapshot,
  saveSnapshot,
  getSnapshot,
  isCustomSnapshot,
  deleteSnapshot,
  getGiftHunt,
  setGiftCollected,
  listHighscoreActors,
  updateAccountFields,
  searchAccounts,
  listRelationships,
  listTickets,
    listSnapshotsMeta,
    latestSnapshotImage,
    adminCounts,
    adminStats,
  listCatalogItems,
  upsertCatalogItem,
  deleteCatalogItem,
  countCatalogItems,
  seedCatalogItemsIfEmpty,
  listClickItems,
  upsertClickItem,
  deleteClickItem,
  listActorClickItems,
  getActorClickItem,
  grantClickItem,
  updateActorClickItem,
  listActorBonsters,
  getActorBonster,
  createActorBonster,
  updateActorBonster,
  backfillActorBonsters,
  deleteActorClickItem,
  listAnimations,
  ensureAnimationCatalog,
  ensureAnimationSnapshots,
  upsertAnimation,
  deleteAnimation,
  listActorAnimations,
  grantAnimation,
  deleteActorAnimation,
  ensureBackgroundCatalog,
  ensureBackgroundSnapshots,
  listBackgrounds,
  upsertBackground,
  deleteBackground,
  listActorBackgrounds,
  grantBackground,
  deleteActorBackground,
  ensureMusicCatalog,
  listMusic,
  upsertMusic,
  deleteMusic,
  listActorMusic,
  grantMusic,
  createVipCertificate,
  getVipCertificate,
  listVipCertificatesGiven,
  listVipCertificatesReceived,
  countUnredeemedVipCertificates,
  giveVipCertificate,
  redeemVipCertificate,
  rejectVipCertificate,
  VIP_CERT_GIVABLE,
  VIP_CERT_OFFERED,
  VIP_CERT_REDEEMED,
  createGift,
  getGift,
  openGift,
  getGiftForReturn,
  deleteGift,
  listGiftsReceived,
  listGiftsGiven,
  listGiftsBetween,
  countGiftsGivenSince,
  addWishlistItems,
  listWishlist,
  getWishlistItem,
  removeWishlistItem,
  blockActor,
  unblockActor,
  listBlockedBy,
  listBlockingOf,
  isBlockedEither,
  listModeratorActorIds,
  addReport,
  listReports,
  markReportHandled,
  reportOverview,
  lockAccount,
  unlockAccount,
  lockState,
  loginModerationStatus,
  setAccountDeleted,
  setBehaviourStatus,
  addBadWords,
  clearBadWords,
  renameAccount,
  accountNameTaken,
  setForceNameChange,
  resetPasswordForAccount,
  setPasswordForAccount,
  GIFT_UNOPENED,
  GIFT_OPENED,
  conversationToJson,
  findOrCreateOneToOne,
  createConversationForActor,
  saveChatMessage,
  appendMessageToConversation,
  appendSystemMessage,
  listConversations,
  getConversationForActor,
  listMessagesForActor,
  newMessageCount,
  userConversationStates,
  markConversationRead,
  toggleConversationMute,
  setConversationHidden,
  leaveConversation,
  addUsersToConversation,
  renameConversation,
  getMessagingActors,

  MOVIE_STATE,
  MOVIE_AUTOSAVE_NAME,
  MOVIE_EMPTY_DATA,
  storedBytes,
  MOVIE_EMPTY_ACTOR_CLOTHES,
  seedMoviesIfEmpty,
  listMoviesForActor,
  getMovieRecord,
  getMovieByGuidRecord,
  saveMovieRecord,
  autoSavedMovieId,
  actorMovieCount,
  publishMovieRecord,
  deleteMovieRecord,
  movieWatched,
  rateMovieRecord,
  commentMovieRecord,
  listMovieRatings,
  deleteMovieComment,
  searchMovies,
  highscoreMovies,
  movieFlagsFor,
  saveMovieSnapshot,
  getMovieSnapshot,
  getMovieBlob,

  listRecentMoods,
  listRecentMovies,
  listRecentLooks,
  listRecentScrapBlogs,
  listRecentPhotos,
  seedExternalVideosIfEmpty,
  listRecentExternalVideos,

  seedPollsIfEmpty,
  getPollLatestForActor,
  getPollForActor,
  votePoll,
  createPoll,
  publishPoll,
  linkPolls,
  listPollsPaged,
  listUnusedPolls,
};
