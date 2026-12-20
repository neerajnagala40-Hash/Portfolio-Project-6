import { useEffect, useMemo, useReducer, useState } from 'react';
import { useDispatch } from 'react-redux';
import styled from 'styled-components';
import Dialog from '../../components/Dialog.jsx';
import Field from '../../components/Field.jsx';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';
import { Input } from '../../components/Field.jsx';
import { Row } from '../../components/Layout.jsx';
import { fieldErrors } from '../../api/http.js';
import { formatMoney, parseMoney } from '../../lib/money.js';
import { useToast } from '../../app/Announcer.jsx';
import { addExpense, editExpense } from './moneySlice.js';
import { EXPENSE_CATEGORIES, CATEGORY_TEXT, SPLIT_TEXT, previewSplit } from './money-logic.js';
import { emptyExpenseForm, formFromExpense, expenseFormReducer, expensePayload, participantsOf } from './expense-form.js';

const People = styled.fieldset`
  border: 1px solid ${function border(p) { return p.theme.colors.borderSubtle; }};
  border-radius: 8px;
  padding: 8px 12px 12px;
  margin: 0 0 12px;
  legend { font-weight: 600; padding: 0 4px; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 4px 0; vertical-align: middle; }
  td.share { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; color: ${function muted(p) { return p.theme.colors.textMuted; }}; }
  input[type='checkbox'] { width: 20px; height: 20px; margin-right: 8px; vertical-align: middle; }
  input.small { width: 96px; min-height: 32px; padding: 2px 8px; }
  label { display: inline-flex; align-items: center; }
`;

const Problem = styled.p`
  margin: 4px 0 0;
  font-weight: 600;
  color: ${function danger(p) { return p.theme.colors.danger; }};
`;

function Half({ children }) {
  return <div style={{ flex: '1 1 160px' }}>{children}</div>;
}

// Add or edit an expense. The preview column shows each person's share as
// the server will compute it (same remainder rule), before saving.
export default function ExpenseDialog({ open, onClose, trip, expense, meId }) {
  const dispatch = useDispatch();
  const toast = useToast();
  const members = trip.members;
  const currency = trip.currency;
  const [form, change] = useReducer(expenseFormReducer, null, function init() { return emptyExpenseForm({ members, meId, date: trip.startDate }); });
  const [errors, setErrors] = useState({});
  const [problem, setProblem] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(function loadForm() {
    if (!open) return;
    change({ type: 'load', form: expense ? formFromExpense(expense, members, currency) : emptyExpenseForm({ members, meId, date: trip.startDate }) });
    setErrors({});
    setProblem(null);
  }, [open, expense, members, currency, meId, trip.startDate]);

  // The preview: recomputed only when the form changes.
  const preview = useMemo(function computePreview() {
    const totalMinor = parseMoney(form.amount, currency);
    if (!Number.isSafeInteger(totalMinor) || totalMinor <= 0) return { byUser: new Map(), problem: null, totalMinor: null };
    const result = previewSplit({ mode: form.mode, totalMinor, participants: participantsOf(form, members, currency) });
    return { byUser: new Map(result.shares.map(function entry(s) { return [s.user, s.amountMinor]; })), problem: result.problem, totalMinor };
  }, [form, members, currency]);

  function bind(field) {
    return { name: field, value: form[field], onChange: function update(event) { change({ type: 'set', field, value: event.target.value }); } };
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const result = expensePayload(form, members, currency);
    if (result.errors) {
      setErrors(result.errors);
      return;
    }
    setSaving(true);
    try {
      if (expense) await dispatch(editExpense({ expenseId: expense.id, fields: { ...result.payload, version: expense.version } })).unwrap();
      else await dispatch(addExpense({ tripId: trip.id, fields: result.payload })).unwrap();
      toast.show(expense ? 'Expense saved' : `${result.payload.description} added`);
      onClose();
    } catch (failure) {
      setErrors(fieldErrors(failure));
      setProblem(failure);
    } finally {
      setSaving(false);
    }
  }

  const exactProblem = preview.problem && typeof preview.problem === 'object' ? preview.problem : null;
  const title = expense ? 'Edit expense' : 'Add expense';

  return (
    <Dialog open={open} title={title} onClose={onClose} labelledBy="expense-dialog-title" wide>
      <form onSubmit={handleSubmit} noValidate>
        {problem && problem.status === 409 && <Alert tone="warning">{problem.message}. Close and open the expense again to see their change.</Alert>}
        {problem && problem.status !== 409 && !Object.keys(errors).length && <Alert tone="error">{problem.message}</Alert>}
        <Field label="What was it for?" maxLength={100} required error={errors.description} {...bind('description')} />
        <Row>
          <Half><Field label={`Amount (${currency})`} inputMode="decimal" required hint="Like 1250.50" error={errors.amountMinor} {...bind('amount')} /></Half>
          <Half><Field label="Date" type="date" required error={errors.date} {...bind('date')} /></Half>
        </Row>
        <Row>
          <Half>
            <Field label="Paid by" as="select" error={errors.paidBy} {...bind('paidBy')}>
              {members.map(function option(m) { return <option key={m.user.id} value={m.user.id}>{m.user.id === meId ? `${m.user.name} (you)` : m.user.name}</option>; })}
            </Field>
          </Half>
          <Half>
            <Field label="Category" as="select" {...bind('category')}>
              {EXPENSE_CATEGORIES.map(function option(c) { return <option key={c} value={c}>{CATEGORY_TEXT[c]}</option>; })}
            </Field>
          </Half>
          <Half>
            <Field label="Split" as="select" {...bind('mode')}>
              {Object.entries(SPLIT_TEXT).map(function option([value, text]) { return <option key={value} value={value}>{text}</option>; })}
            </Field>
          </Half>
        </Row>

        <People aria-describedby={errors.split ? 'split-error' : undefined}>
          <legend>Split between</legend>
          <Row>
            <Button type="button" $variant="ghost" $size="sm" onClick={function all() { change({ type: 'everyone', value: true }); }}>Everyone</Button>
            <Button type="button" $variant="ghost" $size="sm" onClick={function none() { change({ type: 'everyone', value: false }); }}>Nobody</Button>
          </Row>
          <table>
            <tbody>
              {members.map(function person(m) {
                const p = form.people[m.user.id] || { included: false, weight: '1', amount: '' };
                const share = preview.byUser.get(m.user.id);
                return (
                  <tr key={m.user.id}>
                    <td>
                      <label>
                        <input type="checkbox" checked={p.included} onChange={function toggle(event) { change({ type: 'person', userId: m.user.id, field: 'included', value: event.target.checked }); }} />
                        {m.user.name}
                      </label>
                    </td>
                    <td>
                      {form.mode === 'shares' && p.included && (
                        <Input className="small" inputMode="numeric" aria-label={`Shares for ${m.user.name}`} value={p.weight} onChange={function weight(event) { change({ type: 'person', userId: m.user.id, field: 'weight', value: event.target.value }); }} />
                      )}
                      {form.mode === 'exact' && p.included && (
                        <Input className="small" inputMode="decimal" aria-label={`Amount for ${m.user.name}`} value={p.amount} onChange={function amount(event) { change({ type: 'person', userId: m.user.id, field: 'amount', value: event.target.value }); }} />
                      )}
                    </td>
                    <td className="share">{p.included && share !== undefined ? formatMoney(share, currency) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {exactProblem && (
            <Problem role="status">
              {exactProblem.difference > 0 ? `${formatMoney(exactProblem.difference, currency)} still to assign` : `${formatMoney(-exactProblem.difference, currency)} too much`}
            </Problem>
          )}
          {errors.split && <Problem id="split-error">{errors.split}</Problem>}
        </People>

        <Row style={{ justifyContent: 'flex-end' }}>
          <Button type="button" $variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? 'Saving…' : title}</Button>
        </Row>
      </form>
    </Dialog>
  );
}
