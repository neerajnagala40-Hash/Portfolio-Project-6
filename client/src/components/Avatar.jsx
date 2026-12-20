import { memo } from 'react';
import styled from 'styled-components';
import { initials, colorFor } from '../lib/people.js';

const Circle = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: ${function size(p) { return p.$size; }}px;
  height: ${function size(p) { return p.$size; }}px;
  border-radius: 50%;
  font-size: ${function font(p) { return Math.round(p.$size * 0.42); }}px;
  font-weight: 700;
  color: #ffffff;
  background: ${function bg(p) { return p.$color; }};
  border: 2px solid #ffffff;
  flex-shrink: 0;
  overflow: hidden;
  img { width: 100%; height: 100%; object-fit: cover; }
`;

// React.memo: avatars appear in every member list and presence bar; they
// only re-render when the person changes.
// The picture is decorative next to a name; alone, the title names the person.
function Avatar({ name = '?', src = null, size = 28, title }) {
  return (
    <Circle $size={size} $color={colorFor(name)} title={title === undefined ? name : title || undefined} aria-hidden={title === '' ? true : undefined}>
      {src ? <img src={src} alt="" width={size} height={size} loading="lazy" /> : initials(name)}
    </Circle>
  );
}

export default memo(Avatar);
