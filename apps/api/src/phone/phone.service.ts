import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { PhoneRouteRegistry } from './phone-route.registry';
import { PhonePersistenceService } from './phone-persistence.service';
import { PhoneOutboxProcessor } from './phone-outbox.processor';
import { PhoneRoute, TwilioVoicePayload } from './phone.types';
import { buildDialTwiml, hangupTwiml, isMissedDialStatus } from './twiml';

function isE164(value: string): boolean {
  return /^\+[1-9]\d{7,14}$/.test(value);
}

@Injectable()
export class PhoneService {
  private readonly logger = new Logger(PhoneService.name);

  constructor(
    private readonly routes: PhoneRouteRegistry,
    private readonly persistence: PhonePersistenceService,
    private readonly outbox: PhoneOutboxProcessor,
  ) {}

  async handleIncomingCall(payload: TwilioVoicePayload): Promise<string> {
    const route = await this.routes.findByTwilioNumber(payload.To);
    if (!route) {
      this.logger.warn('Incoming call received for an unconfigured Twilio number');
      return hangupTwiml();
    }

    if (route.mode === 'dedicated_number') {
      const baseUrl = process.env.TWILIO_WEBHOOK_BASE_URL;
      if (!baseUrl || !route.forwardTo) {
        throw new ServiceUnavailableException('Dedicated-number forwarding is not fully configured');
      }

      await this.persistence.recordIncomingCall(route, payload);
      const actionUrl = baseUrl.replace(/\/+$/, '') +
        '/api/v1/webhooks/twilio/dial-result?twilioNumber=' + encodeURIComponent(route.twilioNumber);
      return buildDialTwiml(route.forwardTo, actionUrl, 20);
    }

    // The business carrier has already forwarded an unanswered call to this
    // Twilio number. Do not dial the roofer a second time.
    await this.sendMissedCallText(route, payload);
    return hangupTwiml();
  }

  async handleDialResult(payload: TwilioVoicePayload, originatingTwilioNumber?: string): Promise<string> {
    const routeNumber = originatingTwilioNumber && isE164(originatingTwilioNumber)
      ? originatingTwilioNumber
      : payload.To;
    const route = await this.routes.findByTwilioNumber(routeNumber);

    if (!route || route.mode !== 'dedicated_number') return hangupTwiml();

    await this.persistence.recordDialOutcome(route, payload);
    if (isMissedDialStatus(payload.DialCallStatus)) {
      await this.sendMissedCallText(route, payload);
    }

    return hangupTwiml();
  }

  private async sendMissedCallText(route: PhoneRoute, payload: TwilioVoicePayload): Promise<void> {
    if (!isE164(payload.From)) {
      this.logger.warn('Missed call was not texted because caller ID was unavailable or not E.164');
      return;
    }

    const body = 'Hi! Sorry we missed your call to our roofing team. What can we help with today — a roof leak, storm damage, missing shingles, or an inspection? Reply STOP to opt out.';
    const queued = await this.persistence.enqueueMissedCallSms(route, payload, body);

    if (!queued) {
      this.logger.log('Duplicate missed-call event already exists in the durable SMS outbox');
      return;
    }

    // Attempt immediate delivery for the under-one-minute goal. If the provider
    // is unavailable, the durable outbox retains the message for retry.
    await this.outbox.processById(queued.id);
  }
}
