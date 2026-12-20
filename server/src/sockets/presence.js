// Who is looking at which trip, and which day they have in view (P5's
// Presence, plus the day). A Map of Maps:
//   tripId → (userId → { id, name, sockets: Map<socketId, dayId|null> })
// Pure (no Socket.io), so node:test tests it directly. One person with two
// tabs counts once and stays "present" until their last tab leaves.
export class Presence {
  constructor() {
    this.trips = new Map();
  }

  // Returns true when this is the user's first socket on the trip.
  join(tripId, user, socketId) {
    if (!this.trips.has(tripId)) this.trips.set(tripId, new Map());
    const people = this.trips.get(tripId);
    const entry = people.get(user.id);
    if (entry) {
      entry.sockets.set(socketId, null);
      return false;
    }
    people.set(user.id, { id: user.id, name: user.name, sockets: new Map([[socketId, null]]) });
    return true;
  }

  // Which day this tab shows (null = none). Returns true if anything changed.
  focus(tripId, userId, socketId, dayId) {
    const entry = this.trips.get(tripId) && this.trips.get(tripId).get(userId);
    if (!entry || !entry.sockets.has(socketId) || entry.sockets.get(socketId) === dayId) return false;
    entry.sockets.set(socketId, dayId);
    return true;
  }

  // Returns true when the user's last socket left (they're gone).
  leave(tripId, userId, socketId) {
    const people = this.trips.get(tripId);
    const entry = people && people.get(userId);
    if (!entry || !entry.sockets.delete(socketId)) return false;
    if (entry.sockets.size > 0) return true; // their days may have changed
    people.delete(userId);
    if (people.size === 0) this.trips.delete(tripId);
    return true;
  }

  // Everyone on a trip, sorted by name, with the days their tabs show.
  list(tripId) {
    const people = this.trips.get(tripId);
    if (!people) return [];
    return [...people.values()]
      .map(function publicFields(entry) {
        const days = [...new Set([...entry.sockets.values()].filter(Boolean))].sort();
        return { id: entry.id, name: entry.name, days };
      })
      .sort(function byName(a, b) { return a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1); });
  }

  tripCount() {
    return this.trips.size;
  }

  connectionCount() {
    let count = 0;
    for (const people of this.trips.values()) for (const entry of people.values()) count += entry.sockets.size;
    return count;
  }
}
