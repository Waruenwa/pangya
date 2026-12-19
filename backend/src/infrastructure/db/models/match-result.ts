import { Schema } from 'mongoose';
import { modelOptions, nonnegativeInteger, reference, requiredKey } from './common.js';

const holeResultSchema = new Schema({
  holeIndex: { ...nonnegativeInteger, max: 11 },
  holeId: requiredKey,
  strokes: nonnegativeInteger,
  penalties: { ...nonnegativeInteger, default: 0 },
  completed: { type: Boolean, default: true },
}, { _id: false, strict: 'throw' });

export const matchResultSchema = new Schema({
  matchId: reference('Match'),
  userId: reference('User'),
  status: { type: String, required: true, enum: ['playing', 'completed', 'timed_out', 'disconnected'] },
  holes: {
    type: [holeResultSchema], default: [],
    validate: {
      validator: (holes: { holeIndex: number }[]) => holes.length <= 12 &&
        new Set(holes.map(hole => hole.holeIndex)).size === holes.length,
      message: 'Hole results must have unique indices',
    },
  },
  totalScore: { type: Number, required: true, validate: Number.isInteger },
  currentHoleIndex: { ...nonnegativeInteger, max: 11, default: 0 },
  revision: { ...nonnegativeInteger, default: 0 },
  checkpoint: Schema.Types.Mixed,
  lastRequestId: String,

  completedAt: { type: Date },
  rank: { type: Number, min: 1, max: 30, validate: Number.isInteger },
  rewardReceiptId: { type: String, trim: true },
}, { ...modelOptions, collection: 'match_results' });

matchResultSchema.index({ matchId: 1, userId: 1 }, { unique: true });
matchResultSchema.index({ matchId: 1, rank: 1 });
matchResultSchema.index({ userId: 1, createdAt: -1 });
