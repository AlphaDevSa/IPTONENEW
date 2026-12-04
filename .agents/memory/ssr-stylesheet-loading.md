---
name: SSR rendering and development refreshes
description: Keep SSR routes styled and client/server markup in sync during development.
---

For this app, load global styles from a stylesheet link in the HTML head instead of relying only on a CSS import in the client entry module.

**Why:** Crawlable routes render HTML before client JavaScript runs. Importing CSS only from the client entry allowed refreshed Preview pages to show raw server-rendered content while the module loaded.

The development server also keeps its server-rendering imports outside Vite's client HMR cycle. Editing a React component shared by SSR and the browser can leave server HTML stale while the client updates, causing a hydration mismatch.

**Why:** The browser hydrates the server-rendered markup, so differing text or structure can produce runtime errors even when each version works by itself.

**How to apply:** Preserve the stylesheet link in `index.html`; restart `Start application` after changing shared React components, then verify a fresh Preview load has no hydration errors.
