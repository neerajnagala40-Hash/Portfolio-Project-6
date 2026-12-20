// npm run bench:search: the hash + binary-search index against a plain
// linear scan, on the real 200 places and on a synthetic 50 000.
// Numbers go into INTERVIEW_GUIDE §7.
import { PlaceSearchIndex, normalise } from '../src/lib/place-search.js';
import { catalogEntries } from '../src/lib/catalog-data.js';
import { readDataset } from '../src/services/catalog.js';

function linearSearch(entries, query) {
  const q = normalise(query);
  return entries.filter(function matches(e) {
    return normalise(e.name).split(' ').some(function word(w) { return w.startsWith(q); });
  });
}

function time(label, fn, runs) {
  fn();
  const start = process.hrtime.bigint();
  for (let i = 0; i < runs; i += 1) fn();
  const micros = Number(process.hrtime.bigint() - start) / 1000 / runs;
  return { label, micros };
}

function bench(entries, queries) {
  const buildStart = process.hrtime.bigint();
  const index = new PlaceSearchIndex(entries);
  const buildMs = Number(process.hrtime.bigint() - buildStart) / 1e6;
  const runs = 200;
  const indexed = time('index', function run() { for (const q of queries) index.search(q, { limit: 20 }); }, runs);
  const linear = time('linear', function run() { for (const q of queries) linearSearch(entries, q); }, runs);
  return { places: entries.length, buildMs: buildMs.toFixed(1), indexMicrosPerQuery: (indexed.micros / queries.length).toFixed(1), linearMicrosPerQuery: (linear.micros / queries.length).toFixed(1), speedup: (linear.micros / indexed.micros).toFixed(0) + '×' };
}

const real = catalogEntries(readDataset()).map(function withId(e, i) { return { ...e, id: `c${i}` }; });
const queries = ['tow', 'mus', 'sacre', 'park', 'gar', 'tokyo', 'pal'];
console.log(bench(real, queries));

const synthetic = [];
for (let i = 0; i < 50_000; i += 1) {
  const base = real[i % real.length];
  synthetic.push({ ...base, id: `s${i}`, name: `${base.name} ${i.toString(36)}` });
}
console.log(bench(synthetic, queries));
