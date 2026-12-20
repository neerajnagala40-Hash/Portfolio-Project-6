import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import styled from 'styled-components';
import Button from '../../components/Button.jsx';
import { Muted } from '../../components/Layout.jsx';
import { fetchActivity, selectActivity } from './collabSlice.js';
import { timeAgo } from '../../lib/dates.js';

const Panel = styled.section`
  background: ${function surface(p) { return p.theme.colors.surface; }};
  border: 1px solid ${function border(p) { return p.theme.colors.borderSubtle; }};
  border-radius: 12px;
  padding: 16px;
  h2 { font-size: 18px; }
  ol { list-style: none; padding: 0; margin: 0 0 8px; max-height: 320px; overflow-y: auto; }
  li { padding: 6px 0; border-top: 1px solid ${function line(p) { return p.theme.colors.borderSubtle; }}; font-size: 14px; }
  li:first-child { border-top: none; }
  time { display: block; font-size: 13px; color: ${function muted(p) { return p.theme.colors.textMuted; }}; }
`;

// The trip's log. New lines arrive over the socket; older ones page in.
export default function ActivityPanel({ tripId }) {
  const dispatch = useDispatch();
  const activity = useSelector(selectActivity);

  useEffect(function load() {
    dispatch(fetchActivity({ tripId }));
  }, [dispatch, tripId]);

  const items = activity.tripId === tripId ? activity.items : [];
  return (
    <Panel aria-labelledby="activity-heading">
      <h2 id="activity-heading">Recent changes</h2>
      {items.length === 0 && activity.status === 'ready' && <Muted>Nothing yet.</Muted>}
      {/* tabIndex: the scrollable list can be scrolled with the keyboard. */}
      <ol tabIndex={0} aria-label="Activity log">
        {items.map(function line(a) {
          return <li key={a.id}>{a.summary}<time dateTime={a.createdAt}>{timeAgo(a.createdAt)}</time></li>;
        })}
      </ol>
      {activity.nextBefore && (
        <Button $variant="secondary" $size="sm" disabled={activity.status === 'loading'} onClick={function older() { dispatch(fetchActivity({ tripId, before: activity.nextBefore })); }}>
          Show older
        </Button>
      )}
    </Panel>
  );
}
