import { useSelector } from 'react-redux';
import { Navigate, useLocation } from 'react-router-dom';
import Spinner from '../components/Spinner.jsx';
import { selectAuth } from '../features/auth/authSlice.js';
import { loginPath } from '../lib/navigation.js';

// Protected routes on the client. This is convenience only: the server
// refuses every request without a valid token anyway.
export default function RequireAuth({ children }) {
  const auth = useSelector(selectAuth);
  const location = useLocation();
  if (auth.status === 'unknown' || auth.status === 'checking') return <Spinner label="Checking your session…" />;
  if (auth.status !== 'authenticated') {
    return <Navigate to={loginPath(location.pathname + location.search + location.hash)} replace />;
  }
  return children;
}

// The opposite, for /login and /register: a signed-in user goes straight on.
export function RedirectIfAuthenticated({ children, to = '/trips' }) {
  const auth = useSelector(selectAuth);
  if (auth.status === 'unknown' || auth.status === 'checking') return <Spinner label="Checking your session…" />;
  if (auth.status === 'authenticated') return <Navigate to={to} replace />;
  return children;
}
