// The public share link and the reminder job.
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, clearDatabase } from '../helpers/test-server.js';
import { crew } from '../helpers/api.js';
import { createClient } from '../helpers/http-client.js';
import { Trip, User, Balance, Activity } from '../../src/models/index.js';
import { waitFor } from '../helpers/wait.js';
import { runReminders } from '../../src/services/reminder-job.js';
import { sentEmails, clearSentEmails } from '../../src/services/email.js';
import { addDays } from '../../src/lib/trip-dates.js';

function tokenFrom(url) {
  return new URL(url).hash.replace('#token=', '');
}

describe('public share link', function suite() {
  let server;
  let cast;
  let anonymous;

  before(async function start() { server = await startTestServer(); });
  after(async function stop() { await server.close(); });
  beforeEach(async function reset() {
    await clearDatabase();
    cast = await crew(server.baseUrl);
    anonymous = createClient(server.baseUrl);
  });

  it('only the owner manages it; the token is shown once and stored hashed', async function manage() {
    for (const person of [cast.editor, cast.viewer]) {
      assert.equal((await person.client.post(`/api/trips/${cast.trip.id}/share`, { token: person.token })).status, 403);
    }
    assert.equal((await cast.stranger.client.post(`/api/trips/${cast.trip.id}/share`, { token: cast.stranger.token })).status, 404);

    const created = await cast.owner.client.post(`/api/trips/${cast.trip.id}/share`, { token: cast.owner.token });
    assert.equal(created.status, 201);
    assert.match(created.body.share.url, /\/share#token=[A-Za-z0-9_-]{43}$/, 'in the fragment, never in a path or query');
    const token = tokenFrom(created.body.share.url);
    const stored = await Trip.findById(cast.trip.id).lean();
    assert.notEqual(stored.share.tokenHash, token);
    assert.equal(stored.share.tokenHash.length, 64);

    const status = await cast.owner.client.get(`/api/trips/${cast.trip.id}/share`, { token: cast.owner.token });
    assert.deepEqual(Object.keys(status.body.share).sort(), ['createdAt', 'enabled']);
    const trip = await cast.owner.client.get(`/api/trips/${cast.trip.id}`, { token: cast.owner.token });
    assert.equal(JSON.stringify(trip.body).includes('tokenHash'), false, 'never sent to members either');
  });

  it('shows the itinerary without people, emails or money', async function view() {
    const dayId = (await cast.owner.client.get(`/api/trips/${cast.trip.id}`, { token: cast.owner.token })).body.trip.days[0].id;
    const place = await cast.owner.client.post(`/api/days/${dayId}/places`, { token: cast.owner.token, json: { name: 'Colosseum', location: { lat: 41.89, lng: 12.49 } } });
    assert.equal(place.status, 201, JSON.stringify(place.body));
    await cast.owner.client.post(`/api/trips/${cast.trip.id}/expenses`, { token: cast.owner.token, json: { description: 'Secret dinner', amountMinor: 999, date: cast.trip.startDate, paidBy: cast.owner.user.id, split: { mode: 'equal', participants: [{ user: cast.owner.user.id }] } } });
    const { body } = await cast.owner.client.post(`/api/trips/${cast.trip.id}/share`, { token: cast.owner.token });

    const shown = await anonymous.post('/api/share/view', { json: { token: tokenFrom(body.share.url) } });
    assert.equal(shown.status, 200);
    assert.equal(shown.headers.get('x-robots-tag'), 'noindex, nofollow');
    assert.equal(shown.body.trip.days[0].places[0].name, 'Colosseum');
    assert.equal(shown.body.trip.memberCount, 3);
    const text = JSON.stringify(shown.body);
    for (const secret of ['Secret dinner', '@', 'Olivia', cast.owner.user.id, 'members', 'createdBy']) {
      assert.equal(text.includes(secret), false, `leaks ${secret}`);
    }
  });

  it('stops working when regenerated or turned off', async function revoke() {
    const first = (await cast.owner.client.post(`/api/trips/${cast.trip.id}/share`, { token: cast.owner.token })).body.share.url;
    const second = (await cast.owner.client.post(`/api/trips/${cast.trip.id}/share`, { token: cast.owner.token })).body.share.url;
    assert.equal((await anonymous.post('/api/share/view', { json: { token: tokenFrom(first) } })).status, 404);
    assert.equal((await anonymous.post('/api/share/view', { json: { token: tokenFrom(second) } })).status, 200);
    assert.equal((await cast.owner.client.delete(`/api/trips/${cast.trip.id}/share`, { token: cast.owner.token })).status, 204);
    assert.equal((await anonymous.post('/api/share/view', { json: { token: tokenFrom(second) } })).status, 404);
    assert.equal((await anonymous.post('/api/share/view', { json: { token: 'short' } })).status, 400);
    // Two "new link" lines and one "turned off" (written after the response).
    await waitFor(async function logged() { return (await Activity.countDocuments({ summary: /public link/ })) === 3; });
  });
});

describe('reminder job', function suite() {
  let server;
  let cast;
  const now = Date.UTC(2027, 3, 11, 9, 0); // Sunday 11 April 2027 (ISO week 14)

  before(async function start() { server = await startTestServer(); });
  after(async function stop() { await server.close(); });
  beforeEach(async function reset() {
    await clearDatabase();
    cast = await crew(server.baseUrl);
    clearSentEmails(); // the invite emails crew() caused
  });

  it('emails every member once, 1–3 days before the trip starts', async function start() {
    await Trip.updateOne({ _id: cast.trip.id }, { startDate: '2027-04-14', endDate: '2027-04-16' });
    const first = await runReminders(now);
    assert.equal(first.startReminders, 3);
    assert.deepEqual(sentEmails().map(function s(e) { return e.subject; }), Array(3).fill(`"${cast.trip.title}" starts in 3 days`));
    assert.match(sentEmails()[0].text, /\/trips\//);

    const again = await runReminders(now + 3_600_000);
    assert.equal(again.startReminders, 0, 'idempotent: already claimed');
    // Two runs at once can't both send (the claim is atomic).
    await Trip.updateOne({ _id: cast.trip.id }, { startDate: '2027-04-13', endDate: '2027-04-15' });
    clearSentEmails();
    await Promise.all([runReminders(now), runReminders(now)]);
    assert.equal(sentEmails().length, 3);
  });

  it('skips trips too far away and never emails demo addresses', async function skip() {
    await Trip.updateOne({ _id: cast.trip.id }, { startDate: addDays('2027-04-11', 10), endDate: addDays('2027-04-11', 12) });
    assert.equal((await runReminders(now)).startReminders, 0);
    await Trip.updateOne({ _id: cast.trip.id }, { startDate: '2027-04-12', endDate: '2027-04-13' });
    await User.updateOne({ _id: cast.editor.user.id }, { $set: { email: 'editor@tripweave.demo' } });
    await User.updateOne({ _id: cast.viewer.user.id }, { $set: { email: 'viewer@tripweave.demo' } });
    await User.updateOne({ _id: cast.owner.user.id }, { $set: { email: 'real.person@example.test' } });
    const result = await runReminders(now);
    assert.equal(result.startReminders, 1);
    assert.deepEqual(sentEmails().map(function to(e) { return e.to; }), ['real.person@example.test']);
  });

  it('sends a weekly digest of unsettled balances, once per ISO week', async function digest() {
    await Trip.updateOne({ _id: cast.trip.id }, { startDate: '2027-06-01', endDate: '2027-06-03', currency: 'EUR' });
    await Balance.create([
      { trip: cast.trip.id, user: cast.owner.user.id, netMinor: 2550 },
      { trip: cast.trip.id, user: cast.editor.user.id, netMinor: -2550 },
      { trip: cast.trip.id, user: cast.viewer.user.id, netMinor: 0 }
    ]);
    const result = await runReminders(now);
    assert.equal(result.digests, 2, 'not the viewer, who is settled');
    const owner = sentEmails().find(function mine(e) { return e.text.includes('you are owed'); });
    assert.match(owner.text, /you are owed €25\.50/);
    assert.equal((await runReminders(now + 3_600_000)).digests, 0, 'same week, an hour later');
    assert.equal((await runReminders(now + 86_400_000)).digests, 2, 'Monday 12 April starts a new week');
    assert.equal((await runReminders(now + 2 * 86_400_000)).digests, 0, 'Tuesday: still week 15');
  });
});
