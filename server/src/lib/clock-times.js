// Times of day as minutes since midnight (pure). 9:30 → 570.
//
// The scheduler and opening hours only compare and add times within one
// day, in the destination's local time, so a plain integer is the simplest
// correct representation: no Date objects, no time zones (B6). The API
// accepts and returns "HH:MM" strings for people; storage uses minutes.
const PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isClockTime(value) {
  return typeof value === 'string' && PATTERN.test(value);
}

export function toMinutes(value) {
  const match = PATTERN.exec(value);
  if (!match) return NaN;
  return Number(match[1]) * 60 + Number(match[2]);
}

// 24:00 is allowed as a closing time ("open until midnight").
export function fromMinutes(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

// "09:00-17:30" → { open: 540, close: 1050 }; "" or null → null (no hours known: always open).
// A closing time before the opening time means "past midnight" (a night
// market 18:00-02:00); within one day's schedule that is treated as open
// until midnight, which is what the scheduler needs.
export function parseHours(text) {
  if (!text) return null;
  const match = /^(\d{2}:\d{2})-(\d{2}:\d{2})$/.exec(text);
  if (!match) return undefined;
  const open = toMinutes(match[1]);
  const close = match[2] === '24:00' ? 1440 : toMinutes(match[2]);
  if (Number.isNaN(open) || Number.isNaN(close)) return undefined;
  return { open, close: close <= open ? 1440 : close };
}
