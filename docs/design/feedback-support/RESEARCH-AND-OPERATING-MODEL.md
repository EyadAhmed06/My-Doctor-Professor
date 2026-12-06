# Private feedback and operational support for MDP

Research and implementation decision record — 6 December 2026.

## The product decision

MDP needs two private conversations with different purposes. **Feedback & ideas** discovers improvements: usability, design, accessibility, content corrections, performance, features and technical changes. **Help & support** restores a student's ability to use the service: payment without access, pending devices, failed recovery, sign-in, unavailable resources and other problems. A blocked student must not wait in a feature backlog or need a functioning login to report a broken login.

Students should describe their goal and the obstacle. They should never need to diagnose a backend fault or propose a refactor. Staff translate the evidence into implementation work.

| Student situation | Entry and information | Team action and evidence of success |
| --- | --- | --- |
| Paid but course locked | Support → payment/access; course and optional transaction reference | Verify payment and entitlement against authoritative records, restore legitimate access, ask student to retry |
| Device request pending | Support → devices; optional device request reference | Check existing device policy and request ownership; explain the decision without bypassing verification |
| Recovery or sign-in fails | Public support from login/recovery; description and optional screenshot | Investigate delivery/authentication failures; use verified recovery procedures, not a claimed email alone |
| Resource unavailable | Support → course/resource; related page and actual obstacle | Check permissions, publishing and storage; confirm student can open it |
| Question/content wrong | Feedback → content issue | Verify the source and correction; explain outcome to reporter |
| UI confusing / feature idea | Feedback → improvement/idea; what student was trying to do | Review the underlying need, test alternatives, explain prioritization |

## What the research supports

### Reduce effort and ask at an appropriate moment

Nielsen Norman Group recommends brief feedback requests, flexible formats, access on demand, and asking after a meaningful task instead of interrupting it. It also recommends regular thematic analysis and warns that passive feedback cannot replace broader user research [1].

**MDP application:** keep support reachable from account navigation and public authentication pages; use short descriptions and optional evidence; do not show feedback popups during timed questions, payments or account recovery. The new form reveals diagnostic details progressively. A future optional prompt belongs after a completed study session, with an easy dismissal and a frequency cap. No reward for positive feedback is introduced.

### Avoid leading questions and false precision

Pew Research Center explains how wording, response options, order and question format influence answers [2].

**MDP application:** use neutral prompts about the goal, what happened and what was expected. Include an “other” route. Categories help route a case, but their counts are prompted, self-selected observations—not a representative survey of all students. Never interpret “50 reports” as “50% of students.” A popular requested solution is evidence of a need, not proof that the proposed implementation is best. Investigate quiet users and dropouts through usability sessions and behavioral evidence as well.

### Trust depends on more than the final fix

Tax, Brown and Chandrashekaran's complaint-handling research distinguishes evaluations of outcomes, procedures and interpersonal treatment, relating complaint-handling satisfaction to trust and commitment [3]. The study concerns service customers; transferring it to MDP is a design inference, not a measured effect in this student population.

**MDP application:** acknowledge the concrete obstacle, explain the next action, assign an accountable staff member and report a truthful outcome. Do not promise a response deadline without staffing to meet it. “Resolved” means staff believe a fix is ready; “Yes, everything works” records student confirmation. A student can reopen the case. Treat criticism respectfully; submission does not affect grades, course access or account privileges.

### Accessibility makes reports actionable

W3C's forms guidance emphasizes clear feedback, actionable errors, programmatic associations and accessible success notifications [4].

**MDP application:** labeled controls, keyboard-operable choices, visible focus, status text rather than color alone, native validation, preserved form values after failure, announced errors and success, and a focused heading when entering the composer. New styles keep explicit text sizes at least 14px, body/form text at 16px and controls approximately 44px or larger. Responsive layouts switch between list and conversation on small screens. This is an implementation baseline, not a claim of full WCAG conformance.

### Security is part of psychological safety

OWASP recommends layered upload defenses: restricted types, signature validation, safe filenames, limits, private storage and authorization [5]. Its recovery guidance calls for avoiding account enumeration and protecting recovery tokens and account changes [6].

**MDP application:** owner/admin checks cover tickets, replies and every attachment read. Uploads reuse server-side signature/type checks and random storage keys; supported types are PNG/JPEG/WebP/PDF/MP4/WebM. Signed-in limits are five files of 10 MB each; public intake uses two of 3 MB. No HTML/SVG/executables. Intake/replies have rate limits. Public contact details are explicitly unverified and never auto-linked to an account. Support does not grant entitlements, approve devices or reset passwords. Malware scanning and global storage quotas remain follow-up work; signature checks do not prove a file is harmless.

### Measure the whole outcome

GOV.UK distinguishes satisfaction with the digital transaction from satisfaction at the end of the whole service, and recommends learning from people who drop out [7].

**MDP application:** successfully sending a ticket is not successful support. Track whether learning/access actually resumed, including reopens and student confirmation. Compare support themes with failed-payment/access/authentication events before prioritizing product changes.

## Implemented in this change

- `/feedback`: private student requests, screenshots/files, editable details and replies, search/status filters, chronological conversation, read tracking, close/reopen/delete and in-app notifications. Background and manual conversation refreshes preserve an unsent reply and selected attachments.
- `/support`: a separate operational path with issue topic, impact and optional reference. Signed-in students use their private account inbox.
- Public support: intake and tracking work without login. The browser generates a 256-bit random tracking secret. The database keeps only its SHA-256 hash with a 90-day expiry. The secret travels in `X-Support-Key`, not in URLs. The tracking code stays in memory and is never saved in browser storage. Copy it before leaving and paste it to reopen the case after a reload or on another device. Anyone holding it can read/reply to that one case, so it must stay private. Losing it means the visitor cannot recover the private conversation through a claimed email.
- `/admin/feedback`: separate support and feedback queues, blocked support surfaced first, ownership, replies and statuses. Support cannot be placed in “Planned.”
- A student can confirm a resolution or report that help is still needed. Confirmation is stored separately from a staff resolution.
- Feedback attachments are authenticated-encrypted with AES-256-GCM before disk storage. A domain-separated key is derived with HKDF from the existing email-outbox encryption master key; keep that configured key stable and back it up with the application configuration. Academic resource storage remains unchanged. Attachments remain private; deletion queues durable physical-file cleanup, including cascades from account deletion. Updates use optimistic versions; retried submissions/replies use scoped idempotency IDs.
- Arabic labels and RTL-aware layouts accompany the existing English experience. Browser/screen diagnostics are optional. Draft text is kept only in the current signed-in browser session, scoped to account and channel; attachments must be selected again after reloading.

**Delivery boundary:** authenticated replies/status changes generate existing in-app notifications. Signed-out reporters must revisit their saved tracking conversation and refresh it. No email/SMS delivery, 24/7 response guarantee, automated repair, cross-student public board or voting is claimed.

## Staff workflow

1. Read new blocked support first; take ownership. Check for widespread incidents while preserving each private conversation.
2. Reply with what was understood and the next concrete action. Ask only for missing information. Never request a password, OTP, reset code, full card number or CVV.
3. For payment/access, verify provider/order records and actual bundle entitlement. A screenshot is supporting evidence, not payment authority. For devices, inspect the real pending request and current device policy. For recovery, follow verified account procedures.
4. Use “Waiting for you” only when a specific answer is needed. A student reply returns that case to review. Use “In progress” for work underway, not as a promise of timing.
5. Explain the outcome before resolving. Ask the student to retry. Reopen when the problem persists; do not create a second ticket merely to improve closure statistics.
6. Review improvement themes weekly. Convert a theme into a clear problem statement, evidence, affected workflow and acceptance criteria. Link internal engineering work only after removing personal details and attachments.
7. Follow up on planned ideas when there is an actual decision or shipped change. Do not use constant reminder notifications to compensate for an unattended queue.

Suggested reply: “I understand that you paid for [course] and it remains locked. I’m checking the transaction and access records. If the reference above is incomplete, please send the transaction reference only. Please leave out card details and verification codes.” Adapt this to the actual facts; do not send a template that claims an action has occurred when it has not.

## Measurement and iteration plan (follow-up, not an existing dashboard)

| Metric | Definition and useful interpretation |
| --- | --- |
| First human reply | Creation → first non-deleted admin COMMENT. Automated receipt and assignment do not count. Report median and p90 by topic/impact. |
| Resolution time | Creation → staff resolution event; report waiting-for-student time separately and include unresolved-case age. |
| Confirmed resolution | Student-confirmed closures / staff-resolved cases, with a stated observation window and the unconfirmed count. |
| Reopen rate | Resolved/closed cases later reopened / eligible resolved cases. Investigate repeated failure rather than blaming reporters. |
| Operational demand | Unique affected accounts per failing workflow per active users or transactions. Keep signed-out unverified reporters separate. |
| Form effort | Start → successful submission and abandonment by stage, device and locale. Do not send description text or screenshots to analytics. |
| Product learning | Repeated themes investigated, decisions made, changes released and whether the original task improved. Ticket volume alone is not success. |

First collect a baseline, then set realistic service targets. Avoid a single score combining access emergencies with optional feature ideas. Pair counts with observation: a brief task-based usability session may explain a problem that hundreds of categorical reports cannot. Preserve the distinction between the student's words, staff interpretation and verified technical evidence.

Recommended next increments: privacy-reviewed aggregate metrics, incident grouping that cannot expose another student's details, opt-in verified email updates, malware scanning, per-account/global storage quotas, and an explicit retention schedule for closed cases and attachments. Set retention with the site's actual legal/privacy requirements; token expiry alone does not delete the case. Consider AI only for redacted categorization and draft summaries reviewed by staff; never for automatic entitlement or identity decisions.

## Sources and limits

[1] Anna Kaley, Nielsen Norman Group (2023), [User-Feedback Requests: 5 Guidelines](https://www.nngroup.com/articles/user-feedback/).

[2] Pew Research Center, [Writing Survey Questions](https://www.pewresearch.org/writing-survey-questions/).

[3] Stephen S. Tax, Stephen W. Brown, Murali Chandrashekaran (1998), *Customer Evaluations of Service Complaint Experiences: Implications for Relationship Marketing*, Journal of Marketing 62(2), 60–76, [DOI:10.1177/002224299806200205](https://doi.org/10.1177/002224299806200205). Primary publisher abstract consulted; no causal effect size or MDP-specific outcome is asserted.

[4] W3C WAI, [Forms Tutorial: User Notification](https://www.w3.org/WAI/tutorials/forms/notifications/).

[5] OWASP, [File Upload Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html).

[6] OWASP, [Forgot Password Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html).

[7] GOV.UK Service Manual, [Measuring user satisfaction](https://www.gov.uk/service-manual/measuring-success/measuring-user-satisfaction).

These sources support design principles, not a guarantee of a particular response rate or trust increase. The implementation choices and staff procedures above are tailored proposals for MDP. Validate them with real students and operational evidence after release.
