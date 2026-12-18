import mongoose from 'mongoose';
import type { FastifyBaseLogger } from 'fastify';
import type { BackendConfig } from '../../config/env.js';
import { registerModels } from './models/index.js';
import { ensureStarterCatalog, readStarterCatalog } from '../../modules/inventory/catalog.js';
import { ensureIndexes } from './indexes.js';

export function mongoOptions(config: BackendConfig) {
  return {
    autoCreate: false, autoIndex: false, bufferCommands: false,
    serverSelectionTimeoutMS: config.dbConnectTimeoutMs,
    connectTimeoutMS: config.dbConnectTimeoutMs,
    heartbeatFrequencyMS: 1000,
  };
}

function errorName(error: unknown) {
  return error instanceof Error ? error.name : 'UnknownError';
}

export class Database {
  readonly connection = mongoose.createConnection();
  readonly models = registerModels(this.connection);
  private attempt?: Promise<void>;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private closePromise?: Promise<void>;
  private retryDelay = 250;
  private prepared = false;
  private stopped = false;

  constructor(private readonly config: BackendConfig, private readonly log: FastifyBaseLogger) {
    this.connection.on('connected', () => this.log.info('MongoDB connected'));
    this.connection.on('disconnected', () => this.log.warn('MongoDB disconnected'));
    this.connection.on('reconnected', () => this.log.info('MongoDB reconnected'));
    this.connection.on('error', error => this.log.warn({ errorName: errorName(error) }, 'MongoDB connection error'));
  }

  start() {
    if (this.stopped || this.prepared || this.attempt || this.retryTimer) return;
    this.attempt = this.open().finally(() => { this.attempt = undefined; });
  }

  private async open() {
    try {
      if (this.connection.readyState !== 1) {
        await this.connection.openUri(this.config.mongodbUri, mongoOptions(this.config));
      }
      if (this.stopped) return;
      if (this.config.nodeEnv !== 'production') {
        await ensureIndexes(this.models);
        await ensureStarterCatalog(this.models);
      } else {
        await readStarterCatalog(this.models);
      }
      this.prepared = true;
      this.retryDelay = 250;
      this.log.info('MongoDB initialization completed');
    } catch (error) {
      if (this.stopped) return;
      const delay = this.retryDelay;
      this.retryDelay = Math.min(delay * 2, 5000);
      this.log.warn({ errorName: errorName(error), retryInMs: delay }, 'MongoDB initialization failed; retry scheduled');
      this.retryTimer = setTimeout(() => {
        this.retryTimer = undefined;
        this.start();
      }, delay);
      this.retryTimer.unref();
    }
  }

  async ready(): Promise<boolean> {
    if (this.stopped || !this.prepared || this.connection.readyState !== 1 || !this.connection.db) return false;
    try {
      const result = await this.connection.db.command({ ping: 1 }, {
        timeoutMS: Math.min(this.config.dbConnectTimeoutMs, 2000),
      });
      return result.ok === 1 && !this.stopped;
    } catch {
      return false;
    }
  }

  close(): Promise<void> {
    if (!this.closePromise) {
      this.stopped = true;
      clearTimeout(this.retryTimer);
      this.retryTimer = undefined;
      this.closePromise = this.finishClose();
    }
    return this.closePromise;
  }

  private async finishClose() {
    await this.attempt;
    await this.connection.destroy();
  }
}
