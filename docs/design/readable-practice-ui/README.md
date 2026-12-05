# Readable practice workspaces

## Behavior

- Course identities use specific subject rules before broad medical words. Anatomy, orthopedics, surgery, pharmacology, microbiology, histology/pathology, cardiology, neurology, psychiatry, respiratory, renal, digestive, liver, genetics, immunology, eye/ENT, dental, pediatrics and women's health use the shared identity component. Unknown names retain a neutral curriculum symbol; no subject is invented for an ambiguous title. The same identities appear in learning, instructor curriculum, MCQ, essay and flashcard course surfaces.
- Personal practices can be named at all three MCQ creation entry points. Empty input uses a readable content-based suggestion. New generated descriptions retain course, weeks, lecture count and MCQ count. The practice library separates personal practice from instructor exams, provides search and uses mode-specific icons, durations and creation timestamps. Existing personal practices can be renamed through `PUT /tests/practice/:testId/name`; the service restricts the lookup to CUSTOM tests created by the current student. No schema migration is required.
- Bundle MCQ selection is organized into searchable, expandable weeks, with lecture selection and individual topics on demand. Locked topics are excluded from whole-week/lecture selection. A lecture without topic records can be selected as a whole. Finals still require five courses and at least 40 selected eligible questions per course; the server remains authoritative.
- Start cards place labels above their values instead of overlapping them. Launch metrics wrap, mobile actions have room, and practice is labeled as practice rather than an instructor exam.
- The bell displays full wrapping messages, purpose icons, destination actions, unread/all filters and real timestamps. Repeated study-plan reminders with the same destination/title group into the latest message. Group actions apply to the loaded members; pagination still retrieves older updates. Opening a destination does not wait for a read acknowledgement. Updates without a destination remain available for reading in the bell.
- Typography now uses a 16px reading/control baseline and an explicit 14px minimum for secondary copy. Small literals and shorthand fonts were raised across existing route styles, including responsive overrides. `npm run audit:typography` also runs in prebuild and rejects future CSS font sizes below the secondary-text minimum. Zero-size hiding is excluded. Browser user zoom remains enabled.

## Validation

- Production frontend build: passed (`next build --webpack`).
- Backend application build and application TypeScript configuration: passed.
- Frontend TypeScript, lint, browser static-security audit and typography floor: passed. Lint retains existing warnings, with no errors.
- Backend naming, DTO and idempotency suites: 15 tests passed. These cover ownership-scoped rename, invalid/trimmed/multilingual names and name-sensitive retry fingerprints without changing legacy unnamed retries.
- Broad browser run: 161 passed, one intentional desktop mobile-menu skip, three iPhone public-page fixture failures. The latter depended on a missing local API and reported a CORS page error; public signed-out refresh is now explicitly modeled as a credentialed 401 without removing runtime-error or overflow assertions. The three corrected iPhone public cases passed.
- Completion run: 36 passed, including the additional duration-label geometry checks on all three profiles. Its three public iPhone fixture failures were resolved in the subsequent three-case rerun above. Across the final distinct cases, 167 browser checks passed and one was intentionally skipped.
- Profiles: desktop Chromium, 360px Chromium phone, and iPhone WebKit. Both themes, practice generation payloads, rename persistence, notification grouping/navigation/dismissal, safe content selection, public overflow, and existing student/instructor/admin flows were covered.
- Browser screenshots were inspected for builder, library, notification inbox, and phone layouts. API responses in these browser checks are mocked. Live production data, physical Safari chrome and deployment are separate checks.

The standalone backend TypeScript command that includes operational scripts still reports unrelated pre-existing PDF-audit Promise/type errors; the application's configured build passes. Next.js also emits the previously reported dependency security advisory on an initial build; the subsequent build succeeded. This UI change does not perform dependency upgrades.
