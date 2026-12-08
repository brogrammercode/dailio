# 🚀 DAILIO OP implementation plan

## 📍 Resume here

- **Branch** `OP` in the separate `gym-OP` worktree.
- **Existing application** `main` at `0786222`, pushed before the clean branch.
- **Clean baseline** `b8d3309`, with only `ARCHITECTURE.md` inherited.
- **Current checkpoint** P4-05 verified. Verified scoped immutable plan revisions and exact INR minor units. Draft assignments pin a same-Business plan version and copy its terms. Concurrent edits produced one revision, stale assignments were rejected and retries preserved the original draft and price. The private file and attendance milestones also passed final regression. All 63 backend, six Chromium, eight Flutter host and two Android emulator tests passed, along with builds, formatting, type checks, dependency audit and native PostgreSQL races. Live Cloudinary delivery, approved document inspection and native attendance capture remain open. No OP schema was executed.
- **Next task** P4-06 implement the subscription lifecycle through protected draft, activate, pause, resume, complete and cancel operations. Verify concurrent transitions and publication blockers for activated nonterminal subscriptions.
- **Authority** [Target architecture](ARCHITECTURE.md), sections 13–15. Legacy `CONTEXT.md` is preserved on `main`.
- **Current limit** No legacy data migration, OP schema execution, live credentials, provisioning or deployment. Local verification used disposable in-memory and loopback PostgreSQL fixtures.

## 📝 How to keep this plan current

1. Pick the next dependency-ready task. Record its persona, ownership and prerequisites before implementation.
2. After each task, record evidence on its checkpoint line and tick the box only if the planned verification passed.
3. Update Resume here immediately with the next task, current blockers and the highest verified phase.
4. Keep design evidence, local tests and production validation distinct. Record an unverified path on the task itself.
5. Use `ARCHITECTURE.md` for approved behavior. Escalate unmet requirements under QF-046 before changing the design or constraint.

## 🛡️ Gates that apply throughout

- 🔒 Business is the target tenant boundary. Every protected path verifies caller, actor, Business, resource and field access.
- 👑 Active ownership, audit history, original attendance evidence and immutable ledger history survive all retries and state changes.
- 🧪 Use synthetic fixtures, denied and concurrent scenarios. Phase 2 SQL execution and every live integration require their own environment decision.
- 🗂️ `main` is the preserved legacy release. Keep runtime settings, deployment and customer data with their currently authorized owners.
- 🧊 Phase 5 production holds remain recorded in DEP-01 through DEP-08. Keep migration and biometrics explicitly deferred.

## 🧱 Phase 1 design starting point

### Business ownership

| Boundary | Proposed representation | Proof |
| --- | --- | --- |
| Global identity | One user keyed to verified Google issuer and subject. Sessions are independent of Business membership. | Auth integration and verified account-binding checks. |
| Business records | Stable text IDs plus Business ownership, scoped indexes and composite ownership references where applicable. | PostgreSQL integration with two synthetic Businesses and non-bypass runtime roles. |
| Runs and effects | Business/run/step scope plus durable logical effect ID. A claim attempt is distinct from effect identity. | Crash, expiry and provider uncertainty tests. |
| Ledger and evidence | Immutable committed rows, typed historical links, private media references and authority-checked correction commands. | Transaction, negative API and restore checks. |

### Local implementation sequence

1. Install reproducible tooling and run an isolated native NestJS compatibility probe.
2. Establish exact wire values and reject raw caller-supplied authorization context.
3. Exercise raw `pg` transaction sequencing and failure cleanup with synthetic clients. Validate RLS only in an authorized isolated environment.
4. Ratify schema, identity and command contracts before adding online Business mutations.


### 🗃️ Logical schema and constraint draft

These names and types are implementation proposals for OP. This draft carries no database execution.

| Owner module | Table group | Key and integrity contract |
| --- | --- | --- |
| Identity | users, google_identities, sessions, sign_in_intents | Globally unique normalized issuer and Google subject. Session belongs to one user. Persist only hashed refresh secrets. |
| Directory | businesses, people, companies, capacities, company_contacts, teams, team_members | Enforce Business and reference ownership together. One canonical profile can hold several independent capacities. |
| Access | grants, roles, role_permissions, role_assignments, policies, invitations | Business-scoped privileges, single-use invitation state, and protected ownership. |
| Configuration | definitions, definition_versions, publication, dependencies | Stable definition and field IDs, immutable published versions and expected-version checks. |
| Records | custom_records, custom_links, historical_links | Operational values may use validated JSONB; key relationships and constraints stay relational. |
| Attendance | policies, sessions, punches, corrections, evidence_links | One open session per person per Business, authoritative server time and retained evidence. |
| Subscriptions | plans, plan_versions, subscriptions | Snapshot issued terms and maintain explicit lifecycle state. |
| Finance | accounts, ledger_entries, allocations, receipts, provider_events | Exact INR minor units, Business/counterparty matches, idempotency constraints and immutable history. |
| Runtime | runs, steps, waits, scheduled_occurrences, jobs, effects, outbox | Persist own version and authority, separate claim attempt from effect identity, record retry and wait state. |
| Operations | assets, import_jobs, export_jobs, audit_entries, delivery_results | Private scope and controlled lifecycle. Audit is append-only and export artifacts expire. |

### 🔑 Authority and command handoff

1. Authenticate a global actor or a verified provider envelope. An untrusted request cannot supply membership, caller type or grants.
2. Resolve exactly one Business authority from current eligible assignments, or from a bounded eligible ongoing run.
3. Enforce the command's caller declaration and effective permission before entering the repository boundary.
4. Authorize the resource and field selection using trusted facts. Evaluate structured ABAC and deny when a required attribute is missing.
5. In the scoped transaction, validate live ownership, expected version, lifecycle, entitlements, and invariants.
6. Commit domain state, applicable historical links, audit and outbox atomically. Retain effect identity after the cached response expires.
7. Send a safe result or a typed pending outcome with a duration-independent polling or recovery contract where needed.

| Access context | Scope rule | Negative case |
| --- | --- | --- |
| New operator action | Current membership, role, ABAC scope and resource. | Removing a role after the user loaded a screen blocks a new action. |
| Existing workflow | Starting scope, version and bounded declared children, plus live domain checks. | A child cannot start an independent workflow or expand record scope by updating input. |
| Representative setup | Owner-approved, expiring Business configuration grant. | Grant does not authorize viewing operational evidence or restoring ownership. |
| QR continuation | Verified server purpose and Business, then current session and relationship. | A printed link cannot authorize a payment or attendance punch by itself. |
| Provider callback | Verified provider connection, scope-resolved event and independent deduplication. | A valid signature cannot bind an event to an unrelated Business. |

### 🐘 PostgreSQL scope and proof

- Runtime connections use a role separate from schema ownership and administrative maintenance; validate that it cannot bypass RLS before enabling Business routes.
- Every request transaction scopes PostgreSQL using parameterized transaction-local Business and actor values. Every repository also supplies the Business predicate.
- Policies must fail closed for unset, empty or foreign scope. Validate both read filtering and cross-Business attempts to insert or update rows.
- Use composite ownership FK constraints on Business-owned relations and test deletion/archival rules serially and with concurrent requests.
- Lock shared parent/owner records before state transitions. Acquire multi-record invariant locks in a documented order.
- Test pool reuse for Business A then Business B and an unset scope; test rollback and connection discard independently.
- Separate global identities and tenant-free platform maintenance from scoped runtime repositories with explicit contracts and independent roles.
- Maintain one persisted allocator counter per epoch, shared across key-bearing tables; increment transactionally and retain revisited epochs.
- Treat allocations as one-based bijective base 26; application timestamps are separate. Keep text IDs at transport boundaries.
- Use signed 64-bit persistence bounds for INR minor units at the supported wire boundary and bigint in TypeScript. Domain commands impose their own sign and rounding rules.
- No database connection was used for the current implementation checkpoint. Role creation, schema execution and two-Business PostgreSQL proof remain future tasks.

### 🌐 HTTP and channel contract draft

| Surface | Transport expectation | Verification |
| --- | --- | --- |
| Process probe | `GET /v1/health` returns process liveness; `GET /openapi.json` publishes the local versioned contract. | Native Nest adapter over a real loopback socket. |
| Business commands | Typed versioned routes with expected version and stable idempotency keys for consequential work. A replay with a different request digest conflicts. | API tests for denied, stale, duplicate and accepted/pending outcomes. |
| Record lists | Scoped stable cursor and authorized filters, projection freshness and permission-safe fields. | Two-Business tests and concurrent edits. |
| Configured actions | Versioned server-derived allowlist and safe blocker reasons; reauthorize each submission. | Client reload on conflict and direct API tests. |
| Login intent | Server-generated state/nonce and channel-specific return target. Verify Google credentials against the configured audience before resolving global identity. | Sandbox Google flows and local signed test tokens; no session issuance until intent consumption is implemented. |
| Error contract | Stable public error codes and opaque correlation IDs. Add typed, authorized field errors when domain input routes exist. | Unknown routes never echo submitted data or raw error messages. |

### 🐘 PostgreSQL role matrix and local proof

| Principal | Access boundary |
| --- | --- |
| OP schema owner | Owns objects and grants. A runtime account never inherits it. |
| Business runtime | Non-owner, non-superuser, NOBYPASSRLS. Tenant tables require scoped WHERE predicates and forced RLS with USING and WITH CHECK. |
| Identity runtime | Only the global sign-in, user binding and session data needed for identity. It receives no Business table grants. |
| Worker runtime | Same Business fence as an operator transaction. Work claiming needs a separately reviewed, narrow queue boundary. |
| Maintenance | Separate operator authorization, connection and audit. No application route inherits maintenance privileges. |

Unset and empty transaction settings both fail closed. The disposable PostgreSQL WASM fixture verifies the role boundary and cross-Business denial without loading an OP schema file or reaching an external database. P2-07 tracks full schema/native pool integration separately.

### 🧾 Command and held-intent contract

- Use a server-validated command version, Business, actor or eligible run, caller kind and resource. Derive authorization before reading any replayed body.
- Hash the canonical typed input with the command version and expected resource version. Give each effect a durable unique key over Business, command, actor or run, and idempotency key.
- In the same transaction, claim the key, enforce live conditions, write state/links/audit/outbox and store the resulting effect. On the same key with a different hash, return a conflict without mutation.
- If two transactions race on one key, the unique constraint makes one wait. The waiter rechecks authorization and returns the committed result or conflict. If the prior transaction rolled back, there is no committed effect to replay.
- The response window covers the enabled retry horizon for each caller/adapter and is configured separately from effect retention. With an expired response, return an authorized already-processed result; never recreate the effect. Record actual windows when adapter retry requirements are verified.
- A held approval stores the original Business/resource/input digest and expected version. Changing the intent requires a new request. Approval and execution use separate permissions and state transitions and execution rechecks the live version. Two approval deliveries still have one effect key.
- Store historical link endpoints and purpose with the effect. Read access is checked for both records, and relationship edits do not change historical references.

| Design walkthrough | Expected result |
| --- | --- |
| Same input and effect key race | Exactly one committed logical effect, with the retry resolved from it. |
| Same key with a different payload or expected version | Conflict, preserving the original effect and response. |
| Prior response expired | Durable effect record makes retry already-processed. |
| Approval succeeded; record version changed | Execution is rejected and no compensation or posting occurs automatically. |

### ⏱️ Durable workflow claim and continuation contract

1. Store the published workflow version, original authority and effect identities with each run in Business scope.
2. Worker claim increments an attempt generation and sets expiry using database time. A heartbeat, checkpoint or completion must match the generation and require an unexpired lease.
3. Domain effects commit using their own stable effect identity, independent of claim generation. After a worker dies between a commit and an acknowledgement, its successor looks up the saved result/effect before advancing. Reject stale completion even if the stale worker received a result.
4. Distinguish transient failure, permanent failure, and external outcomes requiring reconciliation. Persist retry time with progressive jitter and at most five retries after the initial attempt. Authorized manual resume creates a fresh allowance without changing effect identity.
5. An event can match only the verified Business, declared type/version and typed correlation key. Persist bounded early arrivals and deduplicate matches atomically with run advancement. Reject undeclared or retired references at publish time.
6. A continuation authorizes only declared descendants in its saved version/scope and still validates live ownership, integrity, and evidence. New independent work requires current authority; unsafe provider uncertainty waits for reconciliation.
7. Bound chunk sizes and Business work claims, and preserve capacity for time-sensitive work. No commit ordering assumes the worker sleeps or stays alive.

| Design walkthrough | Expected result |
| --- | --- |
| Reclaim after effect commit | Stable effect identity returns the result, then only the live generation advances the run. |
| Old worker finishes late | Generation and expiry deny the checkpoint. |
| Provider times out after possible acceptance | Resume waits for reconciliation; no repeat dispatch. |
| Duplicate early event before wait creation | Persist and consume one eligible match under the run lock. |
| Role removed mid-run | Authorized bounded continuation remains; independent new work is rejected. |

### 🧷 Publication scope and concurrent starts

- Persist the dependency graph from stable module, record, field, policy, command and workflow reference IDs. Find the union of affected dependents in the current and candidate versions, so removing an edge still includes work using the old edge.
- A start and a publication lock common Business-scoped coordination rows in deterministic sorted order. A start rechecks its active publication after locking. Publication rechecks graph revision, draft version, test evidence and persisted blocker state after locking, then atomically installs the new version.
- If a start commits first, publication sees its ongoing record and stays draft. If publication commits first, the start resolves the new version and validates against it. A conflicting graph revision restarts the scope calculation before publishing either result.
- Unaffected work uses other coordination rows. Close operations use the same relevant scope discipline but can complete eligible original-version work without approving pending publication.
- Active attendance, activated nonterminal subscriptions, waiting approvals and unresolved failures count as ongoing. A draft subscription, static directory entity or completed history alone does not. Blocker details are filtered to authorized readers; disappearance never auto-publishes a draft.

### 📱 Channel boundary and QR continuation

| Channel | Authentication and context | Behavior |
| --- | --- | --- |
| Flutter operator | Google identity and app session with selected Business from verified membership. | Combined workspace, inbox, settings and authorized actions. Mobile remains authoritative for operator surfaces. |
| Responsive customer QR | Permanent QR carries opaque navigation purpose. Server resolves Business and intended record, then reuses a valid Google session or starts an expiring sign-in intent. | Wrong account shows safe account switching without leaking targeted records. Revalidate the preserved continuation after switch. |
| Representative desktop | Authorized context link resolves configuration intent while the API checks the current scoped representative grant. | Configuration preview/edit only. A copied link never conveys a grant or widens Business access. |

- On protected detail views return allowed action IDs and input schemas bound to record and configuration versions. Give reasons for visible blocked actions without exposing hidden resources. Any submit reauthorizes and revalidates against live state.
- Switching Business clears prior scoped reads and checks unsaved work separately. Committed uploads and runs retain their original scope.
- Optional stale summaries stay non-sensitive and read-only. On reconnect refresh authority and reconcile pending commands by idempotency key.
- Required AC-08 and AC-24 journeys include same-session scan, wrong account, ambiguous identity, expired grant, stale action metadata and a direct unauthorized submit.

### 🔌 Provider validation matrix

| Adapter | Local synthetic check | Later approved check |
| --- | --- | --- |
| Google OIDC | Verify signed fixtures, intended audience and nonce; test account mismatch. | Dedicated OAuth test project, approved redirects and test accounts for each client. [Google OIDC](https://developers.google.com/identity/openid-connect/openid-connect) |
| FCM and APNs | Mock accepted, expired-device and provider-unavailable responses. | Approved FCM test project and APNs credentials, physical devices and test recipients. [Firebase iOS setup](https://firebase.google.com/docs/cloud-messaging/ios/client) |
| Gmail SMTP | Verify queue/deduplication and recipient fences with a fake transport. | Approved mailbox, XOAUTH2 authorization and isolated recipients. Keep Google Login and mailbox consent independent. [Gmail XOAUTH2](https://developers.google.com/workspace/gmail/imap/xoauth2-protocol) |
| Razorpay | Signed synthetic webhook fixtures with raw-body and duplicate-event checks. | Approved test-mode account, secret and explicit merchant scope; validate reconciliation before live onboarding. [Razorpay webhook validation](https://razorpay.com/docs/webhooks/validate-test/) |
| Cloudinary and inspection | Reject mismatched type/size, reserve pending/quarantine states, and test a deny-first scanner adapter locally. | Verify actual private delivery, a feasible scan path for required documents, callback verification and binary/key recovery. Upload moderation alone does not establish document inspection. [Cloudinary access controls](https://cloudinary.com/documentation/control_access_to_media) |

Document inspection capability remains unverified. Keep files requiring inspection pending until validated and raise required unsupported formats through QF-046.

### 📈 Operational evidence protocol

1. Seed ten synthetic Businesses, one with 10,000 records. Exercise 100 concurrent authenticated sessions, a lone cold-start series, and a competing bulk workload with independently recorded request mix and timing.
2. Report sample count, host/runtime/DB shape, warm and cold p50/p95, error rate and scope checks. Measure server execution separately from constrained client network and rendering. Retain the documented 500 ms read and 1 second committed-command targets.
3. Measure eligible dispatch from persisted due time to provider acceptance; the documented normal objective is 60 seconds. Record queue lag and uncertainty separately from device or inbox delivery.
4. Restore into an isolated target, verify identity/effect/allocator consistency and separately test media recovery. Record the effective recoverable point and elapsed verification time against the 24-hour RPO and 4-hour RTO.
5. Before pilot, exercise current and previous supported client contracts during a rolling release and pause. Treat this two-version rehearsal as a minimum test case; the actual release support period depends on pilot/client adoption data. Keep in-flight event/command versions for their effective compatibility horizon.
6. Record representative lower-end Android, Hindi/English, screen reader, keyboard and low-bandwidth journeys. Proposed client numeric thresholds require measured Phase 1 observations.

### 🗄️ Initial schema review

The [unapplied schema draft](design/initial-schema.sql) starts with schema ownership and role boundaries, then exact IDs, identity and Business directory constraints. Business tables have forced RLS and composite team/person references. Runtime credentials and ownership bootstrap are separate from this artifact. The design deliberately omits mutable Business grants until protected creation, owner and access commands are implemented. Review is static and the disposable role fixture is independent of this file.

### 🏢 Business setup handoff

The onboarding repository takes a separately privileged pool and server-resolved actor context. Owner-created drafts receive direct ownership in the creation transaction. Authorized representative drafts get an expiring, Business-bound ownership claim. Only an account with a freshly verified matching Google email can accept; acceptance and its append-only audit share one transaction. Both drafts still need deliberate setup activation. Resolve the representative grant and verified account context before exposing these commands over HTTP.

The preview claim key must stay available for active claims and the associated replay window. Configure lifetime and rotation before enabling real onboarding. No emails or invitations were sent by the local fixture.

### 👥 Directory implementation boundary

P2-12 uses an authorized Business operator to manage records and flat teams, a verified Google actor to associate their own canonical person, and explicitly delegated company contacts to act for a selected party. Resolve Business and caller authority on the server. Write canonical profiles and independent capacities under Business scope; never infer authority from email or a company domain. Serialize conflicting directory transitions, preserve history, and audit accepted changes without raw identity data.

The allocator and synthetic RLS pool are available. The native harness uses standalone PostgreSQL binaries with a disposable loopback cluster. P2-08, P2-14 and P2-19 record the independent-connection results.

### 🔐 Workflow continuation implementation boundary

Starting a run requires current Business membership/ownership and current permission on every bound operation, record and field. The published version supplies allowed step keys, commands, fields and parent relationships. Starting a run persists those bounds and authority-relevant actor attributes. A verified same-Business worker with the current claim may execute only a matching declared step, within its original target and fields. Re-read the target and domain invariants; retain a stable step effect ID across retries and reject stale claims before commit.

### 🔐 Phase 2 privilege and verification evidence

| Runtime boundary | Reviewed draft privilege |
| --- | --- |
| Schema owner | Owns schema and policies. Runtime roles are non-superusers without RLS bypass. Public schema access is revoked. |
| Identity | Reads and creates global identities and sessions. Column grants limit session rotation and revocation. Business resolution reads are scoped. |
| Onboarding | Creates scoped setup rows, claims, ownership and audit. Claim updates are limited to acceptance columns. |
| Business and ownership | Business reads and writes require scoped RLS. Ownership extends Business access for owner and transfer transitions. Directory audit and security outbox have append-only grants. |
| Representative | Reads scoped grants. The separate caller cannot invoke operator commands. |
| Worker | Reads Business-scoped runs, steps and jobs. Writes are limited to job lease/status columns and step completion. Command-specific record grants belong with the future handlers. |

Synthetic tests cover scope reset, immutable committed effects, duplicate requests, stale leases and current HTTP/DTO compatibility. The native harness covers separate PostgreSQL connections, lock contention and cluster restart. Before a pilot, the actual schema, deployed role assignments, real provider connections and rolling-client compatibility still require their own verification.

### 🧩 Builder implementation boundary

Configuration revisions, workflow dependency declarations, historical record links and synthetic preview evidence are append-only. Runtime command and read routes resolve current authority in the requested Business, and calculations and reverse links authorize referenced values before use. The guided Flutter journey and protected HTTP integration cover blank draft, preview, publication, activation and linked records using synthetic data. Native PostgreSQL was used for independent publication, event and task contention checks. Representative device checks, published workflow authoring, live providers and deployment schema validation remain later checkpoints.

### 🧰 Current OP commands

```text
npm ci --ignore-scripts
npm run format:check
npm run type-check
npm test
npm start
```

From `apps/mobile`, run `flutter pub get`, `flutter analyze --no-pub` and `flutter test --no-pub` for the Flutter draft controls and HTTP adapter.

From `apps/web`, run `npm ci --ignore-scripts` and `npm test` to build the React client and API and exercise the browser contracts. The suite uses a local Chromium executable and accepts `OP_CHROME_PATH` if Chrome is installed outside the default location. The Phase 3 browser-to-API scenario runs against disposable Business data and synthetic browser sessions. A live web build needs the public Google client ID in `VITE_OP_GOOGLE_CLIENT_ID` and same-origin `/v1` routing to an authorized API.

For the Android operator shell, run `flutter build apk --debug --no-pub` and `flutter test integration_test/operator_shell_device_test.dart -d <android-device-id> --no-pub` from `apps/mobile`. The device suite uses synthetic data and exercises the native secure vault and the Google bridge without a live account. An authorized live build needs the HTTPS API origin in `OP_API_ORIGIN` and the public Google server client ID in `OP_GOOGLE_SERVER_CLIENT_ID` via Dart defines. An authorized iOS build also needs the public iOS client ID and reversed client ID in `OP_GOOGLE_IOS_CLIENT_ID` and `OP_GOOGLE_IOS_REVERSED_CLIENT_ID` as Xcode build settings.

For the native race checks, set `OP_NATIVE_PG_BIN` to a local PostgreSQL binary directory containing `initdb` and `pg_ctl`, then run `npm run test:native`. The harness creates its own loopback cluster and loads the synthetic fixture only.

The API starts on loopback at port 3300 by default after a build. Set `OP_PORT` for a different local port. The current API exposes liveness and the OpenAPI document. Google token verification, Business authorization and PostgreSQL transaction sequencing currently have synthetic tests. Provider sign-in, account persistence and live RLS are tracked separately.


## 🧭 Baseline and branch isolation · Phase 0

Establish the authoritative plan and leave the existing product operational.

### ✅ P0-01 · Preserve the existing release

- [x] 🛠️ Pushed main checkpoint and verified local original worktree.
- 🔗 **Order** Owner instruction.
- 🧪 **Verify** Compare main and origin/main and restrict changes to the authorized documentation.
- 📎 **Evidence** main ancestry and branch status.
- 📍 **Checkpoint** Main push returned `0786222`. The original worktree remains on main.

### ✅ P0-02 · Create the clean OP baseline

- [x] 🛠️ Separate worktree with architecture as the sole inherited file.
- 🔗 **Order** After the relevant outputs of P0-01 are available.
- 🧪 **Verify** Confirm OP path and branch before removal and verify the clean checkpoint tree.
- 📎 **Evidence** OP clean-baseline commit.
- 📍 **Checkpoint** `b8d3309` is the clean OP baseline. Its tracked tree contains only ARCHITECTURE.md.

### ✅ P0-03 · Create the living execution plan

- [x] 🛠️ Stable task IDs, dependencies, release gates and a resume point.
- 🔗 **Order** After the relevant outputs of P0-02 are available.
- 🧪 **Verify** Check all phases and acceptance cases are represented.
- 📎 **Evidence** PLAN.md structural check.
- 📍 **Checkpoint** This plan provides task-level checkpoints and coverage for all phases.

## 📐 Design and feasibility · Phase 1

Resolve design contracts while keeping production choices gated.

### ✅ P1-01 · Record hosting feasibility

- [x] 🛠️ Commercial eligibility, scheduler and worker constraints with provider evidence.
- 🔗 **Order** Clean baseline and architecture.
- 🧪 **Verify** Compare published terms, quota math and dispatch objective.
- 📎 **Evidence** DEP-01 and QF-046 disposition.
- 📍 **Checkpoint** Checked Vercel Hobby commercial eligibility, Daemon quotas and legacy Cron precision. Production remains gated under DEP-01 and QF-046. [Terms](https://vercel.com/legal/terms#4.-hobby-plan) · [Daemons](https://vercel.com/docs/daemons/limits) · [Cron](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing).

### ✅ P1-02 · Probe native Nest HTTP

- [x] 🛠️ Runnable process, loopback health and typed OpenAPI.
- 🔗 **Order** After the relevant outputs of P1-01 are available.
- 🧪 **Verify** Start over the chosen native adapter and validate API behavior without external services.
- 📎 **Evidence** Native adapter smoke and build.
- 📍 **Checkpoint** Native Nest NodeAdapter passed a real loopback test for versioned health, OpenAPI JSON and safe 404. Representative database-backed load is still P5-05.

### ✅ P1-03 · Define global and Business ownership

- [x] 🛠️ Logical registry of identity, directory, authority and operations.
- 🔗 **Order** After the relevant outputs of P1-02 are available.
- 🧪 **Verify** Trace same-Business references and global identity boundaries.
- 📎 **Evidence** ARCHITECTURE §13.3.
- 📍 **Checkpoint** Added the logical ownership and constraints table for global identity, Business resources, workflow and operations. Physical schema remains P2-06.

### ✅ P1-04 · Specify transport contract

- [x] 🛠️ Versioned routes, input schemas, safe errors and client artifacts.
- 🔗 **Order** After the relevant outputs of P1-03 are available.
- 🧪 **Verify** Confirm validation/conflict behavior and stable generated contracts.
- 📎 **Evidence** Typed OpenAPI and CI.
- 📍 **Checkpoint** Documented versioned routes, action metadata, errors and retry contracts. Liveness, OpenAPI and safe errors are verified through the real adapter.

### ✅ P1-05 · Design runtime authority

- [x] 🛠️ Verified caller, active membership, RBAC, ABAC and owner constraints.
- 🔗 **Order** After the relevant outputs of P1-04 are available.
- 🧪 **Verify** Walk allowed, denied, missing-data and owner-only cases.
- 📎 **Evidence** AC-05, AC-07 and AC-20.
- 📍 **Checkpoint** Recorded active versus snapshotted authority, Business and field scope, principal boundaries and denial examples. The caller and Business primitive has executable tests.

### ✅ P1-06 · Design PostgreSQL scope and roles

- [x] 🛠️ Explicit Business predicates, transaction-local scope and role matrix.
- 🔗 **Order** After the relevant outputs of P1-05 are available.
- 🧪 **Verify** Prove RLS fails closed for unset or foreign scope in an isolated database when authorized.
- 📎 **Evidence** DEP-07 and AC-05.
- 📍 **Checkpoint** Defined the role matrix and passed the disposable PostgreSQL fixture for unset and foreign scope, cross-Business writes, transaction context reuse and denied TRUNCATE. No OP schema was applied. Native server/pool proof is P2-07.

### ✅ P1-07 · Design identifiers and exact values

- [x] 🛠️ Epoch plus suffix allocator contract and integer minor units.
- 🔗 **Order** After the relevant outputs of P1-06 are available.
- 🧪 **Verify** Check rollover, clock revisit, overflow and serializations.
- 📎 **Evidence** Allocator and money fixtures.
- 📍 **Checkpoint** Documented shared epoch counter, suffix encoding, signed storage range and exact INR wire values. Local formatter/parser tests passed; persisted allocator remains P2-08.

### ✅ P1-08 · Design command lifecycles

- [x] 🛠️ Expected versions, idempotency, held approvals and typed links.
- 🔗 **Order** After the relevant outputs of P1-07 are available.
- 🧪 **Verify** Trace simultaneous retries, expiry and approval state conflicts.
- 📎 **Evidence** AC-06, AC-20 and AC-21.
- 📍 **Checkpoint** Traced key races, rollback, response expiry, approval-version conflicts and historical authorization. Retention durations await verified adapter retry horizons; persistence remains P2-18/P3-16.

### ✅ P1-09 · Design workflow execution

- [x] 🛠️ Claim attempts, retries, safe events and authority snapshots.
- 🔗 **Order** After the relevant outputs of P1-08 are available.
- 🧪 **Verify** Work through lost acknowledgement and stale workers.
- 📎 **Evidence** AC-07, AC-13 and AC-21.
- 📍 **Checkpoint** Worked through stale generation, lost acknowledgement, early duplicate events and role revocation using AC-07/13/21. Worker persistence still P2-19.

### ✅ P1-10 · Design publication scope

- [x] 🛠️ Transitive graph, ongoing blockers and lock ordering.
- 🔗 **Order** After the relevant outputs of P1-09 are available.
- 🧪 **Verify** Trace both orders of a concurrent start and publication.
- 📎 **Evidence** AC-04 and AC-14.
- 📍 **Checkpoint** Traced both lock orders, dependency removal, unrelated starts, terminal blockers and an explicit publication retry. Transactional proof remains P3-09.

### ✅ P1-11 · Design client channel boundaries

- [x] 🛠️ Flutter operator app, responsive QR and representative desktop.
- 🔗 **Order** After the relevant outputs of P1-10 are available.
- 🧪 **Verify** Check continuation, route exposure and configured action metadata.
- 📎 **Evidence** AC-08 and AC-24.
- 📍 **Checkpoint** Mapped Flutter operator, QR customer and desktop representative identities and denial paths, including stale actions and account switching. Client implementation remains Phase 3.

### ✅ P1-12 · Probe providers and file inspection

- [x] 🛠️ Dependency matrix and sandbox test intent for Google, FCM/APNs, Gmail, Razorpay and Cloudinary.
- 🔗 **Order** After the relevant outputs of P1-11 are available.
- 🧪 **Verify** Record which checks need account authorization and test data.
- 📎 **Evidence** DEP-02, DEP-03 and DEP-05.
- 📍 **Checkpoint** Recorded account, device, recipient and file inspection prerequisites from provider documentation. Connected probes and selected-plan inspection are still outstanding; no credentials were used.

### ✅ P1-13 · Design operational budgets

- [x] 🛠️ Fixture, cold/warm measurement method and client support window.
- 🔗 **Order** After the relevant outputs of P1-12 are available.
- 🧪 **Verify** Keep architecture targets distinct from collected observations.
- 📎 **Evidence** AC-12, AC-18 and AC-19.
- 📍 **Checkpoint** Defined repeatable synthetic performance, dispatch, compatibility and restore evidence. These are verification procedures, not measured results or a commercial target change.

## 🔐 Secure foundation · Phase 2

Build shared runtime controls without touching existing data.

### ✅ P2-01 · Initialize reproducible OP tooling

- [x] 🛠️ New isolated Node project, lockfile, strict types and formatting command.
- 🔗 **Order** Local design boundary from Phase 1.
- 🧪 **Verify** Install from lock and verify original worktree has no application diff.
- 📎 **Evidence** Tooling reports.
- 📍 **Checkpoint** Installed pinned dependencies into the clean worktree and verified declared package versions with npm ls. package-lock.json records the install.

### ✅ P2-02 · Define protected caller and Business checks

- [x] 🛠️ Default-deny server primitive for Business scope and caller type.
- 🔗 **Order** After the relevant outputs of P2-01 are available.
- 🧪 **Verify** Reject a valid business ID paired with another authority or caller.
- 📎 **Evidence** Focused policy tests and AC-20.
- 📍 **Checkpoint** Verified valid scope and denial for cross-Business, inactive authority, unsupported caller, malformed IDs and missing exact permission. Full OAuth and RBAC/ABAC resolution remain separate tasks.

### ✅ P2-03 · Implement exact identifiers and wire checks

- [x] 🛠️ Pure target ID formatter and validator as precursor to transactional allocation.
- 🔗 **Order** After the relevant outputs of P2-02 are available.
- 🧪 **Verify** Cover A, Z, AA and revisit-safe formatting without float conversion.
- 📎 **Evidence** Focused identifier tests.
- 📍 **Checkpoint** Verified exact epoch IDs, A–Z rollover, invalid wire values and large precision-safe strings. Transactional allocation remains P2-08.

### ✅ P2-04 · Implement exact INR value parsing

- [x] 🛠️ Wire-safe minor-unit strings and bigint arithmetic.
- 🔗 **Order** After the relevant outputs of P2-03 are available.
- 🧪 **Verify** Reject fractions, unsafe numbers and noncanonical inputs.
- 📎 **Evidence** Focused money tests.
- 📍 **Checkpoint** Verified bigint arithmetic, wire precision, rejection of fractional and numeric inputs, and storage overflow.

### ✅ P2-05 · Add PostgreSQL transaction boundary

- [x] 🛠️ Dedicated client with local verified Business scope and cleanup.
- 🔗 **Order** After the relevant outputs of P2-04 are available.
- 🧪 **Verify** Exercise commit, rollback, failed cleanup and connection reuse without real credentials.
- 📎 **Evidence** Scope transaction tests.
- 📍 **Checkpoint** Synthetic clients verify parameterized local Business/actor scope, same-client sequencing, rollback, discard on rollback failure and context reuse. PostgreSQL role and RLS evidence remains P2-07.

### ✅ P2-06 · Prepare initial OP database schema

- [x] 🛠️ Additive raw PostgreSQL schema and constraints for a new target database.
- 🔗 **Order** After the relevant outputs of P2-05 are available.
- 🧪 **Verify** Review scripts and dependency order before any authorized execution.
- 📎 **Evidence** Schema design and AC-05.
- 📍 **Checkpoint** Authored the first raw PostgreSQL schema review artifact. Checked creation order, forced Business RLS, composite references and lack of destructive statements. No OP schema was executed.

### ✅ P2-07 · Prove OP database isolation

- [x] 🛠️ Local synthetic two-Business integration harness.
- 🔗 **Order** After the relevant outputs of P2-06 are available.
- 🧪 **Verify** Verify explicit predicates, RLS, cross-Business FKs and runtime role privilege.
- 📎 **Evidence** AC-05.
- 📍 **Checkpoint** Verified two-Business isolation through the pg pool against disposable PostgreSQL, including same-connection reuse, unset scope, forced RLS, explicit predicates, composite foreign keys and role privileges. Full OP schema and external native-server validation remain unverified.

### ✅ P2-08 · Build transactional ID allocation

- [x] 🛠️ Persistence and lock for every epoch bucket.
- 🔗 **Order** After the relevant outputs of P2-07 are available.
- 🧪 **Verify** Allocate concurrently and revisit an earlier epoch across restarts.
- 📎 **Evidence** Allocator concurrency and restore evidence.
- 📍 **Checkpoint** Independent native PostgreSQL 18 clients contended on one epoch counter; the earlier epoch retained its sequence after PostgreSQL restart. Reproduce with scripts/test-native-races.mjs.

### ✅ P2-09 · Build Google identity verification

- [x] 🛠️ Global user mapping from verified provider subject.
- 🔗 **Order** After the relevant outputs of P2-08 are available.
- 🧪 **Verify** Reject wrong audience, issuer or invalid nonce and keep PII out of output.
- 📎 **Evidence** Synthetic identity verification.
- 📍 **Checkpoint** Signed Google claim tests and the pg repository fixture verify bound nonce, wrong client context, expiry, same-intent replay, single global subject binding, rollback and no PII in service output. HTTP cookie/session integration and live Google remain pending.

### ✅ P2-10 · Build session issuance and recovery

- [x] 🛠️ Secure app and cookie transport plus per-session and account revocation.
- 🔗 **Order** After the relevant outputs of P2-09 are available.
- 🧪 **Verify** Test concurrent refresh rotation and replay handling.
- 📎 **Evidence** AC-08 and AC-15.
- 📍 **Checkpoint** Real loopback HTTP plus disposable pg fixtures passed browser origin and secure cookie controls, mobile token isolation, access expiry, refresh reuse, one-session and account-wide revocation. Identity composition is opt-in; live OAuth, deployed TLS and Flutter secure storage remain later gates.

### ✅ P2-11 · Model Business creation and claims

- [x] 🛠️ Owner-created and representative-created draft paths.
- 🔗 **Order** After the relevant outputs of P2-10 are available.
- 🧪 **Verify** Require intended verified acceptance before activating represented Business.
- 📎 **Evidence** Onboarding scenario.
- 📍 **Checkpoint** Tested direct owner setup, denied representative access, ownerless representative draft, intended verified ownership, wrong-Business and wrong-account denial, idempotent retries, and rollback on audit failure. Onboarding remains an internal service pending grant resolution and route integration.

### ✅ P2-12 · Implement canonical people and companies

- [x] 🛠️ Profiles, teams, capacities and contact delegation.
- 🔗 **Order** After the relevant outputs of P2-11 are available.
- 🧪 **Verify** Reject ambiguous linking and unauthorized representation without merging history.
- 📎 **Evidence** AC-09.
- 📍 **Checkpoint** Verified canonical people and companies, scoped idempotency, independent capacities, staff-only flat teams, ambiguous/foreign association denial, intended explicit contact acceptance and limited delegation. Audit rejects destructive writes. Public routes await trusted authority wiring.

### ✅ P2-13 · Implement membership and invitations

- [x] 🛠️ Idempotent invitation and join/approve commands.
- 🔗 **Order** After the relevant outputs of P2-12 are available.
- 🧪 **Verify** Test terminal token use, user mismatch and Business fences.
- 📎 **Evidence** Invitation API tests.
- 📍 **Checkpoint** Verified Business-scoped single-use, revoked and expired staff invitations, verified canonical linking, ordinary role delegation limits, pending self-requests and authorized approval. Retries are scoped and no raw invite token is persisted in command results. Public HTTP authority and delivery are later gates.

### ✅ P2-14 · Implement protected ownership

- [x] 🛠️ Direct owner, transfer and last-owner invariant.
- 🔗 **Order** After the relevant outputs of P2-13 are available.
- 🧪 **Verify** Race two removal operations and verify the sole active owner survives.
- 📎 **Evidence** Owner concurrency suite.
- 📍 **Checkpoint** Independent native PostgreSQL 18 transactions simultaneously waited to revoke separate owners. Exactly one revocation committed and one active owner remained. The scoped transfer, audit and notification intent tests also passed.

### ✅ P2-15 · Implement representatives and grants

- [x] 🛠️ Audited scoped expiry, renewal and revocation.
- 🔗 **Order** After the relevant outputs of P2-14 are available.
- 🧪 **Verify** Confirm configuration grant does not imply support operations.
- 📎 **Evidence** Representative access tests.
- 📍 **Checkpoint** Verified direct-owner grant authorization, 24-hour default, explicit durations, configuration-only scopes, separate read-role access, expiration, renewal, revocation and audit. Actual platform representative directory and desktop/owner screens remain integration work.

### ✅ P2-16 · Implement RBAC and structured ABAC

- [x] 🛠️ Versioned policy evaluation and safe diagnostics.
- 🔗 **Order** After the relevant outputs of P2-15 are available.
- 🧪 **Verify** Run allow/deny, missing selectors, team and related-field tests.
- 📎 **Evidence** Authorization suite.
- 📍 **Checkpoint** Verified current direct/team roles, Business-only owner precedence, versioned nested typed ABAC, missing-fact denial, independent field and resource checks and safe forbidden results. Policy publication UI and dispatcher integration remain subsequent work.

### ✅ P2-17 · Implement scoped audit and event writes

- [x] 🛠️ Immutable audit, event/caller contract and one commit boundary.
- 🔗 **Order** After the relevant outputs of P2-16 are available.
- 🧪 **Verify** Force rollback and confirm neither history nor state survives partly.
- 📎 **Evidence** Atomicity checks.
- 📍 **Checkpoint** Directory commands write state, actor/caller audit and minimal versioned outbox rows in one scoped transaction. Injected outbox failure rolled back state, audit and replay metadata; retry committed once. Delivery remains later work.

### ✅ P2-18 · Implement durable effect registry

- [x] 🛠️ Scoped request hash, stored response and durable deduplication.
- 🔗 **Order** After the relevant outputs of P2-17 are available.
- 🧪 **Verify** Test conflict, response expiry and effect replay.
- 📎 **Evidence** AC-06 and AC-21.
- 📍 **Checkpoint** Verified a durable scoped effect and a separate replay artifact: identical requests replay, changed requests conflict, and after simulated response expiry the original effect and outbox remain singular. Runtime cannot purge responses. Cleanup policy and workflow/provider integration are pending.

### ✅ P2-19 · Build queue claims and work leasing

- [x] 🛠️ PostgreSQL job claiming, fencing and scheduled occurrences.
- 🔗 **Order** After the relevant outputs of P2-18 are available.
- 🧪 **Verify** Race heartbeat and reclaim, and test stale acknowledgement.
- 📎 **Evidence** AC-17 and AC-21.
- 📍 **Checkpoint** Native PostgreSQL 18 verified independent SKIP LOCKED claims, expired heartbeat versus reclaim and rejected stale acknowledgement. Synthetic fixture also verifies occurrence deduplication and review outcomes. Production scheduling remains DEP-01.

### ✅ P2-20 · Implement work authority continuity

- [x] 🛠️ Active grants for new work and bounded snapshots for ongoing runs.
- 🔗 **Order** After the relevant outputs of P2-19 are available.
- 🧪 **Verify** Compare disabled-user continuation with new unauthorized starts.
- 📎 **Evidence** AC-07.
- 📍 **Checkpoint** Verified current start authorization versus pinned Business, workflow/command version, record, fields and actor facts. Staff revocation denies new work; declared continuation with a current worker claim survives. Foreign resources, undeclared descendants, stale claims and rolled-back writes were denied or recovered without duplicated effects.

### ✅ P2-21 · Build protected command dispatcher

- [x] 🛠️ Caller catalogue, target authorization, version checks and typed errors.
- 🔗 **Order** After the relevant outputs of P2-20 are available.
- 🧪 **Verify** Verify unsupported import or workflow call fails server-side.
- 📎 **Evidence** AC-20.
- 📍 **Checkpoint** Verified versioned typed commands through a real authenticated loopback HTTP route and pinned worker entry. Tests reject forged callers, unsupported import/workflow entry, foreign ownership, hidden input, stale versions and conflicting retries. Successful replay preserves one effect, and worker completion retains the original actor.

### ✅ P2-22 · Verify secure foundation exit

- [x] 🛠️ Combined tests and reviewed privilege matrix.
- 🔗 **Order** After the relevant outputs of P2-21 are available.
- 🧪 **Verify** Check synthetic tenant fencing, owner invariants, crash recovery and compatibility.
- 📎 **Evidence** Phase 2 evidence record.
- 📍 **Checkpoint** Phase 2 local exit verified: 33 tests passed, including tenant fencing, final-owner protection, rollback/retry and existing versioned HTTP and wire contracts. Native PostgreSQL 18.7 passed independent ID allocation with restart, simultaneous owner removal and fenced worker contention. Type checking, formatting, production dependency audit and privilege review passed. The deployment schema, live providers and rolling release compatibility remain unverified.

## 🧩 Builder, workflow and channels · Phase 3

Deliver a publishable configured module and a secure customer QR journey.

### ✅ P3-01 · Build definition registry

- [x] 🛠️ Immutable published versions and stable field identifiers.
- 🔗 **Order** Prior phase exit and applicable architecture gate.
- 🧪 **Verify** Rename and archive without losing records or field history.
- 📎 **Evidence** AC-04.
- 📍 **Checkpoint** Verified protected HTTP rename and archive append whole immutable revisions with stable field IDs, actor and durable effect links. The original label and value still resolve through a pinned synthetic published record. Tests passed for stale edits, exact replay, conflicting requests, delegated field scope, foreign IDs, and runtime attempts to overwrite or publish. The schema draft was not applied; live publication remains P3-09.

### ✅ P3-02 · Implement blank module creation

- [x] 🛠️ New scoped type, field palette and command registration.
- 🔗 **Order** After the relevant outputs of P3-01 are available.
- 🧪 **Verify** Create a working module from blank using only visual controls.
- 📎 **Evidence** AC-03.
- 📍 **Checkpoint** Verified the guided Flutter controls for blank draft creation, adding a relationship, sample preview, explicit publication, activation retry and saving two linked records. Widget tests checked stable keys after an uncertain write. The protected API integration separately exercised publication, readiness and persistent same-Business links on synthetic PostgreSQL. Physical-device verification remains later.

### ✅ P3-03 · Validate fields and custom stages

- [x] 🛠️ Typed values, uniqueness, statuses and conditional requirements.
- 🔗 **Order** After the relevant outputs of P3-02 are available.
- 🧪 **Verify** Reject over-limit input and protected state mutation through custom fields.
- 📎 **Evidence** AC-14 and AC-20.
- 📍 **Checkpoint** Verified protected API authoring of typed defaults and conditional stage requirements. Record creation requires a current active pinned publication and checks field/stage permissions, exact INR and decimal values, calendar dates, required values and scoped transactional uniqueness. Synthetic tests verified draft and foreign type denials, stale revisions, hidden or archived fields, protected-state input rejection, exact replay and rollback after a unique conflict. Choice, media, relationships and calculations still use their own implementation gates. Publication/activation was fixture-seeded.

### ✅ P3-04 · Implement relationship validation

- [x] 🛠️ Cardinality, same-Business reference and reverse view.
- 🔗 **Order** After the relevant outputs of P3-03 are available.
- 🧪 **Verify** Reject invalid links and preserve relation history under retries.
- 📎 **Evidence** AC-04 and AC-05.
- 📍 **Checkpoint** Verified protected relationship authoring and record creation with one-to-one, one-to-many and many-to-many constraints. Tests denied foreign targets, wrong target types, duplicates, unauthorized targets, draft-only fields and stale configuration. The reverse route rechecks both record permissions and the source field, suppresses hidden links, and retains prior links after archival and replay. Checked against synthetic published data; production publication and query performance remain open.

### ✅ P3-05 · Build calculations

- [x] 🛠️ Typed arithmetic, date operations and related aggregates.
- 🔗 **Order** After the relevant outputs of P3-04 are available.
- 🧪 **Verify** Check cycles, missing values, limits and permission-filtered derivation.
- 📎 **Evidence** AC-14.
- 📍 **Checkpoint** Verified protected calculation authoring and reads pinned to a record publication. Tests passed for exact decimals, calendar date differences, missing inputs, division faults, cycle detection, bounded expression traversal, and related aggregates filtered by current record and field permissions. Draft formulas stay unavailable on published records until publication. Required formulas in future command/action specifications use the evaluation outcome; the current authoring surface creates read-only formulas.

### ✅ P3-06 · Build queries and saved views

- [x] 🛠️ Stable cursors, typed filters, authorized search and preference storage.
- 🔗 **Order** After the relevant outputs of P3-05 are available.
- 🧪 **Verify** Test sorted ties, forbidden fields and stale visibility.
- 📎 **Evidence** AC-05 and AC-24.
- 📍 **Checkpoint** Verified scoped list queries with typed equality, text search, stable timestamp/ID sort, and signed cursors bound to actor, Business, type, definition and criteria. Tests checked cross-Business denial, tied timestamps, tampered or foreign cursors, live revocation between pages, hidden filter values, saved-view privacy and replay. Custom column sorting, multiple-version rollout and representative scale measurements remain open.

### ✅ P3-07 · Build draft and dependency diff

- [x] 🛠️ Scoped draft, where-used, impact and conflict display.
- 🔗 **Order** After the relevant outputs of P3-06 are available.
- 🧪 **Verify** Verify authorized dependency results and transitive calculation/workflow impacts.
- 📎 **Evidence** AC-14.
- 📍 **Checkpoint** Verified draft/published field diffs, broken-reference warnings and transitive where-used across related module calculations and declared workflow field dependencies. Tests rejected foreign modules, omitted hidden paths, and excluded superseded workflows. Workflow dependency rows were synthetic; workflow authoring will populate them at P3-12.

### ✅ P3-08 · Build synthetic preview

- [x] 🛠️ Saved scenarios, simulated providers and controllable clock.
- 🔗 **Order** After the relevant outputs of P3-07 are available.
- 🧪 **Verify** Verify no operational writes or delivery from preview and required negative cases pass.
- 📎 **Evidence** AC-04 and AC-14.
- 📍 **Checkpoint** Verified auth-scoped synthetic scenarios bound to the draft revision. Tests covered accepted, invalid and denied inputs, replay and conflict, foreign/stale definitions, fixed-clock notification scheduling, uncertain payments and mismatched expected outcomes. The fixture confirmed zero operational records and provider outbox effects. Workflow-specific scenarios still need the workflow engine and publication gate.

### ✅ P3-09 · Build publication transitions

- [x] 🛠️ Atomic affected-work gate and validated restoration version.
- 🔗 **Order** After the relevant outputs of P3-08 are available.
- 🧪 **Verify** Race publication and a new affected execution and verify unrelated work proceeds.
- 📎 **Evidence** AC-04.
- 📍 **Checkpoint** Verified explicit publication with revision-bound preview, transitive relationship/calculation/workflow scope, immutable restore-as-draft and atomic active revision advancement. HTTP cases passed for stale/foreign/forbidden requests, rejected force publish, failed preview, blocked-and-retried publication and replay. Native independent connections verified affected starts block publication, unrelated starts proceed and stale starts lose after a publication. Attendance, subscription and approval services still need to register their real work through the gate when implemented.

### ✅ P3-10 · Build templates

- [x] 🛠️ Independent config copies with empty teams and new target QR identifiers.
- 🔗 **Order** After the relevant outputs of P3-09 are available.
- 🧪 **Verify** Reject copying live actors, secrets, grants or QR resources.
- 📎 **Evidence** Template isolation tests.
- 📍 **Checkpoint** Verified immutable configuration-only template preview and explicit apply through HTTP. Imports allocate independent draft module, field, stage, role, empty team and QR-purpose identifiers. Tests rejected source QR IDs, identities, live grants, credentials, foreign previews and duplicate confirmation. Workflow/report template entries depend on those authoring contracts; no live QR destination or provisioning was invoked.

### ✅ P3-11 · Build readiness and activation

- [x] 🛠️ Explicit activation state with idempotent readiness steps.
- 🔗 **Order** After the relevant outputs of P3-10 are available.
- 🧪 **Verify** Fail midway, retry, and block new starts until ready.
- 📎 **Evidence** AC-23.
- 📍 **Checkpoint** Verified a draft through preview and publication, pending activation with missing entitlement, inactive dependency and unverified provider, partial readiness, successful recovery, replay and scoped related records. New starts stayed unavailable until active and were denied after provider revocation; historical link reads still worked. Disabling checked active dependencies and ongoing work. Real entitlement provisioning and provider verification remain separate production gates.

### ✅ P3-12 · Build workflow definition validator

- [x] 🛠️ Typed events and commands, graph checks, permissions and obligations.
- 🔗 **Order** After the relevant outputs of P3-11 are available.
- 🧪 **Verify** Reject recursion, bad event versions and paths with unresolved obligations.
- 📎 **Evidence** AC-13, AC-14 and AC-22.
- 📍 **Checkpoint** Verified typed workflow drafts against server-owned, versioned event and command catalogues. Tests reject retired/internal/unknown versions, invalid waits, unsupported callers, cycles, cross-workflow recursion, unresolved or mismatched obligations, unauthorized command design and foreign field IDs. Valid drafts bind to the authorized module revision and replay once. Runtime workflow publication must revalidate the draft and relevant preview evidence before live starts.

### ✅ P3-13 · Build workflow engine steps

- [x] 🛠️ Persist bounded child steps, branch decisions, parallel progress and work identity.
- 🔗 **Order** After the relevant outputs of P3-12 are available.
- 🧪 **Verify** Restart from checkpoint without redoing completed effects.
- 📎 **Evidence** AC-06 and AC-07.
- 📍 **Checkpoint** Verified fenced graph starts against a pinned synthetic published version. Parallel branches received distinct stable jobs; only the selected failure branch ran; the join waited for both lanes. Tests covered altered inputs, wrong-job and foreign access, atomic rollback, worker reconstruction and recovery of a committed final node without repeating the effect. Workflow publication remains separate.

### ✅ P3-14 · Build wait and event correlation

- [x] 🛠️ Bounded early event matching, occurrence keys and timeout.
- 🔗 **Order** After the relevant outputs of P3-13 are available.
- 🧪 **Verify** Check wrong Business, duplicate and out-of-order events.
- 📎 **Evidence** AC-13.
- 📍 **Checkpoint** Verified scoped versioned intake, bounded early matching, durable timeouts, duplicate/conflicting receipts and one-time consumption per run. Native PostgreSQL exercised both event/wait arrival orders on independent connections. Synthetic service checks rejected the wrong Business/version and prevented expired, old and already-consumed events from entering the next branch. Provider adapters and production reconciliation scheduling remain later work.

### ✅ P3-15 · Build tasks and approvals

- [x] 🛠️ Atomic claim, delegated acceptance, any/all/threshold and deadlines.
- 🔗 **Order** After the relevant outputs of P3-14 are available.
- 🧪 **Verify** Race claims and reject configured self-approval.
- 📎 **Evidence** AC-14.
- 📍 **Checkpoint** Verified protected task claims, explicit delegation acceptance, immutable votes, any/all/threshold approval outcomes and server deadlines. Tests rejected self-approval, foreign task openings, unauthorized acceptance, duplicate/conflicting votes and expired claims. Native independent PostgreSQL sessions confirmed simultaneous claims commit one claimant and one audit row. Open tasks keep their workflow run unfinished. Held intent and execution authorization are P3-16.

### ✅ P3-16 · Build held intents and run recovery

- [x] 🛠️ Exact intent bind, live revalidation, typed run progress and audited recovery.
- 🔗 **Order** After the relevant outputs of P3-15 are available.
- 🧪 **Verify** Change state or worker claim after approval and observe conflict safely.
- 📎 **Evidence** AC-20 and AC-21.
- 📍 **Checkpoint** Verified protected intent creation, server-resolved approval policy, separate authorized vote, exact input/version/step binding, stale lease denial and one durable execution receipt. Added scoped timelines and audited retry of exhausted transient work with a fresh retry allowance and monotonic claim generation. Tests denied uncertain external retries and foreign access and preserved one effect after acknowledgement retry. Live workflow publication and provider reconciliation remain separate.

### ✅ P3-17 · Build Flutter app shell

- [x] 🛠️ Localized auth, active Business, permission-aware navigation and safe stale state.
- 🔗 **Order** After the relevant outputs of P3-16 are available.
- 🧪 **Verify** Use Android or iOS test targets and verify Business cache separation.
- 📎 **Evidence** AC-07 and AC-15.
- 📍 **Checkpoint** Verified the localized Android shell, active Business switching, unsaved-draft confirmation, revoked affordances, offline read-only state and sign-out on the API 37 emulator. The native vault wrote, read and removed a synthetic refresh secret, and the native Google bridge rejected missing configuration. Scoped API and host session tests also passed. Configured iOS Keychain entitlements. Live Google sign-in and iOS build/device verification remain open.

### ✅ P3-18 · Build Flutter operator workspace

- [x] 🛠️ Scoped combined workspace, drafts, inbox and action views.
- 🔗 **Order** After the relevant outputs of P3-17 are available.
- 🧪 **Verify** Check loading, forbidden, pending, partial and confirmed behaviors.
- 📎 **Evidence** AC-14 and AC-24.
- 📍 **Checkpoint** Scoped workspace projects eligible inbox tasks with current server action and version, private actor drafts, and independent partial failures. Flutter tests passed loading, forbidden, pending, confirmation and autosave. Loopback tests denied foreign and stale actions, denied unauthorized field clears, and verified idempotent saves, explicit clears, and partial reads with synthetic data. File attachment and operational Submit follow their own contracts.

### ✅ P3-19 · Build React customer QR channel

- [x] 🛠️ Server-scoped permanent QR, purpose continuation and session reuse.
- 🔗 **Order** After the relevant outputs of P3-18 are available.
- 🧪 **Verify** Scan on phone and desktop, switch account and reject changed IDs.
- 📎 **Evidence** AC-08.
- 📍 **Checkpoint** Implemented the responsive React customer entry and automatic permanent QR identifiers for Business, person and configured module purpose. Loopback tests verified scoped lookup, safe public disclosure, targeted verified-email association, wrong and ambiguous accounts, stale targets, altered IDs and one audit/outbox effect on replay. Chromium verified desktop and phone viewport entry, silent refresh, explicit Google account switching with the same URL and unknown-link isolation using synthetic identity. Physical-camera scans and live Google remain release validation. Configured action schemas are P3-21.

### ✅ P3-20 · Build representative desktop configuration

- [x] 🛠️ Authorized QR/link handoff, responsive editor and preview/publish.
- 🔗 **Order** After the relevant outputs of P3-19 are available.
- 🧪 **Verify** Verify expired grants and server denial on direct paths.
- 📎 **Evidence** AC-04 and AC-05.
- 📍 **Checkpoint** Added the authenticated React desktop configuration handoff and scoped editor for module drafts, fields, synthetic preview and explicit publication. The distinct representative caller rechecks active representative eligibility and live owner-granted scopes before reads and commands. Loopback tests passed foreign Business and module denial, read-only and expired grants, direct operational command denial, version conflicts, exact preview gating and idempotent publication. Chromium covered field editing, uncertain response retry with the original key, preview, confirmation and expiry. Live Google and the broader connected workflow editing palette remain unverified.

### ✅ P3-21 · Build action availability transport

- [x] 🛠️ Current allowed actions, schemas and privacy-safe blocker explanations.
- 🔗 **Order** After the relevant outputs of P3-20 are available.
- 🧪 **Verify** Submit after version change and refresh the affordances.
- 📎 **Evidence** AC-24.
- 📍 **Checkpoint** Published customer form releases declare customer-visible fields for an exact Business, QR purpose, record type and active definition revision. The selected fields and current versions drive the React form; submissions independently recheck linked customer access, the publication and readiness. Flutter inbox actions now include explicit input schemas. Loopback and Chromium tests passed absent release, hidden fields, direct foreign requests, stale and refreshed actions, and stable-key replay with one audited record and outbox effect. Flutter analysis and all seven host tests passed. Live release and provider behavior remain later gates.

### ✅ P3-22 · Verify engine and channel exit

- [x] 🛠️ Working blank-module and QR scenarios on synthetic data.
- 🔗 **Order** After the relevant outputs of P3-21 are available.
- 🧪 **Verify** Run compatible contract, permission, localization and representative-device checks.
- 📎 **Evidence** Phase 3 evidence record.
- 📍 **Checkpoint** Verified the synthetic Phase 3 exit. Real Chromium desktop and phone-viewport sessions reached the loopback Nest API with scoped PostgreSQL fixtures. The representative created a blank module, edited and previewed the configured module, published it, and released selected fields. The customer submitted through the permanent QR, and a foreign Business account received no form. All 57 backend, six Chromium, seven Flutter host and two Android emulator tests passed. Native PostgreSQL verified allocator restart and contention, final-owner protection, worker fencing, publication races, task claims and workflow wait ordering. Type checking, formatting and dependency audits passed. Live Google sign-in, physical-camera scanning and iOS remain unverified. The broader visual workflow editor and workflow publication remain open product work. No OP schema draft was executed.

## 💼 Connected operations · Phase 4

Connect attendance, subscriptions, finance, delivery and data tools.

### ✅ P4-01 · Build private file lifecycle

- [x] 🛠️ Post-Save upload, private inspection and idempotent association.
- 🔗 **Order** Prior phase exit and applicable architecture gate.
- 🧪 **Verify** Exercise failed upload, forbidden download and switching Business during retry.
- 📎 **Evidence** AC-10 and AC-15.
- 📍 **Checkpoint** Private file metadata is reserved in the record Save transaction. Flutter keeps selection local, starts parallel uploads after the saved receipt and retains failed jobs under the original session, Business and record across switching. The binary API rechecks scoped permissions and exact digest/length, keeps originals private, creates WebP at quality 60 and exposes only ready content. Loopback tests passed provider interruption, replay, staged quarantine, inspection, rejected content and forbidden downloads. Eight Flutter tests passed including Save timing and scoped retry. Cloudinary transport was verified with synthetic responses. Live authenticated delivery and launch document-scanner certification remain open under DEP-05/07 and QF-046/063.

### ✅ P4-02 · Build attendance policy resolution

- [x] 🛠️ Business default, prioritized role rules and per-person overrides.
- 🔗 **Order** After the relevant outputs of P4-01 are available.
- 🧪 **Verify** Test ALL/ANY, ambiguous priorities, timezone and session policy snapshot.
- 📎 **Evidence** AC-01.
- 📍 **Checkpoint** Implemented append-only attendance policy publication with explicit Business, role and person bindings, scoped replay, and optimistic revisions. The read entry resolves person override, highest active direct/team role, then Business default. Tests verified mandatory ALL and ANY alternatives, rejected ties introduced at publication and by changed assignments, denied foreign IDs and unauthorized staff, and proved that a retained snapshot keeps its policy and timezone after settings change. Biometric methods remain deferred. Session persistence uses this snapshot in P4-04.

### ✅ P4-03 · Build attendance evidence

- [x] 🛠️ Nonbiometric QR, location and approved selfie validation.
- 🔗 **Order** After the relevant outputs of P4-02 are available.
- 🧪 **Verify** Reject stale and out-of-scope evidence, and preserve originals.
- 📎 **Evidence** AC-01 and AC-15.
- 📍 **Checkpoint** Added protected evidence capture and original-session uploads. The server checks the scoped QR as navigation context, timestamps/geofence/accuracy for location, and exact upload digest and supported image content for nonbiometric selfies. Originals and WebP previews remain private. Loopback tests denied foreign permissions, wrong QR, old and inaccurate location, claimed outcomes, changed bytes and expired evidence. Replays retained one capture and one verification audit. Live device capture and approved provider delivery remain unverified.

### ✅ P4-04 · Build attendance punches

- [x] 🛠️ Server timestamps and one open session with locked idempotent commands.
- 🔗 **Order** After the relevant outputs of P4-03 are available.
- 🧪 **Verify** Race duplicate punches, shift across midnight and verify correction audit.
- 📎 **Evidence** AC-01 and AC-06.
- 📍 **Checkpoint** Protected punch commands store server timestamps, enforce one open Business-person session and retain the original policy and timezone for clock-out. Corrections append a reasoned version to immutable original punches. Loopback tests verified same-key replay, stale and foreign attempts, overnight local days, policy changes mid-session and correction history. Independent native PostgreSQL sessions shared one clock-in receipt and committed one of two competing clock-outs. Mobile attendance capture and live adoption remain unverified.

### ✅ P4-05 · Build subscription plans

- [x] 🛠️ Versioned terms and integer price validation.
- 🔗 **Order** After the relevant outputs of P4-04 are available.
- 🧪 **Verify** Edit a plan and prove prior assignments retain snapshots.
- 📎 **Evidence** AC-01.
- 📍 **Checkpoint** Verified scoped immutable plan revisions and exact INR minor units. Draft assignments pin a same-Business plan version and copy its terms. Concurrent edits produced one revision, stale assignments were rejected and retries preserved the original draft and price. The private file and attendance milestones also passed final regression. All 63 backend, six Chromium, eight Flutter host and two Android emulator tests passed, along with builds, formatting, type checks, dependency audit and native PostgreSQL races. Live Cloudinary delivery, approved document inspection and native attendance capture remain open. No OP schema was executed.

### 🔹 P4-06 · Build subscription lifecycle

- [ ] 🛠️ Draft, activate, pause, resume, complete and cancel command transitions.
- 🔗 **Order** After the relevant outputs of P4-05 are available.
- 🧪 **Verify** Race states and validate nonterminal publication blockers.
- 📎 **Evidence** AC-01 and AC-04.
- 📍 **Checkpoint** ⬜ Planned.

### 🔹 P4-07 · Build immutable ledger

- [ ] 🛠️ Charges, payments, waivers and linked corrections with exact amounts.
- 🔗 **Order** After the relevant outputs of P4-06 are available.
- 🧪 **Verify** Prove ledger reconstruction and scope across document and counterparty.
- 📎 **Evidence** AC-01 and AC-23.
- 📍 **Checkpoint** ⬜ Planned.

### 🔹 P4-08 · Build allocations and credit policy

- [ ] 🛠️ Partial and multi-document settlement with explicit credits.
- 🔗 **Order** After the relevant outputs of P4-07 are available.
- 🧪 **Verify** Race allocations, reject default overpayment and track pending proof.
- 📎 **Evidence** AC-06.
- 📍 **Checkpoint** ⬜ Planned.

### 🔹 P4-09 · Build manual payment verification

- [ ] 🛠️ Evidence upload, permissioned review, state and audit.
- 🔗 **Order** After the relevant outputs of P4-08 are available.
- 🧪 **Verify** Reject unsupported callers and avoid paid state on evidence submission.
- 📎 **Evidence** AC-15 and AC-20.
- 📍 **Checkpoint** ⬜ Planned.

### 🔹 P4-10 · Build stable receipts

- [ ] 🛠️ Transactional display number and issued snapshot with historical link.
- 🔗 **Order** After the relevant outputs of P4-09 are available.
- 🧪 **Verify** Replay confirmed payment and reproduce old receipt after presentation changes.
- 📎 **Evidence** AC-16.
- 📍 **Checkpoint** ⬜ Planned.

### 🔹 P4-11 · Build provider payment adapter

- [ ] 🛠️ Razorpay test flow, signature checks and merchant scoping.
- 🔗 **Order** After the relevant outputs of P4-10 are available.
- 🧪 **Verify** Test duplicate provider events and uncertain dispatch using approved sandbox credentials.
- 📎 **Evidence** DEP-02 and AC-06.
- 📍 **Checkpoint** ⬜ Planned.

### 🔹 P4-12 · Build refunds and reconciliation

- [ ] 🛠️ Reasoned undo postings, daily close and audited discrepancies.
- 🔗 **Order** After the relevant outputs of P4-11 are available.
- 🧪 **Verify** Verify refund cap and interrupted reconciliation with preserved ledger history.
- 📎 **Evidence** AC-16 and AC-21.
- 📍 **Checkpoint** ⬜ Planned.

### 🔹 P4-13 · Build notification delivery

- [ ] 🛠️ Authorized preference-aware dispatch with FCM/APNs and Gmail adapters.
- 🔗 **Order** After the relevant outputs of P4-12 are available.
- 🧪 **Verify** Verify no production recipients in test and deduplicate delivery.
- 📎 **Evidence** DEP-02 and AC-12.
- 📍 **Checkpoint** ⬜ Planned.

### 🔹 P4-14 · Build provider health

- [ ] 🛠️ Scoped status, safe errors and reconnect/reconcile controls.
- 🔗 **Order** After the relevant outputs of P4-13 are available.
- 🧪 **Verify** Exercise permission boundaries and connection degradation.
- 📎 **Evidence** AC-16.
- 📍 **Checkpoint** ⬜ Planned.

### 🔹 P4-15 · Build authorized imports

- [ ] 🛠️ Mapping, explicit confirmation, per-row identity and progress.
- 🔗 **Order** After the relevant outputs of P4-14 are available.
- 🧪 **Verify** Retry failed chunks and verify prior committed effects and scope.
- 📎 **Evidence** AC-16 and AC-17.
- 📍 **Checkpoint** ⬜ Planned.

### 🔹 P4-16 · Build authorized exports

- [ ] 🛠️ Stable scoped filters, current auth and expiring downloads.
- 🔗 **Order** After the relevant outputs of P4-15 are available.
- 🧪 **Verify** Revoke authorization between generation and download.
- 📎 **Evidence** AC-05 and AC-16.
- 📍 **Checkpoint** ⬜ Planned.

### 🔹 P4-17 · Build essential reports

- [ ] 🛠️ Permission-safe list and summary views for launch flows.
- 🔗 **Order** After the relevant outputs of P4-16 are available.
- 🧪 **Verify** Show partial/unknown data distinctly and validate total reproducibility.
- 📎 **Evidence** AC-01 and AC-24.
- 📍 **Checkpoint** ⬜ Planned.

### 🔹 P4-18 · Run cross-industry fixtures

- [ ] 🛠️ Gym, tiffin and restaurant-style examples from shared capabilities.
- 🔗 **Order** After the relevant outputs of P4-17 are available.
- 🧪 **Verify** Check dedicated configurations without specialist module dependencies.
- 📎 **Evidence** AC-01 through AC-03.
- 📍 **Checkpoint** ⬜ Planned.

### 🔹 P4-19 · Verify connected operations exit

- [ ] 🛠️ Integrated domain and approved provider test evidence.
- 🔗 **Order** After the relevant outputs of P4-18 are available.
- 🧪 **Verify** Run concurrent, duplicate, stale, failure and authorization scenarios.
- 📎 **Evidence** Phase 4 evidence record.
- 📍 **Checkpoint** ⬜ Planned.

## 🚦 Pilot and release readiness · Phase 5

Measure the approved targets and prove safe recovery before rollout.

### 🔹 P5-01 · Build operational observation

- [ ] 🛠️ Safe traces, failure metrics, queue age and redacted pilot diagnostics.
- 🔗 **Order** Prior phase exit and applicable architecture gate.
- 🧪 **Verify** Check failure visibility without PII or secrets.
- 📎 **Evidence** AC-12 and AC-17.
- 📍 **Checkpoint** ⬜ Planned.

### 🔹 P5-02 · Prepare incident and support response

- [ ] 🛠️ Responder, runbooks, auditable pause and privacy-safe support.
- 🔗 **Order** After the relevant outputs of P5-01 are available.
- 🧪 **Verify** Simulate loss of provider or workers and contain new starts.
- 📎 **Evidence** AC-18.
- 📍 **Checkpoint** ⬜ Planned.

### 🔹 P5-03 · Build release compatibility gates

- [ ] 🛠️ API/event/config consumer checks and supported version window.
- 🔗 **Order** After the relevant outputs of P5-02 are available.
- 🧪 **Verify** Exercise stale client and in-flight run across a compatible release.
- 📎 **Evidence** AC-18 and AC-22.
- 📍 **Checkpoint** ⬜ Planned.

### 🔹 P5-04 · Build pilot rollout controls

- [ ] 🛠️ Audited per-Business enable and safe pause independent of authorization.
- 🔗 **Order** After the relevant outputs of P5-03 are available.
- 🧪 **Verify** Pause new starts and preserve reconciliation and eligible continuation.
- 📎 **Evidence** AC-18.
- 📍 **Checkpoint** ⬜ Planned.

### 🔹 P5-05 · Benchmark representative load

- [ ] 🛠️ Ten Businesses, 100 active sessions and one 10,000-record fixture.
- 🔗 **Order** After the relevant outputs of P5-04 are available.
- 🧪 **Verify** Record warm p95, cold starts and fair batch behavior.
- 📎 **Evidence** AC-12 and AC-17.
- 📍 **Checkpoint** ⬜ Planned.

### 🔹 P5-06 · Verify delivery objectives

- [ ] 🛠️ Provider dispatch age and failure recovery under load.
- 🔗 **Order** After the relevant outputs of P5-05 are available.
- 🧪 **Verify** Separate accepted dispatch from device or inbox delivery.
- 📎 **Evidence** DEP-01 and AC-12.
- 📍 **Checkpoint** ⬜ Planned.

### 🔹 P5-07 · Prove isolated database restore

- [ ] 🛠️ Recover schema, allocator, effects and archived history in an isolated target.
- 🔗 **Order** After the relevant outputs of P5-06 are available.
- 🧪 **Verify** Measure RPO and RTO with synthetic data and verify tenant extraction.
- 📎 **Evidence** AC-11, AC-12 and AC-19.
- 📍 **Checkpoint** ⬜ Planned.

### 🔹 P5-08 · Prove private media recovery

- [ ] 🛠️ Binary and key recovery path with auditable scope.
- 🔗 **Order** After the relevant outputs of P5-07 are available.
- 🧪 **Verify** Verify missing evidence is detected and cleanup holds respected.
- 📎 **Evidence** DEP-04 and DEP-05.
- 📍 **Checkpoint** ⬜ Planned.

### 🔹 P5-09 · Verify localized client journeys

- [ ] 🛠️ English/Hindi, keyboard, screen reader and representative lower-end device.
- 🔗 **Order** After the relevant outputs of P5-08 are available.
- 🧪 **Verify** Exercise QR start, text scaling, contrast, touch targets and weak-network feedback.
- 📎 **Evidence** AC-19.
- 📍 **Checkpoint** ⬜ Planned.

### 🔹 P5-10 · Resolve commercial and production gates

- [ ] 🛠️ Written dispositions and measured technical evidence.
- 🔗 **Order** After the relevant outputs of P5-09 are available.
- 🧪 **Verify** Record provider and hosting blockers without starting paid services.
- 📎 **Evidence** DEP-01 through DEP-07.
- 📍 **Checkpoint** ⬜ Planned.

### 🔹 P5-11 · Run controlled pilot

- [ ] 🛠️ Authorized multi-configuration pilot with rollback or pause plan.
- 🔗 **Order** After the relevant outputs of P5-10 are available.
- 🧪 **Verify** Observe real approved pilot metrics and fix regressions before broader rollout.
- 📎 **Evidence** Phase 5 evidence record.
- 📍 **Checkpoint** ⬜ Planned.

### 🔹 P5-12 · Prepare release handoff

- [ ] 🛠️ Verified acceptance, runbooks, deferred register and named decision owner.
- 🔗 **Order** After the relevant outputs of P5-11 are available.
- 🧪 **Verify** Retain unresolved gates and publish one current checkpoint.
- 📎 **Evidence** AC-01 through AC-24.
- 📍 **Checkpoint** ⬜ Planned.

## 🗃️ Explicitly deferred work · Phase 6

Keep later work behind the owner's current scope.

### 🔹 P6-01 · Retain migration boundary

- [ ] 🛠️ Existing dataset and production remain on main until explicitly reopened.
- 🔗 **Order** Separate owner instruction.
- 🧪 **Verify** Record authorization before any source extraction, schema change or cutover.
- 📎 **Evidence** DEP-08.
- 📍 **Checkpoint** ⏸️ Deferred under current owner direction.

### 🔹 P6-02 · Retain biometrics boundary

- [ ] 🛠️ Current nonbiometric attendance remains review baseline.
- 🔗 **Order** After the relevant outputs of P6-01 are available.
- 🧪 **Verify** Obtain separate decision for devices, consent, proof and security.
- 📎 **Evidence** DEP-08.
- 📍 **Checkpoint** ⏸️ Deferred under current owner direction.

### 🔹 P6-03 · Retain specialist module boundary

- [ ] 🛠️ New module roadmap after foundation and pilot.
- 🔗 **Order** After the relevant outputs of P6-02 are available.
- 🧪 **Verify** Require concrete scope, contract change and acceptance evidence.
- 📎 **Evidence** ARCHITECTURE §13.1.
- 📍 **Checkpoint** ⏸️ Deferred under current owner direction.

### 🔹 P6-04 · Retain optional platform features

- [ ] 🛠️ Public partner interfaces, general proof, protected substates and template upgrades remain deferred.
- 🔗 **Order** After the relevant outputs of P6-03 are available.
- 🧪 **Verify** Check release scope and revisit only under documented product decision.
- 📎 **Evidence** ADR-190 through ADR-198.
- 📍 **Checkpoint** ⏸️ Deferred under current owner direction.


## 🧪 Verification design by boundary

### 🔐 Identity and authorization

- Use synthetic accounts in reserved test domains and distinguish verified identity from Business profile state.
- Model a user authorized in two Businesses and attempt a cross-Business link while both memberships are active.
- Model a Business member with an applicable ordinary grant and an explicit matching ABAC denial.
- Test one missing policy attribute and one derived value from a hidden relationship.
- Exercise protected owner behavior and ensure entitlement, publication and resource checks still apply.
- Revoke a representative grant during a signed-in session and confirm direct API requests fail.
- Revoke a Business membership and separately revoke account sessions across devices.

### 🧮 Financial and attendance integrity

- Define the canonical wire amount, currency, sign, rounding point and overflow behavior for calculations.
- Reconcile ledger totals from recorded postings rather than trusting stored UI balances.
- Exercise two payments competing for one available allocation and duplicate receipt requests.
- Cover failed, pending, verified, reversed and disputed evidence across both manual and provider flows.
- Exercise policy changes across an open attendance session while keeping the original policy snapshot.
- Verify local-date reporting over midnight and preserve authoritative UTC timestamps.
- Validate supported proof combinations separately for clock-in and clock-out.
- Verify reversal and correction records cite their source and retain original evidence.

### 🏃 Crash and retry matrix

| Failure point | Required observation |
| --- | --- |
| Before first write | Retrying is safe and there is no committed effect. |
| After domain write, before commit | State, audit and outbox roll back together. |
| After commit, before job acknowledgement | Retry obtains the prior effect and the workflow advances once. |
| After provider accepts, before receipt is known | The command stays uncertain until reconciliation. |
| After worker lease expiry | An older claim cannot heartbeat, checkpoint or complete. |
| After cached response expiry | Durable effect uniqueness still applies. |
| During restore of queued work | Verify allocated IDs, effect keys, scheduled occurrences and provider reconciliation state. |
| During Business or permission change | Eligible continuation remains bounded; unauthorized independent work fails. |

### 🧑‍💻 Client integration

- Create mobile/QR contract fixtures for each API state the client can render.
- Keep endpoint error codes and field message keys stable across compatible API versions.
- Compare displayed permitted options with an actual rejected direct request to prove hidden UI is insufficient.
- Exercise switched Business context before sending a pending form and after a successful upload retry.
- Test constrained bandwidth separately from server execution time.
- Keep rollout coverage independent from cache or offline behavior.

## 🗺️ Phase gates and proof artifacts

| Gate | Required proof | Boundary |
| --- | --- | --- |
| G-01 Design | Data model, commands, authorization, host findings, support window and acceptance plan. | Local-only feasibility can run independently of production approval. |
| G-02 Foundation | Two-Business isolation, owner concurrency, identity and lease tests. | Verify effective runtime roles in a separately authorized synthetic database. |
| G-03 Engine | Blank module, preview, publish race, task recovery and QR account-switch journeys. | Confirm supported UI channels and contract versions. |
| G-04 Operations | Immutable financial/attendance evidence, authorized adapters and multi-module journeys. | Provider production credentials and resource creation require authorization. |
| G-05 Pilot | Compatible release, restore rehearsal, measured service targets and signed production dispositions. | Treat open DEP items as unresolved until evidence and approvals exist. |

### 📊 Measurements to record

| Measurement | Baseline target | Evidence detail |
| --- | --- | --- |
| Warm simple read | p95 ≤ 500 ms | Record concurrent sessions, row count, request mix and sample count. |
| Warm simple committed command | p95 ≤ 1 s | Include transaction commit and report cold starts separately. |
| Eligible push/email dispatch | Normally ≤ 60 s | Start at scheduled due time; separate acceptance by provider from device delivery. |
| Database restore RPO | ≤ 24 h | Measure from latest recoverable point with correctly scoped records. |
| Database restore RTO | ≤ 4 h | Measure on an isolated restore, including consistency verification. |

### 🧯 Decision and recovery notes

- For any new dependency, record the capability it supplies and how it is verified locally.
- If a selected mechanism fails a documented requirement, include the reproducible evidence and impact in the checkpoint and flag the decision to the owner.
- Preserve branch history using normal commits and review remote head before any branch publication.
- Capture exactly which checks ran and distinguish stubs, mocks, local integration runs and approved provider sandboxes.
- After every completed task, update the related checkpoint before taking up the next item.
- Any future launch-critical unsupported format, policy gap or provider issue remains visible in the acceptance ledger.
- Update the architecture handoff when a phase or product decision changes; the plan records finer-grained implementation progress.


## 🔎 Release evidence map

| Acceptance scope | Primary phases |
| --- | --- |
| AC-01–06, AC-09–11 and AC-16 | Secure foundations, configured modules and connected operations |
| AC-07/08, AC-13–15 and AC-20–24 | Identity, builder, workflows and clients |
| AC-12 and AC-17–19 | Pilot performance, fault tests, compatibility, restore and device accessibility |

## 🧾 Checkpoint history

- 2026-12-08 · Plan created from finalized target architecture. `main` and clean `OP` baseline verified.
- 2026-12-08 · P1-01 · Checked Vercel Hobby commercial eligibility, Daemon quotas and legacy Cron precision. Production remains gated under DEP-01 and QF-046. [Terms](https://vercel.com/legal/terms#4.-hobby-plan) · [Daemons](https://vercel.com/docs/daemons/limits) · [Cron](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing).
- 2026-12-08 · P2-01 · Installed pinned dependencies into the clean worktree and verified declared package versions with npm ls. package-lock.json records the install.
- 2026-12-08 · P1-02 · Native Nest NodeAdapter passed a real loopback test for versioned health, OpenAPI JSON and safe 404. Representative database-backed load is still P5-05.
- 2026-12-08 · P2-03 · Verified exact epoch IDs, A–Z rollover, invalid wire values and large precision-safe strings. Transactional allocation remains P2-08.
- 2026-12-08 · P2-04 · Verified bigint arithmetic, wire precision, rejection of fractional and numeric inputs, and storage overflow.
- 2026-12-08 · P2-02 · Verified valid scope and denial for cross-Business, inactive authority, unsupported caller, malformed IDs and missing exact permission. Full OAuth and RBAC/ABAC resolution remain separate tasks.
- 2026-12-08 · P2-05 · Synthetic clients verify parameterized local Business/actor scope, same-client sequencing, rollback, discard on rollback failure and context reuse. PostgreSQL role and RLS evidence remains P2-07.
- 2026-12-08 · P1-03 · Added the logical ownership and constraints table for global identity, Business resources, workflow and operations. Physical schema remains P2-06.
- 2026-12-08 · P1-04 · Documented versioned routes, action metadata, errors and retry contracts. Liveness, OpenAPI and safe errors are verified through the real adapter.
- 2026-12-08 · P1-05 · Recorded active versus snapshotted authority, Business and field scope, principal boundaries and denial examples. The caller and Business primitive has executable tests.
- 2026-12-08 · P1-07 · Documented shared epoch counter, suffix encoding, signed storage range and exact INR wire values. Local formatter/parser tests passed; persisted allocator remains P2-08.
- 2026-12-08 · P1-06 · Defined the role matrix and passed the disposable PostgreSQL fixture for unset and foreign scope, cross-Business writes, transaction context reuse and denied TRUNCATE. No OP schema was applied. Native server/pool proof is P2-07.
- 2026-12-08 · P1-08 · Traced key races, rollback, response expiry, approval-version conflicts and historical authorization. Retention durations await verified adapter retry horizons; persistence remains P2-18/P3-16.
- 2026-12-08 · P1-09 · Worked through stale generation, lost acknowledgement, early duplicate events and role revocation using AC-07/13/21. Worker persistence still P2-19.
- 2026-12-08 · P1-10 · Traced both lock orders, dependency removal, unrelated starts, terminal blockers and an explicit publication retry. Transactional proof remains P3-09.
- 2026-12-08 · P1-11 · Mapped Flutter operator, QR customer and desktop representative identities and denial paths, including stale actions and account switching. Client implementation remains Phase 3.
- 2026-12-08 · P1-12 · Recorded account, device, recipient and file inspection prerequisites from provider documentation. Connected probes and selected-plan inspection are still outstanding; no credentials were used.
- 2026-12-08 · P1-13 · Defined repeatable synthetic performance, dispatch, compatibility and restore evidence. These are verification procedures, not measured results or a commercial target change.
- 2026-12-08 · P2-06 · Authored the first raw PostgreSQL schema review artifact. Checked creation order, forced Business RLS, composite references and lack of destructive statements. No OP schema was executed.
- 2026-12-08 · P2-07 · Disposable PostgreSQL fixtures verify explicit predicates, RLS, cross-Business composite foreign keys, revoked direct access and least-privilege role behavior. Native pg pooling and full OP schema validation remain unverified.
- 2026-12-08 · P2-08 · Implemented a single PostgreSQL upsert that locks the epoch counter. Disposable fixtures passed simultaneous requests, rollover, rollback and restored/revisited epochs. Independent native database clients are still required for production concurrency evidence.
- 2026-12-08 · P2-09 · Signed Google claim tests and the pg repository fixture verify bound nonce, wrong client context, expiry, same-intent replay, single global subject binding, rollback and no PII in service output. HTTP cookie/session integration and live Google remain pending.
- 2026-12-08 · P2-10 · Session storage and pg integration prove access expiry, one-step refresh rotation, refresh reuse revocation, scoped sign-out and account-wide revocation. Browser cookie and mobile transport are pending.
- 2026-12-08 · P2-10 · Real loopback HTTP plus disposable pg fixtures passed browser origin and secure cookie controls, mobile token isolation, access expiry, refresh reuse, one-session and account-wide revocation. Identity composition is opt-in; live OAuth, deployed TLS and Flutter secure storage remain later gates.
- 2026-12-08 · P2-07 · Verified two-Business isolation through the pg pool against disposable PostgreSQL, including same-connection reuse, unset scope, forced RLS, explicit predicates, composite foreign keys and role privileges. Full OP schema and external native-server validation remain unverified.
- 2026-12-08 · P2-11 · Tested direct owner setup, denied representative access, ownerless representative draft, intended verified ownership, wrong-Business and wrong-account denial, idempotent retries, and rollback on audit failure. Onboarding remains an internal service pending grant resolution and route integration.
- 2026-12-08 · Phase 1 design and local identity/onboarding checkpoint · 21 tests, formatting, type-check, build and dependency audit passed. The OP schema draft remains unapplied.
- 2026-12-08 · P2-12 · Verified OP and mapped operator, Google self-association and delegated contact boundaries. Using the existing allocator and disposable scoped pg fixtures. P2-08 native concurrency remains unverified.
- 2026-12-08 · P2-12 · Verified canonical people and companies, scoped idempotency, independent capacities, staff-only flat teams, ambiguous/foreign association denial, intended explicit contact acceptance and limited delegation. Audit rejects destructive writes. Public routes await trusted authority wiring.
- 2026-12-08 · P2-13 · Verified Business-scoped single-use, revoked and expired staff invitations, verified canonical linking, ordinary role delegation limits, pending self-requests and authorized approval. Retries are scoped and no raw invite token is persisted in command results. Public HTTP authority and delivery are later gates.
- 2026-12-08 · P2-14 · Implemented direct ownership transfer, verified acceptance, revocation, atomic incoming-before-outgoing update, scoped audit/outbox and last-owner denial. Disposable pg verifies two competing removal requests; independent simultaneous native connections remain unverified.
- 2026-12-08 · P2-15 · Verified direct-owner grant authorization, 24-hour default, explicit durations, configuration-only scopes, separate read-role access, expiration, renewal, revocation and audit. Actual platform representative directory and desktop/owner screens remain integration work.
- 2026-12-08 · P2-16 · Verified current direct/team roles, Business-only owner precedence, versioned nested typed ABAC, missing-fact denial, independent field and resource checks and safe forbidden results. Policy publication UI and dispatcher integration remain subsequent work.
- 2026-12-08 · P2-17 · Directory commands write state, actor/caller audit and minimal versioned outbox rows in one scoped transaction. Injected outbox failure rolled back state, audit and replay metadata; retry committed once. Delivery remains later work.
- 2026-12-08 · P2-18 · Verified a durable scoped effect and a separate replay artifact: identical requests replay, changed requests conflict, and after simulated response expiry the original effect and outbox remain singular. Runtime cannot purge responses. Cleanup policy and workflow/provider integration are pending.
- 2026-12-08 · P2-19 · Disposable pg verified occurrence deduplication, due ordering, scoped worker/attempt fencing, stale expiry and reclaim, confirmed-step checkpoints and uncertain outcomes held for review. Independent native SKIP LOCKED contention and worker scheduling remain unverified.
- 2026-12-08 · Directory and access milestone · 30 tests, formatting, type-check, build and dependency audit passed. Test concurrency is capped at four for disposable PostgreSQL fixtures. OP schema remains unapplied.
- 2026-12-08 · P2-20 · Scoped policy evaluation now supports an existing transaction. Designing the persisted workflow authority and claim checks. Native fixture work runs independently.
- 2026-12-08 · P2-08 · Independent native PostgreSQL 18 clients contended on one epoch counter; the earlier epoch retained its sequence after PostgreSQL restart. Reproduce with scripts/test-native-races.mjs.
- 2026-12-08 · P2-14 · Independent native PostgreSQL 18 transactions simultaneously waited to revoke separate owners. Exactly one revocation committed and one active owner remained. The scoped transfer, audit and notification intent tests also passed.
- 2026-12-08 · P2-19 · Native PostgreSQL 18 verified independent SKIP LOCKED claims, expired heartbeat versus reclaim and rejected stale acknowledgement. Synthetic fixture also verifies occurrence deduplication and review outcomes. Production scheduling remains DEP-01.
- 2026-12-08 · P2-20 · Verified current start authorization versus pinned Business, workflow/command version, record, fields and actor facts. Staff revocation denies new work; declared continuation with a current worker claim survives. Foreign resources, undeclared descendants, stale claims and rolled-back writes were denied or recovered without duplicated effects.
- 2026-12-08 · P2-21 · Verified versioned typed commands through a real authenticated loopback HTTP route and pinned worker entry. Tests reject forged callers, unsupported import/workflow entry, foreign ownership, hidden input, stale versions and conflicting retries. Successful replay preserves one effect, and worker completion retains the original actor.
- 2026-12-08 · P2-22 · Phase 2 local exit verified: 33 tests passed, including tenant fencing, final-owner protection, rollback/retry and existing versioned HTTP and wire contracts. Native PostgreSQL 18.7 passed independent ID allocation with restart, simultaneous owner removal and fenced worker contention. Type checking, formatting, production dependency audit and privilege review passed. The deployment schema, live providers and rolling release compatibility remain unverified.
- 2026-12-08 · P3-01 · Designing append-only configuration revisions, stable Business and module-bound field IDs, and a published revision reference for records. Current owners and explicitly delegated operators use the existing protected dispatcher. Preview and publication stay gated by P3-08 and P3-09.
- 2026-12-08 · P3-01 · Verified protected HTTP rename and archive append whole immutable revisions with stable field IDs, actor and durable effect links. The original label and value still resolve through a pinned synthetic published record. Tests passed for stale edits, exact replay, conflicting requests, delegated field scope, foreign IDs, and runtime attempts to overwrite or publish. The schema draft was not applied; live publication remains P3-09.
- 2026-12-08 · P3-02 · Adding the operator-only blank module draft command, a stable custom record type ID, and a guided Flutter form with a restricted field palette. A request keeps the same idempotency key across uncertain delivery. Publication and operational records depend on later checkpoints.
- 2026-12-08 · P3-02 · Protected HTTP creates a scoped module draft, stable type and fields once. Flutter widget tests cover guided editing, keeping the retry key after uncertain delivery, and dropping old-Business responses. A Dart loopback test verified the transport. Keep this checkpoint open for a published module and related records through visual controls, which need P3-04, P3-08, P3-09 and P3-11. The draft contract is ready for P3-03.
- 2026-12-08 · P3-03 · Adding strict typed values, required/default rules, stage-conditional requirements and transaction-safe uniqueness. The custom-record command requires an active published type; the local fixture supplies that state independently of later publication and activation commands.
- 2026-12-08 · P3-03 · Verified protected API authoring of typed defaults and conditional stage requirements. Record creation requires a current active pinned publication and checks field/stage permissions, exact INR and decimal values, calendar dates, required values and scoped transactional uniqueness. Synthetic tests verified draft and foreign type denials, stale revisions, hidden or archived fields, protected-state input rejection, exact replay and rollback after a unique conflict. Choice, media, relationships and calculations still use their own implementation gates. Publication/activation was fixture-seeded.
- 2026-12-08 · P3-04 · Adding explicit typed relation definitions and append-only link rows. The source create command will require field permission and target record read permission, validate same-Business type bindings, and enforce cardinality transactionally. Reverse reads will apply current permission on both records and the source relationship field.
- 2026-12-08 · P3-04 · Verified protected relationship authoring and record creation with one-to-one, one-to-many and many-to-many constraints. Tests denied foreign targets, wrong target types, duplicates, unauthorized targets, draft-only fields and stale configuration. The reverse route rechecks both record permissions and the source field, suppresses hidden links, and retains prior links after archival and replay. Checked against synthetic published data; production publication and query performance remain open.
- 2026-12-08 · P3-05 · Implementing bounded typed expressions, exact arithmetic and permission-filtered related aggregates. Calculations read the pinned definition and values for each record and distinguish missing data from arithmetic faults.
- 2026-12-08 · P3-05 · Verified protected calculation authoring and reads pinned to a record publication. Tests passed for exact decimals, calendar date differences, missing inputs, division faults, cycle detection, bounded expression traversal, and related aggregates filtered by current record and field permissions. Draft formulas stay unavailable on published records until publication. Required formulas in future command/action specifications use the evaluation outcome; the current authoring surface creates read-only formulas.
- 2026-12-08 · P3-06 · Adding saved query preferences and a protected record list using an active type version, Business-scoped cursors and live row/field checks. Search and filters will use typed fields and preserve visibility when access changes.
- 2026-12-08 · P3-06 · Verified scoped list queries with typed equality, text search, stable timestamp/ID sort, and signed cursors bound to actor, Business, type, definition and criteria. Tests checked cross-Business denial, tied timestamps, tampered or foreign cursors, live revocation between pages, hidden filter values, saved-view privacy and replay. Custom column sorting, multiple-version rollout and representative scale measurements remain open.
- 2026-12-08 · P3-07 · Building current draft and published snapshot comparison with stable field IDs, reverse dependencies and transitive impact results. Read paths must resolve current Business and field authority independently of the requested draft.
- 2026-12-08 · P3-07 · Verified draft/published field diffs, broken-reference warnings and transitive where-used across related module calculations and declared workflow field dependencies. Tests rejected foreign modules, omitted hidden paths, and excluded superseded workflows. Workflow dependency rows were synthetic; workflow authoring will populate them at P3-12.
- 2026-12-08 · P3-08 · Adding reproducible draft preview scenarios with synthetic inputs, a fixed clock and expected outcomes. The preview command will persist scenario evidence without querying or mutating operational records or invoking live providers.
- 2026-12-08 · P3-08 · Verified auth-scoped synthetic scenarios bound to the draft revision. Tests covered accepted, invalid and denied inputs, replay and conflict, foreign/stale definitions, fixed-clock notification scheduling, uncertain payments and mismatched expected outcomes. The fixture confirmed zero operational records and provider outbox effects. Workflow-specific scenarios still need the workflow engine and publication gate.
- 2026-12-08 · Phase 3 builder regression · 42 Node checks and 3 Flutter checks passed. Type checking, Prettier, Flutter analysis, Dart formatting, production dependency audit and staged whitespace review passed. The native PostgreSQL fixture reverified independent allocator persistence, final-owner contention and fenced worker claims. P3-02 remains open for the published visual flow. P3-09 is next.
- 2026-12-08 · P3-09 · Implementing explicit owner or delegated publication with exact preview evidence, transitive module and workflow impact, narrow ordered start locks, and immutable restore-as-new-draft. Published and active revision state will be verified with synthetic PostgreSQL fixtures.
- 2026-12-08 · P3-09 · Verified explicit publication with revision-bound preview, transitive relationship/calculation/workflow scope, immutable restore-as-draft and atomic active revision advancement. HTTP cases passed for stale/foreign/forbidden requests, rejected force publish, failed preview, blocked-and-retried publication and replay. Native independent connections verified affected starts block publication, unrelated starts proceed and stale starts lose after a publication. Attendance, subscription and approval services still need to register their real work through the gate when implemented.
- 2026-12-08 · P3-10 · Adding curated immutable template versions, a preview bound to the current actor and Business, and explicit confirmed copies through protected commands. Imports allocate target IDs and keep teams empty.
- 2026-12-08 · P3-10 · Verified immutable configuration-only template preview and explicit apply through HTTP. Imports allocate independent draft module, field, stage, role, empty team and QR-purpose identifiers. Tests rejected source QR IDs, identities, live grants, credentials, foreign previews and duplicate confirmation. Workflow/report template entries depend on those authoring contracts; no live QR destination or provisioning was invoked.
- 2026-12-08 · P3-11 · Adding audited activation attempts against an exact published revision. Runtime activation will read server-owned entitlement, dependency and provider readiness state and share the publication lock with new starts.
- 2026-12-08 · P3-11 · Verified a draft through preview and publication, pending activation with missing entitlement, inactive dependency and unverified provider, partial readiness, successful recovery, replay and scoped related records. New starts stayed unavailable until active and were denied after provider revocation; historical link reads still worked. Disabling checked active dependencies and ongoing work. Real entitlement provisioning and provider verification remain separate production gates.
- 2026-12-08 · P3-02 · The protected API now supports draft creation, optional relationships, a synthetic preview, explicit publish, entitlement/readiness activation and linked records. Building the corresponding guided Flutter controls and verifying the visual journey.
- 2026-12-08 · P3-02 · Verified the guided Flutter controls for blank draft creation, adding a relationship, sample preview, explicit publication, activation retry and saving two linked records. Widget tests checked stable keys after an uncertain write. The protected API integration separately exercised publication, readiness and persistent same-Business links on synthetic PostgreSQL. Physical-device verification remains later.
- 2026-12-08 · P3-12 · Adding a versioned workflow draft validator with code-owned event and command metadata, Business-scoped definitions and explicit closure or authorized handoff for every obligation-bearing path.
- 2026-12-08 · P3-12 · Verified typed workflow drafts against server-owned, versioned event and command catalogues. Tests reject retired/internal/unknown versions, invalid waits, unsupported callers, cycles, cross-workflow recursion, unresolved or mismatched obligations, unauthorized command design and foreign field IDs. Valid drafts bind to the authorized module revision and replay once. Runtime workflow publication must revalidate the draft and relevant preview evidence before live starts.
- 2026-12-08 · P3-13 · Building worker-side graph progress under the existing fenced claim, recording branch outcomes and stable effect identity in the same transaction. Graph readiness will be checked before invoking a command.
- 2026-12-08 · P3-13 · Verified fenced graph starts against a pinned synthetic published version. Parallel branches received distinct stable jobs; only the selected failure branch ran; the join waited for both lanes. Tests covered altered inputs, wrong-job and foreign access, atomic rollback, worker reconstruction and recovery of a committed final node without repeating the effect. Workflow publication remains separate.
- 2026-12-08 · P3-14 · Adding Business-scoped event and wait correlation under one transaction lock so event delivery, wait creation and timeout selection cannot lose or duplicate progress.
- 2026-12-08 · P3-14 · Verified scoped versioned intake, bounded early matching, durable timeouts, duplicate/conflicting receipts and one-time consumption per run. Native PostgreSQL exercised both event/wait arrival orders on independent connections. Synthetic service checks rejected the wrong Business/version and prevented expired, old and already-consumed events from entering the next branch. Provider adapters and production reconciliation scheduling remain later work.
- 2026-12-08 · P3-15 · Adding protected task and approval transitions with authorized eligible actors, immutable outcomes, optimistic versions and server deadlines.
- 2026-12-08 · P3-15 · Verified protected task claims, explicit delegation acceptance, immutable votes, any/all/threshold approval outcomes and server deadlines. Tests rejected self-approval, foreign task openings, unauthorized acceptance, duplicate/conflicting votes and expired claims. Native independent PostgreSQL sessions confirmed simultaneous claims commit one claimant and one audit row. Open tasks keep their workflow run unfinished. Held intent and execution authorization are P3-16.
- 2026-12-08 · Builder and workflow regression · 51 Node and 4 Flutter tests passed. Native PostgreSQL verified publication contention, both event/wait arrival orders and task claim contention, plus allocator restart, final-owner and queue lease regressions. Build, type checks, formatters, Flutter analysis, dependency audit and staged whitespace checks passed. Workflow-specific publication and held intent execution remain upcoming.
- 2026-12-08 · P3-16 · Binding opted-in commands to immutable workflow intent, target, version and input. Approval remains a separate task vote. Worker execution will check that binding under the existing lease and expose a scoped timeline and audited recovery.
- 2026-12-08 · P3-16 · Verified protected intent creation, server-resolved approval policy, separate authorized vote, exact input/version/step binding, stale lease denial and one durable execution receipt. Added scoped timelines and audited retry of exhausted transient work with a fresh retry allowance and monotonic claim generation. Tests denied uncertain external retries and foreign access and preserved one effect after acknowledgement retry. Live workflow publication and provider reconciliation remain separate.
- 2026-12-08 · P3-17 · Building mobile session and Business discovery transport, device secure storage, localized navigation and explicit stale read-only state. Using the existing Android emulator and synthetic sessions for verification.
- 2026-12-08 · P3-17 · Verified the Operator API scope and navigation contract with non-bypass synthetic PostgreSQL roles. Flutter now has secure refresh storage, nonce-bound Google bridges, a localized shell, Business switching and stale read-only presentation. The Android emulator is booted and its device suite is building.
- 2026-12-08 · P3-18 · Building scoped workspace sections for private drafts and eligible workflow tasks, with server-derived actions and independent unavailable states. Android shell verification is running in parallel.
- 2026-12-08 · P3-18 · Scoped workspace projects eligible inbox tasks with current server action and version, private actor drafts, and independent partial failures. Flutter tests passed loading, forbidden, pending, confirmation and autosave. Loopback tests denied foreign and stale actions, denied unauthorized field clears, and verified idempotent saves, explicit clears, and partial reads with synthetic data. File attachment and operational Submit follow their own contracts.
- 2026-12-08 · P3-17 · Operator API, Android debug build, Flutter host tests and the Android native vault and Google bridge configuration rejection passed. Android killed the app during the Business switching device test under guest memory pressure. Retrying on a cold emulator with a more guest RAM. The API rerun passed all 54 cases, and the Flutter host suite passed all 7.
- 2026-12-08 · P3-17 · Verified the localized Android shell, active Business switching, unsaved-draft confirmation, revoked affordances, offline read-only state and sign-out on the API 37 emulator. The native vault wrote, read and removed a synthetic refresh secret, and the native Google bridge rejected missing configuration. Scoped API and host session tests also passed. Configured iOS Keychain entitlements. Live Google sign-in and iOS build/device verification remain open.
- 2026-12-08 · P3-19 · Implemented the responsive React customer entry and automatic permanent QR identifiers for Business, person and configured module purpose. Loopback tests verified scoped lookup, safe public disclosure, targeted verified-email association, wrong and ambiguous accounts, stale targets, altered IDs and one audit/outbox effect on replay. Chromium verified desktop and phone viewport entry, silent refresh, explicit Google account switching with the same URL and unknown-link isolation using synthetic identity. Physical-camera scans and live Google remain release validation. Configured action schemas are P3-21.
- 2026-12-08 · P3-20 · Added the authenticated React desktop configuration handoff and scoped editor for module drafts, fields, synthetic preview and explicit publication. The distinct representative caller rechecks active representative eligibility and live owner-granted scopes before reads and commands. Loopback tests passed foreign Business and module denial, read-only and expired grants, direct operational command denial, version conflicts, exact preview gating and idempotent publication. Chromium covered field editing, uncertain response retry with the original key, preview, confirmation and expiry. Live Google and the broader connected workflow editing palette remain unverified.
- 2026-12-08 · P3-21 · Published customer form releases declare customer-visible fields for an exact Business, QR purpose, record type and active definition revision. The selected fields and current versions drive the React form; submissions independently recheck linked customer access, the publication and readiness. Flutter inbox actions now include explicit input schemas. Loopback and Chromium tests passed absent release, hidden fields, direct foreign requests, stale and refreshed actions, and stable-key replay with one audited record and outbox effect. Flutter analysis and all seven host tests passed. Live release and provider behavior remain later gates.
- 2026-12-08 · P3-22 · The browser-to-Nest blank-module and customer QR journey passed on disposable scoped PostgreSQL data. All 57 backend tests, the native PostgreSQL race and restart harness, and all seven Flutter host tests passed. The Android and final Chromium regressions are running. Live Google identity, a physical-camera scan, iOS and broader workflow authoring/publication remain open.
- 2026-12-08 · P3-22 · Verified the synthetic Phase 3 exit. Real Chromium desktop and phone-viewport sessions reached the loopback Nest API with scoped PostgreSQL fixtures. The representative created a blank module, edited and previewed the configured module, published it, and released selected fields. The customer submitted through the permanent QR, and a foreign Business account received no form. All 57 backend, six Chromium, seven Flutter host and two Android emulator tests passed. Native PostgreSQL verified allocator restart and contention, final-owner protection, worker fencing, publication races, task claims and workflow wait ordering. Type checking, formatting and dependency audits passed. Live Google sign-in, physical-camera scanning and iOS remain unverified. The broader visual workflow editor and workflow publication remain open product work. No OP schema draft was executed.
- 2026-12-08 · P4-01 · Private file metadata is reserved in the record Save transaction. Flutter keeps selection local, starts parallel uploads after the saved receipt and retains failed jobs under the original session, Business and record across switching. The binary API rechecks scoped permissions and exact digest/length, keeps originals private, creates WebP at quality 60 and exposes only ready content. Loopback tests passed provider interruption, replay, staged quarantine, inspection, rejected content and forbidden downloads. Eight Flutter tests passed including Save timing and scoped retry. Cloudinary transport was verified with synthetic responses. Live authenticated delivery and launch document-scanner certification remain open under DEP-05/07 and QF-046/063.
- 2026-12-08 · P4-02 · Implemented append-only attendance policy publication with explicit Business, role and person bindings, scoped replay, and optimistic revisions. The read entry resolves person override, highest active direct/team role, then Business default. Tests verified mandatory ALL and ANY alternatives, rejected ties introduced at publication and by changed assignments, denied foreign IDs and unauthorized staff, and proved that a retained snapshot keeps its policy and timezone after settings change. Biometric methods remain deferred. Session persistence uses this snapshot in P4-04.
- 2026-12-08 · P4-03 · Added protected evidence capture and original-session uploads. The server checks the scoped QR as navigation context, timestamps/geofence/accuracy for location, and exact upload digest and supported image content for nonbiometric selfies. Originals and WebP previews remain private. Loopback tests denied foreign permissions, wrong QR, old and inaccurate location, claimed outcomes, changed bytes and expired evidence. Replays retained one capture and one verification audit. Live device capture and approved provider delivery remain unverified.
- 2026-12-08 · P4-04 · Protected punch commands store server timestamps, enforce one open Business-person session and retain the original policy and timezone for clock-out. Corrections append a reasoned version to immutable original punches. Loopback tests verified same-key replay, stale and foreign attempts, overnight local days, policy changes mid-session and correction history. Independent native PostgreSQL sessions shared one clock-in receipt and committed one of two competing clock-outs. Mobile attendance capture and live adoption remain unverified.
- 2026-12-08 · P4-05 · Added scoped immutable subscription plan revisions and exact INR minor-unit validation. Draft assignments pin a same-Business plan version and store its terms without activating billing. Loopback tests rejected fractions, unsafe wire numbers, foreign IDs, invalid local dates and stale revisions. Concurrent plan edits produced one revision, good replays reused the original draft, and old drafts retained their exact price and duration after the plan changed. Lifecycle transitions and publication blockers remain P4-06. Final full-suite and Android regressions are running.
- 2026-12-08 · P4-05 · Verified scoped immutable plan revisions and exact INR minor units. Draft assignments pin a same-Business plan version and copy its terms. Concurrent edits produced one revision, stale assignments were rejected and retries preserved the original draft and price. The private file and attendance milestones also passed final regression. All 63 backend, six Chromium, eight Flutter host and two Android emulator tests passed, along with builds, formatting, type checks, dependency audit and native PostgreSQL races. Live Cloudinary delivery, approved document inspection and native attendance capture remain open. No OP schema was executed.
