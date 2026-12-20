// Distances and travel-time estimates (pure).
const EARTH_RADIUS_M = 6_371_000;

function radians(degrees) {
  return (degrees * Math.PI) / 180;
}

// Great-circle ("as the crow flies") distance between two { lat, lng } in
// metres: the haversine formula, accurate to well under 1% at city scale.
export function haversineMeters(a, b) {
  const dLat = radians(b.lat - a.lat);
  const dLng = radians(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Minutes to get from one place to the next, from the distance: walking at
// 4.5 km/h (75 m a minute) or public transport (10 minutes to get on and off
// + 20 km/h), whichever is faster. A deliberately simple model with no maps
// service (none is in the course); taking the faster of two increasing
// functions keeps it increasing, so a longer hop never takes less time.
export function travelMinutes(meters) {
  if (meters <= 0) return 0;
  const walk = Math.ceil(meters / 75);
  const transit = Math.ceil(10 + meters * 0.003);
  return Math.min(walk, transit);
}

// "850 m", "2.3 km", "23 km" (for log lines and emails).
export function formatDistance(meters) {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(meters < 10_000 ? 1 : 0)} km`;
}
