import { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import Dialog from '../../components/Dialog.jsx';
import Field from '../../components/Field.jsx';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';
import { Row } from '../../components/Layout.jsx';
import { fieldErrors } from '../../api/http.js';
import { formatMoney, parseMoney, toInputValue } from '../../lib/money.js';
import { useToast } from '../../app/Announcer.jsx';
import { recordSettlement } from './moneySlice.js';

// "Ann paid Ben": records a payment made outside the app (cash, bank
// transfer). Prefilled from a settle-up suggestion; everything editable.
export default function SettleDialog({ open, onClose, trip, suggestion }) {
  const dispatch = useDispatch();
  const toast = useToast();
  const members = trip.members;
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState({});
  const [problem, setProblem] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(function prefill() {
    if (!open) return;
    setFrom(suggestion ? suggestion.from.id : members[0].user.id);
    setTo(suggestion ? suggestion.to.id : (members[1] || members[0]).user.id);
    setAmount(suggestion ? toInputValue(suggestion.amountMinor, trip.currency) : '');
    setNote('');
    setErrors({});
    setProblem(null);
  }, [open, suggestion, members, trip.currency]);

  async function handleSubmit(event) {
    event.preventDefault();
    const amountMinor = parseMoney(amount, trip.currency);
    const found = {};
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) found.amountMinor = 'Enter an amount above zero';
    if (from === to) found.to = 'Choose two different people';
    if (Object.keys(found).length) { setErrors(found); return; }
    setSaving(true);
    try {
      await dispatch(recordSettlement({ tripId: trip.id, fields: { from, to, amountMinor, note } })).unwrap();
      toast.show(`Payment of ${formatMoney(amountMinor, trip.currency)} recorded`);
      onClose();
    } catch (failure) {
      setErrors(fieldErrors(failure));
      setProblem(failure);
    } finally {
      setSaving(false);
    }
  }

  function options() {
    return members.map(function option(m) { return <option key={m.user.id} value={m.user.id}>{m.user.name}</option>; });
  }

  return (
    <Dialog open={open} title="Record a payment" onClose={onClose} labelledBy="settle-dialog-title">
      <form onSubmit={handleSubmit} noValidate>
        <p>TripWeave doesn’t move money: record a payment someone already made, and everyone’s balance updates.</p>
        {problem && !Object.keys(errors).length && <Alert tone="error">{problem.message}</Alert>}
        <Field label="Who paid" as="select" value={from} onChange={function change(event) { setFrom(event.target.value); }} error={errors.from}>{options()}</Field>
        <Field label="Who received it" as="select" value={to} onChange={function change(event) { setTo(event.target.value); }} error={errors.to}>{options()}</Field>
        <Field label={`Amount (${trip.currency})`} inputMode="decimal" value={amount} onChange={function change(event) { setAmount(event.target.value); }} error={errors.amountMinor} />
        <Field label="Note (optional)" maxLength={200} value={note} onChange={function change(event) { setNote(event.target.value); }} hint="Like “bank transfer”" />
        <Row style={{ justifyContent: 'flex-end' }}>
          <Button type="button" $variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Record payment'}</Button>
        </Row>
      </form>
    </Dialog>
  );
}
