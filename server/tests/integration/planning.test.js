import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, clearDatabase } from '../helpers/test-server.js';
import { crew, signUp } from '../helpers/api.js';
import { syncCatalog } from '../../src/services/catalog.js';
import { resetSearchIndex } from '../../src/services/search-index.js';

// Four Paris places in a deliberately bad order: east, west, east, west.
const ZIGZAG = [
  { name: 'Hotel (start)', location: { lat: 48.8566, lng: 2.3522 } },
  { name: 'Eiffel Tower', location: { lat: 48.8584, lng: 2.2945 } },
  { name: 'Place des Vosges', location: { lat: 48.8556, lng: 2.3655 } },
  { name: 'Arc de Triomphe', location: { lat: 48.8738, lng: 2.295 } }
];

describe('planning API (route, schedule, search)', function suite() {
  let server;
  before(async function start() { server = await startTestServer(); });
  after(async function stop() { await server.close(); });
  beforeEach(async function fresh() {
    await clearDatabase();
    resetSearchIndex();
  });

  async function dayWith(person, day, places) {
    for (const place of places) {
      const response = await person.client.post(`/api/days/${day.id}/places`, { token: person.token, json: place });
      assert.equal(response.status, 201);
    }
  }

  it('previews a shorter route for anyone, and lets only editors apply it', async function route() {
    const { owner, editor, viewer, trip } = await crew(server.baseUrl);
    const day = trip.days[0];
    await dayWith(owner, day, [...ZIGZAG, { name: 'Somewhere unknown' }]);

    const preview = await viewer.client.get(`/api/days/${day.id}/route`, { token: viewer.token });
    assert.equal(preview.status, 200);
    const { route } = preview.body;
    assert.ok(route.changed);
    assert.ok(route.savedMeters > 1000, `saved only ${route.savedMeters} m`);
    assert.equal(route.unplaced.length, 1);
    assert.equal(route.legsMeters.length, 3);

    assert.equal((await viewer.client.post(`/api/days/${day.id}/route`, { token: viewer.token, json: {} })).status, 403);
    const applied = await editor.client.post(`/api/days/${day.id}/route`, { token: editor.token, json: {} });
    assert.equal(applied.status, 200);
    const full = await editor.client.get(`/api/trips/${trip.id}`, { token: editor.token });
    const names = full.body.trip.days[0].places.map(function name(p) { return p.name; });
    assert.equal(names[0], 'Hotel (start)');
    assert.equal(names.at(-1), 'Somewhere unknown');
    // Applying again changes nothing: it is already the best order found.
    const again = await editor.client.post(`/api/days/${day.id}/route`, { token: editor.token, json: {} });
    assert.equal(again.body.route.changed, false);
    assert.equal(again.body.positions, null);
  });

  it('keeps a chosen end place last, and refuses ends from another day', async function ends() {
    const { owner, trip } = await crew(server.baseUrl);
    await dayWith(owner, trip.days[0], ZIGZAG);
    const full = await owner.client.get(`/api/trips/${trip.id}`, { token: owner.token });
    const places = full.body.trip.days[0].places;
    const eiffel = places.find(function eiffelTower(p) { return p.name === 'Eiffel Tower'; });
    const preview = await owner.client.get(`/api/days/${trip.days[0].id}/route?endPlaceId=${eiffel.id}`, { token: owner.token });
    assert.equal(preview.body.route.order.at(-1), eiffel.id);
    const otherDay = await owner.client.get(`/api/days/${trip.days[1].id}/route?endPlaceId=${eiffel.id}`, { token: owner.token });
    assert.equal(otherDay.status, 404);
  });

  it('schedules a day with hours, a booking and travel, explaining what did not fit', async function schedule() {
    const { owner, viewer, trip } = await crew(server.baseUrl);
    const day = trip.days[0];
    await dayWith(owner, day, [
      { name: 'Louvre', location: { lat: 48.8606, lng: 2.3376 }, durationMinutes: 180, priority: 1, openingHours: { open: '09:00', close: '18:00' } },
      { name: 'Booked tour', location: { lat: 48.853, lng: 2.3499 }, durationMinutes: 90, fixedStart: '14:00' },
      { name: 'Night club', openingHours: { open: '23:00', close: '04:00' } },
      { name: 'Café', location: { lat: 48.8541, lng: 2.3326 }, durationMinutes: 45, priority: 3 }
    ]);
    const response = await viewer.client.get(`/api/days/${day.id}/schedule`, { token: viewer.token });
    assert.equal(response.status, 200);
    const { schedule } = response.body;
    const tour = schedule.items.find(function booked(i) { return i.name === 'Booked tour'; });
    assert.equal(tour.start, '14:00');
    assert.equal(tour.fixed, true);
    assert.deepEqual(schedule.unscheduled.map(function u(x) { return [x.name, x.reason]; }), [['Night club', 'closed']]);
    assert.ok(schedule.items.some(function travelled(i) { return i.travelMinutes > 0; }));
    assert.equal(schedule.dayStart, '09:00');
  });

  it('searches the catalogue (accents, prefixes, city filter) and validates the query', async function search() {
    await syncCatalog();
    const person = await signUp(server.baseUrl);
    const sacre = await person.client.get('/api/catalog/search?q=sacre', { token: person.token });
    assert.equal(sacre.body.places[0].name, 'Sacré-Cœur Basilica');
    assert.equal(sacre.body.meta.searchedPlaces, 200);
    const rome = await person.client.get('/api/catalog/search?q=museum&city=rome&limit=50', { token: person.token });
    assert.ok(rome.body.places.length >= 5 && rome.body.places.every(function inRome(p) { return p.city === 'Rome'; }));
    assert.equal((await person.client.get('/api/catalog/search', { token: person.token })).status, 400);
    assert.equal((await person.client.get(`/api/catalog/search?q=${'x'.repeat(101)}`, { token: person.token })).status, 400);
  });
});
