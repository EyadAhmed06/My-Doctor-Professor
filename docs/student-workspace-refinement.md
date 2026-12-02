# Student study workspace

The student workspace now starts with enrolled learning and the next useful action. It removes the statistics, gamification, and disconnected pages that obscured studying.

## What changed

| Area | New behaviour |
| --- | --- |
| Dashboard / Today | Continue an accessible bundle, see today's planned sessions, open practice or saved-question review, and browse actual enrolled bundles. Independent loading and failure states for learning and the daily plan. |
| Navigation | Today, My Learning, grouped Practice, Studio, Notebook, Study Plan. Practice contains Questions, Mock Exams, Flashcards, and Essay Cases. Settings remains in the profile menu. The redundant generic student breadcrumb row is removed. |
| Notifications | A compact bell popover with read acknowledgement, mark all read, deletion, and pagination. Opening an activity does not wait for its read acknowledgement. Old inbox links open the bell at the appropriate role's home. |
| Removed surfaces | No student Analytics page, standalone inbox, Study Guides destination, progress shield, Clinical Learner level, XP, achievements, milestones, dashboard mastery charts, or streak counters. Existing learning records are preserved. |
| Watermarks | The account identifier overlay and its styles are removed. |
| Study Plan | Three steps: choose days/time, set sessions within that budget, review before generating. The agenda opens real activities and supports Done, Undo, and Move. Completed and pinned sessions remain governed by the existing backend preservation rules. Saving preferences previews the plan; only explicit confirmation generates sessions. |
| Lecture files | Resources remain attached to bundle → course → week → lecture, with a return breadcrumb and protected previews/downloads. Old scoped guide links redirect to the corresponding lecture. The separate Study Guides page and lecture percentage controls are removed. |
| Typography and motion | Readable 16px body/form controls, 14px supporting text, larger headings, consistent spacing, light/dark surfaces, keyboard focus, and restrained transitions that respect reduced motion. New student actions include Arabic/RTL copy. |
| Bundle and practice flows | Course/week/lecture relationships, scope selection, locked content, quiz setup payloads, and saved-question review continue to work together. |

## Performance work and limits

The dashboard fetches enrolled bundles and today's calendar concurrently. It no longer fetches student analytics, readiness, achievement synchronization, or course-content trees to render the landing view. The command palette loads on demand. Student header links no longer eagerly prefetch every destination. Unread polling pauses in hidden tabs; retired page styles no longer load globally.

Browser assertions verify that removed analytics/gamification requests do not occur on dashboard entry. These checks use controlled data and do not establish a production latency improvement. Production speed should be measured after deployment.

The public Home page, anatomy, payment rules, quiz scoring/timers, and backend authorization are outside this change. Notifications and stored learning history are preserved. Backend APIs still enforce enrollments and access.

## Validation

The broad browser run passed **299 checks with one existing desktop-only skip**, across all five configurations, with retries disabled. After the final skip-link CSS patch, **90 focused student checks passed** across the same five configurations, with retries disabled. Collection verified **600 test/project combinations exactly once across ten CI jobs**.

Production build and TypeScript pass. The frontend security static audit and full lint pass (zero errors, ten existing warnings). Changed-file lint retains only the existing profile-image warning. Browser coverage includes setup/review/confirmation, budget validation, failed preview recovery, completion/rescheduling, grouped navigation, bell actions, retired routes, Arabic/RTL, both themes, button contrast, narrow-phone layout, locked bundles, quiz launch payloads, and authenticated resource previews. Existing tests for removed interfaces were rewritten around their replacement behaviour; entitlement and assessment assertions remain.

The build reports a pre-existing Next.js security advisory; the profile-image optimization warning also remains. GitHub CI results are separate from local validation.

## Review captures

### Dashboard — desktop, dark

![Student dashboard desktop](previews/student-dashboard-desktop.png)

### Dashboard — mobile, light

![Student dashboard mobile](previews/student-dashboard-mobile.png)

### Study Plan — desktop, dark

![Student plan desktop](previews/student-plan-desktop.png)

### Study Plan — mobile, dark

![Student plan mobile](previews/student-plan-mobile.png)

### Bundle curriculum — desktop, light

![Student bundle desktop](previews/student-bundle-desktop.png)

### Bundle curriculum — mobile, light

![Student bundle mobile](previews/student-bundle-mobile.png)
