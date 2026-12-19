export const API_VERSION = 'v1';
export const API_BASE_PATH = `/api/${API_VERSION}`;
export const SOCKET_PATH = '/socket.io';
export const PROTOCOL_VERSION = 1;
export const AUTH_PATHS = Object.freeze({
  session: `${API_BASE_PATH}/auth/session`,
  guest: `${API_BASE_PATH}/auth/guest`,
  logout: `${API_BASE_PATH}/auth/logout`,
  profile: `${API_BASE_PATH}/players/me`,
  nickname: `${API_BASE_PATH}/players/me/nickname`,
});
export const INVENTORY_PATHS = Object.freeze({
  playerInventory: `${API_BASE_PATH}/players/me/inventory`,
  starterPack: `${API_BASE_PATH}/players/me/starter-pack`,
});
export const STARTER_PACK = Object.freeze({
  catalogVersion: 1,
  character: Object.freeze({
    characterKey: 'roi', itemKey: 'character-roi', name: 'ROI', assetKey: '/assets/characters/roi_golf.glb',
  }),
  clubSet: Object.freeze({
    itemKey: 'club-set-lagoon', clubSetId: 'full-size-flight-v1', name: 'Lagoon',
  }),
});
export const LOBBY_PATHS = Object.freeze({
  state: `${API_BASE_PATH}/lobby`, create: `${API_BASE_PATH}/rooms`,
  join: `${API_BASE_PATH}/rooms/:roomCode/join`, leave: `${API_BASE_PATH}/rooms/leave`,
});
export const ROOM_CAPACITIES = Object.freeze([2, 4, 10, 20, 30]);
export const ROOM_HOLE_COUNTS = Object.freeze([3, 6, 9, 12]);
export const SOCKET_EVENTS = Object.freeze({
  welcome: 'system:welcome',
  ping: 'system:ping',
  lobbySubscribe: 'lobby:subscribe',
  lobbyChanged: 'lobby:changed',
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

// Normalize exactly once for both the UI preview and the authoritative API.
export function validateNickname(input) {
  if (typeof input !== 'string') return { ok: false, message: 'Choose a nickname between 2 and 16 characters.' };
  const nickname = input.trim().normalize('NFC');
  if ([...nickname].length < 2 || [...nickname].length > 16) {
    return { ok: false, message: 'Choose a nickname between 2 and 16 characters.' };
  }
  if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N}_-]*$/u.test(nickname)) {
    return { ok: false, message: 'Use letters, numbers, underscores or hyphens, starting with a letter or number.' };
  }
  return { ok: true, nickname };
}

export const playerProfileSchema = {
  type: 'object', additionalProperties: false, required: ['id', 'kind', 'nickname', 'createdAt', 'onboardingComplete'],
  properties: {
    id: { type: 'string' }, kind: { enum: ['guest', 'registered'] },
    nickname: { anyOf: [{ type: 'string' }, { type: 'null' }] }, createdAt: { type: 'string' }, onboardingComplete: { type: 'boolean' },
  },
};
export const sessionResponseSchema = {
  type: 'object', additionalProperties: false, required: ['player'],
  properties: { player: { anyOf: [playerProfileSchema, { type: 'null' }] } },
};
export const playerResponseSchema = {
  type: 'object', additionalProperties: false, required: ['player'], properties: { player: playerProfileSchema },
};
export const nicknameRequestSchema = {
  type: 'object', additionalProperties: false, required: ['nickname'], properties: { nickname: { type: 'string', maxLength: 64 } },
};

const nullableId = { anyOf: [{ type: 'string' }, { type: 'null' }] };
const inventoryItemSchema = {
  type: 'object', additionalProperties: false,
  required: ['itemId', 'itemKey', 'kind', 'displayName', 'quantity', 'characterId', 'characterKey', 'clubSetId'],
  properties: {
    itemId: { type: 'string' }, itemKey: { type: 'string' },
    kind: { enum: ['character_unlock', 'club_set', 'equipment', 'consumable'] },
    displayName: { type: 'string' }, quantity: { type: 'integer', minimum: 1 },
    characterId: nullableId, characterKey: nullableId, clubSetId: nullableId,
  },
};
export const inventoryResponseSchema = {
  type: 'object', additionalProperties: false, required: ['player', 'items', 'equipped'],
  properties: {
    player: playerProfileSchema,
    items: { type: 'array', items: inventoryItemSchema },
    equipped: {
      type: 'object', additionalProperties: false,
      required: ['characterId', 'characterKey', 'clubSetItemId', 'clubSetId'],
      properties: {
        characterId: nullableId, characterKey: nullableId, clubSetItemId: nullableId, clubSetId: nullableId,
      },
    },
  },
};

export const createRoomRequestSchema = {
  type: 'object', additionalProperties: false,
  required: ['name', 'mode', 'maxPlayers', 'holeIds', 'durationMinutes', 'visibility'],
  properties: {
    name: { type: 'string', minLength: 1, maxLength: 80 },
    mode: { const: 'tournament' },
    maxPlayers: { enum: [...ROOM_CAPACITIES] },
    holeIds: { type: 'array', minItems: 3, maxItems: 12, uniqueItems: true, items: { type: 'string', maxLength: 64 } },
    durationMinutes: { type: 'integer', minimum: 5, maximum: 180 },
    visibility: { enum: ['public', 'private'] },
    password: { type: 'string', maxLength: 64 },
  },
};
export const joinRoomRequestSchema = {
  type: 'object', additionalProperties: false,
  properties: { password: { type: 'string', maxLength: 64 } },
};
const courseSummarySchema = {
  type: 'object', additionalProperties: false,
  required: ['courseId', 'courseVersion', 'physicsVersion', 'holeId', 'holeNumber', 'name', 'par'],
  properties: {
    courseId: { type: 'string' }, courseVersion: { type: 'integer' }, physicsVersion: { type: 'integer' },
    holeId: { type: 'string' }, holeNumber: { type: 'integer' }, name: { type: 'string' }, par: { type: 'integer' },
  },
};
const roomProperties = {
  roomCode: { type: 'string' }, name: { type: 'string' }, mode: { const: 'tournament' },
  visibility: { enum: ['public', 'private'] }, status: { enum: ['waiting', 'in_progress'] },
  maxPlayers: { type: 'integer' }, playerCount: { type: 'integer' }, holeCount: { type: 'integer' },
  durationSeconds: { type: 'integer' }, revision: { type: 'integer' },
};
const roomSummarySchema = {
  type: 'object', additionalProperties: false, required: Object.keys(roomProperties), properties: roomProperties,
};
const roomDetailProperties = {
  ...roomProperties, ownerId: { type: 'string' }, ownerName: { type: 'string' },
  orderedHoles: { type: 'array', items: courseSummarySchema },
  members: {
    type: 'array', items: {
      type: 'object', additionalProperties: false, required: ['userId', 'nickname', 'online'],
      properties: { userId: { type: 'string' }, nickname: { type: 'string' }, online: { type: 'boolean' } },
    },
  },
};
export const lobbyResponseSchema = {
  type: 'object', additionalProperties: false, required: ['onlinePlayers', 'rooms', 'currentRoom', 'courses'],
  properties: {
    onlinePlayers: { type: 'integer', minimum: 0 },
    rooms: { type: 'array', items: roomSummarySchema },
    currentRoom: { anyOf: [{ type: 'null' }, {
      type: 'object', additionalProperties: false, required: Object.keys(roomDetailProperties), properties: roomDetailProperties,
    }] },
    courses: { type: 'array', items: courseSummarySchema },
  },
};
