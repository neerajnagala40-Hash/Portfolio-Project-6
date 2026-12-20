// npm run seed: fills a database with demo data so the app can be tried in
// 30 seconds. It wipes the target database first, so it asks before running
// (readline, a core module) and refuses NODE_ENV=production.
// Seeding a remote database (the live demo on Atlas) needs `--remote` AND
// typing the database name back, so a .env pointing at Atlas can't be wiped
// by accident. (Pattern from Projects 4–5.)
import readline from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import config from '../src/config/index.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { registerModels, User, Trip, Day, Place, CatalogPlace } from '../src/models/index.js';
import { syncCatalog } from '../src/services/catalog.js';
import { STEP } from '../src/lib/positions.js';
import { addDays, datesInRange, todayUtc } from '../src/lib/trip-dates.js';
import { toMinutes } from '../src/lib/clock-times.js';
import { fromCatalog } from '../src/lib/place-input.js';

// Public demo logins (shown in the README). The domain is never emailed.
export const DEMO = {
  owner: { name: 'Olivia Owner', email: 'owner@tripweave.demo', password: 'Owner#Demo2026' },
  editor: { name: 'Eli Editor', email: 'editor@tripweave.demo', password: 'Editor#Demo2026' },
  viewer: { name: 'Vera Viewer', email: 'viewer@tripweave.demo', password: 'Viewer#Demo2026' }
};

// Trips start a few weeks from "today", so the demo always looks upcoming.
// days: one list of catalogue names per day, with optional overrides.
const TRIPS = [
  {
    title: 'Paris long weekend', destination: 'Paris, France', city: 'Paris', currency: 'EUR', budgetMinor: 120000,
    startIn: 21, length: 3, members: { editor: 'editor', viewer: 'viewer' },
    days: [
      { title: 'Islands and the Left Bank', places: [['Notre-Dame Cathedral'], ['Sainte-Chapelle', { priority: 1, fixedStart: '10:30' }], ['Musée d\'Orsay', { priority: 1 }], ['Jardin du Luxembourg', { priority: 3 }], ['Café de Flore']] },
      { title: 'Louvre and the big views', places: [['Arc de Triomphe'], ['Louvre Museum', { priority: 1 }], ['Tuileries Garden', { priority: 3 }], ['Eiffel Tower', { priority: 1 }], ['Seine river cruise', { priority: 2 }]] },
      { title: 'Montmartre', places: [['Sacré-Cœur Basilica'], ['Place du Tertre, Montmartre'], ['Palais Garnier'], ['Galeries Lafayette', { priority: 3 }]] }
    ]
  },
  {
    title: 'Delhi food and heritage', destination: 'Delhi, India', city: 'Delhi', currency: 'INR', budgetMinor: 2500000,
    startIn: 45, length: 2, members: { editor: 'editor' },
    days: [
      { title: 'Old Delhi', places: [['Red Fort', { priority: 1 }], ['Jama Masjid'], ['Paranthe Wali Gali'], ['Chandni Chowk'], ['Karim\'s', { priority: 1 }]] },
      { title: 'New Delhi and Mehrauli', places: [['Humayun\'s Tomb', { priority: 1 }], ['Lodhi Garden'], ['India Gate'], ['Qutub Minar', { priority: 1 }], ['Hauz Khas Village', { priority: 3 }]] }
    ]
  }
];

function isLocal(uri) {
  return /^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(uri);
}

function databaseName(uri) {
  const match = uri.match(/\/([^/?]+)(\?|$)/);
  return match ? match[1] : '';
}

async function confirm() {
  if (config.isProduction) {
    console.error('Refusing to seed: NODE_ENV is production.');
    return false;
  }
  const remote = !isLocal(config.mongoUri);
  if (remote && !process.argv.includes('--remote')) {
    console.error('Refusing to seed a remote database. Use `npm run seed -- --remote` if you really mean it.');
    return false;
  }
  if (process.argv.includes('--yes') && !remote) return true;
  const rl = readline.createInterface({ input: stdin, output: stdout });
  try {
    const name = databaseName(config.mongoUri);
    if (remote) {
      const typed = await rl.question(`This will WIPE the remote database "${name}". Type its name to continue: `);
      return typed.trim() === name;
    }
    const answer = await rl.question(`This will wipe ${name}. Continue? (y/N) `);
    return answer.trim().toLowerCase() === 'y';
  } finally {
    rl.close();
  }
}

// Wipes and fills the connected database. Exported for the test.
export async function seed({ now = Date.now() } = {}) {
  registerModels();
  await Promise.all((await mongoose.connection.db.collections()).map(function empty(c) { return c.deleteMany({}); }));
  await Promise.all(Object.values(mongoose.models).map(function sync(model) { return model.syncIndexes(); }));
  await syncCatalog();

  // create() one by one: the password hook hashes each.
  const people = {
    owner: await User.create(DEMO.owner),
    editor: await User.create(DEMO.editor),
    viewer: await User.create(DEMO.viewer)
  };

  const counts = { users: 3, trips: 0, days: 0, places: 0, catalog: await CatalogPlace.countDocuments() };
  for (const spec of TRIPS) {
    const startDate = addDays(todayUtc(now), spec.startIn);
    const endDate = addDays(startDate, spec.length - 1);
    const members = [{ user: people.owner._id, role: 'owner' }];
    for (const [key, role] of Object.entries(spec.members)) members.push({ user: people[key]._id, role });
    const trip = await Trip.create({ title: spec.title, destination: spec.destination, startDate, endDate, currency: spec.currency, budgetMinor: spec.budgetMinor, createdBy: people.owner._id, members });
    const days = await Day.insertMany(datesInRange(startDate, endDate).map(function day(date, i) {
      return { trip: trip._id, date, title: spec.days[i] ? spec.days[i].title : '' };
    }));
    const catalog = new Map((await CatalogPlace.find({ city: spec.city }).lean()).map(function entry(e) { return [e.name, e]; }));
    const places = [];
    spec.days.forEach(function addDay(daySpec, dayIndex) {
      daySpec.places.forEach(function addPlace([name, extra = {}], i) {
        const entry = catalog.get(name);
        if (!entry) throw new Error(`Seed: "${name}" is not in the ${spec.city} catalogue`);
        const { fixedStart, ...rest } = extra;
        places.push({
          ...fromCatalog(entry), ...rest,
          fixedStartMinute: fixedStart ? toMinutes(fixedStart) : null,
          trip: trip._id, day: days[dayIndex]._id, position: (i + 1) * STEP,
          createdBy: i % 2 === 0 ? people.owner._id : people.editor._id
        });
      });
    });
    await Place.insertMany(places);
    counts.trips += 1;
    counts.days += days.length;
    counts.places += places.length;
  }
  return counts;
}

async function main() {
  if (!(await confirm())) {
    console.log('Nothing changed.');
    process.exitCode = 1;
    return;
  }
  await connectDatabase();
  try {
    const counts = await seed();
    console.log(`Seeded ${databaseName(config.mongoUri)}:`, counts);
    console.log('Demo logins (password in brackets):');
    for (const person of Object.values(DEMO)) console.log(`  ${person.email} (${person.password})`);
  } finally {
    await disconnectDatabase();
  }
}

// fileURLToPath, not a string compare: import.meta.url encodes spaces as %20,
// and this project's folder has spaces.
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch(function onError(error) {
    console.error('Seeding failed:', error.message);
    process.exit(1);
  });
}
