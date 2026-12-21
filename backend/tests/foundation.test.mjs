import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { chooseShot } from './helpers/play-hole.mjs';
import { tournamentHoleConfig, restoreCheckpoint, captureCheckpoint } from '../../game/core/TournamentSimulation.js';
import { GolfGame } from '../../game/core/GolfGame.js';
import { once } from 'node:events';
import { access, mkdtemp, mkdir, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { io } from 'socket.io-client';
import { TUTORIAL_STEPS, API_BASE_PATH, API_VERSION, AUTH_PATHS, INVENTORY_PATHS, LOBBY_PATHS, MATCH_PATHS, STARTER_PACK, PROTOCOL_VERSION, SOCKET_EVENTS } from '@fairway/multiplayer-contracts';
import { basicsProgress, courseProgress } from '../dist/modules/auth/guest-auth.js';
import { createApp } from '../dist/app.js';
import { readConfig } from '../dist/config/env.js';
import { ensureIndexes } from '../dist/infrastructure/db/indexes.js';
import { createMultiplayerSocket } from '../../lib/multiplayer/socket.js';
import { SESSION_COOKIE, BOOTSTRAP_COOKIE } from '../dist/modules/auth/tokens.js';
import { GOLFERS } from '../../game/config/golferVisual.js';
import { FULL_SIZE_CLUB_SET } from '../../game/config/clubSet.js';
import { CLUB_VISUALS } from '../../game/config/clubVisuals.js';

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
  assert.ok(payload.userId);
  return payload;
}

async function ping(socket, payload) {
  return socket.timeout(3000).emitWithAck(SOCKET_EVENTS.ping, payload);
}

class CookieJar {
  constructor(address) { this.address = address; this.cookies = new Map(); }
  get cookieHeader() { return [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; '); }
  accept(response) {
    for (const line of response.headers.getSetCookie()) {
      const [pair, ...attributes] = line.split(';');
      const separator = pair.indexOf('=');
      const name = pair.slice(0, separator), value = pair.slice(separator + 1);
      if (!value || attributes.some(attribute => /^max-age=0$/i.test(attribute.trim()))) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }
  async request(url, { method = 'GET', body } = {}) {
    const response = await fetch(this.address + url, {
      method, headers: { Origin: origin, Cookie: this.cookieHeader, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    this.accept(response);
    return response;
  }
}

async function createMongoFixture() {
  const directory = await mkdtemp(join(tmpdir(), 'fairway-mp02-mongo-'));
  const dbpath = join(directory, 'db');
  await mkdir(dbpath);
  const port = await freePort();
  let child;
  let exit;
  let stderr = '';

  return {
    port,
    uri: `mongodb://127.0.0.1:${port}/fairway_mp02_test`,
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
  LOG_LEVEL: 'silent', CORS_ORIGINS: origin, DB_CONNECT_TIMEOUT_MS: '500', SESSION_SECRET: 'ab'.repeat(32),
};

test('legacy lesson checkpoints preserve only completed basics', () => {
  for (const [tutorialStep, expected] of [[0,0],[3,0],[4,1],[5,2],[13,2],[14,3],[15,3],[16,4],[17,4],[18,5]]) {
    assert.equal(basicsProgress({ tutorialStep }), expected);
  }
  assert.equal(basicsProgress({ tutorialStep: 5, basicsStep: 4 }), 4);
});

test('course progress keeps graduates and resumes the new controls individually', () => {
  assert.equal(courseProgress({}), 0);
  assert.equal(courseProgress({ tutorialStep: 18 }), TUTORIAL_STEPS.length);
  assert.equal(courseProgress({ basicsStep: 5 }), TUTORIAL_STEPS.length);
  assert.equal(courseProgress({ basicsStep: 4 }), 1);
  assert.equal(courseProgress({ courseStep: 0, basicsStep: 5 }), 0);
  assert.equal(courseProgress({ courseStep: 16 }), 16);
});

test('environment validation and defaults', () => {
  const config = readConfig(validEnv);
  assert.equal(config.host, '127.0.0.1');
  assert.equal(config.port, 0);
  assert.deepEqual(config.corsOrigins, [origin]);
  for (const [key, value] of Object.entries({
    PORT: '40000x', NODE_ENV: 'invalid', LOG_LEVEL: 'invalid', MONGODB_URI: 'secret-value',
    CORS_ORIGINS: '*', DB_CONNECT_TIMEOUT_MS: '-1', HOST: ' ', SESSION_SECRET: 'invalid', SESSION_TTL_SECONDS: '0', MATCH_LOADING_TIMEOUT_MS: '0',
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
  let guestA;
  let guestB;
  let profileA;
  let profileB;
  let originalBootstrap;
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
    const sessionUnavailable = await get(AUTH_PATHS.session);
    assert.equal(sessionUnavailable.status, 503);
    assert.equal((await sessionUnavailable.json()).error.code, 'DATABASE_UNAVAILABLE');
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
    const nicknamePreflight = await get(AUTH_PATHS.nickname, {
      method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'PATCH', 'Access-Control-Request-Headers': 'content-type' },
    });
    assert.equal(nicknamePreflight.status, 204);
    assert.ok(nicknamePreflight.headers.get('access-control-allow-methods').split(',').map(method => method.trim()).includes('PATCH'));
    assert.equal(nicknamePreflight.headers.get('access-control-allow-headers'), 'content-type');
    const blocked = await get(live, { headers: { Origin: 'https://untrusted.example' } });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.headers.get('access-control-allow-origin'), null);
    assert.equal((await blocked.json()).error.code, 'ORIGIN_NOT_ALLOWED');
    const conflicting = createApp({ ...config, port: Number(new URL(address).port) });
    try { await assert.rejects(conflicting.start(), { code: 'EADDRINUSE' }); }
    finally { await conflicting.close(); }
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

  await t.test('guest bootstrap and concurrent creation are idempotent, with secure cookie and stored session hash', async () => {
    guestA = new CookieJar(address);
    const initial = await guestA.request(AUTH_PATHS.session);
    assert.equal(initial.status, 200);
    assert.deepEqual(await initial.json(), { player: null });
    assert.equal(initial.headers.get('cache-control'), 'no-store');
    assert.match(initial.headers.getSetCookie().join('\n'), /HttpOnly/i);
    assert.match(initial.headers.getSetCookie().join('\n'), /SameSite=Lax/i);
    originalBootstrap = guestA.cookieHeader;
    assert.ok(originalBootstrap.includes(BOOTSTRAP_COOKIE));
    const blocked = await fetch(address + AUTH_PATHS.guest, { method: 'POST', headers: { Cookie: originalBootstrap } });
    assert.equal(blocked.status, 403);
    const [first, second] = await Promise.all([1, 2].map(() => fetch(address + AUTH_PATHS.guest, {
      method: 'POST', headers: { Origin: origin, Cookie: originalBootstrap },
    })));
    assert.equal(first.status, 200); assert.equal(second.status, 200);
    const a = await first.json(); const b = await second.json();
    assert.equal(a.player.id, b.player.id); assert.equal(a.player.nickname, null);
    assert.deepEqual(Object.keys(a.player).sort(), ['createdAt', 'id', 'kind', 'nickname', 'onboardingComplete', 'tutorialStep']);
    guestA.accept(first); profileA = a.player;
    const sessionCookie = first.headers.getSetCookie().find(value => value.startsWith(`${SESSION_COOKIE}=`));
    assert.match(sessionCookie, /HttpOnly/i); assert.match(sessionCookie, /SameSite=Lax/i); assert.match(sessionCookie, /Path=\//i);
    assert.ok(!guestA.cookies.has(BOOTSTRAP_COOKIE));
    const { User, Session } = backend.database.models;
    assert.equal(await User.countDocuments({}), 1);
    assert.equal(await Session.countDocuments({}), 1);
    const raw = guestA.cookies.get(SESSION_COOKIE);
    const stored = await Session.findOne({ userId: profileA.id }).select('+tokenHash').lean();
    assert.equal(stored.tokenHash, createHash('sha256').update(raw).digest('hex'));
    assert.notEqual(stored.tokenHash, raw);
    const repeated = await guestA.request(AUTH_PATHS.guest, { method: 'POST' });
    assert.equal((await repeated.json()).player.id, profileA.id);
    const refresh = await guestA.request(AUTH_PATHS.session);
    assert.equal((await refresh.json()).player.id, profileA.id);
    const profile = await guestA.request(AUTH_PATHS.profile);
    assert.deepEqual((await profile.json()).player, profileA);
    const unprotected = await new CookieJar(address).request(AUTH_PATHS.profile);
    assert.equal(unprotected.status, 401);
    assert.equal((await unprotected.json()).error.code, 'UNAUTHENTICATED');
    assert.equal(await User.countDocuments({}), 1);
    assert.equal(profileA.onboardingComplete, false);
    const noNickname = await guestA.request(INVENTORY_PATHS.starterPack, { method: 'POST', body: {} });
    assert.equal(noNickname.status, 409);
    assert.equal((await noNickname.json()).error.code, 'NICKNAME_REQUIRED');
    assert.equal(await backend.database.models.Inventory.countDocuments({ userId: profileA.id }), 0);
  });

  await t.test('nickname validation, duplicate prevention across guests, and profile persistence', async () => {
    for (const payload of [{ nickname: '' }, { nickname: '!bad' }, { nickname: 'longer-than-sixteen' }, { nickname: 'ok', extra: true }]) {
      const invalid = await guestA.request(AUTH_PATHS.nickname, { method: 'PATCH', body: payload });
      assert.equal(invalid.status, 400);
    }
    const saved = await guestA.request(AUTH_PATHS.nickname, { method: 'PATCH', body: { nickname: '  GolferOne  ' } });
    assert.equal(saved.status, 200);
    profileA = (await saved.json()).player;
    assert.equal(profileA.nickname, 'GolferOne');
    assert.equal((await (await guestA.request(AUTH_PATHS.session)).json()).player.nickname, 'GolferOne');
    guestB = new CookieJar(address);
    await (await guestB.request(AUTH_PATHS.session)).json();
    const second = await guestB.request(AUTH_PATHS.guest, { method: 'POST' });
    profileB = (await second.json()).player;
    assert.notEqual(profileA.id, profileB.id);
    const duplicate = await guestB.request(AUTH_PATHS.nickname, { method: 'PATCH', body: { nickname: 'golferone' } });
    assert.equal(duplicate.status, 409);
    assert.equal((await duplicate.json()).error.code, 'NICKNAME_TAKEN');
    const thai = await guestB.request(AUTH_PATHS.nickname, { method: 'PATCH', body: { nickname: 'กอล์ฟ01' } });
    assert.equal(thai.status, 200);
    profileB = (await thai.json()).player;
    assert.equal(profileB.nickname, 'กอล์ฟ01');
    assert.equal((await backend.database.models.User.findById(profileB.id)).displayName, 'กอล์ฟ01');
    assert.equal((await (await guestB.request(AUTH_PATHS.profile)).json()).player.id, profileB.id);
  });

  await t.test('server starter catalog resolves the existing ROI and full-size Lagoon asset IDs', async () => {
    const { Character, Item } = backend.database.models;
    const golfer = GOLFERS.find(entry => entry.id === STARTER_PACK.character.characterKey);
    assert.equal(golfer.url, STARTER_PACK.character.assetKey);
    assert.equal(FULL_SIZE_CLUB_SET.id, STARTER_PACK.clubSet.clubSetId);
    assert.equal(FULL_SIZE_CLUB_SET.clubs.length, 14);
    assert.ok(FULL_SIZE_CLUB_SET.clubs.every(club => CLUB_VISUALS[club.visualId].name.startsWith('Lagoon')));
    await access(new URL('../../public' + golfer.url, import.meta.url));
    for (const visual of Object.values(CLUB_VISUALS)) await access(new URL('../../public' + visual.url, import.meta.url));
    const roi = await Character.findOne({ characterKey: STARTER_PACK.character.characterKey });
    const roiItem = await Item.findOne({ itemKey: STARTER_PACK.character.itemKey });
    const lagoon = await Item.findOne({ itemKey: STARTER_PACK.clubSet.itemKey });
    assert.equal(roi.assetKey, golfer.url);
    assert.equal(String(roiItem.characterId), String(roi._id));
    assert.equal(lagoon.clubSetId, FULL_SIZE_CLUB_SET.id);
    assert.equal(await Character.countDocuments(), 1);
    assert.equal(await Item.countDocuments(), 2);
  });

  await t.test('authenticated starter grants converge under concurrent requests without arbitrary items or user IDs', async () => {
    const { User, Inventory } = backend.database.models;
    const initial = await guestA.request(INVENTORY_PATHS.playerInventory);
    assert.deepEqual((await initial.json()).items, []);
    const anonymous = new CookieJar(address);
    assert.equal((await anonymous.request(INVENTORY_PATHS.playerInventory)).status, 401);
    assert.equal((await anonymous.request(INVENTORY_PATHS.starterPack, { method: 'POST', body: {} })).status, 401);
    for (const body of [{ userId: profileB.id }, { items: ['arbitrary-item'] }, { quantity: 10 }]) {
      assert.equal((await guestA.request(INVENTORY_PATHS.starterPack, { method: 'POST', body })).status, 400);
    }
    assert.equal((await guestA.request(INVENTORY_PATHS.playerInventory + '?userId=' + profileB.id)).status, 400);
    const wrongOrigin = await fetch(address + INVENTORY_PATHS.starterPack, {
      method: 'POST', headers: { Origin: 'https://untrusted.example', Cookie: guestA.cookieHeader, 'Content-Type': 'application/json' }, body: '{}',
    });
    assert.equal(wrongOrigin.status, 403);

    const responses = await Promise.all(Array.from({ length: 6 }, () => guestA.request(INVENTORY_PATHS.starterPack, { method: 'POST', body: {} })));
    const snapshots = [];
    for (const response of responses) {
      assert.equal(response.status, 200);
      snapshots.push(await response.json());
    }
    const snapshot = snapshots[0];
    assert.ok(snapshots.every(result => JSON.stringify(result) === JSON.stringify(snapshot)));
    assert.equal(snapshot.player.id, profileA.id);
    assert.equal(snapshot.player.onboardingComplete, true);
    assert.deepEqual(snapshot.items.map(item => item.itemKey).sort(), [STARTER_PACK.character.itemKey, STARTER_PACK.clubSet.itemKey].sort());
    assert.ok(snapshot.items.every(item => item.quantity === 1));
    const actual = await User.findById(profileA.id).lean();
    assert.ok(actual.onboardingCompletedAt);
    assert.equal(snapshot.equipped.characterId, String(actual.selectedCharacterId));
    assert.equal(snapshot.equipped.clubSetItemId, String(actual.selectedClubSetItemId));
    assert.equal(snapshot.equipped.characterKey, STARTER_PACK.character.characterKey);
    assert.equal(snapshot.equipped.clubSetId, STARTER_PACK.clubSet.clubSetId);
    const owned = await Inventory.find({ userId: profileA.id }).lean();
    assert.equal(owned.length, 2);
    assert.equal(await Inventory.countDocuments({ userId: profileB.id }), 0);
    const repeated = await guestA.request(INVENTORY_PATHS.starterPack, { method: 'POST', body: {} });
    assert.deepEqual(await repeated.json(), snapshot);
    assert.equal((await User.findById(profileA.id)).onboardingCompletedAt.getTime(), actual.onboardingCompletedAt.getTime());
    assert.deepEqual(await (await guestA.request(INVENTORY_PATHS.playerInventory)).json(), snapshot);
    profileA = snapshot.player;
  });

  await t.test('partial grant survives a failed second write and resumes without duplicates after refresh', async () => {
    const { User, Inventory } = backend.database.models;
    const original = Inventory.updateOne;
    let writes = 0;
    Inventory.updateOne = function(...args) {
      writes++;
      if (writes === 2) throw new Error('Test fixture: interrupted grant');
      return original.apply(this, args);
    };
    try {
      const failed = await guestB.request(INVENTORY_PATHS.starterPack, { method: 'POST', body: {} });
      assert.equal(failed.status, 500);
    } finally {
      Inventory.updateOne = original;
    }
    assert.equal(await Inventory.countDocuments({ userId: profileB.id }), 1);
    const partial = await (await guestB.request(INVENTORY_PATHS.playerInventory)).json();
    assert.equal(partial.player.onboardingComplete, false);
    assert.equal(partial.items.length, 1);
    assert.equal(partial.equipped.characterId, null);
    assert.equal(partial.equipped.clubSetItemId, null);
    assert.equal((await User.findById(profileB.id)).onboardingCompletedAt, undefined);
    const refreshed = await (await guestB.request(AUTH_PATHS.session)).json();
    assert.equal(refreshed.player.id, profileB.id);
    assert.equal(refreshed.player.onboardingComplete, false);
    const resumed = await guestB.request(INVENTORY_PATHS.starterPack, { method: 'POST', body: {} });
    assert.equal(resumed.status, 200);
    const result = await resumed.json();
    assert.equal(result.player.onboardingComplete, true);
    assert.equal(result.items.length, 2);
    assert.ok(result.items.every(item => item.quantity === 1));
    assert.equal(result.equipped.characterKey, STARTER_PACK.character.characterKey);
    assert.equal(result.equipped.clubSetId, STARTER_PACK.clubSet.clubSetId);
    assert.equal(await Inventory.countDocuments({ userId: profileA.id }), 2);
    assert.equal(await Inventory.countDocuments({ userId: profileB.id }), 2);
    assert.equal(await Inventory.countDocuments(), 4);
    profileB = result.player;
  });

  const lesson = (jar, playerId, step) => jar.request(INVENTORY_PATHS.tutorial, { method: 'POST', body: { playerId, step } });
  async function graduate(jar) {
    const { player } = await (await jar.request(AUTH_PATHS.session)).json();
    for (let step = player.tutorialStep; step < TUTORIAL_STEPS.length; step++) {
      assert.equal((await lesson(jar, player.id, step)).status, 200);
    }
  }

  await t.test('real lobby presence, room creation, atomic join, reconnect, host transfer and empty-room closure', async () => {
    const clients = [];
    const snapshot = async jar => {
      const response = await jar.request(LOBBY_PATHS.state);
      assert.equal(response.status, 200);
      return response.json();
    };
    const create = (jar, options = {}) => jar.request(LOBBY_PATHS.create, { method: 'POST', body: {
      name: 'LAN Tournament', mode: 'tournament', maxPlayers: 2,
      holeIds: ['azure_4', 'hole_01', 'practice_2'], durationMinutes: 30, visibility: 'public', ...options,
    } });
    const join = (jar, code, body = {}) => jar.request(LOBBY_PATHS.join.replace(':roomCode', code), { method: 'POST', body });
    const leave = jar => jar.request(LOBBY_PATHS.leave, { method: 'POST', body: {} });
    const subscribe = async jar => {
      const socket = io(address, { autoConnect: false, reconnection: false, extraHeaders: { Origin: origin, Cookie: jar.cookieHeader } });
      clients.push(socket);
      await openSocket(socket);
      const ack = await socket.timeout(5000).emitWithAck(SOCKET_EVENTS.lobbySubscribe);
      assert.equal(ack.ok, true);
      return socket;
    };
    const newGuest = async nickname => {
      const jar = new CookieJar(address);
      await (await jar.request(AUTH_PATHS.session)).json();
      const logged = await jar.request(AUTH_PATHS.guest, { method: 'POST' });
      assert.equal(logged.status, 200);
      const named = await jar.request(AUTH_PATHS.nickname, { method: 'PATCH', body: { nickname } });
      assert.equal(named.status, 200);
      assert.equal((await jar.request(INVENTORY_PATHS.starterPack, { method: 'POST', body: {} })).status, 200);
      await graduate(jar);
      return jar;
    };
    let guestC, guestD, guestE;
    try {
      assert.equal((await create(guestA)).status, 403);
      assert.equal((await lesson(guestA, profileA.id, 2)).status, 403);
      assert.equal((await lesson(guestA, profileB.id, 0)).status, 401);
      await Promise.all([lesson(guestA, profileA.id, 0), lesson(guestA, profileA.id, 0)]);
      assert.equal((await (await guestA.request(AUTH_PATHS.session)).json()).player.tutorialStep, 1);
      assert.equal((await (await guestB.request(AUTH_PATHS.session)).json()).player.tutorialStep, 0);
      await graduate(guestA);
      profileA.tutorialStep = TUTORIAL_STEPS.length;
      assert.equal((await join(guestB, "123456")).status, 403);
      await graduate(guestB);
      profileB.tutorialStep = TUTORIAL_STEPS.length;
      guestC = await newGuest('RoomGuestC');
      guestD = await newGuest('RoomGuestD');
      guestE = await newGuest('RoomGuestE');
      const a = await subscribe(guestA);
      const b = await subscribe(guestB);
      const aTab = await subscribe(guestA);
      assert.equal((await snapshot(guestA)).onlinePlayers, 2);
      aTab.disconnect();
      assert.equal((await snapshot(guestB)).onlinePlayers, 2);
      const anonymous = new CookieJar(address);
      assert.equal((await anonymous.request(LOBBY_PATHS.state)).status, 401);
      assert.equal((await create(anonymous)).status, 401);
      const unfinished = new CookieJar(address);
      await (await unfinished.request(AUTH_PATHS.session)).json();
      await (await unfinished.request(AUTH_PATHS.guest, { method: 'POST' })).json();
      assert.equal((await create(unfinished)).status, 403);
      for (const invalid of [
        { mode: 'versus' }, { maxPlayers: 3 }, { holeIds: ['hole_01', 'hole_01', 'practice_2'] },
        { holeIds: ['a', 'b', 'c'] }, { durationMinutes: 0 }, { name: ' ' }, { userId: profileB.id },
        { visibility: 'private', password: 'bad' }, { password: 'unexpected' },
      ]) assert.equal((await create(guestA, invalid)).status, 400);
      const onCreate = socketEvent(b, SOCKET_EVENTS.lobbyChanged);
      const created = await create(guestA);
      assert.equal(created.status, 200);
      const firstRoom = (await created.json()).currentRoom;
      await onCreate;
      assert.equal(firstRoom.ownerId, profileA.id);
      assert.deepEqual(firstRoom.orderedHoles.map(hole => hole.holeId), ['azure_4', 'hole_01', 'practice_2']);
      assert.equal((await snapshot(guestB)).rooms[0].roomCode, firstRoom.roomCode);
      await backend.database.models.Room.updateOne({ roomCode: firstRoom.roomCode }, { $set: { status: 'in_progress' } });
      const started = await join(guestB, firstRoom.roomCode);
      assert.equal(started.status, 409);
      assert.equal((await started.json()).error.code, 'ROOM_NOT_WAITING');
      await backend.database.models.Room.updateOne({ roomCode: firstRoom.roomCode }, { $set: { status: 'waiting' } });
      const onJoin = socketEvent(a, SOCKET_EVENTS.lobbyChanged);
      const joined = await join(guestB, firstRoom.roomCode);
      assert.equal(joined.status, 200);
      await onJoin;
      const roomA = (await snapshot(guestA)).currentRoom;
      const roomB = (await snapshot(guestB)).currentRoom;
      assert.deepEqual(roomA, roomB);
      assert.equal(roomA.members.length, 2);
      assert.equal((await join(guestB, firstRoom.roomCode)).status, 200);
      assert.equal((await join(guestC, firstRoom.roomCode)).status, 409);
      assert.equal((await create(guestB)).status, 409);
      const disconnected = socketEvent(b, SOCKET_EVENTS.lobbyChanged);
      a.disconnect();
      await disconnected;
      assert.equal((await snapshot(guestB)).currentRoom.members.find(member => member.userId === profileA.id).online, false);
      const resumed = await subscribe(guestA);
      assert.equal((await snapshot(guestA)).currentRoom.roomCode, firstRoom.roomCode);
      assert.equal((await snapshot(guestB)).currentRoom.members.find(member => member.userId === profileA.id).online, true);
      const onLeave = socketEvent(b, SOCKET_EVENTS.lobbyChanged);
      assert.equal((await leave(guestA)).status, 200);
      await onLeave;
      assert.equal((await snapshot(guestB)).currentRoom.ownerId, profileB.id);
      assert.equal((await snapshot(guestB)).currentRoom.members.length, 1);
      assert.equal((await leave(guestB)).status, 200);
      assert.equal((await snapshot(guestA)).rooms.length, 0);
      const closed = await backend.database.models.Room.findOne({ roomCode: firstRoom.roomCode }).lean();
      assert.equal(closed.status, 'closed');
      assert.equal(closed.members.length, 0);
      assert.equal(resumed.connected, true);

      const privateRoom = (await (await create(guestA, { visibility: 'private', password: 'LANpass', name: 'Private Tournament' })).json()).currentRoom;
      const roomDoc = await backend.database.models.Room.findOne({ roomCode: privateRoom.roomCode }).select('+passwordHash').lean();
      assert.ok(roomDoc.passwordHash && !roomDoc.passwordHash.includes('LANpass'));
      assert.equal(JSON.stringify(await snapshot(guestB)).includes('passwordHash'), false);
      const wrong = await join(guestB, privateRoom.roomCode, { password: 'wrong' });
      assert.equal(wrong.status, 403);
      assert.equal((await wrong.json()).error.code, 'ROOM_PASSWORD_INVALID');
      const race = await Promise.all([guestB, guestC, guestD].map(jar => join(jar, privateRoom.roomCode, { password: 'LANpass' })));
      assert.equal(race.filter(response => response.status === 200).length, 1);
      assert.equal(race.filter(response => response.status === 409).length, 2);
      assert.equal((await snapshot(guestA)).currentRoom.members.length, 2);
      const winner = [guestB, guestC, guestD][race.findIndex(response => response.status === 200)];
      await leave(winner); await leave(guestA);

      const roomOne = (await (await create(guestC)).json()).currentRoom;
      const roomTwo = (await (await create(guestD)).json()).currentRoom;
      const doubleJoin = await Promise.all([join(guestE, roomOne.roomCode), join(guestE, roomTwo.roomCode)]);
      assert.equal(doubleJoin.filter(result => result.status === 200).length, 1);
      assert.equal(doubleJoin.filter(result => result.status === 409).length, 1);
      const e = (await snapshot(guestE)).currentRoom;
      assert.ok(e);
      assert.equal(await backend.database.models.Room.countDocuments({ status: 'waiting', 'members.userId': e.members.find(member => member.nickname === 'RoomGuestE').userId }), 1);
      await leave(guestE); await leave(guestC); await leave(guestD);
      assert.equal((await snapshot(guestA)).rooms.length, 0);
      assert.ok((await backend.database.models.Room.collection.indexes()).some(index => index.unique && index.key['members.userId'] === 1));
    } finally {
      for (const socket of clients) socket.disconnect();
      for (const jar of [guestA, guestB, guestC, guestD, guestE].filter(Boolean)) await leave(jar).catch(() => {});
    }
  });

  await t.test('expired reconnect reservation transfers the host and closes an abandoned room', async () => {
    const shortBackend = createApp({ ...config, roomReconnectGraceMs: 1000 });
    const url = await shortBackend.start();
    const clients = [];
    const aJar = new CookieJar(url); aJar.cookies = new Map(guestA.cookies);
    const bJar = new CookieJar(url); bJar.cookies = new Map(guestB.cookies);
    async function subscribe(jar) {
      const socket = io(url, { autoConnect: false, reconnection: false, extraHeaders: { Origin: origin, Cookie: jar.cookieHeader } });
      clients.push(socket);
      await openSocket(socket);
      assert.ok((await socket.timeout(5000).emitWithAck(SOCKET_EVENTS.lobbySubscribe)).ok);
      return socket;
    }
    try {
      await until(async () => (await fetch(url + ready)).status === 200, 'short grace backend ready');
      const a = await subscribe(aJar), b = await subscribe(bJar);
      const created = await aJar.request(LOBBY_PATHS.create, { method: 'POST', body: {
        name: 'Grace test', mode: 'tournament', maxPlayers: 2, holeIds: ['hole_01', 'practice_2', 'practice_3'],
        durationMinutes: 10, visibility: 'public',
      } });
      assert.equal(created.status, 200);
      const code = (await created.json()).currentRoom.roomCode;
      const joined = await bJar.request(LOBBY_PATHS.join.replace(':roomCode', code), { method: 'POST', body: {} });
      assert.equal(joined.status, 200);
      a.disconnect();
      await until(async () => {
        const state = await (await bJar.request(LOBBY_PATHS.state)).json();
        return state.currentRoom?.ownerId === profileB.id && state.currentRoom.members.length === 1;
      }, 'grace expiry transfers host', 5000);
      b.disconnect();
      await until(async () => (await backend.database.models.Room.findOne({ roomCode: code })).status === 'closed', 'grace expiry closes abandoned room', 6000);
    } finally {
      for (const socket of clients) socket.disconnect();
      await shortBackend.close();
    }
  });

  await t.test('authoritative Ready, host settings, atomic Start and shared Match initialization', async () => {
    const socketsLocal = [];
    const roomPath = (path, code) => path.replace(':roomCode', code);
    const matchPath = (path, id) => path.replace(':matchId', id);
    const call = (jar, path, body = {}, method = 'POST') => jar.request(path, { method, body });
    const lobby = async jar => (await (await jar.request(LOBBY_PATHS.state)).json());
    const configRoom = { name: 'Match Start Tournament', mode: 'tournament', maxPlayers: 4,
      holeIds: ['azure_4', 'hole_01', 'practice_2'], durationMinutes: 25, visibility: 'public' };
    const guestC = new CookieJar(address);
    await (await guestC.request(AUTH_PATHS.session)).json();
    await (await guestC.request(AUTH_PATHS.guest, { method: 'POST' })).json();
    await (await call(guestC, AUTH_PATHS.nickname, { nickname: 'MatchObserver' }, 'PATCH')).json();
    assert.equal((await call(guestC, INVENTORY_PATHS.starterPack)).status, 200);
    await graduate(guestC);
    async function subscribe(jar) {
      const socket = io(address, { autoConnect: false, reconnection: false, extraHeaders: { Origin: origin, Cookie: jar.cookieHeader } });
      socketsLocal.push(socket); await openSocket(socket);
      assert.ok((await socket.timeout(5000).emitWithAck(SOCKET_EVENTS.lobbySubscribe)).ok);
      return socket;
    }
    try {
      const a = await subscribe(guestA), b = await subscribe(guestB);
      await subscribe(guestC);
      const created = await call(guestA, LOBBY_PATHS.create, configRoom);
      assert.equal(created.status, 200);
      const code = (await created.json()).currentRoom.roomCode;
      const startPath = roomPath(LOBBY_PATHS.start, code), readyPath = roomPath(LOBBY_PATHS.ready, code), settingsPath = roomPath(LOBBY_PATHS.settings, code);
      assert.equal((await call(guestA, startPath)).status, 409);
      assert.equal((await call(guestC, readyPath, { ready: true })).status, 403);
      assert.equal((await call(guestB, roomPath(LOBBY_PATHS.join, code))).status, 200);
      assert.equal((await call(guestB, startPath)).status, 403);
      assert.equal((await call(guestA, startPath)).status, 409);
      const readyEvent = socketEvent(a, SOCKET_EVENTS.lobbyChanged);
      assert.equal((await call(guestB, readyPath, { ready: true })).status, 200);
      await readyEvent;
      assert.equal((await lobby(guestA)).currentRoom.members.find(member => member.userId === profileB.id).ready, true);
      assert.equal((await lobby(guestA)).currentRoom.canStart, true);
      assert.equal((await call(guestB, readyPath, { ready: false })).status, 200);
      assert.equal((await call(guestA, startPath)).status, 409);
      assert.equal((await call(guestB, readyPath, { ready: true })).status, 200);
      assert.equal((await call(guestB, settingsPath, configRoom, 'PATCH')).status, 403);
      const edited = await call(guestA, settingsPath, { ...configRoom, durationMinutes: 30 }, 'PATCH');
      assert.equal(edited.status, 200);
      assert.equal((await edited.json()).currentRoom.members.find(member => member.userId === profileB.id).ready, false);
      assert.equal((await call(guestB, readyPath, { ready: true, userId: profileA.id })).status, 400);
      assert.equal((await call(guestB, readyPath, { ready: true })).status, 200);
      // Race a third player against Start: either Join is excluded by the lock,
      // or the revision changes and the Host must reconsider the new member.
      const startEventA = socketEvent(a, SOCKET_EVENTS.matchStarted);
      const startEventB = socketEvent(b, SOCKET_EVENTS.matchStarted);
      const race = await Promise.all([call(guestA, startPath), call(guestC, roomPath(LOBBY_PATHS.join, code))]);
      if (race[1].status === 200) {
        assert.equal(race[0].status, 409);
        assert.equal((await call(guestC, LOBBY_PATHS.leave)).status, 200);
      } else assert.equal(race[1].status, 409);
      const starts = await Promise.all(Array.from({ length: 4 }, () => call(guestA, startPath)));
      assert.ok(starts.every(response => response.status === 200));
      const matches = await Promise.all(starts.map(response => response.json()));
      const match = matches[0];
      assert.ok(matches.every(value => value.matchId === match.matchId && value.seed === match.seed));
      assert.equal((await startEventA)[0].matchId, match.matchId);
      assert.equal((await startEventB)[0].matchId, match.matchId);
      assert.equal(match.status, 'loading');
      assert.equal(match.participants.length, 2);
      assert.deepEqual(match.orderedHoles.map(hole => hole.holeId), ['azure_4', 'hole_01', 'practice_2']);
      assert.equal(match.winds.length, 3);
      assert.equal(Date.parse(match.deadlineAt) - Date.parse(match.scheduledStartAt), 1800000);
      assert.equal(match.participants.every(member => member.characterKey === 'roi' && member.clubSetId === 'full-size-flight-v1' && !member.loaded), true);
      const actual = await backend.database.models.Match.findById(match.matchId).lean();
      assert.equal(await backend.database.models.Match.countDocuments({ roomId: actual.roomId }), 1);
      assert.equal(actual.participants.length, 2);
      assert.equal((await backend.database.models.Room.findById(actual.roomId)).status, 'in_progress');
      assert.equal((await call(guestC, roomPath(LOBBY_PATHS.join, code))).status, 409);
      assert.equal((await call(guestB, startPath)).status, 403);
      assert.equal((await call(guestB, readyPath, { ready: false })).status, 409);
      const path = matchPath(MATCH_PATHS.state, match.matchId);
      const loadedPath = matchPath(MATCH_PATHS.loaded, match.matchId);
      assert.deepEqual(await (await guestA.request(path)).json(), await (await guestB.request(path)).json());
      assert.equal((await guestC.request(path)).status, 404);
      assert.equal((await call(guestC, loadedPath)).status, 404);
      const aLoaded = await call(guestA, loadedPath);
      assert.equal(aLoaded.status, 200);
      assert.equal((await aLoaded.json()).status, 'loading');
      assert.equal((await call(guestA, loadedPath)).status, 200);
      const bLoaded = await call(guestB, loadedPath);
      assert.equal(bLoaded.status, 200);
      const ready = await bLoaded.json();
      assert.equal(ready.status, 'ready');
      assert.ok(ready.participants.every(member => member.loaded));
      assert.deepEqual(await (await guestA.request(path)).json(), await (await guestB.request(path)).json());
      assert.equal((await call(guestA, LOBBY_PATHS.leave)).status, 200);
      const waiting = (await lobby(guestB)).currentRoom;
      assert.equal(waiting.status, 'waiting');
      assert.equal(waiting.ownerId, profileB.id);
      assert.equal(waiting.matchId, null);
      assert.equal((await (await guestB.request(path)).json()).status, 'cancelled');
      assert.equal((await call(guestB, LOBBY_PATHS.leave)).status, 200);
    } finally {
      for (const socket of socketsLocal) socket.disconnect();
      for (const jar of [guestA, guestB, guestC]) await call(jar, LOBBY_PATHS.leave).catch(() => {});
    }
  });

  let playedMatchId;
  await t.test('two simultaneous players complete three real physics holes, with independent checkpoints and results', async () => {
    const call = (jar, path, body = {}) => jar.request(path, { method: 'POST', body });
    const roomPath = (path, code) => path.replace(':roomCode', code);
    const sockets = [];
    async function subscribe(jar) {
      const socket = io(address, { autoConnect: false, reconnection: false, extraHeaders: { Origin: origin, Cookie: jar.cookieHeader } });
      sockets.push(socket);
      await openSocket(socket);
      assert.ok((await socket.timeout(5000).emitWithAck(SOCKET_EVENTS.lobbySubscribe)).ok);
      return socket;
    }
    try {
      const aSocket = await subscribe(guestA), bSocket = await subscribe(guestB);
      const created = await call(guestA, LOBBY_PATHS.create, { name: 'Three hole Tournament', mode: 'tournament', maxPlayers: 2,
        holeIds: ['practice_2', 'azure_6', 'celestial_10'], durationMinutes: 25, visibility: 'public' });
      assert.equal(created.status, 200);
      const code = (await created.json()).currentRoom.roomCode;
      assert.equal((await call(guestB, roomPath(LOBBY_PATHS.join, code))).status, 200);
      assert.equal((await call(guestB, roomPath(LOBBY_PATHS.ready, code), { ready: true })).status, 200);
      const started = await call(guestA, roomPath(LOBBY_PATHS.start, code));
      assert.equal(started.status, 200);
      const match = await started.json();
      playedMatchId = match.matchId;
      const path = key => MATCH_PATHS[key].replace(':matchId', match.matchId);
      assert.equal((await guestA.request(path('game'))).status, 409);
      await call(guestA, path('loaded'));
      await call(guestB, path('loaded'));
      async function read(jar) {
        const response = await jar.request(path('game'));
        assert.equal(response.status, 200, await response.clone().text());
        return response.json();
      }
      await until(async () => (await guestA.request(path('game'))).status === 200, 'shared synchronized start', 12000);
      let a = await read(guestA), b = await read(guestB);
      assert.equal(a.match.matchId, b.match.matchId);
      assert.deepEqual(a.match.winds, b.match.winds);
      assert.notEqual(a.self.userId, b.self.userId);
      assert.deepEqual(a.self.checkpoint, b.self.checkpoint);
      assert.equal((await fetch(address + path('game'), { headers: { Origin: origin } })).status, 401);
      assert.equal((await call(guestA, path('action'), { requestId: randomUUID(), revision: 0, type: 'next' })).status, 400);
      function command(state) {
        const i = state.self.currentHoleIndex;
        return chooseShot(state.match.orderedHoles[i], state.match.winds[i], state.self.checkpoint);
      }
      async function action(jar, state, type, shot) {
        const response = await call(jar, path('action'), { requestId: randomUUID(), revision: state.self.revision, type, ...(shot ? { command: shot } : {}) });
        assert.equal(response.status, 200, await response.clone().text());
        return response.json();
      }
      const shot = command(a);
      // Independently step the same existing gameplay engine for exact physics parity.
      const reference = a.match.orderedHoles[0], wind = a.match.winds[0];
      const offline = new GolfGame(tournamentHoleConfig(reference, wind));
      restoreCheckpoint(offline, a.self.checkpoint);
      assert.ok(offline.executeShot(shot));
      for (let ticks = 0; ticks < 20000 && (offline.ball.moving || offline.hazardRules.pending || offline.shot.state === 'BALL_MOVING'); ticks++) offline.advance(offline.config.fixedStep);
      const expected = captureCheckpoint(offline);
      const request = { requestId: randomUUID(), revision: 0, type: 'shot', command: shot };
      const invalidation = socketEvent(bSocket, SOCKET_EVENTS.lobbyChanged);
      const duplicate = await Promise.all([call(guestA, path('action'), request), call(guestA, path('action'), request)]);
      assert.deepEqual(duplicate.map(response => response.status), [200, 200]);
      await invalidation;
      a = await read(guestA);
      assert.equal(a.self.revision, 1);
      assert.deepEqual(a.self.checkpoint.ball, JSON.parse(JSON.stringify(expected.ball)));
      assert.equal(a.self.checkpoint.shot.strokes, expected.shot.strokes);
      b = await read(guestB);
      assert.equal(b.self.revision, 0);
      assert.equal(b.self.checkpoint.shot.strokes, 0);
      assert.equal((await call(guestA, path('action'), { ...request, requestId: randomUUID() })).status, 409);
      assert.equal((await call(guestB, path('action'), { ...request, userId: a.self.userId })).status, 400);
      async function finishHole(jar, current) {
        for (let attempts = 0; attempts < 12 && !current.self.checkpoint.ball.holed; attempts++) {
          current = await action(jar, current, 'shot', command(current));
        }
        assert.ok(current.self.checkpoint.ball.holed, 'Real simulation must hole the ball');
        return current;
      }
      a = await finishHole(guestA, a);
      a = await action(guestA, a, 'next');
      assert.equal(a.self.currentHoleIndex, 1);
      assert.equal((await read(guestB)).self.currentHoleIndex, 0);
      bSocket.disconnect();
      await until(async () => !(await read(guestA)).leaderboard.find(row => row.userId === b.self.userId).online, 'player B offline');
      await subscribe(guestB);
      assert.deepEqual((await read(guestB)).self, b.self);
      b = await finishHole(guestB, b);
      b = await action(guestB, b, 'next');
      for (let index = 1; index < 3; index++) {
        [a, b] = await Promise.all([finishHole(guestA, a), finishHole(guestB, b)]);
        if (index < 2) [a, b] = await Promise.all([action(guestA, a, 'next'), action(guestB, b, 'next')]);
      }
      [a, b] = await Promise.all([read(guestA), read(guestB)]);
      assert.equal(a.match.status, 'completed');
      assert.deepEqual(a.leaderboard, b.leaderboard);
      assert.ok(a.leaderboard.every(row => row.status === 'completed' && row.holesCompleted === 3));
      const records = await backend.database.models.MatchResult.find({ matchId: match.matchId }).lean();
      assert.equal(records.length, 2);
      assert.ok(records.every(row => row.holes.length === 3 && row.status === 'completed' && row.checkpoint.ball.holed));
      assert.equal((await backend.database.models.Room.findOne({ roomCode: code })).status, 'closed');
      t.diagnostic(`MP06 ${match.matchId}: ${JSON.stringify(a.leaderboard.map(row => ({ nickname: row.nickname, holes: row.holes, totalScore: row.totalScore })))}`);
      aSocket.disconnect();
    } finally {
      for (const socket of sockets) socket.disconnect();
      for (const jar of [guestA, guestB]) await call(jar, LOBBY_PATHS.leave).catch(() => {});
    }
  });

  await t.test('active tournament leave and deadline settle unfinished holes without fabricating cup completions', async () => {
    const call = (jar, path, body = {}) => jar.request(path, { method: 'POST', body });
    const sockets = [];
    try {
      for (const jar of [guestA, guestB]) {
        const socket = io(address, { autoConnect: false, reconnection: false, extraHeaders: { Origin: origin, Cookie: jar.cookieHeader } });
        sockets.push(socket);
        await openSocket(socket);
        assert.ok((await socket.timeout(5000).emitWithAck(SOCKET_EVENTS.lobbySubscribe)).ok);
      }
      const created = await call(guestA, LOBBY_PATHS.create, { name: 'Deadline Test', mode: 'tournament', maxPlayers: 2,
        holeIds: ['practice_2', 'azure_6', 'celestial_10'], durationMinutes: 25, visibility: 'public' });
      assert.equal(created.status, 200);
      const code = (await created.json()).currentRoom.roomCode;
      const roomPath = path => path.replace(':roomCode', code);
      assert.equal((await call(guestB, roomPath(LOBBY_PATHS.join))).status, 200);
      assert.equal((await call(guestB, roomPath(LOBBY_PATHS.ready), { ready: true })).status, 200);
      const response = await call(guestA, roomPath(LOBBY_PATHS.start));
      assert.equal(response.status, 200);
      const match = await response.json();
      const path = key => MATCH_PATHS[key].replace(':matchId', match.matchId);
      await call(guestA, path('loaded'));
      await call(guestB, path('loaded'));
      await until(async () => (await guestA.request(path('game'))).status === 200, 'tournament start', 12000);
      assert.equal((await call(guestA, LOBBY_PATHS.leave)).status, 200);
      const afterLeave = await (await guestB.request(path('game'))).json();
      assert.equal(afterLeave.match.status, 'in_progress');
      assert.equal(afterLeave.leaderboard.find(row => row.userId === profileA.id).status, 'disconnected');
      // Advance only the test fixture's server deadline; clients cannot change it.
      await backend.database.models.Match.updateOne({ _id: match.matchId }, { $set: { deadlineAt: new Date(Date.now() - 100) } });
      const terminal = await (await guestB.request(path('game'))).json();
      assert.equal(terminal.match.status, 'completed');
      assert.equal(terminal.self.status, 'timed_out');
      assert.ok(terminal.leaderboard.every(row => row.holesCompleted === 0 && row.totalScore === 15 && row.holes.every(hole => hole.completed === false)));
      assert.equal((await backend.database.models.Room.findOne({ roomCode: code })).status, 'closed');
      assert.equal((await call(guestB, path('action'), { requestId: randomUUID(), revision: terminal.self.revision, type: 'next' })).status, 409);
    } finally {
      for (const socket of sockets) socket.disconnect();
      for (const jar of [guestA, guestB]) await call(jar, LOBBY_PATHS.leave).catch(() => {});
    }
  });

  await t.test('interrupted Match insert is recovered from room lock; loading timeout resets Ready', async () => {
    const shortBackend = createApp({ ...config, roomReconnectGraceMs: 1000, matchLoadingTimeoutMs: 3000 });
    const url = await shortBackend.start();
    const socketsLocal = [];
    const aJar = new CookieJar(url); aJar.cookies = new Map(guestA.cookies);
    const bJar = new CookieJar(url); bJar.cookies = new Map(guestB.cookies);
    async function subscribe(jar) {
      const socket = io(url, { autoConnect: false, reconnection: false, extraHeaders: { Origin: origin, Cookie: jar.cookieHeader } });
      socketsLocal.push(socket); await openSocket(socket);
      assert.ok((await socket.timeout(5000).emitWithAck(SOCKET_EVENTS.lobbySubscribe)).ok);
    }
    try {
      await until(async () => (await fetch(url + ready)).status === 200, 'match timeout backend ready');
      await subscribe(aJar); await subscribe(bJar);
      const created = await aJar.request(LOBBY_PATHS.create, { method: 'POST', body: { name: 'Recovery', mode: 'tournament', maxPlayers: 2,
        holeIds: ['hole_01','practice_2','practice_3'], durationMinutes: 5, visibility: 'public' } });
      const code = (await created.json()).currentRoom.roomCode;
      assert.equal((await bJar.request(LOBBY_PATHS.join.replace(':roomCode', code), { method: 'POST', body: {} })).status, 200);
      assert.equal((await bJar.request(LOBBY_PATHS.ready.replace(':roomCode', code), { method: 'POST', body: { ready: true } })).status, 200);
      const model = shortBackend.database.models.Match, original = model.updateOne;
      let injected = true;
      model.updateOne = function(...args) {
        if (injected) { injected = false; throw new Error('test interruption after room lock'); }
        return original.apply(this, args);
      };
      try {
        const failed = await aJar.request(LOBBY_PATHS.start.replace(':roomCode', code), { method: 'POST', body: {} });
        assert.equal(failed.status, 500);
      } finally { model.updateOne = original; }
      const locked = await shortBackend.database.models.Room.findOne({ roomCode: code }).lean();
      assert.equal(locked.status, 'in_progress');
      assert.ok(locked.activeMatchId);
      const resume = await aJar.request(LOBBY_PATHS.start.replace(':roomCode', code), { method: 'POST', body: {} });
      assert.equal(resume.status, 200);
      const match = await resume.json();
      assert.equal(match.matchId, String(locked.activeMatchId));
      assert.equal(await model.countDocuments({ roomId: locked._id }), 1);
      assert.equal((await aJar.request(MATCH_PATHS.loaded.replace(':matchId', match.matchId), { method: 'POST', body: {} })).status, 200);
      await until(async () => {
        const room = await shortBackend.database.models.Room.findById(locked._id).lean();
        return room.status === 'waiting' && room.members.every(member => !member.ready);
      }, 'loading timeout reopens waiting room', 8000);
      assert.equal((await model.findById(match.matchId)).cancelReason, 'loading_timeout');
      assert.equal((await aJar.request(LOBBY_PATHS.leave, { method: 'POST', body: {} })).status, 200);
      assert.equal((await bJar.request(LOBBY_PATHS.leave, { method: 'POST', body: {} })).status, 200);
    } finally {
      for (const socket of socketsLocal) socket.disconnect();
      await shortBackend.close();
    }
  });

  await t.test('two simultaneous clients, adapter, acknowledgements, validation and reconnect', async () => {
    const a = createMultiplayerSocket(address);
    a.io.opts.extraHeaders = { Origin: origin, Cookie: guestA.cookieHeader };
    const b = io(address, { autoConnect: false, transports: ['websocket'], extraHeaders: { Origin: origin, Cookie: guestB.cookieHeader } });
    sockets.push(a, b);
    assert.equal(a.connected, false);
    const welcomed = await Promise.all([openSocket(a), openSocket(b)]);
    assert.deepEqual(welcomed.map(w => w.userId), [profileA.id, profileB.id]);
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
    const unauthenticated = io(address, { autoConnect: false, reconnection: false });
    sockets.push(unauthenticated);
    const unauthorized = socketEvent(unauthenticated, 'connect_error');
    unauthenticated.connect();
    assert.equal((await unauthorized)[0].data.code, 'UNAUTHENTICATED');
    assert.equal(unauthenticated.connected, false);
    const blocked = io(address, { autoConnect: false, reconnection: false, transports: ['websocket'], extraHeaders: { Origin: 'https://untrusted.example', Cookie: guestA.cookieHeader } });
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

  await t.test('logout revokes a session, disconnects its socket, and rejects an old bootstrap replay', async () => {
    // A separate guest preserves the two live foundation sockets for the shutdown test.
    const jar = new CookieJar(address);
    await (await jar.request(AUTH_PATHS.session)).json();
    const bootstrap = jar.cookieHeader;
    const login = await jar.request(AUTH_PATHS.guest, { method: 'POST' });
    const profile = (await login.json()).player;
    const cookieHeader = jar.cookieHeader;
    const client = io(address, { autoConnect: false, reconnection: false, extraHeaders: { Cookie: cookieHeader, Origin: origin } });
    sockets.push(client);
    assert.equal((await openSocket(client)).userId, profile.id);
    const disconnected = socketEvent(client, 'disconnect');
    const response = await jar.request(AUTH_PATHS.logout, { method: 'POST' });
    assert.equal(response.status, 204);
    assert.ok(!jar.cookies.has(SESSION_COOKIE));
    await disconnected;
    assert.ok((await backend.database.models.Session.findOne({ userId: profile.id })).revokedAt);
    const profileAfterLogout = await fetch(address + AUTH_PATHS.profile, { headers: { Cookie: cookieHeader, Origin: origin } });
    assert.equal(profileAfterLogout.status, 401);
    const replay = await fetch(address + AUTH_PATHS.guest, { method: 'POST', headers: { Cookie: bootstrap, Origin: origin } });
    assert.equal(replay.status, 409);
    assert.equal((await replay.json()).error.code, 'GUEST_BOOTSTRAP_REQUIRED');
    const reconnect = io(address, { autoConnect: false, reconnection: false, extraHeaders: { Cookie: cookieHeader, Origin: origin } });
    sockets.push(reconnect);
    const denied = socketEvent(reconnect, 'connect_error'); reconnect.connect();
    assert.equal((await denied)[0].data.code, 'UNAUTHENTICATED');
  });

  await t.test('session expiry invalidates protected HTTP, socket access and bootstrap reuse', async () => {
    const short = createApp({ ...config, sessionTtlSeconds: 3 });
    const url = await short.start();
    let client;
    try {
      await until(async () => (await fetch(url + ready)).status === 200, 'short-session backend ready');
      const jar = new CookieJar(url);
      await (await jar.request(AUTH_PATHS.session)).json();
      const bootstrap = jar.cookieHeader;
      const login = await jar.request(AUTH_PATHS.guest, { method: 'POST' });
      assert.equal(login.status, 200);
      const profile = (await login.json()).player;
      const cookieHeader = jar.cookieHeader;
      client = io(url, { reconnection: false, autoConnect: false, extraHeaders: { Cookie: cookieHeader, Origin: origin } });
      assert.equal((await openSocket(client)).userId, profile.id);
      const disconnected = socketEvent(client, 'disconnect', 6000);
      await disconnected;
      assert.equal((await fetch(url + AUTH_PATHS.profile, { headers: { Cookie: cookieHeader, Origin: origin } })).status, 401);
      const current = await jar.request(AUTH_PATHS.session);
      assert.equal((await current.json()).player, null);
      const replay = await fetch(url + AUTH_PATHS.guest, { method: 'POST', headers: { Cookie: bootstrap, Origin: origin } });
      assert.equal(replay.status, 409);
    } finally { client?.disconnect(); await short.close(); }
  });

  await t.test('rate limiting and production Secure cookie policy', async () => {
    const production = createApp({ ...config, nodeEnv: 'production' });
    const url = await production.start();
    try {
      await until(async () => (await fetch(url + ready)).status === 200, 'production policy backend ready');
      const jar = new CookieJar(url);
      const initial = await jar.request(AUTH_PATHS.session);
      assert.match(initial.headers.getSetCookie().join('\n'), /Secure/i);
      await initial.json();
      const registered = await jar.request(AUTH_PATHS.guest, { method: 'POST' });
      assert.equal(registered.status, 200);
      const secureCookie = registered.headers.getSetCookie().find(value => value.startsWith(`${SESSION_COOKIE}=`));
      assert.match(secureCookie, /Secure/i);
      assert.match(secureCookie, /HttpOnly/i);
      await registered.json();
      let limited;
      for (let i = 0; i < 16; i++) {
        const reply = await fetch(url + AUTH_PATHS.guest, { method: 'POST', headers: { Origin: origin } });
        const body = await reply.json();
        if (reply.status === 429) { limited = { reply, body }; break; }
        assert.equal(reply.status, 409);
      }
      assert.ok(limited); assert.equal(limited.body.error.code, 'RATE_LIMITED');
      assert.ok(limited.reply.headers.get('retry-after'));
    } finally { await production.close(); }
  });

  await t.test('compiled backend restarts and retains authenticated inventory and equipment', async () => {
    const port = await freePort();
    const url = `http://127.0.0.1:${port}`;
    const expected = await (await guestA.request(INVENTORY_PATHS.playerInventory)).json();
    for (const attempt of [1, 2]) {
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
            const response = await fetch(url + ready);
            await response.json();
            return response.status === 200;
          } catch { return false; }
        }, `compiled backend readiness attempt ${attempt}`);
        const response = await fetch(url + INVENTORY_PATHS.playerInventory, { headers: { Cookie: guestA.cookieHeader, Origin: origin } });
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), expected);
      } finally {
        child.kill('SIGTERM');
        const [code] = await exited;
        assert.equal(code, 0, stderr);
      }
      await assert.rejects(fetch(url + live));
    }
  });

  await t.test('eight model persistence, validation, uniqueness and real TTL expiration', async () => {
    const { User, Session, Character, Item, Inventory, Room, Match, MatchResult } = backend.database.models;
    const character = await Character.create({ characterKey: 'test-fixture', name: 'Fixture', assetKey: 'fixture', catalogVersion: 1 });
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
    assert.equal(await backend.database.models.MatchResult.countDocuments({}), 5);
    const tournamentResults = await backend.database.models.MatchResult.find({ matchId: playedMatchId }).lean();
    assert.equal(tournamentResults.length, 2);
    assert.ok(tournamentResults.every(row => row.status === 'completed' && row.holes.length === 3 && row.checkpoint.ball.holed));
    const restored = await guestA.request(AUTH_PATHS.profile);
    assert.equal(restored.status, 200);
    assert.deepEqual((await restored.json()).player, profileA);
    for (const [jar, profile] of [[guestA, profileA], [guestB, profileB]]) {
      const inventory = await jar.request(INVENTORY_PATHS.playerInventory);
      assert.equal(inventory.status, 200);
      const snapshot = await inventory.json();
      assert.deepEqual(snapshot.player, profile);
      assert.equal(snapshot.items.length, 2);
      assert.ok(snapshot.items.every(item => item.quantity === 1));
      assert.equal(snapshot.equipped.clubSetId, STARTER_PACK.clubSet.clubSetId);
    }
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
