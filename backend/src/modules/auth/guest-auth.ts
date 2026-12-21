import { TUTORIAL_STEPS, type PlayerProfile } from '@fairway/multiplayer-contracts';
import type { BackendConfig } from '../../config/env.js';
import { ApiError } from '../../http/error-handler.js';
import type { Database } from '../../infrastructure/db/connection.js';
import { hashToken, isSessionToken, readBootstrap } from './tokens.js';

interface UserProfileRecord {
  _id: { toString(): string };
  kind: string;
  displayName?: string | null;
  createdAt: Date;
  tutorialStep?: number;
  basicsStep?: number;
  courseStep?: number;
  onboardingCompletedAt?: Date | null;
}

// Completed legacy milestones: aim, club, drive, putt and graduation.
// A previous checkpoint is read lazily, without modifying existing users.
export function basicsProgress(user: Pick<UserProfileRecord, 'tutorialStep' | 'basicsStep'>) {
  return user.basicsStep ?? [4, 5, 14, 16, 18].filter(end => (user.tutorialStep ?? 0) >= end).length;
}

// Existing graduates retain Lobby access. Incomplete accounts start with
// the first new material after aiming, before camera and special shots.
export function courseProgress(user: Pick<UserProfileRecord, 'courseStep' | 'tutorialStep' | 'basicsStep'>) {
  if (user.courseStep != null) return user.courseStep;
  const basics = basicsProgress(user);
  return basics >= 5 ? TUTORIAL_STEPS.length : basics > 0 ? 1 : 0;
}

export function toPlayerProfile(user: UserProfileRecord): PlayerProfile {
  return { id: user._id.toString(), kind: user.kind === 'registered' ? 'registered' : 'guest',
    nickname: user.displayName ?? null, createdAt: user.createdAt.toISOString(),
    tutorialStep: courseProgress(user),
    onboardingComplete: Boolean(user.onboardingCompletedAt) };
}

export interface Identity {
  sessionId: string;
  expiresAt: Date;
  player: PlayerProfile;
}

export function isDuplicateKey(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
}

export class GuestAuth {
  constructor(readonly database: Database, private readonly config: BackendConfig) {}

  async requireDatabase() {
    if (!await this.database.ready()) throw new ApiError(503, 'DATABASE_UNAVAILABLE');
  }

  async authenticate(token: string | undefined): Promise<Identity | null> {
    if (!isSessionToken(token)) return null;
    await this.requireDatabase();
    const now = new Date();
    const { User, Session } = this.database.models;
    const session = await Session.findOne({ tokenHash: hashToken(token), expiresAt: { $gt: now }, revokedAt: null }).lean();
    if (!session) return null;
    const user = await User.findOne({ _id: session.userId, status: 'active' }).lean();
    if (!user) return null;
    if (!session.lastSeenAt || now.getTime() - session.lastSeenAt.getTime() >= 60000) {
      const touched = await Session.updateOne({ _id: session._id, expiresAt: { $gt: now }, revokedAt: null }, { $set: { lastSeenAt: now } });
      if (touched.matchedCount !== 1) return null;
    }
    return { sessionId: session._id.toString(), expiresAt: session.expiresAt, player: toPlayerProfile(user) };
  }

  async requireIdentity(token: string | undefined): Promise<Identity> {
    const identity = await this.authenticate(token);
    if (!identity) throw new ApiError(401, 'UNAUTHENTICATED');
    return identity;
  }

  async createOrResumeGuest(sessionToken: string | undefined, bootstrapCookie: string | undefined) {
    const active = await this.authenticate(sessionToken);
    if (active && sessionToken) return { identity: active, token: sessionToken };
    const bootstrap = readBootstrap(this.config.sessionSecret, bootstrapCookie);
    if (!bootstrap) throw new ApiError(409, 'GUEST_BOOTSTRAP_REQUIRED');
    await this.requireDatabase();
    const { User, Session } = this.database.models;
    const expiresAt = new Date(Date.now() + this.config.sessionTtlSeconds * 1000);
    const filter = { guestBootstrapHash: bootstrap.bootstrapHash };
    // The unique bootstrap hash ensures concurrent requests converge on one guest,
    // even when the process stops after the User insert and before the Session insert.
    const selection = '+guestSessionExpiresAt';
    let user;
    try {
      user = await User.findOneAndUpdate(filter, { $setOnInsert: {
        kind: 'guest', status: 'active', guestBootstrapHash: bootstrap.bootstrapHash, guestSessionExpiresAt: expiresAt,
      } }, { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }).select(selection).lean();
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      user = await User.findOne(filter).select(selection).lean();
    }
    if (!user || user.status !== 'active' || !user.guestSessionExpiresAt || user.guestSessionExpiresAt <= new Date()) {
      throw new ApiError(409, 'GUEST_BOOTSTRAP_REQUIRED');
    }

    const tokenHash = hashToken(bootstrap.sessionToken);
    const sessionFilter = { tokenHash };
    let session;
    try {
      session = await Session.findOneAndUpdate(sessionFilter, { $setOnInsert: {
        userId: user._id, tokenHash, expiresAt: user.guestSessionExpiresAt,
      } }, { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }).lean();
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      session = await Session.findOne(sessionFilter).lean();
    }
    // A revoked or expired session must never be reissued by replaying its original bootstrap.
    if (!session || session.revokedAt || session.expiresAt <= new Date() || String(session.userId) !== String(user._id)) {
      throw new ApiError(409, 'GUEST_BOOTSTRAP_REQUIRED');
    }
    const identity = { sessionId: session._id.toString(), expiresAt: session.expiresAt, player: toPlayerProfile(user) };
    return { identity, token: bootstrap.sessionToken };
  }

  async revoke(token: string | undefined): Promise<string | null> {
    if (!isSessionToken(token)) return null;
    await this.requireDatabase();
    const session = await this.database.models.Session.findOneAndUpdate(
      { tokenHash: hashToken(token), revokedAt: null }, { $set: { revokedAt: new Date() } }, { returnDocument: 'after' },
    ).lean();
    return session?._id.toString() ?? null;
  }
}
