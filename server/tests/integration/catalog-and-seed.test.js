import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, clearDatabase } from '../helpers/test-server.js';
import { createClient } from '../helpers/http-client.js';
import { signUp } from '../helpers/api.js';
import { syncCatalog } from '../../src/services/catalog.js';
import { seed, DEMO } from '../../scripts/seed.js';
import { CatalogPlace, Trip, Place, User } from '../../src/models/index.js';

describe('catalogue and seed', function suite() {
  let server;
  before(async function start() { server = await startTestServer(); });
  after(async function stop() { await server.close(); });
  beforeEach(clearDatabase);

  it('syncs the dataset idempotently (a second run adds nothing)', async function sync() {
    const first = await syncCatalog();
    assert.equal(first.added, 200);
    const second = await syncCatalog();
    assert.equal(second.added, 0);
    assert.equal(await CatalogPlace.countDocuments(), 200);
  });

  it('lists cities and filtered places for signed-in users', async function browse() {
    await syncCatalog();
    const person = await signUp(server.baseUrl);
    const cities = await person.client.get('/api/catalog/cities', { token: person.token });
    assert.deepEqual(cities.body.cities.map(function city(c) { return c.city; }), ['Delhi', 'London', 'Paris', 'Rome', 'Tokyo']);
    const museums = await person.client.get('/api/catalog/places?city=Paris&category=museum&limit=5', { token: person.token });
    assert.equal(museums.body.places.length, 5);
    assert.ok(museums.body.places.every(function isMuseum(p) { return p.category === 'museum' && p.currency === 'EUR'; }));
    assert.ok(museums.body.meta.total > 5);
    const one = await person.client.get(`/api/catalog/places/${museums.body.places[0].id}`, { token: person.token });
    assert.equal(one.body.place.name, museums.body.places[0].name);
    assert.equal((await createClient(server.baseUrl).get('/api/catalog/cities')).status, 401);
  });

  it('seeds demo users and trips that log in and load', async function seeding() {
    const counts = await seed({ now: Date.UTC(2027, 0, 1) });
    assert.deepEqual({ users: counts.users, trips: counts.trips }, { users: 3, trips: 2 });
    assert.equal(await User.countDocuments(), 3);
    const paris = await Trip.findOne({ title: 'Paris long weekend' });
    assert.equal(paris.startDate, '2027-01-22');
    assert.equal(paris.members.length, 3);
    assert.ok(await Place.countDocuments({ trip: paris._id }) >= 10);

    const client = createClient(server.baseUrl);
    const login = await client.post('/api/auth/login', { json: { email: DEMO.viewer.email, password: DEMO.viewer.password } });
    assert.equal(login.status, 200);
    const trips = await client.get('/api/trips', { token: login.body.accessToken });
    assert.deepEqual(trips.body.trips.map(function role(t) { return t.myRole; }), ['viewer']);

    // Seeded money obeys the same rules as the API: balances sum to zero.
    assert.deepEqual({ expenses: counts.expenses, settlements: counts.settlements }, { expenses: 5, settlements: 1 });
    const balances = await client.get(`/api/trips/${paris._id}/balances`, { token: login.body.accessToken });
    assert.equal(balances.status, 200);
    assert.equal(balances.body.balances.reduce(function sum(acc, b) { return acc + b.netMinor; }, 0), 0);
    assert.ok(balances.body.suggestions.length >= 1);
  });
});
