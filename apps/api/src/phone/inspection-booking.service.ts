import { BadRequestException, ConflictException, Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { PhoneOutboxProcessor } from './phone-outbox.processor';
import { PhoneRouteRegistry } from './phone-route.registry';
import { SmsConversationPersistenceService } from './sms-conversation.persistence';
import { CalendarProviderService, CalendarOutcomeUnknown } from './calendar-provider.service';
import { HandoffPersistenceService } from './handoff-persistence.service';

const bookingInputSchema = z.object({
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }),
  timeZone: z.string().min(1).max(100),
});

export type BookingInput = z.infer<typeof bookingInputSchema>;

export interface InspectionSlotCandidate {
  startsAt: string;
  endsAt: string;
}

@Injectable()
export class InspectionBookingService {
  private readonly logger = new Logger(InspectionBookingService.name);

  constructor(
    private readonly handoffs: HandoffPersistenceService,
    private readonly calendar: CalendarProviderService,
    private readonly routes: PhoneRouteRegistry,
    private readonly messages: SmsConversationPersistenceService,
    private readonly outbox: PhoneOutboxProcessor,
  ) {}

  parseBookingInput(input: unknown): BookingInput {
    const parsed = bookingInputSchema.safeParse(input);
    if (!parsed.success) throw new BadRequestException({
      message: 'Invalid inspection booking input',
      issues: parsed.error.flatten(),
    });

    const start = new Date(parsed.data.startsAt);
    const end = new Date(parsed.data.endsAt);
    const duration = end.getTime() - start.getTime();
    if (start.getTime() <= Date.now()) throw new BadRequestException('Inspection time must be in the future');
    if (duration < 15 * 60 * 1000 || duration > 3 * 60 * 60 * 1000) {
      throw new BadRequestException('Inspection duration must be between 15 minutes and 3 hours');
    }

    try {
      new Intl.DateTimeFormat('en-US', { timeZone: parsed.data.timeZone }).format(start);
    } catch {
      throw new BadRequestException('A valid IANA time zone is required');
    }

    return parsed.data;
  }

  async checkAvailability(
    organisationId: string,
    conversationId: string,
    input: unknown,
  ): Promise<{ available: boolean; providerMode: 'mock' | 'google' }> {
    await this.handoffs.getBookingContext(organisationId, conversationId);
    const booking = this.parseBookingInput(input);
    const internallyAvailable = await this.handoffs.isInternallyAvailable(booking.startsAt, booking.endsAt);
    const providerAvailable = internallyAvailable
      ? await this.calendar.isAvailable(booking.startsAt, booking.endsAt)
      : false;
    return {
      available: internallyAvailable && providerAvailable,
      providerMode: this.calendar.mode,
    };
  }

  async filterAvailableSlots(
    organisationId: string,
    conversationId: string,
    slots: InspectionSlotCandidate[],
  ): Promise<boolean[]> {
    await this.handoffs.getBookingContext(organisationId, conversationId);
    if (slots.length === 0) return [];

    const internalAvailability = await Promise.all(
      slots.map((slot) => this.handoffs.isInternallyAvailable(slot.startsAt, slot.endsAt)),
    );
    const calendarAvailability = await this.calendar.areAvailable(slots);
    return slots.map((_, index) =>
      internalAvailability[index] === true && calendarAvailability[index] === true,
    );
  }

  async book(
    organisationId: string,
    conversationId: string,
    input: unknown,
  ): Promise<{
    bookingId: string;
    status: 'confirmed';
    startsAt: string;
    endsAt: string;
    timeZone: string;
    providerMode: 'mock' | 'google';
    confirmationQueued: boolean;
  }> {
    const context = await this.handoffs.getBookingContext(organisationId, conversationId);
    const booking = this.parseBookingInput(input);
    const route = await this.routes.findById(context.phoneRouteId, organisationId);
    if (!route) throw new ConflictException('The phone route for this lead is disabled or unavailable');

    const reservation = await this.handoffs.reserveBooking(
      context,
      booking.startsAt,
      booking.endsAt,
      booking.timeZone,
    );

    const formattedStart = new Intl.DateTimeFormat('en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: booking.timeZone,
    }).format(new Date(booking.startsAt));
    const confirmation = 'Your roof inspection is booked for ' + formattedStart +
      ' (' + booking.timeZone + '). Address: ' + context.propertyAddress +
      '. Reply to this message if you need to make a change.';

    let outboxId: string | null = null;
    let eventId: string | null = null;
    try {
      const available = await this.calendar.isAvailable(booking.startsAt, booking.endsAt);
      if (!available) throw new ConflictException('Google Calendar reports that this inspection slot is busy');

      if (this.calendar.mode === 'google') await this.handoffs.markCalendarRecovery(organisationId, reservation.id);
      eventId = await this.calendar.createEvent({
        bookingId: reservation.id,
        summary: 'Roof inspection — ' + context.propertyAddress,
        description: [
          'AutomataFlow AI roofing inspection',
          'Customer: ' + context.customerNumber,
          'Property: ' + context.propertyAddress,
          'Issue: ' + context.damageType,
          'Urgency: ' + context.urgency,
          'Active leak: ' + (context.activeLeak === null ? 'Not specified' : context.activeLeak ? 'Yes' : 'No'),
          'Conversation ID: ' + context.id,
        ].join('\n'),
        startsAt: booking.startsAt,
        endsAt: booking.endsAt,
        timeZone: booking.timeZone,
      });

      outboxId = await this.handoffs.confirmBooking(organisationId, reservation.id, eventId, {
        customerNumber: context.customerNumber, fromNumber: route.twilioNumber, body: confirmation,
      });
    } catch (error) {
      if (eventId || error instanceof CalendarOutcomeUnknown) {
        // Confirmation may have committed despite a lost database response.
        // Do not delete the remote event or release the reserved slot.
        this.logger.error('Booking requires reconciliation: ' + reservation.id);
      } else {
        await this.handoffs.failBooking(organisationId, reservation.id,
          error instanceof Error ? error.message : 'Unknown calendar booking error');
      }
      throw error;
    }

    // The durable outbox is committed with the booking. A failed immediate
    // dispatch must not undo the appointment or lose the queued confirmation.
    if (outboxId) {
      try {
        await this.outbox.processById(outboxId);
      } catch {
        this.logger.error('Immediate confirmation dispatch failed for booking ' + reservation.id);
      }
    }
    const confirmationQueued = Boolean(outboxId);

    return {
      bookingId: reservation.id,
      status: 'confirmed',
      startsAt: booking.startsAt,
      endsAt: booking.endsAt,
      timeZone: booking.timeZone,
      providerMode: this.calendar.mode,
      confirmationQueued,
    };
  }
}
