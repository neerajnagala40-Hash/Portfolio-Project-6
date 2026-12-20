import { useCallback, useRef, useState } from 'react';
import Dialog from './Dialog.jsx';
import Button from './Button.jsx';
import { Row } from './Layout.jsx';

// const [confirmDialog, confirm] = useConfirm();
// if (await confirm({ title, message, confirmLabel, danger })) { … }
// Rendered with our accessible <dialog> (focus trapped, Escape cancels)
// instead of window.confirm, which looks different in every browser.
export default function useConfirm() {
  const [request, setRequest] = useState(null);
  const resolver = useRef(null);

  const confirm = useCallback(function ask(options) {
    setRequest(options);
    return new Promise(function wait(resolve) { resolver.current = resolve; });
  }, []);

  const finish = useCallback(function finish(answer) {
    if (resolver.current) resolver.current(answer);
    resolver.current = null;
    setRequest(null);
  }, []);

  const cancel = useCallback(function cancel() { finish(false); }, [finish]);

  const element = (
    <Dialog open={Boolean(request)} title={request ? request.title : ''} onClose={cancel} labelledBy="confirm-title">
      {request && (
        <>
          <p style={{ marginTop: 0 }}>{request.message}</p>
          <Row style={{ justifyContent: 'flex-end' }}>
            <Button $variant="secondary" onClick={cancel}>Cancel</Button>
            <Button $variant={request.danger ? 'danger' : 'primary'} onClick={function yes() { finish(true); }}>{request.confirmLabel || 'Confirm'}</Button>
          </Row>
        </>
      )}
    </Dialog>
  );

  return [element, confirm];
}
