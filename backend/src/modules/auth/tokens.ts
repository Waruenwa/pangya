import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const SESSION_COOKIE = 'fairway_session';
export const BOOTSTRAP_COOKIE = 'fairway_guest_bootstrap';
export const BOOTSTRAP_TTL_SECONDS = 300;
const opaqueToken = /^[a-zA-Z0-9_-]{43}$/;

export function isSessionToken(value: unknown): value is string {
  return typeof value === 'string' && opaqueToken.test(value);
}

export function hashToken(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

function sign(secret: string, message: string) {
  return createHmac('sha256', Buffer.from(secret, 'hex')).update(message).digest('base64url');
}

export function createBootstrap(secret: string) {
  const nonce = randomBytes(32).toString('base64url');
  const expires = Date.now() + BOOTSTRAP_TTL_SECONDS * 1000;
  const payload = `${nonce}.${expires}`;
  return `${payload}.${sign(secret, `bootstrap:${payload}`)}`;
}

export function readBootstrap(secret: string, cookie: string | undefined) {
  if (!cookie || cookie.length > 120) return null;
  const [nonce, expiration, signature, ...rest] = cookie.split('.');
  if (rest.length || !isSessionToken(nonce) || !/^\d{13}$/.test(expiration ?? '') || !isSessionToken(signature)) return null;
  const expiresAt = Number(expiration);
  if (expiresAt <= Date.now()) return null;
  const expected = sign(secret, `bootstrap:${nonce}.${expiration}`);
  if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  return {
    bootstrapHash: hashToken(`bootstrap:${nonce}`),
    sessionToken: sign(secret, `session:${nonce}`),
  };
}
