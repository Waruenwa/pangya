import type { FastifyInstance } from 'fastify';
import type { ApiErrorEnvelope, ErrorCode } from '@fairway/multiplayer-contracts';

const messages: Record<ErrorCode, string> = {
  VALIDATION_ERROR: 'Invalid request',
  NOT_FOUND: 'Route not found',
  ORIGIN_NOT_ALLOWED: 'Origin not allowed',
  DATABASE_UNAVAILABLE: 'Database unavailable',
  INTERNAL_ERROR: 'Internal server error',
  UNAUTHENTICATED: 'Your session has expired. Please sign in again.',
  GUEST_BOOTSTRAP_REQUIRED: 'Guest login could not be started. Please try again.',
  NICKNAME_INVALID: 'Choose a valid nickname.',
  NICKNAME_TAKEN: 'This nickname is already taken.',
  RATE_LIMITED: 'Too many requests. Please try again shortly.',
  NICKNAME_REQUIRED: 'Choose a nickname before receiving your starter pack.',
  INVENTORY_INCONSISTENT: 'Your inventory is temporarily unavailable. Please try again.',
  ONBOARDING_REQUIRED: 'Complete onboarding and equip your golfer and clubs first.',
  ROOM_NOT_FOUND: 'This room is no longer available.',
  ROOM_FULL: 'This room is full.',
  ROOM_NOT_WAITING: 'This room is no longer waiting for players.',
  ROOM_PASSWORD_INVALID: 'Incorrect room password.',
  ALREADY_IN_ROOM: 'Leave your current room before joining another.',
  ROOM_STATE_CHANGED: 'The room changed. Please try again.',
  HOST_REQUIRED: 'Only the room host can do this.',
  NOT_ROOM_MEMBER: 'You are not a member of this room.',
  PLAYERS_NOT_READY: 'At least two online players are required, and every guest must be ready.',
  MATCH_NOT_FOUND: 'This match is not available.',
  MATCH_NOT_LOADING: 'This match is no longer loading.',
  MATCH_NOT_PLAYING: 'This tournament is not accepting shots.',
  SHOT_REJECTED: 'The server rejected this action.',
  STALE_ACTION: 'The tournament state changed. Resynchronize and try again.',
};

export function errorEnvelope(code: ErrorCode, requestId: string, message = messages[code]): ApiErrorEnvelope {
  return { error: { code, message, requestId } };
}

export class ApiError extends Error {
  constructor(readonly statusCode: number, readonly apiCode: ErrorCode, readonly publicMessage?: string) {
    super(publicMessage ?? messages[apiCode]);
  }
}

export function registerErrorHandlers(app: FastifyInstance) {
  app.setNotFoundHandler((request, reply) => reply.code(404).send(errorEnvelope('NOT_FOUND', request.id)));
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ApiError) return reply.code(error.statusCode).send(errorEnvelope(error.apiCode, request.id, error.publicMessage));
    if (error instanceof Error && 'statusCode' in error && typeof error.statusCode === 'number' &&
        error.statusCode >= 400 && error.statusCode < 500) {
      return reply.code(error.statusCode).send(errorEnvelope(error.statusCode === 429 ? 'RATE_LIMITED' : 'VALIDATION_ERROR', request.id));
    }
    request.log.error({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Unhandled request error');
    return reply.code(500).send(errorEnvelope('INTERNAL_ERROR', request.id));
  });
}
