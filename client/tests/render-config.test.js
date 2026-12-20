// render.yaml must stay consistent with the app (Project 5 lesson): the CSP
// Render serves must be the one `vite preview` serves, and the /api rewrite,
// the socket URL and the CSP's connect-src must all name the same API.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildCsp } from '../csp.js';

describe('render.yaml', function suite() {
  const yaml = fs.readFileSync(new URL('../../render.yaml', import.meta.url), 'utf8');
  const socketUrl = yaml.match(/key: VITE_SOCKET_URL\s+value: (\S+)/)[1];

  it('names the API over HTTPS, as an origin with no path', function httpsOrigin() {
    assert.match(socketUrl, /^https:\/\/[a-z0-9.-]+$/i);
  });

  it('serves the same CSP as local preview, allowing the API the socket uses', function sameCsp() {
    const csp = yaml.match(/name: Content-Security-Policy\s+value: "([^"]+)"/)[1];
    assert.equal(csp, buildCsp(socketUrl));
  });

  it('rewrites /api to the same API the socket connects to, and everything else to the app', function sameApi() {
    assert.match(yaml, new RegExp(`source: /api/\\*\\s+destination: ${socketUrl.replace(/[.]/g, '\\.')}/api/\\*`));
    assert.match(yaml, /source: \/\*\s+destination: \/index\.html/);
  });
});
