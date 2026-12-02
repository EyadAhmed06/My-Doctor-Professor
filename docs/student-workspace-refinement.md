# Connected student workspace

This revision makes the student journey start with a useful next action and keeps bundle, course, week, and lecture relationships visible.

## Surfaces

- Dashboard: curriculum entry, question practice, and due flashcards precede the statistics. Course rows show real lecture completion. Recent-work continuity stays available; milestones remain accessible through a disclosure and the header progress controls. Empty weekly activity is explained instead of drawing an empty chart. Failed dashboard requests do not show invented zero progress totals.
- My Bundles: a subject identity, visible access state, five learning destinations, and a course → week → lecture overview. Each course preview opens its full filtered curriculum. The overview previews at most two weeks and two lectures per week; all accessible content remains in the curriculum view.
- Study Guides: lecture links carry the source bundle. A scoped guide loads only that accessible enrolled bundle, preserves it during lecture/resource navigation, and offers a breadcrumb back to its curriculum. Unscoped Study Guides retains the combined accessible curriculum. Server authorization stays authoritative.
- Questions: scope selection and practice setup have distinct headings, a visible course identity, and clearer nested topic selection. Quiz generation payloads, timers, scoring, eligibility rules, and session behaviour remain unchanged.
- Studio: readable review rows, clear filter state, and expandable answers. Existing closed-attempt and entitlement rules remain in place.
- Navigation and responsive layout: consistent icons, visible keyboard focus, reduced-motion support, light/dark themes, mobile layouts, and Arabic copy for the new student interactions.

The public Home page, anatomy assets, backend, payment rules, and production deployment are outside this change.

## Validation

Local checks cover the new student flows and existing bundle entitlements, quiz availability, progress controls, assessment launch, language switching, session themes, and protected resource access across all five Playwright configurations, with retries disabled. TypeScript, production build, browser collection/shard coverage, and changed-file ESLint are also checked. The existing responsive language-switch test now targets the visible control, because the page contains two responsive copies; its language and direction assertions are retained.

The build continues to report a pre-existing Next.js security advisory. Changed-file lint retains the existing profile-image optimization warning in ProductShell. Browser checks and captures use controlled data; they do not measure learning outcomes or production latency.

## Review captures

### Dashboard — desktop, dark

![Student dashboard desktop](previews/student-dashboard-desktop.png)

### Dashboard — mobile, light

![Student dashboard mobile](previews/student-dashboard-mobile.png)

### Bundle curriculum — desktop, light

![Student bundle desktop](previews/student-bundle-desktop.png)

### Bundle curriculum — mobile, light

![Student bundle mobile](previews/student-bundle-mobile.png)
