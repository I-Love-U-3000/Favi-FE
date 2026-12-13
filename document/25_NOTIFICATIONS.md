# C55 — Notification payload boundary

REST notifications return `{data,page,size,totalCount}`; the old FE assumed
`{items,page,pageSize,totalCount}`. Connecting SignalR triggered the initial REST
fetch and replaced the array state with undefined, crashing NotificationDialog.
notificationAPI now converts the REST page into PagedResult with an empty-array
fallback. fetchWrapper already camelizes REST keys.

The hub sends one notification DTO via `ReceiveNotification`, and a number via
`UnreadCountUpdated`. SignalR uses camelCase by default; its payload bypasses
fetchWrapper, so the notification boundary accepts both camelCase and PascalCase.
Both notification consumers reject missing IDs, prepend new IDs once and increase
the unread badge only for unread notifications. The server count remains authoritative.
Dialog also guards its array and page items, and loads the correct next page.

Gateway routes hubs at the root, not under /api:
`NEXT_PUBLIC_HUB_URL=http://localhost:5000`.
Empty or whitespace-only values disable connection creation in notification
context/hook and both chat consumers. Trailing slashes are removed.

## Verification and handoff

From favi-fe, run:

```powershell
npx tsc --noEmit -p .
node tests/notifications.mjs
npx eslint src/components/NotificationDialog.tsx src/lib/api/notificationAPI.ts src/lib/contexts/SignalRContext.tsx src/lib/hooks/useSignalRNotifications.ts src/lib/hooks/useSignalRChat.ts 'src/app/[locale]/chat/page.tsx' e2e/helpers.ts e2e/m5-notifications.spec.ts tests/notifications.mjs
```

Opus: set NEXT_PUBLIC_HUB_URL above in the dev server environment and restart the
existing dev server yourself. C55 does not change .env.local or control services.
Supply E2E_NOTIFICATION_USER and E2E_NOTIFICATION_PASSWORD securely in the test
environment for one existing account that has completed onboarding. Then run:

```powershell
$env:NEXT_PUBLIC_HUB_URL = 'http://localhost:5000'
npx playwright test --reporter=line
```

M5 logs in once, opens the bell on /vi/home and asserts no pageerror/Application
error. Without account variables it skips with a prerequisite reason.
Realtime is explicitly skipped: existing helpers have no second account.
Without a hub URL, its skip reason identifies disabled realtime instead.
Other specs retain their existing registration flows.

The required tsc command is blocked by pre-existing syntax errors in
tsconfig.server.ts. ESLint has no errors; existing warnings in chat consumers
and effect dependencies are retained to respect the chat URL-only scope.
Comparing TypeScript diagnostics against HEAD with only that malformed file
excluded gives 51 before and 51 after, with zero new diagnostics. The temporary
comparison script was removed. Normalization self-check passes; Playwright
discovers both M5 tests. Browser execution awaits the existing account variables.
