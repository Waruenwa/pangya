import { RoomError } from '@/game/online/roomStore';
import { readRoomRequest, requireGuest, roomErrorResponse, roomStore } from '@/game/online/rooms.server';

export function GET(request) {
  try {
    const guest = requireGuest(request);
    const store = roomStore();
    const code = request.nextUrl.searchParams.get('code');
    const data = code === null ? store.lobby(guest) : { guest, room: store.room(guest, code) };
    return Response.json(data, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return roomErrorResponse(error);
  }
}

export async function POST(request) {
  try {
    const { action, code: rawCode, hole, strokes } = await readRoomRequest(request);
    const guest = requireGuest(request);
    const store = roomStore();
    const code = typeof rawCode === 'string' ? rawCode.trim().toUpperCase() : '';
    switch (action) {
      case 'create': return Response.json({ code: store.create(guest, hole) });
      case 'join': return Response.json({ code: store.join(guest, code) });
      case 'start': store.start(guest, code); break;
      case 'leave': store.leave(guest, code); break;
      case 'finish': store.finish(guest, code, strokes); break;
      default: throw new RoomError(400, 'ไม่รู้จักคำสั่งนี้');
    }
    return Response.json({ code });
  } catch (error) {
    return roomErrorResponse(error);
  }
}
