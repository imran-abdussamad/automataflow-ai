const { test } = require('node:test');
const assert = require('node:assert/strict');
const { CalendarProviderService, bookingEventId, CalendarOutcomeUnknown } = require('../dist/phone/calendar-provider.service');
test('calendar timeout and conflict reconcile the same deterministic event without a second insert', async () => {
  const saved = {...process.env}; const original = global.fetch;
  try {
    Object.assign(process.env,{CALENDAR_PROVIDER_MODE:'google',STAGING_SIMULATION:'false',GOOGLE_CALENDAR_ID:'test',GOOGLE_CLIENT_ID:'test',GOOGLE_CLIENT_SECRET:'test',GOOGLE_REFRESH_TOKEN:'test'});
    const input = {bookingId:'test-booking',summary:'test',description:'test',startsAt:'2027-01-04T10:00:00Z',endsAt:'2027-01-04T10:30:00Z',timeZone:'UTC'};
    const id = bookingEventId(input.bookingId); let posts=0; let event;
    global.fetch = async (url,opts) => {
      if(url.includes('oauth2')) return new Response(JSON.stringify({access_token:'test',expires_in:3600}));
      if(opts.method==='POST') {
        posts++; const body=JSON.parse(opts.body); assert.equal(body.id,id);
        if(posts===1){event={...body,status:'confirmed'};throw new Error('lost response');}
        return new Response('',{status:409});
      }
      return new Response(JSON.stringify(event));
    };
    const calendar = new CalendarProviderService();
    assert.equal(await calendar.createEvent(input),id);
    assert.equal(await calendar.createEvent(input),id);
    assert.equal(posts,2);
    event={...event,extendedProperties:{private:{automataflowBookingId:'wrong'}}};
    await assert.rejects(calendar.createEvent(input),CalendarOutcomeUnknown);
    global.fetch=async()=>{throw new Error('network unavailable')};
    await assert.rejects(calendar.createEvent(input),CalendarOutcomeUnknown);
  } finally {
    global.fetch=original;
    for(const k of Object.keys(process.env)) if(!(k in saved)) delete process.env[k];
    Object.assign(process.env,saved);
  }
});
