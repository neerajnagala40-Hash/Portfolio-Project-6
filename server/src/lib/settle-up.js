// Settle up: who pays whom so that every balance reaches zero (B8).
//
// balances: { memberId: net } in integer minor units. Positive = the group
// owes them (a creditor), negative = they owe the group (a debtor). The
// balances must sum to zero.
//
// Greedy with two max-heaps: take the biggest debtor and the biggest
// creditor, the debtor pays min(owed, due), and whoever still has a balance
// goes back into its heap. Every payment zeroes at least one person, so
// there are AT MOST n − 1 payments for n people with a non-zero balance.
// O(n log n) time, O(n) space.
//
// It is NOT guaranteed to be the minimum number of payments: finding the
// minimum means splitting people into as many zero-sum groups as possible,
// a subset-sum style problem that is NP-hard. Greedy is the usual practical
// choice: few payments, fast, and every amount is a whole number.
import MinHeap from './min-heap.js';

function biggestFirst(a, b) {
  return b.amount - a.amount || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

export function settleUp(balances) {
  const entries = balances instanceof Map ? [...balances] : Object.entries(balances);
  let sum = 0;
  for (const [, value] of entries) {
    if (!Number.isSafeInteger(value)) throw new Error('Balances must be whole numbers of minor units');
    sum += value;
  }
  if (sum !== 0) throw new Error(`Balances must sum to zero (they sum to ${sum})`);

  // A max-heap is the min-heap with the comparison flipped; ties broken by
  // id so the same balances always give the same payments.
  const creditors = new MinHeap(biggestFirst);
  const debtors = new MinHeap(biggestFirst);
  for (const [id, value] of entries) {
    if (value > 0) creditors.push({ id: String(id), amount: value });
    else if (value < 0) debtors.push({ id: String(id), amount: -value });
  }

  const transfers = [];
  while (creditors.size > 0 && debtors.size > 0) {
    const creditor = creditors.pop();
    const debtor = debtors.pop();
    const amount = Math.min(creditor.amount, debtor.amount);
    transfers.push({ from: debtor.id, to: creditor.id, amountMinor: amount });
    if (creditor.amount > amount) creditors.push({ id: creditor.id, amount: creditor.amount - amount });
    if (debtor.amount > amount) debtors.push({ id: debtor.id, amount: debtor.amount - amount });
  }
  return transfers;
}
