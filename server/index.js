const express = require('express');
const morgan = require('morgan');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const guards = require('./guards');

const app = express();
const PORT = config.httpPort;









if (config.trustProxy) app.set('trust proxy', config.trustProxy);

const LOG_FILE = path.join(__dirname, '..', 'logs', 'requests.log');






function listenOn(makeListener, port, label, onListening) {
  const servers = [];
  let announced = false;
  for (const host of config.bindHosts()) {
    let server;
    try {
      server = makeListener(host);
    } catch (e) {
      console.log(`[PORT] :${port} ${label} on ${host} could not start (${e && e.message})`);
      continue;
    }
    server.on('error', (err) => {
      console.log(`[PORT] :${port} ${label} on ${host} unavailable (${err && err.code}), continuing without it`);
    });
    server.listen(port, host, () => {


      if (onListening && !announced) {
        announced = true;
        onListening(host);
      }
    });
    servers.push(server);
  }
  return servers;
}


app.use(cors({ origin: true, credentials: true }));
fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });
const requestLogStream = fs.createWriteStream(LOG_FILE, { flags: 'a' });
app.use(morgan('combined', { stream: requestLogStream }));
app.use(morgan('dev'));


app.use('/', require('./soap-server'));


const gatewayRouter = require('./gateway-server');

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








const gatewayRateLogged = new Set();
setInterval(() => gatewayRateLogged.clear(), 60000).unref();

app.use('/Gateway.aspx', (req, res, next) => {
  const retryAfter = guards.gatewayRequestAllowed(req.ip);
  if (!retryAfter) return next();
  if (!gatewayRateLogged.has(req.ip)) {
    gatewayRateLogged.add(req.ip);
    console.log(`[RATE] ${req.ip} exceeded ${config.gatewayRatePerMinute} gateway requests/min - refusing with 429`
      + ` (raise MSP2016_GATEWAY_RATE_PER_MIN or set it to 0 to disable)`);
  }
  res.setHeader('Retry-After', String(retryAfter));
  return res.status(429).type('text/plain').send('too many requests');
});

app.use('/', gatewayRouter);



app.use('/', require('./messaging-rest'));





app.get('/api/logout-signal', (req, res) => {
  const since = Number(req.query.since) || 0;
  const at = (typeof gatewayRouter.getLastLogoutRequestAt === 'function')
    ? gatewayRouter.getLastLogoutRequestAt()
    : 0;
  res.json({ logout: at > since, at });
});


app.use('/', require('./admin-server'));

app.use(express.urlencoded({ extended: true }));
app.use(express.json({ type: ['application/json', 'application/x-amf'] }));
app.use(express.raw({ type: '*/*', limit: '20mb' }));


const registerIconMap = {
  'GenderIcon.swf': 'gendericon.swf',
  'HeadsIcon.swf': 'headsicon.swf',
  'TopsIcon.swf': 'topsicon.swf',
  'BottomsIcon.swf': 'bottomsicon.swf',
  'ShoesIcon.swf': 'shoesicon.swf',
  'HairIcon.swf': 'hairicon.swf',
  'CreateNewCharacter_AccessoriesIcon.swf': 'createnewcharacter_accessoriesicon.swf',
  'CreateNewCharacter_ItemsIcon.swf': 'createnewcharacter_itemsicon.swf',
  'CreateNewCharacter_PetIcon.swf': 'createnewcharacter_peticon.swf',
};
app.get('/assets/swf/Icons/Register/:file', (req, res, next) => {
  const lower = registerIconMap[req.params.file];
  if (!lower) return next();
  res.sendFile(path.join(__dirname, '..', 'public', 'assets', 'swf', 'icons', 'register', lower));
});



app.get('/assets/sounds/click.mp3', (req, res) => {

  res.type('audio/mpeg').sendFile(path.join(__dirname, '..', 'public', 'sounds', 'pop1.mp3'));
});





function imageTypeSniff(res, filePath) {
  if (!/\.(png|jpe?g|gif)$/i.test(filePath || '')) return;
  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(4);
    const n = fs.readSync(fd, buf, 0, 4, 0);
    if (n < 4) return;
    let ct = null;
    if (buf[0] === 0xFF && buf[1] === 0xD8) ct = 'image/jpeg';
    else if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) ct = 'image/png';
    else if (buf.slice(0, 3).toString('latin1') === 'GIF') ct = 'image/gif';
    if (ct) res.setHeader('Content-Type', ct);
  } catch (e) {
 
  } finally {
    if (fd !== undefined) { try { fs.closeSync(fd); } catch (e) {} }
  }
}

app.use('/assets/styles', express.static(path.join(__dirname, '..', 'public', 'styles'), { redirect: false, setHeaders: (res) => res.setHeader('Cache-Control', 'no-store') }));
app.use('/assets/sounds', express.static(path.join(__dirname, '..', 'public', 'sounds'), { redirect: false, setHeaders: (res) => res.setHeader('Cache-Control', 'no-store') }));
app.use('/assets', express.static(path.join(__dirname, '..', 'public', 'assets'), { redirect: false, setHeaders: imageTypeSniff }));

app.use('/assets/swf', express.static(path.join(__dirname, '..', 'public', 'swf'), { redirect: false }));

app.use('/img', express.static(path.join(__dirname, '..', 'public', 'assets', 'img'), { redirect: false, setHeaders: imageTypeSniff }));





app.use('/graphics', express.static(path.join(__dirname, '..', 'public', 'assets', 'graphics'), { redirect: false }));



app.get(['/translations/:bundle/:lang/myResources.txt', '/assets/translations/:bundle/:lang/myResources.txt'], (req, res) => {
  const bundleDir = req.params.bundle.toLowerCase() === 'mspweb' ? 'mspweb' : req.params.bundle.toLowerCase();
  const filePath = path.join(__dirname, '..', 'public', 'translations', bundleDir, req.params.lang.toLowerCase(), 'myresources.txt');
  res.sendFile(filePath, (err) => {
    if (err) {
      console.log(`[LOCALE] no local bundle for ${req.params.bundle}/${req.params.lang} (looked for ${filePath})`);
      if (!res.headersSent) res.status(404).send('');
    }
  });
});






app.use(['/alpha/news', '/assets/alpha/news'], express.static(
  path.join(__dirname, '..', 'public', 'alpha', 'news'),
  { redirect: false, setHeaders: (res) => res.setHeader('Cache-Control', 'no-store') },
));

app.use(express.static(path.join(__dirname, '..', 'public'), { redirect: false, setHeaders: imageTypeSniff }));







app.get('/crossdomain.xml', (req, res) => {
  res.type('application/xml').send(
    `<?xml version="1.0"?>
<!DOCTYPE cross-domain-policy SYSTEM "http://www.adobe.com/xml/dtds/cross-domain-policy.dtd">
<cross-domain-policy>
  <allow-access-from domain="*" secure="true"/>
  <allow-access-from domain="*" secure="false"/>
  <site-control permitted-cross-domain-policies="all"/>
</cross-domain-policy>`
  );
});



app.get(/\/myResources\.txt$/i, (req, res) => {
  res.type('text/plain; charset=utf-8').sendFile(path.join(__dirname, 'data', 'myResources.txt'));
});

app.get(/\/infosites\.txt$/i, (req, res) => {
  res.type('application/json; charset=utf-8').sendFile(path.join(__dirname, 'data', 'infosites.txt'));
});



app.get(/\/global\.?blacklist\.txt$/i, (req, res) => {
  res.type('text/plain; charset=utf-8').sendFile(path.join(__dirname, 'data', 'global.blacklist.txt'));
});

app.get(/\/en_?us\.?blacklist\.txt$/i, (req, res) => {
  res.type('text/plain; charset=utf-8').sendFile(path.join(__dirname, 'data', 'en_us.blacklist.txt'));
});


app.get(/\/instantblocking\.txt$/i, (req, res) => {
  res.type('text/plain; charset=utf-8').sendFile(path.join(__dirname, 'data', 'instantBlocking.txt'));
});





const BLANK_SWF = Buffer.from(
  '4657530adc0000008000007d0000007d00000c0100441108000000c809020001' +
  '0040000000c8090300010040000000c8090400010040000000c8090500010040' +
  '000000c8090600010040000000c80907000100400000008f0622010002004672' +
  '6f6e744e6f7365008e062202' +
  '000300536964654e6f7365009706220300040066726f6e744d6f7574684e6575' +
  '7472616c0096062204000500736964654d6f7574684e65757472616c00960622' +
  '0500060066726f6e74457965734e65757472616c009506220600070073696465' +
  '457965734e65757472616c0040000000',
  'hex'
);







app.get(/^\/(assets\/)?swf\/skins\/(male|female)skin[^/]*\.swf$/i, (req, res, next) => {
  const requested = (req.params[1] + 'skin').toLowerCase();
  const replacement = requested === 'maleskin'
    ? 'maleskin3dc.swf'
    : requested === 'femaleskin'
      ? 'femaleskin3dc.swf'
      : null;
  if (!replacement) return next();
  console.log('[SWF-ALIAS] ' + req.originalUrl + ' -> /swf/skins/' + replacement);
  res.type('application/x-shockwave-flash').sendFile(
    path.join(__dirname, '..', 'public', 'swf', 'skins', replacement),
  );
});



const { ART_URL, createBonsterArtFallback } = require('./bonster-art');
app.get(ART_URL, createBonsterArtFallback(
  path.join(__dirname, '..', 'public', 'swf', 'bonsters'),
  (message) => console.log(`[PET-ART] ${message}`),
));


const CLOTH_STUB_FILE = path.join(__dirname, '..', 'public', 'swf', 'world', 'frameIcons', 'starcoins icon.swf');
app.get(/^\/(assets\/)?swf\/(tops|bottoms|hair|footwear|dresses|outfits|accessories|headwear)\//i, (req, res) => {
  console.log(`[SWF-STUB] ${req.originalUrl} -> clothing placeholder icon (no real asset for this item)`);
  res.status(200).type('application/x-shockwave-flash').set('Cache-Control', 'no-cache').sendFile(CLOTH_STUB_FILE);
});









const ANIMATION_STAND_SWF = path.join(__dirname, '..', 'public', 'swf', 'animations', 'stand.swf');
const ANIMATION_STAND_PNG = path.join(__dirname, '..', 'public', 'swf', 'animations', 'f_stand.png');
app.get(/^\/(assets\/)?swf\/animations\/[^/]+\.(swf|png)$/i, (req, res) => {
  const isThumb = /\.png$/i.test(req.path);
  console.log(`[SWF-ALIAS] ${req.originalUrl} -> ${isThumb ? 'f_stand.png' : 'stand.swf'} (animation not on this box)`);
  res.status(200)
    .type(isThumb ? 'image/png' : 'application/x-shockwave-flash')
    .set('Cache-Control', 'no-cache')
    .sendFile(isThumb ? ANIMATION_STAND_PNG : ANIMATION_STAND_SWF);
});
app.get(/^\/(assets\/)?swf\/(?!.*\.jsonc?$).+/i, (req, res) => {  console.log(`[SWF-STUB] ${req.originalUrl} -> blank placeholder SWF (no real asset for this item)`);

  res.status(200).type('application/x-shockwave-flash').set('Cache-Control', 'no-cache').send(BLANK_SWF);
});





app.get(/^\/MSP_[^_/]+_blob_[a-z]+data_[\d_]+$/i, async (req, res) => {
  try {
    const db = require('./database');
    const m = req.path.match(/_blob_([a-z]+)data_([\d_]+)$/i);
    const entityType = m ? m[1].toLowerCase() : '';


    const parts = m ? m[2].split('_').map(Number) : [];
    const id = parts.length === 4 && parts.every(Number.isFinite)
      ? parts[0] * 1e9 + parts[1] * 1e6 + parts[2] * 1e3 + parts[3]
      : (m ? Number(m[2].replace(/_/g, '')) : NaN);
    let bytes = null;
    if (Number.isFinite(id) && entityType.startsWith('movie')) {
      bytes = await db.getMovieBlob(id, entityType);
      if (!bytes || bytes.length === 0) {
        bytes = entityType.includes('actor') ? db.MOVIE_EMPTY_ACTOR_CLOTHES : db.MOVIE_EMPTY_DATA;
      }
    } else if (Number.isFinite(id)) {
      bytes = await db.getLookBlob(id);
    }
    if (bytes && bytes.length > 0) {
      console.log(`[BLOB] ${req.originalUrl} -> ${bytes.length} bytes`);
      return res.status(200).type('application/octet-stream').set('Cache-Control', 'no-cache').send(bytes);
    }
  } catch (e) {
    console.log(`[BLOB] ${req.originalUrl} -> lookup failed, empty`);
  }
  console.log(`[BLOB] ${req.originalUrl} -> empty (no saved data yet)`);
  res.status(200).type('application/octet-stream').set('Cache-Control', 'no-cache').send(Buffer.alloc(0));
});





const SNAPSHOT_PLACEHOLDER = path.join(__dirname, '..', 'public', 'img', 'snapshot_placeholder.jpg');
function sendSnapshotStub(res) {
  res.status(200).type('image/jpeg')
    .set('Cache-Control', 'no-store')
    .sendFile(SNAPSHOT_PLACEHOLDER, { cacheControl: false, etag: false, lastModified: false });
}




app.get(/^\/MSP_[^_/]+_movie(big)?_[\d_]+\.jpg$/i, async (req, res) => {
  try {
    const db = require('./database');
    const m = req.path.match(/_movie(big)?_([\d_]+)\.jpg$/i);
    const big = !!(m && m[1]);
    const parts = m ? m[2].split('_').map(Number) : [];
    if (parts.length === 4 && parts.every(Number.isFinite)) {
      const movieId = parts[0] * 1e9 + parts[1] * 1e6 + parts[2] * 1e3 + parts[3];
      const bytes = await db.getMovieSnapshot(movieId, big);
      if (bytes && bytes.length > 100) {
        const ctype = bytes[0] === 0x89 ? 'image/png' : 'image/jpeg';
        return res.status(200).type(ctype).set('Cache-Control', 'no-cache').send(bytes);
      }
    }
  } catch (e) {
    console.log(`[SNAPSHOT] ${req.originalUrl} -> lookup failed, placeholder`);
  }
  sendSnapshotStub(res);
});


app.get(/^\/MSP_[^_/]+_moviestar_[\d_]+\.jpg$/i, async (req, res) => {
  try {
    const db = require('./database');
    const m = req.path.match(/_moviestar_([\d_]+)\.jpg$/i);
    const parts = m ? m[1].split('_').map(Number) : [];
    if (parts.length === 4 && parts.every(Number.isFinite)) {
      let actorId = parts[0] * 1e9 + parts[1] * 1e6 + parts[2] * 1e3 + parts[3];

      if (actorId === 3) actorId = 586684;
      else if (actorId === 4) actorId = 288826;
      const bytes = await db.getSnapshot(actorId, 'moviestar');
      if (bytes && bytes.length > 100) {
        const ctype = bytes[0] === 0x89 ? 'image/png'
          : (bytes[0] === 0x47 ? 'image/gif' : 'image/jpeg');
        return res.status(200).type(ctype).set('Cache-Control', 'no-cache').send(bytes);
      }
    }
  } catch (e) {
    console.log(`[SNAPSHOT] ${req.originalUrl} -> lookup failed, placeholder`);
  }
  sendSnapshotStub(res);
});




const ENTITY_SNAPSHOT_CATEGORIES = new Set(['look', 'fullSizeLook', 'movie', 'movieBig', 'scrapblog', 'scrapblogBig']);




const LATE_CAPTURE_OWNER = {
  look: 'latestLookIdOfActor',
  fullSizeLook: 'latestLookIdOfActor',
  movie: 'latestMovieIdOfActor',
  movieBig: 'latestMovieIdOfActor',
};










app.get(/^\/MSP_[^_/]+_(fullSizeLook|look|fullSizeMovieStar|scrapblogBig|scrapblog)_[\d_]+\.jpg$/i, async (req, res) => {
  try {
    const db = require('./database');
    const m = req.path.match(/_(fullSizeLook|look|fullSizeMovieStar|scrapblogBig|scrapblog)_([\d_]+)\.jpg$/i);
    const category = m ? m[1] : '';
    const parts = m ? m[2].split('_').map(Number) : [];
    if (parts.length === 4 && parts.every(Number.isFinite)) {
      let entityId = parts[0] * 1e9 + parts[1] * 1e6 + parts[2] * 1e3 + parts[3];
      let bytes;
      if (category === 'fullSizeMovieStar') {
        if (entityId === 3) entityId = 586684;
        else if (entityId === 4) entityId = 288826;
        bytes = await db.getSnapshot(entityId, category);
      } else {
        bytes = await db.getEntitySnapshot(entityId, category);
      }
      if (bytes && bytes.length > 100) {
        const ctype = bytes[0] === 0x89 ? 'image/png'
          : (bytes[0] === 0x47 ? 'image/gif' : 'image/jpeg');
        return res.status(200).type(ctype).set('Cache-Control', 'no-cache').send(bytes);
      }
      console.log(`[SNAPSHOT] ${req.originalUrl} -> no ${category} for ${entityId}`);
    }
  } catch (e) {
    console.log(`[SNAPSHOT] ${req.originalUrl} -> lookup failed, placeholder`);
  }
  sendSnapshotStub(res);
});












const ROOM_CATEGORY = { room: 'room', roommedium: 'roomMedium', roomprofile: 'roomProfile' };
app.get(/^\/MSP_[^_/]+_(room|roomMedium|roomProfile)_[\d_]+\.jpg$/i, async (req, res) => {
  const missing = () => res.status(404).type('text/plain').send('not found');
  try {
    const db = require('./database');
    const m = req.path.match(/_(room|roomMedium|roomProfile)_([\d_]+)\.jpg$/i);
    const category = m ? ROOM_CATEGORY[m[1].toLowerCase()] : '';
    const parts = m ? m[2].split('_').map(Number) : [];
    if (category && parts.length === 4 && parts.every(Number.isFinite)) {
      let actorId = parts[0] * 1e9 + parts[1] * 1e6 + parts[2] * 1e3 + parts[3];
      if (actorId === 3) actorId = 586684;
      else if (actorId === 4) actorId = 288826;
      const bytes = await db.getSnapshot(actorId, category);
      if (bytes && bytes.length > 100) {
        const ctype = bytes[0] === 0x89 ? 'image/png'
          : (bytes[0] === 0x47 ? 'image/gif' : 'image/jpeg');
        console.log(`[SNAPSHOT] ${req.originalUrl} -> ${category} actor=${actorId} ${bytes.length} bytes`);
        return res.status(200).type(ctype).set('Cache-Control', 'no-cache').send(bytes);
      }
      console.log(`[SNAPSHOT] ${req.originalUrl} -> no ${category} for actor=${actorId}, 404 so the room captures one`);
      return missing();
    }
  } catch (e) {
    console.log(`[SNAPSHOT] ${req.originalUrl} -> lookup failed: ${e && e.message}`);
  }
  missing();
});









app.get(/^\/MSP_[^_/]+_(?:imageUpload|pictureUpload)_[\d_]+_([^/.]+?)(-s)?\.(?:jpg|png)$/i,
  async (req, res) => {
    const guid = String(req.params[0] || '');
    const thumbnail = req.params[1] === '-s';
    try {
      const db = require('./database');
      const bytes = await db.getImageUploadPicture(guid, thumbnail);
      if (bytes && bytes.length > 100) {
        const ctype = bytes[0] === 0x89 ? 'image/png' : 'image/jpeg';
        console.log(`[PHOTO] ${req.originalUrl} -> guid=${guid}${thumbnail ? ' (thumb)' : ''} ${bytes.length} bytes`);
        return res.status(200).type(ctype).set('Cache-Control', 'no-cache').send(bytes);
      }
      console.log(`[PHOTO] ${req.originalUrl} -> no picture stored for guid=${guid}`);
    } catch (e) {
      console.log(`[PHOTO] ${req.originalUrl} -> lookup failed, placeholder`);
    }
    sendSnapshotStub(res);
  });




app.get(/^\/MSP_[^_/]+_design_[\d_]+\.png$/i, async (req, res) => {
  try {
    const db = require('./database');
    const m = req.path.match(/_design_([\d_]+)\.png$/i);
    const parts = m ? m[1].split('_').map(Number) : [];
    if (parts.length === 4 && parts.every(Number.isFinite)) {
      const designId = parts[0] * 1e9 + parts[1] * 1e6 + parts[2] * 1e3 + parts[3];
      const bytes = await db.getDesignSnapshot(designId);
      if (bytes && bytes.length > 100) {
        return res.status(200).type('image/png').set('Cache-Control', 'no-cache').send(bytes);
      }
    }
  } catch (e) {
    console.log(`[DESIGN] ${req.originalUrl} -> lookup failed, placeholder`);
  }
  res.status(200).type('image/png').set('Cache-Control', 'no-cache')
    .sendFile(path.join(__dirname, '..', 'public', 'img', 'snapshot_placeholder.png'));
});


app.post(['/snapshot-upload', '/assets/snapshot-upload'], express.raw({ type: '*/*', limit: '5mb' }), async (req, res, next) => {





  try {
    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (await guards.uploadStoreFull(body.length)) {
      console.log(`[UPLOAD-GUARD] snapshot upload refused, ${guards.uploadStoreMessage()}`
        + ` actor=${req.query.actorId} cat=${req.query.category} bytes=${body.length}`);
      return res.status(200).send('ok');
    }
  } catch (e) {
    console.log(`[UPLOAD-GUARD] snapshot check failed (${e && e.message}) - allowing`);
  }
  return next();
}, async (req, res) => {
  try {
    const db = require('./database');
    const actorId = Number(req.query.actorId);
    const category = String(req.query.category || 'moviestar');
    const ref = String(req.query.ref || '');
    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);




    let entityId = ENTITY_SNAPSHOT_CATEGORIES.has(category)
      ? (Number(ref) || (Number.isFinite(actorId) ? db.lookupSnapshotId(actorId, category) : 0))
      : 0;
    if (ENTITY_SNAPSHOT_CATEGORIES.has(category)) {
      if (entityId <= 0 && Number.isFinite(actorId) && LATE_CAPTURE_OWNER[category]) {
        entityId = await db[LATE_CAPTURE_OWNER[category]](actorId);
        if (entityId > 0) {
          console.log(`[SNAPSHOT] ${category} outside the save pairing, filed under ${category}=${entityId}`);
        }
      }
      const stored = entityId > 0 && body.length > 100 && (category === 'movie' || category === 'movieBig'
        ? await db.saveMovieSnapshot(entityId, category, body)
        : await db.saveEntitySnapshot(entityId, category, body));
      if (stored) {
        console.log(`[SNAPSHOT] upload ${category}=${entityId} actor=${actorId} bytes=${body.length} stored`);
      } else {
        console.log(`[SNAPSHOT] upload rejected, no ${category} to file ${body.length} bytes under`);
      }
      return res.status(200).send('ok');
    }

    if (category === 'design') {
      const designId = Number(ref || actorId) || 0;
      if (designId > 0 && body.length > 100 && await db.saveDesignSnapshot(designId, body)) {
        console.log(`[DESIGN] upload design=${designId} bytes=${body.length} stored`);
      } else {
        console.log(`[DESIGN] upload rejected design=${designId} bytes=${body.length}`);
      }
      return res.status(200).send('ok');
    }

    if (Number.isFinite(actorId) && actorId > 0 && await db.isCustomSnapshot(actorId, category)) {
      console.log(`[SNAPSHOT] auto upload skipped, custom set actor=${actorId}`);
      return res.status(200).send('ok');
    }
    if (Number.isFinite(actorId) && actorId > 0 && body.length > 100) {
      await db.saveSnapshot(actorId, category, ref, body);
      console.log(`[SNAPSHOT] upload actor=${actorId} cat=${category} bytes=${body.length} stored`);
    } else {
      console.log(`[SNAPSHOT] upload rejected actor=${req.query.actorId} bytes=${body.length}`);
    }
  } catch (e) {
    console.log(`[SNAPSHOT] upload failed: ${e && e.message}`);
  }
  res.status(200).send('ok');
});


function snapshotContentType(bytes) {
  if (bytes && bytes[0] === 0x89) return 'image/png';
  if (bytes && bytes[0] === 0x47) return 'image/gif';
  return 'image/jpeg';
}
app.get('/pfp', (req, res) => {
  res.status(200).type('text/html').send(`<!DOCTYPE html><html><head><meta charset="utf-8">
<title>Server Admin &mdash; Profile Pictures</title>
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0; min-height: 100vh; color: #1e293b;
    font-family: -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    background: #eef2f7;
  }
  header {
    background: #0f172a; color: #e2e8f0; padding: 14px 28px;
    display: flex; align-items: baseline; gap: 14px;
  }
  header h1 { font-size: 17px; font-weight: 600; margin: 0; }
  header span { font-size: 13px; color: #94a3b8; }
  main { max-width: 760px; margin: 28px auto; padding: 0 20px; }
  .card {
    background: #fff; border: 1px solid #dbe3ec; border-radius: 8px;
    padding: 22px 24px; margin-bottom: 18px; box-shadow: 0 1px 2px rgba(15,23,42,.05);
  }
  .card h2 { font-size: 15px; margin: 0 0 4px; }
  .card p.desc { font-size: 13px; color: #64748b; margin: 0 0 16px; }
  .grid { display: flex; gap: 22px; align-items: flex-start; }
  #prev {
    width: 160px; height: 160px; object-fit: cover; background: #f1f5f9;
    border: 1px solid #cbd5e1; border-radius: 6px;
  }
  .fields { flex: 1; }
  label { display: block; font-size: 12px; font-weight: 600; color: #475569; margin: 0 0 4px; }
  input[type=text] {
    width: 160px; padding: 7px 10px; font-size: 14px; font-family: ui-monospace, Consolas, monospace;
    border: 1px solid #cbd5e1; border-radius: 6px; color: #1e293b; margin-bottom: 12px;
  }
  input[type=file] { font-size: 13px; margin-bottom: 14px; }
  .btn {
    font: inherit; font-size: 13px; font-weight: 600; cursor: pointer;
    padding: 8px 16px; border-radius: 6px; border: 1px solid transparent; margin-right: 8px;
  }
  .btn.primary { background: #2563eb; border-color: #1d4ed8; color: #fff; }
  .btn.primary:hover { background: #1d4ed8; }
  .btn.secondary { background: #fff; border-color: #cbd5e1; color: #334155; }
  .btn.secondary:hover { background: #f8fafc; }
  #msg { font-size: 13px; margin-top: 12px; min-height: 18px; color: #0f766e; font-family: ui-monospace, Consolas, monospace; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th { text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: .04em;
    color: #64748b; padding: 8px 10px; border-bottom: 1px solid #e2e8f0; }
  td { padding: 8px 10px; border-bottom: 1px solid #f1f5f9; }
  td.mono { font-family: ui-monospace, Consolas, monospace; }
  .badge {
    display: inline-block; font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 999px;
  }
  .badge.custom { background: #dcfce7; color: #166534; }
  .badge.auto { background: #f1f5f9; color: #475569; }
  footer { text-align: center; font-size: 12px; color: #94a3b8; padding: 18px; }
</style></head><body>
<header><h1>MSPRetro &mdash; Server Admin</h1><span>Profile pictures</span></header>
<main>
  <div class="card">
    <h2>Set custom picture</h2>
    <p class="desc">JPG, PNG or GIF. Replaces the automatic game photo for one actor.
    GIFs display as a still frame in-game. Reverting restores automatic photos.</p>
    <div class="grid">
      <img id="prev" alt="current photo">
      <div class="fields">
        <label for="actor">Actor ID</label>
        <input type="text" id="actor" placeholder="actor id"><br>
        <input type="file" id="file" accept=".jpg,.jpeg,.png,.gif"><br>
        <button class="btn primary" onclick="go()">Upload</button>
        <button class="btn secondary" onclick="revert()">Revert to auto</button>
        <button class="btn secondary" onclick="refresh()">Refresh preview</button>
        <p id="msg"></p>
      </div>
    </div>
  </div>
  <div class="card">
    <h2>Accounts</h2>
    <p class="desc">Custom pictures currently stored on this server.</p>
    <table><thead><tr><th>Username</th><th>Actor ID</th><th>Photo source</th></tr></thead>
    <tbody id="rows"><tr><td colspan="3">Loading&hellip;</td></tr></tbody></table>
  </div>
</main>
<footer>MSPRetro private server &middot; local administration</footer>
<script>
function snapUrl() {
  const id = parseInt(document.getElementById('actor').value, 10) || 0;
  const p = [Math.floor(id/1e9), Math.floor(id/1e6)%1000, Math.floor(id/1e3)%1000, id%1000];
  return '/MSP_alpha_moviestar_' + p.join('_') + '.jpg?v=' + Date.now();
}
function refresh() { document.getElementById('prev').src = snapUrl(); }
async function go() {
  const a = document.getElementById('actor').value;
  const f = document.getElementById('file').files[0];
  if (!f) { document.getElementById('msg').textContent = 'No file selected.'; return; }
  const r = await fetch('/pfp-upload?actorId=' + encodeURIComponent(a), { method: 'POST', body: f });
  document.getElementById('msg').textContent = await r.text();
  refresh(); loadRows();
}
async function revert() {
  const a = document.getElementById('actor').value;
  const r = await fetch('/pfp-upload?actorId=' + encodeURIComponent(a) + '&revert=1', { method: 'POST' });
  document.getElementById('msg').textContent = await r.text();
  refresh(); loadRows();
}
async function loadRows() {
  try {
    const r = await fetch('/pfp-list');
    const rows = await r.json();
    const tb = document.getElementById('rows');
    if (!rows.length) { tb.innerHTML = '<tr><td colspan="3">No accounts with custom pictures.</td></tr>'; return; }
    tb.innerHTML = rows.map(function(x) {
      return '<tr><td>' + x.u + '</td><td class="mono">' + x.a + '</td>' +
        '<td><span class="badge ' + (x.c ? 'custom' : 'auto') + '">' + (x.c ? 'custom' : 'auto') + '</span></td></tr>';
    }).join('');
  } catch (e) { document.getElementById('rows').innerHTML = '<tr><td colspan="3">Unavailable.</td></tr>'; }
}
refresh(); loadRows();
</script></div></body></html>`);
});

app.get(['/pfp-list', '/assets/pfp-list'], async (req, res) => {
  try {
    const db = require('./database');
    const docs = await db.listHighscoreActors();
    const rows = [];
    for (const d of docs.slice(0, 200)) {
      rows.push({ u: d.username, a: d.actorId, c: await db.isCustomSnapshot(d.actorId, 'moviestar') });
    }
    return res.status(200).json(rows);
  } catch (e) {
    return res.status(500).json([]);
  }
});
app.post(['/pfp-upload', '/assets/pfp-upload'], express.raw({ type: '*/*', limit: '5mb' }), async (req, res, next) => {


  try {
    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!req.query.revert && await guards.uploadStoreFull(body.length)) {
      console.log(`[UPLOAD-GUARD] custom picture refused, ${guards.uploadStoreMessage()}`);
      return res.status(507).send(`Upload refused: ${guards.uploadStoreMessage()}.`);
    }
  } catch (e) {
    console.log(`[UPLOAD-GUARD] custom picture check failed (${e && e.message}) - allowing`);
  }
  return next();
}, async (req, res) => {  try {
    const db = require('./database');
    const actorId = Number(req.query.actorId);
    if (!Number.isFinite(actorId) || actorId <= 0) return res.status(400).send('Bad actorId');
    if (req.query.revert) {
      await db.deleteSnapshot(actorId, 'moviestar');
      console.log(`[SNAPSHOT] custom reverted actor=${actorId}`);
      return res.status(200).send('Reverted - next game photo will stick again.');
    }
    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const isImg = body.length > 100 && (
      (body[0] === 0xFF && body[1] === 0xD8) ||
      (body[0] === 0x89 && body[1] === 0x50) ||
      (body[0] === 0x47 && body[1] === 0x49));
    if (!isImg) return res.status(400).send('Not a JPG/PNG/GIF.');
    await db.saveSnapshot(actorId, 'moviestar', 'custom', body);
    console.log(`[SNAPSHOT] custom upload actor=${actorId} bytes=${body.length} stored`);
    return res.status(200).send('Custom picture set. Reopen the profile to see it.');
  } catch (e) {
    console.log(`[SNAPSHOT] custom upload failed: ${e && e.message}`);
    return res.status(500).send('Upload failed.');
  }
});


app.get(/^\/marketing\/sponsoredCharacters\/\d+\/faceSnap\.png$/i, (req, res) => {
  res.status(200).type('image/png').sendFile(path.join(__dirname, '..', 'public', 'img', 'snapshot_placeholder.png'));
});


app.all('*', (req, res) => {
  const entry = {
    time: new Date().toISOString(),
    method: req.method,
    url: req.originalUrl,
    query: req.query,
    headers: req.headers,
    body: Buffer.isBuffer(req.body) ? req.body.toString('base64') : req.body,
  };

  fs.appendFile(LOG_FILE, JSON.stringify(entry) + '\n', () => {});




  if (/\.(swf|png|jpe?g|gif|bmp|json|jsonc|txt|xml|dbswf|mp3|mp4|flv|f4v)$/i.test(req.path)) {
    console.log(`[MISSING] ${req.method} ${req.originalUrl}`);
    return res.status(404).type('text/plain').send('not found');
  }

  console.log(`[UNHANDLED] ${req.method} ${req.originalUrl}`);

  res.status(200).json({ status: 'stub', message: 'not yet implemented', path: req.originalUrl });
});


console.log(`[CONFIG] bind mode ${config.bindMode} -> ${config.bindHosts().join(', ')}`);
if (config.hasBaseUrl) {
  console.log(`[CONFIG] public base URL ${config.baseUrl} - every absolute URL this server`
    + ` emits (AppSettings, snapshot/blob hosts, buyUrl) and the RTMP/XMPP host fields`
    + ` name that host instead of the request's own.`);
} else {
  console.log('[CONFIG] no public base URL set - absolute URLs are built from each request\'s'
    + ' own Host header and the socket host fields stay "localhost", exactly as before.'
    + ' Set MSP2016_BASE_URL (or "baseUrl" in msp-server.config.json) for a shared server.');
}
if (config.sourceFile) console.log(`[CONFIG] settings file: ${config.sourceFile}`);
if (config.isPublicBind && !config.hasBaseUrl) {





  console.warn('[CONFIG] WARNING: public bind without a public base URL. Remote players will be');
  console.warn('[CONFIG] told to open their OWN machine for RTMP and XMPP ("localhost"), so chat');
  console.warn('[CONFIG] rooms and message delivery cannot connect. Set MSP2016_BASE_URL to the');
  console.warn('[CONFIG] host those players reach this server on.');
}
console.log(config.trustProxy
  ? `[CONFIG] requests are attributed to the address the chain in X-Forwarded-For resolves to`
    + ` (MSP2016_TRUST_PROXY=${config.trustProxyMode}) - the gateway rate limit and the access`
    + ` log keep working per player behind the proxy.`
  : '[CONFIG] requests are attributed to their socket address. Behind a reverse proxy that makes'
    + ' every player share one address, which collapses the gateway rate limit into a single'
    + ' shared bucket - set MSP2016_TRUST_PROXY=loopback (or the proxy\'s subnet) there.');

if (config.isPublicBind) {
  console.warn('==============================================================');
  console.warn('WARNING: this server is bound to a PUBLIC interface.');
  console.warn('Anyone who can reach these ports can play, and:');
  console.warn('  - registration is OPEN; there is no invite or approval gate,');
  console.warn('    only the per-address gateway rate limit;');
  console.warn('  - the two anchor accounts (Pixi Star, Zac Sky) still use');
  console.warn('    the default password "npc123", which is guessable;');
  console.warn('  - the client is unpatched Flash, so treat the box as part');
  console.warn('    of the game surface, not as a trusted host.');
  console.warn('Change the anchor passwords before leaving it up, and keep');
  console.warn('MongoDB bound to 127.0.0.1 - it holds every ticket.');
  if (config.rateLimitEnabled && !config.trustProxy) {
    console.warn('If a proxy fronts this server, set MSP2016_TRUST_PROXY too - see the');
    console.warn('[CONFIG] line above about the shared rate-limit bucket.');
  }
  console.warn('==============================================================');
}




{
  const url = process.env.MONGO_URL || 'mongodb://127.0.0.1:27017/msp2016';
  const host = (url.match(/\/\/([^/?]+)/) || ['', ''])[1].split(',')[0].split(':')[0];
  if (!/^(127\.0\.0\.1|localhost|::1)$/.test(host)) {
    console.warn(`[CONFIG] MONGO_URL points at "${host}". MongoDB must stay on 127.0.0.1 -`
      + ' it holds every account and session ticket and has no authentication here.');
  }
}

listenOn(() => app, PORT, 'http', () => {
  console.log(`MSP private server listening on port ${PORT} (${config.bindHosts().join(', ')})`);
  console.log(`Serving assets from /public/assets`);
  console.log(`Unmatched requests are logged to ${LOG_FILE}`);
});




require('./xmpp-server').startXmppServer(config.xmppPort);





require('./comserv').startChatServer({ port: config.rtmpPort });






require('./policy-server').startPolicyServer({
  port: config.policyPort,
  hosts: config.bindHosts(),
});


listenOn(() => app, config.gatewayPort, 'http (client dev endpoint)', (host) => {
  console.log(`Also listening on port ${config.gatewayPort} on ${host}`
    + ` (the client's compiled-in local dev endpoint)`);
});


const https = require('https');
const selfsigned = require('selfsigned');
const { X509Certificate } = require('crypto');
const CERT_DIR = path.join(__dirname, 'certs');
const CERT_PATH = path.join(CERT_DIR, 'cert.pem');
const KEY_PATH = path.join(CERT_DIR, 'key.pem');






const HTTPS_HOSTNAMES = [
  'moviestarplanet.local',
  'localhost',
  'upload.alpha.moviestarplanet.com',
  'cdn.alpha.moviestarplanet.com',
];

function certificateCovers(pem, hostnames) {
  try {
    const names = new X509Certificate(pem).subjectAltName || '';
    return hostnames.filter((hostname) => !names.includes('DNS:' + hostname));
  } catch {
    return hostnames;
  }
}

function certificateCoversGameHosts(pem) {
  return certificateCovers(pem, HTTPS_HOSTNAMES).length === 0;
}




function isSelfSigned(pem) {
  try {
    const certificate = new X509Certificate(pem);
    return certificate.subject === certificate.issuer;
  } catch {
    return false;
  }
}

let certPem;
let keyPem;
let certSource = 'the self-signed certificate';

function loadOperatorCert(label, certFile, keyFile) {
  try {
    certPem = fs.readFileSync(certFile, 'utf-8');
    keyPem = fs.readFileSync(keyFile, 'utf-8');
    new X509Certificate(certPem);
    certSource = `the ${label} certificate`;
    console.log(`[TLS] serving 443 from the ${label} certificate at ${certFile}`);
    return true;
  } catch (e) {
    console.warn(`[TLS] ${label} certificate pair (${certFile} / ${keyFile}) unusable: ${e && e.message}`);
    console.warn('[TLS] 443 falls back to the self-signed certificate in server/certs.');
    return false;
  }
}

const existingCert = fs.existsSync(CERT_PATH) ? fs.readFileSync(CERT_PATH, 'utf-8') : null;
const existingKey = fs.existsSync(KEY_PATH) ? fs.readFileSync(KEY_PATH, 'utf-8') : null;

if (config.tlsCertFile && config.tlsKeyFile) {
  if (!loadOperatorCert('configured', config.tlsCertFile, config.tlsKeyFile)) {
    certPem = keyPem = null;
  }
} else if (config.tlsCertFile || config.tlsKeyFile) {
  console.warn('[TLS] MSP2016_TLS_CERT and MSP2016_TLS_KEY must both be set - using the self-signed certificate.');
}

if (!certPem) {
  if (existingCert && existingKey && !isSelfSigned(existingCert)) {




    certPem = existingCert;
    keyPem = existingKey;
    certSource = 'a CA-issued certificate';
    const missing = certificateCovers(certPem, HTTPS_HOSTNAMES);
    console.log(`[TLS] serving 443 from the CA-issued certificate at ${CERT_PATH}`);
    if (missing.length) {
      console.warn(`[TLS]   it does not cover ${missing.join(', ')} - those https URLs will fail`);
      console.warn('[TLS]   for any player that asks for them by that name.');
    }
  } else if (existingCert && existingKey && certificateCoversGameHosts(existingCert)) {
    certPem = existingCert;
    keyPem = existingKey;
    certSource = 'the cached self-signed certificate';



    let fingerprint = '';
    try { fingerprint = new X509Certificate(certPem).fingerprint; } catch {}
    console.log(`[TLS] reusing the cached self-signed certificate at ${CERT_PATH}`);
    console.log(`[TLS]   SHA-256 ${fingerprint}`);
    console.log(`[TLS]   copy cert.pem (never key.pem) to a player machine to trust it once.`);
  } else if (existingCert && !isSelfSigned(existingCert)) {


    console.error('[TLS] server/certs/cert.pem is CA-issued but its private key is not usable.');
    console.error('[TLS] point MSP2016_TLS_CERT and MSP2016_TLS_KEY at the pair; refusing to overwrite it.');
  } else {
    const extra = config.extraCertHostnames();
    const altNames = [
      ...new Set([...HTTPS_HOSTNAMES, ...extra]),
    ].map((value) => ({ type: 2, value }));
    altNames.push({ type: 7, ip: '127.0.0.1' }, { type: 7, ip: '::1' });
    const pems = selfsigned.generate([{ name: 'commonName', value: 'upload.alpha.moviestarplanet.com' }], {
      days: 3650,
      keySize: 2048,
      extensions: [{ name: 'subjectAltName', altNames }],
    });
    fs.mkdirSync(CERT_DIR, { recursive: true });
    fs.writeFileSync(CERT_PATH, pems.cert);
    fs.writeFileSync(KEY_PATH, pems.private);
    certPem = pems.cert;
    keyPem = pems.private;
    certSource = 'a freshly generated self-signed certificate';
    console.log(`Generated a self-signed certificate covering ${altNames.filter((a) => a.type === 2).map((a) => a.value).join(', ')} - saved to server/certs/`);
    console.log('You will need to trust it once: visit https://upload.alpha.moviestarplanet.com');
    console.log('URL directly in the browser and click through the warning.');
    console.log('For a server other people connect to, a real certificate is the better answer:');
    console.log('set MSP2016_TLS_CERT and MSP2016_TLS_KEY to a PEM pair and restart.');
  }
}




if (certPem && config.usesTls && certificateCovers(certPem, [config.publicHost]).length) {
  console.warn(`[TLS] the certificate in use does not cover "${config.publicHost}", the host the base URL`
    + ` names. Ask the authority for that name, add it with MSP2016_CERT_HOSTNAMES before the next`
    + ` self-signed certificate is generated, or set the base URL to http:// and let 443 serve only`
    + ` the names the client was built with.`);
}

if (certPem) listenOn(() => https.createServer({ key: keyPem, cert: certPem }, app),
  config.httpsPort, 'https', (host) => {
    console.log(`Also listening on port ${config.httpsPort} on ${host}`
      + ` (HTTPS, ${certSource})`);
  });
