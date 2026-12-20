import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { RouterProvider } from 'react-router-dom';
import { ThemeProvider } from 'styled-components';
import { createStore } from './app/store.js';
import { socketMiddleware } from './app/socketMiddleware.js';
import { createRouter } from './app/router.jsx';
import { restoreSession } from './features/auth/authSlice.js';
import { theme } from './theme/theme.js';
import GlobalStyle from './theme/GlobalStyle.js';
import { AnnouncerProvider, ToastProvider } from './app/Announcer.jsx';
import Toasts from './components/Toasts.jsx';

const store = createStore({ middleware: [socketMiddleware] });
// A reload loses the in-memory access token; the refresh cookie gets a new one.
store.dispatch(restoreSession());
const router = createRouter();

function renderToasts(toasts, dismiss) {
  return <Toasts toasts={toasts} onDismiss={dismiss} />;
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Provider store={store}>
      <ThemeProvider theme={theme}>
        <GlobalStyle />
        <AnnouncerProvider>
          <ToastProvider render={renderToasts}>
            <RouterProvider router={router} />
          </ToastProvider>
        </AnnouncerProvider>
      </ThemeProvider>
    </Provider>
  </StrictMode>
);
