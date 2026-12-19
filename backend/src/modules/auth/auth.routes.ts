import type { FastifyInstance, FastifyReply } from 'fastify';
import {
  AUTH_PATHS, errorEnvelopeSchema, nicknameRequestSchema, playerResponseSchema, sessionResponseSchema,
} from '@fairway/multiplayer-contracts';
import type { BackendConfig } from '../../config/env.js';
import { ApiError } from '../../http/error-handler.js';
import { updateNickname } from '../players/player-profile.js';
import type { GuestAuth } from './guest-auth.js';
import { BOOTSTRAP_COOKIE, BOOTSTRAP_TTL_SECONDS, createBootstrap, readBootstrap, SESSION_COOKIE } from './tokens.js';

const noQuery = { type: 'object', additionalProperties: false, properties: {} };

export function registerAuthRoutes(app: FastifyInstance, config: BackendConfig, auth: GuestAuth, disconnectSession: (id: string) => void, profileChanged: () => void) {
  const cookieOptions = { httpOnly: true, secure: config.nodeEnv === 'production', sameSite: 'lax' as const, path: '/' };
  const setBootstrap = (reply: FastifyReply) => reply.setCookie(BOOTSTRAP_COOKIE, createBootstrap(config.sessionSecret), {
    ...cookieOptions, maxAge: BOOTSTRAP_TTL_SECONDS,
  });

  app.addHook('onRequest', (request, reply, done) => {
    reply.header('Cache-Control', 'no-store');
    if (request.method !== 'GET' && request.method !== 'HEAD' && request.method !== 'OPTIONS' &&
        !config.corsOrigins.includes(request.headers.origin ?? '')) {
      done(new ApiError(403, 'ORIGIN_NOT_ALLOWED'));
      return;
    }
    done();
  });

  app.get(AUTH_PATHS.session, {
    config: { rateLimit: { max: 120, timeWindow: '1 minute' } },
    schema: { querystring: noQuery, response: { 200: sessionResponseSchema, default: errorEnvelopeSchema } },
  }, async (request, reply) => {
    const active = await auth.authenticate(request.cookies[SESSION_COOKIE]);
    if (active) return { player: active.player };
    await auth.requireDatabase();
    if (request.cookies[SESSION_COOKIE]) reply.clearCookie(SESSION_COOKIE, cookieOptions);
    if (!readBootstrap(config.sessionSecret, request.cookies[BOOTSTRAP_COOKIE])) setBootstrap(reply);
    return { player: null };
  });

  app.post(AUTH_PATHS.guest, {
    config: { rateLimit: { max: 15, timeWindow: '1 minute' } },
    schema: { querystring: noQuery, response: { 200: playerResponseSchema, default: errorEnvelopeSchema } },
  }, async (request, reply) => {
    try {
      const { identity, token } = await auth.createOrResumeGuest(request.cookies[SESSION_COOKIE], request.cookies[BOOTSTRAP_COOKIE]);
      const maxAge = Math.max(1, Math.ceil((identity.expiresAt.getTime() - Date.now()) / 1000));
      reply.setCookie(SESSION_COOKIE, token, { ...cookieOptions, maxAge, expires: identity.expiresAt });
      reply.clearCookie(BOOTSTRAP_COOKIE, cookieOptions);
      return { player: identity.player };
    } catch (error) {
      if (error instanceof ApiError && error.apiCode === 'GUEST_BOOTSTRAP_REQUIRED') setBootstrap(reply);
      throw error;
    }
  });

  app.get(AUTH_PATHS.profile, {
    config: { rateLimit: { max: 120, timeWindow: '1 minute' } },
    schema: { querystring: noQuery, response: { 200: playerResponseSchema, default: errorEnvelopeSchema } },
  }, async request => {
    const identity = await auth.requireIdentity(request.cookies[SESSION_COOKIE]);
    return { player: identity.player };
  });

  app.patch<{ Body: { nickname: string } }>(AUTH_PATHS.nickname, {
    config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
    schema: { querystring: noQuery, body: nicknameRequestSchema, response: { 200: playerResponseSchema, default: errorEnvelopeSchema } },
  }, async request => {
    const identity = await auth.requireIdentity(request.cookies[SESSION_COOKIE]);
    const player = await updateNickname(auth, identity, request.body.nickname);
    profileChanged();
    return { player };
  });

  app.post(AUTH_PATHS.logout, {
    config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    schema: { querystring: noQuery, response: { default: errorEnvelopeSchema } },
  }, async (request, reply) => {
    const sessionId = await auth.revoke(request.cookies[SESSION_COOKIE]);
    if (sessionId) disconnectSession(sessionId);
    reply.clearCookie(SESSION_COOKIE, cookieOptions);
    reply.clearCookie(BOOTSTRAP_COOKIE, cookieOptions);
    return reply.code(204).send();
  });
}
