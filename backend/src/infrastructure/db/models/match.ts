import { Schema } from 'mongoose';
import { modelOptions, nonnegativeInteger, orderedHoles, positiveInteger, reference } from './common.js';

const participantSchema = new Schema({
  userId: reference('User'),
  equipmentRef: reference('Item', false),
}, { _id: false, strict: 'throw' });

export const matchSchema = new Schema({
  roomId: reference('Room'),
  roundNo: positiveInteger,
  status: { type: String, required: true, enum: ['pending', 'in_progress', 'completed', 'cancelled'], default: 'pending' },
  orderedHoles,
  seed: { ...nonnegativeInteger, max: 0xffffffff },
  participants: {
    type: [participantSchema], required: true, default: undefined,
    validate: {
      validator: (players: { userId: unknown }[]) => players.length >= 1 && players.length <= 30 &&
        new Set(players.map(player => String(player.userId))).size === players.length,
      message: 'Match participants must be unique and limited to 30 players',
    },
  },
  startedAt: { type: Date },
  deadlineAt: { type: Date },
  completedAt: { type: Date },
}, { ...modelOptions, collection: 'matches' });

matchSchema.index({ roomId: 1, roundNo: 1 }, { unique: true });
matchSchema.index({ status: 1, deadlineAt: 1 });
