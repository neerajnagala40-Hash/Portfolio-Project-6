// The trip's activity log: one row per meaningful change ("Eli moved Louvre
// to day 2"). Most rows are written by an event listener after the change;
// invite acceptance writes its row inside the same transaction (B3).
import mongoose from 'mongoose';
import toJsonPlugin from './plugins/to-json.js';

const activitySchema = new mongoose.Schema({
  trip: { type: mongoose.Schema.Types.ObjectId, ref: 'Trip', required: true },
  actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  // The name at the time: the log still reads well after someone leaves.
  actorName: { type: String, required: true },
  type: { type: String, required: true },
  // Built when the change happened (names may change later).
  summary: { type: String, required: true, maxlength: 500 },
  data: { type: mongoose.Schema.Types.Mixed, default: {} }
}, { timestamps: { createdAt: true, updatedAt: false } });

// Newest first per trip, with _id breaking ties for stable paging.
activitySchema.index({ trip: 1, createdAt: -1, _id: -1 });
activitySchema.plugin(toJsonPlugin);

export const Activity = mongoose.models.Activity || mongoose.model('Activity', activitySchema);
