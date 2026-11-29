'use strict';















const express = require('express');
const db = require('./database');
const amf3 = require('./amf3');
const chatDelivery = require('./chat-delivery');

const router = express.Router();
const postForm = express.urlencoded({ extended: false, limit: '1mb' });
const rawBody = express.raw({ type: '*/*', limit: '10mb' });

function sendJson(res, value) {
  res.type('application/json').send(JSON.stringify(value));
}

function parseIdList(value) {
  const ids = [];
  for (const part of String(value == null ? '' : value).split(',')) {
    const n = Number(part.trim());
    if (Number.isFinite(n) && n > 0 && !ids.includes(n)) ids.push(n);
  }
  return ids;
}

function emptyConversation(conversationId, actorId) {
  return {
    ConversationId: String(conversationId || ''),
    LatestActivity: 0,
    ActiveMonths: [],
    Members: [Number(actorId)],
    HasUnread: false,
    ConversationStatus: 1,
    MessageType: 1,
    Muted: false,
    GroupConversation: null,
    LatestMessage: null,
  };
}

function withLatestMessageFallback(conversation, actorId) {











  if (conversation && conversation.LatestMessage == null) {
    return Object.assign({}, conversation, {
      LatestMessage: {
        EntityId: '',
        Timestamp: Number(conversation.LatestActivity) || Date.now(),
        SenderId: Number(actorId) || 0,
        RawMsg: ' ',
        WhiteListMsg: '',
        BlackListMsg: '',
        LastTimeUUID: '',
      },
    });
  }
  return conversation;
}

const STATUS_OK = { StatusCode: 200, StatusDescription: 'OK' };

const GET_ACTIONS = {
  GetConversations: async (req, actorId) => {
    const list = await db.listConversations(actorId, req.query.latestTimestamp, req.query.pageSize);
    return (list || []).map((conv) => withLatestMessageFallback(conv, actorId));
  },
  GetActiveGroupConversations: async (req, actorId) => {
    const list = await db.listConversations(actorId, null, 200);
    return (list || [])
      .filter((conv) => conv.GroupConversation != null)
      .map((conv) => withLatestMessageFallback(conv, actorId));
  },
  GetUserConversationStates: async (req, actorId) => db.userConversationStates(actorId),
  GetConversation: async (req, actorId) => {
    const conv = await db.getConversationForActor(req.query.conversationId, actorId);
    return withLatestMessageFallback(
      conv || emptyConversation(req.query.conversationId, actorId),
      actorId
    );
  },
  GetMessages: async (req, actorId) => db.listMessagesForActor(
    req.query.conversationId, actorId, req.query.latestTimestamp, req.query.pageSize
  ),

  GetCassandraMessages: async (req, actorId) => db.listMessagesForActor(
    req.query.conversationId, actorId, null, req.query.pageSize
  ),
  GetNewMessageCount: async (req, actorId) => db.newMessageCount(actorId),
  CreateConversation: async (req, actorId) => db.createConversationForActor(
    actorId, parseIdList(req.query.addedUsers), req.query.conversationName
  ),
  AddUsersToConversation: async (req, actorId) => {
    const ok = await db.addUsersToConversation(
      actorId, req.query.conversationId, parseIdList(req.query.addedUsers)
    );
    return ok ? STATUS_OK : { StatusCode: 404, StatusDescription: 'NOT_FOUND' };
  },
  RenameConversation: async (req, actorId) => {
    await db.renameConversation(req.query.conversationId, req.query.newName);
    return String(req.query.conversationId || '');
  },
};



const GET_FALLBACKS = {
  GetNewMessageCount: 0,
  GetUserConversationStates: { ActiveGroupConversations: [], MutedConversations: [] },
  CreateConversation: '',
  RenameConversation: '',
  AddUsersToConversation: { StatusCode: 401, StatusDescription: 'UNAUTHORIZED' },
};

router.get('/api/Message/:action', async (req, res) => {
  const key = Object.keys(GET_ACTIONS).find(
    (name) => name.toLowerCase() === String(req.params.action).toLowerCase()
  );
  if (!key) {
    res.status(404).send('');
    return;
  }
  const actorId = await db.findActorIdByTicket(req.query.ticket);
  if (!actorId) {
    sendJson(res, GET_FALLBACKS[key] !== undefined ? GET_FALLBACKS[key] : []);
    return;
  }
  try {
    sendJson(res, await GET_ACTIONS[key](req, actorId));
  } catch (e) {
    console.log(`[MSG] ${key} failed actor=${actorId}: ${e && e.message}`);
    sendJson(res, GET_FALLBACKS[key] !== undefined ? GET_FALLBACKS[key] : []);
  }
});

function postedConversationId(req) {
  const body = req.body;
  if (Buffer.isBuffer(body)) return body.toString('utf8').replace(/^=/, '').trim();
  if (typeof body === 'string') return body.replace(/^=/, '').trim();
  if (body && typeof body === 'object') {
    if (body[''] != null) return String(body['']).trim();
    if (body.conversationId != null) return String(body.conversationId).trim();
    const first = Object.keys(body)[0];
    if (first !== undefined) return String(body[first]).trim();
  }
  return '';
}

const POST_ACTIONS = {
  MarkRead: (actorId, conversationId) => db.markConversationRead(actorId, conversationId),


  SetConversationHidden: (actorId, conversationId) => db.setConversationHidden(actorId, conversationId, true),
  MuteConversation: (actorId, conversationId) => db.toggleConversationMute(actorId, conversationId),
  LeaveConversation: (actorId, conversationId) => db.leaveConversation(actorId, conversationId),
};

router.post('/api/Message/:action', postForm, async (req, res) => {
  const key = Object.keys(POST_ACTIONS).find(
    (name) => name.toLowerCase() === String(req.params.action).toLowerCase()
  );
  if (!key) {
    res.status(404).send('');
    return;
  }
  const actorId = await db.findActorIdByTicket(req.query.ticket);
  const conversationId = postedConversationId(req);
  if (!actorId || !conversationId) {
    sendJson(res, { StatusCode: 401, StatusDescription: 'UNAUTHORIZED' });
    return;
  }
  try {
    await POST_ACTIONS[key](actorId, conversationId);
    sendJson(res, STATUS_OK);
  } catch (e) {
    console.log(`[MSG] ${key} failed actor=${actorId} conv=${conversationId}: ${e && e.message}`);
    sendJson(res, { StatusCode: 500, StatusDescription: 'ERROR' });
  }
});

function invalidInputError(errorNum, errorStr) {
  return amf3.encode(new amf3.SealedObject('com.moviestarplanet.messenger.model.InvalidInputError', [
    { name: 'errorNum', value: Number(errorNum) || 0 },
    { name: 'errorStr', value: String(errorStr || '') },
  ]));
}

router.post('/Message', rawBody, async (req, res) => {
  const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  let request = null;
  try {
    request = buffer.length > 0 ? amf3.decode(buffer) : null;
  } catch (e) {
    console.log(`[MSG] /Message decode failed (${buffer.length} bytes): ${e && e.message}`);
    console.log(`[MSG] body hex=${buffer.subarray(0, 96).toString('hex')}`);
  }

  const sessionId = request && request.sessionId != null ? String(request.sessionId) : '';
  const actorId = sessionId ? await db.findActorIdByTicket(sessionId) : null;
  if (!actorId) {
    console.log(`[MSG] /Message rejected: invalid session (bytes=${buffer.length})`);
    res.status(200).type('application/x-amf').send(invalidInputError(301, 'Session not found'));
    return;
  }

  const message = request && request.message != null ? String(request.message) : '';
  let otherActors = request && Array.isArray(request.otherActors) ? request.otherActors : [];



  const permitted = [];
  for (const id of otherActors) {
    if (await db.isBlockedEither(actorId, Number(id))) {
      console.log(`[MSG] AddMessage refused actor=${actorId} -> ${id}: blocked`);
      continue;
    }
    permitted.push(id);
  }
  otherActors = permitted;
  let saved = [];
  try {
    saved = await db.saveChatMessage(actorId, message, otherActors);
  } catch (e) {
    console.log(`[MSG] AddMessage persist failed actor=${actorId}: ${e && e.message}`);
  }
  for (const doc of saved) {
    chatDelivery.rememberOutgoing({
      senderId: actorId,
      recipientId: doc.recipientId,
      conversationId: doc.conversationId,
      text: doc.rawMsg,
      whitelistedMessage: doc.whiteListMsg,
      blacklistedMessage: doc.blackListMsg,
      timestamp: doc.timestamp,
    });
  }
  console.log(`[MSG] AddMessage actor=${actorId} recipients=${otherActors.length} stored=${saved.length}`);
  res.status(200).type('application/x-amf').send(Buffer.alloc(0));
});

module.exports = router;
