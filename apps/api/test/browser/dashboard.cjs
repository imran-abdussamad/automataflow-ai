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
    STAGING_SIMULATION: 'true', PHONE_PROVIDER_MODE: 'mock', CALENDAR_PROVIDER_MODE: 'mock',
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
      for (const Body of ['I need a roof inspection', 'routine', '42 Example Street, Test City', '1']) {
        await conversation.handleInbound({ MessageSid: 'SM-' + randomUUID(), From: from, To: to, Body });
      }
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
      await page.goto(origin+'/login');
      await page.getByLabel('Dashboard password').fill(password);
      await page.getByRole('button',{name:'Open dashboard'}).click();
      await page.waitForURL('**/dashboard');
      const diagnostics = await (await page.request.get(base+'/diagnostics')).json();
      assert.ok(diagnostics.stagingSimulation && diagnostics.organisationConfigured);
      assert.equal(diagnostics.phoneProvider,'mock');
      assert.equal(diagnostics.calendarProvider,'mock');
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
      console.log('PASS browser simulation: missed call, qualification, login, mobile reschedule, stale edit rejection, desktop cancellation');
  } finally {
    await browser?.close();
    web?.kill();
    if (organisationId) await database.query('DELETE FROM organisations WHERE id=$1',[organisationId]);
    await api.close();
  }
}
main().catch(error=>{ console.error(error); process.exit(1); });
