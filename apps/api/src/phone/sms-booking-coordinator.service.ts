import { Injectable, Logger } from '@nestjs/common';
import { InspectionBookingService, InspectionSlotCandidate } from './inspection-booking.service';
import { SmsConversationPersistenceService, SmsBookingSlot } from './sms-conversation.persistence';
import { PhoneOutboxProcessor } from './phone-outbox.processor';
import { PhoneRoute } from './phone.types';
import { SmsConversationState, TwilioInboundSmsPayload } from './sms-conversation.types';

function numericSetting(name: string, fallback: number, min: number, max: number): number {
  const value = Number(process.env[name] ?? fallback);
  return Number.isInteger(value) && value >= min && value <= max ? value : fallback;
}

function localDateParts(date: Date, timeZone: string): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
  };
}

function localTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): Date {
  const desired = Date.UTC(year, month - 1, day, hour, minute);
  let guess = desired;
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = formatter.formatToParts(new Date(guess));
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    const representedAsUtc = Date.UTC(
      Number(values.year),
      Number(values.month) - 1,
      Number(values.day),
      Number(values.hour),
      Number(values.minute),
    );
    const difference = desired - representedAsUtc;
    if (difference === 0) break;
    guess += difference;
  }
  return new Date(guess);
}

export function generateInspectionSlotCandidates(
  now: Date,
  timeZone: string,
  options: {
    windowDays?: number;
    startHour?: number;
    endHour?: number;
    slotMinutes?: number;
    minLeadMinutes?: number;
  } = {},
): InspectionSlotCandidate[] {
  const windowDays = options.windowDays ?? 7;
  const startHour = options.startHour ?? 9;
  const endHour = options.endHour ?? 17;
  const slotMinutes = options.slotMinutes ?? 30;
  const minLeadMinutes = options.minLeadMinutes ?? 120;
  const base = localDateParts(now, timeZone);
  const candidates: InspectionSlotCandidate[] = [];
  const preferredHours = [startHour, startHour + 3, startHour + 6];

  for (let dayOffset = 0; dayOffset < windowDays; dayOffset += 1) {
    const date = new Date(Date.UTC(base.year, base.month - 1, base.day + dayOffset));
    const weekday = date.getUTCDay();
    if (weekday === 0 || weekday === 6) continue;

    const year = date.getUTCFullYear();
    const month = date.getUTCMonth() + 1;
    const day = date.getUTCDate();
    const closingTime = localTimeToUtc(year, month, day, endHour, 0, timeZone);

    for (const hour of preferredHours) {
      if (hour + slotMinutes / 60 > endHour) continue;
      const start = localTimeToUtc(year, month, day, hour, 0, timeZone);
      const end = new Date(start.getTime() + slotMinutes * 60 * 1000);
      if (start.getTime() < now.getTime() + minLeadMinutes * 60 * 1000) continue;
      if (end.getTime() > closingTime.getTime()) continue;
      candidates.push({
        startsAt: start.toISOString(),
        endsAt: end.toISOString(),
      });
    }
  }

  return candidates;
}

@Injectable()
export class SmsBookingCoordinatorService {
  private readonly logger = new Logger(SmsBookingCoordinatorService.name);

  constructor(
    private readonly persistence: SmsConversationPersistenceService,
    private readonly bookings: InspectionBookingService,
    private readonly outbox: PhoneOutboxProcessor,
  ) {}

  async offerSlots(
    route: PhoneRoute,
    state: SmsConversationState,
    payload: TwilioInboundSmsPayload,
    introduction = 'Thanks. We have your roofing details.',
  ): Promise<boolean> {
    const organisationId = route.organisationId;
    const timeZone = route.schedule?.zone || process.env.BOOKING_TIME_ZONE?.trim() || 'UTC';
    const windowDays = numericSetting('BOOKING_WINDOW_DAYS', 7, 1, 14);
    const startHour = route.schedule?.start ?? numericSetting('BOOKING_START_HOUR', 9, 0, 22);
    const endHour = route.schedule?.end ?? numericSetting('BOOKING_END_HOUR', 17, 1, 23);
    const slotMinutes = route.schedule?.minutes ?? numericSetting('BOOKING_SLOT_MINUTES', 30, 15, 180);

    if (endHour <= startHour || startHour + slotMinutes / 60 > endHour) {
      this.logger.error('Invalid business hours; automatic SMS slot offers are disabled');
      await this.reply(route, state, payload,
        introduction + ' Our team will contact you to arrange an inspection time.');
      return false;
    }

    let candidates: InspectionSlotCandidate[];
    try {
      new Intl.DateTimeFormat('en-US', { timeZone }).format(new Date());
      candidates = generateInspectionSlotCandidates(new Date(), timeZone, {
        windowDays,
        startHour,
        endHour,
        slotMinutes,
      });
    } catch {
      this.logger.error('Invalid BOOKING_TIME_ZONE; automatic SMS slot offers are disabled');
      await this.reply(route, state, payload,
        introduction + ' Our team will contact you to arrange an inspection time.');
      return false;
    }

    try {
      const availability = await this.bookings.filterAvailableSlots(
        organisationId,
        state.id,
        candidates,
      );
      const formatter = new Intl.DateTimeFormat('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        timeZone,
      });
      const slots: SmsBookingSlot[] = candidates
        .filter((_, index) => availability[index] === true)
        .slice(0, 3)
        .map((slot) => ({
          ...slot,
          timeZone,
          label: formatter.format(new Date(slot.startsAt)),
        }));

      if (slots.length === 0) {
        await this.reply(route, state, payload,
          introduction + ' We do not have an available online inspection slot right now. Our team will contact you shortly.');
        return false;
      }

      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      await this.persistence.saveBookingOffers(organisationId, state.id, slots, expiresAt);

      const options = slots.map((slot, index) => (index + 1) + ') ' + slot.label).join('\n');
      const message = introduction + ' Please choose an inspection time:\n' +
        options +
        '\nReply 1, 2, or 3 to book. Reply CALL if none work. Times are held for 24 hours and checked again when you choose.';
      await this.reply(route, state, payload, message);
      return true;
    } catch (error) {
      this.logger.error('Could not generate customer inspection slot offers: ' +
        (error instanceof Error ? error.message : 'unknown error'));
      await this.reply(route, state, payload,
        introduction + ' Our team will contact you to arrange an inspection time.');
      return false;
    }
  }

  async notifyEmergencyOwner(
    route: PhoneRoute,
    state: SmsConversationState,
    payload: TwilioInboundSmsPayload,
  ): Promise<boolean> {
    const ownerNumber = process.env.OWNER_ALERT_PHONE?.trim() ||
      route.forwardTo ||
      route.businessNumber;
    if (!ownerNumber || !/^\+[1-9]\d{7,14}$/.test(ownerNumber)) {
      this.logger.error('Emergency lead requires a valid OWNER_ALERT_PHONE or configured business phone');
      return false;
    }

    const body = [
      'URGENT ROOFING LEAD — active water leak reported.',
      'Caller: ' + payload.From,
      'Issue: ' + (state.damageType ?? 'Not specified'),
      'Property: ' + (state.propertyAddress ?? 'Address not supplied'),
      'Priority: EMERGENCY',
      'Please contact the customer immediately and arrange safe next steps.',
    ].join('\n');

    const outboxId = await this.persistence.enqueueOwnerAlert(
      route,
      state.id,
      ownerNumber,
      body,
    );
    if (!outboxId) return false;

    await this.outbox.processById(outboxId);
    return true;
  }

  async handleCustomerReply(
    route: PhoneRoute,
    state: SmsConversationState,
    payload: TwilioInboundSmsPayload,
    message: string,
  ): Promise<boolean> {
    const organisationId = route.organisationId;
    if (!state.requiresHuman) return false;

    const answer = message.trim().toLowerCase();
    if (/^(call|call me|0|none|no|no thanks|different time|another time)\s*[.!]*$/i.test(answer)) {
      await this.persistence.clearBookingOffers(organisationId, state.id);
      await this.reply(route, state, payload,
        'No problem. Our roofing team will contact you to arrange a different inspection time.');
      return true;
    }

    if (state.urgency === 'emergency') return false;

    const offers = await this.persistence.getBookingOffers(organisationId, state.id);
    if (!offers) {
      return this.offerSlots(route, state, payload, 'Those inspection times have expired.');
    }

    const selection = /^([1-3])\s*[.!]*$/.exec(answer);
    if (!selection) {
      const options = offers.slots.map((slot, index) => (index + 1) + ') ' + slot.label).join('\n');
      await this.reply(route, state, payload,
        'Please reply with the number of your preferred inspection time:\n' + options +
        '\nReply CALL if you would rather speak with the team.');
      return true;
    }

    const selected = offers.slots[Number(selection[1]) - 1];
    if (!selected) {
      await this.reply(route, state, payload,
        'That option is not available. Please reply with one of the numbers shown in the inspection-time message.');
      return true;
    }

    try {
      await this.bookings.book(organisationId, state.id, {
        startsAt: selected.startsAt,
        endsAt: selected.endsAt,
        timeZone: selected.timeZone,
      });
      await this.persistence.clearBookingOffers(organisationId, state.id);
      return true;
    } catch (error) {
      this.logger.warn('Customer-selected inspection slot could not be booked; refreshing options: ' +
        (error instanceof Error ? error.message : 'unknown error'));
      await this.offerSlots(
        route,
        state,
        payload,
        'That time is no longer available.',
      );
      return true;
    }
  }

  private async reply(
    route: PhoneRoute,
    state: SmsConversationState,
    payload: TwilioInboundSmsPayload,
    body: string,
  ): Promise<void> {
    const outboxId = await this.persistence.enqueueReply(route, state, payload, body);
    if (outboxId) await this.outbox.processById(outboxId);
  }
}
