// Trips: list mine, create (with its days), read, update (dates add or
// remove days), delete (with everything in it).
import { Trip } from '../models/trip.js';
import { Day } from '../models/day.js';
import { Place } from '../models/place.js';
import { Expense } from '../models/expense.js';
import { Settlement } from '../models/settlement.js';
import { validData } from '../validators/common.js';
import { runInTransaction } from '../services/transaction.js';
import { deleteTripCascade } from '../services/trip-cleanup.js';
import { presentTripSummary, presentTripFull } from '../services/trip-view.js';
import { announce } from '../services/trip-events.js';
import appEvents, { EVENTS } from '../services/events.js';
import { checkTripRange, datesInRange, planDayChanges } from '../lib/trip-dates.js';
import { LIMITS } from '../lib/place-fields.js';
import { buildRoleMap } from '../lib/permissions.js';
import { ConflictError, ValidationFailedError } from '../errors/app-error.js';

function rangeOrThrow(startDate, endDate) {
  const problems = checkTripRange(startDate, endDate);
  if (problems.length) throw new ValidationFailedError([{ field: 'endDate', message: problems[0] }], problems[0]);
}

export async function list(req, res) {
  const trips = await Trip.find({ 'members.user': req.user.id }).sort({ startDate: 1, _id: 1 });
  res.json({
    trips: trips.map(function present(trip) { return presentTripSummary(trip, buildRoleMap(trip.members).get(req.user.id)); })
  });
}

export async function create(req, res) {
  const data = validData(req);
  rangeOrThrow(data.startDate, data.endDate);
  const owned = await Trip.countDocuments({ 'members.user': req.user.id });
  if (owned >= LIMITS.tripsPerUser) throw new ConflictError(`You can be in at most ${LIMITS.tripsPerUser} trips`);

  // Trip and days together: a trip without its days would show an empty,
  // broken itinerary, so both are written in one transaction.
  const trip = await runInTransaction(async function createTripAndDays(session) {
    const [created] = await Trip.create([{
      ...data,
      createdBy: req.user.id,
      members: [{ user: req.user.id, role: 'owner' }]
    }], { session });
    await Day.insertMany(datesInRange(data.startDate, data.endDate).map(function day(date) {
      return { trip: created._id, date };
    }), { session });
    return created;
  });
  res.status(201).json({ trip: await presentTripFull(trip, 'owner') });
}

export async function get(req, res) {
  res.json({ trip: await presentTripFull(req.access.trip, req.access.role) });
}

export async function update(req, res) {
  const { trip, role } = req.access;
  const data = validData(req, ['body']);
  const startDate = data.startDate || trip.startDate;
  const endDate = data.endDate || trip.endDate;
  const datesChanged = startDate !== trip.startDate || endDate !== trip.endDate;

  // Every amount is stored in the trip's currency; switching it would make
  // ₹500 silently read as $500. Allowed only before any money is recorded.
  if (data.currency && data.currency !== trip.currency) {
    const recorded = await Expense.exists({ trip: trip._id }) || await Settlement.exists({ trip: trip._id });
    if (recorded) throw new ConflictError('The currency can\'t change once expenses are recorded: every amount is in the current currency');
  }

  let changes = { add: [], remove: [] };
  if (datesChanged) {
    rangeOrThrow(startDate, endDate);
    const days = await Day.find({ trip: trip._id }).select('date').lean();
    changes = planDayChanges(days.map(function date(day) { return day.date; }), startDate, endDate);
    // Days that would disappear must be empty: silently deleting someone's
    // planned places because the dates moved would lose their work.
    const removedDays = await Day.find({ trip: trip._id, date: { $in: changes.remove } }).select('_id date').lean();
    const busy = await Place.distinct('day', { day: { $in: removedDays.map(function id(day) { return day._id; }) } });
    if (busy.length) {
      const busyIds = new Set(busy.map(String));
      const dates = removedDays.filter(function hasPlaces(day) { return busyIds.has(String(day._id)); }).map(function date(day) { return day.date; }).sort();
      throw new ConflictError(`Move or remove the places on ${dates.join(', ')} first: those days are outside the new dates`, { dates });
    }
  }

  Object.assign(trip, data);
  trip.version += 1;
  await runInTransaction(async function saveTripAndDays(session) {
    await trip.save({ session });
    if (changes.add.length) await Day.insertMany(changes.add.map(function day(date) { return { trip: trip._id, date }; }), { session });
    if (changes.remove.length) await Day.deleteMany({ trip: trip._id, date: { $in: changes.remove } }, { session });
  });
  // After the commit. Without the role: each client keeps its own
  // permissions. Changed dates add/remove days, so clients reload.
  announce(req, 'trip.updated', {
    payload: { trip: presentTripSummary(trip), daysChanged: datesChanged },
    activity: { summary: datesChanged ? `${req.user.name} changed the dates to ${startDate} – ${endDate}` : `${req.user.name} updated the trip details` }
  });
  res.json({ trip: await presentTripFull(trip, role) });
}

export async function remove(req, res) {
  const { trip } = req.access;
  const memberIds = trip.members.map(function id(m) { return String(m.user); });
  await runInTransaction(function deleteAll(session) { return deleteTripCascade(trip._id, session); });
  appEvents.emit(EVENTS.TRIP_DELETED, { tripId: String(trip._id), memberIds });
  res.status(204).end();
}
