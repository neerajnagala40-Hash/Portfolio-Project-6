// API place fields → stored fields (pure). The API speaks "HH:MM"; the
// database stores minutes since midnight (lib/clock-times.js). Only fields
// that were sent are returned, so an update changes exactly what was asked.
import { parseHours, toMinutes } from './clock-times.js';

const COPIED = ['name', 'category', 'location', 'durationMinutes', 'costMinor', 'priority', 'notes'];

export function toPlaceFields(data) {
  const fields = {};
  for (const key of COPIED) if (data[key] !== undefined) fields[key] = data[key];
  if (data.openingHours !== undefined) {
    fields.openingHours = data.openingHours === null ? null : parseHours(`${data.openingHours.open}-${data.openingHours.close}`);
  }
  if (data.fixedStart !== undefined) fields.fixedStartMinute = data.fixedStart === null ? null : toMinutes(data.fixedStart);
  return fields;
}

// The fields a new place takes from a catalogue entry; whatever the request
// sends on top overrides them.
export function fromCatalog(entry) {
  return {
    name: entry.name,
    category: entry.category,
    location: entry.location ? { lat: entry.location.lat, lng: entry.location.lng } : null,
    durationMinutes: entry.durationMinutes,
    costMinor: entry.costMinor,
    openingHours: entry.openingHours ? { open: entry.openingHours.open, close: entry.openingHours.close } : null,
    catalogPlace: entry._id
  };
}
