# Production database deployment

## New production database

1. Provision an empty SQL Server database and a deployment identity allowed to create/alter schema. Keep the API identity at the minimum runtime permissions needed after deployment.
2. Review `production-migrations.sql` for the target release and execute it against that empty database using the release/deployment pipeline or SQL Server tooling.
3. Verify that `__EFMigrationsHistory` contains `20260501184500_InitialCreate`, `20261204163957_SyncCurrentModel`, `20261204165834_RequirePasswordChange`, `20261204171525_AddOperationalIndexes`, `20261205080157_EnforceSqlServerCascadeSafety`, `20261205091317_SecurityAlertsTotpAndBackupCatalog`, `20261205092100_SecurityAlertsTotpBackupCatalogV2`, `20261205104445_AddSecurityAlertActionHistory`, and `20261205105219_EnforceOpenAlertDeduplication`.
4. Set the API connection string in the secret store, then start the API. Startup checks that no migrations are pending and fails closed otherwise.

The script is idempotent for databases already tracked by these migration IDs. It does not create the SQL Server database itself.

## Existing database

Do not run the script against a database created by `EnsureCreated` or an earlier deployment until its schema has been inventoried and compared. `EnsureCreated` databases have no migration history, so EF cannot infer which schema version they contain. Back up and rehearse a reviewed baseline/upgrade script on a production copy before release. Do not insert migration history rows by hand without verifying every table, column, index, constraint, and default.

## Security alert deduplication preflight

Before applying migration `20261205105219_EnforceOpenAlertDeduplication` to an existing database, execute the read-only `preflight-alert-deduplication.sql` against that exact, reviewed target. It reports duplicate unresolved keys and throws instead of changing data. If it reports duplicates, stop deployment and prepare an owner-approved, evidence-preserving remediation; do not delete alert rows or mark them resolved merely to make the index succeed. Re-run the preflight after remediation and before applying the migration.

## Future schema changes

Create migrations with EF Core 10 using `AppDbContextDesignFactory`; generate and review an updated idempotent SQL script as a release artifact. Do not apply schema changes automatically from API startup. The security/alerts/TOTP/catalog/action-history/deduplication migrations are staged in this release artifact but have not been applied. The deduplication index creation requires checking existing alert rows for duplicate unresolved keys before deployment; remediate duplicates through an approved data migration rather than dropping evidence. Run only against a known, inventoried disposable or approved target after checking its migration history; never run against an unknown or production database without the normal release approval and backup rehearsal.
