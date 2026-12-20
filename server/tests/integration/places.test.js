import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, clearDatabase } from '../helpers/test-server.js';
import { crew, createTrip } from '../helpers/api.js';
import { syncCatalog } from '../../src/services/catalog.js';
import { CatalogPlace, Place } from '../../src/models/index.js';
import { LIMITS } from '../../src/lib/place-fields.js';

describe('itinerary places API', function suite() {
  let server;
  before(async function start() { server = await startTestServer(); });
  after(async function stop() { await server.close(); });
  beforeEach(clearDatabase);

  function names(response) {
    return response.body.trip.days.map(function day(d) { return d.places.map(function name(p) { return p.name; }); });
  }

  it('adds typed-in places and catalogue places (with overrides), in order', async function add() {
    await syncCatalog();
    const { editor, trip } = await crew(server.baseUrl);
    const day = trip.days[0];
    const typed = await editor.client.post(`/api/days/${day.id}/places`, { token: editor.token, json: { name: 'Hotel Artemide', category: 'hotel', location: { lat: 41.9006, lng: 12.4950 }, openingHours: null } });
    assert.equal(typed.status, 201);
    assert.equal(typed.body.place.durationMinutes, 60);

    const colosseum = await CatalogPlace.findOne({ city: 'Rome', name: 'Colosseum' }).lean();
    const fromCatalog = await editor.client.post(`/api/days/${day.id}/places`, { token: editor.token, json: { catalogPlaceId: String(colosseum._id), durationMinutes: 180, priority: 1, fixedStart: '10:00' } });
    assert.equal(fromCatalog.status, 201);
    const place = fromCatalog.body.place;
    assert.equal(place.name, 'Colosseum');
    assert.equal(place.durationMinutes, 180);
    assert.deepEqual(place.openingHours, { open: '08:30', close: '19:15' });
    assert.equal(place.fixedStart, '10:00');
    assert.equal(place.catalogPlace, String(colosseum._id));

    // index 0: put first.
    await editor.client.post(`/api/days/${day.id}/places`, { token: editor.token, json: { name: 'Breakfast', index: 0 } });
    const full = await editor.client.get(`/api/trips/${trip.id}`, { token: editor.token });
    assert.deepEqual(names(full)[0], ['Breakfast', 'Hotel Artemide', 'Colosseum']);
  });

  it('validates places: a name or catalogue entry, coordinates, hours, priority', async function invalid() {
    const { editor, viewer, trip } = await crew(server.baseUrl);
    const url = `/api/days/${trip.days[0].id}/places`;
    async function post(json, who = editor) { return who.client.post(url, { token: who.token, json }); }
    assert.equal((await post({})).status, 400);
    assert.equal((await post({ name: 'X', location: { lat: 200, lng: 0 } })).status, 400);
    assert.equal((await post({ name: 'X', location: { lat: 1, lng: 2, evil: true } })).status, 400);
    assert.equal((await post({ name: 'X', openingHours: { open: '9am', close: '5pm' } })).status, 400);
    assert.equal((await post({ name: 'X', priority: 7 })).status, 400);
    assert.equal((await post({ name: 'X', costMinor: 9.99 })).status, 400);
    assert.equal((await post({ catalogPlaceId: '6767a1f2c3d4e5f601234567' })).status, 404);
    assert.equal((await post({ name: 'X' }, viewer)).status, 403);
    assert.equal(await Place.countDocuments(), 0);
  });

  it('edits a place, refusing a stale version with the current copy', async function edit() {
    const { owner, editor, trip } = await crew(server.baseUrl);
    const created = (await editor.client.post(`/api/days/${trip.days[0].id}/places`, { token: editor.token, json: { name: 'Pantheon' } })).body.place;
    const first = await editor.client.patch(`/api/places/${created.id}`, { token: editor.token, json: { notes: 'Free on first Sunday', version: created.version } });
    assert.equal(first.status, 200);
    assert.equal(first.body.place.version, created.version + 1);
    // The owner still has the old version: refused, with the latest place.
    const stale = await owner.client.patch(`/api/places/${created.id}`, { token: owner.token, json: { notes: 'Opens at 9', version: created.version } });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.error.details.current.notes, 'Free on first Sunday');
    // Without a version: last write wins.
    assert.equal((await owner.client.patch(`/api/places/${created.id}`, { token: owner.token, json: { notes: 'Opens at 9' } })).status, 200);
  });

  it('moves places within a day and to another day, never to another trip', async function move() {
    const { owner, trip } = await crew(server.baseUrl);
    const [d1, d2] = trip.days;
    const ids = [];
    for (const name of ['A', 'B', 'C']) ids.push((await owner.client.post(`/api/days/${d1.id}/places`, { token: owner.token, json: { name } })).body.place.id);

    await owner.client.post(`/api/places/${ids[2]}/move`, { token: owner.token, json: { index: 0 } });
    const across = await owner.client.post(`/api/places/${ids[0]}/move`, { token: owner.token, json: { dayId: d2.id, index: 0 } });
    assert.equal(across.status, 200);
    assert.equal(across.body.from, d1.id);
    const full = await owner.client.get(`/api/trips/${trip.id}`, { token: owner.token });
    assert.deepEqual(names(full).slice(0, 2), [['C', 'B'], ['A']]);

    const otherTrip = await createTrip(owner, { title: 'Elsewhere' });
    const sneaky = await owner.client.post(`/api/places/${ids[1]}/move`, { token: owner.token, json: { dayId: otherTrip.days[0].id, index: 0 } });
    assert.equal(sneaky.status, 404);
  });

  it('renumbers a day when the gaps run out, and caps a day at the place limit', async function limits() {
    const { owner, trip } = await crew(server.baseUrl);
    const url = `/api/days/${trip.days[0].id}/places`;
    const a = (await owner.client.post(url, { token: owner.token, json: { name: 'A' } })).body.place;
    const b = (await owner.client.post(url, { token: owner.token, json: { name: 'B' } })).body.place;
    // Squeeze the gap until no number fits between A and B.
    await Place.updateOne({ _id: b.id }, { $set: { position: a.position + 1e-7 } });
    const squeezed = await owner.client.post(url, { token: owner.token, json: { name: 'Between', index: 1 } });
    assert.ok(Array.isArray(squeezed.body.reordered));
    const full = await owner.client.get(`/api/trips/${trip.id}`, { token: owner.token });
    assert.deepEqual(names(full)[0], ['A', 'Between', 'B']);

    await Place.insertMany(Array.from({ length: LIMITS.placesPerDay - 3 }, function make(_, i) {
      return { trip: trip.id, day: trip.days[0].id, name: `P${i}`, position: 10_000 + i, createdBy: owner.user.id };
    }));
    assert.equal((await owner.client.post(url, { token: owner.token, json: { name: 'One too many' } })).status, 409);
  });

  it('removes a place; strangers can\'t touch it', async function remove() {
    const { owner, stranger, trip } = await crew(server.baseUrl);
    const place = (await owner.client.post(`/api/days/${trip.days[0].id}/places`, { token: owner.token, json: { name: 'Trevi' } })).body.place;
    assert.equal((await stranger.client.delete(`/api/places/${place.id}`, { token: stranger.token })).status, 404);
    assert.equal((await owner.client.delete(`/api/places/${place.id}`, { token: owner.token })).status, 204);
    assert.equal(await Place.countDocuments(), 0);
  });
});
