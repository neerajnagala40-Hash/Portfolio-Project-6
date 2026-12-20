import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { catalogEntries } from '../../src/lib/catalog-data.js';
import { toPlaceFields, fromCatalog } from '../../src/lib/place-input.js';
import { readDataset } from '../../src/services/catalog.js';
import { CATEGORIES } from '../../src/lib/place-fields.js';
import { isCurrency, isAmountMinor } from '../../src/lib/money.js';

describe('places dataset (data/places.json)', function suite() {
  const entries = catalogEntries(readDataset());

  it('has about 200 places across 5 cities', function size() {
    assert.equal(entries.length, 200);
    assert.equal(new Set(entries.map(function city(e) { return e.city; })).size, 5);
  });

  it('has valid fields in every row', function valid() {
    for (const e of entries) {
      const label = `${e.city}: ${e.name}`;
      assert.ok(CATEGORIES.includes(e.category), label);
      assert.ok(isCurrency(e.currency), label);
      assert.ok(isAmountMinor(e.costMinor), label);
      assert.ok(e.durationMinutes >= 5 && e.durationMinutes <= 720, label);
      // Hours: null (unknown/always open) or parsed, never "invalid".
      assert.notEqual(e.openingHours, undefined, `${label}: bad hours`);
      if (e.openingHours) assert.ok(e.openingHours.close > e.openingHours.open, label);
    }
  });

  it('keeps every place near its city centre (catches swapped lat/lng)', function nearCentre() {
    const byCity = Map.groupBy(entries, function city(e) { return e.city; });
    for (const [city, places] of byCity) {
      const lat = places.reduce(function sum(t, p) { return t + p.location.lat; }, 0) / places.length;
      const lng = places.reduce(function sum(t, p) { return t + p.location.lng; }, 0) / places.length;
      for (const p of places) {
        assert.ok(Math.abs(p.location.lat - lat) < 0.5 && Math.abs(p.location.lng - lng) < 0.5, `${city}: ${p.name} is far from the centre`);
      }
    }
  });

  it('has no duplicate names within a city', function unique() {
    const keys = entries.map(function key(e) { return `${e.city}|${e.name}`; });
    assert.equal(new Set(keys).size, keys.length);
  });
});

describe('place input', function suite() {
  it('turns API times into minutes and copies only the fields that were sent', function convert() {
    assert.deepEqual(toPlaceFields({ name: 'Louvre', openingHours: { open: '09:00', close: '18:00' }, fixedStart: '10:30' }), {
      name: 'Louvre', openingHours: { open: 540, close: 1080 }, fixedStartMinute: 630
    });
    assert.deepEqual(toPlaceFields({ openingHours: null, fixedStart: null }), { openingHours: null, fixedStartMinute: null });
    assert.deepEqual(toPlaceFields({}), {});
  });

  it('copies a catalogue entry\'s fields for a new place', function catalog() {
    const fields = fromCatalog({ _id: 'x1', name: 'Pantheon', category: 'sight', location: { lat: 41.9, lng: 12.48 }, durationMinutes: 45, costMinor: 500, openingHours: { open: 540, close: 1140 }, city: 'Rome' });
    assert.equal(fields.catalogPlace, 'x1');
    assert.equal(fields.city, undefined);
    assert.deepEqual(fields.openingHours, { open: 540, close: 1140 });
  });
});
