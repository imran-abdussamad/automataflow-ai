const {test}=require('node:test');
const assert=require('node:assert/strict');
const {CalendarRecoveryWorker}=require('../dist/phone/calendar-recovery.worker');
test('restart recovery confirms only a verified event and never creates or dispatches directly',async()=>{
 const row={id:'booking',organisation_id:'org',customer_number:'+12025550101',from_number:'+12025550102',property_address:'Test',starts_at:'2027-01-01T10:00:00Z',ends_at:'2027-01-01T10:30:00Z',time_zone:'UTC'};
 let confirmations=0, found=false;
 const db={isConfigured:true,query:async(sql)=>{assert.match(sql,/FOR UPDATE SKIP LOCKED/);return [row]}};
 const calendar={mode:'google',recoverEvent:async()=>found?'event':null};
 const handoffs={confirmBooking:async(org,id,event,confirmation)=>{assert.equal(event,'event');assert.match(confirmation.body,/booked/);confirmations++}};
 await new CalendarRecoveryWorker(db,calendar,handoffs).run();
 assert.equal(confirmations,0);
 found=true;
 await new CalendarRecoveryWorker(db,calendar,handoffs).run();
 assert.equal(confirmations,1);
 calendar.mode='mock';
 await new CalendarRecoveryWorker(db,calendar,handoffs).run();
 assert.equal(confirmations,1);
});
