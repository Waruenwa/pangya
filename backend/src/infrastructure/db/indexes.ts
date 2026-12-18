import type { DatabaseModels } from './models/index.js';

// Explicit, additive index creation. Existing collections and indexes are retained.
export async function ensureIndexes(models: DatabaseModels) {
  for (const model of Object.values(models)) {
    await model.createCollection();
    await model.createIndexes();
  }
}
