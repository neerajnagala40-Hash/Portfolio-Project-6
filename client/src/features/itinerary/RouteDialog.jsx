import { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import styled from 'styled-components';
import Dialog from '../../components/Dialog.jsx';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';
import Spinner from '../../components/Spinner.jsx';
import { Row, Muted } from '../../components/Layout.jsx';
import { http, describeError } from '../../api/http.js';
import { applyRoute } from './itinerarySlice.js';
import { formatDistance } from '../../lib/money.js';
import { useAnnounce, useToast } from '../../app/Announcer.jsx';

const Steps = styled.ol`
  padding-left: 24px;
  li { margin-bottom: 6px; }
  small { color: ${function muted(p) { return p.theme.colors.textMuted; }}; }
`;

// Preview the shortest order for a day (anyone), apply it (editors). The
// server computes the order both times; the client never sends one.
export default function RouteDialog({ open, onClose, day, places, canEdit }) {
  const dispatch = useDispatch();
  const toast = useToast();
  const announce = useAnnounce();
  const [state, setState] = useState({ status: 'idle', route: null, error: null });
  const [endPlaceId, setEndPlaceId] = useState('');

  useEffect(function load() {
    if (!open) return undefined;
    let cancelled = false;
    setState({ status: 'loading', route: null, error: null });
    http.get(`/days/${day.id}/route`, { params: endPlaceId ? { endPlaceId } : {} })
      .then(function loaded(response) { if (!cancelled) setState({ status: 'ready', route: response.data.route, error: null }); })
      .catch(function failed(error) { if (!cancelled) setState({ status: 'error', route: null, error: describeError(error) }); });
    return function cancel() { cancelled = true; };
  }, [open, day.id, endPlaceId]);

  const names = new Map(places.map(function entry(p) { return [p.id, p.name]; }));

  async function handleApply() {
    try {
      const result = await dispatch(applyRoute({ dayId: day.id, endPlaceId: endPlaceId || undefined })).unwrap();
      const message = result.route.changed ? `Route applied: ${formatDistance(result.route.distanceMeters)} instead of ${formatDistance(result.route.originalDistanceMeters)}` : 'Your order was already the shortest we found';
      toast.show(message);
      announce(message);
      onClose();
    } catch (problem) {
      toast.show(problem.message, 'error');
    }
  }

  const { route } = state;
  return (
    <Dialog open={open} title="Shortest route" onClose={onClose} labelledBy="route-title">
      <Muted>The first place stays first (your hotel, say). Distances are straight-line hops between nearby places, not street directions.</Muted>
      <label style={{ display: 'block', marginBottom: 12 }}>
        <strong>Finish at </strong>
        <select value={endPlaceId} onChange={function pick(event) { setEndPlaceId(event.target.value); }} style={{ minHeight: 36, borderRadius: 8 }}>
          <option value="">anywhere</option>
          {places.slice(1).filter(function located(p) { return p.location; }).map(function option(p) { return <option key={p.id} value={p.id}>{p.name}</option>; })}
        </select>
      </label>
      {state.status === 'loading' && <Spinner label="Working out the route…" />}
      {state.status === 'error' && <Alert tone="error">{state.error.message}</Alert>}
      {route && (
        <>
          {route.order.length < 3 ? (
            <Alert tone="info">Add at least three places with coordinates to optimise the route.</Alert>
          ) : (
            <Alert tone={route.changed ? 'success' : 'info'}>
              {route.changed
                ? `${formatDistance(route.distanceMeters)} instead of ${formatDistance(route.originalDistanceMeters)}: ${formatDistance(route.savedMeters)} less.`
                : `Your order (${formatDistance(route.distanceMeters)}) is already the shortest we found.`}
            </Alert>
          )}
          <Steps>
            {route.order.map(function step(id, i) {
              return <li key={id}>{names.get(id)}{i > 0 && <small> · {formatDistance(route.legsMeters[i - 1])} from the previous stop</small>}</li>;
            })}
          </Steps>
          {route.unplaced.length > 0 && <Muted>Kept at the end (no coordinates): {route.unplaced.map(function name(id) { return names.get(id); }).join(', ')}.</Muted>}
          <Muted><small>Method: {route.method}.</small></Muted>
          <Row style={{ justifyContent: 'flex-end' }}>
            <Button $variant="secondary" onClick={onClose}>Close</Button>
            {canEdit && route.changed && <Button onClick={handleApply}>Use this order</Button>}
          </Row>
        </>
      )}
    </Dialog>
  );
}
