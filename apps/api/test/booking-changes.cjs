const { BookingChangesService } = require('../dist/phone/booking-changes.service');
const { CalendarProviderService, bookingEventId } = require('../dist/phone/calendar-provider.service');
const { AppointmentReminderWorker } = require('../dist/phone/appointment-reminder.worker');
const { PhoneOutboxProcessor } = require('../dist/phone/phone-outbox.processor');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {DatabaseService}=require('../dist/database/database.service');
const {PhoneRouteRegistry}=require('../dist/phone/phone-route.registry');
const {SmsConversationPersistenceService}=require('../dist/phone/sms-conversation.persistence');
const {HandoffPersistenceService}=require('../dist/phone/handoff-persistence.service');

test('PostgreSQL protects both slots, recovers after rollback, replaces reminders and honours STOP', {
 skip:process.env.NODE_ENV!=='test'||!process.env.DATABASE_URL
},async()=>{
 const db=new DatabaseService();await db.onModuleInit();
 let org;const originalFetch=global.fetch;
 global.fetch=async()=>{throw Error('External network forbidden')};
 try{
  org=(await db.query('INSERT INTO organisations(name,slug) VALUES ($1,$2) RETURNING id',['Recovery CI','ci-recovery-'+randomUUID()]))[0].id;
  const to='+12025550181',from='+12025550182';
  await db.query("INSERT INTO phone_routes(organisation_id,twilio_number,mode,forward_to) VALUES ($1,$2,'dedicated_number',$3)",[org,to,'+12025550183']);
  const route=await new PhoneRouteRegistry(db).findByTwilioNumber(to);
  const messages=new SmsConversationPersistenceService(db);
  const inbound=await messages.recordInbound(route,{MessageSid:'SM-'+randomUUID(),From:from,To:to,Body:'Roof repair'});
  const c={...inbound.conversation,status:'human_handoff',damageType:'roof_repair',urgency:'routine',activeLeak:false,propertyAddress:'42 Example Street',lastQuestion:'none',requiresHuman:true};
  await messages.updateConversation(c);
  const h=new HandoffPersistenceService(db);
  const start=new Date(Date.now()+70*60000),end=new Date(start.getTime()+1800000);
  const b=await h.reserveBooking(await h.getBookingContext(org,c.id),start.toISOString(),end.toISOString(),'UTC');
  await h.confirmBooking(org,b.id,'mock-calendar-event-'+b.id,{customerNumber:from,fromNumber:to,body:'Old confirmation'});
  process.env.APPOINTMENT_REMINDERS_ENABLED='true';
  process.env.APPOINTMENT_REMINDER_HOURS='24,2';
  const reminders=new AppointmentReminderWorker(db);
  await reminders.run();
  const rows=()=>db.query('SELECT status,booking_hold,body,idempotency_key FROM sms_outbox WHERE organisation_id=$1',[org]);
  assert.equal((await rows()).length,2);
  const target={startsAt:new Date(Date.now()+110*60000).toISOString(),endsAt:new Date(Date.now()+140*60000).toISOString(),timeZone:'UTC'};
  const calendar={changeEvent:async()=> 'busy'};
  const service=new BookingChangesService(db,calendar);
  await assert.rejects(service.request(randomUUID(),b.id,0,null),/not found/);
  assert.equal((await service.request(org,b.id,0,target)).status,'busy');
  assert.ok((await rows()).every(r=>!r.booking_hold));
  calendar.changeEvent=async()=> 'applied';
  const faultDb={
    query:db.query.bind(db),
    transaction:fn=>db.transaction(tx=>fn({unsafe:async(sql,args)=>{
      if(sql.includes('WITH message AS')) await tx.unsafe('SELECT 1/0');
      return tx.unsafe(sql,args);
    }}))
  };
  const faulty=new BookingChangesService(faultDb,calendar);
  const results=await Promise.allSettled([faulty.request(org,b.id,0,target),faulty.request(org,b.id,0,target)]);
  assert.equal(results.filter(r=>r.value?.status==='pending').length,1);
  assert.equal(results.filter(r=>r.status==='rejected').length,1);
  assert.equal(await h.isInternallyAvailable(b.startsAt,b.endsAt),false);
  assert.equal(await h.isInternallyAvailable(target.startsAt,target.endsAt),false);
  assert.ok((await rows()).every(r=>r.booking_hold));
  await reminders.run();
  let sends=0;
  const outbox=new PhoneOutboxProcessor(db,{sendSms:async()=>{sends++;throw Error('Unexpected send')}});
  for(const row of await db.query('SELECT id FROM sms_outbox WHERE organisation_id=$1',[org])) await outbox.processById(row.id);
  assert.equal(sends,0);
  await db.query('UPDATE inspection_bookings SET retry_at=now() WHERE id=$1',[b.id]);
  await service.recover();
  assert.equal(await h.isInternallyAvailable(b.startsAt,b.endsAt),true);
  await assert.rejects(service.request(org,b.id,0,null),/Refresh/);
  await reminders.run();
  await reminders.run();
  const after=await rows();
  assert.equal(after.filter(r=>r.status==='dead_letter').length,2);
  assert.equal(after.filter(r=>r.status==='pending').length,2);
  assert.equal(after.filter(r=>r.idempotency_key.endsWith(':reminder:2:v1')).length,1);
  await db.query("UPDATE sms_conversations SET status='opted_out' WHERE id=$1",[c.id]);
  calendar.changeEvent=async()=>{throw Error('calendar offline')};
  const cancellation=await service.request(org,b.id,1,null);
  assert.equal(cancellation.status,'pending');
  await db.query('UPDATE inspection_bookings SET retry_at=now(),change_attempts=4 WHERE id=$1',[b.id]);
  await service.recover();
  await assert.rejects(service.retry(org,b.id,randomUUID()),/No matching/);
  calendar.changeEvent=async()=> 'applied';
  assert.equal((await service.retry(org,b.id,cancellation.changeId)).status,'cancelled');
  await assert.rejects(service.retry(org,b.id,cancellation.changeId),/No matching/);
  await reminders.run();
  assert.ok((await rows()).every(r=>r.status==='dead_letter'));
  assert.equal(await h.isInternallyAvailable(target.startsAt,target.endsAt),true);
 }finally{
  global.fetch=originalFetch;
  if(org)await db.query('DELETE FROM organisations WHERE id=$1',[org]);
  await db.onModuleDestroy();
 }
});

test('Google changes use ownership and ETags, avoid conflicts and reconcile a lost PATCH response', async t=>{
  Object.assign(process.env,{CALENDAR_PROVIDER_MODE:'google',STAGING_SIMULATION:'false',GOOGLE_CALENDAR_ID:'test'});
  const provider=new CalendarProviderService();
  provider.getAccessToken=async()=> 'fake';
  const bookingId=randomUUID(),eventId=bookingEventId(bookingId);
  const time=n=>new Date(Date.now()+n*3600000).toISOString();
  const change={bookingId,eventId,changeId:randomUUID(),startsAt:time(2),endsAt:time(3),
    target:{startsAt:time(4),endsAt:time(5),timeZone:'UTC'}};
  let event={id:eventId,status:'confirmed',etag:'"v1"',start:{dateTime:change.startsAt},end:{dateTime:change.endsAt},
    extendedProperties:{private:{automataflowBookingId:'other'}}};
  let busy=true,writes=0;
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    if(url.includes('timeMin=')) return Response.json({items:busy?[{id:'other'}]:[event]});
    if(!opts.method) return Response.json(event);
    assert.equal(opts.headers['If-Match'],event.etag);
    writes++;
    if(opts.method==='PATCH'){
      event={...event,...JSON.parse(opts.body),etag:'"v2"'};
      throw Error('lost response');
    }
    assert.equal(opts.method,'DELETE');
    event={id:eventId,status:'cancelled'};
    return new Response(null,{status:204});
  });
  await assert.rejects(provider.changeEvent(change),/externally/);
  event.extendedProperties.private.automataflowBookingId=bookingId;
  assert.equal(await provider.changeEvent(change),'busy');
  assert.equal(writes,0);
  busy=false;
  await assert.rejects(provider.changeEvent(change),/lost response/);
  assert.equal(await provider.changeEvent(change),'applied');
  assert.equal(writes,1);
  const cancel={...change,...change.target,changeId:randomUUID(),target:null};
  assert.equal(await provider.changeEvent(cancel),'applied');
  assert.equal(await provider.changeEvent(cancel),'applied');
  assert.equal(writes,2);
});
