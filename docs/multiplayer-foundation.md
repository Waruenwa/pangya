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
# Set SESSION_SECRET in backend/.env to a private 64-character hex string.
# Generate one with: openssl rand -hex 32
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
| `SESSION_SECRET` | Required, private 32-byte hex key |
| `SESSION_TTL_SECONDS` | `604800` (7 days) |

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
| `users` | kind, displayName, status, normalizedLogin?, selectedCharacterId? | unique partial normalizedLogin, status; MP02 unique partial displayName (case-insensitive), guestBootstrapHash |
| `sessions` | userId, tokenHash, expiresAt, revokedAt?, lastSeenAt | unique tokenHash, userId, TTL expiresAt |
| `characters` | characterKey, name, assetKey, catalogVersion, enabled | unique characterKey, enabled |
| `items` | itemKey, kind, characterId?, clubSetId?, catalogVersion, displayName, enabled | unique itemKey, kind+enabled |
| `inventories` | userId, itemId, quantity, acquiredAt | unique userId+itemId |
| `rooms` | roomCode, ownerId, tournament mode, status, maxPlayers (2–30), orderedHoles, durationSeconds, members, revision | unique roomCode, status+updatedAt, ownerId |
| `matches` | roomId, roundNo, status, orderedHoles, seed, participants, startedAt?, deadlineAt?, completedAt? | unique roomId+roundNo, status+deadlineAt |
| `match_results` | matchId, userId, status, holes, totalScore, completedAt?, rank?, rewardReceiptId? | unique matchId+userId, matchId+rank, userId+createdAt |

`orderedHoles`: `{courseId, courseVersion, holeId, physicsVersion}`. `members`: `{userId, ready, joinedAt}`. `participants`: `{userId, equipmentRef?}`. `holes`: `{holeIndex, holeId, strokes, penalties}`. Room and match participants are bounded to 30, repeated identities are rejected in validated documents, and result indices are unique. No collection is written per render frame.

The sessions TTL index (`expireAfterSeconds: 0`) expires documents after `expiresAt`. Deletion by the database is asynchronous. Authentication must enforce expiry and revocation immediately when checking a session. MP02 issues opaque session tokens and persists SHA-256 digests only, with per-request checks, HttpOnly/SameSite/Secure cookies, exact Origin checks for mutations and rate limits. Reward and inventory changes requiring multiple-document atomicity should use transaction-capable database deployment in their respective PRs.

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
| `system:welcome` | server → socket | `{protocolVersion:1,serverTime:ISO date,userId:string}` |
| `system:ping` | socket → server | `{requestId:string}` (1–128 ASCII letters/digits/`._:-`) |

Ping acknowledgement: `{ok:true,data:{requestId,serverTime}}`, or `{ok:false,error:{code,message,requestId}}` for invalid payload. The optional client adapter `createMultiplayerSocket()` returns a disconnected typed socket. A caller sets listeners, calls `connect()` and cleans up with `disconnect()` and removal of listeners.

MP02 associates the verified userId with Socket.IO middleware and revalidates session expiry and revocation on diagnostic ping. Future room mutations must validate permissions and session revocation. Keep socket IDs ephemeral. Proposed later events: `room:create/join/leave/ready/start`, `room:state`, `tournament:started/sync`, `shot:submit`, `player:progress`, `tournament:leaderboard` and `tournament:finished`, with matchId, requestId, revision and sequence where appropriate. The server must protect membership, validate command sequence and compute score. A reconnecting client reauthenticates and requests a snapshot by matchId and last revision if temporary state recovery fails. Socket.IO preserves ordering but default delivery is at-most-once, so commands need idempotency and state reconciliation. [Connection state recovery](https://socket.io/docs/v4/connection-state-recovery), [delivery guarantees](https://socket.io/docs/v4/delivery-guarantees/).

## Test and UAT commands

```bash
npm run backend:test
npm run backend:build
npm test
npm run build
```

`backend:test` launches a separate native `mongod` with an isolated temporary dbpath, ephemeral loopback port and test DB. It starts the backend with the test database down, validates startup/liveness/readiness, unique indexes and actual TTL expiry, stops and restarts only the test-owned process and verifies persistence and reconnection. It also validates HTTP input/CORS, a conflicting port and compiled process SIGTERM, Socket.IO with two independent clients, malformed events, reconnect and shutdown. It expects `mongod` in PATH or at `MONGOD_BINARY`. It does not use the development instance for test writes or restart.

Browser regression uses an external Playwright/Chrome installation, isolated Chromium profile, a real WebGL game and both backend states. It exercises the keyboard swing (controlled gauge clock for software-rendering reliability), camera, club selection, ROI/RED models and all 12 practice holes. Its putt fixture places a ball 4m from the cup and launches actual game physics to check celebration, scorecard, reward and progression. Set `GOLF_PLAYWRIGHT_MODULE`, `GOLF_BROWSER_EXECUTABLE`, `GOLF_ARTIFACT_DIR`, `GOLF_BACKEND_EXPECTED=off` or `on`, and `GOLF_UAT_FULL_ROUND=1` for all 12 holes, then run `node scripts/mp01-browser-uat.cjs`. The optional `GOLF_UAT_MATCH` substring selects a specific check for reruns.

## PR-MP02 — Guest authentication and player profile

The root page renders the approved Login, Choose Nickname and Player Profile UI with the existing ROI model and course. The single-player game remains at `/game` and can be accessed independently of the backend. Guest users have an optional nickname until they complete onboarding.

| Method / route | Success | Purpose |
|---|---|---|
| `GET /api/v1/auth/session` | 200 | Current player or null; issue a short-lived guest bootstrap cookie if needed |
| `POST /api/v1/auth/guest` | 200 | Resume the active guest or create a user and session |
| `GET /api/v1/players/me` | 200 | Authenticated player |
| `PATCH /api/v1/players/me/nickname` | 200 | Update authenticated player's nickname |
| `POST /api/v1/auth/logout` | 204 | Revoke session and clear cookies |

Player responses contain `{player:{id,kind,nickname,createdAt}}`. Expired or revoked sessions cannot access protected endpoints or connect to Socket.IO. Mutating requests require an allowed Origin. The API responds with `UNAUTHENTICATED` (401), `GUEST_BOOTSTRAP_REQUIRED` (409), `NICKNAME_INVALID` (400), `NICKNAME_TAKEN` (409) or `RATE_LIMITED` (429), as appropriate. Nicknames are trimmed, NFC-normalized and limited to 2–16 Unicode code points; letters, numbers, combining marks, underscore and hyphen are supported, starting with a letter or number. MongoDB's unique case-insensitive index enforces uniqueness even under concurrent requests.

The backend sends a five-minute HMAC-signed random bootstrap cookie. User creation uses its unique hashed identifier, and session issuance uses a separate HMAC-derived opaque token with a unique SHA-256 hash stored in MongoDB. Retries and concurrent requests using the same bootstrap converge on one user and session, including interrupted writes. The persistent session has a fixed expiration, defaults to seven days and is stored only as a hash in the session collection. Cookies are HttpOnly, SameSite=Lax, host-only and Secure in production. Use HTTPS and compatible same-site frontend and API origins when deploying. Keep the API URL on the same hostname in local development; the browser default uses its current hostname with port 4000.

Logout revokes the session and disconnects sockets in its session room. Socket.IO verifies the cookie at connection and reconnect, checks the session at protected events and disconnects at expiration. Each auth endpoint has its own per-IP rate limit: session/profile 120, guest 15, nickname 20 and logout 30 requests per minute. The current backend uses one process and an in-memory limiter.

The development index initializer adds both unique user indexes. Before deploying against an existing populated database, verify nickname uniqueness and provision the indexes using the explicit index command. Preserve existing users and resolve any duplicate nicknames through a separately approved migration if the unique index cannot be created.

`npm run backend:test` now includes actual guest creation, concurrent retry, profile persistence, collision checks, origin controls, rate limits, expiry, logout, authenticated sockets, and isolated MongoDB restart recovery. MP03 extends onboarding after nickname with the starter pack; the Lobby implementation follows MP04.

## PR-MP03 — Starter Pack and Inventory

The native standalone MongoDB deployment uses the eight MP01 collections. The catalog is seeded additively after development index initialization, and by `npm run backend:indexes` for production. Unique catalog keys produce stable document IDs on repeated startup. Production readiness verifies the required catalog before serving requests.

| Catalog entry | Stable key | Existing game data |
|---|---|---|
| ROI character | `roi` | `GOLFERS[roi]`, `/assets/characters/roi_golf.glb` |
| ROI unlock item | `character-roi` | catalog reference to ROI |
| Lagoon club set item | `club-set-lagoon` | `FULL_SIZE_CLUB_SET.id = full-size-flight-v1`, 14 clubs using `azure-*` Lagoon models |

The database assigns the actual Character and Item ObjectIds. `inventories` stores one row per user/item pair, using its existing unique compound index. The user document stores `selectedCharacterId`, `selectedClubSetItemId`, and `onboardingCompletedAt` together at completion. `player.onboardingComplete` exposes that completion state through the existing session and player APIs.

| Method / route | Success | Purpose |
|---|---|---|
| `GET /api/v1/players/me/inventory` | 200 | Read the authenticated player's owned items, equipped selections and profile |
| `POST /api/v1/players/me/starter-pack` | 200 | Receive or resume the server-defined pack; request body is `{}` |

Both routes use the same Session, per-route rate limiter and Origin protection as MP02. They derive the user identity from the HttpOnly cookie. Claim requires a nickname and rejects any user ID, custom item or quantity in the request. The backend initializes the two required inventory rows with an idempotent minimum quantity of one, verifies ownership and then sets both equipped references and the completion timestamp in one atomic user update. An interruption before this point leaves onboarding incomplete, retrying resumes the missing grant. Completed accounts return the persisted inventory without another grant. Native standalone MongoDB can atomically update an individual document; this design uses the unique inventory index and a completion point to recover safely across multiple documents. [MongoDB atomicity and transactions](https://www.mongodb.com/docs/manual/core/write-operations-atomicity/).

After a successful nickname save, the browser automatically requests its starter pack. The UI uses the existing ROI scene and Lagoon club icons, shows the actual returned items and enables เริ่มบทฝึกกับ ROI only when the server confirms completion. A refresh before delivery resumes the request. The primary button opens the tutorial. Returning players with incomplete training resume at their last saved checkpoint.

### First-time training

The root page loads the practice canvas with the equipped golfer and Lagoon set. Training has no turn timer, local reward writes, tournament submissions or match statistics. The Thai coach follows the actual camera, shot controls and ball simulation. The normal match HUD stays visible. Six chapters guide players through aiming and course conditions, camera controls, clubs and power, spin and all three Tomahawk shots, putting, and settings and scores. Players adjust the power preview until they confirm it. The first drive pauses at the chosen power and at perfect impact. The preview survives a reload in the same browser tab for that player. Spin, Tomahawk and putting use normal match timing, with retries for missed shots. The Lobby offers full replay, individual chapters, Tomahawk practice and a real-time PERFECT drill. The standalone practice page at `/game` stays independent.

`player.tutorialStep` is the number of completed steps in `TUTORIAL_STEPS`. The server stores new progress in `courseStep`. Graduates of the former 5-step and 18-step courses retain their Lobby access. Players who finished aiming but did not graduate resume after aiming. The client checks interactive actions and posts the current zero-based `step` and matching `playerId` to `POST /api/v1/players/me/tutorial/course`. The server checks the session, starter grant and sequence. It accepts repeated checkpoints idempotently and rejects jumps. Gameplay in this local tutorial is verified by the browser. The backend checks completion before Lobby access and match creation. Replay from the Lobby (ฝึกซ้ำ) keeps completion intact.

The browser tests use `scripts/tutorial-uat.cjs` to exercise the training flow before room creation. MP02 reloads at the drive lesson and checks that the gauge waits at the chosen power and at impact, then plays the remaining shots in real time.

`npm run backend:test` exercises the real catalogs, malformed requests, two separate inventories, concurrent claim requests, interruption after the first MongoDB write, backend restart and isolated MongoDB restart. `node scripts/mp02-browser-uat.cjs` now exercises the complete MP02–MP03 flow with persistent browser session, three viewport sizes and refresh during the grant.

## PR-MP04 — Real-time Lobby and Room Management

The Lobby entry now reads an authenticated snapshot from the backend and subscribes to Socket.IO changes. A room is waiting, in progress or closed. The backend uses MongoDB as the authoritative source for room metadata and members. The online count tracks distinct authenticated, equipped lobby/room subscribers; multiple tabs from the same player count once.

| Method / path | Purpose |
|---|---|
| `GET /api/v1/lobby` | Read online count, current room (if a member), visible room metadata and the course catalog |
| `POST /api/v1/rooms` | Create a Tournament with name, maxPlayers, ordered holeIds, durationMinutes, visibility and optional password |
| `POST /api/v1/rooms/:roomCode/join` | Join a waiting room, body `{password?: string}` |
| `POST /api/v1/rooms/leave` | Leave the authenticated player's current waiting room, body `{}` |

Room creation supports capacities 2, 4, 10, 20 and 30; 3, 6, 9 or 12 distinct holes; duration 5–180 whole minutes; public or private visibility. Private passwords require 4–64 characters and are stored as salted scrypt hashes, never in the Lobby response. The server resolves hole IDs from the existing `TEST_ROUND` and stores course/version/physics references in the selected order. Deploy the backend with the repository's game configuration available. No player ID or room state is accepted in request bodies.

MongoDB enforces a partial unique multikey index on `members.userId` for active rooms. A conditional single-document update checks capacity, waiting status and existing membership before adding a member. Same-room join retries are idempotent. Leave uses the room revision to avoid losing concurrent membership changes, transfers ownership to the first remaining member and marks rooms closed when empty. Room metadata is durable. [MongoDB unique indexes](https://www.mongodb.com/docs/manual/core/index-unique/).

Authenticated sockets subscribe with `lobby:subscribe` after inventory/equipment verification. `lobby:changed` broadcasts an invalidation to subscribers after changes; clients read a fresh authorized snapshot and resubscribe after reconnect. A waiting room membership is reserved for `ROOM_RECONNECT_GRACE_MS` (120,000 ms by default). Disconnect immediately changes the online indicator. If the player does not reconnect, a periodic backend sweep removes the abandoned membership, transfers the host or closes the room. After a backend restart, the sweep gives persisted waiting membership a fresh grace period. This PR uses one backend process for presence. [Socket.IO rooms](https://socket.io/docs/v4/rooms/).

The Lobby and Waiting Room use the existing ROI scene. The real room list provides room number/name, hole count, capacity, status and Join. Create Room selects each course hole in order. Waiting Room shows the host, member names, connection status and Leave Room. Ready and Start Game follow in MP05. The rules and interface direction are informed by [Tournament reference](https://pangya.wiki/wiki/Category:Tournament) and the [PangyaXlab guide](https://pangyaxlab.com/guide/).

### Same-LAN UAT

1. Find the host's current LAN IPv4 address, for example on macOS with `ipconfig getifaddr en0`.
2. In the ignored `backend/.env`, set `HOST=0.0.0.0` and add `http://<LAN-IP>:3000` to the comma-separated `CORS_ORIGINS` (retain the loopback origins). Keep MongoDB bound to loopback and keep the existing session secret.
3. Build and start the frontend using `npm run build` then `npm run start -- --hostname 0.0.0.0 --port 3000`. Build/start the backend using `npm run backend:build` and `npm run backend:start`.
4. On each device connected to the same LAN, open `http://<LAN-IP>:3000/`. Leave the optional `NEXT_PUBLIC_MULTIPLAYER_URL` unset for local UAT; the client derives the API and Socket.IO URL from its current host and port 4000. Both endpoints use the exact allowed Origin and guest cookies. HTTP development sessions support LAN testing; use HTTPS and Secure cookies with production configuration.
5. Create separate Guest accounts, finish training on both devices, create a room on device A and join it on device B. Verify live membership, host transfer, failed password, and reconnect. MongoDB port 27017 is server-local.

The automated two-browser-context LAN test is `node scripts/mp04-browser-uat.cjs` with the environment variables used for the existing browser UAT scripts. Use an isolated MongoDB test process and database for automated tests. The integration test checks concurrent join limits, cross-room exclusion, private passwords, room closure, reconnect grace and host transfer.

## PR-MP05 — Waiting Room, Ready and Match Initialization

The Waiting Room shows each member's equipped character and club set from the server's inventory, Ready state, Host, online status, room code, capacity, course order and duration. Only the Host may edit settings and start a Tournament. Changing capacity, hole sequence, time or visibility/password resets the Ready flags before starting. At least two online, equipped players are required and every non-host member must be Ready.

| Method / path | Purpose |
|---|---|
| `POST /api/v1/rooms/:roomCode/ready` | Set one's own Ready state with `{ready:boolean}` |
| `PATCH /api/v1/rooms/:roomCode/settings` | Host updates the same validated settings as Create Room |
| `POST /api/v1/rooms/:roomCode/start` | Host reserves and initializes one Match, body `{}` |
| `GET /api/v1/matches/:matchId` | Participant-only authenticated Match Loading snapshot |
| `POST /api/v1/matches/:matchId/loaded` | Participant acknowledges completed client loading, body `{}` |

A revision-checked MongoDB room update reserves a real ObjectId and next round number, snapshots the participants' owned Character/Equipment, ordered versioned holes, seed and resolved per-hole winds, duration and server timestamps. It locks the room as in progress before creating the Match record, excluding concurrent joins, Ready changes and settings updates. The durable reservation can be repaired if the process stops between the two writes. Match creation uses that same ObjectId and the existing unique `roomId + roundNo` index. Repeated Host Start requests resolve the same Match. [MongoDB single-document atomicity](https://www.mongodb.com/docs/manual/core/write-operations-atomicity/).

The seed is generated by the server and each hole uses the original WindSystem to resolve one shared wind with a derived hole seed and the existing course settings. The stored resolved values, course/physics versions, membership and equipment snapshot form the immutable configuration shared by all participants. The future simultaneous gameplay will use distinct player/ball state keyed by each participant's user ID.

After initialization, the server broadcasts `match:started` with the Match ID to authenticated member sockets and sends lobby invalidations. Clients enter `/multiplayer/match/[matchId]`, read the protected match snapshot and preload the actual configured golfer, swing and Lagoon visual assets and verify the selected game course versions. Each client sends Loaded only after successful loading and receives the same server Match state. Loading progress reflects completed asset loads and receipt of each participant acknowledgement.

Match lifecycle in this PR: `loading → ready` when all participants have acknowledged. `MATCH_LOADING_TIMEOUT_MS` defaults to 90 seconds; the server fixes a scheduled start five seconds after the loading deadline and tournament deadline equal to scheduled start plus duration. The actual gameplay start/countdown is left to MP06. A missing Loaded acknowledgement at the deadline cancels the Match and reopens the waiting room with Ready reset. Participant departure or disconnect grace expiry during pre-game loading/ready cancels the Match before removing the member and transferring Host as required. A roster reservation survives a temporary disconnect and browser refresh. Match cancellation preserves the match history.

Development and LAN setup remain the same as MP04. The route is a real authenticated match preparation screen; the existing offline `/game` has independent gameplay state. The acceptance tests cover Ready/Cancel, host privileges, settings reset, simultaneous Start retries, Start/Join races, crash recovery and loading timeout. The LAN browser suite is `scripts/mp05-browser-uat.cjs`. References: [Tournament](https://pangya.wiki/wiki/Category:Tournament) · [Tourney](https://pangya.wiki/wiki/Tourney) · [PangyaXlab guide](https://pangyaxlab.com/guide/).

## PR-MP06 — Simultaneous Tournament Gameplay MVP

When the last participant confirms loading, the match receives a common five-second start window. The server starts the tournament on schedule and sets the deadline to the selected duration after that start. The existing match route then opens `/multiplayer/play/:matchId`. Each client renders the same versioned course and wind and controls its own ball with the original Babylon.js swing, putt, camera and HUD.

| Endpoint | Purpose |
|---|---|
| `GET /api/v1/matches/:matchId/game` | Authenticated participant snapshot, own settled ball, revision, current hole, server clock and leaderboard |
| `POST /api/v1/matches/:matchId/action` | Authenticated `shot`, `relief` or `next` action with a request ID and expected revision |

The server restores the player's settled checkpoint into the existing fixed-step `GolfGame` simulation. Shot intents contain only validated club, power, accuracy, aim and spin. The server derives the ball position, penalties, strokes and cup capture. A unique match/user result document holds the checkpoint and hole results. Revision-conditional updates prevent competing actions from applying twice; the most recent request ID acknowledges a retry. Older revisions are rejected. Clients animate their own predicted shots and reconcile against the returned settled state. The existing authenticated Socket.IO lobby-change notification triggers scoreboard and checkpoint refreshes; no positions are transmitted per render frame.

A participant can advance immediately after holing out while another remains on an earlier hole. Completing the final hole marks that player finished. The room closes when all match results are terminal. Players with the same total score share a final rank. At expiration or explicit leave, unfinished holes receive at least par plus five strokes (or the strokes already taken if greater). The existing reconnect grace period preserves a player's place and persisted settled checkpoint; expiry of that reservation forfeits the remaining holes. Future network-latency, capacity, timer synchronization and remote-proxy work is tracked separately in MP07.

Play the tournament from the regular lobby using two Guest sessions on the LAN. For a three-hole smoke test, select Crystal Lake, Tidepool and Cloud Step; Ready the second player, Start Game as Host and finish each course independently. `/game` remains the offline practice and 12-hole route. Run `npm test`, `npm run backend:test`, `npm run build`, and `npm run backend:build`. The backend tests use an isolated native MongoDB fixture to exercise real shot commands, a complete three-hole match, concurrent retries, scoring, reconnect and database restart. `scripts/mp06-browser-uat.cjs` drives the same real scene and launch callbacks using two independent browser contexts.
