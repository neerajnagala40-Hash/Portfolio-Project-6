// Currencies and amounts (pure). Money is stored as an integer number of
// minor units (paise, cents), never as a float (B4): 0.1 + 0.2 is
// 0.30000000000000004 in floating point, and a few such errors make
// balances that never quite reach zero.
//
// The digits per currency follow ISO 4217 (JPY has no minor unit).
export const CURRENCIES = Object.freeze({
  INR: 2, USD: 2, EUR: 2, GBP: 2, JPY: 0, THB: 2, SGD: 2, AED: 2, AUD: 2
});

export const CURRENCY_CODES = Object.freeze(Object.keys(CURRENCIES));

// An upper bound well inside Number.MAX_SAFE_INTEGER, so sums of many
// amounts stay exact integers: 10 crore rupees / 1 million dollars.
export const MAX_AMOUNT_MINOR = 10_000_000_000;

export function isCurrency(code) {
  return Object.hasOwn(CURRENCIES, code);
}

export function isAmountMinor(value) {
  return Number.isSafeInteger(value) && value >= 0 && value <= MAX_AMOUNT_MINOR;
}

export function minorDigits(code) {
  return CURRENCIES[code];
}

// 125050, 'INR' → "₹1,250.50" for emails and activity lines. Division is
// for display only; nothing is ever stored or summed as a float.
export function formatMinor(amountMinor, currency, locale = 'en-IN') {
  const digits = minorDigits(currency);
  return new Intl.NumberFormat(locale, { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits })
    .format(amountMinor / 10 ** digits);
}
