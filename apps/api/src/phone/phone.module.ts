import { Module } from '@nestjs/common';
import { PhoneWebhookController } from './phone.controller';
import { PhoneRouteRegistry } from './phone-route.registry';
import { PhonePersistenceService } from './phone-persistence.service';
import { PhoneOutboxProcessor } from './phone-outbox.processor';
import { PhoneService } from './phone.service';
import { TwilioMessagingClient } from './twilio-messaging.client';
import { TwilioSignatureService } from './twilio-signature.service';

@Module({
  controllers: [PhoneWebhookController],
  providers: [
    PhoneRouteRegistry,
    PhonePersistenceService,
    PhoneOutboxProcessor,
    PhoneService,
    TwilioMessagingClient,
    TwilioSignatureService,
  ],
})
export class PhoneModule {}
