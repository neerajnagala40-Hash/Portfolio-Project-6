import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers/test-server.js';
import { createClient } from '../helpers/http-client.js';
import { listRoutes, listSpecRoutes } from '../../src/docs/list-routes.js';
import { buildOpenApiSpec } from '../../src/docs/openapi.js';

describe('API docs', function suite() {
  let server;
  before(async function start() { server = await startTestServer(); });
  after(async function stop() { await server.close(); });

  it('documents exactly the routes Express has (no more, no fewer)', function everyRoute() {
    const actual = listRoutes(server.app.locals.apiRouter);
    const documented = listSpecRoutes(buildOpenApiSpec());
    assert.ok(actual.length >= 10, `only ${actual.length} routes found`);
    assert.deepEqual(documented, actual);
  });

  it('only references schemas that exist', function refs() {
    const spec = buildOpenApiSpec();
    const names = new Set(Object.keys(spec.components.schemas));
    const text = JSON.stringify(spec);
    for (const match of text.matchAll(/#\/components\/schemas\/(\w+)/g)) assert.ok(names.has(match[1]), match[1]);
  });

  it('serves Swagger UI with a page CSP, and the JSON spec', async function serves() {
    const client = createClient(server.baseUrl);
    const page = await client.get('/api-docs/');
    assert.equal(page.status, 200);
    assert.match(page.body, /swagger/i);
    assert.match(page.headers.get('content-security-policy'), /script-src 'self'/);
    const raw = await client.get('/api-docs.json');
    assert.equal(raw.body.openapi, '3.0.3');
  });

  it('answers the health check with the database state', async function health() {
    const response = await createClient(server.baseUrl).get('/healthz');
    assert.equal(response.status, 200);
    assert.equal(response.body.database, 'up');
  });
});
