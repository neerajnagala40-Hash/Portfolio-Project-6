import { memo, useState } from 'react';
import styled from 'styled-components';
import Button from '../../components/Button.jsx';
import PlaceRow from './PlaceRow.jsx';
import Avatar from '../../components/Avatar.jsx';
import { formatDay } from '../../lib/dates.js';
import { formatMoney } from '../../lib/money.js';
import { LIMITS } from '../../lib/place-fields.js';

const Column = styled.section`
  background: ${function column(p) { return p.theme.colors.column; }};
  border-radius: 12px;
  padding: 14px;
  min-width: 0;
  &.drop-target { outline: 3px dashed ${function primary(p) { return p.theme.colors.primary; }}; outline-offset: -3px; }
  header { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; align-items: baseline; margin-bottom: 10px; }
  h3 { margin: 0; font-size: 18px; }
  header p { margin: 0; font-size: 14px; color: ${function muted(p) { return p.theme.colors.textMuted; }}; }
  ol { list-style: none; padding: 0; margin: 0 0 10px; min-height: 12px; }
`;

const Viewers = styled.p`
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0 0 8px;
  font-size: 14px;
  color: ${function muted(p) { return p.theme.colors.textMuted; }};
`;

const Tools = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`;

const Empty = styled.p`
  margin: 0 0 10px;
  padding: 12px;
  border: 1px dashed ${function border(p) { return p.theme.colors.border; }};
  border-radius: 10px;
  color: ${function muted(p) { return p.theme.colors.textMuted; }};
  font-size: 14px;
`;

// One day of the itinerary. Drag state lives in the trip page (a place can
// be dropped on another day), the hover marker here.
function DayCard({ day, index, places, currency, canEdit, dayOptions, drag, onAddPlace, onEditPlace, onRemovePlace, onMovePlace, onShowRoute, onShowSchedule, onEditDay, viewers = [] }) {
  const [over, setOver] = useState(null);
  const cost = places.reduce(function sum(total, p) { return total + (p.costMinor || 0); }, 0);
  const headingId = `day-${day.id}-heading`;

  function handleDragOverRow(event, placeId) {
    if (!drag.current) return;
    event.preventDefault();
    event.stopPropagation();
    setOver(placeId);
  }

  function handleDragOverColumn(event) {
    if (!drag.current) return;
    event.preventDefault();
  }

  function handleDropOnRow(event, targetIndex) {
    event.preventDefault();
    event.stopPropagation();
    setOver(null);
    drag.drop(day.id, targetIndex);
  }

  function handleDropOnColumn(event) {
    event.preventDefault();
    setOver(null);
    drag.drop(day.id, places.length);
  }

  return (
    <Column
      aria-labelledby={headingId}
      data-day-id={day.id}
      className={drag.current && drag.current.dayId !== day.id ? 'drop-target' : undefined}
      onDragOver={canEdit ? handleDragOverColumn : undefined}
      onDragLeave={function leave() { setOver(null); }}
      onDrop={canEdit ? handleDropOnColumn : undefined}
    >
      <header>
        <h3 id={headingId}>Day {index + 1} · {formatDay(day.date)}{day.title ? `: ${day.title}` : ''}</h3>
        <p>{day.startTime}–{day.endTime} · {places.length} {places.length === 1 ? 'place' : 'places'}{cost ? ` · ${formatMoney(cost, currency)} each` : ''}</p>
      </header>
      {viewers.length > 0 && (
        <Viewers>
          {viewers.map(function face(person) { return <Avatar key={person.id} name={person.name} size={22} title="" />; })}
          <span>{viewers.map(function name(person) { return person.name.split(' ')[0]; }).join(', ')} {viewers.length === 1 ? 'is' : 'are'} looking at this day</span>
        </Viewers>
      )}
      {day.notes && <p style={{ marginTop: 0 }}>{day.notes}</p>}
      {places.length === 0 ? (
        <Empty>{canEdit ? 'No places yet. Add one, pick from the places search, or drag one here.' : 'No places planned for this day.'}</Empty>
      ) : (
        <ol>
          {places.map(function row(place, i) {
            return (
              <PlaceRow
                key={place.id}
                place={place}
                index={i}
                count={places.length}
                currency={currency}
                canEdit={canEdit}
                days={dayOptions}
                dragState={{ dragging: drag.current && drag.current.placeId, over }}
                onEdit={onEditPlace}
                onRemove={onRemovePlace}
                onMove={onMovePlace}
                onDragStart={drag.start}
                onDragEnd={drag.end}
                onDragOverRow={handleDragOverRow}
                onDropOnRow={handleDropOnRow}
              />
            );
          })}
        </ol>
      )}
      <Tools>
        {canEdit && <Button $size="sm" onClick={function add() { onAddPlace(day.id); }} disabled={places.length >= LIMITS.placesPerDay}>Add place</Button>}
        <Button $variant="secondary" $size="sm" onClick={function route() { onShowRoute(day); }} disabled={places.length < 2}>Shortest route</Button>
        <Button $variant="secondary" $size="sm" onClick={function plan() { onShowSchedule(day); }} disabled={places.length === 0}>Plan the day</Button>
        {canEdit && <Button $variant="ghost" $size="sm" onClick={function edit() { onEditDay(day); }}>Day settings</Button>}
      </Tools>
    </Column>
  );
}

export default memo(DayCard);
