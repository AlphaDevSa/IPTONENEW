---
name: Public site hosting
description: The current hosting distinction between the Replit app and the public IPT One domain.
---

The production domain `https://iptone.co.za` is connected to the current Replit Autoscale deployment. The earlier LiteSpeed-hosting observation is stale.

**Why:** Production deployment information identifies the public domain as a Replit-hosted app, so the old separate-host warning would misdirect future production checks.

**How to apply:** Use the Replit deployment as the publishing path, then verify the public domain after publishing. Recheck current deployment details if hosting may have changed.
