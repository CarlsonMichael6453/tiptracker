# Apron Pocket release checks

## Before distribution

- [ ] Keep `com.apronpocket.app`, `/tiptracker/` and the existing storage and backup identifiers. Coordinate any later URL change with the separate migration work in PR 34. Keep the original Home Screen installation until the new ledger is verified.
- [ ] Run a fresh `npm ci`, typecheck, unit suite and stamped phone browser checks. Inspect the generated site for the local OCR worker and data files. Verify the service worker on actual iPhone Safari and an installed Home Screen copy.
- [ ] On signed iOS and Android builds test opening, backgrounding, killing, retrying, updating an older install, lack of storage, and denying or cancelling document selection. Check keyboard clearance, large text, contrast and screen reader labels.
- [ ] Start with a synthetic Home Screen ledger containing multiple profiles, roles, overnight shifts, bills, envelopes, savings goals, tax settings, cash deposits and a stub with a saved photo. Save a private backup. Cancel sharing once and check the backup date. Locate the saved file before confirming success.
- [ ] Restore to a clean signed phone build. Check records, cents, clock times, active profile, themes, last backup day and photo. Export again and compare both copies. Test cancelling replacement and a damaged backup. Original device records must remain intact.
- [ ] On web, test photos, text PDFs, image-only PDFs, denial, cancellation, a failed first download and manual correction. Check network requests with synthetic data. Keep photo off by default. Remove a saved photo, reload and verify it is absent from a new export. Older exports must be protected or removed separately.
- [ ] Verify five restaurant workers can log a regular shift, double, shared tips and a late close. Aim for four of five unassisted repeat entries under 30 seconds with correct cents. Ask each person to distinguish cash on hand, estimated paycheck and earnings before withholding.
- [ ] Compare store privacy forms, listing copy, permissions and actual network traffic. Confirm support contact, rights, signing and release access. Distribute internally before a staged public rollout and watch for startup or save failures.

## Future pricing

Keep logging, existing records, correction, export and deletion available. This build has no payments. Before introducing a paid feature, document how existing users are treated. Test users above eight bills, six envelopes and two goals. Verify localized pricing, purchases, restore, refunds, subscription management if relevant and access to all existing records after expiry. A production checkout needs separate approval and device testing.
