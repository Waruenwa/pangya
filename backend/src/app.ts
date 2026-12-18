import { randomUUID } from 'node:crypto';
import Fastify, { LogController } from 'fastify';
import cors from '@fastify/cors';
import type { BackendConfig } from './config/env.js';
import { Database } from './infrastructure/db/connection.js';
import { attachRealtime } from './infrastructure/realtime/socket.js';
import { ApiError, registerErrorHandlers } from './http/error-handler.js';
import { registerHealthRoutes } from './http/health.routes.js';

export function createApp(config: BackendConfig) {
  const app = Fastify({
    logger: {
      level: config.logLevel,
      redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]',
        'authorization', 'cookie', 'token', 'tokenHash', 'mongodbUri', 'MONGODB_URI'],
    },
    requestIdHeader: false,
    genReqId: () => randomUUID(),
    logController: new LogController({ disableRequestLogging: true }),
    ajv: { customOptions: { removeAdditional: false } },
  });
  registerErrorHandlers(app);
  app.register(cors, {
    credentials: true,
    origin(origin, callback) {
      if (origin === undefined) callback(null, false);
      else if (config.corsOrigins.includes(origin)) callback(null, true);
      else callback(new ApiError(403, 'ORIGIN_NOT_ALLOWED'), false);
    },
  });
  app.addHook('onResponse', (request, reply, done) => {
    request.log.info({ method: request.method, path: request.url.split('?')[0], statusCode: reply.statusCode,
      responseTime: reply.elapsedTime }, 'Request completed');
    done();
  });

  const database = new Database(config, app.log);
  registerHealthRoutes(app, database);
  const io = attachRealtime(app, config);
  app.addHook('onClose', () => database.close());

  return {
    app, database, io,
    async start() {
      const address = await app.listen({ host: config.host, port: config.port });
      database.start();
      return address;
    },
    close: () => app.close(),
  };
}
