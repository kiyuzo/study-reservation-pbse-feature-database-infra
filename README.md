# Study Room Reservation System (PBSE)

## AI-powered workflow using MCP (Model Context Protocol)

Sign in, open the **Library AI Assistant**, and select **“What is the 15-minute check-in rule?”** The answer explains the check-in window and cites **MCP search_library_docs** alongside the document title. Try “Which study rooms are available and what is the 15-minute check-in rule?” to combine live room data with a policy lookup.

1. The [React chatbot](frontend/src/components/AiChatbot.tsx) sends the question to [POST /v1/ai/chat](service/src/routes/ai.js).
2. The [assistant](service/src/ai/assistant.js) uses the [MCP client](service/src/mcp/client.js) to initialize a session, discover tools with `tools/list`, and invoke `search_library_docs` with `tools/call`.
3. The [read-only MCP server](service/src/mcp/server.js) runs [local document retrieval](service/src/ai/rag.js). It ranks policies using sparse text vectors, cosine similarity and keyword matches, returning up to two documents. The assistant composes the reply using those passages and any relevant authorized database results.

This is a deterministic NLP workflow with no external LLM or API key. MCP handles document retrieval only. The backend retains control of reservations and account permissions. Chat uses in-memory JSON-RPC so it also works without a separate server process.

### Verify the workflow locally

With service dependencies installed, run `npm --prefix service run test:mcp` from the repository root. The tests exercise both transports and the chat route using an isolated in-memory database. To connect a separate MCP client over stdio, launch `node service/src/mcp/server.js` from the root and call `search_library_docs` with `{"query":"What is the 15-minute check-in rule?"}`. The server implements the tools subset of MCP 2025-06-18.

## 🔗 App & Product Links

- **Application / Dashboard:** [Open Study Reservation](https://study-reservation-pbse-final.vercel.app)
- **Sign In:** [Open sign-in](https://study-reservation-pbse-final.vercel.app/signin)
- **Study Rooms:** [Browse rooms](https://study-reservation-pbse-final.vercel.app/rooms)
- **My Reservations:** [View reservations](https://study-reservation-pbse-final.vercel.app/reservations)
- **API Documentation:** [Open API docs](https://study-reservation-pbse-final.vercel.app/docs)
- **Rooms API:** [View rooms endpoint](https://study-reservation-pbse-final.vercel.app/v1/rooms)
- **Health Check:** [Check app health](https://study-reservation-pbse-final.vercel.app/health)

A contract-first study room reservation platform built for Platform-Based Software Engineering (PBSE).

---

## 🏛️ System Overview

A student checks the availability of study rooms in the library on a given date and time. They select an available room and reserve it. An automated cleanup job periodically checks if reserved rooms have been occupied (via check-in); if a student doesn't check in within 15 minutes, the job cancels the reservation. A room display screen outside each room shows the current reservation status and allows students to check in. If a student tries to reserve a room that was just booked by someone else a second ago, the reservation fails.

### Actors
1. **Student (Human Actor):** Operates on mobile networks; requires `Idempotency-Key` on creation endpoints to guarantee retries never double-book.
2. **Room Display Screen (IoT Device):** Outside each room, syncs room schedules and handles check-ins.
3. **Automated Cleanup Job (Background Worker):** Sweeps abandoned reservations (`pending_checkin` -> `no_show`).

### Workflow Mapping

| Workflow | UI Screen(s) | Role / Access | URL | API Operation(s) |
| :--- | :--- | :--- | :--- | :--- |
| Browse available study rooms | Dashboard → Study Rooms | Student / Staff / Admin with room access | `/rooms` | `GET /v1/rooms` |
| Inspect a study room and reserve it | Study Rooms → Room Detail → Reservation | Student / Staff / Admin with reservation-create access | `/rooms/{roomId}` | `GET /v1/rooms/{roomId}`; `POST /v1/reservations` |
| Review personal reservations | My Reservations | Student / Staff / Admin with reservation-read access | `/reservations` | `GET /v1/reservations` |
| Manage all room reservations | All Reservations | Staff / Admin with `admin:manage` access | `/reservations` | `GET /v1/reservations`; `POST /v1/reservations/{reservationId}/check-in`; `POST /v1/reservations/{reservationId}/cancellation` |

### Role-Based Navigation

The navigation menu changes according to the active persona's scopes:

- **Dashboard** — available as the main entry point.
- **Study Rooms** — available for room browsing.
- **My Reservations** — displayed when the active persona has `reservations:read`.
- **Security & Access** — displayed when the active persona has `admin:manage`.
- **Audit Logs** — displayed when the active persona has `admin:manage`.

The frontend uses the same scope information provided by `AuthContext`
for navigation visibility and route protection.

### Session Storage & Authentication

The frontend keeps the active authentication token in memory rather than `localStorage`, so the token is not persisted across a full browser refresh or stored as persistent browser data. This reduces the risk of a token remaining in browser storage, but it also means the user must authenticate again after a page reload.

When authentication expires or the API returns `401 Unauthorized`, the frontend clears the in-memory session and temporarily stores the current return path in `sessionStorage` so the user can be redirected back after signing in. The return path is temporary and is cleared after it is used.

### URL-Based Routing

The frontend uses React Router with `BrowserRouter`.

Each main workflow has its own URL:

```text
/                       → Dashboard
/rooms                  → Study Rooms
/rooms/{roomId}         → Room Detail
/reservations           → My Reservations
/security               → Security & Access
/audit                  → Audit Logs
```

---

## 📁 Repository Structure

```text
.
├── openapi.yaml                 # The contract (source of truth)
├── CHANGELOG.md                 # Contract revisions log
├── README.md                    # Root project documentation & test analysis
├── .gitignore                   # Ignore node_modules, .env, DB files
├── docs/
│   └── decisions/
│       └── 0002-implementasi.md # Architecture decision record
├── service/                     # Backend service implementation
│   ├── package.json
│   ├── .env.example
│   ├── README.md                # Operation-status tracking & RFC 9457 catalog
│   ├── db/
│   │   ├── schema.sql           # Database table definitions
│   │   ├── seed.sql             # Demo seed data
│   │   └── init.js              # Database initialization script
│   └── src/
│       ├── app.js               # Express application entrypoint
│       ├── problem.js            # RFC 9457 error builder & middleware
│       ├── routes/              # Express route handlers (rooms, reservations)
│       ├── schemas/             # Request validation logic
│       ├── store/               # SQL database access layer (rooms, reservations, idempotency)
│       └── representations/     # DB-to-API response mappers
├── tests/
│   ├── setup.js                 # Test environment & polyfill configuration
│   ├── contract/                # Conformance tests against openapi.yaml
│   │   ├── rooms.test.js        # Rooms contract tests
│   │   └── reservations.test.js # Reservations contract tests
│   └── idempotency/             # Server-side idempotency tests
│       └── idempotency.test.js  # Decision tree & restart persistence tests
└── .github/
    └── workflows/
        └── ci.yml               # Automated CI workflow
```

---

### Contract Conformance Test Results & Analysis (`tests/contract/`)

#### A. Study Room Resource (`tests/contract/rooms.test.js` — 5/5 Passed)
- **`GET /v1/rooms` (Collection Read):**
  - Verified `200 OK` returning an array of rooms matching the `Room` schema (`id`, `name`, `capacity`, `location`, `createdAt`).
  - Confirmed timestamps adhere to RFC 3339 format with explicit UTC offset (`+07:00`).
  - Verified query parameter strictness: extra or unknown query parameters produce `400 Bad Request` Problem Details rather than being silently ignored.
- **`GET /v1/rooms/{roomId}` (Entity Read):**
  - Verified `200 OK` for existing room (`rm_1a2B3cD`).
  - **Malformed ID validation before DB lookup:** An invalid room ID (e.g. `invalid_room_id!`) fails pattern validation (`^rm_[A-Za-z0-9]{3,}$`) and returns `400 Bad Request` with `Content-Type: application/problem+json`, **not** `404`.
  - **Missing Entity:** A syntactically valid ID that does not exist (`rm_nonexistent999`) reaches the database and correctly yields `404 Not Found` Problem Details.

#### B. Reservation Resource (`tests/contract/reservations.test.js` — 18/18 Passed)
- **`POST /v1/reservations` (Unsafe Consequential Write):**
  - **Success Path (`201 Created`):** Returns the created entity matching the `Reservation` schema and includes the canonical `Location` header (`/v1/reservations/rsv_...`).
  - **Header Pre-validation (`400 Bad Request`):** Missing or non-UUIDv4 `Idempotency-Key` is rejected with `400` Problem Details before executing any database transactions.
  - **Schema Validation (`400 Bad Request`):** Missing required fields (`roomId`, `date`, `startTime`, `endTime`) or malformed formats yield `400` with field-level details.
  - **Semantic Constraints (`422 Unprocessable Entity`):** Evaluates business constraints where all fields are syntactically valid but semantically unworkable (e.g. `endTime <= startTime` or non-existent `roomId`), returning `type: https://api.library.example/problems/validation-failed`.
  - **Domain Conflict (`409 Conflict`):** Room schedule collisions correctly return `409` (`type: https://api.library.example/problems/room-unavailable`), preventing double bookings.
- **`GET /v1/reservations` (Collection Read with Filtering):**
  - Returns `200 OK` with `{ items: [...] }`.
  - Status filter parameter (`status=checked_in`) successfully isolates matching records; invalid status enum values return `400 Bad Request` Problem Details.
- **`GET /v1/reservations/{reservationId}` (Single Read):**
  - Confirmed distinction between malformed ID (`400`) and absent entity (`404`).
- **`POST /v1/reservations/{id}/cancellation` (Sub-resource State Transition):**
  - Transitions `pending_checkin` to `cancelled`, returning `201 Created` with the `Cancellation` schema.
  - Re-cancelling an already cancelled reservation returns `200 OK` with the existing cancellation record (idempotent state transition).
  - Attempting to cancel a non-pending reservation (e.g. `checked_in`) returns `409 Conflict` with `type: https://api.library.example/problems/illegal-transition` and transition metadata (`from`, `to`, `allowedFrom`).

---

### Server-Side Idempotency Analysis (`tests/idempotency/`)

Server-side idempotency is implemented in `service/src/store/idempotency.js` using SQLite table `idempotency_keys` with SHA-256 request payload hashing.

The test suite (`tests/idempotency/idempotency.test.js` — 9/9 Passed) verifies the **exact decision tree** mandated by the course specification:

```text
                   Idempotency-Key Header
                           │
                  [ Validate UUID v4 ]
                   ├── Invalid / Missing ──> 400 Bad Request (RFC 9457)
                   └── Valid
                           │
                      Check Database
                           │
          ┌─────────────────┼─────────────────┐
          │                 │                 │
     Never Seen       Already Seen      Already Seen
          │        (Same Body Hash)  (Different Body)
          │                 │                 │
    Process Request   Replay Cached       409 Conflict
    Save Key+Hash       Response        (idempotency-key-
    Save 201 Resp           │                 reuse)
          │                 │
     201 Created       201 Created
   (New DB Record)   (Zero DB Inserts)
```

#### Key Findings from Idempotency Tests:
1. **Zero Duplicate Records:** Replaying the identical write request with the same `Idempotency-Key` returned identical `201 Created` response bodies and headers (`Location`), with SQLite reservation row count remaining exactly 1.
2. **Key Tampering Protection:** Using the same key with an altered payload immediately triggered `409 Conflict` (`https://api.library.example/problems/idempotency-key-reuse`) and `Content-Type: application/problem+json`.
3. **Restart Durability:** Simulated complete application restart (`jest.resetModules()`). The fresh application instance retrieved the idempotency record from SQLite disk storage, verifying that keys survive server restarts.

---

### 4. Demonstrator Grading Verification Checklist

| Requirement | Test Proof | Status |
| :--- | :--- | :--- |
| **1. Read operation served by service** | `GET /v1/rooms` & `GET /v1/reservations/{id}` verified against running app | **PASS** |
| **2. Write operation followed by read** | `POST /v1/reservations` creates `rsv_...` which is immediately queryable via `GET /v1/reservations/{id}` | **PASS** |
| **3. Duplicate write produces exactly 1 entity & survives restart** | `tests/idempotency/idempotency.test.js` verifies replay produces no duplicate row and survives process reload | **PASS** |
| **4. RFC 9457 Problem Details** | All errors set `Content-Type: application/problem+json` with standard fields | **PASS** |
| **5. No hardcoded credentials** | Environment loaded strictly from `.env` / `.env.example` | **PASS** |

---

## 🚀 Quick Start

1. Install dependencies:
   ```bash
   cd service
   npm install
   ```

2. Copy environment variables:
   ```bash
   cp .env.example .env
   ```

3. Initialize SQLite database:
   ```bash
   npm run db:init
   ```

4. Run full test suite:
   ```bash
   npm test
   ```

5. Run dev server:
   ```bash
   npm run dev
   ```

6. Verify health endpoint:
   ```bash
   curl http://localhost:8080/health
   ```

---

## 🔄 Conditional Requests

### Conditional Reads (A.7)
- **Mechanism:** HTTP `ETag` + `If-None-Match` + `304 Not Modified`.
- **Target Collection:** Polling periodically against `GET /v1/rooms` (and `GET /v1/reservations`).
- **Implementation in Centralized API Layer (`frontend/src/api/client.ts`):**
  - Uses an in-memory cache structure: `Map<string, CacheEntry>` storing the last emitted ETag, timestamp, and payload data.
  - Automatically attaches `If-None-Match: "<cached-etag>"` to collection reads.
  - Intercepts HTTP `304 Not Modified`: treats it as a successful read, preserves the existing UI items in state, clears any stale markers, and updates the "Last synced" display.
  - When the collection is updated on the server, a `200 OK` is returned with a new ETag, updating both the cache and UI items seamlessly.
- **Background Polling:**
  - Configured at an interval (12 seconds) in `frontend/src/pages/Rooms.tsx` with request overlap prevention (`isFetchingRef`).
  - Gracefully handles network disconnects by flagging existing data as stale ("Showing data from HH:MM · Reconnecting...") without replacing valid content with a blank loader.

### Conditional Writes (A.8)
- **Mechanism:** HTTP `If-Match` + `412 Precondition Failed` (RFC 9457 Problem Details).
- **Target State-Changing Operations:**
  - `POST /v1/reservations/{reservationId}/cancellation`
  - `POST /v1/reservations/{reservationId}/check-in` (and `/checkin`)
- **Concurrency & Lost Update Prevention:**
  - Centralized API layer accepts `{ etag?: string }` and attaches `If-Match: "<etag>"`.
  - When concurrent actions occur (e.g. Window A cancels while Window B attempts to cancel or check in):
    - Window A succeeds (`201 Created` / `200 OK`) and advances the entity ETag.
    - Window B's request with the stale ETag is rejected with `412 Precondition Failed` and RFC 9457 problem type `https://api.library.example/problems/precondition-failed`.
  - **Frontend Domain Handling (`frontend/src/pages/MyReservations.tsx`):**
    - 412 is **never** shown as a generic red error or 500.
    - An amber concurrency banner explains: *"Concurrency Conflict (HTTP 412): This reservation has already been updated. The latest reservation details have been refreshed below."*
    - The client immediately re-fetches the latest reservation representation, updates the local ETag cache, and refreshes the available actions.

---

## 🛡️ Authorization Testing (A.9 Console Attack)

The assignment requires verifying that hiding UI buttons does not constitute security. All authorizations are strictly enforced on the server.

### Test Personas & Accounts
| Account / Persona | Role | Assigned Scopes | Purpose |
| :--- | :--- | :--- | :--- |
| `student-a` | Student | `rooms:read`, `reservations:read`, `reservations:create`, `reservations:cancel`, `reservations:checkin`, `reservations:write` | Owner of `rsv_9X8y7Z` and `rsv_Cc3Dd4`. Normal workflow & concurrency test. |
| `student-b` | Student | `rooms:read`, `reservations:read`, `reservations:create`, `reservations:cancel`, `reservations:write` | Owner of `rsv_Aa1Bb2`. Used to test Layer 3 foreign object denial. |
| `student-limited` | Student | `rooms:read` | Used to test Layer 2 missing scope denial (`403 Forbidden`). |
| `admin-user` | Admin / Staff | `admin:manage` + all operational scopes | Full system access. |

### Browser Console Attack Procedure
Open browser Developer Tools (F12) → Console tab on the deployed frontend ([live application](https://study-reservation-pbse-final.vercel.app)), and execute:

```javascript
// Example Attack 1: Student attempting staff/admin protected operation or missing scope
fetch("https://study-reservation-pbse-final.vercel.app/v1/reservations", {
  method: "POST",
  headers: {
    "Authorization": "Bearer " + token,
    "Content-Type": "application/json",
    "Idempotency-Key": crypto.randomUUID()
  },
  body: JSON.stringify({ roomId: "rm_1a2B3cD", date: "2026-10-01", startTime: "09:00", endTime: "10:00" })
}).then(r => r.json()).then(console.log);

// Example Attack 2: Student B attempting to access Student A's reservation
fetch("https://study-reservation-pbse-final.vercel.app/v1/reservations/rsv_9X8y7Z", {
  headers: { "Authorization": "Bearer " + studentBToken }
}).then(r => r.json()).then(console.log);
```

### A.9 Authorization Test Report
| Scenario | Account / Actor | Operation Attempted | Expected Status | Observed Status | Result |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Layer 1: Unauthenticated** | Anonymous (No token) | `GET /v1/reservations/rsv_9X8y7Z` | `401 Unauthorized` | `401 Unauthorized` | **PASS** |
| **Layer 2: Scope Denial** | `student-limited` | `GET /v1/reservations` | `403 Forbidden` | `403 Forbidden` | **PASS** |
| **Layer 3: Foreign Object Access** | `student-b` | `GET /v1/reservations/rsv_9X8y7Z` (belongs to `student-a`) | `404 Not Found` (Zero ownership leakage) | `404 Not Found` | **PASS** |
| **Authorized Owner Access** | `student-a` | `GET /v1/reservations/rsv_9X8y7Z` | `200 OK` | `200 OK` | **PASS** |
| **Direct URL Access** | Unauthenticated | Direct paste of `/reservations` into address bar | Client redirects / prompts login; API returns `401` | `401` on API fetch | **PASS** |

---

## 🌐 Production Deployment (Unified Full Stack)

The frontend UI and backend REST API are served from the same production origin. Use the app, route, and API links at the top of this README.

### Database Infrastructure
- **Database Engine:** SQLite (via `sql.js` WASM on Vercel Serverless with binary disk export/reload; `better-sqlite3` native driver for local test execution).
- **Persistent Storage:** `/tmp/reservation.sqlite` on serverless runtime; seeded with initial rooms, demo reservations, and owner mappings.

### Production Environment Variables
#### Frontend (`frontend/.env.production` / Vercel Environment Variables)
```ini
VITE_API_BASE_URL=https://study-reservation-pbse-final.vercel.app/
```

#### Backend (`service/.env` / Vercel Environment Variables)
```ini
NODE_ENV=production
PORT=3000
DATABASE_PATH=/tmp/reservation.sqlite
BASE_URL=https://study-reservation-pbse-final.vercel.app
CORS_ALLOWED_ORIGINS=https://study-reservation-pbse-final.vercel.app,http://localhost:5173,http://localhost:3000
OIDC_ISSUER=http://localhost:8080/realms/study-reservation
OIDC_JWKS_URI=http://localhost:8080/realms/study-reservation/protocol/openid-connect/certs
OIDC_AUDIENCE=study-reservation-api
DEV_AUTH_SECRET=dev-pbse-local-secret-for-jwt-signing-safe-fallback
```

### Full-Stack Verification Results (`npm run verify:prod`)
```text
====================================================
STUDY ROOM RESERVATION SYSTEM — PRODUCTION VERIFICATION
Backend Target:  https://study-reservation-pbse-final.vercel.app
Frontend Origin: https://study-reservation-pbse-final.vercel.app
====================================================

[PASS] 1. /health returns 200 Pass
[PASS] 2. Production CORS preflight accepts frontend origin and exposes ETag
[PASS] 3. A.7 First GET /v1/rooms returns 200 with ETag: "rooms-a9895b1c4bce0c53"
[PASS] 4. A.7 Second GET with If-None-Match returns 304 Not Modified with empty body
[PASS] 5. A.8 POST cancellation with stale If-Match returns 412 Precondition Failed (Precondition Failed)
[PASS] 6. A.9 Console Attack 1: Student with missing scope receives 403 Forbidden (Never 200)
[PASS] 7. A.9 Console Attack 2: Student B accessing Student A reservation receives 404 (ownership NOT leaked)
[PASS] 8. A.9 Console Attack 3: Unauthenticated access returns 401 Unauthorized

====================================================
SUMMARY: 8 PASSED, 0 FAILED
====================================================
```

---

## 🤖 AI-Powered Features

Two zero-dependency AI features have been integrated into the application (no external AI API keys required). See [docs/AI-ARCHITECTURE.md](docs/AI-ARCHITECTURE.md) for full architectural details.

1. **AI Library Assistant (Floating Chatbot)** — `POST /v1/ai/chat` + `frontend/src/components/AiChatbot.tsx`
   - Grounded RAG knowledge base (`service/src/ai/rag.js`) covering library hours, room locations, 15-minute check-in/cleanup rules, ETag concurrency, and role scopes.
   - Live database context filtered through `auth/ownership.js` (`canAccessObject`) and `reservations:read` scope checks.
2. **AI Student Research Analytics Dashboard** — `GET /v1/ai/analytics` + `frontend/src/pages/AiAnalytics.tsx`
   - Semantic NLP clustering (`service/src/ai/embeddings.js`) over anonymized `research_queries` paired with `library_catalog` holdings for gap analysis (`Adequate`, `Limited Supply`, `High Gap`) and acquisition recommendations.
   - Security & privacy tests: `tests/security/ai-features.test.js`.
