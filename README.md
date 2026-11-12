# ResponseRadar

A MERN-stack API contract monitoring and regression testing tool. Compare JSON responses, test live endpoints, validate them against configurable contracts, and run grouped endpoint suites to detect breaking changes automatically.

---

## Features

### Dashboard
Overview of total comparisons, breaking changes, and added fields from saved history.

### Compare
Paste two JSON responses (baseline and latest) and detect structural differences — added fields, removed fields, nested changes, and type mismatches. Saves to MongoDB Atlas when connected; falls back to localStorage.

### Live API
Send unauthenticated GET requests to any public HTTPS/HTTP endpoint through the secured Express proxy:
- Real-time response viewer (JSON pretty-print, headers, metadata)
- Save response as a **baseline contract** (Atlas or localStorage)
- Compare latest response against saved baseline (structural diff)
- **Contract Validator** — generate rules from a sample, edit them, and persist to the contract

### Contract Validator
Integrated into the Live API page. Supported rule types:

| Rule | What it checks |
|---|---|
| **Required** | Field must be present in the response |
| **Type** | `string`, `number`, `boolean`, `object`, `array`, `null`, `any` |
| **Allowed values** | Field value must appear in a configured list |
| **Additional fields** | Unexpected object fields: `allow`, `warn`, or `error` policy |
| **Array item type** | Every item in an array must match the configured type |

### Test Suites
Group saved API contracts into named suites and run them together:
- **Create / edit / rename / delete** suites with a name, optional description, and a list of saved contracts
- **Run suite** — executes all endpoints sequentially, performs structural comparison and contract validation on each
- **Results dashboard** — shows passed / failed / warning / skipped counts and total duration
- **Expandable endpoint rows** — shows HTTP status, response time, structural changes, validation issues, and request errors
- **Run history** — persists up to 20 runs per suite in Atlas; viewable at any time
- **Status precedence**: `failed > warning > passed > skipped`
- **Baseline immutability**: running a suite never updates a saved baseline

### History
All saved comparisons. View any past result and reload it into the Compare editor.

### Settings
Live backend and database status. All API endpoint paths.

---

## Architecture

```
Response Radar/
├── client/               React + Vite + Tailwind CSS v4 frontend
│   └── src/App.jsx       Single-file SPA (routing, state, all UI components)
└── server/
    ├── server.js                Express app factory (createApp) + all routes
    ├── db.js                    Mongoose models: Comparison, Contract, Suite, SuiteRun
    ├── comparison.js            Pure JSON structural diff engine
    ├── contract-validator.js    Pure validation engine (generateSchema, validateResponse)
    ├── live-request.js          SSRF-protected HTTP proxy (executeLiveRequest)
    ├── suite-runner.js          Pure suite execution engine (runSuite)
    ├── comparison.test.js
    ├── contract-validator.test.js
    ├── live-request.test.js
    ├── persistence.test.js
    └── suite.test.js
```

### Key design decisions
- `createApp()` accepts injectable dependencies (`model`, `contractModel`, `suiteModel`, `suiteRunModel`, `databaseConnected`, `performLiveRequest`) for testability without a real database.
- `suite-runner.js` is fully pure — no side effects, no Mongoose, no network other than the injected `performRequest`.
- All suite runs execute endpoints **sequentially** (concurrency = 1) to keep memory predictable.
- A Set of in-flight suite IDs prevents accidental duplicate execution (returns 409).
- `isDatabaseConnected()` gates every Atlas operation; localStorage fallback is always available for suite definitions.

---

## API endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/health` | Backend and database status |
| POST | `/api/compare` | Stateless structural diff (no save) |
| GET | `/api/comparisons` | List saved comparisons (Atlas) |
| POST | `/api/comparisons` | Save a comparison (Atlas) |
| DELETE | `/api/comparisons` | Clear all comparisons (Atlas) |
| POST | `/api/live-request` | SSRF-protected GET proxy |
| POST | `/api/validate` | Stateless validation (no DB needed) |
| POST | `/api/generate-schema` | Generate draft rules from a sample JSON |
| GET | `/api/contracts` | List saved contracts (Atlas) |
| POST | `/api/contracts` | Create a contract (Atlas) |
| PUT | `/api/contracts/:id` | Update contract (baseline, rules, name) |
| DELETE | `/api/contracts/:id` | Delete a contract (Atlas) |
| POST | `/api/contracts/:id/validate` | Validate a response against stored rules |
| GET | `/api/suites` | List saved suites (Atlas) |
| POST | `/api/suites` | Create a suite (Atlas) |
| GET | `/api/suites/:id` | Get a single suite (Atlas) |
| PUT | `/api/suites/:id` | Update suite name, description, contractIds |
| DELETE | `/api/suites/:id` | Delete suite and its run history |
| POST | `/api/suites/:id/run` | Execute a suite; saves a SuiteRun document |
| GET | `/api/suites/:id/runs` | List run history for a suite (last 20) |

---

## Suite execution behaviour

**Status precedence** (highest wins): `failed > warning > passed > skipped`

| Status | Condition |
|---|---|
| `failed` | HTTP error status (non-2xx) **or** breaking structural change **or** contract validation error |
| `warning` | Only non-breaking structural changes **or** only validation warnings (no errors) |
| `passed` | Request succeeded and all configured checks passed |
| `skipped` | Endpoint has no URL; or check not applicable (no baseline / non-JSON) |

**Important:** An HTTP 200 response alone is **not** sufficient to mark an endpoint as `passed`. When a baseline or validation rules exist, those checks must also pass. Endpoints with neither a baseline nor validation rules show `skipped` for those checks, and the overall result is `passed` only because no checks were applicable.

**Baseline immutability:** Running a suite **never** updates the saved baseline of any contract. Baseline updates remain an explicit user action on the Live API page.

---

## Live-request security

- Only `http:` and `https:` URLs are allowed.
- URLs with embedded credentials are rejected.
- DNS is resolved before the request; responses from private, loopback, link-local, CGNAT, multicast, and reserved IP ranges are blocked.
- IPv4-mapped IPv6 addresses (`::ffff:x.x.x.x`) are also checked.
- Suite runs route through the same `executeLiveRequest` — no bypass is possible.
- Maximum response size: 1 MB. Request timeout: 10 seconds. Maximum redirects: 5.
- Sensitive response headers (`set-cookie`, `authorization`, etc.) are stripped.

---

## Getting started

### Prerequisites
- Node.js ≥ 18
- MongoDB Atlas connection string (optional — app runs in local demo mode without it)

### Environment
Copy `server/.env.example` to `server/.env` and fill in your Atlas URI:
```
MONGODB_URI=mongodb+srv://...
PORT=5000
```

### Install and run

```bash
# Backend
cd server
npm install
npm run dev       # starts Express on port 5000

# Frontend (separate terminal)
cd client
npm install
npm run dev       # starts Vite dev server on port 5173
```

Open [http://localhost:5173](http://localhost:5173).

---

## Tests

```bash
cd server
node --test        # runs all five test files
```

All tests use the injectable `createApp()` factory and mock all network and database calls. No Atlas or external internet access is required.

| Suite | Tests | What is tested |
|---|---|---|
| `comparison.test.js` | 4 | JSON structural diff engine |
| `contract-validator.test.js` | 55 | Validation engine + `/api/validate` + `/api/generate-schema` |
| `live-request.test.js` | 37 | SSRF protection, proxy routes, contract CRUD |
| `persistence.test.js` | 2 | Comparison save/retrieve/clear |
| `suite.test.js` | 38 | Suite CRUD, run execution, status logic, baseline immutability, SSRF |
| **Total** | **136** | **All pass (exit code 0)** |

> Tests are mocked — they do not hit real APIs or MongoDB Atlas. Real-API and Atlas integration must be verified manually by starting the dev server.

---

## Limitations

- Suite runs only support **unauthenticated GET** requests (same constraint as Live API).
- Suites cannot be run when Atlas is unavailable (run results are not stored locally).
- Suite definitions are stored in localStorage when Atlas is unavailable, but run history requires Atlas.
- The duplicate-run guard is in-process only — restarting the server clears it.
- Run history is capped at 20 runs per suite.
- Schema generation from a single sample cannot reliably determine which fields are truly optional.

---

## Viva explanation

**ResponseRadar** monitors API contracts — the structure and types that a JSON endpoint promises to return.

1. **Structural diff**: The `compareResponses` engine recursively walks two JSON trees and reports every field addition, removal, or type change. Additions are `non-breaking`; removals and type changes are `breaking`.

2. **Contract validation**: The `validateResponse` engine checks a live response against a list of rules. Each rule says things like "the field `user.id` must be a `number` and is required". A pass means the response honours the contract; a fail means something broke.

3. **Test suites**: Groups of saved contracts run together. Each endpoint is fetched, structurally compared with its saved baseline, and validated against its stored rules. The overall suite status is the worst status seen across all endpoints (`failed > warning > passed`). Running a suite never modifies a baseline.

4. **Live proxy**: The Express backend fetches external URLs on behalf of the browser. Before making the request, it resolves DNS and rejects any IP in a private or reserved range — this prevents Server-Side Request Forgery (SSRF) attacks.

5. **Persistence**: Contracts, comparison history, suites, and run results are stored in MongoDB Atlas when connected, and in localStorage (where applicable) when not.
