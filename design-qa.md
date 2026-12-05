# Connected journey — design and flow verification

Source visual truth: [approved direction](docs/design/connected-journey/approved-direction.png).
Full-view comparison: [source and implementation together](docs/design/connected-journey/comparison.webp).
Implementation overview: [browser-rendered routes](docs/design/connected-journey/implementation-overview.webp).

## Verification setup

The cloud preview returned “Site Unavailable” for both the app and a separate minimal HTTP page. The user explicitly authorized local Playwright browser verification as the alternative. Browser evidence below is local Chromium, not a claimed cloud-browser pass.

Desktop CSS viewport: 1440 × 1024, device scale factor 1. Mobile CSS viewport: 360 × 740, device scale factor 1. The approved image is a 1402 × 1122 concept board containing four independent route previews, not one page to reproduce as a four-panel production layout. Comparison preserves image proportions and fits the top 1024 CSS pixels of each implemented route into the matching board quadrant. Full-resolution screenshots are retained for reading inputs and navigation; the overview alone is not the basis of the review.

States inspected: Home with selected year/semester; account setup step two with a selected semester and preserved phone; login with both inputs and rejected-login feedback; recovery in dark/light themes; instructor curriculum directory and question-bank context. The sample question, selection controls, form steps, back navigation and context links are functional.

## Findings and corrections

- P1, Home primary action: a legacy floating appearance toolbar covered Create account on desktop. Removed the duplicate layout-level toolbar; Home already owns the theme/language controls. The browser now clicks the primary action and reaches registration.
- P2, auth artwork: the old raster heart had a visible rectangular backdrop. Replaced the dark artwork with a compressed transparent contour heart. The rendered registration/login backgrounds are continuous.
- P2, light-theme actions: legacy global link styling recolored primary actions. Scoped the new action/link colors so the teal button foreground remains readable in both themes.
- P2, teaching directory resilience: a malformed/unavailable semester response could crash the newly persistent context controls. Course/semester requests settle independently; course retrieval remains usable without semester metadata.
- Test maintenance: an older assertion required a zero-pixel gap below the six shortcuts. Replaced it with the approved 23–40 CSS-pixel clearance requirement. Mobile navigation tests close the drawer using its Close menu control before interacting with context tabs.

Post-fix evidence: `home-desktop.png`, `register-desktop.png`, `login-desktop.png`, `instructor-desktop.png` and the corresponding mobile screenshots in `docs/design/connected-journey/`.

## Required fidelity surfaces

- Typography: Georgia display headings on Home/auth, readable system sans UI text, visible field labels, and no placeholders carrying the only password instructions. Instructor tools retain their existing reading typography. Focused input/semester/navigation text was reviewed at full screenshot resolution.
- Spacing/layout: open page surfaces replace giant auth containers; forms keep the primary action together with their fields. Semester choices group by year. Mobile fields fit the available width and do not depend on hovering. Instructor shortcut borders are complete and retain bottom clearance; the row wraps to three columns on mobile.
- Colors/tokens: navy/teal identity retained, violet restrained, and light-mode foregrounds explicitly scoped. Selection is conveyed with text/checks as well as color.
- Image fidelity: existing Doctor/Professor brand imagery and emblem reused. The transparent contour heart is a raster asset, not code-drawn artwork. Standard UI icons use the existing icon library.
- Copy/content: removed duplicated Home feature inventories, retired milestone promotion, fake generic trust statements and implementation jargon. Required phone entry is explicit. Activity/status labels retain the real domain meanings; question availability is not relabeled as publication.

## Intentional adaptations and limits

The production routes are full desktop/mobile pages rather than the small panels of the concept board. Password requirements appear in the Account step rather than being repeated beside the completed profile. The semester dropdown illustration becomes directly selectable grouped radio choices. Google controls render only when the existing backend provider configuration enables them; no dead provider button is added. Instructor retrieval uses existing category-specific queries and CRUD; it does not claim a new backend-wide search index.

All browser data is mocked. Live Google OAuth, email delivery, real device approval, payment and production API behavior are not simulated as completed integrations. Existing security/session/device checks remain in place. The original verification did not run Safari/WebKit locally. The mobile follow-up below adds iPhone WebKit coverage.

## Checks

- Production Next.js webpack build: passed.
- Frontend static/security verification: passed, with existing lint warnings and no lint errors.
- Auth destination unit checks: passed (local return destinations, external URL rejection, role fallback, semester handoff including an encoded bundle destination).
- Browser suite: 107 passed, 1 intentional skip (the mobile-menu check on desktop), zero failures in the fresh run.
- Runtime console exceptions: reviewed in auth/recovery tests; none accepted. Expected mocked signed-out HTTP errors are not application exceptions.

Final result: passed

No actionable P0/P1/P2 findings remain. Follow-up: verify Safari/WebKit and live provider/email/device flows through their existing integration/deployment checks. See `docs/design/connected-journey/checks/browser.log`, `build.log` and `static.log` for the final run.

## Mobile follow-up — 5 December 2026

The user supplied four mobile screens and a practice overview screenshot after reporting seven failed jobs. Job logs showed one public-language-switching failure repeated in six jobs plus the aggregate workflow. Both explicit language options are restored with accessible labels and selection states; the original RTL/LTR regression remains intact.

The mobile assessment now prioritizes the question, bounds the navigator, collapses secondary statistics, removes the repeated status legend, and reserves a fixed safe-area-aware action bar. Shared menus show identity, icons and current location, with keyboard focus containment and restoration. Eight semesters use a native labeled selector on phones. Bundle tabs wrap without label collision, unrelated content links leave its mobile header, and bottom content has dock clearance.

[Screen-by-screen evidence and behavior notes](docs/design/connected-journey/mobile-checks/README.md). All screenshots are actual browser renders with synthetic data. Physical Safari browser chrome and live integrations remain separate checks.

Final follow-up verification: production build, TypeScript, lint/static-security and auth continuity passed; 50 fresh-build focused browser checks passed across all five profiles, including iPhone WebKit. The broad run passed 275 checks and skipped one desktop-only mobile-menu case; its four duplicate-admin-Settings failures were corrected and passed in the final rerun. See the linked mobile report and logs for exact scope.

Full-CI follow-up: resource-upload hit testing now accepts a descendant inside the correct link while retaining z-index and destination checks. Timed-rounds explicitly opens the collapsed mobile summary before asserting its message. Both complete specs passed across five profiles: 25 additional passing checks.
