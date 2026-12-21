import { Schema, type Types } from 'mongoose';
import { modelOptions, reference } from './common.js';

interface UserRecord {
  kind: 'guest' | 'registered';
  displayName?: string | null;
  guestBootstrapHash?: string;
  guestSessionExpiresAt?: Date;
  status: 'active' | 'disabled';
  normalizedLogin?: string;
  selectedCharacterId?: Types.ObjectId;
  selectedClubSetItemId?: Types.ObjectId;
  tutorialStep?: number; // Legacy 18-step course
  basicsStep?: number;
  courseStep?: number;
  onboardingCompletedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export const userSchema = new Schema<UserRecord>({
  kind: { type: String, required: true, enum: ['guest', 'registered'] },
  displayName: { type: String, trim: true, minlength: 1, maxlength: 64,
    required: function(this: UserRecord): boolean { return this.kind === 'registered'; } },
  guestBootstrapHash: { type: String, match: /^[a-f0-9]{64}$/, select: false },
  guestSessionExpiresAt: { type: Date, select: false },
  status: { type: String, required: true, enum: ['active', 'disabled'], default: 'active' },
  normalizedLogin: { type: String, trim: true, lowercase: true, minlength: 1 },
  selectedCharacterId: reference('Character', false),
  selectedClubSetItemId: reference('Item', false),
  tutorialStep: { type: Number, min: 0 },
  courseStep: { type: Number, min: 0 },
  basicsStep: { type: Number, min: 0 },
  onboardingCompletedAt: { type: Date },
}, { ...modelOptions, collection: 'users' });

userSchema.index({ normalizedLogin: 1 }, { unique: true, partialFilterExpression: { normalizedLogin: { $type: 'string' } } });
userSchema.index({ status: 1 });
userSchema.index({ displayName: 1 }, {
  unique: true, collation: { locale: 'en', strength: 2, normalization: true },
  partialFilterExpression: { displayName: { $type: 'string' } },
});
userSchema.index({ guestBootstrapHash: 1 }, {
  unique: true, partialFilterExpression: { guestBootstrapHash: { $type: 'string' } },
});
