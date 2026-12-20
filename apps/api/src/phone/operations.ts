import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { z } from 'zod';
import { DatabaseService } from '../database/database.service';
import { stagingSimulationEnabled } from './staging-simulation';
import { weeklyReport } from './weekly-report';
import { BillingService, billingMode } from './billing';
import { smsActivityState } from './sms-activity';

export type Settings={schedule?:{zone:string;start:number;end:number;minutes:number};weekly?:boolean};
type Payload={from:string;to:string[];subject:string;text:string};

export function mailReady(purpose:'alert'|'weekly') {
  return !stagingSimulationEnabled() && process.env.MAIL_MODE==='resend' && !!process.env.RESEND_API_KEY &&
    z.string().email().safeParse(process.env.MAIL_FROM).success &&
    z.string().email().safeParse(purpose==='weekly'?process.env.REPORT_TO:process.env.ALERT_TO).success;
}

export async function metrics(db:DatabaseService,id:string) {
  const [row]=await db.query<{overdue:number;issues:number;calendar:number;mail:number}>(
    `SELECT count(*) FILTER(WHERE o.status IN ('pending','failed') AND NOT o.booking_hold
        AND o.available_at<now()-interval '1 minute')::int AS overdue,
      count(*) FILTER(WHERE (${smsActivityState}) IN ('review','undelivered','failed')
        OR (o.status='processing' AND o.locked_until<now()))::int AS issues,
      (SELECT count(*)::int FROM inspection_bookings WHERE organisation_id=$1
        AND ((status='pending' AND updated_at<now()-interval '5 minutes') OR
          (change_id IS NOT NULL AND (retry_at IS NULL OR updated_at<now()-interval '10 minutes')))) AS calendar,
      (SELECT count(*)::int FROM business_mail WHERE organisation_id=$1 AND accepted_at IS NULL
        AND payload<>'{}'::jsonb AND (next_at IS NULL OR created_at<now()-interval '15 minutes')) AS mail
      FROM sms_outbox o LEFT JOIN sms_delivery_receipts d ON d.provider_sid=o.provider_sid
      WHERE o.organisation_id=$1 AND o.created_at>now()-interval '7 days'`,[id]);
  if(!row) throw new Error('Missing monitoring result');
  return row;
}

@Injectable()
export class Operations implements OnModuleInit, OnModuleDestroy {
  private readonly log=new Logger(Operations.name);
  private timer?:ReturnType<typeof setInterval>;
  private running=false;
  constructor(private readonly db:DatabaseService,private readonly billing:BillingService) {}

  onModuleInit() {
    if(!this.db.isConfigured || !process.env.DASHBOARD_ORGANISATION_ID) return;
    const tick=()=>void this.run().catch(()=>this.log.error('Operations check failed'));
    this.timer=setInterval(tick,60000);
    this.timer.unref();
    tick();
  }

  onModuleDestroy(){ if(this.timer) clearInterval(this.timer); }

  private async queue(org:string,purpose:'alert'|'weekly',period:string,subject:string,text:string) {
    if(!mailReady(purpose)) return;
    const payload={from:process.env.MAIL_FROM,to:[purpose==='weekly'?process.env.REPORT_TO:process.env.ALERT_TO],subject,text};
    await this.db.query(`INSERT INTO business_mail(organisation_id,purpose,period,payload) VALUES ($1,$2,$3,$4::text::jsonb)
      ON CONFLICT(organisation_id,purpose,period) DO NOTHING`,[org,purpose,period,JSON.stringify(payload)]);
  }

  async run(now=new Date()) {
    const org=process.env.DASHBOARD_ORGANISATION_ID;
    if(!org || this.running) return;
    this.running=true;
    try {
      const [business]=await this.db.query<{settings:Settings;sync:boolean}>(`
        SELECT settings,EXISTS(SELECT 1 FROM business_billing WHERE organisation_id=$1 AND session_id IS NOT NULL
          AND (checked_at IS NULL OR checked_at<now()-interval '15 minutes')) AS sync
        FROM organisations WHERE id=$1`,[org]);
      if(!business) throw new Error('Organisation missing');
      const stats=await metrics(this.db,org);
      let billingError=false;
      if(business.sync && billingMode()!=='disabled') {
        try {await this.billing.sync(org);} catch {billingError=true;this.log.warn('Subscription reconciliation failed');}
      }
      if(Object.values(stats).some(n=>n>0) || billingError) {
        this.log.warn('Operator review required '+JSON.stringify(stats));
        await this.queue(org,'alert',now.toISOString().slice(0,10),'AutomataFlow operations alert',
          'Overdue SMS '+stats.overdue+' · SMS issues '+stats.issues+' · Calendar issues '+stats.calendar+
          ' · Mail issues '+stats.mail+' · Billing check failed '+billingError+'. Review your dashboard.');
      }
      if(business.settings.weekly && mailReady('weekly')) {
        const zone=business.settings.schedule?.zone || process.env.BOOKING_TIME_ZONE || 'UTC';
        const [clock]=await this.db.query<{period:string;due:boolean}>(`
          WITH local_time AS (SELECT $2::timestamptz AT TIME ZONE $1::text AS t)
          SELECT to_char(date_trunc('week',t)-interval '7 days','YYYY-MM-DD') AS period,
            t>=date_trunc('week',t)+interval '8 hours' AS due FROM local_time`,[zone,now.toISOString()]);
        if(clock?.due && !(await this.db.query("SELECT 1 FROM business_mail WHERE organisation_id=$1 AND purpose='weekly' AND period=$2",[org,clock.period])).length) {
          const w=(await weeklyReport(this.db,org,'1',zone,now)).current;
          const pct=(n:number|null)=>n===null?'N/A':n+'%';
          if(w && w.week_start===clock.period) await this.queue(org,'weekly',clock.period,'Weekly roofing report · '+w.week_start,
            [w.week_start+' to '+w.week_end+' ('+zone+')','Missed calls '+w.missed+' · Unique callers '+w.callers,
             'Recovered leads '+w.recovered+' ('+pct(w.recoveryRate)+')','Recovered leads booked '+w.converted+' ('+pct(w.bookingRate)+')',
             'Confirmed inspections '+w.inspections,'SMS delivered '+w.delivered+' of '+w.submitted+' ('+pct(w.deliveryRate)+')',
             'Failed '+w.failed+' · Awaiting receipts '+w.awaiting,'Rates use same-week activity. Later cancellations or receipts can change dashboard totals.'].join('\n'));
        }
      }
      await this.dispatch(org);
      await this.db.query(`UPDATE business_mail SET payload='{}'::jsonb,next_at=NULL WHERE organisation_id=$1
        AND created_at<now()-interval '30 days' AND payload<>'{}'::jsonb`,[org]);
    } finally {this.running=false;}
  }

  async dispatch(org:string) {
    const [item]=await this.db.query<{id:string;purpose:'alert'|'weekly';payload:Payload}>(`
      WITH due AS (SELECT id FROM business_mail WHERE organisation_id=$1 AND next_at<=now()
        AND accepted_at IS NULL AND attempts<7 AND created_at>now()-interval '22 hours'
        AND ((purpose='alert' AND $2::boolean) OR (purpose='weekly' AND $3::boolean
          AND EXISTS(SELECT 1 FROM organisations WHERE id=$1 AND settings->>'weekly'='true')))
        ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED)
      UPDATE business_mail m SET attempts=attempts+1,
        next_at=CASE WHEN attempts>=6 THEN NULL ELSE now()+interval '2 minutes'*power(2,attempts) END
      FROM due WHERE m.id=due.id RETURNING m.id,m.purpose,m.payload`,
      [org,mailReady('alert'),mailReady('weekly')]);
    if(!item) return;
    if(item.payload.to[0] !== (item.purpose==='weekly'?process.env.REPORT_TO:process.env.ALERT_TO) ||
       item.payload.from!==process.env.MAIL_FROM) {
      await this.db.query('UPDATE business_mail SET next_at=NULL WHERE id=$1',[item.id]);
      return;
    }
    try {
      const r=await fetch('https://api.resend.com/emails',{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
        headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':item.id},
        body:JSON.stringify(item.payload)});
      if(!r.ok || !(await r.json() as {id?:string}).id) throw new Error();
      await this.db.query("UPDATE business_mail SET accepted_at=now(),next_at=NULL,payload='{}'::jsonb WHERE id=$1",[item.id]);
    } catch {this.log.warn('Email acceptance unconfirmed. Check delivery queue.');}
  }
}
