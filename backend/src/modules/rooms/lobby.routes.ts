import type { FastifyInstance } from 'fastify';
import {
  LOBBY_PATHS, createRoomRequestSchema, joinRoomRequestSchema, lobbyResponseSchema, errorEnvelopeSchema,
  type CreateRoomRequest,
} from '@fairway/multiplayer-contracts';
import type { GuestAuth } from '../auth/guest-auth.js';
import { SESSION_COOKIE } from '../auth/tokens.js';
import type { Lobby } from './lobby.js';

const emptyObject = { type: 'object', additionalProperties: false, properties: {} };
const response = { 200: lobbyResponseSchema, default: errorEnvelopeSchema };

export function registerLobbyRoutes(app: FastifyInstance, auth: GuestAuth, lobby: Lobby) {
  app.get(LOBBY_PATHS.state, {
    config: { rateLimit: { max: 600, timeWindow: '1 minute' } },
    schema: { querystring: emptyObject, response },
  }, async request => lobby.state(await auth.requireIdentity(request.cookies[SESSION_COOKIE])));

  app.post<{ Body: CreateRoomRequest }>(LOBBY_PATHS.create, {
    config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
    schema: { querystring: emptyObject, body: createRoomRequestSchema, response },
  }, async request => {
    const identity = await auth.requireIdentity(request.cookies[SESSION_COOKIE]);
    await lobby.create(identity, request.body);
    return lobby.state(identity);
  });

  app.post<{ Body: { password?: string }; Params: { roomCode: string } }>(LOBBY_PATHS.join, {
    config: { rateLimit: { max: 40, timeWindow: '1 minute' } },
    schema: {
      querystring: emptyObject, body: joinRoomRequestSchema, response,
      params: { type: 'object', required: ['roomCode'], additionalProperties: false,
        properties: { roomCode: { type: 'string', pattern: '^[A-Za-z0-9-]{1,40}$' } } },
    },
  }, async request => {
    const identity = await auth.requireIdentity(request.cookies[SESSION_COOKIE]);
    await lobby.join(identity, request.params.roomCode, request.body.password);
    return lobby.state(identity);
  });

  app.post(LOBBY_PATHS.leave, {
    config: { rateLimit: { max: 40, timeWindow: '1 minute' } },
    schema: { querystring: emptyObject, body: emptyObject, response },
  }, async request => {
    const identity = await auth.requireIdentity(request.cookies[SESSION_COOKIE]);
    await lobby.leave(identity.player.id);
    return lobby.state(identity);
  });
}
