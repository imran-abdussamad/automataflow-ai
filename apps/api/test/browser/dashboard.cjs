require('reflect-metadata');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { TwilioMessagingClient } = require('../../dist/phone/twilio-messaging.client');
const { TwilioSignatureService } = require('../../dist/phone/twilio-signature.service');
const { CalendarProviderService } = require('../../dist/phone/calendar-provider.service');
const { assertStagingSimulationConfig } = require('../../dist/phone/staging-simulation');
const { DatabaseService } = require('../../dist/database/database.service');
const { PhoneRouteRegistry } = require('../../dist/phone/phone-route.registry');
const { PhonePersistenceService } = require('../../dist/phone/phone-persistence.service');
const { PhoneService } = require('../../dist/phone/phone.service');
const { SmsConversationPersistenceService } = require('../../dist/phone/sms-conversation.persistence');
const { HandoffPersistenceService } = require('../../dist/phone/handoff-persistence.service');
const { InspectionBookingService } = require('../../dist/phone/inspection-booking.service');
const { SmsBookingCoordinatorService } = require('../../dist/phone/sms-booking-coordinator.service');
const { RoofingSmsConversationService } = require('../../dist/phone/roofing-sms-conversation.service');
const { PhoneOutboxProcessor } = require('../../dist/phone/phone-outbox.processor');

const { chromium } = require('playwright-core');
const { NestFactory } = require('@nestjs/core');
const { AppModule } = require('../../dist/app.module');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

async function main() {
  assert.equal(process.env.NODE_ENV, 'test');
  const dbUrl = new URL(process.env.DATABASE_URL);
  assert.equal(dbUrl.hostname, 'localhost');
  assert.equal(dbUrl.pathname, '/automataflow_test');
  Object.assign(process.env, {
    CUSTOMER_FOLLOWUPS_ENABLED:'false', STAGING_SIMULATION: 'true', PHONE_PROVIDER_MODE: 'mock', CALENDAR_PROVIDER_MODE: 'mock',
    PHONE_WEBHOOK_ALLOW_UNSIGNED: 'false', BOOKING_TIME_ZONE: 'UTC', DASHBOARD_API_TOKEN: randomUUID(),
  });
  assertStagingSimulationConfig();
  const api = await NestFactory.create(AppModule, { logger: ['error'] });
  api.setGlobalPrefix('api/v1');
  await api.listen(0,'127.0.0.1');
  const database = api.get(DatabaseService);
  let browser, web, organisationId;
  try {
      organisationId = (await database.query('INSERT INTO organisations(name,slug) VALUES ($1,$2) RETURNING id',
        ['Browser CI', 'browser-'+randomUUID()]))[0].id;
      const routes = new PhoneRouteRegistry(database);
      const to = '+12025550181', from = '+12025550182';
      await database.query(
        "INSERT INTO phone_routes (organisation_id, twilio_number, mode, business_number) VALUES ($1,$2,'existing_number_forward',$3)",
        [organisationId, to, '+12025550183']);
      const outbox = new PhoneOutboxProcessor(database, new TwilioMessagingClient());
      const messages = new SmsConversationPersistenceService(database);
      const bookings = new InspectionBookingService(new HandoffPersistenceService(database),
        new CalendarProviderService(), routes, messages, outbox);
      const coordinator = new SmsBookingCoordinatorService(messages, bookings, outbox);
      const conversation = new RoofingSmsConversationService(routes, messages, outbox, coordinator);
      const phone = new PhoneService(routes, new PhonePersistenceService(database), outbox);
      await phone.handleIncomingCall({ CallSid: 'CA-' + randomUUID(), From: from, To: to });
      const initial = await database.query('SELECT status, provider_sid FROM sms_outbox WHERE organisation_id=$1', [organisationId]);
      assert.equal(initial.length, 1);
      assert.equal(initial[0].status, 'sent');
      assert.match(initial[0].provider_sid, /^MOCK-/);
      for (const Body of ['I need a roof inspection', 'not urgent', '42 Example Street, Test City', '1']) {
        await conversation.handleInbound({ MessageSid: 'SM-' + randomUUID(), From: from, To: to, Body });
      }
      const [lead]=await database.query('SELECT urgency FROM sms_conversations WHERE organisation_id=$1',[organisationId]);
      assert.equal(lead.urgency,'routine');
      const password = randomUUID();
      const origin = 'http://localhost:3311';
      web = spawn(process.execPath, ['node_modules/next/dist/bin/next','start','-p','3311','-H','localhost'], {
        cwd: path.resolve(__dirname,'../../../web'), stdio:'inherit',
        env: { ...process.env, NODE_ENV:'production', API_BASE_URL:await api.getUrl(),
          DASHBOARD_ORGANISATION_ID:organisationId, DASHBOARD_ACCESS_PASSWORD:password,
          DASHBOARD_SESSION_SECRET:randomUUID() }
      });
      browser = await chromium.launch({ channel:'chrome', headless:true });
      const page = await browser.newPage({ timezoneId:'UTC', viewport:{ width:390,height:844 } });
      page.setDefaultTimeout(12000);
      page.on('pageerror', e => console.error(e.message));
      await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
      for (let i=0;i<40;i++) {
        try { if ((await fetch(origin+'/login')).ok) break; } catch {}
        await delay(300);
      }
      const base = origin+'/api/dashboard';
      assert.equal((await fetch(base+'/bookings/page/0')).status,401);
      {
      const click=name=>page.getByRole('button',{name,exact:true}).click();
      const mobileFits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      const writes=[];
      const track=req=>{if(req.method()==='POST') writes.push(req.url());};
      page.on('request',track);
      await page.goto(origin+'/demo');
      await click('Simulate missed call');
      await click('Wind blew shingles off');
      await click('This week');
      await click('42 Sample Lane, Tampa, FL 33602');
      await page.getByRole('button',{name:/11:30 AM/}).click();
      await page.locator('aside').getByText('Inspection booked').waitFor();
      await mobileFits();
      await click('Try another scenario');
      await click('Simulate missed call');
      await click('My roof is leaking');
      await click('Yes, water is coming in');
      await click('42 Sample Lane, Tampa, FL 33602');
      await page.locator('aside').getByText('Emergency handoff').waitFor();
      await click('Try another scenario');
      await click('Simulate missed call');
      await click('STOP');
      await page.locator('aside').getByText('Opted out').waitFor();
      page.off('request',track);
      assert.deepEqual(writes,[]);
      await page.goto(origin+'/dashboard/setup');
      await page.waitForURL('**/login');
      await page.getByLabel('Dashboard password').fill(password);
      await page.getByRole('button',{name:'Open dashboard'}).click();
      await page.waitForURL('**/dashboard');
      console.log("PASS interactive demo, urgent handoff and opt-out");
      const diagnostics = await (await page.request.get(base+'/diagnostics')).json();
      assert.ok(diagnostics.stagingSimulation && diagnostics.organisationConfigured);
      assert.equal(diagnostics.phoneProvider,'mock');
      assert.equal(diagnostics.calendarProvider,'mock');
      const before=await (await page.request.get(base+'/business')).json();
      await page.getByRole('link',{name:/Setup & launch/}).click();
      await page.getByLabel('Business name').fill('Pilot Roofing');
      await click('Continue');
      await page.getByLabel('Time zone').fill('Bad/Zone');
      await click('Continue');
      await page.getByText(/Use a valid time zone/).waitFor();
      await page.getByLabel('Time zone').fill('UTC');
      await click('Continue');
      assert.ok(await page.getByLabel('Email my Monday summary').isDisabled());
      await click('Continue');
      await page.getByText(/Simulation only/).waitFor();
      await mobileFits();
      await page.getByLabel(/Our team knows/).check();
      assert.ok(await page.getByLabel(/We tested a live/).isDisabled());
      await click('Save settings & checklist');
      await page.getByText('Settings and checklist saved.').waitFor();
      await page.reload();
      await page.getByText(/Pilot Roofing/).waitFor();
      assert.ok(await page.getByLabel(/Our team knows/).isChecked());
      const stale={name:before.name,version:before.version,schedule:before.schedule,weekly:false};
      const save=data=>page.request.post(base+'/business',{headers:{origin},data});
      assert.equal((await save(stale)).status(),409);
      assert.equal((await save({...stale,version:before.version+1,review:{team:true,call:true,calendar:true}})).status(),400);
      await page.goto(origin+'/dashboard');
      }
      console.log('PASS setup, launch checks, simulation and stale saves');
      const business=page.locator('.business-settings');
      await business.locator('summary').click();
      await business.getByLabel('Business name').fill('Example Roofing');
      await business.getByRole('button',{name:'Save business settings'}).click();
      await business.getByText(/Settings saved/).waitFor();
      assert.equal((await (await page.request.get(base+'/business')).json()).name,'Example Roofing');
      assert.equal((await page.request.post(base+'/business/checkout',{headers:{origin},data:{}})).status(),503);
      assert.equal((await fetch((await api.getUrl())+'/api/v1/dashboard/business?organisationId='+randomUUID(),
        {headers:{Authorization:'Bearer '+process.env.DASHBOARD_API_TOKEN}})).status,403);
      await business.locator('summary').click();
      const weekly = page.locator('.weekly-report');
      await weekly.locator('summary').click();
      await weekly.getByRole('columnheader',{name:'Selected'}).waitFor();
      // Hold the new response until we verify that last week's data has left the screen.
      let release;
      const gate = new Promise(resolve=>{release=resolve;});
      await page.route(base+'/reports/weekly/0',async route=>{await gate;await route.continue();},{times:1});
      await weekly.getByRole('button',{name:'This week'}).click();
      try {
        await weekly.getByText('Loading weekly totals…').waitFor();
        assert.equal(await weekly.locator('table').count(),0);
        assert.equal(await weekly.getByText('Download CSV').count(),0);
      } finally { release(); }
      await weekly.getByText(/Week in progress/).waitFor();
      const metric = label=>weekly.getByRole('rowheader',{name:label,exact:true}).locator('..').locator('td').first().innerText();
      assert.equal(await metric('Missed calls'),'1');
      assert.equal(await metric('Recovered leads'),'1');
      assert.equal(await metric('Booking conversion'),'100%');
      assert.equal(await metric('All confirmed bookings'),'1');
      const [download]=await Promise.all([page.waitForEvent('download'),weekly.getByText('Download CSV').click()]);
      const csv=require('node:fs').readFileSync(await download.path(),'utf8');
      assert.equal(csv.split('\r\n').length,3);
      assert.ok(csv.includes('Recovered leads') && !csv.includes(from) && !csv.includes('Example Street'));
      await weekly.locator('summary').click();
      const messaging = page.locator('.customer-messages');
      await messaging.locator('summary').click();
      await messaging.getByText(/scheduling is disabled/).waitFor();
      const [customer] = await database.query('SELECT id FROM sms_conversations WHERE organisation_id=$1',[organisationId]);
      const follow = base+'/handoffs/'+customer.id+'/follow-ups';
      const post = data=>page.request.post(follow,{headers:{origin},data});
      assert.equal((await post({kind:'quote',referenceId:randomUUID()})).status(),400);
      process.env.CUSTOMER_FOLLOWUPS_ENABLED='true';
      const click = name=>messaging.getByRole('button',{name,exact:true}).click();
      await click('Refresh messages');
      const schedule = async code=>{
        await click('Follow up on quote');
        await messaging.getByLabel('Quote reference').fill(code);
        await click('Schedule reminders');
      };
      await schedule('Q-100');
      await messaging.getByText('4 quote follow-ups scheduled.').waitFor();
      const count = async()=> (await database.query(
        "SELECT count(*)::int AS n FROM sms_outbox WHERE organisation_id=$1 AND status='pending' AND split_part(idempotency_key,':',2)='quote'",[organisationId]))[0].n;
      assert.equal(await count(),4);
      assert.equal((await post({kind:'quote',referenceId:randomUUID()})).status(),409);
      await click('Stop follow-ups');
      await click('Confirm stop');
      await messaging.getByText(/4 pending follow-ups stopped/).waitFor();
      assert.equal(await count(),0);
      await schedule('q-100');
      await messaging.getByText(/already used/).waitFor();
      assert.equal(await count(),0);
      await schedule('Q-101');
      await messaging.getByText('4 quote follow-ups scheduled.').waitFor();
      await messages.recordInbound(await routes.findByTwilioNumber(to),{MessageSid:'SM-'+randomUUID(),From:from,To:to,Body:'Thanks'});
      assert.equal(await count(),0);
      await click('Refresh messages');
      await schedule('Q-102');
      await messaging.getByText('4 quote follow-ups scheduled.').waitFor();
      assert.equal((await post({kind:'review',referenceId:randomUUID(),reviewUrl:'https://example.test/review'})).status(),400);
      await click('Request review');
      await messaging.getByLabel('Job reference').fill('JOB-101');
      await messaging.getByLabel('Review link').fill('https://example.test/review');
      await messaging.getByLabel(/job is complete/).check();
      await click('Queue review request');
      await messaging.getByText('Review request queued.').waitFor();
      assert.equal(await count(),0);
      const reviews=await database.query("SELECT id FROM sms_outbox WHERE organisation_id=$1 AND split_part(idempotency_key,':',2)='review'",[organisationId]);
      assert.equal(reviews.length,1);
      await outbox.processById(reviews[0].id);
      await click('SMS activity');
      const review=messaging.locator('article').filter({hasText:'example.test/review'});
      await review.getByText('Simulated').waitFor();
      const sid='SM'+randomUUID().replaceAll('-','');
      try {
        await database.query('UPDATE sms_outbox SET provider_sid=$2 WHERE id=$1',[reviews[0].id,sid]);
        await database.query("INSERT INTO sms_delivery_receipts(provider_sid,status) VALUES ($1,'undelivered')",[sid]);
        await click('Delivery issues');
        await review.getByText('undelivered',{exact:true}).waitFor();
        const history=await (await page.request.get(base+'/handoffs/'+customer.id+'/messages')).json();
        assert.equal(history.items.find(m=>m.body.includes('example.test/review')).status,'undelivered');
        assert.equal(history.items.filter(m=>m.status==='stopped').length,12);
      } finally {
        await database.query('DELETE FROM sms_delivery_receipts WHERE provider_sid=$1',[sid]);
      }
      await messaging.locator('summary').click();
      console.log('PASS customer messaging: feature flag, quote deduplication, manual stop, reply stop, review, delivery issues');
      const panel = page.locator('.inspections');
      await panel.locator('summary').click();
      const button = name => panel.getByRole('button',{ name, exact:true }).click();
      await panel.getByText(/42 Example Street/).waitFor();
      const current = async () => (await database.query('SELECT id,status,revision,starts_at FROM inspection_bookings WHERE organisation_id=$1',[organisationId]))[0];
      const original = await current();
      const url = base+'/bookings/'+original.id+'/cancel';
      assert.equal((await page.request.post(url,{headers:{origin:'https://unrelated.invalid'},data:{revision:0}})).status(),403);
      await button('Reschedule');
      const next = new Date(Date.now()+21*86400000);
      next.setUTCHours(14,30,0,0);
      await panel.getByLabel(/New start time/).fill(next.toISOString().slice(0,16));
      await button('Confirm new time');
      await panel.getByText('Inspection rescheduled.').waitFor();
      assert.equal((await current()).starts_at.toISOString(),next.toISOString());
      assert.equal((await page.request.post(url,{headers:{origin},data:{revision:0}})).status(),409);
      await page.setViewportSize({width:1280,height:800});
      await button('Cancel inspection');
      await button('Go back');
      assert.equal((await current()).status,'confirmed');
      await button('Cancel inspection');
      await button('Confirm cancellation');
      await panel.getByText('Inspection cancelled.').waitFor();
      await panel.getByText('No upcoming inspections.').waitFor();
      assert.equal((await current()).status,'cancelled');
      assert.equal((await current()).revision,2);
      const latest = await (await page.request.get(base+'/reports/weekly/0')).json();
      assert.equal(latest.current.inspections,0);
      assert.equal(latest.current.bookingRate,0);
      console.log('PASS weekly report: conversion, aggregate CSV and cancellation');
      await database.query("UPDATE sms_conversations SET status='opted_out' WHERE id=$1",[customer.id]);
      assert.equal((await post({kind:'review',referenceId:randomUUID(),reviewUrl:'https://example.test/review',jobCompleted:true})).status(),400);
      // Exercise two synthetic leads without sending a real reply.
      {
        const list=base+'/handoffs';
        const leads=['First','Second'].map(customerNumber=>({
          id:randomUUID(),customerNumber,lastMessageAt:new Date().toISOString(),activeLeak:null
        }));
        await page.route(list,route=>route.fulfill({json:{items:leads}}));
        let resume;
        const paused=new Promise(resolve=>{resume=resolve;});
        for(const [i,item] of leads.entries()){
          await page.route(list+'/'+item.id+'/messages',async route=>{
            if(i===0) await paused;
            await route.fulfill({json:{items:[{id:item.id,direction:'inbound',body:item.customerNumber+' inquiry',
              status:'received',createdAt:item.lastMessageAt}]}});
          });
        }
        await page.reload();
        const queue=page.locator('.handoff-list');
        const draft=page.getByLabel('Reply to customer');
        const delayed=page.waitForResponse(list+'/'+leads[0].id+'/messages');
        await queue.getByText('First',{exact:true}).click();
        await draft.fill('First draft');
        await page.getByLabel('Inspection start time').fill('2030-04-01T12:00');
        await queue.getByText('Second',{exact:true}).click();
        await page.getByText('Second inquiry').waitFor();
        resume();
        await (await delayed).finished();
        assert.equal(await draft.inputValue(),'');
        assert.equal(await page.getByLabel('Inspection start time').inputValue(),'');
        const ids=[];
        await page.route(list+'/'+leads[1].id+'/reply',route=>{
          ids.push(route.request().postDataJSON().clientMessageId);
          return route.fulfill(ids.length===1?{status:503,json:{message:'Try again'}}:{json:{queued:false}});
        });
        await draft.fill('Second draft');
        const send=page.getByRole('button',{name:'Send SMS reply'});
        await send.click();
        await page.getByText('Try again',{exact:true}).waitFor();
        assert.equal(await page.getByText('First inquiry').count(),0);
        await send.click();
        await page.getByText('This reply was already submitted.').waitFor();
        assert.ok(ids[0] && ids.length===2 && ids[0]===ids[1]);
      }
      console.log('PASS lead isolation, delayed transcripts and safe SMS retries');
      console.log('PASS browser simulation: missed call, qualification, login, mobile reschedule, stale edit rejection, desktop cancellation');
  } finally {
    await browser?.close();
    web?.kill();
    if (organisationId) await database.query('DELETE FROM organisations WHERE id=$1',[organisationId]);
    await api.close();
  }
}
main().catch(error=>{ console.error(error); process.exit(1); });
