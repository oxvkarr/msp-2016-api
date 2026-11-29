'use strict';











const { SealedObject, encode } = require('./amf3');
const xmpp = require('./xmpp-server');

const GREETING_REWARDS = { fame: 3500, money: 500 };


const GREETING_ANIMS = {
  1: 'dance1',
  2: 'valentines_2014_fireworkkiss_dg',
  3: 'Handgesture2',
  4: 'Wave',
};


function greetingBackgroundIndex(typeId) {
  return Math.max(0, Math.min(3, (Number(typeId) || 1) - 1));
}



function buildGreetingItems(typeId) {
  const type = Number(typeId) || 1;
  const anim = GREETING_ANIMS[type] || 'Wave';
  let n = 0;
  const item = (entityType, entityId, filename) => ({
    SpecialsGreetingItemId: type * 100 + (++n),
    GreetingTypeId: type,
    EntityType: entityType,
    EntityId: entityId,
    Filename: filename || '',
    ClothesCategoryId: 0,
    giverFame: GREETING_REWARDS.fame,
    giverMoney: GREETING_REWARDS.money,
    receiverFame: GREETING_REWARDS.fame,
    receiverMoney: GREETING_REWARDS.money,
  });
  return [
    item('FAME', GREETING_REWARDS.fame),
    item('MONEY', GREETING_REWARDS.money),
    item('ANIMATION', 0, anim),
    item('BACKGROUND', greetingBackgroundIndex(type)),
  ];
}



function greetingRewardData() {
  return {
    giverFame: GREETING_REWARDS.fame,
    giverMoney: GREETING_REWARDS.money,
    receiverFame: GREETING_REWARDS.fame,
    receiverMoney: GREETING_REWARDS.money,
    recieverFame: GREETING_REWARDS.fame,
    recieverMoney: GREETING_REWARDS.money,
  };
}

function legacyNotificationBody(payload) {
  return encode(new SealedObject('NotificationLegacyObject', [
    { name: 'payload', value: payload },
  ])).toString('base64');
}

function sendNotification(recipientId, payload, senderId) {
  return xmpp.sendNotificationBody(Number(recipientId), legacyNotificationBody(payload), Number(senderId));
}

function sendSpecialGreeting({ senderId, senderName, receiverId, greetingTypeId }) {
  const typeId = Number(greetingTypeId) || 1;
  const payload = {
    actorId: Number(senderId),
    friendId: Number(receiverId),
    actorName: String(senderName || ''),
    userName: String(senderName || ''),
    type: 'SPECIAL_GREETING',
    greetingItems: buildGreetingItems(typeId),
    data: greetingRewardData(),
  };
  const delivered = sendNotification(receiverId, payload, senderId);
  if (delivered) {
    console.log(`[XMPP] special greeting pushed sender=${senderId} receiver=${receiverId} type=${typeId}`);
  }
  return delivered;
}



function sendAutograph({ giverId, giverName, receiverId }) {
  const payload = {
    actorId: Number(giverId),
    friendId: Number(receiverId),
    actorName: String(giverName || ''),
    userName: String(giverName || ''),
    type: 'AUTOGRAPH',
  };
  const delivered = sendNotification(receiverId, payload, giverId);
  if (delivered) {
    console.log(`[XMPP] autograph pushed giver=${giverId} receiver=${receiverId}`);
  }
  return delivered;
}

module.exports = {
  buildGreetingItems,
  greetingRewardData,
  legacyNotificationBody,
  sendAutograph,
  sendNotification,
  sendSpecialGreeting,
};
