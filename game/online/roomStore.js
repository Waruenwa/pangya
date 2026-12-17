import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { MIN_PLAYERS, ROOM_CAPACITY, ROOM_CODE_LENGTH, ROOM_HOLES } from './catalog.js';

export const GUEST_MAX_AGE = 60 * 60 * 24 * 7;
const ROOM_LIFETIME = 24 * 60 * 60 * 1000;
const CODE_PATTERN = new RegExp(`^[A-Z2-9]{${ROOM_CODE_LENGTH}}$`);
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class RoomError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const hashToken = token => createHash('sha256').update(token).digest('hex');

export function createRoomStore(filename) {
  const db = new DatabaseSync(filename);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS guests (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, secret TEXT UNIQUE NOT NULL, expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS rooms (
      code TEXT PRIMARY KEY, host TEXT NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
      hole INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'waiting', expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS players (
      code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
      id TEXT NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
      strokes INTEGER, departed INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (code, id)
    );
    CREATE INDEX IF NOT EXISTS players_by_guest ON players(id);
  `);

  const prepare = sql => db.prepare(sql);
  const queries = {
    addGuest: prepare('INSERT INTO guests VALUES (?, ?, ?, ?)'),
    findGuest: prepare('SELECT id, name FROM guests WHERE secret = ? AND expires > ?'),
    deleteGuests: prepare(`
      DELETE FROM guests WHERE expires <= ?
        AND NOT EXISTS (SELECT 1 FROM players WHERE players.id = guests.id)
    `),
    deleteRooms: prepare('DELETE FROM rooms WHERE expires <= ?'),
    addRoom: prepare('INSERT OR IGNORE INTO rooms (code, host, hole, expires) VALUES (?, ?, ?, ?)'),
    getRoom: prepare('SELECT code, host, hole, status FROM rooms WHERE code = ? AND expires > ?'),
    deleteRoom: prepare('DELETE FROM rooms WHERE code = ?'),
    setHost: prepare('UPDATE rooms SET host = ? WHERE code = ?'),
    setStatus: prepare('UPDATE rooms SET status = ? WHERE code = ?'),
    addPlayer: prepare('INSERT INTO players (code, id) VALUES (?, ?)'),
    removePlayer: prepare('DELETE FROM players WHERE code = ? AND id = ?'),
    depart: prepare('UPDATE players SET departed = 1 WHERE code = ? AND id = ?'),
    saveScore: prepare('UPDATE players SET strokes = ? WHERE code = ? AND id = ?'),
    players: prepare(`
      SELECT players.id, guests.name, strokes, departed FROM players
      JOIN guests ON guests.id = players.id
      WHERE code = ? ORDER BY players.rowid
    `),
    activeRoom: prepare(`
      SELECT rooms.code FROM rooms JOIN players USING (code)
      WHERE players.id = ? AND departed = 0 AND status IN ('waiting', 'playing') AND rooms.expires > ?
    `),
    openRooms: prepare(`
      SELECT rooms.code, hole, guests.name AS hostName, COUNT(players.id) AS playerCount
      FROM rooms JOIN guests ON guests.id = rooms.host JOIN players USING (code)
      WHERE status = 'waiting' AND rooms.expires > ?
      GROUP BY rooms.code HAVING playerCount < ?
      ORDER BY rooms.expires DESC LIMIT 20
    `),
  };

  function transaction(action, write = true) {
    db.exec(write ? 'BEGIN IMMEDIATE' : 'BEGIN');
    try {
      const result = action();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function prune(now) {
    queries.deleteRooms.run(now);
    // Keep expired identities while a room still references them, so finishing
    // a seven-day guest session cannot remove an ongoing room for other players.
    queries.deleteGuests.run(now);
  }

  function findGuest(token) {
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return null;
    const guest = queries.findGuest.get(hashToken(token), Date.now());
    return guest ? { ...guest } : null;
  }

  function activeRoom(id) {
    return queries.activeRoom.get(id, Date.now())?.code ?? null;
  }

  function readRoomState(code) {
    const room = CODE_PATTERN.test(code) && queries.getRoom.get(code, Date.now());
    if (!room) throw new RoomError(404, 'ไม่พบห้องนี้ หรือห้องหมดอายุแล้ว');
    return { ...room, players: queries.players.all(code) };
  }

  function member(room, id) {
    const player = room.players.find(entry => entry.id === id && !entry.departed);
    if (!player) throw new RoomError(403, 'กรุณาเข้าห้องก่อน');
    return player;
  }

  function finishIfDone(code) {
    if (queries.players.all(code).every(player => player.departed || player.strokes !== null)) {
      queries.setStatus.run('finished', code);
    }
  }

  return {
    close: () => db.close(),
    findGuest,
    signIn(token) {
      const existing = findGuest(token);
      if (existing) return { guest: existing };
      return transaction(() => {
        const now = Date.now();
        prune(now);
        const token = randomBytes(32).toString('hex');
        const id = randomUUID();
        const name = 'Guest ' + id.slice(0, 6).toUpperCase();
        queries.addGuest.run(id, name, hashToken(token), now + GUEST_MAX_AGE * 1000);
        return { guest: { id, name }, token };
      });
    },
    lobby(guest) {
      return transaction(() => ({
        guest,
        activeCode: activeRoom(guest.id),
        rooms: queries.openRooms.all(Date.now(), ROOM_CAPACITY),
      }), false);
    },
    room(guest, code) {
      return transaction(() => {
        const room = readRoomState(code);
        member(room, guest.id);
        return room;
      }, false);
    },
    create(guest, hole) {
      if (!Number.isInteger(hole) || !ROOM_HOLES.some(entry => entry.number === hole)) {
        throw new RoomError(400, 'กรุณาเลือกหลุมที่มีในเกม');
      }
      return transaction(() => {
        const existing = activeRoom(guest.id);
        if (existing) return existing;
        const now = Date.now();
        prune(now);
        let code;
        do {
          code = Array.from({ length: ROOM_CODE_LENGTH }, () =>
            CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
        } while (!queries.addRoom.run(code, guest.id, hole, now + ROOM_LIFETIME).changes);
        queries.addPlayer.run(code, guest.id);
        return code;
      });
    },
    join(guest, code) {
      return transaction(() => {
        const room = readRoomState(code);
        if (room.players.some(player => player.id === guest.id && !player.departed)) return code;
        if (room.status !== 'waiting') throw new RoomError(409, 'ห้องนี้เริ่มเล่นแล้ว');
        if (activeRoom(guest.id)) throw new RoomError(409, 'กรุณาออกจากห้องปัจจุบันก่อน');
        if (room.players.length >= ROOM_CAPACITY) throw new RoomError(409, 'ห้องนี้เต็มแล้ว');
        queries.addPlayer.run(code, guest.id);
        return code;
      });
    },
    start(guest, code) {
      return transaction(() => {
        const room = readRoomState(code);
        member(room, guest.id);
        if (room.host !== guest.id) throw new RoomError(403, 'เจ้าของห้องเท่านั้นที่เริ่มเกมได้');
        if (room.status !== 'waiting') return;
        if (room.players.length < MIN_PLAYERS) throw new RoomError(409, 'ต้องมีผู้เล่นอย่างน้อย 2 คน');
        queries.setStatus.run('playing', code);
      });
    },
    leave(guest, code) {
      return transaction(() => {
        const room = readRoomState(code);
        member(room, guest.id);
        if (room.status === 'waiting') {
          queries.removePlayer.run(code, guest.id);
          const [next] = queries.players.all(code);
          if (!next) queries.deleteRoom.run(code);
          else if (room.host === guest.id) queries.setHost.run(next.id, code);
        } else {
          queries.depart.run(code, guest.id);
          finishIfDone(code);
        }
      });
    },
    finish(guest, code, strokes) {
      if (!Number.isSafeInteger(strokes) || strokes < 1) {
        throw new RoomError(400, 'จำนวนสโตรกไม่ถูกต้อง');
      }
      return transaction(() => {
        const room = readRoomState(code);
        const player = member(room, guest.id);
        if (player.strokes === strokes) return;
        if (room.status !== 'playing' || player.strokes !== null) {
          throw new RoomError(409, 'ส่งคะแนนสำหรับรอบนี้ไม่ได้');
        }
        queries.saveScore.run(strokes, code, guest.id);
        finishIfDone(code);
      });
    },
  };
}
