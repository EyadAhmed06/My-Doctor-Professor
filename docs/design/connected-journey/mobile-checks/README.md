# Mobile UI corrections — 5 December 2026

## Reported failures

The seven red jobs on commit `ef4709889dfe7d30f6e317a2cd3d485d19cb394a` were six executions of the same language-switching failure plus the aggregate workflow. The redesigned public header removed the explicit Arabic/English control expected by `platform-completion.spec.ts`. The fix restores both direct language choices with accessible labels and pressed states; it retains the existing locale persistence and RTL behavior. Security and database-contract workflows had already passed.

## Screen-by-screen corrections

- Assessment session: place the question before numbered navigation and secondary statistics on mobile. Replace the tall overview with an expandable answered/progress summary. Remove its duplicate mobile legend, shorten the tutor save explanation, compact the status header, and keep Previous / End / Next available in a fixed action bar with safe-area spacing. Desktop overview stays expanded. Answer saving, flags, annotations, countdown and submission APIs are unchanged.
- Student and instructor menus: add account identity, destination icons, a clear active state, and Search / Settings tools. Move focus into the menu, keep keyboard navigation inside it, close on Escape and restore focus to the menu trigger. Hidden mobile navigation is not keyboard reachable. Existing administrator Settings is not duplicated.
- Semester directory: use a labeled native selector on phones instead of squeezing nine buttons into one row. All eight semesters and All semesters remain available; Add semester stays separate and selection preserves URL scope.
- Bundle workspace: wrap five sections into a readable three-column group on phones; maintain touch targets and prevent label overlap. Remove the unrelated content-type row from the mobile bundle header and reserve space below content for the fixed workspace dock.

## Evidence

Screenshots use synthetic browser fixtures, never production accounts or records. Full-page session screenshots show the fixed action bar at its viewport position; the page below remains scrollable. The bar is also checked through computed position and viewport intersection assertions.

The earlier broad verification missed the public-language contract and used a one-semester directory fixture. The new coverage exercises eight semesters and the original failing language test. Live OAuth, email delivery, payments and physical Safari browser chrome still require integration/device checks.

| Screen | Browser evidence |
| --- | --- |
| Student menu | [Mobile navigation](student-mobile-menu.png) |
| Instructor menu | [Mobile navigation](instructor-mobile-menu.png) |
| Eight semesters | [Narrow directory](eight-semesters-mobile.png) |
| Bundle sections | [Wrapped navigation](bundle-sections-mobile.png) |
| Tutor session | [Question-first view](tutor-mobile-question.png) · [Expanded overview](tutor-mobile-summary.png) |


### Follow-up validation

- Final production Turbopack build, TypeScript, lint/static-security and auth continuity checks passed. Lint retains ten pre-existing warnings and no errors.
- Broad four-spec run: 275 passed, one intentional desktop skip, four failures all caused by a duplicate administrator Settings link. That duplication was corrected without weakening its regression test.
- Final fresh-build focused rerun: **50 passed, zero failures** across desktop, 360px phone, 412px phone, 820px tablet and iPhone WebKit. This includes the original public-language regression, all administrator navigation failures, menu focus cycling/restoration, eight-semester selection, bundle section navigation and tutor/timed action visibility.
- Chromium and WebKit screenshots were visually inspected. Browser fixtures cover interactions; physical Safari browser chrome remains a device check.

Validation logs: [final browser run](../checks/mobile-final.log), [broad run and diagnosed failure](../checks/mobile-regression.log), [build](../checks/mobile-build.log), [static/security](../checks/mobile-lint-security.log), [auth continuity](../checks/mobile-auth.log).

[iPhone WebKit menu](iphone-instructor-mobile-menu.png) · [iPhone bundle sections](iphone-bundle-sections-mobile.png) · [iPhone practice session](iphone-tutor-mobile-question.png)

### Full-CI contract alignment

The first new CI run passed all Chromium shard-1 jobs, the previously failing desktop job, Security, Database Contract and the dedicated assessment/import/logout gates. Shard 2 exposed two additional legacy test assumptions: raw hit testing required the anchor itself rather than an unobstructed descendant, and timed-rounds expected the mobile overview to start expanded. The tests now retain link-ancestry/z-index/click validation and explicitly expand the summary before checking timed-mode messaging and saved-answer behavior. No assertions about timed mode, explanation secrecy, or navigation destinations were removed.

Both complete affected spec files passed in all five profiles: **25 passed, zero failures**. Together with the 50 fresh-build focused checks above, this adds 75 passing focused checks. [Flow contract log](../checks/mobile-flow-contracts.log).

### iPhone selector contrast follow-up

Visual review found WebKit painting the dark semester selector white beneath its light text. The selector now has an explicit appearance, matching color scheme and a directional arrow, while retaining native selection. The earlier iPhone semester screenshot predates this contrast correction. Fresh production-build checks passed in Chromium at 360px and iPhone WebKit: eight checks cover semester selection in dark/light themes, both mobile drawers and bundle sections. Another 24 focused checks passed before this final CSS adjustment. The production build and focused ESLint check passed; the first build emitted a Next.js security advisory, and its subsequent retry completed successfully. Dependency upgrades were not included in this UI correction.
