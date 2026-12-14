import { Module } from '@nestjs/common';
import { PhoneWebhookController } from './phone.controller';
import { TwilioSmsWebhookController } from './sms-webhook.controller';
import { PhoneRouteRegistry } from './phone-route.registry';
import { PhonePersistenceService } from './phone-persistence.service';
import { SmsConversationPersistenceService } from './sms-conversation.persistence';
import { RoofingSmsConversationService } from './roofing-sms-conversation.service';
import { PhoneOutboxProcessor } from './phone-outbox.processor';
import { PhoneService } from './phone.service';
import { TwilioMessagingClient } from './twilio-messaging.client';
import { TwilioSignatureService } from './twilio-signature.service';

@Module({
  controllers: [PhoneWebhookController, TwilioSmsWebhookController],
  providers: [
    PhoneRouteRegistry,
    PhonePersistenceService,
    SmsConversationPersistenceService,
    RoofingSmsConversationService,
    PhoneOutboxProcessor,
    PhoneService,
    TwilioMessagingClient,
    TwilioSignatureService,
  ],
})
export class PhoneModule {}
