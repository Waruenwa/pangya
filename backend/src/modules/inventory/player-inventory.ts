import type { InventoryItem, InventoryResponse } from '@fairway/multiplayer-contracts';
import type { Types } from 'mongoose';
import { ApiError } from '../../http/error-handler.js';
import type { GuestAuth, Identity } from '../auth/guest-auth.js';
import { isDuplicateKey, toPlayerProfile } from '../auth/guest-auth.js';
import { readStarterCatalog } from './catalog.js';

export function readPlayerInventory(auth: GuestAuth, identity: Identity) {
  return readPlayerInventoryForUser(auth, identity.player.id);
}

export async function readPlayerInventoryForUser(auth: GuestAuth, userId: string): Promise<InventoryResponse> {
  const { User, Inventory, Item, Character } = auth.database.models;
  const user = await User.findOne({ _id: userId, status: 'active' }).lean();
  if (!user) throw new ApiError(401, 'UNAUTHENTICATED');

  const owned = await Inventory.find({ userId: user._id, quantity: { $gt: 0 } }).sort({ itemId: 1 }).lean();
  const catalog = await Item.find({ _id: { $in: owned.map(entry => entry.itemId) } }).lean();
  const characters = await Character.find({ _id: { $in: catalog.flatMap(item => item.characterId ? [item.characterId] : []) } }).lean();
  const itemsById = new Map(catalog.map(item => [String(item._id), item]));
  const charactersById = new Map(characters.map(character => [String(character._id), character]));

  const items: InventoryItem[] = owned.map(entry => {
    const item = itemsById.get(String(entry.itemId));
    if (!item) throw new ApiError(503, 'INVENTORY_INCONSISTENT');
    const character = item.characterId ? charactersById.get(String(item.characterId)) : undefined;
    if (item.kind === 'character_unlock' && !character) throw new ApiError(503, 'INVENTORY_INCONSISTENT');
    return {
      itemId: String(item._id), itemKey: item.itemKey, kind: item.kind, displayName: item.displayName,
      quantity: entry.quantity, characterId: character ? String(character._id) : null,
      characterKey: character?.characterKey ?? null, clubSetId: item.clubSetId ?? null,
    };
  });

  const equippedCharacter = items.find(item => item.kind === 'character_unlock' && item.characterId === String(user.selectedCharacterId));
  const equippedClub = items.find(item => item.kind === 'club_set' && item.itemId === String(user.selectedClubSetItemId));
  if (user.onboardingCompletedAt && (!equippedCharacter || !equippedClub)) throw new ApiError(503, 'INVENTORY_INCONSISTENT');

  return {
    player: toPlayerProfile(user), items,
    equipped: {
      characterId: equippedCharacter?.characterId ?? null, characterKey: equippedCharacter?.characterKey ?? null,
      clubSetItemId: equippedClub?.itemId ?? null, clubSetId: equippedClub?.clubSetId ?? null,
    },
  };
}

async function ensureOwned(auth: GuestAuth, userId: Types.ObjectId, itemId: Types.ObjectId) {
  const { Inventory } = auth.database.models;
  const filter = { userId, itemId };
  // The unique compound index and a minimum quantity of one make each grant
  // resumable after any interrupted write without increasing the owned quantity.
  try {
    await Inventory.updateOne(filter, {
      $setOnInsert: { ...filter, acquiredAt: new Date() },
      $max: { quantity: 1 },
    }, { upsert: true, runValidators: true, setDefaultsOnInsert: false });
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
  }
  const owned = await Inventory.findOne({ ...filter, quantity: { $gte: 1 } }).lean();
  if (!owned) throw new ApiError(503, 'INVENTORY_INCONSISTENT');
}

export async function receiveStarterPack(auth: GuestAuth, identity: Identity): Promise<InventoryResponse> {
  const { User } = auth.database.models;
  const user = await User.findOne({ _id: identity.player.id, status: 'active' }).lean();
  if (!user) throw new ApiError(401, 'UNAUTHENTICATED');
  if (!user.displayName) throw new ApiError(409, 'NICKNAME_REQUIRED');

  if (!user.onboardingCompletedAt) {
    const catalog = await readStarterCatalog(auth.database.models).catch(() => {
      throw new ApiError(503, 'INVENTORY_INCONSISTENT');
    });
    await ensureOwned(auth, user._id, catalog.characterItem._id);
    await ensureOwned(auth, user._id, catalog.clubItem._id);
    // This is the completion point on standalone MongoDB. A crash before it
    // leaves onboarding incomplete; the next request resumes the unique grants.
    await User.updateOne({ _id: user._id, status: 'active', onboardingCompletedAt: null }, {
      $set: {
        selectedCharacterId: catalog.roi._id,
        selectedClubSetItemId: catalog.clubItem._id,
        onboardingCompletedAt: new Date(),
      },
    }, { runValidators: true });
  }

  const result = await readPlayerInventory(auth, identity);
  if (!result.player.onboardingComplete) throw new ApiError(503, 'INVENTORY_INCONSISTENT');
  return result;
}
