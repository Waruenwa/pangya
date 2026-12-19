import { randomBytes } from 'node:crypto';
import { Types } from 'mongoose';
import type { FastifyBaseLogger } from 'fastify';
import { ROOM_CAPACITIES, ROOM_HOLE_COUNTS, type CreateRoomRequest, type LobbyState, type RoomSummary } from '@fairway/multiplayer-contracts';
import type { GuestAuth, Identity } from '../auth/guest-auth.js';
import { isDuplicateKey } from '../auth/guest-auth.js';
import { ApiError } from '../../http/error-handler.js';
import { readPlayerInventory } from '../inventory/player-inventory.js';
import { courseCatalog, resolveHole } from './course-catalog.js';
import { checkRoomPassword, hashRoomPassword } from './room-password.js';

const activeStatuses = ['waiting', 'in_progress'] as const;
const activeRoom = { status: { $in: activeStatuses }, 'members.0': { $exists: true } };

export class Lobby {
  private readonly connected = new Map<string, Set<string>>();
  private readonly offlineSince = new Map<string, number>();
  private timer?: ReturnType<typeof setInterval>;
  private sweeping = false;
  private stopped = false;
  private notify: () => void = () => {};

  constructor(private readonly auth: GuestAuth, private readonly graceMs: number, private readonly log: FastifyBaseLogger) {}

  setNotifier(notify: () => void) { this.notify = notify; }
  changed() { this.notify(); }
  get onlinePlayers() { return this.connected.size; }
  private get rooms() { return this.auth.database.models.Room; }

  async requireEquipment(identity: Identity) {
    const inventory = await readPlayerInventory(this.auth, identity);
    if (!inventory.player.nickname || !inventory.player.onboardingComplete ||
        !inventory.equipped.characterId || !inventory.equipped.clubSetItemId || !inventory.equipped.clubSetId) {
      throw new ApiError(403, 'ONBOARDING_REQUIRED');
    }
  }

  subscribe(userId: string, socketId: string) {
    const sockets = this.connected.get(userId) ?? new Set<string>();
    const wasOffline = sockets.size === 0;
    sockets.add(socketId);
    this.connected.set(userId, sockets);
    this.offlineSince.delete(userId);
    if (wasOffline) this.changed();
  }

  disconnect(userId: string, socketId: string) {
    const sockets = this.connected.get(userId);
    if (!sockets?.delete(socketId) || sockets.size) return;
    this.connected.delete(userId);
    this.offlineSince.set(userId, Date.now());
    if (!this.stopped) this.changed();
  }

  start() {
    this.timer = setInterval(() => { void this.sweep(); }, Math.min(5000, this.graceMs));
    this.timer.unref();
  }

  stop() {
    this.stopped = true;
    clearInterval(this.timer);
  }

  private async sweep() {
    if (this.sweeping || this.stopped) return;
    this.sweeping = true;
    try {
      if (!await this.auth.database.ready()) return;
      const rooms = await this.rooms.find({ status: 'waiting', 'members.0': { $exists: true } }).select('members').lean();
      const members = new Set(rooms.flatMap(room => room.members.map(member => String(member.userId))));
      const now = Date.now();
      for (const userId of members) {
        if (this.connected.has(userId)) continue;
        const since = this.offlineSince.get(userId) ?? now;
        this.offlineSince.set(userId, since);
        if (now - since >= this.graceMs && !this.connected.has(userId)) {
          await this.leave(userId, () => !this.connected.has(userId));
          this.offlineSince.delete(userId);
        }
      }
      for (const userId of this.offlineSince.keys()) {
        if (!members.has(userId)) this.offlineSince.delete(userId);
      }
    } catch (error) {
      this.log.warn({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Lobby cleanup will retry');
    } finally { this.sweeping = false; }
  }

  private async current(userId: string) {
    return this.rooms.findOne({ status: { $in: activeStatuses }, 'members.userId': userId }).lean();
  }

  async state(identity: Identity): Promise<LobbyState> {
    await this.requireEquipment(identity);
    const rooms = await this.rooms.find(activeRoom).sort({ createdAt: 1, roomCode: 1 }).lean();
    const summarize = (room: typeof rooms[number]): RoomSummary => ({
      roomCode: room.roomCode, name: room.name ?? room.roomCode, mode: 'tournament',
      visibility: room.visibility === 'private' ? 'private' : 'public',
      status: room.status === 'in_progress' ? 'in_progress' : 'waiting',
      maxPlayers: room.maxPlayers, playerCount: room.members.length, holeCount: room.orderedHoles.length,
      durationSeconds: room.durationSeconds, revision: room.revision ?? 0,
    });
    const current = rooms.find(room => room.members.some(member => String(member.userId) === identity.player.id));
    let currentRoom: LobbyState['currentRoom'] = null;
    if (current) {
      const players = await this.auth.database.models.User.find({ _id: { $in: current.members.map(member => member.userId) } }).select('displayName').lean();
      const names = new Map(players.map(player => [String(player._id), player.displayName ?? 'Golfer']));
      currentRoom = { ...summarize(current), ownerId: String(current.ownerId), ownerName: names.get(String(current.ownerId)) ?? 'Golfer',
        orderedHoles: current.orderedHoles.map(hole => resolveHole(hole.holeId) ?? {
          courseId: hole.courseId, courseVersion: hole.courseVersion, physicsVersion: hole.physicsVersion,
          holeId: hole.holeId, name: hole.holeId, holeNumber: 0, par: 0,
        }),
        members: current.members.map(member => ({
          userId: String(member.userId), nickname: names.get(String(member.userId)) ?? 'Golfer',
          online: this.connected.has(String(member.userId)),
        })),
      };
    }
    return { onlinePlayers: this.onlinePlayers, rooms: rooms.map(summarize), currentRoom, courses: courseCatalog };
  }

  async create(identity: Identity, request: CreateRoomRequest) {
    await this.requireEquipment(identity);
    const userId = identity.player.id;
    if (await this.current(userId)) throw new ApiError(409, 'ALREADY_IN_ROOM');
    const name = request.name.trim();
    if (!name || [...name].length > 40 || /[\p{C}]/u.test(name) ||
        request.mode !== 'tournament' || !(ROOM_CAPACITIES as readonly number[]).includes(request.maxPlayers) ||
        !(ROOM_HOLE_COUNTS as readonly number[]).includes(request.holeIds.length) ||
        new Set(request.holeIds).size !== request.holeIds.length ||
        !Number.isInteger(request.durationMinutes) || request.durationMinutes < 5 || request.durationMinutes > 180) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Choose a valid room name, capacity, hole order and time.');
    }
    const orderedHoles = request.holeIds.map(id => {
      const hole = resolveHole(id);
      if (!hole) throw new ApiError(400, 'VALIDATION_ERROR', 'Choose holes from the course catalog.');
      return { courseId: hole.courseId, courseVersion: hole.courseVersion, holeId: hole.holeId, physicsVersion: hole.physicsVersion };
    });
    if (request.visibility !== 'public' && request.visibility !== 'private') throw new ApiError(400, 'VALIDATION_ERROR');
    let passwordHash: string | undefined;
    if (request.visibility === 'private') {
      if (!request.password || request.password.trim().length < 4 || request.password.length > 64) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Private rooms require a 4–64 character password.');
      }
      passwordHash = await hashRoomPassword(request.password);
    } else if (request.password) throw new ApiError(400, 'VALIDATION_ERROR', 'Public rooms do not have a password.');

    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const room = await this.rooms.create({
          roomCode: randomBytes(4).toString('hex').toUpperCase(), name, visibility: request.visibility, passwordHash,
          ownerId: userId, mode: 'tournament', status: 'waiting', maxPlayers: request.maxPlayers, orderedHoles,
          durationSeconds: request.durationMinutes * 60, members: [{ userId, ready: false, joinedAt: new Date() }], revision: 0,
        });
        this.changed();
        return room.roomCode;
      } catch (error) {
        if (!isDuplicateKey(error)) throw error;
        if (await this.current(userId)) throw new ApiError(409, 'ALREADY_IN_ROOM');
      }
    }
    throw new ApiError(409, 'ROOM_STATE_CHANGED');
  }

  async join(identity: Identity, roomCode: string, password = '') {
    await this.requireEquipment(identity);
    const userId = identity.player.id;
    const current = await this.current(userId);
    if (current?.roomCode === roomCode) return;
    if (current) throw new ApiError(409, 'ALREADY_IN_ROOM');
    const room = await this.rooms.findOne({ roomCode }).select('+passwordHash').lean();
    if (!room || room.status === 'closed') throw new ApiError(404, 'ROOM_NOT_FOUND');
    if (room.status !== 'waiting') throw new ApiError(409, 'ROOM_NOT_WAITING');
    if (room.visibility === 'private' && !await checkRoomPassword(password, room.passwordHash)) {
      throw new ApiError(403, 'ROOM_PASSWORD_INVALID');
    }
    try {
      // A single conditional document update makes the capacity check atomic.
      const result = await this.rooms.updateOne({
        _id: room._id, status: 'waiting', 'members.userId': { $ne: new Types.ObjectId(userId) },
        $expr: { $lt: [{ $size: '$members' }, '$maxPlayers'] },
      }, { $push: { members: { userId, ready: false, joinedAt: new Date() } }, $inc: { revision: 1 } }, { runValidators: true });
      if (result.modifiedCount === 1) { this.changed(); return; }
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
    }
    const membership = await this.current(userId);
    if (membership?.roomCode === roomCode) return;
    if (membership) throw new ApiError(409, 'ALREADY_IN_ROOM');
    const latest = await this.rooms.findById(room._id).lean();
    if (!latest || latest.status === 'closed') throw new ApiError(404, 'ROOM_NOT_FOUND');
    if (latest.status !== 'waiting') throw new ApiError(409, 'ROOM_NOT_WAITING');
    if (latest.members.length >= latest.maxPlayers) throw new ApiError(409, 'ROOM_FULL');
    throw new ApiError(409, 'ROOM_STATE_CHANGED');
  }

  async leave(userId: string, mayLeave = () => true) {
    // Revision protects owner transfer and membership from concurrent joins/leaves.
    let targetRoomId: string | undefined;
    for (let attempt = 0; attempt < 12; attempt++) {
      const room = await this.current(userId);
      if (!room || !mayLeave()) return;
      if (targetRoomId && String(room._id) !== targetRoomId) return;
      targetRoomId = String(room._id);
      if (room.status !== 'waiting') throw new ApiError(409, 'ROOM_NOT_WAITING');
      const remaining = room.members.filter(member => String(member.userId) !== userId);
      const ownerId = String(room.ownerId) === userId && remaining.length ? remaining[0].userId : room.ownerId;
      const result = await this.rooms.updateOne({ _id: room._id, status: 'waiting', revision: room.revision },
        { $set: { members: remaining, ownerId, status: remaining.length ? 'waiting' : 'closed' }, $inc: { revision: 1 } },
        { runValidators: true });
      if (result.modifiedCount === 1) { this.changed(); return; }
    }
    throw new ApiError(409, 'ROOM_STATE_CHANGED');
  }
}
