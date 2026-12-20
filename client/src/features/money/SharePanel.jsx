import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import styled from 'styled-components';
import Button from '../../components/Button.jsx';
import { Muted, Row } from '../../components/Layout.jsx';
import { Input } from '../../components/Field.jsx';
import useConfirm from '../../components/useConfirm.jsx';
import { useToast } from '../../app/Announcer.jsx';
import { timeAgo } from '../../lib/dates.js';
import { fetchShare, createShare, revokeShare, selectMoney } from './moneySlice.js';

const Panel = styled.section`
  background: ${function surface(p) { return p.theme.colors.surface; }};
  border: 1px solid ${function border(p) { return p.theme.colors.borderSubtle; }};
  border-radius: 12px;
  padding: 16px;
  h2 { font-size: 18px; margin: 0 0 4px; }
  label { font-weight: 600; font-size: 14px; display: block; margin-top: 8px; }
`;

// Owners only. A read-only link to the itinerary for people who aren't
// members (family at home): no expenses, no names, no emails. The link is
// shown once, right after it is made: the server keeps only its hash.
export default function SharePanel({ tripId }) {
  const dispatch = useDispatch();
  const toast = useToast();
  const [confirmDialog, confirm] = useConfirm();
  const { share } = useSelector(selectMoney);
  const [busy, setBusy] = useState(false);

  useEffect(function load() { dispatch(fetchShare(tripId)); }, [dispatch, tripId]);

  async function handleCreate() {
    if (share.enabled) {
      const yes = await confirm({ title: 'Make a new link?', message: 'The current link stops working for everyone who has it.', confirmLabel: 'Make a new link' });
      if (!yes) return;
    }
    setBusy(true);
    try {
      await dispatch(createShare(tripId)).unwrap();
      toast.show('Public link ready: copy it now');
    } catch (problem) {
      toast.show(problem.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleRevoke() {
    const yes = await confirm({ title: 'Turn off the public link?', message: 'Anyone who has it will no longer see the trip.', confirmLabel: 'Turn off', danger: true });
    if (!yes) return;
    try {
      await dispatch(revokeShare(tripId)).unwrap();
      toast.show('Public link turned off');
    } catch (problem) {
      toast.show(problem.message, 'error');
    }
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(share.url);
      toast.show('Link copied');
    } catch {
      toast.show('Couldn’t copy: select the link and copy it by hand', 'error');
    }
  }

  return (
    <Panel aria-labelledby="share-heading">
      <h2 id="share-heading">Public link</h2>
      <Muted style={{ marginTop: 0 }}>A read-only view of the plan for people who aren’t members. It never shows expenses, names or emails.</Muted>
      {share.enabled && !share.url && <p>A link is on{share.createdAt ? ` (made ${timeAgo(share.createdAt)})` : ''}. It can’t be shown again: make a new one to copy it.</p>}
      {share.url && (
        <>
          <label htmlFor="share-url">Copy this link now</label>
          <Row>
            <Input id="share-url" readOnly value={share.url} onFocus={function selectAll(event) { event.target.select(); }} style={{ flex: '1 1 180px' }} />
            <Button $variant="secondary" onClick={handleCopy}>Copy</Button>
          </Row>
        </>
      )}
      <Row style={{ marginTop: 8 }}>
        <Button $variant="secondary" $size="sm" onClick={handleCreate} disabled={busy}>{share.enabled ? 'Make a new link' : 'Create a link'}</Button>
        {share.enabled && <Button $variant="ghost" $size="sm" onClick={handleRevoke}>Turn off</Button>}
      </Row>
      {confirmDialog}
    </Panel>
  );
}
