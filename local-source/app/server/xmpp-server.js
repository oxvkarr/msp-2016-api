















const net = require('net');
const crypto = require('crypto');
const db = require('./database');

const POLICY_XML = `<?xml version="1.0"?>
<!DOCTYPE cross-domain-policy SYSTEM "http://www.adobe.com/xml/dtds/cross-domain-policy.dtd">
<cross-domain-policy>
  <allow-access-from domain="*" to-ports="*"/>
</cross-domain-policy>\0`;

const DOMAIN = 'localhost';
const STREAM_NS = 'http://etherx.jabber.org/streams';
const SASL_NS = 'urn:ietf:params:xml:ns:xmpp-sasl';
const BIND_NS = 'urn:ietf:params:xml:ns:xmpp-bind';
const SESSION_NS = 'urn:ietf:params:xml:ns:xmpp-session';
const ROSTER_NS = 'jabber:iq:roster';

 
const actorConnections = new Map();
 
const actorPresence = new Map();


const friendListParsed = new Set();
 
const FRIEND_LIST_PARSE_DELAYS = [1500, 6000];
 
const pendingNotes = new Map();
const NOTE_QUEUE_TTL_MS = 30 * 60 * 1000;
const NOTE_QUEUE_MAX = 25;

let server = null;
 
let servers = [];
let boundPort = null;
const sid = () => crypto.randomBytes(8).toString('hex');

function escapeXml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function unescapeXml(value) {
  return String(value == null ? '' : value)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&amp;/g, '&');
}






function parseAttributes(source) {
  const attrs = Object.create(null);
  const re = /([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
  let m;
  while ((m = re.exec(source)) !== null) {
    attrs[m[1]] = unescapeXml(m[3] !== undefined ? m[3] : m[4]);
  }
  return attrs;
}

function localName(qname) {
  const i = qname.indexOf(':');
  return i >= 0 ? qname.slice(i + 1) : qname;
}

 
function parseElement(source) {
  let pos = 0;
  function readTag() {

    const start = pos + 1;
    let i = start;
    let quote = null;
    for (; i < source.length; i++) {
      const ch = source[i];
      if (quote) {
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        break;
      }
    }
    if (i >= source.length) throw new Error('unterminated tag');
    const raw = source.slice(start, i);
    pos = i + 1;
    return raw;
  }

  function parseNode() {
    if (source[pos] !== '<') throw new Error('expected element');
    const raw = readTag();
    const selfClosing = raw.endsWith('/');
    const inner = selfClosing ? raw.slice(0, -1) : raw;
    const space = inner.search(/\s/);
    const qname = space === -1 ? inner : inner.slice(0, space);
    const node = {
      name: localName(qname),
      qname,
      attrs: space === -1 ? Object.create(null) : parseAttributes(inner.slice(space)),
      children: [],
      text: '',
    };
    if (selfClosing) return node;
    while (pos < source.length) {
      if (source.startsWith('</', pos)) {
        pos += 2;
        readTag();
        return node;
      }
      if (source.startsWith('<!--', pos)) {
        const end = source.indexOf('-->', pos);
        pos = end === -1 ? source.length : end + 3;
        continue;
      }
      if (source.startsWith('<![CDATA[', pos)) {
        const end = source.indexOf(']]>', pos);
        node.text += source.slice(pos + 9, end === -1 ? source.length : end);
        pos = end === -1 ? source.length : end + 3;
        continue;
      }
      if (source[pos] === '<') {
        node.children.push(parseNode());
      } else {
        const next = source.indexOf('<', pos);
        node.text += source.slice(pos, next === -1 ? source.length : next);
        pos = next === -1 ? source.length : next;
      }
    }
    return node;
  }

  return parseNode();
}

function child(node, name) {
  return node.children.find((c) => c.name === name) || null;
}

function childText(node, name) {
  const c = child(node, name);
  return c ? c.text.trim() : null;
}

function childNS(node) {
  return (node && node.attrs && node.attrs.xmlns) || '';
}





function takeElement(str) {
  let depth = 0;
  let start = -1;
  let i = 0;
  while (i < str.length) {
    const lt = str.indexOf('<', i);
    if (lt === -1) return null;
    if (str.startsWith('<!--', lt)) {
      const end = str.indexOf('-->', lt);
      if (end === -1) return null;
      i = end + 3;
      continue;
    }
    if (str.startsWith('<?', lt)) {
      const end = str.indexOf('?>', lt);
      if (end === -1) return null;
      i = end + 2;
      continue;
    }
    if (str.startsWith('<![CDATA[', lt)) {
      const end = str.indexOf(']]>', lt);
      if (end === -1) return null;
      i = end + 3;
      continue;
    }
    let j = lt + 1;
    let quote = null;
    for (; j < str.length; j++) {
      const ch = str[j];
      if (quote) {
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        break;
      }
    }
    if (j >= str.length) return null;
    const raw = str.slice(lt + 1, j);
    if (raw.startsWith('/')) {
      depth -= 1;
      if (depth === 0 && start >= 0) {
        return { element: str.slice(start, j + 1), rest: str.slice(j + 1) };
      }
    } else if (!raw.endsWith('/')) {
      if (depth === 0) start = lt;
      depth += 1;
    } else {
      if (depth === 0) {
        return { element: str.slice(lt, j + 1), rest: str.slice(j + 1) };
      }
    }
    i = j + 1;
  }
  return null;
}



function write(conn, payload) {
  if (conn.closed) return;
  try {
    conn.socket.write(payload + '\0');
  } catch (e) {
    conn.closed = true;
  }
}

function fullJid(conn) {
  return `${conn.jidNode || `us.${conn.actorId}`}@${DOMAIN}/${conn.resource || 'xiff'}`;
}

function streamHeader() {
  return `<?xml version="1.0" encoding="UTF-8"?><stream:stream xmlns="jabber:client" xmlns:stream="${STREAM_NS}" from="${DOMAIN}" id="${sid()}" xml:lang="en" version="1.0">`;
}

function sendFeatures(conn) {
  if (conn.authenticated) {
    write(conn, `${streamHeader()}<stream:features><bind xmlns="${BIND_NS}"/><session xmlns="${SESSION_NS}"/></stream:features>`);
  } else {
    write(conn, `${streamHeader()}<stream:features><mechanisms xmlns="${SASL_NS}"><mechanism>PLAIN</mechanism></mechanisms></stream:features>`);
  }
}

function iqResult(iq, inner) {
  const id = iq.attrs.id ? ` id="${escapeXml(iq.attrs.id)}"` : '';
  return `<iq type="result"${id}>${inner || ''}</iq>`;
}

function actorIdFromNode(node) {
  if (!node) return null;
  const tail = String(node).split('.').pop();
  const n = Number(tail);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function actorIdFromJid(jid) {
  if (!jid) return null;
  const at = String(jid).indexOf('@');
  return actorIdFromNode(at >= 0 ? String(jid).slice(0, at) : String(jid));
}

async function authenticate(conn, node) {
  const payload = Buffer.from((node.text || '').trim(), 'base64').toString('utf8');
  const parts = payload.split('\u0000');
  const jid = parts[0] || '';
  const nodeName = parts[1] || '';
  const password = parts[2] || '';
  const actorId = actorIdFromNode(nodeName) || actorIdFromJid(jid);

  const candidates = [];
  const push = (v) => { if (v && !candidates.includes(v)) candidates.push(v); };
  push(password);
  try { push(Buffer.from(password, 'base64').toString('utf8')); } catch (e) {}
  try { push(Buffer.from(Buffer.from(password, 'base64').toString('utf8'), 'base64').toString('utf8')); } catch (e) {}
  try { push(decodeURIComponent(password)); } catch (e) {}

  let ticketActor = null;
  for (const candidate of candidates) {
    ticketActor = await db.findActorIdByTicket(candidate);
    if (ticketActor) break;
  }
  if (!ticketActor) {
    console.log(`[XMPP] auth failed: no ticket match (node=${nodeName || jid}, tries=${candidates.length})`);
    return null;
  }
  if (actorId && Number(ticketActor) !== Number(actorId)) {
    console.log(`[XMPP] auth failed: ticket actor ${ticketActor} != jid actor ${actorId}`);
    return null;
  }
  return Number(ticketActor);
}

function buildPresence(conn, type) {
  const p = conn.presence;
  let out = `<presence from="${escapeXml(fullJid(conn))}"`;
  if (type) out += ` type="${escapeXml(type)}"`;
  if (p.client) out += ` client="${escapeXml(p.client)}"`;
  out += '>';
  if (type !== 'unavailable') {
    if (p.show) out += `<show>${escapeXml(p.show)}</show>`;
    if (p.status) out += `<status>${escapeXml(p.status)}</status>`;
    if (p.priority != null) out += `<priority>${escapeXml(p.priority)}</priority>`;
  }
  return out + '</presence>';
}










function deliverPresence(target, actorId, xml, state) {
  if (!target.loggedIn) return false;




  if (state === 'online' && !friendListParsed.has(Number(target.actorId))) return false;
  const id = Number(actorId);
  if (target.toldPresence.get(id) === state) return false;
  target.toldPresence.set(id, state);
  write(target, xml);
  return true;
}

function presenceForActor(actorId, type) {
  const conns = actorConnections.get(Number(actorId));
  if (!conns || conns.size === 0) return null;
  for (const conn of conns) {
    if (conn.loggedIn && conn.hasPresence) return buildPresence(conn, type);
  }
  return null;
}

 
async function onlineFriendsOf(actorId) {
  let ids = [];
  try {
    ids = await db.listFriends(actorId);
  } catch (e) {
    return [];
  }
  const out = [];
  for (const id of ids) {
    const friendId = Number(id);
    if (!Number.isFinite(friendId) || friendId === Number(actorId)) continue;
    const xml = presenceForActor(friendId);
    if (xml) out.push({ friendId, xml });
  }
  return out;
}








async function syncPresenceToConn(conn) {
  if (!conn.loggedIn) return 0;
  let sent = 0;
  for (const { friendId, xml } of await onlineFriendsOf(conn.actorId)) {
    if (deliverPresence(conn, friendId, xml, 'online')) sent += 1;
  }
  if (sent) console.log(`[XMPP] presence sync actor=${conn.actorId} announced=${sent}`);
  return sent;
}








function markFriendListParsed(actorId) {
  const id = Number(actorId);
  if (!Number.isFinite(id) || id <= 0) return;
  friendListParsed.add(id);


  db.markFriendListParsedForActor(id).catch(() => {});
  const flush = () => {
    const conns = actorConnections.get(id);
    if (!conns) return;
    for (const conn of conns) {
      if (!conn.loggedIn) continue;
      syncPresenceToConn(conn).catch(() => {});
      flushPendingNotes(id);
    }
  };
  flush();
  for (const delay of FRIEND_LIST_PARSE_DELAYS) setTimeout(flush, delay);
}








async function announceFriendship(actorId, otherId) {
  for (const [from, to] of [[actorId, otherId], [otherId, actorId]]) {
    const xml = presenceForActor(from);
    if (!xml) continue;
    const conns = actorConnections.get(Number(to));
    if (!conns) continue;
    for (const conn of conns) deliverPresence(conn, from, xml, 'online');
  }
}

 
async function forgetFriendship(actorId, otherId) {
  for (const [from, to] of [[actorId, otherId], [otherId, actorId]]) {
    const xml = presenceForActor(from, 'unavailable');
    if (!xml) continue;
    const conns = actorConnections.get(Number(to));
    if (!conns) continue;
    for (const conn of conns) deliverPresence(conn, from, xml, 'offline');
  }
}

async function broadcastPresence(actorId, xml, state) {
  let friendIds = [];
  try {
    friendIds = await db.listFriends(actorId);
  } catch (e) {
    return;
  }
  for (const rawId of friendIds) {
    const friendId = Number(rawId);
    if (!Number.isFinite(friendId) || friendId === Number(actorId)) continue;
    const conns = actorConnections.get(friendId);
    if (!conns) continue;
    for (const target of conns) deliverPresence(target, actorId, xml, state);
  }
}

async function handleInitialPresence(conn) {
  conn.lastBroadcast = presenceSnapshot(conn);
  actorPresence.set(conn.actorId, presenceSnapshot(conn));
  await broadcastPresence(conn.actorId, buildPresence(conn, null), 'online');
  await syncPresenceToConn(conn);
}







function presenceSnapshot(conn) {
  const p = conn.presence;
  return { client: p.client, show: p.show, status: p.status, priority: p.priority };
}

async function handlePresenceGone(conn) {
  conn.hasPresence = false;
  const conns = actorConnections.get(conn.actorId);
  const stillOnline = conns ? Array.from(conns).some((c) => c !== conn && c.loggedIn && c.hasPresence) : false;
  if (!stillOnline) {
    actorPresence.delete(conn.actorId);
    await broadcastPresence(conn.actorId, buildPresence(conn, 'unavailable'), 'offline');
  }
}

async function handlePresence(conn, node) {
  if (!conn.loggedIn) return;
  const type = node.attrs.type || null;
  conn.presence.client = node.attrs.client != null ? node.attrs.client : conn.presence.client;
  if (type) {
    if (type === 'unavailable') {
      await handlePresenceGone(conn);
      return;
    }

    return;
  }
  const show = childText(node, 'show');
  const status = childText(node, 'status');
  const priority = childText(node, 'priority');
  conn.presence.show = show || null;
  conn.presence.status = status != null ? status : conn.presence.status;
  conn.presence.priority = priority != null ? priority : conn.presence.priority;
  const first = !conn.hasPresence;
  conn.hasPresence = true;
  actorPresence.set(conn.actorId, { ...presenceSnapshot(conn), jid: fullJid(conn) });
  if (first) await handleInitialPresence(conn);
}

async function handleRosterGet(conn, iq) {
  let items = '';
  try {
    const friendIds = await db.listFriends(conn.actorId);
    for (const friendId of friendIds) {
      const account = await db.findAccountByActorId(friendId);
      const name = account ? account.username : '';
      items += `<item jid="us.${Number(friendId)}@${DOMAIN}" name="${escapeXml(name)}" subscription="both" ask="none"><group>Buddies</group></item>`;
    }
  } catch (e) {
    console.log(`[XMPP] roster error actor=${conn.actorId}: ${e && e.message}`);
  }
  write(conn, iqResult(iq, `<query xmlns="${ROSTER_NS}">${items}</query>`));



  syncPresenceToConn(conn).catch(() => {});
}

function handleBind(conn, iq, bindNode) {
  const requested = childText(bindNode, 'resource');
  const resource = String(requested || 'xiff').replace(/[^\w.-]/g, '') || 'xiff';
  conn.actorId = conn.actorId || conn.pendingActorId;
  conn.jidNode = `us.${conn.actorId}`;
  conn.resource = resource;
  write(conn, iqResult(iq, `<bind xmlns="${BIND_NS}"><jid>${escapeXml(fullJid(conn))}</jid></bind>`));
}

function handleSession(conn, iq) {
  write(conn, iqResult(iq, ''));
  if (conn.loggedIn) return;
  conn.loggedIn = true;
  registerConnection(conn);
  retireReplacedSockets(conn);




  friendListParsed.delete(conn.actorId);
  adoptParsedFriendList(conn);
  console.log(`[XMPP] login actor=${conn.actorId} jid=${fullJid(conn)}`);
}













function retireReplacedSockets(conn) {
  const conns = actorConnections.get(conn.actorId);
  if (!conns || conns.size < 2) return;
  for (const stale of Array.from(conns)) {
    if (stale === conn || !stale.loggedIn) continue;
    stale.cleanedUp = true;
    unregisterConnection(stale);
    closeSocket(stale);
    console.log(`[XMPP] actor=${conn.actorId} previous socket replaced by the new session`);
  }
}








function adoptParsedFriendList(conn) {
  db.wasFriendListParsedForActor(conn.actorId)
    .then((parsed) => {
      if (!parsed || conn.closed) return;
      markFriendListParsed(conn.actorId);
      console.log(`[XMPP] actor=${conn.actorId} rejoins a session whose buddy list is parsed - presence released`);
    })
    .catch(() => {});
}

function registerConnection(conn) {
  conn.closed = false;
  let set = actorConnections.get(conn.actorId);
  if (!set) {
    set = new Set();
    actorConnections.set(conn.actorId, set);
  }
  set.add(conn);
}

function unregisterConnection(conn) {
  const set = actorConnections.get(conn.actorId);
  if (set) {
    set.delete(conn);
    if (set.size === 0) actorConnections.delete(conn.actorId);
  }
}

function relayMessage(conn, node) {
  const to = node.attrs.to;
  const recipientId = actorIdFromJid(to);
  if (!recipientId) return;
  const body = childText(node, 'body');
  if (body == null) return;
  const id = node.attrs.id ? ` id="${escapeXml(node.attrs.id)}"` : '';
  const type = node.attrs.type ? ` type="${escapeXml(node.attrs.type)}"` : '';
  const stanza = `<message from="${escapeXml(fullJid(conn))}" to="${escapeXml(to)}"${type}${id}><body>${escapeXml(body)}</body></message>`;
  const targets = actorConnections.get(recipientId);
  let delivered = 0;
  if (targets) {
    for (const target of targets) {
      if (target.loggedIn) {
        write(target, stanza);
        delivered += 1;
      }
    }
  }



  const isNote = body.length >= 32 && /^[A-Za-z0-9+/=]+$/.test(body);
  if (delivered === 0) {
    console.log(`[XMPP] message dropped (recipient offline) actor=${recipientId} from=${conn.actorId}${isNote ? ' queued' : ''}`);
    if (isNote) queueNotificationBody(recipientId, body, actorIdFromJid(node.attrs.from) || conn.actorId);
    return;
  }


  console.log(`[XMPP] relayed ${isNote ? 'note' : 'text'} ${conn.actorId}->${recipientId} copies=${delivered} bytes=${body.length}`);
}

function handleIq(conn, iq) {
  const type = (iq.attrs.type || '').toLowerCase();
  if (type === 'result' || type === 'error') return;

  const bind = child(iq, 'bind');
  if (bind && childNS(bind) === BIND_NS) {
    if (!conn.authenticated) return;
    if (type === 'set') {
      conn.actorId = conn.actorId || conn.pendingActorId;
      handleBind(conn, iq, bind);
    }
    return;
  }
  const session = child(iq, 'session');
  if (session && childNS(session) === SESSION_NS) {
    if (!conn.authenticated) return;
    if (type === 'set') handleSession(conn, iq);
    return;
  }
  const query = child(iq, 'query');
  if (query && childNS(query) === ROSTER_NS && type === 'get') {
    handleRosterGet(conn, iq).catch((e) => console.log(`[XMPP] roster get failed: ${e && e.message}`));
    return;
  }


  if (query && childNS(query) === ROSTER_NS && type === 'set') {
    write(conn, iqResult(iq, ''));
    return;
  }

  if (type === 'get') {
    write(conn, iqResult(iq, ''));
  }
}

function handleElement(conn, element) {
  let node;
  try {
    node = parseElement(element);
  } catch (e) {
    console.log(`[XMPP] bad stanza: ${e && e.message}`);
    return;
  }

  if (node.name === 'stream') {


    sendFeatures(conn);
    return;
  }

  switch (node.name) {
    case 'auth': {
      if (!conn.authenticated) {
        authenticate(conn, node)
          .then((actorId) => {
            if (!actorId) {
              write(conn, `<failure xmlns="${SASL_NS}"><not-authorized/></failure>`);
              setTimeout(() => closeSocket(conn), 150);
              return;
            }
            conn.authenticated = true;
            conn.pendingActorId = actorId;
            conn.actorId = null;
            write(conn, `<success xmlns="${SASL_NS}"/>`);
          })
          .catch((e) => console.log(`[XMPP] auth error: ${e && e.message}`));
      }
      return;
    }
    case 'success':
    case 'challenge':
    case 'failure':
      return;
    case 'iq':
      handleIq(conn, node);
      return;
    case 'presence':
      handlePresence(conn, node).catch((e) => console.log(`[XMPP] presence error: ${e && e.message}`));
      return;
    case 'message':
      relayMessage(conn, node);
      return;
    case 'close':
      closeSocket(conn);
      return;
    default:
      return;
  }
}

function onData(conn, chunk) {
  conn.buffer += chunk.toString('utf8');

  if (!conn.opened && conn.buffer.includes('policy-file-request')) {
    try { conn.socket.write(POLICY_XML); } catch (e) {}
    conn.buffer = '';
    closeSocket(conn);
    return;
  }


  conn.buffer = conn.buffer.replace(/\u0000/g, '');

  for (;;) {
    conn.buffer = conn.buffer.replace(/^\s+/, '');
    if (!conn.buffer) return;

    if (conn.buffer.startsWith('<?')) {
      const end = conn.buffer.indexOf('?>');
      if (end === -1) return;
      conn.buffer = conn.buffer.slice(end + 2);
      continue;
    }

    if (conn.buffer.startsWith('</stream:stream') || conn.buffer.startsWith('</flash:stream')) {
      const end = conn.buffer.indexOf('>');
      conn.buffer = conn.buffer.slice(end + 1);
      closeSocket(conn);
      return;
    }

    if (conn.buffer.startsWith('<') && !conn.buffer.startsWith('<!--')) {
      const head = conn.buffer.slice(0, 40);
      const isStreamOpen = /^<(stream|flash):stream\b/.test(head);
      if (isStreamOpen) {



        let i = 1;
        let quote = null;
        for (; i < conn.buffer.length; i++) {
          const ch = conn.buffer[i];
          if (quote) {
            if (ch === quote) quote = null;
          } else if (ch === '"' || ch === "'") {
            quote = ch;
          } else if (ch === '>') {
            break;
          }
        }
        if (i >= conn.buffer.length) return;
        conn.buffer = conn.buffer.slice(i + 1);
        conn.streamOpened = true;
        sendFeatures(conn);
        continue;
      }
      const taken = takeElement(conn.buffer);
      if (!taken) return;
      conn.buffer = taken.rest;
      handleElement(conn, taken.element);
      continue;
    }


    conn.buffer = conn.buffer.slice(1);
  }
}

function closeSocket(conn) {
  if (conn.closed) return;
  conn.closed = true;
  try { conn.socket.end(); } catch (e) {}
}

async function onClose(conn) {
  if (conn.closed && conn.cleanedUp) return;
  conn.cleanedUp = true;
  conn.closed = true;
  if (conn.actorId) {
    unregisterConnection(conn);
    if (conn.hasPresence) {
      await handlePresenceGone(conn).catch(() => {});
    }
    console.log(`[XMPP] disconnect actor=${conn.actorId}`);
  }
}



function isActorOnline(actorId) {
  const conns = actorConnections.get(Number(actorId));
  if (!conns) return false;
  for (const conn of conns) if (conn.loggedIn) return true;
  return false;
}











function canReceiveNotifications(actorId) {
  const id = Number(actorId);
  if (!friendListParsed.has(id)) return false;
  return isActorOnline(id);
}

function sendToActor(actorId, payload) {
  const conns = actorConnections.get(Number(actorId));
  if (!conns) return 0;
  let sent = 0;
  for (const conn of conns) {
    if (conn.loggedIn) {
      write(conn, payload);
      sent += 1;
    }
  }
  return sent;
}










function sendNotificationBody(actorId, bodyBase64, fromActorId) {
  const to = Number(actorId);
  if (!canReceiveNotifications(to)) {
    queueNotificationBody(to, bodyBase64, fromActorId);
    return 0;
  }
  const from = `us.${Number(fromActorId) || 0}@${DOMAIN}/xiff`;
  return sendToActor(to, `<message from="${from}" to="${to}@${DOMAIN}/xiff" type="chat" id="m_${sid()}"><body>${escapeXml(bodyBase64)}</body></message>`);
}

function queueNotificationBody(actorId, bodyBase64, fromActorId) {
  const to = Number(actorId);
  if (!Number.isFinite(to) || to <= 0) return false;
  const list = pendingNotes.get(to) || [];
  list.push({ from: Number(fromActorId) || 0, body: bodyBase64, at: Date.now() });
  if (list.length > NOTE_QUEUE_MAX) list.splice(0, list.length - NOTE_QUEUE_MAX);
  pendingNotes.set(to, list);
  console.log(`[XMPP] note queued actor=${to} from=${fromActorId} queued=${list.length}`);
  return true;
}








function flushPendingNotes(actorId) {
  const id = Number(actorId);
  const list = pendingNotes.get(id);
  if (!list || !list.length) return 0;
  pendingNotes.delete(id);
  const now = Date.now();
  let sent = 0;
  for (const item of list) {
    if (now - item.at > NOTE_QUEUE_TTL_MS) continue;
    if (sendNotificationBody(id, item.body, item.from)) sent += 1;
  }
  if (sent) console.log(`[XMPP] notes flushed actor=${id} sent=${sent} of=${list.length}`);
  return sent;
}



function startXmppServer(port = Number(process.env.XMPP_PORT) || 5222) {
  if (servers.length) return server;
  const handler = (socket) => {
    const conn = {
      socket,
      buffer: '',
      closed: false,
      cleanedUp: false,
      streamOpened: false,
      authenticated: false,
      loggedIn: false,
      actorId: null,
      pendingActorId: null,
      jidNode: null,
      resource: 'xiff',
      hasPresence: false,
      presence: { client: null, show: null, status: null, priority: null },
 
      toldPresence: new Map(),
      lastBroadcast: null,
    };
    socket.setEncoding('utf8');
    socket.on('data', (chunk) => onData(conn, chunk));
    socket.on('error', () => {});
    socket.on('close', () => { onClose(conn); });
    socket.on('end', () => { onClose(conn); });
  };




  for (const host of require('./config').bindHosts()) {
    const s = net.createServer(handler);
    s.on('error', (err) => {
      console.log(`[XMPP] :${port} on ${host} unavailable (${err && err.code})`);
    });
    s.listen(port, host, () => {
      boundPort = port;
      console.log(`XMPP server listening on port ${port} (${host}, Flash XMLSocket)`);
    });
    if (!server) server = s;
    servers.push(s);
  }
  return server;
}

function stopXmppServer() {
  if (!servers.length) return;
  for (const conns of actorConnections.values()) {
    for (const conn of conns) closeSocket(conn);
  }
  for (const s of servers) s.close();
  servers = [];
  server = null;
  boundPort = null;
}

module.exports = {
  startXmppServer,
  stopXmppServer,
  sendToActor,
  sendNotificationBody,
  isActorOnline,
  canReceiveNotifications,
  announceFriendship,
  forgetFriendship,
  markFriendListParsed,
  getPort: () => boundPort,
};

if (require.main === module) {
  startXmppServer();
}
