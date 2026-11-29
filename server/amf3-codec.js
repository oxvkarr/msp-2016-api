







const INTEGER = 0x04;
const DOUBLE = 0x05;
const STRING = 0x06;
const SIMPLE_DICT = 0x09;

 
function writeU29(value) {
  if (value < 0x80) return Buffer.from([value]);
  if (value < 0x4000) {
    return Buffer.from([((value >>> 7) & 0x7f) | 0x80, value & 0x7f]);
  }
  if (value < 0x200000) {
    return Buffer.from([((value >>> 14) & 0x7f) | 0x80, ((value >>> 7) & 0x7f) | 0x80, value & 0x7f]);
  }
  return Buffer.from([
    ((value >>> 22) & 0x7f) | 0x80,
    ((value >>> 15) & 0x7f) | 0x80,
    ((value >>> 8) & 0x7f) | 0x80,
    value & 0xff,
  ]);
}



function writeInlineString(value) {
  const bytes = Buffer.from(String(value), 'utf8');
  return Buffer.concat([writeU29((bytes.length << 1) | 1), bytes]);
}

function encodeAmf3Value(value) {
  if (value === null || value === undefined) return Buffer.from([0x01]);
  if (value === false) return Buffer.from([0x02]);
  if (value === true) return Buffer.from([0x03]);
  if (typeof value === 'number') {
    if (Number.isInteger(value) && value >= 0 && value < 0x20000000) {
      return Buffer.concat([Buffer.from([INTEGER]), writeU29(value)]);
    }
    const buf = Buffer.alloc(9);
    buf[0] = DOUBLE;
    buf.writeDoubleBE(value, 1);
    return buf;
  }
  if (typeof value === 'string') {
    return Buffer.concat([Buffer.from([STRING]), writeInlineString(value)]);
  }
  const entries = Object.entries(value);
  const parts = [Buffer.from([SIMPLE_DICT]), writeU29((entries.length << 4) | 1)];
  for (const [key, item] of entries) {
    parts.push(writeInlineString(key), encodeAmf3Value(item));
  }

  parts.push(writeU29(1));
  return Buffer.concat(parts);
}

module.exports = { encodeAmf3Value, writeU29 };
