export const API_VERSION: 'v1';
export const API_BASE_PATH: '/api/v1';
export const SOCKET_PATH: '/socket.io';
export const PROTOCOL_VERSION: 1;
export const SOCKET_EVENTS: Readonly<{ welcome: 'system:welcome'; ping: 'system:ping' }>;

export type ErrorCode = 'VALIDATION_ERROR' | 'NOT_FOUND' | 'ORIGIN_NOT_ALLOWED' |
  'DATABASE_UNAVAILABLE' | 'INTERNAL_ERROR';
export interface ApiErrorEnvelope {
  error: { code: ErrorCode; message: string; requestId: string };
}
export interface HealthResponse { status: 'ok'; service: 'multiplayer'; apiVersion: typeof API_VERSION }
export interface ReadinessResponse { status: 'ready'; database: 'connected' }
export interface WelcomeEvent { protocolVersion: typeof PROTOCOL_VERSION; serverTime: string }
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
