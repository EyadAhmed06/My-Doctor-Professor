"use client";

import { ContentRecordActions } from "./content-record-actions";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  FiBookOpen,
  FiCheck,
  FiCreditCard,
  FiPlus,
  FiRefreshCw,
  FiTrash2,
  FiUsers,
} from "react-icons/fi";
import { EmptyState, PageSkeleton } from "./async-state";
import { useAuth } from "./auth-provider";
import { useLocale } from "./locale-provider";
import { Panel } from "./product-shell";
import { useUx } from "./ux-provider";
import "./bundle-management.css";
import { weekHeading } from "@/lib/week-label";

type Bundle = {
  id: string;
  title: string;
  description?: string | null;
  semesterNumber?: number | null;
  semester_number?: number | null;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  isFree: boolean;
  priceAmount: string | null;
  priceCurrency: string;
  availableUntil: string | null;
};
type ManagedWeek = { id: string; weekNumber: number; showNumber?: boolean; title: string | null; linked: boolean };
type ManagedCourse = {
  id: string;
  courseCode: string;
  courseName: string;
  linked: boolean;
  plannedWeekCount?: number | null;
  semesterNumber?: number | null;
  semester_number?: number | null;
  semester?: { semesterNumber?: number };
  weeks: ManagedWeek[];
};
type ManagedTest = { id: string; title: string; testType: string; linked: boolean };
type Person = { id: string; fullName: string; email: string; forensicCode?: string; forensic_code?: string };
type StudentEnrollment = {
  id: string;
  student: Person;
  status: "ACTIVE" | "EXPIRED" | "REVOKED";
  paymentStatus: "NOT_REQUIRED" | "PENDING" | "PAID" | "CANCELLED";
  paidAt: string | null;
  paymentReference: string | null;
  enrolled_at: string;
  read_only: boolean;
  accessible: boolean;
  payment_required: boolean;
  access_status: "ACTIVE" | "PENDING_PAYMENT" | "REVOKED" | "EXPIRED" | "SCHEDULED" | "DRAFT";
  expires_at: string | null;
};
type Management = {
  bundle: Bundle;
  courses: ManagedCourse[];
  tests: ManagedTest[];
  instructors: { assigned: Person[]; available: Person[] };
  students: {
    enrollments: StudentEnrollment[];
    available: Person[];
  };
};

const STATUS_PRIORITY: Record<StudentEnrollment["access_status"], number> = {
  PENDING_PAYMENT: 1,
  ACTIVE: 2,
  SCHEDULED: 3,
  DRAFT: 4,
  EXPIRED: 5,
  REVOKED: 6,
};

function statusLabel(status: StudentEnrollment["access_status"]): string {
  switch (status) {
    case "PENDING_PAYMENT": return "Awaiting payment confirmation";
    case "ACTIVE": return "Active";
    case "EXPIRED": return "Expired";
    case "REVOKED": return "Revoked";
    case "SCHEDULED": return "Not started yet";
    case "DRAFT": return "Bundle is in draft";
  }
}

function statusBadgeClass(status: StudentEnrollment["access_status"]): string {
  switch (status) {
    case "PENDING_PAYMENT": return "pending";
    case "ACTIVE": return "good";
    case "REVOKED": case "EXPIRED": return "bad";
    default: return "";
  }
}

export function BundleManagementPanel({ bundleId, onChanged, onDeleted, initialSection = "overview" }: {
  bundleId: string;
  initialSection?: string;
  onChanged?: () => void | Promise<void>;
  onDeleted?: () => void | Promise<void>;
}) {
  const { request } = useAuth();
  const { notify } = useUx();
  const { translate } = useLocale();
  const [data, setData] = useState<Management | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [isFree, setIsFree] = useState(true);
  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState("EGP");
  const [expiry, setExpiry] = useState("");
  const [instructorId, setInstructorId] = useState("");
  const [studentId, setStudentId] = useState("");
  const [grantExpiry, setGrantExpiry] = useState("");

  const [section, setSection] = useState(initialSection);
  const [courseSearch, setCourseSearch] = useState("");
  const [courseFilter, setCourseFilter] = useState("included");
  const [coursePage, setCoursePage] = useState(1);
  const [expandedCourse, setExpandedCourse] = useState("");
  const [testSearch, setTestSearch] = useState("");
  const [testFilter, setTestFilter] = useState("included");
  const [testPage, setTestPage] = useState(1);
  const [studentSearch, setStudentSearch] = useState("");
  const [studentPage, setStudentPage] = useState(1);
  const sections = ["overview", "curriculum", "assessments", "students", "settings"];
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("bundle_view");
    if (requested && ["overview", "curriculum", "assessments", "students", "settings"].includes(requested)) setSection(requested);
  }, [bundleId]);
  function chooseSection(next: string) {
    setSection(next);
    const url = new URL(window.location.href);
    url.searchParams.set("bundle_view", next);
    window.history.replaceState(window.history.state, "", url);
  }

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await request<Management>(`/bundles/${bundleId}/management`);
      if (!result.bundle || !Array.isArray(result.courses) || !Array.isArray(result.tests) || !result.instructors) throw new Error("Bundle setup data is incomplete. Refresh and try again.");
      setData(result);
      setIsFree(result.bundle.isFree);
      setPrice(result.bundle.priceAmount || "");
      setCurrency(result.bundle.priceCurrency || "EGP");
      setExpiry(result.bundle.availableUntil
        ? new Date(result.bundle.availableUntil).toISOString().slice(0, 16)
        : "");
      setInstructorId((current) =>
        result.instructors.available.some((item) => item.id === current) ? current : "",
      );
      setStudentId((current) =>
        result.students?.available?.some((item) => item.id === current) ? current : "",
      );
    } catch (cause) {
      notify({
        title: "Could not load bundle setup",
        description: cause instanceof Error ? cause.message : undefined,
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [bundleId, notify, request]);

  useEffect(() => { void load(); }, [load]);

  async function mutate(
    endpoint: string,
    method: "POST" | "PUT" | "DELETE",
    body?: unknown,
    success = "Bundle updated",
  ) {
    if (busy) return;
    setBusy(true);
    try {
      await request(endpoint, { method, ...(body === undefined ? {} : { body }) });
      await load();
      await onChanged?.();
      notify({ title: success, tone: "success" });
    } catch (cause) {
      notify({
        title: "Could not update bundle",
        description: cause instanceof Error ? cause.message : undefined,
        tone: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function saveAccess(event: FormEvent) {
    event.preventDefault();
    if (!isFree && (!price || Number(price) <= 0)) {
      notify({
        title: "Price required",
        description: "Enter the full bundle price before saving a paid bundle.",
        tone: "error",
      });
      return;
    }
    await mutate(`/bundles/${bundleId}`, "PUT", {
      access_mode: "PUBLIC",
      is_free: isFree,
      price_amount: isFree ? undefined : Number(price),
      price_currency: currency.toUpperCase(),
      available_until: expiry ? new Date(expiry).toISOString() : null,
    }, isFree ? "Bundle is now free" : "Paid bundle price saved");
  }

  async function deleteBundle() {
    if (busy || !data) return;
    const name = data.bundle.title;
    if (!window.confirm(`Permanently delete bundle "${name}"? This removes all bundle enrolments, their payment details, access grants and content links. Shared curriculum content is preserved.`)) return;
    if (window.prompt(`Type DELETE BUNDLE to permanently delete "${name}"`) !== "DELETE BUNDLE") return;
    setBusy(true);
    try {
      await request(`/bundles/${bundleId}`, { method: "DELETE" });
      notify({ title: "Bundle deleted", description: `"${name}" has been permanently removed.`, tone: "success" });
      await onDeleted?.();
    } catch (cause) {
      notify({ title: "Could not delete bundle", description: cause instanceof Error ? cause.message : undefined, tone: "error" });
    } finally { setBusy(false); }
  }

  const enrollments = data?.students?.enrollments;
  const sortedEnrollments = useMemo(() => {
    if (!enrollments) return [];
    return [...enrollments].sort((a, b) => {
      const pA = STATUS_PRIORITY[a.access_status] ?? 99;
      const pB = STATUS_PRIORITY[b.access_status] ?? 99;
      if (pA !== pB) return pA - pB;
      const dateA = a.enrolled_at ? new Date(a.enrolled_at).getTime() : 0;
      const dateB = b.enrolled_at ? new Date(b.enrolled_at).getTime() : 0;
      return dateB - dateA;
    });
  }, [enrollments]);

  const matchingCourses = (data?.courses || []).filter(course => (courseFilter === "all" || course.linked === (courseFilter === "included")) && `${course.courseName} ${course.courseCode}`.toLowerCase().includes(courseSearch.toLowerCase()));
  const matchingTests = (data?.tests || []).filter(test => (testFilter === "all" || test.linked === (testFilter === "included")) && test.title.toLowerCase().includes(testSearch.toLowerCase()));
  const matchingStudents = sortedEnrollments.filter(item => `${item.student?.fullName || ""} ${item.student?.email || ""} ${item.student?.forensicCode || ""}`.toLowerCase().includes(studentSearch.toLowerCase()));
  const safeCoursePage = Math.min(coursePage, Math.max(1, Math.ceil(matchingCourses.length / 12)));
  const safeTestPage = Math.min(testPage, Math.max(1, Math.ceil(matchingTests.length / 12)));
  const safeStudentPage = Math.min(studentPage, Math.max(1, Math.ceil(matchingStudents.length / 15)));
  function pagination(page: number, count: number, size: number, change: (value: number) => void) {
    return <div className="staff-results-bar"><span>{count} results · Page {page} of {Math.max(1, Math.ceil(count / size))}</span><button type="button" disabled={page <= 1} onClick={() => change(page - 1)}>Previous</button><button type="button" disabled={page * size >= count} onClick={() => change(page + 1)}>Next</button></div>;
  }

  if (loading) {
    return <Panel title="Bundle setup"><PageSkeleton variant="cards" label="Loading bundle setup" /></Panel>;
  }
  if (!data) {
    return <Panel title="Bundle setup"><EmptyState title="Setup unavailable" description="Refresh and try again." /></Panel>;
  }

  return <section className="bundle-management-stack staff-bundle-workspace">
    <nav className="staff-section-nav" aria-label="Bundle sections">{sections.map(key => <button type="button" key={key} aria-pressed={section === key} onClick={() => chooseSection(key)}>{key[0].toUpperCase() + key.slice(1)}</button>)}</nav>
    <section hidden={section !== "overview"} aria-label="Bundle overview"><div className="staff-bundle-summary"><div><small>CONTENT</small><strong>{data.courses.filter(course => course.linked).length}</strong><span>included courses</span></div><div><small>PRACTICE</small><strong>{data.tests.filter(test => test.linked).length}</strong><span>linked assessments</span></div><div><small>ACCESS</small><strong>{sortedEnrollments.length}</strong><span>enrolled students</span></div><div><small>STATUS</small><strong>{data.bundle.status === "PUBLISHED" ? "Published" : "Draft"}</strong><span>{data.bundle.isFree ? "Free access" : `${data.bundle.priceAmount || "0"} ${data.bundle.priceCurrency || "EGP"}`}</span></div></div>
    <Panel title="In this bundle"><div className="staff-bundle-outline">{data.courses.filter(course => course.linked).slice(0, 4).map(course => <a key={course.id} href={`/instructor/courses?teaching_context=1&bundle_id=${encodeURIComponent(bundleId)}&course_id=${encodeURIComponent(course.id)}`} aria-label={`${course.courseName} · Open curriculum`}><b>{course.courseName}</b><small>{course.weeks.filter(week => week.linked).length} linked weeks · Open curriculum →</small></a>)}</div><button type="button" className="pp-button secondary" onClick={() => chooseSection("curriculum")}>Manage curriculum</button><button type="button" className="pp-button secondary" onClick={() => chooseSection("students")}>Manage student access</button></Panel></section>
    <div hidden={section !== "settings"}>
    <div className="bundle-setup-toolbar"><h2>Compose this bundle</h2><ContentRecordActions kind="bundle" name={data.bundle.title} nameField="title" description={data.bundle.description || null} endpoint={`/bundles/${bundleId}`} afterChange={async () => { await load(); await onChanged?.(); }}  /></div>



    </div><div hidden={section !== "curriculum"}>
    <Panel
      title="Curriculum composition"
      action={<button className="bundle-inline-action" type="button" onClick={() => void load()}>
        <FiRefreshCw /> Refresh
      </button>}
    >
      <div className="staff-list-filters"><label>Find course<input value={courseSearch} onChange={event => { setCourseSearch(event.target.value); setCoursePage(1); }} placeholder="Course name or code" /></label><label>Show<select value={courseFilter} onChange={event => { setCourseFilter(event.target.value); setCoursePage(1); }}><option value="included">Included courses</option><option value="available">Available courses</option><option value="all">All courses</option></select></label></div>
      {pagination(safeCoursePage, matchingCourses.length, 12, setCoursePage)}
      <div className="bundle-course-composer">
        {matchingCourses.length ? matchingCourses.slice((safeCoursePage - 1) * 12, safeCoursePage * 12).map((course) => {
          const courseSem = course.semesterNumber ?? course.semester_number ?? course.semester?.semesterNumber;
          return (
            <article className={`bundle-manage-course ${course.linked ? "linked" : ""}`} key={course.id}>
              <header>
                <div>
                  <b>{course.courseCode} · {course.courseName}</b>
                  <small>
                    {courseSem ? `Semester ${courseSem} · ` : ""}
                    {course.linked ? "Included" : "Not included"}
                  </small>
                </div>
                <button
                  className={course.linked ? "danger" : "primary"}
                  type="button"
                  disabled={busy}
                  onClick={() => void mutate(
                    course.linked
                      ? `/bundles/${bundleId}/courses/${course.id}`
                      : `/bundles/${bundleId}/courses`,
                    course.linked ? "DELETE" : "POST",
                    course.linked ? undefined : { resource_id: course.id },
                    course.linked ? "Course removed" : "Course added",
                  )}
                >
                  {course.linked ? <><FiTrash2 /> Remove</> : <><FiPlus /> Add</>}
                </button>
              </header>
              {course.linked && <div className="staff-course-controls"><a className="pp-button secondary" href={`/instructor/courses?teaching_context=1&bundle_id=${encodeURIComponent(bundleId)}&course_id=${encodeURIComponent(course.id)}`}>Open curriculum</a><button type="button" className="pp-button secondary" aria-expanded={expandedCourse === course.id} onClick={() => setExpandedCourse(expandedCourse === course.id ? "" : course.id)}>Weeks &amp; plan</button></div>}
              <div hidden={expandedCourse !== course.id}>
              {course.linked && <form className="bundle-planned-weeks-form" key={`${course.id}-${course.plannedWeekCount ?? "auto"}`} onSubmit={(event) => {
                event.preventDefault();
                const value = new FormData(event.currentTarget).get("planned_week_count");
                void mutate(`/bundles/${bundleId}/courses/${course.id}/planned-weeks`, "PUT", {
                  planned_week_count: value ? Number(value) : null,
                }, "Planned weeks saved");
              }}>
                <label>Planned weeks (optional)<input name="planned_week_count" type="number" min="1" max="52" defaultValue={course.plannedWeekCount ?? ""} placeholder="Use existing weeks" aria-label={`Planned week count for ${course.courseName}`} /></label>
                <button type="submit" disabled={busy}>Save week plan</button>
                <small>Missing weeks appear as locked placeholders. Select a real week below to unlock it; new weeks start locked while a plan is set.</small>
              </form>}
              {course.linked && <div className="bundle-week-composer">
                {course.weeks.map((week) =>
                  <button
                    type="button"
                    key={week.id}
                    className={week.linked ? "selected" : ""}
                    disabled={busy}
                    onClick={() => void mutate(
                      week.linked
                        ? `/bundles/${bundleId}/weeks/${week.id}`
                        : `/bundles/${bundleId}/weeks`,
                      week.linked ? "DELETE" : "POST",
                      week.linked ? undefined : { resource_id: week.id },
                      week.linked ? "Week removed" : "Week added",
                    )}
                  >
                    <span>{week.linked ? <FiCheck /> : <FiPlus />}</span>
                    {weekHeading(week)}
                  </button>,
                )}
              </div>}
              </div>
            </article>
          );
        }) : <EmptyState title="No matching courses" description="Change the search or show available courses to add content." />}
      </div>
    </Panel>

    </div><div hidden={section !== "settings"}><Panel
      title={data.bundle.semesterNumber || data.bundle.semester_number ? `Bundle access (Semester ${data.bundle.semesterNumber ?? data.bundle.semester_number})` : "Bundle access"}
      className="bundle-management-policy"
    >
      <form className="bundle-policy-form" onSubmit={saveAccess}>
        <label>
          Type
          <select
            aria-label="Bundle type"
            value={isFree ? "FREE" : "PAID"}
            onChange={(event) => setIsFree(event.target.value === "FREE")}
          >
            <option value="FREE">Free</option>
            <option value="PAID">Paid</option>
          </select>
        </label>
        {!isFree && <>
          <label>
            Price
            <input
              aria-label="Bundle price"
              required
              min="0.01"
              step="0.01"
              type="number"
              value={price}
              onChange={(event) => setPrice(event.target.value)}
            />
          </label>
          <label>
            Currency
            <input
              aria-label="Bundle currency"
              required
              minLength={3}
              maxLength={3}
              value={currency}
              onChange={(event) => setCurrency(event.target.value.toUpperCase())}
            />
          </label>
        </>}
        <label>
          Expiry
          <input
            aria-label="Bundle expiry"
            type="datetime-local"
            value={expiry}
            onChange={(event) => setExpiry(event.target.value)}
          />
        </label>
        <button className="pp-button" type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </button>
      </form>
      <p className="bundle-section-copy">
        {isFree
          ? "Students can join this bundle immediately for free."
          : "Students see the bundle as locked until their payment is confirmed."}
      </p>
    </Panel>

    </div><div hidden={section !== "assessments"}><Panel title="Past assessments">
      <div className="staff-list-filters"><label>Find assessment<input value={testSearch} onChange={event => { setTestSearch(event.target.value); setTestPage(1); }} /></label><label>Show<select value={testFilter} onChange={event => { setTestFilter(event.target.value); setTestPage(1); }}><option value="included">Linked assessments</option><option value="available">Available assessments</option><option value="all">All assessments</option></select></label></div>
      {pagination(safeTestPage, matchingTests.length, 12, setTestPage)}
      {!matchingTests.length && <p>No matching assessments. Show available assessments to add one.</p>}
      <div className="bundle-manage-list">
        {matchingTests.slice((safeTestPage - 1) * 12, safeTestPage * 12).map((test) =>
          <article key={test.id}>
            <span><FiBookOpen /> <b>{test.title}</b> <small>{test.testType}</small></span>
            <button
              className={test.linked ? "danger" : "primary"}
              type="button"
              disabled={busy}
              onClick={() => void mutate(
                test.linked
                  ? `/bundles/${bundleId}/tests/${test.id}`
                  : `/bundles/${bundleId}/tests`,
                test.linked ? "DELETE" : "POST",
                test.linked ? undefined : { resource_id: test.id },
                test.linked ? "Assessment removed" : "Assessment added",
              )}
            >
              {test.linked ? <><FiTrash2 /> Remove</> : <><FiPlus /> Add</>}
            </button>
          </article>,
        )}
      </div>
    </Panel>

    </div><div hidden={section !== "settings"}><Panel title="Teaching team">
      <div className="bundle-manage-list">
        {data.instructors.assigned.map((person) =>
          <article key={person.id}>
            <span><FiUsers /> <b>{person.fullName}</b> <small>{person.email}</small></span>
            <button
              className="danger"
              type="button"
              disabled={busy}
              onClick={() => void mutate(
                `/bundles/${bundleId}/instructors/${person.id}`,
                "DELETE",
                undefined,
                "Instructor removed",
              )}
            >
              <FiTrash2 /> Remove
            </button>
          </article>,
        )}
      </div>
      {data.instructors.available.length > 0 && <form
        className="bundle-assignment-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!instructorId) return;
          void mutate(
            `/bundles/${bundleId}/instructors`,
            "POST",
            { instructor_id: instructorId },
            "Instructor added",
          );
        }}
      >
        <select aria-label="Instructor to assign" value={instructorId} onChange={(event) => setInstructorId(event.target.value)} required>
          <option value="">Choose instructor</option>
          {data.instructors.available.map((person) =>
            <option key={person.id} value={person.id}>{person.fullName} · {person.email}</option>,
          )}
        </select>
        <button className="pp-button secondary" disabled={busy || !instructorId}>
          <FiPlus /> Add
        </button>
      </form>}
    </Panel>

    </div><div hidden={section !== "students"}><Panel
      title="Students"
      action={<button className="bundle-inline-action" type="button" onClick={() => void load()}>
        <FiRefreshCw /> {translate("Refresh")}
      </button>}
    >
      <label className="staff-student-search">Find student<input value={studentSearch} onChange={event => { setStudentSearch(event.target.value); setStudentPage(1); }} placeholder="Name, email or forensic code" /></label>
      {pagination(safeStudentPage, matchingStudents.length, 15, setStudentPage)}
      {matchingStudents.length > 0 ? (
        <div className="role-table-scroll">
          <table className="role-table">
            <thead>
              <tr>
                <th>{translate("Student")}</th>
                <th>{translate("Forensic code")}</th>
                <th>{translate("Email")}</th>
                <th>{translate("Status")}</th>
                <th>{translate("Enrolled")}</th>
                <th>{translate("Expires")}</th>
                <th>{translate("Actions")}</th>
              </tr>
            </thead>
            <tbody>
              {matchingStudents.slice((safeStudentPage - 1) * 15, safeStudentPage * 15).map((row) => {
                const isPending = row.access_status === "PENDING_PAYMENT";
                const isActive = row.access_status === "ACTIVE";
                return (
                  <tr key={row.id}>
                    <td>
                      <div className="role-person">
                        <span>
                          {row.student.fullName
                            .split(/\s+/)
                            .slice(0, 2)
                            .map((p) => p[0])
                            .join("")}
                        </span>
                        <b>{row.student.fullName}</b>
                      </div>
                    </td>
                    <td>
                      <small style={{ fontFamily: "monospace", letterSpacing: "0.05em", fontWeight: 700 }}>
                        {row.student.forensicCode || row.student.forensic_code || "—"}
                      </small>
                    </td>
                    <td>{row.student.email}</td>
                    <td>
                      <div className="bundle-entitlement-badges">
                        <span className={`role-status ${statusBadgeClass(row.access_status)}`}>
                          {row.access_status === "PENDING_PAYMENT" ? "PENDING PAYMENT" : row.access_status === "ACTIVE" ? "ACTIVE" : translate(statusLabel(row.access_status))}
                        </span>
                        <span className="role-status">{row.paymentStatus}</span>
                      </div>
                    </td>
                    <td>
                      <small>
                        {row.enrolled_at ? new Date(row.enrolled_at).toLocaleDateString() : "—"}
                      </small>
                    </td>
                    <td>
                      <small>
                        {row.expires_at ? new Date(row.expires_at).toLocaleDateString() : translate("Never")}
                      </small>
                    </td>
                    <td>
                      <div className="bundle-student-actions">
                        {isPending && (
                          <button
                            type="button"
                            className="primary"
                            disabled={busy}
                            onClick={() => {
                              void mutate(
                                `/bundles/${bundleId}/enrollments/${row.student.id}/confirm-payment`,
                                "POST",
                                {},
                                "Payment confirmed"
                              );
                            }}
                            title={translate("Confirm payment")}
                          >
                            <FiCheck /> {translate("Confirm payment")}
                          </button>
                        )}
                        {row.status === "REVOKED" && (row.paymentStatus === "PAID" || (data.bundle.isFree && row.paymentStatus === "NOT_REQUIRED")) && (
                          <button
                            type="button"
                            className="primary"
                            disabled={busy}
                            onClick={() => {
                              if (!window.confirm(`Restore access for ${row.student.fullName}? Their existing payment confirmation will be preserved.`)) return;
                              void mutate(
                                `/bundles/${bundleId}/enrollments/${row.student.id}/restore`,
                                "POST",
                                undefined,
                                "Access restored"
                              );
                            }}
                            title="Restore access without reconfirming payment"
                          >
                            <FiRefreshCw /> Restore access
                          </button>
                        )}
                        {isActive && (
                          <button
                            type="button"
                            className="danger"
                            disabled={busy}
                            onClick={() => {
                              const ok = window.confirm(
                                `${translate("Revoke access for")} ${row.student.fullName}?`
                              );
                              if (!ok) return;
                              void mutate(
                                `/bundles/${bundleId}/enrollments/${row.student.id}`,
                                "DELETE",
                                undefined,
                                "Access revoked"
                              );
                            }}
                            title={translate("Revoke")}
                          >
                            <FiTrash2 /> {translate("Revoke")}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState
          title={sortedEnrollments.length ? "No matching students" : "No students enrolled yet"}
          description={sortedEnrollments.length ? "Change the name, email or forensic code search." : "Grant access to students below or wait for students to enroll."}
        />
      )}

      {data.students?.available && data.students.available.length > 0 && (
        <form
          className="bundle-assignment-form student"
          onSubmit={(event) => {
            event.preventDefault();
            if (!studentId) return;
            void mutate(
              `/bundles/${bundleId}/enrollments`,
              "POST",
              {
                student_id: studentId,
                expires_at: grantExpiry ? new Date(grantExpiry).toISOString() : undefined,
                payment_confirmed: true,
              },
              "Access granted"
            ).then(() => {
              setStudentId("");
              setGrantExpiry("");
            });
          }}
        >
          <select
            value={studentId}
            onChange={(event) => setStudentId(event.target.value)}
            required
            aria-label={translate("Choose student")}
          >
            <option value="">{translate("Choose student")}</option>
            {data.students.available.map((person) => (
              <option key={person.id} value={person.id}>
                {person.fullName} ({person.email})
              </option>
            ))}
          </select>
          <input
            type="datetime-local"
            aria-label={translate("Expires")}
            value={grantExpiry}
            onChange={(event) => setGrantExpiry(event.target.value)}
          />
          <button className="pp-button" disabled={busy || !studentId}>
            <FiPlus /> {translate("Grant access")}
          </button>
        </form>
      )}
    </Panel>

    </div><div hidden={section !== "settings"}><Panel title="Publishing">
      <div className="bundle-publication-row">
        <span>
          <b>{data.bundle.status === "PUBLISHED" ? "Published" : "Draft"}</b>
          <small>{data.bundle.status === "PUBLISHED"
            ? "Students can see this bundle."
            : "Students cannot see it until you publish."}</small>
        </span>
        <button
          className="pp-button"
          type="button"
          disabled={busy}
          onClick={() => void mutate(
            `/bundles/${bundleId}/status`,
            "PUT",
            { status: data.bundle.status === "PUBLISHED" ? "DRAFT" : "PUBLISHED" },
            data.bundle.status === "PUBLISHED" ? "Bundle returned to draft" : "Bundle published",
          )}
        >
          <FiCreditCard /> {data.bundle.status === "PUBLISHED" ? "Unpublish" : "Publish"}
        </button>
      </div>
    </Panel>
    <details className="staff-danger-zone"><summary>Danger zone</summary><Panel title="Delete bundle">
      <p>Delete this bundle and its membership links. Original courses, weeks, questions and tests are preserved. Enrolments, their payment details and access grants are also permanently deleted.</p>
      <button type="button" className="pp-button secondary" disabled={busy} onClick={() => void deleteBundle()}><FiTrash2 /> Delete bundle permanently</button>
    </Panel>
    </details></div>
  </section>;
}
