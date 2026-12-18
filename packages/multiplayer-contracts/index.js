export const API_VERSION = 'v1';
export const API_BASE_PATH = `/api/${API_VERSION}`;
export const SOCKET_PATH = '/socket.io';
export const PROTOCOL_VERSION = 1;
export const SOCKET_EVENTS = Object.freeze({
  welcome: 'system:welcome',
  ping: 'system:ping',
});

const requestId = { type: 'string', minLength: 1, maxLength: 128 };
export const errorEnvelopeSchema = {
  type: 'object', additionalProperties: false, required: ['error'],
  properties: {
    error: {
      type: 'object', additionalProperties: false, required: ['code', 'message', 'requestId'],
      properties: { code: { type: 'string' }, message: { type: 'string' }, requestId },
    },
  },
};
export const healthResponseSchema = {
  type: 'object', additionalProperties: false, required: ['status', 'service', 'apiVersion'],
  properties: {
    status: { const: 'ok' }, service: { const: 'multiplayer' }, apiVersion: { const: API_VERSION },
  },
};
export const readinessResponseSchema = {
  type: 'object', additionalProperties: false, required: ['status', 'database'],
  properties: { status: { const: 'ready' }, database: { const: 'connected' } },
};

export function isPingRequest(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === 1 && Object.hasOwn(value, 'requestId') &&
    typeof value.requestId === 'string' && value.requestId.length >= requestId.minLength &&
    value.requestId.length <= requestId.maxLength && /^[A-Za-z0-9._:-]+$/.test(value.requestId);
}
