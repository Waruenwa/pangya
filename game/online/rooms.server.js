import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createRoomStore, RoomError } from './roomStore.js';

export const GUEST_COOKIE = 'fairway_guest';
let store;

export function roomStore() {
  if (!store) {
    const path = resolve(/* turbopackIgnore: true */ process.env.FAIRWAY_ROOM_DB || '.fairway/rooms.sqlite');
    mkdirSync(dirname(path), { recursive: true });
    store = createRoomStore(path);
  }
  return store;
}

export function requireGuest(request) {
  const guest = roomStore().findGuest(request.cookies.get(GUEST_COOKIE)?.value);
  if (!guest) throw new RoomError(401, 'กรุณาเข้าสู่ระบบแบบ Guest');
  return guest;
}

export async function readRoomRequest(request) {
  if (request.headers.get('content-type')?.split(';', 1)[0] !== 'application/json') {
    throw new RoomError(415, 'คำขอต้องใช้ JSON');
  }
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new RoomError(400, 'คำขอไม่ถูกต้อง');
  }
  return body;
}

export function roomErrorResponse(error) {
  if (error instanceof RoomError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  console.error(error);
  return Response.json({ error: 'ระบบห้องขัดข้อง กรุณาลองอีกครั้ง' }, { status: 500 });
}
