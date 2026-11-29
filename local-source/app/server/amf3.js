'use strict';

const zlib = require('zlib');




















const EMPTY_STRING = 0x01;

const MARKER = {
  UNDEFINED: 0x00,
  NULL: 0x01,
  FALSE: 0x02,
  TRUE: 0x03,
  INTEGER: 0x04,
  DOUBLE: 0x05,
  STRING: 0x06,
  XML_DOC: 0x07,
  DATE: 0x08,
  ARRAY: 0x09,
  OBJECT: 0x0a,
  XML: 0x0b,
  BYTE_ARRAY: 0x0c,
};

class SealedObject {
 
 
  constructor(alias, members) {
    this.alias = alias;
    this.members = members;
  }
}

function pushU29(out, value) {
  const v = value >>> 0;
  if (v < 0x80) {
    out.push(v);
  } else if (v < 0x4000) {
    out.push(0x80 | (v >> 7), v & 0x7f);
  } else if (v < 0x200000) {
    out.push(0x80 | (v >> 14), 0x80 | ((v >> 7) & 0x7f), v & 0x7f);
  } else {
    out.push(
      0x80 | ((v >> 22) & 0x7f),
      0x80 | ((v >> 15) & 0x7f),
      0x80 | ((v >> 8) & 0x7f),
      v & 0xff,
    );
  }
}

function writeString(out, value) {
  const str = String(value == null ? '' : value);
  if (str.length === 0) {
    out.push(EMPTY_STRING);
    return;
  }
  const bytes = Buffer.from(str, 'utf8');
  out.push(MARKER.STRING);
  pushU29(out, (bytes.length << 1) | 1);
  for (const byte of bytes) out.push(byte);
}

 
function writeName(out, value) {
  const str = String(value == null ? '' : value);
  if (str.length === 0) {
    out.push(EMPTY_STRING);
    return;
  }
  const bytes = Buffer.from(str, 'utf8');
  pushU29(out, (bytes.length << 1) | 1);
  for (const byte of bytes) out.push(byte);
}

function pushDouble(out, value) {
  const buf = Buffer.alloc(8);
  buf.writeDoubleBE(value, 0);
  for (const byte of buf) out.push(byte);
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object') return false;
  if (Array.isArray(value) || Buffer.isBuffer(value) || value instanceof Date) return false;
  if (value instanceof SealedObject) return false;
  return true;
}

function writeValue(out, value) {
  if (value === undefined) {
    out.push(MARKER.UNDEFINED);
    return;
  }
  if (value === null) {
    out.push(MARKER.NULL);
    return;
  }
  if (typeof value === 'boolean') {
    out.push(value ? MARKER.TRUE : MARKER.FALSE);
    return;
  }
  if (typeof value === 'number') {
    if (Number.isInteger(value) && value >= -0x10000000 && value <= 0x0fffffff) {
      out.push(MARKER.INTEGER);
      pushU29(out, value & 0x1fffffff);
    } else {
      out.push(MARKER.DOUBLE);
      pushDouble(out, value);
    }
    return;
  }
  if (typeof value === 'string') {
    writeString(out, value);
    return;
  }
  if (Buffer.isBuffer(value)) {
    out.push(MARKER.BYTE_ARRAY);
    pushU29(out, (value.length << 1) | 1);
    for (const byte of value) out.push(byte);
    return;
  }
  if (value instanceof Date) {
    out.push(MARKER.DATE);
    pushU29(out, 1);
    pushDouble(out, value.getTime());
    return;
  }
  if (Array.isArray(value)) {
    out.push(MARKER.ARRAY);
    pushU29(out, (value.length << 1) | 1);
    out.push(EMPTY_STRING);
    for (const item of value) writeValue(out, item);
    return;
  }
  if (value instanceof SealedObject) {
    out.push(MARKER.OBJECT);
    pushU29(out, (value.members.length << 4) | 0x03);
    writeName(out, value.alias);
    for (const member of value.members) writeName(out, member.name);
    for (const member of value.members) writeValue(out, member.value);
    return;
  }
  if (isPlainObject(value)) {
    out.push(MARKER.OBJECT);
    pushU29(out, 0x03 | (0x02 << 2));
    out.push(EMPTY_STRING);
    for (const key of Object.keys(value)) {
      writeName(out, key);
      writeValue(out, value[key]);
    }
    out.push(EMPTY_STRING);
    return;
  }
  throw new TypeError(`amf3: cannot encode ${Object.prototype.toString.call(value)}`);
}

function encode(value) {
  const out = [];
  writeValue(out, value);
  return Buffer.from(out);
}







class Amf3Reader {
  constructor(buffer) {
    this.buffer = buffer;
    this.pos = 0;
    this.strings = [];
    this.objects = [];
    this.traits = [];
    this.dates = [];
  }

  readU8() {
    if (this.pos >= this.buffer.length) throw new Error('amf3: unexpected end of data');
    return this.buffer[this.pos++];
  }

  readU29() {
    let value = 0;
    for (let i = 0; i < 4; i++) {
      const byte = this.readU8();
      if (i === 3) return (value << 8) | byte;
      value = (value << 7) | (byte & 0x7f);
      if ((byte & 0x80) === 0) return value;
    }
    return value;
  }

  readDouble() {
    if (this.pos + 8 > this.buffer.length) throw new Error('amf3: unexpected end of data');
    const value = this.buffer.readDoubleBE(this.pos);
    this.pos += 8;
    return value;
  }

  readBytes(length) {
    if (this.pos + length > this.buffer.length) throw new Error('amf3: unexpected end of data');
    const bytes = this.buffer.subarray(this.pos, this.pos + length);
    this.pos += length;
    return bytes;
  }

 
  readStringBody() {
    const header = this.readU29();
    if ((header & 1) === 0) {
      const ref = this.strings[header >> 1];
      return ref === undefined ? '' : ref;
    }
    const length = header >> 1;
    if (length === 0) return '';
    const value = this.readBytes(length).toString('utf8');
    this.strings.push(value);
    return value;
  }






  readString() {
    const first = this.readU8();
    if (first === EMPTY_STRING) return '';
    if (first !== MARKER.STRING) {
      throw new Error(`amf3: expected string marker, got 0x${first.toString(16)} at ${this.pos - 1}`);
    }
    return this.readStringBody();
  }






  readName() {
    const first = this.readU8();
    if (first === MARKER.STRING) return this.readStringBody();
    this.pos -= 1;
    return this.readStringBody();
  }

  readValue() {
    const marker = this.readU8();
    switch (marker) {
      case MARKER.UNDEFINED:
      case MARKER.NULL:
        return null;
      case MARKER.FALSE:
        return false;
      case MARKER.TRUE:
        return true;
      case MARKER.INTEGER: {
        const value = this.readU29();
        return value >= 0x10000000 ? value - 0x20000000 : value;
      }
      case MARKER.DOUBLE:
        return this.readDouble();
      case MARKER.STRING:
        return this.readStringBody();
      case MARKER.DATE: {
        const header = this.readU29();
        if ((header & 1) === 0) return this.dates[header >> 1];
        const date = new Date(this.readDouble());
        this.dates.push(date);
        return date;
      }
      case MARKER.ARRAY: {
        const header = this.readU29();
        if ((header & 1) === 0) return this.objects[header >> 1];
        const count = header >> 1;
        const array = [];
        this.objects.push(array);
        for (;;) {
          const key = this.readName();
          if (key === '') break;
          array[key] = this.readValue();
        }
        for (let i = 0; i < count; i++) array.push(this.readValue());
        return array;
      }
      case MARKER.OBJECT:
        return this.readObject();
      case MARKER.BYTE_ARRAY: {
        const header = this.readU29();
        if ((header & 1) === 0) return this.objects[header >> 1];
        const bytes = Buffer.from(this.readBytes(header >> 1));
        this.objects.push(bytes);
        return bytes;
      }
      case MARKER.XML_DOC:
      case MARKER.XML: {
        const header = this.readU29();
        if ((header & 1) === 0) return this.objects[header >> 1];
        const xml = this.readBytes(header >> 1).toString('utf8');
        this.objects.push(xml);
        return xml;
      }
      default:
        throw new Error(`amf3: unknown marker 0x${marker.toString(16)} at ${this.pos - 1}`);
    }
  }

  readObject() {
    const header = this.readU29();
    if ((header & 1) === 0) return this.objects[header >> 1];

    let traits;
    if ((header & 2) === 0) {
      traits = this.traits[header >> 2];
      if (!traits) throw new Error('amf3: unknown traits reference');
    } else {
      const externalizable = (header & 4) !== 0;
      const dynamic = (header & 8) !== 0;
      const memberCount = header >> 4;
      const className = this.readName();
      const memberNames = [];
      for (let i = 0; i < memberCount; i++) memberNames.push(this.readName());
      traits = { className, memberNames, dynamic, externalizable };
      this.traits.push(traits);
    }
    if (traits.externalizable) return this.readExternalizable(traits);

    const object = {};
    if (traits.className) {
      Object.defineProperty(object, '__class', {
        value: traits.className, enumerable: false, configurable: true,
      });
    }
    this.objects.push(object);
    for (const name of traits.memberNames) object[name] = this.readValue();
    if (traits.dynamic) {
      for (;;) {
        const key = this.readName();
        if (key === '') break;
        object[key] = this.readValue();
      }
    }
    return object;
  }














  readExternalizable(traits) {
    const name = String(traits.className || '');
    if (!/ByteArray$/.test(name)) {
      throw new Error(`amf3: externalizable class ${name || '(anonymous)'} is not supported`);
    }
    for (const member of traits.memberNames) this.readValue();
    const header = this.readU29();
    if ((header & 1) === 0) return this.objects[header >> 1];
    let bytes = Buffer.from(this.readBytes(header >> 1));
    if (bytes.length > 1 && (bytes[0] === 0x00 || bytes[0] === 0x01)) {
      const compressed = bytes[0] === 0x01;
      bytes = bytes.subarray(1);
      if (compressed) {
        try { bytes = zlib.inflateSync(bytes); } catch {  }
      }
    } else if (bytes.length > 2 && bytes[0] === 0x78) {
      try { bytes = zlib.inflateSync(bytes); } catch {  }
    }
    this.objects.push(bytes);
    return bytes;
  }
}

 
function decode(buffer) {
  const reader = new Amf3Reader(buffer);
  if (buffer.length > 0 && buffer[0] === 0x11) reader.pos = 1;
  return reader.readValue();
}



function decodeValues(buffer) {
  const reader = new Amf3Reader(buffer);
  const values = [];
  while (reader.pos < buffer.length) values.push(reader.readValue());
  return values;
}

module.exports = { SealedObject, encode, decode, decodeValues };
