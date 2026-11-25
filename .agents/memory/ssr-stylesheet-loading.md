---
name: SSR stylesheet loading
description: Keep server-rendered routes styled before client JavaScript loads.
---

For this app, load global styles from a stylesheet link in the HTML head instead of relying only on a CSS import in the client entry module.

**Why:** Crawlable routes render HTML before client JavaScript runs. Importing CSS only from the client entry allowed refreshed Preview pages to show raw server-rendered content while the module loaded.

**How to apply:** Preserve the stylesheet link in `index.html` when changing global CSS or build configuration, and verify a fresh page load as well as the production build.
