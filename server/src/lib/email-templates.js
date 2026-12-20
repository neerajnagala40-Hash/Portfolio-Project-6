// Email bodies (pure: data in, { subject, text, html } out, so tests check
// them without sending anything). Every value is HTML-escaped: names and
// trip titles are typed by users and land inside an HTML email.
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, function escapeChar(char) { return ESCAPES[char]; });
}

export function layout(title, bodyHtml) {
  return `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#1c2a27;line-height:1.5">
<h1 style="font-size:20px">${escapeHtml(title)}</h1>${bodyHtml}
<p style="color:#4a5a56;font-size:12px">Sent by TripWeave.</p></body></html>`;
}

export function button(link, label) {
  return `<p><a href="${escapeHtml(link)}" style="background:#0f766e;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">${escapeHtml(label)}</a></p>`;
}

const ROLE_WORDS = { owner: 'a co-owner', editor: 'an editor', viewer: 'a viewer' };

export function inviteEmail({ inviterName, tripTitle, destination, role, link, expiresAt, now = Date.now() }) {
  const subject = `${inviterName} invited you to plan "${tripTitle}" on TripWeave`;
  const days = Math.max(1, Math.round((new Date(expiresAt) - now) / 86_400_000));
  const roleText = ROLE_WORDS[role] || role;
  const text = `${inviterName} invited you to the trip "${tripTitle}" (${destination}) as ${roleText}.\n\n`
    + `Accept the invitation: ${link}\n\nThe link works for ${days} days. No account yet? `
    + 'Create one with this email address from the link.';
  const html = layout(subject, `<p>${escapeHtml(inviterName)} invited you to the trip <strong>${escapeHtml(tripTitle)}</strong> (${escapeHtml(destination)}) as <strong>${escapeHtml(roleText)}</strong>.</p>
${button(link, 'Accept the invitation')}
<p>The link works for ${days} days. No account yet? Create one with this email address from the link.</p>`);
  return { subject, text, html };
}
