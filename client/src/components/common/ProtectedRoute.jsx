import { Navigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '../../store/useAuthStore';

export function getRoleHomeRoute(role) {
  if (role === 'admin') return '/admin';
  if (role === 'employer') return '/hiring';
  return '/dashboard';
}

export function ProtectedRoute({ children, requireAdmin = false, allowedRoles = null }) {
  const { authenticated, initialized, user } = useAuthStore();
  const location = useLocation();

  if (!initialized) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-subtle border-t-teal" />
      </div>
    );
  }

  if (!authenticated || !user) {
    return <Navigate to="/auth" state={{ from: `${location.pathname}${location.search}` }} replace />;
  }

  const permitted = Array.isArray(allowedRoles) && allowedRoles.length > 0
    ? allowedRoles
    : (requireAdmin ? ['admin'] : null);

  if (permitted && !permitted.includes(user.role)) {
    return <Navigate to={getRoleHomeRoute(user.role)} replace />;
  }

  return children;
}
