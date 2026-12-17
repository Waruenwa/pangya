import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRoomStore } from '../online/roomStore.js';

function setup(t, filename = ':memory:') {
  const store = createRoomStore(filename);
  t.after(() => store.close());
  return store;
}

test('guest sessions persist across server connections without using public player IDs as credentials', t => {
  const directory = mkdtempSync(join(tmpdir(), 'fairway-rooms-'));
  try {
    const database = join(directory, 'rooms.sqlite');
    const original = createRoomStore(database);
    const { guest, token } = original.signIn();
    const code = original.create(guest, 2);
    original.close();

    const reopened = createRoomStore(database);
    try {
      assert.deepEqual(reopened.signIn(token), { guest });
      assert.equal(reopened.findGuest(guest.id), null);
      assert.equal(reopened.room(guest, code).hole, 2);
    } finally {
      reopened.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('the shared match locks its roster on start and accepts a score once per player', t => {
  const rooms = setup(t);
  const host = rooms.signIn().guest;
  const friend = rooms.signIn().guest;
  const outsider = rooms.signIn().guest;
  const code = rooms.create(host, 1);

  assert.equal(rooms.create(host, 2), code);
  assert.throws(() => rooms.start(host, code), { status: 409 });
  assert.throws(() => rooms.room(outsider, code), { status: 403 });
  assert.throws(() => rooms.finish(host, code, 3), { status: 409 });
  rooms.join(friend, code);
  rooms.join(friend, code);
  assert.throws(() => rooms.start(friend, code), { status: 403 });
  rooms.start(host, code);
  assert.equal(rooms.lobby(outsider).rooms.length, 0);
  assert.throws(() => rooms.join(outsider, code), { status: 409 });
  assert.throws(() => rooms.finish(host, code, 0), { status: 400 });
  rooms.finish(host, code, 3);
  rooms.finish(host, code, 3);
  assert.equal(rooms.room(friend, code).players.find(player => player.id === host.id).strokes, 3);
  assert.throws(() => rooms.finish(host, code, 2), { status: 409 });
  rooms.finish(friend, code, 5);
  rooms.finish(friend, code, 5);
  assert.equal(rooms.room(friend, code).status, 'finished');
  assert.equal(rooms.lobby(host).activeCode, null);
});

test('rooms enforce capacity, transfer the waiting host, and finish after a withdrawal', t => {
  const rooms = setup(t);
  const [host, newHost, ...others] = Array.from({ length: 5 }, () => rooms.signIn().guest);
  const code = rooms.create(host, 1);
  for (const player of [newHost, ...others.slice(0, 2)]) rooms.join(player, code);
  assert.throws(() => rooms.join(others.at(-1), code), { status: 409 });
  assert.equal(rooms.lobby(others.at(-1)).rooms.length, 0);
  rooms.leave(host, code);
  assert.equal(rooms.room(newHost, code).host, newHost.id);
  rooms.start(newHost, code);
  rooms.finish(newHost, code, 4);
  rooms.leave(others[0], code);
  rooms.leave(others[1], code);
  const result = rooms.room(newHost, code);
  assert.equal(result.status, 'finished');
  assert.equal(result.players.filter(player => player.departed).length, 2);
});
