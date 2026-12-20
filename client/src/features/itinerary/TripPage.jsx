import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import styled from 'styled-components';
import { Page, PageHeader, Badge, Row } from '../../components/Layout.jsx';
import Button from '../../components/Button.jsx';
import Alert from '../../components/Alert.jsx';
import Spinner from '../../components/Spinner.jsx';
import Dialog from '../../components/Dialog.jsx';
import useConfirm from '../../components/useConfirm.jsx';
import DayCard from './DayCard.jsx';
import PlaceDialog from './PlaceDialog.jsx';
import DayDialog from './DayDialog.jsx';
import RouteDialog from './RouteDialog.jsx';
import ScheduleDialog from './ScheduleDialog.jsx';
import SearchPanel from './SearchPanel.jsx';
import TripForm from '../trips/TripForm.jsx';
import PresenceBar from '../collab/PresenceBar.jsx';
import MembersPanel from '../collab/MembersPanel.jsx';
import ActivityPanel from '../collab/ActivityPanel.jsx';
import { selectPresence } from '../collab/collabSlice.js';
import MoneyTab from '../money/MoneyTab.jsx';
import SharePanel from '../money/SharePanel.jsx';
import { selectCurrentUser } from '../auth/authSlice.js';
import { dayFocused } from '../../app/socketMiddleware.js';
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

const ROLE_TEXT = { owner: 'Owner', editor: 'Editor', viewer: 'Viewer' };

const TabList = styled.div`
  display: flex;
  gap: 4px;
  border-bottom: 1px solid ${function border(p) { return p.theme.colors.border; }};
  margin: 8px 0 16px;
  button {
    min-height: 44px;
    padding: 8px 16px;
    border: 0;
    border-bottom: 3px solid transparent;
    background: none;
    font: inherit;
    font-weight: 600;
    color: ${function muted(p) { return p.theme.colors.textMuted; }};
    cursor: pointer;
  }
  button[aria-selected='true'] {
    color: ${function text(p) { return p.theme.colors.primaryHover; }};
    border-bottom-color: ${function primary(p) { return p.theme.colors.primary; }};
  }
`;

const TABS = [['plan', 'Plan'], ['money', 'Money']];

// The WAI-ARIA tabs pattern: one tab stop for the whole list, arrow keys
// move between tabs, and the panel is labelled by its tab.
function Tabs({ current, onChange }) {
  function handleKeyDown(event) {
    const index = TABS.findIndex(function same([id]) { return id === current; });
    let next = null;
    if (event.key === 'ArrowRight') next = (index + 1) % TABS.length;
    if (event.key === 'ArrowLeft') next = (index - 1 + TABS.length) % TABS.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = TABS.length - 1;
    if (next === null) return;
    event.preventDefault();
    onChange(TABS[next][0]);
    document.getElementById(`tab-${TABS[next][0]}`).focus();
  }
  return (
    <TabList role="tablist" aria-label="Trip sections" onKeyDown={handleKeyDown}>
      {TABS.map(function tab([id, label]) {
        const selected = id === current;
        return (
          <button key={id} id={`tab-${id}`} type="button" role="tab" aria-selected={selected} aria-controls={`panel-${id}`} tabIndex={selected ? 0 : -1} onClick={function choose() { onChange(id); }}>
            {label}
          </button>
        );
      })}
    </TabList>
  );
}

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
  const me = useSelector(selectCurrentUser);
  const present = useSelector(function presentHere(state) { return selectPresence(state, tripId); });
  const accessLost = useSelector(function lost(state) { return state.itinerary.accessLost; });
  const daysRef = useRef(null);
  // The open tab lives in the URL (?tab=money), so it survives a reload and
  // the weekly balances email can link straight to it.
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get('tab') === 'money' ? 'money' : 'plan';
  const changeTab = useCallback(function change(next) {
    setSearchParams(next === 'plan' ? {} : { tab: next }, { replace: true });
  }, [setSearchParams]);
  useDocumentTitle(trip ? `${trip.title}${tab === 'money' ? ' · Money' : ''}` : 'Trip');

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

  // Which day is most visible on screen → presence ("Eli is on day 2").
  // IntersectionObserver is the browser's own API: no scroll listeners.
  const dayCount = days.length;
  useEffect(function watchVisibleDay() {
    const container = daysRef.current;
    if (tab !== 'plan') return undefined;
    if (!container || dayCount === 0 || typeof IntersectionObserver === 'undefined') return undefined;
    const ratios = new Map();
    let timer = null;
    const observer = new IntersectionObserver(function seen(entries) {
      for (const entry of entries) ratios.set(entry.target.dataset.dayId, entry.intersectionRatio);
      clearTimeout(timer);
      // Debounced: scrolling past five days sends one update, not five.
      timer = setTimeout(function report() {
        let best = null;
        let bestRatio = 0;
        for (const [id, ratio] of ratios) if (ratio > bestRatio) { best = id; bestRatio = ratio; }
        dispatch(dayFocused(best));
      }, 400);
    }, { threshold: [0, 0.25, 0.5, 0.75, 1] });
    for (const section of container.querySelectorAll('[data-day-id]')) observer.observe(section);
    return function stop() { clearTimeout(timer); observer.disconnect(); };
  }, [dispatch, dayCount, tab]);

  // dayId → who (other than me) is looking at it.
  const viewersByDay = useMemo(function group() {
    const map = new Map();
    for (const person of present) {
      if (me && person.id === me.id) continue;
      for (const dayId of person.days) {
        if (!map.has(dayId)) map.set(dayId, []);
        map.get(dayId).push(person);
      }
    }
    return map;
  }, [present, me]);

  const dayLabels = useMemo(function labels() {
    return new Map(days.map(function label(day, i) { return [day.id, `Day ${i + 1}`]; }));
  }, [days]);

  const canEdit = Boolean(trip) && hasPermission(trip.permissions, 'itinerary.edit');
  const canManage = Boolean(trip) && hasPermission(trip.permissions, 'members.manage');
  const canUpdate = Boolean(trip) && hasPermission(trip.permissions, 'trip.update');
  const canDelete = Boolean(trip) && hasPermission(trip.permissions, 'trip.delete');
  const canShare = Boolean(trip) && hasPermission(trip.permissions, 'share.manage');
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

  if (accessLost) {
    return (
      <Page>
        <Alert tone="warning">{accessLost === 'deleted' ? 'This trip was just deleted by its owner.' : 'You are no longer a member of this trip.'}</Alert>
        <Link to="/trips">Back to your trips</Link>
      </Page>
    );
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
      <PresenceBar users={present} meId={me ? me.id : null} dayLabels={dayLabels} />
      {!canEdit && <Alert tone="info">You can view this trip. Ask an owner to make you an editor to change it.</Alert>}
      <Tabs current={tab} onChange={changeTab} />
      {tab === 'money' && (
        <div role="tabpanel" id="panel-money" aria-labelledby="tab-money">
          <MoneyTab trip={trip} meId={me ? me.id : null} />
        </div>
      )}
      {tab === 'plan' && (
      <Layout role="tabpanel" id="panel-plan" aria-labelledby="tab-plan">
        <Days ref={daysRef}>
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
                viewers={viewersByDay.get(d.id)}
              />
            );
          })}
        </Days>
        <aside>
          <SearchPanel destination={trip.destination} days={dayOptions} canEdit={canEdit} />
          <MembersPanel trip={trip} meId={me ? me.id : null} canManage={canManage} />
          {canShare && <SharePanel tripId={trip.id} />}
          <ActivityPanel tripId={trip.id} />
        </aside>
      </Layout>
      )}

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
