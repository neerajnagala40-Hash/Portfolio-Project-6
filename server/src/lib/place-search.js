// Fast place search over the catalogue, in memory (B7).
//
// Two structures, built once at start-up (and updated on add):
//  - hashing: Map(token → Set of ids) and Map(category → Set of ids):
//    "which places contain the word louvre" is an O(1) lookup;
//  - sorted arrays + binary search: every distinct token, and every full
//    name, in sorted order. All tokens that start with "tow" sit next to
//    each other, so lowerBound finds the first in O(log T) and a short scan
//    collects the rest: prefix search ("as you type") without scanning all
//    places.
// Ranking: the whole name starts with the query (3) > a word of the name
// starts with it (2) > only the category matches (1); then alphabetical.
// Multi-word queries need every word to match (AND).

// Lower case, accents removed (é → e), ligatures spelled out (œ → oe),
// punctuation turned into spaces. "Sacré-Cœur!" → "sacre coeur".
export function normalise(text) {
  return String(text)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// First index whose value is >= key in a sorted array of strings. O(log n).
export function lowerBound(sorted, key) {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sorted[mid] < key) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function insertSorted(sorted, value) {
  const at = lowerBound(sorted, value);
  if (sorted[at] !== value) sorted.splice(at, 0, value);
}

// Words people type for a category.
const CATEGORY_WORDS = new Map(Object.entries({
  museum: 'museum', museums: 'museum', gallery: 'museum', art: 'museum',
  food: 'food', eat: 'food', restaurant: 'food', cafe: 'food',
  nature: 'nature', park: 'nature', parks: 'nature', garden: 'nature', gardens: 'nature',
  shopping: 'shopping', shop: 'shopping', shops: 'shopping', market: 'shopping',
  sight: 'sight', sights: 'sight', landmark: 'sight', monument: 'sight',
  nightlife: 'nightlife', bar: 'nightlife', bars: 'nightlife',
  activity: 'activity', activities: 'activity', show: 'activity', tour: 'activity'
}));

export class PlaceSearchIndex {
  constructor(entries = []) {
    this.byId = new Map();
    this.tokens = new Map();
    this.categories = new Map();
    this.sortedTokens = [];
    // Parallel arrays sorted by name key: names[i] belongs to nameIds[i].
    this.names = [];
    this.nameIds = [];
    this.buildBulk(entries);
  }

  // Start-up build: fill the hash maps, then sort each array ONCE:
  // O(n log n). (Calling add() for each entry would splice into the sorted
  // arrays every time: O(n²), measured at 1.4 s for 50 000 places.)
  buildBulk(entries) {
    const pairs = [];
    for (const entry of entries) {
      const stored = this.store(entry);
      if (stored) pairs.push([stored.key, stored.id]);
    }
    this.sortedTokens = [...this.tokens.keys()].sort();
    pairs.sort(function byKey(a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });
    this.names = pairs.map(function key(pair) { return pair[0]; });
    this.nameIds = pairs.map(function id(pair) { return pair[1]; });
  }

  // The hash-map part of indexing one entry; returns null for a duplicate.
  // newTokens collects tokens seen for the first time (add() inserts them).
  store(entry, newTokens = null) {
    const id = String(entry.id);
    if (this.byId.has(id)) return null;
    const key = normalise(entry.name);
    this.byId.set(id, { ...entry, id, key, cityKey: normalise(entry.city || '') });
    for (const token of new Set(key.split(' ').filter(Boolean))) {
      if (!this.tokens.has(token)) {
        this.tokens.set(token, new Set());
        if (newTokens) newTokens.push(token);
      }
      this.tokens.get(token).add(id);
    }
    if (!this.categories.has(entry.category)) this.categories.set(entry.category, new Set());
    this.categories.get(entry.category).add(id);
    return { id, key };
  }

  get size() {
    return this.byId.size;
  }

  // One new place after start-up: binary search for each insertion point,
  // then a splice (O(n) shifting). Fine for a catalogue that grows one
  // place at a time; the bulk build above is for start-up.
  add(entry) {
    const newTokens = [];
    const stored = this.store(entry, newTokens);
    if (!stored) return;
    for (const token of newTokens) insertSorted(this.sortedTokens, token);
    const at = lowerBound(this.names, stored.key);
    this.names.splice(at, 0, stored.key);
    this.nameIds.splice(at, 0, stored.id);
  }

  // Ids of places with a word starting with `prefix`: binary search to the
  // first matching token, then walk while tokens still match.
  idsWithTokenPrefix(prefix) {
    const ids = new Set();
    for (let i = lowerBound(this.sortedTokens, prefix); i < this.sortedTokens.length && this.sortedTokens[i].startsWith(prefix); i += 1) {
      for (const id of this.tokens.get(this.sortedTokens[i])) ids.add(id);
    }
    return ids;
  }

  idsWithNamePrefix(prefix) {
    const ids = new Set();
    for (let i = lowerBound(this.names, prefix); i < this.names.length && this.names[i].startsWith(prefix); i += 1) ids.add(this.nameIds[i]);
    return ids;
  }

  search(query, { city = null, limit = 20 } = {}) {
    const text = normalise(query);
    const words = text.split(' ').filter(Boolean);
    if (words.length === 0) return [];

    let candidates = null;
    const categoryOnly = new Set();
    for (const word of words) {
      const matches = this.idsWithTokenPrefix(word);
      const category = CATEGORY_WORDS.get(word);
      if (category && this.categories.has(category)) {
        for (const id of this.categories.get(category)) {
          if (!matches.has(id)) categoryOnly.add(id);
          matches.add(id);
        }
      }
      // AND across words: keep only ids every word matched. Iterate the
      // smaller set and look up in the larger (hash lookups are O(1)).
      if (candidates === null) {
        candidates = matches;
      } else {
        const [small, large] = candidates.size < matches.size ? [candidates, matches] : [matches, candidates];
        candidates = new Set([...small].filter(function inBoth(id) { return large.has(id); }));
      }
      if (candidates.size === 0) return [];
    }

    const cityKey = city ? normalise(city) : null;
    const namePrefix = this.idsWithNamePrefix(text);
    const results = [];
    for (const id of candidates) {
      const entry = this.byId.get(id);
      if (cityKey && entry.cityKey !== cityKey) continue;
      const score = namePrefix.has(id) ? 3 : categoryOnly.has(id) ? 1 : 2;
      results.push({ entry, score });
    }
    results.sort(function rank(a, b) { return b.score - a.score || (a.entry.key < b.entry.key ? -1 : a.entry.key > b.entry.key ? 1 : 0); });
    return results.slice(0, limit).map(function plain({ entry, score }) {
      const { key, cityKey: ignored, ...rest } = entry;
      return { ...rest, score };
    });
  }
}
