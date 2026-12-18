export const API_VERSION: 'v1';
export const API_BASE_PATH: '/api/v1';
export const SOCKET_PATH: '/socket.io';
export const PROTOCOL_VERSION: 1;
export const AUTH_PATHS: Readonly<{ session: '/api/v1/auth/session'; guest: '/api/v1/auth/guest'; logout: '/api/v1/auth/logout'; profile: '/api/v1/players/me'; nickname: '/api/v1/players/me/nickname' }>;
export const INVENTORY_PATHS: Readonly<{ playerInventory: '/api/v1/players/me/inventory'; starterPack: '/api/v1/players/me/starter-pack' }>;
export const STARTER_PACK: Readonly<{
  catalogVersion: 1;
  character: Readonly<{ characterKey: 'roi'; itemKey: 'character-roi'; name: 'ROI'; assetKey: '/assets/characters/roi_golf.glb' }>;
  clubSet: Readonly<{ itemKey: 'club-set-lagoon'; clubSetId: 'full-size-flight-v1'; name: 'Lagoon' }>;
}>;
export const SOCKET_EVENTS: Readonly<{ welcome: 'system:welcome'; ping: 'system:ping' }>;

export type ErrorCode = 'VALIDATION_ERROR' | 'NOT_FOUND' | 'ORIGIN_NOT_ALLOWED' |
  'DATABASE_UNAVAILABLE' | 'INTERNAL_ERROR' | 'UNAUTHENTICATED' |
  'GUEST_BOOTSTRAP_REQUIRED' | 'NICKNAME_INVALID' | 'NICKNAME_TAKEN' | 'RATE_LIMITED' | 'NICKNAME_REQUIRED' | 'INVENTORY_INCONSISTENT';
export interface ApiErrorEnvelope {
  error: { code: ErrorCode; message: string; requestId: string };
}
export interface HealthResponse { status: 'ok'; service: 'multiplayer'; apiVersion: typeof API_VERSION }
export interface ReadinessResponse { status: 'ready'; database: 'connected' }
export interface WelcomeEvent { protocolVersion: typeof PROTOCOL_VERSION; serverTime: string; userId: string }
export interface PingRequest { requestId: string }
export interface PingResponse { requestId: string; serverTime: string }
export type Ack<T> = { ok: true; data: T } | ({ ok: false } & ApiErrorEnvelope);
export interface ClientToServerEvents {
  'system:ping': (request: PingRequest, acknowledge: (response: Ack<PingResponse>) => void) => void;
}
export interface ServerToClientEvents {
  'system:welcome': (welcome: WelcomeEvent) => void;
}
export interface HoleReference {
  courseId: string;
  courseVersion: number;
  holeId: string;
  physicsVersion: number;
}
export const errorEnvelopeSchema: Record<string, unknown>;
export const healthResponseSchema: Record<string, unknown>;
export const readinessResponseSchema: Record<string, unknown>;
export function isPingRequest(value: unknown): value is PingRequest;

export interface PlayerProfile { id: string; kind: 'guest' | 'registered'; nickname: string | null; createdAt: string; onboardingComplete: boolean }
export interface SessionResponse { player: PlayerProfile | null }
export interface PlayerResponse { player: PlayerProfile }
export interface NicknameRequest { nickname: string }
export function validateNickname(input: unknown): { ok: true; nickname: string } | { ok: false; message: string };
export const playerProfileSchema: Record<string, unknown>;
export const sessionResponseSchema: Record<string, unknown>;
export const playerResponseSchema: Record<string, unknown>;
export const nicknameRequestSchema: Record<string, unknown>;

export interface InventoryItem {
  itemId: string; itemKey: string; kind: 'character_unlock' | 'club_set' | 'equipment' | 'consumable';
  displayName: string; quantity: number;
  characterId: string | null; characterKey: string | null; clubSetId: string | null;
}
export interface InventoryResponse {
  player: PlayerProfile;
  items: InventoryItem[];
  equipped: { characterId: string | null; characterKey: string | null; clubSetItemId: string | null; clubSetId: string | null };
}
export const inventoryResponseSchema: Record<string, unknown>;
