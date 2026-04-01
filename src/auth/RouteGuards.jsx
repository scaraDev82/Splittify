import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "./AuthProvider";

function FullScreenMessage({ message }) {
  return (
    <div className="fullscreen-state">
      <div className="card state-card">
        <p>{message}</p>
      </div>
    </div>
  );
}

export function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <FullScreenMessage message="Loading your workspace..." />;
  }

  if (!user) {
    return <Navigate to="/auth" replace state={{ from: location.pathname }} />;
  }

  return children;
}

export function PublicOnlyRoute({ children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return <FullScreenMessage message="Checking session..." />;
  }

  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
}
