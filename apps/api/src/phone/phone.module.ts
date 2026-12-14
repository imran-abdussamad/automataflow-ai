import { Module } from '@nestjs/common';
import { PhoneWebhookController } from './phone.controller';
import { PhoneIdempotencyStore } from './phone-idempotency.store';
import { PhoneRouteRegistry } from './phone-route.registry';
import { PhoneService } from './phone.service';
import { TwilioMessagingClient } from './twilio-messaging.client';
import { TwilioSignatureService } from './twilio-signature.service';

@Module({
  controllers: [PhoneWebhookController],
  providers: [
    PhoneIdempotencyStore,
    PhoneRouteRegistry,
    PhoneService,
    TwilioMessagingClient,
    TwilioSignatureService,
  ],
})
export class PhoneModule {}
