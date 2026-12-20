// Invitations by email (P5 flow, adapted). An owner invites an address with
// a role → the invite stores a hashed random token, valid 7 days → the email
// links to the React app with the token in the URL fragment (#token=…, which
// browsers never send to a server, so it can't end up in a log) → the person
// logs in or registers with that address → accepts.
//
// Accepting is a MongoDB transaction (B3): add the member + delete the
// invite + write the activity row. Without it, a crash between the steps
// could leave a member whose invite still works (and could be used again)
// or an invite gone with nobody added.
import { Invite } from '../models/invite.js';
import { User } from '../models/user.js';
import { Trip } from '../models/trip.js';
import config from '../config/index.js';
import logger from '../config/logger.js';
import { createToken, hashToken } from '../lib/secure-token.js';
import { inviteEmail } from '../lib/email-templates.js';
import { LIMITS } from '../lib/place-fields.js';
import { sendEmail, isDemoAddress } from '../services/email.js';
import { runInTransaction } from '../services/transaction.js';
import { writeActivity, announceActivity } from '../services/activity.js';
import appEvents, { EVENTS } from '../services/events.js';
import { validData } from '../validators/common.js';
import { ConflictError, ForbiddenError, NotFoundError } from '../errors/app-error.js';

const INVITE_DAYS = 7;
const GONE = 'This invitation has expired or was replaced by a newer one';

// Tests set a function here to fail half-way through the acceptance
// transaction and prove that nothing was written. Never set in the app.
export const acceptHooks = { afterMemberAdded: null };

function inviteLink(token) {
  return `${config.clientUrl}/invite#token=${token}`;
}

async function presentInvite(invite) {
  await invite.populate([{ path: 'trip', select: 'title destination startDate endDate' }, { path: 'invitedBy', select: 'name' }]);
  return {
    id: String(invite._id),
    email: invite.email,
    role: invite.role,
    expiresAt: invite.expiresAt,
    createdAt: invite.createdAt,
    trip: invite.trip ? { id: String(invite.trip._id), title: invite.trip.title, destination: invite.trip.destination, startDate: invite.trip.startDate, endDate: invite.trip.endDate } : null,
    invitedBy: invite.invitedBy ? { id: String(invite.invitedBy._id), name: invite.invitedBy.name } : null
  };
}

function liveInvite(filter, session = null) {
  return Invite.findOne({ ...filter, expiresAt: { $gt: new Date() } }).session(session);
}

export async function create(req, res) {
  const { trip, roles } = req.access;
  const { email, role } = validData(req);

  const existingUser = await User.findOne({ email }).select('_id').lean();
  if (existingUser && roles.has(String(existingUser._id))) throw new ConflictError('That person is already in this trip');
  if (roles.size >= LIMITS.membersPerTrip) throw new ConflictError(`A trip can have at most ${LIMITS.membersPerTrip} people`);

  const token = createToken();
  const expiresAt = new Date(Date.now() + INVITE_DAYS * 86_400_000);
  // Upsert on (trip, email): re-inviting replaces the token, so only the
  // newest link works.
  const invite = await Invite.findOneAndUpdate(
    { trip: trip._id, email },
    { $set: { role, tokenHash: hashToken(token), invitedBy: req.user.id, expiresAt } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
  );
  const link = inviteLink(token);

  // Sent after the response so a slow mail server doesn't make the owner
  // wait; failures are logged. The link is also returned, so the owner can
  // share it another way (and must, for the demo's made-up addresses).
  const message = inviteEmail({ inviterName: req.user.name, tripTitle: trip.title, destination: trip.destination, role, link, expiresAt });
  sendEmail({ to: email, ...message }).catch(function logEmailFailure(error) {
    logger.error('Invite email failed', { error: error.message, inviteId: String(invite._id) });
  });

  res.status(201).json({ invite: await presentInvite(invite), inviteUrl: link, emailed: !isDemoAddress(email) });
}

export async function listForTrip(req, res) {
  const invites = await Invite.find({ trip: req.access.trip._id, expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 });
  res.json({ invites: await Promise.all(invites.map(presentInvite)) });
}

export async function revoke(req, res) {
  const result = await Invite.deleteOne({ _id: req.params.inviteId, trip: req.access.trip._id });
  if (result.deletedCount === 0) throw new NotFoundError('That invite no longer exists');
  res.status(204).end();
}

// Invites waiting for the signed-in user's address (shown on "My trips").
export async function listMine(req, res) {
  const user = await User.findById(req.user.id).select('email').lean();
  if (!user) throw new NotFoundError();
  const invites = await Invite.find({ email: user.email, expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 });
  res.json({ invites: await Promise.all(invites.map(presentInvite)) });
}

// Public: who invited whom to what, so the invite page can say so before
// the person has an account. Knowing the token is the permission.
export async function preview(req, res) {
  const { token } = validData(req);
  const invite = await liveInvite({ tokenHash: hashToken(token) });
  if (!invite) throw new NotFoundError(GONE);
  const accountExists = Boolean(await User.exists({ email: invite.email }));
  res.json({ invite: await presentInvite(invite), accountExists });
}

// The transaction. Returns what the after-commit side effects need.
async function join(filter, user) {
  return runInTransaction(async function acceptInvite(session) {
    const invite = await liveInvite(filter, session);
    if (!invite) throw new NotFoundError(GONE);
    // The invite is for one address: a forwarded link doesn't let anyone else in.
    if (invite.email !== user.email) {
      throw new ForbiddenError(`This invitation is for ${invite.email}. Log in with that address to accept it`);
    }
    const trip = await Trip.findById(invite.trip).session(session);
    if (!trip) throw new NotFoundError('That trip no longer exists');

    const already = trip.members.some(function same(m) { return String(m.user) === String(user._id); });
    if (!already) {
      // The size limit is part of the update's filter ("no element at index
      // limit-1"), so two acceptances racing for the last seat can't both win.
      const result = await Trip.updateOne(
        { _id: trip._id, 'members.user': { $ne: user._id }, [`members.${LIMITS.membersPerTrip - 1}`]: { $exists: false } },
        { $push: { members: { user: user._id, role: invite.role } }, $inc: { version: 1 } },
        { session }
      );
      if (result.modifiedCount === 0) throw new ConflictError(`This trip already has ${LIMITS.membersPerTrip} people`);
    }
    if (acceptHooks.afterMemberAdded) await acceptHooks.afterMemberAdded();
    await Invite.deleteOne({ _id: invite._id }, { session });
    const activity = already ? null : await writeActivity({
      tripId: trip._id,
      actor: { id: String(user._id), name: user.name },
      type: 'member.joined',
      summary: `${user.name} joined as ${invite.role}`,
      data: { role: invite.role }
    }, session);
    return { trip, role: invite.role, activity, already };
  });
}

// After the commit: tell the trip's sockets, then answer.
function afterJoin(result, user) {
  const tripId = String(result.trip._id);
  if (!result.already) {
    appEvents.emit(EVENTS.MEMBERS_CHANGED, { tripId, userId: String(user._id), role: result.role });
    announceActivity(tripId, result.activity);
  }
  return { trip: { id: tripId, title: result.trip.title }, role: result.role };
}

export async function acceptByToken(req, res) {
  const { token } = validData(req);
  const user = await User.findById(req.user.id);
  if (!user) throw new NotFoundError();
  res.json(afterJoin(await join({ tokenHash: hashToken(token) }, user), user));
}

export async function acceptById(req, res) {
  const user = await User.findById(req.user.id);
  if (!user) throw new NotFoundError();
  res.json(afterJoin(await join({ _id: req.params.inviteId, email: user.email }, user), user));
}

export async function decline(req, res) {
  const user = await User.findById(req.user.id).select('email').lean();
  const result = user ? await Invite.deleteOne({ _id: req.params.inviteId, email: user.email }) : { deletedCount: 0 };
  if (result.deletedCount === 0) throw new NotFoundError('That invite no longer exists');
  res.status(204).end();
}
