import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { Server } from 'socket.io';
import {
  isPingRequest, PROTOCOL_VERSION, SOCKET_EVENTS, SOCKET_PATH,
  type ClientToServerEvents, type ServerToClientEvents,
} from '@fairway/multiplayer-contracts';
import type { BackendConfig } from '../../config/env.js';
import { errorEnvelope } from '../../http/error-handler.js';

export function attachRealtime(app: FastifyInstance, config: BackendConfig) {
  const permitsOrigin = (origin: string | undefined) => origin === undefined || config.corsOrigins.includes(origin);
  const io = new Server<ClientToServerEvents, ServerToClientEvents>(app.server, {
    path: SOCKET_PATH,
    cors: { origin: [...config.corsOrigins], credentials: true },
    allowRequest: (request, callback) => callback(null, permitsOrigin(request.headers.origin)),
    maxHttpBufferSize: 16 * 1024,
  });

  io.on('connection', socket => {
    app.log.info({ socketId: socket.id }, 'Socket connected');
    socket.emit(SOCKET_EVENTS.welcome, { protocolVersion: PROTOCOL_VERSION, serverTime: new Date().toISOString() });
    socket.on(SOCKET_EVENTS.ping, (request, acknowledge) => {
      if (typeof acknowledge !== 'function') return;
      if (!isPingRequest(request)) {
        acknowledge({ ok: false, ...errorEnvelope('VALIDATION_ERROR', randomUUID()) });
        return;
      }
      app.log.debug({ socketId: socket.id, requestId: request.requestId }, 'Socket ping');
      acknowledge({ ok: true, data: { requestId: request.requestId, serverTime: new Date().toISOString() } });
    });
    socket.on('disconnect', reason => app.log.info({ socketId: socket.id, reason }, 'Socket disconnected'));
  });

  app.addHook('preClose', async () => { await io.close(); });
  return io;
}
