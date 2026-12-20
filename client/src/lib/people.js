// Small helpers about people (pure).
export function initials(name) {
  const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return (first + last).toUpperCase();
}

// Avatar backgrounds: all dark enough for white initials (≥ 4.5:1).
export const AVATAR_COLORS = ['#1d4ed8', '#15803d', '#6d28d9', '#c2410c', '#0f766e', '#be123c', '#475569', '#a16207'];

// The same person always gets the same colour (a simple string hash).
export function colorFor(name) {
  let hash = 0;
  for (const char of String(name)) hash = (hash * 31 + char.codePointAt(0)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}
