import { useEffect, useState } from 'react';
import styled from 'styled-components';
import Dialog from '../../components/Dialog.jsx';
import Alert from '../../components/Alert.jsx';
import Spinner from '../../components/Spinner.jsx';
import { Muted } from '../../components/Layout.jsx';
import { http, describeError } from '../../api/http.js';
import { REASON_TEXT } from '../../lib/place-fields.js';
import { minutesLabel } from '../../lib/dates.js';

const Timeline = styled.ol`
  list-style: none;
  padding: 0;
  margin: 0 0 16px;
  li { display: grid; grid-template-columns: 110px 1fr; gap: 8px; padding: 8px 0; border-bottom: 1px solid ${function line(p) { return p.theme.colors.borderSubtle; }}; }
  time { font-variant-numeric: tabular-nums; font-weight: 700; }
  .travel { grid-column: 2; font-size: 14px; color: ${function muted(p) { return p.theme.colors.textMuted; }}; border: none; padding: 0; }
`;

// The scheduler's plan for a day, computed on the server from the current
// places, hours and priorities. Nothing is stored: change a place and ask
// again.
export default function ScheduleDialog({ open, onClose, day }) {
  const [state, setState] = useState({ status: 'idle', schedule: null, error: null });

  useEffect(function load() {
    if (!open) return undefined;
    let cancelled = false;
    setState({ status: 'loading', schedule: null, error: null });
    http.get(`/days/${day.id}/schedule`)
      .then(function loaded(response) { if (!cancelled) setState({ status: 'ready', schedule: response.data.schedule, error: null }); })
      .catch(function failed(error) { if (!cancelled) setState({ status: 'error', schedule: null, error: describeError(error) }); });
    return function cancel() { cancelled = true; };
  }, [open, day.id]);

  const { schedule } = state;
  return (
    <Dialog open={open} title="Day plan" onClose={onClose} labelledBy="schedule-title">
      {state.status === 'loading' && <Spinner label="Fitting the day together…" />}
      {state.status === 'error' && <Alert tone="error">{state.error.message}</Alert>}
      {schedule && (
        <>
          <Muted>From {schedule.dayStart} to {schedule.dayEnd}. Must-sees and booked times come first; travel is estimated from the distance.</Muted>
          {schedule.items.length === 0 ? <Alert tone="info">Nothing to schedule yet.</Alert> : (
            <Timeline>
              {schedule.items.map(function item(entry) {
                return (
                  <li key={entry.placeId}>
                    <time>{entry.start}–{entry.end}</time>
                    <span>{entry.name}{entry.fixed ? ' (booked)' : ''}</span>
                    {entry.travelMinutes > 0 && <span className="travel">{minutesLabel(entry.travelMinutes)} getting there</span>}
                  </li>
                );
              })}
            </Timeline>
          )}
          {schedule.unscheduled.length > 0 && (
            <Alert tone="warning">
              Didn’t fit: {schedule.unscheduled.map(function why(u) { return `${u.name} (${REASON_TEXT[u.reason] || u.reason})`; }).join('; ')}.
            </Alert>
          )}
          <Muted>Visits {minutesLabel(schedule.totals.visitMinutes)} · travel {minutesLabel(schedule.totals.travelMinutes)} · free {minutesLabel(Math.max(0, schedule.totals.freeMinutes))}</Muted>
        </>
      )}
    </Dialog>
  );
}
