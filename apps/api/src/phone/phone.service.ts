import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { PhoneRouteRegistry } from './phone-route.registry';
import { PhoneIdempotencyStore } from './phone-idempotency.store';
import { TwilioMessagingClient } from './twilio-messaging.client';
import { TwilioVoicePayload } from './phone.types';
import { buildDialTwiml, hangupTwiml, isMissedDialStatus } from './twiml';

function isE164(value: string): boolean {
  return /^\+[1-9]\d{7,14}$/.test(value);
}

@Injectable()
export class PhoneService {
  private readonly logger = new Logger(PhoneService.name);

  constructor(
    private readonly routes: PhoneRouteRegistry,
    private readonly messaging: TwilioMessagingClient,
    private readonly idempotency: PhoneIdempotencyStore,
  ) {}

  async handleIncomingCall(payload: TwilioVoicePayload): Promise<string> {
    const route = this.routes.findByTwilioNumber(payload.To);
    if (!route) {
      this.logger.warn('Incoming call received for an unconfigured Twilio number');
      return hangupTwiml();
    }

    if (route.mode === 'dedicated_number') {
      const baseUrl = process.env.TWILIO_WEBHOOK_BASE_URL;
      if (!baseUrl || !route.forwardTo) {
        throw new ServiceUnavailableException('Dedicated-number forwarding is not fully configured');
      }

      const actionUrl = baseUrl.replace(/\/+$/, '') +
        '/api/v1/webhooks/twilio/dial-result?twilioNumber=' + encodeURIComponent(route.twilioNumber);
      return buildDialTwiml(route.forwardTo, actionUrl, 20);
    }

    // In existing-number mode, the customer's carrier has already forwarded
    // this call after its unanswered/busy condition. Do not dial the roofer again.
    await this.sendMissedCallText(route, payload);
    return hangupTwiml();
  }

  async handleDialResult(payload: TwilioVoicePayload, originatingTwilioNumber?: string): Promise<string> {
    const routeNumber = originatingTwilioNumber && isE164(originatingTwilioNumber)
      ? originatingTwilioNumber
      : payload.To;
    const route = this.routes.findByTwilioNumber(routeNumber);

    if (route?.mode === 'dedicated_number' && isMissedDialStatus(payload.DialCallStatus)) {
      await this.sendMissedCallText(route, payload);
    }

    return hangupTwiml();
  }

  private async sendMissedCallText(route: NonNullable<ReturnType<PhoneRouteRegistry['findByTwilioNumber']>>, payload: TwilioVoicePayload): Promise<void> {
    if (!isE164(payload.From)) {
      this.logger.warn('Missed call was not texted because caller ID was unavailable or not E.164');
      return;
    }

    const idempotencyKey = route.organisationId + ':' + payload.CallSid;
    if (!this.idempotency.claim(idempotencyKey)) {
      this.logger.log('Duplicate missed-call event ignored');
      return;
    }

    const body = 'Hi! Sorry we missed your call to our roofing team. What can we help with today — a roof leak, storm damage, missing shingles, or an inspection? Reply STOP to opt out.';

    try {
      const result = await this.messaging.sendSms({
        to: payload.From,
        from: route.twilioNumber,
        body,
      });

      this.logger.log('Missed-call SMS handled for organisation ' + route.organisationId + ' (' + result.status + ')');
    } catch (error) {
      this.idempotency.release(idempotencyKey);
      this.logger.error('Missed-call SMS could not be submitted for organisation ' + route.organisationId);
      throw error;
    }
  }
}
