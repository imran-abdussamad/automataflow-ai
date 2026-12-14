const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

const { DatabaseService } = require('../dist/database/database.service');
const { PhoneRouteRegistry } = require('../dist/phone/phone-route.registry');
const { PhonePersistenceService } = require('../dist/phone/phone-persistence.service');
const { PhoneOutboxProcessor } = require('../dist/phone/phone-outbox.processor');

test('PostgreSQL migrations, phone routes, and durable SMS outbox work end to end', {
  skip: !process.env.DATABASE_URL,
}, async () => {
  const database = new DatabaseService();
  await database.onModuleInit();

  let organisationId;
  try {
    const slug = 'ci-phone-' + randomUUID();
    const organisations = await database.query(
      'INSERT INTO organisations (name, slug) VALUES ($1, $2) RETURNING id',
      ['CI Phone Integration', slug],
    );
    organisationId = organisations[0].id;

    await database.query(
      \`INSERT INTO phone_routes (organisation_id, twilio_number, mode, forward_to)
       VALUES ($1, $2, 'dedicated_number', $3)\`,
      [organisationId, '+15551234567', '+15557654321'],
    );
    await database.query(
      \`INSERT INTO phone_routes (organisation_id, twilio_number, mode, business_number)
       VALUES ($1, $2, 'existing_number_forward', $3)\`,
      [organisationId, '+15559876543', '+15550001111'],
    );

    const routes = new PhoneRouteRegistry(database);
    const dedicated = await routes.findByTwilioNumber('+15551234567');
    const existing = await routes.findByTwilioNumber('+15559876543');

    assert.equal(dedicated.mode, 'dedicated_number');
    assert.equal(dedicated.forwardTo, '+15557654321');
    assert.equal(existing.mode, 'existing_number_forward');
    assert.equal(existing.businessNumber, '+15550001111');

    const persistence = new PhonePersistenceService(database);
    const payload = {
      CallSid: 'CA-CI-' + randomUUID(),
      From: '+15550001111',
      To: '+15551234567',
      DialCallStatus: 'no-answer',
    };

    await persistence.recordIncomingCall(dedicated, payload);
    await persistence.recordDialOutcome(dedicated, payload);

    const first = await persistence.enqueueMissedCallSms(
      dedicated,
      payload,
      'Test missed-call message. Reply STOP to opt out.',
    );
    const duplicate = await persistence.enqueueMissedCallSms(
      dedicated,
      payload,
      'This duplicate must not create another message.',
    );

    assert.ok(first && first.id);
    assert.equal(duplicate, null);

    const sent = [];
    const processor = new PhoneOutboxProcessor(database, {
      sendSms: async (input) => {
        sent.push(input);
        return { sid: 'SM-CI-' + randomUUID(), status: 'accepted', simulated: false };
      },
    });

    await processor.processById(first.id);
    await processor.processById(first.id);

    const outboxRows = await database.query(
      'SELECT status, attempts, provider_sid FROM sms_outbox WHERE id = $1',
      [first.id],
    );

    assert.equal(sent.length, 1);
    assert.equal(outboxRows[0].status, 'sent');
    assert.equal(Number(outboxRows[0].attempts), 1);
    assert.match(outboxRows[0].provider_sid, /^SM-CI-/);
  } finally {
    if (organisationId) {
      await database.query('DELETE FROM organisations WHERE id = $1', [organisationId]);
    }
    await database.onModuleDestroy();
  }
});
