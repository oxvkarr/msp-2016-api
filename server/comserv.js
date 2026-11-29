




















const crypto = require('crypto');
const { trace, startRtmpServer } = require('./rtmp-server');
const { SharedObjectRegistry } = require('./shared-object');
const { decodeAmf0Value } = require('./amf0-codec');

const COM_SERV_SUFFIX = '_ComServ';
const OPERATOR_SUFFIX = '_OPERATOR';



const ROOM_CAPACITY = 25;
const MAX_ROOM_INSTANCES = 10;



const isActorKey = (key) => /^\d+$/.test(key);




const LEAVING_RECORD = Buffer.concat([
  Buffer.from('actorAction', 'utf8'),
  Buffer.from([0x02, 0x00, 0x04]),
  Buffer.from('exit', 'utf8'),
]);

function actorLeftRoom(entry) {
  if (!isActorKey(entry.name)) return false;
  if (entry.bytes.indexOf(LEAVING_RECORD) >= 0) return true;
  const record = decodeAmf0Value(entry.bytes.subarray(entry.nameBytes.length));
  return !!record && record.actorAction === 'exit';
}

function numberArg(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed !== 0 ? parsed : fallback;
}

class ChatApplication {
  constructor(options = {}) {


    this.salt = options.salt || crypto.randomBytes(8).toString('hex');



    this.host = options.serverName || require('./config').socketHostFor();
    this.capacity = options.roomCapacity || ROOM_CAPACITY;
    this.maxInstances = options.maxInstances || MAX_ROOM_INSTANCES;
    this.instances = new Map();
    this.online = new Set();
    this.registry = new SharedObjectRegistry({ onEntry: actorLeftRoom });
  }

  stateFor(session) {
    if (!session.chat) session.chat = { actorId: 0, ident: '', roomId: '' };
    return session.chat;
  }

  onConnect(session, args) {
    const app = session.connectedApp || '';
    const state = this.stateFor(session);
    state.actorId = numberArg(args[0], 0);
    state.operator = app.endsWith(OPERATOR_SUFFIX);
    state.com = app.endsWith(COM_SERV_SUFFIX);
    if (state.com) this.online.add(session);
    trace(`[chat] ${app} actor=${state.actorId} channel=${state.com ? 'com' : 'room'}`);
    return { ok: true };
  }

  onClose(session) {
    this.online.delete(session);
    this.registry.leave(session);
  }

  onSharedObject(session, frame) {
    this.registry.handle(session, frame);
  }

  onInvoke(session, name, args, command) {
    if (!METHODS[name]) {
      const state = this.stateFor(session);
      trace(`[chat] ${session.connectedApp} ${name} unhandled `
        + `(room=${state.roomId} args=${args.length})`);
      return;
    }
    this[name](session, args, command);
  }

 
  reply(session, command, value) {
    if (!command.transactionId) return;
    session.result(command.transactionId, value);
  }



  getSalt(session, args, command) {
    this.reply(session, command, this.salt);
  }




  doPersistConnections(session, args, command) {
    this.reply(session, command, false);
  }

  getOnlineCount(session, args, command) {
    this.reply(session, command, this.online.size);
  }







  acceptRoom(session, command, ident, roomId) {
    const state = this.stateFor(session);
    state.ident = ident;
    state.roomId = roomId;
    trace(`[chat] ${session.connectedApp} ${ident} -> ${roomId}`);
    this.reply(session, command, { loc: this.occupancy(roomId), roomId });
  }

  requestRoom(session, args, command) {
    const ident = String(args[0] || '');
    const state = this.stateFor(session);
    state.actorId = numberArg(args[1], state.actorId);
    this.acceptRoom(session, command, ident, this.openRoomInstance(ident));
  }




  joinRoom(session, args, command) {
    const ident = String(args[1] || '');
    const state = this.stateFor(session);
    state.actorId = numberArg(args[0], state.actorId);
    this.acceptRoom(session, command, ident, ident);
  }

  joinPrivateRoom(session, args, command) {
    const ident = String(args[0] || '');
    const state = this.stateFor(session);
    state.actorId = numberArg(args[1], state.actorId);
    const invited = String(args[2] || '');
    this.acceptRoom(session, command, ident, invited || this.openRoomInstance(ident));
  }

  connectToChatRoom(session, args) {
    const state = this.stateFor(session);
    state.roomId = String(args[1] || state.roomId);
  }

  leaveChatRoom(session, args) {
    const room = this.registry.rooms.get(String(args[1] || ''));
    if (room) room.removeNames([String(args[0])]);
    this.stateFor(session).roomId = '';
  }

  openRoomInstance(ident) {
    const created = this.instances.get(ident) || [];
    for (const roomId of created) {
      if (this.occupancy(roomId) < this.capacity) return roomId;
    }
    if (created.length >= this.maxInstances) return 'FULL';
    const roomId = `${ident}_${created.length + 1}`;
    this.instances.set(ident, [...created, roomId]);
    return roomId;
  }



  occupancy(roomId) {
    const room = this.registry.rooms.get(roomId);
    if (!room) return 0;
    let actors = 0;
    for (const key of room.properties.keys()) if (isActorKey(key)) actors++;
    return actors;
  }

  getRoomNameList(session, args, command) {
    const state = this.stateFor(session);
    const siblings = this.instances.get(state.ident) || [];
    const rooms = siblings.length ? siblings : [state.roomId].filter(Boolean);
    const list = {};
    rooms.forEach((roomId, at) => {
      const actors = this.occupancy(roomId);
      list[at + 1] = { roomId, actorCount: actors, isFull: actors >= this.capacity };
    });
    this.reply(session, command, list);
  }




  getNextAppServ(session, args, command) {
    const app = session.connectedApp || '';
    const target = app.endsWith(OPERATOR_SUFFIX)
      ? app.slice(0, -OPERATOR_SUFFIX.length) : app;
    this.reply(session, command, `${this.host}/${target}`);
  }
}

const METHODS = Object.fromEntries([
  'getSalt', 'doPersistConnections', 'getOnlineCount',
  'requestRoom', 'joinRoom', 'joinPrivateRoom', 'connectToChatRoom', 'leaveChatRoom',
  'getRoomNameList', 'getNextAppServ',
].map((name) => [name, name]));

function startChatServer(options = {}) {
  const app = new ChatApplication(options);
  app.server = startRtmpServer(app, options);
  return app;
}

module.exports = { ChatApplication, actorLeftRoom, startChatServer };
