import styled from 'styled-components';

const tones = {
  error: ['danger', 'dangerSoft'],
  success: ['success', 'successSoft'],
  warning: ['warning', 'warningSoft'],
  info: ['primaryHover', 'primarySoft']
};

const Box = styled.div`
  padding: 12px 16px;
  margin: 0 0 16px;
  border-radius: 8px;
  border-left: 4px solid currentColor;
  color: ${function fg(p) { return p.theme.colors[tones[p.$tone][0]]; }};
  background: ${function bg(p) { return p.theme.colors[tones[p.$tone][1]]; }};
  font-weight: 500;
`;

// role="alert" for errors (read out immediately), "status" for the rest.
export default function Alert({ tone = 'info', children }) {
  return <Box $tone={tone} role={tone === 'error' ? 'alert' : 'status'}>{children}</Box>;
}
