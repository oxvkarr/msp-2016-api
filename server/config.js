



























const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

function configFileCandidates() {
  const explicit = process.env.MSP2016_CONFIG;
  if (explicit) return [path.resolve(ROOT, explicit)];
  return [
    path.join(ROOT, 'msp2016.config.json'),
    path.join(ROOT, 'config', 'msp2016.config.json'),
  ];
}

function readConfigFile() {
  for (const file of configFileCandidates()) {
    if (!fs.existsSync(file)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf-8'));
      if (parsed && typeof parsed === 'object') {
        return { file, values: parsed };
      }
      console.log(`[CONFIG] ${file} is not a JSON object - ignoring it`);
    } catch (e) {
      console.log(`[CONFIG] could not read ${file} (${e.message}) - falling back to defaults`);
    }
  }
  return { file: null, values: {} };
}

const loaded = readConfigFile();

 
function setting(envName, fileKey, fallback) {
  const fromEnv = process.env[envName];
  if (fromEnv !== undefined && fromEnv !== '') return fromEnv;
  const fromFile = loaded.values[fileKey];
  if (fromFile !== undefined && fromFile !== null && fromFile !== '') return String(fromFile);
  return fallback;
}

 
function byteSetting(envName, fileKey, defaultMb) {
  const raw = setting(envName, fileKey, defaultMb);
  const mb = Number(raw);
  if (!Number.isFinite(mb) || mb <= 0) return 0;
  return Math.round(mb * 1024 * 1024);
}

function intSetting(envName, fileKey, fallback) {
  const n = Number(setting(envName, fileKey, fallback));
  return Number.isFinite(n) ? n : fallback;
}

const rawBase = String(setting('MSP2016_BASE_URL', 'baseUrl', '')).trim().replace(/\/+$/, '');
let parsedBase = null;
if (rawBase) {
  try {
    parsedBase = new URL(rawBase);
    if (!/^https?:$/.test(parsedBase.protocol)) parsedBase = null;
  } catch (e) {
    console.log(`[CONFIG] MSP2016_BASE_URL "${rawBase}" is not a valid http(s) URL - ignoring it`);
    parsedBase = null;
  }
}







function originFor(req) {
  if (parsedBase) return rawBase;
  return `${req.protocol}://${req.get('host')}`;
}








function socketHostFor(req) {
  if (parsedBase) return parsedBase.hostname;




  return 'localhost';
}

const bindMode = String(setting('MSP2016_BIND', 'bind', 'all')).trim().toLowerCase();



















const LOOPBACK_HOSTS = ['127.0.0.1', '::1'];

function bindHosts() {
  if (bindMode === 'all' || bindMode === '*' || bindMode === '0.0.0.0' || bindMode === 'public') {
    return ['0.0.0.0', '::1'];
  }
  if (bindMode === 'all-ipv6' || bindMode === '::') {
    return ['::'];
  }
  if (bindMode && bindMode !== 'loopback' && bindMode !== 'localhost') {



    const asked = bindMode.split(',').map((s) => s.trim()).filter(Boolean);
    const out = [...asked];
    for (const h of LOOPBACK_HOSTS) if (!out.includes(h)) out.push(h);
    return out;
  }
  return LOOPBACK_HOSTS;
}

const isPublicBind = bindHosts().some((h) => !LOOPBACK_HOSTS.includes(h));
























const trustProxyMode = String(setting('MSP2016_TRUST_PROXY', 'trustProxy', '')).trim().toLowerCase();

function trustProxyValue() {
  if (!trustProxyMode || ['off', 'false', 'none', '0', 'direct'].includes(trustProxyMode)) return false;
  if (['true', '1', 'all', 'yes'].includes(trustProxyMode)) return true;
  if (['loopback', 'linklocal', 'uniquelocal'].includes(trustProxyMode)) return trustProxyMode;
  const hops = Number(trustProxyMode);
  if (Number.isFinite(hops) && hops >= 1 && Number.isInteger(hops)) return hops;
  if (/^[0-9a-f:.]+(\/\d+)?(,\s*[0-9a-f:.]+(\/\d+)?)*$/i.test(trustProxyMode)) return trustProxyMode;
  console.log(`[CONFIG] MSP2016_TRUST_PROXY "${trustProxyMode}" is not a recognised value`
    + ' - requests will be attributed to their socket address');
  return false;
}

const trustProxy = trustProxyValue();

const config = {
 
  sourceFile: loaded.file,
  sourceKey: 'MSP2016_BASE_URL / baseUrl',

 
  baseUrl: parsedBase ? rawBase : '',
  hasBaseUrl: !!parsedBase,

 
  publicHost: parsedBase ? parsedBase.hostname : '',
  usesTls: !!parsedBase && parsedBase.protocol === 'https:',
  publicPort: parsedBase && parsedBase.port ? Number(parsedBase.port) : null,

  originFor,
  socketHostFor,

 
  xmppHostPortFor(req) {
    return `${socketHostFor(req)}:${intSetting('XMPP_PORT', 'xmppPort', 5222)}`;
  },

  bindMode: bindMode || 'loopback',
  bindHosts,
  isPublicBind,

 
  trustProxy,
  trustProxyMode,

  policyPort: intSetting('MSP2016_POLICY_PORT', 'policyPort', 843),
  rtmpPort: intSetting('MSP2016_RTMP_PORT', 'rtmpPort', 1935),
  xmppPort: intSetting('XMPP_PORT', 'xmppPort', 5222),
  gatewayPort: intSetting('MSP2016_DEV_PORT', 'gatewayPort', 1600),
  httpPort: intSetting('MSP_PORT', 'httpPort', intSetting('PORT', 'httpPort', 80)),
  httpsPort: intSetting('MSP2016_HTTPS_PORT', 'httpsPort', 443),

 
  extraCertHostnames() {
    const out = [];
    const fromEnv = String(setting('MSP2016_CERT_HOSTNAMES', 'certHostnames', '')).trim();
    for (const name of fromEnv.split(',')) {
      const t = name.trim();
      if (t) out.push(t);
    }



    return out;
  },












  tlsCertFile: (() => {
    const v = String(setting('MSP2016_TLS_CERT', 'tlsCert', '')).trim();
    return v ? path.resolve(ROOT, v) : '';
  })(),
  tlsKeyFile: (() => {
    const v = String(setting('MSP2016_TLS_KEY', 'tlsKey', '')).trim();
    return v ? path.resolve(ROOT, v) : '';
  })(),


 
  maxUploadBytes: byteSetting('MSP2016_MAX_UPLOAD_MB', 'maxUploadMb', 2048),
  uploadGuardEnabled: byteSetting('MSP2016_MAX_UPLOAD_MB', 'maxUploadMb', 2048) > 0,
 
  gatewayRatePerMinute: intSetting('MSP2016_GATEWAY_RATE_PER_MIN', 'gatewayRatePerMinute', 1200),
  gatewayRateBurst: intSetting('MSP2016_GATEWAY_RATE_BURST', 'gatewayRateBurst', 600),
 
  adminLoginRatePerMinute: intSetting('MSP2016_ADMIN_LOGIN_RATE_PER_MIN', 'adminLoginRatePerMinute', 10),
  get rateLimitEnabled() {
    return config.gatewayRatePerMinute > 0;
  },
};

module.exports = config;
