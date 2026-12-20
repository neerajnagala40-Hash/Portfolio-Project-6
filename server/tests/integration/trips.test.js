import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, clearDatabase } from '../helpers/test-server.js';
import { signUp, createTrip, tripData, crew } from '../helpers/api.js';
import { Day, Place, Trip } from '../../src/models/index.js';

describe('trips API', function suite() {
  let server;
  before(async function start() { server = await startTestServer(); });
  after(async function stop() { await server.close(); });
  beforeEach(clearDatabase);

  it('creates a trip with one day per date, the creator as owner', async function create() {
    const owner = await signUp(server.baseUrl);
    const trip = await createTrip(owner);
    assert.equal(trip.myRole, 'owner');
    assert.ok(trip.permissions.includes('trip.delete'));
    assert.deepEqual(trip.days.map(function date(d) { return d.date; }), ['2027-04-14', '2027-04-15', '2027-04-16']);
    assert.equal(trip.days[0].startTime, '09:00');
    assert.equal(trip.members[0].user.id, owner.user.id);
    const list = await owner.client.get('/api/trips', { token: owner.token });
    assert.equal(list.body.trips.length, 1);
    assert.equal(list.body.trips[0].myRole, 'owner');
  });

  it('validates trips: dates, length, currency, money as integers', async function invalid() {
    const owner = await signUp(server.baseUrl);
    async function post(overrides) { return owner.client.post('/api/trips', { token: owner.token, json: tripData(overrides) }); }
    assert.equal((await post({ endDate: '2027-04-13' })).status, 400);
    assert.equal((await post({ endDate: '2027-06-30' })).status, 400);
    assert.equal((await post({ startDate: '2027-02-30' })).status, 400);
    assert.equal((await post({ currency: 'XYZ' })).status, 400);
    assert.equal((await post({ budgetMinor: 12.5 })).status, 400);
    assert.equal((await post({ budgetMinor: -1 })).status, 400);
    assert.equal(await Trip.countDocuments(), 0);
    assert.equal(await Day.countDocuments(), 0);
  });

  it('hides trips from strangers (404) and refuses wrong roles (403)', async function roles() {
    const { owner, editor, viewer, stranger, trip } = await crew(server.baseUrl);
    const url = `/api/trips/${trip.id}`;
    assert.equal((await stranger.client.get(url, { token: stranger.token })).status, 404);
    assert.equal((await stranger.client.get('/api/trips', { token: stranger.token })).body.trips.length, 0);

    const seen = await viewer.client.get(url, { token: viewer.token });
    assert.equal(seen.status, 200);
    assert.deepEqual(seen.body.trip.permissions, ['trip.view', 'expenses.view']);
    assert.equal((await viewer.client.patch(url, { token: viewer.token, json: { title: 'Mine now' } })).status, 403);

    assert.equal((await editor.client.patch(url, { token: editor.token, json: { title: 'Rome with friends' } })).status, 200);
    assert.equal((await editor.client.delete(url, { token: editor.token })).status, 403);
    assert.equal((await owner.client.get(url, { token: owner.token })).body.trip.title, 'Rome with friends');
  });

  it('adds and removes days when the dates change, refusing to drop days with places', async function dates() {
    const { owner, trip } = await crew(server.baseUrl);
    const url = `/api/trips/${trip.id}`;
    const before = (await owner.client.get(url, { token: owner.token })).body.trip.version;
    const moved = await owner.client.patch(url, { token: owner.token, json: { startDate: '2027-04-15', endDate: '2027-04-18' } });
    assert.equal(moved.status, 200);
    assert.deepEqual(moved.body.trip.days.map(function date(d) { return d.date; }), ['2027-04-15', '2027-04-16', '2027-04-17', '2027-04-18']);
    // A version bump on every change, for stale-event detection later.
    assert.equal(moved.body.trip.version, before + 1);

    const lastDay = moved.body.trip.days[3];
    await owner.client.post(`/api/days/${lastDay.id}/places`, { token: owner.token, json: { name: 'Gelato' } });
    const refused = await owner.client.patch(url, { token: owner.token, json: { endDate: '2027-04-17' } });
    assert.equal(refused.status, 409);
    assert.deepEqual(refused.body.error.details.dates, ['2027-04-18']);
    assert.equal(await Day.countDocuments({ trip: trip.id }), 4);
  });

  it('deletes a trip with all its days and places in one transaction (owner only)', async function remove() {
    const { owner, trip } = await crew(server.baseUrl);
    const other = await createTrip(owner, { title: 'Another trip' });
    await owner.client.post(`/api/days/${trip.days[0].id}/places`, { token: owner.token, json: { name: 'Colosseum' } });
    const response = await owner.client.delete(`/api/trips/${trip.id}`, { token: owner.token });
    assert.equal(response.status, 204);
    assert.equal(await Trip.countDocuments(), 1);
    assert.equal(await Day.countDocuments({ trip: trip.id }), 0);
    assert.equal(await Place.countDocuments({ trip: trip.id }), 0);
    assert.equal(await Day.countDocuments({ trip: other.id }), 3);
  });

  it('edits a day\'s title and time window', async function day() {
    const { editor, viewer, trip } = await crew(server.baseUrl);
    const url = `/api/days/${trip.days[0].id}`;
    const response = await editor.client.patch(url, { token: editor.token, json: { title: 'Ancient Rome', startTime: '08:00', endTime: '24:00' } });
    assert.equal(response.status, 200);
    assert.equal(response.body.day.title, 'Ancient Rome');
    assert.equal(response.body.day.endTime, '24:00');
    assert.equal((await editor.client.patch(url, { token: editor.token, json: { startTime: '20:00', endTime: '19:00' } })).status, 400);
    assert.equal((await viewer.client.patch(url, { token: viewer.token, json: { title: 'x' } })).status, 403);
  });
});
