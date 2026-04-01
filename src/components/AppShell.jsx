import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";

export function AppShell() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    try {
      await signOut();
      navigate("/");
    } catch (error) {
      console.error(error);
    }
  }

  return (
    <div className="app-layout">
      <header className="topbar">
        <NavLink to="/dashboard" className="brand">
          Splittify
        </NavLink>
        <div className="topbar-actions">
          <span className="muted">{user?.email}</span>
          <button className="secondary-button" type="button" onClick={handleLogout}>
            Log out
          </button>
        </div>
      </header>
      <main className="content-wrap">
        <Outlet />
      </main>
    </div>
  );
}
