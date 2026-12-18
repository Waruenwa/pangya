import { io } from 'socket.io-client';
import { SOCKET_PATH } from '@fairway/multiplayer-contracts';

/**
 * Creates a disconnected multiplayer socket. The caller owns connection and cleanup.
 * @returns {import('socket.io-client').Socket<import('@fairway/multiplayer-contracts').ServerToClientEvents, import('@fairway/multiplayer-contracts').ClientToServerEvents>}
 */
export function createMultiplayerSocket(url = process.env.NEXT_PUBLIC_MULTIPLAYER_URL || 'http://localhost:4000') {
  return io(url, { path: SOCKET_PATH, autoConnect: false, withCredentials: true });
}
