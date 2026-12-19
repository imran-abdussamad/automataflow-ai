import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { CalendarProviderService } from './calendar-provider.service';
import { HandoffPersistenceService } from './handoff-persistence.service';

interface RecoveryRow {
  id: string; organisation_id: string; customer_number: string; property_address: string;
  starts_at: Date | string; ends_at: Date | string; time_zone: string;
  from_number: string; failure_reason: string;
}
@Injectable()
export class CalendarRecoveryWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CalendarRecoveryWorker.name);
  private timer: NodeJS.Timeout | undefined;
  private running = false;
  constructor(private readonly db: DatabaseService, private readonly calendar: CalendarProviderService,
    private readonly handoffs: HandoffPersistenceService) {}
  onModuleInit(): void {
    if (!this.db.isConfigured) return;
    this.timer = setInterval(() => { void this.run(); }, 60000);
    this.timer.unref();
  }
  onModuleDestroy(): void { if (this.timer) clearInterval(this.timer); }
  async run(): Promise<void> {
    if (this.running || !this.db.isConfigured) return;
    this.running = true;
    try {
      if (this.calendar.mode !== 'google') return;
      // Persist the attempt before network I/O. The delay also acts as a lease.
      const rows = await this.db.query<RecoveryRow>(
        `WITH candidate AS (
          SELECT b.id FROM inspection_bookings b
          WHERE b.status='pending' AND b.failure_reason ~ '^calendar-recovery:[0-5]$'
          AND b.updated_at < NOW() - INTERVAL '5 minutes'
          ORDER BY b.updated_at LIMIT 1 FOR UPDATE SKIP LOCKED
        ), claimed AS (
          UPDATE inspection_bookings b SET updated_at=NOW(),
            failure_reason=CASE WHEN b.failure_reason='calendar-recovery:5' THEN 'calendar-recovery:review'
              ELSE 'calendar-recovery:' || (split_part(b.failure_reason,':',2)::int+1)::text END
          FROM candidate WHERE b.id=candidate.id RETURNING b.*
        )
        SELECT b.*, r.twilio_number AS from_number FROM claimed b
        JOIN sms_conversations c ON c.id=b.conversation_id AND c.organisation_id=b.organisation_id
        JOIN phone_routes r ON r.id=c.phone_route_id AND r.organisation_id=b.organisation_id`,
      );
      const row = rows[0];
      if (!row) return;
      const start = new Date(row.starts_at).toISOString(), end = new Date(row.ends_at).toISOString();
      const id = await this.calendar.recoverEvent(row.id,start,end);
      if (!id) return;
      const formatted = new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeStyle:'short',timeZone:row.time_zone}).format(new Date(start));
      await this.handoffs.confirmBooking(row.organisation_id,row.id,id,{
        customerNumber:row.customer_number,fromNumber:row.from_number,
        body:'Your roof inspection is booked for '+formatted+' ('+row.time_zone+'). Address: '+row.property_address+'. Reply to this message if you need to make a change.',
      });
      // Existing outbox poller dispatches the atomically queued confirmation.
    } catch {
      this.logger.warn('Calendar recovery deferred; reservation retained');
    } finally { this.running=false; }
  }
}
