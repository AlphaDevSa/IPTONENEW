---
name: Dropdowns in embedded previews
description: How to diagnose form dropdowns that users report as not opening in the embedded site preview.
---

When a user reports that a dropdown does not open, first identify the exact page and field. Test the native select with a real pointer click and option selection before changing shared styles. If the user still cannot see the native popup, use a controlled, accessible listbox rendered in a portal for the affected field instead of relying on the browser popup.

**Why:** In the IPT One preview, native selects accepted pointer and keyboard selection in browser automation even though the user reported that the popup did not appear. The contact inquiry dropdown became reliably visible and selectable when rendered as a portaled menu.

**How to apply:** Fix the specific field the user identifies. Verify the menu becomes visible on click, a pointer can choose an option, the value updates, and the menu closes. Do not migrate every native select without confirming the remaining scope.
