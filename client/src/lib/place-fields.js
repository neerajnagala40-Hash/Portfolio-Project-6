// Place fields shared by the forms and the itinerary (mirrors the server's
// lib/place-fields.js; the server validates, this only offers the choices).
export const CATEGORIES = Object.freeze([
  ['sight', 'Sight'], ['museum', 'Museum'], ['food', 'Food and drink'], ['nature', 'Park or nature'],
  ['shopping', 'Shopping'], ['nightlife', 'Nightlife'], ['activity', 'Activity'], ['hotel', 'Hotel'],
  ['transport', 'Transport'], ['other', 'Other']
]);

export const CATEGORY_LABELS = Object.freeze(Object.fromEntries(CATEGORIES));

export const PRIORITIES = Object.freeze([[1, 'Must see'], [2, 'Would like to'], [3, 'If there is time']]);
export const PRIORITY_LABELS = Object.freeze(Object.fromEntries(PRIORITIES));

export const REASON_TEXT = Object.freeze({
  closed: 'closed during the day’s hours',
  'no-time': 'no time left',
  'fixed-conflict': 'clashes with another booking',
  'made-room': 'left out to make room for a must-see'
});

export const LIMITS = Object.freeze({ placesPerDay: 25 });
