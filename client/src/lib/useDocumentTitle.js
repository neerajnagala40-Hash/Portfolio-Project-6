import { useEffect } from 'react';

// Each page names itself in the browser tab (and for screen readers, which
// announce the new title after a client-side navigation).
export default function useDocumentTitle(title) {
  useEffect(function setTitle() {
    document.title = title ? `${title} · TripWeave` : 'TripWeave';
  }, [title]);
}
