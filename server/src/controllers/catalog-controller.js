// The places dataset: cities, a filtered list, one entry. (Fast text search
// over it is Phase 3's hash + binary-search index.)
import { CatalogPlace } from '../models/catalog-place.js';
import { validData } from '../validators/common.js';
import { fromMinutes } from '../lib/clock-times.js';
import { NotFoundError } from '../errors/app-error.js';

export function presentCatalogPlace(entry) {
  return {
    id: String(entry._id),
    name: entry.name,
    city: entry.city,
    country: entry.country,
    category: entry.category,
    location: { lat: entry.location.lat, lng: entry.location.lng },
    durationMinutes: entry.durationMinutes,
    openingHours: entry.openingHours ? { open: fromMinutes(entry.openingHours.open), close: fromMinutes(entry.openingHours.close) } : null,
    costMinor: entry.costMinor,
    currency: entry.currency
  };
}

export async function cities(req, res) {
  const rows = await CatalogPlace.aggregate([
    { $group: { _id: { city: '$city', country: '$country' }, places: { $sum: 1 }, lat: { $avg: '$location.lat' }, lng: { $avg: '$location.lng' } } },
    { $sort: { '_id.city': 1 } }
  ]);
  res.json({
    cities: rows.map(function present(row) {
      return { city: row._id.city, country: row._id.country, places: row.places, center: { lat: row.lat, lng: row.lng } };
    })
  });
}

export async function list(req, res) {
  const { city, category, page = 1, limit = 50 } = validData(req, ['query']);
  const filter = {};
  if (city) filter.city = city;
  if (category) filter.category = category;
  const [total, entries] = await Promise.all([
    CatalogPlace.countDocuments(filter),
    CatalogPlace.find(filter).sort({ city: 1, name: 1 }).skip((page - 1) * limit).limit(limit).lean()
  ]);
  res.json({ places: entries.map(presentCatalogPlace), meta: { page, limit, total, pages: Math.ceil(total / limit) } });
}

export async function get(req, res) {
  const entry = await CatalogPlace.findById(req.params.catalogPlaceId).lean();
  if (!entry) throw new NotFoundError();
  res.json({ place: presentCatalogPlace(entry) });
}
