import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import styled from 'styled-components';
import { Page, Muted } from '../../components/Layout.jsx';
import Alert from '../../components/Alert.jsx';
import Spinner from '../../components/Spinner.jsx';
import { http, describeError } from '../../api/http.js';
import { tokenFromHash } from '../../lib/navigation.js';
import { formatDay, formatRange, minutesLabel } from '../../lib/dates.js';
import { CATEGORY_LABELS } from '../../lib/place-fields.js';
import useDocumentTitle from '../../lib/useDocumentTitle.js';

const Days = styled.ol`
  list-style: none;
  padding: 0;
  display: grid;
  gap: 16px;
  @media (min-width: 768px) { grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); }
`;

const Day = styled.li`
  background: ${function surface(p) { return p.theme.colors.surface; }};
  border: 1px solid ${function border(p) { return p.theme.colors.borderSubtle; }};
  border-radius: 12px;
  padding: 16px;
  h2 { font-size: 18px; margin: 0; }
  ol { padding-left: 20px; margin: 8px 0 0; }
  li { padding: 4px 0; }
`;

// Search engines must not index shared trips: the API sends X-Robots-Tag,
// and the page adds the same rule as a <meta> while it is open.
function useNoIndex() {
  useEffect(function addMeta() {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    return function removeMeta() { meta.remove(); };
  }, []);
}

// Public, read-only: the itinerary behind a share link. The token is in
// the fragment (#token=…), which browsers never send to a server, and goes
// to the API in a POST body, which isn't logged.
export default function SharePage() {
  const location = useLocation();
  const token = tokenFromHash(location.hash);
  const [state, setState] = useState({ status: token ? 'loading' : 'error', trip: null, error: token ? null : 'This link is incomplete. Ask for the link again.' });
  useNoIndex();
  useDocumentTitle(state.trip ? `${state.trip.title} (shared)` : 'Shared trip');

  useEffect(function load() {
    if (!token) return undefined;
    let current = true;
    http.post('/share/view', { token }).then(function loaded({ data }) {
      if (current) setState({ status: 'ready', trip: data.trip, error: null });
    }).catch(function failed(error) {
      if (current) setState({ status: 'error', trip: null, error: describeError(error).message });
    });
    return function cancel() { current = false; };
  }, [token]);

  if (state.status === 'loading') return <Page><Spinner label="Loading the shared trip…" /></Page>;
  if (state.status === 'error') {
    return (
      <Page>
        <h1>Shared trip</h1>
        <Alert tone="warning">{state.error}</Alert>
        <p><Link to="/">What is TripWeave?</Link></p>
      </Page>
    );
  }

  const { trip } = state;
  return (
    <Page $wide>
      <h1>{trip.title}</h1>
      <p>{trip.destination} · {formatRange(trip.startDate, trip.endDate)} · planned by {trip.memberCount} {trip.memberCount === 1 ? 'person' : 'people'}</p>
      <Muted>A read-only copy of the plan. It shows the latest version each time it is opened.</Muted>
      <Days>
        {trip.days.map(function day(d, i) {
          return (
            <Day key={d.id} aria-labelledby={`day-${d.id}`}>
              <h2 id={`day-${d.id}`}>Day {i + 1} · {formatDay(d.date)}</h2>
              {d.title && <Muted style={{ margin: '2px 0 0' }}>{d.title}</Muted>}
              {d.places.length === 0 ? <Muted>Nothing planned yet.</Muted> : (
                <ol>
                  {d.places.map(function place(p) {
                    return (
                      <li key={p.id}>
                        <strong>{p.name}</strong>
                        <Muted as="span"> · {CATEGORY_LABELS[p.category] || p.category}{p.durationMinutes ? ` · ${minutesLabel(p.durationMinutes)}` : ''}{p.fixedStart ? ` · at ${p.fixedStart}` : ''}</Muted>
                      </li>
                    );
                  })}
                </ol>
              )}
            </Day>
          );
        })}
      </Days>
      <p><Link to="/">Plan your own trip with TripWeave</Link></p>
    </Page>
  );
}
