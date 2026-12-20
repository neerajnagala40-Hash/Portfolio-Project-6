// Allowed values and limits for places (shared by the models, the
// validators, the Swagger docs and the client).
export const CATEGORIES = Object.freeze([
  'sight', 'museum', 'food', 'nature', 'shopping', 'nightlife', 'activity', 'hotel', 'transport', 'other'
]);

// 1 = must see, 2 = would like to, 3 = only if there's time. The scheduler
// places higher priorities first when time runs short (B6).
export const PRIORITIES = Object.freeze([1, 2, 3]);

export const LIMITS = Object.freeze({
  placesPerDay: 25,
  tripsPerUser: 50,
  membersPerTrip: 20,
  nameLength: 100,
  notesLength: 1000,
  minDuration: 5,
  maxDuration: 720
});
