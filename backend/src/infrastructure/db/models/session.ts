import { Schema } from 'mongoose';
import { modelOptions, reference } from './common.js';

export const sessionSchema = new Schema({
  userId: reference('User'),
  tokenHash: { type: String, required: true, match: /^[a-f0-9]{64}$/, select: false },
  expiresAt: { type: Date, required: true },
  revokedAt: { type: Date },
  lastSeenAt: { type: Date, default: Date.now },
}, { ...modelOptions, collection: 'sessions' });

sessionSchema.index({ tokenHash: 1 }, { unique: true });
sessionSchema.index({ userId: 1 });
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
