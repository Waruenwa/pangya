import type { Connection } from 'mongoose';
import { userSchema } from './user.js';
import { sessionSchema } from './session.js';
import { characterSchema } from './character.js';
import { itemSchema } from './item.js';
import { inventorySchema } from './inventory.js';
import { roomSchema } from './room.js';
import { matchSchema } from './match.js';
import { matchResultSchema } from './match-result.js';

export function registerModels(connection: Connection) {
  return {
    User: connection.model('User', userSchema),
    Session: connection.model('Session', sessionSchema),
    Character: connection.model('Character', characterSchema),
    Item: connection.model('Item', itemSchema),
    Inventory: connection.model('Inventory', inventorySchema),
    Room: connection.model('Room', roomSchema),
    Match: connection.model('Match', matchSchema),
    MatchResult: connection.model('MatchResult', matchResultSchema),
  };
}

export type DatabaseModels = ReturnType<typeof registerModels>;
