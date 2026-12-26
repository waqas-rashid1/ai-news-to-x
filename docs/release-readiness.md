# Release readiness

This file distinguishes simulated verification from live provider verification.

## Implemented

Independent deployment configuration, exact target discovery, state initialization, setup/activation/pause, recent AI source drafting, test posting, uncertain-outcome reconciliation and manual recovery, documentation, and community files.

## Validation

- Local checks and simulated provider lifecycle: pending final run.
- Hosted CI and public repository scan: pending publication.
- Fresh template generation and empty/paused state: pending publication.
- Live Buffer/Gemini read-only setup in an independent test repository: pending securely supplied test credentials.
- Live X posting from this reusable template: not performed; requires a designated test account and explicit authorization.

Until the live read-only acceptance check passes, releases must remain prereleases. Each deployer must still verify their own provider connections via setup. No original deployment state, secrets, post history, or profile assets are distributed.
