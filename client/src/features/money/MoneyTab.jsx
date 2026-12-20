import { useCallback, useEffect, useMemo, useOptimistic, useState, useTransition } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import styled from 'styled-components';
import Button from '../../components/Button.jsx';
import Alert from '../../components/Alert.jsx';
import Spinner from '../../components/Spinner.jsx';
import { Muted, Row } from '../../components/Layout.jsx';
import useConfirm from '../../components/useConfirm.jsx';
import { useToast } from '../../app/Announcer.jsx';
import { formatMoney } from '../../lib/money.js';
import { formatDay } from '../../lib/dates.js';
import { hasPermission } from '../../lib/navigation.js';
import { fetchMoney, deleteExpense, removeSettlement, selectMoney, selectMoneySummary } from './moneySlice.js';
import { budgetState, CATEGORY_TEXT, SPLIT_TEXT } from './money-logic.js';
import ExpenseDialog from './ExpenseDialog.jsx';
import SettleDialog from './SettleDialog.jsx';

const Grid = styled.div`
  display: grid;
  gap: 16px;
  @media (min-width: 1024px) { grid-template-columns: minmax(0, 1fr) 360px; align-items: start; }
  .side { display: grid; gap: 16px; }
`;

const Panel = styled.section`
  background: ${function surface(p) { return p.theme.colors.surface; }};
  border: 1px solid ${function border(p) { return p.theme.colors.borderSubtle; }};
  border-radius: 12px;
  padding: 16px;
  h2 { font-size: 18px; margin: 0 0 8px; }
  ul { list-style: none; padding: 0; margin: 0; }
  li { padding: 8px 0; border-top: 1px solid ${function border(p) { return p.theme.colors.borderSubtle; }}; }
  li:first-child { border-top: 0; }
  .amount { font-variant-numeric: tabular-nums; font-weight: 600; white-space: nowrap; }
  .line { display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: baseline; justify-content: space-between; }
`;

const Bar = styled.div`
  height: 12px;
  border-radius: 6px;
  background: ${function track(p) { return p.theme.colors.column; }};
  border: 1px solid ${function border(p) { return p.theme.colors.border; }};
  overflow: hidden;
  margin: 8px 0;
  span {
    display: block;
    height: 100%;
    width: ${function width(p) { return `${Math.round(p.$ratio * 100)}%`; }};
    background: ${function fill(p) { return p.$state === 'over' ? p.theme.colors.danger : p.$state === 'close' ? p.theme.colors.warning : p.theme.colors.primary; }};
  }
`;

const Net = styled.span`
  font-variant-numeric: tabular-nums;
  font-weight: 700;
  white-space: nowrap;
  color: ${function tone(p) { return p.$value > 0 ? p.theme.colors.success : p.$value < 0 ? p.theme.colors.danger : p.theme.colors.textMuted; }};
`;

const BUDGET_TEXT = { ok: 'On track', close: 'Close to the budget', over: 'Over budget' };

function netText(value, currency) {
  if (value > 0) return `is owed ${formatMoney(value, currency)}`;
  if (value < 0) return `owes ${formatMoney(-value, currency)}`;
  return 'settled up';
}

export default function MoneyTab({ trip, meId }) {
  const dispatch = useDispatch();
  const toast = useToast();
  const [confirmDialog, confirm] = useConfirm();
  const money = useSelector(selectMoney);
  const summary = useSelector(selectMoneySummary);
  const [expenseDialog, setExpenseDialog] = useState(null);
  const [settleDialog, setSettleDialog] = useState(null);
  const canEdit = hasPermission(trip.permissions, 'expenses.edit');
  // React 19's useOptimistic: a deleted expense disappears at once. While the
  // transition runs the list is "the store minus pending deletes"; when it
  // ends React falls back to the store, which no longer has it (success) or
  // still has it (failure: it reappears, with an error toast).
  const [, startTransition] = useTransition();
  const [visibleExpenses, hideExpense] = useOptimistic(money.expenses, function withoutExpense(list, expenseId) {
    return list.filter(function others(e) { return e.id !== expenseId; });
  });
  const currency = trip.currency;

  useEffect(function load() {
    dispatch(fetchMoney(trip.id));
  }, [dispatch, trip.id]);

  const names = useMemo(function nameMap() {
    const map = new Map(trip.members.map(function entry(m) { return [m.user.id, m.user.name]; }));
    for (const b of money.balances) if (!map.has(b.user.id)) map.set(b.user.id, b.user.name);
    return map;
  }, [trip.members, money.balances]);

  const budget = budgetState(summary.totalMinor, trip.budgetMinor);
  const mine = money.balances.find(function me(b) { return b.user.id === meId; });

  const closeExpense = useCallback(function close() { setExpenseDialog(null); }, []);
  const closeSettle = useCallback(function close() { setSettleDialog(null); }, []);

  async function handleDelete(expense) {
    const yes = await confirm({ title: 'Delete expense?', message: `Delete “${expense.description}” (${formatMoney(expense.amountMinor, currency)})? Everyone’s balance changes back.`, confirmLabel: 'Delete', danger: true });
    if (!yes) return;
    startTransition(async function removeExpense() {
      hideExpense(expense.id);
      try {
        await dispatch(deleteExpense(expense.id)).unwrap();
        toast.show('Expense deleted');
      } catch (problem) {
        toast.show(`Couldn’t delete “${expense.description}”: ${problem.message}`, 'error');
      }
    });
  }

  async function handleUndoSettlement(settlement) {
    const yes = await confirm({ title: 'Remove this payment?', message: `${names.get(settlement.from)} paid ${names.get(settlement.to)} ${formatMoney(settlement.amountMinor, currency)}. Remove it if it was recorded by mistake.`, confirmLabel: 'Remove', danger: true });
    if (!yes) return;
    try {
      await dispatch(removeSettlement(settlement.id)).unwrap();
      toast.show('Payment removed');
    } catch (problem) {
      toast.show(problem.message, 'error');
    }
  }

  if (money.status === 'error') return <Alert tone="error">{money.error.message}</Alert>;
  if (money.status !== 'ready' || money.tripId !== trip.id) return <Spinner label="Loading expenses…" />;

  return (
    <Grid>
      <Panel aria-labelledby="expenses-heading">
        <Row style={{ justifyContent: 'space-between' }}>
          <h2 id="expenses-heading">Expenses</h2>
          {canEdit && <Button onClick={function add() { setExpenseDialog({ expense: null }); }}>Add expense</Button>}
        </Row>
        {visibleExpenses.length === 0 ? (
          <Muted>No expenses yet. {canEdit ? 'Add the first one: who paid, how much, and who shares it.' : 'Editors and owners can add them.'}</Muted>
        ) : (
          <ul>
            {visibleExpenses.map(function row(e) {
              return (
                <li key={e.id}>
                  <div className="line">
                    <strong>{e.description}</strong>
                    <span className="amount">{formatMoney(e.amountMinor, currency)}</span>
                  </div>
                  <Muted style={{ margin: '2px 0' }}>
                    {formatDay(e.date)} · {CATEGORY_TEXT[e.category]} · paid by {names.get(e.paidBy) || 'a former member'} · {SPLIT_TEXT[e.splitMode].toLowerCase()} between {e.shares.length}
                  </Muted>
                  {canEdit && (
                    <Row>
                      <Button $variant="ghost" $size="sm" onClick={function edit() { setExpenseDialog({ expense: e }); }} aria-label={`Edit ${e.description}`}>Edit</Button>
                      <Button $variant="ghost" $size="sm" onClick={function remove() { handleDelete(e); }} aria-label={`Delete ${e.description}`}>Delete</Button>
                    </Row>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <div className="side">
        <Panel aria-labelledby="budget-heading">
          <h2 id="budget-heading">Budget</h2>
          <div className="line">
            <span>Spent</span>
            <span className="amount">{formatMoney(summary.totalMinor, currency)}{trip.budgetMinor ? ` of ${formatMoney(trip.budgetMinor, currency)}` : ''}</span>
          </div>
          {budget.state !== 'none' && (
            <>
              <Bar $ratio={budget.ratio} $state={budget.state} aria-hidden="true"><span /></Bar>
              <p style={{ margin: 0 }}>
                <strong>{BUDGET_TEXT[budget.state]}</strong>
                {' · '}{budget.leftMinor >= 0 ? `${formatMoney(budget.leftMinor, currency)} left` : `${formatMoney(-budget.leftMinor, currency)} over`}
              </p>
            </>
          )}
          {summary.byCategory.length > 0 && (
            <ul style={{ marginTop: 8 }} aria-label="Spent by category">
              {summary.byCategory.map(function category(c) {
                return <li key={c.category} className="line"><span>{CATEGORY_TEXT[c.category]} ({c.count})</span><span className="amount">{formatMoney(c.totalMinor, currency)}</span></li>;
              })}
            </ul>
          )}
        </Panel>

        <Panel aria-labelledby="balances-heading">
          <h2 id="balances-heading">Balances</h2>
          {mine && <p style={{ marginTop: 0 }}>You {netText(mine.netMinor, currency).replace('is owed', 'are owed').replace('owes', 'owe')}.</p>}
          <ul>
            {money.balances.map(function balance(b) {
              return (
                <li key={b.user.id} className="line">
                  <span>{b.user.name}{b.isMember ? '' : ' (left the trip)'}</span>
                  <Net $value={b.netMinor}>{netText(b.netMinor, currency)}</Net>
                </li>
              );
            })}
          </ul>
          <h3 style={{ fontSize: 15, margin: '16px 0 4px' }}>To settle up</h3>
          {money.suggestions.length === 0 ? <Muted>Everyone is settled up.</Muted> : (
            <ul aria-label="Suggested payments">
              {money.suggestions.map(function suggestion(s) {
                return (
                  <li key={`${s.from.id}-${s.to.id}`}>
                    <div className="line">
                      <span>{s.from.name} pays {s.to.name}</span>
                      <span className="amount">{formatMoney(s.amountMinor, currency)}</span>
                    </div>
                    {canEdit && <Button $variant="secondary" $size="sm" onClick={function record() { setSettleDialog({ suggestion: s }); }} aria-label={`Record that ${s.from.name} paid ${s.to.name}`}>Record payment</Button>}
                  </li>
                );
              })}
            </ul>
          )}
          {money.suggestions.length > 1 && <Muted>The fewest payments we could find: at most one less than the number of people with a balance.</Muted>}
          {canEdit && <Button $variant="ghost" $size="sm" onClick={function other() { setSettleDialog({ suggestion: null }); }}>Record another payment</Button>}
        </Panel>

        {money.settlements.length > 0 && (
          <Panel aria-labelledby="payments-heading">
            <h2 id="payments-heading">Payments recorded</h2>
            <ul>
              {money.settlements.map(function settlement(s) {
                return (
                  <li key={s.id}>
                    <div className="line">
                      <span>{names.get(s.from) || 'A former member'} paid {names.get(s.to) || 'a former member'}</span>
                      <span className="amount">{formatMoney(s.amountMinor, currency)}</span>
                    </div>
                    {s.note && <Muted style={{ margin: '2px 0' }}>{s.note}</Muted>}
                    {canEdit && <Button $variant="ghost" $size="sm" onClick={function undo() { handleUndoSettlement(s); }}>Remove</Button>}
                  </li>
                );
              })}
            </ul>
          </Panel>
        )}
      </div>

      <ExpenseDialog open={Boolean(expenseDialog)} onClose={closeExpense} trip={trip} expense={expenseDialog && expenseDialog.expense} meId={meId} />
      <SettleDialog open={Boolean(settleDialog)} onClose={closeSettle} trip={trip} suggestion={settleDialog && settleDialog.suggestion} />
      {confirmDialog}
    </Grid>
  );
}
