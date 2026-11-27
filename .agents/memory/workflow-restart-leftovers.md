---
name: Workflow restart leftovers
description: Detecting duplicate dev servers and stale Vite HMR port conflicts in this Replit workspace.
---

Repeated workflow restarts can leave an orphaned `npm run dev` process even though only one configured workflow is listed. The old process may keep port 24678 (Vite HMR) or 5000 while a new workflow appears to run, producing stale modules and intermittent invalid-hook errors.

**Why:** This was verified with duplicate application process trees, a `Port 24678 is already in use` workflow error, and an invalid-hook error that could not be reproduced after cleanup.

**How to apply:** When HMR reports port 24678 in use or component errors appear intermittent, inspect process listeners and the process tree before repeating restarts. Stop the configured workflow, terminate only confirmed orphan app processes, then restart once and verify port listeners and route rendering.

## Preview WebSocket routing

In middleware-mode Vite, keep live-update WebSockets on the application’s HTTP server rather than relying on a separate default port.

**Why:** A direct local screenshot can connect successfully while the public Preview domain cannot reach the separate live-update port. This produces unhandled WebSocket rejections even when the page itself renders correctly.

**How to apply:** Verify browser navigation against the proxied Preview address, not only localhost, when investigating intermittent module-loading or live-update errors.
