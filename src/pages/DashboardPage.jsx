import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";
import { Field, InlineMessage } from "../components/Forms";
import { createGroup, deleteGroup, fetchDashboardData } from "../lib/api";
import { formatCurrency } from "../lib/currency";

export function DashboardPage() {
  const { user } = useAuth();
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [groupName, setGroupName] = useState("");
  const [creating, setCreating] = useState(false);
  const [deletingGroupId, setDeletingGroupId] = useState("");

  async function loadDashboard() {
    setLoading(true);
    setError("");
    try {
      const data = await fetchDashboardData(user.id, user.email);
      setGroups(data);
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, [user.id]);

  async function handleCreateGroup(event) {
    event.preventDefault();
    setCreating(true);
    setError("");
    try {
      await createGroup({ name: groupName.trim(), userId: user.id });
      setGroupName("");
      await loadDashboard();
    } catch (createError) {
      setError(createError.message);
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteGroup(groupId, groupName) {
    const confirmed = window.confirm(
      `Delete "${groupName}"? This removes the group, its expenses, and invites.`,
    );
    if (!confirmed) {
      return;
    }

    setDeletingGroupId(groupId);
    setError("");
    try {
      await deleteGroup(groupId);
      await loadDashboard();
    } catch (deleteError) {
      setError(deleteError.message);
    } finally {
      setDeletingGroupId("");
    }
  }

  return (
    <div className="dashboard-grid">
      <section className="card stack">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Dashboard</p>
            <h1>Your groups</h1>
          </div>
          <span className="pill">{groups.length} active</span>
        </div>

        <form className="inline-form" onSubmit={handleCreateGroup}>
          <Field label="Create a new group" htmlFor="groupName">
            <input
              id="groupName"
              value={groupName}
              onChange={(event) => setGroupName(event.target.value)}
              placeholder="Summer in Lisbon"
              required
            />
          </Field>
          <button className="primary-button" type="submit" disabled={creating}>
            {creating ? "Creating..." : "Create group"}
          </button>
        </form>

        <InlineMessage tone="error">{error}</InlineMessage>

        {loading ? (
          <p className="muted">Loading groups...</p>
        ) : groups.length ? (
          <div className="group-list">
            {groups.map((group) => (
              <article key={group.id} className="group-card">
                <div className="group-card-top">
                  <Link to={`/groups/${group.id}`} className="group-card-link">
                    <h2>{group.name}</h2>
                  </Link>
                  <div className="group-card-actions">
                    <span className="pill">
                      {group.members.length} {group.members.length === 1 ? "member" : "members"}
                    </span>
                    {group.members.some(
                      (member) => member.user_id === user.id && member.role === "owner",
                    ) ? (
                      <button
                        className="ghost-danger-button"
                        type="button"
                        disabled={deletingGroupId === group.id}
                        onClick={() => handleDeleteGroup(group.id, group.name)}
                      >
                        {deletingGroupId === group.id ? "Deleting..." : "Delete"}
                      </button>
                    ) : null}
                  </div>
                </div>
                <p className="muted">
                  {group.expenses.length} {group.expenses.length === 1 ? "expense" : "expenses"}
                </p>
                <strong>
                  {formatCurrency(
                    group.expenses.reduce(
                      (total, expense) => total + expense.amount_cents,
                      0,
                    ),
                  )}
                </strong>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <h2>No groups yet</h2>
            <p>Create your first group to start tracking shared expenses.</p>
          </div>
        )}
      </section>
    </div>
  );
}
