import { Schema } from 'mongoose';
import { matchDraftSchema } from './match-config.js';
import { modelOptions, nonnegativeInteger, orderedHoles, positiveInteger, reference, requiredKey } from './common.js';

const memberSchema = new Schema({
  userId: reference('User'),
  ready: { type: Boolean, default: false },
  joinedAt: { type: Date, required: true, default: Date.now },
}, { _id: false, strict: 'throw' });

export const roomSchema = new Schema({
  roomCode: requiredKey,
  name: { type: String, trim: true, maxlength: 80, default: 'Tournament' },
  visibility: { type: String, enum: ['public', 'private'], default: 'public' },
  passwordHash: { type: String, select: false },
  ownerId: reference('User'),
  mode: { type: String, required: true, enum: ['tournament'], default: 'tournament' },
  status: { type: String, required: true, enum: ['waiting', 'in_progress', 'closed'], default: 'waiting' },
  maxPlayers: { ...positiveInteger, min: 2, max: 30 },
  orderedHoles,
  durationSeconds: positiveInteger,
  members: {
    type: [memberSchema], default: [],
    validate: {
      validator: (members: { userId: unknown }[]) => members.length <= 30 &&
        new Set(members.map(member => String(member.userId))).size === members.length,
      message: 'Room members must be unique and limited to 30 players',
    },
  },
  revision: { ...nonnegativeInteger, default: 0 },
  roundNo: { ...nonnegativeInteger, default: 0 },
  activeMatchId: reference('Match', false),
  matchDraft: { type: matchDraftSchema, default: undefined },
}, { ...modelOptions, collection: 'rooms' });

roomSchema.pre('validate', function () {
  if (this.members && this.members.length > this.maxPlayers) this.invalidate('members', 'Room exceeds its configured capacity');
});

roomSchema.index({ roomCode: 1 }, { unique: true });
roomSchema.index({ status: 1, updatedAt: -1 });
roomSchema.index({ ownerId: 1 });

// One active membership across all documents, enforced by MongoDB even when
// concurrent joins target different rooms.
roomSchema.index({ 'members.userId': 1 }, {
  unique: true,
  partialFilterExpression: { 'members.userId': { $exists: true }, status: { $in: ['waiting', 'in_progress'] } },
  name: 'one_active_room_per_player',
});
