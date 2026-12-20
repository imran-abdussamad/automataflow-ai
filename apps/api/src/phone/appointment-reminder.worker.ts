import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

@Injectable()
export class AppointmentReminderWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private running = false;
  private readonly logger = new Logger(AppointmentReminderWorker.name);
  constructor(private readonly db: DatabaseService) {}
  onModuleInit() {
    if (process.env.APPOINTMENT_REMINDERS_ENABLED !== 'true' || !this.db.isConfigured) return;
    this.timer = setInterval(() => void this.run().catch(() => this.logger.warn('Reminder scan failed')), 60000);
    this.timer.unref();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }
  async run() {
    if (this.running || process.env.APPOINTMENT_REMINDERS_ENABLED !== 'true') return;
    this.running = true;
    try {
      const hours = (process.env.APPOINTMENT_REMINDER_HOURS ?? '24,2').split(',').map(Number);
      if (!hours.length || hours.some(h => !Number.isInteger(h) || h < 1 || h > 168)) throw new Error('Invalid reminder hours');
      for (const h of [...new Set(hours)].sort((a,b) => a-b)) {
        await this.db.transaction(async tx => {
          const rows = await tx.unsafe(
            `SELECT b.id,b.revision,b.organisation_id,b.conversation_id,b.customer_number,b.starts_at,b.time_zone,r.twilio_number
             FROM inspection_bookings b JOIN sms_conversations c ON c.id=b.conversation_id AND c.organisation_id=b.organisation_id
             JOIN phone_routes r ON r.id=c.phone_route_id AND r.organisation_id=b.organisation_id
             WHERE b.status='confirmed' AND b.change_id IS NULL AND c.status<>'opted_out' AND r.enabled
             AND b.starts_at > NOW() AND b.starts_at <= NOW()+($1::int * interval '1 hour')
             AND b.starts_at > NOW()+interval '15 minutes'
             AND NOT EXISTS (SELECT 1 FROM unnest($2::int[]) AS shorter(h) WHERE shorter.h < $1::int AND b.starts_at <= NOW()+shorter.h*interval '1 hour')
             AND NOT EXISTS (SELECT 1 FROM sms_outbox o WHERE o.idempotency_key=b.organisation_id::text||':booking:'||b.id::text||':reminder:'||$1::int::text||CASE WHEN b.revision=0 THEN '' ELSE ':v'||b.revision::text END)
             ORDER BY b.starts_at LIMIT 25 FOR UPDATE OF b,c,r SKIP LOCKED`, [h,hours]
          ) as unknown as Array<{id:string;revision:number;organisation_id:string;conversation_id:string;customer_number:string;starts_at:string;time_zone:string;twilio_number:string}>;
          for (const b of rows) {
            const key=b.organisation_id+':booking:'+b.id+':reminder:'+h+(b.revision ? ':v'+b.revision : '');
            const when=new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeStyle:'short',timeZone:b.time_zone}).format(new Date(b.starts_at));
            const body='Reminder: your roof inspection is scheduled for '+when+' ('+b.time_zone+'). Contact our team if you need to change your appointment. Reply STOP to opt out.';
            const m=await tx.unsafe("INSERT INTO sms_messages(organisation_id,conversation_id,direction,body,status) VALUES ($1,$2,'outbound',$3,'queued') RETURNING id",[b.organisation_id,b.conversation_id,body]) as unknown as Array<{id:string}>;
            if (!m[0]) throw new Error('Reminder message insert failed');
            await tx.unsafe('INSERT INTO sms_outbox(organisation_id,conversation_id,sms_message_id,idempotency_key,to_number,from_number,body) VALUES ($1,$2,$3,$4,$5,$6,$7)',[b.organisation_id,b.conversation_id,m[0].id,key,b.customer_number,b.twilio_number,body]);
          }
        });
      }
    } finally { this.running=false; }
  }
}
