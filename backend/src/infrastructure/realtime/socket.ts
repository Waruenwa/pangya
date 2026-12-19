import { randomUUID } from 'node:crypto';
import { fastifyCookie } from '@fastify/cookie';
import type { FastifyInstance } from 'fastify';
import { Server } from 'socket.io';
import {
  isPingRequest, PROTOCOL_VERSION, SOCKET_EVENTS, SOCKET_PATH,
  type ClientToServerEvents, type ServerToClientEvents, type ErrorCode,
} from '@fairway/multiplayer-contracts';
import type { BackendConfig } from '../../config/env.js';
import { ApiError, errorEnvelope } from '../../http/error-handler.js';
import type { GuestAuth } from '../../modules/auth/guest-auth.js';
import type { Lobby } from '../../modules/rooms/lobby.js';
import { SESSION_COOKIE } from '../../modules/auth/tokens.js';

interface SocketIdentity { sessionId: string; userId: string; expiresAt: number }

export const sessionRoom = (id: string) => `session:${id}`;

function authenticationError(code: ErrorCode) {
  const envelope = errorEnvelope(code, randomUUID());
  return Object.assign(new Error(envelope.error.message), { data: envelope.error });
}

function tokenFrom(header: string | undefined) {
  return fastifyCookie.parse(header ?? '')[SESSION_COOKIE];
}

export function attachRealtime(app: FastifyInstance, config: BackendConfig, auth: GuestAuth, lobby: Lobby) {
  const permitsOrigin = (origin: string | undefined) => origin === undefined || config.corsOrigins.includes(origin);
  const io = new Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketIdentity>(app.server, {
    path: SOCKET_PATH,
    cors: { origin: [...config.corsOrigins], credentials: true },
    allowRequest: (request, callback) => callback(null, permitsOrigin(request.headers.origin)),
    maxHttpBufferSize: 16 * 1024,
  });

  const lobbyChannel = 'lobby:subscribers';
  lobby.setNotifier(() => io.to(lobbyChannel).emit(SOCKET_EVENTS.lobbyChanged));
  const userChannel = (id: string) => `player:${id}`;
  lobby.matches.setStartNotifier((ids, matchId) => io.to(ids.map(userChannel)).emit(SOCKET_EVENTS.matchStarted, { matchId }));

  io.use(async (socket, next) => {
    try {
      const identity = await auth.authenticate(tokenFrom(socket.request.headers.cookie));
      if (!identity) return next(authenticationError('UNAUTHENTICATED'));
      socket.data = { userId: identity.player.id, sessionId: identity.sessionId, expiresAt: identity.expiresAt.getTime() };
      next();
    } catch (error) {
      next(authenticationError(error instanceof ApiError ? error.apiCode : 'INTERNAL_ERROR'));
    }
  });

  io.on('connection', socket => {
    void socket.join([sessionRoom(socket.data.sessionId), userChannel(socket.data.userId)]);
    app.log.info({ socketId: socket.id, userId: socket.data.userId }, 'Authenticated socket connected');
    let expiryTimer: ReturnType<typeof setTimeout> | undefined;
    const expire = () => {
      const remaining = socket.data.expiresAt - Date.now();
      if (remaining <= 0) socket.disconnect(true);
      else {
        expiryTimer = setTimeout(expire, Math.min(remaining, 0x7fffffff));
        expiryTimer.unref();
      }
    };
    expire();
    socket.emit(SOCKET_EVENTS.welcome, { protocolVersion: PROTOCOL_VERSION, serverTime: new Date().toISOString(), userId: socket.data.userId });

    let pings = 0;
    let resetAt = Date.now() + 10000;
    socket.on(SOCKET_EVENTS.ping, async (request, acknowledge) => {
      if (typeof acknowledge !== 'function') return;
      const now = Date.now();
      if (now >= resetAt) { resetAt = now + 10000; pings = 0; }
      if (++pings > 20) {
        acknowledge({ ok: false, ...errorEnvelope('RATE_LIMITED', randomUUID()) });
        return;
      }
      try {
        // Revalidate on protected events to enforce revocation even after the handshake.
        const identity = await auth.authenticate(tokenFrom(socket.request.headers.cookie));
        if (!identity || identity.sessionId !== socket.data.sessionId) {
          acknowledge({ ok: false, ...errorEnvelope('UNAUTHENTICATED', randomUUID()) });
          socket.disconnect(true);
          return;
        }
        if (!isPingRequest(request)) {
          acknowledge({ ok: false, ...errorEnvelope('VALIDATION_ERROR', randomUUID()) });
          return;
        }
        app.log.debug({ socketId: socket.id, requestId: request.requestId }, 'Socket ping');
        acknowledge({ ok: true, data: { requestId: request.requestId, serverTime: new Date().toISOString() } });
      } catch (error) {
        acknowledge({ ok: false, ...errorEnvelope(error instanceof ApiError ? error.apiCode : 'INTERNAL_ERROR', randomUUID()) });
      }
    });
    let subscriptions = 0;
    let subscribeResetAt = Date.now() + 10000;
    socket.on(SOCKET_EVENTS.lobbySubscribe, async acknowledge => {
      if (typeof acknowledge !== 'function') return;
      const now = Date.now();
      if (now >= subscribeResetAt) { subscribeResetAt = now + 10000; subscriptions = 0; }
      if (++subscriptions > 10) {
        acknowledge({ ok: false, ...errorEnvelope('RATE_LIMITED', randomUUID()) });
        return;
      }
      try {
        const identity = await auth.requireIdentity(tokenFrom(socket.request.headers.cookie));
        if (identity.sessionId !== socket.data.sessionId) throw new ApiError(401, 'UNAUTHENTICATED');
        await lobby.requireEquipment(identity);
        if (socket.disconnected) return;
        await socket.join(lobbyChannel);
        if (socket.disconnected) return;
        lobby.subscribe(identity.player.id, socket.id);
        acknowledge({ ok: true, data: { onlinePlayers: lobby.onlinePlayers } });
      } catch (error) {
        acknowledge({ ok: false, ...errorEnvelope(error instanceof ApiError ? error.apiCode : 'INTERNAL_ERROR', randomUUID()) });
      }
    });
    socket.on('disconnect', reason => {
      lobby.disconnect(socket.data.userId, socket.id);
      clearTimeout(expiryTimer);
      app.log.info({ socketId: socket.id, reason }, 'Socket disconnected');
    });
  });

  app.addHook('preClose', async () => { lobby.stop(); await io.close(); });
  return io;
}
