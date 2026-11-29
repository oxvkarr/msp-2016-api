




















const { trace, constants } = require('./rtmp-server');

const {
  SO_USE,
  SO_ACQUIRE,
  SO_RELEASE,
  SO_REQUEST_CHANGE,
  SO_CHANGE,
  SO_SUCCESS,
  SO_SEND_MESSAGE,
  SO_REMOVE,
  SO_REQUEST_REMOVE,
  SO_CLEAR,
  SO_USE_SUCCESS,
} = constants;








function readSharedObjectEntries(payload) {
  const entries = [];
  let offset = 0;
  while (offset < payload.length) {
    const name = readEntryName(payload, offset);
    if (!name) return { entries, complete: false };
    const end = measureAmf0Value(payload, name.next);



    const measured = typeof end === 'number';
    const last = !measured || end >= payload.length;
    entries.push({
      name: name.value,
      nameBytes: payload.subarray(offset, name.next),
      bytes: payload.subarray(offset, last ? payload.length : end),
    });
    if (last) return { entries, complete: measured };
    offset = end;
  }
  return { entries, complete: true };
}

function readEntryName(payload, offset) {
  if (payload[offset] === 0x02) {
    const markered = readLengthPrefixed(payload, offset + 1);
    if (markered) return { value: markered.value, next: markered.next };
  }
  return readLengthPrefixed(payload, offset);
}




function readSharedObjectNames(payload) {
  const names = [];
  let offset = 0;
  while (offset < payload.length) {
    const name = readEntryName(payload, offset);
    if (!name) return { names, complete: false };
    names.push(name.value);
    offset = name.next;
  }
  return { names, complete: true };
}



function readSharedObjectHandler(payload) {
  const at = payload[0] === 0x02 ? 1 : 0;
  if (payload.length < at + 2) return '';
  const length = payload.readUInt16BE(at);
  return payload.toString('utf8', at + 2, at + 2 + length);
}

function readLengthPrefixed(payload, offset) {
  if (payload.length < offset + 2) return null;
  const length = payload.readUInt16BE(offset);
  const next = offset + 2 + length;
  if (next > payload.length) return null;
  return { value: payload.toString('utf8', offset + 2, next), next };
}





function measureAmf0Value(payload, offset) {
  const marker = payload[offset];
  switch (marker) {
    case 0x00: return within(payload, offset + 9);
    case 0x01: return within(payload, offset + 2);
    case 0x02: {
      const text = readLengthPrefixed(payload, offset + 1);
      return text ? text.next : undefined;
    }
    case 0x03: return measureMembers(payload, offset + 1);
    case 0x05: case 0x06: case 0x0d: return within(payload, offset + 1);
    case 0x07: return within(payload, offset + 5);
    case 0x08: return measureMembers(payload, offset + 5);
    case 0x0a: {
      if (payload.length < offset + 5) return undefined;
      return measureDense(payload, offset + 5, payload.readUInt32BE(offset + 1));
    }
    case 0x0b: return within(payload, offset + 11);
    case 0x0c: case 0x0f: {
      if (payload.length < offset + 5) return undefined;
      return within(payload, offset + 5 + payload.readUInt32BE(offset + 1));
    }
    case 0x10: {
      const className = readLengthPrefixed(payload, offset + 1);
      return className ? measureMembers(payload, className.next) : undefined;
    }
    case 0x11: return measureAmf3Value(payload, offset + 1);
    default: return undefined;
  }
}




function measureMembers(payload, offset) {
  for (;;) {
    if (payload.length < offset + 3) return undefined;
    if (payload[offset] === 0 && payload[offset + 1] === 0 && payload[offset + 2] === 0x09) {
      return offset + 3;
    }
    const name = readLengthPrefixed(payload, offset);
    if (!name) return undefined;
    offset = measureAmf0Value(payload, name.next);
    if (offset === undefined) return undefined;
  }
}

function measureDense(payload, offset, count) {
  for (let i = 0; i < count; i++) {
    offset = measureAmf0Value(payload, offset);
    if (offset === undefined) return undefined;
  }


  if (payload.length >= offset + 3 && payload[offset] === 0
    && payload[offset + 1] === 0 && payload[offset + 2] === 0x09) return offset + 3;
  return within(payload, offset);
}

function readUInt29(payload, offset) {
  let value = 0;
  let at = offset;
  for (let i = 0; i < 4; i++, at++) {
    if (at >= payload.length) return null;
    const byte = payload[at];
    if (i < 3) {
      value = (value << 7) | (byte & 0x7f);
      if ((byte & 0x80) === 0) return { value, next: at + 1 };
    } else {
      value = (value << 8) | byte;
    }
  }
  return { value, next: at };
}






function measureAmf3Value(payload, offset) {
  const marker = payload[offset];
  switch (marker) {
    case 0x00: case 0x01: case 0x02: case 0x03: return within(payload, offset + 1);
    case 0x04: return within(payload, offset + 2);
    case 0x05: return within(payload, offset + 9);
    case 0x06: case 0x07: case 0x0b: case 0x0c: {
      const text = readAmf3StringHeader(payload, offset + 1);
      return text ? within(payload, text.next + text.length) : undefined;
    }
    case 0x08: {
      const header = readUInt29(payload, offset + 1);
      if (!header) return undefined;
      return (header.value & 1) === 0 ? within(payload, header.next)
        : within(payload, header.next + 8);
    }
    default: return undefined;
  }
}



function readAmf3StringHeader(payload, offset) {
  const header = readUInt29(payload, offset);
  if (!header) return null;
  return {
    length: (header.value & 1) === 0 ? 0 : header.value >> 1,
    next: header.next,
  };
}

const within = (payload, offset) => (offset <= payload.length ? offset : undefined);










class SharedObjectRoom {
  constructor(name, hooks = {}) {
    this.name = name;
    this.members = new Set();
    this.properties = new Map();
    this.hooks = hooks;
  }

  use(session) {
    this.members.add(session);







    const bag = this.bagBytes();
    const events = [[SO_USE_SUCCESS, Buffer.alloc(0)]];
    if (bag.length) events.push([SO_CHANGE, bag]);
    session.sharedObjectEvents(this.name, events);
  }

  change(session, body) {
    const { entries, complete } = readSharedObjectEntries(body);
    if (entries.length === 0) {
      trace(`[so] ${this.name}: change body held nothing readable (${body.length} bytes)`);
      return;
    }
    if (!complete) {
      trace(`[so] ${this.name}: change body read as ${entries.length} entries, `
        + 'the last taking the rest of it');
    }
    const departed = [];
    for (const entry of entries) {
      entry.by = session;
      this.properties.set(entry.name, entry);
      if (this.hooks.onEntry && this.hooks.onEntry(entry) === true) departed.push(entry);
    }
    const changed = Buffer.concat(entries.map((entry) => entry.bytes));



    session.sharedObject(this.name, SO_SUCCESS, changed);
    for (const member of this.members) {
      if (member !== session) member.sharedObject(this.name, SO_CHANGE, changed);
    }


    if (departed.length) this.remove(departed);
  }

  message(session, body) {




    if (readSharedObjectHandler(body) === '') return;
    for (const member of this.members) {
      member.sharedObject(this.name, SO_SEND_MESSAGE, body);
    }
  }

 
  remove(entries) {
    this.removeNames(entries.map((entry) => entry.name));
  }




  removeNames(names) {
    const forgotten = [];
    for (const name of names) {
      const entry = this.properties.get(name);
      if (!entry) continue;
      this.properties.delete(name);
      forgotten.push(entry);
    }
    if (forgotten.length === 0) return;
    const body = Buffer.concat(forgotten.map((entry) => entry.nameBytes));
    for (const member of this.members) member.sharedObject(this.name, SO_REMOVE, body);
  }

  bagBytes() {
    return Buffer.concat([...this.properties.values()].map((entry) => entry.bytes));
  }

 
  forget(session) {
    this.members.delete(session);
    const abandoned = [...this.properties.values()].filter((entry) => entry.by === session);
    this.remove(abandoned);
    return abandoned;
  }

  get isDead() {
    return this.members.size === 0 && this.properties.size === 0;
  }
}





class SharedObjectRegistry {
  constructor(hooks = {}) {
    this.rooms = new Map();
    this.hooks = hooks;
  }

  room(name) {
    let room = this.rooms.get(name);
    if (!room) {
      room = new SharedObjectRoom(name, this.hooks);
      this.rooms.set(name, room);
    }
    return room;
  }

  handle(session, frame) {
    switch (frame.event) {
      case SO_USE: case SO_ACQUIRE:
        this.room(frame.name).use(session);
        break;
      case SO_REQUEST_CHANGE:
        this.room(frame.name).change(session, frame.data);
        break;
      case SO_SEND_MESSAGE:
        this.room(frame.name).message(session, frame.data);
        break;
      case SO_REQUEST_REMOVE: {
        const room = this.room(frame.name);
        room.removeNames(readSharedObjectNames(frame.data).names);
        this.collect(room);
        break;
      }
      case SO_RELEASE:
        this.leave(session);
        break;
      case SO_SUCCESS: case SO_CHANGE: case SO_CLEAR:

        break;
      default:
        trace(`[so] ${frame.name}: unhandled event ${frame.event}`);
    }
  }

 
  leave(session) {
    for (const room of this.rooms.values()) {
      room.forget(session);
      this.collect(room);
    }
  }



  collect(room) {
    if (room.isDead) this.rooms.delete(room.name);
  }
}

module.exports = {
  SharedObjectRoom,
  SharedObjectRegistry,
  readSharedObjectEntries,
  readSharedObjectNames,
  measureAmf0Value,
};
