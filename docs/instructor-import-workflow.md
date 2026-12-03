# Instructor question import: review workbench

The importer uses MDP's existing theme colors, with a reading-first workspace instead of three large stage cards and a long form.

## Work flow

1. **Bring in the source.** On desktop the file area sits beside course/topic selection; the phone uses one column. PDF/JSON/TXT limits and material permission checks are retained. Inspection creates an unpublished draft.
2. **Work through the queue.** Desktop has a searchable, section/status-filtered question queue beside one editor. Phone users can open **Find a question** while keeping the current editor in view. The filename and destination remain available; detailed extraction information is accessible through Source details. Incomplete extraction keeps its metrics and diagnostics visible.
3. **Read, edit, approve.** The question and answer choices read as a document with inline editing. Metadata follows the answers. **Approve & next** approves only a publishable question and opens the next unapproved question, returning focus to the editor. Alt+Enter is available inside the editor; reduced-motion preferences are respected. Removal from the draft offers **Undo removal**, retaining the question's original position and edits.
4. **Explain when needed.** **Question & answers** is the default view. **Explanations** reveals the per-option rationales and question takeaway. Editing generated source invalidates approval and exposes **Review explanations**, with generation still optional under the existing validation rules. Batch generation and approval stay visible; less common selection/manual-add actions share a secondary disclosure. Mobile uses shorter visual action labels with full accessible names.
5. **Publish deliberately.** The existing publication request runs only after a compact native dialog displays the selected course/topic, section counts, scope and excluded count. The dialog traps keyboard focus, supports Escape/Back, restores focus on cancellation and shows failures inside the dialog. Escape cannot dismiss a request already publishing. Scoped publication retains unselected candidates; created/reused/skipped results remain truthful.

Moving between source details, editor views and publication preserves in-page edits. Starting a new import confirms discarding unpublished work. This revision does not introduce durable draft storage: refreshing or leaving the page can still lose the local draft.

## Preserved contracts

No backend extraction/enrichment/publication algorithms or workflow gates were relaxed. Source answer authority, 4–5 choices, exactly one correct answer, explicit four-choice confirmation, permissions, duplicate handling, explanation limits and incomplete-extraction gates remain enforced. AI failures, billing exhaustion and deferred work remain distinguished.

The existing five-entry instructor navigation is retained: Workspace, Curriculum, Teaching content, Assessments and Bundles. Academic context, grouped content destinations, responsive access, outside-click/Escape dismissal and profile settings remain intact.

## Shared CI repair

Both PRs include the same small repair for the missing saved-Pearl dashboard feature: a compact, independently loaded latest-Pearl preview with notebook navigation and recovery after a fetch failure. The browser fixture now supplies the redesigned dashboard's bundles endpoint. The edit → PEARL type → saved content on the dashboard assertion remains; it is not skipped or weakened. PR #47 therefore does not depend on merging PR #46 to clear this regression.

## Design rationale

The changes apply visibility of status, recognizable controls, error prevention/recovery, user control and efficient repeated work from [Nielsen's usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/). These principles guide the design; automated checks do not substitute for instructor usability testing.

## Previews

Screenshots use mocked test content, not production data.

- [Desktop question review · dark](previews/instructor-import/review-desktop-dark.png)
- [Phone question review · dark](previews/instructor-import/review-mobile-dark.png)
- [Desktop upload · light](previews/instructor-import/upload-desktop-light.png)
- [Phone upload · light](previews/instructor-import/upload-mobile-light.png)
- [Publication confirmation · dark](previews/instructor-import/publish-desktop-dark.png)
- [Instructor navigation](previews/instructor-import/navigation-desktop.png)

## Validation

Production build, TypeScript, changed-file ESLint and browser security static audit. Browser contracts cover source formats, focused/bulk publication, structural/choice/explanation limits, AI failure/deferred billing, modal focus/cancellation, publication retry, source draft retention, both themes, responsive navigation, approval/advance, undo and stale-explanation recovery. See the PR description for final passing counts.
