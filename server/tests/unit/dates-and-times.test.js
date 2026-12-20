import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isValidDate, addDays, daysBetween, datesInRange, checkTripRange, planDayChanges, todayUtc, MAX_TRIP_DAYS } from '../../src/lib/trip-dates.js';
import { isClockTime, toMinutes, fromMinutes, parseHours } from '../../src/lib/clock-times.js';

describe('trip dates (strings, no time zones)', function suite() {
  it('accepts real dates only', function valid() {
    assert.ok(isValidDate('2028-02-29'));
    assert.equal(isValidDate('2027-02-29'), false);
    assert.equal(isValidDate('2027-13-01'), false);
    assert.equal(isValidDate('14/04/2027'), false);
    assert.equal(isValidDate(20270414), false);
  });

  it('adds days across month, year and DST boundaries', function arithmetic() {
    assert.equal(addDays('2027-01-31', 1), '2027-02-01');
    assert.equal(addDays('2027-12-31', 1), '2028-01-01');
    // The last Sunday of March is 23 hours long in Europe; UTC arithmetic doesn't care.
    assert.equal(addDays('2027-03-27', 2), '2027-03-29');
    assert.equal(daysBetween('2027-04-14', '2027-04-17'), 3);
    assert.deepEqual(datesInRange('2027-04-30', '2027-05-02'), ['2027-04-30', '2027-05-01', '2027-05-02']);
  });

  it('checks a trip range: order and the 30-day limit', function range() {
    assert.deepEqual(checkTripRange('2027-04-14', '2027-04-14'), []);
    assert.match(checkTripRange('2027-04-15', '2027-04-14')[0], /end on or after/);
    assert.deepEqual(checkTripRange('2027-04-01', addDays('2027-04-01', MAX_TRIP_DAYS - 1)), []);
    assert.match(checkTripRange('2027-04-01', addDays('2027-04-01', MAX_TRIP_DAYS))[0], /at most 30/);
  });

  it('plans which days to add and remove when the dates change', function plan() {
    const old = ['2027-04-14', '2027-04-15', '2027-04-16'];
    assert.deepEqual(planDayChanges(old, '2027-04-15', '2027-04-18'), { add: ['2027-04-17', '2027-04-18'], remove: ['2027-04-14'] });
    assert.deepEqual(planDayChanges(old, '2027-04-14', '2027-04-16'), { add: [], remove: [] });
  });

  it('gives today in UTC', function today() {
    assert.equal(todayUtc(Date.UTC(2027, 3, 14, 23, 59)), '2027-04-14');
  });
});

describe('clock times (minutes since midnight)', function suite() {
  it('converts both ways', function convert() {
    assert.equal(toMinutes('09:30'), 570);
    assert.equal(fromMinutes(570), '09:30');
    assert.equal(fromMinutes(1440), '24:00');
    assert.ok(isClockTime('23:59'));
    assert.equal(isClockTime('24:00'), false);
    assert.equal(isClockTime('9:30'), false);
  });

  it('parses opening hours, including midnight and past-midnight closing', function hours() {
    assert.deepEqual(parseHours('09:00-17:30'), { open: 540, close: 1050 });
    assert.deepEqual(parseHours('17:00-24:00'), { open: 1020, close: 1440 });
    assert.deepEqual(parseHours('19:00-02:00'), { open: 1140, close: 1440 });
    assert.equal(parseHours(''), null);
    assert.equal(parseHours('9-5'), undefined);
  });
});
