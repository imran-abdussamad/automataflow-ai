const { test } = require('node:test');
const assert = require('node:assert/strict');

const { RoofingSmsConversationService } = require('../dist/phone/roofing-sms-conversation.service');

function makeHarness() {
  const route = {
    id: 'route-sms-1',
    organisationId: 'org-sms-1',
    twilioNumber: '+15551234567',
    mode: 'dedicated_number',
    forwardTo: '+15557654321',
    enabled: true,
  };
  let state = {
    id: 'conversation-1',
    status: 'active',
    damageType: null,
    urgency: null,
    activeLeak: null,
    propertyAddress: null,
    lastQuestion: 'damage_type',
    requiresHuman: false,
  };
  const seen = new Set();
  const replies = [];
  const processed = [];
  const cancelled = [];
  const routes = {
    findByTwilioNumber: async (number) => number === route.twilioNumber ? route : undefined,
  };
  const persistence = {
    recordInbound: async (_route, payload) => {
      if (seen.has(payload.MessageSid)) return { conversation: { ...state }, duplicate: true };
      seen.add(payload.MessageSid);
      return { conversation: { ...state }, duplicate: false };
    },
    updateConversation: async (next) => { state = { ...next }; },
    cancelPendingReplies: async (conversationId) => { cancelled.push(conversationId); },
    enqueueReply: async (_route, conversation, payload, body) => {
      replies.push({ conversation: { ...conversation }, payload, body });
      return 'outbox-' + replies.length;
    },
  };
  const outbox = { processById: async (id) => processed.push(id) };
  const bookingSelections = [];
  const emergencyAlerts = [];
  const bookingCoordinator = {
    notifyEmergencyOwner: async (_route, conversation, payload) => {
      emergencyAlerts.push({ conversation: { ...conversation }, payload });
      return true;
    },
    offerSlots: async (_route, conversation, payload) => {
      replies.push({
        conversation: { ...conversation },
        payload,
        body: 'Thanks. Please choose an inspection time:\\n1) Tue, Dec 15 at 9:00 AM\\n2) Tue, Dec 15 at 12:00 PM\\n3) Tue, Dec 15 at 3:00 PM\\nReply 1, 2, or 3 to book.',
      });
      return true;
    },
    handleCustomerReply: async (_route, conversation, payload, message) => {
      bookingSelections.push(message);
      replies.push({
        conversation: { ...conversation },
        payload,
        body: 'Your inspection time selection is being processed.',
      });
      return true;
    },
  };
  const service = new RoofingSmsConversationService(routes, persistence, outbox, bookingCoordinator);
  return {
    service, route, replies, processed, cancelled, bookingSelections, emergencyAlerts,
    get state() { return { ...state }; },
  };
}

function sms(MessageSid, Body) {
  return {
    MessageSid,
    From: '+15550001111',
    To: '+15551234567',
    Body,
  };
}

test('roof leak conversation identifies an active leak, collects address, and hands off without claiming a booking', async () => {
  const h = makeHarness();

  await h.service.handleInbound(sms('SM-LEAK-1', 'My roof is leaking'));
  assert.equal(h.state.damageType, 'roof_leak');
  assert.equal(h.state.lastQuestion, 'active_leak');
  assert.match(h.replies[0].body, /water actively coming/i);

  await h.service.handleInbound(sms('SM-LEAK-2', 'Yes'));
  assert.equal(h.state.activeLeak, true);
  assert.equal(h.state.urgency, 'emergency');
  assert.equal(h.state.status, 'human_handoff');
  assert.equal(h.state.requiresHuman, true);
  assert.equal(h.state.lastQuestion, 'property_address');
  assert.equal(h.emergencyAlerts.length, 0);
  assert.match(h.replies[1].body, /full address/i);

  await h.service.handleInbound(sms('SM-LEAK-3', '123 Main Street, Austin, TX 78701'));
  assert.equal(h.state.propertyAddress, '123 Main Street, Austin, TX 78701');
  assert.equal(h.state.status, 'human_handoff');
  assert.equal(h.state.requiresHuman, true);
  assert.match(h.replies[2].body, /marked this request as urgent/i);
  assert.match(h.replies[2].body, /No inspection time has been booked yet/i);
  assert.equal(h.emergencyAlerts.length, 1);
  assert.equal(h.emergencyAlerts[0].payload.From, '+15550001111');
  assert.equal(h.emergencyAlerts[0].conversation.propertyAddress, '123 Main Street, Austin, TX 78701');
  assert.equal(h.processed.length, 3);
});

test('storm damage conversation collects urgency and property address', async () => {
  const h = makeHarness();

  await h.service.handleInbound(sms('SM-STORM-1', 'Storm damage to my roof'));
  assert.equal(h.state.damageType, 'storm_damage');
  assert.equal(h.state.lastQuestion, 'urgency');

  await h.service.handleInbound(sms('SM-STORM-2', 'I need someone today'));
  assert.equal(h.state.urgency, 'urgent');
  assert.equal(h.state.lastQuestion, 'property_address');

  await h.service.handleInbound(sms('SM-STORM-3', '45 Oak Avenue, Dallas, TX 75201'));
  assert.equal(h.state.status, 'human_handoff');
  assert.equal(h.state.requiresHuman, true);
  assert.match(h.replies[2].body, /choose an inspection time/i);
  assert.match(h.replies[2].body, /Reply 1, 2, or 3/i);
});


test('qualified non-emergency customer can choose an inspection slot by SMS', async () => {
  const h = makeHarness();

  await h.service.handleInbound(sms('SM-BOOK-1', 'Storm damage to my roof'));
  await h.service.handleInbound(sms('SM-BOOK-2', 'I need someone today'));
  await h.service.handleInbound(sms('SM-BOOK-3', '45 Oak Avenue, Dallas, TX 75201'));
  assert.match(h.replies[2].body, /choose an inspection time/i);

  await h.service.handleInbound(sms('SM-BOOK-4', '2'));
  assert.deepEqual(h.bookingSelections, ['2']);
  assert.match(h.replies[3].body, /selection is being processed/i);
});

test('STOP records opt-out and subsequent customer messages are not answered', async () => {
  const h = makeHarness();

  await h.service.handleInbound(sms('SM-STOP-1', 'STOP'));
  assert.equal(h.state.status, 'opted_out');
  assert.equal(h.replies.length, 0);
  assert.deepEqual(h.cancelled, ['conversation-1']);

  await h.service.handleInbound(sms('SM-STOP-2', 'My roof is leaking'));
  assert.equal(h.replies.length, 0);
  assert.equal(h.state.status, 'opted_out');
});

test('duplicate Twilio MessageSid is processed only once', async () => {
  const h = makeHarness();
  const payload = sms('SM-DUPLICATE-1', 'I need a roof inspection');

  await h.service.handleInbound(payload);
  await h.service.handleInbound(payload);

  assert.equal(h.replies.length, 1);
  assert.equal(h.processed.length, 1);
});

test('START restores an opted-out conversation and sends confirmation', async () => {
  const h = makeHarness();

  await h.service.handleInbound(sms('SM-START-1', 'STOP'));
  await h.service.handleInbound(sms('SM-START-2', 'START'));

  assert.equal(h.state.status, 'active');
  assert.equal(h.state.lastQuestion, 'damage_type');
  assert.match(h.replies[0].body, /opted back in/i);
});

test('unknown Twilio numbers are ignored', async () => {
  const h = makeHarness();
  await h.service.handleInbound({
    ...sms('SM-UNKNOWN-1', 'Hello'),
    To: '+15559999999',
  });

  assert.equal(h.replies.length, 0);
});
