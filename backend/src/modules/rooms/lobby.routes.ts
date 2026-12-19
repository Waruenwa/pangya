import type { FastifyInstance } from 'fastify';
import {
  LOBBY_PATHS, MATCH_PATHS, createRoomRequestSchema, joinRoomRequestSchema, lobbyResponseSchema, errorEnvelopeSchema, readyRequestSchema, matchResponseSchema, tournamentActionSchema,
  type CreateRoomRequest, type TournamentAction,
} from '@fairway/multiplayer-contracts';
import type { GuestAuth } from '../auth/guest-auth.js';
import { SESSION_COOKIE } from '../auth/tokens.js';
import type { Lobby } from './lobby.js';

const emptyObject = { type: 'object', additionalProperties: false, properties: {} };
const response = { 200: lobbyResponseSchema, default: errorEnvelopeSchema };
const matchResponse = { 200: matchResponseSchema, default: errorEnvelopeSchema };
const roomParams = { type: 'object', required: ['roomCode'], additionalProperties: false,
  properties: { roomCode: { type: 'string', pattern: '^[A-Za-z0-9-]{1,40}$' } } };
const matchParams = { type: 'object', required: ['matchId'], additionalProperties: false,
  properties: { matchId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' } } };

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
      params: roomParams,
    },
  }, async request => {
    const identity = await auth.requireIdentity(request.cookies[SESSION_COOKIE]);
    await lobby.join(identity, request.params.roomCode, request.body.password);
    return lobby.state(identity);
  });

  app.post<{ Body: { ready: boolean }; Params: { roomCode: string } }>(LOBBY_PATHS.ready, {
    config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
    schema: { querystring: emptyObject, params: roomParams, body: readyRequestSchema, response },
  }, async request => {
    const identity = await auth.requireIdentity(request.cookies[SESSION_COOKIE]);
    await lobby.ready(identity, request.params.roomCode, request.body.ready);
    return lobby.state(identity);
  });

  app.patch<{ Body: CreateRoomRequest; Params: { roomCode: string } }>(LOBBY_PATHS.settings, {
    config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    schema: { querystring: emptyObject, params: roomParams, body: createRoomRequestSchema, response },
  }, async request => {
    const identity = await auth.requireIdentity(request.cookies[SESSION_COOKIE]);
    await lobby.settings(identity, request.params.roomCode, request.body);
    return lobby.state(identity);
  });

  app.post<{ Params: { roomCode: string } }>(LOBBY_PATHS.start, {
    config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    schema: { querystring: emptyObject, params: roomParams, body: emptyObject, response: matchResponse },
  }, async request => lobby.matches.start(await auth.requireIdentity(request.cookies[SESSION_COOKIE]), request.params.roomCode));

  app.get<{ Params: { matchId: string } }>(MATCH_PATHS.state, {
    config: { rateLimit: { max: 600, timeWindow: '1 minute' } },
    schema: { querystring: emptyObject, params: matchParams, response: matchResponse },
  }, async request => lobby.matches.state(await auth.requireIdentity(request.cookies[SESSION_COOKIE]), request.params.matchId));

  app.post<{ Params: { matchId: string } }>(MATCH_PATHS.loaded, {
    config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
    schema: { querystring: emptyObject, params: matchParams, body: emptyObject, response: matchResponse },
  }, async request => lobby.matches.loaded(await auth.requireIdentity(request.cookies[SESSION_COOKIE]), request.params.matchId));

  app.get<{ Params: { matchId: string } }>(MATCH_PATHS.game, {
    config: { rateLimit: { max: 600, timeWindow: '1 minute' } },
    schema: { querystring: emptyObject, params: matchParams },
  }, async request => lobby.matches.gameState(await auth.requireIdentity(request.cookies[SESSION_COOKIE]), request.params.matchId));

  app.post<{ Params: { matchId: string }; Body: TournamentAction }>(MATCH_PATHS.action, {
    config: { rateLimit: { max: 120, timeWindow: '1 minute' } },
    schema: { querystring: emptyObject, params: matchParams, body: tournamentActionSchema },
  }, async request => lobby.matches.gameAction(await auth.requireIdentity(request.cookies[SESSION_COOKIE]), request.params.matchId, request.body));

  app.post(LOBBY_PATHS.leave, {
    config: { rateLimit: { max: 40, timeWindow: '1 minute' } },
    schema: { querystring: emptyObject, body: emptyObject, response },
  }, async request => {
    const identity = await auth.requireIdentity(request.cookies[SESSION_COOKIE]);
    await lobby.leave(identity.player.id);
    return lobby.state(identity);
  });
}
