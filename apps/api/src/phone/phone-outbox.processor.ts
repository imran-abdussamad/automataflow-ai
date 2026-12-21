import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { SmsSendResult } from './phone.types';
import { TwilioMessagingClient, UnknownDeliveryException } from './twilio-messaging.client';

interface OutboxRow {
  id: string;
  to_number: string;
  from_number: string;
  body: string;
  attempts: number;
  opted_out: boolean;
  obsolete: boolean;
}

@Injectable()
export class PhoneOutboxProcessor implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PhoneOutboxProcessor.name);
  private poller: NodeJS.Timeout | null = null;
  private processing = false;

  constructor(
    private readonly database: DatabaseService,
    private readonly messaging: TwilioMessagingClient,
  ) {}

  onModuleInit(): void {
    if (!this.database.isConfigured) return;

    const configured = Number(process.env.PHONE_OUTBOX_POLL_MS);
    const interval = Number.isSafeInteger(configured) && configured >= 5000 && configured <= 2147483647
      ? configured : 15000;
    this.poller = setInterval(() => {
      void this.processPendingBatch();
    }, interval);
    this.poller.unref();
  }

  onModuleDestroy(): void {
    if (this.poller) clearInterval(this.poller);
  }

  async processById(id: string): Promise<void> {
    const message = await this.claimMessage(id);
    if (message) await this.deliver(message);
  }

  async processPendingBatch(limit = 10): Promise<void> {
    if (!this.database.isConfigured || this.processing) return;
    this.processing = true;

    try {
      await this.expireLeases();
      // Lease one item at a time so a slow provider cannot exhaust a batch's leases.
      for (let i = 0; i < Math.min(50, Math.max(1, limit)); i++) {
        const message = await this.claimMessage();
        if (!message) break;
        await this.deliver(message);
      }
    } catch {
      this.logger.error('SMS polling failed. Review expired leases before resending.');
    } finally {
      this.processing = false;
    }
  }

  private async expireLeases(): Promise<void> {
    // A worker may have crashed after the provider accepted the SMS.
    await this.database.query(
      `WITH expired AS (
         UPDATE sms_outbox SET status = 'dead_letter', locked_until = NULL,
           last_error = 'Lease expired. Reconcile with provider before retrying.', updated_at = NOW()
         WHERE status = 'processing' AND locked_until < NOW()
         RETURNING sms_message_id
       )
       UPDATE sms_messages SET status = 'failed' WHERE id IN (SELECT sms_message_id FROM expired)`,
    );
  }

  private async claimMessage(id?: string): Promise<OutboxRow | null> {
    const rows = await this.database.query<OutboxRow>(
      `WITH candidate AS (
         SELECT id FROM sms_outbox
         WHERE ($1::uuid IS NULL OR id = $1) AND attempts < 5
           AND (split_part(idempotency_key,':',2) NOT IN ('quote','review') OR
             ($2::boolean AND EXISTS (
               SELECT 1 FROM sms_conversations c JOIN phone_routes r ON r.id=c.phone_route_id
               WHERE c.id=sms_outbox.conversation_id AND c.organisation_id=sms_outbox.organisation_id
                 AND r.organisation_id=c.organisation_id AND r.enabled AND r.twilio_number=sms_outbox.from_number
             )))
           AND NOT booking_hold AND available_at <= NOW() AND status IN ('pending', 'failed')
         ORDER BY created_at, id LIMIT 1 FOR UPDATE SKIP LOCKED
       )
       UPDATE sms_outbox AS o SET status = 'processing', attempts = o.attempts + 1,
         locked_until = NOW() + INTERVAL '2 minutes', updated_at = NOW()
       FROM candidate WHERE o.id = candidate.id
       RETURNING o.id, o.to_number, o.from_number, o.body, o.attempts,
         (split_part(o.idempotency_key,':',2)='booking' AND split_part(o.idempotency_key,':',4)='reminder'
          AND NOT EXISTS (SELECT 1 FROM inspection_bookings b
            WHERE b.organisation_id=o.organisation_id AND b.id::text=split_part(o.idempotency_key,':',3)
              AND b.status='confirmed' AND b.change_id IS NULL AND b.starts_at > now()+interval '15 minutes'
              AND split_part(o.idempotency_key,':',6)=CASE WHEN b.revision=0 THEN '' ELSE 'v'||b.revision::text END)) AS obsolete,
         EXISTS (SELECT 1 FROM sms_conversations c WHERE c.organisation_id = o.organisation_id
           AND c.customer_number = o.to_number AND c.status = 'opted_out') AS opted_out`,
      [id ?? null, process.env.CUSTOMER_FOLLOWUPS_ENABLED === 'true'],
    );
    return rows[0] ?? null;
  }

  private async deliver(message: OutboxRow): Promise<void> {
    if (message.obsolete) {
      await this.finish(message,'dead_letter',null,'Superseded or expired reminder');
      return;
    }
    if (message.opted_out) {
      await this.finish(message, 'dead_letter', null, 'Customer opted out');
      return;
    }
    let result: SmsSendResult;
    try {
      result = await this.messaging.sendSms({
        to: message.to_number,
        from: message.from_number,
        body: message.body,
      });
    } catch (error) {
      const uncertain = error instanceof UnknownDeliveryException;
      const terminal = uncertain || message.attempts >= 5;
      await this.finish(message, terminal ? 'dead_letter' : 'failed', null,
        uncertain ? error.message : 'SMS request failed');
      this.logger.error('SMS request failed for outbox item ' + message.id);
      return;
    }

    // Never turn a persistence error after provider acceptance into a retry.
    await this.finish(message, 'sent', result.sid, null);
  }

  private async finish(
    message: OutboxRow, status: 'sent' | 'failed' | 'dead_letter', sid: string | null, error: string | null,
  ): Promise<void> {
    await this.database.query(
      `WITH finished AS (
         UPDATE sms_outbox SET status = $3, provider_sid = $4,
           sent_at = CASE WHEN $3 = 'sent' THEN NOW() ELSE NULL END,
           available_at = CASE WHEN $3 = 'failed'
             THEN NOW() + make_interval(secs => POWER(2, attempts) * 15) ELSE available_at END,
           locked_until = NULL, last_error = $5, updated_at = NOW()
         WHERE id = $1 AND attempts = $2 AND status = 'processing'
         RETURNING sms_message_id
       )
       UPDATE sms_messages SET provider_sid = $4,
         status = CASE $3 WHEN 'sent' THEN 'sent' WHEN 'failed' THEN 'queued' ELSE 'failed' END
       WHERE id IN (SELECT sms_message_id FROM finished)`,
      [message.id, message.attempts, status, sid, error],
    );
  }
}
