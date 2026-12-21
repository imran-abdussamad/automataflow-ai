import { DatabaseService } from '../database/database.service';
import { CalendarProviderService } from './calendar-provider.service';
import { stagingSimulationEnabled } from './staging-simulation';
import { billingMode } from './billing';
import { mailReady } from './operations';

export async function verifyProviders(number:string,calendar=new CalendarProviderService()) {
  const {TWILIO_ACCOUNT_SID:sid,TWILIO_AUTH_TOKEN:token,TWILIO_WEBHOOK_BASE_URL:base}=process.env;
  if(stagingSimulationEnabled() || process.env.PHONE_PROVIDER_MODE!=='twilio' ||
    !sid || !/^AC[0-9a-f]{32}$/i.test(sid) || !token || !base || !base.startsWith('https://') ||
    new URL(base).origin!==base.replace(/\/$/,'') || process.env.PHONE_WEBHOOK_ALLOW_UNSIGNED!=='false') {
    throw new Error('Live provider configuration incomplete');
  }
  const {TWILIO_API_KEY_SID:key,TWILIO_API_KEY_SECRET:secret}=process.env;
  if(Boolean(key)!==Boolean(secret)) throw new Error('Twilio key incomplete');
  const response=await fetch('https://api.twilio.com/2010-04-01/Accounts/'+sid+'/IncomingPhoneNumbers.json?'+
    new URLSearchParams({PhoneNumber:number}),{redirect:'error',signal:AbortSignal.timeout(10000),
    headers:{Authorization:'Basic '+Buffer.from((key||sid)+':'+(secret||token)).toString('base64')}});
  if(!response.ok) throw new Error('Twilio access unavailable');
  const data=await response.json() as {incoming_phone_numbers?:Array<{phone_number:string;voice_url:string;
    sms_url:string;voice_method:string;sms_method:string;capabilities?:{voice:boolean;sms?:boolean;SMS?:boolean}}>};
  const row=data.incoming_phone_numbers?.find(r=>r.phone_number===number);
  const prefix=new URL(base).origin+'/api/v1/webhooks/twilio/';
  if(!row?.capabilities?.voice || !(row.capabilities.sms || row.capabilities.SMS) || row.voice_url!==prefix+'voice' ||
    row.sms_url!==prefix+'sms' || row.voice_method!=='POST' || row.sms_method!=='POST') throw new Error('Twilio route mismatch');
  await calendar.verifyAccess();
}

export async function verifyRelease(db:DatabaseService,remote=true) {
  const env=process.env;
  if(stagingSimulationEnabled() || !env.DASHBOARD_ORGANISATION_ID || (env.DASHBOARD_API_TOKEN?.length||0)<32 ||
     env.DATABASE_SSL!=='true' || !mailReady('alert') || !mailReady('weekly') || billingMode()!=='live' ||
     !env.DASHBOARD_ORIGIN?.startsWith('https://') || env.APPOINTMENT_REMINDERS_ENABLED!=='true' ||
     env.CUSTOMER_FOLLOWUPS_ENABLED!=='true') throw new Error('Release settings incomplete');
  const rows=await db.query<{id:string;twilio_number:string}>(`SELECT o.id,r.twilio_number FROM organisations o
    LEFT JOIN phone_routes r ON r.organisation_id=o.id AND r.enabled`);
  if(rows.length!==1 || !rows[0]?.twilio_number || rows[0].id!==env.DASHBOARD_ORGANISATION_ID ||
    rows[0].twilio_number!==env.TWILIO_PHONE_NUMBER) throw new Error('Isolated business and route required');
  if (env.PHONE_PROVIDER_MODE!=='twilio' || env.CALENDAR_PROVIDER_MODE!=='google' || env.PHONE_WEBHOOK_ALLOW_UNSIGNED!=='false' ||
    !env.TWILIO_ACCOUNT_SID || !env.TWILIO_AUTH_TOKEN || !env.TWILIO_WEBHOOK_BASE_URL?.startsWith('https://') ||
    !env.GOOGLE_CALENDAR_ID || !env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.GOOGLE_REFRESH_TOKEN)
    throw new Error('Live credentials required');
  if(remote) await verifyProviders(rows[0].twilio_number);
}

if(require.main===module) {
  const db=new DatabaseService();
  (async()=>{
    if(process.argv.includes('--providers-only')){
      if(!process.env.TWILIO_PHONE_NUMBER) throw new Error();
      await verifyProviders(process.env.TWILIO_PHONE_NUMBER);
    } else {
      if(process.env.NODE_ENV!=='production' || !process.env.DATABASE_URL) throw new Error();
      await db.onModuleInit();
      await verifyRelease(db);
    }
    console.log('Provider access and routing checks passed. No SMS or calendar writes.');
  })().catch(()=>{console.error('Release checks failed. Verify configuration and provider permissions.');process.exitCode=1;})
    .finally(()=>db.onModuleDestroy());
}