import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);

export async function hashRoomPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  const hash = await derive(password, salt, 32) as Buffer;
  return `${salt}:${hash.toString('hex')}`;
}

export async function checkRoomPassword(password: string, stored: string | null | undefined) {
  if (!stored || !/^[a-f0-9]{32}:[a-f0-9]{64}$/.test(stored)) return false;
  const [salt, expected] = stored.split(':');
  const hash = await derive(password, salt, 32) as Buffer;
  return timingSafeEqual(hash, Buffer.from(expected, 'hex'));
}
