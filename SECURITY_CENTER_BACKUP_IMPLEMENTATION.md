# Security Center and Backup Implementation Status

## Implemented

- Admin-only security audit search/export and alert management endpoints are available. Audit query ranges and result limits are bounded; CSV output escapes cells and prevents spreadsheet formula execution. Audit metadata is not returned.
- Google Drive connect/disconnect mutation endpoints require a fresh TOTP step-up; endpoint authorization regression tests cover role and step-up denial for the security center and stale step-up denial for Drive operations.
- TOTP enrollment/confirmation and step-up verification are implemented. Seeds are protected with ASP.NET Data Protection, recovery codes are stored as hashes, accepted TOTP counters are tracked, and step-up state is persisted with a five-minute validity window.
- Refresh-token rotation carries forward the original authentication timestamp instead of treating refresh as a new login.
- Security alerts are persisted and deduplicated for a selected set of event rules. Occurrence counts now track events attached to the alert, with each occurrence retained separately. A filtered unique index enforces one unresolved alert per deduplication key; concurrent insert conflicts are retried against the existing alert. These are internal DB records only; there is no external notification provider, durable delivery worker, or retry guarantee.
- Alert acknowledge/assign/resolve operations now append actor, action, owner, note, and timestamp history in the same relational transaction as the alert state update. The history endpoint is step-up protected and capped at 100 rows; ordinary EF tracked update/delete is rejected. It records actions from rollout onward; no historical actions can be reconstructed. SQL-level mutation remains outside the application guard.
- The Security Alerts UI exposes the bounded action history and assignment-to-self behavior.
- Backup Center and Google Drive status/connect surfaces are explicitly fail-closed. The backup provider is disabled and Drive OAuth/token handling is not implemented. No backup or restore is claimed.
- EF migrations `20261205091317_SecurityAlertsTotpAndBackupCatalog`, `20261205092100_SecurityAlertsTotpBackupCatalogV2`, `20261205104445_AddSecurityAlertActionHistory`, and `20261205105219_EnforceOpenAlertDeduplication` plus an idempotent SQL deployment artifact are staged. `dotnet ef migrations has-pending-model-changes` reports no model drift. No database has been migrated as part of this work.
- A read-only duplicate-alert preflight script is staged at `backend/deploy/preflight-alert-deduplication.sql`. It has not been run against any database; existing-target migration requires an approved target and a clean preflight result.
- The API build succeeded with zero warnings/errors; the frontend production build and TypeScript check passed; the backend suite passed 103 tests. npm reports an existing unknown `tmp` environment configuration warning. Tests cover alert deduplication/event counting, history immutability and retrieval, HTTP denial without step-up, export range rejection, and CSV formula-injection protection.

## Limits and release gates

- Audit instrumentation is partial and is not a request-wide, exactly-once capture guarantee. Alert state mutations and their audit records are transactional with relational providers; this guarantee does not extend to every sensitive mutation elsewhere in the application.
- TOTP enrollment/step-up attempts are limited to five tries per account per 15-minute Redis window. TOTP counter acceptance and one-time recovery-code consumption use conditional database updates on relational providers; non-relational test providers use a local fallback. Service tests cover the rate limit, repeated counter rejection, and one-time recovery-code use. Cross-instance concurrency has not been integration-tested against SQL Server/Redis; these controls still require deployment verification and external security review.
- Existing retention policy/defaults have not been owner/legal approved. EF append-only guards do not protect against raw SQL, DB administrators, or retention deletion.
- Alerts have no external notification/delivery guarantees. Rules cover selected events only.
- Backups require approved provider/storage, encryption and key-recovery lifecycle, consistent database/private-upload capture, owner-approved RPO/RTO/retention, and restore approver. No isolated restore drill has been performed.
- Google Drive requires OAuth client credentials, strict redirect allowlist, state/PKCE/replay protections, encrypted token storage with managed key recovery, destination approval, and operational revocation handling.
- The SQL migration artifact is generated but must be reviewed and deployed only through the approved release process against a known target after confirming migration history. It has not been applied.
- Dependency/security audit, production database migration review/deployment, and full release verification remain outstanding.

## Operational requirements

- Configure trusted proxy addresses before relying on captured client IP data; forwarded headers are not identity proof.
- Restrict database permissions for audit rows and protect privileged DBA access independently of EF guards.
- Obtain owner/legal decisions for retention, backup objectives, key recovery, providers, notification destinations, and restore approval before enabling production operations.
