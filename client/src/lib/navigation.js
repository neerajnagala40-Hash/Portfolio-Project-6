// Where to go after logging in (?next=…), safely (pure).
// Only paths on this site are allowed: "/trips/1" yes; "//evil.com",
// "https://evil.com" or "javascript:…" no. Otherwise a crafted login link
// could send someone to a look-alike site right after they signed in.
export function safeNext(value, fallback = '/trips') {
  if (typeof value !== 'string' || value.length === 0 || value.length > 500) return fallback;
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return fallback;
  if (/[\u0000-\u001F]/.test(value)) return fallback;
  return value;
}

export function loginPath(next, extra = {}) {
  const params = new URLSearchParams({ ...extra, next });
  return `/login?${params.toString()}`;
}

export function registerPath(next, extra = {}) {
  const params = new URLSearchParams({ ...extra, next });
  return `/register?${params.toString()}`;
}

// The invite token from "#token=…" (it is in the fragment so it never
// reaches a server log).
export function tokenFromHash(hash) {
  const match = /(?:^#|&)token=([A-Za-z0-9_-]{43})(?:&|$)/.exec(String(hash || ''));
  return match ? match[1] : null;
}

export function hasPermission(permissions, action) {
  return Array.isArray(permissions) && permissions.includes(action);
}
