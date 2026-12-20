// Smart day scheduler (B6): fits a day's places into time slots by priority
// and opening hours, with travel time between them.
//
//   1. Fixed bookings (a tour at 10:00) are placed first, exactly at their
//      time, in time order; one that overlaps an earlier booking (travel
//      included) is reported as "fixed-conflict".
//   2. Greedy fill. At each step every remaining place gets its earliest
//      feasible start: max(now + travel from the last place, opening time),
//      and it must finish before it closes, before the day ends and before
//      the next booking (with travel to it). The feasible ones go into a
//      min-heap keyed by (earliest start, priority, closing time); the top
//      is placed, the clock moves on, and the heap is rebuilt (keys depend
//      on where we are and what time it is).
//   3. Rescue. A must-see (priority 1) that didn't fit for lack of time
//      gets another try: optional places (priority 3, then 2) are dropped
//      one at a time, latest first, until it fits. Dropped places are
//      reported as "made-room".
//
// Times are minutes since midnight, local time. Greedy scheduling with time
// windows is NP-hard to do optimally in general, so this is a heuristic: it
// never produces an invalid plan (tested on random days), but it can leave
// a gap that a cleverer order would have used.
import MinHeap from './min-heap.js';

function windowOf(place, dayStart, dayEnd) {
  const hours = place.openingHours;
  return {
    open: Math.max(dayStart, hours ? hours.open : 0),
    close: Math.min(dayEnd, hours ? hours.close : 1440)
  };
}

function fitsAtAll(place, dayStart, dayEnd) {
  const { open, close } = windowOf(place, dayStart, dayEnd);
  return close - open >= place.durationMinutes;
}

function compareCandidates(a, b) {
  return a.start - b.start || a.place.priority - b.place.priority || a.close - b.close || (a.place.id < b.place.id ? -1 : 1);
}

function run(places, { dayStart, dayEnd, travel }) {
  const unscheduled = [];
  const flexible = [];
  const fixed = [];
  for (const place of places) {
    if (!fitsAtAll(place, dayStart, dayEnd)) unscheduled.push({ placeId: place.id, reason: 'closed' });
    else if (place.fixedStartMinute !== null && place.fixedStartMinute !== undefined) fixed.push(place);
    else flexible.push(place);
  }

  // 1. Bookings, in time order.
  fixed.sort(function byStart(a, b) { return a.fixedStartMinute - b.fixedStartMinute; });
  const bookings = [];
  let lastBooking = null;
  for (const place of fixed) {
    const start = place.fixedStartMinute;
    const end = start + place.durationMinutes;
    const { open, close } = windowOf(place, dayStart, dayEnd);
    if (start < open || end > close) {
      unscheduled.push({ placeId: place.id, reason: 'closed' });
      continue;
    }
    const earliest = lastBooking ? lastBooking.end + travel(lastBooking.place, place) : dayStart + travel(null, place);
    if (start < earliest) {
      unscheduled.push({ placeId: place.id, reason: 'fixed-conflict' });
      continue;
    }
    lastBooking = { place, start, end };
    bookings.push(lastBooking);
  }

  // 2. Greedy fill around the bookings.
  const items = [];
  let now = dayStart;
  let previous = null;
  let nextBooking = 0;
  const remaining = new Set(flexible);
  for (;;) {
    const booking = bookings[nextBooking] || null;
    const heap = new MinHeap(compareCandidates);
    for (const place of remaining) {
      const { open, close } = windowOf(place, dayStart, dayEnd);
      const travelMinutes = travel(previous, place);
      const start = Math.max(now + travelMinutes, open);
      const end = start + place.durationMinutes;
      if (end > close) continue;
      if (booking && end + travel(place, booking.place) > booking.start) continue;
      heap.push({ place, start, end, close, travelMinutes });
    }
    if (heap.size > 0) {
      const chosen = heap.pop();
      items.push({ placeId: chosen.place.id, start: chosen.start, end: chosen.end, travelMinutes: chosen.travelMinutes, fixed: false });
      remaining.delete(chosen.place);
      now = chosen.end;
      previous = chosen.place;
    } else if (booking) {
      items.push({ placeId: booking.place.id, start: booking.start, end: booking.end, travelMinutes: travel(previous, booking.place), fixed: true });
      now = booking.end;
      previous = booking.place;
      nextBooking += 1;
    } else {
      break;
    }
  }
  for (const place of remaining) unscheduled.push({ placeId: place.id, reason: 'no-time' });
  return { items, unscheduled };
}

// places: [{ id, durationMinutes, priority, openingHours: { open, close } | null,
//           fixedStartMinute: number | null, … }]
// travel(a, b): minutes from place a (null = start of the day) to place b.
export function scheduleDay({ places, dayStart = 540, dayEnd = 1260, travel }) {
  const options = { dayStart, dayEnd, travel };
  const byId = new Map(places.map(function entry(p) { return [p.id, p]; }));
  let result = run(places, options);
  let dropped = [];

  const missingMustSees = result.unscheduled
    .filter(function mustSee(u) { return u.reason === 'no-time' && byId.get(u.placeId).priority === 1; })
    .map(function id(u) { return u.placeId; });

  for (const mustId of missingMustSees) {
    // Optional places currently in the plan, the least important and latest first.
    const optional = result.items
      .filter(function droppable(item) { return !item.fixed && byId.get(item.placeId).priority > 1; })
      .sort(function leastImportant(a, b) { return byId.get(b.placeId).priority - byId.get(a.placeId).priority || b.start - a.start; })
      .map(function id(item) { return item.placeId; });
    const tryDrop = [];
    for (const candidate of optional) {
      tryDrop.push(candidate);
      const excluded = new Set([...dropped, ...tryDrop]);
      const attempt = run(places.filter(function kept(p) { return !excluded.has(p.id); }), options);
      const placedMust = attempt.items.some(function placed(item) { return item.placeId === mustId; });
      const mustSeesBefore = result.items.filter(function must(i) { return byId.get(i.placeId).priority === 1; }).length;
      const mustSeesAfter = attempt.items.filter(function must(i) { return byId.get(i.placeId).priority === 1; }).length;
      if (placedMust && mustSeesAfter > mustSeesBefore) {
        dropped = [...dropped, ...tryDrop];
        result = attempt;
        break;
      }
    }
  }

  const unscheduled = [...result.unscheduled, ...dropped.map(function made(id) { return { placeId: id, reason: 'made-room' }; })];
  const busy = result.items.reduce(function sum(total, item) { return total + (item.end - item.start); }, 0);
  const travelTotal = result.items.reduce(function sum(total, item) { return total + item.travelMinutes; }, 0);
  return {
    items: result.items,
    unscheduled,
    totals: { visitMinutes: busy, travelMinutes: travelTotal, freeMinutes: dayEnd - dayStart - busy - travelTotal }
  };
}
