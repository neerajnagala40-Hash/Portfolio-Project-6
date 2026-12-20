import { memo } from 'react';
import { useSelector } from 'react-redux';
import styled from 'styled-components';
import Avatar from '../../components/Avatar.jsx';
import { selectConnection } from './collabSlice.js';

const Bar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 16px;
  font-size: 14px;
  color: ${function muted(p) { return p.theme.colors.textMuted; }};
  ul { display: flex; list-style: none; margin: 0; padding: 0; }
  li + li { margin-left: -6px; }
`;

const Status = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
  color: ${function tone(p) { return p.$live ? p.theme.colors.success : p.theme.colors.warning; }};
  &::before {
    content: '';
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: currentColor;
  }
`;

const STATUS_TEXT = { connected: 'Live', connecting: 'Connecting…', reconnecting: 'Reconnecting…', offline: 'Offline' };

// Who else has this trip open, and which day they're looking at. The status
// is a word and a colour, never colour alone.
function PresenceBar({ users, meId, dayLabels }) {
  const connection = useSelector(selectConnection);
  const others = users.filter(function notMe(u) { return u.id !== meId; });
  const where = others.map(function describe(u) {
    const days = u.days.map(function label(id) { return dayLabels.get(id); }).filter(Boolean);
    return days.length ? `${u.name} (${days.join(', ')})` : u.name;
  });
  return (
    <Bar>
      <Status $live={connection === 'connected'} role="status">{STATUS_TEXT[connection]}</Status>
      {others.length > 0 && (
        <>
          <span aria-hidden="true">·</span>
          <ul aria-hidden="true">
            {others.slice(0, 6).map(function face(u) { return <li key={u.id}><Avatar name={u.name} size={26} title={u.name} /></li>; })}
          </ul>
          <span>Also here: {where.join(', ')}</span>
        </>
      )}
    </Bar>
  );
}

export default memo(PresenceBar);
