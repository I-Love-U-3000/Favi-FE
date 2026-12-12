# C23 — Playwright regression M0–M2

Run `npm run e2e` from `favi-fe/` with the existing backend on :5000,
TasteFeed enabled, seeded assets and FE dev server on :3000.
`E2E_BASE_URL` overrides the FE URL. Microsoft Edge must be installed.
The suite never starts/stops services, builds Next.js or installs browsers.

Three sequential tests use unique accounts: M0 registration/login, seed feed,
open post and Like HTTP 200/count increment; M2 in VI and EN covers onboarding,
reason chips, named clusters, persistent lock, keyword creation and deletion.

Stabilization: use Comments/reaction titles, cluster IDs across reorder,
wait for real onboarding/profile/PATCH responses, assert locked aria-pressed
and exact translated deleted chip text (labels may share a prefix).
No product behavior or backend changes.

Full TypeScript checking remains blocked by existing syntax errors in
`tsconfig.server.ts`; checking E2E/config diagnostics separately excludes it.
See `favi-fe/e2e/README.md` for prerequisites and retained test data.

Verification on 2026-12-13: three tests discovered; E2E/config diagnostics 0;
existing feed-reason and taste-onboarding checks pass. M0 and both M2 locales
have passed individually during stabilization, but no complete green suite
has been obtained: subsequent real Edge runs encounter `Failed to fetch`
on post/feed pages and missing profile responses. This remains unresolved;
no backend or shared dev-server changes were made.
