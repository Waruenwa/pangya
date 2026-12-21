import { AUTH_PATHS, INVENTORY_PATHS, LOBBY_PATHS, MATCH_PATHS } from '@fairway/multiplayer-contracts';
import { multiplayerOrigin } from './origin.js';

export class MultiplayerApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request(path, { method = 'GET', body, signal } = {}) {
  let response;
  try {
    response = await fetch(new URL(path, multiplayerOrigin()), {
      method, credentials: 'include', cache: 'no-store', signal,
      ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new MultiplayerApiError(0, 'NETWORK_ERROR', 'Unable to reach the server. Please try again.');
  }
  if (response.status === 204 && response.ok) return null;
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new MultiplayerApiError(response.status, payload?.error?.code, payload?.error?.message || 'Something went wrong. Please try again.');
  return payload;
}

export async function getGuestSession(signal) {
  return (await request(AUTH_PATHS.session, { signal })).player;
}
export async function getPlayerProfile(signal) {
  return (await request(AUTH_PATHS.profile, { signal })).player;
}
export async function saveNickname(nickname) {
  return (await request(AUTH_PATHS.nickname, { method: 'PATCH', body: { nickname } })).player;
}
export function logoutGuest() {
  return request(AUTH_PATHS.logout, { method: 'POST' });
}

export function loginGuest() {
  // The server's one-use HttpOnly bootstrap makes repeated POSTs idempotent.
  // A same-origin lock also prevents two tabs from racing the initial cookie handshake.
  async function login() {
    const active = await getGuestSession();
    if (active) return active;
    try {
      return (await request(AUTH_PATHS.guest, { method: 'POST' })).player;
    } catch (error) {
      if (error.code !== 'GUEST_BOOTSTRAP_REQUIRED') throw error;
      const resumed = await getGuestSession();
      return resumed ?? (await request(AUTH_PATHS.guest, { method: 'POST' })).player;
    }
  }
  return typeof navigator !== 'undefined' && navigator.locks
    ? navigator.locks.request('fairway-guest-login', login)
    : login();
}

export async function completeLesson(playerId, step) {
  return (await request(INVENTORY_PATHS.tutorial, { method: 'POST', body: { playerId, step } })).player;
}

export function getInventory(signal) {
  return request(INVENTORY_PATHS.playerInventory, { signal });
}
export function receiveStarterPack(signal) {
  return request(INVENTORY_PATHS.starterPack, { method: 'POST', body: {}, signal });
}

export function getLobby(signal) {
  return request(LOBBY_PATHS.state, { signal });
}
export function createRoom(room) {
  return request(LOBBY_PATHS.create, { method: 'POST', body: room });
}
export function joinRoom(roomCode, password = '') {
  return request(LOBBY_PATHS.join.replace(':roomCode', encodeURIComponent(roomCode)), { method: 'POST', body: { password } });
}
export function leaveRoom() {
  return request(LOBBY_PATHS.leave, { method: 'POST', body: {} });
}

export function setRoomReady(roomCode, ready) {
  return request(LOBBY_PATHS.ready.replace(':roomCode', encodeURIComponent(roomCode)), { method: 'POST', body: { ready } });
}
export function updateRoomSettings(roomCode, settings) {
  return request(LOBBY_PATHS.settings.replace(':roomCode', encodeURIComponent(roomCode)), { method: 'PATCH', body: settings });
}
export function startRoomMatch(roomCode) {
  return request(LOBBY_PATHS.start.replace(':roomCode', encodeURIComponent(roomCode)), { method: 'POST', body: {} });
}
export function getMatch(matchId, signal) {
  return request(MATCH_PATHS.state.replace(':matchId', encodeURIComponent(matchId)), { signal });
}
export function markMatchLoaded(matchId, signal) {
  return request(MATCH_PATHS.loaded.replace(':matchId', encodeURIComponent(matchId)), { method: 'POST', body: {}, signal });
}

export function getTournament(matchId, signal) {
  return request(MATCH_PATHS.game.replace(':matchId', encodeURIComponent(matchId)), { signal });
}
export function submitTournamentAction(matchId, action) {
  return request(MATCH_PATHS.action.replace(':matchId', encodeURIComponent(matchId)), { method: 'POST', body: action });
}
