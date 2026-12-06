# CI timing audit and redesign

Audit date: 6 December 2026 (Africa/Cairo). Baseline collected before this redesign.

Reviewed all **7,197 available workflow-run records**, from 29 July through 6 December 2026. Inspected actual jobs and steps from **73 runs** across all 19 historical workflow names. This is not a billing export or an exhaustive job-level audit of every historical run.

For each current workflow, the baseline uses its five most recent successful completed runs. The sample also includes up to two failures and one cancellation. Retired workflows use up to three successful runs, one failure, and one cancellation. Only latest attempts are inspected; all sampled attempts happened to be attempt 1. Running jobs at collection time are excluded from the timing sample.

Elapsed time is creation to final job completion; runner time sums job start-to-completion intervals, so parallel jobs count separately. GitHub billing rounding, runner multipliers and paid cost are not inferred. Historical counts span different workflow implementations and are not current failure rates.

## Current workflow baseline

| Workflow | Successful samples | Median elapsed | Median runner-minutes |
|---|---:|---:|---:|
| Browser Regression | 5 | 8:06 | 49.67 |
| Security | 5 | 2:10 | 5.28 |
| Full-stack Database Contract | 5 | 1:50 | 1.78 |
| PDF Inspector Contract | 5 | 3:00 | 2.97 |
| Production Deployment | 5 | 11:42 | 11.53 |

The deployment workflow includes waiting and deployment. Its gate spent a median **431 seconds (7.18 runner-minutes)** in the polling step. Removing that polling saves runner occupancy; it does not remove the necessary elapsed time waiting for verification.

Browser Regression was the dominant verification cost. The four duplicate focused jobs occupied median individual times of 123, 163, 193 and 221 seconds. Shards repeatedly installed the full frontend dependencies (median install step: 45 seconds); report merging installed them again (35 seconds). The slowest typical browser shard was iPhone WebKit shard 1 (338 seconds). These component medians must not be added and presented as an observed end-to-end saving.

## Implemented execution model

| Stage | Coverage |
|---|---|
| PR: Home/auth files | Frontend static/security checks, CodeQL, and four relevant spec files on desktop, 360px phone and iPhone WebKit |
| PR: other frontend files | All browser specs on those three profiles; unknown/shared UI cannot silently narrow the spec set |
| PR: backend files | Full backend static/security/unit checks, real PostgreSQL contract and production PDF runtime |
| PR: docs only | Deployment safety tests and the stable required aggregate; application jobs explicitly skipped |
| PR: CI/deploy/unclassified root files or unavailable diff | Complete verification, including all five profiles and ten browser shards |
| Push to production/main, manual CI or active scheduled CI | Complete verification; deployment only follows a merged PR on the production branch |

- One CI entry point calls reusable verification workflows in parallel.
- Frontend builds fall from six to one per full verification: five Browser Regression builds and one Security frontend build previously compiled the same app.
- Browser Regression full dependency installs fall from sixteen to one. Shards and report merging restore the exact three Playwright packages installed by the frozen lockfile. Collection with an isolated dependency tree is checked before publishing those packages.
- The four focused browser jobs are removed. Their tests remain in the full suite and applicable PR scope.
- The complete release suite still verifies all 790 test/project combinations exactly once across ten shards. Test retries, timeouts and ordering are unchanged.
- Next compiler cache, browser download cache and Docker layer cache reduce repeated setup. Browser OS dependencies are still installed.
- PDF host install/build/subset test execution is removed. The full backend Jest gate already includes every removed subset test; the production Docker build and OCR binary checks remain.
- PostgreSQL client installation is skipped when the runner already provides it.
- Deployment depends directly on `CI required checks`, replacing the 50-minute polling loop. The gate still validates the current branch HEAD, merged PR, canonical caller, exact SHA and successful aggregate through the API.
- Manual releases can retry a failed deployment when the same exact commit has successful verification. They cannot bypass failed or unfinished verification.
- PR parents can cancel older PR runs. Push parents have unique concurrency groups; obsolete verification is cancelled at individual job level. Production deployment retains separate non-cancelling serialization.
- Existing CI aggregate jobs publish real job and step timing without allocating another metrics runner.
- Trace and video recording move to the first retry, following Playwright's CI guidance. Previously every successful test incurred recording overhead before its diagnostics were discarded. Failure screenshots remain enabled; retried tests retain full traces and video. The first pilot exposed a WebKit practice-builder timeout: the trace showed successful generation/navigation, with its budget consumed by action stability/scroll retries and screenshot capture. Test assertions, retries and timeouts are preserved.

## Rollout and remaining limits

The stable required status is **CI required checks**. Branch protection should require it rather than individual conditional jobs or the old workflow contexts. The connected GitHub integration cannot read branch protection (HTTP 403), so existing required contexts could not be verified or changed. This must be checked before merging if the PR reports obsolete required checks as pending. Whole-workflow path filters are deliberately avoided.

Scheduled workflows are read from the repository default branch, currently `main`. The new CI schedule becomes active when this workflow reaches `main`; the existing schedule on `main` remains until then. PR and production-push execution work directly from this change on `agent/phase1-interactions`.

Production still builds images on EC2 using the existing deployment script, runtime configuration, migration rehearsal and rollback path. Moving to CI-built images deployed by digest is a further improvement, but requires a production registry and deployment-role permissions. This change does not introduce that infrastructure.

Savings above describe removed operations, not measured post-change performance. Compare the first successful CI summaries with this baseline before promising a percentage or adding more shards. Remaining tail latency is most likely WebKit execution; increasing parallelism without measuring would add setup overhead.

## All historical workflows

| Workflow | Runs | Success | Failure | Cancelled | Successful timing samples | Median elapsed | Median runner-minutes |
|---|---:|---:|---:|---:|---:|---:|---:|
| PDF Inspector Contract | 694 | 363 | 330 | 0 | 5 | 3:00 | 2.97 |
| Security | 2587 | 289 | 634 | 1663 | 5 | 2:10 | 5.28 |
| Production Deployment | 20 | 15 | 4 | 0 | 5 | 11:42 | 11.53 |
| Browser Regression | 2005 | 62 | 257 | 1685 | 5 | 8:06 | 49.67 |
| Full-stack Database Contract | 342 | 136 | 13 | 192 | 5 | 1:50 | 1.78 |
| Refresh patched dependency lockfiles | 4 | 1 | 3 | 0 | 1 | 1:05 | 1.03 |
| Repair production audit lockfiles | 7 | 5 | 2 | 0 | 3 | 0:33 | 0.52 |
| Refresh security lockfiles | 1 | 1 | 0 | 0 | 1 | 0:18 | 0.23 |
| Verify MCQ Choice Removal | 7 | 0 | 7 | 0 | 0 | — | — |
| Running Copilot Code Review | 7 | 7 | 0 | 0 | 3 | 7:34 | 7.48 |
| One-shot auth request type repair | 1 | 1 | 0 | 0 | 1 | 0:46 | 0.72 |
| One-shot reviewed security sink annotation | 1 | 1 | 0 | 0 | 1 | 0:13 | 0.17 |
| One-shot backend dependency repair | 1 | 1 | 0 | 0 | 1 | 0:32 | 0.45 |
| One-shot assessment JSX repair | 1 | 1 | 0 | 0 | 1 | 0:08 | 0.10 |
| Deploy AWS demo | 10 | 0 | 10 | 0 | 0 | — | — |
| Terraform IaC checks | 67 | 59 | 8 | 0 | 3 | 0:22 | 0.90 |
| Frontend CI | 654 | 19 | 174 | 461 | 3 | 9:30 | 9.10 |
| Backend release gates | 682 | 48 | 226 | 408 | 3 | 1:36 | 2.35 |
| Backend HTTP API | 106 | 15 | 17 | 74 | 3 | 1:11 | 1.08 |

Counts can include queued/running or other conclusions not shown in these three outcome columns. No successful duration is reported for workflows with no historical success.

The machine-readable [baseline](workflow-timing-baseline.json) contains sampled run links, outcomes, exact job timestamps and step durations. Retired repair, Terraform and former frontend/backend workflows are historical evidence; they are not reintroduced.

## Validation

- Actionlint validates the workflows, reusable inputs, permissions and expressions.
- Python tests cover scope fallback, exact-commit release authorization, superseded releases, failed/skipped/cancelled checks, manual retries, pagination and timing arithmetic.
- Existing mocked-Docker deployment tests verify migration failures and rollback behavior.
- Real Playwright collection verifies both the full ten-shard plan and the three-profile Home/auth plan without omissions or duplicates.
- An isolated tools-only probe verifies all specs collect using the same packages shipped to shards. Four real Home/auth smoke tests passed with those packages and the existing production build.
- 26 CI/release unit tests and nine existing deployment failure-path tests passed locally; this is not a claim that the full runtime browser suite was executed locally.

GitHub references: [reusable workflows](https://docs.github.com/en/actions/how-tos/reuse-automations/reuse-workflows), [required checks and skipped workflows](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks).
