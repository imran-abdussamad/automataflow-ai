const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {DatabaseService}=require('../dist/database/database.service');
const {Operations,metrics}=require('../dist/phone/operations');
const {BillingService}=require('../dist/phone/billing');
const {onboard}=require('../dist/phone/onboard');
const {verifyProviders}=require('../dist/phone/preflight');
const {PhoneOutboxProcessor}=require('../dist/phone/phone-outbox.processor');
const {PhoneRouteRegistry}=require('../dist/phone/phone-route.registry');

test('Provider verification rejects simulation and checks number, hooks and calendar role without customer writes',async t=>{
  const saved={...process.env};
  t.after(()=>{process.env=saved});
  const number='+12025550197',base='https://api.example.test';
  Object.assign(process.env,{STAGING_SIMULATION:'true',TWILIO_ACCOUNT_SID:'AC'+'1'.repeat(32),TWILIO_AUTH_TOKEN:'dummy',
    TWILIO_WEBHOOK_BASE_URL:base,PHONE_WEBHOOK_ALLOW_UNSIGNED:'false',PHONE_PROVIDER_MODE:'twilio'});
  let lookups=0;
  t.mock.method(global,'fetch',async (url,options)=>{
    assert.equal(options.method??'GET','GET');
    assert.ok(url.includes('IncomingPhoneNumbers.json'));
    lookups++;
    return Response.json({incoming_phone_numbers:[{phone_number:number,capabilities:{sms:true,voice:true},
      voice_method:'POST',sms_method:'POST',voice_url:base+'/api/v1/webhooks/twilio/voice',sms_url:base+'/api/v1/webhooks/twilio/sms'}]});
  });
  await assert.rejects(verifyProviders(number));
  assert.equal(lookups,0);
  process.env.STAGING_SIMULATION='false';
  let checked=false;
  await verifyProviders(number,{verifyAccess:async()=>{checked=true}});
  assert.ok(checked);
  await assert.rejects(verifyProviders('+12025550198'),/route mismatch/);
});

test('Isolated onboarding, billing retries, mail leases and expired reminders', {
  skip:process.env.NODE_ENV!=='test'||!process.env.DATABASE_URL
},async t=>{
  const saved={...process.env};
  const db=new DatabaseService();
  await db.onModuleInit();
  const org=randomUUID(), route='+12025550195';
  try {
    const input={id:org,name:'Launch test',slug:'launch-'+org,number:route,destination:'+12025550196',
      mode:'dedicated_number',schedule:{zone:'UTC',start:9,end:17,minutes:45}};
    await assert.rejects(onboard(db,{...input,destination:route}),/loop/);
    await onboard(db,input);
    await assert.rejects(onboard(db,input),/already provisioned/);
    assert.equal((await new PhoneRouteRegistry(db).findByTwilioNumber(route)).schedule.minutes,45);
    Object.assign(process.env,{STAGING_SIMULATION:'true',BILLING_MODE:'test',STRIPE_SECRET_KEY:'sk_test_mock',
      DASHBOARD_ORIGIN:'https://example.test',MAIL_MODE:'resend',RESEND_API_KEY:'mock',MAIL_FROM:'ops@example.test',
      REPORT_TO:'reports@example.test',ALERT_TO:'alerts@example.test',DASHBOARD_ORGANISATION_ID:org});
    const billing=new BillingService(db);
    const worker=new Operations(db,billing);
    const ids=[],emails=[];
    let completed=false;
    t.mock.method(global,'fetch',async(url,opts)=>{
      if(url==='https://api.resend.com/emails'){
        emails.push(opts.headers['Idempotency-Key']);
        if(emails.length===1) throw Error('response lost');
        return Response.json({id:'receipt'});
      }
      assert.ok(url.startsWith('https://api.stripe.com/'));
      if(url.endsWith('/subscriptions/sub_test')) return Response.json({id:'sub_test',customer:'cus_test',livemode:false,status:'active'});
      if(opts.method==='POST'){
        assert.equal(opts.body.get('line_items[0][price_data][unit_amount]'),'29700');
        assert.equal(opts.body.get('line_items[1][price_data][unit_amount]'),'30000');
        ids.push(opts.headers['Idempotency-Key']);
        if(ids.length===1)throw Error('response lost');
      }
      return Response.json({id:'cs_test',client_reference_id:org,livemode:false,status:completed?'complete':'open',
        url:'https://checkout.stripe.com/test',customer:'cus_test',subscription:'sub_test'});
    });
    await assert.rejects(billing.checkout(org),/Stripe unavailable/);
    assert.equal((await billing.checkout(org)).url,'https://checkout.stripe.com/test');
    assert.equal(ids.length,2);
    assert.equal(ids[0],ids[1]);
    completed=true;
    assert.equal(await billing.sync(org),'active');
    await assert.rejects(billing.checkout(org),/portal/);
    await db.query("UPDATE organisations SET settings=settings||'{\"weekly\":true}'::jsonb WHERE id=$1",[org]);
    await db.query(`INSERT INTO business_mail(organisation_id,purpose,period,payload) VALUES ($1,'weekly','test',$2::text::jsonb)`,
      [org,JSON.stringify({from:'ops@example.test',to:['reports@example.test'],subject:'Report',text:'Mock'})]);
    await worker.dispatch(org);
    assert.equal(emails.length,0);
    process.env.STAGING_SIMULATION='false';
    await Promise.all([worker.dispatch(org),worker.dispatch(org)]);
    assert.equal(emails.length,1);
    await db.query('UPDATE business_mail SET next_at=now() WHERE organisation_id=$1',[org]);
    await worker.dispatch(org);
    assert.equal(emails.length,2);
    assert.equal(emails[0],emails[1]);
    assert.equal((await metrics(db,org)).mail,0);
    const monday=new Date('2026-12-14T08:00:01Z');
    await worker.run(new Date('2026-12-14T07:59:59Z'));
    assert.equal(emails.length,2);
    await Promise.all([worker.run(monday),new Operations(db,billing).run(monday)]);
    await worker.run(monday);
    assert.equal(emails.length,3);
    const [summary]=await db.query("SELECT payload,accepted_at FROM business_mail WHERE purpose='weekly' AND period='2026-12-07' AND organisation_id=$1",[org]);
    assert.ok(summary.accepted_at);
    assert.deepEqual(summary.payload,{});
    const [sms]=await db.query(`INSERT INTO sms_outbox(organisation_id,idempotency_key,to_number,from_number,body)
      VALUES ($1,$2,$3,$4,'Expired reminder') RETURNING id`,[org,org+':booking:'+randomUUID()+':reminder:2',input.destination,route]);
    let sends=0;
    await new PhoneOutboxProcessor(db,{sendSms:async()=>{sends++;}}).processById(sms.id);
    assert.equal(sends,0);
    await db.query("UPDATE sms_outbox SET last_error='Reconcile with provider' WHERE id=$1",[sms.id]);
    await worker.run(monday);
    await worker.run(monday);
    assert.equal(emails.length,4);
    assert.equal((await db.query('SELECT status FROM sms_outbox WHERE id=$1',[sms.id]))[0].status,'dead_letter');
  } finally {
    process.env=saved;
    await db.query('DELETE FROM organisations WHERE id=$1',[org]);
    await db.onModuleDestroy();
  }
});
