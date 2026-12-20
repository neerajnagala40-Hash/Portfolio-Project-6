// Money in the browser (pure). The API always speaks integer minor units
// (paise, cents); people type and read "1,250.50". Parsing is done on the
// text, never with parseFloat × 100, which turns "0.29" into 28.999999…
export const CURRENCY_DIGITS = Object.freeze({ INR: 2, USD: 2, EUR: 2, GBP: 2, JPY: 0, THB: 2, SGD: 2, AED: 2, AUD: 2 });
export const CURRENCY_CODES = Object.freeze(Object.keys(CURRENCY_DIGITS));

function digitsOf(currency) {
  return CURRENCY_DIGITS[currency] ?? 2;
}

// 125050, 'INR' → "₹1,250.50". Division is for display only.
export function formatMoney(minor, currency, locale = 'en-IN') {
  const digits = digitsOf(currency);
  return new Intl.NumberFormat(locale, { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits })
    .format((minor || 0) / 10 ** digits);
}

// "1,250.5" → 125050; "" → null; invalid or too many decimals → NaN.
export function parseMoney(text, currency) {
  const digits = digitsOf(currency);
  const cleaned = String(text ?? '').replace(/[\s,]/g, '');
  if (cleaned === '') return null;
  const match = /^(\d+)(?:\.(\d*))?$/.exec(cleaned);
  if (!match || (match[2] && match[2].length > digits)) return NaN;
  const fraction = (match[2] || '').padEnd(digits, '0');
  const minor = Number(match[1]) * 10 ** digits + (digits ? Number(fraction) : 0);
  return Number.isSafeInteger(minor) ? minor : NaN;
}

// 125050, 'INR' → "1250.50" (for an input's value).
export function toInputValue(minor, currency) {
  if (minor === null || minor === undefined) return '';
  const digits = digitsOf(currency);
  if (digits === 0) return String(minor);
  const whole = Math.floor(minor / 10 ** digits);
  const fraction = String(minor % 10 ** digits).padStart(digits, '0');
  return `${whole}.${fraction}`;
}

export function formatDistance(meters) {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(meters < 10_000 ? 1 : 0)} km`;
}
