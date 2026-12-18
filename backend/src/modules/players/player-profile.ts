import { validateNickname } from '@fairway/multiplayer-contracts';
import type { GuestAuth, Identity } from '../auth/guest-auth.js';
import { isDuplicateKey, toPlayerProfile } from '../auth/guest-auth.js';
import { ApiError } from '../../http/error-handler.js';

export async function updateNickname(auth: GuestAuth, identity: Identity, value: string) {
  const result = validateNickname(value);
  if (!result.ok) throw new ApiError(400, 'NICKNAME_INVALID', result.message);
  try {
    const user = await auth.database.models.User.findOneAndUpdate(
      { _id: identity.player.id, status: 'active' }, { $set: { displayName: result.nickname } },
      { returnDocument: 'after', runValidators: true },
    ).lean();
    if (!user) throw new ApiError(401, 'UNAUTHENTICATED');
    return toPlayerProfile(user);
  } catch (error) {
    if (isDuplicateKey(error)) throw new ApiError(409, 'NICKNAME_TAKEN');
    throw error;
  }
}
