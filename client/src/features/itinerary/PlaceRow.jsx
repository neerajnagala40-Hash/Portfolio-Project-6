import { memo } from 'react';
import styled from 'styled-components';
import classNames from 'classnames';
import Button from '../../components/Button.jsx';
import { Badge } from '../../components/Layout.jsx';
import { CATEGORY_LABELS, PRIORITY_LABELS } from '../../lib/place-fields.js';
import { formatMoney } from '../../lib/money.js';
import { minutesLabel } from '../../lib/dates.js';

const Item = styled.li`
  display: flex;
  gap: 10px;
  align-items: flex-start;
  padding: 10px 12px;
  margin-bottom: 8px;
  background: ${function surface(p) { return p.theme.colors.surface; }};
  border: 1px solid ${function border(p) { return p.theme.colors.borderSubtle; }};
  border-radius: 10px;
  &.draggable { cursor: grab; }
  &.dragging { opacity: 0.5; }
  &.drop-before { box-shadow: 0 -3px 0 ${function focus(p) { return p.theme.colors.primary; }}; }
`;

const Number = styled.span`
  flex: none;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  font-size: 14px;
  background: ${function accent(p) { return p.theme.colors.accent; }};
  color: ${function text(p) { return p.theme.colors.text; }};
`;

const Body = styled.div`
  flex: 1;
  min-width: 0;
  h4 { margin: 0 0 4px; font-size: 16px; overflow-wrap: anywhere; }
  p { margin: 4px 0 0; font-size: 14px; color: ${function muted(p) { return p.theme.colors.textMuted; }}; }
`;

const Tags = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
`;

const Actions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 8px;
`;

function Category({ value }) {
  return <Badge $bg={`var(--cat-${value}-bg)`} $fg={`var(--cat-${value}-fg)`}>{CATEGORY_LABELS[value] || value}</Badge>;
}

// React.memo: a day can hold 25 places; typing into one place's dialog or a
// socket update for another place doesn't re-render every row.
function PlaceRow({ place, index, count, currency, canEdit, days, dragState, onEdit, onRemove, onMove, onDragStart, onDragEnd, onDragOverRow, onDropOnRow }) {
  const details = [
    minutesLabel(place.durationMinutes),
    place.openingHours ? `open ${place.openingHours.open}–${place.openingHours.close}` : null,
    place.costMinor ? formatMoney(place.costMinor, currency) : null,
    place.fixedStart ? `booked ${place.fixedStart}` : null,
    place.location ? null : 'no coordinates'
  ].filter(Boolean);

  return (
    <Item
      className={classNames({ draggable: canEdit, dragging: dragState.dragging === place.id, 'drop-before': dragState.over === place.id })}
      draggable={canEdit}
      onDragStart={canEdit ? function start(event) { onDragStart(event, place.id); } : undefined}
      onDragEnd={canEdit ? onDragEnd : undefined}
      onDragOver={canEdit ? function over(event) { onDragOverRow(event, place.id); } : undefined}
      onDrop={canEdit ? function drop(event) { onDropOnRow(event, index); } : undefined}
    >
      <Number aria-hidden="true">{index + 1}</Number>
      <Body>
        <h4><span className="visually-hidden">{`Stop ${index + 1}: `}</span>{place.name}</h4>
        <Tags>
          <Category value={place.category} />
          <Badge $bg={`var(--prio-${place.priority}-bg)`} $fg={`var(--prio-${place.priority}-fg)`}>{PRIORITY_LABELS[place.priority]}</Badge>
        </Tags>
        <p>{details.join(' · ')}</p>
        {place.notes && <p>{place.notes}</p>}
        {canEdit && (
          <Actions>
            <Button $variant="secondary" $size="sm" onClick={function edit() { onEdit(place); }}>Edit</Button>
            <Button $variant="secondary" $size="sm" disabled={index === 0} onClick={function up() { onMove(place.id, place.day, index - 1); }} aria-label={`Move ${place.name} up`}>↑</Button>
            <Button $variant="secondary" $size="sm" disabled={index === count - 1} onClick={function down() { onMove(place.id, place.day, index + 1); }} aria-label={`Move ${place.name} down`}>↓</Button>
            {days.length > 1 && (
              <label>
                <span className="visually-hidden">{`Move ${place.name} to another day`}</span>
                <select value="" onChange={function toDay(event) { if (event.target.value) onMove(place.id, event.target.value, Infinity); }} style={{ minHeight: 32, borderRadius: 8, padding: '0 6px' }}>
                  <option value="">Move to…</option>
                  {days.filter(function other(d) { return d.id !== place.day; }).map(function option(d) { return <option key={d.id} value={d.id}>{d.label}</option>; })}
                </select>
              </label>
            )}
            <Button $variant="ghost" $size="sm" onClick={function remove() { onRemove(place); }}>Remove</Button>
          </Actions>
        )}
      </Body>
    </Item>
  );
}

export default memo(PlaceRow);
