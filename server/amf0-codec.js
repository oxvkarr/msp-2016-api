







const { Readable, PassThrough } = require('stream');
const amfjs = require('amfjs');











function decodeAmf0Values(buffer, options) {
  if (!buffer || buffer.length === 0) return [];
  const stream = Readable.from(buffer, { objectMode: false });
  const decoder = new amfjs.AMFDecoder(stream);
  decoder.strictArrayEndMarker = !options || options.fromPlayer !== false;
  const values = [];
  for (;;) {
    try {
      values.push(decoder.decode(amfjs.AMF0));
    } catch {
      return values;
    }
  }
}

function decodeAmf0Value(buffer, options) {
  const values = decodeAmf0Values(buffer, options);
  return values.length === 0 ? undefined : values[0];
}













amfjs.AMF0.STRICT_ARRAY.decode = function () {
  const len = this.readInt32BE();
  const ret = [];
  for (let i = 0; i < len; i++) ret.push(this.decode(amfjs.AMF0));
  this.amf0References.push(ret);
  if (this.strictArrayEndMarker) skipArrayEndMarker(this);
  return ret;
};




function skipArrayEndMarker(reader) {
  try {
    const state = reader.readable && reader.readable._readableState;
    const pending = state && state.buffer;
    if (!Array.isArray(pending) || pending.length !== 1) return;
    const chunk = pending[0];
    const at = state.bufferIndex | 0;
    if (!Buffer.isBuffer(chunk) || chunk.length - at < 3) return;
    if (chunk[at] === 0x00 && chunk[at + 1] === 0x00
      && chunk[at + 2] === amfjs.AMF0.OBJECT_END.id) reader.readByte(3);
  } catch {  }
}







amfjs.AMF0.STRICT_ARRAY.encode = function (value) {
  this.writeUInt32BE(value.length);
  for (let i = 0; i < value.length; i++) this.encode(value[i], amfjs.AMF0);
};

amfjs.AMF0.ECMA_ARRAY.encode = function (value) {
  const keys = Object.keys(value).filter((k) => k.indexOf('__') !== 0);
  this.writeUInt32BE(keys.length);
  for (const key of keys) {
    this.serialize(key, amfjs.AMF0);
    this.encode(value[key], amfjs.AMF0);
  }
  this.write([0x00, 0x00, amfjs.AMF0.OBJECT_END.id]);
};






function typedAmfObject(alias, fields) {
  const obj = Object.create(amfjs.Serializable.prototype);
  obj.__class = alias;
  Object.assign(obj, fields);
  return obj;
}





function utcString(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (!Number.isFinite(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} `
    + `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}Z`;
}














const CLONABLE_PROTOTYPES = [Object.prototype, Array.prototype, amfjs.Serializable.prototype];
const MAX_AMF0_DEPTH = 64;

function dereferenceAmf0(value, depth) {
  if (value === null || typeof value !== 'object' || depth >= MAX_AMF0_DEPTH) return value;
  if (Buffer.isBuffer(value) || value instanceof Date) return value;
  const proto = Object.getPrototypeOf(value);
  if (!CLONABLE_PROTOTYPES.includes(proto)) return value;
  if (Array.isArray(value)) {
    return value.map((item) => dereferenceAmf0(item, depth + 1));
  }
  const copy = Object.create(proto);
  for (const key of Object.keys(value)) copy[key] = dereferenceAmf0(value[key], depth + 1);
  return copy;
}

function encodeAmf0Values(values) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    const out = new PassThrough();
    out.on('data', (chunk) => chunks.push(chunk));
    out.on('end', () => resolve(Buffer.concat(chunks)));
    out.on('error', reject);
    const encoder = new amfjs.AMFEncoder(out);
    for (const value of values) {
      encoder.writeObject(value === undefined ? null : dereferenceAmf0(value, 0), amfjs.AMF0);
    }
    out.end();
  });
}

function encodeAmf0Value(value) {
  return encodeAmf0Values([value]);
}




function encodeAmf0String(value) {
  const bytes = Buffer.from(String(value), 'utf8');
  return Buffer.concat([Buffer.from([amfjs.AMF0.STRING.id]), writeUInt16(bytes.length), bytes]);
}

function encodeAmf0Number(value) {
  const buf = Buffer.alloc(9);
  buf[0] = amfjs.AMF0.NUMBER.id;
  buf.writeDoubleBE(value, 1);
  return buf;
}

function encodeAmf0Boolean(value) {
  return Buffer.from([amfjs.AMF0.BOOLEAN.id, value ? 1 : 0]);
}







function encodeAmf0Object(fields) {
  const parts = [Buffer.from([amfjs.AMF0.OBJECT.id])];
  for (const [key, value] of Object.entries(fields)) {
    const name = Buffer.from(String(key), 'utf8');
    parts.push(writeUInt16(name.length), name, encodeAmf0Plain(value));
  }
  parts.push(Buffer.from([0x00, 0x00, amfjs.AMF0.OBJECT_END.id]));
  return Buffer.concat(parts);
}

function encodeAmf0Plain(value) {
  if (value === null || value === undefined) return Buffer.from([amfjs.AMF0.NULL.id]);
  if (typeof value === 'object') return encodeAmf0Object(value);
  if (typeof value === 'string') return encodeAmf0String(value);
  if (typeof value === 'number') return encodeAmf0Number(value);
  if (typeof value === 'boolean') return encodeAmf0Boolean(value);
  return Buffer.from([amfjs.AMF0.UNSUPPORTED.id]);
}

function writeUInt16(value) {
  const buf = Buffer.alloc(2);
  buf.writeUInt16BE(value);
  return buf;
}

module.exports = {
  amfjs,
  decodeAmf0Value,
  decodeAmf0Values,
  encodeAmf0Value,
  encodeAmf0Values,
  encodeAmf0String,
  encodeAmf0Number,
  encodeAmf0Boolean,
  encodeAmf0Object,
  typedAmfObject,
  dereferenceAmf0,
  utcString,
};
