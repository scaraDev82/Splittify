export function calculateGroupBalances(expenses, recordedSettlements = []) {
  const net = new Map();

  for (const expense of expenses) {
    const paidBy = expense.paid_by_user_id;
    const participants = expense.expense_participants ?? [];
    if (!participants.length) {
      continue;
    }

    net.set(paidBy, (net.get(paidBy) ?? 0) + expense.amount_cents);
    for (const participant of participants) {
      net.set(
        participant.user_id,
        (net.get(participant.user_id) ?? 0) - participant.share_cents,
      );
    }
  }

  for (const settlement of recordedSettlements) {
    net.set(
      settlement.from_user_id,
      (net.get(settlement.from_user_id) ?? 0) + settlement.amount_cents,
    );
    net.set(
      settlement.to_user_id,
      (net.get(settlement.to_user_id) ?? 0) - settlement.amount_cents,
    );
  }

  const creditors = [];
  const debtors = [];

  for (const [userId, balance] of net.entries()) {
    if (balance > 0) {
      creditors.push({ userId, amount: balance });
    } else if (balance < 0) {
      debtors.push({ userId, amount: Math.abs(balance) });
    }
  }

  creditors.sort((a, b) => b.amount - a.amount);
  debtors.sort((a, b) => b.amount - a.amount);

  const suggestedPayments = [];
  let creditorIndex = 0;
  let debtorIndex = 0;

  while (creditorIndex < creditors.length && debtorIndex < debtors.length) {
    const creditor = creditors[creditorIndex];
    const debtor = debtors[debtorIndex];
    const transfer = Math.min(creditor.amount, debtor.amount);

    suggestedPayments.push({
      from: debtor.userId,
      to: creditor.userId,
      amount_cents: transfer,
    });

    creditor.amount -= transfer;
    debtor.amount -= transfer;

    if (creditor.amount === 0) {
      creditorIndex += 1;
    }
    if (debtor.amount === 0) {
      debtorIndex += 1;
    }
  }

  return suggestedPayments;
}

export function splitAmountAcrossParticipants(amountCents, participantIds) {
  const baseShare = Math.floor(amountCents / participantIds.length);
  const remainder = amountCents % participantIds.length;

  return participantIds.map((userId, index) => ({
    user_id: userId,
    share_cents: baseShare + (index < remainder ? 1 : 0),
  }));
}
