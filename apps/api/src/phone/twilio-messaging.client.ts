import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { assertStagingSimulationConfig, stagingSimulationEnabled } from './staging-simulation';
import { randomUUID } from 'node:crypto';
import { SmsSendInput, SmsSendResult } from './phone.types';

@Injectable()
export class TwilioMessagingClient {
  async sendSms(input: SmsSendInput): Promise<SmsSendResult> {
    assertStagingSimulationConfig();
    const mode = process.env.PHONE_PROVIDER_MODE ?? 'mock';

    if (mode === 'mock') {
      if (process.env.NODE_ENV === 'production' && !stagingSimulationEnabled()) {
        throw new ServiceUnavailableException('Mock phone provider mode cannot send production customer messages');
      }

      return {
        sid: 'MOCK-' + randomUUID(),
        status: 'simulated',
        simulated: true,
      };
    }

    if (mode !== 'twilio') {
      throw new ServiceUnavailableException('PHONE_PROVIDER_MODE must be mock or twilio');
    }

    const accountSid = process.env.TWILIO_ACCOUNT_SID;
    const authToken = process.env.TWILIO_AUTH_TOKEN;
    const apiKeySid = process.env.TWILIO_API_KEY_SID;
    const apiKeySecret = process.env.TWILIO_API_KEY_SECRET;

    if (!accountSid || !authToken) {
      throw new ServiceUnavailableException('Twilio account credentials are not configured');
    }

    if ((apiKeySid && !apiKeySecret) || (!apiKeySid && apiKeySecret)) {
      throw new ServiceUnavailableException('Configure both TWILIO_API_KEY_SID and TWILIO_API_KEY_SECRET, or neither');
    }

    const username = apiKeySid || accountSid;
    const password = apiKeySecret || authToken;
    const form = new URLSearchParams();
    form.set('To', input.to);
    form.set('Body', input.body);

    const messagingServiceSid = process.env.TWILIO_MESSAGING_SERVICE_SID;
    if (messagingServiceSid) {
      form.set('MessagingServiceSid', messagingServiceSid);
    } else {
      form.set('From', input.from);
    }

    let response: Response;
    try {
      response = await fetch(
        'https://api.twilio.com/2010-04-01/Accounts/' + encodeURIComponent(accountSid) + '/Messages.json',
        {
          method: 'POST',
          headers: {
            Authorization: 'Basic ' + Buffer.from(username + ':' + password).toString('base64'),
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
          signal: AbortSignal.timeout(10000),
        },
      );
    } catch {
      throw new ServiceUnavailableException('Unable to reach the Twilio messaging API');
    }

    if (!response.ok) {
      throw new ServiceUnavailableException('Twilio rejected the SMS request (HTTP ' + response.status + ')');
    }

    const result = await response.json() as { sid?: string; status?: string };
    if (!result.sid) {
      throw new ServiceUnavailableException('Twilio returned an unexpected SMS response');
    }

    return {
      sid: result.sid,
      status: result.status ?? 'accepted',
      simulated: false,
    };
  }
}
