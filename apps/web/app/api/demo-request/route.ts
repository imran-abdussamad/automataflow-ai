import postgres from 'postgres';
import { after } from 'next/server';
import { put } from '@vercel/blob';
import { demoWebhook } from '../../demo-config';

const fail = (message: string, status = 400) => Response.json({ message }, { status });
const clean = (v: unknown, max: number) => typeof v === 'string' ? v.trim().replace(/[\r\n]+/g,' ').slice(0,max) : '';
const success = () => Response.json({ message: 'Request received.' });

export async function POST(request: Request) {
  if (!request.headers.get('content-type')?.includes('application/json')) return fail('Please submit the online form.',415);
  if (Number(request.headers.get('content-length')) > 8192) return fail('Request too large.',413);
  const input = await request.json().catch(()=>null);
  if (!input || typeof input !== 'object' || Array.isArray(input)) return fail('Please check your entries.');
  if (clean(input.website,200)) return success();

  const purpose = clean(input.purpose,40) || 'Early access';
  const name = clean(input.name,100);
  const businessName = clean(input.businessName,120);
  const email = clean(input.email,255).toLowerCase();
  const phone = clean(input.phone,40);
  const monthlyMissedCalls = clean(input.monthlyMissedCalls,10);
  const preferredDate = clean(input.preferredDate,20);
  const note = clean(input.note,500);
  if (!['Early access','Support','Privacy request'].includes(purpose) ||
      !name || input.consent !== true || !(purpose === 'Early access' ? businessName : note)) {
    return fail('Please complete the required fields and consent checkbox.');
  }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('Please enter a valid email address.');
  if (phone && (!/^[+0-9 ().-]+$/.test(phone) || !/^\d{7,15}$/.test(phone.replace(/\D/g,'')))) return fail('Please check the phone number.');
  if (monthlyMissedCalls && (!/^\d{1,6}$/.test(monthlyMissedCalls) || Number(monthlyMissedCalls)>100000)) return fail('Please check the monthly call count.');
  if (preferredDate && (!/^\d{4}-\d{2}-\d{2}$/.test(preferredDate) || !Number.isFinite(Date.parse(preferredDate)) ||
      new Date(preferredDate).toISOString().slice(0,10)!==preferredDate || Date.parse(preferredDate)<Date.now()-2*86400000)) return fail('Please check the preferred date.');

  const record = { id: crypto.randomUUID(), name, businessName, email, phone, purpose, note,
    monthlyMissedCalls: monthlyMissedCalls ? Number(monthlyMissedCalls) : null, preferredDate,
    consent: true, contactMethod: 'email', source: 'automataflow-ai-landing-page', submittedAt: new Date().toISOString() };
  const body = JSON.stringify(record);
  const webhook = demoWebhook();
  let saved = false;
  if (process.env.DEMO_DATABASE_URL) {
    try {
      const sql = postgres(process.env.DEMO_DATABASE_URL, {max:1, connect_timeout:4, idle_timeout:5, prepare:false});
      try {
        await sql`INSERT INTO automataflow_requests (id, submitted_at, purpose, details)
          VALUES (${record.id}, ${record.submittedAt}, ${purpose}, ${body}::jsonb)`;
        saved = true;
      } finally { await sql.end({timeout:1}); }
    } catch { console.error('Request database unavailable', record.id); }
  }
  if (!saved && process.env.BLOB_READ_WRITE_TOKEN) {
    try {
      await put('requests/'+record.submittedAt.slice(0,10)+'/'+record.id+'.json',body,{
        access:'private', contentType:'application/json', abortSignal: AbortSignal.timeout(7000)
      });
      saved = true;
    } catch { console.error('Private request storage failed', record.id); }
  }

  // A failed notification must not make a saved request look lost.
  if (webhook) {
    try {
      const headers: Record<string,string> = { 'Content-Type':'application/json' };
      const secret = process.env.N8N_DEMO_WEBHOOK_SECRET?.trim();
      if (secret) headers.Authorization = 'Bearer '+secret;
      const response = await fetch(webhook, { method:'POST', body, headers, redirect:'error', cache:'no-store', signal:AbortSignal.timeout(4500) });
      if (response.ok) saved = true;
      else console.error('Request workflow rejected', record.id);
    } catch { console.error('Request workflow unavailable', record.id); }
  }
  if (!saved) return fail('We couldn’t save your request. Please try again later.',503);
  const { RESEND_API_KEY, DEMO_NOTIFY_TO, DEMO_NOTIFY_FROM } = process.env;
  if (RESEND_API_KEY && DEMO_NOTIFY_TO && DEMO_NOTIFY_FROM) {
    after(async () => {
      try {
        const response = await fetch('https://api.resend.com/emails', {
          method:'POST', signal:AbortSignal.timeout(7000),
          headers: { 'Content-Type':'application/json', Authorization:'Bearer '+RESEND_API_KEY, 'Idempotency-Key':record.id },
          body:JSON.stringify({ from:DEMO_NOTIFY_FROM, to:[DEMO_NOTIFY_TO],
            subject:'AutomataFlow · '+purpose,
            text:['New '+purpose+' request',name,businessName,email,'Preferred date '+(preferredDate || 'unspecified'),'Request ID '+record.id].join('\n') })
        });
        if (!response.ok) console.error('Notification rejected', record.id);
      } catch { console.error('Notification failed', record.id); }
    });
  }
  return success();
}
