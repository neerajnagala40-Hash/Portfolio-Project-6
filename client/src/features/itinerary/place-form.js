// The place form's state as a reducer (pure, tested): one object for all
// fields, changed by one "set" action, loaded from a place for editing, and
// turned into the API payload in one place.
import { parseMoney, toInputValue } from '../../lib/money.js';

export function emptyPlaceForm() {
  return { name: '', category: 'sight', durationMinutes: '60', cost: '', priority: '2', open: '', close: '', fixedStart: '', notes: '', lat: '', lng: '', version: null };
}

export function formFromPlace(place, currency) {
  return {
    name: place.name,
    category: place.category,
    durationMinutes: String(place.durationMinutes),
    cost: place.costMinor ? toInputValue(place.costMinor, currency) : '',
    priority: String(place.priority),
    open: place.openingHours ? place.openingHours.open : '',
    close: place.openingHours ? (place.openingHours.close === '24:00' ? '23:59' : place.openingHours.close) : '',
    fixedStart: place.fixedStart || '',
    notes: place.notes || '',
    lat: place.location ? String(place.location.lat) : '',
    lng: place.location ? String(place.location.lng) : '',
    version: place.version
  };
}

export function placeFormReducer(state, action) {
  switch (action.type) {
    case 'set':
      return { ...state, [action.field]: action.value };
    case 'load':
      return action.form;
    case 'reset':
      return emptyPlaceForm();
    default:
      return state;
  }
}

// Returns { payload } or { errors: { field: message } }.
export function placePayload(form, currency) {
  const errors = {};
  const payload = {
    name: form.name.trim(),
    category: form.category,
    durationMinutes: Number(form.durationMinutes),
    priority: Number(form.priority),
    notes: form.notes.trim()
  };
  if (!payload.name) errors.name = 'Enter a name';
  if (!Number.isInteger(payload.durationMinutes) || payload.durationMinutes < 5 || payload.durationMinutes > 720) errors.durationMinutes = 'Enter 5–720 minutes';

  const cost = parseMoney(form.cost, currency);
  if (Number.isNaN(cost)) errors.costMinor = 'Enter an amount like 25 or 25.50';
  else payload.costMinor = cost ?? 0;

  if (form.open || form.close) {
    if (!form.open || !form.close) errors.openingHours = 'Enter both opening and closing time, or neither';
    else payload.openingHours = { open: form.open, close: form.close };
  } else {
    payload.openingHours = null;
  }
  payload.fixedStart = form.fixedStart || null;

  if (form.lat || form.lng) {
    const lat = Number(form.lat);
    const lng = Number(form.lng);
    if (form.lat === '' || form.lng === '' || !(lat >= -90 && lat <= 90) || !(lng >= -180 && lng <= 180)) errors.location = 'Latitude −90 to 90 and longitude −180 to 180, or leave both empty';
    else payload.location = { lat, lng };
  } else {
    payload.location = null;
  }
  if (form.version !== null) payload.version = form.version;
  return Object.keys(errors).length ? { errors } : { payload };
}
