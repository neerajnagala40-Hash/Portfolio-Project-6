import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { safeNext, loginPath, tokenFromHash, hasPermission } from '../src/lib/navigation.js';
import { initials, colorFor, AVATAR_COLORS } from '../src/lib/people.js';
import { contrastRatio } from '../src/lib/contrast.js';

describe('safeNext', function suite() {
  it('allows paths on this site', function allowed() {
    assert.equal(safeNext('/trips/abc?day=1'), '/trips/abc?day=1');
    assert.equal(safeNext('/invite#token=x'), '/invite#token=x');
  });

  it('refuses other sites and odd values', function refused() {
    for (const bad of ['//evil.com', 'https://evil.com', 'javascript:alert(1)', '/\\evil.com', '', null, undefined, 42, '/a\nb', 'boards']) {
      assert.equal(safeNext(bad), '/trips', String(bad));
    }
  });

  it('builds login links that carry next', function links() {
    const path = loginPath('/invite#token=abc', { email: 'a@b.c' });
    const params = new URLSearchParams(path.split('?')[1]);
    assert.equal(params.get('next'), '/invite#token=abc');
    assert.equal(params.get('email'), 'a@b.c');
  });
});

describe('small helpers', function suite() {
  it('reads an invite token from the fragment only when well-formed', function token() {
    const token = 'a'.repeat(43);
    assert.equal(tokenFromHash(`#token=${token}`), token);
    assert.equal(tokenFromHash('#token=short'), null);
    assert.equal(tokenFromHash(''), null);
  });

  it('checks permissions from the server\'s list', function permissions() {
    assert.ok(hasPermission(['itinerary.edit'], 'itinerary.edit'));
    assert.equal(hasPermission(undefined, 'itinerary.edit'), false);
  });

  it('makes initials and a stable avatar colour readable with white text', function avatars() {
    assert.equal(initials('Olivia  Owner'), 'OO');
    assert.equal(initials('max'), 'M');
    assert.equal(initials(''), '?');
    assert.equal(colorFor('Ann'), colorFor('Ann'));
    for (const color of AVATAR_COLORS) assert.ok(contrastRatio('#ffffff', color) >= 4.5, color);
  });
});
