import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";
import { Field, InlineMessage } from "../components/Forms";
import {
  createExpense,
  fetchGroupDetails,
  inviteToGroup,
  recordSettlement,
} from "../lib/api";
import { formatCurrency, parseAmountToCents } from "../lib/currency";
import { calculateGroupBalances } from "../lib/settlements";

const initialExpenseForm = {
  title: "",
  description: "",
  amount: "",
  paidByUserId: "",
  splitType: "equal",
  participantIds: [],
  exactShares: {},
};

const initialSettlementForm = {
  fromUserId: "",
  toUserId: "",
  amount: "",
};

export function GroupPage() {
  const { groupId } = useParams();
  const { user } = useAuth();
  const [group, setGroup] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [expenseForm, setExpenseForm] = useState(initialExpenseForm);
  const [settlementForm, setSettlementForm] = useState(initialSettlementForm);
  const [busy, setBusy] = useState("");

  async function loadGroup() {
    setLoading(true);
    setError("");
    try {
      const data = await fetchGroupDetails(groupId, user.email);
      setGroup(data);
      setExpenseForm((current) => ({
        ...current,
        paidByUserId: current.paidByUserId || data.members[0]?.user_id || "",
        participantIds:
          current.participantIds.length > 0
            ? current.participantIds
            : data.members.map((member) => member.user_id),
        exactShares: syncExactShares(
          current.exactShares,
          current.participantIds.length > 0
            ? current.participantIds
            : data.members.map((member) => member.user_id),
          ),
      }));
      setSettlementForm((current) => ({
        fromUserId: current.fromUserId || data.members[0]?.user_id || "",
        toUserId:
          current.toUserId ||
          data.members.find((member) => member.user_id !== (current.fromUserId || data.members[0]?.user_id))
            ?.user_id ||
          "",
        amount: current.amount,
      }));
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadGroup();
  }, [groupId, user.email]);

  async function handleInvite(event) {
    event.preventDefault();
    setBusy("invite");
    setError("");
    try {
      await inviteToGroup({ groupId, email: inviteEmail });
      setInviteEmail("");
      await loadGroup();
    } catch (inviteError) {
      setError(inviteError.message);
    } finally {
      setBusy("");
    }
  }

  async function handleCreateExpense(event) {
    event.preventDefault();
    setBusy("expense");
    setError("");
    try {
      if (expenseForm.participantIds.length === 0) {
        throw new Error("Select at least one participant.");
      }

      const amountCents = parseAmountToCents(expenseForm.amount);
      const participantShares =
        expenseForm.splitType === "exact"
          ? buildExactShares(expenseForm.exactShares, expenseForm.participantIds, amountCents)
          : undefined;

      await createExpense({
        groupId,
        title: expenseForm.title.trim(),
        description: expenseForm.description.trim(),
        amountCents,
        paidByUserId: expenseForm.paidByUserId,
        participantIds: expenseForm.participantIds,
        participantShares,
      });

      setExpenseForm({
        ...initialExpenseForm,
        paidByUserId: group.members[0]?.user_id ?? "",
        participantIds: group.members.map((member) => member.user_id),
        exactShares: buildDefaultExactShares(group.members.map((member) => member.user_id)),
      });
      await loadGroup();
    } catch (createError) {
      setError(createError.message);
    } finally {
      setBusy("");
    }
  }

  async function handleRecordSettlement(event) {
    event.preventDefault();
    setBusy("settlement");
    setError("");

    try {
      if (!settlementForm.fromUserId || !settlementForm.toUserId) {
        throw new Error("Choose who paid and who received the payment.");
      }

      if (settlementForm.fromUserId === settlementForm.toUserId) {
        throw new Error("Settlement users must be different.");
      }

      await recordSettlement({
        groupId,
        fromUserId: settlementForm.fromUserId,
        toUserId: settlementForm.toUserId,
        amountCents: parseAmountToCents(settlementForm.amount),
      });

      setSettlementForm({
        fromUserId: group.members[0]?.user_id ?? "",
        toUserId: group.members.find((member) => member.user_id !== group.members[0]?.user_id)?.user_id ?? "",
        amount: "",
      });
      await loadGroup();
    } catch (settlementError) {
      setError(settlementError.message);
    } finally {
      setBusy("");
    }
  }

  function toggleParticipant(userId) {
    setExpenseForm((current) => ({
      ...current,
      participantIds: toggleParticipantId(current.participantIds, userId),
      exactShares: syncExactShares(
        current.exactShares,
        toggleParticipantId(current.participantIds, userId),
      ),
    }));
  }

  function updateExactShare(userId, value) {
    setExpenseForm((current) => ({
      ...current,
      exactShares: {
        ...current.exactShares,
        [userId]: value,
      },
    }));
  }

  if (loading) {
    return <div className="card">Loading group...</div>;
  }

  if (!group) {
    return <div className="card">Group not found.</div>;
  }

  const memberDirectory = new Map(
    group.members.map((member) => [
      member.user_id,
      member.profiles?.full_name || member.profiles?.email || "Unknown member",
    ]),
  );
  const suggestedPayments = calculateGroupBalances(group.expenses, group.settlements ?? []);

  return (
    <div className="group-grid">
      <div className="group-main stack">
        <div className="card stack">
          <Link className="back-link" to="/dashboard">
            Back to dashboard
          </Link>
          <div className="section-heading">
            <div>
              <p className="eyebrow">Group</p>
              <h1>{group.name}</h1>
            </div>
            <span className="pill">{group.members.length} members</span>
          </div>
          <InlineMessage tone="error">{error}</InlineMessage>
        </div>

        <section className="card stack">
          <div className="section-heading">
            <h2>Add expense</h2>
          </div>
          <form className="stack" onSubmit={handleCreateExpense}>
            <div className="two-column">
              <Field label="Title" htmlFor="expenseTitle">
                <input
                  id="expenseTitle"
                  value={expenseForm.title}
                  onChange={(event) =>
                    setExpenseForm((current) => ({
                      ...current,
                      title: event.target.value,
                    }))
                  }
                  placeholder="Groceries"
                  required
                />
              </Field>
              <Field label="Amount" htmlFor="expenseAmount" hint="Example: 48.90">
                <input
                  id="expenseAmount"
                  value={expenseForm.amount}
                  onChange={(event) =>
                    setExpenseForm((current) => ({
                      ...current,
                      amount: event.target.value,
                    }))
                  }
                  inputMode="decimal"
                  placeholder="0.00"
                  required
                />
              </Field>
            </div>

            <Field label="Description" htmlFor="expenseDescription">
              <textarea
                id="expenseDescription"
                value={expenseForm.description}
                onChange={(event) =>
                  setExpenseForm((current) => ({
                    ...current,
                    description: event.target.value,
                  }))
                }
                placeholder="Optional note"
                rows="3"
              />
            </Field>

            <Field label="Paid by" htmlFor="paidByUserId">
              <select
                id="paidByUserId"
                value={expenseForm.paidByUserId}
                onChange={(event) =>
                  setExpenseForm((current) => ({
                    ...current,
                    paidByUserId: event.target.value,
                  }))
                }
                required
              >
                {group.members.map((member) => (
                  <option key={member.user_id} value={member.user_id}>
                    {memberDirectory.get(member.user_id)}
                  </option>
                ))}
              </select>
            </Field>

            <fieldset className="split-type-panel">
              <legend>Split type</legend>
              <div className="split-type-toggle">
                <label className="split-option">
                  <input
                    type="radio"
                    name="splitType"
                    checked={expenseForm.splitType === "equal"}
                    onChange={() =>
                      setExpenseForm((current) => ({
                        ...current,
                        splitType: "equal",
                      }))
                    }
                  />
                  <span>Equal split</span>
                </label>
                <label className="split-option">
                  <input
                    type="radio"
                    name="splitType"
                    checked={expenseForm.splitType === "exact"}
                    onChange={() =>
                      setExpenseForm((current) => ({
                        ...current,
                        splitType: "exact",
                      }))
                    }
                  />
                  <span>Exact amounts</span>
                </label>
              </div>
            </fieldset>

            <fieldset className="checkbox-panel">
              <legend>Split between</legend>
              <div className="checkbox-list">
                {group.members.map((member) => (
                  <label key={member.user_id} className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={expenseForm.participantIds.includes(member.user_id)}
                      onChange={() => toggleParticipant(member.user_id)}
                    />
                    <span>{memberDirectory.get(member.user_id)}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            {expenseForm.splitType === "exact" ? (
              <fieldset className="checkbox-panel">
                <legend>Exact amount per person</legend>
                <div className="exact-share-list">
                  {expenseForm.participantIds.map((participantId) => (
                    <label key={participantId} className="exact-share-row">
                      <span>{memberDirectory.get(participantId)}</span>
                      <input
                        value={expenseForm.exactShares[participantId] ?? ""}
                        onChange={(event) =>
                          updateExactShare(participantId, event.target.value)
                        }
                        inputMode="decimal"
                        placeholder="0.00"
                      />
                    </label>
                  ))}
                </div>
              </fieldset>
            ) : null}

            <button className="primary-button" type="submit" disabled={busy === "expense"}>
              {busy === "expense" ? "Saving..." : "Add expense"}
            </button>
          </form>
        </section>

        <section className="card stack">
          <div className="section-heading">
            <h2>Expenses</h2>
          </div>
          {group.expenses.length ? (
            <div className="expense-list">
              {group.expenses.map((expense) => (
                <article key={expense.id} className="expense-row">
                  <div>
                    <h3>{expense.title}</h3>
                    <p className="muted">
                      Paid by {memberDirectory.get(expense.paid_by_user_id)}
                      {expense.description ? ` • ${expense.description}` : ""}
                    </p>
                  </div>
                  <strong>{formatCurrency(expense.amount_cents)}</strong>
                </article>
              ))}
            </div>
          ) : (
            <p className="muted">No expenses yet.</p>
          )}
        </section>
      </div>

      <aside className="group-sidebar stack">
        <section className="card stack">
          <div className="section-heading">
            <h2>Members</h2>
          </div>
          <div className="member-list">
            {group.members.map((member) => (
              <div key={member.user_id} className="member-row">
                <div>
                  <strong>{memberDirectory.get(member.user_id)}</strong>
                  <p className="muted">{member.profiles?.email}</p>
                </div>
                <span className="pill">{member.role}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="card stack">
          <div className="section-heading">
            <h2>Invite by email</h2>
          </div>
          <form className="stack" onSubmit={handleInvite}>
            <Field label="Email" htmlFor="inviteEmail">
              <input
                id="inviteEmail"
                type="email"
                value={inviteEmail}
                onChange={(event) => setInviteEmail(event.target.value)}
                placeholder="friend@example.com"
                required
              />
            </Field>
            <button className="secondary-button" type="submit" disabled={busy === "invite"}>
              {busy === "invite" ? "Inviting..." : "Send invite"}
            </button>
          </form>
          {group.invites.length ? (
            <div className="invite-list">
              {group.invites.map((invite) => (
                <div key={invite.id} className="invite-row">
                  <span>{invite.email}</span>
                  <span className="pill">{invite.status}</span>
                </div>
              ))}
            </div>
          ) : null}
        </section>

        <section className="card stack">
          <div className="section-heading">
            <h2>Suggested payments</h2>
          </div>
          <p className="muted">
            Debts are simplified automatically, so chains like A owes B and B owes C are reduced to the fewest payments needed.
          </p>
          {suggestedPayments.length ? (
            <div className="balance-list">
              {suggestedPayments.map((balance) => (
                <div key={`${balance.from}-${balance.to}`} className="balance-row">
                  <span>
                    {memberDirectory.get(balance.from)} owes {memberDirectory.get(balance.to)}
                  </span>
                  <strong>{formatCurrency(balance.amount_cents)}</strong>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted">Everyone is settled up.</p>
          )}
        </section>

        <section className="card stack">
          <div className="section-heading">
            <h2>Record settlement</h2>
          </div>
          <form className="stack" onSubmit={handleRecordSettlement}>
            <div className="two-column">
              <Field label="Paid by" htmlFor="settlementFromUserId">
                <select
                  id="settlementFromUserId"
                  value={settlementForm.fromUserId}
                  onChange={(event) =>
                    setSettlementForm((current) => ({
                      ...current,
                      fromUserId: event.target.value,
                    }))
                  }
                  required
                >
                  {group.members.map((member) => (
                    <option key={member.user_id} value={member.user_id}>
                      {memberDirectory.get(member.user_id)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Received by" htmlFor="settlementToUserId">
                <select
                  id="settlementToUserId"
                  value={settlementForm.toUserId}
                  onChange={(event) =>
                    setSettlementForm((current) => ({
                      ...current,
                      toUserId: event.target.value,
                    }))
                  }
                  required
                >
                  {group.members.map((member) => (
                    <option key={member.user_id} value={member.user_id}>
                      {memberDirectory.get(member.user_id)}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="Amount" htmlFor="settlementAmount" hint="Example: 24.50">
              <input
                id="settlementAmount"
                value={settlementForm.amount}
                onChange={(event) =>
                  setSettlementForm((current) => ({
                    ...current,
                    amount: event.target.value,
                  }))
                }
                inputMode="decimal"
                placeholder="0.00"
                required
              />
            </Field>
            <button className="secondary-button" type="submit" disabled={busy === "settlement"}>
              {busy === "settlement" ? "Recording..." : "Record payment"}
            </button>
          </form>

          {group.settlements?.length ? (
            <div className="settlement-list">
              {group.settlements.map((settlement) => (
                <div key={settlement.id} className="balance-row">
                  <span>
                    {memberDirectory.get(settlement.from_user_id)} paid{" "}
                    {memberDirectory.get(settlement.to_user_id)}
                  </span>
                  <strong>{formatCurrency(settlement.amount_cents)}</strong>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted">No settlements recorded yet.</p>
          )}
        </section>
      </aside>
    </div>
  );
}

function toggleParticipantId(participantIds, userId) {
  return participantIds.includes(userId)
    ? participantIds.filter((id) => id !== userId)
    : [...participantIds, userId];
}

function buildDefaultExactShares(participantIds) {
  return Object.fromEntries(participantIds.map((participantId) => [participantId, ""]));
}

function syncExactShares(currentShares, participantIds) {
  return participantIds.reduce((shares, participantId) => {
    shares[participantId] = currentShares[participantId] ?? "";
    return shares;
  }, {});
}

function buildExactShares(exactShares, participantIds, amountCents) {
  const shares = participantIds.map((participantId) => ({
    user_id: participantId,
    share_cents: parseAmountToCents(exactShares[participantId] ?? "0"),
  }));

  const totalShares = shares.reduce((sum, share) => sum + share.share_cents, 0);
  if (totalShares !== amountCents) {
    throw new Error("Exact split amounts must add up to the total expense.");
  }

  return shares;
}
