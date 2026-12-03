# Staff teaching workspace

This change keeps MDP's navy, teal and violet identity while separating content navigation from account controls and separating management tasks from one another.

- Instructor navigation follows the student shell: one 80px desktop header with text links, a Teaching content dropdown, a compact search button and account controls. Workspace, Curriculum, Assessments and Bundles stay direct; MCQs/essays, essay cases, flashcards and resources are in the dropdown. Academic scope is retained. Phones use a 70px header with the logo, menu and account controls; the content group expands inline in the navigation drawer.
- Help and achievement controls, their drawers and the Help keyboard trigger are removed. Retired achievement events no longer read saved rewards, write rewards or display reward notifications. Existing authoring callers retain a harmless compatibility API; historical browser storage is not deleted.
- The question bank is a single-column list with one full question stem, normal checkboxes, essential search/course/type filters and a disclosure for other filters. Selected academic filters are exposed automatically. Editing is direct; tags, duplication, activation and deletion remain under More actions. Bulk scope and confirmations remain intact. Import is a header action rather than an overlapping floating button. Existing MCQ and essay editor fields and save contracts are retained.
- Assessments keep the assessment picker and authoring actions, with separate Questions, Publish checks and Attempts sections. The server still controls publishing, mutability, deletion and validation. Draft autosave and the non-submitting student preview remain intact.
- Essay cases show one selected week alongside a week list. Cases can be reordered, dragged onto another week or moved using the existing buttons. Create, edit, delete and import actions remain available.
- Bundle management uses Overview, Curriculum, Assessments, Students and Settings. The overview shows counts and at most four course shortcuts. Curriculum and assessments support Included/Available/All filters, search and 12-item pages. Students support name/email/forensic-code search and 15-item pages. Week plans expand one course at a time. Access, teaching team, publishing and deletion remain in Settings; permanent deletion is behind a Danger zone disclosure and the existing confirmation.
- Switching bundle sections retains unsaved access settings, and the section is reflected in `bundle_view` without discarding academic scope. The final teaching-library tiles fill their grid and retain their complete bottom borders and corners.

List pagination bounds the visible UI. The existing bundle management endpoint still returns its complete payload; this change does not claim lower server response times or smaller API payloads.

PR #47 has now been merged into the target branch. PR #48 incorporates that base and resolves the shared-shell conflict while preserving the importer redesign and the removal of staff Help and Achievements controls.

## Validation

Production build and TypeScript passed. Targeted ESLint has no errors (one existing profile-image warning). The combined importer, teaching workspace, MCQ editing and resource-upload suite passed 264 checks across desktop Chromium, 360px/412px phone Chromium, tablet Chromium and iPhone WebKit, with one existing desktop exclusion. After the final compact phone search-button adjustment, 19 focused navigation/layout checks passed across those same five configurations, with the same desktop exclusion.

Coverage includes atomic four/five-choice MCQ editing and activation, assessment validation and preview, resource upload/cancellation, staff reward removal, scope preservation, bounded bundle lists/search, retained unsaved pricing, essay ordering/movement, importer publication confirmation and error recovery, dropdown dismissal and single-row header geometry. Screenshots use mocked teaching records and test accounts.

The imported publication-preview test no longer tries to click a background toast while the native modal makes that background inert. Its publishing, error recovery, saved-edit and confirmation assertions remain unchanged.

## Previews

![Student-style instructor navigation](previews/staff-workspace/navigation-student-style.png)

![Bundle overview on desktop](previews/staff-workspace/bundle-desktop.png)
![Bundle overview on mobile](previews/staff-workspace/bundle-mobile.png)
![Question bank](previews/staff-workspace/question-bank.png)
![Essay workbench](previews/staff-workspace/essay-workbench.png)
![Assessment publish checks](previews/staff-workspace/assessment-checks.png)
