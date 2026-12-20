import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import { useSelector } from 'react-redux';
import styled from 'styled-components';
import AppHeader from './AppHeader.jsx';
import Spinner from '../components/Spinner.jsx';
import Alert from '../components/Alert.jsx';
import { selectAuth } from '../features/auth/authSlice.js';

const Main = styled.div`
  min-height: calc(100vh - 57px);
  &:focus { outline: none; }
`;

// The layout every page shares. Pages are lazy-loaded, so Suspense shows a
// spinner while a page's code downloads (the trip page is the big one).
export default function App() {
  const auth = useSelector(selectAuth);
  return (
    <>
      <AppHeader />
      <Main id="main" tabIndex={-1}>
        {auth.expired && auth.status === 'anonymous' && (
          <div style={{ maxWidth: 1120, margin: '16px auto 0', padding: '0 16px' }}>
            <Alert tone="warning">Your session ended. Please log in again.</Alert>
          </div>
        )}
        <Suspense fallback={<Spinner />}>
          <Outlet />
        </Suspense>
      </Main>
    </>
  );
}
