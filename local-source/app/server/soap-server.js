

const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const LOCALE_RESOURCES = require('./locale-resources');
const db = require('./database');
const config = require('./config');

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
const LOG_FILE = path.join(__dirname, '..', 'logs', 'soap-unhandled.log');


const SOAP_PATHS = [
  '/msp/WebService/Service.asmx',
  '/msp/WebService/User/UserService.asmx',
  '/msp/WebService/ThemeManager/ThemeManagerService.asmx',
  '/msp/WebService/ParentalConsent/ParentalConsentWebService.asmx',
  '/msp/WebService/Profile/ProfileService.asmx',
];


const SOAP_DEV_PATH_RE = /^\/{1,2}(msp\/)?WebService\/.*\.asmx$/i;


router.use(SOAP_PATHS, express.text({ type: '*/*', limit: '5mb' }));
router.use(SOAP_DEV_PATH_RE, express.text({ type: '*/*', limit: '5mb' }));




function extractTag(xml, tag) {
  const re = new RegExp(`<(?:\\w+:)?${tag}[^>]*>([\\s\\S]*?)<\\/(?:\\w+:)?${tag}>`, 'i');
  const m = xml.match(re);
  return m ? m[1].trim() : null;
}


function extractStringArray(xml, containerTag) {
  const containerRe = new RegExp(`<(?:\\w+:)?${containerTag}[^>]*>([\\s\\S]*?)<\\/(?:\\w+:)?${containerTag}>`, 'i');
  const containerMatch = xml.match(containerRe);
  if (!containerMatch) return [];
  const strRe = /<(?:\w+:)?string[^>]*>([\s\S]*?)<\/(?:\w+:)?string>/gi;
  const out = [];
  let m;
  while ((m = strRe.exec(containerMatch[1])) !== null) out.push(m[1].trim());
  return out;
}




function soapDateTime(d = new Date()) {
  return d.toISOString().replace(/\.\d+Z$/, 'Z');
}


function wrapEnvelope(req, res, innerXml) {
  const isSoap12 = (req.headers['content-type'] || '').includes('application/soap+xml');
  const ns = isSoap12
    ? 'http://www.w3.org/2003/05/soap-envelope'
    : 'http://schemas.xmlsoap.org/soap/envelope/';
  const body =
    `<?xml version="1.0" encoding="utf-8"?>\n` +
    `<soap:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap="${ns}">\n` +
    `  <soap:Body>\n${innerXml}\n  </soap:Body>\n` +
    `</soap:Envelope>`;
  res.type(isSoap12 ? 'application/soap+xml' : 'text/xml').send(body);
}

function soapFault(req, res, message) {
  wrapEnvelope(
    req,
    res,
    `    <soap:Fault>\n      <faultcode>soap:Server</faultcode>\n      <faultstring>${message}</faultstring>\n    </soap:Fault>`
  );
}




function buildActorDetailsXml(opts) {
  const now = soapDateTime();
  const isMale = String(opts.gender || '').toLowerCase() === 'male'
    || String(opts.skinSwf || '').toLowerCase().startsWith('male');
  const storedSkin = String(opts.skinSwf || '').trim().toLowerCase();
  const skinSwf = storedSkin === 'maleskin'
    ? 'maleskin'
    : storedSkin === 'femaleskin'
      ? 'femaleskin'
      : (storedSkin || (isMale ? 'maleskin' : 'femaleskin'));
  const skinColor = String(opts.skinColor || '').trim() || '0xFEC289';
  const noseId = Number(opts.noseId) || 1;
  const eyeId = Number(opts.eyeId) || 1;
  const mouthId = Number(opts.mouthId) || 1;
  const eyeColors = String(opts.eyeColors || '0x0000ff');
  const mouthColors = String(opts.mouthColors || '0xff0000');
  return `        <actor>
          <ActorId>${opts.actorId}</ActorId>
          <Name>${opts.username}</Name>
          <Level>${opts.level}</Level>
          <SkinSWF>${skinSwf}</SkinSWF>
          <SkinColor>${skinColor}</SkinColor>
          <NoseId>${noseId}</NoseId>
          <EyeId>${eyeId}</EyeId>
          <MouthId>${mouthId}</MouthId>
          <Money>${opts.money}</Money>
          <EyeColors>${eyeColors}</EyeColors>
          <MouthColors>${mouthColors}</MouthColors>
          <Fame>${opts.fame}</Fame>
          <Fortune>0</Fortune>
          <FriendCount>0</FriendCount>
          <ProfileText></ProfileText>
          <Created>${now}</Created>
          <LastLogin>${now}</LastLogin>
          <Moderator>${Number(opts.moderator) || 0}</Moderator>
          <ProfileDisplays>0</ProfileDisplays>
          <IsExtra>${Number(opts.lockedIsExtra) || 0}</IsExtra>
          <HasUnreadMessages>0</HasUnreadMessages>
          <InvitedByActorId>0</InvitedByActorId>
          <PollTaken>0</PollTaken>
          <ValueOfGiftsReceived>0</ValueOfGiftsReceived>
          <ValueOfGiftsGiven>0</ValueOfGiftsGiven>
          <NumberOfGiftsGiven>0</NumberOfGiftsGiven>
          <NumberOfGiftsReceived>0</NumberOfGiftsReceived>
          <NumberOfAutographsReceived>0</NumberOfAutographsReceived>
          <NumberOfAutographsGiven>0</NumberOfAutographsGiven>
          <TimeOfLastAutographGiven>${now}</TimeOfLastAutographGiven>
          <FacebookId></FacebookId>
          <BoyfriendId xsi:nil="true"/>
          <BoyfriendStatus xsi:nil="true"/>
          <MembershipPurchasedDate>${now}</MembershipPurchasedDate>
          <MembershipTimeoutDate>${opts.membershipTimeout || now}</MembershipTimeoutDate>
          <MembershipGiftRecievedDate>${now}</MembershipGiftRecievedDate>
          <BehaviourStatus>${Number(opts.behaviourStatus) || 0}</BehaviourStatus>
          <LockedUntil>${opts.lockedUntil || now}</LockedUntil>
          <LockedText>${xmlEscape(opts.lockedText || '')}</LockedText>
          <BadWordCount>${Number(opts.badWordCount) || 0}</BadWordCount>
          <PurchaseTimeoutDate>${now}</PurchaseTimeoutDate>
          <EmailValidated>1</EmailValidated>
          <RetentionStatus>0</RetentionStatus>
          <GiftStatus>0</GiftStatus>
          <MarketingNextStepLogins>0</MarketingNextStepLogins>
          <MarketingStep>0</MarketingStep>
          <TotalVipDays>${Number(opts.totalVipDays) || 0}</TotalVipDays>
          <RecyclePoints>0</RecyclePoints>
          <EmailSettings>0</EmailSettings>
          <TimeOfLastAutographGivenStr></TimeOfLastAutographGivenStr>
          <BestFriendId xsi:nil="true"/>
          <BestFriendStatus xsi:nil="true"/>
          <FriendCountVIP>0</FriendCountVIP>
          <ForceNameChange>${Number(opts.forceNameChange) || 0}</ForceNameChange>
          <CreationRewardStep xsi:nil="true"/>
          <CreationRewardLastAwardDate xsi:nil="true"/>
          <NameBeforeDeleted>${xmlEscape(opts.nameBeforeDeleted || '')}</NameBeforeDeleted>
          <LastTransactionId xsi:nil="true"/>
          <AllowCommunication>1</AllowCommunication>
          <Diamonds>${opts.diamonds}</Diamonds>
          <PopUpStyleId xsi:nil="true"/>
          <BoyFriend xsi:nil="true"/>
          <ActorPersonalInfo xsi:nil="true"/>
          <ActorRelationships></ActorRelationships>
        </actor>`;
}


function handleLogin(bodyXml) {
  const username = extractTag(bodyXml, 'username') || 'guest';
  const actorId = 100000 + (crypto.randomBytes(2).readUInt16BE(0) % 90000);
  const ticket = crypto.randomBytes(16).toString('hex');
  const now = soapDateTime();


  return `    <LoginResponse xmlns="http://moviestarplanet.com/">
      <LoginResult>
        <status>Success</status>
${buildActorDetailsXml({
          actorId, username, level: 1, skinSwf: '', skinColor: '',
          noseId: 0, eyeId: 0, mouthId: 0, money: 500, eyeColors: '', mouthColors: '',
          fame: 0, diamonds: 0, moderator: 0,
        })}
        <statusDetails></statusDetails>
        <actorLocale>
          <string>en</string>
        </actorLocale>
        <lbs></lbs>
        <userType>Normal</userType>
        <adCountryMap></adCountryMap>
        <postLoginSeq>
          <ShowCampaign>false</ShowCampaign>
          <ShowVipRebuy>false</ShowVipRebuy>
        </postLoginSeq>
        <previousLastLogin>${now}</previousLastLogin>
        <version>versionError-local-private-server</version>
        <userIp>0</userIp>
        <ticket>${ticket}</ticket>
      </LoginResult>
    </LoginResponse>`;
}





function login2Failure(status, statusDetails) {
  return `    <Login2Response xmlns="http://moviestarplanet.com/">
      <Login2Result>
        <loginStatus>
          <status>${status}</status>
${buildActorDetailsXml({
            actorId: 0, username: '', level: 1, skinSwf: '', skinColor: '',
            noseId: 0, eyeId: 0, mouthId: 0, money: 0, eyeColors: '', mouthColors: '',
            fame: 0, diamonds: 0, moderator: 0,
          })}
          <statusDetails>${xmlEscape(statusDetails || '')}</statusDetails>
          <actorLocale>
            <string>en</string>
          </actorLocale>
          <lbs></lbs>
          <userType>Normal</userType>
          <adCountryMap></adCountryMap>
          <postLoginSeq></postLoginSeq>
          <previousLastLogin>${soapDateTime()}</previousLastLogin>
          <version>versionError-local-private-server</version>
          <userIp>0</userIp>
          <ticket></ticket>
        </loginStatus>
        <hDetails></hDetails>
        <hash></hash>
      </Login2Result>
    </Login2Response>`;
}




function moderationFields(account) {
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



async function handleLogin2(bodyXml) {
  const username = extractTag(bodyXml, 'username') || '';
  const password = extractTag(bodyXml, 'password') || '';
  const now = soapDateTime();
    const account = await db.findAccountByUsername(username);
    const valid = account && db.verifyPassword(password, account.password_salt, account.password_hash);

    if (!valid) {
      return login2Failure('InvalidCredentials', '');
    }




  const gate = db.loginModerationStatus(account);
  if (gate) {
    console.log(`[AUTH] SOAP login ${gate.status} for ${account.username}`);
    return login2Failure(gate.status, gate.statusDetails);
  }

  await db.touchLastLogin(account.actor_id);
  const ticket = await db.createTicket(account.actor_id);
  const status = 'Success';

  const fame = await db.addFame(account.actor_id, 10);
  const leveled = Math.max(Number(account.level) || 0, db.levelForFame(fame));
  if (leveled !== (Number(account.level) || 0)) {
    await db.setLevel(account.actor_id, leveled);
  }
  console.log(`[ECONOMY] login actor=${account.actor_id} fame+10=${fame} level=${leveled} sc=${account.money} diamonds=${account.diamonds}`);
  account.fame = fame;
  account.level = leveled;
  const moderator = Number(account.moderator) || 0;
  const hDetails = crypto.createHash('md5').update(`wiurh2i${account.actor_id}`, 'utf8').digest('hex');
  const hash = crypto
    .createHash('md5')
    .update(`idu!2*;d${status}${account.actor_id}${moderator}${account.money}${account.diamonds}${account.fame}${account.level}`, 'utf8')
    .digest('hex');

  return `    <Login2Response xmlns="http://moviestarplanet.com/">
      <Login2Result>
        <loginStatus>
          <status>${status}</status>
${buildActorDetailsXml({
            actorId: account.actor_id, username: account.username, level: account.level,
            skinSwf: account.skin_swf, skinColor: account.skin_color,
            noseId: account.nose_id, eyeId: account.eye_id, mouthId: account.mouth_id,
            money: account.money, eyeColors: account.eye_colors, mouthColors: account.mouth_colors,
            fame: account.fame, diamonds: account.diamonds, moderator: account.moderator,
            vipTier: account.vip_tier ?? -1, totalVipDays: account.total_vip_days || 0,
            membershipTimeout: account.membership_timeout || '',
            ...moderationFields(account),
          })}
          <statusDetails>eui3hfiu3oa</statusDetails>
          <actorLocale>
            <string>en</string>
          </actorLocale>
          <lbs></lbs>
          <userType>Normal</userType>
          <adCountryMap></adCountryMap>
          <postLoginSeq>
            <ShowCampaign>false</ShowCampaign>
            <ShowVipRebuy>false</ShowVipRebuy>
            <ShowFameLevelConvert>false</ShowFameLevelConvert>
            <DailyBonusType>0</DailyBonusType>
            <AnchorFriendshipAccepted>${account.anchor_accepted ? 'true' : 'false'}</AnchorFriendshipAccepted>
            <AnchorGiftsGiven>${Number(account.anchor_gifts) || 0}</AnchorGiftsGiven>
          </postLoginSeq>
          <previousLastLogin>${account.last_login || now}</previousLastLogin>
        <version>versionError-local-private-server</version>
          <userIp>0</userIp>
          <ticket>${ticket}</ticket>
          <piggyBank>
            <StarCoins>${Number(account.money) || 0}</StarCoins>
            <Fame>${Number(account.fame) || 0}</Fame>
            <Diamonds>${Number(account.diamonds) || 0}</Diamonds>
            <PiggyBankState>0</PiggyBankState>
          </piggyBank>
        </loginStatus>
        <hDetails>${hDetails}</hDetails>
        <hash>${hash}</hash>
      </Login2Result>
    </Login2Response>`;
}



function handleActiveLocales() {
  return `    <ActiveLocalesResponse xmlns="http://moviestarplanet.com/">
      <ActiveLocalesResult>
        <string>en</string>
        <string>us</string>
      </ActiveLocalesResult>
    </ActiveLocalesResponse>`;
}







function knownAppSettings(origin, socketHost) {
  socketHost = socketHost || config.socketHostFor();
  return {
    LOCAL_CDN_URL: `${origin}/assets/`,
    GLOBAL_CDN_URL: `${origin}/assets/`,
    WEBSERVER_URL: `${origin}/`,
    DEFAULT_WEBSERVER_URL: `${origin}/`,


    CommFMSServer: socketHost,
    CUSTOM_BRANCH_URL_POST_FIX: '',
    domain_default: 'localhost',

    SnapshotServerUrl: `${origin}/`,

    MaxConcurrentLoads: '10',
    MaxConcurrentAmfCalls: '4',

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
    ImageUpload: 'true',
    ImageUploadLevelRequired: '0',
    ImageUploadAgeRestriction: '0',
    PerformanceTracker: '',






    PurchaseFlow: '1',
    ServerType: '',
    ShowCEOPLogo: '',
    ShowSIDLogo: '',
    SnapshotServiceHostName: '',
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
  };
}


function forceIncludedAppSettings() {
  return [
    'CommFMSServer',
    'chatFMSServer',
    'chatGameFMSServer',
    'testFMSServer',
    'SnapshotServerUrl',
    'MaxConcurrentLoads',
    'MaxConcurrentAmfCalls',
    'AmazonMobileUrl',
    'BlobServiceHostName',
    'ChristmasStartDate',
    'EcosystemUrl',
    'EcoSystemUrl',
    'FMSRewarding',
    'MalesMustWearTops',
    'NewsCreatorVersion',
    'NewsSlideVisibleTime',
    'NewsSlideTransitionTime',
    'ImageUpload',
    'ImageUploadLevelRequired',
    'ImageUploadAgeRestriction',
    'PerformanceTracker',
    'PurchaseFlow',
    'ServerType',
    'ShowCEOPLogo',
    'ShowSIDLogo',
    'SnapshotServiceHostName',
    'SwrveEnabled',
    'UseRemoting',
    'UseUserBehaviorService',
    'UseUserNameFiltering',
    'UserBehaviorServiceHostName',
    'arcadegamesurl',
    'showwebshoplink',
    'usedongle',
    'worldpetmagazine',
    'AdminModule',
    'ArtBookModule',
    'ClubsModule',
    'DesignerModule',
    'DressingModule',
    'ForumModule',
    'FriendModule',
    'EmbeddedGamesModule',
    'MessagingModule',
    'ProfileModule',
    'MovieModule',
    'NewsModule',
    'NotificationCenterModule',
    'PaymentModule',
    'PaymentModuleExternal',
    'PetModule',
    'PictureUploadModule',
    'ScrapBlogModuleFlash',
    'ScrapBlogModule',
    'ShoppingModule',
    'ShoppingModule(e)',
    'VideoModule',
  ];
}



function xmlEscape(s) {
  return String(s === undefined || s === null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}



const ANCHOR_IDS = { 3: 586684, 4: 288826 };
function resolveAnchorId(id) {
  const n = Number(id);
  return Object.prototype.hasOwnProperty.call(ANCHOR_IDS, n) ? ANCHOR_IDS[n] : n;
}

const ANCHOR_ID_BY_ACCOUNT = { 586684: 3, 288826: 4 };
function anchorIdFor(id) {
  const n = Number(id);
  return Object.prototype.hasOwnProperty.call(ANCHOR_ID_BY_ACCOUNT, n) ? ANCHOR_ID_BY_ACCOUNT[n] : n;
}

async function handleLoadProfileSummary(bodyXml) {

  const requestedId = Number(extractTag(bodyXml, 'actorId')) || 0;
  const actorId = resolveAnchorId(requestedId);
  const loggedInId = Number(extractTag(bodyXml, 'loggedInActorId')) || 0;

  let profileViews = 0, joinedAt = null;
  try {
    const target = await db.findAccountByActorId(actorId);
    if (target) {
      joinedAt = target.created_at || null;
      profileViews = Number(target.profile_views) || 0;
      if (loggedInId && loggedInId !== actorId) {
        profileViews += 1;
        await db.updateAccountFields(actorId, { profileViews }).catch(() => {});
      }
    }
  } catch {}
  let rows = [];
  try {
    rows = await db.getRelationships(actorId);
  } catch (e) {
    rows = [];
  }
  const cache = new Map();
  const load = async (id) => {
    const key = Number(id) || 0;
    if (!cache.has(key)) cache.set(key, await db.findAccountByActorId(key));
    return cache.get(key);
  };

  const items = [];
  for (const r of rows) {
    if (Number(r.status) !== 2) continue;
    const type = Number(r.type) === 0 ? 0 : 1;
    const partner = await load(r.friendId);
    if (!partner) continue;
    items.push({ type, partner });
  }
  const bestFriends = items.filter((i) => i.type === 1);
  const boyfriends = items.filter((i) => i.type === 0);

  const friendXml = (i, orderBy) => `        <MySpecialFriend>
          <ActorId>${anchorIdFor(Number(i.partner.actor_id))}</ActorId>
          <RelationshipTypeId>${i.type}</RelationshipTypeId>
          <OrderBy>${orderBy}</OrderBy>
          <Status>2</Status>
          <Name>${xmlEscape(String(i.partner.username || ''))}</Name>
          <SkinSWF>${xmlEscape(String(i.partner.skin_swf || (String(i.partner.gender) === 'male' ? 'maleskin' : 'femaleskin')))}</SkinSWF>
        </MySpecialFriend>`;





  const specialFriendsXml = `<SpecialFriends>\n${
    bestFriends.length
      ? bestFriends.map((i, n) => friendXml(i, n)).join('\n')
      : `        <MySpecialFriend>
          <ActorId>0</ActorId>
          <RelationshipTypeId>-1</RelationshipTypeId>
          <OrderBy>-1</OrderBy>
          <Status>-1</Status>
          <Name></Name>
          <SkinSWF></SkinSWF>
        </MySpecialFriend>`
  }\n      </SpecialFriends>`;
  const boyFriendXml = boyfriends.length
    ? `<_BoyFriend>
        <ActorId>${Number(boyfriends[0].partner.actor_id)}</ActorId>
        <Name>${xmlEscape(String(boyfriends[0].partner.username || ''))}</Name>
        <SkinSWF>${xmlEscape(String(boyfriends[0].partner.skin_swf || 'femaleskin'))}</SkinSWF>
        <RelationshipTypeId>0</RelationshipTypeId>
        <Status>2</Status>
      </_BoyFriend>`
    : '<_BoyFriend/>';

  console.log(`[SOAP] LoadProfileSummary actor=${actorId} bestFriends=${bestFriends.length}`);
  return `    <LoadProfileSummaryResponse xmlns="http://moviestarplanet.com/">
      <LoadProfileSummaryResult>
      ${specialFriendsXml}
      ${boyFriendXml}
        <FavoriteEntities>
          <FavoriteEntity>
            <EntityType>9</EntityType>
            <EntityId>0</EntityId>
            <ActorId>0</ActorId>
          </FavoriteEntity>
        </FavoriteEntities>
        <Created>${soapDateTime(joinedAt ? new Date(joinedAt) : new Date())}</Created>
        <ProfileDisplays>${profileViews}</ProfileDisplays>
        <bioId>0</bioId>
      </LoadProfileSummaryResult>
    </LoadProfileSummaryResponse>`;
}

async function handleBlockedAndBlockingActors(bodyXml, req) {
  const actorId = parseInt(extractTag(bodyXml, 'actorId'), 10) || 0;


  const { blockedXml, blockingXml } = await actorNameLists(actorId);
  console.log(`[SOAP] BlockedAndBlockingActors actor=${actorId}`);
  return `    <BlockedAndBlockingActorsResponse xmlns="http://moviestarplanet.com/">
      <BlockedAndBlockingActorsResult>
        ${blockingXml}
        ${blockedXml}
      </BlockedAndBlockingActorsResult>
    </BlockedAndBlockingActorsResponse>`;
}





async function actorNameLists(actorId) {
  const names = async (ids) => {
    if (!ids.length) return '';
    const rows = await Promise.all(ids.map((id) => db.findAccountByActorId(Number(id))));
    return rows.map((a, i) => (a
      ? `<ActorName><ActorId>${Number(ids[i])}</ActorId><Name>${xmlEscape(String(a.username || ''))}</Name></ActorName>`
      : `<ActorName><ActorId>${Number(ids[i])}</ActorId><Name/></ActorName>`)).join('');
  };
  const blocked = await db.listBlockedBy(actorId);
  const blocking = await db.listBlockingOf(actorId);
  const wrap = (tag, inner) => (inner ? `<${tag}>${inner}</${tag}>` : `<${tag}/>`);
  return {
    blockedXml: wrap('BlockedActors', await names(blocked)),
    blockingXml: wrap('BlockingActors', await names(blocking)),
  };
}





async function handleBlockActor(bodyXml) {
  const blocker = parseInt(extractTag(bodyXml, 'blockerActorId'), 10) || 0;
  const blocked = parseInt(extractTag(bodyXml, 'blockedActorId'), 10) || 0;
  const ok = await db.blockActor(blocker, blocked);
  console.log(`[SOAP] BlockActor ${blocker} -> ${blocked}: ${ok ? 'blocked' : 'refused'}`);
  return intResult('BlockActor', ok ? 0 : 1);
}

async function handleUnblockActor(bodyXml) {
  const blocker = parseInt(extractTag(bodyXml, 'blockerActorId'), 10) || 0;
  const blocked = parseInt(extractTag(bodyXml, 'blockedActorId'), 10) || 0;
  const gone = await db.unblockActor(blocker, blocked);
  console.log(`[SOAP] UnblockActor ${blocker} -> ${blocked}: removed ${gone}`);
  return intResult('UnblockActor', gone ? 0 : 1);
}

async function handleBlockedActors(bodyXml) {
  const blocker = parseInt(extractTag(bodyXml, 'blockerActorId'), 10) || 0;
  const ids = await db.listBlockedBy(blocker);
  let inner = '';
  if (ids.length) {
    const rows = await Promise.all(ids.map((id) => db.findAccountByActorId(Number(id))));
    inner = rows.map((a, i) => (a
      ? `<ActorName><ActorId>${Number(ids[i])}</ActorId><Name>${xmlEscape(String(a.username || ''))}</Name></ActorName>`
      : `<ActorName><ActorId>${Number(ids[i])}</ActorId><Name/></ActorName>`)).join('');
  }
  console.log(`[SOAP] BlockedActors actor=${blocker} -> ${ids.length}`);
  return `    <BlockedActorsResponse xmlns="http://moviestarplanet.com/">
      <BlockedActorsResult>${inner}</BlockedActorsResult>
    </BlockedActorsResponse>`;
}





async function handleReportActor(bodyXml) {
  const report = {
    complainerActorId: parseInt(extractTag(bodyXml, 'ComplainerActorId'), 10) || 0,
    reportedActorId: parseInt(extractTag(bodyXml, 'ReportedActorId'), 10) || 0,
    entityType: parseInt(extractTag(bodyXml, 'EntityType'), 10) || 0,
    entityId: parseInt(extractTag(bodyXml, 'EntityId'), 10) || 0,
    categoryId: parseInt(extractTag(bodyXml, 'CategoryId'), 10) || 0,
    comment: extractTag(bodyXml, 'Comment') || '',
  };
  const stored = await db.addReport(report);
  console.log(`[SOAP] ReportActor complainer=${report.complainerActorId} reported=${report.reportedActorId} `
    + `type=${report.entityType} entity=${report.entityId} category=${report.categoryId} `
    + `-> ${stored ? `report ${stored.reportId}` : 'refused'}`);
  return '    <ReportActorResponse xmlns="http://moviestarplanet.com/" />';
}






async function handleLockOutUser(bodyXml) {
  const actorId = parseInt(extractTag(bodyXml, 'actorId'), 10) || 0;
  const days = parseInt(extractTag(bodyXml, 'numberOfDays'), 10) || 0;
  const text = extractTag(bodyXml, 'lockedText') || '';
  const target = actorId && await db.findAccountByActorId(actorId);
  if (!target) return intResult('LockOutUser', 1);
  if (Number(target.moderator) > 0) {
    console.log(`[SOAP] LockOutUser actor=${actorId} refused: moderator`);
    return intResult('LockOutUser', 2);
  }
  const held = db.lockState(target);
  if (held.isLocked && held.secondsUntil > days * 86400) {
    console.log(`[SOAP] LockOutUser actor=${actorId} refused: already locked ${held.secondsUntil}s > ${days}d`);
    return intResult('LockOutUser', 3);
  }
  await db.lockAccount(actorId, days, text, 0);
  console.log(`[SOAP] LockOutUser actor=${actorId} days=${days} text="${text.slice(0, 60)}"`);
  return intResult('LockOutUser', 0);
}





async function handleGiveAutoWarning(bodyXml) {
  const actorId = parseInt(extractTag(bodyXml, 'actorId'), 10) || 0;
  const text = extractTag(bodyXml, 'lockedText') || '';
  const target = actorId && await db.findAccountByActorId(actorId);
  if (!target) return intResult('GiveAutoWarning', 1);
  if (Number(target.moderator) > 0) return intResult('GiveAutoWarning', 2);
  await db.setBehaviourStatus(actorId, 1, text);
  console.log(`[SOAP] GiveAutoWarning actor=${actorId} text="${text.slice(0, 60)}"`);
  return intResult('GiveAutoWarning', 0);
}




async function handleForceEntityNameChange(bodyXml) {
  const entityId = parseInt(extractTag(bodyXml, 'entityId') || extractTag(bodyXml, 'actorId'), 10) || 0;
  const type = parseInt(extractTag(bodyXml, 'type'), 10) || 0;
  const target = entityId && await db.findAccountByActorId(entityId);
  if (!target) return serviceResult('ForceEntityNameChange', 1);
  await db.setForceNameChange(entityId, 1);
  console.log(`[SOAP] ForceEntityNameChange entity=${entityId} type=${type}`);
  return serviceResult('ForceEntityNameChange', 0);
}




async function handleNewForcedEntityName(bodyXml) {
  const actorId = parseInt(extractTag(bodyXml, 'actorId'), 10) || 0;
  const newName = extractTag(bodyXml, 'name') || '';
  const target = actorId && await db.findAccountByActorId(actorId);
  if (!target || !newName.trim()) return serviceResult('NewForcedEntityName', 1);
  if (await db.accountNameTaken(newName, actorId)) return serviceResult('NewForcedEntityName', 2);
  await db.renameAccount(actorId, newName.trim());
  await db.setForceNameChange(actorId, 0, '');
  console.log(`[SOAP] NewForcedEntityName actor=${actorId} -> "${newName}"`);
  return serviceResult('NewForcedEntityName', 0);
}

function intResult(name, value) {
  return `    <${name}Response xmlns="http://moviestarplanet.com/">
      <${name}Result>${Number(value) || 0}</${name}Result>
    </${name}Response>`;
}




function serviceResult(name, code, description) {
  return `    <${name}Response xmlns="http://moviestarplanet.com/">
      <${name}Result>
        <Code>${Number(code) || 0}</Code>
        <Description>${xmlEscape(String(description || ''))}</Description>
      </${name}Result>
    </${name}Response>`;
}

function handleGetAppSetting(bodyXml, req) {  const key = extractTag(bodyXml, 'key') || '';
  const origin = config.originFor(req);
  const value = knownAppSettings(origin, config.socketHostFor(req))[key] || '';
  return `    <GetAppSettingResponse xmlns="http://moviestarplanet.com/">
      <GetAppSettingResult>${value}</GetAppSettingResult>
    </GetAppSettingResponse>`;
}

function handleGetAppSettings(bodyXml, req) {
  const keys = extractStringArray(bodyXml, 'settings');
  const origin = config.originFor(req);
  const settings = knownAppSettings(origin, config.socketHostFor(req));

  const allKeys = [...keys];
  for (const k of forceIncludedAppSettings()) {
    if (!allKeys.includes(k)) allKeys.push(k);
  }
  const items = allKeys
    .map((k) => `        <AppSetting><name>${k}</name><value>${settings[k] || ''}</value></AppSetting>`)
    .join('\n');
  return `    <GetAppSettingsResponse xmlns="http://moviestarplanet.com/">
      <GetAppSettingsResult>
${items}
      </GetAppSettingsResult>
    </GetAppSettingsResponse>`;
}

function handleGetLocaleResources(bodyXml) {
  const pageindex = parseInt(extractTag(bodyXml, 'pageindex'), 10) || 0;
  const requestedPagesize = parseInt(extractTag(bodyXml, 'pagesize'), 10);
  const locale = extractTag(bodyXml, 'locale') || 'en';

  const allKeys = Object.keys(LOCALE_RESOURCES);
  const pagesize = requestedPagesize > 0 ? requestedPagesize : allKeys.length;
  const pageKeys = allKeys.slice(pageindex * pagesize, pageindex * pagesize + pagesize);

  const items = pageKeys
    .map(
      (key) => `            <LocaleResourceList>
              <LocaleResourceID>${key}</LocaleResourceID>
              <Locale>${locale}</Locale>
              <ResourceValue>${LOCALE_RESOURCES[key]}</ResourceValue>
              <Status>1</Status>
              <OldStatus>1</OldStatus>
              <IsNotIncludedInClient>0</IsNotIncludedInClient>
            </LocaleResourceList>`
    )
    .join('\n');

  return `    <GetLocaleResourcesResponse xmlns="http://moviestarplanet.com/">
      <GetLocaleResourcesResult>
        <totalRecords>${allKeys.length}</totalRecords>
        <pageindex>${pageindex}</pageindex>
        <pagesize>${pagesize}</pagesize>
        <items>
${items}
        </items>
      </GetLocaleResourcesResult>
    </GetLocaleResourcesResponse>`;
}


async function handlePostToWall(bodyXml) {
  const wallActorId = parseInt(extractTag(bodyXml, 'wallActorId'), 10) || 0;
  const loggedInActorId = parseInt(extractTag(bodyXml, 'loggedInActorId'), 10) || 0;
  const message = extractTag(bodyXml, 'message') || '';
  if (!wallActorId || !loggedInActorId) {
    return '    <PostToWallResponse xmlns="http://moviestarplanet.com/"><PostToWallResult>0</PostToWallResult></PostToWallResponse>';
  }



  if (await db.isBlockedEither(wallActorId, loggedInActorId)) {
    console.log(`[SOAP] PostToWall refused, blocked pair wall=${wallActorId} by=${loggedInActorId}`);
    return '    <PostToWallResponse xmlns="http://moviestarplanet.com/"><PostToWallResult>0</PostToWallResult></PostToWallResponse>';
  }
  const post = await db.addWallPost(wallActorId, loggedInActorId, message, new Date().toISOString());

  if (wallActorId === loggedInActorId) {
    const me = await db.findAccountByActorId(loggedInActorId);
    if (me) {
      await db.updateMood(loggedInActorId, {
        moodText: message,
        moodFigure: me.mood_figure || '',
        moodFace: me.mood_face || 'neutral',
        moodMouth: me.mood_mouth || 'none',
      });
    }
  }
  console.log(`[SOAP] PostToWall wall=${wallActorId} by=${loggedInActorId} chars=${message.length} -> wallPostId=${post}`);

  const id = Number(post && post.wallPostId) || 0;
  return `    <PostToWallResponse xmlns="http://moviestarplanet.com/"><PostToWallResult>${id}</PostToWallResult></PostToWallResponse>`;
}


async function handleGetWallPosts(bodyXml) {
  const wallActorId = parseInt(extractTag(bodyXml, 'wallActorId'), 10) || 0;
  const pageIndex = Math.max(0, parseInt(extractTag(bodyXml, 'pageIndex') || extractTag(bodyXml, 'pageindex'), 10) || 0);
  const pageSize = Math.max(1, parseInt(extractTag(bodyXml, 'pageSize') || extractTag(bodyXml, 'pagesize'), 10) || 10);
  const resolved = resolveAnchorId(wallActorId);

  let rows = [], total = 0;
  try {
    const r = await db.listWallPosts(resolved, 0, Math.max(pageSize, 10) * 5);
    rows = r.rows.filter((p) => Number(p.actorId) !== resolved);
    total = rows.length;
    rows = rows.slice(pageIndex * pageSize, pageIndex * pageSize + pageSize);
  } catch {}
  const wallActor = resolved ? await db.findAccountByActorId(resolved) : null;
  const items = [];
  for (const p of rows) {
    const author = await db.findAccountByActorId(p.actorId);
    items.push(`        <WallPostItem>
          <WallPostId>${Number(p.wallPostId) || 0}</WallPostId>
          <WallActorId>${Number(p.wallActorId)}</WallActorId>
          <WallActorName>${xmlEscape(String((wallActor && wallActor.username) || ''))}</WallActorName>
          <PostActorId>${Number(p.actorId)}</PostActorId>
          <PostActorName>${xmlEscape(String((author && author.username) || ''))}</PostActorName>
          <Message>${xmlEscape(String(p.message || ''))}</Message>
          <CreatedDate>${soapDateTime(p.createdAt ? new Date(p.createdAt) : new Date())}</CreatedDate>
          <Likes>${Number(p.likes) || 0}</Likes>
          <Comments>0</Comments>
        </WallPostItem>`);
  }
  console.log(`[SOAP] GetWallPosts wall=${wallActorId} -> ${items.length}/${total}`);
  return `    <GetWallPostsResponse xmlns="http://moviestarplanet.com/">
      <GetWallPostsResult>
        <totalRecords>${total}</totalRecords>
        <pageindex>${pageIndex}</pageindex>
        <pagesize>${pageSize}</pagesize>
        <items>
${items.join('\n')}
        </items>
      </GetWallPostsResult>
    </GetWallPostsResponse>`;
}

async function handleDeleteWallPost(bodyXml) {
  const wallPostId = parseInt(extractTag(bodyXml, 'wallPostId'), 10) || 0;
  const wallActorId = parseInt(extractTag(bodyXml, 'wallActorId'), 10) || 0;
  const removed = wallPostId ? await db.deleteWallPost(wallPostId, wallActorId) : 0;
  console.log(`[SOAP] DeleteWallPost id=${wallPostId} wall=${wallActorId} removed=${removed}`);
  return `    <DeleteWallPostResponse xmlns="http://moviestarplanet.com/"><DeleteWallPostResult>${removed}</DeleteWallPostResult></DeleteWallPostResponse>`;
}






function handleGetUserType(bodyXml) {
  const actorId = parseInt(extractTag(bodyXml, 'ActorId') || extractTag(bodyXml, 'actorId'), 10) || 0;
  console.log(`[SOAP] GetUserType actor=${actorId} -> regular`);
  return `    <GetUserTypeResponse xmlns="http://moviestarplanet.com/">
      <GetUserTypeResult>regular</GetUserTypeResult>
    </GetUserTypeResponse>`;
}


const OPERATIONS = {
  Login: handleLogin,
  Login2: handleLogin2,
  ActiveLocales: handleActiveLocales,
  GetAppSetting: handleGetAppSetting,
  GetAppSettings: handleGetAppSettings,
  GetLocaleResources: handleGetLocaleResources,
  BlockedAndBlockingActors: handleBlockedAndBlockingActors,
  BlockActor: handleBlockActor,
  UnblockActor: handleUnblockActor,
  BlockedActors: handleBlockedActors,
  ReportActor: handleReportActor,
  LockOutUser: handleLockOutUser,
  GiveAutoWarning: handleGiveAutoWarning,
  ForceEntityNameChange: handleForceEntityNameChange,
  NewForcedEntityName: handleNewForcedEntityName,
  LoadProfileSummary: handleLoadProfileSummary,
  PostToWall: handlePostToWall,
  GetWallPosts: handleGetWallPosts,
  DeleteWallPost: handleDeleteWallPost,
  GetUserType: handleGetUserType,
};


async function soapEndpoint(req, res) {
  const bodyXml = typeof req.body === 'string' ? req.body : '';


  let action = (req.headers.soapaction || '').replace(/"/g, '');
  if (action.includes('/')) action = action.split('/').pop();
  if (!action) {
    const bodyTagMatch = bodyXml.match(/<soap:Body>\s*<(?:\w+:)?(\w+)/i);
    action = bodyTagMatch ? bodyTagMatch[1] : '';
  }

  const handler = OPERATIONS[action];
  if (!handler) {
    fs.appendFile(
      LOG_FILE,
      JSON.stringify({ time: new Date().toISOString(), path: req.originalUrl, action, body: bodyXml }) + '\n',
      () => {}
    );
    console.log(`[SOAP UNHANDLED] ${req.originalUrl} action=${action}`);
    return soapFault(req, res, `Operation '${action || 'unknown'}' not implemented yet`);
  }

  try {
    const inner = await handler(bodyXml, req);
    wrapEnvelope(req, res, inner);
  } catch (err) {
    console.error(err);
    soapFault(req, res, 'Internal error');
  }
}


SOAP_PATHS.forEach((p) => router.post(p, soapEndpoint));
router.post(SOAP_DEV_PATH_RE, soapEndpoint);

module.exports = router;
