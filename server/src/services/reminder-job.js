// The reminders job (B13): Node timers, no scheduler library. On EC2 the
// process never sleeps, so an hourly check is reliable (Render's free plan
// would sleep and miss runs).
//
// Each reminder is *claimed* before it is sent: an atomic update adds its
// key only if it isn't there yet ($ne in the filter), and only the run that
// made the change sends the email. Two overlapping runs, or a restart in
// the middle, can't send the same reminder twice. The cost of that choice:
// if the email fails after the claim, it is logged, not retried (at most
// once rather than at least once: a missed reminder is better than spam).
import config from '../config/index.js';
import logger from '../config/logger.js';
import { Trip } from '../models/trip.js';
import { User } from '../models/user.js';
import { Place } from '../models/place.js';
import { Balance } from '../models/balance.js';
import { sendEmail } from './email.js';
import { todayUtc, daysBetween } from '../lib/trip-dates.js';
import { formatMinor } from '../lib/money.js';
import { isoWeekKey, startReminderKey, startWindow, digestLines } from '../lib/reminders.js';
import { tripStartingEmail, balancesDigestEmail } from '../lib/email-templates.js';

const FIRST_RUN_DELAY_MS = 60_000;

const status = { running: false, lastRunAt: null, lastResult: null, lastError: null, nextRunAt: null };
let timer = null;

function tripLink(tripId) {
  return `${config.clientUrl}/trips/${tripId}`;
}

async function sendStartReminders(today) {
  const { from, to } = startWindow(today);
  // Dates are "YYYY-MM-DD" strings, so a range query on them is correct.
  const trips = await Trip.find({ startDate: { $gte: from, $lte: to } }).lean();
  let sent = 0;
  for (const trip of trips) {
    const key = startReminderKey(trip);
    const claim = await Trip.updateOne({ _id: trip._id, remindersSent: { $ne: key } }, { $push: { remindersSent: key } });
    if (claim.modifiedCount === 0) continue;
    const [users, placeCount] = await Promise.all([
      User.find({ _id: { $in: trip.members.map(function id(m) { return m.user; }) } }).select('name email').lean(),
      Place.countDocuments({ trip: trip._id })
    ]);
    for (const user of users) {
      const message = tripStartingEmail({ userName: user.name, tripTitle: trip.title, destination: trip.destination, startDate: trip.startDate, daysUntil: daysBetween(today, trip.startDate), placeCount, link: tripLink(trip._id) });
      try {
        const result = await sendEmail({ to: user.email, ...message });
        if (!result || !result.skipped) sent += 1;
      } catch (error) {
        logger.error('Trip reminder email failed', { tripId: String(trip._id), userId: String(user._id), error: error.message });
      }
    }
  }
  return sent;
}

async function sendDigests(today) {
  const week = isoWeekKey(today);
  const rows = await Balance.aggregate([
    { $match: { netMinor: { $ne: 0 } } },
    { $lookup: { from: 'trips', localField: 'trip', foreignField: '_id', as: 'tripDoc' } },
    { $unwind: '$tripDoc' },
    { $project: { user: 1, trip: 1, netMinor: 1, title: '$tripDoc.title', currency: '$tripDoc.currency' } }
  ]);
  let sent = 0;
  for (const [userId, lines] of digestLines(rows)) {
    const claim = await User.findOneAndUpdate({ _id: userId, digestSentFor: { $ne: week } }, { $set: { digestSentFor: week } }, { projection: { name: 1, email: 1 } });
    if (!claim) continue;
    const message = balancesDigestEmail({
      userName: claim.name,
      lines: lines.map(function line(l) { return { title: l.title, owed: l.netMinor > 0, amountText: formatMinor(Math.abs(l.netMinor), l.currency), link: `${tripLink(l.trip)}?tab=money` }; })
    });
    try {
      const result = await sendEmail({ to: claim.email, ...message });
      if (!result || !result.skipped) sent += 1;
    } catch (error) {
      logger.error('Balance digest email failed', { userId, error: error.message });
    }
  }
  return sent;
}

// One run. Exported for the tests and the /ops page; `now` is injectable.
export async function runReminders(now = Date.now()) {
  if (status.running) return { skipped: true };
  status.running = true;
  const today = todayUtc(now);
  try {
    const result = { startReminders: await sendStartReminders(today), digests: await sendDigests(today) };
    status.lastResult = result;
    status.lastError = null;
    if (result.startReminders || result.digests) logger.info('Reminders sent', result);
    return result;
  } catch (error) {
    status.lastError = error.message;
    logger.error('Reminder run failed', { error: error.message });
    throw error;
  } finally {
    status.running = false;
    status.lastRunAt = new Date(now).toISOString();
  }
}

function schedule(delayMs) {
  status.nextRunAt = new Date(Date.now() + delayMs).toISOString();
  timer = setTimeout(async function tick() {
    try {
      await runReminders();
    } catch {
      // Logged in runReminders; the next run tries again.
    }
    schedule(config.reminders.intervalMinutes * 60_000);
  }, delayMs);
  // A pending reminder must never keep the process alive at shutdown.
  timer.unref();
}

export function startReminderJob() {
  if (!config.reminders.enabled || timer) return false;
  logger.info('Reminder job started', { everyMinutes: config.reminders.intervalMinutes });
  schedule(FIRST_RUN_DELAY_MS);
  return true;
}

export function stopReminderJob() {
  clearTimeout(timer);
  timer = null;
  status.nextRunAt = null;
}

export function reminderStatus() {
  return { enabled: config.reminders.enabled, intervalMinutes: config.reminders.intervalMinutes, ...status };
}
