// Deleting a trip removes everything that belongs to it, inside one
// transaction (B3): either the trip and all of its days and places are gone,
// or nothing is. Without the transaction a crash half-way would leave
// orphaned days and places that no permission check can ever reach again.
import { Trip } from '../models/trip.js';
import { Day } from '../models/day.js';
import { Place } from '../models/place.js';
import { Invite } from '../models/invite.js';
import { Activity } from '../models/activity.js';
import { Expense } from '../models/expense.js';
import { Settlement } from '../models/settlement.js';
import { Balance } from '../models/balance.js';

const OWNED_BY_TRIP = [Place, Day, Invite, Activity, Expense, Settlement, Balance];

export function registerTripOwned(Model) {
  if (!OWNED_BY_TRIP.includes(Model)) OWNED_BY_TRIP.push(Model);
}

export async function deleteTripCascade(tripId, session) {
  const removed = {};
  for (const Model of OWNED_BY_TRIP) {
    const result = await Model.deleteMany({ trip: tripId }, { session });
    removed[Model.modelName] = result.deletedCount;
  }
  await Trip.deleteOne({ _id: tripId }, { session });
  return removed;
}
