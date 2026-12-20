// Which reminders are due (pure: dates and rows in, decisions out), B13.
// The job (services/reminder-job.js) does the database and email work.
import { addDays, daysBetween } from './trip-dates.js';

export const START_REMINDER_DAYS = 3;

// "2027-01-04" → "2027-W01" (ISO 8601 week: weeks start on Monday, week 1
// contains the year's first Thursday). Done by hand in UTC: no date library.
export function isoWeekKey(date) {
  const [y, m, d] = date.split('-').map(Number);
  const day = new Date(Date.UTC(y, m - 1, d));
  const weekday = day.getUTCDay() || 7; // Monday 1 … Sunday 7
  // The Thursday of this week decides the year.
  day.setUTCDate(day.getUTCDate() + 4 - weekday);
  const year = day.getUTCFullYear();
  const firstDay = Date.UTC(year, 0, 1);
  const week = Math.ceil(((day.getTime() - firstDay) / 86_400_000 + 1) / 7);
  return `${year}-W${String(week).padStart(2, '0')}`;
}

export function startReminderKey(trip) {
  return `start:${trip.startDate}`;
}

// The window of start dates to look for: tomorrow … in 3 days. A range, not
// "exactly 3 days": if the server was down on that day, the reminder still
// goes out a day later; once the trip has started it's no longer useful.
export function startWindow(today, days = START_REMINDER_DAYS) {
  return { from: addDays(today, 1), to: addDays(today, days) };
}

export function isStartReminderDue(trip, today, days = START_REMINDER_DAYS) {
  const until = daysBetween(today, trip.startDate);
  return until >= 1 && until <= days && !(trip.remindersSent || []).includes(startReminderKey(trip));
}

// rows: [{ user, trip, title, currency, netMinor }] → Map(user → lines with
// a non-zero balance, biggest amount first).
export function digestLines(rows) {
  const byUser = new Map();
  for (const row of rows) {
    if (!row.netMinor) continue;
    const key = String(row.user);
    if (!byUser.has(key)) byUser.set(key, []);
    byUser.get(key).push(row);
  }
  for (const lines of byUser.values()) {
    lines.sort(function biggest(a, b) { return Math.abs(b.netMinor) - Math.abs(a.netMinor) || (a.title < b.title ? -1 : 1); });
  }
  return byUser;
}
