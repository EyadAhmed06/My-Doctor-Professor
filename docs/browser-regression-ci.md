# Browser regression CI

The execution model and measured baseline are documented in [CI timing audit and redesign](ci/workflow-efficiency.md).

`ci.yml` is the entry point. Browser Regression is reusable and runs once per selected verification scope. It shares one production build and lockfile-installed Playwright tools, removes overlapping focused jobs, and verifies every selected test/project identity belongs to exactly one shard.

Release, CI-configuration and unknown-root changes use all five profiles with two shards each (ten jobs). Ordinary frontend PRs use desktop, 360px phone and iPhone WebKit; only explicitly classified Home/auth changes select a smaller spec set. Backend-only and documentation-only PRs omit browser execution. Missing diffs select full coverage.

Run the complete coverage check locally from `frontend`:

```sh
CI=true node scripts/verify-browser-shards.mjs
```

Inspect the scoped PR plan:

```sh
CI=true CI_BROWSER_FULL=false CI_BROWSER_SPECS='["session-theme.regression.spec.ts","theme-layout.audit.spec.ts","platform-completion.spec.ts","workspace.smoke.spec.ts"]' node scripts/verify-browser-shards.mjs
```

Execution uses the same scope reader:

```sh
CI=true node scripts/run-browser-ci.mjs --project=chromium-desktop --shard=1/2 --reporter=list,blob
```

The existing combined HTML and per-shard failure artifacts remain available. `CI required checks` is the stable merge/release aggregate. Timing appears in its job summary. Application test retries, timeouts and within-file ordering are unchanged.
