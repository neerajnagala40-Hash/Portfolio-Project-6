// Real Socket.io clients against the real server: what one person does over
// REST must reach the others in the trip, only them, and only after the
// database committed.
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { io as connect } from 'socket.io-client';
import { startTestServer, clearDatabase } from '../helpers/test-server.js';
import { signUp, crew } from '../helpers/api.js';
import { presence } from '../../src/sockets/index.js';

describe('live updates (Socket.io)', function suite() {
  let server;
  let cast;
  let sockets = [];

  before(async function start() { server = await startTestServer({ sockets: true }); });
  after(async function stop() { await server.close(); });
  beforeEach(async function reset() {
    await clearDatabase();
    cast = await crew(server.baseUrl);
  });
  afterEach(function disconnectAll() {
    for (const socket of sockets) socket.disconnect();
    sockets = [];
  });

  function open(token) {
    return new Promise(function connectSocket(resolve, reject) {
      const socket = connect(server.baseUrl, { auth: { token }, transports: ['websocket'], reconnection: false, forceNew: true });
      sockets.push(socket);
      socket.on('connect', function ready() { resolve(socket); });
      socket.on('connect_error', reject);
    });
  }

  function join(socket, tripId) {
    return socket.timeout(2000).emitWithAck('trip:join', { tripId });
  }

  // The next matching message, or a rejection after `ms`.
  function next(socket, event, match = function any() { return true; }, ms = 2000) {
    return new Promise(function wait(resolve, reject) {
      const timer = setTimeout(function timeout() { socket.off(event, handler); reject(new Error(`no ${event} within ${ms} ms`)); }, ms);
      function handler(message) {
        if (!match(message)) return;
        clearTimeout(timer);
        socket.off(event, handler);
        resolve(message);
      }
      socket.on(event, handler);
    });
  }

  async function nothing(socket, event, match, ms = 300) {
    await assert.rejects(next(socket, event, match, ms), /no /);
  }

  async function joined(person) {
    const socket = await open(person.token);
    const reply = await join(socket, cast.trip.id);
    assert.equal(reply.ok, true);
    return socket;
  }

  it('refuses connections without a valid token', async function auth() {
    await assert.rejects(open('not-a-token'), /AUTH_INVALID/);
    await assert.rejects(new Promise(function noToken(resolve, reject) {
      const socket = connect(server.baseUrl, { transports: ['websocket'], reconnection: false, forceNew: true });
      sockets.push(socket);
      socket.on('connect', resolve);
      socket.on('connect_error', reject);
    }), /AUTH_REQUIRED/);
  });

  it('only lets members join a trip\'s room', async function membership() {
    const strangerSocket = await open(cast.stranger.token);
    assert.deepEqual(await join(strangerSocket, cast.trip.id), { ok: false, error: 'NOT_FOUND' });
    assert.deepEqual(await join(strangerSocket, 'garbage'), { ok: false, error: 'NOT_FOUND' });
    const viewerSocket = await open(cast.viewer.token);
    const reply = await join(viewerSocket, cast.trip.id);
    assert.equal(reply.ok, true);
    assert.deepEqual(reply.users.map(function name(u) { return u.name; }), ['Vera Viewer']);
  });

  it('broadcasts a change to the others, not to the tab that made it or to strangers', async function broadcast() {
    const { editor, viewer, stranger, trip } = cast;
    const editorSocket = await joined(editor);
    const viewerSocket = await joined(viewer);
    const strangerSocket = await open(stranger.token);

    const heard = next(viewerSocket, 'trip:event', function created(m) { return m.type === 'place.created'; });
    const response = await editor.client.post(`/api/days/${trip.days[0].id}/places`, {
      token: editor.token,
      headers: { 'x-socket-id': editorSocket.id },
      json: { name: 'Colosseum' }
    });
    assert.equal(response.status, 201);
    const message = await heard;
    assert.equal(message.tripId, trip.id);
    assert.equal(message.payload.place.name, 'Colosseum');
    assert.equal(message.payload.place.version, 0);
    assert.deepEqual(message.actor, { id: editor.user.id, name: 'Eli Editor' });
    await nothing(editorSocket, 'trip:event');
    await nothing(strangerSocket, 'trip:event');
  });

  it('sends the activity line to everyone, the author included', async function activity() {
    const { editor, trip } = cast;
    const editorSocket = await joined(editor);
    const heard = next(editorSocket, 'activity:created');
    await editor.client.post(`/api/days/${trip.days[1].id}/places`, { token: editor.token, headers: { 'x-socket-id': editorSocket.id }, json: { name: 'Pantheon' } });
    const { activity } = await heard;
    assert.equal(activity.summary, 'Eli Editor added Pantheon to 2027-04-15');
  });

  it('shows who is here and which day they look at', async function presenceDays() {
    const { owner, editor, trip } = cast;
    const ownerSocket = await joined(owner);
    const editorJoins = next(ownerSocket, 'presence', function both(m) { return m.users.length === 2; });
    const editorSocket = await joined(editor);
    await editorJoins;

    const focused = next(ownerSocket, 'presence', function onDay(m) { return m.users.some(function eli(u) { return u.name === 'Eli Editor' && u.days.length === 1; }); });
    editorSocket.emit('presence:day', { tripId: trip.id, dayId: trip.days[1].id });
    const update = await focused;
    assert.deepEqual(update.users.find(function eli(u) { return u.name === 'Eli Editor'; }).days, [trip.days[1].id]);

    const left = next(ownerSocket, 'presence', function alone(m) { return m.users.length === 1; });
    editorSocket.disconnect();
    await left;
  });

  it('takes a removed member out of the room at once', async function kicked() {
    const { owner, viewer, trip } = cast;
    const viewerSocket = await joined(viewer);
    const told = next(viewerSocket, 'trips:changed', function gone(m) { return m.role === null; });
    assert.equal((await owner.client.delete(`/api/trips/${trip.id}/members/${viewer.user.id}`, { token: owner.token })).status, 204);
    await told;
    await new Promise(function settle(resolve) { setTimeout(resolve, 50); });
    // Changes after the removal no longer reach them.
    await owner.client.post(`/api/days/${trip.days[0].id}/places`, { token: owner.token, json: { name: 'Secret dinner' } });
    await nothing(viewerSocket, 'trip:event', function secret(m) { return m.payload.place && m.payload.place.name === 'Secret dinner'; });
    assert.equal(presence.list(trip.id).some(function vera(u) { return u.id === viewer.user.id; }), false);
  });

  it('tells everyone when the trip is deleted and empties the room', async function deleted() {
    const { owner, editor, trip } = cast;
    const editorSocket = await joined(editor);
    const told = next(editorSocket, 'trip:deleted');
    assert.equal((await owner.client.delete(`/api/trips/${trip.id}`, { token: owner.token })).status, 204);
    assert.deepEqual(await told, { tripId: trip.id });
    assert.deepEqual(presence.list(trip.id), []);
  });

  it('tells a new member\'s other tabs that their trip list changed', async function joinedTabs() {
    const newcomer = await signUp(server.baseUrl, { email: 'new@example.com' });
    const tab = await open(newcomer.token);
    const told = next(tab, 'trips:changed');
    const { addMember } = await import('../helpers/api.js');
    await addMember(cast.owner, cast.trip.id, newcomer, 'viewer');
    assert.deepEqual(await told, { tripId: cast.trip.id, role: 'viewer' });
  });
});
