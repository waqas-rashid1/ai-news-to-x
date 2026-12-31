# AI News to X

Turn recent AI announcements into concise, source-linked posts on **your own X account**. GitHub Actions reads public RSS feeds, Gemini drafts and checks each post, and Buffer publishes it.

[![CI](https://github.com/waqas-rashid1/ai-news-to-x/actions/workflows/ci.yml/badge.svg)](https://github.com/waqas-rashid1/ai-news-to-x/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**[Use this template](https://github.com/waqas-rashid1/ai-news-to-x/generate)** · **[Edit posting schedule](SCHEDULE.md)** · [Setup guide](docs/setup.md) · [Operations](docs/operations.md) · [Contribute](CONTRIBUTING.md)

**Release candidate:** automated checks pass; independent live provider acceptance is still pending. See [release readiness](docs/release-readiness.md).

## What it does

- Selects AI stories from primary publishers published within the past seven days.
- Writes an original short post, checks source support, and appends the article link.
- Targets 14 posts per week by default: 08:17 and 20:17 UTC daily, starting on your chosen future activation date.
- Prevents repeated text/source URLs and saves state before contacting Buffer.
- Stops new submissions when an earlier result is uncertain.
- Uses **news only** by default: no verified news means no post. Optional evergreen fallback uses posts **you** supply.

This is a self-hosted template: each deployer uses their own accounts, credentials, repository, and state. No hosted service collects your keys. No X developer API key is required for this integration; you connect X through Buffer. It does not automate profile editing, replies, likes, follows, or DMs.

## Quick start — two secrets, one handle

You need a GitHub account, an X account connected in Buffer, a Buffer API key, and a Gemini API key. The default is **two posts daily at 08:17 and 20:17 UTC** (14 weekly slots). Before setup, use the **[schedule guide](SCHEDULE.md)** to choose your timezone and posting hours.

1. Click **[Use this template → Create a new repository](https://github.com/waqas-rashid1/ai-news-to-x/generate)**. Use the default branch only. Choose public for standard hosted Actions compute without a bill, or private if draft/state privacy is more important. Forks also work, but you must enable Actions and the scheduled workflow in the fork.
2. In **your new repository**, open **Settings → Secrets and variables → Actions → Secrets → New repository secret**. Add `BUFFER_API_KEY` from [Buffer Settings → API](https://publish.buffer.com/settings/api) and `GEMINI_API_KEY` from [Google AI Studio](https://aistudio.google.com/apikey). Never paste keys into a file, workflow input, issue, or pull request.
3. On the **Variables** tab, add `TARGET_X_HANDLE` with your X username, e.g. `your_handle` (no profile URL). The bot discovers your Buffer organization/channel IDs; you do not need to find them yourself.
4. Open **Actions → AI News to X → Run workflow**, choose **setup**, and run it on the default branch. Review the run summary: it should verify your exact handle and show a source-linked preview. Setup creates an independent state branch and leaves posting **paused**. A failed setup does not publish or activate.
5. Run the same workflow with **activate**, enter your handle in `confirm_handle`, and leave `start_date` empty to start tomorrow in the configured timezone. Activation sends no post. You may optionally enter a future `YYYY-MM-DD` start date.

**Test now:** after activation, run **test-post** with `confirm_handle`. It publishes one real verified news post immediately, at most once per local calendar day. The normal schedule stays anchored. The workflow cannot fall back to evergreen for this test.

**Pause:** run **pause**, or disable the workflow in Actions. Check Buffer separately for posts it has already accepted. To resume, run **activate** with the same handle and leave the date blank.

If an organization blocks write-capable workflow tokens, its administrator must allow this repository's setup/production jobs to write their own state branch. You do **not** need a personal GitHub access token in a secret; the workflow uses GitHub's short-lived token.

## How posting works

```mermaid
flowchart LR
    A[Daily Actions schedule] --> B[Check activation and cadence]
    B --> C[Recent RSS sources]
    C --> D[Gemini draft and evidence check]
    D --> E[Reserve slot in state]
    E --> F[Buffer sends to verified X handle]
    F --> G[Confirm published URL or block uncertain result]
```

The bot sends through Buffer's `shareNow` mode **when the workflow runs**. Expect a confirmed post under **Sent**, not a queue of future posts under **Scheduled**. `accepted` only means Buffer received it. `published` requires Buffer's sent status and a matching X post URL.

GitHub Actions may delay or drop scheduled runs. Missed dates are not replayed in a burst. A public repository's scheduled workflows can also be disabled after 60 days without repository activity; see [GitHub's schedule documentation](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows). Enable failure notifications and check `status` periodically.

## Customize before setup

- **Posting times, timezone, and cadence:** edit the clearly marked section at the top of [.github/workflows/bot.yml](.github/workflows/bot.yml). All schedule settings are in this one file. See **[SCHEDULE.md](SCHEDULE.md)** for copyable one-, two-, and three-post examples.
- **Writing voice, audience, model, content policy:** edit [config/user.json](config/user.json). Personalize the voice and sources for your audience.
- **Sources:** edit [config/sources.json](config/sources.json); only listed HTTPS hosts are followed. At most eight feeds are fetched with bounded size/time. Freshness is fixed at seven days.
- **Fallback:** `news_only` skips unsupported/unavailable news. `prefer_news` can use your unused original entries in [content/evergreen.json](content/evergreen.json). `evergreen_only` needs only Buffer. The file starts empty to avoid identical boilerplate posts across deployments. See [configuration](docs/configuration.md).

Once setup binds the account, cadence, and schedule, changing them blocks posting. For schedule changes, pause, edit the schedule, run **reschedule** with your handle, then **activate**. History is preserved and the new schedule starts on a future date. Account changes require a separate migration; see [operations](docs/operations.md). Never delete a ledger to clear an error.

## Cost and privacy

GitHub states that standard hosted runners are free for public repositories. Private repositories draw on their owner's plan allowance and billing settings. [GitHub billing](https://docs.github.com/en/actions/concepts/billing-and-usage).

Buffer includes API access on its Free plan with limits shared across the account. Gemini offers free quotas for eligible projects/models. Check both dashboards before activation; this code cannot determine whether your key is attached to a paid project. It does not enable billing or paid search grounding. Provider availability, limits, and pricing can change. [Buffer API access](https://support.buffer.com/en-us/articles/using-buffers-api-GtIYIQilz5) · [Gemini pricing](https://aistudio.google.com/docs/pricing).

In a **public** deployment repository, Actions logs and the `bot-state` branch expose intended post text, source links, and non-secret channel identifiers. A private repository provides more privacy. API keys belong only in Actions secrets; do not give repository write access to people you would not trust with workflow credentials.

## Troubleshooting

- **“Expected exactly one connected … channel”**: confirm your handle, reconnect X in Buffer, and remove ambiguity if the same profile appears more than once.
- **Gemini 401/403/404/429**: check the key, project eligibility, selected model, and quota. Do not enable billing just to make an error disappear if you require a free deployment.
- **No eligible supported content**: a publisher may have no recent AI story, the model may lack sufficient evidence, or a quota may be unavailable. News-only intentionally posts nothing. Inspect the summary; try preview later or add suitable primary feeds.
- **No scheduled posts in Buffer**: expected with `shareNow`; check Sent and the Actions ledger.
- **No scheduled Actions run**: check the default branch, workflow enablement in a fork, inactivity disablement, and GitHub status. Secrets do not transfer from another repository.
- **Outcome uncertain**: run `reconcile`; follow [recovery instructions](docs/operations.md). Never repeat the create request or erase state.

## Development and project status

Use Node 24 LTS. No credentials are needed for tests or the offline preview:

```bash
npm ci --ignore-scripts
npm run check
npm test
npm run preview:offline
npm run format:check
npm run scan
```

Tests simulate independent accounts, remote state, RSS, and publishing failures. A passing simulation does not prove a new user's live provider access. Every deployment must pass its own read-only setup before activation. Release validation and remaining limitations are recorded in [release readiness](docs/release-readiness.md).

Contributions follow [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md). Use authorized sources, respect publisher rights, and follow [X's automation rules](https://help.x.com/en/rules-and-policies/x-automation), including applicable automated-account labeling requirements. Avoid duplicative cross-account content and unsolicited engagement.

Licensed under [MIT](LICENSE). This project is independently maintained and is not affiliated with X, Buffer, Google, or GitHub.
