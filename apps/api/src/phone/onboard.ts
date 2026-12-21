import { z } from 'zod';
import { DatabaseService } from '../database/database.service';

const phone = z.string().regex(/^\+[1-9][0-9]{7,14}$/);
export const scheduleSchema = z.object({
  zone:z.string().max(80).refine(value=>{try {new Intl.DateTimeFormat('en',{timeZone:value});return !/^[+-]/.test(value);}catch{return false;}}),
  start:z.number().int().min(0).max(22), end:z.number().int().min(1).max(23),
  minutes:z.number().int().min(15).max(180),
}).strict().refine(s=>(s.end-s.start)*60>=s.minutes);

export async function onboard(db:DatabaseService, input:unknown) {
  const data=z.object({
    id:z.string().uuid(), name:z.string().trim().min(2).max(90), slug:z.string().regex(/^[a-z0-9-]{2,70}$/),
    number:phone, destination:phone, mode:z.enum(['dedicated_number','existing_number_forward']),
    schedule:scheduleSchema,
  }).strict().parse(input);
  if(data.number===data.destination) throw new Error('Forwarding loop');
  return db.transaction(async tx=>{
    await tx.unsafe('LOCK TABLE organisations IN SHARE ROW EXCLUSIVE MODE');
    const [existing]=await tx.unsafe('SELECT id FROM organisations LIMIT 1');
    if(existing) throw new Error('Business already provisioned. Use a separate database.');
    await tx.unsafe('INSERT INTO organisations(id,name,slug,settings) VALUES ($1,$2,$3,$4::text::jsonb)',
      [data.id,data.name,data.slug,JSON.stringify({schedule:data.schedule})]);
    await tx.unsafe(`INSERT INTO phone_routes(organisation_id,twilio_number,mode,forward_to,business_number)
      VALUES ($1,$2,$3,$4,$5)`,[data.id,data.number,data.mode,
        data.mode==='dedicated_number'?data.destination:null,data.mode==='existing_number_forward'?data.destination:null]);
    return data.id;
  });
}

if (require.main===module) {
  const db=new DatabaseService();
  (async()=>{
    const env=process.env;
    if(!env.DATABASE_URL || env.ONBOARD_CONFIRM!==env.DASHBOARD_ORGANISATION_ID || !env.ONBOARD_CONFIRM) throw new Error();
    await db.onModuleInit();
    await onboard(db,{id:env.DASHBOARD_ORGANISATION_ID,name:env.BUSINESS_NAME,slug:env.BUSINESS_SLUG,
      number:env.TWILIO_PHONE_NUMBER,destination:env.BUSINESS_PHONE,mode:env.ROUTE_MODE,
      schedule:{zone:env.BOOKING_TIME_ZONE,start:Number(env.BOOKING_START_HOUR),end:Number(env.BOOKING_END_HOUR),minutes:Number(env.BOOKING_SLOT_MINUTES)}});
    console.log('Business and phone route provisioned.');
  })().catch(()=>{console.error('Onboarding failed. Check configuration, existing records and database access.');process.exitCode=1;})
    .finally(()=>db.onModuleDestroy());
}
