// Writes docs/postman/TripWeave.postman_collection.json (Postman v2.1).
// Generated from code (adapted from Project 5) so the JSON stays valid and a
// unit test can check every request against the OpenAPI spec, which is
// itself checked against Express's routes. Run `npm run postman` after
// changing it. Test scripts use named functions (project rule).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function tests(lines) {
  return [{ listen: 'test', script: { type: 'text/javascript', exec: lines } }];
}

function status(code) {
  return `pm.test('Status is ${code}', function statusIs${code}() { pm.response.to.have.status(${code}); });`;
}

function save(variable, expression) {
  return `if (pm.response.code < 300) pm.collectionVariables.set('${variable}', ${expression});`;
}

function check(name, fnName, body) {
  return `pm.test('${name}', function ${fnName}() { ${body} });`;
}

function url(raw) {
  const [pathPart, queryPart] = raw.split('?');
  const result = { raw: `{{baseUrl}}${raw}`, host: ['{{baseUrl}}'], path: pathPart.split('/').filter(Boolean) };
  if (queryPart) {
    result.query = queryPart.split('&').map(function toParam(pair) {
      const [key, value = ''] = pair.split('=');
      return { key, value };
    });
  }
  return result;
}

function request(name, method, raw, { body, auth = true, test = [], description, clientHeader = false } = {}) {
  const item = { name, request: { method, header: [], url: url(raw) } };
  if (description) item.request.description = description;
  item.request.auth = auth
    ? { type: 'bearer', bearer: [{ key: 'token', value: '{{token}}', type: 'string' }] }
    : { type: 'noauth' };
  // Refresh and logout need this header (the API's CSRF guard).
  if (clientHeader) item.request.header.push({ key: 'X-TripWeave-Client', value: '1' });
  if (body) {
    item.request.header.push({ key: 'Content-Type', value: 'application/json' });
    item.request.body = { mode: 'raw', raw: JSON.stringify(body, null, 2), options: { raw: { language: 'json' } } };
  }
  if (test.length) item.event = tests(test);
  return item;
}

const sumsToZero = check('Balances sum to zero', 'zeroSum', "const total = pm.response.json().balances.reduce(function add(acc, b) { return acc + b.netMinor; }, 0); pm.expect(total).to.eql(0);");

export const collection = {
  info: {
    name: 'TripWeave API',
    description: 'The main flows of the TripWeave REST API, with tests. Run the folders in order (the Collection Runner works): "Log in (demo owner)" stores the token, and later requests store the ids they need. Set `baseUrl` to http://localhost:4000 (after `npm run seed`) or the live API. Live updates use Socket.io and are not part of this collection. Money is always in integer minor units (cents, paise).',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json'
  },
  variable: [
    { key: 'baseUrl', value: 'http://localhost:4000' },
    { key: 'token', value: '' },
    { key: 'meId', value: '' },
    { key: 'editorId', value: '' },
    { key: 'tripId', value: '' },
    { key: 'dayId', value: '' },
    { key: 'otherDayId', value: '' },
    { key: 'placeId', value: '' },
    { key: 'expenseId', value: '' },
    { key: 'shareToken', value: '' }
  ],
  item: [
    {
      name: 'Auth',
      item: [
        request('Register a new user', 'POST', '/api/auth/register', {
          auth: false,
          body: { name: 'Postman Tester', email: '{{$randomEmail}}', password: 'postman-pass-123' },
          test: [status(201), check('Password is never returned', 'noPassword', "pm.expect(pm.response.text()).to.not.include('postman-pass-123');")]
        }),
        request('Log in with a wrong password (401)', 'POST', '/api/auth/login', {
          auth: false,
          body: { email: 'owner@tripweave.demo', password: 'wrong-password' },
          test: [status(401), check('Same message for every failure', 'generic', "pm.expect(pm.response.json().error.message).to.eql('Invalid email or password');")]
        }),
        request('Log in (demo owner)', 'POST', '/api/auth/login', {
          auth: false,
          body: { email: 'owner@tripweave.demo', password: 'Owner#Demo2026' },
          test: [
            status(200),
            check('Returns an access token', 'hasToken', "pm.expect(pm.response.json().accessToken).to.be.a('string');"),
            check('Sets the refresh cookie as httpOnly', 'cookie', "pm.expect(pm.response.headers.get('Set-Cookie') || '').to.include('HttpOnly');"),
            save('token', 'pm.response.json().accessToken'),
            save('meId', 'pm.response.json().user.id')
          ]
        }),
        request('Refresh the access token (cookie)', 'POST', '/api/auth/refresh', {
          auth: false, clientHeader: true,
          description: 'Uses the httpOnly refresh cookie Postman stored at login. The refresh token rotates on every use.',
          test: [status(200), save('token', 'pm.response.json().accessToken')]
        }),
        request('Refresh without the client header (403)', 'POST', '/api/auth/refresh', { auth: false, test: [status(403)] }),
        request('My profile', 'GET', '/api/me', { test: [status(200), check('Is the demo owner', 'owner', "pm.expect(pm.response.json().user.email).to.eql('owner@tripweave.demo');")] })
      ]
    },
    {
      name: 'Trips and itinerary',
      item: [
        request('My trips', 'GET', '/api/trips', { test: [status(200), check('Sorted by start date', 'sorted', "const dates = pm.response.json().trips.map(function d(t) { return t.startDate; }); pm.expect(dates).to.eql(dates.slice().sort());"), save('tripId', 'pm.response.json().trips[0].id')] }),
        request('One trip with days and places', 'GET', '/api/trips/{{tripId}}', {
          test: [
            status(200),
            check('Every place sits in one of the trip days', 'placesInDays', "const trip = pm.response.json().trip; const ids = trip.days.map(function id(d) { return d.id; }); trip.days.forEach(function each(d) { d.places.forEach(function p(place) { pm.expect(ids).to.include(place.day); }); });"),
            save('dayId', 'pm.response.json().trip.days[0].id'),
            save('otherDayId', 'pm.response.json().trip.days[1].id'),
            save('editorId', "(pm.response.json().trip.members.find(function editor(m) { return m.role === 'editor'; }) || { user: {} }).user.id")
          ]
        }),
        request('Add a place typed by hand', 'POST', '/api/days/{{dayId}}/places', { body: { name: 'Postman picnic', category: 'food', durationMinutes: 60, costMinor: 1500, location: { lat: 48.8566, lng: 2.3522 } }, test: [status(201), save('placeId', 'pm.response.json().place.id')] }),
        request('Edit it with a stale version (409)', 'PATCH', '/api/places/{{placeId}}', { body: { notes: 'stale', version: 99 }, test: [status(409), check('Sends the current copy', 'current', "pm.expect(pm.response.json().error.details.current).to.have.property('version');")] }),
        request('Invalid edit (400)', 'PATCH', '/api/places/{{placeId}}', { body: { priority: 7 }, test: [status(400), check('Names the bad field', 'field', "pm.expect(pm.response.json().error.details[0].field).to.eql('priority');")] }),
        request('Move it to the top of day 2', 'POST', '/api/places/{{placeId}}/move', { body: { dayId: '{{otherDayId}}', index: 0 }, test: [status(200), check('Now on the other day', 'moved', "pm.expect(pm.response.json().place.day).to.eql(pm.collectionVariables.get('otherDayId'));")] })
      ]
    },
    {
      name: 'Planning (algorithms)',
      item: [
        request('Route preview for day 1', 'GET', '/api/days/{{dayId}}/route', { test: [status(200), check('Never longer than the current order', 'shorter', "const r = pm.response.json().route; pm.expect(r.distanceMeters).to.be.at.most(r.originalDistanceMeters);")] }),
        request('Schedule for day 1', 'GET', '/api/days/{{dayId}}/schedule', { test: [status(200), check('No two visits overlap (HH:MM compares as text)', 'noOverlap', "const items = pm.response.json().schedule.items; for (let i = 1; i < items.length; i += 1) pm.expect(items[i].start >= items[i - 1].end).to.eql(true);")] }),
        request('Search the catalogue (accents ignored)', 'GET', '/api/catalog/search?q=pantheon&limit=5', { test: [status(200), check('Finds the Panthéon', 'pantheon', "pm.expect(pm.response.json().places.map(function n(p) { return p.name; }).join(' ')).to.include('Panth');")] }),
        request('Search without text (400)', 'GET', '/api/catalog/search?q=', { test: [status(400)] })
      ]
    },
    {
      name: 'Money',
      item: [
        request('Expenses with totals', 'GET', '/api/trips/{{tripId}}/expenses', { test: [status(200), check('Totals add up', 'totals', "const body = pm.response.json(); const sum = body.expenses.reduce(function add(acc, e) { return acc + e.amountMinor; }, 0); pm.expect(body.summary.totalMinor).to.eql(sum);")] }),
        request('Record €100 split three ways', 'POST', '/api/trips/{{tripId}}/expenses', {
          body: { description: 'Postman taxi', amountMinor: 10000, category: 'transport', date: '2030-01-01', paidBy: '{{meId}}', split: { mode: 'equal', participants: [{ user: '{{meId}}' }, { user: '{{editorId}}' }] } },
          description: 'The date must fall inside the trip only for the UI; the API accepts any valid date. Two people: 5000 each.',
          test: [status(201), check('Shares sum to the total', 'sharesSum', "const e = pm.response.json().expense; pm.expect(e.shares.reduce(function add(acc, s) { return acc + s.amountMinor; }, 0)).to.eql(e.amountMinor);"), sumsToZero, save('expenseId', 'pm.response.json().expense.id')]
        }),
        request('Exact amounts that don\'t add up (400)', 'POST', '/api/trips/{{tripId}}/expenses', {
          body: { description: 'Bad split', amountMinor: 1000, date: '2030-01-01', paidBy: '{{meId}}', split: { mode: 'exact', participants: [{ user: '{{meId}}', amountMinor: 400 }] } },
          test: [status(400)]
        }),
        request('Balances and settle-up', 'GET', '/api/trips/{{tripId}}/balances', { test: [status(200), sumsToZero, check('At most n − 1 payments', 'fewPayments', "const body = pm.response.json(); const owing = body.balances.filter(function nonZero(b) { return b.netMinor !== 0; }).length; pm.expect(body.suggestions.length).to.be.at.most(Math.max(owing - 1, 0));")] }),
        request('Delete the Postman expense', 'DELETE', '/api/expenses/{{expenseId}}', { test: [status(200), sumsToZero] })
      ]
    },
    {
      name: 'Sharing and people',
      item: [
        request('Create a public link', 'POST', '/api/trips/{{tripId}}/share', { test: [status(201), save('shareToken', "pm.response.json().share.url.split('#token=')[1]")] }),
        request('Open it without logging in', 'POST', '/api/share/view', { auth: false, body: { token: '{{shareToken}}' }, test: [status(200), check('No emails or money', 'private', "pm.expect(pm.response.text()).to.not.include('@'); pm.expect(pm.response.json().trip).to.not.have.property('members');"), check('Not indexed', 'noindex', "pm.expect(pm.response.headers.get('X-Robots-Tag')).to.include('noindex');")] }),
        request('Turn the link off', 'DELETE', '/api/trips/{{tripId}}/share', { test: [status(204)] }),
        request('The old link is dead (404)', 'POST', '/api/share/view', { auth: false, body: { token: '{{shareToken}}' }, test: [status(404)] }),
        request('Invite someone (demo address: link only)', 'POST', '/api/trips/{{tripId}}/invites', { body: { email: 'friend@tripweave.demo', role: 'viewer' }, test: [check('Created (201)', 'created', 'pm.expect(pm.response.code).to.eql(201);'), check('Not emailed, link returned', 'link', "const body = pm.response.json(); pm.expect(body.emailed).to.eql(false); pm.expect(body.inviteUrl).to.include('#token=');")] }),
        request('Activity, newest first', 'GET', '/api/trips/{{tripId}}/activity?limit=10', { test: [status(200), check('Logged the Postman changes', 'logged', "pm.expect(pm.response.text()).to.include('Postman');")] })
      ]
    },
    {
      name: 'Clean-up and security',
      item: [
        request('Remove the Postman place', 'DELETE', '/api/places/{{placeId}}', { test: [status(204)] }),
        request('Unknown trip (404, not 403)', 'GET', '/api/trips/000000000000000000000000', { test: [status(404)] }),
        request('Without a token (401)', 'GET', '/api/trips', { auth: false, test: [status(401)] }),
        request('Log out', 'POST', '/api/auth/logout', { auth: false, clientHeader: true, test: [status(204)] })
      ]
    }
  ]
};

// Every request as "METHOD /path/{param}" (Postman's {{var}} → {param},
// query removed), so the unit test can compare it with the OpenAPI spec.
export function collectionRoutes(source = collection) {
  const routes = [];
  for (const folder of source.item) {
    for (const item of folder.item) {
      const raw = item.request.url.raw.replace('{{baseUrl}}/api', '').split('?')[0];
      const templated = raw.replace(/\/\{\{[^}]+\}\}/g, '/{param}').replace(/\/[a-f\d]{24}(?=\/|$)/g, '/{param}');
      routes.push(`${item.request.method} ${templated}`);
    }
  }
  return routes;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const target = path.resolve('docs/postman/TripWeave.postman_collection.json');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, JSON.stringify(collection, null, 2) + '\n');
  console.log(`Wrote ${path.relative(process.cwd(), target)}`);
}
