import { Schema } from 'mongoose';

export const modelOptions = {
  timestamps: true, autoCreate: false, autoIndex: false, bufferCommands: false, strict: 'throw' as const,
};
export const requiredKey = { type: String, required: true, trim: true };
export const positiveInteger = { type: Number, required: true, min: 1, validate: Number.isInteger };
export const nonnegativeInteger = { type: Number, required: true, min: 0, validate: Number.isInteger };

export function reference(ref: string, required = true) {
  return { type: Schema.Types.ObjectId, ref, required };
}

const holeReference = new Schema({
  courseId: requiredKey,
  courseVersion: positiveInteger,
  holeId: requiredKey,
  physicsVersion: positiveInteger,
}, { _id: false, strict: 'throw' });

export const orderedHoles = {
  type: [holeReference], required: true, default: undefined,
  validate: { validator: (holes: unknown[]) => holes.length >= 1 && holes.length <= 12, message: 'Choose 1–12 holes' },
};
