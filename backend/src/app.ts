import { randomUUID } from 'node:crypto';
import Fastify, { LogController } from 'fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import type { BackendConfig } from './config/env.js';
import { Database } from './infrastructure/db/connection.js';
import { attachRealtime, sessionRoom } from './infrastructure/realtime/socket.js';
import { ApiError, registerErrorHandlers } from './http/error-handler.js';
import { registerHealthRoutes } from './http/health.routes.js';
import { GuestAuth } from './modules/auth/guest-auth.js';
import { Lobby } from './modules/rooms/lobby.js';
import { registerLobbyRoutes } from './modules/rooms/lobby.routes.js';
import { registerInventoryRoutes } from './modules/inventory/inventory.routes.js';
import { registerAuthRoutes } from './modules/auth/auth.routes.js';

export function createApp(config: BackendConfig) {
  const app = Fastify({
    logger: {
      level: config.logLevel,
      redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]',
        'authorization', 'cookie', 'token', 'tokenHash', 'mongodbUri', 'MONGODB_URI', 'sessionSecret', 'SESSION_SECRET'],
    },
    requestIdHeader: false,
    genReqId: () => randomUUID(),
    logController: new LogController({ disableRequestLogging: true }),
    ajv: { customOptions: { removeAdditional: false } },
  });
  registerErrorHandlers(app);
  app.register(cors, {
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PATCH', 'OPTIONS'],
    origin(origin, callback) {
      if (origin === undefined) callback(null, false);
      else if (config.corsOrigins.includes(origin)) callback(null, true);
      else callback(new ApiError(403, 'ORIGIN_NOT_ALLOWED'), false);
    },
  });
  app.register(cookie);
  app.register(rateLimit, { global: false, errorResponseBuilder: () => new ApiError(429, 'RATE_LIMITED') });
  app.addHook('onResponse', (request, reply, done) => {
    request.log.info({ method: request.method, path: request.url.split('?')[0], statusCode: reply.statusCode,
      responseTime: reply.elapsedTime }, 'Request completed');
    done();
  });

  const database = new Database(config, app.log);
  registerHealthRoutes(app, database);
  const auth = new GuestAuth(database, config);
  const lobby = new Lobby(auth, config.roomReconnectGraceMs, config.matchLoadingTimeoutMs, app.log);
  const io = attachRealtime(app, config, auth, lobby);
  app.register(async scope => {
    registerAuthRoutes(scope, config, auth, sessionId => io.in(sessionRoom(sessionId)).disconnectSockets(true), () => lobby.changed());
    registerInventoryRoutes(scope, auth);
    registerLobbyRoutes(scope, auth, lobby);
  });
  app.addHook('onClose', () => database.close());

  return {
    app, database, io,
    async start() {
      const address = await app.listen({ host: config.host, port: config.port });
      database.start();
      lobby.start();
      return address;
    },
    close: () => app.close(),
  };
}
