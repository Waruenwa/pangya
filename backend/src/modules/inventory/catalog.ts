import { STARTER_PACK } from '@fairway/multiplayer-contracts';
import type { DatabaseModels } from '../../infrastructure/db/models/index.js';
import { isDuplicateKey } from '../auth/guest-auth.js';

// Keys come from the existing ROI asset and full-size Lagoon club bag.
// MongoDB assigns the document IDs once; the stable keys address the catalog.
export async function readStarterCatalog(models: DatabaseModels) {
  const { character, clubSet, catalogVersion } = STARTER_PACK;
  const roi = await models.Character.findOne({ characterKey: character.characterKey }).lean();
  const characterItem = await models.Item.findOne({ itemKey: character.itemKey }).lean();
  const clubItem = await models.Item.findOne({ itemKey: clubSet.itemKey }).lean();

  if (!roi || !characterItem || !clubItem || !roi.enabled || !characterItem.enabled || !clubItem.enabled ||
      roi.assetKey !== character.assetKey || roi.catalogVersion !== catalogVersion ||
      characterItem.kind !== 'character_unlock' || String(characterItem.characterId) !== String(roi._id) ||
      characterItem.catalogVersion !== catalogVersion || clubItem.kind !== 'club_set' ||
      clubItem.clubSetId !== clubSet.clubSetId || clubItem.catalogVersion !== catalogVersion) {
    throw new Error('Starter catalog is missing or inconsistent');
  }
  return { roi, characterItem, clubItem };
}

export async function ensureStarterCatalog(models: DatabaseModels) {
  const { character, clubSet, catalogVersion } = STARTER_PACK;
  const characterFilter = { characterKey: character.characterKey };
  try {
    await models.Character.updateOne(characterFilter, { $setOnInsert: {
      ...characterFilter, name: character.name, assetKey: character.assetKey, catalogVersion, enabled: true,
    } }, { upsert: true, runValidators: true });
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
  }
  const roi = await models.Character.findOne(characterFilter).lean();
  if (!roi) throw new Error('Starter character was not provisioned');

  const items = [
    { itemKey: character.itemKey, kind: 'character_unlock', displayName: character.name, characterId: roi._id },
    { itemKey: clubSet.itemKey, kind: 'club_set', displayName: clubSet.name, clubSetId: clubSet.clubSetId },
  ];
  for (const item of items) {
    try {
      await models.Item.updateOne({ itemKey: item.itemKey }, {
        $setOnInsert: { ...item, catalogVersion, enabled: true },
      }, { upsert: true, runValidators: true });
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
    }
  }
  await readStarterCatalog(models);
}
