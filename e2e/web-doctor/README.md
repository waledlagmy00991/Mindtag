# Mindtag Web-Doctor Opaque-Box E2E Test Suite

Self-contained, zero-dependency Node 24 (`v24.13.0` native `WebSocket` & `fetch`) + headless Microsoft Edge CDP E2E test harness for `frontend/web-doctor`.

## Directory Layout

```
e2e/web-doctor/
├── run.mjs               # CLI test runner (--tier, --screenshots-dir, --skip-build-lint, --base-url, --filter, --json-out, --verbose)
├── README.md             # Usage & architecture documentation
├── lib/
│   ├── server.mjs        # Runs npm lint/build & spawns vite preview on ephemeral free port
│   ├── cdp.mjs           # Headless Microsoft Edge CDP driver over native WebSocket
│   ├── mocks.mjs         # Stateful CDP Fetch router covering all 47 HTTP endpoints + SignalR LongPolling
│   └── assertions.mjs    # Zinc palette, WCAG contrast, Inter/Cairo typography, Mindtag logo/favicon & responsive evaluators
└── tests/
    ├── helpers.mjs       # Route seeding & mobile drawer test helpers
    ├── tier1.mjs         # Tier 1: 50 feature coverage tests (5 per feature F1–F10)
    ├── tier2.mjs         # Tier 2: 50 boundary & corner case tests (5 per feature F1–F10)
    ├── tier3.mjs         # Tier 3: 12 cross-feature pairwise combination tests
    └── tier4.mjs         # Tier 4: 6 real-world multi-step end-to-end journeys
```

## Prerequisites

- Node.js `v24.x` (native global `WebSocket` and `fetch`).
- Microsoft Edge installed at `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe` (override with `EDGE_PATH` env var).
- `frontend/web-doctor` dependencies installed (`npm install` already run).

## Running the Tests

Run the complete 4-tier suite (includes `npm run lint` + `npm run build` + `vite preview`):
```bash
node e2e/web-doctor/run.mjs
```

Run a single tier against an already-built `dist/`:
```bash
node e2e/web-doctor/run.mjs --tier 1 --skip-build-lint
node e2e/web-doctor/run.mjs --tier 2 --skip-build-lint
node e2e/web-doctor/run.mjs --tier 3 --skip-build-lint
node e2e/web-doctor/run.mjs --tier 4 --skip-build-lint
```

Filter tests, capture screenshots, or write structured JSON results:
```bash
node e2e/web-doctor/run.mjs --tier 1 --filter T1-F2 --screenshots-dir e2e/web-doctor/screenshots --json-out e2e/web-doctor/report.json --verbose
```

## Exit Codes

- `0`: 100% of selected tests passed.
- `1`: One or more tests failed (or build failed).
- `2`: Fatal CLI/runner configuration error.
