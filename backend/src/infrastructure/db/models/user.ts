import { Schema } from 'mongoose';
import { modelOptions, reference, requiredKey } from './common.js';

export const userSchema = new Schema({
  kind: { type: String, required: true, enum: ['guest', 'registered'] },
  displayName: { ...requiredKey, maxlength: 64 },
  status: { type: String, required: true, enum: ['active', 'disabled'], default: 'active' },
  normalizedLogin: { type: String, trim: true, lowercase: true, minlength: 1 },
  selectedCharacterId: reference('Character', false),
}, { ...modelOptions, collection: 'users' });

userSchema.index({ normalizedLogin: 1 }, { unique: true, partialFilterExpression: { normalizedLogin: { $type: 'string' } } });
userSchema.index({ status: 1 });
