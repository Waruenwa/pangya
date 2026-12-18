import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { io } from 'socket.io-client';
import { API_BASE_PATH, API_VERSION, PROTOCOL_VERSION, SOCKET_EVENTS } from '@fairway/multiplayer-contracts';
import { createApp } from '../dist/app.js';
import { readConfig } from '../dist/config/env.js';
import { ensureIndexes } from '../dist/infrastructure/db/indexes.js';
import { createMultiplayerSocket } from '../../lib/multiplayer/socket.js';

const origin = 'http://localhost:3000';
const live = `${API_BASE_PATH}/health`;
const ready = `${live}/ready`;
const hole = { courseId: 'clover-meadow', courseVersion: 3, holeId: 'hole_01', physicsVersion: 4 };

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();
  await new Promise(resolve => server.close(resolve));
  return port;
}

async function until(check, label, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return;
    await delay(100);
  }
  assert.fail(`Timed out waiting for ${label}`);
}

function socketEvent(socket, event, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, listener);
      reject(new Error(`Socket event timeout: ${event}`));
    }, timeoutMs);
    function listener(...args) {
      clearTimeout(timer);
      resolve(args);
    }
    socket.once(event, listener);
  });
}

async function openSocket(socket) {
  const welcome = socketEvent(socket, SOCKET_EVENTS.welcome);
  socket.connect();
  const [payload] = await welcome;
  assert.equal(socket.connected, true);
  assert.equal(payload.protocolVersion, PROTOCOL_VERSION);
  assert.ok(Number.isFinite(Date.parse(payload.serverTime)));
}

async function ping(socket, payload) {
  return socket.timeout(3000).emitWithAck(SOCKET_EVENTS.ping, payload);
}

async function createMongoFixture() {
  const directory = await mkdtemp(join(tmpdir(), 'fairway-mp01-mongo-'));
  const dbpath = join(directory, 'db');
  await mkdir(dbpath);
  const port = await freePort();
  let child;
  let exit;
  let stderr = '';

  return {
    port,
    uri: `mongodb://127.0.0.1:${port}/fairway_mp01_test`,
    start() {
      assert.equal(child, undefined);
      child = spawn(process.env.MONGOD_BINARY || 'mongod', [
        '--dbpath', dbpath, '--bind_ip', '127.0.0.1', '--port', String(port), '--nounixsocket',
        '--logpath', join(directory, 'mongod.log'), '--logappend', '--setParameter', 'ttlMonitorSleepSecs=1',
      ], { stdio: ['ignore', 'ignore', 'pipe'] });
      stderr = '';
      child.stderr.on('data', bytes => { stderr = (stderr + bytes.toString()).slice(-4000); });
      exit = new Promise(resolve => {
        child.once('error', error => resolve({ error }));
        child.once('exit', (code, signal) => resolve({ code, signal }));
      });
      return child.pid;
    },
    async assertRunning() {
      assert.ok(child, 'Mongo fixture has been started');
      if (child.exitCode !== null || child.signalCode !== null || !child.pid) {
        assert.fail(`Test mongod exited: ${JSON.stringify(await exit)} ${stderr}`);
      }
    },
    async stop() {
      if (!child) return;
      if (child.pid && child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
      let timeout;
      const result = await Promise.race([exit, new Promise(resolve => { timeout = setTimeout(() => resolve(null), 15000); })]);
      clearTimeout(timeout);
      if (result === null) {
        child.kill('SIGKILL');
        await exit;
        child = undefined;
        assert.fail('Test mongod did not shut down gracefully');
      }
      child = undefined;
      assert.equal(result.code, 0, `Test mongod shutdown: ${JSON.stringify(result)} ${stderr}`);
    },
    async cleanup() {
      try { await this.stop(); } finally { await rm(directory, { recursive: true, force: true }); }
    },
  };
}

const validEnv = {
  NODE_ENV: 'test', PORT: '0', MONGODB_URI: 'mongodb://127.0.0.1:27017/test',
  LOG_LEVEL: 'silent', CORS_ORIGINS: origin, DB_CONNECT_TIMEOUT_MS: '500',
};

test('environment validation and defaults', () => {
  const config = readConfig(validEnv);
  assert.equal(config.host, '127.0.0.1');
  assert.equal(config.port, 0);
  assert.deepEqual(config.corsOrigins, [origin]);
  for (const [key, value] of Object.entries({
    PORT: '40000x', NODE_ENV: 'invalid', LOG_LEVEL: 'invalid', MONGODB_URI: 'secret-value',
    CORS_ORIGINS: '*', DB_CONNECT_TIMEOUT_MS: '-1', HOST: ' ',
  })) assert.throws(() => readConfig({ ...validEnv, [key]: value }), new RegExp(`Invalid ${key}`));
});

test('backend process rejects invalid configuration without exposing its value', async () => {
  const child = spawn(process.execPath, ['dist/server.js'], {
    env: { ...process.env, ...validEnv, MONGODB_URI: 'invalid-secret-value' }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', bytes => { stderr += bytes; });
  const [code] = await once(child, 'close');
  assert.equal(code, 1);
  assert.match(stderr, /Invalid MONGODB_URI/);
  assert.doesNotMatch(stderr, /invalid-secret-value/);
});

test('real MongoDB, HTTP and Socket.IO foundation', { timeout: 120000 }, async t => {
  const mongo = await createMongoFixture();
  const config = readConfig({ ...validEnv, MONGODB_URI: mongo.uri });
  const backend = createApp(config);
  const sockets = [];
  t.after(async () => {
    for (const socket of sockets) socket.disconnect();
    try { await backend.close(); } finally { await mongo.cleanup(); }
  });
  let address;
  let persistedId;
  const get = (path, options) => fetch(address + path, options);
  const awaitReadiness = async (expected, label) => until(async () => {
    const response = await get(ready);
    const status = response.status;
    await response.json();
    return status === expected;
  }, label);

  await t.test('startup with DB unavailable, liveness and readiness contracts', async () => {
    address = await backend.start();
    const response = await get(live);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'ok', service: 'multiplayer', apiVersion: API_VERSION });
    const unavailable = await get(ready);
    assert.equal(unavailable.status, 503);
    const body = await unavailable.json();
    assert.equal(body.error.code, 'DATABASE_UNAVAILABLE');
    assert.ok(body.error.requestId);
    assert.doesNotMatch(JSON.stringify(body), /mongodb:\/\//);
    t.diagnostic(`Isolated MongoDB test port: ${mongo.port}; native development DB untouched`);
  });

  await t.test('HTTP validation, routes, CORS and startup port conflict', async () => {
    const invalid = await get(`${live}?unexpected=1`);
    assert.equal(invalid.status, 400);
    assert.equal((await invalid.json()).error.code, 'VALIDATION_ERROR');
    const missing = await get('/api/v1/missing');
    assert.equal(missing.status, 404);
    assert.equal((await missing.json()).error.code, 'NOT_FOUND');
    const allowed = await get(live, { headers: { Origin: origin } });
    assert.equal(allowed.headers.get('access-control-allow-origin'), origin);
    assert.equal(allowed.headers.get('access-control-allow-credentials'), 'true');
    await allowed.json();
    const preflight = await get(live, { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'GET' } });
    assert.equal(preflight.status, 204);
    const blocked = await get(live, { headers: { Origin: 'https://untrusted.example' } });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.headers.get('access-control-allow-origin'), null);
    assert.equal((await blocked.json()).error.code, 'ORIGIN_NOT_ALLOWED');
    const conflicting = createApp({ ...config, port: Number(new URL(address).port) });
    try { await assert.rejects(conflicting.start(), { code: 'EADDRINUSE' }); }
    finally { await conflicting.close(); }
  });

  await t.test('two simultaneous clients, adapter, acknowledgements, validation and reconnect', async () => {
    const a = createMultiplayerSocket(address);
    const b = io(address, { autoConnect: false, transports: ['websocket'], extraHeaders: { Origin: origin } });
    sockets.push(a, b);
    assert.equal(a.connected, false);
    await Promise.all([openSocket(a), openSocket(b)]);
    assert.equal(backend.io.of('/').sockets.size, 2);
    assert.notEqual(a.id, b.id);
    const [aAck, bAck] = await Promise.all([ping(a, { requestId: 'client-a' }), ping(b, { requestId: 'client-b' })]);
    for (const [result, id] of [[aAck, 'client-a'], [bAck, 'client-b']]) {
      assert.equal(result.ok, true);
      assert.equal(result.data.requestId, id);
      assert.ok(Number.isFinite(Date.parse(result.data.serverTime)));
    }
    for (const payload of [null, {}, { requestId: '' }, { requestId: 'ok', extra: true }]) {
      const result = await ping(a, payload);
      assert.equal(result.ok, false);
      assert.equal(result.error.code, 'VALIDATION_ERROR');
    }
    const blocked = io(address, { autoConnect: false, reconnection: false, transports: ['websocket'], extraHeaders: { Origin: 'https://untrusted.example' } });
    sockets.push(blocked);
    const error = socketEvent(blocked, 'connect_error');
    blocked.connect();
    await error;
    assert.equal(blocked.connected, false);
    const oldId = a.id;
    a.disconnect();
    await until(() => backend.io.of('/').sockets.size === 1, 'one socket after disconnect');
    await openSocket(a);
    assert.notEqual(a.id, oldId);
    assert.equal(backend.io.of('/').sockets.size, 2);
    assert.ok((await ping(b, { requestId: 'still-connected' })).ok);
  });

  await t.test('real MongoDB startup and index readiness after initial outage', async () => {
    const pid = mongo.start();
    await awaitReadiness(200, 'MongoDB ready after startup');
    await mongo.assertRunning();
    const response = await get(ready);
    assert.deepEqual(await response.json(), { status: 'ready', database: 'connected' });
    const version = (await backend.database.connection.db.admin().serverInfo()).version;
    assert.match(version, /^\d+\.\d+/);
    t.diagnostic(`Native test mongod pid=${pid}, version=${version}, port=${mongo.port}`);
    const collections = (await backend.database.connection.db.listCollections().toArray()).map(c => c.name).sort();
    assert.deepEqual(collections, ['characters', 'inventories', 'items', 'match_results', 'matches', 'rooms', 'sessions', 'users']);
    const { User, Session, Character, Item, Inventory, Room, Match, MatchResult } = backend.database.models;
    for (const [model, key] of [[User, 'normalizedLogin'], [Session, 'tokenHash'], [Character, 'characterKey'], [Item, 'itemKey'], [Room, 'roomCode']]) {
      const index = (await model.collection.indexes()).find(entry => entry.key[key] === 1 && entry.unique);
      assert.ok(index, `${model.collection.name}.${key} unique index`);
    }
    const ttl = (await Session.collection.indexes()).find(entry => entry.key.expiresAt === 1);
    assert.equal(ttl.expireAfterSeconds, 0);
    for (const [model, fields] of [[Inventory, ['userId', 'itemId']], [Match, ['roomId', 'roundNo']], [MatchResult, ['matchId', 'userId']]]) {
      assert.ok((await model.collection.indexes()).some(index => index.unique && fields.every(field => index.key[field] === 1)));
    }
    await ensureIndexes(backend.database.models); // repeatable and additive
  });

  await t.test('compiled backend starts as a separate process and exits on SIGTERM', async () => {
    const port = await freePort();
    const child = spawn(process.execPath, ['dist/server.js'], {
      env: { ...process.env, ...validEnv, PORT: String(port), MONGODB_URI: mongo.uri },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', bytes => { stderr += bytes; });
    const exited = once(child, 'close');
    try {
      await until(async () => {
        try {
          const response = await fetch(`http://127.0.0.1:${port}${ready}`);
          await response.json();
          return response.status === 200;
        } catch { return false; }
      }, 'compiled backend readiness');
    } finally {
      child.kill('SIGTERM');
      const [code] = await exited;
      assert.equal(code, 0, stderr);
    }
    await assert.rejects(fetch(`http://127.0.0.1:${port}${live}`));
  });

  await t.test('eight model persistence, validation, uniqueness and real TTL expiration', async () => {
    const { User, Session, Character, Item, Inventory, Room, Match, MatchResult } = backend.database.models;
    const character = await Character.create({ characterKey: 'roi', name: 'ROI', assetKey: 'roi', catalogVersion: 1 });
    const user = await User.create({ kind: 'guest', displayName: 'Test guest', selectedCharacterId: character._id });
    persistedId = user._id.toString();
    const other = await User.create({ kind: 'guest', displayName: 'Guest 2' });
    assert.ok(other._id);
    await User.create({ kind: 'registered', displayName: 'Registered', normalizedLogin: 'Example' });
    await assert.rejects(User.create({ kind: 'registered', displayName: 'Duplicate', normalizedLogin: 'example' }), { code: 11000 });
    const item = await Item.create({ itemKey: 'test-club-set', kind: 'club_set', displayName: 'Test clubs', catalogVersion: 1 });
    await Inventory.create({ userId: user._id, itemId: item._id, quantity: 1 });
    await assert.rejects(Inventory.create({ userId: user._id, itemId: item._id, quantity: 2 }), { code: 11000 });
    await assert.rejects(Inventory.create({ userId: other._id, itemId: item._id, quantity: -1 }), { name: 'ValidationError' });
    const roomData = { roomCode: 'test-room', ownerId: user._id, maxPlayers: 30, orderedHoles: [hole], durationSeconds: 1800,
      members: [{ userId: user._id }, { userId: other._id }] };
    const room = await Room.create(roomData);
    await assert.rejects(Room.create({ ...roomData, maxPlayers: 31 }), { name: 'ValidationError' });
    await assert.rejects(Room.create({ ...roomData, mode: 'versus' }), { name: 'ValidationError' });
    await assert.rejects(Room.create({ ...roomData, maxPlayers: 2, members: [...roomData.members, { userId: character._id }] }), { name: 'ValidationError' });
    const match = await Match.create({ roomId: room._id, roundNo: 1, orderedHoles: [hole], seed: 2026,
      participants: [{ userId: user._id, equipmentRef: item._id }, { userId: other._id }] });
    const result = { matchId: match._id, userId: user._id, status: 'completed', totalScore: -1,
      holes: [{ holeIndex: 0, holeId: hole.holeId, strokes: 3, penalties: 0 }] };
    await MatchResult.create(result);
    await assert.rejects(MatchResult.create(result), { code: 11000 });
    const validSession = await Session.create({ userId: user._id, tokenHash: 'a'.repeat(64), expiresAt: new Date(Date.now() + 3600000) });
    assert.equal((await Session.findById(validSession._id)).tokenHash, undefined);
    const expired = await Session.create({ userId: user._id, tokenHash: 'b'.repeat(64), expiresAt: new Date(Date.now() - 1000) });
    await until(async () => await Session.countDocuments({ _id: expired._id }) === 0, 'MongoDB TTL cleanup', 15000);
    assert.equal(await Session.countDocuments({ _id: validSession._id }), 1);
    assert.equal((await User.findById(persistedId)).displayName, 'Test guest');
  });

  await t.test('database restart preserves data and readiness recovers without backend restart', async () => {
    await mongo.stop();
    await awaitReadiness(503, 'readiness unavailable while test mongod stopped');
    const response = await get(live);
    assert.equal(response.status, 200);
    await response.json();
    const pid = mongo.start();
    await awaitReadiness(200, 'readiness recovered after database restart');
    await mongo.assertRunning();
    assert.equal((await backend.database.models.User.findById(persistedId)).displayName, 'Test guest');
    assert.equal(await backend.database.models.MatchResult.countDocuments({}), 1);
    t.diagnostic(`Restarted test mongod pid=${pid}, same isolated port and dbpath; persisted documents retained`);
  });

  await t.test('graceful shutdown closes live sockets and Mongoose connection', async () => {
    const connected = sockets.filter(socket => socket.connected);
    assert.equal(connected.length, 2);
    const disconnects = connected.map(socket => socketEvent(socket, 'disconnect'));
    await backend.close();
    await Promise.all(disconnects);
    assert.equal(backend.database.connection.readyState, 0);
    assert.equal(backend.app.server.listening, false);
  });
});
