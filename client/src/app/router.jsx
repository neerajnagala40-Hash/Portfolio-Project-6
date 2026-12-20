import { lazy } from 'react';
import { createBrowserRouter, useSearchParams } from 'react-router-dom';
import App from './App.jsx';
import RequireAuth, { RedirectIfAuthenticated } from './RequireAuth.jsx';
import { safeNext } from '../lib/navigation.js';

// React.lazy: each page's code is its own file, downloaded when first
// visited. The landing and login pages stay small; the trip page (the
// biggest) only loads for people who open a trip.
const LandingPage = lazy(function load() { return import('../features/auth/LandingPage.jsx'); });
const LoginPage = lazy(function load() { return import('../features/auth/LoginPage.jsx'); });
const RegisterPage = lazy(function load() { return import('../features/auth/RegisterPage.jsx'); });
const TripsPage = lazy(function load() { return import('../features/trips/TripsPage.jsx'); });
const TripPage = lazy(function load() { return import('../features/itinerary/TripPage.jsx'); });
const ProfilePage = lazy(function load() { return import('../features/profile/ProfilePage.jsx'); });
const InvitePage = lazy(function load() { return import('../features/collab/InvitePage.jsx'); });
const SharePage = lazy(function load() { return import('../features/share/SharePage.jsx'); });
const NotFoundPage = lazy(function load() { return import('./NotFoundPage.jsx'); });

function protect(element) {
  return <RequireAuth>{element}</RequireAuth>;
}

function GuestOnly({ children }) {
  const [params] = useSearchParams();
  return <RedirectIfAuthenticated to={safeNext(params.get('next'))}>{children}</RedirectIfAuthenticated>;
}

export const routes = [
  {
    path: '/',
    element: <App />,
    children: [
      { index: true, element: <RedirectIfAuthenticated><LandingPage /></RedirectIfAuthenticated> },
      { path: 'login', element: <GuestOnly><LoginPage /></GuestOnly> },
      { path: 'register', element: <GuestOnly><RegisterPage /></GuestOnly> },
      { path: 'trips', element: protect(<TripsPage />) },
      { path: 'trips/:tripId', element: protect(<TripPage />) },
      { path: 'profile', element: protect(<ProfilePage />) },
      // Public: it decides itself whether to offer log in, sign up or accept.
      { path: 'invite', element: <InvitePage /> },
      // Public and read-only: the itinerary behind a share link.
      { path: 'share', element: <SharePage /> },
      { path: '*', element: <NotFoundPage /> }
    ]
  }
];

export function createRouter() {
  return createBrowserRouter(routes);
}
