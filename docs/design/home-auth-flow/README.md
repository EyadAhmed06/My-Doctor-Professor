# Home, auth and route transitions

Home now groups academic year, semester and season into a labeled starting-point selector. The hero uses a stronger sans-serif hierarchy, shorter vertical gaps and the existing medical artwork. Sample practice has a contained question surface; the learning steps have clearer visual grouping. The selected semester survives a visit to authentication and a return to Home within the browser tab.

Login, registration and recovery share the same reading hierarchy, panel treatment and colors. Login/signup have accessible appearance controls and show the validated destination being retained through authentication. The existing phone requirement, semester radio choices, Google onboarding, password behavior, safe redirect checks and two-step signup remain functional. The destination note is distinct from the profile's editable semester.

Navigation feedback begins immediately and ends when pathname/query arrival commits. A ten-second safety fallback handles canceled or stalled navigation without blocking the page. Same-page anchors no longer start route loading. Public entry motion is brief, respects reduced motion and does not use blocking intro screens.

## Validation

- 22 focused browser checks passed across desktop Chromium and a 360px Chromium phone viewport. These cover returning-session restoration, selected-semester handoff, credentials/phone/semester persistence and signup focus, Google onboarding structure, rejected-login recovery, dark/light appearance, reduced motion, overflow and hash-link navigation.
- Two additional delayed-route checks passed: the loading bar stays active beyond the previous 320ms timer while a route is held, and clears after arrival.
- Screenshots of Home, login, signup profile and recovery were inspected. A cramped mobile semester label was corrected before the final run.
- Frontend TypeScript, scoped lint, typography audit and static-security audit passed.
- Browser API/provider responses are mocked. Physical Safari chrome, live Google OAuth, email delivery and production deployment are not claimed as verified by these checks.

No dependency upgrades, backend changes or database migration are included. The previously reported Next.js build advisory remains a separate dependency issue.
