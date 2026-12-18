import type { FastifyInstance } from 'fastify';
import {
  API_BASE_PATH, API_VERSION, errorEnvelopeSchema, healthResponseSchema, readinessResponseSchema,
  type HealthResponse, type ReadinessResponse,
} from '@fairway/multiplayer-contracts';
import type { Database } from '../infrastructure/db/connection.js';
import { ApiError } from './error-handler.js';

const noQuery = { type: 'object', additionalProperties: false, properties: {} };

export function registerHealthRoutes(app: FastifyInstance, database: Database) {
  app.get(`${API_BASE_PATH}/health`, {
    schema: { querystring: noQuery, response: { 200: healthResponseSchema, default: errorEnvelopeSchema } },
  }, (): HealthResponse => ({ status: 'ok', service: 'multiplayer', apiVersion: API_VERSION }));

  app.get(`${API_BASE_PATH}/health/ready`, {
    schema: { querystring: noQuery, response: { 200: readinessResponseSchema, default: errorEnvelopeSchema } },
  }, async (): Promise<ReadinessResponse> => {
    if (!await database.ready()) throw new ApiError(503, 'DATABASE_UNAVAILABLE');
    return { status: 'ready', database: 'connected' };
  });
}
