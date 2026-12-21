const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { TwilioMessagingClient } = require('../dist/phone/twilio-messaging.client');
const { TwilioSignatureService } = require('../dist/phone/twilio-signature.service');
const { CalendarProviderService } = require('../dist/phone/calendar-provider.service');
const { assertStagingSimulationConfig } = require('../dist/phone/staging-simulation');
const { DatabaseService } = require('../dist/database/database.service');
const { PhoneRouteRegistry } = require('../dist/phone/phone-route.registry');
const { PhonePersistenceService } = require('../dist/phone/phone-persistence.service');
const { PhoneService } = require('../dist/phone/phone.service');
const { SmsConversationPersistenceService } = require('../dist/phone/sms-conversation.persistence');
const { HandoffPersistenceService } = require('../dist/phone/handoff-persistence.service');
const { InspectionBookingService } = require('../dist/phone/inspection-booking.service');
const { SmsBookingCoordinatorService } = require('../dist/phone/sms-booking-coordinator.service');
const { RoofingSmsConversationService } = require('../dist/phone/roofing-sms-conversation.service');
const { PhoneOutboxProcessor } = require('../dist/phone/phone-outbox.processor');

async function isolatedSimulation(run) {
  const saved = { ...process.env };
  const originalFetch = global.fetch;
  try {
    Object.assign(process.env, { STAGING_SIMULATION: 'true', PHONE_PROVIDER_MODE: 'mock',
      CALENDAR_PROVIDER_MODE: 'mock', PHONE_WEBHOOK_ALLOW_UNSIGNED: 'false', BOOKING_TIME_ZONE: 'UTC' });
    for (const key of ['TWILIO_AUTH_TOKEN','TWILIO_ACCOUNT_SID','TWILIO_API_KEY_SID','TWILIO_API_KEY_SECRET','GOOGLE_REFRESH_TOKEN']) delete process.env[key];
    global.fetch = async () => { throw new Error('External network requests forbidden in simulation test'); };
    await run();
  } finally {
    global.fetch = originalFetch;
    for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key];
    Object.assign(process.env, saved);
  }
}

test('staging simulation permits only mock providers and keeps webhooks closed', async () => {
  await isolatedSimulation(async () => {
    process.env.NODE_ENV = 'production';
    const client = new TwilioMessagingClient();
    const input = { to: '+12025550101', from: '+12025550102', body: 'Synthetic test' };
    assert.equal((await client.sendSms(input)).simulated, true);
    assert.throws(() => new TwilioSignatureService().assertValid({}), /disabled/);
    assert.match(await new CalendarProviderService().createEvent({}), /^mock-calendar-event-/);
    process.env.PHONE_PROVIDER_MODE = 'twilio';
    await assert.rejects(client.sendSms(input), /requires explicit mock/);
    process.env.PHONE_PROVIDER_MODE = 'mock';
    process.env.CALENDAR_PROVIDER_MODE = 'google';
    assert.throws(() => assertStagingSimulationConfig(), /requires explicit mock/);
    process.env.CALENDAR_PROVIDER_MODE = 'mock';
    process.env.PHONE_WEBHOOK_ALLOW_UNSIGNED = 'true';
    assert.throws(() => assertStagingSimulationConfig(), /signed-only/);
    process.env.PHONE_WEBHOOK_ALLOW_UNSIGNED = 'false';
    process.env.STAGING_SIMULATION = 'false';
    await assert.rejects(client.sendSms(input), /cannot send production/);
  });
});

test('isolated CI missed call through simulated SMS qualification, slot selection and confirmation', {
  skip: process.env.NODE_ENV !== 'test' || !process.env.DATABASE_URL,
}, async () => {
  await isolatedSimulation(async () => {
    const database = new DatabaseService();
    await database.onModuleInit();
    let organisationId;
    try {
      const org = await database.query('INSERT INTO organisations (name, slug) VALUES ($1,$2) RETURNING id',
        ['Synthetic staging CI', 'ci-simulation-' + randomUUID()]);
      organisationId = org[0].id;
      const routes = new PhoneRouteRegistry(database);
      const to = '+12025550181', from = '+12025550182';
      await database.query(
        "INSERT INTO phone_routes (organisation_id, twilio_number, mode, business_number) VALUES ($1,$2,'existing_number_forward',$3)",
        [organisationId, to, '+12025550183']);
      const outbox = new PhoneOutboxProcessor(database, new TwilioMessagingClient());
      const messages = new SmsConversationPersistenceService(database);
      const bookings = new InspectionBookingService(new HandoffPersistenceService(database),
        new CalendarProviderService(), routes, messages, outbox);
      const coordinator = new SmsBookingCoordinatorService(messages, bookings, outbox);
      const conversation = new RoofingSmsConversationService(routes, messages, outbox, coordinator);
      const phone = new PhoneService(routes, new PhonePersistenceService(database), outbox);
      await phone.handleIncomingCall({ CallSid: 'CA-' + randomUUID(), From: from, To: to });
      const initial = await database.query('SELECT status, provider_sid FROM sms_outbox WHERE organisation_id=$1', [organisationId]);
      assert.equal(initial.length, 1);
      assert.equal(initial[0].status, 'sent');
      assert.match(initial[0].provider_sid, /^MOCK-/);
      for (const Body of ['I need a roof inspection', 'routine', '42 Example Street, Test City', '1']) {
        await conversation.handleInbound({ MessageSid: 'SM-' + randomUUID(), From: from, To: to, Body });
      }
      const rows = await database.query('SELECT status, calendar_event_id FROM inspection_bookings WHERE organisation_id=$1', [organisationId]);
      assert.equal(rows.length, 1);
      assert.equal(rows[0].status, 'confirmed');
      assert.match(rows[0].calendar_event_id, /^mock-calendar-event-/);
      const replies = await database.query('SELECT body, status, provider_sid FROM sms_outbox WHERE organisation_id=$1', [organisationId]);
      assert.ok(replies.some(row => /inspection is booked/i.test(row.body)));
      assert.ok(replies.every(row => row.status === 'sent' && /^MOCK-/.test(row.provider_sid)));
    } finally {
      if (organisationId) await database.query('DELETE FROM organisations WHERE id=$1', [organisationId]);
      await database.onModuleDestroy();
    }
  });
});
