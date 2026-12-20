const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { DatabaseService } = require('../dist/database/database.service');
const { SmsDeliveryController } = require('../dist/phone/sms-delivery.controller');
const { TwilioMessagingClient } = require('../dist/phone/twilio-messaging.client');
const { TwilioSignatureService, buildTwilioSignature } = require('../dist/phone/twilio-signature.service');

const origin = 'https://callbacks.example.test';
const path = '/api/v1/webhooks/twilio/sms-status';
const account = 'AC' + '1'.repeat(32);
const token = 'local-test-only';
const newSid = () => 'SM' + randomBytes(16).toString('hex');

// Node's test runner isolates each file in its own process.
Object.assign(process.env, {
  TWILIO_ACCOUNT_SID: account, TWILIO_AUTH_TOKEN: token,
  TWILIO_WEBHOOK_BASE_URL: origin + '/', STAGING_SIMULATION: 'false',
  PHONE_WEBHOOK_ALLOW_UNSIGNED: 'false',
});

function submit(controller, sid, status, overrides = {}) {
  const body = { AccountSid: account, MessageSid: sid, MessageStatus: status, ...overrides.body };
  const signature = overrides.signature ?? buildTwilioSignature(token, origin + path, body);
  return controller.receipt({
    body, originalUrl: path,
    is: type => type === (overrides.type ?? 'application/x-www-form-urlencoded'),
  }, signature);
}

test('outbound SMS requests the canonical status callback without contacting Twilio', async t => {
  process.env.PHONE_PROVIDER_MODE = 'twilio';
  t.after(() => { process.env.PHONE_PROVIDER_MODE = 'mock'; });
  delete process.env.TWILIO_API_KEY_SID;
  delete process.env.TWILIO_API_KEY_SECRET;
  let form;
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    form = new URLSearchParams(options.body);
    return Response.json({ sid: newSid(), status: 'queued' });
  });
  await new TwilioMessagingClient().sendSms({ from: '+12025550171', to: '+12025550172', body: 'Test' });
  assert.deepEqual(form.getAll('StatusCallback'), [origin + path]);
});

test('invalid delivery callbacks are rejected before any database write', async () => {
  let writes = 0;
  const controller = new SmsDeliveryController({ query: async () => { writes++; } }, new TwilioSignatureService());
  const sid = newSid();
  for (const [options, expected] of [
    [{ signature: '' }, 401],
    [{ signature: 'invalid' }, 401],
    [{ type: 'application/json' }, 400],
    [{ body: { AccountSid: 'AC' + '2'.repeat(32) } }, 400],
    [{ body: { MessageSid: 'bad' } }, 400],
    [{ body: { MessageStatus: 'invented' } }, 400],
  ]) {
    await assert.rejects(submit(controller, sid, 'sent', options), err => err.getStatus() === expected);
  }
  assert.equal(writes, 0);
});

test('PostgreSQL keeps one receipt per SID and preserves terminal states across racing callbacks', {
  skip: process.env.NODE_ENV !== 'test' || !process.env.DATABASE_URL,
}, async () => {
  const db = new DatabaseService();
  await db.onModuleInit();
  const controller = new SmsDeliveryController(db, new TwilioSignatureService());
  const ids = [];
  try {
    for (const terminal of ['delivered', 'failed', 'undelivered']) {
      const sid = newSid();
      ids.push(sid);
      const send = status => submit(controller, sid, status);
      const check = async expected => {
        const rows = await db.query('SELECT status FROM sms_delivery_receipts WHERE provider_sid=$1', [sid]);
        assert.equal(rows.length, 1);
        assert.equal(rows[0].status, expected);
      };
      await send('queued');
      await check('queued');
      await send('sending');
      await send('queued');
      await check('sending');
      await send('sent');
      await send('sending');
      await check('sent');
      await Promise.all([terminal, 'sent', 'queued', terminal, 'sending'].map(send));
      await check(terminal);
      await send(terminal === 'delivered' ? 'failed' : 'delivered');
      await check(terminal);
    }
  } finally {
    try {
      for (const sid of ids) await db.query('DELETE FROM sms_delivery_receipts WHERE provider_sid=$1', [sid]);
    } finally {
      await db.onModuleDestroy();
    }
  }
});
