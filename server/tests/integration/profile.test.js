import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { startTestServer, clearDatabase } from '../helpers/test-server.js';
import { createClient } from '../helpers/http-client.js';
import { signUp, CLIENT_HEADERS } from '../helpers/api.js';

// A real (1×1) PNG: the server checks the bytes, not the file name.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

function avatarForm(buffer, filename = 'me.png', type = 'image/png') {
  const form = new FormData();
  form.append('avatar', new Blob([buffer], { type }), filename);
  return form;
}

async function storedFiles() {
  return mongoose.connection.db.collection('avatars.files').countDocuments();
}

describe('profile API', function suite() {
  let server;
  before(async function start() { server = await startTestServer(); });
  after(async function stop() { await server.close(); });
  beforeEach(clearDatabase);

  it('shows and renames my profile, validating the name', async function rename() {
    const person = await signUp(server.baseUrl, { name: 'Asha' });
    const me = await person.client.get('/api/me', { token: person.token });
    assert.equal(me.body.user.name, 'Asha');
    assert.equal(me.body.user.avatarUrl, null);
    const renamed = await person.client.patch('/api/me', { token: person.token, json: { name: '  Asha Rao ' } });
    assert.equal(renamed.body.user.name, 'Asha Rao');
    const bad = await person.client.patch('/api/me', { token: person.token, json: { name: 'A' } });
    assert.equal(bad.status, 400);
    // Only declared fields are used: the email can't be changed this way.
    await person.client.patch('/api/me', { token: person.token, json: { name: 'Asha', email: 'other@example.com' } });
    assert.equal((await person.client.get('/api/me', { token: person.token })).body.user.email, person.user.email);
  });

  it('changes the password only with the current one, ending other sessions', async function password() {
    const person = await signUp(server.baseUrl, { email: 'pw@example.com' });
    const laptop = createClient(server.baseUrl);
    await laptop.post('/api/auth/login', { json: { email: 'pw@example.com', password: person.password } });

    const wrong = await person.client.post('/api/me/password', { token: person.token, json: { currentPassword: 'not-it-at-all', newPassword: 'brand-new-pass' } });
    assert.equal(wrong.status, 400);
    assert.equal(wrong.body.error.details[0].field, 'currentPassword');

    const right = await person.client.post('/api/me/password', { token: person.token, json: { currentPassword: person.password, newPassword: 'brand-new-pass' } });
    assert.equal(right.status, 200);
    assert.ok(right.body.accessToken);
    // The other device is logged out; this browser got a fresh session.
    assert.equal((await laptop.post('/api/auth/refresh', { headers: CLIENT_HEADERS })).status, 401);
    assert.equal((await person.client.post('/api/auth/refresh', { headers: CLIENT_HEADERS })).status, 200);
    const login = await createClient(server.baseUrl).post('/api/auth/login', { json: { email: 'pw@example.com', password: 'brand-new-pass' } });
    assert.equal(login.status, 200);
  });

  it('uploads, serves (cached) and replaces an avatar, keeping one file in GridFS', async function avatar() {
    const person = await signUp(server.baseUrl);
    const first = await person.client.put('/api/me/avatar', { token: person.token, body: avatarForm(PNG) });
    assert.equal(first.status, 200);
    const url = first.body.user.avatarUrl;
    assert.match(url, new RegExp(`^/api/users/${person.user.id}/avatar\\?v=\\d+$`));

    // Public: an <img> sends no token.
    const picture = await createClient(server.baseUrl).get(url);
    assert.equal(picture.status, 200);
    assert.equal(picture.headers.get('content-type'), 'image/png');
    assert.match(picture.headers.get('cache-control'), /max-age=31536000/);
    assert.ok(Buffer.compare(picture.body, PNG) === 0);

    await new Promise(function tick(resolve) { setTimeout(resolve, 5); });
    const second = await person.client.put('/api/me/avatar', { token: person.token, body: avatarForm(PNG, 'again.png') });
    assert.notEqual(second.body.user.avatarUrl, url);
    // The old file is deleted in the background.
    await new Promise(function settle(resolve) { setTimeout(resolve, 100); });
    assert.equal(await storedFiles(), 1);
  });

  it('refuses a disguised file, a file over 1 MB, a missing file and strangers', async function refused() {
    const person = await signUp(server.baseUrl);
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    const disguised = await person.client.put('/api/me/avatar', { token: person.token, body: avatarForm(svg, 'cat.png', 'image/png') });
    assert.equal(disguised.status, 415);
    const big = Buffer.concat([PNG, Buffer.alloc(1024 * 1024)]);
    assert.equal((await person.client.put('/api/me/avatar', { token: person.token, body: avatarForm(big) })).status, 413);
    assert.equal((await person.client.put('/api/me/avatar', { token: person.token, body: new FormData() })).status, 400);
    assert.equal((await createClient(server.baseUrl).put('/api/me/avatar', { body: avatarForm(PNG) })).status, 401);
    assert.equal(await storedFiles(), 0);
  });

  it('removes an avatar, after which it is a 404', async function remove() {
    const person = await signUp(server.baseUrl);
    const uploaded = await person.client.put('/api/me/avatar', { token: person.token, body: avatarForm(PNG) });
    const removed = await person.client.delete('/api/me/avatar', { token: person.token });
    assert.equal(removed.body.user.avatarUrl, null);
    assert.equal((await person.client.get(uploaded.body.user.avatarUrl)).status, 404);
    assert.equal((await person.client.get('/api/users/not-an-id/avatar')).status, 404);
    assert.equal(await storedFiles(), 0);
  });
});
