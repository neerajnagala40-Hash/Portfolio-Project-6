import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { emptyExpenseForm, formFromExpense, expenseFormReducer, expensePayload } from '../src/features/money/expense-form.js';

const members = [{ user: { id: 'a', name: 'Ann' } }, { user: { id: 'b', name: 'Ben' } }, { user: { id: 'c', name: 'Cy' } }];

function filled(changes = []) {
  let form = emptyExpenseForm({ members, meId: 'a', date: '2027-04-14' });
  form = expenseFormReducer(form, { type: 'set', field: 'description', value: ' Dinner ' });
  form = expenseFormReducer(form, { type: 'set', field: 'amount', value: '1,250.50' });
  for (const change of changes) form = expenseFormReducer(form, change);
  return form;
}

describe('expense form', function suite() {
  it('builds an equal split of everyone by default, parsing money as text', function equal() {
    const { payload } = expensePayload(filled(), members, 'INR');
    assert.deepEqual(payload, { description: 'Dinner', amountMinor: 125050, category: 'food', date: '2027-04-14', paidBy: 'a', split: { mode: 'equal', participants: [{ user: 'a' }, { user: 'b' }, { user: 'c' }] } });
  });

  it('leaves out people who are unticked, and keeps member order', function subset() {
    const { payload } = expensePayload(filled([{ type: 'person', userId: 'b', field: 'included', value: false }]), members, 'INR');
    assert.deepEqual(payload.split.participants.map(function u(p) { return p.user; }), ['a', 'c']);
    const none = expensePayload(filled([{ type: 'everyone', value: false }]), members, 'INR');
    assert.equal(none.errors.split, 'Choose at least one person to split with');
  });

  it('checks shares and exact amounts', function modes() {
    const shares = expensePayload(filled([{ type: 'set', field: 'mode', value: 'shares' }, { type: 'person', userId: 'a', field: 'weight', value: '2' }]), members, 'INR');
    assert.deepEqual(shares.payload.split.participants.map(function w(p) { return p.weight; }), [2, 1, 1]);
    const badShares = expensePayload(filled([{ type: 'set', field: 'mode', value: 'shares' }, { type: 'person', userId: 'a', field: 'weight', value: '1.5' }]), members, 'INR');
    assert.match(badShares.errors.split, /whole numbers/);

    const exact = [{ type: 'set', field: 'mode', value: 'exact' }, { type: 'person', userId: 'a', field: 'amount', value: '1000' }, { type: 'person', userId: 'b', field: 'amount', value: '250.50' }, { type: 'person', userId: 'c', field: 'included', value: false }];
    assert.deepEqual(expensePayload(filled(exact), members, 'INR').payload.split.participants, [{ user: 'a', amountMinor: 100000 }, { user: 'b', amountMinor: 25050 }]);
    const short = expensePayload(filled([...exact, { type: 'person', userId: 'b', field: 'amount', value: '250' }]), members, 'INR');
    assert.equal(short.errors.split, 'The amounts must add up to the total');
  });

  it('refuses bad amounts and blanks', function invalid() {
    const form = expenseFormReducer(filled(), { type: 'set', field: 'amount', value: '12.345' });
    assert.ok(expensePayload(form, members, 'INR').errors.amountMinor);
    assert.ok(expensePayload(expenseFormReducer(form, { type: 'set', field: 'amount', value: '12.5' }), members, 'JPY').errors.amountMinor, 'yen has no decimals');
    assert.ok(expensePayload(expenseFormReducer(filled(), { type: 'set', field: 'description', value: '  ' }), members, 'INR').errors.description);
  });

  it('loads an expense back into the form', function load() {
    const form = formFromExpense({ description: 'Taxi', amountMinor: 900, category: 'transport', date: '2027-04-15', paidBy: 'b', splitMode: 'shares', shares: [{ user: 'a', amountMinor: 600, weight: 2, requestedMinor: null }, { user: 'b', amountMinor: 300, weight: 1, requestedMinor: null }] }, members, 'EUR');
    assert.equal(form.amount, '9.00');
    assert.deepEqual(form.people.c, { included: false, weight: '1', amount: '' });
    assert.deepEqual(expensePayload(form, members, 'EUR').payload.split, { mode: 'shares', participants: [{ user: 'a', weight: 2 }, { user: 'b', weight: 1 }] });
  });
});
