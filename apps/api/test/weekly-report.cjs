const {test} = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {DatabaseService} = require('../dist/database/database.service');
const {weeklyReport} = require('../dist/phone/weekly-report');

test('Weekly reporting rejects malformed or unbounded offsets before querying', async()=>{
  for(const offset of ['-1','53','1.5','01','']) {
    await assert.rejects(weeklyReport({},randomUUID(),offset),/Choose a week/);
  }
});

test('Local weeks isolate organisations, deduplicate callers and exclude commands and simulated delivery', {
  skip:process.env.NODE_ENV!=='test'||!process.env.DATABASE_URL,
},async()=>{
  const db=new DatabaseService();
  await db.onModuleInit();
  const org=randomUUID(), route=randomUUID(), sid='SM'+randomUUID().replaceAll('-','');
  const other=randomUUID();
  const read=(id=org)=>weeklyReport(db,id,'1','America/New_York',new Date('2026-03-10T12:00:00Z'));
  try {
    await db.query("INSERT INTO organisations(id,name,slug) VALUES ($1,'Report CI',$2),($3,'Empty CI',$4)",[org,randomUUID(),other,randomUUID()]);
    await db.query(`INSERT INTO phone_routes(id,organisation_id,twilio_number,mode,forward_to)
      VALUES ($1,$2,'+12025550191','dedicated_number','+12025550192')`,[route,org]);
    async function call(number,at,status='missed') {
      const [row]=await db.query(`INSERT INTO phone_calls(organisation_id,phone_route_id,call_sid,caller_number,dialed_number,route_mode,status,started_at)
        VALUES ($1,$2,$3,$4,'+12025550191','dedicated_number',$5,$6) RETURNING id`,[org,route,randomUUID(),number,status,at]);
      return row.id;
    }
    const first='+12025550193',second='+12025550194';
    await call(first,'2026-03-02T04:59:59Z');
    const a=await call(first,'2026-03-02T05:00:00Z');
    const b=await call(second,'2026-03-02T06:00:00Z','canceled');
    await call(first,'2026-03-08T12:00:00Z','completed');
    await call(first,'2026-03-09T03:59:59Z');
    await call(second,'2026-03-09T04:00:00Z');
    for(const [id,number,provider] of [[a,first,sid],[b,second,'MOCK-'+randomUUID()]]) {
      await db.query(`INSERT INTO sms_outbox(organisation_id,phone_call_id,idempotency_key,to_number,from_number,body,status,sent_at,provider_sid)
        VALUES ($1,$2,$3,$4,'+12025550191','Test','sent','2026-03-02T06:01:00Z',$5)`,[org,id,randomUUID(),number,provider]);
      const [c]=await db.query(`INSERT INTO sms_conversations(organisation_id,phone_route_id,customer_number)
        VALUES ($1,$2,$3) RETURNING id`,[org,route,number]);
      await db.query(`INSERT INTO sms_messages(organisation_id,conversation_id,direction,body,status,created_at)
        VALUES ($1,$2,'inbound','Earlier','received','2026-03-02T06:00:30Z'),
        ($1,$2,'inbound',$3,'received','2026-03-02T06:02:00Z')`,[org,c.id,number===first?'Roof repair':' STOP! ']);
    }
    const empty=await read(other);
    assert.equal(empty.current.missed,0);
    assert.equal(empty.current.recoveryRate,null);
    assert.equal(empty.current.deliveryRate,null);
    const report=await read();
    assert.equal(report.current.week_start,'2026-03-02');
    assert.equal(report.current.week_end,'2026-03-08');
    assert.equal(report.previous.missed,1);
    assert.equal(report.current.missed,3);
    assert.equal(report.current.callers,2);
    assert.equal(report.current.recovered,1);
    assert.equal(report.current.recoveryRate,50);
    assert.equal(report.current.bookingRate,0);
    assert.equal(report.current.submitted,1);
    assert.equal(report.current.awaiting,1);
    assert.equal(report.current.simulated,1);
    await db.query("INSERT INTO sms_delivery_receipts(provider_sid,status) VALUES ($1,'delivered')",[sid]);
    assert.equal((await read()).current.deliveryRate,100);
  } finally {
    await db.query('DELETE FROM sms_delivery_receipts WHERE provider_sid=$1',[sid]);
    await db.query('DELETE FROM organisations WHERE id IN ($1,$2)',[org,other]);
    await db.onModuleDestroy();
  }
});
