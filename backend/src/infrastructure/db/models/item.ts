import { Schema } from 'mongoose';
import { modelOptions, positiveInteger, reference, requiredKey } from './common.js';

export const itemSchema = new Schema({
  itemKey: requiredKey,
  kind: { type: String, required: true, enum: ['character_unlock', 'club_set', 'equipment', 'consumable'] },
  characterId: reference('Character', false),
  clubSetId: { type: String, trim: true },
  catalogVersion: positiveInteger,
  displayName: requiredKey,
  enabled: { type: Boolean, default: true },
}, { ...modelOptions, collection: 'items' });

itemSchema.index({ itemKey: 1 }, { unique: true });
itemSchema.index({ kind: 1, enabled: 1 });
