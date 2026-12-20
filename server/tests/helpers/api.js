// Helpers for API tests: sign people up (more are added as phases add routes).
import { createClient } from './http-client.js';

export const CLIENT_HEADERS = { 'x-tripweave-client': '1' };

let counter = 0;

// A new user with their own client (own cookie jar, like a separate browser).
export async function signUp(baseUrl, overrides = {}) {
  counter += 1;
  const client = createClient(baseUrl);
  const data = { name: `User ${counter}`, email: `user${counter}@example.com`, password: 'password123', ...overrides };
  const response = await client.post('/api/auth/register', { json: data });
  if (response.status !== 201) throw new Error(`Sign-up failed: ${response.status} ${JSON.stringify(response.body)}`);
  return { client, token: response.body.accessToken, user: response.body.user, password: data.password };
}

export function tripData(overrides = {}) {
  return { title: 'Rome in spring', destination: 'Rome, Italy', startDate: '2027-04-14', endDate: '2027-04-16', currency: 'EUR', budgetMinor: 100000, ...overrides };
}

export async function createTrip(person, overrides = {}) {
  const response = await person.client.post('/api/trips', { token: person.token, json: tripData(overrides) });
  if (response.status !== 201) throw new Error(`Trip failed: ${response.status} ${JSON.stringify(response.body)}`);
  return response.body.trip;
}

// The real invite flow: the owner invites, the person accepts the link.
export async function invite(owner, tripId, email, role) {
  const response = await owner.client.post(`/api/trips/${tripId}/invites`, { token: owner.token, json: { email, role } });
  if (response.status !== 201) throw new Error(`Invite failed: ${response.status} ${JSON.stringify(response.body)}`);
  return { ...response.body, token: response.body.inviteUrl.split('#token=')[1] };
}

export async function addMember(owner, tripId, person, role) {
  const { token } = await invite(owner, tripId, person.user.email, role);
  const response = await person.client.post('/api/invites/accept', { token: person.token, json: { token } });
  if (response.status !== 200) throw new Error(`Accept failed: ${response.status} ${JSON.stringify(response.body)}`);
  return response.body;
}

// A trip with an owner, an editor and a viewer: the usual cast.
export async function crew(baseUrl) {
  const owner = await signUp(baseUrl, { name: 'Olivia Owner' });
  const editor = await signUp(baseUrl, { name: 'Eli Editor' });
  const viewer = await signUp(baseUrl, { name: 'Vera Viewer' });
  const stranger = await signUp(baseUrl, { name: 'Sam Stranger' });
  const trip = await createTrip(owner);
  await addMember(owner, trip.id, editor, 'editor');
  await addMember(owner, trip.id, viewer, 'viewer');
  return { owner, editor, viewer, stranger, trip };
}
