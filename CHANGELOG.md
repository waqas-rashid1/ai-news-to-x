# Changelog

## Unreleased

- Default to two daily posting windows (14 weekly slots).
- Put all schedule controls at the top of the workflow and add a prominent SCHEDULE.md guide.
- Support 1–6 posting hours with separate duplicate-protected slots and configurable day cadence.
- Add manual reschedule with future start, pause, exact-account checks, and preserved ledger.
- Existing deployments must pause and reschedule when adopting the new defaults; API secret names are unchanged.

## 1.0.0-rc.1 — 2026-12-26

- Independent template deployment with exact Buffer/X target discovery.
- Setup preview, explicit activation, pause, status, and manual recovery.
- Seven-day AI RSS selection, Gemini evidence checks, and news-only default.
- One daily schedule definition with configurable IANA timezone and cadence.
- Durable state, duplicate prevention, and uncertain-submission blocking.
- Offline provider simulations, read-only CI, pinned Actions, and contribution documentation.

Stable v1.0.0 is gated on the live integration acceptance check described in docs/release-readiness.md.
