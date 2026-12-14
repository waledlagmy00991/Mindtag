/* Read-only preflight. Run against the reviewed target before applying
   20261205105219_EnforceOpenAlertDeduplication. Do not auto-delete or merge rows. */
IF EXISTS (
    SELECT 1
    FROM [SecurityAlerts]
    WHERE [State] <> N'Resolved'
    GROUP BY [DeduplicationKey]
    HAVING COUNT_BIG(*) > 1
)
BEGIN
    SELECT [DeduplicationKey], COUNT_BIG(*) AS [UnresolvedAlertCount]
    FROM [SecurityAlerts]
    WHERE [State] <> N'Resolved'
    GROUP BY [DeduplicationKey]
    HAVING COUNT_BIG(*) > 1
    ORDER BY [DeduplicationKey];

    THROW 51000, 'Duplicate unresolved security alerts exist. Review and remediate with an approved evidence-preserving data migration before creating the unique index.', 1;
END;

SELECT N'Preflight passed: no duplicate unresolved security-alert keys.' AS [Result];
