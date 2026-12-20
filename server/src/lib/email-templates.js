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

export function tripStartingEmail({ userName, tripTitle, destination, startDate, daysUntil, placeCount, link }) {
  const when = daysUntil === 1 ? 'tomorrow' : `in ${daysUntil} days`;
  const subject = `"${tripTitle}" starts ${when}`;
  const text = `Hi ${userName},\n\nYour trip "${tripTitle}" to ${destination} starts ${when} (${startDate}). `
    + `${placeCount} ${placeCount === 1 ? 'place is' : 'places are'} planned so far.\n\nOpen the itinerary: ${link}\n\nHave a great trip!`;
  const html = layout(subject, `<p>Hi ${escapeHtml(userName)},</p>
<p>Your trip <strong>${escapeHtml(tripTitle)}</strong> to ${escapeHtml(destination)} starts ${escapeHtml(when)} (${escapeHtml(startDate)}). ${placeCount} ${placeCount === 1 ? 'place is' : 'places are'} planned so far.</p>
${button(link, 'Open the itinerary')}<p>Have a great trip!</p>`);
  return { subject, text, html };
}

// lines: [{ title, amountText, owed (true = they owe you), link }]
export function balancesDigestEmail({ userName, lines }) {
  const subject = lines.length === 1 ? `Unsettled balance in "${lines[0].title}"` : `Unsettled balances in ${lines.length} trips`;
  const describe = function describe(line) { return line.owed ? `you are owed ${line.amountText}` : `you owe ${line.amountText}`; };
  const text = `Hi ${userName},\n\nSome trip costs are not settled yet:\n\n`
    + lines.map(function line(l) { return `- ${l.title}: ${describe(l)} (${l.link})`; }).join('\n')
    + '\n\nThe balances page in each trip suggests who pays whom. You get this at most once a week while something is unsettled.';
  const items = lines.map(function item(l) {
    return `<li><a href="${escapeHtml(l.link)}">${escapeHtml(l.title)}</a>: ${escapeHtml(describe(l))}</li>`;
  }).join('');
  const html = layout(subject, `<p>Hi ${escapeHtml(userName)},</p><p>Some trip costs are not settled yet:</p><ul>${items}</ul>
<p style="color:#4a5a56">The balances page in each trip suggests who pays whom. You get this at most once a week while something is unsettled.</p>`);
  return { subject, text, html };
}
