import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseMoney, toInputValue, formatMoney, formatDistance } from '../src/lib/money.js';
import { formatDay, formatRange, daysUntil, tripTiming, minutesLabel } from '../src/lib/dates.js';
import { centreSquare } from '../src/lib/image-resize.js';

describe('money in the browser', function suite() {
  it('parses typed amounts into exact minor units (no float rounding)', function parse() {
    assert.equal(parseMoney('0.29', 'INR'), 29);
    assert.equal(parseMoney('1,250.5', 'INR'), 125050);
    assert.equal(parseMoney(' 12 ', 'EUR'), 1200);
    assert.equal(parseMoney('1500', 'JPY'), 1500);
    assert.equal(parseMoney('', 'INR'), null);
  });

  it('refuses junk and too many decimals', function refuse() {
    for (const bad of ['abc', '1.234', '-5', '1e3', '1.2.3']) assert.ok(Number.isNaN(parseMoney(bad, 'INR')), bad);
    assert.ok(Number.isNaN(parseMoney('10.5', 'JPY')));
  });

  it('round-trips through the input value', function roundTrip() {
    for (const minor of [0, 5, 29, 100, 125050]) assert.equal(parseMoney(toInputValue(minor, 'USD'), 'USD'), minor);
    assert.equal(toInputValue(1500, 'JPY'), '1500');
    assert.equal(toInputValue(null, 'USD'), '');
  });

  it('formats money and distances', function format() {
    assert.match(formatMoney(125050, 'INR'), /1,250\.50/);
    assert.match(formatMoney(1500, 'JPY'), /1,500/);
    assert.equal(formatDistance(850), '850 m');
    assert.equal(formatDistance(2340), '2.3 km');
    assert.equal(formatDistance(23_400), '23 km');
  });
});

describe('trip dates', function suite() {
  const now = Date.UTC(2027, 3, 10, 22, 30);

  it('shows the stored date whatever the reader\'s time zone', function utc() {
    assert.equal(formatDay('2027-04-14'), 'Wed 14 Apr');
    assert.match(formatRange('2027-04-14', '2027-04-16'), /14.+16 Apr 2027/);
  });

  it('describes when a trip happens', function timing() {
    assert.equal(daysUntil('2027-04-14', now), 4);
    assert.equal(tripTiming({ startDate: '2027-04-14', endDate: '2027-04-16' }, now), 'Starts in 4 days');
    assert.equal(tripTiming({ startDate: '2027-04-11', endDate: '2027-04-12' }, now), 'Starts tomorrow');
    assert.equal(tripTiming({ startDate: '2027-04-09', endDate: '2027-04-12' }, now), 'Happening now');
    assert.equal(tripTiming({ startDate: '2027-04-01', endDate: '2027-04-03' }, now), 'Finished');
  });

  it('labels durations', function minutes() {
    assert.equal(minutesLabel(45), '45 min');
    assert.equal(minutesLabel(120), '2 h');
    assert.equal(minutesLabel(95), '1 h 35 min');
  });
});

describe('avatar crop', function suite() {
  it('cuts the centred square', function square() {
    assert.deepEqual(centreSquare(400, 300), { sx: 50, sy: 0, side: 300 });
    assert.deepEqual(centreSquare(300, 401), { sx: 0, sy: 50, side: 300 });
    assert.deepEqual(centreSquare(256, 256), { sx: 0, sy: 0, side: 256 });
  });
});
