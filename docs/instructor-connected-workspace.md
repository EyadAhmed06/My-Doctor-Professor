# Connected instructor workspace

The instructor works in one teaching context across curriculum, questions, essay cases, decks, uploads, assessments, and bundle distribution. The public home and student navigation are unchanged.

## Relationships

- Semester → course → week → lecture → topic.
- Questions belong to topics; lecture resources belong to lectures.
- Essay cases belong to weeks. Opening cases from a lecture returns to that week, rather than inventing a lecture relationship.
- Decks and assessments can apply at course, week, or lecture scope. Their existing editors and publication rules remain authoritative.
- Bundles distribute existing courses, selected weeks, and assessments; they do not own the semester hierarchy.

## Interaction decisions

| Goal | Implementation | Evaluation |
| --- | --- | --- |
| Effectiveness and utility | Contextual destinations open real tools with the current scope | Browser journey from bundle through curriculum to question bank and upload |
| Efficiency | Explore for navigation; Index for scanning lecture content | Same context survives view changes and return navigation |
| Learnability and memorability | Stable icons paired with visible labels, breadcrumbs, and explicit scope | Instructor study still needed for recognition and first-use success |
| Safety | Ancestor changes clear child selections; publication errors stay visible; existing deletion controls remain | Browser back and failed deletion checks; backend week-filter test |
| Accessibility and ergonomics | Keyboard focus indicators, trapped dialog focus, 44px controls, responsive layouts, reduced motion | Browser tests at desktop and 360px; keyboard dialog checks |
| Aesthetics and minimalism | Open identities instead of nested panels, restrained navy/teal, compact selected-lecture view | Visual inspection in both themes; satisfaction requires instructor feedback |
| Flexibility and control | Direct links, global tools, context clearing, two display modes | Scoped URLs and session state |

## State and data

`InstructorTeachingProvider` stores scope per authenticated instructor, reads explicit URL context, and handles browser back. Directory and course-detail state are tagged with their owner. Scope stores IDs, not unsaved editor data. Existing assessment autosave and import review persistence remain in their own editors.

`teaching_context=1` distinguishes explicitly cleared context from a direct entry that should restore the last session. URL scope is navigation state, never authorization. Backend role and access rules remain authoritative.

The question endpoint now accepts a validated `week_id` and applies it using the existing week join, including the instructor listing service.

## Evaluation limits

Automated checks establish navigation, filtering, mutation requests, and layout behavior. They do not prove that this design is easier or more satisfying for instructors. Compare the current and proposed interface on: create a lecture and question, find a resource, reuse teaching content in a bundle, and correct an incorrect parent selection. Record completion, time, wrong turns, recovery, and perceived effort before claiming measured UX improvement.
