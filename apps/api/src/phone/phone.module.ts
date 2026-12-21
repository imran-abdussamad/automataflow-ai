import { Operations } from './operations';
import { BillingService } from './billing';
import { BusinessController } from './business.controller';
import { BookingChangesService } from './booking-changes.service';
import { SmsDeliveryController } from './sms-delivery.controller';
import { AppointmentReminderWorker } from './appointment-reminder.worker';
import { CalendarRecoveryWorker } from './calendar-recovery.worker';
import { Module } from '@nestjs/common';
import { PhoneWebhookController } from './phone.controller';
import { TwilioSmsWebhookController } from './sms-webhook.controller';
import { HandoffController } from './handoff.controller';
import { DashboardAuthGuard } from './dashboard-auth.guard';
import { HandoffPersistenceService } from './handoff-persistence.service';
import { HandoffMessagingService } from './handoff-messaging.service';
import { InspectionBookingService } from './inspection-booking.service';
import { SmsBookingCoordinatorService } from './sms-booking-coordinator.service';
import { CalendarProviderService } from './calendar-provider.service';
import { PhoneRouteRegistry } from './phone-route.registry';
import { PhonePersistenceService } from './phone-persistence.service';
import { SmsConversationPersistenceService } from './sms-conversation.persistence';
import { RoofingSmsConversationService } from './roofing-sms-conversation.service';
import { PhoneOutboxProcessor } from './phone-outbox.processor';
import { PhoneService } from './phone.service';
import { TwilioMessagingClient } from './twilio-messaging.client';
import { TwilioSignatureService } from './twilio-signature.service';

@Module({
  controllers: [BusinessController, PhoneWebhookController, TwilioSmsWebhookController, HandoffController, SmsDeliveryController],
  providers: [
    Operations, BillingService,
    BookingChangesService,
    PhoneRouteRegistry,
    PhonePersistenceService,
    SmsConversationPersistenceService,
    RoofingSmsConversationService,
    PhoneOutboxProcessor,
    PhoneService,
    TwilioMessagingClient,
    TwilioSignatureService,
    DashboardAuthGuard,
    HandoffPersistenceService,
    HandoffMessagingService,
    InspectionBookingService,
    SmsBookingCoordinatorService,
    CalendarProviderService,
    CalendarRecoveryWorker,
    AppointmentReminderWorker,
  ],
})
export class PhoneModule {}
