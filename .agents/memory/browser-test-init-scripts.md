---
name: Browser test init scripts
description: Reliable setup for globals mocked before page scripts in browser tests.
---

In this project’s Playwright browser tests, install global test mocks with `page.addInitScript({ content: ... })` rather than passing a callback. The callback form did not expose the mock on the loaded page under the Node test runner; the content-string form did.

**Why:** Tests that need to observe globals before hydration can otherwise give false negatives even when the app behaves correctly.

**How to apply:** Use a content string when adding `window` globals before navigation in Playwright tests; verify the mock exists in the loaded page before relying on its events.
