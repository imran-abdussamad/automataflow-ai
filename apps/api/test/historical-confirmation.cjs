const {test}=require('node:test');
const assert=require('node:assert/strict');
const {HandoffPersistenceService}=require('../dist/phone/handoff-persistence.service');
function fixture(overrides={},failure=false,existing=false){
 const row={conversation_id:'c',customer_number:'+12025550101',property_address:'Test',starts_at:'2027-01-01T10:00:00Z',time_zone:'UTC',conversation_status:'human_handoff',twilio_number:'+12025550102',enabled:true,future:true,...overrides};
 let writes=0,committed=0;
 const db={transaction:async fn=>{const result=await fn({unsafe:async sql=>{
 if(sql.includes('FOR UPDATE'))return [row];
 if(sql.startsWith('SELECT id FROM sms_outbox'))return existing?[{id:'existing'}]:[];
 if(sql.includes('INSERT INTO sms_messages')){writes++;return [{id:'message'}]}
 if(sql.includes('INSERT INTO sms_outbox')){if(failure)throw Error('injected failure');writes++;return []}
 throw Error('unexpected query');
 }});committed=writes;return result}};
 return {service:new HandoffPersistenceService(db),committed:()=>committed};
}
test('historical confirmation recovery blocks opt-outs, past bookings and disabled routes',async()=>{
 for(const override of [{conversation_status:'opted_out'},{future:false},{enabled:false}]){
 const f=fixture(override);await assert.rejects(f.service.recoverHistoricalConfirmation('o','b'));assert.equal(f.committed(),0);
 }
});
test('historical recovery is idempotent and queues only after verified operator request',async()=>{
 const a=fixture({},false,true);assert.equal((await a.service.recoverHistoricalConfirmation('o','b')).status,'already_recorded');assert.equal(a.committed(),0);
 const b=fixture();assert.equal((await b.service.recoverHistoricalConfirmation('o','b')).status,'queued');assert.equal(b.committed(),2);
});
test('injected outbox failure prevents transaction commit',async()=>{
 const f=fixture({},true);await assert.rejects(f.service.recoverHistoricalConfirmation('o','b'),/injected failure/);assert.equal(f.committed(),0);
});
