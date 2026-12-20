import { createContext, useCallback, useContext, useMemo, useState } from 'react';

// Context API: any component can announce something to screen readers
// ("Card moved to Doing, position 2 of 5") through one polite live region,
// instead of each component managing its own.
const AnnouncerContext = createContext(function noop() {});

export function AnnouncerProvider({ children }) {
  const [message, setMessage] = useState('');

  // useCallback: a stable function, so components that depend on it don't
  // re-render when a message changes.
  const announce = useCallback(function announce(text) {
    // Clearing first makes the same sentence twice still be read twice.
    setMessage('');
    setTimeout(function speak() { setMessage(text); }, 50);
  }, []);

  return (
    <AnnouncerContext.Provider value={announce}>
      {children}
      <div className="visually-hidden" aria-live="polite" aria-atomic="true">{message}</div>
    </AnnouncerContext.Provider>
  );
}

export function useAnnounce() {
  return useContext(AnnouncerContext);
}

const ToastContext = createContext({ show: function noop() {} });

// Visible, short-lived notifications ("Invite sent"). Also Context: shown by
// one component at the top of the app, triggered from anywhere.
export function ToastProvider({ children, render }) {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback(function dismiss(id) {
    setToasts(function without(list) { return list.filter(function keep(t) { return t.id !== id; }); });
  }, []);

  const show = useCallback(function show(text, tone = 'success') {
    const id = Date.now() + Math.random();
    setToasts(function add(list) { return [...list.slice(-2), { id, text, tone }]; });
    setTimeout(function hide() { dismiss(id); }, 5000);
  }, [dismiss]);

  const value = useMemo(function build() { return { show, dismiss }; }, [show, dismiss]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      {render(toasts, dismiss)}
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
