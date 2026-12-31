# Setup reference

Use the [README quick start](../README.md) for the shortest path.

## Credentials and account connection

1. Connect your X account using Buffer's normal sign-in/authorization flow. Never share your X password or cookies with this project.
2. Create a personal Buffer API key with account/organization/channel discovery and post read/create permissions. Scope names and availability may evolve; use the [official authentication guide](https://developers.buffer.com/guides/authentication.html). This template runs inside your own account and repository; it is not a multi-user OAuth service.
3. Create a Gemini API key in [AI Studio](https://aistudio.google.com/apikey). Keep an eligible project unbilled if you require free-only use. The default model is configurable in `config/user.json`; check the pricing/availability of that exact model.
4. Add the keys to YOUR repository's Actions secrets as `BUFFER_API_KEY` and `GEMINI_API_KEY`. Add `TARGET_X_HANDLE` as an Actions **variable**. Do not use workflow inputs for secrets. Repository secrets are the default supported path; if you prefer environment secrets, add the same `environment:` to both bot jobs yourself and configure its access rules.

No Buffer IDs, GitHub PAT, deploy key, or X developer key must be entered manually. GitHub's built-in token can write only to the current repository and is supplied only to the bot operation step.

## First setup and activation

Customize cadence and schedule before setup using [SCHEDULE.md](../SCHEDULE.md). `setup` matches the exact connected X profile, checks Gemini access, creates a supported preview, then creates an orphan `bot-state` branch containing an empty ledger. It creates no post. Repeating setup preserves activation state and history and checks the target again.

If a news preview cannot be generated, setup fails safely. Check model quota, primary feeds, or retry once the feed has enough evidence. Do not mistake a successful workflow with a different mode for completed setup.

`activate` requires `confirm_handle`; first activation uses tomorrow in the schedule's timezone unless `start_date` is a future date you specify. Activation verifies the connection again and sets `enabled=true`. On resume the original anchor is preserved.

A fresh repository is paused by the absence of state and never inherits someone else's state or secrets. Do not include the upstream template's other branches when generating a deployment. Fork users must enable Actions/scheduled workflows in their own copy.

## Verification

- `connections`: verify target and model access; no state writes or posting.
- `preview`: create a draft; no state writes or posting. This preview can select a previously used source because it does not load the ledger; production always does.
- `status`: show activation, next eligible dates, counts, and unresolved attempts. It does not contact publishing providers.
- `test-post`: after activation and exact-handle confirmation, create one verified news post now. Maximum one test slot per local date. It consumes its source URL and is distinct from normal schedule slots.

Check the run summary and the X URL. Buffer acceptance alone is not publication. The application's validation cannot guarantee every AI-written claim is correct; review early posts and pause if the writing is unsuitable.
