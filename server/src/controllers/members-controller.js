// Trip members: change a role (owners), remove someone (owners), leave
// (anyone, for themselves). The last owner can never go: a trip with no
// owner could never invite anyone or be deleted again.
import { Trip } from '../models/trip.js';
import { User } from '../models/user.js';
import { Balance } from '../models/balance.js';
import { checkRoleChange } from '../lib/permissions.js';
import { validData } from '../validators/common.js';
import { announce } from '../services/trip-events.js';
import appEvents, { EVENTS } from '../services/events.js';
import { ConflictError, ForbiddenError, NotFoundError } from '../errors/app-error.js';

const ROLE_WORDS = { owner: 'an owner', editor: 'an editor', viewer: 'a viewer' };
const LAST_OWNER = 'A trip needs at least one owner. Make someone else an owner first';

// "Another owner still exists" as part of the update's filter. The check in
// checkRoleChange() runs on the copy loaded a moment ago; two owners
// demoting each other at the same instant would both pass it. With the
// condition inside the atomic update, one of them finds no match.
function anotherOwner(userId) {
  return { members: { $elemMatch: { role: 'owner', user: { $ne: userId } } } };
}

async function nameOf(userId) {
  const user = await User.findById(userId).select('name').lean();
  return user ? user.name : 'Someone';
}

export async function changeRole(req, res) {
  const { trip, roles } = req.access;
  const { userId } = req.params;
  const { role } = validData(req);
  const problem = checkRoleChange(roles, userId, role);
  if (problem === 'NOT_A_MEMBER') throw new NotFoundError('That person is not in this trip');
  if (problem === 'LAST_OWNER') throw new ConflictError(LAST_OWNER);
  if (roles.get(userId) === role) return res.json({ member: { userId, role } });

  const demotingOwner = roles.get(userId) === 'owner';
  const result = await Trip.updateOne(
    { _id: trip._id, 'members.user': userId, ...(demotingOwner ? anotherOwner(userId) : {}) },
    { $set: { 'members.$.role': role }, $inc: { version: 1 } }
  );
  if (result.modifiedCount === 0) throw new ConflictError(LAST_OWNER);

  const name = await nameOf(userId);
  appEvents.emit(EVENTS.MEMBERS_CHANGED, { tripId: String(trip._id), userId, role });
  announce(req, 'member.role', { payload: { userId, role }, activity: { summary: `${req.user.name} made ${name} ${ROLE_WORDS[role]}`, data: { userId, role } } });
  res.json({ member: { userId, role } });
}

// DELETE /trips/:tripId/members/:userId. Yourself = leaving (any role);
// someone else = removing (owners only).
export async function remove(req, res) {
  const { trip, roles, role: myRole } = req.access;
  const { userId } = req.params;
  const leaving = userId === req.user.id;
  if (!leaving && myRole !== 'owner') throw new ForbiddenError('Only the trip owner can remove people');
  const problem = checkRoleChange(roles, userId, null);
  if (problem === 'NOT_A_MEMBER') throw new NotFoundError('That person is not in this trip');
  if (problem === 'LAST_OWNER') throw new ConflictError(leaving ? 'You are the only owner. Make someone else an owner first, or delete the trip' : LAST_OWNER);

  // Leaving with money owed (either way) would leave the group's balances
  // unsettleable from inside the app.
  const balance = await Balance.findOne({ trip: trip._id, user: userId, netMinor: { $ne: 0 } }).select('_id').lean();
  if (balance) throw new ConflictError(leaving ? 'Settle up first: you still owe or are owed money in this trip' : 'Settle up first: this person still owes or is owed money in this trip');

  const result = await Trip.updateOne(
    { _id: trip._id, 'members.user': userId, ...(roles.get(userId) === 'owner' ? anotherOwner(userId) : {}) },
    { $pull: { members: { user: userId } }, $inc: { version: 1 } }
  );
  if (result.modifiedCount === 0) throw new ConflictError(LAST_OWNER);

  const name = leaving ? req.user.name : await nameOf(userId);
  appEvents.emit(EVENTS.MEMBERS_CHANGED, { tripId: String(trip._id), userId, role: null });
  announce(req, leaving ? 'member.left' : 'member.removed', {
    payload: { userId },
    activity: { summary: leaving ? `${name} left the trip` : `${req.user.name} removed ${name}`, data: { userId } }
  });
  res.status(204).end();
}
