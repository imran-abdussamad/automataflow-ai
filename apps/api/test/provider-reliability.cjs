const { test } = require('node:test');
const assert = require('node:assert/strict');
const { CalendarProviderService } = require('../dist/phone/calendar-provider.service');
const { TwilioMessagingClient } = require('../dist/phone/twilio-messaging.client');
const { PhoneOutboxProcessor } = require('../dist/phone/phone-outbox.processor');

test('production refuses silent calendar simulation and fails closed on partial availability', async t => {
  t.mock.method(global, 'fetch', async () => { throw Error('unexpected request'); });
  process.env.STAGING_SIMULATION = 'false';
  process.env.NODE_ENV = 'production';
  const calendar = new CalendarProviderService();
  for (const mode of ['mock', 'typo']) {
    process.env.CALENDAR_PROVIDER_MODE = mode;
    await assert.rejects(calendar.createEvent({}), /live Google Calendar/);
  }
  Object.assign(process.env, { CALENDAR_PROVIDER_MODE: 'google', GOOGLE_CALENDAR_ID: 'demo',
    GOOGLE_CLIENT_ID: 'test', GOOGLE_CLIENT_SECRET: 'test', GOOGLE_REFRESH_TOKEN: 'test' });
  const start = '2030-01-01T10:00:00Z', end = '2030-01-01T11:00:00Z';
  let entry;
  global.fetch.mock.mockImplementation(async url => Response.json(url.includes('oauth2')
    ? { access_token: 'test', expires_in: 3600 } : { calendars: { demo: entry } }));
  for (entry of [{}, { busy: [], errors: [{ reason: 'notFound' }] }, { busy: [null] },
    { busy: [{ start: end, end: start }] }, { busy: [{ start: 'invalid', end }] }]) {
    await assert.rejects(calendar.isAvailable(start, end), /incomplete availability/);
  }
  entry = { busy: [{ start, end }] };
  assert.equal(await calendar.isAvailable(start, end), false);
  entry = { busy: [] };
  assert.equal(await calendar.isAvailable(start, end), true);
});

test('SMS timeout, missing receipt and server errors require reconciliation, 429 retries', async t => {
  Object.assign(process.env, { STAGING_SIMULATION: 'false', PHONE_PROVIDER_MODE: 'twilio',
    TWILIO_ACCOUNT_SID: 'test', TWILIO_AUTH_TOKEN: 'test', TWILIO_API_KEY_SID: '', TWILIO_API_KEY_SECRET: '' });
  let response;
  t.mock.method(global, 'fetch', async () => {
    if (!response) throw Error('timeout');
    return response;
  });
  const writes = [];
  const db = { query: async (sql, args) => {
    if (sql.includes('WITH candidate')) return [{ id: 'test', attempts: 1 }];
    writes.push(args[2]);
    return [];
  }};
  const worker = new PhoneOutboxProcessor(db, new TwilioMessagingClient());
  for (response of [null, Response.json({}), new Response('bad'), new Response('', { status: 503 }),
    new Response('', { status: 429 })]) await worker.processById('test');
  assert.deepEqual(writes, ['dead_letter', 'dead_letter', 'dead_letter', 'dead_letter', 'failed']);
});

test('persistence failure after provider acceptance never schedules a second send', async () => {
  const writes = [];
  const db = { query: async (sql, args) => {
    if (sql.includes('WITH candidate')) return [{ id: 'test', attempts: 1 }];
    writes.push(args[2]);
    throw Error('database unavailable');
  }};
  const worker = new PhoneOutboxProcessor(db, { sendSms: async () => ({ sid: 'mock' }) });
  await assert.rejects(worker.processById('test'), /database unavailable/);
  assert.deepEqual(writes, ['sent']);
});
