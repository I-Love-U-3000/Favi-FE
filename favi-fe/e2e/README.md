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
- One Edge run reached the real app/API; all three tests failed at locators:
  M0 clicked the image viewer instead of opening a post; M2 matched the toast
  notification region. Locators were corrected to the Comments button and
  regions within main. The suite was not rerun, per the one-run task limit.
- `tsc --noEmit -p .` is blocked by existing JSON content in
  `tsconfig.server.ts` (syntax errors). A TypeScript API check excluding that
  malformed file reported zero E2E/config diagnostics; unrelated diagnostics
  remain outside C23 scope.
- Existing `tests/feed-reason.cjs` and `tests/taste-onboarding.cjs` pass.
