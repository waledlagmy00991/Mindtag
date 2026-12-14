# Implementation Plan: Admin Audit Center and Google Drive Backups

## Scope

Implement only the following two features in Mindtag:

1. An Admin-only portal area that shows security-relevant activity, failed/unauthorized attempts, and actionable alerts.
2. An Admin-only backup area that configures, runs, verifies, retains, and restores backups, with Google Drive as an optional connected destination.

Include all code, security, UI, build, test, migration, and operational work required for these features. Do not expand this task into a general platform redesign or unrelated production-readiness work.

## Project context to verify before implementation

- Web navigation/routes: `frontend/web-doctor/src/layouts/MainLayout.tsx` and `frontend/web-doctor/src/routes.tsx`.
- Admin API: `backend/Mindtag.API/Controllers/AdminController.cs`.
- Existing audit implementation: `AuditLog` entity, `IAuditLogService`, `AuditLogService`, `AppDbContext`, and `AuditCleanupJob`.
- Existing authentication, role policies, trusted proxy configuration, migrations, background jobs, file-storage conventions, and dependency versions.

Treat this list as starting points, not proof of complete coverage. Inspect the existing implementation and current changes before editing.

## Feature 1: Admin Audit Center

### 1. Security and authorization

- Add the UI under the existing Admin-only sidebar section. Protect every API endpoint with server-side Admin authorization; hiding a route or button is not access control.
- Confirm that authorization is evaluated from the validated server principal and cannot be overridden by request fields, client state, or role names in a body/query.
- Deny students, doctors, teaching assistants, unauthenticated users, expired sessions, and password-change-restricted users access to log search, details, alerts, and export.
- Require recent authentication or step-up MFA for exporting logs and viewing especially sensitive event details if supported by the project’s auth design.
- Audit access to the Audit Center itself, exports, alert acknowledgement, settings changes, and retention changes.

### 2. Event coverage

Create a typed, versioned event catalog. At minimum record:

- Authentication: success/failure, lockout, logout, refresh-token failure/reuse, password reset/change, device binding/reset, and session revocation.
- Authorization failures: wrong role, wrong ownership/course scope, denied access to sensitive resources, and repeated suspicious probing. Record the policy/reason code without returning sensitive resource details to the caller.
- Privileged changes: user/role changes, course/staff/enrollment changes, attendance overrides, announcement changes, imports/exports, file operations, security settings, AI configuration, backup settings, restore attempts, and deletion of backup artifacts.
- Sensitive reads: audit-log viewing/export, bulk personal-data exports, and administrator access to private records. Do not generate noisy logs for every ordinary page view unless explicitly justified.
- System operations: audit-sink failure, backup start/success/failure, verification/restore result, storage/quota problems, and alert-delivery failure.
- Background or assistant actions: record the initiating user where known, action, target, result, and correlation ID. Do not persist hidden model reasoning or full assistant prompts by default.

Before coding, map these event types to actual controllers/services/jobs and mark coverage gaps. Avoid generic middleware that claims complete coverage while missing service-level actions.

### 3. Event schema and trustworthy request context

Each event should contain only the minimum useful data:

- event ID, schema version, UTC server timestamp, event type/category/severity, outcome, and safe reason code;
- actor user ID and role when authenticated; anonymous correlation/session ID otherwise;
- action, target type, opaque target ID, and small redacted structured metadata;
- request/correlation ID, HTTP method, normalized route template, response status, application instance, and duration where relevant;
- source IP as observed by the server after trusted-proxy processing;
- raw bounded User-Agent claim and parsed browser/OS summary, explicitly labeled as client-reported;
- optional approximate country/region only if approved, privacy-reviewed, and obtained from an approved local/offline source.

Important limits:

- A browser cannot prove its “real” browser identity through User-Agent. Treat it as spoofable metadata, never as authentication or proof.
- An IP address is not the user’s exact physical address. Do not label IP geolocation as an exact address; do not query a third-party geolocation service by default.
- Trust `X-Forwarded-For` or equivalent only when the immediate proxy is explicitly configured as trusted. Ignore spoofed forwarded headers from untrusted clients and record whether the IP was direct or proxy-derived.
- Do not store passwords, raw request/response bodies, tokens, cookies, authorization headers, QR secrets/payloads, reset codes, signed download URLs, OAuth codes/tokens, file contents, or sensitive query strings.
- Use allowlisted metadata fields, redaction, field-length caps, JSON-size caps, and safe query-string handling. Store route templates instead of raw URLs where query strings may contain credentials.
- Store timestamps in UTC; display local time with the chosen timezone clearly shown.

### 4. Reliable, append-only audit storage

- Centralize creation through typed audit APIs; replace free-form action strings in the scoped flows where practical.
- Make records immutable through application APIs. Use a least-privilege DB identity that cannot update/delete audit rows; separate retention/archival permissions from normal API permissions.
- Ensure successful privileged mutations and their audit event are committed atomically when possible. If durable audit capture is unavailable, do not silently report sensitive operations as successful; design and test a transactional outbox or equivalent where needed.
- Avoid recursive failures if audit persistence itself fails. Emit a separate high-priority operational signal through an independent sink when available.
- Add only justified indexes for timestamp, category/severity, actor, outcome, and event ID. Verify query plans on representative data.
- Define owner-approved retention by event class. Update the cleanup process to archive before deletion if required, batch deletes, report failures, and preserve legal/security retention requirements.
- If tamper evidence is required, design an external immutable/archive sink or signing boundary. A hash chain stored only in the same database does not protect against a privileged database administrator.

### 5. Alert rules and delivery

Implement configurable, deduplicated alert rules for:

- repeated failed login/lockout patterns per account and across accounts;
- repeated forbidden actions or scope/role escalation attempts;
- refresh-token reuse, device reset abuse, or suspicious session behavior;
- unusual administrator actions such as role changes, bulk exports, large attendance overrides, audit exports, or security/backup configuration changes;
- bursts of probing/rate-limit blocks, suspicious file activity, and signed-link abuse;
- audit pipeline failures, stale/failed backups, integrity-check failures, restore-test failures, and low storage/quota conditions.

Alerts need severity, threshold/window, deduplication, first/last occurrence, count, related events, acknowledgement/resolution history, owner/status, and response guidance. Acknowledge must not delete evidence. Prevent notification flooding with aggregation and cooldowns. Retry external delivery with bounded backoff and alert when delivery fails. Notifications must not contain secrets or unnecessary personal data.

### 6. Admin UI and APIs

Create an Admin-only **Security** area with **Audit Log** and **Alerts** views:

- server-side pagination; bounded date ranges and query lengths;
- filters for time, event type, severity, actor, result, action/route, IP, target, and correlation ID;
- safe event detail view with field-level redaction;
- correlated-event navigation and a clear distinction between attempted, denied, and completed actions;
- alert acknowledgement, assignment, resolution, and notes, with each administrative action audited;
- bounded CSV export with formula-injection protection, recent re-authentication, and an audit event recording who exported which filtered range;
- bilingual English/Arabic labels, RTL support, accessible controls, loading/error/empty states;
- no secret or full audit payloads in browser console, analytics, local storage, or URLs.

API responses should not expose internal stack traces, credentials, sensitive metadata, or existence details for protected resources.

## Feature 2: Admin Backup Center with Google Drive

### 1. Define backup and recovery requirements first

Obtain and document owner-approved:

- recovery point objective (RPO), recovery time objective (RTO), retention periods, backup schedule/timezone, data residency, and restore approval policy;
- whether database and uploaded files must share a consistent recovery point;
- approved encryption and key-recovery ownership;
- whether restore is restricted to staging/emergency operators or may be initiated by an Admin.

Do not invent these values or claim a backup is reliable until restore is demonstrated.

### 2. Backup contents and architecture

- Back up SQL Server using a supported, consistent SQL Server backup/PITR mechanism; do not implement raw ad-hoc database dumps.
- Back up private uploads with a manifest containing stable object/path IDs, file size, checksum, timestamp, and app/schema version.
- Exclude transient caches and job queues unless explicitly required by the recovery design.
- Never include plaintext `.env`, connection strings, API keys, JWT/QR signing secrets, OAuth refresh tokens, or Firebase credentials. Document secret references and restore dependencies without exporting secret values.
- Use a provider-neutral abstraction so Google Drive is a storage destination, not a hard dependency of app startup or the backup engine.
- Encrypt artifacts before upload using an approved key-management approach. Define how encryption keys are separately backed up and recovered; data encrypted with unrecoverable keys is not a usable backup.
- Use manifests/checksums, immutable unique artifact IDs, upload verification, bounded temp storage, cancellation, and cleanup of failed partial artifacts.
- Prevent overlapping or duplicate jobs across API instances with distributed locking and idempotency keys. Retry transient failures with bounded exponential backoff.

### 3. Secure Google Drive connection

- Use Google OAuth 2.0 authorization-code flow with PKCE, server-generated state/nonce, strict redirect allowlist, CSRF protection, and least-privilege Drive scopes. Prefer an app-specific folder or `drive.file` if it supports the required workflow; do not request full-drive access without a documented need.
- Never collect a Google password or expose Drive access/refresh tokens to the browser. Encrypt refresh tokens at rest using an approved secret/key-management service.
- Support connect, permission check, account/folder display, token refresh, revoke/disconnect, and reconnect after revoked consent.
- Upload large artifacts with resumable uploads; handle provider quota/rate limits, network interruption, duplicate requests, expired/revoked grants, and partial upload cleanup.
- Keep artifacts private; never create public links. Restrict folder sharing and document account ownership and incident response if the Google account is compromised.
- Google Drive outages or missing consent must not prevent normal API startup or ordinary platform use.

### 4. Admin Backup UI and controls

Add a separate Admin-only **Backups** view for:

- Google Drive connection/account/folder and granted scope;
- enabled state, schedule/timezone, backup components, retention policy, encryption key reference, and resource limits;
- last/next run, result, duration, artifact size, checksum/verification state, and actionable failure details;
- bounded backup history and retention status;
- **Run now** and **Verify** actions requiring recent authentication, confirmation, idempotency, and audit logging;
- restore workflow only if the approved policy permits it. Require elevated permission, recent MFA/step-up, verified artifact provenance/checksum, explicit target/environment selection, a pre-restore safety backup, and confirmation. Never allow an Admin to overwrite an unknown/production DB casually from the UI.

Every setting change, connection action, manual job, retention deletion, verification, and restore attempt must itself appear in the audit log and be covered by authorization tests.

### 5. Retention, integrity, and restore drills

- Retention must preserve all required full/differential/log-chain dependencies and never delete the only known-good recovery point.
- Log every artifact deletion and retention decision. Protect against restoring untrusted, corrupted, stale, or incompatible archives.
- After each upload, verify artifact integrity. Schedule restore drills into an isolated disposable environment using no production credentials.
- Restore both database and files; validate checksums, critical row counts/invariants, login and core API paths, and measured RTO.
- Document key loss/rotation, Drive account compromise, revoked OAuth consent, quota exhaustion, provider outage, and disaster-recovery procedures.

## Implementation sequence

1. Inspect existing auth, audit event coverage, DB schema/migrations, proxy trust, job system, file storage, and package/tool versions. Produce the event/permission matrix and confirm RPO/RTO, retention, and restore policy with the product owner.
2. Implement typed audit schema, redaction, trusted request-context capture, correlation IDs, durability/failure behavior, migration/indexes, and retention/metrics.
3. Instrument the listed authentication, denial, privileged mutation, export, file, settings, assistant, and job flows. Add tests before describing coverage as complete.
4. Build Admin-only audit/alert APIs and UI with bounded pagination/filter/export and auditable alert actions.
5. Implement backup catalog, encrypted database/file backup, integrity verification, locking/idempotency, status and retention without Google-specific coupling.
6. Add least-privilege Google OAuth connection and resilient private resumable uploads; then implement Admin configuration UI.
7. Add isolated restore drills, failure injection, permission review, RPO/RTO evidence, and operational runbooks. Update documentation with exact verified results and remaining dependencies.

## Required tests and acceptance criteria

### Audit and alerts

- Anonymous and every non-Admin role are denied by the API for search, detail, export, alert mutation, and settings, even if they call endpoints directly.
- Admin actions and denied security attempts in the event catalog produce correctly attributed events with correlation IDs and UTC server time.
- Forwarded-IP spoofing from an untrusted peer is ignored; configured trusted-proxy behavior is covered. User-Agent is displayed as a report, never treated as identity.
- Secret redaction tests prove passwords, tokens, cookies, signed links, QR values, OAuth codes, raw bodies, and file content do not enter logs or exports.
- Log search/export limits, malformed filters, large metadata, concurrent writes, retention, and audit-store outage behavior are tested.
- Alert thresholds deduplicate correctly, notification delivery retries safely, and acknowledgement/resolution is immutable/audited.

### Backup and Drive

- Non-Admins cannot inspect provider settings/history or connect, run, verify, delete, or restore backups through either UI or API.
- OAuth tests cover state/nonce mismatch, replay, CSRF, redirect tampering, revoked consent, token expiry, refresh failure, and secret redaction.
- Backup tests cover interrupted resumable upload, timeouts, quota/rate limit, duplicate job execution, partial artifact cleanup, checksum mismatch, corruption, and retention safety.
- Multi-instance execution cannot create overlapping or duplicate destructive jobs.
- A restore drill recovers database and private files from Drive into an isolated clean environment and passes documented integrity/application checks. Capture measured restore duration and recovery point.
- Build, tests, static checks, dependency audits, migration validation, and a final diff review pass. Report exact commands/results; do not invent successful results.

## External dependencies and stop conditions

The implementing agent should continue all repository work without waiting on routine approvals. It must clearly identify inputs that cannot be inferred safely: Google OAuth client/project and approved scopes, secret manager/KMS, trusted proxy addresses, notification provider, legal retention policy, RPO/RTO, production storage, and who may authorize restore. Do not use real credentials, connect to production, modify an unknown database, deploy, or claim a verified restore without access to the approved isolated environment.

## Required delivery report

Provide changed files and migrations; event catalog coverage and known omissions; permission/redaction test results; Google scopes and token-storage design; backup contents, encryption and retention design; actual integrity/restore results and measured RPO/RTO; build/test/audit commands and results; and unresolved external gates. Be explicit that User-Agent is spoofable and IP location is approximate. Do not claim that logging guarantees prevention of unauthorized activity or that backup succeeds until an isolated restore has passed.
