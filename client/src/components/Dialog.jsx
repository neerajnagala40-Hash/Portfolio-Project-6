import { useEffect, useRef } from 'react';
import styled from 'styled-components';
import Button from './Button.jsx';

const Native = styled.dialog`
  width: min(${function width(p) { return p.$wide ? '880px' : '640px'; }}, calc(100vw - 24px));
  max-height: calc(100vh - 48px);
  padding: 0;
  border: none;
  border-radius: ${function radius(p) { return p.theme.radius.lg; }};
  box-shadow: ${function shadow(p) { return p.theme.shadow.raised; }};
  color: ${function text(p) { return p.theme.colors.text; }};
  &::backdrop { background: ${function overlay(p) { return p.theme.colors.overlay; }}; }
`;

const Header = styled.div`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 20px 0;
  h2 { margin: 4px 0 0; font-size: 20px; }
`;

const Body = styled.div`
  padding: 16px 20px 20px;
`;

// The native <dialog> with showModal(): the browser traps focus inside it,
// closes it on Escape, makes the page behind inert and returns focus to the
// element that opened it. Doing that by hand is where most custom modals
// fail keyboard users.
export default function Dialog({ open, title, onClose, children, labelledBy, wide = false }) {
  const ref = useRef(null);

  useEffect(function syncOpen() {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(function listenForClose() {
    const dialog = ref.current;
    if (!dialog) return undefined;
    // Escape fires "cancel"; keep React's state the source of truth.
    function handleCancel(event) {
      event.preventDefault();
      onClose();
    }
    dialog.addEventListener('cancel', handleCancel);
    return function stop() { dialog.removeEventListener('cancel', handleCancel); };
  }, [onClose]);

  function handleBackdropClick(event) {
    // A click on the backdrop lands on the <dialog> itself, not its content.
    if (event.target === ref.current) onClose();
  }

  const headingId = labelledBy || 'dialog-title';
  return (
    <Native ref={ref} $wide={wide} aria-labelledby={headingId} onClick={handleBackdropClick}>
      {open && (
        <>
          <Header>
            <h2 id={headingId}>{title}</h2>
            <Button $variant="ghost" $size="sm" onClick={onClose} aria-label="Close">✕</Button>
          </Header>
          <Body>{children}</Body>
        </>
      )}
    </Native>
  );
}
