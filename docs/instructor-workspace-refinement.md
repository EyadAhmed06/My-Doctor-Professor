# Instructor workspace refinement

This revision makes the teaching hierarchy visible and keeps creation actions attached to the teaching object they affect.

| Area | Result |
| --- | --- |
| Navigation | Eight equal-width instructor destinations use the available desktop space, with readable labels and the existing compact menu below the desktop breakpoint. |
| Course identities | Stable subject symbols, restrained subject colours, clearer names and semester/code metadata. The same subject symbol follows the course into its outline. These are category symbols, not invented course logos. |
| Page ending | The six teaching-library links are the directory's final content. Extra main/footer padding is removed, including the tablet bottom reservation; redundant fixed instructor dock links are hidden on this directory. |
| Curriculum | A nested week → lecture outline stays beside the active lecture on desktop. On smaller screens the outline becomes a horizontally scrollable strip above the content. Course and week overview states explain the next action. |
| Topics | Compact numbered topic rows distinguish names, descriptions, question access, lock status and editing actions. Stored topic names are unchanged. |
| Bundle creation | A focused identity/access form replaces the all-in-one management page. It generates a customisable link, previews student-facing details, supports free/paid access and expiry, preserves failed submissions and opens the saved draft's setup. Curriculum composition leads setup; deletion is last. |
| Resources | Lecture resources open in place, with the destination bound to that lecture. Closing/reopening the panel retains the selected file. Standalone upload offers course/week/lecture selection, file preview, explicit draft status, cancellable transfer, retained fields on cancellation, and the existing managed-file list/edit/delete operations. |

## Behaviour retained

- Existing APIs and server validation remain authoritative, including the 50 MB size/type checks and the draft-before-upload sequence.
- Curriculum CRUD, bundle access/composition/payment controls, context-aware navigation and browser back remain available.
- Cancellation stops the client transfer and preserves the file/metadata for retry. If the preparatory publication change already completed, the lecture remains a draft.
- The public home and student navigation are outside this change. Browser regression continues to collect the complete suite into ten shards.

## Validation

- Production frontend build and TypeScript check passed. The build reports a pre-existing Next.js security-upgrade advisory; dependency upgrades are outside this revision.
- Changed frontend files and browser tests pass ESLint with zero warnings.
- Resource upload, theme/layout and bundle-entitlement suites across all five projects: **124 passed, one existing desktop-only mobile-navigation skip**, retries disabled.
- New contracts cover equal desktop navigation widths, the directory ending at its library, inline resource scope and file preservation, paid bundle preview/create/error recovery, and cancellation/retry state.
- Full collection: **505 test/project combinations, exactly once across ten jobs**.
- Desktop captures were inspected for directory, lecture, bundle-builder and resource states. Automated checks cover desktop, 360px/412px mobile, tablet and iPhone WebKit. The cloud preview returned an unavailable routing page, so cloud-browser interaction verification is blocked; the local browser suites and their renders were used for verification.
- These are controlled-data checks, not evidence of measured task-completion speed or usability gains with real instructors.

## Captures

### Course directory
![Course directory](previews/instructor-course-directory.png)

### Lecture workspace
![Lecture workspace](previews/instructor-lecture-workspace.png)

### Bundle builder
![Bundle builder](previews/instructor-bundle-builder.png)

### In-place resource upload
![Lecture resources](previews/instructor-lecture-resources.png)
