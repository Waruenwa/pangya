import { Schema } from 'mongoose';
import { nonnegativeInteger, orderedHoles, positiveInteger, reference, requiredKey } from './common.js';

export const participantSchema = new Schema({
  userId: reference('User'),
  equipmentRef: reference('Item', false),
  characterId: reference('Character', false),
  characterKey: String,
  clubSetId: String,
  nickname: String,
  loadedAt: Date,
}, { _id: false, strict: 'throw' });

export const matchWindSchema = new Schema({
  holeId: requiredKey, enabled: { type: Boolean, required: true }, speed: { type: Number, required: true, min: 0 },
  direction: { type: Number, required: true }, coefficient: { type: Number, required: true, min: 0 },
  seeded: { type: Boolean, required: true, default: false }, seed: { ...nonnegativeInteger, max: 0xffffffff },
  maxSpeed: { type: Number, required: true, min: 0 },
}, { _id: false, strict: 'throw' });

export const matchDraftSchema = new Schema({
  matchId: reference('Match'),
  roundNo: positiveInteger,
  roomCode: requiredKey,
  roomName: requiredKey,
  durationSeconds: positiveInteger,
  orderedHoles,
  seed: { ...nonnegativeInteger, max: 0xffffffff },
  participants: { type: [participantSchema], required: true },
  winds: { type: [matchWindSchema], required: true },
  loadingDeadlineAt: { type: Date, required: true },
  scheduledStartAt: { type: Date, required: true },
  deadlineAt: { type: Date, required: true },
}, { _id: false, strict: 'throw' });
