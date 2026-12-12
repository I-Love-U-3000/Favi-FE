# C23 regression M0–M2

Requires Node/npm, installed Microsoft Edge, backend at http://localhost:5000
with TasteFeed enabled and seeded images, and an already running FE dev server
at http://localhost:3000. Tests never start or stop services or install browsers.

From `favi-fe/`:

```powershell
npm install
npx tsc --noEmit -p .
npx playwright test --list
npm run e2e
# Optional alternate FE URL:
$env:E2E_BASE_URL = 'http://localhost:3000'
```

Runs one M0 flow and M2 in Vietnamese and English, sequentially in Edge.
Each test registers a unique account with a randomly generated password and
logs in through the UI. Accounts and reactions remain in the local test stack.
No credentials are printed; traces, screenshots and video are disabled.
M2 selects six grid images from two API groupIndex values to leave cluster
capacity for keyword creation. No mocked API responses are used.

Failures are reported in `test-results/` (ignored by git). The suite has no
automatic retries. Keep the shared backend and FE server running afterward.

## C23 local verification

- `playwright test --list`: three tests discovered.
- M0 opens the post through the Comments title and reads the reaction count
  by title (its accessible name is the numeric count).
- M2 waits for onboarding/profile/lock responses, anchors the locked cluster
  by ID across reordering, and checks deleted chip text exactly so remaining
  labels with numeric suffixes do not produce false failures.
- `tsc --noEmit -p .` is blocked by existing JSON content in
  `tsconfig.server.ts` (syntax errors). A TypeScript API check excluding that
  malformed file reported zero E2E/config diagnostics; unrelated diagnostics
  remain outside C23 scope.
- Existing `tests/feed-reason.cjs` and `tests/taste-onboarding.cjs` pass.
- Stabilization runs on 2026-12-13 passed each flow individually, but have
  not achieved 3/3 in one run. Later runs show `Failed to fetch` on real
  post/feed pages and missing profile responses; the cause is unconfirmed.
