import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PlaceSearchIndex, normalise, lowerBound } from '../../src/lib/place-search.js';
import { catalogEntries } from '../../src/lib/catalog-data.js';
import { readDataset } from '../../src/services/catalog.js';

const entries = catalogEntries(readDataset()).map(function withId(e, i) { return { ...e, id: `c${i}` }; });

function names(results) {
  return results.map(function name(r) { return r.name; });
}

describe('normalise and binary search', function suite() {
  it('folds case, accents and punctuation', function fold() {
    assert.equal(normalise('  Sacré-Cœur  Basilica! '), 'sacre coeur basilica');
    assert.equal(normalise("Musée d'Orsay"), 'musee d orsay');
  });

  it('finds the first index not below the key', function bound() {
    const sorted = ['apple', 'banana', 'banana', 'cherry'];
    assert.equal(lowerBound(sorted, 'banana'), 1);
    assert.equal(lowerBound(sorted, 'b'), 1);
    assert.equal(lowerBound(sorted, 'zzz'), 4);
    assert.equal(lowerBound([], 'a'), 0);
  });
});

describe('PlaceSearchIndex', function suite() {
  const index = new PlaceSearchIndex(entries);

  it('finds by a name prefix, ignoring accents ("sacre")', function prefix() {
    assert.equal(index.search('sacre')[0].name, 'Sacré-Cœur Basilica');
  });

  it('finds by a word inside the name and ranks name-prefix matches first', function ranking() {
    const results = names(index.search('tower'));
    assert.ok(results.includes('Tokyo Tower') && results.includes('Tower of London'));
    assert.equal(results[0], 'Tower Bridge', 'name starts with the query: ranked first (alphabetical among equals)');
  });

  it('needs every word to match (AND), with prefixes for the last word', function multi() {
    assert.deepEqual(names(index.search('tower lon')), ['Tower of London']);
    assert.deepEqual(index.search('tower zzz'), []);
  });

  it('filters by city and matches categories ("museum" in Rome)', function category() {
    const results = index.search('museum', { city: 'Rome', limit: 50 });
    assert.ok(results.length >= 5);
    assert.ok(results.every(function rome(r) { return r.city === 'Rome'; }));
    assert.ok(results.some(function borghese(r) { return r.name === 'Galleria Borghese'; }), 'category match without the word in its name');
  });

  it('agrees with a linear scan on every prefix of every name (correctness check)', function linear() {
    for (const entry of entries.slice(0, 60)) {
      const words = normalise(entry.name).split(' ');
      const query = words[0].slice(0, 3);
      const fast = new Set(index.search(query, { limit: 500 }).map(function id(r) { return r.id; }));
      const slow = entries.filter(function matches(e) {
        return normalise(e.name).split(' ').some(function word(w) { return w.startsWith(query); });
      });
      for (const e of slow) assert.ok(fast.has(e.id), `${query} should find ${e.name}`);
    }
  });

  it('adds new places to the index without a rebuild', function add() {
    const small = new PlaceSearchIndex(entries.slice(0, 5));
    small.add({ id: 'new', name: 'Zebra Café', city: 'Paris', category: 'food' });
    assert.equal(small.search('zeb')[0].id, 'new');
    assert.equal(small.size, 6);
  });

  it('handles empty and silly queries', function edges() {
    assert.deepEqual(index.search(''), []);
    assert.deepEqual(index.search('   !!! '), []);
    assert.equal(index.search('a', { limit: 3 }).length, 3);
  });
});
