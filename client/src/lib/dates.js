// Trip dates are "YYYY-MM-DD" strings in the destination (see the server's
// lib/trip-dates.js). They are formatted in UTC so the date shown is the
// date stored, wherever the reader is: in New York, new Date('2027-04-14')
// in local time would show the 13th.
function utc(date) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function formatDay(date, locale = 'en-GB') {
  return new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(utc(date));
}

export function formatRange(start, end, locale = 'en-GB') {
  const format = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  return start === end ? format.format(utc(start)) : format.formatRange(utc(start), utc(end));
}

export function todayUtc(now = Date.now()) {
  return new Date(now).toISOString().slice(0, 10);
}

export function daysUntil(date, now = Date.now()) {
  return Math.round((utc(date) - utc(todayUtc(now))) / 86_400_000);
}

export function tripTiming(trip, now = Date.now()) {
  const untilStart = daysUntil(trip.startDate, now);
  const untilEnd = daysUntil(trip.endDate, now);
  if (untilEnd < 0) return 'Finished';
  if (untilStart <= 0) return 'Happening now';
  if (untilStart === 1) return 'Starts tomorrow';
  return `Starts in ${untilStart} days`;
}

export function minutesLabel(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

// "just now", "5 minutes ago", "yesterday" (Intl, no date library).
export function timeAgo(iso, now = Date.now(), locale = 'en') {
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const abs = Math.abs(seconds);
  if (abs < 45) return 'just now';
  if (abs < 3600) return format.format(Math.round(seconds / 60), 'minute');
  if (abs < 86_400) return format.format(Math.round(seconds / 3600), 'hour');
  if (abs < 30 * 86_400) return format.format(Math.round(seconds / 86_400), 'day');
  return new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
}
