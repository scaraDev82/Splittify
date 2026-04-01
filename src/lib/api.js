import { supabase } from "./supabase";
import { splitAmountAcrossParticipants } from "./settlements";

export async function fetchDashboardData(userId, email) {
  const normalizedEmail = email?.trim().toLowerCase() ?? "";
  await acceptPendingInvites(normalizedEmail);

  const groupsResult = await supabase
    .from("groups")
    .select(
      `
      id,
      name,
      created_at,
      group_members!inner (
        user_id
      )
    `,
    )
    .eq("group_members.user_id", userId)
    .order("created_at", { ascending: false });

  if (groupsResult.error) {
    throw groupsResult.error;
  }

  const groups = groupsResult.data ?? [];
  const groupIds = groups.map((group) => group.id);

  if (!groupIds.length) {
    return [];
  }

  const [membersResult, expensesResult] = await Promise.all([
    supabase
      .from("group_members")
      .select("group_id, user_id, role, profiles(id, email, full_name)")
      .in("group_id", groupIds),
    supabase
      .from("expenses")
      .select("id, group_id, title, amount_cents, paid_by_user_id, created_at")
      .in("group_id", groupIds)
      .order("created_at", { ascending: false }),
  ]);

  if (membersResult.error) {
    throw membersResult.error;
  }
  if (expensesResult.error) {
    throw expensesResult.error;
  }
  const membersByGroupId = groupBy(membersResult.data ?? [], "group_id");
  const expensesByGroupId = groupBy(expensesResult.data ?? [], "group_id");

  return groups.map((group) => ({
    ...group,
    members: membersByGroupId.get(group.id) ?? [],
    expenses: expensesByGroupId.get(group.id) ?? [],
  }));
}

export async function fetchGroupDetails(groupId, email) {
  const normalizedEmail = email?.trim().toLowerCase() ?? "";
  await acceptPendingInvites(normalizedEmail);

  const groupResult = await supabase
    .from("groups")
    .select("id, name, created_at")
    .eq("id", groupId)
    .single();

  if (groupResult.error) {
    throw groupResult.error;
  }

  const [membersResult, invitesResult, expensesResult, settlementsResult] = await Promise.all([
    supabase
      .from("group_members")
      .select("group_id, user_id, role, profiles(id, email, full_name)")
      .eq("group_id", groupId)
      .order("joined_at", { ascending: true }),
    supabase
      .from("group_invites")
      .select("id, email, status, invited_at")
      .eq("group_id", groupId)
      .order("invited_at", { ascending: false }),
    supabase
      .from("expenses")
      .select(
        `
        id,
        group_id,
        title,
        description,
        amount_cents,
        paid_by_user_id,
        created_at,
        expense_participants (
          user_id,
          share_cents
        )
      `,
      )
      .eq("group_id", groupId)
      .order("created_at", { ascending: false }),
    supabase
      .from("settlements")
      .select("id, group_id, from_user_id, to_user_id, amount_cents, created_at")
      .eq("group_id", groupId)
      .order("created_at", { ascending: false }),
  ]);

  if (membersResult.error) {
    throw membersResult.error;
  }
  if (invitesResult.error) {
    throw invitesResult.error;
  }
  if (expensesResult.error) {
    throw expensesResult.error;
  }
  if (settlementsResult.error) {
    throw settlementsResult.error;
  }

  return {
    ...groupResult.data,
    members: membersResult.data ?? [],
    invites: invitesResult.data ?? [],
    expenses: expensesResult.data ?? [],
    settlements: settlementsResult?.data ?? [],
  };
}

export async function createGroup({ name, userId }) {
  const result = await supabase.rpc("create_group_with_owner", {
    group_name: name,
    owner_user_id: userId,
  });

  if (result.error) {
    throw result.error;
  }

  return { id: result.data };
}

export async function deleteGroup(groupId) {
  const result = await supabase.rpc("delete_group_as_owner", {
    target_group_id: groupId,
  });
  if (result.error) {
    throw result.error;
  }
}

export async function inviteToGroup({ groupId, email }) {
  const normalizedEmail = email.trim().toLowerCase();
  const result = await supabase.from("group_invites").insert({
    group_id: groupId,
    email: normalizedEmail,
    status: "pending",
  });

  if (result.error) {
    throw result.error;
  }
}

export async function createExpense({
  groupId,
  title,
  description,
  amountCents,
  paidByUserId,
  participantIds,
  participantShares,
}) {
  const shares =
    participantShares ?? splitAmountAcrossParticipants(amountCents, participantIds);
  const result = await supabase.rpc("create_expense_with_participants", {
    target_group_id: groupId,
    expense_title: title,
    expense_description: description,
    expense_amount_cents: amountCents,
    payer_user_id: paidByUserId,
    participant_shares: shares,
  });

  if (result.error) {
    throw result.error;
  }

  return result.data;
}

export async function recordSettlement({
  groupId,
  fromUserId,
  toUserId,
  amountCents,
}) {
  const result = await supabase.rpc("record_settlement", {
    target_group_id: groupId,
    settlement_from_user_id: fromUserId,
    settlement_to_user_id: toUserId,
    settlement_amount_cents: amountCents,
  });

  if (result.error) {
    throw result.error;
  }

  return result.data;
}

async function acceptPendingInvites(email) {
  if (!email) {
    return;
  }

  const invitesResult = await supabase
    .from("group_invites")
    .select("id")
    .eq("email", email)
    .eq("status", "pending");

  if (invitesResult.error) {
    throw invitesResult.error;
  }

  for (const invite of invitesResult.data ?? []) {
    const acceptResult = await supabase.rpc("accept_group_invite", {
      invite_id: invite.id,
    });

    if (acceptResult.error && acceptResult.error.code !== "PGRST116") {
      throw acceptResult.error;
    }
  }
}

function groupBy(items, key) {
  const output = new Map();
  for (const item of items) {
    const bucketKey = item[key];
    const bucket = output.get(bucketKey) ?? [];
    bucket.push(item);
    output.set(bucketKey, bucket);
  }
  return output;
}
