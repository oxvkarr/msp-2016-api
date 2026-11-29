

























const net = require('net');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const {
  decodeAmf0Values,
  encodeAmf0Values,
  encodeAmf0String,
  encodeAmf0Number,
  encodeAmf0Object,
  typedAmfObject,
} = require('./amf0-codec');
const { encodeAmf3Value } = require('./amf3-codec');
const amf3 = require('./amf3');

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
const { connectAnswerFor } = require('./connect-answers');

const HANDSHAKE_SIZE = 1536;
const DEFAULT_CHUNK_SIZE = 128;
const SERVER_CHUNK_SIZE = 4096;
const ACK_WINDOW = 250000;


const MAX_SHORT_TIMESTAMP = 0xffffff;
const SHORT_TIMESTAMP_HEADROOM = 0x800000;
const SHORT_TIMESTAMP_LIMIT = 0xff0000;

const CSID_PROTOCOL = 2;
const CSID_COMMAND = 3;

const TYPE_SET_CHUNK_SIZE = 1;
const TYPE_ABORT = 2;
const TYPE_ACKNOWLEDGEMENT = 3;
const TYPE_USER_CONTROL = 4;
const TYPE_WINDOW_ACK_SIZE = 5;
const TYPE_SET_PEER_BANDWIDTH = 6;
const TYPE_AMF3_SHARED_OBJECT = 16;
const TYPE_AMF3_COMMAND = 17;
const TYPE_AMF0_SHARED_OBJECT = 19;
const TYPE_AMF0_COMMAND = 20;

const USER_CONTROL_STREAM_BEGIN = 0;
const USER_CONTROL_PING_REQUEST = 6;
const USER_CONTROL_PING_RESPONSE = 7;

const HEADER_SIZE = [11, 7, 3, 0];






const SO_USE = 0;
const SO_ACQUIRE = 1;
const SO_RELEASE = 2;
const SO_REQUEST_CHANGE = 3;
const SO_CHANGE = 4;
const SO_SUCCESS = 5;
const SO_SEND_MESSAGE = 6;
const SO_STATUS = 7;
const SO_CLEAR = 8;
const SO_REMOVE = 9;
const SO_REQUEST_REMOVE = 10;
const SO_USE_SUCCESS = 11;





const SO_INITIAL_DATA = 16;
const SO_EVENT_NAMES = {
  [SO_USE]: 'Use',
  [SO_ACQUIRE]: 'Acquire',
  [SO_RELEASE]: 'Release',
  [SO_REQUEST_CHANGE]: 'RequestChange',
  [SO_CHANGE]: 'Change',
  [SO_SUCCESS]: 'Success',
  [SO_SEND_MESSAGE]: 'SendMessage',
  [SO_STATUS]: 'Status',
  [SO_CLEAR]: 'Clear',
  [SO_REMOVE]: 'Remove',
  [SO_REQUEST_REMOVE]: 'RequestRemove',
  [SO_USE_SUCCESS]: 'UseSuccess',
  [SO_INITIAL_DATA]: 'InitialData',
};



function trace() {}



const RANDOM_CRUD = Buffer.from([
  0xf0, 0xee, 0xc2, 0x4a, 0x80, 0x68, 0xbe, 0xe8,
  0x2e, 0x00, 0xd0, 0xd1, 0x02, 0x9e, 0x7e, 0x57,
  0x6e, 0xec, 0x5d, 0x2d, 0x29, 0x80, 0x6f, 0xab,
  0x93, 0xb8, 0xe6, 0x36, 0xcf, 0xeb, 0x31, 0xae,
]);

const {
  DIGEST_SIZE,
  FMS_KEY: GENUINE_FMS,
  findDigest,
  hmac: hmacSha256,
  writeDigest,
} = require('./handshake-probe');

const GENUINE_FMS_CRUD = Buffer.concat([Buffer.from(GENUINE_FMS, 'utf8'), RANDOM_CRUD]);

const FORMAT_SIMPLE = 0;
const FORMAT_C1 = 1;
const FORMAT_C2 = 2;


const OFFSET_FIELD = { low: FORMAT_C1, high: FORMAT_C2 };

const sum4 = (buf, at) => buf[at] + buf[at + 1] + buf[at + 2] + buf[at + 3];




function digestOffsetFor(format, packet) {
  return format === FORMAT_C1
    ? sum4(packet, 8) % 728 + 12
    : sum4(packet, 772) % 728 + 776;
}






function detectHandshakeFormat(c1) {
  const found = findDigest(c1);
  if (!found) return { format: FORMAT_SIMPLE, found: null };
  return { format: OFFSET_FIELD[found.offset], found };
}

function buildS1(found) {
  const s1 = Buffer.concat([
    Buffer.alloc(4),
    Buffer.from([0x04, 0x00, 0x09, 0x00]),
    crypto.randomBytes(HANDSHAKE_SIZE - 8),
  ]);
  s1.writeUInt32BE(Math.floor(Date.now() / 1000) >>> 0, 0);
  const format = OFFSET_FIELD[found.offset];
  const other = format === FORMAT_C1 ? FORMAT_C2 : FORMAT_C1;
  return writeDigest(s1, digestOffsetFor(format, s1), GENUINE_FMS, found.style,
    digestOffsetFor(other, s1));
}



function buildS2(format, c1) {
  const at = digestOffsetFor(format, c1);
  const key = c1.subarray(at, at + DIGEST_SIZE);
  const random = crypto.randomBytes(HANDSHAKE_SIZE - DIGEST_SIZE);
  return Buffer.concat([random, hmacSha256(random, hmacSha256(key, GENUINE_FMS_CRUD))]);
}

function buildPlainS1() {
  const s1 = Buffer.concat([
    writeUInt32BE(Math.floor(Date.now() / 1000) >>> 0),
    Buffer.from([0x04, 0x00, 0x09, 0x00]),
    crypto.randomBytes(HANDSHAKE_SIZE - 8),
  ]);
  return s1;
}

function buildHandshakeReply(c1, answer = { handshake: 'echo' }) {
  if (answer.handshake === 'echo') {









    const s1 = buildPlainS1();
    return { reply: Buffer.concat([Buffer.from([3]), s1, c1]), format: 'echo', s1 };
  }
  const { format, found } = detectHandshakeFormat(c1);
  if (!found) {
    return {
      reply: Buffer.concat([Buffer.from([3]), c1, c1]),
      format: 'simple',
      s1: c1,
    };
  }
  const s1 = buildS1(found);
  return {
    reply: Buffer.concat([Buffer.from([3]), s1, buildS2(format, c1)]),
    format: `fp9-${found.offset}-${found.style}-${found.key}`,
    s1,
  };
}







const CAPTURE_DIR = process.env.MSP_RTMP_CAPTURE
  ? path.join(__dirname, '..', 'logs', 'handshakes')
  : null;

function capturePacket(name, packet) {
  if (!CAPTURE_DIR) return;
  try {
    fs.mkdirSync(CAPTURE_DIR, { recursive: true });
    fs.writeFileSync(path.join(CAPTURE_DIR, name), packet);
  } catch {  }
}

 
function packetDifference(a, b) {
  let changed = 0;
  let first = -1;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i] !== b[i]) {
      changed++;
      if (first < 0) first = i;
    }
  }
  return { changed, first };
}



const AMF0_NUMBER = 0x00;
const AMF0_STRING = 0x02;
const AMF0_OBJECT = 0x03;
const AMF0_NULL = 0x05;



const AMF3_COMMAND_PREFIX = 0x00;












function commandBodyStart(body) {
  if (body.length < 4 || body[0] !== AMF0_STRING) return -1;
  const nameSize = 3 + ((body[1] << 8) | body[2]);
  if (body.length < nameSize + 9 || body[nameSize] !== AMF0_NUMBER) return -1;
  return nameSize + 9;
}

 
function commandBody(message) {
  const payload = message.payload;
  if (message.typeId === TYPE_AMF3_COMMAND && payload[0] === AMF3_COMMAND_PREFIX) {
    return payload.subarray(1);
  }
  return payload;
}












function readsAsAmf0(body) {
  const start = commandBodyStart(body);
  if (start < 0) return false;
  return body[start] === AMF0_NULL || body[start] === AMF0_OBJECT;
}

 
function commandFraming(message) {
  if (message.typeId !== TYPE_AMF3_COMMAND) return TYPE_AMF0_COMMAND;
  return readsAsAmf0(commandBody(message)) ? TYPE_AMF0_COMMAND : TYPE_AMF3_COMMAND;
}

function readCommandValues(message) {
  const body = commandBody(message);
  if (message.typeId !== TYPE_AMF3_COMMAND || readsAsAmf0(body)) return decodeAmf0Values(body);
  const start = commandBodyStart(body);
  if (start < 0) return [];
  const nameSize = start - 9;
  const values = [body.subarray(3, nameSize).toString('utf8'), body.readDoubleBE(nameSize + 1)];
  try {
    values.push(...amf3.decodeValues(body.subarray(start)));
  } catch (err) {
    trace(`[rtmp] amf3 command values unread after ${values[0]}: ${err.message}`);
  }
  return values;
}



const NEED_MORE = Symbol('need more bytes');
const CHUNK_DISCARDED = Symbol('chunk read and dropped');

class MessageAssembler {
  constructor(header) {
    this.header = header;
    this.parts = [];
    this.received = 0;
  }

  append(part) {
    this.parts.push(part);
    this.received += part.length;
    return this.received >= this.header.length;
  }

  payload() {
    return Buffer.concat(this.parts, this.received);
  }
}





class ChunkReader {
  constructor() {
    this.buffer = Buffer.alloc(0);
    this.chunkSize = DEFAULT_CHUNK_SIZE;
    this.headers = new Map();
    this.incoming = new Map();
  }

  push(chunk) {
    this.buffer = this.buffer.length === 0 ? chunk : Buffer.concat([this.buffer, chunk]);
  }

 
  next() {
    for (;;) {
      const result = this._readChunk();
      if (result === NEED_MORE) return null;
      if (result !== CHUNK_DISCARDED) return result;
    }
  }

  _readChunk() {
    const header = this._readHeader();
    if (header === NEED_MORE || header === CHUNK_DISCARDED) return header;
    const { value, format, size } = header;




    const pending = format === 3 ? this.incoming.get(value.csid) : undefined;
    const left = value.length - (pending ? pending.received : 0);
    const bodyLength = Math.min(this.chunkSize, left);



    if (this.buffer.length < size + bodyLength) return NEED_MORE;
    this.buffer = this.buffer.subarray(size);
    this.headers.set(value.csid, value);
    const body = this.buffer.subarray(0, bodyLength);
    this.buffer = this.buffer.subarray(bodyLength);

    let message = pending;
    if (format === 3) {


      if (!message) return CHUNK_DISCARDED;
    } else {
      message = new MessageAssembler(value);
      this.incoming.set(value.csid, message);
    }
    if (!message.append(body)) return CHUNK_DISCARDED;
    this.incoming.delete(value.csid);
    return { csid: value.csid, ...value, payload: message.payload() };
  }






  _readHeader() {
    if (this.buffer.length < 1) return NEED_MORE;
    const first = this.buffer[0];
    const format = first >> 6;
    let csid = first & 0x3f;
    let used = 1;
    if (csid === 0) {
      if (this.buffer.length < 2) return NEED_MORE;
      csid = 64 + this.buffer[1];
      used = 2;
    } else if (csid === 1) {
      if (this.buffer.length < 3) return NEED_MORE;
      csid = 64 + this.buffer.readUInt16LE(1);
      used = 3;
    }

    const previous = this.headers.get(csid);



    if (format !== 0 && !previous) return NEED_MORE;
    const size = HEADER_SIZE[format];
    if (this.buffer.length < used + size) return NEED_MORE;

    const at = used;
    let header;
    let extended = false;
    if (format === 0) {
      header = {
        timestamp: this.buffer.readUIntBE(at, 3),
        length: this.buffer.readUIntBE(at + 3, 3),
        typeId: this.buffer[at + 6],
        streamId: this.buffer.readUInt32LE(at + 7),
      };
      extended = header.timestamp === MAX_SHORT_TIMESTAMP;
    } else if (format === 3) {


      header = { ...previous };
      extended = previous.extended;
    } else {



      const delta = this.buffer.readUIntBE(at, 3);
      extended = delta === MAX_SHORT_TIMESTAMP;
      header = {
        timestamp: previous.timestamp + delta,
        length: format === 2 ? previous.length : this.buffer.readUIntBE(at + 3, 3),
        typeId: format === 2 ? previous.typeId : this.buffer[at + 6],
        streamId: previous.streamId,
      };
    }

    let headerBytes = used + size;
    if (extended) {
      if (this.buffer.length < headerBytes + 4) return NEED_MORE;
      const field = this.buffer.readUInt32BE(headerBytes);



      header.timestamp = format === 0 || format === 3 ? field : previous.timestamp + field;
      headerBytes += 4;
    }
    header.csid = csid;
    header.extended = extended;
    return { value: header, format, size: headerBytes };
  }

  discard(csid) {
    this.incoming.delete(csid);
  }
}

class ChunkWriter {
  constructor() {
    this.chunkSize = SERVER_CHUNK_SIZE;
    this.headers = new Map();



    this.startedAt = Date.now();
  }



  _clock() {
    const elapsed = Date.now() - this.startedAt;
    if (elapsed < SHORT_TIMESTAMP_LIMIT) return elapsed;
    const shifted = elapsed - SHORT_TIMESTAMP_HEADROOM;
    this.startedAt += shifted;
    for (const header of this.headers.values()) {
      header.timestamp = Math.max(0, header.timestamp - shifted);
    }
    return SHORT_TIMESTAMP_HEADROOM;
  }

 
  write(csid, typeId, streamId, payload, timestamp) {
    const previous = this.headers.get(csid);
    const ts = timestamp === undefined ? this._clock() : timestamp;
    let format = 0;
    if (previous) {
      if (previous.length === payload.length && previous.typeId === typeId
        && previous.streamId === streamId) format = 2;
      else if (previous.streamId === streamId) format = 1;
    }
    this.headers.set(csid, { timestamp: ts, length: payload.length, typeId, streamId });

    const out = [basicHeader(format, csid)];
    if (format === 0) {
      out.push(writeUIntBE(ts, 3));
      out.push(writeUIntBE(payload.length, 3));
      out.push(Buffer.from([typeId]));
      out.push(writeUInt32LE(streamId));
    } else {


      out.push(writeUIntBE(Math.max(0, Math.min(ts - previous.timestamp, MAX_SHORT_TIMESTAMP)), 3));
      if (format === 1) {
        out.push(writeUIntBE(payload.length, 3));
        out.push(Buffer.from([typeId]));
      }
    }

    let offset = 0;
    let first = true;
    do {
      if (!first) out.push(basicHeader(3, csid));
      const end = Math.min(offset + this.chunkSize, payload.length);
      out.push(payload.subarray(offset, end));
      offset = end;
      first = false;
    } while (offset < payload.length);
    return Buffer.concat(out);
  }
}

function basicHeader(format, csid) {
  if (csid >= 64 + 255) {
    return Buffer.from([(format << 6) | 1, (csid - 64) & 0xff, ((csid - 64) >> 8) & 0xff]);
  }
  if (csid >= 64) return Buffer.from([(format << 6) | 0, (csid - 64) & 0xff]);
  return Buffer.from([(format << 6) | csid]);
}

function writeUIntBE(value, bytes) {
  const buf = Buffer.alloc(bytes);
  buf.writeUIntBE(value, 0, bytes);
  return buf;
}

function writeUInt32LE(value) {
  const buf = Buffer.alloc(4);
  buf.writeUInt32LE(value >>> 0);
  return buf;
}

function writeUInt32BE(value) {
  const buf = Buffer.alloc(4);
  buf.writeUInt32BE(value >>> 0);
  return buf;
}















const SO_ENVELOPES = {
  [TYPE_AMF0_SHARED_OBJECT]: { prefix: 0, suffix: 0 },
  [TYPE_AMF3_SHARED_OBJECT]: { prefix: 1, suffix: 4 },
};





function envelopeFor(typeId) {
  return SO_ENVELOPES[typeId] || SO_ENVELOPES[TYPE_AMF0_SHARED_OBJECT];
}

 
function readSharedObjectEvents(payload, at) {
  const events = [];
  while (payload.length >= at + 5) {
    const event = payload[at];
    const length = payload.readUInt32BE(at + 1);
    at += 5;
    if (SO_EVENT_NAMES[event] === undefined || payload.length < at + length) return null;
    events.push({ event, data: payload.subarray(at, at + length) });
    at += length;
  }
  return events.length === 0 ? null : events;
}

function parseSharedObjectMessage(payload, envelope, nameMarkered) {
  const name = readLengthPrefixedString(payload, envelope.prefix, nameMarkered);
  const fields = name && name.next + 8 + envelope.suffix;
  if (!name || name.value === '' || payload.length < fields + 5) return null;
  const events = readSharedObjectEvents(payload, fields);
  if (!events) return null;
  return {
    name: name.value,
    version: payload.readUInt32BE(name.next),
    flags: payload.readUInt32BE(name.next + 4),
    nameMarkered,
    events,
  };
}

function readSharedObjectMessage(payload, typeId) {
  const envelope = envelopeFor(typeId);
  for (const nameMarkered of [false, true]) {
    const frame = parseSharedObjectMessage(payload, envelope, nameMarkered);
    if (frame) return frame;
  }
  return null;
}





function writeSharedObjectHeader(name, prefix, version) {
  const envelope = envelopeFor(prefix.typeId);
  const nameBytes = Buffer.from(name, 'utf8');
  const fields = Buffer.alloc(10 + nameBytes.length + envelope.suffix);
  fields.writeUInt16BE(nameBytes.length, 0);
  nameBytes.copy(fields, 2);
  fields.writeUInt32BE(version >>> 0, 2 + nameBytes.length);
  fields.writeUInt32BE(prefix.flags >>> 0, 2 + nameBytes.length + 4);
  return Buffer.concat([
    envelope.prefix ? Buffer.alloc(envelope.prefix) : Buffer.alloc(0),
    prefix.nameMarkered ? Buffer.from([0x02]) : Buffer.alloc(0),
    fields,
  ]);
}

 
function writeSharedObjectEvent(event, body) {
  const bytes = body || Buffer.alloc(0);
  return Buffer.concat([Buffer.from([event]), writeUInt32BE(bytes.length), bytes]);
}






function readLengthPrefixedString(payload, offset, markered = false) {
  let at = offset;
  if (markered) {
    if (payload[at] !== 0x02) return null;
    at += 1;
  }
  if (payload.length < at + 2) return null;
  const length = payload.readUInt16BE(at);
  const end = at + 2 + length;
  if (end > payload.length) return null;
  return { value: payload.toString('utf8', at + 2, end), next: end };
}















class RtmpSession {
  constructor(socket, app, options = {}) {
    this.socket = socket;
    this.app = app;
    this.reader = new ChunkReader();
    this.writer = new ChunkWriter();
    this.handshakePhase = 0;
    this.handshakeBuffer = Buffer.alloc(0);
    this.totalReceivedBytes = 0;
    this.acknowledgedBytes = 0;
    this.windowAckSize = 0;
    this.commandStreamId = 1;
    this.connectedApp = null;
    this.actorId = null;
    this.closed = false;
    this.closedBy = null;
    this.logName = options.logName || 'rtmp';
    this.answer = options.answer || connectAnswerFor();
    this.sharedObjectCsids = new Map();



    this.sharedObjectPrefixes = new Map();
    this.sharedObjectVersions = new Map();

    this.commandFramings = new Map();
    this.nextSharedObjectCsid = 8;



    this.tapIn = CAPTURE_DIR ? [] : null;
    this.tapOut = CAPTURE_DIR ? [] : null;
    this.tapName = socket.remotePort;

    socket.on('data', (chunk) => this._onData(chunk));
    socket.on('error', () => this.close('error'));
    socket.on('end', () => this.close('player'));
    socket.on('close', () => this._reportClose());
  }

  get remoteAddress() {
    return `${this.socket.remoteAddress}:${this.socket.remotePort}`;
  }

  get ok() {
    return !this.closed && this.connectedApp !== null;
  }

  close(reason) {
    if (this.closed) return;
    this.closed = true;
    this.closedBy = reason || 'server';
    try { this.socket.destroy(); } catch {  }
  }

  _reportClose() {
    this._flushTap();



    trace(`[${this.logName}] close ${this.remoteAddress} app=${this.connectedApp} `
      + `rx=${this.totalReceivedBytes} tx=${this.socket.bytesWritten}`
      + ` by=${this.closedBy || 'peer reset'}`);
    if (this.app && this.app.onClose) this.app.onClose(this);
  }

  _onData(chunk) {
    this.totalReceivedBytes += chunk.length;
    if (this.tapIn) this.tapIn.push(Buffer.from(chunk));
    if (this.handshakePhase < 2) {
      const following = this._readHandshake(chunk);
      this._acknowledgeIfNeeded();
      if (!following) return;
      chunk = following;
    }
    this.reader.push(chunk);
    this._drain();




    this._acknowledgeIfNeeded();
  }



  _acknowledgeIfNeeded() {
    if (this.windowAckSize <= 0) return;
    if (this.totalReceivedBytes - this.acknowledgedBytes < this.windowAckSize) return;
    this.acknowledgedBytes = this.totalReceivedBytes;
    this._sendControl(TYPE_ACKNOWLEDGEMENT, writeUInt32BE(this.totalReceivedBytes));
  }



  _readHandshake(chunk) {
    this.handshakeBuffer = Buffer.concat([this.handshakeBuffer, chunk]);
    if (this.handshakePhase === 0) {
      if (this.handshakeBuffer.length < 1 + HANDSHAKE_SIZE) return null;
      const c1 = this.handshakeBuffer.subarray(1, 1 + HANDSHAKE_SIZE);
      const rest = this.handshakeBuffer.subarray(1 + HANDSHAKE_SIZE);
      const { reply, format, s1 } = buildHandshakeReply(c1, this.answer);
      trace(`[${this.logName}] handshake ${format} from ${this.remoteAddress} answer=${this.answer.name}`);
      this.handshakeBuffer = Buffer.alloc(0);
      this.serverS1 = Buffer.from(s1);
      capturePacket(`${this.socket.remotePort}-c1.bin`, Buffer.from(c1));
      capturePacket(`${this.socket.remotePort}-s1.bin`, this.serverS1);
      capturePacket(`${this.socket.remotePort}-s2.bin`, reply.subarray(1 + HANDSHAKE_SIZE));
      this._write(reply);
      this.handshakePhase = 1;
      if (!rest.length) return null;
      return this._readHandshake(rest);
    }
    if (this.handshakeBuffer.length < HANDSHAKE_SIZE) return null;
    const c2 = this.handshakeBuffer.subarray(0, HANDSHAKE_SIZE);
    const rest = this.handshakeBuffer.subarray(HANDSHAKE_SIZE);
    this.handshakeBuffer = Buffer.alloc(0);
    this.handshakePhase = 2;
    if (this.serverS1) {
      const { changed, first } = packetDifference(this.serverS1, c2);
      capturePacket(`${this.socket.remotePort}-c2.bin`, Buffer.from(c2));
      trace(`[${this.logName}] c2 vs s1: ${changed} bytes changed`
        + (changed ? ` from ${first}` : '') + ` (s1 digest at ${digestOffsetFor(FORMAT_C1, this.serverS1)}`
        + `/${digestOffsetFor(FORMAT_C2, this.serverS1)})`);
    }






    this.windowAckSize = this.answer.ackWindow;
    this.acknowledgedBytes = this.totalReceivedBytes;
    this.writer.chunkSize = this.answer.chunkSize;
    this._sendControl(TYPE_SET_CHUNK_SIZE, writeUInt32BE(this.answer.chunkSize));
    this._sendControl(TYPE_WINDOW_ACK_SIZE, writeUInt32BE(this.answer.ackWindow));
    this._sendControl(TYPE_SET_PEER_BANDWIDTH, Buffer.concat([writeUInt32BE(this.answer.ackWindow), Buffer.from([0])]));
    this._sendControl(TYPE_USER_CONTROL, Buffer.concat([writeUIntBE(USER_CONTROL_STREAM_BEGIN, 2), writeUInt32BE(0)]));
    return rest.length ? rest : null;
  }

  _drain() {
    let message = this.reader.next();
    while (message) {
      this._onMessage(message);
      message = this.reader.next();
    }
  }

  _onMessage(message) {
    switch (message.typeId) {
      case TYPE_SET_CHUNK_SIZE:


        this.reader.chunkSize = Math.max(1, Math.min(message.payload.readUInt32BE(0), MAX_SHORT_TIMESTAMP));
        break;
      case TYPE_WINDOW_ACK_SIZE:





        this.windowAckSize = message.payload.readUInt32BE(0);
        break;
      case TYPE_SET_PEER_BANDWIDTH:
        this.windowAckSize = message.payload.readUInt32BE(0);
        this._sendControl(TYPE_WINDOW_ACK_SIZE, writeUInt32BE(this.windowAckSize));
        break;
      case TYPE_ACKNOWLEDGEMENT:
        break;
      case TYPE_ABORT:
        this.reader.discard(message.payload.readUInt32BE(0));
        break;
      case TYPE_USER_CONTROL:
        this._onUserControl(message.payload);
        break;
      default:
        this._onPayloadMessage(message);
    }
  }

  _onUserControl(payload) {
    if (payload.length < 2) return;
    if (payload.readUInt16BE(0) === USER_CONTROL_PING_REQUEST) {
      this._sendControl(TYPE_USER_CONTROL,
        Buffer.concat([writeUIntBE(USER_CONTROL_PING_RESPONSE, 2), payload.subarray(2)]));
    }
  }

  _onPayloadMessage(message) {
    if (message.typeId === TYPE_AMF0_COMMAND || message.typeId === TYPE_AMF3_COMMAND) {



      this._onCommand(message);
    } else if (message.typeId === TYPE_AMF0_SHARED_OBJECT || message.typeId === TYPE_AMF3_SHARED_OBJECT) {


      this._onSharedObject(message);
    } else if (message.typeId !== 8 && message.typeId !== 9) {
      trace(`[${this.logName}] unhandled message type ${message.typeId} len=${message.payload.length}`);
    }
  }

  _onCommand(message) {
    const values = readCommandValues(message);
    if (values.length === 0 || typeof values[0] !== 'string') {





      trace(`[${this.logName}] malformed command on stream ${message.streamId}: ${values[0]}`
        + ` type=${message.typeId} len=${message.payload.length}`
        + ` bytes=${message.payload.subarray(0, 32).toString('hex')}`);
      return;
    }
    const name = values[0];
    const transactionId = Number(values[1]) || 0;
    const commandObject = values[2] === undefined ? null : values[2];
    const args = values.slice(3);
    const framing = commandFraming(message);
    this.commandStreamId = message.streamId;
    this.commandFramings.set(transactionId, framing);
    if (name === 'connect') {
      this._onConnect(commandObject, args, transactionId);
      return;
    }



    const body = commandBody(message);
    const start = commandBodyStart(body);
    let reading = '';
    if (message.typeId === TYPE_AMF3_COMMAND) {
      reading = framing === TYPE_AMF3_COMMAND && start >= 0
        ? ` (amf3 frame, amf0 would read ${describe(decodeAmf0Values(body.subarray(start)))})`
        : ' (amf3 frame, amf0 values)';
    }
    trace(`[${this.logName}] ${name} tx=${transactionId} args=${describe(args)}${reading}`);
    if (this.app && this.app.onInvoke) {
      this.app.onInvoke(this, name, args, { transactionId, commandObject, streamId: message.streamId });
    }
  }

  _onConnect(commandObject, args, transactionId) {
    const app = commandObject && typeof commandObject.app === 'string' ? commandObject.app : '';
    this.connectedApp = app;
    this.requestedEncoding = Number(commandObject && commandObject.objectEncoding) || 0;
    trace(`[${this.logName}] connect app=${app} answer=${this.answer.name} tx=${transactionId} `
      + `args=${describe(args)} object=${describe([commandObject])}`);
    let outcome = { ok: true };
    if (this.app && this.app.onConnect) outcome = this.app.onConnect(this, args, commandObject) || outcome;
    if (outcome.ok) {
      this.connectReply(transactionId, {
        level: outcome.level || 'status',
        code: outcome.code || 'NetConnection.Connect.Success',
        description: outcome.description || 'Connection opened.',
      });
    } else {
      this.connectReply(transactionId, {
        level: 'error',
        code: outcome.code || 'NetConnection.Connect.Rejected',
        description: outcome.description || 'Connection rejected.',
      });
    }
  }




















  connectReply(transactionId, info) {
    const answer = this.answer;
    const block = { ...info, objectEncoding: this.requestedEncoding };
    if (answer.framing === 'amf3') {


      this._sendRaw(TYPE_AMF3_COMMAND, CSID_COMMAND, Buffer.concat([
        encodeAmf0String('_result'),
        encodeAmf0Number(transactionId),
        encodeAmf3Value(null),
        encodeAmf3Value(block),
      ]));
      return;
    }
    const commandObject = answer.commandObject === 'fms-ver'
      ? encodeAmf0Object({ fmsVer: 'FMS/3,5,5,219', capabilities: 31 })
      : Buffer.from([5]);
    this._sendRaw(TYPE_AMF0_COMMAND, CSID_COMMAND, Buffer.concat([
      encodeAmf0String('_result'),
      encodeAmf0Number(transactionId),
      commandObject,
      encodeAmf0Object(block),
    ]));
  }

  _onSharedObject(message) {
    const frame = readSharedObjectMessage(message.payload, message.typeId);
    if (!frame) {
      trace(`[${this.logName}] shared object not parsed (${message.payload.length} bytes): ${hex(message.payload)}`);
      return;
    }



    this.sharedObjectPrefixes.set(frame.name, {
      typeId: message.typeId,
      nameMarkered: frame.nameMarkered,
      flags: frame.flags,
    });
    for (const event of frame.events) {



      trace(`[${this.logName}] so ${frame.name} ${soEventName(event.event)}`
        + ` v=${frame.version} flags=${frame.flags} data=${hex(event.data)}`);
      if (this.app && this.app.onSharedObject) {
        this.app.onSharedObject(this, {
          name: frame.name,
          event: event.event,
          data: event.data,
          version: frame.version,
          flags: frame.flags,
          typeId: message.typeId,
          nameMarkered: frame.nameMarkered,
        });
      }
    }
  }



 
  _write(bytes) {
    if (this.tapOut) this.tapOut.push(Buffer.from(bytes));
    this.socket.write(bytes);
  }

  _flushTap() {
    if (!this.tapIn) return;
    capturePacket(`${this.tapName}-in.bin`, Buffer.concat(this.tapIn));
    capturePacket(`${this.tapName}-out.bin`, Buffer.concat(this.tapOut));
    this.tapIn = null;
    this.tapOut = null;
  }

  _sendControl(type, payload) {
    if (this.closed) return;
    this._write(this.writer.write(CSID_PROTOCOL, type, 0, payload, 0));
  }

  _send(type, csid, values) {
    return encodeAmf0Values(values).then((payload) => {
      if (this.closed) return;
      this._write(this.writer.write(csid, type, this.commandStreamId, payload));
    }).catch((err) => {
      trace(`[${this.logName}] encode failed for type ${type}: ${err && err.message}`);
    });
  }

 
  result(transactionId, ...values) {
    return this.answerCommand(transactionId, '_result', values);
  }

  _sendRaw(type, csid, payload) {
    if (this.closed) return;
    this._write(this.writer.write(csid, type, this.commandStreamId, payload));
  }

 
  fault(transactionId, info, ...values) {
    return this.answerCommand(transactionId, '_error', [typedAmfObject('', info), ...values]);
  }














  answerCommand(transactionId, name, values) {
    if (this.commandFramings.get(transactionId) !== TYPE_AMF3_COMMAND) {
      return this._send(TYPE_AMF0_COMMAND, CSID_COMMAND, [name, transactionId, null, ...values]);
    }
    this._sendRaw(TYPE_AMF3_COMMAND, CSID_COMMAND, Buffer.concat([
      encodeAmf0String(name),
      encodeAmf0Number(transactionId),
      amf3.encode(null),
      ...values.map((value) => amf3.encode(value)),
    ]));
    return Promise.resolve();
  }

 
  invoke(name, ...values) {
    return this._send(TYPE_AMF0_COMMAND, CSID_COMMAND, [name, 0, {}, ...values]);
  }











  sharedObjectEvents(name, events) {



    const prefix = this.sharedObjectPrefixes.get(name)
      || { typeId: TYPE_AMF0_SHARED_OBJECT, nameMarkered: false, flags: 0 };
    const version = (this.sharedObjectVersions.get(name) || 0) + 1;
    this.sharedObjectVersions.set(name, version);
    const payload = Buffer.concat([
      writeSharedObjectHeader(name, prefix, version),
      ...events.map(([event, body]) => writeSharedObjectEvent(event, body)),
    ]);
    if (this.closed) return;
    this._write(this.writer.write(this.sharedObjectCsid(name),
      prefix.typeId, this.commandStreamId, payload));
  }

  sharedObject(name, event, body) {
    this.sharedObjectEvents(name, [[event, body]]);
  }



  sharedObjectCsid(name) {
    let csid = this.sharedObjectCsids.get(name);
    if (csid === undefined) {
      csid = this.nextSharedObjectCsid++;
      this.sharedObjectCsids.set(name, csid);
    }
    return csid;
  }
}

function soEventName(event) {
  return SO_EVENT_NAMES[event] || `event${event}`;
}

function describe(values) {
  try {
    return JSON.stringify(values.map(shorten)).slice(0, 800);
  } catch {
    return '[circular]';
  }
}

function hex(buf) {
  const text = buf.subarray(0, 96).toString('hex');
  return buf.length > 96 ? `${text}... (${buf.length} bytes)` : text;
}

function shorten(value) {
  if (typeof value === 'string' && value.length > 80) return `${value.slice(0, 80)}...`;
  if (Array.isArray(value)) return value.length;
  if (value && typeof value === 'object') {
    const keys = Object.keys(value);
    if (keys.length < 8) return value;




    const brief = {};
    for (const key of keys) {
      brief[key] = typeof value[key] === 'string' ? value[key].slice(0, 28) : value[key];
    }
    return brief;
  }
  return value;
}



function startRtmpServer(app, options = {}) {
  const port = options.port === undefined ? 1935 : options.port;
  const handler = (socket) => {
    socket.setNoDelay(true);
    const session = new RtmpSession(socket, app, options);
    if (options.onSession) options.onSession(session);
  };


  const servers = [];
  for (const host of (options.hosts || require('./config').bindHosts())) {
    const server = net.createServer(handler);
    server.listen(port, host, () => {
      trace(`listening on ${port} (${host})`);
      console.log(`RTMP chat server listening on ${port} (${host})`);
    });
    server.on('error', (err) => {



      trace(`[FATAL] chat endpoint could not bind ${port} on ${host} (${err && err.code})`);
      console.log(`[RTMP] :${port} on ${host} unavailable (${err && err.code}), continuing without it`);
    });
    servers.push(server);
  }
  app.rtmpServers = servers;
  return servers[0] || null;
}

module.exports = {
  RtmpSession,
  ChunkReader,
  ChunkWriter,
  buildHandshakeReply,
  readSharedObjectMessage,
  writeSharedObjectHeader,
  writeSharedObjectEvent,
  startRtmpServer,
  trace,
  soEventName,
  constants: {
    TYPE_SET_CHUNK_SIZE,
    TYPE_ABORT,
    TYPE_ACKNOWLEDGEMENT,
    TYPE_USER_CONTROL,
    TYPE_WINDOW_ACK_SIZE,
    TYPE_SET_PEER_BANDWIDTH,
    TYPE_AMF0_SHARED_OBJECT,
    TYPE_AMF3_SHARED_OBJECT,
    TYPE_AMF0_COMMAND,
    USER_CONTROL_PING_REQUEST,
    USER_CONTROL_PING_RESPONSE,
    CSID_PROTOCOL,
    CSID_COMMAND,
    SERVER_CHUNK_SIZE,
    HANDSHAKE_SIZE,
    SO_USE,
    SO_ACQUIRE,
    SO_RELEASE,
    SO_REQUEST_CHANGE,
    SO_CHANGE,
    SO_SUCCESS,
    SO_SEND_MESSAGE,
    SO_STATUS,
    SO_CLEAR,
    SO_REMOVE,
    SO_REQUEST_REMOVE,
    SO_USE_SUCCESS,
    SO_INITIAL_DATA,
  },
};
