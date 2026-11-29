











const config = require('./config');










async function uploadStoreFull(incomingBytes = 0) {
  if (!config.uploadGuardEnabled) return false;
  try {
    const db = require('./database');
    const used = await db.uploadStoreBytes();
    return used + Number(incomingBytes || 0) >= config.maxUploadBytes;
  } catch (e) {
    console.log(`[UPLOAD-GUARD] store size unknown (${e && e.message}) - allowing the upload`);
    return false;
  }
}

 
function uploadStoreMessage() {
  const mb = (config.maxUploadBytes / (1024 * 1024)).toFixed(0);
  return `upload store is full (${mb} MB cap, MSP2016_MAX_UPLOAD_MB)`;
}










const buckets = new Map();
const CLEAN_EVERY_MS = 60000;
let lastClean = 0;
 
const MAX_TRACKED = 20000;





function consume(map, key, perMinute, burst, now) {
  if (now - lastClean > CLEAN_EVERY_MS) {
    lastClean = now;
    sweepStale(now);
  }
  const capacity = perMinute + burst;
  let b = map.get(key);
  if (!b) {
    if (map.size >= MAX_TRACKED) {


      const bySeen = [...map.entries()].sort((x, y) => x[1].at - y[1].at);
      for (const [stale] of bySeen.slice(0, Math.floor(MAX_TRACKED / 2))) map.delete(stale);
    }
    b = { tokens: capacity, at: now };
    map.set(key, b);
  }
  const perMs = perMinute / 60000;
  b.tokens = Math.min(capacity, b.tokens + (now - b.at) * perMs);
  b.at = now;
  if (b.tokens >= 1) {
    b.tokens -= 1;
    return 0;
  }
  return Math.max(1, Math.ceil((1 - b.tokens) / perMs / 1000));
}


function sweepStale(now) {
  for (const map of [buckets, adminBuckets]) {
    for (const [key, b] of map) if (now - b.at > 120000) map.delete(key);
  }
}





function gatewayRequestAllowed(ip) {
  if (!config.rateLimitEnabled) return 0;
  return consume(buckets, ip || 'unknown', config.gatewayRatePerMinute, config.gatewayRateBurst, Date.now());
}






const adminBuckets = new Map();

function adminLoginAllowed(ip) {
  if (!(config.adminLoginRatePerMinute > 0)) return 0;
  return consume(adminBuckets, ip || 'unknown', config.adminLoginRatePerMinute, 0, Date.now());
}

module.exports = {
  uploadStoreFull,
  uploadStoreMessage,
  gatewayRequestAllowed,
  adminLoginAllowed,

  _buckets: buckets,
  _adminBuckets: adminBuckets,
};
