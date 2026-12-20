// Places on a day: add (typed in, or from the catalogue), edit, move
// (within a day or to another day of the same trip), remove.
import { Place } from '../models/place.js';
import { Day } from '../models/day.js';
import { CatalogPlace } from '../models/catalog-place.js';
import { validData } from '../validators/common.js';
import { placeAt } from '../services/ordering.js';
import { presentPlace } from '../services/trip-view.js';
import { positionAtEnd } from '../lib/positions.js';
import { toPlaceFields, fromCatalog } from '../lib/place-input.js';
import { LIMITS } from '../lib/place-fields.js';
import { ConflictError, NotFoundError, ValidationFailedError } from '../errors/app-error.js';

async function checkRoom(dayId) {
  const count = await Place.countDocuments({ day: dayId });
  if (count >= LIMITS.placesPerDay) throw new ConflictError(`A day can have at most ${LIMITS.placesPerDay} places`);
}

export async function create(req, res) {
  const { day, trip } = req.access;
  const data = validData(req);
  await checkRoom(day._id);

  let base = {};
  if (data.catalogPlaceId) {
    const entry = await CatalogPlace.findById(data.catalogPlaceId).lean();
    if (!entry) throw new NotFoundError('That place is not in the catalogue');
    base = fromCatalog(entry);
  }
  const fields = { ...base, ...toPlaceFields(data) };
  if (!fields.name) throw new ValidationFailedError([{ field: 'name', message: 'Enter a name, or choose a place from the catalogue' }]);

  const siblings = await Place.find({ day: day._id }).select('position').sort({ position: 1, _id: 1 }).lean();
  let place = await Place.create({ ...fields, trip: trip._id, day: day._id, position: positionAtEnd(siblings), createdBy: req.user.id });
  let reordered = null;
  if (data.index !== undefined && data.index < siblings.length) {
    ({ doc: place, reordered } = await placeAt(Place, { day: day._id }, place._id, data.index));
  }
  res.status(201).json({ place: presentPlace(place), reordered });
}

export async function update(req, res) {
  const { place } = req.access;
  const data = validData(req);
  const fields = toPlaceFields(data);
  if (fields.name === '') throw new ValidationFailedError([{ field: 'name', message: 'A place needs a name' }]);

  // With a version, the update only applies to the version the editor saw:
  // the filter and the write are one atomic step, so of two editors saving
  // the same version, exactly one wins and the other gets the current copy.
  const filter = data.version === undefined ? { _id: place._id } : { _id: place._id, version: data.version };
  const updated = await Place.findOneAndUpdate(filter, { $set: fields, $inc: { version: 1 } }, { returnDocument: 'after', runValidators: true });
  if (!updated) {
    const current = await Place.findById(place._id);
    if (!current) throw new NotFoundError();
    throw new ConflictError('Someone else changed this place a moment ago. Here is the latest version', { current: presentPlace(current) });
  }
  res.json({ place: presentPlace(updated) });
}

export async function move(req, res) {
  const { place, trip } = req.access;
  const { dayId, index } = validData(req);
  let target = place.day;
  if (dayId && String(dayId) !== String(place.day)) {
    const day = await Day.findOne({ _id: dayId, trip: trip._id }).select('_id').lean();
    // A day of another trip is "not found": moving across trips would
    // bypass that trip's permission check.
    if (!day) throw new NotFoundError('That day is not part of this trip');
    await checkRoom(day._id);
    target = day._id;
  }
  const { doc, reordered } = await placeAt(Place, { day: target }, place._id, index, { day: target });
  res.json({ place: presentPlace(doc), from: String(place.day), reordered });
}

export async function remove(req, res) {
  await req.access.place.deleteOne();
  res.status(204).end();
}
