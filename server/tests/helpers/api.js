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
