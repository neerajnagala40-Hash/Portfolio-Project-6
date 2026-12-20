import { useEffect, useRef, useState, useTransition } from 'react';
import { useDispatch } from 'react-redux';
import styled from 'styled-components';
import Button from '../../components/Button.jsx';
import Alert from '../../components/Alert.jsx';
import { Input, Select } from '../../components/Field.jsx';
import { Badge, Muted } from '../../components/Layout.jsx';
import { http, describeError } from '../../api/http.js';
import { addPlace } from './itinerarySlice.js';
import { CATEGORY_LABELS } from '../../lib/place-fields.js';
import { minutesLabel } from '../../lib/dates.js';
import { useAnnounce, useToast } from '../../app/Announcer.jsx';

const Panel = styled.section`
  background: ${function surface(p) { return p.theme.colors.surface; }};
  border: 1px solid ${function border(p) { return p.theme.colors.borderSubtle; }};
  border-radius: 12px;
  padding: 16px;
  h2 { font-size: 18px; }
  label { font-weight: 600; display: block; margin-bottom: 4px; }
  ul { list-style: none; padding: 0; margin: 12px 0 0; }
  li { padding: 10px 0; border-top: 1px solid ${function line(p) { return p.theme.colors.borderSubtle; }}; }
  li strong { display: block; }
  li p { margin: 2px 0 6px; font-size: 14px; color: ${function muted(p) { return p.theme.colors.textMuted; }}; }
`;

// Search as you type over the catalogue (the server's hash map + binary
// search index answers in microseconds). Requests are debounced by 200 ms,
// and an answer to an older query is dropped if a newer one was sent.
export default function SearchPanel({ destination, days, canEdit }) {
  const dispatch = useDispatch();
  const toast = useToast();
  const announce = useAnnounce();
  const [cities, setCities] = useState([]);
  const [city, setCity] = useState('');
  const [query, setQuery] = useState('');
  const [result, setResult] = useState({ places: [], meta: null, error: null });
  const [dayId, setDayId] = useState(days[0] ? days[0].id : '');
  const [isPending, startTransition] = useTransition();
  const latest = useRef(0);

  useEffect(function loadCities() {
    http.get('/catalog/cities').then(function loaded(response) {
      const list = response.data.cities;
      setCities(list);
      // Preselect the trip's city when the catalogue has it.
      const match = list.find(function same(c) { return destination.toLowerCase().includes(c.city.toLowerCase()); });
      if (match) setCity(match.city);
    }).catch(function ignore() { setCities([]); });
  }, [destination]);

  useEffect(function keepDay() {
    if (!days.some(function exists(d) { return d.id === dayId; }) && days[0]) setDayId(days[0].id);
  }, [days, dayId]);

  useEffect(function search() {
    const q = query.trim();
    if (q.length === 0) {
      setResult({ places: [], meta: null, error: null });
      return undefined;
    }
    const ticket = ++latest.current;
    const timer = setTimeout(function send() {
      http.get('/catalog/search', { params: { q, city: city || undefined, limit: 8 } })
        .then(function found(response) {
          if (ticket !== latest.current) return;
          // A transition: typing stays responsive while the list re-renders.
          startTransition(function show() { setResult({ ...response.data, error: null }); });
          announce(`${response.data.meta.count} places found`);
        })
        .catch(function failed(error) { if (ticket === latest.current) setResult({ places: [], meta: null, error: describeError(error) }); });
    }, 200);
    return function cancel() { clearTimeout(timer); };
  }, [query, city, announce]);

  async function handleAdd(place) {
    try {
      await dispatch(addPlace({ dayId, fields: { catalogPlaceId: place.id } })).unwrap();
      const day = days.find(function same(d) { return d.id === dayId; });
      toast.show(`${place.name} added to ${day ? day.label : 'the day'}`);
    } catch (problem) {
      toast.show(problem.message, 'error');
    }
  }

  return (
    <Panel aria-labelledby="search-heading">
      <h2 id="search-heading">Find places</h2>
      <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)' }}>
        <div>
          <label htmlFor="search-city">City</label>
          <Select id="search-city" value={city} onChange={function pick(event) { setCity(event.target.value); }}>
            <option value="">All cities</option>
            {cities.map(function option(c) { return <option key={c.city} value={c.city}>{c.city} ({c.places})</option>; })}
          </Select>
        </div>
        {canEdit && (
          <div>
            <label htmlFor="search-day">Add to</label>
            <Select id="search-day" value={dayId} onChange={function pick(event) { setDayId(event.target.value); }}>
              {days.map(function option(d) { return <option key={d.id} value={d.id}>{d.label}</option>; })}
            </Select>
          </div>
        )}
      </div>
      <label htmlFor="search-query" style={{ marginTop: 8 }}>Name or kind of place</label>
      <Input id="search-query" type="search" value={query} placeholder="louvre, museum, cafe…" autoComplete="off" onChange={function type(event) { setQuery(event.target.value); }} />
      {result.error && <Alert tone="error">{result.error.message}</Alert>}
      {result.meta && (
        <Muted style={{ marginTop: 8, fontSize: 14 }} aria-busy={isPending}>
          {result.meta.count} of {result.meta.searchedPlaces} places in {result.meta.microseconds} µs
        </Muted>
      )}
      <ul>
        {result.places.map(function item(place) {
          return (
            <li key={place.id}>
              <strong>{place.name}</strong>
              <p>{place.city} · <Badge $bg={`var(--cat-${place.category}-bg)`} $fg={`var(--cat-${place.category}-fg)`}>{CATEGORY_LABELS[place.category]}</Badge> · {minutesLabel(place.durationMinutes)}{place.openingHours ? ` · ${place.openingHours.open}–${place.openingHours.close}` : ''}</p>
              {canEdit && <Button $variant="secondary" $size="sm" onClick={function add() { handleAdd(place); }} aria-label={`Add ${place.name}`}>Add</Button>}
            </li>
          );
        })}
      </ul>
      {query.trim() && result.meta && result.meta.count === 0 && <Muted>No matches. Try a shorter word, or add the place by hand.</Muted>}
    </Panel>
  );
}
