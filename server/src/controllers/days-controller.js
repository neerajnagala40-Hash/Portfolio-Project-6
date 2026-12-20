// A day's title, notes and time window (the scheduler's start and end).
import { Day } from '../models/day.js';
import { Place } from '../models/place.js';
import { validData } from '../validators/common.js';
import { presentDay } from '../services/trip-view.js';
import { announce } from '../services/trip-events.js';
import { toMinutes } from '../lib/clock-times.js';
import { ValidationFailedError } from '../errors/app-error.js';

export async function update(req, res) {
  const { day } = req.access;
  const { title, notes, startTime, endTime } = validData(req);
  const set = {};
  if (title !== undefined) set.title = title;
  if (notes !== undefined) set.notes = notes;
  if (startTime !== undefined) set.startMinute = toMinutes(startTime);
  if (endTime !== undefined) set.endMinute = endTime === '24:00' ? 1440 : toMinutes(endTime);
  const start = set.startMinute ?? day.startMinute;
  const end = set.endMinute ?? day.endMinute;
  if (end <= start) throw new ValidationFailedError([{ field: 'endTime', message: 'The day must end after it starts' }]);

  const updated = await Day.findOneAndUpdate({ _id: day._id }, { $set: set, $inc: { version: 1 } }, { returnDocument: 'after', runValidators: true });
  const places = await Place.find({ day: day._id }).lean();
  const presented = presentDay(updated, places);
  const { places: omitted, ...dayOnly } = presented;
  announce(req, 'day.updated', { payload: { day: dayOnly }, activity: { summary: `${req.user.name} updated ${updated.date}`, data: { dayId: String(day._id) } } });
  res.json({ day: presented });
}
