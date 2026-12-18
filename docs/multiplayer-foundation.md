# PR-MP01 — Multiplayer backend foundation

## Architecture and scope

```mermaid
flowchart TD
    UI[Next.js browser /game :3000] --> R[Babylon and existing GolfGame]
    R --> Local[(Single-player local save)]
    UI -. Explicit online connector .-> C[Socket.IO client / shared contracts]
    C -->|HTTP /api/v1| F[Fastify :4000]
    C <-->|Socket.IO /socket.io| S[Socket.IO server :4000]
    F --> D[Mongoose models and connection]
    D --> M[(MongoDB)]
    S -. Future authenticated online module .-> T[Tournament coordinator]
    T -. Server-owned deadline and ordered holes .-> P[Independent GolfGame per player]
    P -. Future settled shot/hole checkpoint .-> D
```

MP01 provides versioned liveness/readiness, a real MongoDB lifecycle and eight collections, contract validation, CORS, structured logging and diagnostic Socket.IO events. The existing single-player entry point uses the same course, assets, physics, HUD, animations, round and reward storage. The optional online connector is created only when a caller requests it. The backend and frontend can run independently.

Future module boundaries are Authentication/Guest Session, Player Profile, Characters, Equipment, Inventory, Lobby, Rooms, Tournament, Match Results and Rewards. Implement each module's service and authorization when its use case is introduced. Tournament is simultaneous play only, with a target of 30 participants and one authoritative ball/progress state per player. The server will select ordered holes by stable course/version/hole/physics version, a seed and common clock. The existing `game/core/GolfGame.js` and validated shot commands are candidates for reuse in that runtime. Keep frame position in memory. Persist settled-shot, hole and match checkpoints only as needed for recovery. Capacity and gameplay networking are future work. The current 40+10-second single-player shot timer remains independent of the future tournament deadline.

The existing game contains 12 holes as `game/course/testRound.js`, physics version 4 and course version 3 in the approved checkpoint. The reference flow is guest identity, lobby, ready/start room, simultaneous play, and aggregate results. See [Tournament](https://pangya.wiki/wiki/Category:Tournament), [Tourney](https://pangya.wiki/wiki/Tourney) and [PangyaXlab Guide](https://pangyaxlab.com/guide/). Game rules such as late join, tie-break and rewards are future scope.

## Repository layout

- `app/`, `components/game/`, `game/`, `public/` — existing gameplay.
- `lib/multiplayer/socket.js` — explicit, disconnected client factory.
- `packages/multiplayer-contracts/` — shared ESM runtime contracts and TypeScript declarations.
- `backend/src/app.ts`, `server.ts`, `config/env.ts` — Fastify factory, entry point and validated server-only configuration.
- `backend/src/http/` — versioned HTTP health endpoints and error handling.
- `backend/src/infrastructure/db/` — connection, eight schemas, additive index initialization and explicit index command.
- `backend/src/infrastructure/realtime/` — Socket.IO on the same HTTP server.
- `backend/tests/foundation.test.mjs`, `scripts/mp01-browser-uat.cjs` — actual MongoDB/Socket.IO and browser regression suites.

npm workspaces use one lockfile. The backend is TypeScript with an independent `tsconfig.json` and build output. The installed lockfile uses Fastify 5.12.10, `@fastify/cors` 11.4.3, Mongoose 9.13.6, Socket.IO 4.8.4 and TypeScript 6.0.3. Node.js 24 is required for backend commands. [Fastify v5](https://fastify.dev/docs/latest/Guides/Migration-Guide-V5/), [Mongoose MongoDB version compatibility](https://mongoosejs.com/docs/compatibility.html), [Socket.IO v4](https://socket.io/docs/v4/).

## Development setup

From the repository root:

```bash
npm ci
cp backend/.env.example backend/.env
cp .env.example .env.local
```

For native development use `MONGODB_URI=mongodb://127.0.0.1:27017/fairway_club` in `backend/.env`. The MongoDB server must already be running. The backend and frontend env files are separate. `NEXT_PUBLIC_MULTIPLAYER_URL` is optional and contains only the server URL. Real credentials belong in backend environment injection or ignored `.env`. Only the two example files are tracked.

| Backend variable | Default or requirement |
|---|---|
| `HOST` | `127.0.0.1` (diagnostic server is local by default) |
| `PORT` | `4000` |
| `NODE_ENV` | `development` |
| `MONGODB_URI` | Required, native local example above |
| `CORS_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` |
| `LOG_LEVEL` | `info` |
| `DB_CONNECT_TIMEOUT_MS` | `5000` milliseconds |

Optional Compose setup is provided by `compose.yaml`. Run `docker compose up -d mongo`, use `MONGODB_URI=mongodb://127.0.0.1:27018/fairway_club` (or configure `MONGO_HOST_PORT`) and retain the named volume. Native development is sufficient and Docker is optional. Configure authenticated TLS MongoDB and HTTPS transport for production through the deployment's secret configuration.

Start the frontend and backend in separate terminals:

```bash
npm run dev
npm run backend:dev
```

Production build/start:

```bash
npm run build
npm run backend:build
npm run backend:indexes  # explicit collection/index provisioning for production
npm run start
npm run backend:start
```

The development backend creates its eight collections and indexes additively during initial connection. In production, run `backend:indexes` with the intended DB before serving traffic. Startup disables automatic index creation. In both modes, retry initial connection with capped backoff. Readiness uses a bounded actual ping. The MongoDB driver reconnects after a network interruption. SIGINT/SIGTERM close Socket.IO, Fastify and Mongoose and cancel retries. Health requests during an outage return promptly, with liveness independent of DB readiness.

## Database design

Every collection explicitly names its MongoDB storage and uses timestamps and ObjectId references. Public contracts use string IDs. MongoDB enforces unique indexes. The service layer, once implemented, must enforce related-document ownership, room capacity changes/membership atomically, match progression, and idempotent reward settlement.

| Collection | Fields (key properties) | Indexes |
|---|---|---|
| `users` | kind, displayName, status, normalizedLogin?, selectedCharacterId? | unique partial normalizedLogin, status |
| `sessions` | userId, tokenHash, expiresAt, revokedAt?, lastSeenAt | unique tokenHash, userId, TTL expiresAt |
| `characters` | characterKey, name, assetKey, catalogVersion, enabled | unique characterKey, enabled |
| `items` | itemKey, kind, characterId?, clubSetId?, catalogVersion, displayName, enabled | unique itemKey, kind+enabled |
| `inventories` | userId, itemId, quantity, acquiredAt | unique userId+itemId |
| `rooms` | roomCode, ownerId, tournament mode, status, maxPlayers (2–30), orderedHoles, durationSeconds, members, revision | unique roomCode, status+updatedAt, ownerId |
| `matches` | roomId, roundNo, status, orderedHoles, seed, participants, startedAt?, deadlineAt?, completedAt? | unique roomId+roundNo, status+deadlineAt |
| `match_results` | matchId, userId, status, holes, totalScore, completedAt?, rank?, rewardReceiptId? | unique matchId+userId, matchId+rank, userId+createdAt |

`orderedHoles`: `{courseId, courseVersion, holeId, physicsVersion}`. `members`: `{userId, ready, joinedAt}`. `participants`: `{userId, equipmentRef?}`. `holes`: `{holeIndex, holeId, strokes, penalties}`. Room and match participants are bounded to 30, repeated identities are rejected in validated documents, and result indices are unique. No collection is written per render frame.

The sessions TTL index (`expireAfterSeconds: 0`) expires documents after `expiresAt`. Deletion by the database is asynchronous. Authentication must enforce expiry and revocation immediately when checking a session. In a future session service, issue cryptographically random opaque tokens and persist a SHA-256 digest (hex) only, use per-request checks and token rotation (proposed seven-day default), HTTP-only SameSite/Secure cookies, origin/CSRF protections for mutations and rate limits. The guest issuance/profile endpoints are reserved for PR-MP02. Reward and inventory changes requiring multiple-document atomicity should use transaction-capable database deployment in their respective PRs.

## HTTP API v1

Base URL `http://localhost:4000/api/v1`.

| Method / route | Status | Response |
|---|---|---|
| `GET /health` | 200 | `{"status":"ok","service":"multiplayer","apiVersion":"v1"}` |
| `GET /health/ready` | 200 | `{"status":"ready","database":"connected"}` |
| `GET /health/ready` (DB unavailable) | 503 | error `DATABASE_UNAVAILABLE` |

Common error shape `{ "error": { "code": "...", "message": "...", "requestId": "..." } }`. Other error codes include `VALIDATION_ERROR` (400), `NOT_FOUND` (404), `ORIGIN_NOT_ALLOWED` (403), and `INTERNAL_ERROR` (500). Unknown query fields are rejected. All requests receive a server-generated request ID. Structured logs record method/path/status/response time and connection lifecycle. The logger and error handling avoid logging credentials, URI and arbitrary error messages. HTTP CORS and Socket.IO handshake use the configured exact origins. Node/native clients without an Origin header are supported for diagnostics, and the default bind is loopback.

```bash
curl -i http://localhost:4000/api/v1/health
curl -i http://localhost:4000/api/v1/health/ready
```

## Socket.IO contract

Endpoint `http://localhost:4000` with path `/socket.io`, protocol version 1. Diagnostic events:

| Event | Direction | Data |
|---|---|---|
| `connect`, `disconnect` | built-in | connection lifecycle |
| `system:welcome` | server → socket | `{protocolVersion:1,serverTime:ISO date}` |
| `system:ping` | socket → server | `{requestId:string}` (1–128 ASCII letters/digits/`._:-`) |

Ping acknowledgement: `{ok:true,data:{requestId,serverTime}}`, or `{ok:false,error:{code,message,requestId}}` for invalid payload. The optional client adapter `createMultiplayerSocket()` returns a disconnected typed socket. A caller sets listeners, calls `connect()` and cleans up with `disconnect()` and removal of listeners.

For upcoming authenticated sessions, associate the verified userId with Socket.IO middleware and validate permissions and session revocation on each room mutation. Keep socket IDs ephemeral. Proposed later events: `room:create/join/leave/ready/start`, `room:state`, `tournament:started/sync`, `shot:submit`, `player:progress`, `tournament:leaderboard` and `tournament:finished`, with matchId, requestId, revision and sequence where appropriate. The server must protect membership, validate command sequence and compute score. A reconnecting client reauthenticates and requests a snapshot by matchId and last revision if temporary state recovery fails. Socket.IO preserves ordering but default delivery is at-most-once, so commands need idempotency and state reconciliation. [Connection state recovery](https://socket.io/docs/v4/connection-state-recovery), [delivery guarantees](https://socket.io/docs/v4/delivery-guarantees/).

## Test and UAT commands

```bash
npm run backend:test
npm run backend:build
npm test
npm run build
```

`backend:test` launches a separate native `mongod` with an isolated temporary dbpath, ephemeral loopback port and test DB. It starts the backend with the test database down, validates startup/liveness/readiness, unique indexes and actual TTL expiry, stops and restarts only the test-owned process and verifies persistence and reconnection. It also validates HTTP input/CORS, a conflicting port and compiled process SIGTERM, Socket.IO with two independent clients, malformed events, reconnect and shutdown. It expects `mongod` in PATH or at `MONGOD_BINARY`. It does not use the development instance for test writes or restart.

Browser regression uses an external Playwright/Chrome installation, isolated Chromium profile, a real WebGL game and both backend states. It exercises the keyboard swing (controlled gauge clock for software-rendering reliability), camera, club selection, ROI/RED models and all 12 practice holes. Its putt fixture places a ball 4m from the cup and launches actual game physics to check celebration, scorecard, reward and progression. Set `GOLF_PLAYWRIGHT_MODULE`, `GOLF_BROWSER_EXECUTABLE`, `GOLF_ARTIFACT_DIR`, `GOLF_BACKEND_EXPECTED=off` or `on`, and `GOLF_UAT_FULL_ROUND=1` for all 12 holes, then run `node scripts/mp01-browser-uat.cjs`. The optional `GOLF_UAT_MATCH` substring selects a specific check for reruns.

PR-MP02 recommendation after MP01 UAT approval: implement guest session identity, resume/revoke, profile security and authenticated socket identity before Lobby/Room or Tournament business logic.
