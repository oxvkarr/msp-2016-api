'use strict';











const MAX_AGE_MS = 120000;
const MAX_ENTRIES = 400;

const pending = [];

function rememberOutgoing(entry) {
  if (!entry || !entry.senderId || !entry.recipientId) return;
  pending.push({
    senderId: Number(entry.senderId),
    recipientId: Number(entry.recipientId),
    conversationId: entry.conversationId == null ? null : String(entry.conversationId),
    text: String(entry.text == null ? '' : entry.text),
    whitelistedMessage: String(entry.whitelistedMessage == null ? '' : entry.whitelistedMessage),
    blacklistedMessage: String(entry.blacklistedMessage == null ? '' : entry.blacklistedMessage),
    timestamp: Number(entry.timestamp) || Date.now(),
    storedAt: Date.now(),
  });
  if (pending.length > MAX_ENTRIES) pending.splice(0, pending.length - MAX_ENTRIES);
}

function takeOutgoing(senderId, recipientId) {
  const now = Date.now();



  for (let i = pending.length - 1; i >= 0; i -= 1) {
    const item = pending[i];
    if (item.senderId !== Number(senderId) || item.recipientId !== Number(recipientId)) continue;
    pending.splice(i, 1);
    if (now - item.storedAt > MAX_AGE_MS) return null;
    return item;
  }
  return null;
}

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

async function takeOutgoingWithRetry(senderId, recipientId, attempts = 6, delayMs = 200) {
  for (let i = 0; i < attempts; i += 1) {
    const hit = takeOutgoing(senderId, recipientId);
    if (hit) return hit;
    await sleep(delayMs);
  }
  return null;
}

module.exports = { rememberOutgoing, takeOutgoing, takeOutgoingWithRetry };
