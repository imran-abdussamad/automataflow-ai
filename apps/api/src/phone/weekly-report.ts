import { BadRequestException } from '@nestjs/common';
import type { DatabaseService } from '../database/database.service';

interface Week {
  week_start: string;
  week_end: string;
  missed: number;
  callers: number;
  recovered: number;
  converted: number;
  inspections: number;
  submitted: number;
  delivered: number;
  failed: number;
  simulated: number;
}

function rate(value: number, total: number) {
  return total ? Math.round(value * 1000 / total) / 10 : null;
}

// Build each midnight in local time before converting to an instant. DST weeks can be 167 or 169 hours.
export async function weeklyReport(db: DatabaseService, org: string, offset: string,
  zone = process.env.BOOKING_TIME_ZONE?.trim() || 'UTC', asOf = new Date()) {
  if (!/^(0|[1-9][0-9]?)$/.test(offset) || Number(offset)>52) {
    throw new BadRequestException('Choose a week from 0 to 52');
  }
  const rows = await db.query<Week>(`
    WITH dates AS (
      SELECT date_trunc('week', $3::timestamptz AT TIME ZONE $2::text)::date - 7*($4::int + n) AS monday
      FROM generate_series(0,1) n
    ), weeks AS (
      SELECT monday, monday::timestamp AT TIME ZONE $2::text AS lo,
        least((monday+7)::timestamp AT TIME ZONE $2::text, $3::timestamptz) AS hi
      FROM dates
    )
    SELECT to_char(w.monday,'YYYY-MM-DD') AS week_start, to_char(w.monday+6,'YYYY-MM-DD') AS week_end,
      leads.*, bookings.*, sms.*
    FROM weeks w
    CROSS JOIN LATERAL (
      WITH callers AS (
        SELECT p.caller_number, count(DISTINCT p.id) AS calls, min(o.sent_at) AS contacted
        FROM phone_calls p
        LEFT JOIN sms_outbox o ON o.organisation_id=$1 AND o.phone_call_id=p.id
          AND o.status='sent' AND o.sent_at>=p.started_at AND o.sent_at<w.hi
        WHERE p.organisation_id=$1 AND p.started_at>=w.lo AND p.started_at<w.hi
          AND p.status IN ('missed','no-answer','busy','failed','canceled')
        GROUP BY p.caller_number
      )
      SELECT coalesce(sum(a.calls),0)::int AS missed, count(*)::int AS callers,
        count(reply.first_at)::int AS recovered,
        count(*) FILTER (WHERE EXISTS (
          SELECT 1 FROM inspection_bookings b WHERE b.organisation_id=$1 AND b.conversation_id=c.id
            AND b.status='confirmed' AND b.created_at>=reply.first_at AND b.created_at<w.hi
        ))::int AS converted
      FROM callers a
      LEFT JOIN sms_conversations c ON c.organisation_id=$1 AND c.customer_number=a.caller_number
      LEFT JOIN LATERAL (
        SELECT min(m.created_at) AS first_at FROM sms_messages m
        WHERE m.organisation_id=$1 AND m.conversation_id=c.id AND m.direction='inbound'
          AND m.created_at>=a.contacted AND m.created_at<w.hi
          AND m.body ~ '[^[:space:]]'
          AND m.body !~* '^[[:space:]]*(stop|stopall|unsubscribe|cancel|end|quit|start|unstop|help|info)[[:space:].!]*$'
      ) reply ON true
    ) leads
    CROSS JOIN LATERAL (
      SELECT count(*)::int AS inspections FROM inspection_bookings b
      WHERE b.organisation_id=$1 AND b.status='confirmed' AND b.created_at>=w.lo AND b.created_at<w.hi
    ) bookings
    CROSS JOIN LATERAL (
      SELECT count(*) FILTER (WHERE o.provider_sid NOT LIKE 'MOCK-%')::int AS submitted,
        count(*) FILTER (WHERE o.provider_sid NOT LIKE 'MOCK-%' AND d.status='delivered')::int AS delivered,
        count(*) FILTER (WHERE o.provider_sid NOT LIKE 'MOCK-%' AND d.status IN ('failed','undelivered'))::int AS failed,
        count(*) FILTER (WHERE o.provider_sid LIKE 'MOCK-%')::int AS simulated
      FROM sms_outbox o LEFT JOIN sms_delivery_receipts d ON d.provider_sid=o.provider_sid
      WHERE o.organisation_id=$1 AND o.status='sent' AND o.sent_at>=w.lo AND o.sent_at<w.hi
    ) sms ORDER BY w.monday DESC`, [org,zone,asOf.toISOString(),Number(offset)]);
  const weeks = rows.map(row => ({
    ...row, recoveryRate: rate(row.recovered,row.callers), bookingRate: rate(row.converted,row.recovered),
    deliveryRate: rate(row.delivered,row.submitted), awaiting: row.submitted-row.delivered-row.failed,
  }));
  return { zone, generatedAt: asOf.toISOString(), current: weeks[0], previous: weeks[1] };
}
