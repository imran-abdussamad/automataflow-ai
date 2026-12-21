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
const { SmsBookingCoordinatorService } = require('../dist/phone/sms-booking-coordinator.service');
const { PhoneOutboxProcessor } = require('../dist/phone/phone-outbox.processor');

test('PostgreSQL handoff supports customer SMS slot selection, calendar booking, and confirmation', {
  skip: !process.env.DATABASE_URL,
}, async () => {
  const originalMode = process.env.CALENDAR_PROVIDER_MODE;
  const originalTimeZone = process.env.BOOKING_TIME_ZONE;
  process.env.CALENDAR_PROVIDER_MODE = 'mock';
  process.env.BOOKING_TIME_ZONE = 'UTC';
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
    startsAt.setUTCHours(2, 0, 0, 0);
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

    const secondCaller = '+1667' + suffix;
    const secondInbound = await messages.recordInbound(route, {
      MessageSid: 'SM-HANDOFF-SECOND-' + randomUUID(),
      From: secondCaller,
      To: twilioNumber,
      Body: 'I need a roof repair',
    });
    const secondConversation = {
      ...secondInbound.conversation,
      status: 'human_handoff',
      damageType: 'roof_repair',
      urgency: 'routine',
      activeLeak: false,
      propertyAddress: '7 Other Street, Austin, TX 78701',
      lastQuestion: 'none',
      requiresHuman: true,
    };
    await messages.updateConversation(secondConversation);

    const coordinator = new SmsBookingCoordinatorService(messages, bookingService, outbox);
    const offerPayload = {
      MessageSid: 'SM-OFFER-' + randomUUID(),
      From: secondCaller,
      To: twilioNumber,
      Body: 'Here are inspection times',
    };
    const offered = await coordinator.offerSlots(route, secondConversation, offerPayload);
    assert.equal(offered, true);
    assert.match(sent[2].body, /Reply 1, 2, or 3 to book/i);

    const slotOffer = await messages.getBookingOffers(organisationId, secondConversation.id);
    assert.ok(slotOffer);
    assert.equal(slotOffer.slots.length, 3);
    assert.equal(slotOffer.slots[0].timeZone, 'UTC');

    await coordinator.handleCustomerReply(
      route,
      secondConversation,
      {
        MessageSid: 'SM-SELECT-' + randomUUID(),
        From: secondCaller,
        To: twilioNumber,
        Body: '1',
      },
      '1',
    );

    assert.equal(sent.length, 4);
    assert.equal(sent[3].to, secondCaller);
    assert.match(sent[3].body, /roof inspection is booked/i);
    assert.equal(await messages.getBookingOffers(organisationId, secondConversation.id), null);

    const durableConfirmation = await database.query(
      "SELECT o.status, o.idempotency_key, m.body FROM sms_outbox o JOIN sms_messages m ON m.id=o.sms_message_id WHERE o.conversation_id=$1 AND o.idempotency_key LIKE '%:confirmation'",
      [secondConversation.id],
    );
    assert.equal(durableConfirmation.length, 1);
    assert.match(durableConfirmation[0].body, /roof inspection is booked/i);

    const secondBookingRows = await database.query(
      `SELECT b.status AS booking_status, c.handoff_status, c.requires_human
       FROM inspection_bookings b
       JOIN sms_conversations c ON c.id = b.conversation_id
       WHERE b.conversation_id = $1`,
      [secondConversation.id],
    );
    assert.equal(secondBookingRows[0].booking_status, 'confirmed');
    assert.equal(secondBookingRows[0].handoff_status, 'booked');
    assert.equal(secondBookingRows[0].requires_human, false);

    const thirdInbound = await messages.recordInbound(route, {
      MessageSid: 'SM-HANDOFF-THIRD-' + randomUUID(),
      From: '+1668' + suffix,
      To: twilioNumber,
      Body: 'I need a roof repair',
    });
    const thirdConversation = {
      ...thirdInbound.conversation,
      status: 'human_handoff',
      damageType: 'roof_repair',
      urgency: 'routine',
      activeLeak: false,
      propertyAddress: '8 Other Street, Austin, TX 78701',
      lastQuestion: 'none',
      requiresHuman: true,
    };
    await messages.updateConversation(thirdConversation);

    const selectedSlot = slotOffer.slots[0];
    const selectedAvailability = await bookingService.checkAvailability(
      organisationId,
      thirdConversation.id,
      selectedSlot,
    );
    assert.equal(selectedAvailability.available, false);
    await assert.rejects(
      bookingService.book(organisationId, thirdConversation.id, selectedSlot),
      /slot is already reserved/i,
    );

    const emergencyInbound = await messages.recordInbound(route, {
      MessageSid: 'SM-EMERGENCY-' + randomUUID(),
      From: '+1669' + suffix,
      To: twilioNumber,
      Body: 'Water is actively leaking into my home',
    });
    const emergencyConversation = {
      ...emergencyInbound.conversation,
      status: 'human_handoff',
      damageType: 'roof_leak',
      urgency: 'emergency',
      activeLeak: true,
      propertyAddress: '9 Emergency Street, Austin, TX 78701',
      lastQuestion: 'none',
      requiresHuman: true,
    };
    await messages.updateConversation(emergencyConversation);
    const emergencyPayload = {
      MessageSid: 'SM-EMERGENCY-ALERT-' + randomUUID(),
      From: '+1669' + suffix,
      To: twilioNumber,
      Body: 'Emergency lead completed',
    };
    const beforeEmergencyAlert = sent.length;
    assert.equal(
      await coordinator.notifyEmergencyOwner(route, emergencyConversation, emergencyPayload),
      true,
    );
    assert.equal(
      await coordinator.notifyEmergencyOwner(route, emergencyConversation, emergencyPayload),
      false,
    );
    assert.equal(sent.length, beforeEmergencyAlert + 1);
    assert.equal(sent[sent.length - 1].to, route.forwardTo);
    assert.match(sent[sent.length - 1].body, /URGENT ROOFING LEAD/i);
    assert.match(sent[sent.length - 1].body, /9 Emergency Street/i);

    const emergencyTranscript = await handoffs.listMessages(organisationId, emergencyConversation.id);
    assert.equal(emergencyTranscript.length, 1);
    assert.equal(emergencyTranscript[0].direction, 'inbound');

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
    if (originalTimeZone === undefined) delete process.env.BOOKING_TIME_ZONE;
    else process.env.BOOKING_TIME_ZONE = originalTimeZone;
  }
});
