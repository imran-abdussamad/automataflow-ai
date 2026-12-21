const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {DatabaseService}=require('../dist/database/database.service');
const {PhoneRouteRegistry}=require('../dist/phone/phone-route.registry');
const {SmsConversationPersistenceService}=require('../dist/phone/sms-conversation.persistence');
const {HandoffPersistenceService}=require('../dist/phone/handoff-persistence.service');

test('PostgreSQL rolls back confirmation writes and serializes concurrent historical recovery', {
 skip:process.env.NODE_ENV!=='test'||!process.env.DATABASE_URL
},async()=>{
 const db=new DatabaseService();await db.onModuleInit();
 let org;const originalFetch=global.fetch;
 global.fetch=async()=>{throw Error('External network forbidden')};
 try{
  org=(await db.query('INSERT INTO organisations(name,slug) VALUES ($1,$2) RETURNING id',['Recovery CI','ci-recovery-'+randomUUID()]))[0].id;
  const to='+12025550171',from='+12025550172';
  await db.query("INSERT INTO phone_routes(organisation_id,twilio_number,mode,forward_to) VALUES ($1,$2,'dedicated_number',$3)",[org,to,'+12025550173']);
  const route=await new PhoneRouteRegistry(db).findByTwilioNumber(to);
  const messages=new SmsConversationPersistenceService(db);
  const inbound=await messages.recordInbound(route,{MessageSid:'SM-'+randomUUID(),From:from,To:to,Body:'Roof repair'});
  const c={...inbound.conversation,status:'human_handoff',damageType:'roof_repair',urgency:'routine',activeLeak:false,propertyAddress:'42 Example Street',lastQuestion:'none',requiresHuman:true};
  await messages.updateConversation(c);
  const h=new HandoffPersistenceService(db);
  const start=new Date(Date.now()+10*86400000),end=new Date(start.getTime()+1800000);
  const b=await h.reserveBooking(await h.getBookingContext(org,c.id),start.toISOString(),end.toISOString(),'UTC');
  const counts=async()=> (await db.query("SELECT (SELECT count(*)::int FROM sms_messages WHERE organisation_id=$1 AND direction='outbound') AS messages,(SELECT count(*)::int FROM sms_outbox WHERE organisation_id=$1) AS outbox",[org]))[0];
  const before=await counts();
  // Execute real SQL in the real transaction, then inject a PostgreSQL error
  // after the message insert but before the outbox insert.
  const faultDb={transaction:fn=>db.transaction(tx=>fn({unsafe:async(sql,args)=>{
    if(sql.includes('INSERT INTO sms_outbox')) await tx.unsafe('SELECT 1/0');
    return tx.unsafe(sql,args);
  }}))};
  const faulty=new HandoffPersistenceService(faultDb);
  await assert.rejects(faulty.confirmBooking(org,b.id,'mock-calendar-event-test',{customerNumber:from,fromNumber:to,body:'Test confirmation'}),/division by zero/i);
  assert.deepEqual(await counts(),before);
  assert.equal((await db.query('SELECT status FROM inspection_bookings WHERE id=$1',[b.id]))[0].status,'pending');
  assert.equal((await db.query('SELECT requires_human FROM sms_conversations WHERE id=$1',[c.id]))[0].requires_human,true);
  // Simulate a legacy confirmed appointment with no outbox record.
  await h.confirmBooking(org,b.id,'mock-calendar-event-test');
  await assert.rejects(faulty.recoverHistoricalConfirmation(org,b.id),/division by zero/i);
  assert.deepEqual(await counts(),before);
  const results=await Promise.all(Array.from({length:8},()=>h.recoverHistoricalConfirmation(org,b.id)));
  assert.equal(results.filter(x=>x.status==='queued').length,1);
  assert.equal(results.filter(x=>x.status==='already_recorded').length,7);
  assert.deepEqual(await counts(),{messages:before.messages+1,outbox:before.outbox+1});
  const rows=await db.query('SELECT status,provider_sid FROM sms_outbox WHERE organisation_id=$1',[org]);
  assert.equal(rows[0].status,'pending');assert.equal(rows[0].provider_sid,null);
 }finally{
  global.fetch=originalFetch;
  if(org)await db.query('DELETE FROM organisations WHERE id=$1',[org]);
  await db.onModuleDestroy();
 }
});
