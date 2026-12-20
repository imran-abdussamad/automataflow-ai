import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { PhoneRoute, TwilioVoicePayload } from './phone.types';

export interface QueuedSms {
  id: string;
}

interface InsertedRow {
  id: string;
}

@Injectable()
export class PhonePersistenceService {
  constructor(private readonly database: DatabaseService) {}

  async recordIncomingCall(route: PhoneRoute, payload: TwilioVoicePayload): Promise<void> {
    await this.database.query(
      `INSERT INTO phone_calls (
        organisation_id, phone_route_id, call_sid, caller_number,
        dialed_number, route_mode, status
      ) VALUES ($1, $2, $3, $4, $5, $6, 'ringing')
      ON CONFLICT (call_sid) DO UPDATE SET updated_at = NOW() WHERE phone_calls.organisation_id=EXCLUDED.organisation_id AND phone_calls.caller_number=EXCLUDED.caller_number`,
      [route.organisationId, route.id, payload.CallSid, payload.From, route.twilioNumber, route.mode],
    );
  }

  async recordDialOutcome(route: PhoneRoute, payload: TwilioVoicePayload): Promise<void> {
    const receivedStatus = payload.DialCallStatus ?? 'unknown';
    const status = ['completed', 'no-answer', 'busy', 'failed', 'canceled'].includes(receivedStatus)
      ? receivedStatus
      : 'unknown';
    const endedAt = status !== 'ringing';

    await this.database.query(
      `INSERT INTO phone_calls (
        organisation_id, phone_route_id, call_sid, caller_number,
        dialed_number, route_mode, status, ended_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, CASE WHEN $8 THEN NOW() ELSE NULL END)
      ON CONFLICT (call_sid) DO UPDATE
        SET status = CASE WHEN phone_calls.status='missed' THEN 'missed' ELSE EXCLUDED.status END,
            ended_at = EXCLUDED.ended_at,
            updated_at = NOW() WHERE phone_calls.organisation_id=EXCLUDED.organisation_id AND phone_calls.caller_number=EXCLUDED.caller_number`,
      [
        route.organisationId, route.id, payload.CallSid, payload.From,
        route.twilioNumber, route.mode, status, endedAt,
      ],
    );
  }

  async enqueueMissedCallSms(
    route: PhoneRoute,
    payload: TwilioVoicePayload,
    body: string,
  ): Promise<QueuedSms | null> {
    return this.database.transaction(async (transaction) => {
      const calls = await transaction.unsafe(
        `INSERT INTO phone_calls (
          organisation_id, phone_route_id, call_sid, caller_number,
          dialed_number, route_mode, status, ended_at
        ) VALUES ($1, $2, $3, $4, $5, $6, 'missed', NOW())
        ON CONFLICT (call_sid) DO UPDATE
          SET status = 'missed', ended_at = NOW(), updated_at = NOW()
        WHERE phone_calls.organisation_id=EXCLUDED.organisation_id AND phone_calls.caller_number=EXCLUDED.caller_number
          AND phone_calls.phone_route_id=EXCLUDED.phone_route_id
        RETURNING id`,
        [
          route.organisationId, route.id, payload.CallSid, payload.From,
          route.twilioNumber, route.mode,
        ],
      ) as unknown as InsertedRow[];

      const callId = calls[0]?.id;
      if (!callId) throw new Error('Could not persist missed call event');

      const optOuts = await transaction.unsafe(
        `SELECT id FROM sms_conversations
         WHERE organisation_id = $1 AND customer_number = $2 AND status = 'opted_out'
         LIMIT 1`,
        [route.organisationId, payload.From],
      );
      if (optOuts[0]) return null;

      const messages = await transaction.unsafe(
        `INSERT INTO sms_outbox (
          organisation_id, phone_call_id, idempotency_key,
          to_number, from_number, body
        ) VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT (idempotency_key) DO NOTHING
        RETURNING id`,
        [
          route.organisationId,
          callId,
          route.organisationId + ':' + payload.CallSid + ':missed-call-initial',
          payload.From,
          route.twilioNumber,
          body,
        ],
      ) as InsertedRow[];

      const messageId = messages[0]?.id;
      return messageId ? { id: messageId } : null;
    });
  }
}
