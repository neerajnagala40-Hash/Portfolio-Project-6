import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { collection, collectionRoutes } from '../../scripts/build-postman.js';
import { buildOpenApiSpec } from '../../src/docs/openapi.js';
import { listSpecRoutes } from '../../src/docs/list-routes.js';

describe('Postman collection', function suite() {
  it('only calls routes that exist in the API spec', function knownRoutes() {
    const spec = listSpecRoutes(buildOpenApiSpec()).map(function generic(route) { return route.replace(/\{[^}]+\}/g, '{param}'); });
    for (const route of collectionRoutes()) assert.ok(spec.includes(route), `${route} is not in the API`);
  });

  it('has a test on every request, written with named functions', function testsEverywhere() {
    for (const folder of collection.item) {
      for (const item of folder.item) {
        assert.ok(item.event && item.event[0].script.exec.length > 0, `${item.name} has no test`);
        assert.ok(!item.event[0].script.exec.join('\n').includes('=>'), `${item.name} uses an arrow function`);
      }
    }
  });

  it('matches the committed JSON file (run npm run postman after changes)', function committed() {
    const file = new URL('../../docs/postman/TripWeave.postman_collection.json', import.meta.url);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), JSON.parse(JSON.stringify(collection)));
  });
});
