const { test } = require('node:test');
const assert = require('node:assert/strict');

const {
  generateInspectionSlotCandidates,
} = require('../dist/phone/sms-booking-coordinator.service');

test('inspection slot generation respects business hours in the configured timezone', () => {
  const slots = generateInspectionSlotCandidates(
    new Date('2027-01-04T08:00:00.000Z'),
    'America/Chicago',
    {
      windowDays: 7,
      startHour: 9,
      endHour: 17,
      slotMinutes: 30,
      minLeadMinutes: 120,
    },
  );

  assert.equal(slots[0].startsAt, '2027-01-04T15:00:00.000Z');
  assert.equal(slots[1].startsAt, '2027-01-04T18:00:00.000Z');
  assert.equal(slots[2].startsAt, '2027-01-04T21:00:00.000Z');
  assert.ok(slots.every((slot) => new Date(slot.endsAt) > new Date(slot.startsAt)));
});

test('inspection slot generation skips past times and weekends', () => {
  const slots = generateInspectionSlotCandidates(
    new Date('2027-01-08T20:00:00.000Z'),
    'America/Chicago',
    {
      windowDays: 7,
      startHour: 9,
      endHour: 17,
      slotMinutes: 30,
      minLeadMinutes: 120,
    },
  );

  assert.equal(slots[0].startsAt, '2027-01-11T15:00:00.000Z');
  assert.ok(slots.every((slot) => {
    const date = new Date(slot.startsAt);
    const weekday = new Intl.DateTimeFormat('en-US', {
      weekday: 'short',
      timeZone: 'America/Chicago',
    }).format(date);
    return weekday !== 'Sat' && weekday !== 'Sun';
  }));
});

test('inspection slot generation handles daylight-saving offsets', () => {
  const slots = generateInspectionSlotCandidates(
    new Date('2027-03-15T08:00:00.000Z'),
    'America/Chicago',
    {
      windowDays: 1,
      startHour: 9,
      endHour: 17,
      slotMinutes: 30,
      minLeadMinutes: 120,
    },
  );

  assert.equal(slots[0].startsAt, '2027-03-15T14:00:00.000Z');
});
