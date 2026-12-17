import { NextResponse } from 'next/server';
import { GUEST_MAX_AGE } from '@/game/online/roomStore';
import { GUEST_COOKIE, readRoomRequest, roomErrorResponse, roomStore } from '@/game/online/rooms.server';

export async function POST(request) {
  try {
    await readRoomRequest(request);
    const { guest, token } = roomStore().signIn(request.cookies.get(GUEST_COOKIE)?.value);
    const response = NextResponse.json({ guest });
    if (token) response.cookies.set(GUEST_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: request.nextUrl.protocol === 'https:',
      path: '/',
      maxAge: GUEST_MAX_AGE,
    });
    return response;
  } catch (error) {
    return roomErrorResponse(error);
  }
}
