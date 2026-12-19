import { Types, type InferSchemaType } from 'mongoose';
import type {
  MatchState, MatchWind, HoleReference, TournamentAction, TournamentCheckpoint, TournamentState, TournamentPlayer, TournamentHoleResult,
} from '@fairway/multiplayer-contracts';
import type { matchSchema } from '../../infrastructure/db/models/match.js';
import type { GuestAuth, Identity } from '../auth/guest-auth.js';
import { isDuplicateKey } from '../auth/guest-auth.js';
import { ApiError } from '../../http/error-handler.js';
import { describeHole } from '../rooms/course-catalog.js';

type MatchRecord = InferSchemaType<typeof matchSchema> & { _id: Types.ObjectId };
const simulation = await import(new URL('../../../../game/core/TournamentSimulation.js', import.meta.url).href) as {
  initialCheckpoint(reference: HoleReference, wind: MatchWind): TournamentCheckpoint;
  simulateTournamentAction(reference: HoleReference, wind: MatchWind, checkpoint: TournamentCheckpoint,
    type: 'shot' | 'relief', command?: unknown): TournamentCheckpoint;
};

function holeWind(match: MatchRecord, index: number): MatchWind {
  const wind = match.winds?.[index];
  if (!wind) throw new ApiError(409, 'ROOM_STATE_CHANGED');
  return { holeId: wind.holeId, enabled: wind.enabled, speed: wind.speed, direction: wind.direction,
    coefficient: wind.coefficient, seeded: false, seed: wind.seed, maxSpeed: wind.maxSpeed };
}
function score(match: MatchRecord, holes: TournamentHoleResult[]) {
  return holes.reduce((sum, row) => sum + row.strokes - describeHole(match.orderedHoles[row.holeIndex]).par, 0);
}

export class Tournament {
  constructor(private readonly auth: GuestAuth, private readonly changed: () => void, private readonly online: (id: string) => boolean) {}
  private get models() { return this.auth.database.models; }

  async advance(match: MatchRecord): Promise<MatchRecord> {
    if (match.status === 'ready' && match.scheduledStartAt && match.scheduledStartAt <= new Date()) {
      const updated = await this.models.Match.findOneAndUpdate({ _id: match._id, status: 'ready' },
        { $set: { status: 'in_progress', startedAt: match.scheduledStartAt } }, { returnDocument: 'after' }).lean();
      match = updated ?? await this.models.Match.findById(match._id).lean() ?? match;
      if (updated) this.changed();
    }
    if (match.status === 'in_progress') {
      await this.ensurePlayers(match);
      if (match.deadlineAt && match.deadlineAt <= new Date()) {
        const remaining = await this.models.MatchResult.find({ matchId: match._id, status: 'playing' }).lean();
        await Promise.all(remaining.map(result => this.finishIncomplete(match, String(result.userId), 'timed_out')));
      }
      await this.finalize(match);
      return await this.models.Match.findById(match._id).lean() ?? match;
    }
    if (match.status === 'completed') await this.releaseRoom(match);
    return match;
  }

  private async ensurePlayers(match: MatchRecord) {
    const existing = await this.models.MatchResult.find({ matchId: match._id }).select('userId').lean();
    const have = new Set(existing.map(row => String(row.userId)));
    const missing = match.participants.filter(player => !have.has(String(player.userId)));
    if (!missing.length) return;
    const checkpoint = simulation.initialCheckpoint(match.orderedHoles[0], holeWind(match, 0));
    for (const player of missing) {
      try {
        await this.models.MatchResult.updateOne({ matchId: match._id, userId: player.userId }, { $setOnInsert: {
          matchId: match._id, userId: player.userId, status: 'playing', currentHoleIndex: 0,
          holes: [], totalScore: 0, checkpoint, revision: 0,
        } }, { upsert: true, runValidators: true });
      } catch (error) { if (!isDuplicateKey(error)) throw error; }
    }
  }

  async state(identity: Identity, match: MatchState): Promise<TournamentState> {
    if (!['in_progress', 'completed'].includes(match.status)) throw new ApiError(409, 'MATCH_NOT_PLAYING');
    const records = await this.models.MatchResult.find({ matchId: match.matchId }).lean();
    const rows = new Map(records.map(record => [String(record.userId), record]));
    const self = rows.get(identity.player.id);
    if (!self?.checkpoint) throw new ApiError(409, 'MATCH_NOT_PLAYING');
    const leaderboard = match.participants.map(participant => {
      const record = rows.get(participant.userId);
      const checkpoint = record?.checkpoint as TournamentCheckpoint | undefined;
      return { userId: participant.userId, nickname: participant.nickname, characterKey: participant.characterKey,
        status: record?.status ?? 'playing', online: this.online(participant.userId), currentHoleIndex: record?.currentHoleIndex ?? 0,
        holesCompleted: record?.holes.filter(hole => hole.completed !== false).length ?? 0, totalScore: record?.totalScore ?? 0, strokes: checkpoint?.shot.strokes ?? 0,
        rank: record?.rank ?? 0, holes: record?.holes ?? [] };
    }).sort((a, b) => a.totalScore - b.totalScore || b.holesCompleted - a.holesCompleted || a.userId.localeCompare(b.userId));
    for (const [index, player] of leaderboard.entries()) if (!player.rank) player.rank = index + 1;
    return { match, serverTime: new Date().toISOString(), leaderboard: leaderboard as TournamentPlayer[],
      self: { userId: identity.player.id, status: self.status, revision: self.revision, currentHoleIndex: self.currentHoleIndex,
        checkpoint: self.checkpoint as TournamentCheckpoint, holes: self.holes, totalScore: self.totalScore } };
  }

  async action(identity: Identity, matchId: string, action: TournamentAction) {
    const raw = await this.models.Match.findOne({ _id: matchId, 'participants.userId': identity.player.id }).lean();
    if (!raw) throw new ApiError(404, 'MATCH_NOT_FOUND');
    const match = await this.advance(raw);
    const row = await this.models.MatchResult.findOne({ matchId, userId: identity.player.id }).lean();
    if (row?.lastRequestId === action.requestId) return;
    if (!row || match.status !== 'in_progress' || row.status !== 'playing') throw new ApiError(409, 'MATCH_NOT_PLAYING');
    if (row.revision !== action.revision) throw new ApiError(409, 'STALE_ACTION');
    const before = row.checkpoint as TournamentCheckpoint;
    let checkpoint: TournamentCheckpoint, index = row.currentHoleIndex, holes = [...row.holes] as TournamentHoleResult[], finished = false;
    try {
      if (action.type === 'next') {
        if (!before.ball.holed || index + 1 >= match.orderedHoles.length) throw new Error('Next hole unavailable');
        index++;
        checkpoint = simulation.initialCheckpoint(match.orderedHoles[index], holeWind(match, index));
      } else {
        checkpoint = simulation.simulateTournamentAction(match.orderedHoles[index], holeWind(match, index), before, action.type,
          action.type === 'shot' ? action.command : undefined);
        if (checkpoint.ball.holed) {
          holes.push({ holeIndex: index, holeId: match.orderedHoles[index].holeId, strokes: checkpoint.shot.strokes,
            penalties: Math.max(0, checkpoint.shot.strokes - checkpoint.hazard.shotId), completed: true });
          finished = index + 1 === match.orderedHoles.length;
        }
      }
    } catch { throw new ApiError(400, 'SHOT_REJECTED'); }
    if (match.deadlineAt && match.deadlineAt <= new Date()) {
      await this.advance(match);
      throw new ApiError(409, 'MATCH_NOT_PLAYING');
    }
    const result = await this.models.MatchResult.updateOne({ _id: row._id, revision: row.revision, status: 'playing' }, {
      $set: { checkpoint, currentHoleIndex: index, holes, totalScore: score(match, holes), lastRequestId: action.requestId,
        ...(finished ? { status: 'completed', completedAt: new Date() } : {}) }, $inc: { revision: 1 },
    }, { runValidators: true });
    if (!result.modifiedCount) {
      const latest = await this.models.MatchResult.findById(row._id).lean();
      if (latest?.lastRequestId === action.requestId) return;
      throw new ApiError(409, 'STALE_ACTION');
    }
    await this.finalize(match);
    this.changed();
  }

  async forfeit(match: MatchRecord, userId: string) {
    await this.ensurePlayers(match);
    await this.finishIncomplete(match, userId, 'disconnected');
    await this.finalize(match);
    this.changed();
  }

  private async finishIncomplete(match: MatchRecord, userId: string, status: 'timed_out' | 'disconnected') {
    // A CAS conflicts safely with any shot completing at the same instant.
    for (;;) {
      const row = await this.models.MatchResult.findOne({ matchId: match._id, userId, status: 'playing' }).lean();
      if (!row) return;
      const holes = [...row.holes] as TournamentHoleResult[];
      const checkpoint = row.checkpoint as TournamentCheckpoint;
      for (let index = 0; index < match.orderedHoles.length; index++) {
        if (holes.some(hole => hole.holeIndex === index)) continue;
        const par = describeHole(match.orderedHoles[index]).par;
        const played = index === row.currentHoleIndex ? checkpoint.shot.strokes : 0;
        const strokes = Math.max(par + 5, played);
        holes.push({ holeIndex: index, holeId: match.orderedHoles[index].holeId, strokes, penalties: Math.max(0, strokes - played), completed: false });
      }
      holes.sort((a, b) => a.holeIndex - b.holeIndex);
      const updated = await this.models.MatchResult.updateOne({ _id: row._id, revision: row.revision, status: 'playing' }, {
        $set: { holes, status, totalScore: score(match, holes), completedAt: new Date() }, $inc: { revision: 1 },
      }, { runValidators: true });
      if (updated.modifiedCount) { this.changed(); return; }
    }
  }

  private async finalize(match: MatchRecord) {
    const rows = await this.models.MatchResult.find({ matchId: match._id }).sort({ totalScore: 1, userId: 1 }).lean();
    if (rows.length !== match.participants.length || rows.some(row => row.status === 'playing')) return;
    let rank = 1;
    for (const [index, row] of rows.entries()) {
      if (index && row.totalScore !== rows[index - 1].totalScore) rank = index + 1;
      await this.models.MatchResult.updateOne({ _id: row._id }, { $set: { rank } });
    }
    const done = await this.models.Match.updateOne({ _id: match._id, status: 'in_progress' },
      { $set: { status: 'completed', completedAt: new Date() } });
    await this.releaseRoom(match);
    if (done.modifiedCount) this.changed();
  }

  private async releaseRoom(match: MatchRecord) {
    const closed = await this.models.Room.updateOne({ _id: match.roomId, activeMatchId: match._id, status: 'in_progress' },
      { $set: { status: 'closed', members: [] }, $unset: { activeMatchId: '', matchDraft: '' }, $inc: { revision: 1 } });
    if (closed.modifiedCount) this.changed();
  }
}
