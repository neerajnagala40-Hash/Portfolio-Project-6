import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isoWeekKey, isStartReminderDue, startWindow, digestLines } from '../../src/lib/reminders.js';
import { tripStartingEmail, balancesDigestEmail } from '../../src/lib/email-templates.js';
import { formatMinor } from '../../src/lib/money.js';

describe('reminder decisions', function suite() {
  it('computes ISO week keys, including year boundaries', function weeks() {
    assert.equal(isoWeekKey('2027-01-04'), '2027-W01');
    assert.equal(isoWeekKey('2027-01-03'), '2026-W53', 'Sunday 3 Jan 2027 belongs to the last week of 2026');
    assert.equal(isoWeekKey('2026-12-28'), '2026-W53');
    assert.equal(isoWeekKey('2024-12-30'), '2025-W01', 'Monday 30 Dec 2024 is in week 1 of 2025');
    assert.equal(isoWeekKey('2027-04-14'), '2027-W15');
    // Every day of one week shares a key; the next Monday doesn't.
    for (const day of ['2027-04-12', '2027-04-13', '2027-04-18']) assert.equal(isoWeekKey(day), '2027-W15');
    assert.equal(isoWeekKey('2027-04-19'), '2027-W16');
  });

  it('is due 1–3 days before the start, once', function due() {
    const trip = { startDate: '2027-04-14', remindersSent: [] };
    assert.equal(isStartReminderDue(trip, '2027-04-10'), false, '4 days before');
    assert.equal(isStartReminderDue(trip, '2027-04-11'), true);
    assert.equal(isStartReminderDue(trip, '2027-04-13'), true, 'still sent if the server missed the day');
    assert.equal(isStartReminderDue(trip, '2027-04-14'), false, 'too late once it starts');
    assert.equal(isStartReminderDue({ ...trip, remindersSent: ['start:2027-04-14'] }, '2027-04-12'), false);
    // Moving the trip makes a new reminder due (a new key).
    assert.equal(isStartReminderDue({ startDate: '2027-05-01', remindersSent: ['start:2027-04-14'] }, '2027-04-29'), true);
    assert.deepEqual(startWindow('2027-04-11'), { from: '2027-04-12', to: '2027-04-14' });
  });

  it('groups non-zero balances by person, biggest first', function digest() {
    const lines = digestLines([
      { user: 'u1', trip: 't1', title: 'Rome', netMinor: -500 },
      { user: 'u1', trip: 't2', title: 'Tokyo', netMinor: 2000 },
      { user: 'u1', trip: 't3', title: 'Delhi', netMinor: 0 },
      { user: 'u2', trip: 't1', title: 'Rome', netMinor: 500 }
    ]);
    assert.deepEqual(lines.get('u1').map(function title(l) { return l.title; }), ['Tokyo', 'Rome']);
    assert.equal(lines.get('u2').length, 1);
  });
});

describe('reminder emails', function suite() {
  it('describes the trip and escapes names', function starting() {
    const email = tripStartingEmail({ userName: 'Ann <b>', tripTitle: 'Rome', destination: 'Rome, Italy', startDate: '2027-04-14', daysUntil: 1, placeCount: 1, link: 'https://x.test/trips/1' });
    assert.equal(email.subject, '"Rome" starts tomorrow');
    assert.match(email.text, /1 place is planned/);
    assert.match(email.html, /Ann &lt;b&gt;/);
  });

  it('lists what is owed either way', function digest() {
    const email = balancesDigestEmail({ userName: 'Ann', lines: [{ title: 'Rome', owed: true, amountText: formatMinor(2550, 'EUR'), link: 'l1' }, { title: 'Tokyo', owed: false, amountText: formatMinor(1500, 'JPY'), link: 'l2' }] });
    assert.equal(email.subject, 'Unsettled balances in 2 trips');
    assert.match(email.text, /Rome: you are owed €25\.50/);
    assert.match(email.text, /Tokyo: you owe (JP)?¥1,500/);
  });
});
