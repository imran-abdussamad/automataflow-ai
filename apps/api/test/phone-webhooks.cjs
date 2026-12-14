const { test } = require('node:test');
const assert = require('node:assert/strict');

const {
  buildTwilioSignature,
  verifyTwilioSignature,
} = require('../dist/phone/twilio-signature.service');
const { parsePhoneRoutes, PhoneRouteRegistry } = require('../dist/phone/phone-route.registry');
const { PhoneIdempotencyStore } = require('../dist/phone/phone-idempotency.store');
const { PhoneService } = require('../dist/phone/phone.service');
const { buildDialTwiml, isMissedDialStatus } = require('../dist/phone/twiml');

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

test('both phone routing modes are accepted and validated', () => {
  const routes = parsePhoneRoutes(JSON.stringify([
    {
      organisationId: 'roofer-one',
      twilioNumber: '+15551234567',
      mode: 'dedicated_number',
      forwardTo: '+15557654321',
    },
    {
      organisationId: 'roofer-one',
      twilioNumber: '+15559876543',
      mode: 'existing_number_forward',
      businessNumber: '+15550001111',
    },
  ]));

  assert.equal(routes.length, 2);
  assert.equal(routes[0].mode, 'dedicated_number');
  assert.equal(routes[1].mode, 'existing_number_forward');

  assert.throws(() => parsePhoneRoutes(JSON.stringify([{
    organisationId: 'roofer-one',
    twilioNumber: '+15551234567',
    mode: 'dedicated_number',
  }])), /forwardTo/);

  assert.throws(() => parsePhoneRoutes(JSON.stringify([
    { organisationId: 'a', twilioNumber: '+15551234567', mode: 'existing_number_forward', businessNumber: '+15550001111' },
    { organisationId: 'b', twilioNumber: '+15551234567', mode: 'existing_number_forward', businessNumber: '+15550002222' },
  ])), /only be assigned to one/);
});

test('dedicated-number TwiML forwards to the roofer and carries its source number in the signed callback URL', () => {
  const xml = buildDialTwiml(
    '+15557654321',
    'https://api.example.test/api/v1/webhooks/twilio/dial-result?twilioNumber=%2B15551234567',
  );

  assert.match(xml, /<Dial/);
  assert.match(xml, /timeout="20"/);
  assert.match(xml, /answerOnBridge="true"/);
  assert.match(xml, /twilioNumber=%2B15551234567/);
  assert.match(xml, /\+15557654321/);
});

test('only unanswered, busy, failed and canceled dial attempts count as missed calls', () => {
  assert.equal(isMissedDialStatus('no-answer'), true);
  assert.equal(isMissedDialStatus('busy'), true);
  assert.equal(isMissedDialStatus('failed'), true);
  assert.equal(isMissedDialStatus('canceled'), true);
  assert.equal(isMissedDialStatus('completed'), false);
  assert.equal(isMissedDialStatus(undefined), false);
});

test('existing-number forwarding sends one text and does not dial the roofer again', async () => {
  process.env.TWILIO_PHONE_ROUTES_JSON = JSON.stringify([{
    organisationId: 'roofer-one',
    twilioNumber: '+15559876543',
    mode: 'existing_number_forward',
    businessNumber: '+15550001111',
  }]);

  const sent = [];
  const service = new PhoneService(
    new PhoneRouteRegistry(),
    { sendSms: async (input) => { sent.push(input); return { sid: 'SM-MOCK', status: 'simulated', simulated: true }; } },
    new PhoneIdempotencyStore(),
  );

  const xml = await service.handleIncomingCall({
    CallSid: 'CA-EXISTING-1',
    From: '+15557654321',
    To: '+15559876543',
  });

  assert.match(xml, /<Hangup\/>/);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, '+15557654321');
  assert.equal(sent[0].from, '+15559876543');
  assert.match(sent[0].body, /Reply STOP to opt out/);
});

test('dedicated-number mode texts only after an unanswered dial callback and ignores duplicates', async () => {
  process.env.TWILIO_PHONE_ROUTES_JSON = JSON.stringify([{
    organisationId: 'roofer-two',
    twilioNumber: '+15551234567',
    mode: 'dedicated_number',
    forwardTo: '+15557654321',
  }]);
  process.env.TWILIO_WEBHOOK_BASE_URL = 'https://api.example.test';

  const sent = [];
  const service = new PhoneService(
    new PhoneRouteRegistry(),
    { sendSms: async (input) => { sent.push(input); return { sid: 'SM-MOCK', status: 'simulated', simulated: true }; } },
    new PhoneIdempotencyStore(),
  );

  const call = { CallSid: 'CA-DEDICATED-1', From: '+15550001111', To: '+15551234567' };
  const incomingXml = await service.handleIncomingCall(call);
  assert.match(incomingXml, /<Dial/);
  assert.equal(sent.length, 0);

  await service.handleDialResult({ ...call, To: '+15557654321', DialCallStatus: 'no-answer' }, '+15551234567');
  await service.handleDialResult({ ...call, To: '+15557654321', DialCallStatus: 'no-answer' }, '+15551234567');
  assert.equal(sent.length, 1);

  await service.handleDialResult({ ...call, CallSid: 'CA-ANSWERED-1', DialCallStatus: 'completed' }, '+15551234567');
  assert.equal(sent.length, 1);
});


test('idempotency store suppresses repeated events during its retention window', () => {
  const store = new PhoneIdempotencyStore();
  assert.equal(store.claim('roofer:call-1', 1000), true);
  assert.equal(store.claim('roofer:call-1', 2000), false);
  assert.equal(store.claim('roofer:call-1', 1000 + 48 * 60 * 60 * 1000 + 1), true);
});
