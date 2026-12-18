import type { FastifyInstance } from 'fastify';
import { INVENTORY_PATHS, errorEnvelopeSchema, inventoryResponseSchema } from '@fairway/multiplayer-contracts';
import type { GuestAuth } from '../auth/guest-auth.js';
import { SESSION_COOKIE } from '../auth/tokens.js';
import { readPlayerInventory, receiveStarterPack } from './player-inventory.js';

const emptyObject = { type: 'object', additionalProperties: false, properties: {} };

export function registerInventoryRoutes(app: FastifyInstance, auth: GuestAuth) {
  app.get(INVENTORY_PATHS.playerInventory, {
    config: { rateLimit: { max: 120, timeWindow: '1 minute' } },
    schema: { querystring: emptyObject, response: { 200: inventoryResponseSchema, default: errorEnvelopeSchema } },
  }, async request => readPlayerInventory(auth, await auth.requireIdentity(request.cookies[SESSION_COOKIE])));

  app.post(INVENTORY_PATHS.starterPack, {
    config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    schema: { querystring: emptyObject, body: emptyObject, response: { 200: inventoryResponseSchema, default: errorEnvelopeSchema } },
  }, async request => receiveStarterPack(auth, await auth.requireIdentity(request.cookies[SESSION_COOKIE])));
}
