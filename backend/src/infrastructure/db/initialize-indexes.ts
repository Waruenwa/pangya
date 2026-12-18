import mongoose from 'mongoose';
import { readConfig } from '../../config/env.js';
import { mongoOptions } from './connection.js';
import { ensureIndexes } from './indexes.js';
import { registerModels } from './models/index.js';

const connection = mongoose.createConnection();
connection.on('error', () => {}); // command failure is reported by the awaited operation
try {
  const config = readConfig();
  await connection.openUri(config.mongodbUri, mongoOptions(config));
  await ensureIndexes(registerModels(connection));
  console.log(JSON.stringify({ level: 'info', message: 'MongoDB collections and indexes initialized' }));
} catch (error) {
  console.error(JSON.stringify({ level: 'error', errorName: error instanceof Error ? error.name : 'UnknownError', message: 'MongoDB index initialization failed' }));
  process.exitCode = 1;
} finally {
  await connection.destroy();
}
