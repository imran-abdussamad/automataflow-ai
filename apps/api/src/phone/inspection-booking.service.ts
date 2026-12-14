import { ConflictException, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { PhoneOutboxProcessor } from './phone-outbox.processor';
import { PhoneRouteRegistry } from './phone-route.registry';
import { SmsConversationPersistenceService } from './sms-conversation.persistence';
import { CalendarProviderService } from './calendar-provider.service';
import { HandoffPersistenceService } from './handoff-persistence.service';

const bookingInputSchema = z.object({
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }),
  timeZone: z.string().min(1).max(100),
});

export type BookingInput = z.infer<typeof bookingInputSchema>;

@Injectable()
export class InspectionBookingService {
  constructor(
    private readonly handoffs: HandoffPersistenceService,
    private readonly calendar: CalendarProviderService,
    private readonly routes: PhoneRouteRegistry,
    private readonly messages: SmsConversationPersistenceService,
    private readonly outbox: PhoneOutboxProcessor,
  ) {}

  parseBookingInput(input: unknown): BookingInput {
    const parsed = bookingInputSchema.safeParse(input);
    if (!parsed.success) throw new ConflictException({
      message: 'Invalid inspection booking input',
      issues: parsed.error.flatten(),
    });

    const start = new Date(parsed.data.startsAt);
    const end = new Date(parsed.data.endsAt);
    const duration = end.getTime() - start.getTime();
    if (start.getTime() <= Date.now()) throw new ConflictException('Inspection time must be in the future');
    if (duration < 15 * 60 * 1000 || duration > 3 * 60 * 60 * 1000) {
      throw new ConflictException('Inspection duration must be between 15 minutes and 3 hours');
    }

    try {
      new Intl.DateTimeFormat('en-US', { timeZone: parsed.data.timeZone }).format(start);
    } catch {
      throw new ConflictException('A valid IANA time zone is required');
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
    return {
      available: await this.calendar.isAvailable(booking.startsAt, booking.endsAt),
      providerMode: this.calendar.mode,
    };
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
  }> {
    const context = await this.handoffs.getBookingContext(organisationId, conversationId);
    const booking = this.parseBookingInput(input);
    const reservation = await this.handoffs.reserveBooking(
      context,
      booking.startsAt,
      booking.endsAt,
      booking.timeZone,
    );

    try {
      const available = await this.calendar.isAvailable(booking.startsAt, booking.endsAt);
      if (!available) throw new ConflictException('Google Calendar reports that this inspection slot is busy');

      const eventId = await this.calendar.createEvent({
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

      await this.handoffs.confirmBooking(organisationId, reservation.id, eventId);
      const route = await this.routes.findById(context.phoneRouteId, organisationId);
      if (!route) throw new Error('Phone route for booking confirmation could not be found');

      const formattedStart = new Intl.DateTimeFormat('en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: booking.timeZone,
      }).format(new Date(booking.startsAt));
      const confirmation = 'Your roof inspection is booked for ' + formattedStart +
        ' (' + booking.timeZone + '). Address: ' + context.propertyAddress +
        '. Reply to this message if you need to make a change.';

      const outboxId = await this.messages.enqueueBookingConfirmation(
        route,
        context.id,
        reservation.id,
        context.customerNumber,
        confirmation,
      );
      if (outboxId) await this.outbox.processById(outboxId);

      return {
        bookingId: reservation.id,
        status: 'confirmed',
        startsAt: booking.startsAt,
        endsAt: booking.endsAt,
        timeZone: booking.timeZone,
        providerMode: this.calendar.mode,
      };
    } catch (error) {
      await this.handoffs.failBooking(
        organisationId,
        reservation.id,
        error instanceof Error ? error.message : 'Unknown calendar booking error',
      );
      throw error;
    }
  }
}
