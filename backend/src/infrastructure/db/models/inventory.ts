import { Schema } from 'mongoose';
import { modelOptions, nonnegativeInteger, reference } from './common.js';

export const inventorySchema = new Schema({
  userId: reference('User'),
  itemId: reference('Item'),
  quantity: nonnegativeInteger,
  acquiredAt: { type: Date, required: true, default: Date.now },
}, { ...modelOptions, collection: 'inventories' });

inventorySchema.index({ userId: 1, itemId: 1 }, { unique: true });
