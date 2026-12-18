import { Schema } from 'mongoose';
import { modelOptions, positiveInteger, requiredKey } from './common.js';

export const characterSchema = new Schema({
  characterKey: requiredKey,
  name: requiredKey,
  assetKey: requiredKey,
  catalogVersion: positiveInteger,
  enabled: { type: Boolean, default: true },
}, { ...modelOptions, collection: 'characters' });

characterSchema.index({ characterKey: 1 }, { unique: true });
characterSchema.index({ enabled: 1 });
