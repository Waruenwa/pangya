export const API_VERSION: 'v1';
export const API_BASE_PATH: '/api/v1';
export const SOCKET_PATH: '/socket.io';
export const PROTOCOL_VERSION: 1;
export const AUTH_PATHS: Readonly<{ session: '/api/v1/auth/session'; guest: '/api/v1/auth/guest'; logout: '/api/v1/auth/logout'; profile: '/api/v1/players/me'; nickname: '/api/v1/players/me/nickname' }>;
export const TRAINING_CHAPTERS: readonly (readonly string[])[];
export const TUTORIAL_STEPS: readonly string[];
export const INVENTORY_PATHS: Readonly<{ tutorial: '/api/v1/players/me/tutorial/course'; playerInventory: '/api/v1/players/me/inventory'; starterPack: '/api/v1/players/me/starter-pack' }>;
export const STARTER_PACK: Readonly<{
  catalogVersion: 1;
  character: Readonly<{ characterKey: 'roi'; itemKey: 'character-roi'; name: 'ROI'; assetKey: '/assets/characters/roi_golf.glb' }>;
  clubSet: Readonly<{ itemKey: 'club-set-lagoon'; clubSetId: 'full-size-flight-v1'; name: 'Lagoon' }>;
}>;
export const LOBBY_PATHS: Readonly<{ state: '/api/v1/lobby'; create: '/api/v1/rooms'; join: '/api/v1/rooms/:roomCode/join'; leave: '/api/v1/rooms/leave'; ready: '/api/v1/rooms/:roomCode/ready'; settings: '/api/v1/rooms/:roomCode/settings'; start: '/api/v1/rooms/:roomCode/start' }>;
export const MATCH_PATHS: Readonly<{ state: '/api/v1/matches/:matchId'; loaded: '/api/v1/matches/:matchId/loaded'; game: '/api/v1/matches/:matchId/game'; action: '/api/v1/matches/:matchId/action' }>;
export const ROOM_CAPACITIES: readonly [2, 4, 10, 20, 30];
export const ROOM_HOLE_COUNTS: readonly [3, 6, 9, 12];
export const SOCKET_EVENTS: Readonly<{ welcome: 'system:welcome'; ping: 'system:ping'; lobbySubscribe: 'lobby:subscribe'; lobbyChanged: 'lobby:changed'; matchStarted: 'match:started' }>;

export type ErrorCode = 'VALIDATION_ERROR' | 'NOT_FOUND' | 'ORIGIN_NOT_ALLOWED' |
  'DATABASE_UNAVAILABLE' | 'INTERNAL_ERROR' | 'UNAUTHENTICATED' |
  'GUEST_BOOTSTRAP_REQUIRED' | 'NICKNAME_INVALID' | 'NICKNAME_TAKEN' | 'RATE_LIMITED' | 'NICKNAME_REQUIRED' | 'INVENTORY_INCONSISTENT' | 'ONBOARDING_REQUIRED' | 'ROOM_NOT_FOUND' | 'ROOM_FULL' | 'ROOM_NOT_WAITING' | 'ROOM_PASSWORD_INVALID' | 'ALREADY_IN_ROOM' | 'ROOM_STATE_CHANGED' | 'HOST_REQUIRED' | 'NOT_ROOM_MEMBER' | 'PLAYERS_NOT_READY' | 'MATCH_NOT_FOUND' | 'MATCH_NOT_LOADING' | 'MATCH_NOT_PLAYING' | 'SHOT_REJECTED' | 'STALE_ACTION';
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
  'lobby:subscribe': (acknowledge: (response: Ack<{ onlinePlayers: number }>) => void) => void;
}
export interface ServerToClientEvents {
  'system:welcome': (welcome: WelcomeEvent) => void;
  'lobby:changed': () => void;
  'match:started': (event: { matchId: string }) => void;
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

export interface PlayerProfile { id: string; kind: 'guest' | 'registered'; nickname: string | null; createdAt: string; onboardingComplete: boolean; tutorialStep: number }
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

export interface CourseSummary extends HoleReference { holeNumber: number; name: string; par: number }
export interface CreateRoomRequest {
  name: string; mode: 'tournament'; maxPlayers: number; holeIds: string[];
  durationMinutes: number; visibility: 'public' | 'private'; password?: string;
}
export interface RoomSummary {
  roomCode: string; name: string; mode: 'tournament'; visibility: 'public' | 'private';
  status: 'waiting' | 'in_progress'; maxPlayers: number; playerCount: number; holeCount: number;
  durationSeconds: number; revision: number;
}
export interface RoomMember { userId: string; nickname: string; online: boolean; ready: boolean; characterKey: string | null; clubSetId: string | null }
export interface RoomDetail extends RoomSummary { ownerId: string; ownerName: string; matchId: string | null; canStart: boolean; orderedHoles: CourseSummary[]; members: RoomMember[] }
export interface LobbyState { onlinePlayers: number; rooms: RoomSummary[]; currentRoom: RoomDetail | null; courses: CourseSummary[] }
export const createRoomRequestSchema: Record<string, unknown>;
export const joinRoomRequestSchema: Record<string, unknown>;
export const lobbyResponseSchema: Record<string, unknown>;

export interface MatchWind {
  holeId: string; enabled: boolean; speed: number; direction: number; coefficient: number; seeded: false; seed: number; maxSpeed: number;
}
export interface MatchParticipant {
  userId: string; nickname: string; characterId: string; characterKey: string; clubSetItemId: string; clubSetId: string;
  loaded: boolean; online: boolean;
}
export interface MatchState {
  matchId: string; roomCode: string; roomName: string; mode: 'tournament'; status: 'loading' | 'ready' | 'in_progress' | 'completed' | 'cancelled';
  roundNo: number; seed: number; durationSeconds: number; orderedHoles: CourseSummary[]; winds: MatchWind[];
  participants: MatchParticipant[]; loadingDeadlineAt: string; scheduledStartAt: string; deadlineAt: string; cancelReason: string | null;
}
export const readyRequestSchema: Record<string, unknown>;
export const matchResponseSchema: Record<string, unknown>;

export interface ShotIntent {
  version: 2; clubSetId: string; clubId: string; power: number; accuracy: number; aimAngle: number;
  spin: { vertical: number; horizontal: number }; shotType?: string; puttRange?: number; chipRange?: number;
}
export type TournamentAction = { requestId: string; revision: number } & (
  { type: 'shot'; command: ShotIntent } | { type: 'next' | 'relief' }
);
export interface TournamentCheckpoint {
  schemaVersion: number; physicsVersion: number; courseId: string; courseVersion: number; holeId: string;
  ball: { position: {x:number;y:number;z:number}; moving:boolean; holed:boolean; [key:string]:unknown };
  shot: { strokes:number; [key:string]:unknown }; hazard: { shotId:number; [key:string]:unknown };
  [key:string]:unknown;
}
export interface TournamentHoleResult { holeIndex: number; holeId: string; strokes: number; penalties: number; completed?: boolean }
export interface TournamentPlayer {
  userId: string; nickname: string; characterKey: string; status: 'playing' | 'completed' | 'timed_out' | 'disconnected';
  online: boolean; currentHoleIndex: number; holesCompleted: number; totalScore: number; strokes: number; rank: number;
  holes: TournamentHoleResult[];
}
export interface TournamentState {
  match: MatchState; serverTime: string;
  self: { userId: string; status: TournamentPlayer['status']; revision: number; currentHoleIndex: number; checkpoint: TournamentCheckpoint; holes: TournamentHoleResult[]; totalScore: number };
  leaderboard: TournamentPlayer[];
}
export const tournamentActionSchema: Record<string, unknown>;
