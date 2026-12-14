const { test } = require('node:test');
const assert = require('node:assert/strict');

const {
  buildTwilioSignature,
  verifyTwilioSignature,
} = require('../dist/phone/twilio-signature.service');
const { PhoneService } = require('../dist/phone/phone.service');
const { isMissedDialStatus } = require('../dist/phone/twiml');

function makeHarness(mode = 'dedicated_number') {
  const route = {
    id: 'route-1',
    organisationId: 'roofer-one',
    twilioNumber: '+15551234567',
    mode,
    forwardTo: mode === 'dedicated_number' ? '+15557654321' : undefined,
    businessNumber: mode === 'existing_number_forward' ? '+15550001111' : undefined,
    enabled: true,
  };
  const calls = [];
  const outcomes = [];
  const queued = [];
  const processed = [];
  const keys = new Set();

  const routes = {
    findByTwilioNumber: async (number) => number === route.twilioNumber ? route : undefined,
  };
  const persistence = {
    recordIncomingCall: async (selectedRoute, payload) => calls.push({ selectedRoute, payload }),
    recordDialOutcome: async (selectedRoute, payload) => outcomes.push({ selectedRoute, payload }),
    enqueueMissedCallSms: async (selectedRoute, payload, body) => {
      const key = selectedRoute.organisationId + ':' + payload.CallSid + ':missed-call-initial';
      if (keys.has(key)) return null;
      keys.add(key);
      const item = { id: 'outbox-' + queued.length, selectedRoute, payload, body };
      queued.push(item);
      return { id: item.id };
    },
  };
  const outbox = {
    processById: async (id) => processed.push(id),
  };

  return { service: new PhoneService(routes, persistence, outbox), route, calls, outcomes, queued, processed };
}

test('Twilio signature validation accepts the exact URL and complete form parameters', () => {
  const token = 'test-auth-token';
  const url = 'https://api.example.test/api/v1/webhooks/twilio/voice?source=phone';
  const params = { To: '+15551234567', From: '+15557654321', CallSid: 'CA123', AccountSid: 'AC123' };
  const signature = buildTwilioSignature(token, url, params);

  assert.equal(verifyTwilioSignature(token, url, params, signature), true);
  assert.equal(verifyTwilioSignature(token, url, { ...params, From: '+15550000000' }, signature), false);
  assert.equal(verifyTwilioSignature(token, url + '&changed=1', params, signature), false);
});

test('Twilio signature matches the published HMAC-SHA1 form-webhook example', () => {
  const url = 'https://example.com/myapp.php?foo=1&bar=2';
  const params = {
    Digits: '1234',
    To: '+18005551212',
    From: '+14158675310',
    Caller: '+14158675310',
    CallSid: 'CA1234567890ABCDE',
  };

  assert.equal(
    buildTwilioSignature('12345', url, params),
    'L/OH5YylLD5NRKLltdqwSvS0BnU=',
  );
});

test('dedicated-number mode persists the incoming call and returns dial TwiML', async () => {
  process.env.TWILIO_WEBHOOK_BASE_URL = 'https://api.example.test';
  const harness = makeHarness('dedicated_number');
  const payload = {
    CallSid: 'CA-DEDICATED-1',
    From: '+15550001111',
    To: '+15551234567',
  };

  const xml = await harness.service.handleIncomingCall(payload);

  assert.match(xml, /<Dial/);
  assert.match(xml, /timeout="20"/);
  assert.match(xml, /twilioNumber=%2B15551234567/);
  assert.equal(harness.calls.length, 1);
  assert.equal(harness.queued.length, 0);
});

test('dedicated-number mode queues one SMS only after a missed dial outcome', async () => {
  const harness = makeHarness('dedicated_number');
  const payload = {
    CallSid: 'CA-DEDICATED-2',
    From: '+15550001111',
    To: '+15557654321',
    DialCallStatus: 'no-answer',
  };

  await harness.service.handleDialResult(payload, '+15551234567');
  await harness.service.handleDialResult(payload, '+15551234567');

  assert.equal(harness.outcomes.length, 2);
  assert.equal(harness.queued.length, 1);
  assert.equal(harness.processed.length, 1);
  assert.equal(harness.queued[0].payload.From, '+15550001111');
  assert.match(harness.queued[0].body, /Reply STOP to opt out/);
});

test('existing-number conditional forwarding queues a text without redialling the roofer', async () => {
  const harness = makeHarness('existing_number_forward');
  const payload = {
    CallSid: 'CA-EXISTING-1',
    From: '+15557654321',
    To: '+15551234567',
  };

  const xml = await harness.service.handleIncomingCall(payload);

  assert.match(xml, /<Hangup\/>/);
  assert.equal(harness.calls.length, 0);
  assert.equal(harness.queued.length, 1);
  assert.equal(harness.processed.length, 1);
  assert.equal(harness.queued[0].payload.From, '+15557654321');
});

test('answered dedicated calls do not enqueue a missed-call text', async () => {
  const harness = makeHarness('dedicated_number');
  await harness.service.handleDialResult({
    CallSid: 'CA-ANSWERED-1',
    From: '+15550001111',
    To: '+15557654321',
    DialCallStatus: 'completed',
  }, '+15551234567');

  assert.equal(harness.queued.length, 0);
  assert.equal(harness.processed.length, 0);
});

test('caller IDs that cannot receive SMS are not enqueued', async () => {
  const harness = makeHarness('existing_number_forward');
  await harness.service.handleIncomingCall({
    CallSid: 'CA-PRIVATE-1',
    From: 'anonymous',
    To: '+15551234567',
  });

  assert.equal(harness.queued.length, 0);
});

test('only unanswered, busy, failed and canceled dial attempts count as missed calls', () => {
  assert.equal(isMissedDialStatus('no-answer'), true);
  assert.equal(isMissedDialStatus('busy'), true);
  assert.equal(isMissedDialStatus('failed'), true);
  assert.equal(isMissedDialStatus('canceled'), true);
  assert.equal(isMissedDialStatus('completed'), false);
  assert.equal(isMissedDialStatus(undefined), false);
});
