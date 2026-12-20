// Invites (with the acceptance transaction), members and the activity log.
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, clearDatabase } from '../helpers/test-server.js';
import { signUp, createTrip, crew, invite } from '../helpers/api.js';
import { waitFor } from '../helpers/wait.js';
import { Trip, Invite, Activity } from '../../src/models/index.js';
import { acceptHooks } from '../../src/controllers/invites-controller.js';
import { sentEmails, clearSentEmails } from '../../src/services/email.js';

describe('invites, members and activity', function suite() {
  let server;

  before(async function start() { server = await startTestServer(); });
  after(async function stop() { await server.close(); });
  beforeEach(async function reset() {
    await clearDatabase();
    clearSentEmails();
  });
  afterEach(function unhook() { acceptHooks.afterMemberAdded = null; });

  it('invites by email, previews publicly, and accepts in one go', async function flow() {
    const owner = await signUp(server.baseUrl, { name: 'Olivia Owner' });
    const trip = await createTrip(owner);
    const sent = await invite(owner, trip.id, 'Friend@Example.com', 'editor');
    assert.equal(sent.invite.email, 'friend@example.com');
    assert.equal(sent.emailed, true);
    assert.match(sent.inviteUrl, /\/invite#token=[A-Za-z0-9_-]{43}$/);
    await waitFor(function emailed() { return sentEmails().length === 1; });
    assert.match(sentEmails()[0].subject, /Olivia Owner invited you to plan "Rome in spring"/);
    // Only the hash is stored.
    const stored = await Invite.findOne({}).lean();
    assert.notEqual(stored.tokenHash, sent.token);
    assert.equal(stored.tokenHash.length, 64);

    const anonymous = await (await signUp(server.baseUrl)).client.post('/api/invites/preview', { json: { token: sent.token } });
    assert.equal(anonymous.status, 200);
    assert.equal(anonymous.body.invite.trip.title, 'Rome in spring');
    assert.equal(anonymous.body.accountExists, false);

    const friend = await signUp(server.baseUrl, { name: 'Fran Friend', email: 'friend@example.com' });
    const accepted = await friend.client.post('/api/invites/accept', { token: friend.token, json: { token: sent.token } });
    assert.equal(accepted.status, 200);
    assert.deepEqual(accepted.body, { trip: { id: trip.id, title: 'Rome in spring' }, role: 'editor' });
    assert.equal(await Invite.countDocuments(), 0, 'used invites are gone');
    const row = await Activity.findOne({ type: 'member.joined' }).lean();
    assert.equal(row.summary, 'Fran Friend joined as editor');

    const view = await friend.client.get(`/api/trips/${trip.id}`, { token: friend.token });
    assert.equal(view.body.trip.myRole, 'editor');
    // Used once: the link doesn't work again.
    const again = await friend.client.post('/api/invites/accept', { token: friend.token, json: { token: sent.token } });
    assert.equal(again.status, 404);
  });

  it('only the invited address can accept; re-inviting replaces the link', async function onlyThem() {
    const owner = await signUp(server.baseUrl);
    const trip = await createTrip(owner);
    const first = await invite(owner, trip.id, 'pat@example.com', 'viewer');
    const second = await invite(owner, trip.id, 'pat@example.com', 'editor');
    assert.equal(await Invite.countDocuments(), 1);

    const other = await signUp(server.baseUrl, { email: 'someone@example.com' });
    const wrong = await other.client.post('/api/invites/accept', { token: other.token, json: { token: second.token } });
    assert.equal(wrong.status, 403);
    assert.match(wrong.body.error.message, /pat@example\.com/);

    const pat = await signUp(server.baseUrl, { email: 'pat@example.com' });
    assert.equal((await pat.client.post('/api/invites/accept', { token: pat.token, json: { token: first.token } })).status, 404, 'old link replaced');
    const ok = await pat.client.post('/api/invites/accept', { token: pat.token, json: { token: second.token } });
    assert.equal(ok.body.role, 'editor');
  });

  it('rolls the whole acceptance back if it fails half-way (transaction)', async function atomic() {
    const owner = await signUp(server.baseUrl);
    const trip = await createTrip(owner);
    const sent = await invite(owner, trip.id, 'kim@example.com', 'editor');
    const kim = await signUp(server.baseUrl, { email: 'kim@example.com' });

    // Fails after the member was added, before the invite is deleted and the
    // activity is written.
    acceptHooks.afterMemberAdded = async function crash() { throw new Error('simulated crash'); };
    const failed = await kim.client.post('/api/invites/accept', { token: kim.token, json: { token: sent.token } });
    assert.equal(failed.status, 500);

    const stored = await Trip.findById(trip.id).lean();
    assert.equal(stored.members.length, 1, 'the member was not added');
    assert.equal(stored.version, 0, 'the version bump was undone too');
    assert.equal(await Invite.countDocuments(), 1, 'the invite still works');
    assert.equal(await Activity.countDocuments({ type: 'member.joined' }), 0);

    acceptHooks.afterMemberAdded = null;
    const retried = await kim.client.post('/api/invites/accept', { token: kim.token, json: { token: sent.token } });
    assert.equal(retried.status, 200);
  });

  it('accepting the same invite twice at once adds the member once', async function race() {
    const owner = await signUp(server.baseUrl);
    const trip = await createTrip(owner);
    const sent = await invite(owner, trip.id, 'dee@example.com', 'viewer');
    const dee = await signUp(server.baseUrl, { email: 'dee@example.com' });
    const results = await Promise.all([1, 2].map(function accept() {
      return dee.client.post('/api/invites/accept', { token: dee.token, json: { token: sent.token } });
    }));
    const statuses = results.map(function status(r) { return r.status; }).sort();
    assert.ok(statuses.includes(200));
    const stored = await Trip.findById(trip.id).lean();
    assert.equal(stored.members.filter(function isDee(m) { return String(m.user) === dee.user.id; }).length, 1);
  });

  it('lists, accepts and declines invites from "my invites"; only owners manage them', async function mine() {
    const { owner, editor, trip } = await crew(server.baseUrl);
    assert.equal((await editor.client.post(`/api/trips/${trip.id}/invites`, { token: editor.token, json: { email: 'x@example.com', role: 'viewer' } })).status, 403);
    await invite(owner, trip.id, 'lee@example.com', 'viewer');
    const second = await createTrip(owner, { title: 'Tokyo' });
    await invite(owner, second.id, 'lee@example.com', 'editor');
    assert.equal((await owner.client.get(`/api/trips/${trip.id}/invites`, { token: owner.token })).body.invites.length, 1);

    const lee = await signUp(server.baseUrl, { email: 'lee@example.com' });
    const list = (await lee.client.get('/api/me/invites', { token: lee.token })).body.invites;
    assert.equal(list.length, 2);
    const tokyo = list.find(function isTokyo(i) { return i.trip.title === 'Tokyo'; });
    const rome = list.find(function isRome(i) { return i.trip.title !== 'Tokyo'; });
    assert.equal((await lee.client.post(`/api/invites/${tokyo.id}/accept`, { token: lee.token })).status, 200);
    assert.equal((await lee.client.delete(`/api/invites/${rome.id}`, { token: lee.token })).status, 204);
    assert.equal((await lee.client.get('/api/trips', { token: lee.token })).body.trips.length, 1);
  });

  it('refuses to invite existing members, and demo addresses are never emailed', async function guards() {
    const { owner, editor, trip } = await crew(server.baseUrl);
    clearSentEmails();
    const dup = await owner.client.post(`/api/trips/${trip.id}/invites`, { token: owner.token, json: { email: editor.user.email, role: 'viewer' } });
    assert.equal(dup.status, 409);
    const demo = await invite(owner, trip.id, 'viewer@tripweave.demo', 'viewer');
    assert.equal(demo.emailed, false);
    await new Promise(function settle(resolve) { setTimeout(resolve, 50); });
    assert.equal(sentEmails().length, 0);
  });

  it('changes roles, but never leaves a trip without an owner', async function roles() {
    const { owner, editor, viewer, trip } = await crew(server.baseUrl);
    const url = function memberUrl(person) { return `/api/trips/${trip.id}/members/${person.user.id}`; };
    assert.equal((await editor.client.patch(url(viewer), { token: editor.token, json: { role: 'editor' } })).status, 403);

    const promoted = await owner.client.patch(url(viewer), { token: owner.token, json: { role: 'editor' } });
    assert.deepEqual(promoted.body.member, { userId: viewer.user.id, role: 'editor' });
    const lastOwner = await owner.client.patch(url(owner), { token: owner.token, json: { role: 'editor' } });
    assert.equal(lastOwner.status, 409);

    // With two owners, one may step down.
    await owner.client.patch(url(editor), { token: owner.token, json: { role: 'owner' } });
    assert.equal((await owner.client.patch(url(owner), { token: owner.token, json: { role: 'viewer' } })).status, 200);
    const view = (await editor.client.get(`/api/trips/${trip.id}`, { token: editor.token })).body.trip;
    assert.equal(view.myRole, 'owner');
    await waitFor(async function logged() { return (await Activity.countDocuments({ type: 'member.role' })) === 3; });
  });

  it('two owners demoting each other at once still leaves one owner', async function demoteRace() {
    const { owner, editor, trip } = await crew(server.baseUrl);
    await owner.client.patch(`/api/trips/${trip.id}/members/${editor.user.id}`, { token: owner.token, json: { role: 'owner' } });
    await Promise.all([
      owner.client.patch(`/api/trips/${trip.id}/members/${editor.user.id}`, { token: owner.token, json: { role: 'viewer' } }),
      editor.client.patch(`/api/trips/${trip.id}/members/${owner.user.id}`, { token: editor.token, json: { role: 'viewer' } })
    ]);
    const stored = await Trip.findById(trip.id).lean();
    assert.equal(stored.members.filter(function isOwner(m) { return m.role === 'owner'; }).length, 1);
  });

  it('members leave; owners remove; nobody else does', async function leaving() {
    const { owner, editor, viewer, stranger, trip } = await crew(server.baseUrl);
    const url = function memberUrl(person) { return `/api/trips/${trip.id}/members/${person.user.id}`; };
    assert.equal((await editor.client.delete(url(viewer), { token: editor.token })).status, 403);
    assert.equal((await stranger.client.delete(url(viewer), { token: stranger.token })).status, 404);
    assert.equal((await owner.client.delete(url(owner), { token: owner.token })).status, 409, 'the only owner can\'t leave');
    assert.equal((await viewer.client.delete(url(viewer), { token: viewer.token })).status, 204);
    assert.equal((await owner.client.delete(url(editor), { token: owner.token })).status, 204);
    assert.equal((await editor.client.get(`/api/trips/${trip.id}`, { token: editor.token })).status, 404);
    await waitFor(async function logged() { return (await Activity.countDocuments({ type: { $in: ['member.left', 'member.removed'] } })) === 2; });
  });

  it('logs itinerary changes and pages through them newest first', async function activity() {
    const { owner, editor, viewer, trip } = await crew(server.baseUrl);
    const dayId = trip.days[0].id;
    for (const name of ['Colosseum', 'Pantheon', 'Trevi Fountain']) {
      await editor.client.post(`/api/days/${dayId}/places`, { token: editor.token, json: { name } });
    }
    await waitFor(async function logged() { return (await Activity.countDocuments({ trip: trip.id })) === 5; });

    const first = await viewer.client.get(`/api/trips/${trip.id}/activity?limit=2`, { token: viewer.token });
    assert.equal(first.status, 200);
    assert.deepEqual(first.body.activity.map(function line(a) { return a.summary; }), ['Eli Editor added Trevi Fountain to 2027-04-14', 'Eli Editor added Pantheon to 2027-04-14']);
    const second = await viewer.client.get(`/api/trips/${trip.id}/activity?limit=2&before=${first.body.nextBefore}`, { token: viewer.token });
    assert.equal(second.body.activity[0].summary, 'Eli Editor added Colosseum to 2027-04-14');
    const third = await viewer.client.get(`/api/trips/${trip.id}/activity?limit=2&before=${second.body.nextBefore}`, { token: viewer.token });
    assert.equal(third.body.activity.length, 1);
    assert.equal(third.body.nextBefore, null);
    const stranger = await signUp(server.baseUrl);
    assert.equal((await stranger.client.get(`/api/trips/${trip.id}/activity`, { token: stranger.token })).status, 404);

    // Deleting the trip deletes its log and invites in the same transaction.
    await invite(owner, trip.id, 'late@example.com', 'viewer');
    assert.equal((await owner.client.delete(`/api/trips/${trip.id}`, { token: owner.token })).status, 204);
    assert.equal(await Activity.countDocuments({ trip: trip.id }), 0);
    assert.equal(await Invite.countDocuments({ trip: trip.id }), 0);
  });

  it('keeps the member limit even when the last seats are taken at once', async function limit() {
    const owner = await signUp(server.baseUrl);
    const trip = await createTrip(owner);
    // Fill to 19 directly (fast), then race two acceptances for seat 20.
    const filler = Array.from({ length: 18 }, function fake(_, i) { return { user: `65${String(i).padStart(22, '0')}`, role: 'viewer' }; });
    await Trip.updateOne({ _id: trip.id }, { $push: { members: { $each: filler } } });
    const a = await signUp(server.baseUrl, { email: 'a@example.com' });
    const b = await signUp(server.baseUrl, { email: 'b@example.com' });
    const ia = await invite(owner, trip.id, 'a@example.com', 'viewer');
    const ib = await invite(owner, trip.id, 'b@example.com', 'viewer');
    const results = await Promise.all([
      a.client.post('/api/invites/accept', { token: a.token, json: { token: ia.token } }),
      b.client.post('/api/invites/accept', { token: b.token, json: { token: ib.token } })
    ]);
    assert.deepEqual(results.map(function status(r) { return r.status; }).sort(), [200, 409]);
    assert.equal((await Trip.findById(trip.id).lean()).members.length, 20);
  });
});
