# Release readiness

This file distinguishes simulated verification from live provider verification.

## Implemented

Independent deployment configuration, exact target discovery, state initialization, setup/activation/pause, recent AI source drafting, test posting, uncertain-outcome reconciliation and manual recovery, documentation, and community files.

## Validation

- Local type check, build, formatting, offline preview, and 33 tests: passed. Provider lifecycle tests use simulated HTTP; they do not publish.
- Production dependency audit: zero known vulnerabilities at the initial release-candidate check.
- Node 24 hosted CI: passed on the initial public commit. Each subsequent commit is checked by the same required CI job.
- Clean initial Git history and tracked-file credential/artifact scan: passed; GitHub secret scanning and push protection enabled.
- Fresh private repository generated from the template: passed. It began with one parentless commit, only main, no secrets, no variables, and no state. Its status workflow passed and reported not configured.
- Separate-account fork UI acceptance: not exercised; fork setup and scheduled-workflow enablement are documented.
- Live Buffer/Gemini read-only setup in an independent test repository: pending securely supplied test credentials.
- Live X posting from this reusable template: not performed; requires a designated test account and explicit authorization.

Until the live read-only acceptance check passes, releases must remain prereleases. Each deployer must still verify their own provider connections via setup. No original deployment state, secrets, post history, or profile assets are distributed.
