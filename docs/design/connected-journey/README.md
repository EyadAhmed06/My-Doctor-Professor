# Connected public and teaching journey

The approved direction connects semester discovery, account setup, sign-in and instructor teaching context. The image board is a design reference; its four panels are separate routes in the implementation.

## Implemented behavior

- Home brings year/semester discovery into the hero, retains Doctor/Professor identity and offers an interactive sample question. Repeated feature inventories and retired milestone promotion are removed.
- Registration has two steps. Name, email, password and confirmation stay in memory when going back. Password requirements update as the user types. Phone and semester are mandatory in email and Google onboarding. Semester choices are grouped by year and update an initials/name/profile preview.
- Login keeps both fields available, supports show/hide password, preserves entries after errors and gives feedback during real requests. Existing session/device authorization remains enforced.
- Local return destinations survive login, Google onboarding, email verification and password recovery; external destinations and auth-route redirect loops are rejected. Defaults respect student/instructor/admin roles.
- Recovery, verification and reset retain the OTP/API behavior in a compact layout. No Home/auth splash introduces a minimum waiting time or body scroll lock. Motion respects reduced-motion preferences.
- Instructor navigation has one Teaching content entry and visible content-type links. Searchable course selection, week, lecture and topic controls retain context across tools. Courses remain available if semester discovery is unavailable. Question searching reuses the course directory rather than requesting it for every query.
- Six workspace shortcuts have a complete border, responsive wrapping and bottom clearance. Short pages use the available height instead of cutting off the last row.

## Evidence and limits

See the repository-root `design-qa.md` for browser checks, screenshots and remaining limitations. All browser fixtures use test data. No production accounts, enrollments, payments or learning records were mutated. Google credential exchange still requires configured production credentials; this change does not alter provider setup or security policy.

The implementation deliberately uses the existing brand artwork and icon library, plus a transparent contour heart asset. It does not introduce rewards, fictional statistics, testimonials or pricing.
