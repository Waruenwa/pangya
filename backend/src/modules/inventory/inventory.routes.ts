import type { FastifyInstance } from 'fastify';
import { ApiError } from '../../http/error-handler.js';
import { type GuestAuth, toPlayerProfile } from '../auth/guest-auth.js';
import { TUTORIAL_STEPS, playerResponseSchema, INVENTORY_PATHS, errorEnvelopeSchema, inventoryResponseSchema } from '@fairway/multiplayer-contracts';
import { SESSION_COOKIE } from '../auth/tokens.js';
import { readPlayerInventory, receiveStarterPack } from './player-inventory.js';

const emptyObject = { type: 'object', additionalProperties: false, properties: {} };

export function registerInventoryRoutes(app: FastifyInstance, auth: GuestAuth) {
  app.get(INVENTORY_PATHS.playerInventory, {
    config: { rateLimit: { max: 120, timeWindow: '1 minute' } },
    schema: { querystring: emptyObject, response: { 200: inventoryResponseSchema, default: errorEnvelopeSchema } },
  }, async request => readPlayerInventory(auth, await auth.requireIdentity(request.cookies[SESSION_COOKIE])));

  app.post<{ Body: { playerId: string; step: number } }>(INVENTORY_PATHS.tutorial, {
    config: { rateLimit: { max: 240, timeWindow: '1 minute' } },
    schema: {
      querystring: emptyObject,
      body: { type: 'object', additionalProperties: false, required: ['playerId', 'step'], properties: {
        playerId: { type: 'string' }, step: { type: 'integer', minimum: 0, maximum: TUTORIAL_STEPS.length - 1 },
      } },
      response: { 200: playerResponseSchema, default: errorEnvelopeSchema },
    },
  }, async request => {
    const { player } = await auth.requireIdentity(request.cookies[SESSION_COOKIE]);
    const { playerId, step } = request.body;
    if (player.id !== playerId) throw new ApiError(401, 'UNAUTHENTICATED');
    if (!player.onboardingComplete || step > player.tutorialStep) throw new ApiError(403, 'ONBOARDING_REQUIRED');
    // Retries and concurrent tabs can only confirm the same checkpoint once.
    const user = await auth.database.models.User.findOneAndUpdate(
      { _id: player.id, status: 'active', onboardingCompletedAt: { $ne: null } },
      { $max: { courseStep: Math.max(player.tutorialStep, step + 1) } }, { returnDocument: 'after' },
    ).lean();
    if (!user) throw new ApiError(401, 'UNAUTHENTICATED');
    return { player: toPlayerProfile(user) };
  });

  app.post(INVENTORY_PATHS.starterPack, {
    config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    schema: { querystring: emptyObject, body: emptyObject, response: { 200: inventoryResponseSchema, default: errorEnvelopeSchema } },
  }, async request => receiveStarterPack(auth, await auth.requireIdentity(request.cookies[SESSION_COOKIE])));
}
