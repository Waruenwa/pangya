import { io } from 'socket.io-client';
import { SOCKET_PATH } from '@fairway/multiplayer-contracts';
import { multiplayerOrigin } from './origin.js';

/**
 * Creates a disconnected multiplayer socket. The caller owns connection and cleanup.
 * @returns {import('socket.io-client').Socket<import('@fairway/multiplayer-contracts').ServerToClientEvents, import('@fairway/multiplayer-contracts').ClientToServerEvents>}
 */
export function createMultiplayerSocket(url = multiplayerOrigin()) {
  return io(url, { path: SOCKET_PATH, autoConnect: false, withCredentials: true });
}
