const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

const { DatabaseService } = require('../dist/database/database.service');
const { PhoneRouteRegistry } = require('../dist/phone/phone-route.registry');
const { SmsConversationPersistenceService } = require('../dist/phone/sms-conversation.persistence');
const { HandoffPersistenceService } = require('../dist/phone/handoff-persistence.service');
const { CalendarProviderService } = require('../dist/phone/calendar-provider.service');
const { InspectionBookingService } = require('../dist/phone/inspection-booking.service');
const { HandoffMessagingService } = require('../dist/phone/handoff-messaging.service');
const { PhoneOutboxProcessor } = require('../dist/phone/phone-outbox.processor');

test('PostgreSQL handoff queue books an inspection in mock calendar and queues confirmation SMS', {
  skip: !process.env.DATABASE_URL,
}, async () => {
  const originalMode = process.env.CALENDAR_PROVIDER_MODE;
  process.env.CALENDAR_PROVIDER_MODE = 'mock';
  const database = new DatabaseService();
  await database.onModuleInit();

  let organisationId;
  try {
    const suffix = String(Math.floor(Math.random() * 10000000)).padStart(7, '0');
    const twilioNumber = '+1555' + suffix;
    const callerNumber = '+1666' + suffix;
    const organisations = await database.query(
      'INSERT INTO organisations (name, slug) VALUES ($1, $2) RETURNING id',
      ['Handoff Booking CI', 'ci-handoff-' + randomUUID()],
    );
    organisationId = organisations[0].id;

    await database.query(
      `INSERT INTO phone_routes (organisation_id, twilio_number, mode, forward_to)
       VALUES ($1, $2, 'dedicated_number', $3)`,
      [organisationId, twilioNumber, '+1777' + suffix],
    );

    const routes = new PhoneRouteRegistry(database);
    const route = await routes.findByTwilioNumber(twilioNumber);
    assert.ok(route);
    assert.equal((await routes.findById(route.id, organisationId)).id, route.id);

    const messages = new SmsConversationPersistenceService(database);
    const inbound = await messages.recordInbound(route, {
      MessageSid: 'SM-HANDOFF-' + randomUUID(),
      From: callerNumber,
      To: twilioNumber,
      Body: 'My roof has storm damage',
    });

    const conversation = {
      ...inbound.conversation,
      status: 'human_handoff',
      damageType: 'storm_damage',
      urgency: 'urgent',
      activeLeak: false,
      propertyAddress: '42 Example Street, Austin, TX 78701',
      lastQuestion: 'none',
      requiresHuman: true,
    };
    await messages.updateConversation(conversation);

    const handoffs = new HandoffPersistenceService(database);
    const queue = await handoffs.listHandoffs(organisationId);
    assert.equal(queue.length, 1);
    assert.equal(queue[0].urgency, 'urgent');
    assert.equal(queue[0].propertyAddress, conversation.propertyAddress);

    const sent = [];
    const outbox = new PhoneOutboxProcessor(database, {
      sendSms: async (input) => {
        sent.push(input);
        return { sid: 'SM-BOOKING-' + randomUUID(), status: 'accepted', simulated: false };
      },
    });

    const teamMessaging = new HandoffMessagingService(handoffs, routes, messages, outbox);
    const clientMessageId = randomUUID();
    const reply = await teamMessaging.sendReply(organisationId, conversation.id, {
      clientMessageId,
      body: 'Thanks for the details. Our roofing team is reviewing your request.',
    });
    assert.equal(reply.queued, true);
    const duplicateReply = await teamMessaging.sendReply(organisationId, conversation.id, {
      clientMessageId,
      body: 'This duplicate should not send.',
    });
    assert.equal(duplicateReply.duplicate, true);
    assert.equal(sent.length, 1);
    assert.match(sent[0].body, /roofing team is reviewing/i);

    const transcript = await handoffs.listMessages(organisationId, conversation.id);
    assert.equal(transcript.length, 2);
    assert.equal(transcript[0].direction, 'inbound');
    assert.equal(transcript[1].direction, 'outbound');

    const bookingService = new InspectionBookingService(
      handoffs,
      new CalendarProviderService(),
      routes,
      messages,
      outbox,
    );

    const startsAt = new Date(Date.now() + 48 * 60 * 60 * 1000);
    startsAt.setUTCMinutes(0, 0, 0);
    const endsAt = new Date(startsAt.getTime() + 30 * 60 * 1000);
    const input = {
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      timeZone: 'UTC',
    };

    const availability = await bookingService.checkAvailability(
      organisationId,
      conversation.id,
      input,
    );
    assert.equal(availability.available, true);
    assert.equal(availability.providerMode, 'mock');

    const booking = await bookingService.book(organisationId, conversation.id, input);
    assert.equal(booking.status, 'confirmed');
    assert.equal(booking.providerMode, 'mock');
    assert.equal(booking.confirmationQueued, true);
    assert.equal(sent.length, 2);
    assert.equal(sent[1].to, callerNumber);
    assert.match(sent[1].body, /roof inspection is booked/i);

    const rows = await database.query(
      `SELECT b.status AS booking_status, b.calendar_event_id,
              c.handoff_status, c.requires_human
       FROM inspection_bookings b
       JOIN sms_conversations c ON c.id = b.conversation_id
       WHERE b.id = $1`,
      [booking.bookingId],
    );
    assert.equal(rows[0].booking_status, 'confirmed');
    assert.match(rows[0].calendar_event_id, /^mock-calendar-event-/);
    assert.equal(rows[0].handoff_status, 'booked');
    assert.equal(rows[0].requires_human, false);

    const secondInbound = await messages.recordInbound(route, {
      MessageSid: 'SM-HANDOFF-SECOND-' + randomUUID(),
      From: '+1667' + suffix,
      To: twilioNumber,
      Body: 'I need a roof repair',
    });
    await messages.updateConversation({
      ...secondInbound.conversation,
      status: 'human_handoff',
      damageType: 'roof_repair',
      urgency: 'routine',
      activeLeak: false,
      propertyAddress: '7 Other Street, Austin, TX 78701',
      lastQuestion: 'none',
      requiresHuman: true,
    });
    const secondAvailability = await bookingService.checkAvailability(
      organisationId,
      secondInbound.conversation.id,
      input,
    );
    assert.equal(secondAvailability.available, false);
    await assert.rejects(
      bookingService.book(organisationId, secondInbound.conversation.id, input),
      /slot is already reserved/i,
    );

    await assert.rejects(
      bookingService.book(organisationId, conversation.id, input),
      /not awaiting human handoff/i,
    );
  } finally {
    if (organisationId) {
      await database.query('DELETE FROM organisations WHERE id = $1', [organisationId]);
    }
    await database.onModuleDestroy();
    if (originalMode === undefined) delete process.env.CALENDAR_PROVIDER_MODE;
    else process.env.CALENDAR_PROVIDER_MODE = originalMode;
  }
});
