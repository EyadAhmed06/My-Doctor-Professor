# Parallel browser regression

The Browser Regression workflow retains the existing focused contracts and splits the full suite into two file-level shards for every Playwright project. The current five configurations produce ten independent test jobs. They run concurrently when GitHub runner capacity is available.

## Execution

1. The shared build job collects the complete suite and every shard. It compares actual test identities and rejects omissions, duplicates, unexpected tests, unsupported browser installers, or empty shards. It produces the matrix from the configured Playwright projects.
2. The production frontend is built once, with `NEXT_PUBLIC_API_URL=/api/v1`. Its standalone server and static assets are transferred as one tar archive so hidden files, modes, and symlinks survive artifact storage.
3. The shards wait only for the shared build and may run alongside the focused contracts, with `max-parallel: 10`. A slow or failed focused contract does not suppress shard execution; the final aggregate still requires every focused contract to succeed. Each shard installs its own browser engine, restores that exact build, and runs `playwright test --project=… --shard=…`.
4. `fail-fast: false` allows the remaining shards to finish even if one fails. Each shard uploads a uniquely named blob report and retains failure evidence.
5. The final job keeps the existing **Full browser regression** check name. It merges the blob reports into one HTML artifact and requires the build, all shards, and all focused contracts to succeed. Failure, cancellation, or a skipped prerequisite blocks success.

The overall workflow is still named **Browser Regression**, so the exact-commit production release gate keeps waiting for the whole workflow. Pull requests (including drafts), production-branch pushes, and manual dispatch remain enabled. No test filters, browser configurations, retries, or timeouts are removed or relaxed. `fullyParallel: false` remains unchanged, preserving test ordering within each file.

## Local verification

From `frontend`, install dependencies and run:

```sh
node scripts/verify-browser-shards.mjs
```

To run one portion of the suite:

```sh
npx playwright test --project=chromium-desktop --shard=1/2 --reporter=list,blob
```

Download `browser-combined-report` from the workflow for the complete HTML report. Individual shard artifacts identify their browser configuration and shard number.

Splitting reduces the amount of test execution assigned to each runner. Actual elapsed time depends on available concurrent runners, browser installation, build transfer, and the slowest shard; it should be measured from completed runs rather than assumed to improve tenfold.
