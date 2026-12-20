import styled from 'styled-components';
import Button from './Button.jsx';

const Stack = styled.div`
  position: fixed;
  right: 16px;
  bottom: 16px;
  z-index: 50;
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: min(380px, calc(100vw - 32px));
`;

const tones = { success: ['success', 'successSoft'], error: ['danger', 'dangerSoft'], info: ['primaryHover', 'primarySoft'], warning: ['warning', 'warningSoft'] };

const Toast = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 12px 12px 12px 16px;
  border-radius: 10px;
  box-shadow: ${function shadow(p) { return p.theme.shadow.raised; }};
  color: ${function fg(p) { return p.theme.colors[tones[p.$tone][0]]; }};
  background: ${function bg(p) { return p.theme.colors[tones[p.$tone][1]]; }};
  font-weight: 600;
  span { flex: 1; }
`;

export default function Toasts({ toasts, onDismiss }) {
  return (
    <Stack aria-live="polite">
      {toasts.map(function toast(item) {
        return (
          <Toast key={item.id} $tone={item.tone} role={item.tone === 'error' ? 'alert' : 'status'}>
            <span>{item.text}</span>
            <Button $variant="ghost" $size="sm" onClick={function dismiss() { onDismiss(item.id); }} aria-label="Dismiss">✕</Button>
          </Toast>
        );
      })}
    </Stack>
  );
}
