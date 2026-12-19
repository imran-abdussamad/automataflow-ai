import { ConflictException, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { PhoneRoute } from './phone.types';
import { InboundSmsResult, SmsConversationState, TwilioInboundSmsPayload } from './sms-conversation.types';

interface ConversationRow {
  id: string;
  status: SmsConversationState['status'];
  damage_type: string | null;
  urgency: SmsConversationState['urgency'];
  active_leak: boolean | null;
  property_address: string | null;
  last_question: SmsConversationState['lastQuestion'];
  requires_human: boolean;
}

export interface SmsBookingSlot {
  startsAt: string;
  endsAt: string;
  timeZone: string;
  label: string;
}

export interface SmsBookingOffer {
  slots: SmsBookingSlot[];
  expiresAt: string;
}

interface InsertedRow {
  id: string;
}

function mapConversation(row: ConversationRow): SmsConversationState {
  return {
    id: row.id,
    status: row.status,
    damageType: row.damage_type,
    urgency: row.urgency,
    activeLeak: row.active_leak,
    propertyAddress: row.property_address,
    lastQuestion: row.last_question,
    requiresHuman: row.requires_human,
  };
}

@Injectable()
export class SmsConversationPersistenceService {
  constructor(private readonly database: DatabaseService) {}

  async recordInbound(
    route: PhoneRoute,
    payload: TwilioInboundSmsPayload,
  ): Promise<InboundSmsResult> {
    return this.database.transaction(async (transaction) => {
      const conversations = await transaction.unsafe(
        `INSERT INTO sms_conversations (
          organisation_id, phone_route_id, customer_number
        ) VALUES ($1, $2, $3)
        ON CONFLICT (organisation_id, customer_number) DO UPDATE
          SET phone_route_id = EXCLUDED.phone_route_id,
              last_message_at = NOW(),
              updated_at = NOW()
        RETURNING id, status, damage_type, urgency, active_leak,
                  property_address, last_question, requires_human`,
        [route.organisationId, route.id, payload.From],
      ) as unknown as ConversationRow[];

      const row = conversations[0];
      if (!row) throw new Error('Could not create or load SMS conversation');

      const inserted = await transaction.unsafe(
        `INSERT INTO sms_messages (
          organisation_id, conversation_id, provider_sid,
          direction, body, status
        ) VALUES ($1, $2, $3, 'inbound', $4, 'received')
        ON CONFLICT (provider_sid) DO NOTHING
        RETURNING id`,
        [route.organisationId, row.id, payload.MessageSid, payload.Body],
      ) as unknown as InsertedRow[];

      if (inserted[0]) await transaction.unsafe(
        `WITH stopped AS (UPDATE sms_outbox SET status='dead_letter',last_error='Customer replied',updated_at=NOW() WHERE organisation_id=$1 AND conversation_id=$2 AND status IN ('pending','failed') AND idempotency_key LIKE $1::text||':quote:%' RETURNING sms_message_id) UPDATE sms_messages SET status='failed' WHERE id IN (SELECT sms_message_id FROM stopped)`, [route.organisationId,row.id]);
      return {
        conversation: mapConversation(row),
        duplicate: !inserted[0],
      };
    });
  }

  async updateConversation(conversation: SmsConversationState): Promise<void> {
    await this.database.query(
      `UPDATE sms_conversations
       SET status = $2,
           damage_type = $3,
           urgency = $4,
           active_leak = $5,
           property_address = $6,
           last_question = $7,
           requires_human = $8,
           offered_slots = CASE WHEN $2 IN ('active', 'closed', 'opted_out') THEN NULL ELSE offered_slots END,
           slot_offer_expires_at = CASE WHEN $2 IN ('active', 'closed', 'opted_out') THEN NULL ELSE slot_offer_expires_at END,
           opted_out_at = CASE
             WHEN $2 = 'opted_out' THEN COALESCE(opted_out_at, NOW())
             ELSE NULL
           END,
           updated_at = NOW()
       WHERE id = $1`,
      [
        conversation.id,
        conversation.status,
        conversation.damageType,
        conversation.urgency,
        conversation.activeLeak,
        conversation.propertyAddress,
        conversation.lastQuestion,
        conversation.requiresHuman,
      ],
    );
  }

  async cancelPendingReplies(conversationId: string): Promise<void> {
    await this.database.query(
      `WITH cancelled AS (
        UPDATE sms_outbox
        SET status = 'dead_letter',
            locked_until = NULL,
            last_error = 'Cancelled because the customer opted out',
            updated_at = NOW()
        WHERE conversation_id = $1 AND status IN ('pending', 'failed')
        RETURNING sms_message_id
      )
      UPDATE sms_messages
      SET status = 'failed'
      WHERE id IN (
        SELECT sms_message_id FROM cancelled WHERE sms_message_id IS NOT NULL
      )`,
      [conversationId],
    );
  }

  async enqueueReply(
    route: PhoneRoute,
    conversation: SmsConversationState,
    payload: TwilioInboundSmsPayload,
    body: string,
  ): Promise<string | null> {
    return this.database.transaction(async (transaction) => {
      const messages = await transaction.unsafe(
        `INSERT INTO sms_messages (
          organisation_id, conversation_id, direction, body, status
        ) VALUES ($1, $2, 'outbound', $3, 'queued')
        RETURNING id`,
        [route.organisationId, conversation.id, body],
      ) as unknown as InsertedRow[];

      const messageId = messages[0]?.id;
      if (!messageId) throw new Error('Could not persist assistant SMS reply');

      const outbox = await transaction.unsafe(
        `INSERT INTO sms_outbox (
          organisation_id, phone_call_id, conversation_id, sms_message_id,
          idempotency_key, to_number, from_number, body
        ) VALUES ($1, NULL, $2, $3, $4, $5, $6, $7)
        ON CONFLICT (idempotency_key) DO NOTHING
        RETURNING id`,
        [
          route.organisationId,
          conversation.id,
          messageId,
          route.organisationId + ':' + payload.MessageSid + ':assistant-reply',
          payload.From,
          route.twilioNumber,
          body,
        ],
      ) as unknown as InsertedRow[];

      if (!outbox[0]) {
        await transaction.unsafe('DELETE FROM sms_messages WHERE id = $1', [messageId]);
        return null;
      }

      return outbox[0].id;
    });
  }


  async saveBookingOffers(
    organisationId: string,
    conversationId: string,
    slots: SmsBookingSlot[],
    expiresAt: string,
  ): Promise<void> {
    const rows = await this.database.query(
      `UPDATE sms_conversations
       SET offered_slots = $3::jsonb,
           slot_offer_expires_at = $4::timestamptz,
           updated_at = NOW()
       WHERE id = $1 AND organisation_id = $2
         AND status = 'human_handoff'
         AND requires_human = TRUE
         AND handoff_status IN ('pending', 'contacted')
       RETURNING id`,
      [conversationId, organisationId, JSON.stringify(slots), expiresAt],
    );
    if (!rows[0]) throw new ConflictException('Lead is no longer eligible for an SMS booking offer');
  }

  async getBookingOffers(
    organisationId: string,
    conversationId: string,
  ): Promise<SmsBookingOffer | null> {
    const rows = await this.database.query<{
      offered_slots: SmsBookingSlot[] | string | null;
      slot_offer_expires_at: Date | string | null;
    }>(
      `SELECT offered_slots, slot_offer_expires_at
       FROM sms_conversations
       WHERE id = $1 AND organisation_id = $2
         AND status = 'human_handoff'
         AND requires_human = TRUE
         AND handoff_status IN ('pending', 'contacted')
       LIMIT 1`,
      [conversationId, organisationId],
    );
    const row = rows[0];
    if (!row?.offered_slots || !row.slot_offer_expires_at) return null;

    const expiresAt = new Date(
      row.slot_offer_expires_at instanceof Date
        ? row.slot_offer_expires_at.getTime()
        : row.slot_offer_expires_at,
    ).toISOString();
    if (Date.parse(expiresAt) <= Date.now()) {
      await this.clearBookingOffers(organisationId, conversationId);
      return null;
    }

    try {
      const slots = typeof row.offered_slots === 'string'
        ? JSON.parse(row.offered_slots) as SmsBookingSlot[]
        : row.offered_slots;
      if (!Array.isArray(slots) || slots.length === 0 || slots.length > 5) return null;
      return { slots, expiresAt };
    } catch {
      return null;
    }
  }

  async clearBookingOffers(organisationId: string, conversationId: string): Promise<void> {
    await this.database.query(
      `UPDATE sms_conversations
       SET offered_slots = NULL, slot_offer_expires_at = NULL, updated_at = NOW()
       WHERE id = $1 AND organisation_id = $2`,
      [conversationId, organisationId],
    );
  }

  async enqueueHumanReply(
    route: PhoneRoute,
    conversationId: string,
    clientMessageId: string,
    customerNumber: string,
    body: string,
  ): Promise<string | null> {
    return this.database.transaction(async (transaction) => {
      const conversationRows = await transaction.unsafe(
        `SELECT status, requires_human, handoff_status
         FROM sms_conversations
         WHERE id = $1 AND organisation_id = $2
         FOR UPDATE`,
        [conversationId, route.organisationId],
      ) as unknown as Array<{ status: string; requires_human: boolean; handoff_status: string }>;
      const conversation = conversationRows[0];
      if (!conversation || conversation.status === 'opted_out') {
        throw new ConflictException('Customer has opted out or the conversation no longer exists');
      }
      if (conversation.status !== 'human_handoff' || !conversation.requires_human ||
          !['pending', 'contacted'].includes(conversation.handoff_status)) {
        throw new ConflictException('This lead is not available for a team reply');
      }

      const messages = await transaction.unsafe(
        `INSERT INTO sms_messages (
          organisation_id, conversation_id, direction, body, status
        ) VALUES ($1, $2, 'outbound', $3, 'queued')
        RETURNING id`,
        [route.organisationId, conversationId, body],
      ) as unknown as InsertedRow[];
      const messageId = messages[0]?.id;
      if (!messageId) throw new Error('Could not persist team SMS reply');

      const outbox = await transaction.unsafe(
        `INSERT INTO sms_outbox (
          organisation_id, phone_call_id, conversation_id, sms_message_id,
          idempotency_key, to_number, from_number, body
        ) VALUES ($1, NULL, $2, $3, $4, $5, $6, $7)
        ON CONFLICT (idempotency_key) DO NOTHING
        RETURNING id`,
        [
          route.organisationId,
          conversationId,
          messageId,
          route.organisationId + ':human-reply:' + conversationId + ':' + clientMessageId,
          customerNumber,
          route.twilioNumber,
          body,
        ],
      ) as unknown as InsertedRow[];

      if (!outbox[0]) {
        await transaction.unsafe('DELETE FROM sms_messages WHERE id = $1', [messageId]);
        return null;
      }
      return outbox[0].id;
    });
  }

  async enqueueOwnerAlert(
    route: PhoneRoute,
    conversationId: string,
    ownerNumber: string,
    body: string,
  ): Promise<string | null> {
    const rows = await this.database.query(
      `INSERT INTO sms_outbox (
        organisation_id, phone_call_id, conversation_id, sms_message_id,
        idempotency_key, to_number, from_number, body
      ) VALUES ($1, NULL, $2, NULL, $3, $4, $5, $6)
      ON CONFLICT (idempotency_key) DO NOTHING
      RETURNING id`,
      [
        route.organisationId,
        conversationId,
        route.organisationId + ':emergency-owner-alert:' + conversationId,
        ownerNumber,
        route.twilioNumber,
        body,
      ],
    ) as unknown as InsertedRow[];
    return rows[0]?.id ?? null;
  }

  async enqueueBookingConfirmation(
    route: PhoneRoute,
    conversationId: string,
    bookingId: string,
    customerNumber: string,
    body: string,
  ): Promise<string | null> {
    return this.database.transaction(async (transaction) => {
      const conversationRows = await transaction.unsafe(
        `SELECT status FROM sms_conversations
         WHERE id = $1 AND organisation_id = $2
         FOR UPDATE`,
        [conversationId, route.organisationId],
      ) as unknown as Array<{ status: string }>;
      if (!conversationRows[0] || conversationRows[0].status === 'opted_out') return null;

      const messages = await transaction.unsafe(
        `INSERT INTO sms_messages (
          organisation_id, conversation_id, direction, body, status
        ) VALUES ($1, $2, 'outbound', $3, 'queued')
        RETURNING id`,
        [route.organisationId, conversationId, body],
      ) as unknown as InsertedRow[];

      const messageId = messages[0]?.id;
      if (!messageId) throw new Error('Could not persist inspection booking confirmation');

      const outbox = await transaction.unsafe(
        `INSERT INTO sms_outbox (
          organisation_id, phone_call_id, conversation_id, sms_message_id,
          idempotency_key, to_number, from_number, body
        ) VALUES ($1, NULL, $2, $3, $4, $5, $6, $7)
        ON CONFLICT (idempotency_key) DO NOTHING
        RETURNING id`,
        [
          route.organisationId,
          conversationId,
          messageId,
          route.organisationId + ':booking:' + bookingId + ':confirmation',
          customerNumber,
          route.twilioNumber,
          body,
        ],
      ) as unknown as InsertedRow[];

      if (!outbox[0]) {
        await transaction.unsafe('DELETE FROM sms_messages WHERE id = $1', [messageId]);
        return null;
      }
      return outbox[0].id;
    });
  }
}
