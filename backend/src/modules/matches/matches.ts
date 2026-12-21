import { randomBytes } from 'node:crypto';
import { Types, type InferSchemaType } from 'mongoose';
import { TUTORIAL_STEPS, type MatchState, type MatchWind, type TournamentAction } from '@fairway/multiplayer-contracts';
import { ApiError } from '../../http/error-handler.js';
import type { GuestAuth, Identity } from '../auth/guest-auth.js';
import { isDuplicateKey } from '../auth/guest-auth.js';
import { readPlayerInventoryForUser } from '../inventory/player-inventory.js';
import { describeHole, matchWind, resolveHole } from '../rooms/course-catalog.js';
import { Tournament } from './tournament.js';
import type { roomSchema } from '../../infrastructure/db/models/room.js';

type RoomRecord = InferSchemaType<typeof roomSchema> & { _id: Types.ObjectId };

export class Matches {
  private started: (userIds: string[], matchId: string) => void = () => {};
  readonly tournament: Tournament;

  constructor(private readonly auth: GuestAuth, private readonly loadingTimeoutMs: number,
    private readonly online: (userId: string) => boolean, private readonly changed: () => void) {
    this.tournament = new Tournament(auth, changed, online);
  }

  setStartNotifier(notify: (userIds: string[], matchId: string) => void) { this.started = notify; }

  private get models() { return this.auth.database.models; }

  async start(identity: Identity, code: string): Promise<MatchState> {
    const userId = identity.player.id;
    const room = await this.models.Room.findOne({ roomCode: code }).lean();
    if (!room || !room.members.some(member => String(member.userId) === userId)) throw new ApiError(403, 'NOT_ROOM_MEMBER');
    if (String(room.ownerId) !== userId) throw new ApiError(403, 'HOST_REQUIRED');
    if (room.status === 'in_progress' && room.activeMatchId && room.matchDraft) {
      await this.ensureMatch(room);
      return this.state(identity, String(room.activeMatchId));
    }
    if (room.status !== 'waiting') throw new ApiError(409, 'ROOM_NOT_WAITING');
    if (room.members.length < 2 || !room.members.every(member => this.online(String(member.userId)) &&
        (String(member.userId) === userId || member.ready))) throw new ApiError(409, 'PLAYERS_NOT_READY');

    // Check the actual equipped/owned catalog records for every member before locking the room.
    const participants = await Promise.all(room.members.map(async member => {
      const inventory = await readPlayerInventoryForUser(this.auth, String(member.userId));
      const { player, equipped } = inventory;
      if (!player.nickname || !player.onboardingComplete || player.tutorialStep < TUTORIAL_STEPS.length || !equipped.characterId || !equipped.characterKey ||
          !equipped.clubSetItemId || !equipped.clubSetId) throw new ApiError(403, 'ONBOARDING_REQUIRED');
      return { userId: member.userId, nickname: player.nickname, characterId: new Types.ObjectId(equipped.characterId),
        characterKey: equipped.characterKey, equipmentRef: new Types.ObjectId(equipped.clubSetItemId), clubSetId: equipped.clubSetId };
    }));

    if (!room.members.every(member => this.online(String(member.userId)))) throw new ApiError(409, 'PLAYERS_NOT_READY');
    const holes = room.orderedHoles.map(hole => {
      const known = resolveHole(hole.holeId);
      if (!known || known.courseId !== hole.courseId || known.courseVersion !== hole.courseVersion ||
          known.physicsVersion !== hole.physicsVersion) throw new ApiError(409, 'ROOM_STATE_CHANGED', 'The course configuration changed. Update room settings.');
      return { courseId: hole.courseId, courseVersion: hole.courseVersion, holeId: hole.holeId, physicsVersion: hole.physicsVersion };
    });
    const seed = randomBytes(4).readUInt32LE();
    const matchId = new Types.ObjectId();
    const roundNo = (room.roundNo ?? 0) + 1;
    const loadingDeadlineAt = new Date(Date.now() + this.loadingTimeoutMs);
    const scheduledStartAt = new Date(loadingDeadlineAt.getTime() + 5000);
    const deadlineAt = new Date(scheduledStartAt.getTime() + room.durationSeconds * 1000);
    const draft = { matchId, roundNo, seed, participants, roomCode: room.roomCode, roomName: room.name ?? room.roomCode,
      orderedHoles: holes, durationSeconds: room.durationSeconds, winds: holes.map((hole, index) => matchWind(hole.holeId, seed, index)),
      loadingDeadlineAt, scheduledStartAt, deadlineAt };

    // The conditional room write is the reservation/commit point. It excludes
    // Join, Ready, Leave and settings races and fixes one durable match ID.
    const locked = await this.models.Room.findOneAndUpdate({
      _id: room._id, revision: room.revision, status: 'waiting', ownerId: room.ownerId,
    }, { $set: { status: 'in_progress', activeMatchId: matchId, roundNo, matchDraft: draft }, $inc: { revision: 1 } },
      { returnDocument: 'after', runValidators: true }).lean();

    if (!locked) {
      const latest = await this.models.Room.findById(room._id).lean();
      if (latest?.status === 'in_progress' && latest.activeMatchId && latest.matchDraft && String(latest.ownerId) === userId) {
        await this.ensureMatch(latest);
        return this.state(identity, String(latest.activeMatchId));
      }
      throw new ApiError(409, 'ROOM_STATE_CHANGED');
    }
    await this.ensureMatch(locked);
    this.changed();
    return this.state(identity, String(matchId));
  }

  // Repair a crash between the single-document room reservation and the match insert.
  // Repeated calls use the exact same ObjectId and immutable configuration.
  async ensureMatch(room: RoomRecord) {
    const draft = room.matchDraft;
    if (!draft || !room.activeMatchId) throw new ApiError(409, 'ROOM_STATE_CHANGED');
    const id = room.activeMatchId;
    const existing = await this.models.Match.findById(id).lean();
    if (existing) return existing;
    try {
      await this.models.Match.updateOne({ _id: id }, { $setOnInsert: {
        _id: id, roomId: room._id, roundNo: draft.roundNo, status: 'loading', orderedHoles: draft.orderedHoles,
        participants: draft.participants, seed: draft.seed, winds: draft.winds, durationSeconds: draft.durationSeconds,
        roomCode: draft.roomCode, roomName: draft.roomName, loadingDeadlineAt: draft.loadingDeadlineAt,
        scheduledStartAt: draft.scheduledStartAt, deadlineAt: draft.deadlineAt,
      } }, { upsert: true, runValidators: true });
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
    }
    const match = await this.models.Match.findById(id).lean();
    if (!match) throw new ApiError(503, 'DATABASE_UNAVAILABLE');
    this.started(match.participants.map(member => String(member.userId)), String(id));
    this.changed();
    return match;
  }

  async state(identity: Identity, matchId: string): Promise<MatchState> {
    const original = await this.models.Match.findOne({ _id: matchId, 'participants.userId': identity.player.id }).lean();
    if (!original || !original.roomCode || !original.roomName || !original.winds || !original.loadingDeadlineAt ||
        !original.scheduledStartAt || !original.deadlineAt || !original.durationSeconds) throw new ApiError(404, 'MATCH_NOT_FOUND');
    if (!['loading', 'ready', 'in_progress', 'completed', 'cancelled'].includes(original.status)) throw new ApiError(409, 'MATCH_NOT_LOADING');
    const match = await this.tournament.advance(original);
    return {
      matchId: String(match._id), roomCode: match.roomCode!, roomName: match.roomName!, mode: 'tournament',
      status: match.status as MatchState['status'], roundNo: match.roundNo, seed: match.seed,
      durationSeconds: match.durationSeconds!, orderedHoles: match.orderedHoles.map(describeHole),
      winds: match.winds!.map(wind => ({ holeId: wind.holeId, enabled: wind.enabled, speed: wind.speed,
        direction: wind.direction, coefficient: wind.coefficient, seeded: false, seed: wind.seed, maxSpeed: wind.maxSpeed } satisfies MatchWind)),
      participants: match.participants.map(member => ({
        userId: String(member.userId), nickname: member.nickname ?? 'Golfer', characterId: String(member.characterId),
        characterKey: member.characterKey ?? '', clubSetItemId: String(member.equipmentRef), clubSetId: member.clubSetId ?? '',
        loaded: Boolean(member.loadedAt), online: this.online(String(member.userId)),
      })),
      loadingDeadlineAt: match.loadingDeadlineAt!.toISOString(), scheduledStartAt: match.scheduledStartAt!.toISOString(),
      deadlineAt: match.deadlineAt!.toISOString(), cancelReason: match.cancelReason ?? null,
    };
  }

  async loaded(identity: Identity, matchId: string): Promise<MatchState> {
    const current = await this.state(identity, matchId);
    if (current.status !== 'loading') return current;
    const now = new Date();
    if (current.status === 'loading' && Date.parse(current.loadingDeadlineAt) <= now.getTime()) {
      const room = await this.models.Room.findOne({ activeMatchId: matchId }).lean();
      if (room) await this.cancel(room, 'loading_timeout');
      return this.state(identity, matchId);
    }
    const updated = await this.models.Match.updateOne({
      _id: matchId, status: 'loading', loadingDeadlineAt: { $gt: now },
      participants: { $elemMatch: { userId: new Types.ObjectId(identity.player.id), loadedAt: null } },
    }, { $set: { 'participants.$.loadedAt': now } }, { runValidators: true });
    const scheduledStartAt = new Date(Date.now() + 5000);
    const deadlineAt = new Date(scheduledStartAt.getTime() + current.durationSeconds * 1000);
    const complete = await this.models.Match.updateOne({
      _id: matchId, status: 'loading', participants: { $not: { $elemMatch: { loadedAt: null } } },
    }, { $set: { status: 'ready', scheduledStartAt, deadlineAt } });
    if (updated.modifiedCount || complete.modifiedCount) this.changed();
    return this.state(identity, matchId);
  }

  async gameState(identity: Identity, id: string) {
    return this.tournament.state(identity, await this.state(identity, id));
  }

  async gameAction(identity: Identity, id: string, action: TournamentAction) {
    await this.tournament.action(identity, id, action);
    return this.gameState(identity, id);
  }

  async cancel(room: RoomRecord, reason: string) {
    if (!room.activeMatchId || !room.matchDraft) throw new ApiError(409, 'ROOM_NOT_WAITING');
    const match = await this.ensureMatch(room);
    if (!['loading', 'ready', 'cancelled'].includes(match.status)) throw new ApiError(409, 'ROOM_NOT_WAITING');
    await this.models.Match.updateOne({ _id: match._id, status: { $in: reason === 'loading_timeout' ? ['loading'] : ['loading', 'ready'] } },
      { $set: { status: 'cancelled', cancelReason: reason } });
    const latest = await this.models.Match.findById(match._id).lean();
    if (reason === 'loading_timeout' && latest?.status === 'ready') return;
    if (latest?.status !== 'cancelled') throw new ApiError(409, 'ROOM_STATE_CHANGED');
    await this.models.Room.updateOne({ _id: room._id, status: 'in_progress', activeMatchId: match._id },
      { $set: { status: 'waiting', 'members.$[].ready': false }, $unset: { activeMatchId: '', matchDraft: '' }, $inc: { revision: 1 } });
    this.changed();
  }

  async reconcile(room: RoomRecord) {
    if (!room.activeMatchId || !room.matchDraft) return;
    const match = await this.ensureMatch(room);
    if (['ready','in_progress','completed'].includes(match.status)) await this.tournament.advance(match);
    else if (match.status === 'cancelled') await this.cancel(room, match.cancelReason ?? 'cancelled');
    else if (match.status === 'loading' && match.loadingDeadlineAt && match.loadingDeadlineAt <= new Date()) {
      await this.cancel(room, 'loading_timeout');
    }
  }
}
