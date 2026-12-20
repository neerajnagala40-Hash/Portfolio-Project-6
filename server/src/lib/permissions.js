// Who may do what in a trip (pure: no Express, no database). B9.
// The server is the gate; the React client reads the same list (sent with
// the trip) only to hide buttons a role can't use.
//
// Why a table instead of if/else in each controller: every rule is in one
// place, a test checks every role against every action, and adding an
// action is one line here.

export const ROLES = Object.freeze(['owner', 'editor', 'viewer']);

const VIEW = ['trip.view', 'expenses.view'];
const EDIT = [
  'trip.update',
  'itinerary.edit',
  'expenses.edit'
];
const OWN = [
  'trip.delete',
  'members.manage', 'invites.manage',
  'share.manage'
];

// A Set per role: has() is O(1), and the sets are built once at start-up.
const PERMISSIONS = Object.freeze({
  owner: new Set([...VIEW, ...EDIT, ...OWN]),
  editor: new Set([...VIEW, ...EDIT]),
  viewer: new Set(VIEW)
});

export const ACTIONS = Object.freeze([...new Set([...VIEW, ...EDIT, ...OWN])]);

export function isRole(value) {
  return ROLES.includes(value);
}

export function can(role, action) {
  const allowed = PERMISSIONS[role];
  return Boolean(allowed && allowed.has(action));
}

// Every action a role may take, for the client (sent with the trip).
export function permissionsFor(role) {
  return ACTIONS.filter(function allowed(action) { return can(role, action); });
}

// Hashing for O(1) lookups: members array → Map(userId → role).
// Built once per request, then used for the caller's role and for checks
// like "is everyone in this expense split a member?" without rescanning.
export function buildRoleMap(members) {
  const roles = new Map();
  for (const member of members) {
    roles.set(String(member.user && member.user._id ? member.user._id : member.user), member.role);
  }
  return roles;
}

export function countOwners(roles) {
  let owners = 0;
  for (const role of roles.values()) if (role === 'owner') owners += 1;
  return owners;
}

// The last owner can't leave or be demoted: a trip with no owner could
// never invite anyone or be deleted again. Returns a reason, or null if fine.
export function checkRoleChange(roles, userId, newRole) {
  const current = roles.get(String(userId));
  if (!current) return 'NOT_A_MEMBER';
  if (current === 'owner' && newRole !== 'owner' && countOwners(roles) === 1) return 'LAST_OWNER';
  return null;
}
