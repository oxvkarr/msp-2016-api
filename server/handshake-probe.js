




















const crypto = require('crypto');

const DIGEST_SIZE = 32;
const FMS_KEY = 'Genuine Adobe Flash Media Server 001';
const FP_KEY = 'Genuine Adobe Flash Player 001';

const sum4 = (buf, at) => buf[at] + buf[at + 1] + buf[at + 2] + buf[at + 3];

const OFFSET_FIELDS = [
  ['low', (packet) => sum4(packet, 8) % 728 + 12],
  ['high', (packet) => sum4(packet, 772) % 728 + 776],
];

const KEYS = [
  ['fp', FP_KEY],
  ['fms', FMS_KEY],
];

function hmac(data, key) {
  return crypto.createHmac('sha256', key).update(data).digest();
}

 
function bodyWithout(packet, at) {
  return Buffer.concat([packet.subarray(0, at), packet.subarray(at + DIGEST_SIZE)]);
}

 
function digestFor(packet, at, key, style, from) {
  const body = bodyWithout(packet, at);
  const plain = hmac(body, key);
  if (style !== 'nested') return plain;
  return hmac(body, hmac(packet.subarray(from, from + DIGEST_SIZE), plain));
}

 
function findDigest(packet) {
  for (const [offsetName, offsetOf] of OFFSET_FIELDS) {
    const at = offsetOf(packet);
    const carried = packet.subarray(at, at + DIGEST_SIZE);
    for (const [keyName, key] of KEYS) {
      if (carried.equals(digestFor(packet, at, key, 'plain'))) {
        return { offset: offsetName, key: keyName, style: 'plain', at };
      }
    }
    for (const [otherName, otherOf] of OFFSET_FIELDS) {
      if (otherName === offsetName) continue;
      const from = otherOf(packet);
      for (const [keyName, key] of KEYS) {
        if (carried.equals(digestFor(packet, at, key, 'nested', from))) {
          return { offset: offsetName, key: keyName, style: 'nested', at, from };
        }
      }
    }
  }
  return null;
}

 
function writeDigest(packet, at, key, style, from) {
  digestFor(packet, at, key, style, from).copy(packet, at);
  return packet;
}

module.exports = {
  DIGEST_SIZE,
  FMS_KEY,
  FP_KEY,
  findDigest,
  hmac,
  writeDigest,
};
