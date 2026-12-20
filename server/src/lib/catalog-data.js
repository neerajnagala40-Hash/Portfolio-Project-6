// Turns the compact rows of data/places.json into catalogue documents
// (pure: the JSON is passed in, so the test checks the real dataset).
import { parseHours } from './clock-times.js';

export function catalogEntries(dataset) {
  const entries = [];
  for (const group of dataset.cities) {
    for (const [name, category, lat, lng, durationMinutes, hours, costMinor] of group.places) {
      entries.push({
        name, category, city: group.city, country: group.country, currency: group.currency,
        location: { lat, lng },
        durationMinutes,
        openingHours: parseHours(hours),
        costMinor
      });
    }
  }
  return entries;
}
