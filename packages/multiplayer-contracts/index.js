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
