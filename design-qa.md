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

All browser data is mocked. Live Google OAuth, email delivery, real device approval, payment and production API behavior are not simulated as completed integrations. Existing security/session/device checks remain in place. Safari/WebKit was not run locally.

## Checks

- Production Next.js webpack build: passed.
- Frontend static/security verification: passed, with existing lint warnings and no lint errors.
- Auth destination unit checks: passed (local return destinations, external URL rejection, role fallback, semester handoff including an encoded bundle destination).
- Browser suite: 107 passed, 1 intentional skip (the mobile-menu check on desktop), zero failures in the fresh run.
- Runtime console exceptions: reviewed in auth/recovery tests; none accepted. Expected mocked signed-out HTTP errors are not application exceptions.

Final result: passed

No actionable P0/P1/P2 findings remain. Follow-up: verify Safari/WebKit and live provider/email/device flows through their existing integration/deployment checks. See `docs/design/connected-journey/checks/browser.log`, `build.log` and `static.log` for the final run.
