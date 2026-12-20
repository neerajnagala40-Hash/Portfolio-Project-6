import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import styled from 'styled-components';
import { Page, PageHeader, Badge, Row } from '../../components/Layout.jsx';
import Button from '../../components/Button.jsx';
import Alert from '../../components/Alert.jsx';
import Spinner from '../../components/Spinner.jsx';
import Dialog from '../../components/Dialog.jsx';
import Avatar from '../../components/Avatar.jsx';
import useConfirm from '../../components/useConfirm.jsx';
import DayCard from './DayCard.jsx';
import PlaceDialog from './PlaceDialog.jsx';
import DayDialog from './DayDialog.jsx';
import RouteDialog from './RouteDialog.jsx';
import ScheduleDialog from './ScheduleDialog.jsx';
import SearchPanel from './SearchPanel.jsx';
import TripForm from '../trips/TripForm.jsx';
import {
  fetchTrip, updateTrip, movePlace, removePlace, placeMovedLocally, tripClosed,
  selectItinerary, selectDays, selectPlacesByDay
} from './itinerarySlice.js';
import { deleteTrip, tripSummaryChanged } from '../trips/tripsSlice.js';
import { positionAt } from '../../lib/positions.js';
import { dropIndex, isNoOp } from './drag.js';
import { formatDay, formatRange, tripTiming } from '../../lib/dates.js';
import { formatMoney } from '../../lib/money.js';
import { hasPermission } from '../../lib/navigation.js';
import useDocumentTitle from '../../lib/useDocumentTitle.js';
import { useAnnounce, useToast } from '../../app/Announcer.jsx';

const Layout = styled.div`
  display: grid;
  gap: 20px;
  @media (min-width: 1024px) { grid-template-columns: minmax(0, 1fr) 340px; align-items: start; }
  aside { display: grid; gap: 16px; }
  @media (min-width: 1024px) { aside { position: sticky; top: 72px; } }
`;

const Days = styled.div`
  display: grid;
  gap: 16px;
  @media (min-width: 768px) { grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); }
`;

const Members = styled.section`
  background: ${function surface(p) { return p.theme.colors.surface; }};
  border: 1px solid ${function border(p) { return p.theme.colors.borderSubtle; }};
  border-radius: 12px;
  padding: 16px;
  h2 { font-size: 18px; }
  ul { list-style: none; padding: 0; margin: 0; }
  li { display: flex; align-items: center; gap: 8px; padding: 4px 0; }
  li span.name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
`;

const ROLE_TEXT = { owner: 'Owner', editor: 'Editor', viewer: 'Viewer' };

export default function TripPage() {
  const { tripId } = useParams();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const toast = useToast();
  const announce = useAnnounce();
  const [confirmDialog, confirm] = useConfirm();
  const { status, error, trip } = useSelector(selectItinerary);
  const days = useSelector(selectDays);
  const placesByDay = useSelector(selectPlacesByDay);
  useDocumentTitle(trip ? trip.title : 'Trip');

  const [placeDialog, setPlaceDialog] = useState(null);
  const [editingDay, setEditingDay] = useState(null);
  const [routeDay, setRouteDay] = useState(null);
  const [scheduleDay, setScheduleDay] = useState(null);
  const [editingTrip, setEditingTrip] = useState(false);
  const [dragging, setDragging] = useState(null);

  useEffect(function load() {
    dispatch(fetchTrip(tripId));
    return function leave() { dispatch(tripClosed()); };
  }, [dispatch, tripId]);

  const canEdit = Boolean(trip) && hasPermission(trip.permissions, 'itinerary.edit');
  const canUpdate = Boolean(trip) && hasPermission(trip.permissions, 'trip.update');
  const canDelete = Boolean(trip) && hasPermission(trip.permissions, 'trip.delete');
  const currency = trip ? trip.currency : 'INR';

  // Labels for "Move to…" and "Add to": computed once per days change.
  const dayOptions = useMemo(function labels() {
    return days.map(function option(day, i) { return { id: day.id, label: `Day ${i + 1} (${formatDay(day.date)})` }; });
  }, [days]);

  const totalCost = useMemo(function sum() {
    let total = 0;
    for (const list of placesByDay.values()) for (const place of list) total += place.costMinor || 0;
    return total;
  }, [placesByDay]);

  // Move a place: optimistic first (the list moves at once), then the
  // server. If the server refuses, the trip is reloaded from the server, the
  // source of truth.
  const handleMove = useCallback(async function move(placeId, dayId, requestedIndex) {
    const target = (placesByDay.get(dayId) || []).filter(function others(p) { return p.id !== placeId; });
    const index = Math.max(0, Math.min(requestedIndex, target.length));
    dispatch(placeMovedLocally({ placeId, dayId, position: positionAt(target, index) }));
    try {
      const result = await dispatch(movePlace({ placeId, dayId, index })).unwrap();
      const label = dayOptions.find(function same(d) { return d.id === dayId; });
      announce(`${result.place.name} moved to ${label ? label.label : 'the day'}, position ${index + 1} of ${target.length + 1}`);
    } catch (problem) {
      toast.show(problem.message, 'error');
      dispatch(fetchTrip(tripId));
    }
  }, [placesByDay, dayOptions, dispatch, announce, toast, tripId]);

  const handleRemove = useCallback(async function remove(place) {
    const yes = await confirm({ title: 'Remove place?', message: `Remove ${place.name} from the itinerary?`, confirmLabel: 'Remove', danger: true });
    if (!yes) return;
    try {
      await dispatch(removePlace(place.id)).unwrap();
      toast.show(`${place.name} removed`);
    } catch (problem) {
      toast.show(problem.message, 'error');
    }
  }, [confirm, dispatch, toast]);

  const handleAddPlace = useCallback(function add(dayId) { setPlaceDialog({ dayId, place: null }); }, []);
  const handleEditPlace = useCallback(function edit(place) { setPlaceDialog({ dayId: place.day, place }); }, []);
  const closePlaceDialog = useCallback(function close() { setPlaceDialog(null); }, []);
  const closeDayDialog = useCallback(function close() { setEditingDay(null); }, []);
  const closeRoute = useCallback(function close() { setRouteDay(null); }, []);
  const closeSchedule = useCallback(function close() { setScheduleDay(null); }, []);
  const closeTripForm = useCallback(function close() { setEditingTrip(false); }, []);

  // The native HTML5 drag API: the data travels in component state (a drag
  // from another tab or app carries no place, so it's ignored).
  const drag = useMemo(function controller() {
    return {
      current: dragging,
      start: function start(event, placeId) {
        let place = null;
        for (const list of placesByDay.values()) place = place || list.find(function same(p) { return p.id === placeId; });
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', place ? place.name : '');
        setDragging({ placeId, dayId: place ? place.day : null });
      },
      end: function end() { setDragging(null); },
      drop: function drop(dayId, targetIndex) {
        if (!dragging) return;
        const places = placesByDay.get(dayId) || [];
        const sameDay = dragging.dayId === dayId;
        const index = dropIndex({ places, draggedId: dragging.placeId, targetIndex, sameDay });
        setDragging(null);
        if (isNoOp({ places, draggedId: dragging.placeId, index, sameDay })) return;
        handleMove(dragging.placeId, dayId, index);
      }
    };
  }, [dragging, placesByDay, handleMove]);

  async function handleUpdateTrip(fields) {
    const updated = await dispatch(updateTrip({ tripId, fields })).unwrap();
    dispatch(tripSummaryChanged(updated));
    setEditingTrip(false);
    toast.show('Trip saved');
  }

  async function handleDeleteTrip() {
    const yes = await confirm({ title: 'Delete this trip?', message: `“${trip.title}” and everything in it will be deleted for every member. This can’t be undone.`, confirmLabel: 'Delete trip', danger: true });
    if (!yes) return;
    try {
      await dispatch(deleteTrip(tripId)).unwrap();
      toast.show('Trip deleted');
      navigate('/trips');
    } catch (problem) {
      toast.show(problem.message, 'error');
    }
  }

  if (status === 'error') {
    return <Page><Alert tone="error">{error.status === 404 ? 'This trip doesn’t exist, or you’re not a member of it.' : error.message}</Alert></Page>;
  }
  if (!trip) return <Page><Spinner label="Loading the trip…" /></Page>;

  return (
    <Page $wide>
      <PageHeader>
        <div>
          <h1>{trip.title}</h1>
          <p>{trip.destination} · {formatRange(trip.startDate, trip.endDate)} · {tripTiming(trip)}</p>
          <p>
            Planned cost {formatMoney(totalCost, currency)} per person
            {trip.budgetMinor ? ` · group budget ${formatMoney(trip.budgetMinor, currency)}` : ''}
            {' '}<Badge>{ROLE_TEXT[trip.myRole]}</Badge>
          </p>
        </div>
        <Row>
          {canUpdate && <Button $variant="secondary" onClick={function edit() { setEditingTrip(true); }}>Edit trip</Button>}
          {canDelete && <Button $variant="danger" onClick={handleDeleteTrip}>Delete trip</Button>}
        </Row>
      </PageHeader>
      {!canEdit && <Alert tone="info">You can view this trip. Ask an owner to make you an editor to change it.</Alert>}
      <Layout>
        <Days>
          {days.map(function day(d, i) {
            return (
              <DayCard
                key={d.id}
                day={d}
                index={i}
                places={placesByDay.get(d.id) || []}
                currency={currency}
                canEdit={canEdit}
                dayOptions={dayOptions}
                drag={drag}
                onAddPlace={handleAddPlace}
                onEditPlace={handleEditPlace}
                onRemovePlace={handleRemove}
                onMovePlace={handleMove}
                onShowRoute={setRouteDay}
                onShowSchedule={setScheduleDay}
                onEditDay={setEditingDay}
              />
            );
          })}
        </Days>
        <aside>
          <SearchPanel destination={trip.destination} days={dayOptions} canEdit={canEdit} />
          <Members aria-labelledby="members-heading">
            <h2 id="members-heading">People</h2>
            <ul>
              {trip.members.map(function member(m) {
                return (
                  <li key={m.user.id}>
                    <Avatar name={m.user.name} src={m.user.avatarUrl} size={30} title="" />
                    <span className="name">{m.user.name}</span>
                    <Badge>{ROLE_TEXT[m.role]}</Badge>
                  </li>
                );
              })}
            </ul>
          </Members>
        </aside>
      </Layout>

      <PlaceDialog open={Boolean(placeDialog)} onClose={closePlaceDialog} dayId={placeDialog && placeDialog.dayId} place={placeDialog && placeDialog.place} currency={currency} />
      <DayDialog day={editingDay} onClose={closeDayDialog} />
      {routeDay && <RouteDialog open onClose={closeRoute} day={routeDay} places={placesByDay.get(routeDay.id) || []} canEdit={canEdit} />}
      {scheduleDay && <ScheduleDialog open onClose={closeSchedule} day={scheduleDay} />}
      <Dialog open={editingTrip} title="Edit trip" onClose={closeTripForm} labelledBy="edit-trip-title">
        <TripForm initial={trip} submitLabel="Save trip" onSubmit={handleUpdateTrip} />
      </Dialog>
      {confirmDialog}
    </Page>
  );
}
