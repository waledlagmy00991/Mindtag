# Mindtag Admin Security Center and Backup Plan

## Objective

Implement two Admin-only areas in the existing web portal:

1. **Security Center / Audit Log:** a searchable, paginated record of security-relevant activity and authorization failures, with actionable alerts.
2. **Backups:** database and private-file backup configuration, status, retention, Google Drive connection, and verified restore workflow.

This work supplements server-side authorization and monitoring; it does not replace them. Do not claim that logging alone prevents a breach. The current project already has an `AuditLog` entity/service and an `AuditCleanupJob`; build on these only after auditing their coverage, integrity, retention, and failure behavior. The web portal already has an Admin-only sidebar section and `/admin` API controller.

## Non-negotiable security requirements

- Enforce Admin authorization on every API endpoint, not only by hiding the UI route. Apply the project's existing authorization attribute/policy and verify the authenticated role from the server-side principal.
- Require recent authentication or MFA/step-up authentication for sensitive actions: viewing/exporting security logs, connecting/disconnecting Google Drive, changing retention/backup settings, starting/restoring backups, and deleting backup artifacts.
- Log denied attempts, but never disclose whether a protected resource exists. Return generic authorization responses to callers.
- Never log passwords, access/refresh/reset tokens, cookies, authorization headers, QR secrets/payloads, full request/response bodies, private file contents, OAuth codes, or Google credentials. Redact sensitive values before persistence and before display/export.
- Treat IP address, user-agent, geolocation, and device hints as sensitive personal data. Restrict access, document purpose and retention, and use only for security operations.
- Audit records must be append-only to normal application identities. Prevent update/delete through application APIs and DB permissions; protect privileged DBA access operationally. Consider tamper-evident chaining or immutable external archival, but do not present a hash chain stored in the same writable database as protection from a database administrator.
- Use UTC timestamps in storage and filtering; display in the administrator's selected timezone and show the timezone explicitly. Store a server-generated timestamp and, if useful, a separate event occurrence timestamp. Do not trust client timestamps.
- Configure trusted proxies explicitly. Accept forwarded client IP only from configured proxy hops. Ignore client-supplied `X-Forwarded-For` and similar headers from untrusted peers. Record whether the address is direct or proxy-derived and avoid treating it as cryptographic identity.
- A browser User-Agent is a client-supplied claim, not a verified “real browser” identity. Store the bounded raw header and parse a display summary; label it as reported. Do not rely on it for authorization. Avoid invasive fingerprinting.
- Do not perform precise IP geolocation or send IPs to third-party services by default. If approximate country/region is required, use an approved local/offline database, define retention and disclose the processing. Never describe IP geolocation as the user's exact address.
- Apply rate limits and pagination to all log, alert, export, backup, and restore endpoints. Avoid exporting unbounded data synchronously.

## Part A — Security Center / Audit Log

### A1. Event coverage

Create a documented event catalog and ensure events are generated server-side for at least:

- Authentication: login success/failure, account lockout, logout, refresh success/failure/reuse, password change/reset/rotation, MFA changes, device binding/reset, session revocation.
- Authorization/security: forbidden role/scope/ownership attempts, invalid or expired credentials, rate-limit blocks, CSRF/CORS/security-policy violations where observable, suspicious request patterns, and repeated not-found probes on sensitive routes.
- Privileged data changes: user/role creation or modification, course/staff/enrollment changes, announcement create/edit/delete/publish, attendance manual override/add, exports/imports, file upload/download/delete, settings changes, API key/provider changes, backup configuration and backup restore.
- Administrative and assistant actions: actor, action, target, confirmation status, success/failure, correlation to the initiating request and resulting action. Never store the model's hidden reasoning or full user prompts by default.
- System/security events: schema/deployment changes, backup job start/end/failure, storage/SQL/Redis degradation, alert delivery failure, and changes to logging/retention settings.

For read operations, avoid logging every ordinary page view by default. Log sensitive record access, high-volume exports, security-log viewing/export, and administrator access to private data. Define an explicit event policy to limit noise and cost.

Capture a safe structured record with:

- immutable event ID; UTC timestamp; event type/category/severity; outcome and reason code;
- actor user ID and role when authenticated; anonymous/session correlation ID when not; never store bearer credentials;
- action, target type and opaque target ID; minimal redacted metadata needed to explain what was attempted;
- request/correlation ID, HTTP method, normalized route template, response status, duration, and application instance;
- source IP as observed through trusted proxy configuration; reported User-Agent plus parsed family/major version/OS summary;
- for denied actions, the policy/resource scope that rejected the request without exposing sensitive details to the client;
- integrity/version metadata for audit schema and event catalog.

Do not log query strings wholesale: they can contain signed download URLs or tokens. Use route templates and an allowlist of safe query fields. Bound all string and metadata sizes; validate/redact before serializing.

### A2. Reliable event capture

- Centralize event creation in an `IAuditLogService`/audit pipeline with typed event definitions; avoid scattered free-form strings.
- Ensure security-sensitive writes and their audit records are transactionally consistent when possible. For events that must survive app/database failure, use a durable transactional outbox or platform logging sink; do not silently swallow audit write failures for privileged mutations.
- For unauthenticated or rejected requests, use middleware/filter coverage with careful exclusions for health checks and static assets. Prevent recursive logging if the audit sink itself fails.
- Add explicit correlation IDs and propagate them across API, background jobs, SignalR-triggered actions, and external provider calls.
- Add indexes matching filters (timestamp, category/severity, actor, outcome, event ID); verify query plans and avoid one index per arbitrary filter.
- Provide bounded retention with configurable policy by event class. Security/audit retention must be set by owner/legal requirements, not a hidden hard-coded default. Add archival/export before deletion if required. The cleanup job must report counts/errors and be retry-safe.

### A3. Alerts

Create rules with thresholds, deduplication windows, severity, and response guidance. Initial rules should include:

- repeated failed logins/lockouts for one account or many accounts from one source;
- repeated forbidden actions, role/scope escalation attempts, refresh-token reuse, device-reset abuse;
- unusual admin actions (role changes, bulk export, mass attendance changes, security setting changes, audit export/view bursts);
- high-rate probing, rate-limit bursts, suspicious upload patterns, repeated signed-link failures;
- audit pipeline/storage failure, SQL/Redis outage affecting controls, backup failure/staleness, restore-test failure, and low storage capacity.

Alerts must aggregate and suppress duplicates to prevent notification floods. Use configurable thresholds and allowlisted notification destinations. Show alert state, first/last occurrence, count, related events, owner/status, and acknowledgement/resolution history. Acknowledge is not a deletion. Send alerts through a durable provider integration; retry with backoff and monitor delivery failure. Do not send secrets or sensitive record payloads in email/push messages.

### A4. Admin UI

Add a sidebar item under the existing Admin section, e.g. **Security Center** with routes for **Audit Log** and **Alerts**. Requirements:

- server-side pagination and filters for date range, actor, event category, outcome, severity, IP, route/action, correlation ID, and target ID;
- default to recent high-signal events; clear UTC/local timezone display; safe detail panel with redaction;
- link correlated events and show denied vs successful outcomes distinctly;
- alerts list with acknowledge, assign, resolve, and notes, each action itself audited;
- CSV export only for authorized admins, bounded/date-limited, re-authenticated, audited, and formula-injection-safe;
- accessible responsive UI, loading/empty/error states, Arabic and English labels, and no sensitive data in browser logs/local storage.

### A5. Security tests and acceptance criteria

- Non-admin, unauthenticated, expired, password-rotation-required, and wrong-scope users cannot query, export, acknowledge, or alter audit/alert data through API or UI.
- Every event in the catalog is emitted exactly once or has documented at-least-once semantics; failed authorization and sensitive admin operations are covered.
- Passwords, cookies, tokens, QR payloads, signed links, raw bodies, and OAuth codes do not appear in persisted logs, API responses, exports, or application logs.
- Spoofed forwarded-IP headers from an untrusted network do not change the recorded source IP; trusted proxy behavior is tested.
- Large date windows, extreme filter lengths, malformed metadata, and concurrent requests stay within documented resource limits.
- Audit write failure behavior is tested, including a privileged state change, and cannot silently create an unaudited success.
- Alerts deduplicate, retry safely, and produce an auditable acknowledgement/resolution history.

## Part B — Backup Center and Google Drive

### B1. Backup scope and architecture

Backups must cover the SQL database and private uploaded files, plus necessary restore metadata. Do not back up transient caches or Hangfire queues unless a reviewed recovery requirement says otherwise. Configuration must identify secret references and version information, never export plaintext secrets, signing keys, refresh tokens, Firebase credentials, or `.env` files into Drive.

Use provider-neutral backup interfaces (`IBackupProvider`, `IBackupJob`, `IBackupCatalog`) and keep orchestration separate from Google Drive. Prefer native SQL Server backup/PITR tooling or a vetted backup service for database consistency; do not implement ad-hoc SQL file dumps. Use encrypted archives or provider-side encryption with documented key ownership. Back up files with a manifest containing object IDs, hashes, lengths, timestamps, and schema/app version. Ensure DB and files have a consistent recovery point or document the consistency window.

### B2. Google Drive connection

- Use Google OAuth 2.0 Authorization Code flow with PKCE, server-side state/nonce, strict redirect URI allowlist, CSRF protection, and least-privilege Drive scopes. Prefer an app-specific folder or `drive.file` scope where compatible; avoid broad full-drive access.
- Never ask admins to paste Google passwords or long-lived tokens. Store refresh tokens encrypted using a managed key/secrets service; support revoke/disconnect and token rotation. Do not expose OAuth tokens to the browser or log them.
- Show the connected Google account, granted scope, destination folder, last connection check, and disconnect control. Validate Drive API permissions and quota before enabling schedules.
- Upload encrypted, integrity-checked backup artifacts using resumable upload for large files. Use unique immutable object names, server-side manifest/catalog, checksum verification, and least-privileged folder sharing. Do not create public links.
- Retry transient errors with bounded exponential backoff, honor rate limits/quota, and report permanent errors. Prevent duplicate overlapping backup runs with a distributed lock/idempotency key.
- Make Google Drive optional and define an alternative provider or local development mode. Do not make API startup depend on Google Drive availability.

### B3. Backup configuration and controls

Admin-only settings should cover:

- enabled state, provider/account/folder, schedule and timezone, backup components, retention count/age, encryption/key reference, and notification destination;
- backup window, concurrency, bandwidth limits, and disk/temp-space threshold;
- last successful and failed run, next run, duration, size, checksum, version, and retention actions;
- manual **Run backup now** and **Verify backup** actions with recent re-authentication, confirmation, idempotency, and audit records;
- restore workflow shown separately and gated behind elevated permission, recent MFA/step-up, explicit target selection, pre-restore safety backup, and a deliberate confirmation step.

Never let an arbitrary Admin download or overwrite a production database directly from the UI. Define whether restore is an emergency operator workflow, staging-only workflow, or requires a second approver. Protect against restoring an attacker-controlled or stale archive: verify signatures/checksums, provenance, schema compatibility, and malware/content policy for file archives.

### B4. Retention, restore, and recovery objectives

- Obtain owner-approved RPO/RTO and retention requirements before setting schedules or deleting backups.
- Implement retention that preserves the required full/differential/log chain and never deletes the only known-good restore point. Log every retention deletion.
- Define encryption key backup/recovery separately from data backup; a backup whose keys are lost is not recoverable. Keep recovery material outside the same Drive account and access boundary.
- Run automated integrity checks after upload and scheduled restore drills into an isolated disposable environment. Verify row counts/critical invariants, file hashes, login, core API flows, and measured RTO.
- Document incident recovery, Google account compromise, quota exhaustion, key rotation, revoked consent, and provider outage procedures.

### B5. Backup tests and acceptance criteria

- OAuth tests cover invalid state, replay, CSRF, redirect manipulation, revoked consent, expired tokens, and secret redaction.
- Provider tests cover resumable upload interruption, timeout, quota/rate limit, duplicate job, checksum mismatch, corrupted archive, partial upload, and token refresh failure.
- Backup schedule is timezone/DST safe, distributed-lock protected, and monitored. Concurrent API instances cannot create duplicate destructive work.
- Restore test recovers DB and private files to a clean isolated environment from Drive without production credentials; checksums and application-level invariants pass.
- Retention tests prove required recovery points are preserved and deletions are audited.
- UI and API tests prove non-admins cannot inspect configuration, connection state, backup inventory, run/verify/restore, or delete artifacts.

## Suggested delivery sequence

1. **Discovery/design:** inspect existing audit implementation, all controllers/services, authorization policies, SQL permissions, proxy configuration, deployment topology, storage, and current backup capabilities. Produce event catalog, threat model, data-retention decision, RPO/RTO, and permission matrix.
2. **Audit foundation:** typed event schema, trusted request context, redaction, correlation IDs, durable write policy, DB migration/indexes, retention and operational metrics.
3. **Server security coverage:** instrument authentication, authorization failures, privileged mutations, exports, file operations, assistant actions, settings, and background jobs. Add authorization and redaction tests.
4. **Security Center UI and alerts:** Admin-only APIs, paginated views, filters, alert rules/deduplication/notification, audit exports, bilingual UI.
5. **Backup foundation:** provider-neutral jobs/catalog, encrypted SQL and file backup, integrity manifest, retention, idempotency, metrics, and local development provider.
6. **Google Drive:** least-privilege OAuth, encrypted token storage, resumable uploads, quota/error handling, Admin connection/settings UI, and audit coverage.
7. **Restore drills and release gates:** isolated restore test, failure injection, multi-instance checks, permissions review, RPO/RTO evidence, operational runbooks, and security review update.

Do not start with a broad “log every request and every field” interceptor or a UI-only permission check. Agree on the event catalog and data minimization first, then implement incrementally with tests.

## Project-specific starting points to verify

- Web admin navigation/routes: `frontend/web-doctor/src/layouts/MainLayout.tsx`, `frontend/web-doctor/src/routes.tsx`.
- Admin API surface: `backend/Mindtag.API/Controllers/AdminController.cs`; enforce authorization at every new controller action.
- Existing audit model/service: `backend/Mindtag.Core/Entities/AuditLog.cs`, `backend/Mindtag.Core/Interfaces/IAuditLogService.cs`, `backend/Mindtag.Infrastructure/Services/AuditLogService.cs`, `AppDbContext` mappings, and `AuditCleanupJob`.
- Existing audit usage is partial and action-specific; independently inventory every security-sensitive operation before declaring coverage complete.
- SQL migrations must be generated and reviewed. Never apply changes to an unknown or production database from application startup.

## Required final report from the implementing agent

Report implemented files and migrations, event coverage, privilege tests, redaction tests, actual backup/restore test results, Google OAuth scopes and secret handling, alert delivery behavior, RPO/RTO assumptions, operational requirements, and every unresolved production gate. Do not claim comprehensive logging, tamper-proof records, a “real” browser identity, exact IP location, or tested backup recovery without evidence.
