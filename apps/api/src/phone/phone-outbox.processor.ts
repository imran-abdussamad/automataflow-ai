import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { SmsSendResult } from './phone.types';
import { TwilioMessagingClient } from './twilio-messaging.client';

interface OutboxRow {
  id: string;
  to_number: string;
  from_number: string;
  body: string;
  attempts: number;
  sms_message_id: string | null;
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

    const interval = Math.max(5000, Number(process.env.PHONE_OUTBOX_POLL_MS ?? 15000));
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
      const messages = await this.claimMessages(Math.min(50, Math.max(1, limit)));
      for (const message of messages) {
        await this.deliver(message);
      }
    } catch {
      this.logger.error('Phone outbox polling failed; queued messages remain persisted for retry');
    } finally {
      this.processing = false;
    }
  }

  private async claimMessage(id: string): Promise<OutboxRow | null> {
    const rows = await this.database.transaction(async (transaction) => {
      await transaction.unsafe(
        `UPDATE sms_outbox
         SET status = 'dead_letter', locked_until = NULL,
             last_error = COALESCE(last_error, 'Worker lease expired after final attempt'),
             updated_at = NOW()
         WHERE status = 'processing' AND locked_until < NOW() AND attempts >= 5`,
      );
      const selected = await transaction.unsafe(
        `SELECT id, to_number, from_number, body, attempts, sms_message_id
         FROM sms_outbox
         WHERE id = $1
           AND attempts < 5
           AND available_at <= NOW()
           AND (
             status IN ('pending', 'failed')
             OR (status = 'processing' AND locked_until < NOW())
           )
         FOR UPDATE SKIP LOCKED`,
        [id],
      ) as unknown as OutboxRow[];

      if (!selected[0]) return [];

      await transaction.unsafe(
        `UPDATE sms_outbox
         SET status = 'processing', attempts = attempts + 1,
             locked_until = NOW() + INTERVAL '2 minutes', updated_at = NOW()
         WHERE id = $1`,
        [id],
      );

      return selected;
    });

    if (!rows[0]) return null;
    return { ...rows[0], attempts: Number(rows[0].attempts) + 1 };
  }

  private async claimMessages(limit: number): Promise<OutboxRow[]> {
    return this.database.transaction(async (transaction) => {
      await transaction.unsafe(
        `UPDATE sms_outbox
         SET status = 'dead_letter', locked_until = NULL,
             last_error = COALESCE(last_error, 'Worker lease expired after final attempt'),
             updated_at = NOW()
         WHERE status = 'processing' AND locked_until < NOW() AND attempts >= 5`,
      );
      const selected = await transaction.unsafe(
        `SELECT id, to_number, from_number, body, attempts, sms_message_id
         FROM sms_outbox
         WHERE attempts < 5
           AND available_at <= NOW()
           AND (
             status IN ('pending', 'failed')
             OR (status = 'processing' AND locked_until < NOW())
           )
         ORDER BY created_at ASC
         LIMIT $1
         FOR UPDATE SKIP LOCKED`,
        [limit],
      ) as unknown as OutboxRow[];

      for (const message of selected) {
        await transaction.unsafe(
          `UPDATE sms_outbox
           SET status = 'processing', attempts = attempts + 1,
               locked_until = NOW() + INTERVAL '2 minutes', updated_at = NOW()
           WHERE id = $1`,
          [message.id],
        );
      }

      return selected.map((message) => ({
        ...message,
        attempts: Number(message.attempts) + 1,
      }));
    });
  }

  private async deliver(message: OutboxRow): Promise<void> {
    try {
      const result = await this.messaging.sendSms({
        to: message.to_number,
        from: message.from_number,
        body: message.body,
      });

      await this.markSent(message, result);
      this.logger.log('Persisted SMS delivery result for outbox item ' + message.id);
    } catch (error) {
      await this.markFailed(message, error);
      this.logger.error('SMS delivery failed; retry state persisted for outbox item ' + message.id);
    }
  }

  private async markSent(message: OutboxRow, result: SmsSendResult): Promise<void> {
    await this.database.query(
      `UPDATE sms_outbox
       SET status = 'sent', provider_sid = $2, sent_at = NOW(),
           locked_until = NULL, last_error = NULL, updated_at = NOW()
       WHERE id = $1`,
      [message.id, result.sid],
    );
    if (message.sms_message_id) {
      await this.database.query(
        `UPDATE sms_messages SET status = 'sent', provider_sid = $2 WHERE id = $1`,
        [message.sms_message_id, result.sid],
      );
    }
  }

  private async markFailed(message: OutboxRow, error: unknown): Promise<void> {
    const errorText = error instanceof Error ? error.message : 'Unknown SMS delivery error';
    await this.database.query(
      `UPDATE sms_outbox
       SET status = CASE WHEN $2 >= 5 THEN 'dead_letter' ELSE 'failed' END,
           available_at = NOW() + make_interval(secs => LEAST(3600, (POWER(2, $2)::INTEGER) * 15)),
           locked_until = NULL, last_error = LEFT($3, 500), updated_at = NOW()
       WHERE id = $1`,
      [message.id, message.attempts, errorText],
    );
    if (message.sms_message_id) {
      await this.database.query(
        `UPDATE sms_messages SET status = CASE WHEN $2 >= 5 THEN 'failed' ELSE 'queued' END WHERE id = $1`,
        [message.sms_message_id, message.attempts],
      );
    }
  }
}
