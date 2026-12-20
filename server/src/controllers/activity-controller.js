// The trip's activity log, newest first, in pages. Cursor paging ("before
// this row") instead of page numbers: new rows arrive all the time, and with
// ?page=2 a row added meanwhile would shift everything and repeat one.
import { Activity } from '../models/activity.js';
import { validData } from '../validators/common.js';

export async function list(req, res) {
  const { before, limit = 20 } = validData(req, ['query']);
  const filter = { trip: req.access.trip._id };
  if (before) {
    const cursor = await Activity.findOne({ _id: before, trip: req.access.trip._id }).select('createdAt').lean();
    if (cursor) {
      // Same index order as the sort: (createdAt desc, _id desc).
      filter.$or = [{ createdAt: { $lt: cursor.createdAt } }, { createdAt: cursor.createdAt, _id: { $lt: cursor._id } }];
    }
  }
  const rows = await Activity.find(filter).sort({ createdAt: -1, _id: -1 }).limit(limit + 1);
  const page = rows.slice(0, limit);
  res.json({
    activity: page.map(function present(row) { return row.toJSON(); }),
    nextBefore: rows.length > limit ? String(page[page.length - 1]._id) : null
  });
}
