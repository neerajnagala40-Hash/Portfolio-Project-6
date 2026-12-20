// Day scheduler: min-heap by (earliest feasible start, priority, closing
// time), fixed-time places first, must-sees rescued by dropping optional ones.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { scheduleDay } from '../../src/lib/scheduler.js';

function place(id, fields = {}) {
  return { id, durationMinutes: 60, priority: 2, openingHours: null, fixedStartMinute: null, location: null, ...fields };
}

const noTravel = function zero() { return 0; };

function checkValid(result, places, { dayStart, dayEnd }) {
  const byId = new Map(places.map(function entry(p) { return [p.id, p]; }));
  let previousEnd = dayStart;
  for (const item of result.items) {
    const p = byId.get(item.placeId);
    assert.ok(item.start >= previousEnd + item.travelMinutes, 'no overlap, travel included');
    assert.equal(item.end - item.start, p.durationMinutes);
    assert.ok(item.end <= dayEnd, 'inside the day');
    if (p.openingHours) assert.ok(item.start >= p.openingHours.open && item.end <= p.openingHours.close, `${p.id} inside its hours`);
    if (p.fixedStartMinute !== null) assert.equal(item.start, p.fixedStartMinute);
    previousEnd = item.end;
  }
  const seen = new Set([...result.items.map(function id(i) { return i.placeId; }), ...result.unscheduled.map(function id(u) { return u.placeId; })]);
  assert.equal(seen.size, places.length, 'every place is either scheduled or explained');
}

describe('scheduleDay', function suite() {
  const day = { dayStart: 540, dayEnd: 1260 };

  it('respects opening hours: a museum opening at 10:00 starts at 10:00', function hours() {
    const places = [place('museum', { openingHours: { open: 600, close: 1080 } })];
    const result = scheduleDay({ places, ...day, travel: noTravel });
    assert.equal(result.items[0].start, 600);
    checkValid(result, places, day);
  });

  it('keeps a fixed-time booking exactly, and plans around it', function fixed() {
    const places = [place('tour', { fixedStartMinute: 600, durationMinutes: 120 }), place('a'), place('b')];
    const result = scheduleDay({ places, ...day, travel: noTravel });
    checkValid(result, places, day);
    assert.equal(result.items.find(function tour(i) { return i.placeId === 'tour'; }).start, 600);
  });

  it('says why a place did not fit: closed all day, or no time left', function reasons() {
    const places = [
      place('night-only', { openingHours: { open: 1320, close: 1440 } }),
      place('long1', { durationMinutes: 400 }), place('long2', { durationMinutes: 400 })
    ];
    const result = scheduleDay({ places, ...day, travel: noTravel });
    const reasons = Object.fromEntries(result.unscheduled.map(function pair(u) { return [u.placeId, u.reason]; }));
    assert.equal(reasons['night-only'], 'closed');
    assert.equal(Object.values(reasons).filter(function noTime(r) { return r === 'no-time'; }).length, 1);
    checkValid(result, places, day);
  });

  it('makes room for a must-see by dropping an optional place', function rescue() {
    // Only 3 hours; the optional place opens first and would take the slot.
    const short = { dayStart: 540, dayEnd: 720 };
    const places = [
      place('optional', { priority: 3, durationMinutes: 120 }),
      place('must', { priority: 1, durationMinutes: 120, openingHours: { open: 600, close: 720 } })
    ];
    const result = scheduleDay({ places, ...short, travel: noTravel });
    assert.deepEqual(result.items.map(function id(i) { return i.placeId; }), ['must']);
    assert.equal(result.unscheduled[0].reason, 'made-room');
    checkValid(result, places, short);
  });

  it('flags two bookings that overlap', function conflict() {
    const places = [place('a', { fixedStartMinute: 600, durationMinutes: 90 }), place('b', { fixedStartMinute: 630 })];
    const result = scheduleDay({ places, ...day, travel: noTravel });
    assert.equal(result.unscheduled[0].reason, 'fixed-conflict');
  });

  it('adds travel time between places', function travel() {
    const places = [place('a'), place('b')];
    const result = scheduleDay({ places, ...day, travel: function always(a, b) { return a && b ? 20 : 0; } });
    assert.equal(result.items[1].travelMinutes, 20);
    assert.equal(result.items[1].start, result.items[0].end + 20);
  });

  it('never overlaps or breaks hours on many random days (property test)', function random() {
    let s = 42;
    function rand() { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }
    for (let run = 0; run < 200; run += 1) {
      const places = Array.from({ length: 1 + Math.floor(rand() * 12) }, function make(_, i) {
        const open = 480 + Math.floor(rand() * 8) * 60;
        const hasHours = rand() < 0.7;
        const fixed = rand() < 0.15 ? 540 + Math.floor(rand() * 20) * 30 : null;
        return place(`p${i}`, {
          durationMinutes: 30 + Math.floor(rand() * 6) * 30,
          priority: 1 + Math.floor(rand() * 3),
          openingHours: hasHours ? { open, close: Math.min(1440, open + 120 + Math.floor(rand() * 8) * 60) } : null,
          fixedStartMinute: fixed
        });
      });
      const result = scheduleDay({ places, ...day, travel: function fixedTravel(a, b) { return a && b ? 15 : 0; } });
      checkValid(result, places, day);
    }
  });
});
