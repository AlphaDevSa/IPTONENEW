---
name: Hosted PBX confirmation routing
description: Keep JavaScript and native hosted PBX form confirmations consistent across previews and the public domain.
---

Successful JavaScript submissions should navigate to the confirmation route's path on the current origin. Keep the absolute public URL for Formspree's native `_next` redirect.

**Why:** An absolute JavaScript redirect would send preview users to production and make local browser tests leave the preview, while relative routing works on both hosts.

**How to apply:** If the confirmation route or public host changes, update the JavaScript path and native Formspree destination together. Do not hard-code the production host into the JavaScript redirect.
