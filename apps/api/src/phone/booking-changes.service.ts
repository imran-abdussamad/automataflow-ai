import { ConflictException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { CalendarProviderService } from './calendar-provider.service';
import type { BookingInput } from './inspection-booking.service';

interface Booking {
  status: string;
  id: string;
  organisation_id: string;
  conversation_id: string;
  calendar_event_id: string;
  revision: number;
  starts_at: Date;
  ends_at: Date;
  change_id: string;
  change_attempts: number;
  target_start: Date | null;
  target_end: Date | null;
  target_zone: string | null;
}

const prefix = (b: Booking) => b.organisation_id + ':booking:' + b.id + ':';

@Injectable()
export class BookingChangesService implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private running = false;
  private readonly logger = new Logger(BookingChangesService.name);

  constructor(private readonly db: DatabaseService, private readonly calendar: CalendarProviderService) {}

  onModuleInit() {
    if (!this.db.isConfigured) return;
    this.timer = setInterval(() => void this.recover().catch(() => this.logger.warn('Booking recovery failed')), 30000);
    this.timer.unref();
  }

  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  async recover() {
    if (this.running) return;
    this.running = true;
    try {
      const due = await this.db.query<{change_id: string}>(
        `SELECT change_id FROM inspection_bookings WHERE change_id IS NOT NULL
         AND retry_at <= now() ORDER BY retry_at LIMIT 10`);
      for (const row of due) await this.apply(row.change_id);
    } finally { this.running = false; }
  }

  async request(org: string, id: string, revision: number, target: BookingInput | null) {
    const changeId = await this.db.transaction(async tx => {
      await tx.unsafe('SELECT pg_advisory_xact_lock(hashtext($1))',
        ['inspection-booking:' + (process.env.GOOGLE_CALENDAR_ID ?? 'mock-global')]);
      const [b] = await tx.unsafe(
        `SELECT * FROM inspection_bookings WHERE organisation_id=$1 AND id=$2 FOR UPDATE`,
        [org, id]) as Booking[];
      if (!b) throw new NotFoundException('Booking not found');
      if (b.change_id || b.revision !== revision || !b.calendar_event_id ||
          b.starts_at.getTime() <= Date.now() || b.status !== 'confirmed') {
        throw new ConflictException('Refresh the booking before making changes');
      }
      if (target) {
        const [busy] = await tx.unsafe(
          `SELECT id FROM inspection_bookings WHERE id<>$1 AND status IN ('pending','confirmed')
           AND ((starts_at < $3 AND ends_at > $2) OR (target_start < $3 AND target_end > $2)) LIMIT 1`,
          [id, target.startsAt, target.endsAt]);
        if (busy) throw new ConflictException('Inspection slot reserved');
      }
      const pending = await tx.unsafe(
        `SELECT status FROM sms_outbox WHERE organisation_id=$1 AND idempotency_key LIKE $2
         AND status IN ('pending','failed','processing') FOR UPDATE`, [org, prefix(b)+'%']) as {status:string}[];
      if (pending.some(row => row.status === 'processing')) throw new ConflictException('Message in progress, retry shortly');
      await tx.unsafe(
        `UPDATE sms_outbox SET booking_hold=true WHERE organisation_id=$1 AND idempotency_key LIKE $2
         AND status IN ('pending','failed')`, [org, prefix(b)+'%']);
      const [row] = await tx.unsafe(
        `UPDATE inspection_bookings SET change_id=gen_random_uuid(), target_start=$2, target_end=$3,
         target_zone=$4, change_attempts=0, retry_at=now(), updated_at=now() WHERE id=$1 RETURNING change_id`,
        [id, target?.startsAt ?? null, target?.endsAt ?? null, target?.timeZone ?? null]) as {change_id:string}[];
      return row!.change_id;
    });
    return { bookingId: id, changeId, status: await this.apply(changeId) };
  }

  async retry(org: string, id: string, changeId: string) {
    // Retain the attempt count. A manual retry cannot erase an earlier ambiguous write.
    const [row] = await this.db.query(
      `UPDATE inspection_bookings SET retry_at=now() WHERE organisation_id=$1 AND id=$2
       AND change_id=$3 AND retry_at IS NULL RETURNING id`, [org, id, changeId]);
    if (!row) throw new ConflictException('No matching change awaiting review');
    return { bookingId: id, changeId, status: await this.apply(changeId) };
  }

  private async apply(changeId: string) {
    // Persist the attempt before calling Google. A crash must never make an uncertain retry look like a first attempt.
    const [lease] = await this.db.query(
      `UPDATE inspection_bookings SET change_attempts=change_attempts+1,
       retry_at=now()+interval '2 minutes'
       WHERE change_id=$1 AND retry_at<=now() RETURNING id`, [changeId]);
    if (!lease) return 'pending';
    try {
      return await this.db.transaction(async tx => {
        const [b] = await tx.unsafe(
          'SELECT * FROM inspection_bookings WHERE change_id=$1 FOR UPDATE', [changeId]) as Booking[];
        if (!b) return 'refresh';
        const target = b.target_start && b.target_end && b.target_zone ? {
          startsAt: b.target_start.toISOString(), endsAt: b.target_end.toISOString(), timeZone: b.target_zone,
        } : null;
        const outcome = await this.calendar.changeEvent({
          eventId: b.calendar_event_id, bookingId: b.id, changeId, target,
          startsAt: b.starts_at.toISOString(), endsAt: b.ends_at.toISOString(),
        });
        if (outcome === 'busy') {
          if (b.change_attempts > 1) throw new Error('Previous change outcome uncertain');
          await tx.unsafe(`UPDATE sms_outbox SET booking_hold=false WHERE booking_hold
            AND organisation_id=$1 AND idempotency_key LIKE $2`, [b.organisation_id, prefix(b)+'%']);
          await tx.unsafe(`UPDATE inspection_bookings SET change_id=NULL,target_start=NULL,target_end=NULL,
            target_zone=NULL,retry_at=NULL,change_attempts=0,updated_at=now() WHERE id=$1`, [b.id]);
          return 'busy';
        }
        await tx.unsafe(`WITH stale AS (
          UPDATE sms_outbox SET status='dead_letter', booking_hold=false, updated_at=now(),
            last_error='Superseded by appointment change. Do not resend.'
          WHERE booking_hold AND organisation_id=$1 AND idempotency_key LIKE $2 RETURNING sms_message_id
        ) UPDATE sms_messages SET status='failed' WHERE id IN (SELECT sms_message_id FROM stale)`,
          [b.organisation_id, prefix(b)+'%']);
        await tx.unsafe(`UPDATE inspection_bookings SET starts_at=coalesce(target_start,starts_at),
          ends_at=coalesce(target_end,ends_at), time_zone=coalesce(target_zone,time_zone),
          status=CASE WHEN target_start IS NULL THEN 'cancelled' ELSE 'confirmed' END,
          revision=revision+1, change_id=NULL, target_start=NULL, target_end=NULL, target_zone=NULL,
          change_attempts=0, retry_at=NULL, updated_at=now() WHERE id=$1`, [b.id]);
        if (!target) {
          await tx.unsafe(`UPDATE sms_conversations SET handoff_status='pending',
            requires_human=(status='human_handoff'), updated_at=now()
            WHERE organisation_id=$1 AND id=$2 AND handoff_status='booked'`, [b.organisation_id,b.conversation_id]);
        }
        const [route] = await tx.unsafe(
          `SELECT r.twilio_number,c.customer_number FROM sms_conversations c
           JOIN phone_routes r ON r.id=c.phone_route_id AND r.organisation_id=c.organisation_id
           WHERE c.organisation_id=$1 AND c.id=$2 AND c.status<>'opted_out' AND r.enabled FOR UPDATE OF c,r`,
          [b.organisation_id,b.conversation_id]) as {twilio_number:string;customer_number:string}[];
        if (route) {
          const body = (target ? 'Your roof inspection has been rescheduled to ' +
            new Intl.DateTimeFormat('en-US', {dateStyle:'medium',timeStyle:'short',timeZone:target.timeZone})
              .format(new Date(target.startsAt)) + ' (' + target.timeZone + ').'
            : 'Your roof inspection has been cancelled.') + ' Reply STOP to opt out.';
          await tx.unsafe(`WITH message AS (
            INSERT INTO sms_messages(organisation_id,conversation_id,direction,body,status)
            VALUES ($1,$2,'outbound',$3,'queued') RETURNING id
          ) INSERT INTO sms_outbox(organisation_id,conversation_id,body,sms_message_id,idempotency_key,to_number,from_number)
            SELECT $1,$2,$3,id,$4,$5,$6 FROM message`,
            [b.organisation_id,b.conversation_id,body,prefix(b)+'change:'+changeId,route.customer_number,route.twilio_number]);
        }
        return target ? 'rescheduled' : 'cancelled';
      });
    } catch {
      const [state] = await this.db.query<{review:boolean}>(
        `UPDATE inspection_bookings SET retry_at=CASE WHEN change_attempts>=5 THEN NULL
           ELSE now()+interval '30 seconds' * power(2,change_attempts) END,
           updated_at=now() WHERE change_id=$1 RETURNING retry_at IS NULL AS review`, [changeId]);
      this.logger.warn('Booking change unresolved: ' + changeId);
      return state?.review ? 'review' : 'pending';
    }
  }
}
