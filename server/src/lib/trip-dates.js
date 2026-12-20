// Calendar dates for trips, as "YYYY-MM-DD" strings (pure).
//
// Why strings, not Date objects: a trip day is a date in the destination
// ("Tuesday 14 April in Tokyo"), not an instant. A JavaScript Date is an
// instant, and turning it back into a date depends on the time zone of
// whoever reads it: the same Date is the 13th in New York and the 14th in
// Tokyo. Strings compare correctly ("2027-04-14" < "2027-04-15") and never
// shift. Arithmetic is done in UTC, where every day has exactly 24 hours,
// so no time-zone library is needed (none is allowed).
export const MAX_TRIP_DAYS = 30;
const DAY_MS = 86_400_000;
const PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function toUtcMs(date) {
  const match = PATTERN.exec(date);
  if (!match) return NaN;
  const [, y, m, d] = match.map(Number);
  const ms = Date.UTC(y, m - 1, d);
  // Date.UTC accepts 2027-02-31 and rolls it over to March: refuse that.
  const check = new Date(ms);
  return check.getUTCFullYear() === y && check.getUTCMonth() === m - 1 && check.getUTCDate() === d ? ms : NaN;
}

function fromUtcMs(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

export function isValidDate(value) {
  return typeof value === 'string' && !Number.isNaN(toUtcMs(value));
}

export function addDays(date, count) {
  return fromUtcMs(toUtcMs(date) + count * DAY_MS);
}

// Number of days from a to b (b - a), e.g. daysBetween('2027-04-14', '2027-04-17') = 3.
export function daysBetween(a, b) {
  return Math.round((toUtcMs(b) - toUtcMs(a)) / DAY_MS);
}

// Every date from start to end, both included.
export function datesInRange(start, end) {
  const count = daysBetween(start, end) + 1;
  const dates = [];
  for (let i = 0; i < count; i += 1) dates.push(addDays(start, i));
  return dates;
}

// Returns a list of problems (empty when the range is fine).
export function checkTripRange(start, end) {
  if (!isValidDate(start) || !isValidDate(end)) return ['Dates must be real calendar dates (YYYY-MM-DD)'];
  const length = daysBetween(start, end) + 1;
  if (length < 1) return ['The trip must end on or after the day it starts'];
  if (length > MAX_TRIP_DAYS) return [`A trip can be at most ${MAX_TRIP_DAYS} days long`];
  return [];
}

// "Today" as a date string in UTC, for "trip starts in 3 days" and similar.
export function todayUtc(now = Date.now()) {
  return fromUtcMs(now);
}

// What changes when a trip's dates change: which day dates to create and
// which to remove (the caller refuses removals of days that still hold places).
export function planDayChanges(oldDates, start, end) {
  const wanted = new Set(datesInRange(start, end));
  const existing = new Set(oldDates);
  return {
    add: [...wanted].filter(function missing(date) { return !existing.has(date); }),
    remove: [...existing].filter(function outside(date) { return !wanted.has(date); })
  };
}
