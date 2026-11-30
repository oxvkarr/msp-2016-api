





























const express = require('express');
const amfjs = require('amfjs');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('./database');
const config = require('./config');
const {
  decodeAmf0Value,
  encodeAmf0Value,
  typedAmfObject,
  dereferenceAmf0,
  utcString,
} = require('./amf0-codec');
const amf3 = require('./amf3');
const liveNotifications = require('./live-notifications');
const chatDelivery = require('./chat-delivery');
const xmpp = require('./xmpp-server');

(() => {
  const fsx = require("fs");
  const psx = require("path");
  const streamx = require("stream");
  if (fsx.__msp2016LogSink) return;
  const APP_ROOT = psx.normalize(psx.join(__dirname, ".."));
  const RUNTIME_DIR = process.env.MSP2016_LOG_DIR || psx.normalize(psx.join(__dirname, "..", "..", "runtime", "logs"));
  const DEV_ONLY = /^(?:login-debug|gas-debug|behavior|mood|gw-trace|gateway-timing|comserv-trace)\.log$/i;
  const real = {
    appendFileSync: fsx.appendFileSync.bind(fsx),
    appendFile: fsx.appendFile.bind(fsx),
    createWriteStream: fsx.createWriteStream.bind(fsx),
    mkdirSync: fsx.mkdirSync.bind(fsx),
  };
  const discard = new streamx.Writable({ write(chunk, enc, cb) { cb(); } });
  const resolveSink = (target) => {
    const s = String(target);
    const name = psx.basename(s);
    if (DEV_ONLY.test(name)) return null;
    const abs = psx.isAbsolute(s) ? psx.normalize(s) : psx.resolve(APP_ROOT, s);
    if (!abs.toLowerCase().startsWith(APP_ROOT.toLowerCase() + psx.sep)) return s;
    const rel = abs.slice(APP_ROOT.length + 1).split(psx.sep).join("/");
    if (!/^logs\//i.test(rel) && !/\.log$/i.test(rel)) return s;
    return psx.join(RUNTIME_DIR, name);
  };
  const ready = (p) => {
    if (p === null) return null;
    if (/\.log$/i.test(p)) { try { real.mkdirSync(psx.dirname(p), { recursive: true }); } catch {} }
    return p;
  };
  fsx.appendFileSync = (target, ...rest) => {
    const p = ready(resolveSink(target));
    return p === null ? undefined : real.appendFileSync(p, ...rest);
  };
  fsx.appendFile = (target, ...rest) => {
    const p = ready(resolveSink(target));
    if (p === null) { const a = rest[rest.length - 1]; if (typeof a === "function") a(null); return undefined; }
    return real.appendFile(p, ...rest);
  };
  fsx.createWriteStream = (target, ...rest) => {
    const p = ready(resolveSink(target));
    return p === null ? discard : real.createWriteStream(p, ...rest);
  };
  fsx.__msp2016LogSink = 1;
})();

const router = express.Router();
const LOG_FILE = path.join(__dirname, '..', 'logs', 'gateway-unhandled.log');




let lastLogoutRequestAt = 0;
router.getLastLogoutRequestAt = () => lastLogoutRequestAt;



async function endSession(ticket) {
  lastLogoutRequestAt = Date.now();
  const actorId = await db.deleteTicket(ticket);
  if (actorId) console.log(`[LOGOUT] actor=${actorId} session ended`);
  return actorId;
}


router.use('/Gateway.aspx', express.raw({ type: '*/*', limit: '5mb' }));










function gwTrace() {}



function readUInt16(buf, off) {
  return { value: buf.readUInt16BE(off), off: off + 2 };
}

function readUtf(buf, off) {
  const { value: len, off: afterLen } = readUInt16(buf, off);
  const str = buf.toString('utf8', afterLen, afterLen + len);
  return { value: str, off: afterLen + len };
}





function parseAmfPacket(buf) {
  let off = 2;
  let headerCount;
  ({ value: headerCount, off } = readUInt16(buf, off));

  const headers = [];
  for (let i = 0; i < headerCount; i++) {
    const name = readUtf(buf, off);
    off = name.off;
    const mustUnderstand = buf.readUInt8(off);
    off += 1;
    const length = buf.readInt32BE(off);
    off += 4;
    const valueBuf = length >= 0 ? buf.slice(off, off + length) : buf.slice(off);
    off += valueBuf.length;
    headers.push({ name: name.value, mustUnderstand, value: decodeAmf0Value(valueBuf) });
  }

  let messageCount;
  ({ value: messageCount, off } = readUInt16(buf, off));

  const messages = [];
  for (let i = 0; i < messageCount; i++) {
    const target = readUtf(buf, off);
    off = target.off;
    const response = readUtf(buf, off);
    off = response.off;
    const bodyLength = buf.readInt32BE(off);
    off += 4;
    const bodyBuf = bodyLength >= 0 ? buf.slice(off, off + bodyLength) : buf.slice(off);
    off += bodyBuf.length;
    messages.push({
      targetUri: target.value,
      responseUri: response.value,
      args: decodeAmf0Value(bodyBuf),
    });
  }

  return { headers, messages };
}




async function buildAmfPacket(responseUri, value, isFault = false) {
  const suffix = isFault ? '/onStatus' : '/onResult';
  const targetUri = `${responseUri}${suffix}`;
  const bodyBuf = await encodeAmf0Value(value);

  const targetBuf = Buffer.from(targetUri, 'utf8');
  const emptyResponseUri = Buffer.from('', 'utf8');

  const header = Buffer.alloc(2 + 2 + 2);
  header.writeUInt16BE(0, 0);
  header.writeUInt16BE(0, 2);
  header.writeUInt16BE(1, 4);

  const targetLen = Buffer.alloc(2);
  targetLen.writeUInt16BE(targetBuf.length, 0);

  const responseLen = Buffer.alloc(2);
  responseLen.writeUInt16BE(0, 0);

  const bodyLen = Buffer.alloc(4);
  bodyLen.writeInt32BE(bodyBuf.length, 0);

  return Buffer.concat([header, targetLen, targetBuf, responseLen, emptyResponseUri, bodyLen, bodyBuf]);
}




function ticketFromArgs(args) {
  if (Array.isArray(args) && args[0] && typeof args[0] === 'object') {
    return args[0].Ticket || null;
  }
  return null;
}




function sessionTicketFromArgs(args) {
  if (Array.isArray(args) && typeof args[0] === 'string' && /^us,\d+,/.test(args[0])) return args[0];
  return ticketFromArgs(args);
}
























function knownAppSettings(origin, socketHost) {
  socketHost = socketHost || config.socketHostFor();
  return {
    LOCAL_CDN_URL: `${origin}/assets/`,
    GLOBAL_CDN_URL: `${origin}/assets/`,
    WEBSERVER_URL: `${origin}/`,
    DEFAULT_WEBSERVER_URL: `${origin}/`,
    CUSTOM_BRANCH_URL_POST_FIX: '',
    domain_default: 'localhost',



    CommFMSServer: socketHost,
    SnapshotServerUrl: `${origin}/`,




    MaxConcurrentLoads: '16',
    MaxConcurrentAmfCalls: '16',
    AmazonMobileUrl: '',




    BlobServiceHostName: `${origin}/`,
    ChristmasStartDate: '',
    EcosystemUrl: '',
    EcoSystemUrl: '',
    FMSRewarding: '',
    MalesMustWearTops: '',
    NewsCreatorVersion: '',



    NewsSlideVisibleTime: '8000',
    NewsSlideTransitionTime: '600',
    PerformanceTracker: '',




    PurchaseFlow: '1',





    enableClientExceptionLogging: 'true',









    ServerType: 'unrestricted',
    ShowCEOPLogo: '',
    ShowSIDLogo: '',
    SnapshotServiceHostName: `${origin}`,
    SwrveEnabled: '',
    UseRemoting: '',
    UseUserBehaviorService: '',
    UseUserNameFiltering: '',
    UserBehaviorServiceHostName: '',
    arcadegamesurl: '',
    chatFMSServer: socketHost,
    chatGameFMSServer: socketHost,
    showwebshoplink: '',





    testFMSServer: '',
    usedongle: '',
    worldpetmagazine: '',


    AdminModule: 'adminmodule.swf',
    ArtBookModule: 'artbookmodule.swf',
    ClubsModule: 'clubsmodule_v1.swf',
    DesignerModule: 'designermodule.swf',
    DressingModule: 'dressingmodule.swf',
    ForumModule: 'forummodule.swf',
    FriendModule: 'friendmodule.swf',
    EmbeddedGamesModule: 'embeddedgamesmodule_v1.swf',
    MessagingModule: 'messagingmodule_v1.swf',
    ProfileModule: 'profilemodule.swf',
    MovieModule: 'moviemodule.swf',
    NewsModule: 'newsmodule.swf',
    NotificationCenterModule: 'notificationcentermodule.swf',
    PaymentModule: 'paymentmodule_v1.swf',
    PaymentModuleExternal: 'paymentmoduleexternal.swf',
    PetModule: 'petmodule.swf',
    PictureUploadModule: 'picturemodule.swf',
    ScrapBlogModuleFlash: 'scrapblogmoduleflash.swf',
    ScrapBlogModule: 'scrapblogmoduleflash.swf',
    ShoppingModule: 'shoppingmodule.swf',

    'ShoppingModule(e)': 'shoppingmoduleexternal.swf',
    VideoModule: 'videomodule.swf',


    SuperVIPDisabled: '1',

    ImageUpload: 'true',
    ImageUploadLevelRequired: '0',
    ImageUploadAgeRestriction: '0',
    TextSearchMinLength: '3',
    SeasonalSale: '0',


    XmppUseLocalhost: '1',
    ReleaseVersion: 'main_2016',
    BooniePlanetURL: '',
    RoboBlastPlanetURL: '',
    ExternalAppLinksLevelRequired: '0',




    MessageServiceELB: `${origin}/`,
    SendMessagesToCassandraDatabase: 'true',
    XmppConferenceServerUrl: '',
    UseOldMessagesList: '1',










    usejsonc: 'true',
    SchoolFriendsSwitchEnabled: '0',
    MySchoolFirstNameEnabled: '0',
    EcoSystemUrl: '',




    XmppServerUrl: config.xmppHostPortFor(),






    XMPPFeatureState: 'XMPP',



    specialinputtextchars: '32',





    AllowedNonFriendCommunication: [
      'SPECIAL_GREETING',
      'FRIENDREQ',
      'FRIENDREQ_RECEIVED',
      'FRIENDREJECT',
      'BESTFRIENDREQ',
      'BESTFRIENDREJECT',
      'BOYFRIENDREQ',
      'BOYFRIENDREJECT',
      'BLOCKED_BY_USER',
      'UNBLOCKED_BY_USER',
      'AUTOGRAPH_NON_FRIEND',
    ].join(';'),
    showoffercountdown: '0',
    youtubeapikey: '',
    MessageServerUrl: origin,
    vipsale: '0',
    DeviceFingerprintCollectionEnabled: '0',
    MangroveAnalyticsSwitch: '0',
    MangroveAnalyticsCollectorURL: '',
    MangroveAnalyticsBufferSize: '0',
    MangroveAnalyticsDisabledEvents: '',
    MangroveAnalyticsDisableBase64: '1',
    MangroveAnalyticsFeatureUsageMinTime: '0',
    HelpCenterLink: '',
    SafetyHelplineLink: '',
    SafetyRulesLink: '',
    ModerationCheckUpdateTimerSeconds: '0',





    enableClientExceptionLogging: 'true',
    giftcertificateenabled: '0',
    EnableSpecialOffers: '0',
    PhotoUploadOnWeb: '0',
    mobileversion_amazonstore: '',
    mobileversion_googleplay: '',
    mobileversion_appstore: '',
    YoutubeKindle: '',
    YoutubeIos: '',
    YoutubeAndroid: '',
    clientidletimeout: '0',
  };
}

async function handleGetAppSettings(args, req) {


  const origin = config.originFor(req);
  const settings = knownAppSettings(origin, config.socketHostFor(req));








  const requestedKeys = args && args[1] && typeof args[1] === 'object' ? Object.values(args[1]) : Object.keys(settings);





















  const FORCE_APP_SETTINGS = [
    'CommFMSServer', 'chatFMSServer', 'chatGameFMSServer', 'testFMSServer',
    'SnapshotServerUrl', 'MaxConcurrentLoads', 'MaxConcurrentAmfCalls',
    'AmazonMobileUrl', 'BlobServiceHostName', 'ChristmasStartDate',
    'EcosystemUrl', 'EcoSystemUrl', 'FMSRewarding', 'MalesMustWearTops',
    'NewsCreatorVersion', 'NewsSlideVisibleTime', 'NewsSlideTransitionTime',
    'ImageUpload', 'ImageUploadLevelRequired', 'ImageUploadAgeRestriction',
    'PerformanceTracker', 'PurchaseFlow', 'ServerType',
    'enableClientExceptionLogging',
    'ShowCEOPLogo', 'ShowSIDLogo', 'SnapshotServiceHostName', 'SwrveEnabled',
    'UseRemoting', 'UseUserBehaviorService', 'UseUserNameFiltering',
    'UserBehaviorServiceHostName', 'arcadegamesurl', 'showwebshoplink',
    'usedongle', 'worldpetmagazine',
    'AdminModule', 'ArtBookModule', 'ClubsModule', 'DesignerModule',
    'DressingModule', 'ForumModule', 'FriendModule', 'EmbeddedGamesModule',
    'MessagingModule', 'ProfileModule', 'MovieModule', 'NewsModule',
    'NotificationCenterModule', 'PaymentModule', 'PaymentModuleExternal',
    'PetModule', 'PictureUploadModule', 'ScrapBlogModuleFlash',
    'ScrapBlogModule', 'ShoppingModule', 'ShoppingModule(e)', 'VideoModule',
  ];
  const allRequested = [...requestedKeys];
  for (const k of FORCE_APP_SETTINGS) {
    if (!allRequested.includes(k)) allRequested.push(k);
  }
  try {
    require('fs').appendFileSync('logs/gas-debug.log',
      `${new Date().toISOString()} batch n=${allRequested.length} hasScrap=${allRequested.includes('ScrapBlogModule')} val=${JSON.stringify(settings['ScrapBlogModule'] || null)}\n`);
  } catch {}
  return allRequested.map((k) =>
    typedAmfObject('MovieStarPlanet.WebService.User.UserService+AppSetting', {
      name: k,
      value: settings[k] !== undefined ? settings[k] : '',
    })
  );
}































const REGNEWUSER = { FEMALE: 1, MALE: 2, UNISEX: 3 };
const CLOTHES_CATEGORY = {
  hair: 1,
  tops: 2,
  bottoms: 3,
  footwear: 10,
  sneakers: 11,
  headwear: 13,
  accessories: 25,
};



























const CLOTHES_CATEGORY_META = {
  1: { Name: 'Hair', SlotTypeId: 1, SlotTypeName: 'HAIR' },
  2: { Name: 'Shirts', SlotTypeId: 2, SlotTypeName: 'TOPS' },
  3: { Name: 'Trousers', SlotTypeId: 3, SlotTypeName: 'BOTTOMS' },
  5: { Name: 'Beard', SlotTypeId: 4, SlotTypeName: 'BEARD' },
  6: { Name: 'Sweaters', SlotTypeId: 2, SlotTypeName: 'TOPS' },
  7: { Name: 'T-shirts', SlotTypeId: 2, SlotTypeName: 'TOPS' },
  8: { Name: 'Shorts', SlotTypeId: 3, SlotTypeName: 'BOTTOMS' },
  9: { Name: 'Skirts', SlotTypeId: 3, SlotTypeName: 'BOTTOMS' },
  10: { Name: 'Shoes', SlotTypeId: 5, SlotTypeName: 'FOOTWEAR' },
  11: { Name: 'Sneakers', SlotTypeId: 5, SlotTypeName: 'FOOTWEAR' },
  12: { Name: 'Boots', SlotTypeId: 5, SlotTypeName: 'FOOTWEAR' },
  13: { Name: 'Hats', SlotTypeId: 6, SlotTypeName: 'HEADWEAR' },
  14: { Name: 'Caps', SlotTypeId: 6, SlotTypeName: 'HEADWEAR' },
  15: { Name: 'Helmets', SlotTypeId: 6, SlotTypeName: 'HEADWEAR' },
  19: { Name: 'Vehicles', SlotTypeId: 8, SlotTypeName: 'STUFF' },
  20: { Name: 'Animals', SlotTypeId: 8, SlotTypeName: 'STUFF' },
  21: { Name: 'Food', SlotTypeId: 8, SlotTypeName: 'STUFF' },
  22: { Name: 'Instruments', SlotTypeId: 8, SlotTypeName: 'STUFF' },
  23: { Name: 'Gadgets', SlotTypeId: 8, SlotTypeName: 'STUFF' },
  24: { Name: 'Stuff', SlotTypeId: 8, SlotTypeName: 'STUFF' },
  25: { Name: 'Accessories', SlotTypeId: 8, SlotTypeName: 'STUFF' },
  26: { Name: 'Earrings', SlotTypeId: 9, SlotTypeName: 'EARRINGS' },
  27: { Name: 'Glasses', SlotTypeId: 7, SlotTypeName: 'GLASSES' },
  28: { Name: 'Nosering', SlotTypeId: 10, SlotTypeName: 'NOSERING' },
  29: { Name: 'Hairthingright', SlotTypeId: 11, SlotTypeName: 'HAIRTHINGRIGHT' },
  30: { Name: 'Hairthingleft', SlotTypeId: 12, SlotTypeName: 'HAIRTHINGLEFT' },
  31: { Name: 'Tatoo', SlotTypeId: 13, SlotTypeName: 'TATOO' },
  32: { Name: 'Cigaret', SlotTypeId: 14, SlotTypeName: 'CIGARET' },
  33: { Name: 'Furniture', SlotTypeId: 8, SlotTypeName: 'STUFF' },
  34: { Name: 'UPPER_RIGHT_ARM_TATOO', SlotTypeId: 16, SlotTypeName: 'TATOO' },
  35: { Name: 'LOWER_RIGHT_ARM_TATOO', SlotTypeId: 17, SlotTypeName: 'TATOO' },
  36: { Name: 'UPPER_LEFT_ARM_TATOO', SlotTypeId: 18, SlotTypeName: 'TATOO' },
  37: { Name: 'LOWER_LEFT_ARM_TATOO', SlotTypeId: 19, SlotTypeName: 'TATOO' },
  38: { Name: 'UPPER_RIGHT_LEG_TATOO', SlotTypeId: 20, SlotTypeName: 'TATOO' },
  39: { Name: 'LOWER_RIGHT_LEG_TATOO', SlotTypeId: 21, SlotTypeName: 'TATOO' },
  40: { Name: 'UPPER_LEFT_LEG_TATOO', SlotTypeId: 22, SlotTypeName: 'TATOO' },
  41: { Name: 'LOWER_LEFT_LEG_TATOO', SlotTypeId: 23, SlotTypeName: 'TATOO' },
  42: { Name: 'TORSO_TATOO', SlotTypeId: 24, SlotTypeName: 'TATOO' },
  43: { Name: 'HIPS_TATOO', SlotTypeId: 25, SlotTypeName: 'TATOO' },
  44: { Name: 'NECK_TATOO', SlotTypeId: 26, SlotTypeName: 'TATOO' },
  45: { Name: 'SCARF', SlotTypeId: 27, SlotTypeName: 'SCARF' },
  46: { Name: 'ANIMATED', SlotTypeId: 8, SlotTypeName: 'STUFF' },
  47: { Name: 'DIAMOND_CHARACTER_EFFECT', SlotTypeId: 8, SlotTypeName: 'STUFF' },
  60: { Name: 'TIGHT_PANTS', SlotTypeId: 3, SlotTypeName: 'BOTTOMS' },
  61: { Name: 'BAGGY_PANTS', SlotTypeId: 3, SlotTypeName: 'BOTTOMS' },
};



function clothesCategoryMeta(categoryId) {
  const id = Number(categoryId);
  return CLOTHES_CATEGORY_META[id] || {
    Name: 'Unknown', SlotTypeId: 1000 + id, SlotTypeName: 'UNKNOWN', unknown: true,
  };
}


function categoriesSharingSlot(slotTypeId) {
  return Object.entries(CLOTHES_CATEGORY_META)
    .filter(([, m]) => m.SlotTypeId === slotTypeId)
    .map(([id, m]) => ({ id: Number(id), name: m.Name }));
}






const SHOP_HIDDEN_ID = -100;




const CLOTH_ADDED_AT = new Map();





function addedAtKey(value) {
  if (!value) return '';
  const ms = value instanceof Date ? value.getTime() : Date.parse(String(value));
  return Number.isFinite(ms) ? new Date(ms).toISOString() : '';
}



function clothByNewness(a, b) {
  const da = CLOTH_ADDED_AT.get(Number(a.ClothesId)) || '';
  const db = CLOTH_ADDED_AT.get(Number(b.ClothesId)) || '';
  if (da === db) return Number(b.ClothesId) - Number(a.ClothesId);
  if (!da) return 1;
  if (!db) return -1;
  return da < db ? 1 : -1;
}
const isHiddenShopCloth = (c) => Number(c.ShopId) === SHOP_HIDDEN_ID;

const shopVisibleClothes = () => Object.values(CLOTHES_CATALOG).filter((c) => !isHiddenShopCloth(c));
const hiddenShopClothes = () => Object.values(CLOTHES_CATALOG).filter((c) => isHiddenShopCloth(c));



const PROP_CATEGORY_IDS = [19, 20, 21, 22, 23, 24, 33, 46, 47];





function distinctBySwf(rows) {
  const seen = new Set();
  return rows.filter((c) => {
    const key = String(c.SWF || '');
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}




const clothesShopClothes = () => distinctBySwf(shopVisibleClothes().filter((c) =>
  Number(c.ShopId) === 0 && !PROP_CATEGORY_IDS.includes(Number(c.ClothesCategoryId))));





const STUFF_FOLDERS = ['animals', 'animated', 'colored', 'food', 'furniture', 'gadgets', 'vehicles'];
const itemShopProps = () => shopVisibleClothes().filter((c) =>
  STUFF_FOLDERS.some((f) => String(c.SWF || '').startsWith(`${f}/`)));





const ITEM_SHOP_CATEGORY_IDS = {
  0: [20],
  1: [22],
  2: [21],
  3: [19],
  4: [23],
  5: [33],
};
function itemShopPool(catId) {
  const all = itemShopProps();
  const cats = ITEM_SHOP_CATEGORY_IDS[Number(catId)];
  if (cats) return all.filter((c) => cats.includes(Number(c.ClothesCategoryId)));
  if (Number(catId) === 6) {
    const claimed = new Set(Object.values(ITEM_SHOP_CATEGORY_IDS).flat());
    return all.filter((c) => !claimed.has(Number(c.ClothesCategoryId)));
  }
  return all;
}

const giftPoolIds = () => shopVisibleClothes().map((c) => Number(c.ClothesId)).sort((a, b) => a - b);










const SHOP_CATEGORY_MAP = {
  1: [2, 6, 7],
  2: [3, 8, 9, 60, 61],
  3: [10, 11, 12, 70, 71],






  4: [13, 14, 15, 25, 26, 27, 28, 29, 30, 31, 32, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46],
  5: [1, 5],
};
function shopCategoryMatches(clothCategoryId, shopCategoryId) {
  if (!Number.isFinite(shopCategoryId) || shopCategoryId === 0) return true;
  const ids = SHOP_CATEGORY_MAP[shopCategoryId];
  if (!ids) return false;
  return ids.includes(Number(clothCategoryId));
}
function clothesCategory(categoryId) {
  const meta = clothesCategoryMeta(categoryId);
  return typedAmfObject('MovieStarPlanet.DBML.ClothesCategory', {
    ClothesCategoryId: Number(categoryId),
    Name: meta.Name,
    SlotTypeId: meta.SlotTypeId,
    SlotType: typedAmfObject('MovieStarPlanet.Model.Actor.ValueObjects.UiActorClothesSlotType', {
      SlotTypeId: meta.SlotTypeId,
      Name: meta.SlotTypeName,
    }),
  });
}

















const FACE_DEFAULT_COLORS = {
  eye: '0x0000ff,0x000000',
  mouth: '0xff0000',
  eyeshadow: '0x000000,0x808080',
  nose: '',
};
function facePart(alias, idField, id, name, swf, regNewUser, dragonBone, skinId, defaultColors, kind) {
  return typedAmfObject(alias, {
    [idField]: id,
    Name: name,
    SWF: swf,




    Price: 100,
    DiamondsPrice: 0,
    Vip: 0,
    Discount: 0,
    isNew: 0,
    sortorder: id,
    SkinId: 0,


    DefaultColors: String(defaultColors || (FACE_DEFAULT_COLORS[kind] || '')),
    hidden: false,











    DragonBone: dragonBone !== undefined ? dragonBone : alias === 'EyeShadow',
    RegNewUser: regNewUser,
    SkinId: skinId || 0,
  });
}

function cloth(id, name, swf, categoryId, filename, shopId, regNewUser, scale) {



  return typedAmfObject('MovieStarPlanet.DBML.Cloth', {
    ClothesId: id,
    Name: name,
    SWF: swf,








    Filename: filename || '',
    ClothesCategoryId: categoryId,
    ClothesCategory: clothesCategory(categoryId),




    Price: 100,
    DiamondsPrice: 0,


    ShopId: shopId || 0,
    SkinId: 0,
    Scale: scale || 1,
    Vip: 0,
    RegNewUser: regNewUser || REGNEWUSER.UNISEX,
    sortorder: id,
    isNew: 0,
    Discount: 0,
    MouseAction: 0,
    ColorScheme: '',
    ThemeId: 0,
  });
}



























const EYE_CATALOG = {











  1: facePart('Eye', 'EyeId', 1, 'Eyes', 'Eyes_Female_PerfectLashes_DG', REGNEWUSER.FEMALE, true),
  12: facePart('Eye', 'EyeId', 12, 'The Man', 'Honey_male_eyes_2_2009', REGNEWUSER.MALE),


  101: facePart('Eye', 'EyeId', 101, 'Eyes 1', 'eyes_1', REGNEWUSER.UNISEX, false, 0),
  102: facePart('Eye', 'EyeId', 102, 'Female Eyes 2', 'female_eyes_2', REGNEWUSER.FEMALE, false, 1),
  103: facePart('Eye', 'EyeId', 103, 'Male Eyes 1', 'MaleEyes1', REGNEWUSER.MALE, false, 2),
  104: facePart('Eye', 'EyeId', 104, 'Male Eye 1', 'male_eye1', REGNEWUSER.MALE, false, 2),
  105: facePart('Eye', 'EyeId', 105, 'Asian Eyes', '2011_femaleasianeyes', REGNEWUSER.FEMALE, false, 1),
  106: facePart('Eye', 'EyeId', 106, 'Female Eyes 3', '2011_femaleeyes_3', REGNEWUSER.FEMALE, false, 1),
  107: facePart('Eye', 'EyeId', 107, 'Female Eyes 2011', 'female_eyes_2011', REGNEWUSER.FEMALE, false, 1),
  108: facePart('Eye', 'EyeId', 108, 'Female Eyes 2011 2', 'female_eyes_2011_2', REGNEWUSER.FEMALE, false, 1),
  109: facePart('Eye', 'EyeId', 109, 'Seventies Eyes', 'female_eyes_2011_Seventies', REGNEWUSER.FEMALE, false, 1),
  110: facePart('Eye', 'EyeId', 110, 'Amusement Eyes', 'female_eyes_2011_amusementpark', REGNEWUSER.FEMALE, false, 1),
  111: facePart('Eye', 'EyeId', 111, 'Bling Eyes', 'female_eyes_2011_bling', REGNEWUSER.FEMALE, false, 1),
  112: facePart('Eye', 'EyeId', 112, 'Bling Eyes 2', 'female_eyes_2011_bling_2', REGNEWUSER.FEMALE, false, 1),
  113: facePart('Eye', 'EyeId', 113, 'Party Eyes', 'female_eyes_2011_party', REGNEWUSER.FEMALE, false, 1),
  114: facePart('Eye', 'EyeId', 114, 'Rococo Eyes', 'female_eyes_2011_rococo', REGNEWUSER.FEMALE, false, 1),
  115: facePart('Eye', 'EyeId', 115, 'Sweetstuff Eyes', 'female_eyes_2012_sweetstuff2_ms', REGNEWUSER.FEMALE, false, 1),
  116: facePart('Eye', 'EyeId', 116, 'Cat Eyes', 'female_cateyes_2013__ms', REGNEWUSER.FEMALE, false, 1),
  117: facePart('Eye', 'EyeId', 117, 'Galaxy Love Eyes', 'galaxylove_2011_female_eyes', REGNEWUSER.FEMALE, false, 1),
  118: facePart('Eye', 'EyeId', 118, 'Honey Eyes', 'Honey_female_eyes_2_2009', REGNEWUSER.FEMALE, false, 1),
  119: facePart('Eye', 'EyeId', 119, 'Male Eyes 2', 'MaleEyes2', REGNEWUSER.MALE, false, 2),
  120: facePart('Eye', 'EyeId', 120, 'Male Eye 2', 'male_eye2', REGNEWUSER.MALE, false, 2),
  121: facePart('Eye', 'EyeId', 121, 'Asian Eyes 3', 'male_eyes_2011_asieneyes_3', REGNEWUSER.MALE, false, 2),
  122: facePart('Eye', 'EyeId', 122, 'Freakshow Eyes', 'male_eyes_2011_freakshow', REGNEWUSER.MALE, false, 2),



  130: facePart('Eye', 'EyeId', 130, 'Asian 2013', 'Eyes_Asian_2013', REGNEWUSER.FEMALE, true, 1),
  131: facePart('Eye', 'EyeId', 131, 'Asian Cutie 2013', 'Eyes_AsianCutie_2013', REGNEWUSER.FEMALE, true, 1),
  132: facePart('Eye', 'EyeId', 132, 'Bling 2013', 'Eyes_Bling_2013_new', REGNEWUSER.FEMALE, true, 1),
  133: facePart('Eye', 'EyeId', 133, 'Cat Eyes 2013', 'Eyes_CatEyes_2013', REGNEWUSER.FEMALE, true, 1),
  134: facePart('Eye', 'EyeId', 134, 'Dazzling', 'Eyes_Female_Dazzling_FJ', REGNEWUSER.FEMALE, true, 1),
  135: facePart('Eye', 'EyeId', 135, 'Feline', 'Eyes_Female_Feline_DG', REGNEWUSER.FEMALE, true, 1),
  136: facePart('Eye', 'EyeId', 136, 'Giselle', 'Eyes_Female_Giselle_MF', REGNEWUSER.FEMALE, true, 1),
  137: facePart('Eye', 'EyeId', 137, 'Megan', 'Eyes_Female_Megan_MF', REGNEWUSER.FEMALE, true, 1),
  138: facePart('Eye', 'EyeId', 138, 'Twiggy', 'Eyes_Female_Twiggy_DG', REGNEWUSER.FEMALE, true, 1),
  139: facePart('Eye', 'EyeId', 139, 'Girl Next Door', 'Eyes_GirlNextDoor_2013', REGNEWUSER.FEMALE, true, 1),
  140: facePart('Eye', 'EyeId', 140, 'Glitter Galore', 'Eyes_GlitterGalore_2013', REGNEWUSER.FEMALE, true, 1),
  141: facePart('Eye', 'EyeId', 141, 'Party Perfect', 'Eyes_PartyPerfect_2013', REGNEWUSER.FEMALE, true, 1),
  142: facePart('Eye', 'EyeId', 142, 'Pretty Perfect', 'Eyes_PrettyPerfect_2013', REGNEWUSER.FEMALE, true, 1),
  143: facePart('Eye', 'EyeId', 143, 'Cutie Eyes', 'cutie_female_eyes_2018_3_ms', REGNEWUSER.FEMALE, true, 1),
  144: facePart('Eye', 'EyeId', 144, 'Boy Next Door', 'Eyes_BoyNextDoor_2013', REGNEWUSER.MALE, true, 2),
  145: facePart('Eye', 'EyeId', 145, 'Honest Hero', 'Eyes_HonestHero_2013', REGNEWUSER.MALE, true, 2),
  146: facePart('Eye', 'EyeId', 146, 'Goth', 'Eyes_Male_Goth_DG', REGNEWUSER.MALE, true, 2),
  147: facePart('Eye', 'EyeId', 147, 'Josh', 'Eyes_Male_Josh_mf', REGNEWUSER.MALE, true, 2),
  148: facePart('Eye', 'EyeId', 148, 'Ronaldo', 'Eyes_Male_Ronaldo_02_rd', REGNEWUSER.MALE, true, 2),
  149: facePart('Eye', 'EyeId', 149, 'Movie Star', 'Eyes_MovieStar_2013', REGNEWUSER.MALE, true, 2),
  150: facePart('Eye', 'EyeId', 150, 'Shady Sunday', 'Eyes_ShadySunday_2013', REGNEWUSER.MALE, true, 2),
  151: facePart('Eye', 'EyeId', 151, 'The Man', 'Eyes_TheMan_2013', REGNEWUSER.MALE, true, 2),
  152: facePart('Eye', 'EyeId', 152, 'The Man Blue', 'eyes_themanblue_2_2013', REGNEWUSER.MALE, true, 2),
  153: facePart('Eye', 'EyeId', 153, 'Cutie Eyes Boy', 'cutie_male_eyes_2018_3_ms', REGNEWUSER.MALE, true, 2),
  154: facePart('Eye', 'EyeId', 154, 'Alien', 'Eyes_Alien_2013', REGNEWUSER.UNISEX, true, 0),
};
const NOSE_CATALOG = {



  1: facePart('Nose', 'NoseId', 1, 'Standard Nose', 'nose_2', REGNEWUSER.FEMALE),
  4: facePart('Nose', 'NoseId', 4, 'Regular', 'nose_3', REGNEWUSER.MALE),
  101: facePart('Nose', 'NoseId', 101, 'Nose 1', 'nose_1', REGNEWUSER.UNISEX, false, 0),
  102: facePart('Nose', 'NoseId', 102, 'Nose 4', 'nose_4', REGNEWUSER.UNISEX, false, 0),
  103: facePart('Nose', 'NoseId', 103, 'Nose 5', 'nose_5', REGNEWUSER.UNISEX, false, 0),
  104: facePart('Nose', 'NoseId', 104, 'Nose 6', 'nose_6', REGNEWUSER.UNISEX, false, 0),
  105: facePart('Nose', 'NoseId', 105, 'Nose 7', 'nose_7', REGNEWUSER.UNISEX, false, 0),
  106: facePart('Nose', 'NoseId', 106, 'Nose 8', 'nose_8', REGNEWUSER.UNISEX, false, 0),
  107: facePart('Nose', 'NoseId', 107, 'Nose 8 Freckles', 'nose_8_freckles', REGNEWUSER.UNISEX, false, 0),
  108: facePart('Nose', 'NoseId', 108, 'Nose 9 Freckles', 'nose_9_freckles', REGNEWUSER.UNISEX, false, 0),
  109: facePart('Nose', 'NoseId', 109, 'Honey Nose', 'honey_nose_7', REGNEWUSER.UNISEX, false, 0),
  110: facePart('Nose', 'NoseId', 110, 'Cat Nose', 'catsnose3_2013_ms', REGNEWUSER.UNISEX, false, 0),
};
const MOUTH_CATALOG = {
  1: facePart('Mouth', 'MouthId', 1, 'mouth', 'female_mouth_1', REGNEWUSER.FEMALE),
  4: facePart('Mouth', 'MouthId', 4, 'Basic Boy', 'male_mouth_1', REGNEWUSER.MALE),
  101: facePart('Mouth', 'MouthId', 101, 'Perfect Pixi', 'Female_mouth_2012_PerfectPixi3_ms', REGNEWUSER.FEMALE, false, 1),
  102: facePart('Mouth', 'MouthId', 102, 'Perfect Pout', 'female_mouth_2012_perfectpout_ms', REGNEWUSER.FEMALE, false, 1),
  103: facePart('Mouth', 'MouthId', 103, 'Female Mouth 3', 'female_mouth_3', REGNEWUSER.FEMALE, false, 1),
  104: facePart('Mouth', 'MouthId', 104, 'Male Mouth 2', 'male_mouth_2', REGNEWUSER.MALE, false, 2),
  105: facePart('Mouth', 'MouthId', 105, 'Female Mouth 2', 'female_mouth_2', REGNEWUSER.FEMALE, false, 1),
  106: facePart('Mouth', 'MouthId', 106, 'Female Mouth 4', 'female_mouth_4', REGNEWUSER.FEMALE, false, 1),
  107: facePart('Mouth', 'MouthId', 107, 'Eternal Love Lips', 'eternallove_2011_femalelips_nd', REGNEWUSER.FEMALE, false, 1),
  108: facePart('Mouth', 'MouthId', 108, 'Male Mouth 3', 'male_mouth_3_2009', REGNEWUSER.MALE, false, 2),
  109: facePart('Mouth', 'MouthId', 109, 'Male Mouth 4', 'male_mouth_4', REGNEWUSER.MALE, false, 2),
  110: facePart('Mouth', 'MouthId', 110, 'Beard', 'male_mouth_beard', REGNEWUSER.MALE, false, 2),
  111: facePart('Mouth', 'MouthId', 111, 'Pool Party Expressions', 'poolparty_2011_mouthexpressions4', REGNEWUSER.UNISEX, false, 0),
};




const CLOTHES_CATALOG = {













  1: cloth(1, 'Hair 1', 'hair_1/hair_1', CLOTHES_CATEGORY.hair),
  2: cloth(2, 'Top 1', 'female_top_2009_1', CLOTHES_CATEGORY.tops, '', 0, REGNEWUSER.FEMALE),
  3: cloth(3, 'Bottom 1', 'bottom_1', CLOTHES_CATEGORY.bottoms),
  4: cloth(4, 'Shoes 1', 'sneakers_1', CLOTHES_CATEGORY.footwear),



  108: cloth(108, 'Boy Tee', 'male_top_2009_1', CLOTHES_CATEGORY.tops, '', 0, REGNEWUSER.MALE),
  109: cloth(109, 'Boy Hair', 'hair_boys_Honey_2', CLOTHES_CATEGORY.hair, '', 0, REGNEWUSER.MALE),















  101: cloth(101, 'Anchor Girl Hair 2015', 'AnchorGirl_Hair_2015', CLOTHES_CATEGORY.hair,
    '', SHOP_HIDDEN_ID, REGNEWUSER.FEMALE),
  102: cloth(102, 'Anchor Girl Top FJ 2015', 'AnchorGirl_Top_FJ_2015', CLOTHES_CATEGORY.tops,
    '', SHOP_HIDDEN_ID, REGNEWUSER.FEMALE),
  103: cloth(103, 'Anchor Girl Bow 2015', 'AnchorGirl_Bow_2015', CLOTHES_CATEGORY.headwear,
    '', SHOP_HIDDEN_ID, REGNEWUSER.FEMALE),
  104: cloth(104, 'Anchor Girl Headphones 2015', 'AnchorGirl_Headphones_2015', CLOTHES_CATEGORY.headwear,
    '', SHOP_HIDDEN_ID, REGNEWUSER.FEMALE),
  105: cloth(105, 'Anchor Girl Sneaks 2015', 'AnchorGirlSneaks_2015_02', CLOTHES_CATEGORY.sneakers,
    '', SHOP_HIDDEN_ID, REGNEWUSER.FEMALE),
  106: cloth(106, 'Anchor Girl Melon Bag 2015', 'AnchorGirl_MelonBag_2015', CLOTHES_CATEGORY.accessories,
    '', SHOP_HIDDEN_ID, REGNEWUSER.FEMALE),
  107: cloth(107, 'Anchor Girl Blush', 'AnchorGirl_Blush', CLOTHES_CATEGORY.accessories,
    '', SHOP_HIDDEN_ID, REGNEWUSER.FEMALE),
};





const REGISTER_CATEGORY_IDS = new Set(
  [1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 60, 61, 70, 71],
);



const REGISTER_CLOTHES_GROUPS = {
  hair: [1, 5],
  tops: [2, 6, 7],
  bottoms: [3, 8, 9, 60, 61],
  footwear: [10, 11, 12, 70, 71],
  headwear: [13, 14, 15],
};

















const REGISTER_PICKER = {
  eyes: {


    female: [1, 134, 138],
    male: [144, 147, 149],
  },
  noses: {





    female: [103, 104, 106],
    male: [1, 4, 102],
  },
  mouths: {
    female: [1, 101, 102],
    male: [4, 104, 109],
  },
  hair: {
    female: [2406, 2320, 2362, 2357, 143, 142, 2336, 2355, 2392],
    male: [312, 502, 1822, 923, 2136, 1042, 1043, 1947, 672],
  },
  tops: {



    female: [2465, 2447, 2491, 2499, 2471, 2496, 2579, 129, 2520],
    male: [2014, 1234, 1233, 1319, 691, 2076, 950, 117, 1891],
  },
  bottoms: {
    female: [2673, 1224, 2691, 2664, 935, 1246, 2683, 2690, 927],
    male: [845, 846, 2073, 947, 2011, 2194, 394, 45, 921],
  },
  footwear: {
    female: [2650, 2629, 2607, 2634, 2594, 2657, 2624],
    male: [825, 917, 2644, 2591, 2608, 2599, 2616],
    both: [2641, 2626],
  },
  headwear: {
    female: [124, 2227, 293, 88, 1222],
    male: [434, 1123],
    both: [674, 505],
  },
};



function withRegNewUser(item, regNewUser) {
  if (!item || Number(item.RegNewUser) === regNewUser) return item;
  const props = Object.assign({}, item, { RegNewUser: regNewUser });
  delete props.__class;
  return typedAmfObject(item.__class, props);
}

function registerFaceParts(catalog, spec, kind) {
  const picked = [];
  const seen = new Set();
  const add = (id, gender) => {
    if (seen.has(id)) return;
    const item = catalog[id];
    if (!item) {
      console.log(`[REGISTER] ${kind} id ${id} is not in the catalog, skipped`);
      return;
    }
    seen.add(id);
    picked.push(withRegNewUser(item, gender));
  };

  // Try hardcoded IDs first
  for (const id of spec.female || []) add(id, REGNEWUSER.FEMALE);
  for (const id of spec.male || []) add(id, REGNEWUSER.MALE);
  for (const id of spec.both || []) add(id, REGNEWUSER.UNISEX);

  // If no items were picked (hardcoded IDs don't exist), fall back to dynamic selection
  if (picked.length === 0) {
    const items = Object.values(catalog);
    // Female
    const femaleItems = items.filter((i) => Number(i.RegNewUser) === REGNEWUSER.FEMALE || Number(i.RegNewUser) === REGNEWUSER.UNISEX).slice(0, 3);
    for (const item of femaleItems) {
      const id = Number(item[FACE_ID_FIELD[kind]]);
      if (seen.has(id)) continue;
      seen.add(id);
      picked.push(withRegNewUser(item, REGNEWUSER.FEMALE));
    }
    // Male
    const maleItems = items.filter((i) => Number(i.RegNewUser) === REGNEWUSER.MALE || Number(i.RegNewUser) === REGNEWUSER.UNISEX).slice(0, 3);
    for (const item of maleItems) {
      const id = Number(item[FACE_ID_FIELD[kind]]);
      if (seen.has(id)) continue;
      seen.add(id);
      picked.push(withRegNewUser(item, REGNEWUSER.MALE));
    }
  }

  return picked;
}

function registerClothes() {
  const out = [];
  const seen = new Set();

  // Dynamic selection: pick items from the full catalog for the character creator.
  // Instead of hardcoded IDs (which may not exist in the full catalog),
  // select the first N non-hidden items per category group per gender.
  const groups = [
    { name: 'hair', cats: [1, 5], count: 9 },
    { name: 'tops', cats: [2, 6, 7], count: 9 },
    { name: 'bottoms', cats: [3, 8, 9, 60, 61], count: 9 },
    { name: 'footwear', cats: [10, 11, 12, 70, 71], count: 7 },
    { name: 'headwear', cats: [13, 14, 15], count: 5 },
  ];

  for (const { cats, count } of groups) {
    for (const gender of [REGNEWUSER.FEMALE, REGNEWUSER.MALE]) {
      const candidates = Object.values(CLOTHES_CATALOG).filter((c) =>
        cats.includes(Number(c.ClothesCategoryId)) &&
        (Number(c.RegNewUser) === gender || Number(c.RegNewUser) === REGNEWUSER.UNISEX) &&
        !isHiddenShopCloth(c)
      );
      let added = 0;
      for (const item of candidates) {
        if (added >= count) break;
        if (seen.has(Number(item.ClothesId))) continue;
        seen.add(Number(item.ClothesId));
        out.push(withRegNewUser(item, gender));
        added++;
      }
    }
  }

  // Also add shop clothes with showInRegister
  for (const c of clothesShopClothes()) {
    if (c.showInRegister !== true || seen.has(Number(c.ClothesId))) continue;
    if (!REGISTER_CATEGORY_IDS.has(Number(c.ClothesCategoryId))) continue;
    out.push(c);
  }
  console.log('[REGISTER] registerClothes() returned ' + out.length + ' items, CLOTHES_CATALOG size=' + Object.keys(CLOTHES_CATALOG).length);
  return out;
}

async function buildRegisterNewUserData() {
  await ensureCatalogReady();
  return typedAmfObject('RegisterNewUserData', {
    eyes: registerFaceParts(EYE_CATALOG, REGISTER_PICKER.eyes, 'eye'),
    noses: registerFaceParts(NOSE_CATALOG, REGISTER_PICKER.noses, 'nose'),
    mouths: registerFaceParts(MOUTH_CATALOG, REGISTER_PICKER.mouths, 'mouth'),
    eyeShadows: [],





    clothes: registerClothes(),
  });
}




async function buildBeautyClinicData() {
  await ensureCatalogReady();



  const clothes = clothesShopClothes().filter((c) =>
    c.showInRegister !== false && REGISTER_CATEGORY_IDS.has(Number(c.ClothesCategoryId)));
  return typedAmfObject('RegisterNewUserData', {
    eyes: Object.values(EYE_CATALOG),
    noses: Object.values(NOSE_CATALOG),
    mouths: Object.values(MOUTH_CATALOG),
    eyeShadows: [],
    clothes,
  });
}







const LOGIN_FEATURES = [

  'FAME_MAGAZINE',



  'EXTENDED_GIFTING',
];
function featureVO(name, index) {
  return typedAmfObject('MovieStarPlanet.Model.Features.ValueObjects.FeatureVO', {
    FeatureId: index + 1,
    Name: name,
    Platforms: typedAmfObject('flex.messaging.io.ArrayCollection', { source: [0] }),
  });
}











function buildActorClothesRels(actorId, clothesIds, wornIds, colorMap) {


  const worn = wornIds === null || wornIds === undefined ? new Set() : new Set(wornIds);








  return clothesIds
    .map((id) => CLOTHES_CATALOG[id])
    .filter(Boolean)
    .map((clothItem) =>
      typedAmfObject('MovieStarPlanet.DBML.ActorClothesRel', {



        ActorClothesRelId: clothItem.ClothesId,
        ActorId: actorId,
        ClothesId: clothItem.ClothesId,
        Color: (colorMap && colorMap[clothItem.ClothesId]) || '',
        IsWearing: worn.has(clothItem.ClothesId) ? 1 : 0,
        x: 0,
        y: 0,
        Cloth: clothItem,
      }),
    );
}










const DIAMOND_EFFECT = {
  ClothesId: 5687,
  Name: 'Diamond Character Effect',
  SWF: 'SuperDuperClothingBlingBlingAnimated',
  CategoryId: 47,
  Scale: 0.3,
};







function diamondEffectRel(actorId, until = null) {
  return typedAmfObject('MovieStarPlanet.DBML.ActorClothesRel', {
    ActorClothesRelId: DIAMOND_EFFECT.ClothesId,
    ActorId: actorId,
    ClothesId: DIAMOND_EFFECT.ClothesId,
    Color: until ? utcString(until) : '',
    IsWearing: 1,
    x: 0,
    y: 0,
    Cloth: cloth(DIAMOND_EFFECT.ClothesId, DIAMOND_EFFECT.Name, DIAMOND_EFFECT.SWF,
      DIAMOND_EFFECT.CategoryId, '', SHOP_HIDDEN_ID, REGNEWUSER.UNISEX, DIAMOND_EFFECT.Scale),
  });
}






function buildLookObject(t, ctx) {
  const actorId = anchorIdFor(t.actorId);
  const creatorId = anchorIdFor(t.creatorId || t.actorId);
  const names = (ctx && ctx.names) || null;
  const actorName = (names && names.get(Number(t.actorId))) || t.actorName || '';
  const creatorName = (names && names.get(Number(t.creatorId))) || t.creatorName || actorName;
  return typedAmfObject('MovieStarPlanet.DBML.LookItem', {
    LookId: t.lookId,
    ActorId: actorId,
    actorName,
    CreatorId: creatorId,
    creatorName,
    Created: new Date(t.created),
    Headline: t.headline || '',
    LookData: null,
    Likes: t.likes || 0,
    Sells: t.sells || 0,
    LookActorLikes: typedAmfObject('flex.messaging.io.ArrayCollection', { source: [] }),
    LastEditedOn: new Date(t.lastEdited || t.created),
  });
}


async function lookupActorNames(rows) {
  const ids = [...new Set(
    rows.flatMap((r) => [Number(r.actorId), Number(r.creatorId)]).filter((n) => Number.isFinite(n) && n > 0)
  )];
  const accounts = await Promise.all(ids.map((id) => db.findAccountByActorId(id).catch(() => null)));
  const names = new Map();
  accounts.forEach((acc) => { if (acc) names.set(Number(acc.actor_id), acc.username); });
  return names;
}

async function buildLookPage(r, ctx) {
  const rows = r.items || [];
  const names = await lookupActorNames(rows);
  const pageCtx = { ...(ctx || {}), names };
  return typedAmfObject('MovieStarPlanet.WebService.Looks.AMFLookService+PagedLookList', {
    totalRecords: r.total,
    pageindex: r.page,
    pagesize: r.size,
    items: rows.map((t) => buildLookObject(t, pageCtx)),
  });
}






const IMAGE_UPLOAD_ALIAS = 'MovieStarPlanet.WebService.ImageUpload.ImageUpload';
const IMAGE_UPLOAD_PAGER_ALIAS = 'MovieStarPlanet.WebService.WebService+PagerResult`1'
  + '[[MovieStarPlanet.WebService.ImageUpload.ImageUpload, MSPWebservice,'
  + ' Version=1.0.0.0, Culture=neutral, PublicKeyToken=null]]';
const IMAGE_UPLOAD_RESPONSE_ALIAS = 'MovieStarPlanet.WebService.ImageUpload.ImageUploadResponse';
const IMAGE_UPLOAD_POLL_ALIAS = 'MovieStarPlanet.WebService.ImageUpload.ImageUploadPollResponse';


const IMAGE_RESPONSE = {
  OKAY: 0,
  EXCEPTION: -1,
  USED_UPLOADS: -2,
  MISSING_DIAMONDS: -3,
  MISSING_IMAGE: -4,
  INVALID_STATUS: -5,
  CANT_LIKE: -6,
};



async function photoOwnerSummaries(rows) {
  const ids = [...new Set(rows.map((r) => Number(r.actorId)).filter((n) => Number.isFinite(n) && n > 0))];
  const accounts = await Promise.all(ids.map((id) => db.findAccountByActorId(id).catch(() => null)));
  const owners = new Map();
  accounts.forEach((acc) => { if (acc) owners.set(Number(acc.actor_id), acc); });
  return owners;
}

function buildImageUploadObject(row, ctx) {
  const owners = (ctx && ctx.owners) || new Map();
  const owner = owners.get(Number(row.actorId)) || null;
  const viewer = Number(ctx && ctx.viewerId) || 0;
  const likedBy = (Array.isArray(row.likedBy) ? row.likedBy : []).map(Number);
  const membership = owner && owner.membership_timeout ? new Date(owner.membership_timeout) : null;
  return typedAmfObject(IMAGE_UPLOAD_ALIAS, {
    ImageUploadId: Number(row.imageUploadId) || 0,
    ActorId: Number(row.actorId) || 0,
    Guid: String(row.guid || ''),
    Headline: String(row.headline || ''),
    Uploaded: new Date(row.uploaded || Date.now()),
    Likes: Number(row.likes) || 0,
    Views: Number(row.views) || 0,
    CommentsCount: Number(row.commentsCount) || 0,
    Status: Number(row.status) || 0,
    Published: row.published !== false,
    hasLiked: likedBy.includes(viewer),
    ActorName: owner ? String(owner.username || '') : '',
    VipTier: Number.isFinite(Number(owner && owner.vip_tier)) ? Number(owner.vip_tier) : -1,
    IsVip: !!(membership && membership.getTime() > Date.now()),
    DeletedDate: null,
    HasBlockedOwner: false,
  });
}

async function buildImageUploadPage(r, viewerId) {
  const rows = r.items || [];
  const owners = await photoOwnerSummaries(rows);
  return typedAmfObject(IMAGE_UPLOAD_PAGER_ALIAS, {
    totalRecords: r.total,
    pageindex: r.page,
    pagesize: r.size,
    items: rows.map((row) => buildImageUploadObject(row, { owners, viewerId })),
  });
}



async function buildImageUploadList(rows, viewerId) {
  const owners = await photoOwnerSummaries(rows || []);
  return (rows || []).map((row) => buildImageUploadObject(row, { owners, viewerId }));
}

function imageUploadResponse(code, row, ctx) {
  return typedAmfObject(IMAGE_UPLOAD_RESPONSE_ALIAS, {
    Code: code,
    Response: '',
    Data: row ? buildImageUploadObject(row, ctx) : null,
  });
}

async function photoContext(rows, viewerId) {
  return { owners: await photoOwnerSummaries(rows || []), viewerId };
}



async function photoIdFromTail(tail) {
  for (const c of (Array.isArray(tail) ? tail : [])) {
    const id = Number(c);
    if (Number.isFinite(id) && id > 0 && (await db.getImageUpload(id))) return id;
  }
  return 0;
}



async function actingActorId(args, fallbacks) {
  const ticket = sessionTicketFromArgs(args);
  const fromTicket = ticket ? await db.findActorIdByTicket(ticket).catch(() => null) : null;
  const id = Number(fromTicket);
  if (Number.isFinite(id) && id > 0) return resolveActorId(id);
  for (const c of (fallbacks || [])) {
    const n = Number(c);
    if (Number.isFinite(n) && n > 0) return resolveActorId(n);
  }
  return 0;
}



const IMAGE_UPLOADS_PER_DAY = 10;
async function remainingUploads(actorId, privileged) {
  if (!actorId) return IMAGE_UPLOADS_PER_DAY;
  const allowance = privileged ? IMAGE_UPLOADS_PER_DAY * 2 : IMAGE_UPLOADS_PER_DAY;
  return Math.max(0, allowance - (await db.countImageUploadsToday(actorId) || 0));
}









function pictureBytesFrom(raw) {
  const candidates = [];
  if (Buffer.isBuffer(raw)) candidates.push(raw);
  else if (typeof raw === 'string') candidates.push(Buffer.from(raw, 'base64'), Buffer.from(raw, 'latin1'));
  else if (Array.isArray(raw)) candidates.push(Buffer.from(raw.map((n) => Number(n) & 0xff)));
  const isImage = (b) => b && b.length > 100
    && ((b[0] === 0xFF && b[1] === 0xD8) || (b[0] === 0x89 && b[1] === 0x50));
  return candidates.find(isImage) || null;
}

async function storePictureBytes(args, thumbnail) {
  try {
    const actorId = Number(args && args[2]) || 0;
    const guid = String((args && args[3]) || '');
    if (!guid) return false;
    const bytes = pictureBytesFrom(args && args[5]);
    const row = await db.saveImageUploadPicture(actorId, guid, bytes, thumbnail);
    console.log(`[PHOTO] ${thumbnail ? 'thumbnail' : 'picture'} guid=${guid} actor=${actorId} stored=${!!row}`);
    return !!row;
  } catch (e) {
    console.log('[PHOTO] picture store failed:', e.message);
    return false;
  }
}






const LOOK_FALLBACK_CLOTHES = [1, 2, 3, 4];
async function ensureLookBlob(t) {
  try {
    const existing = await db.getLookBlob(t.lookId);




    if (existing && existing.length >= 20 && (existing[0] === 0x0a || existing[0] === 0x11)) return;
    const ids = (Array.isArray(t.clothesIds) ? t.clothesIds : [])
      .map(Number).filter((id) => CLOTHES_CATALOG[id]);
    const useIds = ids.length ? ids : LOOK_FALLBACK_CLOTHES;
    const clothesMin = useIds.map((id) => {
      const c = CLOTHES_CATALOG[id];
      return {
        ActorClothesRelId: 0,
        ClothesId: id,
        Color: '',
        SWF: c.SWF,
        Filename: c.Filename || '',
        Scale: c.Scale || 1,
        SkinId: c.SkinId || 0,
        ClothesCategoryId: c.ClothesCategoryId,
        ColorScheme: c.ColorScheme || '',
        isWearing: 1,
      };
    });
    const bytes = amf3.encode({
      actorId: Number(t.actorId) || 0,
      ClothesMin: clothesMin,
      SkinColor: '',
      Eye: null,
      EyeColors: '',
      EyeShadow: null,
      EyeShadowColors: '',
      Nose: null,
      Mouth: null,
      MouthColors: '',
    });
    await db.saveLookBlob(t.lookId, bytes);
  } catch (e) {
    console.log(`[LOOK] blob synth failed look=${t.lookId}: ${e.message}`);
  }
}
async function ensureLookBlobs(rows) {
  for (const t of rows) await ensureLookBlob(t);
}





function tailArgs(args) {
  if (Array.isArray(args) && args.length > 0 && args[0] && typeof args[0] === 'object'
    && ('Ticket' in args[0] || 'ticket' in args[0])) return args.slice(1);
  return Array.isArray(args) ? args : [];
}
function asArray(v) {
  if (Array.isArray(v)) return v;
  if (v && typeof v === 'object') return Object.values(v);
  return [];
}







const ANCHOR_IDS = { 3: 586684, 4: 288826 };
function resolveActorId(id) {
  const n = Number(id);
  return Object.prototype.hasOwnProperty.call(ANCHOR_IDS, n) ? ANCHOR_IDS[n] : n;
}





const ACTOR_ID_TO_ANCHOR = { 586684: 3, 288826: 4 };
function anchorIdFor(id) {
  const n = Number(id);
  return Object.prototype.hasOwnProperty.call(ACTOR_ID_TO_ANCHOR, n) ? ACTOR_ID_TO_ANCHOR[n] : n;
}





function plausibleActorId(id) {
  const n = Number(id);
  return Number.isInteger(n) && n > 0 && n < 1e9;
}





function messagingActorRow(row) {
  const timeout = row.MembershipTimeoutDate instanceof Date
    ? row.MembershipTimeoutDate
    : new Date(Number(row.MembershipTimeoutDate) || 0);
  return typedAmfObject('MovieStarPlanet.WebService.Messaging.MessagingActor', {
    ActorId: Number(row.ActorId) || 0,
    Name: String(row.Name || ''),
    IsExtra: Number(row.IsExtra) || 0,
    MembershipTimeoutDate: timeout,
  });
}




async function resolveActorFromTicket(args) {
  try {
    const ctx = args && args[0];
    const ticket = ctx && (ctx.Ticket || ctx.ticket);
    if (!ticket) return 0;
    const id = await db.findActorIdByTicket(ticket);
    return plausibleActorId(id) ? Number(id) : 0;
  } catch {
    return 0;
  }
}





const WHEEL_AWARDS_PER_DAY = {
  basicwheel: 1,
  basicvipWheel: 1,
  wheel: 1,
  vipWheel: 1,
  superwheel: 1,
  supervipWheel: 1,
  elitewheel: 1,
  eliteVipWheel: 1,
  starwheel: 1,
  starVipWheel: 1,
};





const WHEEL_SPINS_NON_VIP = 1;
const WHEEL_SPINS_VIP = 4;












async function isVipActor(actorId) {
  try {
    const acc = await db.findAccountByActorId(Number(actorId));
    if (!acc) return false;
    const until = acc.membership_timeout ?? acc.membershipTimeout;
    if (!until) return false;
    const ts = new Date(until).getTime();
    return Number.isFinite(ts) && ts > Date.now();
  } catch {
    return false;
  }
}


const SPIN_AGAIN_PRICE = 5;




const ACTIVE_NEWS = [
  {
    id: 1001,
    date: '2026-01-05T09:00:00Z',
    headline: 'Welcome to the MovieStarPlanet server',
    description: 'Pick an outfit, meet new friends and start your career.',





    swf: 'become_rich_famous.swf',
    scrapBlogId: 0,
  },
  {
    id: 1002,
    date: '2026-01-06T09:00:00Z',
    headline: 'Play with your pets',
    description: 'Adopt a pet and take it with you.',
    swf: 'play_with_your_pets.swf',
    scrapBlogId: 0,
  },
  {
    id: 1003,
    date: '2026-01-07T09:00:00Z',
    headline: 'Create a movie and become famous',
    description: 'Write, shoot and star in your own movie.',
    swf: 'make_your_own_movies.swf',
    scrapBlogId: 0,
  },
];







const NEWS_DIR = path.join(__dirname, '..', 'public', 'alpha', 'news');
const NEWS_CURATED = new Map(ACTIVE_NEWS.map((n) => [String(n.swf).toLowerCase(), n]));




function newsIdFor(file) {
  let h = 2166136261;
  for (let i = 0; i < file.length; i++) {
    h ^= file.charCodeAt(i);
    h = (h * 16777619) >>> 0;
  }
  return 5000 + (h % 4000);
}


function newsHeadline(file) {
  const base = file.replace(/\.swf$/i, '').replace(/^mspnews_/i, '').replace(/_?news$/i, '');
  const words = base.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  return words ? words.replace(/\b\w/g, (c) => c.toUpperCase()) : file;
}

function newsSidecar(file) {
  const out = { headline: '', description: null };
  let text = '';
  try {
    text = fs.readFileSync(path.join(NEWS_DIR, file.replace(/\.swf$/i, '.txt')), 'utf8');
  } catch { return out; }
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  out.headline = lines[0] || '';
  if (lines.length > 1) out.description = lines.slice(1).join(' ').trim();
  return out;
}

function activeNewsSlides() {
  let files = [];
  try {
    files = fs.readdirSync(NEWS_DIR).filter((f) => /\.swf$/i.test(f));
  } catch { return []; }
  return files.map((f) => {
    const curated = NEWS_CURATED.get(f.toLowerCase());
    let when = new Date();
    try { when = fs.statSync(path.join(NEWS_DIR, f)).mtime; } catch {  }



    const sidecar = newsSidecar(f);
    return {
      id: curated ? curated.id : newsIdFor(f),
      date: when.toISOString(),
      headline: sidecar.headline || (curated ? curated.headline : newsHeadline(f)),
      description: sidecar.description !== null
        ? sidecar.description
        : (curated ? curated.description : ''),
      swf: f,
      scrapBlogId: curated ? curated.scrapBlogId : 0,
    };
  }).sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
}








const SERVICE_RESULT_HASH_SALT = '!2*;d@&.,jhf';
function serviceResultHash(data, description, code, actorId) {
  const payload = `${SERVICE_RESULT_HASH_SALT}0${data ? 'true' : 'false'}${description || ''}${Number(code) || 0}${Number(actorId) || 0}`;
  return crypto.createHash('md5').update(Buffer.from(payload, 'utf8')).digest('hex');
}







function serviceResultDataHash(data, description, code, actorId) {
  return {
    Hash: serviceResultHash(data, description, code, actorId),
    ActorId: Number(actorId) || 0,
    Data: !!data,
    Description: description || '',
    Code: Number(code) || 0,
  };
}












  const ACTIVITY_TYPE = { ALL: -1, WALLPOST: 13, WALLPOSTFRIEND: 14 };
  const ACTIVITY_ENTITY_TYPE = { MOVIESTAR: 4, WALLPOST: 13 };


  function buildActivityActor(row) {
    const acct = row || {};
    return typedAmfObject('MovieStarPlanet.Model.Activity.ActivityActor', {
      ActorId: Number(acct.actor_id) || 0,
      Name: String(acct.username || ''),
      RoomLikes: Number(acct.room_likes) || 0,
      MembershipTimeoutDate: acct.membership_timeout ? new Date(acct.membership_timeout) : new Date(0),
      Moderator: Number(acct.moderator) || 0,
      VipTier: Number.isFinite(Number(acct.vip_tier)) ? Number(acct.vip_tier) : -1,
      Level: Number(acct.level) || 1,
      Activities: null,
      Activities1: null,
    });
  }




  function buildWallPostActivity(post, wallAuthor, poster) {
    const created = post.createdAt ? new Date(post.createdAt) : new Date();
    const wallPost = typedAmfObject('MovieStarPlanet.Model.Activity.ActivityWallPost', {
      WallPostId: Number(post.wallPostId) || 0,
      WallActorId: Number(post.wallActorId) || 0,
      WallActorName: String((wallAuthor && wallAuthor.username) || ''),
      PostActorId: Number(post.actorId) || 0,
      PostActorName: String((poster && poster.username) || ''),
      Message: String(post.message || ''),
      CreatedDate: created,



      Likes: Number(post.likes) || 0,
      Comments: 0,
      WallActorMembershipTimeoutDate: wallAuthor && wallAuthor.membership_timeout
        ? new Date(wallAuthor.membership_timeout) : new Date(0),
      PostActorMembershipTimeoutDate: poster && poster.membership_timeout
        ? new Date(poster.membership_timeout) : new Date(0),
      WallActorVipTier: wallAuthor && Number.isFinite(Number(wallAuthor.vip_tier)) ? Number(wallAuthor.vip_tier) : -1,
      PostActorVipTier: poster && Number.isFinite(Number(poster.vip_tier)) ? Number(poster.vip_tier) : -1,
      MessageWhitelisted: '',
      MessageBlacklisted: '',
      Activities: null,


      WallPostLinks: typedAmfObject('flex.messaging.io.ArrayCollection', { source: [] }),
    });
    return typedAmfObject('MovieStarPlanet.Model.Activity.Activity', {
      ActivityId: Number(post.wallPostId) || 0,
      ActorId: Number(post.actorId) || 0,
      ActivityType: ACTIVITY_TYPE.WALLPOST,
      _Date: created,
      EntityType: ACTIVITY_ENTITY_TYPE.WALLPOST,

      EntityId: Number(post.wallPostId) || 0,
      _hasLiked: false,
      Actor: buildActivityActor(poster),
      ActivityActor: buildActivityActor(poster),
      ActivityWallPost: wallPost,
    });
  }
function buildMood(row, actorId) {
  const isMale = String((row && row.gender) || '').toLowerCase() === 'male';
  return typedAmfObject('MovieStarPlanet.DBML.Mood', {
    ActorId: Number(actorId) || 0,
    FigureAnimation: (row && row.mood_figure) || (isMale ? 'Boy Pose' : 'Girl Pose'),
    FaceAnimation: (row && row.mood_face) || 'neutral',
    MouthAnimation: (row && row.mood_mouth) || 'none',
    TextLine: (row && row.mood_text) || '',
    SpeechLine: false,
    IsBrag: !!(row && row.mood_is_brag),
    TextLineWhitelisted: '',
    TextLineBlacklisted: '',
    TextLineLastFiltered: new Date(),
    WallPostId: 0,
    Likes: 0,
    WallPostLinks: typedAmfObject('flex.messaging.io.ArrayCollection', { source: [] }),
  });
}




function hasStoredMood(row) {
  if (!row) return false;
  return !!(String(row.mood_text || '').trim()
    || String(row.mood_figure || '').trim()
    || row.mood_is_brag);
}
























const introPresentClaims = new Map();

function buildActorDetails(opts) {
  const now = new Date();
  const isMale = String(opts.gender || '').toLowerCase() === 'male'
    || String(opts.skinSwf || '').toLowerCase().startsWith('male');
  const requestedSkin = String(opts.skinSwf || '').trim().toLowerCase();
  const safeSkinSwf = requestedSkin === 'maleskin'
    ? 'maleskin'
    : requestedSkin === 'femaleskin'
      ? 'femaleskin'
      : (requestedSkin || (isMale ? 'maleskin' : 'femaleskin'));
  const safeSkinColor = String(opts.skinColor || '').trim() || '0xFEC289';
  const intValue = (value, fallback = 0) => {
    const number = Number(value);
    return Number.isFinite(number) ? Math.trunc(number) : fallback;
  };
  const birthDate = opts.birthDate instanceof Date
    ? opts.birthDate
    : new Date(Date.UTC(intValue(opts.birthYear, 2009), Math.max(0, intValue(opts.birthMonth, 1) - 1), 1));
  const actorId = intValue(opts.actorId);
  const noseId = intValue(opts.noseId, 1);
  const eyeId = intValue(opts.eyeId, 1);
  const mouthId = intValue(opts.mouthId, 1);

  return typedAmfObject('MovieStarPlanet.DBML.ActorDetails', {
    ActorId: actorId,
    Name: String(opts.username || ''),







    Level: Math.max(1, intValue(opts.level, 1), db.levelForFame(opts.fame)),
    _SkinSWF: safeSkinSwf,
    SkinColor: safeSkinColor,
    NoseId: noseId,
    EyeId: eyeId,
    MouthId: mouthId,
    Money: intValue(opts.money),
    EyeColors: String(opts.eyeColors || '0x0000ff'),
    MouthColors: String(opts.mouthColors || '0xff0000'),
    Fame: Number.isFinite(Number(opts.fame)) ? Number(opts.fame) : 0,
    Fortune: 0,
    FriendCount: intValue(opts.friendCount),
    ProfileText: '',
    Created: now,
    LastLogin: now,
    ProfileDisplays: 0,
    FavoriteMovie: '',
    FavoriteActor: '',
    FavoriteActress: '',
    FavoriteSinger: '',
    FavoriteSong: '',



    IsExtra: intValue(opts.lockedIsExtra),
    HasUnreadMessages: 0,
    InvitedByActorId: 0,
    PollTaken: 0,
    ValueOfGiftsReceived: 0,
    ValueOfGiftsGiven: 0,
    NumberOfGiftsGiven: 0,
    NumberOfGiftsReceived: 0,







    NumberOfAutographsGiven: intValue(opts.autographsGiven),
    NumberOfAutographsReceived: intValue(opts.autographsReceived),
    TimeOfLastAutographGiven: opts.lastAutographAt ? new Date(opts.lastAutographAt) : new Date(0),




    TimeOfLastAutographGivenStr: opts.lastAutographAt ? utcString(opts.lastAutographAt) : '',
    FacebookId: '',
    MembershipPurchasedDate: now,



    MembershipTimeoutDate: opts.membershipTimeout ? new Date(opts.membershipTimeout) : now,
    MembershipGiftRecievedDate: now,
    BehaviourStatus: intValue(opts.behaviourStatus),



    LockedUntil: opts.lockedUntil ? new Date(opts.lockedUntil) : now,
    LockedText: String(opts.lockedText || ''),
    BadWordCount: intValue(opts.badWordCount),
    PurchaseTimeoutDate: now,
    EmailValidated: 2,
    RetentionStatus: 0,
    GiftStatus: 0,
    MarketingNextStepLogins: 0,





    MarketingStep: 9,
    TotalVipDays: intValue(opts.totalVipDays),
    RecyclePoints: 0,
    EmailSettings: 0,
    BestFriendId: intValue(opts.bestFriendId),
    BestFriendStatus: intValue(opts.bestFriendStatus),
    FriendCountVIP: intValue(opts.friendCountVip),
    ForceNameChange: intValue(opts.forceNameChange),
    CreationRewardStep: introPresentClaims.get(intValue(opts.actorId)) || 0,
    CreationRewardLastAwardDate: now,
    NameBeforeDeleted: String(opts.nameBeforeDeleted || ''),


    LastTransactionId: intValue(opts.lastTransactionId),
    AllowCommunication: 1,
    Diamonds: intValue(opts.diamonds),


    Moderator: intValue(opts.moderator),




    PopUpStyleId: db.isActiveUntil(opts.diamondProfileUntil) ? 1 : 0,
    VipTier: intValue(opts.vipTier, -1),
    EyeShadowId: intValue(opts.eyeShadowId),
    EyeShadowColors: String(opts.eyeShadowColors || ''),
    RoomLikes: 0,


    BoyFriend: opts.boyFriend || null,
    ActorPersonalInfo: typedAmfObject('MovieStarPlanet.DBML.ActorPersonalInfo', {
      ActorId: actorId,
      BirthDate: birthDate,
      ParentEmail: '',
      ChatAllowed: 1,
      ActorEmailAllowed: 1,
      BirthMonth: intValue(opts.birthMonth, 1),
      BirthYear: intValue(opts.birthYear, 2009),
      ParentConsentEmailSent: false,
      UserEmailParentOptOut: false,
      ParentEmailConfirmed: false,
      RealBirthdayCollected: false,
      YoutubeAllowed: true,
    }),





    ActorRelationships: typedAmfObject('flex.messaging.io.ArrayCollection', {
      source: Array.isArray(opts.relationships) ? opts.relationships : [],
    }),
  });
}




async function actorSocialExtras(account) {
  const extras = {
    friendCount: 0, relationships: [], boyFriend: null,
    bestFriendId: 0, bestFriendStatus: 0,
    eyeShadowId: 0, eyeShadowColors: '',
  };
  if (!account) return extras;
  const actorId = Number(account.actor_id);
  try {
    extras.friendCount = await db.countFriends(actorId);
    const rows = await db.getRelationships(actorId);
    extras.relationships = rows.map((r) =>
      typedAmfObject('MovieStarPlanet.DBML.ActorRelationship', {
        ActorRelationshipId: 0,
        ActorId: actorId,
        FriendId: Number(r.friendId),
        RelationshipTypeId: Number(r.type),
        Status: Number(r.status),
        OrderBy: 0,
      }));
    const bf = rows.find((r) => Number(r.type) === 0 && Number(r.status) === 2);
    if (bf) {
      const partner = await db.findAccountByActorId(Number(bf.friendId));
      extras.boyFriend = typedAmfObject('MovieStarPlanet.DBML.BoyFriend', {
        ActorId: Number(bf.friendId),
        Name: partner ? String(partner.username) : '',
        SkinSWF: partner ? String(partner.skin_swf || (String(partner.gender) === 'male' ? 'maleskin' : 'femaleskin')) : 'femaleskin',
      });
    }
    const best = rows.find((r) => Number(r.type) === 1 && Number(r.status) === 2);
    if (best) {
      extras.bestFriendId = Number(best.friendId);
      extras.bestFriendStatus = 2;
    }
    extras.eyeShadowId = Number(account.eye_shadow_id) || 0;
    extras.eyeShadowColors = String(account.eye_shadow_colors || '');
  } catch {}
  return extras;
}




async function friendDataRow(friendId) {
  const acc = await db.findAccountByActorId(Number(friendId));
  if (!acc) return null;
  const parseDate = (v) => {
    const t = Date.parse(v);
    return Number.isFinite(t) ? new Date(t) : new Date(0);
  };
  const lastLogin = acc.last_login ? parseDate(acc.last_login) : new Date(0);
  return typedAmfObject('MovieStarPlanet.WebService.Friendships.FriendData', {
    userId: Number(acc.actor_id),
    actorId: Number(acc.actor_id),
    name: String(acc.username),
    level: Number(acc.level) || 0,
    status: 2,



    vipTier: Number.isFinite(Number(acc.vip_tier)) ? Number(acc.vip_tier) : -1,
    moderator: Number(acc.moderator) || 0,
    money: Number(acc.money) || 0,
    fame: Number(acc.fame) || 0,
    fortune: Number(acc.money) || 0,
    friendCount: await db.countFriends(Number(acc.actor_id)),
    roomLikes: 0,
    membershipTimeoutDate: acc.membership_timeout ? parseDate(acc.membership_timeout) : new Date(0),
    membershipPurchasedDate: null,
    isExtra: 0,
    lastLogin,
    lastInteractionDate: new Date(),
    recentlyLoggedIn: Date.now() - lastLogin.getTime() < 7 * 24 * 3600 * 1000,
    score: 0,
  });
}












const pagerResult = (items, pageIndex, pageSize) => ({
  pageindex: pageIndex,
  pagesize: pageSize,
  totalRecords: items.length,
  items: items.slice(pageIndex * pageSize, pageIndex * pageSize + pageSize),
});

const DEFAULT_SHOP_THEME = () => typedAmfObject('MovieStarPlanet.WebService.Shopping.Theme', {
  ThemeID: 1,
  Name: 'New',
  Type: 0,
  CreatedDate: new Date('2025-01-01T00:00:00Z'),
  PublishableDate: new Date('2025-01-01T00:00:00Z'),
  KeyBackgroundId: 0,
  KeyItemId: 0,
  LogoFilename: '',
  KeyBoyLookData: null,
  KeyGirlLookData: null,
  SnapshotPath: '',
});








async function giftHuntInfoList(actorId) {
  const id = Number(actorId) || 0;
  let state = { 1: '0'.repeat(18), 2: '0000' };
  try {
    if (id) state = await db.getGiftHunt(id);
  } catch {}
  const rows = [1, 2].map((gt) => typedAmfObject('MovieStarPlanet.WebService.ActorService.GiftHunt', {
    ActorId: id,
    GiftData: state[gt],
    GiftHuntId: 0,
    GiftType: gt,
    QuestId: 0,
  }));
  return typedAmfObject('flex.messaging.io.ArrayCollection', { source: rows });
}



  const ACTIVITY_ENTITY = {
    LOOK: 1, MOVIE: 3, MOVIESTAR: 4, SCRAPBLOG: 7,
    WALLPOST: 13, FRIEND: 29, IMAGE_UPLOAD: 28, EXTERNAL_VIDEO_PLAYLIST_REL: 32,
  };





  function buildActivity({ activityId, activityType, entityType, entityId, actorId, date, actor, wallPost, nested }) {
    const actorObj = actor ? typedAmfObject('MovieStarPlanet.Model.Activity.ActivityActor', {
      ActorId: Number(actor.actorId) || 0,
      Name: String(actor.name || ''),
      VipTier: Number.isFinite(Number(actor.vipTier)) ? Number(actor.vipTier) : -1,
      Moderator: actor.moderator ? 1 : 0,
      MembershipTimeoutDate: actor.membershipTimeoutDate ? new Date(actor.membershipTimeoutDate) : new Date(0),
      Level: Number(actor.level) || 1,
      RoomLikes: 0,
      Activities: null,
      Activities1: null,
    }) : null;
    const out = typedAmfObject('MovieStarPlanet.Model.Activity.Activity', {
      ActivityId: Number(activityId) || 0,
      ActorId: Number(actorId) || 0,
      ActivityType: Number(activityType) || 0,
      _Date: date ? new Date(date) : new Date(),
      EntityType: Number(entityType) || 0,
      EntityId: Number(entityId) || 0,
      hasLiked: false,
      ActivityMovie: null,
      Actor: actorObj,
      ActivityActor: actorObj,
      ActivityContest: null,
      ActivityMood: null,
      ActivityLook: null,
      ActivityScrapBlog: null,
      ActivityExternalVideoActorRel: null,
      ActivityExternalVideoPlaylistRel: null,
      ActivityExternalVideo: null,
      ActivityWallPost: wallPost || null,
      ActivityImageUpload: null,
      ActivityDesign: null,
    });
    if (nested) Object.assign(out, nested);
    return out;
  }

  function actorSummaryFor(acct) {
    if (!acct) return null;
    return {
      actorId: Number(acct.actor_id != null ? acct.actor_id : acct.actorId),
      name: String(acct.username || ''),
      vipTier: Number.isFinite(Number(acct.vip_tier)) ? Number(acct.vip_tier) : -1,
      moderator: !!acct.moderator,
      membershipTimeoutDate: acct.membership_timeout || acct.membershipTimeout || null,
      level: Number(acct.level) || 1,
    };
  }


  function rawActorSummary(doc) {
    if (!doc) return null;
    return {
      actorId: Number(doc.actorId) || 0,
      name: String(doc.username || ''),
      vipTier: Number.isFinite(Number(doc.vipTier)) ? Number(doc.vipTier) : -1,
      moderator: !!doc.moderator,
      membershipTimeoutDate: doc.membershipTimeout || null,
      level: Number(doc.level) || 1,
    };
  }

  function buildActivityMood({ actorId, text, face, figure, mouth, isBrag, date }) {
    return typedAmfObject('MovieStarPlanet.Model.Activity.ActivityMood', {
      ActorId: Number(actorId) || 0,
      FigureAnimation: String(figure || 'idle'),
      FaceAnimation: String(face || 'neutral'),
      MouthAnimation: String(mouth || 'none'),
      TextLine: String(text || ''),
      SpeechLine: false,
      IsBrag: !!isBrag,
      TextLineWhitelisted: '',
      TextLineBlacklisted: '',
      TextLineLastFiltered: date ? new Date(date) : new Date(),
      Activities: null,
      WallPostLinks: null,
    });
  }









  async function buildActivityFeed(actorId, activityType) {
    const type = Number(activityType);
    const wantAll = !Number.isFinite(type) || type === -1;
    const wants = (t) => wantAll || type === t;
    const out = [];
    let seq = 1;
    try {
      if (wants(3)) {
        const moods = await db.listRecentMoods(30);
        for (const a of moods) {
          const id = Number(a.actorId) || 0;
          if (!id) continue;
          const when = a.moodUpdated || a.lastLogin || new Date(0);
          out.push(buildActivity({
            activityId: seq++, activityType: 3, entityType: ACTIVITY_ENTITY.MOVIESTAR,
            entityId: id, actorId: id, date: when, actor: rawActorSummary(a),
            nested: {
              ActivityMood: buildActivityMood({
                actorId: id, text: a.moodText, face: a.moodFace, figure: a.moodFigure,
                mouth: a.moodMouth, isBrag: a.moodIsBrag, date: when,
              }),
            },
          }));
        }




      }
      if (wants(1)) {
        for (const m of await db.listRecentMovies(24)) {
          const acct = await db.findAccountByActorId(Number(m.actorId));
          const when = m.publishedDate || m.created;
          out.push(buildActivity({
            activityId: Number(m.movieId) || seq++, activityType: 1, entityType: ACTIVITY_ENTITY.MOVIE,
            entityId: Number(m.movieId) || 0, actorId: Number(m.actorId), date: when,
            actor: actorSummaryFor(acct),
            nested: {
              ActivityMovie: typedAmfObject('MovieStarPlanet.Model.Activity.ActivityMovie', {
                MovieId: Number(m.movieId) || 0,
                Name: String(m.name || ''),
                ActorId: Number(m.actorId) || 0,
                State: Number(m.state) || 0,
                WatchedTotalCount: Number(m.watchedTotalCount) || 0,
                WatchedActorCount: Number(m.watchedActorCount) || 0,
                RatedCount: Number(m.ratedCount) || 0,
                RatedTotalScore: Number(m.ratedTotalScore) || 0,
                StarCoinsEarned: Number(m.starCoinsEarned) || 0,
                PublishedDate: when ? new Date(when) : new Date(),
                Complexity: Number(m.complexity) || 0,
              }),
            },
          }));
        }
      }
      if (wants(9)) {
        const looks = await db.listRecentLooks(24);
        await ensureLookBlobs(looks);
        for (const l of looks) {
          const ownerId = Number(l.actorId) || 0;
          const acct = await db.findAccountByActorId(ownerId);
          const when = l.lastEdited || l.created;
          out.push(buildActivity({
            activityId: Number(l.lookId) || seq++, activityType: 9, entityType: ACTIVITY_ENTITY.LOOK,
            entityId: Number(l.lookId) || 0, actorId: ownerId, date: when,
            actor: actorSummaryFor(acct),
            nested: {
              ActivityLook: typedAmfObject('MovieStarPlanet.Model.Activity.ActivityLook', {
                LookId: Number(l.lookId) || 0,
                ActorId: ownerId,
                Headline: String(l.headline || ''),
                LookData: null,
                Likes: Number(l.likes) || 0,
                Sells: Number(l.sells) || 0,
                CreatorId: Number(l.creatorId) || ownerId,
                actorName: String(l.creatorName || (acct && acct.username) || ''),
                LastEditedOn: when ? new Date(when) : new Date(),
              }),
            },
          }));
        }
      }
      if (wants(10)) {
        for (const b of await db.listRecentScrapBlogs(24)) {
          const ownerId = Number(b.actorId) || 0;
          const acct = await db.findAccountByActorId(ownerId);
          out.push(buildActivity({
            activityId: Number(b.scrapBlogId) || seq++, activityType: 10,
            entityType: ACTIVITY_ENTITY.SCRAPBLOG, entityId: Number(b.scrapBlogId) || 0,
            actorId: ownerId, date: b.created, actor: actorSummaryFor(acct),
            nested: {
              ActivityScrapBlog: typedAmfObject('MovieStarPlanet.Model.Activity.ActivityScrapBlog', {
                ScrapBlogId: Number(b.scrapBlogId) || 0,
                ActorId: ownerId,
                Created: b.created ? new Date(b.created) : new Date(),
                Name: String(b.name || ''),
                Likes: Number(b.likes) || 0,
                FameEarned: Number(b.fameEarned) || 0,
                ScrapBlogType: Number(b.scrapBlogType) || 0,
                Activities: null,
              }),
            },
          }));
        }
      }
      if (wants(12)) {
        for (const v of await db.listRecentExternalVideos(24)) {
          const creatorId = Number(v.creatorId) || 0;
          const acct = await db.findAccountByActorId(creatorId);
          const when = v.datePublished || new Date();
          const video = typedAmfObject('MovieStarPlanet.Model.Activity.ActivityExternalVideo', {
            ExternalVideoId: Number(v.externalVideoId) || 0,
            ExternalRef: String(v.externalRef || ''),
            Type: Number(v.type) || 1,
            WatchedCount: Number(v.watchedCount) || 0,
            Likes: Number(v.likes) || 0,
            Title: String(v.title || ''),
            Deleted: Number(v.deleted) || 0,
            CreatorId: creatorId,
            DatePublished: new Date(when),
          });
          out.push(buildActivity({
            activityId: Number(v.externalVideoId) || seq++, activityType: 12,
            entityType: ACTIVITY_ENTITY.EXTERNAL_VIDEO_PLAYLIST_REL,
            entityId: Number(v.externalVideoId) || 0, actorId: creatorId, date: when,
            actor: actorSummaryFor(acct),
            nested: {
              ActivityExternalVideo: video,
              ActivityExternalVideoPlaylistRel: typedAmfObject(
                'MovieStarPlanet.Model.Activity.ActivityExternalVideoPlaylistRel',
                {
                  ExternalVideoPlaylistRelId: Number(v.externalVideoId) || 0,
                  ExternalVideoId: Number(v.externalVideoId) || 0,
                  PlaylistId: Number(v.playlistId) || 1,
                  PositionInPlaylist: Number(v.position) || 1,
                  DateAdded: new Date(when),
                  ActivityExternalVideo: video,
                }
              ),
            },
          }));
        }
      }
      if (wants(15)) {
        for (const ph of await db.listRecentPhotos(24)) {
          const ownerId = Number(ph.actorId) || 0;
          const acct = ph.account || {};
          const when = ph.uploaded || ph.updatedAt || new Date();
          const vip = acct.membershipTimeout && new Date(acct.membershipTimeout).getTime() > Date.now();
          out.push(buildActivity({
            activityId: ph.imageUploadId, activityType: 15, entityType: ACTIVITY_ENTITY.IMAGE_UPLOAD,
            entityId: ph.imageUploadId, actorId: ownerId, date: when,
            actor: rawActorSummary(acct),
            nested: {
              ActivityImageUpload: typedAmfObject('MovieStarPlanet.Model.Activity.ActivityImageUpload', {
                ImageUploadId: ph.imageUploadId,
                ActorId: ownerId,
                Uploaded: new Date(when),
                Headline: String(ph.headline || ''),
                Guid: String(ph.guid || ''),
                Likes: Number(ph.likes) || 0,
                Views: Number(ph.views) || 0,
                Status: 1,
                CommentsCount: Number(ph.commentsCount) || 0,
                hasLiked: false,
                ActorName: String(acct.username || ''),
                IsVip: !!vip,
                VipTier: Number.isFinite(Number(acct.vipTier)) ? Number(acct.vipTier) : -1,
                Published: true,
                Activities: null,
              }),
            },
          }));
        }
      }
    } catch (e) {
      console.error('[ACTIVITY] feed build failed:', e.message);
    }
    return out.sort((a, b) => new Date(b._Date) - new Date(a._Date));
  }





  function pollResultObject(rec) {
    if (!rec || !rec.poll) return null;
    const p = rec.poll;
    const answers = Array.isArray(p.answers) ? p.answers : [];
    const counts = Array.isArray(p.counts) ? p.counts : [];
    return typedAmfObject('MovieStarPlanet.Polls.PollResult', {
      Data: typedAmfObject('MovieStarPlanet.Polls.PollData', {
        PollId: Number(p.pollId) || 0,
        NextPollId: Number(p.nextPollId) || 0,
        Question: String(p.question || ''),
        Answers: answers.map((a) => String(a || '')),
        Counts: answers.map((_, i) => Number(counts[i]) || 0),
      }),
      Info: typedAmfObject('MovieStarPlanet.Polls.PollActorInfo', {
        Answered: !!rec.answered,
      }),
    });
  }

  function pollWireResult(rec) {
    if (!rec || !rec.poll) {
      return { Code: 1, Description: 'NO_POLL', Data: null };
    }
    return { Code: 0, Description: '', Data: pollResultObject(rec) };
  }

  function pollNums(args) {
    return tailArgs(args).filter((v) => typeof v === 'number' && Number.isFinite(v));
  }











  async function forumTopicResult(t, viewerId) {
    const author = await db.findAccountByActorId(Number(t.actorId));
    let pollResult = null;
    let pollTaken = false;
    if (Number(t.pollId) > 0) {
      const rec = await db.getPollForActor(t.pollId, viewerId);
      if (rec) {
        pollResult = pollResultObject(rec);
        pollTaken = !!rec.answered;
      }
    }
    return typedAmfObject('MovieStarPlanet.WebService.Forums.AMFForumService+TopicResult', {
      TopicId: t.topicId,
      ForumId: t.forumId,
      Subject: String(t.subject || ''),
      DateCreated: t.dateCreated ? new Date(t.dateCreated) : new Date(),
      ActorId: Number(t.actorId) || 0,
      PostCount: Number(t.postCount) || 0,

      Type: Number(t.type) === 1 ? 1 : 0,
      ActorName: String(t.actorName || (author && author.username) || ''),
      MembershipTimeoutDate: author && author.membership_timeout
        ? new Date(author.membership_timeout) : new Date(0),
      Moderator: author ? Number(author.moderator) || 0 : 0,
      PollResult: pollResult,
      PollTaken: pollTaken,
      VipTier: author && Number.isFinite(Number(author.vip_tier)) ? Number(author.vip_tier) : -1,
      ChatLogId: Number(t.chatLogId) || 0,
    });
  }

  async function forumPostResult(p) {
    const acc = await db.findAccountByActorId(Number(p.actorId));
    return typedAmfObject('MovieStarPlanet.DBML.Post', {
      PostId: Number(p.postId) || 0,
      TopicId: Number(p.topicId) || 0,
      Message: String(p.message || ''),
      ActorId: Number(p.actorId) || 0,
      PostDate: p.postDate ? new Date(p.postDate) : new Date(),
      IsDeleted: 0,
      ColorCode: Number(p.colorCode) || 0,
      ForumAuthor: typedAmfObject('MovieStarPlanet.DBML.ForumAuthor', {
        ActorId: Number(p.actorId) || 0,
        Name: String(p.actorName || (acc && acc.username) || ''),
        Moderator: acc ? Number(acc.moderator) || 0 : 0,
        MembershipTimeoutDate: acc && acc.membership_timeout
          ? new Date(acc.membership_timeout) : new Date(0),
        VipTier: acc && Number.isFinite(Number(acc.vip_tier)) ? Number(acc.vip_tier) : -1,
      }),
      ChatLogId: Number(p.chatLogId) || 0,
    });
  }




  async function forumDeletePostResult(postId) {
    const post = await db.deleteForumPost(postId);
    if (!post) return 2;
    const left = await db.getTopicPosts(post.topicId, 0, 1);
    if (Number(left.total) > 0) return 0;
    await db.deleteForumTopic(post.topicId);
    return 1;
  }






  async function forumModerator(name, password) {
    const username = String(name || '');
    const pass = String(password || '');
    if (!username || !pass) return null;
    const acc = await db.findAccountByUsername(username);
    if (!acc || !(Number(acc.moderator) > 0)) return null;
    if (!db.verifyPassword(pass, acc.password_salt, acc.password_hash)) return null;
    return acc;
  }









  const FORUM_SERVICE_RESULT = 'MovieStarPlanet.WebService.AmfServiceResultData';


  const FORUM_CREATE_OK = 0;
  const FORUM_CREATE_FAILED = 1;

  function forumCreateResult(data, code) {
    return typedAmfObject(FORUM_SERVICE_RESULT, {
      Code: Number(code) || 0, Data: data === undefined ? '' : data, Description: '',
    });
  }






async function buildDetailsForAccount(account, actorId, replyId) {
  if (!account) {
return buildActorDetails({
  actorId, username: '', level: 1, gender: 'female',
  skinSwf: 'femaleskin', skinColor: '0xFEC289',
  noseId: 1, eyeId: 1, mouthId: 1, money: 0,
  eyeColors: '0x0000ff', mouthColors: '0xff0000', fame: 0, diamonds: 0,
});
  }
  const gender = String(account.gender || 'female').toLowerCase() === 'male' ? 'male' : 'female';



  const fameForLevel = Number(account.fame) || 0;
  const levelFromFame = db.levelForFame(fameForLevel);
  if (levelFromFame > (Number(account.level) || 0)) {
    await db.setLevel(actorId, levelFromFame);
    account.level = levelFromFame;
  }
  return buildActorDetails({
actorId: replyId,
username: account.username,
level: account.level,
gender,
skinSwf: account.skin_swf || (gender === 'male' ? 'maleskin' : 'femaleskin'),
skinColor: account.skin_color || '0xFEC289',
noseId: account.nose_id || 1,
eyeId: account.eye_id || 1,
mouthId: account.mouth_id || 1,
money: account.money || 0,
eyeColors: account.eye_colors || '0x0000ff',
mouthColors: account.mouth_colors || '0xff0000',
fame: account.fame || 0,
diamonds: account.diamonds || 0,
moderator: account.moderator || 0,
vipTier: account.vip_tier ?? -1,
totalVipDays: account.total_vip_days || 0,
friendCountVip: account.friend_count_vip || 0,
membershipTimeout: account.membership_timeout || '',
lastTransactionId: account.lastTransactionId || 0,
autographsGiven: account.autographs_given || 0,
autographsReceived: account.autographs_received || 0,
lastAutographAt: account.last_autograph_at || '',
diamondProfileUntil: account.diamondProfileUntil || '',
...(actorModerationFields(account)),
...(await actorSocialExtras(account)),
  });
}










async function checkedModerator(name, password) {
  const account = await db.findAccountByUsername(name);
  if (!account) return null;
  if (!db.verifyPassword(String(password || ''), account.password_salt, account.password_hash)) return null;
  if (!(Number(account.moderator) > 0)) return null;
  return account;
}



function deleteConfirmationParams(payload) {
  let text = String(payload || '');
  try { text = Buffer.from(text, 'base64').toString('utf8'); } catch { return {}; }
  const out = {};
  for (const pair of text.split(';')) {
    const eq = pair.indexOf('=');
    if (eq < 1) continue;
    out[pair.slice(0, eq)] = decodeURIComponent(pair.slice(eq + 1));
  }
  return out;
}



const ABUSE_CATEGORIES = [
  'Other', 'Bad language', 'Sexual content', 'Threats', 'Password seeking',
  'Chain letters', 'Cheats and hacks', 'Personal information', 'Impersonation', 'Flagged content',
];
function abuseCategoryName(categoryId) {
  const n = Number(categoryId) || 0;
  return ABUSE_CATEGORIES[n] || ABUSE_CATEGORIES[0];
}





async function actorNameCollection(ids) {
  const rows = await Promise.all((ids || []).map((id) => db.findAccountByActorId(Number(id))));
  return typedAmfObject('flex.messaging.io.ArrayCollection', {
    source: rows.map((a, i) => typedAmfObject('MovieStarPlanet.WebService.WebService+ActorName', {
      ActorId: Number((ids || [])[i]) || 0,
      Name: a ? String(a.username || '') : '',
    })),
  });
}




const ENTITY_TYPE_NAME = {
  1: 'look', 2: 'room', 3: 'movie', 4: 'moviestar', 7: 'scrapblog', 8: 'youtube',
  9: 'clubs', 10: 'playlist', 12: 'fullSizeLook', 13: 'wallpost', 22: 'design', 28: 'imageUpload',
};
const ENTITY_TYPE_ID = Object.entries(ENTITY_TYPE_NAME)
  .reduce((acc, [id, name]) => Object.assign(acc, { [name]: Number(id) }), {});





async function buildEntityCommentRow(row) {
  const author = await db.findAccountByActorId(Number(row.actorId));
  return typedAmfObject('MovieStarPlanet.DBML.EntityCommentList', {
    EntityCommentId: Number(row.entityCommentId) || 0,
    EntityType: ENTITY_TYPE_ID[String(row.entityType)] || 0,
    EntityId: Number(row.entityId) || 0,
    ActorId: Number(row.actorId) || 0,
    Created: new Date(row.createdAt || 0),
    IsDeleted: Number(row.deleted) || 0,
    Comment: String(row.comment || ''),
    ActorEntityCommentList: typedAmfObject('MovieStarPlanet.DBML.ActorEntityCommentList', {
      ActorId: Number(row.actorId) || 0,
      Name: author ? String(author.username || '') : '',
    }),
  });
}

async function buildReportReader(row) {
  const [complainer, reported] = await Promise.all([
    db.findAccountByActorId(row.complainerActorId),
    db.findAccountByActorId(row.reportedActorId),
  ]);
  const actorReport = (account, id) => typedAmfObject('MovieStarPlanet.DBML.ActorReport', {
    ActorId: account ? Number(account.actor_id) : Number(id) || 0,
    Name: account ? String(account.username || '') : '',
    MembershipPurchasedDate: null,
    MembershipTimeoutDate: account && account.membership_timeout ? new Date(account.membership_timeout) : null,
    Level: account ? Number(account.level) || 1 : 0,
    Moderator: account ? Number(account.moderator) || 0 : 0,
    LockedUntil: account && account.lockedUntil ? new Date(account.lockedUntil) : null,
    VipTier: account && Number.isFinite(Number(account.vip_tier)) ? Number(account.vip_tier) : -1,
  });
  return typedAmfObject('MovieStarPlanet.DBML.ReportReader', {
    ReportId: Number(row.reportId) || 0,
    ComplainerActorId: Number(row.complainerActorId) || 0,
    ReportedActorId: Number(row.reportedActorId) || 0,
    Comment: String(row.comment || ''),
    ReportedDate: row.reportedDate ? new Date(row.reportedDate) : new Date(),
    HandledDate: row.handledDate ? new Date(row.handledDate) : null,
    Conclusion: String(row.conclusion || ''),
    EntityType: Number(row.entityType) || 0,
    EntityId: Number(row.entityId) || 0,
    HandledByActorId: Number(row.handledByActorId) || 0,
    HandledStatus: Number(row.handledStatus) || 0,
    CategoryId: Number(row.categoryId) || 0,
    ComplainerActor: actorReport(complainer, row.complainerActorId),
    ReportedActor: actorReport(reported, row.reportedActorId),
    ProcessingBy: 0,
    ProcessingDate: null,
  });
}

function actorModerationFields(account) {
  return {
    lockedUntil: account.lockedUntil || '',
    lockedText: account.lockedText || '',
    lockedIsExtra: Number(account.lockedIsExtra) || 0,
    behaviourStatus: Number(account.behaviourStatus) || 0,
    badWordCount: Number(account.badWordCount) || 0,
    nameBeforeDeleted: account.nameBeforeDeleted || '',
    forceNameChange: Number(account.forceNameChange) || 0,
  };
}






const FAME_WHEEL_FACE_VALUES = [500, 1000, 500, 2000, 500, 1000, 500, 6000];


const FAME_WHEEL_RESULT_ALIAS = 'MovieStarPlanet.WebService.ServiceResultData`1'
  + '[[MovieStarPlanet.WebService.Spending.FameWheelResponse, MSPWebservice, '
  + 'Version=1.0.0.0, Culture=neutral, PublicKeyToken=null]]';
const FAME_WHEEL_RESPONSE_ALIAS = 'MovieStarPlanet.WebService.Spending.FameWheelResponse';










const SPECIALS_CATALOG = {
  1: typedAmfObject('SpecialsItem', {
    SpecialsItemId: 1, Identifier: 'FAME_BOOSTER', InternalName: 'FAME_BOOSTER',
    DiamondsPrice: 10,
    NameResourceId: 'DIAMONDS_SHOP_SPECIALS_FAMEBOOST',
    TitleResourceId: 'DIAMONDS_SHOP_SPECIALS_FAMEBOOST_TITLE',
    DescriptionResourceId: 'DIAMONDS_SHOP_SPECIALS_FAMEBOOST_INFO',
    ButtonTextResourceId: 'DIAMOND_SHOP_BUY_BUTTON',
    IconVisual: 'swf/diamondshop/specials/icons/diamondspecial_famebooster_icon.swf',
    FullSizeVisual: 'swf/diamondshop/specials/preview_famebooster.swf',
    IsShopItem: 1, Requirements: '',
  }),
  2: typedAmfObject('SpecialsItem', {
    SpecialsItemId: 2, Identifier: 'SPECIAL_GREETING', InternalName: 'SPECIAL_GREETING',
    DiamondsPrice: 15,
    NameResourceId: 'DIAMONDS_SHOP_SPECIALS_SPECIALGREETING',
    TitleResourceId: 'DIAMONDS_SHOP_SPECIALS_SPECIALGREETING_TITLE',
    DescriptionResourceId: 'DIAMONDS_SHOP_SPECIALS_SPECIALGREETING_INFO',
    ButtonTextResourceId: 'DIAMONDS_SHOP_SPECIALS_SPECIALGREETING_BUTTON',
    IconVisual: 'swf/diamondshop/specials/icons/diamondspecial_greetings_icon.swf',
    FullSizeVisual: 'swf/diamondshop/specials/preview_specialgreeting.swf',
    IsShopItem: 1, Requirements: '',
  }),
  3: typedAmfObject('SpecialsItem', {
    SpecialsItemId: 3, Identifier: 'FAME_WHEEL', InternalName: 'FAME_WHEEL',



    DiamondsPrice: 4,
    NameResourceId: 'DIAMONDS_SHOP_SPECIALS_FAMEWHEEL',
    TitleResourceId: 'DIAMONDS_SHOP_SPECIALS_FAMEWHEEL_TITLE',
    DescriptionResourceId: 'DIAMONDS_SHOP_SPECIALS_FAMEWHEEL_INFO',
    ButtonTextResourceId: 'DIAMONDS_SHOP_SPECIALS_FAMEWHEEL_BUTTON',
    IconVisual: 'swf/diamondshop/specials/icons/diamondspecial_fameweel_icon.swf',
    FullSizeVisual: 'swf/diamondshop/specials/preview_famewheel.swf',
    IsShopItem: 1, Requirements: '',
  }),
  4: typedAmfObject('SpecialsItem', {
    SpecialsItemId: 4, Identifier: 'SHOPPING_SPREE', InternalName: 'SHOPPING_SPREE',
    DiamondsPrice: 15,
    NameResourceId: 'DIAMONDS_SHOP_SPECIALS_SHOPPINGSPREE',
    TitleResourceId: 'DIAMONDS_SHOP_SPECIALS_SHOPPINGSPREE_TITLE',
    DescriptionResourceId: 'DIAMONDS_SHOP_SPECIALS_SHOPPINGSPREE_INFO',
    ButtonTextResourceId: 'DIAMOND_SHOP_BUY_BUTTON',
    IconVisual: 'swf/diamondshop/specials/icons/diamondspecial_shoppingspree_icon.swf',
    FullSizeVisual: 'swf/diamondshop/specials/preview_shoppingspree.swf',
    IsShopItem: 1, Requirements: '',
  }),
  5: typedAmfObject('SpecialsItem', {
    SpecialsItemId: 5, Identifier: 'INSTANT_PET_GROW', InternalName: 'INSTANT_PET_GROW',
    DiamondsPrice: 8,
    NameResourceId: 'DIAMONDS_SHOP_SPECIALS_INSTANT_PET_GROW',
    TitleResourceId: 'DIAMONDS_SHOP_SPECIALS_INSTANT_PET_GROW_TITLE',
    DescriptionResourceId: 'DIAMONDS_SHOP_SPECIALS_INSTANT_PET_GROW_INFO',
    ButtonTextResourceId: 'DIAMONDS_SHOP_SPECIALS_INSTANT_PET_GROW_BUTTON',
    IconVisual: 'swf/diamondshop/specials/icons/diamondspecial_growpet_icon.swf',
    FullSizeVisual: 'swf/diamondshop/specials/preview_instantpetgrow.swf',
    IsShopItem: 1, Requirements: '',
  }),
  6: typedAmfObject('SpecialsItem', {
    SpecialsItemId: 6, Identifier: 'CHANGE_PET', InternalName: 'CHANGE_PET',
    DiamondsPrice: 10,
    NameResourceId: 'DIAMONDS_SHOP_SPECIALS_CHANGE_PET',
    TitleResourceId: 'DIAMONDS_SHOP_SPECIALS_CHANGE_PET_TITLE',
    DescriptionResourceId: 'DIAMONDS_SHOP_SPECIALS_CHANGE_PET_INFO',
    ButtonTextResourceId: 'DIAMONDS_SHOP_SPECIALS_CHANGE_PET_BUTTON',
    IconVisual: 'swf/diamondshop/specials/icons/diamondspecial_changepet_icon.swf',
    FullSizeVisual: 'swf/diamondshop/specials/preview_changepet.swf',
    IsShopItem: 1, Requirements: '',
  }),
  7: typedAmfObject('SpecialsItem', {
    SpecialsItemId: 7, Identifier: 'DIAMOND_CHARACTER_EFFECT', InternalName: 'DIAMOND_CHARACTER_EFFECT',
    DiamondsPrice: 10,
    NameResourceId: 'DIAMONDS_SHOP_SPECIALS_DIAMONDCHARACTEREFFECT',
    TitleResourceId: 'DIAMONDS_SHOP_SPECIALS_SPECIALEFFECT_TITLE',
    DescriptionResourceId: 'DIAMONDS_SHOP_SPECIALS_SPECIALEFFECT_INFO',
    ButtonTextResourceId: 'DIAMOND_SHOP_BUY_BUTTON',
    IconVisual: 'swf/diamondshop/specials/icons/diamondspecial_charcterglow_icon.swf',
    FullSizeVisual: 'swf/diamondshop/specials/preview_characterglow.swf',
    IsShopItem: 1, Requirements: '',
  }),
  8: typedAmfObject('SpecialsItem', {
    SpecialsItemId: 8, Identifier: 'DIAMOND_TWIT', InternalName: 'DIAMOND_TWIT',
    DiamondsPrice: 5,
    NameResourceId: 'DIAMONDS_SHOP_SPECIALS_SPECIALWAYD',
    TitleResourceId: 'DIAMONDS_SHOP_SPECIALS_SPECIALWAYD_TITLE',
    DescriptionResourceId: 'DIAMONDS_SHOP_SPECIALS_SPECIALWAYD_INFO',
    ButtonTextResourceId: 'DIAMONDS_SHOP_SPECIALS_SPECIALWAYD_BUTTON',
    IconVisual: 'swf/diamondshop/specials/icons/diamondspecial_twit_icon.swf',
    FullSizeVisual: 'swf/diamondshop/specials/preview_diamondtwit.swf',
    IsShopItem: 1, Requirements: '',
  }),
  9: typedAmfObject('SpecialsItem', {
    SpecialsItemId: 9, Identifier: 'CHARACTER_POPUP', InternalName: 'CHARACTER_POPUP',
    DiamondsPrice: 25,
    NameResourceId: 'DIAMONDS_SHOP_SPECIALS_DIAMONDMSPOPUP',
    TitleResourceId: 'DIAMONDS_SHOP_SPECIALS_DIAMONDMSPOPUP_TITLE',
    DescriptionResourceId: 'DIAMONDS_SHOP_SPECIALS_DIAMONDMSPOPUP_INFO',
    ButtonTextResourceId: 'DIAMONDS_SHOP_SPECIALS_DIAMONDMSPOPUP_BUTTON',
    IconVisual: 'swf/diamondshop/specials/icons/diamondspecial_diamondskin_icon.swf',
    FullSizeVisual: 'swf/diamondshop/specials/preview_characterpopup.swf',
    IsShopItem: 1, Requirements: '',
  }),
};





const EMOTICON_PACKS = [
  { Identifier: 'FREE_1', SpecialsItemId: 2401, DiamondPrice: 0, Free: true },
  { Identifier: 'FREE_2', SpecialsItemId: 2402, DiamondPrice: 0, Free: true },
  { Identifier: 'HEARTS', SpecialsItemId: 2403, DiamondPrice: 15, Free: false },
  { Identifier: 'PINKOCTOPUS', SpecialsItemId: 2404, DiamondPrice: 15, Free: false },
  { Identifier: 'SANTA', SpecialsItemId: 2405, DiamondPrice: 15, Free: false },
  { Identifier: 'SQUARESMILEYS', SpecialsItemId: 2406, DiamondPrice: 15, Free: false },
  { Identifier: 'PARTYDJ', SpecialsItemId: 2407, DiamondPrice: 15, Free: false },
];




async function buySpecialWithDiamonds(actorId, item, okData) {
  const buyer = await db.findAccountByActorId(actorId);
  if (!buyer) return { Code: -1, Description: 'NO_ACTOR', Data: okData };
  if ((Number(buyer.diamonds) || 0) < item.DiamondsPrice) {
    return { Code: -2, Description: 'NOT_ENOUGH_DIAMONDS', Data: okData };
  }
  await db.addDiamonds(actorId, -item.DiamondsPrice);
  return null;
}




async function applySpreeDiscount(actorId, scTotal) {
  const total = Number(scTotal) || 0;
  if (total <= 0) return total;
  const active = await db.hasActiveSpecial(actorId, 'shoppingSpreeUntil');
  return active ? Math.ceil(total / 2) : total;
}












const BONSTER_FAMILIES = {
  boonies: { templateId: 0, skeletonPath: 'boonies/', name: 'Boonie', price: 350 },
  fourlegged: { templateId: 1, skeletonPath: 'fourleggedcreatures/', name: 'Bonster', price: 500 },
  big: { templateId: 2, skeletonPath: 'bigfourleggedcreatures/', name: 'Royal Bonster', price: 900 },
};




const BONSTER_PETS = [
  ['boonies', 'booniegood1', 'Good Boonie'],
  ['boonies', 'booniebad1', 'Bad Boonie'],
  ['boonies', 'booniephunkee1', 'Phunkee Boonie'],
  ['boonies', 'AcademyBoonie_2015_1', 'Academy Boonie'],
  ['boonies', 'Easter_2014_1', 'Easter Boonie'],
  ['boonies', 'EasterBoonie_2015_1', 'Easter Bunny Boonie'],
  ['boonies', 'christmas_2014_1', 'Christmas Boonie'],
  ['boonies', 'xmas_2015_boonie1', 'Xmas Boonie'],
  ['boonies', 'Boonie_Summer_2016_1', 'Summer Boonie'],
  ['boonies', 'autumn_2015_boonie1', 'Autumn Boonie'],
  ['boonies', 'SpringFlower_2015_boonie1', 'Spring Flower Boonie'],
  ['boonies', 'birthday_2015_boonie1', 'Birthday Boonie'],
  ['boonies', 'galaxy_boonie1', 'Galaxy Boonie'],
  ['boonies', 'holographic_2015_boonie1', 'Holographic Boonie'],
  ['boonies', 'ice_1', 'Ice Boonie'],
  ['boonies', 'fire_2016_boonie1', 'Fire Boonie'],
  ['boonies', 'panda_2015_boonie1', 'Panda Boonie'],
  ['boonies', 'penguin_boonie1', 'Penguin Boonie'],
  ['boonies', 'koala_2017_boonie_asj1', 'Koala Boonie'],
  ['boonies', 'teddy_common1', 'Teddy Boonie'],
  ['boonies', 'fairy_common1', 'Fairy Boonie'],
  ['boonies', 'Miami_2014_1', 'Miami Boonie'],
  ['boonies', 'lasvegas_2015_boonie1', 'Vegas Boonie'],
  ['boonies', 'retrocarnival_2014_1', 'Carnival Boonie'],
  ['boonies', 'valentine_2014_1', 'Valentine Boonie'],
  ['boonies', 'dayofdead_2014_1', 'Day of the Dead Boonie'],
  ['boonies', 'moonie_lsz1', 'Moonie Boonie'],
  ['boonies', 'star_2015_boonie1', 'Star Boonie'],
  ['fourlegged', 'bonsterdog1', 'Bonster Dog'],
  ['fourlegged', 'bonsterkitten1', 'Bonster Kitten'],
  ['fourlegged', 'bonsterlion1', 'Bonster Lion'],
  ['fourlegged', 'panther_1', 'Bonster Panther'],
  ['big', 'Dragon_1', 'Baby Dragon'],
  ['big', 'unicorn_1', 'Unicorn'],
  ['big', 'flameunicorn_2023_lsz1', 'Flame Unicorn'],
  ['big', 'phoenix_lsz_1', 'Phoenix'],
  ['big', 'griffin_1', 'Griffin'],
  ['big', 'Lamb_1', 'Lamb'],
  ['big', 'bunny_1', 'Bunny'],
  ['big', 'fox_lsz_1', 'Fox'],
  ['big', 'shiba_common1', 'Shiba'],
  ['big', 'tiger_common1', 'Tiger'],
  ['big', 'pig_lsz1', 'Pig'],
  ['big', 'goat_1', 'Goat'],
  ['big', 'fawn_1', 'Fawn'],
  ['big', 'dolphin_lvl1', 'Dolphin'],
  ['big', 'flamingo_1', 'Flamingo'],
  ['big', 'peacock_lsz_1', 'Peacock'],
  ['big', 'seaotter_common_lsz1', 'Sea Otter'],
  ['big', 'bear_common_1', 'Bear'],
  ['big', 'rudolph_1', 'Rudolph'],
  ['big', 'SkeletonHorse_1', 'Skeleton Horse'],
  ['big', 'neondragon_1', 'Neon Dragon'],
  ['big', 'crystal_creature_common_1', 'Crystal Creature'],
  ['big', 'easterbunny_common1', 'Easter Bunny'],
  ['big', 'bulldog_lsz1', 'Bulldog'],
  ['big', 'cutecat_lsz1', 'Cute Cat'],
  ['big', 'unipig_lsz1', 'Uni-Pig'],
];




const BONSTER_ACTION_ANIMS = {
  PetActionAnim00: ['Body_Static', 'Idle', 'Body_Idle'],
  PetActionAnim01: ['Body_Eating', 'Body_BeforeEating', 'Body_Idle'],
  PetActionAnim02: ['Body_Wash', 'Body_Washing', 'Body_Idle'],
  PetActionAnim03: ['Body_Playing', 'Body_Happy', 'Body_Idle'],
  PetActionAnim04: ['Body_Happy', 'Body_Charming', 'Body_Idle'],
  PetActionAnim05: ['Body_Sick', 'Body_Idle'],
  PetActionAnim06: ['Body_Idle', 'Idle', 'Body_Static'],
  PetActionAnim07: ['Body_Happy', 'Body_Charming', 'Body_Idle'],
  PetActionAnim08: ['Body_Win', 'Body_Pose', 'Body_Happy', 'Body_Idle'],
  PetActionAnim09: ['Body_Walk', 'Body_Walking', 'Body_Idle'],
  PetActionAnim10: ['Body_Eating', 'Body_BeforeEating', 'Body_Idle'],
  PetActionAnim11: ['Body_Jump', 'Body_Happy', 'Body_Idle'],
  PetActionAnim12: ['Body_Win', 'Body_Playing', 'Body_Idle'],
};

function bonsterAssetDir() {
  return path.join(__dirname, '..', 'public', 'swf', 'bonsters');
}





function bonsterAssetsReady(dir) {
  return ['skeleton.json', 'texture.json', 'texture.dbswf']
    .every((f) => fs.existsSync(path.join(dir, f)));
}






function bonsterMaxStage(skeletonPath, armaturePath) {
  const base = path.join(bonsterAssetDir(), skeletonPath);
  let max = 1;
  for (const stage of [2, 3]) {
    if (!bonsterAssetsReady(path.join(base, `${armaturePath}${stage}`))) break;
    max = stage;
  }
  return max;
}








function bonsterHatchArtReady() {
  return bonsterAssetsReady(path.join(bonsterAssetDir(), 'GenericCrates', 'BonsterCrate'))
    && bonsterAssetsReady(path.join(bonsterAssetDir(), 'GenericEggs', 'BonsterEgg'));
}




function readBonsterSkeleton(family, folder) {
  const dir = path.join(bonsterAssetDir(), BONSTER_FAMILIES[family].skeletonPath, folder);
  if (!fs.existsSync(path.join(dir, 'skeleton.json'))
    || !fs.existsSync(path.join(dir, 'texture.json'))
    || !fs.existsSync(path.join(dir, 'texture.dbswf'))) return null;
  let data;
  try {
    data = JSON.parse(fs.readFileSync(path.join(dir, 'skeleton.json'), 'utf8'));
  } catch {
    return null;
  }
  const armatures = Array.isArray(data.armature) ? data.armature : [];
  const main = armatures.find((a) => String(a.name || '').toLowerCase() === folder.toLowerCase());
  if (!main || !/^\d$/.test(String(main.name).slice(-1))) return null;
  return {
    armatureName: main.name,
    animations: new Set((main.animation || []).map((a) => a.name)),
  };
}

let bonsterCatalogPromise = null;



function getBonsterCatalog() {
  if (!bonsterCatalogPromise) {
    bonsterCatalogPromise = (() => {
      const items = [];
      const familyAnims = {};
      for (const [family, folder, name] of BONSTER_PETS) {
        const skeleton = readBonsterSkeleton(family, folder);
        if (!skeleton) {
          console.log(`[BONSTER] skipping ${family}/${folder} - skeleton armature not resolvable`);
          continue;
        }
        const fam = BONSTER_FAMILIES[family];
        if (!familyAnims[family]) familyAnims[family] = skeleton.animations;
        const bonsterId = items.length + 1;
        const uploadIndex = items.length;
        const armaturePath = skeleton.armatureName.slice(0, -1);
        items.push({
          bonsterId,
          family,
          templateId: fam.templateId,
          armaturePath,
          skeletonPath: fam.skeletonPath,
          maxStage: bonsterMaxStage(fam.skeletonPath, armaturePath),
          typed: typedAmfObject('MovieStarPlanet.DBML.Bonster', {
            BonsterId: bonsterId,
            BonsterTemplateId: fam.templateId,
            Name: name,


            Price: fam.price,
            DiamondsPrice: 0,
            VIPExclusive: false,
            Deleted: false,
            Popularity: 1000 - uploadIndex,
            UploadDate: new Date(Date.UTC(2016, 0, 1) + uploadIndex * 86400000),
            ArmaturePath: skeleton.armatureName.slice(0, -1),
            Scale: '1',
          }),
        });
      }
      const templates = Object.entries(BONSTER_FAMILIES).map(([family, fam]) => {
        const available = familyAnims[family] || new Set();
        const animations = Object.entries(BONSTER_ACTION_ANIMS).flatMap(([label, candidates], index) => {
          const picked = candidates.find((c) => available.has(c));
          if (!picked) return [];
          return [typedAmfObject('MovieStarPlanet.DBML.BonsterAnimation', {
            BonsterAnimationId: fam.templateId * 100 + index + 1,
            BonsterTemplateId: fam.templateId,
            DisplayName: picked,
            Label: label,
            Price: 0,
            DiamondsPrice: 0,
            VIPExclusive: false,
            AnimationData: picked,
            Category: 0,
          })];
        });
        return typedAmfObject('MovieStarPlanet.DBML.BonsterTemplate', {
          BonsterTemplateId: fam.templateId,
          Name: fam.name,
          SkeletonPath: fam.skeletonPath,
          BonsterAnimations: animations,
        });
      });
      const byId = new Map(items.map((item) => [item.bonsterId, item]));
      console.log(`[BONSTER] catalog ready: ${items.length} pets (${templates.length} templates)`);
      return { items, templates, byId };
    })();
  }
  return bonsterCatalogPromise;
}




async function bonsterPage(familyFilter, args) {
  const catalog = await getBonsterCatalog();
  const pool = familyFilter ? catalog.items.filter((item) => familyFilter.includes(item.family)) : catalog.items;
  const tail = tailArgs(args);
  const nums = tail.filter((v) => typeof v === 'number' && Number.isFinite(v));
  const pageIndex = nums.length > 1 ? Math.max(0, nums[0]) : 0;
  const pageSize = nums.length > 1 ? Math.max(1, nums[1]) : 12;
  const start = pageIndex * pageSize;
  return {
    totalRecords: pool.length,
    items: pool.slice(start, start + pageSize).map((item) => item.typed),
  };
}












const BONSTER_EXP_PER_LEVEL = 100;



const BONSTER_PET_REWARD_SC = 5;
const BONSTER_PET_REWARD_WINDOW_MS = 3600000;
const petRewardsAt = new Map();



function bonsterStageForLevel(level, maxStage) {
  const byLevel = Number(level) >= 24 ? 3 : Number(level) >= 12 ? 2 : 1;
  return Math.min(byLevel, Math.max(1, Number(maxStage) || 1));
}





function bonsterDrawnStage(doc, maxStage) {
  if (Number(doc.evolutionStage) === 0) return 0;
  const cap = Math.max(1, Number(maxStage) || 1);
  const stored = Math.min(Math.max(1, Number(doc.evolutionStage) || 1), 3);
  return Math.min(Math.max(bonsterStageForLevel(Number(doc.level) || 1, cap), stored), cap);
}

function bonsterRelItem(catalog, doc) {
  const item = catalog.byId.get(Number(doc.bonsterId));
  if (!item) return null;
  const level = Math.max(1, Number(doc.level) || 1);
  const experience = Math.max(0, Number(doc.experience) || 0);
  const stage = bonsterDrawnStage(doc, item.maxStage);
  const asDate = (value) => (value && !Number.isNaN(new Date(value).getTime())
    ? new Date(value) : new Date(0));
  return typedAmfObject('MovieStarPlanet.WebService.Bonster.ActorBonsterRelItem', {
    ActorBonsterRelId: Number(doc.actorBonsterRelId),
    ActorId: Number(doc.actorId),
    BonsterId: item.bonsterId,
    Name: String(doc.name || item.typed.Name),
    Experience: experience,
    ExperienceToNextLevel: level * BONSTER_EXP_PER_LEVEL,
    ExperienceToCurrentLevel: (level - 1) * BONSTER_EXP_PER_LEVEL,
    Level: level,
    EvolutionStage: stage,
    Personality: Number(doc.personality) || 0,
    FoodPoints: Number(doc.foodPoints) || 0,
    WashPoints: Number(doc.washPoints) || 0,
    PlayPoints: Number(doc.playPoints) || 0,
    LastFeedTime: asDate(doc.lastFeedTime),
    LastWashTime: asDate(doc.lastWashTime),
    LastPlayTime: asDate(doc.lastPlayTime),
    AtHotelUntil: asDate(doc.atHotelUntil),
    MyRoomX: Number(doc.myRoomX) || 0,
    MyRoomY: Number(doc.myRoomY) || 0,
    IsInMyRoom: doc.isInMyRoom === true,
    ArmatureName: item.armaturePath,
    VIPExclusive: false,
    SpecialEggCrate: false,
    Scale: '1',
    ScaleWeb: '1',
    BonsterTemplateId: item.templateId,
    SkeletonPath: item.skeletonPath,
    ActorBonsterAnimRels: [],
  });
}



function bonsterDrawSummary(rows) {
  return rows.map((row) => `${row.ActorBonsterRelId}:${row.SkeletonPath}${row.ArmatureName}${row.EvolutionStage}`)
    .join(' ');
}


async function bonsterRow(relId) {
  const catalog = await getBonsterCatalog();
  const doc = await db.getActorBonster(relId);
  return doc ? bonsterRelItem(catalog, doc) : null;
}




async function bonsterRowsForActor(actorId, excludeHotel) {
  const catalog = await getBonsterCatalog();
  let docs = await db.listActorBonsters(actorId);
  if (docs.length === 0) docs = await db.backfillActorBonsters(actorId);
  const now = Date.now();
  return docs
    .filter((doc) => !excludeHotel || !(doc.atHotelUntil && new Date(doc.atHotelUntil).getTime() > now))
    .map((doc) => bonsterRelItem(catalog, doc))
    .filter(Boolean);
}







function bonsterInteraction(doc, catalog, resultCode = 0) {
  const item = doc ? catalog.byId.get(Number(doc.bonsterId)) : null;
  const level = Math.max(1, Number(doc && doc.level) || 1);
  return typedAmfObject('MovieStarPlanet.WebService.Bonster.BonsterInteractionResponse', {
    resultCode,
    level,
    evolutionStage: item ? bonsterDrawnStage(doc, item.maxStage) : 0,
    experience: Math.max(0, Number(doc && doc.experience) || 0),
    experienceToNextLevel: level * BONSTER_EXP_PER_LEVEL,
    experienceToCurrentLevel: (level - 1) * BONSTER_EXP_PER_LEVEL,
    lastInteractionDate: new Date(),
    interactionPoints: Math.max(0, Number(doc && doc.foodPoints) || 0),
    fameEarned: 0,
  });
}








const ROOM_WALLPAPER_TILES = ['wall0222.gif', 'wall0251.gif', 'wall0277.gif', 'txxs6.gif'];
const ROOM_FLOOR_TILES = ['wall0259.gif', 'wall0278.gif', 'txxs9.gif', 'txxs10.gif'];

const OPERATIONS = {
  'MovieStarPlanet.WebService.AppSettings.AMFAppSettingsService.GetAppSettings': handleGetAppSettings,





  'MovieStarPlanet.WebService.Session.AMFSessionServiceForWeb.GetAppSettings': handleGetAppSettings,
  'MovieStarPlanet.WebService.MovieStar.AMFMovieStarService.LoadDataForRegisterNewUser': async () => buildRegisterNewUserData(),


























  'MovieStarPlanet.WebService.MovieStar.AMFMovieStarService.LoadMovieStarFlat': async (args) => {
    const requestedId = Number(args[0]);








    let actorId = requestedId;
    let replyId = requestedId;
    if (requestedId === 3) { actorId = 586684; replyId = 3; }
    else if (requestedId === 4) { actorId = 288826; replyId = 4; }
    const account = await db.findAccountByActorId(actorId);

    let actor;
    let hashInput;
    if (account) {



      const gender = String(account.gender || 'female').toLowerCase() === 'male' ? 'male' : 'female';
      const storedSkin = String(account.skin_swf || '').trim().toLowerCase();
      const skinSwf = storedSkin === 'maleskin'
        ? 'maleskin'
        : storedSkin === 'femaleskin'
          ? 'femaleskin'
          : (storedSkin || (gender === 'male' ? 'maleskin' : 'femaleskin'));
      const skinColor = String(account.skin_color || '').trim() || '0xFEC289';
      const noseId = Number(account.nose_id) || 1;
      const mouthId = Number(account.mouth_id) || 1;
      const eyeId = Number(account.eye_id) || 1;
      const noseSwf = String(account.nose_swf || '').trim() || (gender === 'male' ? 'nose_3' : 'nose_2');
      const mouthSwf = String(account.mouth_swf || '').trim() || (gender === 'male' ? 'male_mouth_1' : 'female_mouth_1');
      const eyeSwf = String(account.eye_swf || '').trim()
        || (gender === 'male' ? 'Honey_male_eyes_2_2009' : 'Eyes_Female_PerfectLashes_DG');
      const nose = typedAmfObject('MovieStarPlanet.Model.Actor.ValueObjects.Nose', {
        NoseId: noseId, Name: 'Nose', SWF: noseSwf,
      });
      const mouth = typedAmfObject('MovieStarPlanet.Model.Actor.ValueObjects.Mouth', {
        MouthId: mouthId, Name: 'Mouth', SWF: mouthSwf,
      });
      const eye = typedAmfObject('MovieStarPlanet.Model.Actor.ValueObjects.Eye', {
        EyeId: eyeId, Name: 'Eyes', SWF: eyeSwf,




        DragonBone: !!account.eye_dragonbone || /_DG/i.test(String(eyeSwf || '')),
      });











      const wornIds = await db.getWornClothesForActor(actorId);
      const clothesColorMap = await db.getWornClothesColors(actorId);
      const wornClothesIds = wornIds.filter((id) => CLOTHES_CATALOG[id]);



      const effectRel = db.isActiveUntil(account.characterEffectUntil)
        ? diamondEffectRel(replyId)
        : null;
      const clothesRels = buildActorClothesRels(replyId, wornClothesIds, wornClothesIds, clothesColorMap);
      if (effectRel) clothesRels.push(effectRel);
      const lvl = Number(account.level);
      actor = typedAmfObject('MovieStarPlanet.DBML.Actor', {
        ActorId: replyId,
        Name: String(account.username || 'MovieStar'),
        Level: Number.isFinite(lvl) ? lvl : 0,
        SkinSWF: skinSwf,
        SkinColor: skinColor,
        NoseId: noseId,
        Nose: nose,
        MouthId: mouthId,
        Mouth: mouth,
        EyeId: eyeId,
        Eye: eye,
        Fame: Number(account.fame) || 0,




        Money: Number(account.money) || 0,
        FriendCount: 0,
        RoomLikes: 0,
        EyeColors: String(account.eye_colors || '0x0000ff'),
        MouthColors: String(account.mouth_colors || '0xff0000'),
        ActorClothesRels: clothesRels,
        VipTier: Number.isFinite(Number(account.vip_tier)) ? Number(account.vip_tier) : -1,
        Moderator: Number(account.moderator) || 0,
        TotalVipDays: Number(account.total_vip_days) || 0,
        MembershipTimeoutDate: account.membership_timeout ? new Date(account.membership_timeout) : new Date(0),
      });










      hashInput = `!22#3jshd4#$%^${replyId}${String(account.username || '')}` + noseId + mouthId + eyeId
        + wornClothesIds.join('') + (effectRel ? String(DIAMOND_EFFECT.ClothesId) : '');
    } else {




      const nose = typedAmfObject('MovieStarPlanet.Model.Actor.ValueObjects.Nose', {



        NoseId: 1, Name: 'Standard Nose', SWF: 'nose_2',
      });
      const mouth = typedAmfObject('MovieStarPlanet.Model.Actor.ValueObjects.Mouth', {
        MouthId: 1, Name: 'mouth', SWF: 'female_mouth_1',
      });
      const eye = typedAmfObject('MovieStarPlanet.Model.Actor.ValueObjects.Eye', {
        EyeId: 1, Name: 'Eyes', SWF: 'Eyes_Female_PerfectLashes_DG',



        DragonBone: true,
      });
      actor = typedAmfObject('MovieStarPlanet.DBML.Actor', {
        ActorId: actorId,
        Name: '',
        Level: 1,










        SkinSWF: 'femaleskin',
        SkinColor: '0xFEC289',
        NoseId: 1,
        Nose: nose,
        MouthId: 1,
        Mouth: mouth,
        EyeId: 1,
        Eye: eye,
        Fame: 0,
        FriendCount: 0,
        RoomLikes: 0,
        EyeColors: '0x0000ff',
        MouthColors: '0xff0000',
        ActorClothesRels: [],
      });
      hashInput = `!22#3jshd4#$%^${actorId}` + '' + '1' + '1' + '1';
    }
    const seq = crypto.createHash('md5').update(hashInput, 'utf8').digest('hex');
    return typedAmfObject('MovieStarPlanet.WebService.MovieStar.AMFMovieStarService+LoadMovieStarFlatResult', {
      Object: actor,
      Seq: seq,
    });

  },




















  'MovieStarPlanet.WebService.User.AMFUserServiceWeb.CreateNewUser': async (args) => {
    const data = args[0] || {};
    const username = (data.ChosenActorName || '').trim();
    const password = data.ChosenPassword || '';





    const isMale = data.SkinIsMale === true
      || data.SkinIsMale === 1
      || String(data.SkinIsMale || '').toLowerCase() === 'true';
    const avatarDefaults = isMale
      ? {
          gender: 'male', skinSwf: 'maleskin', skinColor: '0xFEC289',
          eyeId: 144, noseId: 4, mouthId: 4,
          eyeColors: '26163,0x000000,skincolor', mouthColors: 'skincolor,13382502',
        }
      : {
          gender: 'female', skinSwf: 'femaleskin', skinColor: '0xFEC289',
          eyeId: 1, noseId: 104, mouthId: 1,
          eyeColors: '0x0000ff', mouthColors: '0xff0000',
        };
    const requestedSkin = String(data.SkinSWF || '').trim().toLowerCase();
    const skinSwf = requestedSkin === avatarDefaults.skinSwf
      ? requestedSkin
      : avatarDefaults.skinSwf;
    const skinColor = String(data.SkinColor || '').trim() || avatarDefaults.skinColor;
    const eyeItem = EYE_CATALOG[data.EyeId] || EYE_CATALOG[avatarDefaults.eyeId];
    const noseItem = NOSE_CATALOG[data.NoseId] || NOSE_CATALOG[avatarDefaults.noseId];
    const mouthItem = MOUTH_CATALOG[data.MouthId] || MOUTH_CATALOG[avatarDefaults.mouthId];
    const eyeColors = String(data.EyeColors || '').trim() || avatarDefaults.eyeColors;
    const mouthColors = String(data.MouthColors || '').trim() || avatarDefaults.mouthColors;

    const character = {
      gender: avatarDefaults.gender,
      skinSwf,
      skinColor,
      noseId: noseItem.NoseId,
      noseSwf: noseItem.SWF || (isMale ? 'nose_3' : 'nose_2'),
      mouthId: mouthItem.MouthId,
      mouthSwf: mouthItem.SWF || (isMale ? 'male_mouth_1' : 'female_mouth_1'),
      eyeId: eyeItem.EyeId,
      eyeSwf: eyeItem.SWF || (isMale ? 'Eyes_BoyNextDoor_2013' : 'Eyes_Female_PerfectLashes_DG'),
      eyeDragonBone: !!eyeItem.DragonBone,
      eyeColors,
      mouthColors,
      clothesIds: [],
    };

    function failure(actorId) {
      return typedAmfObject('MovieStarPlanet.WebService.User.UserService+CreateNewUserStatus', {
        actor: buildActorDetails({
          actorId, username: '', level: 1, skinSwf, skinColor,
          noseId: character.noseId, eyeId: character.eyeId, mouthId: character.mouthId,
          money: 0, eyeColors, mouthColors,
          fame: 0, diamonds: 0,
        }),
        hDetails: '',
        adCountryMap: [],
        ticket: '',
        amsHash: '',
        features: [],
      });
    }

    if (!username || !password) return failure(-1);
    if (await db.findAccountByUsername(username)) return failure(-2);















    const clothesRaw = data.Clothes;
    const clothesList = Array.isArray(clothesRaw)
      ? clothesRaw
      : (clothesRaw && typeof clothesRaw === 'object' ? Object.values(clothesRaw) : []);
    const submittedClothes = [];
    for (const entry of clothesList) {
      if (entry === null || entry === undefined) continue;
      if (typeof entry === 'number' || typeof entry === 'string') {
        const id = Number(entry);
        if (Number.isSafeInteger(id) && id > 0) submittedClothes.push({ id, wearing: true, color: '' });
        continue;
      }
      if (typeof entry !== 'object') continue;
      const rawId = entry.ClothesId != null
        ? entry.ClothesId
        : (entry.Cloth && entry.Cloth.ClothesId != null
          ? entry.Cloth.ClothesId
          : (entry.clothesId != null ? entry.clothesId : entry.id));
      const id = Number(rawId);
      if (!Number.isSafeInteger(id) || id <= 0) continue;
      const wearingRaw = entry.IsWearing != null ? entry.IsWearing : entry.isWearing;
      const colorRaw = entry.Color != null ? entry.Color : entry.color;
      submittedClothes.push({
        id,


        wearing: wearingRaw == null ? true : Number(wearingRaw) === 1 || wearingRaw === true,
        color: typeof colorRaw === 'string' ? colorRaw : '',
      });
    }
    const clothesIds = [];
    const wornClothesIds = [];
    const clothesColors = {};
    for (const item of submittedClothes) {
      if (!CLOTHES_CATALOG[item.id]) continue;
      if (!clothesIds.includes(item.id)) clothesIds.push(item.id);
      if (item.wearing && !wornClothesIds.includes(item.id)) wornClothesIds.push(item.id);
      if (item.color) clothesColors[item.id] = item.color;
    }







    const STARTER_SLOTS = {
      hair: [1, 5],
      tops: [2, 6, 7],
      bottoms: [3, 8, 9, 60, 61],
      footwear: [10, 11, 12, 70, 71],
    };
    const wearsSlot = (slot) => clothesIds.some((id) => {
      const item = CLOTHES_CATALOG[id];
      return item && STARTER_SLOTS[slot].includes(Number(item.ClothesCategoryId));
    });



    const STARTER_DEFAULTS = isMale
      ? { hair: 312, tops: 2014, bottoms: 845, footwear: 825 }
      : { hair: 2406, tops: 2465, bottoms: 2673, footwear: 2641 };
    if (clothesIds.length === 0) clothesIds.push(STARTER_DEFAULTS.tops, STARTER_DEFAULTS.bottoms);
    if (!wearsSlot('hair')) clothesIds.unshift(STARTER_DEFAULTS.hair);
    if (!wearsSlot('tops')) clothesIds.push(STARTER_DEFAULTS.tops);
    if (!wearsSlot('bottoms')) clothesIds.push(STARTER_DEFAULTS.bottoms);
    if (!wearsSlot('footwear')) clothesIds.push(STARTER_DEFAULTS.footwear);



    for (const id of clothesIds) {
      if (!wornClothesIds.includes(id)) wornClothesIds.push(id);
    }

    const actorId = await db.createAccount(username, password, {
      ...character,
      clothesIds,
      wornClothesIds,
      clothesColors,
    });
    const ticket = await db.createTicket(actorId);
    console.log(`[SIGNUP] actor=${actorId} gender=${character.gender} submitted=${submittedClothes.length} ` +
      `clothes=${clothesIds.join(',')} worn=${wornClothesIds.join(',')}`);
    const hDetails = crypto.createHash('md5').update(`wiurh2i${actorId}`, 'utf8').digest('hex');

    const actor = buildActorDetails({
      actorId, username, level: 1,
      skinSwf, skinColor,
      noseId: character.noseId, eyeId: character.eyeId, mouthId: character.mouthId,
      money: 500, eyeColors, mouthColors,
      fame: 0, diamonds: 0,
    });

    return typedAmfObject('MovieStarPlanet.WebService.User.UserService+CreateNewUserStatus', {
      actor,
      hDetails,
      adCountryMap: [],
      ticket,
      amsHash: '',
      features: [],
    });
  },








  'MovieStarPlanet.WebService.Friendships.AMFFriendshipService.ApproveDefaultAnchorFriendship': async (args) => {


    const actorId = args.length > 1 ? args[1] : args[0];
    await db.setAnchorState(Number(actorId), true, 2);
    return true;
  },




  'MovieStarPlanet.WebService.AMFAwardService.RequestAnchorCharacterIntroductionAward': async () => {
    const award = () => ({
      Type: 2,
      Filename: '',
      SWF: '',
      ClothesCategoryId: 0,
      LastUpdated: new Date(),
      Amount: 100,
    });
    return { Data: [award(), award()] };
  },





















  'MovieStarPlanet.WebService.Session.AMFSessionServiceForWeb.GetChatPermissionInfo': async () => {
    return typedAmfObject('MovieStarPlanet.WebService.Session.ChatPermissionInfo', {
      status: 'permitted',
      statusHash: '21b418e650e5afcbb7e08135cc57c8eb',
      secondsRemaining: 3600,
    });
  },





  'MovieStarPlanet.WebService.Session.AMFSessionServiceForWeb.GetAppSetting': async (args, req) => {
    const key = String((args && args[1] !== undefined ? args[1] : args && args[0]) || '');
    try {
      require('fs').appendFileSync('logs/gas-debug.log',
        `${new Date().toISOString()} key=${JSON.stringify(key).slice(0, 120)} raw1=${JSON.stringify(args && args[1]).slice(0, 120)}\n`);
    } catch {}
    const MODULE_FILES = {
      AdminModule: 'adminmodule.swf',
      ArtBookModule: 'artbookmodule.swf',
      ClubsModule: 'clubsmodule_v1.swf',
      DesignerModule: 'designermodule.swf',
      DressingModule: 'dressingmodule.swf',
      ForumModule: 'forummodule.swf',
      FriendModule: 'friendmodule.swf',
      EmbeddedGamesModule: 'embeddedgamesmodule_v1.swf',
      MessagingModule: 'messagingmodule_v1.swf',
      ProfileModule: 'profilemodule.swf',
      MovieModule: 'moviemodule.swf',
      NewsModule: 'newsmodule.swf',
      NotificationCenterModule: 'notificationcentermodule.swf',
      PaymentModule: 'paymentmodule_v1.swf',
      PaymentModuleExternal: 'paymentmoduleexternal.swf',
      PetModule: 'petmodule.swf',
      PictureUploadModule: 'picturemodule.swf',
      ScrapBlogModuleFlash: 'scrapblogmoduleflash.swf',




      ScrapBlogModule: 'scrapblogmoduleflash.swf',
      ShoppingModule: 'shoppingmodule.swf',
      'ShoppingModule(e)': 'shoppingmoduleexternal.swf',
      VideoModule: 'videomodule.swf',
    };
    if (Object.prototype.hasOwnProperty.call(MODULE_FILES, key)) return MODULE_FILES[key];

    const origin = config.originFor(req);
    const v = knownAppSettings(origin, config.socketHostFor(req))[key];
    return v !== undefined ? v : '';
  },





  'MovieStarPlanet.WebService.Session.AMFSessionServiceForWeb.GetLevelThresholds': async () => {
    return typedAmfObject('MovieStarPlanet.WebService.ServiceResultData`1[[MovieStarPlanet.WebService.Spending.FameWheelResponse, MSPWebservice, Version=1.0.0.0, Culture=neutral, PublicKeyToken=null]]', {
      Data: db.LEVEL_FAME_THRESHOLDS,
      Code: 0,
      Description: '',
    });
  },
















  'MovieStarPlanet.WebService.WorldTheme.AMFWorldThemeService.GetWorldThemeInfo': async () => {
    return {
      WorldAreaSwfs: [
        { AreaName: 'background', SwfPath: 'empty_background_v4.swf', WorldThemeAreaId: 1 },
        { AreaName: 'chat', SwfPath: 'chat20120906.swf', WorldThemeAreaId: 2 },
        { AreaName: 'games', SwfPath: 'games2.swf', WorldThemeAreaId: 3 },
        { AreaName: 'creative', SwfPath: 'creativedefaultdoubleframe.swf', WorldThemeAreaId: 4 },
        { AreaName: 'shopping', SwfPath: 'shopping20120718.swf', WorldThemeAreaId: 5 },
        { AreaName: 'pets', SwfPath: 'pets2.swf', WorldThemeAreaId: 6 },
        { AreaName: 'overview', SwfPath: 'city_overview_incl_assets.swf', WorldThemeAreaId: 7 },




        { AreaName: 'logo', SwfPath: 'frameIcons/MSP_Logo.swf', WorldThemeAreaId: 8 },
      ],




















      WorldThemeChatRoomInfo: {
        RoomName: 'School',
        BackgroundFilePath: 'graphics/school_yard.swf',
        RequiredItemType: 0,
        RequiredItemId: 0,
        IsDefaultTheme: true,
      },
    };
  },



  'MovieStarPlanet.WebService.Bonster.AMFBonsterService.GetBonsterTemplateList': async () => (await getBonsterCatalog()).templates,






  'MovieStarPlanet.WebService.Bonster.AMFBonsterService.GetBonsterCandyPrices': async () => [
    [1, 6, 4], [6, 12, 6], [12, 18, 9], [18, 24, 12], [24, 9999, 16],
  ].map(([floor, ceil, price]) => typedAmfObject(
    'MovieStarPlanet.WebService.Bonster.BonsterCandyPriceWithLevel',
    { LevelFloor: floor, LevelCeil: ceil, CandyPrice: price },
  )),


  'MovieStarPlanet.WebService.Bonster.AMFBonsterShopService.GetPagedListOfBoonies': async (args) => bonsterPage(['boonies'], args),
  'MovieStarPlanet.WebService.Bonster.AMFBonsterShopService.GetPagedListOfBonsters': async (args) => bonsterPage(['fourlegged', 'big'], args),
  'MovieStarPlanet.WebService.Bonster.AMFBonsterShopService.GetPagedListOfTopPets': async (args) => bonsterPage(null, args),
  'MovieStarPlanet.WebService.Bonster.AMFBonsterShopService.GetPagedListOfNewPets': async (args) => bonsterPage(null, args),


  'MovieStarPlanet.WebService.Bonster.AMFBonsterShopService.GetPagedListOfFriendsPets': async () => ({ totalRecords: 0, items: [] }),


  'MovieStarPlanet.WebService.Bonster.AMFBonsterShopService.GetCampaignBonster': async () => null,


  'MovieStarPlanet.WebService.Bonster.AMFBonsterShopService.GetListOfBoonies': async () =>
    (await getBonsterCatalog()).items.filter((item) => item.family === 'boonies').map((item) => item.typed),
  'MovieStarPlanet.WebService.Bonster.AMFBonsterShopService.GetListOfBonsters': async () =>
    (await getBonsterCatalog()).items.filter((item) => item.family !== 'boonies').map((item) => item.typed),
  'MovieStarPlanet.WebService.Bonster.AMFBonsterShopService.GetListOfAllBonstersAndBoonies': async () =>
    (await getBonsterCatalog()).items.map((item) => item.typed),

  'MovieStarPlanet.WebService.Bonster.AMFBonsterShopService.BuyBonster': async (args) => {
    const tail = tailArgs(args);
    const actorId = Number(tail[0]);
    const bonsterId = Number(tail[1]);
    const catalog = await getBonsterCatalog();
    const item = catalog.byId.get(bonsterId);
    if (!item) return -1;
    const buyer = await db.findAccountByActorId(actorId);
    if (!buyer) return -1;


    const price = await applySpreeDiscount(actorId, Number(item.typed.Price) || 0);
    if ((Number(buyer.money) || 0) < price) return -3;
    if (price > 0) await db.addMoney(actorId, -price);
    await db.addOwnedBonster(actorId, bonsterId);









    const sealed = bonsterHatchArtReady();


    const already = sealed ? (await db.listActorBonsters(actorId)).length : 0;
    const row = await db.createActorBonster(actorId, bonsterId, {
      evolutionStage: sealed ? 0 : 1,



      washPoints: 50,
      isInMyRoom: sealed,
      myRoomX: sealed ? 140 + (already % 4) * 70 : 0,
      myRoomY: sealed ? 300 - Math.floor(already / 4) * 50 : 0,
    });
    console.log(`[SHOP] bonster actor=${actorId} bonster=${bonsterId} "${item.typed.Name}"`
      + ` rel=${row.actorBonsterRelId} starcoins=-${price} sealed=${sealed}`);
    return 0;
  },













  'MovieStarPlanet.WebService.Spending.AMFSpendingService.GetEmoticonPackages': async (args) => {
    const tail = tailArgs(args);
    const actorId = Number(tail[0]) || 0;
    const account = actorId ? await db.findAccountByActorId(actorId) : null;
    const owned = new Set(Array.isArray(account && account.emoticonPackIds) ? account.emoticonPackIds : []);
    const source = EMOTICON_PACKS.map((pack) => ({
      Identifier: pack.Identifier,
      SpecialsItemId: pack.SpecialsItemId,
      DiamondPrice: pack.DiamondPrice,
      HasPurchased: pack.Free || owned.has(pack.Identifier),
    }));
    return {
      Code: 0,
      Data: typedAmfObject('flex.messaging.io.ArrayCollection', { source }),
    };
  },



  'MovieStarPlanet.WebService.Spending.AMFSpendingService.BuyEmoticonPackage': async (args) => {
    const tail = tailArgs(args);
    const actorId = Number(tail[0]);
    const specialsItemId = Number(tail[1]);
    const pack = EMOTICON_PACKS.find((p) => p.SpecialsItemId === specialsItemId);
    if (!pack) return { Code: -1, Description: 'NO_SUCH_PACK', Data: false };
    const buyer = await db.findAccountByActorId(actorId);
    if (!buyer) return { Code: -1, Description: 'NO_ACTOR', Data: false };
    if ((Number(buyer.diamonds) || 0) < pack.DiamondPrice) {
      return { Code: -2, Description: 'NOT_ENOUGH_DIAMONDS', Data: false };
    }
    if (pack.DiamondPrice > 0) await db.addDiamonds(actorId, -pack.DiamondPrice);
    await db.addEmoticonPack(actorId, pack.Identifier);
    console.log(`[SHOP] emoticon pack actor=${actorId} pack=${pack.Identifier} diamonds=-${pack.DiamondPrice}`);
    return { Code: 0, Description: '', Data: true };
  },













  'MovieStarPlanet.WebService.User.AMFUserServiceWeb.Login': async (args) => {
    const username = args[0] || '';
    const password = args[1] || '';
    const account = await db.findAccountByUsername(username);
    const valid = account && db.verifyPassword(password, account.password_salt, account.password_hash);

    function loginStatus(opts) {
      return {
        status: opts.status,
        actor: buildActorDetails(opts.actorOpts),







        statusDetails: opts.statusDetails || '',
        actorLocale: ['en'],




        lbs: [],
        userType: 'Normal',
        adCountryMap: [],
        postLoginSeq: null,




        previousLastLogin: opts.previousLastLogin.toISOString(),







        version: 'versionError-local-private-server',
        userIp: 0,
        ticket: opts.ticket,













        postLoginSeq: opts.postLoginSeq || null,





        piggyBank: opts.piggyBank || null,
        purchaseTypeId: 0,
        mutedUntil: null,
        helpMessage: '',
        amsHash: '',
      };
    }

      if (!valid) {
        return {
          loginStatus: loginStatus({
            status: 'InvalidCredentials',
          actorOpts: {
            actorId: 0, username: '', level: 1, skinSwf: '', skinColor: '',
            noseId: 0, eyeId: 0, mouthId: 0, money: 0, eyeColors: '', mouthColors: '',
            fame: 0, diamonds: 0,
          },
          previousLastLogin: new Date(),
          ticket: '',
        }),
        hDetails: '',
        hash: '',
      };
    }






    const gate = db.loginModerationStatus(account);
    if (gate) {
      console.log(`[AUTH] AMF login ${gate.status} for ${account.username}`);
      return {
        loginStatus: loginStatus({
          status: gate.status,
          statusDetails: gate.statusDetails,
          actorOpts: {
            actorId: 0, username: '', level: 1, skinSwf: '', skinColor: '',
            noseId: 0, eyeId: 0, mouthId: 0, money: 0, eyeColors: '', mouthColors: '',
            fame: 0, diamonds: 0,
          },
          previousLastLogin: new Date(),
          ticket: '',
        }),
        hDetails: '',
        hash: '',
      };
    }

    await db.touchLastLogin(account.actor_id);
    const ticket = await db.createTicket(account.actor_id);
    const status = 'Success';
    const moderator = Number(account.moderator) || 0;
    const hDetails = crypto.createHash('md5').update(`wiurh2i${account.actor_id}`, 'utf8').digest('hex');
    const hash = crypto
      .createHash('md5')
      .update(`idu!2*;d${status}${account.actor_id}${moderator}${account.money}${account.diamonds}${account.fame}${account.level}`, 'utf8')
      .digest('hex');


    return {
      loginStatus: loginStatus({
        status,
        statusDetails: 'eui3hfiu3oa',
        actorOpts: {
          actorId: account.actor_id, username: account.username, level: account.level,
          skinSwf: account.skin_swf, skinColor: account.skin_color,
          noseId: account.nose_id, eyeId: account.eye_id, mouthId: account.mouth_id,
          money: account.money, eyeColors: account.eye_colors, mouthColors: account.mouth_colors,
          fame: account.fame, diamonds: account.diamonds,
          moderator: account.moderator || 0,
          vipTier: account.vip_tier ?? -1,
          totalVipDays: account.total_vip_days || 0,
  friendCountVip: account.friend_count_vip || 0,
          membershipTimeout: account.membership_timeout || '',
          lastTransactionId: account.lastTransactionId || 0,
          autographsGiven: account.autographs_given || 0,
          autographsReceived: account.autographs_received || 0,
          lastAutographAt: account.last_autograph_at || '',
          ...actorModerationFields(account),
          ...(await actorSocialExtras(account)),
        },
        previousLastLogin: account.last_login ? new Date(account.last_login) : new Date(),
        ticket,
        postLoginSeq: {
          ShowCampaign: false,
          ShowVipRebuy: false,
          ShowFameLevelConvert: false,
          DailyBonusType: 0,



          AnchorFriendshipAccepted: !!account.anchor_accepted,
          AnchorGiftsGiven: Number(account.anchor_gifts) || 0,



          Features: typedAmfObject('flex.messaging.io.ArrayCollection', {
            source: LOGIN_FEATURES.map(featureVO),
          }),
          SpecialOffer: null,
        },
        piggyBank: typedAmfObject('MovieStarPlanet.Model.PiggyBank.ValueObjects.PiggyBankVO', {
          StarCoins: Number(account.money) || 0,
          Fame: Number(account.fame) || 0,
          Diamonds: Number(account.diamonds) || 0,
          PiggyBankState: 0,
        }),
      }),
      hDetails,
      hash,
    };
  },





  'MovieStarPlanet.WebService.ActorService.AMFActorServiceForWeb.SaveBirthInfoWithTicket': async () => 1,






  'SnapshotService.WebService.AMFBaseWebService.SaveSnapshotInAWSNew': async (args) => {
    try {
      const actorId = Number(args && args[2]);
      const category = String((args && args[4]) || 'moviestar');
      const raw = args && args[6];


      let bytes = raw;
      if (typeof raw === 'string') {
        try {
          bytes = Buffer.from(raw, 'base64');
        } catch { bytes = null; }
      }


      const okMagic = bytes && Buffer.isBuffer(bytes) && bytes.length > 100
        && ((bytes[0] === 0xFF && bytes[1] === 0xD8) || (bytes[0] === 0x89 && bytes[1] === 0x50));
      const db = require('./database');


      if (category === 'movie' || category === 'movieBig') {
        const ids = asArray(args && args[3]);
        const movieId = Number(ids[0]) || 0;
        if (movieId > 0 && okMagic) {
          await db.saveMovieSnapshot(movieId, category, bytes);
          console.log(`[MOVIE] AMF upload movie=${movieId} cat=${category} bytes=${bytes.length} stored`);
        }
        return true;
      }




      if (category === 'look' || category === 'fullSizeLook'
        || category === 'scrapblog' || category === 'scrapblogBig') {
        const ids = asArray(args && args[3]);
        const entityId = Number(ids[0]) || 0;
        if (entityId > 0 && okMagic) {
          await db.saveEntitySnapshot(entityId, category, bytes);
          console.log(`[SNAPSHOT] AMF upload ${category}=${entityId} bytes=${bytes.length} stored`);
        }
        return true;
      }
      if (Number.isFinite(actorId) && actorId > 0 && okMagic) {
        if (await db.isCustomSnapshot(actorId, category)) return true;
        await db.saveSnapshot(actorId, category, '', bytes);
        console.log(`[SNAPSHOT] AMF upload actor=${actorId} cat=${category} bytes=${bytes.length} stored`);
      }
    } catch {}
    return true;
  },





  'UserBehaviourService.AMFEvent.SendEvent': async (args) => {
    if (tailArgs(args).some((a) => typeof a === 'string' && /^LOGOUT\d$/.test(a))) {
      await endSession(sessionTicketFromArgs(args));
    }
    try {
      require('fs').appendFileSync('logs/behavior.log',
        `${new Date().toISOString()} ${(args || []).slice(0, 4).map(String).join(' | ').slice(0, 200)}\n`);
    } catch {}
    return true;
  },






  'MovieStarPlanet.WebService.UserSession.AMFUserSessionService.LoadActorDetailsExtended': async (args) => {




    let actorId = args.length > 1 ? args[1] : args[0];



    const requestedId = Number(actorId);
    let replyId = requestedId;
    if (requestedId === 3) { actorId = 586684; replyId = 3; }
    else if (requestedId === 4) { actorId = 288826; replyId = 4; }
    const account = await db.findAccountByActorId(actorId);
    const details = await buildDetailsForAccount(account, actorId, replyId);
    return typedAmfObject('MovieStarPlanet.WebService.UserSession.ActorDetailsExtended', {
      Details: details,
      ModerationStatus: null,
      CombatCategorisation: null,





      Version: 'versionError-local-private-server',
    });
  },




  'MovieStarPlanet.WebService.UserSession.AMFUserSessionService.LoadActorDetails2': async (args) => {
    const tail = tailArgs(args);
    const actorId = resolveActorId(Number(tail[0]));
    const account = await db.findAccountByActorId(actorId);
    return buildDetailsForAccount(account, actorId, actorId);
  },




  'MovieStarPlanet.WebService.UserSession.AMFUserSessionService.DeleteUser': async (args) => {
    const [username, password] = tailArgs(args);
    const account = await db.findAccountByUsername(username);
    if (!account || !db.verifyPassword(String(password || ''), account.password_salt, account.password_hash)) {
      return 1;
    }
    await db.setAccountDeleted(account.actor_id, true);
    console.log(`[MODERATION] self-deletion actor=${account.actor_id} name=${username}`);
    return 0;
  },






  'MovieStarPlanet.WebService.UserSession.AMFUserSessionService.SendMailConfirmDeleteUser': async (args) => {
    const [actorId, payload] = tailArgs(args);
    const params = deleteConfirmationParams(payload);
    const account = await db.findAccountByUsername(params.uname);
    if (!account || Number(params.uid) !== Number(actorId) || Number(account.actor_id) !== Number(actorId)) {
      return 1;
    }
    if (!db.verifyPassword(params.upw, account.password_salt, account.password_hash)) return 1;
    await db.setAccountDeleted(account.actor_id, true);
    console.log(`[MODERATION] confirmed deletion actor=${account.actor_id}`);
    return 0;
  },




  'MovieStarPlanet.WebService.UserSession.AMFUserSessionService.DeleteUser2': async (args) => {
    const [actorId, moderatorName, moderatorPass] = tailArgs(args);
    const moderator = await checkedModerator(moderatorName, moderatorPass);
    if (!moderator) return 0;
    const target = await db.findAccountByActorId(Number(actorId));
    if (!target || Number(target.moderator) > 0) return 0;
    if (Number(target.actor_id) === Number(moderator.actor_id)) return 0;
    await db.setAccountDeleted(target.actor_id, true);
    console.log(`[MODERATION] lock-forever actor=${target.actor_id} by moderator=${moderator.actor_id}`);
    return 1;
  },




  'MovieStarPlanet.WebService.UserSession.AMFUserSessionService.UndeleteUser': async (args) => {
    const [actorId, moderatorName, moderatorPass] = tailArgs(args);
    const id = Number(actorId);
    const moderator = await checkedModerator(moderatorName, moderatorPass);
    const result = moderator ? await db.setAccountDeleted(id, false) : null;
    const row = result && result.account;
    console.log(`[MODERATION] undelete actor=${id} by=${moderator ? moderator.actor_id : 'UNAUTHORISED'} -> ${row ? 'restored' : 'refused'}`);
    return typedAmfObject('MovieStarPlanet.Webservice.UserSession.AMFUserSessionService.ActorDetailSecure', {
      actorDetails: await buildDetailsForAccount(row, id, id),
      password: result ? result.password : '',
    });
  },



  'MovieStarPlanet.WebService.UserSession.AMFUserSessionService.RenameUser': async (args) => {
    const [actorId, newActorName, moderatorName, moderatorPass] = tailArgs(args);
    const moderator = await checkedModerator(moderatorName, moderatorPass);
    if (!moderator || !(Number(moderator.moderator) === 1 || Number(moderator.moderator) === 3)) return 0;
    const id = resolveActorId(Number(actorId));
    const target = await db.findAccountByActorId(id);
    if (!target) return 0;
    const name = String(newActorName || '').trim();
    if (!name) return 0;
    if (await db.accountNameTaken(name, id)) return 2;
    const done = await db.renameAccount(id, name);
    console.log(`[MODERATION] rename actor=${id} -> "${name}" by=${moderator.actor_id}: ${done}`);
    return done ? 1 : 0;
  },


  'MovieStarPlanet.WebService.UserSession.AMFUserSessionService.UnlockUser': async (args) => {
    const [actorId, moderatorName, moderatorPass] = tailArgs(args);
    const moderator = await checkedModerator(moderatorName, moderatorPass);
    if (!moderator) return 0;
    const id = resolveActorId(Number(actorId));
    if (!(await db.findAccountByActorId(id))) return 0;
    await db.unlockAccount(id);
    console.log(`[MODERATION] unlock actor=${id} by=${moderator.actor_id}`);
    return 1;
  },



  'MovieStarPlanet.WebService.UserSession.AMFUserSessionService.UpdateBehaviourStatusNew': async (args) => {
    const [actorId, behaviourStatus, lockedText] = tailArgs(args);
    const id = resolveActorId(Number(actorId));
    const target = await db.findAccountByActorId(id);
    if (!target) return 1;
    if (Number(target.moderator) > 0) return 2;
    await db.setBehaviourStatus(id, Number(behaviourStatus) || 0, String(lockedText || ''));
    console.log(`[MODERATION] behaviour actor=${id} status=${Number(behaviourStatus) || 0}`);
    return 0;
  },


  'MovieStarPlanet.WebService.UserSession.AMFUserSessionService.BadWordCountAdd': async (args) => {
    const [actorId, count] = tailArgs(args);
    await db.addBadWords(resolveActorId(Number(actorId)), Number(count) || 1);
    return 0;
  },
  'MovieStarPlanet.WebService.UserSession.AMFUserSessionService.BadWordCountClear': async (args) => {
    const [actorId] = tailArgs(args);
    await db.clearBadWords(resolveActorId(Number(actorId)));
    return 0;
  },




  'MovieStarPlanet.WebService.Admin.AMFAdminService.GetReportOverview': async () => (
    (await db.reportOverview()).map((r) => typedAmfObject('MovieStarPlanet.DBML.ReportOverview', {
      Priority: abuseCategoryName(r.categoryId),
      Oldest: r.oldest,
      Amount: r.amount,
    }))
  ),



  'MovieStarPlanet.WebService.Admin.AMFAdminService.GetReportList': async (args) => {
    const [onlyUnhandled, pageIndex, pageSize] = tailArgs(args);
    const size = Math.max(1, Number(pageSize) || 10);
    const page = Math.max(0, Number(pageIndex) || 0);
    const { rows, total } = await db.listReports(!!onlyUnhandled, page, size);
    const items = [];
    for (const r of rows) items.push(await buildReportReader(r));
    return typedAmfObject('MovieStarPlanet.WebService.Admin.AMFAdminService+PagedReportList', {
      totalRecords: total,
      pageindex: page,
      pagesize: size,
      items,
    });
  },


  'MovieStarPlanet.WebService.Admin.AMFAdminService.ReportHandled': async (args) => {
    const [reportId, handledByActorId] = tailArgs(args);
    const row = await db.markReportHandled(Number(reportId), Number(handledByActorId));
    console.log(`[MODERATION] report ${reportId} handled by ${handledByActorId}: ${row ? 'ok' : 'not found'}`);
    return null;
  },


  'MovieStarPlanet.WebService.Admin.AMFAdminService.ResetPassword': async (args) => {
    const [actorId, adminUserName, adminPassword] = tailArgs(args);
    const moderator = await checkedModerator(adminUserName, adminPassword);
    if (!moderator) return '';
    const id = resolveActorId(Number(actorId));
    if (!(await db.findAccountByActorId(id))) return '';
    const password = await db.resetPasswordForAccount(id);
    console.log(`[MODERATION] password reset actor=${id} by=${moderator.actor_id}`);
    return password;
  },













  'MovieStarPlanet.WebService.UserSession.AMFUserSessionService.GiveAutographAndCalculateTimestamp': async (args) => {
    const tail = tailArgs(args);
    const giverId = Number(tail[0]);
    const receiverId = Number(tail[1]);



    const giver = await db.findAccountByActorId(giverId);
    const receiver = await db.findAccountByActorId(receiverId);
    if (!giver || !receiver || giverId === receiverId) {
      return typedAmfObject('MovieStarPlanet.Model.Activity.ValueObjects.AutographResponseVO', {
        Fame: 0, Timestamp: Date.now(),
      });
    }


    if (await db.isBlockedEither(giverId, receiverId)) {
      gwTrace(`GiveAutograph refused ${giverId} -> ${receiverId}: blocked`);
      return typedAmfObject('MovieStarPlanet.Model.Activity.ValueObjects.AutographResponseVO', {
        Fame: 0, Timestamp: Date.now(),
      });
    }



    const fame = Math.max(1, Number(giver.level) || 1) * 10;
    await db.addFame(giverId, fame);
    await db.recordAutograph(giverId, receiverId, fame);
    liveNotifications.sendAutograph({
      giverId, giverName: String(giver.username || ''), receiverId,
    });
    console.log(`[ECONOMY] autograph giver=${giverId} receiver=${receiverId} fame=+${fame}`);
    gwTrace(`GiveAutograph giver=${giverId} receiver=${receiverId} fame=${fame} level=${giver.level}`);
    return typedAmfObject('MovieStarPlanet.Model.Activity.ValueObjects.AutographResponseVO', {
      Fame: fame, Timestamp: Date.now(),
    });
  },









  'MovieStarPlanet.WebService.Awarding.AMFAwardingService.RequestIntroductionAward': async (args) => {


    let actorId = null;
    try {
      const ctx = args && args[0];
      const ticket = ctx && (ctx.Ticket || ctx.ticket);
      if (ticket) actorId = await db.findActorIdByTicket(ticket);
    } catch {}
    if (!actorId && args && args.length > 1) actorId = Number(args[1]);
    if (!actorId) return typedAmfObject('MovieStarPlanet.WebService.AmfServiceResultData', { Code: -1, Description: 'NO_ACTOR', Data: null });






    const claimIndex = await db.claimIntroPresent(actorId);
    if (claimIndex < 0) {
      introPresentClaims.set(actorId, db.INTRO_PRESENT_TOTAL);
      console.log(`[INTRO] actor=${actorId} presents exhausted -> Code 5 (advances intro)`);





      return typedAmfObject('MovieStarPlanet.WebService.AmfServiceResultData', {
        Code: 5,
        Description: 'NO_MORE_PRESENTS',
        Data: {
          Type: 2,
          Filename: '',
          SWF: '',
          ClothesCategoryId: 0,
          LastUpdated: new Date(),
          Amount: 0,
        },
      });
    }
    introPresentClaims.set(actorId, claimIndex + 1);




    const amount = [100, 150, 200, 250][claimIndex] || 100;
    await db.addMoney(actorId, amount);
    console.log(`[INTRO] actor=${actorId} present #${claimIndex + 1}/${db.INTRO_PRESENT_TOTAL} -> ${amount} starcoins`);
    return typedAmfObject('MovieStarPlanet.WebService.AmfServiceResultData', {
      Code: 0,
      Data: {
        Type: 2,
        Filename: '',
        SWF: '',
        ClothesCategoryId: 0,
        LastUpdated: new Date(),
        Amount: amount,
      },
    });
  },





  'MovieStarPlanet.WebService.ActorService.AMFActorServiceForWeb.LoadMood': async (args) => {
    const actorId = args.length > 1 ? args[1] : args[0];
    const account = await db.findAccountByActorId(Number(actorId));
    return typedAmfObject('MovieStarPlanet.WebService.ActorService.MoodWithVersion', {
      mood: buildMood(account, actorId),
      LastUpdated: new Date(),
    });
  },






  'MovieStarPlanet.WebService.ActorService.AMFActorServiceForWeb.GetPostLoginBundle': async (args) => {
    const actorId = args.length > 1 ? args[1] : args[0];
    const emptyList = () => typedAmfObject('flex.messaging.io.ArrayCollection', { source: [] });








    const requester = await db.findAccountByActorId(Number(actorId));
    const anchorSponsorId = requester && String(requester.gender || '').toLowerCase() === 'male' ? 4 : 3;
    const sponsReqs = requester && requester.anchor_accepted ? [] : [anchorSponsorId];
    return typedAmfObject('MovieStarPlanet.WebService.State.PostLogin.PostLoginData', {




      AdImpressions: typedAmfObject('MovieStarPlanet.WebService.Advertisement.AmfAdImpressions', {
        NumberOfAdsWatchedToday: 0,
      }),
      ActiveSpecialsItems: emptyList(),
      ActorId: Number(actorId) || 0,
      AdControl: emptyList(),
      AnchorLatestActivities: [],
      BlockedAndBlockingActors: typedAmfObject('MovieStarPlanet.WebService.WebService+BlockedAndBlockingActorsResult', {



        BlockingActors: await actorNameCollection(await db.listBlockingOf(Number(actorId))),
        BlockedActors: await actorNameCollection(await db.listBlockedBy(Number(actorId))),
      }),
      CampaignOffers: emptyList(),


      CensorList: await db.listModeratorActorIds(),
      ChatPermissionInfo: typedAmfObject('MovieStarPlanet.WebService.Session.ChatPermissionInfo', {
        status: 'ok',
        statusHash: 'da7e125cffcf231ac07fc189e43fe4f8',
        secondsRemaining: 3600,
      }),
      EmoticonPackages: {},
      FriendRequestCount: 0,
      GiftHuntInfo: await giftHuntInfoList(Number(actorId) || 0),
      HashValues: [],
      MobileStartupReward: null,
      Mood: null,
      NewTagFeature: '',
      Now: utcString(new Date()),
      OfflineTodos: null,
      OnlineFriends: emptyList(),
      SoundMuted: false,
      SponsoredFriendRequests: sponsReqs,
      SponsoredFriendReactivations: [],
      WorldThemeChatRoomInfo: null,
      SpecialEvent: null,
      NumberOfUnopenedGifts: 0,
      NumberOfFameNotifications: 0,
      NumberOfUnredeemedMemberships: 0,
    });
  },






  'MovieStarPlanet.WebService.ActorService.AMFActorServiceForWeb.PickupGuidePresent': async (args) => {
    let actorId = null;
    try {
      const ctx = args && args[0];
      const ticket = ctx && (ctx.Ticket || ctx.ticket);
      if (ticket) actorId = await db.findActorIdByTicket(ticket);
    } catch {}
    const hasCtx = args && args.length > 3;
    if (!actorId && args && args.length > 1) actorId = Number(args[1]);
    const category = Number(hasCtx ? args[2] : args[1]);
    const giftId = Number(hasCtx ? args[3] : args[2]);






    const coins = 1000, fame = 100;
    let fresh = false;
    try {
      if (actorId) fresh = await db.setGiftCollected(actorId, category, giftId);
    } catch {}
    try {
      if (actorId && fresh) {
        await db.addMoney(actorId, coins);
        await db.addFame(actorId, fame);
        console.log(`[ECONOMY] gift actor=${actorId} cat=${category} gift=${giftId} sc=+${coins} fame=+${fame}`);
      }
    } catch {}
    return typedAmfObject('MovieStarPlanet.WebService.ServiceResultData`1[[MovieStarPlanet.WebService.Awarding.AwardAmount, MSPWebservice, Version=1.0.0.0, Culture=neutral, PublicKeyToken=null]]', {
      Code: 0,
      Data: typedAmfObject('MovieStarPlanet.WebService.Awarding.AwardAmount', {
        Starcoins: coins,
        Diamonds: 0,
        Fame: fame,
      }),
      Description: '',
    });
  },





  'MovieStarPlanet.WebService.Looks.AMFLookService.SaveLookWithClothes': async (args) => {
    const tail = tailArgs(args);
    const lookItem = tail[0] || {};


    const actorId = resolveActorId(Number(lookItem.ActorId) || 0);
    const fixed = {
      ...lookItem,
      ActorId: actorId,
      CreatorId: resolveActorId(Number(lookItem.CreatorId) || actorId),
      LookId: Number(lookItem.LookId) || 0,
    };
    const lookId = await db.saveLook(actorId, fixed, tail[1]);


    db.rememberSnapshotId(actorId, ['look', 'fullSizeLook'], lookId);
    console.log(`[LOOK] save actor=${actorId} creator=${fixed.CreatorId} lookId=${lookId}`);
    return { lookId, awardedFame: 0 };
  },
  'MovieStarPlanet.WebService.Looks.AMFLookService.GetLookById': async (args) => {
    const tail = tailArgs(args);
    const t = await db.getLook(tail[0]);
    if (!t) return null;
    await ensureLookBlob(t);
    const names = await lookupActorNames([t]);
    return buildLookObject(t, { names });
  },
  'MovieStarPlanet.WebService.Looks.AMFLookService.LookDelete': async (args) => {
    const tail = tailArgs(args);

    return db.deleteLook(tail[0]);
  },
  'MovieStarPlanet.WebService.Looks.AMFLookService.GetLooksForActor': async (args) => {
    const tail = tailArgs(args);



    const first = tail[0];
    const ids = Array.isArray(first) ? first : [first];
    const actorId = resolveActorId(Number(ids[0]) || 0);
    await db.seedLooksIfEmpty();
    const r = await db.listLooks(actorId, tail[3], tail[4], false);
    await ensureLookBlobs(r.items);
    return buildLookPage(r);
  },
  'MovieStarPlanet.WebService.Looks.AMFLookService.GetLooksByOthers': async (args) => {
    const tail = tailArgs(args);



    const ids = asArray(tail[0]);
    const actorId = resolveActorId(Number(ids[0] !== undefined ? ids[0] : tail[0]) || 0);
    await db.seedLooksIfEmpty();
    const r = await db.listLooksForOthers(actorId, tail[3], tail[4]);
    await ensureLookBlobs(r.items);
    return buildLookPage(r);
  },
  'MovieStarPlanet.WebService.Looks.AMFLookService.GetLooksForOthers': async (args) => {
    const tail = tailArgs(args);



    const ids = (Array.isArray(tail[0]) ? tail[0] : [tail[0]])
      .map(Number).filter((n) => Number.isFinite(n) && n > 0);
    const actorId = resolveActorId(ids.length > 0 ? ids[0] : 0);
    await db.seedLooksIfEmpty();
    const r = await db.listLooksCreatedBy(actorId, tail[3], tail[4]);
    await ensureLookBlobs(r.items);
    return buildLookPage(r);
  },
  'MovieStarPlanet.WebService.Looks.AMFLookService.GetLooksCreatedBy': async (args) => {
    const tail = tailArgs(args);
    const ids = (Array.isArray(tail[0]) ? tail[0] : [tail[0]])
      .map(Number).filter((n) => Number.isFinite(n) && n > 0);
    const actorId = resolveActorId(ids.length > 0 ? ids[0] : 0);
    const r = await db.listLooksCreatedBy(actorId, tail[3], tail[4]);
    await ensureLookBlobs(r.items);
    return buildLookPage(r);
  },


  'Website.AmfBlobService.SaveLookData': async (args) => {
    const tail = tailArgs(args);
    const ok = await db.saveLookBlob(tail[1], tail[2]);
    console.log(`[LOOK] blob actor=${tail[0]} lookId=${tail[1]} stored=${ok}`);
    return true;
  },

  'SnapshotService.WebService.AMFBaseWebService.UploadPictureToAWS':
    async (args) => storePictureBytes(args, false),
  'SnapshotService.WebService.AMFBaseWebService.UploadPictureThumbnailToAWS':
    async (args) => storePictureBytes(args, true),


  'MovieStarPlanet.WebService.ImageUpload.AMFImageUpload.UploadImage': async (args) => {
    const tail = tailArgs(args);
    const actorId = resolveActorId(Number(tail[0]) || 0);
    const guid = String(tail[1] || '');
    if (!actorId || !guid) return imageUploadResponse(IMAGE_RESPONSE.MISSING_IMAGE, null);
    if (await remainingUploads(actorId, tail[2] === true) <= 0) {
      return imageUploadResponse(IMAGE_RESPONSE.USED_UPLOADS, null);
    }
    const row = await db.getImageUploadByGuid(guid)
      || await db.createImageUpload(actorId, guid, '', true);
    console.log(`[PHOTO] registered guid=${guid} actor=${actorId} id=${row.imageUploadId}`);
    return imageUploadResponse(IMAGE_RESPONSE.OKAY, row, await photoContext([row], actorId));
  },


  'MovieStarPlanet.WebService.ImageUpload.AMFImageUpload.PollImages': async (args) => {
    const tail = tailArgs(args);
    const ids = asArray(tail[0]).map(Number).filter((n) => Number.isFinite(n) && n > 0);
    const rows = await Promise.all(ids.map((id) => db.getImageUpload(id).catch(() => null)));
    return ids.map((id, i) => typedAmfObject(IMAGE_UPLOAD_POLL_ALIAS, {
      ImageUploadId: id,
      Status: rows[i] ? Number(rows[i].status) : db.IMAGE_STATUS.WAITING,
    }));
  },
  'MovieStarPlanet.WebService.ImageUpload.AMFImageUpload.GetMyUploads': async (args) => {
    const tail = tailArgs(args);
    const actorId = resolveActorId(Number(tail[0]) || 0);
    const r = await db.listImageUploads('mine', actorId, actorId, tail[1], tail[2]);
    return buildImageUploadPage(r, actorId);
  },
  'MovieStarPlanet.WebService.ImageUpload.AMFImageUpload.GetNewUploads': async (args) => {
    const tail = tailArgs(args);
    const viewerId = resolveActorId(Number(tail[0]) || 0);
    const r = await db.listImageUploads('new', viewerId, viewerId, tail[1], tail[2]);
    return buildImageUploadPage(r, viewerId);
  },
  'MovieStarPlanet.WebService.ImageUpload.AMFImageUpload.GetTopUploads': async (args) => {
    const tail = tailArgs(args);
    const viewerId = resolveActorId(Number(tail[0]) || 0);
    const r = await db.listImageUploads('top', viewerId, viewerId, tail[1], tail[2]);
    return buildImageUploadPage(r, viewerId);
  },
  'MovieStarPlanet.WebService.ImageUpload.AMFImageUpload.GetFriendsUploads': async (args) => {
    const tail = tailArgs(args);
    const viewerId = resolveActorId(Number(tail[0]) || 0);
    const r = await db.listImageUploads('friends', viewerId, viewerId, tail[1], tail[2]);
    return buildImageUploadPage(r, viewerId);
  },
  'MovieStarPlanet.WebService.ImageUpload.AMFImageUpload.GetUploadsFromUser': async (args) => {
    const tail = tailArgs(args);



    const owner = resolveActorId(Number(tail[0]) || 0);
    const paged = tail.length === 3;
    const viewerId = resolveActorId(Number(paged ? owner : tail[1]) || 0);
    const r = await db.listImageUploads('mine', owner, viewerId,
      paged ? tail[1] : tail[2], paged ? tail[2] : tail[3]);
    return buildImageUploadPage(r, viewerId);
  },
  'MovieStarPlanet.WebService.ImageUpload.AMFImageUpload.GetMyUploadsForArtbook': async (args) => {
    const tail = tailArgs(args);
    const actorId = resolveActorId(Number(tail[0]) || 0);
    return buildImageUploadList(await db.listImageUploadsForActor(actorId, 50), actorId);
  },
  'MovieStarPlanet.WebService.ImageUpload.AMFImageUpload.GetSingleImage': async (args) => {
    const tail = tailArgs(args);
    const row = await db.getImageUpload(await photoIdFromTail(tail));
    if (!row) return imageUploadResponse(IMAGE_RESPONSE.MISSING_IMAGE, null);

    const viewerId = await actingActorId(args, [tail[1], tail[0]]);
    return imageUploadResponse(IMAGE_RESPONSE.OKAY, row, await photoContext([row], viewerId));
  },
  'MovieStarPlanet.WebService.ImageUpload.AMFImageUpload.GetSingleImageModerator': async (args) => {
    const tail = tailArgs(args);
    const row = await db.getImageUpload(tail[0]);
    if (!row) return imageUploadResponse(IMAGE_RESPONSE.MISSING_IMAGE, null);
    return imageUploadResponse(IMAGE_RESPONSE.OKAY, row, await photoContext([row], row.actorId));
  },
  'MovieStarPlanet.WebService.ImageUpload.AMFImageUpload.GetRemainingUploadCount': async (args) => {
    const tail = tailArgs(args);
    const actorId = resolveActorId(Number(tail[0]) || 0);
    return remainingUploads(actorId, tail[1] === true);
  },
  'MovieStarPlanet.WebService.ImageUpload.AMFImageUpload.AddView': async (args) => {
    const tail = tailArgs(args);
    const id = await photoIdFromTail(tail);
    if (id) await db.addImageUploadView(id);
    return true;
  },
  'MovieStarPlanet.WebService.ImageUpload.AMFImageUpload.LikeImage': async (args) => {
    const tail = tailArgs(args);
    const id = await photoIdFromTail(tail);
    const viewerId = await actingActorId(args, id ? [tail[0], tail[1]] : []);
    if (!id || !viewerId) return imageUploadResponse(IMAGE_RESPONSE.CANT_LIKE, null);
    const liked = await db.likeImageUpload(id, viewerId);
    if (!liked) return imageUploadResponse(IMAGE_RESPONSE.CANT_LIKE, null);
    const row = await db.getImageUpload(id);
    return imageUploadResponse(IMAGE_RESPONSE.OKAY, row, await photoContext([row], viewerId));
  },
  'MovieStarPlanet.WebService.ImageUpload.AMFImageUpload.DeleteImage': async (args) => {
    const tail = tailArgs(args);
    const id = await photoIdFromTail(tail);
    const row = id ? await db.getImageUpload(id) : null;
    if (!row) return imageUploadResponse(IMAGE_RESPONSE.MISSING_IMAGE, null);
    const viewerId = await actingActorId(args, [row.actorId]);
    if (viewerId && viewerId !== Number(row.actorId)) {
      return imageUploadResponse(IMAGE_RESPONSE.EXCEPTION, null);
    }
    await db.deleteImageUpload(id, row.actorId);
    return imageUploadResponse(IMAGE_RESPONSE.OKAY, null, null);
  },
  'MovieStarPlanet.WebService.ImageUpload.AMFImageUpload.EditHeadline': async (args) => {
    const tail = tailArgs(args);
    const row = await db.getImageUpload(tail[0]);
    if (!row) return imageUploadResponse(IMAGE_RESPONSE.MISSING_IMAGE, null);
    await db.editImageUploadHeadline(row.imageUploadId, String(tail[1] || ''));
    const edited = await db.getImageUpload(row.imageUploadId);

    const viewerId = await actingActorId(args, [tail[3], row.actorId]);
    return imageUploadResponse(IMAGE_RESPONSE.OKAY, edited, await photoContext([edited], viewerId));
  },


  'MovieStarPlanet.WebService.ImageUpload.AMFImageUpload.EditStatusMod': async (args) => {
    const tail = tailArgs(args);
    const status = Number(tail[1]);
    if (!Object.values(db.IMAGE_STATUS).includes(status)) {
      return imageUploadResponse(IMAGE_RESPONSE.INVALID_STATUS, null);
    }
    if (!(await db.setImageUploadStatus(tail[0], status))) {
      return imageUploadResponse(IMAGE_RESPONSE.MISSING_IMAGE, null);
    }
    const row = await db.getImageUpload(tail[0]);
    return imageUploadResponse(IMAGE_RESPONSE.OKAY, row, await photoContext([row], row.actorId));
  },
  'MovieStarPlanet.WebService.ImageUpload.AMFImageUpload.EditHeadlineMod': async (args) => {
    const tail = tailArgs(args);
    const row = await db.getImageUpload(tail[1]);
    if (!row) return imageUploadResponse(IMAGE_RESPONSE.MISSING_IMAGE, null);
    await db.editImageUploadHeadline(row.imageUploadId, String(tail[0] || ''));
    const edited = await db.getImageUpload(row.imageUploadId);
    return imageUploadResponse(IMAGE_RESPONSE.OKAY, edited, await photoContext([edited], edited.actorId));
  },
  'MovieStarPlanet.WebService.ImageUpload.AMFImageUpload.GetModSearch': async (args) => {
    const tail = tailArgs(args);
    const r = await db.listImageUploads('all', 0, 0, tail[1], tail[2], String(tail[0] || ''));
    return buildImageUploadPage(r, 0);
  },
  'MovieStarPlanet.WebService.ImageUpload.AMFImageUpload.SearchFriendsUploads': async (args) => {
    const tail = tailArgs(args);
    const viewerId = resolveActorId(Number(tail[0]) || 0);
    const r = await db.listImageUploads('friends', viewerId, viewerId, tail[2], tail[3],
      String(tail[1] || ''));
    return buildImageUploadPage(r, viewerId);
  },


  'MovieStarPlanet.WebService.ImageUpload.AMFImageUpload.PurchaseUpload': async () =>
    imageUploadResponse(IMAGE_RESPONSE.OKAY, null, null),
  'MovieStarPlanet.WebService.ImageUpload.AMFImageUpload.SetPhotoUploadRulesAccepted':
    async () => true,




  'MovieStarPlanet.WebService.PiggyBank.AMFPiggyBankService.GetPiggyBank': async (args) => {
    const ticket = args && args[0] && args[0].Ticket;
    const actorId = ticket ? await db.findActorIdByTicket(ticket) : 0;
    if (!actorId) return { Code: 0, Data: { StarCoins: 0, Fame: 0, Diamonds: 0 } };




    const bank = await db.getPiggyBank(actorId);
    gwTrace(`GetPiggyBank actor=${actorId} sc=${bank.starCoins} fame=${bank.fame} dia=${bank.diamonds}`);
    return {
      Code: 0,
      Data: {
        StarCoins: bank.starCoins,
        Fame: bank.fame,
        Diamonds: bank.diamonds,
      },
    };
  },




  'MovieStarPlanet.WebService.PiggyBank.AMFPiggyBankService.DestroyPiggyBank': async (args) => {
    const ticket = args && args[0] && args[0].Ticket;
    const actorId = ticket ? await db.findActorIdByTicket(ticket) : 0;
    if (!actorId) return { Code: -1, Description: 'NO_ACTOR', Data: null };
    const moved = await db.drainPiggyBank(actorId);
    console.log(`[PIGGY] actor=${actorId} emptied -> sc=${moved.starCoins} diamonds=${moved.diamonds} fame=${moved.fame}`);
    gwTrace(`DestroyPiggyBank actor=${actorId} moved=${JSON.stringify(moved)}`);
    return { Code: 0, Description: '', Data: moved };
  },


  'MovieStarPlanet.WebService.PiggyBank.AMFPiggyBankService.CanDestroyPiggyBank': async (args) => {
    const ticket = args && args[0] && args[0].Ticket;
    const actorId = ticket ? await db.findActorIdByTicket(ticket) : 0;
    if (!actorId) return { Code: 0, Data: false };
    const bank = await db.getPiggyBank(actorId);
    const can = bank.starCoins > 0 || bank.diamonds > 0 || bank.fame > 0;
    return { Code: 0, Data: can };
  },


  'MovieStarPlanet.WebService.ActorService.AMFActorServiceForWeb.GetLevelUpGiftChoices': async () => [],











  'MovieStarPlanet.WebService.ActorService.AMFActorServiceForWeb.GetLevelUpGiftSelects': async (args) => {
    const tail = tailArgs(args);
    const actorId = Number(tail[0]);
    const account = await db.findAccountByActorId(actorId);
    if (!account) return [];



    const level = Math.max(2, Number(account.level) || 0, db.levelForFame(Number(account.fame) || 0));
    const granted = await db.getLevelGiftsGranted(actorId);
    const pool = giftPoolIds();
    if (pool.length === 0) return [];
    const selects = [];
    for (let lv = 2; lv <= level; lv++) {
      if (granted.includes(lv)) continue;
      const opts = [0, 1, 2].map((k) => CLOTHES_CATALOG[pool[(lv + k) % pool.length]]);
      selects.push({
        LevelUpGiftSelectId: lv,
        ActorId: actorId,
        ActorLevel: lv,
        LevelUpGift: { Cloth: opts[0] },
        LevelUpGift1: { Cloth: opts[1] },
        LevelUpGift2: { Cloth: opts[2] },
      });
    }
    return selects;
  },





  'MovieStarPlanet.WebService.ActorService.AMFActorServiceForWeb.SaveLevelUpGiftSelect': async (args) => {
    const tail = tailArgs(args);
    const actorId = Number(tail[0]);
    const actorLevel = Number(tail[1]);
    const choice = Number(tail[2]);
    const pool = giftPoolIds();
    if (!Number.isSafeInteger(actorId) || !Number.isSafeInteger(actorLevel)
      || !(choice >= 1 && choice <= 3) || pool.length === 0) {
      return { Code: -1, Description: '' };
    }
    const granted = await db.getLevelGiftsGranted(actorId);
    if (granted.includes(actorLevel)) return { Code: -1, Description: '' };
    const id = pool[(actorLevel + (choice - 1)) % pool.length];
    if (!CLOTHES_CATALOG[id]) return { Code: -1, Description: '' };
    await db.addClothes(actorId, [id]);
    await db.addLevelGiftGranted(actorId, actorLevel);
    console.log(`[ECONOMY] levelgift actor=${actorId} level=${actorLevel} choice=${choice} item=${id}`);
    return { Code: 0, Description: '' };
  },









  'MovieStarPlanet.WebService.User.AMFUserServiceWeb.IsCommunicationAllowedWith': async (args) => {
    const tail = tailArgs(args);
    const otherActorId = Number(tail[1]) || 0;


    return serviceResultDataHash(true, '', 0, otherActorId);
  },










  'MovieStarPlanet.WebService.Profile.AMFProfileService.PostToWall': async (args) => {
    const tail = tailArgs(args);
    const wallActorId = Number(tail[0]) || 0;
    const actorId = Number(tail[1]) || 0;
    const message = String(tail[2] || '');
    const created = tail[5] instanceof Date ? tail[5] : new Date();
    if (!wallActorId || !actorId || !message) return 0;
    await db.addWallPost(wallActorId, actorId, message, created.toISOString());
    if (wallActorId === actorId) {
      const me = await db.findAccountByActorId(actorId);
      await db.updateMood(actorId, {
        moodText: message,


        moodFigure: (me && me.mood_figure) || '',
        moodFace: (me && me.mood_face) || 'neutral',
        moodMouth: (me && me.mood_mouth) || 'none',
      });
    }
    console.log(`[WALL] post wall=${wallActorId} by=${actorId} chars=${message.length}`);
    return 1;
  },














  'MovieStarPlanet.WebService.Profile.AMFProfileService.GetWallPosts': async (args) => {
    const tail = tailArgs(args);
    const wallActorId = resolveActorId(Number(tail[0]) || 0);
    const pageIndex = Math.max(0, Number(tail[1]) || 0);
    const pageSize = Math.max(1, Number(tail[2]) || 10);
    if (!wallActorId) {
      return typedAmfObject('MovieStarPlanet.WebService.Profile.ProfileService+PagedWallPostList', {
        totalRecords: 0, pageindex: pageIndex, pagesize: pageSize, items: [],
      });
    }


    const { rows } = await db.listWallPosts(wallActorId, 0, Math.max(pageSize, 10) * 5);
    const guests = rows.filter((r) => Number(r.actorId) !== wallActorId);
    const total = guests.length;
    const page = guests.slice(pageIndex * pageSize, pageIndex * pageSize + pageSize);
    const wallActor = await db.findAccountByActorId(wallActorId);
    const items = [];
    for (const r of page) {
      const author = await db.findAccountByActorId(r.actorId);
      items.push(typedAmfObject('MovieStarPlanet.WebService.Profile.WallPostItem', {
        WallPostId: Number(r.wallPostId) || 0,
        WallActorId: Number(r.wallActorId),
        WallActorName: String((wallActor && wallActor.username) || ''),
        PostActorId: Number(r.actorId),
        PostActorName: String((author && author.username) || ''),
        Message: String(r.message || ''),
        CreatedDate: r.createdAt ? new Date(r.createdAt) : new Date(),
        Likes: Number(r.likes) || 0,
        Comments: 0,
        WallActorMembershipTimeoutDate: wallActor && wallActor.membership_timeout
          ? new Date(wallActor.membership_timeout) : new Date(0),
        PostActorMembershipTimeoutDate: author && author.membership_timeout
          ? new Date(author.membership_timeout) : new Date(0),
        WallActorVipTier: wallActor && Number.isFinite(Number(wallActor.vip_tier)) ? Number(wallActor.vip_tier) : -1,
        PostActorVipTier: author && Number.isFinite(Number(author.vip_tier)) ? Number(author.vip_tier) : -1,
        IsBrag: false,
        MessageWhitelisted: '',
        MessageBlacklisted: '',
      }));
    }
    console.log(`[WALL] GetWallPosts wall=${wallActorId} page=${pageIndex} size=${pageSize} -> ${items.length}/${total}`);
    return typedAmfObject('MovieStarPlanet.WebService.Profile.ProfileService+PagedWallPostList', {
      totalRecords: total,
      pageindex: pageIndex,
      pagesize: pageSize,
      items,
    });
  },













  'MovieStarPlanet.WebService.Profile.AMFProfileService.loadActorRoom': async (args) => {
    const tail = tailArgs(args);
    const actorId = resolveActorId(Number(tail[0]) || 0);
    const account = actorId ? await db.findAccountByActorId(actorId) : null;
    const date = (value) => {
      const t = Date.parse(value);
      return Number.isFinite(t) ? new Date(t) : new Date(0);
    };
    let friendCount = 0;
    try { friendCount = await db.countFriends(actorId); } catch { friendCount = 0; }
    return {
      hasLiked: 0,
      actorRoom: typedAmfObject('MovieStarPlanet.DBML.ActorRoom', {
        ActorId: actorId,
        Name: String((account && account.username) || ''),
        Level: account ? Math.max(1, Number(account.level) || 1, db.levelForFame(account.fame)) : 1,
        SkinSWF: String((account && account.skin_swf) || 'femaleskin'),
        Money: account ? Number(account.money) || 0 : 0,
        Fortune: account ? Number(account.money) || 0 : 0,
        FriendCount: friendCount,
        FriendCountVIP: account ? Number(account.friend_count_vip) || 0 : 0,
        ProfileText: account ? String(account.mood_text || '') : '',
        Created: date(account && account.created_at),
        LastLogin: date(account && account.last_login),
        ProfileDisplays: account ? Number(account.profile_views) || 0 : 0,
        FavoriteMovie: '',
        FavoriteActor: '',
        FavoriteActress: '',
        FavoriteSinger: '',
        FavoriteSong: '',
        Wallpaper: (account && account.wallpaper) || ROOM_WALLPAPER_TILES.join(':'),
        Floor: (account && account.floor) || ROOM_FLOOR_TILES.join(':'),
        ValueOfGiftsGiven: 0,
        ValueOfGiftsReceived: 0,
        NumberOfGiftsReceived: 0,
        NumberOfGiftsGiven: 0,
        NumberOfAutographsGiven: account ? Number(account.autographs_given) || 0 : 0,
        NumberOfAutographsReceived: account ? Number(account.autographs_received) || 0 : 0,
        BoyfriendId: 0,
        BoyfriendStatus: 0,
        MembershipTimeoutDate: date(account && account.membership_timeout),
        TotalVipDays: account ? Number(account.total_vip_days) || 0 : 0,
        RoomLikes: 0,
        BoyFriend: null,
      }),
    };
  },





















  'MovieStarPlanet.WebService.Activity.AMFActivityService.GetActivitiesByType': async (args) => {
    const tail = tailArgs(args);
    const nums = (Array.isArray(tail) ? tail : []).filter((v) => typeof v === 'number' && Number.isFinite(v));
    const actorId = resolveActorId(nums.length ? nums[0] : 0);
    const activityType = nums.length > 1 ? nums[1] : -1;





    const pageIndex = nums.length >= 2 ? Math.max(0, nums[nums.length - 2]) : 0;
    const pageSize = nums.length >= 2 ? Math.max(1, nums[nums.length - 1]) : 10;
    const items = await buildActivityFeed(actorId, activityType);
    const slice = items.slice(pageIndex * pageSize, pageIndex * pageSize + pageSize);
    console.log(`[ACTIVITY] GetActivitiesByType actor=${actorId} type=${activityType} -> ${slice.length}/${items.length}`);
    return typedAmfObject('MovieStarPlanet.Model.Activity.ValueObjects.PagedActivityList', {
      totalRecords: items.length,
      pageindex: pageIndex,
      pagesize: pageSize,
      items: slice,
    });
  },



  'MovieStarPlanet.WebService.Activity.AMFActivityService.CreateActivity': async () => true,


  'MovieStarPlanet.WebService.NotificationCenter.AMFNotificationCenterService.GetNotificationsWithImageGuid': async (args) => {
    const nums = tailArgs(args).filter((v) => typeof v === 'number' && Number.isFinite(v));












    const actorId = resolveActorId(nums.length ? nums[0] : 0);
    const ncItems = [];
    try {
      for (const row of await db.summarizeNotifications(actorId)) {
        ncItems.push({
          ContentType: row.type,
          HighestRatedEntityId: String(row.giverActorId || 0),
          Score: row.count,
          FameAmount: row.fame,
          StarCoinAmount: 0,
          Bonus: row.bonus,
        });
      }
    } catch (e) { gwTrace('GetNotifications ERROR ' + e.message); }
    gwTrace(`GetNotificationsWithImageGuid nums=${JSON.stringify(nums)} actor=${actorId} items=${ncItems.length} ${JSON.stringify(ncItems)}`);




    return typedAmfObject('MovieStarPlanet.WebService.AmfServiceResultData', {
      Code: 0,
      Description: '',
      Data: typedAmfObject('flex.messaging.io.ArrayCollection', { source: ncItems }),
    });
  },






  'MovieStarPlanet.WebService.NotificationCenter.AMFNotificationCenterService.GetThirdPatyAppNotifications': async (args) => {
    const nums = tailArgs(args).filter((v) => typeof v === 'number' && Number.isFinite(v));
    const actorId = resolveActorId(nums.length ? nums[0] : 0);
    const ncItems = [];
    try {

      for (const row of await db.summarizeNotifications(actorId)) {
        ncItems.push({
          ContentType: row.type,
          HighestRatedEntityId: String(row.giverActorId || 0),
          Score: row.count,
          FameAmount: row.fame,
          StarCoinAmount: 0,
          Bonus: row.bonus,
        });
      }
    } catch (e) {  }
    console.log(`[NOTIF] GetThirdPatyAppNotifications actor=${actorId} -> ${ncItems.length} entries`);
    gwTrace(`GetThirdPatyAppNotifications actor=${actorId} items=${ncItems.length}`);

    return typedAmfObject('MovieStarPlanet.WebService.AmfServiceResultData', {
      Code: 0,
      Description: '',
      Data: typedAmfObject('flex.messaging.io.ArrayCollection', { source: ncItems }),
    });
  },

  'MovieStarPlanet.WebService.NotificationCenter.AMFNotificationCenterService.GetThirdPartAppNotifications': async (args, req) => {
    const handler = OPERATIONS['MovieStarPlanet.WebService.NotificationCenter.AMFNotificationCenterService.GetThirdPatyAppNotifications'];
    return handler ? handler(args, req) : null;
  },







  'MovieStarPlanet.WebService.NotificationCenter.AMFNotificationCenterService.ClaimBonus': async (args) => {
    const tail = tailArgs(args);
    const nums = tail.filter((v) => typeof v === 'number' && Number.isFinite(v));
    const actorId = resolveActorId(nums.length ? nums[0] : 0);
    const requested = [];
    for (const v of tail.slice(1)) {
      if (Array.isArray(v)) requested.push(...v);
      else if (v && typeof v === 'object') requested.push(...Object.values(v));
    }
    const types = requested.map(Number).filter((n) => Number.isInteger(n));
    let paid = { count: 0, fame: 0 };
    try {
      paid = await db.claimNotificationBonuses(actorId, types);
      if (paid.fame > 0) await db.addFame(actorId, paid.fame);
    } catch (e) { gwTrace('ClaimBonus ERROR ' + e.message); }
    console.log(`[NOTIF] ClaimBonus actor=${actorId} types=${JSON.stringify(types)} records=${paid.count} fame=+${paid.fame}`);
    gwTrace(`ClaimBonus actor=${actorId} types=${JSON.stringify(types)} records=${paid.count} fame=${paid.fame}`);
    return typedAmfObject('MovieStarPlanet.WebService.AmfServiceResultData', {
      Code: 0,
      Description: '',
      Data: true,
    });
  },




  'MovieStarPlanet.WebService.MovieStar.AMFMovieStarService.loadMovieStarFlat': async (args, req) => {
    const handler = OPERATIONS['MovieStarPlanet.WebService.MovieStar.AMFMovieStarService.LoadMovieStarFlat'];
    return handler ? handler(args, req) : null;
  },







  'MovieStarPlanet.WebService.Video.AMFVideoService.GetPagedVideoListObjectsByAddTime': async (args) => {
    const tail = tailArgs(args);
    const size = Math.max(1, Number(tail[2]) || 50);
    return typedAmfObject('MovieStarPlanet.WebService.Video.PagedExternalVideos', {
      totalRecords: 0,
      pageindex: Number(tail[1]) || 0,
      pagesize: size,
      items: [],
    });
  },



  'MovieStarPlanet.WebService.Common.AMFCommonWebService.GetPlaylistExternalRef': async () => '',



  'MovieStarPlanet.WebService.User.AMFUserServiceWeb.LogInput': async () => 0,
  'MovieStarPlanet.WebService.User.AMFUserServiceWeb.logInput': async () => 0,





  'MovieStarPlanet.WebService.Common.AMFCommonWebService.SaveRoom': async (args) => {
    const tail = tailArgs(args);
    const actorId = resolveActorId(Number(tail[0]) || 0);
    if (!actorId) return 0;
    await db.saveRoomLayout(actorId, tail[1], tail[2]);
    console.log(`[ROOM] save actor=${actorId} wallpaper=${String(tail[1] || '').slice(0, 48)} floor=${String(tail[2] || '').slice(0, 48)}`);
    return 0;
  },





  'MovieStarPlanet.WebService.Common.AMFCommonWebService.LikeAdd': async (args) => {
    const tail = tailArgs(args);
    const entityType = String(tail[0] || '').toLowerCase();
    const entityId = resolveActorId(Number(tail[1]) || 0);
    const actorId = Number(tail[2]) || 0;
    const ownerId = Number(tail[3]) || 0;
    if (!entityId || !actorId) return { liked: false, fameEarned: 0 };



    if (ownerId && ownerId === actorId) return { liked: false, fameEarned: 0 };
    if (entityType === 'wallpost') {
      if (await db.isBlockedEither(actorId, ownerId)) return { liked: false, fameEarned: 0 };
      const r = await db.likeWallPost(entityId, actorId);
      console.log(`[LIKE] wallpost=${entityId} by=${actorId} owner=${ownerId}: ${r.likes}`);
      return { liked: r.liked, fameEarned: 0 };
    }
    if (entityType === 'photo' || entityType === 'picture' || entityType === 'imageupload') {
      const r = await db.likeImageUpload(entityId, actorId);
      return { liked: !!(r && r.liked), fameEarned: 0 };
    }
    if (entityType === 'scrapblog' || entityType === 'artbook') {
      const r = await db.likeScrapBlog(ownerId || actorId, entityId);
      return { liked: !!(r && r.liked), fameEarned: 0 };
    }



    return { liked: true, fameEarned: 0 };
  },









  'MovieStarPlanet.WebService.User.AMFUserServiceWeb.GetEntityComments': async (args) => {
    const tail = tailArgs(args);
    const entityType = String(tail[0] || '').toLowerCase();
    const entityId = Number(tail[1]) || 0;
    const page = Math.max(0, Number(tail[2]) || 0);
    const size = Math.max(1, Number(tail[3]) || 10);
    const { total, items } = await db.listEntityComments(entityType, entityId, page, size);
    return typedAmfObject('MovieStarPlanet.WebService.WebService+PagedEntityCommentList', {
      totalRecords: total,
      pageindex: page,
      pagesize: size,
      items: await Promise.all(items.map(buildEntityCommentRow)),
    });
  },
  'MovieStarPlanet.WebService.User.AMFUserServiceWeb.CommentEntity': async (args) => {
    const sent = tailArgs(args)[0] || {};
    const entityId = Number(sent.EntityId) || 0;
    const text = String(sent.Comment || '').trim();
    const actorId = resolveActorId(Number(sent.ActorId) || 0);
    if (!entityId || !actorId || !text) return { saved: false, entityCommentId: 0 };
    const row = await db.addEntityComment(
      ENTITY_TYPE_NAME[Number(sent.EntityType)] || String(sent.EntityType || ''), entityId, actorId, text);
    console.log(`[COMMENT] ${row.entityType}=${entityId} by=${actorId} id=${row.entityCommentId}`);
    return { saved: true, entityCommentId: row.entityCommentId };
  },



  'MovieStarPlanet.WebService.User.AMFUserServiceWeb.EntityCommentDelete': async (args) => {
    const [entityCommentId, actorId] = tailArgs(args);
    const done = await db.deleteEntityComment(Number(entityCommentId) || 0, resolveActorId(Number(actorId)));
    console.log(`[COMMENT] delete ${entityCommentId} by ${actorId}: ${done}`);
    return done;
  },











    'MovieStarPlanet.WebService.ActorService.AMFActorServiceForWeb.getWallActivitiesForActor': async (args) => {
      const tail = tailArgs(args);
      const actorId = resolveActorId(tail[0]);
      const activityType = Number(tail[1]);
      const pageIndex = Math.max(0, Number(tail[2]) || 0);
      const pageSize = Math.max(1, Number(tail[3]) || 50);
      if (!actorId) return { totalRecords: 0, items: [] };
      const wantAll = !Number.isFinite(activityType) || activityType === ACTIVITY_TYPE.ALL;
      if (wantAll) {
        const feed = await buildActivityFeed(actorId, ACTIVITY_TYPE.ALL);
        const mine = feed
          .filter((a) => Number(a && a.ActorId) === actorId)
          .sort((x, y) => new Date(y._Date) - new Date(x._Date));
        return {
          totalRecords: mine.length,
          items: mine.slice(pageIndex * pageSize, pageIndex * pageSize + pageSize),
        };
      }
      if (activityType !== ACTIVITY_TYPE.WALLPOST && activityType !== ACTIVITY_TYPE.WALLPOSTFRIEND) {
        return { totalRecords: 0, items: [] };
      }
      let page = { rows: [], total: 0 };
      try {
        page = await db.listWallPosts(actorId, pageIndex, pageSize);
      } catch (e) {
        console.log(`[WALL] list failed for ${actorId}: ${e.message}`);
        return { totalRecords: 0, items: [] };
      }


      const cache = new Map();
      const load = async (id) => {
        const key = Number(id) || 0;
        if (!cache.has(key)) cache.set(key, await db.findAccountByActorId(key));
        return cache.get(key);
      };
      const items = [];
      for (const post of page.rows) {
        const wallAuthor = await load(post.wallActorId);
        const poster = await load(post.actorId);
        if (!wallAuthor && !poster) continue;
        items.push(buildWallPostActivity(post, wallAuthor, poster));
      }
      return { totalRecords: Number(page.total) || 0, items };
    },


  'MovieStarPlanet.WebService.ActorService.AMFActorServiceForWeb.SearchActorByName': async (args) => {
    const tail = args.length > 1 ? args.slice(1) : args;
    const rows = await db.findAccountsByName(tail[1], tail[0]);




    const anchorId = (id) => (id === 586684 ? 3 : id === 288826 ? 4 : id);





    return rows.map((r) => typedAmfObject('MovieStarPlanet.WebService.WebService+ActorBrowseItem', {
      ActorId: anchorId(r.ActorId),
      Name: r.Name,
      Level: r.Level,
      Status: r.Status,
      VipTier: r.VipTier,
      MembershipTimeoutDate: null,
    }));
  },







  'MovieStarPlanet.WebService.Bonster.AMFBonsterService.GetBonsterListByActor': async (args) => {
    const tail = tailArgs(args);
    const actorId = Number(tail[0]);
    if (!actorId) return [];
    const rows = await bonsterRowsForActor(actorId, tail[2] === true);



    console.log(`[BONSTER] list actor=${actorId} ${bonsterDrawSummary(rows)}`);
    return rows;
  },








  'MovieStarPlanet.WebService.Bonster.AMFBonsterService.GetBonsterById': async (args) => {
    const relId = Number(args[0]);
    if (!Number.isSafeInteger(relId) || relId <= 0) return null;
    const row = await bonsterRow(relId);
    console.log(`[BONSTER] one rel=${relId} ${row ? bonsterDrawSummary([row]) : 'no such pet'}`);
    return row;
  },






  'MovieStarPlanet.WebService.Bonster.AMFBonsterService.HatchBonster': async (args) => {
    const t = tailArgs(args);
    const relId = Number(t[0]);
    const actorId = Number(t[1]);
    const doc = await db.getActorBonster(relId);
    if (!doc || Number(doc.actorId) !== actorId) return -1;
    if (Number(doc.evolutionStage) !== 0) return 0;


    const now = new Date();
    await db.updateActorBonster(relId, {
      evolutionStage: 1, washPoints: 50, foodPoints: 100, playPoints: 100,
      lastFeedTime: now, lastWashTime: now, lastPlayTime: now,
    });
    console.log(`[BONSTER] hatched rel=${relId} actor=${actorId}`);
    return 0;
  },





  'MovieStarPlanet.WebService.Bonster.AMFBonsterService.FeedBonster': async (args) => {
    const catalog = await getBonsterCatalog();
    const t = tailArgs(args);
    const doc = await db.getActorBonster(Number(t[0]));
    if (!doc || Number(doc.actorId) !== Number(t[2])) return bonsterInteraction(null, catalog, -1);
    if (Number(doc.evolutionStage) === 0) return bonsterInteraction(doc, catalog, -1);
    const gained = 25;
    const experience = (Number(doc.experience) || 0) + gained;
    const level = Math.max(Number(doc.level) || 1, Math.floor(experience / BONSTER_EXP_PER_LEVEL) + 1);
    const updated = await db.updateActorBonster(Number(t[0]), {
      experience, level,
      foodPoints: Math.min(100, (Number(doc.foodPoints) || 0) + gained),
      lastFeedTime: new Date(),
    });
    return bonsterInteraction(updated, catalog);
  },
  'MovieStarPlanet.WebService.Bonster.AMFBonsterService.PlayWithBonster': async (args) => {
    const catalog = await getBonsterCatalog();
    const t = tailArgs(args);
    const relId = Number(t[0]);
    const doc = await db.getActorBonster(relId);
    if (!doc || Number(doc.actorId) !== Number(t[2])) return bonsterInteraction(null, catalog, -1);
    if (Number(doc.evolutionStage) === 0) return bonsterInteraction(doc, catalog, -1);


    const updated = await db.updateActorBonster(relId, {
      playPoints: Math.max(0, Math.min(100, Number(t[1]) || 0)),
      lastPlayTime: new Date(),
    });
    return bonsterInteraction(updated, catalog);
  },
  'MovieStarPlanet.WebService.Bonster.AMFBonsterService.WashBonster': async (args) => {
    const catalog = await getBonsterCatalog();
    const t = tailArgs(args);
    const relId = Number(t[0]);
    const doc = await db.getActorBonster(relId);
    if (!doc || Number(doc.actorId) !== Number(t[2])) return bonsterInteraction(null, catalog, -1);
    if (Number(doc.evolutionStage) === 0) return bonsterInteraction(doc, catalog, -1);
    const updated = await db.updateActorBonster(relId, {
      washPoints: Math.max(0, Math.min(100, Number(t[1]) || 0)),
      lastWashTime: new Date(),
    });
    return bonsterInteraction(updated, catalog);
  },



  'MovieStarPlanet.WebService.Bonster.AMFBonsterService.RenameBonster': async (args) => {
    const t = tailArgs(args);
    const doc = await db.getActorBonster(Number(t[0]));
    if (!doc || Number(doc.actorId) !== Number(t[2])) return -1;
    const name = String(t[1] || '').trim().slice(0, 20);
    if (!name) return -1;
    await db.updateActorBonster(Number(t[0]), { name });
    return 0;
  },
  'MovieStarPlanet.WebService.Bonster.AMFBonsterService.DeleteBonsterName': async (args) => {
    const doc = await db.getActorBonster(Number(tailArgs(args)[0]));
    if (!doc) return -1;
    await db.updateActorBonster(Number(doc.actorBonsterRelId), { name: '' });
    return 0;
  },





  'MovieStarPlanet.WebService.Bonster.AMFBonsterService.PetFriendBonster': async (args) => {
    const t = tailArgs(args);
    const petter = Number(t[0]);
    const doc = await db.getActorBonster(Number(t[1]));
    if (!doc || Number(doc.actorId) === petter) return 0;
    if (Number(doc.evolutionStage) === 0) return 0;
    const key = `${petter}:${doc.actorBonsterRelId}`;
    const last = petRewardsAt.get(key) || 0;
    if (Date.now() - last < BONSTER_PET_REWARD_WINDOW_MS) return 0;
    petRewardsAt.set(key, Date.now());
    await db.addMoney(petter, BONSTER_PET_REWARD_SC);
    return BONSTER_PET_REWARD_SC;
  },






  'MovieStarPlanet.WebService.Bonster.AMFBonsterService.InstantEvolveBonster': async (args) => {
    const catalog = await getBonsterCatalog();
    const t = tailArgs(args);
    const relId = Number(t[1]);
    const doc = await db.getActorBonster(relId);
    if (!doc || Number(doc.actorId) !== Number(t[0])) return bonsterInteraction(null, catalog, -1);
    const item = catalog.byId.get(Number(doc.bonsterId));
    if (!item) return bonsterInteraction(doc, catalog, -1);
    const target = Math.min(bonsterDrawnStage(doc, item.maxStage) + 1, item.maxStage);


    const stageLevel = target >= 3 ? 24 : target >= 2 ? 12 : 1;
    const experience = Math.max(Number(doc.experience) || 0, (stageLevel - 1) * BONSTER_EXP_PER_LEVEL);
    const level = Math.max(Number(doc.level) || 1, stageLevel,
      Math.floor(experience / BONSTER_EXP_PER_LEVEL) + 1);
    const updated = await db.updateActorBonster(relId, {
      evolutionStage: target,
      level,
      experience,
    });
    return bonsterInteraction(updated, catalog);
  },





  'MovieStarPlanet.WebService.Bonster.AMFBonsterService.SaveNewAndOldPetsPositionsInMyRoom': async (args) => {
    const catalog = await getBonsterCatalog();
    const t = tailArgs(args);
    const actorId = Number(t[0]);
    for (const loc of asArray(t[1])) {
      const relId = Number(loc && loc.ActorBonsterRelId);
      const doc = await db.getActorBonster(relId);
      if (!doc || Number(doc.actorId) !== actorId) continue;
      await db.updateActorBonster(relId, {
        myRoomX: Number(loc.MyRoomX) || 0,
        myRoomY: Number(loc.MyRoomY) || 0,
        isInMyRoom: loc.IsInMyRoom === true,
      });
    }



    for (const loc of asArray(t[2])) {
      const relId = Number(loc && loc.actorClickItemRelId);
      if (!Number.isSafeInteger(relId) || relId <= 0) continue;
      const rel = await db.getActorClickItem(relId);
      if (!rel || Number(rel.actorId) !== actorId) continue;
      await db.updateActorClickItem(relId, {
        x: Number(loc.x) || 0, y: Number(loc.y) || 0,
      });
    }



    return bonsterInteraction(null, catalog);
  },





  'MovieStarPlanet.WebService.Bonster.AMFBonsterService.GetBonsterAnimations': async (args) => {
    const t = tailArgs(args);
    const catalog = await getBonsterCatalog();
    const doc = await db.getActorBonster(Number(t[0]));
    const item = doc ? catalog.byId.get(Number(doc.bonsterId)) : null;
    const template = item
      ? catalog.templates.find((tpl) => tpl.BonsterTemplateId === item.templateId) : null;
    const list = template && Array.isArray(template.BonsterAnimations) ? template.BonsterAnimations : [];
    return typedAmfObject('MovieStarPlanet.WebService.Bonster.AnimationList', { list });
  },
  'MovieStarPlanet.WebService.Bonster.AMFBonsterService.AnimationUsed': async () => 0,
  'MovieStarPlanet.WebService.Bonster.AMFBonsterService.CheckInBonsterAtPetHotel': async (args) => {
    const t = tailArgs(args);
    const relId = Number(t[0]);
    const doc = await db.getActorBonster(relId);
    if (!doc || Number(doc.actorId) !== Number(t[2])) return -1;
    const days = Math.max(1, Number(t[1]) || 1);
    await db.updateActorBonster(relId, {
      atHotelUntil: new Date(Date.now() + days * 86400000), isInMyRoom: false,
    });
    return 0;
  },
  'MovieStarPlanet.WebService.Bonster.AMFBonsterService.CheckOutBonsterFromPetHotel': async (args) => {
    const t = tailArgs(args);
    const relId = Number(t[0]);
    const doc = await db.getActorBonster(relId);
    if (!doc || Number(doc.actorId) !== Number(t[1])) return -1;
    await db.updateActorBonster(relId, { atHotelUntil: new Date(0) });
    return 0;
  },







  'MovieStarPlanet.WebService.NotificationCenter.AMFNotificationCenterService.GetNotificationCount': async (args) => {
    const tail = tailArgs(args);
    const actorId = Number(tail[0]);
    try {
      const { friendRequests, specialRequests } = await db.getPendingTodos(actorId);
      const magazine = await db.summarizeNotifications(actorId);


      return friendRequests.length + specialRequests.length
        + magazine.filter((row) => row.bonus > 0).length;
    } catch { return 0; }
  },






  'MovieStarPlanet.WebService.Friendships.AMFFriendshipService.GetProfileTodosCount': async (args) => {
    const tail = tailArgs(args);
    try {
      const { friendRequests, specialRequests } = await db.getPendingTodos(Number(tail[0]));
      return friendRequests.length + specialRequests.length;
    } catch { return 0; }
  },
  'MovieStarPlanet.WebService.Friendships.AMFFriendshipService.GetPagedProfileTodos': async (args) => {
    const tail = args.length > 1 ? args.slice(1) : args;
    const owner = Number(tail[0]);
    const pageId = Number(tail[1]) || 0;
    const pageSize = Number(tail[2]) || 50;
    const todoActor = (acc) => typedAmfObject('MovieStarPlanet.DBML.TodoActor', {
      ActorId: Number(acc.actor_id),
      Name: String(acc.username),
      MembershipTimeoutDate: acc.membership_timeout ? new Date(acc.membership_timeout) : new Date(0),
      Level: Number(acc.level) || 0,

      VipTier: Number.isFinite(Number(acc.vip_tier)) ? Number(acc.vip_tier) : -1,
    });
    let items = [];
    try {
      const { friendRequests, specialRequests } = await db.getPendingTodos(owner);
      for (const r of friendRequests) {
        const acc = await db.findAccountByActorId(Number(r.from));
        if (!acc) continue;
        items.push(typedAmfObject('MovieStarPlanet.DBML.Todo', {
          TodoId: Number(r.todoId) || 0,
          ActorId: owner,
          Deadline: new Date(),
          Type: 3,
          FriendId: Number(r.from),
          MovieId: 0, ContestId: 0, MovieCompetitionId: 0, Priority: 0,
          GiftId: 0, EntityId: 0,
          Actor: todoActor(acc),
          Friend: todoActor(acc),
          Movie: null, Contest: null, MovieCompetition: null,
        }));
      }
      const ownerAcc = await db.findAccountByActorId(owner);
      const receiverFemale = ownerAcc && String(ownerAcc.gender).toLowerCase() !== 'male';
      for (const r of specialRequests) {

        const requesterId = Number(r.friendId);
        const reqAcc = await db.findAccountByActorId(requesterId);
        if (!reqAcc) continue;
        const type = Number(r.type) === 0 ? (receiverFemale ? 6 : 5) : 9;
        items.push(typedAmfObject('MovieStarPlanet.DBML.Todo', {
          TodoId: Number(r.todoId) || 0,
          ActorId: owner,
          Deadline: new Date(),
          Type: type,
          FriendId: requesterId,
          MovieId: 0, ContestId: 0, MovieCompetitionId: 0, Priority: 0,
          GiftId: 0, EntityId: 0,
          Actor: todoActor(reqAcc),
          Friend: todoActor(reqAcc),
          Movie: null, Contest: null, MovieCompetition: null,
        }));
      }
    } catch {}
    return typedAmfObject('MovieStarPlanet.WebService.Friendships.PagedTodoList', {
      totalRecords: items.length,
      pageindex: pageId,
      pagesize: pageSize,
      items: items.slice(pageId * pageSize, pageId * pageSize + pageSize),
    });
  },
  'MovieStarPlanet.WebService.Friendships.AMFFriendshipService.DeleteTodo': async (args) => {
    const tail = tailArgs(args);
    await db.deleteTodoById(Number(tail[0]), Number(tail[1]));
    return true;
  },
  'MovieStarPlanet.WebService.Friendships.AMFFriendshipService.DeleteAllTodo': async (args) => {
    const tail = tailArgs(args);
    const owner = Number(tail[0]);
    const todoType = Number(tail[1]);
    try {
      const { friendRequests, specialRequests } = await db.getPendingTodos(owner);
      if (todoType === 3) {
        for (const r of friendRequests) await db.deleteTodoById(owner, Number(r.todoId));
      } else {
        const wantType = todoType === 9 ? 1 : 0;
        for (const r of specialRequests) {
          if (Number(r.type) === wantType) await db.deleteTodoById(owner, Number(r.todoId));
        }
      }
    } catch {}
    return true;
  },

  'MovieStarPlanet.WebService.Achievement.AMFAchievementWebService.CheckLoginAchievements': async () => 0,

  'MovieStarPlanet.WebService.MovieService.AMFMovieService.GetAutoSavedMovieId': async () => 0,


  'MovieStarPlanet.WebService.Activity.AMFActivityService.GetOfflineTodos': async (args) => {
    const tail = args.length > 1 ? args.slice(1) : args;
    const actorId = resolveActorId(Number(tail[0]));
    const pageIndex = Math.max(0, Number(tail[1]) || 0);
    const pageSize = Math.max(1, Number(tail[2]) || 100);




    const items = [];
    try {
      const todos = await db.listOfflineTodos(actorId);
      for (const t of todos) {
        const sender = await db.findAccountByActorId(Number(t.senderActorId));
        const ta = (acc) => typedAmfObject('MovieStarPlanet.DBML.TodoActor', {
          ActorId: Number(acc && acc.actor_id) || 0,
          Name: String((acc && acc.username) || ''),
          MembershipTimeoutDate: acc && acc.membership_timeout ? new Date(acc.membership_timeout) : new Date(0),
          Level: Number(acc && acc.level) || 0,
          VipTier: Number.isFinite(Number(acc && acc.vip_tier)) ? Number(acc.vip_tier) : -1,
        });
        items.push(typedAmfObject('MovieStarPlanet.DBML.Todo', {
          TodoId: Number(t.todoId) || 0,
          ActorId: actorId,
          Deadline: new Date(),
          Type: Number(t.type) || 101,


          FriendId: Number(t.senderActorId) || 0,
          MovieId: 0, ContestId: 0, MovieCompetitionId: 0, Priority: 0,
          GiftId: 0,
          EntityId: Number(t.entityId) || 0,
          Actor: ta(sender), Friend: ta(sender),
          Movie: null, Contest: null, MovieCompetition: null,
        }));
      }
    } catch (e) {  }
    const page = items.slice(pageIndex * pageSize, pageIndex * pageSize + pageSize);
    return typedAmfObject('MovieStarPlanet.WebService.Friendships.PagedTodoList', {
      totalRecords: items.length,
      pageindex: pageIndex,
      pagesize: pageSize,
      items: page,
    });
  },




  'MovieStarPlanet.WebService.Friendships.AMFFriendshipService.GetActorSpecialSummary': async (args) => {
    const tail = tailArgs(args);

    const target = resolveActorId(tail[0]);
    const me = resolveActorId(tail[1]);


    let specialFriends = [];
    try {
      const rows = (await db.getRelationships(target)).filter((r) => Number(r.status) === 2);
      specialFriends = [];
      for (const r of rows) {
        const partner = await db.findAccountByActorId(Number(r.friendId));







        specialFriends.push(typedAmfObject('MovieStarPlanet.WebService.Friendships.MySpecialFriend', {
          ActorId: anchorIdFor(Number(r.friendId)),
          RelationshipTypeId: Number(r.type),
          OrderBy: 0,
          Status: 2,
          Name: partner ? String(partner.username) : '',
          SkinSWF: partner ? String(partner.skin_swf || (String(partner.gender) === 'male' ? 'maleskin' : 'femaleskin')) : 'femaleskin',
        }));
      }
    } catch {}
    let friendsStatus = 1;
    try {
      friendsStatus = target === me ? 0 : (await db.friendshipStatus(me, target)) === 2 ? 2 : 1;
    } catch {}









    let targetRow = null;
    try {
      targetRow = await db.findAccountByActorId(target);
    } catch {}



    let summaryMood = hasStoredMood(targetRow) ? buildMood(targetRow, target) : null;
    if (targetRow && db.isActiveUntil(targetRow.diamondTwitUntil)) {
      const base = summaryMood || buildMood(targetRow, target);
      base.TextLine = String(targetRow.diamondTwitText || base.TextLine || '');
      summaryMood = base;
    }





    let equippedBonster = null;
    const equipped = /^BONSTER(\d+)$/.exec(String((targetRow && targetRow.mood_mouth) || ''));
    if (equipped) {
      try {
        equippedBonster = await bonsterRow(Number(equipped[1]));
      } catch {}
    }
    return typedAmfObject('MovieStarPlanet.WebService.Friendships.ActorSpecialSummary', {
      SpecialFriends: specialFriends,
      AnimationMood: summaryMood,
      LastUpdated: new Date(),
      PetClickItem: null,
      FriendsStatus: friendsStatus,
      Todos: [],
      BonsterRelItem: equippedBonster,
    });
  },







  'MovieStarPlanet.WebService.MovieStar.AMFMovieStarService.LoadClothes': async (args) => {
    await ensureCatalogReady();
    const shopId = Number(tailArgs(args)[1]);
    if (!Number.isSafeInteger(shopId)) return [];
    return shopVisibleClothes().filter((c) => Number(c.ShopId) === shopId);
  },





  'MovieStarPlanet.WebService.MovieStar.AMFMovieStarService.GetPagedActorClothesByCategories': async (args) => {
    await ensureCatalogReady();
    const tail = tailArgs(args);
    const actorId = Number(tail[0]);
    const cats = asArray(tail[1]).map(Number).filter((n) => Number.isFinite(n));
    const pageIndex = Number(tail[2]) || 0;
    const pageSize = Number(tail[3]) || 50;
    const owned = await db.getClothesForActor(actorId);
    const worn = await db.getWornClothesForActor(actorId);
    const colorMap = await db.getWornClothesColors(actorId);
    const kept = owned.filter((id) => {
      const item = CLOTHES_CATALOG[id];
      if (!item) return false;
      return cats.length === 0 || cats.includes(Number(item.ClothesCategoryId));
    });
    const total = kept.length;
    const page = kept.slice(pageIndex * pageSize, pageIndex * pageSize + pageSize);
    return {
      totalRecords: total,
      items: buildActorClothesRels(actorId, page, worn, colorMap),
    };
  },







  'MovieStarPlanet.WebService.Achievement.AMFAchievementWebService.GetClaimableCategories': async () => amfByteArray(Buffer.alloc(0)),



  'MovieStarPlanet.WebService.Quest.AMFQuestService.GetAllQuestStatus': async () => [],








  'MovieStarPlanet.WebService.ActorService.AMFActorServiceForWeb.SetMood': async (args) => {
    const tail = tailArgs(args);
    const mood = tail[0] || {};
    const persist = tail[1];
    const faces = ['neutral', 'sad', 'surprised', 'angry', 'happy'];
    const face = faces.includes(String(mood.FaceAnimation)) ? String(mood.FaceAnimation) : 'neutral';
    let actorId = 0;
    try {
      const ctx = args && args[0];
      const ticket = ctx && (ctx.Ticket || ctx.ticket);
      if (ticket) actorId = await db.findActorIdByTicket(ticket);
    } catch {}
    if (!actorId) actorId = Number(mood.ActorId) || 0;





    const moodLog = `[MOOD] SetMood actor=${actorId || 'UNRESOLVED'} persistFlag=${String(persist)} `
      + `moodActorId=${mood.ActorId ?? '-'} figure=${JSON.stringify(String(mood.FigureAnimation || ''))} `
      + `face=${face} text=${JSON.stringify(String(mood.TextLine || '').slice(0, 80))}`;
    console.log(moodLog);
    try {
      require('fs').appendFileSync('logs/mood.log', `${new Date().toISOString()} ${moodLog}\n`);
    } catch {}
    if (!actorId) return true;
    await db.updateMood(actorId, {
      moodText: String(mood.TextLine || ''),
      moodFigure: String(mood.FigureAnimation || ''),
      moodFace: face,
      moodMouth: String(mood.MouthAnimation || 'none'),
      moodIsBrag: !!mood.IsBrag,
    });







    const text = String(mood.TextLine || '').trim();
    if (text) {
      try {
        const { rows } = await db.listWallPosts(actorId, 0, 3);
        const already = rows.some((r) => Number(r.actorId) === actorId && String(r.message || '').trim() === text);
        if (!already) {
          await db.addWallPost(actorId, actorId, text, new Date().toISOString());
          console.log(`[WALL] SetMood logged status to wall for actor=${actorId}`);
        }
      } catch (e) {
        console.error(`[WALL] SetMood wall logging failed: ${e.message}`);
      }
    }
    return true;
  },














  'MovieStarPlanet.WebService.Spending.AMFSpendingService.GetActiveSpecialsItems': async (args) => {
    const tail = tailArgs(args);
    const actorId = Number(tail[0]);
    if (!actorId) return [];
    const account = await db.findAccountByActorId(actorId);
    if (!account) return [];
    const HOUR = 3600;
    const specs = [
      { field: 'fameBoosterUntil', Type: 'FAME_BOOSTER', duration: HOUR },
      { field: 'shoppingSpreeUntil', Type: 'SHOPPING_SPREE', duration: HOUR },
      { field: 'characterEffectUntil', Type: 'DIAMOND_CHARACTER_EFFECT', duration: HOUR },
    ];
    const now = Date.now();
    const out = [];
    for (const s of specs) {
      const until = account[s.field];
      if (!db.isActiveUntil(until)) continue;
      const secondsLeft = Math.max(0, Math.floor((new Date(until).getTime() - now) / 1000));
      out.push({
        Type: s.Type,
        SecondsLeft: secondsLeft,
        SecondsDuration: s.duration,
      });
    }
    return out;
  },




  'MovieStarPlanet.WebService.Spending.AMFSpendingService.GetPagedShopSpecials': async (args) => {
    await ensureCatalogReady();
    const tail = tailArgs(args);
    const pageIndex = Number(tail[1]) || 0;
    const pageSize = Number(tail[2]) || 50;
    const items = Object.values(SPECIALS_CATALOG);
    const size = pageSize > 0 ? pageSize : items.length;
    return {
      totalRecords: items.length,
      items: items.slice(pageIndex * size, pageIndex * size + size),
    };
  },











  'MovieStarPlanet.WebService.Spending.AMFSpendingService.BuyFameBooster': async (args) => {
    const tail = tailArgs(args);
    const actorId = Number(tail[0]);
    const item = SPECIALS_CATALOG[1];
    const fail = await buySpecialWithDiamonds(actorId, item, false);
    if (fail) return fail;

    const until = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    await db.setFameBooster(actorId, until);
    console.log(`[SHOP] fame booster actor=${actorId} until=${until}`);
    return { Code: 0, Description: '', Data: true };
  },
  'MovieStarPlanet.WebService.Spending.AMFSpendingService.BuyFameWheelSpin': async (args) => {
    const tail = tailArgs(args);
    let actorId = Number(tail[0]);
    if (!plausibleActorId(actorId)) actorId = await resolveActorFromTicket(args);
    const item = SPECIALS_CATALOG[3];





    const reply = (code, description, fame) => typedAmfObject(FAME_WHEEL_RESULT_ALIAS, {
      Code: code,
      Description: description,
      Data: typedAmfObject(FAME_WHEEL_RESPONSE_ALIAS, {
        SpunFame: fame,
        AwardedFame: fame,
      }),
    });
    const buyer = await db.findAccountByActorId(actorId);
    if (!buyer) return reply(-1, 'NO_ACTOR', 0);
    if ((Number(buyer.diamonds) || 0) < item.DiamondsPrice) {
      return reply(-2, 'NOT_ENOUGH_DIAMONDS', 0);
    }
    await db.addDiamonds(actorId, -item.DiamondsPrice);


    const reward = FAME_WHEEL_FACE_VALUES[Math.floor(Math.random() * FAME_WHEEL_FACE_VALUES.length)];
    await db.addFame(actorId, reward);
    console.log(`[SHOP] fame wheel actor=${actorId} reward=${reward}`);
    return reply(0, '', reward);
  },


    'MovieStarPlanet.WebService.Spending.AMFSpendingService.BuyStarcoinShooter': async (args) => {
    const tail = tailArgs(args);
    const actorId = Number(tail[0]);
    const price = 3;
    const buyer = await db.findAccountByActorId(actorId);
    if (!buyer) return { Code: -1, Description: 'NO_ACTOR', Data: 0 };
    if ((Number(buyer.diamonds) || 0) < price) {
      return { Code: -2, Description: 'NOT_ENOUGH_DIAMONDS', Data: 0 };
    }
    await db.addDiamonds(actorId, -price);
    const reward = 50 + Math.floor(Math.random() * 451);
    await db.addMoney(actorId, reward);
    console.log(`[SHOP] starcoin shooter actor=${actorId} reward=${reward}`);
    const wheel = { RegularWheelReward: reward, VipWheelReward: 0 };
    return { Code: 0, Description: '', Data: wheel, code: 0, description: '', data: wheel };
  },
  'MovieStarPlanet.WebService.Spending.AMFSpendingService.BuyShoppingSpree': async (args) => {
    const tail = tailArgs(args);
    const actorId = Number(tail[0]);
    const item = SPECIALS_CATALOG[4];
    const buyer = await db.findAccountByActorId(actorId);
    if (!buyer) return { Code: -1, Description: 'NO_ACTOR', Data: false };
    if ((Number(buyer.diamonds) || 0) < item.DiamondsPrice) {
      return { Code: -2, Description: 'NOT_ENOUGH_DIAMONDS', Data: false };
    }
    await db.addDiamonds(actorId, -item.DiamondsPrice);



    const until = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    await db.setSpecialUntil(actorId, 'shoppingSpreeUntil', until);
    console.log(`[SHOP] shopping spree actor=${actorId} until=${until}`);
    return { Code: 0, Description: '', Data: true };
  },
  'MovieStarPlanet.WebService.Spending.AMFSpendingService.BuySpecialGreeting': async (args) => {


    const tail = tailArgs(args);
    const actorId = Number(tail[0]);
    const friendId = Number(tail[1]);
    const greetingId = Number(tail[2]) || 1;
    const item = SPECIALS_CATALOG[2];
    const buyer = await db.findAccountByActorId(actorId);
    if (!buyer) return { Code: -1, Description: 'NO_ACTOR', Data: false };
    if ((Number(buyer.diamonds) || 0) < item.DiamondsPrice) {
      return { Code: -2, Description: 'NOT_ENOUGH_DIAMONDS', Data: false };
    }
    await db.addDiamonds(actorId, -item.DiamondsPrice);
    await db.addGreeting(actorId, greetingId);




    await db.addFame(actorId, 3500);
    await db.addMoney(actorId, 500);
    const receiver = await db.findAccountByActorId(friendId);
    if (receiver) {
      await db.addFame(friendId, 3500);
      await db.addMoney(friendId, 500);
      console.log(`[SHOP] special greeting receiver credited actor=${friendId} fame=3500 money=500`);
    }








    let announced = 0;
    if (xmpp.canReceiveNotifications(friendId)) {
      announced = liveNotifications.sendSpecialGreeting({
        senderId: actorId,
        senderName: String(buyer.username || ''),
        receiverId: friendId,
        greetingTypeId: greetingId,
      });
    }
    if (!announced) {
      try {
        await db.addSpecialGreetingTodo(friendId, actorId, greetingId);
      } catch (e) {  }
    }
    console.log(`[SHOP] special greeting actor=${actorId} friend=${friendId} greeting=${greetingId}`);



    const rewards = { giverFame: 3500, giverMoney: 500, receiverFame: 3500, receiverMoney: 500 };
    return { Code: 0, Description: '', Data: rewards };
  },
  'MovieStarPlanet.WebService.Spending.AMFSpendingService.BuyInstantPetGrow': async (args) => {


    const tail = tailArgs(args);
    const actorId = Number(tail[0]);
    const petRelId = Number(tail[1]) || 0;
    const item = SPECIALS_CATALOG[5];
    const buyer = await db.findAccountByActorId(actorId);
    if (!buyer) return { Code: -1, Description: 'NO_ACTOR', Data: false };
    if ((Number(buyer.diamonds) || 0) < item.DiamondsPrice) {
      return { Code: -2, Description: 'NOT_ENOUGH_DIAMONDS', Data: false };
    }
    await db.addDiamonds(actorId, -item.DiamondsPrice);
    const grown = await db.growPets(actorId, petRelId);
    console.log(`[SHOP] instant pet grow actor=${actorId} pet=${petRelId} grown=${grown}`);
    return { Code: 0, Description: '', Data: grown > 0 };
  },




    'MovieStarPlanet.WebService.Spending.AMFSpendingService.BuyStarcoinsWheelSpin': async (args) => {
    const tail = tailArgs(args);
    const actorId = Number(tail[0]);
    const price = 1;
    const buyer = await db.findAccountByActorId(actorId);
    const zero = { RegularWheelReward: 0, VipWheelReward: 0 };
    if (!buyer) return { Code: -1, Description: 'NO_ACTOR', Data: zero };
    if ((Number(buyer.diamonds) || 0) < price) {
      return { Code: -2, Description: 'NOT_ENOUGH_DIAMONDS', Data: zero };
    }
    await db.addDiamonds(actorId, -price);
    const reward = 25 + Math.floor(Math.random() * 76);
    await db.addMoney(actorId, reward);
    console.log(`[SHOP] starcoin wheel respin actor=${actorId} reward=${reward}`);
    const Data = { RegularWheelReward: reward, VipWheelReward: 0 };
    return { Code: 0, Description: '', Data, code: 0, description: '', data: Data };
  },



  'MovieStarPlanet.WebService.Spending.AMFSpendingService.BuyCharacterPopUp': async (args) => {
    const tail = tailArgs(args);
    const actorId = Number(tail[0]);
    const item = SPECIALS_CATALOG[9];
    if (await db.hasActiveSpecial(actorId, 'diamondProfileUntil')) {
      return { Code: 0, Description: 'ALREADY_ACTIVE', Data: false };
    }
    const fail = await buySpecialWithDiamonds(actorId, item, false);
    if (fail) return fail;
    const until = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    await db.setSpecialUntil(actorId, 'diamondProfileUntil', until);
    console.log(`[SHOP] diamond profile actor=${actorId} until=${until}`);
    return { Code: 0, Description: '', Data: true };
  },


  'MovieStarPlanet.WebService.Spending.AMFSpendingService.BuyDiamondCharacterEffect': async (args) => {
    const tail = tailArgs(args);
    const actorId = Number(tail[0]);
    const item = SPECIALS_CATALOG[7];






    const holder = await db.findAccountByActorId(actorId);
    if (holder && db.isActiveUntil(holder.characterEffectUntil)) {
      return {
        Code: 0,
        Description: 'ALREADY_ACTIVE',
        Data: diamondEffectRel(actorId, holder.characterEffectUntil),
      };
    }
    const fail = await buySpecialWithDiamonds(actorId, item, false);
    if (fail) return fail;
    const until = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    await db.setSpecialUntil(actorId, 'characterEffectUntil', until);
    console.log(`[SHOP] special effect actor=${actorId} until=${until}`);
    return { Code: 0, Description: '', Data: diamondEffectRel(actorId, until) };
  },





    'MovieStarPlanet.WebService.Spending.AMFSpendingService.BuyDiamondTwit': async (args) => {
    const item = SPECIALS_CATALOG[8];
    const ticket = args && args[0] && (args[0].Ticket || args[0].ticket);
    const actorId = ticket ? await db.findActorIdByTicket(ticket) : 0;
    if (!actorId) return { Code: -1, Description: 'NO_ACTOR', Data: false };
    const fail = await buySpecialWithDiamonds(actorId, item, false);
    if (fail) return fail;
    const until = new Date(Date.now() + 20 * 1000).toISOString();
    await db.setDiamondTwit(actorId, 'Check out my cool Diamond status!', until);
    console.log(`[SHOP] diamond status actor=${actorId} until=${until}`);
    return { Code: 0, Description: '', Data: true };
  },




  'MovieStarPlanet.WebService.Spending.AMFSpendingService.BuyChangePet': async (args) => {
    const tail = tailArgs(args);
    const actorId = Number(tail[0]);
    const petRelId = Number(tail[1]) || 0;
    const item = SPECIALS_CATALOG[6];
    const fail = await buySpecialWithDiamonds(actorId, item, false);
    if (fail) return fail;
    const newClickItemId = await db.changePetSpecies(actorId, petRelId);
    console.log(`[SHOP] change pet actor=${actorId} pet=${petRelId} -> ${newClickItemId}`);
    return { Code: 0, Description: '', Data: newClickItemId > 0 };
  },




  'MovieStarPlanet.WebService.Spending.AMFSpendingService.GetGreetingIndices': async () => {




    return [1, 2, 3, 4];
  },





  'MovieStarPlanet.WebService.Spending.AMFSpendingService.GetSpecialsGreetingItem': async (args) => {
    const tail = tailArgs(args);




    return liveNotifications.buildGreetingItems(Number(tail[1]) || 1);
  },








  'MovieStarPlanet.WebService.Spending.AMFSpendingService.IsValidSpecialGreeting': async (args) => {
    const tail = tailArgs(args);
    const receiverId = Number(tail[0]);
    const senderId = Number(tail[1]);
    const [receiver, sender] = await Promise.all([
      db.findAccountByActorId(receiverId),
      db.findAccountByActorId(senderId),
    ]);
    const valid = !!(receiver && sender);
    if (!valid) {
      console.log(`[SHOP] IsValidSpecialGreeting rejected receiver=${receiverId} sender=${senderId}`);
    }
    return { Code: 0, Description: '', Data: valid };
  },

  'MovieStarPlanet.WebService.Spending.AMFSpendingService.GetSpecialsItemPrice': async (args) => {
    const tail = tailArgs(args);
    const byId = SPECIALS_CATALOG[Number(tail[0])];
    if (byId) return Number(byId.DiamondsPrice) || 0;
    const want = String(tail[1] || tail[0] || '').trim();
    const hit = Object.values(SPECIALS_CATALOG).find((c) => c.Identifier === want);
    return hit ? Number(hit.DiamondsPrice) || 0 : 0;
  },






  'MovieStarPlanet.WebService.Awarding.AMFAwardingService.countAwardsLeft': async (args) => {
    const tail = tailArgs(args);

    let awardTypes = tail[0];
    let actorId = Number(tail[1]);
    if (!Array.isArray(awardTypes)) awardTypes = awardTypes ? [awardTypes] : [];
    if (!actorId) {
      try {
        const ctx = args && args[0];
        const ticket = ctx && (ctx.Ticket || ctx.ticket);
        if (ticket) actorId = await db.findActorIdByTicket(ticket);
      } catch {  }
    }
    if (!plausibleActorId(actorId)) actorId = await resolveActorFromTicket(args);
    if (!actorId || !awardTypes.length) return awardTypes.map(() => 0);
    const spins = (await isVipActor(actorId)) ? WHEEL_SPINS_VIP : WHEEL_SPINS_NON_VIP;
    const perDay = {};
    for (const key of Object.keys(WHEEL_AWARDS_PER_DAY)) perDay[key] = spins;
    const counts = await db.countDailyAwardsLeft(actorId, awardTypes, perDay);
    console.log(`[WHEEL] countAwardsLeft actor=${actorId} vip=${spins === WHEEL_SPINS_VIP} types=[${awardTypes}] -> [${counts}]`);
    return counts;
  },





  'MovieStarPlanet.WebService.Awarding.AMFAwardingService.claimDailyAward': async (args) => {
    const tail = tailArgs(args);

    const awardType = String(tail[0]);
    const amount = Number(tail[1]) || 0;
    let actorId = Number(tail[2]);
    if (!plausibleActorId(actorId)) actorId = await resolveActorFromTicket(args);
    if (!actorId) {
      return typedAmfObject('MovieStarPlanet.WebService.AmfServiceResultData', { Code: -1, Description: 'NO_ACTOR', Data: null });
    }
    const allowance = (await isVipActor(actorId)) ? WHEEL_SPINS_VIP : WHEEL_SPINS_NON_VIP;
    const res = await db.claimDailyAwardOnce(actorId, awardType, amount, allowance);
    if (!res.claimed) {
      console.log(`[WHEEL] actor=${actorId} ${awardType} already claimed today -> denied`);
      return typedAmfObject('MovieStarPlanet.WebService.AmfServiceResultData', {
        Code: -2, Description: 'ALREADY_CLAIMED_TODAY', Data: null,
      });
    }
    if (amount > 0) await db.addMoney(actorId, amount);
    console.log(`[WHEEL] actor=${actorId} claimed ${awardType} +${amount} starcoins (spin ${res.used}/${res.max} today)`);


















    return {
      Code: 0,
      Description: '',
      Data: {
        Type: 2,
        amount,
        currencyType: 'money',
        Amount: amount,
        Filename: '',
        SWF: '',
        ClothesCategoryId: 0,
        LastUpdated: new Date(),
      },
      amount,
      currencyType: 'money',
    };
  },




  'MovieStarPlanet.WebService.Spending.AMFSpendingService.BuyStarcoinsWheelSpin': async (args) => {
    const tail = tailArgs(args);
    let actorId = Number(tail[0]);
    if (!plausibleActorId(actorId)) actorId = await resolveActorFromTicket(args);
    const account = actorId ? await db.findAccountByActorId(actorId) : null;
    if (!account) {
      return typedAmfObject('MovieStarPlanet.WebService.Spending.AMFSpendingService+ServiceResultDataOfBuyStarcoinsWheelSpinResultType', {
        Code: -1, Description: 'NO_ACTOR', Data: null,
      });
    }
    const diamonds = Number(account.diamonds) || 0;


    if (diamonds < SPIN_AGAIN_PRICE) {
      return typedAmfObject('MovieStarPlanet.WebService.Spending.AMFSpendingService+ServiceResultDataOfBuyStarcoinsWheelSpinResultType', {
        Code: -2, Description: 'NOT_ENOUGH_DIAMONDS', Data: null,
      });
    }
    await db.addDiamonds(actorId, -SPIN_AGAIN_PRICE);
    const regularWheelReward = Math.floor(Math.random() * 8);
    const vipWheelReward = Math.floor(Math.random() * 8);
    const reward = [10, 5, 20, 5, 10, 5, 40, 5];
    console.log(`[WHEEL] actor=${actorId} spin-again -${SPIN_AGAIN_PRICE} diamonds -> sector ${regularWheelReward} (+${reward[regularWheelReward]})`);
    return typedAmfObject('MovieStarPlanet.WebService.Spending.AMFSpendingService+ServiceResultDataOfBuyStarcoinsWheelSpinResultType', {
      Code: 0,
      Description: '',
      Data: { regularWheelReward, vipWheelReward },
    });
  },





  'MovieStarPlanet.WebService.NewsService.AMFNewsService.GetActiveNewsSlides': async () => {
    const items = activeNewsSlides().map((n) => typedAmfObject('MovieStarPlanet.NewsService.News', {
      NewsId: n.id,
      _Date: new Date(n.date),
      Headline: n.headline,
      Description: n.description,
      SWF: n.swf,
      ScrapBlogId: n.scrapBlogId,
      NewsMovieCompetitions: null,
    }));
    console.log(`[NEWS] GetActiveNewsSlides -> ${items.length} slides`);
    return typedAmfObject('flex.messaging.io.ArrayCollection', { source: items });
  },
  'MovieStarPlanet.WebService.NewsService.AMFNewsService.GetActiveNewsScrapBlog': async () =>
    typedAmfObject('flex.messaging.io.ArrayCollection', { source: [] }),
  'MovieStarPlanet.WebService.NewsService.AMFNewsService.SetNewsUsage': async () =>
    typedAmfObject('flex.messaging.io.ArrayCollection', { source: [] }),
  'MovieStarPlanet.WebService.NewsService.AMFNewsService.NewsClicked': async () => true,








  'MovieStarPlanet.WebService.Gifts.AMFGiftableMembershipService.GetGiftableMemberships': async (args) => {
    const actorId = await actingActorId(args);
    if (!actorId) return [];
    const status = Number(tailArgs(args)[0]) || 0;
    const rows = await db.listVipCertificatesGiven(actorId, status);
    const held = await Promise.all(rows.map(buildVipCertificate));




    if (status === db.VIP_CERT_GIVABLE) {
      const products = await affordableTicketProducts(actorId);
      console.log(`[GIFT] my tickets actor=${actorId} status=${status} -> ${held.length} held `
        + `+ ${products.length}/${TICKET_PRODUCTS.length} affordable`);
      return held.concat(products.map(buildTicketProduct));
    }
    console.log(`[GIFT] my tickets actor=${actorId} status=${status} -> ${held.length}`);
    return held;
  },
  'MovieStarPlanet.WebService.Gifts.AMFGiftableMembershipService.GetReceivedGiftableMemberships': async (args) => {
    const actorId = await actingActorId(args);
    if (!actorId) return [];
    const status = Number(tailArgs(args)[0]);
    const rows = await db.listVipCertificatesReceived(
      actorId, Number.isFinite(status) ? status : undefined);
    console.log(`[GIFT] tickets for me actor=${actorId} status=${status} -> ${rows.length}`);
    return Promise.all(rows.map(buildVipCertificate));
  },




  'MovieStarPlanet.WebService.Gifts.AMFGiftableMembershipService.GetMembershipsForUser': async (args) => {
    const t = tailArgs(args);
    const actorId = resolveActorId(Number(t[0]));
    const pageIndex = Math.max(0, Number(t[2]) || 0);
    const pageSize = Math.max(1, Number(t[3]) || 10);
    if (!actorId) return [];
    let rows = [];
    if (Number(t[1]) === 1) {
      rows = (await db.listVipCertificatesGiven(actorId, db.VIP_CERT_OFFERED))
        .concat(await db.listVipCertificatesGiven(actorId, db.VIP_CERT_REDEEMED));
    } else {
      rows = await db.listVipCertificatesReceived(actorId);
    }
    const built = await Promise.all(rows.map(buildVipCertificate));
    return built.slice(pageIndex * pageSize, pageIndex * pageSize + pageSize);
  },
  'MovieStarPlanet.WebService.Gifts.AMFGiftableMembershipService.GiveGiftableMembership': async (args) => {
    const giver = await actingActorId(args);
    const tail = tailArgs(args);
    const certId = Number(tail[0]);
    const receiver = resolveActorId(Number(tail[1]));
    if (!giver || !Number.isSafeInteger(certId) || !Number.isSafeInteger(receiver) || receiver <= 0) return -1;
    if (receiver === giver) return -1;


    const product = TICKET_PRODUCT_BY_ID.get(certId);
    if (product) return buyAndGiveTicket(giver, receiver, product, String(tail[2] || ''), String(tail[3] || ''));
    const cert = await db.giveVipCertificate(certId, receiver, String(tail[2] || ''), String(tail[3] || ''));
    console.log(`[GIFT] give ticket=${certId} ${giver} -> ${receiver}: ${cert ? 'offered' : 'not givable'}`);
    return cert ? 0 : -1;
  },
  'MovieStarPlanet.WebService.Gifts.AMFGiftableMembershipService.RedeemGiftableMembership': async (args) => {
    const actorId = await actingActorId(args);
    const certId = Number(tailArgs(args)[0]);
    const held = actorId ? await db.getVipCertificate(certId) : null;
    if (!held || Number(held.receiverActorId) !== Number(actorId)) return false;
    const done = await db.redeemVipCertificate(certId, actorId);
    if (!done) return false;
    await grantVipPack(actorId, packFromCertificate(done), { issueCertificate: false });
    console.log(`[GIFT] redeem ticket=${certId} by=${actorId} days=${done.durationInDays}`);
    return buildVipCertificate(done);
  },
  'MovieStarPlanet.WebService.Gifts.AMFGiftableMembershipService.RejectGiftedMembership': async (args) => {
    const actorId = await actingActorId(args);
    const certId = Number(tailArgs(args)[0]);
    const done = actorId ? await db.rejectVipCertificate(certId, actorId) : null;
    console.log(`[GIFT] reject ticket=${certId} by=${actorId}: ${done ? 'ok' : 'nothing to reject'}`);
    return !!done;
  },

  'MovieStarPlanet.WebService.Gifts.AMFGiftableMembershipService.GetNumberOfUnredeemedMemberships': async (args) => {
    const actorId = await actingActorId(args);
    return actorId ? await db.countUnredeemedVipCertificates(actorId) : 0;
  },










  'MovieStarPlanet.WebService.Gifts.AMFGiftsService+Version2.GiveGiftOfCategory': async (args) => {
    const t = tailArgs(args);






    const sent = await giveGiftOfCategory({
      sender: resolveActorId(Number(t[0])),
      receiver: resolveActorId(Number(t[1])),
      category: Number(t[4]) || GIFT_CATEGORY.cloth,
      relId: Number(t[2]),
      wishlistItemId: Number(t[3]),
      wrappingSwf: String(t[5] || ''),
    });


    return { Code: sent.code };
  },



  'MovieStarPlanet.WebService.Gifts.AMFGiftsService+Version2.BuyGift': async (args) => {
    const t = tailArgs(args);
    const sent = await giveGiftOfCategory({
      sender: resolveActorId(Number(t[0])),
      receiver: resolveActorId(Number(t[1])),
      category: GIFT_CATEGORY.cloth,
      wishlistItemId: Number(t[2]),
      wrappingSwf: String(t[3] || ''),
      purchase: true,
    });
    return {
      Code: sent.code,
      Description: sent.reason === 'NO_MONEY'
        ? 'NOT_ENOUGH_MONEY'
        : (sent.code === GIVE_OK ? '' : 'GIFT_FAILED'),
    };
  },
  'MovieStarPlanet.WebService.Gifts.AMFGiftsService+Version2.OpenGift': async (args) => {
    const t = tailArgs(args);
    const receiver = resolveActorId(Number(t[0]));
    return openGiftReply(receiver, Number(t[1]));
  },
  'MovieStarPlanet.WebService.Gifts.AMFGiftsService+Version2.GetGift': async (args) => {
    const g = await db.getGift(Number(tailArgs(args)[0]));
    return g ? buildAMFGift(g) : null;
  },
  'MovieStarPlanet.WebService.Gifts.AMFGiftsService+Version2.GetGiftsReceivedPaged': async (args) => {
    const t = tailArgs(args);
    const actorId = resolveActorId(Number(t[0]));
    const rows = actorId ? await db.listGiftsReceived(actorId) : [];
    return giftPagerPascal(await Promise.all(rows.map(buildGiftLogItem)), Number(t[1]) || 0, Number(t[2]) || 6);
  },
  'MovieStarPlanet.WebService.Gifts.AMFGiftsService+Version2.GetGiftsGivenPaged': async (args) => {
    const t = tailArgs(args);
    const actorId = resolveActorId(Number(t[0]));
    const rows = actorId ? await db.listGiftsGiven(actorId) : [];
    return giftPagerPascal(await Promise.all(rows.map(buildGiftLogItem)), Number(t[1]) || 0, Number(t[2]) || 6);
  },


  'MovieStarPlanet.WebService.Gifts.AMFGiftsService+Version2.GetGiftsNewPaged': async (args) => {
    const t = tailArgs(args);
    const actorId = resolveActorId(Number(t[0]));
    const rows = actorId ? await db.listGiftsReceived(actorId, db.GIFT_UNOPENED) : [];
    return giftPagerPascal(await Promise.all(rows.map(buildAMFGift)), Number(t[1]) || 0, Number(t[2]) || 6);
  },
  'MovieStarPlanet.WebService.Gifts.AMFGiftsService+Version2.GetAllGiftsReceived': async (args) => {
    const t = tailArgs(args);
    const actorId = resolveActorId(Number(t[0]));
    const rows = actorId ? await db.listGiftsReceived(actorId) : [];
    return giftPagerLower(await Promise.all(rows.map(buildGiftLogItem)), Number(t[1]) || 0, Number(t[2]) || 10, 'items');
  },
  'MovieStarPlanet.WebService.Gifts.AMFGiftsService+Version2.GetAllGiftsGiven': async (args) => {
    const t = tailArgs(args);
    const actorId = resolveActorId(Number(t[0]));
    const rows = actorId ? await db.listGiftsGiven(actorId) : [];
    return giftPagerLower(await Promise.all(rows.map(buildGiftLogItem)), Number(t[1]) || 0, Number(t[2]) || 10, 'items');
  },
  'MovieStarPlanet.WebService.Gifts.AMFGiftsService+Version2.getGiftsReceived': async (args) => {
    const t = tailArgs(args);
    const actorId = resolveActorId(Number(t[0]));
    const rows = actorId ? await db.listGiftsReceived(actorId) : [];
    return giftPagerLower(await Promise.all(rows.map(buildGiftLogItem)), Number(t[1]) || 0, Number(t[2]) || 10, 'Items');
  },
  'MovieStarPlanet.WebService.Gifts.AMFGiftsService+Version2.getGiftsGiven': async (args) => {
    const t = tailArgs(args);
    const actorId = resolveActorId(Number(t[0]));
    const rows = actorId ? await db.listGiftsGiven(actorId) : [];
    return giftPagerLower(await Promise.all(rows.map(buildGiftLogItem)), Number(t[1]) || 0, Number(t[2]) || 10, 'Items');
  },
  'MovieStarPlanet.WebService.Gifts.AMFGiftsService+Version2.getGiftList': async (args) => {
    const actorId = resolveActorId(Number(tailArgs(args)[0]));
    if (!actorId) return [];
    return Promise.all((await db.listGiftsReceived(actorId, db.GIFT_UNOPENED)).map(buildAMFGift));
  },



  'MovieStarPlanet.WebService.Gifts.AMFGiftsService+Version2.GetAllGiftList': async (args) => {
    const t = tailArgs(args);
    const actorId = resolveActorId(Number(t[0]));
    if (!actorId) return [];
    const giving = Number(t[3]) === GIFT_DIRECTION.giving;
    const rows = giving ? await db.listGiftsGiven(actorId) : await db.listGiftsReceived(actorId);
    const state = Number(t[2]);
    const only = state === GIFT_STATE_WAITING
      ? db.GIFT_UNOPENED
      : (state === GIFT_STATE_WISH ? db.GIFT_OPENED : null);
    return Promise.all(
      rows.filter((g) => only === null || Number(g.state) === only).map(buildAMFGift),
    );
  },



  'MovieStarPlanet.WebService.Gifts.AMFGiftsService+Version2.GetGiftLog': async (args) => {
    const id = Number(tailArgs(args)[0]);
    const gift = await db.getGift(id);
    const message = gift ? String(gift.message || '') : '';
    return typedAmfObject('MovieStarPlanet.WebService.Gifts.GiftLog', { Message: message });
  },

  'MovieStarPlanet.WebService.Gifts.AMFGiftsService+Version2.GetAllGiftLogListPaged': async (args) => {
    const t = tailArgs(args);
    const actorId = resolveActorId(Number(t[0]));
    const giving = Number(t[2]) === GIFT_DIRECTION.giving;
    const rows = actorId
      ? (giving ? await db.listGiftsGiven(actorId) : await db.listGiftsReceived(actorId))
      : [];
    return giftPagerLower(
      await Promise.all(rows.map(buildGiftLogItem)),
      Number(t[3]) || 0, Number(t[4]) || 10, 'Items',
    );
  },


  'MovieStarPlanet.WebService.Gifts.AMFGiftsService+Version2.AddItemToWishlist': async (args) => {
    const t = tailArgs(args);
    const actorId = await actingActorId(args, []);
    if (!actorId) return 0;
    const added = await db.addWishlistItems(actorId, asArray(t[0]), asArray(t[1]).map(String));
    console.log(`[GIFT] wishlist add actor=${actorId} +${added}/${asArray(t[0]).length}`);
    return added;
  },
  'MovieStarPlanet.WebService.Gifts.AMFGiftsService+Version2.GetWishListPaged': async (args) => {
    const t = tailArgs(args);
    const actorId = resolveActorId(Number(t[0]));
    const rows = actorId ? await db.listWishlist(actorId) : [];
    return giftPagerPascal(await Promise.all(rows.map(buildWishlistItem)), Number(t[1]) || 0, Number(t[2]) || 8);
  },
  'MovieStarPlanet.WebService.Gifts.AMFGiftsService+Version2.getWishlist': async (args) => {
    const t = tailArgs(args);
    const actorId = resolveActorId(Number(t[0]));
    const rows = actorId ? await db.listWishlist(actorId) : [];
    return giftPagerLower(await Promise.all(rows.map(buildWishlistItem)), Number(t[1]) || 0, Number(t[2]) || 10, 'Items');
  },
  'MovieStarPlanet.WebService.Gifts.AMFGiftsService+Version2.removeFromWishlist': async (args) => {
    const t = tailArgs(args);
    const actorId = resolveActorId(Number(t[0]));
    if (!actorId) return 0;
    const gone = await db.removeWishlistItem(Number(t[1]));
    console.log(`[GIFT] wishlist drop actor=${actorId} item=${Number(t[1])} n=${gone}`);
    return gone;
  },


  'MovieStarPlanet.WebService.Gifts.AMFGiftsService+Version2.returnGift': async (args) => returnGift(Number(tailArgs(args)[1])),
  'MovieStarPlanet.WebService.Gifts.AMFGiftsService+Version2.refundGift': async (args) => returnGift(Number(tailArgs(args)[1])),



  'MovieStarPlanet.WebService.Gifts.AMFGiftsService+Version2.ReturnMassGifts': async (args) => {
    const t = tailArgs(args);
    const actorId = resolveActorId(Number(t[0]));
    const peers = asArray(t[1]).map(Number).filter((n) => Number.isSafeInteger(n) && n > 0);
    if (!actorId || !peers.length) return 0;
    const rows = await db.listGiftsBetween(actorId, peers, t[2] === true);
    let returned = 0;
    for (const g of rows) returned += await returnGift(g.giftId);
    console.log(`[GIFT] mass return actor=${actorId} peers=${peers.length} returned=${returned}`);
    return returned;
  },
  'MovieStarPlanet.WebService.Gifts.AMFGiftsService+Version2.HandleGift': async () => 0,



  'MovieStarPlanet.WebService.Gifts.AMFGiftsService+Version2.GiveTradeGift': async () => null,
  'MovieStarPlanet.WebService.Gifts.AMFGiftsService+Version2.TradeItem': async () => null,
  'MovieStarPlanet.WebService.Gifts.AMFGiftsService+Version2.CancelTrade': async () => null,
  'MovieStarPlanet.WebService.Gifts.AMFGiftsService+Version2.RevertTrade': async () => null,
  'MovieStarPlanet.WebService.Gifts.AMFGiftsService+Version2.UpdateGift': async () => null,
  'MovieStarPlanet.WebService.Gifts.AMFGiftsService+Version2.UpdateRetention': async () => null,
  'MovieStarPlanet.WebService.Gifts.AMFGiftsService+Version2.AwardStartupReward': async () => null,
  'MovieStarPlanet.WebService.Gifts.AMFGiftsService+Version2.GetMarketingStepGift': async () => null,
  'MovieStarPlanet.WebService.Gifts.AMFGiftsService+Version2.SetMarketingStep': async () => null,



  'MovieStarPlanet.Polls.AMFPollService.GetPollLatest': async (args) => {
    const nums = pollNums(args);
    const r = await db.getPollLatestForActor(nums.length ? nums[0] : 0);
    console.log(`[POLL] GetPollLatest actor=${nums[0] || 0} -> ${r ? r.poll.pollId : 'none'}`);
    return pollWireResult(r);
  },
  'MovieStarPlanet.Polls.AMFPollService.GetPoll': async (args) => {
    const nums = pollNums(args);
    const r = await db.getPollForActor(nums[0] || 0, nums[1] || 0);
    console.log(`[POLL] GetPoll poll=${nums[0] || 0} actor=${nums[1] || 0} -> ${r ? 'ok' : 'none'}`);
    return pollWireResult(r);
  },
  'MovieStarPlanet.Polls.AMFPollService.VotePoll': async (args) => {
    const nums = pollNums(args);
    const r = await db.votePoll(nums[0] || 0, nums[1] || 0, nums[2] || 0);
    console.log(`[POLL] VotePoll poll=${nums[0] || 0} actor=${nums[1] || 0} answer=${nums[2] || 0} -> ${r.code}`);
    return { Code: Number(r.code) || 0, Description: r.ok ? '' : 'VOTE_FAILED' };
  },
  'MovieStarPlanet.Polls.AMFPollService.NewPoll': async (args) => {
    const tail = tailArgs(args);
    const pollId = await db.createPoll(tail[0], [tail[1], tail[2], tail[3], tail[4]]);
    console.log(`[POLL] NewPoll -> ${pollId}`);
    return pollId;
  },
  'MovieStarPlanet.Polls.AMFPollService.NewPollPublish': async (args) => {
    const nums = pollNums(args);
    await db.publishPoll(nums[0] || 0);
    return true;
  },
  'MovieStarPlanet.Polls.AMFPollService.LinkPolls': async (args) => {
    const nums = pollNums(args);
    await db.linkPolls(nums[0] || 0, nums[1] || 0);
    return true;
  },
  'MovieStarPlanet.Polls.AMFPollService.GetPolls': async (args) => {
    const nums = pollNums(args);
    return db.listPollsPaged(nums[0] || 0, nums[1] || 10);
  },
  'MovieStarPlanet.Polls.AMFPollService.GetPollsUnused': async () => db.listUnusedPolls(),

  'MovieStarPlanet.WebService.ScrapBlog.AMFScrapBlogService.GetNewestScrapBlogs': async () =>
    typedAmfObject('flex.messaging.io.ArrayCollection', { source: [] }),
  'MovieStarPlanet.WebService.ScrapBlog.AMFScrapBlogService.GetScrapBlogsByUser': async () =>
    typedAmfObject('flex.messaging.io.ArrayCollection', { source: [] }),


  'MovieStarPlanet.WebService.Awarding.AMFAwardingService.claimAdvertViewAward': async () => {
    return typedAmfObject('MovieStarPlanet.WebService.AmfServiceResultData', {
      Code: -3, Description: 'NO_AD_CAMPAIGN', Data: null,
    });
  },



  'MovieStarPlanet.WebService.UserSession.AMFUserSessionService.loadActorEmail': async (args) => {
    const tail = tailArgs(args);
    const account = await db.findAccountByActorId(Number(tail[0]));
    return typedAmfObject('MovieStarPlanet.DBML.ActorEmail', {
      ActorId: Number(tail[0]) || 0,
      Email: '',
      Name: account ? account.username : '',
      EmailValidated: 2,
      EmailSettings: 0,
    });
  },

  'MovieStarPlanet.WebService.ActorService.AMFActorServiceForWeb.SaveActorSoundMuted': async () => true,






  'MovieStarPlanet.WebService.Logging.AMFLoggingService.ClientLog': async (args) => {
    try {
      const tail = tailArgs(args);
      if (tail.some((a) => typeof a === 'string' && a.includes('[MODERATOR_LOGOUT]'))) {
        lastLogoutRequestAt = Date.now();
      }



      const text = tail.filter((a) => typeof a === 'string').join('\n');
      if (/Error #\d+/.test(text)) {
        require('fs').appendFileSync('logs/client-errors.log',
          `=== ${new Date().toISOString()}\n${text}\n`);
      }
    } catch {}
    return true;
  },


  'MovieStarPlanet.WebService.TagManager.AMFTagManager.GetTagsForSkinClothes': async () => [],
  'MovieStarPlanet.WebService.TagManager.AMFTagManager.GetBackgroundTags': async () => [],









  'MovieStarPlanet.WebService.Shopping.AMFShopContentService.GetClothesFromNewestClothesSection': async (args) => {
    await ensureCatalogReady();
    const tail = tailArgs(args);



    const all = clothesShopClothes().sort(clothByNewness);





    const nums = (Array.isArray(tail) ? tail : []).filter((v) => typeof v === 'number' && Number.isFinite(v));
    const pageSize = nums.length ? Math.max(1, nums[nums.length - 1]) : 50;
    const pageIndex = nums.length > 1 ? Math.max(0, nums[nums.length - 2]) : 0;



    const totalPages = Math.max(1, Math.ceil(all.length / pageSize));
    const page = all.slice(pageIndex * pageSize, pageIndex * pageSize + pageSize);
    return typedAmfObject('MovieStarPlanet.WebService.Shopping.ShopContentService+GetClothesFromNewestClothesSectionReturnType', {
      Clothes: page,
      PageTheme: DEFAULT_SHOP_THEME(),
      KeyBackground: null,
      KeyItem: null,
      PageIndex: pageIndex,
      PageSize: pageSize,
      TotalPages: totalPages,
    });
  },













  'MovieStarPlanet.WebService.Shopping.AMFShopContentService.GetPage': async (args) => {
    const tail = tailArgs(args);
    const pageIndex = Number(tail[0]) || 0;
    const pageSize = Number(tail[1]) || 0;
    const [shopIds, genderIds, , categoryIds, , vipToUse, currencyToUse, search] = [
      tail[2], tail[3], tail[4], tail[5], tail[6], tail[7], tail[8], tail[9],
    ];
    const ANY_KEY = 1 << 30;

    const matches = (filter, value) => {
      const list = asArray(filter).map(Number).filter((n) => Number.isFinite(n));
      if (list.length === 0 || list.includes(ANY_KEY)) return true;
      return list.includes(Number(value));
    };
    const needle = String(search || '').trim().toLowerCase();
    const items = hiddenShopClothes()
      .filter((c) => matches(shopIds, c.ShopId)


        && matches(genderIds, Number(c.RegNewUser) === REGNEWUSER.UNISEX ? 0 : c.RegNewUser)
        && matches(categoryIds, c.ClothesCategoryId)
        && matches(vipToUse, c.Vip)
        && matches(currencyToUse, Number(c.DiamondsPrice) > 0 ? 1 : 0)
        && (!needle || String(c.Name || '').toLowerCase().includes(needle)))
      .sort((a, b) => Number(a.sortorder) - Number(b.sortorder));


    const size = pageSize > 0 ? pageSize : items.length;
    return {
      totalRecords: items.length,
      items: items.slice(pageIndex * size, pageIndex * size + size),
    };
  },



  'MovieStarPlanet.WebService.Shopping.AMFShopContentService.BuyItems': async (args) => {
    const tail = tailArgs(args);
    const actorId = Number(tail[1]);
    const requested = asArray(tail[0])
      .map((r) => Number(r && r.ClothesId))
      .filter((id) => Number.isSafeInteger(id) && CLOTHES_CATALOG[id]
        && isHiddenShopCloth(CLOTHES_CATALOG[id]));
    const ownedBefore = new Set(await db.getClothesForActor(actorId));
    const newIds = requested.filter((id) => !ownedBefore.has(id));
    if (newIds.length === 0) return 0;
    const buyer = await db.findAccountByActorId(actorId);


    const scTotal = await applySpreeDiscount(actorId,
      newIds.reduce((sum, id) => sum + (Number(CLOTHES_CATALOG[id].Price) || 0), 0));
    if (buyer && (Number(buyer.money) || 0) < scTotal) {
      console.log(`[SHOP] hiddenshop buy DENIED actor=${actorId} need=${scTotal}`);
      return 0;
    }
    if (scTotal) await db.addMoney(actorId, -scTotal);
    await db.addClothes(actorId, newIds);
    console.log(`[SHOP] hiddenshop buy actor=${actorId} items=[${newIds.join(',')}] sc=-${scTotal}`);
    return newIds.length;
  },











  'MovieStarPlanet.WebService.Shopping.AMFShopContentService.GetClothesByCategoryWithSubCategory': async (args) => {
    await ensureCatalogReady();
    const tail = tailArgs(args);
    const catId = Number(tail[1]);
    const pageIndex = Number(tail[3]) || 0;
    const pageSize = Number(tail[4]) || 50;
    const items = clothesShopClothes().filter((c) =>
      shopCategoryMatches(c.ClothesCategoryId, catId));
    return pagerResult(items, pageIndex, pageSize);
  },
  'MovieStarPlanet.WebService.Shopping.AMFShopContentService.GetClothesByCategory': async (args) => {
    await ensureCatalogReady();
    const tail = tailArgs(args);
    const catId = Number(tail[1]);
    const pageIndex = Number(tail[2]) || 0;
    const pageSize = Number(tail[3]) || 50;
    const items = clothesShopClothes().filter((c) =>
      shopCategoryMatches(c.ClothesCategoryId, catId));
    return pagerResult(items, pageIndex, pageSize);
  },
  'MovieStarPlanet.WebService.Shopping.AMFShopContentService.GetClothesSearch': async (args) => {
    await ensureCatalogReady();
    const tail = tailArgs(args);
    const search = String(tail[1] || '').trim().toLowerCase();
    const catId = Number(tail[2]);
    const pageIndex = Number(tail[3]) || 0;
    const pageSize = Number(tail[4]) || 50;
    const items = clothesShopClothes().filter((c) =>
      shopCategoryMatches(c.ClothesCategoryId, catId)
      && (!search || String(c.Name || '').toLowerCase().includes(search)));
    return pagerResult(items, pageIndex, pageSize);
  },
  'MovieStarPlanet.WebService.Shopping.AMFShopContentService.GetItemsFromNewestItemsSection': async (args) => {
    await ensureCatalogReady();
    const tail = tailArgs(args);



    const pageIndex = Number(tail[0]) || 0;
    const pageSize = Number(tail[1]) || 9;
    const pool = itemShopProps().slice().sort(clothByNewness);
    return typedAmfObject('MovieStarPlanet.WebService.Shopping.ShopContentService+GetItemsFromNewestItemsSectionReturnType', {
      Clothes: pool.slice(pageIndex * pageSize, pageIndex * pageSize + pageSize),
      KeyItem: null,
      KeyBackground: null,
      PageIndex: pageIndex,
      PageSize: pageSize,
      TotalPages: Math.ceil(pool.length / pageSize),
      ThemeUrl: '',
    });
  },
  'MovieStarPlanet.WebService.Shopping.AMFShopContentService.GetItemsFromNewestItemsSectionByThemeId': async () => (
    typedAmfObject('MovieStarPlanet.WebService.Shopping.ShopContentService+GetItemsFromNewestItemsSectionReturnType', {
      Clothes: [],
      KeyItem: null,
      KeyBackground: null,
      PageIndex: 0,
      PageSize: 0,
      TotalPages: 0,
      ThemeUrl: '',
    })
  ),



  'MovieStarPlanet.WebService.Shopping.AMFShopContentService.GetItemsByCategory': async (args) => {
    await ensureCatalogReady();
    const tail = tailArgs(args);
    return pagerResult(itemShopPool(tail[0]), Number(tail[1]) || 0, Number(tail[2]) || 15);
  },


  'MovieStarPlanet.WebService.Shopping.AMFShopContentService.GetItemsHighscore': async (args) => {
    await ensureCatalogReady();
    const tail = tailArgs(args);
    return pagerResult(itemShopProps(), Number(tail[0]) || 0, Number(tail[1]) || 10);
  },










  'MovieStarPlanet.WebService.Highscore.AMFHighscoreService.GetHighscoreActor': async (args) => {
    const tail = args.length > 1 ? args.slice(1) : args;
    const [reqActorId, forFriends, lastWeek, orderBy, pageIndex, pageSize] = tail;
    void reqActorId; void forFriends;
    const recentOnly = !!lastWeek;
    const order = String(orderBy || 'LEVEL').toUpperCase();
    const page = Math.max(0, Number(pageIndex) || 0);
    const size = Math.min(100, Math.max(1, Number(pageSize) || 10));
    let rows = [];
    try {
      rows = await db.listHighscoreActors();
    } catch { rows = []; }
    if (recentOnly) {
      const cutoff = Date.now() - 7 * 24 * 3600 * 1000;
      rows = rows.filter((r) => {
        const t = Date.parse(r.lastLogin);
        return Number.isFinite(t) && t >= cutoff;
      });
    }
    if (order === 'LEVEL') {
      rows.sort((a, b) => (b.level - a.level) || (b.fame - a.fame) || (a.actorId - b.actorId));
    } else {
      rows.sort((a, b) => (b.money - a.money) || (b.fame - a.fame) || (a.actorId - b.actorId));
    }
    const totalRecords = rows.length;
    const items = rows.slice(page * size, page * size + size).map((r) => {
      let lastLogin = null;
      const t = Date.parse(r.lastLogin);
      if (Number.isFinite(t)) lastLogin = new Date(t);
      return typedAmfObject('MovieStarPlanet.DBML.ActorHighscore', {
        ActorId: r.actorId,
        Name: r.username,
        Level: r.level,
        Money: r.money,
        Fame: r.fame,
        Fortune: r.money,
        FriendCount: 0,
        IsExtra: 0,
        RoomLikes: 0,
        LastLogin: lastLogin,
        MembershipPurchasedDate: null,
        MembershipTimeoutDate: null,
        VipTier: r.vipTier,
        SortedBy: String(orderBy || 'LEVEL'),
      });
    });
    return { totalRecords, items };
  },
  'MovieStarPlanet.WebService.Shopping.AMFShopContentService.GetItemsByLatestFriendsPurchases': async () => ({
    totalRecords: 0,
    items: [],
  }),



  'MovieStarPlanet.WebService.Shopping.AMFShopContentService.GetItemsSearch': async (args) => {
    await ensureCatalogReady();
    const tail = tailArgs(args);
    const term = String(tail[1] || '').toLowerCase();
    const pool = itemShopPool(tail[0]).filter((c) =>
      !term || String(c.Name || '').toLowerCase().includes(term));
    return pagerResult(pool, Number(tail[3]) || 0, Number(tail[4]) || 15);
  },








  'MovieStarPlanet.WebService.Spending.AMFSpendingService.BuyClothes': async (args) => {
    await ensureCatalogReady();
    const tail = tailArgs(args);
    const actorId = Number(tail[0]);
    const rels = asArray(tail[1]);
    const ids = rels
      .map((r) => Number(r && r.ClothesId))
      .filter((id) => Number.isSafeInteger(id) && CLOTHES_CATALOG[id]);





    if (ids.some((id) => isHiddenShopCloth(CLOTHES_CATALOG[id]))) {
      return { Code: -1, Description: 'HIDDEN_SHOP', Data: null };
    }


    if (ids.some((id) => Number(CLOTHES_CATALOG[id].Vip) === 2) && !(await isVipActor(actorId))) {
      return { Code: -1, Description: 'VIP_CLOTH', Data: null };
    }
    const ownedBefore = new Set(await db.getClothesForActor(actorId));
    const newIds = ids.filter((id) => !ownedBefore.has(id));
    let scTotal = 0;
    let diaTotal = 0;
    for (const id of newIds) {
      scTotal += Number(CLOTHES_CATALOG[id].Price) || 0;
      diaTotal += Number(CLOTHES_CATALOG[id].DiamondsPrice) || 0;
    }
    scTotal = await applySpreeDiscount(actorId, scTotal);
    const buyer = await db.findAccountByActorId(actorId);
    if (buyer && (Number(buyer.money) || 0) < scTotal) {
      return { Code: -1, Description: 'NOT_ENOUGH_MONEY', Data: null };
    }
    if (buyer && (Number(buyer.diamonds) || 0) < diaTotal) {
      return { Code: -1, Description: 'NOT_ENOUGH_DIAMONDS', Data: null };
    }
    if (scTotal) await db.addMoney(actorId, -scTotal);
    if (diaTotal) await db.addDiamonds(actorId, -diaTotal);
    await db.addClothes(actorId, ids);




    const colorPairs = rels
      .map((r) => ({ clothesId: Number(r && r.ClothesId), color: r && r.Color != null ? String(r.Color) : '' }))
      .filter((p) => Number.isSafeInteger(p.clothesId) && CLOTHES_CATALOG[p.clothesId]);
    if (colorPairs.length > 0) await db.setWornClothesColors(actorId, colorPairs);
    console.log(`[ECONOMY] buy actor=${actorId} items=[${ids.join(',')}] colors=[${colorPairs.map((p) => p.clothesId + ':' + p.color).join(';')}] sc=-${scTotal} diamonds=-${diaTotal}`);







    const wearRequested = rels
      .filter((r) => Number(r && r.IsWearing == null ? 1 : r.IsWearing) !== 0)
      .map((r) => Number(r && r.ClothesId))
      .filter((id) => Number.isSafeInteger(id) && CLOTHES_CATALOG[id]);
    const worn = await db.setWornClothes(actorId,
      [...await db.getWornClothesForActor(actorId), ...wearRequested]);
    const account = await db.findAccountByActorId(actorId);
    const gender = String(account && account.gender || 'female').toLowerCase() === 'male' ? 'male' : 'female';
    const details = account ? buildActorDetails({
      actorId,
      username: account.username,
      level: account.level,
      gender,
      skinSwf: account.skin_swf || (gender === 'male' ? 'maleskin' : 'femaleskin'),
      skinColor: account.skin_color || '0xFEC289',
      noseId: account.nose_id || 1,
      eyeId: account.eye_id || 1,
      mouthId: account.mouth_id || 1,
      money: account.money || 0,
      eyeColors: account.eye_colors || '0x0000ff',
      mouthColors: account.mouth_colors || '0xff0000',
      fame: account.fame || 0,
      diamonds: account.diamonds || 0,
      moderator: account.moderator || 0,
      vipTier: account.vip_tier ?? -1,
      totalVipDays: account.total_vip_days || 0,
  friendCountVip: account.friend_count_vip || 0,
      membershipTimeout: account.membership_timeout || '',
      lastTransactionId: account.lastTransactionId || 0,
      autographsGiven: account.autographs_given || 0,
      autographsReceived: account.autographs_received || 0,
lastAutographAt: account.last_autograph_at || '',
diamondProfileUntil: account.diamondProfileUntil || '',
...(await actorSocialExtras(account)),
    }) : null;
    return {
      Code: 0,
      Description: '',
      Data: { items: buildActorClothesRels(actorId, ids, worn, await db.getWornClothesColors(actorId)), actorDetails: details, awardedFame: 0 },
    };
  },


  'MovieStarPlanet.WebService.MovieStar.AMFMovieStarService.UpdateClothes': async (args) => {
    const tail = tailArgs(args);
    await db.setWornClothes(Number(tail[0]), tail[1]);
    return true;
  },

  'MovieStarPlanet.WebService.MovieStar.AMFMovieStarService.GetActorClothesRelList': async (args) => {
    const tail = tailArgs(args);
    const actorId = Number(tail[0]);
    const relIds = asArray(tail[1]).map(Number).filter((n) => Number.isSafeInteger(n));
    const worn = await db.getWornClothesForActor(actorId);
    const owned = await db.getClothesForActor(actorId);
    const have = new Set(owned);
    const kept = relIds.filter((id) => have.has(id) && CLOTHES_CATALOG[id]);
    return buildActorClothesRels(actorId, kept, worn, await db.getWornClothesColors(actorId));
  },

  'MovieStarPlanet.WebService.MovieStar.AMFMovieStarService.LoadActorItems': async (args) => {
    const tail = tailArgs(args);
    const actorId = Number(tail[0]);
    const worn = await db.getWornClothesForActor(actorId);
    return buildActorClothesRels(actorId, await db.getClothesForActor(actorId), worn, await db.getWornClothesColors(actorId));
  },





  'MovieStarPlanet.WebService.MovieStar.AMFMovieStarService.LoadActorGiftableItems': async (args) => {
    const actorId = resolveActorId(Number(tailArgs(args)[0]));
    if (!actorId) return [];
    const worn = await db.getWornClothesForActor(actorId);
    return buildActorClothesRels(actorId, await db.getClothesForActor(actorId), worn, await db.getWornClothesColors(actorId));
  },














  'MovieStarPlanet.WebService.MovieStar.AMFMovieStarService.LoadRoomItems': async () => [],














  'MovieStarPlanet.WebService.Forums.AMFForumService.GetForums': async () => ({
    result: typedAmfObject('flex.messaging.io.ArrayCollection', {
      source: [
        { ForumId: 9, Name: 'Friends Fun', Description: 'Chat with friends' },
        { ForumId: 10, Name: 'Movies', Description: 'Talk about movies' },
        { ForumId: 11, Name: 'Games', Description: 'Talk about games' },
        { ForumId: 12, Name: 'Help', Description: 'Ask for help' },
        { ForumId: 13, Name: 'VIP', Description: 'VIP lounge' },
        { ForumId: 14, Name: 'MovieStarPlanet', Description: 'All about MSP' },
      ],
    }),
  }),






  'MovieStarPlanet.WebService.Forums.AMFForumService.GetFilteredTopics': async (args) => {
    const tail = tailArgs(args);
    const forumId = Number(tail[0]) || 0;
    const filterId = Number(tail[1]) || 1;
    const actorId = Number(tail[2]) || 0;
    const pageIndex = Math.max(0, Number(tail[3]) || 0);
    const pageSize = Math.max(1, Number(tail[4]) || 10);
    const r = await db.getFilteredTopics(forumId, filterId, actorId, pageIndex, pageSize);
    const items = [];
    for (const t of r.items) items.push(await forumTopicResult(t, actorId));
    return typedAmfObject('MovieStarPlanet.WebService.Forums.AMFForumService+PagedTopicResultList', {
      TotalRecords: r.total,
      Pageindex: r.page,
      Pagesize: r.size,
      Items: items,
    });
  },

  'MovieStarPlanet.WebService.Forums.AMFForumService.GetTopic': async (args) => {
    const tail = tailArgs(args);
    const t = await db.getForumTopic(tail[0]);
    if (!t) return null;
    return forumTopicResult(t, Number(tail[1]) || 0);
  },

  'MovieStarPlanet.WebService.Forums.AMFForumService.GetPosts': async (args) => {
    const tail = tailArgs(args);
    const r = await db.getTopicPosts(tail[0], tail[1], tail[2]);
    const items = [];
    for (const p of r.items) items.push(await forumPostResult(p));
    return typedAmfObject('MovieStarPlanet.WebService.Forums.AMFForumService+PagedPostList', {
      TotalRecords: r.total, Pageindex: r.page, Pagesize: r.size, Items: items,
    });
  },


  'MovieStarPlanet.WebService.Forums.AMFForumService.GetPostData': async (args) => {
    const tail = tailArgs(args);
    const p = await db.getForumPost(tail[0]);
    return p ? forumPostResult(p) : null;
  },

  'MovieStarPlanet.WebService.Forums.AMFForumService.GetPostAmount': async (args) => {
    const tail = tailArgs(args);
    const t = await db.getForumTopic(tail[0]);
    return t ? Number(t.postCount) || 0 : 0;
  },




  'MovieStarPlanet.WebService.Forums.AMFForumService.CheckAllowedCreateTopic': async () => [0, 0, 0, 0, 0, 0],







  'MovieStarPlanet.WebService.Forums.AMFForumService.CreateTopic': async (args) => {
    const tail = tailArgs(args);
    const topicId = await db.createForumTopic(tail[1], tail[0], tail[2], tail[3], tail[4], {
      chatLogId: tail[5],
    });
    return topicId
      ? forumCreateResult([topicId], FORUM_CREATE_OK)
      : forumCreateResult('', FORUM_CREATE_FAILED);
  },






  'MovieStarPlanet.WebService.Forums.AMFForumService.AdminCreateTopic': async (args) => {
    const tail = tailArgs(args);
    const mod = await forumModerator(tail[0], tail[1]);
    if (!mod) return forumCreateResult('', FORUM_CREATE_FAILED);
    const topicId = await db.createForumTopic(tail[2], mod.actor_id, tail[3], tail[5], tail[6], {
      type: tail[4], chatLogId: tail[7],
    });
    return topicId
      ? forumCreateResult([topicId], FORUM_CREATE_OK)
      : forumCreateResult('', FORUM_CREATE_FAILED);
  },





  'MovieStarPlanet.WebService.Forums.AMFForumService.CreateTopicPoll': async (args) => {
    const tail = tailArgs(args);
    const answers = asArray(tail[3]);
    if (!answers.length) return forumCreateResult('', FORUM_CREATE_FAILED);
    const r = await db.createForumTopicPoll(tail[1], tail[0], tail[2], answers, {
      chatLogId: tail[4],
    });
    return r ? forumCreateResult(r.topicId, FORUM_CREATE_OK) : forumCreateResult('', FORUM_CREATE_FAILED);
  },


  'MovieStarPlanet.WebService.Forums.AMFForumService.AdminCreateTopicPoll': async (args) => {
    const tail = tailArgs(args);
    const mod = await forumModerator(tail[5], tail[6]);
    const answers = asArray(tail[3]);
    if (!mod || !answers.length) return forumCreateResult('', FORUM_CREATE_FAILED);
    const r = await db.createForumTopicPoll(tail[1], mod.actor_id, tail[2], answers, {
      type: tail[4], chatLogId: tail[7],
    });
    return r ? forumCreateResult(r.topicId, FORUM_CREATE_OK) : forumCreateResult('', FORUM_CREATE_FAILED);
  },






  'MovieStarPlanet.WebService.Forums.AMFForumService.CreatePost': async (args) => {
    const tail = tailArgs(args);
    const id = await db.createForumPost(tail[1], tail[0], tail[2], tail[3], tail[4]);
    return [id ? 0 : 1];
  },
  'MovieStarPlanet.WebService.Forums.AMFForumService.UpdateTopic': async () => true,
  'MovieStarPlanet.WebService.Forums.AMFForumService.UpdatePost': async () => true,




  'MovieStarPlanet.WebService.Forums.AMFForumService.DeleteTopic': async (args) => {
    const tail = tailArgs(args);
    const mod = await forumModerator(tail[1], tail[2]);
    if (!mod) return 2;
    return (await db.deleteForumTopic(tail[0])) ? 0 : 2;
  },



  'MovieStarPlanet.WebService.Forums.AMFForumService.DeletePost': async (args) => {
    const tail = tailArgs(args);
    const mod = await forumModerator(tail[1], tail[2]);
    if (!mod) return 2;
    return forumDeletePostResult(tail[0]);
  },



  'MovieStarPlanet.WebService.Forums.AMFForumService.UserDeletePost': async (args) => {
    const tail = tailArgs(args);
    const post = await db.getForumPost(tail[1]);
    if (!post || Number(post.actorId) !== Number(tail[0])) return 2;
    return forumDeletePostResult(tail[1]);
  },





  'MovieStarPlanet.WebService.Forums.AMFForumService.ToggleSticky': async (args) => {
    const tail = tailArgs(args);
    const mod = await forumModerator(tail[0], tail[1]);
    if (!mod) return -1;
    return db.toggleForumSticky(tail[2], tail[3]);
  },






  'MovieStarPlanet.WebService.AnchorCharacter.AMFAnchorCharacterService.GetAnchorCharacterList': async () => [
    typedAmfObject('MovieStarPlanet.Model.AnchorCharacter.ValueObjects.AnchorCharacterInfoVO', {
      ActorId: 3, Name: 'Pixi Star', IsSponsored: false, CanUseInContent: true,
      IsOnline: true, LastUpdated: new Date(), ReactivationMessage: '', WelcomeMessage: '',
      CharacterType: 1,
    }),
    typedAmfObject('MovieStarPlanet.Model.AnchorCharacter.ValueObjects.AnchorCharacterInfoVO', {
      ActorId: 4, Name: 'Zac Sky', IsSponsored: false, CanUseInContent: true,
      IsOnline: true, LastUpdated: new Date(), ReactivationMessage: '', WelcomeMessage: '',
      CharacterType: 1,
    }),
  ],





  'MovieStarPlanet.WebService.Friendships.AMFFriendshipService.GetFriendListWithNameAndScore': async (args) => {
    const tail = tailArgs(args);
    const ids = await db.listFriends(Number(tail[0]));
    const rows = [];
    for (const id of ids) {
      const row = await friendDataRow(id);
      if (row) rows.push(row);
    }



    xmpp.markFriendListParsed(Number(tail[0]));
    return rows;
  },
  'MovieStarPlanet.WebService.Friendships.AMFFriendshipService.GetFriendList': async (args) => {
    const tail = tailArgs(args);
    const ids = await db.listFriends(Number(tail[0]));
    const rows = [];
    for (const id of ids) {
      const row = await friendDataRow(id);
      if (row) rows.push(row);
    }
    xmpp.markFriendListParsed(Number(tail[0]));
    return rows;
  },




  'MovieStarPlanet.WebService.Friendships.AMFFriendshipService.ApproveFriendship': async (args) => {
    const tail = args.length > 1 ? args.slice(1) : args;
    const myId = Number(tail[0]);
    const friendId = Number(tail[1]);
    if ((friendId === 3 || friendId === 4) && Number.isFinite(myId)) {
      await db.setAnchorState(myId, true, 2);
    }
    await db.approveFriendship(myId, friendId);



    xmpp.announceFriendship(myId, friendId).catch(() => {});
    return '';
  },





  'MovieStarPlanet.WebService.Friendships.AMFFriendshipService.RequestFriendship': async (args) => {
    const tail = tailArgs(args);
    await db.requestFriend(Number(tail[0]), Number(tail[1]), String(tail[2] || ''));
    return true;
  },
  'MovieStarPlanet.WebService.Friendships.AMFFriendshipService.RejectFriendShip': async (args) => {
    const tail = tailArgs(args);
    await db.removeFriendship(Number(tail[0]), Number(tail[1]));
    xmpp.forgetFriendship(Number(tail[0]), Number(tail[1]));
    return true;
  },
  'MovieStarPlanet.WebService.Friendships.AMFFriendshipService.DeleteFriendship': async (args) => {
    const tail = tailArgs(args);
    await db.removeFriendship(Number(tail[0]), Number(tail[1]));
    xmpp.forgetFriendship(Number(tail[0]), Number(tail[1]));
    return true;
  },
  'MovieStarPlanet.WebService.Friendships.AMFFriendshipService.GetFriendShipStatus': async (args) => {
    const tail = tailArgs(args);
    return db.friendshipStatus(Number(tail[0]), Number(tail[1]));
  },



  'MovieStarPlanet.WebService.Friendships.AMFFriendshipService.AskToBeMySpecialFriend': async (args) => {
    const tail = tailArgs(args);
    const a = tail[0] || {};
    await db.askSpecial(Number(a.ActorId), Number(a.NewMySpecialFriendActorId), 1, Number(a.CurrentMySpecialFriendActorId));
    return true;
  },
  'MovieStarPlanet.WebService.Friendships.AMFFriendshipService.AcceptMySpecialFriend': async (args) => {
    const tail = tailArgs(args);
    const a = tail[0] || {};
    await db.acceptSpecial(Number(a.ActorId), Number(a.FriendToAcceptId), Number(a.FriendType) || 1, Number(a.FriendToBreakUpId));
    return true;
  },
  'MovieStarPlanet.WebService.Friendships.AMFFriendshipService.RejectMySpecialFriend': async (args) => {
    const tail = tailArgs(args);
    const a = tail[0] || {};
    await db.rejectSpecial(Number(a.ActorId), Number(a.FriendToRejectId), Number(a.FriendType) || 1);
    return true;
  },








  'MovieStarPlanet.WebService.Friendships.AMFFriendshipService.AskToBeBoyFriend': async (args) => {
    const tail = tailArgs(args);
    await db.askSpecial(Number(tail[0]), Number(tail[1]), 0, 0);




    return false;
  },
  'MovieStarPlanet.WebService.Friendships.AMFFriendshipService.AcceptBoyfriend': async (args) => {
    const tail = tailArgs(args);
    await db.acceptSpecial(Number(tail[0]), Number(tail[1]), 0, 0);
    return true;
  },
  'MovieStarPlanet.WebService.Friendships.AMFFriendshipService.RejectBoyfriend': async (args) => {
    const tail = tailArgs(args);
    await db.rejectSpecial(Number(tail[0]), Number(tail[1]), 0);
    return true;
  },
  'MovieStarPlanet.WebService.Friendships.AMFFriendshipService.BreakUp': async (args) => {
    const tail = tailArgs(args);
    await db.breakUpSpecial(Number(tail[0]), Number(tail[1]), Number(tail[2]));
    return true;
  },

  'MovieStarPlanet.WebService.AnchorCharacter.AMFAnchorCharacterService.UpdateLastInviteSent': async () => true,
  'MovieStarPlanet.WebService.AnchorCharacter.AMFAnchorCharacterService.UpdateLastStatusSeen': async () => true,





  'MovieStarPlanet.WebService.BeautyClinic.AMFBeautyClinicService.LoadDataForBeautyClinic': async () =>
    buildBeautyClinicData(),







  'MovieStarPlanet.WebService.BeautyClinic.AMFBeautyClinicService.LoadModeratorDataForBeautyClinic': async () =>
    buildBeautyClinicData(),





  'MovieStarPlanet.WebService.BeautyClinic.AMFBeautyClinicService.BuyBeautyClinicItems': async (args) => {
    const tail = args.length > 1 ? args.slice(1) : args;
    const [actorId, eyeId, eyeShadowId, noseId, mouthId, eyeColors, eyeShadowColors, mouthColors, skinColor] = tail;
    const fields = {};






    let scTotal = 0;
    const pick = (catalog, id) => {
      const item = catalog[Number(id)];
      return item && item.SWF ? item : null;
    };
    if (Number(eyeId) >= 0) {
      const hit = pick(EYE_CATALOG, eyeId);



      if (hit) {
        fields.eyeId = Number(eyeId); fields.eyeSwf = String(hit.SWF);
        fields.eyeDragonbone = hit.DragonBone ? 1 : 0;
        scTotal += Number(hit.Price) || 0;
      }
    }
    if (Number(eyeShadowId) >= 0) fields.eyeShadowId = Number(eyeShadowId);
    if (Number(noseId) >= 0) {
      const hit = pick(NOSE_CATALOG, noseId);
      if (hit) {
        fields.noseId = Number(noseId); fields.noseSwf = String(hit.SWF);
        scTotal += Number(hit.Price) || 0;
      }
    }
    if (Number(mouthId) >= 0) {
      const hit = pick(MOUTH_CATALOG, mouthId);
      if (hit) {
        fields.mouthId = Number(mouthId); fields.mouthSwf = String(hit.SWF);
        scTotal += Number(hit.Price) || 0;
      }
    }
    if (eyeColors) fields.eyeColors = String(eyeColors);
    if (eyeShadowColors) fields.eyeShadowColors = String(eyeShadowColors);
    if (mouthColors) fields.mouthColors = String(mouthColors);
    if (skinColor) {
      fields.skinColor = String(skinColor);
      scTotal += 300;
    }
    const buyer = await db.findAccountByActorId(Number(actorId));
    if (buyer && (Number(buyer.money) || 0) < scTotal) {
      return { Code: -1, Description: 'BEAUTY_CLINIC_BUY_INSUFFICIENT_FUNDS' };
    }
    if (scTotal) await db.addMoney(Number(actorId), -scTotal);
    await db.updateFace(Number(actorId), fields);
    console.log(`[ECONOMY] beautybuy actor=${actorId} sc=-${scTotal} eye=${eyeId} nose=${noseId} mouth=${mouthId} skin=${skinColor ? 'yes' : 'no'}`);
    return { Code: 0, Description: '' };
  },










































  'MovieStarPlanet.WebService.Looks.AMFLookService.GetRandomLookByLikes': async () =>
    typedAmfObject('MovieStarPlanet.DBML.Look', {
      LookId: 0,
      ActorId: 0,
      Created: null,
      Headline: '',
      LookData: null,
      Likes: 0,
      Sells: 0,
      CreatorId: 0,
      LastEditedOn: null,
    }),













  'MovieStarPlanet.WebService.Payment.AMFPaymentService.GetCurrentPaymentPossibilities': async () => ({
    Code: 0,
    Description: '',
    Data: { source: [] },
  }),









  'MovieStarPlanet.WebService.AMFActorService.IsNameBlocked': async () => false,
  'MovieStarPlanet.WebService.AMFActorService.IsActorNameUsed': async () => false,













  'MovieStarPlanet.WebService.AMFActorService.LoadModeratorInformation': async (args) => {
    const actorId = anchorIdFor(Number(args.length > 1 ? args[1] : args[0]));
    const account = await db.findAccountByActorId(actorId);
    const lock = db.lockState(account);
    const closed = Boolean(account && account.banned);
    const permanent = lock.secondsUntil > 10 * 365 * 86400;
    const penalised = (lock.isLocked || lock.isDeleted || closed) && account;
    const now = new Date();
    return {
      Object: {
        CombatCategorisation: penalised ? {
          ActorId: actorId,
          Category: closed ? 'CB' : 'OV',
          Level: 1,
          DurationMinutes: permanent ? 0 : Math.max(1, Math.round(lock.secondsUntil / 60)),
          CombatAction: closed || permanent ? 6 : 5,
          CombatModerator: 0,
          DateCreated: now,
          DateProcessed: now,
        } : null,
        BehaviourStatus: Number(account && account.behaviourStatus) || 0,
        LockedText: lock.text,
        LockedUntilText: String(lock.secondsUntil),
      },
    };
  },
};










function buildClickItem(c) {
  return typedAmfObject('MovieStarPlanet.DBML.ClickItem', {
    ClickItemId: Number(c.clickItemId),
    Name: String(c.name || ''),
    Description: String(c.description || ''),
    Price: Number(c.price) || 0,
    SWF: String(c.swf || ''),
    Data: null,
    isNew: 0,
    Discount: Number(c.discount) || 0,
    ThemeId: Number(c.themeId) || 0,
    DiamondsPrice: Number(c.diamondsPrice) || 0,
    MaxStage: Number(c.maxStage) || 1,
  });
}
function buildActorClickItem(rel) {
  return typedAmfObject('MovieStarPlanet.DBML.ActorClickItemRel', {
    ActorClickItemRelId: Number(rel.actorClickItemRelId),
    ActorId: Number(rel.actorId),
    ClickItemId: Number(rel.clickItemId),
    FoodPoints: Number(rel.foodPoints) || 0,
    Stage: Number(rel.stage) || 1,
    Name: String(rel.name || ''),
    LastFeedTime: rel.lastFeedTime ? new Date(rel.lastFeedTime) : new Date(0),
    Data: null,
    x: Number(rel.x) || 0,
    y: Number(rel.y) || 0,
    LastWashTime: rel.lastWashTime ? new Date(rel.lastWashTime) : new Date(0),
    PlayPoints: Number(rel.playPoints) || 0,
    AtHotelUntil: rel.atHotelUntil ? new Date(rel.atHotelUntil) : new Date(0),
  });
}

async function actorIdFromArgs(args, fallbackIndex = 0) {
  const id = Number((tailArgs(args)[fallbackIndex]));
  if (Number.isSafeInteger(id) && id > 0) {

    return resolveActorId(id);
  }
  const ticket = Array.isArray(args) && args[0] ? args[0].Ticket || args[0].ticket : null;
  if (ticket) {
    const actorId = await db.findActorIdByTicket(String(ticket));
    if (actorId) return actorId;
  }
  return null;
}

const PET_OPERATIONS = {

  'MovieStarPlanet.WebService.Pets.AMFPetService.GetClickItems': async () => {
    await ensureCatalogReady();
    return (await db.listClickItems()).map(buildClickItem);
  },


  'MovieStarPlanet.WebService.Pets.AMFPetService.GetClickItemsForActor': async (args) => {
    const actorId = await actorIdFromArgs(args);
    if (!actorId) return [];
    return (await db.listActorClickItems(actorId)).map(buildActorClickItem);
  },
  'MovieStarPlanet.WebService.Pets.AMFPetService.GetClickItemsForActorWithPrice': async (args) => {
    const actorId = await actorIdFromArgs(args);
    if (!actorId) return [];
    const owned = await db.listActorClickItems(actorId);
    const catalog = new Map((await db.listClickItems()).map((c) => [Number(c.clickItemId), c]));
    return owned.map((rel) => {
      const c = catalog.get(Number(rel.clickItemId));
      return {
        ActorClickItem: buildActorClickItem(rel),
        Price: c ? Number(c.price) || 0 : 0,
      };
    });
  },

  'MovieStarPlanet.WebService.Pets.AMFPetService.GetClickItemsForPetHotel': async (args) => {
    const actorId = await actorIdFromArgs(args);
    if (!actorId) return [];
    return (await db.listActorClickItems(actorId)).map(buildActorClickItem);
  },
  'MovieStarPlanet.WebService.Pets.AMFPetService.GetActorClickItem': async (args) => {
    const relId = Number(tailArgs(args)[0]);
    if (!Number.isSafeInteger(relId)) return null;
    const rel = await db.getActorClickItem(relId);
    return rel ? buildActorClickItem(rel) : null;
  },
  'MovieStarPlanet.WebService.Pets.AMFPetService.BuyClickItem': async (args) => {
    const t = tailArgs(args);
    const actorId = Number(t[0]);
    const clickItemId = Number(t[1]);
    if (!Number.isSafeInteger(actorId) || !Number.isSafeInteger(clickItemId)) return false;
    const item = (await db.listClickItems()).find((c) => Number(c.clickItemId) === clickItemId);
    if (!item) return false;
    const acct = await db.findAccountByActorId(actorId);
    if (!acct) return false;
    const price = Number(item.price) || 0;
    if ((Number(acct.money) || 0) < price) return false;
    if (price > 0) await db.updateAccountFields(actorId, { money: Number(acct.money) - price });
    const rel = await db.grantClickItem(actorId, clickItemId, { name: String(item.name || '') });
    console.log(`[PET] actor ${actorId} bought clickItem ${clickItemId} -> rel ${rel.actorClickItemRelId}`);
    return buildActorClickItem(rel);
  },
  'MovieStarPlanet.WebService.Pets.AMFPetService.SavePetName': async (args) => {
    const t = tailArgs(args);
    const rel = await db.updateActorClickItem(Number(t[0]), { name: String(t[1] || '') });
    return rel ? buildActorClickItem(rel) : false;
  },
  'MovieStarPlanet.WebService.Pets.AMFPetService.SaveClickItemLocations': async (args) => {
    for (const loc of asArray(tailArgs(args)[0])) {


      const relId = Number(loc && (loc.actorClickItemRelId ?? loc.ActorClickItemRelId));
      if (!Number.isSafeInteger(relId)) continue;
      await db.updateActorClickItem(relId, { x: Number(loc.x) || 0, y: Number(loc.y) || 0 });
    }
    return true;
  },
  'MovieStarPlanet.WebService.Pets.AMFPetService.FeedPet': async (args) => {
    const t = tailArgs(args);
    const rel = await db.updateActorClickItem(Number(t[0]), {
      foodPoints: Number(t[1]) || 0, lastFeedTime: new Date(),
    });
    return rel ? buildActorClickItem(rel) : false;
  },
  'MovieStarPlanet.WebService.Pets.AMFPetService.PlayedPetGame': async (args) => {
    const t = tailArgs(args);
    const rel = await db.updateActorClickItem(Number(t[0]), {
      playPoints: Number(t[1]) || 0, lastFeedTime: new Date(),
    });
    return rel ? buildActorClickItem(rel) : false;
  },
  'MovieStarPlanet.WebService.Pets.AMFPetService.WashPet': async (args) => {
    const t = tailArgs(args);
    const rel = await db.updateActorClickItem(Number(t[1]), { lastWashTime: new Date() });
    return rel ? buildActorClickItem(rel) : false;
  },
  'MovieStarPlanet.WebService.Pets.AMFPetService.CheckInPetHotel': async (args) => {
    const t = tailArgs(args);
    const until = new Date(Date.now() + (Number(t[2]) || 1) * 86400000);
    const rel = await db.updateActorClickItem(Number(t[1]), { atHotelUntil: until });
    return rel ? buildActorClickItem(rel) : false;
  },
  'MovieStarPlanet.WebService.Pets.AMFPetService.CheckOutPetHotel': async (args) => {
    const t = tailArgs(args);
    const rel = await db.updateActorClickItem(Number(t[1]), { atHotelUntil: new Date(0) });
    return rel ? buildActorClickItem(rel) : false;
  },
};




const ANIMATION_CATEGORIES = {
  14: 'Acting & Dancing', 15: 'Love & Emotions', 16: 'Fighting', 17: 'Poses',
  18: 'Fun & Cool', 19: 'Party & Fashion', 20: 'Wild & Crazy', 21: 'Sporty',
  22: 'Animals & Pets', 23: 'Basic',
};
function buildAnimation(a) {
  return typedAmfObject('MovieStarPlanet.DBML.Animation', {

    Name: String(a.name || ''),
    Price: Number(a.price) || 0,
    Level: Number(a.level) || 1,



    Vip: Math.max(0, Number(a.vip) || 0),
    Deleted: 0,
    isNew: 0,
    Discount: 0,
    DiamondsPrice: Number(a.diamondsPrice) || 0,
    ThemeId: 0,

    AnimationId: Number(a.animationId),
    FrameLabel: String(a.frameLabel || ''),
    AnimationCategoryId: Number(a.animationCategoryId) || 23,
    LevelId: Number(a.levelId) || 1,
    purchased: false,
    AnimationCategory: typedAmfObject('MovieStarPlanet.DBML.AnimationCategory', {
      AnimationCategoryId: Number(a.animationCategoryId) || 23,
      Name: ANIMATION_CATEGORIES[Number(a.animationCategoryId)] || 'Basic',
    }),


    LastUpdated: a.updatedAt ? new Date(a.updatedAt) : new Date(),
    IsLoop: a.isLoop === false ? false : true,
    actorAnimationRelId: -1,
    GivenFreeToUsers: !!a.givenFreeToUsers,
    DragonbonesCompatible: false,
  });
}
function buildActorAnimation(rel, anim) {
  return typedAmfObject('MovieStarPlanet.DBML.ActorAnimationRel', {
    ActorAnimationRelId: Number(rel.actorAnimationRelId),
    ActorId: Number(rel.actorId),
    AnimationId: Number(rel.animationId),
    Animation: buildAnimation(anim),
  });
}

const ANIMATION_OPERATIONS = {
  'MovieStarPlanet.WebService.Media.AMFMediaService.GetAnimations': async () => {
    await ensureCatalogReady();
    return (await db.listAnimations()).map(buildAnimation);
  },
  'MovieStarPlanet.WebService.Media.AMFMediaService.GetMyAnimations': async (args) => {
    const actorId = await actorIdFromArgs(args);
    if (!actorId) return [];
    const owned = await db.listActorAnimations(actorId);
    const catalog = new Map((await db.listAnimations()).map((a) => [Number(a.animationId), a]));
    const out = [];
    for (const rel of owned) {
      const anim = catalog.get(Number(rel.animationId));
      if (anim) out.push(buildActorAnimation(rel, anim));
    }
    return out;
  },
  'MovieStarPlanet.WebService.Media.AMFMediaService.getAnimationCount': async (args) => {
    const actorId = await actorIdFromArgs(args);
    if (!actorId) return 0;
    return (await db.listActorAnimations(actorId)).length;
  },
};













function buildShopAnimation(a) {
  const base = buildAnimation(a);
  const fields = Object.assign({}, base);
  delete fields.__class;
  return typedAmfObject('MovieStarPlanet.WebService.Shopping.Animation', Object.assign({}, fields, {
    AnimationCategory: typedAmfObject('MovieStarPlanet.WebService.Shopping.AnimationCategory', {
      AnimationCategoryId: Number(a.animationCategoryId) || 23,
      Name: ANIMATION_CATEGORIES[Number(a.animationCategoryId)] || 'Basic',
    }),
  }));
}
function animationPager(actorId, anims, pageIndex, pageSize) {
  const total = anims.length;
  const page = anims.slice(pageIndex * pageSize, pageIndex * pageSize + pageSize);
  return {
    pageindex: pageIndex,
    pagesize: pageSize,
    totalRecords: total,
    items: page.map((a) => typedAmfObject('MovieStarPlanet.WebService.Shopping.ActorAnimationPair', {
      ActorId: Number(actorId) || 0,
      A: buildShopAnimation(a),
    })),
  };
}
async function shopAnimationsByType(type) {
  await ensureCatalogReady();
  await db.ensureAnimationCatalog();
  const all = await db.listAnimations();

  return all.sort((a, b) => Number(b.animationId) - Number(a.animationId));
}

const ANIMATION_SHOP_OPERATIONS = {
  'MovieStarPlanet.WebService.Shopping.AMFShopContentService.GetAnimationsByType': async (args) => {
    const tail = tailArgs(args);
    const nums = (Array.isArray(tail) ? tail : []).filter((v) => typeof v === 'number' && Number.isFinite(v));
    const actorId = nums.length ? nums[0] : 0;
    const type = nums.length > 1 ? nums[1] : 1;
    const pageIndex = nums.length > 2 ? Math.max(0, nums[2]) : 0;
    const pageSize = nums.length > 3 ? Math.max(1, nums[3]) : 10;
    const anims = await shopAnimationsByType(type);
    console.log(`[ANIM] GetAnimationsByType actor=${actorId} type=${type} -> ${anims.length} animation(s)`);
    return animationPager(actorId, anims, pageIndex, pageSize);
  },
  'MovieStarPlanet.WebService.Shopping.AMFShopContentService.GetAnimationsByCategory': async (args) => {
    const tail = tailArgs(args);
    const nums = (Array.isArray(tail) ? tail : []).filter((v) => typeof v === 'number' && Number.isFinite(v));
    const actorId = nums.length ? nums[0] : 0;
    const categoryId = nums.length > 1 ? nums[1] : 0;
    const pageIndex = nums.length > 2 ? Math.max(0, nums[2]) : 0;
    const pageSize = nums.length > 3 ? Math.max(1, nums[3]) : 10;
    await ensureCatalogReady();
    const all = (await db.listAnimations())
      .filter((a) => !categoryId || Number(a.animationCategoryId) === categoryId)
      .sort((a, b) => Number(b.animationId) - Number(a.animationId));
    return animationPager(actorId, all, pageIndex, pageSize);
  },
  'MovieStarPlanet.WebService.Shopping.AMFShopContentService.GetAnimationsBySearch': async (args) => {
    const tail = tailArgs(args);
    const nums = (Array.isArray(tail) ? tail : []).filter((v) => typeof v === 'number' && Number.isFinite(v));
    const strs = (Array.isArray(tail) ? tail : []).filter((v) => typeof v === 'string');
    const actorId = nums.length ? nums[0] : 0;
    const q = (strs[0] || '').toLowerCase();
    const pageIndex = nums.length > 1 ? Math.max(0, nums[nums.length - 2]) : 0;
    const pageSize = nums.length > 1 ? Math.max(1, nums[nums.length - 1]) : 10;
    await ensureCatalogReady();
    const all = (await db.listAnimations())
      .filter((a) => !q || String(a.name || '').toLowerCase().includes(q))
      .sort((a, b) => Number(b.animationId) - Number(a.animationId));
    return animationPager(actorId, all, pageIndex, pageSize);
  },
  'MovieStarPlanet.WebService.Shopping.AMFShopContentService.GetAnimationsDiamonds': async (args) => {
    const tail = tailArgs(args);
    const nums = (Array.isArray(tail) ? tail : []).filter((v) => typeof v === 'number' && Number.isFinite(v));
    const actorId = nums.length ? nums[0] : 0;
    const pageIndex = nums.length > 1 ? Math.max(0, nums[nums.length - 2]) : 0;
    const pageSize = nums.length > 1 ? Math.max(1, nums[nums.length - 1]) : 10;
    await ensureCatalogReady();
    const all = (await db.listAnimations())
      .filter((a) => Number(a.diamondsPrice) > 0)
      .sort((a, b) => Number(b.animationId) - Number(a.animationId));
    return animationPager(actorId, all, pageIndex, pageSize);
  },





  'MovieStarPlanet.WebService.Spending.AMFSpendingService.BuyAnimation': async (args) => {
    const tail = tailArgs(args);
    const nums = (Array.isArray(tail) ? tail : []).filter((v) => typeof v === 'number' && Number.isFinite(v));
    const actorId = nums.length ? nums[0] : 0;
    const animationId = nums.length > 1 ? nums[1] : 0;
    await ensureCatalogReady();
    await db.ensureAnimationCatalog();
    const anim = (await db.listAnimations()).find((a) => Number(a.animationId) === animationId);
    if (!anim) return { Code: 1, Description: 'NO_SUCH_ANIMATION', Data: null, AwardedFame: 0 };
    const owned = await db.listActorAnimations(actorId);
    if (owned.some((r) => Number(r.animationId) === animationId)) {
      return { Code: 0, Description: '', Data: null, AwardedFame: 0 };
    }
    const price = await applySpreeDiscount(actorId, Number(anim.price) || 0);
    const dia = Number(anim.diamondsPrice) || 0;
    const buyer = await db.findAccountByActorId(actorId);
    if (!buyer) return { Code: 1, Description: 'NO_SUCH_ACTOR', Data: null, AwardedFame: 0 };
    if ((Number(buyer.money) || 0) < price) return { Code: -1, Description: 'NOT_ENOUGH_MONEY', Data: null, AwardedFame: 0 };
    if ((Number(buyer.diamonds) || 0) < dia) return { Code: -1, Description: 'NOT_ENOUGH_DIAMONDS', Data: null, AwardedFame: 0 };
    if (price) await db.addMoney(actorId, -price);
    if (dia) await db.addDiamonds(actorId, -dia);
    await db.grantAnimation(actorId, animationId);
    console.log(`[ANIM] buy actor=${actorId} animation=${animationId} sc=-${price} diamonds=-${dia}`);





    const fresh = await db.findAccountByActorId(actorId);
    const details = await buildDetailsForAccount(fresh, actorId, actorId);
    return { Code: 0, Description: '', Data: details, AwardedFame: 0 };
  },






  'MovieStarPlanet.WebService.Messaging.AMFMessagingService.SetMessengerSession': async (args) => {
    const tail = tailArgs(args);
    const actorId = Number(tail[0]);
    console.log(`[MSG] SetMessengerSession actor=${actorId}`);
    return typedAmfObject(
      'MovieStarPlanet.WebService.ServiceResultData`1[[MovieStarPlanet.WebService.Messaging.SetMessengerSessionResult, MSPWebservice, Version=1.0.0.0, Culture=neutral, PublicKeyToken=null]]',
      {
        Code: 0,
        Data: typedAmfObject('MovieStarPlanet.WebService.Messaging.SetMessengerSessionResult', { StatusCode: 200 }),
        Description: '',
      }
    );
  },










  'MovieStarPlanet.WebService.AMFMessageService.GetMessagingActors': async (args) => {
    const tail = tailArgs(args);
    const ids = asArray(tail[0]).map(Number).filter((n) => Number.isFinite(n) && n > 0);
    const source = (await db.getMessagingActors(ids)).map(messagingActorRow);
    const data = { source };
    source.forEach((entry, index) => {
      data[index] = entry;
    });
    data.length = source.length;
    return { Code: 0, Description: '', Data: data };
  },





  'MovieStarPlanet.WebService.Activity.AMFActivityService.DeleteTodo': async (args) => {
    const tail = tailArgs(args);
    try {
      await db.deleteTodo(Number(tail[0]), Number(tail[1]));
    } catch (e) {  }
    return true;
  },
  'MovieStarPlanet.WebService.Activity.AMFActivityService.DeleteAllTodo': async (args) => {
    const tail = tailArgs(args);
    const actorId = Number(tail[0]);
    const todoType = Number(tail[1]);
    try {
      const todos = await db.listOfflineTodos(actorId);
      for (const t of todos) {
        if (!(todoType > 0) || Number(t.type) === todoType) {
          await db.deleteTodo(actorId, Number(t.todoId));
        }
      }
    } catch (e) {  }
    return true;
  },






  'MovieStarPlanet.WebService.AMFPushNotifications.FriendRequestSent': (args) => pushFriendRequestNotification(args, 'FRIENDREQ'),
  'MovieStarPlanet.WebService.AMFPushNotifications.BestFriendRequestSent': (args) => pushFriendRequestNotification(args, 'BESTFRIENDREQ'),
  'MovieStarPlanet.WebService.AMFPushNotifications.BoyfriendRequestSent': (args) => pushFriendRequestNotification(args, 'BOYFRIENDREQ'),




  'MovieStarPlanet.WebService.AMFPushNotifications.SendMessage': (args) => pushChatMessage(args),
};

















const BACKGROUND_CATEGORIES = { 0: 'Backgrounds', 1: 'Rooms', 2: 'Nature', 3: 'City', 4: 'Fantasy' };
const MUSIC_CATEGORIES = { 0: 'Music', 1: 'Pop', 2: 'Rock', 3: 'Dance', 4: 'Chill', 5: 'Christmas', 6: 'Film Score' };

function buildBackground(b) {
  return typedAmfObject('MovieStarPlanet.DBML.Background', {
    BackgroundId: Number(b.backgroundId) || 0,
    BackgroundCategoryId: Number(b.backgroundCategoryId) || 0,


    url: String(b.url || ''),
    Name: String(b.name || ''),
    Price: Number(b.price) || 0,
    DiamondsPrice: Number(b.diamondsPrice) || 0,
    Level: Number(b.level) || 1,





    Vip: Math.max(0, Number(b.vip) || 0),
    Discount: Number(b.discount) || 0,
    Deleted: Number(b.deleted) || 0,
    isNew: Number(b.isNew) || 0,
    ThemeId: Number(b.themeId) || 0,
    TagId: Number(b.tagId) || 0,
    actorBackgroundRelId: -1,
    BackgroundCategory: typedAmfObject('MovieStarPlanet.DBML.BackgroundCategory', {
      BackgroundCategoryId: Number(b.backgroundCategoryId) || 0,
      Name: BACKGROUND_CATEGORIES[Number(b.backgroundCategoryId)] || 'Backgrounds',
    }),


    LastUpdated: b.updatedAt ? new Date(b.updatedAt) : new Date(),
  });
}
function buildMusic(m) {
  return typedAmfObject('MovieStarPlanet.DBML.Music', {
    MusicId: Number(m.musicId) || 0,
    MusicCategoryId: Number(m.musicCategoryId) || 0,

    Url: String(m.url || ''),
    Name: String(m.name || ''),
    Price: Number(m.price) || 0,
    DiamondsPrice: Number(m.diamondsPrice) || 0,
    Level: Number(m.level) || 1,
    Vip: Number(m.vip) || -1,
    Discount: Number(m.discount) || 0,
    Deleted: Number(m.deleted) || 0,
    isNew: Number(m.isNew) || 0,
    ThemeId: Number(m.themeId) || 0,
    MusicCategory: typedAmfObject('MovieStarPlanet.DBML.MusicCategory', {
      MusicCategoryId: Number(m.musicCategoryId) || 0,
      Name: MUSIC_CATEGORIES[Number(m.musicCategoryId)] || 'Music',
    }),
  });
}
function buildActorBackgroundRel(rel, background) {
  return typedAmfObject('MovieStarPlanet.DBML.ActorBackgroundRel', {
    ActorBackgroundRelId: Number(rel.actorBackgroundRelId),
    ActorId: Number(rel.actorId),
    BackgroundId: Number(rel.backgroundId),
    Background: buildBackground(background),
  });
}
function buildActorMusicRel(rel, music) {
  return typedAmfObject('MovieStarPlanet.DBML.ActorMusicRel', {
    ActorMusicRelId: Number(rel.actorMusicRelId),
    ActorId: Number(rel.actorId),
    MusicId: Number(rel.musicId),
    Music: buildMusic(music),
  });
}
function backgroundPager(backgrounds, pageIndex, pageSize) {
  const page = backgrounds.slice(pageIndex * pageSize, pageIndex * pageSize + pageSize);
  return {
    pageindex: pageIndex,
    pagesize: pageSize,
    totalRecords: backgrounds.length,
    items: page.map(buildBackground),
  };
}
async function allCatalogRows(kind) {
  await ensureCatalogReady();
  if (kind === 'background') {
    await db.ensureBackgroundCatalog();
    await db.ensureBackgroundSnapshots();
    return (await db.listBackgrounds()).filter((b) => !Number(b.deleted));
  }
  await db.ensureMusicCatalog();
  return (await db.listMusic()).filter((m) => !Number(m.deleted));
}


function pagerArgs(args) {
  const tail = tailArgs(args);
  const nums = (Array.isArray(tail) ? tail : []).filter((v) => typeof v === 'number' && Number.isFinite(v));
  return {
    head: nums.length > 2 ? nums[0] : 0,
    pageIndex: nums.length > 1 ? Math.max(0, nums[nums.length - 2]) : 0,
    pageSize: nums.length > 0 ? Math.max(1, nums[nums.length - 1]) : 12,
  };
}

const BACKGROUND_MUSIC_OPERATIONS = {
  'MovieStarPlanet.WebService.Shopping.AMFShopContentService.GetBackgroundsForShopNew': async (args) => {
    const { pageIndex, pageSize } = pagerArgs(args);
    const all = (await allCatalogRows('background')).sort((a, b) => Number(b.backgroundId) - Number(a.backgroundId));
    return backgroundPager(all, pageIndex, pageSize);
  },
  'MovieStarPlanet.WebService.Shopping.AMFShopContentService.GetBackgroundsForShopCategory': async (args) => {
    const { head, pageIndex, pageSize } = pagerArgs(args);
    const all = (await allCatalogRows('background'))
      .filter((b) => !head || Number(b.backgroundCategoryId) === head)
      .sort((a, b) => Number(b.backgroundId) - Number(a.backgroundId));
    return backgroundPager(all, pageIndex, pageSize);
  },



  'MovieStarPlanet.WebService.Shopping.AMFShopContentService.GetBackgroundsForShopTag': async (args) => {
    const { head, pageIndex, pageSize } = pagerArgs(args);
    const all = (await allCatalogRows('background'))
      .filter((b) => !head || Number(b.tagId) === head)
      .sort((a, b) => Number(b.backgroundId) - Number(a.backgroundId));
    return backgroundPager(all, pageIndex, pageSize);
  },


  'MovieStarPlanet.WebService.Shopping.AMFShopContentService.GetBestSellerBackgrounds': async (args) => {
    const { pageIndex, pageSize } = pagerArgs(args);
    return backgroundPager(await allCatalogRows('background'), pageIndex, pageSize);
  },
  'MovieStarPlanet.WebService.Shopping.AMFShopContentService.GetTopBackgrounds': async (args) => {
    const { pageIndex, pageSize } = pagerArgs(args);
    return backgroundPager(await allCatalogRows('background'), pageIndex, pageSize);
  },
  'MovieStarPlanet.WebService.Shopping.AMFShopContentService.GetAllBackgroundsForModerators': async (args) => {
    const { pageIndex, pageSize } = pagerArgs(args);
    await ensureCatalogReady();
    await db.ensureBackgroundCatalog();
    return backgroundPager(await db.listBackgrounds(), pageIndex, pageSize);
  },


  'MovieStarPlanet.WebService.Media.AMFMediaService.GetBackgrounds': async (args) => {
    const wantDeleted = Boolean(tailArgs(args)[0]);
    await ensureCatalogReady();
    await db.ensureBackgroundCatalog();
    const rows = await db.listBackgrounds();
    return rows.filter((b) => wantDeleted || !Number(b.deleted)).map(buildBackground);
  },
  'MovieStarPlanet.WebService.Media.AMFMediaService.GetMusic': async (args) => {
    const wantDeleted = Boolean(tailArgs(args)[0]);
    await ensureCatalogReady();
    await db.ensureMusicCatalog();
    const rows = await db.listMusic();
    return rows.filter((m) => wantDeleted || !Number(m.deleted)).map(buildMusic);
  },
  'MovieStarPlanet.WebService.Media.AMFMediaService.GetMyBackgrounds': async (args) => {
    const actorId = await actorIdFromArgs(args);
    if (!actorId) return [];
    const owned = await db.listActorBackgrounds(actorId);
    const catalog = new Map((await db.listBackgrounds()).map((b) => [Number(b.backgroundId), b]));
    const out = [];
    for (const rel of owned) {
      const background = catalog.get(Number(rel.backgroundId));
      if (background) out.push(buildActorBackgroundRel(rel, background));
    }
    return out;
  },
  'MovieStarPlanet.WebService.Media.AMFMediaService.GetMyMusic': async (args) => {
    const actorId = await actorIdFromArgs(args);
    if (!actorId) return [];
    const owned = await db.listActorMusic(actorId);
    const catalog = new Map((await db.listMusic()).map((m) => [Number(m.musicId), m]));
    const out = [];
    for (const rel of owned) {
      const music = catalog.get(Number(rel.musicId));
      if (music) out.push(buildActorMusicRel(rel, music));
    }
    return out;
  },
  'MovieStarPlanet.WebService.Spending.AMFSpendingService.BuyBackground': async (args) => buyMediaItem(args, 'background'),
  'MovieStarPlanet.WebService.Spending.AMFSpendingService.BuyMusic': async (args) => buyMediaItem(args, 'music'),
};




async function buyMediaItem(args, kind) {
  const tail = tailArgs(args);
  const nums = (Array.isArray(tail) ? tail : []).filter((v) => typeof v === 'number' && Number.isFinite(v));
  const actorId = nums.length ? nums[0] : 0;
  const itemId = nums.length > 1 ? nums[1] : 0;
  const isBackground = kind === 'background';
  const rows = await allCatalogRows(kind);
  const item = rows.find((r) => Number(isBackground ? r.backgroundId : r.musicId) === itemId);
  const fail = (code, description) => ({ Code: code, Description: description, Data: null, AwardedFame: 0 });
  if (!item) return fail(1, `NO_SUCH_${kind.toUpperCase()}`);
  const owned = isBackground ? await db.listActorBackgrounds(actorId) : await db.listActorMusic(actorId);
  if (owned.some((r) => Number(isBackground ? r.backgroundId : r.musicId) === itemId)) return fail(0, '');
  const price = await applySpreeDiscount(actorId, Number(item.price) || 0);
  const dia = Number(item.diamondsPrice) || 0;
  const buyer = await db.findAccountByActorId(actorId);
  if (!buyer) return fail(1, 'NO_SUCH_ACTOR');
  if ((Number(buyer.money) || 0) < price) return fail(-1, 'NOT_ENOUGH_MONEY');
  if ((Number(buyer.diamonds) || 0) < dia) return fail(-1, 'NOT_ENOUGH_DIAMONDS');
  if (price) await db.addMoney(actorId, -price);
  if (dia) await db.addDiamonds(actorId, -dia);
  if (isBackground) await db.grantBackground(actorId, itemId);
  else await db.grantMusic(actorId, itemId);
  console.log(`[${kind}] buy actor=${actorId} ${kind}=${itemId} sc=-${price} diamonds=-${dia}`);
  const fresh = await db.findAccountByActorId(actorId);
  return { Code: 0, Description: '', Data: await buildDetailsForAccount(fresh, actorId, actorId), AwardedFame: 0 };
}









const PUSH_HASHIDS_SALT = 'msp-push-notification-911-salt';
const PUSH_HASHIDS_ALPHABET = 'abcdefghijklmnopqrstuvwxyz1234567890';

function decodeHashedActorIds(value) {
  const parts = Array.isArray(value) ? value : String(value == null ? '' : value).split(',');
  const ids = [];
  let Hashids;
  try { Hashids = require('hashids'); } catch { return ids; }
  const hashids = new Hashids(PUSH_HASHIDS_SALT, 11, PUSH_HASHIDS_ALPHABET);
  for (const part of parts) {
    try {
      const decoded = hashids.decode(String(part || '').trim());
      const id = decoded && decoded.length ? Number(decoded[0]) : 0;
      if (plausibleActorId(id) && !ids.includes(id)) ids.push(id);
    } catch {  }
  }
  return ids;
}







function pushMessageBody(raw) {
  const text = raw == null ? '' : String(raw);
  const split = text.indexOf(': ');
  const body = split >= 0 ? text.slice(split + 2) : '';
  return body === 'null' ? '' : body;
}

async function pushChatMessage(args) {
  const tail = tailArgs(args);
  const senderId = await resolveActorFromTicket(args);
  const recipients = decodeHashedActorIds(tail[2]);
  if (!plausibleActorId(senderId) || recipients.length === 0) {
    console.log(`[XMPP] CHAT push dropped sender=${senderId} hashed=${JSON.stringify(tail[2])}`);
    return false;
  }
  const body = pushMessageBody(tail[0]);
  const groupConversationId = typeof tail[4] === 'string' && tail[4] ? tail[4] : '';
  const sender = await db.findAccountByActorId(senderId);
  const senderName = String((sender && sender.username) || '');

  let delivered = 0;
  for (const recipientId of recipients) {
    const pending = await chatDelivery.takeOutgoingWithRetry(senderId, recipientId);
    const text = pending ? pending.text : body;
    const ok = liveNotifications.sendNotification(recipientId, {
      actorId: senderId,
      userId: senderId,
      userName: senderName,
      actorName: senderName,
      type: 'CHAT',
      originalMessage: text,
      blacklistedMessage: pending ? (pending.blacklistedMessage || pending.text) : body,
      whitelistedMessage: pending ? pending.whitelistedMessage : '',
      conversationId: (pending ? pending.conversationId : null) || groupConversationId || null,
      timestamp: pending ? pending.timestamp : Date.now(),
    }, senderId);
    if (ok) delivered += 1;
    console.log(`[XMPP] CHAT push sender=${senderId} recipient=${recipientId} conv=${(pending ? pending.conversationId : null) || groupConversationId || '-'} matched=${pending ? 1 : 0} chars=${text.length} delivered=${ok}`);
  }
  return true;
}




async function pushFriendRequestNotification(args, notificationType) {
  const tail = tailArgs(args);
  const target = Number(tail[0]);
  const requesterId = await resolveActorFromTicket(args);
  if (!plausibleActorId(target) || !plausibleActorId(requesterId)) return false;
  const requester = await db.findAccountByActorId(requesterId);
  const name = String((requester && requester.username) || '');
  const delivered = liveNotifications.sendNotification(target, {
    actorId: requesterId,
    userId: requesterId,
    userName: name,
    actorName: name,
    type: notificationType,
  }, requesterId);
  console.log(`[XMPP] ${notificationType} push requester=${requesterId} target=${target} delivered=${delivered}`);
  return true;
}



































const VIP_TOPUP_PACKS = [
  { ContentId: '2001', VipTier: -1, DaysVip: 0, StarCoins: 1000, Diamonds: 100, Cost: 199 },
  { ContentId: '6001', VipTier: -1, DaysVip: 0, StarCoins: 7500, Diamonds: 500, Cost: 799 },
  { ContentId: '14001', VipTier: -1, DaysVip: 0, StarCoins: 20000, Diamonds: 1500, Cost: 1999 },
  { ContentId: '42001', VipTier: -1, DaysVip: 0, StarCoins: 60000, Diamonds: 5000, Cost: 4999 },
];
const VIP_NORMAL_PACKS = [
  { ContentId: '2010', VipTier: 0, DaysVip: 7, StarCoins: 500, Diamonds: 50, Cost: 499 },
  { ContentId: '6010', VipTier: 0, DaysVip: 30, StarCoins: 3000, Diamonds: 200, Cost: 999 },
  { ContentId: '14010', VipTier: 0, DaysVip: 90, StarCoins: 10000, Diamonds: 600, Cost: 2499 },
  { ContentId: '42010', VipTier: 0, DaysVip: 365, StarCoins: 50000, Diamonds: 3000, Cost: 0 },
];
const VIP_ELITE_PACKS = [
  { ContentId: '2030', VipTier: 2, DaysVip: 7, StarCoins: 1000, Diamonds: 150, Cost: 699 },
  { ContentId: '6030', VipTier: 2, DaysVip: 30, StarCoins: 5000, Diamonds: 500, Cost: 1399 },
  { ContentId: '14030', VipTier: 2, DaysVip: 90, StarCoins: 15000, Diamonds: 1500, Cost: 2999 },
  { ContentId: '42030', VipTier: 2, DaysVip: 365, StarCoins: 75000, Diamonds: 6000, Cost: 0 },
];
const VIP_STAR_PACKS = [
  { ContentId: '2040', VipTier: 3, DaysVip: 7, StarCoins: 2000, Diamonds: 300, Cost: 999 },
  { ContentId: '6040', VipTier: 3, DaysVip: 30, StarCoins: 10000, Diamonds: 1000, Cost: 1899 },
  { ContentId: '14040', VipTier: 3, DaysVip: 90, StarCoins: 30000, Diamonds: 3000, Cost: 3499 },
  { ContentId: '42040', VipTier: 3, DaysVip: 365, StarCoins: 100000, Diamonds: 12000, Cost: 0 },
];
const VIP_PACKS = [
  ...VIP_TOPUP_PACKS, ...VIP_NORMAL_PACKS, ...VIP_ELITE_PACKS, ...VIP_STAR_PACKS,
].map((p, i) => ({ ...p, PurchaseTypeId: 9000 + i }));
const VIP_PACK_BY_CONTENT_ID = new Map(VIP_PACKS.map((p) => [p.ContentId, p]));
const VIP_PACK_KEYS = VIP_PACKS.map((p) => p.ContentId);







const TICKET_PRODUCT_BASE = 900000;
const TICKET_PRODUCTS = VIP_NORMAL_PACKS
  .map((p) => ({ id: TICKET_PRODUCT_BASE + Number(p.DaysVip), pack: p }));
const TICKET_PRODUCT_BY_ID = new Map(TICKET_PRODUCTS.map((t) => [t.id, t]));






const ticketPrice = (pack) => Number(pack.StarCoins) || 0;



async function affordableTicketProducts(actorId) {
  const account = await db.findAccountByActorId(actorId);
  if (!account) return [];
  const sc = Number(account.money) || 0;
  return TICKET_PRODUCTS.filter((t) => ticketPrice(t.pack) <= sc);
}



const EMPTY_TRANSACTION_PACK = {
  PurchaseTypeId: 0, ContentId: '0', VipTier: -1, DaysVip: 0, StarCoins: 0, Diamonds: 0, Cost: 0,
};


const pendingBokuTransactions = new Map();

function amfArrayCollection(items) {
  return typedAmfObject('flex.messaging.io.ArrayCollection', { source: items });
}






const VIP_TIER_NAMES = {
  [-1]: 'Top-up', 0: 'Normal VIP', 1: 'Super VIP', 2: 'Elite VIP', 3: 'Star VIP',
};
const vipTierName = (tier) => VIP_TIER_NAMES[Number(tier)] || 'VIP';




function packName(pack) {
  return pack.DaysVip
    ? `${vipTierName(pack.VipTier)} - ${pack.DaysVip} days`
    : `${pack.StarCoins} StarCoins + ${pack.Diamonds} Diamonds`;
}

function buildPurchaseTypeDomain(pack) {
  return typedAmfObject('MovieStarPlanet.WebService.PurchaseTypeDomain', {
    PurchaseTypeId: pack.PurchaseTypeId,
    Name: packName(pack),
    ContentId: pack.ContentId,
    StarCoins: pack.StarCoins,
    DaysVip: pack.DaysVip,
    Diamonds: pack.Diamonds,
    recurring: false,
    VipTier: pack.VipTier,
    Items: amfArrayCollection([]),
    Visuals: amfArrayCollection([]),
    Currency: 'USD',
    Cost: pack.Cost,
    StandardCost: pack.Cost,
    StandardCostApple: pack.Cost,
    StandardCostGoogle: pack.Cost,
    FullCost: pack.Cost,
    DailyDiamonds: 0,
    DailyStarcoins: 0,
  });
}

function buildPurchaseTypesData() {
  return VIP_PACKS.map(buildPurchaseTypeDomain);
}





async function actorInfoFor(actorId) {
  const id = Number(actorId);
  if (!id) return null;
  const acc = await db.findAccountByActorId(id);
  if (!acc) {
    return typedAmfObject('MovieStarPlanet.Model.Actor.ValueObjects.ActorItem', {
      ActorId: id, Name: `Player ${id}`, IsVIP: false, VipTier: -1, Level: 1,
    });
  }
  const until = acc.membership_timeout ?? acc.membershipTimeout;
  return typedAmfObject('MovieStarPlanet.Model.Actor.ValueObjects.ActorItem', {
    ActorId: id,
    Name: String(acc.username || `Player ${id}`),
    IsVIP: !!until && Number.isFinite(Date.parse(until)) && Date.parse(until) > Date.now(),
    VipTier: Number(acc.vip_tier ?? acc.vipTier ?? -1),
    Level: Number(acc.level) || 1,
  });
}




async function buildVipCertificate(c) {
  const giver = await actorInfoFor(c.giverActorId);
  const receiver = c.receiverActorId ? await actorInfoFor(c.receiverActorId) : null;
  return typedAmfObject('MovieStarPlanet.Model.Gifts.AMFModels.Gifts.AMFGiftableMembership', {
    Id: Number(c.certificateId),
    DurationInDays: Number(c.durationInDays) || 0,
    FinalizedAt: c.finalizedAt ? new Date(c.finalizedAt) : null,
    CreatedAt: c.createdAt ? new Date(c.createdAt) : new Date(),
    GiftedAt: c.giftedAt ? new Date(c.giftedAt) : null,
    Giver: giver,
    Receiver: receiver,
    Status: Number(c.status) || 0,
    Message: String(c.message || ''),
    WrappingColor: String(c.wrappingColor || ''),
    PurchaseType: typedAmfObject('MovieStarPlanet.Model.Gifts.AMFModels.Gifts.AMFGiftPurchaseType', {
      ContentId: String(c.contentId || ''),
      DurationInDays: Number(c.durationInDays) || 0,
      VipTier: Number(c.vipTier) || 0,
      StarCoins: Number(c.starCoins) || 0,
      Diamonds: Number(c.diamonds) || 0,
    }),
  });
}





function buildTicketProduct(product) {
  const p = product.pack;
  return typedAmfObject('MovieStarPlanet.Model.Gifts.AMFModels.Gifts.AMFGiftableMembership', {
    Id: Number(product.id),
    DurationInDays: Number(p.DaysVip) || 0,
    FinalizedAt: null,
    CreatedAt: new Date(),
    GiftedAt: null,
    Giver: null,
    Receiver: null,
    Status: db.VIP_CERT_GIVABLE,
    Message: '',
    WrappingColor: '',
    PurchaseType: typedAmfObject('MovieStarPlanet.Model.Gifts.AMFModels.Gifts.AMFGiftPurchaseType', {
      ContentId: String(p.ContentId),
      DurationInDays: Number(p.DaysVip) || 0,
      VipTier: Number(p.VipTier) || 0,
      StarCoins: Number(p.StarCoins) || 0,
      Diamonds: Number(p.Diamonds) || 0,
    }),
  });
}






async function buyAndGiveTicket(giver, receiver, product, message, wrappingColor) {
  const pack = product.pack;
  const account = await db.findAccountByActorId(giver);
  if (!account) return GIVE_ERROR;
  const price = ticketPrice(pack);
  if (await db.isBlockedEither(giver, receiver)) return GIVE_ERROR;
  if ((Number(account.money) || 0) < price) {
    console.log(`[GIFT] ticket purchase refused actor=${giver} pack=${pack.ContentId} `
      + `price=${price} has=${account.money}`);
    return GIVE_ERROR;
  }
  const minted = await db.createVipCertificate(giver, pack);
  await db.addMoney(giver, -price);
  const offered = await db.giveVipCertificate(minted.certificateId, receiver, message, wrappingColor);
  console.log(`[GIFT] ticket bought=${minted.certificateId} pack=${pack.ContentId} `
    + `days=${minted.durationInDays} ${giver} -> ${receiver} sc=-${price}`);
  return offered ? GIVE_OK : GIVE_ERROR;
}


function packFromCertificate(c) {
  return {
    ContentId: String(c.contentId || ''),
    VipTier: Number(c.vipTier) || 0,
    DaysVip: Number(c.durationInDays) || 0,
    StarCoins: Number(c.starCoins) || 0,
    Diamonds: Number(c.diamonds) || 0,
    Cost: 0,
  };
}



const GIFT_CATEGORY = { cloth: 1, background: 2, animation: 3, vipCertificate: 4 };



const GIFT_STATE_WAITING = 1;
const GIFT_STATE_WISH = 0;

const GIVE_OK = 0;
const GIVE_ERROR = -1;
const GIVE_NON_VIP_LEVEL_6 = -10;
const GIVE_DAILY_LIMIT = -20;
const GIVE_HAS_ITEM = -30;
const GIFTS_PER_DAY = 10;
const GIFTS_MIN_LEVEL_FOR_NON_VIP = 6;


const GIFT_DIRECTION = { receiving: 1, giving: 2 };


const GIFT_WRAPS = ['Gift_item_1.swf', 'Gift_item_2.swf', 'Gift_item_3.swf', 'Gift_item_4.swf', 'Gift_item_5.swf'];




function giftPagerPascal(built, pageIndex, pageSize) {
  const start = pageIndex * pageSize;
  return {
    TotalRecords: built.length,
    Items: built.slice(start, start + pageSize),
    PageSize: pageSize,
    PageIndex: pageIndex,
  };
}

function giftPagerLower(built, pageIndex, pageSize, itemsKey) {
  const start = pageIndex * pageSize;
  return {
    totalRecords: built.length,
    [itemsKey]: built.slice(start, start + pageSize),
  };
}




async function giftMediaRows(category) {
  if (category === GIFT_CATEGORY.background) {
    await db.ensureBackgroundCatalog();
    return db.listBackgrounds();
  }
  if (category === GIFT_CATEGORY.animation) {
    await db.ensureAnimationCatalog();
    return db.listAnimations();
  }
  return [];
}




async function giftContentFor(category, contentId) {
  const id = Number(contentId) || 0;
  if (!id) return null;
  if (category === GIFT_CATEGORY.cloth) {
    const c = CLOTHES_CATALOG[id];
    if (!c) return null;
    return {
      clothesId: id, name: String(c.Name || ''), swf: String(c.SWF || ''),
      price: Number(c.Price) || 0, diamondsPrice: Number(c.DiamondsPrice) || 0,
      vip: Number(c.Vip) || 0, shopId: Number(c.ShopId) || 0,
      categoryId: Number(c.ClothesCategoryId) || 0,
    };
  }
  if (category === GIFT_CATEGORY.background) {
    const b = (await giftMediaRows(category)).find((x) => Number(x.backgroundId) === id);
    if (!b) return null;
    return {
      backgroundId: id, name: String(b.name || ''), swf: String(b.url || ''),
      price: Number(b.price) || 0, diamondsPrice: Number(b.diamondsPrice) || 0,
      vip: Math.max(0, Number(b.vip) || 0), shopId: 0, categoryId: 0,
    };
  }
  if (category === GIFT_CATEGORY.animation) {
    const a = (await giftMediaRows(category)).find((x) => Number(x.animationId) === id);
    if (!a) return null;
    return {
      animationId: id, name: String(a.name || ''), swf: String(a.url || ''),
      price: Number(a.price) || 0, diamondsPrice: Number(a.diamondsPrice) || 0,
      vip: Math.max(0, Number(a.vip) || 0), shopId: 0, categoryId: 0,
    };
  }
  return null;
}

async function giftReceiverAlreadyOwns(receiver, category, content) {
  if (category === GIFT_CATEGORY.cloth) {
    return (await db.getClothesForActor(receiver)).includes(Number(content.clothesId));
  }
  if (category === GIFT_CATEGORY.background) {
    const rows = await db.listActorBackgrounds(receiver);
    return rows.some((r) => Number(r.backgroundId) === Number(content.backgroundId));
  }
  if (category === GIFT_CATEGORY.animation) {
    const rows = await db.listActorAnimations(receiver);
    return rows.some((r) => Number(r.animationId) === Number(content.animationId));
  }
  return false;
}





async function giftableOwned(sender, category, relId) {
  const id = Number(relId) || 0;
  if (!id) return null;
  if (category === GIFT_CATEGORY.cloth) {
    if (!(await db.getClothesForActor(sender)).includes(id)) return null;
    const content = await giftContentFor(category, id);
    return content ? Object.assign({ relId: id }, content) : null;
  }
  const rows = category === GIFT_CATEGORY.background
    ? await db.listActorBackgrounds(sender)
    : (category === GIFT_CATEGORY.animation ? await db.listActorAnimations(sender) : []);
  const idField = category === GIFT_CATEGORY.background ? 'actorBackgroundRelId' : 'actorAnimationRelId';
  const rel = rows.find((r) => Number(r[idField]) === id);
  if (!rel) return null;
  const content = await giftContentFor(category, category === GIFT_CATEGORY.background
    ? rel.backgroundId : rel.animationId);
  return content ? Object.assign({ relId: id }, content) : null;
}






async function giveGiftOfCategory(opts) {
  const sender = Number(opts.sender);
  const receiver = Number(opts.receiver);
  if (!Number.isSafeInteger(sender) || sender <= 0) return { code: GIVE_ERROR };
  if (!Number.isSafeInteger(receiver) || receiver <= 0 || receiver === sender) return { code: GIVE_ERROR };
  const giver = await db.findAccountByActorId(sender);
  if (!giver) return { code: GIVE_ERROR };
  if (!(await db.findAccountByActorId(receiver))) return { code: GIVE_ERROR };



  if (await db.isBlockedEither(sender, receiver)) return { code: GIVE_ERROR };
  await ensureCatalogReady();

  const category = Number(opts.category) || GIFT_CATEGORY.cloth;
  const wish = opts.wishlistItemId ? await db.getWishlistItem(opts.wishlistItemId) : null;
  if (opts.wishlistItemId && (!wish || Number(wish.actorId) !== receiver)) return { code: GIVE_ERROR };

  let content = null;
  let color = '';
  if (opts.purchase) {
    if (!wish) return { code: GIVE_ERROR };
    content = await giftContentFor(GIFT_CATEGORY.cloth, wish.clothesId);
    color = String(wish.color || '');
  } else {
    content = await giftableOwned(sender, category, opts.relId);
    if (wish) color = String(wish.color || '');
  }
  if (!content) return { code: GIVE_ERROR };


  if (!(await isVipActor(sender)) && (Number(giver.level) || 1) < GIFTS_MIN_LEVEL_FOR_NON_VIP) {
    return { code: GIVE_NON_VIP_LEVEL_6 };
  }
  if (Number(content.vip) > 0 && !(await isVipActor(receiver))) return { code: GIVE_ERROR };
  const dayStart = new Date();
  dayStart.setUTCHours(0, 0, 0, 0);
  if (await db.countGiftsGivenSince(sender, dayStart.toISOString()) >= GIFTS_PER_DAY) {
    return { code: GIVE_DAILY_LIMIT };
  }
  if (await giftReceiverAlreadyOwns(receiver, category, content)) return { code: GIVE_HAS_ITEM };
  const sc = opts.purchase ? (Number(content.price) || 0) : 0;
  const dia = opts.purchase ? (Number(content.diamondsPrice) || 0) : 0;
  if ((Number(giver.money) || 0) < sc || (Number(giver.diamonds) || 0) < dia) {
    return { code: GIVE_ERROR, reason: 'NO_MONEY' };
  }
  const gift = await db.createGift({
    giverActorId: sender,
    receiverActorId: receiver,
    giftCategory: category,
    clothesId: content.clothesId || 0,
    backgroundId: content.backgroundId || 0,
    animationId: content.animationId || 0,
    clothesCategoryId: content.categoryId || 0,
    clothesName: content.name,
    color,
    swf: content.swf,
    wrappingSwf: String(opts.wrappingSwf || '') || GIFT_WRAPS[Date.now() % GIFT_WRAPS.length],
    price: sc,
    diamondsPrice: dia,
    vip: content.vip,
    shopId: content.shopId,
  });
  if (sc) await db.addMoney(sender, -sc);
  if (dia) await db.addDiamonds(sender, -dia);
  if (!opts.purchase) {
    if (category === GIFT_CATEGORY.cloth) await db.removeClothes(sender, [content.clothesId]);
    else if (category === GIFT_CATEGORY.background) await db.deleteActorBackground(content.relId);
    else await db.deleteActorAnimation(content.relId);
  }


  if (wish) await db.removeWishlistItem(wish.wishlistItemId);
  console.log(`[GIFT] sent gift=${gift.giftId} ${sender} -> ${receiver} cat=${category} `
    + `rel=${content.relId || 0} "${content.name}" ${opts.purchase ? `sc=-${sc} diamonds=-${dia}` : 'transfer'}`);
  return { code: GIVE_OK };
}





async function openGiftReply(receiver, giftId) {
  const gift = await db.openGift(giftId, receiver);
  if (gift) return openGiftLog(receiver, gift, true);
  const known = await db.getGift(giftId);
  if (!known || Number(known.receiverActorId) !== receiver) {
    return typedAmfObject('MovieStarPlanet.Model.Gifts.AMFModels.Gifts.AMFUnifiedGiftLog', {
      GiftLogId: Number(giftId) || 0,
      GiftCategory: GIFT_CATEGORY.cloth,
      ActorClothesAndItemRelation: null,
      ActorBackgroundRelation: null,
      ActorAnimationRelation: null,
    });
  }
  return openGiftLog(receiver, known, false);
}





async function openGiftLog(receiver, gift, grant) {
  const category = Number(gift.giftCategory) || GIFT_CATEGORY.cloth;
  let clothesRel = null;
  let backgroundRel = null;
  let animationRel = null;
  if (category === GIFT_CATEGORY.cloth) {
    if (grant) await db.addClothes(receiver, [Number(gift.clothesId)]);
    clothesRel = buildActorClothesRels(receiver, [Number(gift.clothesId)], null, null)[0] || null;
  } else if (category === GIFT_CATEGORY.background) {
    const rel = grant
      ? await db.grantBackground(receiver, Number(gift.backgroundId))
      : (await db.listActorBackgrounds(receiver)).find((r) => Number(r.backgroundId) === Number(gift.backgroundId));
    const bg = (await giftMediaRows(category)).find((x) => Number(x.backgroundId) === Number(gift.backgroundId));
    if (rel && bg) backgroundRel = buildActorBackgroundRel(rel, bg);
  } else if (category === GIFT_CATEGORY.animation) {
    const rel = grant
      ? await db.grantAnimation(receiver, Number(gift.animationId))
      : (await db.listActorAnimations(receiver)).find((r) => Number(r.animationId) === Number(gift.animationId));
    const anim = (await giftMediaRows(category)).find((x) => Number(x.animationId) === Number(gift.animationId));
    if (rel && anim) animationRel = buildActorAnimation(rel, anim);
  }
  console.log(`[GIFT] opened gift=${gift.giftId} by=${receiver} cat=${category} grant=${grant} `
    + `content="${gift.clothesName}" from=${gift.giverActorId}`);
  return typedAmfObject('MovieStarPlanet.Model.Gifts.AMFModels.Gifts.AMFUnifiedGiftLog', {
    GiftLogId: Number(gift.giftId),
    GiftCategory: category,
    ActorClothesAndItemRelation: clothesRel,
    ActorBackgroundRelation: backgroundRel,
    ActorAnimationRelation: animationRel,
  });
}




async function returnGift(giftId) {
  const gift = await db.getGiftForReturn(giftId);
  if (!gift) return 0;
  await db.deleteGift(giftId);
  const giver = Number(gift.giverActorId);
  const category = Number(gift.giftCategory) || GIFT_CATEGORY.cloth;
  const sc = Number(gift.price) || 0;
  const dia = Number(gift.diamondsPrice) || 0;
  if (sc) await db.addMoney(giver, sc);
  if (dia) await db.addDiamonds(giver, dia);
  if (!sc && !dia) {
    if (category === GIFT_CATEGORY.cloth && Number(gift.clothesId)) await db.addClothes(giver, [Number(gift.clothesId)]);
    else if (category === GIFT_CATEGORY.background && Number(gift.backgroundId)) await db.grantBackground(giver, Number(gift.backgroundId));
    else if (category === GIFT_CATEGORY.animation && Number(gift.animationId)) await db.grantAnimation(giver, Number(gift.animationId));
  }
  console.log(`[GIFT] returned gift=${giftId} to giver=${giver} cat=${category} refund=${sc}sc/${dia}d`);
  return 1;
}





async function buildAMFGift(g) {
  const giver = await actorInfoFor(g.giverActorId);
  const receiver = await actorInfoFor(g.receiverActorId);
  const unopened = Number(g.state) === db.GIFT_UNOPENED;
  return typedAmfObject('MovieStarPlanet.Model.Gifts.AMFModels.Gifts.AMFGift', {
    GiftId: Number(g.giftId),
    GiftLogId: Number(g.giftId),
    ActorId: Number(g.receiverActorId),
    ActorName: String((receiver && receiver.Name) || ''),
    Giver: giver,
    Actor: receiver,
    GiftCategory: Number(g.giftCategory) || GIFT_CATEGORY.cloth,
    GiftType: Number(g.giftType) || 0,
    ClothesId: Number(g.clothesId) || 0,
    ClothesName: String(g.clothesName || ''),
    Color: String(g.color || ''),
    BackgroundId: Number(g.backgroundId) || 0,
    AnimationId: Number(g.animationId) || 0,
    SWF: unopened ? String(g.wrappingSwf || '') : String(g.swf || ''),
    Filename: '',
    Price: Number(g.price) || 0,
    DiamondsPrice: Number(g.diamondsPrice) || 0,
    Vip: Number(g.vip) || 0,
    ShopId: Number(g.shopId) || 0,
    State: unopened ? GIFT_STATE_WAITING : GIFT_STATE_WISH,
    Message: String(g.message || ''),
    WrappingColor: String(g.wrappingColor || ''),
    LinkedGiftId: Number(g.linkedGiftId) || 0,
    DesignId: 0,
    SpecialGreetingId: 0,
    DateStr: String(g.createdAt || ''),
    DateOpened: g.openedAt ? new Date(g.openedAt) : null,
    ActorClothesRelId: 0,
    ActorBackgroundRelId: 0,
    ActorAnimationRelId: 0,
    ClothesCategoryId: Number(g.clothesCategoryId) || 0,
    ColorScheme: '',
  });
}



async function buildWishlistItem(w) {
  const c = CLOTHES_CATALOG[Number(w.clothesId)];
  const actor = await db.findAccountByActorId(w.actorId);
  return typedAmfObject('MovieStarPlanet.Model.Gifts.AMFModels.Gifts.AMFWishlistItem', {
    ActorId: Number(w.actorId),
    ActorName: String((actor && actor.username) || ''),
    GiftId: Number(w.wishlistItemId),
    ClothesId: Number(w.clothesId),
    ClothesName: String((c && c.Name) || w.clothesId),
    Color: String(w.color || ''),
    FileName: '',
    Price: Number(c && c.Price) || 0,
    ShopId: Number(c && c.ShopId) || 0,
    Vip: Number(c && c.Vip) || 0,
    IsLastChance: false,
    SWF: String((c && c.SWF) || ''),
    ClothesCategoryId: Number((c && c.ClothesCategoryId) || 0),
    ColorScheme: '',
  });
}





async function buildGiftLogItem(g) {
  const giver = await actorInfoFor(g.giverActorId);
  const receiver = await actorInfoFor(g.receiverActorId);
  return typedAmfObject('MovieStarPlanet.WebService.Gifts.GiftLogItem', {
    GiftLogId: Number(g.giftId),
    ActorId: Number(g.receiverActorId),
    GiverId: Number(g.giverActorId),
    giverName: String((giver && giver.Name) || ''),
    actorName: String((receiver && receiver.Name) || ''),
    ClothesId: Number(g.clothesId) || 0,
    clothesName: String(g.clothesName || ''),
    Color: String(g.color || ''),
    Vip: Number(g.vip) || 0,
    Price: Number(g.price) || 0,
    ShopId: Number(g.shopId) || 0,
    dateStr: String(g.createdAt || ''),
    giftType: Number(g.giftType) || 0,
    LinkedGiftId: Number(g.linkedGiftId) || 0,
    DesignId: 0,
    Message: String(g.message || ''),
    LastUpdated: g.openedAt ? new Date(g.openedAt) : new Date(String(g.createdAt || Date.now())),
    ClothesCategoryId: Number(g.clothesCategoryId) || 0,
    ColorScheme: '',
    SWF: String(g.swf || ''),
    Filename: '',
  });
}








async function grantVipPack(actorId, pack, opts = {}) {
  const account = await db.findAccountByActorId(actorId);
  if (!account) return false;
  const now = Date.now();
  let base = account.membership_timeout ? Date.parse(account.membership_timeout) : 0;
  const lapsed = !Number.isFinite(base) || base < now;
  if (lapsed) base = now;
  const timeout = new Date(base + (Number(pack.DaysVip) || 0) * 86400000);



  const previousTier = Number(account.vip_tier ?? -1);
  const tier = lapsed ? Number(pack.VipTier) : Math.max(previousTier, Number(pack.VipTier));



  const transactionId = Math.floor(now / 1000);
  await db.updateAccountFields(actorId, {
    vipTier: tier,
    totalVipDays: (Number(account.total_vip_days) || 0) + (Number(pack.DaysVip) || 0),
    membershipTimeout: utcString(timeout),
  });
  await db.recordLastTransaction(actorId, transactionId, pack.ContentId);
  if (Number(pack.StarCoins)) await db.addMoney(actorId, Number(pack.StarCoins));
  if (Number(pack.Diamonds)) await db.addDiamonds(actorId, Number(pack.Diamonds));
  console.log(`[PAYMENT] granted actor=${actorId} key=${pack.ContentId} vipTier=${tier} days=${pack.DaysVip} sc=${pack.StarCoins} diamonds=${pack.Diamonds} until=${utcString(timeout)} tx=${transactionId}`);





  if (opts.issueCertificate !== false && Number(pack.DaysVip) > 0) {
    const cert = await db.createVipCertificate(actorId, pack);
    console.log(`[GIFT] ticket ${cert.certificateId} (${cert.durationInDays}d) minted for actor=${actorId}`);
  }
  return true;
}

function buildVipPaymentOperations() {
  return {


    'MovieStarPlanet.WebService.Payment.AMFPaymentService.GetBokuPricePoints': async () => ({
      country: 'us',
      currency: 'USD',
      currencySymbol: '$',
      currencySymbolOrientation: 'L',
      keyPriceArray: VIP_PACKS.map((p) => ({
        key: p.ContentId,
        price: p.Cost,
        standardPrice: p.Cost,
        standardPriceApple: p.Cost,
        standardPriceGoogle: p.Cost,
      })),
    }),
    'MovieStarPlanet.WebService.Payment.AMFPaymentService.GetAvailablePurchaseTypes': async () => ({
      Code: 0,
      Description: '',
      Data: buildPurchaseTypesData(),
    }),


    'MovieStarPlanet.WebService.Payment.AMFPaymentService.GetCurrentPaymentPossibilities': async () => ({
      Code: 0,
      Description: '',
      Data: amfArrayCollection(buildPurchaseTypesData()),
    }),
    'MovieStarPlanet.WebService.Payment.AMFPaymentService.GetTimeLimitedPurchaseType': async () => ({
      Code: 0,
      Description: '',
      Data: buildPurchaseTypesData(),
    }),




    'MovieStarPlanet.WebService.Payment.AMFPaymentService.GetPaymentMethods': async () => ([
      {
        id: 'boku',
        name: 'Mobile',
        category: 'MOBILE',
        description: '',
        logo: 'assets/img/paymentlogos/mobile_phone.png',
        showToolTip: false,
        provider: 'BOKUPaymentMethod',
        tdSecure: false,
        recurring: false,
        recurringPreChecked: false,
        upgrade: false,
        hiddenInFrontPage: false,
        keys: amfArrayCollection(VIP_PACK_KEYS),
        providerArguments: [],
      },
    ]),





    'MovieStarPlanet.WebService.Payment.AMFPaymentService.GetBokuBuyUrlNew': async (args, req) => {
      const a = tailArgs(args);
      const key = String(a[0] || '');
      const pack = VIP_PACK_BY_CONTENT_ID.get(key);
      const actorId = await actorIdFromArgs(args, 2);




      const origin = config.originFor(req);
      if (!pack) {
        return {
          transactionId: '', buyUrl: '', resultCode: '1', resultMessage: 'Unknown product',
        };
      }
      if (!actorId) {
        return {
          transactionId: '', buyUrl: '', resultCode: '1', resultMessage: 'No actor',
        };
      }
      const transactionId = `msp-${actorId}-${key}-${Date.now()}`;
      await grantVipPack(actorId, pack);
      pendingBokuTransactions.set(transactionId, { actorId, key, at: Date.now() });

      for (const [id, row] of pendingBokuTransactions) {
        if (Date.now() - row.at > 30 * 60 * 1000) pendingBokuTransactions.delete(id);
      }
      return {
        transactionId,
        buyUrl: `${origin}/boku/pay?tx=${encodeURIComponent(transactionId)}&key=${encodeURIComponent(key)}`,
        resultCode: '0',
        resultMessage: '',
      };
    },
    'MovieStarPlanet.WebService.Payment.AMFPaymentService.VerifyBokuTransaction': async (args) => {
      const transactionId = String(tailArgs(args)[0] || '');
      const known = pendingBokuTransactions.has(transactionId);
      if (known) pendingBokuTransactions.delete(transactionId);
      return {
        transactionId,

        resultCode: known ? '0' : '98',
        resultMessage: '',
      };
    },







    'MovieStarPlanet.WebService.Payment.AMFPaymentService.GetTransactionPurchaseInfo': async (args) => {
      const a = tailArgs(args);
      const actorId = await actorIdFromArgs(args, 0);
      const requestedId = Number(a[1]);
      const account = actorId ? await db.findAccountByActorId(actorId) : null;
      const storedId = Number((account && account.lastTransactionId) || 0);
      const pack = account ? VIP_PACK_BY_CONTENT_ID.get(String(account.lastTransactionKey || '')) : null;




      if (storedId) await db.recordLastTransaction(actorId, 0, '');
      console.log(`[PAYMENT] purchase info actor=${actorId} requested=${requestedId || 'none'} stored=${storedId || 'none'} key=${pack ? pack.ContentId : 'none'}`);
      return {
        Code: 0,
        Description: '',
        purchaseTypeDomain: buildPurchaseTypeDomain(pack || EMPTY_TRANSACTION_PACK),
        UpgradeVIPTier: -1,
      };
    },


    'MovieStarPlanet.WebService.Payment.AMFPaymentService.GetRecurringPaymentSubscription': async () => ({
      actorHasRecurringSubscription: false,
      recurringSubscriptionId: 0,
      purchaseTypeId: 0,
      DaysVip: 0,
      purchaseTypeName: '',
      price: 0,
      currency: 'USD',
    }),
    'MovieStarPlanet.WebService.Payment.AMFPaymentService.RedeemCode': async () => ({
      Code: 0, Description: '', Data: false,
    }),
  };
}







function htmlEscape(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

router.get('/boku/pay', (req, res) => {
  const pack = VIP_PACK_BY_CONTENT_ID.get(String(req.query.key || ''));
  const productLabel = pack ? packName(pack) : 'Unknown product';
  const detail = pack
    ? [
        pack.DaysVip ? `${pack.DaysVip} days of ${vipTierName(pack.VipTier)}` : '',
        pack.StarCoins ? `${Number(pack.StarCoins).toLocaleString('en-US')} StarCoins` : '',
        pack.Diamonds ? `${Number(pack.Diamonds).toLocaleString('en-US')} Diamonds` : '',
      ].filter(Boolean).join(' &middot; ')
    : 'This purchase could not be matched to a product.';
  res.type('html').send(`<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Mobile payment</title>
<style>
  html, body { margin: 0; height: 100%; background: #f4f1ea; font-family: Arial, Helvetica, sans-serif; }
  .wrap { box-sizing: border-box; height: 100%; padding: 24px; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; color: #333; }
  h1 { font-size: 22px; margin: 0 0 6px; color: #0a7a3d; }
  .product { font-size: 17px; font-weight: bold; margin: 10px 0 2px; }
  .detail { font-size: 13px; color: #666; margin-bottom: 18px; }
  .note { font-size: 13px; color: #444; background: #fff; border: 1px solid #e0d9c8; border-radius: 8px; padding: 12px 14px; max-width: 380px; }
  .note b { color: #111; }
  .close { margin-top: 16px; font-size: 12px; color: #888; }
</style></head>
<body><div class="wrap">
  <h1>${pack ? 'Payment complete' : 'Payment unavailable'}</h1>
  <div class="product">${htmlEscape(productLabel)}</div>
  <div class="detail">${detail}</div>
  <div class="note">${pack
    ? 'Your VIP membership and items have been added to your account. Click the <b>X</b> at the top-right corner of this window to finish.'
    : 'Close this window with the <b>X</b> at the top-right corner and try again.'}</div>
  <div class="close">Mobile payment &middot; MovieStarPlanet</div>
</div></body></html>`);
});










function clubDate(value) {
  const d = value instanceof Date ? value : new Date(value || 0);
  return Number.isFinite(d.getTime()) ? d : new Date(0);
}




function clubCategoryId(value) {
  const id = Number(value);
  return id >= 1 && id <= 6 ? id : 1;
}

function buildClubObject(doc) {
  const d = doc || {};
  return typedAmfObject('MovieStarPlanet.DBML.Club', {
    ClubId: Number(d.clubId) || 0,
    Name: String(d.name || ''),
    BadgeScrapBlogId: Number(d.badgeScrapBlogId) || 0,
    DescriptionScrapBlogId: Number(d.descriptionScrapBlogId) || 0,
    Created: clubDate(d.created),
    LastActivity: clubDate(d.lastActivity),
    MemberCount: (d.members || []).filter((m) => Number(m.memberType) !== 1).length,
    Deleted: Number(d.deleted) || 0,
    ClubType: Number(d.clubType) || 0,
    Category: clubCategoryId(d.category),
  });
}

function buildClubActorObject(doc) {
  const d = doc || {};
  return typedAmfObject('MovieStarPlanet.WebService.Clubs.ClubActor', {
    ActorId: Number(d.actorId) || 0,
    CreatedClubs: Number(d.createdClubs) || 0,
    Memberships: Number(d.memberships) || 0,
  });
}

function buildClubActorRelObject(doc, clubId, actorId) {
  const d = doc || {};
  return typedAmfObject('MovieStarPlanet.DBML.ClubActorRel', {
    ClubId: Number(d.clubId ?? clubId) || 0,
    ActorId: Number(d.actorId ?? actorId) || 0,
    MemberType: Number(d.memberType) || 0,
    MemberSince: clubDate(d.memberSince),
    LastActivity: clubDate(d.lastActivity),
  });
}

function buildClubMemberObject(doc, clubId) {
  const d = doc || {};
  return typedAmfObject('MovieStarPlanet.DBML.ClubMember', {
    ClubId: Number(d.clubId ?? clubId) || 0,
    ActorId: Number(d.actorId) || 0,
    MemberType: Number(d.memberType) || 0,
    MemberSince: clubDate(d.memberSince),
    Name: String(d.name || ''),
    LastActivity: clubDate(d.lastActivity),
  });
}

function buildClubEntityListItemObject(doc, clubId) {
  const d = doc || {};
  return typedAmfObject('MovieStarPlanet.DBML.ClubEntityListItem', {
    ClubEntityRelId: Number(d.relId) || 0,
    ClubId: Number(d.clubId ?? clubId) || 0,
    EntityType: Number(d.entityType) || 0,
    EntityId: Number(d.entityId) || 0,
    Added: clubDate(d.added),
    Name: String(d.name || ''),
    Deleted: Number(d.deleted) || 0,
    Likes: Number(d.likes) || 0,
    Sells: Number(d.sells) || 0,
    AddedById: Number(d.addedById) || 0,
    AddedByName: String(d.addedByName || ''),
    CreatorId: Number(d.creatorId) || 0,
    CreatorName: String(d.creatorName || ''),
    OfActorId: Number(d.ofActorId) || 0,
    OfActorName: String(d.ofActorName || ''),
    FameEarned: Number(d.fameEarned) || 0,
    StarCoinsEarned: Number(d.starCoinsEarned) || 0,
    AverageRating: Number(d.averageRating) || 0,
    WatchedCount: Number(d.watchedCount) || 0,
    ExternalId: String(d.externalId || ''),
    ExternalVideoId: Number(d.externalVideoId) || 0,
  });
}

function buildClubOperations() {
  return {
    'MovieStarPlanet.WebService.Clubs.AMFClubService.GetClubActor': async (args) => {
      const actorId = await actorIdFromArgs(args, 0);
      if (!actorId) return buildClubActorObject({});
      return buildClubActorObject(await db.getClubActor(actorId));
    },
    'MovieStarPlanet.WebService.Clubs.AMFClubService.GetClubActorRel': async (args) => {
      const a = tailArgs(args);
      const actorId = Number(a[0]) || await actorIdFromArgs(args, 0);
      const clubId = Number(a[1]) || 0;
      if (!actorId || !clubId) return null;
      const rel = await db.getClubActorRel(actorId, clubId);

      return rel ? buildClubActorRelObject(rel) : null;
    },
    'MovieStarPlanet.WebService.Clubs.AMFClubService.GetPagedClubsList': async (args) => {
      const a = tailArgs(args);
      const actorId = Number(a[0]) || await actorIdFromArgs(args, 0) || 0;
      const page = await db.getPagedClubs(
        actorId,
        Number(a[1]) || 0,
        Number(a[2]) || 0,
        Number(a[3]) || 0,
        String(a[4] || ''),
        Number(a[5]) || 0,
        Number(a[6]) || 10,
      );
      return typedAmfObject('MovieStarPlanet.WebService.Clubs.PagedClubList', {
        totalRecords: page.totalRecords,
        pageindex: page.pageindex,
        pagesize: page.pagesize,
        items: page.items.map(buildClubObject),
      });
    },
    'MovieStarPlanet.WebService.Clubs.AMFClubService.GetClub': async (args) => {
      const clubId = Number(tailArgs(args)[0]) || 0;
      const doc = clubId ? await db.getClubById(clubId) : null;
      return buildClubObject(doc || { clubId, clubType: 1, category: 0 });
    },
    'MovieStarPlanet.WebService.Clubs.AMFClubService.GetPagedClubMembersList': async (args) => {
      const a = tailArgs(args);
      const page = await db.getPagedClubMembers(
        Number(a[0]) || 0,
        Number(a[1]) || 0,
        Number(a[2]) || 0,
        Number(a[3]) || 10,
      );
      const clubId = Number(a[0]) || 0;
      return typedAmfObject('MovieStarPlanet.WebService.Clubs.PagedClubMembersList', {
        totalRecords: page.totalRecords,
        pageindex: page.pageindex,
        pagesize: page.pagesize,
        items: page.items.map((m) => buildClubMemberObject(m, clubId)),
      });
    },
    'MovieStarPlanet.WebService.Clubs.AMFClubService.GetClubEntityContent': async (args) => {
      const a = tailArgs(args);
      const clubId = Number(a[1]) || 0;
      const page = await db.getPagedClubContent(
        clubId,
        Number(a[2]) || 0,
        Number(a[3]) || 0,
        Number(a[4]) || 10,
      );
      return typedAmfObject('MovieStarPlanet.WebService.Clubs.PagedClubEntityContentList', {
        totalRecords: page.totalRecords,
        pageindex: page.pageindex,
        pagesize: page.pagesize,
        items: page.items.map((c) => buildClubEntityListItemObject(c, clubId)),
      });
    },


    'MovieStarPlanet.WebService.Clubs.AMFClubService.SaveClub': async (args) => {
      const a = tailArgs(args);
      const actorId = Number(a[0]) || await actorIdFromArgs(args, 0);
      const club = a[1];
      if (!actorId || !club || typeof club !== 'object') return -1;
      return db.saveClub(actorId, club);
    },
    'MovieStarPlanet.WebService.Clubs.AMFClubService.RequestJoinClub': async (args) => {
      const a = tailArgs(args);
      const actorId = Number(a[0]) || await actorIdFromArgs(args, 0);
      const clubId = Number(a[1]) || 0;
      if (!actorId || !clubId) return -1;
      return db.requestJoinClub(actorId, clubId);
    },
    'MovieStarPlanet.WebService.Clubs.AMFClubService.LeaveClub': async (args) => {
      const a = tailArgs(args);
      const actorId = Number(a[0]) || await actorIdFromArgs(args, 0);
      const clubId = Number(a[1]) || 0;
      if (!actorId || !clubId) return -1;
      return db.leaveClub(actorId, clubId);
    },
    'MovieStarPlanet.WebService.Clubs.AMFClubService.ApproveClubMembership': async (args) => {
      const a = tailArgs(args);
      return db.approveClubMember(Number(a[0]) || 0, Number(a[1]) || 0, Number(a[2]) || 0);
    },
    'MovieStarPlanet.WebService.Clubs.AMFClubService.KickClubMember': async (args) => {
      const a = tailArgs(args);
      return db.kickClubMember(Number(a[0]) || 0, Number(a[1]) || 0, Number(a[2]) || 0);
    },
    'MovieStarPlanet.WebService.Clubs.AMFClubService.CreateClubEntityRel': async (args) => {
      const a = tailArgs(args);
      const actorId = Number(a[0]) || await actorIdFromArgs(args, 0);
      const clubId = Number(a[1]) || 0;
      const entityType = Number(a[2]) || 0;
      const entityId = Number(a[3]) || 0;
      if (!actorId || !clubId || !entityType) return -1;
      return db.createClubContent(actorId, clubId, entityType, entityId);
    },
    'MovieStarPlanet.WebService.Clubs.AMFClubService.RemoveClubEntityRel': async (args) => {
      const a = tailArgs(args);
      const actorId = Number(a[0]) || await actorIdFromArgs(args, 0);
      return db.removeClubContent(actorId, Number(a[1]) || 0, Number(a[2]) || 0);
    },
    'MovieStarPlanet.WebService.Clubs.AMFClubService.ResetClub': async (args) => {
      const a = tailArgs(args);
      return db.resetClub(Number(a[0]) || 0, Number(a[1]) || 0);
    },
    'MovieStarPlanet.WebService.Clubs.AMFClubService.GetBadgeScrapBlogId': async (args) => {
      const clubId = Number(tailArgs(args)[0]) || 0;
      return clubId ? db.getClubBadgeScrapBlogId(clubId) : 0;
    },
  };
}









function competitionDate(value) {
  const d = value instanceof Date ? value : new Date(value || 0);
  return Number.isFinite(d.getTime()) ? d : new Date(0);
}

function buildMovieCompetitionActorObject(doc) {
  const d = doc || {};
  return typedAmfObject('MovieStarPlanet.DBML.MovieCompetitionActor', {
    ActorId: Number(d.actorId) || 0,
    Name: String(d.name || ''),
    MembershipPurchasedDate: competitionDate(d.membershipPurchasedDate),
    MembershipTimeoutDate: competitionDate(d.membershipTimeoutDate),
    Moderator: Number(d.moderator) || 0,
  });
}

function buildMovieCompetitionMovieObject(doc) {
  const d = doc || {};
  return typedAmfObject('MovieStarPlanet.DBML.MovieCompetitionMovie', {
    MovieId: Number(d.movieId ?? d.entryId) || 0,
    Name: String(d.name || ''),
    ActorId: Number(d.actorId) || 0,
    State: Number(d.state) || 0,
    WatchedTotalCount: Number(d.watchedTotalCount) || 0,
    WatchedActorCount: Number(d.watchedActorCount) || 0,
    RatedCount: Number(d.ratedCount) || 0,
    RatedTotalScore: Number(d.ratedTotalScore) || 0,
    CreatedDate: competitionDate(d.createdDate ?? d.created),
    PublishedDate: competitionDate(d.publishedDate ?? d.created),
    AverageRating: Number(d.averageRating) || 0,
    StarCoinsEarned: Number(d.starCoinsEarned) || 0,
    Complexity: Number(d.complexity) || 0,
    competitiondate: competitionDate(d.competitiondate ?? d.created),
    _MovieCompetitionActor: buildMovieCompetitionActorObject({
      actorId: d.actorId,
      name: d.name,
    }),
  });
}

function buildMovieCompetitionLookObject(doc) {
  const d = doc || {};
  return typedAmfObject('MovieStarPlanet.DBML.MovieCompetitionLook', {
    LookId: Number(d.LookId ?? d.lookId ?? d.entryId) || 0,
    ActorId: Number(d.ActorId ?? d.actorId) || 0,
    actorName: String(d.actorName || ''),
    CreatorId: Number(d.CreatorId ?? d.creatorId ?? d.actorId) || 0,
    creatorName: String(d.creatorName || ''),
    Created: competitionDate(d.Created ?? d.created),
    Headline: String(d.Headline ?? d.headline ?? d.name ?? ''),
    LookData: d.LookData || null,
    Likes: Number(d.Likes ?? d.likes) || 0,
    Sells: Number(d.Sells ?? d.sells) || 0,
    LastEditedOn: competitionDate(d.LastEditedOn ?? d.lastEdited ?? d.created),
  });
}

function buildMovieCompetitionRoomObject(doc) {
  const d = doc || {};
  return typedAmfObject('MovieStarPlanet.DBML.MovieCompetitionRoom', {
    ActorId: Number(d.ActorId ?? d.actorId) || 0,
    Name: String(d.Name ?? d.name ?? ''),
    RoomLikes: String(d.RoomLikes ?? '0'),
    MovieCompetitionRoomRels: null,
  });
}

function buildCompetitionScrapBlogObject(doc) {
  const d = doc || {};
  return typedAmfObject('MovieStarPlanet.DBML.CompetitionScrapBlog', {
    ActorId: Number(d.ActorId ?? d.actorId) || 0,
    CompetitionScrapBlogActor: typedAmfObject(
      'MovieStarPlanet.DBML.CompetitionScrapBlogActor',
      {
        ActorId: Number(d.ActorId ?? d.actorId) || 0,
        Name: String(d.Name ?? d.name ?? ''),
        MembershipPurchasedDate: competitionDate(0),
        MembershipTimeoutDate: competitionDate(0),
        Moderator: 0,
      },
    ),
    Created: competitionDate(d.Created ?? d.created),
    Deleted: Number(d.Deleted) || 0,
    FameEarned: Number(d.FameEarned) || 0,
    Likes: Number(d.Likes) || 0,
    Name: String(d.Name ?? d.name ?? ''),
    PublishedDate: competitionDate(d.PublishedDate ?? d.created),
    ScrapBlogId: Number(d.ScrapBlogId ?? d.entryId) || 0,
    ScrapBlogType: Number(d.ScrapBlogType) || 0,
    Status: Number(d.Status) || 0,
    TemplateType: Number(d.TemplateType) || 0,
  });
}

function buildMovieCompetitionObject(doc) {
  const d = doc || {};
  return typedAmfObject('MovieStarPlanet.DBML.MovieCompetition', {
    MovieCompetitionId: Number(d.movieCompetitionId) || 0,
    Name: String(d.name || ''),
    Description: String(d.description || ''),
    RequiredText: String(d.requiredText || ''),
    StartTime: competitionDate(d.startTime),
    EndTime: competitionDate(d.endTime),
    Status: Number(d.status) || 0,
    Movie1id: Number(d.movie1Id) || 0,
    Movie2id: Number(d.movie2Id) || 0,
    Movie3id: Number(d.movie3Id) || 0,
    Prize1: Number(d.prize1) || 0,
    Prize2: Number(d.prize2) || 0,
    Prize3: Number(d.prize3) || 0,
    Prize1VIP: Number(d.prize1Vip) || 0,
    Prize2VIP: Number(d.prize2Vip) || 0,
    Prize3VIP: Number(d.prize3Vip) || 0,
    NewsId: Number(d.newsId) || 0,
    SourceId: Number(d.sourceId) || 0,
    EntityType: Number(d.entityType) || 0,
    Prize1Diamonds: Number(d.prize1Diamonds) || 0,
    Prize2Diamonds: Number(d.prize2Diamonds) || 0,
    Prize3Diamonds: Number(d.prize3Diamonds) || 0,
    Movie1: null,
    Movie2: null,
    Movie3: null,
    MovieCompetitionRooms: null,
    MovieCompetitionRooms1: null,
    MovieCompetitionRooms2: null,
    MovieCompetitionLooks: null,
    MovieCompetitionLooks1: null,
    MovieCompetitionLooks2: null,
    CompetitionScrapBlog1: null,
    CompetitionScrapBlog2: null,
    CompetitionScrapBlog3: null,
  });
}

function buildPagedCompetitionObject(alias, page, mapItem) {
  return typedAmfObject(alias, {
    totalRecords: Number(page.totalRecords) || 0,
    pageindex: Number(page.pageindex) || 0,
    pagesize: Number(page.pagesize) || 0,
    items: (page.items || []).map(mapItem),
  });
}

function buildCompetitionOperations() {
  const SVC = 'MovieStarPlanet.WebService.Competition.AMFCompetitionService.';
  const PAGE = 'MovieStarPlanet.WebService.Competition.CompetitionService.';



  const participantList = async (args, entityType) => {
    const a = tailArgs(args);
    const competitionId = Number(a[0]) || 0;
    const pageIndex = Number(a[2]) || 0;
    const pageSize = Number(a[3]) || 10;
    const page = await db.listCompetitionEntries(competitionId, entityType, pageIndex, pageSize);
    return page;
  };

  return {
    [SVC + 'GetMovieCompetitionListById']: async (args) => {
      const a = tailArgs(args);
      const page = await db.listMovieCompetitions(
        Number(a[0]) || -1,
        Number(a[1]) || 0,
        Number(a[2]) || 0,
        Number(a[3]) || 1,
      );
      return buildPagedCompetitionObject(
        PAGE + 'PagedMovieCompetitionList', page, buildMovieCompetitionObject,
      );
    },
    [SVC + 'GetMovieCompetitionList']: async (args) => {
      const a = tailArgs(args);
      const page = await db.listMovieCompetitions(
        Number(a[0]) || -1,
        Number(a[1]) || 0,
        Number(a[2]) || 0,
        Number(a[3]) || 1,
      );
      return buildPagedCompetitionObject(
        PAGE + 'PagedMovieCompetitionList', page, buildMovieCompetitionObject,
      );
    },
    [SVC + 'GetMovieCompetition']: async (args) => {
      const id = Number(tailArgs(args)[0]) || 0;
      const doc = id ? await db.getMovieCompetition(id) : null;
      return buildMovieCompetitionObject(doc || { movieCompetitionId: id });
    },
    [SVC + 'GetMovieCompetitionListByNewsId']: async (args) => {
      const newsId = Number(tailArgs(args)[0]) || 0;
      const rows = await db.listMovieCompetitionsByNewsId(newsId);
      return rows.map(buildMovieCompetitionObject);
    },
    [SVC + 'GetParticipatingMovies']: async (args) => {
      const page = await participantList(args, 3);
      return buildPagedCompetitionObject(
        PAGE + 'PagedMovieCompetitionMovieList', page, buildMovieCompetitionMovieObject,
      );
    },
    [SVC + 'GetParticipatingLooks']: async (args) => {
      const page = await participantList(args, 1);
      return buildPagedCompetitionObject(
        PAGE + 'PagedMovieCompetitionLookList', page, buildMovieCompetitionLookObject,
      );
    },
    [SVC + 'GetParticipatingRooms']: async (args) => {
      const page = await participantList(args, 2);
      return buildPagedCompetitionObject(
        PAGE + 'PagedMovieCompetitionRoomList', page, buildMovieCompetitionRoomObject,
      );
    },
    [SVC + 'GetParticipatingScrapBlogs']: async (args) => {
      const page = await participantList(args, 7);
      return buildPagedCompetitionObject(
        PAGE + 'PagedCompetitionScrapBlogList', page, buildCompetitionScrapBlogObject,
      );
    },
    [SVC + 'GetSubmittedMovieCompetitionMovie']: async (args) => {
      const a = tailArgs(args);
      const entry = await db.getCompetitionEntry(Number(a[0]) || 0, Number(a[1]) || 0, 3);
      return entry ? buildMovieCompetitionMovieObject(entry) : null;
    },
    [SVC + 'GetSubmittedMovieCompetitionLook']: async (args) => {
      const a = tailArgs(args);
      const entry = await db.getCompetitionEntry(Number(a[0]) || 0, Number(a[1]) || 0, 1);
      if (!entry) return null;
      const look = await db.getLook(Number(entry.entityId) || 0);
      return buildMovieCompetitionLookObject(look || entry);
    },
    [SVC + 'GetSubmittedMovieCompetitionRoom']: async (args) => {
      const a = tailArgs(args);
      const entry = await db.getCompetitionEntry(Number(a[0]) || 0, Number(a[1]) || 0, 2);
      return entry ? buildMovieCompetitionRoomObject(entry) : null;
    },
    [SVC + 'GetSubmittedScrapBlog']: async (args) => {
      const a = tailArgs(args);
      const entry = await db.getCompetitionEntry(Number(a[0]) || 0, Number(a[1]) || 0, 7);
      return entry ? buildCompetitionScrapBlogObject(entry) : null;
    },
    [SVC + 'SubmitEntityToCompetition']: async (args) => {
      const a = tailArgs(args);
      return db.submitCompetitionEntry(
        Number(a[0]) || 0,
        Number(a[1]) || 0,
        Number(a[2]) || await actorIdFromArgs(args, 2) || 0,
      );
    },
    [SVC + 'HasActorVotedInCompetition']: async (args) => {
      const a = tailArgs(args);
      return db.hasActorVotedInCompetition(Number(a[0]) || 0, Number(a[1]) || 0);
    },
    [SVC + 'VoteInMovieCompetition']: async (args) => {
      const a = tailArgs(args);
      await db.voteInCompetition(Number(a[0]) || 0, Number(a[1]) || 0, Number(a[2]) || 0);
      return true;
    },
    [SVC + 'SaveMovieCompetition']: async (args) => {
      const a = tailArgs(args);
      const doc = await db.saveMovieCompetition(a[0], a[1]);
      return buildMovieCompetitionObject(doc || {});
    },
    [SVC + 'LinkCompetitionToTheme']: async (args) => {
      const a = tailArgs(args);
      return db.linkCompetitionToTheme(Number(a[0]) || 0, Number(a[1]) || 0);
    },
  };
}







function buildDailyCompetitionOperations() {
  const SVC = 'MovieStarPlanet.WebService.DailyCompetition.AMFDailyCompetitionService.';
  return {
    [SVC + 'getTodaysTheme']: async () => {
      const theme = db.dailyThemeFor();
      return typedAmfObject('MovieStarPlanet.WebService.DailyCompetition.DailyThemeValueObject', {
        Id: theme.id,
        Name: theme.name,
        secsLeft: theme.secsLeft,
      });
    },
    [SVC + 'getVoteScore']: async (args) => {
      const actorId = Number(tailArgs(args)[0]) || await actorIdFromArgs(args, 0) || 0;
      const state = await db.getDailyVoteState(actorId);
      return {
        Progress: state.progress,
        SubmissionResets: state.submissionResets,
        submissionResets: state.submissionResets,
      };
    },
    [SVC + 'getRandomItem']: async (args) => {
      const actorId = Number(tailArgs(args)[0]) || await actorIdFromArgs(args, 0) || 0;
      const item = await db.getDailyRandomItem(actorId);
      return typedAmfObject('MovieStarPlanet.WebService.DailyCompetition.DailyRateValueObject', {
        ThemeId: Number(item.themeId || (item.theme && item.theme.id)) || 0,
        ThemeName: String(item.themeName || (item.theme && item.theme.name) || ''),
        ContentType: Number(item.contentType) || 1,
        IdA: Number(item.idA) || 0,
        IdB: Number(item.idB) || 0,
        ActorIdA: Number(item.actorIdA) || 0,
        ActorIdB: Number(item.actorIdB) || 0,
        ScoreA: Number(item.scoreA) || 0,
        ScoreB: Number(item.scoreB) || 0,
        nameA: String(item.nameA || ''),
        nameB: String(item.nameB || ''),
        data: !!item.data,
      });
    },
    [SVC + 'canSubmit']: async (args) => {
      const a = tailArgs(args);
      const actorId = Number(a[0]) || await actorIdFromArgs(args, 0) || 0;
      return db.dailyCanSubmit(actorId, Number(a[1]) || 0);
    },
    [SVC + 'addToComp']: async (args) => {
      const a = tailArgs(args);
      return db.dailyAddToComp(Number(a[0]) || 0, Number(a[1]) || 0, Number(a[2]) || 0);
    },
    [SVC + 'voteFor']: async (args) => {
      const a = tailArgs(args);
      return db.dailyVote(
        Number(a[0]) || 0,
        Number(a[1]) || 0,
        Number(a[2]) || 0,
        Number(a[3]) || 0,
        Number(a[4]) || 0,
      );
    },
    [SVC + 'IncrementSubmissionResets']: async (args) => {
      const actorId = await actorIdFromArgs(args, 0) || Number(tailArgs(args)[0]) || 0;
      return db.dailyIncrementSubmissionResets(actorId);
    },
  };
}





function buildDesignListItemObject(row) {
  const d = row || {};
  return typedAmfObject('MovieStarPlanet.WebService.DesignStudio.DesignListItem', {
    DesignId: Number(d.designId) || 0,
    ActorId: Number(d.actorId) || 0,
    ActorName: String(d.actorName || ''),
    ActorMemberTimeout: new Date(0),
    OwnerId: Number(d.ownerId) || 0,
    OwnerName: String(d.ownerName || ''),
    OwnerMemberTimeout: new Date(0),
    ActorClothesRelId: Number(d.actorClothesRelId) || 0,
    ClothesId: Number(d.clothesId) || 0,
    Created: d.created ? new Date(d.created) : new Date(0),
    Name: String(d.name || ''),
    Likes: Number(d.likes) || 0,
    Deleted: Number(d.deleted) || 0,
    Status: Number(d.status) || 0,
    FameEarned: Number(d.fameEarned) || 0,
    Price: Number(d.price) || 0,
    Vip: Number(d.vip) || 0,
    DiamondsPrice: Number(d.diamondsPrice) || 0,
    AmountForSale: Number(d.amountForSale) || 0,
    DateForSale: d.dateForSale ? new Date(d.dateForSale) : null,
    OriginalActorClothesRelId: Number(d.originalActorClothesRelId) || 0,
    SkinId: Number(d.skinId) || 0,
    ClothesCategoryId: Number(d.clothesCategoryId) || 0,
  });
}

function buildPagedDesignObject(page) {
  return {
    totalRecords: Number(page.totalRecords) || 0,
    isFullPage: page.items.length === page.pagesize,
    pageindex: Number(page.pageindex) || 0,
    pagesize: Number(page.pagesize) || 0,
    items: page.items.map(buildDesignListItemObject),
  };
}

function buildDesignResult(code, data) {
  return {
    Code: Number(code) || 0,
    Data: data === undefined ? false : data,
    Description: '',
  };
}




function designTemplateClothesId(design) {
  const templateId = Number(design && design.templateId) || 0;
  if (CLOTHES_CATALOG[templateId]) return templateId;
  const categoryId = Number(design && design.clothesCategoryId) || 0;
  const pool = Object.values(CLOTHES_CATALOG);
  const match = pool.find((c) => Number(c.ClothesCategoryId) === categoryId) || pool[0];
  return match ? Number(match.ClothesId) || 0 : 0;
}

function buildDesignOperations() {
  const SVC = 'MovieStarPlanet.WebService.DesignStudio.AMFDesignStudioWebService.';
  const SHOP = 'MovieStarPlanet.WebService.DesignStudio.AMFDesignShopWebService.';

  const paged = async (opts) => buildPagedDesignObject(await db.listDesigns(opts));

  return {
    [SVC + 'GetPagedListOfTopDesigns']: async (args) => {
      const a = tailArgs(args);
      return paged({
        skinId: Number(a[0]) || 0,
        pageIndex: Number(a[1]) || 0,
        pageSize: Number(a[2]) || 7,
        sort: 'top',
      });
    },
    [SVC + 'GetPagedListOfNewestDesigns']: async (args) => {
      const a = tailArgs(args);
      return paged({
        skinId: Number(a[0]) || 0,
        pageIndex: Number(a[1]) || 0,
        pageSize: Number(a[2]) || 7,
      });
    },
    [SVC + 'GetPagedListOfMyDesigns']: async (args) => {
      const a = tailArgs(args);
      return paged({
        actorId: Number(a[0]) || await actorIdFromArgs(args, 0) || 0,
        pageIndex: Number(a[1]) || 0,
        pageSize: Number(a[2]) || 7,
      });
    },

    [SVC + 'GetPagedListOfDesignsFromUser']: async (args) => {
      const a = tailArgs(args);
      return paged({
        actorId: Number(a[0]) || 0,
        pageIndex: Number(a[1]) || 0,
        pageSize: Number(a[2]) || 7,
      });
    },
    [SVC + 'GetPagedListOfFriendsDesigns']: async (args) => {
      const a = tailArgs(args);
      const actorId = Number(a[1]) || await actorIdFromArgs(args, 1) || 0;
      const friendIds = actorId ? await db.listFriends(actorId) : [];
      return paged({
        skinId: Number(a[0]) || 0,
        actorIds: friendIds,
        pageIndex: Number(a[2]) || 0,
        pageSize: Number(a[3]) || 7,
      });
    },
    [SVC + 'GetPagedListOfCategoryDesigns']: async (args) => {
      const a = tailArgs(args);
      return paged({
        skinId: Number(a[0]) || 0,
        categoryId: Number(a[1]) || 0,
        pageIndex: Number(a[2]) || 0,
        pageSize: Number(a[3]) || 6,
      });
    },
    [SVC + 'SearchDesign']: async (args) => {
      const a = tailArgs(args);
      return paged({
        search: String(a[0] || ''),
        searchField: 'name',
        pageIndex: Number(a[1]) || 0,
        pageSize: Number(a[2]) || 6,
      });
    },
    [SVC + 'SearchDesigner']: async (args) => {
      const a = tailArgs(args);
      return paged({
        search: String(a[0] || ''),
        searchField: 'actorName',
        pageIndex: Number(a[1]) || 0,
        pageSize: Number(a[2]) || 6,
      });
    },
    [SVC + 'SaveDesignSecure']: async (args) => {
      const a = tailArgs(args);
      const actorId = Number(a[0]) || await actorIdFromArgs(args, 0) || 0;
      const doc = await db.saveDesignRecord(actorId, {
        designId: Number(a[1]) || 0,
        name: a[2],
        data: a[3],
        templateId: Number(a[5]) || 0,
        templateColors: a[6],
      });
      return typedAmfObject('MovieStarPlanet.WebService.DesignStudio.SaveDesignResult', {
        designId: doc ? Number(doc.designId) || 0 : 0,
        hash: doc ? String(doc.hash || '') : '',
      });
    },
    [SVC + 'ProduceDesign']: async (args) => {
      const a = tailArgs(args);
      const actorId = Number(a[0]) || await actorIdFromArgs(args, 0) || 0;
      const ok = await db.produceDesignRecord(actorId, Number(a[1]) || 0);
      return buildDesignResult(ok ? 0 : -1, ok);
    },
    [SVC + 'DeleteDesign']: async (args) => {
      const a = tailArgs(args);
      const actorId = Number(a[0]) || await actorIdFromArgs(args, 0) || 0;
      const ok = await db.deleteDesignRecord(actorId, Number(a[1]) || 0, false);
      return buildDesignResult(ok ? 0 : -1, ok);
    },
    [SVC + 'ModeratorDeleteDesigns']: async (args) => {
      const a = tailArgs(args);
      const actorId = Number(a[0]) || await actorIdFromArgs(args, 0) || 0;
      const ok = await db.deleteDesignRecord(actorId, Number(a[1]) || 0, true);
      return buildDesignResult(ok ? 0 : -1, ok);
    },
    [SVC + 'RenameDesign']: async (args) => {
      const a = tailArgs(args);
      const actorId = Number(a[0]) || await actorIdFromArgs(args, 0) || 0;
      return db.renameDesignRecord(actorId, Number(a[1]) || 0, a[2]);
    },
    [SVC + 'AutoRenameDesign']: async (args) => db.autoRenameDesignRecord(Number(tailArgs(args)[0]) || 0),


    [SHOP + 'GetDesignsForSale']: async (args) => {
      const a = tailArgs(args);
      return paged({
        forSale: true,
        skinId: Number(a[0]) || 0,
        pageIndex: Number(a[1]) || 0,
        pageSize: Number(a[2]) || 7,
      });
    },
    [SHOP + 'BuyDesignCopy']: async (args) => {
      const a = tailArgs(args);
      const actorId = Number(a[0]) || await actorIdFromArgs(args, 0) || 0;
      const designId = Number(a[1]) || 0;
      const design = await db.getDesign(designId);
      if (!actorId || !design) return buildDesignResult(-1, null);
      const clothesId = designTemplateClothesId(design);
      const result = await db.buyDesignCopyRecord(actorId, designId, clothesId);
      if (result.code !== 0) return buildDesignResult(result.code, null);
      const relId = Number(result.data && result.data.clothesId) || 0;
      if (relId) await db.addClothes(actorId, [relId]);
      const acr = relId ? buildActorClothesRels(actorId, [relId], [relId], {})[0] || null : null;
      return buildDesignResult(0, acr);
    },
    [SHOP + 'SellDesign']: async (args) => {
      const a = tailArgs(args);
      const actorId = Number(a[0]) || await actorIdFromArgs(args, 0) || 0;
      return db.sellDesignRecord(actorId, Number(a[1]) || 0, Number(a[2]) || 0);
    },
    [SHOP + 'NumberOfDesignsForSale']: async (args) => {
      const actorId = Number(tailArgs(args)[0]) || await actorIdFromArgs(args, 0) || 0;
      return db.numberOfDesignsForSale(actorId);
    },
    [SHOP + 'CancelDesignSale']: async (args) => {
      const a = tailArgs(args);
      const actorId = Number(a[0]) || await actorIdFromArgs(args, 0) || 0;
      return db.cancelDesignSaleRecord(actorId, Number(a[1]) || 0);
    },
  };
}









function movieDate(value) {
  const d = value instanceof Date ? value : new Date(value || 0);
  return Number.isFinite(d.getTime()) ? d : new Date(0);
}

function movieAverage(row) {
  const count = Number(row && row.ratedCount) || 0;
  const total = Number(row && row.ratedTotalScore) || 0;
  return count > 0 ? total / count : 0;
}

function amf3U29(n) {
  const v = Number(n) >>> 0;
  if (v < 0x80) return Buffer.from([v]);
  if (v < 0x4000) return Buffer.from([0x80 | (v >> 7), v & 0x7f]);
  if (v < 0x200000) return Buffer.from([0x80 | (v >> 14), 0x80 | ((v >> 7) & 0x7f), v & 0x7f]);
  return Buffer.from([
    0x80 | (v >> 22), 0x80 | ((v >> 15) & 0x7f), 0x80 | ((v >> 8) & 0x7f), v & 0xff,
  ]);
}







const AMF3_BYTE_ARRAY_FORCED_TYPE = {
  id: 0x11,
  referencable: false,
  encode(value) { this.write(value); },
};

function amfByteArray(bytes) {
  let body = Buffer.alloc(0);
  if (Buffer.isBuffer(bytes)) body = bytes;
  else if (Array.isArray(bytes)) body = Buffer.from(bytes.map((b) => Number(b) & 0xff));
  else if (bytes && Array.isArray(bytes.data)) body = Buffer.from(bytes.data.map((b) => Number(b) & 0xff));
  const raw = Buffer.concat([Buffer.from([0x0c]), amf3U29((body.length << 1) | 1), body]);
  return new amfjs.ForcedTypeValue(raw, AMF3_BYTE_ARRAY_FORCED_TYPE);
}

function buildMovieActorRelObject(movieId, actorId, index) {
  return typedAmfObject('MovieStarPlanet.DBML.MovieActorRel', {
    MovieActorRelId: (Number(movieId) || 0) * 10 + index,
    MovieId: Number(movieId) || 0,
    ActorId: anchorIdFor(actorId),
    FigureNumber: index,
    State: 0,
  });
}

function buildMovieObject(row) {
  const d = row || {};
  const movieId = Number(d.movieId) || 0;
  const state = Number.isFinite(Number(d.state)) ? Number(d.state) : -1;





  const movieData = db.storedBytes(d.movieData) || db.MOVIE_EMPTY_DATA;
  const actorClothesData = db.storedBytes(d.actorClothesData) || db.MOVIE_EMPTY_ACTOR_CLOTHES;
  const relIds = Array.isArray(d.movieActorIds) ? d.movieActorIds : [];
  return typedAmfObject('MovieStarPlanet.DBML.Movie', {
    MovieId: movieId,
    Name: String(d.name || ''),
    ActorId: anchorIdFor(d.actorId),
    Guid: String(d.guid || ''),
    State: state,
    WatchedTotalCount: Number(d.watchedTotalCount) || 0,
    WatchedActorCount: Number(d.watchedActorCount) || 0,
    RatedCount: Number(d.ratedCount) || 0,
    RatedTotalScore: Number(d.ratedTotalScore) || 0,
    CreatedDate: movieDate(d.created),
    PublishedDate: movieDate(d.publishedDate || d.created),
    AverageRating: movieAverage(d),
    StarCoinsEarned: Number(d.starCoinsEarned) || 0,
    MovieData: amfByteArray(movieData),
    Complexity: Number(d.complexity) || 0,
    CompetitionDate: movieDate(d.competitionDate),
    ActorClothesData: amfByteArray(actorClothesData),
    MovieActorRels: typedAmfObject('flex.messaging.io.ArrayCollection', {
      source: relIds.map((id, i) => buildMovieActorRelObject(movieId, id, i)),
    }),
    Scenes: typedAmfObject('flex.messaging.io.ArrayCollection', { source: [] }),
  });
}

function buildMovieListItemObject(row, flags, account) {
  const d = row || {};
  const f = flags || {};
  const acc = account || {};
  return typedAmfObject('MovieStarPlanet.WebService.MovieService.MovieListItem', {
    movieId: Number(d.movieId) || 0,
    name: String(d.name || ''),
    movieState: Number(d.state) || 0,
    movieGuid: String(d.guid || ''),
    directorId: anchorIdFor(d.actorId),
    date: movieDate(d.publishedDate || d.created),
    instructorName: String(d.actorName || acc.username || ''),
    watchTotalCount: Number(d.watchedTotalCount) || 0,
    ratedCount: Number(d.ratedCount) || 0,
    ratedTotalScore: Number(d.ratedTotalScore) || 0,
    starCoinsEarned: Number(d.starCoinsEarned) || 0,
    membershipTimeoutDate: acc.membership_timeout
      ? movieDate(acc.membership_timeout) : new Date(0),
    VipTier: Number.isFinite(Number(acc.vip_tier)) ? Number(acc.vip_tier) : -1,
    watched: !!f.watched,
    rated: !!f.rated,
  });
}

async function buildMovieListItems(page, viewerId) {
  const rows = (page && page.items) || [];
  const actorIds = [...new Set(rows.map((r) => Number(r.actorId)).filter((n) => n > 0))];
  const accounts = await Promise.all(actorIds.map((id) => db.findAccountByActorId(id).catch(() => null)));
  const byId = new Map();
  accounts.forEach((acc) => { if (acc) byId.set(Number(acc.actor_id), acc); });
  const flags = await db.movieFlagsFor(viewerId, rows.map((r) => Number(r.movieId)));
  return rows.map((r) => buildMovieListItemObject(
    r,
    flags.get(Number(r.movieId)),
    byId.get(Number(r.actorId)),
  ));
}

function buildPagedMovieObject(page, items) {
  return typedAmfObject('MovieStarPlanet.WebService.MovieService.PagedMovieList', {
    totalRecords: Number(page && page.totalRecords) || 0,
    pageindex: Number(page && page.pageindex) || 0,
    pagesize: Number(page && page.pagesize) || 0,
    list: items,
  });
}

function buildMovieHighscoreObject(row, account, flags) {
  const d = row || {};
  const acc = account || {};
  const f = flags || {};
  return typedAmfObject('MovieStarPlanet.WebService.Highscore.ValueObjects.MovieHighscoreVO', {
    Name: String(d.name || ''),
    ActorId: anchorIdFor(d.actorId),
    MovieId: Number(d.movieId) || 0,
    State: Number(d.state) || 0,
    WatchedTotalCount: Number(d.watchedTotalCount) || 0,
    WatchedActorCount: Number(d.watchedActorCount) || 0,
    RatedCount: Number(d.ratedCount) || 0,
    PublishedDate: movieDate(d.publishedDate || d.created),
    AverageRating: movieAverage(d),
    StarCoinsEarned: Number(d.starCoinsEarned) || 0,
    ActorName: String(d.actorName || acc.username || ''),
    MembershipPurchasedDate: new Date(0),
    MembershipTimeoutDate: acc.membership_timeout
      ? movieDate(acc.membership_timeout) : new Date(0),
    VipTier: Number.isFinite(Number(acc.vip_tier)) ? Number(acc.vip_tier) : -1,
    Watched: !!f.watched,
    Rated: !!f.rated,
  });
}

function buildMovieRatingObject(row) {
  const d = row || {};
  return typedAmfObject('MovieStarPlanet.Model.Movies.RateMovieList', {
    RateMovieId: Number(d.ratingId) || 0,
    MovieId: Number(d.movieId) || 0,
    ActorId: anchorIdFor(d.actorId),
    Score: Number(d.score) || 0,
    RateDate: movieDate(d.rateDate),
    ActorRateList: typedAmfObject('MovieStarPlanet.Model.Movies.ActorRateList', {
      ActorId: anchorIdFor(d.actorId),
      Name: String(d.actorName || ''),
    }),
    Comment: String(d.comment || ''),
  });
}

function buildMovieOperations() {
  const SVC = 'MovieStarPlanet.WebService.MovieService.AMFMovieService.';
  const HS = 'MovieStarPlanet.WebService.Highscore.AMFHighscoreService.';




  const viewerOf = async (args) => {
    const ticket = ticketFromArgs(args);
    if (ticket) {
      const id = await db.findActorIdByTicket(String(ticket));
      if (id) return Number(id);
    }
    return null;
  };

  return {
    [SVC + 'GetMovieByGuid']: async (args) => {
      const guid = String(tailArgs(args)[0] || '');
      const row = guid ? await db.getMovieByGuidRecord(guid) : null;

      return buildMovieObject(row || { movieId: 0, state: -1 });
    },
    [SVC + 'GetMovieById']: async (args) => {
      const movieId = Number(tailArgs(args)[0]) || 0;
      const row = await db.getMovieRecord(movieId);
      return buildMovieObject(row || { movieId, state: -1 });
    },
    [SVC + 'GetMovieListForActor']: async (args) => {
      const a = tailArgs(args);
      const actorId = resolveActorId(Number(a[0]) || 0);
      const type = Number(a[1]) || 0;
      const page = await db.listMoviesForActor({
        actorId,
        type,
        pageIndex: Number(a[2]) || 0,
        pageSize: Number(a[3]) || 4,
      });
      const viewer = await viewerOf(args);
      return buildPagedMovieObject(page, await buildMovieListItems(page, viewer || actorId));
    },
    [SVC + 'GetActorMovieCount']: async (args) => (
      db.actorMovieCount(resolveActorId(Number(tailArgs(args)[0]) || 0))
    ),
    [SVC + 'GetAutoSavedMovieId']: async (args) => {
      const ticketActor = await viewerOf(args);
      const actorId = ticketActor || resolveActorId(Number(tailArgs(args)[0]) || 0);
      return actorId ? db.autoSavedMovieId(actorId) : 0;
    },
    [SVC + 'SaveMovie']: async (args) => {
      const movie = tailArgs(args)[0] || {};
      const viewer = await viewerOf(args);
      const actorId = viewer || resolveActorId(Number(movie.ActorId) || 0);
      const doc = await db.saveMovieRecord(actorId, movie);
      if (!doc) return { movieId: -1, awardedFame: 0 };
      const movieId = Number(doc.movieId) || 0;
      db.rememberSnapshotId(actorId, ['movie', 'movieBig'], movieId);
      return { movieId, awardedFame: 0 };
    },
    [SVC + 'DeleteMovie']: async (args) => {
      const a = tailArgs(args);
      const movieId = Number(a[0]) || 0;
      const viewer = await viewerOf(args);
      const actorId = viewer || resolveActorId(Number(a[1]) || 0);
      const ok = actorId ? await db.deleteMovieRecord(actorId, movieId, false) : false;
      return ok ? 0 : -1;
    },
    [SVC + 'PublishMovie']: async (args) => {
      const movieId = Number(tailArgs(args)[0]) || 0;
      const viewer = await viewerOf(args);
      if (viewer && movieId) await db.publishMovieRecord(viewer, movieId);
      return null;
    },
    [SVC + 'MovieWatched']: async (args) => {
      const a = tailArgs(args);
      const movieId = Number(a[0]) || 0;
      const viewer = await viewerOf(args);
      const actorId = viewer || resolveActorId(Number(a[1]) || 0);
      return db.movieWatched(movieId, actorId);
    },
    [SVC + 'RateMovie']: async (args) => {
      const rateMovie = tailArgs(args)[0] || {};
      const viewer = await viewerOf(args);
      const actorId = viewer || resolveActorId(Number(rateMovie.ActorId) || 0);
      return db.rateMovieRecord(actorId, rateMovie);
    },
    [SVC + 'CommentMovie']: async (args) => {
      const rateMovie = tailArgs(args)[0] || {};
      const viewer = await viewerOf(args);
      const actorId = viewer || resolveActorId(Number(rateMovie.ActorId) || 0);
      return db.commentMovieRecord(actorId, rateMovie);
    },
    [SVC + 'GetMovieRatings']: async (args) => {
      const a = tailArgs(args);
      const page = await db.listMovieRatings(
        Number(a[0]) || 0,
        Number(a[1]) || 0,
        Number(a[2]) || 3,
      );
      return { totalRecords: page.totalRecords, items: page.items.map(buildMovieRatingObject) };
    },
    [SVC + 'SearchMovie']: async (args) => {
      const a = tailArgs(args);
      const page = await db.searchMovies(
        String(a[0] || ''),
        Number(a[1]) || 0,
        Number(a[2]) || 8,
      );
      const viewer = await viewerOf(args);
      return buildPagedMovieObject(page, await buildMovieListItems(page, viewer));
    },
    [SVC + 'SendMovieAsMail']: async () => null,
    [SVC + 'DeleteMovieComment']: async (args) => {
      const a = tailArgs(args);
      await db.deleteMovieComment(0, Number(a[0]) || 0, Number(a[1]) || 0);
      return null;
    },
    [HS + 'GetHighscoreMovie']: async (args) => {
      const a = tailArgs(args);
      const viewer = await viewerOf(args);
      const page = await db.highscoreMovies({
        actorId: viewer || resolveActorId(Number(a[0]) || 0),
        forFriends: !!a[1],
        lastWeek: !!a[2],
        orderBy: a[3],
        pageIndex: Number(a[4]) || 0,
        pageSize: Number(a[5]) || 4,
      });
      const rows = page.items || [];
      const actorIds = [...new Set(rows.map((r) => Number(r.actorId)).filter((n) => n > 0))];
      const accounts = await Promise.all(actorIds.map((id) => db.findAccountByActorId(id).catch(() => null)));
      const byId = new Map();
      accounts.forEach((acc) => { if (acc) byId.set(Number(acc.actor_id), acc); });
      const flags = await db.movieFlagsFor(viewer, rows.map((r) => Number(r.movieId)));
      const items = rows.map((r) => buildMovieHighscoreObject(
        r,
        byId.get(Number(r.actorId)),
        flags.get(Number(r.movieId)),
      ));
      return { totalRecords: page.totalRecords, items };
    },
  };
}








const SCRAPBLOG_TYPE_TEMPLATE = 0;
const SCRAPBLOG_TYPE_ARTBOOK = 1;
const SCRAPBLOG_TYPE_BIO = 5;

function buildScrapBlogActorName(actorId, name) {
  const id = anchorIdFor(actorId);
  return typedAmfObject('MovieStarPlanet.WebService.ScrapBlog.ScrapBlogActorName', {
    ActorId: id,
    Name: name || 'MovieStar',
    MembershipPurchasedDate: new Date(0),
    MembershipTimeoutDate: new Date(0),
    VipTier: 0,
    Moderator: 0,
  });
}

function buildScrapBlogListItem(doc, names) {
  const actorId = Number(doc.actorId) || 0;
  return typedAmfObject('MovieStarPlanet.WebService.ScrapBlog.ScrapBlogListItem', {
    ScrapBlogId: Number(doc.scrapBlogId) || 0,
    ActorId: anchorIdFor(actorId),
    Created: new Date(doc.created || Date.now()),
    Name: doc.name || '',
    Likes: Number(doc.likes) || 0,
    Deleted: Number(doc.deleted) || 0,
    Status: Number(doc.status) || 0,
    FameEarned: Number(doc.fameEarned) || 0,
    ScrapBlogType: Number(doc.scrapBlogType) || 0,
    TemplateType: Number(doc.templateType) || 0,
    PublishedDate: new Date(doc.publishedDate || doc.created || Date.now()),
    CommentsCount: Number(doc.commentsCount) || 0,
    ScrapBlogActorName: buildScrapBlogActorName(actorId, names && names.get(actorId)),
  });
}

function buildScrapBlogObject(doc, names, actorIdOverride) {
  const actorId = Number(doc.actorId) || 0;
  const data = db.storedBytes(doc.data);
  return typedAmfObject('MovieStarPlanet.WebService.ScrapBlog.ScrapBlog', {
    ScrapBlogId: Number(doc.scrapBlogId) || 0,
    ActorId: anchorIdFor(Number(actorIdOverride) || actorId),
    Created: new Date(doc.created || Date.now()),
    Name: doc.name || '',
    ScrapBlogData: data ? amfByteArray(data) : amfByteArray(


      Buffer.from([0x0a, 0x0b, 0x01, 0x01])
    ),
    Likes: Number(doc.likes) || 0,
    Deleted: Number(doc.deleted) || 0,
    Complexity: Number(doc.complexity) || 0,
    Status: Number(doc.status) || 0,
    FameEarned: Number(doc.fameEarned) || 0,
    ScrapBlogType: Number(doc.scrapBlogType) || 0,
    TemplateType: Number(doc.templateType) || 0,
    PublishedDate: new Date(doc.publishedDate || doc.created || Date.now()),
    CommentsCount: Number(doc.commentsCount) || 0,
    ScrapBlogActorLikes: typedAmfObject('flex.messaging.io.ArrayCollection', { source: [] }),
  });
}

async function scrapBlogActorNames(rows) {
  const ids = [...new Set(rows.map((r) => Number(r.actorId)).filter((n) => n > 0))];
  const accounts = await Promise.all(ids.map((id) => db.findAccountByActorId(id).catch(() => null)));
  const names = new Map();
  accounts.forEach((acc) => { if (acc) names.set(Number(acc.actor_id), acc.username); });


  if (!names.has(586684)) names.set(586684, 'Pixi Star');
  if (!names.has(288826)) names.set(288826, 'Zac Sky');
  return names;
}

async function scrapBlogPage(result) {
  const rows = result.items || [];
  const names = await scrapBlogActorNames(rows);
  return typedAmfObject('MovieStarPlanet.WebService.ScrapBlog.AMFScrapBlogService+PagedScrapBlogList', {
    totalRecords: result.total,
    pageindex: result.page,
    pagesize: result.size,
    list: typedAmfObject('flex.messaging.io.ArrayCollection', {
      source: rows.map((doc) => buildScrapBlogListItem(doc, names)),
    }),
  });
}



const SCRAPBLOG_BROWSER_TYPES = [SCRAPBLOG_TYPE_ARTBOOK];

function buildScrapBlogOperations() {
  const SVC = 'MovieStarPlanet.WebService.ScrapBlog.AMFScrapBlogService.';
  const CLIP_SVC = 'MovieStarPlanet.WebService.ScrapBlog.AMFClipArtService.';
  const CLIP_CATEGORIES = [
    { id: 1, name: 'Love' },
    { id: 2, name: 'Food' },
    { id: 3, name: 'Party' },
    { id: 4, name: 'Music' },
    { id: 5, name: 'Misc' },
    { id: 8, name: 'Ornaments' },
    { id: 9, name: 'Speech Bubbles' },
    { id: 10, name: 'Smileys' },
    { id: 19, name: 'Shapes' },
  ];
  function clipCategories() {
    return CLIP_CATEGORIES.map((c) => typedAmfObject('MovieStarPlanet.WebService.ScrapBlog.ClipArtCategory', {
      ClipArtCategoryId: c.id,
      Name: c.name,
      ClipArtTypeId: 1,
      ClipArtType: typedAmfObject('MovieStarPlanet.WebService.ScrapBlog.ClipArtType', {
        ClipArtTypeId: 1,
        Name: 'Stickers',
      }),
    }));
  }
  async function friendsOf(actorId) {
    return db.listFriends(resolveActorId(actorId)).catch(() => []);
  }
  async function list(opts) {
    await db.seedScrapBlogsIfEmpty();
    return scrapBlogPage(await db.queryScrapBlogs(opts));
  }
  return {
    [SVC + 'GetNewestScrapBlogs']: async (args) => {
      const a = tailArgs(args);
      return list({ types: SCRAPBLOG_BROWSER_TYPES, statuses: [1], pageIndex: a[0], pageSize: a[1] || 10 });
    },
    [SVC + 'GetHighscoreScrapBlogs']: async (args) => {
      const a = tailArgs(args);
      const actorId = resolveActorId(Number(a[0]) || 0);
      const forFriends = !!a[1];
      const lastWeek = !!a[2];
      const orderBy = a[3] || 'LIKES';
      const opts = {
        types: SCRAPBLOG_BROWSER_TYPES,
        statuses: [1],
        orderBy,
        pageIndex: a[4],
        pageSize: a[5] || 10,
      };
      if (forFriends && actorId) opts.actorIds = [actorId, ...(await friendsOf(actorId))];

      if (lastWeek) opts.since = new Date(Date.now() - 7 * 86400000);
      return list(opts);
    },
    [SVC + 'GetFriendsScrapBlogs']: async (args) => {
      const a = tailArgs(args);
      const actorId = resolveActorId(Number(a[0]) || 0);
      const friends = await friendsOf(actorId);
      return list({
        types: SCRAPBLOG_BROWSER_TYPES,
        statuses: [1],
        actorIds: friends,
        pageIndex: a[1],
        pageSize: a[2] || 10,
      });
    },
    [SVC + 'GetScrapBlogsFriendsLiked']: async (args) => {
      const a = tailArgs(args);
      const actorId = resolveActorId(Number(a[0]) || 0);
      const friends = await friendsOf(actorId);
      if (!friends.length) {
        return scrapBlogPage({ total: 0, page: Number(a[1]) || 0, size: Number(a[2]) || 10, items: [] });
      }
      await db.seedScrapBlogsIfEmpty();
      const r = await db.queryScrapBlogs({
        types: SCRAPBLOG_BROWSER_TYPES,
        statuses: [1],
        likedByAny: friends,
        pageIndex: a[1],
        pageSize: a[2] || 10,
      });
      return scrapBlogPage(r);
    },
    [SVC + 'GetScrapBlogsBySearch']: async (args) => {
      const a = tailArgs(args);
      const query = String(a[3] || '').trim();


      if (!query) {
        return scrapBlogPage({ total: 0, page: Number(a[1]) || 0, size: Number(a[2]) || 20, items: [] });
      }
      return list({
        types: SCRAPBLOG_BROWSER_TYPES,
        statuses: [1],
        search: query,
        pageIndex: a[1],
        pageSize: a[2] || 20,
      });
    },
    [SVC + 'GetScrapBlogsByUser']: async (args) => {
      const a = tailArgs(args);
      return list({
        types: SCRAPBLOG_BROWSER_TYPES,
        statuses: [1],
        actorId: resolveActorId(Number(a[0]) || 0),
        pageIndex: a[1],
        pageSize: a[2] || 10,
      });
    },
    [SVC + 'GetPrivateScrapBlogs']: async (args) => {
      const a = tailArgs(args);
      return list({
        types: SCRAPBLOG_BROWSER_TYPES,
        statuses: [0],
        actorId: resolveActorId(Number(a[0]) || 0),
        pageIndex: a[1],
        pageSize: a[2] || 10,
      });
    },
    [SVC + 'GetSubmissibleScrapBlogs']: async (args) => {
      const a = tailArgs(args);
      return list({
        types: SCRAPBLOG_BROWSER_TYPES,
        statuses: [0, 1],
        actorId: resolveActorId(Number(a[0]) || 0),
        pageIndex: a[1],
        pageSize: a[2] || 10,
      });
    },
    [SVC + 'GetScrapBlogsByType']: async (args) => {
      const a = tailArgs(args);
      return list({
        types: [Number(a[0]) || SCRAPBLOG_TYPE_ARTBOOK],
        statuses: [1],
        pageIndex: a[1],
        pageSize: a[2] || 10,
      });
    },
    [SVC + 'LoadScrapBlog']: async (args) => {
      const a = tailArgs(args);
      const doc = await db.getScrapBlog(a[0]);
      if (!doc) return null;
      const names = await scrapBlogActorNames([doc]);
      return buildScrapBlogObject(doc, names);
    },
    [SVC + 'LoadTemplateByType']: async (args) => {
      const a = tailArgs(args);
      const type = Number(a[0]) === SCRAPBLOG_TYPE_BIO ? SCRAPBLOG_TYPE_BIO : SCRAPBLOG_TYPE_ARTBOOK;
      const doc = await db.getScrapBlogTemplate(type);
      if (!doc) return null;
      const names = await scrapBlogActorNames([doc]);
      return buildScrapBlogObject(doc, names, 0);
    },
    [SVC + 'SaveScrapBlog']: async (args) => {
      const a = tailArgs(args);
      const actorId = resolveActorId(Number(a[0]) || 0);
      const item = a[1] || {};
      const r = await db.saveScrapBlog(actorId, item);
      console.log(`[ARTBOOK] save actor=${actorId} id=${r.scrapBlogId} type=${Number(item.ScrapBlogType) || 1} status=${Number(item.Status) || 0}`);
      return { artbookID: r.scrapBlogId, fameEarned: r.fameEarned };
    },
    [SVC + 'DeleteScrapBlog']: async (args) => {
      const a = tailArgs(args);
      const r = await db.deleteScrapBlog(a[1], resolveActorId(Number(a[0]) || 0));
      return r;
    },
    [SVC + 'AdminDeleteScrapBlog']: async (args) => {
      const a = tailArgs(args);
      return db.deleteScrapBlog(a[0], 0);
    },
    [SVC + 'LikeScrapBlog']: async (args) => {
      const a = tailArgs(args);
      const r = await db.likeScrapBlog(resolveActorId(Number(a[0]) || 0), a[1]);
      return { liked: !!r.liked, fameEarned: 0 };
    },
    [SVC + 'ReplicateScrapblog']: async () => true,
    [SVC + 'SetArtbookRulesAccepted']: async () => true,
    [SVC + 'setArtbookRulesAccepted']: async () => true,
    [SVC + 'GetClipArtCategories']: async () => clipCategories(),
    [SVC + 'GetClipArtNew']: async () => [],
    [CLIP_SVC + 'GetClipArtNew']: async () => [],
    [CLIP_SVC + 'GetClipArtCategories']: async () => clipCategories(),



    'MovieStarPlanet.WebService.Content.AmfContentService.GetLastEditedDate': async () => {
      return typedAmfObject('MovieStarPlanet.WebService.Content.LastEditedReturnType', {
        Clothes: [],
        Animations: [],
        Backgrounds: [],
        Photos: [],
      });
    },
  };
}


Object.assign(
  OPERATIONS,
  PET_OPERATIONS,
  ANIMATION_OPERATIONS,
  ANIMATION_SHOP_OPERATIONS,
  BACKGROUND_MUSIC_OPERATIONS,

  buildVipPaymentOperations(),
  buildClubOperations(),
  buildCompetitionOperations(),
  buildDailyCompetitionOperations(),
  buildDesignOperations(),

  buildMovieOperations(),

  buildScrapBlogOperations(),
);


OPERATIONS['MovieStarPlanet.WebService.Spending.AMFSpendingService.GetSpecialsGreetingItems']
  = OPERATIONS['MovieStarPlanet.WebService.Spending.AMFSpendingService.GetSpecialsGreetingItem'];

const PET_STUB_REPLACED = true;

router.post('/Gateway.aspx', async (req, res) => {
  const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);

  let packet;
  try {
    packet = parseAmfPacket(buffer);
  } catch (err) {








    console.error(`[GATEWAY] failed to parse AMF packet envelope for method=${req.query.method || '?'} - falling back to empty args:`, err.message || err);
    packet = { messages: [{ targetUri: req.query.method || '', responseUri: '/1', args: [] }] };
  }


  const responseBuffers = [];
  for (const msg of packet.messages) {
    const method = msg.targetUri || req.query.method || '';
    const ticket = ticketFromArgs(msg.args);

    fs.appendFile(
      LOG_FILE,
      JSON.stringify({
        time: new Date().toISOString(),
        method,
        responseUri: msg.responseUri,
        ticket,
        args: msg.args,
      }) + '\n',
      () => {}
    );
    console.log(`[GATEWAY] ${method} ticket=${ticket ? ticket.slice(0, 8) + '…' : 'none'}`);

    const handler = OPERATIONS[method];
    if (!handler) {
      console.log(`[GATEWAY] no handler for ${method} - answering null`);
    }

    let resultValue = null;
    let isFault = false;






    const opStart = Date.now();
    let opFault = '';
    try {
      resultValue = handler ? await handler(msg.args, req) : null;
    } catch (err) {





      if (err && err.silent) {
        resultValue = { description: '', code: '' };
        isFault = true;
      } else {
        console.error(`[GATEWAY] handler for ${method} threw:`, err);
        opFault = String((err && err.message) || err).slice(0, 200);
        resultValue = { description: 'Internal error', code: 'ServerError' };
        isFault = true;
      }
    }

    responseBuffers.push(await buildAmfPacket(msg.responseUri, resultValue, isFault));
    try {
      fs.appendFileSync(
        path.join(__dirname, '..', 'logs', 'gateway-timing.log'),
        JSON.stringify({
          time: new Date().toISOString(),
          method,
          ms: Date.now() - opStart,
          fault: isFault,
          faultMsg: opFault,
          bytes: Buffer.isBuffer(responseBuffers[responseBuffers.length - 1])
            ? responseBuffers[responseBuffers.length - 1].length
            : -1,
        }) + '\n'
      );
    } catch {}
  }





  const finalBuffer = responseBuffers[0] || Buffer.alloc(0);
  res.type('application/x-amf').send(finalBuffer);
});










const CATALOG_KINDS = { CLOTHES_CATALOG: 'cloth', EYE_CATALOG: 'eye', NOSE_CATALOG: 'nose', MOUTH_CATALOG: 'mouth' };
const FACE_ID_FIELD = { eye: 'EyeId', nose: 'NoseId', mouth: 'MouthId', eyeshadow: 'EyeShadowId' };
const FACE_ALIAS = { eye: 'Eye', nose: 'Nose', mouth: 'Mouth', eyeshadow: 'EyeShadow' };




function catalogRowsFromMemory() {
  const rows = [];
  for (const c of Object.values(CLOTHES_CATALOG)) {
    rows.push({
      kind: 'cloth',
      id: Number(c.ClothesId),
      name: String(c.Name || ''),
      swf: String(c.SWF || ''),
      filename: String(c.Filename || ''),
      categoryId: Number(c.ClothesCategoryId) || 0,
      price: Number(c.Price) || 0,
      diamondsPrice: Number(c.DiamondsPrice) || 0,
      vip: Number(c.Vip) || 0,
      shopId: Number(c.ShopId) || 0,
      hidden: Number(c.ShopId) === SHOP_HIDDEN_ID,
      regNewUser: Number(c.RegNewUser) || REGNEWUSER.UNISEX,
    });
  }
  for (const kind of ['eye', 'nose', 'mouth']) {
    const src = kind === 'eye' ? EYE_CATALOG : kind === 'nose' ? NOSE_CATALOG : MOUTH_CATALOG;
    const field = FACE_ID_FIELD[kind];
    for (const f of Object.values(src)) {
      rows.push({
        kind,
        id: Number(f[field]),
        name: String(f.Name || ''),
        swf: String(f.SWF || ''),
        price: Number(f.Price) || 0,
        diamondsPrice: Number(f.DiamondsPrice) || 0,
        skinId: Number(f.SkinId) || 0,
        regNewUser: Number(f.RegNewUser) || REGNEWUSER.UNISEX,
        dragonBone: !!f.DragonBone,
      });
    }
  }
  return rows;
}

    function buildClothFromRow(r) {
    const built = cloth(r.id, r.name, r.swf, r.categoryId, r.filename, r.shopId, r.regNewUser);

    if (r.showInRegister !== undefined) built.showInRegister = !!r.showInRegister;


    built.Vip = Number(r.vip) || 0;



    built.Price = Number(r.price) || 0;
    built.DiamondsPrice = Number(r.diamondsPrice) || 0;
    CLOTH_ADDED_AT.set(Number(r.id), addedAtKey(r.updatedAt));
    return built;
    }
function buildFacePartFromRow(r) {
  const kind = r.kind;
  return facePart(FACE_ALIAS[kind], FACE_ID_FIELD[kind], r.id, r.name, r.swf,
    r.regNewUser || REGNEWUSER.UNISEX, !!r.dragonBone, r.skinId || 0,
    r.defaultColors, kind);
}


function applyCatalogRows(rows) {
  const byKind = { cloth: [], eye: [], nose: [], mouth: [] };
  for (const r of rows) if (byKind[r.kind]) byKind[r.kind].push(r);
  for (const [objName, kind] of Object.entries(CATALOG_KINDS)) {

    const target = { CLOTHES_CATALOG, EYE_CATALOG, NOSE_CATALOG, MOUTH_CATALOG }[objName];
    if (!target) continue;
    for (const key of Object.keys(target)) delete target[key];
    for (const r of byKind[kind]) {
      const built = kind === 'cloth' ? buildClothFromRow(r) : buildFacePartFromRow(r);
      const key = kind === 'cloth' ? built.ClothesId : built[FACE_ID_FIELD[kind]];
      if (Number.isFinite(Number(key))) target[Number(key)] = built;
    }
  }
  return byKind;
}

let catalogReady = false;




let catalogHydratedFromStore = false;
const catalogReadyPromise = (async () => {
  try {
    // If the catalog collection is empty, seed from seed/msp2016/content.json (full catalog)
    // instead of the small built-in memory catalog.
    const seedCount = await db.countCatalogItems();
    if (seedCount === 0) {
      try {
        const fs = require('fs');
        const path = require('path');
        const seedPath = path.join(__dirname, '..', '..', '..', '..', 'seed', 'msp2016', 'content.json');
        if (fs.existsSync(seedPath)) {
          const EJSON = require('bson').EJSON;
          const seed = EJSON.parse(fs.readFileSync(seedPath, 'utf8'));
          const items = Array.isArray(seed.catalog_items) ? seed.catalog_items : [];
          if (items.length > 0) {
            await db.seedCatalogItemsIfEmpty(items);
            console.log(`[CATALOG] seeded ${items.length} item(s) from content.json into Mongo`);
          }
        } else {
          // Fallback to built-in memory catalog
          const seeded = await db.seedCatalogItemsIfEmpty(catalogRowsFromMemory());
          if (seeded) console.log(`[CATALOG] seeded ${seeded} item(s) into Mongo (built-in)`);
        }
      } catch (seedErr) {
        console.error(`[CATALOG] seed from content.json failed: ${seedErr.message}`);
        const seeded = await db.seedCatalogItemsIfEmpty(catalogRowsFromMemory());
        if (seeded) console.log(`[CATALOG] seeded ${seeded} item(s) into Mongo (built-in fallback)`);
      }
    }
    const rows = await db.listCatalogItems();
    const counts = applyCatalogRows(rows);
    catalogReady = true;
    catalogHydratedFromStore = true;
    console.log(`[CATALOG] hydrated: cloth=${counts.cloth.length} eye=${counts.eye.length} ` +
      `nose=${counts.nose.length} mouth=${counts.mouth.length}`);
  } catch (e) {

    console.error(`[CATALOG] hydration failed: ${e.message}`);
    // Fallback: load catalog directly from content.json without MongoDB
    try {
      const fs = require('fs');
      const path = require('path');
      const seedPath = path.join(__dirname, '..', '..', '..', '..', 'seed', 'msp2016', 'content.json');
      if (fs.existsSync(seedPath)) {
        const EJSON = require('bson').EJSON;
        const seed = EJSON.parse(fs.readFileSync(seedPath, 'utf8'));
        const items = Array.isArray(seed.catalog_items) ? seed.catalog_items : [];
        if (items.length > 0) {
          const rows = items.map((d) => ({ ...d }));
          const counts = applyCatalogRows(rows);
          catalogReady = true;
          catalogHydratedFromStore = false;
          console.log(`[CATALOG] loaded from content.json (no DB): cloth=${counts.cloth.length} eye=${counts.eye.length} nose=${counts.nose.length} mouth=${counts.mouth.length}`);
          return;
        }
      }
    } catch (fallbackErr) {
      console.error(`[CATALOG] fallback from content.json failed: ${fallbackErr.message}`);
    }
    catalogReady = true;
  }
})();


async function refreshCatalogs() {
  if (!catalogReady) await catalogReadyPromise;
  try {
    const rows = await db.listCatalogItems();
    applyCatalogRows(rows);
    return true;
  } catch (e) {
    console.error(`[CATALOG] refresh failed: ${e.message}`);
    return false;
  }
}


async function ensureCatalogReady() {
  if (!catalogReady) await catalogReadyPromise;
  return catalogReady;
}

}
// Health check endpoint for Render / monitoring
router.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    message: 'MSP 2016 API is running',
    timestamp: new Date().toISOString(),
    version: '1.0.0'
  });
});

module.exports = router;
module.exports = router;



router.clothesCatalogSummary = () => Object.values(CLOTHES_CATALOG).map((c) => ({
  id: Number(c.ClothesId),
  name: String(c.Name),
  categoryId: Number(c.ClothesCategoryId),
  categoryName: (CLOTHES_CATEGORY_META[c.ClothesCategoryId] || {}).Name || '',
  price: Number(c.Price) || 0,
  hidden: Number(c.ShopId) === SHOP_HIDDEN_ID,
}));

router.catalogRows = () => db.listCatalogItems();
router.refreshCatalogs = refreshCatalogs;
router.ensureCatalogReady = ensureCatalogReady;
router.catalogIsHydrated = () => catalogHydratedFromStore;


router.clothesCategoryMeta = clothesCategoryMeta;
router.categoriesSharingSlot = categoriesSharingSlot;
router.clothesCategoryTable = () => Object.entries(CLOTHES_CATEGORY_META)
  .map(([id, m]) => ({ id: Number(id), name: m.Name, slotTypeId: m.SlotTypeId, slotName: m.SlotTypeName }));

