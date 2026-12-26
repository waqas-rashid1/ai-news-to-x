# Security policy

Report vulnerabilities privately using [Report a vulnerability](https://github.com/waqas-rashid1/ai-news-to-x/security/advisories/new). Do not publish exploit details or credentials in an issue. If private reporting is unavailable, open an issue requesting a private reporting route without including sensitive details.

Include the affected version, a minimal sanitized reproduction, expected/observed behavior, and potential impact. Maintainers will review reports as capacity permits; there is no guaranteed response time or paid support service. The latest release is the supported version; prereleases may still have unresolved integration limitations.

The bot's important boundaries are the exact X target, repository/account binding, secret isolation from PR jobs, state reservations, source allowlists, and refusal to retry uncertain writes. GitHub write collaborators can modify code that uses your secrets, so grant write access carefully.

If a key is exposed, revoke it at Buffer or Google first, then replace the Actions secret. Remove exposed material from logs/history where possible. Do not rely solely on GitHub log redaction. Never include your real keys in a report.
