import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import styled from 'styled-components';
import { Page, PageHeader, Muted, Badge } from '../../components/Layout.jsx';
import Button from '../../components/Button.jsx';
import Dialog from '../../components/Dialog.jsx';
import Alert from '../../components/Alert.jsx';
import Spinner from '../../components/Spinner.jsx';
import TripForm from './TripForm.jsx';
import MyInvites from '../collab/MyInvites.jsx';
import { fetchTrips, createTrip, selectTrips } from './tripsSlice.js';
import { formatRange, tripTiming } from '../../lib/dates.js';
import { formatMoney } from '../../lib/money.js';
import useDocumentTitle from '../../lib/useDocumentTitle.js';
import { useToast } from '../../app/Announcer.jsx';

const Grid = styled.ul`
  list-style: none;
  padding: 0;
  margin: 0;
  display: grid;
  gap: 16px;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
`;

const TripCard = styled.li`
  background: ${function surface(p) { return p.theme.colors.surface; }};
  border: 1px solid ${function border(p) { return p.theme.colors.borderSubtle; }};
  border-left: 6px solid ${function accent(p) { return p.theme.colors.primary; }};
  border-radius: 12px;
  padding: 16px 20px;
  position: relative;
  h2 { font-size: 20px; margin-bottom: 4px; }
  /* The whole card is clickable through the heading's link. */
  h2 a { color: inherit; text-decoration: none; }
  h2 a::after { content: ''; position: absolute; inset: 0; border-radius: 12px; }
  h2 a:focus-visible { outline: none; }
  &:focus-within { outline: 3px solid ${function focus(p) { return p.theme.colors.focus; }}; outline-offset: 2px; }
  p { margin: 0 0 6px; color: ${function muted(p) { return p.theme.colors.textMuted; }}; }
`;

const ROLE_TEXT = { owner: 'Owner', editor: 'Editor', viewer: 'Viewer' };

export default function TripsPage() {
  useDocumentTitle('My trips');
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const toast = useToast();
  const { items, status, error } = useSelector(selectTrips);
  const [creating, setCreating] = useState(false);

  useEffect(function load() {
    dispatch(fetchTrips());
  }, [dispatch]);

  async function handleCreate(fields) {
    const trip = await dispatch(createTrip(fields)).unwrap();
    setCreating(false);
    toast.show(`"${trip.title}" created`);
    navigate(`/trips/${trip.id}`);
  }

  function closeDialog() {
    setCreating(false);
  }

  return (
    <Page>
      <PageHeader>
        <div>
          <h1>My trips</h1>
          <p>Trips you own or were invited to.</p>
        </div>
        <Button onClick={function open() { setCreating(true); }}>New trip</Button>
      </PageHeader>
      <MyInvites />
      {status === 'loading' && items.length === 0 && <Spinner label="Loading your trips…" />}
      {status === 'error' && <Alert tone="error">{error.message}</Alert>}
      {status === 'ready' && items.length === 0 && (
        <Muted>No trips yet. Create one, then add places to each day or pick them from the places search.</Muted>
      )}
      <Grid>
        {items.map(function card(trip) {
          return (
            <TripCard key={trip.id}>
              <h2><Link to={`/trips/${trip.id}`}>{trip.title}</Link></h2>
              <p>{trip.destination} · {formatRange(trip.startDate, trip.endDate)}</p>
              <p>{tripTiming(trip)} · {trip.memberCount} {trip.memberCount === 1 ? 'person' : 'people'}{trip.budgetMinor ? ` · budget ${formatMoney(trip.budgetMinor, trip.currency)}` : ''}</p>
              <Badge>{ROLE_TEXT[trip.myRole]}</Badge>
            </TripCard>
          );
        })}
      </Grid>
      <Dialog open={creating} title="New trip" onClose={closeDialog} labelledBy="new-trip-title">
        <TripForm initial={{}} submitLabel="Create trip" onSubmit={handleCreate} />
      </Dialog>
    </Page>
  );
}
