import { smsActivityState } from './sms-activity';
import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

export type HandoffStatus = 'pending' | 'contacted' | 'booked' | 'dismissed';

export interface HandoffItem {
  id: string;
  customerNumber: string;
  damageType: string | null;
  urgency: string | null;
  activeLeak: boolean | null;
  propertyAddress: string | null;
  handoffStatus: HandoffStatus;
  lastMessageAt: string;
  createdAt: string;
}

export interface ConversationMessage {
  id: string;
  direction: 'inbound' | 'outbound';
  body: string;
  status: string;
  createdAt: string;
}

export interface BookingContext {
  id: string;
  organisationId: string;
  phoneRouteId: string;
  customerNumber: string;
  propertyAddress: string;
  damageType: string;
  urgency: 'emergency' | 'urgent' | 'routine';
  activeLeak: boolean | null;
}

export interface PendingBooking {
  id: string;
  conversationId: string;
  startsAt: string;
  endsAt: string;
  timeZone: string;
}

@Injectable()
export class HandoffPersistenceService {
  constructor(private readonly database: DatabaseService) {}

  async listHandoffs(organisationId: string): Promise<HandoffItem[]> {
    const rows = await this.database.query<{
      id: string;
      customer_number: string;
      damage_type: string | null;
      urgency: string | null;
      active_leak: boolean | null;
      property_address: string | null;
      handoff_status: HandoffStatus;
      last_message_at: Date | string;
      created_at: Date | string;
    }>(
      `SELECT id, customer_number, damage_type, urgency, active_leak,
              property_address, handoff_status, last_message_at, created_at
       FROM sms_conversations
       WHERE organisation_id = $1
         AND requires_human = TRUE
         AND status = 'human_handoff'
         AND handoff_status IN ('pending', 'contacted')
       ORDER BY CASE WHEN urgency = 'emergency' THEN 0 WHEN urgency = 'urgent' THEN 1 ELSE 2 END,
                last_message_at DESC
       LIMIT 100`,
      [organisationId],
    );

    return rows.map((row) => ({
      id: row.id,
      customerNumber: row.customer_number,
      damageType: row.damage_type,
      urgency: row.urgency,
      activeLeak: row.active_leak,
      propertyAddress: row.property_address,
      handoffStatus: row.handoff_status,
      lastMessageAt: new Date(row.last_message_at instanceof Date ? row.last_message_at.getTime() : row.last_message_at).toISOString(),
      createdAt: new Date(row.created_at instanceof Date ? row.created_at.getTime() : row.created_at).toISOString(),
    }));
  }

  async listMessages(organisationId: string, conversationId: string): Promise<ConversationMessage[]> {
    const rows = await this.database.query<{
      id: string;
      direction: 'inbound' | 'outbound';
      body: string;
      status: string;
      created_at: Date | string;
    }>(
      `SELECT m.id, m.direction, m.body, CASE WHEN o.id IS NULL THEN m.status ELSE ${smsActivityState} END AS status, m.created_at
       FROM sms_messages m
       INNER JOIN sms_conversations c ON c.id = m.conversation_id
       LEFT JOIN sms_outbox o ON o.sms_message_id=m.id AND o.organisation_id=m.organisation_id
       LEFT JOIN sms_delivery_receipts d ON d.provider_sid=o.provider_sid
       WHERE c.organisation_id = $1 AND c.id = $2
       ORDER BY m.created_at ASC
       LIMIT 250`,
      [organisationId, conversationId],
    );

    return rows.map((row) => ({
      id: row.id,
      direction: row.direction,
      body: row.body,
      status: row.status,
      createdAt: new Date(row.created_at instanceof Date ? row.created_at.getTime() : row.created_at).toISOString(),
    }));
  }

  async updateHandoffStatus(
    organisationId: string,
    conversationId: string,
    status: Exclude<HandoffStatus, 'booked'>,
  ): Promise<void> {
    const rows = await this.database.query(
      `UPDATE sms_conversations
       SET handoff_status = $3,
           requires_human = CASE WHEN $3 = 'dismissed' THEN FALSE ELSE TRUE END,
           status = CASE WHEN $3 = 'dismissed' THEN 'closed' ELSE 'human_handoff' END,
           updated_at = NOW()
       WHERE id = $1 AND organisation_id = $2
         AND status = 'human_handoff'
         AND handoff_status IN ('pending', 'contacted')
       RETURNING id`,
      [conversationId, organisationId, status],
    );
    if (!rows[0]) throw new NotFoundException('Handoff conversation not found');
  }

  async getBookingContext(organisationId: string, conversationId: string): Promise<BookingContext> {
    const rows = await this.database.query<{
      id: string;
      organisation_id: string;
      phone_route_id: string;
      customer_number: string;
      property_address: string | null;
      damage_type: string | null;
      urgency: BookingContext['urgency'] | null;
      active_leak: boolean | null;
      status: string;
      requires_human: boolean;
      handoff_status: HandoffStatus;
    }>(
      `SELECT id, organisation_id, phone_route_id, customer_number,
              property_address, damage_type, urgency, active_leak,
              status, requires_human, handoff_status
       FROM sms_conversations
       WHERE id = $1 AND organisation_id = $2
       LIMIT 1`,
      [conversationId, organisationId],
    );
    const row = rows[0];
    if (!row) throw new NotFoundException('Handoff conversation not found');
    if (row.status !== 'human_handoff' || !row.requires_human || row.handoff_status === 'dismissed') {
      throw new ConflictException('This conversation is not awaiting human handoff');
    }
    if (!row.property_address || !row.damage_type || !row.urgency) {
      throw new ConflictException('The roofing lead is missing required booking details');
    }

    return {
      id: row.id,
      organisationId: row.organisation_id,
      phoneRouteId: row.phone_route_id,
      customerNumber: row.customer_number,
      propertyAddress: row.property_address,
      damageType: row.damage_type,
      urgency: row.urgency,
      activeLeak: row.active_leak,
    };
  }



  async getReplyContext(
    organisationId: string,
    conversationId: string,
  ): Promise<{ phoneRouteId: string; customerNumber: string }> {
    const rows = await this.database.query<{
      phone_route_id: string;
      customer_number: string;
      status: string;
      requires_human: boolean;
      handoff_status: HandoffStatus;
    }>(
      `SELECT phone_route_id, customer_number, status, requires_human, handoff_status
       FROM sms_conversations
       WHERE id = $1 AND organisation_id = $2
       LIMIT 1`,
      [conversationId, organisationId],
    );
    const row = rows[0];
    if (!row) throw new NotFoundException('Handoff conversation not found');
    if (row.status !== 'human_handoff' || !row.requires_human ||
        !['pending', 'contacted'].includes(row.handoff_status)) {
      throw new ConflictException('This lead is not available for a team reply');
    }
    return { phoneRouteId: row.phone_route_id, customerNumber: row.customer_number };
  }

  async isInternallyAvailable(startsAt: string, endsAt: string): Promise<boolean> {
    const rows = await this.database.query(
      `SELECT id FROM inspection_bookings
       WHERE status IN ('pending', 'confirmed')
         AND ((starts_at < $2::timestamptz AND ends_at > $1::timestamptz)
           OR (target_start < $2::timestamptz AND target_end > $1::timestamptz))
       LIMIT 1`,
      [startsAt, endsAt],
    );
    return rows.length === 0;
  }

  async reserveBooking(
    context: BookingContext,
    startsAt: string,
    endsAt: string,
    timeZone: string,
  ): Promise<PendingBooking> {
    return this.database.transaction(async (transaction) => {
      await transaction.unsafe(
        'SELECT pg_advisory_xact_lock(hashtext($1))',
        ['inspection-booking:' + (process.env.GOOGLE_CALENDAR_ID ?? 'mock-global')],
      );

      const eligible = await transaction.unsafe(
        `SELECT id FROM sms_conversations
         WHERE id = $1 AND organisation_id = $2
           AND status = 'human_handoff'
           AND requires_human = TRUE
           AND handoff_status IN ('pending', 'contacted')
         FOR UPDATE`,
        [context.id, context.organisationId],
      );
      if (!eligible[0]) throw new ConflictException('This lead is no longer awaiting inspection booking');

      const existing = await transaction.unsafe(
        `SELECT id FROM inspection_bookings
         WHERE conversation_id = $1 AND status IN ('pending', 'confirmed')
         LIMIT 1`,
        [context.id],
      );
      if (existing[0]) throw new ConflictException('This lead already has an active inspection booking');

      const overlapping = await transaction.unsafe(
        `SELECT id FROM inspection_bookings
         WHERE status IN ('pending', 'confirmed')
           AND ((starts_at < $2::timestamptz AND ends_at > $1::timestamptz)
           OR (target_start < $2::timestamptz AND target_end > $1::timestamptz))
         LIMIT 1`,
        [startsAt, endsAt],
      );
      if (overlapping[0]) throw new ConflictException('This inspection slot is already reserved');

      const inserted = await transaction.unsafe(
        `INSERT INTO inspection_bookings (
          organisation_id, conversation_id, customer_number, property_address,
          damage_type, urgency, starts_at, ends_at, time_zone, status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'pending')
        RETURNING id`,
        [
          context.organisationId, context.id, context.customerNumber,
          context.propertyAddress, context.damageType, context.urgency,
          startsAt, endsAt, timeZone,
        ],
      ) as unknown as Array<{ id: string }>;

      if (!inserted[0]) throw new Error('Could not reserve inspection slot');
      return {
        id: inserted[0].id,
        conversationId: context.id,
        startsAt,
        endsAt,
        timeZone,
      };
    });
  }

  async confirmBooking(
    organisationId: string,
    bookingId: string,
    calendarEventId: string,
    confirmation?: { customerNumber: string; fromNumber: string; body: string },
  ): Promise<string | null> {
    return this.database.transaction(async (transaction) => {
      const rows = await transaction.unsafe(
        `UPDATE inspection_bookings
         SET status = 'confirmed', calendar_event_id = $3, failure_reason = NULL, updated_at = NOW()
         WHERE id = $1 AND organisation_id = $2 AND status = 'pending'
         RETURNING conversation_id`,
        [bookingId, organisationId, calendarEventId],
      ) as unknown as Array<{ conversation_id: string }>;
      if (!rows[0]) throw new NotFoundException('Pending inspection booking not found');

      await transaction.unsafe(
        `UPDATE sms_conversations
         SET handoff_status = 'booked', requires_human = FALSE,
             offered_slots = NULL, slot_offer_expires_at = NULL, updated_at = NOW()
         WHERE id = $1 AND organisation_id = $2`,
        [rows[0].conversation_id, organisationId],
      );
      if (!confirmation) return null;
      const conversationId = rows[0].conversation_id;
      const state = await transaction.unsafe(
        'SELECT status FROM sms_conversations WHERE id = $1 AND organisation_id = $2 FOR UPDATE',
        [conversationId, organisationId],
      ) as unknown as Array<{ status: string }>;
      if (!state[0]) throw new Error('Booking conversation missing');
      if (state[0].status === 'opted_out') return null;
      const key = organisationId + ':booking:' + bookingId + ':confirmation';
      const existing = await transaction.unsafe(
        'SELECT id FROM sms_outbox WHERE idempotency_key = $1', [key],
      ) as unknown as Array<{ id: string }>;
      if (existing[0]) return existing[0].id;
      const messages = await transaction.unsafe(
        "INSERT INTO sms_messages (organisation_id, conversation_id, direction, body, status) VALUES ($1,$2,'outbound',$3,'queued') RETURNING id",
        [organisationId, conversationId, confirmation.body],
      ) as unknown as Array<{ id: string }>;
      if (!messages[0]) throw new Error('Confirmation message insert failed');
      const outbox = await transaction.unsafe(
        'INSERT INTO sms_outbox (organisation_id, conversation_id, sms_message_id, idempotency_key, to_number, from_number, body) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id',
        [organisationId, conversationId, messages[0].id, key, confirmation.customerNumber, confirmation.fromNumber, confirmation.body],
      ) as unknown as Array<{ id: string }>;
      if (!outbox[0]) throw new Error('Confirmation outbox insert failed');
      return outbox[0].id;
    });
  }

  async listMissingConfirmations(organisationId: string) {
    return this.database.query(
      `SELECT b.id, b.conversation_id, b.starts_at,
        CASE WHEN c.status='opted_out' THEN 'opted_out' WHEN b.starts_at <= NOW() THEN 'past'
          WHEN NOT r.enabled THEN 'route_disabled' ELSE 'provider_review_required' END AS recovery_status
        FROM inspection_bookings b JOIN sms_conversations c ON c.id=b.conversation_id AND c.organisation_id=b.organisation_id
        JOIN phone_routes r ON r.id=c.phone_route_id AND r.organisation_id=b.organisation_id
        WHERE b.organisation_id=$1 AND b.status='confirmed' AND b.change_id IS NULL AND b.revision=0 AND NOT EXISTS
          (SELECT 1 FROM sms_outbox o WHERE o.idempotency_key=b.organisation_id::text || ':booking:' || b.id::text || ':confirmation')
        ORDER BY b.starts_at LIMIT 100`, [organisationId],
    );
  }

  async recoverHistoricalConfirmation(organisationId: string, bookingId: string) {
    return this.database.transaction(async tx => {
      const rows = await tx.unsafe(
        `SELECT b.conversation_id,b.customer_number,b.property_address,b.starts_at,b.time_zone,
          c.status AS conversation_status,r.twilio_number,r.enabled,
          b.starts_at > NOW() AS future
          FROM inspection_bookings b JOIN sms_conversations c ON c.id=b.conversation_id AND c.organisation_id=b.organisation_id
          JOIN phone_routes r ON r.id=c.phone_route_id AND r.organisation_id=b.organisation_id
          WHERE b.id=$1 AND b.organisation_id=$2 AND b.status='confirmed' AND b.change_id IS NULL AND b.revision=0
          FOR UPDATE OF b,c,r`, [bookingId,organisationId],
      ) as unknown as Array<{conversation_id:string;customer_number:string;property_address:string;starts_at:string;time_zone:string;conversation_status:string;twilio_number:string;enabled:boolean;future:boolean}>;
      const row=rows[0];
      if (!row) throw new NotFoundException('Confirmed booking not found');
      const key=organisationId+':booking:'+bookingId+':confirmation';
      const existing=await tx.unsafe('SELECT id FROM sms_outbox WHERE idempotency_key=$1',[key]);
      if (existing.length) return {status:'already_recorded'};
      if (!row.future || !row.enabled || row.conversation_status==='opted_out') throw new ConflictException('Booking is not eligible for confirmation recovery');
      const formatted=new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeStyle:'short',timeZone:row.time_zone}).format(new Date(row.starts_at));
      const body='Your roof inspection is booked for '+formatted+' ('+row.time_zone+'). Address: '+row.property_address+'. Reply to this message if you need to make a change.';
      const messages=await tx.unsafe("INSERT INTO sms_messages (organisation_id,conversation_id,direction,body,status) VALUES ($1,$2,'outbound',$3,'queued') RETURNING id",[organisationId,row.conversation_id,body]) as unknown as Array<{id:string}>;
      if (!messages[0]) throw new Error('Recovery message insert failed');
      await tx.unsafe('INSERT INTO sms_outbox (organisation_id,conversation_id,sms_message_id,idempotency_key,to_number,from_number,body) VALUES ($1,$2,$3,$4,$5,$6,$7)',[organisationId,row.conversation_id,messages[0].id,key,row.customer_number,row.twilio_number,body]);
      return {status:'queued'};
    });
  }

  async markCalendarRecovery(organisationId: string, bookingId: string): Promise<void> {
    await this.database.query(
      "UPDATE inspection_bookings SET failure_reason='calendar-recovery:0', updated_at=NOW() WHERE id=$1 AND organisation_id=$2 AND status='pending'",
      [bookingId, organisationId],
    );
  }

  async failBooking(organisationId: string, bookingId: string, reason: string): Promise<void> {
    await this.database.query(
      `UPDATE inspection_bookings
       SET status = 'failed', failure_reason = LEFT($3, 500), updated_at = NOW()
       WHERE id = $1 AND organisation_id = $2 AND status = 'pending'`,
      [bookingId, organisationId, reason],
    );
  }
}
