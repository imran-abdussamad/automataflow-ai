const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

const { DatabaseService } = require('../dist/database/database.service');
const { PhoneRouteRegistry } = require('../dist/phone/phone-route.registry');
const { PhonePersistenceService } = require('../dist/phone/phone-persistence.service');
const { SmsConversationPersistenceService } = require('../dist/phone/sms-conversation.persistence');
const { PhoneOutboxProcessor } = require('../dist/phone/phone-outbox.processor');

test('PostgreSQL persists inbound SMS, opt-out state, reply history, and outbox delivery', {
  skip: !process.env.DATABASE_URL,
}, async () => {
  const database = new DatabaseService();
  await database.onModuleInit();

  let organisationId;
  try {
    const suffix = String(Math.floor(Math.random() * 10000000)).padStart(7, '0');
    const twilioNumber = '+1555' + suffix;
    const callerNumber = '+1666' + suffix;
    const organisations = await database.query(
      'INSERT INTO organisations (name, slug) VALUES ($1, $2) RETURNING id',
      ['SMS Conversation CI', 'ci-sms-' + randomUUID()],
    );
    organisationId = organisations[0].id;

    await database.query(
      `INSERT INTO phone_routes (organisation_id, twilio_number, mode, forward_to)
       VALUES ($1, $2, 'dedicated_number', $3)`,
      [organisationId, twilioNumber, '+1777' + suffix],
    );

    const route = await new PhoneRouteRegistry(database).findByTwilioNumber(twilioNumber);
    assert.ok(route);

    const persistence = new SmsConversationPersistenceService(database);
    const payload = {
      MessageSid: 'SM-CI-' + randomUUID(),
      From: callerNumber,
      To: twilioNumber,
      Body: 'I need a roof inspection',
    };

    const first = await persistence.recordInbound(route, payload);
    const duplicate = await persistence.recordInbound(route, payload);
    assert.equal(first.duplicate, false);
    assert.equal(duplicate.duplicate, true);
    assert.equal(first.conversation.status, 'active');

    const optedOut = {
      ...first.conversation,
      status: 'opted_out',
      lastQuestion: 'none',
      requiresHuman: false,
    };
    await persistence.updateConversation(optedOut);
    const missedCall = await new PhonePersistenceService(database).enqueueMissedCallSms(
      route,
      {
        CallSid: 'CA-OPT-OUT-' + randomUUID(),
        From: callerNumber,
        To: twilioNumber,
      },
      'This message must be suppressed because the customer opted out.',
    );
    assert.equal(missedCall, null);

    const conversation = {
      ...first.conversation,
      damageType: 'inspection',
      urgency: 'routine',
      propertyAddress: '1 Test Road, Austin, TX 78701',
      lastQuestion: 'none',
      status: 'human_handoff',
      requiresHuman: true,
    };
    await persistence.updateConversation(conversation);

    const outboxId = await persistence.enqueueReply(
      route,
      conversation,
      payload,
      'A team member will contact you to confirm an inspection time.',
    );
    assert.ok(outboxId);

    const sent = [];
    const processor = new PhoneOutboxProcessor(database, {
      sendSms: async (input) => {
        sent.push(input);
        return { sid: 'SM-OUT-' + randomUUID(), status: 'accepted', simulated: false };
      },
    });
    await Promise.all([processor.processById(outboxId), processor.processById(outboxId)]);

    const rows = await database.query(
      `SELECT o.status AS outbox_status, m.status AS message_status,
              m.provider_sid, c.status AS conversation_status
       FROM sms_outbox o
       JOIN sms_messages m ON m.id = o.sms_message_id
       JOIN sms_conversations c ON c.id = o.conversation_id
       WHERE o.id = $1`,
      [outboxId],
    );

    assert.equal(sent.length, 1);
    assert.equal(rows[0].outbox_status, 'sent');
    assert.equal(rows[0].message_status, 'sent');
    assert.match(rows[0].provider_sid, /^SM-OUT-/);
    assert.equal(rows[0].conversation_status, 'human_handoff');

    const queued = await persistence.enqueueReply(route, conversation,
      { ...payload, MessageSid: 'SM-' + randomUUID() }, 'Queued before STOP');
    await persistence.updateConversation(optedOut);
    await processor.processById(queued);
    const [cancelled] = await database.query(
      'SELECT o.status, m.status AS history FROM sms_outbox o JOIN sms_messages m ON m.id=o.sms_message_id WHERE o.id=$1',
      [queued]);
    assert.equal(cancelled.status, 'dead_letter');
    assert.equal(cancelled.history, 'failed');
    assert.equal(sent.length, 1);
  } finally {
    if (organisationId) {
      await database.query('DELETE FROM organisations WHERE id = $1', [organisationId]);
    }
    await database.onModuleDestroy();
  }
});
