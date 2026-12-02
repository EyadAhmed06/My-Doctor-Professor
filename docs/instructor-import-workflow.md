# Instructor question import and navigation

The importer uses the existing MDP navy, teal and violet palette, with readable sans-serif type and three explicit stages.

- **Upload:** choose the course, exact destination topic and PDF/JSON/TXT source; confirm material permissions. Required fields use native validation. Inspection creates a draft only.
- **Review:** a compact source summary replaces the large statistics cards. Search, section and status filters lead to a focused question editor. Desktop queue entries include question text and status. Mobile mounts one full editor, even for large batches. Empty option explanations are collapsed; existing explanations remain visible. Automation and selection tools are disclosed on demand.
- **Publish:** show the actual destination, selected count and section breakdown before the final request. Failed publication preserves the draft for correction/retry. Single-question and lecture publication use the same confirmation stage and keep the remaining batch.

Changing source details does not discard review edits. Starting another import explicitly confirms discarding unpublished work. A successful new inspection resets old filters and focused selection.

The instructor header has five equally distributed primary destinations: Workspace, Curriculum, Teaching content, Assessments and Bundles. Teaching content groups MCQs & essays, Essay cases, Flashcards and Resources; links retain the current academic context. The menu supports outside-click and Escape dismissal and remains accessible through the mobile navigation. Settings remain in the profile menu.

## Preserved contracts

No backend or extraction/enrichment algorithm changes. Source answer authority, 4–5 choices, exactly one correct answer, explicit four-choice confirmation, material permissions, duplicate handling, explanation limits and incomplete-extraction gates remain enforced. AI failure, billing exhaustion and deferred work remain reported as failures/deferred work. The final publication stage cannot submit a blocked selection.

## Validation

Production build, TypeScript, changed-file ESLint and the browser security static audit. Browser coverage exercises import, scoped/bulk publication, negative validation, failed-publication retry, source draft retention, themes, control sizing, navigation and linked instructor workflows across the configured desktop, phone, tablet and WebKit projects. The accompanying screenshots use mocked test content, not production data.

## Desktop navigation

![Instructor navigation](previews/instructor-import/navigation-desktop.png)

## Import previews

### Upload · desktop · light

![Upload](previews/instructor-import/upload-desktop-light.png)

### Final publication check · desktop · dark

![Publication](previews/instructor-import/publish-desktop-dark.png)

Full review screenshots: [desktop dark](previews/instructor-import/review-desktop-dark.png) · [phone dark](previews/instructor-import/review-mobile-dark.png). [Phone upload in light mode](previews/instructor-import/upload-mobile-light.png).

Final validation: **90/90 importer browser cases passed** across Chromium desktop, small phone, phone, tablet and WebKit iPhone. The wider related run passed **134 cases**, with one mobile-only contract skipped on desktop. All identified importer layout/test issues were corrected and its full 90-case suite rerun successfully. Production build, TypeScript and browser security static audit passed. Changed-file ESLint: zero errors; one pre-existing ProductShell image warning.
