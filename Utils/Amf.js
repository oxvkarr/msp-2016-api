const { createHash } = require("crypto");

const typed = (exports.typed = (className, object = {}) =>
	Object.assign({ __class: className }, object));

// ---------- Envelope parsing ----------
const readUtf = (buffer, offset) => {
	const length = buffer.readUInt16BE(offset);
	const start = offset + 2;
	return {
		value: buffer.slice(start, start + length).toString("utf8"),
		offset: start + length
	};
};

const skipAmfEnvelopeHeaders = (buffer, offset, count) => {
	for (let i = 0; i < count; i++) {
		const name = readUtf(buffer, offset);
		offset = name.offset + 1; // mustUnderstand byte
		const length = buffer.readInt32BE(offset);
		offset += 4;
		if (length >= 0) offset += length;
	}
	return offset;
};

exports.parseEnvelope = (buffer) => {
	if (!Buffer.isBuffer(buffer) || buffer.length < 6) return null;
	let offset = 0;
	const version = buffer.readUInt16BE(offset);
	offset += 2;
	const headerCount = buffer.readUInt16BE(offset);
	offset += 2;
	offset = skipAmfEnvelopeHeaders(buffer, offset, headerCount);
	const messageCount = buffer.readUInt16BE(offset);
	offset += 2;

	const messages = [];
	for (let i = 0; i < messageCount; i++) {
		const target = readUtf(buffer, offset);
		offset = target.offset;
		const response = readUtf(buffer, offset);
		offset = response.offset;
		const length = buffer.readInt32BE(offset);
		offset += 4;
		const bodyStart = offset;
		const bodyEnd = length >= 0 ? offset + length : buffer.length;
		messages.push({
			target: target.value,
			response: response.value,
			length,
			body: buffer.slice(bodyStart, bodyEnd)
		});
		offset = bodyEnd;
	}

	return { version, messages };
};

// ---------- AMF0 decoder ----------
class Amf0Decoder {
	constructor(buffer) {
		this.buf = buffer;
		this.pos = 0;
		this.refTable = [];
	}

	readByte() {
		if (this.pos >= this.buf.length) return 0;
		return this.buf[this.pos++];
	}

	readBytes(n) {
		const out = this.buf.slice(this.pos, this.pos + n);
		this.pos += n;
		return out;
	}

	readDouble() {
		const v = this.buf.readDoubleBE(this.pos);
		this.pos += 8;
		return v;
	}

	readU16() {
		const v = this.buf.readUInt16BE(this.pos);
		this.pos += 2;
		return v;
	}

	readU32() {
		const v = this.buf.readUInt32BE(this.pos);
		this.pos += 4;
		return v;
	}

	readString() {
		const len = this.readU16();
		const s = this.buf.slice(this.pos, this.pos + len).toString("utf8");
		this.pos += len;
		return s;
	}

	readLongString() {
		const len = this.readU32();
		const s = this.buf.slice(this.pos, this.pos + len).toString("utf8");
		this.pos += len;
		return s;
	}

	readValue() {
		if (this.pos >= this.buf.length) return null;
		const type = this.readByte();
		switch (type) {
			case 0x00: // number
				return this.readDouble();
			case 0x01: // boolean
				return this.readByte() !== 0;
			case 0x02: // string
				return this.readString();
			case 0x03: // object
			case 0x10: { // typed object
				const obj = {};
				let className = "";
				if (type === 0x10) {
					className = this.readString();
					obj.__class = className;
				}
				this.refTable.push(obj);
				for (;;) {
					// read key
					const keyLen = this.buf.readUInt16BE(this.pos);
					this.pos += 2;
					if (keyLen === 0) {
						// end marker: 0x00 0x00 0x09
						this.pos += 1; // 0x09
						break;
					}
					const key = this.buf.slice(this.pos, this.pos + keyLen).toString("utf8");
					this.pos += keyLen;
					obj[key] = this.readValue();
				}
				return obj;
			}
			case 0x04: // movieclip (skip)
				return null;
			case 0x05: // null
				return null;
			case 0x06: // undefined
				return undefined;
			case 0x07: { // reference
				const idx = this.readU16();
				return this.refTable[idx] !== undefined ? this.refTable[idx] : null;
			}
			case 0x08: { // ECMA array
				const count = this.readU32();
				const obj = {};
				this.refTable.push(obj);
				for (;;) {
					const keyLen = this.buf.readUInt16BE(this.pos);
					this.pos += 2;
					if (keyLen === 0) {
						this.pos += 1;
						break;
					}
					const key = this.buf.slice(this.pos, this.pos + keyLen).toString("utf8");
					this.pos += keyLen;
					obj[key] = this.readValue();
				}
				return obj;
			}
			case 0x09: // object end
				return null;
			case 0x0a: { // strict array
				const count = this.readU32();
				const arr = [];
				this.refTable.push(arr);
				for (let i = 0; i < count; i++) arr.push(this.readValue());
				return arr;
			}
			case 0x0b: { // date
				const ms = this.readDouble();
				const tz = this.buf.readInt16BE(this.pos);
				this.pos += 2;
				return new Date(ms);
			}
			case 0x0c: // long string
				return this.readLongString();
			case 0x0d: // unsupported
				return null;
			case 0x0f: // XML document
				return this.readLongString();
			case 0x11: // AMF3 switch
				return decodeAmf3Value(this.buf, this);
			default:
				return null;
		}
	}
}

// ---------- AMF3 decoder ----------
function readU29(buf, state) {
	let result = 0;
	for (let i = 0; i < 3; i++) {
		const b = buf[state.pos++];
		result = (result << 7) | (b & 0x7f);
		if (!(b & 0x80)) return result;
	}
	const b = buf[state.pos++];
	result = (result << 8) | b;
	return result;
}

function readAmf3String(buf, state, refTable) {
	const ref = readU29(buf, state);
	if ((ref & 1) === 0) {
		const idx = ref >> 1;
		return refTable.strings[idx] !== undefined ? refTable.strings[idx] : "";
	}
	const len = ref >> 1;
	const s = buf.slice(state.pos, state.pos + len).toString("utf8");
	state.pos += len;
	refTable.strings.push(s);
	return s;
}

function readAmf3Value(buf, state, refs) {
	if (state.pos >= buf.length) return null;
	const type = buf[state.pos++];
	switch (type) {
		case 0x00: // undefined
			return undefined;
		case 0x01: // null
			return null;
		case 0x02: // false
			return false;
		case 0x03: // true
			return true;
		case 0x04: { // integer
			return readU29(buf, state);
		}
		case 0x05: { // double
			const v = buf.readDoubleBE(state.pos);
			state.pos += 8;
			return v;
		}
		case 0x06: // string
			return readAmf3String(buf, state, refs);
		case 0x07: // XMLDocument
			return readAmf3String(buf, state, refs);
		case 0x08: { // date
			const ref = readU29(buf, state);
			if ((ref & 1) === 0) {
				const idx = ref >> 1;
				return refs.dates[idx] !== undefined ? refs.dates[idx] : null;
			}
			const ms = buf.readDoubleBE(state.pos);
			state.pos += 8;
			const d = new Date(ms);
			refs.dates.push(d);
			return d;
		}
		case 0x09: { // array
			const ref = readU29(buf, state);
			if ((ref & 1) === 0) {
				const idx = ref >> 1;
				return refs.objects[idx] !== undefined ? refs.objects[idx] : null;
			}
			const count = ref >> 1;
			const arr = [];
			refs.objects.push(arr);
			// assoc properties
			for (;;) {
				const key = readAmf3String(buf, state, refs);
				if (key === "") break;
				arr[key] = readAmf3Value(buf, state, refs);
			}
			for (let i = 0; i < count; i++) arr.push(readAmf3Value(buf, state, refs));
			return arr;
		}
		case 0x0a: { // object
			const ref = readU29(buf, state);
			if ((ref & 1) === 0) {
				const idx = ref >> 1;
				return refs.objects[idx] !== undefined ? refs.objects[idx] : null;
			}
			const inlineTraits = (ref & 2) !== 0;
			const externalizable = (ref & 4) !== 0;
			const dynamic = (ref & 8) !== 0;
			const memberCount = ref >> 4;

			let className = "";
			let memberNames = [];
			if (inlineTraits) {
				className = readAmf3String(buf, state, refs);
				for (let i = 0; i < memberCount; i++) {
					memberNames.push(readAmf3String(buf, state, refs));
				}
				refs.traits.push({ className, memberNames, dynamic, externalizable });
			} else {
				const traitIdx = ref >> 2;
				const t = refs.traits[traitIdx];
				if (t) {
					className = t.className;
					memberNames = t.memberNames;
					dynamic = t.dynamic;
					externalizable = t.externalizable;
				}
			}

			const obj = {};
			if (className) obj.__class = className;
			refs.objects.push(obj);

			if (externalizable) {
				// not commonly used; skip
				return obj;
			}
			for (let i = 0; i < memberNames.length; i++) {
				obj[memberNames[i]] = readAmf3Value(buf, state, refs);
			}
			if (dynamic) {
				for (;;) {
					const key = readAmf3String(buf, state, refs);
					if (key === "") break;
					obj[key] = readAmf3Value(buf, state, refs);
				}
			}
			return obj;
		}
		case 0x0b: // XML
			return readAmf3String(buf, state, refs);
		case 0x0c: { // byte array
			const ref = readU29(buf, state);
			if ((ref & 1) === 0) {
				const idx = ref >> 1;
				return refs.objects[idx] !== undefined ? refs.objects[idx] : null;
			}
			const len = ref >> 1;
			const bytes = Buffer.from(buf.slice(state.pos, state.pos + len));
			state.pos += len;
			refs.objects.push(bytes);
			return bytes;
		}
		default:
			return null;
	}
}

function decodeAmf3Value(buf, state) {
	const refs = { strings: [], objects: [], traits: [], dates: [] };
	const val = readAmf3Value(buf, state, refs);
	return val;
}

exports.decodeBody = (body) => {
	if (!Buffer.isBuffer(body) || body.length === 0) return null;
	// AMF0 envelope body; may start with 0x11 AMF3 switch
	const state = { pos: 0 };
	const decoder = new Amf0Decoder(body);
	// If body is a strict array, decodeValue returns array
	let result = decoder.readValue();
	if (result === undefined) result = null;
	// If the decoded result is a single value that's an array, return it; else wrap
	if (Array.isArray(result)) return result;
	// Some clients send a single object; wrap in array for consistency
	return [result];
};

// ---------- Encoders ----------
const writeUtf = (exports.writeUtf = (value) => {
	const bytes = Buffer.from(String(value || ""), "utf8");
	const length = Buffer.alloc(2);
	length.writeUInt16BE(bytes.length);
	return Buffer.concat([length, bytes]);
});

const amf0String = (value) => {
	const bytes = Buffer.from(String(value || ""), "utf8");
	const header = Buffer.alloc(3);
	header[0] = 0x02;
	header.writeUInt16BE(bytes.length, 1);
	return Buffer.concat([header, bytes]);
};

const amf0Number = (value) => {
	const buffer = Buffer.alloc(9);
	buffer[0] = 0x00;
	buffer.writeDoubleBE(Number(value) || 0, 1);
	return buffer;
};

const amf0Boolean = (value) => Buffer.from([0x01, value ? 1 : 0]);
const amf0Null = () => Buffer.from([0x05]);

const amf0Array = (items) => {
	const length = Buffer.alloc(5);
	length[0] = 0x0a;
	length.writeUInt32BE(items.length, 1);
	return Buffer.concat([length, ...items.map(amf0Value)]);
};

const amf0Object = (object) => {
	const className = object && object.__class ? String(object.__class) : "";
	const parts = className
		? [Buffer.from([0x10]), writeUtf(className)]
		: [Buffer.from([0x03])];
	Object.keys(object)
		.filter((key) => key !== "__class")
		.forEach((key) => {
			parts.push(writeUtf(key));
			parts.push(amf0Value(object[key]));
		});
	parts.push(Buffer.from([0x00, 0x00, 0x09]));
	return Buffer.concat(parts);
};

const amf0Value = (exports.amf0Value = (value) => {
	if (value === null || value === undefined) return amf0Null();
	if (value instanceof Date) {
		const buffer = Buffer.alloc(11);
		buffer[0] = 0x0b;
		buffer.writeDoubleBE(value.getTime(), 1);
		buffer.writeInt16BE(0, 9);
		return buffer;
	}
	if (Buffer.isBuffer(value)) {
		// AMF0 doesn't have bytearray; encode as long string-ish? Use 0x0c long string
		const len = Buffer.alloc(4);
		len.writeUInt32BE(value.length);
		return Buffer.concat([Buffer.from([0x0c]), len, value]);
	}
	if (Array.isArray(value)) return amf0Array(value);
	if (typeof value === "boolean") return amf0Boolean(value);
	if (typeof value === "number") return amf0Number(value);
	if (typeof value === "object") return amf0Object(value);
	return amf0String(value);
});

const amf3U29 = (value) => {
	value &= 0x1fffffff;
	if (value < 0x80) return Buffer.from([value]);
	if (value < 0x4000)
		return Buffer.from([(value >> 7) | 0x80, value & 0x7f]);
	if (value < 0x200000)
		return Buffer.from([
			(value >> 14) | 0x80,
			((value >> 7) & 0x7f) | 0x80,
			value & 0x7f
		]);
	return Buffer.from([
		(value >> 22) | 0x80,
		((value >> 15) & 0x7f) | 0x80,
		((value >> 8) & 0x7f) | 0x80,
		value & 0xff
	]);
};

const amf3Utf = (value) => {
	const bytes = Buffer.from(String(value || ""), "utf8");
	return Buffer.concat([amf3U29((bytes.length << 1) | 1), bytes]);
};

const amf3Value = (exports.amf3Value = (value) => {
	if (value === undefined || value === null) return Buffer.from([0x01]);
	if (value === false) return Buffer.from([0x02]);
	if (value === true) return Buffer.from([0x03]);
	if (typeof value === "number") {
		if (
			Number.isInteger(value) &&
			value >= -268435456 &&
			value <= 268435455
		) {
			return Buffer.concat([Buffer.from([0x04]), amf3U29(value)]);
		}
		const buffer = Buffer.alloc(9);
		buffer[0] = 0x05;
		buffer.writeDoubleBE(value, 1);
		return buffer;
	}
	if (typeof value === "string")
		return Buffer.concat([Buffer.from([0x06]), amf3Utf(value)]);
	if (value instanceof Date) {
		const buffer = Buffer.alloc(8);
		buffer.writeDoubleBE(value.getTime(), 0);
		return Buffer.concat([Buffer.from([0x08]), amf3U29(1), buffer]);
	}
	if (Buffer.isBuffer(value)) {
		return Buffer.concat([
			Buffer.from([0x0c]),
			amf3U29((value.length << 1) | 1),
			value
		]);
	}
	if (Array.isArray(value)) {
		return Buffer.concat([
			Buffer.from([0x09]),
			amf3U29((value.length << 1) | 1),
			amf3Utf(""),
			...value.map(amf3Value)
		]);
	}
	if (typeof value === "object") {
		const className = value.__class || "";
		const keys = Object.keys(value).filter((key) => key !== "__class");
		return Buffer.concat([
			Buffer.from([0x0a]),
			amf3U29((keys.length << 4) | 3),
			amf3Utf(className),
			...keys.map(amf3Utf),
			...keys.map((key) => amf3Value(value[key]))
		]);
	}
	return Buffer.concat([Buffer.from([0x06]), amf3Utf(String(value))]);
});

const amf0Amf3Value = (value) =>
	Buffer.concat([Buffer.from([0x11]), amf3Value(value)]);

exports.encodeBody = (value, { amf3 = false, legacy = false } = {}) => {
	if (legacy) return amf3 ? amf0Amf3Value(value) : amf0Value(value);
	return amf3 ? amf0Amf3Value(value) : amf0Value(value);
};

exports.buildResponses = (version, messages) => {
	const envelope = Buffer.alloc(6);
	envelope.writeUInt16BE(version || 0, 0);
	envelope.writeUInt16BE(messages.length, 4);
	const entries = messages.flatMap(({ responseUri, value, options }) => {
		const body = exports.encodeBody(value, options);
		const length = Buffer.alloc(4);
		length.writeInt32BE(body.length);
		return [writeUtf((responseUri || "/1") + "/onResult"), writeUtf(""), length, body];
	});
	return Buffer.concat([envelope, ...entries]);
};

exports.buildResponse = (version, responseUri, value, options = {}) =>
	exports.buildResponses(version, [{ responseUri, value, options }]);

// helper for 2016 hash
exports.md5 = (s) => createHash("md5").update(String(s), "utf8").digest("hex");
exports.sha256 = (s) => createHash("sha256").update(String(s), "utf8").digest("hex");