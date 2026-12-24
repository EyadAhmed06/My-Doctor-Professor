# AI handoff: My Doctor & Professor

This is the one living status document for the project. Update it in the same pull request as any change that affects it. Do not start another status document.

**Last verified:** 2026-12-24, by reading the code, CI and release logs, and by running access checks against a local database. The live site was not opened.

## Branch and deployment

| Item | Value |
| --- | --- |
| Repository | `EyadAhmed06/My-Doctor-Professor` (private) |
| Production branch | `agent/phase1-interactions`. Not `main`, which has diverged. |
| Branch HEAD when verified | `ad7b72393fe78eb8424defc5788a376e88cfadd9` (README only, CI failed at CodeQL) |
| Deployed commit | `5a5a4ff2bf16d94c5c5bbd90e9b064db19d9f501` (CI run 51647149832, gate and release jobs passed) |

Always check these again with `git ls-remote` and the latest release job. "Merged" does not mean "deployed", and "deployed" does not mean "verified in the live app".

**Release blocker:** the CodeQL job cannot upload results because code scanning is not enabled for this repository. The job last passed shortly before the repository became private. Until this is resolved, no push to the production branch can be released. Also confirm that the EC2 host can still run `git fetch` now that the repository is private.

## Architecture

- **Frontend (`frontend/`):** Next.js 16, React 19, Tailwind 4, Three.js, Playwright.
- **Backend (`backend/`):** NestJS 11, TypeORM, PostgreSQL 17. Schema sync is disabled. The SQL baseline is in `backend/database/schemas` and migrations are in `backend/src/database/migrations`.
- **Content model:** semester, course, week, lecture, topic. Resources belong to lectures. MCQs and bank essays belong to topics. Essay cases belong to weeks.
- **Bundles:** `bundle_courses` links shared courses. `bundle_weeks` optionally limits a bundle to certain weeks. Access rules are in `backend/src/modules/bundle-access/`.
- **Authentication:** JWT with refresh rotation, role guards and trusted devices.
- **Storage:** uploads, the private PDF library and encrypted support attachments are on the EC2 host's persistent volume.
- **AI:** OpenRouter, for MCQ explanations.
- **Production:** Docker Compose and Caddy on one EC2 host in eu-north-1. `deploy-aws.yml` and `infra/` are a separate demo.

## Feature status

| Feature | Status |
| --- | --- |
| Shared courses, multi-bundle course creation | Implemented and deployed |
| Student workspace, study plan, notebook, flashcards, mock exams | Implemented and deployed |
| MCQ importer | Implemented and deployed |
| AI explanations | Partially implemented: skipped questions lack a reason |
| Essay importer | Partially implemented: bank essays and cases use unrelated destinations |
| Essay cases for students | Broken: access rules are incomplete |
| Bank essay practice page | Partially implemented: API only, no route uses the page |
| Private PDF library | Implemented and deployed |
| Instructor course workspace | Partially implemented: main redesign deployed, polish remains |
| My Bundles | Partially implemented: UX redesign open |
| Subscriptions, promo codes, Paymob | Partially implemented: plan tiers do not limit weeks or essays |
| Notifications popover, feedback, support, trusted devices | Implemented and deployed |
| Instructor and admin navigation | Implemented and deployed |
| Off-host backup of uploads | Not implemented in the release path; host not inspected |
| Analytics page, notifications inbox, watermarks, XP and shield, achievements, milestones, streaks, dashboard mastery and activity charts, Study Guides page | Explicitly removed by product decision; data kept |

## Product decisions

- One course, many bundle links, one source of truth. Never duplicate records to solve a shared-data problem.
- Do not bring back the removed features above, and do not delete their data.
- Winter semesters are odd; spring semesters are even.
- Notifications stay in the bell popover.
- Study plan changes need a preview and explicit confirmation. Pinned and completed work is preserved.
- Text sizes: body 16px, supporting 14px, question stems 17px, choices 18px. Support Arabic, right-to-left layout and reduced motion.
- Light mode is indigo without green or teal. Dark mode keeps green and teal. Keep the restored landing and sign-in design.
- Instructor navigation has at most six entries (five today) and no Help entry. No imposed side panels.
- PDFs are private to the instructor. Limits: 50 MB per file, 5 GB per instructor, 200 pages, 10 MB attachments. Deleting a PDF deletes its conversions, never published questions.
- MCQ import treats source answers as authoritative: four or five choices, exactly one correct, and confirmation for four. Never weaken validation or tests to make something pass.
- Feedback and support are separate. A support request never grants access, approves a device or resets a password.
- The first two devices are approved automatically. A third needs an admin and replaces one chosen device.

## Outstanding tasks, in order

1. Unblock releases (see above).
2. Complete the essay case access rules.
3. Keep payment and attempt history when bundles or essay cases are deleted.
4. Respect bundles limited to chosen weeks when a new week is added, and create and link the week in one transaction.
5. Unify essay import around one lecture choice, with no second copy.
6. Show the reason for each skipped AI explanation.
7. Redesign My Bundles and finish the course workspace.
8. Back up uploads off the host.
9. Close superseded pull requests, remove unused components, consolidate global stylesheets, and move CodeQL to v4.

## Known bugs

- `essay-cases.service.ts` checks course access but not the bundle's week rules.
- `bundles.service.ts` `deleteBundle` removes enrollments, including paid ones.
- `academic.service.ts` `createWeek` adds new weeks to published bundles that were limited to chosen weeks, and skips limited drafts.
- `essay-question-import-page.tsx` `normalizedSubject` has doubled backslashes in a regular expression, so "Lecture N:" is never stripped and topic suggestions miss.
- `question-import-page.tsx` `generateExplanations` drops ineligible questions without counting them.

## Test commands

CI uses Node 22. Run `npm ci --ignore-scripts` in each workspace first.

```sh
# backend
npm run lint
npm run build
npm test -- --runInBand
npm run migration:verify-ledger
# backend, with an isolated PostgreSQL 17 database configured
npm run migration:run
npm run test:e2e -- --runInBand

# frontend
npm run lint
npm run build
npm test
npm run audit:ui-actions
npm run audit:security
CI=true node scripts/verify-browser-shards.mjs
```

Browser test scopes are described in [Browser regression CI](browser-regression-ci.md).

## Deployment procedure

1. Open a pull request into `agent/phase1-interactions` and wait for `CI required checks`.
2. Merge it. The push runs full CI, then `deploy / gate` and `deploy / release` in `ci.yml`. The gate accepts only a commit from a merged pull request that is still the branch HEAD.
3. Confirm that the `deploy / release` job succeeded, then check the change in the live app.
4. For a manual release, run the Production Deployment workflow on this branch with `confirm` set to `DEPLOY`.

`deploy/update-ec2.sh` backs up the database, rehearses migrations on a restored copy, checks the candidate over HTTPS, and rolls back images on failure. It does not reverse migrations, so keep them compatible with the previous version. Never force-push the production branch or bypass a gate. See [GitHub production deployment](../deploy/GITHUB_PRODUCTION_DEPLOY.md).

Keep `EMAIL_OUTBOX_ENCRYPTION_KEY` stable and securely backed up. Support attachments cannot be read without it.
